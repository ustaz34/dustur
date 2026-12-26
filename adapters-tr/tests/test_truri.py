"""`tr://` adres üreticisi testleri (Task 4): `hukuk_tr/truri.py`.

Tek kaynak `contract/tr-uri.md` belgesidir. Slug tablosunun her satırı ve katlama tablosunun her harfi
belgeden okunup sınanır; kalan örnekler aşağıda açıkça yazılır ve belgede geçtikleri denetlenir
(TS tarafı `gateway/src/tr-uri.ts` aynı örnekleri sınar, Task 13).
"""

import re
from datetime import date
from pathlib import Path

import pytest

from hukuk_tr import truri
from hukuk_tr.truri import aym_uri, kanun_uri, karar_uri, mulga_turu_mu, mulga_uri, rg_uri, slug

BELGE_YOLU = Path(__file__).resolve().parents[2] / "contract" / "tr-uri.md"
BELGE = BELGE_YOLU.read_text(encoding="utf-8")

# Belgenin "Biçimsel dilbilgisi" bölümünün kanonik karşılığı: üretilen her adres buna uymalıdır.
_SAYI = r"[0-9]+"
_YIL = r"[0-9]{4}"
_SLUG = r"[a-z0-9]+(?:-[a-z0-9]+)*"
_NUMARA = rf"{_YIL}-{_SAYI}"
KANONIK = re.compile(
    "|".join(
        [
            rf"tr://kanun/{_SAYI}(?:/m{_SAYI}(?:-[a-z]+)?)?",
            rf"tr://rg/{_YIL}-[0-9]{{2}}-[0-9]{{2}}(?:/M{_SAYI})?/{_SAYI}",
            rf"tr://(?:yargitay|danistay|yerel|istinaf)/{_SLUG}/{_NUMARA}/{_NUMARA}",
            rf"tr://aym/(?:norm|bireysel)/{_NUMARA}",
        ]
    )
)


def _tablo(baslik_satiri: str) -> list[list[str]]:
    """Belgede `baslik_satiri` ile başlayan markdown tablosunun gövde satırları (hücreler, ters tırnaksız)."""
    satirlar = [s.strip() for s in BELGE.splitlines()]  # katlama tablosu bir liste öğesinin içinde (girintili)
    i = satirlar.index(baslik_satiri)
    sonuc: list[list[str]] = []
    for satir in satirlar[i + 2 :]:  # i + 1: ayırıcı satır
        if not satir.startswith("|"):
            break
        sonuc.append([h.strip() for h in satir.strip().strip("|").split("|")])
    return sonuc


def _tirnaksiz(hucre: str) -> str:
    assert hucre.startswith("`") and hucre.endswith("`"), hucre
    return hucre[1:-1]


# --- slug ----------------------------------------------------------------------------------------


def test_slug_kapatilan_ve_turkce():
    assert slug("(Kapatılan)15. Ceza Dairesi") == "15-ceza-dairesi"
    assert slug("(Kapatılan) 11. Hukuk Dairesi") == "11-hukuk-dairesi"
    assert slug("İSTANBUL ışığı ÇÖĞÜŞ") == "istanbul-isigi-cogus"
    assert slug("Hâkimler ve Savcılar Kurulu") == "hakimler-ve-savcilar-kurulu"
    assert slug("Îdare Mahkemesi 2. Dairesi") == "idare-mahkemesi-2-dairesi"
    assert slug("Mahkûmiyet Dairesi") == "mahkumiyet-dairesi"


def test_slug_yalniz_bastaki_kapatilan_atilir():
    assert slug("9. Hukuk Dairesi (Kapatılan)") == "9-hukuk-dairesi-kapatilan"
    assert slug("(Kapatılan)(Kapatılan) 9. Daire") == "kapatilan-9-daire"


def test_slug_bos_kalirsa_bos_doner():
    assert slug("") == ""
    assert slug("  --  ") == ""
    assert slug("(Kapatılan)") == ""
    assert slug("é€") == ""  # tablo dışı ASCII dışı karakterler katlanmaz, ayırıcı sayılır


def test_slug_ayiricilar_tek_tire_olur_ve_kenarlar_atilir():
    assert slug("  Ankara   BAM / 4. Hukuk  Dairesi  ") == "ankara-bam-4-hukuk-dairesi"
    assert slug("a--b__c") == "a-b-c"
    assert slug("---x---") == "x"


