"""Aşama 0 sunucu-tarafı ölçüm aracı testleri (Task 3): `tools/olcum/probe.py` ve `hedefler.yaml`.

Probe bağımsız bir CLI'dır (`hukuk_tr` paketinden hiçbir şey içe aktarmaz); bu yüzden yolu açıkça
`sys.path`'e eklenip içe aktarılır. Hiçbir test gerçek bir siteye ya da sokete gitmez:

- HTTP katmanı `respx` ile taklit edilir (eşleşmeyen istek `AllMockedAssertionError` ile patlar);
- otomatik kullanılan `gercek_ag_yok` fixture'ı soket bağlantısı ve ad çözümlemeyi de yasaklar;
- bekleme testleri sahte saat ve sahte uyku kullanır.
"""

import dataclasses
import json
import re
import socket
import ssl
import sys
from pathlib import Path
from urllib.parse import urlsplit

import httpx
import pytest
import respx
import yaml

KOK = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(KOK / "tools" / "olcum"))
import probe  # noqa: E402  (yol yukarıda eklendi)

HEDEFLER_YOLU = KOK / "tools" / "olcum" / "hedefler.yaml"
KAYNAKLAR = KOK / "sources"
WORKER_KAYNAGI = KOK / "gateway" / "src" / "olcum.ts"

URL = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments"
UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)"


@pytest.fixture(autouse=True)
def gercek_ag_yok(monkeypatch):
    """Ağ erişimi olursa test başarısız olur (taklit atlanırsa bile gerçek bir siteye gidilmez)."""

    def yasak(*_a, **_k):
        raise AssertionError("testte gerçek ağ erişimi denendi")

    monkeypatch.setattr(socket.socket, "connect", yasak)
    monkeypatch.setattr(socket, "create_connection", yasak)
    monkeypatch.setattr(socket, "getaddrinfo", yasak)


class SahteSaat:
    """`saat()` ve `uyku(sn)`: uyku saati ilerletir; istekler sahte süre harcayabilir."""

    def __init__(self) -> None:
        self.t = 1000.0
        self.uykular: list[float] = []

    def __call__(self) -> float:
        return self.t

    def uyku(self, sn: float) -> None:
        self.uykular.append(sn)
        self.t += sn


def olc_et(h, **kw):
    """`probe.olc` her zaman iletişimli UA ister; testler varsayılan olarak UA verir."""
    kw.setdefault("ua", UA)
    return probe.olc(h, **kw)


def hedef(kimlik="t", kova="bedesten", method="GET", url=URL, govde=None, basliklar=None):
    return probe.Hedef(kimlik=kimlik, kova=kova, method=method, url=url, govde=govde, basliklar=basliklar)


def yanit_yok_olc(h: "probe.Hedef", **degisen) -> "probe.OlcumSonucu":
    """Ağsız sahte ölçüm sonucu (kos testleri için)."""
    s = probe.OlcumSonucu(
        kimlik=h.kimlik,
        host=probe.host_al(h.url),
        url=h.url,
        http_kodu=200,
        sure_ms=0,
        icerik_turu="text/html",
        hata=None,
        tls_dogrulama="tamam",
        tls_hata_sinifi=None,
        el_sikisma_asamasi=None,
        beyan_charset=None,
        olculen_charset="ascii",
        captcha_isaretleri=[],
    )
    return dataclasses.replace(s, **degisen)


def baglanti_hatasi(ic: BaseException, tur=httpx.ConnectError) -> httpx.RequestError:
    """httpcore'un yaptığı gibi: httpx istisnası, asıl OS/SSL istisnasını `__cause__` olarak taşır."""
    hata = tur("taklit")
    hata.__cause__ = ic
    return hata


def hatali_olc(ic: BaseException, *, sarmal: bool = True, tur=httpx.ConnectError) -> "probe.OlcumSonucu":
    """İstek `ic` ile başarısız olur.

    `sarmal=True`: httpx'in gerçekte verdiği zincir (httpx istisnası ← `ic`), `MockTransport` ile (respx istisnaları
    `raise ... from` ile yeniden yazdığı için zinciri bozar). `sarmal=False`: çıplak istisna, respx ile.
    """
    if sarmal:

        def isleyici(_istek):
            raise baglanti_hatasi(ic, tur)

        return olc_et(hedef(), transport=httpx.MockTransport(isleyici))
    with respx.mock:
        respx.get(URL).mock(side_effect=ic)
        return olc_et(hedef())


# --- içerik: kodlama ve captcha -----------------------------------------------------------------


@respx.mock
def test_windows1254_beyansiz_olculur():
    govde = "Resmî Gazete: Türkçe karakterler şğıİçöüŞĞÇÖÜ".encode("cp1254")
    respx.get(URL).mock(return_value=httpx.Response(200, content=govde, headers={"content-type": "text/html"}))
    s = olc_et(hedef())
    assert s.http_kodu == 200
    assert s.icerik_turu == "text/html"
    assert s.beyan_charset is None  # başlıkta da meta'da da charset yok
    assert s.olculen_charset == "windows-1254"  # bayttan ölçüldü
    assert s.tls_dogrulama == "tamam"
    assert s.el_sikisma_asamasi is None and s.tls_hata_sinifi is None and s.hata is None
    assert s.captcha_isaretleri == []


@respx.mock
def test_beyan_ile_olculen_ayrisabilir_utf8_bayt_1254_meta():
    # mevzuat.gov.tr iframe örneği: bayt UTF-8, meta Windows-1254 diyor
    html = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=Windows-1254"></head><body>Türkçe şğı</body></html>'
    respx.get(URL).mock(return_value=httpx.Response(200, content=html.encode("utf-8"), headers={"content-type": "text/html"}))
    s = olc_et(hedef())
    assert s.beyan_charset == "windows-1254"
    assert s.olculen_charset == "utf-8"


@respx.mock
def test_basliktaki_charset_meta_dan_once_gelir_ve_ascii_olculur():
    respx.get(URL).mock(
        return_value=httpx.Response(
            200,
            content=b'<meta charset="iso-8859-9"> yalniz ascii',
            headers={"content-type": 'Text/HTML; charset="UTF-8"'},
        )
    )
    s = olc_et(hedef())
    assert s.icerik_turu == "text/html"
    assert s.beyan_charset == "utf-8"
    assert s.olculen_charset == "ascii"


@respx.mock
def test_tanimsiz_kodlama_bilinmiyor_olculur():
    respx.get(URL).mock(return_value=httpx.Response(200, content=b"\xe9\xe9\xe9 caf\xe9", headers={"content-type": "text/plain"}))
    assert olc_et(hedef()).olculen_charset == "bilinmiyor"  # UTF-8 değil, Türkçe harf de yok


@respx.mock
def test_captcha_isareti_yakalanir():
    html = '<form><div class="g-recaptcha" data-sitekey="6Lc-ornek"></div></form>'
    respx.get(URL).mock(return_value=httpx.Response(200, text=html, headers={"content-type": "text/html"}))
    s = olc_et(hedef())
    assert "data-sitekey" in s.captcha_isaretleri
    assert "g-recaptcha" in s.captcha_isaretleri
    assert s.http_kodu == 200  # işaret kaydedilir, aşılmaya çalışılmaz


@respx.mock
def test_captcha_basligi_ve_isDisplayCaptcha_yakalanir():
    respx.get(URL).mock(
        return_value=httpx.Response(418, text='<p id="isDisplayCaptcha">true</p>', headers={"X-Captcha-Verified": "false"})
    )
    s = olc_et(hedef())
    assert s.http_kodu == 418
    assert "displaycaptcha" in s.captcha_isaretleri
    assert "header:x-captcha-verified" in s.captcha_isaretleri


@respx.mock
def test_captcha_isareti_olmayan_yanit_bos_liste_doner():
    respx.get(URL).mock(return_value=httpx.Response(200, text="temiz sayfa"))
    assert olc_et(hedef()).captcha_isaretleri == []


