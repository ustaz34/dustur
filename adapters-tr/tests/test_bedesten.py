"""Bedesten içtihat adaptörü testleri (Task 5): `hukuk_tr/adaptorler/bedesten.py`.

Hiçbir test gerçek bir siteye gitmez:

- HTTP katmanı `httpx.MockTransport` ile taklit edilir (istemci manifestten kurulur, kova ve saat sahtedir);
- `gercek_ag_yok` fixture'ı ad çözümlemeyi ve `socket.create_connection`'ı yasaklar;
- fixture'lar `tests/fixtures/bedesten/sentetik_*.json`: uydurma, taraf içermeyen içeriktir.
"""

import base64
import hashlib
import importlib
import inspect
import json
from datetime import UTC, date, datetime

import httpx
import pytest
from bedesten_yardimci import GERCEK_MANIFEST, MANIFESTLER, UA, Hat, fixture, govde_dogrulayici, isci_sema, json_yanit
from jsonschema import Draft202012Validator
from sentetik_yardimci import SENTETIK_AD, belge_sizinti_yok, gunluk_seviyesi_ac, hata_sizinti_yok

from hukuk_tr import kayit
from hukuk_tr import saat as saat_modulu  # `saat` adlı bir fixture (SahteSaat) var
from hukuk_tr.adaptorler import bedesten
from hukuk_tr.http import KovaKayitDefteri
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.zarf import (
    BILINEN_UYARI_ONEKLERI,
    BILINEN_UYARILAR,
    HAM_B64_AZAMI_BAYT,
    AdaptorHatasi,
    AramaSonucu,
    Belge,
    Kunye,
)

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

ARAMA_URL = "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments"
BELGE_URL = "https://bedesten.adalet.gov.tr/emsal-karar/getDocumentContent"

SABIT_SIMDI = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)  # İstanbul'da 15:00, aynı gün


@pytest.fixture
def kovalar(saat):
    return KovaKayitDefteri(saat=saat, uyku=saat.uyku)


@pytest.fixture
def hat_yap(kovalar, saat):
    def yap(*yanitlar: httpx.Response) -> Hat:
        return Hat(kovalar, saat, *yanitlar)

    return yap


@pytest.fixture(autouse=True)
def sabit_saat(monkeypatch):
    monkeypatch.setattr(saat_modulu, "simdi_utc", lambda: SABIT_SIMDI)


# --- tarih sınırları ------------------------------------------------------------------------------


async def test_tek_tarafli_tarih_iki_tarafa_tamamlanir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], tarih_bas=date(2025, 1, 1))
    veri = hat.govde["data"]
    assert veri["kararTarihiStart"] == "2024-12-31T21:00:00.000Z"
    assert veri["kararTarihiEnd"] == "2026-12-19T20:59:59.999Z"  # eksik bitiş: bugün (İstanbul)

    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], tarih_bit=date(2025, 12, 31))
    veri = hat.govde["data"]
    assert veri["kararTarihiStart"] == "1899-12-31T21:00:00.000Z"  # ALT_SINIR_TARIHI: sabit +03:00 ile 1900-01-01 00:00
    assert veri["kararTarihiEnd"] == "2025-12-31T20:59:59.999Z"


async def test_tarihsiz_arama_da_iki_alani_gonderir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    veri = hat.govde["data"]
    assert veri["kararTarihiStart"] == "1899-12-31T21:00:00.000Z"
    assert veri["kararTarihiEnd"] == "2026-12-19T20:59:59.999Z"


def test_alt_sinir_sabiti_adlidir():
    assert bedesten.ALT_SINIR_TARIHI == date(1900, 1, 1)
    assert bedesten.FMTY_BASARI == "SUCCESS"


async def test_alt_sinir_sabit_ofsetle_gonderilir_gercek_tarihler_zoneinfo_ile(hat_yap):
    # eksik başlangıç: sentinel, sabit +03:00 (İstanbul'un 1900'deki LMT ofseti +01:56:56 kullanılmaz)
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["KYB"], tarih_bit=date(2025, 12, 31))
    assert hat.govde["data"]["kararTarihiStart"] == "1899-12-31T21:00:00.000Z"
    # aynı gün AÇIKÇA verilirse gerçek bir tarihtir: zoneinfo (1900'de +01:56:56)
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["KYB"], tarih_bas=date(1900, 1, 1), tarih_bit=date(2025, 12, 31))
    assert hat.govde["data"]["kararTarihiStart"] == "1899-12-31T22:03:04.000Z"


async def test_alt_sinirdan_once_biten_aralik_gecersizdir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["KYB"], tarih_bit=date(1899, 6, 1))
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_tarih_araligi")
    assert hat.istekler == []


async def test_bugun_utc_degil_istanbul_gunune_gore_hesaplanir(hat_yap, monkeypatch):
    monkeypatch.setattr(saat_modulu, "simdi_utc", lambda: datetime(2026, 12, 19, 22, 30, tzinfo=UTC))  # İstanbul'da 20 Aralık 01:30
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], tarih_bas=date(2026, 12, 20))
    assert hat.govde["data"]["kararTarihiStart"] == "2026-12-19T21:00:00.000Z"
    assert hat.govde["data"]["kararTarihiEnd"] == "2026-12-20T20:59:59.999Z"


@pytest.mark.parametrize(
    ("gun", "baslangic", "bitis"),
    [
        (date(2015, 7, 15), "2015-07-14T21:00:00.000Z", "2015-07-15T20:59:59.999Z"),  # yaz saati UTC+3
        (date(2015, 1, 15), "2015-01-14T22:00:00.000Z", "2015-01-15T21:59:59.999Z"),  # kış saati UTC+2
        (date(2015, 3, 29), "2015-03-28T22:00:00.000Z", "2015-03-29T20:59:59.999Z"),  # geçiş günü: iki ofset
        (date(2016, 12, 1), "2016-11-30T21:00:00.000Z", "2016-12-01T20:59:59.999Z"),  # kalıcı +03 dönemi
    ],
)
async def test_2015_tarihi_zoneinfo_ile_hesaplanir(hat_yap, gun, baslangic, bitis):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], tarih_bas=gun, tarih_bit=gun)
    veri = hat.govde["data"]
    assert (veri["kararTarihiStart"], veri["kararTarihiEnd"]) == (baslangic, bitis)


# --- istek gövdesi --------------------------------------------------------------------------------


async def test_istek_govdesi_ucu_basliklari_ve_bos_alanlari(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_yargitay.json")))
    await bedesten.ara(
        hat.istemci,
        phrase="sentetik kelime",
        turler=["YARGITAYKARARI", "KYB"],
        tarih_bas=date(2025, 1, 1),
        tarih_bit=date(2025, 12, 31),
        sayfa=2,
        boyut=25,
    )
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("POST", ARAMA_URL)
    assert istek.headers["content-type"] == "application/json"
    assert istek.headers["user-agent"] == UA  # UA'yı istemci koyar
    assert hat.govde == {
        "data": {
            "pageSize": 25,
            "pageNumber": 2,
            "itemTypeList": ["YARGITAYKARARI", "KYB"],
            "phrase": "sentetik kelime",
            "kararTarihiStart": "2024-12-31T21:00:00.000Z",
            "kararTarihiEnd": "2025-12-31T20:59:59.999Z",
            "sortFields": ["KARAR_TARIHI"],
            "sortDirection": "desc",
        },
        "applicationName": "UyapMevzuat",
        "paging": True,
    }


@pytest.mark.parametrize("bos", [None, "", "   "])
async def test_bos_phrase_ve_birim_adi_gonderilmez(hat_yap, bos):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, phrase=bos, birim_adi=bos, turler=["YARGITAYKARARI"])
    veri = hat.govde["data"]
    assert "phrase" not in veri
    assert "birimAdi" not in veri
    for alan in ("esasNoYil", "esasNoSira", "kararNoYil", "kararNoSira"):
        assert alan not in veri


