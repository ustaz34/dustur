"""HTML ayrıştırmanın DOĞRUSALLIĞI, belleği ve boyut tavanı (P3 düzeltme turu 1 C1; turu 2 I-B).

Neden alt süreç: düşmanca girdide ayrıştırıcı bellek yutabilir ya da dakikalarca sürebilir. Her şekil `tests/dogrusal_olcum.py` ile AYRI bir süreçte ölçülür.
Sert sınırlar ÇAĞIRANDADIR (`_calistir`) ve işletim sisteminin iş nesnesiyle uygulanır (Windows: Job Object, `dogrusal_olcum.SinirliSurec`): alt süreç (venv başlatıcısı +
gerçek yorumlayıcı + torunlar) toplam taahhüt belleği için sert bir sınıra tabidir, çağıran çökse bile iş nesnesiyle birlikte ölür; süre aşımında YALNIZ iş nesnesi sonlandırılır.
Hiçbir süreç PID'iyle aranıp öldürülmez (önceki bekçi Toolhelp'ten ebeveyn-PID haritasıyla "ağaç" tahmin edip `TerminateProcess` çağırıyordu; PID yeniden kullanımı yüzünden
ilgisiz süreçleri öldürebiliyordu: `tests/test_surec_guvenligi.py` bunun geri gelmesini engeller). Alt süreç GIL'i tutarken bile sınır işler (süreç içi örnekleyici iş parçacığı
çalışamazdı: tur 2'nin bulgusu). Test makineyi yormaz ve bir regresyon testin kendisini kilitlemez. Hiçbir ağ erişimi yoktur, girdiler sentetiktir (`tests/html_sekilleri.py`).

BELLEK İŞLETİM SİSTEMİNDEN ÖLÇÜLÜR (tur 2, I-B): alt süreç ömrü boyunca ulaştığı en yüksek çalışma kümesini (Windows `PeakWorkingSetSize`, Linux `ru_maxrss`)
bildirir. Eski ölçüm, süreç içinde RSS örnekleyen bir iş parçacığıydı ve stdlib `re` tek bir uzun çağrıda GIL'i tuttuğundan tek devasa etiketin geri-izleme
yığınını (≈ 300 bayt/karakter, 8 MB girdide ≈ 2,2–2,4 GB) hiç görmedi; raporlanan "≈ 464 MB / ≤ 18×" sayıları YANLIŞTI (düzeltme: `kodlama` modül notu).

Kabul ölçütleri (şekil başına, iki boyutta: girdi 4 katına çıkar):

- süre oranı ≤ `ORAN_SINIRI` (doğrusal ≈ 4; ikinci dereceden ≈ 16; süre `ALT_SURE_SN`'nin altındaysa oran gürültüdür, yalnız mutlak sınır sorulur; CI
  gürültüsü için oran aşılırsa ölçüm tek başına bir kez yinelenir),
- büyük boyutta mutlak süre ≤ `MUTLAK_SURE_SN`,
- bellek: yapı sınırına takılmayan şekillerde artış ≤ `BELLEK_KATI` × girdi + `EK_BELLEK_BAYT`; tek yapısı girdiyle büyüyen şekillerde (`YAPI_SINIRINI_ASAR`)
  mutlak tepe ≤ `YAPI_TEPE_SINIRI_BAYT` ve `HTML_YAPI_AZAMI_KARAKTER`'i belirgin aşınca `html_yapi_cok_buyuk` ile reddedilmek ZORUNDADIR.

Python sürümü: `html.parser`'ın girdiyle doğrusal olması CPython yama sürümüne bağlıdır (yamasız sürümlerde kapanmayan yorum/`</a`
girdileri ikinci derecedendir; ölçüldü: 3.11.9 ve 3.13.5). Bu test her CI koşusunda çalışır; sürüm alt sınırı `pyproject.toml` `requires-python`, CI'ın sabit
`python-version` değeri ve `kodlama` içe aktarma denetimiyle de korunur.
"""

import json
import os
import sys
import tempfile
import time
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path

import dogrusal_olcum
import pytest
from html_sekilleri import (
    BEKLEYEN_METIN,
    CEKIRDEK,
    GENIS,
    HAM_METIN_OGELERI,
    HAM_METIN_RET_VARYANTLARI,
    HAM_METIN_VARYANTLARI,
    SEKILLER,
    TAVAN_EN_KOTU_SEKILLER,
    YAPI_SINIRINI_ASAR,
)

from hukuk_tr import kodlama

