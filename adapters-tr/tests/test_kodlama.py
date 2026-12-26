"""Kodlama çözme ve HTML → metin testleri (Task 4): `hukuk_tr/kodlama.py`."""

import time

import pytest

from hukuk_tr import kodlama
from hukuk_tr.kodlama import baytlari_coz, beyan_bul, html_metne
from hukuk_tr.zarf import AdaptorHatasi

TURKCE = "Çağrı ışığı İstanbul'da şöyle üç öğe: ĞÜŞİÖÇ ğüşıöç. "


def test_utf8_bayt_1254_meta_dogru_cozulur():
    # sayfa windows-1254 beyan eder ama baytlar UTF-8'dir: bayt kanıtı beyanı geçer
    metin = TURKCE * 10
    html = f'<html><head><meta charset="windows-1254"></head><body>{metin}</body></html>'
    cozulen, kodlama = baytlari_coz(html.encode("utf-8"), "windows-1254")
    assert cozulen == html
    assert kodlama == "utf-8"


def test_utf8_bom_atilir():
    cozulen, kodlama = baytlari_coz("\ufeffMerhaba İstanbul".encode("utf-8"), None)
    assert cozulen == "Merhaba İstanbul"
    assert kodlama == "utf-8"


def test_1254_bayt_beyansiz_cozulur():
    metin = TURKCE * 10
    cozulen, kodlama = baytlari_coz(metin.encode("cp1254"), None)
    assert cozulen == metin
    assert kodlama == "windows-1254"


def test_1254_bayt_yanlis_utf8_beyaniyla_da_cozulur():
    metin = TURKCE * 10
    cozulen, kodlama = baytlari_coz(metin.encode("cp1254"), "utf-8")
    assert cozulen == metin
    assert kodlama == "windows-1254"


def test_gecerli_utf8_icindeki_degistirme_karakteri_utf8_kalir():
    # kaynak metnin kendisinde `\uFFFD` olabilir (kayıplı eski dönüşüm); geçerli UTF-8'i 1254 sanmak her harfi bozar
    cozulen, kodlama = baytlari_coz("Madde \ufffd işte".encode("utf-8"), None)
    assert (cozulen, kodlama) == ("Madde \ufffd işte", "utf-8")


def test_1254_tanimsiz_bayt_degistirme_karakteri_olur():
    cozulen, kodlama = baytlari_coz(b"abc\x81def", None)  # 0x81 windows-1254'te tanımsız
    assert (cozulen, kodlama) == ("abc\ufffddef", "windows-1254")


def test_bos_bayt():
    assert baytlari_coz(b"", None) == ("", "utf-8")


def test_mojibake_ayristirma_kodlama():
    # UTF-8 metni latin-1 sanıp yeniden UTF-8'e çevirmek: geçerli UTF-8 ama harfler bozuk (Ã¼, Ä±, Å\x9f ...)
    bozuk = (TURKCE * 10).encode("utf-8").decode("latin-1").encode("utf-8")
    with pytest.raises(AdaptorHatasi) as e:
        baytlari_coz(bozuk, "utf-8")
    assert e.value.sebep == "ayristirma"
    assert e.value.ayrinti == "kodlama"


def test_mojibake_esigi_ve_alt_sinir():
    govde = "a" * 400
    # 400 harf için eşik: %0,5 = 2 harf; 3 bozuk kalıp eşiği aşar, 2 aşmaz
    assert baytlari_coz((govde + "Ã" * 2).encode("utf-8"), None)[0].startswith("a")
    with pytest.raises(AdaptorHatasi):
        baytlari_coz((govde + "Ã" * 3).encode("utf-8"), None)
    # 200 harfin altında denetim yoktur
    kisa = "Ã" * 50
    assert baytlari_coz(kisa.encode("utf-8"), None)[0] == kisa


@pytest.mark.parametrize("kalip", ["Ã", "Ä±", "Å", "\ufffd"])
def test_mojibake_her_kalip_sayilir(kalip):
    govde = "a" * 300 + kalip * 10
    with pytest.raises(AdaptorHatasi) as e:
        baytlari_coz(govde.encode("utf-8"), None)
    assert e.value.ayrinti == "kodlama"