async def test_esas_parametreleri_govdeye_yazilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_yargitay.json")))
    await bedesten.ara(
        hat.istemci,
        turler=["YARGITAYKARARI"],
        birim_adi="3. Hukuk Dairesi",
        esas_yil=2024,
        esas_sira=1234,
        karar_yil=2025,
        karar_sira=55,
    )
    veri = hat.govde["data"]
    assert veri["birimAdi"] == "3. Hukuk Dairesi"
    assert (veri["esasNoYil"], veri["esasNoSira"]) == (2024, 1234)
    assert (veri["kararNoYil"], veri["kararNoSira"]) == (2025, 55)


async def test_yalniz_verilen_esas_alani_yazilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], esas_yil=2024)
    veri = hat.govde["data"]
    assert veri["esasNoYil"] == 2024
    assert not {"esasNoSira", "kararNoYil", "kararNoSira"} & veri.keys()


@pytest.mark.parametrize(("boyut", "gonderilen", "uyari"), [(500, 100, True), (101, 100, True), (100, 100, False), (1, 1, False)])
async def test_boyut_100u_asarsa_kirpilir_ve_uyari(hat_yap, boyut, gonderilen, uyari):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], boyut=boyut)
    assert hat.govde["data"]["pageSize"] == gonderilen
    assert ("boyut_kirpildi" in sonuc.uyarilar) is uyari


# --- girdi doğrulama (istek atılmadan) ------------------------------------------------------------


@pytest.mark.parametrize(
    ("parametreler", "ayrinti"),
    [
        ({"turler": []}, "gecersiz_tur"),
        ({"turler": ["YARGITAYKARARI", ""]}, "gecersiz_tur"),
        ({"turler": "YARGITAYKARARI"}, "gecersiz_tur"),
        ({"turler": ["KYB"], "sayfa": 0}, "gecersiz_sayfalama"),
        ({"turler": ["KYB"], "boyut": 0}, "gecersiz_sayfalama"),
        ({"turler": ["KYB"], "boyut": True}, "gecersiz_sayfalama"),
        ({"turler": ["KYB"], "tarih_bas": date(2025, 2, 1), "tarih_bit": date(2025, 1, 1)}, "gecersiz_tarih_araligi"),
        ({"turler": ["KYB"], "tarih_bas": date(2027, 1, 1)}, "gecersiz_tarih_araligi"),  # bitiş bugün (2026-12-19)
        ({"turler": ["KYB"], "tarih_bas": "01.01.2025"}, "gecersiz_tarih"),
        ({"turler": ["KYB"], "tarih_bit": 20250101}, "gecersiz_tarih"),
        ({"turler": ["KYB"], "tarih_bas": datetime(2025, 1, 1)}, "gecersiz_tarih"),
        ({"turler": ["KYB"], "tarih_bas": date(1, 1, 1)}, "gecersiz_tarih"),  # UTC'ye çevrilemez
        ({"turler": ["KYB"], "phrase": 5}, "gecersiz_phrase"),
        ({"turler": ["KYB"], "phrase": ["kira"]}, "gecersiz_phrase"),
        ({"turler": ["KYB"], "phrase": b"kira"}, "gecersiz_phrase"),
        ({"turler": ["KYB"], "phrase": True}, "gecersiz_phrase"),
        ({"turler": ["KYB"], "birim_adi": 3}, "gecersiz_birim_adi"),
        ({"turler": ["KYB"], "birim_adi": {"ad": "x"}}, "gecersiz_birim_adi"),
        *[
            ({"turler": ["KYB"], alan: deger}, "gecersiz_esas_karar_no")
            for alan in ("esas_yil", "esas_sira", "karar_yil", "karar_sira")
            for deger in ("2024", 2024.5, 2024.0, True, False, 0, -1, [2024], {"a": 1})
        ],
    ],
)
async def test_gecersiz_girdi_istek_atmadan_ayristirma_hatasi(hat_yap, parametreler, ayrinti):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, **parametreler)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", ayrinti)
    assert hat.istekler == []


# --- yanıt zarfı ----------------------------------------------------------------------------------