OLCUM_BETIGI = Path(__file__).with_name("dogrusal_olcum.py")
KIB, MIB = 1024, 1024 * 1024
CEKIRDEK_BOYUTLARI = (1 * MIB, 4 * MIB)
GENIS_BOYUTLARI = (256 * KIB, 1 * MIB)
TAVAN_N = kodlama.HTML_AZAMI_KARAKTER - 100
"""Tavana yakın üretim boyutu (üreteçler `n`'den birkaç karakter fazla üretir; tam tavan `html_cok_buyuk` olurdu)."""
ORAN_SINIRI = 6.0
"""Girdi dört katına çıkınca süre oranı üst sınırı. Doğrusal ≈ 4 (ölçülen en yüksek ≈ 5,7, yalnız milisaniyelik gürültü); ikinci dereceden ≈ 16."""
ALT_SURE_SN = 0.15
"""Küçük boyutta bundan kısa süren şekillerde oran gürültüdür (zamanlayıcı çözünürlüğü, süreç ısınması): yalnız mutlak süre sınırı sorulur."""
MUTLAK_SURE_SN = 25.0
"""Büyük boyutta (4 MiB ya da 1 MiB) tek ayrıştırma için mutlak sınır; ölçülen en kötü ≈ 7 sn (çıplak `<`, 4 MiB)."""
ALT_SUREC_ZAMAN_ASIMI_SN = 120
SERT_BELLEK_BAYT = 1536 * MIB
"""İş nesnesinin sert bellek sınırı (Windows: işteki süreçlerin TOPLAM taahhüt belleği; Linux: `RLIMIT_AS` × `LINUX_AS_CARPANI`): aşılırsa bellek ayırma başarısız olur (`MemoryError`) ve test
kırmızı olur (kod düzeltilmeden önce tek etiket 2,4 GB'a çıkıyordu)."""
BELLEK_KATI = 40
"""Yapı sınırına takılmayan şekillerde `tepe_artis_bayt` / girdi uzunluğu üst sınırı. İŞLETİM SİSTEMİNDEN ölçülen en kötü ≈ 28 bayt/karakter (çıplak `<`: etiket başına
bir olay; tavan boyutunda 228 MB), tablo yığınları ≈ 25. `html.parser` olay başına küçük nesneler üretir, ağaç kurmaz (eski lexbor yolunda 40 KB girdi 1,65 GB tutuyordu)."""
EK_BELLEK_BAYT = 64 * MIB
"""Bellek sınırına eklenen sabit pay (yığın parçalanması, ayırıcı farkları: Linux/CI ölçülmedi)."""
YAPI_TEPE_SINIRI_BAYT = 450 * MIB
"""Tek yapısı girdiyle büyüyen şekillerde mutlak tepe sınırı. Ölçülen en kötü ≈ 357 MB (`HTML_YAPI_AZAMI_KARAKTER` = 1 MiB; ≈ 300 bayt/karakter × 1 MiB + yorumlayıcı);
hedef ≤ 400 MB, geri kalan CI gürültüsü payıdır. Düzeltmeden önce aynı şekiller 2,2–2,4 GB'a çıkıyordu."""
IKI_IS_TEPE_SINIRI_BAYT = 900 * MIB
"""İki eşzamanlı en kötü iş (`HTML_AYRISTIRMA_IS_PARCACIGI` = 2) için toplam tepe sınırı (ölçülen ≈ 714 MB; hedef ≤ 800 MB)."""

DURAK_SINIRI_SN = 1.0
"""Tek bir düzenli ifade çağrısının GIL'i tutabileceği en uzun süre (ölçülen ≈ 0,3 sn; hızlı olmayan CI makineleri için pay; düzeltmeden önce ≈ 2,1 sn)."""

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")


