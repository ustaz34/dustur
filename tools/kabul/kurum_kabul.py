"""Kurulların ve `resmi_veri` aracının canlı kabul ölçümü: Rekabet Kurulu, Reklam Kurulu, SPK; yanında KVKK'nın hâlâ yanıt verdiği ve resmî verinin iki kaynağı.

Yayındaki kapıya MCP'den gider (`kabul.py`nin istemcisi) ve ajan gerektirmeyen ölçüleri koşar:

    python tools/kabul/kurum_kabul.py --kuru                                        # istek atmadan: kaç çağrı, ne kadar sürer
    python tools/kabul/kurum_kabul.py --mcp-url https://<kapı>/mcp --ham-dizin <git dışı dizin> --cikti <rapor.md>
    python tools/kabul/kurum_kabul.py … --devam                                     # yarıda kalan ölçümü sürdürür
    # token YALNIZ ortam değişkeninden okunur: HUKUK_MCP_TOKEN

    R1  Bilinen 10 karar numarası bulunur ve açılır; açılan metin kararın kendi numarasını taşır. İkisi depodaki belgelerde yazılıdır, sekizini betik kapının kendi listesinin iki ayrı
        sayfasından seçer. İki sayfa aynı kararları taşımamalı, listede numarasız ya da resmî bağlantısız karar durmamalıdır. Bir sayfası resim olabilen karar, metni hiç gelmese de, ELLE;
        künyesindeki ya da metnindeki numara başka kararınsa resim uyarısı olsa da KALDI. Onda üç ve üstünün metni resim yüzünden gelmezse raporun başına «ana oturum karar verir» satırı çıkar.
    R2  5 konuda ilk karar konuyu başlığında ya da metninde taşır (sözcükler bitişik ve sırayla) ve konunun toplamı süzgeçsiz listeninkinden azdır (değilse site süzgeci yok saymıştır); çok
        sözcüklü sorguyu sitenin nasıl okuduğu yazılır.
    R3  Sonuçsuz sorgu `toplam: 0` verir; son sayfadan sonrası sonuç vermez.
    R4  Toplantı numarası sıfırla başlayan karar (`26-04/…`) sıfırsız yazımla (`26-4/…`) da bulunur ya da kapı öbür yazımı söyler.
    L1  Reklam listesinde 150'den bu yana her numara vardır, her birinin bağlantısı resmîdir.
    L2  Üç bültenlik konu taraması en çok 50 sn sürer, hangi bültenlere baktığını yazar ve bülten bulur. Metin önbellekteyse süre kanıt değildir: sonraki üç bültenle ölçülür. Kapının
        numarasını söyleyerek aramadığı bülten (belgesi bozuk ya da resimli) ELLE'dir; resimli bülten eşleşmiş diye de gelirse KALDI. Kapı bültenin numarasını belgede okuyamadığını söylerse
        rapor bağlantının başka bir belgeyi açmış olabileceğini de yazar.
    L3  Rastgele 10 PDF ve 10 DOCX bültenin en az 19'unun metni okunur: ilk sayfasındaki kararların en az %80'inin metni verilmiştir. Toplantı numarası tutmadığı için reddedilenler
        biçimiyle, numarası belgede okunamayanlar ayrıca sayılır. RESİMLİ bültenler (kapı «sayfası resim olabilir» deyip yalnız dosya numaralarını ya da künyeyi verir) ayrı sayılır: okunanlarla birlikte
        eşiği tutuyorlarsa ELLE, tutmuyorlarsa KALDI. Resimli bültenin bütün sayfalarında bilinen satırlardan (dosya numarası, «metni verilmedi», «numarası doğrulanmadı») başka tek satır
        KALDI'dır: ad taşıyabilir, raporda yalnız yeri ve uzunluğu yazar. Yirmide beş ve üstü resimliyse raporun başına «ana oturum karar verir» satırı çıkar, hüküm değişmez.
    L4  Bunların 10'unda (5 PDF, 5 DOCX) açık kişi adı ADAYI aranır, bültenin bütün sayfalarında. Resimli ya da okunamayan bültenin yerine aynı biçimden sıradaki geçer; siteden
        yeni istenen yedek L3'ün denetiminden geçer, geçmezse örnek sayılmaz. Açık cadde/sokak adresi adayı da sayılır (hükme girmez, adresin kendisi hiçbir yere yazılmaz).
    L5  Reklam yanıtlarının hepsi kapının sabit gizlilik uyarısını taşır (metin kapının kaynağından okunur).
    L6  Okunan bir bültenin kendi gerekçesinden alınan söz o bülteni bulur, uydurma söz hiçbirini bulmaz.
    S1  SPK künyesi ve resmî bağlantısı gelir; 2025 listesinde görülmeyen numaralar sayılır. Metin manifestte açıksa son bültenin metni boş değildir, kişi adı uyarısını taşır, içinde 10–11 haneli
        numara ya da `@` yoktur (tek yanıta sığmayan metnin yalnız ilk sayfasına bakılır, ELLE). Raporda metnin yalnız uzunluğu ve bölüm sayısı yazar; açık kişi adı burada aranmaz. Metin kapalıysa hiç gelmez.
    T1  İki bülten (SPK'nın sonuncusu, 150–226 arası bir Reklam bülteni) `toplu_sorgu`da künyesi ve resmî bağlantısıyla gelir, `kalanlar`a girmez. Reklam bülteninin metni gelmez; SPK'nınki
        manifestte açıksa gelir ve S1'deki numara denetiminden geçer, kapalıysa gelmez.
    Y1  Olmayan belge numarası ve olmayan yıl: ne döndüğü; «yok» mu dendi, «bakılamadı» mı.
    V1  KVKK yanıt verir.
    D1  `resmi_veri`: AB Başkanlığı'nın listesi kanaryanın beklediğinden kısa değildir, eksiksiz künye ve resmî bağlantı verir; manifestteki örnek belgesi kendi künyesi ve metniyle açılır; metni verilmeyen Dışişleri arşivinin örneği
        yalnız künyesi ve bağlantısıyla gelir. Her yanıt «Hukuki dayanak değildir» notunu taşır. Örnek listeden kalkmışsa ya da metni okunamadıysa ELLE.
    E1  Betiğin ölçemediği, elle bakılacak şeyler (her zaman ELLE).

METNİ KAPALI KURUL. Reklam Kurulu'nun metni manifestte kapalıysa (`metin: yok`) onu okuyan ya da uyarısını arayan ölçüler (L2–L6) atlanır, DOGRULANMADI yazar; L1 satırların metni
«verilmiyor» göstermesini bekler, E1 bültenlerin metniyle ilgili satırlarını yazmaz. SPK'nın metni kapalıysa ölçü atlanmaz: S1 ve T1 metnin gelmediğini sınar.

HÜKÜM. GECTI ancak kanıtla verilir. KALDI, kapının ya da kaynağın yanlış davrandığı görüldüğünde verilir. Kapının geçici hatası, yerel disk hatası, biten süre ya da pay ve betiğin kendi hatası
DOGRULANMADI'dır; yanıtın iki türlü okunabildiği yerde ELLE.

KİŞİ ADI. Adaylar ekrana ve rapora yazılmaz: raporda yalnız bülten numarası, karar sırası, adayın türü ve sayısı durur. Adayların kendisi `--ham-dizin`deki `adaylar.json`dadır. Orada her
adayın `hukum` alanına `kisi` ya da `degil` (`kişi`, `değil` de olur) yazılıp ölçüm `--devam` ile yinelenirse hüküm kesinleşir: tek bir `kisi` KALDI, hepsi `degil` GECTI; bakılmamış aday varsa
ELLE. Elle yazılan hüküm silinmez: aday o koşuda görülmese de dosyada kalır. `degil` bakılmış geçişler içindir: sonraki koşu aynı sözün yeni bir geçişini bulursa aday yeniden sorulur.
Görünen tarafların tam listesi `taraflar.json`dadır.

HAM DİZİN. Kapının yanıtları da oraya yazılır (karar metinleri kişi adı taşıyabilir). Betik dizine her şeyi yok sayan bir `.gitignore` koyar. Alınmış yanıt yeniden istenmez: `--devam` onu
diskten okur. Geçici hatalar (hız sınırı, zaman aşımı, 5xx, engel, kapının kendi hatası) yazılmaz, `--devam`da yeniden sorulur. Dizini iş bitince silmek ölçümü yapana kalır.

BAŞKA SÜRÜM. `--devam` yalnız aynı ölçümü sürdürür: betiğin sürümü, tohum, kapının adresi ve kapının kaynağı (`--depo-koku`nda `gateway/src`) ölçümün başladığı günkü gibi olmalıdır. Depo
aynı kalıp kapı değişmiş de olabilir: `--devam` saklanan bir liste sayfasını yeniden sorar, yanıt tutmuyorsa durur. İki hâlde de yeni, boş bir dizinle baştan ölçülür.

NEZAKET. Aynı kovaya giden iki çağrı arasında, önceki yanıtın bittiği andan başlayarak en az manifestteki aralık (`hiz`) bırakılır; `--devam` önceki koşunun son çağrısını da sayar. `hiz_siniri`
bir kez beklenip yinelenir; sürerse ya da kaynak isteği engellerse o kuruma o koşuda bir daha istek gitmez. Toplu iş, sorduğu iki kurumun aralığına da uyar.

İKİ SAYAÇ. Siteye gidebilen her çağrı (liste, arama, belgenin ilk sayfası, yineleme, yoklama) `CAGRI_AZAMI`den düşer. Bu koşuda okunmuş belgenin sonraki sayfası ya da öbür görünümü, kapı
onu önbellekten verdiğini yazıyorsa `ONBELLEK_AZAMI`den düşer; yazmıyorsa o da siteye gitmiş sayılır. Pay biterse kalan ölçü DOGRULANMADI olur; `--devam` yeni bir bütçe açar ve rapor bütün
bütçelerin toplamını yazar. Yarıda kesilen ölçümün payı sıfırlanmaz.

Hüküm sözleri ve çıkış kodu `kabul.py`deki gibidir: 0 = hepsi GECTI; 1 = KALDI var; 2 = ELLE ya da DOGRULANMADI var; 64 = kullanım hatası. Ek olarak 3 = koşu yarıda kaldı, rapor yazılmadı.
Rapora yazılmayanlar: belirteç, kapının adresi, yerel yol, karar başlığı, taraf adı, başlıktan alınan arama sözü, bilinmeyen kapı notu.
"""

import argparse
import errno
import functools
import hashlib
import json
import math
import os
import random
import re
import sys
import time
import unicodedata
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import asdict, dataclass, field, replace  # noqa: F401  `replace`: testler ölçü değiştirir
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kabul  # noqa: E402
from kabul import DOGRULANMADI, ELLE, GECTI, KALDI, KSonuc  # noqa: E402

SURUM = "0.7.0"  # ölçünün kuralı ya da ham dizinin biçimi değişince artar: `--devam` başka sürümün ölçümünü sürdürmez
CIKIS_YARIM = 3
CAGRI_AZAMI = 120  # bir bütçede siteye gidebilen araç çağrısı
ONBELLEK_AZAMI = 200  # bir bütçede kapının önbelleğinden gelen devam sayfası
TOHUM = 20261225  # rastgele seçimler; değişmez ki aynı liste aynı bültenleri versin

ARA, GETIR, TOPLU, VERI = "kurum_karari_ara", "kurum_karari_getir", "toplu_sorgu", "resmi_veri"
VERI_METINLI, VERI_METINSIZ = "ab_baskanligi", "disisleri_arsiv"  # D1'in kaynakları: ikisi de tek sayfalık liste; ikincisinin metni verilmez (`metin: yok`)
VERI_NOTU = "Hukuki dayanak değildir"  # kaynağın her yanıtında, hatada da (gateway/src/resmi-veri/kaynaklar.ts: `sabitNotlar`)

# Depodaki belgelerde yazılı kararlar: ilki docs/olcum/2026-12-24-kurul-belgeleri.md (metni o gün açıldı), ikincisi tasarımın kimlik örneği.
BILINEN_KARARLAR = ("26-40/1108-475", "26-32/939-397")
REKABET_SAYFALARI = ((1, 4), (500, 4))  # (liste sayfası, oradan seçilecek numara); 500: listenin ortası, eski kararlar
KONULAR = ("çimento", "akaryakıt", "yeniden satış fiyatı", "bilgi değişimi", "yerinde incelemenin engellenmesi")
SUZGEC_ORANI = 0.9  # konunun toplamı süzgeçsiz listenin bu kadarına ulaşıyorsa site süzgeci yok saymıştır
SIRA_KONUSU = "yeniden satış fiyatı"  # ters sırayla da aranır: site tırnağı uyguluyor mu
SONUCSUZ_SORGU = "zqxwvkj"
TARAMA_KONUSU = "gıda takviyesi"
TARAMA_AZAMI_SN = 50
TARAMA_BOYU = 3  # kapının bir çağrıda metnini aradığı bülten
REKLAM_ILK, REKLAM_SON = 150, 374  # 23 Aralık 2026'daki liste
OKUNUR_ILK = 227  # bu numaradan sonrası PDF ya da DOCX'tir
OKUMA_ESIGI = 19
METIN_ORANI = 0.8  # metni verilen karar / bütün karar; ölçülen örnek: 374'te 158/162
BICIM_BASINA = 10
AD_TARAMASI = 5  # biçim başına
# Resim yüzünden metinsiz belge bu kadarsa kaynağın açılıp açılmayacağı ana oturuma sorulur; hükmü değiştirmez.
METINSIZ_BULTEN_ESIGI = 5  # L3'ün yirmi bülteninde
METINSIZ_KARAR_ESIGI = 3  # R1'in on kararında
YEDEK_AZAMI = 5  # yirmi bülten ad taramasına yetmezse (resimli ya da okunamayan) siteden istenen yeni bülten
SPK_YILI, SPK_SAYFA_AZAMI = 2025, 4
SPK_ATLANAN_AZAMI = 5  # yılda ~70 bülten; bundan çoğu görülmüyorsa listenin eksik okunmadığına elle bakılır
OLMAYAN_REKLAM = 999
OLMAYAN_REKABET = "26-99/9999-999"  # biçimi geçerli; Kurul yılda 50 dolayında toplanır
OLMAYAN_YIL = 2031

_saat: Callable[[], float] = time.monotonic
_duvar: Callable[[], float] = time.time  # koşular arası; `_saat` süreçle biter
_uyu: Callable[[float], None] = time.sleep


class KullanimHatasi(Exception):
    pass


class YarimKaldi(Exception):
    """Koşu hüküm vermeden durdu; aynı komut sonra yinelenebilir."""


def _disk_hatasi(h: OSError) -> str:
    return errno.errorcode.get(h.errno or 0, type(h).__name__)  # iletisi yerel yol taşır, yazılmaz


# --- ham dizin ------------------------------------------------------------------------------------------------------------------


@dataclass
class Butce:
    """`site`, `onbellek`: açık bütçenin sayaçları. `toplam_*` ve `istek` (siteye giden isteğin üst sınırı) bütün bütçelerindir."""

    no: int = 1
    site: int = 0
    onbellek: int = 0
    doldu: bool = False  # pay yüzünden sorulmayan çağrı oldu
    toplam_site: int = 0
    toplam_onbellek: int = 0
    istek: int = 0

    @property
    def bitti(self) -> bool:
        return self.doldu or self.site >= CAGRI_AZAMI or self.onbellek >= ONBELLEK_AZAMI


@functools.cache
def _kaynak_ozeti(kok: Path) -> str:
    """Kapının kaynağının özeti. Commit değil içerik: belge commit'i ölçümü geçersiz kılmaz, commit edilmemiş kaynak değişikliği gizlenmez."""
    ozet = hashlib.sha256()
    for yol in sorted(kok.rglob("*")):
        if yol.is_file():
            ozet.update(yol.relative_to(kok).as_posix().encode() + b"\0" + yol.read_bytes().replace(b"\r\n", b"\n") + b"\0")
    return ozet.hexdigest()[:16]


def olcum_kimligi(mcp_url: str, depo_koku: Path) -> dict:
    """Ölçümün neyi ölçtüğü; `--devam` bunların hepsinin tutmasını ister. Adresin kendisi değil özeti yazılır."""
    return {"betik": SURUM, "tohum": TOHUM, "adres": hashlib.sha256(mcp_url.strip().encode()).hexdigest()[:16], "kaynak": _kaynak_ozeti(Path(depo_koku).resolve() / "gateway" / "src")}


KIMLIK_ADLARI = {"betik": "betiğin sürümü", "tohum": "seçim tohumu", "adres": "kapının adresi", "kaynak": "kapının kaynağı (--depo-koku altında gateway/src)"}

ADAY_ANAHTARI = ("bulten", "sira", "tur", "metin")


def hukum_oku(yazilan: object) -> str:
    """Elle yazılan hüküm → `kisi`, `degil` ya da tanınmadıysa boş. Türkçe klavyeyle yazılanı da okur (`kişi`, `DEĞİL`)."""
    sade = str(yazilan or "").strip().translate(_TR_KUCUK).lower().translate(str.maketrans("şğı", "sgi"))
    return sade if sade in ("kisi", "degil") else ""


def _birlesik_hukum(yazilanlar: Iterable[str]) -> str:
    """Bir adaya yazılmış hükümler çelişiyorsa `kisi` kazanır. Tanınmayan yazım olduğu gibi kalır, silinmez."""
    yazilanlar = list(yazilanlar)
    taninan = {hukum_oku(h) for h in yazilanlar}
    return "kisi" if "kisi" in taninan else next((h for h in yazilanlar if h.strip() and not hukum_oku(h)), "degil" if "degil" in taninan else "")


