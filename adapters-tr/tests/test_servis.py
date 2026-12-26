"""TR işçisi HTTP servisi testleri (Task 10): `hukuk_tr/servis.py` ve `hukuk_tr/bozma.py`.

Hiçbir test gerçek bir siteye gitmez: adaptörler `httpx.MockTransport`'lu istemcilerle çalışır (`servis_yardimci.SahteAg`), servis Starlette
`TestClient` ile (gerçek soket açmadan) sürülür, `gercek_ag_yok` ad çözümlemeyi ve `socket.create_connection`'ı yasaklar. Anahtar her
testte üretilir; hiçbir dosyaya yazılmaz. Gerçek bir uvicorn sunucusu gerektiren testler `test_servis_uvicorn.py`'dedir.
"""

import asyncio
import contextlib
import copy
import json
import logging
import os
import re
import ssl
import subprocess
import sys
import threading
import uuid
from datetime import date
from pathlib import Path

import httpx
import pytest
from servis_yardimci import (
    KAYNAKLAR,
    MANIFESTLER,
    UA,
    UUID_B1,
    SahteAg,
    anahtar_uret,
    degistir,
    durum_degistir,
    fixture,
    isci_cevap_dogrulayici,
    json_yanit,
    manifest_dizini,
)
from starlette.testclient import TestClient

import hukuk_tr
from hukuk_tr import bozma, kayit, servis
from hukuk_tr import http as http_modulu
from hukuk_tr.adaptorler import aym, bedesten, yargitay
from hukuk_tr.http import GUNLUK, KovaKayitDefteri, YapilandirmaHatasi
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.zarf import AdaptorHatasi, AramaSonucu, Belge, IsciCevabi

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

SABIT_401 = {"hata": {"sebep": "ayristirma", "ayrinti": "yetkisiz"}}
SABIT_400 = {"hata": {"sebep": "ayristirma", "ayrinti": "gecersiz_govde"}}
SABIT_404 = {"hata": {"sebep": "ayristirma", "ayrinti": "bilinmeyen_islem"}}
SABIT_413 = {"hata": {"sebep": "ayristirma", "ayrinti": "govde_cok_buyuk"}}
SABIT_500 = {"hata": {"sebep": "ayristirma", "ayrinti": "ic_hata"}}
AYM_ARA = {"tip": "BireyselBasvuru", "sorgu": "kira"}


# --- fixture'lar ---------------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def temiz_durum(monkeypatch, saat):
    """Süreç geneli durum (kova defteri, Yargıtay sözlük önbelleği, günlük ve uvicorn erişim günlüğü) testler arasında sızmaz."""
    monkeypatch.setattr(http_modulu, "KOVALAR", KovaKayitDefteri(saat=saat, uyku=saat.uyku))
    yargitay.sozluk_onbellegini_temizle()
    isleyiciler, seviye = list(GUNLUK.handlers), GUNLUK.level
    uvicorn_gunlukleri = [logging.getLogger(ad) for ad in ("uvicorn", "uvicorn.error", "uvicorn.access", "uvicorn.asgi")]
    onceki = [(g.handlers[:], g.level, g.propagate, g.disabled) for g in uvicorn_gunlukleri]  # uvicorn.Config günlük kurulumu yapar
    test_istemcisi = logging.getLogger("httpx2")  # TestClient'ın KENDİ (istemci tarafı) günlüğü: URL yazar, sunucuyla ilgisi yok
    test_istemcisi_seviye = test_istemcisi.level
    test_istemcisi.setLevel(logging.WARNING)
    yield
    test_istemcisi.setLevel(test_istemcisi_seviye)
    GUNLUK.handlers[:] = isleyiciler
    GUNLUK.setLevel(seviye)
    for g, (h, lv, yayilim, kapali) in zip(uvicorn_gunlukleri, onceki, strict=True):
        g.handlers[:], g.propagate, g.disabled = h, yayilim, kapali
        g.setLevel(lv)
    yargitay.sozluk_onbellegini_temizle()


@pytest.fixture
def anahtar() -> str:
    return anahtar_uret()


@pytest.fixture
def ortam(monkeypatch, anahtar) -> str:
    monkeypatch.setenv("HUKUK_TR_ANAHTARI", anahtar)
    monkeypatch.setenv("HUKUK_TR_UA_ILETISIM", "ornek@ornek.test")
    monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(MANIFESTLER))
    for ad in ("HUKUK_TR_ORTAM", "BOZMA", "HUKUK_TR_HOST", "HUKUK_TR_PORT"):
        monkeypatch.delenv(ad, raising=False)
    return anahtar


@pytest.fixture
def yetki(ortam) -> dict[str, str]:
    return {"Authorization": f"Bearer {ortam}"}


@pytest.fixture
def ag() -> SahteAg:
    return SahteAg()


@pytest.fixture
def baslat(ortam, ag, monkeypatch, saat):
    """`baslat(manifestler=...)` servisi (lifespan dahil) başlatır ve TestClient döner; test bitince kapatır."""
    yigin = contextlib.ExitStack()

    def yap(manifestler: Path = MANIFESTLER) -> TestClient:
        monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(manifestler))
        monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(manifestler, http_modulu.KOVALAR, saat))
        return yigin.enter_context(TestClient(servis.uygulama_yap(), raise_server_exceptions=False))

    yield yap
    yigin.close()


@pytest.fixture
def istemci(baslat) -> TestClient:
    return baslat()


def baslatilamaz(monkeypatch, ag, saat, manifestler: Path = MANIFESTLER) -> YapilandirmaHatasi:
    """Servis açılışta reddedilmeli: lifespan `YapilandirmaHatasi` ile düşer. Hata nesnesini döner."""
    monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(manifestler))
    monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(MANIFESTLER, http_modulu.KOVALAR, saat))
    with pytest.raises(YapilandirmaHatasi) as hata, TestClient(servis.uygulama_yap()):
        pass
    return hata.value


# --- brief: kimlik ve yönlendirme ------------------------------------------------------------------


def test_anahtarsiz_401(istemci, yetki, ortam):
    for baslik in (
        {},  # anahtar yok
        {"Authorization": "Bearer " + anahtar_uret()},  # yanlış anahtar
        {"Authorization": "Basic " + ortam},  # yanlış şema
        {"Authorization": "Bearer"},  # belirteç yok
        {"Authorization": ortam},  # şema yok
        {"Authorization": "Bearer " + ortam + "x"},  # doğru anahtarın uzantısı
        {"Authorization": "Bearer " + ortam[:-1]},  # doğru anahtarın öneki
    ):
        for yontem, yol in (("GET", "/v1/saglik"), ("POST", "/v1/aym/ara")):
            r = istemci.request(yontem, yol, headers=baslik, json=AYM_ARA)
            assert r.status_code == 401, (baslik, yol)
            assert r.json() == SABIT_401
            assert r.headers["www-authenticate"] == "Bearer"
            assert ortam not in r.text and ortam not in str(dict(r.headers))  # anahtar yanıtta yinelenmez
    assert istemci.get("/v1/saglik", headers=yetki).status_code == 200


def test_bearer_semasi_buyuk_kucuk_harf_duyarsiz(istemci, ortam):
    assert istemci.get("/v1/saglik", headers={"Authorization": f"bearer {ortam}"}).status_code == 200


def test_birden_cok_authorization_basligi_belirsiz_oldugundan_reddedilir(istemci, ortam):
    r = istemci.get("/v1/saglik", headers=[("Authorization", f"Bearer {ortam}"), ("Authorization", f"Bearer {ortam}")])
    assert r.status_code == 401


def test_anahtar_hmac_compare_digest_ile_bayt_olarak_karsilastirilir(istemci, yetki, ortam, monkeypatch):
    cagrilar = []
    gercek = servis.hmac.compare_digest

    def izle(a, b):
        cagrilar.append((type(a), type(b)))
        return gercek(a, b)

    monkeypatch.setattr(servis.hmac, "compare_digest", izle)
    assert istemci.get("/v1/saglik", headers=yetki).status_code == 200
    assert istemci.get("/v1/saglik", headers={"Authorization": "Bearer yanlis"}).status_code == 401
    assert cagrilar == [(bytes, bytes), (bytes, bytes)]


@pytest.mark.parametrize(
    ("yontem", "yol"),
    [
        ("GET", "/v1/saglik"),
        ("GET", "/yok/boyle/bir/yol"),
        ("POST", "/v1/yok_kaynak/yok_islem"),
        ("POST", "/v1/aym/yok_islem"),
        ("GET", "/v1/aym/ara"),  # yöntem uymuyor
        ("DELETE", "/v1/saglik"),
        ("POST", "/"),
    ],
)
def test_kimlik_denetimi_yonlendirmeden_once_bilinmeyen_yol_da_401(istemci, yontem, yol):
    r = istemci.request(yontem, yol)
    assert r.status_code == 401 and r.json() == SABIT_401  # 404/405 yönlendirme bilgisini sızdırmaz


def test_bilinmeyen_islem_404(istemci, yetki, ag):
    ag.yanit("bedesten", httpx.Response(500, text="x"))
    for yol in ("/v1/aym/yok_islem", "/v1/yok_kaynak/ara", "/v1/aym/getir_degil", "/v1/aym/KANARYA", "/yok", "/v1", "/v1/aym/ara/fazla"):
        r = istemci.post(yol, headers=yetki, json=AYM_ARA)
        assert r.status_code == 404, yol
        assert r.json() == SABIT_404
    # başka kaynağın işlemi bu kaynakta yok
    assert istemci.post("/v1/aym/madde_agaci", headers=yetki, json={}).status_code == 404
    assert istemci.post("/v1/bedesten/madde_agaci", headers=yetki, json={"mevzuat_id": "1"}).status_code != 404


def test_yalniz_ts_islemi_manifestte_listelenir_servis_acilir_ama_python_onu_sunmaz(istemci, yetki):
    # `bedesten.mevzuat_turleri` (Arşiv Görev 11) yalnız Cloudflare kapısındaki TS adaptöründedir; TR işçisi emekli olduğundan Python'a taşınmadı.
    # Gerçek manifest onu listeler (servis açılır: başlangıç denetimi `TS_YALNIZ_ISLEMLER`'i bilir) ama Python hizmeti bu işlemi sunmaz.
    assert ("bedesten", "mevzuat_turleri") in servis.TS_YALNIZ_ISLEMLER
    r = istemci.post("/v1/bedesten/mevzuat_turleri", headers=yetki, json={})
    assert r.status_code == 404
    assert r.json() == SABIT_404


