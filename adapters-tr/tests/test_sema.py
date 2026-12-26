"""`hukuk_tr/sema.py`: işçi istek gövdesi doğrulaması.

Odak: JSON Schema `pattern` ECMA-262 anlamıyla uygulanır. Python `re`'de `$` sondaki `\\n`'den önce de eşleşir; şemadaki
`^…$` desenleri bu yüzden `"2026/1\\n"` gibi değerleri geçirirdi. Şema dosyaları değişmez; yalnız işçi doğrulayıcısı sıkılaşır.
"""

import re

import pytest
from jsonschema import Draft202012Validator

from hukuk_tr.sema import SemaHatasi, ecma_kalibi, govde_dogrulayici, isci_sema, sema_var_mi

# --- canlı okunan üç kurum (Tur 13) ----------------------------------------------------------------

_UUID = "00000000-0000-4000-8000-0000000000b1"
_TICARET = "https://ticaret.gov.tr/data/"
_SPK = "https://spk.gov.tr/data/"
_REKABET = f"https://www.rekabet.gov.tr/Karar?kararId={_UUID}"

# (kaynak, işlem, gövde, geçerli mi). TS testi aynı satırları taşır (`sema.test.ts`, `yeni_govde_semalari`).
KURUM_GOVDELERI = [
    ("reklam", "ara", {}, True),
    ("reklam", "ara", {"sayfa": 1}, False),
    ("spk", "ara", {}, True),
    ("spk", "ara", {"yil": 2000, "sayfa": 1}, True),
    ("spk", "ara", {"yil": 2100, "sayfa": 50}, True),
    ("spk", "ara", {"yil": 1999}, False),
    ("spk", "ara", {"yil": 2101}, False),
    ("spk", "ara", {"sayfa": 0}, False),
    ("spk", "ara", {"sayfa": 51}, False),
    ("spk", "ara", {"sorgu": "x"}, False),
    ("rekabet", "ara", {}, True),
    ("rekabet", "ara", {"metin": "x", "sayfa": 2000}, True),
    ("rekabet", "ara", {"baslik": "x" * 200}, True),
    ("rekabet", "ara", {"sayi": "26-32/939-397"}, True),
    ("rekabet", "ara", {"sayfa": 2001}, False),
    ("rekabet", "ara", {"metin": ""}, False),
    ("rekabet", "ara", {"metin": "x" * 201}, False),
    ("rekabet", "ara", {"metin": "x", "sayi": "26-32/939-397"}, False),
    ("rekabet", "ara", {"metin": "x", "baslik": "x"}, False),
    ("rekabet", "ara", {"baslik": "x", "sayi": "x"}, False),
    ("rekabet", "ara", {"metin": "x", "yil": 2026}, False),
    ("reklam", "getir", {"adres": _TICARET + "sentetik/bulten%20374.pdf", "sayi": "374"}, True),
    ("reklam", "getir", {"adres": _TICARET + "a" * (600 - len(_TICARET))}, True),
    ("reklam", "getir", {"adres": _TICARET + "a" * (601 - len(_TICARET))}, False),
    ("reklam", "getir", {"sayi": "374"}, False),
    ("reklam", "getir", {"adres": _TICARET + "sentetik/bülten.pdf"}, False),
    ("reklam", "getir", {"adres": _TICARET + "sentetik/bulten 374.pdf"}, False),
    ("reklam", "getir", {"adres": _TICARET + "a.pdf\n"}, False),
    ("reklam", "getir", {"adres": "https://ticaret.gov.tr/baska/a.pdf"}, False),
    ("reklam", "getir", {"adres": _SPK + "a.pdf"}, False),
    ("reklam", "getir", {"adres": _TICARET + "a.pdf", "sayi": "x" * 41}, False),
    ("reklam", "getir", {"adres": _TICARET + "a.pdf", "kurum": "spk"}, False),
    # nokta parçası `/data/` dışına çıkarırdı; dosya adının içindeki `..` geçer
    ("reklam", "getir", {"adres": _TICARET + "../yonetim"}, False),
    ("reklam", "getir", {"adres": _TICARET + "a/../../yonetim"}, False),
    ("reklam", "getir", {"adres": _TICARET + "%2e%2e/yonetim"}, False),
    ("reklam", "getir", {"adres": _TICARET + ".%2E/yonetim"}, False),
    ("reklam", "getir", {"adres": _TICARET + "a/.."}, False),
    ("reklam", "getir", {"adres": _TICARET + "a/..?x=1"}, False),
    ("reklam", "getir", {"adres": _TICARET + "a%2f..%2f..%2fyonetim"}, False),
    ("reklam", "getir", {"adres": _TICARET + "a%5C..%5Cyonetim"}, False),
    ("reklam", "getir", {"adres": _TICARET + "..\\..\\yonetim"}, False),
    ("reklam", "getir", {"adres": _TICARET + "a\\b.pdf"}, False),
    ("reklam", "getir", {"adres": _TICARET + "./a.pdf"}, False),
    ("reklam", "getir", {"adres": _TICARET + "sentetik/ornek..bulten.pdf"}, True),
    ("reklam", "getir", {"adres": _TICARET + "sentetik/..ornek.pdf"}, True),
    ("reklam", "getir", {"adres": _TICARET + "sentetik/ornek...pdf"}, True),
    ("reklam", "getir", {"adres": _TICARET + ".../a.pdf"}, True),
    ("spk", "getir", {"adres": _SPK + "../yonetim"}, False),
    ("spk", "getir", {"adres": _SPK + "a/../../yonetim"}, False),
    ("spk", "getir", {"adres": _SPK + "%2e%2e/yonetim"}, False),
    ("spk", "getir", {"adres": _SPK + ".%2E/yonetim"}, False),
    ("spk", "getir", {"adres": _SPK + "a/.."}, False),
    ("spk", "getir", {"adres": _SPK + "a/..?x=1"}, False),
    ("spk", "getir", {"adres": _SPK + "a%2f..%2f..%2fyonetim"}, False),
    ("spk", "getir", {"adres": _SPK + "a%5C..%5Cyonetim"}, False),
    ("spk", "getir", {"adres": _SPK + "..\\..\\yonetim"}, False),
    ("spk", "getir", {"adres": _SPK + "a\\b.pdf"}, False),
    ("spk", "getir", {"adres": _SPK + "./a.pdf"}, False),
    ("spk", "getir", {"adres": _SPK + "sentetik/ornek..bulten.pdf"}, True),
    ("spk", "getir", {"adres": _SPK + "sentetik/..ornek.pdf"}, True),
    ("spk", "getir", {"adres": _SPK + "sentetik/ornek...pdf"}, True),
    ("spk", "getir", {"adres": _SPK + ".../a.pdf"}, True),
    ("spk", "getir", {"adres": _SPK + "sentetik/bulten.pdf", "sayi": "2026/92"}, True),
    ("spk", "getir", {"adres": "https://ws.spk.gov.tr/data/a.pdf"}, False),
    ("rekabet", "getir", {"adres": _REKABET, "sayi": "x" * 40}, True),
    ("rekabet", "getir", {"adres": _REKABET + "&x=1"}, False),
    ("rekabet", "getir", {"adres": _REKABET[:-1]}, False),
    ("rekabet", "getir", {"adres": _REKABET + "\n"}, False),
]


