"""say.py testleri: iki protokol sahte kapı ve sahte saatle koşar; ağ yok, bekleme yok.

`SahteKapi`, araçları setin `beklenen`lerine göre yanıtlar. `toplu_sorgu` yanıtının biçimi planın Görev 1 arayüzündendir (`toplu_is`, `dokum`, `kalanlar`); araç henüz yayımda değildir, bu yüzden
sahtenin biçimi arayüz değişirse birlikte değişmelidir.
"""

import copy
import json
import re
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import say  # noqa: E402

JETON = "tok-ZXCV-90ab-QWER"
ADRES = "https://kapi.ornek.test/mcp"
KANUN_NO = {"TBK": "6098", "TMK": "4721", "HMK": "6100", "CMK": "5271", "TCK": "5237", "KVKK": "6698", "İİK": "2004", "TTK": "6102", "SMK": "6769", "TKHK": "6502", "KMK": "634", "İYUK": "2577", "Anayasa": "2709", "İş": "4857", "Bankacılık": "5411", "Siber": "7545"}
SET = say.seti_oku()


def taslak(no: int) -> dict:
    return copy.deepcopy(next(t for t in SET if t["no"] == no))


def aday_sayisi(t: dict) -> int:
    return sum(a["beklenen"] == "aday" for a in t["atiflar"])


UC_ADAYLI = next(t["no"] for t in SET if aday_sayisi(t) == 3)


def yapisal(atif: str) -> dict:
    """Setteki kısa yazımdan kapının döndürdüğü atıf nesnesi (yalnız setteki ve say.py'nin yazdığı biçimler)."""
    e = re.fullmatch(r"(Yargıtay|Danıştay) (.+?) (\d{4}/\d+) E\. (\d{4}/\d+) K\.(?: (\d\d)\.(\d\d)\.(\d{4}) T\.)?", atif)
    if e:
        tarih = {"tarih": f"{e[7]}-{e[6]}-{e[5]}"} if e[5] else {}
        return {"tur": "karar", "mahkeme": e[1], "daire": e[2].replace(" HD", " Hukuk Dairesi").replace(" CD", " Ceza Dairesi"), "esas_no": e[3], "karar_no": e[4], **tarih}
    k = re.fullmatch(r"(\S+).*? m\. (\S+)", atif)
    assert k, atif
    return {"tur": "kanun", "no": KANUN_NO.get(k[1], k[1]), "madde": k[2]}


def hukum(atif: dict, beklenen: str = "tutar", hata: str | None = None) -> dict:
    var, kunye, kod = {"tutar": (True, True, None), "aday": (False, "bilinmiyor", "bulunamadi"), "yakin_kayit": (True, False, "kunye_uyusmaz"), "tarih": (True, False, "kunye_uyusmaz"), "bilinmiyor": ("bilinmiyor", "bilinmiyor", None)}[beklenen]
    if hata:
        var, kunye, kod = "bilinmiyor", "bilinmiyor", hata
    return {"tip": "dogrulama", "atif": atif, "var": var, "kunye_eslesir": kunye, "alinti_eslesir": "bilinmiyor", "yururlukte": "bilinmiyor", "hata_kodu": kod, "resmi_link": None}


def zarf(sonuclar: list, belgeler: list | None = None, **ek) -> dict:
    return {"durum": "sonuc_var" if sonuclar or belgeler else "sonuc_yok", "sonuclar": sonuclar, "belgeler": belgeler or [], "agent_action_hint": "auto_proceed", **ek}


def erisilemedi(sebep: str = "hiz_siniri", **ek) -> dict:
    return {**zarf([], **ek), "durum": "kaynak_erisilemedi", "sebep": sebep}


def mevzuat_kaydi(sira: int) -> dict:
    return {"tip": "mevzuat", "mevzuat_no": "6098", "ad": "A", "tur": "Kanun", "eslesen_maddeler": [{"madde_no": str(300 + sira), "tr_uri": f"tr://kanun/6098/m{300 + sira}", "alinti": "MADDE-METNI", "skor": 1}]}


def karar_kaydi(sira: int) -> dict:
    return {"tip": "karar", "kimlik": f"bedesten:{sira}", "mahkeme": "Yargıtay", "daire": "3. Hukuk Dairesi", "esas_no": f"2020/{sira}", "karar_no": f"2021/{sira}", "karar_tarihi": "2021-03-10"}


class SahteSaat:
    """`time` modülünün yerine geçer: uyku yalnız saati ilerletir."""

    def __init__(self) -> None:
        self.an = 1000.0
        self.uykular: list[float] = []

    def monotonic(self) -> float:
        return self.an

    def sleep(self, sn: float) -> None:
        self.uykular.append(sn)
        self.an += sn