def test_yanlis_yontem_405_sabit_govde(istemci, yetki):
    r = istemci.get("/v1/aym/ara", headers=yetki)
    assert r.status_code == 405 and r.headers["allow"] == "POST"
    assert r.json() == {"hata": {"sebep": "ayristirma", "ayrinti": "yontem_yok"}}
    assert istemci.post("/v1/saglik", headers=yetki, json={}).status_code == 405


# --- brief: kaynak durumu --------------------------------------------------------------------------


@pytest.mark.parametrize(("durum", "sebep"), [("olculecek", "kaynak_aktif_degil"), ("izin_bekliyor", "izin_bekliyor"), ("kapali", "kaynak_aktif_degil")])
def test_aktif_olmayan_kaynak_200_ve_durum_sebebi(baslat, ag, yetki, tmp_path, durum, sebep):
    istemci = baslat(manifest_dizini(tmp_path / "m", {"aym": durum_degistir(durum)}))
    for yol, govde in (("/v1/aym/ara", AYM_ARA), ("/v1/aym/getir", {"tip": "BireyselBasvuru", "uuid": "abc"}), ("/v1/aym/kanarya", None)):
        r = istemci.post(yol, headers=yetki, json=govde)
        assert r.status_code == 200
        assert r.json() == {"hata": {"sebep": sebep, "ayrinti": None, "retry_after_sn": None}}
        assert isci_cevap_dogrulayici().is_valid(r.json())
    assert ag.istekler == []  # kaynağa hiç gidilmedi
    assert istemci.get("/v1/saglik", headers=yetki).json()["kaynaklar"]["aym"]["durum"] == durum
    assert istemci.get("/v1/saglik", headers=yetki).json()["kaynaklar"]["bedesten"]["durum"] == "aktif"


def test_olculecek_kaynak_kaynak_aktif_degil(baslat, yetki, tmp_path):
    istemci = baslat(manifest_dizini(tmp_path / "m", {"yargitay": durum_degistir("olculecek")}))
    r = istemci.post("/v1/yargitay/sozluk", headers=yetki, json={"ad": "daireler"})
    assert (r.status_code, r.json()["hata"]["sebep"]) == (200, "kaynak_aktif_degil")


def test_izin_bekliyor_kaynak_izin_bekliyor(baslat, yetki, tmp_path):
    istemci = baslat(manifest_dizini(tmp_path / "m", {"resmi_gazete": durum_degistir("izin_bekliyor")}))
    r = istemci.post("/v1/resmi_gazete/fihrist", headers=yetki, json={"gun": "2026-12-18"})
    assert (r.status_code, r.json()["hata"]["sebep"]) == (200, "izin_bekliyor")
    assert istemci.post("/v1/resmi_gazete/kanarya", headers=yetki).json()["hata"]["sebep"] == "izin_bekliyor"  # kanarya da aynı kapıdan


def test_aktif_olmayan_kaynakta_gecersiz_govde_kaynak_durumunu_degistirmez(baslat, yetki, tmp_path):
    istemci = baslat(manifest_dizini(tmp_path / "m", {"aym": durum_degistir("olculecek")}))
    r = istemci.post("/v1/aym/ara", headers=yetki, content=b"{bozuk")
    assert (r.status_code, r.json()["hata"]["sebep"]) == (200, "kaynak_aktif_degil")


# --- gövde doğrulama -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "ham",
    [
        b"",
        b"{bozuk",
        b"null",
        b"[]",
        b"[1, 2]",
        b'"metin"',
        b"5",
        b"true",
        b"\xff\xfe\x00bozuk",  # geçersiz UTF-8
        b'{"tip": "BireyselBasvuru", "sorgu": NaN}',
        b'{"tip": "BireyselBasvuru", "sorgu": Infinity}',
        b"[" * 5000 + b"]" * 5000,  # aşırı iç içe
        b'{"a":' * 3000 + b"1" + b"}" * 3000,
        b"\xef\xbb\xbf{}",  # BOM
    ],
)
def test_json_nesnesi_olmayan_govde_400_sabit(istemci, yetki, ham):
    r = istemci.post("/v1/aym/ara", headers=yetki, content=ham)
    assert r.status_code == 400 and r.json() == SABIT_400


@pytest.mark.parametrize(
    "govde",
    [
        {},  # zorunlu `tip` yok
        {"tip": "BilinmeyenTip", "sorgu": "kira"},
        {"tip": "BireyselBasvuru", "sorgu": 5},
        {"tip": "BireyselBasvuru", "sorgu": "kira", "fazladan": 1},
        {"tip": "BireyselBasvuru", "boyut": "5"},
        {"tip": "BireyselBasvuru", "sayfa": 0},
        {"tip": ["BireyselBasvuru"]},
    ],
)
def test_sema_disi_govde_400_sabit(istemci, yetki, ag, govde):
    r = istemci.post("/v1/aym/ara", headers=yetki, json=govde)
    assert r.status_code == 400 and r.json() == SABIT_400
    assert ag.istekler == []  # şemayı geçemeyen gövde adaptöre ulaşmaz


def test_govde_siniri_64_kib_tam_sinirda_gecer_bir_bayt_asinca_413(istemci, yetki, ag):
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    temel = json.dumps(AYM_ARA).encode()
    tam = temel + b" " * (servis.ISTEK_GOVDE_AZAMI_BAYT - len(temel))
    assert len(tam) == 64 * 1024
    assert istemci.post("/v1/aym/ara", headers=yetki, content=tam).status_code == 200
    r = istemci.post("/v1/aym/ara", headers=yetki, content=tam + b" ")
    assert r.status_code == 413 and r.json() == SABIT_413


def test_govde_siniri_content_length_olmadan_parca_parca_gelen_gövdede_de_uygulanir(istemci, yetki):
    def parcalar():
        for _ in range(100):  # 100 × 1 KiB
            yield b" " * 1024

    r = istemci.post("/v1/aym/ara", headers=yetki, content=parcalar())  # Transfer-Encoding: chunked
    assert r.status_code == 413 and r.json() == SABIT_413


def test_yalanci_content_length_gercek_baytlara_gore_sinirlanir(istemci, yetki):
    r = istemci.post("/v1/aym/ara", headers={**yetki, "Content-Length": "10"}, content=b" " * 100)
    assert r.status_code in (400, 413)  # sunucu katmanı başlıkla gerçek uzunluğu uyuşmaz bulabilir; asla 200/500 değil
    r = istemci.post("/v1/aym/ara", headers={**yetki, "Content-Length": "abc"}, content=b"{}")
    assert r.status_code == 400 and r.json() == SABIT_400


def test_kanarya_govdesi_yok_sayilir_ama_sinir_asilirsa_413(istemci, yetki, ag):
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    assert istemci.post("/v1/aym/kanarya", headers=yetki, content=b"bozuk {{ json").status_code == 200
    assert istemci.post("/v1/aym/kanarya", headers=yetki, content=b" " * (64 * 1024 + 1)).status_code == 413


# --- sonuçlar ---------------------------------------------------------------------------------------


def test_arama_sonucu_isci_cevabi_olarak_doner_ve_semaya_uyar(istemci, yetki, ag):
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    r = istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/json")
    govde = r.json()
    assert set(govde) == {"sonuc"}
    assert isci_cevap_dogrulayici().is_valid(govde)
    arama = AramaSonucu.model_validate(govde["sonuc"])  # kapının okuyacağı tip
    assert arama.ogeler and arama.ogeler[0].kimlik.startswith("aym:BireyselBasvuru:")
    assert IsciCevabi.model_validate(govde).sonuc == arama
    (istek,) = ag.kaynak_istekleri("aym")
    assert json.loads(istek.content)["kararTipi"] == "BireyselBasvuru"


def test_belge_sonucu_isci_cevabi_olarak_doner(istemci, yetki, ag):
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_detay.json")))
    r = istemci.post("/v1/aym/getir", headers=yetki, json={"tip": "BireyselBasvuru", "uuid": UUID_B1})
    assert r.status_code == 200
    govde = r.json()
    assert isci_cevap_dogrulayici().is_valid(govde)
    belge = Belge.model_validate(govde["sonuc"])
    assert belge.mime == "text/html" and "SENTETİK ÜST KURUL KARARI" in belge.metin


def _detay_icerikli(icerik: str):
    govde = copy.deepcopy(fixture("aym", "sentetik_detay.json"))
    govde["data"][0]["icerik"] = icerik
    return govde


def test_dev_sayisal_basvurulu_icerik_500_degil_metin_olur(istemci, yetki, ag):
    """Düzeltme turu 2, I-A: kaynak gövdesindeki `&#` + 5000 basamak daha önce çıplak `ValueError` → 500 idi; artık U+FFFD'li normal metin."""
    ag.yanit("aym", json_yanit(_detay_icerikli("<p>SENTETİK a&#" + "1" * 5000 + ";b</p>")))
    r = istemci.post("/v1/aym/getir", headers=yetki, json={"tip": "BireyselBasvuru", "uuid": UUID_B1})
    assert r.status_code == 200
    govde = r.json()
    assert isci_cevap_dogrulayici().is_valid(govde)
    assert Belge.model_validate(govde["sonuc"]).metin == "SENTETİK a\ufffdb"


def test_beklenmeyen_ayristirma_istisnasi_500_degil_sozlesme_hatasi_olur(istemci, yetki, ag, monkeypatch):
    from hukuk_tr import kodlama

    def patlar(self, veri):
        raise ValueError("GIZLI-ICERIK")

    monkeypatch.setattr(kodlama._MetinAyrisici, "feed", patlar)
    ag.yanit("aym", json_yanit(_detay_icerikli("<p>SENTETİK x</p>")))
    r = istemci.post("/v1/aym/getir", headers=yetki, json={"tip": "BireyselBasvuru", "uuid": UUID_B1})
    assert r.status_code == 200 and isci_cevap_dogrulayici().is_valid(r.json())
    assert r.json()["hata"]["sebep"] == "ayristirma" and r.json()["hata"]["ayrinti"] == "html_ayristirilamadi"
    assert "GIZLI" not in r.text


