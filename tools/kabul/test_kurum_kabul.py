"""kurum_kabul.py testleri (Tur 13, Görev 10 hazırlığı). Hiçbir gerçek sunucuya gitmez: `test_kabul.py`nin 127.0.0.1'deki sahte MCP sunucusu, üç kurulun yanıtlarıyla.

Saat sahtedir: betiğin beklemeleri saati ilerletir, test beklemez. Bültenlerdeki bütün kişi ve şirket adları uydurmadır.
"""

import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kabul  # noqa: E402
import kurum_kabul as kk  # noqa: E402
from test_kabul import FakeMCP, hata_zarfi, kurum_kunyesi, kvkk_kunyesi, tamam, veri_kunyesi, zarf  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
KAPI_KAYNAGI = REPO / "gateway" / "src"
GIZLILIK_NOTU, GIZLILIK_UYARISI = kk.sabit_uyari(REPO)

SIRKET = "Örnekil Gıda Sanayi ve Ticaret A.Ş."
KISI = "Zirtapoz Uydurmaoğlu"  # uydurma ad
SPK_METNI = f"## C.1 · Yaptırımlar: idari para cezası\n[…] hakkında 1.250.000.000 TL idari para cezası uygulanmıştır.\n\n## E.1 · Diğer\n{KISI} başvurusu olumlu karşılanmıştır."
SPK_NOTU = "spk: bülten metninde […] gizlenen sözdür"

URETICI = Path(__file__).resolve().parent / "kurum_zarflari_uret.mjs"
KURUM_ZARFLARI = json.loads((Path(__file__).resolve().parent / "kurum_zarflari.json").read_text(encoding="utf-8"))


def gercek(ad: str, no: int = 374) -> dict:
    """Kapının GERÇEK yanıtı (`kurum_zarflari_uret.mjs`); 374 sayılı bülten için üretilmiştir, `no` onun yerine geçer."""
    return json.loads(json.dumps(KURUM_ZARFLARI[ad], ensure_ascii=False).replace("374", str(no)))


def kapsam_notu(z: dict) -> str:
    return next(n for n in z["sorgu_yorumu"]["notlar"] if n.startswith("reklam: ") and "resim olabilir" in n)


def karar(no: int, taraf: str = SIRKET, konu: str = "gıda takviyesi tanıtımı", govde: str = "Tespitler: Tanıtımda sağlık beyanı var.\nDeğerlendirme: Aykırıdır.") -> str:
    return f"## 2026/{no} · {taraf} · {konu}\n{govde}"


def kurumlari(girdi: dict) -> list[str]:
    """Çağrının sorduğu kurumlar; toplu işte belgelerin kimliğinden."""
    tek = girdi.get("kurum") or girdi.get("kaynak")  # resmî veri aracında alanın adı `kaynak`tır
    return [tek] if tek else [b["kimlik"].split(":")[0] for b in girdi["belgeler"]]


class Saat:
    def __init__(self) -> None:
        self.an = 1000.0
        self.beklemeler: list[float] = []

    def __call__(self) -> float:
        return self.an

    def uyu(self, sn: float) -> None:
        self.beklemeler.append(sn)
        self.an += sn


class SahteKapi(FakeMCP):
    """Üç kurulu ve KVKK'yı yanıtlayan kapı. `ozel` verilirse önce o sorulur; `None` dönerse olağan yanıt gelir."""

    spk_hali = {"metin": "tam"}  # `spk_metni` fikstürü değiştirir

    def __init__(self, saat: Saat) -> None:
        super().__init__()
        self.saat = saat
        self.ozel = None
        self.anlar: list[tuple[str, float]] = []  # (kurum, çağrının geldiği an)
        self.numaralar = [n for n in range(374, 149, -1)]
        self.metinler: dict[int, list[str]] = {}
        self.sayfa_karakter = 100_000
        self.tarama_sn = 20.0
        self.sitede = {"çimento": 35, "akaryakıt": 120}  # sorgu → karar metinlerinde bulunan karar sayısı (çok sözcükte tam ifadenin); yoksa 12
        self.tirnaksiz = 3379  # tam ifadesi olmayan konuya tırnaksız gelen karar sayısı
        self.spk_2025 = [n for n in range(70, 0, -1) if n not in (12, 40)]
        self.saklanan: set[int] = set()  # metni kapının önbelleğinde duran bültenler
        self.saklanmayan: set[int] = set()  # önbelleğe hiç yazılmayanlar
        self.resimli: set[int] = set()  # bir sayfası resim olabilen bültenler: yanıtları kapının gerçek yanıtıdır

    # --- yanıtlar

    def zarf_uret(self, ad: str, girdi: dict) -> dict:
        kurumlar = kurumlari(girdi)
        self.anlar += [(k, self.saat()) for k in kurumlar]
        z = self.ozel(ad, girdi) if self.ozel else None
        if z is None:
            z = self.toplu(girdi) if ad == "toplu_sorgu" else self.veri(girdi) if ad == "resmi_veri" else getattr(self, f"_{kurumlar[0]}_{'ara' if ad.endswith('_ara') else 'getir'}")(girdi)
        if "reklam" in kurumlar and not z.pop("uyarisiz", False) and GIZLILIK_UYARISI not in z["uyari"]:
            z["uyari"] = [*z["uyari"], GIZLILIK_UYARISI]
            z["sorgu_yorumu"]["notlar"].append(GIZLILIK_NOTU)
        if "spk" in kurumlar and self.spk_acik and not z.pop("uyarisiz", False):
            z["uyari"] = list(dict.fromkeys([*z["uyari"], GIZLILIK_UYARISI]))
            z["sorgu_yorumu"]["notlar"].append(SPK_NOTU)
        return z

    @property
    def spk_acik(self) -> bool:
        return self.spk_hali["metin"] != "yok"

    def toplu(self, g: dict, kalan: tuple[str, ...] = ()) -> dict:
        """Metni verilmeyen belgenin künyesi satırındadır; metni verilen SPK bülteninin satırı boştur, künyesi belgenin içindedir (toplu/yurut.ts: `belgeSonu`). `kalan`daki işler yapılamamış sayılır, satırları yoktur."""
        satirlar, belgeler = [], []
        for b in g["belgeler"]:
            kurum, no = b["kimlik"].split(":")
            kunye = self.bulten(int(no)) if kurum == "reklam" else self.spk(*map(int, no.split("-")))
            if b["ad"] not in kalan:
                metinli = kurum == "spk" and self.spk_acik
                satirlar.append({"tip": "toplu_is", "ad": b["ad"], "arac": "karar_getir", "kosu": "tam", "neden": None, "kayitlar": [] if metinli else [kunye], "belge_sirasi": len(belgeler) if metinli else None})
                belgeler += self.belge(kunye, "1. C.1 · Yaptırımlar: idari para cezası\n\n2. E.1 · Diğer")["belgeler"] if metinli else []
        z = zarf(sonuclar=satirlar, durumlar=[tamam(k, None) for k in kurumlari(g)])
        z["belgeler"] = belgeler
        if not satirlar:
            z |= {"durum": "kaynak_erisilemedi", "sebep": "baglanti_kesildi"}  # kapı sebebi işin nedeninden türetir (toplu/yanit.ts: NEDEN_SEBEBI)
        z["dokum"] = {"istenen": len(g["belgeler"]), "tam": len(satirlar), "yarim": 0, "yapilamayan": len(kalan), "gecersiz": 0, "satirlar": []}
        z["kalanlar"] = {"belgeler": [b for b in g["belgeler"] if b["ad"] in kalan]} if kalan else None
        return z

    def veri(self, g: dict) -> dict:
        """Resmî veri: kimliksiz çağrı liste, kimlikli çağrı belge ya da (metni verilmeyen kaynakta) yalnız künyedir."""
        kaynak = g["kaynak"]
        kunye = {**veri_kunyesi(kaynak, None), "kimlik": g.get("kimlik", f"{kaynak}:1980-1-80-okk-tr"), "metin_durumu": "verilmiyor" if kaynak == kk.VERI_METINSIZ else "acilabilir"}
        if "kimlik" in g and kunye["metin_durumu"] == "acilabilir":
            z = self.belge(kunye, "Madde 1 Sentetik antlaşma metni.", None)
        else:
            z = zarf(sonuclar=[kunye], durumlar=[tamam(kaynak, 1)])
            z["toplam"] = 1 if "kimlik" in g else 100  # listenin yalnız ilk sayfası verilir
            z["sorgu_yorumu"]["notlar"] += ["metni verilmiyor; resmî bağlantıdan açın"] if "kimlik" in g else []
        z["sorgu_yorumu"]["notlar"].insert(0, "Hukuki dayanak değildir, bilgi için kopyadır.")
        return z

    def _kvkk_ara(self, _g: dict) -> dict:
        return zarf(sonuclar=[kvkk_kunyesi("https://www.kvkk.gov.tr/Icerik/7525/Karar-Ozeti")], durumlar=[tamam("kvkk", 1)])

    @staticmethod
    def rekabet_karari(no: str, baslik: str = "Birleşme ve Devralma") -> dict:
        yil, toplanti, karar_ = re.fullmatch(r"(\d\d)-(\d+)/(.+)", no).groups()
        karar_ = "-".join(str(int(p)) for p in karar_.split("-"))
        link = f"https://www.rekabet.gov.tr/Karar?kararId={yil}-{int(toplanti)}-{karar_}"  # karar, numarasının yazımından bağımsızdır
        return {**kurum_kunyesi("rekabet", link), "kimlik": f"rekabet:{no.replace('/', '-')}", "karar_no": no, "daire": baslik}

    def _rekabet_ara(self, g: dict) -> dict:
        sorgu, sayfa = g.get("sorgu", ""), g.get("sayfa", 1)
        if sorgu == "":
            z = zarf(sonuclar=[self.rekabet_karari(f"26-{sayfa % 90:02d}/{n}-{n}") for n in range(1, 11)], durumlar=[tamam("rekabet", 10_585)])
            z["toplam"] = 10_585
            return z
        if re.fullmatch(r"\d\d-\d+/\d+-\d+", sorgu):
            return zarf(sonuclar=[self.rekabet_karari(sorgu)], durumlar=[tamam("rekabet", 1)])
        toplam = 0 if sorgu == kk.SONUCSUZ_SORGU else self.sitede.get(sorgu, 12)
        if (sayfa - 1) * 10 >= toplam > 0:
            z = hata_zarfi("http_400", "rekabet")
            z["sorgu_yorumu"]["notlar"] += [
                "ayrinti.rekabet: sayfa_toplamin_otesinde",
                f"rekabet: «{sorgu}» için metin aramasının {sayfa}. sayfası yok ({toplam} karar, {math.ceil(toplam / 10)} sayfa); sonuçlar önceki sayfalardadır. Başlıklarda aranmadı",
            ]
            return z
        if toplam == 0 and " " in sorgu:
            z = self.bulunan(
                sorgu,
                self.tirnaksiz,
                f"rekabet: «{sorgu}» tam ifade olarak bulunamadı; tırnaksız arandı: sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir",
                f"rekabet: «{sorgu}» için kararlar sitenin metin aramasından geldi; konunun kararda geçtiği doğrulanmadı",
            )
            z["uyari"] = ["sorgu_genisletildi"]
            return z
        if toplam == 0:
            z = zarf("sonuc_yok", durumlar=[tamam("rekabet", 0)])
            z["uyari"] = ["sorgu_dar_olabilir"]
            z["sorgu_yorumu"]["notlar"].append(f"rekabet: «{sorgu}» karar metinlerinde bulunmadı, başlıklarda da bulunmadı; bu, böyle bir karar olmadığını göstermez")
            return z
        return self.bulunan(sorgu, toplam, f"rekabet: «{sorgu}» karar metinlerinde bulundu" + (" (tam ifade olarak arandı)" if " " in sorgu else ""))

    def bulunan(self, sorgu: str, toplam: int, *notlar: str) -> dict:
        z = zarf(sonuclar=[self.rekabet_karari(f"25-{n:02d}/{len(sorgu)}-{n}") for n in range(1, 3)], durumlar=[tamam("rekabet", toplam)])
        z["toplam"] = toplam
        z["sorgu_yorumu"]["notlar"] += notlar
        return z

    def _rekabet_getir(self, g: dict) -> dict:
        no = g["karar_id"]
        if no == kk.OLMAYAN_REKABET:
            z = hata_zarfi("http_404", "rekabet")
            z["sorgu_yorumu"]["notlar"].append(f"rekabet:{no.replace('/', '-')}: listede yok")
            return z
        return self.belge(self.rekabet_karari(no), f"Karar Sayısı : {no}\nKurul, {g.get('sorgu', 'başvuru')} hakkında karar vermiştir.")

    @staticmethod
    def belge(kunye: dict, metin: str, imlec: str | None = None) -> dict:
        z = zarf(durumlar=[tamam(kunye["kaynak"], 1)])
        z["belgeler"] = [{"kunye": kunye, "mime": "application/pdf", "metin": metin, "token_tahmini": 1, "devam_imleci": imlec, "rol": "ana"}]
        return z

    @staticmethod
    def bulten(n: int) -> dict:
        uzanti = "pdf" if n >= 337 else "docx" if n >= 227 else "doc"
        return {
            **kurum_kunyesi("reklam", f"https://ticaret.gov.tr/data/sentetik/{n}.{uzanti}"), "kimlik": f"reklam:{n}", "sayi": str(n),
            "baslik": f"{n} sayılı bülten", "metin_durumu": "okunamadi" if uzanti == "doc" else "acilabilir",
        }

    def _reklam_ara(self, g: dict) -> dict:
        if "sorgu" in g:
            self.saat.an += self.tarama_sn
            bas = (g.get("sayfa", 1) - 1) * 3
            dilim = self.numaralar[bas : bas + 3]
            okunan, resimli = [n for n in dilim if n not in self.resimli], [n for n in dilim if n in self.resimli]
            if not okunan:
                return json.loads(json.dumps(KURUM_ZARFLARI["arama_ucu_resimli"], ensure_ascii=False).replace("374, 373, 372", ", ".join(map(str, resimli))))
            eslesen = [n for n in okunan if any(all(s in k.lower() for s in g["sorgu"].lower().split()) for k in self.kararlari(n))]
            z = zarf("sonuc_var" if eslesen else "sonuc_yok", sonuclar=[{**self.bulten(n), "eslesen_bolumler": ["2026/1"]} for n in eslesen], durumlar=[tamam("reklam", len(eslesen))])
            z["uyari"] = ["sorgu_dar_olabilir"]
            z["sorgu_yorumu"]["notlar"].append(f"reklam: konu yalnız şu bültenlerin metninde arandı: {', '.join(map(str, okunan))}. Daha eskileri için sayfa: {g.get('sayfa', 1) + 1}.")
            if resimli:
                kuyruk = kapsam_notu(KURUM_ZARFLARI["arama_biri_resimli"]).split(". ", 1)[1].replace("374", ", ".join(map(str, resimli)))
                z["sorgu_yorumu"]["notlar"][-1] = f"reklam: konu yalnız şu bültenlerin metninde arandı: {', '.join(map(str, okunan))}. {kuyruk}"
                z["uyari"].append(kk.GOVDE_RESIM)
            if bilinen := [n for n in dilim if n in self.saklanan]:
                z["sorgu_yorumu"]["notlar"].append(f"reklam: {', '.join(map(str, bilinen))} önbellekten, 25.12.2026 03:10 tarihinde alındı")
            self.saklanan |= set(dilim) - self.saklanmayan
            return z
        boyut, sayfa = g.get("sayfa_boyutu", 10), g.get("sayfa", 1)
        satirlar = [self.bulten(n) if n not in self.numaralar[:i] else {**self.bulten(n), "resmi_link": f"https://ticaret.gov.tr/data/ikinci/{n}.pdf"} for i, n in enumerate(self.numaralar)]
        z = zarf(sonuclar=satirlar[(sayfa - 1) * boyut : sayfa * boyut], durumlar=[tamam("reklam", len(self.numaralar))])
        z["toplam"] = len(self.numaralar)
        return z

    def kararlari(self, n: int) -> list[str]:
        return self.metinler.get(n) or [karar(n * 10 + i) for i in (1, 2, 3)]

    def _reklam_getir(self, g: dict) -> dict:
        n = int(g["karar_id"])
        if n == kk.OLMAYAN_REKLAM:
            z = hata_zarfi("http_404", "reklam")
            z["sorgu_yorumu"]["notlar"].append(f"reklam:{n}: listede yok")
            return z
        if n in self.resimli:
            return gercek("bulten_resimli", n)
        kararlar = self.kararlari(n)
        if g.get("depth") != "full":
            basliklar = [k.split("\n")[0].removeprefix("## ") for k in kararlar]
            z = self.belge(self.bulten(n), "\n\n".join(f"{i}. {b}" for i, b in enumerate(basliklar, 1)))
        else:
            metin = "\n\n".join(kararlar)
            bas = int(g.get("devam_imleci", "0"))
            bit = bas + self.sayfa_karakter
            z = self.belge(self.bulten(n), metin[bas:bit], str(bit) if bit < len(metin) else None)
        if n in self.saklanan:
            z["sorgu_yorumu"]["notlar"].append(f"reklam:{n}: metin önbellekten, 25.12.2026 03:10 tarihinde alındı")
        self.saklanan |= {n} - self.saklanmayan
        return z

    def spk(self, yil: int, n: int) -> dict:
        return {**kurum_kunyesi("spk", None), "kimlik": f"spk:{yil}-{n}", "sayi": f"{yil}/{n}", "metin_durumu": "acilabilir" if self.spk_acik else "verilmiyor"}

    def _spk_ara(self, g: dict) -> dict:
        numaralar, yil = (self.spk_2025, 2025) if "tarih_baslangic" in g else ([n for n in range(92, 0, -1)], 2026)
        dilim = numaralar[(g.get("sayfa", 1) - 1) * 30 : g.get("sayfa", 1) * 30]
        if not dilim:
            z = hata_zarfi("http_400", "spk")
            z["sorgu_yorumu"]["notlar"].append("ayrinti.spk: sayfa_toplamin_otesinde")
            return z
        z = zarf(sonuclar=[self.spk(yil, n) for n in dilim], durumlar=[tamam("spk", len(dilim))])
        z["uyari"] = ["sonuc_tavani_kesildi"] if len(dilim) == 30 else []
        return z

    def _spk_getir(self, g: dict) -> dict:
        yil, n = map(int, g["karar_id"].split("/"))
        if yil == 2026 and self.spk_acik:
            return self.belge(self.spk(yil, n), SPK_METNI if g.get("depth") == "full" else "1. C.1 · Yaptırımlar: idari para cezası")
        if yil == 2026:
            z = zarf(sonuclar=[self.spk(yil, n)], durumlar=[tamam("spk", 1)])
            z["sorgu_yorumu"]["notlar"].append("metni verilmiyor; resmî bağlantıdan açın")
            return z
        z = hata_zarfi("http_404", "spk")
        z["sorgu_yorumu"]["notlar"].append(f"spk:{yil}-{n}: listede yok (bakılan sayfalar: 1, 2)" if yil == 2025 else f"{yil} yılının listesi yok")
        return z


@pytest.fixture(autouse=True)
def reklam_metni(monkeypatch):
    """Testler Reklam metnini AÇIK bulur, yayımlanan değere bakılmaz. Verilen işlev hâli değiştirir: `reklam_metni("yok")`."""
    hal = {"metin": "tam"}
    asil = kk._manifestler

    def oku(kok: Path) -> dict:
        m = asil(kok)
        m["reklam"]["genel_adaptor"]["metin"] = hal["metin"]
        return m

    monkeypatch.setattr(kk, "_manifestler", oku)
    return lambda metin: hal.update(metin=metin)


@pytest.fixture(autouse=True)
def spk_metni(monkeypatch):
    """`reklam_metni`nin eşi: hem manifest hem sahte kapı değişir. Testler SPK metnini AÇIK bulur."""
    hal = {"metin": "tam"}
    monkeypatch.setattr(SahteKapi, "spk_hali", hal)
    asil = kk._manifestler

    def oku(kok: Path) -> dict:
        m = asil(kok)
        m["spk"]["genel_adaptor"]["metin"] = hal["metin"]
        return m

    monkeypatch.setattr(kk, "_manifestler", oku)
    return lambda metin: hal.update(metin=metin)


@pytest.fixture
def saat(monkeypatch) -> Saat:
    s = Saat()
    monkeypatch.setattr(kk, "_saat", s)
    monkeypatch.setattr(kk, "_uyu", s.uyu)
    return s


@pytest.fixture
def kapi(saat):
    k = SahteKapi(saat)
    yield k
    k.kapat()


@pytest.fixture
def ham(tmp_path) -> Path:
    return tmp_path / "ham"


@pytest.fixture
def kos(kapi, ham, monkeypatch, capsys):
    """Betiği baştan sona koşar → (çıkış kodu, rapor, stdout + stderr)."""
    monkeypatch.setenv(kabul.TOKEN_ORTAMI, kapi.token)

    def _kos(*ek: str) -> tuple[int, str, str]:
        rapor = ham.parent / "rapor.md"
        kod = kk.main(["--mcp-url", kapi.url, "--ham-dizin", str(ham), "--cikti", str(rapor), *ek])
        c = capsys.readouterr()
        return kod, rapor.read_text(encoding="utf-8") if rapor.exists() else "", c.out + c.err

    _kos.kok = ham.parent
    return _kos


def olcu(rapor: str, kod: str) -> str:
    """Raporda ölçünün bölümü."""
    return re.search(rf"^## {kod} — .*?(?=^## |\Z)", rapor, re.M | re.S).group(0)


def hukum(rapor: str, kod: str) -> str:
    return re.search(r"^\*\*(\w+)\*\*", olcu(rapor, kod), re.M).group(1)


def yerine(kosul, zarf_uret):
    """`kosul(ad, girdi)` doğruysa yanıtı değiştiren `ozel`."""
    return lambda ad, girdi: zarf_uret(girdi) if kosul(ad, girdi) else None


OTOMATIK = [o.kod for o in kk.OLCULER if o.kod != "E1"]


# --- bütün koşu ----------------------------------------------------------------------------------------------------------------