class SahteKapi:
    """Bir taslağı yanıtlayan kapı. `ilk_sinir`: ilk doğrulamada ya da toplu çağrıda kaç atıfın hükmü yetişir (gerisi süreye takılır). `arizalar`: araç adı → sırayla verilecek `kaynak_erisilemedi` sebepleri."""

    cagri_sn = oturum_sn = 0.0

    def __init__(self, t: dict, *, ilk_sinir: int | None = None, hata: str = "butce_asildi", toplu_kalanlar: list[dict] | None = None, bitmez: bool = False, aday_yok: bool = False, arizalar: dict[str, list[str]] | None = None) -> None:
        self.t, self.ilk_sinir, self.hata, self.bitmez, self.aday_yok = t, ilk_sinir, hata, bitmez, aday_yok
        self.toplu_kalanlar = list(toplu_kalanlar or [])
        self.arizalar = {ad: list(sebepler) for ad, sebepler in (arizalar or {}).items()}
        self.cagrilar: list[tuple[str, dict]] = []
        self.anlar: list[float] = []  # her çağrının başladığı an
        self.acilan = self.kapanan = 0
        self.sira = 0

    def baslat(self) -> None:
        self.acilan += 1
        say.time.an += self.oturum_sn

    def kapat(self) -> None:
        self.kapanan += 1
        say.time.an += self.oturum_sn

    def arac_cagir(self, ad: str, girdi: dict):
        self.cagrilar.append((ad, copy.deepcopy(girdi)))
        self.anlar.append(say.time.monotonic())
        say.time.an += self.cagri_sn
        if self.arizalar.get(ad):
            return say.kabul.AracSonucu(False, erisilemedi(self.arizalar[ad].pop(0)))
        return say.kabul.AracSonucu(False, getattr(self, ad)(girdi))

    def adlar(self) -> list[str]:
        return [ad for ad, _ in self.cagrilar]

    def _beklenen(self, atif: dict) -> str:
        return next((a["beklenen"] for a in self.t["atiflar"] if yapisal(a["atif"]) == atif), "tutar")

    # --- tekli araçlar

    def kunye_dogrula(self, girdi: dict) -> dict:
        atiflar = [yapisal(a["atif"]) for a in self.t["atiflar"]] if "metin" in girdi else girdi["atiflar"]
        sinir = 0 if self.bitmez else len(atiflar) if self.ilk_sinir is None or len(self.cagrilar) > 1 else self.ilk_sinir
        return zarf([hukum(a, self._beklenen(a), None if i < sinir else self.hata) for i, a in enumerate(atiflar)])

    def mevzuat_ara(self, girdi: dict) -> dict:
        self.sira += 1
        return zarf([] if self.aday_yok else [mevzuat_kaydi(self.sira)])

    def karar_ara(self, girdi: dict) -> dict:
        self.sira += 1
        return zarf([] if self.aday_yok else [karar_kaydi(self.sira)])

    def mevzuat_getir(self, girdi: dict) -> dict:
        return zarf([], [{"metin": "MADDE-METNI"}])

    def karar_getir(self, girdi: dict) -> dict:
        return zarf([], [{"metin": "KARAR-METNI"}])

    # --- toplu araç

    def toplu_sorgu(self, girdi: dict) -> dict:
        if self.bitmez:
            return erisilemedi(dokum={"satirlar": ["a1: YAPILAMADI (istek payı bitti)."]}, kalanlar=girdi)
        kalan = self.toplu_kalanlar.pop(0) if self.toplu_kalanlar else None
        kalan_adlar = {x["ad"] for liste in (kalan or {}).values() for x in liste}
        sonuclar = []
        for a in girdi.get("atiflar", []):
            if a["ad"] in kalan_adlar:
                continue
            b = next((x["beklenen"] for x in self.t["atiflar"] if x["atif"] == a["atif"]), "tutar")
            aranan = b == "aday" and not any(a.get("konu") in str(x.get("girdi")) for x in (kalan or {}).get("aramalar", []))
            self.sira += aranan
            kayit = (mevzuat_kaydi if yapisal(a["atif"])["tur"] == "kanun" else karar_kaydi)(self.sira)
            sonuclar.append(self._is(a["ad"], "kunye_dogrula", dogrulama=hukum(yapisal(a["atif"]), b), adaylar={"arama": "tam", "soz": "aday", "kayitlar": [kayit], "belge_sirasi": None} if aranan else None))
        for a in girdi.get("aramalar", []):
            self.sira += 1
            sonuclar.append(self._is(a["ad"], a["arac"], kayitlar=[(mevzuat_kaydi if a["arac"] == "mevzuat_ara" else karar_kaydi)(self.sira)]))
        for i, b in enumerate(girdi.get("belgeler", [])):
            sonuclar.append(self._is(b["ad"], "mevzuat_getir" if "tr_uri" in b else "karar_getir", belge_sirasi=i))
        return zarf(sonuclar, [{"metin": "BELGE-METNI"} for _ in girdi.get("belgeler", [])], dokum={"satirlar": ["Sorunsuz."]}, kalanlar=kalan)

    @staticmethod
    def _is(ad: str, arac: str, **ek) -> dict:
        return {"tip": "toplu_is", "ad": ad, "arac": arac, "kosu": "tam", "neden": None, "dogrulama": None, "kayitlar": [], "adaylar": None, "belge_sirasi": None, **ek}


@pytest.fixture(autouse=True)
def saat(monkeypatch: pytest.MonkeyPatch) -> SahteSaat:
    """Hiçbir test beklemez."""
    s = SahteSaat()
    monkeypatch.setattr(say, "time", s)
    return s


def olc(yol: str, kapi: SahteKapi, aralik: "say.Aralik | None" = None) -> dict:
    return say.taslagi_olc(lambda: kapi, yol, kapi.t, aralik or say.Aralik())


def gizli_yok(gorunen: str) -> None:
    for gizli in [JETON, "ornek.test", "METNI", *(x for t in SET for a in t["atiflar"] for x in (a["atif"], a["konu"])), *(t["metin"][:40] for t in SET)]:
        assert gizli not in gorunen


def kos(monkeypatch: pytest.MonkeyPatch, cikti: Path, yol: str, *ek: str, kapi_kur=lambda no: SahteKapi(taslak(no)), ilk: int = 1) -> tuple[int, dict, list[SahteKapi]]:
    """`main`i sahte kapılarla koşar: çıkış kodu, yazılan JSON, kapılar (taslak sırasında)."""
    kapilar: list[SahteKapi] = []

    def kur(url: str, token: str, **_):
        assert (url, token) == (ADRES, JETON)
        kapilar.append(kapi_kur(ilk + len(kapilar)))
        return kapilar[-1]

    monkeypatch.setenv(say.kabul.TOKEN_ORTAMI, JETON)
    monkeypatch.setattr(say.kabul, "MCPIstemci", kur)
    kod = say.main(["--mcp-url", ADRES, "--yol", yol, "--cikti", str(cikti), *ek])
    return kod, json.loads(cikti.read_text(encoding="utf-8")), kapilar


class Kapali(SahteKapi):
    """Her çağrıya HTTP 429 dönen kapı."""

    def arac_cagir(self, ad: str, girdi: dict):
        super().arac_cagir(ad, girdi)
        raise say.kabul.MCPHatasi("HTTP 429")


# --- bugünkü yol ---------------------------------------------------------------------------------------------------------


def test_bugun_yolu_uc_bozukta_sekiz_cagri():
    kapi = SahteKapi(taslak(UC_ADAYLI))
    s = olc("bugun", kapi)
    assert (s["cagri"], s["tur"], s["bitti"], s["neden"], s["uyusmazlik"]) == (8, 4, True, [], [])
    assert kapi.adlar()[0] == "kunye_dogrula" and kapi.adlar()[-1] == "kunye_dogrula"
    assert sorted(kapi.adlar()[1:4]) in (["karar_ara", "mevzuat_ara", "mevzuat_ara"], ["karar_ara", "karar_ara", "mevzuat_ara"])
    assert all(ad in ("mevzuat_getir", "karar_getir") for ad in kapi.adlar()[4:7])
    assert kapi.cagrilar[0][1] == {"metin": kapi.t["metin"]}
    assert len(kapi.cagrilar[-1][1]["atiflar"]) == 3, "seçilen üç aday tek çağrıda doğrulanır"
    assert (kapi.acilan, kapi.kapanan) == (1, 1)


def test_bugun_aramasi_konuyla_ve_atifin_alaniyla_yapilir():
    kapi = SahteKapi(taslak(6))  # 1 madde, 2 ceza dairesi
    olc("bugun", kapi)
    konular = [a["konu"] for a in kapi.t["atiflar"] if a["beklenen"] == "aday"]
    assert kapi.cagrilar[1:4] == [("mevzuat_ara", {"ifade": konular[0]}), ("karar_ara", {"metin": f'"{konular[1]}"', "alan": ["ceza"]}), ("karar_ara", {"metin": f'"{konular[2]}"', "alan": ["ceza"]})]


def test_sure_asan_dogrulama_ek_cagri_sayilir():
    kapi = SahteKapi(taslak(UC_ADAYLI), ilk_sinir=7)
    s = olc("bugun", kapi)
    assert (s["cagri"], s["tur"], s["bitti"], s["uyusmazlik"]) == (9, 5, True, [])
    ikinci = kapi.cagrilar[1]
    assert ikinci == ("kunye_dogrula", {"atiflar": [yapisal(a["atif"]) for a in kapi.t["atiflar"][7:]]}), "yalnız hükmü eksik atıflar yeniden sorulur"


@pytest.mark.parametrize("hata", ["butce_asildi", "kaynak_erisilemedi"])
def test_hukmu_eksik_atif_beklenip_yeniden_sorulur(hata: str):
    kapi = SahteKapi(taslak(UC_ADAYLI), ilk_sinir=7, hata=hata)
    s = olc("bugun", kapi)
    assert (s["cagri"], s["bitti"], s["bekleme_sn"]) == (9, True, say.BEKLEME_SN)
    assert kapi.anlar[1] - kapi.anlar[0] == say.BEKLEME_SN >= 120, "kapının notu süre bitince en az bir, kaynağın engelinde en az iki dakika der"