def test_yargitay_sozluk_sozluk_anahtariyla_sarilir(istemci, yetki, ag):
    ag.yanit("yargitay", json_yanit(fixture("yargitay", "sentetik_mahkeme_turleri.json")))
    r = istemci.post("/v1/yargitay/sozluk", headers=yetki, json={"ad": "mahkeme-turleri"})
    assert r.status_code == 200
    govde = r.json()
    assert isci_cevap_dogrulayici().is_valid(govde)
    assert set(govde["sonuc"]) == {"sozluk"}
    assert govde["sonuc"]["sozluk"]["İş Mahkemesi"] == "00000000-0000-4000-8000-0000000000e1"
    assert all(isinstance(k, str) and isinstance(v, str) for k, v in govde["sonuc"]["sozluk"].items())


def test_adaptor_hatasi_200_ve_hata_govdesi_semaya_uyar(istemci, yetki, ag):
    ag.yanit("aym", httpx.Response(429, text="cok fazla istek", headers={"Retry-After": "300"}))
    r = istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r.status_code == 200
    govde = r.json()
    assert govde == {"hata": {"sebep": "hiz_siniri", "ayrinti": "HTTP 429", "retry_after_sn": 300}}
    assert isci_cevap_dogrulayici().is_valid(govde)
    assert IsciCevabi.model_validate(govde).hata.sebep == "hiz_siniri"
    # devre kesici açıldı: ikinci istek kaynağa gitmeden aynı sebeple döner
    r2 = istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r2.status_code == 200 and r2.json()["hata"]["sebep"] == "hiz_siniri" and r2.json()["hata"]["ayrinti"] == "devre_acik"
    assert len(ag.kaynak_istekleri("aym")) == 1


@pytest.mark.parametrize(
    ("yanit", "sebep"),
    [
        (httpx.Response(403, text='<div data-sitekey="x"></div>'), "insan_dogrulamasi"),
        (httpx.Response(500, text="hata"), "http_500"),
        (httpx.Response(200, text="<html>json degil</html>", headers={"content-type": "text/html"}), "ayristirma"),
    ],
)
def test_kaynak_hatalari_200_hata_zarfi_olur_sonuc_yok_degil(istemci, yetki, ag, yanit, sebep):
    ag.yanit("aym", yanit)
    r = istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r.status_code == 200 and "sonuc" not in r.json()
    assert r.json()["hata"]["sebep"] == sebep
    assert isci_cevap_dogrulayici().is_valid(r.json())


def test_adaptorun_kendi_dogrulamasi_da_hata_zarfi_olarak_doner(istemci, yetki, ag):
    r = istemci.post("/v1/resmi_gazete/fihrist", headers=yetki, json={"gun": "2999-01-01"})  # şemayı geçer, gelecekte: adaptör reddeder
    assert r.status_code == 200
    assert r.json()["hata"] == {"sebep": "ayristirma", "ayrinti": "gecersiz_tarih", "retry_after_sn": None}
    assert ag.istekler == []


# --- tarih dönüşümü ---------------------------------------------------------------------------------


def test_tarih_metinleri_date_olarak_adaptore_gecer(baslat, yetki, monkeypatch):
    alinan = {}

    async def ara(istemci, *, phrase: str | None = None, turler: list[str], tarih_bas: date | str | None = None,
                  tarih_bit: date | str | None = None, boyut: int = 10) -> AramaSonucu:
        alinan.update(phrase=phrase, turler=turler, tarih_bas=tarih_bas, tarih_bit=tarih_bit, boyut=boyut)
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setitem(bedesten.islemler, "ara", ara)
    istemci = baslat()
    r = istemci.post(
        "/v1/bedesten/ara",
        headers=yetki,
        json={"phrase": "kira", "turler": ["YARGITAYKARARI"], "tarih_bas": "2025-01-31", "tarih_bit": "2025-12-31", "boyut": 5},
    )
    assert r.status_code == 200 and r.json() == {"sonuc": {"ogeler": [], "toplam": 0, "uyarilar": []}}
    assert alinan == {
        "phrase": "kira",
        "turler": ["YARGITAYKARARI"],
        "tarih_bas": date(2025, 1, 31),
        "tarih_bit": date(2025, 12, 31),
        "boyut": 5,
    }
    assert type(alinan["tarih_bas"]) is date  # datetime değil


# --- kanarya ----------------------------------------------------------------------------------------


def test_kanarya_manifest_govdesiyle_cagrilir(baslat, yetki, monkeypatch):
    cagrilar = []

    async def kanarya(istemci, govde: dict) -> AramaSonucu:
        cagrilar.append((istemci, copy.deepcopy(govde)))  # girişteki hal
        govde["kirlet"] = ["kalici"]  # manifestin kendi nesnesi değişmemeli
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setattr(aym, "kanarya", kanarya)
    istemci = baslat()
    manifest = manifest_yukle(MANIFESTLER / "aym.yaml")
    for _ in range(2):
        r = istemci.post("/v1/aym/kanarya", headers=yetki)
        assert r.status_code == 200 and r.json() == {"sonuc": {"ogeler": [], "toplam": 0, "uyarilar": []}}
    assert len(cagrilar) == 2
    for kullanilan_istemci, govde in cagrilar:
        assert kullanilan_istemci is kayit._ISTEMCILER["aym"]
        assert govde == manifest.kanarya.govde == {"tip": "BireyselBasvuru", "sorgu": "kira", "boyut": 3}  # her çağrıda manifestin temiz kopyası
    assert manifest.kanarya.govde == {"tip": "BireyselBasvuru", "sorgu": "kira", "boyut": 3}


def test_kanarya_gercek_adaptorle_manifestteki_sorguyu_kaynaga_gonderir(istemci, yetki, ag):
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    r = istemci.post("/v1/aym/kanarya", headers=yetki)
    assert r.status_code == 200 and isci_cevap_dogrulayici().is_valid(r.json())
    (istek,) = ag.kaynak_istekleri("aym")
    gonderilen = json.loads(istek.content)
    assert gonderilen["kararTipi"] == "BireyselBasvuru" and gonderilen["size"] == 3 and "kira" in json.dumps(gonderilen)


def test_kanarya_tarih_metnini_adaptorun_kendi_kanaryasi_cevirir(istemci, yetki, ag):
    htm = (Path(__file__).parent / "fixtures" / "rg" / "sentetik_fihrist_20261218.htm").read_bytes()  # windows-1254 baytları
    ag.yanit("resmi_gazete", httpx.Response(200, content=htm, headers={"content-type": "text/html; charset=windows-1254"}))
    r = istemci.post("/v1/resmi_gazete/kanarya", headers=yetki)
    assert r.status_code == 200 and "sonuc" in r.json() and isci_cevap_dogrulayici().is_valid(r.json())
    (istek,) = ag.kaynak_istekleri("resmi_gazete")
    assert str(istek.url).endswith("/eskiler/2026/12/20261218.htm")  # manifestteki "2026-12-18" metni date'e çevrilip adrese işlendi


# --- sonuç tipi ve iç hata ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("islem", "govde", "yanlis"),
    [
        ("ara", AYM_ARA, Belge(mime="text/plain", metin="x", ham_sha256="0" * 64)),  # arama Belge döndü
        ("getir", {"tip": "BireyselBasvuru", "uuid": UUID_B1}, AramaSonucu(ogeler=[], toplam=0)),  # getir arama döndü
        ("ara", AYM_ARA, {"serbest": "nesne"}),
        ("ara", AYM_ARA, None),
        ("ara", AYM_ARA, "metin"),
    ],
)
def test_sonuc_tipi_islemin_donus_tipine_uymazsa_500_sabit(baslat, yetki, monkeypatch, caplog, islem, govde, yanlis):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    annot = aym.islemler[islem].__annotations__["return"]

    async def sahte(istemci, **kw) -> annot:
        return yanlis

    monkeypatch.setitem(aym.islemler, islem, sahte)
    istemci = baslat()
    r = istemci.post(f"/v1/aym/{islem}", headers=yetki, json=govde)
    assert r.status_code == 500 and r.json() == SABIT_500
    cevap = [json.loads(k.getMessage()) for k in caplog.records if k.name == "hukuk_tr" and '"cevap"' in k.getMessage()]
    assert cevap[-1]["istisna"] == "_SonucTipiHatasi" and cevap[-1]["durum"] == "hata"


@pytest.mark.parametrize("yanlis", [{"a": 1}, {1: "x"}, {"a": None}, [("a", "b")], "metin"])
def test_sozluk_str_str_sozlugu_degilse_500(baslat, yetki, monkeypatch, yanlis):
    async def sozluk(istemci, *, ad: str) -> dict[str, str]:
        return yanlis

    monkeypatch.setitem(yargitay.islemler, "sozluk", sozluk)
    r = baslat().post("/v1/yargitay/sozluk", headers=yetki, json={"ad": "daireler"})
    assert r.status_code == 500 and r.json() == SABIT_500


def test_adaptor_baska_istisna_firlatirsa_500_sabit_ve_yalniz_sinif_adi_yazilir(baslat, yetki, monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    gizli = "zq" + uuid.uuid4().hex[:8]

    async def ara(istemci, **kw) -> AramaSonucu:
        raise RuntimeError(f"sorgu metni: {gizli}")

    monkeypatch.setitem(aym.islemler, "ara", ara)
    r = baslat().post("/v1/aym/ara", headers=yetki, json={**AYM_ARA, "sorgu": gizli})
    assert r.status_code == 500 and r.json() == SABIT_500
    assert gizli not in r.text and gizli not in caplog.text
    (satir,) = [json.loads(k.getMessage()) for k in caplog.records if k.name == "hukuk_tr" and '"cevap"' in k.getMessage()]
    assert (satir["istisna"], satir["durum"], satir["sebep"]) == ("RuntimeError", "hata", "http_500")
    assert not any(k.exc_info for k in caplog.records)  # yığın izi yazılmaz


def test_adaptorun_beklenmedik_hatasi_sonraki_istekleri_bozmaz(baslat, yetki, ag, monkeypatch):
    gercek = aym.islemler["ara"]
    sayac = {"n": 0}

    async def kirilgan(istemci, **kw) -> AramaSonucu:
        sayac["n"] += 1
        if sayac["n"] == 1:
            raise ValueError("kirildi")
        return await gercek(istemci, **kw)

    monkeypatch.setitem(aym.islemler, "ara", kirilgan)
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    istemci = baslat()
    assert istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA).status_code == 500
    assert istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA).status_code == 200


