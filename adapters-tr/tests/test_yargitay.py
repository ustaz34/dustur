"""Yargıtay REST adaptörü testleri (Task 7): `hukuk_tr/adaptorler/yargitay.py`.

Hiçbir test gerçek bir siteye gitmez:

- HTTP katmanı `httpx.MockTransport` ile taklit edilir (istemci manifestten kurulur, kova ve saat sahtedir);
- `gercek_ag_yok` fixture'ı ad çözümlemeyi ve `socket.create_connection`'ı yasaklar;
- fixture'lar `tests/fixtures/yargitay/sentetik_*.json`: uydurma uuid'li, kişi adı içermeyen içeriktir;
- adaptörün saati (`simdi_utc`) ve monoton saati (`monoton`, sözlük önbelleği) sahtedir.
"""

import base64
import hashlib
import importlib
import inspect
import json
import logging
import subprocess
import sys
import typing
from datetime import UTC, date, datetime
from pathlib import Path

import httpx
import pytest
from bedesten_yardimci import KOK, MANIFESTLER, TESTLER, UA, Hat, govde_dogrulayici, isci_sema, json_yanit
from jsonschema import Draft202012Validator
from sentetik_yardimci import SENTETIK_AD, belge_sizinti_yok, gunluk_seviyesi_ac, hata_sizinti_yok

from hukuk_tr import kayit
from hukuk_tr import saat as saat_modulu  # `saat` adlı bir fixture (SahteSaat) var
from hukuk_tr import zarf as zr
from hukuk_tr.adaptorler import yargitay
from hukuk_tr.http import KovaKayitDefteri
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.zarf import BILINEN_UYARILAR, HAM_B64_AZAMI_BAYT, AdaptorHatasi, AltMahkeme, AramaSonucu, Belge, Kunye

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

FIXTURELER = TESTLER / "fixtures" / "yargitay"
TEST_MANIFESTI = MANIFESTLER / "yargitay.yaml"
GERCEK_MANIFEST = KOK / "sources" / "yargitay.yaml"

TABAN = "https://karararama-services.yargitay.gov.tr"
SABIT_SIMDI = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)  # İstanbul'da 15:00, aynı gün
GUN = 24 * 60 * 60

UUID_A1 = "00000000-0000-4000-8000-0000000000a1"
UUID_IS = "00000000-0000-4000-8000-0000000000e1"
UUID_AGIR_CEZA = "00000000-0000-4000-8000-0000000000e2"
UUID_DAIRE_9 = "00000000-0000-4000-8000-0000000000d9"
UUID_DAIRE_3 = "00000000-0000-4000-8000-0000000000d3"
UUID_DAIRE_5 = "00000000-0000-4000-8000-0000000000d5"

ILK_DERECE_BOSLUKLU = "İLK DERECE MAHKEMESİ : İstanbul Anadolu 26. İş Mahkemesi SAYISI : 2015/271 E., 2020/169 K."
ILK_DERECE_BOSLUKSUZ = "İLK DERECE MAHKEMESİ: İstanbul Anadolu 26. İş Mahkemesi SAYISI: 2015/271 E., 2020/169 K."
ILK_DERECE_BEKLENEN = {"ad": "İstanbul Anadolu 26. İş Mahkemesi", "esas_no": "2015/271", "karar_no": "2020/169"}


def fixture(ad: str):
    return json.loads((FIXTURELER / ad).read_text(encoding="utf-8"))


@pytest.fixture
def kovalar(saat):
    return KovaKayitDefteri(saat=saat, uyku=saat.uyku)


@pytest.fixture
def hat_yap(kovalar, saat):
    def yap(*yanitlar: httpx.Response, manifest: Path = TEST_MANIFESTI) -> Hat:
        return Hat(kovalar, saat, *yanitlar, manifest=manifest)

    return yap


@pytest.fixture(autouse=True)
def sabit_ortam(monkeypatch, saat):
    """Sahte "şimdi" (İstanbul günü) ve sahte monoton saat; her testte sözlük önbelleği temiz başlar ve biter."""
    monkeypatch.setattr(saat_modulu, "simdi_utc", lambda: SABIT_SIMDI)
    monkeypatch.setattr(yargitay, "monoton", saat)
    yargitay.sozluk_onbellegini_temizle()
    yield
    yargitay.sozluk_onbellegini_temizle()


def json_ham(govde) -> httpx.Response:
    """Herhangi bir JSON değerini (`null` dahil) gövde olarak taşıyan 200 yanıtı."""
    return httpx.Response(200, content=json.dumps(govde).encode("utf-8"), headers={"content-type": "application/json"})


def yollar(hat: Hat) -> list[str]:
    return [istek.url.path for istek in hat.istekler]


def parametreler(istek: httpx.Request) -> list[tuple[str, str]]:
    return list(istek.url.params.multi_items())


def tek_oge(*, sil: tuple[str, ...] = (), **alanlar) -> httpx.Response:
    """Arama fixture'ının ilk öğesinden `sil` alanları çıkarılıp `alanlar` eklenmiş tek öğeli yanıt."""
    govde = fixture("sentetik_arama.json")
    oge = {a: d for a, d in govde["content"][0].items() if a not in sil}
    govde["content"] = [{**oge, **alanlar}]
    govde["totalElements"] = 1
    return json_yanit(govde)


# --- tavan ----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("sayfa", "boyut"),
    [
        (20, 50),  # 1000. kaydın ötesi
        (10, 100),
        (14, 70),  # pencerenin bir kısmı 1000'e sığar ama dilimleme yoktur
        (1000, 1),
        (19, 53),
    ],
)
async def test_1000_tavani_istek_atmadan_kirpilir_ve_uyari(hat_yap, sayfa, boyut):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", sayfa=sayfa, boyut=boyut)
    assert hat.istekler == []  # kaynağa hiç gidilmez
    assert isinstance(sonuc, AramaSonucu)
    assert (sonuc.ogeler, sonuc.toplam, sonuc.uyarilar) == ([], 1000, ["sonuc_tavani_kesildi"])


async def test_tavan_asimi_ad_cozumlemek_icin_de_istek_atmaz(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["Bu ad sözlükte yok"], sayfa=20, boyut=50)
    assert hat.istekler == []
    assert sonuc.uyarilar == ["sonuc_tavani_kesildi"]


async def test_boyut_kirpilir_sonra_tavan_denetlenir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", sayfa=10, boyut=500)  # 100'e iner: (10+1)*100 > 1000
    assert hat.istekler == []
    assert sonuc.uyarilar == ["boyut_kirpildi", "sonuc_tavani_kesildi"]


@pytest.mark.parametrize(("sayfa", "boyut"), [(19, 50), (9, 100), (0, 100), (999, 1), (0, 1)])
async def test_tavanin_icindeki_pencere_istek_atar(hat_yap, sayfa, boyut):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", sayfa=sayfa, boyut=boyut)
    assert len(hat.istekler) == 1
    assert dict(parametreler(hat.istekler[0]))["page"] == str(sayfa)
    assert dict(parametreler(hat.istekler[0]))["size"] == str(boyut)
    assert "sonuc_tavani_kesildi" not in sonuc.uyarilar


@pytest.mark.parametrize(("boyut", "gonderilen", "uyari"), [(500, 100, True), (101, 100, True), (100, 100, False), (1, 1, False)])
async def test_boyut_100u_asarsa_kirpilir_ve_uyari(hat_yap, boyut, gonderilen, uyari):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", boyut=boyut)
    assert dict(parametreler(hat.istekler[0]))["size"] == str(gonderilen)
    assert ("boyut_kirpildi" in sonuc.uyarilar) is uyari


async def test_toplam_1000_ustu_uyari(hat_yap):
    govde = fixture("sentetik_arama.json")
    govde["totalElements"] = 167177
    hat = hat_yap(json_yanit(govde))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.toplam == 167177  # kaynağın gerçek toplamı
    assert len(sonuc.ogeler) == 3
    assert sonuc.uyarilar == ["ust_karar_kunyesi_secim_yanliligi", "sonuc_tavani_kesildi"]


@pytest.mark.parametrize(("toplam", "uyari"), [(1000, False), (1001, True), (999, False)])
async def test_toplam_tam_1000_uyari_vermez(hat_yap, toplam, uyari):
    govde = fixture("sentetik_arama.json")
    govde["totalElements"] = toplam
    hat = hat_yap(json_yanit(govde))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert ("sonuc_tavani_kesildi" in sonuc.uyarilar) is uyari


# --- istek ----------------------------------------------------------------------------------------