@pytest.mark.parametrize("sebep", ["hiz_siniri", "zaman_asimi", "tr_isci_cevrimdisi", "http_500", "http_503"])
@pytest.mark.parametrize("arac", ["mevzuat_ara", "mevzuat_getir"])
def test_gecici_arizada_yalniz_o_cagri_yeni_turda_yeniden_sorulur(arac: str, sebep: str):
    kapi = SahteKapi(taslak(1), arizalar={arac: [sebep]})
    s = olc("bugun", kapi)
    assert (s["cagri"], s["tur"], s["bitti"], s["bekleme_sn"]) == (7, 5, True, say.BEKLEME_SN)
    assert kapi.adlar().count(arac) == 2 and kapi.adlar().count(arac.replace("mevzuat", "karar")) == 1


def test_ayni_turda_iki_ariza_bir_bekleme_bir_tur():
    s = olc("bugun", SahteKapi(taslak(1), arizalar={"mevzuat_ara": ["hiz_siniri"], "karar_ara": ["hiz_siniri"]}))
    assert (s["cagri"], s["tur"], s["bitti"], s["bekleme_sn"]) == (8, 5, True, say.BEKLEME_SN)


@pytest.mark.parametrize("sebep", ["ayristirma", "indeks_yok", "kaynak_aktif_degil", "baglanti_kesildi", "http_403", "http_404"])
@pytest.mark.parametrize(("arac", "cagri"), [("mevzuat_ara", 3), ("mevzuat_getir", 5)])
def test_kalici_arizada_yeniden_sorulmaz(arac: str, cagri: int, sebep: str):
    s = olc("bugun", SahteKapi(taslak(1), arizalar={arac: [sebep] * 20}))
    assert (s["cagri"], s["bitti"], s["neden"], s["bekleme_sn"]) == (cagri, False, ["kaynak_erisilemedi"], 0)


def test_ayni_obekte_bir_kalici_ariza_yeter():
    """Geçici arızanın yeniden sorulması kalıcıyı düzeltmez: ajan durur, beklenmez."""
    s = olc("bugun", SahteKapi(taslak(1), arizalar={"mevzuat_ara": ["ayristirma"], "karar_ara": ["hiz_siniri"]}))
    assert (s["cagri"], s["bitti"], s["neden"], s["bekleme_sn"]) == (3, False, ["kaynak_erisilemedi"], 0)


def test_gecici_sebepler_kanaryaninkilerdir():
    """`gateway/src/kanarya.ts` `gecicimi`. Bekçinin reddi zarfta kaynağın 429'uyla aynı addır (`hiz_siniri`); burada ikisi de geçicidir, çünkü beklenen süre devreninkidir (120 sn)."""
    govde = re.search(r"function gecicimi\(.*?\n\}", (say.kabul.DEPO_KOKU / "gateway/src/kanarya.ts").read_text(encoding="utf-8"), re.S)[0]
    adlar = set(re.findall(r'sebep === "(\w+)"', govde))
    assert adlar == {"zaman_asimi", "tr_isci_cevrimdisi"} and "/^http_5[0-9]{2}$/" in govde and "bekciReddi" in govde
    sebepler = re.search(r"SEBEPLER = \[(.*?)\]", (say.kabul.DEPO_KOKU / "gateway/src/tipler.ts").read_text(encoding="utf-8"), re.S)[1]
    bilinen = [*re.findall(r'"(\w+)"', sebepler), "http_403", "http_404", "http_418", "http_500", "http_502", "http_503"]
    assert {b for b in bilinen if say.GECICI_SEBEP.fullmatch(b)} == adlar | {"hiz_siniri", "http_500", "http_502", "http_503"}


def test_aday_bulunamazsa_bitmedi_yazilir():
    s = olc("bugun", SahteKapi(taslak(1), aday_yok=True))
    assert (s["bitti"], s["neden"]) == (False, ["aday_bulunamadi"])
    assert s["cagri"] == 3, "bir doğrulama, iki arama; okunacak ve doğrulanacak aday yok"


# --- toplu yol -----------------------------------------------------------------------------------------------------------


def test_toplu_yolu_kalansiz_iki_cagri():
    kapi = SahteKapi(taslak(UC_ADAYLI))
    s = olc("toplu", kapi)
    assert (s["cagri"], s["tur"], s["bitti"], s["neden"], s["uyusmazlik"]) == (2, 2, True, [], [])
    ilk, ikinci = (g for _, g in kapi.cagrilar)
    assert ilk == {"atiflar": [{"ad": a["ad"], "atif": a["atif"], "konu": a["konu"]} for a in kapi.t["atiflar"]]}, "beklenen kapıya gönderilmez"
    assert [set(b) for b in ikinci["atiflar"]] == [{"ad", "atif"}] * 3
    assert len(ikinci["belgeler"]) == 3
    adlar = [x["ad"] for liste in ikinci.values() for x in liste]
    assert len(set(adlar)) == 6, "ad üç listenin tamamında tekildir"


def test_kalanlar_aynen_gonderilir():
    t = taslak(UC_ADAYLI)
    aday = next(a for a in t["atiflar"] if a["beklenen"] == "aday" and yapisal(a["atif"])["tur"] == "karar")
    kalan = {
        "atiflar": [{k: t["atiflar"][0][k] for k in ("ad", "atif", "konu")}],
        "aramalar": [{"ad": "aday-1", "arac": "karar_ara", "girdi": {"metin": f'"{aday["konu"]}"', "alan": ["hukuk"]}}],
    }
    kapi = SahteKapi(t, toplu_kalanlar=[kalan])
    s = olc("toplu", kapi)
    assert kapi.cagrilar[1] == ("toplu_sorgu", kalan)
    assert (s["cagri"], s["bitti"], s["neden"], s["uyusmazlik"]) == (3, True, [], [])
    assert len(kapi.cagrilar[2][1]["atiflar"]) == 3, "arama olarak kalan aday da atıfına bağlanır"


class Dokumlu(SahteKapi):
    """İlk `kac` toplu çağrıda hiçbir iş yapmadan verilen döküm satırını yazar."""

    satir, kac = "", 99

    def toplu_sorgu(self, girdi: dict) -> dict:
        if len(self.cagrilar) <= self.kac:
            return erisilemedi(dokum={"satirlar": [self.satir]}, kalanlar=girdi)
        return super().toplu_sorgu(girdi)


# Kaynağın yavaşlattığı işin döküm sözleri (`gateway/src/toplu/dokum.ts`).
KAYNAK_SOZLERI = ["hız sınırı; yaklaşık 45 sn sonra", "kaynak yanıt vermiyor; hemen yeniden göndermek işe yaramaz", "kaynak hız sınırı koydu; en az iki dakika sonra", "arşiv yanıt vermiyor; hemen yeniden göndermek işe yaramaz", "kapının hatası; birkaç dakika sonra yeniden gönderin"]