@pytest.mark.parametrize("deger", ["2026/1\n", "2026-1\r\n"])
def test_desende_sondaki_satir_sonu_400_adaptore_gitmez(baslat, yetki, ag, deger):
    """Python `re`'de `$` sondaki `\\n`'den önce de eşleşirdi; işçi doğrulayıcısı ECMA anlamıyla uygular (400, kaynağa istek yok)."""
    istemci = baslat()
    r = istemci.post("/v1/aym/ara", headers=yetki, json={"tip": "NormDenetimi", "esas_no": deger})
    assert r.status_code == 400 and r.json() == SABIT_400
    assert ag.kaynak_istekleri("aym") == []
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_norm_arama.json")))
    assert istemci.post("/v1/aym/ara", headers=yetki, json={"tip": "NormDenetimi", "esas_no": deger.strip()}).status_code == 200


# --- sunucu tarafı işlem süre sınırı --------------------------------------------------------------


def test_islem_suresi_kaynak_istek_sinirindan_uzundur():
    assert servis.ISLEM_ZAMAN_ASIMI_SN == 45.0
    assert servis.ISLEM_ZAMAN_ASIMI_SN > http_modulu.ZAMAN_ASIMI_SN  # tek istek 20 sn; çok istekli işlem ve kova beklemesi için pay


def test_yavas_adaptor_zaman_asimi_200_ve_iptal_edilir(baslat, yetki, monkeypatch, caplog):
    """Süre sınırı aşılınca 500 değil, normal `IsciCevabi.hata` (`zaman_asimi`/`islem_suresi`) döner; adaptör iptal edilir."""
    caplog.set_level(logging.DEBUG)
    monkeypatch.setattr(servis, "ISLEM_ZAMAN_ASIMI_SN", 0.05)
    durum = {"basladi": False, "bitti": False, "iptal": False}

    async def yavas(istemci, **kw) -> AramaSonucu:
        durum["basladi"] = True
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            durum["iptal"] = True
            raise
        durum["bitti"] = True
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setitem(aym.islemler, "ara", yavas)
    r = baslat().post("/v1/aym/ara", headers=yetki, json={**AYM_ARA, "sorgu": "gizlisorguifadesi"})
    assert r.status_code == 200
    assert r.json() == {"hata": {"sebep": "zaman_asimi", "ayrinti": "islem_suresi", "retry_after_sn": None}}
    isci_cevap_dogrulayici().validate(r.json())  # sözleşmeye uyar
    assert durum == {"basladi": True, "bitti": False, "iptal": True}
    (satir,) = [json.loads(k.getMessage()) for k in caplog.records if k.name == "hukuk_tr" and '"cevap"' in k.getMessage()]
    assert (satir["durum"], satir["sebep"]) == ("hata", "zaman_asimi") and "istisna" not in satir
    assert "gizlisorguifadesi" not in caplog.text and "gizlisorguifadesi" not in r.text


def test_zaman_asimindan_sonra_servis_calismaya_devam_eder(baslat, yetki, ag, monkeypatch):
    gercek = aym.islemler["ara"]
    sayac = {"n": 0}

    async def once_yavas(istemci, **kw) -> AramaSonucu:
        sayac["n"] += 1
        if sayac["n"] == 1:
            await asyncio.sleep(30)
        return await gercek(istemci, **kw)

    monkeypatch.setattr(servis, "ISLEM_ZAMAN_ASIMI_SN", 0.05)
    monkeypatch.setitem(aym.islemler, "ara", once_yavas)
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    istemci = baslat()
    ilk = istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert ilk.status_code == 200 and ilk.json()["hata"]["sebep"] == "zaman_asimi"
    monkeypatch.setattr(servis, "ISLEM_ZAMAN_ASIMI_SN", 45.0)
    ikinci = istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert ikinci.status_code == 200 and "sonuc" in ikinci.json()


def _havuzu_tut(kodlama_modulu):
    """HTML ayrıştırma yürütücüsünün BÜTÜN iş parçacıklarını meşgul eder (kuyruk dolu durumu); `(serbest_birak, tutucular)` döner."""
    serbest = threading.Event()
    havuz = kodlama_modulu.HTML_YURUTUCU._havuz_al()
    tutucular = [havuz.submit(serbest.wait, 30) for _ in range(kodlama_modulu.HTML_AYRISTIRMA_IS_PARCACIGI)]
    return serbest, tutucular, havuz


def test_ayristirma_havuzu_doluyken_kuyruk_beklemesi_zaman_asimi_olur_ve_is_hic_baslamaz(baslat, yetki, monkeypatch):
    """I1/I2: ayrıştırma havuzu doluysa iş kuyrukta beklerken çağıranın 45 sn'lik sınırı (burada 0,1 sn) dolar → `zaman_asimi`; iş iptal
    edilir ve HAVUZ BOŞALINCA BİLE BAŞLAMAZ (zaman aşımından sonra eşzamanlı CPU işi sınırda kalır)."""
    from hukuk_tr import kodlama

    monkeypatch.setattr(servis, "ISLEM_ZAMAN_ASIMI_SN", 0.1)
    baslayanlar: list[int] = []
    gercek = kodlama._metne
    monkeypatch.setattr(kodlama, "_metne", lambda *a, **k: baslayanlar.append(1) or gercek(*a, **k))

    async def ara(istemci, **kw) -> AramaSonucu:
        await kodlama.html_metne_asenkron("<p>x</p>")
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setitem(aym.islemler, "ara", ara)
    serbest, tutucular, havuz = _havuzu_tut(kodlama)
    try:
        r = baslat().post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
        assert r.status_code == 200
        assert r.json() == {"hata": {"sebep": "zaman_asimi", "ayrinti": "islem_suresi", "retry_after_sn": None}}
    finally:
        serbest.set()
    for t in tutucular:
        t.result(timeout=5)
    havuz.submit(lambda: None).result(timeout=5)  # kuyruk FIFO: iptal edilmiş iş bu noktadan önce çıkarıldı
    assert baslayanlar == []


def test_zaman_asimindan_sonra_havuz_kullanilabilir_kalir(baslat, yetki, monkeypatch):
    from hukuk_tr import kodlama

    monkeypatch.setattr(servis, "ISLEM_ZAMAN_ASIMI_SN", 0.1)

    async def ara(istemci, **kw) -> AramaSonucu:
        await kodlama.html_metne_asenkron("<p>x</p>")
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setitem(aym.islemler, "ara", ara)
    serbest, tutucular, _ = _havuzu_tut(kodlama)
    istemci = baslat()
    try:
        assert istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA).json()["hata"]["sebep"] == "zaman_asimi"
    finally:
        serbest.set()
    for t in tutucular:
        t.result(timeout=5)
    monkeypatch.setattr(servis, "ISLEM_ZAMAN_ASIMI_SN", 45.0)
    assert "sonuc" in istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA).json()


def test_lifespan_kapanisinda_ayristirma_yurutuculeri_kapatilir(ortam, ag, monkeypatch, saat):
    """Kapanışta sürmekte olan ayrıştırma işleri iptal işaretçisini görür (iş parçacığı kapanışı geciktirmez), kuyruktakiler atılır."""
    from hukuk_tr import yurutucu

    cagrilar: list[int] = []
    monkeypatch.setattr(yurutucu, "hepsini_kapat", lambda: cagrilar.append(1))
    monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(MANIFESTLER, http_modulu.KOVALAR, saat))
    with TestClient(servis.uygulama_yap(), raise_server_exceptions=False):
        assert cagrilar == []
    assert cagrilar == [1]


def test_kanarya_da_sure_sinirina_tabidir(baslat, yetki, monkeypatch):
    monkeypatch.setattr(servis, "ISLEM_ZAMAN_ASIMI_SN", 0.05)

    async def yavas_kanarya(istemci, govde) -> AramaSonucu:
        await asyncio.sleep(30)
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setattr(aym, "kanarya", yavas_kanarya)
    r = baslat().post("/v1/aym/kanarya", headers=yetki)
    assert r.status_code == 200 and r.json()["hata"]["sebep"] == "zaman_asimi"


def test_adaptorun_kendi_timeout_hatasi_sure_sinirina_cevrilmez_500(baslat, yetki, monkeypatch):
    """Yalnız sunucunun kendi sınırı `zaman_asimi` olur: adaptörün fırlattığı çıplak `TimeoutError` hâlâ yakalanmamış istisnadır (500)."""

    async def ara(istemci, **kw) -> AramaSonucu:
        raise TimeoutError("adaptörün kendi hatası")

    monkeypatch.setitem(aym.islemler, "ara", ara)
    r = baslat().post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r.status_code == 500 and r.json() == SABIT_500


def test_sure_sinirindan_once_biten_cagri_etkilenmez(baslat, yetki, ag):
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    r = baslat().post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r.status_code == 200 and "sonuc" in r.json()


# --- sağlık -----------------------------------------------------------------------------------------


def test_saglik_bicimi_ve_devre_durumu(istemci, yetki):
    govde = istemci.get("/v1/saglik", headers=yetki).json()
    assert set(govde) == {"surum", "kaynaklar"} and govde["surum"] == http_modulu.surum()
    assert set(govde["kaynaklar"]) == set(KAYNAKLAR)
    assert all(v == {"durum": "aktif", "devre": "kapali"} for v in govde["kaynaklar"].values())

    http_modulu.KOVALAR.ac("cumhurbaskanligi", "hiz_siniri", 120)  # resmi_gazete ve mevzuat_gov aynı kovada
    kaynaklar = istemci.get("/v1/saglik", headers=yetki).json()["kaynaklar"]
    assert kaynaklar["resmi_gazete"] == {"durum": "aktif", "devre": "acik", "acan_sebep": "hiz_siniri"}
    assert kaynaklar["mevzuat_gov"] == kaynaklar["resmi_gazete"]
    assert kaynaklar["aym"] == {"durum": "aktif", "devre": "kapali"}  # başka kova etkilenmez
    assert "acan_sebep" not in kaynaklar["bedesten"]


