"""Sahte başarı ve captcha algılayıcıları testleri (Task 4): `hukuk_tr/algila.py`."""

import re
from pathlib import Path

import httpx
import pytest

from hukuk_tr.algila import ENGEL_CUMLELERI, ENGEL_GOVDE_AZAMI, captcha_var_mi, sahte_basari_mi
from hukuk_tr.http import Yanit


def yanit(metin="", *, url="https://kaynak.test/ara", kod=200, icerik_turu="text/html; charset=utf-8", veri=None):
    return Yanit(
        kod=kod,
        son_url=url,
        basliklar=httpx.Headers({"content-type": icerik_turu}) if icerik_turu else httpx.Headers(),
        bayt=metin.encode("utf-8"),
        metin=metin,
        json=veri,
    )


# --- sahte başarı --------------------------------------------------------------------------------


def test_404_html_yonlendirmesi_ayristirma():
    y = yanit("<html>Sayfa bulunamadı</html>", url="https://www.mevzuat.gov.tr/404.html")
    assert sahte_basari_mi(y, "html") == "ayristirma"
    assert sahte_basari_mi(y, "json") == "ayristirma"
    assert sahte_basari_mi(y, "bayt") == "ayristirma"


def test_404_html_yalniz_yol_kismina_bakilir():
    assert sahte_basari_mi(yanit("<p>x</p>", url="https://k.test/a/404.html?x=1"), "html") == "ayristirma"
    assert sahte_basari_mi(yanit("<p>x</p>", url="https://k.test/a?devam=/404.html"), "html") is None
    assert sahte_basari_mi(yanit("<p>x</p>", url="https://k.test/404.htm"), "html") is None


def test_json_beklenirken_html_ayristirma():
    assert sahte_basari_mi(yanit("<!DOCTYPE html><html>hata</html>"), "json") == "ayristirma"
    assert sahte_basari_mi(yanit("  \n<html>hata</html>"), "json") == "ayristirma"
    assert sahte_basari_mi(yanit("\ufeff<html>hata</html>", icerik_turu="application/json"), "json") == "ayristirma"
    # içerik türü html ve gövde ayrıştırılamadıysa da html sayılır
    assert sahte_basari_mi(yanit("Hata oluştu", icerik_turu="text/html"), "json") == "ayristirma"


def test_json_beklenirken_gercek_json_sahte_degildir():
    assert sahte_basari_mi(yanit('{"a": 1}', icerik_turu="application/json", veri={"a": 1}), "json") is None
    # sunucu türü yanlış etiketlese de gövde ayrıştırıldıysa sahte başarı yoktur
    assert sahte_basari_mi(yanit('{"a": 1}', icerik_turu="text/html", veri={"a": 1}), "json") is None
    assert sahte_basari_mi(yanit("[]", icerik_turu=None, veri=[]), "json") is None


def test_html_ya_da_bayt_beklenirken_html_sahte_degildir():
    assert sahte_basari_mi(yanit("<html>tamam</html>"), "html") is None
    assert sahte_basari_mi(yanit("<html>tamam</html>"), "bayt") is None


def test_basliklar_duz_dict_olabilir_ve_buyuk_kucuk_harf_ayirmaz():
    y = Yanit(kod=200, son_url="https://k.test/x", basliklar={"Content-Type": "text/html"}, bayt=b"Hata", metin="Hata", json=None)
    assert sahte_basari_mi(y, "json") == "ayristirma"


# --- captcha -------------------------------------------------------------------------------------


def test_isDisplayCaptcha_true_insan_dogrulamasi():
    assert "isDisplayCaptcha: true" in captcha_var_mi("var isDisplayCaptcha: true;", {})
    assert "isDisplayCaptcha: true" in captcha_var_mi('{"isDisplayCaptcha":true,"x":1}', {})
    assert "isDisplayCaptcha: true" in captcha_var_mi('{"isDisplayCaptcha" : "true"}', {})
    assert "isDisplayCaptcha: true" in captcha_var_mi("isdisplaycaptcha = TRUE", {})
    html = '<html><p id="isDisplayCaptcha">true</p></html>'
    bulunan = captcha_var_mi(html, {})
    assert '<p id="isDisplayCaptcha">true' in bulunan
    assert "DisplayCaptcha" in bulunan