def _calistir(komut: list[str], sert_bayt: int = SERT_BELLEK_BAYT, zaman_asimi_sn: float = ALT_SUREC_ZAMAN_ASIMI_SN) -> dict:
    """`komut`u `SinirliSurec` içinde çalıştırır (iş nesnesi: sert bellek sınırı + toptan sonlandırma; PID araması YOK). Süre aşılırsa iş nesnesi sonlandırılır.

    Dönüş: `kod`, `stdout`, `stderr`, `dis_tepe_bayt` (iş genelinde en yüksek taahhüt; Linux'ta 0), `oldurulen` (zaman aşımı ya da bellek sınırı iletisi), `kalan_surec`
    (sonlandırmadan sonra iş nesnesinde kalan süreç sayısı; beklenen 0)."""
    with tempfile.TemporaryFile() as cikti, tempfile.TemporaryFile() as hata_dosyasi:
        oldurulen = None
        with dogrusal_olcum.SinirliSurec(komut, bellek_siniri_bayt=sert_bayt, stdout=cikti, stderr=hata_dosyasi, env=os.environ.copy()) as surec:
            bas = time.monotonic()
            while surec.poll() is None:
                if time.monotonic() - bas > zaman_asimi_sn:
                    oldurulen = f"zaman aşımı ({zaman_asimi_sn:.0f} sn): doğrusal değil (iş nesnesi sonlandırıldı)"
                    break
                time.sleep(0.05)
            surec.sonlandir()  # süre aşıldıysa iş nesnesindeki HER ŞEY ölür; sürec zaten çıktıysa zararsız
            surec.bekle()
            kalan = surec.bosalmasini_bekle()
            tepe = surec.tepe_bellek_bayti()
            kod = surec.returncode
        cikti.seek(0)
        hata_dosyasi.seek(0)
        stdout, stderr = cikti.read().decode(errors="replace"), hata_dosyasi.read().decode(errors="replace")
    if oldurulen is None and (tepe >= 0.9 * sert_bayt or (kod != 0 and "MemoryError" in stderr)):
        oldurulen = f"bellek sınırı aşıldı: {tepe / MIB:.0f} MiB taahhüt (sınır {sert_bayt / MIB:.0f} MiB; bellek ayırma reddedildi)"
    return {"kod": kod, "stdout": stdout, "stderr": stderr, "dis_tepe_bayt": tepe, "oldurulen": oldurulen, "kalan_surec": kalan}


def _olc(ad: str, kip: str, boyutlar: tuple[int, ...], zaman_asimi_sn: float = ALT_SUREC_ZAMAN_ASIMI_SN) -> dict:
    """`ad` şeklini alt süreçte ölçer; sonuç `{"olcum": [...], "dis_tepe_bayt": n}` ya da (sert sınır/başarısızlık) `{"hata": ...}`."""
    sonuc = _calistir([sys.executable, str(OLCUM_BETIGI), ad, kip, *map(str, boyutlar)], zaman_asimi_sn=zaman_asimi_sn)
    if sonuc["oldurulen"]:
        return {"hata": sonuc["oldurulen"]}
    if sonuc["kod"] != 0:
        return {"hata": f"alt süreç hatası (kod {sonuc['kod']}): {sonuc['stderr'].strip()[-400:]}"}
    return {"olcum": json.loads(sonuc["stdout"]), "dis_tepe_bayt": sonuc["dis_tepe_bayt"]}


_ISLER: dict[tuple[str, str, tuple[int, ...]], Future] = {}
_HAVUZ: ThreadPoolExecutor | None = None
_TAVAN_TESTLERI = ("test_ham_metin_", "test_bekleyen_metin_")