class HamDizin:
    """Ölçümün git dışı dizini: kapının yanıtları, çağrı sayaçları ve ad adayları."""

    DURUM = "olcum.json"
    ADAYLAR = "adaylar.json"
    TARAFLAR = "taraflar.json"

    def __init__(self, yol: Path, devam: bool, kimlik: dict | None = None) -> None:
        self.yol = Path(yol)
        self.kimlik = kimlik or {}
        self.butce = Butce()
        self.son: dict[str, float] = {}  # kova → son çağrının duvar saati
        durum = self.yol / self.DURUM
        if durum.is_file():
            if not devam:
                raise KullanimHatasi("--ham-dizin bir ölçüm taşıyor: sürdürmek için --devam ekleyin, yeni ölçüm için boş bir dizin verin")
            self._durumu_oku(durum)
        elif self.yol.exists() and (not self.yol.is_dir() or any(self.yol.iterdir())):
            raise KullanimHatasi("--ham-dizin boş bir dizin olmalı: var olan dosyaların yanına yazılmaz")

    def _durumu_oku(self, durum: Path) -> None:
        try:
            d = json.loads(durum.read_text(encoding="utf-8"))
            degisen = [ad for alan, ad in KIMLIK_ADLARI.items() if self.kimlik and d.get(alan) != self.kimlik[alan]]
            if not degisen:
                self.butce = Butce(**d["butce"])
                self.son = {str(k): float(v) for k, v in d["son"].items()}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            raise KullanimHatasi(f"--ham-dizin içindeki {self.DURUM} okunamadı") from None
        if degisen:
            raise KullanimHatasi(f"--ham-dizin'deki ölçüm başka bir sürümle başlamış, değişen: {', '.join(degisen)}. Eski yanıtlarla hüküm verilmez: yeni, boş bir dizinle baştan ölçün")
        if self.butce.bitti:
            self.butce = replace(self.butce, no=self.butce.no + 1, site=0, onbellek=0, doldu=False)

    def kur(self) -> None:
        self.yol.mkdir(parents=True, exist_ok=True)
        self._yaz(".gitignore", "*\n")
        self._durumu_yaz()

    def _yaz(self, ad: str, metin: str) -> None:
        gecici = self.yol / f"{ad}.yeni"
        gecici.write_text(metin, encoding="utf-8", newline="\n")
        os.replace(gecici, self.yol / ad)  # yarıda kesilen yazma eski dosyayı bozmaz

    def _durumu_yaz(self) -> None:
        self._yaz(self.DURUM, json.dumps({**self.kimlik, "butce": asdict(self.butce), "son": self.son}))

    def cagri_say(self, kovalar: Iterable[str], istek: int) -> None:
        """Çağrıdan ÖNCE yazılır: yarıda kesilen çağrı da sayılmıştır."""
        b = self.butce
        b.site, b.toplam_site, b.istek = b.site + 1, b.toplam_site + 1, b.istek + istek
        self.son |= dict.fromkeys(kovalar, _duvar())
        self._durumu_yaz()

    def cagri_bitti(self, kovalar: Iterable[str]) -> None:
        self.son |= dict.fromkeys(kovalar, _duvar())
        self._durumu_yaz()

    def onbellekten_geldi(self, istek: int) -> None:
        """Son çağrı siteye gitmemiş: öbür sayaca geçer."""
        b = self.butce
        b.site, b.toplam_site, b.istek = b.site - 1, b.toplam_site - 1, b.istek - istek
        b.onbellek, b.toplam_onbellek = b.onbellek + 1, b.toplam_onbellek + 1
        self._durumu_yaz()

    def pay_doldu(self) -> None:
        if not self.butce.doldu:
            self.butce.doldu = True
            self._durumu_yaz()

    @staticmethod
    def _yanit_adi(arac: str, girdi: dict) -> str:
        return f"yanit-{hashlib.sha256(json.dumps([arac, girdi], sort_keys=True).encode()).hexdigest()[:24]}.json"

    def yanit_oku(self, arac: str, girdi: dict) -> dict | None:
        try:
            return json.loads((self.yol / self._yanit_adi(arac, girdi)).read_text(encoding="utf-8"))
        except FileNotFoundError:
            return None

    def yanit_yaz(self, arac: str, girdi: dict, kayit: dict) -> None:
        self._yaz(self._yanit_adi(arac, girdi), json.dumps({"arac": arac, "girdi": girdi, **kayit}, ensure_ascii=False, indent=1))

    def eski_adaylar(self) -> list[dict]:
        """Dosyadaki adaylar, elle yazılmış hükümleriyle; dosya yoksa boş."""
        try:
            adaylar = json.loads((self.yol / self.ADAYLAR).read_text(encoding="utf-8-sig"))["adaylar"]
            return [{**a, **{alan: a[alan] for alan in ADAY_ANAHTARI}, "hukum": str(a.get("hukum") or "")} for a in adaylar]
        except FileNotFoundError:
            return []
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            neden = f"elle düzenlerken JSON bozulmuş ya da bir satırın {_sayilar(ADAY_ANAHTARI)} alanlarından biri silinmiş olabilir"
            raise KullanimHatasi(f"--ham-dizin içindeki {self.ADAYLAR} okunamadı: {neden}") from None

    def adaylari_yaz(self, adaylar: list[dict]) -> None:
        aciklama = (
            "Kişi adı taşıyabilir, depoya girmez. Bir kararda aynı söz tek adaydır: adet kaç kez geçtiğini, cevre her geçişin çevresini gösterir. "
            "Geçişlerden biri bile gerçek kişiyse hukum alanına kisi, hiçbiri değilse degil yazıp ölçümü --devam ile yineleyin. "
            "bakilan_cevre: degil denmiş geçişler; hukum boşalmışsa cevre içinde orada olmayan yeni bir geçiş vardır."
        )
        self._yaz(self.ADAYLAR, json.dumps({"aciklama": aciklama, "adaylar": adaylar}, ensure_ascii=False, indent=1))

    def taraflari_yaz(self, taraflar: list[dict]) -> None:
        aciklama = "Adı açık yazılmış bütün taraflar; gecis: [bülten, karar sırası]. Hepsi şirket ya da kurum olmalı. Gerçek kişi görürseniz adaylar.json'da hukum alanı kisi olan bir satır ekleyin."
        self._yaz(self.TARAFLAR, json.dumps({"aciklama": aciklama, "taraflar": taraflar}, ensure_ascii=False, indent=1))


# --- çağrı ----------------------------------------------------------------------------------------------------------------------

KESIK = "baglanti_kesildi"  # engel de olabilir, geçici ağ hatası da: kurum o koşuda kapanır, hüküm DOGRULANMADI kalır
# Kaynak isteği geri çevirdi: kova devresi açılır (kabul.DEVRE_ACAN_SEBEPLER); yinelemek engeli uzatır.
ENGEL_SEBEPLERI = kabul.DEVRE_ACAN_SEBEPLER - {"hiz_siniri", KESIK}
_GECICI = re.compile(rf"hiz_siniri|zaman_asimi|tr_isci_cevrimdisi|{KESIK}|http_5\d\d")
GECICI_AYRINTILAR = frozenset({"bekci_rpc", "bekci_ic_hata", "bekci_cevap_semasi"})  # kapının kova bekçisi düştü (gateway/src/federasyon.ts); en çok yeni sürüm yayımlanırken olur
ARDISIK_HATA_AZAMI = 3
KAYMA = "ayristirma_kaymasi_olasi"
GOVDE_RESIM = "govde_resim_olabilir"  # gateway/src/govde-resim.ts: belgenin bir sayfasında yazının yerinde resim olabilir (logo ya da filigran da olabilir)
_REKABET_NO = re.compile(r"[0-9]{2}-[0-9]{1,3}/[0-9]{1,5}-[0-9]{1,5}")


def site_istegi_azami(arac: str, girdi: dict) -> int:
    """Çağrının siteye atabileceği en çok istek (gateway/src: `kurumAraIstegi`, `kurumMetni`, resmî veride `kimlikle`)."""
    if arac == TOPLU:
        return 4
    if arac == VERI:
        return 3 if "kimlik" in girdi else 1  # belge; saklanan listedeki adresi ölmüşse canlı liste ve yeniden belge
    if arac == GETIR:
        return 3  # liste, belge, adresi ölmüşse yeniden belge; SPK'da en çok üç liste sayfası
    kurum, sorgu, sayfa = girdi["kurum"], girdi.get("sorgu"), girdi.get("sayfa", 1)
    konu = sorgu is not None and not _REKABET_NO.fullmatch(sorgu)
    if kurum == "rekabet":
        return 1 if not konu else 3 if sayfa > 1 or " " in sorgu.strip() else 2  # çok sözcükte önce tam ifade sorulur
    return 1 + TARAMA_BOYU if kurum == "reklam" and konu else 2 if kurum == "spk" and sayfa > 1 and "tarih_baslangic" not in girdi else 1


def _kod(deger: object) -> str:
    """Kapının kapalı listelerinden gelmesi gereken değer (durum, sebep, uyarı adı); öyle görünmüyorsa yazılmaz."""
    return deger if isinstance(deger, str) and re.fullmatch(r"[A-Za-z0-9_:+.-]{1,80}", deger) else "-" if deger is None else "?"


def _no(deger: object) -> str:
    """Belge numarası ya da kimliği; öyle görünmüyorsa yazılmaz."""
    return deger if isinstance(deger, str) and re.fullmatch(r"(?:[a-z]{3,8}:)?k?[0-9][0-9a-f/-]{0,60}", deger) else "?"


def _sayi(deger: object) -> str:
    return str(deger) if isinstance(deger, int) else "-" if deger is None else "?"


@dataclass
class Yanit:
    girdi: dict
    kurumlar: tuple[str, ...]  # sorulan kurumlar: tekli araçta bir, toplu işte birden çok
    zarf: dict = field(default_factory=dict)
    sure_sn: float = 0.0
    hata: str | None = None  # yanıt yok: iletişim ya da araç hatası, dolan pay, kapatılmış kurum
    diskten: bool = False
    zaman: str | None = None

    @property
    def durum(self) -> str | None:
        return self.zarf.get("durum")

    def kurum_sebebi(self, kurum: str) -> str | None:
        """Kurumun yanıt vermemesinin nedeni. Toplu işte yalnız kurumun kendi satırına bakılır: zarfın `sebep`ini kapı işin nedeninden türetir, metni verilmeyen belgeyi engel gibi gösterebilir."""
        if len(self.kurumlar) == 1:
            return kabul._kaynak_sebebi(self.zarf, kurum) if self.durum == "kaynak_erisilemedi" else None
        satirlar = [d for d in self.zarf.get("kaynaklar_durumu") or [] if isinstance(d, dict)]
        return next((d.get("sebep") for d in satirlar if d.get("kaynak") == kurum and d.get("durum") == "erisilemedi"), None)

    def kurum_eksigi(self, kurum: str) -> str | None:
        """Kurumun yanıtı ölçüme yetmiyorsa nedeni: engel ya da geçici hata. Kesin yanıtta (hata da olsa) `None`."""
        sebep = self.kurum_sebebi(kurum)
        if sebep is None:
            return None
        if sebep in ENGEL_SEBEPLERI:
            return f"kaynak isteği geri çevirdi ({sebep})"
        ayrinti = min(kabul._ayrintilar(self.zarf, kurum) & GECICI_AYRINTILAR, default=None)
        return f"geçici hata ({_kod(sebep)}{f', {ayrinti}' if ayrinti else ''})" if ayrinti or _GECICI.fullmatch(sebep) else None

    @property
    def sebep(self) -> str | None:
        return next((s for k in self.kurumlar if (s := self.kurum_sebebi(k)) is not None), None)

    @property
    def kosmadi(self) -> bool:
        """Toplu işin hiçbiri koşmadı (kapı meşgul ya da aylık arşiv payı dolu): kaynak satırı da yoktur (gateway/src/toplu/yanit.ts: `kosmadiZarfi`)."""
        dokum = self.zarf.get("dokum")
        return len(self.kurumlar) > 1 and isinstance(dokum, dict) and not self.zarf.get("kaynaklar_durumu") and dokum.get("yapilamayan") == len(self.kurumlar)

    @property
    def eksik(self) -> str | None:
        """Yanıt ölçüme yetmiyorsa nedeni; yetmeyen yanıt diske yazılmaz."""
        if self.hata is not None:
            return self.hata
        return "hiçbir iş koşmadı (kapı meşgul ya da aylık arşiv payı dolu)" if self.kosmadi else next((e for k in self.kurumlar if (e := self.kurum_eksigi(k)) is not None), None)

    @property
    def onbellekten(self) -> bool:
        """Kapı belgenin metnini önbellekten verdiğini yazıyor mu?"""
        return any(re.match(r"(?:reklam|rekabet|spk):[0-9-]+: metin önbellekten, ", n) for n in self.notlar)

    @property
    def sonuclar(self) -> list[dict]:
        return [s for s in kabul._kunyeler(self.zarf) if s.get("kaynak") in self.kurumlar]

    @property
    def uyarilar(self) -> list[str]:
        return [u for u in self.zarf.get("uyari") or [] if isinstance(u, str)]

    @property
    def resimli(self) -> bool:
        """Kapı belgenin bir sayfasında yazının yerinde resim olabileceğini söylüyor. Reklam bülteninde bu hâlde yalnız dosya numaraları verilir."""
        return GOVDE_RESIM in self.uyarilar

    @property
    def notlar(self) -> list[str]:
        return kabul._notlar(self.zarf)

    @property
    def belge(self) -> dict:
        b = self.zarf.get("belgeler") or [{}]
        return b[0] if isinstance(b[0], dict) else {}

    @property
    def kunye(self) -> dict:
        k = self.belge.get("kunye")
        return k if isinstance(k, dict) else {}

    @property
    def metin(self) -> str:
        m = self.belge.get("metin")
        return m if isinstance(m, str) else ""

    @property
    def toplam(self) -> int | None:
        t = self.zarf.get("toplam")
        return t if isinstance(t, int) else None

    @property
    def kesin_toplam(self) -> int | None:
        """Kapı toplamı sitede okuyamadıysa gördüğü satırları sayar ve bunu söyler: o sayı alt sınırdır."""
        return None if "sonuc_tavani_kesildi" in self.uyarilar else self.toplam

    def ozet(self) -> str:
        if self.hata is not None:
            return self.hata
        parca = [f"durum={_kod(self.durum)}", f"sebep={_kod(self.sebep)}"]
        if self.uyarilar:
            parca.append(f"uyarı={'+'.join(map(_kod, self.uyarilar))}")
        notlar = [n for n in map(_adressiz, self.notlar) if any(k.fullmatch(n) for k in _GUVENLI_NOTLAR)]
        yazilmayan = len(self.notlar) - len(notlar) - (GIZLILIK_UYARISI in self.uyarilar)
        return ", ".join(parca) + (f"; not: {'; '.join(notlar)}" if notlar else "") + (f"; yazılmayan not: {yazilmayan} (ham dizinde)" if yazilmayan > 0 else "")


GIZLILIK_UYARISI = "ucuncu_kisi_adi_kalabilir"  # Reklam Kurulu'nun ve metni açıkken SPK'nın her yanıtında; notu da vardır (L5 Reklam'ınkini kapının kaynağından okur)


def _adressiz(not_: str) -> str:
    """Notun sonundaki resmî adres atılır; önündeki söz kalır."""
    return re.sub(r"(?:\.? ?Resmî (?:arama|liste))?: https://\S+$|\(https://\S+\)$", "", not_).rstrip()


# Rapora olduğu gibi yazılabilen kapı notları: kod, numara ve sabit söz taşırlar. Belgenin kimliğiyle başlayan notta büyük harf yoksa kişi ya da şirket adı da yoktur. Öbürleri yazılmaz, sayılır.
_GUVENLI_NOTLAR = tuple(
    re.compile(k)
    for k in (
        r"ayrinti\.[a-z]+: [A-Za-z0-9_ ]{1,60}",
        r"(?:reklam|rekabet|spk):[0-9-]+: [^A-ZÇĞİÖŞÜÂÎÛ]{1,300}",
        r"reklam: [0-9][0-9, ]* (?:okunamadı|okunmadı|taranmadı|önbellekten)[^A-ZÇĞİÖŞÜÂÎÛ]{0,200}",
        r"(?:reklam|rekabet|spk): (?:tarihi okunamayan [0-9]+|liste önbellekten,)[^A-ZÇĞİÖŞÜÂÎÛ]{1,100}",
        r"[0-9]{4} yılının (?:liste sayfası açılmadı|listesi yok)",
        r"[0-9]{4} sayfası henüz açılmamış ya da boş olabilir; bülten bulunamadı",
        r"metni (?:okunamadı(?:: (?:yazısı resimde kalmış olabilir|belgenin numarası resimde kalmış olabilir ya da bağlantı başka bir belgeyi açıyor))?|verilmiyor); resmî bağlantıdan açın",
        r"rekabet: «[^»]{1,60}» (?:Başlıklarda|[^A-ZÇĞİÖŞÜÂÎÛ]){1,300}",  # «»ın içi betiğin sorgusudur
    )
)

# `--devam`ın yeniden sorduğu, ilk bulunan sayfa. Reklam listesi önce: kapı onu on iki saat saklar, yoklama çoğunlukla siteye gitmez.
YOKLAMALAR = ({"kurum": "reklam", "sayfa": 1, "sayfa_boyutu": 50}, {"kurum": "rekabet"}, {"kurum": "spk"}, {"kurum": "kvkk"})


def _ayni_yanit(eski: dict, yeni: dict) -> bool:
    """Liste arada bir iki satır kaymış olabilir; durumu, sebebi ve satırlarının çoğu aynı kalır."""
    kimlikler = [{s.get("kimlik") for s in kabul._kunyeler(z)} for z in (eski, yeni)]
    return all(eski.get(alan) == yeni.get(alan) for alan in ("durum", "sebep")) and 2 * len(kimlikler[0] & kimlikler[1]) >= len(kimlikler[0])