def test_isDisplayCaptcha_false_captcha_degil():
    # Danıştay sayfasında gerçek bayrak `<p id="isDisplayCaptcha">false</p>`: normal sayfa captcha sayılmaz
    assert captcha_var_mi('<p id="isDisplayCaptcha">false</p>', {}) == []
    assert captcha_var_mi('<p id="isDisplayCaptcha" class="x">\n  false</p>', {}) == []
    assert captcha_var_mi('{"isDisplayCaptcha": false}', {}) == []
    assert captcha_var_mi("isDisplayCaptcha = 'false';", {}) == []


def test_isDisplayCaptcha_false_ve_true_birlikte_ise_true_bulunur():
    bulunan = captcha_var_mi('{"isDisplayCaptcha": false}<p id="isDisplayCaptcha">true</p>', {})
    assert '<p id="isDisplayCaptcha">true' in bulunan
    assert captcha_var_mi('{"isDisplayCaptcha": false}<p id="isDisplayCaptcha">false</p>', {}) == []


def test_ciplak_DisplayCaptcha_isareti():
    # emsal "FMTE" alanında yalnız `DisplayCaptcha` anahtarı görünür (spec §5.7.6)
    assert captcha_var_mi('{"FMTE": "DisplayCaptcha"}', {}) == ["DisplayCaptcha"]
    assert captcha_var_mi("window.displaycaptcha()", {}) == ["DisplayCaptcha"]


@pytest.mark.parametrize(
    ("govde", "isaret"),
    [
        ("<script>reCaptchaTimeout()</script>", "reCaptchaTimeout"),
        ('<div class="g-recaptcha" data-sitekey="6Lc"></div>', "data-sitekey"),
        ("<DIV DATA-SITEKEY='x'>", "data-sitekey"),
        ("RECAPTCHATIMEOUT", "reCaptchaTimeout"),
    ],
)
def test_diger_govde_isaretleri(govde, isaret):
    assert captcha_var_mi(govde, {}) == [isaret]


def test_captcha_basliklari():
    assert captcha_var_mi("", httpx.Headers({"X-Captcha-Verified": "false"})) == ["header:x-captcha-verified"]
    assert captcha_var_mi("", {"x-captcha-token": "t", "X-Captcha-Verified": "f"}) == [
        "header:x-captcha-token",
        "header:x-captcha-verified",
    ]
    assert captcha_var_mi("", {"Content-Type": "text/html"}) == []


def test_isaretsiz_govde_ve_basliksiz_cagri():
    assert captcha_var_mi("<html>Normal sayfa; recaptcha/api.js yüklenir ama bayrak yok</html>", {}) == []
    assert captcha_var_mi("", None) == []
    assert captcha_var_mi("", httpx.Headers()) == []


def test_birden_cok_isaret_sirali_ve_tekrarsiz():
    govde = 'data-sitekey="x" data-sitekey="y" reCaptchaTimeout isDisplayCaptcha: true <p id="isDisplayCaptcha">true</p>'
    bulunan = captcha_var_mi(govde, {})
    assert len(bulunan) == len(set(bulunan))
    assert set(bulunan) == {"isDisplayCaptcha: true", '<p id="isDisplayCaptcha">true', "DisplayCaptcha", "reCaptchaTimeout", "data-sitekey"}


# --- 200 kodlu engel sayfası (Tur 7 O, I-1) -------------------------------------------------------

F5_SAYFASI = (
    "<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. "
    "Please consult with your administrator.<br><br>Your support ID is: 1234567890</body></html>"
)


def test_engel_cumlesi_kisa_govdede_ya_da_baslikta_isarettir():
    assert captcha_var_mi(F5_SAYFASI, None) == ["request rejected", "the requested url was rejected"]
    assert captcha_var_mi("<title> Request Rejected</title>" + "x" * ENGEL_GOVDE_AZAMI, None) == ["request rejected"]


def test_engel_cumlesi_uzun_metinde_isaret_degildir():
    uzun = "MADDE 1- (1) hüküm. " * 400
    assert captcha_var_mi(uzun + "<p>The requested URL was rejected</p>", None) == []
    assert captcha_var_mi("<title>Kurul kararı: Request Rejected iletisi</title>" + uzun, None) == []


def test_engel_listesi_kapidakiyle_ayni():
    kapi = (Path(__file__).resolve().parents[2] / "gateway" / "src" / "kaynak" / "captcha-isaretleri.ts").read_text(encoding="utf-8")
    dizi = re.search(r"ENGEL_CUMLELERI = \[([^\]]*)\]", kapi)
    assert dizi is not None and tuple(re.findall(r'"([^"]+)"', dizi.group(1))) == ENGEL_CUMLELERI