def test_slug_birlesik_nokta_atilir():
    assert slug("i\u0307zmir") == "izmir"  # `i` + U+0307 (birçok kütüphanenin İ küçültmesi)
    assert slug("I\u0307ZMIR") == "izmir"


def test_slug_nfc_normallestirir():
    # ayrışık (NFD) girdi, bileşik (NFC) ile aynı slug'ı verir
    assert slug("S\u0327anlıurfa") == "sanliurfa"  # S + birleşik çengel
    assert slug("g\u0306ece") == "gece"  # g + birleşik kısa işareti (ğ)
    assert slug("a\u0302") == "a"  # a + birleşik şapka (â)
    assert slug("Ha\u0302kimler") == "hakimler"
    assert slug("u\u0308") == "u"  # u + birleşik iki nokta (ü)


def test_slug_belgedeki_katlama_tablosunun_her_harfi():
    satirlar = _tablo("| Girdi | Çıktı |")
    assert len(satirlar) >= 9
    for girdi_hucresi, cikti_hucresi in satirlar:
        cikti = _tirnaksiz(cikti_hucresi)
        harfler = re.findall(r"`([^`]+)`", girdi_hucresi)
        assert harfler
        for harf in harfler:
            assert slug(harf) == cikti, f"{harf!r} -> {slug(harf)!r}, beklenen {cikti!r}"


def test_slug_belgedeki_her_ornek_satiri():
    satirlar = _tablo("| Girdi | Slug |")
    assert len(satirlar) >= 12
    for girdi_hucresi, slug_hucresi in satirlar:
        girdi, beklenen = _tirnaksiz(girdi_hucresi), _tirnaksiz(slug_hucresi)
        assert slug(girdi) == beklenen, f"{girdi!r}"


# --- karar_uri -----------------------------------------------------------------------------------


def test_karar_uri_yargitay():
    assert (
        karar_uri("yargitay", "9. Hukuk Dairesi", "2026/6327", "2026/10989")
        == "tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989"
    )
    # "(Kapatılan)" öneki ve harf biçimi adresi değiştirmez
    assert (
        karar_uri("yargitay", "(Kapatılan) 11. Hukuk Dairesi", "2020/1", "2021/2")
        == "tr://yargitay/11-hukuk-dairesi/2020-1/2021-2"
    )
    assert karar_uri("yargitay", "Hukuk Genel Kurulu", "2019/3", "2020/4") == "tr://yargitay/hukuk-genel-kurulu/2019-3/2020-4"
    assert karar_uri("danistay", "10. Daire", "2024/1500", "2025/300") == "tr://danistay/10-daire/2024-1500/2025-300"


def test_karar_uri_belgedeki_ornekler():
    uretilen = [
        (karar_uri("yargitay", "9. Hukuk Dairesi", "2026/6327", "2026/10989"), "tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989"),
        (karar_uri("danistay", "10. Daire", "2024/1500", "2025/300"), "tr://danistay/10-daire/2024-1500/2025-300"),
        (
            karar_uri("yerel", "İstanbul 23. Asliye Ticaret Mahkemesi", "2024/512", "2025/880"),
            "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-512/2025-880",
        ),
        (
            karar_uri("istinaf", "İstanbul Bölge Adliye Mahkemesi 3. Hukuk Dairesi", "2025/100", "2025/200"),
            "tr://istinaf/istanbul-bolge-adliye-mahkemesi-3-hukuk-dairesi/2025-100/2025-200",
        ),
        (aym_uri("bireysel", "2019/12345"), "tr://aym/bireysel/2019-12345"),
        (aym_uri("norm", "2020/45"), "tr://aym/norm/2020-45"),
        (kanun_uri("6698"), "tr://kanun/6698"),
        (kanun_uri("6698", "5"), "tr://kanun/6698/m5"),
        (kanun_uri("5237", "53/A"), "tr://kanun/5237/m53-a"),
        (rg_uri(date(2023, 5, 8), 1, 1), "tr://rg/2023-05-08/M1/1"),
        (rg_uri(date(2026, 12, 18), None, 0), "tr://rg/2026-12-18/0"),
    ]
    for sonuc, beklenen in uretilen:
        assert sonuc == beklenen
        assert beklenen in BELGE, f"{beklenen} belgedeki örneklerde yok"
        assert KANONIK.fullmatch(sonuc), sonuc