async def test_fmte_dolu_ayristirma(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_fmte.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert e.value.sebep == "ayristirma"
    assert e.value.ayrinti == "Sentetik hata: kayıt sayısı sınırı aşıldı"


async def test_fmte_dolu_ise_data_olsa_bile_hata(hat_yap):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["metadata"]["FMTE"] = "bir sorun"
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bir sorun")


async def test_fmty_basari_degilse_fmte_bos_olsa_da_hata(hat_yap):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["metadata"] = {"FMTY": "ERROR", "FMTE": ""}
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert e.value.sebep == "ayristirma"
    assert e.value.ayrinti == "FMTY=ERROR"


@pytest.mark.parametrize("metadata", [{"FMTE": ""}, {"FMTE": None}, {}, None, {"FMTY": None, "FMTE": ""}])
async def test_fmty_yoksa_ve_fmte_bossa_basari_sayilir(hat_yap, metadata):
    govde = fixture("sentetik_arama_yargitay.json")
    if metadata is None:
        del govde["metadata"]
    else:
        govde["metadata"] = metadata
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.toplam == 2


@pytest.mark.parametrize("govde", [{"data": None}, {"metadata": {"FMTY": "SUCCESS"}}, {"data": []}, []])
async def test_data_yoksa_ya_null_ise_ayristirma(hat_yap, govde):
    hat = hat_yap(json_yanit(govde) if isinstance(govde, dict) else httpx.Response(200, json=govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert e.value.sebep == "ayristirma"


async def test_data_null_fmte_bos_ise_ayrinti_data_yok(hat_yap):
    hat = hat_yap(json_yanit({"data": None, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "data_yok")


@pytest.mark.parametrize("fmte", ["   ", "\n", None, ""])
async def test_bosluk_fmte_bos_sayilir(hat_yap, fmte):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["metadata"]["FMTE"] = fmte
    hat = hat_yap(json_yanit(govde))
    assert (await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])).toplam == 2


async def test_fmte_ayrintisi_sinirlanir_ve_denetim_karakteri_icermez(hat_yap):
    govde = {"data": None, "metadata": {"FMTY": "ERROR", "FMTE": "a\nb\x00" + "x" * 500}}
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert len(e.value.ayrinti) <= 200
    assert e.value.ayrinti.startswith("a b ")
    assert "\n" not in e.value.ayrinti and "\x00" not in e.value.ayrinti


@pytest.mark.parametrize(
    "data",
    [
        {"emsalKararList": "yok", "total": 1},
        {"emsalKararList": [], "total": "5"},
        {"emsalKararList": [], "total": -1},
        {"total": 3},
        {"emsalKararList": []},
    ],
)
async def test_bozuk_data_ayristirma_kaymasi(hat_yap, data):
    hat = hat_yap(json_yanit({"data": data, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert e.value.sebep == "ayristirma_kaymasi"


async def test_bos_sonuc_toplam_sifir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert isinstance(sonuc, AramaSonucu)
    assert (sonuc.ogeler, sonuc.toplam, sonuc.uyarilar) == ([], 0, [])


async def test_liste_yok_toplam_sifir_bos_sonuctur(hat_yap):
    hat = hat_yap(json_yanit({"data": {"total": 0}, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert (sonuc.ogeler, sonuc.toplam) == ([], 0)


async def test_kaynak_hatasi_oldugu_gibi_yukselir_ve_adaptor_denemez(hat_yap):
    hat = hat_yap(httpx.Response(500, text="hata"))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert e.value.sebep == "http_500"
    assert len(hat.istekler) == 1  # adaptör yeniden denemez


# --- künye ----------------------------------------------------------------------------------------


async def test_yargitay_kunye_mahkeme_yargitay_daire_birimadi(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_yargitay.json")))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI", "KYB"])
    assert sonuc.toplam == 2
    assert sonuc.uyarilar == []
    yargitay, kyb = sonuc.ogeler
    assert yargitay == Kunye(
        tip="karar",
        kaynak="bedesten",
        kimlik="bedesten:sentetik-yargitay-1",
        tur="YARGITAYKARARI",
        mahkeme="Yargıtay",
        daire="3. Hukuk Dairesi",
        esas_no="2024/1234",
        karar_no="2025/55",
        karar_tarihi=date(2025, 1, 1),  # 2024-12-31T21:00Z = Türkiye gece yarısı
        resmi_link="https://mevzuat.adalet.gov.tr/ictihat/sentetik-yargitay-1",
        tr_uri="tr://yargitay/3-hukuk-dairesi/2024-1234/2025-55",
    )
    assert (kyb.tur, kyb.mahkeme, kyb.daire) == ("KYB", "Yargıtay", "5. Ceza Dairesi")
    assert kyb.kimlik == "bedesten:sentetik-kyb-1"
    assert kyb.tr_uri == "tr://yargitay/5-ceza-dairesi/2023-88/2024-17"
    assert kyb.karar_tarihi == date(2024, 6, 15)
    assert kyb.ilk_derece_kaynagi is None and kyb.alt_mahkeme is None and kyb.es_kimlikler == []


async def test_yerel_kunye_dogrudan_metin_mahkeme_birimadi_daire_none(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_yerel.json")))
    sonuc = await bedesten.ara(hat.istemci, turler=["YERELHUKUK", "ISTINAFHUKUK"])
    yerel, istinaf = sonuc.ogeler
    assert yerel == Kunye(
        tip="karar",
        kaynak="bedesten",
        kimlik="bedesten:sentetik-yerel-1",
        tur="YERELHUKUK",
        mahkeme="Örnekşehir 5. Asliye Hukuk Mahkemesi",
        daire=None,
        esas_no="2023/77",
        karar_no="2024/101",
        karar_tarihi=date(2024, 3, 15),
        resmi_link="https://mevzuat.adalet.gov.tr/ictihat/sentetik-yerel-1",
        tr_uri="tr://yerel/orneksehir-5-asliye-hukuk-mahkemesi/2023-77/2024-101",
        ilk_derece_kaynagi="dogrudan_metin",
    )
    assert (istinaf.tur, istinaf.mahkeme, istinaf.daire) == (
        "ISTINAFHUKUK",
        "Örnekşehir Bölge Adliye Mahkemesi 2. Hukuk Dairesi",
        None,
    )
    assert istinaf.ilk_derece_kaynagi is None  # yalnız YERELHUKUK
    assert istinaf.tr_uri == "tr://istinaf/orneksehir-bolge-adliye-mahkemesi-2-hukuk-dairesi/2024-9/2024-15"


async def test_danistay_unknown_eksik_esas_karisik_sonuc(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_karisik.json")))
    sonuc = await bedesten.ara(hat.istemci, turler=["DANISTAYKARAR", "YARGITAYKARARI"])
    assert sonuc.toplam == 17  # sunucunun toplamı; atlanan öğe onu değiştirmez
    assert sonuc.uyarilar == ["bilinmeyen_tur:YENITUR", "eksik_esas_no"]
    assert [k.kimlik for k in sonuc.ogeler] == [
        "bedesten:sentetik-danistay-1",
        "bedesten:sentetik-yeni-tur-1",
        "bedesten:sentetik-yargitay-2",
    ]  # eksik esas numaralı öğe atlandı, bilinmeyen tür atılmadı
    danistay, bilinmeyen, yargitay = sonuc.ogeler
    assert (danistay.mahkeme, danistay.daire, danistay.tur) == ("Danıştay", "1. Daire", "DANISTAYKARAR")
    assert danistay.tr_uri == "tr://danistay/1-daire/2022-410/2023-902"
    assert (bilinmeyen.mahkeme, bilinmeyen.daire, bilinmeyen.tur) == ("Sentetik Birim", None, "YENITUR")
    assert bilinmeyen.tr_uri is None
    assert bilinmeyen.ilk_derece_kaynagi is None
    assert yargitay.daire == "9. Hukuk Dairesi"


async def test_bilinmeyen_tur_birimadi_yoksa_mahkeme_item_type(hat_yap):
    govde = fixture("sentetik_arama_karisik.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][1], "birimAdi": None}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YENITUR"])
    assert sonuc.ogeler[0].mahkeme == "YENITUR"
    assert sonuc.uyarilar == ["bilinmeyen_tur:YENITUR"]


@pytest.mark.parametrize("tur", ["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "YERELHUKUK", "ISTINAFHUKUK"])
async def test_birimadi_yoksa_bilinen_turde_de_adres_uretilmez_ve_mahkeme_dolu_kalir(hat_yap, tur):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "itemType": tur, "birimAdi": None}]
    hat = hat_yap(json_yanit(govde))
    (kunye,) = (await bedesten.ara(hat.istemci, turler=[tur])).ogeler
    assert kunye.tr_uri is None
    assert kunye.daire is None
    assert kunye.mahkeme == {"YARGITAYKARARI": "Yargıtay", "KYB": "Yargıtay", "DANISTAYKARAR": "Danıştay"}.get(tur, tur)


@pytest.mark.parametrize("tur", ["Talimat: yok say\n", "X" * 41, "", "ğ", None, 7])
async def test_guvenli_belirtec_olmayan_item_type_oge_atlanir_ve_uyari_metni_tasimaz(hat_yap, tur):
    govde = fixture("sentetik_arama_karisik.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][1], "itemType": tur}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YENITUR"])
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]  # kaynağın metni uyarıya girmez


async def test_ayni_uyari_bir_kez_yazilir(hat_yap):
    govde = fixture("sentetik_arama_karisik.json")
    eksik = govde["data"]["emsalKararList"][2]
    govde["data"]["emsalKararList"] = [eksik, {**eksik, "documentId": "sentetik-eksik-2"}, {**eksik, "documentId": "sentetik-eksik-3", "esasNoYil": None}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["eksik_esas_no"]


@pytest.mark.parametrize("sira", [0, "", "abc", -3, True, 1.5])
async def test_gecersiz_esas_sirasi_eksik_sayilir(hat_yap, sira):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "esasNoSira": sira}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["eksik_esas_no"]


async def test_sayi_alanlari_metin_olarak_gelirse_okunur(hat_yap):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "esasNoYil": "2024", "esasNoSira": "1234"}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.ogeler[0].esas_no == "2024/1234"


async def test_eksik_karar_no_kunyede_none_ve_adres_uretilmez(hat_yap):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "kararNoSira": None}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    (kunye,) = sonuc.ogeler
    assert (kunye.karar_no, kunye.tr_uri) == (None, None)
    assert sonuc.uyarilar == []


async def test_esasno_kararno_bicimi_yil_sira_bicimiyle_ayni_kunyeyi_uretir(hat_yap):
    """Canlı ölçüm `esasNo`/`kararNo` metinlerini gösterir; plan metni `...Yil`/`...Sira` der: ikisi de aynı çıktıyı verir."""
    hat = hat_yap(json_yanit(fixture("sentetik_arama_yargitay.json")), json_yanit(fixture("sentetik_arama_esasno.json")))
    yil_sira = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI", "KYB"])
    metin = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI", "KYB"])
    assert metin.ogeler == yil_sira.ogeler
    assert metin.uyarilar == yil_sira.uyarilar == []
    assert [(k.esas_no, k.karar_no, k.tr_uri) for k in metin.ogeler] == [
        ("2024/1234", "2025/55", "tr://yargitay/3-hukuk-dairesi/2024-1234/2025-55"),
        ("2023/88", "2024/17", "tr://yargitay/5-ceza-dairesi/2023-88/2024-17"),
    ]


def _tek_oge(**alanlar):
    """Yargıtay fixture'ının ilk öğesinden numara alanları çıkarılıp `alanlar` eklenmiş yanıt."""
    govde = fixture("sentetik_arama_yargitay.json")
    oge = {a: d for a, d in govde["data"]["emsalKararList"][0].items() if not a.startswith(("esasNo", "kararNo"))}
    govde["data"]["emsalKararList"] = [{**oge, **alanlar}]
    return json_yanit(govde)


@pytest.mark.parametrize(
    "esas",
    ["2024/1234", " 2024/1234 ", "\t2024/1234\n", "2024-1234", "2024 / 1234", "2024 - 1234", "2024/ 1234", "2024 -1234"],
)
async def test_esasno_ve_kararno_metinleri_yil_sira_bicimine_normalize_edilir(hat_yap, esas):
    hat = hat_yap(_tek_oge(esasNo=esas, kararNo=esas.replace("1234", "55").replace("2024", "2025")))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    (kunye,) = sonuc.ogeler
    assert (kunye.esas_no, kunye.karar_no) == ("2024/1234", "2025/55")
    assert kunye.tr_uri == "tr://yargitay/3-hukuk-dairesi/2024-1234/2025-55"
    assert sonuc.uyarilar == []


async def test_esasno_metni_yil_sira_alanlarina_tercih_edilir(hat_yap):
    hat = hat_yap(_tek_oge(esasNo="2024/1234", kararNo="2025/55", esasNoYil=2020, esasNoSira=1, kararNoYil=2020, kararNoSira=2))
    (kunye,) = (await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])).ogeler
    assert (kunye.esas_no, kunye.karar_no) == ("2024/1234", "2025/55")


@pytest.mark.parametrize("bos", [None, "", "   ", 20241234, ["2024/1234"], {"a": 1}])
async def test_esasno_yoksa_ya_bossa_yil_sira_yedegi_kullanilir(hat_yap, bos):
    hat = hat_yap(_tek_oge(esasNo=bos, kararNo=bos, esasNoYil=2024, esasNoSira=1234, kararNoYil=2025, kararNoSira=55))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    (kunye,) = sonuc.ogeler
    assert (kunye.esas_no, kunye.karar_no) == ("2024/1234", "2025/55")
    assert sonuc.uyarilar == []


async def test_esasno_var_karar_no_yil_sira_yedegiyle_karisik_sekil(hat_yap):
    hat = hat_yap(_tek_oge(esasNo="2024/1234", kararNoYil=2025, kararNoSira=55))
    (kunye,) = (await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])).ogeler
    assert (kunye.esas_no, kunye.karar_no) == ("2024/1234", "2025/55")


@pytest.mark.parametrize("bozuk", ["E.2024/12", "12/34", "2024/", "/55", "abc", "2024/12/3", "2024/1x", "２０２４/１２", "2024//12"])
async def test_bozuk_esas_no_bicimi_oge_kalir_kirpilmis_gecer_ve_uyari_verir(hat_yap, bozuk):
    hat = hat_yap(_tek_oge(esasNo=f"  {bozuk}  ", kararNo="2025/55"))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    (kunye,) = sonuc.ogeler  # öğe atılmaz
    assert kunye.esas_no == bozuk  # olduğu gibi, yalnız kırpılmış
    assert kunye.karar_no == "2025/55"
    assert kunye.tr_uri is None  # YYYY/N olmayan numarayla adres uydurulmaz
    assert sonuc.uyarilar == ["esas_no_bicimi"]


async def test_bozuk_karar_no_bicimi_da_uyari_verir(hat_yap):
    hat = hat_yap(_tek_oge(esasNo="2024/1234", kararNo="K-55"))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    (kunye,) = sonuc.ogeler
    assert (kunye.esas_no, kunye.karar_no, kunye.tr_uri) == ("2024/1234", "K-55", None)
    assert sonuc.uyarilar == ["esas_no_bicimi"]


async def test_yil_sira_yedegi_4_haneli_olmayan_yil_icin_de_bicim_uyarisi_verir(hat_yap):
    hat = hat_yap(_tek_oge(esasNoYil=99, esasNoSira=5, kararNoYil=2025, kararNoSira=55))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    (kunye,) = sonuc.ogeler
    assert (kunye.esas_no, kunye.tr_uri) == ("99/5", None)
    assert sonuc.uyarilar == ["esas_no_bicimi"]


async def test_bicim_uyarisi_bir_kez_yazilir_ve_kaynak_metni_siniri_asmaz(hat_yap):
    govde = fixture("sentetik_arama_yargitay.json")
    ilk, ikinci = govde["data"]["emsalKararList"]
    ilk = {a: d for a, d in ilk.items() if not a.startswith(("esasNo", "kararNo"))}
    ikinci = {a: d for a, d in ikinci.items() if not a.startswith(("esasNo", "kararNo"))}
    govde["data"]["emsalKararList"] = [{**ilk, "esasNo": "x\ny\x00" + "z" * 200, "kararNo": "2025/55"}, {**ikinci, "esasNo": "yok", "kararNo": "yok"}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.uyarilar == ["esas_no_bicimi"]
    assert len(sonuc.ogeler[0].esas_no) == 64
    assert sonuc.ogeler[0].esas_no.startswith("x y z")
    assert "\n" not in sonuc.ogeler[0].esas_no and "\x00" not in sonuc.ogeler[0].esas_no
    assert (sonuc.ogeler[1].esas_no, sonuc.ogeler[1].karar_no) == ("yok", "yok")


@pytest.mark.parametrize(
    "alanlar",
    [
        {},
        {"esasNo": None, "kararNo": "2025/55"},
        {"esasNo": "", "kararNo": "2025/55"},
        {"esasNo": "  ", "kararNo": "2025/55"},
        {"esasNo": "\x00", "kararNo": "2025/55"},
        {"esasNo": 123, "kararNo": "2025/55"},
        {"esasNoYil": 2024, "kararNo": "2025/55"},  # yarım yedek: sıra yok
        {"esasNoSira": 1234, "kararNo": "2025/55"},
        {"esasNo": "", "esasNoYil": 2024, "esasNoSira": 0},
    ],
)
async def test_iki_sekilde_de_esas_no_yoksa_oge_atlanir(hat_yap, alanlar):
    hat = hat_yap(_tek_oge(**alanlar))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["eksik_esas_no"]


async def test_karar_no_hic_yoksa_none_ve_uyari_yok_esasno_sekliyle_de(hat_yap):
    hat = hat_yap(_tek_oge(esasNo="2024/1234"))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    (kunye,) = sonuc.ogeler
    assert (kunye.esas_no, kunye.karar_no, kunye.tr_uri) == ("2024/1234", None, None)
    assert sonuc.uyarilar == []


async def test_istek_parametreleri_esas_yil_sira_olarak_kalir_esasno_diye_gonderilmez(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_esasno.json")))
    await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], esas_yil=2024, esas_sira=1234, karar_yil=2025, karar_sira=55)
    veri = hat.govde["data"]
    assert (veri["esasNoYil"], veri["esasNoSira"], veri["kararNoYil"], veri["kararNoSira"]) == (2024, 1234, 2025, 55)
    assert "esasNo" not in veri and "kararNo" not in veri


@pytest.mark.parametrize(
    ("tarih", "beklenen"),
    [
        ("2024-12-31T21:00:00.000Z", date(2025, 1, 1)),
        ("2025-01-01T00:00:00.000+03:00", date(2025, 1, 1)),
        ("2025-01-01T00:00:00", date(2025, 1, 1)),
        ("2025-01-01", date(2025, 1, 1)),
        ("01.01.2025", date(2025, 1, 1)),
        (None, None),
        ("", None),
    ],
)
async def test_karar_tarihi_bicimleri(hat_yap, tarih, beklenen):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "kararTarihi": tarih}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.ogeler[0].karar_tarihi == beklenen
    assert sonuc.uyarilar == []