async def test_istek_yontemi_ucu_basliklari_ve_parametreleri(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    await yargitay.ara(hat.istemci, metin="kira bedeli ğüşiöç", sayfa=2, boyut=25)
    istek = hat.istekler[0]
    assert istek.method == "GET"
    assert (istek.url.scheme, istek.url.host, istek.url.path) == ("https", "karararama-services.yargitay.gov.tr", "/api/kararlar")
    assert istek.headers["user-agent"] == UA  # UA'yı istemci koyar
    assert istek.content == b""
    assert parametreler(istek) == [("searchText", "kira bedeli ğüşiöç"), ("page", "2"), ("size", "25"), ("sortOrder", "tarih_desc")]


async def test_url_sabitleri():
    assert yargitay.ARAMA_URL == f"{TABAN}/api/kararlar"
    assert yargitay.KARAR_URL_SABLONU == f"{TABAN}/api/kararlar/karar/{{uuid}}"
    assert yargitay.SOZLUK_URLLERI == {
        "mahkeme-turleri": f"{TABAN}/api/mahkeme-turleri/all",
        "daireler": f"{TABAN}/api/daireler/all",
    }
    assert (yargitay.AZAMI_BOYUT, yargitay.SONUC_TAVANI, yargitay.AZAMI_AD_SAYISI) == (100, 1000, 50)


async def test_bos_metin_ve_listeler_gonderilmez(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="  kira  ")
    assert [anahtar for anahtar, _ in parametreler(hat.istekler[0])] == ["searchText", "page", "size", "sortOrder"]
    assert dict(parametreler(hat.istekler[0]))["searchText"] == "kira"  # kırpılmış


async def test_metin_ic_bosluklari_teke_iner_denetim_karakteri_gitmez(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira \n\n  bedeli\x00")
    assert dict(parametreler(hat.istekler[0]))["searchText"] == "kira bedeli"


# --- tarih ----------------------------------------------------------------------------------------


def test_alt_sinir_sabiti_adlidir():
    assert yargitay.ALT_SINIR_TARIHI == "1900-01-01"


async def test_tarihsiz_arama_tarih_parametresi_gondermez(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira")
    anahtarlar = {anahtar for anahtar, _ in parametreler(hat.istekler[0])}
    assert not anahtarlar & {"kararTarihiMin", "kararTarihiMax"}


async def test_tek_tarafli_tarih_iki_tarafa_tamamlanir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", tarih_min=date(2025, 1, 1))
    param = dict(parametreler(hat.istekler[0]))
    assert (param["kararTarihiMin"], param["kararTarihiMax"]) == ("2025-01-01", "2026-12-19")  # eksik bitiş: bugün (İstanbul)

    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", tarih_max=date(2025, 12, 31))
    param = dict(parametreler(hat.istekler[0]))
    assert (param["kararTarihiMin"], param["kararTarihiMax"]) == ("1900-01-01", "2025-12-31")  # eksik başlangıç: ALT_SINIR_TARIHI


async def test_iki_tarih_metin_ya_da_date_olarak_gider(hat_yap):
    for min_, max_ in ((date(2025, 1, 1), date(2025, 1, 31)), ("2025-01-01", "2025-01-31")):
        hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
        await yargitay.ara(hat.istemci, metin="kira", tarih_min=min_, tarih_max=max_)
        param = dict(parametreler(hat.istekler[0]))
        assert (param["kararTarihiMin"], param["kararTarihiMax"]) == ("2025-01-01", "2025-01-31")


async def test_ayni_gun_gecerli_aralik(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", tarih_min=date(2025, 6, 1), tarih_max=date(2025, 6, 1))
    param = dict(parametreler(hat.istekler[0]))
    assert (param["kararTarihiMin"], param["kararTarihiMax"]) == ("2025-06-01", "2025-06-01")


async def test_bugun_utc_degil_istanbul_gunune_gore_hesaplanir(hat_yap, monkeypatch):
    monkeypatch.setattr(saat_modulu, "simdi_utc", lambda: datetime(2026, 12, 19, 22, 30, tzinfo=UTC))  # İstanbul'da 20 Aralık 01:30
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", tarih_min=date(2026, 12, 20))
    assert dict(parametreler(hat.istekler[0]))["kararTarihiMax"] == "2026-12-20"


@pytest.mark.parametrize(
    "tarihler",
    [
        {"tarih_min": date(2025, 2, 1), "tarih_max": date(2025, 1, 1)},  # min > max
        {"tarih_min": "2025-02-01", "tarih_max": "2025-01-31"},
        {"tarih_min": date(2027, 1, 1)},  # bitiş bugün (2026-12-19)
        {"tarih_max": date(1899, 6, 1)},  # başlangıç ALT_SINIR_TARIHI (1900-01-01)
    ],
)
async def test_min_max_den_buyukse_gecersiz_tarih_araligi(hat_yap, tarihler):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", **tarihler)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_tarih_araligi")  # Bedesten ile aynı ad
    assert hat.istekler == []


@pytest.mark.parametrize(
    "tarihler",
    [
        {"tarih_min": "01.01.2025"},
        {"tarih_max": 20250101},
        {"tarih_min": datetime(2025, 1, 1)},
        {"tarih_min": "2025-02-30"},
        {"tarih_min": "2025-1-1"},
        {"tarih_max": True},
        {"tarih_min": "2025-01-01", "tarih_max": "yarın"},  # aralık denetiminden önce okunamayan tarih yakalanır
    ],
)
async def test_okunamayan_tarih_gecersiz_tarih(hat_yap, tarihler):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", **tarihler)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_tarih")
    assert hat.istekler == []


# --- künye ----------------------------------------------------------------------------------------


async def test_kunye_alanlari_ve_resmi_link(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.toplam == 3
    assert sonuc.ogeler[0] == Kunye(
        tip="karar",
        kaynak="yargitay",
        kimlik=f"yargitay:{UUID_A1}",
        tur="YARGITAY",
        mahkeme="Yargıtay",
        daire="9. Hukuk Dairesi",
        esas_no="2019/4321",
        karar_no="2020/1234",
        karar_tarihi=date(2020, 3, 18),
        resmi_link="https://karararama.yargitay.gov.tr/",  # manifestte kalıp yok: varsayılan
        tr_uri="tr://yargitay/9-hukuk-dairesi/2019-4321/2020-1234",
        ilk_derece_kaynagi="ust_karar_kunyesi",
        alt_mahkeme=AltMahkeme(ad="İstanbul Anadolu 26. İş Mahkemesi", tur="İş Mahkemesi"),
    )
    ikinci = sonuc.ogeler[1]
    assert (ikinci.kimlik, ikinci.daire, ikinci.esas_no, ikinci.karar_no) == (
        "yargitay:00000000-0000-4000-8000-0000000000a2",
        "3. Hukuk Dairesi",
        "2023/777",
        "2024/88",
    )
    assert ikinci.tr_uri == "tr://yargitay/3-hukuk-dairesi/2023-777/2024-88"
    assert ikinci.karar_tarihi == date(2024, 5, 21)
    assert (ikinci.ilk_derece_kaynagi, ikinci.alt_mahkeme, ikinci.es_kimlikler) == (None, None, [])
    assert [k.tur for k in sonuc.ogeler] == ["YARGITAY"] * 3


@pytest.mark.parametrize(
    "ad",
    ["(Kapatılan) 9. Hukuk Dairesi", "(KAPATILAN) 9. Hukuk Dairesi", "(kapatilan) 9. Hukuk Dairesi", "  ( Kapatılan )  9. Hukuk Dairesi ", "(Kapatılan)9. Hukuk Dairesi"],
)
async def test_kapatilan_oneki_temizlenir(hat_yap, ad):
    hat = hat_yap(tek_oge(daireAdi=ad))
    (kunye,) = (await yargitay.ara(hat.istemci, metin="kira")).ogeler
    assert kunye.daire == "9. Hukuk Dairesi"
    assert kunye.tr_uri == "tr://yargitay/9-hukuk-dairesi/2019-4321/2020-1234"


def test_kapatilan_yalniz_basta_temizlenir():
    assert yargitay.kapatilan_temizle("9. Hukuk (Kapatılan) Dairesi") == "9. Hukuk (Kapatılan) Dairesi"
    assert yargitay.kapatilan_temizle("(Kapatılan)") == ""
    assert yargitay.kapatilan_temizle("Hukuk Genel Kurulu") == "Hukuk Genel Kurulu"


@pytest.mark.parametrize("ad", [None, "", "   ", "(Kapatılan)", 7, ["3. Hukuk Dairesi"]])
async def test_daire_adi_yoksa_daire_ve_adres_none(hat_yap, ad):
    hat = hat_yap(tek_oge(daireAdi=ad))
    (kunye,) = (await yargitay.ara(hat.istemci, metin="kira")).ogeler
    assert (kunye.daire, kunye.tr_uri) == (None, None)
    assert kunye.mahkeme == "Yargıtay"


async def test_alt_mahkeme_ve_secim_yanliligi_uyarisi(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    birinci, ikinci, ucuncu = sonuc.ogeler
    assert birinci.alt_mahkeme is not None
    assert (birinci.alt_mahkeme.ad, birinci.alt_mahkeme.tur) == ("İstanbul Anadolu 26. İş Mahkemesi", "İş Mahkemesi")
    assert (birinci.alt_mahkeme.esas_no, birinci.alt_mahkeme.karar_no) == (None, None)
    assert birinci.ilk_derece_kaynagi == "ust_karar_kunyesi"
    assert (ucuncu.alt_mahkeme.ad, ucuncu.alt_mahkeme.tur) == ("Örnekşehir 3. Ağır Ceza Mahkemesi", "Ağır Ceza Mahkemesi")  # type: ignore[union-attr]
    assert ucuncu.ilk_derece_kaynagi == "ust_karar_kunyesi"
    assert (ikinci.alt_mahkeme, ikinci.ilk_derece_kaynagi) == (None, None)  # mahkemeAdi boş
    assert sonuc.uyarilar == ["ust_karar_kunyesi_secim_yanliligi"]  # iki öğede de var, bir kez yazılır


@pytest.mark.parametrize("ad", [None, "", "  ", 5])
async def test_mahkeme_adi_yoksa_alt_mahkeme_ve_uyari_yok(hat_yap, ad):
    hat = hat_yap(tek_oge(mahkemeAdi=ad))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    (kunye,) = sonuc.ogeler
    assert (kunye.alt_mahkeme, kunye.ilk_derece_kaynagi) == (None, None)
    assert sonuc.uyarilar == []


@pytest.mark.parametrize("tur", [None, "", 3])
async def test_mahkeme_turu_yoksa_alt_mahkeme_tur_bos_metin(hat_yap, tur):
    hat = hat_yap(tek_oge(mahkemeTuru=tur))
    (kunye,) = (await yargitay.ara(hat.istemci, metin="kira")).ogeler
    assert (kunye.alt_mahkeme.ad, kunye.alt_mahkeme.tur) == ("İstanbul Anadolu 26. İş Mahkemesi", "")  # type: ignore[union-attr]


@pytest.mark.parametrize("alan", ["dosyaYil", "dosyaSira"])
@pytest.mark.parametrize("deger", [None, 0, -1, "", "abc", True, 1.5, [2019]])
async def test_dosya_yil_ya_da_sira_eksikse_oge_atlanir(hat_yap, alan, deger):
    hat = hat_yap(tek_oge(**{alan: deger}))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["eksik_esas_no"]


@pytest.mark.parametrize("alan", ["dosyaYil", "dosyaSira"])
async def test_dosya_alani_hic_yoksa_oge_atlanir(hat_yap, alan):
    hat = hat_yap(tek_oge(sil=(alan,)))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["eksik_esas_no"]


async def test_sayi_alanlari_metin_olarak_gelirse_okunur(hat_yap):
    hat = hat_yap(tek_oge(dosyaYil="2019", dosyaSira="4321", kararYil="2020", kararSira="1234"))
    (kunye,) = (await yargitay.ara(hat.istemci, metin="kira")).ogeler
    assert (kunye.esas_no, kunye.karar_no) == ("2019/4321", "2020/1234")


@pytest.mark.parametrize(("sil", "alanlar"), [(("kararSira",), {}), (("kararYil",), {}), ((), {"kararSira": 0}), ((), {"kararYil": None, "kararSira": None})])
async def test_eksik_karar_no_kunyede_none_ve_adres_uretilmez(hat_yap, sil, alanlar):
    hat = hat_yap(tek_oge(sil=sil, **alanlar))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    (kunye,) = sonuc.ogeler
    assert (kunye.esas_no, kunye.karar_no, kunye.tr_uri) == ("2019/4321", None, None)
    assert "eksik_esas_no" not in sonuc.uyarilar


async def test_4_haneli_olmayan_yil_esas_no_bicimi_uyarisi_verir_oge_kalir(hat_yap):
    hat = hat_yap(tek_oge(dosyaYil=99, dosyaSira=5))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    (kunye,) = sonuc.ogeler
    assert (kunye.esas_no, kunye.tr_uri) == ("99/5", None)
    assert "esas_no_bicimi" in sonuc.uyarilar


@pytest.mark.parametrize(
    ("tarih", "beklenen", "uyari"),
    [
        ("2020-03-18", date(2020, 3, 18), False),
        ("2020-03-17T21:00:00.000Z", date(2020, 3, 18), False),  # İstanbul günü
        (None, None, False),
        ("", None, False),
        ("yarın", None, True),
        ("2020-13-45", None, True),
        (20200318, None, True),
        ("9999-12-31T23:59:59Z", None, True),
    ],
)
async def test_karar_tarihi_bicimleri(hat_yap, tarih, beklenen, uyari):
    hat = hat_yap(tek_oge(kararTarihi=tarih))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.ogeler[0].karar_tarihi == beklenen
    assert ("ayristirma_kaymasi_olasi" in sonuc.uyarilar) is uyari


@pytest.mark.parametrize("kimlik", [None, "", "a b", "a/b", "../x", "a_b", "x" * 65, 12345, "ğ"])
async def test_gecersiz_karar_kimligi_olan_oge_atlanir(hat_yap, kimlik):
    govde = fixture("sentetik_arama.json")
    govde["content"] = [{**govde["content"][0], "id": kimlik}, govde["content"][1]]
    hat = hat_yap(json_yanit(govde))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert [k.kimlik for k in sonuc.ogeler] == ["yargitay:00000000-0000-4000-8000-0000000000a2"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_liste_ogesi_nesne_degilse_atlanir(hat_yap):
    govde = fixture("sentetik_arama.json")
    govde["content"] = ["x", None, 7, govde["content"][1]]
    hat = hat_yap(json_yanit(govde))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert [k.kimlik for k in sonuc.ogeler] == ["yargitay:00000000-0000-4000-8000-0000000000a2"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_yalniz_olculmus_alan_adlari_okunur_genel_yedek_anahtar_yok(hat_yap):
    """`daire`, `title`, `esasNo`, `tarih`, `mahkeme` gibi ölçülmemiş genel adlar künyeyi doldurmaz."""
    hat = hat_yap(
        tek_oge(
            sil=("daireAdi", "kararTarihi", "mahkemeAdi", "dosyaYil", "dosyaSira"),
            daire="3. Hukuk Dairesi",
            title="3. Hukuk Dairesi",
            esasNo="2019/4321",
            tarih="2020-03-18",
            mahkeme="Yargıtay 3. Hukuk Dairesi",
            dosyaYil2=2019,
        )
    )
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.ogeler == [] and sonuc.uyarilar == ["eksik_esas_no"]  # esasNo metni dosyaYil/dosyaSira'nın yerini tutmaz

    hat = hat_yap(tek_oge(sil=("daireAdi", "kararTarihi", "mahkemeAdi"), daire="3. Hukuk Dairesi", tarih="2020-03-18", mahkeme="Yargıtay 3. Hukuk Dairesi"))
    (kunye,) = (await yargitay.ara(hat.istemci, metin="kira")).ogeler
    assert (kunye.daire, kunye.karar_tarihi, kunye.tr_uri, kunye.alt_mahkeme) == (None, None, None, None)


async def test_kaynak_metni_temizlenir_ve_sinirlanir(hat_yap):
    hat = hat_yap(tek_oge(daireAdi="3.\n Hukuk\x00 Dairesi", mahkemeAdi="M" * 500))
    (kunye,) = (await yargitay.ara(hat.istemci, metin="kira")).ogeler
    assert kunye.daire == "3. Hukuk Dairesi"
    assert kunye.alt_mahkeme is not None and len(kunye.alt_mahkeme.ad) == 200


async def test_resmi_link_manifest_kalibindan_gelir(hat_yap, tmp_path):
    kopya = tmp_path / "yargitay.yaml"
    kopya.write_text(
        TEST_MANIFESTI.read_text(encoding="utf-8").replace("resmi_link_kalibi: null", 'resmi_link_kalibi: "https://karararama.yargitay.gov.tr/karar/{id}"'),
        encoding="utf-8",
    )
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")), manifest=kopya)
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.ogeler[0].resmi_link == f"https://karararama.yargitay.gov.tr/karar/{UUID_A1}"
    assert sonuc.ogeler[1].resmi_link.endswith("-0000000000a2")


@pytest.mark.parametrize("kalip", ["https://karararama.yargitay.gov.tr/karar", "http://karararama.yargitay.gov.tr/{id}", "{id}"])
async def test_kullanilamaz_resmi_link_kalibi_varsayilana_duser(hat_yap, tmp_path, kalip):
    kopya = tmp_path / "yargitay.yaml"
    kopya.write_text(TEST_MANIFESTI.read_text(encoding="utf-8").replace("resmi_link_kalibi: null", f'resmi_link_kalibi: "{kalip}"'), encoding="utf-8")
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")), manifest=kopya)
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert {k.resmi_link for k in sonuc.ogeler} == {"https://karararama.yargitay.gov.tr/"}


# --- ilk derece satırı ----------------------------------------------------------------------------


def test_ilk_derece_satiri_bosluklu():
    assert yargitay.ilk_derece_kunyesi(ILK_DERECE_BOSLUKLU) == ILK_DERECE_BEKLENEN


def test_ilk_derece_satiri_bosluksuz():
    assert yargitay.ilk_derece_kunyesi(ILK_DERECE_BOSLUKSUZ) == ILK_DERECE_BEKLENEN


@pytest.mark.parametrize(
    "metin",
    [
        f"<html><body><p>{ILK_DERECE_BOSLUKLU}</p></body></html>",
        f"<p>MAHKEMESİ: Yargıtay 9. Hukuk Dairesi SAYISI: 2019/4321 E., 2020/1234 K.</p><p>{ILK_DERECE_BOSLUKSUZ}</p>",
        "<div>İLK DERECE MAHKEMESİ:<span> İstanbul Anadolu 26. İş Mahkemesi</span><br>SAYISI: 2015/271 E.,\n2020/169 K.</div>",
        "İLK DERECE MAHKEMESİ :\u00a0İstanbul Anadolu 26. İş Mahkemesi\u00a0SAYISI :\u00a02015/271\u00a0E.,\u00a02020/169\u00a0K.",
        "İLK DERECE MAHKEMESİ:İstanbul Anadolu 26. İş Mahkemesi SAYISI:2015/271E.,2020/169K.",
        "başı ve sonu: " + ILK_DERECE_BOSLUKLU + " devamı",
    ],
)
def test_ilk_derece_satiri_html_ve_bosluk_bicimleri(metin):
    assert yargitay.ilk_derece_kunyesi(metin) == ILK_DERECE_BEKLENEN


def test_ilk_derece_satiri_ayrisik_i_nokta_nfc_ile_okunur():
    ayrisik = "İLK DERECE MAHKEMESİ: İstanbul Anadolu 26. İş Mahkemesi SAYISI: 2015/271 E., 2020/169 K.".replace("İ", "I\u0307")
    assert yargitay.ilk_derece_kunyesi(ayrisik) == ILK_DERECE_BEKLENEN


@pytest.mark.parametrize(
    "metin",
    [
        "",
        "   ",
        "karar metni",
        "<html><body></body></html>",
        "MAHKEMESİ: Yargıtay 9. Hukuk Dairesi SAYISI: 2019/4321 E., 2020/1234 K.",  # ilk derece satırı yok
        "İLK DERECE MAHKEMESİ: İstanbul Anadolu 26. İş Mahkemesi SAYISI: 2015/271 E.",  # karar yok
        "İLK DERECE MAHKEMESİ: İstanbul Anadolu 26. İş Mahkemesi SAYISI: 15/271 E., 2020/169 K.",  # 4 haneli yıl değil
        "ilk derece mahkemesi: İstanbul SAYISI: 2015/271 E., 2020/169 K.",  # küçük harf: ölçülmedi
        "İLK DERECE MAHKEMESİ: SAYISI: 2015/271 E., 2020/169 K.",  # ad yok
        "İLK DERECE MAHKEMESİ: " + "x" * 250 + " SAYISI: 2015/271 E., 2020/169 K.",  # ad sınırı
        "İLK DERECE MAHKEMESİ: Ankara SAYISI : bilinmiyor SAYISI : 2015/271 E., 2020/169 K.",  # "SAYISI" içeren ad
        None,
        5,
        b"bayt",
    ],
)
def test_ilk_derece_satiri_yoksa_none(metin):
    assert yargitay.ilk_derece_kunyesi(metin) is None


def test_ilk_derece_satiri_getir_fixturunde_bulunur():
    kvt = fixture("sentetik_karar.json")["kvtcontent"]
    assert yargitay.ilk_derece_kunyesi(kvt) == ILK_DERECE_BEKLENEN


# --- sözlük ve filtreler --------------------------------------------------------------------------


async def test_mahkeme_turu_adi_uuidye_cevrilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")), json_yanit(fixture("sentetik_arama.json")))
    await yargitay.ara(hat.istemci, metin="kira", mahkeme_turu_adlari=["İş Mahkemesi", "Ağır Ceza Mahkemesi"])
    assert yollar(hat) == ["/api/mahkeme-turleri/all", "/api/kararlar"]
    assert [i.method for i in hat.istekler] == ["GET", "GET"]
    arama = hat.istekler[1]
    assert arama.url.params.get_list("mahkemeTuruIds") == [UUID_IS, UUID_AGIR_CEZA]  # tekrarlı anahtar, girdi sırası
    sorgu = arama.url.query.decode()
    assert sorgu.count("mahkemeTuruIds=") == 2 and "," not in sorgu
    assert "daireIds" not in sorgu


@pytest.mark.parametrize("ad", ["iş mahkemesi", "İŞ MAHKEMESİ", "  İş   Mahkemesi  ", "Is Mahkemesi"])
async def test_ad_eslesmesi_buyuk_kucuk_harf_ve_bosluk_toleranslidir(hat_yap, ad):
    hat = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", mahkeme_turu_adlari=[ad])
    assert hat.istekler[1].url.params.get_list("mahkemeTuruIds") == [UUID_IS]


@pytest.mark.parametrize("ad", ["(Kapatılan) İş Mahkemesi", "(KAPATILAN) iş mahkemesi", "(Kapatılan) Olmayan Mahkeme"])
async def test_onekli_mahkeme_turu_adi_yalniz_tam_basliga_eslesir_etkine_dusmez(hat_yap, ad):
    """Sözlükte yalnız etkin "İş Mahkemesi" var: önekli ad kapalı bir başlık ister, etkine sessizce düşmez."""
    hat = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")), json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", mahkeme_turu_adlari=[ad])
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bilinmeyen_ad")
    assert yollar(hat) == ["/api/mahkeme-turleri/all"]  # arama atılmadı


async def test_daire_adlari_uuidye_cevrilir_oneksiz_ad_kapaliya_duser_onekli_ad_tam_basliga_eslesir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["9. Hukuk Dairesi", "(Kapatılan) 9. Hukuk Dairesi", "3. Hukuk Dairesi", "5. Ceza Dairesi"])
    assert yollar(hat) == ["/api/daireler/all", "/api/kararlar"]
    assert hat.istekler[1].url.params.get_list("daireIds") == [UUID_DAIRE_9, UUID_DAIRE_3, UUID_DAIRE_5]  # 9: kapalı olana iki yoldan, bir kez


async def test_iki_filtre_birlikte_once_sozlukler_sonra_arama(hat_yap):
    hat = hat_yap(
        json_yanit(fixture("sentetik_mahkeme_turleri.json")),
        json_yanit(fixture("sentetik_daireler.json")),
        json_yanit(fixture("sentetik_arama_bos.json")),
    )
    await yargitay.ara(
        hat.istemci,
        metin="kira",
        mahkeme_turu_adlari=["İş Mahkemesi"],
        daire_adlari=["3. Hukuk Dairesi"],
        tarih_min=date(2025, 1, 1),
        tarih_max=date(2025, 12, 31),
        sayfa=1,
        boyut=10,
    )
    assert yollar(hat) == ["/api/mahkeme-turleri/all", "/api/daireler/all", "/api/kararlar"]
    assert parametreler(hat.istekler[2]) == [
        ("searchText", "kira"),
        ("page", "1"),
        ("size", "10"),
        ("sortOrder", "tarih_desc"),
        ("mahkemeTuruIds", UUID_IS),
        ("daireIds", UUID_DAIRE_3),
        ("kararTarihiMin", "2025-01-01"),
        ("kararTarihiMax", "2025-12-31"),
    ]


async def test_ayni_uuidye_giden_adlar_bir_kez_gonderilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["9. Hukuk Dairesi", "(Kapatılan) 9. Hukuk Dairesi", "9. HUKUK DAİRESİ"])
    assert hat.istekler[1].url.params.get_list("daireIds") == [UUID_DAIRE_9]


async def test_elli_ad_kabul_edilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["3. Hukuk Dairesi"] * 50)
    assert len(hat.istekler) == 2


@pytest.mark.parametrize("alan", ["mahkeme_turu_adlari", "daire_adlari"])
async def test_bilinmeyen_mahkeme_turu_hata(hat_yap, alan):
    sozluk = "sentetik_mahkeme_turleri.json" if alan == "mahkeme_turu_adlari" else "sentetik_daireler.json"
    hat = hat_yap(json_yanit(fixture(sozluk)), json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", **{alan: ["Olmayan Mahkeme"]})
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bilinmeyen_ad")
    assert "Olmayan" not in str(e.value)  # ad hata metnine girmez
    assert yollar(hat) == [f"/api/{'mahkeme-turleri' if alan == 'mahkeme_turu_adlari' else 'daireler'}/all"]  # arama atılmadı


async def test_listedeki_tek_bilinmeyen_ad_butun_aramayi_durdurur(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")), json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", mahkeme_turu_adlari=["İş Mahkemesi", "Olmayan"])
    assert e.value.ayrinti == "bilinmeyen_ad"
    assert "/api/kararlar" not in yollar(hat)


@pytest.mark.parametrize("ad", ["!!!", "(Kapatılan)", "(Kapatılan) !!"])
async def test_slugu_bos_kalan_ad_bilinmeyen_sayilir(hat_yap, ad):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", daire_adlari=[ad])
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bilinmeyen_ad")


UUID_DAIRE_9_ACIK = "00000000-0000-4000-8000-0000000000d8"  # etkin "9. Hukuk Dairesi" (kapalı olan: UUID_DAIRE_9)
UUID_DAIRE_9_BASKA = "00000000-0000-4000-8000-0000000000d7"


def daireler_ile(*ek: tuple[str, str], kapali_9: bool = True) -> list[dict]:
    """Daire fixture'ına `(başlık, uuid)` girdileri eklenmiş sözlük; `kapali_9=False` ise "(Kapatılan) 9. Hukuk Dairesi" çıkarılır."""
    temel = [d for d in fixture("sentetik_daireler.json") if kapali_9 or d["id"] != UUID_DAIRE_9]
    return temel + [{"id": uuid, "title": baslik} for baslik, uuid in ek]


async def daire_idleri(hat_yap, daireler: list[dict], adlar: list[str]) -> list[str]:
    hat = hat_yap(json_yanit(daireler), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=adlar)
    return hat.istekler[1].url.params.get_list("daireIds")


@pytest.mark.parametrize(
    ("ad", "beklenen"),
    [
        ("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK),  # tam başlık eşleşmesi önce gelir
        ("9. HUKUK DAİRESİ", UUID_DAIRE_9_ACIK),
        ("  9.   hukuk dairesi ", UUID_DAIRE_9_ACIK),
        ("(Kapatılan) 9. Hukuk Dairesi", UUID_DAIRE_9),
        ("(KAPATILAN) 9. hukuk dairesi", UUID_DAIRE_9),
        ("(kapatilan)9. Hukuk Dairesi", UUID_DAIRE_9),
    ],
)
async def test_acik_ad_acik_daireyi_onekli_ad_kapali_daireyi_secer(hat_yap, ad, beklenen):
    daireler = daireler_ile(("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK))
    assert await daire_idleri(hat_yap, daireler, [ad]) == [beklenen]


async def test_acik_ve_kapali_ad_birlikte_istenirse_ikisi_de_gonderilir(hat_yap):
    daireler = daireler_ile(("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK))
    adlar = ["(Kapatılan) 9. Hukuk Dairesi", "9. Hukuk Dairesi", "3. Hukuk Dairesi"]
    assert await daire_idleri(hat_yap, daireler, adlar) == [UUID_DAIRE_9, UUID_DAIRE_9_ACIK, UUID_DAIRE_3]


@pytest.mark.parametrize("ad", ["9. Hukuk Dairesi", "9. HUKUK DAİRESİ", "(Kapatılan) 9. Hukuk Dairesi"])
async def test_yalniz_kapali_varsa_oneksiz_ad_kapaliya_duser(hat_yap, ad):
    assert await daire_idleri(hat_yap, fixture("sentetik_daireler.json"), [ad]) == [UUID_DAIRE_9]


@pytest.mark.parametrize("ad", ["(Kapatılan) 9. Hukuk Dairesi", "(KAPATILAN) 9. HUKUK DAİRESİ", "(Kapatılan)9. Hukuk Dairesi", "(Kapatılan) 3. Hukuk Dairesi"])
async def test_yalniz_acik_varsa_onekli_ad_bilinmeyen_ad_etkine_dusmez(hat_yap, ad):
    """Önekli ad kapalı bir başlık ister: yalnız etkin olan varsa `bilinmeyen_ad`; arama atılmaz."""
    daireler = daireler_ile(("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK), kapali_9=False)  # sözlükte kapalı başlık yok
    hat = hat_yap(json_yanit(daireler), json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", daire_adlari=[ad])
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bilinmeyen_ad")
    assert yollar(hat) == ["/api/daireler/all"]  # arama atılmadı


async def test_onekli_bilinmeyen_ad_listedeki_taninan_adlari_da_durdurur(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")), json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["5. Ceza Dairesi", "(Kapatılan) 3. Hukuk Dairesi"])  # 3: yalnız etkin var
    assert e.value.ayrinti == "bilinmeyen_ad"
    assert "/api/kararlar" not in yollar(hat)


async def test_onekli_ad_etkin_ve_kapali_varken_yine_kapaliyi_secer_oneksiz_etkini(hat_yap):
    daireler = daireler_ile(("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK))
    hat = hat_yap(json_yanit(daireler), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["(Kapatılan) 9. Hukuk Dairesi"])
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["9. Hukuk Dairesi"])  # sözlük önbellekten
    assert [i.url.params.get_list("daireIds") for i in hat.istekler[1:]] == [[UUID_DAIRE_9], [UUID_DAIRE_9_ACIK]]


async def test_mahkeme_turunde_de_tam_baslik_once_gelir(hat_yap):
    turler = fixture("sentetik_mahkeme_turleri.json") + [{"id": UUID_DAIRE_9_ACIK, "title": "(Kapatılan) İş Mahkemesi"}]
    hat = hat_yap(json_yanit(turler), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin="kira", mahkeme_turu_adlari=["İş Mahkemesi", "(Kapatılan) İş Mahkemesi"])
    assert hat.istekler[1].url.params.get_list("mahkemeTuruIds") == [UUID_IS, UUID_DAIRE_9_ACIK]


@pytest.mark.parametrize(
    ("ek", "belirsiz", "cozulen"),
    [
        # aynı basamakta iki etkin başlık: öneksiz ad belirsiz; önekli ad (kendi basamağında tek) çözülür
        ([("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK), ("9. Hukuk Dairesi", UUID_DAIRE_9_BASKA)], "9. Hukuk Dairesi", ("(Kapatılan) 9. Hukuk Dairesi", UUID_DAIRE_9)),
        # aynı basamakta iki kapalı başlık: önekli ad belirsiz; öneksiz ad (etkin olan tek) çözülür
        (
            [("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK), ("(Kapatılan) 9. Hukuk Dairesi", UUID_DAIRE_9_BASKA)],
            "(Kapatılan) 9. Hukuk Dairesi",
            ("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK),
        ),
        # büyük/küçük harf ve boşluk farkı aynı basamaktır
        ([("9. HUKUK  DAİRESİ", UUID_DAIRE_9_ACIK), ("9. hukuk dairesi", UUID_DAIRE_9_BASKA)], "9. Hukuk Dairesi", ("5. Ceza Dairesi", UUID_DAIRE_5)),
        # etkin başlık yok: öneksiz ad kapalılara düşer ve iki kapalı varsa belirsizdir
        ([("(Kapatılan) 9. Hukuk Dairesi", UUID_DAIRE_9_BASKA)], "9. Hukuk Dairesi", ("5. Ceza Dairesi", UUID_DAIRE_5)),
        ([("(Kapatılan) 9. Hukuk Dairesi", UUID_DAIRE_9_BASKA)], "(Kapatılan) 9. Hukuk Dairesi", ("5. Ceza Dairesi", UUID_DAIRE_5)),
    ],
    ids=["iki_etkin", "iki_kapali_etkin_var", "buyuk_kucuk_harf", "yalniz_iki_kapali_oneksiz_ad", "yalniz_iki_kapali_onekli_ad"],
)
async def test_ayni_basamakta_farkli_uuid_belirsiz_ad_secilmez(hat_yap, ek, belirsiz, cozulen):
    hat = hat_yap(json_yanit(daireler_ile(*ek)), json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", daire_adlari=[belirsiz])
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "belirsiz_ad")
    assert "/api/kararlar" not in yollar(hat)  # sessizce seçilip arama atılmadı
    # kendi basamağında tek uuid'ye giden ad aynı sözlükle (önbellekten) çözülür
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=[cozulen[0]])
    assert hat.istekler[-1].url.params.get_list("daireIds") == [cozulen[1]]
    assert yollar(hat).count("/api/daireler/all") == 1


async def test_belirsiz_ad_listedeki_diger_adlari_da_durdurur(hat_yap):
    daireler = daireler_ile(("9. Hukuk Dairesi", UUID_DAIRE_9_ACIK), ("9. Hukuk Dairesi", UUID_DAIRE_9_BASKA))
    hat = hat_yap(json_yanit(daireler), json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["3. Hukuk Dairesi", "9. Hukuk Dairesi"])
    assert e.value.ayrinti == "belirsiz_ad"
    assert "/api/kararlar" not in yollar(hat)


async def test_bos_slug_basligi_hicbir_adla_eslesmez(hat_yap):
    daireler = daireler_ile(("!!!", UUID_DAIRE_9_BASKA), ("(Kapatılan)", UUID_DAIRE_9_ACIK))
    for ad in ("???", "(Kapatılan)", "(Kapatılan) !!"):
        hat = hat_yap(json_yanit(daireler))
        with pytest.raises(AdaptorHatasi) as e:
            await yargitay.ara(hat.istemci, metin="kira", daire_adlari=[ad])
        assert e.value.ayrinti == "bilinmeyen_ad", ad


async def test_sozluk_onbellegi_ikinci_aramada_istek_atmaz_ve_istemciden_bagimsizdir(hat_yap):
    ilk = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")), json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(ilk.istemci, metin="kira", mahkeme_turu_adlari=["İş Mahkemesi"])
    ikinci = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(ikinci.istemci, metin="kira", mahkeme_turu_adlari=["Ağır Ceza Mahkemesi"])
    assert yollar(ikinci) == ["/api/kararlar"]
    assert ikinci.istekler[0].url.params.get_list("mahkemeTuruIds") == [UUID_AGIR_CEZA]


async def test_sozluk_onbellegi_24_saatte_dolar(hat_yap, saat):
    hat = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")))
    ilk = await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri")
    saat.t += GUN - 5  # henüz dolmadı (istek sırasındaki bekleme süreleri dahil pay bırakılır)
    assert await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri") == ilk
    assert len(hat.istekler) == 1
    saat.t += 10  # 24 saat geçti
    assert await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri") == ilk
    assert len(hat.istekler) == 2


def test_sozluk_omru_24_saattir():
    assert yargitay.SOZLUK_OMRU_SN == 24 * 60 * 60


async def test_sozluk_onbellegi_temizlenebilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")))
    await yargitay.sozluk(hat.istemci, ad="daireler")
    await yargitay.sozluk(hat.istemci, ad="daireler")
    assert len(hat.istekler) == 1
    yargitay.sozluk_onbellegini_temizle()
    await yargitay.sozluk(hat.istemci, ad="daireler")
    assert len(hat.istekler) == 2


async def test_iki_sozluk_ayri_onbelleklenir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")), json_yanit(fixture("sentetik_daireler.json")))
    turler = await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri")
    daireler = await yargitay.sozluk(hat.istemci, ad="daireler")
    assert yollar(hat) == ["/api/mahkeme-turleri/all", "/api/daireler/all"]
    assert UUID_IS in turler.values() and UUID_DAIRE_3 in daireler.values()
    await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri")
    await yargitay.sozluk(hat.istemci, ad="daireler")
    assert len(hat.istekler) == 2


async def test_sozluk_istegi_kova_hizina_tabidir_ve_adaptor_uyumaz(hat_yap, saat):
    hat = hat_yap(json_yanit(fixture("sentetik_mahkeme_turleri.json")), json_yanit(fixture("sentetik_daireler.json")))
    await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri")
    assert saat.uykular == []
    await yargitay.sozluk(hat.istemci, ad="daireler")  # aynı kovadan ikinci istek: 1 istek / sn
    assert saat.uykular and sum(saat.uykular) >= 0.99


async def test_hatali_sozluk_yaniti_onbellege_yazilmaz(hat_yap):
    hat = hat_yap(httpx.Response(500, text="hata"), json_yanit(fixture("sentetik_daireler.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.sozluk(hat.istemci, ad="daireler")
    assert e.value.sebep == "http_500"
    assert len(hat.istekler) == 1  # adaptör yeniden denemez
    assert await yargitay.sozluk(hat.istemci, ad="daireler")  # sonraki çağrı yeniden dener
    assert len(hat.istekler) == 2


async def test_sozluk_islemi_baslik_uuid_sozlugu_doner(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")))
    sonuc = await yargitay.sozluk(hat.istemci, ad="daireler")
    assert sonuc == {
        "(Kapatılan) 9. Hukuk Dairesi": UUID_DAIRE_9,
        "3. Hukuk Dairesi": UUID_DAIRE_3,
        "5. Ceza Dairesi": UUID_DAIRE_5,
        "Hukuk Genel Kurulu": "00000000-0000-4000-8000-0000000000d0",
    }
    assert (hat.istekler[0].method, str(hat.istekler[0].url)) == ("GET", f"{TABAN}/api/daireler/all")


async def test_sozluk_donen_sozluk_onbellegi_bozmaz(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")))
    ilk = await yargitay.sozluk(hat.istemci, ad="daireler")
    ilk.clear()
    assert await yargitay.sozluk(hat.istemci, ad="daireler")


@pytest.mark.parametrize("ad", ["", "daire", "Daireler", None, 5, ["daireler"], {"a": 1}, b"daireler"])
async def test_gecersiz_sozluk_adi_istek_atmadan_reddedilir(hat_yap, ad):
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.sozluk(hat.istemci, ad=ad)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_sozluk_adi")
    assert hat.istekler == []


@pytest.mark.parametrize(
    "govde",
    [
        [{"id": UUID_IS, "title": "İş Mahkemesi"}],
        {"content": [{"id": UUID_IS, "title": "İş Mahkemesi"}]},  # sarmalayıcı nesne
        [{"id": UUID_IS, "ad": "İş Mahkemesi"}],  # yedek başlık alanları
        [{"id": UUID_IS, "adi": "İş Mahkemesi"}],
        [{"id": UUID_IS, "title": "", "ad": "İş Mahkemesi"}],  # boş başlık yedeğe düşer
        [{"id": UUID_IS, "title": "İş Mahkemesi", "ad": "Başka", "adi": "Başka", "ek": 1}],  # title önceliklidir
        [{"id": UUID_IS, "title": "  İş\n Mahkemesi "}],
        [{"id": UUID_IS, "title": "İş Mahkemesi"}, {"id": UUID_IS, "title": "İş Mahkemesi"}],  # aynı çift tekrarı
        ["x", None, {"id": "a b", "title": "Bozuk"}, {"title": "kimliksiz"}, {"id": UUID_IS, "title": "İş Mahkemesi"}],  # bozuk öğeler atlanır
    ],
)
async def test_sozluk_yanit_bicimleri(hat_yap, govde):
    hat = hat_yap(json_yanit(govde) if isinstance(govde, dict) else json_ham(govde))
    assert await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri") == {"İş Mahkemesi": UUID_IS}


@pytest.mark.parametrize(
    "govde",
    [
        [],
        {},
        {"data": [{"id": UUID_IS, "title": "İş"}]},  # başka sarmalayıcı anahtarı denenmez
        {"content": "yok"},
        "metin",
        [{"id": UUID_IS, "name": "İş"}],  # genel yedek alan adları denenmez
        [{"id": UUID_IS, "label": "İş", "text": "İş", "baslik": "İş"}],
        [{"uuid": UUID_IS, "title": "İş"}],
        [{"id": 5, "title": "İş"}],
        [{"id": UUID_IS, "title": None}],
        ["x"],
    ],
)
async def test_sozluk_beklenmeyen_bicim_ayristirma_kaymasi(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.sozluk(hat.istemci, ad="mahkeme-turleri")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "sozluk_bicimi")


async def test_ayni_baslik_farkli_uuid_sozluk_kurulamaz_ama_baska_adlar_cozulur(hat_yap):
    govde = fixture("sentetik_daireler.json") + [{"id": "00000000-0000-4000-8000-0000000000d8", "title": "3. Hukuk Dairesi"}]
    hat = hat_yap(json_yanit(govde), json_yanit(fixture("sentetik_arama_bos.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.sozluk(hat.istemci, ad="daireler")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "belirsiz_ad")
    await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["5. Ceza Dairesi"])  # arama kendi adını çözer
    assert hat.istekler[-1].url.params.get_list("daireIds") == [UUID_DAIRE_5]
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira", daire_adlari=["3. Hukuk Dairesi"])
    assert e.value.ayrinti == "belirsiz_ad"


async def test_sozluk_de_json_yerine_html_ayristirma(hat_yap):
    hat = hat_yap(httpx.Response(200, text="<!DOCTYPE html><html><body>Giriş</body></html>", headers={"content-type": "text/html"}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.sozluk(hat.istemci, ad="daireler")
    assert e.value.sebep == "ayristirma"


# --- esas / karar ile arama -----------------------------------------------------------------------


async def test_esas_ile_arama_searchtext_ve_suzme(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, esas_yil=2019, esas_sira=4321)
    assert parametreler(hat.istekler[0]) == [("searchText", "2019/4321"), ("page", "0"), ("size", "50"), ("sortOrder", "tarih_desc")]
    assert [k.esas_no for k in sonuc.ogeler] == ["2019/4321"]  # kaynak 3 öğe döndü; istemci süzdü
    assert sonuc.toplam == 1  # süzme sonrası sayfa sayısı, kaynağın toplamı (3) değil
    assert sonuc.uyarilar == ["ust_karar_kunyesi_secim_yanliligi", "istemci_tarafi_suzme"]


async def test_secim_yanliligi_uyarisi_yalniz_dondurulen_ogeler_icin_yazilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, esas_yil=2023, esas_sira=777)  # a2: mahkemeAdi boş; a1 ve a3 süzüldü
    assert [k.esas_no for k in sonuc.ogeler] == ["2023/777"]
    assert sonuc.uyarilar == ["istemci_tarafi_suzme"]


async def test_esas_karar_parametreleri_kaynaga_gonderilmez(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    await yargitay.ara(hat.istemci, esas_yil=2019, esas_sira=4321, karar_yil=2020, karar_sira=1234)
    assert {anahtar for anahtar, _ in parametreler(hat.istekler[0])} == {"searchText", "page", "size", "sortOrder"}


@pytest.mark.parametrize(
    ("alanlar", "beklenen"),
    [
        ({"esas_yil": 2019, "esas_sira": 4321}, ["2019/4321"]),
        ({"esas_yil": 2023, "esas_sira": 777}, ["2023/777"]),
        ({"esas_yil": 2019, "esas_sira": 1}, []),  # eşleşme yok: boş sonuç, hata değil
        ({"esas_yil": 2019, "esas_sira": 4321, "karar_yil": 2020, "karar_sira": 1234}, ["2019/4321"]),
        ({"esas_yil": 2019, "esas_sira": 4321, "karar_yil": 2021}, []),  # karar yılı uymaz
        ({"esas_yil": 2019, "esas_sira": 4321, "karar_sira": 1234}, ["2019/4321"]),
    ],
)
async def test_esas_karar_suzmesi(hat_yap, alanlar, beklenen):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, **alanlar)
    assert [k.esas_no for k in sonuc.ogeler] == beklenen
    assert sonuc.toplam == len(beklenen)
    assert "istemci_tarafi_suzme" in sonuc.uyarilar


@pytest.mark.parametrize(
    ("alanlar", "beklenen"),
    [
        ({"esas_yil": 2021}, ["2021/55"]),  # yalnız yıl: metin verildiği için süzme kısmi de olabilir
        ({"esas_sira": 777}, ["2023/777"]),
        ({"karar_yil": 2024}, ["2023/777"]),
        ({"karar_sira": 9}, ["2021/55"]),
    ],
)
async def test_metinle_birlikte_kismi_esas_karar_suzmesi(hat_yap, alanlar, beklenen):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", **alanlar)
    assert dict(parametreler(hat.istekler[0]))["searchText"] == "kira"  # metin verilmişse searchText metindir
    assert [k.esas_no for k in sonuc.ogeler] == beklenen
    assert sonuc.toplam == len(beklenen)


async def test_metin_ve_esas_birlikte_searchtext_metindir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", esas_yil=2019, esas_sira=4321)
    assert dict(parametreler(hat.istekler[0]))["searchText"] == "kira"
    assert [k.esas_no for k in sonuc.ogeler] == ["2019/4321"]


async def test_karar_suzmesi_karar_no_olmayan_kunyeyi_eler(hat_yap):
    hat = hat_yap(tek_oge(sil=("kararSira",)))
    sonuc = await yargitay.ara(hat.istemci, metin="kira", karar_yil=2020)
    assert sonuc.ogeler == [] and sonuc.toplam == 0


async def test_suzme_yokken_uyari_yok_toplam_kaynak_toplamidir(hat_yap):
    govde = fixture("sentetik_arama.json")
    govde["totalElements"] = 42
    hat = hat_yap(json_yanit(govde))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert sonuc.toplam == 42
    assert "istemci_tarafi_suzme" not in sonuc.uyarilar


async def test_suzme_ve_tavan_uyarilari_birlikte(hat_yap):
    govde = fixture("sentetik_arama.json")
    govde["totalElements"] = 5000
    hat = hat_yap(json_yanit(govde))
    sonuc = await yargitay.ara(hat.istemci, esas_yil=2019, esas_sira=4321)
    assert sonuc.toplam == 1  # süzme sonrası
    assert {"istemci_tarafi_suzme", "sonuc_tavani_kesildi"} <= set(sonuc.uyarilar)


async def test_eksik_esas_no_uyarisi_suzmeden_once_yazilir(hat_yap):
    hat = hat_yap(tek_oge(sil=("dosyaSira",)))
    sonuc = await yargitay.ara(hat.istemci, esas_yil=2019, esas_sira=4321)
    assert sonuc.ogeler == []
    assert sonuc.uyarilar == ["eksik_esas_no", "istemci_tarafi_suzme"]


# --- girdi doğrulama (istek atılmadan) ------------------------------------------------------------


@pytest.mark.parametrize(
    ("girdi", "ayrinti"),
    [
        ({}, "sorgu_eksik"),
        ({"metin": None}, "sorgu_eksik"),
        ({"metin": ""}, "sorgu_eksik"),
        ({"metin": "   "}, "sorgu_eksik"),
        ({"esas_yil": 2019}, "sorgu_eksik"),
        ({"esas_sira": 4321}, "sorgu_eksik"),
        ({"karar_yil": 2020, "karar_sira": 1}, "sorgu_eksik"),
        ({"daire_adlari": ["3. Hukuk Dairesi"]}, "sorgu_eksik"),
        ({"tarih_min": date(2025, 1, 1)}, "sorgu_eksik"),
        ({"metin": "ab"}, "sorgu_sinir_disi"),
        ({"metin": "  ab  "}, "sorgu_sinir_disi"),  # sayım kırpmadan sonra
        ({"metin": "k" * 251}, "sorgu_sinir_disi"),
        ({"metin": " ".join(["kira"] * 31)}, "sorgu_sinir_disi"),
        ({"metin": "kira*"}, "sorgu_sinir_disi"),
        ({"metin": "ki*ra bedeli"}, "sorgu_sinir_disi"),
        ({"metin": 5}, "gecersiz_metin"),
        ({"metin": ["kira"]}, "gecersiz_metin"),
        ({"metin": b"kira"}, "gecersiz_metin"),
        ({"metin": True}, "gecersiz_metin"),
        ({"metin": "kira", "mahkeme_turu_adlari": []}, "gecersiz_mahkeme_turu_adlari"),
        ({"metin": "kira", "mahkeme_turu_adlari": "İş Mahkemesi"}, "gecersiz_mahkeme_turu_adlari"),
        ({"metin": "kira", "mahkeme_turu_adlari": ["İş Mahkemesi", ""]}, "gecersiz_mahkeme_turu_adlari"),
        ({"metin": "kira", "mahkeme_turu_adlari": ["  "]}, "gecersiz_mahkeme_turu_adlari"),
        ({"metin": "kira", "mahkeme_turu_adlari": [1]}, "gecersiz_mahkeme_turu_adlari"),
        ({"metin": "kira", "mahkeme_turu_adlari": ["x"] * 51}, "gecersiz_mahkeme_turu_adlari"),
        ({"metin": "kira", "daire_adlari": []}, "gecersiz_daire_adlari"),
        ({"metin": "kira", "daire_adlari": "3. Hukuk Dairesi"}, "gecersiz_daire_adlari"),
        ({"metin": "kira", "daire_adlari": ["3. Hukuk Dairesi", None]}, "gecersiz_daire_adlari"),
        ({"metin": "kira", "daire_adlari": ["x"] * 51}, "gecersiz_daire_adlari"),
        ({"metin": "kira", "sayfa": -1}, "gecersiz_sayfalama"),
        ({"metin": "kira", "sayfa": True}, "gecersiz_sayfalama"),
        ({"metin": "kira", "sayfa": "0"}, "gecersiz_sayfalama"),
        ({"metin": "kira", "sayfa": 1.0}, "gecersiz_sayfalama"),
        ({"metin": "kira", "sayfa": None}, "gecersiz_sayfalama"),
        ({"metin": "kira", "boyut": 0}, "gecersiz_sayfalama"),
        ({"metin": "kira", "boyut": -5}, "gecersiz_sayfalama"),
        ({"metin": "kira", "boyut": True}, "gecersiz_sayfalama"),
        ({"metin": "kira", "boyut": "50"}, "gecersiz_sayfalama"),
        ({"metin": "kira", "boyut": 2.0}, "gecersiz_sayfalama"),
        *[
            ({"metin": "kira", alan: deger}, "gecersiz_esas_karar_no")
            for alan in ("esas_yil", "esas_sira", "karar_yil", "karar_sira")
            for deger in ("2019", 2019.5, 2019.0, True, False, 0, -1, [2019], {"a": 1})
        ],
    ],
)
async def test_gecersiz_girdi_istek_atmadan_ayristirma_hatasi(hat_yap, girdi, ayrinti):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, **girdi)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", ayrinti)
    assert hat.istekler == []


def test_sorgu_sinirlari_adlidir():
    assert (yargitay.METIN_EN_AZ_KARAKTER, yargitay.METIN_EN_COK_KARAKTER, yargitay.METIN_EN_COK_KELIME) == (3, 250, 30)


async def test_sorgu_250_karakteri_asarsa_hata(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="k" * 251)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "sorgu_sinir_disi")
    assert hat.istekler == []
    await yargitay.ara(hat.istemci, metin="k" * 250)  # tam sınır kabul edilir
    assert len(hat.istekler) == 1


@pytest.mark.parametrize("metin", ["abc", " abc ", "a b", " ".join(["kira"] * 30), "k" * 250, "ğüşiöçİı", "a" * 100 + "   " * 100])
async def test_sinir_icindeki_metin_kabul_edilir(hat_yap, metin):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.ara(hat.istemci, metin=metin)
    assert len(hat.istekler) == 1


async def test_hata_metni_sorguyu_ve_adi_tasimaz(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="gizli sorgu ifadesi *")
    assert "gizli" not in str(e.value) and "gizli" not in (e.value.ayrinti or "")


# --- yanıt ----------------------------------------------------------------------------------------


async def test_json_yerine_html_ayristirma(hat_yap):
    hat = hat_yap(httpx.Response(200, text="<!DOCTYPE html><html><body>Bakım çalışması</body></html>", headers={"content-type": "text/html; charset=utf-8"}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira")
    assert e.value.sebep == "ayristirma"
    assert "Bakım" not in str(e.value)  # kaynak metni hataya girmez


async def test_json_olmayan_duz_metin_ayristirma(hat_yap):
    hat = hat_yap(httpx.Response(200, text="not json", headers={"content-type": "text/plain"}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira")
    assert e.value.sebep == "ayristirma"


@pytest.mark.parametrize(
    "govde",
    [
        {"content": "yok", "totalElements": 1},
        {"content": {}, "totalElements": 1},
        {"content": [], "totalElements": "5"},
        {"content": [], "totalElements": -1},
        {"content": [], "totalElements": True},
        {"content": [], "totalElements": 1.5},
        {"totalElements": 3},
        {"content": []},
        {},
        {"content": None, "totalElements": None},
        {"data": {"content": [], "totalElements": 0}},
    ],
)
async def test_bozuk_govde_ayristirma_kaymasi(hat_yap, govde):
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira")
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "content_ya_da_totalElements")


@pytest.mark.parametrize("govde", [[], "metin", 5, None])
async def test_govde_nesne_degilse_ayristirma(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira")
    assert e.value.sebep == "ayristirma"


async def test_bos_sonuc_toplam_sifir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert isinstance(sonuc, AramaSonucu)
    assert (sonuc.ogeler, sonuc.toplam, sonuc.uyarilar) == ([], 0, [])


async def test_liste_yok_toplam_sifir_bos_sonuctur(hat_yap):
    hat = hat_yap(json_yanit({"totalElements": 0, "empty": True}))
    sonuc = await yargitay.ara(hat.istemci, metin="kira")
    assert (sonuc.ogeler, sonuc.toplam) == ([], 0)


@pytest.mark.parametrize(("kod", "sebep"), [(500, "http_500"), (503, "http_503"), (400, "http_400"), (429, "hiz_siniri")])
async def test_kaynak_hatasi_oldugu_gibi_yukselir_ve_adaptor_denemez(hat_yap, kod, sebep):
    hat = hat_yap(httpx.Response(kod, text="hata"))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.ara(hat.istemci, metin="kira")
    assert e.value.sebep == sebep
    assert len(hat.istekler) == 1


async def test_adaptor_gunluk_yazmaz_sorgu_ve_ad_gunluge_girmez(hat_yap, caplog):
    caplog.set_level(logging.DEBUG)
    hat = hat_yap(json_yanit(fixture("sentetik_daireler.json")), json_yanit(fixture("sentetik_arama.json")))
    await yargitay.ara(hat.istemci, metin="gizlisorguifadesi", daire_adlari=["3. Hukuk Dairesi"], esas_yil=2019, esas_sira=4321)
    metin = caplog.text
    assert "gizlisorguifadesi" not in metin and "Hukuk Dairesi" not in metin and UUID_DAIRE_3 not in metin
    assert not [k for k in caplog.records if k.name.startswith("hukuk_tr.adaptorler")]


# --- belge ----------------------------------------------------------------------------------------


async def test_sentetik_basarili_getir(hat_yap):
    kayit_ = fixture("sentetik_karar.json")
    hat = hat_yap(json_yanit(kayit_))
    belge = await yargitay.getir(hat.istemci, uuid=UUID_A1)
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("GET", f"{TABAN}/api/kararlar/karar/{UUID_A1}")
    assert istek.headers["user-agent"] == UA
    assert istek.content == b""
    assert isinstance(belge, Belge)
    assert belge.mime == "text/html"
    assert belge.kunye is None  # künyeyi kapı önbellekten doldurur
    assert "SENTETİK KARAR METNİ" in belge.metin
    assert "MAHKEMESİ: Yargıtay 9. Hukuk Dairesi SAYISI: 2019/4321 E., 2020/1234 K." in belge.metin.splitlines()
    assert "karar verilmiştir." in belge.metin and "&amp;" not in belge.metin and "<p>" not in belge.metin
    assert "gizli" not in belge.metin and "menü" not in belge.metin and "color" not in belge.metin  # script, nav ve style atılır
    ham = kayit_["kvtcontent"].encode("utf-8")
    assert belge.ham_sha256 == hashlib.sha256(ham).hexdigest()
    assert base64.b64decode(belge.ham_b64) == ham
    assert belge.uyarilar == []
    assert yargitay.ilk_derece_kunyesi(belge.metin) == ILK_DERECE_BEKLENEN


async def test_getir_taraf_adi_belgeye_ve_gunluge_girmez(hat_yap, caplog):
    """Getir fixture'ındaki okunmayan `tarafAdi` (SENTETIK_AD) `Belge`'nin hiçbir görünümüne ve günlüğe sızmaz."""
    gunluk_seviyesi_ac(caplog)
    govde = fixture("sentetik_karar.json")
    assert govde["tarafAdi"] == SENTETIK_AD
    hat = hat_yap(json_yanit(govde))
    belge = await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert "SENTETİK KARAR METNİ" in belge.metin  # içerik taşınır, ad taşınmaz
    belge_sizinti_yok(belge, caplog)


@pytest.mark.parametrize("degisim", [{"kvtcontent": None}, {"kvtcontent": ""}, {"kvtcontent": 123}, {"kvtcontent": ...}])
async def test_getir_hata_yollarinda_taraf_adi_ayrintiya_girmez(hat_yap, degisim):
    govde = {**fixture("sentetik_karar.json"), **degisim}
    hat = hat_yap(json_yanit({a: d for a, d in govde.items() if d is not ...}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    hata_sizinti_yok(e.value)


async def test_ham_bayt_kvtcontentin_utf8_baytlaridir(hat_yap):
    icerik = "<p>İLK DERECE ğüşiöç</p>"
    hat = hat_yap(json_yanit({"kvtcontent": icerik}))
    belge = await yargitay.getir(hat.istemci, uuid="a1")
    assert base64.b64decode(belge.ham_b64) == icerik.encode("utf-8")
    assert belge.ham_sha256 == hashlib.sha256(icerik.encode("utf-8")).hexdigest()
    assert belge.metin == "İLK DERECE ğüşiöç"


async def test_buyuk_ham_belgede_ham_b64_none_ama_sha_dolu(hat_yap):
    icerik = "<p>" + "a" * HAM_B64_AZAMI_BAYT + "</p>"
    hat = hat_yap(json_yanit({"kvtcontent": icerik}))
    belge = await yargitay.getir(hat.istemci, uuid="a1")
    assert belge.ham_b64 is None
    assert belge.ham_sha256 == hashlib.sha256(icerik.encode("utf-8")).hexdigest()
    assert belge.metin.startswith("aaaa")


async def test_tam_sinirdaki_ham_belgede_ham_b64_dolu(hat_yap):
    icerik = "<p>" + "a" * (HAM_B64_AZAMI_BAYT - len("<p>"))
    assert len(icerik.encode("utf-8")) == HAM_B64_AZAMI_BAYT
    hat = hat_yap(json_yanit({"kvtcontent": icerik}))
    belge = await yargitay.getir(hat.istemci, uuid="a1")
    assert belge.ham_b64 is not None and base64.b64decode(belge.ham_b64) == icerik.encode("utf-8")


async def test_cok_baytli_karakterler_sinira_bayt_olarak_sayilir(hat_yap):
    icerik = "<p>" + "ğ" * (HAM_B64_AZAMI_BAYT // 2 + 1) + "</p>"  # karakter sayısı sınırın altında, bayt sayısı üstünde
    assert len(icerik) < HAM_B64_AZAMI_BAYT < len(icerik.encode("utf-8"))
    hat = hat_yap(json_yanit({"kvtcontent": icerik}))
    assert (await yargitay.getir(hat.istemci, uuid="a1")).ham_b64 is None


@pytest.mark.parametrize("govde", [{}, {"id": UUID_A1}, {"kvtcontent": None}, {"kvtcontent": ""}, {"kvtcontent": "  \n\t "}])
async def test_kvtcontent_yok_ya_da_bossa_metin_yok(hat_yap, govde):
    hat = hat_yap(json_yanit(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "metin_yok")


@pytest.mark.parametrize("icerik", [123, ["<p>x</p>"], {"html": "x"}, True])
async def test_kvtcontent_metin_degilse_ayristirma_kaymasi(hat_yap, icerik):
    hat = hat_yap(json_yanit({"kvtcontent": icerik}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "kvtcontent_tipi")


async def test_metin_cikmayan_html_bos_metin(hat_yap):
    hat = hat_yap(json_yanit({"kvtcontent": "<html><body><script>x()</script><nav>menü</nav></body></html>"}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bos_metin")


async def test_vekil_karakterli_kvtcontent_kodlama_hatasi(hat_yap):
    hat = hat_yap(httpx.Response(200, content=b'{"kvtcontent": "<p>a \\ud800 b</p>"}', headers={"content-type": "application/json"}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "kvtcontent_kodlama")


@pytest.mark.parametrize("govde", [[], "metin", None])
async def test_getir_govde_nesne_degilse_ayristirma(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "govde_nesne_degil")


async def test_getir_json_yerine_html_ayristirma(hat_yap):
    hat = hat_yap(httpx.Response(200, text="<html><body>Hata</body></html>", headers={"content-type": "text/html"}))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert e.value.sebep == "ayristirma"


async def test_getir_404_ve_5xx_yeniden_denenmez(hat_yap):
    hat = hat_yap(httpx.Response(404, text="yok"))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=UUID_A1)
    assert (e.value.sebep, e.value.ayrinti) == ("http_404", "HTTP 404")
    assert len(hat.istekler) == 1


@pytest.mark.parametrize("kimlik", ["", " ", "a b", "a/b", "../x", "a?b=1", "a\n", "a_b", "x" * 65, "ğ", "1;2", None, 123, b"abc", [UUID_A1]])
async def test_gecersiz_uuid_istek_atmadan_reddedilir(hat_yap, kimlik):
    hat = hat_yap(json_yanit(fixture("sentetik_karar.json")))
    with pytest.raises(AdaptorHatasi) as e:
        await yargitay.getir(hat.istemci, uuid=kimlik)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "gecersiz_kimlik")
    assert hat.istekler == []


@pytest.mark.parametrize("kimlik", ["a", "A-b-9", UUID_A1, "1" * 64])
async def test_gecerli_uuid_kabul_edilir(hat_yap, kimlik):
    hat = hat_yap(json_yanit(fixture("sentetik_karar.json")))
    await yargitay.getir(hat.istemci, uuid=kimlik)
    assert hat.istekler[0].url.path == f"/api/kararlar/karar/{kimlik}"


# --- kanarya ve kayıt -----------------------------------------------------------------------------


async def test_kanarya_ara_cagirir(hat_yap):
    manifest = manifest_yukle(TEST_MANIFESTI)
    hat = hat_yap(json_yanit(fixture("sentetik_arama.json")))
    sonuc = await yargitay.kanarya(hat.istemci, manifest.kanarya.govde)
    assert isinstance(sonuc, AramaSonucu) and sonuc.toplam == 3
    assert parametreler(hat.istekler[0]) == [("searchText", "kira"), ("page", "0"), ("size", "3"), ("sortOrder", "tarih_desc")]


async def test_kanarya_govdeyi_degistirmez(hat_yap):
    govde = {"metin": "kira", "boyut": 1, "tarih_min": "2025-01-01", "tarih_max": "2025-12-31"}
    kopya = json.loads(json.dumps(govde))
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await yargitay.kanarya(hat.istemci, govde)
    assert govde == kopya
    assert dict(parametreler(hat.istekler[0]))["kararTarihiMin"] == "2025-01-01"


def test_adaptor_kayit_defterine_kaydolur_ve_uc_islemi_tasir(monkeypatch):
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    importlib.reload(yargitay)  # kayıt import anında yapılır; yeniden yükleme aynı modül nesnesini kullanır
    assert kayit.ADAPTORLER == {"yargitay": yargitay}
    assert isinstance(yargitay, kayit.Adaptor)
    assert yargitay.kimlik == "yargitay"
    assert yargitay.islemler == {"ara": yargitay.ara, "getir": yargitay.getir, "sozluk": yargitay.sozluk}


def test_modul_ikinci_kez_yuklenince_cakisma_olmaz():
    importlib.reload(yargitay)
    importlib.reload(yargitay)
    assert kayit.ADAPTORLER["yargitay"] is yargitay


@pytest.mark.parametrize("modul", ["hukuk_tr.adaptorler._ortak", "hukuk_tr.adaptorler.yargitay", "hukuk_tr.adaptorler.bedesten"])
def test_moduller_tek_basina_ice_aktarilir_dongu_yok(modul):
    kod = f"import importlib; importlib.import_module({modul!r}); from hukuk_tr import kayit; print(sorted(kayit.ADAPTORLER))"
    sonuc = subprocess.run([sys.executable, "-c", kod], capture_output=True, text=True, timeout=60, cwd=KOK / "adapters-tr", check=False)
    assert sonuc.returncode == 0, sonuc.stderr
    beklenen = {"hukuk_tr.adaptorler._ortak": "[]", "hukuk_tr.adaptorler.yargitay": "['yargitay']", "hukuk_tr.adaptorler.bedesten": "['bedesten']"}
    assert sonuc.stdout.strip() == beklenen[modul]


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_adaptor_manifestle_uyumludur(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kimlik == yargitay.kimlik
    assert set(yargitay.islemler) == set(manifest.islemler)
    assert manifest.kanarya.islem in yargitay.islemler
    adresler = [yargitay.ARAMA_URL, yargitay.KARAR_URL_SABLONU, *yargitay.SOZLUK_URLLERI.values()]
    assert {adres.split("/")[2] for adres in adresler} <= set(manifest.izinli_hostlar)
    # gerçek manifest: TR işçisi emekli (2026-12-20), egress worker; test kopyası geriye uyum için tr kalır
    assert manifest.egress == ("worker" if manifest_yolu == GERCEK_MANIFEST else "tr")
    assert manifest.kova == "yargitay"


# --- işçi gövde şeması (contract/schemas/isci.schema.json: islemler.yargitay.*) ----------------------


def dogrula(islem: str, govde):
    return list(govde_dogrulayici(islem, "yargitay").iter_errors(govde))


def test_islem_govde_semalari_gecerli_json_schemadir():
    assert set(isci_sema()["islemler"]["yargitay"]) == set(yargitay.islemler)  # her işlemin şeması var
    for islem in yargitay.islemler:
        Draft202012Validator.check_schema(isci_sema()["islemler"]["yargitay"][islem])


@pytest.mark.parametrize("islem", ["ara", "getir", "sozluk"])
def test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir(islem):
    imza = inspect.signature(getattr(yargitay, islem)).parameters
    parametreler_ = {ad for ad in imza if ad != "istemci"}
    sema = isci_sema()["islemler"]["yargitay"][islem]
    assert set(sema["properties"]) == parametreler_
    assert set(sema.get("required", [])) == {ad for ad in parametreler_ if imza[ad].default is inspect.Parameter.empty}
    assert sema["additionalProperties"] is False


def test_sema_kalip_sinir_ve_varsayilanlar_adaptorle_ayni():
    sema = isci_sema()["islemler"]["yargitay"]
    assert sema["getir"]["properties"]["uuid"]["pattern"] == "^" + yargitay.KIMLIK_KALIBI.pattern + "$"
    assert set(sema["sozluk"]["properties"]["ad"]["enum"]) == set(yargitay.SOZLUK_URLLERI) == set(typing.get_args(yargitay.SozlukAdi))
    ara = sema["ara"]["properties"]
    for alan in ("mahkeme_turu_adlari", "daire_adlari"):
        assert ara[alan]["maxItems"] == yargitay.AZAMI_AD_SAYISI and ara[alan]["minItems"] == 1
    imza = inspect.signature(yargitay.ara).parameters
    assert (imza["sayfa"].default, imza["boyut"].default) == (0, 50)
    assert ara["sayfa"]["minimum"] == 0 and ara["boyut"]["minimum"] == 1  # sayfa 0 tabanlı (Bedesten'de 1)


TAM_ARA_GOVDESI = {
    "metin": "kira bedeli",
    "mahkeme_turu_adlari": ["İş Mahkemesi", "Ağır Ceza Mahkemesi"],
    "daire_adlari": ["3. Hukuk Dairesi"],
    "tarih_min": "2025-01-01",
    "tarih_max": "2025-12-31",
    "esas_yil": 2019,
    "esas_sira": 4321,
    "karar_yil": 2020,
    "karar_sira": 1234,
    "sayfa": 2,
    "boyut": 25,
}


@pytest.mark.parametrize(
    "govde",
    [
        {"metin": "kira"},
        TAM_ARA_GOVDESI,
        {"esas_yil": 2019, "esas_sira": 4321},
        {"esas_yil": 2019, "esas_sira": 4321, "daire_adlari": ["3. Hukuk Dairesi"], "sayfa": 0},
        {"metin": "kira", "boyut": 250},  # 100'ü aşan boyut reddedilmez: adaptör kırpar ve uyarır
        {"metin": "k" * 300},  # sınırları adaptör denetler (sorgu_sinir_disi)
        {"metin": "   "},  # boşluk metni adaptörde "yok" sayılır (sorgu_eksik)
        {"metin": "kira", "daire_adlari": ["x"] * 50},
        {"metin": "kira", "tarih_max": "2024-02-29"},
    ],
)
def test_ara_govde_semasi_gecerli_govdeleri_kabul_eder(govde):
    assert not dogrula("ara", govde)


@pytest.mark.parametrize(
    "govde",
    [
        {},  # metin ya da esas_yil + esas_sira gerekir
        {"daire_adlari": ["3. Hukuk Dairesi"]},
        {"esas_yil": 2019},
        {"esas_sira": 4321},
        {"karar_yil": 2020, "karar_sira": 1},
        {"metin": 5},
        {"metin": None},
        {"metin": "kira", "mahkeme_turu_adlari": []},
        {"metin": "kira", "mahkeme_turu_adlari": [""]},
        {"metin": "kira", "mahkeme_turu_adlari": ["  "]},
        {"metin": "kira", "mahkeme_turu_adlari": [1]},
        {"metin": "kira", "mahkeme_turu_adlari": "İş Mahkemesi"},
        {"metin": "kira", "mahkeme_turu_adlari": None},
        {"metin": "kira", "daire_adlari": ["x"] * 51},
        {"metin": "kira", "daire_adlari": []},
        {"metin": "kira", "tarih_min": "01.01.2025"},
        {"metin": "kira", "tarih_min": "2025-1-1"},
        {"metin": "kira", "tarih_max": "2025-02-30"},
        {"metin": "kira", "tarih_max": 20250101},
        {"metin": "kira", "tarih_min": None},
        *[
            {"metin": "kira", alan: deger}
            for alan in ("esas_yil", "esas_sira", "karar_yil", "karar_sira", "boyut")
            for deger in ("1", 0, -1, True, 1.5, None)
        ],
        *[{"metin": "kira", "sayfa": deger} for deger in ("1", -1, True, 1.5, None)],
        {"metin": "kira", "phrase": "kira"},  # Bedesten alan adları değil
        {"metin": "kira", "tarih_bas": "2025-01-01"},
        {"metin": "kira", "searchText": "kira"},  # kaynak alan adları değil
        {"metin": "kira", "mahkemeTuruIds": []},
        {"metin": "kira", "bilinmeyen": 1},
    ],
)
def test_ara_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("ara", govde)


@pytest.mark.parametrize("kimlik", ["a", "A-b-9", UUID_A1, "1" * 64])
def test_getir_govde_semasi_gecerli_kimligi_kabul_eder(kimlik):
    assert not dogrula("getir", {"uuid": kimlik})


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"uuid": ""},
        {"uuid": "a b"},
        {"uuid": "a/b"},
        {"uuid": "../x"},
        {"uuid": "a?b=1"},
        {"uuid": "a_b"},
        {"uuid": "x" * 65},
        {"uuid": "ğ"},
        {"uuid": 123},
        {"uuid": None},
        {"uuid": UUID_A1, "ek": 1},
        {"id": UUID_A1},
        {"document_id": UUID_A1},
    ],
)
def test_getir_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("getir", govde)


@pytest.mark.parametrize("ad", ["mahkeme-turleri", "daireler"])
def test_sozluk_govde_semasi_iki_sozlugu_kabul_eder(ad):
    assert not dogrula("sozluk", {"ad": ad})


@pytest.mark.parametrize("govde", [{}, {"ad": ""}, {"ad": "daire"}, {"ad": "Daireler"}, {"ad": None}, {"ad": 1}, {"ad": ["daireler"]}, {"ad": "daireler", "ek": 1}])
def test_sozluk_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("sozluk", govde)


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_manifestteki_kanarya_govdesi_ara_govde_semasina_uyar(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kanarya.islem == "ara"
    hatalar = dogrula("ara", manifest.kanarya.govde)
    assert not hatalar, [h.message for h in hatalar]


# --- uyarı kaydı ----------------------------------------------------------------------------------


async def test_adaptorun_urettigi_butun_uyarilar_kayitli(hat_yap):
    govde = fixture("sentetik_arama.json")
    govde["totalElements"] = 5000  # sonuc_tavani_kesildi
    ek = govde["content"][0]
    govde["content"] += [
        {**ek, "id": "00000000-0000-4000-8000-0000000000b1", "dosyaSira": None},  # eksik_esas_no
        {**ek, "id": "00000000-0000-4000-8000-0000000000b2", "dosyaYil": 99},  # esas_no_bicimi
        {**ek, "id": "00000000-0000-4000-8000-0000000000b3", "kararTarihi": "yarın"},  # ayristirma_kaymasi_olasi
    ]
    hat = hat_yap(json_yanit(govde))
    sonuc = await yargitay.ara(hat.istemci, esas_yil=2019, esas_sira=4321, boyut=250, sayfa=0)  # boyut_kirpildi, istemci_tarafi_suzme
    assert set(sonuc.uyarilar) == {
        "boyut_kirpildi",
        "sonuc_tavani_kesildi",
        "istemci_tarafi_suzme",
        "ust_karar_kunyesi_secim_yanliligi",
        "eksik_esas_no",
        "esas_no_bicimi",
        "ayristirma_kaymasi_olasi",
    }
    assert len(sonuc.uyarilar) == len(set(sonuc.uyarilar))  # her uyarı bir kez
    for uyari in sonuc.uyarilar:
        assert uyari in BILINEN_UYARILAR or uyari.startswith(zr.BILINEN_UYARI_ONEKLERI), uyari


def test_yeni_uyari_uc_tarafta_kayitli():
    assert "istemci_tarafi_suzme" in BILINEN_UYARILAR
    sema = json.loads((KOK / "contract" / "schemas" / "zarf.schema.json").read_text(encoding="utf-8"))
    assert "istemci_tarafi_suzme" in sema["$defs"]["Uyarilar"]["examples"][0]
    assert '"istemci_tarafi_suzme"' in (KOK / "gateway" / "src" / "tipler.ts").read_text(encoding="utf-8")
    for uyari in ("sonuc_tavani_kesildi", "boyut_kirpildi", "ust_karar_kunyesi_secim_yanliligi", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"):
        assert uyari in BILINEN_UYARILAR