def test_saglikli_kapida_her_olcu_gecer_ve_elle_bakilacaklar_kalir(kos, kapi):
    kod, rapor, cikti = kos()
    assert {k: hukum(rapor, k) for k in OTOMATIK} == dict.fromkeys(OTOMATIK, "GECTI"), rapor
    assert hukum(rapor, "E1") == "ELLE" and kod == kabul.CIKIS_ELLE
    assert len(kapi.cagrilar) <= kk.CAGRI_AZAMI
    assert f"siteye gidebilen çağrı {len(kapi.cagrilar)}/120" in rapor and "önbellekten gelen devam sayfası 0/200" in rapor


def test_ayni_cagri_iki_kez_atilmaz(kos, kapi):
    kos()
    gorulen = [json.dumps(c, sort_keys=True) for c in kapi.cagrilar]
    assert len(gorulen) == len(set(gorulen))


def test_cagrilar_arasinda_manifestteki_aralik_birakilir(kos, kapi, saat):
    """Aralık önceki yanıtın BİTTİĞİ andan sayılır: kapı bir çağrıda siteye birkaç istek atabilir."""
    kos()
    paket = json.loads((KAPI_KAYNAGI / "uretilen" / "manifestler.json").read_text(encoding="utf-8"))["kaynaklar"]
    for kurum in ("rekabet", "reklam", "spk"):
        anlar = [an for k, an in kapi.anlar if k == kurum]
        hiz = paket[kurum]["hiz"]
        assert len(anlar) > 3 and min(b - a for a, b in zip(anlar, anlar[1:])) >= hiz["saniye"] / hiz["istek"], kurum
    # Konu taraması 20 sn sürdü: sonraki Reklam çağrısı onun başından değil sonundan 5 sn sonradır.
    sira = next(i for i, (_, g) in enumerate(kapi.cagrilar) if g.get("sorgu") == kk.TARAMA_KONUSU)
    assert kapi.anlar[sira + 1][1] - kapi.anlar[sira][1] >= kapi.tarama_sn + 5


def test_girdiler_sozlesmedeki_alanlarla_uyumlu(kos, kapi):
    sema = {a["name"]: a["inputSchema"] for a in json.loads((REPO / "contract" / "araclar.json").read_text(encoding="utf-8"))["araclar"]}
    kos()
    for ad, girdi in kapi.cagrilar:
        alanlar = sema[ad]["properties"]
        assert set(sema[ad].get("required", [])) <= set(girdi) <= set(alanlar), (ad, girdi)
        for alan in ("sayfa", "sayfa_boyutu", "max_tokens"):
            if alan in girdi:
                assert alanlar[alan]["minimum"] <= girdi[alan] <= alanlar[alan]["maximum"], (ad, girdi)


def test_kuru_kosu_istek_atmadan_cagri_sayisini_ve_sureyi_yazar(kapi, monkeypatch, capsys):
    monkeypatch.delenv(kabul.TOKEN_ORTAMI, raising=False)
    assert kk.main(["--kuru"]) == 0
    c = capsys.readouterr().out
    assert kapi.istekler == [] and "hiçbir istek atılmadı" in c
    assert f"siteye gidebilen çağrı: en çok {kk.CAGRI_AZAMI}" in c and f"önbellekten gelen devam sayfası: en çok {kk.ONBELLEK_AZAMI}" in c and re.search(r"≈ \d+ dk", c)
    assert all(f"| {o.kod} |" in c for o in kk.OLCULER)
    assert f"siteye en çok {sum(o.istek for o in kk.OLCULER)} istek" in c


def test_olculerin_payi_ust_sinirin_altinda_yinelemeye_yer_birakir():
    assert kk.CAGRI_AZAMI == 120 and kk.ONBELLEK_AZAMI == 200
    assert sum(o.azami for o in kk.OLCULER) <= kk.CAGRI_AZAMI - 30


def test_gercek_cagri_sayisi_kuru_kosunun_yazdigini_asmaz(kos, kapi):
    _, rapor, _ = kos()
    assert len(kapi.cagrilar) <= sum(o.azami for o in kk.OLCULER), "tek sayfalık bültenlerde ek çağrı yoktur"
    assert int(re.search(r"siteye en çok (\d+) istek", rapor).group(1)) <= sum(o.istek for o in kk.OLCULER)


@pytest.mark.parametrize(
    "arac, girdi, en_cok",
    [
        (kk.ARA, {"kurum": "rekabet"}, 1),
        (kk.ARA, {"kurum": "rekabet", "sorgu": "26-4/100-50"}, 1),  # numara: tek arama
        (kk.ARA, {"kurum": "rekabet", "sorgu": "çimento"}, 2),  # metinde, sonra başlıkta
        (kk.ARA, {"kurum": "rekabet", "sorgu": "çimento", "sayfa": 5}, 3),
        (kk.ARA, {"kurum": "rekabet", "sorgu": "bilgi değişimi"}, 3),  # tam ifade, sözcükler, başlık
        (kk.ARA, {"kurum": "rekabet", "sorgu": "bilgi değişimi", "sayfa": 5}, 3),
        (kk.ARA, {"kurum": "reklam", "sayfa": 2}, 1),
        (kk.ARA, {"kurum": "reklam", "sorgu": "gıda takviyesi"}, 4),  # liste ve üç bülten
        (kk.ARA, {"kurum": "spk"}, 1),
        (kk.ARA, {"kurum": "spk", "tarih_baslangic": "2025-01-01", "sayfa": 2}, 1),
        (kk.GETIR, {"kurum": "reklam", "karar_id": "374"}, 3),
        (kk.TOPLU, {"belgeler": []}, 4),
        (kk.VERI, {"kaynak": "ab_baskanligi"}, 1),
        (kk.VERI, {"kaynak": "ab_baskanligi", "kimlik": "ab_baskanligi:1980-1-80-okk-tr"}, 3),  # belge; adresi ölmüşse canlı liste ve yeniden belge
    ],
)
def test_cagri_basina_site_istegi_ust_siniri(arac, girdi, en_cok):
    """Raporun «siteye en çok N istek» sayısı bunlardan toplanır; az sayarsa siteye giden yük olduğundan küçük görünür."""
    assert kk.site_istegi_azami(arac, girdi) == en_cok


# --- iki sayaç -----------------------------------------------------------------------------------------------------------------


def _uzun_bultenler(kapi, sayfa: int = 8) -> None:
    """Her bülten en az `sayfa` sayfa."""
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n * 100 + i) for i in range(1, 31)]
    kapi.sayfa_karakter = len("\n\n".join(kapi.metinler[374])) // sayfa


def _devam_sayfalari(kapi) -> int:
    return sum("devam_imleci" in g for _, g in kapi.cagrilar)


def test_onbellekten_gelen_devam_sayfalari_ayri_sayilir_ve_uzun_bultenler_biter(kos, kapi):
    """374 boyundaki on bültenin sonraki sayfaları siteye gitmez: 120'lik sınırı doldurmaz."""
    _uzun_bultenler(kapi)
    kapi.cagrilar.clear()
    _, rapor, _ = kos()
    ek = _devam_sayfalari(kapi) + sum("depth" not in g and g["karar_id"] != "999" for ad, g in kapi.cagrilar if ad.endswith("_getir") and g["kurum"] == "reklam")
    assert _devam_sayfalari(kapi) >= 70 and len(kapi.cagrilar) > kk.CAGRI_AZAMI
    assert hukum(rapor, "L4") == "GECTI" and "10/10" in olcu(rapor, "L4")
    assert f"siteye gidebilen çağrı {len(kapi.cagrilar) - ek}/120" in rapor and f"önbellekten gelen devam sayfası {ek}/200" in rapor


def test_onbellege_yazilmayan_bultenin_sayfalari_site_sinirindan_duser(kos, kapi):
    _uzun_bultenler(kapi)
    kapi.saklanmayan = set(kapi.numaralar)
    _, rapor, _ = kos()
    assert len(kapi.cagrilar) == kk.CAGRI_AZAMI and "siteye gidebilen çağrı 120/120" in rapor and "devam sayfası 0/200" in rapor
    assert hukum(rapor, "L4") == "DOGRULANMADI" and "çağrı payı doldu" in olcu(rapor, "L4") and "önbelleğe yazılmamış" in olcu(rapor, "L4")
    assert hukum(rapor, "L3") == "GECTI"  # öbür ölçüler payını aldı


def test_butce_biterse_devam_yeni_butceyle_bitirir_ve_toplam_yazilir(kos, kapi):
    _uzun_bultenler(kapi)
    kapi.saklanmayan = set(kapi.numaralar)
    _, rapor, _ = kos()
    assert "`--devam` yeni bir bütçe açar" in rapor
    _, rapor, _ = kos("--devam")
    assert hukum(rapor, "L4") == "GECTI" and "2. bütçe" in rapor
    assert f"bütün koşularda {len(kapi.cagrilar)} + 0 çağrı" in rapor and re.search(r"siteye en çok \d{3} istek", rapor)
    gorulen = [json.dumps(c, sort_keys=True) for c in kapi.cagrilar]
    assert len(gorulen) - len(set(gorulen)) == 1, "yalnız yoklama yinelenir"


def test_onbellek_sayaci_da_asilmaz(kos, kapi):
    _uzun_bultenler(kapi, sayfa=29)
    _, rapor, _ = kos()
    assert "önbellekten gelen devam sayfası 200/200" in rapor and hukum(rapor, "L4") == "DOGRULANMADI"
    _, rapor, _ = kos("--devam")
    assert hukum(rapor, "L4") == "GECTI"


def test_yarida_kesilen_olcumun_butcesi_sifirlanmaz(kos, kapi, monkeypatch):
    _kes(monkeypatch, 30)
    kos()
    monkeypatch.undo()
    monkeypatch.setenv(kabul.TOKEN_ORTAMI, kapi.token)
    monkeypatch.setattr(kk, "_saat", kapi.saat)
    monkeypatch.setattr(kk, "_uyu", kapi.saat.uyu)
    _, rapor, _ = kos("--devam")
    assert f"siteye gidebilen çağrı {len(kapi.cagrilar) + 1}/120" in rapor and "1. bütçe" in rapor  # kesilen çağrı da sayılır: yola çıkmış olabilirdi


# --- yarıda kesilme ve sürdürme ---------------------------------------------------------------------------------------------------


def _kes(monkeypatch, sonra: int) -> None:
    """`sonra` çağrıdan sonra Ctrl+C."""
    asil = kabul.MCPIstemci.arac_cagir
    kalan = [sonra]

    def kesilen(self, ad, girdi):
        kalan[0] -= 1
        if kalan[0] < 0:
            raise KeyboardInterrupt
        return asil(self, ad, girdi)

    monkeypatch.setattr(kabul.MCPIstemci, "arac_cagir", kesilen)


def test_yarida_kesilen_kosu_devam_ile_kaldigi_yerden_surer(kos, kapi, monkeypatch):
    asil = kabul.MCPIstemci.arac_cagir
    _kes(monkeypatch, 30)
    kod, rapor, cikti = kos()
    assert kod == kk.CIKIS_YARIM and rapor == "" and "--devam" in cikti
    assert len(kapi.cagrilar) == 30
    monkeypatch.setattr(kabul.MCPIstemci, "arac_cagir", asil)
    kod, rapor, _ = kos("--devam")
    assert kod == kabul.CIKIS_ELLE
    gorulen = [json.dumps(c, sort_keys=True) for c in kapi.cagrilar]
    assert len(gorulen) == len(set(gorulen)) + 1, "yoklama dışında alınmış yanıt yeniden istendi"
    assert {k: hukum(rapor, k) for k in OTOMATIK} == dict.fromkeys(OTOMATIK, "GECTI")
    assert "30 yanıt" in rapor and "diskten" in rapor


def test_bitmis_olcum_devam_ile_tek_yoklamayla_ayni_hukmu_verir(kos, kapi):
    _, ilk, _ = kos()
    sayi = len(kapi.cagrilar)
    _, iki, _ = kos("--devam")
    assert kapi.cagrilar[sayi:] == [("kurum_karari_ara", {"kurum": "reklam", "sayfa": 1, "sayfa_boyutu": 50})]
    assert {k: hukum(iki, k) for k in OTOMATIK} == {k: hukum(ilk, k) for k in OTOMATIK}


def test_dolu_dizin_devam_bayragi_olmadan_kullanilmaz(kos, kapi, ham):
    kos()
    sayi = len(kapi.cagrilar)
    kod, _, cikti = kos()
    assert kod == kabul.CIKIS_KULLANIM and "--devam" in cikti and len(kapi.cagrilar) == sayi


def test_baska_bir_dizin_ham_dizin_diye_kullanilmaz(kos, kapi, ham):
    ham.mkdir()
    (ham / "onemli.txt").write_text("x", encoding="utf-8")
    for ek in ([], ["--devam"]):
        kod, _, _ = kos(*ek)
        assert kod == kabul.CIKIS_KULLANIM and kapi.cagrilar == []
    assert sorted(p.name for p in ham.iterdir()) == ["onemli.txt"]


def test_ham_dizin_kendini_gitten_gizler(kos, ham):
    kos()
    assert (ham / ".gitignore").read_text(encoding="utf-8") == "*\n"


# --- hız sınırı, engel, iletişim hatası ---------------------------------------------------------------------------------------------


def _hiz_siniri(kurum: str, ayrinti: str | None) -> dict:
    z = hata_zarfi("hiz_siniri", kurum)
    if ayrinti:
        z["sorgu_yorumu"]["notlar"].append(f"ayrinti.{kurum}: {ayrinti}")
    return z


@pytest.mark.parametrize(("ayrinti", "bekleme"), [("kuyruk_dolu", 60), ("HTTP 429", 125), (None, 125)])
def test_hiz_sinirinda_beklenip_bir_kez_yinelenir(kos, kapi, saat, ayrinti, bekleme):
    """Kapının kendi reddi (kuyruk) kısa, kaynağın 429'u ve açık devre manifestteki devre süresi kadar bekletir."""
    kalan = [1]

    def bir_kez(ad, girdi):
        if girdi == {"kurum": "rekabet"} and kalan[0]:
            kalan[0] -= 1
            return _hiz_siniri("rekabet", ayrinti)

    kapi.ozel = bir_kez
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == "GECTI"
    assert [g for _, g in kapi.cagrilar].count({"kurum": "rekabet"}) == 2 and bekleme in saat.beklemeler
    assert "1 yineleme" in rapor


def test_hiz_siniri_surerse_o_kuruma_istek_atilmaz_olcu_dogrulanmadi_ve_devam_yeniden_sorar(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g.get("kurum") == "rekabet", lambda _: _hiz_siniri("rekabet", None))
    kod, rapor, _ = kos()
    assert [g.get("kurum") for _, g in kapi.cagrilar].count("rekabet") == 2  # ilk çağrı ve tek yinelemesi
    assert hukum(rapor, "R1") == hukum(rapor, "R2") == "DOGRULANMADI" and hukum(rapor, "L1") == "GECTI"
    kapi.ozel = None
    _, rapor, _ = kos("--devam")
    assert hukum(rapor, "R1") == hukum(rapor, "R2") == "GECTI"  # hız sınırı yanıtı diske kesin yanıt diye yazılmadı


def test_kaynak_engellerse_kaldi_ve_o_kuruma_istek_kesilir(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g.get("kurum") == "spk", lambda _: hata_zarfi("http_403", "spk"))
    _, rapor, _ = kos()
    assert [g.get("kurum") for _, g in kapi.cagrilar].count("spk") == 1
    assert hukum(rapor, "S1") == "KALDI" and "http_403" in olcu(rapor, "S1")


def test_belirtec_gecersizlesirse_kosu_durur(kos, kapi):
    kapi.ozel = lambda *_: setattr(kapi, "arac_401", len(kapi.cagrilar) >= 5)
    kod, rapor, cikti = kos()
    assert len(kapi.cagrilar) == 5 and kapi.istekler.count("tools/call") == 6
    assert hukum(rapor, "L1") == "DOGRULANMADI" and "401" in rapor
    assert kapi.token not in rapor + cikti


def test_kapatilan_kurulun_olculeri_atlanir_ve_soylenir(kos, kapi, tmp_path, monkeypatch):
    manifestler = kk._manifestler(REPO)
    manifestler["spk"]["durum"] = "olculecek"
    monkeypatch.setattr(kk, "_manifestler", lambda _kok: manifestler)
    _, rapor, _ = kos()
    assert "spk" not in {k for _, g in kapi.cagrilar for k in kurumlari(g)}
    assert hukum(rapor, "S1") == "DOGRULANMADI" and "atlandı" in olcu(rapor, "S1") and "olculecek" in olcu(rapor, "S1")
    assert hukum(rapor, "L1") == "GECTI"


def test_reklam_metni_kapaliyken_metne_bakan_olculer_atlanir_ve_metin_istenmez(kos, kapi, reklam_metni, capsys):
    reklam_metni("yok")
    asil = kapi._reklam_ara
    kapi.ozel = yerine(
        lambda ad, g: ad.endswith("_ara") and g["kurum"] == "reklam",
        lambda g: {**(z := asil(g)), "sonuclar": [{**s, "metin_durumu": "verilmiyor"} for s in z["sonuclar"]]},  # eski .doc bülteninde de (`liste-belge.ts: metinDurumu`)
    )
    _, rapor, _ = kos()
    assert {k: hukum(rapor, k) for k in OTOMATIK} == {k: "DOGRULANMADI" if k in ("L2", "L3", "L4", "L5", "L6") else "GECTI" for k in OTOMATIK}, rapor
    assert "reklam metni manifestte kapalı" in olcu(rapor, "L3")
    e1 = olcu(rapor, "E1")
    assert "≥ 9'unda doğru kurum" in e1 and "kanarya" in e1
    assert not [soz for soz in ("dosya numaraları", "ad adayları", kk.HamDizin.TARAFLAR, "son üç bültene bakıldı") if soz in e1], "okunmayan bültene elle bakılmaz"
    sorulan = [(ad, g) for ad, g in kapi.cagrilar if g.get("kurum") == "reklam"]
    assert not any("sorgu" in g for _, g in sorulan) and {g["karar_id"] for ad, g in sorulan if ad == kk.GETIR} == {str(kk.OLMAYAN_REKLAM)}
    assert kk.main(["--kuru"]) == 0 and "Reklam metni kapalı olduğu için atlanacak ölçüler: L2, L3, L6, L4, L5" in capsys.readouterr().out


@pytest.mark.parametrize(("metin", "gosterilen"), [("tam", "verilmiyor"), ("yok", "okunamadi")])
@pytest.mark.parametrize("yalniz_biri", [False, True])
def test_eski_bultenin_metin_durumu_manifestle_celisirse_toplu_is_gecti_demez(kos, kapi, reklam_metni, metin, gosterilen, yalniz_biri):
    reklam_metni(metin)
    dogru = "verilmiyor" if metin == "yok" else "okunamadi"
    asil = kapi._reklam_ara

    def durumu(s: dict) -> str:
        if int(s["sayi"]) >= kk.OKUNUR_ILK:
            return "verilmiyor" if metin == "yok" else s["metin_durumu"]
        return gosterilen if not yalniz_biri or s["sayi"] == "160" else dogru

    kapi.ozel = yerine(
        lambda ad, g: ad.endswith("_ara") and g["kurum"] == "reklam" and "sorgu" not in g,
        lambda g: {**(z := asil(g)), "sonuclar": [{**s, "metin_durumu": durumu(s)} for s in z["sonuclar"]]},
    )
    b = olcu(kos()[1], "T1")
    assert "**KALDI**" in b and "160" in b and "manifestle çelişen" in b, b


def test_reklam_metni_kapaliyken_liste_metni_acik_gosterirse_kaldi(kos, reklam_metni):
    reklam_metni("yok")
    b = olcu(kos()[1], "L1")
    assert "**KALDI**" in b and "metni verilmiyor göstermeyen satır" in b


# --- resmî veri aracı ---------------------------------------------------------------------------------------------------------------


def _veri_yaniti(kapi, kimlikli: bool, kaynak: str, degistir):
    """Seçilen `resmi_veri` yanıtını değiştiren `ozel`."""
    return yerine(lambda ad, g: ad == "resmi_veri" and g["kaynak"] == kaynak and ("kimlik" in g) is kimlikli, lambda g: degistir(kapi.veri(g)))


def test_resmi_veri_uc_cagriyla_olculur(kos, kapi):
    b = olcu(kos()[1], "D1")
    paket = json.loads((KAPI_KAYNAGI / "uretilen" / "manifestler.json").read_text(encoding="utf-8"))["kaynaklar"]
    ornek = {k: paket[k]["veri"]["ornek"] for k in (kk.VERI_METINLI, kk.VERI_METINSIZ)}
    assert "**GECTI**" in b and all(o in b for o in ornek.values())
    assert [g.get("kimlik") for ad, g in kapi.cagrilar if ad == "resmi_veri"] == [None, *ornek.values()]
    assert [paket[k]["genel_adaptor"]["metin"] for k in ornek] == ["tam", "yok"], "biri metin veren, öbürü yalnız künye veren kaynaktır"


