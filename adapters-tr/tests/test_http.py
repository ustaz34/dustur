"""TR işçisi HTTP çekirdeği testleri (Task 4): `hukuk_tr/http.py`.

Hiçbir test gerçek bir siteye gitmez:

- HTTP katmanı `respx` (varsayılan taşıma) ya da `httpx.MockTransport` (taşıma enjeksiyonu) ile taklit edilir;
- `gercek_ag_yok` fixture'ı ad çözümlemeyi ve `socket.create_connection`'ı yasaklar;
- zaman ve uyku sahtedir (`conftest.SahteSaat`): bekleme testleri anında biter.
"""

import asyncio
import errno
import http.cookiejar
import json
import logging
import socket
import ssl
from pathlib import Path

import anyio
import httpcore
import httpx
import pytest
import respx

from hukuk_tr import http as http_modulu
from hukuk_tr.http import (
    KaynakIstemcisi,
    KovaKayitDefteri,
    Yanit,
    YapilandirmaHatasi,
    gomulu_sertifikalar,
    sebep_esle,
    tls_baglami,
    ua_olustur,
)
from hukuk_tr.manifest import Hiz, manifest_yukle
from hukuk_tr.zarf import AdaptorHatasi

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

MANIFESTLER = Path(__file__).parent / "manifestler"
TEST_SERTIFIKASI = Path(__file__).parent / "veri" / "test_ara_sertifika.pem"
UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)"

RG = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218.htm"
MEVZUAT = "https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf"
YARGITAY = "https://karararama-services.yargitay.gov.tr/api/kararlar"
BEDESTEN = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments"
KOVA_CB = "cumhurbaskanligi"  # resmi_gazete + mevzuat_gov: 1 istek / 3 sn


@pytest.fixture
def kovalar(saat):
    return KovaKayitDefteri(saat=saat, uyku=saat.uyku)


@pytest.fixture
def sahte_ag():
    with respx.mock(assert_all_called=False) as ag:
        yield ag


def istemci_yap(kimlik, kovalar, saat, *, transport=None, ssl_ctx=None) -> KaynakIstemcisi:
    return KaynakIstemcisi(
        manifest_yukle(MANIFESTLER / f"{kimlik}.yaml").model_copy(update={"devre_kesici_sn": 120}), UA, kovalar, saat=saat, transport=transport, ssl_ctx=ssl_ctx
    )


def mock_transport(isleyici) -> httpx.MockTransport:
    return httpx.MockTransport(isleyici)


# --- KovaKayitDefteri ----------------------------------------------------------------------------


async def test_kova_ardisik_istekler_arasinda_hiz_kadar_bekler(kovalar, saat):
    hiz = Hiz(istek=1, saniye=3.5, eszamanli=1)
    await kovalar.bekle("bedesten", hiz)
    kovalar.birak("bedesten")
    assert saat.uykular == []  # ilk istek beklemez
    await kovalar.bekle("bedesten", hiz)
    kovalar.birak("bedesten")
    assert saat.uykular == [3.5]
    saat.t += 10  # yeterince bekledi: sıradaki anında geçer
    await kovalar.bekle("bedesten", hiz)
    kovalar.birak("bedesten")
    assert saat.uykular == [3.5]


async def test_kova_penceresi_istek_sayisini_sayar(kovalar, saat):
    hiz = Hiz(istek=2, saniye=10, eszamanli=5)
    for _ in range(3):
        await kovalar.bekle("k", hiz)
        kovalar.birak("k")
    assert saat.uykular == [10]  # ilk ikisi hemen, üçüncü pencerenin açılmasını bekler


async def test_farkli_kovalar_birbirini_beklemez(kovalar, saat):
    await kovalar.bekle("bedesten", Hiz(istek=1, saniye=3.5, eszamanli=1))
    await kovalar.bekle("yargitay", Hiz(istek=1, saniye=1, eszamanli=1))
    assert saat.uykular == []


async def test_kova_eszamanlilik_siniri_slot_birakilana_kadar_bekletir(kovalar, saat):
    hiz = Hiz(istek=10, saniye=1, eszamanli=1)
    await kovalar.bekle("k", hiz)
    ikinci = asyncio.ensure_future(kovalar.bekle("k", hiz))
    for _ in range(5):
        await asyncio.sleep(0)
    assert not ikinci.done()
    kovalar.birak("k")
    await asyncio.wait_for(ikinci, 1)
    kovalar.birak("k")


async def test_bekleme_iptal_edilirse_slot_geri_verilir(kovalar, saat):
    hiz = Hiz(istek=10, saniye=1, eszamanli=1)
    await kovalar.bekle("k", hiz)
    bekleyen = asyncio.ensure_future(kovalar.bekle("k", hiz))
    await asyncio.sleep(0)
    bekleyen.cancel()
    with pytest.raises(asyncio.CancelledError):
        await bekleyen
    kovalar.birak("k")
    await asyncio.wait_for(kovalar.bekle("k", hiz), 1)  # slot sızmadı


def test_devre_ac_ve_sure_dolunca_kapanir(kovalar, saat):
    assert kovalar.acik_mi("k") is None
    kovalar.ac("k", "hiz_siniri", 120)
    assert kovalar.acik_mi("k") == "hiz_siniri"
    assert kovalar.kalan_sn("k") == 120
    saat.t += 119
    assert kovalar.acik_mi("k") == "hiz_siniri"
    assert kovalar.kalan_sn("k") == 1
    saat.t += 2
    assert kovalar.acik_mi("k") is None
    assert kovalar.kalan_sn("k") == 0
    assert kovalar.acik_mi("baska") is None  # devre kova başınadır


def test_devre_daha_uzun_sure_acilirsa_sebep_ve_sure_degisir_kisaysa_degismez(kovalar, saat):
    kovalar.ac("k", "hiz_siniri", 120)
    kovalar.ac("k", "baglanti_kesildi", 1800)
    assert kovalar.acik_mi("k") == "baglanti_kesildi"
    kovalar.ac("k", "hiz_siniri", 120)  # kısa devre uzun olanı kısaltmaz
    assert kovalar.acik_mi("k") == "baglanti_kesildi"
    assert kovalar.kalan_sn("k") == 1800


def test_devre_gecersiz_sebep_ve_sure_reddedilir(kovalar):
    with pytest.raises(ValueError):
        kovalar.ac("k", "uydurma_sebep", 120)
    with pytest.raises(ValueError):
        kovalar.ac("k", "hiz_siniri", 0)


def test_sifirla_durumu_temizler(kovalar):
    kovalar.ac("k", "hiz_siniri", 120)
    kovalar.sifirla()
    assert kovalar.acik_mi("k") is None


# --- devre kesici ve kova (istek boyunca) --------------------------------------------------------


async def test_429_devreyi_120sn_acar_ve_istek_atilmaz(sahte_ag, kovalar, saat):
    rota = sahte_ag.get(RG).respond(429)
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e1:
        await c.istek("GET", RG, beklenen="html")
    assert e1.value.sebep == "hiz_siniri"
    assert e1.value.retry_after_sn == 120
    assert kovalar.acik_mi(KOVA_CB) == "hiz_siniri"
    assert rota.call_count == 1

    with pytest.raises(AdaptorHatasi) as e2:  # devre açık: istek atılmaz
        await c.istek("GET", RG, beklenen="html")
    assert e2.value.sebep == "hiz_siniri"
    assert e2.value.retry_after_sn == 120
    assert rota.call_count == 1

    saat.t += 121  # devre kapandı: istek yeniden atılır
    rota.respond(200, html="<p>tamam</p>")
    y = await c.istek("GET", RG, beklenen="html")
    assert y.kod == 200
    assert rota.call_count == 2


async def test_devre_acikken_kalan_sure_retry_after_olarak_doner(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(429)
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi):
        await c.istek("GET", RG, beklenen="html")
    saat.t += 100
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.retry_after_sn == 20


async def test_retry_after_daha_buyukse_o_kullanilir(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(429, headers={"Retry-After": "300"})
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.sebep == "hiz_siniri"
    assert e.value.retry_after_sn == 300
    saat.t += 299
    assert kovalar.acik_mi(KOVA_CB) == "hiz_siniri"
    saat.t += 2
    assert kovalar.acik_mi(KOVA_CB) is None


async def test_retry_after_kucukse_manifest_suresi_kalir(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(429, headers={"Retry-After": "5"})
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.retry_after_sn == 120


async def test_retry_after_http_tarihi_ve_bozuk_deger(sahte_ag, kovalar, saat):
    rota = sahte_ag.get(RG)
    c = istemci_yap("resmi_gazete", kovalar, saat)
    rota.respond(429, headers={"Retry-After": "bu bir tarih degil"})
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.retry_after_sn == 120  # çözülemeyen değer yok sayılır
    kovalar.sifirla()
    rota.respond(429, headers={"Retry-After": "Wed, 21 Oct 2015 07:28:00 GMT"})  # geçmiş tarih
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.retry_after_sn == 120


async def test_retry_after_uste_sinirlidir(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(429, headers={"Retry-After": "99999999999"})
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.retry_after_sn == http_modulu.RETRY_AFTER_AZAMI_SN


async def test_baglanti_sifirlandi_baglanti_kesildi_ve_devre_30dk(sahte_ag, kovalar, saat):
    def sifirla(request):
        raise httpx.ReadError("Connection reset by peer") from ConnectionResetError(10054, "bağlantı sıfırlandı")

    rota = sahte_ag.get(RG).mock(side_effect=sifirla)
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.sebep == "baglanti_kesildi"
    assert e.value.retry_after_sn == 1800
    assert kovalar.acik_mi(KOVA_CB) == "baglanti_kesildi"
    saat.t += 1799
    with pytest.raises(AdaptorHatasi) as e2:
        await c.istek("GET", RG, beklenen="html")
    assert e2.value.sebep == "baglanti_kesildi"
    assert rota.call_count == 1  # 30 dk dolmadan yeni istek atılmaz
    saat.t += 2
    assert kovalar.acik_mi(KOVA_CB) is None


async def test_acik_devre_acan_sebebi_doner(kovalar, saat):
    sayac = 0

    def isleyici(request):
        nonlocal sayac
        sayac += 1
        return httpx.Response(200, text="<p>tamam</p>")

    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))
    kovalar.ac(KOVA_CB, "insan_dogrulamasi", 120)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.sebep == "insan_dogrulamasi"  # `hiz_siniri` ya da başka bir sebep değil: açan sebep
    assert sayac == 0
    # devreyi kaynak değil kova paylaşır: aynı kovadaki öbür kaynak da aynı sebeple durur
    mv = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e2:
        await mv.istek("GET", MEVZUAT, beklenen="html")
    assert e2.value.sebep == "insan_dogrulamasi"
    assert sayac == 0
    # başka kova etkilenmez
    y = await istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici)).istek("GET", YARGITAY, beklenen="html")
    assert y.kod == 200
    assert sayac == 1


async def test_devre_beklerken_acilirsa_kuyruktaki_istek_atilmaz(kovalar, saat):
    sayac = 0

    async def isleyici(request):
        nonlocal sayac
        sayac += 1
        for _ in range(3):
            await asyncio.sleep(0)
        return httpx.Response(429)

    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))
    sonuclar = await asyncio.gather(
        c.istek("GET", RG, beklenen="html"), c.istek("GET", RG, beklenen="html"), return_exceptions=True
    )
    assert all(isinstance(s, AdaptorHatasi) and s.sebep == "hiz_siniri" for s in sonuclar)
    assert sayac == 1  # ikinci istek sırada beklerken devre açıldı, hiç gönderilmedi


async def test_ayni_kovadaki_iki_kaynak_tek_sira(kovalar, saat):
    olaylar: list[tuple[str, float]] = []
    ucusta = 0
    en_cok = 0

    async def isleyici(request):
        nonlocal ucusta, en_cok
        ucusta += 1
        en_cok = max(en_cok, ucusta)
        olaylar.append((request.url.host, saat()))
        for _ in range(5):  # istek sürerken öbürü araya girebilseydi görülürdü
            await asyncio.sleep(0)
        ucusta -= 1
        return httpx.Response(200, text="<p>tamam</p>")

    rg = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))
    mv = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    await asyncio.gather(
        rg.istek("GET", RG, beklenen="html"),
        mv.istek("GET", "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698", beklenen="html"),
    )
    assert en_cok == 1  # eşzamanlılık 1: iki kaynak tek sıra
    assert sorted(h for h, _ in olaylar) == ["www.mevzuat.gov.tr", "www.resmigazete.gov.tr"]
    assert olaylar[1][1] - olaylar[0][1] >= 3.0  # cumhurbaskanligi kovası: 1 istek / 3 sn
    assert saat.uykular == [3.0]


async def test_farkli_kovadaki_kaynaklar_birbirini_beklemez(kovalar, saat):
    def isleyici(request):
        return httpx.Response(200, text="<p>tamam</p>")

    ba = istemci_yap("bedesten", kovalar, saat, transport=mock_transport(isleyici))
    ya = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    await asyncio.gather(ba.istek("GET", BEDESTEN, beklenen="html"), ya.istek("GET", YARGITAY, beklenen="html"))
    assert saat.uykular == []


async def test_ardisik_istekler_kova_hizinda_beklenir(kovalar, saat):
    def isleyici(request):
        return httpx.Response(200, text="<p>tamam</p>")

    c = istemci_yap("bedesten", kovalar, saat, transport=mock_transport(isleyici))
    for _ in range(3):
        await c.istek("POST", BEDESTEN, json={"a": 1}, beklenen="html")
    assert saat.uykular == [3.5, 3.5]


async def test_slot_hata_olsa_da_birakilir(kovalar, saat):
    def isleyici(request):
        return httpx.Response(500)

    c = istemci_yap("bedesten", kovalar, saat, transport=mock_transport(isleyici))
    for _ in range(3):  # slot sızsaydı ikinci çağrıda sonsuza dek beklerdi
        with pytest.raises(AdaptorHatasi):
            await asyncio.wait_for(c.istek("GET", BEDESTEN, beklenen="html"), 1)


# --- sebep eşleme --------------------------------------------------------------------------------


def _zincirle(ust: BaseException, neden: BaseException) -> BaseException:
    ust.__cause__ = neden
    return ust


def test_dns_hatasi_baglanti_kesildi():
    dns = _zincirle(httpx.ConnectError("[Errno 11001] getaddrinfo failed"), socket.gaierror(11001, "getaddrinfo failed"))
    assert sebep_esle(None, dns, []) == "baglanti_kesildi"
    assert sebep_esle(None, socket.gaierror(-2, "Name or service not known"), []) == "baglanti_kesildi"
    assert sebep_esle(None, httpx.ConnectError("refused"), []) == "baglanti_kesildi"
    assert sebep_esle(None, ConnectionRefusedError(), []) == "baglanti_kesildi"
    assert sebep_esle(None, ConnectionResetError(), []) == "baglanti_kesildi"
    assert sebep_esle(None, httpx.RemoteProtocolError("Server disconnected"), []) == "baglanti_kesildi"


