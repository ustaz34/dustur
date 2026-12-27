"""Bedesten mevzuat işlemleri testleri (Task 6): `hukuk_tr/adaptorler/bedesten_mevzuat.py`.

İşlemler `bedesten` adaptörünün `islemler` sözlüğünde durur (`ara`, `getir` ile birlikte yedi işlem); testler bu yüzden
`bedesten.mevzuat_ara` gibi adaptör modülü üzerinden çağırır.

Hiçbir test gerçek bir siteye gitmez (bkz. `bedesten_yardimci.py`): HTTP katmanı `httpx.MockTransport` ile taklit edilir,
`gercek_ag_yok` fixture'ı ad çözümlemeyi ve `socket.create_connection`'ı yasaklar, fixture'lar
`tests/fixtures/bedesten/sentetik_mevzuat_*.json` uydurma içeriktir.

Yanıt alan adları (`mevzuatNo`, `mevzuatAdi`, `maddeId`, `children`, ...) henüz canlı kaynakta doğrulanmadı (Task 3 Step 7):
fixture'lar bu varsayımla yazılır.
"""

import base64
import hashlib
import importlib
import inspect
import subprocess
import sys
from datetime import date

import httpx
import pytest
from bedesten_yardimci import GERCEK_MANIFEST, KOK, MANIFESTLER, UA, Hat, fixture, govde_dogrulayici, isci_sema, json_yanit
from jsonschema import Draft202012Validator

from hukuk_tr import kayit, servis
from hukuk_tr.adaptorler import bedesten, bedesten_mevzuat
from hukuk_tr.http import KovaKayitDefteri
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.zarf import (
    BILINEN_UYARI_ONEKLERI,
    BILINEN_UYARILAR,
    AdaptorHatasi,
    AramaSonucu,
    Belge,
    MaddeDugumu,
    MevzuatKunye,
)

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

ARAMA_URL = "https://bedesten.adalet.gov.tr/mevzuat/searchDocuments"
AGAC_URL = "https://bedesten.adalet.gov.tr/mevzuat/mevzuatMaddeTree"
BELGE_URL = "https://bedesten.adalet.gov.tr/mevzuat/getDocumentContent"
GEREKCE_URL = "https://bedesten.adalet.gov.tr/mevzuat/getGerekceContent"

BASARI = {"FMTY": "SUCCESS", "FMTE": ""}
MEVZUAT_ISLEMLERI = ("mevzuat_ara", "madde_agaci", "madde_getir", "mevzuat_metni", "gerekce_getir")


@pytest.fixture
def kovalar(saat):
    return KovaKayitDefteri(saat=saat, uyku=saat.uyku)


@pytest.fixture
def hat_yap(kovalar, saat):
    def yap(*yanitlar: httpx.Response) -> Hat:
        return Hat(kovalar, saat, *yanitlar)

    return yap


_YOK = object()  # `_oge(alan=_YOK)`: alan yanıtta hiç bulunmaz


def _oge(**alanlar) -> dict:
    """Tek mevzuat arama satırı (varsayılan: geçerli bir Kanun); `_YOK` değeri alanı siler."""
    # `mevzuatTertip: 5` gerçek biçimdir (canlıda ölçüldü: sayı): `tr_uri` yalnız tertip 4/5 iken üretilir (kanun serisi koruması, Görev 12b ek 1).
    temel = {"mevzuatId": "m1", "mevzuatNo": "6698", "mevzuatAdi": "Sentetik Kanun", "mevzuatTur": "KANUN", "mevzuatTertip": 5}
    return {k: v for k, v in {**temel, **alanlar}.items() if v is not _YOK}


def _arama(*ogeler, toplam=None) -> httpx.Response:
    return json_yanit({"data": {"mevzuatList": list(ogeler), "total": len(ogeler) if toplam is None else toplam}, "metadata": BASARI})


def _agac(*dugumler) -> httpx.Response:
    return json_yanit({"data": {"children": list(dugumler)}, "metadata": BASARI})


def _dugum(madde_id="m1", madde_no="1", baslik="Başlık", cocuklar=None, **ek) -> dict:
    return {"maddeId": madde_id, "maddeNo": madde_no, "maddeBaslik": baslik, "children": cocuklar or [], **ek}


# --- mevzuat_ara: istek ---------------------------------------------------------------------------


async def test_istek_govdesi_ucu_basliklari(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci, phrase="kişisel veri", mevzuat_no="6698", turler=["KANUN"], sayfa=2, boyut=10)
    assert isinstance(sonuc, AramaSonucu)
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("POST", ARAMA_URL)
    assert istek.headers["content-type"] == "application/json"
    assert istek.headers["user-agent"] == UA  # UA'yı istemci koyar
    assert hat.govde == {
        "data": {"pageSize": 10, "pageNumber": 2, "phrase": "kişisel veri", "mevzuatNo": "6698", "mevzuatTurList": ["KANUN"]},
        "applicationName": "UyapMevzuat",
        "paging": True,
    }
    assert len(hat.istekler) == 1


async def test_hicbir_suzgec_yoksa_hepsini_listeler_bos_alanlar_gonderilmez(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    await bedesten.mevzuat_ara(hat.istemci)
    assert hat.govde == {"data": {"pageSize": 20, "pageNumber": 1}, "applicationName": "UyapMevzuat", "paging": True}


@pytest.mark.parametrize("bos", [None, "", "   ", "\t\n"])
async def test_bos_phrase_gonderilmez(hat_yap, bos):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    await bedesten.mevzuat_ara(hat.istemci, phrase=bos)
    assert "phrase" not in hat.govde["data"]


async def test_phrase_kirpilarak_gonderilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    await bedesten.mevzuat_ara(hat.istemci, phrase="  kira  ")
    assert hat.govde["data"]["phrase"] == "kira"


async def test_ad_mevzuatAdi_alanina_kirpilarak_yazilir(hat_yap):
    """`ad` yalnız mevzuat adında arar; `phrase` gönderilmez."""
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    await bedesten.mevzuat_ara(hat.istemci, ad="  İş Kanunu  ", turler=["KANUN"])
    assert hat.govde["data"] == {"pageSize": 20, "pageNumber": 1, "mevzuatAdi": "İş Kanunu", "mevzuatTurList": ["KANUN"]}


@pytest.mark.parametrize("bos", [None, "", "   "])
async def test_bos_ad_gonderilmez(hat_yap, bos):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    await bedesten.mevzuat_ara(hat.istemci, ad=bos)
    assert "mevzuatAdi" not in hat.govde["data"]


@pytest.mark.parametrize(("boyut", "gonderilen", "uyari"), [(21, 20, True), (100, 20, True), (500, 20, True), (20, 20, False), (1, 1, False)])
async def test_boyut_20yi_asarsa_kirpilir(hat_yap, boyut, gonderilen, uyari):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci, boyut=boyut)
    assert hat.govde["data"]["pageSize"] == gonderilen
    assert ("boyut_kirpildi" in sonuc.uyarilar) is uyari
    assert bedesten_mevzuat.AZAMI_BOYUT == 20


async def test_boyut_kirpildi_uyarisi_ogelerin_onunde(hat_yap):
    hat = hat_yap(_arama(_oge(), _oge(mevzuatId=_YOK)))  # ikinci öğe atlanır
    sonuc = await bedesten.mevzuat_ara(hat.istemci, boyut=21)
    assert sonuc.uyarilar == ["boyut_kirpildi", "ayristirma_kaymasi_olasi"]


async def test_21_fmte_ayristirma(hat_yap):
    """Kaynak 21 gönderilince HTTP 200 ama `FMTE` döner; adaptör zaten 20'ye kırpar, yine de zarf hatası `ayristirma` olur."""
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_fmte.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.mevzuat_ara(hat.istemci, boyut=21)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "Kayıt sayısı 20'den fazla olamaz")
    assert hat.govde["data"]["pageSize"] == 20  # 21 kaynağa hiç gitmez
    assert len(hat.istekler) == 1


# --- mevzuat_ara: girdi doğrulama (istek atılmaz) --------------------------------------------------