def test_saglik_devre_sure_dolunca_kapanir(istemci, yetki, saat):
    http_modulu.KOVALAR.ac("aym", "baglanti_kesildi", 1800)
    assert istemci.get("/v1/saglik", headers=yetki).json()["kaynaklar"]["aym"]["acan_sebep"] == "baglanti_kesildi"
    saat.t += 1801
    assert istemci.get("/v1/saglik", headers=yetki).json()["kaynaklar"]["aym"] == {"durum": "aktif", "devre": "kapali"}


# --- başlangıç denetimleri ----------------------------------------------------------------------------


def test_anahtar_yoksa_servis_acilmaz_ve_ileti_anahtarsiz(monkeypatch, ag, saat, ortam):
    monkeypatch.delenv("HUKUK_TR_ANAHTARI")
    hata = baslatilamaz(monkeypatch, ag, saat)
    assert "HUKUK_TR_ANAHTARI" in str(hata)


@pytest.mark.parametrize("kisa", ["kisa-anahtar", "x" * 31, "0123456789"])
def test_kisa_anahtar_servisi_acmaz_ve_anahtari_yazmaz(monkeypatch, ag, saat, ortam, kisa):
    monkeypatch.setenv("HUKUK_TR_ANAHTARI", kisa)
    hata = baslatilamaz(monkeypatch, ag, saat)
    assert "en az 32 bayt" in str(hata) and kisa not in str(hata) and f"{len(kisa)} bayt" not in str(hata)


def test_32_bayt_anahtar_kabul_edilir(monkeypatch, ag, saat, ortam, baslat):
    monkeypatch.setenv("HUKUK_TR_ANAHTARI", "k" * 32)
    assert baslat().get("/v1/saglik", headers={"Authorization": "Bearer " + "k" * 32}).status_code == 200


@pytest.mark.parametrize("bozuk", ["iki kelime " + "x" * 40, "satir\nsonu" + "x" * 40, "türkçe-" + "x" * 40])
def test_anahtar_yazdirilabilir_ascii_olmali(monkeypatch, ag, saat, ortam, bozuk):
    monkeypatch.setenv("HUKUK_TR_ANAHTARI", bozuk)
    hata = baslatilamaz(monkeypatch, ag, saat)
    assert "yazdırılabilir ASCII" in str(hata) and "xxxx" not in str(hata)


def test_ua_iletisimi_yoksa_servis_acilmaz(monkeypatch, ag, saat, ortam):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM")
    assert "HUKUK_TR_UA_ILETISIM" in str(baslatilamaz(monkeypatch, ag, saat))


@pytest.mark.parametrize("ortam_degeri", ["test", "Uretim", "prod", "kabul2"])
def test_gecersiz_ortam_servisi_acmaz(monkeypatch, ag, saat, ortam, ortam_degeri):
    monkeypatch.setenv("HUKUK_TR_ORTAM", ortam_degeri)
    assert "HUKUK_TR_ORTAM" in str(baslatilamaz(monkeypatch, ag, saat))


@pytest.mark.parametrize("port", ["0", "70000", "abc", "-1", "80.5"])
def test_gecersiz_port_servisi_acmaz(monkeypatch, ag, saat, ortam, port):
    monkeypatch.setenv("HUKUK_TR_PORT", port)
    assert "HUKUK_TR_PORT" in str(baslatilamaz(monkeypatch, ag, saat))


def test_ortam_degiskenleri_yoksa_varsayilanlar_uretim_ve_8787():
    assert servis.port_oku() == 8787 and servis.host_oku() == "127.0.0.1" and servis.ortam_oku() == "uretim"


@pytest.mark.parametrize(
    ("degisiklik", "kod"),
    [
        (degistir("robots: izinli", "robots: yasak"), "[robots]"),
        (degistir("robots: izinli", "robots: bilinmiyor"), "[robots]"),
        (degistir("kosullar: izinli", "kosullar: bilinmiyor"), "[kosullar]"),
        (degistir("egress: tr", "egress: olculecek"), "[egress]"),
        (degistir('  elle_dogrulandi: "2026-12-21"', "  elle_dogrulandi: null"), "[kanarya]"),
    ],
)
def test_politika_ihlali_olan_aktif_manifest_servisi_acmaz(monkeypatch, ag, saat, ortam, tmp_path, degisiklik, kod):
    dizin = manifest_dizini(tmp_path / "m", {"yargitay": degisiklik})
    hata = baslatilamaz(monkeypatch, ag, saat, dizin)
    assert "yargitay" in str(hata) and kod in str(hata)


def test_politika_ihlali_aktif_olmayan_manifestte_servisi_durdurmaz(baslat, yetki, tmp_path):
    dizin = manifest_dizini(tmp_path / "m", {"yargitay": lambda m: durum_degistir("olculecek")(degistir("robots: izinli", "robots: yasak")(m))})
    assert baslat(dizin).get("/v1/saglik", headers=yetki).status_code == 200  # politika yalnız aktif manifestlerde zorunlu


def test_kova_hiz_uyusmazligi_servisi_acmaz(monkeypatch, ag, saat, ortam, tmp_path):
    dizin = manifest_dizini(tmp_path / "m", {"mevzuat_gov": degistir("hiz: { istek: 1, saniye: 3, eszamanli: 1 }", "hiz: { istek: 1, saniye: 2, eszamanli: 1 }")})
    hata = baslatilamaz(monkeypatch, ag, saat, dizin)
    assert "[kova_hiz]" in str(hata) and "mevzuat_gov" in str(hata)


def test_onay_dosyasi_olan_gri_kaynak_aktif_olabilir_ama_dosya_yoksa_acilmaz(monkeypatch, ag, saat, ortam, tmp_path):
    dizin = manifest_dizini(tmp_path / "m", {"aym": lambda m: degistir("kosullar: izinli", "kosullar: bilinmiyor")(m)})
    izinler = tmp_path / "izinler"
    izinler.mkdir()
    # Hermetik: gerçek `docs/izinler` kullanılmaz (aym'in kullanıcı onayı artık orada var); önce boş onay dizini, sonra onay dosyası.
    monkeypatch.setattr(servis, "_izinler_dizini", lambda: izinler)
    assert "[kosullar]" in str(baslatilamaz(monkeypatch, ag, saat, dizin))
    (izinler / "aym-2026-12-19.md").write_text(
        '---\nkaynak: aym\nkarar: onaylandi\nkarar_veren: kullanici\nkarar_tarihi: "2026-12-19"\nrobots: izinli\nkosullar: bilinmiyor\n---\n# kullanıcı onayı\n',
        encoding="utf-8",
    )
    monkeypatch.setattr(servis, "_izinler_dizini", lambda: izinler)
    monkeypatch.setenv("HUKUK_TR_KAYNAKLAR", str(dizin))
    monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(dizin, http_modulu.KOVALAR, saat))
    with TestClient(servis.uygulama_yap()) as c:
        assert c.get("/v1/saglik", headers={"Authorization": f"Bearer {ortam}"}).status_code == 200


def test_manifesti_olan_ama_adaptoru_olmayan_kaynak_servisi_acmaz(monkeypatch, ag, saat, ortam, tmp_path):
    kopya = (MANIFESTLER / "aym.yaml").read_text(encoding="utf-8").replace("kimlik: aym", "kimlik: adaptorsuz")
    dizin = manifest_dizini(tmp_path / "m", eklenecek={"adaptorsuz": kopya})
    hata = baslatilamaz(monkeypatch, ag, saat, dizin)
    assert "[adaptor_yok]" in str(hata) and "adaptorsuz" in str(hata)


def test_adaptoru_olan_ama_manifesti_olmayan_kaynak_servisi_acmaz(monkeypatch, ag, saat, ortam, tmp_path):
    dizin = manifest_dizini(tmp_path / "m")
    (dizin / "aym.yaml").unlink()
    hata = baslatilamaz(monkeypatch, ag, saat, dizin)
    assert "[manifest_yok]" in str(hata) and "aym" in str(hata)


def test_manifest_islemi_adaptorde_yoksa_servis_acilmaz(monkeypatch, ag, saat, ortam, tmp_path):
    dizin = manifest_dizini(tmp_path / "m", {"aym": degistir("  - getir\n", "  - getir\n  - uydurma_islem\n")})
    hata = baslatilamaz(monkeypatch, ag, saat, dizin)
    assert "[islem_yok]" in str(hata) and "aym.uydurma_islem" in str(hata)


def test_islemin_govde_semasi_yoksa_servis_acilmaz(monkeypatch, ag, saat, ortam, tmp_path):
    async def yeni(istemci) -> AramaSonucu:
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setitem(aym.islemler, "yeni_islem", yeni)
    dizin = manifest_dizini(tmp_path / "m", {"aym": degistir("  - getir\n", "  - getir\n  - yeni_islem\n")})
    hata = baslatilamaz(monkeypatch, ag, saat, dizin)
    assert "[sema_yok]" in str(hata) and "aym.yeni_islem" in str(hata)


def test_ayrilmis_kanarya_islem_adi_manifestte_kullanilamaz(monkeypatch, ag, saat, ortam, tmp_path):
    async def kanarya_islemi(istemci) -> AramaSonucu:
        return AramaSonucu(ogeler=[], toplam=0)

    monkeypatch.setitem(aym.islemler, "kanarya", kanarya_islemi)
    dizin = manifest_dizini(tmp_path / "m", {"aym": degistir("  - getir\n", "  - getir\n  - kanarya\n")})
    assert "[ayrilmis_islem]" in str(baslatilamaz(monkeypatch, ag, saat, dizin))


@pytest.mark.parametrize("donus", [int, dict, "dict[str, int]", None])
def test_desteklenmeyen_donus_tipi_servisi_acmaz(monkeypatch, ag, saat, ortam, donus):
    async def ara(istemci, **kw): ...

    ara.__annotations__["return"] = donus
    monkeypatch.setitem(aym.islemler, "ara", ara)
    assert "[donus_tipi]" in str(baslatilamaz(monkeypatch, ag, saat))