@pytest.mark.parametrize(("kaynak", "islem", "govde", "gecerli"), KURUM_GOVDELERI)
def test_yeni_govde_semalari(kaynak, islem, govde, gecerli):
    assert govde_dogrulayici(islem, kaynak).is_valid(govde) is gecerli


# --- ortak şema ve Uyuşmazlık Mahkemesi (Tur 17) ---------------------------------------------------

_HSK = "https://www.hsk.gov.tr/Eklentiler/"

# (kaynak, işlem, gövde, geçerli mi). TS testi aynı satırları taşır (`sema.test.ts`, `ortak_govde_semasi`).
ORTAK_GOVDELER = [
    ("hsk", "ara", {}, True),
    ("hsk", "ara", {"yil": 2000, "sayfa": 1}, True),
    ("hsk", "ara", {"yil": 2100, "sayfa": 2000}, True),
    ("hsk", "ara", {"yil": 1999}, False),
    ("hsk", "ara", {"yil": 2101}, False),
    ("hsk", "ara", {"sayfa": 0}, False),
    ("hsk", "ara", {"sayfa": 2001}, False),
    ("hsk", "ara", {"metin": "x" * 200, "tarih_bas": "2026-01-01", "tarih_bit": "2026-12-31"}, True),
    ("hsk", "ara", {"metin": ""}, False),
    ("hsk", "ara", {"metin": "x" * 201}, False),
    ("hsk", "ara", {"baslik": "x" * 201}, False),
    ("hsk", "ara", {"sayi": "x" * 201}, False),
    ("hsk", "ara", {"metin": "x", "sayi": "2026/5"}, False),
    ("hsk", "ara", {"metin": "x", "baslik": "x"}, False),
    ("hsk", "ara", {"baslik": "x", "sayi": "x"}, False),
    ("hsk", "ara", {"tarih_bas": "2026-02-30"}, False),
    ("hsk", "ara", {"sorgu": "x"}, False),
    ("hsk", "getir", {"adres": _HSK + "a" * (600 - len(_HSK))}, True),
    ("hsk", "getir", {"adres": _HSK + "a" * (601 - len(_HSK))}, False),
    ("hsk", "getir", {"adres": _HSK + "a.pdf", "sayi": "x" * 40}, True),
    ("hsk", "getir", {"adres": _HSK + "a.pdf", "sayi": "x" * 41}, False),
    ("hsk", "getir", {"adres": _HSK + "a.pdf", "sayi": ""}, False),
    ("hsk", "getir", {"adres": _HSK + "a b.pdf"}, False),
    ("hsk", "getir", {"adres": _HSK + "ş.pdf"}, False),
    ("hsk", "getir", {"adres": _HSK + "a.pdf\n"}, False),
    ("hsk", "getir", {"adres": "http://www.hsk.gov.tr/a.pdf"}, False),
    ("hsk", "getir", {"adres": "https://"}, False),
    ("hsk", "getir", {"sayi": "5"}, False),
    ("hsk", "getir", {"adres": _HSK + "a.pdf", "kurum": "hsk"}, False),
    # kendi şeması olan kaynak ortak şemaya düşmez
    ("reklam", "ara", {"sayfa": 1}, False),
    ("reklam", "ara", {"metin": "x"}, False),
    ("spk", "ara", {"sayfa": 51}, False),
    ("reklam", "getir", {"adres": _HSK + "a.pdf"}, False),
    ("uyusmazlik", "ara", {}, True),
    ("uyusmazlik", "ara", {"metin": "x" * 255}, True),
    ("uyusmazlik", "ara", {"metin": "x" * 256}, False),
    ("uyusmazlik", "ara", {"esas_no": "2026/12"}, True),
    ("uyusmazlik", "ara", {"karar_no": "2026/12"}, True),
    ("uyusmazlik", "ara", {"karar_no": "2026/12\n"}, False),
    ("uyusmazlik", "ara", {"esas_no": "2026-12"}, False),
    ("uyusmazlik", "ara", {"esas_no": "2026/12", "karar_no": "2026/12"}, False),
    ("uyusmazlik", "ara", {"metin": "x", "esas_no": "2026/12"}, False),
    ("uyusmazlik", "ara", {"sayfa": 1}, False),
    ("uyusmazlik", "getir", {"esas_no": "2026/12"}, True),
    ("uyusmazlik", "getir", {}, False),
    ("uyusmazlik", "getir", {"karar_no": "2026/12"}, False),
]