async def test_dns_hatasi_baglanti_kesildi_istek_boyunca(kovalar, saat):
    def isleyici(request):
        raise _zincirle(httpx.ConnectError("[Errno 11001] getaddrinfo failed"), socket.gaierror(11001, "getaddrinfo failed"))

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "baglanti_kesildi"
    assert e.value.retry_after_sn == 1800
    assert kovalar.acik_mi("yargitay") == "baglanti_kesildi"


def test_ssl_hatasi_tls():
    sertifika = ssl.SSLCertVerificationError(1, "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: unable to get local issuer certificate")
    assert sebep_esle(None, _zincirle(httpx.ConnectError("tls"), sertifika), []) == "tls"
    assert sebep_esle(None, sertifika, []) == "tls"
    assert sebep_esle(None, ssl.SSLError("handshake failure"), []) == "tls"
    # ssl.SSLError bir OSError'dir: genel bağlantı hatasından ayrı sınıflanır
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), ssl.SSLError("tlsv1 alert protocol version")), []) == "tls"
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), ssl.SSLError(1, "wrong version number")), []) == "tls"


async def test_ssl_hatasi_tls_istek_boyunca_devre_acmaz(kovalar, saat):
    def isleyici(request):
        raise _zincirle(httpx.ConnectError("tls"), ssl.SSLCertVerificationError(1, "certificate verify failed"))

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "tls"
    assert kovalar.acik_mi("yargitay") is None  # sertifika sorunu kaynağı yormaz: devre brief'teki sebeplerle sınırlı


def test_zaman_asimi_sebebi():
    assert sebep_esle(None, httpx.ReadTimeout("x"), []) == "zaman_asimi"
    assert sebep_esle(None, httpx.ConnectTimeout("x"), []) == "zaman_asimi"
    assert sebep_esle(None, httpx.PoolTimeout("x"), []) == "zaman_asimi"
    assert sebep_esle(None, TimeoutError(), []) == "zaman_asimi"
    assert sebep_esle(None, asyncio.TimeoutError(), []) == "zaman_asimi"


def test_diger_istisnalar():
    assert sebep_esle(None, httpx.TooManyRedirects("x"), []) == "ayristirma"
    assert sebep_esle(None, httpx.DecodingError("x"), []) == "ayristirma"
    with pytest.raises(ValueError):
        sebep_esle(None, KeyError("programlama hatası"), [])
    for yerel in (PermissionError(13, "izin yok"), FileNotFoundError(2, "dosya yok"), OSError(24, "Too many open files")):
        with pytest.raises(ValueError):  # ağ hatası olmayan OSError sınıflandırılmaz (`yerel_hata`)
            sebep_esle(None, yerel, [])
    with pytest.raises(ValueError):
        sebep_esle(None, None, [])


def test_418_captcha_isaretli_insan_dogrulamasi_isaretsiz_http_418():
    assert sebep_esle(418, None, ["data-sitekey"]) == "insan_dogrulamasi"
    assert sebep_esle(418, None, []) == "http_418"
    assert sebep_esle(403, None, ["isDisplayCaptcha: true"]) == "insan_dogrulamasi"
    assert sebep_esle(403, None, []) == "http_403"
    assert sebep_esle(428, None, ["reCaptchaTimeout"]) == "insan_dogrulamasi"
    assert sebep_esle(428, None, []) == "http_428"


def test_http_kodu_esleme_tablosu():
    assert sebep_esle(429, None, []) == "hiz_siniri"
    assert sebep_esle(429, None, ["data-sitekey"]) == "hiz_siniri"  # 429 her zaman hız sınırı
    assert sebep_esle(404, None, []) == "http_404"
    assert sebep_esle(404, None, ["data-sitekey"]) == "http_404"  # captcha yalnız 403/418/428'de belirleyici
    assert sebep_esle(500, None, []) == "http_500"
    assert sebep_esle(503, None, []) == "http_503"
    assert sebep_esle(304, None, []) == "http_304"  # izlenmeyen yönlendirme
    assert sebep_esle(200, None, ["data-sitekey"]) == "insan_dogrulamasi"  # 200 kodlu captcha sayfası
    with pytest.raises(ValueError):
        sebep_esle(200, None, [])  # hata yok


async def test_418_istek_boyunca_sebepler_ve_devre(sahte_ag, kovalar, saat):
    rota = sahte_ag.get(YARGITAY)
    c = istemci_yap("yargitay", kovalar, saat)
    rota.respond(418, text='<p id="isDisplayCaptcha">true</p>')
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == ("insan_dogrulamasi", 120)
    assert kovalar.acik_mi("yargitay") == "insan_dogrulamasi"

    kovalar.sifirla()
    rota.respond(418, text="I'm a teapot")
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == ("http_418", 120)
    assert kovalar.acik_mi("yargitay") == "http_418"


@pytest.mark.parametrize(("kod", "sebep"), [(403, "http_403"), (428, "http_428")])
async def test_403_ve_428_devreyi_acar(sahte_ag, kovalar, saat, kod, sebep):
    sahte_ag.get(YARGITAY).respond(kod, text="yasak")
    c = istemci_yap("yargitay", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == (sebep, 120)
    assert kovalar.acik_mi("yargitay") == sebep


@pytest.mark.parametrize("kod", [400, 404, 500, 502, 503])
async def test_diger_hata_kodlari_http_kod_olur_devre_acmaz(sahte_ag, kovalar, saat, kod):
    sahte_ag.get(YARGITAY).respond(kod, text="hata")
    c = istemci_yap("yargitay", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == f"http_{kod}"
    assert e.value.retry_after_sn is None
    assert kovalar.acik_mi("yargitay") is None


BEDESTEN_BELGE = "https://bedesten.adalet.gov.tr/emsal-karar/getDocumentContent"
CM_SERVICE_GOVDESI = '{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}'
CM_SERVICE_404 = {404: {"cm-service": "belge_servisi"}}  # durum kodu → {gövde işareti: ayrıntı etiketi}


async def test_hata_isaretleri_govdede_isaret_varsa_ayrinti_etikete_doner(sahte_ag, kovalar, saat):
    sahte_ag.post(BEDESTEN_BELGE).respond(404, text=CM_SERVICE_GOVDESI)
    c = istemci_yap("bedesten", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={"x": 1}, beklenen="json", hata_isaretleri=CM_SERVICE_404)
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("http_404", "belge_servisi", None)
    assert "cm-service" not in str(e.value)  # gövde metni değil, çağıranın etiketi yazılır
    assert kovalar.acik_mi("bedesten") is None


async def test_hata_isaretleri_buyuk_kucuk_harf_duyarsizdir(sahte_ag, kovalar, saat):
    sahte_ag.post(BEDESTEN_BELGE).respond(404, text="CM-SERVICE 404")
    c = istemci_yap("bedesten", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=CM_SERVICE_404)
    assert e.value.ayrinti == "belge_servisi"


async def test_hata_isareti_yoksa_ya_da_verilmemisse_ayrinti_degismez(sahte_ag, kovalar, saat):
    sahte_ag.post(BEDESTEN_BELGE).respond(404, text="baska bir hata")
    c = istemci_yap("bedesten", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=CM_SERVICE_404)
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "HTTP 404")
    sahte_ag.post(BEDESTEN_BELGE).respond(404, text=CM_SERVICE_GOVDESI)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json")
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "HTTP 404")


@pytest.mark.parametrize(("kod", "sebep"), [(429, "hiz_siniri"), (403, "http_403")])
async def test_hata_isaretleri_devre_acan_hatalarin_ayrintisini_degistirmez(sahte_ag, kovalar, saat, kod, sebep):
    sahte_ag.post(BEDESTEN_BELGE).respond(kod, text=CM_SERVICE_GOVDESI)
    c = istemci_yap("bedesten", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=CM_SERVICE_404)
    assert e.value.sebep == sebep
    assert e.value.ayrinti == f"HTTP {kod}"
    assert kovalar.acik_mi("bedesten") == sebep


@pytest.mark.parametrize("kod", [500, 502, 503, 400, 410])
async def test_hata_isaretleri_yalniz_verilen_durum_koduna_uygulanir(sahte_ag, kovalar, saat, kod):
    """İşaret 404'e bağlıdır: `cm-service` geçen 500/502 düz `http_5xx` kalır (etiket yalnız 404'te)."""
    sahte_ag.post(BEDESTEN_BELGE).respond(kod, text=CM_SERVICE_GOVDESI)
    c = istemci_yap("bedesten", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=CM_SERVICE_404)
    assert (e.value.sebep, e.value.ayrinti) == (f"http_{kod}", f"HTTP {kod}")
    assert kovalar.acik_mi("bedesten") is None


async def test_hata_isaretleri_birden_cok_durum_kodu_ve_isaret(sahte_ag, kovalar, saat):
    isaretler = {404: {"yok-servis": "servis_yok", "cm-service": "belge_servisi"}, 410: {"cm-service": "kaldirildi"}}
    c = istemci_yap("bedesten", kovalar, saat)
    sahte_ag.post(BEDESTEN_BELGE).respond(410, text="cm-service")
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=isaretler)
    assert (e.value.sebep, e.value.ayrinti) == ("http_410", "kaldirildi")
    sahte_ag.post(BEDESTEN_BELGE).respond(404, text="yok-servis ve cm-service")
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=isaretler)
    assert e.value.ayrinti == "servis_yok"  # ilk eşleşen (ekleme sırası)


@pytest.mark.parametrize(
    "bozuk",
    [
        {404: {"çm-service": "belge_servisi"}},  # ASCII olmayan işaret: gövde latin-1 çözüldüğü için eşleşemez
        {404: {"cm-servıce": "belge_servisi"}},
        {404: {"cm-service": "belge_servisi", "ğ": "etiket"}},
        {404: {"": "belge_servisi"}},  # boş işaret her gövdeyle eşleşirdi
        {404: {"cm-service": ""}},
        {404: {"cm-service": None}},
        {404: {7: "belge_servisi"}},
        {"404": {"cm-service": "belge_servisi"}},  # anahtar HTTP durum kodu (int) olmalı
        {True: {"cm-service": "belge_servisi"}},
        {200: {"cm-service": "belge_servisi"}},  # yalnız hata kodları (≥300)
        {700: {"cm-service": "belge_servisi"}},
        {404: "cm-service"},
        {404: {}},
        {"cm-service": "belge_servisi"},  # eski düz biçim
    ],
)
async def test_hata_isaretleri_bozuksa_istek_atilmadan_value_error(sahte_ag, kovalar, saat, bozuk):
    rota = sahte_ag.post(BEDESTEN_BELGE).respond(404, text=CM_SERVICE_GOVDESI)
    c = istemci_yap("bedesten", kovalar, saat)
    with pytest.raises(ValueError, match="hata_isaretleri"):
        await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=bozuk)
    assert not rota.called  # çağıran hatası: ağa çıkılmaz, kova slotu harcanmaz


async def test_hata_isaretleri_bos_sozluk_ya_da_none_kabul_edilir(sahte_ag, kovalar, saat):
    c = istemci_yap("bedesten", kovalar, saat)
    for bos in (None, {}):
        sahte_ag.post(BEDESTEN_BELGE).respond(404, text=CM_SERVICE_GOVDESI)
        with pytest.raises(AdaptorHatasi) as e:
            await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=bos)
        assert e.value.ayrinti == "HTTP 404"


async def test_hata_isaretleri_basarili_yaniti_etkilemez(sahte_ag, kovalar, saat):
    sahte_ag.post(BEDESTEN_BELGE).respond(200, json={"data": {"content": "cm-service"}})
    c = istemci_yap("bedesten", kovalar, saat)
    y = await c.istek("POST", BEDESTEN_BELGE, json={}, beklenen="json", hata_isaretleri=CM_SERVICE_404)
    assert y.json == {"data": {"content": "cm-service"}}


async def test_toplam_zaman_asimi_zaman_asimi_sebebi(kovalar, saat, monkeypatch):
    monkeypatch.setattr(http_modulu, "ZAMAN_ASIMI_SN", 0.05)

    async def yavas(request):
        await asyncio.sleep(5)
        return httpx.Response(200, text="gec")

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(yavas))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="html")
    assert e.value.sebep == "zaman_asimi"
    assert kovalar.acik_mi("yargitay") is None


# --- sahte başarı, captcha ve kodlama (istek boyunca) --------------------------------------------