def test_entry_point_yuklenemezse_servis_acilmaz(monkeypatch, ag, saat, ortam):
    def patla():
        raise RuntimeError("adaptör girişi yüklenemedi: bedesten (ImportError)")

    monkeypatch.setattr(kayit, "entry_pointleri_yukle", patla)
    assert "adaptör girişi yüklenemedi" in str(baslatilamaz(monkeypatch, ag, saat))


def test_baslangic_hatalari_tek_iletide_toplanir(monkeypatch, ag, saat, ortam):
    monkeypatch.delenv("HUKUK_TR_UA_ILETISIM")
    monkeypatch.setenv("HUKUK_TR_ANAHTARI", "kisa")
    monkeypatch.setenv("HUKUK_TR_ORTAM", "yanlis")
    ileti = str(baslatilamaz(monkeypatch, ag, saat))
    assert "HUKUK_TR_ANAHTARI" in ileti and "HUKUK_TR_UA_ILETISIM" in ileti and "HUKUK_TR_ORTAM" in ileti and "kisa" not in ileti.replace("çok kısa", "")


def test_lifespan_calismadan_istek_hicbir_sey_sunmaz(ortam):
    istemci = TestClient(servis.uygulama_yap(), raise_server_exceptions=False)  # bağlam yöneticisi yok: lifespan çalışmaz
    r = istemci.get("/v1/saglik", headers={"Authorization": f"Bearer {ortam}"})
    assert r.status_code == 503 and r.json()["hata"]["ayrinti"] == "baslatilmadi"


def test_icerik_aktarmak_ortam_degiskenlerine_bakmaz_denetim_lifespandadir():
    temiz = {k: v for k, v in os.environ.items() if not k.startswith("HUKUK_TR_") and k != "BOZMA"}
    s = subprocess.run(
        [sys.executable, "-W", "ignore", "-c", "import hukuk_tr.servis as s; print(callable(s.app))"],
        env=temiz, capture_output=True, text=True, encoding="utf-8", timeout=120,
    )
    assert s.returncode == 0 and s.stdout.strip() == "True", s.stderr[-1000:]  # anahtarsız da içe aktarılır; açılışta reddeder


def test_servis_main_anahtarsiz_acilmaz_ve_anlasilir_ileti_yazar(monkeypatch, capsys, ortam):
    monkeypatch.delenv("HUKUK_TR_ANAHTARI")
    kod = servis.main([servis.EMEKLI_BAYRAGI])
    err = capsys.readouterr().err
    assert kod == 2 and "hukuk-tr başlatılamadı" in err and "HUKUK_TR_ANAHTARI" in err and "secrets.token_urlsafe(48)" in err


def test_servis_belgesi_emekli_notuyla_baslar():
    """TR işçisi emekli (Cloudflare-only mimari): modül belgesi ilk satırlarda bunu söyler (son inceleme 4/5 M-13)."""
    ilk = "\n".join(servis.__doc__.splitlines()[:6])
    assert "EMEKLİ" in ilk and "Cloudflare" in ilk


def test_servis_main_emekli_bayragi_olmadan_acilmaz(monkeypatch, capsys, ortam):
    """Geçerli yapılandırma olsa bile bayraksız `hukuk-tr` açılmaz: denetim ve sunucu başlatılmaz, anlaşılır bir iletiyle çıkılır."""
    kurulan = []
    monkeypatch.setattr(servis.uvicorn, "Server", lambda *a, **k: kurulan.append("kuruldu"))
    monkeypatch.setattr(servis, "baslangic_denetimi", lambda *a, **k: kurulan.append("denetim"))
    kod = servis.main([])
    err = capsys.readouterr().err
    assert kod == 2 and kurulan == []
    assert "EMEKLİ" in err and servis.EMEKLI_BAYRAGI in err and "Cloudflare" in err
    assert os.environ["HUKUK_TR_ANAHTARI"] not in err  # anahtar iletide yok


def test_servis_main_emekli_bayragiyla_uyari_yazar_ve_acilir(monkeypatch, capsys, ortam, ag, saat):
    monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(MANIFESTLER, http_modulu.KOVALAR, saat))
    baslatilan = []

    class SahteSunucu:
        def __init__(self, yapilandirma):
            baslatilan.append(yapilandirma)

        def run(self):
            baslatilan.append("calisti")

    monkeypatch.setattr(servis.uvicorn, "Server", SahteSunucu)
    assert servis.main([servis.EMEKLI_BAYRAGI]) == 0
    err = capsys.readouterr().err
    assert baslatilan[1] == "calisti" and "EMEKLİ" in err  # açılsa da her başlatmada uyarı yazılır


def test_servis_main_yardim_emekli_bayragini_belgeler(capsys):
    with pytest.raises(SystemExit):
        servis.main(["--help"])
    cikti = " ".join(capsys.readouterr().out.split())
    assert servis.EMEKLI_BAYRAGI in cikti and "EMEKLİ" in cikti


def test_servis_main_yardim_yazar_ve_anahtar_istemez(monkeypatch, capsys):
    monkeypatch.delenv("HUKUK_TR_ANAHTARI", raising=False)
    with pytest.raises(SystemExit) as cikis:
        servis.main(["--help"])
    assert cikis.value.code == 0
    cikti = capsys.readouterr().out
    for ad in ("HUKUK_TR_ANAHTARI", "HUKUK_TR_UA_ILETISIM", "HUKUK_TR_HOST", "HUKUK_TR_PORT", "HUKUK_TR_ORTAM"):
        assert ad in cikti


def test_servis_main_gecerli_yapilandirmada_uvicorn_sunucusunu_baslatir(monkeypatch, ortam, ag, saat):
    monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(MANIFESTLER, http_modulu.KOVALAR, saat))
    baslatilan = []

    class SahteSunucu:
        def __init__(self, yapilandirma):
            baslatilan.append(yapilandirma)

        def run(self):
            baslatilan.append("calisti")

    monkeypatch.setattr(servis.uvicorn, "Server", SahteSunucu)
    assert servis.main([servis.EMEKLI_BAYRAGI]) == 0
    assert baslatilan[1] == "calisti" and baslatilan[0].access_log is False


def test_dogrudan_calistirma_stdlib_http_modulunu_golgelemeden_kapanir():
    kaynak = Path(servis.__file__)
    sonuc = subprocess.run(
        [sys.executable, str(kaynak)], capture_output=True, text=True, encoding="utf-8", timeout=60,
        env={**os.environ, "PYTHONIOENCODING": "utf-8"},
    )
    assert sonuc.returncode != 0
    assert "python -m hukuk_tr.servis" in sonuc.stderr and "gölgeler" in sonuc.stderr


# --- bağlanma ve uvicorn yapılandırması ---------------------------------------------------------------


def test_uvicorn_yapilandirmasi_loopback_8787_ve_erisim_gunlugu_kapali(monkeypatch, ortam, caplog):
    caplog.set_level(logging.DEBUG)
    yap = servis.sunucu_yapilandirmasi()
    assert (yap.host, yap.port, yap.access_log) == ("127.0.0.1", 8787, False)
    assert yap.proxy_headers is False and yap.server_header is False
    assert not [k for k in caplog.records if k.name == "hukuk_tr"]  # loopback: uyarı yok


@pytest.mark.parametrize("host", ["0.0.0.0", "192.168.1.20", "::", "ornek.test", "10.0.0.1"])
def test_loopback_disi_host_uyari_yazar_anahtar_yazmaz(monkeypatch, ortam, caplog, host):
    caplog.set_level(logging.WARNING)
    monkeypatch.setenv("HUKUK_TR_HOST", host)
    monkeypatch.setenv("HUKUK_TR_PORT", "9000")
    yap = servis.sunucu_yapilandirmasi()
    assert (yap.host, yap.port) == (host, 9000)
    uyarilar = [k for k in caplog.records if k.name == "hukuk_tr" and k.levelno == logging.WARNING]
    assert len(uyarilar) == 1 and host in uyarilar[0].getMessage() and "loopback" in uyarilar[0].getMessage()
    assert ortam not in caplog.text  # anahtar uyarıya girmez


@pytest.mark.parametrize("host", ["127.0.0.1", "127.0.0.2", "::1", "[::1]", "localhost"])
def test_loopback_hostlar_uyari_uretmez(monkeypatch, ortam, caplog, host):
    caplog.set_level(logging.WARNING)
    monkeypatch.setenv("HUKUK_TR_HOST", host)
    servis.sunucu_yapilandirmasi()
    assert not [k for k in caplog.records if k.name == "hukuk_tr"]


def test_hukuk_tr_gunlugu_isleyicisi_yoksa_info_ve_akis_isleyicisiyle_ayarlanir(ortam):
    GUNLUK.handlers.clear()
    GUNLUK.setLevel(logging.NOTSET)
    servis.gunlugu_ayarla()
    servis.gunlugu_ayarla()  # tekrar çağrı ikinci işleyici eklemez
    assert GUNLUK.isEnabledFor(logging.INFO)
    assert len([h for h in GUNLUK.handlers if isinstance(h, logging.StreamHandler)]) == 1


def test_var_olan_isleyici_ve_daha_ayrintili_seviye_korunur():
    ozel = logging.NullHandler()
    GUNLUK.handlers[:] = [ozel]
    GUNLUK.setLevel(logging.DEBUG)
    servis.gunlugu_ayarla()
    assert GUNLUK.handlers == [ozel] and GUNLUK.level == logging.DEBUG


# --- günlük (K7) ----------------------------------------------------------------------------------------


def _cevap_satirlari(caplog) -> list[dict]:
    return [json.loads(k.getMessage()) for k in caplog.records if k.name == "hukuk_tr" and k.getMessage().startswith("{") and '"olay": "cevap"' in k.getMessage()]