@pytest.mark.parametrize(("kaynak", "islem", "govde", "gecerli"), ORTAK_GOVDELER)
def test_ortak_govde_semasi(kaynak, islem, govde, gecerli):
    assert govde_dogrulayici(islem, kaynak, genel=True).is_valid(govde) is gecerli


# (işlem, gövde, geçerli mi). TS testi aynı satırları taşır (`sema.test.ts`, `resmi_veri.`).
VERI_GOVDELERI = [
    ("ara", {}, True),
    ("ara", {"metin": "x" * 250, "sayfa": 2000}, True),
    ("ara", {"sayfa": 1}, True),
    ("ara", {"kimlik": "ornek_veri:24"}, True),
    ("ara", {"kimlik": "ornek_veri:62016CJ0123(01)"}, True),
    ("ara", {"metin": "x", "kimlik": "ornek_veri:24"}, False),
    ("ara", {"sayfa": 1, "kimlik": "ornek_veri:24"}, False),
    ("ara", {"metin": ""}, False),
    ("ara", {"metin": "x" * 251}, False),
    ("ara", {"sayfa": 0}, False),
    ("ara", {"sayfa": 2001}, False),
    ("ara", {"kimlik": "24"}, False),
    ("ara", {"kimlik": "ornek_veri:"}, False),
    ("ara", {"kimlik": "ornek_veri:24\n"}, False),
    ("ara", {"kimlik": "ornek_veri:a b"}, False),
    ("ara", {"kimlik": "ornek_veri:" + "a" * 101}, False),
    ("ara", {"yil": 2026}, False),
    ("ara", {"baslik": "x"}, False),
    ("getir", {"kimlik": "ornek_veri:24"}, True),
    ("getir", {"kimlik": "ornek_veri:24", "adres": _HSK + "a" * (600 - len(_HSK))}, True),
    ("getir", {"kimlik": "ornek_veri:24", "adres": _HSK + "a" * (601 - len(_HSK))}, False),
    ("getir", {"kimlik": "ornek_veri:24", "adres": "http://www.hsk.gov.tr/a.pdf"}, False),
    ("getir", {"kimlik": "ornek_veri:24", "adres": _HSK + "ş.pdf"}, False),
    ("getir", {"adres": _HSK + "a.pdf"}, False),
    ("getir", {"kimlik": "ornek_veri:24", "metin": "x"}, False),
    ("getir", {}, False),
]


