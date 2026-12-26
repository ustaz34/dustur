"""AYM adaptörü testleri (Task 8): `hukuk_tr/adaptorler/aym.py`.

Hiçbir test gerçek bir siteye gitmez:

- HTTP katmanı `httpx.MockTransport` ile taklit edilir (istemci manifestten kurulur, kova ve saat sahtedir);
- `gercek_ag_yok` fixture'ı ad çözümlemeyi ve `socket.create_connection`'ı yasaklar;
- fixture'lar `tests/fixtures/aym/sentetik_*.json`: uydurma uuid'li, uydurma başvuru numaralı içeriktir; ad alanlarında
  yer tutucu "SENTETIK KISI ADI" vardır (gerçek kişi adı yok) ve hiçbir çıktıya sızmamalıdır.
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
from datetime import date
from pathlib import Path

import httpx
import pytest
from bedesten_yardimci import KOK, MANIFESTLER, TESTLER, UA, Hat, govde_dogrulayici, isci_sema, json_yanit
from jsonschema import Draft202012Validator
from sentetik_yardimci import SENTETIK_AD, belge_sizinti_yok, gunluk_seviyesi_ac, hata_sizinti_yok

from hukuk_tr import kayit
from hukuk_tr import zarf as zr
from hukuk_tr.adaptorler import aym
from hukuk_tr.http import KovaKayitDefteri
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.zarf import BILINEN_UYARILAR, HAM_B64_AZAMI_BAYT, AdaptorHatasi, AramaSonucu, Belge, Kunye

pytestmark = pytest.mark.usefixtures("gercek_ag_yok")

FIXTURELER = TESTLER / "fixtures" / "aym"
TEST_MANIFESTI = MANIFESTLER / "aym.yaml"
GERCEK_MANIFEST = KOK / "sources" / "aym.yaml"

TABAN = "https://kararlarbilgibankasi.anayasa.gov.tr"
ARAMA_YOLU = "/api/core/public/search"

UUID_B1 = "00000000-0000-4000-8000-0000000000b1"
UUID_B2 = "00000000-0000-4000-8000-0000000000b2"
UUID_B3 = "00000000-0000-4000-8000-0000000000b3"
UUID_C1 = "00000000-0000-4000-8000-0000000000c1"
UUID_C2 = "00000000-0000-4000-8000-0000000000c2"
UUID_X = "00000000-0000-4000-8000-0000000000ff"

BIREYSEL, NORM = "BireyselBasvuru", "NormDenetimi"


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


def json_ham(govde) -> httpx.Response:
    """Herhangi bir JSON değerini (`null` dahil) gövde olarak taşıyan 200 yanıtı."""
    return httpx.Response(200, content=json.dumps(govde).encode("utf-8"), headers={"content-type": "application/json"})


def istek_govdesi(istek: httpx.Request) -> dict:
    return json.loads(istek.content.decode("utf-8"))


def tek_oge(arama: str = "sentetik_bireysel_arama.json", *, sil: tuple[str, ...] = (), **alanlar) -> httpx.Response:
    """Arama fixture'ının ilk öğesinden `sil` alanları çıkarılıp `alanlar` eklenmiş tek öğeli yanıt."""
    govde = fixture(arama)
    oge = {a: d for a, d in govde["data"][0].items() if a not in sil}
    govde["data"] = [{**oge, **alanlar}]
    govde["total"] = 1
    return json_yanit(govde)


def detay(**oge_alanlari) -> httpx.Response:
    """Detay fixture'ının tek öğesine `oge_alanlari` işlenmiş yanıt (değeri `...` olan alan silinir)."""
    govde = fixture("sentetik_detay.json")
    oge = {**govde["data"][0], **oge_alanlari}
    govde["data"] = [{a: d for a, d in oge.items() if d is not ...}]
    return json_yanit(govde)


# --- brief testleri -------------------------------------------------------------------------------


def test_link_base64url_paddingsiz():
    uuid = "85575db4-4f07-4dd1-b067-d9d8600bbba7"
    beklenen_id = "a2JiOjg1NTc1ZGI0LTRmMDctNGRkMS1iMDY3LWQ5ZDg2MDBiYmJhNw"
    link = aym.aym_link(BIREYSEL, uuid)
    assert link == f"{TABAN}/kbb/pages/search/BireyselBasvuru?id={beklenen_id}&type=BireyselBasvuru"
    assert link.count("=") == 2 and "%3D" not in link and "&" in link  # yalnız id= ve type=; id'de base64 padding'i (=) yok
    assert base64.urlsafe_b64decode(beklenen_id + "==").decode("ascii") == f"kbb:{uuid}"  # id, "kbb:" + uuid'nin base64url'üdür


async def test_getir_basvuru_adi_belgeye_ve_gunluge_girmez(hat_yap, caplog):
    """Getir fixture'ındaki okunmayan `basvuruAdi` (SENTETIK_AD) `Belge`'nin hiçbir görünümüne ve günlüğe sızmaz."""
    gunluk_seviyesi_ac(caplog)
    assert fixture("sentetik_detay.json")["data"][0]["basvuruAdi"] == SENTETIK_AD
    hat = hat_yap(json_yanit(fixture("sentetik_detay.json")))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert "SENTETİK ÜST KURUL KARARI" in belge.metin  # içerik taşınır, ad taşınmaz
    belge_sizinti_yok(belge, caplog)


async def test_getir_hata_yollarinda_basvuru_adi_ayrintiya_girmez(hat_yap):
    for degisim in ({"icerik": ...}, {"icerik": ""}, {"id": UUID_B2}):  # içerik yok / boş / kimlik uyuşmazlığı
        hat = hat_yap(detay(**degisim))
        with pytest.raises(AdaptorHatasi) as e:
            await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
        hata_sizinti_yok(e.value)