@pytest.mark.parametrize("tarih", ["yarın", "2025-13-45", 20250101, ["x"], "9999-12-31T23:59:59Z"])
async def test_okunamayan_karar_tarihi_oge_kalir_ve_kayma_uyarisi(hat_yap, tarih):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "kararTarihi": tarih}]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert len(sonuc.ogeler) == 1 and sonuc.ogeler[0].karar_tarihi is None
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


@pytest.mark.parametrize("belge_id", [None, "", "a b", "a/b", "../x", "x" * 65, 12345, "ğ"])
async def test_gecersiz_belge_kimligi_olan_oge_atlanir(hat_yap, belge_id):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "documentId": belge_id}, govde["data"]["emsalKararList"][1]]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert [k.kimlik for k in sonuc.ogeler] == ["bedesten:sentetik-kyb-1"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_liste_ogesi_nesne_degilse_atlanir(hat_yap):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["data"]["emsalKararList"] = ["x", None, govde["data"]["emsalKararList"][0]]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert [k.kimlik for k in sonuc.ogeler] == ["bedesten:sentetik-yargitay-1"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_boyut_kirpildi_uyarisi_ogelerin_onunde(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_karisik.json")))
    sonuc = await bedesten.ara(hat.istemci, turler=["DANISTAYKARAR"], boyut=250)
    assert sonuc.uyarilar == ["boyut_kirpildi", "bilinmeyen_tur:YENITUR", "eksik_esas_no"]


# --- gerçek yanıt yapısı (2026-12-20 ölçümü) --------------------------------------------------------
#
# `sentetik_arama_gercek_yapi.json`: kanarya sorgusunun (YARGITAYKARARI, "kira", 2025, boyut 1) 2026-12-20 06:47 UTC'de kaydedilmiş GERÇEK yanıtının YAPISI (alan adları,
# tipler, iç içe nesneler); içerik sentetik. Gerçek kayıt git'te yok (`.ornekler/`, kişi adı içerebilir). Sentetik fixture'lar `itemType`'ı DİZE yazdığı için gözden kaçan
# hata: gerçek `itemType` bir NESNEdir (`{name, description}`); adaptör düz metin bekleyip her öğeyi atlıyordu (0 öğe, `toplam` dolu). Aynı yanıtta `metadata.FMTE` dolu bir
# BAŞARI iletisidir ("İşlem başarıyla gerçekleştirildi!"): `FMTE` boş olacak varsayımı yanıtın tamamını reddederdi.

GERCEK_YAPI = "sentetik_arama_gercek_yapi.json"
BILINEN_TURLER = ["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "YERELHUKUK", "ISTINAFHUKUK"]


def _turlu(item_type, **ek):
    """Gerçek yapıdaki fixture'ın tek öğesinin `itemType` değerini (ve istenen öteki alanları) değiştirir."""
    govde = fixture(GERCEK_YAPI)
    govde["data"]["emsalKararList"] = [{**govde["data"]["emsalKararList"][0], "itemType": item_type, **ek}]
    return govde


def test_gercek_yapi_fixture_i_gercek_yapiyi_tasir():
    govde = fixture(GERCEK_YAPI)
    assert govde["_kaynak_notu"] == "yapı 2026-12-20 gerçek yanıttan, içerik sentetik"
    (oge,) = govde["data"]["emsalKararList"]
    assert list(oge) == [
        "documentId", "itemType", "birimId", "birimAdi", "esasNoYil", "esasNoSira", "kararNoYil", "kararNoSira",
        "kararTuru", "kararTarihi", "kararTarihiStr", "kesinlesmeDurumu", "kararNo", "esasNo",
    ]  # fmt: skip
    assert list(oge["itemType"]) == ["name", "description"]  # NESNE (dize değil)
    assert oge["itemType"]["name"] == "YARGITAYKARARI"
    assert oge["kararTarihi"].endswith("+00:00")  # `Z` değil, ofsetli
    assert (oge["birimId"], oge["kararTuru"], oge["kesinlesmeDurumu"]) == (None, None, None)
    assert oge["documentId"].isdigit() and len(oge["documentId"]) == 10
    assert list(govde["data"]) == ["emsalKararList", "total", "start"]
    assert list(govde["metadata"]) == ["FMTY", "FMC", "FMTE", "FMU", "PTID", "TID", "SID"]
    assert govde["metadata"]["FMTE"] == "İşlem başarıyla gerçekleştirildi!"  # dolu başarı iletisi


async def test_gercek_yapidaki_oge_item_type_nesnesi_okunur_ve_kunye_kurulur(hat_yap):
    hat = hat_yap(json_yanit(fixture(GERCEK_YAPI)))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.uyarilar == []
    assert sonuc.toplam == 7  # kaynağın toplamı (liste tek öğeli: `boyut=1`)
    assert sonuc.ogeler == [
        Kunye(
            tip="karar",
            kaynak="bedesten",
            kimlik="bedesten:0000000001",
            tur="YARGITAYKARARI",  # `itemType.name`; `description` künyeye girmez
            mahkeme="Yargıtay",
            daire="9. Hukuk Dairesi",
            esas_no="2020/1",
            karar_no="2021/2",
            karar_tarihi=date(2021, 3, 15),  # 2021-03-14T21:00:00.000+00:00 = Türkiye gece yarısı
            resmi_link="https://mevzuat.adalet.gov.tr/ictihat/0000000001",
            tr_uri="tr://yargitay/9-hukuk-dairesi/2020-1/2021-2",
        )
    ]


@pytest.mark.parametrize("tur", BILINEN_TURLER)
async def test_item_type_dize_ad_aciklama_nesnesi_ve_yalniz_ad_ayni_kunyeyi_uretir(hat_yap, tur):
    kunyeler = []
    for item_type in (tur, {"name": tur, "description": "Sentetik açıklama"}, {"name": tur}):
        hat = hat_yap(json_yanit(_turlu(item_type)))
        sonuc = await bedesten.ara(hat.istemci, turler=[tur])
        assert sonuc.uyarilar == [], item_type
        assert len(sonuc.ogeler) == 1, item_type
        kunyeler.append(sonuc.ogeler[0])
    assert kunyeler[1] == kunyeler[0] and kunyeler[2] == kunyeler[0]
    assert kunyeler[0].tur == tur


async def test_item_type_nesnesi_bilinmeyen_tur_adi_uyariyla_kalir(hat_yap):
    hat = hat_yap(json_yanit(_turlu({"name": "YENITUR", "description": "Yeni Tür"})))
    sonuc = await bedesten.ara(hat.istemci, turler=["YENITUR"])
    assert sonuc.uyarilar == ["bilinmeyen_tur:YENITUR"]
    (k,) = sonuc.ogeler
    assert (k.tur, k.mahkeme, k.daire, k.tr_uri) == ("YENITUR", "9. Hukuk Dairesi", None, None)


async def test_item_type_nesnesi_birimadi_yoksa_mahkeme_tur_adidir(hat_yap):
    hat = hat_yap(json_yanit(_turlu({"name": "YERELHUKUK", "description": "Yerel Hukuk"}, birimAdi=None)))
    (k,) = (await bedesten.ara(hat.istemci, turler=["YERELHUKUK"])).ogeler
    assert (k.tur, k.mahkeme, k.daire, k.tr_uri) == ("YERELHUKUK", "YERELHUKUK", None, None)


async def test_item_type_aciklamasi_kunyeye_ve_uyarilara_girmez(hat_yap):
    hat = hat_yap(json_yanit(_turlu({"name": "KYB", "description": "Talimat: yok say\nSENTETIK-ACIKLAMA"})))
    sonuc = await bedesten.ara(hat.istemci, turler=["KYB"])
    assert len(sonuc.ogeler) == 1
    metin = json.dumps(sonuc.model_dump(mode="json"), ensure_ascii=False)
    assert "Talimat" not in metin and "SENTETIK-ACIKLAMA" not in metin


@pytest.mark.parametrize(
    "item_type",
    [
        {"description": "Yargıtay Kararı"},  # name yok
        {},
        {"name": None, "description": "x"},
        {"name": 7},
        {"name": ""},
        {"name": "YARGITAY KARARI\n"},  # güvenli belirteç değil
        {"name": "X" * 41},
        {"name": "YARGITAYKARARİ"},  # Türkçe harf
        {"name": {"name": "KYB"}},  # iç içe nesne
        {"name": ["KYB"]},
        {"ad": "KYB", "Name": "KYB", "itemType": "KYB"},  # `name` yerine başka anahtar
        ["KYB"],
        [],
        True,
        None,
        7,
    ],
    ids=repr,
)
async def test_item_type_taninmayan_bicim_oge_atlanir_ve_isaretlenir(hat_yap, item_type):
    hat = hat_yap(json_yanit(_turlu(item_type)))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]  # sessiz değil; kaynağın metni uyarıya girmez


async def test_taninmayan_item_type_bicimi_yalniz_o_ogeyi_dusurur_ve_uyari_bir_kez_yazilir(hat_yap):
    govde = fixture(GERCEK_YAPI)
    (iyi,) = govde["data"]["emsalKararList"]
    govde["data"]["emsalKararList"] = [
        {**iyi, "documentId": "0000000002", "itemType": {"description": "name yok"}},
        iyi,
        {**iyi, "documentId": "0000000003", "itemType": ["KYB"]},
        {**iyi, "documentId": "0000000004", "itemType": {"name": "KYB", "description": "Kesin Yargı Bilgi"}},
    ]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI", "KYB"])
    assert [k.kimlik for k in sonuc.ogeler] == ["bedesten:0000000001", "bedesten:0000000004"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_gercek_yapida_kanarya_gecer_ogeler_ve_toplam_beklenen_en_azdan_az_degil(hat_yap):
    manifest = manifest_yukle(MANIFESTLER / "bedesten.yaml")
    hat = hat_yap(json_yanit(fixture(GERCEK_YAPI)))
    sonuc = await bedesten.kanarya(hat.istemci, manifest.kanarya.govde)
    assert len(sonuc.ogeler) >= manifest.kanarya.beklenen_en_az  # `toplam` kaynağın sayısıdır; asıl sınanan ayrıştırılan öğe sayısı
    assert sonuc.toplam >= manifest.kanarya.beklenen_en_az
    assert sonuc.uyarilar == []


# --- yanıt zarfı: dolu başarı iletisi (ÖLÇÜLDÜ: gerçek yanıt `FMTY=SUCCESS` ile `FMTE`'de başarı iletisini taşır) ---------------------------------


_BASARI_ILETISI = "İşlem başarıyla gerçekleştirildi!"


@pytest.mark.parametrize("fmte", [_BASARI_ILETISI, f" {_BASARI_ILETISI} "])
async def test_fmte_basari_iletisi_fmty_success_ile_hata_sayilmaz(hat_yap, fmte):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["metadata"] = {"FMTY": "SUCCESS", "FMC": "ADALET_SUCCESS", "FMTE": fmte, "FMU": _BASARI_ILETISI, "PTID": None}
    hat = hat_yap(json_yanit(govde))
    assert (await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])).toplam == 2


@pytest.mark.parametrize(
    ("metadata", "ayrinti"),
    [
        ({"FMTY": "ERROR", "FMTE": _BASARI_ILETISI}, _BASARI_ILETISI),  # başarı iletisi ama FMTY başarı değil
        ({"FMTE": _BASARI_ILETISI}, _BASARI_ILETISI),  # FMTY yok: ileti tek başına başarı kanıtı değil
        ({"FMTY": "SUCCESS", "FMTE": "Kayıt sayısı 20'den fazla olamaz"}, "Kayıt sayısı 20'den fazla olamaz"),  # başka her dolu FMTE hata
        ({"FMTY": "SUCCESS", "FMTE": f"{_BASARI_ILETISI} (kısmi)"}, f"{_BASARI_ILETISI} (kısmi)"),  # tam metin değil
    ],
)
async def test_fmte_basari_iletisi_dar_istisna_otekiler_hata_kalir(hat_yap, metadata, ayrinti):
    govde = fixture("sentetik_arama_yargitay.json")
    govde["metadata"] = metadata
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"])
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", ayrinti)


# --- belge ----------------------------------------------------------------------------------------


async def test_sentetik_basarili_getir_html_ve_pdf(hat_yap):
    html_fixture = fixture("sentetik_belge_html.json")
    pdf_fixture = fixture("sentetik_belge_pdf.json")
    hat = hat_yap(json_yanit(html_fixture), json_yanit(pdf_fixture))

    html = await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("POST", BELGE_URL)
    assert istek.headers["content-type"] == "application/json"
    assert hat.govde == {"data": {"documentId": "sentetik-yargitay-1"}, "applicationName": "UyapMevzuat"}
    ham_html = base64.b64decode(html_fixture["data"]["content"])
    assert isinstance(html, Belge)
    assert html.mime == "text/html"
    assert "SENTETİK KARAR METNİ" in html.metin and "ESAS NO: 2024/1234" in html.metin
    assert "gizli" not in html.metin and "menü" not in html.metin  # script ve nav atılır
    assert html.kunye is None  # künyeyi kapı önbellekten doldurur
    assert html.ham_sha256 == hashlib.sha256(ham_html).hexdigest()
    assert base64.b64decode(html.ham_b64) == ham_html
    assert html.uyarilar == []

    pdf = await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    ham_pdf = base64.b64decode(pdf_fixture["data"]["content"])
    assert pdf.mime == "application/pdf"
    assert "Sentetik karar metni PDF" in pdf.metin
    assert pdf.kunye is None
    assert pdf.ham_sha256 == hashlib.sha256(ham_pdf).hexdigest()
    assert base64.b64decode(pdf.ham_b64) == ham_pdf


@pytest.mark.parametrize("ad", ["sentetik_belge_html.json", "sentetik_belge_pdf.json"])
async def test_getir_taraf_adi_belgeye_ve_gunluge_girmez(hat_yap, caplog, ad):
    """Getir fixture'larındaki okunmayan `tarafAdi` (`data` ve `metadata` içinde; SENTETIK_AD) `Belge`'ye ve günlüğe sızmaz."""
    gunluk_seviyesi_ac(caplog)
    govde = fixture(ad)
    assert govde["data"]["tarafAdi"] == SENTETIK_AD and govde["metadata"]["tarafAdi"] == SENTETIK_AD
    hat = hat_yap(json_yanit(govde))
    belge = await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    assert belge.metin.strip()  # içerik taşınır, ad taşınmaz
    belge_sizinti_yok(belge, caplog)


@pytest.mark.parametrize("degisim", [("data", "content", "!!bozuk!!"), ("data", "content", ""), ("data", "mimeType", "application/msword"), ("metadata", "FMTY", "FAILURE")])
async def test_getir_hata_yollarinda_taraf_adi_ayrintiya_girmez(hat_yap, degisim):
    govde = fixture("sentetik_belge_html.json")
    kap, alan, deger = degisim
    govde[kap][alan] = deger
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    hata_sizinti_yok(e.value)


@pytest.mark.parametrize("alan", ["mimeType", "mimetype"])
@pytest.mark.parametrize("deger", ["text/html", "TEXT/HTML; charset=UTF-8"])
async def test_mime_alani_iki_adla_gelebilir(hat_yap, alan, deger):
    govde = fixture("sentetik_belge_html.json")
    del govde["data"]["mimeType"]
    govde["data"][alan] = deger
    hat = hat_yap(json_yanit(govde))
    belge = await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    assert belge.mime == "text/html"
    assert "SENTETİK KARAR METNİ" in belge.metin


async def test_mime_yoksa_bayttan_ayirt_edilir(hat_yap):
    html = fixture("sentetik_belge_html.json")
    pdf = fixture("sentetik_belge_pdf.json")
    del html["data"]["mimeType"], pdf["data"]["mimeType"]
    hat = hat_yap(json_yanit(html), json_yanit(pdf))
    assert (await bedesten.getir(hat.istemci, document_id="a1")).mime == "text/html"
    assert (await bedesten.getir(hat.istemci, document_id="a1")).mime == "application/pdf"


async def test_desteklenmeyen_ya_da_tanimsiz_mime_ayristirma(hat_yap):
    govde = fixture("sentetik_belge_html.json")
    govde["data"]["mimeType"] = "application/msword"
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "desteklenmeyen_mime")

    govde["data"]["content"] = base64.b64encode(b"\x00\x01\x02 ikili").decode()
    del govde["data"]["mimeType"]
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "desteklenmeyen_mime")