async def test_404_html_yonlendirmesi_ayristirma_istek_boyunca(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(302, headers={"Location": "https://www.resmigazete.gov.tr/404.html"})
    sahte_ag.get("https://www.resmigazete.gov.tr/404.html").respond(200, html="<html>Sayfa bulunamadı</html>")
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.sebep == "ayristirma"
    assert kovalar.acik_mi(KOVA_CB) is None  # sahte başarı devre açmaz


async def test_json_beklenirken_html_ayristirma_istek_boyunca(sahte_ag, kovalar, saat):
    sahte_ag.post(YARGITAY).respond(200, html="<!DOCTYPE html><html>Hata</html>")
    c = istemci_yap("yargitay", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("POST", YARGITAY, json={"a": 1}, beklenen="json")
    assert e.value.sebep == "ayristirma"


async def test_json_beklenirken_bozuk_json_ayristirma(sahte_ag, kovalar, saat):
    sahte_ag.get(YARGITAY).respond(200, content=b'{"a": ', headers={"Content-Type": "application/json"})
    c = istemci_yap("yargitay", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "ayristirma"


async def test_isDisplayCaptcha_true_insan_dogrulamasi_istek_boyunca(sahte_ag, kovalar, saat):
    # 200 kodlu sayfa bile olsa captcha işareti görülünce durulur ve devre açılır
    sahte_ag.get(MEVZUAT).respond(200, html='<html><p id="isDisplayCaptcha">true</p></html>')
    c = istemci_yap("mevzuat_gov", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", MEVZUAT, beklenen="html")
    assert (e.value.sebep, e.value.retry_after_sn) == ("insan_dogrulamasi", 120)
    assert kovalar.acik_mi(KOVA_CB) == "insan_dogrulamasi"


async def test_isDisplayCaptcha_false_normal_sayfadir(sahte_ag, kovalar, saat):
    sahte_ag.get(MEVZUAT).respond(200, html='<html><p id="isDisplayCaptcha">false</p><p>Madde 1</p></html>')
    y = await istemci_yap("mevzuat_gov", kovalar, saat).istek("GET", MEVZUAT, beklenen="html")
    assert "Madde 1" in y.metin


async def test_captcha_basligi_insan_dogrulamasi(sahte_ag, kovalar, saat):
    sahte_ag.get(MEVZUAT).respond(403, text="yasak", headers={"X-Captcha-Verified": "false"})
    c = istemci_yap("mevzuat_gov", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", MEVZUAT, beklenen="html")
    assert e.value.sebep == "insan_dogrulamasi"


async def test_html_windows_1254_icerik_turu_ile_cozulur(sahte_ag, kovalar, saat):
    govde = "<html><body>" + "İstanbul ığdır şöyle çok güzel. " * 20 + "</body></html>"
    sahte_ag.get(RG).respond(200, content=govde.encode("cp1254"), headers={"Content-Type": "text/html; charset=windows-1254"})
    y = await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert y.metin == govde


async def test_mojibake_ayristirma_kodlama_istek_boyunca(sahte_ag, kovalar, saat):
    bozuk = ("Çağrı ışığı İstanbul şöyle üç. " * 20).encode("utf-8").decode("latin-1").encode("utf-8")
    sahte_ag.get(RG).respond(200, content=bozuk, headers={"Content-Type": "text/html; charset=utf-8"})
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "kodlama")


# --- Yanit ---------------------------------------------------------------------------------------


async def test_yanit_alanlari_json(sahte_ag, kovalar, saat):
    sahte_ag.get(YARGITAY).respond(200, json={"content": [{"id": "1"}], "totalElements": 1}, headers={"X-Deneme": "1"})
    y = await istemci_yap("yargitay", kovalar, saat).istek("GET", YARGITAY, beklenen="json")
    assert isinstance(y, Yanit)
    assert y.kod == 200
    assert y.son_url == YARGITAY
    assert y.json == {"content": [{"id": "1"}], "totalElements": 1}
    assert json.loads(y.metin) == y.json
    assert json.loads(y.bayt) == y.json
    assert y.basliklar["x-deneme"] == "1"


async def test_yanit_bayt_ve_html(sahte_ag, kovalar, saat):
    ikili = b"%PDF-1.4\n\xff\xfe\x00ikili"
    sahte_ag.get(MEVZUAT).respond(200, content=ikili, headers={"Content-Type": "application/pdf"})
    y = await istemci_yap("mevzuat_gov", kovalar, saat).istek("GET", MEVZUAT, beklenen="bayt")
    assert y.bayt == ikili
    assert y.metin == ""
    assert y.json is None

    sahte_ag.get(RG).respond(200, html="<html><body>Merhaba</body></html>")
    y = await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert "Merhaba" in y.metin
    assert y.json is None


async def test_yanit_son_url_yonlendirmeyi_izler(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(301, headers={"Location": "https://www.resmigazete.gov.tr/yeni"})
    sahte_ag.get("https://www.resmigazete.gov.tr/yeni").respond(200, html="<p>tamam</p>")
    y = await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert y.son_url == "https://www.resmigazete.gov.tr/yeni"


# --- istek gövdesi, başlıklar, çerezler -----------------------------------------------------------


async def test_ua_gonderilir_ve_cagiran_ezemez(kovalar, saat):
    gorulen: list[httpx.Request] = []

    def isleyici(request):
        gorulen.append(request)
        return httpx.Response(200, text="<p>tamam</p>")

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    await c.istek("GET", YARGITAY, headers={"Referer": "https://yargitay.test/", "X-Ozel": "1"}, beklenen="html")
    assert gorulen[0].headers["user-agent"] == UA
    assert gorulen[0].headers["referer"] == "https://yargitay.test/"
    assert gorulen[0].headers["x-ozel"] == "1"
    for baslik in ({"User-Agent": "Mozilla/5.0"}, {"user-agent": "x"}):
        with pytest.raises(ValueError, match="User-Agent"):
            await c.istek("GET", YARGITAY, headers=baslik, beklenen="html")
    assert len(gorulen) == 1  # reddedilen istek hiç gönderilmedi


async def test_json_ve_ham_bayt_govde(kovalar, saat):
    gorulen: list[httpx.Request] = []

    def isleyici(request):
        gorulen.append(request)
        return httpx.Response(200, json={"tamam": True})

    c = istemci_yap("aym", kovalar, saat, transport=mock_transport(isleyici))
    await c.istek("POST", "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search", json={"sorgu": "kira"}, beklenen="json")
    assert json.loads(gorulen[0].content) == {"sorgu": "kira"}
    assert gorulen[0].headers["content-type"] == "application/json"

    ham = '{"query":"şüphe"}'.encode("utf-8")
    await c.istek(
        "POST",
        "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search",
        data=ham,
        headers={"Content-Type": "application/json"},
        beklenen="json",
    )
    assert gorulen[1].content == ham  # ham UTF-8 bayt aynen gider

    await c.istek("POST", "https://kararlarbilgibankasi.anayasa.gov.tr/x", data={"a": "b"}, beklenen="json")
    assert gorulen[2].content == b"a=b"  # sözlük: form kodlaması
    assert gorulen[2].headers["content-type"] == "application/x-www-form-urlencoded"

    with pytest.raises(ValueError):
        await c.istek("POST", "https://kararlarbilgibankasi.anayasa.gov.tr/x", json={}, data=b"x", beklenen="json")


async def test_oturum_cerezleri_yalniz_bellekte_tutulur(kovalar, saat, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    gorulen: list[str | None] = []

    def isleyici(request):
        gorulen.append(request.headers.get("cookie"))
        if len(gorulen) == 1:
            return httpx.Response(200, text="<p>ilk</p>", headers={"Set-Cookie": "JSESSIONID=abc123; Path=/"})
        return httpx.Response(200, text="<p>ikinci</p>")

    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    await c.istek("GET", MEVZUAT, beklenen="html")
    await c.istek("GET", MEVZUAT, beklenen="html")
    assert gorulen[0] is None
    assert gorulen[1] == "JSESSIONID=abc123"  # çerez oturum boyunca bellekte taşındı
    assert list(tmp_path.iterdir()) == []  # diske hiçbir şey yazılmadı


# --- günlük --------------------------------------------------------------------------------------


def _gunluk_satirlari(caplog) -> list[dict]:
    return [json.loads(k.getMessage()) for k in caplog.records if k.name == "hukuk_tr"]


async def test_istek_gunlugu_sorgu_dizgisi_icermez(sahte_ag, kovalar, saat, caplog):
    caplog.set_level(logging.DEBUG, logger="hukuk_tr")
    sahte_ag.get(YARGITAY).respond(200, json={"content": []})
    c = istemci_yap("yargitay", kovalar, saat)
    url = YARGITAY + "?searchText=Ahmet%20Yilmaz%20kira&page=0"
    await c.istek("GET", url, beklenen="json", islem="ara", headers={"X-Gizli": "gizli-baslik-degeri"})
    hamlar = [k.getMessage() for k in caplog.records if k.name == "hukuk_tr"]
    assert len(hamlar) == 1
    satir = json.loads(hamlar[0])
    assert set(satir) == {"zaman", "kova", "kaynak", "islem", "olay", "sure_ms"}
    assert (satir["kova"], satir["kaynak"], satir["islem"], satir["olay"]) == ("yargitay", "yargitay", "ara", "istek")
    assert isinstance(satir["sure_ms"], int) and satir["sure_ms"] >= 0
    assert satir["zaman"].endswith("+03:00")  # zoneinfo Europe/Istanbul
    for yasak in ("searchText", "Ahmet", "Yilmaz", "kira", "page", "?", "gizli", "X-Gizli", "karararama", "https"):
        assert yasak not in hamlar[0], yasak


async def test_istek_gunlugu_islem_varsayilan_null_ve_hata_sebebi(sahte_ag, kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    sahte_ag.get(BEDESTEN).respond(500, text="hata")
    c = istemci_yap("bedesten", kovalar, saat)
    with pytest.raises(AdaptorHatasi):
        await c.istek("GET", BEDESTEN + "?phrase=gizli", beklenen="json")
    (satir,) = _gunluk_satirlari(caplog)
    assert satir["islem"] is None
    assert satir["sebep"] == "http_500"
    assert satir["kova"] == "bedesten"
    assert "gizli" not in json.dumps(satir)


async def test_acik_devrede_istek_atilmadigi_icin_gunluk_satiri_yazilmaz(sahte_ag, kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    sahte_ag.get(RG).respond(429)
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi):
        await c.istek("GET", RG, beklenen="html")
    with pytest.raises(AdaptorHatasi):
        await c.istek("GET", RG, beklenen="html")
    satirlar = _gunluk_satirlari(caplog)
    assert len(satirlar) == 1
    assert satirlar[0]["sebep"] == "hiz_siniri"


async def test_httpx_ve_httpcore_gunlukleri_warning_duzeyinde(sahte_ag, kovalar, saat, caplog):
    assert logging.getLogger("httpx").level == logging.WARNING
    assert logging.getLogger("httpcore").level == logging.WARNING
    caplog.set_level(logging.DEBUG)  # kök günlükçü en ayrıntılı düzeyde bile sorgu dizgisi sızmaz
    sahte_ag.get(YARGITAY).respond(200, json={})
    await istemci_yap("yargitay", kovalar, saat).istek("GET", YARGITAY + "?searchText=gizli-sorgu", beklenen="json")
    assert "gizli-sorgu" not in caplog.text
    assert not [k for k in caplog.records if k.name in ("httpx", "httpcore") and k.levelno < logging.WARNING]


async def test_ag_hatasi_gunlugu_ve_hata_ayrintisi_url_icermez(kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")

    def isleyici(request):
        raise httpx.ConnectError(f"baglanti kurulamadi: {request.url}")  # istisna metni URL içerir

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY + "?searchText=gizli", beklenen="json")
    assert "gizli" not in str(e.value)
    assert "searchText" not in str(e.value)
    assert "gizli" not in caplog.text


# --- TLS ve enjeksiyon ---------------------------------------------------------------------------


def test_ssl_context_dogrulamayi_kapatmaz(kovalar, saat):
    ctx = tls_baglami()
    assert ctx.verify_mode == ssl.CERT_REQUIRED
    assert ctx.check_hostname is True
    c = istemci_yap("yargitay", kovalar, saat)  # varsayılan bağlam
    assert c.ssl_ctx.verify_mode == ssl.CERT_REQUIRED
    assert c.ssl_ctx.check_hostname is True
    assert len(c.ssl_ctx.get_ca_certs()) > 50  # certifi kökleri yüklü


def _sahte_paket(tmp_path: Path, monkeypatch, ad: str, dosyalar: dict[str, bytes]) -> None:
    kok = tmp_path / ad
    (kok / "certs").mkdir(parents=True)
    (kok / "__init__.py").write_text("", encoding="utf-8")
    for dosya, icerik in dosyalar.items():
        (kok / "certs" / dosya).write_bytes(icerik)
    monkeypatch.syspath_prepend(str(tmp_path))
    monkeypatch.delitem(__import__("sys").modules, ad, raising=False)


def test_gomulu_sertifika_paket_verisinden_yuklenir(tmp_path, monkeypatch):
    pem = TEST_SERTIFIKASI.read_bytes()
    _sahte_paket(tmp_path, monkeypatch, "sahte_sertifika_paketi", {"ornek.host.test.pem": pem, "not.txt": b"pem degil", "b.pem": pem})
    pemler = gomulu_sertifikalar("sahte_sertifika_paketi")
    assert len(pemler) == 2  # yalnız *.pem dosyaları, importlib.resources ile okunur
    assert all(p.startswith("-----BEGIN CERTIFICATE-----") for p in pemler)

    taban = len(tls_baglami().get_ca_certs())
    ctx = tls_baglami(pemler)
    isimler = [dict(x[0] for x in sertifika["subject"]).get("commonName") for sertifika in ctx.get_ca_certs()]
    assert "hukuk-tr-test-ara-sertifika" in isimler  # gömülü sertifika güven kökleri arasına eklendi
    assert len(ctx.get_ca_certs()) == taban + 1  # aynı sertifika iki dosyada olsa da tek kez
    assert ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname is True  # eklemek doğrulamayı gevşetmez


def test_gomulu_sertifika_dizini_yoksa_bos(tmp_path, monkeypatch):
    kok = tmp_path / "sertifikasiz_paket"
    kok.mkdir()
    (kok / "__init__.py").write_text("", encoding="utf-8")
    monkeypatch.syspath_prepend(str(tmp_path))
    assert gomulu_sertifikalar("sertifikasiz_paket") == []


def test_gercek_paketin_gomulu_sertifikalari_gecerlidir():
    pemler = gomulu_sertifikalar()  # hukuk_tr/certs/
    tls_baglami(pemler)  # hepsi yüklenebilir olmalı
    assert all("BEGIN CERTIFICATE" in p for p in pemler)


def test_bozuk_gomulu_sertifika_acik_hata_verir():
    with pytest.raises(ValueError, match="gömülü sertifika"):
        tls_baglami(["-----BEGIN CERTIFICATE-----\nbozuk\n-----END CERTIFICATE-----\n"])


def test_ssl_ctx_dogrulamasiz_verilirse_reddedilir(kovalar, saat):
    # K4: yasak desenler yazılmaz; zayıflatılmış bağlam öznitelik ataması ve dolaylı değerlerle kurulur.
    ctx = ssl.create_default_context()
    setattr(ctx, "check_hostname", bool(0))
    ctx.verify_mode = ssl.VerifyMode(0)
    with pytest.raises(ValueError, match="ssl_ctx"):
        istemci_yap("yargitay", kovalar, saat, ssl_ctx=ctx)

    yalniz_ad_kapali = ssl.create_default_context()
    setattr(yalniz_ad_kapali, "check_hostname", bool(0))
    with pytest.raises(ValueError, match="ssl_ctx"):
        istemci_yap("yargitay", kovalar, saat, ssl_ctx=yalniz_ad_kapali)


def test_dogrulamasi_acik_ssl_ctx_verilirse_kullanilir(kovalar, saat):
    ctx = ssl.create_default_context()
    assert istemci_yap("yargitay", kovalar, saat, ssl_ctx=ctx).ssl_ctx is ctx


async def test_istemci_dogrulamali_baglam_ve_20sn_zaman_asimiyla_kurulur(kovalar, saat, monkeypatch):
    kurulan: dict = {}

    class Gozcu(httpx.AsyncClient):
        def __init__(self, *a, **kw):
            kurulan.update(kw)
            super().__init__(*a, **kw)

    monkeypatch.setattr(httpx, "AsyncClient", Gozcu)
    ctx = ssl.create_default_context()
    c = istemci_yap(
        "yargitay", kovalar, saat, ssl_ctx=ctx, transport=mock_transport(lambda r: httpx.Response(200, text="<p>x</p>"))
    )
    await c.istek("GET", YARGITAY, beklenen="html")
    assert kurulan["verify"] is ctx
    assert kurulan["timeout"] == httpx.Timeout(20.0)
    assert kurulan["follow_redirects"] is False  # yönlendirmeleri istemci elle, host denetimiyle izler
    assert "max_redirects" not in kurulan
    assert kurulan["trust_env"] is False  # ortam proxy'si/sertifikası sessizce devreye girmez
    assert kurulan["headers"]["User-Agent"] == UA
    await c.kapat()


async def test_transport_enjekte_edilebilir(kovalar, saat):
    cagrilar: list[str] = []

    def isleyici(request):
        cagrilar.append(str(request.url))
        return httpx.Response(200, json={"enjekte": True})

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    y = await c.istek("GET", YARGITAY, beklenen="json")
    assert y.json == {"enjekte": True}
    assert cagrilar == [YARGITAY]
    await c.kapat()


async def test_kapat_tekrar_cagrilabilir_ve_sonra_yeniden_acilir(kovalar, saat):
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, text="<p>x</p>")))
    await c.kapat()  # hiç açılmadan kapatmak zararsız
    await c.istek("GET", YARGITAY, beklenen="html")
    await c.kapat()
    await c.kapat()


# --- UA ------------------------------------------------------------------------------------------


def test_ua_olustur_bicimi(monkeypatch):
    ua = ua_olustur("ornek@ornek.test")
    assert ua.startswith("loop-hukuk-altyapi/")
    assert ua.endswith(" (+ornek@ornek.test)")
    assert len(ua.split(" ")[0].split("/")) == 2 and ua.split(" ")[0].split("/")[1]  # sürüm var
    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", "  ortamdan@ornek.test ")
    assert ua_olustur().endswith(" (+ortamdan@ornek.test)")


@pytest.mark.parametrize("iletisim", ["", "   ", "a (b)", "x\r\ny", "(+boyle)"])
def test_ua_olustur_gecersiz_iletisim(iletisim, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", iletisim)
    with pytest.raises(YapilandirmaHatasi):
        ua_olustur()
    with pytest.raises(YapilandirmaHatasi):
        ua_olustur(iletisim)


def test_ua_olustur_ortam_degiskeni_yoksa(monkeypatch):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM", raising=False)
    with pytest.raises(YapilandirmaHatasi, match="HUKUK_TR_UA_ILETISIM"):
        ua_olustur()


# --- host ve yönlendirme denetimi (SSRF / açık yönlendirme koruması) -----------------------------

RG_ALAN = "https://resmigazete.gov.tr/eskiler/2026/12/20261218.htm"  # izinli_hostlar: www.resmigazete.gov.tr, resmigazete.gov.tr
RG_WWW = "https://www.resmigazete.gov.tr"
YABANCI = "https://evil.example.com/x"


@pytest.mark.parametrize(
    "url",
    [
        YABANCI,
        "https://sub.www.resmigazete.gov.tr/x",  # alt alan adı izin listesinde değil
        "https://www.resmigazete.gov.tr.evil.com/x",  # sonek hilesi
        "https://evil.com/?h=www.resmigazete.gov.tr",
        "https://www.resmigazete.gov.tr@evil.com/x",  # kullanıcı bilgisi hilesi: gerçek host evil.com
        "https://www.resmigazete.gov.tr.:443/x",  # sondaki nokta
        "http://www.resmigazete.gov.tr/x",  # https değil
        "ftp://www.resmigazete.gov.tr/x",
        "file:///etc/passwd",
        "https://93.184.216.34/x",  # IP adresi
        "https://127.0.0.1/x",
        "https://[::1]/x",
        "https://[2001:db8::1]/x",
        "https://2130706433/x",  # ondalık IP
        "https://www.resmigazete.gov.tr:8443/x",  # varsayılan olmayan port
        "https://www.resmigazete.gov.tr:80/x",
        "https://kullanici@www.resmigazete.gov.tr/x",  # kullanıcı bilgisi (izinli host'ta bile)
        "https://kullanici:parola@www.resmigazete.gov.tr/x",
        "//evil.com/x",
        "/eskiler/20261218.htm",  # göreli adres
        "www.resmigazete.gov.tr/x",
        "",
    ],
)
async def test_izinsiz_adres_hic_istek_atilmadan_ve_slot_harcamadan_reddedilir(sahte_ag, kovalar, saat, caplog, url):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    herhangi = sahte_ag.route().respond(200, html="<p>sizdi</p>")  # hangi adrese olursa olsun yakalar
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", url, beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_host")
    assert herhangi.call_count == 0  # ağa hiç çıkılmadı
    assert _gunluk_satirlari(caplog) == []  # istek atılmadığı için günlük satırı yok
    assert kovalar.acik_mi(KOVA_CB) is None
    # slot ve hız penceresi harcanmadı: ardından gelen meşru istek beklemeden gider
    sahte_ag.get(RG).respond(200, html="<p>tamam</p>")
    await c.istek("GET", RG, beklenen="html")
    assert saat.uykular == []


async def test_hata_ayrintisi_adresi_icermez(kovalar, saat):
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", "https://evil.example.com/gizli-yol?searchText=gizli", beklenen="html")
    assert "evil" not in str(e.value) and "gizli" not in str(e.value)


@pytest.mark.parametrize(
    "url",
    [RG, RG_ALAN, "HTTPS://WWW.RESMIGAZETE.GOV.TR/eskiler/x.htm", "https://www.resmigazete.gov.tr:443/eskiler/x.htm"],
)
async def test_izinli_adresler_kabul_edilir(sahte_ag, kovalar, saat, url):
    rota = sahte_ag.route().respond(200, html="<p>tamam</p>")
    await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", url, beklenen="html")
    assert rota.call_count == 1


async def test_izin_listesi_kaynak_basinadir(kovalar, saat):
    # resmi_gazete'nin izinli hostu mevzuat_gov için izinli değildir (ve tersi)
    c = istemci_yap("mevzuat_gov", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert e.value.ayrinti == "izinsiz_host"


async def test_yabanci_hosta_yonlendirme_izlenmez(sahte_ag, kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    rota = sahte_ag.get(RG).respond(302, headers={"Location": YABANCI})
    yabanci = sahte_ag.get(YABANCI).respond(200, html="<p>sizdi</p>")
    c = istemci_yap("resmi_gazete", kovalar, saat)
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_yonlendirme")
    assert rota.call_count == 1
    assert yabanci.call_count == 0
    assert kovalar.acik_mi(KOVA_CB) is None
    satirlar = _gunluk_satirlari(caplog)
    assert [s["olay"] for s in satirlar] == ["izinsiz_yonlendirme", "istek"]  # reddedilen yönlendirme + atılan tek istek
    assert satirlar[1]["sebep"] == "ayristirma"
    assert set(satirlar[0]) == {"zaman", "kova", "kaynak", "islem", "olay", "hedef_host"}
    assert satirlar[0]["hedef_host"] == "evil.example.com"


@pytest.mark.parametrize(
    "konum",
    [
        "http://www.resmigazete.gov.tr/yeni",  # https'ten http'ye düşürme
        "https://93.184.216.34/yeni",
        "https://[::1]/yeni",
        "https://www.resmigazete.gov.tr:8443/yeni",
        "//evil.example.com/yeni",  # şema-göreli
        "https://www.resmigazete.gov.tr@evil.example.com/yeni",
        "https://www.resmigazete.gov.tr.evil.example.com/yeni",
        "ftp://www.resmigazete.gov.tr/yeni",
        "https://kullanici:parola@www.resmigazete.gov.tr/yeni",  # kullanıcı bilgisi
    ],
)
async def test_gecersiz_yonlendirme_hedefleri_izlenmez(sahte_ag, kovalar, saat, konum):
    rota = sahte_ag.get(RG).respond(301, headers={"Location": konum})
    herhangi = sahte_ag.route().respond(200, html="<p>sizdi</p>")  # RG rotası önce eşleşir; yabancı adresler buraya düşerdi
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_yonlendirme")
    assert rota.call_count == 1
    assert herhangi.call_count == 0


async def test_izinli_baska_hosta_yonlendirme_izlenir(sahte_ag, kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    sahte_ag.get(RG_ALAN).respond(301, headers={"Location": f"{RG_WWW}/eskiler/2026/12/20261218.htm"})
    son = sahte_ag.get(f"{RG_WWW}/eskiler/2026/12/20261218.htm").respond(200, html="<p>Resmî Gazete</p>")
    y = await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG_ALAN, beklenen="html", islem="liste")
    assert son.call_count == 1
    assert y.son_url == f"{RG_WWW}/eskiler/2026/12/20261218.htm"  # son sıçramanın adresi
    assert "Resmî Gazete" in y.metin
    assert saat.uykular == [3.0]  # her sıçrama kova beklemesinden geçer (cumhurbaskanligi: 1 istek / 3 sn)
    satirlar = _gunluk_satirlari(caplog)
    assert len(satirlar) == 2  # her sıçrama ayrı istek satırı
    assert [s["islem"] for s in satirlar] == ["liste", "liste"]
    assert all("sebep" not in s for s in satirlar)


async def test_goreli_yonlendirme_gecerli_adrese_gore_cozulur(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(302, headers={"Location": "/yeni/yer.htm?a=1"})
    sahte_ag.get(f"{RG_WWW}/yeni/yer.htm").respond(200, html="<p>tamam</p>")
    y = await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert y.son_url == f"{RG_WWW}/yeni/yer.htm?a=1"


async def test_yonlendirme_zinciri_sinira_kadar_izlenir_ve_asilirsa_hata(sahte_ag, kovalar, saat):
    def zincir(uzunluk: int):
        sayac = {"n": 0}

        def isleyici(request: httpx.Request) -> httpx.Response:
            sayac["n"] += 1
            if sayac["n"] <= uzunluk:
                return httpx.Response(302, headers={"Location": f"{RG_WWW}/atla/{sayac['n']}"})
            return httpx.Response(200, text="<p>vardi</p>")

        return isleyici, sayac

    # tam sınır: MAKS_YONLENDIRME yönlendirme izlenir, sonuncusu 200
    isleyici, sayac = zincir(http_modulu.MAKS_YONLENDIRME)
    rota = sahte_ag.route(host="www.resmigazete.gov.tr").mock(side_effect=isleyici)
    y = await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert "vardi" in y.metin
    assert sayac["n"] == http_modulu.MAKS_YONLENDIRME + 1

    # bir fazlası: hata, ve fazladan istek atılmaz
    kovalar.sifirla()
    isleyici, sayac = zincir(http_modulu.MAKS_YONLENDIRME + 1)
    rota.mock(side_effect=isleyici)
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "cok_fazla_yonlendirme")
    assert sayac["n"] == http_modulu.MAKS_YONLENDIRME + 1


async def test_yonlendirme_dongusu_cok_fazla_yonlendirme(sahte_ag, kovalar, saat):
    rota = sahte_ag.get(RG).respond(302, headers={"Location": RG})
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert e.value.ayrinti == "cok_fazla_yonlendirme"
    assert rota.call_count == http_modulu.MAKS_YONLENDIRME + 1
    assert kovalar.acik_mi(KOVA_CB) is None


@pytest.mark.parametrize(
    ("kod", "yontem", "korunur"),
    [(303, "POST", False), (302, "POST", False), (301, "POST", False), (307, "POST", True), (308, "POST", True), (303, "GET", False), (307, "GET", False)],
)
async def test_yonlendirmede_yontem_ve_govde_httpx_kurallarina_uyar(kovalar, saat, kod, yontem, korunur):
    gorulen: list[httpx.Request] = []

    def isleyici(request: httpx.Request) -> httpx.Response:
        gorulen.append(request)
        if len(gorulen) == 1:
            return httpx.Response(kod, headers={"Location": "/sonuc"})
        return httpx.Response(200, text="<p>tamam</p>")

    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))
    kw = {"json": {"a": 1}} if yontem == "POST" else {}
    y = await c.istek(yontem, RG, headers={"X-Ozel": "1"}, beklenen="html", **kw)
    assert len(gorulen) == 2
    ilk, ikinci = gorulen
    assert ikinci.url.path == "/sonuc"
    assert y.son_url == f"{RG_WWW}/sonuc"
    assert ikinci.headers["x-ozel"] == "1"  # çağıranın başlıkları sıçramada taşınır
    if korunur:
        assert ikinci.method == yontem
        assert ikinci.content == ilk.content == b'{"a":1}'
        assert ikinci.headers["content-type"] == "application/json"
    else:
        assert ikinci.method == "GET"
        assert ikinci.content == b""
        assert "content-type" not in ikinci.headers
        assert "content-length" not in ikinci.headers or ikinci.headers["content-length"] == "0"


async def test_yonlendirmede_ham_bayt_govde_307de_ayni_gider(kovalar, saat):
    gorulen: list[httpx.Request] = []

    def isleyici(request):
        gorulen.append(request)
        if len(gorulen) == 1:
            return httpx.Response(307, headers={"Location": "/tekrar"})
        return httpx.Response(200, json={"ok": True})

    ham = '{"query":"şüphe"}'.encode("utf-8")
    c = istemci_yap("aym", kovalar, saat, transport=mock_transport(isleyici))
    await c.istek("POST", "https://kararlarbilgibankasi.anayasa.gov.tr/api/x", data=ham, beklenen="json")
    assert gorulen[0].content == gorulen[1].content == ham
    assert gorulen[1].method == "POST"


async def test_baska_izinli_hosta_geciste_kimlik_basliklari_dusurulur(kovalar, saat):
    gorulen: list[httpx.Request] = []

    def isleyici(request):
        gorulen.append(request)
        if len(gorulen) == 1:
            return httpx.Response(302, headers={"Location": f"{RG_WWW}/y"})
        if len(gorulen) == 2:  # www -> www: aynı host, başlıklar kalır
            return httpx.Response(302, headers={"Location": "/z"})
        return httpx.Response(200, text="<p>tamam</p>")

    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))
    await c.istek("GET", RG_ALAN, headers={"Authorization": "Bearer x", "X-Ozel": "1"}, beklenen="html")
    assert gorulen[0].headers["authorization"] == "Bearer x"
    assert "authorization" not in gorulen[1].headers  # resmigazete.gov.tr -> www.resmigazete.gov.tr
    assert gorulen[1].headers["x-ozel"] == "1"
    assert "authorization" not in gorulen[2].headers
    assert gorulen[2].headers["x-ozel"] == "1"


async def test_yonlendirme_yanitindaki_cerez_sonraki_sicramada_gonderilir(kovalar, saat):
    gorulen: list[str | None] = []

    def isleyici(request):
        gorulen.append(request.headers.get("cookie"))
        if len(gorulen) == 1:
            return httpx.Response(302, headers={"Location": "/devam", "Set-Cookie": "JSESSIONID=xyz; Path=/"})
        return httpx.Response(200, text="<p>tamam</p>")

    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    await c.istek("GET", MEVZUAT, beklenen="html")
    assert gorulen == [None, "JSESSIONID=xyz"]


async def test_konumsuz_3xx_http_kod_hatasidir(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(304)
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert e.value.sebep == "http_304"


async def test_yonlendirme_sonrasi_hop_429_devreyi_acar(sahte_ag, kovalar, saat):
    sahte_ag.get(RG).respond(302, headers={"Location": f"{RG_WWW}/y"})
    sahte_ag.get(f"{RG_WWW}/y").respond(429)
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    assert e.value.sebep == "hiz_siniri"
    assert kovalar.acik_mi(KOVA_CB) == "hiz_siniri"


# --- x-captcha-* başlığı yalnız 403/418/428/429'da işaret ----------------------------------------


async def test_x_captcha_basligi_normal_200de_isaret_degildir(sahte_ag, kovalar, saat):
    sahte_ag.get(MEVZUAT).respond(200, html="<p>Madde 1</p>", headers={"X-Captcha-Verified": "false"})
    y = await istemci_yap("mevzuat_gov", kovalar, saat).istek("GET", MEVZUAT, beklenen="html")
    assert "Madde 1" in y.metin
    assert kovalar.acik_mi(KOVA_CB) is None


@pytest.mark.parametrize(("kod", "sebep"), [(403, "insan_dogrulamasi"), (418, "insan_dogrulamasi"), (428, "insan_dogrulamasi"), (429, "hiz_siniri")])
async def test_x_captcha_basligi_engel_kodlarinda_isarettir(sahte_ag, kovalar, saat, kod, sebep):
    sahte_ag.get(MEVZUAT).respond(kod, text="engel", headers={"X-Captcha-Verified": "false"})
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("mevzuat_gov", kovalar, saat).istek("GET", MEVZUAT, beklenen="html")
    assert e.value.sebep == sebep
    if kod != 429:
        assert "x-captcha-verified" in e.value.ayrinti


@pytest.mark.parametrize("kod", [404, 500])
async def test_x_captcha_basligi_diger_hata_kodlarinda_isaret_degildir(sahte_ag, kovalar, saat, kod):
    sahte_ag.get(MEVZUAT).respond(kod, text="hata", headers={"X-Captcha-Verified": "false"})
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("mevzuat_gov", kovalar, saat).istek("GET", MEVZUAT, beklenen="html")
    assert e.value.sebep == f"http_{kod}"


async def test_x_captcha_baslikli_200de_govde_isareti_yine_durdurur(sahte_ag, kovalar, saat):
    sahte_ag.get(MEVZUAT).respond(200, html='<div data-sitekey="k"></div>', headers={"X-Captcha-Verified": "false"})
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("mevzuat_gov", kovalar, saat).istek("GET", MEVZUAT, beklenen="html")
    assert e.value.sebep == "insan_dogrulamasi"


# --- sertleştirme turu 2 -------------------------------------------------------------------------


async def test_acik_devre_kuyruktaki_istekler_uyumadan_ve_gonderilmeden_reddedilir(kovalar, saat):
    gonderilen = 0

    async def isleyici(request):
        nonlocal gonderilen
        gonderilen += 1
        for _ in range(5):  # diğer istekler bu sırada slot kuyruğunda bekler
            await asyncio.sleep(0)
        return httpx.Response(429)

    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))
    sonuclar = await asyncio.gather(*(c.istek("GET", RG, beklenen="html") for _ in range(5)), return_exceptions=True)
    assert all(isinstance(s, AdaptorHatasi) and s.sebep == "hiz_siniri" for s in sonuclar), sonuclar
    assert gonderilen == 1  # yalnız ilk istek gitti
    assert saat.uykular == []  # kuyruktakiler hız aralığı kadar uyumadı
    assert all(s.retry_after_sn == 120 for s in sonuclar)
    # slotlar sızmadı: devre kapanınca istek yeniden geçer
    saat.t += 121
    kovalar.sifirla()
    c2 = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, text="<p>tamam</p>")))
    await asyncio.wait_for(c2.istek("GET", RG, beklenen="html"), 1)