async def test_icerik_entityleri_cozulur(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_detay.json")))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert "SENTETİK ÜST KURUL KARARI" in belge.metin  # &Uuml; → Ü
    assert "&Uuml;" not in belge.metin and "&nbsp;" not in belge.metin and "&amp;" not in belge.metin
    assert "Sentetik karar metni & gerekçesi." in belge.metin  # &nbsp; boşluk, &amp; &
    assert "gizli()" not in belge.metin and "menü" not in belge.metin and "color:red" not in belge.metin  # script/nav/style atılır


async def test_kacisli_duz_metin_etikete_donusmez_cift_cozme_yok(hat_yap):
    """`&lt;madde 5&gt;` kararın düz metnidir: `<madde 5>` olarak korunur (çift çözme etiket sanıp düşürürdü)."""
    icerik = "<p>Karar &lt;madde 5&gt; hükmü.</p><p>&lt;script&gt;x()&lt;/script&gt; &lt;b&gt;kalın&lt;/b&gt;</p><p>&amp;lt;ham&amp;gt; &amp;amp;</p>"
    hat = hat_yap(detay(icerik=icerik))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert belge.metin == "Karar <madde 5> hükmü.\n<script>x()</script> <b>kalın</b>\n&lt;ham&gt; &amp;"
    assert "<madde 5>" in belge.metin  # etiket sanılıp atılmadı
    assert base64.b64decode(belge.ham_b64).decode("utf-8") == icerik  # ham baytlar hiç değişmez


async def test_nbsp_sade_bosluk_olur(hat_yap):
    hat = hat_yap(detay(icerik="<p>A&nbsp;B&nbsp;&nbsp;C&#160;D\u00a0E</p>"))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert belge.metin == "A B C D E"
    assert "\xa0" not in belge.metin and "&nbsp;" not in belge.metin


async def test_indirme_ucu_hic_cagrilmaz(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")), json_yanit(fixture("sentetik_detay.json")), json_yanit(fixture("sentetik_norm_arama.json")))
    await aym.ara(hat.istemci, tip=BIREYSEL, sorgu="kira")
    await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    await aym.ara(hat.istemci, tip=NORM, esas_no="2020/45")
    assert len(hat.istekler) == 3
    for istek in hat.istekler:
        assert (istek.method, istek.url.path, istek.url.query) == ("POST", ARAMA_YOLU, b"")  # tek uç: yalnız JSON arama ucu
        assert str(istek.url) == f"{TABAN}{ARAMA_YOLU}"
        assert not [ad for ad in istek.headers if ad.lower().startswith("x-captcha")]  # doğrulama başlığı hiç gönderilmez


async def test_govde_utf8_bayt(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    await aym.ara(hat.istemci, tip=BIREYSEL, sorgu="kiracı hakkı İÇİN şğü", sayfa=2, boyut=7)
    istek = hat.istekler[0]
    beklenen = json.dumps({"kararTipi": BIREYSEL, "query": "kiracı hakkı İÇİN şğü", "page": 2, "size": 7}, ensure_ascii=False).encode("utf-8")
    assert istek.content == beklenen  # ham UTF-8 bayt, \uXXXX kaçışı yok, anahtar sırası sabit
    assert "kiracı".encode() in istek.content and b"\\u" not in istek.content
    assert istek.headers["content-type"] == "application/json; charset=utf-8"
    assert istek.headers["user-agent"] == UA


async def test_bireysel_kunye_basvuru_no(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL, sorgu="kira")
    assert isinstance(sonuc, AramaSonucu)
    assert (sonuc.toplam, sonuc.uyarilar, len(sonuc.ogeler)) == (389, [], 3)
    kunye = sonuc.ogeler[0]
    assert isinstance(kunye, Kunye)
    assert kunye.model_dump(mode="json") == {
        "tip": "karar",
        "kaynak": "aym",
        "kimlik": f"aym:BireyselBasvuru:{UUID_B1}",
        "tur": "AYM_BIREYSEL",
        "mahkeme": "Anayasa Mahkemesi",
        "daire": "Sentetik Birinci Bölüm",
        "esas_no": "2019/12345",  # esas_no = basvuruNo
        "karar_no": None,
        "karar_tarihi": "2022-03-15",
        "resmi_link": aym.aym_link(BIREYSEL, UUID_B1),
        "tr_uri": "tr://aym/bireysel/2019-12345",
        "ilk_derece_kaynagi": None,
        "alt_mahkeme": None,
        "es_kimlikler": [],
        "validity_signal": None,
        "bayatlik": None,
        "consensus_signal": None,
    }


# --- künye: norm denetimi ve numara kuralları --------------------------------------------------------


async def test_norm_kunye_esas_ve_karar_no(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_norm_arama.json")))
    sonuc = await aym.ara(hat.istemci, tip=NORM)
    assert (sonuc.toplam, sonuc.uyarilar) == (5683, [])
    kunye = sonuc.ogeler[0]
    assert (kunye.kimlik, kunye.tur, kunye.mahkeme, kunye.daire) == (f"aym:NormDenetimi:{UUID_C1}", "AYM_NORM", "Anayasa Mahkemesi", "Sentetik Genel Kurul")
    assert (kunye.esas_no, kunye.karar_no, kunye.karar_tarihi) == ("2020/45", "2021/87", date(2021, 6, 24))
    assert kunye.tr_uri == "tr://aym/norm/2020-45"  # norm adresi esas numarasından üretilir (spec: tr://aym/<norm|bireysel>/<no>)
    assert kunye.resmi_link == aym.aym_link(NORM, UUID_C1)
    assert kunye.ilk_derece_kaynagi is None and kunye.alt_mahkeme is None


async def test_tire_ayiricili_numaralar_yil_bolu_sira_olur(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_norm_arama.json")))
    sonuc = await aym.ara(hat.istemci, tip=NORM)
    ikinci = sonuc.ogeler[1]
    assert (ikinci.esas_no, ikinci.karar_no, ikinci.tr_uri) == ("2019/101", "2020/33", "tr://aym/norm/2019-101")
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler[1].esas_no, sonuc.ogeler[1].tr_uri) == ("2018/6789", "tr://aym/bireysel/2018-6789")


@pytest.mark.parametrize("ham", ["2019 / 12345", " 2019-12345 ", "2019 -12345"])
async def test_numara_bosluklari_tolere_edilir(hat_yap, ham):
    hat = hat_yap(tek_oge(basvuruNo=ham))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler[0].esas_no, sonuc.ogeler[0].tr_uri, sonuc.uyarilar) == ("2019/12345", "tr://aym/bireysel/2019-12345", [])


@pytest.mark.parametrize("alanlar", [{"basvuruNo": None}, {"basvuruNo": ""}, {"basvuruNo": "   "}, {"basvuruNo": 201912345}, {"basvuruNo": ...}])
async def test_eksik_basvuru_no_oge_atlanir(hat_yap, alanlar):
    sil = ("basvuruNo",) if alanlar["basvuruNo"] is ... else ()
    hat = hat_yap(tek_oge(sil=sil, **({} if sil else alanlar)))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler, sonuc.uyarilar, sonuc.toplam) == ([], ["eksik_esas_no"], 1)


async def test_eksik_esas_no_norm_ogesi_atlanir(hat_yap):
    hat = hat_yap(tek_oge("sentetik_norm_arama.json", sil=("esasNo",)))
    sonuc = await aym.ara(hat.istemci, tip=NORM)
    assert (sonuc.ogeler, sonuc.uyarilar) == ([], ["eksik_esas_no"])


async def test_alan_adlari_varliga_ozeldir_genel_yedek_yok(hat_yap):
    """Bireysel öğe `esasNo`'ya, norm öğesi `basvuruNo`'ya düşmez; ölçülmemiş genel adlar denenmez."""
    hat = hat_yap(tek_oge(sil=("basvuruNo",), esasNo="2019/12345", esas_no="2019/12345", numara="2019/12345"))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler, sonuc.uyarilar) == ([], ["eksik_esas_no"])
    hat = hat_yap(tek_oge("sentetik_norm_arama.json", sil=("esasNo",), basvuruNo="2020/45"))
    sonuc = await aym.ara(hat.istemci, tip=NORM)
    assert (sonuc.ogeler, sonuc.uyarilar) == ([], ["eksik_esas_no"])
    hat = hat_yap(tek_oge(kararNo="2020/9"))  # bireyselde kararNo okunmaz
    assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].karar_no is None


async def test_norm_karar_no_yoksa_none_ve_uyari_yok(hat_yap):
    hat = hat_yap(tek_oge("sentetik_norm_arama.json", sil=("kararNo",)))
    sonuc = await aym.ara(hat.istemci, tip=NORM)
    assert (sonuc.ogeler[0].karar_no, sonuc.uyarilar) == (None, [])


@pytest.mark.parametrize("ham", ["2019-1x", "12345", "19/45", "abc", "2019/", "2019/45/1"])
async def test_bicimi_bozuk_numara_oge_kalir_adres_uretilmez(hat_yap, ham):
    hat = hat_yap(tek_oge(basvuruNo=ham))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler[0].esas_no, sonuc.ogeler[0].tr_uri, sonuc.uyarilar) == (ham, None, ["esas_no_bicimi"])


async def test_bozuk_norm_karar_no_oge_kalir(hat_yap):
    hat = hat_yap(tek_oge("sentetik_norm_arama.json", kararNo="yok"))
    sonuc = await aym.ara(hat.istemci, tip=NORM)
    assert (sonuc.ogeler[0].esas_no, sonuc.ogeler[0].karar_no, sonuc.ogeler[0].tr_uri) == ("2020/45", "yok", "tr://aym/norm/2020-45")
    assert sonuc.uyarilar == ["esas_no_bicimi"]