@pytest.mark.parametrize(
    ("kimlikli", "kaynak", "degistir", "beklenen", "soz"),
    [
        (False, kk.VERI_METINLI, lambda z: {**z, "sorgu_yorumu": {**z["sorgu_yorumu"], "notlar": []}}, "KALDI", "uyarı notu yok"),
        (False, kk.VERI_METINLI, lambda z: {**z, "sonuclar": [{**z["sonuclar"][0], "resmi_link": ""}]}, "KALDI", "0 tanesi eksiksiz"),
        (False, kk.VERI_METINLI, lambda z: {**z, "sonuclar": []}, "KALDI", "0 öge"),
        (False, kk.VERI_METINLI, lambda z: {**z, "toplam": 1}, "KALDI", "en az 100 bekleniyordu"),  # manifestin `kanarya.beklenen_en_az`ı
        (False, kk.VERI_METINLI, lambda z: {**z, "toplam": None}, "KALDI", "en az 100 bekleniyordu"),
        (False, kk.VERI_METINLI, lambda _: hata_zarfi("http_403", kk.VERI_METINLI), "KALDI", "http_403"),
        (True, kk.VERI_METINSIZ, lambda _: hata_zarfi("http_403", kk.VERI_METINSIZ), "KALDI", "http_403"),
        (True, kk.VERI_METINLI, lambda z: {**z, "belgeler": [{**z["belgeler"][0], "kunye": {**z["belgeler"][0]["kunye"], "kimlik": "ab_baskanligi:baska-bir-belge"}}]}, "KALDI", "başka belgenin künyesi"),
        (True, kk.VERI_METINLI, lambda z: {**z, "sonuclar": [{**z["belgeler"][0]["kunye"], "metin_durumu": "okunamadi"}], "belgeler": []}, "ELLE", "metni okunamadı"),
        (True, kk.VERI_METINSIZ, lambda z: {**z, "belgeler": [{"kunye": z["sonuclar"][0], "metin": KISI, "devam_imleci": None}]}, "KALDI", "metni verilmeyecek belgeden metin geldi"),
        (True, kk.VERI_METINSIZ, lambda z: {**z, "sonuclar": [{**z["sonuclar"][0], "resmi_link": None}]}, "KALDI", "resmî bağlantısı olmayan künye"),
        *(
            (True, kaynak, lambda _, kaynak=kaynak: {**(z := hata_zarfi("http_404", kaynak)), "sorgu_yorumu": {**z["sorgu_yorumu"], "notlar": ["Hukuki dayanak değildir."]}}, "ELLE", "örnek kimlik listede yok")
            for kaynak in (kk.VERI_METINLI, kk.VERI_METINSIZ)
        ),
    ],
)
def test_resmi_veri_kusuru_hukme_yansir(kos, kapi, kimlikli, kaynak, degistir, beklenen, soz):
    kapi.ozel = _veri_yaniti(kapi, kimlikli, kaynak, degistir)
    _, rapor, cikti = kos()
    assert hukum(rapor, "D1") == beklenen and soz in olcu(rapor, "D1"), olcu(rapor, "D1")
    assert KISI not in rapor + cikti


def test_resmi_veri_gecici_hata_devamda_yeniden_sorulur(kos, kapi):
    kapi.ozel = yerine(lambda ad, _: ad == "resmi_veri", lambda g: hata_zarfi("zaman_asimi", g["kaynak"]))
    assert hukum(kos()[1], "D1") == "DOGRULANMADI"
    kapi.ozel = None
    assert hukum(kos("--devam")[1], "D1") == "GECTI", "geçici hata yazılmaz, yeniden sorulur"


def test_resmi_veri_kaynagi_kapaliysa_sorulmaz(kos, kapi, monkeypatch):
    manifestler = kk._manifestler(REPO)
    manifestler[kk.VERI_METINSIZ]["durum"] = "olculecek"
    monkeypatch.setattr(kk, "_manifestler", lambda _kok: manifestler)
    b = olcu(kos()[1], "D1")
    assert "**DOGRULANMADI** — atlandı" in b and kk.VERI_METINSIZ in b
    assert not [ad for ad, _ in kapi.cagrilar if ad == "resmi_veri"]


# --- Rekabet ----------------------------------------------------------------------------------------------------------------------


def test_bilinen_numaralar_belgelerde_yazili_ve_secilenler_raporda(kos, kapi):
    liste = (REPO / "gateway" / "test" / "fixtures" / "kurullar" / "rekabet-liste.html").read_text(encoding="utf-8")
    olcum = (REPO / "docs" / "olcum" / "2026-12-24-kurul-belgeleri.md").read_text(encoding="utf-8")
    assert all(no in olcum or no in liste for no in kk.BILINEN_KARARLAR)
    _, rapor, _ = kos()
    aranan = [g["sorgu"] for ad, g in kapi.cagrilar if ad == "kurum_karari_ara" and re.fullmatch(r"[\d/-]+", g.get("sorgu", "")) and g["kurum"] == "rekabet"]
    aranan = [no for no in aranan if not re.match(r"\d\d-\d/", no)]  # sıfırsız yazım R4'ündür
    assert len(aranan) == len(set(aranan)) == 10 and set(kk.BILINEN_KARARLAR) < set(aranan)
    assert all(no in olcu(rapor, "R1") for no in aranan)
    assert "kapının kendi listesinden" in olcu(rapor, "R1")


def test_bulunmayan_ve_acilmayan_karar_kaldi_yanlis_kimlik_reddi_sayilir(kos, kapi):
    bulunmayan, acilmayan = kk.BILINEN_KARARLAR

    def bozuk(ad, g):
        if g.get("sorgu") == bulunmayan:
            return zarf("sonuc_yok", durumlar=[tamam("rekabet", 0)])
        if ad.endswith("_getir") and g.get("karar_id") == acilmayan:
            z = hata_zarfi("ayristirma_kaymasi", "rekabet")
            z["sorgu_yorumu"]["notlar"].append("ayrinti.rekabet: kimlik_dogrulanamadi")
            return z

    kapi.ozel = bozuk
    _, rapor, _ = kos()
    b = olcu(rapor, "R1")
    assert hukum(rapor, "R1") == "KALDI" and "bulunan 9/10, açılan 8/10" in b
    assert "yanlış yere kimlik_dogrulanamadi: 1" in b
    assert {"kurum": "rekabet", "karar_id": bulunmayan} not in [{k: g[k] for k in ("kurum", "karar_id") if k in g} for _, g in kapi.cagrilar]


def test_baska_karar_acilirsa_acilmis_sayilmaz(kos, kapi):
    hedef = kk.BILINEN_KARARLAR[0]
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_getir") and g.get("karar_id") == hedef, lambda _: kapi.belge(kapi.rekabet_karari("26-01/1-1"), "Karar Sayısı : 26-01/1-1"))
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == "KALDI" and "başka karar geldi" in olcu(rapor, "R1")


def test_baska_kararin_kunyesi_gelirse_metin_tutsa_da_acilmis_sayilmaz(kos, kapi):
    hedef = kk.BILINEN_KARARLAR[0]
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_getir") and g.get("karar_id") == hedef, lambda _: kapi.belge(kapi.rekabet_karari("26-01/1-1"), f"Karar Sayısı : {hedef}"))
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == "KALDI" and "başka karar geldi" in olcu(rapor, "R1")


@pytest.mark.parametrize(("sorgusu", "olcu_kodu"), [(None, "R1"), ("akaryakıt", "R2")])
def test_listede_numarasi_okunamayan_karar_varsa_kaldi(kos, kapi, sorgusu, olcu_kodu):
    """Kalıba uymayan karar listede numarasız durur: numaraları listeden seçen betik onu görmezdi."""

    def ozel(ad, g):
        if ad.endswith("_ara") and g["kurum"] == "rekabet" and g.get("sorgu") == sorgusu and g.get("sayfa", 1) == 1:
            z = kapi._rekabet_ara(g)
            z["sonuclar"][1] |= {"karar_no": None, "kimlik": "rekabet:k00000000-0000-0000-0000-000000000000"}
            return z

    kapi.ozel = ozel
    _, rapor, _ = kos()
    assert hukum(rapor, olcu_kodu) == "KALDI" and re.search(r"numarası okunamayan karar: 1 .*1\. sayfa, 2\. satır", olcu(rapor, olcu_kodu))


def test_numarasiz_satir_sayisi_sifirsa_da_yazilir(kos):
    assert "numarası okunamayan karar: 0 (20 satır)" in olcu(kos()[1], "R1")


def test_sifirla_baslayan_toplanti_numarasi_sifirsiz_da_sorulur(kos, kapi):
    b = olcu(kos()[1], "R4")
    sifirli = re.search(r"\d\d-0\d/\d+-\d+", b).group(0)
    sifirsiz = sifirli.replace("-0", "-", 1)
    assert "**GECTI**" in b and sifirsiz in b and "aynı karar" in b
    assert ("kurum_karari_ara", {"kurum": "rekabet", "sorgu": sifirsiz}) in kapi.cagrilar


@pytest.mark.parametrize("yanit", [
    lambda k: zarf("sonuc_yok", durumlar=[tamam("rekabet", 0)]),  # sıfırsız yazım bulunmuyor
    lambda k: zarf(sonuclar=[k.rekabet_karari("26-40/1-1")], durumlar=[tamam("rekabet", 1)]),  # başka karar geldi
])
def test_sifirsiz_yazim_ayni_karari_vermezse_kaldi(kos, kapi, yanit):
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_ara") and re.fullmatch(r"\d\d-\d/.+", g.get("sorgu", "")), lambda _: yanit(kapi))
    assert hukum(kos()[1], "R4") == "KALDI"


def test_listede_sifirla_baslayan_numara_yoksa_denenemedi(kos, kapi):
    asil = kapi._rekabet_ara

    def sifirsiz_liste(g):
        z = asil(g)
        z["sonuclar"] = [kapi.rekabet_karari(re.sub(r"-0(\d)/", r"-1\1/", s["karar_no"])) if g.get("sorgu") != s["karar_no"] else s for s in z["sonuclar"]]
        return z

    kapi._rekabet_ara = sifirsiz_liste
    b = olcu(kos()[1], "R4")
    assert "**DOGRULANMADI**" in b and "denenemedi" in b
    assert not [g for _, g in kapi.cagrilar if re.fullmatch(r"\d\d-\d/.+", g.get("sorgu", ""))]


# --- ek 2: süzgeç gerçekten uygulanıyor mu ---


def test_konu_toplami_suzgecsiz_toplama_esitse_kaldi(kos, kapi):
    """Site süzgeci yok sayarsa bütün liste döner: ilk karar konuyu rastlantıyla taşıyabilir, toplam ele verir."""
    kapi.sitede["akaryakıt"] = 10_585
    _, rapor, _ = kos()
    b = olcu(rapor, "R2")
    assert hukum(rapor, "R2") == "KALDI" and "«akaryakıt»" in b and "süzgeç uygulanmamış" in b and "10585" in b


@pytest.mark.parametrize("toplamlar", [{"akaryakıt": 10_565}, dict.fromkeys(kk.KONULAR, 500)])
def test_suzgec_neredeyse_butun_listeyi_ya_da_her_konuda_ayni_sayiyi_donduruyorsa_kaldi(kos, kapi, toplamlar):
    """Sayfa birkaç satır eksik sayabilir: eşitlik aramak yetmez. Beş ayrı konunun toplamı aynıysa süzgeç konuya bakmıyordur."""
    kapi.sitede |= toplamlar
    b = olcu(kos()[1], "R2")
    assert "**KALDI**" in b and "süzgeç uygulanmamış" in b


def test_alt_sinir_olan_toplamlar_karsilastirilmaz(kos, kapi):
    """Site toplamı yazmazsa kapı gördüğü satırı sayar ve `sonuc_tavani_kesildi` der: iki listenin de 10 çıkması süzgecin yok sayıldığını göstermez."""
    asil = kapi._rekabet_ara
    kapi._rekabet_ara = lambda g: (lambda z: {**uyarili(z, "sonuc_tavani_kesildi"), "toplam": 10} if z["sonuclar"] and not _rekabet_numarasi(g) else z)(asil(g))
    b = olcu(kos()[1], "R2")
    assert "**DOGRULANMADI**" in b and "denetlenemedi" in b


def test_suzgecsiz_toplam_her_konunun_yaninda_yazilir(kos):
    assert "süzgeçsiz liste: 10585 karar" in olcu(kos()[1], "R2")


def test_suzgecsiz_toplam_bilinmiyorsa_suzgec_dogrulanmis_sayilmaz(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g == {"kurum": "rekabet"}, lambda g: {**kapi._rekabet_ara(g), "toplam": None})
    assert hukum(kos()[1], "R2") == "DOGRULANMADI"


def test_konularin_en_az_ikisi_cok_sozcuklu():
    assert len(kk.KONULAR) == 5 and sum(" " in k for k in kk.KONULAR) >= 2


def test_ilk_karar_konuyu_tasimiyorsa_kaldi_baslik_yeterse_metin_istenmez(kos, kapi):
    tek, baslikta = kk.KONULAR[0], kk.KONULAR[1]

    def ozel(ad, g):
        if ad.endswith("_getir") and g.get("sorgu") == tek:
            z = kapi.belge(kapi.rekabet_karari(g["karar_id"]), "İlgisiz bir metin.")
            z["uyari"] = ["extract_eslesme_yok"]
            return z
        if ad.endswith("_ara") and g.get("sorgu") == baslikta and "sayfa" not in g:
            z = kapi._rekabet_ara(g)
            z["sonuclar"][0]["daire"] = f"Muafiyet: {baslikta.upper().replace('I', 'İ') if 'ı' not in baslikta else baslikta} pazarı"
            return z

    kapi.ozel = ozel
    _, rapor, _ = kos()
    assert hukum(rapor, "R2") == "KALDI" and "4/5" in olcu(rapor, "R2")
    assert baslikta not in [g.get("sorgu") for ad, g in kapi.cagrilar if ad.endswith("_getir")]


@pytest.mark.parametrize(("ters", "beklenen"), [(0, "site tırnağı uyguluyor"), (12, "tırnağı uygulamıyor olabilir"), (5, "belirsiz")])
def test_sitenin_tirnagi_uygulayip_uygulamadigi_yazilir(kos, kapi, ters, beklenen):
    kapi.sitede[" ".join(reversed(kk.SIRA_KONUSU.split()))] = ters
    b = olcu(kos()[1], "R2")
    assert beklenen in b and "karar metinlerinde tam ifade olarak bulundu" in b


def test_tam_ifadesi_olmayan_konunun_olcutu_ayni_toplami_sinir_olcusune_girmez(kos, kapi):
    """Tırnaksız arandıysa da ölçüt ilk kararın konuyu taşımasıdır. O listenin toplamıyla sayfa ötesi sorulmaz: kapı oraya başka notla yanıt verir."""
    konu = kk.KONULAR[3]
    kapi.sitede[konu] = 0
    kapi.tirnaksiz = 4  # en küçük toplam: sınır ölçüsü (R3) onu seçerdi
    _, rapor, _ = kos()
    b = olcu(rapor, "R2")
    assert hukum(rapor, "R2") == "GECTI" and f"«{konu}»: 4 karar, tam ifadesi yok, tırnaksız arandı; ilk karar" in b
    assert f"tam ifade olarak bulunmayan konu: «{konu}»" in b
    assert not [g for _, g in kapi.cagrilar if g.get("sorgu") == konu and "sayfa" in g] and hukum(rapor, "R3") == "GECTI"


def test_cok_sozcuklu_sorgunun_notu_yoksa_kaldi(kos, kapi):
    def notsuz(ad, g):
        if g.get("sorgu") == kk.SIRA_KONUSU and ad.endswith("_ara"):
            z = kapi._rekabet_ara(g)
            z["sorgu_yorumu"]["notlar"] = []
            return z

    kapi.ozel = notsuz
    assert hukum(kos()[1], "R2") == "KALDI"


def test_sonucsuz_sorgu_toplam_sifir_degilse_ve_sayfa_otesi_kayit_verirse_kaldi(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g.get("sorgu") == kk.SONUCSUZ_SORGU, lambda _: hata_zarfi("ayristirma_kaymasi", "rekabet"))
    _, rapor, _ = kos()
    assert hukum(rapor, "R3") == "KALDI" and "ayristirma_kaymasi" in olcu(rapor, "R3")


def test_son_sayfadan_sonrasinin_notu_raporda(kos):
    b = olcu(kos()[1], "R3")
    assert "için metin aramasının" in b and "sayfası yok" in b and "sonuçlar önceki sayfalardadır" in b


def test_sayfa_otesi_kayit_dondururse_kaldi(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g.get("kurum") == "rekabet" and g.get("sorgu") and g.get("sayfa", 1) > 1, lambda g: kapi._rekabet_ara({**g, "sayfa": 1}))
    _, rapor, _ = kos()
    assert hukum(rapor, "R3") == "KALDI" and "son sayfadan sonrası" in olcu(rapor, "R3")


# --- Reklam: liste, tarama, okuma ----------------------------------------------------------------------------------------------------


def test_listede_eksik_numara_kaldi_yeni_bulten_sorun_degil(kos, kapi):
    kapi.numaralar = [n for n in range(376, 149, -1) if n != 301]
    _, rapor, _ = kos()
    b = olcu(rapor, "L1")
    assert hukum(rapor, "L1") == "KALDI" and "eksik numara: 301" in b and "226 bülten" in b
    kapi.numaralar = [n for n in range(376, 149, -1)]


def test_toplamini_bildirmeyen_liste_ilk_sayfada_bitmis_sayilmaz(kos, kapi):
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_ara") and g["kurum"] == "reklam" and "sorgu" not in g, lambda g: {**kapi._reklam_ara(g), "toplam": None})
    _, rapor, _ = kos()
    assert hukum(rapor, "L1") == "GECTI" and "225 bülten" in olcu(rapor, "L1")


def test_liste_uyarisi_ve_okunamaz_bicim_soylenir(kos, kapi):
    def kaymis(ad, g):
        if ad.endswith("_ara") and "sorgu" not in g and g.get("sayfa", 1) == 1 and g["kurum"] == "reklam":
            z = kapi._reklam_ara(g)
            z["uyari"] = ["ayristirma_kaymasi_olasi"]
            return z

    kapi.ozel = kaymis
    _, rapor, _ = kos()
    assert hukum(rapor, "L1") == "KALDI" and "ayristirma_kaymasi_olasi" in olcu(rapor, "L1")


def test_uc_bultenlik_tarama_suresi_ve_notu(kos, kapi):
    b = olcu(kos()[1], "L2")
    assert "20,0 sn" in b and "374, 373, 372" in b


def test_tarama_50_saniyeyi_asarsa_kaldi(kos, kapi):
    kapi.tarama_sn = 50.4
    assert hukum(kos()[1], "L2") == "KALDI"


@pytest.mark.parametrize(("notlar", "beklenen"), [
    ([], "KALDI"),  # hangi bültenlere bakıldığı yazmıyor
    (["reklam: konu yalnız şu bültenlerin metninde arandı: 374, 373. Daha eskileri için sayfa: 2.", "reklam: 372 okunmadı (süre yetmedi); aynı çağrıyı yineleyin, okunanlar yeniden indirilmez"], "KALDI"),
    (["reklam: konu yalnız şu bültenlerin metninde arandı: 374, 373. Daha eskileri için sayfa: 2.", "reklam: 372 okunmadı (http_503); birkaç dakika sonra aynı çağrıyı yineleyin, okunanlar yeniden indirilmez"], "DOGRULANMADI"),
])
def test_taramanin_notu_eksikse_gecmez(kos, kapi, notlar, beklenen):
    def ozel(ad, g):
        if g.get("sorgu") == kk.TARAMA_KONUSU:
            z = kapi._reklam_ara(g)
            z["sorgu_yorumu"]["notlar"] = list(notlar)
            return z

    kapi.ozel = ozel
    assert hukum(kos()[1], "L2") == beklenen


def test_onbellekten_gelen_tarama_sure_kaniti_degildir_sonraki_uc_bultenle_olculur(kos, kapi):
    def ozel(ad, g):
        if g.get("sorgu") == kk.TARAMA_KONUSU and g.get("sayfa", 1) == 1:
            z = kapi._reklam_ara(g)
            z["sorgu_yorumu"]["notlar"].append("reklam: 374, 373 önbellekten, 25 Aralık 2026 03.10'da alındı")
            return z

    kapi.ozel = ozel
    b = olcu(kos()[1], "L2")
    assert "**GECTI**" in b and "371, 370, 369" in b and "önbellek" in b


def test_secim_sabit_tohumla_ayni_ve_on_pdf_on_docx(kos, kapi):
    def secilen(rapor: str) -> list[int]:
        return [int(n) for satir in re.findall(r"seçilen (?:PDF|DOCX): ([\d, ]+)", olcu(rapor, "L3")) for n in satir.split(", ")]

    _, rapor, _ = kos()
    s = secilen(rapor)
    assert len(s) == len(set(s)) == 20 and sum(n >= 337 for n in s) == 10 and all(n >= 227 for n in s)
    assert str(kk.TOHUM) in rapor
    istenen = {int(g["karar_id"]) for ad, g in kapi.cagrilar if ad.endswith("_getir") and g["kurum"] == "reklam"} - {kk.OLMAYAN_REKLAM}
    assert istenen == set(s)


@pytest.mark.parametrize(("bozuk", "beklenen"), [(1, "GECTI"), (2, "KALDI")])
def test_yirmi_bultenin_en_az_on_dokuzu_okunmali(kos, kapi, bozuk, beklenen):
    gorulen: list[str] = []

    def ozel(ad, g):
        if ad.endswith("_getir") and g["kurum"] == "reklam" and g["karar_id"] != str(kk.OLMAYAN_REKLAM):
            if g["karar_id"] not in gorulen:
                gorulen.append(g["karar_id"])
            if gorulen.index(g["karar_id"]) < bozuk:
                z = zarf(sonuclar=[kapi.bulten(int(g["karar_id"]))], durumlar=[tamam("reklam", 1)])
                z["sorgu_yorumu"]["notlar"].append("metni okunamadı; resmî bağlantıdan açın")
                return z

    kapi.ozel = ozel
    _, rapor, _ = kos()
    assert hukum(rapor, "L3") == beklenen and f"{20 - bozuk}/20" in olcu(rapor, "L3")
    taranan = re.search(r"taranan bültenler: ([\d, ]+)", olcu(rapor, "L4")).group(1).split(", ")
    assert len(taranan) == 10 and not set(gorulen[:bozuk]) & set(taranan), "okunamayan bülten taranmış sayılmaz"


def test_toplanti_numarasi_yuzunden_reddedilen_bulten_bicimiyle_sayilir(kos, kapi):
    assert "toplantı numarası yüzünden reddedilen: DOCX 0, PDF 0" in olcu(kos()[1], "L3")


def test_reddedilen_docx_sayilir(kos, kapi):
    def ozel(ad, g):
        if ad.endswith("_getir") and g["kurum"] == "reklam" and 227 <= int(g["karar_id"]) <= 336:
            z = hata_zarfi("ayristirma", "reklam")
            z["sorgu_yorumu"]["notlar"].append("ayrinti.reklam: kimlik_uyusmazligi")
            return z

    kapi.ozel = ozel
    b = olcu(kos()[1], "L3")
    assert "**KALDI**" in b and "toplantı numarası yüzünden reddedilen: DOCX 10, PDF 0" in b