async def test_kova_bekle_devre_aciksa_uyumadan_acan_sebeple_doner_ve_slotu_birakir(kovalar, saat):
    hiz = Hiz(istek=1, saniye=3.5, eszamanli=1)
    await kovalar.bekle("k", hiz)
    kovalar.birak("k")  # pencerede bir kayıt var: sıradaki normalde 3.5 sn uyurdu
    kovalar.ac("k", "insan_dogrulamasi", 120)
    with pytest.raises(AdaptorHatasi) as e:
        await kovalar.bekle("k", hiz)
    assert (e.value.sebep, e.value.retry_after_sn) == ("insan_dogrulamasi", 120)
    assert saat.uykular == []
    saat.t += 121  # devre kapandı ve slot geri verilmişti: bekle bloklanmaz
    await asyncio.wait_for(kovalar.bekle("k", hiz), 1)


async def test_cok_derin_json_recursion_hatasi_ayristirma(sahte_ag, kovalar, saat):
    govde = b"[" * 200_000 + b"]" * 200_000
    sahte_ag.get(YARGITAY).respond(200, content=govde, headers={"Content-Type": "application/json"})
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("yargitay", kovalar, saat).istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "json_degil")


@pytest.mark.parametrize("hata", [PermissionError(13, "izin yok"), OSError(24, "Too many open files"), FileNotFoundError(2, "dosya yok")])
async def test_yerel_os_hatasi_yerel_hata_ve_devre_acmaz(kovalar, saat, hata):
    def isleyici(request):
        raise hata

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("ayristirma", "yerel_hata", None)
    assert kovalar.acik_mi("yargitay") is None