def test_her_istek_icin_tek_gunluk_satiri_ve_alanlari(istemci, yetki, ag, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    istemci.post("/v1/aym/getir", headers=yetki, json={})  # şema hatası
    istemci.get("/v1/saglik", headers=yetki)
    istemci.post("/v1/aym/ara", json=AYM_ARA)  # kimliksiz
    satirlar = _cevap_satirlari(caplog)
    assert len(satirlar) == 4
    ok, sema_hatasi, saglik, kimliksiz = satirlar
    assert set(ok) == {"zaman", "kova", "kaynak", "islem", "olay", "durum", "sure_ms"}
    assert (ok["kaynak"], ok["islem"], ok["durum"], ok["kova"]) == ("aym", "ara", "ok", "aym")
    assert ok["zaman"].endswith("+03:00") and isinstance(ok["sure_ms"], int) and ok["sure_ms"] >= 0
    assert (sema_hatasi["durum"], sema_hatasi["sebep"]) == ("hata", "http_400")
    assert (saglik["islem"], saglik["durum"]) == ("saglik", "ok")
    assert (kimliksiz["kaynak"], kimliksiz["islem"], kimliksiz["durum"], kimliksiz["sebep"]) == (None, None, "hata", "http_401")


def test_kaynak_hatasi_gunlukte_sebep_olarak_yazilir(istemci, yetki, ag, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    ag.yanit("aym", httpx.Response(429, text="x"))
    istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    satir = _cevap_satirlari(caplog)[-1]
    assert (satir["durum"], satir["sebep"]) == ("hata", "hiz_siniri")


def test_gunluklerde_sorgu_metni_yok(baslat, yetki, ag, monkeypatch, caplog, ortam):
    """K7: benzersiz nonce hiçbir günlük satırında, istisna kaydında ya da yanıtta (hata gövdeleri dahil) geçmez."""
    nonce = "zq" + uuid.uuid4().hex[:8]
    caplog.set_level(logging.DEBUG)  # kök dahil her şey yakalanır; hukuk_tr, uvicorn, httpx ve httpcore ÜRETİM düzeylerinde bırakılır
    caplog.set_level(logging.DEBUG, logger="hukuk_tr")
    assert logging.getLogger("httpx").getEffectiveLevel() >= logging.WARNING  # http.py: httpx/httpcore INFO'da tam URL yazar
    assert logging.getLogger("httpcore").getEffectiveLevel() >= logging.WARNING

    async def patlayan(istemci, **kw) -> AramaSonucu:
        raise RuntimeError(f"gövde: {kw}")  # iletide sorgu var: yazılmamalı

    monkeypatch.setitem(bedesten.islemler, "ara", patlayan)
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    ag.yanit("yargitay", json_yanit(fixture("yargitay", "sentetik_arama.json")))
    istemci = baslat()
    yanitlar = [
        istemci.post("/v1/aym/ara", headers=yetki, json={"tip": "BireyselBasvuru", "sorgu": nonce}),  # başarılı
        istemci.post("/v1/yargitay/ara", headers=yetki, json={"metin": nonce, "boyut": 1}),  # kaynağa GİDEN URL sorgu dizgisinde nonce taşır
        istemci.post("/v1/aym/ara", headers=yetki, json={"tip": nonce, "sorgu": nonce, nonce: nonce}),  # şema hatası (jsonschema iletisi nonce taşır)
        istemci.post("/v1/aym/ara", headers=yetki, json={"tip": "BireyselBasvuru", "sorgu": 5, "basvuru_no": nonce}),
        istemci.post("/v1/aym/ara", headers=yetki, content=('{"sorgu": "' + nonce + '"').encode()),  # bozuk JSON
        istemci.post("/v1/aym/ara", headers=yetki, content=json.dumps([nonce]).encode()),  # nesne değil
        istemci.post("/v1/aym/ara", headers=yetki, content=(" " * 70_000 + nonce).encode()),  # 413
        istemci.post("/v1/bedesten/ara", headers=yetki, json={"turler": ["YARGITAYKARARI"], "phrase": nonce}),  # adaptör istisnası → 500
        istemci.post(f"/v1/{nonce}/{nonce}", headers=yetki, json={"a": nonce}),  # bilinmeyen kaynak/işlem: yolda nonce
        istemci.get(f"/{nonce}?q={nonce}", headers=yetki),
        istemci.post("/v1/aym/ara", headers={"Authorization": f"Bearer {nonce}"}, json={"sorgu": nonce}),  # yanlış anahtar
        istemci.post(f"/v1/aym/{nonce}", json={"sorgu": nonce}),  # kimliksiz
    ]
    assert [r.status_code for r in yanitlar] == [200, 200, 400, 400, 400, 400, 413, 500, 404, 404, 401, 401]
    (yargitay_istegi,) = ag.kaynak_istekleri("yargitay")
    assert nonce in str(yargitay_istegi.url)  # nonce gerçekten kaynağa giden URL'dedir: günlükten tutulması gereken şey tam budur
    for r in yanitlar:
        assert nonce not in r.text and nonce not in str(dict(r.headers)), r.status_code
    # kaynağa giden istek günlüğe yazılmış olabilir ama sorgu içermez
    assert nonce not in caplog.text
    assert nonce not in repr([(k.getMessage(), k.args, k.exc_text, k.stack_info) for k in caplog.records])
    assert not any(k.exc_info for k in caplog.records)
    assert ortam not in caplog.text  # anahtar da yazılmaz
    satirlar = _cevap_satirlari(caplog)
    assert len(satirlar) == len(yanitlar)
    izinli = {"zaman", "kova", "kaynak", "islem", "olay", "durum", "sebep", "sure_ms", "istisna"}
    assert all(set(s) <= izinli for s in satirlar)
    # kaynağa giden istek satırı da sorgu/URL içermez (httpx ve hukuk_tr günlükleri aynı yakalamada)
    assert any(k.name == "hukuk_tr" and '"olay": "istek"' in k.getMessage() for k in caplog.records)


def test_jsonschema_hatasi_nonce_sizdirmaz(istemci, yetki, caplog):
    caplog.set_level(logging.DEBUG)
    nonce = "zq" + uuid.uuid4().hex[:8]
    r = istemci.post("/v1/yargitay/ara", headers=yetki, json={"metin": nonce, "boyut": nonce, nonce: 1})
    assert r.status_code == 400 and r.json() == SABIT_400
    assert nonce not in r.text and nonce not in caplog.text and "jsonschema" not in caplog.text.lower()


def test_istemci_adresi_ve_basliklar_yazilmaz(istemci, yetki, caplog):
    caplog.set_level(logging.DEBUG)
    istemci.get("/v1/saglik", headers={**yetki, "X-Forwarded-For": "203.0.113.77", "User-Agent": "ozel-ua-zq1", "Cookie": "oturum=gizli-zq2"})
    metin = caplog.text
    for yasak in ("203.0.113.77", "ozel-ua-zq1", "gizli-zq2", "testclient", "Authorization", "Bearer", "127.0.0.1"):
        assert yasak not in metin, yasak


def test_gunluk_satirlari_jsondur_ve_baslangic_satiri_kaynak_durumlarini_yazar(baslat, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    baslat()
    (satir,) = [json.loads(k.getMessage()) for k in caplog.records if k.name == "hukuk_tr" and '"basladi"' in k.getMessage()]
    assert satir["ortam"] == "uretim" and satir["kaynaklar"] == {k: "aktif" for k in KAYNAKLAR} and satir["surum"] == http_modulu.surum()
    assert "anahtar" not in json.dumps(satir).lower()


def test_uvicorn_erisim_gunlugu_lifespan_ile_de_kapatilir(baslat):
    erisim = logging.getLogger("uvicorn.access")
    erisim.disabled = False
    baslat()
    assert erisim.disabled is True  # `uvicorn hukuk_tr.servis:app` --no-access-log olmadan başlatılsa da


# --- bozma kancası (K3) ---------------------------------------------------------------------------------


def test_bozma_uretimde_ice_aktarilmaz(monkeypatch, ortam):
    """Alt süreçte (önceki testlerin yüklediği modülden bağımsız): üretimde `BOZMA` yok sayılır ve `hukuk_tr.bozma` yüklenmez."""
    kod = (
        "import json, os, sys\n"
        "from starlette.testclient import TestClient\n"
        "from hukuk_tr import servis\n"
        "with TestClient(servis.uygulama_yap()) as c:\n"
        "    saglik = c.get('/v1/saglik', headers={'Authorization': 'Bearer ' + os.environ['HUKUK_TR_ANAHTARI']})\n"
        "print(json.dumps({'bozma_yuklu': 'hukuk_tr.bozma' in sys.modules, 'durum': saglik.status_code}))\n"
    )

    def calistir(**ek) -> dict:
        ortam_degiskenleri = {**os.environ, "BOZMA": "429", **ek}
        s = subprocess.run(
            [sys.executable, "-W", "ignore", "-c", kod], env=ortam_degiskenleri, capture_output=True, text=True, encoding="utf-8", timeout=120
        )
        assert s.returncode == 0, s.stderr[-2000:]
        return json.loads(s.stdout.strip().splitlines()[-1])

    assert calistir(HUKUK_TR_ORTAM="uretim") == {"bozma_yuklu": False, "durum": 200}
    assert calistir() == {"bozma_yuklu": False, "durum": 200}  # ORTAM yok: varsayılan üretim
    assert calistir(HUKUK_TR_ORTAM="kabul") == {"bozma_yuklu": True, "durum": 200}  # karşıt örnek: kabulde yüklenir


def test_uretimde_bozma_degiskeni_yok_sayilir_istek_gercek_yola_gider(baslat, yetki, ag, monkeypatch):
    monkeypatch.setenv("BOZMA", "429")
    monkeypatch.delitem(sys.modules, "hukuk_tr.bozma", raising=False)
    monkeypatch.delattr(hukuk_tr, "bozma", raising=False)  # `from hukuk_tr import bozma` önceki içe aktarmayı bulmasın
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    r = baslat().post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r.status_code == 200 and "sonuc" in r.json()
    assert "hukuk_tr.bozma" not in sys.modules
    assert len(ag.kaynak_istekleri("aym")) == 1


def test_bozma_429_hiz_siniri(baslat, yetki, ag, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", "429")
    istemci = baslat()
    r = istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA)
    assert r.status_code == 200
    assert r.json()["hata"]["sebep"] == "hiz_siniri" and r.json()["hata"]["retry_after_sn"] == 120
    assert isci_cevap_dogrulayici().is_valid(r.json())
    assert ag.istekler == []  # sahte ağ değil, bozma taşıması yanıtladı
    assert istemci.get("/v1/saglik", headers=yetki).json()["kaynaklar"]["aym"] == {"durum": "aktif", "devre": "acik", "acan_sebep": "hiz_siniri"}


def test_bozma_captcha_insan_dogrulamasi_ve_asilmaz(baslat, yetki, ag, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", "captcha")
    istemci = baslat()
    r = istemci.post("/v1/bedesten/ara", headers=yetki, json={"turler": ["YARGITAYKARARI"], "phrase": "kira"})
    assert r.json()["hata"]["sebep"] == "insan_dogrulamasi"
    assert ag.istekler == []
    assert istemci.post("/v1/bedesten/ara", headers=yetki, json={"turler": ["YARGITAYKARARI"]}).json()["hata"]["ayrinti"] == "devre_acik"  # tekrar denenmez


def test_bozma_dns_baglanti_kesildi_ve_uzun_devre(baslat, yetki, ag, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", "dns")
    istemci = baslat()
    r = istemci.post("/v1/yargitay/sozluk", headers=yetki, json={"ad": "daireler"})
    assert r.json()["hata"]["sebep"] == "baglanti_kesildi" and r.json()["hata"]["retry_after_sn"] == 1800
    assert istemci.get("/v1/saglik", headers=yetki).json()["kaynaklar"]["yargitay"]["acan_sebep"] == "baglanti_kesildi"
    assert ag.istekler == []


def test_bozma_yalniz_secilen_kaynagi_bozar(baslat, yetki, ag, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", "429:aym")
    ag.yanit("yargitay", json_yanit(fixture("yargitay", "sentetik_daireler.json")))
    istemci = baslat()
    assert istemci.post("/v1/aym/ara", headers=yetki, json=AYM_ARA).json()["hata"]["sebep"] == "hiz_siniri"
    assert "sonuc" in istemci.post("/v1/yargitay/sozluk", headers=yetki, json={"ad": "daireler"}).json()  # başka kaynak sağlam
    assert len(ag.kaynak_istekleri("yargitay")) == 1


def test_kabulde_bozma_yoksa_kaynaklar_normal_calisir(baslat, yetki, ag, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    ag.yanit("aym", json_yanit(fixture("aym", "sentetik_bireysel_arama.json")))
    assert "sonuc" in baslat().post("/v1/aym/ara", headers=yetki, json=AYM_ARA).json()


@pytest.mark.parametrize("deger", ["bilinmeyen", "dns:", "429:,", "udp:aym"])
def test_gecersiz_bozma_degeri_kabulde_servisi_acmaz(monkeypatch, ag, saat, ortam, deger):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", deger)
    assert "BOZMA" in str(baslatilamaz(monkeypatch, ag, saat))


@pytest.mark.parametrize("deger", ["", "   ", "tls:aym,", "dns:aym,yargitay", "CAPTCHA"])
def test_gecerli_ya_da_bos_bozma_degeri_servisi_acar(baslat, yetki, monkeypatch, deger):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", deger)
    assert baslat().get("/v1/saglik", headers=yetki).status_code == 200


async def test_bozma_dns_host_izin_listesini_yine_uygular(saat):
    kovalar = KovaKayitDefteri(saat=saat, uyku=saat.uyku)
    c = bozma.istemci_olustur(manifest_yukle(MANIFESTLER / "aym.yaml"), UA, kovalar, "dns")
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", "https://baska-host.example/x", beklenen="json")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "izinsiz_host")  # taşımaya hiç inilmedi
    assert kovalar.acik_mi("aym") is None
    with pytest.raises(AdaptorHatasi) as e:
        await c.istek("GET", "https://kararlarbilgibankasi.anayasa.gov.tr/api/core/public/search", beklenen="json")
    assert e.value.sebep == "baglanti_kesildi"
    assert isinstance(e.value.__cause__, httpx.ConnectError) and isinstance(e.value.__cause__.__cause__, __import__("socket").gaierror)


def test_bozma_tls_dogrulama_acik_ama_guven_capasi_yok(saat):
    kovalar = KovaKayitDefteri(saat=saat, uyku=saat.uyku)
    c = bozma.istemci_olustur(manifest_yukle(MANIFESTLER / "aym.yaml"), UA, kovalar, "tls")
    assert c.ssl_ctx.verify_mode == ssl.CERT_REQUIRED and c.ssl_ctx.check_hostname is True
    assert c.ssl_ctx.get_ca_certs() == []  # boş CA paketi: hiçbir sertifikaya güvenilmez


def test_bozma_tls_modunda_servis_dogrulamasi_acik_istemci_kurar(ortam, monkeypatch):
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", "tls:aym")
    durum = servis.baslangic_denetimi()
    assert durum.istemciler["aym"].ssl_ctx.get_ca_certs() == [] and durum.istemciler["aym"].ssl_ctx.check_hostname is True
    assert durum.istemciler["bedesten"].ssl_ctx.get_ca_certs() != []  # seçilmeyen kaynak normal güven deposuyla kalır
    assert [i.manifest.kimlik for i in durum.bozma_istemcileri] == ["aym"]


def test_bozma_modlari_kimlik_ayristirma():
    assert bozma.coz("dns") == ("dns", None)
    assert bozma.coz(" 429 ") == ("429", None)
    assert bozma.coz("captcha:aym, yargitay") == ("captcha", frozenset({"aym", "yargitay"}))
    for kotu in ("", "udp", "dns:", "tls:,"):
        with pytest.raises(bozma.BozmaHatasi):
            bozma.coz(kotu)


@pytest.mark.parametrize("modul", [bozma, servis])
def test_k4_desenleri_bozma_ve_servis_kodunda_yok(modul):
    """`.github/k4-desenler.txt` (TLS doğrulamasını kapatan kalıplar) bu modüllerde bulunmaz; kalıplar dosyadan okunur."""
    desenler = [d.strip() for d in (Path(__file__).parents[2] / ".github" / "k4-desenler.txt").read_text(encoding="utf-8").splitlines() if d.strip()]
    kaynak = Path(modul.__file__).read_text(encoding="utf-8")
    assert desenler and not [d for d in desenler if re.search(d, kaynak)]


# --- düzeltme turu 1 -------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("yontem", "yol"),
    [("GET", "/v1/saglik/"), ("POST", "/v1/aym/ara/"), ("POST", "/v1/aym/kanarya/"), ("POST", "/v1/aym/ara//"), ("GET", "/v1/saglik//")],
)
def test_sonu_egik_cizgili_yol_yonlendirilmez_sabit_404_doner(baslat, yetki, ag, yontem, yol):
    c = baslat()
    r = c.request(yontem, yol, headers=yetki, json=AYM_ARA if yontem == "POST" else None, follow_redirects=False)
    assert r.status_code == 404 and r.json() == SABIT_404  # 307 değil
    assert "location" not in r.headers
    assert ag.istekler == []  # hiçbir adaptöre gidilmedi
    kimliksiz = c.request(yontem, yol, follow_redirects=False)
    assert kimliksiz.status_code == 401 and kimliksiz.json() == SABIT_401  # kimlik denetimi yine yönlendirmeden önce


def test_router_egik_cizgi_yonlendirmesi_kapali():
    assert servis.uygulama_yap().router.redirect_slashes is False


def test_durum_repr_anahtari_icermez(ortam):
    durum = servis.baslangic_denetimi()
    for metin in (repr(durum), str(durum), repr([durum]), f"{durum!r:>10}"):
        assert ortam not in metin and repr(ortam.encode("ascii")) not in metin
    assert "anahtar=" not in repr(durum)  # alan adı bile yazılmaz
    assert durum.anahtar == ortam.encode("ascii")  # alan yine de kullanılabilir


def test_istek_govde_siniri_servise_ozgu_adla_http_sinirindan_ayrilir():
    assert servis.ISTEK_GOVDE_AZAMI_BAYT == 64 * 1024
    assert not hasattr(servis, "GOVDE_AZAMI_BAYT")  # `http.GOVDE_AZAMI_BAYT` (20 MiB, YANIT gövdesi) ile karışmaz
    assert http_modulu.GOVDE_AZAMI_BAYT == 20 * 1024 * 1024


def test_main_baslangic_denetimini_bir_kez_yapar_ve_sonucu_lifespana_aktarir(monkeypatch, ortam, ag, saat, yetki, caplog):
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    monkeypatch.setenv("HUKUK_TR_ORTAM", "kabul")
    monkeypatch.setenv("BOZMA", "429:aym")
    monkeypatch.setattr(kayit, "_ISTEMCILER", ag.istemciler(MANIFESTLER, http_modulu.KOVALAR, saat))
    cagrilar = []
    gercek = servis.baslangic_denetimi

    def sayan():
        cagrilar.append(1)
        return gercek()

    monkeypatch.setattr(servis, "baslangic_denetimi", sayan)
    kurulanlar = []

    class SahteSunucu:
        def __init__(self, yapilandirma):
            kurulanlar.append(yapilandirma)

        def run(self):  # uvicorn'un yaptığı gibi: lifespan'ı çalıştırır
            with TestClient(kurulanlar[0].app) as c:
                kurulanlar.append(c.post("/v1/aym/ara", headers=yetki, json=AYM_ARA).json())

    monkeypatch.setattr(servis.uvicorn, "Server", SahteSunucu)
    assert servis.main([servis.EMEKLI_BAYRAGI]) == 0
    assert len(cagrilar) == 1  # main'in denetimi lifespan'da yinelenmez
    etkin = [json.loads(k.getMessage()) for k in caplog.records if k.name == "hukuk_tr" and '"bozma_etkin"' in k.getMessage()]
    assert len(etkin) == 1 and etkin[0]["kaynaklar"] == ["aym"]  # bozma bir kez kuruldu ve bildirildi
    assert len([k for k in caplog.records if '"olay": "basladi"' in k.getMessage()]) == 1
    assert kurulanlar[1]["hata"]["sebep"] == "hiz_siniri"  # main'in kurduğu bozulmuş istemci istekleri karşıladı
    assert ag.istekler == []


def test_uvicorn_app_yolu_kendi_baslangic_denetimini_yapar(baslat, yetki):
    """`uvicorn hukuk_tr.servis:app` yolunda (main yok) denetim lifespan'dadır."""
    assert baslat().get("/v1/saglik", headers=yetki).status_code == 200