def _paralel_isci_sayisi() -> int:
    """Ön ölçüm paralelliği: çekirdek sayısının yarısı, en çok 3 (az çekirdekli CI'da süre ölçümleri birbirini bozmasın: tur 2, M-5)."""
    return max(1, min(3, (os.cpu_count() or 2) // 2))


def _boyutlar(ad: str) -> tuple[int, ...]:
    return CEKIRDEK_BOYUTLARI if ad in CEKIRDEK else GENIS_BOYUTLARI


@pytest.fixture(scope="module", autouse=True)
def _on_olcum(request):
    """Seçilen testlerin şekillerini en çok `_paralel_isci_sayisi()` alt süreçle PARALEL önceden ölçer (her test kendi sonucunu bekler)."""
    global _HAVUZ
    _HAVUZ = ThreadPoolExecutor(max_workers=_paralel_isci_sayisi())
    for oge in request.session.items:
        if oge.module is not request.module or not hasattr(oge, "callspec"):
            continue
        ad, kip = oge.callspec.params.get("ad"), oge.callspec.params.get("kip", "metin")
        if ad is None:
            continue
        if oge.name.startswith(_TAVAN_TESTLERI):
            boyutlar = (TAVAN_N,)
        elif oge.name.startswith(("test_cekirdek", "test_genis", "test_html_baglantilari")):
            boyutlar = _boyutlar(ad)
        else:
            continue
        if (ad, kip, boyutlar) not in _ISLER:
            _ISLER[(ad, kip, boyutlar)] = _HAVUZ.submit(_olc, ad, kip, boyutlar)
    yield
    _HAVUZ.shutdown(wait=True, cancel_futures=True)
    _ISLER.clear()


def _sonuc(ad: str, kip: str, boyutlar: tuple[int, ...] | None = None) -> dict:
    boyutlar = boyutlar or _boyutlar(ad)
    if (ad, kip, boyutlar) not in _ISLER:  # tek başına çağrılırsa (ör. ön ölçüm dışı)
        _ISLER[(ad, kip, boyutlar)] = Future()
        _ISLER[(ad, kip, boyutlar)].set_result(_olc(ad, kip, boyutlar))
    sonuc = _ISLER[(ad, kip, boyutlar)].result()
    assert "hata" not in sonuc, f"{ad} ({kip}): {sonuc['hata']}"
    return sonuc


YAPI_HATASI = "ayristirma/html_yapi_cok_buyuk"
YAPI_KESIN_KABUL = kodlama.HTML_YAPI_AZAMI_KARAKTER // 2
"""Bundan kısa girdide tek yapı sınırı ASLA tetiklenmez (`HTML_YAPI_AZAMI_KARAKTER`'in yarısı)."""
YAPI_KESIN_RET = kodlama.HTML_YAPI_AZAMI_KARAKTER + 2 * kodlama.HTML_BESLEME_PARCASI
"""Bundan uzun girdide tek yapısı girdiyle büyüyen şekil KESİNLİKLE reddedilir (arada, yapının tamamlanıp tamamlanmadığına göre ikisi de olur)."""


def _yapi_sonucu_denetle(ad: str, o: dict) -> None:
    """Tek ölçüm noktasının sonucunu yapı sınırı kuralına göre denetler (hata yalnız beklenen şekillerde ve beklenen boyutlarda olabilir)."""
    asar = ad in YAPI_SINIRINI_ASAR
    if o["hata"] is None:
        assert not (asar and o["uzunluk"] > YAPI_KESIN_RET), f"{ad}: {o['uzunluk']} karakterlik tek yapı reddedilmeliydi (yapı sınırı çalışmıyor)"
        return
    assert asar and o["hata"] == YAPI_HATASI, f"{ad}: beklenmeyen ayrıştırma hatası {o['hata']!r} ({o['uzunluk']} karakter)"
    assert o["uzunluk"] > YAPI_KESIN_KABUL, f"{ad}: {o['uzunluk']} karakter YANLIŞLIKLA reddedildi (sınır yapı başına {kodlama.HTML_YAPI_AZAMI_KARAKTER})"


def _oran_gecer(kucuk: dict, buyuk: dict) -> bool:
    return buyuk["saniye"] / kucuk["saniye"] <= ORAN_SINIRI


def _denetle(ad: str, kip: str, sonuc: dict) -> None:
    kucuk, buyuk = sonuc["olcum"]
    assert buyuk["uzunluk"] >= 3.5 * kucuk["uzunluk"], "şekil iki boyutta yeterince büyümedi"
    for o in (kucuk, buyuk):
        _yapi_sonucu_denetle(ad, o)
    assert buyuk["saniye"] <= MUTLAK_SURE_SN, f"{ad}: {buyuk['uzunluk']} karakter {buyuk['saniye']:.1f} sn (sınır {MUTLAK_SURE_SN})"
    if kucuk["hata"] is None and buyuk["hata"] is None and kucuk["saniye"] >= ALT_SURE_SN and not _oran_gecer(kucuk, buyuk):
        # CI gürültüsü (üç paralel alt süreç): ÖZEL olarak, tek başına bir kez yeniden ölç; kalıcı doğrusal dışılık ikisinde de görünür
        tekrar = _olc(ad, kip, _boyutlar(ad))
        assert "hata" not in tekrar, f"{ad} ({kip}): {tekrar['hata']}"
        kucuk, buyuk = tekrar["olcum"]
        if kucuk["hata"] is None and buyuk["hata"] is None and kucuk["saniye"] >= ALT_SURE_SN:
            assert _oran_gecer(kucuk, buyuk), (
                f"{ad}: doğrusal değil: {kucuk['uzunluk']} karakter {kucuk['saniye']:.2f} sn, {buyuk['uzunluk']} karakter {buyuk['saniye']:.2f} sn "
                f"(oran {buyuk['saniye'] / kucuk['saniye']:.1f}; tek başına yinelenen ölçümde de)"
            )
    if ad in YAPI_SINIRINI_ASAR:
        assert buyuk["tepe_bayt"] <= YAPI_TEPE_SINIRI_BAYT, f"{ad}: işletim sistemi tepe belleği {buyuk['tepe_bayt'] / MIB:.0f} MiB > {YAPI_TEPE_SINIRI_BAYT / MIB:.0f} MiB"
    else:
        sinir = BELLEK_KATI * buyuk["uzunluk"] + EK_BELLEK_BAYT
        assert buyuk["tepe_artis_bayt"] <= sinir, (
            f"{ad}: bellek artışı {buyuk['tepe_artis_bayt'] / MIB:.0f} MiB > {sinir / MIB:.0f} MiB ({buyuk['tepe_artis_bayt'] / buyuk['uzunluk']:.1f} bayt/karakter)"
        )


@pytest.mark.parametrize("ad", CEKIRDEK)
def test_cekirdek_sekiller_html_metne_dogrusal_ve_bellek_sinirli(ad):
    """Çekirdek şekiller (inceleme C1 sınıfları, çıplak `<`, kapanmayan yorum, çok öznitelik, gizleyiciler, yığınlar): 1 MiB → 4 MiB."""
    _denetle(ad, "metin", _sonuc(ad, "metin"))


@pytest.mark.parametrize("ad", GENIS)
def test_genis_sekiller_html_metne_dogrusal_ve_bellek_sinirli(ad):
    """Kalan bütün kalıplar (önceki turların hata aileleri, olağan belgeler, tek yapılı şekiller): 256 KiB → 1 MiB."""
    _denetle(ad, "metin", _sonuc(ad, "metin"))


BAGLANTI_SEKILLERI = (
    "c1_p_a_href",
    "c1_td_a_href",
    "c1_p_b_oznitelikli",
    "c1_rt",
    "hata_ciplak_kucuktur",
    "hata_kapanmayan_yorum",
    "oznitelik_href_cok_oznitelikli_a",
    "oznitelik_href_varliklari",
    "gizleyici_yorum_tirnakli_gt",
    "yigin_a",
    "olagan_baglantilar",
)


@pytest.mark.parametrize("kip", ["baglanti"])
@pytest.mark.parametrize("ad", BAGLANTI_SEKILLERI)
def test_html_baglantilari_de_dogrusal_ve_bellek_sinirli(ad, kip):
    """`html_baglantilari` aynı ayrıştırıcıyı kullanır; temsilci şekillerde aynı ölçütler (çok bağlantılı belge: sonuç listesi de girdiyle doğrusaldır)."""
    _denetle(ad, kip, _sonuc(ad, kip))


# --- inceleme C1: ölçülen boyutlar -----------------------------------------------------------------------------------
# Eski (lexbor) ayrıştırıcıda 40 KB'lık `<p><b x=i>t` × 3000 girdisi 1,65 GB RSS'e çıkıyor ve 6 sn sürüyordu; `<rt>` × 65 536 (256 KiB) 17,5 sn sürüyordu.
# Ağaç kurmayan ayrıştırıcıda ikisi de milisaniyeler ve birkaç MiB'tır. Sınırlar bol (≥ 20 kat) ama eski davranışı kesin yakalar.

C1_OLCULEN = [
    ("c1_p_b_oznitelikli", 40_000, 1.0, 16 * MIB),
    ("c1_li_b_oznitelikli", 40_000, 1.0, 16 * MIB),
    ("c1_p_font_renk", 40_000, 1.0, 16 * MIB),
    ("c1_tablo_b", 40_000, 1.0, 16 * MIB),
    ("c1_rt", 256 * KIB, 3.0, 16 * MIB),
    ("c1_optgroup", 512 * KIB, 3.0, 16 * MIB),
]


@pytest.mark.parametrize(("ad", "n", "sure_sn", "bellek"), C1_OLCULEN)
def test_inceleme_c1_olculen_boyutlar_hizli_ve_dusuk_bellekli(ad, n, sure_sn, bellek):
    olcum = _olc(ad, "metin", (n,))
    assert "hata" not in olcum, olcum.get("hata")
    (o,) = olcum["olcum"]
    assert o["hata"] is None, o["hata"]
    assert o["saniye"] <= sure_sn, f"{ad}: {o['uzunluk']} karakter {o['saniye']:.2f} sn"
    assert o["tepe_artis_bayt"] <= bellek, f"{ad}: bellek artışı {o['tepe_artis_bayt'] / MIB:.0f} MiB"


# --- sınırlayıcının kendisi (tur 2, I-B): sert sınır GERÇEKTEN çalışır ---------------------------------------------------------------------------
# Windows'ta venv'in `python.exe`'si bir başlatıcıdır ve gerçek yorumlayıcıyı alt süreç olarak başlatır: `Popen.pid`'in belleğine bakmak ≈ 3 MB görür. Sınır ve sonlandırma
# bu yüzden PID'e değil iş nesnesine bağlıdır (başlatıcı + yorumlayıcı + torunlar birlikte).

_BELLEK_YUTAN = (
    "import time\n"
    "tutulan = []\n"
    "for _ in range(40):\n"
    "    tutulan.append(bytearray(16 * 1024 * 1024)); time.sleep(0.02)\n"
    "time.sleep(30)\n"
)
_UYKU = "import time; time.sleep(60)"


def test_linux_tepe_bellegi_vmhwm_satirindan_okunur():
    """Linux yolu (CI): `/proc/self/status` `VmHWM` (kB) → bayt; satır yoksa `None` (yedek `ru_maxrss`). Her platformda sınanır (metin ayrıştırması)."""
    metin = "Name:\tpython\nVmPeak:\t  900000 kB\nVmHWM:\t  123456 kB\nVmRSS:\t  100000 kB\n"
    assert dogrusal_olcum.vmhwm_oku(metin) == 123456 * 1024
    assert dogrusal_olcum.vmhwm_oku("Name:\tpython\n") is None
    assert dogrusal_olcum.tepe_bayt() > 0


def test_sert_bellek_siniri_is_nesnesiyle_uygulanir_ve_surec_kalmaz():
    """Sınırı aşan alt sürece bellek verilmez (`MemoryError`; iş nesnesi toplam taahhüdü sınırlar), tepe sınırı AŞMAZ ve iş nesnesinde süreç kalmaz."""
    bas = time.monotonic()
    sonuc = _calistir([sys.executable, "-c", _BELLEK_YUTAN], sert_bayt=200 * MIB, zaman_asimi_sn=60)
    assert sonuc["oldurulen"] and "bellek sınırı aşıldı" in sonuc["oldurulen"], sonuc
    assert sonuc["kod"] != 0
    assert time.monotonic() - bas < 25  # 30 sn'lik uykuya varmadan hata verdi
    assert sonuc["kalan_surec"] == 0, "iş nesnesinde süreç kaldı"
    if sys.platform == "win32":
        # Taahhüt tepesi iş genelinde ölçülür; sınıra dayanır ama onu bir miktar AŞAR. Ölçüm (Windows 10, CPython 3.12.12): sınır 200 MiB → tepe 214,8 MiB; sınır 300 MiB → 311,1 MiB
        # (≈ sınır + 11-15 MiB). Windows'un reddedilen son taahhüt denemesini tepeye saydığı VARSAYIMI doğrulanmadı; bu yüzden üst sınır sınır + 32 MiB.
        assert 150 * MIB <= sonuc["dis_tepe_bayt"] <= 200 * MIB + 32 * MIB, sonuc["dis_tepe_bayt"] / MIB


def test_zaman_asiminda_is_nesnesindeki_her_sey_sonlandirilir():
    """Zaman aşımında YALNIZ iş nesnesi sonlandırılır (başlatıcı ve yorumlayıcı birlikte ölür); PID aranmaz."""
    sonuc = _calistir([sys.executable, "-c", _UYKU], sert_bayt=4096 * MIB, zaman_asimi_sn=1.0)
    assert sonuc["oldurulen"] and "zaman aşımı" in sonuc["oldurulen"], sonuc
    assert sonuc["kalan_surec"] == 0, "iş nesnesinde süreç kaldı"


# --- boyut tavanı ve en kötü durum (tur 2, I-B) -------------------------------------------------------------------


def test_sekil_kayit_defteri_tutarli():
    assert set(CEKIRDEK) <= set(SEKILLER) and not set(CEKIRDEK) & set(GENIS)
    assert set(BAGLANTI_SEKILLERI) <= set(SEKILLER)
    assert set(YAPI_SINIRINI_ASAR) <= set(SEKILLER)
    assert set(TAVAN_EN_KOTU_SEKILLER) <= set(SEKILLER) and len(TAVAN_EN_KOTU_SEKILLER) == 5
    # tek yapılı (`tek_*`) şekillerin hepsi yapı sınırına takılan ailededir
    assert {ad for ad in SEKILLER if ad.startswith("tek_")} <= set(YAPI_SINIRINI_ASAR)
    # C1 sınıfları (iki aile) çekirdekte temsil edilir
    assert {"c1_p_b_oznitelikli", "c1_rt", "c1_optgroup", "c1_tablo_b"} <= set(CEKIRDEK)


def test_boyut_tavani_belgelenmis_degerde_ve_kaynak_sinirinin_altinda():
    assert kodlama.HTML_AZAMI_KARAKTER == 8_000_000
    assert kodlama.HTML_AZAMI_KARAKTER < 20 * MIB  # kaynak yanıtı sınırının (GOVDE_AZAMI_BAYT) altında
    assert kodlama.HTML_YAPI_AZAMI_KARAKTER == 1_048_576
    assert kodlama.HTML_BESLEME_PARCASI == 65_536


@pytest.mark.parametrize("ad", TAVAN_EN_KOTU_SEKILLER)
def test_tavanda_en_kotu_bes_sekil_isletim_sistemi_tepe_bellegi_sinirli(ad):
    """TAVAN boyutunda (8 MB) bilinen EN KÖTÜ beş şekilde işletim sisteminin bildirdiği tepe RSS ≤ `YAPI_TEPE_SINIRI_BAYT`.

    Düzeltmeden önce bu şekiller tek devasa etiket olarak ≈ 2,2–2,4 GB'a çıkıyordu (süreç içi örnekleyici yalnız ≈ 250 MB görmüştü: GIL). Şimdi her biri
    `HTML_YAPI_AZAMI_KARAKTER`'i aşınca bir saniyeye varmadan `html_yapi_cok_buyuk` ile reddedilir."""
    sonuc = _olc(ad, "metin", (TAVAN_N,), zaman_asimi_sn=60)
    assert "hata" not in sonuc, f"{ad}: {sonuc['hata']}"
    (o,) = sonuc["olcum"]
    assert o["hata"] == YAPI_HATASI, f"{ad}: tavanda tek yapı reddedilmedi: {o['hata']!r}"
    assert o["tepe_bayt"] <= YAPI_TEPE_SINIRI_BAYT, f"{ad}: işletim sistemi tepe belleği {o['tepe_bayt'] / MIB:.0f} MiB > {YAPI_TEPE_SINIRI_BAYT / MIB:.0f} MiB"
    assert sonuc["dis_tepe_bayt"] <= SERT_BELLEK_BAYT
    assert o["saniye"] <= 10.0, f"{ad}: ret {o['saniye']:.1f} sn sürdü"


def test_iki_eszamanli_en_kotu_is_toplam_tepe_bellegi_sinirli():
    """İki eşzamanlı iş (`HTML_AYRISTIRMA_IS_PARCACIGI` = 2: aynı süreçte iki iş parçacığı) tavanda toplam tepe ≤ `IKI_IS_TEPE_SINIRI_BAYT` (ölçülen ≈ 714 MB)."""
    ad = TAVAN_EN_KOTU_SEKILLER[0]
    assert kodlama.HTML_AYRISTIRMA_IS_PARCACIGI == 2
    sonuc = _olc(ad, "metin_cift", (TAVAN_N,), zaman_asimi_sn=90)
    assert "hata" not in sonuc, f"{ad}: {sonuc['hata']}"
    (o,) = sonuc["olcum"]
    assert o["hata"] == YAPI_HATASI
    assert o["tepe_bayt"] <= IKI_IS_TEPE_SINIRI_BAYT, f"iki iş toplam tepe {o['tepe_bayt'] / MIB:.0f} MiB > {IKI_IS_TEPE_SINIRI_BAYT / MIB:.0f} MiB"


HAM_METIN_VAKALARI = [
    pytest.param(f"ham_metin_{e}_{v}", v in HAM_METIN_RET_VARYANTLARI, id=f"{e}-{v}")
    for e in HAM_METIN_OGELERI
    for v in HAM_METIN_VARYANTLARI
    if (e, v) != ("plaintext", "etiketli_icerik")  # olağan HTML (≈ 9 sn, ham metinle ilgisiz)
]


@pytest.mark.parametrize(("ad", "ret"), HAM_METIN_VAKALARI)
def test_ham_metin_ogeleri_tavanda_yapi_siniri_ve_isletim_sistemi_belleginde(ad, ret):
    """Güvenlik incelemesi (MEDIUM): `cdata_elem` kipinde tampon denetimi TÜMÜYLE muaftı; `<script></script` + 2×X boşluk (ya da `>` en sonda) sınırı atlatıyor ve tamamlanmamış
    BİTİŞ ETİKETİNİN tamamı düzenli ifadeye giriyordu (tavanda GB'larca tepe). Muafiyet yalnız gerçekten bekleyen ham METİN içindir (`</tag` + ayırıcıyla başlamayan tampon):

    - tamamlanmamış bitiş etiketi (`ret` varyantları): script, style, textarea, title, xmp, iframe, noembed, noframes (+ `plaintext`: stdlib'de ham metin değildir, olağan yapı
      sınırı) tavanda `html_yapi_cok_buyuk` ile reddedilir;
    - kapanmayan ham metin (8 MB, düz ya da `<` ile başlayan): KABUL edilir ve işletim sistemi tepe RSS'i hedefin (≤ 400 MB; sınır 450 MiB) içinde kalır, yani ham metin
      muafiyetinin kendisi de sınırlıdır (tavan girdiyi 8 MB'la, parça büyümesi `HTML_YAPI_AZAMI_KARAKTER`'le sınırlar)."""
    sonuc = _sonuc(ad, "metin", (TAVAN_N,))
    (o,) = sonuc["olcum"]
    if ret:
        assert o["hata"] == YAPI_HATASI, f"{ad}: tavanda tek bitiş etiketi reddedilmedi: {o['hata']!r}"
    else:
        assert o["hata"] is None, f"{ad}: meşru ham metin YANLIŞLIKLA reddedildi: {o['hata']!r}"
    assert o["tepe_bayt"] <= YAPI_TEPE_SINIRI_BAYT, f"{ad}: işletim sistemi tepe belleği {o['tepe_bayt'] / MIB:.0f} MiB > {YAPI_TEPE_SINIRI_BAYT / MIB:.0f} MiB"
    assert o["saniye"] <= (10.0 if ret else MUTLAK_SURE_SN), f"{ad}: {o['saniye']:.1f} sn"


@pytest.mark.parametrize("ad", sorted(BEKLEYEN_METIN))
def test_bekleyen_metin_sonra_dev_etiket_tavanda_reddedilir_ve_bellek_sinirli(ad):
    """Sonu tamamlanmamış karakter başvurusu yüzünden bekletilen METİN muaftır; ama muaf tamponun büyümesi sonraki parçayı büyütüp tek devasa etiketi düzenli ifadeye
    TAMAMEN sokmamalı (parça büyümesi `HTML_YAPI_AZAMI_KARAKTER`'le sınırlı)."""
    (o,) = _sonuc(ad, "metin", (TAVAN_N,))["olcum"]
    assert o["hata"] == YAPI_HATASI, f"{ad}: {o['hata']!r}"
    assert o["tepe_bayt"] <= YAPI_TEPE_SINIRI_BAYT, f"{ad}: {o['tepe_bayt'] / MIB:.0f} MiB"


def test_en_kotu_etiket_olay_dongusunu_bir_saniyeden_uzun_durdurmaz():
    """M-1: stdlib düzenli ifadeleri tek çağrıda GIL'i tutar; yapı sınırı pencereyi ≈ 1 MiB'a indirdiği için en uzun tek çağrı ≈ 0,3 sn sürer. Başka bir iş parçacığının
    (hizmette: olay döngüsü) uyanmak için beklediği en uzun süre ölçülür. Düzeltmeden önce AYNI şekil tek çağrıda ≈ 2,1 sn bekletiyordu (8 MB'lık tek etiket)."""
    sonuc = _olc(TAVAN_EN_KOTU_SEKILLER[0], "metin_durak", (TAVAN_N,), zaman_asimi_sn=60)
    assert "hata" not in sonuc, sonuc.get("hata")
    (o,) = sonuc["olcum"]
    assert o["hata"] == YAPI_HATASI
    assert o["durak_sn"] is not None and o["durak_sn"] <= DURAK_SINIRI_SN, f"olay döngüsü benzeri iş parçacığı {o['durak_sn']:.2f} sn bekledi"


def test_tavan_buyuklugunde_en_yavas_kabul_edilen_sekil_hizmet_sinirinin_altinda_biter():
    """`HTML_AZAMI_KARAKTER` boyutunda EN YAVAŞ ölçülen KABUL EDİLEN şekil (çıplak `<`: etiket başına bir olay) hizmetin 45 sn sınırının çok altında bitmelidir.

    Tavan, bu şeklin ölçülen en kötü hızıyla ≤ 20 sn verecek biçimde seçilmiştir (modül notu); burada 40 sn'lik bol bir üst sınır sorulur (yavaş CI makineleri için pay;
    doğrusal olmayan bir ayrıştırıcıda dakikalarca sürer). Bellek de işletim sisteminden ölçülür (ölçülen ≈ 221 MB)."""
    sonuc = _olc("hata_ciplak_kucuktur", "metin", (kodlama.HTML_AZAMI_KARAKTER,), zaman_asimi_sn=90)
    assert "hata" not in sonuc, sonuc.get("hata")
    (o,) = sonuc["olcum"]
    assert o["hata"] is None, o["hata"]
    assert o["saniye"] < 40.0, f"{o['saniye']:.1f} sn"
    assert o["tepe_bayt"] <= YAPI_TEPE_SINIRI_BAYT, f"{o['tepe_bayt'] / MIB:.0f} MiB"