@pytest.mark.parametrize("soz", KAYNAK_SOZLERI)
def test_toplu_kaynak_sozunde_beklenir(soz: str):
    kapi = Dokumlu(taslak(1))
    kapi.satir, kapi.kac = f"a1–a11: YAPILAMADI ({soz}).", 1
    s = olc("toplu", kapi)
    assert (s["cagri"], s["bitti"], s["bekleme_sn"]) == (3, True, say.BEKLEME_SN)
    assert kapi.anlar[1] - kapi.anlar[0] == say.BEKLEME_SN >= 120


@pytest.mark.parametrize("soz", KAYNAK_SOZLERI)
def test_kapali_kaynak_araci_tutmadi_yazdirmaz(soz: str):
    kapi = Dokumlu(taslak(1))
    kapi.satir = f"a1–a11: YAPILAMADI ({soz})."
    s = olc("toplu", kapi)
    assert (s["cagri"], s["neden"], s["bekleme_sn"]) == (6, ["cagri_siniri"], 5 * say.BEKLEME_SN), "altıncı çağrıdan sonra çağrı gelmez, beklenmez"
    ozet = say.ozetle([s], "toplu", "sicak")
    assert (ozet["arizali"], ozet["cagri_en_cok"], ozet["k1"]) == ([1], None, "ÖLÇÜLEMEDİ")