@pytest.mark.parametrize(
    ("tur", "birim", "esas", "karar"),
    [
        ("ictihat", "9. Hukuk Dairesi", "2026/6327", "2026/10989"),  # bilinmeyen tür
        ("", "9. Hukuk Dairesi", "2026/6327", "2026/10989"),
        ("YARGITAY", "9. Hukuk Dairesi", "2026/6327", "2026/10989"),  # tür anahtar sözcüğü küçük harftir (dilbilgisi)
        ("Danıştay", "10. Daire", "2024/1500", "2025/300"),
        ("yargitay", "", "2026/6327", "2026/10989"),  # boş slug
        ("yargitay", "(Kapatılan)", "2026/6327", "2026/10989"),
        ("yargitay", "???", "2026/6327", "2026/10989"),
        ("yargitay", "9. Hukuk Dairesi", "", "2026/10989"),
        ("yargitay", "9. Hukuk Dairesi", "6327", "2026/10989"),  # yıl yok
        ("yargitay", "9. Hukuk Dairesi", "26/6327", "2026/10989"),  # yıl dört hane değil
        ("yargitay", "9. Hukuk Dairesi", "2026/", "2026/10989"),
        ("yargitay", "9. Hukuk Dairesi", "2026/abc", "2026/10989"),
        ("yargitay", "9. Hukuk Dairesi", "2026/6327", "2026-10989"),
        ("yargitay", "9. Hukuk Dairesi", "2026/6327", ""),
        ("yargitay", "9. Hukuk Dairesi", "2026/6327/1", "2026/10989"),
        ("yargitay", "9. Hukuk Dairesi", "٢٠٢٦/٦٣٢٧", "2026/10989"),  # Unicode rakam sayı değildir
    ],
)
def test_karar_uri_uretilemezse_none(tur, birim, esas, karar):
    assert karar_uri(tur, birim, esas, karar) is None


def test_karar_uri_numaralar_oldugu_gibi_korunur():
    assert karar_uri("yerel", "Ankara 1. Asliye Hukuk Mahkemesi", " 2024 / 0012 ", "2025/007") == (
        "tr://yerel/ankara-1-asliye-hukuk-mahkemesi/2024-0012/2025-007"
    )


# --- kanun_uri -----------------------------------------------------------------------------------


def test_kanun_uri_madde_duzeyleri():
    assert kanun_uri("6698") == "tr://kanun/6698"
    assert kanun_uri("6698", None) == "tr://kanun/6698"
    assert kanun_uri("6698", "") == "tr://kanun/6698"
    assert kanun_uri("6698", "5") == "tr://kanun/6698/m5"
    assert kanun_uri("5237", "53/A") == "tr://kanun/5237/m53-a"
    assert kanun_uri("5237", " 53 / a ") == "tr://kanun/5237/m53-a"
    assert kanun_uri("5237", "53/Ç") == "tr://kanun/5237/m53-c"  # harf slug kuralıyla katlanır
    assert kanun_uri("5237", "53/AA") == "tr://kanun/5237/m53-aa"  # dilbilgisi `1*harf` kabul eder
    assert "//" not in kanun_uri("5237", "53/A").removeprefix("tr://")  # adres madde numarasından `/` almaz


@pytest.mark.parametrize(
    "madde",
    ["Ek Madde 1", "Geçici Madde 3", "5 mükerrer", "Mükerrer 5", "gecici 3", "geçici ek 3", "geçici 3/2", "5/A/2", "53-a", "A", "5.", "5/1", "5/é", "madde"],
)
def test_kanun_uri_tanimsiz_madde_kanun_duzeyine_iner(madde):
    # contract/tr-uri.md "Tanımsız noktalar": üretici null değil, kanun düzeyine iner (TS tarafı aynısını seçer)
    assert kanun_uri("5237", madde) == "tr://kanun/5237"