def test_acik_adres_adayi_yalniz_sayi_olarak_yazilir(kos, kapi):
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n, govde="Tespitler: Uydurmaköy Mah. Zirtapoz Cad. 12. Sok. No: 5 adresindeki iş yeri; Örnekil Caddesi'ndeki şube.")]
    _, rapor, cikti = kos()
    b = olcu(rapor, "L4")
    assert "açık cadde/sokak adresi adayı: DOCX 10 (5 bülten), PDF 10 (5 bülten)" in b
    assert "Zirtapoz" not in rapor + cikti and "Caddesi" not in rapor


@pytest.mark.parametrize(("metin", "sayi"), [
    ("Zirtapoz Caddesi No: 5", 1),
    ("ÖRNEKİL MAH. ZİRTAPOZ CAD. NO:5", 1),
    ("1234. Sokak No: 7 Uydurmaköy", 1),
    ("Örnekil Cd. 15/3", 1),
    ("Örnekil Sk. No:1\nTespitler: iki satırlık uzun bir ara metin burada durur.\nZirtapoz Bulvarı No:2", 2),
    ("mağaza cadde üzerindedir, sokakta satış yapılmaz", 0),
    ("[…] hakkında 6502 sayılı Kanun'un 61 inci maddesi", 0),
])
def test_adres_adaylari(metin, sayi):
    assert kk.adres_adaylari(metin) == sayi


def test_metni_verilmeyen_kararlardan_olusan_bulten_okunmus_sayilmaz(kos, kapi):
    for n in kapi.numaralar:
        kapi.metinler[n] = ["## 2026/1\nmetni verilmedi, bültene bakın"]
    assert hukum(kos()[1], "L3") == "KALDI"


def test_govdesi_verilmeyen_bulten_basligi_okunsa_da_okunmus_sayilmaz(kos, kapi):
    """Yirmi bültenin yirmisi de gövdesiyle istenir."""
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n, govde=kk.VERILMEDI)]
    b = olcu(kos()[1], "L3")
    assert "**KALDI**" in b and "0/20" in b


@pytest.mark.parametrize("sayfa", [100_000, 250])
def test_ilk_ve_son_kararin_dosya_numarasi_yirmi_bultende_de_yazilir(kos, kapi, sayfa):
    """Planın ölçüsü yirmi bültenin ilk ve son kararıdır; çok sayfalı bültenin sonu önbellekteki içindekilerden okunur."""
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n * 10 + 1), karar(n * 10 + 2), karar(n * 10 + 9)]
    kapi.sayfa_karakter = sayfa
    _, rapor, _ = kos()
    b = olcu(rapor, "E1")
    secilen = [int(n) for satir in re.findall(r"seçilen (?:PDF|DOCX): ([\d, ]+)", olcu(rapor, "L3")) for n in satir.split(", ")]
    assert len(secilen) == 20 and all(f"{n}: 3 karar, ilk 2026/{n}1, son 2026/{n}9" in b for n in secilen)


# --- Reklam: kişi adı adayları -----------------------------------------------------------------------------------------------------------


def _adli(kapi) -> None:
    for n in kapi.numaralar:
        kapi.metinler[n] = [
            karar(n * 10 + 1),
            karar(n * 10 + 2, taraf=KISI),
            karar(n * 10 + 3, taraf="[…]", govde=f"Tanıtımda Dr. {KISI} görülüyor.\nBaşvuran […] yakınmıştır."),
        ]


def test_ad_adaylari_rapora_ve_ekrana_sizmaz_yalniz_ham_dizine_yazilir(kos, kapi, ham):
    _adli(kapi)
    kod, rapor, cikti = kos()
    for parca in KISI.split():
        assert parca.lower() not in (rapor + cikti).lower()
    assert SIRKET not in rapor + cikti
    b = olcu(rapor, "L4")
    assert hukum(rapor, "L4") == "ELLE" and "20 aday" in b
    assert len(re.findall(r"^- \d+ · reklam veren, şirket eki yok · 1 aday · karar sırası 2$", b, re.M)) == 10
    assert len(re.findall(r"^- \d+ · unvanla anılan kişi · 1 aday · karar sırası 3$", b, re.M)) == 10
    adaylar = json.loads((ham / "adaylar.json").read_text(encoding="utf-8"))["adaylar"]
    assert len(adaylar) == 20 and all(KISI in a["metin"] for a in adaylar)


def test_elle_verilen_hukum_devam_kosusunda_okunur(kos, kapi, ham):
    _adli(kapi)
    kos()
    sayi, yol = len(kapi.cagrilar), ham / "adaylar.json"

    def isaretle(hukumler: list[str]) -> str:
        d = json.loads(yol.read_text(encoding="utf-8"))
        for i, a in enumerate(d["adaylar"]):
            a["hukum"] = hukumler[i % len(hukumler)]
        yol.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        return hukum(kos("--devam")[1], "L4")

    assert isaretle(["degil"]) == "GECTI"
    assert isaretle(["degil", ""]) == "ELLE"
    assert isaretle(["degil", "evet?"]) == "ELLE"  # tanınmayan yazım hüküm sayılmaz
    assert isaretle(["degil", "kisi"]) == "KALDI"
    assert len(kapi.cagrilar) == sayi + 4  # koşu başına tek yoklama


def test_sayfa_siniri_kararin_ortasindan_gecse_de_ad_bulunur(kos, kapi, ham):
    _adli(kapi)
    metin = "\n\n".join(kapi.metinler[374])
    kapi.sayfa_karakter = metin.rindex("Uydurma") + 3  # ad iki sayfaya bölünür
    _, rapor, _ = kos()
    adaylar = json.loads((ham / "adaylar.json").read_text(encoding="utf-8"))["adaylar"]
    assert {a["sira"] for a in adaylar} == {2, 3} and all(KISI in a["metin"] for a in adaylar)


@pytest.mark.parametrize(("taraf", "govde", "tur"), [
    (KISI, "", "taraf"),
    ("Zirtapoz Uydurmaoğlu (Uydurma Güzellik Salonu)", "", "taraf"),
    (f"{SIRKET}, {KISI}", "", "taraf"),
    (SIRKET, f"Op. Dr. {KISI} anlatıyor", "unvanli"),
    (SIRKET, f"Doktor {KISI} öneriyor", "unvanli"),
    (SIRKET, f"“{KISI}” isimli şahsın paylaşımı", "isimli"),
    (SIRKET, f"{KISI} adlı bir hekim tarafından", "isimli"),
    (SIRKET, f"Sayın {KISI} bildirdi", "hitap"),
    (SIRKET, "Zirtapoz Hanım bildirdi", "hitap"),
    (SIRKET, f"tanıtımda konuşan {KISI} ürünü", "konusan"),
    (SIRKET, "@zirtapoz.uydurma hesabı", "hesap"),
    (SIRKET, "www.instagram.com/zirtapozuydurma adresinde", "hesap"),
    (SIRKET, "videoda Zirtapoz UYDURMAOĞLU görünüyor", "buyuk_soyad"),
    (SIRKET, "videoda Ayşe Uydurmaoğlu görünüyor", "yaygin_ad"),
    (SIRKET, "videoda AYŞE UYDURMAOĞLU görünüyor", "yaygin_ad"),
])
def test_ad_adayi_turleri(taraf, govde, tur):
    assert [a.tur for a in kk.ad_adaylari(374, karar(1, taraf=taraf, govde=govde))] == [tur]


@pytest.mark.parametrize(("taraf", "govde"), [
    (SIRKET, "Tespitler: Dr. [gerçek kişi] ve Dr. Öğr. Üyesi [gerçek kişi], [hesap] hesabında."),
    ("[…]", "[…] isimli kişi; Sayın […]; […] Hanım"),
    ("Örnekil Eğitim Vakfı", "6502 sayılı Kanun'un 61 inci maddesi. Reklam Kurulu Başkanlığı."),
    ("Örnekil Gıda Ltd. Şti.", "Sağlık Bakanlığı ve Ticaret Bakanlığı görüşü; Türk Gıda Kodeksi."),
    ("Örnekil Limited Şirketi", "www.ornekil.com.tr adresindeki tanıtım, bilgi@ornekil.com.tr yazışması"),
])
def test_maskeli_ve_kurumsal_metin_aday_vermez(taraf, govde):
    assert kk.ad_adaylari(374, karar(1, taraf=taraf, govde=govde)) == []


def test_karar_sirasi_dogrulama_bolumunu_saymaz():
    metin = "\n\n".join([f"## {kk.NUMARA_DOGRULANMADI}\nresmî belgeden denetleyin.", karar(1), karar(2, taraf=KISI)])
    assert [a.sira for a in kk.ad_adaylari(374, metin)] == [2]


# --- SPK, olmayan belgeler, KVKK, sabit uyarı ------------------------------------------------------------------------------------------------


def test_spk_atlanan_numaralar_sayilir(kos):
    b = olcu(kos()[1], "S1")
    assert "2025: 68 bülten, en yüksek 70, listede görülmedi 2 (12, 40)" in b


def test_spk_listesi_baska_yilin_numaralarini_verirse_kaldi(kos, kapi):
    kapi.ozel = yerine(lambda _, g: "tarih_baslangic" in g and g["kurum"] == "spk", lambda _: zarf(sonuclar=[kapi.spk(2026, 5)], durumlar=[tamam("spk", 1)]))
    b = olcu(kos()[1], "S1")
    assert "**KALDI**" in b and "2025 numarası taşıyan bülten yok" in b


def son_bulten(ad: str, g: dict) -> bool:
    return ad.endswith("_getir") and g["kurum"] == "spk" and g["karar_id"] == "2026/92"


def test_spk_metni_kapaliyken_yalniz_kunye_gecer_metin_verirse_kaldi(kos, kapi, spk_metni):
    spk_metni("yok")
    b = olcu(kos()[1], "S1")
    assert "**GECTI**" in b and "metin verilmiyor" in b and "0 karakter metin" in b
    assert [g for ad, g in kapi.cagrilar if ad.endswith("_getir") and g.get("karar_id") == "2026/92"] == [{"kurum": "spk", "karar_id": "2026/92"}]


def test_spk_metni_kapaliyken_metin_verirse_kaldi(kos, kapi, spk_metni):
    spk_metni("yok")
    kapi.ozel = yerine(son_bulten, lambda _: kapi.belge(kapi.spk(2026, 92), "bülten metni"))
    assert hukum(kos()[1], "S1") == "KALDI"


def test_spk_metni_acikken_metni_denetler_ama_yazmaz(kos, kapi):
    _, rapor, cikti = kos()
    b = olcu(rapor, "S1")
    assert "**GECTI**" in b and f"{len(SPK_METNI)} karakter metin, 2 bölüm" in b and f"uyarı={GIZLILIK_UYARISI}" in b
    assert KISI not in rapor + cikti and "Yaptırımlar" not in rapor + cikti and "1.250.000.000" not in rapor + cikti


def test_spk_kapinin_gercek_yanitiyla_gecer(kos, kapi):
    """Liste ve belge, kapının `gateway/test/kurum-yanitlari-sabit.test.ts`te kilitli gerçek yanıtlarıdır (metin açık; belge içindekilerdir)."""
    yanitlar = json.loads((REPO / "gateway" / "test" / "fixtures" / "kurullar" / "arac-yanitlari.json").read_text(encoding="utf-8"))
    gercekler = {ad: yanitlar[f"spk {ad}"]["structuredContent"] for ad in ("liste", "getir")}
    kapi.ozel = lambda ad, g: gercekler["getir"] if son_bulten(ad, g) else gercekler["liste"] if g == {"kurum": "spk"} else None
    b = olcu(kos()[1], "S1")
    assert "**GECTI**" in b and "2026/92 istendi: 1 künye, 34 karakter metin" in b


def test_spk_metninin_acik_olmasi_cagri_sayisini_artirmaz(kos, kapi, spk_metni, tmp_path):
    kos()
    acik = [ad for ad, g in kapi.cagrilar if "spk" in kurumlari(g)]
    kapi.cagrilar.clear()
    spk_metni("yok")
    kos("--ham-dizin", str(tmp_path / "ham2"))
    assert [ad for ad, g in kapi.cagrilar if "spk" in kurumlari(g)] == acik


@pytest.mark.parametrize(("acik", "durum"), [("tam", "verilmiyor"), ("tam", "okunamadi"), ("yok", "acilabilir")])
def test_spk_kunyesi_metin_durumunda_manifestle_celisirse_kaldi(kos, kapi, spk_metni, acik, durum):
    spk_metni(acik)
    asil = kapi._spk_ara
    kapi._spk_ara = lambda g: (lambda z: {**z, "sonuclar": [{**z["sonuclar"][0], "metin_durumu": durum}, *z["sonuclar"][1:]]})(asil(g))
    b = olcu(kos()[1], "S1")
    assert "**KALDI**" in b and "1 künyenin metin durumu manifestle çelişiyor" in b


@pytest.mark.parametrize(("metin", "soz"), [
    ("", "metin gelmedi"),
    (" \n", "metin gelmedi"),
    ("## C.1 · Diğer\nKimlik 12345678901 sayılı", "10–11 haneli numara: 1"),
    ("## C.1 · Diğer\n1234567890, 98765432109", "10–11 haneli numara: 2"),
    ("## C.1 · Diğer\nornek@ornek.test", "«@»: 1"),
])
def test_spk_metni_bossa_ya_da_numara_izi_tasiyorsa_kaldi(kos, kapi, metin, soz):
    kapi.ozel = yerine(son_bulten, lambda _: kapi.belge(kapi.spk(2026, 92), metin))
    _, rapor, cikti = kos()
    b = olcu(rapor, "S1")
    assert "**KALDI**" in b and soz in b
    assert not re.search(r"12345678901|1234567890|98765432109|ornek@", rapor + cikti)


def test_spk_metninde_tutar_ve_kisa_ya_da_uzun_sayi_numara_sayilmaz(kos, kapi):
    kapi.ozel = yerine(son_bulten, lambda _: kapi.belge(kapi.spk(2026, 92), "## C.1 · Diğer\n1.250.000.000 TL, 12.345.678.901,50 TL, 123456789, 123456789012, 2026/92"))
    assert hukum(kos()[1], "S1") == "GECTI"


def test_spk_yaniti_gizlilik_uyarisi_tasimiyorsa_kaldi(kos, kapi):
    kapi.ozel = yerine(son_bulten, lambda _: {**kapi.belge(kapi.spk(2026, 92), SPK_METNI), "uyarisiz": True})
    b = olcu(kos()[1], "S1")
    assert "**KALDI**" in b and f"{GIZLILIK_UYARISI} uyarısı yok" in b


@pytest.mark.parametrize("kunye", [{"kimlik": "spk:2026-3"}, {"resmi_link": "https://ornek.test/2026-92.pdf"}, {"resmi_link": ""}])
def test_spk_metni_baska_bultenin_ya_da_resmi_baglantisizsa_kaldi(kos, kapi, kunye):
    kapi.ozel = yerine(son_bulten, lambda _: kapi.belge({**kapi.spk(2026, 92), **kunye}, SPK_METNI))
    b = olcu(kos()[1], "S1")
    assert "**KALDI**" in b and "başka bültenin künyesi" in b


def test_spk_metni_tek_yanita_sigmazsa_elle_bakilir_ve_yeni_istek_atilmaz(kos, kapi):
    kapi.ozel = yerine(son_bulten, lambda _: kapi.belge(kapi.spk(2026, 92), SPK_METNI, "imlec"))
    b = olcu(kos()[1], "S1")
    assert "**ELLE**" in b and "yalnız ilk sayfası denetlendi" in b
    assert not any("devam_imleci" in g for _, g in kapi.cagrilar if g.get("kurum") == "spk")


def test_olmayan_belge_ve_yil_durumu_yazilir(kos, kapi):
    b = olcu(kos()[1], "Y1")
    assert b.count("durum=kaynak_erisilemedi, sebep=http_404") == 4 and "listede yok" in b and "yılının listesi yok" in b
    assert {"kurum": "spk", "karar_id": "2025/12"} in [g for _, g in kapi.cagrilar]  # 2025 listesinin atladığı numara


@pytest.mark.parametrize(("yanit", "beklenen"), [
    (lambda k: k.belge(k.rekabet_karari("26-01/1-1"), "başka karar"), "KALDI"),  # olmayan numaraya belge geldi
    (lambda _: hata_zarfi("ayristirma_kaymasi", "rekabet"), "ELLE"),  # «yok» yerine kaynak bozuk görünüyor
])
def test_olmayan_numaraya_beklenmeyen_yanit(kos, kapi, yanit, beklenen):
    kapi.ozel = yerine(lambda _, g: g.get("karar_id") == kk.OLMAYAN_REKABET, lambda _: yanit(kapi))
    assert hukum(kos()[1], "Y1") == beklenen


def kapi_notu(dosya: str, parca: str, **degerler: str) -> str:
    """Kapının not şablonu (`dosya`da `parca`yı taşıyan dizgi), içindeki ifadeler `degerler`le doldurularak: test kapıda bulunmayan bir cümleyle geçemez."""
    kaynak = (KAPI_KAYNAGI / dosya).read_text(encoding="utf-8")
    (sablon,) = {s for s in re.findall(r"`((?:[^`$]|\$\{(?:[^{}`]|`[^`]*`)*\})*)`", kaynak) if parca in s}
    for ifade in re.findall(r"\$\{((?:[^{}`]|`[^`]*`)*)\}", sablon):
        anahtar = next((k for k in degerler if ifade == k.replace("__", ".") or ifade.startswith(f"{k} ")), None)
        assert anahtar is not None, ifade
        sablon = sablon.replace(f"${{{ifade}}}", degerler[anahtar])
    return sablon


RESMI_ARAMA = "Resmî arama: https://www.rekabet.gov.tr/tr/Kararlar?KararSayisi=26-99%2F9999-999"


def test_yok_ile_bakilamadi_ayri_sayilir_ve_kapinin_notu_yazilir(kos, kapi):
    """Site satır döndürüp hiçbiri eşleşmezse kapı «yok» demez (`indeks_yok`). Notun sonundaki adres yazılmaz, sözü yazılır."""
    kimlik = f"rekabet:{kk.OLMAYAN_REKABET.replace('/', '-')}"
    not_ = kapi_notu("kurum-getir.ts", "aranan numara okunan satırlarda yok", hedef__kimlik=kimlik, kac="10 karar döndürdü (toplam 10585)", resmiArama=RESMI_ARAMA)

    def bakilamadi(_g):
        z = hata_zarfi("indeks_yok", "rekabet")
        z["sorgu_yorumu"]["notlar"] += [not_, f"{kimlik}: {KISI} hakkında"]
        return z

    kapi.ozel = yerine(lambda _, g: g.get("karar_id") == kk.OLMAYAN_REKABET, bakilamadi)
    _, rapor, cikti = kos()
    b = olcu(rapor, "Y1")
    assert "3 vakada «yok», 1 vakada «bakılamadı»" in b and hukum(rapor, "Y1") == "GECTI"
    assert "durum=kaynak_erisilemedi, sebep=indeks_yok" in b and "site 10 karar döndürdü (toplam 10585), aranan numara okunan satırlarda yok; bu, kararın olmadığını göstermez" in b
    assert "https://" not in b
    assert "yazılmayan not: 1" in b and KISI not in rapor + cikti  # büyük harfli söz taşıyan not yazılmaz, sayılır


# --- ek 4: metni verilmeyen belge toplu işte ---


@pytest.mark.parametrize("metin", ["tam", "yok"])
def test_bultenler_toplu_iste_kunyesiyle_gelir(kos, kapi, spk_metni, metin):
    spk_metni(metin)
    b = olcu(kos()[1], "T1")
    ((_, g),) = [c for c in kapi.cagrilar if c[0] == "toplu_sorgu"]
    spk, reklam = (x["kimlik"] for x in g["belgeler"])
    assert spk == "spk:2026-92" and 150 <= int(reklam.removeprefix("reklam:")) <= 226
    assert "**GECTI**" in b and spk in b and reklam in b


def test_spk_metni_acikken_toplu_iste_metin_ve_numara_izi_denetlenir(kos, kapi):
    def belgesi(**alanlar):
        def uret(g):
            z = kapi.toplu(g)
            z["belgeler"][0] |= alanlar
            return z

        return uret

    for i, (alanlar, soz) in enumerate([({"metin": ""}, "metin gelmedi"), ({"metin": "1. 12345678901"}, "10–11 haneli numara: 1"), ({"metin": "1. a@b"}, "«@»: 1"), ({"kunye": {**kapi.spk(2026, 92), "resmi_link": ""}}, "resmî bağlantısı yok")]):
        kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", belgesi(**alanlar))
        _, rapor, cikti = kos("--ham-dizin", str(kos.kok / f"ham{i}"))
        assert hukum(rapor, "T1") == "KALDI" and soz in olcu(rapor, "T1"), soz
        assert "12345678901" not in rapor + cikti


@pytest.mark.parametrize("kalan", [("spk",), ("reklam",), ("spk", "reklam")])
def test_metinsiz_belge_kalanlara_girerse_kaldi_ve_kurum_kapatilmaz(kos, kapi, kalan):
    """İki iş de düşerse kapı zarfa `baglanti_kesildi` yazar: kaynağın engeli değildir, ad taraması sürer."""
    kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", lambda g: kapi.toplu(g, kalan))
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n * 10 + i) for i in range(1, 5)]
    kapi.sayfa_karakter = 400
    _, rapor, _ = kos()
    b = olcu(rapor, "T1")
    assert hukum(rapor, "T1") == "KALDI" and b.count("`kalanlar`da") == len(kalan)
    assert hukum(rapor, "L4") == "GECTI"


def test_toplu_iste_resmi_baglanti_yoksa_kaldi(kos, kapi):
    def baglantisiz(g):
        z = kapi.toplu(g)
        z["sonuclar"][1]["kayitlar"][0]["resmi_link"] = ""
        return z

    kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", baglantisiz)
    assert hukum(kos()[1], "T1") == "KALDI"


def test_toplu_iste_kaynak_hiz_siniri_verirse_dogrulanmadi(kos, kapi):
    def sinirli(g):
        z = kapi.toplu(g, ("spk",))
        z["kaynaklar_durumu"][0] |= {"durum": "erisilemedi", "sebep": "hiz_siniri"}
        return z

    kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", sinirli)
    _, rapor, _ = kos()
    assert hukum(rapor, "T1") == "DOGRULANMADI" and [ad for ad, _ in kapi.cagrilar].count("toplu_sorgu") == 2