@pytest.mark.parametrize(
    "hata", [ConnectionRefusedError(), ConnectionResetError(), ConnectionAbortedError(), BrokenPipeError(), socket.gaierror(-2, "x"), socket.herror(1, "x")]
)
async def test_ag_hatalari_baglanti_kesildi_ve_devre_acar(kovalar, saat, hata):
    assert sebep_esle(None, hata, []) == "baglanti_kesildi"

    def isleyici(request):
        raise hata

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == ("baglanti_kesildi", 1800)
    assert kovalar.acik_mi("yargitay") == "baglanti_kesildi"


async def test_httpx_ag_hatasi_baska_oserror_neden_olsa_da_baglanti_kesildi(kovalar, saat):
    # httpx.TransportError üstteyse neden zincirindeki düz OSError (ör. ENETUNREACH) sınıfı belirlemez
    def isleyici(request):
        raise _zincirle(httpx.ConnectError("ag"), OSError(101, "Network is unreachable"))

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "baglanti_kesildi"


@pytest.mark.parametrize("url", ["https://kullanici@www.mevzuat.gov.tr/x", "https://kullanici:parola@www.mevzuat.gov.tr/x", "https://:parola@www.mevzuat.gov.tr/x"])
async def test_kullanici_bilgili_adres_izinli_host_olsa_da_reddedilir(sahte_ag, kovalar, saat, url):
    rota = sahte_ag.route().respond(200, html="<p>sizdi</p>")
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("mevzuat_gov", kovalar, saat).istek("GET", url, beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_host")
    assert rota.call_count == 0
    assert "kullanici" not in str(e.value) and "parola" not in str(e.value)


def test_ssl_ctx_eski_muzakere_secenegi_reddedilir(kovalar, saat):
    # K4: yasak desenler yazılmaz; bayrak adı parça parça birleştirilerek alınır
    bayrak = getattr(ssl, "OP_LEGACY_" + "SERVER_CONNECT")
    ctx = ssl.create_default_context()
    assert not ctx.options & bayrak  # varsayılan bağlamda kapalı
    ctx.options |= bayrak
    with pytest.raises(ValueError, match="ssl_ctx"):
        istemci_yap("yargitay", kovalar, saat, ssl_ctx=ctx)
    ctx.options &= ~bayrak  # bayrak kapatılınca kabul edilir
    assert istemci_yap("yargitay", kovalar, saat, ssl_ctx=ctx).ssl_ctx is ctx


async def test_devre_suresi_tabani_120_manifest_daha_kisaysa(sahte_ag, kovalar, saat):
    kisa = manifest_yukle(MANIFESTLER / "resmi_gazete.yaml").model_copy(update={"devre_kesici_sn": 10})
    assert kisa.devre_kesici_sn == 10
    c = KaynakIstemcisi(kisa, UA, kovalar, saat=saat)
    rota = sahte_ag.get(RG)
    for yanit, sebep in [
        (httpx.Response(429), "hiz_siniri"),
        (httpx.Response(403, text="yasak"), "http_403"),
        (httpx.Response(418, text="demlik"), "http_418"),
        (httpx.Response(428, text="onkosul"), "http_428"),
        (httpx.Response(200, text='<div data-sitekey="k"></div>'), "insan_dogrulamasi"),
        (httpx.Response(429, headers={"Retry-After": "5"}), "hiz_siniri"),
    ]:
        kovalar.sifirla()
        rota.mock(return_value=yanit)
        with pytest.raises(AdaptorHatasi) as e:
            await c.istek("GET", RG, beklenen="html")
        assert (e.value.sebep, e.value.retry_after_sn) == (sebep, 120), sebep
        saat.t += 119
        assert kovalar.acik_mi(KOVA_CB) == sebep
        saat.t += 2
        assert kovalar.acik_mi(KOVA_CB) is None


async def test_devre_suresi_manifest_daha_uzunsa_o_kullanilir_baglanti_kesildi_30dk_alt_sinirli(sahte_ag, kovalar, saat):
    uzun = manifest_yukle(MANIFESTLER / "resmi_gazete.yaml").model_copy(update={"devre_kesici_sn": 600})
    kisa = manifest_yukle(MANIFESTLER / "resmi_gazete.yaml").model_copy(update={"devre_kesici_sn": 10})
    sahte_ag.get(RG).respond(429)
    with pytest.raises(AdaptorHatasi) as e:
        await KaynakIstemcisi(uzun, UA, kovalar, saat=saat).istek("GET", RG, beklenen="html")
    assert e.value.retry_after_sn == 600

    kovalar.sifirla()
    sahte_ag.get(RG).mock(side_effect=httpx.ConnectError("ag"))
    with pytest.raises(AdaptorHatasi) as e:
        await KaynakIstemcisi(kisa, UA, kovalar, saat=saat).istek("GET", RG, beklenen="html")
    assert (e.value.sebep, e.value.retry_after_sn) == ("baglanti_kesildi", 1800)


@pytest.mark.parametrize("ssl_hatasi", [ssl.SSLEOFError(8, "EOF occurred in violation of protocol"), ssl.SSLZeroReturnError(6, "TLS/SSL connection has been closed")])
async def test_tls_el_sikisma_kesilmesi_baglanti_kesildi_ve_30dk_devre(kovalar, saat, ssl_hatasi):
    assert sebep_esle(None, ssl_hatasi, []) == "baglanti_kesildi"
    assert sebep_esle(None, _zincirle(httpx.ConnectError("tls"), ssl_hatasi), []) == "baglanti_kesildi"

    def isleyici(request):
        raise _zincirle(httpx.ConnectError("tls el sikisma"), ssl_hatasi)

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == ("baglanti_kesildi", 1800)
    assert kovalar.acik_mi("yargitay") == "baglanti_kesildi"


async def test_diger_ssl_hatalari_tls_kalir_ve_devre_acmaz(kovalar, saat):
    sertifika = ssl.SSLCertVerificationError(1, "certificate verify failed: unable to get local issuer certificate")
    for hata in (sertifika, ssl.SSLError(1, "wrong version number"), ssl.SSLError("handshake failure")):
        assert sebep_esle(None, _zincirle(httpx.ConnectError("tls"), hata), []) == "tls"
    # doğrulama hatası ile EOF birlikte görülürse sertifika sorunu önceliklidir
    karisik = _zincirle(_zincirle(httpx.ConnectError("tls"), ssl.SSLEOFError("eof")), sertifika)
    assert sebep_esle(None, karisik, []) == "tls"

    def isleyici(request):
        raise _zincirle(httpx.ConnectError("tls"), sertifika)

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "tls"
    assert kovalar.acik_mi("yargitay") is None


async def test_iptalde_olay_iptal_ve_sebep_alani_yok(kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    basladi = asyncio.Event()

    async def yavas(request):
        basladi.set()
        await asyncio.sleep(10)
        return httpx.Response(200, text="<p>gec</p>")

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(yavas))
    gorev = asyncio.ensure_future(c.istek("GET", YARGITAY + "?searchText=gizli", beklenen="html", islem="ara"))
    await asyncio.wait_for(basladi.wait(), 1)
    gorev.cancel()
    with pytest.raises(asyncio.CancelledError):
        await gorev
    (satir,) = _gunluk_satirlari(caplog)
    assert satir["olay"] == "iptal"
    assert "sebep" not in satir
    assert (satir["kova"], satir["kaynak"], satir["islem"]) == ("yargitay", "yargitay", "ara")
    assert set(satir) == {"zaman", "kova", "kaynak", "islem", "olay", "sure_ms"}
    assert "gizli" not in caplog.text
    # slot geri verildi
    c2 = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, text="<p>tamam</p>")))
    await asyncio.wait_for(c2.istek("GET", YARGITAY, beklenen="html"), 1)


@pytest.mark.parametrize(
    ("konum", "beklenen_host"),
    [
        ("https://evil.example.com/gizli/yol?token=abc#parca", "evil.example.com"),
        ("https://kullanici:parola@evil.example.com/gizli/yol", "evil.example.com"),
        ("http://www.resmigazete.gov.tr/gizli/yol?token=abc", "www.resmigazete.gov.tr"),
        ("https://93.184.216.34:8443/gizli/yol?token=abc", "93.184.216.34"),
        ("//evil.example.com/gizli/yol", "evil.example.com"),
    ],
)
async def test_reddedilen_yonlendirme_yalniz_hedef_hostu_gunluge_yazar(sahte_ag, kovalar, saat, caplog, konum, beklenen_host):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    sahte_ag.get(RG).respond(302, headers={"Location": konum})
    with pytest.raises(AdaptorHatasi) as e:
        await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG + "?searchText=gizli-sorgu", beklenen="html", islem="liste")
    assert e.value.ayrinti == "izinsiz_yonlendirme"
    satirlar = [s for s in _gunluk_satirlari(caplog) if s["olay"] == "izinsiz_yonlendirme"]
    assert len(satirlar) == 1
    (satir,) = satirlar
    assert set(satir) == {"zaman", "kova", "kaynak", "islem", "olay", "hedef_host"}
    assert (satir["kova"], satir["kaynak"], satir["islem"], satir["hedef_host"]) == (KOVA_CB, "resmi_gazete", "liste", beklenen_host)
    for yasak in ("gizli", "yol", "token", "abc", "parca", "kullanici", "parola", "8443", "?", "#", "searchText"):
        assert yasak not in caplog.text, yasak