@pytest.mark.parametrize(("islem", "govde", "gecerli"), VERI_GOVDELERI)
def test_resmi_veri_govde_semasi(islem, govde, gecerli):
    """Kendi şeması olmayan veri kaynağı ortak `resmi_veri` şemasını kullanır."""
    assert govde_dogrulayici(islem, "ornek_veri", genel="resmi_veri").is_valid(govde) is gecerli


def test_veri_kaynaginin_ortak_semasi_liste_belgeninki_degildir():
    assert not sema_var_mi("ornek_veri", "ara") and sema_var_mi("ornek_veri", "ara", genel="resmi_veri")
    assert govde_dogrulayici("ara", "ornek_veri", genel=True).is_valid({"yil": 2026})
    assert not sema_var_mi("ornek_veri", "fihrist", genel="resmi_veri")


def test_ortak_sema_yalniz_genel_adaptor_tasiyan_kaynagindir():
    """`genel_adaptor: null` olan, kendi şeması da bulunmayan kaynak ortak şemaya düşmez."""
    assert not sema_var_mi("hsk", "ara") and sema_var_mi("hsk", "ara", genel=True)
    with pytest.raises(SemaHatasi):
        govde_dogrulayici("ara", "hsk")
    for islem in ("fihrist", "", "__class__"):
        assert not sema_var_mi("hsk", islem, genel=True), islem