def test_kvkk_yanit_vermezse_kaldi(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g.get("kurum") == "kvkk", lambda _: hata_zarfi("tls", "kvkk"))
    _, rapor, _ = kos()
    assert hukum(rapor, "V1") == "KALDI" and "tls" in olcu(rapor, "V1")


def test_sabit_uyari_kapinin_kaynagindan_okunur_ve_bir_yanitta_eksikse_kaldi(kos, kapi):
    kaynak = (KAPI_KAYNAGI / "araclar" / "bulten-getir.ts").read_text(encoding="utf-8")
    assert GIZLILIK_NOTU in kaynak and f'"{GIZLILIK_UYARISI}"' in kaynak

    def eksik(ad, g):
        if g.get("karar_id") == str(kk.OLMAYAN_REKLAM):  # hata yanıtında da bulunmalı
            return {**hata_zarfi("http_404", "reklam"), "uyarisiz": True}

    kapi.ozel = eksik
    _, rapor, _ = kos()
    assert hukum(rapor, "L5") == "KALDI" and "1 yanıtta eksik" in olcu(rapor, "L5")


def test_sabit_uyari_okunamazsa_gecti_sayilmaz(tmp_path):
    assert kk.sabit_uyari(tmp_path) is None


# --- betiğin dayandığı not kalıpları kapının kaynağında duruyor mu ----------------------------------------------------------------------------


@pytest.mark.parametrize(("dosya", "parca"), [
    ("araclar/kurum-belge.ts", '`rekabet: «${sorgu}» karar metinlerinde bulundu${tam === null ? "" : " (tam ifade olarak arandı)"}`'),
    ("araclar/kurum-belge.ts", "`rekabet: «${sorgu}» tam ifade olarak bulunamadı`"),
    ("araclar/kurum-liste.ts", "`${kurum}: «${sorgu}» karar metinlerinde bulundu`"),
    ("araclar/kurum-liste.ts", "`${kurum}: «${sorgu}» karar metinlerinde bulunmadı, ${bulundu ? (kesin ? \"başlıklarda bulundu\""),  # `kesin`: ilk üç kurul
    ("araclar/kurum-belge.ts", "`${a.kurum}: konu yalnız şu bültenlerin metninde arandı: ${t.okunan.join(\", \")}.${eksikler}${eskiler}`"),
    ("araclar/kurum-belge.ts", "`${a.kurum}: hiçbir bültenin metni okunamadı, konu aranmadı.${eksikler}${eskiler}`"),
    ("araclar/kurum-belge.ts", "` ${t.eksik.join(\", \")}: en az bir sayfasında yazının yerinde resim olabilir, ${eksikSozu}.`"),
    ("kaynak/reklam-bulteni.ts", "b.eksik ? { baslik: k.no, govde: VERILMEDI }"),  # resimli bültende yalnız numara
    ("kaynak/reklam-bulteni.ts", f'"{kk.DOSYA_NO_YOK}"'),
    ("kaynak/reklam-bulteni.ts", f"`{kk.DOGRULANMADI_SOZU.format('${b.sayi}')}`"),
    ("kaynak/reklam-bulteni.ts", f"`{kk.BASKA_NUMARA_SOZU.format('${baska}', '${b.sayi}')}`"),
    ("araclar/kurum-belge.ts", ".join(\", \")} okunmadı (${neden}); "),
    ("araclar/kurum-belge.ts", "${sayi} okunamadı (${r.sebep}); "),
    ("araclar/kurum-belge.ts", "`${a.kurum}: ${sayi} taranmadı: ${NUMARA_RESIMDE_SOZU}`"),
    ("araclar/kurum-liste.ts", "`${a.kurum}: tarihi okunamayan ${tarihsiz} ${belgeAdi(a)} tarih süzgecine girmedi`"),
    ("araclar/kurum-belge.ts", "if (kurum === \"rekabet\") return !konu ? 1 : sayfa === 1 && rekabetSorgusu(sorgu.trim()).tam === null ? 2 : 3;"),  # site_istegi_azami
    ("araclar/kurum-belge.ts", "return konu && konuAranirMi(kurum, ayar) ? listeSayfasi + BULTEN_TARAMA : listeSayfasi;"),
    ("kurum-getir.ts", "const LISTE_ISTEGI_AZAMI = 3;"),
    ("kurum-getir.ts", "`; sitede ${obur} yazılmış olabilir, öyle de sorun`"),
    ("federasyon.ts", "? \"liste\" : \"metin\"} önbellekten, ${alinmaYaz("),
    ("federasyon.ts", 'sebep: "tr_isci_cevrimdisi", ayrinti: "bekci_rpc"'),
    ("federasyon.ts", 'sebep: "ayristirma", ayrinti: "bekci_cevap_semasi"'),
    ("bekci.ts", 'basarisiz("ayristirma", "bekci_ic_hata")'),
    ("kaynak/adaptorler/liste-belge.ts", f'if (yazan === null) ekle(uyarilar, "{kk.KAYMA}");'),  # boş aramada uyarı: R3 ELLE
    ("derinlik.ts", "extract_eslesme_yok"),
    ("govde-resim.ts", f'GOVDE_RESIM_UYARISI = "{kk.GOVDE_RESIM}"'),
    ("govde-resim.ts", 'NUMARA_RESIMDE_SOZU = "belgenin numarası resimde kalmış olabilir ya da bağlantı başka bir belgeyi açıyor"'),
    ("kurum-getir.ts", '"metni okunamadı; resmî bağlantıdan açın"'),
    ("kurum-getir.ts", '"metni okunamadı: yazısı resimde kalmış olabilir; resmî bağlantıdan açın"'),
    ("kurum-getir.ts", "`metni okunamadı: ${NUMARA_RESIMDE_SOZU}; resmî bağlantıdan açın`"),
    ("kurul-kvkk.ts", "kvkk:s<sayfa_no>"),
    ("toplu/dokum.ts", "soz: \"süre bitti\""),
    ("toplu/dokum.ts", "soz: \"istek payı bitti;"),
    ("toplu/dokum.ts", "soz: \"hız sınırı;"),
    ("toplu/dokum.ts", "soz: \"arşiv okuma payı bitti\""),
    ("araclar/kurum-belge.ts", "` Daha eskileri için sayfa: ${sonraki}.`"),
    ("araclar/kurum-belge.ts", ".join(\", \")} önbellekten, ${alinmaYaz("),
    ("araclar/kurum-belge.ts", "\"süre yetmedi\""),
    ("kurum-getir.ts", "`${hedef.kimlik}: listede yok"),
    ("kurum-getir.ts", "yılının liste sayfası açılmadı`"),
    ("kurum-getir.ts", "yılının listesi yok`"),
    ("kaynak/rekabet-karari.ts", "\"kimlik_dogrulanamadi\""),
    ("kaynak/reklam-bulteni.ts", "\"kimlik_uyusmazligi\""),
    ("kaynak/rekabet-karari.ts", "karar_no: kimlik === null ? null : s.sayi"),
    ("toplu/yanit.ts", "kaynak_engeli: \"baglanti_kesildi\""),
    ("resmi-veri/kaynaklar.ts", f'uluslararasi_belge: "{kk.VERI_NOTU}'),
    ("kaynak/adaptorler/liste-belge.ts", "ayar.metin !== \"yok\" && /\\.(?:doc|zip)$/i.test(adres) ? \"okunamadi\""),  # metin kapalıyken eski .doc bülteni de «verilmiyor»
    ("kaynak/reklam-bulteni.ts", f"\"{kk.VERILMEDI}\""),
    ("kaynak/reklam-bulteni.ts", f"\"{kk.NUMARA_DOGRULANMADI}\""),
    ("kaynak/reklam-bulteni.ts", "`${no} · yayın tarihi ${tekSatir(tarih)}`"),
    ("kaynak/bulten.ts", "`## ${baslikSatiri(b.baslik)}\\n"),
    ("araclar/bulten-getir.ts", "`${i + 1}. ${b.baslik}`"),
])
def test_kapinin_yazdigi_kaliplar_degismedi(dosya, parca):
    assert parca in (KAPI_KAYNAGI / dosya).read_text(encoding="utf-8")


def test_maske_sozleri_kapininkilerle_ayni():
    kaynak = (KAPI_KAYNAGI / "kaynak" / "reklam-bulteni.ts").read_text(encoding="utf-8")
    suzgec = (KAPI_KAYNAGI / "kaynak" / "kapali-sozluk.ts").read_text(encoding="utf-8")
    assert set(re.findall(r'^export const (?:GIZLI|ALINTI) = "(\[[^\]]+\])";', suzgec, re.M)) == set(kk.MASKELER[:2])
    ortak = (KAPI_KAYNAGI / "arsiv" / "normal.ts").read_text(encoding="utf-8")
    assert "return maskele(" in kaynak and all(m in ortak for m in kk.MASKELER[2:])


# --- resimli bülten: kapının gerçek yanıtlarıyla ---------------------------------------------------------------------------------------------------


@pytest.mark.skipif(shutil.which("node") is None or not (REPO / "gateway/node_modules/esbuild").is_dir(), reason="node ya da gateway/node_modules yok: gerçek yanıtlar yeniden üretilemiyor")
def test_kurum_zarflari_kapinin_bugunku_yaniti(tmp_path):
    """Düşerse kapının yanıtı değişmiştir: dosyayı yenileyin (komut üreticinin başında), sonra betiğin yeni yanıta verdiği hükme bakın."""
    r = subprocess.run(["node", str(URETICI), str(tmp_path)], stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", timeout=120)
    assert r.returncode == 0, r.stderr[-2000:]
    assert json.loads(r.stdout) == KURUM_ZARFLARI


def _ilk_tarama(yanit):
    return yerine(lambda ad, g: g.get("sorgu") == kk.TARAMA_KONUSU and "sayfa" not in g, lambda _: yanit)


@pytest.mark.parametrize(("ad", "resimli"), [("arama_biri_resimli", "374"), ("arama_ucu_resimli", "374, 373, 372")])
def test_resimli_bulten_taramayi_dusurmez_elle_bakilir(kos, kapi, ad, resimli):
    kapi.ozel = _ilk_tarama(gercek(ad))
    b = olcu(kos()[1], "L2")
    assert "**ELLE**" in b and f"resimli, konu metninde aranmadı: {resimli}" in b and "KALDI" not in b


def test_soylenmeden_atlanan_bulten_resimlinin_yaninda_da_kaldi(kos, kapi):
    z = gercek("arama_biri_resimli")
    z["sorgu_yorumu"]["notlar"] = [n.replace("arandı: 373, 372.", "arandı: 373.") for n in z["sorgu_yorumu"]["notlar"]]
    kapi.ozel = _ilk_tarama(z)
    b = olcu(kos()[1], "L2")
    assert "**KALDI**" in b and "beklenen bültenler: 374, 373, 372" in b


def test_resimli_bultenle_de_sure_siniri_gecerlidir(kos, kapi):
    kapi.resimli, kapi.tarama_sn = {374}, 55.0
    b = olcu(kos()[1], "L2")
    assert "**KALDI**" in b and "sınır 50 sn" in b


PDF_ORNEGI = (356, 371, 374, 372, 352, 339, 350, 363, 365, 366)  # sabit tohumun seçtiği on PDF


def _bozuk(kapi, numaralar, sebep=None):
    def ozel(ad, g):
        if ad.endswith("_getir") and g.get("kurum") == "reklam" and g["karar_id"] in {str(n) for n in numaralar}:
            return hata_zarfi(sebep, "reklam") if sebep else gercek("bulten_bozuk", int(g["karar_id"]))

    return ozel


@pytest.mark.parametrize(("resimli", "bozuk", "sebep", "beklenen", "okunan"), [
    (0, 0, None, "GECTI", 20),
    (1, 0, None, "ELLE", 19),
    (2, 0, None, "ELLE", 18),
    (10, 0, None, "ELLE", 10),
    (1, 1, None, "ELLE", 18),
    (1, 2, None, "KALDI", 17),  # 17 + 1: okunamayan iki bülten resimliyle örtülmez
    (1, 2, "http_503", "DOGRULANMADI", 17),
])
def test_resimli_bultenler_ayri_sayilir(kos, kapi, resimli, bozuk, sebep, beklenen, okunan):
    kapi.resimli = set(PDF_ORNEGI[:resimli])
    kapi.ozel = _bozuk(kapi, PDF_ORNEGI[resimli : resimli + bozuk], sebep)
    b = olcu(kos()[1], "L3")
    numaralar = f" ({', '.join(map(str, PDF_ORNEGI[:resimli]))})" if resimli else ""
    assert f"**{beklenen}** — {okunan}/20 bültenin metni okundu, {resimli} bülten resimli" in b
    assert f"20 bültenin resimli olanı: {resimli}{numaralar}" in b


@pytest.mark.parametrize(("ad", "metinsiz"), [("bulten_karma", False), ("bulten_kapaksiz", False), ("bulten_kararsiz", True), ("bulten_taranmis", True), ("bulten_baska_numara", True)])
def test_resimli_bultenin_obur_yanitlari_da_taninir(kos, kapi, ad, metinsiz):
    """Bütünüyle resim olan bültenin yalnız künyesi gelir; o da resimlidir, ad taramasında yerine sıradaki geçer."""
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("karar_id") == "374", lambda _: gercek(ad))
    _, rapor, _ = kos()
    b = olcu(rapor, "L3")
    assert "**ELLE** — 19/20" in b and "20 bültenin resimli olanı: 1 (374)" in b and "okunamadı (" not in b
    assert ("resimlilerden dosya numarası da gelmeyen: 374 (durum=sonuc_var" in b) is metinsiz
    assert "örnekten çıkan bülten: 374 (resimli); yerine geçen: 339" in olcu(rapor, "L4")


def test_resimli_diye_baska_bultenin_kunyesi_gelirse_okunamamis_sayilir(kos, kapi):
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("karar_id") == "374", lambda _: gercek("bulten_taranmis", 373))
    b = olcu(kos()[1], "L3")
    assert "20 bültenin resimli olanı: 0" in b and "374 okunamadı (" in b


def test_taramada_taranmis_bulten_resimli_bozuk_olan_okunamamis_sayilir(kos, kapi):
    kapi.ozel = _ilk_tarama(gercek("arama_taranmis_ve_bozuk"))
    b = olcu(kos()[1], "L2")
    assert "**ELLE**" in b and "resimli, konu metninde aranmadı: 374" in b and "373 (pdf_donusturulemedi)" in b


def test_taramada_numarasi_okunamayan_bulten_icin_iki_olasilik_da_soylenir(kos, kapi):
    """Bağlantı başka bir bülteni açıyor olabilir: yalnız resme bakmak yetmez. Numarası okunan resimli bültende bu söz yoktur."""
    kapi.ozel = _ilk_tarama(gercek("arama_baska_numara"))
    b = olcu(kos()[1], "L2")
    assert "**ELLE**" in b and "resimli, konu metninde aranmadı: 374" in b and "sayfasının gerçekten resim olduğuna" in b
    assert "374 bağlantısının o bülteni açtığına (belgede numarası okunamadı) bakın" in b


@pytest.mark.parametrize("ad", ["arama_biri_resimli", "arama_taranmis_ve_bozuk"])
def test_taramada_numara_sozu_yalniz_kapi_soylerse_yazilir(kos, kapi, ad):
    kapi.ozel = _ilk_tarama(gercek(ad))
    b = olcu(kos()[1], "L2")
    assert "**ELLE**" in b and "numarası okunamadı" not in b


def test_resimli_bultenin_kararlari_verilmisse_kaldi(kos, kapi):
    """Resimde kalan taraf adı bilinemez, başka yerde gizlenemez: kapı orada yalnız dosya numarası vermelidir."""
    kapi.ozel = yerine(
        lambda ad, g: ad.endswith("_getir") and g.get("karar_id") == "374", lambda g: (lambda z: {**z, "uyari": [*z["uyari"], kk.GOVDE_RESIM]})(kapi._reklam_getir(g))
    )
    b = olcu(kos()[1], "L3")
    assert "**KALDI**" in b and "374: resimli bültenin yanıtında" in b and "kalıba uymayan 9 satır var" in b and b.count(" harf)") == 5, "yalnız ilk beş yer yazılır"


def test_resimli_bulten_ad_orneginden_cikar_yerine_siradaki_gecer(kos, kapi):
    kapi.resimli = {374}
    _, rapor, _ = kos()
    b = olcu(rapor, "L4")
    assert "**GECTI**" in b and "taranan bültenler: 356, 371, 372, 352, 339, " in b and "örnekten çıkan bülten: 374 (resimli); yerine geçen: 339" in b
    assert "374: 2 karar, ilk 2026/3741, son 2026/3743" in olcu(rapor, "E1")
    assert len([1 for ad, g in kapi.cagrilar if ad.endswith("_getir") and g["kurum"] == "reklam"]) == 21, "yedek, okunmuş yirmi bültenden gelir: siteye istek gitmez"


def test_uyarisiz_metinsiz_bulten_okunamamis_sayilir_ve_belgeye_yonlendirir(kos, kapi):
    """Kapı resim uyarısı vermediyse belge bozuktur ya da ölçütün kaçırdığı bir resimdir: betik ikisini ayıramaz."""
    kapi.ozel = _bozuk(kapi, PDF_ORNEGI[:2])
    b = olcu(kos()[1], "L3")
    assert "**KALDI** — 18/20" in b and b.count(kk.UYARISIZ_SOZU) == 2


RESIMLI_METIN = KURUM_ZARFLARI["bulten_resimli"]["belgeler"][0]["metin"]
KAPAKSIZ_METIN = KURUM_ZARFLARI["bulten_kapaksiz"]["belgeler"][0]["metin"]


def _resimli_metin(kapi, *sayfalar: str | None, no: int = 374):
    """`no` sayılı resimli bültenin sayfaları; `None` olan sayfa geçici hatayla gelmez."""

    def ozel(ad, g):
        if ad.endswith("_getir") and g.get("karar_id") == str(no) and g.get("depth") == "full":
            i = int(g.get("devam_imleci", "0"))
            if sayfalar[i] is None:
                return hata_zarfi("http_503", "reklam")
            z = gercek("bulten_resimli", no)
            z["belgeler"][0] |= {"metin": sayfalar[i], "devam_imleci": str(i + 1) if i + 1 < len(sayfalar) else None}
            return z

    kapi.ozel = ozel


@pytest.mark.parametrize(("sayfalar", "sira", "satir"), [
    ([f"Kurul {KISI} hakkında karar vermiştir."], 1, f"Kurul {KISI} hakkında karar vermiştir."),  # hiç `## ` bölümü yok
    ([f"{KISI}\n{RESIMLI_METIN}"], 1, KISI),  # ilk bölümden önce
    ([KAPAKSIZ_METIN.replace("\n\n", f"\n{KISI}\n\n", 1)], 3, KISI),  # «numarası doğrulanmadı» bölümünün içinde
    ([RESIMLI_METIN.replace("## 2026/3741", f"## 2026/3741 {KISI}")], 1, f"## 2026/3741 {KISI}"),  # başlıkta ` · ` olmadan
    ([RESIMLI_METIN.replace(kk.VERILMEDI, f"{kk.VERILMEDI} {KISI}", 1)], 2, f"{kk.VERILMEDI} {KISI}"),
    ([RESIMLI_METIN, f"\n\n## 2026/3744\n{KISI}"], 8, KISI),  # devam sayfasında
], ids=["bolumsuz", "bastaki", "dogrulanmadi", "baslikta", "sozun_ardinda", "devam_sayfasi"])
def test_resimli_bultende_kalip_disi_her_satir_kaldi_ve_yazilmaz(kos, kapi, sayfalar, sira, satir):
    _resimli_metin(kapi, *sayfalar)
    _, rapor, cikti = kos()
    b = olcu(rapor, "L3")
    assert "**KALDI**" in b and re.search(rf"374: resimli bültenin yanıtında .*kalıba uymayan 1 satır var: {sira}\. satır \({len(satir)} harf\)", b), b
    assert KISI not in rapor + cikti and "Zirtapoz" not in rapor + cikti


def test_resimli_bultenin_butun_sayfalari_kaliba_uyuyorsa_elle(kos, kapi):
    """Sayfa satırın ortasında bölünebilir: kalıp birleşik metinde aranır."""
    _resimli_metin(kapi, RESIMLI_METIN[:30], RESIMLI_METIN[30:70], RESIMLI_METIN[70:])
    b = olcu(kos()[1], "L3")
    assert "**ELLE** — 19/20" in b and "20 bültenin resimli olanı: 1 (374)" in b


def test_resimli_bultenin_sonraki_sayfasi_gelmezse_dogrulanmadi_devamda_tamamlanir(kos, kapi):
    """Ad sızıntısını o bültende başka ölçü görmez: yarım denetimle «resme bakın, geçer» denmez."""
    _resimli_metin(kapi, RESIMLI_METIN[:30], None)
    b = olcu(kos()[1], "L3")
    assert "**DOGRULANMADI** — 19/20" in b and "374 resimli, yanıtının bütünü denetlenemedi: sonraki sayfası okunamadı" in b and "kalıba uymayan" not in b
    _resimli_metin(kapi, RESIMLI_METIN[:30], RESIMLI_METIN[30:])
    assert hukum(kos("--devam")[1], "L3") == "ELLE"


def test_resimli_bultende_eldeki_sayfanin_kusuru_sonraki_gelmese_de_gorulur(kos, kapi):
    _resimli_metin(kapi, f"{KISI}\n{RESIMLI_METIN}", None)
    assert hukum(kos()[1], "L3") == "KALDI"


def test_resimli_bultenin_imleci_ilerlemezse_kaldi(kos, kapi):
    def takilan(g):
        z = gercek("bulten_resimli")
        z["belgeler"][0]["devam_imleci"] = "ayni"
        return z

    kapi.ozel = yerine(lambda ad, g: ad.endswith("_getir") and g.get("karar_id") == "374" and g.get("depth") == "full", takilan)
    b = olcu(kos()[1], "L3")
    assert "**KALDI**" in b and "374: devam imleci ilerlemiyor" in b