def _eski_mojibake_hata_mi(metin: str) -> bool:
    """Düzeltme turu 2'den önceki (her zaman harf sayan) denetimin AYNI kuralı; yeni denetimle aynı sonucu vermelidir."""
    harf = sum(1 for c in metin if c.isalpha())
    if harf < kodlama.MOJIBAKE_ESIK_HARF:
        return False
    bozuk = sum(metin.count(kalip) for kalip in kodlama.MOJIBAKE_KALIPLARI)
    return bozuk / harf > kodlama.MOJIBAKE_ESIK_ORAN


def test_mojibake_denetimi_eski_kuralla_ayni_sonucu_verir():
    import random

    rng = random.Random(3)
    parcalar = ["a", "ş", "Ğ", "1", " ", "\n", "Ã", "Ä±", "Å", "\ufffd", "x"]
    for _ in range(3000):
        metin = "".join(rng.choice(parcalar) for _ in range(rng.randint(0, 600)))
        beklenen = _eski_mojibake_hata_mi(metin)
        try:
            kodlama._mojibake_denetle(metin)
            sonuc = False
        except AdaptorHatasi:
            sonuc = True
        assert sonuc == beklenen, repr(metin[:60])


def test_mojibake_denetimi_bozuk_kalip_yoksa_harf_saymaz_ve_buyuk_metinde_hizlidir():
    """M-6: `baytlari_coz` olay döngüsünde çalışır (`http.py`); 20 MiB'a kadar gövdede harf başına Python döngüsü ≈ 1 sn tutuyordu. Bozuk kalıp yoksa
    oran sıfırdır: harfler sayılmaz (yalnız dört `str.count`). Süre, aynı makinede eski kuralın süresiyle KARŞILAŞTIRILIR (CI hızından bağımsız)."""
    import time

    metin = ("Kanun maddesi gereğince başvuru yapılmıştır. " * 20_000)[:900_000]
    bas = time.perf_counter()
    for _ in range(3):
        kodlama._mojibake_denetle(metin)
    yeni = time.perf_counter() - bas
    bas = time.perf_counter()
    for _ in range(3):
        _eski_mojibake_hata_mi(metin)
    eski = time.perf_counter() - bas
    assert yeni * 5 < eski, f"yeni {yeni:.3f} sn, eski {eski:.3f} sn"


def test_beyan_bul_baslik_once_sonra_meta():
    assert beyan_bul("text/html; charset=WINDOWS-1254", b"") == "windows-1254"
    assert beyan_bul("text/html", b'<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-9">') == "iso-8859-9"
    assert beyan_bul(None, b'<html><meta charset="utf-8">') == "utf-8"
    assert beyan_bul("text/html; charset=utf-8", b'<meta charset="windows-1254">') == "utf-8"
    assert beyan_bul("application/json", b"{}") is None
    assert beyan_bul(None, b"") is None


# --- `<meta>` kodlama beyanı: sınırlı pencere, doğrusal ---------------------------------------------------


@pytest.mark.parametrize(
    ("bayt", "beklenen"),
    [
        (b'<meta charset="utf-8">', "utf-8"),
        (b"<META CHARSET=Windows-1254>", "windows-1254"),
        (b"<meta charset = 'iso-8859-9' >", "iso-8859-9"),
        (b'<meta http-equiv="Content-Type" content="text/html; charset=windows-1254">', "windows-1254"),
        (b'<meta name="x"><meta charset=utf-8>', "utf-8"),  # ilk etikette yok, ikincisinde var
        (b'<meta name="a" content="b"\n  charset=\n\t"UTF-8">', "utf-8"),  # satır sonu ve sekme
        (b"<meta <meta charset=utf-8>", "utf-8"),  # iç içe başlangıç: aynı pencerede
        (b"<meta" + b" x" * 100 + b" charset=utf-8>", "utf-8"),
        (b"<metacharset=utf-8>", None),  # `<meta` ile `charset` arasında en az bir bayt şart (eski desenle aynı)
        (b'<meta name="a">charset=utf-8', None),  # etiketin dışındaki charset sayılmaz
        (b"<meta name=a charset=>", None),  # değer yok
        (b"<meta>", None),
        (b"", None),
        (b"charset=utf-8", None),
        (b"<meta " + b"x" * 2000 + b" charset=utf-8>", None),  # pencere dışında (gerçek etiketler 1 KiB'ı geçmez)
    ],
)
def test_beyan_bul_meta_bicimleri(bayt, beklenen):
    assert beyan_bul(None, bayt) == beklenen