# --- künye: tarih, kimlik, daire ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("ham", "beklenen"),
    [
        ("2022-03-15", date(2022, 3, 15)),
        ("2021-11-30T00:00:00", date(2021, 11, 30)),  # tarih-saat: gün kısmı
        ("2021-11-30T10:20:30.123", date(2021, 11, 30)),
        ("2020-12-31T21:00:00.000Z", date(2021, 1, 1)),  # saat dilimli: ortak gün ayrıştırıcı İstanbul gününe çevirir
        ("15.03.2022", date(2022, 3, 15)),
        (None, None),
        ("", None),
    ],
)
async def test_karar_tarihi_ortak_gun_ayristiricisiyla_okunur(hat_yap, ham, beklenen):
    hat = hat_yap(tek_oge(kararTarihi=ham))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler[0].karar_tarihi, sonuc.uyarilar) == (beklenen, [])


@pytest.mark.parametrize(
    ("ham", "beklenen"),
    [
        ("2020-12-31T21:00:00Z", date(2021, 1, 1)),  # UTC 21:00 = İstanbul gece yarısı: ertesi gün
        ("2020-12-31T21:00:00.000Z", date(2021, 1, 1)),
        ("2021-03-14T21:00:00.000Z", date(2021, 3, 15)),
        ("2021-03-15T00:00:00+03:00", date(2021, 3, 15)),  # İstanbul yerel gece yarısı: aynı gün
        ("2021-03-15T10:00:00Z", date(2021, 3, 15)),  # gün içi: aynı gün
        ("2021-03-15T20:59:59.999Z", date(2021, 3, 15)),  # İstanbul 23:59:59: hâlâ aynı gün
        ("2021-03-15", date(2021, 3, 15)),  # düz tarih hiç dönüştürülmez
        ("2020-12-31", date(2020, 12, 31)),
    ],
)
async def test_saat_dilimli_tarih_istanbul_gunune_cevrilir_duz_tarih_degismez(hat_yap, ham, beklenen):
    hat = hat_yap(tek_oge(kararTarihi=ham))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler[0].karar_tarihi, sonuc.uyarilar) == (beklenen, [])


async def test_karar_tarihi_alani_yoksa_none(hat_yap):
    hat = hat_yap(tek_oge(sil=("kararTarihi",)))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler[0].karar_tarihi, sonuc.uyarilar) == (None, [])


@pytest.mark.parametrize("ham", ["yarın", "2022-13-45", "2022-02-30", 20220315, ["2022-03-15"]])
async def test_okunamayan_karar_tarihi_oge_kalir_ve_kayma_uyarisi(hat_yap, ham):
    hat = hat_yap(tek_oge(kararTarihi=ham))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (sonuc.ogeler[0].karar_tarihi, sonuc.uyarilar) == (None, ["ayristirma_kaymasi_olasi"])  # kaynağın metni uyarıya girmez


@pytest.mark.parametrize("kimlik", [None, "", "a b", "a/b", "../x", "a?b=1", "x" * 65, "ğ", 123, ["a"], {"a": 1}])
async def test_guvensiz_kimlikli_oge_atlanir(hat_yap, kimlik):
    govde = fixture("sentetik_bireysel_arama.json")
    govde["data"][0]["id"] = kimlik
    hat = hat_yap(json_yanit(govde))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert [k.kimlik for k in sonuc.ogeler] == [f"aym:BireyselBasvuru:{UUID_B2}", f"aym:BireyselBasvuru:{UUID_B3}"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_nesne_olmayan_oge_atlanir(hat_yap):
    govde = fixture("sentetik_bireysel_arama.json")
    govde["data"][1:] = ["metin", None, 5, [], govde["data"][1]]
    hat = hat_yap(json_yanit(govde))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL)
    assert [k.kimlik for k in sonuc.ogeler] == [f"aym:BireyselBasvuru:{UUID_B1}", f"aym:BireyselBasvuru:{UUID_B2}"]
    assert sonuc.uyarilar == ["ayristirma_kaymasi_olasi"]