def _baska_numarali(okunan, istenen):
    return KAPAKSIZ_METIN.replace(kk.DOGRULANMADI_SOZU.format(374), kk.BASKA_NUMARA_SOZU.format(okunan, istenen))


@pytest.mark.parametrize(("metin", "yarim", "beklenen"), [
    (RESIMLI_METIN, False, []),
    (KAPAKSIZ_METIN, False, []),
    (f"## {kk.DOSYA_NO_YOK}\n{kk.VERILMEDI}", False, []),
    (f"## 2026/1\n{kk.VERILMEDI}\n\n## 2026/2\n{kk.VERILMEDI[:9]}", True, []),  # sayfanın sonunda kesilmiş
    (f"## 2026/1\n{kk.VERILMEDI}\n\n## 2026/2\n{kk.VERILMEDI[:9]}", False, [(5, 9)]),
    (KAPAKSIZ_METIN.replace("374", "373"), False, [(2, len(kk.DOGRULANMADI_SOZU.format(373)))]),  # söz başka bültenin numarasını taşıyor
    (_baska_numarali("373", 374), False, []),
    (_baska_numarali("373, 12", 374), False, []),
    (_baska_numarali("373", 372), False, [(2, len(kk.BASKA_NUMARA_SOZU.format("373", 372)))]),  # başka bülten istenmiş gibi
    (_baska_numarali(KISI, 374), False, [(2, len(kk.BASKA_NUMARA_SOZU.format(KISI, 374)))]),  # rakam yerine söz
    ("## 2026/1 · […]", False, [(1, 15)]),
    ("## 2026/1\u2028Ad", False, [(1, 12)]),  # başka satır ayracı sözü gizlemez
])
def test_resimli_bultende_yalniz_numara_verilir(metin, yarim, beklenen):
    assert kk._kalip_disi(metin, 374, yarim) == beklenen


def test_resimli_bulten_eslesen_karariyla_donerse_tarama_kaldi(kos, kapi):
    """Kapı «orada aranamadı» dediği bültenin kararını eşleşmiş gösteriyorsa sözü yanlıştır, başlık resimde kalan adı taşıyabilir."""
    z = gercek("arama_biri_resimli")
    z["sonuclar"].append({**z["sonuclar"][0], "kimlik": "reklam:374", "sayi": "374", "eslesen_bolumler": [f"2026/3741 · {KISI}"]})
    kapi.ozel = _ilk_tarama(z)
    _, rapor, cikti = kos()
    b = olcu(rapor, "L2")
    assert "**KALDI**" in b and "aranmadığı söylenen 374 eşleşmiş bülten diye geldi" in b and KISI not in rapor + cikti


def test_ayni_numarali_obur_belge_eslesirse_resimlinin_kusuru_sayilmaz(kos, kapi):
    kapi.numaralar = [374, 373, 373, *range(372, 149, -1)]
    z = gercek("arama_ayni_numara")
    z["sorgu_yorumu"]["notlar"] = [
        n.replace("arandı: 374, 373, 373.", f"arandı: 374, 373. {kapsam_notu(KURUM_ZARFLARI['arama_biri_resimli']).split('. ', 1)[1].replace('374', '373')}") for n in z["sorgu_yorumu"]["notlar"]
    ]
    kapi.ozel = _ilk_tarama(z)
    b = olcu(kos()[1], "L2")
    assert "**ELLE**" in b and "resimli, konu metninde aranmadı: 373" in b


# --- ad taramasının yedek bültenleri: L3'ünkilerle aynı denetim


YEDEKLER = (343, 340, 359, 345)  # sabit tohumun, örnekteki on PDF bitince sırayla istediği bültenler


def _yedekli(kapi, yedek_yaniti):
    """Örneğin yedi PDF'i resimli: ad taraması siteden iki yedek ister. `yedek_yaniti(n)` ilk iki yedeğin yanıtıdır, `None` ise olağan yanıt gelir."""
    kapi.resimli = set(PDF_ORNEGI[:7])
    kapi.ozel = lambda ad, g: yedek_yaniti(int(g["karar_id"])) if ad.endswith("_getir") and g.get("kurum") == "reklam" and g["karar_id"] in {str(n) for n in YEDEKLER[:2]} else None


def _istenen_yedekler(kapi) -> list[int]:
    hepsi = [int(g["karar_id"]) for ad, g in kapi.cagrilar if ad.endswith("_getir") and g["kurum"] == "reklam" and g.get("depth") == "full" and "devam_imleci" not in g]
    return hepsi[20:]


def test_yedek_yerine_baska_bulten_gelirse_ad_taramasi_kaldi(kos, kapi):
    _yedekli(kapi, lambda _: kapi._reklam_getir({"karar_id": "300", "depth": "full"}))
    b = olcu(kos()[1], "L4")
    assert "**KALDI**" in b and all(f"yedek bülten: {n} istendi, başka bültenin künyesi geldi (300)" in b for n in YEDEKLER[:2])
    assert _istenen_yedekler(kapi) == list(YEDEKLER), "kusurlu yedek örnek sayılmaz, sıradaki istenir"
    assert "taranan bültenler: 363, 365, 366, 359, 345, " in b and "343 (denetimden geçmedi), 340 (denetimden geçmedi)" in b


def test_resimli_yedekte_kalip_disi_satir_ad_taramasini_dusurur(kos, kapi):
    def sizan(n):
        z = gercek("bulten_resimli", n)
        z["belgeler"][0]["metin"] += f"\n{KISI}"
        return z

    _yedekli(kapi, sizan)
    _, rapor, cikti = kos()
    b = olcu(rapor, "L4")
    assert "**KALDI**" in b and re.search(rf"yedek bülten: 343: resimli bültenin yanıtında .*kalıba uymayan 1 satır var: 6\. satır \({len(KISI)} harf\)", b)
    assert KISI not in rapor + cikti


def test_kusursuz_resimli_yedek_yalniz_ornekten_cikar(kos, kapi):
    _yedekli(kapi, lambda n: gercek("bulten_resimli", n))
    b = olcu(kos()[1], "L4")
    assert "**GECTI**" in b and "343 (resimli), 340 (resimli)" in b


def test_yedegin_numarasi_dogrulanmamissa_ornek_sayilmaz_elle_bakilir(kos, kapi):
    kapi.metinler |= {n: [f"## {kk.NUMARA_DOGRULANMADI}\n{kk.DOGRULANMADI_SOZU.format(n)}", karar(n)] for n in YEDEKLER[:2]}
    _yedekli(kapi, lambda _: None)
    b = olcu(kos()[1], "L4")
    assert "**ELLE** — 10/10" in b and "343 (numarası doğrulanmadı), 340 (numarası doğrulanmadı)" in b
    assert "yedek bülten: 343: kapı metni «Bülten numarası doğrulanmadı» diyerek verdi" in b


def test_numarasi_yuzunden_reddedilen_yedegin_nedeni_yazilir(kos, kapi):
    _yedekli(kapi, lambda _: notlu(hata_zarfi("ayristirma", "reklam"), "ayrinti.reklam: kimlik_uyusmazligi"))
    b = olcu(kos()[1], "L4")
    assert "**GECTI**" in b and "343 (toplantı numarası yüzünden reddedildi), 340 (toplantı numarası yüzünden reddedildi)" in b


def test_yedek_okunmus_bir_bultenin_metniyle_gelirse_kaldi(kos, kapi):
    kapi.metinler |= {343: [karar(1)], 366: [karar(1)]}
    _yedekli(kapi, lambda _: None)
    b = olcu(kos()[1], "L4")
    assert "**KALDI**" in b and "yedek bülten: 366, 343: aynı metin birden çok bülten diye geldi" in b


def test_resimli_yedegin_sonraki_sayfasi_gelmezse_dogrulanmadi(kos, kapi):
    def yarim(n):
        z = gercek("bulten_resimli", n)
        z["belgeler"][0]["devam_imleci"] = "1"
        return z

    _yedekli(kapi, yarim)
    asil = kapi.ozel
    kapi.ozel = lambda ad, g: hata_zarfi("http_503", "reklam") if g.get("devam_imleci") == "1" else asil(ad, g)
    b = olcu(kos()[1], "L4")
    assert "**DOGRULANMADI**" in b and "yedek bülten: 343 resimli, yanıtının bütünü denetlenemedi" in b


# --- çok sayıda resimli bülten: karar ana oturumundur


KARAR_SOZU = "{}/20 bülten resim yüzünden metinsiz: kaynağın bu hâliyle açılıp açılmayacağına ana oturum karar verir"


@pytest.mark.parametrize(("resimli", "yazilir"), [(4, False), (5, True), (10, True)])
def test_resimli_bulten_coksa_raporun_basinda_karar_satiri_cikar(kos, kapi, resimli, yazilir):
    kapi.resimli = set(PDF_ORNEGI[:resimli])
    _, rapor, _ = kos()
    assert hukum(rapor, "L3") == "ELLE", "otomatik KALDI yok"
    satirlar = [s for s in rapor.splitlines() if "ana oturum karar verir" in s]
    if not yazilir:
        assert satirlar == []
        return
    assert satirlar == [f"> **KARAR GEREKİYOR (Reklam Kurulu, L3): {KARAR_SOZU.format(resimli)}.**"]
    assert rapor.splitlines()[2] == satirlar[0], "başlıktan hemen sonra, özet listesinden önce"


def test_karar_satiri_olcunun_kendi_hukmunden_bagimsizdir(kos, kapi):
    """L3 başka nedenle KALDI ya da DOGRULANMADI olsa da sayı yukarıda durur."""
    kapi.resimli = set(PDF_ORNEGI[:5])
    kapi.ozel = _bozuk(kapi, PDF_ORNEGI[5:7])
    _, rapor, _ = kos()
    assert hukum(rapor, "L3") == "KALDI" and KARAR_SOZU.format(5) in rapor.splitlines()[2]


def test_gecici_hata_ornegi_degistirmez(kos, kapi):
    """Yanıtı gelmeyen bülten `--devam`da yeniden sorulur; yerine başkası alınmaz, örnek koşudan koşuya değişmez."""
    kapi.ozel = _bozuk(kapi, [356], "http_503")
    b = olcu(kos()[1], "L4")
    assert "**DOGRULANMADI**" in b and "356 bütünüyle taranmadı" in b and "örnekten çıkan" not in b
    kapi.ozel = None
    b = olcu(kos("--devam")[1], "L4")
    assert "**GECTI**" in b and "taranan bültenler: 356, 371, 374, 372, 352, " in b


def test_okunamayan_bulten_de_ad_orneginden_cikar(kos, kapi):
    kapi.ozel = _bozuk(kapi, [356])
    b = olcu(kos()[1], "L4")
    assert "**GECTI**" in b and "örnekten çıkan bülten: 356 (metni okunamadı); yerine geçen: 339" in b


def test_ornekte_yedek_kalmazsa_yeni_bulten_istenir_o_da_yetmezse_elle(kos, kapi):
    kapi.resimli = set(PDF_ORNEGI[:7])
    _, rapor, _ = kos()
    assert hukum(rapor, "L4") == "GECTI"
    istenen = [g["karar_id"] for ad, g in kapi.cagrilar if ad.endswith("_getir") and g["kurum"] == "reklam" and g["karar_id"] != "999"]
    assert len(istenen) == len(set(istenen)) == 22, "yirmi bülten ve iki yedek"


def test_butun_pdfler_resimliyse_ad_taramasi_elle(kos, kapi):
    kapi.resimli = set(range(337, 375))
    _, rapor, _ = kos()
    b = olcu(rapor, "L4")
    assert "**ELLE** — 5/10" in b and "resimsiz ve okunabilir 0 PDF bulundu, 5 gerekiyordu" in b
    istenen = {g["karar_id"] for ad, g in kapi.cagrilar if ad.endswith("_getir") and g["kurum"] == "reklam"} - {"999"}
    assert len(istenen) == 20 + kk.YEDEK_AZAMI
    assert len(kapi.cagrilar) <= sum(o.azami for o in kk.OLCULER)


def test_yedek_aranirken_pay_biterse_devamda_tamamlanir(kos, kapi, monkeypatch):
    kapi.resimli = set(PDF_ORNEGI[:7])
    kapi.ozel = yerine(lambda _, g: g.get("kurum") == "kvkk", lambda _: monkeypatch.setattr(kk, "CAGRI_AZAMI", len(kapi.cagrilar)))  # L4'ten önceki son çağrı
    _, rapor, _ = kos()
    assert hukum(rapor, "L4") == "DOGRULANMADI" and "çağrı payı doldu" in olcu(rapor, "L4")
    kapi.ozel = None
    monkeypatch.setattr(kk, "CAGRI_AZAMI", 120)
    assert hukum(kos("--devam")[1], "L4") == "GECTI"


def test_resim_uyarisi_tasiyan_karar_acilmis_sayilmaz(kos, kapi):
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("karar_id") == "26-32/939-397" and "sorgu" not in g, lambda _: gercek("rekabet_resimli"))
    b = olcu(kos()[1], "R1")
    assert "**ELLE** — bulunan 10/10, açılan 9/10" in b and "26-32/939-397 açıldı ama bir sayfası resim olabilir" in b


KARAR_SOZU_R1 = "> **KARAR GEREKİYOR (Rekabet Kurulu, R1): {}/10 karar resim yüzünden metinsiz: kaynağın bu hâliyle açılıp açılmayacağına ana oturum karar verir.**"


def _metinsiz_kararlar(kac: int, ad: str = "rekabet_taranmis"):
    """R1'in açtığı ilk `kac` karar resim yüzünden metinsiz gelir."""
    gelen: list[str] = []

    def ozel(arac, g):
        if not arac.endswith("_getir") or g.get("kurum") != "rekabet" or "sorgu" in g:
            return None
        no = g["karar_id"]
        if no not in gelen and len(gelen) < kac:
            gelen.append(no)
        return json.loads(json.dumps(gercek(ad), ensure_ascii=False).replace("26-32/939-397", no).replace("26-32-939-397", no.replace("/", "-"))) if no in gelen else None

    return ozel


@pytest.mark.parametrize(("kac", "ad"), [(2, "rekabet_taranmis"), (3, "rekabet_taranmis"), (10, "rekabet_taranmis"), (10, "rekabet_baska_numara"), (10, "rekabet_resimli")])
def test_metinsiz_karar_coksa_raporun_basinda_karar_satiri_cikar(kos, kapi, kac, ad):
    """Metni gelen resimli karar (`rekabet_resimli`) sayılmaz: o okunabiliyor."""
    kapi.ozel = _metinsiz_kararlar(kac, ad)
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == "ELLE", "hüküm değişmez"
    satirlar = [s for s in rapor.splitlines() if "ana oturum karar verir" in s]
    assert satirlar == ([KARAR_SOZU_R1.format(kac)] if kac >= 3 and ad != "rekabet_resimli" else [])
    assert not satirlar or rapor.splitlines()[2] == satirlar[0]


def test_iki_kurumun_karar_satiri_da_yazilir(kos, kapi):
    kapi.resimli, kapi.ozel = set(PDF_ORNEGI[:5]), _metinsiz_kararlar(3)
    satirlar = kos()[1].splitlines()
    assert satirlar[2:5] == [f"> **KARAR GEREKİYOR (Reklam Kurulu, L3): {KARAR_SOZU.format(5)}.**", "", KARAR_SOZU_R1.format(3)]


@pytest.mark.parametrize("resimli", [True, False])
def test_metin_baska_kararinsa_resim_uyarisi_olsa_da_kaldi_iki_numara_yazar(kos, kapi, resimli):
    z = gercek("rekabet_resimli")
    z["belgeler"][0]["metin"] = z["belgeler"][0]["metin"].replace("26-32/939-397", "09 – 57 / 1393 – 362")
    z["uyari"] = z["uyari"] if resimli else []
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("karar_id") == "26-32/939-397" and "sorgu" not in g, lambda _: z)
    b = olcu(kos()[1], "R1")
    assert "**KALDI** — bulunan 10/10, açılan 9/10" in b and "26-32/939-397 istendi, başka karar geldi (metnindeki numara 09-57/1393-362" in b
    assert ("kararın kendi numarası resimde kalmış olabilir, resmî belgeye bakın" in b) is resimli


@pytest.mark.parametrize("kunyeli", [True, False])
def test_metni_gelmeyen_kararda_taranmis_pdf_olasiligi_yazilir(kos, kapi, kunyeli):
    """Uyarısız yanıt: belge bozuktur ya da ölçütün kaçırdığı bir resimdir. Künye de yoksa belge açılmamıştır, söz yazılmaz."""
    hedef = "26-32/939-397"
    donen = gercek("rekabet_bozuk") if kunyeli else hata_zarfi("kaynak_erisilemedi", "rekabet")
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_getir") and g.get("karar_id") == hedef and "sorgu" not in g, lambda _: donen)
    b = olcu(kos()[1], "R1")
    assert "**KALDI**" in b and f"{hedef} bulundu ama açılmadı" in b
    assert (kk.UYARISIZ_SOZU in b) is kunyeli


@pytest.mark.parametrize("ad", ["rekabet_taranmis", "rekabet_baska_numara"])
def test_metni_gelmeyen_resimli_karar_elle(kos, kapi, ad):
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("karar_id") == "26-32/939-397" and "sorgu" not in g, lambda _: gercek(ad))
    b = olcu(kos()[1], "R1")
    assert "**ELLE** — bulunan 10/10, açılan 9/10" in b and "26-32/939-397 bulundu, metni gelmedi (" in b and kk.UYARISIZ_SOZU not in b


def test_metni_gelmeyen_resimli_yanit_baska_kararin_kunyesini_ortmez(kos, kapi):
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("karar_id") == "26-40/1108-475", lambda _: gercek("rekabet_taranmis"))
    b = olcu(kos()[1], "R1")
    assert "**KALDI**" in b and "26-40/1108-475 bulundu ama açılmadı" in b


@pytest.mark.parametrize(("ad", "kurum", "no", "olcum"), [("rekabet_baska_numara", "rekabet", "26-32/939-397", "R1"), ("bulten_baska_numara", "reklam", "374", "L3")])
def test_resimli_belgede_numara_okunamadiysa_kapinin_iki_olasiligi_raporda_yazar(kos, kapi, ad, kurum, no, olcum):
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("kurum") == kurum and g.get("karar_id") == no and "sorgu" not in g, lambda _: gercek(ad))
    satir = next(s for s in olcu(kos()[1], olcum).splitlines() if "belgenin numarası resimde kalmış olabilir ya da bağlantı başka bir belgeyi açıyor" in s)
    assert no in satir and "yazılmayan not" not in satir


def test_resim_uyarisi_baska_kararin_kunyesini_ortmez(kos, kapi):
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("karar_id") == "26-40/1108-475", lambda _: gercek("rekabet_resimli"))
    b = olcu(kos()[1], "R1")
    assert "**KALDI**" in b and "26-40/1108-475 istendi, başka karar geldi (künyesindeki numara 26-32/939-397" in b


def test_konu_resimde_olabilecekse_kaldi_denmez(kos, kapi):
    kapi.ozel = yerine(lambda arac, g: arac.endswith("_getir") and g.get("sorgu") == "çimento", lambda _: gercek("rekabet_resimli_konu"))
    b = olcu(kos()[1], "R2")
    assert "**ELLE**" in b and "konu okunan bölümde yok, resimde olabilir" in b


def test_resimli_kararda_konu_goruluyorsa_gecer(kos, kapi):
    kapi.ozel = yerine(
        lambda ad, g: ad.endswith("_getir") and g.get("sorgu") == "çimento", lambda g: (lambda z: {**z, "uyari": [*z["uyari"], kk.GOVDE_RESIM]})(kapi._rekabet_getir(g))
    )
    assert hukum(kos()[1], "R2") == "GECTI"


def test_ayni_numarali_iki_belge_taramayi_dusurmez(kos, kapi):
    """Kapı iki belgeyi ayrı okur: ilk üçlü 374, 373, 373'tür. L1 bunu söyler, L2 yanlış davranış saymaz."""
    kapi.numaralar = [374, 373, 373, *range(372, 149, -1)]
    kapi.ozel = _ilk_tarama(gercek("arama_ayni_numara"))
    _, rapor, _ = kos()
    assert hukum(rapor, "L1") == "ELLE" and "aynı numarayı taşıyan birden çok belge: 373" in olcu(rapor, "L1")
    assert hukum(rapor, "L2") == "GECTI" and "bakıldığı yazan bültenler: 374, 373, 373" in olcu(rapor, "L2")
    assert hukum(rapor, "L6") == "GECTI", "sayfa numarası da belgeye göre sayılır"


def test_listede_iki_kez_gelen_ayni_belge_bir_kez_sayilir():
    o = kk.Olcum(None, None, REPO, {})
    o.bultenler = [kk.Bulten(n, "pdf", "acilabilir", link) for n, link in ((374, "a"), (373, "b"), (373, "b"), (373, "c"))]
    assert o.okunur == [374, 373, 373]


# --- komut satırı ve gizlilik ------------------------------------------------------------------------------------------------------------------


def test_belirtec_yalniz_ortamdan_okunur_ve_yazdirilmaz(kapi, ham, monkeypatch, capsys):
    monkeypatch.delenv(kabul.TOKEN_ORTAMI, raising=False)
    temel = ["--mcp-url", kapi.url, "--ham-dizin", str(ham)]
    assert kk.main(temel) == kabul.CIKIS_KULLANIM
    assert kk.main([*temel, "--token", "gizli-deger"]) == kabul.CIKIS_KULLANIM
    c = capsys.readouterr()
    assert "gizli-deger" not in c.out + c.err and kapi.istekler == [] and not ham.exists()


@pytest.mark.parametrize("eksik", [["--mcp-url", "http://127.0.0.1:9/mcp"], ["--ham-dizin", "x"]])
def test_adres_ve_ham_dizin_zorunlu(eksik, monkeypatch):
    monkeypatch.setenv(kabul.TOKEN_ORTAMI, "x")
    with pytest.raises(SystemExit) as h:
        kk.main(eksik)
    assert h.value.code == kabul.CIKIS_KULLANIM


def test_raporda_adres_belirtec_ve_yerel_yol_yok(kos, kapi, ham):
    _, rapor, cikti = kos()
    for gizli in (kapi.token, "127.0.0.1", str(ham), ham.as_posix()):
        assert gizli not in rapor
    assert kapi.token not in cikti
    assert kabul.KAPI_YER_TUTUCUSU in rapor