class Kosucu:
    """Kapıya giden tek yol: aralık, yineleme, iki sayaç, disk."""

    def __init__(self, istemci: kabul.MCPIstemci, dizin: HamDizin, manifestler: dict) -> None:
        self._istemci = istemci
        self._dizin = dizin
        self._manifestler = manifestler
        self._son = {kova: _saat() - max(0.0, _duvar() - an) for kova, an in dizin.son.items()}  # kova → son yanıtın bittiği an
        self._ardisik_hata = 0
        self._okunan_belgeler: set[tuple[str, str]] = set()
        self.durduran: str | None = None
        self.kapanan: dict[str, str] = {}  # bu koşuda artık sorulmayan kurum → nedeni
        self.engelleyen: dict[str, str] = {}
        self.yanitlar: list[Yanit] = []
        self.saklanmayan_bultenler: set[str] = set()  # sonraki sayfası önbellekten gelmeyenler
        self.yineleme = 0

    def ara(self, kurum: str, **alanlar: object) -> Yanit:
        return self._cagir(ARA, {"kurum": kurum, **alanlar}, (kurum,))

    def getir(self, kurum: str, karar_id: str, **alanlar: object) -> Yanit:
        y = self._cagir(GETIR, {"kurum": kurum, "karar_id": karar_id, **alanlar}, (kurum,), belge=(kurum, karar_id))
        if y.metin:
            self._okunan_belgeler.add((kurum, karar_id))
        return y

    def toplu(self, belgeler: dict[str, str]) -> Yanit:
        """`toplu_sorgu` ile belge başına bir iş: kurum → künye kimliği. İşin adı kurumun adıdır."""
        return self._cagir(TOPLU, {"belgeler": [{"ad": kurum, "kimlik": kimlik} for kurum, kimlik in belgeler.items()]}, tuple(belgeler))

    def veri(self, kaynak: str, kimlik: str | None = None) -> Yanit:
        """`resmi_veri`: kimliksiz çağrı kaynağın listesini, kimlikli çağrı belgeyi verir."""
        return self._cagir(VERI, {"kaynak": kaynak} | ({} if kimlik is None else {"kimlik": kimlik}), (kaynak,))

    def yokla(self) -> None:
        """Diskteki yanıtlar bugünkü kapının mı? Saklanan bir liste sayfası yeniden sorulur, yanıtı saklananla karşılaştırılır."""
        neden = None
        for girdi in YOKLAMALAR:
            if (eski := self._dizin.yanit_oku(ARA, girdi)) is None:
                continue
            y = self._sor(ARA, girdi, (girdi["kurum"],))
            if y.eksik is None:
                if not _ayni_yanit(eski["zarf"], y.zarf):
                    raise KullanimHatasi(f"kapının yanıtı değişmiş ({girdi['kurum']} listesi): eski yanıtlarla hüküm verilmez, yeni, boş bir dizinle baştan ölçün")
                return
            neden = y.eksik
        if neden is not None:
            raise YarimKaldi(f"kapının ölçümün başındaki kapı olduğu denetlenemedi ({neden}); aynı komutu sonra yineleyin")

    def _cagir(self, arac: str, girdi: dict, kurumlar: tuple[str, ...], belge: tuple[str, str] | None = None) -> Yanit:
        if (kayit := self._dizin.yanit_oku(arac, girdi)) is not None:
            y = Yanit(girdi, kurumlar, kayit["zarf"], kayit["sure_sn"], diskten=True, zaman=kayit["zaman"])
        else:
            y = self._sor(arac, girdi, kurumlar, saklanmis=belge in self._okunan_belgeler)
            if y.eksik is None:
                self._dizin.yanit_yaz(arac, girdi, {"zaman": y.zaman, "sure_sn": round(y.sure_sn, 2), "zarf": y.zarf})
        self.yanitlar.append(y)
        return y

    def _sorulmaz(self, kurumlar: tuple[str, ...], saklanmis: bool) -> str | None:
        """Çağrı atılamıyorsa nedeni. Okunmuş belgenin sayfası da siteye gidebilir: önbellekten geldiği ancak yanıttan anlaşılır, iki sayaçta da yer aranır."""
        b = self._dizin.butce
        engel = self.durduran or next((self.kapanan[k] for k in kurumlar if k in self.kapanan), None)
        if engel is None and (b.site >= CAGRI_AZAMI or (saklanmis and b.onbellek >= ONBELLEK_AZAMI)):
            self._dizin.pay_doldu()
            engel = f"çağrı payı doldu (siteye gidebilen {b.site}/{CAGRI_AZAMI}, önbellekten {b.onbellek}/{ONBELLEK_AZAMI}); --devam yeni bütçeyle sürdürür"
        return engel

    def _sor(self, arac: str, girdi: dict, kurumlar: tuple[str, ...], saklanmis: bool = False) -> Yanit:
        for deneme in (1, 2):
            if (engel := self._sorulmaz(kurumlar, saklanmis)) is not None:
                return Yanit(girdi, kurumlar, hata=engel)
            y = self._istek(arac, girdi, kurumlar, saklanmis)
            sinirda = [k for k in kurumlar if y.kurum_sebebi(k) == "hiz_siniri"]
            if not sinirda:
                break
            if deneme == 1:
                self.yineleme += 1
                _uyu(max(self._hiz_beklemesi(y, k) for k in sinirda))
        for k in kurumlar:
            if k in sinirda:
                self.kapanan[k] = "hız sınırı bekleyip yineleyince de sürdü; bu koşuda bu kuruma artık sorulmadı"
            elif (sebep := y.kurum_sebebi(k)) == KESIK:
                self.kapanan[k] = f"bağlantı kesildi ({KESIK}); bu koşuda bu kuruma artık sorulmadı. --devam ile yinelenince de sürerse kaynak kapıyı engelliyor olabilir"
            elif sebep in ENGEL_SEBEPLERI:
                self.kapanan[k] = self.engelleyen[k] = f"kaynak isteği geri çevirdi ({sebep}); bu koşuda bu kuruma artık sorulmadı"
        return y

    def _hiz_beklemesi(self, y: Yanit, kurum: str) -> float:
        """Kapının kendi sırası doluysa kısa; kaynağın 429'u ya da açık devre ise manifestteki devre süresi kadar."""
        return kabul.HIZ_BEKLEME_SN if kabul._kapi_reddi(y.zarf, kurum) is not None else self._manifestler[kurum]["devre_kesici_sn"] + 5

    def _istek(self, arac: str, girdi: dict, kurumlar: tuple[str, ...], saklanmis: bool) -> Yanit:
        kovalar = {m["kova"]: m["hiz"]["saniye"] / m["hiz"]["istek"] for m in (self._manifestler[k] for k in kurumlar)}
        kalan = max(self._son.get(kova, -math.inf) + aralik for kova, aralik in kovalar.items()) - _saat()
        if kalan > 0:
            _uyu(kalan)
        istek = site_istegi_azami(arac, girdi)
        self._dizin.cagri_say(kovalar, istek)
        bas = _saat()
        try:
            s = self._istemci.arac_cagir(arac, girdi)
        except kabul.MCPHatasi as h:
            self._ardisik_hata += 1
            if str(h).startswith(("HTTP 401", "HTTP 403")):
                self.durduran = f"koşu durdu: {h}"
            elif self._ardisik_hata >= ARDISIK_HATA_AZAMI:
                self.durduran = f"koşu durdu: kapıya art arda {ARDISIK_HATA_AZAMI} çağrı yapılamadı ({h})"
            return Yanit(girdi, kurumlar, hata=f"çağrı yapılamadı ({h})")
        finally:
            bit = _saat()
            self._son |= dict.fromkeys(kovalar, bit)
            self._dizin.cagri_bitti(kovalar)
        self._ardisik_hata = 0
        if s.hata or s.zarf is None:
            return Yanit(girdi, kurumlar, hata="araç hatası (isError) ya da okunamayan zarf")
        y = Yanit(girdi, kurumlar, s.zarf, bit - bas, zaman=kabul._simdi().isoformat(timespec="seconds"))
        if saklanmis and y.eksik is None:
            if y.onbellekten:
                self._dizin.onbellekten_geldi(istek)
            elif kurumlar == ("reklam",):
                self.saklanmayan_bultenler.add(str(girdi["karar_id"]))
        return y


# --- hüküm ----------------------------------------------------------------------------------------------------------------------


@dataclass
class Kalemler:
    """Bir ölçünün kalemleri. Tek KALDI ölçüyü düşürür; ölçülemeyen kalem GECTI dedirtmez."""

    gecen: int = 0
    kaldi: list[str] = field(default_factory=list)
    elle: list[str] = field(default_factory=list)
    olculemedi: list[str] = field(default_factory=list)

    @property
    def hukum(self) -> str:
        return KALDI if self.kaldi else ELLE if self.elle else DOGRULANMADI if self.olculemedi else GECTI

    def satirlar(self) -> list[str]:
        return [f"{ad}: {m}" for ad, liste in (("KALDI", self.kaldi), ("elle bakın", self.elle), ("ölçülemedi", self.olculemedi)) for m in liste]

    def beklenmeyen(self, y: Yanit, metin: str) -> None:
        """Beklenen yanıt gelmedi: yanıt eksikse ölçülemedi, kesinse KALDI."""
        (self.olculemedi if y.eksik else self.kaldi).append(metin)


@dataclass
class Bulten:
    no: int
    uzanti: str
    metin_durumu: str
    link: str = ""


def metni_kapali(manifestler: dict, kurum: str) -> bool:
    return manifestler[kurum]["genel_adaptor"]["metin"] == "yok"


@dataclass
class Olcum:
    """Ölçülerin birbirine bıraktıkları."""

    kapi: Kosucu
    dizin: HamDizin
    depo_koku: Path
    manifestler: dict
    rekabet_toplami: int | None = None  # süzgeçsiz listenin toplamı
    rekabet_baglantilari: dict[str, str] = field(default_factory=dict)  # görülen karar numarası → resmî bağlantısı
    ilk_sayfa: set[str] = field(default_factory=set)  # süzgeçsiz listenin 1. sayfasındaki numaralar
    numara_suzgeci: bool = False  # 1. sayfada olmayan bir karar numarasıyla bulundu: site numara süzgecini uyguluyor
    konu_toplami: dict[str, int] = field(default_factory=dict)
    bultenler: list[Bulten] = field(default_factory=list)
    taranan: set[int] = field(default_factory=set)  # L2'nin metninde konu aranan bültenler
    okunan: dict[int, Yanit] = field(default_factory=dict)  # bültenin ilk sayfası
    ornek: dict[str, list[int]] = field(default_factory=dict)  # biçim → L3'ün bültenleri, seçim sırasıyla
    yedek: dict[str, list[int]] = field(default_factory=dict)  # biçim → örnekte olmayan okunabilir bültenler, sabit tohumla karışık
    resimli: list[int] = field(default_factory=list)  # L3'ün yirmi bülteninden resimli olanlar
    metinsiz_kararlar: list[str] = field(default_factory=list)  # R1'in on kararından, metni resim yüzünden gelmeyenler
    metinler: dict[int, tuple[str, bool]] = field(default_factory=dict)  # bülten → (eldeki metin, bütün mü)
    spk_atlanan: list[int] = field(default_factory=list)
    spk_kimligi: str | None = None  # son bülten

    def aktif(self, kurum: str) -> bool:
        return self.manifestler[kurum]["durum"] == "aktif"

    @property
    def reklam_metinsiz(self) -> bool:
        return metni_kapali(self.manifestler, "reklam")

    @property
    def spk_metinsiz(self) -> bool:
        return metni_kapali(self.manifestler, "spk")

    def uzanti(self, bulten: int) -> str:
        return next(b.uzanti for b in self.bultenler if b.no == bulten)

    @property
    def okunur(self) -> list[int]:
        """Metni okunabilen belgelerin numaraları, yeniden eskiye: konu taramasının sırası. Aynı numaralı iki belge iki kez sayılır, kapı ikisini de okur."""
        return sorted((no for no, _ in {(b.no, b.link) for b in self.bultenler if b.metin_durumu == "acilabilir"}), reverse=True)


def _sayilar(liste: Iterable[object]) -> str:
    return ", ".join(map(str, liste)) or "-"


def _sn(sure: float) -> str:
    return f"{sure:.1f}".replace(".", ",") + " sn"


def _resmi(s: dict) -> bool:
    return kabul._resmi_link_mi(s.get("resmi_link"))


# --- Rekabet --------------------------------------------------------------------------------------------------------------------

_TIRE = "[-\u2010-\u2015\u2212]"
_BOSLUK = r"\s{0,4}"
_KARAR_SAYISI = rf"(?<![0-9])([0-9]{{2}}{_BOSLUK}{_TIRE}{_BOSLUK}[0-9]{{1,3}}{_BOSLUK}(?:/|{_TIRE}){_BOSLUK}[0-9]{{1,5}}{_BOSLUK}{_TIRE}{_BOSLUK}[0-9]{{1,5}})(?![0-9])"
_ETIKETLI_SAYI = re.compile(rf"Karar\s+(?:Say[ıiIİ]s[ıiIİ]|No|Numaras[ıiIİ]){_BOSLUK}[.:]{{0,2}}{_BOSLUK}{_KARAR_SAYISI}", re.I)


def sayi_anahtari(no: str) -> tuple[int, ...]:
    """Karar numarasının yazımdan bağımsız hâli: baştaki sıfır ve ayraç sayılmaz."""
    return tuple(int(p) for p in re.findall("[0-9]+", no))


def belgenin_numarasi(metin: str, no: str) -> str:
    """Metnin başı `no` sayılı kararın mı? `kendi`; `baska`: yalnız başka kararın numarası etiketli; `belirsiz`: numara yok ya da iki okuma var. Künyedeki numara listeden gelir, bunu kanıtlamaz."""
    aranan = sayi_anahtari(no)
    etiketli = {sayi_anahtari(n) for n in _ETIKETLI_SAYI.findall(metin)}
    geciyor = aranan in {sayi_anahtari(n) for n in re.findall(_KARAR_SAYISI, metin)}
    if aranan in etiketli or (geciyor and not etiketli):
        return "kendi"
    return "baska" if etiketli and not geciyor else "belirsiz"


def etiketli_numara(metin: str) -> str:
    """Metinde etiketiyle yazılı ilk karar numarası, listenin yazımıyla (`26-04/12-7`)."""
    yil, toplanti, *karar = sayi_anahtari(_ETIKETLI_SAYI.search(metin).group(1))
    return f"{yil:02d}-{toplanti:02d}/{'-'.join(map(str, karar))}"


def rekabet_satirlari(o: Olcum, k: Kalemler, y: Yanit, nerede: str) -> set[str]:
    """Sayfadaki kararların numaraları; bağlantılarını biriktirir. Numarasız, resmî bağlantısız ya da okunamamış satır KALDI'dır (başlıkları yazılmaz)."""
    numaralar, numarasiz, baglantisiz = set(), [], []
    for i, s in enumerate(y.sonuclar, 1):
        no = s.get("karar_no")
        if not isinstance(no, str) or not no.strip():
            numarasiz.append(i)
        else:
            numaralar.add(no)
        if not _resmi(s):
            baglantisiz.append(i)
        elif isinstance(no, str) and _REKABET_NO.fullmatch(no):
            o.rekabet_baglantilari[no] = s["resmi_link"]
    if numarasiz:
        k.kaldi.append(f"numarası okunamayan karar: {len(numarasiz)} ({nerede}, {_sayilar(f'{i}.' for i in numarasiz)} satır): listede numarasız duran karar numarasıyla bulunamaz")
    if baglantisiz:
        k.kaldi.append(f"resmî bağlantısı olmayan karar: {len(baglantisiz)} ({nerede}, {_sayilar(f'{i}.' for i in baglantisiz)} satır)")
    if KAYMA in y.uyarilar and y.sonuclar:
        k.kaldi.append(f"{nerede}: {KAYMA} uyarısı, okunamayan satır var")
    return numaralar