def test_kanun_uri_onekli_madde():
    """Ek, geçici, muvakkat ve mükerrer madde kanonik yazımıyla adres alır (TS `kanunUri` ile aynı)."""
    assert kanun_uri("5651", "ek 4") == "tr://kanun/5651/ek-m4"
    assert kanun_uri("6100", "geçici 3") == "tr://kanun/6100/gecici-m3"
    assert kanun_uri("6831", "muvakkat 1") == "tr://kanun/6831/muvakkat-m1"
    assert kanun_uri("193", "mükerrer 20/B") == "tr://kanun/193/mukerrer-m20-b"
    assert kanun_uri("854", "ek geçici 1") == "tr://kanun/854/ek-gecici-m1"
    assert mulga_uri("506", "geçici 20") == "tr://mulga/506/gecici-m20"


@pytest.mark.parametrize("no", ["", "abc", "6698/1", " ", "٦٦٩٨"])
def test_kanun_uri_gecersiz_no_value_error(no):
    with pytest.raises(ValueError):
        kanun_uri(no)


def test_kanun_uri_numara_9_hane_siniri_ts_ile_ayni():
    """Son inceleme 4/5 M-8: TS `kanunUri` 9 haneyi (baştaki sıfırlar atıldıktan sonra) aşan numarada `null` verir; Python da `ValueError` vermeli (eskiden sınırsız adres üretirdi)."""
    assert truri.KANUN_NO_AZAMI_HANE == 9
    assert kanun_uri("1" * 9) == f"tr://kanun/{'1' * 9}"
    assert kanun_uri("0" + "1" * 9) == f"tr://kanun/0{'1' * 9}"  # baştaki sıfır sayılmaz; numara olduğu gibi yazılır
    assert kanun_uri("000000" + "6698") == "tr://kanun/0000006698"
    for uzun in ("1" * 10, "9" * 30, "0" * 12 + "1" * 10, " " + "1" * 10 + " "):
        with pytest.raises(ValueError, match="9 hane"):
            kanun_uri(uzun)
    with pytest.raises(ValueError):
        kanun_uri("7" * 64, "5")  # madde olsa da


def test_kanun_no_azami_hane_tek_tanim():
    """Sabit `truri`'de tanımlıdır; adaptörlerin `_ortak` modülü aynı değeri yeniden kullanır (iki ayrı 9 olmaz)."""
    from hukuk_tr.adaptorler import _ortak

    assert _ortak.KANUN_NO_AZAMI_HANE is truri.KANUN_NO_AZAMI_HANE


# --- mulga_uri (F5) --------------------------------------------------------------------------------


def test_mulga_uri_madde_duzeyleri():
    assert mulga_uri("818") == "tr://mulga/818"
    assert mulga_uri("818", "125") == "tr://mulga/818/m125"
    assert mulga_uri("1475", "13/A") == "tr://mulga/1475/m13-a"
    assert mulga_uri("765", "Ek Madde 1") == "tr://mulga/765"  # tanımsız madde biçimi: madde düzeyi yazılmaz
    with pytest.raises(ValueError):
        mulga_uri("818/A")


@pytest.mark.parametrize(
    ("tur", "beklenen"),
    [
        ("MULGA", True),
        ("MULGA_KHK", True),
        ("MULGA_CBK", True),
        ("MULGA_YONETMELIK", True),  # ölçülmedi; önekle tanınır: kaynak yeni bir mülga türü eklerse yürürlükte sanılmaz
        ("mulga_khk", True),
        (" MULGA ", True),
        ("5", True),  # Bedesten sayısal kodu
        ("MULGAT", False),
        ("YENI_MULGA", False),
        ("KANUN", False),
        ("CB_KARAR", False),
        ("55", False),
        ("", False),
    ],
)
def test_mulga_turu_mu(tur, beklenen):
    assert mulga_turu_mu(tur) is beklenen


# --- rg_uri --------------------------------------------------------------------------------------


def test_rg_uri_mukerrer():
    assert rg_uri(date(2023, 5, 8), 1, 1) == "tr://rg/2023-05-08/M1/1"
    assert rg_uri(date(2023, 5, 8), 2, 17) == "tr://rg/2023-05-08/M2/17"
    assert rg_uri(date(2026, 12, 18), None, 0) == "tr://rg/2026-12-18/0"  # PDF kalemi: sıra 0
    assert rg_uri(date(2026, 1, 2), None, 3) == "tr://rg/2026-01-02/3"  # ay ve gün iki haneli
    assert rg_uri(date(900, 1, 2), None, 3) == "tr://rg/0900-01-02/3"  # yıl dört haneli