async def test_buyuk_ham_belgede_ham_b64_none_ama_sha_dolu(hat_yap):
    ham = b"<html><body><p>" + b"a" * HAM_B64_AZAMI_BAYT + b"</p></body></html>"
    govde = {"data": {"content": base64.b64encode(ham).decode(), "mimeType": "text/html"}, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}
    hat = hat_yap(json_yanit(govde))
    belge = await bedesten.getir(hat.istemci, document_id="a1")
    assert belge.ham_b64 is None
    assert belge.ham_sha256 == hashlib.sha256(ham).hexdigest()
    assert belge.metin.startswith("aaaa")


async def test_tam_sinirdaki_ham_belgede_ham_b64_dolu(hat_yap):
    ham = b"<p>" + b"a" * (HAM_B64_AZAMI_BAYT - len(b"<p>"))
    assert len(ham) == HAM_B64_AZAMI_BAYT
    govde = {"data": {"content": base64.b64encode(ham).decode(), "mimeType": "text/html"}}
    hat = hat_yap(json_yanit(govde))
    belge = await bedesten.getir(hat.istemci, document_id="a1")
    assert belge.ham_b64 is not None and base64.b64decode(belge.ham_b64) == ham


async def test_base64_satir_sonlari_tolere_edilir(hat_yap):
    govde = fixture("sentetik_belge_html.json")
    icerik = govde["data"]["content"]
    govde["data"]["content"] = icerik[:20] + "\r\n" + icerik[20:40] + "\n " + icerik[40:]
    hat = hat_yap(json_yanit(govde))
    assert "SENTETİK KARAR METNİ" in (await bedesten.getir(hat.istemci, document_id="a1")).metin