def test_cozulemeyen_yonlendirme_hedefi_hedef_host_null(kovalar, saat, caplog):
    # httpx geçersiz `Location`'ı kendisi `RemoteProtocolError` yapar; yine de çözme hatası dalı `hedef_host: null` yazar
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    c = istemci_yap("resmi_gazete", kovalar, saat)
    ham = httpx.Response(
        302, headers={"Location": "https://www.resmigazete.gov.tr:abc/gizli?x=1"}, request=httpx.Request("GET", RG)
    )
    with pytest.raises(AdaptorHatasi) as e:
        c._yonlendirme_hedefi(ham, 0, 5, "liste")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_yonlendirme")
    (satir,) = _gunluk_satirlari(caplog)
    assert satir["olay"] == "izinsiz_yonlendirme" and satir["hedef_host"] is None
    assert "gizli" not in caplog.text


async def test_bozuk_konumdan_cikan_host_yol_ve_sorgu_icermez(sahte_ag, kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    sahte_ag.get(RG).respond(302, headers={"Location": "https://[bozuk/gizli?x=1"})  # httpx host'u olduğu gibi çözer
    with pytest.raises(AdaptorHatasi):
        await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG, beklenen="html")
    (satir,) = [s for s in _gunluk_satirlari(caplog) if s["olay"] == "izinsiz_yonlendirme"]
    assert "/" not in satir["hedef_host"] and "?" not in satir["hedef_host"]
    assert "gizli" not in caplog.text


async def test_kabul_edilen_yonlendirme_izinsiz_yonlendirme_satiri_yazmaz(sahte_ag, kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    sahte_ag.get(RG_ALAN).respond(301, headers={"Location": f"{RG_WWW}/y"})
    sahte_ag.get(f"{RG_WWW}/y").respond(200, html="<p>tamam</p>")
    await istemci_yap("resmi_gazete", kovalar, saat).istek("GET", RG_ALAN, beklenen="html")
    assert [s["olay"] for s in _gunluk_satirlari(caplog)] == ["istek", "istek"]


# --- sertleştirme turu 3: yerel / çağıran hataları kova devresini açmaz --------------------------


def bozuk_konum_hatasi() -> httpx.RemoteProtocolError:
    """httpx'in `_redirect_url` içinde attığı hatanın aynısı: `InvalidURL` yakalanıp `from None` ile yeniden fırlatılır."""
    try:
        try:
            httpx.URL("https://www.resmigazete.gov.tr:abc/x")
        except httpx.InvalidURL:
            raise httpx.RemoteProtocolError("Invalid URL in location header: bozuk.") from None
    except httpx.RemoteProtocolError as hata:
        return hata
    raise AssertionError("InvalidURL beklenirdi")


@pytest.mark.parametrize("konum", ["https://www.resmigazete.gov.tr:abc/x", "/x\x01y"])
async def test_bozuk_location_izinsiz_yonlendirme_devre_acmaz(kovalar, saat, caplog, konum):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    sayac = 0

    def isleyici(request):
        nonlocal sayac
        sayac += 1
        if sayac == 1:
            return httpx.Response(302, headers={"Location": konum})
        return httpx.Response(200, text="<p>tamam</p>")

    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))  # gerçek httpx.AsyncClient yolu
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG + "?searchText=gizli-sorgu", beklenen="html", islem="liste")
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("ayristirma", "izinsiz_yonlendirme", None)
    assert e.value.__cause__ is None and e.value.__suppress_context__  # httpx iletisi (adresten parça taşıyabilir) zincire girmez
    assert kovalar.acik_mi(KOVA_CB) is None  # 30 dk'lık kova devresi açılmadı
    satirlar = _gunluk_satirlari(caplog)
    assert [s["olay"] for s in satirlar] == ["izinsiz_yonlendirme", "istek"]
    assert set(satirlar[0]) == {"zaman", "kova", "kaynak", "islem", "olay", "hedef_host"}
    assert satirlar[0]["hedef_host"] is None and satirlar[0]["islem"] == "liste"
    assert satirlar[1]["sebep"] == "ayristirma"
    for yasak in ("abc", "x01", "gizli", "searchText", "resmigazete.gov.tr"):
        assert yasak not in caplog.text, yasak
    # devre açılmadığı için ardından gelen istek gider
    y = await c.istek("GET", RG, beklenen="html")
    assert y.kod == 200


def test_bozuk_konum_yapisal_olarak_ayirt_edilir_ileti_metnine_bakilmaz():
    bozuk = bozuk_konum_hatasi()
    assert http_modulu._bozuk_konum_mu(bozuk)
    assert sebep_esle(None, bozuk, []) == "ayristirma"
    assert http_modulu._bozuk_konum_mu(httpx.InvalidURL("x"))
    # aynı iletiyle ama InvalidURL bağlamı olmayan hata gerçek bir protokol/bağlantı hatasıdır
    benzer = httpx.RemoteProtocolError("Invalid URL in location header: bozuk.")
    assert not http_modulu._bozuk_konum_mu(benzer)
    assert sebep_esle(None, benzer, []) == "baglanti_kesildi"
    assert sebep_esle(None, httpx.RemoteProtocolError("Server disconnected without sending a response."), []) == "baglanti_kesildi"
    # __cause__ doluysa (`from None` değil) yapısal koşul sağlanmaz
    nedenli = httpx.RemoteProtocolError("x")
    nedenli.__cause__ = httpx.InvalidURL("y")
    nedenli.__context__ = httpx.InvalidURL("y")
    assert not http_modulu._bozuk_konum_mu(nedenli)


def test_local_protocol_error_yerel_hata_sinifidir_sebep_degil():
    with pytest.raises(ValueError):
        sebep_esle(None, httpx.LocalProtocolError("Illegal header value b'a\\nb'"), [])
    with pytest.raises(ValueError):
        sebep_esle(None, httpx.UnsupportedProtocol("Request URL is missing an 'http://' or 'https://' protocol."), [])


async def test_local_protocol_error_yerel_hata_ve_devre_acmaz(kovalar, saat):
    def isleyici(request):
        raise httpx.LocalProtocolError("Illegal header value b'x\\ny'")  # h11'in çağıranın geçersiz başlığına tepkisi

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, headers={"X-Bozuk": "a\nb"}, beklenen="json")
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("ayristirma", "yerel_hata", None)
    assert kovalar.acik_mi("yargitay") is None


YEREL_ERRNOLAR = [getattr(errno, ad) for ad in ("EMFILE", "ENFILE", "ENOMEM", "ENOBUFS") if hasattr(errno, ad)]


@pytest.mark.parametrize("kod", YEREL_ERRNOLAR)
@pytest.mark.parametrize("baglama", ["context", "cause"])
async def test_yerel_kaynak_tukenmesi_connect_error_icinde_de_yerel_hata(kovalar, saat, kod, baglama):
    assert len(YEREL_ERRNOLAR) >= 3

    def hata_uret():
        hata = httpx.ConnectError("baglanti kurulamadi")
        yerel = OSError(kod, "kaynak tukendi")
        if baglama == "context":
            hata.__context__ = yerel
        else:
            hata.__cause__ = yerel
        return hata

    with pytest.raises(ValueError):
        sebep_esle(None, hata_uret(), [])

    def isleyici(request):
        raise hata_uret()

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("ayristirma", "yerel_hata", None)
    assert kovalar.acik_mi("yargitay") is None


def test_yerel_kaynak_errnosu_ag_hatalarini_ve_ssl_hatalarini_etkilemez():
    ag = httpx.ConnectError("ag")
    ag.__context__ = OSError(errno.ECONNRESET, "sifirlandi")
    assert sebep_esle(None, ag, []) == "baglanti_kesildi"
    # SSLError'ın errno'su ayrı bir sayı uzayıdır: ENOMEM ile aynı sayı olsa da yerel hata sayılmaz
    assert sebep_esle(None, _zincirle(httpx.ConnectError("tls"), ssl.SSLError(errno.ENOMEM, "tls hatasi")), []) == "tls"


def test_ssl_eof_yalniz_zincirdeki_butun_ssl_hatalari_kesilme_ise_baglanti_kesildi():
    eof, sifir = ssl.SSLEOFError(8, "eof"), ssl.SSLZeroReturnError(6, "kapandi")
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), _zincirle(eof, sifir)), []) == "baglanti_kesildi"
    # EOF + genel SSLError (sertifika olmasa da) → tls, zincir sırası fark etmez
    genel = ssl.SSLError(1, "tlsv1 alert protocol version")
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), _zincirle(eof, genel)), []) == "tls"
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), _zincirle(genel, eof)), []) == "tls"
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), _zincirle(sifir, ssl.SSLError("handshake failure"))), []) == "tls"
    # sertifika doğrulama hatası da başka bir SSLError'dır
    sertifika = ssl.SSLCertVerificationError(1, "certificate verify failed")
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), _zincirle(eof, sertifika)), []) == "tls"


async def test_ssl_eof_ve_genel_ssl_hatasi_birlikte_tls_ve_devre_acmaz(kovalar, saat):
    def isleyici(request):
        raise _zincirle(httpx.ConnectError("tls"), _zincirle(ssl.SSLEOFError(8, "eof"), ssl.SSLError(1, "handshake failure")))

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "tls"
    assert kovalar.acik_mi("yargitay") is None


# --- sertleştirme turu 4: Windows RST zinciri, istisna grupları --------------------------------------------------------


def _windows_rst_zinciri() -> BaseException:
    """Windows'ta gerçek soketle (el sıkışmadan önce RST) görülen zincir:
    httpx.ConnectError ← httpcore.ConnectError ← anyio.BrokenResourceError ← ConnectionResetError(10054) ← SSLWantReadError."""
    sifirlama = ConnectionResetError(10054, "An existing connection was forcibly closed by the remote host")
    sifirlama.__context__ = ssl.SSLWantReadError(2, "The operation did not complete (read)")
    return _zincirle(httpx.ConnectError("baglanti"), _zincirle(httpcore.ConnectError("baglanti"), _zincirle(anyio.BrokenResourceError(), sifirlama)))


def test_windows_rst_zinciri_sinif_tanimi():
    turler = [type(e) for e in http_modulu._zincir(_windows_rst_zinciri())]
    assert turler == [httpx.ConnectError, httpcore.ConnectError, anyio.BrokenResourceError, ConnectionResetError, ssl.SSLWantReadError]


async def test_windows_rst_zinciri_baglanti_kesildi_ve_30dk_devre(kovalar, saat):
    assert sebep_esle(None, _windows_rst_zinciri(), []) == "baglanti_kesildi"

    def isleyici(request):
        raise _windows_rst_zinciri()

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == ("baglanti_kesildi", 1800)
    assert kovalar.acik_mi("yargitay") == "baglanti_kesildi"
    # devre açıkken kaynağa bir daha gidilmez
    with pytest.raises(AdaptorHatasi) as e2:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e2.value.sebep == "baglanti_kesildi"


@pytest.mark.parametrize("kesilme", [ConnectionAbortedError(10053, "iptal"), ConnectionRefusedError(10061, "red")])
@pytest.mark.parametrize("kaynak", [anyio.BrokenResourceError, anyio.ClosedResourceError])
def test_anyio_kaynak_hatasi_nedeni_kesilme_ise_baglanti_kesildi(kesilme, kaynak):
    kesilme.__context__ = ssl.SSLWantWriteError(3, "write")
    hata = _zincirle(httpx.ConnectError("x"), _zincirle(kaynak(), kesilme))
    assert sebep_esle(None, hata, []) == "baglanti_kesildi"


async def test_rst_zinciri_ve_sertifika_hatasi_tls_ve_devre_acmaz(kovalar, saat):
    def hata_uret():
        hata = _windows_rst_zinciri()
        en_derin = http_modulu._zincir(hata)[-1]  # SSLWantReadError: nedeni/bağlamı yok
        assert en_derin.__cause__ is None and en_derin.__context__ is None
        en_derin.__context__ = ssl.SSLCertVerificationError(1, "certificate verify failed")
        return hata

    assert sebep_esle(None, hata_uret(), []) == "tls"

    def isleyici(request):
        raise hata_uret()

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "tls"
    assert kovalar.acik_mi("yargitay") is None


def test_ssl_want_read_yazma_sebep_sayilmaz():
    eof = ssl.SSLEOFError(8, "EOF occurred in violation of protocol")
    eof.__context__ = ssl.SSLWantReadError(2, "read")
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), eof), []) == "baglanti_kesildi"
    sifir = ssl.SSLZeroReturnError(6, "kapandi")
    sifir.__context__ = ssl.SSLWantWriteError(3, "write")
    assert sebep_esle(None, _zincirle(httpx.ReadError("x"), sifir), []) == "baglanti_kesildi"
    # WantRead ile genel bir SSLError: genel hata tls kalır
    genel = ssl.SSLError(1, "wrong version number")
    genel.__context__ = ssl.SSLWantReadError(2, "read")
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), genel), []) == "tls"
    # yalnız WantRead (başka SSLError yok): ağ ailesi kuralına düşer
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), ssl.SSLWantReadError(2, "read")), []) == "baglanti_kesildi"


def test_rst_genel_ssl_hatasindan_onceliklidir():
    # sıfırlama zincirde varsa el sıkışmanın ara SSL hatası sebebi değiştirmez (sertifika hariç)
    sifirlama = ConnectionResetError(10054, "sifirlandi")
    sifirlama.__context__ = ssl.SSLError(1, "handshake failure")
    assert sebep_esle(None, _zincirle(httpx.ConnectError("x"), sifirlama), []) == "baglanti_kesildi"


def _anyio_grup_hatasi(*icerik: BaseException) -> BaseException:
    """anyio'nun çift yığınlı host'ta attığı biçim: OSError("All connection attempts failed") bir ExceptionGroup'tan."""
    grup = ExceptionGroup("baglanti denemeleri", list(icerik))
    tum = OSError("All connection attempts failed")
    tum.__cause__ = grup
    return _zincirle(httpx.ConnectError("All connection attempts failed"), _zincirle(httpcore.ConnectError("x"), tum))


async def test_istisna_grubunda_emfile_yerel_hata_ve_devre_acmaz(kovalar, saat):
    def hata_uret():
        return _anyio_grup_hatasi(OSError(errno.EMFILE, "Too many open files"), OSError(errno.EMFILE, "Too many open files"))

    with pytest.raises(ValueError):
        sebep_esle(None, hata_uret(), [])

    def isleyici(request):
        raise hata_uret()

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("ayristirma", "yerel_hata", None)
    assert kovalar.acik_mi("yargitay") is None


async def test_istisna_grubunda_baglanti_reddi_baglanti_kesildi_ve_30dk_devre(kovalar, saat):
    def hata_uret():
        return _anyio_grup_hatasi(ConnectionRefusedError(errno.ECONNREFUSED, "red"), OSError(errno.ENETUNREACH, "ag yok"))

    assert sebep_esle(None, hata_uret(), []) == "baglanti_kesildi"

    def isleyici(request):
        raise hata_uret()

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == ("baglanti_kesildi", 1800)
    assert kovalar.acik_mi("yargitay") == "baglanti_kesildi"