# --- desen çevirisi ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("kalip", "beklenen"),
    [
        (r"^[0-9]{4}/[0-9]+$", r"^[0-9]{4}/[0-9]+\Z"),
        (r"^a$|^b$", r"^a\Z|^b\Z"),  # her kol
        (r"^a\$b$", r"^a\$b\Z"),  # kaçışlı dolar düz dolardır
        (r"^[$]x$", r"^[$]x\Z"),  # sınıf içi dolar düz dolardır
        (r"^[\]$]x$", r"^[\]$]x\Z"),  # sınıf içinde kaçışlı `]`: sınıf bitmez
        (r"^a\\$", r"^a\\\Z"),  # çift ters bölü kaçışı bitirir: sonraki `$` kaçışsızdır
    ],
)
def test_ecma_kalibi_kacissiz_sinif_disi_dolari_girdi_sonuna_cevirir(kalip, beklenen):
    assert ecma_kalibi(kalip).pattern == beklenen


def test_ecma_kalibi_zaten_girdi_sonu_olan_desen_ayni_anlami_korur():
    """`(?![\\s\\S])` (hiçbir karakter yok = girdi sonu) `\\s`/`\\S` çevirisinden sonra da yalnız girdi sonunda eşleşir."""
    d = ecma_kalibi(r"^https://x\.y/(?:a|b)(?![\s\S])")
    assert d.search("https://x.y/a") and d.search("https://x.y/b")
    for kotu in ("https://x.y/a\n", "https://x.y/a ", "https://x.y/a\ufeff", "https://x.y/a\x85"):
        assert not d.search(kotu), repr(kotu)


def test_ecma_kalibi_sondaki_satir_sonunu_reddeder_python_davranisinin_aksine():
    kalip = r"^[0-9]{4}/[0-9]+$"
    assert re.search(kalip, "2026/1\n")  # Python anlamı: geçer (sorun budur)
    assert ecma_kalibi(kalip).search("2026/1")
    for kotu in ("2026/1\n", "2026/1\n\n", "2026/1\r\n", "\n2026/1", "2026/1 "):
        assert not ecma_kalibi(kalip).search(kotu), repr(kotu)


# --- işlem gövdeleri: sondaki satır sonu --------------------------------------------------------------

UUID = "00000000-0000-4000-8000-0000000000b1"
TARIH = "2026-12-19"

# (kaynak, işlem, alan) → (gövde kurucusu, geçerli değer). Gövde, alan dışında şemayı sağlayan en küçük gövdedir.
DOLAR_ALANLARI = {
    ("bedesten", "ara", "tarih_bas"): (lambda x: {"turler": ["YARGITAYKARARI"], "tarih_bas": x}, TARIH),
    ("bedesten", "ara", "tarih_bit"): (lambda x: {"turler": ["YARGITAYKARARI"], "tarih_bit": x}, TARIH),
    ("bedesten", "getir", "document_id"): (lambda x: {"document_id": x}, "sentetik-yargitay-1"),
    ("bedesten", "mevzuat_ara", "mevzuat_no"): (lambda x: {"mevzuat_no": x}, "6698"),
    ("bedesten", "madde_agaci", "mevzuat_id"): (lambda x: {"mevzuat_id": x}, "104383"),
    ("bedesten", "madde_getir", "madde_id"): (lambda x: {"madde_id": x}, "sentetik-madde-1"),
    ("bedesten", "mevzuat_metni", "mevzuat_id"): (lambda x: {"mevzuat_id": x}, "104383"),
    ("bedesten", "gerekce_getir", "gerekce_id"): (lambda x: {"gerekce_id": x}, "sentetik-gerekce-1"),
    ("yargitay", "ara", "tarih_min"): (lambda x: {"metin": "kira", "tarih_min": x}, TARIH),
    ("yargitay", "ara", "tarih_max"): (lambda x: {"metin": "kira", "tarih_max": x}, TARIH),
    ("yargitay", "getir", "uuid"): (lambda x: {"uuid": x}, UUID),
    ("aym", "ara", "basvuru_no"): (lambda x: {"tip": "BireyselBasvuru", "basvuru_no": x}, "2019/12345"),
    ("aym", "ara", "esas_no"): (lambda x: {"tip": "NormDenetimi", "esas_no": x}, "2020-45"),
    ("aym", "ara", "karar_no"): (lambda x: {"tip": "NormDenetimi", "karar_no": x}, "2021/7"),
    ("aym", "getir", "uuid"): (lambda x: {"tip": "BireyselBasvuru", "uuid": x}, UUID),
    ("resmi_gazete", "fihrist", "gun"): (lambda x: {"gun": x}, "2026-12-18"),  # `Tarih` `$ref`'i + kendi `(?![\s\S])` deseni
    ("kvkk", "ara", "tarih_bas"): (lambda x: {"tarih_bas": x}, TARIH),
    ("kvkk", "ara", "tarih_bit"): (lambda x: {"tarih_bit": x}, TARIH),
    ("liste_belge", "ara", "tarih_bas"): (lambda x: {"tarih_bas": x}, TARIH),
    ("liste_belge", "ara", "tarih_bit"): (lambda x: {"tarih_bit": x}, TARIH),
}