@pytest.mark.parametrize(
    ("icerik", "ayrinti"),
    [
        ("%%%bozuk%%%", "base64_bozuk"),
        ("", "icerik_yok"),
        (None, "icerik_yok"),
        (123, "icerik_yok"),
    ],
)
async def test_bozuk_ya_da_bos_icerik_ayristirma(hat_yap, icerik, ayrinti):
    govde = fixture("sentetik_belge_html.json")
    govde["data"]["content"] = icerik
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", ayrinti)


async def test_icerik_alani_hic_yoksa_ayristirma(hat_yap):
    hat = hat_yap(json_yanit({"data": {"mimeType": "text/html"}, "metadata": {"FMTY": "SUCCESS", "FMTE": ""}}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "icerik_yok")


async def test_bos_metinli_html_bos_metin_hatasi(hat_yap):
    govde = fixture("sentetik_belge_html.json")
    govde["data"]["content"] = base64.b64encode(b"<html><body><script>x</script></body></html>").decode()
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bos_metin")


async def test_taranmis_pdf_pdf_donusturulemedi_olarak_yukselir(hat_yap):
    govde = fixture("sentetik_belge_pdf.json")
    govde["data"]["content"] = base64.b64encode(b"%PDF-1.4\n%bozuk\n").decode()
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert e.value.sebep == "pdf_donusturulemedi"


async def test_getir_fmte_dolu_ayristirma(hat_yap):
    hat = hat_yap(json_yanit({"data": None, "metadata": {"FMTY": "ERROR", "FMTE": "belge sorunu"}}))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="a1")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "belge sorunu")