@pytest.mark.parametrize(
    ("parametreler", "ayrinti"),
    [
        ({"phrase": 5}, "gecersiz_phrase"),
        ({"phrase": ["kira"]}, "gecersiz_phrase"),
        ({"ad": 5}, "gecersiz_ad"),
        ({"ad": ["İş Kanunu"]}, "gecersiz_ad"),
        ({"mevzuat_no": 6698}, "gecersiz_mevzuat_no"),
        ({"mevzuat_no": ""}, "gecersiz_mevzuat_no"),
        ({"mevzuat_no": "  "}, "gecersiz_mevzuat_no"),
        ({"mevzuat_no": "6698a"}, "gecersiz_mevzuat_no"),
        ({"mevzuat_no": "66 98"}, "gecersiz_mevzuat_no"),
        ({"mevzuat_no": "-1"}, "gecersiz_mevzuat_no"),
        ({"mevzuat_no": "١٢٣"}, "gecersiz_mevzuat_no"),  # Unicode rakamlar
        ({"mevzuat_no": "1" * 13}, "gecersiz_mevzuat_no"),
        ({"turler": []}, "gecersiz_tur"),
        ({"turler": "KANUN"}, "gecersiz_tur"),
        ({"turler": [""]}, "gecersiz_tur"),
        ({"turler": ["  "]}, "gecersiz_tur"),
        ({"turler": [1]}, "gecersiz_tur"),
        ({"turler": ["KANUN", None]}, "gecersiz_tur"),
        *[({alan: deger}, "gecersiz_sayfalama") for alan in ("sayfa", "boyut") for deger in ("1", 0, -1, True, 1.5, None)],
    ],
)
async def test_gecersiz_girdi_istek_atmadan_ayristirma_hatasi(hat_yap, parametreler, ayrinti):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.mevzuat_ara(hat.istemci, **parametreler)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", ayrinti)
    assert hat.istekler == []


async def test_gecerli_mevzuat_no_ve_turler_kabul_edilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    await bedesten.mevzuat_ara(hat.istemci, mevzuat_no="1" * 12, turler=("KANUN", "YONETMELIK"))
    assert hat.govde["data"]["mevzuatNo"] == "1" * 12
    assert hat.govde["data"]["mevzuatTurList"] == ["KANUN", "YONETMELIK"]


# --- mevzuat_ara: yanıt ---------------------------------------------------------------------------


async def test_6698_kanun_uri(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci, mevzuat_no="6698")
    assert sonuc.toplam == 3
    assert sonuc.uyarilar == []
    kanun = sonuc.ogeler[0]
    assert kanun == MevzuatKunye(
        tip="mevzuat",
        kaynak="bedesten",
        kimlik="bedesten_mevzuat:104383",
        mevzuat_no="6698",
        ad="Kişisel Verilerin Korunması Kanunu",
        tur="KANUN",
        tertip="5",
        rg_tarihi=date(2016, 4, 7),  # 2016-04-06T21:00Z = Türkiye gece yarısı
        rg_sayisi="29677",
        gerekce_id=None,
        resmi_link="https://mevzuat.adalet.gov.tr/mevzuat/104383",
        tr_uri="tr://kanun/6698",
    )
    assert kanun.validity_signal is None and kanun.bayatlik is None and kanun.consensus_signal is None


async def test_gerekce_id_ve_kanun_olmayan_tur(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama.json")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    _, ikinci, yonetmelik = sonuc.ogeler
    assert (ikinci.kimlik, ikinci.tur, ikinci.gerekce_id, ikinci.tr_uri) == ("bedesten_mevzuat:sentetik-kanun-2", "Kanun", "sentetik-gerekce-1", "tr://kanun/9001")
    assert yonetmelik.tur == "YONETMELIK"
    assert yonetmelik.mevzuat_no == "20190001"
    assert yonetmelik.tr_uri is None  # Kanun dışı türlerde adres yok (Aşama 2)
    assert yonetmelik.resmi_link == "https://mevzuat.adalet.gov.tr/mevzuat/sentetik-yonetmelik-1"


@pytest.mark.parametrize("tur", ["KANUN", "Kanun", "kanun", "  KANUN  ", 1, "1", " 1 "])
async def test_kanun_turu_bicimleri_tr_uri_uretir(hat_yap, tur):
    hat = hat_yap(_arama(_oge(mevzuatTur=tur)))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert oge.tr_uri == "tr://kanun/6698"


@pytest.mark.parametrize(
    "tur",
    ["KANUN HÜKMÜNDE KARARNAME", "YONETMELIK", "Cumhurbaşkanlığı Kararnamesi", "Kanunlar", "KANUNİ", "", 2, 0, True, 1.0, "2", "10", "11", "0", "1.0", "1a"],
)
async def test_kanun_olmayan_turlerde_tr_uri_none(hat_yap, tur):
    hat = hat_yap(_arama(_oge(mevzuatTur=tur)))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert oge.tr_uri is None


def test_turkce_kucuk_harf_katlamasi_nfc_ve_i_harfleri():
    kucuk = bedesten_mevzuat.turkce_kucuk
    assert kucuk("KANUN") == kucuk("Kanun") == kucuk("kanun") == "kanun"
    assert kucuk("KANUNİ") == "kanuni"  # İ → i
    assert kucuk("ISPARTA") == "ısparta"  # I → ı
    assert kucuk("KANUNI\u0307") == "kanuni"  # ayrışık I + nokta, NFC ile İ olur
    assert kucuk("ŞÜĞÖÇ") == "şüğöç"


async def test_sayisal_tur_kodu_ve_sayisal_alanlar_okunur(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatId=104383, mevzuatNo=6698, mevzuatTur=1, mevzuatTertip=5, resmiGazeteSayisi=29677, gerekceId=77)))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert (oge.kimlik, oge.mevzuat_no, oge.tur, oge.tertip, oge.rg_sayisi, oge.gerekce_id) == ("bedesten_mevzuat:104383", "6698", "1", "5", "29677", "77")
    assert oge.tr_uri == "tr://kanun/6698"


@pytest.mark.parametrize(
    "tur",
    [
        {"id": 1, "name": "KANUN", "description": "Kanun"},
        {"id": 7, "name": "YONETMELIK"},
        {"id": 1, "name": "YONETMELIK"},  # çelişen ad ve kod: hiçbiri güvenilmez
        {"id": 1},
        {"name": "KANUN"},
    ],
)
async def test_tur_nesne_olarak_gelirse_okunmaz_kanun_sayilmaz_uyari_verir(hat_yap, tur):
    """Nesne biçimi canlıda doğrulanmadı; genel (`id`/`name`) anahtarlar tahminle okunmaz: `tur=""`, `tr_uri=None`."""
    hat = hat_yap(_arama(_oge(mevzuatTur=tur)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.tur, oge.tr_uri) == ("", None)
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


@pytest.mark.parametrize(
    ("alanlar", "beklenen"),
    [
        ({"mevzuatNo": _YOK, "kanunNo": "6698"}, "6698"),  # aday anahtarlar
        ({"mevzuatNo": None, "kanunNo": 6698}, "6698"),  # ilk adayın değeri null ise bir sonrakine bakılır
        ({"mevzuatNo": "", "kanunNo": "6698"}, "6698"),  # boş metin de "yok" sayılır
        ({"mevzuatNo": "   ", "kanunNo": "6698"}, "6698"),
        ({"mevzuatNo": "6698", "kanunNo": "6698"}, "6698"),  # aynı değeri söyleyen iki aday çelişmez
    ],
)
async def test_mevzuat_no_aday_anahtarlardan_okunur(hat_yap, alanlar, beklenen):
    hat = hat_yap(_arama(_oge(**alanlar)))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert oge.mevzuat_no == beklenen


@pytest.mark.parametrize("ad_anahtari", list(bedesten_mevzuat.AD_ANAHTARLARI))
async def test_ad_aday_anahtarlardan_okunur(hat_yap, ad_anahtari):
    hat = hat_yap(_arama(_oge(**{"mevzuatAdi": _YOK, ad_anahtari: "Sentetik Ad"})))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert oge.ad == "Sentetik Ad"


@pytest.mark.parametrize("tur_anahtari", list(bedesten_mevzuat.TUR_ANAHTARLARI))
async def test_tur_aday_anahtarlardan_okunur(hat_yap, tur_anahtari):
    hat = hat_yap(_arama(_oge(**{"mevzuatTur": _YOK, tur_anahtari: "KANUN"})))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert (oge.tur, oge.tr_uri) == ("KANUN", "tr://kanun/6698")


async def test_kanun_numarasi_rakam_degilse_tr_uri_none_ve_uyari_oge_atilmaz(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatNo="6698/A")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.mevzuat_no, oge.tur, oge.tr_uri) == ("6698/A", "KANUN", None)
    assert sonuc.uyarilar == ["tr_uri_uretilemedi"]