def _dolar_kullanan_alanlar() -> set[tuple[str, str, str]]:
    """Şemada (doğrudan ya da `Tarih` `$ref`'i üzerinden) `$` ile biten desen taşıyan her `(kaynak, işlem, alan)`."""
    bulunan = set()
    for kaynak, islemler in isci_sema()["islemler"].items():
        for islem, tanim in islemler.items():
            for alan, ozellik in tanim.get("properties", {}).items():
                desen = ozellik.get("pattern", "")
                if desen.endswith("$") or ozellik.get("$ref", "").endswith("/Tarih"):  # Tarih deseni `^…$`'dir
                    bulunan.add((kaynak, islem, alan))
    return bulunan


def test_tablo_sondaki_dolarli_butun_alanlari_kapsar():
    """Şemaya `$` ile biten yeni bir alan eklenirse bu tabloya da eklenmeli (aksi halde satır sonu açığı sessizce geri gelir)."""
    assert set(DOLAR_ALANLARI) == _dolar_kullanan_alanlar()


@pytest.mark.parametrize(("kaynak", "islem", "alan"), sorted(DOLAR_ALANLARI), ids=lambda x: x)
def test_sondaki_satir_sonu_govdeyi_gecersiz_kilar(kaynak, islem, alan):
    kur, gecerli = DOLAR_ALANLARI[(kaynak, islem, alan)]
    dogrulayici = govde_dogrulayici(islem, kaynak)
    assert dogrulayici.is_valid(kur(gecerli)), (kaynak, islem, alan, "geçerli değer geçmeli")
    for kotu in (gecerli + "\n", gecerli + "\r\n", gecerli + "\n\n"):
        assert not dogrulayici.is_valid(kur(kotu)), (kaynak, islem, alan, repr(kotu))


def test_standart_dogrulayici_ayni_degeri_gecirirdi_sorunun_kaniti():
    """Karşılaştırma: kütüphanenin kendi `Draft202012Validator`'ı `"2026/1\\n"`'i geçirir; işçi doğrulayıcısı geçirmez."""
    from hukuk_tr.sema import kayit_defteri

    kok = isci_sema()["$id"]
    standart = Draft202012Validator(
        {"$ref": f"{kok}#/islemler/aym/ara"}, registry=kayit_defteri(), format_checker=Draft202012Validator.FORMAT_CHECKER
    )
    govde = {"tip": "NormDenetimi", "esas_no": "2026/1\n"}
    assert standart.is_valid(govde)
    assert not govde_dogrulayici("ara", "aym").is_valid(govde)