def test_captcha_isaretleri_worker_ile_ayni():
    """Worker ucundaki liste (gateway/src/olcum.ts) probe ile aynı olmalı: iki çıkışın sonucu karşılaştırılır."""
    kaynak = WORKER_KAYNAGI.read_text(encoding="utf-8")
    blok = re.search(r"CAPTCHA_ISARETLERI\s*=\s*\[(.*?)\]", kaynak, re.S)
    assert blok, "olcum.ts içinde CAPTCHA_ISARETLERI dizisi bulunamadı"
    assert re.findall(r'"([^"]+)"', blok.group(1)) == list(probe.CAPTCHA_ISARETLERI)


# --- TLS ve el sıkışma ---------------------------------------------------------------------------

EKSIK_ARA = "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: unable to get local issuer certificate (_ssl.c:1010)"
SURESI_DOLMUS = "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: certificate has expired (_ssl.c:1010)"


SARMAL = pytest.mark.parametrize("sarmal", [True, False], ids=["httpx_sarmalli", "ciplak_istisna"])


@SARMAL
def test_sertifika_dogrulama_hatasi_eksik_ara_istisnasiz(sarmal):
    s = hatali_olc(ssl.SSLCertVerificationError(1, EKSIK_ARA), sarmal=sarmal)  # istisna fırlatmaz; hata sınıfı kaydedilir
    assert s.tls_dogrulama == "eksik_ara"
    assert s.tls_hata_sinifi == "SSLCertVerificationError"
    assert s.el_sikisma_asamasi == "tls"
    assert s.http_kodu is None and s.hata


@SARMAL
def test_baska_sertifika_hatasi_eksik_ara_sayilmaz(sarmal):
    s = hatali_olc(ssl.SSLCertVerificationError(1, SURESI_DOLMUS), sarmal=sarmal)
    assert s.tls_dogrulama == "hata"
    assert s.tls_hata_sinifi == "SSLCertVerificationError"
    assert s.el_sikisma_asamasi == "tls"


def test_dogrulama_mesaji_verify_message_oncelikli():
    hata = ssl.SSLCertVerificationError(1, "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed (_ssl.c:1010)")
    hata.verify_message = "unable to get local issuer certificate"  # gerçek istisnada C katmanı bunu doldurur
    assert probe.el_sikisma_siniflandir(hata)[0] == "eksik_ara"


@SARMAL
def test_protokol_hatasi_tls_hata_olarak_kaydedilir(sarmal):
    s = hatali_olc(ssl.SSLError(1, "[SSL: SSLV3_ALERT_HANDSHAKE_FAILURE] handshake failure"), sarmal=sarmal)
    assert (s.tls_dogrulama, s.tls_hata_sinifi, s.el_sikisma_asamasi) == ("hata", "SSLError", "tls")


@SARMAL
def test_baglanti_sifirlama_tls_asamasi_kaydedilir(sarmal):
    s = hatali_olc(ConnectionResetError(104, "Connection reset by peer"), sarmal=sarmal)
    assert s.el_sikisma_asamasi == "tls"
    assert s.tls_dogrulama == "hata"
    assert s.tls_hata_sinifi == "ConnectionResetError"
    assert s.http_kodu is None and "ConnectionResetError" in s.hata


def test_reddedilen_baglanti_tcp_asamasi():
    s = hatali_olc(ConnectionRefusedError(111, "refused"))
    assert s.el_sikisma_asamasi == "tcp"
    assert s.tls_hata_sinifi is None  # TLS'e hiç gelinmedi
    assert s.http_kodu is None


def test_yanit_sirasinda_sifirlama_http_asamasi_tls_tamam():
    s = hatali_olc(ConnectionResetError(104, "reset"), tur=httpx.ReadError)
    assert s.el_sikisma_asamasi == "http"
    assert s.tls_dogrulama == "tamam"  # el sıkışma bitmişti
    assert s.tls_hata_sinifi is None


@pytest.mark.parametrize(
    "olaylar, beklenen",
    [
        (["connection.connect_tcp.started"], "tcp"),
        (["connection.connect_tcp.started", "connection.connect_tcp.complete", "connection.start_tls.started"], "tls"),
        (["connection.start_tls.started", "connection.start_tls.complete", "http11.send_request_headers.started"], "http"),
        (["http2.send_connection_init.started"], "http"),
        ([], None),
    ],
)
def test_asama_izleyici_son_baslayan_asamayi_tutar(olaylar, beklenen):
    izleyici = probe.AsamaIzleyici()
    for olay in olaylar:
        izleyici(olay, {})
    assert izleyici.son == beklenen


def test_izlenen_asama_istisna_turunden_ustundur():
    # zaman aşımı tek başına ambiguous: izleyici TLS aşamasında olduğunu söylüyorsa "tls" kaydedilir
    hata = httpx.ConnectTimeout("zaman asimi")
    assert probe.el_sikisma_siniflandir(hata, "tls")[2] == "tls"
    assert probe.el_sikisma_siniflandir(hata, None)[2] == "tcp"
    assert probe.el_sikisma_siniflandir(hata, "http")[0] == "tamam"


def test_tls_baglami_dogrulamayi_kapatmaz():
    ctx = probe.tls_baglami()
    assert ctx.verify_mode == ssl.CERT_REQUIRED
    assert ctx.check_hostname is True
    assert ctx.cert_store_stats()["x509_ca"] > 0  # certifi paketi yüklendi


@pytest.mark.parametrize(
    "ua",
    ["", "Mozilla/5.0", "loop-hukuk-altyapi/0.1.0", "loop-hukuk-altyapi/0.1.0 (+)", "loop-hukuk-altyapi/0.1.0 (+a(b)", "loop-hukuk-altyapi/0.1.0 (+a\nb)"],
)
def test_olc_iletisimsiz_ua_istek_atmadan_reddedilir(ua):
    with pytest.raises(ValueError, match="User-Agent"):
        probe.olc(hedef(), ua=ua)  # ağ çağrısı olsaydı gercek_ag_yok fixture'ı da yakalardı


def test_olc_ua_zorunlu_anahtar_sozcuktur():
    with pytest.raises(TypeError):
        probe.olc(hedef())  # varsayılan UA yok: iletişimsiz istek atılamaz


@respx.mock
def test_kos_ua_ortamdan_kurulur_iletisim_yoksa_istek_atmadan_hata(monkeypatch):
    saat = SahteSaat()
    yol = respx.get(URL).mock(return_value=httpx.Response(200, text="ok"))
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    with pytest.raises(ValueError, match="iletişim"):
        probe.kos([hedef()], saat=saat, uyku=saat.uyku, ev_ip_onayi=True)
    assert yol.call_count == 0

    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", "ortam@ornek.test")
    kosu = probe.kos([hedef()], saat=saat, uyku=saat.uyku, ev_ip_onayi=True)
    assert kosu.sonuclar[0].http_kodu == 200
    assert yol.calls.last.request.headers["user-agent"] == "loop-hukuk-altyapi/" + probe.SURUM + " (+ortam@ornek.test)"


@respx.mock
def test_istek_cerezsiz_originsiz_yonlendirmesiz_ve_kimlikli():
    yonlendirme = respx.get(URL).mock(
        return_value=httpx.Response(302, headers={"location": "https://baska.example.test/", "set-cookie": "a=b"})
    )
    s = olc_et(hedef(), ua="loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)")  # açıkça verilen UA aynen gider
    assert s.http_kodu == 302  # yönlendirme izlenmez, olduğu gibi raporlanır (başka host'a istek atılmaz)
    gonderilen = yonlendirme.calls.last.request
    basliklar = {k.lower() for k in gonderilen.headers}
    assert "cookie" not in basliklar and "origin" not in basliklar and "authorization" not in basliklar
    assert gonderilen.headers["user-agent"] == "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)"