async def test_daire_kararverenbirim_temizlenir_bos_ise_none(hat_yap):
    hat = hat_yap(tek_oge(kararVerenBirim="  Birinci\n Bölüm\x00  "))
    assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire == "Birinci Bölüm"
    for bos in (None, "", "   ", 5):
        hat = hat_yap(tek_oge(kararVerenBirim=bos))
        assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire is None
    hat = hat_yap(tek_oge(kararVerenBirim="x" * 500))
    assert len((await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire) == aym.AD_AZAMI_KARAKTER


# --- daire: gerçek kayıtta `kararVerenBirim` bir UUID'dir; okunabilir ad `kararVerenBirimLabel`'dadır (2026-12-20 gerçek yanıt) --------------------

GERCEK_YAPI = "sentetik_arama_gercek_yapi.json"
BIRIM_UUID = "00000000-0000-4000-8000-0000000000e2"  # gerçek yapılı fixture'daki `kararVerenBirim`


async def _daire_al(hat_yap, arama: str = GERCEK_YAPI, **alanlar):
    hat = hat_yap(tek_oge(arama, **alanlar))
    return (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire


async def test_daire_gercek_yapida_etiketten_gelir_uuid_degil(hat_yap):
    ham = fixture(GERCEK_YAPI)
    assert ham["data"][0]["kararVerenBirim"] == BIRIM_UUID  # fixture gerçek yapıyı taşır: birim bir UUID
    hat = hat_yap(json_yanit(ham))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL, sorgu="kira", boyut=1)
    assert sonuc.uyarilar == [] and len(sonuc.ogeler) == 1
    kunye = sonuc.ogeler[0]
    assert kunye.daire == "Sentetik Birinci Bölüm" and kunye.esas_no == "2000/00001"
    assert BIRIM_UUID not in sonuc.model_dump_json()  # UUID hiçbir künye alanına (kimlik dahil) sızmaz
    assert not aym.UUID_KALIBI.fullmatch(kunye.daire)


async def test_daire_etiketi_temizlenir_kirpilir_ve_duz_metin_birimden_once_gelir(hat_yap):
    assert await _daire_al(hat_yap, kararVerenBirimLabel="  Birinci\n Bölüm\x00  ") == "Birinci Bölüm"
    assert len(await _daire_al(hat_yap, kararVerenBirimLabel="x" * 500)) == aym.AD_AZAMI_KARAKTER
    assert await _daire_al(hat_yap, kararVerenBirim="Sentetik Düz Birim", kararVerenBirimLabel="Sentetik Etiket") == "Sentetik Etiket"


@pytest.mark.parametrize(
    "etiket",
    [..., None, "", "   ", "\x00", 5, True, {"ad": "x"}, BIRIM_UUID, BIRIM_UUID.upper(), f"  {BIRIM_UUID} "],
)
async def test_daire_etiket_yok_ya_gecersizse_ve_birim_uuid_ise_none_uuid_daire_olmaz(hat_yap, etiket):
    hat = hat_yap(tek_oge(GERCEK_YAPI, sil=("kararVerenBirimLabel",) if etiket is ... else (), **({} if etiket is ... else {"kararVerenBirimLabel": etiket})))
    assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire is None


async def test_daire_buyuk_harfli_uuid_birim_de_daire_olmaz(hat_yap):
    hat = hat_yap(tek_oge(GERCEK_YAPI, sil=("kararVerenBirimLabel",), kararVerenBirim=BIRIM_UUID.upper()))
    assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire is None


async def test_daire_etiket_yoksa_duz_metin_birim_yedek_olur_uuid_olan_birim_olmaz(hat_yap):
    hat = hat_yap(tek_oge(GERCEK_YAPI, sil=("kararVerenBirimLabel",), kararVerenBirim="Sentetik İkinci Bölüm"))
    assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire == "Sentetik İkinci Bölüm"
    assert await _daire_al(hat_yap, kararVerenBirimLabel=BIRIM_UUID, kararVerenBirim="Sentetik İkinci Bölüm") == "Sentetik İkinci Bölüm"  # etiket UUID: sıradaki aday
    hat = hat_yap(tek_oge(GERCEK_YAPI, sil=("kararVerenBirimLabel", "kararVerenBirim")))
    assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire is None
    hat = hat_yap(tek_oge("sentetik_bireysel_arama.json"))  # eski fixture: yalnız düz metin `kararVerenBirim`
    assert (await aym.ara(hat.istemci, tip=BIREYSEL)).ogeler[0].daire == "Sentetik Birinci Bölüm"


async def test_bos_sonuc(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL, sorgu="olmayan")
    assert (sonuc.ogeler, sonuc.toplam, sonuc.uyarilar) == ([], 0, [])


# --- kişisel veri ---------------------------------------------------------------------------------


@pytest.mark.parametrize(("arama", "tip"), [("sentetik_bireysel_arama.json", BIREYSEL), ("sentetik_norm_arama.json", NORM)])
async def test_basvuru_adi_hicbir_ciktiya_girmez(hat_yap, caplog, arama, tip):
    caplog.set_level(logging.DEBUG)
    govde = fixture(arama)
    assert all(oge["basvuruAdi"] == SENTETIK_AD for oge in govde["data"])
    govde["data"].append({"id": UUID_X, "basvuruAdi": SENTETIK_AD})  # eksik_esas_no: öğe atlanır, ad yine de sızmaz
    govde["data"].append({"id": "güvensiz id", "basvuruAdi": SENTETIK_AD})  # ayristirma_kaymasi_olasi
    hat = hat_yap(json_yanit(govde))
    sonuc = await aym.ara(hat.istemci, tip=tip, sorgu="kira")
    assert len(sonuc.ogeler) == len(govde["data"]) - 2
    assert set(sonuc.uyarilar) == {"eksik_esas_no", "ayristirma_kaymasi_olasi"}
    seri = sonuc.model_dump_json()
    assert SENTETIK_AD not in seri  # AramaSonucu'nun serileştirilmiş hâlinde hiçbir yerde yok
    assert "basvuruAdi" not in seri and "basvuru_adi" not in seri
    assert SENTETIK_AD not in caplog.text and not [k for k in caplog.records if k.name.startswith("hukuk_tr.adaptorler")]


async def test_basvuru_adi_hata_ayrintisina_sizmaz(hat_yap):
    for govde in ({"data": "x", "basvuruAdi": SENTETIK_AD, "total": 1}, {"basvuruAdi": SENTETIK_AD}, {"data": [], "total": SENTETIK_AD, "basvuruAdi": SENTETIK_AD}):
        hat = hat_yap(json_yanit(govde))
        with pytest.raises(AdaptorHatasi) as e:
            await aym.ara(hat.istemci, tip=BIREYSEL)
        assert SENTETIK_AD not in f"{e.value.sebep} {e.value.ayrinti} {e.value!s} {e.value!r}"
    hat = hat_yap(detay(id=UUID_B2, basvuruAdi=SENTETIK_AD))  # kimlik_uyusmazligi: ad hata ayrıntısına girmez
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert SENTETIK_AD not in f"{e.value.sebep} {e.value.ayrinti} {e.value!s} {e.value!r}"


# --- arama: gövde, sayfalama ------------------------------------------------------------------------


async def test_govde_yalniz_verilen_alanlari_tasir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")), json_yanit(fixture("sentetik_norm_arama.json")), json_yanit(fixture("sentetik_norm_arama.json")))
    await aym.ara(hat.istemci, tip=BIREYSEL)
    assert istek_govdesi(hat.istekler[0]) == {"kararTipi": "BireyselBasvuru", "page": 1, "size": 20}  # varsayılanlar: sayfa 1, boyut 20
    await aym.ara(hat.istemci, tip=NORM, esas_no="2020-45", karar_no="2021/87", sorgu="  anayasa  ")
    govde = istek_govdesi(hat.istekler[1])
    assert govde == {"kararTipi": "NormDenetimi", "query": "anayasa", "esasNo": "2020/45", "kararNo": "2021/87", "page": 1, "size": 20}
    assert list(govde) == ["kararTipi", "query", "esasNo", "kararNo", "page", "size"]
    await aym.ara(hat.istemci, tip=NORM, karar_no="2021-87")
    assert istek_govdesi(hat.istekler[2]) == {"kararTipi": "NormDenetimi", "kararNo": "2021/87", "page": 1, "size": 20}


async def test_bireysel_basvuru_no_govdede_normallesir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    await aym.ara(hat.istemci, tip=BIREYSEL, basvuru_no="2019-12345")
    assert istek_govdesi(hat.istekler[0]) == {"kararTipi": "BireyselBasvuru", "basvuruNo": "2019/12345", "page": 1, "size": 20}


async def test_sayfa_1_tabanlidir_ve_aynen_gonderilir(hat_yap):
    assert aym.ILK_SAYFA == 1
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    await aym.ara(hat.istemci, tip=BIREYSEL, sayfa=3, boyut=50)
    assert (istek_govdesi(hat.istekler[0])["page"], istek_govdesi(hat.istekler[0])["size"]) == (3, 50)


async def test_kaynak_sayfa_tabani_degisirse_yalniz_sabit_degisir(hat_yap, monkeypatch):
    """Çağıranın `sayfa`'sı 1 tabanlı kalır; kaynağın tabanı ölçülünce yalnız `KAYNAK_SAYFA_TABANI` değişir."""
    monkeypatch.setattr(aym, "KAYNAK_SAYFA_TABANI", 0)
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")), json_yanit(fixture("sentetik_bireysel_arama.json")), detay())
    await aym.ara(hat.istemci, tip=BIREYSEL)
    await aym.ara(hat.istemci, tip=BIREYSEL, sayfa=3)
    await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert [istek_govdesi(istek)["page"] for istek in hat.istekler] == [0, 2, 0]


async def test_boyut_100u_asarsa_kirpilir_ve_uyarilir(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL, boyut=500)
    assert istek_govdesi(hat.istekler[0])["size"] == 100
    assert sonuc.uyarilar == ["boyut_kirpildi"]


async def test_boyut_100_kirpilmaz(hat_yap):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL, boyut=100)
    assert istek_govdesi(hat.istekler[0])["size"] == 100
    assert "boyut_kirpildi" not in sonuc.uyarilar


# --- arama: girdi doğrulama (istek atılmadan) ----------------------------------------------------------


async def hata_bekle(hat: Hat, coro) -> AdaptorHatasi:
    with pytest.raises(AdaptorHatasi) as e:
        await coro
    assert hat.istekler == []  # hiçbir doğrulama hatası kaynağa istek atmaz
    return e.value


@pytest.mark.parametrize("tip", [None, "", "normdenetimi", "NORMDENETIMI", "Norm", "bireysel", "BireyselBasvuru ", " NormDenetimi", 1, ["NormDenetimi"], b"NormDenetimi"])
async def test_gecersiz_tip(hat_yap, tip):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    hata = await hata_bekle(hat, aym.ara(hat.istemci, tip=tip))
    assert (hata.sebep, hata.ayrinti) == ("ayristirma", "gecersiz_tip")
    hat = hat_yap(json_yanit(fixture("sentetik_detay.json")))
    hata = await hata_bekle(hat, aym.getir(hat.istemci, tip=tip, uuid=UUID_B1))
    assert (hata.sebep, hata.ayrinti) == ("ayristirma", "gecersiz_tip")