@pytest.mark.parametrize("kaynak_islem", [("resmi_gazete", "fihrist"), ("resmi_gazete", "kalem_getir"), ("mevzuat_gov", "metin")])
def test_zaten_girdi_sonu_kullanan_desenler_etkilenmez(kaynak_islem):
    kaynak, islem = kaynak_islem
    govdeler = {
        ("resmi_gazete", "fihrist"): ({"gun": "2026-12-18"}, {"gun": "2026-12-18\n"}),
        ("resmi_gazete", "kalem_getir"): (
            {"url": "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm"},
            {"url": "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm\n"},
        ),
        ("mevzuat_gov", "metin"): ({"tur": 1, "no": "9001", "tertip": "5"}, {"tur": 1, "no": "9001\n", "tertip": "5"}),
    }[kaynak_islem]
    dogrulayici = govde_dogrulayici(islem, kaynak)
    assert dogrulayici.is_valid(govdeler[0]) and not dogrulayici.is_valid(govdeler[1])


def test_dogrulayici_onbellegi_ve_bicim_denetimi_korunur():
    d = govde_dogrulayici("getir", "aym")
    assert govde_dogrulayici("getir", "aym") is d  # `@cache`
    assert not d.is_valid({"tip": "BireyselBasvuru", "uuid": "güvensiz id"})  # yalnız satır sonu değil, biçim de denetlenir
    assert not d.is_valid({"tip": "BireyselBasvuru", "uuid": "x" * 65})
    assert d.is_valid({"tip": "BireyselBasvuru", "uuid": "x" * 64})


# --- `\s`/`\S`: ECMA-262 boşluk kümesi (M1) ---------------------------------------------------------------


def _ecma_bosluk_mu(c: str) -> bool:
    """ECMA-262 `\\s` = WhiteSpace (TAB, VT, FF, SP, NBSP, ZWNBSP, Unicode `Zs`) + LineTerminator (LF, CR, LS, PS); BAĞIMSIZ kural (üretimdeki tablodan türetilmez)."""
    import unicodedata

    return c in "\t\n\v\f\r\ufeff\u2028\u2029" or unicodedata.category(c) == "Zs"


def test_ecma_bosluk_kumesi_butun_unicode_uzerinde_ecma_ile_ayni():
    bosluk, bosluk_degil = ecma_kalibi(r"\s"), ecma_kalibi(r"\S")
    fark = [n for n in range(0x110000) if bool(bosluk.fullmatch(chr(n))) != _ecma_bosluk_mu(chr(n))]
    assert fark == []
    fark = [n for n in range(0x110000) if bool(bosluk_degil.fullmatch(chr(n))) == _ecma_bosluk_mu(chr(n))]
    assert fark == []


def test_python_ile_ecma_boslugunun_bilinen_farklari():
    """Python `re` ile ECMA'nın ayrıştığı karakterler: U+001C-U+001F ve U+0085 yalnız Python'da, U+FEFF yalnız ECMA'da boşluktur."""
    for c in ("\x1c", "\x1d", "\x1e", "\x1f", "\x85"):
        assert re.fullmatch(r"\s", c) and not ecma_kalibi(r"\s").fullmatch(c) and ecma_kalibi(r"\S").fullmatch(c), repr(c)
    assert not re.fullmatch(r"\s", "\ufeff") and ecma_kalibi(r"\s").fullmatch("\ufeff") and not ecma_kalibi(r"\S").fullmatch("\ufeff")


@pytest.mark.parametrize(
    ("kalip", "kabul", "ret"),
    [
        (r"^[\s]$", [" ", "\u00a0", "\ufeff", "\u2028"], ["\x85", "\x1c", "a"]),
        (r"^[^\s]$", ["\x85", "\x1c", "a"], [" ", "\u00a0", "\ufeff", "\u2028"]),
        (r"^[\S]$", ["\x85", "\x1c", "a"], [" ", "\u00a0", "\ufeff", "\u2028"]),
        (r"^[a\s]$", ["a", " ", "\ufeff"], ["b", "\x85"]),
        (r"^[^\S]$", [" ", "\u00a0", "\ufeff", "\u2028"], ["\x85", "\x1c", "a"]),
        (r"^[\s\S]$", ["\x85", " ", "\ufeff", "a", "\n"], []),
        (r"^\S[\s\S]*\S$", ["x\x85", "x\ny"], ["x", " x ", "\ufeff\ufeff"]),
    ],
)
def test_ecma_bosluk_siniflari_sinif_ici_ve_dis_formlar(kalip, kabul, ret):
    desen = ecma_kalibi(kalip)
    for k in kabul:
        assert desen.search(k), (kalip, k)
    for r in ret:
        assert not desen.search(r), (kalip, r)