@respx.mock
def test_post_govdesi_utf8_bayt_ve_json_basligi():
    yol = respx.post(URL).mock(return_value=httpx.Response(200, json={"ok": True}))
    govde = {"data": {"phrase": "kira ş", "pageSize": 1}}
    s = olc_et(hedef(method="POST", govde=govde))
    istek = yol.calls.last.request
    assert istek.content == json.dumps(govde, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    assert istek.headers["content-type"] == "application/json"
    assert s.icerik_turu == "application/json"
    assert s.olculen_charset == "ascii"  # JSON gövdesi kaçışlı (taklit yanıtı httpx üretti)


@respx.mock
def test_sure_ms_saatten_olculur():
    saat = SahteSaat()

    def yanit(_istek):
        saat.t += 0.25
        return httpx.Response(200, text="ok")

    respx.get(URL).mock(side_effect=yanit)
    assert olc_et(hedef(), saat=saat).sure_ms == 250


@respx.mock
def test_govde_sinirlanir_ve_kesilen_utf8_hataya_dusmez():
    # 'ş' iki baytlık: sınır tam ortadan keserse bile "utf-8" ölçülmeli
    icerik = b"a" + ("ş" * (probe.GOVDE_SINIRI_BAYT // 2 + 10)).encode("utf-8")  # 1 bayt kayık: sınır ş'nin ortasına denk gelir
    respx.get(URL).mock(return_value=httpx.Response(200, content=icerik))
    s = olc_et(hedef())
    assert s.olculen_charset == "utf-8"


# --- bekleme, kova ve devre ----------------------------------------------------------------------


def test_cumhurbaskanligi_kovasi_varsayilan_atlanir():
    cagrilar: list[str] = []

    def olc_fn(h):
        cagrilar.append(h.kimlik)
        return yanit_yok_olc(h)

    saat = SahteSaat()
    hedefler = [
        hedef("bedesten_x", "bedesten", url="https://bedesten.adalet.gov.tr/x"),
        hedef("rg_x", "cumhurbaskanligi", url="https://www.resmigazete.gov.tr/x"),
        hedef("mevzuat_x", "cumhurbaskanligi", url="https://www.mevzuat.gov.tr/x"),
    ]
    kosu = probe.kos(hedefler, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert cagrilar == ["bedesten_x"]
    assert [(a["kimlik"], a["neden"]) for a in kosu.atlananlar] == [
        ("rg_x", "cumhurbaskanligi_varsayilan_atlanir"),
        ("mevzuat_x", "cumhurbaskanligi_varsayilan_atlanir"),
    ]


def test_kova_acikca_verilirse_cumhurbaskanligi_calisir_ve_yalniz_o_kova():
    cagrilar: list[str] = []

    def olc_fn(h):
        cagrilar.append(h.kimlik)
        return yanit_yok_olc(h)

    saat = SahteSaat()
    hedefler = [
        hedef("bedesten_x", "bedesten", url="https://bedesten.adalet.gov.tr/x"),
        hedef("rg_x", "cumhurbaskanligi", url="https://www.resmigazete.gov.tr/x"),
    ]
    kosu = probe.kos(hedefler, kovalar=["cumhurbaskanligi"], saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert cagrilar == ["rg_x"]
    assert kosu.atlananlar == []


def test_hedef_kimligiyle_tek_istege_indirilir_ve_bilinmeyen_kimlik_hata():
    cagrilar: list[str] = []

    def olc_fn(h):
        cagrilar.append(h.kimlik)
        return yanit_yok_olc(h)

    saat = SahteSaat()
    hedefler = [
        hedef("rg_a", "cumhurbaskanligi", url="https://www.resmigazete.gov.tr/a"),
        hedef("rg_b", "cumhurbaskanligi", url="https://www.resmigazete.gov.tr/b"),
    ]
    probe.kos(hedefler, kovalar=["cumhurbaskanligi"], hedef_kimlikleri=["rg_b"], saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert cagrilar == ["rg_b"]
    with pytest.raises(probe.KosuHatasi, match="yok_boyle"):
        probe.kos(hedefler, kovalar=["cumhurbaskanligi"], hedef_kimlikleri=["yok_boyle"], olc_fn=olc_fn)


def test_bilinmeyen_kova_hata_verir():
    hedefler = [hedef("a1", "bedesten", url="https://bedesten.adalet.gov.tr/1")]
    with pytest.raises(probe.KosuHatasi, match="cumhurbaskanlıgı"):
        probe.kos(hedefler, kovalar=["cumhurbaskanlıgı"], olc_fn=yanit_yok_olc)


def test_host_basina_3_5sn_beklenir():
    saat = SahteSaat()
    cagrilar: list[str] = []

    def olc_fn(h):
        cagrilar.append(h.kimlik)
        return yanit_yok_olc(h)

    hedefler = [
        hedef("a1", "bedesten", url="https://bedesten.adalet.gov.tr/1"),
        hedef("a2", "bedesten", url="https://bedesten.adalet.gov.tr/2"),
        hedef("b1", "yargitay", url="https://karararama-services.yargitay.gov.tr/1"),
        hedef("a3", "bedesten", url="https://bedesten.adalet.gov.tr/3"),
    ]
    probe.kos(hedefler, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert cagrilar == ["a1", "a2", "b1", "a3"]
    # a2, a1'den 3,5 sn sonra; b1 başka host (bekleme yok); a3 için a2'den beri b1 arası saat ilerlemedi → yine 3,5 sn
    assert saat.uykular == pytest.approx([3.5, 3.5])
    assert probe.HOST_ARALIGI_SN == 3.5


def test_bekleme_onceki_istegin_bitisinden_sayilir():
    saat = SahteSaat()

    def olc_fn(h):
        saat.t += 1.0  # istek 1 sn sürdü
        return yanit_yok_olc(h)

    hedefler = [
        hedef("a1", "bedesten", url="https://bedesten.adalet.gov.tr/1"),
        hedef("a2", "bedesten", url="https://bedesten.adalet.gov.tr/2"),
    ]
    probe.kos(hedefler, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert saat.uykular == pytest.approx([3.5])  # istek süresi beklemeden düşülmez: bitişten 3,5 sn (konservatif)


def test_ayni_kovadaki_farkli_hostlar_kova_hizina_uyar():
    saat = SahteSaat()
    hedefler = [
        hedef("rg", "cumhurbaskanligi", url="https://www.resmigazete.gov.tr/1"),
        hedef("mv", "cumhurbaskanligi", url="https://www.mevzuat.gov.tr/1"),
        hedef("ks", "cumhurbaskanligi", url="https://kms.kaysis.gov.tr/1"),
    ]
    probe.kos(hedefler, kovalar=["cumhurbaskanligi"], saat=saat, uyku=saat.uyku, olc_fn=yanit_yok_olc)
    assert saat.uykular == pytest.approx([3.0, 3.0])  # 1 istek / 3 sn (host aralığı 3,5 sn aynı host içindir)


@pytest.mark.parametrize(
    "degisen, sebep",
    [
        ({"http_kodu": 403}, "http_403"),
        ({"http_kodu": 418}, "http_418"),
        ({"http_kodu": 428}, "http_428"),
        ({"http_kodu": 429}, "http_429"),
        ({"captcha_isaretleri": ["data-sitekey"]}, "insan_dogrulamasi"),
        ({"http_kodu": None, "el_sikisma_asamasi": "tls", "tls_dogrulama": "hata", "tls_hata_sinifi": "ConnectionResetError", "hata": "ConnectError"}, "yanit_alinamadi"),
        ({"http_kodu": None, "el_sikisma_asamasi": "tcp", "tls_dogrulama": "hata", "hata": "ConnectTimeout: zaman asimi"}, "yanit_alinamadi"),
        ({"http_kodu": None, "el_sikisma_asamasi": "http", "tls_dogrulama": "tamam", "hata": "ReadTimeout: zaman asimi"}, "yanit_alinamadi"),
    ],
)
def test_engel_belirtisi_sonrasi_ayni_kovanin_kalani_atlanir(degisen, sebep):
    saat = SahteSaat()
    cagrilar: list[str] = []

    def olc_fn(h):
        cagrilar.append(h.kimlik)
        return yanit_yok_olc(h, **(degisen if h.kimlik == "a1" else {}))

    hedefler = [
        hedef("a1", "bedesten", url="https://bedesten.adalet.gov.tr/1"),
        hedef("a2", "bedesten", url="https://bedesten.adalet.gov.tr/2"),
        hedef("y1", "yargitay", url="https://karararama-services.yargitay.gov.tr/1"),
    ]
    kosu = probe.kos(hedefler, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert cagrilar == ["a1", "y1"]  # bedesten kovasında devre açıldı, yargitay etkilenmedi
    assert [(a["kimlik"], a["neden"]) for a in kosu.atlananlar] == [("a2", f"devre_acik:{sebep}")]
    assert [s.kimlik for s in kosu.sonuclar] == ["a1", "y1"]


def test_eksik_ara_kovayi_durdurmaz():
    """Eksik ara sertifika beklenen bir zincir sorunudur (certs/ altına eklenir), engel belirtisi değildir."""
    saat = SahteSaat()
    cagrilar: list[str] = []
    eksik_ara = dict(
        http_kodu=None,
        tls_dogrulama="eksik_ara",
        tls_hata_sinifi="SSLCertVerificationError",
        el_sikisma_asamasi="tls",
        hata="ConnectError: unable to get local issuer certificate",
    )

    def olc_fn(h):
        cagrilar.append(h.kimlik)
        return yanit_yok_olc(h, **(eksik_ara if h.kimlik == "a1" else {}))

    hedefler = [
        hedef("a1", "bedesten", url="https://bedesten.adalet.gov.tr/1"),
        hedef("a2", "bedesten", url="https://bedesten.adalet.gov.tr/2"),
    ]
    kosu = probe.kos(hedefler, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert cagrilar == ["a1", "a2"]
    assert kosu.atlananlar == []


def test_devre_sebebi_birim():
    h = hedef()
    assert probe.devre_sebebi(yanit_yok_olc(h)) is None
    assert probe.devre_sebebi(yanit_yok_olc(h, http_kodu=404)) is None
    assert probe.devre_sebebi(yanit_yok_olc(h, http_kodu=None, tls_dogrulama="eksik_ara", el_sikisma_asamasi="tls")) is None
    # eksik_ara dışındaki TLS hataları ve her yanıtsızlık durdurur
    assert probe.devre_sebebi(yanit_yok_olc(h, http_kodu=None, tls_dogrulama="hata", el_sikisma_asamasi="tls")) == "yanit_alinamadi"
    assert probe.devre_sebebi(yanit_yok_olc(h, http_kodu=None, tls_dogrulama="hata", el_sikisma_asamasi="tcp")) == "yanit_alinamadi"
    assert probe.devre_sebebi(yanit_yok_olc(h, http_kodu=429)) == "http_429"
    assert probe.devre_sebebi(yanit_yok_olc(h, captcha_isaretleri=["data-sitekey"])) == "insan_dogrulamasi"


# --- parametreler --------------------------------------------------------------------------------


def test_parametre_yerine_konur_eksikse_hedef_atlanir():
    saat = SahteSaat()
    alinan: list[probe.Hedef] = []

    def olc_fn(h):
        alinan.append(h)
        return yanit_yok_olc(h)

    h = hedef(
        "belge",
        "yargitay",
        method="POST",
        url="https://karararama-services.yargitay.gov.tr/api/kararlar/karar/{{karar_uuid}}",
        govde={"data": {"documentId": "{{belge_id}}", "sabit": 1}},
    )
    kosu = probe.kos([h], parametreler={"karar_uuid": "abc-123", "belge_id": "42"}, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert alinan[0].url.endswith("/karar/abc-123")
    assert alinan[0].govde == {"data": {"documentId": "42", "sabit": 1}}
    assert kosu.atlananlar == []

    alinan.clear()
    kosu = probe.kos([h], parametreler={"karar_uuid": "abc-123"}, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    assert alinan == []  # çözülmemiş {{...}} ile istek atılmaz
    assert [(a["kimlik"], a["neden"]) for a in kosu.atlananlar] == [("belge", "parametre_eksik:belge_id")]


def test_parametre_degeri_ve_yazimi_denetlenir():
    assert probe.parametreleri_oku(["belge_id=42", "k=a.b-c_D"]) == {"belge_id": "42", "k": "a.b-c_D"}
    for kotu in ["belge_id=../etc", "belge_id=a b", "belge_id=", "belge_id", "Belge=1", "belge_id=a/b", "belge_id=..", "belge_id=-x", "belge_id=" + "x" * 101]:
        with pytest.raises(ValueError):
            probe.parametreleri_oku([kotu])


# --- hedefler.yaml -------------------------------------------------------------------------------

BEKLENEN_KIMLIKLER = {
    "bedesten_ictihat_ara", "bedesten_ictihat_belge",
    "bedesten_mevzuat_ara", "bedesten_mevzuat_turleri", "bedesten_mevzuat_madde_agaci",
    "bedesten_mevzuat_metni", "bedesten_mevzuat_madde", "bedesten_mevzuat_gerekce",
    "yargitay_ara", "yargitay_karar", "yargitay_daireler", "yargitay_mahkeme_turleri",
    "aym_ara", "aym_detay",
    "rg_fihrist", "rg_kalem_htm", "rg_kalem_pdf",
    "mevzuat_gov_ara", "mevzuat_gov_metin", "mevzuat_gov_metin_yonetmelik",
    "kaysis_ana", "seddk_ana",
    "kurul_reklam", "kurul_rekabet", "kurul_spk", "diyanet_robots", "diyanet_gunler", "diyanet_yil", "diyanet_aralik",
    # Kaynak politikası (Task 12): robots.txt ve koşullar/gizlilik sayfaları
    "politika_bedesten_robots", "politika_bedesten_mevzuat_adalet_robots", "politika_bedesten_uyap_gizlilik",
    "politika_aym_robots", "politika_aym_norm_robots", "politika_aym_kvkk",
    "politika_mevzuat_gov_robots", "politika_mevzuat_gov_gizlilik", "politika_mevzuat_gov_gizlilik_www",
    "politika_resmi_gazete_robots", "politika_resmi_gazete_gizlilik", "politika_resmi_gazete_gizlilik_www",
}  # fmt: skip

# Yeni kaynak adayları (Tur 13): tek tek sayılmaz, biçimleri ve kuralları denetlenir. Sayıları ve robots → liste sırası: gateway/test/olcum-deneme.test.ts
YENI_KAYNAK = re.compile(r"kurul_[a-z0-9_]+_(robots|liste)")

HOST_KAYNAK = {
    "bedesten.adalet.gov.tr": "bedesten",
    "karararama-services.yargitay.gov.tr": "yargitay",
    "kararlarbilgibankasi.anayasa.gov.tr": "aym",
    "www.resmigazete.gov.tr": "resmi_gazete",
    "www.mevzuat.gov.tr": "mevzuat_gov",
    # Politika hedeflerinin ek hostları (Task 12); kova yine kaynağın manifest kovasıdır.
    "mevzuat.adalet.gov.tr": "bedesten",
    "uyap.gov.tr": "bedesten",  # yalnız belge okuma (manifest izinli_hostlar'ında DEĞİL)
    "normkararlarbilgibankasi.anayasa.gov.tr": "aym",
    "anayasa.gov.tr": "aym",  # yalnız belge okuma (manifest izinli_hostlar'ında DEĞİL)
    "mevzuat.gov.tr": "mevzuat_gov",
    "resmigazete.gov.tr": "resmi_gazete",
}


def test_hedefler_yaml_gecerli_ve_kapsam_tam():
    hedefler = probe.hedefleri_yukle(HEDEFLER_YOLU)
    yeni = [h for h in hedefler if YENI_KAYNAK.fullmatch(h.kimlik)]
    assert {h.kimlik for h in hedefler} - {h.kimlik for h in yeni} == BEKLENEN_KIMLIKLER
    assert yeni
    for h in yeni:
        assert h.method == ("POST" if h.kimlik in ("kurul_epdk_veri_liste", "kurul_tihek_veri_liste", "kurul_tihek_suz_liste", "kurul_sayistay_ara_liste", "kurul_sayistay_ilam_liste", "kurul_sayistay_kararno_liste", "kurul_sayistay_sayfa_liste", "kurul_sayistay_yil_liste") else "GET"), h.kimlik
        assert h.kova != "cumhurbaskanligi", h.kimlik
        assert h.kimlik.endswith("_robots") == (urlsplit(h.url).path == "/robots.txt"), h.kimlik
    yollar = {h.kimlik: urlsplit(h.url) for h in hedefler}
    assert yollar["bedesten_mevzuat_turleri"].path == "/mevzuat/mevzuatTypes"
    assert yollar["bedesten_mevzuat_gerekce"].path == "/mevzuat/getGerekceContent"
    assert yollar["yargitay_daireler"].path == "/api/daireler/all"
    assert yollar["kaysis_ana"].hostname == "kms.kaysis.gov.tr"
    assert yollar["seddk_ana"].hostname == "www.seddk.gov.tr"
    assert all(h.method in ("GET", "POST") for h in hedefler)


def test_hedef_kovalari_manifestlerle_uyumlu():
    manifest_kovasi = {}
    for yol in KAYNAKLAR.glob("*.yaml"):
        if yol.name == "kapali.yaml":
            continue
        m = yaml.safe_load(yol.read_text(encoding="utf-8"))
        manifest_kovasi[m["kimlik"]] = m["kova"]
    # `kvkk` probe hedefi DEĞİLDİR: probe aracı yerel makineden/ortamdan doğrudan istek atar; kvkk.gov.tr'ye yalnız TLS köprüsü (gateway/kaplar/tls-koprusu) üzerinden gidilir.
    # Tur 13, 17 ve 18'in kurumlarına ve resmî veri kaynaklarına da yalnız Cloudflare'den gidilir.
    yalniz_cloudflare = {"kvkk", "reklam", "rekabet", "spk", "arabuluculuk", "bilirkisilik", "cigm", "csgb", "higm", "hsk", "rtuk", "tbb", "uyusmazlik", "yuksekogretim", "sanliurfavalilik", "mersinvalilik", "giresunvalilik", "tihek", "kgk", "bedk", "btk", "bursabelediye", "kayseribelediye", "gaziantepbelediye", "denizlibelediye", "ab_baskanligi", "cte_istatistik", "disisleri_arsiv", "cellar", "clout", "hcch", "tbmm", "untc", "hudoc", "izmir_acik_veri", "adana_bam", "ankara_bam", "ankara_bim", "ankara_meclis", "erzurum_bam", "sayistay", "tcmb", "bddk", "tufe"}
    assert set(manifest_kovasi) - yalniz_cloudflare == set(HOST_KAYNAK.values())

    for h in probe.hedefleri_yukle(HEDEFLER_YOLU):
        host = probe.host_al(h.url)
        if host in HOST_KAYNAK:
            assert h.kova == manifest_kovasi[HOST_KAYNAK[host]], h.kimlik
    kovalar = {h.kimlik: h.kova for h in probe.hedefleri_yukle(HEDEFLER_YOLU)}
    # KAYSIS, RG ve mevzuat.gov.tr aynı IP'yi birlikte kesti (ölçüm raporu, 4. tur): ortak kova, varsayılan atlanır
    assert kovalar["kaysis_ana"] == "cumhurbaskanligi"
    assert kovalar["seddk_ana"] == "seddk"


def test_hedeflerde_cerez_origin_yok_ve_host_sabit():
    for h in probe.hedefleri_yukle(HEDEFLER_YOLU):
        adlar = {a.lower() for a in (h.basliklar or {})}
        assert not adlar & {"cookie", "origin", "authorization", "host", "user-agent"}, h.kimlik
        assert h.url.startswith("https://")
        assert "{{" not in h.url.split("/")[2], h.kimlik  # yer tutucu host'a girmez
        if h.method == "GET":
            assert h.govde is None


def test_varsayilan_kosuda_yalniz_cumhurbaskanligi_disindakiler_calisir():
    saat = SahteSaat()
    cagrilar: list[str] = []

    def olc_fn(h):
        cagrilar.append(h.kimlik)
        return yanit_yok_olc(h)

    hedefler = probe.hedefleri_yukle(HEDEFLER_YOLU)
    kosu = probe.kos(hedefler, saat=saat, uyku=saat.uyku, olc_fn=olc_fn)
    atlanacak = {h.kimlik for h in hedefler if h.kova == "cumhurbaskanligi"}
    assert atlanacak == {
        "rg_fihrist", "rg_kalem_htm", "rg_kalem_pdf", "mevzuat_gov_ara", "mevzuat_gov_metin", "mevzuat_gov_metin_yonetmelik", "kaysis_ana",
        "politika_mevzuat_gov_robots", "politika_mevzuat_gov_gizlilik", "politika_mevzuat_gov_gizlilik_www",
        "politika_resmi_gazete_robots", "politika_resmi_gazete_gizlilik", "politika_resmi_gazete_gizlilik_www",
    }  # fmt: skip
    assert not atlanacak & set(cagrilar)
    neden = {a["kimlik"]: a["neden"] for a in kosu.atlananlar}
    assert {k for k, v in neden.items() if v == "cumhurbaskanligi_varsayilan_atlanir"} == atlanacak
    # KAPALI kaynaklar (yargitay_*, seddk_*, kaysis_*) varsayılan kümeden çıkar (son inceleme 4/5 I-1); kaysis_ana zaten cumhurbaskanligi kovasındadır (önce o neden yazılır)
    assert {k for k, v in neden.items() if v == "kapali_kaynak_varsayilan_atlanir"} == {
        "yargitay_ara", "yargitay_karar", "yargitay_daireler", "yargitay_mahkeme_turleri", "seddk_ana",
    }  # fmt: skip
    assert not {k for k in cagrilar if k.startswith(("yargitay_", "seddk_", "kaysis_"))}
    assert {k for k, v in neden.items() if v == "yalniz_cloudflare_cikisi"} == {h.kimlik for h in hedefler if h.kimlik.startswith(("kurul_", "diyanet_"))}
    # yer tutuculu (kimlik gerektiren) belge uçları parametre verilmeden atılmaz
    parametreli = {"bedesten_ictihat_belge", "bedesten_mevzuat_madde", "bedesten_mevzuat_gerekce", "aym_detay"}
    assert {k for k, v in neden.items() if v.startswith("parametre_eksik:")} == parametreli
    assert not parametreli & set(cagrilar)
    assert {"bedesten_ictihat_ara", "aym_ara"} <= set(cagrilar)
    assert set(cagrilar) | set(neden) == {h.kimlik for h in hedefler}  # her hedef ya çalıştı ya nedenle atlandı


# --- politika hedefleri (Task 12) ----------------------------------------------------------------

POLITIKA_KAYNAKLARI = ("bedesten", "aym", "mevzuat_gov", "resmi_gazete")
# Manifest `izinli_hostlar` dışında, yalnız belge (gizlilik/KVKK) okumak için izin verilen hostlar. Adaptör trafiği oraya gitmez.
POLITIKA_BELGE_HOSTLARI = {"uyap.gov.tr", "anayasa.gov.tr"}


def _politika_hedefleri():
    return [h for h in probe.hedefleri_yukle(HEDEFLER_YOLU) if h.kimlik.startswith("politika_")]


def test_politika_hedefleri_tek_get_gizli_alan_yok_ve_kova_manifestle_ayni():
    manifestler = {}
    for kimlik in POLITIKA_KAYNAKLARI:
        manifestler[kimlik] = yaml.safe_load((KAYNAKLAR / f"{kimlik}.yaml").read_text(encoding="utf-8"))
    hedefler = _politika_hedefleri()
    assert hedefler, "politika_ hedefleri yok"
    for h in hedefler:
        yol = urlsplit(h.url)
        assert h.method == "GET", h.kimlik
        assert h.govde is None and not h.basliklar, h.kimlik
        assert not yol.query and not yol.fragment, h.kimlik  # sorgu dizgisi ve yer tutucu yok: sabit sayfa
        assert "{{" not in h.url, h.kimlik
        kaynak = HOST_KAYNAK[yol.hostname]
        assert kaynak in POLITIKA_KAYNAKLARI, h.kimlik
        assert h.kova == manifestler[kaynak]["kova"], h.kimlik
        assert h.kimlik.startswith(f"politika_{kaynak}_"), h.kimlik
        # Host ya kaynağın izinli_hostlar listesindedir ya da açıkça adlandırılmış belge hostudur.
        assert yol.hostname in manifestler[kaynak]["izinli_hostlar"] or yol.hostname in POLITIKA_BELGE_HOSTLARI, h.kimlik
        if h.kimlik.endswith("_robots"):
            assert yol.path == "/robots.txt", h.kimlik
        else:
            assert yol.path != "/robots.txt", h.kimlik


def test_politika_belge_hostlari_manifest_izinli_hostlarina_girmez():
    for kimlik in POLITIKA_KAYNAKLARI:
        izinli = yaml.safe_load((KAYNAKLAR / f"{kimlik}.yaml").read_text(encoding="utf-8"))["izinli_hostlar"]
        assert not set(izinli) & POLITIKA_BELGE_HOSTLARI, kimlik


def test_her_politika_kaynaginin_robots_ve_belge_hedefi_var():
    hedefler = _politika_hedefleri()
    for kimlik in POLITIKA_KAYNAKLARI:
        ilgili = [h for h in hedefler if h.kimlik.startswith(f"politika_{kimlik}_")]
        assert any(h.kimlik.endswith("_robots") for h in ilgili), f"{kimlik}: robots hedefi yok"
        assert any(not h.kimlik.endswith("_robots") for h in ilgili), f"{kimlik}: koşullar/gizlilik hedefi yok"
        # Adaptörün gerçekten istek attığı ana host için robots.txt hedefi bulunur.
        manifest = yaml.safe_load((KAYNAKLAR / f"{kimlik}.yaml").read_text(encoding="utf-8"))
        robots_hostlari = {urlsplit(h.url).hostname for h in ilgili if h.kimlik.endswith("_robots")}
        assert robots_hostlari <= set(manifest["izinli_hostlar"]), kimlik


def test_cumhurbaskanligi_politika_hedefleri_varsayilan_atlanir_ve_yedek_yalniz_ikincidir():
    kovasi = {h.kimlik: h.kova for h in _politika_hedefleri()}
    for kimlik in ("mevzuat_gov", "resmi_gazete"):
        assert kovasi[f"politika_{kimlik}_robots"] == "cumhurbaskanligi"
        assert kovasi[f"politika_{kimlik}_gizlilik"] == "cumhurbaskanligi"
        assert kovasi[f"politika_{kimlik}_gizlilik_www"] == "cumhurbaskanligi"
    # www'lu yedek adres birincilden farklı host'tur (aynı sayfa iki kez denenmez).
    adres = {h.kimlik: h.url for h in _politika_hedefleri()}
    for kimlik in ("mevzuat_gov", "resmi_gazete"):
        assert adres[f"politika_{kimlik}_gizlilik"] != adres[f"politika_{kimlik}_gizlilik_www"]


def yaz(tmp_path, metin: str) -> Path:
    yol = tmp_path / "hedefler.yaml"
    yol.write_text(metin, encoding="utf-8")
    return yol


TEMEL = "hedefler:\n  - {kimlik: a, kova: k, method: GET, url: 'https://ornek.test/a'}\n"


@pytest.mark.parametrize(
    "metin, parca",
    [
        (TEMEL + "  - {kimlik: a, kova: k, method: GET, url: 'https://ornek.test/b'}\n", "tekrar"),
        ("hedefler:\n  - {kimlik: b, kova: k, method: GET, url: 'http://ornek.test/b'}\n", "https"),
        ("hedefler:\n  - {kimlik: b, kova: k, method: PUT, url: 'https://ornek.test/b'}\n", "method"),
        ("hedefler:\n  - {kimlik: b, kova: k, method: GET, url: 'https://ornek.test/b', govde: {x: 1}}\n", "govde"),
        ("hedefler:\n  - {kimlik: b, kova: k, method: GET, url: 'https://ornek.test/b', basliklar: {Cookie: 'a=b'}}\n", "cookie"),
        ("hedefler:\n  - {kimlik: b, kova: k, method: GET, url: 'https://ornek.test/b', basliklar: {ORIGIN: 'https://x'}}\n", "origin"),
        ("hedefler:\n  - {kimlik: b, kova: k, method: GET, url: 'https://{{h}}.test/b'}\n", "host"),
        ("hedefler:\n  - {kimlik: b, kova: k, method: GET, url: 'https://ornek.test/b', fazla: 1}\n", "fazla"),
        ("hedefler:\n  - {kimlik: B, kova: k, method: GET, url: 'https://ornek.test/b'}\n", "kimlik"),
        ("baska: []\n", "hedefler"),
    ],
)
def test_hedefler_yukleyici_kotu_girdiyi_reddeder(tmp_path, metin, parca):
    with pytest.raises(probe.HedefHatasi, match=parca):
        probe.hedefleri_yukle(yaz(tmp_path, metin))


# --- CLI -----------------------------------------------------------------------------------------

EV_IP_BAYRAGI = "--ev-ip-onayliyorum"  # canlı koşunun TEK anahtarı: bayraksız her koşu kuru koşudur (son inceleme 4/5 I-1)

CLI_HEDEFLER = (
    "hedefler:\n"
    "  - {kimlik: acik, kova: bedesten, method: GET, url: 'https://ornek.test/acik'}\n"
    "  - {kimlik: kapali_kova, kova: cumhurbaskanligi, method: GET, url: 'https://ornek.test/kapali'}\n"
)


@respx.mock
def test_cli_cikti_yazar_atlananlari_kaydeder_ve_iletisimi_dosyaya_yazmaz(tmp_path, monkeypatch):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    yol = respx.get("https://ornek.test/acik").mock(return_value=httpx.Response(200, text="merhaba"))
    cikti = tmp_path / "alt" / "sunucu.json"
    saat = SahteSaat()
    kod = probe.main(
        ["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--cikti", str(cikti), "--iletisim", "gizli-kisi@ornek.test", EV_IP_BAYRAGI],
        saat=saat,
        uyku=saat.uyku,
    )
    assert kod == 0
    assert yol.call_count == 1
    assert yol.calls.last.request.headers["user-agent"] == "loop-hukuk-altyapi/" + probe.SURUM + " (+gizli-kisi@ornek.test)"

    metin = cikti.read_bytes().decode("utf-8")
    assert "gizli-kisi@ornek.test" not in metin  # UA ve iletişim çıktıya girmez
    assert "\r" not in metin and metin.endswith("}\n")
    veri = json.loads(metin)
    assert [s["kimlik"] for s in veri["sonuclar"]] == ["acik"]
    assert set(veri["sonuclar"][0]) == {
        "kimlik", "host", "url", "http_kodu", "sure_ms", "icerik_turu", "hata",
        "tls_dogrulama", "tls_hata_sinifi", "el_sikisma_asamasi",
        "beyan_charset", "olculen_charset", "captcha_isaretleri",
    }  # fmt: skip
    assert veri["atlananlar"] == [{"kimlik": "kapali_kova", "kova": "cumhurbaskanligi", "neden": "cumhurbaskanligi_varsayilan_atlanir"}]
    assert veri["kovalar"] == []  # --kova verilmedi → varsayılan seçim


def test_cli_iletisim_yoksa_istek_atmadan_cikar(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    cikti = tmp_path / "x.json"
    kod = probe.main(["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--cikti", str(cikti), EV_IP_BAYRAGI])
    assert kod == 2
    assert not cikti.exists()
    assert "iletisim" in capsys.readouterr().err.lower()


def test_cli_iletisim_ortam_degiskeninden_gelir(tmp_path, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", "ortam@ornek.test")
    assert probe.ua_uret(None) == "loop-hukuk-altyapi/" + probe.SURUM + " (+ortam@ornek.test)"
    assert re.fullmatch(r"loop-hukuk-altyapi/\d+\.\d+\.\d+ \(\+[^)]+\)", probe.ua_uret("a@b.test"))
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM")
    with pytest.raises(ValueError):
        probe.ua_uret(None)
    with pytest.raises(ValueError):
        probe.ua_uret("   ")


def test_cli_kuru_calisma_istek_atmaz_ve_plani_yazar(tmp_path, capsys):
    kod = probe.main(["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--kuru"])  # iletişim gerekmez: istek yok
    assert kod == 0
    cikis = capsys.readouterr().out
    assert "acik" in cikis and "cumhurbaskanligi_varsayilan_atlanir" in cikis


def test_cli_bilinmeyen_hedef_ve_kotu_parametre_kod_2(tmp_path, capsys):
    yol = str(yaz(tmp_path, CLI_HEDEFLER))
    assert probe.main(["--hedefler", yol, "--kuru", "--hedef", "yok_boyle"]) == 2
    assert probe.main(["--hedefler", yol, "--kuru", "--parametre", "kotu"]) == 2
    assert probe.main(["--hedefler", yol, "--kuru", "--kova", "yok_kova"]) == 2
    assert "yok_boyle" in capsys.readouterr().err


# --- ham yanıt örnekleri (--ornek-dizini) ----------------------------------------------------------


def _sabit_yanit(govde: bytes, **baslik):
    return httpx.MockTransport(lambda _istek: httpx.Response(200, content=govde, headers=baslik))


def test_ornek_dizini_verilmezse_hicbir_sey_yazilmaz(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    s = olc_et(hedef("rg_x"), transport=_sabit_yanit(b"gizli", **{"content-type": "text/html"}))
    assert s.http_kodu == 200
    assert list(tmp_path.iterdir()) == []


def test_ornek_dizini_ham_bayt_ve_yan_dosya_yazar(tmp_path):
    govde = "Resmî Gazete: şğıİçöüŞĞÇÖÜ".encode("cp1254")
    dizin = tmp_path / "ornekler"
    s = olc_et(hedef("rg_x"), transport=_sabit_yanit(govde, **{"content-type": "text/html; charset=Windows-1254"}), ornek_dizini=dizin)
    assert sorted(p.name for p in dizin.iterdir()) == ["rg_x.bin", "rg_x.json"]
    assert (dizin / "rg_x.bin").read_bytes() == govde  # ham bayt, dönüştürülmeden
    yan_metin = (dizin / "rg_x.json").read_bytes().decode("utf-8")
    assert "\r" not in yan_metin and yan_metin.endswith("}\n")
    assert json.loads(yan_metin) == {
        "kimlik": "rg_x",
        "http_kodu": 200,
        "icerik_turu": "text/html",
        "beyan_charset": "windows-1254",
        "olculen_charset": "windows-1254",
        "bayt": len(govde),
        "kesildi": False,
    }
    assert s.olculen_charset == "windows-1254"


def test_ornek_govdesi_512_kib_ile_sinirlanir_ve_kesildi_isaretlenir(tmp_path):
    govde = b"a" * (probe.GOVDE_SINIRI_BAYT + 5000)
    olc_et(hedef("buyuk"), transport=_sabit_yanit(govde), ornek_dizini=tmp_path)
    assert (tmp_path / "buyuk.bin").stat().st_size == probe.GOVDE_SINIRI_BAYT == 512 * 1024
    yan = json.loads((tmp_path / "buyuk.json").read_text(encoding="utf-8"))
    assert yan["bayt"] == probe.GOVDE_SINIRI_BAYT and yan["kesildi"] is True


def test_ornek_dizini_basarisiz_istekte_yazmaz(tmp_path):
    def isleyici(_istek):
        raise baglanti_hatasi(ConnectionResetError(104, "reset"))

    dizin = tmp_path / "ornekler"
    s = olc_et(hedef("rg_x"), transport=httpx.MockTransport(isleyici), ornek_dizini=dizin)
    assert s.http_kodu is None and s.el_sikisma_asamasi == "tls"
    assert not dizin.exists()


def test_ornek_dosya_adi_yalniz_gecerli_kimlikten_gelir(tmp_path):
    dizin = tmp_path / "ornekler"
    with pytest.raises(ValueError, match="kimliği"):
        olc_et(hedef("../kacak"), transport=_sabit_yanit(b"x"), ornek_dizini=dizin)
    assert list(tmp_path.rglob("*.bin")) == []


@respx.mock
def test_cli_ornek_dizini_yazar_ama_govdeyi_ne_yazdirir_ne_ciktiya_koyar(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    respx.get("https://ornek.test/acik").mock(return_value=httpx.Response(200, text="GIZLI-GOVDE-ŞĞ", headers={"content-type": "text/plain; charset=utf-8"}))
    cikti = tmp_path / "sunucu.json"
    ornekler = tmp_path / ".ornekler"
    saat = SahteSaat()
    kod = probe.main(
        ["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--cikti", str(cikti), "--iletisim", "a@ornek.test", "--ornek-dizini", str(ornekler), EV_IP_BAYRAGI],
        saat=saat,
        uyku=saat.uyku,
    )
    assert kod == 0
    assert (ornekler / "acik.bin").read_bytes() == "GIZLI-GOVDE-ŞĞ".encode("utf-8")
    assert json.loads((ornekler / "acik.json").read_text(encoding="utf-8"))["beyan_charset"] == "utf-8"
    kayitlar = capsys.readouterr()
    assert "GIZLI-GOVDE" not in kayitlar.out + kayitlar.err  # gövde asla yazdırılmaz
    assert "PII" in kayitlar.err  # kişisel veri uyarısı
    assert "GIZLI-GOVDE" not in cikti.read_text(encoding="utf-8")  # çıktı JSON'unda gövde yok


@respx.mock
def test_cli_bayraksiz_ornek_dizini_olusmaz(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    respx.get("https://ornek.test/acik").mock(return_value=httpx.Response(200, text="govde"))
    saat = SahteSaat()
    kod = probe.main(
        ["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--cikti", str(tmp_path / "s.json"), "--iletisim", "a@ornek.test", EV_IP_BAYRAGI],
        saat=saat,
        uyku=saat.uyku,
    )
    assert kod == 0
    assert sorted(p.name for p in tmp_path.iterdir()) == ["hedefler.yaml", "s.json"]


# --- --hedef ve --kova etkileşimi ------------------------------------------------------------------


@respx.mock
def test_cli_hedef_cumhurbaskanligi_kovasi_olmadan_atlanir_ve_stderre_bildirilir(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    cikti = tmp_path / "s.json"
    saat = SahteSaat()
    kod = probe.main(["--hedef", "rg_fihrist", "--cikti", str(cikti), "--iletisim", "a@ornek.test", EV_IP_BAYRAGI], saat=saat, uyku=saat.uyku)  # gerçek hedefler.yaml
    assert kod == 0
    assert len(respx.calls) == 0  # hiçbir istek denenmedi
    veri = json.loads(cikti.read_text(encoding="utf-8"))
    assert veri["sonuclar"] == []
    assert veri["atlananlar"] == [{"kimlik": "rg_fihrist", "kova": "cumhurbaskanligi", "neden": "cumhurbaskanligi_varsayilan_atlanir"}]
    hata = capsys.readouterr().err
    assert "atlandı: rg_fihrist" in hata and "--kova cumhurbaskanligi" in hata


def test_cli_kuru_hedef_cumhurbaskanligi_kovasi_olmadan_atlanacak_listesinde(capsys):
    assert probe.main(["--kuru", "--hedef", "rg_fihrist"]) == 0
    cikis = capsys.readouterr().out
    assert "atlanacak: rg_fihrist" in cikis and "--kova cumhurbaskanligi" in cikis
    assert "planlanan:" not in cikis


def test_cli_kova_ile_celisen_hedef_acik_hata(tmp_path, capsys):
    assert probe.main(["--kuru", "--kova", "bedesten", "--hedef", "rg_fihrist"]) == 2
    hata = capsys.readouterr().err
    assert "rg_fihrist" in hata and "cumhurbaskanligi" in hata and "bedesten" in hata and "çelişiyor" in hata

    cikti = tmp_path / "s.json"  # kuru olmadan da: hata, çıktı dosyası yok, istek yok
    assert probe.main(["--kova", "bedesten", "--hedef", "rg_fihrist", "--cikti", str(cikti), "--iletisim", "a@ornek.test", EV_IP_BAYRAGI]) == 2
    assert not cikti.exists()


def test_kos_kova_ile_celisen_hedef_hata_verir():
    hedefler = [
        hedef("a1", "bedesten", url="https://bedesten.adalet.gov.tr/1"),
        hedef("rg", "cumhurbaskanligi", url="https://www.resmigazete.gov.tr/1"),
    ]
    with pytest.raises(probe.KosuHatasi, match="rg"):
        probe.kos(hedefler, kovalar=["bedesten"], hedef_kimlikleri=["rg"], olc_fn=yanit_yok_olc)
    # çelişki yoksa serbest: hedef seçilen kovadadır
    saat = SahteSaat()
    kosu = probe.kos(hedefler, kovalar=["bedesten"], hedef_kimlikleri=["a1"], saat=saat, uyku=saat.uyku, olc_fn=yanit_yok_olc)
    assert [s.kimlik for s in kosu.sonuclar] == ["a1"]


# --- varsayılan KURU koşu ve kapalı kaynaklar (son inceleme 4/5 I-1; 5/5 M-4) ----------------------------


@respx.mock
def test_cli_bayraksiz_calisma_kurudur_istek_atmaz_ve_cikti_yazmaz(tmp_path, monkeypatch, capsys):
    """İletişim adresi ortamda TANIMLI olsa bile (runbook öyle ister) bayraksız koşu ağa çıkmaz: iletişim denetimi koruma sayılamaz."""
    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", "ortam@ornek.test")
    yol = respx.get("https://ornek.test/acik").mock(return_value=httpx.Response(200, text="merhaba"))
    cikti = tmp_path / "s.json"
    kod = probe.main(["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--cikti", str(cikti), "--iletisim", "a@ornek.test"])
    assert kod == 0
    assert yol.call_count == 0 and len(respx.calls) == 0
    assert not cikti.exists()
    kayit = capsys.readouterr()
    assert "planlanan: acik" in kayit.out  # plan yazılır
    assert "KURU KOŞU" in kayit.err and EV_IP_BAYRAGI in kayit.err  # nasıl canlı yapılacağı söylenir


@respx.mock
def test_cli_kuru_bayragi_onay_bayragiyla_birlikte_de_istek_atmaz(tmp_path, capsys):
    yol = respx.get("https://ornek.test/acik").mock(return_value=httpx.Response(200, text="merhaba"))
    kod = probe.main(["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--kuru", EV_IP_BAYRAGI, "--iletisim", "a@ornek.test"])
    assert kod == 0 and yol.call_count == 0


@respx.mock
def test_cli_canli_kosu_yalniz_acik_bayrakla_ve_buyuk_uyariyla(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    yol = respx.get("https://ornek.test/acik").mock(return_value=httpx.Response(200, text="merhaba"))
    saat = SahteSaat()
    kod = probe.main(
        ["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), "--cikti", str(tmp_path / "s.json"), "--iletisim", "a@ornek.test", EV_IP_BAYRAGI],
        saat=saat,
        uyku=saat.uyku,
    )
    assert kod == 0 and yol.call_count == 1
    hata = capsys.readouterr().err
    assert "CANLI KOŞU" in hata and "ev IP" in hata and "ölçüm Worker" in hata
    assert hata.index("CANLI KOŞU") < hata.index("acik: http=200")  # uyarı ilk istekten ÖNCE


@respx.mock
def test_cli_onay_bayragi_iletisimsiz_yine_istek_atmaz(tmp_path, monkeypatch):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    yol = respx.get("https://ornek.test/acik").mock(return_value=httpx.Response(200, text="x"))
    assert probe.main(["--hedefler", str(yaz(tmp_path, CLI_HEDEFLER)), EV_IP_BAYRAGI]) == 2
    assert yol.call_count == 0


@respx.mock
def test_kos_onaysiz_gercek_istek_atmaz():
    """Kütüphane yolu da korunur: `olc_fn` verilmeyen (gerçek ağ) koşu açık onay ister."""
    yol = respx.get(URL).mock(return_value=httpx.Response(200, text="ok"))
    with pytest.raises(probe.KosuHatasi, match="ev IP"):
        probe.kos([hedef()], ua=UA)
    assert yol.call_count == 0
    saat = SahteSaat()
    assert probe.kos([hedef()], ua=UA, ev_ip_onayi=True, saat=saat, uyku=saat.uyku).sonuclar[0].http_kodu == 200
    # sahte `olc_fn` ağa gitmez: onay gerekmez
    assert probe.kos([hedef()], olc_fn=yanit_yok_olc, saat=saat, uyku=saat.uyku).sonuclar[0].http_kodu == 200


def test_kapali_kaynak_hedefleri_yalniz_kova_ve_hedef_birlikte_verilince_calisir():
    hedefler = [
        hedef("yargitay_ara", "yargitay", url="https://karararama-services.yargitay.gov.tr/api/kararlar"),
        hedef("yargitay_daireler", "yargitay", url="https://karararama-services.yargitay.gov.tr/api/daireler/all"),
        hedef("bedesten_x", "bedesten", url="https://bedesten.adalet.gov.tr/x"),
    ]

    def calisan(**secim) -> list[str]:
        calisacak, _ = probe.plan(hedefler, **secim)
        return [h.kimlik for h in calisacak]

    assert calisan() == ["bedesten_x"]
    assert calisan(kovalar=["yargitay"]) == []  # tek başına kova yetmez
    assert calisan(hedef_kimlikleri=["yargitay_ara"]) == []  # tek başına hedef de yetmez (cumhurbaskanligi kuralıyla aynı)
    assert calisan(kovalar=["yargitay"], hedef_kimlikleri=["yargitay_ara"]) == ["yargitay_ara"]
    _, atlanan = probe.plan(hedefler, kovalar=["yargitay"])
    assert {a["neden"] for a in atlanan} == {"kapali_kaynak_varsayilan_atlanir"}


def test_yalniz_worker_hedefleri_bu_makineden_hicbir_secimle_calismaz():
    """Kurul sitelerine (Tur 7 KD), Diyanet takvimine (Tur 11) ve yeni kaynak adaylarına (Tur 13) yalnız Cloudflare çıkışından gidilir: açık `--kova` + `--hedef` seçimi de yerel isteği açmaz."""
    hedefler = probe.hedefleri_yukle(HEDEFLER_YOLU)
    yalniz_worker = [h for h in hedefler if h.kimlik.startswith(("kurul_", "diyanet_"))]
    assert {"kurul_reklam", "kurul_rtuk_robots", "kurul_rtuk_liste", "kurul_ibb_liste", "diyanet_yil"} <= {h.kimlik for h in yalniz_worker}
    for h in yalniz_worker:
        for secim in ({}, {"kovalar": [h.kova]}, {"hedef_kimlikleri": [h.kimlik]}, {"kovalar": [h.kova], "hedef_kimlikleri": [h.kimlik]}):
            calisacak, atlanan = probe.plan(hedefler, **secim)
            assert h.kimlik not in {c.kimlik for c in calisacak}, secim
            assert {"kimlik": h.kimlik, "kova": h.kova, "neden": "yalniz_cloudflare_cikisi"} in atlanan, secim


def test_kapali_kaynak_oneki_kayitlarla_tutarli():
    """Kapalı kümeyi sabitleyen önekler, `sources/` kayıtlarıyla (kapalı manifest ya da `kapali.yaml`) birebir örtüşür: kimse unutulmaz, kimse fazladan kapatılmaz."""
    kapali = {k["kimlik"] for k in yaml.safe_load((KAYNAKLAR / "kapali.yaml").read_text(encoding="utf-8"))["kapali"]}
    for yol in KAYNAKLAR.glob("*.yaml"):
        if yol.name == "kapali.yaml":
            continue
        m = yaml.safe_load(yol.read_text(encoding="utf-8"))
        if m["durum"] == "kapali":
            kapali.add(m["kimlik"])
    ilgili = {k for k in kapali if k in {"yargitay", "seddk", "kaysis"}}
    assert ilgili == {"yargitay", "seddk", "kaysis"}  # üçü de kayıtlı kapalı kaynak
    assert {o.rstrip("_") for o in probe.KAPALI_KAYNAK_ONEKLERI} == ilgili
    for h in probe.hedefleri_yukle(HEDEFLER_YOLU):
        ilk = h.kimlik.split("_")[0]
        assert probe.kapali_kaynak_mi(h) == (ilk in ilgili), h.kimlik