# --- genel (çıplak) anahtarlar aday değildir: yanlış atıf üretilmez --------------------------------


@pytest.mark.parametrize(
    "ogenin_alanlari",
    [
        # değerlendirmede denenen örnek: numara adı beklenenden farklı, çıplak `no` başka bir şeydir
        {"mevzuatId": 104383, "mevzuatNumarasi": "6698", "no": 3, "mevzuatTur": "KANUN"},
        {"mevzuatId": 104383, "mevzuatNumarasi": "6698", "no": 3, "mevzuatAdi": "Sentetik Kanun", "mevzuatTur": "KANUN"},
        {"mevzuatId": 104383, "no": 3, "mevzuatAdi": "Sentetik Kanun", "mevzuatTur": "KANUN"},
        {"mevzuatId": 104383, "mevzuatNo": None, "no": "3", "mevzuatAdi": "Sentetik Kanun", "mevzuatTur": "KANUN"},
        {"mevzuatId": 104383, "mevzuatNo": "", "no": 3, "mevzuatAdi": "Sentetik Kanun", "mevzuatTur": "KANUN"},
    ],
)
async def test_cipak_no_anahtari_numara_sayilmaz_oge_atlanir_yanlis_atif_uretilmez(hat_yap, ogenin_alanlari):
    hat = hat_yap(_arama(ogenin_alanlari))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert sonuc.ogeler == []  # `mevzuat_no="3"` ve `tr://kanun/3` hiçbir koşulda üretilmez
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]
    assert sonuc.toplam == 1


@pytest.mark.parametrize("genel", ["no", "adi", "tur", "tertip", "baslik", "name", "description", "id", "kod", "numara"])
def test_aday_anahtar_kumelerinde_cipak_ya_da_genel_ad_yok(genel):
    kumeler = [
        getattr(bedesten_mevzuat, ad)
        for ad in dir(bedesten_mevzuat)
        if ad.endswith("_ANAHTARLARI") or ad == "LISTE_ANAHTARI"
    ]
    assert kumeler  # sabitler bulundu
    for kume in kumeler:
        assert genel not in ((kume,) if isinstance(kume, str) else kume)
    assert not hasattr(bedesten_mevzuat, "TUR_AD_ANAHTARLARI")