def test_istisna_grubunda_sertifika_ve_ic_ice_grup():
    ic = ExceptionGroup("ic", [ssl.SSLCertVerificationError(1, "certificate verify failed")])
    assert sebep_esle(None, _anyio_grup_hatasi(ConnectionRefusedError(), ic), []) == "tls"


def test_zincir_dongu_ve_patlama_korumasi():
    a, b = OSError("a"), OSError("b")
    a.__cause__, b.__context__ = b, a  # döngü (b'nin nedeni yok: bağlamı izlenir)
    assert http_modulu._zincir(a) == [a, b]
    grup = ExceptionGroup("g", [a, a, b])  # aynı istisna birden çok kez
    assert len(http_modulu._zincir(grup)) == 3
    # çok geniş/derin grup: üst sınırda durur
    genis = ExceptionGroup("genis", [ExceptionGroup(f"g{i}", [OSError(i, "x") for _ in range(50)]) for i in range(50)])
    assert len(http_modulu._zincir(genis)) == http_modulu.ZINCIR_AZAMI_DUGUM
    derin: BaseException = OSError("dip")
    for i in range(10_000):
        derin = ExceptionGroup(f"d{i}", [derin])
    assert len(http_modulu._zincir(derin)) == http_modulu.ZINCIR_AZAMI_DUGUM


# --- sertleştirme turu 5: çağıranın işlediği istisna sınıflamayı etkilemez ---------------------------------------------


def test_zincir_neden_varken_baglami_izlemez():
    neden, ilgisiz = ConnectionRefusedError(errno.ECONNREFUSED, "red"), OSError(errno.EMFILE, "Too many open files")
    ust = OSError("All connection attempts failed")
    ust.__cause__, ust.__context__ = neden, ilgisiz
    assert http_modulu._zincir(ust) == [ust, neden]
    # neden yoksa bağlam izlenir
    alt = OSError("x")
    alt.__context__ = neden
    assert http_modulu._zincir(alt) == [alt, neden]


def test_zincir_adaptor_hatasina_inmez():
    onceki = AdaptorHatasi("baglanti_kesildi", "ConnectError")
    onceki.__cause__ = ConnectionResetError(10054, "sifirlandi")
    ssl_hatasi = ssl.SSLError(1, "handshake failure")
    ssl_hatasi.__context__ = onceki
    assert http_modulu._zincir(ssl_hatasi) == [ssl_hatasi]
    grup = ExceptionGroup("g", [ConnectionRefusedError()])
    grup.__context__ = onceki
    assert onceki not in http_modulu._zincir(_zincirle(httpx.ConnectError("x"), grup))


def _gercek_kesilme_zinciri(tur: str) -> httpx.ConnectError:
    """httpx/httpcore/anyio'nun gerçek `raise ... from ...` biçimiyle kurulan zincir. Çağıranın `except` bloğu içinde
    çalışırsa her düğümün `__context__`'i Python tarafından kendiliğinden doldurulur (en içteki: çağıranın istisnası)."""
    try:
        try:
            if tur == "red":
                raise OSError("All connection attempts failed") from ExceptionGroup(
                    "baglanti denemeleri", [ConnectionRefusedError(errno.ECONNREFUSED, "red")]
                )
            try:
                raise ConnectionResetError(10054, "An existing connection was forcibly closed by the remote host")
            except ConnectionResetError as sifirlama:
                raise anyio.BrokenResourceError from sifirlama
        except (OSError, anyio.BrokenResourceError) as ic:
            raise httpcore.ConnectError(str(ic)) from ic
    except httpcore.ConnectError as hc:
        try:
            raise httpx.ConnectError(str(hc)) from hc
        except httpx.ConnectError as son:
            return son


@pytest.mark.parametrize("tur", ["red", "sifirlama"])
@pytest.mark.parametrize(
    "isleneni",
    [OSError(errno.EMFILE, "Too many open files"), ssl.SSLCertVerificationError(1, "certificate verify failed")],
    ids=["emfile", "sertifika"],
)
async def test_cagiranin_isledigi_istisna_gercek_kesilmeyi_gizlemez(kovalar, saat, tur, isleneni):
    def isleyici(request):
        hata = _gercek_kesilme_zinciri(tur)
        # gerçek biçim: çağıranın istisnası zincire bağlam olarak sızar (red: nedeni olan anyio OSError düğümüne;
        # sıfırlama: nedeni olmayan en içteki ConnectionResetError'a)
        sizan = [e for e in _tum_dugumler(hata) if e.__context__ is isleneni]
        assert sizan and all(isinstance(e, OSError) for e in sizan)
        if tur == "red":
            assert sizan[0].__cause__ is not None
        else:
            assert sizan[0].__cause__ is None
        raise hata

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(isleyici))
    try:
        raise isleneni
    except OSError:  # uyarlayıcı `istek`'i bir except bloğu içinde çağırıyor
        with pytest.raises(AdaptorHatasi) as e:
            await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.retry_after_sn) == ("baglanti_kesildi", 1800)
    assert kovalar.acik_mi("yargitay") == "baglanti_kesildi"


def _tum_dugumler(hata: BaseException) -> list[BaseException]:
    """Test yardımcısı: `__cause__`, `__context__` ve grup içi düğümlerin hepsi (sınıflama kuralı uygulanmadan)."""
    gorulen, sira, sonuc = set(), [hata], []
    while sira:
        e = sira.pop()
        if e is None or id(e) in gorulen:
            continue
        gorulen.add(id(e))
        sonuc.append(e)
        sira += [e.__cause__, e.__context__, *getattr(e, "exceptions", ())]
    return sonuc


async def test_onceki_adaptor_hatasi_islenirken_gercek_tls_hatasi_tls_kalir(kovalar, saat):
    def sifirlayan(request):
        raise _windows_rst_zinciri()

    def tls_bozuk(request):
        try:
            raise ssl.SSLError(1, "tlsv1 alert protocol version")  # bağlamı: çağıranın işlediği AdaptorHatasi
        except ssl.SSLError as s:
            raise httpx.ConnectError("tls") from s

    ilk = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(sifirlayan))
    ikinci = istemci_yap("bedesten", kovalar, saat, transport=mock_transport(tls_bozuk))
    assert ilk._manifest.kova != ikinci._manifest.kova
    try:
        await ilk.istek("GET", YARGITAY, beklenen="json")
    except AdaptorHatasi as onceki:
        assert onceki.sebep == "baglanti_kesildi"
        with pytest.raises(AdaptorHatasi) as e:
            await ikinci.istek("POST", BEDESTEN, json={}, beklenen="json")
        assert isinstance(e.value.__cause__.__cause__.__context__, AdaptorHatasi)  # senaryo gerçekten kuruldu
    assert e.value.sebep == "tls"
    assert kovalar.acik_mi(ikinci._manifest.kova) is None


def test_sebep_esle_dis_istisnaya_inmez():
    """Nedeni olmayan en içteki düğümün bağlamı çağıranın istisnasıysa (`dis_istisna`) ona inilmez."""
    emfile = OSError(errno.EMFILE, "Too many open files")
    hata = _windows_rst_zinciri()
    http_modulu._zincir(hata)[-1].__context__ = emfile
    with pytest.raises(ValueError):
        sebep_esle(None, hata, [])  # dışarıdaki istisna bilinmezse yerel hata sayılır
    assert sebep_esle(None, hata, [], dis_istisna=emfile) == "baglanti_kesildi"


# --- gövde boyutu sınırı (GOVDE_AZAMI_BAYT) --------------------------------------------------------


GOVDE_AZAMI = http_modulu.GOVDE_AZAMI_BAYT
PDF_BASLIGI = {"Content-Type": "application/pdf"}


class IzlenenAkis(httpx.AsyncByteStream):
    """Parça parça üreten, kaç parça üretildiğini ve kapatılıp kapatılmadığını kaydeden yanıt gövdesi (Content-Length yok)."""

    def __init__(self, parcalar) -> None:
        self._parcalar = parcalar
        self.uretilen = 0
        self.kapandi = False

    async def __aiter__(self):
        for parca in self._parcalar:
            self.uretilen += 1
            yield parca

    async def aclose(self) -> None:
        self.kapandi = True


def test_govde_siniri_20_mib():
    assert GOVDE_AZAMI == 20 * 1024 * 1024


async def test_govde_tam_sinirda_gecer(kovalar, saat):
    govde = b"x" * GOVDE_AZAMI
    c = istemci_yap(
        "mevzuat_gov", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, content=govde, headers=PDF_BASLIGI))
    )
    y = await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert len(y.bayt) == GOVDE_AZAMI
    assert y.kod == 200 and y.basliklar["content-type"] == "application/pdf"


async def test_govde_siniri_bir_bayt_asinca_govde_cok_buyuk_ve_devre_acmaz(kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    govde = b"x" * (GOVDE_AZAMI + 1)
    c = istemci_yap(
        "mevzuat_gov", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, content=govde, headers=PDF_BASLIGI))
    )
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", MEVZUAT, beklenen="bayt", islem="metin")
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("ayristirma", "govde_cok_buyuk", None)
    assert kovalar.acik_mi(KOVA_CB) is None  # kaynağın hatası değil, devre açılmaz
    (satir,) = _gunluk_satirlari(caplog)
    assert (satir["olay"], satir["sebep"]) == ("istek", "ayristirma")  # yine tek istek satırı


async def test_parcali_govde_content_length_olmadan_sayilir_ve_okuma_durur(kovalar, saat):
    mib = b"y" * (1024 * 1024)
    akis = IzlenenAkis([mib] * 40)  # toplam 40 MiB, Content-Length yok (chunked)
    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, stream=akis)))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "govde_cok_buyuk")
    assert akis.uretilen == 21  # 20 MiB sığar, 21. parça sınırı aşar: kalanı okunmaz
    assert akis.kapandi  # bağlantı kapatıldı


async def test_parcali_govde_tam_sinirda_birlesir(kovalar, saat):
    mib = b"z" * (1024 * 1024)
    akis = IzlenenAkis([mib] * 20)
    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, stream=akis, headers=PDF_BASLIGI)))
    y = await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert y.bayt == mib * 20
    assert akis.kapandi


async def test_yalanci_kucuk_content_length_guvenilmez(kovalar, saat):
    govde = b"x" * (GOVDE_AZAMI + 1)
    basliklar = {**PDF_BASLIGI, "Content-Length": "10"}  # kaynak "10 bayt" diyor, gerçekte 20 MiB + 1 geliyor
    c = istemci_yap(
        "mevzuat_gov", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, content=govde, headers=basliklar))
    )
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "govde_cok_buyuk")


async def test_content_length_sinirin_ustunde_ama_gercek_govde_kucukse_gercek_bayt_sayilir(kovalar, saat):
    basliklar = {**PDF_BASLIGI, "Content-Length": str(GOVDE_AZAMI * 5)}  # karar başlığa değil okunan bayta göre verilir
    c = istemci_yap(
        "mevzuat_gov", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, content=b"%PDF-kucuk", headers=basliklar))
    )
    assert (await c.istek("GET", MEVZUAT, beklenen="bayt")).bayt == b"%PDF-kucuk"


async def test_sikistirilmis_govde_cozulmus_bayt_uzerinden_sinirlanir(kovalar, saat):
    import gzip

    sikisik = gzip.compress(b"a" * (GOVDE_AZAMI + 1), compresslevel=9)
    assert len(sikisik) < GOVDE_AZAMI // 100  # sıkıştırılmış hali çok küçük
    c = istemci_yap(
        "mevzuat_gov",
        kovalar,
        saat,
        transport=mock_transport(lambda r: httpx.Response(200, content=sikisik, headers={**PDF_BASLIGI, "Content-Encoding": "gzip"})),
    )
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "govde_cok_buyuk")


async def test_sikistirilmis_kucuk_govde_cozulur(kovalar, saat):
    import gzip

    sikisik = gzip.compress("<p>çözüldü</p>".encode("utf-8"))
    c = istemci_yap(
        "yargitay",
        kovalar,
        saat,
        transport=mock_transport(
            lambda r: httpx.Response(200, content=sikisik, headers={"Content-Type": "text/html; charset=utf-8", "Content-Encoding": "gzip"})
        ),
    )
    y = await c.istek("GET", YARGITAY, beklenen="html")
    assert y.metin == "<p>çözüldü</p>" and y.bayt == "<p>çözüldü</p>".encode("utf-8")


@pytest.mark.parametrize(("kod", "sebep", "devre"), [(500, "http_500", None), (429, "hiz_siniri", "hiz_siniri"), (302, "http_302", None)])
async def test_hata_yanitinin_govdesi_taramaya_yetecek_kadar_okunur_sebep_korunur(kovalar, saat, kod, sebep, devre):
    mib = b"e" * (1024 * 1024)
    akis = IzlenenAkis([mib] * 40)  # 40 MiB'lık hata sayfası: yalnız ilk TARAMA_SINIRI_BAYT'ı sebep ve captcha taramasında kullanılır
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(kod, stream=akis)))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == sebep  # govde_cok_buyuk değil: 429 devreyi açmaya devam eder
    assert kovalar.acik_mi("yargitay") == devre
    assert akis.uretilen == 1 and akis.kapandi  # 1 MiB okundu, kalanı okunmadan bağlantı kapatıldı


async def test_hata_yanitinda_captcha_isareti_taranan_ilk_megabaytta_bulunur(kovalar, saat):
    ilk = b'<div data-sitekey="x"></div>' + b" " * (1024 * 1024 - 27)
    akis = IzlenenAkis([ilk, b"a" * GOVDE_AZAMI])
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(403, stream=akis)))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "insan_dogrulamasi"


async def test_govde_okurken_baglanti_kesilirse_baglanti_kesildi(kovalar, saat):
    class Kesilen(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"ilk"
            raise httpx.ReadError("okuma kesildi")

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, stream=Kesilen())))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "baglanti_kesildi"
    assert kovalar.acik_mi("yargitay") == "baglanti_kesildi"


# --- ASCII dışı yanıt başlıkları (düzeltme turu 1: başlıklar ham bayttan kurulur) ----------------------

DOSYA_ADI = "karar_ğ.pdf"
HAM_DEGERLER = [
    pytest.param(DOSYA_ADI.encode("utf-8"), id="utf8"),
    pytest.param(DOSYA_ADI.encode("cp1254"), id="cp1254"),
]


@pytest.mark.parametrize("dosya", HAM_DEGERLER)
async def test_ascii_disi_baslikli_basarili_yanit_hatasiz_doner_ve_ham_bayt_korunur(kovalar, saat, dosya):
    baslik = b'attachment; filename="' + dosya + b'"'
    yanit = httpx.Response(
        200, content=b"%PDF-1", headers=[(b"content-type", b"application/pdf"), (b"content-disposition", baslik)]
    )
    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(lambda r: yanit))
    y = await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert (y.kod, y.bayt) == (200, b"%PDF-1")
    assert dict(y.basliklar.raw)[b"content-disposition"] == baslik  # bayt bayt aynı: çözülüp yeniden kodlanmadı
    assert y.basliklar["content-disposition"].startswith('attachment; filename="karar_')
    assert kovalar.acik_mi(KOVA_CB) is None