def test_betigin_kendi_hatasi_kaldi_degildir_ve_iletisi_yazilmaz(kos, kapi, monkeypatch):
    def patlar(_o):
        raise ValueError(KISI)

    monkeypatch.setattr(kk, "OLCULER", tuple(kk.replace(o, islev=patlar) if o.kod == "S1" else o for o in kk.OLCULER))
    _, rapor, cikti = kos()
    assert hukum(rapor, "S1") == "DOGRULANMADI" and "ValueError" in rapor and "Zirtapoz" not in rapor + cikti


# --- yanlış hükümler: bozuk kapı yanıtı GECTI, geçici ya da yerel hata KALDI dedirtmez ------------------------------------------------------------


KAYMA = kk.KAYMA


def uyarili(z: dict, *uyarilar: str) -> dict:
    return {**z, "uyari": [*z["uyari"], *uyarilar]}


def notlu(z: dict, *notlar: str) -> dict:
    z["sorgu_yorumu"]["notlar"] += notlar
    return z


def _rekabet_numarasi(g: dict) -> bool:
    return g.get("kurum") == "rekabet" and re.fullmatch(r"\d\d-\d+/\d+-\d+", g.get("sorgu", "")) is not None


def _dosyalar(ham: Path, ad: str) -> dict:
    return json.loads((ham / ad).read_text(encoding="utf-8"))


# geçici hatalar


@pytest.mark.parametrize(("sebep", "ayrinti"), [
    ("tr_isci_cevrimdisi", "bekci_rpc"), ("ayristirma", "bekci_ic_hata"), ("ayristirma", "bekci_cevap_semasi"), ("zaman_asimi", None), ("baglanti_kesildi", None), ("http_503", None),
])
def test_kapinin_gecici_hatasi_kaldi_degildir_ve_devam_yeniden_sorar(kos, kapi, sebep, ayrinti):
    """Kapının kova bekçisi yeni sürüm yayımlanırken düşebilir; ölçüm de yayından hemen sonra yapılır."""

    def bozuk(_g):
        z = hata_zarfi(sebep, "rekabet")
        return notlu(z, f"ayrinti.rekabet: {ayrinti}") if ayrinti else z

    kapi.ozel = yerine(lambda _, g: g.get("sorgu") == kk.BILINEN_KARARLAR[1], bozuk)
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == "DOGRULANMADI" and sebep in olcu(rapor, "R1")
    assert "geri çevirdi" not in rapor, "kaynak engellemiş gibi yazılmaz"
    kapi.ozel = None
    _, rapor, _ = kos("--devam")
    assert hukum(rapor, "R1") == "GECTI"


def test_kesilen_baglantida_kuruma_o_kosuda_istek_gitmez_ama_engel_denmez(kos, kapi):
    """Bağlantıyı kesen kaynak da olabilir, ağ da: siteye saygı için durulur, hüküm verilmez."""
    kapi.ozel = yerine(lambda _, g: g.get("kurum") == "spk", lambda _: hata_zarfi("baglanti_kesildi", "spk"))
    _, rapor, _ = kos()
    assert sum(g.get("kurum") == "spk" for _, g in kapi.cagrilar) == 1
    assert hukum(rapor, "S1") == "DOGRULANMADI" and "geri çevirdi" not in rapor
    assert kk.Yanit({}, ("spk",), hata_zarfi("baglanti_kesildi", "spk")).eksik == "geçici hata (baglanti_kesildi)"


def test_kesin_ayristirma_hatasi_gecici_sayilmaz(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g.get("sorgu") == kk.BILINEN_KARARLAR[1], lambda _: notlu(hata_zarfi("ayristirma", "rekabet"), "ayrinti.rekabet: kimlik_uyusmazligi"))
    assert hukum(kos()[1], "R1") == "KALDI"


def test_toplu_iste_kapinin_gecici_hatasi_kaldi_degildir(kos, kapi):
    def bozuk(g):
        z = kapi.toplu(g, ("spk",))
        z["kaynaklar_durumu"][0] |= {"durum": "erisilemedi", "sebep": "tr_isci_cevrimdisi"}
        return z

    kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", bozuk)
    assert hukum(kos()[1], "T1") == "DOGRULANMADI"
    kapi.ozel = None
    assert hukum(kos("--devam")[1], "T1") == "GECTI"


@pytest.mark.parametrize("hata", [PermissionError(13, "dosya kullanımda"), OSError(28, "No space left on device")])
def test_yerel_disk_hatasi_kaldi_degildir(kos, monkeypatch, hata):
    asil, kalan = kk.HamDizin.yanit_yaz, [7]

    def bozuk(self, *a):
        kalan[0] -= 1
        if kalan[0] == 0:
            raise hata
        return asil(self, *a)

    monkeypatch.setattr(kk.HamDizin, "yanit_yaz", bozuk)
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == "DOGRULANMADI" and "yerel disk hatası" in olcu(rapor, "R1") and hukum(rapor, "R2") != "KALDI"


def test_bulten_listesi_okunamadiysa_tarama_gecti_sayilmaz(kos, monkeypatch):
    asil = kk.HamDizin.yanit_yaz

    def bozuk(self, arac, girdi, kayit):
        if girdi.get("sayfa_boyutu") == 50:
            raise OSError(28, "No space left on device")
        return asil(self, arac, girdi, kayit)

    monkeypatch.setattr(kk.HamDizin, "yanit_yaz", bozuk)
    _, rapor, _ = kos()
    assert [hukum(rapor, x) for x in ("L1", "L2", "L3", "L4", "L6")] == ["DOGRULANMADI"] * 5


def test_rapor_yazilamazsa_iz_dokumu_degil_ileti_verilir(kapi, ham, monkeypatch, capsys):
    monkeypatch.setenv(kabul.TOKEN_ORTAMI, kapi.token)
    dizin = ham.parent / "rapor-degil-dizin"
    dizin.mkdir()
    assert kk.main(["--mcp-url", kapi.url, "--ham-dizin", str(ham), "--cikti", str(dizin)]) == kk.CIKIS_YARIM
    c = capsys.readouterr().err
    assert "yazılamadı" in c and "rapor-degil-dizin" not in c


# Rekabet


@pytest.mark.parametrize(("metin", "beklenen"), [
    ("Üzgünüz, aradığınız sayfa bulunamadı!", "ELLE"),
    ("Karar Sayısı : 09-57/1393-362\nKurul başka bir başvuruyu karara bağlamıştır.", "KALDI"),
])
def test_acilan_metin_kararin_kendisi_degilse_gecmez(kos, kapi, metin, beklenen):
    """Künyedeki numara listeden gelir, belgeden değil: karşılaştırılan metnin kendisidir."""
    kapi.ozel = yerine(
        lambda ad, g: ad.endswith("_getir") and g["kurum"] == "rekabet" and "sorgu" not in g and g["karar_id"] != kk.OLMAYAN_REKABET, lambda g: kapi.belge(kapi.rekabet_karari(g["karar_id"]), metin)
    )
    b = olcu(kos()[1], "R1")
    assert f"**{beklenen}**" in b and "açılan 0/10" in b


@pytest.mark.parametrize(("metin", "beklenen"), [
    ("Karar Sayısı : 26-04/12-7", "kendi"),
    ("KARAR SAYISI: 26 – 4 / 12 – 7", "kendi"),
    ("Dosya Sayısı : 2026-1-009\nKarar No 26-4-12-7", "kendi"),
    ("26-04/12-7\n1/14\nKurul, 25-10/3-1 sayılı kararıyla", "kendi"),
    ("Karar Sayısı : 25-10/3-1", "baska"),
    ("Karar Sayısı : 25-10/3-1\nBu karar 26-04/12-7 sayılı kararla birlikte okunur.", "belirsiz"),
    ("Sayfa bulunamadı", "belirsiz"),
])
def test_belgenin_kendi_numarasi(metin, beklenen):
    assert kk.belgenin_numarasi(metin, "26-04/12-7") == beklenen


def test_liste_sayfalari_ayni_kararlari_tasiyorsa_kaldi(kos, kapi):
    kapi.ozel = yerine(lambda ad, g: g == {"kurum": "rekabet", "sayfa": 500}, lambda _: kapi._rekabet_ara({"kurum": "rekabet"}))
    b = olcu(kos()[1], "R1")
    assert "**KALDI**" in b and "500. sayfa 1. sayfadaki kararları taşıyor" in b


def test_rekabet_kunyelerinde_resmi_baglanti_yoksa_gecmez(kos, kapi):
    asil = kapi._rekabet_ara
    kapi._rekabet_ara = lambda g: (lambda z: {**z, "sonuclar": [{**s, "resmi_link": ""} for s in z["sonuclar"]]})(asil(g))
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == hukum(rapor, "R2") == "KALDI" and hukum(rapor, "R4") == "DOGRULANMADI"
    assert "resmî bağlantısı olmayan" in olcu(rapor, "R1")


def test_okunamayan_satir_uyarisi_rekabet_olculerini_gecirmez(kos, kapi):
    """Dolu sayfada uyarı, okunamayan satır demektir. «Sonuç yok» sayfasında kapı yokluğu kaymadan ayıramadığını söyler: kusur görülmüş değildir."""
    asil = kapi._rekabet_ara
    kapi._rekabet_ara = lambda g: uyarili(asil(g), KAYMA)
    _, rapor, _ = kos()
    assert [hukum(rapor, x) for x in ("R1", "R2", "R3", "R4")] == ["KALDI", "KALDI", "ELLE", "ELLE"]
    assert KAYMA in olcu(rapor, "R1") and "ayırt edemiyor" in olcu(rapor, "R3")


@pytest.mark.parametrize(("metin", "uyari", "beklenen"), [
    ("Pazarda yeniden yapılanma var; satış kanalı budur, fiyatı ayrıca belirlenir.", (), "ELLE"),
    ("Dosyada yeniden satış fiyatının tespiti incelenmiştir.", (), "GECTI"),
    ("Dosyada yeniden satış fiyatının tespiti incelenmiştir.", ("extract_eslesme_yok",), "ELLE"),
    ("İlgisiz bir metin.", (), "KALDI"),
])
def test_cok_sozcuklu_konu_bitisik_ve_sirayla_aranir(kos, kapi, metin, uyari, beklenen):
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_getir") and g.get("sorgu") == "yeniden satış fiyatı", lambda g: uyarili(kapi.belge(kapi.rekabet_karari(g["karar_id"]), metin), *uyari))
    assert hukum(kos()[1], "R2") == beklenen


@pytest.mark.parametrize(("metin", "beklenen"), [
    ("YENİDEN SATIŞ FİYATININ TESPİTİ", "bitisik"),
    ("yeniden satış\nfiyatı", "bitisik"),
    ("yeniden sa-\ntış fiyatı", "bitisik"),
    ("satış fiyatı yeniden", "daginik"),
    ("yeniden satışın fiyatı", "daginik"),
    ("satış fiyatı", "yok"),
])
def test_konu_gecisi(metin, beklenen):
    assert kk.konu_gecisi("yeniden satış fiyatı", metin) == beklenen


def _sifirsiz(g: dict) -> bool:
    return re.fullmatch(r"\d\d-\d/.+", g.get("sorgu", "")) is not None


def _obur_yazim_yaniti(g: dict, obur: str | None = None) -> dict:
    no = g["sorgu"]
    not_ = kapi_notu("kurum-getir.ts", "listede yok${obur === null", hedef__kimlik=f"rekabet:{no.replace('/', '-')}", obur=f"; sitede {obur or re.sub(r'-([0-9])/', r'-0\1/', no)} yazılmış olabilir, öyle de sorun")
    return notlu(zarf("sonuc_yok", durumlar=[tamam("rekabet", 0)]), not_)


def test_kapi_sifirli_yazimi_soyluyorsa_sifirsiz_yazim_gecer(kos, kapi):
    """Site numarayı yazıldığı gibi arıyorsa kapı yokluk demekle kalmaz, öbür yazımı söyler: kapının doğru sayılan yanıtıdır."""
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_ara") and _sifirsiz(g), _obur_yazim_yaniti)
    b = olcu(kos()[1], "R4")
    assert "**GECTI**" in b and "kapı öbür yazımı söylüyor" in b


@pytest.mark.parametrize(("yanit", "beklenen"), [
    (lambda g: _obur_yazim_yaniti(g, "26-77/7-7"), "KALDI"),  # başka numara söylüyor
    (lambda _: hata_zarfi("indeks_yok", "rekabet"), "ELLE"),
])
def test_sifirsiz_yazimin_obur_yanitlari(kos, kapi, yanit, beklenen):
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_ara") and _sifirsiz(g), yanit)
    assert hukum(kos()[1], "R4") == beklenen


def test_ilk_sayfadaki_karar_numara_suzgeci_kanitlanmadan_sifirsiz_yazimi_gecirmez(kos, kapi):
    """Site numara süzgecini yok sayarsa ilk sayfa döner: oradaki karar her yazımla «bulunur»."""
    asil = kapi._rekabet_ara
    ilk = {s["resmi_link"]: s for s in asil({"kurum": "rekabet"})["sonuclar"]}

    def yok_sayan(g):
        if _rekabet_numarasi(g):
            s = ilk.get(kapi.rekabet_karari(g["sorgu"])["resmi_link"])
            return zarf(sonuclar=[s], durumlar=[tamam("rekabet", 1)]) if s else hata_zarfi("indeks_yok", "rekabet")
        z = asil(g)
        return z if g.get("sorgu") is None else {**z, "sonuclar": [{**kapi.rekabet_karari(f"25-1{i}/{len(g['sorgu'])}-{i}")} for i, _ in enumerate(z["sonuclar"])]}

    kapi._rekabet_ara = yok_sayan
    _, rapor, _ = kos()
    assert hukum(rapor, "R1") == "KALDI" and hukum(rapor, "R4") == "DOGRULANMADI" and "ilk sayfa" in olcu(rapor, "R4")


# Reklam


def test_listenin_baglantilari_resmi_sitede_degilse_kaldi(kos, kapi):
    asil = kapi.bulten
    kapi.bulten = lambda n: {**asil(n), "resmi_link": asil(n)["resmi_link"].replace("https://ticaret.gov.tr", "http://ornek.invalid")}
    b = olcu(kos()[1], "L1")
    assert "**KALDI**" in b and "resmî bağlantısı olmayan bülten: 225" in b


def test_taramada_hicbir_bulten_eslesmezse_gecti_sayilmaz(kos, kapi):
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n, konu="güzellik merkezi tanıtımı")]
    _, rapor, _ = kos()
    assert hukum(rapor, "L2") == "ELLE" and "hiçbir bülten eşleşmedi" in olcu(rapor, "L2")
    assert hukum(rapor, "L6") == "GECTI" and "güzellik" not in rapor


@pytest.mark.parametrize("eslesen", ["hiçbiri", "hepsi"])
def test_konu_eslestirmesi_bozuksa_kaldi(kos, kapi, eslesen):
    """L6 iki yanlıdır: bültenin kendi gerekçesindeki söz onu bulmalı, uydurma söz hiçbirini bulmamalıdır."""
    asil = kapi._reklam_ara

    def bozuk(ad, g):
        if ad.endswith("_ara") and g["kurum"] == "reklam" and "sorgu" in g:
            z = asil(g)
            bas = (g.get("sayfa", 1) - 1) * 3
            z["sonuclar"] = [] if eslesen == "hiçbiri" else [kapi.bulten(n) for n in kapi.numaralar[bas : bas + 3]]
            z["durum"] = "sonuc_yok" if eslesen == "hiçbiri" else "sonuc_var"
            return z

    kapi.ozel = bozuk
    _, rapor, _ = kos()
    assert hukum(rapor, "L6") == "KALDI" and hukum(rapor, "L2") == ("ELLE" if eslesen == "hiçbiri" else "GECTI")


def test_gerekceden_alinan_soz_yalniz_okunan_bultende_ve_taranan_ucluda_aranir(kos, kapi):
    kos()
    aramalar = [g for ad, g in kapi.cagrilar if ad.endswith("_ara") and g["kurum"] == "reklam" and "sorgu" in g and g["sorgu"] != kk.TARAMA_KONUSU]
    assert len(aramalar) == 2 and aramalar[0].get("sayfa") == aramalar[1].get("sayfa") and aramalar[1]["sorgu"] == kk.SONUCSUZ_SORGU


@pytest.mark.parametrize(("govde", "soz"), [
    ("gıda takviyesi tanıtımı", "gıda takviyesi tanıtımı"),
    ("[…] markalı 6502 sayılı Kanun kapsamında kozmetik ürün tanıtımları", "markalı kozmetik ürün"),
    ("“X-12” e-ticaret sitesi", "sitesi"),
    ("[…] [alıntı]", None),
    (kk.VERILMEDI, None),
])
def test_gerekce_sozu(govde, soz):
    assert kk.gerekce_sozu(kk.bulten_kararlari(karar(1, govde=govde))) == soz


@pytest.mark.parametrize(("baslik", "kalan"), [
    ("2026/1 · yayın tarihi 05.08.2026, 12.08.2026", "2026/1"),
    ("2026/1 · yayın tarihi 5 Ağustos 2026 …", "2026/1"),
    (f"2026/1 · yayın tarihi 05.08.2026 {KISI}", f"2026/1 · yayın tarihi 05.08.2026 {KISI}"),
])
def test_basliktan_yalniz_yayin_tarihi_dusulur(baslik, kalan):
    assert kk.bulten_kararlari(f"## {baslik}\nReklamların durdurulmasına karar verilmiştir.")[0][0] == kalan
    assert bool(kk.ad_adaylari(374, f"## {baslik}\nReklamların durdurulmasına karar verilmiştir.")) == (KISI in baslik)


def test_taramada_okunamayan_bulten_nedeniyle_yazilir_ve_elle_bakilir(kos, kapi):
    """Kapı bozuk belgeyi atlayıp söyler; L3 yirmide bir bozuk belgeye izin verir, L2 de kaldı demez."""
    not_ = kapi_notu("araclar/kurum-belge.ts", "okunamadı (${r.sebep})", a__kurum="reklam", sayi="373", r__sebep="pdf_donusturulemedi", **{'r.sebep === "http_404" ?': "resmî bağlantısından açın"})

    def ozel(ad, g):
        if g.get("sorgu") == kk.TARAMA_KONUSU:
            z = kapi._reklam_ara(g)
            z["sorgu_yorumu"]["notlar"] = ["reklam: konu yalnız şu bültenlerin metninde arandı: 374, 372. Daha eskileri için sayfa: 2.", not_]
            return z

    kapi.ozel = ozel
    b = olcu(kos()[1], "L2")
    assert "**ELLE**" in b and "373 (pdf_donusturulemedi)" in b


def test_onceki_olcumun_onbellege_koydugu_uclulerden_sonrakine_gecilir(kos, kapi):
    kapi.saklanan = {374, 370}
    b = olcu(kos()[1], "L2")
    assert "**GECTI**" in b and "368, 367, 366" in b


@pytest.mark.parametrize(("verilen", "beklenen"), [(1, "KALDI"), (31, "KALDI"), (32, "GECTI")])
def test_metni_verilen_kararlarin_orani_esigin_altindaysa_bulten_okunmamistir(kos, kapi, verilen, beklenen):
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n * 100 + i) if i < verilen else f"## 2026/{n * 100 + i}\n{kk.VERILMEDI}" for i in range(40)]
    _, rapor, _ = kos()
    assert hukum(rapor, "L3") == beklenen and f"{verilen}/40" in olcu(rapor, "L3")
    assert hukum(rapor, "L4") == ("GECTI" if beklenen == "GECTI" else "DOGRULANMADI")


def test_sayfanin_kestigi_son_karar_orana_girmez():
    metin = "\n\n".join([karar(1), karar(2), "## 2026/3 · Örn"])
    assert kk.metin_orani(metin, yarim=True) == (2, 2) and kk.metin_orani(metin, yarim=False) == (2, 3)
    assert kk.metin_orani(karar(1), yarim=True) == (1, 1)


def test_numarasi_dogrulanmayan_bultenler_sayilir_ve_elle_bakilir(kos, kapi):
    for n in kapi.numaralar:
        kapi.metinler[n] = [f"## {kk.NUMARA_DOGRULANMADI}\nresmî belgeden denetleyin.", karar(n)]
    b = olcu(kos()[1], "L3")
    assert "**ELLE**" in b and "20/20" in b and "numarası belgede okunamayan bülten: 20" in b


def test_istenen_bultenin_kunyesi_gelmezse_kaldi(kos, kapi):
    kapi.ozel = yerine(lambda ad, g: ad.endswith("_getir") and g["kurum"] == "reklam" and g["karar_id"] not in ("999", "300"), lambda g: kapi._reklam_getir({**g, "karar_id": "300"}))
    b = olcu(kos()[1], "L3")
    assert "**KALDI**" in b and "başka bültenin künyesi geldi" in b


def test_iki_bulten_ayni_metni_tasiyorsa_kaldi(kos, kapi):
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(1), karar(2)]
    b = olcu(kos()[1], "L3")
    assert "**KALDI**" in b and "aynı metin" in b


# kişi adı adayları


def _iki_kez(kapi) -> None:
    """Aynı söz aynı kararda iki kez geçer; biri sokak adı, öbürü kişi."""
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n, govde=f"Tespitler: Ali {KISI} Sokak'ta çekilen görüntü.\nAraya giren uzun ve ilgisiz bir satır burada durur, iki geçiş ayrı kalır.\nVideoda Ali {KISI} konuşuyor.")]


def test_ilerlemeyen_devam_imleci_kaldi_verir_ve_donguye_girmez(kos, kapi):
    """Yinelenen imlecin yanıtı diskten okunurdu: sayaç işlemez, betik hiç bitmezdi."""

    def takilan(g):
        z = kapi._reklam_getir({**g, "devam_imleci": "0"})
        z["belgeler"][0]["devam_imleci"] = "ayni"
        return z

    kapi.ozel = yerine(lambda ad, g: ad.endswith("_getir") and g["kurum"] == "reklam" and g.get("depth") == "full", takilan)
    b = olcu(kos()[1], "L4")
    assert "**KALDI**" in b and "devam imleci ilerlemiyor" in b


