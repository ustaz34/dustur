"""`adaptorler/_ortak.py` Task 9'da eklenen ya da buraya taşınan yardımcıların testleri.

`bos_mu` ve `kanun_no_normallestir` Bedesten mevzuat modülünden taşındı (davranış değişmedi: Bedesten testleri aynen geçer).
İstanbul saati yardımcıları (`simdi_utc`/`bugun`/`simdi_iso`) `hukuk_tr/saat.py`'dedir ve `tests/test_saat.py`'de sınanır.
"""

import pytest

from hukuk_tr.adaptorler import _ortak, bedesten_mevzuat, mevzuat_gov


GORUNMEZ_VAKALARI = [
    ("Karar\U000e0049\U000e007f metni", "Karar metni"),
    ("a \u202e b\u202c", "a b"),
    ("\u2066\u061c\U000e0041", ""),
    ("hâkim i\u0307şçi kâ\xadğıt a\u0302 x\u200dy", "hâkim i\u0307şçi kâ\xadğıt a\u0302 x\u200dy"),
    ("a\U000e0100b\U000e01efc\u2061d\u2064e\ufff9f\ufffbg", "abcdefg"),  # değişke seçici ekleri, görünmez işleçler, satır arası imleri
]
"""`gateway/test/kaynak/ortak.test.ts`teki `GORUNMEZ_VAKALARI` ile aynı."""


@pytest.mark.parametrize(("girdi", "beklenen"), GORUNMEZ_VAKALARI)
def test_gorunmez_yonerge_karakterleri_duz_alana_girmez(girdi, beklenen):
    assert _ortak.temiz_metin(girdi) == beklenen
    ham = _ortak.metin_ya_da_none(girdi)
    assert (ham is None) == (beklenen == "")
    assert " ".join((ham or "").split()) == beklenen


@pytest.mark.parametrize(
    ("no", "beklenen"),
    [("6698", "6698"), ("06698", "6698"), ("006698", "6698"), ("10", "10"), ("100", "100"), ("1", "1"), ("0001", "1"), ("9" * 9, "9" * 9), ("0" * 500 + "6698", "6698")],
)
def test_kanun_no_normallestir_bastaki_sifirlari_atar(no, beklenen):
    assert _ortak.kanun_no_normallestir(no) == beklenen


def test_kanun_no_azami_hane_siniri_9():
    assert _ortak.KANUN_NO_AZAMI_HANE == 9
    assert _ortak.kanun_no_normallestir("1" * 9) == "1" * 9
    assert _ortak.kanun_no_normallestir("0" + "1" * 9) == "1" * 9  # baştaki sıfırlar sayılmaz
    for uzun in ("1" * 10, "9" * 30, "1" * 100_000, "0" + "1" * 10):  # sınırsız rakam dizisi adres/künye alanı olamaz
        assert _ortak.kanun_no_normallestir(uzun) is None


def test_kanun_no_normallestir_cok_uzun_girdide_hizli():
    import time

    baslangic = time.perf_counter()
    assert _ortak.kanun_no_normallestir("0" * 2_000_000 + "5") == "5"
    assert _ortak.kanun_no_normallestir("7" * 2_000_000) is None
    assert time.perf_counter() - baslangic < 5  # doğrusal; üst sınır bol


@pytest.mark.parametrize("no", ["", "0", "000", "6698/A", "12a", "-5", " 6698", "6698 ", "6698\n", "٦٦٩٨", "６６９８", "5.0"])
def test_kanun_no_normallestir_rakam_dizisi_degilse_ya_da_yalniz_sifirsa_none(no):
    assert _ortak.kanun_no_normallestir(no) is None


@pytest.mark.parametrize(("deger", "bos"), [(None, True), ("", True), ("   ", True), ("\n\t", True), ("a", False), (0, False), ([], False), (False, False), (" a ", False)])
def test_bos_mu(deger, bos):
    assert _ortak.bos_mu(deger) is bos


def test_bedesten_mevzuat_ve_mevzuat_gov_ayni_yardimcilari_kullanir_kopya_yok():
    assert bedesten_mevzuat.kanun_no_normallestir is _ortak.kanun_no_normallestir
    assert bedesten_mevzuat.bos_mu is _ortak.bos_mu
    assert mevzuat_gov.kanun_no_normallestir is _ortak.kanun_no_normallestir
    assert mevzuat_gov.bos_mu is _ortak.bos_mu
    assert not hasattr(bedesten_mevzuat, "_kanun_no") and not hasattr(bedesten_mevzuat, "_bos_mu")