def test_beyan_bul_meta_yalniz_ilk_16_kib():
    dolgu = b"x" * kodlama.META_TARAMA_BAYT
    assert beyan_bul(None, dolgu + b'<meta charset="utf-8">') is None
    assert beyan_bul(None, dolgu[:-30] + b'<meta charset="utf-8">') == "utf-8"


META_KOTU = {
    "meta_yigini": lambda n: b"<meta" * (n // 5),
    "meta_bosluk": lambda n: b"<meta " * (n // 6),
    "meta_x": lambda n: b"<meta x" * (n // 7),
    "meta_tek_uzun": lambda n: b"<meta " + b"a" * n,
    "meta_charset_yigini": lambda n: b"<meta charset" * (n // 13),
    "meta_charset_esit_yigini": lambda n: b"<meta charset=" * (n // 14),
}


def _en_az_sure(islev, tekrar=5) -> float:
    en_az = float("inf")
    for _ in range(tekrar):
        bas = time.perf_counter()
        islev()
        en_az = min(en_az, time.perf_counter() - bas)
    return en_az


@pytest.mark.parametrize("ad", list(META_KOTU))
def test_beyan_bul_meta_kotu_girdide_hizli(ad):
    girdi = META_KOTU[ad](kodlama.META_TARAMA_BAYT)
    assert _en_az_sure(lambda: beyan_bul(None, girdi), 3) < 0.5  # eski desen bu girdilerde ≈ 0,2-0,3 sn; yeni ≈ 0,01-0,02 sn


@pytest.mark.parametrize("ad", ["meta_yigini", "meta_bosluk", "meta_x"])
def test_meta_charset_dogrusal_buyur(ad):
    """`>` içermeyen `<meta` yığınında süre boyutla doğrusal artar (eski `[^>]+?` deseni ikinci derecedendi): 8x girdi → ≪ 64x süre."""
    kucuk, buyuk = META_KOTU[ad](8_192), META_KOTU[ad](65_536)
    t1 = _en_az_sure(lambda: kodlama._meta_charset(kucuk), 7)
    t2 = _en_az_sure(lambda: kodlama._meta_charset(buyuk), 7)
    assert t2 < max(t1, 1e-4) * 30, (ad, t1, t2)  # doğrusal ≈ 8x; ikinci derece ≈ 64x


# --- html_metne ----------------------------------------------------------------------------------


def test_html_metne_script_style_nav_atilir():
    html = (
        "<html><head><title>Başlık</title><style>p{color:red}</style></head><body>"
        "<nav><a href='/'>Ana sayfa</a><nav>iç</nav></nav>"
        "<script>var gizli = 1;</script><p>Madde 1</p><script>x</script></body></html>"
    )
    metin = html_metne(html)
    assert metin == "Madde 1"
    for atilan in ("gizli", "color", "Ana sayfa", "iç"):
        assert atilan not in metin


def test_html_metne_blok_ogeler_satir_sonu_satir_ici_ogeler_bitisik():
    html = "<div>bir<b>kalın</b>iki</div><p>üç<br>dört</p><ul><li>a</li><li>b</li></ul><h1>Başlık</h1>sonra"
    assert html_metne(html) == "birkalıniki\nüç\ndört\na\nb\nBaşlık\nsonra"


def test_html_metne_bosluklar_teke_iner():
    html = "<p>  çok \t\n  boşluk\u00a0\u00a0var   </p>\n\n\n<p>ikinci</p><div> </div><div></div>"
    assert html_metne(html) == "çok boşluk var\nikinci"


def test_html_metne_tablo_satirlari_ayri_hucreler_ayni_satirda():
    html = "<table><tr><td>No</td><td>Ad</td></tr><tr><td>1</td><td>Kanun</td></tr></table>"
    assert html_metne(html) == "No Ad\n1 Kanun"


def test_html_metne_varliklar_cozulur_ve_yorumlar_atilir():
    assert html_metne("<p>a &amp; b &lt; c &nbsp;d</p><!-- gizli yorum -->") == "a & b < c d"


def test_html_metne_bos_ve_parca_girdi():
    assert html_metne("") == ""
    assert html_metne("   ") == ""
    assert html_metne("yalnız metin") == "yalnız metin"
    assert html_metne("<p>kapanmamış <b>etiket") == "kapanmamış etiket"


def test_html_metne_cok_derin_ic_ice_yapi_ozyineleme_sinirina_takilmaz():
    derinlik = 5000
    html = "<div>" * derinlik + "ic" + "</div>" * derinlik
    assert html_metne(html).strip() == "ic"