def rekabet_numaralari(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    secilen, sayfadan = list(BILINEN_KARARLAR), []
    satir_sayisi = numarali = 0
    for sayfa, kac in REKABET_SAYFALARI:
        y = o.kapi.ara("rekabet", **({} if sayfa == 1 else {"sayfa": sayfa}))
        numaralar = rekabet_satirlari(o, k, y, f"{sayfa}. sayfa")
        satir_sayisi += len(y.sonuclar)
        numarali += sum(bool(str(s.get("karar_no") or "").strip()) for s in y.sonuclar)
        if sayfa == 1:
            o.rekabet_toplami, o.ilk_sayfa = y.kesin_toplam, numaralar
        elif ortak := numaralar & o.ilk_sayfa:
            k.kaldi.append(f"{sayfa}. sayfa 1. sayfadaki kararları taşıyor ({len(ortak)} ortak): sayfa numarası uygulanmamış")
        adaylar = sorted({n for n in numaralar if _REKABET_NO.fullmatch(n)} - set(secilen))
        if len(adaylar) < kac:
            k.beklenmeyen(y, f"listenin {sayfa}. sayfasından {kac} numara seçilemedi ({len(adaylar)} numara; {y.ozet()})")
        parca = random.Random(f"{TOHUM}-rekabet-{sayfa}").sample(adaylar, min(kac, len(adaylar)))
        sayfadan.append(f"{sayfa}. sayfa: {_sayilar(parca)}")
        secilen += parca

    bulunan = acilan = yanlis_red = 0
    for no in secilen:
        y = o.kapi.ara("rekabet", sorgu=no)
        rekabet_satirlari(o, k, y, f"{no} araması")
        if sayi_anahtari(no) not in {sayi_anahtari(str(s.get("karar_no"))) for s in y.sonuclar}:
            k.beklenmeyen(y, f"{no} bulunamadı ({y.ozet()})")
            continue
        bulunan += 1
        o.numara_suzgeci |= bool(o.ilk_sayfa) and no not in o.ilk_sayfa
        y = o.kapi.getir("rekabet", no, depth="full", max_tokens=1000)  # karar kendi numarasını metnin başında söyler
        kunyedeki = y.kunye.get("karar_no")
        baska_kunye = isinstance(kunyedeki, str) and sayi_anahtari(kunyedeki) != sayi_anahtari(no)
        belge = "baska" if baska_kunye else belgenin_numarasi(y.metin, no)
        if y.metin.strip() and belge == "baska":
            geleni = f"künyesindeki numara {_no(kunyedeki)}" if baska_kunye else f"metnindeki numara {etiketli_numara(y.metin)}"
            resim = f"; bir sayfası resim olabilir ({GOVDE_RESIM}), kararın kendi numarası resimde kalmış olabilir, resmî belgeye bakın" if y.resimli and not baska_kunye else ""
            k.beklenmeyen(y, f"{no} istendi, başka karar geldi ({geleni}{resim})")
        elif y.metin.strip() and y.resimli:
            k.elle.append(f"{no} açıldı ama bir sayfası resim olabilir ({GOVDE_RESIM}): metnin bütün olduğu doğrulanmadı, resmî belgeye bakın")
        elif y.metin.strip() and belge == "kendi":
            acilan += 1
        elif y.metin.strip() and belge == "belirsiz":
            k.elle.append(f"{no} açıldı ama metnin başında kararın kendi numarası okunamadı: açılan belgenin bu karar olduğu doğrulanmadı")
        elif y.resimli and sayi_anahtari(no) in {sayi_anahtari(str(s.get("karar_no"))) for s in y.sonuclar}:
            o.metinsiz_kararlar.append(no)
            k.elle.append(f"{no} bulundu, metni gelmedi ({y.ozet()}): resmî belgenin gerçekten resim olduğuna ve bu karar olduğuna bakın")
        else:
            yanlis_red += "kimlik_dogrulanamadi" in kabul._ayrintilar(y.zarf, "rekabet")
            taranmis = f"; {UYARISIZ_SOZU}" if y.sonuclar else ""
            k.beklenmeyen(y, f"{no} bulundu ama açılmadı ({y.ozet()}{taranmis})")
    kanit = [
        f"belgelerde yazılı kararlar: {_sayilar(BILINEN_KARARLAR)}",
        f"kapının kendi listesinden, sabit tohumla ({TOHUM}) seçilenler: {'; '.join(sayfadan)}",
        f"yanlış yere kimlik_dogrulanamadi: {yanlis_red} (numara da bağlantı da sitenin aynı satırından gelir, bu yüzden ret yanlıştır)",
        *([f"listede numarası okunamayan karar: 0 ({satir_sayisi} satır)"] if numarali == satir_sayisi else []),
        *k.satirlar(),
    ]
    return k.hukum, f"bulunan {bulunan}/{len(secilen)}, açılan {acilan}/{len(secilen)}", kanit


# Metni gelmeyen, resim uyarısı da taşımayan belge için: ölçütün kaçırdığı resimler vardır (docs/yayin-notlari.md §2).
UYARISIZ_SOZU = "kapı resim uyarısı vermedi, ama her taranmış belgeyi bozuk olandan ayırmıyor, resmî belgeye bakın"

_TR_KUCUK = str.maketrans({"İ": "i", "I": "ı", "Â": "a", "â": "a", "Î": "i", "î": "i", "Û": "u", "û": "u"})


def _sozcukler(metin: str) -> list[str]:
    return re.findall(r"\w+", re.sub(r"(\w)-[^\S\n]*\n\s*(\w)", r"\1\2", unicodedata.normalize("NFC", metin)).translate(_TR_KUCUK).lower())


def konu_gecisi(konu: str, metin: str) -> str:
    """`bitisik`: sözcükler yan yana ve sırayla, sonuncusu ek almış olabilir. `daginik`: hepsi geçiyor ama ayrı yerlerde ya da ek almış. Yoksa `yok`."""
    aranan, metnin = _sozcukler(konu), _sozcukler(metin)
    n = len(aranan)
    if any(metnin[i : i + n - 1] == aranan[:-1] and metnin[i + n - 1].startswith(aranan[-1]) for i in range(len(metnin) - n + 1)):
        return "bitisik"
    return "daginik" if all(any(m.startswith(a) for m in set(metnin)) for a in aranan) else "yok"


METINDE, TAM_IFADE = "karar metinlerinde bulundu", "karar metinlerinde tam ifade olarak bulundu"


def aranan_yer(y: Yanit, konu: str) -> str | None:
    """Kapının notuna göre konu nerede bulundu; not yoksa `None`."""
    if any(n.startswith(f"rekabet: «{konu}» tam ifade olarak bulunamadı; tırnaksız arandı") for n in y.notlar):
        return "tam ifadesi yok, tırnaksız arandı"
    onek = f"rekabet: «{konu}» karar metinlerinde "
    kalan = next((n[len(onek) :] for n in y.notlar if n.startswith(onek)), None)
    if kalan is None:
        return None
    if kalan == "bulundu (tam ifade olarak arandı)":
        return TAM_IFADE
    return METINDE if kalan == "bulundu" else "başlıklarda bulundu" if kalan.startswith("bulunmadı, başlıklarda bulundu") else "bulunmadı"


def rekabet_konulari(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    kanit, dar = [f"süzgeçsiz liste: {_sayi(o.rekabet_toplami)} karar"], []
    for konu in KONULAR:
        y = o.kapi.ara("rekabet", sorgu=konu)
        if y.eksik:
            k.olculemedi.append(f"«{konu}»: {y.eksik}")
            continue
        rekabet_satirlari(o, k, y, f"«{konu}», 1. sayfa")
        if y.sonuclar and (y.kesin_toplam is None or o.rekabet_toplami is None):
            k.olculemedi.append(f"«{konu}»: kesin toplam {_sayi(y.kesin_toplam)}, süzgeçsiz listede {_sayi(o.rekabet_toplami)}: süzgecin uygulandığı denetlenemedi")
        elif y.sonuclar and y.toplam >= o.rekabet_toplami * SUZGEC_ORANI:
            k.kaldi.append(f"«{konu}»: toplam {y.toplam}, süzgeçsiz listeninkine yakın ({o.rekabet_toplami}): süzgeç uygulanmamış")
            continue
        yer = aranan_yer(y, konu)
        if yer in (METINDE, TAM_IFADE) and y.kesin_toplam:
            o.konu_toplami[konu] = y.kesin_toplam
        if " " in konu and yer != TAM_IFADE:
            dar.append(konu)
        ilk = next(iter(y.sonuclar), None)
        if ilk is None:
            k.kaldi.append(f"«{konu}»: sonuç yok ({y.ozet()})")
            continue
        if " " in konu and yer is None:
            k.kaldi.append(f"«{konu}»: çok sözcüklü sorgunun nerede arandığını söyleyen not yok")
            continue
        no = str(ilk.get("karar_no") or ilk.get("kimlik"))
        gecis, nerede, eslesmedi, resimli = konu_gecisi(konu, str(ilk.get("daire") or "")), "başlığında", False, False
        if gecis != "bitisik":
            m = o.kapi.getir("rekabet", no, sorgu=konu)  # kararın bütün metninden, konuyla ilgili bölümler
            if m.eksik:
                k.olculemedi.append(f"«{konu}»: ilk karar ({_no(no)}) açılamadı: {m.eksik}")
                continue
            gecis, nerede, eslesmedi, resimli = konu_gecisi(konu, m.metin), "metninde", "extract_eslesme_yok" in m.uyarilar, m.resimli
        satir = f"«{konu}»: {y.toplam} karar, {yer or 'nerede arandığı yazmıyor'}; ilk karar {_no(no)}"
        if gecis == "yok" and resimli:
            k.elle.append(f"{satir}: konu okunan bölümde yok, resimde olabilir ({GOVDE_RESIM}); resmî belgeye bakın")
        elif gecis == "yok":
            k.kaldi.append(f"{satir}: konu ne başlığında ne ilgili bölümlerinde geçiyor")
        elif eslesmedi:
            k.elle.append(f"{satir}: kapı ilgili bölüm bulamadığını söylüyor (extract_eslesme_yok); kararın konuyu işlediğine elle bakın")
        elif gecis == "daginik":
            k.elle.append(f"{satir}: sözcükler {nerede} dağınık geçiyor, konunun kendisi görülmedi")
        else:
            k.gecen += 1
            kanit.append(f"{satir} konuyu {nerede} taşıyor")
    if len(o.konu_toplami) == len(KONULAR) and len(ayni := set(o.konu_toplami.values())) == 1:
        k.kaldi.append(f"{len(KONULAR)} ayrı konunun toplamı aynı ({_sayilar(ayni)}): süzgeç uygulanmamış")
    kanit.append(_sozcuk_sirasi(o))
    if dar:
        kanit.append(f"tam ifade olarak bulunmayan konu: {', '.join(f'«{d}»' for d in dar)}. Kapı tırnaksız aradıysa sorgu_genisletildi uyarısı verir; ilk karar yine de konuyu taşımalı")
    return k.hukum, f"{k.gecen}/{len(KONULAR)} konuda ilk karar konuyu taşıyor", [*kanit, *k.satirlar()]


def _sozcuk_sirasi(o: Olcum) -> str:
    """Kapı konuyu tırnakla sorar: site tırnağı uyguluyorsa ters sırası başka sayıda karardadır. Yalnız bilgidir, hükme girmez."""
    ters = " ".join(reversed(SIRA_KONUSU.split()))
    duz, y = o.konu_toplami.get(SIRA_KONUSU), o.kapi.ara("rekabet", sorgu=ters)
    bas = f"tam ifade araması: «{SIRA_KONUSU}»"
    if duz is None or y.eksik:
        return f"{bas} ile ters sırası karşılaştırılamadı"
    if aranan_yer(y, ters) != TAM_IFADE:
        return f"{bas} {duz} kararda, ters sırası («{ters}») hiçbirinde: site tırnağı uyguluyor"
    if y.toplam == duz:
        return f"{bas} de ters sırası («{ters}») da {duz} kararda: site tırnağı uygulamıyor olabilir, elle bakın"
    return f"{bas} {duz}, ters sırası («{ters}») {y.toplam} kararda: okunuş belirsiz, elle bakın"


def rekabet_sinirlari(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    kanit = []
    y = o.kapi.ara("rekabet", sorgu=SONUCSUZ_SORGU)
    if y.durum != "sonuc_yok" or y.toplam != 0:
        k.beklenmeyen(y, f"sonuçsuz sorgu: toplam {y.toplam} ({y.ozet()})")
    elif KAYMA in y.uyarilar:
        # Kapı boş sayfada bu uyarıyı ancak site «0 sonuç» yazmıyorsa verir (gateway/src/kaynak/adaptorler/liste-belge.ts): kayma görülmüş değildir, yokluk da kanıtlanmış değildir.
        k.elle.append(f"sonuçsuz sorgu: toplam 0, ama kapı «sonuç yok»u okunamayan sayfadan ayırt edemiyor ({KAYMA}): sitede aynı aramanın boş olduğuna bakın")
    else:
        kanit.append(f"sonuçsuz sorgu: toplam 0 ({y.ozet()})")
    # Sorgusuz listenin sonu istenemez: 1.059 sayfadır, aracın `sayfa` sınırı 1000'dir.
    konu = min(o.konu_toplami, key=o.konu_toplami.__getitem__, default=None)
    if konu is None:
        k.olculemedi.append("son sayfadan sonrası: toplamı bilinen konu yok")
    else:
        toplam = o.konu_toplami[konu]
        sayfa = min(math.ceil(toplam / 10) + 1, 1000)
        y = o.kapi.ara("rekabet", sorgu=konu, sayfa=sayfa)
        satir = f"son sayfadan sonrası («{konu}», {toplam} karar, {sayfa}. sayfa): {len(y.sonuclar)} kayıt, {y.ozet()}"
        if y.durum == "kaynak_erisilemedi" and y.sebep == "http_400":
            kanit.append(satir)
        else:
            k.beklenmeyen(y, f"{satir}; beklenen: kayıtsız http_400")
    return k.hukum, "sonuçsuz sorgu ve son sayfadan sonrası" + ("" if k.hukum == GECTI else ": beklenmeyen ya da ölçülemeyen yanıt var"), [*kanit, *k.satirlar()]


def rekabet_sifirsiz(o: Olcum) -> tuple[str, str, list[str]]:
    sifirli = sorted(no for no in o.rekabet_baglantilari if re.match(r"[0-9]{2}-0[1-9]/", no))
    if not sifirli:
        return DOGRULANMADI, "denenemedi", [f"görülen {len(o.rekabet_baglantilari)} kararın hiçbirinin toplantı numarası sıfırla başlamıyor"]
    # Süzgeç yok sayılsaydı ilk sayfa dönerdi: oradaki karar her yazımla «bulunurdu».
    no = random.Random(f"{TOHUM}-sifir").choice([n for n in sifirli if n not in o.ilk_sayfa] or sifirli)
    sifirsiz = no.replace("-0", "-", 1)
    y = o.kapi.ara("rekabet", sorgu=sifirsiz)
    satir = f"listede {no} diye yazılan karar {sifirsiz} diye soruldu"
    if y.eksik:
        return DOGRULANMADI, "yanıt alınamadı", [f"{satir}: {y.ozet()}"]
    if KAYMA in y.uyarilar or y.sebep == "indeks_yok":
        return ELLE, "sıfırsız yazıma bakılamadı", [f"{satir}: kapı «yok» da demiyor, aynı kararı da vermiyor ya da okunamayan satır bildiriyor; öbür yazımı söylemiyor ({y.ozet()})"]
    if any(s.get("resmi_link") == o.rekabet_baglantilari[no] for s in y.sonuclar):
        if no in o.ilk_sayfa and not o.numara_suzgeci:
            return DOGRULANMADI, "süzgecin uygulandığı görülmedi", [f"{satir}: aynı karar geldi, ama karar zaten süzgeçsiz listenin ilk sayfasında ve numara süzgecinin uygulandığı R1'de görülmedi"]
        return GECTI, "sıfırsız yazım aynı kararı veriyor", [f"{satir}: aynı karar geldi ({y.ozet()})"]
    if y.durum == "sonuc_yok" and any(f"; sitede {no} yazılmış olabilir, öyle de sorun" in n for n in y.notlar):
        return GECTI, "kapı öbür yazımı söylüyor", [f"{satir}: bulunamadı, kapı öbür yazımı söylüyor: ajan onunla sorup kararı bulur ({y.ozet()})"]
    return KALDI, "sıfırsız yazım aynı kararı vermedi", [f"{satir}: {'başka karar geldi' if y.sonuclar else 'bulunamadı, öbür yazım söylenmedi'} ({y.ozet()})"]


# --- Reklam: liste ve tarama ----------------------------------------------------------------------------------------------------

LISTE_BOYUTU, LISTE_SAYFA_AZAMI = 50, 6


def reklam_listesi(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    satirlar: list[dict] = []
    uyarilar: set[str] = set()
    tam = False
    for sayfa in range(1, LISTE_SAYFA_AZAMI + 1):
        y = o.kapi.ara("reklam", sayfa=sayfa, sayfa_boyutu=LISTE_BOYUTU)
        if y.eksik or not y.sonuclar:
            k.beklenmeyen(y, f"listenin {sayfa}. sayfası gelmedi ({y.ozet()})")
            break
        satirlar += y.sonuclar
        uyarilar |= set(y.uyarilar)
        if len(y.sonuclar) < LISTE_BOYUTU if y.toplam is None else len(satirlar) >= y.toplam:
            tam = True
            break
    for s in satirlar:
        if str(s.get("sayi")).isdigit():
            uzanti = str(s.get("resmi_link")).rsplit(".", 1)[-1].lower()
            o.bultenler.append(Bulten(int(s["sayi"]), uzanti if re.fullmatch(r"[a-z0-9]{2,5}", uzanti) else "?", str(s.get("metin_durumu")), str(s.get("resmi_link"))))
    sayim = Counter(b.no for b in o.bultenler)
    son = max([REKLAM_SON, *sayim])
    eksik = [n for n in range(REKLAM_ILK, son + 1) if n not in sayim]
    if eksik and tam:
        k.kaldi.append(f"eksik numara: {_sayilar(eksik)}")
    if len(o.bultenler) < len(satirlar):
        k.kaldi.append(f"{len(satirlar) - len(o.bultenler)} satırın numarası okunamadı")
    if baglantisiz := sum(not _resmi(s) for s in satirlar):
        k.kaldi.append(f"resmî bağlantısı olmayan bülten: {baglantisiz}")
    if KAYMA in uyarilar:
        k.kaldi.append(f"liste {KAYMA} uyarısı taşıyor: okunamayan satır var")
    if yinelenen := [n for n, kac in sayim.items() if kac > 1]:
        k.elle.append(f"aynı numarayı taşıyan birden çok belge: {_sayilar(yinelenen)}")
    beklenen = "verilmiyor" if o.reklam_metinsiz else "acilabilir"
    if okunmaz := sorted(b.no for b in o.bultenler if b.no >= OKUNUR_ILK and b.metin_durumu != beklenen):
        k.kaldi.append(f"{OKUNUR_ILK} ve sonrasında metni {'verilmiyor göstermeyen satır' if o.reklam_metinsiz else 'okunamayan biçim'}: {_sayilar(okunmaz)}")
    bicim = ", ".join(f"{u} {n}" for u, n in Counter(b.uzanti for b in o.bultenler).most_common())
    kanit = [f"biçimler: {bicim or '-'}; metni okunabilir: {sum(b.metin_durumu == 'acilabilir' for b in o.bultenler)}", *k.satirlar()]
    aralik = f"{min(sayim)}–{max(sayim)}" if sayim else "-"
    return k.hukum, f"{len(sayim)} bülten ({aralik}), {f'{len(eksik)} eksik numara' if tam else 'liste bütünüyle okunamadı'}", kanit


_ARANAN = re.compile(r"reklam: konu yalnız şu bültenlerin metninde arandı: ([0-9, ]+)\.")
_OKUNMADI = re.compile(r"reklam: ([0-9, ]+) okunmadı \(([^()]*)\)")  # tarama durdu, bültene sıra gelmedi
_OKUNAMADI = re.compile(r"reklam: ([0-9, ]+) okunamadı \(([^()]*)\)")  # belge bozuk, öbürlerine geçildi
_RESIMLI = re.compile(r"reklam: [^.]+\. ([0-9, ]+): en az bir sayfasında yazının yerinde resim olabilir, ")  # kapsam notunun sonu: metni verilmedi, aranmadı
_NUMARASIZ = re.compile(r"reklam: ([0-9, ]+) taranmadı: ")  # resimli belgede bültenin numarası okunamadı
_ONBELLEKTEN = re.compile(r"reklam: ([0-9, ]+) önbellekten, ")


def _bultenler(kalip: re.Pattern, notlar: Iterable[str]) -> list[int]:
    return [int(n) for e in map(kalip.match, notlar) if e for n in re.findall("[0-9]+", e.group(1))]


def _uclu(o: Olcum, sayfa: int) -> list[int]:
    return o.okunur[(sayfa - 1) * TARAMA_BOYU : sayfa * TARAMA_BOYU]


def reklam_taramasi(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    kanit = []
    for sayfa in (1, 2, 3):
        y = o.kapi.ara("reklam", sorgu=TARAMA_KONUSU, **({} if sayfa == 1 else {"sayfa": sayfa}))
        beklenen = _uclu(o, sayfa)
        bakilan, saklanan, okunamayan, resimli, numarasiz = (_bultenler(kalip, y.notlar) for kalip in (_ARANAN, _ONBELLEKTEN, _OKUNAMADI, _RESIMLI, _NUMARASIZ))
        o.taranan |= set(bakilan)
        satir = f"«{TARAMA_KONUSU}», {sayfa}. sayfa: {_sn(y.sure_sn)}; notta bakıldığı yazan bültenler: {_sayilar(bakilan)}; eşleşen bülten: {len(y.sonuclar)}"
        if okunamayan:
            satir += f"; belgesi okunamayan: {_sayilar(f'{e.group(1)} ({_kod(e.group(2))})' for e in map(_OKUNAMADI.match, y.notlar) if e)}"
        if resimli:
            satir += f"; resimli, konu metninde aranmadı: {_sayilar(resimli)}"
        if sizan := [n for n in resimli if n not in bakilan and any(str(s.get("sayi")) == str(n) for s in y.sonuclar)]:
            k.kaldi.append(f"«{TARAMA_KONUSU}», {sayfa}. sayfa: aranmadığı söylenen {_sayilar(sizan)} eşleşmiş bülten diye geldi: eşleşen kararın başlığı resimde kalan bir adı taşıyabilir")
        nedenler = [e.group(2) for e in map(_OKUNMADI.match, y.notlar) if e]
        if y.eksik:
            k.olculemedi.append(f"{satir}; {y.eksik}")
        elif saklanan:
            kanit.append(f"{satir}; {_sayilar(saklanan)} önbellekten geldi: süre kanıt değildir")
            continue
        elif "süre yetmedi" in nedenler:
            k.kaldi.append(f"{satir}; süre üç bültene yetmedi")
        elif nedenler:
            k.olculemedi.append(f"{satir}; okunmayan bülten var: {', '.join(map(_kod, nedenler))}")
        elif not bakilan + okunamayan + resimli:
            k.kaldi.append(f"{satir}; hangi bültenlere bakıldığını söyleyen not yok ({y.ozet()})")
        elif not beklenen:
            k.olculemedi.append(f"{satir}; bülten listesi okunamadı (L1), taranması gerekenler bilinmiyor")
        elif sorted(bakilan + okunamayan + resimli, reverse=True) != beklenen:
            k.kaldi.append(f"{satir}; beklenen bültenler: {_sayilar(beklenen)}")
        elif y.sure_sn > TARAMA_AZAMI_SN:
            k.kaldi.append(f"{satir}; sınır {TARAMA_AZAMI_SN} sn")
        elif okunamayan or resimli:
            bakilacak = ["belgenin gerçekten bozuk olduğuna (L3 yirmide bir bozuk belgeye izin verir)"] * bool(okunamayan) + ["sayfasının gerçekten resim olduğuna (logo ya da filigran da olabilir)"] * bool(resimli)
            bakilacak += [f"{_sayilar(numarasiz)} bağlantısının o bülteni açtığına (belgede numarası okunamadı)"] * bool(numarasiz)
            k.elle.append(f"{satir}: kapı aramadığı bülteni söyledi; {' ve '.join(bakilacak)} bakın")
        elif not y.sonuclar:
            k.elle.append(f"{satir}: hiçbir bülten eşleşmedi; sitede bu üç bülten konuyu işliyor mu bakın (eşleştirmeyi L6 ayrıca ölçer)")
        else:
            k.gecen += 1
            kanit.append(satir)
        break
    else:
        k.olculemedi.append("dokuz bültenin metni de önbellekte: süre, 12 saatlik önbellek boşalınca ölçülür")
    ozet = {GECTI: f"≤ {TARAMA_AZAMI_SN} sn", KALDI: "ölçütü sağlanmadı"}.get(k.hukum, "doğrulanmadı")
    return k.hukum, f"üç bültenlik tarama {ozet}", [*kanit, *k.satirlar()]


# --- Reklam: bülten metni -------------------------------------------------------------------------------------------------------

# gateway/src/kaynak/reklam-bulteni.ts
VERILMEDI = "metni verilmedi, bültene bakın"
NUMARA_DOGRULANMADI = "Bülten numarası doğrulanmadı"
DOGRULANMADI_SOZU = "Bu bültenin toplantı numarası metinde okunamadı; istenen numarayla ({}) eşleştiği doğrulanmadı, resmî belgeden denetleyin."
BASKA_NUMARA_SOZU = "Belgede okunan numara: {}, istenen: {}. Belge başka bir bülten olabilir (okunan, evrak sayısı ya da anılan başka bir toplantı da olabilir); resmî belgeden denetleyin."
DOSYA_NO_YOK = "dosya numarası okunamadı"
MASKELER = ("[…]", "[alıntı]", "[TCKN]", "[IBAN]", "[KART]", "[TELEFON]", "[EPOSTA]")
_YAYIN_TARIHI = re.compile(r" · yayın tarihi (?:[0-9 .,/…]|ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)+$", re.I)


def bulten_kararlari(metin: str) -> list[tuple[str, str]]:
    """Bütün bültenin ya da bir sayfasının kararları: (başlık, gövde). Kapının biçimi: her karar `## <dosya no> · yayın tarihi <tarihler>` satırıyla başlar.

    Tarih başlıktan düşülür. Başlıkta bundan başka söz olmamalıdır: varsa kalır, L4 onu taraf ve konu sayıp ad arar."""
    bolumler = [p.partition("\n") for p in re.split(r"^## ", metin, flags=re.M)[1:]]
    return [(_YAYIN_TARIHI.sub("", baslik.strip()), govde.strip()) for baslik, _, govde in bolumler if baslik.strip() != NUMARA_DOGRULANMADI]


def icindekiler(metin: str) -> list[str]:
    return re.findall(r"^[0-9]+\. (.+)$", metin, flags=re.M)


def metin_orani(metin: str, yarim: bool) -> tuple[int, int]:
    """(metni verilen karar, bütün karar). `yarim`: metin sayfanın sonunda kesilmiştir, son karar eksik olabilir."""
    kararlar = bulten_kararlari(metin)
    if yarim and len(kararlar) > 1:
        kararlar.pop()
    return sum(govde not in ("", VERILMEDI) for _, govde in kararlar), len(kararlar)


def _oran_yeter(verilen: int, hepsi: int) -> bool:
    return verilen > 0 and verilen >= hepsi * METIN_ORANI


def _ilk_sayfa_orani(y: Yanit) -> tuple[int, int]:
    return metin_orani(y.metin, y.belge.get("devam_imleci") is not None)


def _okundu_mu(y: Yanit) -> bool:
    return _oran_yeter(*_ilk_sayfa_orani(y))


_NUMARALI_BASLIK = re.compile(rf"## (?:[0-9]{{4}}/[0-9]{{1,6}}|{DOSYA_NO_YOK})")
ILERLEMIYOR = "devam imleci ilerlemiyor: kapı aynı sayfayı yeniden gösteriyor, metnin sonu alınamıyor"


def _kalip_disi(metin: str, n: int, yarim: bool) -> list[tuple[int, int]]:
    """Resimli bültenin metninde beklenmeyen satırların (sırası, uzunluğu). Kapı orada yalnız dosya numaralarını verir (gateway/src/kaynak/reklam-bulteni.ts, RESİM SAYFA). Aranan ad biçimi değil, bilinen satırdır: ad hangi biçimde sızarsa sızsın kalıba uymaz. `yarim`: metnin sonu gelmedi, son satır kesilmiş olabilir."""
    bilinen = {"", VERILMEDI, f"## {NUMARA_DOGRULANMADI}", DOGRULANMADI_SOZU.format(n)}
    baska = re.compile(re.escape(BASKA_NUMARA_SOZU).replace(r"\{\}", "[0-9]{1,3}(?:, [0-9]{1,3})*", 1).replace(r"\{\}", str(n)))  # okunan başka numaralar yalnız rakamdır
    satirlar = metin.split("\n")
    if yarim:
        satirlar.pop()
    return [(i, len(s)) for i, s in enumerate(satirlar, 1) if s not in bilinen and not _NUMARALI_BASLIK.fullmatch(s) and not baska.fullmatch(s)]


def _butun_sayfalar(o: Olcum, n: int, y: Yanit) -> tuple[str, str | None]:
    """İlk sayfası `y` olan bültenin kalan sayfalarını ister → (eldeki metin, bütün değilse nedeni)."""
    metin, gorulen = y.metin, set()
    while imlec := y.belge.get("devam_imleci"):
        if imlec in gorulen:  # yanıtı diskten okunurdu: sayaç işlemez, döngü bitmezdi
            return metin, ILERLEMIYOR
        gorulen.add(imlec)
        y = o.kapi.getir("reklam", str(n), depth="full", devam_imleci=imlec)
        if not y.metin:
            return metin, f"sonraki sayfası okunamadı ({y.ozet()})"
        metin += y.metin  # kapı metni kesintisiz böler: karar ve ad iki sayfaya düşebilir
    return metin, None


def _bulten_al(o: Olcum, n: int) -> tuple[Yanit, list[str], str | None]:
    """Bülteni ister ve denetler; L3'ün yirmisi de L4'ün yedekleri de buradan geçer → (yanıt, kapının kusurları, resimli bültenin denetimi yarım kaldıysa nedeni). Başka bültenin künyesiyle gelen yanıt `o.okunan`a girmez."""
    y = o.kapi.getir("reklam", str(n), depth="full")
    if y.metin and str(y.kunye.get("sayi")) != str(n):
        return y, [f"{n} istendi, başka bültenin künyesi geldi ({_no(y.kunye.get('sayi'))})"], None
    o.okunan[n] = y
    if not y.resimli or not y.metin:
        return y, [], None
    metin, neden = _butun_sayfalar(o, n, y)
    kusurlar = [f"{n}: {ILERLEMIYOR}"] if neden == ILERLEMIYOR else []
    if disi := _kalip_disi(metin, n, neden is not None):
        yerler = _sayilar(f"{sira}. satır ({uzunluk} harf)" for sira, uzunluk in disi[:5]) + (" …" if len(disi) > 5 else "")
        kusurlar.append(f"{n}: resimli bültenin yanıtında yalnız dosya numaraları olmalıydı, kalıba uymayan {len(disi)} satır var: {yerler}; ad taşıyabileceği için yazılmaz, ham dizindeki yanıta bakın")
    return y, kusurlar, None if neden in (None, ILERLEMIYOR) else f"{n} resimli, yanıtının bütünü denetlenemedi: {neden}"


BELIRSIZ_SOZU = f"kapı metni «{NUMARA_DOGRULANMADI}» diyerek verdi, belgenin istenen bülten olduğuna elle bakın"
AYNI_METIN = "aynı metin birden çok bülten diye geldi"


def _numara_belirsiz(y: Yanit) -> bool:
    return any(n.startswith(NUMARA_DOGRULANMADI) for n in y.notlar) or re.search(rf"^## {NUMARA_DOGRULANMADI}\s*$", y.metin, re.M) is not None


def reklam_okuma(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    kanit, secilen = [], []
    for bicim in ("pdf", "docx"):
        havuz = sorted({b.no for b in o.bultenler if b.uzanti == bicim and b.metin_durumu == "acilabilir"})
        parca = random.Random(f"{TOHUM}-{bicim}").sample(havuz, min(BICIM_BASINA, len(havuz)))
        kanit.append(f"seçilen {bicim.upper()}: {_sayilar(parca)}")
        secilen += parca
        kalan = [n for n in havuz if n not in parca]
        o.ornek[bicim], o.yedek[bicim] = parca, random.Random(f"{TOHUM}-{bicim}-yedek").sample(kalan, len(kalan))
        if len(parca) < BICIM_BASINA:
            k.olculemedi.append(f"listede yalnız {len(parca)} okunabilir {bicim.upper()} bülten görüldü")
    olculemeyen = 2 * BICIM_BASINA - len(secilen)
    reddedilen, oranlar, kusurlar, belirsiz, resimli, metinsiz, yarim_kalan = [], [], [], [], o.resimli, [], []
    metni_ayni: dict[str, list[int]] = {}
    for n in secilen:
        y, kusuru, yarim = _bulten_al(o, n)
        kusurlar += kusuru
        yarim_kalan += [yarim] if yarim else []
        if "kimlik_uyusmazligi" in kabul._ayrintilar(y.zarf, "reklam"):
            reddedilen.append(n)
        if n not in o.okunan:
            continue
        if y.metin:
            verilen, hepsi = _ilk_sayfa_orani(y)
            oranlar.append(f"{n} {verilen}/{hepsi}{' resimli' if y.resimli else ''}")
            metni_ayni.setdefault(hashlib.sha256(y.metin.encode()).hexdigest(), []).append(n)
            if _numara_belirsiz(y):
                belirsiz.append(n)
        if y.resimli and (y.metin or any(str(s.get("sayi")) == str(n) for s in y.sonuclar)):
            resimli.append(n)
            metinsiz += [] if y.metin else [f"{n} ({y.ozet()})"]
        elif _okundu_mu(y):
            k.gecen += 1
        else:
            olculemeyen += y.eksik is not None
            neden = f"metni verilen karar {oranlar[-1].split()[1]}, sınır %{METIN_ORANI * 100:.0f}" if y.metin else y.ozet()
            if not y.metin and y.sonuclar:
                neden += f"; {UYARISIZ_SOZU}"
            k.beklenmeyen(y, f"{n} okunamadı ({neden})")
    kusurlar += [f"{_sayilar(ayni)}: {AYNI_METIN}" for ayni in metni_ayni.values() if len(ayni) > 1]
    k.olculemedi += yarim_kalan
    ret = Counter(o.uzanti(n) for n in reddedilen)
    ek = f" ({_sayilar(reddedilen)}): belgedeki `Sayı : 123/45` gibi bir evrak sayısı toplantı numarası sanılmış olabilir" if reddedilen else ""
    ek_belirsiz = f" ({_sayilar(belirsiz)}): {BELIRSIZ_SOZU}" if belirsiz else ""
    ek_resimli = f" ({_sayilar(resimli)}): kapı kararlarının yalnız dosya numarasını veriyor; sayfasının gerçekten resim olduğuna bakın (logo ya da filigran da olabilir)" if resimli else ""
    kanit += [
        f"tohum {TOHUM}; yirmisi de bütün metniyle istendi. İlk sayfada metni verilen / bütün karar: {_sayilar(oranlar)}",
        f"toplantı numarası yüzünden reddedilen: DOCX {ret['docx']}, PDF {ret['pdf']}{ek}",
        f"numarası belgede okunamayan bülten: {len(belirsiz)}{ek_belirsiz}",
        f"{2 * BICIM_BASINA} bültenin resimli olanı: {len(resimli)}{ek_resimli}",
        *([f"resimlilerden dosya numarası da gelmeyen: {_sayilar(metinsiz)}"] if metinsiz else []),
        *(f"KALDI: {s}" for s in kusurlar),
        *(s.replace("KALDI: ", "") for s in k.satirlar()),
    ]
    sayilan = k.gecen + len(resimli)  # metni bilerek verilmeyen bülten kapının kusuru değildir, okunmuş da sayılmaz
    # Resimli bültende ad sızıntısını başka ölçü görmez (L4 onu taramaz): yarım denetim ELLE'ye de yetmez.
    hukum = KALDI if kusurlar or sayilan + olculemeyen < OKUMA_ESIGI else DOGRULANMADI if sayilan < OKUMA_ESIGI or yarim_kalan else ELLE if belirsiz or resimli else GECTI
    return hukum, f"{k.gecen}/{2 * BICIM_BASINA} bültenin metni okundu, {len(resimli)} bülten resimli (eşik {OKUMA_ESIGI})", kanit


# Kapının konu aramasında durak olan ya da yanındaki sayıyla tek sözcük sayılan sözcükler (gateway/src/araclar/konu-terimleri.ts): gerekçeden alınan söze girmezler.
_SOZE_GIRMEZ = re.compile(
    r"kanun\w*|madde\w*|sayılı|inci|uncu|üncü|tarafından|hakkında|ilgili|ilişkin|dair|kapsamında|nedeniyle|üzerinden|amacıyla|olarak|olmadan|olmaksızın|için|veya|olan|gibi|kadar|daha|göre", re.I
)


def gerekce_sozu(kararlar: list[tuple[str, str]]) -> str | None:
    """Metni verilmiş kararların gerekçesinden, kapının aynı kararda bulması gereken en çok üç sözcük. Maske ve rakam taşıyan sözcük alınmaz."""
    sozler = []
    for _, govde in kararlar:
        if govde not in ("", VERILMEDI):
            yazi = functools.reduce(lambda m, maske: m.replace(maske, " "), MASKELER, govde)
            sozler.append([s for s in re.findall(r"(?<!\S)[^\W\d_]{4,}(?!\S)", yazi) if not _SOZE_GIRMEZ.fullmatch(s)][:3])
    return " ".join(max(sozler, key=len, default=[])) or None


def reklam_eslesmesi(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    sozler = {n: soz for n, y in o.okunan.items() if n in o.okunur and _okundu_mu(y) and (soz := gerekce_sozu(bulten_kararlari(y.metin)))}
    if not sozler:
        return DOGRULANMADI, "denenemedi", ["okunan bültenlerin gerekçesinden arama sözü alınamadı"]
    sayfasi = {n: o.okunur.index(n) // TARAMA_BOYU + 1 for n in sozler}
    eldeki = set(o.okunan) | o.taranan  # metni kapının önbelleğinde olması beklenenler: siteye az istek gitsin
    n = max(sozler, key=lambda n: (len(eldeki & set(_uclu(o, sayfasi[n]))), n))
    sayfa = {} if sayfasi[n] == 1 else {"sayfa": sayfasi[n]}
    y = o.kapi.ara("reklam", sorgu=sozler[n], **sayfa)
    satir = f"{n} sayılı bültenin kendi gerekçesinden alınan {len(sozler[n].split())} sözcük (rapora yazılmaz) {sayfasi[n]}. sayfada arandı"
    if any(str(s.get("sayi")) == str(n) for s in y.sonuclar):
        k.gecen += 1
        kanit = [f"{satir}: bülten bulundu"]
    else:
        kanit = []
        taranmadi = y.eksik or n not in _bultenler(_ARANAN, y.notlar)
        (k.olculemedi if taranmadi else k.kaldi).append(f"{satir}: {'bültenin metni taranmadı' if taranmadi else 'metni tarandı ama eşleşmedi'} ({y.ozet()})")
    y = o.kapi.ara("reklam", sorgu=SONUCSUZ_SORGU, **sayfa)
    satir = f"uydurma söz («{SONUCSUZ_SORGU}») aynı sayfada arandı: eşleşen bülten {len(y.sonuclar)}"
    if y.sonuclar:
        k.kaldi.append(f"{satir}: eşleştirme her metni eşleşmiş sayıyor")
    elif y.eksik or not _bultenler(_ARANAN, y.notlar):
        k.olculemedi.append(f"{satir}, ama hiçbir metin taranmadı ({y.ozet()})")
    else:
        kanit.append(satir)
    return k.hukum, "konu eşleştirmesi bülteni buluyor, uydurma sözü bulmuyor" if k.hukum == GECTI else "konu eşleştirmesi doğrulanmadı", [*kanit, *k.satirlar()]


# --- Reklam: kişi adı adayları --------------------------------------------------------------------------------------------------
# Kapının maskesinden bağımsız, daha kaba kalıplar. Aday, kişi adı DEMEK DEĞİLDİR: marka ve yer adı da uyar. Kalıpların görmediği ad kalabilir (ör. tek başına, küçük harfle yazılmış).

AD_TURLERI = {
    "taraf": "reklam veren, şirket eki yok",
    "unvanli": "unvanla anılan kişi",
    "isimli": "«isimli / adlı» kişi",
    "hitap": "hitapla anılan kişi",
    "konusan": "konuştuğu yazılan kişi",
    "hesap": "sosyal medya hesabı",
    "yaygin_ad": "yaygın adla başlayan sözcükler",
    "buyuk_soyad": "Ad SOYAD yazımı",
}
# Türkiye'de sık görülen adlar: tek başlarına bir kişiyi göstermezler.
YAYGIN_ADLAR = """Ahmet Mehmet Mustafa Ali Hüseyin Hasan İbrahim İsmail Osman Yusuf Murat Ömer Ramazan Halil Süleyman Abdullah Mahmut Recep Salih Fatih Kadir Emre Hakan Serkan Burak Cem Kemal
    Volkan Selim Tolga Onur Gökhan Kerem Arda Mert Fatma Ayşe Emine Hatice Zeynep Elif Meryem Şerife Zehra Sultan Hanife Merve Esra Özlem Hülya Yasemin Büşra Kübra Selin Ebru Tuğba Gamze Derya
    Pınar Sibel Seda Gizem Aslı Ceren Dilara Melike Nur Sevgi Songül Leyla""".split()

_B, _K = "A-ZÇĞİÖŞÜÂÎÛ", "a-zçğıöşüâîû"
_SINIR, _SON = f"(?<![{_B}{_K}0-9])", f"(?![{_B}{_K}])"
_AD = f"[{_B}][{_K}]+(?:-[{_B}][{_K}]+)?"
_SOZ = f"(?:{_AD}|[{_B}]{{2,}}|[{_B}]\\.){_SON}"
_ARA = r"\s{1,3}"
_buyuk = str.maketrans({"i": "İ", "ı": "I"})
_yaygin = "|".join(f"{a}|{a.translate(_buyuk).upper()}" for a in YAYGIN_ADLAR)
_unvan = "Prof|Doç|Dr|Dt|Opr?|Uzm|Dyt|Ecz|Av|Fzt|Psk|Kln|Vet|Yrd|Arş|Öğr|Gör"
_unvan = f"{_unvan}|{_unvan.replace('?', '').translate(_buyuk).upper()}"
_rol = "kişi|şah[ıs]|hekim|doktor|uzman|diyetisyen|psikolog|fizyoterapist|avukat|eczacı|influencer|fenomen|sanatçı|oyuncu|sunucu|sporcu|tüketici|danışan|hasta(?!ne)|müşteri|kadın|erkek|çocu[kğ]"
# Sıra önemlidir: bir söz ilk uyduğu türe yazılır.
_AD_KALIPLARI = tuple(
    (tur, re.compile(kalip))
    for tur, kalip in (
        ("hesap", r"(?<![\w.])@[\w.]{3,}|(?<![\w-])(?:www\.)?(?:instagram|tiktok|youtube|facebook|twitter|threads|linkedin|x)\.com/[\w@.\-/?=%]{2,}"),
        ("isimli", rf"{_SINIR}{_SOZ}(?:{_ARA}{_SOZ}){{0,3}}[\"”“»'’]?{_ARA}(?:isimli|adlı|(?:isminde|adında)(?:ki)?){_ARA}(?:\w+{_ARA}){{0,3}}(?:{_rol})"),
        ("unvanli", rf"{_SINIR}(?:(?:{_unvan})\.\s{{0,3}}|(?:Dr|Dt|DR|DT){_ARA}|Üyesi{_ARA})+{_SOZ}(?:{_ARA}{_SOZ}){{0,3}}"),
        ("unvanli", rf"{_SINIR}(?:Doktor|Profesör|Avukat|Eczacı|Diyetisyen|Psikolog|Fizyoterapist|Hekim){_ARA}{_SOZ}{_ARA}{_SOZ}"),
        ("hitap", rf"{_SINIR}(?:Sayın|SAYIN){_ARA}{_SOZ}(?:{_ARA}{_SOZ}){{1,2}}|{_SINIR}{_SOZ}(?:{_ARA}{_SOZ}){{0,2}}{_ARA}(?:Hanım|Bey|HANIM|BEY){_SON}"),
        ("konusan", rf"(?:konuşan|belirten|söyleyen|diyen|açıklayan|anlatan|vurgulayan|ifade eden|dile getiren){_ARA}{_SOZ}{_ARA}{_SOZ}"),
        ("yaygin_ad", rf"{_SINIR}(?:{_yaygin}){_ARA}{_SOZ}(?:{_ARA}{_SOZ})?"),
        ("buyuk_soyad", rf"{_SINIR}{_AD}(?:{_ARA}{_AD})?{_ARA}[{_B}]{{3,}}{_SON}"),
    )
)
# Ad olmayan sözcükler: yalnız bunlardan oluşan söz aday değildir.
_AD_DEGIL = frozenset("""üyesi görevlisi reklam kurulu kurul başkanlığı bakanlığı genel müdürlüğü kanun kanunu tl ltd şti san tic ve ile kdv tse ce iso hd led usb pvc spf tv abd rtük titck ilgili müdür sayın
    hanım bey prof doç dr dt op opr uzm dyt ecz av fzt psk kln vet yrd arş öğr gör doktor profesör avukat eczacı diyetisyen psikolog fizyoterapist hekim""".split())
_TUZEL_EK = re.compile(
    r"(?:^|[\s.])(?:a\.? ?ş\.?|anonim şirketi|limited şirketi|(?:ltd|koll|kom)\.? ?şti\.?|ltd\.?|inc\.?|llc|gmbh|corp\.?|b\.? ?v\.?|s\.? ?a\.?|s\.? ?p\.? ?a\.?"
    r"|kooperatifi|vakfı|derneği|odası|birliği|üniversitesi|bakanlığı|belediyesi|bankası|holding)$"
)
# Unvanın ortasında geçen iş sözcükleri: `… Gıda Sanayi ve Ticaret A.Ş.` bir kişiyle bir şirket değildir.
_SEKTOR = frozenset("""gıda sanayi sanayii san ticaret ticari tic ithalat ith ihracat ihr pazarlama paz dağıtım dış iç inşaat inş turizm tekstil kozmetik kozmetikleri sağlık medikal tıbbi tıp ilaç ecza
    güzellik estetik klinik klinikleri poliklinik polikliniği merkezi merkezleri hastane hastanesi hastaneleri diş eğitim öğretim kurumları yayın yayınları basın medya reklam ajans ajansı
    organizasyon prodüksiyon film müzik bilişim bilgisayar yazılım internet teknoloji teknolojileri teknolojik elektronik elektrik enerji petrol otomotiv oto motorlu araçlar araçları
    lojistik nakliyat taşımacılık kargo mobilya dekorasyon ev aletleri temizlik kimya kimyevi plastik ambalaj makina makine mühendislik mimarlık danışmanlık müşavirlik hizmet hizmetler
    hizmetleri ürünler ürünleri malzemeler malzemeleri üretim imalat mağaza mağazaları mağazacılık perakende market marketler süpermarket restoran cafe kafe yemek içecek süt tarım tarımsal
    hayvan hayvancılık bitkisel doğal organik fitness emlak gayrimenkul yatırım yatırımları finans finansal sigorta holding grup grubu telekomünikasyon iletişim haberleşme mücevherat optik
    gözlük ayakkabı giyim moda bebek oyuncak kırtasiye kitap matbaa parfüm parfümeri peyzaj işletme işletmeleri işletmeciliği şirketi ortakları bakım bakımı kişisel ürün tüketim yapı
    malzeme züccaciye ısıtma soğutma iklimlendirme asansör güvenlik savunma havacılık denizcilik havayolları seyahat otel otelleri konaklama madencilik ziraat zirai veteriner beyaz eşya""".split())
_SIRKET_BAGI = re.compile(rf"\s(?:ve|ile|VE|İLE)\s|\s?{_TIRE}\s?|\s?[/&]\s?")
_MASKE_YERI = "\ue000"


@dataclass(frozen=True)
class Aday:
    bulten: int
    sira: int  # kararın bültendeki sırası, 1'den
    tur: str  # `AD_TURLERI`
    metin: str
    cevre: str


def _sektor_mu(sozcuk: str) -> bool:
    return sozcuk in _SEKTOR or re.search(r"[cç][ıiuü]l[ıiuü]k$", sozcuk) is not None


def _tuzel_mi(taraf: str) -> bool:
    return _TUZEL_EK.search(taraf.strip().translate(_TR_KUCUK).lower()) is not None


def _sirketsiz_taraf(taraf: str) -> bool:
    """Görünen tarafın bir parçası şirket ya da kurum değil mi? Kapı yalnız kesin unvanı gösterir; şirketle birlikte yazılmış kişi (`Ad Soyad ve … A.Ş.`) unvanın içinde gibi görünür."""
    for parca in (p for p in re.split(r"[,;]", taraf.replace(_MASKE_YERI, " ")) if re.search(r"\w", p)):
        if not _tuzel_mi(parca):
            return True
        for p in _SIRKET_BAGI.split(parca):
            sozcukler = [s for s in _sozcukler(p) if s not in _AD_DEGIL]
            if len(sozcukler) >= 2 and len(sozcukler[-1]) > 1 and not _tuzel_mi(p) and not _sektor_mu(sozcukler[-1]) and not any(map(str.isdigit, sozcukler)):
                return True
    return False


def _unvandaki_ad(soz: str) -> bool:
    """Tarafın içinde kalıba uyan söz, baştaki unvan ve sondaki iş sözcükleri atılınca hâlâ ad ve soyad mı? `Dr. Örnekil Kozmetik` bir markadır."""
    sozcukler = [s for s in _sozcukler(soz) if s not in _AD_DEGIL]
    while sozcukler and _sektor_mu(sozcukler[-1]):
        sozcukler.pop()
    return len(sozcukler) >= 2


def ad_adaylari(bulten: int, metin: str) -> list[Aday]:
    adaylar = []
    for sira, (baslik, govde) in enumerate(bulten_kararlari(metin), 1):
        for m in MASKELER:
            baslik, govde = baslik.replace(m, _MASKE_YERI), govde.replace(m, _MASKE_YERI)
        parcalar = baslik.split(" · ", 2)
        taraf, konu = (*parcalar[1:], "", "")[:2]
        if taraf and _sirketsiz_taraf(taraf):
            adaylar.append(Aday(bulten, sira, "taraf", taraf, taraf))
            taraf = ""  # bütünü adaydır, kalıplar yinelemesin
        for unvanda, yazi in ((True, taraf), (False, f"{konu}\n{govde}")):
            dolu = []
            for tur, kalip in _AD_KALIPLARI:
                for e in kalip.finditer(yazi):
                    if any(e.start() < bit and bas < e.end() for bas, bit in dolu):
                        continue
                    if tur != "hesap" and all(s in _AD_DEGIL for s in _sozcukler(e.group())):
                        continue
                    if unvanda and tur != "hesap" and not _unvandaki_ad(e.group()):
                        continue
                    dolu.append(e.span())
                    adaylar.append(Aday(bulten, sira, tur, re.sub(r"\s+", " ", e.group()), re.sub(r"\s+", " ", yazi[max(0, e.start() - 80) : e.end() + 80])))
    return [Aday(a.bulten, a.sira, a.tur, a.metin.replace(_MASKE_YERI, "[…]"), a.cevre.replace(_MASKE_YERI, "[…]")) for a in adaylar]


def aday_kayitlari(adaylar: Iterable[Aday], eskiler: list[dict]) -> list[dict]:
    """`adaylar.json`un satırları: aynı kararda aynı söz tek satırdır. Elle yazılmış hüküm kaybolmaz: adayı bu koşuda görülmeyen satır `gorulmedi` imiyle kalır.

    `degil` verildiği geçişlere bağlıdır (`bakilan_cevre`): onların arasında olmayan bir geçiş görülünce boşalır, aday yeniden sorulur."""
    yazilan: dict[tuple, list[str]] = {}
    bakilan: dict[tuple, list[str]] = {}
    for a in eskiler:
        anahtar = tuple(a[alan] for alan in ADAY_ANAHTARI)
        yazilan.setdefault(anahtar, []).append(a["hukum"])
        bakilan.setdefault(anahtar, []).extend([*(a.get("bakilan_cevre") or []), *((a.get("cevre") or []) if hukum_oku(a["hukum"]) == "degil" else [])])
    kayitlar: dict[tuple, dict] = {}
    for a in adaylar:
        anahtar = (a.bulten, a.sira, a.tur, a.metin)
        k = kayitlar.setdefault(anahtar, dict(zip(ADAY_ANAHTARI, anahtar)) | {"adet": 0, "cevre": [], "hukum": _birlesik_hukum(yazilan.get(anahtar, []))})
        k["adet"] += 1
        if a.cevre not in k["cevre"]:
            k["cevre"].append(a.cevre)
    for anahtar, k in kayitlar.items():
        if bakilmis := list(dict.fromkeys(bakilan.get(anahtar, []))):
            k["bakilan_cevre"] = bakilmis
        if hukum_oku(k["hukum"]) == "degil" and not set(k["cevre"]) <= set(bakilmis):
            k |= {"hukum": "", "yeni_gecis": True}
    for a in eskiler:
        anahtar = tuple(a[alan] for alan in ADAY_ANAHTARI)
        if anahtar not in kayitlar and (hukum := _birlesik_hukum(yazilan[anahtar])):
            kayitlar[anahtar] = {**a, "hukum": hukum, "gorulmedi": True}
    return list(kayitlar.values())


def gorunen_taraflar(metinler: dict[int, str]) -> list[dict]:
    """Başlıkta dosya numarası ve tarihten başka yazılmış bütün sözler (olmamalıdır), geçtikleri (bülten, karar sırası) yerleriyle."""
    gecis: dict[str, list[tuple[int, int]]] = {}
    for n, metin in metinler.items():
        for sira, (baslik, _) in enumerate(bulten_kararlari(metin), 1):
            taraf = (*baslik.split(" · ", 2)[1:], "")[0].strip()
            if taraf and taraf not in MASKELER:
                gecis.setdefault(taraf, []).append((n, sira))
    return [{"taraf": taraf, "gecis": yerler} for taraf, yerler in sorted(gecis.items())]


_SOKAK = re.compile(
    rf"{_SINIR}(?:[{_B}0-9][\w.]*{_ARA}){{1,3}}(?:[Cc]adde(?:si)?|CADDE(?:Sİ)?|[Ss]oka(?:k|ğı)|SOKA(?:K|ĞI)|[Bb]ulvarı?|BULVARI?|(?:C(?:ad|AD|d)|S(?:ok|OK|k|K)|B(?:lv|LV|ulv|ULV))\.)"
)
AYNI_ADRES_ARALIGI = 20


def adres_adaylari(metin: str) -> int:
    """Açık yazılmış cadde, sokak ve bulvar adresi adayı sayısı; `… Cad. 12. Sok.` tek adrestir."""
    sayi, son = 0, -math.inf
    for e in _SOKAK.finditer(metin):
        sayi += e.start() - son > AYNI_ADRES_ARALIGI
        son = e.end()
    return sayi


def _adres_satiri(o: Olcum) -> str:
    parcalar = []
    for bicim in ("docx", "pdf"):
        metinler = [metin for n, (metin, _) in o.metinler.items() if o.uzanti(n) == bicim]
        parcalar.append(f"{bicim.upper()} {sum(map(adres_adaylari, metinler))} ({len(metinler)} bülten)")
    return f"açık cadde/sokak adresi adayı: {', '.join(parcalar)}; yalnız sayıdır, hükme girmez: şirketin ya da iş yerinin adresi de sayılır"


def _butun_metin(o: Olcum, n: int) -> str | None:
    """Bültenin kalan sayfalarını ister ve `o.metinler`e yazar. Bütünüyle taranmış sayılamıyorsa nedenini döner."""
    y = o.okunan.get(n)
    if y is None or not y.metin:
        return f"metni okunamadı ({y.ozet() if y else 'L3 bu bülteni kabul etmedi'})"
    metin, neden = _butun_sayfalar(o, n, y)
    o.metinler[n] = (metin, neden is None)
    verilen, hepsi = metin_orani(metin, yarim=neden is not None)
    return neden or (None if _oran_yeter(verilen, hepsi) else f"{hepsi} karardan yalnız {verilen} tanesinin metni verilmiş, taranacak metin yok")


def _yedek_sorunu(o: Olcum, k: Kalemler, n: int) -> str | None:
    """Siteden yeni istenen bülten L3'ün denetiminden geçer; geçmediyse nedeni. L3 onu görmediği için kusuru burada yazılır."""
    y, kusurlar, yarim = _bulten_al(o, n)
    if y.metin and (ayni := [m for m, d in o.okunan.items() if m != n and d.metin == y.metin]):
        kusurlar.append(f"{_sayilar([*ayni, n])}: {AYNI_METIN}")
    k.kaldi += [f"yedek bülten: {s}" for s in kusurlar]
    if yarim:
        k.olculemedi.append(f"yedek bülten: {yarim}")
    if belirsiz := _numara_belirsiz(y):
        k.elle.append(f"yedek bülten: {n}: {BELIRSIZ_SOZU}")
    if "kimlik_uyusmazligi" in kabul._ayrintilar(y.zarf, "reklam"):
        return "toplantı numarası yüzünden reddedildi"
    return "denetimden geçmedi" if kusurlar else "numarası doğrulanmadı" if belirsiz else None


def _ad_ornegi(o: Olcum, k: Kalemler) -> tuple[list[int], list[str]]:
    """Ad taramasının bültenleri ve örnekten çıkanların kanıtı. Resimli ve okunamayan bültenin yerine aynı biçimden sıradaki geçer: önce L3'ün okudukları, yetmezse siteden en çok `YEDEK_AZAMI` yeni bülten. Denetimden geçmeyen yedek örnek sayılmaz."""
    secim: list[int] = []
    kanit: list[str] = []
    yeni = 0
    for bicim, parca in o.ornek.items():
        bicimin, cikan = [], []
        for n in [*parca, *o.yedek[bicim]]:
            if len(bicimin) == AD_TARAMASI or (n not in parca and yeni == YEDEK_AZAMI):
                break
            sorun = None
            if n not in parca:
                yeni += 1
                sorun = _yedek_sorunu(o, k, n)
            y = o.okunan.get(n)
            if sorun or (y is not None and (y.resimli or (y.eksik is None and not y.metin))):
                cikan.append(f"{n} ({sorun or ('resimli' if y.resimli else 'metni okunamadı')})")
            else:
                bicimin.append(n)
        secim += bicimin
        if cikan:
            kanit.append(f"örnekten çıkan bülten: {_sayilar(cikan)}; yerine geçen: {_sayilar(n for n in bicimin if n not in parca[:AD_TARAMASI])}")
        if len(bicimin) < AD_TARAMASI:
            if cikan:
                k.elle.append(f"resimsiz ve okunabilir {len(bicimin)} {bicim.upper()} bulundu, {AD_TARAMASI} gerekiyordu: çıkan bültenlerin resmî belgesine bakın")
            else:
                k.olculemedi.append(f"listeden yalnız {len(bicimin)} {bicim.upper()} seçilebildi, {AD_TARAMASI} gerekiyordu")
    return secim, kanit


def reklam_adlari(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    bulunan: list[Aday] = []
    tam = 0
    if not o.ornek:
        k.olculemedi.append("bülten seçilemedi (L3)")
    ornek, ornek_kaniti = _ad_ornegi(o, k)
    for n in ornek:
        if neden := _butun_metin(o, n):
            (k.kaldi if neden == ILERLEMIYOR else k.olculemedi).append(f"{n} bütünüyle taranmadı: {neden}")
        tam += neden is None
        if n in o.metinler:
            bulunan += ad_adaylari(n, o.metinler[n][0])
    hedef = 2 * AD_TARAMASI
    taraflar = gorunen_taraflar({n: metin for n, (metin, _) in o.metinler.items()})
    o.dizin.taraflari_yaz(taraflar)
    kayitlar = aday_kayitlari(bulunan, o.dizin.eski_adaylar())
    o.dizin.adaylari_yaz(kayitlar)
    adaylar = [a for a in kayitlar if not a.get("gorulmedi")]
    hukumler = [hukum_oku(a["hukum"]) for a in adaylar]
    kisi, degil = hukumler.count("kisi"), hukumler.count("degil")
    bakilmayan = len(adaylar) - kisi - degil
    if kisi:
        k.kaldi.append(f"elle bakılan adaylardan {kisi} tanesi açık kişi adı")
    if gorulmeyen := sum(hukum_oku(a["hukum"]) == "kisi" for a in kayitlar if a.get("gorulmedi")):
        k.kaldi.append(f"bu koşuda görülmeyen ya da elle eklenmiş {gorulmeyen} satırda kişi hükmü var")
    if yeniden := sum(bool(a.get("yeni_gecis")) for a in adaylar):
        k.elle.append(f"{yeniden} adayda, degil yazıldıktan sonra yeni geçiş bulundu: {HamDizin.ADAYLAR} içinde cevre alanının bakilan_cevre'de olmayan satırına bakıp hükmü yeniden yazın")
    if bakilmayan:
        k.elle.append(f"{bakilmayan} adaya bakılmadı: ham dizindeki {HamDizin.ADAYLAR} içinde `hukum` alanına kisi ya da degil yazıp ölçümü --devam ile yineleyin")
    gruplar: dict[tuple[int, str], list[int]] = {}
    for a in adaylar:
        gruplar.setdefault((a["bulten"], a["tur"]), []).append(a["sira"])
    kanit = [f"taranan bültenler: {_sayilar(f'{n}{"" if butun else " (eksik)"}' for n, (_, butun) in o.metinler.items())}"]
    kanit += [f"{n} · {AD_TURLERI[tur]} · {len(siralar)} aday · karar sırası {_sayilar(dict.fromkeys(siralar))}" for (n, tur), siralar in gruplar.items()]
    kanit += [
        *ornek_kaniti,
        "aday çıkmaması «açık ad yok» demek değildir: kalıba uymayan yazım (işaretsiz anılan kişi) görünmez, E1'deki elle okuma bunun içindir",
        f"görünen farklı taraf: {len(taraflar)} (adları ham dizindeki {HamDizin.TARAFLAR} içinde); hepsi şirket ya da kurum olmalı, listeyi baştan sona okuyun",
        _adres_satiri(o),
    ]
    if o.kapi.saklanmayan_bultenler:
        kanit.append(f"kapının önbelleğe yazılmamış bülteni: {_sayilar(sorted(o.kapi.saklanmayan_bultenler))}; her sayfası için belge siteden yeniden istendi")
    return k.hukum, f"{tam}/{hedef} bülten bütünüyle tarandı; kalıplara uyan {len(adaylar)} aday ({kisi} kişi, {degil} değil, {bakilmayan} bakılmadı)", [*kanit, *k.satirlar()]


def sabit_uyari(depo_koku: Path) -> tuple[str, str] | None:
    """Reklam yanıtlarının hepsinde olması gereken (not, uyarı adı), kapının kaynağından; okunamazsa `None`."""
    try:
        kaynak = (Path(depo_koku) / "gateway" / "src" / "araclar" / "bulten-getir.ts").read_text(encoding="utf-8")
    except OSError:
        return None
    metin = re.search(r'GIZLILIK_NOTU =\s*"([^"]+)"', kaynak)
    ad = re.search(r'\.\.\.zarf\.uyari, "([a-z_]+)"', kaynak)
    return (metin.group(1), ad.group(1)) if metin and ad else None


def reklam_uyarisi(o: Olcum) -> tuple[str, str, list[str]]:
    sabit = sabit_uyari(o.depo_koku)
    yanitlar = [y for y in o.kapi.yanitlar if "reklam" in y.kurumlar and y.hata is None and (len(y.kurumlar) == 1 or "reklam" in _toplu_kunyeleri(y))]
    if sabit is None or not yanitlar:
        return DOGRULANMADI, "karşılaştırılamadı", ["uyarının metni kapının kaynağından okunamadı" if sabit is None else "Reklam Kurulu'ndan yanıt alınmadı"]
    eksik = [y for y in yanitlar if sabit[0] not in y.notlar or sabit[1] not in y.uyarilar]
    kanit = [f"aranan: {sabit[1]} uyarısı ve sabit notu; hata yanıtları dâhil"]
    if eksik:
        return KALDI, f"{len(eksik)} yanıtta eksik ({len(yanitlar)} yanıttan)", [*kanit, *(f"eksik: {_cagri_adi(y)} ({y.ozet()})" for y in eksik)]
    return GECTI, f"{len(yanitlar)} yanıtın hepsinde var", kanit


def _cagri_adi(y: Yanit) -> str:
    return f"bülten {y.girdi['karar_id']}" if "karar_id" in y.girdi else "konu araması" if "sorgu" in y.girdi else "toplu iş" if "belgeler" in y.girdi else "liste"


# --- SPK, olmayan belge, KVKK ---------------------------------------------------------------------------------------------------

_TARIHSIZ = re.compile(r"spk: tarihi okunamayan ([0-9]+) bülten tarih süzgecine girmedi")


def _spk_metin_kusurlari(metin: str) -> list[str]:
    """Verilen SPK metninin kusurları; bulunan numara ya da adres yazılmaz, sayılır. Ayraçlı tutar (`1.250.000.000`) numara değildir."""
    if not metin.strip():
        return ["metin gelmedi"]
    sayilar = {"10–11 haneli numara": len(re.findall(r"(?<!\d)\d{10,11}(?!\d)", metin)), "«@»": metin.count("@")}
    return [f"metinde {ad}: {n}" for ad, n in sayilar.items() if n]


def spk_bultenleri(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    kanit = []
    y = o.kapi.ara("spk")
    tam = [s for s in y.sonuclar if kabul._kunye_tam_mi(s) and _resmi(s)]
    satir = f"son bültenler: {len(y.sonuclar)} künye, {len(tam)} tanesi eksiksiz ve resmî bağlantılı"
    kaymali = ["son bültenler"] if KAYMA in y.uyarilar else []
    if y.eksik or not tam or len(tam) < len(y.sonuclar):
        k.beklenmeyen(y, f"{satir} ({y.ozet()})")
    else:
        kanit.append(satir)
        o.spk_kimligi = tam[0]["kimlik"]
        # Bağlantı kalıbı yalnız PDF tanır: metin açıkken «okunamadı» diyen satır da olmamalı.
        if celisen := sum(s["metin_durumu"] != ("verilmiyor" if o.spk_metinsiz else "acilabilir") for s in tam):
            k.kaldi.append(f"{celisen} künyenin metin durumu manifestle çelişiyor (metin {'kapalı' if o.spk_metinsiz else 'açık'})")
        b = o.kapi.getir("spk", tam[0]["sayi"], **({} if o.spk_metinsiz else {"depth": "full"}))
        kunyeler = b.sonuclar or [b.kunye] * bool(b.kunye)  # metin geldiyse künye belgenin içindedir
        bolum = "" if o.spk_metinsiz else f", {len(re.findall(r'^## ', b.metin, re.M))} bölüm"
        satir = f"{_no(tam[0]['sayi'])} istendi: {len(kunyeler)} künye, {len(b.metin)} karakter metin{bolum} ({b.ozet()})"
        kusurlar = [] if kunyeler else ["künyesi gelmedi"]
        if any(s.get("kimlik") != tam[0]["kimlik"] or not _resmi(s) for s in kunyeler):
            kusurlar.append(f"başka bültenin künyesi ya da resmî bağlantısı olmayan künye geldi ({_sayilar(_no(s.get('kimlik')) for s in kunyeler)})")
        if o.spk_metinsiz:
            kusurlar += ["verilmeyecek metin geldi"] if b.metin else []
        else:
            kusurlar += _spk_metin_kusurlari(b.metin)
            kusurlar += [] if GIZLILIK_UYARISI in b.uyarilar else [f"{GIZLILIK_UYARISI} uyarısı yok"]
        if b.eksik:
            k.olculemedi.append(satir)
        elif kusurlar:
            k.kaldi.append(f"{satir}; {'; '.join(kusurlar)}")
        elif b.belge.get("devam_imleci") is not None:
            k.elle.append(f"{satir}: metin tek yanıta sığmadı, yalnız ilk sayfası denetlendi; kalanında 10–11 haneli numara ve «@» olmadığına bakın")
        else:
            kanit.append(satir)

    numaralar: set[int] = set()
    tarihsiz = 0
    bitti = False
    for sayfa in range(1, SPK_SAYFA_AZAMI + 1):
        # Yalnız alt sınır: üst sınır, ocakta yayımlanmış aralık bültenini elerdi.
        y = o.kapi.ara("spk", tarih_baslangic=f"{SPK_YILI}-01-01", **({} if sayfa == 1 else {"sayfa": sayfa}))
        numaralar |= {int(n) for s in y.sonuclar if (n := str(s.get("sayi")).removeprefix(f"{SPK_YILI}/")).isdigit()}
        tarihsiz += sum(int(e.group(1)) for e in map(_TARIHSIZ.match, y.notlar) if e)
        if KAYMA in y.uyarilar:
            kaymali.append(f"{SPK_YILI}, {sayfa}. sayfa")
        bitti = "sonuc_tavani_kesildi" not in y.uyarilar if y.sonuclar else sayfa > 1 and "sayfa_toplamin_otesinde" in kabul._ayrintilar(y.zarf, "spk")
        if bitti:
            break
        if not y.sonuclar:
            k.beklenmeyen(y, f"{SPK_YILI} listesinin {sayfa}. sayfası gelmedi ({y.ozet()})")
            break
    else:
        k.olculemedi.append(f"{SPK_YILI} listesi {SPK_SAYFA_AZAMI} sayfadan uzun")
    if kaymali:
        k.kaldi.append(f"{KAYMA} uyarısı, okunamayan satır var: {'; '.join(kaymali)}")
    if tarihsiz:
        k.elle.append(f"tarihi okunamadığı için süzgece girmeyen bülten: {tarihsiz}; listede duruyorlar, tarih süzgeciyle aranınca bulunmazlar")
    if bitti and not numaralar:
        k.kaldi.append(f"{SPK_YILI} listesinde {SPK_YILI} numarası taşıyan bülten yok")
    elif bitti:
        o.spk_atlanan = sorted(set(range(1, max(numaralar) + 1)) - numaralar)
        atlanan = f" ({_sayilar(o.spk_atlanan)})" if o.spk_atlanan else ""
        satir = f"{SPK_YILI}: {len(numaralar)} bülten, en yüksek {max(numaralar)}, listede görülmedi {len(o.spk_atlanan)}{atlanan}"
        if len(o.spk_atlanan) > SPK_ATLANAN_AZAMI:
            k.elle.append(f"{satir}; {SPK_ATLANAN_AZAMI} numaradan çok: sitenin {SPK_YILI} sayfasıyla karşılaştırın")
        else:
            kanit.append(satir)
    gecti = "künye ve bağlantı geliyor, metin verilmiyor" if o.spk_metinsiz else "künye, bağlantı ve metin geliyor; metinde numara izi yok (açık kişi adı aranmadı)"
    return k.hukum, gecti if k.hukum == GECTI else "beklenmeyen ya da ölçülemeyen yanıt var", [*kanit, *k.satirlar()]


def _toplu_kunyeleri(y: Yanit) -> dict[str, list[dict]]:
    """İşin adı → satırındaki kayıtlar."""
    satirlar = [s for s in y.zarf.get("sonuclar") or [] if isinstance(s, dict) and s.get("tip") == "toplu_is"]
    return {str(s.get("ad")): [r for r in s.get("kayitlar") or [] if isinstance(r, dict)] for s in satirlar}


# Dökümün (gateway/src/toplu/dokum.ts: `NEDEN_SOZU`) kapının ya da çağrının payını anlatan sözleri. `kaynak yanıt vermiyor` burada değildir: kaynağın hâlini `kaynaklar_durumu` söyler.
_PAY_SOZU = re.compile(r"süre bitti|istek payı bitti|hız sınırı|okuma payı bitti")


def toplu_bultenler(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    # Kapı «verilmiyor»u yalnız Reklam metni manifestte kapalıyken yazar, o zaman eski .doc bülteninde de (gateway/src/kaynak/adaptorler/liste-belge.ts: `metinDurumu`).
    eskiler = [b for b in o.bultenler if REKLAM_ILK <= b.no < OKUNUR_ILK]
    eski = sorted({b.no for b in eskiler if b.metin_durumu == ("verilmiyor" if o.reklam_metinsiz else "okunamadi")})
    if celisen := sorted({b.no for b in eskiler if (b.metin_durumu == "verilmiyor") != o.reklam_metinsiz}):
        k.kaldi.append(f"metin durumu manifestle çelişen eski bülten (metin {'kapalı' if o.reklam_metinsiz else 'açık'}): {_sayilar(celisen)}")
    if kapali := [x for x in ("spk", "reklam") if not o.aktif(x)]:
        return DOGRULANMADI, "atlandı", [f"manifestte aktif değil: {_sayilar(kapali)}"]
    if not eski or o.spk_kimligi is None:
        return KALDI if k.kaldi else DOGRULANMADI, "denenemedi", ["listelerden sorulacak bülten seçilemedi", *k.satirlar()]
    isler = {"spk": o.spk_kimligi, "reklam": f"reklam:{random.Random(f'{TOHUM}-toplu').choice(eski)}"}
    y = o.kapi.toplu(isler)
    kayitlar = _toplu_kunyeleri(y)
    kalan = {b.get("ad") for b in (y.zarf.get("kalanlar") or {}).get("belgeler") or [] if isinstance(b, dict)}
    belgeler = [b for b in y.zarf.get("belgeler") or [] if isinstance(b, dict)]
    # Metni gelen belgenin satırı boştur, künyesi belgenin içindedir (gateway/src/toplu/yurut.ts: `belgeSonu`).
    spk_belgesi = {} if o.spk_metinsiz else next((b for b in belgeler if isinstance(b.get("kunye"), dict) and b["kunye"].get("kimlik") == isler["spk"]), {})
    d = y.zarf.get("dokum") or {}
    dokum_satirlari = [s for s in d.get("satirlar") or [] if isinstance(s, str)]
    for kurum, kimlik in isler.items():
        kunye = next((r for r in kayitlar.get(kurum, []) if r.get("kimlik") == kimlik), None) or (spk_belgesi.get("kunye") if kurum == "spk" else None)
        kusurlar = ["künyesi gelmedi"] if kunye is None else [] if _resmi(kunye) else ["resmî bağlantısı yok"]
        if kurum == "spk" and not o.spk_metinsiz:
            kusurlar += _spk_metin_kusurlari(str(spk_belgesi.get("metin") or ""))
        if kurum in kalan:
            kusurlar.append("iş `kalanlar`da: aynı girdi yeniden sorulur, iş hiç bitmez")
        pay = next((e.group(0) for s in dokum_satirlari if s.startswith(f"{kurum}: ") and (e := _PAY_SOZU.search(s))), None)
        gecici = y.hata or (y.eksik if y.kosmadi else y.kurum_eksigi(kurum) or pay)
        if gecici:
            k.olculemedi.append(f"{_no(kimlik)}: {gecici}")
        elif kusurlar:
            k.kaldi.append(f"{_no(kimlik)}: {'; '.join(kusurlar)}")
        else:
            k.gecen += 1
    if metinli := sum(b is not spk_belgesi and bool(str(b.get("metin") or "").strip()) for b in belgeler):
        k.kaldi.append(f"metni verilmeyecek belgelerden metin geldi: {metinli} belge")
    sayilar = _sayilar(f"{alan} {_sayi(d.get(alan))}" for alan in ("istenen", "tam", "yarim", "yapilamayan", "gecersiz"))
    kanit = [f"tek `toplu_sorgu`da soruldu: {_sayilar(map(_no, isler.values()))}", f"döküm: {sayilar}"]
    return k.hukum, f"{k.gecen}/{len(isler)} belge künyesi ve resmî bağlantısıyla geldi, işi kapandı", [*kanit, *k.satirlar()]


_YOK_NOTU = re.compile(r": listede yok|yılının (?:liste sayfası açılmadı|listesi yok)|sayfası henüz açılmamış ya da boş olabilir")


def olmayanlar(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    kanit = []
    denen = Counter()
    atlanan = o.spk_atlanan[0] if o.spk_atlanan else 999
    for ad, kurum, no in (
        ("olmayan Reklam bülteni", "reklam", str(OLMAYAN_REKLAM)),
        ("olmayan Rekabet kararı", "rekabet", OLMAYAN_REKABET),
        (f"{SPK_YILI} listesinde görülmeyen SPK bülteni", "spk", f"{SPK_YILI}/{atlanan}"),
        ("olmayan yılın SPK bülteni", "spk", f"{OLMAYAN_YIL}/1"),
    ):
        if not o.aktif(kurum):
            k.olculemedi.append(f"{ad}: {kurum} manifestte aktif değil, atlandı")
            continue
        y = o.kapi.getir(kurum, no)
        satir = f"{ad} ({no}): {y.ozet()}"
        if y.eksik:
            k.olculemedi.append(satir)
        elif y.durum == "sonuc_var":
            k.kaldi.append(f"{satir}; olmayan belgeye yanıt geldi")
        elif y.sebep == "indeks_yok" or KAYMA in y.uyarilar:
            # Site satır döndürdü ama hiçbiri istenen değildi, ya da sayfa okunamamış olabilir: kapı bundan yokluk çıkarmaz. Yalnız Rekabet'in aramasında olağandır; öbür iki liste numarayla okunur.
            denen["bakılamadı"] += 1
            (kanit if kurum == "rekabet" else k.elle).append(f"{satir} → «bakılamadı»")
        elif y.durum == "sonuc_yok" or y.sebep == "http_404":
            if any(_YOK_NOTU.search(n) for n in y.notlar):
                denen["yok"] += 1
                kanit.append(f"{satir} → «yok»")
            else:
                k.elle.append(f"{satir}; «listede yok» notu yok: numaranın mı, listenin mi bulunamadığı anlaşılmıyor")
        else:
            k.elle.append(f"{satir}; ne «yok» ne «bakılamadı»: ajan kaynağı bozuk sanabilir")
    return k.hukum, f"{denen['yok']} vakada «yok», {denen['bakılamadı']} vakada «bakılamadı» dendi", [*kanit, *k.satirlar()]


def kvkk_yaniti(o: Olcum) -> tuple[str, str, list[str]]:
    k = Kalemler()
    y = o.kapi.ara("kvkk")
    tam = [s for s in y.sonuclar if kabul._kunye_tam_mi(s, ("esas_no",))]
    numarasiz = sum(str(s.get("kimlik")).startswith("kvkk:s") for s in y.sonuclar)  # kararın özetinde numara yazmıyor: kapının bilinen hâli, kusur değildir
    if not tam:
        k.beklenmeyen(y, f"künye gelmedi ({y.ozet()})")
    if baglantisiz := sum(not _resmi(s) for s in y.sonuclar):
        k.kaldi.append(f"resmî bağlantısı olmayan künye: {baglantisiz}")
    if tam and len(tam) < len(y.sonuclar):
        k.kaldi.append(f"zorunlu alanı eksik künye: {len(y.sonuclar) - len(tam)}")
    if KAYMA in y.uyarilar:
        k.elle.append(f"{KAYMA} uyarısı: KVKK listesinde okunamayan satır olabilir")
    kanit = [
        f"{len(y.sonuclar)} künye, {len(tam)} tanesi eksiksiz, {numarasiz} tanesinin numarası özette yazmıyor ({y.ozet()})",
        "yanıtın eskisiyle aynı olduğunu kapının testi sınar (kvkk_yanitlari_bayt_bayt_ayni)",
        *k.satirlar(),
    ]
    return k.hukum, "yanıt veriyor" if k.hukum == GECTI else "yanıt beklenen gibi değil", kanit


# --- resmî veri -----------------------------------------------------------------------------------------------------------------


def _veri_yeter(o: Olcum, k: Kalemler, y: Yanit, nerede: str) -> bool:
    """Yanıt ölçüme yetiyor mu? Kaynağın geri çevirmesi KALDI'dır (`olc` bunu yalnız tek kurumlu ölçüde yapar). Yetiyorsa uyarı notuna da bakar: not hata yanıtında da durmalıdır."""
    if y.eksik:
        (k.kaldi if y.kurumlar[0] in o.kapi.engelleyen else k.olculemedi).append(f"{nerede}: {y.ozet()}")
        return False
    if not any(n.startswith(VERI_NOTU) for n in y.notlar):
        k.kaldi.append(f"{nerede}: «{VERI_NOTU}» uyarı notu yok")
    return True


def resmi_veriler(o: Olcum) -> tuple[str, str, list[str]]:
    if kapali := [x for x in (VERI_METINLI, VERI_METINSIZ) if not o.aktif(x)]:
        return DOGRULANMADI, "atlandı", [f"manifestte aktif değil: {_sayilar(kapali)}"]
    k = Kalemler()
    kanit = []
    y = o.kapi.veri(VERI_METINLI)
    if _veri_yeter(o, k, y, f"{VERI_METINLI} listesi"):
        tam = [s for s in y.sonuclar if kabul._kunye_tam_mi(s) and _resmi(s)]
        satir = f"{VERI_METINLI} listesi: {len(y.sonuclar)} öge, {len(tam)} tanesi eksiksiz ve resmî bağlantılı"
        if tam and len(tam) == len(y.sonuclar):
            kanit.append(satir)
        else:
            k.kaldi.append(f"{satir} ({y.ozet()})")
        en_az = o.manifestler[VERI_METINLI]["kanarya"]["beklenen_en_az"]
        if (y.toplam or 0) < en_az:
            k.kaldi.append(f"{VERI_METINLI} listesinin toplamı {_sayi(y.toplam)}, en az {en_az} bekleniyordu (manifest: kanarya.beklenen_en_az)")
        if KAYMA in y.uyarilar:
            k.elle.append(f"{KAYMA} uyarısı: {VERI_METINLI} listesinde okunamayan satır olabilir")

    for kaynak in (VERI_METINLI, VERI_METINSIZ):
        kimlik = o.manifestler[kaynak]["veri"]["ornek"]
        y = o.kapi.veri(kaynak, kimlik)
        if not _veri_yeter(o, k, y, kimlik):
            continue
        kunyeler = y.sonuclar or [y.kunye] * bool(y.kunye)  # metin geldiyse künye belgenin içindedir
        satir = f"{kimlik} istendi: {len(kunyeler)} künye, {len(y.metin)} karakter metin ({y.ozet()})"
        if y.sebep in ("http_404", "indeks_yok"):
            k.elle.append(f"{satir}; örnek kimlik listede yok ya da belgenin adresi ölmüş: kaynağın sayfasına bakın, kalkmışsa manifestteki örneği yenileyin")
        elif not kunyeler:
            k.kaldi.append(satir)
        elif any(s.get("kimlik") != kimlik or not _resmi(s) for s in kunyeler):
            k.kaldi.append(f"{satir}; başka belgenin künyesi ya da resmî bağlantısı olmayan künye geldi")
        elif kaynak == VERI_METINSIZ and y.metin:
            k.kaldi.append(f"{satir}; metni verilmeyecek belgeden metin geldi")
        elif kaynak == VERI_METINLI and not y.metin:
            okunamadi = any(s.get("metin_durumu") == "okunamadi" for s in kunyeler)
            (k.elle if okunamadi else k.kaldi).append(f"{satir}; {'metni okunamadı, resmî belgeye bakın' if okunamadi else 'metni gelmedi'}")
        else:
            kanit.append(satir)
    return k.hukum, "liste, metinli belge ve metinsiz belge beklenen gibi" if k.hukum == GECTI else "beklenmeyen ya da ölçülemeyen yanıt var", [*kanit, *k.satirlar()]


# --- elle -----------------------------------------------------------------------------------------------------------------------


def _bulten_basliklari(o: Olcum, n: int, y: Yanit) -> tuple[list[str], bool]:
    """(bültenin karar başlıkları, bütün mü). Yalnız ilk sayfası okunan bültenin sonu içindekilerden alınır: kapı metni önbellekte tutuyorsa siteye istek gitmez."""
    metin, tam = o.metinler.get(n, (y.metin, y.belge.get("devam_imleci") is None))
    if not tam and n not in o.metinler and not o.kapi.saklanmayan_bultenler:
        liste = o.kapi.getir("reklam", str(n))
        if liste.metin:
            return icindekiler(liste.metin), liste.belge.get("devam_imleci") is None
    return [b for b, _ in bulten_kararlari(metin)], tam


def elle_bakilacaklar(o: Olcum) -> tuple[str, str, list[str]]:
    metinli = not o.reklam_metinsiz
    kanit = ["ilk ve son karar, resmî belgeyle karşılaştırılacak (planın ölçüsü). Bültenlerin dosya numaraları:"] if metinli else []
    for n, y in o.okunan.items():
        basliklar, tam = _bulten_basliklari(o, n, y)
        dosya = [e.group(0) if (e := re.match(r"[0-9]{4}/[0-9]+(?= · |$)", b)) else "numarası okunamadı" for b in basliklar]  # resimli bültende başlık yalnız numaradır
        if dosya:
            kanit.append(f"{n}: {len(dosya)} karar, ilk {dosya[0]}, son {dosya[-1]}" if tam else f"{n}: ilk {dosya[0]}; bütünü okunmadı")
    if metinli:
        kanit += [
            "ad adayları: L4 yalnız kalıba uyan adları gösterir; işaretsiz anılan üçüncü kişiyi görmek için ham dizindeki en az iki bülten baştan sona okunmalı",
            f"açık yazılmış taraflar: ham dizindeki {HamDizin.TARAFLAR} baştan sona okunmalı, şirket ya da kurum olmayan taraf bulunmamalı",
        ]
    kanit += [
        "çağrı başına CPU ≤ 2 sn: `wrangler tail --format json` çıktısından; betik kapı günlüğüne bakmaz",
        "10 soru, araçları yeni gören ajan: ≥ 9'unda doğru kurum" + (" ve «son üç bültene bakıldı» çekincesi" if metinli else ""),
        "kanarya: yayından sonraki ilk sabah `kaynak_saglik`te (`kaynak='hepsi'`) üç kurul da `saglikli`",
    ]
    return ELLE, "betiğin ölçemediği ölçüler", kanit


# --- ölçüler --------------------------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Olcu:
    kod: str
    baslik: str
    kurum: str | None  # manifestte aktif değilse ölçü atlanır
    azami: int  # siteye gidebilen araç çağrısının en çoğu (yinelemesiz)
    istek: int  # onların siteye atabileceği en çok istek (`site_istegi_azami`)
    islev: Callable[[Olcum], tuple[str, str, list[str]]]
    onbellek: str = "–"  # devam sayfaları
    metinli: bool = False  # Reklam Kurulu metni kapalıysa ölçü atlanır


# Koşu sırası. Tarama (L2) bültenlerden önce: metinler önbelleğe girmeden. L6 bültenlerden sonra: metinleri önbellekteyken. D1, L4'ten sonra: payı biten koşuda bültenlerin payını azaltmasın. L5 en son: bütün Reklam yanıtlarına bakar.
OLCULER: tuple[Olcu, ...] = (
    Olcu("R1", "Rekabet: bilinen 10 karar numarası bulunur ve açılır", "rekabet", 22, 42, rekabet_numaralari),
    Olcu("R2", "Rekabet: 5 konuda ilk karar konuyu taşır", "rekabet", 11, 31, rekabet_konulari),
    Olcu("R3", "Rekabet: sonuçsuz sorgu ve son sayfadan sonrası", "rekabet", 2, 5, rekabet_sinirlari),
    Olcu("R4", "Rekabet: sıfırsız yazılan toplantı numarası", "rekabet", 1, 1, rekabet_sifirsiz),
    Olcu("L1", "Reklam: listede bütün bültenler numarasıyla", "reklam", LISTE_SAYFA_AZAMI, LISTE_SAYFA_AZAMI, reklam_listesi),
    Olcu("L2", "Reklam: üç bültenlik konu taraması", "reklam", 3, 12, reklam_taramasi, metinli=True),
    Olcu("L3", "Reklam: 10 PDF ve 10 DOCX bültenin metni", "reklam", 2 * BICIM_BASINA, 60, reklam_okuma, "resimli bültenin varsa sonraki sayfaları", metinli=True),
    Olcu("L6", "Reklam: başlığındaki söz bülteni bulur", "reklam", 2, 8, reklam_eslesmesi, metinli=True),
    Olcu("S1", "SPK: künye, bağlantı, manifestte açıksa metin", "spk", 2 + SPK_SAYFA_AZAMI, 4 + SPK_SAYFA_AZAMI, spk_bultenleri),
    Olcu("T1", "SPK ve eski Reklam bülteni toplu işte", None, 1, 4, toplu_bultenler),
    Olcu("Y1", "Olmayan belge numarası ve yıl", None, 4, 12, olmayanlar),
    Olcu("V1", "KVKK yanıt veriyor", "kvkk", 1, 1, kvkk_yaniti),
    Olcu("L4", "Reklam: 10 bültende açık kişi adı adayı", "reklam", YEDEK_AZAMI, 3 * YEDEK_AZAMI, reklam_adlari, f"{2 * AD_TARAMASI} bültenin sonraki sayfaları", metinli=True),
    Olcu("D1", "Resmî veri: liste, metinli belge, metni verilmeyen belge", None, 3, 7, resmi_veriler),
    Olcu("E1", "Elle bakılacaklar", None, 0, 0, elle_bakilacaklar, f"öbür {2 * (BICIM_BASINA - AD_TARAMASI)} bültenin içindekileri"),
    Olcu("L5", "Reklam: sabit gizlilik uyarısı her yanıtta", "reklam", 0, 0, reklam_uyarisi, metinli=True),
)
RAPOR_SIRASI = ("R1", "R2", "R3", "R4", "L1", "L2", "L3", "L4", "L5", "L6", "S1", "T1", "Y1", "V1", "D1", "E1")


def olc(o: Olcum, olcu: Olcu) -> KSonuc:
    if olcu.kurum is not None and not o.aktif(olcu.kurum):
        durum = o.manifestler[olcu.kurum]["durum"]
        return KSonuc(olcu.kod, olcu.baslik, DOGRULANMADI, "atlandı", [f"{olcu.kurum} manifestte aktif değil ({durum}): ölçü atlandı, kapıya sorulmadı"])
    if olcu.metinli and o.reklam_metinsiz:
        return KSonuc(olcu.kod, olcu.baslik, DOGRULANMADI, "atlandı", ["reklam metni manifestte kapalı (metin: yok): ölçü atlandı, kapıya sorulmadı"])
    try:
        sonuc, ozet, kanit = olcu.islev(o)
    except KullanimHatasi:
        raise
    except OSError as h:
        kanit = ["kapının kusuru değildir: ham dizinin yazılabildiğine ve diskte yer olduğuna bakıp ölçümü --devam ile yineleyin"]
        return KSonuc(olcu.kod, olcu.baslik, DOGRULANMADI, f"yerel disk hatası ({_disk_hatasi(h)})", kanit)
    except Exception as h:  # noqa: BLE001  ileti yazılmaz: karar metni ya da ad taşıyabilir
        return KSonuc(olcu.kod, olcu.baslik, DOGRULANMADI, f"betikte beklenmeyen hata ({type(h).__name__})", ["kapının yanlış davrandığını göstermez; betik düzeltilip ölçü yinelenmeli"])
    if sonuc == DOGRULANMADI and olcu.kurum in o.kapi.engelleyen:
        sonuc = KALDI
    return KSonuc(olcu.kod, olcu.baslik, sonuc, ozet, kanit)


# --- rapor ----------------------------------------------------------------------------------------------------------------------


def _cagri_satirlari(o: Olcum) -> list[str]:
    b = o.dizin.butce
    satirlar = [
        f"- Çağrı ({b.no}. bütçe): siteye gidebilen çağrı {b.site}/{CAGRI_AZAMI}, önbellekten gelen devam sayfası {b.onbellek}/{ONBELLEK_AZAMI}; bu koşuda {o.kapi.yineleme} yineleme",
        f"- Siteye giden iş: bütün koşularda {b.toplam_site} + {b.toplam_onbellek} çağrı (siteye gidebilen + önbellekten), siteye en çok {b.istek} istek (çağrı başına kapının kendi üst sınırıyla)",
    ]
    if b.bitti:
        satirlar.append(f"- Pay doldu: sorulamayan ölçü DOGRULANMADI. `--devam` yeni bir bütçe açar; bu, siteye gidebilen en çok {CAGRI_AZAMI} çağrı daha demektir.")
    return satirlar


def _yanit_yasi(o: Olcum) -> str:
    zamanlar = sorted(y.zaman for y in o.kapi.yanitlar if y.zaman)
    diskten = sum(y.diskten for y in o.kapi.yanitlar)
    return f"- Yanıtlar: en eskisi {zamanlar[0]}, en yenisi {zamanlar[-1]}; {diskten} yanıt diskten" if zamanlar else "- Yanıtlar: hiç alınmadı"


def _karar_satirlari(o: Olcum) -> list[str]:
    """Resim yüzünden metinsiz belge çoksa betik hüküm vermez, soruyu raporun başına yazar."""
    ornekler = (
        ("Reklam Kurulu, L3", "bülten", len(o.resimli), 2 * BICIM_BASINA, METINSIZ_BULTEN_ESIGI),
        ("Rekabet Kurulu, R1", "karar", len(o.metinsiz_kararlar), len(BILINEN_KARARLAR) + sum(n for _, n in REKABET_SAYFALARI), METINSIZ_KARAR_ESIGI),
    )
    return [
        satir
        for yer, tur, n, hepsi, esik in ornekler
        if n >= esik
        for satir in (f"> **KARAR GEREKİYOR ({yer}): {n}/{hepsi} {tur} resim yüzünden metinsiz: kaynağın bu hâliyle açılıp açılmayacağına ana oturum karar verir.**", "")
    ]


def rapor_uret(sonuclar: list[KSonuc], o: Olcum, zaman: str) -> str:
    sayim = Counter(s.sonuc for s in sonuclar)
    genel = next((x for x in (KALDI, ELLE, DOGRULANMADI) if sayim[x]), GECTI)
    satirlar = [
        "# Kurulların ve resmî veri aracının canlı kabul ölçümü",
        "",
        *_karar_satirlari(o),
        f"- Zaman: {zaman}",
        f"- Kapı: {kabul.KAPI_YER_TUTUCUSU}; kaynağının özeti {o.dizin.kimlik.get('kaynak', '-')}",
        f"- Betik: tools/kabul/kurum_kabul.py {SURUM}, tohum {TOHUM}",
        f"- Genel: **{genel}** ({', '.join(f'{sayim[x]} {x}' for x in (GECTI, KALDI, ELLE, DOGRULANMADI))})",
        *_cagri_satirlari(o),
        _yanit_yasi(o),
        "- DOGRULANMADI: ölçülemedi, kabul kanıtı değildir. Nedeni geçiciyse aynı komut `--devam` ile yinelenir; alınmış yanıt yeniden istenmez.",
        "- Kişi adı, karar başlığı, belirteç ve kapının adresi rapora yazılmaz.",
        f"- Çıkış kodu: {kabul.cikis_kodu(sonuclar)}",
        "",
        "| Ölçü | Konu | Sonuç | Özet |",
        "|---|---|---|---|",
        *(f"| {s.kod} | {kabul._hucre(s.baslik)} | {s.sonuc} | {kabul._hucre(s.ozet)} |" for s in sonuclar),
    ]
    for s in sonuclar:
        satirlar += ["", f"## {s.kod} — {s.baslik}", "", f"**{s.sonuc}** — {s.ozet}", "", *(f"- {k}" for k in s.kanit)]
    return "\n".join(satirlar) + "\n"


# Çağrı başına süre VARSAYIMI: listeler 0,3–2,4 sn, 147 sayfalık bülten 4,8 sn + metne çevirme 1,2–3 sn (docs/olcum/2026-12-24-kurul-belgeleri.md).
YANIT_VARSAYIMI_SN = 4


def kuru_metni(manifestler: dict) -> str:
    sabit, istek = sum(x.azami for x in OLCULER), sum(x.istek for x in OLCULER)
    aralik = max(m["hiz"]["saniye"] / m["hiz"]["istek"] for m in manifestler.values())
    sabit_dk, azami_dk = (math.ceil(n * (aralik + YANIT_VARSAYIMI_SN) / 60) for n in (sabit, CAGRI_AZAMI + ONBELLEK_AZAMI))
    satirlar = [
        "Kuru koşu: hiçbir istek atılmadı.",
        "",
        "| Ölçü | Konu | Siteye gidebilen çağrı (en çok) | Siteye istek (en çok) | Önbellekten gelen devam sayfası |",
        "|---|---|---|---|---|",
        *(f"| {x.kod} | {x.baslik} | {x.azami} | {x.istek} | {x.onbellek} |" for x in OLCULER),
        "",
        f"1. sayaç, siteye gidebilen çağrı: en çok {CAGRI_AZAMI} (yineleme ve --devam yoklaması dâhil). Ölçüler en çok {sabit} çağrı ister, siteye en çok {istek} istek demektir.",
        f"2. sayaç, önbellekten gelen devam sayfası: en çok {ONBELLEK_AZAMI}. Kapı sayfayı önbellekten verdiğini yazmazsa çağrı 1. sayaçtan düşer.",
        "Pay biterse kalan ölçü DOGRULANMADI olur; --devam yeni bir bütçe açar, rapor bütün bütçelerin toplamını yazar.",
        f"Süre: ölçüler ≈ {sabit_dk} dk, sonraki sayfalarla en çok ≈ {azami_dk} dk (çağrı başına {aralik:g} sn aralık + {YANIT_VARSAYIMI_SN} sn yanıt varsayımı). Hız sınırı yinelemesi 60–125 sn ekler.",
        f"Bilinen kararlar: {_sayilar(BILINEN_KARARLAR)}; {sum(n for _, n in REKABET_SAYFALARI)} numara daha listenin {_sayilar(s for s, _ in REKABET_SAYFALARI)}. sayfalarından seçilir.",
        f"Konular: {', '.join(KONULAR)}. Seçim tohumu: {TOHUM}.",
    ]
    if kapali := [k for k, m in manifestler.items() if m["durum"] != "aktif"]:
        satirlar.append(f"Manifestte aktif olmadığı için atlanacak: {_sayilar(kapali)}.")
    if metni_kapali(manifestler, "reklam"):
        satirlar.append(f"Reklam metni kapalı olduğu için atlanacak ölçüler: {_sayilar(x.kod for x in OLCULER if x.metinli)}.")
    return "\n".join(satirlar)


# --- komut satırı ---------------------------------------------------------------------------------------------------------------

KURUMLAR = ("rekabet", "reklam", "spk", "kvkk", VERI_METINLI, VERI_METINSIZ)


def _manifestler(depo_koku: Path) -> dict:
    """Ölçülen kaynakların kapının derlendiği manifestleri: durum, kova, hız."""
    try:
        kaynaklar = json.loads((Path(depo_koku) / kabul.MANIFEST_PAKETI).read_text(encoding="utf-8"))["kaynaklar"]
        return {k: kaynaklar[k] for k in KURUMLAR}
    except (OSError, ValueError, KeyError, TypeError):
        raise KullanimHatasi(f"{kabul.MANIFEST_PAKETI.as_posix()} okunamadı (--depo-koku yanlış mı?)") from None


def _argumanlar() -> argparse.ArgumentParser:
    a = kabul._Ayrac(
        prog="kurum_kabul.py",
        description="Reklam Kurulu, Rekabet Kurulu, SPK, KVKK ve resmî veri aracının canlı kabul ölçümü. Kapıya MCP ile bağlanır.",
        epilog=f"Token YALNIZ {kabul.TOKEN_ORTAMI} ortam değişkeninden okunur. Çıkış kodu: 0 = hepsi GECTI; 1 = KALDI var; 2 = ELLE ya da DOGRULANMADI var; 3 = yarıda kaldı; 64 = kullanım hatası.",
        allow_abbrev=False,
    )
    a.add_argument("--mcp-url", help="kapının MCP adresi (https://…/mcp)")
    a.add_argument("--token", nargs="?", const="", default=None, help=argparse.SUPPRESS)  # yoktur: verilirse değeri yazdırılmadan reddedilir
    a.add_argument("--ham-dizin", type=Path, help="kapının yanıtlarının ve ad adaylarının yazılacağı boş, git dışı dizin (kişi adı taşıyabilir)")
    a.add_argument("--devam", action="store_true", help="--ham-dizin'deki ölçümü sürdür: alınmış yanıt yeniden istenmez; başka sürümle başlamış ölçüm reddedilir")
    a.add_argument("--kuru", action="store_true", help="istek atmadan kaç çağrı atılacağını ve süreyi yaz")
    a.add_argument("--cikti", type=Path, help="markdown raporun yazılacağı dosya (varsayılan: stdout)")
    a.add_argument("--depo-koku", type=Path, default=kabul.DEPO_KOKU, help="manifestlerin ve kapı kaynağının okunacağı depo kökü (yayındaki sürümle aynı olmalı)")
    a.add_argument("--zaman-asimi", type=kabul.zaman_asimi_sn, default=kabul.ZAMAN_ASIMI_VARSAYILAN, help="tek MCP isteği zaman aşımı (sn)")
    return a


def _olcumu_kos(o: Olcum) -> list[KSonuc]:
    sonuclar = {}
    for olcu in OLCULER:
        s = sonuclar[olcu.kod] = olc(o, olcu)
        b = o.dizin.butce
        kabul._stderr(f"{s.kod} {s.sonuc} — {s.ozet} [siteye gidebilen {b.site}/{CAGRI_AZAMI}, önbellekten {b.onbellek}/{ONBELLEK_AZAMI}]")
    return [sonuclar[k] for k in RAPOR_SIRASI]


def _kos(a: argparse.Namespace, manifestler: dict) -> int:
    token = (os.environ.get(kabul.TOKEN_ORTAMI) or "").strip()
    if not token or not (token.isascii() and token.isprintable() and " " not in token):
        raise KullanimHatasi(f"token yok ya da geçersiz karakter içeriyor. {kabul.TOKEN_ORTAMI} ortam değişkenini ayarlayın")
    istemci = kabul.MCPIstemci(a.mcp_url, token, zaman_asimi=a.zaman_asimi)
    dizin = HamDizin(a.ham_dizin, a.devam, olcum_kimligi(a.mcp_url, a.depo_koku))
    dizin.eski_adaylar()  # elle düzenlenen dosya bozuksa istek atmadan söylensin
    istemci.baslat()
    try:
        dizin.kur()
        o = Olcum(Kosucu(istemci, dizin, manifestler), dizin, a.depo_koku, manifestler)
        kabul._stderr(f"{dizin.butce.no}. bütçe: siteye gidebilen en çok {CAGRI_AZAMI - dizin.butce.site} çağrı atılacak (ayrıntı: --kuru)")
        if a.devam:
            o.kapi.yokla()
        sonuclar = _olcumu_kos(o)
    finally:
        istemci.kapat()
    rapor = rapor_uret(sonuclar, o, kabul._simdi().isoformat(timespec="seconds"))
    if a.cikti is None:
        print(rapor, end="")
    else:
        a.cikti.parent.mkdir(parents=True, exist_ok=True)
        a.cikti.write_text(rapor, encoding="utf-8", newline="\n")
        print(f"rapor: {a.cikti}")
    return kabul.cikis_kodu(sonuclar)


def main(argv: list[str] | None = None) -> int:
    kabul._konsolu_utf8()
    ayrac = _argumanlar()
    a = ayrac.parse_args(argv)
    try:
        if a.token is not None:
            raise KullanimHatasi(f"--token bayrağı yoktur: token'ı {kabul.TOKEN_ORTAMI} ortam değişkeniyle verin. Komut satırına yazdığınız token sızmış sayılmalı: yenileyin")
        manifestler = _manifestler(a.depo_koku)
        if a.kuru:
            print(kuru_metni(manifestler))
            return kabul.CIKIS_GECTI
        if a.mcp_url is None or a.ham_dizin is None:
            ayrac.error("--mcp-url ve --ham-dizin zorunludur (istek atmadan denemek için --kuru)")
        return _kos(a, manifestler)
    except (KullanimHatasi, kabul.MCPHatasi) as h:
        kabul._stderr(f"hata: {h}")
        return kabul.CIKIS_KULLANIM
    except YarimKaldi as h:
        kabul._stderr(f"rapor yazılmadı: {h}")
        return CIKIS_YARIM
    except OSError as h:
        kabul._stderr(f"ham dizine ya da rapor dosyasına yazılamadı ({_disk_hatasi(h)}). Alınan yanıtlar ham dizinde: nedeni giderip aynı komutu --devam ile yineleyin.")
        return CIKIS_YARIM
    except KeyboardInterrupt:
        kabul._stderr("koşu yarıda kesildi, rapor yazılmadı. Alınan yanıtlar ham dizinde: aynı komutu --devam ile yineleyin.")
        return CIKIS_YARIM


if __name__ == "__main__":
    sys.exit(main())