async def test_cipak_adi_ve_tur_anahtarlari_okunmaz(hat_yap):
    govde = {"mevzuatId": "m1", "mevzuatNo": "6698", "adi": "Başka Alan", "tur": "KANUN", "tertip": "5"}
    hat = hat_yap(_arama(govde, {**govde, "mevzuatId": "m2", "mevzuatAdi": "Sentetik Kanun"}))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler  # ilkinde ad yok: atlanır
    assert oge.kimlik == "bedesten_mevzuat:m2"
    assert (oge.ad, oge.tur, oge.tertip, oge.tr_uri) == ("Sentetik Kanun", "", None, None)  # çıplak `tur` ve `tertip` yok sayılır
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_cipak_baslik_anahtari_okunmaz(hat_yap):
    hat = hat_yap(_agac({"maddeId": "m1", "maddeNo": "1", "baslik": "Başka Alan", "children": []}))
    assert (await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")).ogeler[0].baslik == ""


# --- aday anahtarlar: boş metin "yok" sayılır, çelişen adaylar okunamamış sayılır --------------------


async def test_bos_metin_adaylari_atlanir_sonraki_dolu_aday_kullanilir(hat_yap):
    hat = hat_yap(
        _arama(
            _oge(mevzuatAdi="  ", mevzuatAd="Sentetik Ad", mevzuatTur="", mevzuatTuru="KANUN", mevzuatNo="", kanunNo="6698"),
            toplam=1,
        )
    )
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert (oge.ad, oge.tur, oge.mevzuat_no, oge.tr_uri) == ("Sentetik Ad", "KANUN", "6698", "tr://kanun/6698")


@pytest.mark.parametrize(
    ("alanlar", "atlanir"),
    [
        ({"mevzuatNo": "6698", "kanunNo": "1234"}, True),  # numara çelişir: hangisi doğru bilinmez
        ({"mevzuatNo": "6698", "kanunNo": ["6698"]}, True),  # biri okunamıyor
        ({"mevzuatAdi": "Sentetik Kanun", "mevzuatAd": "Başka Ad"}, True),
        ({"mevzuatAdi": "Sentetik Kanun", "mevzuatAd": "  Sentetik\tKanun "}, False),  # temizlenince aynı
    ],
)
async def test_celisen_adaylar_okunamamis_sayilir(hat_yap, alanlar, atlanir):
    hat = hat_yap(_arama(_oge(**alanlar)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert (sonuc.ogeler == []) is atlanir
    assert sonuc.uyarilar == (["ayristirma_kaymasi_olasi"] if atlanir else [])


async def test_celisen_tur_adaylari_kanun_sayilmaz_oge_kalir(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatTur="KANUN", mevzuatTuru="YONETMELIK")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.tur, oge.tr_uri) == ("", None)
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


# --- Kanun numarası normalleştirme ----------------------------------------------------------------


@pytest.mark.parametrize(
    ("ham", "numara"),
    [("06698", "6698"), ("006698", "6698"), ("6698", "6698"), (" 06698 ", "6698"), ("10", "10"), ("100", "100"), (6698, "6698")],
)
async def test_kanun_numarasinin_basindaki_sifirlar_atilir_kunye_ve_adres_ayni_numarayi_tasir(hat_yap, ham, numara):
    hat = hat_yap(_arama(_oge(mevzuatNo=ham)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.mevzuat_no, oge.tr_uri) == (numara, f"tr://kanun/{numara}")
    assert sonuc.uyarilar == []


@pytest.mark.parametrize("ham", ["0", "00", "0000"])
async def test_yalniz_sifirlardan_olusan_kanun_numarasi_adres_uretmez_oge_kalir(hat_yap, ham):
    hat = hat_yap(_arama(_oge(mevzuatNo=ham)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.mevzuat_no, oge.tur, oge.tr_uri) == (ham, "KANUN", None)  # numara kaynaktaki hâliyle kalır
    assert sonuc.uyarilar == ["tr_uri_uretilemedi"]


@pytest.mark.parametrize("ham", ["6698/A", "66 98", "6698a", "٦٦٩٨", "-6698", "6698.0"])
async def test_rakam_dizisi_olmayan_kanun_numarasi_adres_uretmez_oge_kalir(hat_yap, ham):
    hat = hat_yap(_arama(_oge(mevzuatNo=ham)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert oge.tr_uri is None
    assert sonuc.uyarilar == ["tr_uri_uretilemedi"]


@pytest.mark.parametrize("ham", ["1" * 10, "9" * 30, "0" + "1" * 10, "7" * 64])
async def test_cok_haneli_kanun_numarasi_adres_uretmez_oge_kalir(hat_yap, ham):
    """Sınırsız rakam dizisi `tr://kanun/<sayi>` adresine dönüşmez (`KANUN_NO_AZAMI_HANE`); öğe kalır, uyarı yazılır."""
    hat = hat_yap(_arama(_oge(mevzuatNo=ham)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.mevzuat_no, oge.tur, oge.tr_uri) == (ham, "KANUN", None)  # numara kaynaktaki hâliyle kalır
    assert sonuc.uyarilar == ["tr_uri_uretilemedi"]


@pytest.mark.parametrize("ham", ["1" * 9, "0" + "1" * 9, "000000" + "6698"])
async def test_azami_hanedeki_kanun_numarasi_adres_uretir(hat_yap, ham):
    hat = hat_yap(_arama(_oge(mevzuatNo=ham)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    beklenen = ham.lstrip("0")
    assert (oge.mevzuat_no, oge.tr_uri) == (beklenen, f"tr://kanun/{beklenen}")
    assert sonuc.uyarilar == []


@pytest.mark.parametrize(
    ("tertip", "tr_uri", "uyari_var"),
    [
        (5, "tr://kanun/6698", False),
        (4, "tr://kanun/6698", False),
        ("5", "tr://kanun/6698", False),
        (3, None, False),  # 1960 öncesi seri: tr_uri yok ama uyarı da yok (beklenen durum)
        ("3", None, False),
        (2, None, False),
        (1, None, False),
        (6, None, True),  # Düstur'da böyle bir tertip yok: tanınmıyor
        (35, None, True),
        (0, None, True),
        ("", None, True),
        ("x", None, True),
        (" 5 ", "tr://kanun/6698", False),  # adaptör tertibi kırpar
        (None, None, True),
        (_YOK, None, True),  # alan hiç yok (Bedesten biçimi değişmiş olabilir)
    ],
)
async def test_kanun_serisi_korumasi_tr_uri_yalniz_tertip_4_ya_da_5(hat_yap, tertip, tr_uri, uyari_var):
    """Görev 12b ek 1: tertip 3 (1960 öncesi seri) ve bilinmeyen tertipte `tr_uri` üretilmez (künye kalır); KHK/CBK zaten `None`.

    12b inceleme I-1: tertip BİLİNMİYORSA (yok/boş/okunamayan/tanınmayan) `tertip_bilinmiyor` uyarısı yazılır; eski seri (1–3) sessizdir. `tr_uri_uretilemedi` bu durumda kullanılmaz.
    """
    hat = hat_yap(_arama(_oge(mevzuatTertip=tertip)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.mevzuat_no, oge.tur, oge.tr_uri) == ("6698", "KANUN", tr_uri)
    assert "tr_uri_uretilemedi" not in sonuc.uyarilar
    assert ("tertip_bilinmiyor" in sonuc.uyarilar) is uyari_var


async def test_tertip_bilinmiyor_yalniz_kanun_turunde_tekrarsiz_ve_kayitli(hat_yap):
    turler = ["KHK", "CUMHURBASKANLIGI_KARARNAMESI", "YONETMELIK", "TEBLIGLER"]
    hat = hat_yap(_arama(*[_oge(mevzuatId=f"m{i}", mevzuatNo=str(100 + i), mevzuatTur=tur, mevzuatTertip=_YOK) for i, tur in enumerate(turler)]))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert len(sonuc.ogeler) == 4
    assert "tertip_bilinmiyor" not in sonuc.uyarilar  # Kanun dışı türlerde tertip beklenmez
    hat2 = hat_yap(_arama(_oge(mevzuatId="a", mevzuatTertip=_YOK), _oge(mevzuatId="b", mevzuatNo="6100", mevzuatTertip=_YOK)))
    sonuc2 = await bedesten.mevzuat_ara(hat2.istemci)
    assert sonuc2.uyarilar.count("tertip_bilinmiyor") == 1
    assert "tertip_bilinmiyor" in BILINEN_UYARILAR


@pytest.mark.parametrize("tur", ["KHK", "CUMHURBASKANLIGI_KARARNAMESI", "KANUN HÜKMÜNDE KARARNAME"])
async def test_kanun_serisi_korumasi_khk_cbk_tertip_5_olsa_da_adres_yok(hat_yap, tur):
    hat = hat_yap(_arama(_oge(mevzuatTur=tur, mevzuatTertip=5)))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert oge.tr_uri is None


@pytest.mark.parametrize(("tur", "tertip"), [("MULGA", 3), ("MULGA", 5), ("MULGA", _YOK), ("MULGA_KHK", 5), ("MULGA_CBK", 5)])
async def test_mulga_kunye_tr_mulga_adresi_tasir_tertibe_bakilmaz_uyarisiz(hat_yap, tur, tertip):
    """F5. Ölçüldü (2026-12-22, canlı; 168 mülga kayıt): türler `MULGA`, `MULGA_KHK`, `MULGA_CBK`; aralarında yinelenen numara yok. 818, 765 ve 743'ün tertibi 3'tür."""
    hat = hat_yap(_arama(_oge(mevzuatNo=818, mevzuatTur=tur, mevzuatTertip=tertip)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.mevzuat_no, oge.tur, oge.tr_uri) == ("818", tur, "tr://mulga/818")
    assert sonuc.uyarilar == []


async def test_mulga_numarasi_normallesir_uretilemeyen_adres_uyari_verir(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatNo="0818", mevzuatTur="MULGA"), _oge(mevzuatId="m2", mevzuatNo="818/A", mevzuatTur="MULGA")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert [(o.mevzuat_no, o.tr_uri) for o in sonuc.ogeler] == [("818", "tr://mulga/818"), ("818/A", None)]
    assert sonuc.uyarilar == ["tr_uri_uretilemedi"]


@pytest.mark.parametrize("tur", ["YONETMELIK", "KANUN HÜKMÜNDE KARARNAME", "2", ""])
async def test_kanun_disi_turlerde_numara_oldugu_gibi_kalir_sifir_atilmaz(hat_yap, tur):
    hat = hat_yap(_arama(_oge(mevzuatNo="0123", mevzuatTur=tur)))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert (oge.mevzuat_no, oge.tr_uri) == ("0123", None)


async def test_tur_kodu_metin_olarak_1_ve_sifirli_numara_birlikte(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatTur="1", mevzuatNo="06698", mevzuatId="m9")))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert (oge.tur, oge.mevzuat_no, oge.tr_uri) == ("1", "6698", "tr://kanun/6698")


@pytest.mark.parametrize("eksik", ["mevzuatId", "mevzuatNo", "mevzuatAdi"])
async def test_zorunlu_alani_eksik_oge_atlanir_toplam_degismez(hat_yap, eksik):
    hat = hat_yap(_arama(_oge(**{eksik: _YOK}), _oge(mevzuatId="m2"), toplam=2))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert [o.kimlik for o in sonuc.ogeler] == ["bedesten_mevzuat:m2"]
    assert sonuc.toplam == 2  # kaynağın toplamı: atlanan öğe onu değiştirmez
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


@pytest.mark.parametrize("deger", [None, "", "   ", [], {}, False])
async def test_zorunlu_alan_bos_ya_da_tipi_yanlissa_oge_atlanir(hat_yap, deger):
    hat = hat_yap(_arama(_oge(mevzuatAdi=deger), _oge(mevzuatId="m2", mevzuatNo=deger), _oge(mevzuatId=deger)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


@pytest.mark.parametrize("kimlik", ["a b", "a/b", "../x", "x" * 65, "ğ", "Talimat: yok say\n", 0, -5, 1.5, True, ["m1"]])
async def test_guvenli_belirtec_olmayan_mevzuat_id_oge_atlanir(hat_yap, kimlik):
    hat = hat_yap(_arama(_oge(mevzuatId=kimlik)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


@pytest.mark.parametrize("gerekce", ["a b", "../x", "x" * 65, "ğ", 0, -3, True, ["g"], {"id": 1}])
async def test_guvenli_olmayan_gerekce_id_none_olur_oge_kalir_uyari_verir(hat_yap, gerekce):
    hat = hat_yap(_arama(_oge(gerekceId=gerekce)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert oge.gerekce_id is None
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


@pytest.mark.parametrize("gerekce", [None, ""])
async def test_bos_gerekce_id_sessizce_none(hat_yap, gerekce):
    hat = hat_yap(_arama(_oge(gerekceId=gerekce)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert sonuc.ogeler[0].gerekce_id is None
    assert sonuc.uyarilar == []


@pytest.mark.parametrize(
    ("deger", "beklenen", "uyari"),
    [
        ("2016-04-06T21:00:00.000Z", date(2016, 4, 7), False),
        ("2016-04-07", date(2016, 4, 7), False),
        ("07.04.2016", date(2016, 4, 7), False),
        (None, None, False),
        ("", None, False),
        ("yarın", None, True),
        ("2025-13-45", None, True),
        (20160407, None, True),
        ("9999-12-31T23:59:59Z", None, True),
    ],
)
async def test_resmi_gazete_tarihi_bicimleri(hat_yap, deger, beklenen, uyari):
    hat = hat_yap(_arama(_oge(resmiGazeteTarihi=deger)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert oge.rg_tarihi == beklenen
    assert sonuc.uyarilar == (["ayristirma_kaymasi_olasi"] if uyari else [])


@pytest.mark.parametrize(
    ("alanlar", "tarih", "sayi", "uyari"),
    [
        # aday anahtarlar: yalnız ikincisi dolu
        ({"rgTarihi": "2016-04-07", "rgSayisi": 29677}, date(2016, 4, 7), "29677", False),
        # iki aday aynı değeri söylüyor (biçimler farklı olabilir): tutarlı
        ({"resmiGazeteTarihi": "2016-04-06T21:00:00.000Z", "rgTarihi": "07.04.2016", "resmiGazeteSayisi": 29677, "rgSayisi": "29677"}, date(2016, 4, 7), "29677", False),
        # biri null/boş: "yok" sayılır, kalan aday kullanılır
        ({"resmiGazeteTarihi": None, "rgTarihi": "2016-04-07", "resmiGazeteSayisi": "  ", "rgSayisi": 29677}, date(2016, 4, 7), "29677", False),
        # adaylar çelişiyor: hangisinin doğru olduğu bilinemez, ilk dolu aday KAZANMAZ
        ({"resmiGazeteTarihi": "2016-04-07", "rgTarihi": "2016-04-08"}, None, None, True),
        ({"resmiGazeteSayisi": 29677, "rgSayisi": 29678}, None, None, True),
        # biri okunamıyor: yine tutarsız
        ({"resmiGazeteTarihi": "2016-04-07", "rgTarihi": "yarın"}, None, None, True),
        ({"resmiGazeteSayisi": 29677, "rgSayisi": ["29677"]}, None, None, True),
        # tek aday dolu ama okunamıyor: önceki davranış (uyarı)
        ({"rgTarihi": "yarın", "rgSayisi": ["x"]}, None, None, True),
    ],
)
async def test_rg_tarihi_ve_sayisi_adaylari_tutarli_okunur_celisirse_uretilmez(hat_yap, alanlar, tarih, sayi, uyari):
    hat = hat_yap(_arama(_oge(**alanlar)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    (oge,) = sonuc.ogeler
    assert (oge.rg_tarihi, oge.rg_sayisi) == (tarih, sayi)
    assert sonuc.uyarilar == (["ayristirma_kaymasi_olasi"] if uyari else [])


async def test_celisen_rg_adaylari_ogeyi_atmaz_ve_diger_alanlari_bozmaz(hat_yap):
    hat = hat_yap(_arama(_oge(resmiGazeteTarihi="2016-04-07", rgTarihi="2016-04-08", mevzuatTertip=5)))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert (oge.mevzuat_no, oge.tertip, oge.rg_tarihi) == ("6698", "5", None)


async def test_okunamayan_tur_bos_metin_olur_oge_kalir_uyari_verir(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatTur=_YOK), _oge(mevzuatId="m2", mevzuatTur=["KANUN"])))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert [(o.tur, o.tr_uri) for o in sonuc.ogeler] == [("", None), ("", None)]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_serbest_metin_alanlari_denetim_karakterlerinden_arindirilir(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatAdi="Sentetik\n\tKanun\x00  Adı", mevzuatTertip="5\n", resmiGazeteSayisi=" 29677 \t(Mükerrer)")))
    (oge,) = (await bedesten.mevzuat_ara(hat.istemci)).ogeler
    assert (oge.ad, oge.tertip, oge.rg_sayisi) == ("Sentetik Kanun Adı", "5", "29677 (Mükerrer)")


async def test_asiri_uzun_ad_kirpilir_asiri_uzun_numara_oge_atlanir(hat_yap):
    hat = hat_yap(_arama(_oge(mevzuatAdi="a" * 5000), _oge(mevzuatId="m2", mevzuatNo="9" * 65)))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert [len(o.ad) for o in sonuc.ogeler] == [bedesten_mevzuat.AD_AZAMI_KARAKTER]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_liste_ogesi_nesne_degilse_atlanir(hat_yap):
    hat = hat_yap(_arama(_oge(), None, "metin", 5, [], toplam=5))
    sonuc = await bedesten.mevzuat_ara(hat.istemci)
    assert len(sonuc.ogeler) == 1
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_bos_sonuc_toplam_sifir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_arama_bos.json")))
    sonuc = await bedesten.mevzuat_ara(hat.istemci, phrase="olmayan")
    assert sonuc == AramaSonucu(ogeler=[], toplam=0, uyarilar=[])


async def test_liste_yok_toplam_sifir_bos_sonuctur(hat_yap):
    hat = hat_yap(json_yanit({"data": {"total": 0}, "metadata": BASARI}))
    assert (await bedesten.mevzuat_ara(hat.istemci)).toplam == 0


@pytest.mark.parametrize(
    "data",
    [
        {"mevzuatList": "x", "total": 1},
        {"mevzuatList": [], "total": "0"},
        {"mevzuatList": [], "total": -1},
        {"mevzuatList": [], "total": True},
        {"mevzuatList": []},
        {"total": 2},
        {"mevzuatList": {}, "total": 0},
    ],
)
async def test_bozuk_data_ayristirma_kaymasi(hat_yap, data):
    hat = hat_yap(json_yanit({"data": data, "metadata": BASARI}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.mevzuat_ara(hat.istemci)
    assert e.value.sebep == "ayristirma_kaymasi"


@pytest.mark.parametrize("govde", [{"data": None}, {"metadata": BASARI}, {"data": []}, {"data": [1]}])
async def test_data_yoksa_ya_nesne_degilse_ayristirma(hat_yap, govde):
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.mevzuat_ara(hat.istemci)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "data_yok")


async def test_kaynak_hatasi_oldugu_gibi_yukselir_ve_adaptor_denemez(hat_yap):
    hat = hat_yap(httpx.Response(429, headers={"Retry-After": "7"}, text="çok hızlı"))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.mevzuat_ara(hat.istemci)
    assert e.value.sebep == "hiz_siniri"
    assert len(hat.istekler) == 1


# --- madde_agaci ----------------------------------------------------------------------------------


async def test_madde_agaci_istegi(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_agaci.json")))
    await bedesten.madde_agaci(hat.istemci, mevzuat_id="104383")
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("POST", AGAC_URL)
    assert istek.headers["content-type"] == "application/json"
    assert hat.govde == {"data": {"mevzuatId": "104383"}, "applicationName": "UyapMevzuat"}


async def test_bolum_dugumu_madde_no_none(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_agaci.json")))
    sonuc = await bedesten.madde_agaci(hat.istemci, mevzuat_id="104383")
    assert isinstance(sonuc, AramaSonucu)
    assert all(isinstance(d, MaddeDugumu) for d in sonuc.ogeler)
    assert sonuc.toplam == 3  # üst düzey düğüm sayısı
    assert sonuc.uyarilar == []
    bolum1, bolum2, madde9 = sonuc.ogeler
    assert (bolum1.madde_id, bolum1.madde_no, bolum1.baslik) == ("sentetik-bolum-1", None, "BİRİNCİ BÖLÜM - Amaç ve Kapsam")
    assert [(c.madde_id, c.madde_no, c.baslik, c.cocuklar) for c in bolum1.cocuklar] == [
        ("sentetik-madde-1", "1", "Amaç", []),
        ("sentetik-madde-2", "2", "Kapsam", []),
    ]
    (ayirim,) = bolum2.cocuklar
    assert ayirim.madde_no is None and ayirim.baslik == "Birinci Ayırım"
    assert [(c.madde_id, c.madde_no) for c in ayirim.cocuklar] == [("sentetik-madde-3", "3"), ("sentetik-madde-3a", "3/A")]
    assert (madde9.madde_no, madde9.cocuklar) == ("9", [])
    assert bolum1.tip == "madde_dugumu" and bolum1.validity_signal is None


async def test_agac_veri_dogrudan_liste_olarak_da_gelebilir(hat_yap):
    govde = fixture("sentetik_mevzuat_agaci.json")
    govde["data"] = govde["data"]["children"]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.madde_agaci(hat.istemci, mevzuat_id="104383")
    assert sonuc.toplam == 3 and sonuc.ogeler[0].madde_no is None


async def test_bos_agac_toplam_sifir(hat_yap):
    hat = hat_yap(_agac())
    assert await bedesten.madde_agaci(hat.istemci, mevzuat_id="1") == AramaSonucu(ogeler=[], toplam=0, uyarilar=[])


@pytest.mark.parametrize(
    ("madde_no", "beklenen", "uyari"),
    [("5", "5", False), (5, "5", False), ("5/A", "5/A", False), (None, None, False), ("", None, False), ("  ", None, False), (0, None, True), (-2, None, True), (True, None, True), (1.5, None, True), (["5"], None, True), ("9" * 65, None, True)],
)
async def test_madde_no_bicimleri(hat_yap, madde_no, beklenen, uyari):
    hat = hat_yap(_agac(_dugum(madde_no=madde_no)))
    sonuc = await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert sonuc.ogeler[0].madde_no == beklenen
    assert sonuc.uyarilar == (["ayristirma_kaymasi_olasi"] if uyari else [])


@pytest.mark.parametrize("baslik", [None, "", 5, ["x"]])
async def test_baslik_yoksa_bos_metin_olur_dugum_kalir(hat_yap, baslik):
    hat = hat_yap(_agac(_dugum(baslik=baslik)))
    sonuc = await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert sonuc.ogeler[0].baslik == ""


async def test_baslik_temizlenir(hat_yap):
    dugum = {"maddeId": "m1", "maddeNo": "1", "maddeBaslik": "Genel\n\tilkeler\x00  (kısa)", "children": []}
    hat = hat_yap(_agac(dugum))
    assert (await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")).ogeler[0].baslik == "Genel ilkeler (kısa)"


@pytest.mark.parametrize("madde_id", [_YOK, None, "", "a b", "../x", "x" * 65, 0, True, ["m"]])
async def test_kimligi_olmayan_ya_da_guvensiz_dugum_alt_agaciyla_atlanir(hat_yap, madde_id):
    bozuk = _dugum(cocuklar=[_dugum("alt", "2")])
    if madde_id is _YOK:
        del bozuk["maddeId"]
    else:
        bozuk["maddeId"] = madde_id
    hat = hat_yap(_agac(bozuk, _dugum("iyi", "3")))
    sonuc = await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert [d.madde_id for d in sonuc.ogeler] == ["iyi"]
    assert sonuc.toplam == 1
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_sayisal_madde_id_okunur(hat_yap):
    hat = hat_yap(_agac(_dugum(madde_id=4521, madde_no=7)))
    assert (await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")).ogeler[0].madde_id == "4521"


async def test_dugum_listesi_nesne_degilse_atlanir_cocuklar_liste_degilse_bos(hat_yap):
    hat = hat_yap(_agac("x", 5, None, _dugum(cocuklar="x"), _dugum("m2", "2", cocuklar=[None, _dugum("m3", "3")])))
    sonuc = await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert [d.madde_id for d in sonuc.ogeler] == ["m1", "m2"]
    assert sonuc.ogeler[0].cocuklar == []
    assert [c.madde_id for c in sonuc.ogeler[1].cocuklar] == ["m3"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


@pytest.mark.parametrize("data", [{"mevzuatId": "1"}, {"children": "x"}, {"children": {}}, {}])
async def test_agac_kok_listesi_yoksa_ayristirma_kaymasi(hat_yap, data):
    hat = hat_yap(json_yanit({"data": data, "metadata": BASARI}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert e.value.sebep == "ayristirma_kaymasi"


def _zincir(derinlik: int) -> dict:
    dugum = _dugum(f"d{derinlik}", str(derinlik))
    for i in range(derinlik - 1, 0, -1):
        dugum = _dugum(f"d{i}", str(i), cocuklar=[dugum])
    return dugum


async def test_agac_derinlik_siniri(hat_yap):
    assert bedesten_mevzuat.AGAC_AZAMI_DERINLIK == 50
    hat = hat_yap(_agac(_zincir(50)))
    sonuc = await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    derinlik, dugum = 1, sonuc.ogeler[0]
    while dugum.cocuklar:
        dugum, derinlik = dugum.cocuklar[0], derinlik + 1
    assert derinlik == 50

    hat = hat_yap(_agac(_zincir(51)))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "madde_agaci_cok_derin")


async def test_agac_dugum_sayisi_siniri(hat_yap):
    assert bedesten_mevzuat.AGAC_AZAMI_DUGUM == 10_000
    sinir = [{"maddeId": f"m{i}", "maddeNo": str(i), "maddeBaslik": "b", "children": []} for i in range(10_000)]
    hat = hat_yap(_agac(*sinir))
    assert (await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")).toplam == 10_000

    hat = hat_yap(_agac(*sinir, _dugum("fazla")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "madde_agaci_cok_buyuk")


async def test_agac_dugum_siniri_atlanan_ve_cocuk_dugumleri_de_sayar(hat_yap):
    cop = [None] * 10_001  # nesne olmayan öğeler de ziyaret edilir
    hat = hat_yap(_agac(_dugum(cocuklar=cop)))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert e.value.ayrinti == "madde_agaci_cok_buyuk"


async def test_madde_agaci_fmte_ayristirma(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_fmte.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.madde_agaci(hat.istemci, mevzuat_id="104383")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "Kayıt sayısı 20'den fazla olamaz")


# --- belge işlemleri: madde_getir, mevzuat_metni, gerekce_getir ------------------------------------

BELGE_ISLEMLERI = [
    pytest.param("madde_getir", "madde_id", BELGE_URL, "sentetik_mevzuat_madde.json", {"documentType": "MADDE", "id": "sentetik-madde-1"}, id="madde"),
    pytest.param("mevzuat_metni", "mevzuat_id", BELGE_URL, "sentetik_mevzuat_metin.json", {"documentType": "MEVZUAT", "id": "104383"}, id="mevzuat"),
    pytest.param("gerekce_getir", "gerekce_id", GEREKCE_URL, "sentetik_mevzuat_gerekce.json", {"gerekceId": "sentetik-gerekce-1"}, id="gerekce"),
]


def _kimlik_degeri(veri: dict) -> str:
    return veri.get("id") or veri["gerekceId"]


@pytest.mark.parametrize(("islem", "parametre", "url", "fixture_adi", "veri"), BELGE_ISLEMLERI)
async def test_belge_istegi_ve_belge(hat_yap, islem, parametre, url, fixture_adi, veri):
    yanit = fixture(fixture_adi)
    hat = hat_yap(json_yanit(yanit))
    belge = await getattr(bedesten, islem)(hat.istemci, **{parametre: _kimlik_degeri(veri)})
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("POST", url)
    assert istek.headers["content-type"] == "application/json"
    assert hat.govde == {"data": veri, "applicationName": "UyapMevzuat"}
    ham = base64.b64decode(yanit["data"]["content"])
    assert isinstance(belge, Belge)
    assert belge.mime == "text/html"
    assert "SENTETİK" in belge.metin
    assert "gizli" not in belge.metin and "menü" not in belge.metin  # script ve nav atılır
    assert belge.kunye is None  # künyeyi kapı önbellekten doldurur
    assert belge.ham_sha256 == hashlib.sha256(ham).hexdigest()
    assert base64.b64decode(belge.ham_b64) == ham
    assert belge.uyarilar == []
    assert len(hat.istekler) == 1


@pytest.mark.parametrize(("islem", "parametre", "url", "fixture_adi", "veri"), BELGE_ISLEMLERI)
async def test_belge_pdf_ve_mime_sezgisi(hat_yap, islem, parametre, url, fixture_adi, veri):
    pdf = fixture("sentetik_belge_pdf.json")
    del pdf["data"]["mimeType"]  # ortak belge çözücü: mime baytlardan anlaşılır
    hat = hat_yap(json_yanit(pdf))
    belge = await getattr(bedesten, islem)(hat.istemci, **{parametre: _kimlik_degeri(veri)})
    assert belge.mime == "application/pdf"
    assert "Sentetik karar metni PDF" in belge.metin


@pytest.mark.parametrize(("islem", "parametre", "url", "fixture_adi", "veri"), BELGE_ISLEMLERI)
async def test_belge_bozuk_icerik_ve_zarf_hatalari_ayristirma(hat_yap, islem, parametre, url, fixture_adi, veri):
    kimlik = _kimlik_degeri(veri)
    hat = hat_yap(json_yanit({"data": None, "metadata": {"FMTY": "ERROR", "FMTE": "belge sorunu"}}))
    with pytest.raises(AdaptorHatasi) as e:
        await getattr(bedesten, islem)(hat.istemci, **{parametre: kimlik})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "belge sorunu")

    bozuk = fixture(fixture_adi)
    bozuk["data"]["content"] = "!!!bozuk!!!"
    hat = hat_yap(json_yanit(bozuk))
    with pytest.raises(AdaptorHatasi) as e:
        await getattr(bedesten, islem)(hat.istemci, **{parametre: kimlik})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "base64_bozuk")

    del bozuk["data"]["content"]
    hat = hat_yap(json_yanit(bozuk))
    with pytest.raises(AdaptorHatasi) as e:
        await getattr(bedesten, islem)(hat.istemci, **{parametre: kimlik})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "icerik_yok")


async def test_madde_getir_cm_service_404(hat_yap, kovalar):
    hat = hat_yap(httpx.Response(404, text='{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}'))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.madde_getir(hat.istemci, madde_id="sentetik-madde-1")
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "belge_servisi")
    assert "cm-service" not in str(e.value)
    assert kovalar.acik_mi("bedesten") is None  # 404 devre açmaz
    assert len(hat.istekler) == 1  # yeniden denenmez


async def test_gerekce_getir_cm_service_404(hat_yap, kovalar):
    hat = hat_yap(httpx.Response(404, text='{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}'))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.gerekce_getir(hat.istemci, gerekce_id="sentetik-gerekce-1")
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "belge_servisi")
    assert "cm-service" not in str(e.value)
    assert kovalar.acik_mi("bedesten") is None
    assert len(hat.istekler) == 1


@pytest.mark.parametrize(("islem", "parametre", "url", "fixture_adi", "veri"), BELGE_ISLEMLERI)
async def test_cm_service_404_her_belge_isleminde_belge_servisi(hat_yap, islem, parametre, url, fixture_adi, veri):
    hat = hat_yap(httpx.Response(404, text="cm-service 404"))
    with pytest.raises(AdaptorHatasi) as e:
        await getattr(bedesten, islem)(hat.istemci, **{parametre: _kimlik_degeri(veri)})
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "belge_servisi")


@pytest.mark.parametrize(("islem", "parametre", "url", "fixture_adi", "veri"), BELGE_ISLEMLERI)
@pytest.mark.parametrize(("kod", "govde"), [(404, "yok"), (500, "cm-service upstream hatası"), (502, "cm-service"), (503, "cm-service")])
async def test_cm_service_olmayan_404_ya_da_5xx_belge_servisi_sayilmaz(hat_yap, islem, parametre, url, fixture_adi, veri, kod, govde):
    hat = hat_yap(httpx.Response(kod, text=govde))
    with pytest.raises(AdaptorHatasi) as e:
        await getattr(bedesten, islem)(hat.istemci, **{parametre: _kimlik_degeri(veri)})
    assert (e.value.sebep, e.value.ayrinti) == (f"http_{kod}", f"HTTP {kod}")


@pytest.mark.parametrize("bos", [None, "", " ", "\n\t "])
async def test_gerekce_id_bos_ayristirma_gerekce_yok(hat_yap, bos):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_gerekce.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.gerekce_getir(hat.istemci, gerekce_id=bos)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gerekce_yok")
    assert hat.istekler == []  # kaynağa hiç gidilmez


GECERSIZ_KIMLIKLER = ["a b", "a/b", "../x", "a?b=1", "a\n", "x" * 65, "ğ", "1;2", 123, b"abc", 4.5, True, ["a"]]


@pytest.mark.parametrize(("islem", "parametre", "url", "fixture_adi", "veri"), [*BELGE_ISLEMLERI, pytest.param("madde_agaci", "mevzuat_id", AGAC_URL, "sentetik_mevzuat_agaci.json", {}, id="agac")])
@pytest.mark.parametrize("kimlik", GECERSIZ_KIMLIKLER)
async def test_gecersiz_kimlik_istek_atmadan_reddedilir(hat_yap, islem, parametre, url, fixture_adi, veri, kimlik):
    hat = hat_yap(json_yanit(fixture(fixture_adi)))
    with pytest.raises(AdaptorHatasi) as e:
        await getattr(bedesten, islem)(hat.istemci, **{parametre: kimlik})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_kimlik")
    assert hat.istekler == []


@pytest.mark.parametrize("islem", ["madde_agaci", "madde_getir", "mevzuat_metni"])
@pytest.mark.parametrize("kimlik", ["", " ", None])
async def test_bos_kimlik_gecersiz_kimlik_yalniz_gerekce_icin_ozel_hata(hat_yap, islem, kimlik):
    parametre = "madde_id" if islem == "madde_getir" else "mevzuat_id"
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_agaci.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await getattr(bedesten, islem)(hat.istemci, **{parametre: kimlik})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_kimlik")
    assert hat.istekler == []


@pytest.mark.parametrize("kimlik", ["a", "A-b_9", "104383", "sentetik-madde-1", "1" * 64])
async def test_gecerli_kimlikler_kabul_edilir(hat_yap, kimlik):
    hat = hat_yap(json_yanit(fixture("sentetik_mevzuat_madde.json")))
    await bedesten.madde_getir(hat.istemci, madde_id=kimlik)
    assert hat.govde["data"] == {"documentType": "MADDE", "id": kimlik}


# --- adaptör, kayıt, manifest ----------------------------------------------------------------------


def test_adaptor_yedi_islemi_ve_kanaryayi_tasir():
    assert set(bedesten.islemler) == {"ara", "getir", *MEVZUAT_ISLEMLERI}
    for islem in MEVZUAT_ISLEMLERI:
        assert bedesten.islemler[islem] is getattr(bedesten, islem) is getattr(bedesten_mevzuat, islem)
        assert inspect.iscoroutinefunction(bedesten.islemler[islem])
    assert isinstance(bedesten, kayit.Adaptor)
    assert kayit.ADAPTORLER["bedesten"] is bedesten


# `mevzuat_turleri` YALNIZ TS adaptöründedir (Arşiv Görev 11, günlük değişiklik takibi; TR işçisi emekli olduğundan Python'a taşınmadı): gerçek manifestte ve Python'un test kopyasında listelenir,
# Python adaptöründe yoktur. Tek kaynak: `servis.TS_YALNIZ_ISLEMLER` (başlangıç denetimi ve yönlendirme de onu okur).
TS_YALNIZ_ISLEMLER = {ad for kaynak, ad in servis.TS_YALNIZ_ISLEMLER if kaynak == "bedesten"}


def test_adaptor_manifestle_uyumludur_ve_butun_islemler_manifestte():
    assert TS_YALNIZ_ISLEMLER == {"mevzuat_turleri"}
    assert not TS_YALNIZ_ISLEMLER & set(bedesten.islemler)  # TS-yalnız işlem Python adaptöründe olmamalı (olsaydı istisna gereksizdir)
    for yol in (GERCEK_MANIFEST, MANIFESTLER / "bedesten.yaml"):
        manifest = manifest_yukle(yol)
        assert set(bedesten.islemler) | TS_YALNIZ_ISLEMLER == set(manifest.islemler)
        for url in (bedesten_mevzuat.MEVZUAT_ARAMA_URL, bedesten_mevzuat.MADDE_AGACI_URL, bedesten_mevzuat.MEVZUAT_BELGE_URL, bedesten_mevzuat.GEREKCE_URL):
            assert url.split("/")[2] in manifest.izinli_hostlar
        assert bedesten_mevzuat.MEVZUAT_RESMI_LINK_SABLONU.split("/")[2] in manifest.izinli_hostlar
        assert manifest.kanarya.islem == "ara"  # yeni kanarya yok


def test_url_ve_istek_alani_sabitleri():
    assert bedesten_mevzuat.MEVZUAT_ARAMA_URL == ARAMA_URL
    assert bedesten_mevzuat.MADDE_AGACI_URL == AGAC_URL
    assert bedesten_mevzuat.MEVZUAT_BELGE_URL == BELGE_URL
    assert bedesten_mevzuat.GEREKCE_URL == GEREKCE_URL
    assert bedesten_mevzuat.MEVZUAT_RESMI_LINK_SABLONU == "https://mevzuat.adalet.gov.tr/mevzuat/{mevzuat_id}"


def test_modul_yeniden_yuklenince_kayit_cakismaz_ve_islemler_ayni_kalir():
    importlib.reload(bedesten)
    importlib.reload(bedesten)
    assert kayit.ADAPTORLER["bedesten"] is bedesten
    assert set(bedesten.islemler) == {"ara", "getir", *MEVZUAT_ISLEMLERI}


@pytest.mark.parametrize("modul", ["hukuk_tr.adaptorler.bedesten_mevzuat", "hukuk_tr.adaptorler._bedesten_ortak", "hukuk_tr.adaptorler.bedesten"])
def test_moduller_tek_basina_ice_aktarilir_dongu_yok(modul):
    """Her modül temiz bir yorumlayıcıda ilk içe aktarılan olsa da yüklenir; yalnız `bedesten` kaydolur."""
    kod = (
        f"import importlib; importlib.import_module({modul!r}); "
        "from hukuk_tr import kayit; print(sorted(kayit.ADAPTORLER))"
    )
    sonuc = subprocess.run([sys.executable, "-c", kod], capture_output=True, text=True, timeout=60, cwd=KOK / "adapters-tr", check=False)
    assert sonuc.returncode == 0, sonuc.stderr
    beklenen = "['bedesten']" if modul.endswith(".bedesten") else "[]"
    assert sonuc.stdout.strip() == beklenen


# --- işçi gövde şemaları (contract/schemas/isci.schema.json: islemler.bedesten.*) --------------------


def test_islem_govde_semalari_gecerli_json_schemadir():
    assert set(isci_sema()["islemler"]["bedesten"]) == set(bedesten.islemler) | TS_YALNIZ_ISLEMLER  # her işlemin şeması var (TS-yalnız işlemler dahil)
    for islem in (*MEVZUAT_ISLEMLERI, *TS_YALNIZ_ISLEMLER):
        Draft202012Validator.check_schema(isci_sema()["islemler"]["bedesten"][islem])


@pytest.mark.parametrize("islem", MEVZUAT_ISLEMLERI)
def test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir(islem):
    imza = inspect.signature(getattr(bedesten, islem)).parameters
    parametreler = {ad for ad in imza if ad != "istemci"}
    sema = isci_sema()["islemler"]["bedesten"][islem]
    assert set(sema["properties"]) == parametreler
    assert set(sema.get("required", [])) == {ad for ad in parametreler if imza[ad].default is inspect.Parameter.empty}
    assert sema["additionalProperties"] is False


def test_sema_kalip_ve_varsayilanlar_adaptorle_ayni():
    sema = isci_sema()["islemler"]["bedesten"]
    for islem, ad in (("madde_agaci", "mevzuat_id"), ("madde_getir", "madde_id"), ("mevzuat_metni", "mevzuat_id"), ("gerekce_getir", "gerekce_id")):
        assert sema[islem]["properties"][ad]["pattern"] == "^" + bedesten.BELGE_KIMLIGI_KALIBI.pattern + "$"
    assert sema["mevzuat_ara"]["properties"]["mevzuat_no"]["pattern"] == "^" + bedesten_mevzuat.MEVZUAT_NO_KALIBI.pattern + "$"
    imza = inspect.signature(bedesten.mevzuat_ara).parameters
    assert (imza["sayfa"].default, imza["boyut"].default) == (1, bedesten_mevzuat.AZAMI_BOYUT)


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"phrase": "kira"},
        {"ad": "İş Kanunu"},
        {"mevzuat_no": "6698"},
        {"turler": ["KANUN"]},
        {"phrase": "   ", "turler": ["YENITUR"], "mevzuat_no": "1", "sayfa": 3, "boyut": 20},
        {"boyut": 250},  # 20'yi aşan boyut reddedilmez: adaptör kırpar ve uyarır
    ],
)
def test_mevzuat_ara_govde_semasi_gecerli_govdeleri_kabul_eder(govde):
    assert not list(govde_dogrulayici("mevzuat_ara").iter_errors(govde))


@pytest.mark.parametrize(
    "govde",
    [
        {"phrase": 5},
        {"phrase": None},
        {"ad": 5},
        {"ad": None},
        {"mevzuat_no": 6698},
        {"mevzuat_no": ""},
        {"mevzuat_no": "6698a"},
        {"mevzuat_no": None},
        {"mevzuat_no": "1" * 13},
        {"turler": []},
        {"turler": [""]},
        {"turler": ["  "]},
        {"turler": [1]},
        {"turler": "KANUN"},
        {"turler": None},
        *[{alan: deger} for alan in ("sayfa", "boyut") for deger in ("1", 0, -1, True, 1.5, None)],
        {"mevzuatNo": "6698"},  # kaynak alan adları değil, adaptör parametreleri
        {"mevzuatAdi": "İş Kanunu"},
        {"pageSize": 10},
        {"bilinmeyen": 1},
    ],
)
def test_mevzuat_ara_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert list(govde_dogrulayici("mevzuat_ara").iter_errors(govde))


@pytest.mark.parametrize(("islem", "ad"), [("madde_agaci", "mevzuat_id"), ("madde_getir", "madde_id"), ("mevzuat_metni", "mevzuat_id"), ("gerekce_getir", "gerekce_id")])
class TestKimlikGovdeleri:
    @pytest.mark.parametrize("kimlik", ["a", "A-b_9", "104383", "1" * 64])
    def test_gecerli_kimlik_kabul_edilir(self, islem, ad, kimlik):
        assert not list(govde_dogrulayici(islem).iter_errors({ad: kimlik}))

    @pytest.mark.parametrize(
        "kimlik", ["", " ", "a b", "a/b", "../x", "a?b=1", "x" * 65, "ğ", 123, None, True, ["a"]]
    )
    def test_gecersiz_kimlik_reddedilir(self, islem, ad, kimlik):
        assert list(govde_dogrulayici(islem).iter_errors({ad: kimlik}))

    def test_eksik_ya_da_fazla_alan_reddedilir(self, islem, ad):
        assert list(govde_dogrulayici(islem).iter_errors({}))
        assert list(govde_dogrulayici(islem).iter_errors({ad: "a1", "ek": 1}))
        assert list(govde_dogrulayici(islem).iter_errors({"id": "a1"}))
        assert list(govde_dogrulayici(islem).iter_errors({"documentId": "a1"}))


# --- uyarı kaydı ----------------------------------------------------------------------------------


async def test_adaptorun_urettigi_butun_uyarilar_kayitli(hat_yap):
    arama = _arama(
        _oge(mevzuatNo="6698/A"),  # tr_uri_uretilemedi
        _oge(mevzuatId="m2", resmiGazeteTarihi="yarın"),  # ayristirma_kaymasi_olasi
        _oge(mevzuatId=_YOK),
    )
    hat = hat_yap(arama, _agac(_dugum(madde_no=0), "bozuk"))
    sonuc = await bedesten.mevzuat_ara(hat.istemci, boyut=250)  # boyut_kirpildi
    agac = await bedesten.madde_agaci(hat.istemci, mevzuat_id="1")
    assert set(sonuc.uyarilar) == {"boyut_kirpildi", "tr_uri_uretilemedi", "ayristirma_kaymasi_olasi"}
    assert set(agac.uyarilar) == {"ayristirma_kaymasi_olasi"}
    for uyari in [*sonuc.uyarilar, *agac.uyarilar]:
        assert uyari in BILINEN_UYARILAR or uyari.startswith(BILINEN_UYARI_ONEKLERI), uyari


def test_yeni_uyari_kayitli():
    assert "tr_uri_uretilemedi" in BILINEN_UYARILAR
    assert BILINEN_UYARI_ONEKLERI == ("bilinmeyen_tur:", "mukerrer_sayi_var:", "bayat_kural:", "veri_yeri_filtre_disi:", "yurt_disi_dogrulanmadi:", "profil_sema_celisiyor:", "profil_celiskisi:", "kaynagi_degisti:", "arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/", "kota_yuzde_80:", "okunamayan_satir/", "takip_geride:", "arsiv_is_dustu:", "arsiv_olu_ileti:", "kota_dolu:")  # tam kayıt; bu modül yeni önek eklemedi (`mukerrer_sayi_var:` Resmî Gazete'nindir; `bayat_kural:`..`profil_sema_celisiyor:` uyum katmanınındır, sonraki üçü arşiv katmanınındır, sonuncusu `kota_yuzde_80:` `kaynak_saglik` arşiv bölümünündür)