@pytest.mark.parametrize(
    ("cumle", "neden"),
    [
        ("aylık arşiv okuma payı doldu; araçları tek tek kullanın.", "aylik_okuma_payi_doldu"),
        ("bu oturumda başka bir toplu iş sürüyor; bitince aynen gönderin.", "baska_toplu_is_suruyor"),
        ("ileride eklenecek bir neden.", "toplu_is_kosmadi"),
    ],
)
@pytest.mark.parametrize("kalansiz", [False, True])
def test_hic_kosmayan_toplu_is_arizalidir(cumle: str, neden: str, kalansiz: bool, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    """Neden işlerde değil çağrıdadır (`dokum.ts` `OZEL_SOZ`): yinelenmez ve aracın sayısı sayılmaz."""

    class Kosmayan(Dokumlu):
        satir = f"Toplu iş koşmadı: {cumle}"

        def toplu_sorgu(self, girdi: dict) -> dict:
            return {**super().toplu_sorgu(girdi), **({"kalanlar": None} if kalansiz else {})}

    kod, sonuc, kapilar = kos(monkeypatch, tmp_path / "x.json", "toplu", "--onbellek", "sicak", kapi_kur=lambda no: Kosmayan(taslak(no)))
    assert [len(k.cagrilar) for k in kapilar] == [1] * 20
    assert (kod, sonuc["ozet"]["k1"], sonuc["ozet"]["sinir_asan"], sonuc["ozet"]["arizali"]) == (2, "ÖLÇÜLEMEDİ", [], list(range(1, 21)))
    assert all(t["neden"] == [neden] for t in sonuc["taslaklar"])
    assert f"BİTMEDİ: {neden}" in capsys.readouterr().out


def test_hukmu_gelmeyen_atif_bitmis_sayilmaz():
    class Eksik(SahteKapi):
        def toplu_sorgu(self, girdi: dict) -> dict:
            z = super().toplu_sorgu(girdi)
            z["sonuclar"] = [i for i in z["sonuclar"] if i["ad"] != "a2"]
            return z

    s = olc("toplu", Eksik(taslak(1)))
    assert (s["bitti"], s["neden"]) == (False, ["hukum_eksik"])
    assert s["uyusmazlik"] == [{"ad": "a2", "beklenen": "tutar", "gelen": "yanitsiz"}]


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
def test_metni_gelmeyen_aday_okunmus_sayilmaz(yol: str):
    class Metinsiz(SahteKapi):
        def arac_cagir(self, ad: str, girdi: dict):
            y = super().arac_cagir(ad, girdi)
            y.zarf["belgeler"] = []
            for i in y.zarf["sonuclar"]:
                if i["tip"] == "toplu_is":
                    i["belge_sirasi"] = None
            return y

    s = olc(yol, Metinsiz(taslak(1)))
    assert (s["bitti"], s["neden"]) == (False, ["aday_okunamadi"])


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
def test_tutmayan_aday_dogrulanmis_sayilmaz(yol: str):
    class Tutmaz(SahteKapi):
        def arac_cagir(self, ad: str, girdi: dict):
            y = super().arac_cagir(ad, girdi)
            for i in y.zarf["sonuclar"]:
                d = i if i["tip"] == "dogrulama" else i.get("dogrulama")
                if d and d["atif"].get("no", d["atif"].get("karar_no")) in ("6098", "2021/2") and d["atif"].get("madde") in (None, "301"):
                    d["var"], d["hata_kodu"] = False, "bulunamadi"
            return y

    s = olc(yol, Tutmaz(taslak(1)))
    assert (s["bitti"], s["neden"]) == (False, ["aday_dogrulanamadi"])


@pytest.mark.parametrize(("yol", "cagri"), [("bugun", 4), ("toplu", 2)])
def test_aranacak_atifi_iki_yolda_da_kapinin_hukmu_secer(yol: str, cagri: int):
    """`aday` beklenene kapı «yok» demezse toplu araç aday getirmez; bugünkü yol da aramaz ve ikisi de aynı nedenle bitmez."""
    kapi = SahteKapi(taslak(1))
    adaylar = [a for a in kapi.t["atiflar"] if a["beklenen"] == "aday"]
    adaylar[0]["beklenen"] = "bilinmiyor"
    s = say.taslagi_olc(lambda: kapi, yol, taslak(1), say.Aralik())
    assert len(adaylar) == 2
    assert (s["cagri"], s["bitti"], s["neden"]) == (cagri, False, ["aday_hukmu_farkli"])
    assert s["uyusmazlik"] == [{"ad": adaylar[0]["ad"], "beklenen": "aday", "gelen": "bilinmiyor"}]


# --- aralık ve süre ----------------------------------------------------------------------------------------------------------


def test_ayni_kaynaga_cagrilar_aralikli_gider():
    """Elle hesap: her çağrı 2 sn. Karar aracı öncekinin bitişinden 24, mevzuat aracı 6 sn sonra; doğrulama ikisine de gider."""
    kapi = SahteKapi(taslak(6))  # 1 madde, 2 ceza dairesi
    kapi.cagri_sn, kapi.oturum_sn = 2.0, 10.0
    s = olc("bugun", kapi)
    assert kapi.adlar() == ["kunye_dogrula", "mevzuat_ara", "karar_ara", "karar_ara", "mevzuat_getir", "karar_getir", "karar_getir", "kunye_dogrula"]
    assert [an - kapi.anlar[0] for an in kapi.anlar] == [0, 8, 26, 52, 54, 78, 104, 130]
    assert (s["cagri"], s["tur"]) == (8, 4), "bekleme çağrı ya da tur sayılmaz"
    assert (s["sure_sn"], s["aralik_sn"], s["bekleme_sn"]) == (16, 116, 0), "süre yalnız çağrılarınkidir: aralık ve oturum açıp kapama içinde değil"


def test_toplu_cagrilari_aralikli_gider():
    kapi = SahteKapi(taslak(1))
    kapi.cagri_sn = 30.0
    s = olc("toplu", kapi)
    assert kapi.anlar[1] - kapi.anlar[0] == 30 + 24
    assert (s["cagri"], s["sure_sn"], s["aralik_sn"], s["bekleme_sn"]) == (2, 60, 24, 0)


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
@pytest.mark.parametrize("sinif", [SahteKapi, Kapali])
def test_taslaklar_arasinda_kova_dolana_dek_beklenir(yol: str, sinif: type[SahteKapi], monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    def kur(no: int) -> SahteKapi:
        k = sinif(taslak(no))
        k.cagri_sn = 3.0
        return k

    _, sonuc, kapilar = kos(monkeypatch, tmp_path / "x.json", yol, "--taslak", "1-3", kapi_kur=kur)
    for once, sonra in zip(kapilar, kapilar[1:]):
        assert sonra.anlar[0] - (once.anlar[-1] + 3) == say.TASLAK_ARASI_SN >= 110
    if sinif is Kapali:
        assert [t["aralik_sn"] for t in sonuc["taslaklar"]] == [0, 110, 110], "hatalı çağrıdan sonra da beklenir"


# --- sınırlar, uyuşmazlık, hatalar ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(("yol", "sinir"), [("bugun", 15), ("toplu", 6)])
def test_bitmeyen_taslak_atilmaz(yol: str, sinir: int):
    kapi = SahteKapi(taslak(1), bitmez=True)
    s = olc(yol, kapi)
    assert (s["cagri"], s["bitti"], s["neden"]) == (sinir, False, ["cagri_siniri"])
    assert len(kapi.cagrilar) == sinir, "sınırdan sonra çağrı gitmez"
    biten = olc(yol, SahteKapi(taslak(2)))
    ozet = say.ozetle([s, biten], yol, "sicak")
    assert (ozet["taslak"], ozet["biten"]) == (2, 1)
    if yol == "toplu":  # «istek payı bitti»: beklenmedi, kaynak yüzünden değil
        assert (s["bekleme_sn"], ozet["sinir_asan"], ozet["arizali"], ozet["cagri_en_cok"], ozet["k1"]) == (0, [1], [], "> 6", "TUTMADI")
    else:  # bugünkü yol her yeniden soruştan önce bekler
        assert (s["bekleme_sn"] > 0, ozet["sinir_asan"], ozet["arizali"], ozet["cagri_en_cok"], ozet["k1"]) == (True, [], [1], biten["cagri"], "ÖLÇÜLEMEDİ")
    assert (s["uyusmazlik"] is None, ozet["karsilastirilamayan"]) == (True, 1), "yarım taslakta «uyuşmazlık yok» denmez"


def olculen(bitenler: list[int], asan: int = 0, arizali: int = 0, *, sinir: int = 6) -> list[dict]:
    """Ölçülmüş taslaklar: bitenler, sınırı beklemeden aşanlar, arızalılar (sırayla: ilk çağrıda hata, kaynağı bekleyerek sınıra varan)."""
    arizalar = [{"cagri": 1, "neden": ["iletisim_hatasi"], "bekleme_sn": 0}, {"cagri": sinir, "neden": ["cagri_siniri"], "bekleme_sn": 120}]
    hepsi = [
        *({"cagri": c, "neden": [], "bekleme_sn": 0} for c in bitenler),
        *({"cagri": sinir, "neden": ["cagri_siniri"], "bekleme_sn": 0} for _ in range(asan)),
        *(arizalar[i % 2] for i in range(arizali)),
    ]
    return [{"no": n, "bitti": not t["neden"], "uyusmazlik": [], **t} for n, t in enumerate(hepsi, 1)]


@pytest.mark.parametrize(
    ("bitenler", "asan", "arizali", "ortanca", "en_az", "en_cok"),
    [
        ([2, 9, 4], 0, 0, 4, 2, 9),  # tek sayıda; ortalama 5
        ([2, 10, 4, 7], 0, 0, 5.5, 2, 10),  # çift sayıda; ortalama 5,75
        ([2, 9, 4], 0, 4, 4, 2, 9),  # erken ölen ortancayı düşürmez, kaynağı bekleyen en çoğu şişirmez
        ([2, 10, 4, 7], 0, 3, 5.5, 2, 10),
        ([], 0, 2, None, None, None),
        ([2, 15, 4], 1, 0, 9.5, 2, "> 15"),  # aşan, sınırda biten 15'ten de büyüktür
        ([2, 15], 1, 0, 15, 2, "> 15"),
        ([2], 2, 1, "> 15", 2, "> 15"),  # ortanca aşana denk gelir: uydurma sayı yok
        ([3], 1, 0, "> 9", 3, "> 15"),  # iki orta değerden biri aşan: ortalama (3 + 15) / 2'den büyük olduğu bilinir, 15'ten büyük olduğu bilinmez
        ([], 1, 1, "> 15", "> 15", "> 15"),
    ],
)
def test_ortanca_en_az_en_cok(bitenler: list[int], asan: int, arizali: int, ortanca: object, en_az: object, en_cok: object):
    ozet = say.ozetle(olculen(bitenler, asan, arizali, sinir=15), "bugun", "sicak")
    assert (ozet["cagri_ortanca"], ozet["cagri_en_az"], ozet["cagri_en_cok"]) == (ortanca, en_az, en_cok)
    assert (ozet["taslak"], ozet["biten"], len(ozet["sinir_asan"]), len(ozet["arizali"])) == (len(bitenler) + asan + arizali, len(bitenler), asan, arizali)


SICAKTAN = "hüküm sıcak koşudan verilir"
TUTTU = "TUTTU (sıcak koşu)"  # soğuk koşunun da en kötü ≤ 4 vermesi gerekir: tek koşu K1'i bütünüyle tutturamaz


@pytest.mark.parametrize(
    ("bitenler", "asan", "arizali", "sicak", "soguk"),
    [
        ([2] * 20, 0, 0, TUTTU, SICAKTAN),
        ([2] * 19 + [4], 0, 0, TUTTU, SICAKTAN),
        ([2] * 10 + [4] * 10, 0, 0, "TUTMADI", SICAKTAN),  # ortanca 3: yalnız sıcakta ölçüt
        ([2] * 19 + [5], 0, 0, "TUTMADI", "TUTMADI"),  # en kötü 5: sıcakta da soğukta da ölçüt
        ([2] * 9, 11, 0, "TUTMADI", "TUTMADI"),
        ([2] * 19, 1, 0, "TUTMADI", "TUTMADI"),
        ([], 1, 1, "TUTMADI", "TUTMADI"),  # en kötü ölçütü öbür taslaklardan bağımsız düştü
        ([2] * 18, 1, 1, "TUTMADI", "TUTMADI"),
        ([2] * 19, 0, 1, "ÖLÇÜLEMEDİ", "ÖLÇÜLEMEDİ"),
        ([2] * 18, 0, 2, "ÖLÇÜLEMEDİ", "ÖLÇÜLEMEDİ"),  # biri kaynağı bekleyerek sınıra vardı: aracın sayısı değil
        ([2] * 19, 0, 0, "ÖLÇÜLEMEDİ", "ÖLÇÜLEMEDİ"),  # kısmi koşu
        ([], 0, 20, "ÖLÇÜLEMEDİ", "ÖLÇÜLEMEDİ"),
        ([3] * 11, 0, 9, "TUTMADI", "ÖLÇÜLEMEDİ"),  # dokuz arızalı 0 çağrıda bitseydi bile ortanca 3
        ([3] * 10, 0, 10, "ÖLÇÜLEMEDİ", "ÖLÇÜLEMEDİ"),
    ],
)
def test_toplu_yolun_k1_hukmu(bitenler: list[int], asan: int, arizali: int, sicak: str, soguk: str):
    taslaklar = olculen(bitenler, asan, arizali)
    assert [say.ozetle(taslaklar, "toplu", e)["k1"] for e in ("sicak", "soguk", None)] == [sicak, soguk, soguk]


@pytest.mark.parametrize(("bitenler", "asan", "arizali", "k1"), [([8] * 20, 0, 0, "eşik yok"), ([6] * 19, 1, 0, "eşik yok"), ([6] * 19, 0, 1, "ÖLÇÜLEMEDİ"), ([6] * 19, 0, 0, "ÖLÇÜLEMEDİ"), ([6] * 18, 1, 1, "ÖLÇÜLEMEDİ")])
@pytest.mark.parametrize("onbellek", ["sicak", "soguk", None])
def test_bugun_yolunun_k1_esigi_yok(bitenler: list[int], asan: int, arizali: int, k1: str, onbellek: str | None):
    ozet = say.ozetle(olculen(bitenler, asan, arizali, sinir=15), "bugun", onbellek)
    assert (ozet["k1"], ozet["cagri_en_cok"]) == (k1, "> 15" if asan else max(bitenler))


@pytest.mark.parametrize(
    ("bitmeyen", "son", "ortanca", "en_cok"),
    [(range(10, 21), 20, "> 6", "> 6"), (range(20, 21), 20, "2", "> 6"), (range(1, 2), 2, "> 6", "> 6")],
    ids=["11 aşan 9 biten", "1 aşan 19 biten", "1 aşan 1 arızalı"],
)
@pytest.mark.parametrize("onbellek", ["sicak", "soguk"])
def test_siniri_asan_arac_tutmadi_yazar(bitmeyen: range, son: int, ortanca: str, en_cok: str, onbellek: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    def kur(no: int) -> SahteKapi:
        return SahteKapi(taslak(no), bitmez=True) if no in bitmeyen else (Kapali if son == 2 else SahteKapi)(taslak(no))

    kod, sonuc, _ = kos(monkeypatch, tmp_path / "x.json", "toplu", "--taslak", f"1-{son}", "--onbellek", onbellek, kapi_kur=kur)
    cikan = capsys.readouterr().out
    assert (kod, sonuc["ozet"]["k1"], sonuc["ozet"]["sinir_asan"]) == (1, "TUTMADI", list(bitmeyen))
    assert (str(sonuc["ozet"]["cagri_ortanca"]), sonuc["ozet"]["cagri_en_cok"]) == (ortanca, en_cok)
    assert f"ortanca {ortanca}, " in cikan and f"en çok {en_cok} çağrı" in cikan and f"K1: TUTMADI (en çok {en_cok}, ölçüt ≤ 4" in cikan and "ÖLÇÜLEMEDİ" not in cikan


@pytest.mark.parametrize(("onbellek", "kod", "k1"), [("sicak", 0, TUTTU), ("soguk", 2, SICAKTAN), (None, 2, SICAKTAN)])
def test_tam_ve_sorunsuz_toplu_kosuda_hukmu_onbellek_belirler(onbellek: str | None, kod: int, k1: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    gelen, sonuc, _ = kos(monkeypatch, tmp_path / "x.json", "toplu", *(["--onbellek", onbellek] if onbellek else []))
    cikan = capsys.readouterr().out
    assert (gelen, sonuc["ozet"]["k1"], sonuc["ozet"]["cagri_ortanca"]) == (kod, k1, 2)
    assert f"K1: {k1} (" in cikan and "ortanca 2, en az 2, en çok 2 çağrı" in cikan, "sayılar her koşuda yazılır"
    assert ("soğuk koşunun da en kötü ≤ 4 vermesi gerekir" in cikan and "soğuk koşunun da" in sonuc["ozet"]["k1_neden"]) == (onbellek == "sicak")


def test_tutmadi_dusen_her_olcutu_soyler():
    assert say.ozetle(olculen([2] * 10 + [4] * 10), "toplu", "sicak")["k1_neden"] == "ortanca 3, ölçüt ≤ 2"
    assert say.ozetle(olculen([2] * 9, 11), "toplu", "sicak")["k1_neden"] == "en çok > 6, ölçüt ≤ 4; ortanca > 6, ölçüt ≤ 2"


def test_ozet_butun_uyusmazliklari_sayar(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    def kur(no: int) -> SahteKapi:
        k = SahteKapi(taslak(no))
        for a in [a for a in k.t["atiflar"] if a["beklenen"] == "tutar"][: 3 - no]:  # taslak 1'de iki, 2'de bir, 3'te hiç
            a["beklenen"] = "bilinmiyor"
        return k

    _, sonuc, _ = kos(monkeypatch, tmp_path / "x.json", "bugun", "--taslak", "1-3", kapi_kur=kur)
    assert ([len(t["uyusmazlik"]) for t in sonuc["taslaklar"]], sonuc["ozet"]["uyusmazlik"]) == ([2, 1, 0], 3)
    assert "uyuşmazlık 3" in capsys.readouterr().out


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
def test_yirmi_taslagin_yirmisi_429_alirsa_sayi_cikmaz(yol: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    kod, sonuc, kapilar = kos(monkeypatch, tmp_path / "x.json", yol, kapi_kur=lambda no: Kapali(taslak(no)))
    ozet, cikan = sonuc["ozet"], capsys.readouterr()
    assert [len(k.cagrilar) for k in kapilar] == [1] * 20
    assert (kod, ozet["biten"], ozet["k1"], ozet["sinir_asan"], ozet["arizali"]) == (2, 0, "ÖLÇÜLEMEDİ", [], list(range(1, 21)))
    assert (ozet["cagri_ortanca"], ozet["cagri_en_az"], ozet["cagri_en_cok"]) == (None, None, None)
    assert "biten 0 / 20" in cikan.out and "K1: ÖLÇÜLEMEDİ" in cikan.out and "ortanca 1" not in cikan.out
    assert "HTTP 429" in cikan.err
    gizli_yok("".join(cikan))


def test_yarisi_hatali_kosuda_ortanca_bitenlerindir(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    kod, sonuc, _ = kos(monkeypatch, tmp_path / "x.json", "bugun", kapi_kur=lambda no: (Kapali if no > 9 else SahteKapi)(taslak(no)))
    cagrilar = sorted(2 + 2 * aday_sayisi(t) for t in SET[:9])
    assert (kod, sonuc["ozet"]["biten"], sonuc["ozet"]["cagri_ortanca"], sonuc["ozet"]["cagri_en_cok"]) == (2, 9, cagrilar[4], cagrilar[-1])
    assert sonuc["ozet"]["arizali"] == list(range(10, 21))
    assert "biten 9 / 20" in capsys.readouterr().out


def test_kismi_kosu_bitse_de_k1_olculmus_sayilmaz(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    kod, sonuc, _ = kos(monkeypatch, tmp_path / "x.json", "bugun", "--taslak", "1-10")
    assert (kod, sonuc["ozet"]["biten"], sonuc["ozet"]["arizali"], sonuc["ozet"]["k1"]) == (2, 10, [], "ÖLÇÜLEMEDİ")
    cikan = capsys.readouterr().out
    assert "biten 10 / 20" in cikan and "K1: ÖLÇÜLEMEDİ" in cikan


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
def test_beklenenden_ayrilan_hukum_yazilir(yol: str):
    kapi = SahteKapi(taslak(1))
    beklenenler = {a["ad"]: a["beklenen"] for a in kapi.t["atiflar"]}
    kapi.t = copy.deepcopy(kapi.t)
    olculen = taslak(1)
    next(a for a in kapi.t["atiflar"] if a["ad"] == "a2")["beklenen"] = "bilinmiyor"  # kapı a2'ye beklenmeyen hüküm verir
    s = say.taslagi_olc(lambda: kapi, yol, olculen, say.Aralik())
    assert beklenenler["a2"] == "tutar"
    assert (s["bitti"], s["uyusmazlik"]) == (True, [{"ad": "a2", "beklenen": "tutar", "gelen": "bilinmiyor"}]), "hüküm geldiyse iş biter; uyuşmazlık set ya da araç hatasıdır, ayrıca yazılır"


def test_kaymis_yanit_sirasi_yakalanir():
    class Kayik(SahteKapi):
        def kunye_dogrula(self, girdi: dict) -> dict:
            z = super().kunye_dogrula(girdi)
            z["sonuclar"][1:3] = reversed(z["sonuclar"][1:3])
            return z

    s = olc("bugun", Kayik(taslak(1)))
    assert (s["cagri"], s["bitti"], s["neden"]) == (1, False, ["yanit_eslesmedi"])


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
@pytest.mark.parametrize(("alan", "deger"), [("no", "9999"), ("madde", "9999")])
def test_baska_kanunun_ya_da_maddenin_hukmu_sayilmaz(yol: str, alan: str, deger: str):
    """Kapı TMK m. 2 yerine başka kanunun m. 2'sini (ya da TMK'nın başka maddesini) doğrularsa hüküm o atıfın değildir."""

    class Yanlis(SahteKapi):
        def arac_cagir(self, ad: str, girdi: dict):
            y = super().arac_cagir(ad, girdi)
            d = next(d for i in y.zarf["sonuclar"] if (d := i.get("dogrulama", i))["atif"]["tur"] == "kanun")
            d["atif"] = {**d["atif"], alan: deger}
            return y

    s = olc(yol, Yanlis(taslak(1)))
    assert (s["cagri"], s["bitti"], s["neden"]) == (1, False, ["yanit_eslesmedi"])


def test_harfi_dusurulen_aday_maddesi_dogrulanmis_sayilmaz():
    """`m. 150/I` yazımını kapı 150. madde diye okursa yanıt başka maddenindir."""

    class HarfDusuren(SahteKapi):
        def toplu_sorgu(self, girdi: dict) -> dict:
            z = super().toplu_sorgu(girdi)
            for i in z["sonuclar"]:
                for k in (i["adaylar"] or {}).get("kayitlar") or []:
                    if k["tip"] == "mevzuat":
                        k["eslesen_maddeler"][0]["madde_no"] = "150_ı"
                if i["dogrulama"] and i["dogrulama"]["atif"].get("madde") == "150/I":
                    i["dogrulama"]["atif"]["madde"] = "150"
            return z

    kapi = HarfDusuren(taslak(1))
    s = olc("toplu", kapi)
    assert any(a["atif"].endswith("m. 150/I") for a in kapi.cagrilar[1][1]["atiflar"])
    assert (s["bitti"], s["neden"]) == (False, ["yanit_eslesmedi"])


def test_setteki_her_yazim_yalniz_kendi_atifiyla_eslesir():
    for a in (a for t in SET for a in t["atiflar"]):
        okunan = yapisal(a["atif"])
        assert say._ayni_atif(okunan, a["atif"]), a["atif"]
        for alan in ("no", "madde") if okunan["tur"] == "kanun" else ("esas_no", "karar_no"):
            assert not say._ayni_atif({**okunan, alan: "1999/1"}, a["atif"]), (a["atif"], alan)
    assert not say._ayni_atif({"tur": "kanun", "no": "6098", "madde": "3"}, "6098 sayılı Kanun geçici m. 3")
    assert say._ayni_atif({"tur": "kanun", "no": "6098", "madde": "ek geçici 3"}, "6098 sayılı Kanun ek geçici m. 3")


@pytest.mark.parametrize(("bozuk", "neden"), [("hata", "arac_hatasi"), ("iletisim", "iletisim_hatasi")])
def test_hata_o_taslagi_bitirir_ve_yazilir(bozuk: str, neden: str):
    class Bozuk(SahteKapi):
        def arac_cagir(self, ad: str, girdi: dict):
            if bozuk == "iletisim":
                raise say.kabul.MCPHatasi("zaman aşımı")
            return say.kabul.AracSonucu(True, None)

    kapi = Bozuk(taslak(1))
    s = olc("bugun", kapi)
    assert (s["cagri"], s["bitti"], s["neden"], kapi.kapanan) == (1, False, [neden], 1)


# --- atıf yazımı ---------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("madde_no", "madde", "yazim"),
    [("344", "344", "6098 sayılı Kanun m. 344"), ("5_a", "5/A", "6098 sayılı Kanun m. 5/A"), ("150_ı", "150/I", "6098 sayılı Kanun m. 150/I"), ("8_i", "8/İ", "6098 sayılı Kanun m. 8/İ"), ("gecici_3", "geçici 3", "6098 sayılı Kanun geçici m. 3"), ("mukerrer_20_b", "mükerrer 20/B", "6098 sayılı Kanun mükerrer m. 20/B")],
)
def test_madde_adayi_atifa_cevrilir(madde_no: str, madde: str, yazim: str):
    kayit = {"tip": "mevzuat", "mevzuat_no": "6098", "eslesen_maddeler": [{"madde_no": madde_no, "tr_uri": "tr://kanun/6098/mX"}]}
    a = say.ilk_aday([kayit], "konu")
    assert a == say.Aday({"tur": "kanun", "no": "6098", "madde": madde}, yazim, {"tr_uri": "tr://kanun/6098/mX"})


def test_adresi_ya_da_numarasi_olmayan_kayit_aday_olmaz():
    kayitlar = [
        {"tip": "mevzuat", "mevzuat_no": "1", "eslesen_maddeler": None},
        {"tip": "mevzuat", "mevzuat_no": "2", "eslesen_maddeler": [{"madde_no": "5", "tr_uri": None}, {"madde_no": "6", "tr_uri": "tr://yonetmelik/2/m6"}]},
        {**karar_kaydi(1), "karar_no": None},
        karar_kaydi(2),
    ]
    a = say.ilk_aday(kayitlar, "kira")
    assert a is not None and a.atif["esas_no"] == "2020/2"
    assert a.yazim == "Yargıtay 3. Hukuk Dairesi 2020/2 E. 2021/2 K. 10.03.2021 T."
    assert a.belge == {"kimlik": "bedesten:2", "sorgu": "kira"}
    assert say.ilk_aday(kayitlar[:3], "kira") is None


def test_ilk_aday_ilk_kayittir():
    assert say.ilk_aday([karar_kaydi(1), karar_kaydi(2)], "kira").belge["kimlik"] == "bedesten:1"
    iki = mevzuat_kaydi(1)
    iki["eslesen_maddeler"] += mevzuat_kaydi(2)["eslesen_maddeler"]
    assert say.ilk_aday([iki, karar_kaydi(1)], "kira").atif["madde"] == "301"


# --- komut satırı ve çıktı -------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(("yazim", "beklenen"), [("1-20", list(range(1, 21))), ("11-13", [11, 12, 13]), ("7", [7])])
def test_taslak_araligi(yazim: str, beklenen: list[int]):
    assert say.taslak_araligi(yazim) == beklenen


@pytest.mark.parametrize("yazim", ["0-3", "5-2", "1-21", "x", "", "1-2-3"])
def test_bozuk_taslak_araligi_reddedilir(yazim: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    monkeypatch.setenv(say.kabul.TOKEN_ORTAMI, JETON)
    with pytest.raises(SystemExit) as h:
        say.main(["--mcp-url", ADRES, "--yol", "bugun", "--taslak", yazim, "--cikti", str(tmp_path / "x.json")])
    assert h.value.code == say.kabul.CIKIS_KULLANIM


def test_anahtar_yalniz_ortamdan(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    girdi = ["--mcp-url", ADRES, "--yol", "bugun", "--cikti", str(tmp_path / "x.json")]
    monkeypatch.delenv(say.kabul.TOKEN_ORTAMI, raising=False)
    assert say.main(girdi) == say.kabul.CIKIS_KULLANIM
    monkeypatch.setenv(say.kabul.TOKEN_ORTAMI, "baska")
    with pytest.raises(SystemExit) as h:
        say.main([*girdi, "--token", JETON])
    assert h.value.code == say.kabul.CIKIS_KULLANIM
    assert JETON not in "".join(capsys.readouterr())
    assert not (tmp_path / "x.json").exists()


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
def test_ciktida_metin_ve_anahtar_yok(yol: str, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    cikti = tmp_path / "alt" / "olcum.json"
    kod, sonuc, kapilar = kos(monkeypatch, cikti, yol, "--onbellek", "sicak")
    assert kod == 0
    assert [t["no"] for t in sonuc["taslaklar"]] == list(range(1, 21))
    assert (sonuc["yol"], sonuc["onbellek"], sonuc["ozet"]["biten"], sonuc["ozet"]["uyusmazlik"], sonuc["ozet"]["k1"]) == (yol, "sicak", 20, 0, "eşik yok" if yol == "bugun" else TUTTU)
    assert (sonuc["ozet"]["cagri_ortanca"], sonuc["ozet"]["cagri_en_az"], sonuc["ozet"]["cagri_en_cok"]) == ((6, 4, 8) if yol == "bugun" else (2, 2, 2)), "setin beklenen sayısı: sorunsuz koşuda ortanca 6 → 2"
    assert len(kapilar) == 20, "her taslak kendi oturumunda ölçülür"
    cikan = capsys.readouterr()
    assert "biten 20 / 20" in cikan.out and "son doğrulama dâhil" in cikan.out and "ÖLÇÜLEMEDİ" not in cikan.out
    gizli_yok(cikti.read_text(encoding="utf-8") + "".join(cikan))


def test_onbellek_soylenmezse_ciktida_bos_durur(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    _, sonuc, _ = kos(monkeypatch, tmp_path / "x.json", "toplu", "--taslak", "7", ilk=7)
    assert sonuc["onbellek"] is None
    assert "önbellek: belirtilmedi" in capsys.readouterr().out


def test_var_olan_cikti_ezilmez(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]):
    cikti = tmp_path / "olcum.json"
    cikti.write_text("önceki ölçüm", encoding="utf-8")
    monkeypatch.setenv(say.kabul.TOKEN_ORTAMI, JETON)
    monkeypatch.setattr(say.kabul, "MCPIstemci", lambda *_a, **_k: pytest.fail("çağrı atılmamalı"))
    assert say.main(["--mcp-url", ADRES, "--yol", "bugun", "--cikti", str(cikti)]) == say.kabul.CIKIS_KULLANIM
    assert cikti.read_text(encoding="utf-8") == "önceki ölçüm"
    assert "zaten var" in capsys.readouterr().err


# --- kuru koşu -----------------------------------------------------------------------------------------------------------


def test_tahmin_elle_hesapla_ayni():
    assert say.tahmin("bugun", [taslak(6)], 2) == 132  # aralık testindeki koşu
    assert say.tahmin("toplu", [taslak(1), taslak(2)], 0) == 24 + 110 + 24
    assert say.tahmin("toplu", [taslak(1), taslak(2)], 50) == 24 + 110 + 24 + 4 * 50


@pytest.mark.parametrize("cagri_sn", [0.0, 50.0])
@pytest.mark.parametrize("yol", ["bugun", "toplu"])
def test_tahmin_sorunsuz_kosunun_suresidir(yol: str, cagri_sn: float, saat: SahteSaat, monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    def kur(no: int) -> SahteKapi:
        k = SahteKapi(taslak(no))
        k.cagri_sn = cagri_sn
        return k

    basla = saat.an
    _, _, kapilar = kos(monkeypatch, tmp_path / "x.json", yol, kapi_kur=kur)
    assert saat.an - basla == say.tahmin(yol, SET, cagri_sn)
    assert [k.adlar() for k in kapilar] == [say.sorunsuz_cagrilar(yol, t) for t in SET]


@pytest.mark.parametrize("yol", ["bugun", "toplu"])
def test_kuru_kosu_anahtarsiz_ve_cagrisiz_sure_yazar(yol: str, saat: SahteSaat, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]):
    monkeypatch.delenv(say.kabul.TOKEN_ORTAMI, raising=False)
    monkeypatch.setattr(say.kabul, "MCPIstemci", lambda *_a, **_k: pytest.fail("çağrı atılmamalı"))
    assert say.main(["--kuru", "--yol", yol]) == 0
    cikan = capsys.readouterr().out
    en_az, en_cok = (-(-say.tahmin(yol, SET, sn) // 60) for sn in (0, 50))
    assert "20 taslak" in cikan and f"en az {en_az:.0f}, en çok {en_cok:.0f} dakika" in cikan
    assert saat.uykular == [], "kuru koşu beklemez"


def test_kuru_degilse_adres_ve_cikti_zorunlu(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    monkeypatch.setenv(say.kabul.TOKEN_ORTAMI, JETON)
    for eksik in (["--cikti", str(tmp_path / "x.json")], ["--mcp-url", ADRES]):
        with pytest.raises(SystemExit) as h:
            say.main(["--yol", "bugun", *eksik])
        assert h.value.code == say.kabul.CIKIS_KULLANIM


def test_yarida_kesilen_kosu_olculeni_yazmis_olur(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    sayac = iter(range(1, 21))

    def kur(*_a, **_k):
        no = next(sayac)
        if no == 3:
            raise KeyboardInterrupt
        return SahteKapi(taslak(no))

    monkeypatch.setenv(say.kabul.TOKEN_ORTAMI, JETON)
    monkeypatch.setattr(say.kabul, "MCPIstemci", kur)
    cikti = tmp_path / "olcum.json"
    with pytest.raises(KeyboardInterrupt):
        say.main(["--mcp-url", ADRES, "--yol", "bugun", "--cikti", str(cikti)])
    assert [t["no"] for t in json.loads(cikti.read_text(encoding="utf-8"))["taslaklar"]] == [1, 2]