@pytest.mark.parametrize("sorgu", ["", " ", "\n\t ", "x" * 251, " " + "x" * 251, 5, ["kira"], b"kira", True])
async def test_gecersiz_sorgu(hat_yap, sorgu):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    hata = await hata_bekle(hat, aym.ara(hat.istemci, tip=BIREYSEL, sorgu=sorgu))
    assert (hata.sebep, hata.ayrinti) == ("ayristirma", "gecersiz_sorgu")


@pytest.mark.parametrize("sorgu", ["x", "x" * 250, "  " + "x" * 250 + "  ", "kiracı Üİ"])
async def test_gecerli_sorgu_kabul_edilir(hat_yap, sorgu):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    await aym.ara(hat.istemci, tip=BIREYSEL, sorgu=sorgu)
    assert istek_govdesi(hat.istekler[0])["query"] == sorgu.strip()


@pytest.mark.parametrize("deger", ["", " ", "2019", "2019/", "/12345", "19/12345", "20199/1", "2019//1", "2019/1/2", "2019/x", "2019 /1", " 2019/1", "2019/1 ", "2019/1\n", "٢٠١٩/١", "2019/" + "1" * 10, 20191, ["2019/1"], b"2019/1", True])
@pytest.mark.parametrize(("alan", "tip"), [("basvuru_no", BIREYSEL), ("esas_no", NORM), ("karar_no", NORM)])
async def test_gecersiz_numara_bicimi(hat_yap, alan, tip, deger):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    hata = await hata_bekle(hat, aym.ara(hat.istemci, tip=tip, **{alan: deger}))
    assert (hata.sebep, hata.ayrinti) == ("ayristirma", f"gecersiz_{alan}")


@pytest.mark.parametrize(
    ("tip", "alan"),
    [(NORM, "basvuru_no"), (BIREYSEL, "esas_no"), (BIREYSEL, "karar_no")],
)
async def test_tip_numara_uyumsuzlugu_gecersiz_parametre(hat_yap, tip, alan):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    hata = await hata_bekle(hat, aym.ara(hat.istemci, tip=tip, **{alan: "2019/12345"}))
    assert (hata.sebep, hata.ayrinti) == ("ayristirma", "gecersiz_parametre")


@pytest.mark.parametrize("alanlar", [{"sayfa": 0}, {"sayfa": -1}, {"sayfa": "1"}, {"sayfa": 1.0}, {"sayfa": True}, {"sayfa": None}, {"boyut": 0}, {"boyut": -5}, {"boyut": "20"}, {"boyut": 2.5}, {"boyut": True}, {"boyut": None}])
async def test_gecersiz_sayfalama(hat_yap, alanlar):
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    hata = await hata_bekle(hat, aym.ara(hat.istemci, tip=BIREYSEL, **alanlar))
    assert (hata.sebep, hata.ayrinti) == ("ayristirma", "gecersiz_sayfalama")


@pytest.mark.parametrize("kimlik", ["", " ", "a b", "a/b", "../x", "a?b=1", "a\n", "a_b", "x" * 65, "ğ", "1;2", None, 123, b"abc", [UUID_B1]])
async def test_gecersiz_uuid_istek_atmadan_reddedilir(hat_yap, kimlik):
    hat = hat_yap(json_yanit(fixture("sentetik_detay.json")))
    hata = await hata_bekle(hat, aym.getir(hat.istemci, tip=BIREYSEL, uuid=kimlik))
    assert (hata.sebep, hata.ayrinti) == ("ayristirma", "gecersiz_kimlik")


@pytest.mark.parametrize("kimlik", ["a", "A-b-9", UUID_B1, "85575db4-4f07-4dd1-b067-d9d8600bbba7", "1" * 64])
async def test_gecerli_uuid_kabul_edilir(hat_yap, kimlik):
    hat = hat_yap(detay(id=kimlik))
    await aym.getir(hat.istemci, tip=NORM, uuid=kimlik)
    assert istek_govdesi(hat.istekler[0])["id"] == kimlik


def test_aym_link_guvensiz_girdiyi_reddeder():
    for tip, uuid in [("norm", UUID_B1), ("", UUID_B1), (None, UUID_B1), (BIREYSEL, ""), (BIREYSEL, "a/b"), (BIREYSEL, "a b"), (BIREYSEL, None), (BIREYSEL, "x" * 65)]:
        with pytest.raises(ValueError):
            aym.aym_link(tip, uuid)
    assert aym.aym_link(NORM, UUID_C1).endswith("&type=NormDenetimi") and "/search/NormDenetimi?id=" in aym.aym_link(NORM, UUID_C1)


# --- arama: yanıt biçimi -------------------------------------------------------------------------


@pytest.mark.parametrize("govde", [None, [], "metin", 5])
async def test_govde_nesne_degilse_ayristirma(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "govde_nesne_degil")  # Yargıtay ile aynı


@pytest.mark.parametrize(
    "govde",
    [
        {},  # sarmalayıcı yok
        {"total": 3},
        {"items": [], "total": 0},  # ölçülmemiş genel adlara düşülmez
        {"content": [], "total": 0},
        {"results": [], "total": 0},
        {"data": None, "total": 0},
        {"data": "x", "total": 0},
        {"data": {"id": UUID_B1}, "total": 1},
    ],
)
async def test_liste_sarmalayicisi_bulunamazsa_ayristirma_kaymasi(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "data_ya_da_total")  # tahmin edilmez; kanarya bu sebebe bakar
    assert len(hat.istekler) == 1


@pytest.mark.parametrize("toplam", [None, "389", -1, 1.5, True, [], {}])
async def test_toplam_yoksa_ya_da_gecersizse_ayristirma_kaymasi(hat_yap, toplam):
    govde = fixture("sentetik_bireysel_arama.json")
    govde["total"] = toplam
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "data_ya_da_total")
    govde.pop("total")
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.ara(hat.istemci, tip=BIREYSEL)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "data_ya_da_total")


@pytest.mark.parametrize("islem", ["ara", "getir"])
@pytest.mark.parametrize(("kod", "sebep"), [(429, "hiz_siniri"), (500, "http_500"), (403, "http_403"), (404, "http_404")])
async def test_kaynak_hatasi_yutulmaz_ve_yeniden_denenmez(hat_yap, islem, kod, sebep):
    hat = hat_yap(httpx.Response(kod, text="hata"))
    with pytest.raises(AdaptorHatasi) as e:
        if islem == "ara":
            await aym.ara(hat.istemci, tip=BIREYSEL, sorgu="kira")
        else:
            await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert e.value.sebep == sebep
    assert len(hat.istekler) == 1  # adaptör yeniden denemez


async def test_adaptor_gunluk_yazmaz_sorgu_ve_numara_gunluge_girmez(hat_yap, caplog):
    caplog.set_level(logging.DEBUG)
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")), json_yanit(fixture("sentetik_detay.json")))
    await aym.ara(hat.istemci, tip=BIREYSEL, sorgu="gizlisorguifadesi", basvuru_no="2019/12345")
    await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert "gizlisorguifadesi" not in caplog.text and "12345" not in caplog.text and SENTETIK_AD not in caplog.text
    assert not [k for k in caplog.records if k.name.startswith("hukuk_tr.adaptorler")]


# --- belge ----------------------------------------------------------------------------------------