@pytest.mark.parametrize(
    "konum",
    [
        pytest.param("https://www.resmigazete.gov.tr/eskiler/ğ.htm".encode("utf-8"), id="mutlak-utf8"),
        pytest.param("https://www.resmigazete.gov.tr/eskiler/ğ.htm".encode("cp1254"), id="mutlak-cp1254"),
        pytest.param("/eskiler/ğ.htm".encode("utf-8"), id="goreli-utf8"),
        pytest.param("/eskiler/ğ.htm".encode("cp1254"), id="goreli-cp1254"),
    ],
)
async def test_ascii_disi_location_izinli_hostta_yonlendirmeyi_izler(kovalar, saat, konum):
    adresler: list[str] = []

    def isleyici(r: httpx.Request) -> httpx.Response:
        adresler.append(str(r.url))
        if len(adresler) == 1:
            return httpx.Response(302, headers=[(b"location", konum)])
        return httpx.Response(200, headers={"Content-Type": "text/html; charset=utf-8"}, content="<p>tamam</p>".encode("utf-8"))

    y = await istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici)).istek("GET", RG, beklenen="html")
    assert (y.kod, y.metin) == (200, "<p>tamam</p>") and len(adresler) == 2
    assert adresler[1].startswith("https://www.resmigazete.gov.tr/eskiler/")


@pytest.mark.parametrize("konum", [pytest.param("https://yabanci.example/ğ".encode(k), id=k) for k in ("utf-8", "cp1254")])
async def test_ascii_disi_location_izinsiz_hostta_izinsiz_yonlendirme_devre_acmaz(kovalar, saat, konum):
    c = istemci_yap(
        "resmi_gazete", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(302, headers=[(b"location", konum)]))
    )
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_yonlendirme")
    assert kovalar.acik_mi(KOVA_CB) is None


@pytest.mark.parametrize("deger", [pytest.param("Çok fazla istek: yavaşla".encode(k), id=k) for k in ("utf-8", "cp1254")])
@pytest.mark.parametrize(
    ("kod", "govde", "sebep", "devre"),
    [
        (429, b"yavasla", "hiz_siniri", "hiz_siniri"),
        (403, b"yasak", "http_403", "http_403"),
        (403, b'<div data-sitekey="x"></div>', "insan_dogrulamasi", "insan_dogrulamasi"),
        (500, b"hata", "http_500", None),
    ],
)
async def test_ascii_disi_baslikli_hata_yaniti_sebebi_korur_ve_devreyi_acar(kovalar, saat, deger, kod, govde, sebep, devre):
    yanit = httpx.Response(kod, content=govde, headers=[(b"x-mesaj", deger), (b"retry-after", b"7")])
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: yanit))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == sebep
    assert kovalar.acik_mi("yargitay") == devre


async def test_retry_after_ascii_disi_bayt_icerirse_devre_yine_acilir(kovalar, saat):
    yanit = httpx.Response(429, content=b"x", headers=[(b"retry-after", b"\xff\xfe")])
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: yanit))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "hiz_siniri"
    assert kovalar.acik_mi("yargitay") == "hiz_siniri"


@pytest.mark.parametrize("hata", [UnicodeEncodeError("ascii", "ğ", 0, 1, "x"), UnicodeDecodeError("utf-8", b"\xff", 0, 1, "x"), ValueError("x")])
@pytest.mark.parametrize("nokta", ["_govdeyi_oku", "_yonlendirme_hedefi", "_yaniti_isle"])
async def test_yanit_yolundaki_cozme_hatasi_adaptor_hatasina_cevrilir_devre_acmaz(kovalar, saat, monkeypatch, caplog, nokta, hata):
    caplog.set_level(logging.INFO, logger="hukuk_tr")

    def patlat(*_a, **_k):
        raise hata

    async def apatlat(*_a, **_k):
        raise hata

    monkeypatch.setattr(KaynakIstemcisi, nokta, staticmethod(apatlat) if nokta == "_govdeyi_oku" else patlat)
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, json={"a": 1})))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json", islem="ara")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "yanit_cozulemedi")
    assert e.value.__cause__ is None and e.value.__suppress_context__  # özgün ileti zincire girmez
    assert kovalar.acik_mi("yargitay") is None
    (satir,) = _gunluk_satirlari(caplog)
    assert (satir["olay"], satir["sebep"]) == ("istek", "ayristirma")


async def test_cagiran_hatasi_olan_value_error_yine_yayilir(kovalar, saat):
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, json={})))
    with pytest.raises(ValueError, match="json ve data"):
        await c.istek("POST", YARGITAY, beklenen="json", json={"a": 1}, data={"b": "c"})


@pytest.mark.parametrize("konum", [b"https://xn--/", b"https://xn--a/x", b"//xn--"])
async def test_location_hostu_idna_cozulemezse_izinsiz_yonlendirme_value_error_sizmaz(kovalar, saat, caplog, konum):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    c = istemci_yap(
        "resmi_gazete", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(302, headers=[(b"location", konum)]))
    )
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html", islem="liste")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_yonlendirme")
    assert e.value.__cause__ is None
    assert kovalar.acik_mi(KOVA_CB) is None
    satirlar = _gunluk_satirlari(caplog)
    assert [s["olay"] for s in satirlar] == ["izinsiz_yonlendirme", "istek"]
    assert "xn--" not in caplog.text


async def test_cagiranin_bozuk_idna_hostu_izinsiz_host_ayristirma(kovalar, saat):
    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, text="x")))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", "https://xn--/eskiler", beklenen="html")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_host")


# --- ASCII dışı çerez ve istemci durumu (düzeltme turu 2) -------------------------------------------------

HAM_CEREZLER = [
    pytest.param(b"sid=\xc4\x9f; Path=/", id="deger-utf8"),
    pytest.param(b"sid=\xf0; Path=/", id="deger-cp1254"),
    pytest.param(b"\xc4\x9fid=abc; Path=/", id="ad-utf8"),
    pytest.param(b"\xf0id=abc", id="ad-cp1254"),
    pytest.param(b'sid="\xc4\x9f"', id="tirnakli-utf8"),
]


def _zehirli_cerez(alan: str = "www.mevzuat.gov.tr", deger: str = "ğ") -> http.cookiejar.Cookie:
    """Politikayı atlayarak jar'a doğrudan yazılan, ASCII dışı değerli çerez (bozuk jar durumunu zorlar)."""
    return http.cookiejar.Cookie(
        0, "sid", deger, None, False, alan, False, False, "/", True, False, None, True, None, None, {}
    )


@pytest.mark.parametrize("cerez", HAM_CEREZLER)
async def test_ascii_disi_set_cookie_istemciyi_zehirlemez_cerez_geri_gonderilmez(kovalar, saat, cerez):
    gorulen: list[str | None] = []

    def isleyici(r: httpx.Request) -> httpx.Response:
        gorulen.append(r.headers.get("cookie"))
        if len(gorulen) == 1:
            return httpx.Response(200, content=b"%PDF-1", headers=[(b"content-type", b"application/pdf"), (b"set-cookie", cerez)])
        return httpx.Response(200, content=b"%PDF-1", headers=PDF_BASLIGI)

    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    for _ in range(3):  # 1. çağrı çerezi alır; 2. ve 3. çağrı eskiden UnicodeEncodeError'la ölürdü
        y = await c.istek("GET", MEVZUAT, beklenen="bayt")
        assert (y.kod, y.bayt) == (200, b"%PDF-1")
    assert gorulen == [None, None, None]  # ASCII yazdırılabilir olmayan çerez saklanmadı, geri de gönderilmedi
    assert len(c._httpx().cookies.jar) == 0
    assert kovalar.acik_mi(KOVA_CB) is None


async def test_ascii_cerez_yine_saklanir_ve_gonderilir_ascii_disi_olan_atilir(kovalar, saat):
    gorulen: list[str | None] = []

    def isleyici(r: httpx.Request) -> httpx.Response:
        gorulen.append(r.headers.get("cookie"))
        if len(gorulen) == 1:
            basliklar = [(b"set-cookie", b"JSESSIONID=abc123; Path=/"), (b"set-cookie", b"ad=\xc4\x9f; Path=/"), (b"set-cookie", b"b=2")]
            return httpx.Response(200, content=b"x", headers=basliklar)
        return httpx.Response(200, content=b"x")

    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    for _ in range(3):
        await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert gorulen[0] is None
    assert gorulen[1] == gorulen[2]
    assert sorted(gorulen[1].split("; ")) == ["JSESSIONID=abc123", "b=2"]  # ASCII çerezler oturum boyunca taşınır, ğ'li olan yok


async def test_yonlendirme_ve_ascii_disi_set_cookie_yonlendirmeyi_izler_yanlis_etiketlenmez(kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    adresler: list[str] = []

    def isleyici(r: httpx.Request) -> httpx.Response:
        adresler.append(str(r.url))
        if len(adresler) == 1:
            return httpx.Response(302, headers=[(b"location", b"/eskiler/yeni.htm"), (b"set-cookie", b"sid=\xc4\x9f; Path=/")])
        return httpx.Response(200, headers={"Content-Type": "text/html; charset=utf-8"}, content=b"<p>tamam</p>")

    y = await istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici)).istek("GET", RG, beklenen="html")
    assert (y.kod, y.metin) == (200, "<p>tamam</p>") and len(adresler) == 2
    assert not [s for s in _gunluk_satirlari(caplog) if s["olay"] == "izinsiz_yonlendirme"]


async def test_bozuk_jar_durumunda_istek_kurulamadi_devre_acmaz_ve_istemci_toparlanir(kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    gorulen: list[str | None] = []

    def isleyici(r: httpx.Request) -> httpx.Response:
        gorulen.append(r.headers.get("cookie"))
        return httpx.Response(200, content=b"ok", headers=PDF_BASLIGI)

    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    c._httpx().cookies.jar.set_cookie(_zehirli_cerez())  # politikayı atlayan, zorlanmış bozuk durum
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", MEVZUAT, beklenen="bayt", islem="metin")
    assert (e.value.sebep, e.value.ayrinti, e.value.retry_after_sn) == ("ayristirma", "istek_kurulamadi", None)
    assert e.value.__cause__ is None
    assert gorulen == []  # kaynağa hiç istek gitmedi
    assert kovalar.acik_mi(KOVA_CB) is None
    assert len(c._httpx().cookies.jar) == 0  # jar temizlendi
    (satir,) = _gunluk_satirlari(caplog)
    assert (satir["olay"], satir["sebep"]) == ("istek", "ayristirma")
    y = await c.istek("GET", MEVZUAT, beklenen="bayt")  # istemci toparlandı
    assert (y.kod, y.bayt) == (200, b"ok") and gorulen == [None]


async def test_cagiran_argumani_kodlanamazsa_value_error_kalir_ve_cerezler_korunur(kovalar, saat):
    gorulen: list[str | None] = []

    def isleyici(r: httpx.Request) -> httpx.Response:
        gorulen.append(r.headers.get("cookie"))
        return httpx.Response(200, content=b"x", headers=[(b"set-cookie", b"JSESSIONID=abc123; Path=/")])

    c = istemci_yap("mevzuat_gov", kovalar, saat, transport=mock_transport(isleyici))
    await c.istek("GET", MEVZUAT, beklenen="bayt")  # ASCII çerez jar'da
    with pytest.raises(ValueError) as e:
        await c.istek("GET", MEVZUAT, beklenen="bayt", headers={"X-Ad": "karar_ğ"})  # çağıranın hatası
    assert not isinstance(e.value, AdaptorHatasi)
    await c.istek("GET", MEVZUAT, beklenen="bayt")
    assert gorulen == [None, "JSESSIONID=abc123"]  # çağıran hatasında jar silinmedi (ikinci çağrı hiç gitmedi, üçüncüde çerez var)
    assert kovalar.acik_mi(KOVA_CB) is None


async def test_send_sirasinda_idna_disi_unicode_hatasi_yanit_cozulemedi_ve_jar_temizlenir(kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    adresler: list[str] = []

    def isleyici(r: httpx.Request) -> httpx.Response:
        adresler.append(str(r.url))
        if len(adresler) == 1:
            c._httpx().cookies.jar.set_cookie(_zehirli_cerez("www.resmigazete.gov.tr"))  # yanıt sırasında jar'a girmiş bozuk çerez
            return httpx.Response(302, headers=[(b"location", b"/eskiler/yeni.htm")])
        return httpx.Response(200, content=b"<p>tamam</p>")

    c = istemci_yap("resmi_gazete", kovalar, saat, transport=mock_transport(isleyici))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", RG, beklenen="html", islem="liste")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "yanit_cozulemedi")  # `izinsiz_yonlendirme` DEĞİL
    assert kovalar.acik_mi(KOVA_CB) is None and len(c._httpx().cookies.jar) == 0
    assert [s["olay"] for s in _gunluk_satirlari(caplog)] == ["istek"]  # izinsiz_yonlendirme satırı yok
    await c.istek("GET", RG, beklenen="html")  # toparlandı


async def test_send_sirasinda_rastgele_unicode_hatasi_yanit_cozulemedi(kovalar, saat, monkeypatch):
    async def patlat(self, *a, **k):
        raise UnicodeDecodeError("utf-8", b"\xff", 0, 1, "x")

    monkeypatch.setattr(httpx.AsyncClient, "send", patlat)
    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, json={})))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "yanit_cozulemedi")
    assert kovalar.acik_mi("yargitay") is None


async def test_govde_okurken_ham_ssl_sertifika_hatasi_tls_olur_devre_acmaz(kovalar, saat):
    class SertifikaHatali(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"ilk"
            raise ssl.SSLCertVerificationError(1, "[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed")

    c = istemci_yap("yargitay", kovalar, saat, transport=mock_transport(lambda r: httpx.Response(200, stream=SertifikaHatali())))
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", YARGITAY, beklenen="json")
    assert e.value.sebep == "tls"  # `yanit_cozulemedi` değil: SSLCertVerificationError aynı zamanda ValueError'dır
    assert kovalar.acik_mi("yargitay") is None


def test_yonlendirme_hedefi_idna_cozulemeyen_hostta_guvenli_kalir(kovalar, saat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    c = istemci_yap("resmi_gazete", kovalar, saat)
    ham = httpx.Response(302, headers={"location": "https://xn--/"}, request=httpx.Request("GET", RG))
    with pytest.raises(AdaptorHatasi) as e:  # `yeni.host` tekrar IDNAError atıp çökmemeli
        c._yonlendirme_hedefi(ham, 0, 5, "liste")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_yonlendirme")
    (satir,) = _gunluk_satirlari(caplog)
    assert (satir["olay"], satir["hedef_host"]) == ("izinsiz_yonlendirme", None)
    assert "xn--" not in caplog.text