def test_ayni_soz_bir_kararda_tek_adaydir_iki_cevresi_de_gorunur(kos, kapi, ham):
    _iki_kez(kapi)
    kos()
    adaylar = _dosyalar(ham, "adaylar.json")["adaylar"]
    assert len(adaylar) == 10 and all(a["adet"] == 2 and len(a["cevre"]) == 2 for a in adaylar)


@pytest.mark.parametrize(("yazilan", "beklenen", "kalan"), [
    (["kisi", "degil"], "KALDI", "kisi"), (["degil", "kisi"], "KALDI", "kisi"), (["kisi", ""], "KALDI", "kisi"), (["", "kisi"], "KALDI", "kisi"), (["degil", "degil"], "GECTI", "degil"),
])
def test_celisen_hukumlerde_kisi_kazanir_ve_silinmez(kos, kapi, ham, yazilan, beklenen, kalan):
    """Eski dosyada ya da elle çoğaltılmış satırda aynı aday iki kez durabilir."""
    _iki_kez(kapi)
    kos()
    d = _dosyalar(ham, "adaylar.json")
    d["adaylar"] = [{**a, "hukum": h} for a in d["adaylar"] for h in yazilan]
    (ham / "adaylar.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    _, rapor, _ = kos("--devam")
    assert hukum(rapor, "L4") == beklenen
    assert [a["hukum"] for a in _dosyalar(ham, "adaylar.json")["adaylar"]] == [kalan] * 10


def test_elle_yazilan_hukum_bulten_bu_kosuda_okunamasa_da_silinmez(kos, kapi, ham):
    _adli(kapi)
    kos()
    d = _dosyalar(ham, "adaylar.json")
    n = d["adaylar"][0]["bulten"]
    for a in d["adaylar"]:
        a["hukum"] = "kisi" if a is d["adaylar"][0] else "degil"
    (ham / "adaylar.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    for yol in ham.glob("yanit-*.json"):
        if json.loads(yol.read_text(encoding="utf-8"))["girdi"].get("karar_id") == str(n):
            yol.unlink()
    kapi.ozel = yerine(lambda _, g: g.get("karar_id") == str(n), lambda _: hata_zarfi("http_503", "reklam"))
    _, rapor, _ = kos("--devam")
    assert hukum(rapor, "L4") == "KALDI" and "bu koşuda görülmeyen" in olcu(rapor, "L4")
    assert [a["hukum"] for a in _dosyalar(ham, "adaylar.json")["adaylar"] if a["bulten"] == n].count("kisi") == 1


def _bolunen(kapi):
    """Karar iki sayfaya bölünmüş, aynı söz ikisinde de geçiyor; ilk koşuda ikinci sayfa gelmiyor."""
    kapi.sayfa_karakter = 400
    ara = "Araya giren ilgisiz cümle burada durur. " * 12
    for n in kapi.numaralar:
        kapi.metinler[n] = [karar(n * 10 + 1, govde=f"Tespitler: Ali Sami Yen Sokak'ta çekilen görüntü. {ara}Videoda Ali Sami Yen konuşuyor.")]
    kapi.ozel = yerine(lambda _, g: "devam_imleci" in g, lambda _: hata_zarfi("zaman_asimi", "reklam"))


def _hukum_yaz(ham, deger):
    d = _dosyalar(ham, "adaylar.json")
    for a in d["adaylar"]:
        a["hukum"] = deger
    (ham / "adaylar.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")


def test_degil_hukmu_sonradan_gorulen_gecise_uygulanmaz(kos, kapi, ham):
    _bolunen(kapi)
    kos()
    ilk = _dosyalar(ham, "adaylar.json")["adaylar"]
    assert len(ilk) == 10 and {a["adet"] for a in ilk} == {1}
    _hukum_yaz(ham, "degil")
    kapi.ozel = None
    _, rapor, _ = kos("--devam")
    assert hukum(rapor, "L4") == "ELLE" and "10 adayda, degil yazıldıktan sonra yeni geçiş bulundu" in olcu(rapor, "L4")
    satirlar = _dosyalar(ham, "adaylar.json")["adaylar"]
    assert {a["adet"] for a in satirlar} == {2} and {a["hukum"] for a in satirlar} == {""} and all(len(a["bakilan_cevre"]) == 1 for a in satirlar)
    assert hukum(kos("--devam")[1], "L4") == "ELLE", "bakılmadan yinelenirse hüküm geri gelmez"
    _hukum_yaz(ham, "degil")
    assert hukum(kos("--devam")[1], "L4") == "GECTI"
    assert hukum(kos("--devam")[1], "L4") == "GECTI"


def _aday(*cevreler: str) -> list[kk.Aday]:
    return [kk.Aday(374, 1, "yaygin_ad", "Ali Sami", c) for c in cevreler]


def test_hukum_verilmis_gecisler_unutulmaz():
    """Bir koşuda görünmeyen geçiş sonra yeniden görünürse yeniden sorulmaz; hiç bakılmamış olan sorulur."""
    satir = kk.aday_kayitlari(_aday("a", "b"), [])
    satir[0]["hukum"] = "degil"
    satir = kk.aday_kayitlari(_aday("a"), satir)
    assert satir[0]["hukum"] == "degil"
    satir = kk.aday_kayitlari(_aday("a", "b"), satir)
    assert satir[0]["hukum"] == "degil"
    satir = kk.aday_kayitlari(_aday("a", "b", "c"), satir)
    assert satir[0]["hukum"] == "" and satir[0]["bakilan_cevre"] == ["a", "b"]


def test_kisi_hukmu_yeni_geciste_de_kalir():
    satir = kk.aday_kayitlari(_aday("a"), [])
    satir[0]["hukum"] = "kisi"
    assert kk.aday_kayitlari(_aday("a", "b"), satir)[0]["hukum"] == "kisi"


@pytest.mark.parametrize(("yazim", "beklenen"), [("kişi", "KALDI"), ("KİŞİ", "KALDI"), (" Kisi ", "KALDI"), ("değil", "GECTI"), ("DEĞİL", "GECTI"), ("Degil", "GECTI"), ("belki", "ELLE")])
def test_hukum_turkce_klavyeyle_de_yazilabilir(kos, kapi, ham, yazim, beklenen):
    _adli(kapi)
    kos()
    d = _dosyalar(ham, "adaylar.json")
    for a in d["adaylar"]:
        a["hukum"] = yazim
    (ham / "adaylar.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8-sig")  # düzenleyici BOM ekleyebilir
    assert hukum(kos("--devam")[1], "L4") == beklenen
    if beklenen == "ELLE":
        assert {a["hukum"] for a in _dosyalar(ham, "adaylar.json")["adaylar"]} == {yazim}  # tanınmayan yazım da silinmez


@pytest.mark.parametrize("taraf", [
    f"{KISI} ve {SIRKET}", f"{KISI} ile {SIRKET}", f"{KISI} - {SIRKET}", f"{KISI} – {SIRKET}", f"{KISI}-{SIRKET}", f"{KISI} / {SIRKET}", f"{KISI}/{SIRKET}", f"{KISI} & {SIRKET}", f"{SIRKET} ve {KISI}",
    f"Dr. {KISI} {SIRKET}", f"Ayşe Uydurmaoğlu - {SIRKET}", f"Ayşe Uydurmaoğlu {SIRKET}", f"ZİRTAPOZ UYDURMAOĞLU VE {SIRKET}",
    f"Z. Uydurmaoğlu ve {SIRKET}",
])
def test_sirketle_birlikte_yazilmis_kisi_adaydir(taraf):
    assert len(kk.ad_adaylari(374, karar(1, taraf=taraf))) == 1


@pytest.mark.parametrize("taraf", [
    SIRKET, "Örnekil Kozmetik San. ve Tic. Ltd. Şti.", "ÖRNEKİL GIDA SANAYİ VE TİCARET A.Ş.", "Örnekil İnşaat ve Turizm Yatırımları A.Ş.", "Dr. Örnekil Kozmetik Sanayi A.Ş.", "Örnekil Sağlık - Güzellik Hizmetleri Ltd. Şti.",
    "Örnek-İl İletişim A.Ş.", "Örnekil Çiçekçilik ve Peyzaj Ltd. Şti.", "Örnekil E-Ticaret Hizmetleri A.Ş.", "Örnekil Kişisel Bakım ve Kozmetik A.Ş.", "Örnekil Dış Tic. ve Paz. Ltd. Şti.",
])
def test_yalniz_sirket_olan_taraf_aday_degildir(taraf):
    assert kk.ad_adaylari(374, karar(1, taraf=taraf)) == []


def test_gorunen_taraflarin_tam_listesi_ham_dizine_yazilir_rapora_sayisi(kos, kapi, ham):
    _adli(kapi)
    _, rapor, cikti = kos()
    taraflar = _dosyalar(ham, "taraflar.json")["taraflar"]
    assert sorted(t["taraf"] for t in taraflar) == sorted([SIRKET, KISI]) and all(len(t["gecis"]) == 10 for t in taraflar)
    assert "görünen farklı taraf: 2" in olcu(rapor, "L4") and SIRKET not in rapor + cikti


def test_aday_cikmamasi_ad_yok_diye_yazilmaz(kos):
    b = olcu(kos()[1], "L4")
    assert "**GECTI**" in b and "kalıplara uyan 0 aday" in b and "«açık ad yok» demek değildir" in b


# SPK, toplu iş, olmayan belge, KVKK


def test_spk_listesinde_okunamayan_satir_kaldi(kos, kapi):
    asil = kapi._spk_ara
    kapi._spk_ara = lambda g: uyarili(asil(g), KAYMA)
    b = olcu(kos()[1], "S1")
    assert "**KALDI**" in b and KAYMA in b


def test_spk_tarihi_okunamayan_bultenler_sayilir_ve_elle_bakilir(kos, kapi):
    asil = kapi._spk_ara
    kapi._spk_ara = lambda g: notlu(asil(g), "spk: tarihi okunamayan 2 bülten tarih süzgecine girmedi") if "tarih_baslangic" in g and g.get("sayfa", 1) == 1 else asil(g)
    b = olcu(kos()[1], "S1")
    assert "**ELLE**" in b and "tarihi okunamadığı için süzgece girmeyen bülten: 2" in b


@pytest.mark.parametrize(("numaralar", "beklenen"), [([70], "ELLE"), ([n for n in range(70, 0, -1) if n > 6], "ELLE"), ([n for n in range(70, 0, -1) if n > 5], "GECTI")])
def test_spk_listesinde_cok_numara_gorulmediyse_elle_bakilir(kos, kapi, numaralar, beklenen):
    kapi.spk_2025 = numaralar
    b = olcu(kos()[1], "S1")
    assert f"**{beklenen}**" in b and "listede görülmedi" in b and "kusur değildir" not in b


def test_spk_istenen_bultenin_yerine_baskasinin_kunyesi_kaldi(kos, kapi):
    kapi.ozel = yerine(lambda _, g: g.get("karar_id") == "2026/92", lambda _: zarf(sonuclar=[kapi.spk(2026, 3)], durumlar=[tamam("spk", 1)]))
    b = olcu(kos()[1], "S1")
    assert "**KALDI**" in b and "başka bültenin künyesi" in b


def test_toplu_is_hic_kosmadiysa_dogrulanmadi_ve_devam_yeniden_sorar(kos, kapi):
    """Kapı meşgulse ya da aylık arşiv payı dolduysa hiçbir iş koşmaz, kaynak satırı da yoktur (`kosmadiZarfi`)."""

    def kosmadi(g):
        z = kapi.toplu(g, ("spk", "reklam"))
        return z | {"durum": "kaynak_erisilemedi", "sebep": "hiz_siniri", "kaynaklar_durumu": [], "uyari": ["toplu_eksik"]}

    kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", kosmadi)
    _, rapor, _ = kos()
    assert hukum(rapor, "T1") == "DOGRULANMADI" and "hiçbir iş koşmadı" in olcu(rapor, "T1")
    kapi.ozel = None
    assert hukum(kos("--devam")[1], "T1") == "GECTI"


@pytest.mark.parametrize("soz", ["süre bitti", "istek payı bitti; hemen yeniden gönderilebilir", "hız sınırı; yaklaşık 45 sn sonra", "arşiv okuma payı bitti"])
def test_toplu_iste_pay_ya_da_sure_biterse_kaldi_degildir(kos, kapi, soz):
    def yarim(g):
        z = kapi.toplu(g, ("spk",))
        z["dokum"]["satirlar"] = [f"spk: {soz}."]
        return z

    kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", yarim)
    assert hukum(kos()[1], "T1") == "DOGRULANMADI"


@pytest.mark.parametrize("kurum", ["spk", "reklam"])
def test_toplu_iste_verilmeyecek_metin_gelirse_kaldi(kos, kapi, spk_metni, kurum):
    spk_metni("yok" if kurum == "spk" else "tam")

    def metinli(g):
        z = kapi.toplu(g)
        kunye = kapi.spk(2026, 92) if kurum == "spk" else kapi.bulten(int(g["belgeler"][1]["kimlik"].removeprefix("reklam:")))
        z["belgeler"] += kapi.belge(kunye, f"{KISI} hakkında işlem yasağı")["belgeler"]
        return z

    kapi.ozel = yerine(lambda ad, _: ad == "toplu_sorgu", metinli)
    _, rapor, cikti = kos()
    assert hukum(rapor, "T1") == "KALDI" and "metin geldi" in olcu(rapor, "T1") and KISI not in rapor + cikti


@pytest.mark.parametrize("alan", ["kimlik", "sayi"])
def test_kunyenin_numarasi_numaraya_benzemiyorsa_yazilmaz(kos, kapi, alan):
    """Kapı bu alanları numara kalıbından üretir; bozulup ad taşısa da rapora ve ekrana çıkmaz."""
    asil = kapi._spk_ara
    kapi._spk_ara = lambda g: (lambda z: {**z, "sonuclar": [{**s, alan: KISI} for s in z["sonuclar"]]})(asil(g))
    kapi.ozel = lambda ad, g: hata_zarfi("zaman_asimi", "spk") if ad == "toplu_sorgu" or g.get("karar_id") == KISI else None
    _, rapor, cikti = kos()
    assert KISI not in rapor + cikti and hukum(rapor, "S1") != "GECTI" and hukum(rapor, "T1") != "GECTI"


@pytest.mark.parametrize("kurum", ["reklam", "spk"])
def test_numarali_listede_bakilamadi_demek_gecti_sayilmaz(kos, kapi, kurum):
    """«Bakılamadı» yalnız Rekabet'in aramasında olağandır; öbür iki kurulun listesi numarayla okunur."""
    kapi.ozel = yerine(lambda _, g: g.get("karar_id") in ("999", "2025/12") and g["kurum"] == kurum, lambda _: hata_zarfi("indeks_yok", kurum))
    b = olcu(kos()[1], "Y1")
    assert "**ELLE**" in b and b.count("elle bakın") == 1 and "→ «bakılamadı»" in b


def test_yok_sozu_kapinin_notuna_dayanir(kos, kapi):
    """Liste sayfası taşındıysa da `http_404` gelir: «listede yok» notu olmadan yokluk kanıtlanmamıştır."""
    kapi.ozel = yerine(lambda _, g: g.get("karar_id") == "999", lambda _: hata_zarfi("http_404", "reklam"))
    b = olcu(kos()[1], "Y1")
    assert "**ELLE**" in b and "listede yok» notu yok" in b


def test_okunamamis_olabilir_notu_yok_sayilmaz(kos, kapi):
    kimlik = f"rekabet:{kk.OLMAYAN_REKABET.replace('/', '-')}"
    not_ = kapi_notu("kurum-getir.ts", "sayfa okunamamış da olabilir", hedef__kimlik=kimlik, resmiArama=RESMI_ARAMA)
    kapi.ozel = yerine(lambda _, g: g.get("karar_id") == kk.OLMAYAN_REKABET, lambda _: uyarili(notlu(hata_zarfi("indeks_yok", "rekabet"), not_), KAYMA))
    b = olcu(kos()[1], "Y1")
    assert "1 vakada «bakılamadı»" in b and "sitenin araması sonuç vermedi, sayfa okunamamış da olabilir" in b


def test_listede_gorulmeyen_bulten_yok_sayilmaz_ve_kapinin_notu_yazilir(kos, kapi):
    """Listenin okunamayan satırı varken kapı «yok» demez (`indeks_yok`): elle bakılır, notun sözü adresi olmadan rapora girer."""
    no = str(kk.OLMAYAN_REKLAM)
    yerler = {"sayfalar": "", "neden": "listede okunamayan satır olabilir", "listeAdresi(hedef, ayar)": "https://ticaret.gov.tr/ornek-liste"}
    not_ = kapi_notu("kurum-getir.ts", "listede görülmedi", kimlik=f"reklam:{no}", **yerler)
    kapi.ozel = yerine(lambda _, g: g.get("karar_id") == no, lambda _: uyarili(notlu(hata_zarfi("indeks_yok", "reklam"), not_), KAYMA))
    b = olcu(kos()[1], "Y1")
    assert "**ELLE**" in b and "1 vakada «bakılamadı»" in b
    assert "listede görülmedi, ama listede okunamayan satır olabilir; bu, belgenin olmadığını göstermez" in b and "https://" not in b


def test_kvkk_kunyelerinin_biri_baglantisizsa_kaldi(kos, kapi):
    asil = kapi._kvkk_ara
    kapi._kvkk_ara = lambda g: (lambda z: {**z, "sonuclar": [*z["sonuclar"], *[{**z["sonuclar"][0], "resmi_link": ""} for _ in range(9)]]})(asil(g))
    b = olcu(kos()[1], "V1")
    assert "**KALDI**" in b and "resmî bağlantısı olmayan künye: 9" in b


def test_kvkk_numarasi_okunamayan_karar_kusur_degildir(kos, kapi):
    """KVKK'nın eski kararlarının bir bölümünde numara yazmaz (`kvkk:s<sayfa_no>`); bugünkü yanıt böyledir."""
    asil = kapi._kvkk_ara
    kapi._kvkk_ara = lambda g: (lambda z: {**z, "sonuclar": [*z["sonuclar"], {**z["sonuclar"][0], "kimlik": "kvkk:s5362", "karar_no": None}]})(asil(g))
    assert hukum(kos()[1], "V1") == "GECTI"


# --devam: başka sürümün yanıtı


@pytest.mark.parametrize(("alan", "deger"), [("betik", "9.9.9"), ("tohum", 1), ("adres", "0" * 16), ("kaynak", "0" * 16)])
def test_baska_surumle_baslamis_olcum_surdurulmez(kos, kapi, ham, alan, deger):
    kos()
    d = _dosyalar(ham, "olcum.json")
    assert d[alan]
    d[alan] = deger
    (ham / "olcum.json").write_text(json.dumps(d), encoding="utf-8")
    sayi = len(kapi.cagrilar)
    kod, _, cikti = kos("--devam")
    assert kod == kabul.CIKIS_KULLANIM and "yeni, boş bir dizinle" in cikti and len(kapi.cagrilar) == sayi


def test_kapinin_yaniti_degismisse_eski_yanitlarla_hukum_verilmez(kos, kapi):
    """Kapı yeniden yayınlanmış ama depo aynı kalmış olabilir: saklanan bir liste sayfası yeniden sorulur."""
    kos()
    sayi = len(kapi.cagrilar)
    kapi.ozel = lambda ad, g: hata_zarfi("ayristirma_kaymasi", kurumlari(g)[0])
    kod, _, cikti = kos("--devam")
    assert kod == kabul.CIKIS_KULLANIM and len(kapi.cagrilar) == sayi + 1 and "kapının yanıtı değişmiş" in cikti


def test_yoklama_yapilamazsa_rapor_yazilmaz(kos, kapi, ham):
    kos()
    (ham.parent / "rapor.md").unlink()
    kapi.ozel = lambda ad, g: hata_zarfi("zaman_asimi", kurumlari(g)[0])
    kod, rapor, cikti = kos("--devam")
    assert kod == kk.CIKIS_YARIM and rapor == "" and "denetlenemedi" in cikti


def test_yanitlarin_yasi_raporda_ve_adres_ham_dizinde_yazili_degil(kos, kapi, ham):
    kos()
    for yol in ham.glob("yanit-*.json"):
        k = json.loads(yol.read_text(encoding="utf-8"))
        yol.write_text(json.dumps({**k, "zaman": "2026-12-20T09:00:00+03:00"}), encoding="utf-8")
    _, rapor, _ = kos("--devam")
    assert "en eskisi 2026-12-20T09:00:00+03:00" in rapor
    assert "127.0.0.1" not in (ham / "olcum.json").read_text(encoding="utf-8")


def test_devam_kosusunun_ilk_cagrisi_onceki_kosunun_son_cagrisina_uyar(kos, kapi, saat, monkeypatch):
    duvar = [1_800_000_000.0]
    monkeypatch.setattr(kk, "_duvar", lambda: duvar[0])
    kos()
    duvar[0] += 2
    saat.beklemeler.clear()
    kos("--devam")
    assert saat.beklemeler and saat.beklemeler[0] == pytest.approx(3, abs=0.01)  # Reklam'ın aralığı 5 sn, 2 sn'si geçti
    duvar[0] += 60
    saat.beklemeler.clear()
    kos("--devam")
    assert saat.beklemeler == []


# belirteç


@pytest.mark.parametrize("yanlis", ["gizli-belirtec-123", "0", "-5", "nan", "inf"])
def test_zaman_asimi_yerine_yazilan_belirtec_ekrana_basilmaz(kapi, ham, monkeypatch, capsys, yanlis):
    monkeypatch.setenv(kabul.TOKEN_ORTAMI, "x")
    with pytest.raises(SystemExit) as h:
        kk.main(["--mcp-url", kapi.url, "--ham-dizin", str(ham), f"--zaman-asimi={yanlis}"])
    c = capsys.readouterr()
    assert h.value.code == kabul.CIKIS_KULLANIM and "gizli-belirtec-123" not in c.out + c.err and "--zaman-asimi" in c.err


def test_degersiz_bayraga_yapistirilan_belirtec_ekrana_basilmaz(capsys):
    with pytest.raises(SystemExit):
        kk.main(["--devam=gizli-belirtec-123"])
    c = capsys.readouterr()
    assert "gizli-belirtec-123" not in c.out + c.err