def test_govde_dogrulayicisi_u0085_gecerli_ufeff_gecersiz_sorgu_sayar():
    """`sorgu` deseni `\\S`: ECMA'ya göre U+0085 boşluk DEĞİLdir (geçerli), U+FEFF boşluktur (yalnız o ise geçersiz). Kapı (JS) ile aynı karar."""
    d = govde_dogrulayici("ara", "aym")
    govde = {"tip": "BireyselBasvuru"}
    assert d.is_valid({**govde, "sorgu": "\u0085"})
    assert d.is_valid({**govde, "sorgu": "\x1c"})
    assert not d.is_valid({**govde, "sorgu": "\ufeff"})
    assert not d.is_valid({**govde, "sorgu": " \u00a0\ufeff\t\n"})
    assert d.is_valid({**govde, "sorgu": "\ufeffa"})


def test_mevzuat_gov_ifade_deseni_ecma_boslugu_ile():
    d = govde_dogrulayici("ara", "mevzuat_gov")
    assert d.is_valid({"ifade": "a\u0085b", "tur": 1}) and d.is_valid({"ifade": "\u0085\u0085", "tur": 1})
    assert not d.is_valid({"ifade": "\ufeffa", "tur": 1}) and not d.is_valid({"ifade": "a\ufeff", "tur": 1})  # uçlar ECMA boşluğu


def _desen_gez(deger, yol=""):
    if isinstance(deger, dict):
        for k, v in deger.items():
            if k == "pattern" and isinstance(v, str):
                yield yol, v
            else:
                yield from _desen_gez(v, f"{yol}/{k}")
    elif isinstance(deger, list):
        for i, v in enumerate(deger):
            yield from _desen_gez(v, f"{yol}[{i}]")


def _cevrilmeyen_yapilar(kalip: str) -> list[str]:
    """Python ve ECMA'da ANLAMI AYRILAN, `ecma_kalibi`nin çevirmediği yapılar: `\\d \\D \\w \\W \\b \\B` ve sınıf dışı kaçışsız `.`."""
    bulunan, i, sinifta = [], 0, False
    while i < len(kalip):
        c = kalip[i]
        if c == "\\" and i + 1 < len(kalip):
            if kalip[i + 1] in "dDwWbB":
                bulunan.append(kalip[i : i + 2])
            i += 2
            continue
        if sinifta:
            sinifta = c != "]"
        elif c == "[":
            sinifta = True
        elif c == ".":
            bulunan.append(".")
        i += 1
    return bulunan


def test_semalarda_cevrilmeyen_unicode_farkli_yapilar_kullanilmaz():
    """Modül notundaki "şemalarda kullanılmaz" iddiasının denetimi: yeni bir şema deseni `\\d`/`\\w`/`\\b`/`.` getirirse bu test çevirinin genişletilmesini zorlar."""
    from hukuk_tr.sema import sema_dizini

    kullanilan = []
    for dosya in sorted(sema_dizini().glob("*.schema.json")):
        import json

        for yol, kalip in _desen_gez(json.loads(dosya.read_text(encoding="utf-8"))):
            kullanilan += [(dosya.name, yol, y) for y in _cevrilmeyen_yapilar(kalip)]
    assert kullanilan == []
    assert _cevrilmeyen_yapilar(r"^a\d.b[.]\w$") == [r"\d", ".", r"\w"]  # tarayıcının kendisi çalışıyor