@pytest.mark.parametrize(("mukerrer", "sira"), [(0, 1), (-1, 1), (1, -1), (None, -5)])
def test_rg_uri_gecersiz_deger_value_error(mukerrer, sira):
    with pytest.raises(ValueError):
        rg_uri(date(2023, 5, 8), mukerrer, sira)


# --- aym_uri -------------------------------------------------------------------------------------


def test_aym_uri():
    assert aym_uri("bireysel", "2019/12345") == "tr://aym/bireysel/2019-12345"
    assert aym_uri("norm", "2020/45") == "tr://aym/norm/2020-45"


@pytest.mark.parametrize(
    ("tip", "no"),
    [("diger", "2019/1"), ("", "2019/1"), ("NORM", "2020/45"), ("norm", ""), ("norm", "45"), ("norm", "20/45"), ("norm", "2020/x")],
)
def test_aym_uri_uretilemezse_none(tip, no):
    assert aym_uri(tip, no) is None


# --- kanun serisi (Görev 12b ek 1) --------------------------------------------------------------------------------------


@pytest.mark.parametrize(("tertip", "beklenen"), [("4", True), ("5", True), ("3", False), ("1", False), ("6", False), ("35", False), ("05", False), (" 5", False), ("", False), ("x", False), (None, False)])
def test_guncel_kanun_tertibi_mi_yalniz_4_ve_5_tam_eslesme(tertip, beklenen):
    from hukuk_tr.truri import guncel_kanun_tertibi_mi

    assert guncel_kanun_tertibi_mi(tertip) is beklenen


def test_guncel_kanun_tertipleri_sabiti_ts_ile_ayni():
    """TS eşi `gateway/src/kaynak/kanun-serisi.ts` `GUNCEL_KANUN_TERTIPLERI = ["4", "5"]` (ve tohum/takip/kuyruk aynı kuralı kullanır)."""
    from hukuk_tr.truri import GUNCEL_KANUN_TERTIPLERI

    assert GUNCEL_KANUN_TERTIPLERI == frozenset({"4", "5"})
    ts = (Path(__file__).resolve().parents[2] / "gateway" / "src" / "kaynak" / "kanun-serisi.ts").read_text(encoding="utf-8")
    assert 'GUNCEL_KANUN_TERTIPLERI: readonly string[] = ["4", "5"]' in ts


@pytest.mark.parametrize(
    ("tertip", "beklenen"),
    [("1", False), ("2", False), ("3", False), ("4", False), ("5", False), ("0", True), ("6", True), ("35", True), ("05", True), (" 5", True), ("", True), ("x", True), (None, True)],
)
def test_kanun_tertibi_bilinmiyor_mu_duzstur_1_5_disi_ya_da_okunamayan(tertip, beklenen):
    """12b inceleme I-1: Düstur 1–5 (1–3 eski, 4–5 güncel seri) bilinen tertiptir; geri kalanı (yok/boş/okunamayan/tanınmayan) BİLİNMEYENdir."""
    from hukuk_tr.truri import kanun_tertibi_bilinmiyor_mu

    assert kanun_tertibi_bilinmiyor_mu(tertip) is beklenen


def test_taninan_kanun_tertipleri_ve_uyari_adi_ts_ile_ayni():
    from hukuk_tr.truri import TANINAN_KANUN_TERTIPLERI, TERTIP_BILINMIYOR_UYARISI
    from hukuk_tr.zarf import BILINEN_UYARILAR

    assert TANINAN_KANUN_TERTIPLERI == frozenset({"1", "2", "3", "4", "5"})
    assert TERTIP_BILINMIYOR_UYARISI in BILINEN_UYARILAR
    ts = (Path(__file__).resolve().parents[2] / "gateway" / "src" / "kaynak" / "kanun-serisi.ts").read_text(encoding="utf-8")
    assert 'TANINAN_KANUN_TERTIPLERI: readonly string[] = ["1", "2", "3", "4", "5"]' in ts
    assert f'TERTIP_BILINMIYOR_UYARISI = "{TERTIP_BILINMIYOR_UYARISI}"' in ts