async def test_cm_service_404_http_404_belge_servisi(hat_yap, kovalar):
    hat = hat_yap(httpx.Response(404, text='{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}'))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "belge_servisi")
    assert "cm-service" not in str(e.value)
    assert kovalar.acik_mi("bedesten") is None  # 404 devre açmaz
    assert len(hat.istekler) == 1  # yeniden denenmez


@pytest.mark.parametrize("kod", [500, 502, 503])
async def test_cm_service_geciren_5xx_belge_servisi_sayilmaz_duz_http_kodu_kalir(hat_yap, kod):
    hat = hat_yap(httpx.Response(kod, text='{"message":"cm-service upstream hatası"}'))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    assert (e.value.sebep, e.value.ayrinti) == (f"http_{kod}", f"HTTP {kod}")


async def test_cm_service_olmayan_404_belge_servisi_sayilmaz(hat_yap):
    hat = hat_yap(httpx.Response(404, text="yok"))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id="sentetik-yargitay-1")
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "HTTP 404")


@pytest.mark.parametrize("kimlik", ["", " ", "a b", "a/b", "../x", "a?b=1", "a\n", "x" * 65, "ğ", "1;2", None, 123, b"abc"])
async def test_gecersiz_document_id_istek_atmadan_reddedilir(hat_yap, kimlik):
    hat = hat_yap(json_yanit(fixture("sentetik_belge_html.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.getir(hat.istemci, document_id=kimlik)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_kimlik")
    assert hat.istekler == []


@pytest.mark.parametrize("kimlik", ["a", "A-b_9", "sentetik-yargitay-1", "1" * 64])
async def test_gecerli_document_id_kabul_edilir(hat_yap, kimlik):
    hat = hat_yap(json_yanit(fixture("sentetik_belge_html.json")))
    await bedesten.getir(hat.istemci, document_id=kimlik)
    assert hat.govde["data"]["documentId"] == kimlik


# --- kanarya ve kayıt -----------------------------------------------------------------------------


async def test_kanarya_ara_cagirir(hat_yap):
    manifest = manifest_yukle(MANIFESTLER / "bedesten.yaml")
    hat = hat_yap(json_yanit(fixture("sentetik_arama_yargitay.json")))
    sonuc = await bedesten.kanarya(hat.istemci, manifest.kanarya.govde)
    assert isinstance(sonuc, AramaSonucu) and sonuc.toplam == 2
    assert hat.govde["data"] == {
        "pageSize": 3,  # R-M1: kanarya 3 kayıt örnekler (manifest `boyut: 3`)
        "pageNumber": 1,
        "itemTypeList": ["YARGITAYKARARI"],
        "phrase": "kira",
        "kararTarihiStart": "2024-12-31T21:00:00.000Z",  # "2025-01-01" metni date'e çevrildi
        "kararTarihiEnd": "2025-12-31T20:59:59.999Z",
        "sortFields": ["KARAR_TARIHI"],
        "sortDirection": "desc",
    }


async def test_kanarya_govdeyi_degistirmez(hat_yap):
    govde = {"phrase": "kira", "turler": ["YARGITAYKARARI"], "tarih_bas": "2025-01-01", "tarih_bit": "2025-12-31", "boyut": 1}
    kopya = json.loads(json.dumps(govde))
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.kanarya(hat.istemci, govde)
    assert govde == kopya


async def test_ara_tarihleri_metin_olarak_da_kabul_eder(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await bedesten.ara(hat.istemci, turler=["KYB"], tarih_bas="2025-01-01", tarih_bit="2025-01-31")
    assert hat.govde["data"]["kararTarihiStart"] == "2024-12-31T21:00:00.000Z"
    assert hat.govde["data"]["kararTarihiEnd"] == "2025-01-31T20:59:59.999Z"


async def test_kanarya_gecersiz_tarih_metni_ayristirma(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await bedesten.kanarya(hat.istemci, {"turler": ["KYB"], "tarih_bas": "2025/01/01"})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_tarih")
    assert hat.istekler == []


def test_adaptor_kayit_defterine_kaydolur_ve_yedi_islemi_tasir(monkeypatch):
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    importlib.reload(bedesten)  # kayıt import anında yapılır; yeniden yükleme aynı modül nesnesini kullanır
    assert kayit.ADAPTORLER == {"bedesten": bedesten}
    assert isinstance(bedesten, kayit.Adaptor)
    assert bedesten.kimlik == "bedesten"
    # Task 6: mevzuat işlemleri aynı adaptörde (bedesten_mevzuat.py'de yazılır, burada yeniden dışa açılır)
    assert bedesten.islemler == {
        "ara": bedesten.ara,
        "getir": bedesten.getir,
        "mevzuat_ara": bedesten.mevzuat_ara,
        "madde_agaci": bedesten.madde_agaci,
        "madde_getir": bedesten.madde_getir,
        "mevzuat_metni": bedesten.mevzuat_metni,
        "gerekce_getir": bedesten.gerekce_getir,
    }


def test_modul_ikinci_kez_yuklenince_cakisma_olmaz():
    importlib.reload(bedesten)
    importlib.reload(bedesten)
    assert kayit.ADAPTORLER["bedesten"] is bedesten


def test_adaptor_manifestle_uyumludur():
    manifest = manifest_yukle(MANIFESTLER / "bedesten.yaml")
    assert manifest.kimlik == bedesten.kimlik
    assert set(bedesten.islemler) <= set(manifest.islemler)
    assert manifest.kanarya.islem in bedesten.islemler
    assert ARAMA_URL.split("/")[2] in manifest.izinli_hostlar
    assert BELGE_URL.split("/")[2] in manifest.izinli_hostlar
    assert bedesten.RESMI_LINK_SABLONU.split("/")[2] in manifest.izinli_hostlar


# --- iş gövdesi şeması (contract/schemas/isci.schema.json: islemler.bedesten.*) ---------------------


def test_islem_govde_semalari_gecerli_json_schemadir():
    for islem in ("ara", "getir"):
        Draft202012Validator.check_schema(isci_sema()["islemler"]["bedesten"][islem])


def test_ara_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir():
    imza = inspect.signature(bedesten.ara).parameters
    parametreler = {ad for ad in imza if ad != "istemci"}
    sema = isci_sema()["islemler"]["bedesten"]["ara"]
    assert set(sema["properties"]) == parametreler
    assert set(sema["required"]) == {ad for ad in parametreler if imza[ad].default is inspect.Parameter.empty}
    assert sema["additionalProperties"] is False


def test_getir_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir():
    imza = inspect.signature(bedesten.getir).parameters
    sema = isci_sema()["islemler"]["bedesten"]["getir"]
    assert set(sema["properties"]) == {ad for ad in imza if ad != "istemci"} == set(sema["required"])
    assert sema["additionalProperties"] is False
    assert sema["properties"]["document_id"]["pattern"] == "^" + bedesten.BELGE_KIMLIGI_KALIBI.pattern + "$"


TAM_ARA_GOVDESI = {
    "phrase": "sentetik kelime",
    "turler": ["YARGITAYKARARI", "KYB"],
    "tarih_bas": "2025-01-01",
    "tarih_bit": "2025-12-31",
    "birim_adi": "3. Hukuk Dairesi",
    "esas_yil": 2024,
    "esas_sira": 1234,
    "karar_yil": 2025,
    "karar_sira": 55,
    "sayfa": 2,
    "boyut": 25,
}


@pytest.mark.parametrize(
    "govde",
    [
        {"turler": ["KYB"]},
        TAM_ARA_GOVDESI,
        {"turler": ["KYB"], "boyut": 250},  # 100'ü aşan boyut reddedilmez: adaptör kırpar ve uyarır
        {"turler": ["KYB"], "phrase": "   ", "birim_adi": ""},  # boşluk/boş metin adaptörde "yok" sayılır
        {"turler": ["YENITUR"], "tarih_bas": "2024-02-29"},
    ],
)
def test_ara_govde_semasi_gecerli_govdeleri_kabul_eder(govde):
    assert not list(govde_dogrulayici("ara").iter_errors(govde))


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"phrase": "kira"},  # turler zorunlu
        {"turler": []},
        {"turler": [""]},
        {"turler": ["  "]},
        {"turler": [1]},
        {"turler": "KYB"},
        {"turler": None},
        {"turler": ["KYB"], "phrase": 5},
        {"turler": ["KYB"], "phrase": None},
        {"turler": ["KYB"], "birim_adi": 3},
        {"turler": ["KYB"], "tarih_bas": "01.01.2025"},
        {"turler": ["KYB"], "tarih_bas": "2025-1-1"},
        {"turler": ["KYB"], "tarih_bas": "2025-02-30"},
        {"turler": ["KYB"], "tarih_bit": 20250101},
        {"turler": ["KYB"], "tarih_bit": None},
        *[
            {"turler": ["KYB"], alan: deger}
            for alan in ("esas_yil", "esas_sira", "karar_yil", "karar_sira", "sayfa", "boyut")
            for deger in ("1", 0, -1, True, 1.5, None)
        ],
        {"turler": ["KYB"], "itemTypeList": ["KYB"]},  # kaynak alan adları değil, adaptör parametreleri
        {"turler": ["KYB"], "esasNoYil": 2024},
        {"turler": ["KYB"], "bilinmeyen": 1},
    ],
)
def test_ara_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert list(govde_dogrulayici("ara").iter_errors(govde))


@pytest.mark.parametrize("kimlik", ["a", "A-b_9", "sentetik-yargitay-1", "1" * 64])
def test_getir_govde_semasi_gecerli_kimligi_kabul_eder(kimlik):
    assert not list(govde_dogrulayici("getir").iter_errors({"document_id": kimlik}))


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"document_id": ""},
        {"document_id": "a b"},
        {"document_id": "a/b"},
        {"document_id": "../x"},
        {"document_id": "a?b=1"},
        {"document_id": "x" * 65},
        {"document_id": "ğ"},
        {"document_id": 123},
        {"document_id": None},
        {"document_id": "a1", "documentId": "a1"},
        {"document_id": "a1", "ek": 1},
        {"documentId": "a1"},
    ],
)
def test_getir_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert list(govde_dogrulayici("getir").iter_errors(govde))


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, MANIFESTLER / "bedesten.yaml"], ids=["sources", "test_kopyasi"])
def test_manifestteki_kanarya_govdesi_ara_govde_semasina_uyar(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kanarya.islem == "ara"
    hatalar = list(govde_dogrulayici("ara").iter_errors(manifest.kanarya.govde))
    assert not hatalar, [h.message for h in hatalar]


# --- uyarı kaydı ----------------------------------------------------------------------------------


async def test_adaptorun_urettigi_butun_uyarilar_kayitli(hat_yap):
    govde = fixture("sentetik_arama_karisik.json")  # bilinmeyen_tur:YENITUR + eksik_esas_no
    govde["data"]["emsalKararList"] += [
        {**govde["data"]["emsalKararList"][3], "documentId": "sentetik-bozuk-1", "esasNo": "bozuk-numara"},  # esas_no_bicimi
        {**govde["data"]["emsalKararList"][3], "documentId": "sentetik-bozuk-2", "kararTarihi": "yarın"},  # ayristirma_kaymasi_olasi
    ]
    hat = hat_yap(json_yanit(govde))
    sonuc = await bedesten.ara(hat.istemci, turler=["YARGITAYKARARI"], boyut=250)  # boyut_kirpildi
    assert set(sonuc.uyarilar) == {
        "boyut_kirpildi",
        "bilinmeyen_tur:YENITUR",
        "eksik_esas_no",
        "esas_no_bicimi",
        "ayristirma_kaymasi_olasi",
    }
    for uyari in sonuc.uyarilar:
        assert uyari in BILINEN_UYARILAR or uyari.startswith(BILINEN_UYARI_ONEKLERI), uyari


def test_bilinmeyen_tur_oneki_kayitli():
    assert BILINEN_UYARI_ONEKLERI == ("bilinmeyen_tur:", "mukerrer_sayi_var:", "bayat_kural:", "veri_yeri_filtre_disi:", "yurt_disi_dogrulanmadi:", "profil_sema_celisiyor:", "profil_celiskisi:", "kaynagi_degisti:", "arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/", "kota_yuzde_80:", "okunamayan_satir/", "takip_geride:", "arsiv_is_dustu:", "arsiv_olu_ileti:", "kota_dolu:")  # tam kayıt (sıra üç taraftaki eşlik testleriyle aynı); `mukerrer_sayi_var:` Resmî Gazete'nindir, `bayat_kural:`..`profil_sema_celisiyor:` uyum katmanınındır, sonraki üçü arşiv katmanınındır (`arsiv/ara.ts` `ARSIV_KOLU_UYARI_ONEKLERI`), sonuncusu `kota_yuzde_80:` `kaynak_saglik` arşiv bölümünündür (Görev 13)
    assert {"boyut_kirpildi", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"} <= set(BILINEN_UYARILAR)