async def test_sentetik_basarili_getir(hat_yap):
    kayit_ = fixture("sentetik_detay.json")
    hat = hat_yap(json_yanit(kayit_))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    istek = hat.istekler[0]
    assert (istek.method, str(istek.url)) == ("POST", f"{TABAN}{ARAMA_YOLU}")
    assert istek.headers["user-agent"] == UA
    assert istek.headers["content-type"] == "application/json; charset=utf-8"
    assert istek.content == json.dumps({"kararTipi": "BireyselBasvuru", "id": UUID_B1, "page": 1, "size": 1}, ensure_ascii=False).encode("utf-8")
    assert isinstance(belge, Belge)
    assert belge.mime == "text/html"
    assert belge.kunye is None  # künyeyi kapı önbellekten doldurur
    assert belge.metin == "SENTETİK ÜST KURUL KARARI\nSentetik karar metni & gerekçesi.\nBaşvurucu sentetik bir istemde bulunmuştur."
    assert belge.uyarilar == []
    ham = kayit_["data"][0]["icerik"].encode("utf-8")  # ham baytlar: entity'li özgün içerik (çözülmemiş)
    assert belge.ham_sha256 == hashlib.sha256(ham).hexdigest()
    assert base64.b64decode(belge.ham_b64) == ham
    assert b"&Uuml;" in base64.b64decode(belge.ham_b64)


async def test_norm_detayi_karar_tipi_norm(hat_yap):
    hat = hat_yap(detay(id=UUID_C1))
    belge = await aym.getir(hat.istemci, tip=NORM, uuid=UUID_C1)
    assert istek_govdesi(hat.istekler[0]) == {"kararTipi": "NormDenetimi", "id": UUID_C1, "page": 1, "size": 1}
    assert belge.kunye is None and belge.mime == "text/html"


async def test_ham_baytlar_icerigin_utf8_baytlaridir(hat_yap):
    icerik = "<p>ıİşŞğĞüÜöÖçÇ &Ouml;rnek</p>"
    hat = hat_yap(detay(icerik=icerik))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert belge.ham_sha256 == hashlib.sha256(icerik.encode("utf-8")).hexdigest()
    assert base64.b64decode(belge.ham_b64).decode("utf-8") == icerik
    assert belge.metin == "ıİşŞğĞüÜöÖçÇ Örnek"


async def test_buyuk_icerik_ayni_sonucu_verir(hat_yap):
    icerik = "<p>" + "&Uuml;" * 40_000 + "</p>"  # çevirme her boyutta sınırlı yürütücüde (olay döngüsünde değil) çalışır
    hat = hat_yap(detay(icerik=icerik))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert belge.metin == "Ü" * 40_000
    assert belge.ham_sha256 == hashlib.sha256(icerik.encode("utf-8")).hexdigest()


async def test_ham_b64_2_mibi_asarsa_none(hat_yap):
    metin = "a" * (HAM_B64_AZAMI_BAYT + 1)
    hat = hat_yap(detay(icerik=f"<p>{metin}</p>"))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert belge.ham_b64 is None and len(belge.ham_sha256) == 64
    assert belge.metin == metin


async def test_html_metne_asenkron_kullanilir_ve_hatasi_yutulmaz(hat_yap, monkeypatch):
    cagrilar = []

    async def sahte(html):
        cagrilar.append(html)
        return "çevrilmiş metin"

    monkeypatch.setattr(aym, "html_metne_asenkron", sahte)
    hat = hat_yap(detay(icerik="<p>A&Uuml;B</p>"))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert belge.metin == "çevrilmiş metin"
    assert cagrilar == ["<p>A&Uuml;B</p>"]  # özgün içerik olduğu gibi gider: html.unescape uygulanmaz

    async def patlar(html):
        raise AdaptorHatasi("ayristirma", "html_cok_buyuk")

    monkeypatch.setattr(aym, "html_metne_asenkron", patlar)
    hat = hat_yap(detay())
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


async def test_cok_derin_html_hata_degildir_metin_okunur(hat_yap):
    # Doğrusal ayrıştırıcı derinlikten etkilenmez (eski lexbor yolunda tahmini iş yükü sınırı bunu reddederdi).
    hat = hat_yap(detay(icerik="<div>" * 50_000 + "x"))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert belge.metin == "x"


async def test_asiri_buyuk_html_ayristirma_hatasidir(hat_yap, monkeypatch):
    from hukuk_tr import kodlama

    monkeypatch.setattr(kodlama, "HTML_AZAMI_KARAKTER", 1_000)
    hat = hat_yap(detay(icerik="<p>" + "a" * 2_000 + "</p>"))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "html_cok_buyuk")


@pytest.mark.parametrize("icerik", [..., None, "", "   ", "\n\t"])
async def test_icerik_yok_ya_da_bos_metin_yok(hat_yap, icerik):
    hat = hat_yap(detay(icerik=icerik))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "metin_yok")


@pytest.mark.parametrize("icerik", [5, ["<p>x</p>"], {"a": 1}, True])
async def test_icerik_metin_degilse_ayristirma(hat_yap, icerik):
    hat = hat_yap(detay(icerik=icerik))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "icerik_tipi")


async def test_vekil_karakterli_icerik_kodlanamaz(hat_yap):
    govde = fixture("sentetik_detay.json")
    govde["data"][0]["icerik"] = "<p>a\ud800b</p>"
    hat = hat_yap(httpx.Response(200, content=json.dumps(govde).encode("ascii"), headers={"content-type": "application/json"}))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "icerik_kodlama")


async def test_html_isaretlerinden_metin_cikmazsa_bos_metin(hat_yap):
    hat = hat_yap(detay(icerik="<script>x()</script><style>.a{}</style>"))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "bos_metin")


@pytest.mark.parametrize("govde", [None, [], "x", 5])
async def test_detay_govdesi_nesne_degilse_ayristirma(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "govde_nesne_degil")


@pytest.mark.parametrize("govde", [{}, {"data": None}, {"data": "x"}, {"items": [{"id": UUID_B1, "icerik": "<p>x</p>"}]}, {"data": {"id": UUID_B1, "icerik": "<p>x</p>"}}])
async def test_detay_liste_sarmalayicisi_yoksa_ayristirma_kaymasi(hat_yap, govde):
    hat = hat_yap(json_ham(govde))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma_kaymasi", "data_anahtari")


@pytest.mark.parametrize("data", [[], [None], ["metin"], [5], [[]]])
async def test_detay_listesi_bos_ya_da_oge_nesne_degilse_metin_yok(hat_yap, data):
    hat = hat_yap(json_yanit({"data": data, "total": len(data)}))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "metin_yok")


async def test_detay_listesi_tek_oge_degilse_baska_kararin_metni_dondurulmez(hat_yap):
    govde = fixture("sentetik_detay.json")
    baska = {**govde["data"][0], "id": UUID_B2, "icerik": "<p>BAŞKA KARARIN METNİ</p>"}
    for liste in ([baska, govde["data"][0]], [govde["data"][0], baska]):  # istenen kimlik listede olsa da liste tek öğe değil
        hat = hat_yap(json_yanit({"data": liste, "total": len(liste)}))
        with pytest.raises(AdaptorHatasi) as e:
            await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
        assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "metin_yok")


@pytest.mark.parametrize("kimlik", [UUID_B2, "", None, 5, UUID_B1 + "0", UUID_B1[:-1]])
async def test_donen_kimlik_istenenden_farkliysa_kimlik_uyusmazligi(hat_yap, kimlik):
    hat = hat_yap(detay(id=kimlik, icerik="<p>BAŞKA KARARIN METNİ</p>"))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "kimlik_uyusmazligi")
    assert "BAŞKA" not in f"{e.value.sebep} {e.value.ayrinti} {e.value!r}"


async def test_donen_oge_kimliksizse_dogrulanamaz_kimlik_uyusmazligi(hat_yap):
    hat = hat_yap(detay(id=...))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "kimlik_uyusmazligi")


async def test_donen_uuid_buyuk_kucuk_harf_farkiyla_eslesir(hat_yap):
    """UUID onaltılık rakamları harf duyarsızdır (RFC 9562): iki taraf da kanonik UUID ise harf büyüklüğü fark etmez."""
    for donen, istenen in ((UUID_B1.upper(), UUID_B1), (UUID_B1, UUID_B1.upper()), (UUID_B1.upper(), UUID_B1.upper())):
        hat = hat_yap(detay(id=donen))
        belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=istenen)
        assert belge.metin.startswith("SENTETİK")


@pytest.mark.parametrize(
    ("donen", "istenen"),
    [
        ("AbC123", "abc123"),  # UUID olmayan belirteç: harf farkı iki ayrı kayıt olabilir
        ("abc123", "ABC123"),
        ("Norm-7Aa", "norm-7aa"),
        (UUID_B1.upper() + "x", UUID_B1),  # UUID biçimi bozuk: yalnız tam eşitlik
        (UUID_B1.replace("-", ""), UUID_B1),
    ],
)
async def test_uuid_olmayan_kimlik_harf_duyarli_tam_esitlikle_karsilastirilir(hat_yap, donen, istenen):
    hat = hat_yap(detay(id=donen, icerik="<p>BAŞKA KARARIN METNİ</p>"))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=istenen)
    assert (e.value.sebep, e.value.ayrinti) == ("ayristirma", "kimlik_uyusmazligi")


@pytest.mark.parametrize("belirtec", ["AbC123", "norm-7aa", "NORM-7AA", "1"])
async def test_uuid_olmayan_kimlik_tam_esitse_eslesir(hat_yap, belirtec):
    hat = hat_yap(detay(id=belirtec))
    belge = await aym.getir(hat.istemci, tip=BIREYSEL, uuid=belirtec)
    assert belge.metin.startswith("SENTETİK")


def test_kimlik_ayni_mi_birim():
    assert aym.kimlik_ayni_mi("abc", "abc") and not aym.kimlik_ayni_mi("abc", "ABC")
    assert aym.kimlik_ayni_mi(UUID_B1, UUID_B1.upper()) and not aym.kimlik_ayni_mi(UUID_B1, UUID_B2)
    for donen in (None, 5, 5.0, True, ["abc"], {"id": "abc"}, b"abc"):
        assert not aym.kimlik_ayni_mi(donen, "abc")
    assert not aym.kimlik_ayni_mi("ａｂｃ", "abc")  # tam genişlikli harfler katlanmaz


async def test_kimlik_denetimi_metinden_once_yapilir(hat_yap, monkeypatch):
    async def sahte(html):
        raise AssertionError("başka kararın metni çevrilmemeli")

    monkeypatch.setattr(aym, "html_metne_asenkron", sahte)
    hat = hat_yap(detay(id=UUID_B2))
    with pytest.raises(AdaptorHatasi) as e:
        await aym.getir(hat.istemci, tip=BIREYSEL, uuid=UUID_B1)
    assert e.value.ayrinti == "kimlik_uyusmazligi"


# --- kanarya ve kayıt -----------------------------------------------------------------------------


async def test_kanarya_ara_cagirir(hat_yap):
    manifest = manifest_yukle(TEST_MANIFESTI)
    hat = hat_yap(json_yanit(fixture("sentetik_bireysel_arama.json")))
    sonuc = await aym.kanarya(hat.istemci, manifest.kanarya.govde)
    assert isinstance(sonuc, AramaSonucu) and sonuc.toplam == 389
    assert istek_govdesi(hat.istekler[0]) == {"kararTipi": "BireyselBasvuru", "query": "kira", "page": 1, "size": 3}  # R-M1: kanarya 3 kayıt örnekler (kayıtlı gerçek yanıt `size` 1 ile alındı)


async def test_kanarya_govdeyi_degistirmez(hat_yap):
    govde = {"tip": NORM, "sorgu": "kira", "boyut": 1, "esas_no": "2020/45"}
    kopya = json.loads(json.dumps(govde))
    hat = hat_yap(json_yanit(fixture("sentetik_arama_bos.json")))
    await aym.kanarya(hat.istemci, govde)
    assert govde == kopya
    assert istek_govdesi(hat.istekler[0])["esasNo"] == "2020/45"


def test_adaptor_kayit_defterine_kaydolur_ve_iki_islemi_tasir(monkeypatch):
    monkeypatch.setattr(kayit, "ADAPTORLER", {})
    importlib.reload(aym)  # kayıt import anında yapılır; yeniden yükleme aynı modül nesnesini kullanır
    assert kayit.ADAPTORLER == {"aym": aym}
    assert isinstance(aym, kayit.Adaptor)
    assert aym.kimlik == "aym"
    assert aym.islemler == {"ara": aym.ara, "getir": aym.getir}


def test_modul_ikinci_kez_yuklenince_cakisma_olmaz():
    importlib.reload(aym)
    importlib.reload(aym)
    assert kayit.ADAPTORLER["aym"] is aym


def test_modul_tek_basina_ice_aktarilir_dongu_yok():
    kod = "import importlib; importlib.import_module('hukuk_tr.adaptorler.aym'); from hukuk_tr import kayit; print(sorted(kayit.ADAPTORLER))"
    sonuc = subprocess.run([sys.executable, "-c", kod], capture_output=True, text=True, timeout=60, cwd=KOK / "adapters-tr", check=False)
    assert sonuc.returncode == 0, sonuc.stderr
    assert sonuc.stdout.strip() == "['aym']"


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_adaptor_manifestle_uyumludur(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kimlik == aym.kimlik
    assert set(aym.islemler) == set(manifest.islemler)
    assert manifest.kanarya.islem in aym.islemler
    assert {aym.ARAMA_URL.split("/")[2]} <= set(manifest.izinli_hostlar)
    assert {aym.aym_link(BIREYSEL, UUID_B1).split("/")[2]} <= set(manifest.izinli_hostlar)
    assert manifest.kova == "aym"


# --- işçi gövde şeması (contract/schemas/isci.schema.json: islemler.aym.*) ------------------------------


def dogrula(islem: str, govde):
    return list(govde_dogrulayici(islem, "aym").iter_errors(govde))


def test_islem_govde_semalari_gecerli_json_schemadir():
    assert set(isci_sema()["islemler"]["aym"]) == set(aym.islemler)  # her işlemin şeması var
    for islem in aym.islemler:
        Draft202012Validator.check_schema(isci_sema()["islemler"]["aym"][islem])


@pytest.mark.parametrize("islem", ["ara", "getir"])
def test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir(islem):
    imza = inspect.signature(getattr(aym, islem)).parameters
    parametreler_ = {ad for ad in imza if ad != "istemci"}
    sema = isci_sema()["islemler"]["aym"][islem]
    assert set(sema["properties"]) == parametreler_
    assert set(sema.get("required", [])) == {ad for ad in parametreler_ if imza[ad].default is inspect.Parameter.empty}
    assert sema["additionalProperties"] is False


def test_sema_kalip_sinir_ve_varsayilanlar_adaptorle_ayni():
    sema = isci_sema()["islemler"]["aym"]
    assert sema["getir"]["properties"]["uuid"]["pattern"] == "^" + aym.KIMLIK_KALIBI.pattern + "$"
    for islem in ("ara", "getir"):
        assert set(sema[islem]["properties"]["tip"]["enum"]) == set(aym.TIPLER) == set(typing.get_args(typing.get_type_hints(getattr(aym, islem))["tip"]))
    ara = sema["ara"]["properties"]
    for alan in ("basvuru_no", "esas_no", "karar_no"):
        assert ara[alan]["pattern"] == "^" + aym.NUMARA_GIRDI_KALIBI.pattern + "$"
    imza = inspect.signature(aym.ara).parameters
    assert (imza["sayfa"].default, imza["boyut"].default) == (aym.ILK_SAYFA, 20)
    assert ara["sayfa"]["minimum"] == aym.ILK_SAYFA == 1 and ara["boyut"]["minimum"] == 1  # sayfa 1 tabanlı


TAM_ARA_GOVDESI = {"tip": NORM, "sorgu": "anayasa", "esas_no": "2020/45", "karar_no": "2021-87", "sayfa": 2, "boyut": 25}


@pytest.mark.parametrize(
    "govde",
    [
        {"tip": BIREYSEL},
        {"tip": NORM},
        {"tip": BIREYSEL, "sorgu": "kira"},
        TAM_ARA_GOVDESI,
        {"tip": BIREYSEL, "basvuru_no": "2019/12345"},
        {"tip": BIREYSEL, "basvuru_no": "2019-12345", "sayfa": 1, "boyut": 1},
        {"tip": NORM, "esas_no": "2020-45"},
        {"tip": BIREYSEL, "boyut": 250},  # 100'ü aşan boyut reddedilmez: adaptör kırpar ve uyarır
        {"tip": BIREYSEL, "sorgu": "k" * 300},  # üst sınırı adaptör denetler (gecersiz_sorgu)
    ],
)
def test_ara_govde_semasi_gecerli_govdeleri_kabul_eder(govde):
    assert not dogrula("ara", govde)


@pytest.mark.parametrize(
    "govde",
    [
        {},  # tip zorunlu
        {"sorgu": "kira"},
        {"tip": None},
        {"tip": "normdenetimi"},
        {"tip": "Norm"},
        {"tip": "bireysel"},
        {"tip": 1},
        {"tip": BIREYSEL, "sorgu": ""},
        {"tip": BIREYSEL, "sorgu": "   "},
        {"tip": BIREYSEL, "sorgu": 5},
        {"tip": BIREYSEL, "sorgu": None},
        {"tip": BIREYSEL, "basvuru_no": "2019"},
        {"tip": BIREYSEL, "basvuru_no": "19/12345"},
        {"tip": BIREYSEL, "basvuru_no": " 2019/1"},
        {"tip": BIREYSEL, "basvuru_no": 20191},
        {"tip": BIREYSEL, "basvuru_no": None},
        {"tip": NORM, "esas_no": "x"},
        {"tip": NORM, "karar_no": "2021//1"},
        {"tip": NORM, "basvuru_no": "2019/12345"},  # tip–numara uyumsuzluğu
        {"tip": BIREYSEL, "esas_no": "2020/45"},
        {"tip": BIREYSEL, "karar_no": "2021/87"},
        {"tip": BIREYSEL, "esas_no": "2020/45", "karar_no": "2021/87"},
        *[{"tip": BIREYSEL, alan: deger} for alan in ("sayfa", "boyut") for deger in ("1", 0, -1, True, 1.5, None)],
        {"tip": BIREYSEL, "kararTipi": BIREYSEL},  # kaynak alan adları değil
        {"tip": BIREYSEL, "query": "kira"},
        {"tip": BIREYSEL, "page": 1},
        {"tip": BIREYSEL, "size": 1},
        {"tip": BIREYSEL, "bilinmeyen": 1},
    ],
)
def test_ara_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("ara", govde)


@pytest.mark.parametrize("kimlik", ["a", "A-b-9", UUID_B1, "85575db4-4f07-4dd1-b067-d9d8600bbba7", "1" * 64])
@pytest.mark.parametrize("tip", [BIREYSEL, NORM])
def test_getir_govde_semasi_gecerli_govdeleri_kabul_eder(tip, kimlik):
    assert not dogrula("getir", {"tip": tip, "uuid": kimlik})


@pytest.mark.parametrize(
    "govde",
    [
        {},
        {"uuid": UUID_B1},  # tip zorunlu
        {"tip": BIREYSEL},
        {"tip": "bireysel", "uuid": UUID_B1},
        {"tip": None, "uuid": UUID_B1},
        {"tip": BIREYSEL, "uuid": ""},
        {"tip": BIREYSEL, "uuid": "a b"},
        {"tip": BIREYSEL, "uuid": "a/b"},
        {"tip": BIREYSEL, "uuid": "../x"},
        {"tip": BIREYSEL, "uuid": "a?b=1"},
        {"tip": BIREYSEL, "uuid": "a_b"},
        {"tip": BIREYSEL, "uuid": "x" * 65},
        {"tip": BIREYSEL, "uuid": "ğ"},
        {"tip": BIREYSEL, "uuid": 123},
        {"tip": BIREYSEL, "uuid": None},
        {"tip": BIREYSEL, "uuid": UUID_B1, "ek": 1},
        {"tip": BIREYSEL, "id": UUID_B1},
        {"tip": BIREYSEL, "uuid": UUID_B1, "sayfa": 1},
    ],
)
def test_getir_govde_semasi_bozuk_govdeleri_reddeder(govde):
    assert dogrula("getir", govde)


@pytest.mark.parametrize("manifest_yolu", [GERCEK_MANIFEST, TEST_MANIFESTI], ids=["sources", "test_kopyasi"])
def test_manifestteki_kanarya_govdesi_ara_govde_semasina_uyar(manifest_yolu):
    manifest = manifest_yukle(manifest_yolu)
    assert manifest.kanarya.islem == "ara"
    hatalar = dogrula("ara", manifest.kanarya.govde)
    assert not hatalar, [h.message for h in hatalar]


# --- uyarı kaydı ----------------------------------------------------------------------------------


async def test_adaptorun_urettigi_butun_uyarilar_kayitli(hat_yap):
    govde = fixture("sentetik_bireysel_arama.json")
    ek = govde["data"][0]
    govde["data"] += [
        {**ek, "id": "00000000-0000-4000-8000-0000000000d1", "basvuruNo": None},  # eksik_esas_no
        {**ek, "id": "00000000-0000-4000-8000-0000000000d2", "basvuruNo": "bozuk"},  # esas_no_bicimi
        {**ek, "id": "00000000-0000-4000-8000-0000000000d3", "kararTarihi": "yarın"},  # ayristirma_kaymasi_olasi
    ]
    hat = hat_yap(json_yanit(govde))
    sonuc = await aym.ara(hat.istemci, tip=BIREYSEL, boyut=250)  # boyut_kirpildi
    assert set(sonuc.uyarilar) == {"boyut_kirpildi", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"}
    assert len(sonuc.uyarilar) == len(set(sonuc.uyarilar))  # her uyarı bir kez
    for uyari in sonuc.uyarilar:
        assert uyari in BILINEN_UYARILAR or uyari.startswith(zr.BILINEN_UYARI_ONEKLERI), uyari


def test_adaptorun_kullandigi_uyarilar_uc_tarafta_kayitli():
    """Yeni uyarı eklenmedi: kullanılan her uyarı Python, TS ve şema örneklerinde zaten kayıtlıdır."""
    sema = json.loads((KOK / "contract" / "schemas" / "zarf.schema.json").read_text(encoding="utf-8"))
    tipler = (KOK / "gateway" / "src" / "tipler.ts").read_text(encoding="utf-8")
    for uyari in ("boyut_kirpildi", "eksik_esas_no", "esas_no_bicimi", "ayristirma_kaymasi_olasi"):
        assert uyari in BILINEN_UYARILAR
        assert uyari in sema["$defs"]["Uyarilar"]["examples"][0]
        assert f'"{uyari}"' in tipler
