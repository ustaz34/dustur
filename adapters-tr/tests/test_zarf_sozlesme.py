"""Sözleşme testleri (Task 1).

`contract/fixtures/` altındaki el yazması fixture'lar hem JSON Schema'ya (jsonschema)
hem de pydantic modellerine karşı doğrulanır. Aynı fixture'ları gateway tarafında zod
doğrular (`gateway/test/zarf-sozlesme.test.ts`); iki testin adları aynıdır.
"""

import copy
import json
import types
from datetime import datetime, timedelta, timezone
from functools import cache
from pathlib import Path
from typing import Literal, Union, get_args, get_origin

import pytest
from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match
from pydantic import ValidationError
from referencing import Registry
from referencing.jsonschema import DRAFT202012

from hukuk_tr import zarf as zr
from hukuk_tr.zarf import (
    AdaptorHatasi,
    AramaSonucu,
    Belge,
    BelgeGorunumu,
    DayanakDurumu,
    DayanakMaddesi,
    DegisiklikNotu,
    DogrulamaSonucu,
    DoktrinKunyesi,
    HesapAdimi,
    HesapKarsilastirmasi,
    HesapSonucu,
    IsciCevabi,
    KararDagilimi,
    KarsiTezKarari,
    KarsiTezSonucu,
    KaynakDurumu,
    Kunye,
    KurumBelgesi,
    MaddeDugumu,
    MevzuatKunye,
    ResmiVeri,
    RGKalemi,
    SaglikSonucu,
    KaynakNobeti,
    KaynakNobetiDegiseni,
    SaklamaKaydi,
    SaklamaSuresi,
    TopluAday,
    TopluDokum,
    TopluIs,
    UyumDayanagi,
    UyumKuralGrubu,
    UyumKuralOzeti,
    UyumSaklama,
    UyumSonucu,
    UyumVeriYeri,
    UyumVeriYeriKurali,
    UyumYukumlulugu,
    Zarf,
)

KOK = Path(__file__).resolve().parents[2]
SEMALAR = KOK / "contract" / "schemas"
FIXTURELAR = KOK / "contract" / "fixtures"

BEKLENEN_GECERLI_ZARF = {
    "gecerli_sonuc_var",
    "gecerli_kaynak_erisilemedi",
    "gecerli_kaynak_kapali",
    "gecerli_kaynak_aktif_degil",
    "gecerli_sonuc_yok",
    "gecerli_takip",
    "gecerli_proje_takip",
    "gecerli_tarihce",
    "gecerli_karisik_tipler",
    "gecerli_belgeli",
    "gecerli_uyum",
    "gecerli_uyum_saklama",
    "gecerli_karsi_tez",
    "gecerli_hesap",
    "gecerli_ceza_tutari",
    "gecerli_kurum_belgesi",
    "gecerli_resmi_veri",
    "gecerli_rg_bolumu",
    "gecerli_toplu",
    "gecerli_toplu_erisilemedi",
    "gecerli_toplu_kayit_gelmedi",
    "gecerli_toplu_kurum_belgesi",
    "gecerli_yakin_maddeler",
}
BEKLENEN_GECERSIZ_ZARF = {
    "gecersiz_erisilemedi_icerikli",
    "gecersiz_hata_icerikte",
    "gecersiz_sonuc_yok_sebepli",
    "gecersiz_resmi_linksiz_karar",
    "gecersiz_hesap_nedensiz",
    "gecersiz_kurum_belgesi_linksiz",
    "gecersiz_toplu_dokumsuz",
    "gecersiz_yakin_madde_adressiz",
    "gecersiz_yakin_madde_bos_madde",
    "gecersiz_yakin_madde_bos_soz",
    "gecersiz_yakin_madde_kanun_bicimi",
    "gecersiz_yakin_maddeler_erisilemedi",
}
BEKLENEN_ISCI = {"arama", "belge", "hata"}


# --- yardımcılar -------------------------------------------------------------------


def _json(yol: Path):
    return json.loads(yol.read_text(encoding="utf-8"))


def _fixture(klasor: str, ad: str):
    return _json(FIXTURELAR / klasor / f"{ad}.json")


def _fixture_yollari(klasor: str, desen: str) -> list[Path]:
    return sorted((FIXTURELAR / klasor).glob(desen))


@cache
def _kayit() -> Registry:
    """`contract/schemas/` altındaki bütün şemalar `$id` ile kaydedilir (çapraz dosya `$ref`)."""
    kaynaklar = []
    for yol in sorted(SEMALAR.glob("*.schema.json")):
        sema = _json(yol)
        kaynaklar.append((sema["$id"], DRAFT202012.create_resource(sema)))
    return Registry().with_resources(kaynaklar)


@cache
def _dogrulayici(ad: str) -> Draft202012Validator:
    return Draft202012Validator(
        _json(SEMALAR / f"{ad}.schema.json"),
        registry=_kayit(),
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )


def _sema_kabul(ad: str, veri) -> bool:
    return _dogrulayici(ad).is_valid(veri)


@cache
def _tanim_dogrulayici(tanim: str) -> Draft202012Validator:
    """`zarf.schema.json` içindeki tek bir `$defs` tanımına karşı doğrulayıcı."""
    kok = _json(SEMALAR / "zarf.schema.json")
    return Draft202012Validator(
        {"$ref": f"{kok['$id']}#/$defs/{tanim}"},
        registry=_kayit(),
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )


def _model_kabul(model, veri) -> bool:
    try:
        model.model_validate(veri)
    except ValidationError:
        return False
    return True


def _zarf_kabul(veri) -> tuple[bool, bool]:
    return _sema_kabul("zarf", veri), _model_kabul(Zarf, veri)


def _isci_kabul(veri) -> tuple[bool, bool]:
    return _sema_kabul("isci", veri), _model_kabul(IsciCevabi, veri)


def _zarf_gecerli_olmali(veri, bilgi: str = "") -> None:
    sema_ok, model_ok = _zarf_kabul(veri)
    if not sema_ok:
        hata = best_match(_dogrulayici("zarf").iter_errors(veri))
        pytest.fail(f"JSON Schema reddetti {bilgi}: {hata.message if hata else '?'}")
    assert model_ok, f"pydantic reddetti {bilgi}"


def _zarf_gecersiz_olmali(veri, bilgi: str = "") -> None:
    sema_ok, model_ok = _zarf_kabul(veri)
    assert not sema_ok, f"JSON Schema kabul etti {bilgi}"
    assert not model_ok, f"pydantic kabul etti {bilgi}"


# --- fixture kümesi ve şema geçerliliği --------------------------------------------


def test_fixture_kumesi_tamam():
    assert {y.stem for y in _fixture_yollari("zarf", "gecerli_*.json")} == BEKLENEN_GECERLI_ZARF
    assert {y.stem for y in _fixture_yollari("zarf", "gecersiz_*.json")} == BEKLENEN_GECERSIZ_ZARF
    assert {y.stem for y in _fixture_yollari("isci", "*.json")} == BEKLENEN_ISCI


@pytest.mark.parametrize("ad", ["zarf", "isci"])
def test_semalar_gecerli_json_schema(ad):
    Draft202012Validator.check_schema(_json(SEMALAR / f"{ad}.schema.json"))


# --- brief'in yedi testi -----------------------------------------------------------


GECERLI_FIXTURELAR = [("zarf", ad) for ad in sorted(BEKLENEN_GECERLI_ZARF)] + [
    ("isci", ad) for ad in sorted(BEKLENEN_ISCI)
]


@pytest.mark.parametrize(("klasor", "ad"), GECERLI_FIXTURELAR, ids=[f"{k}/{a}" for k, a in GECERLI_FIXTURELAR])
def test_gecerli_fixturelar_dogrulanir(klasor, ad):
    veri = _fixture(klasor, ad)
    if klasor == "zarf":
        _zarf_gecerli_olmali(veri, ad)
        model, sema = Zarf, "zarf"
    else:
        sema_ok, model_ok = _isci_kabul(veri)
        assert sema_ok and model_ok, f"isci/{ad}: şema={sema_ok} model={model_ok}"
        model, sema = IsciCevabi, "isci"
    # Python'un ürettiği JSON da şemaya uymalıdır (TR işçisi bu çıktıyı yazar).
    yeniden = model.model_validate(veri).model_dump(mode="json")
    assert _sema_kabul(sema, yeniden), f"{klasor}/{ad}: model_dump çıktısı şemaya uymuyor"


@pytest.mark.parametrize("ad", sorted(BEKLENEN_GECERSIZ_ZARF))
def test_gecersiz_fixturelar_reddedilir(ad):
    _zarf_gecersiz_olmali(_fixture("zarf", ad), ad)


def test_kaynak_erisilemedi_sebepsiz_reddedilir():
    temel = _fixture("zarf", "gecerli_kaynak_erisilemedi")
    _zarf_gecerli_olmali(temel)

    sebepsiz = copy.deepcopy(temel)
    del sebepsiz["sebep"]
    _zarf_gecersiz_olmali(sebepsiz, "sebep yok")

    for bos in (None, ""):
        veri = copy.deepcopy(temel)
        veri["sebep"] = bos
        _zarf_gecersiz_olmali(veri, f"sebep={bos!r}")

    # ⇔ : sebep kaynak_erisilemedi dışındaki hiçbir durumda bulunamaz.
    for durum in ("sonuc_var", "sonuc_yok"):
        veri = _fixture("zarf", f"gecerli_{durum}")
        veri["sebep"] = "zaman_asimi"
        _zarf_gecersiz_olmali(veri, f"{durum} + sebep")


def test_kaynak_erisilemedi_icerikli_reddedilir():
    """Hata metni asla içerik olmaz: kaynak_erisilemedi ⇒ sonuclar ve belgeler boş."""
    temel = _fixture("zarf", "gecerli_kaynak_erisilemedi")
    assert temel["sonuclar"] == [] and temel["belgeler"] == []
    _zarf_gecerli_olmali(temel)

    belgeli = copy.deepcopy(temel)
    belgeli["belgeler"] = _fixture("zarf", "gecerli_belgeli")["belgeler"]
    _zarf_gecersiz_olmali(belgeli, "kaynak_erisilemedi + belgeler dolu")

    sonuclu = copy.deepcopy(temel)
    sonuclu["sonuclar"] = _fixture("zarf", "gecerli_sonuc_var")["sonuclar"]
    _zarf_gecersiz_olmali(sonuclu, "kaynak_erisilemedi + sonuclar dolu")

    # Kısmi başarı üst düzeyde sonuc_var'dır; erişilemeyen kaynak kaynaklar_durumu'nda görünür.
    kismi = _fixture("zarf", "gecerli_karisik_tipler")
    assert kismi["durum"] == "sonuc_var"
    assert any(k["durum"] == "erisilemedi" for k in kismi["kaynaklar_durumu"])
    _zarf_gecerli_olmali(kismi)


def test_sonuc_var_bos_sonuclar_reddedilir():
    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"] = []
    _zarf_gecersiz_olmali(veri, "sonuc_var, sonuclar ve belgeler boş")

    # belgeler doluysa sonuclar boş olabilir (getir araçları)...
    belgeli = _fixture("zarf", "gecerli_belgeli")
    assert belgeli["sonuclar"] == [] and belgeli["belgeler"]
    _zarf_gecerli_olmali(belgeli)
    # ...ikisi de boşalırsa reddedilir.
    belgeli["belgeler"] = []
    _zarf_gecersiz_olmali(belgeli, "belgeli, belgeler boşaltıldı")

    # sonuc_yok ⇒ ikisi de boş.
    yok = _fixture("zarf", "gecerli_sonuc_yok")
    yok["sonuclar"] = _fixture("zarf", "gecerli_sonuc_var")["sonuclar"]
    _zarf_gecersiz_olmali(yok, "sonuc_yok + sonuclar dolu")
    yok = _fixture("zarf", "gecerli_sonuc_yok")
    yok["belgeler"] = _fixture("zarf", "gecerli_belgeli")["belgeler"]
    _zarf_gecersiz_olmali(yok, "sonuc_yok + belgeler dolu")


def test_kapsam_notu_bilinmeyen_deger_reddedilir():
    for deger in ("kamuya_acik_kaynak_yok", "secki", "kaynak_kapali", None):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["kapsam_notu"] = deger
        _zarf_gecerli_olmali(veri, f"kapsam_notu={deger!r}")

    for deger in ("baska", "", "SECKI", 1):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["kapsam_notu"] = deger
        _zarf_gecersiz_olmali(veri, f"kapsam_notu={deger!r}")


def test_dogrulama_sonucu_resmi_linksiz_gecerli():
    dogrulama = {
        "tip": "dogrulama",
        "atif": {"mahkeme": "Yargıtay", "esas_no": "2026/6327"},
        "var": "bilinmiyor",
        "kunye_eslesir": "bilinmiyor",
        "alinti_eslesir": "bilinmiyor",
        "yururlukte": "bilinmiyor",
    }
    assert "resmi_link" not in dogrulama
    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"] = [dogrulama]
    _zarf_gecerli_olmali(veri, "doğrulama, resmi_link yok")
    assert isinstance(Zarf.model_validate(veri).sonuclar[0], DogrulamaSonucu)

    # resmi_link ve hata_kodu isteğe bağlıdır (yok ya da null).
    dogrulama["resmi_link"] = None
    dogrulama["hata_kodu"] = None
    _zarf_gecerli_olmali(veri, "doğrulama, resmi_link null")

    # Ama enum'lar sıkıdır.
    for alan, deger in (("var", "belki"), ("yururlukte", "iptal"), ("hata_kodu", "bilinmeyen")):
        kotu = copy.deepcopy(dogrulama)
        kotu[alan] = deger
        veri["sonuclar"] = [kotu]
        _zarf_gecersiz_olmali(veri, f"{alan}={deger!r}")


def test_isci_hata_cevabi_dogrulanir():
    veri = _fixture("isci", "hata")
    sema_ok, model_ok = _isci_kabul(veri)
    assert sema_ok and model_ok
    cevap = IsciCevabi.model_validate(veri)
    assert cevap.sonuc is None
    assert cevap.hata is not None
    assert (cevap.hata.sebep, cevap.hata.ayrinti, cevap.hata.retry_after_sn) == (
        "hiz_siniri",
        "Retry-After: 120",
        120,
    )

    # ayrinti ve retry_after_sn isteğe bağlıdır; http_<kod> geçerli sebeptir.
    sade = {"hata": {"sebep": "http_503"}}
    assert _isci_kabul(sade) == (True, True)
    assert IsciCevabi.model_validate(sade).model_dump(mode="json") == {
        "hata": {"sebep": "http_503", "ayrinti": None, "retry_after_sn": None}
    }

    kotuler = {
        "sebepsiz": {"hata": {"ayrinti": "x"}},
        "bilinmeyen sebep": {"hata": {"sebep": "bilinmiyor"}},
        "negatif retry": {"hata": {"sebep": "hiz_siniri", "retry_after_sn": -1}},
        "metin retry": {"hata": {"sebep": "hiz_siniri", "retry_after_sn": "120"}},
        "hem sonuc hem hata": {"sonuc": {}, "hata": {"sebep": "tls"}},
        "ikisi de yok": {},
        "sonuc null": {"sonuc": None},
        "hata null": {"hata": None},
        "fazladan alan": {"hata": {"sebep": "tls"}, "ek": 1},
    }
    for ad, kotu in kotuler.items():
        assert _isci_kabul(kotu) == (False, False), ad


# --- ek davranış testleri ----------------------------------------------------------


def test_isci_islemler_govde_semalari_gecerli_ve_sikidir():
    """`islemler.<kaynak>.<islem>` kaydı: her gövde şeması geçerli bir JSON Schema'dır, nesne ister ve bilinmeyen alanı reddeder."""
    islemler = _json(SEMALAR / "isci.schema.json")["islemler"]
    assert islemler, "adaptör görevleri gövde şemalarını eklemiş olmalı"
    for kaynak, kaynak_islemleri in islemler.items():
        for islem, sema in kaynak_islemleri.items():
            Draft202012Validator.check_schema(sema)
            assert sema["type"] == "object", f"{kaynak}.{islem}"
            assert sema["additionalProperties"] is False, f"{kaynak}.{islem}"
            assert set(sema.get("required", [])) <= set(sema["properties"]), f"{kaynak}.{islem}"


def test_isci_sonuc_govdesi_dogru_modele_cozulur():
    arama = IsciCevabi.model_validate(_fixture("isci", "arama"))
    assert isinstance(arama.sonuc, AramaSonucu)
    assert isinstance(arama.sonuc.ogeler[0], Kunye)

    belge = IsciCevabi.model_validate(_fixture("isci", "belge"))
    assert isinstance(belge.sonuc, Belge)
    assert belge.sonuc.kunye is None

    # `object` kolu: arama/belge olmayan işlemlerin gövdesi (ör. kanarya, sağlık).
    serbest = {"sonuc": {"herhangi": ["bir", "gövde"]}}
    assert _isci_kabul(serbest) == (True, True)
    assert IsciCevabi.model_validate(serbest).sonuc == {"herhangi": ["bir", "gövde"]}


def test_sonuc_tipleri_tip_alanina_gore_ayrilir():
    sonuclar = Zarf.model_validate(_fixture("zarf", "gecerli_karisik_tipler")).sonuclar
    assert [type(s) for s in sonuclar] == [
        Kunye,
        Kunye,
        MevzuatKunye,
        RGKalemi,
        RGKalemi,
        MaddeDugumu,
        DogrulamaSonucu,
        DogrulamaSonucu,
        SaglikSonucu,
        Kunye,
        SaglikSonucu,  # kaynak: "arsiv" (Görev 13): arşiv bölümünü taşıyan sağlık ögesi
    ]
    # özyinelemeli madde ağacı
    agac = sonuclar[5]
    assert isinstance(agac, MaddeDugumu) and isinstance(agac.cocuklar[0], MaddeDugumu)
    assert agac.cocuklar[0].madde_no == "5"
    # `atif` serbest kayıttır: metinden ayıklanan atıf çıkarıldığı sözü de taşır (`kunye_dogrula`).
    dogrulama = sonuclar[7]
    assert isinstance(dogrulama, DogrulamaSonucu) and dogrulama.atif["metindeki"] == "KVKK m. 5"
    # AYM bireysel başvuru künyesinde karar_no null olabilir.
    aym = sonuclar[9]
    assert isinstance(aym, Kunye) and aym.tur == "AYM_BIREYSEL" and aym.karar_no is None
    # `es_kimlikler` varsayılanı boş listedir; ayrılmış alanlar null'dır.
    veri = _fixture("zarf", "gecerli_sonuc_var")
    del veri["sonuclar"][0]["es_kimlikler"]
    kunye = Zarf.model_validate(veri).sonuclar[0]
    assert isinstance(kunye, Kunye)
    assert kunye.es_kimlikler == []
    assert (kunye.validity_signal, kunye.bayatlik, kunye.consensus_signal) == (None, None, None)


@pytest.mark.parametrize("tip", ["karar", "mevzuat", "rg"])
def test_resmi_link_karar_mevzuat_rg_icin_zorunlu(tip):
    sonuclar = _fixture("zarf", "gecerli_karisik_tipler")["sonuclar"]
    ornek = next(s for s in sonuclar if s["tip"] == tip)
    assert ornek["resmi_link"]
    for ad, deger in (("yok", None), ("null", None), ("bos", ""), ("bosluk", "   "), ("sekme_satir", "\t\n ")):
        kotu = copy.deepcopy(ornek)
        if ad == "yok":
            del kotu["resmi_link"]
        else:
            kotu["resmi_link"] = deger
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["sonuclar"] = [kotu]
        _zarf_gecersiz_olmali(veri, f"{tip}: resmi_link {ad}")


@pytest.mark.parametrize(
    ("sebep", "gecerli"),
    [
        ("insan_dogrulamasi", True),
        ("izin_bekliyor", True),
        ("http_404", True),
        ("http_429", True),
        ("http_42", False),
        ("http_4290", False),
        ("http_", False),
        ("http_abc", False),
        ("zaman asimi", False),
        ("bilinmeyen_sebep", False),
    ],
)
def test_sebep_degerleri(sebep, gecerli):
    veri = _fixture("zarf", "gecerli_kaynak_erisilemedi")
    veri["sebep"] = sebep
    veri["kaynaklar_durumu"][0]["sebep"] = sebep
    sema_ok, model_ok = _zarf_kabul(veri)
    assert (sema_ok, model_ok) == (gecerli, gecerli)


def test_ayrilmis_alanlar_asama1de_yalniz_null():
    veri = _fixture("zarf", "gecerli_sonuc_var")
    for alan in ("validity_signal", "bayatlik", "consensus_signal"):
        # Zarf düzeyi
        temiz = copy.deepcopy(veri)
        temiz[alan] = None
        _zarf_gecerli_olmali(temiz, f"zarf.{alan}=null")
        dolu = copy.deepcopy(veri)
        dolu[alan] = "valid" if alan != "bayatlik" else {"gun": 3}
        _zarf_gecersiz_olmali(dolu, f"zarf.{alan} dolu")
        # Sonuç düzeyi
        dolu = copy.deepcopy(veri)
        dolu["sonuclar"][0][alan] = "valid" if alan != "bayatlik" else {"gun": 3}
        _zarf_gecersiz_olmali(dolu, f"kunye.{alan} dolu")


def test_bilinmeyen_alan_reddedilir():
    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["fazladan"] = 1
    _zarf_gecersiz_olmali(veri, "zarfta fazladan alan")

    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"][0]["fazladan"] = 1
    _zarf_gecersiz_olmali(veri, "künyede fazladan alan")

    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"][0]["tip"] = "bilinmeyen_tip"
    _zarf_gecersiz_olmali(veri, "bilinmeyen tip")


def test_takvim_disi_tarih_ve_zaman_reddedilir():
    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"][0]["karar_tarihi"] = "2026-02-30"
    _zarf_gecersiz_olmali(veri, "karar_tarihi 30 Şubat")

    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"][0]["karar_tarihi"] = "12.11.2026"
    _zarf_gecersiz_olmali(veri, "karar_tarihi GG.AA.YYYY")

    for zaman in (
        "2026-12-19T10:00:00Z",
        "2026-12-19T10:00:00+00:00",
        "2026-12-19T10:00:00",
        "2026-12-19",
        "2026-12-19T10:00:00+03:00 ",
    ):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["olcum_zamani"] = zaman
        _zarf_gecersiz_olmali(veri, f"olcum_zamani={zaman}")

    # Şema yalnız biçimi sınar; takvimde olmayan günü modeller de yakalar.
    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["olcum_zamani"] = "2026-02-30T10:00:00+03:00"
    assert not _model_kabul(Zarf, veri)


def test_zaman_kesirli_saniye_1_6_hane():
    # 1–6 haneli kesir kabul edilir (Python isoformat() mikrosaniye yazar); saat dilimi yalnız +03:00.
    for kesir in ("", ".1", ".12", ".123", ".1234", ".12345", ".123456"):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["olcum_zamani"] = f"2026-12-19T10:00:00{kesir}+03:00"
        _zarf_gecerli_olmali(veri, f"kesir={kesir!r}")
    for kesir in (".", ".1234567"):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["olcum_zamani"] = f"2026-12-19T10:00:00{kesir}+03:00"
        _zarf_gecersiz_olmali(veri, f"kesir={kesir!r}")

    # Gerçek isoformat() çıktısı (mikrosaniyeli) geçer.
    istanbul = timezone(timedelta(hours=3))
    for mikrosaniye in (0, 1, 123456):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["olcum_zamani"] = datetime(2026, 12, 19, 10, 0, 0, mikrosaniye, tzinfo=istanbul).isoformat()
        assert veri["olcum_zamani"].endswith("+03:00")
        _zarf_gecerli_olmali(veri, veri["olcum_zamani"])


def test_kunye_karar_no_bos_olabilir_esas_no_olamaz():
    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"][0]["karar_no"] = None
    _zarf_gecerli_olmali(veri, "karar_no null")
    kunye = Zarf.model_validate(veri).sonuclar[0]
    assert isinstance(kunye, Kunye) and kunye.karar_no is None

    del veri["sonuclar"][0]["karar_no"]
    _zarf_gecerli_olmali(veri, "karar_no yok")

    veri = _fixture("zarf", "gecerli_sonuc_var")
    veri["sonuclar"][0]["karar_no"] = 5
    _zarf_gecersiz_olmali(veri, "karar_no tamsayı")

    for kotu in (None, "yok"):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        if kotu == "yok":
            del veri["sonuclar"][0]["esas_no"]
        else:
            veri["sonuclar"][0]["esas_no"] = None
        _zarf_gecersiz_olmali(veri, f"esas_no {kotu}")


def test_tipler_siki_donusum_yok():
    """`"1"` tamsayı, `"true"` bool, `true` tamsayı sayılmaz; üç uygulama da aynı kararı verir."""
    karisik = _fixture("zarf", "gecerli_karisik_tipler")
    vaka_sayisi = 0
    for yol, deger in (
        (("toplam",), "9"),
        (("toplam",), 9.5),
        (("toplam",), -1),
        (("kaynaklar_durumu", 0, "toplam"), "2"),
        (("sonuclar", 3, "mukerrer"), True),
        (("sonuclar", 3, "sira"), "1"),
        (("sonuclar", 6, "var"), "true"),
        (("sonuclar", 6, "var"), 1),
        (("sonuclar", 8, "canli_toplam"), "1234"),
        (("sonuclar", 0, "es_kimlikler"), "tek-dizge"),
    ):
        veri = copy.deepcopy(karisik)
        hedef = veri
        for anahtar in yol[:-1]:
            hedef = hedef[anahtar]
        hedef[yol[-1]] = deger
        _zarf_gecersiz_olmali(veri, f"{'.'.join(map(str, yol))}={deger!r}")
        vaka_sayisi += 1
    assert vaka_sayisi == 10
    _zarf_gecerli_olmali(karisik)


def test_belge_ham_b64_tavani():
    # IsciCevabi.sonuc'un `object` kolu bozuk bir Belge'yi de taşıyabileceğinden Belge doğrudan sınanır.
    belge = _fixture("isci", "belge")["sonuc"]

    def kabul(veri) -> tuple[bool, bool]:
        return _tanim_dogrulayici("Belge").is_valid(veri), _model_kabul(Belge, veri)

    assert kabul(belge) == (True, True)
    belge["ham_b64"] = "A" * zr.HAM_B64_AZAMI_KARAKTER
    assert kabul(belge) == (True, True)
    belge["ham_b64"] = "A" * (zr.HAM_B64_AZAMI_KARAKTER + 1)
    assert kabul(belge) == (False, False)
    belge["ham_b64"] = None
    assert kabul(belge) == (True, True)
    for kotu_sha in ("XYZ", "B" * 64, "a" * 63):
        kotu = {**belge, "ham_sha256": kotu_sha}
        assert kabul(kotu) == (False, False), kotu_sha


def test_adaptor_hatasi_alanlari():
    hata = AdaptorHatasi("hiz_siniri", "Retry-After: 120", 120)
    assert isinstance(hata, Exception)
    assert (hata.sebep, hata.ayrinti, hata.retry_after_sn) == ("hiz_siniri", "Retry-After: 120", 120)
    assert "hiz_siniri" in str(hata)

    yalin = AdaptorHatasi("pdf_donusturulemedi")
    assert (yalin.sebep, yalin.ayrinti, yalin.retry_after_sn) == ("pdf_donusturulemedi", None, None)

    with pytest.raises(AdaptorHatasi) as bilgi:
        raise AdaptorHatasi("ayristirma", "gerekce_yok")
    assert bilgi.value.ayrinti == "gerekce_yok"

    # http_<kod> geçerli; her SEBEPLER üyesi geçerli.
    assert AdaptorHatasi("http_503").sebep == "http_503"
    for sebep in zr.SEBEPLER:
        assert AdaptorHatasi(sebep).sebep == sebep


@pytest.mark.parametrize("sebep", ["bilinmeyen", "", "http_42", "http_4290", "Hiz_Siniri", "zaman asimi"])
def test_adaptor_hatasi_bilinmeyen_sebep_reddeder(sebep):
    with pytest.raises(ValueError, match="bilinmeyen sebep"):
        AdaptorHatasi(sebep)


# --- enum'lar: şema ⇄ sabitler ⇄ modeller -----------------------------------------


def _sema_yolu(yol: tuple):
    dugum = _json(SEMALAR / "zarf.schema.json")
    for anahtar in yol:
        dugum = dugum[anahtar]
    return dugum


def _durum_zarfi(deger):
    veri = _fixture("zarf", "gecerli_sonuc_var")
    if deger in zr.DURUMLAR:
        veri = _fixture("zarf", f"gecerli_{deger}")  # durum adı = taban fixture soneki
    veri["durum"] = deger
    return veri


def _sebep_zarfi(deger):
    veri = _fixture("zarf", "gecerli_kaynak_erisilemedi")
    veri["sebep"] = deger
    veri["kaynaklar_durumu"][0]["sebep"] = deger
    return veri


def _ic_alan(fixture_adi: str, *yol):
    """`fixture_adi` fixture'ında `yol` konumundaki alana değer yazan hazırlayıcı."""

    def hazirla(deger):
        veri = _fixture("zarf", fixture_adi)
        hedef = veri
        for anahtar in yol[:-1]:
            hedef = hedef[anahtar]
        hedef[yol[-1]] = deger
        return veri

    return hazirla


def _saklama_durumu(deger):
    """`tek_sure` ve `aralik` sayı ister; öbür durumlarda `en_az` ve `en_cok` None'dır."""
    veri = _ic_alan("gecerli_uyum_saklama", "sonuclar", 0, "saklama", "kayitlar", 1, "durum")(deger)
    if deger in ("tek_sure", "aralik"):
        veri["sonuclar"][0]["saklama"]["kayitlar"][1]["en_az"] = {"deger": 1, "birim": "yil"}
    return veri


def _hesap_durumu(deger):
    """`hesaplanamadi` tarih yerine neden ister."""
    veri = _ic_alan("gecerli_hesap", "sonuclar", 0, "durum")(deger)
    if deger == "hesaplanamadi":
        veri["sonuclar"][0].update(en_erken=None, en_gec=None, neden="kural_bayat", ne_yapmali="Örnek.")
    return veri


def _hesap_nedeni(deger):
    """None yalnız tarihli sonuçta geçerlidir."""
    return _ic_alan("gecersiz_hesap_nedensiz", "sonuclar", 0, "neden")("madde_degismis" if deger is None else deger)


def _toplu_satiri(**ek):
    """Yarım satır dökümde de sayılır."""
    veri = _fixture("zarf", "gecerli_toplu")
    veri["sonuclar"][0].update(ek)
    if ek["kosu"] == "yarim":
        veri["dokum"].update(tam=5, yarim=2)
    return veri


def _toplu_kosusu(deger):
    """Yarım iş neden ister, tam iş taşımaz."""
    return _toplu_satiri(kosu=deger, neden="sure" if deger == "yarim" else None)


def _toplu_nedeni(deger):
    return _toplu_satiri(neden=deger, kosu="tam" if deger is None else "yarim")


def _ust_alan(alan: str):
    return _ic_alan("gecerli_sonuc_var", alan)


# (ad, şema yolu, kod sabiti, (model, alan) ya da None, hazırlayıcı)
ENUM_VAKALARI = [
    ("durum", ("properties", "durum", "enum"), zr.DURUMLAR, (Zarf, "durum"), _durum_zarfi),
    ("sebep", ("$defs", "Sebep", "anyOf", 0, "enum"), zr.SEBEPLER, None, _sebep_zarfi),
    ("kapsam_notu", ("$defs", "KapsamNotu", "enum"), zr.KAPSAM_NOTLARI, (Zarf, "kapsam_notu"), _ust_alan("kapsam_notu")),
    (
        "agent_action_hint",
        ("properties", "agent_action_hint", "enum"),
        zr.AGENT_ACTION_HINTLERI,
        (Zarf, "agent_action_hint"),
        _ust_alan("agent_action_hint"),
    ),
    (
        "ilk_derece_kaynagi",
        ("$defs", "Kunye", "properties", "ilk_derece_kaynagi", "enum"),
        zr.ILK_DERECE_KAYNAKLARI,
        (Kunye, "ilk_derece_kaynagi"),
        _ic_alan("gecerli_sonuc_var", "sonuclar", 0, "ilk_derece_kaynagi"),
    ),
    (
        "yururlukte",
        ("$defs", "DogrulamaSonucu", "properties", "yururlukte", "enum"),
        zr.YURURLUKTE_DEGERLERI,
        (DogrulamaSonucu, "yururlukte"),
        _ic_alan("gecerli_karisik_tipler", "sonuclar", 6, "yururlukte"),
    ),
    (
        "hata_kodu",
        ("$defs", "DogrulamaSonucu", "properties", "hata_kodu", "enum"),
        zr.HATA_KODLARI,
        (DogrulamaSonucu, "hata_kodu"),
        _ic_alan("gecerli_karisik_tipler", "sonuclar", 7, "hata_kodu"),
    ),
    (
        "saglik",
        ("$defs", "SaglikSonucu", "properties", "saglik", "enum"),
        zr.SAGLIK_DEGERLERI,
        (SaglikSonucu, "saglik"),
        _ic_alan("gecerli_karisik_tipler", "sonuclar", 8, "saglik"),
    ),
    (
        "uyum_veri_yeri",
        ("$defs", "UyumVeriYeri", "properties", "deger", "enum"),
        zr.VERI_YERLERI,
        (UyumVeriYeri, "deger"),
        _ic_alan("gecerli_uyum", "sonuclar", 0, "veri_yeri", "deger"),
    ),
    (
        "uyum_durum",
        ("$defs", "UyumYukumlulugu", "properties", "durum", "enum"),
        zr.DONEN_DURUMLAR,
        (UyumYukumlulugu, "durum"),
        _ic_alan("gecerli_uyum", "sonuclar", 0, "yukumlulukler", 0, "durum"),
    ),
    (
        "uyum_celiski_taramasi",
        ("$defs", "UyumYukumlulugu", "properties", "celiski_taramasi", "enum"),
        zr.CELISKI_TARAMALARI,
        (UyumYukumlulugu, "celiski_taramasi"),
        _ic_alan("gecerli_uyum", "sonuclar", 0, "yukumlulukler", 0, "celiski_taramasi"),
    ),
    (
        "uyum_alan",
        ("$defs", "UyumYukumlulugu", "properties", "alan", "enum"),
        zr.KURAL_ALANLARI,
        (UyumYukumlulugu, "alan"),
        _ic_alan("gecerli_uyum", "sonuclar", 0, "yukumlulukler", 0, "alan"),
    ),
    (
        "uyum_tetik_durumu",
        ("$defs", "UyumVeriYeriKurali", "properties", "tetik_durumu", "enum"),
        zr.UYUM_TETIK_DURUMLARI,
        (UyumVeriYeriKurali, "tetik_durumu"),
        _ic_alan("gecerli_uyum", "sonuclar", 0, "veri_yeri", "gerekce_kurallari", 0, "tetik_durumu"),
    ),
    (
        "saklama_durumu",
        ("$defs", "SaklamaKaydi", "properties", "durum", "enum"),
        zr.SAKLAMA_DURUMLARI,
        (SaklamaKaydi, "durum"),
        _saklama_durumu,
    ),
    (
        "saklama_rolu",
        ("$defs", "SaklamaSuresi", "properties", "rol", "enum"),
        zr.SAKLAMA_ROLLERI,
        (SaklamaSuresi, "rol"),
        _ic_alan("gecerli_uyum_saklama", "sonuclar", 0, "saklama", "kayitlar", 0, "sureler", 0, "rol"),
    ),
    (
        "saklama_birimi",
        ("$defs", "SaklamaSuresi", "properties", "birim", "enum"),
        zr.SAKLAMA_BIRIMLERI,
        (SaklamaSuresi, "birim"),
        _ic_alan("gecerli_uyum_saklama", "sonuclar", 0, "saklama", "kayitlar", 0, "sureler", 0, "birim"),
    ),
    (
        "nobet_durumu",
        ("$defs", "KaynakNobeti", "properties", "durum", "enum"),
        zr.NOBET_DURUMLARI,
        (KaynakNobeti, "durum"),
        _ic_alan("gecerli_uyum_saklama", "sonuclar", 0, "kaynak_nobeti", "durum"),
    ),
    (
        "nobet_nedeni",
        ("$defs", "KaynakNobeti", "properties", "degisen", "items", "properties", "neden", "enum"),
        zr.NOBET_NEDENLERI,
        (KaynakNobetiDegiseni, "neden"),
        _ic_alan("gecerli_uyum_saklama", "sonuclar", 0, "kaynak_nobeti", "degisen", 0, "neden"),
    ),
    (
        "bicim",
        ("$defs", "RGKalemi", "properties", "bicim", "enum"),
        zr.RG_BICIMLERI,
        (RGKalemi, "bicim"),
        _ic_alan("gecerli_karisik_tipler", "sonuclar", 3, "bicim"),
    ),
    (
        "metin_durumu",
        ("$defs", "KurumBelgesi", "properties", "metin_durumu", "enum"),
        zr.METIN_DURUMLARI,
        (KurumBelgesi, "metin_durumu"),
        _ic_alan("gecerli_kurum_belgesi", "sonuclar", 0, "metin_durumu"),
    ),
    (
        "rol",
        ("$defs", "BelgeGorunumu", "properties", "rol", "enum"),
        zr.BELGE_ROLLERI,
        (BelgeGorunumu, "rol"),
        _ic_alan("gecerli_belgeli", "belgeler", 0, "rol"),
    ),
    (
        "kaynak_durumu",
        ("$defs", "KaynakDurumu", "properties", "durum", "enum"),
        zr.KAYNAK_DURUMLARI,
        (KaynakDurumu, "durum"),
        _ic_alan("gecerli_sonuc_var", "kaynaklar_durumu", 0, "durum"),
    ),
]
_KARSI_TEZ_MADDESI = ("sonuclar", 0, "sonuc_gruplari", "veri", "gruplar", 0, "kararlar", 0, "dayanak_durumu", "maddeler", 0)


def _dayanak_durumu_hazirla(deger):
    """Notu da nedeni de olan madde: dört durum da geçerli."""
    veri = _ic_alan("gecerli_karsi_tez", *_KARSI_TEZ_MADDESI, "durum")(deger)
    madde = veri
    for anahtar in _KARSI_TEZ_MADDESI:
        madde = madde[anahtar]
    madde["neden"] = "neden yazılı"
    return veri


ENUM_VAKALARI += [
    (
        "sonuc_turu",
        ("$defs", "SonucTuru", "enum"),
        zr.SONUC_TURLERI,
        (KarsiTezKarari, "tur"),
        _ic_alan("gecerli_karsi_tez", "sonuclar", 0, "sonuc_gruplari", "veri", "gruplar", 0, "kararlar", 0, "tur"),
    ),
    (
        "konu_yeri",
        ("$defs", "KonuYeri", "enum"),
        zr.KONU_YERLERI,
        (KarsiTezKarari, "konu_yeri"),
        _ic_alan("gecerli_karsi_tez", "sonuclar", 0, "sonuc_gruplari", "veri", "gruplar", 0, "kararlar", 0, "konu_yeri"),
    ),
    (
        "bolum_durumu",
        ("$defs", "BolumDurumu", "enum"),
        zr.BOLUM_DURUMLARI,
        (zr.Bolum, "durum"),
        _ic_alan("gecerli_karsi_tez", "sonuclar", 0, "sonuc_gruplari", "durum"),  # nedeni ve verisi dolu bölüm: beş durum da geçerli
    ),
    (
        "dayanak_durumu",
        ("$defs", "DayanakMaddesi", "properties", "durum", "enum"),
        zr.DAYANAK_DURUMLARI,
        (DayanakMaddesi, "durum"),
        _dayanak_durumu_hazirla,
    ),
    (
        "degisiklik_turu",
        ("$defs", "DegisiklikNotu", "properties", "tur", "enum"),
        zr.DEGISIKLIK_TURLERI,
        (DegisiklikNotu, "tur"),
        _ic_alan("gecerli_karsi_tez", *_KARSI_TEZ_MADDESI, "degisiklikler", 0, "tur"),
    ),
    (
        "degisiklik_kapsami",
        ("$defs", "DegisiklikNotu", "properties", "kapsam", "enum"),
        zr.DEGISIKLIK_KAPSAMLARI,
        (DegisiklikNotu, "kapsam"),
        _ic_alan("gecerli_karsi_tez", *_KARSI_TEZ_MADDESI, "degisiklikler", 0, "kapsam"),
    ),
    (
        "degisiklik_kaynagi",
        ("$defs", "DegisiklikNotu", "properties", "kaynak", "enum"),
        zr.DEGISIKLIK_KAYNAKLARI,
        (DegisiklikNotu, "kaynak"),
        _ic_alan("gecerli_karsi_tez", *_KARSI_TEZ_MADDESI, "degisiklikler", 0, "kaynak"),
    ),
    (
        "doktrin_kaynagi",
        ("$defs", "DoktrinKunyesi", "properties", "kaynak", "enum"),
        zr.DOKTRIN_KAYNAKLARI,
        (DoktrinKunyesi, "kaynak"),
        _ic_alan("gecerli_karsi_tez", "sonuclar", 0, "doktrin", "veri", "makaleler", 0, "kaynak"),
    ),
    (
        "hesap_suresi",
        ("$defs", "HesapSonucu", "properties", "sure", "enum"),
        zr.SURE_SECENEKLERI,
        (HesapSonucu, "sure"),
        _ic_alan("gecerli_hesap", "sonuclar", 0, "sure"),
    ),
    ("hesap_durumu", ("$defs", "HesapSonucu", "properties", "durum", "enum"), zr.HESAP_DURUMLARI, (HesapSonucu, "durum"), _hesap_durumu),
    ("hesap_nedeni", ("$defs", "HesapSonucu", "properties", "neden", "enum"), zr.HESAP_NEDENLERI, (HesapSonucu, "neden"), _hesap_nedeni),
    (
        "hesap_okumasi",
        ("$defs", "HesapSonucu", "properties", "adimlar", "items", "properties", "okuma", "enum"),
        zr.HESAP_OKUMALARI,
        (HesapAdimi, "okuma"),
        _ic_alan("gecerli_hesap", "sonuclar", 0, "adimlar", 0, "okuma"),
    ),
    (
        "hesap_karsilastirma_durumu",
        ("$defs", "HesapSonucu", "properties", "metin_karsilastirma", "properties", "durum", "enum"),
        zr.HESAP_KARSILASTIRMA_DURUMLARI,
        (HesapKarsilastirmasi, "durum"),
        _ic_alan("gecerli_hesap", "sonuclar", 0, "metin_karsilastirma", "durum"),
    ),
    ("toplu_araci", ("$defs", "TopluIs", "properties", "arac", "enum"), zr.TOPLU_ARACLARI, (TopluIs, "arac"), _ic_alan("gecerli_toplu", "sonuclar", 0, "arac")),
    ("toplu_kosusu", ("$defs", "TopluIs", "properties", "kosu", "enum"), zr.TOPLU_KOSULARI, (TopluIs, "kosu"), _toplu_kosusu),
    ("toplu_nedeni", ("$defs", "TopluIs", "properties", "neden", "enum"), zr.TOPLU_NEDENLERI, (TopluIs, "neden"), _toplu_nedeni),
    ("toplu_durumu", ("$defs", "TopluIs", "properties", "durum", "enum"), zr.DURUMLAR, (TopluIs, "durum"), _ic_alan("gecerli_toplu", "sonuclar", 0, "durum")),
    (
        "toplu_aday_aramasi",
        ("$defs", "TopluAday", "properties", "arama", "enum"),
        zr.TOPLU_ADAY_ARAMALARI,
        (TopluAday, "arama"),
        _ic_alan("gecerli_toplu", "sonuclar", 1, "adaylar", "arama"),
    ),
]
ENUM_KIMLIKLERI = [v[0] for v in ENUM_VAKALARI]


def _literal_degerleri(model, alan: str) -> tuple:
    """Modelin `alan` alanındaki `Literal` üyeleri (Optional/Annotated açılır)."""
    degerler: list = []

    def ac(tip):
        if get_origin(tip) is Literal:
            degerler.extend(get_args(tip))
        elif get_origin(tip) in (Union, types.UnionType):
            for parca in get_args(tip):
                ac(parca)

    ac(model.model_fields[alan].annotation)
    return tuple(degerler)


@pytest.mark.parametrize("vaka", ENUM_VAKALARI, ids=ENUM_KIMLIKLERI)
def test_enum_uyeleri_kabul_edilir(vaka):
    """Şemanın bildirdiği HER üye hem şemadan hem pydantic'ten geçer."""
    ad, sema_yolu, _sabit, _model, hazirla = vaka
    uyeler = _sema_yolu(sema_yolu)
    assert len(uyeler) >= 2, ad
    for uye in uyeler:
        _zarf_gecerli_olmali(hazirla(uye), f"{ad}={uye!r}")


@pytest.mark.parametrize("vaka", ENUM_VAKALARI, ids=ENUM_KIMLIKLERI)
def test_enum_bilinmeyen_deger_reddedilir(vaka):
    ad, _sema_yolu_, _sabit, _model, hazirla = vaka
    for kotu in ("bilinmeyen_deger", "", 7):
        _zarf_gecersiz_olmali(hazirla(kotu), f"{ad}={kotu!r}")


@pytest.mark.parametrize("vaka", ENUM_VAKALARI, ids=ENUM_KIMLIKLERI)
def test_enum_sema_sabit_ve_model_esit(vaka):
    """Şema üyeleri = kod sabiti = modelin Literal üyeleri (el ile kopyalanan liste kayması burada yakalanır)."""
    ad, sema_yolu, sabit, model_alan, _hazirla = vaka
    sema_uyeleri = tuple(u for u in _sema_yolu(sema_yolu) if u is not None)
    assert sema_uyeleri == sabit, f"{ad}: şema ≠ sabit"
    if model_alan is not None:
        model, alan = model_alan
        assert _literal_degerleri(model, alan) == sabit, f"{ad}: model Literal ≠ sabit"


def test_agent_action_hint_bilinmeyen_deger_reddedilir():
    for kotu in ("auto-proceed", "AUTO_PROCEED", "proceed", None, True):
        veri = _fixture("zarf", "gecerli_sonuc_var")
        veri["agent_action_hint"] = kotu
        _zarf_gecersiz_olmali(veri, f"agent_action_hint={kotu!r}")


def test_enumlar_semayla_senkron():
    """Enum dışındaki sabitler: örnekler, tavan ve regex'ler şemadakiyle birebir aynı."""
    tanimlar = _sema_yolu(("$defs",))
    assert None in tanimlar["KapsamNotu"]["enum"]
    assert None in tanimlar["Kunye"]["properties"]["ilk_derece_kaynagi"]["enum"]
    assert None in tanimlar["DogrulamaSonucu"]["properties"]["hata_kodu"]["enum"]
    assert tuple(tanimlar["Uyarilar"]["examples"][0]) == zr.BILINEN_UYARILAR
    assert tuple(tanimlar["Uyarilar"]["x-bilinen-onekler"]) == zr.BILINEN_UYARI_ONEKLERI
    assert tanimlar["Belge"]["properties"]["ham_b64"]["anyOf"][0]["maxLength"] == zr.HAM_B64_AZAMI_KARAKTER
    assert tanimlar["Sebep"]["anyOf"][1]["pattern"] == zr.HTTP_SEBEBI_KALIBI
    assert tanimlar["Tarih"]["pattern"] == zr.TARIH_KALIBI
    assert tanimlar["Zaman03"]["pattern"] == zr.ZAMAN_KALIBI
    assert tanimlar["ResmiLink"]["pattern"] == zr.RESMI_LINK_KALIBI


# --- uyum: istisnalar ve dayanak bağlantısı (kural şeması sürüm artışı) ----------------------------------------------


def _uyum_yukumluluk() -> dict:
    return _fixture("zarf", "gecerli_uyum")["sonuclar"][0]["yukumlulukler"][0]


def _uyum_kaydi_ayni_mi(veri: dict, beklenen: bool, bilgi: str) -> None:
    """Tek bir yükümlülük kaydı iki tarafta aynı sonucu verir (JSON Schema `UyumYukumlulugu` ↔ pydantic)."""
    sema_ok = _tanim_dogrulayici("UyumYukumlulugu").is_valid(veri)
    model_ok = _model_kabul(UyumYukumlulugu, veri)
    assert (sema_ok, model_ok) == (beklenen, beklenen), f"{bilgi}: şema={sema_ok} pydantic={model_ok} beklenen={beklenen}"


def test_uyum_istisnalar_atlanabilir_ve_bos_sayilir():
    kayit = _uyum_yukumluluk()
    assert kayit["istisnalar"], "fikstürün ilk yükümlülüğü dolu istisna taşımalı (sözleşme örneği)"
    _uyum_kaydi_ayni_mi(kayit, True, "dolu istisnalar")
    atlanmis = {k: v for k, v in kayit.items() if k != "istisnalar"}
    _uyum_kaydi_ayni_mi(atlanmis, True, "istisnalar atlandı")
    assert UyumYukumlulugu.model_validate(atlanmis).istisnalar == []
    _uyum_kaydi_ayni_mi({**kayit, "istisnalar": []}, True, "istisnalar boş")


@pytest.mark.parametrize(
    "ad, degistir",
    [
        ("istisna_null", lambda k: k.update(istisnalar=None)),
        ("istisna_nesne", lambda k: k.update(istisnalar={})),
        ("istisna_metin", lambda k: k.update(istisnalar="x")),
        ("istisna_null_oge", lambda k: k.update(istisnalar=[None])),
        ("ozet_yok", lambda k: k["istisnalar"][0].pop("ozet")),
        ("dayanak_yok", lambda k: k["istisnalar"][0].pop("dayanak")),
        ("ozet_bos", lambda k: k["istisnalar"][0].update(ozet="")),
        ("ozet_yalniz_bosluk", lambda k: k["istisnalar"][0].update(ozet=" \u200b\n")),
        ("fazla_alan", lambda k: k["istisnalar"][0].update(ek=1)),
        ("dayanakta_resmi_link_yok", lambda k: k["istisnalar"][0]["dayanak"].pop("resmi_link")),
        ("dayanakta_fazla_alan_tertip", lambda k: k["istisnalar"][0]["dayanak"].update(tertip="5")),
        ("dayanak_alinti_301", lambda k: k["istisnalar"][0]["dayanak"].update(alinti="a" * 301)),
    ],
)
def test_uyum_istisnalar_gecersiz_bicimler_iki_tarafta_reddedilir(ad, degistir):
    kayit = copy.deepcopy(_uyum_yukumluluk())
    degistir(kayit)
    _uyum_kaydi_ayni_mi(kayit, False, ad)


def test_uyum_dayanak_yanitta_tertip_tasimaz_yalniz_resmi_link():
    """Katalogdaki `tertip` ve `resmi_link` kural alanlarıdır; yanıt dayanağında yalnız çözülmüş `resmi_link` (dize ya da null) vardır."""
    tanim = _sema_yolu(("$defs", "UyumDayanagi", "properties"))
    assert "tertip" not in tanim and "resmi_link" in tanim
    assert set(UyumDayanagi.model_fields) == set(tanim)


@pytest.mark.parametrize(
    "tarih, beklenen",
    [
        ("2026-12-21", True),
        ("2024-02-29", True),  # artık yıl
        (None, True),
        ("2026-02-30", False),  # takvimde yok
        ("2025-02-29", False),  # artık yıl değil
        ("2026-04-31", False),
        ("2026-13-01", False),
        ("2026-00-10", False),
        ("0999-01-01", False),
    ],
)
def test_uyum_dayanak_dogrulama_tarihi_takvim_gunu_iki_tarafta_ayni(tarih, beklenen):
    """R4 M-5: `dogrulama_tarihi` takvimde var olan bir gün olmalıdır (JSON Schema `format: date` ↔ pydantic ↔ zod `Tarih`; TS testi aynı adı taşır)."""
    kayit = copy.deepcopy(_uyum_yukumluluk()["dayanaklar"][0])
    kayit["dogrulama_tarihi"] = tarih
    sema_ok = _tanim_dogrulayici("UyumDayanagi").is_valid(kayit)
    model_ok = _model_kabul(UyumDayanagi, kayit)
    assert (sema_ok, model_ok) == (beklenen, beklenen), f"{tarih}: şema={sema_ok} pydantic={model_ok} beklenen={beklenen}"


# --- uyum: kural özeti (yanıt boyut hedefi) ve `gerekce_ozeti` -----------------------------------------------------------


def _uyum_sonucu() -> dict:
    return _fixture("zarf", "gecerli_uyum")["sonuclar"][0]


def _ozet_ayni_mi(veri: dict, beklenen: bool, bilgi: str) -> None:
    """Tek bir özet kaydı iki tarafta aynı sonucu verir (JSON Schema `UyumKuralOzeti` ↔ pydantic)."""
    sema_ok = _tanim_dogrulayici("UyumKuralOzeti").is_valid(veri)
    model_ok = _model_kabul(UyumKuralOzeti, veri)
    assert (sema_ok, model_ok) == (beklenen, beklenen), f"{bilgi}: şema={sema_ok} pydantic={model_ok} beklenen={beklenen}"


def test_uyum_ozet_alanlari_sema_ve_model_ayni():
    """Özet kimlik, başlık, alan, durum, bayat, lisans_gerektirir, celiski_taramasi, dayanak_tr_uri (kaynağa giden adresler), netlestiren_alanlar ve (R2 I-1) celiski_notu_var / istisna_sayisi / parametre_sayisi taşır; metin ve alıntı taşımaz."""
    tanim = _sema_yolu(("$defs", "UyumKuralOzeti"))
    beklenen = {
        "kimlik", "baslik", "alan", "durum", "bayat", "lisans_gerektirir", "celiski_taramasi", "dayanak_tr_uri", "netlestiren_alanlar",
        "celiski_notu_var", "istisna_sayisi", "parametre_sayisi", "surum",
    }
    assert set(tanim["properties"]) == beklenen | {"madde"} == set(UyumKuralOzeti.model_fields)  # madde sonradan eklendi: eski yanıtta yoktur
    assert set(tanim["required"]) == beklenen
    assert tanim["additionalProperties"] is False


def test_uyum_ozet_fikstur_kayitlari_gecerli():
    s = _uyum_sonucu()
    for ad, kayitlar in (
        ("yukumlulukler_ozeti", s["yukumlulukler_ozeti"]),
        ("kosullu_ozeti", s["kosullu_ozeti"]),
        ("veri_yeri.gerekce_ozeti", s["veri_yeri"]["gerekce_ozeti"]),
    ):
        assert kayitlar, f"fikstür {ad} örneği taşımalı"
        for kayit in kayitlar:
            _ozet_ayni_mi(kayit, True, ad)


@pytest.mark.parametrize(
    "ad, degistir",
    [
        ("surum_yok", lambda k: k.pop("surum")),
        ("surum_sifir", lambda k: k.update(surum=0)),
        ("surum_kesirli", lambda k: k.update(surum=1.5)),
        ("surum_metin", lambda k: k.update(surum="1")),
        ("dayanak_tr_uri_yok", lambda k: k.pop("dayanak_tr_uri")),
        ("dayanak_tr_uri_bos", lambda k: k.update(dayanak_tr_uri=[])),
        ("dayanak_tr_uri_null", lambda k: k.update(dayanak_tr_uri=None)),
        ("dayanak_tr_uri_metin", lambda k: k.update(dayanak_tr_uri="tr://kanun/6698/m9")),
        ("dayanak_tr_uri_oge_sayi", lambda k: k.update(dayanak_tr_uri=[7])),
        ("dayanak_tr_uri_oge_bos", lambda k: k.update(dayanak_tr_uri=[""])),
        ("dayanak_tr_uri_oge_bosluklu", lambda k: k.update(dayanak_tr_uri=["tr://kanun/6698 m9"])),
        ("dayanak_tr_uri_tr_degil", lambda k: k.update(dayanak_tr_uri=["https://example.com/x"])),
        ("durum_yok", lambda k: k.pop("durum")),
        ("durum_taslak", lambda k: k.update(durum="taslak")),
        ("bayat_yok", lambda k: k.pop("bayat")),
        ("bayat_metin", lambda k: k.update(bayat="false")),
        ("lisans_gerektirir_yok", lambda k: k.pop("lisans_gerektirir")),
        ("celiski_notu_var_yok", lambda k: k.pop("celiski_notu_var")),
        ("celiski_notu_var_metin", lambda k: k.update(celiski_notu_var="true")),
        ("istisna_sayisi_yok", lambda k: k.pop("istisna_sayisi")),
        ("istisna_sayisi_negatif", lambda k: k.update(istisna_sayisi=-1)),
        ("istisna_sayisi_kesirli", lambda k: k.update(istisna_sayisi=1.5)),
        ("parametre_sayisi_yok", lambda k: k.pop("parametre_sayisi")),
        ("parametre_sayisi_metin", lambda k: k.update(parametre_sayisi="2")),
        ("alan_bilinmeyen", lambda k: k.update(alan="bilinmeyen")),
        ("yukumluluk_metni_tasimaz", lambda k: k.update(yukumluluk="metin")),
        ("alinti_tasimaz", lambda k: k.update(dayanaklar=[])),
    ],
)
def test_uyum_ozet_gecersiz_bicimler_iki_tarafta_reddedilir(ad, degistir):
    kayit = copy.deepcopy(_uyum_sonucu()["yukumlulukler_ozeti"][0])
    degistir(kayit)
    _ozet_ayni_mi(kayit, False, ad)


def test_uyum_gerekce_ozeti_atlanabilir_ve_bos_sayilir():
    veri_yeri = _uyum_sonucu()["veri_yeri"]
    assert veri_yeri["gerekce_ozeti"], "fikstür gerekce_ozeti örneği taşımalı"
    tanim = _sema_yolu(("$defs", "UyumVeriYeri", "properties", "gerekce_ozeti"))
    assert tanim["default"] == []
    atlanmis = {k: v for k, v in veri_yeri.items() if k != "gerekce_ozeti"}
    assert _tanim_dogrulayici("UyumVeriYeri").is_valid(atlanmis) and _model_kabul(UyumVeriYeri, atlanmis)
    assert UyumVeriYeri.model_validate(atlanmis).gerekce_ozeti == []
    for kotu in (None, {}, "x", [None], [{"kimlik": "kvkk.x"}]):
        kayit = {**veri_yeri, "gerekce_ozeti": kotu}
        sema_ok = _tanim_dogrulayici("UyumVeriYeri").is_valid(kayit)
        model_ok = _model_kabul(UyumVeriYeri, kayit)
        assert (sema_ok, model_ok) == (False, False), f"gerekce_ozeti={kotu!r}: şema={sema_ok} pydantic={model_ok}"


# --- uyum: saklama ve kaynak nöbeti (ikinci tur) -------------------------------------------------------------------------


@pytest.mark.parametrize("model", [SaklamaSuresi, SaklamaKaydi, UyumSaklama, KaynakNobeti], ids=lambda m: m.__name__)
def test_saklama_ve_nobet_alanlari_sema_ve_model_ayni(model):
    """Bütün alanlar zorunludur; null olabilen alan atlanamaz."""
    tanim = _sema_yolu(("$defs", model.__name__))
    assert list(tanim["properties"]) == list(model.model_fields) == tanim["required"]
    assert all(bilgi.is_required() for bilgi in model.model_fields.values())
    assert tanim["additionalProperties"] is False


SAKLAMA_BOZMALARI = {
    "birden_cok_baslangicta_en_az": lambda s: s["saklama"]["kayitlar"][0].update(durum="birden_cok_baslangic"),
    "sure_yok_iken_en_cok": lambda s: s["saklama"]["kayitlar"][1].update(en_cok={"deger": 2, "birim": "yil"}),
    "tek_sure_sayisiz": lambda s: s["saklama"]["kayitlar"][0].update(en_az=None),
    "aralik_sayisiz": lambda s: s["saklama"]["kayitlar"][1].update(durum="aralik"),
    "en_az_yok": lambda s: s["saklama"]["kayitlar"][0].pop("en_az"),
    "en_az_birimsiz": lambda s: s["saklama"]["kayitlar"][0]["en_az"].pop("birim"),
    "sure_sifir": lambda s: s["saklama"]["kayitlar"][0]["sureler"][0].update(deger=0),
    "sure_metin": lambda s: s["saklama"]["kayitlar"][0]["sureler"][0].update(deger="10"),
    "sure_dayanaksiz": lambda s: s["saklama"]["kayitlar"][0]["sureler"][0].update(dayanak_tr_uri=[]),
    "sure_baslangici_yazilmamis": lambda s: s["saklama"]["kayitlar"][0]["sureler"][0].pop("baslangic"),
    "adres_tr_degil": lambda s: s["saklama"]["kayitlar"][1].update(adresler=["https://ornek.invalid/"]),
    "netlestiren_bilinmeyen_alan": lambda s: s["saklama"]["kayitlar"][1].update(netlestiren_alanlar=["tacir"]),
    "donmeyen_kuralsiz_yazilmis": lambda s: s["saklama"]["donmeyen"][0].pop("kurallar"),
    "kuralsiz_adresi_yazilmamis": lambda s: s["saklama"]["kuralsiz"][0].pop("adres"),
    "saklama_uyarisiz": lambda s: s["saklama"].pop("uyari"),
    "saklama_fazladan_alan": lambda s: s["saklama"].update(ek=1),
    "nobet_takvim_disi": lambda s: s["kaynak_nobeti"].update(son_denetim="2027-02-30"),
    "nobet_denetimi_yazilmamis": lambda s: s["kaynak_nobeti"].pop("son_denetim"),
    "guncel_nobet_tarihsiz": lambda s: s["kaynak_nobeti"].update(durum="guncel", son_denetim=None),
    "nobet_nedensiz": lambda s: s["kaynak_nobeti"]["degisen"][0].pop("neden"),
}


@pytest.mark.parametrize("ad", SAKLAMA_BOZMALARI)
def test_saklama_ve_nobet_gecersiz_bicimler_iki_tarafta_reddedilir(ad):
    """TS testi aynı adları taşır (`zarf-sozlesme.test.ts`)."""
    veri = _fixture("zarf", "gecerli_uyum_saklama")
    _zarf_gecerli_olmali(veri, "taban")
    SAKLAMA_BOZMALARI[ad](veri["sonuclar"][0])
    _zarf_gecersiz_olmali(veri, ad)


def test_saklama_ve_nobet_atlanabilir_ve_null_olabilir():
    for atla in (True, False):
        veri = _fixture("zarf", "gecerli_uyum_saklama")
        for alan in ("saklama", "kaynak_nobeti"):
            if atla:
                del veri["sonuclar"][0][alan]
            else:
                veri["sonuclar"][0][alan] = None
        _zarf_gecerli_olmali(veri, f"atla={atla}")


def _grup_ayni_mi(veri: dict, beklenen: bool, bilgi: str) -> None:
    """Tek bir alan grubu iki tarafta aynı sonucu verir (JSON Schema `UyumKuralGrubu` ↔ pydantic)."""
    sema_ok = _tanim_dogrulayici("UyumKuralGrubu").is_valid(veri)
    model_ok = _model_kabul(UyumKuralGrubu, veri)
    assert (sema_ok, model_ok) == (beklenen, beklenen), f"{bilgi}: şema={sema_ok} pydantic={model_ok} beklenen={beklenen}"


def test_uyum_gruplari_sema_ve_model_ayni():
    """Alan grubu: yanıt boyut hedefi çok kural yüzünden aşılınca kural başına kayıt yerine alan bazında sayı + netleştiren alanlar + kısa kimlik listesi."""
    tanim = _sema_yolu(("$defs", "UyumKuralGrubu"))
    beklenen = {"alan", "kimlikler", "netlestiren_alanlar", "sayi"}
    assert set(tanim["properties"]) == beklenen == set(UyumKuralGrubu.model_fields)
    assert set(tanim["required"]) == beklenen
    assert tanim["additionalProperties"] is False
    s = _uyum_sonucu()
    for alan in ("kosullu_gruplari", "yukumlulukler_gruplari"):
        assert _sema_yolu(("$defs", "UyumSonucu", "properties", alan))["default"] == []
        assert s[alan], f"fikstür {alan} örneği taşımalı"
        for g in s[alan]:
            _grup_ayni_mi(g, True, alan)


@pytest.mark.parametrize(
    "ad, degistir",
    [
        ("sayi_yok", lambda g: g.pop("sayi")),
        ("sayi_sifir", lambda g: g.update(sayi=0)),
        ("sayi_negatif", lambda g: g.update(sayi=-1)),
        ("sayi_kesirli", lambda g: g.update(sayi=1.5)),
        ("sayi_metin", lambda g: g.update(sayi="3")),
        ("alan_bilinmeyen", lambda g: g.update(alan="bilinmeyen")),
        ("alan_yok", lambda g: g.pop("alan")),
        ("kimlikler_yok", lambda g: g.pop("kimlikler")),
        ("kimlikler_null", lambda g: g.update(kimlikler=None)),
        ("kimlikler_oge_sayi", lambda g: g.update(kimlikler=[1])),
        ("netlestiren_bilinmeyen_alan", lambda g: g.update(netlestiren_alanlar=["bilinmeyen_alan"])),
        ("netlestiren_yok", lambda g: g.pop("netlestiren_alanlar")),
        ("fazla_alan", lambda g: g.update(ek=1)),
        ("kural_metni_tasimaz", lambda g: g.update(yukumluluk="metin")),
    ],
)
def test_uyum_gruplari_gecersiz_bicimler_iki_tarafta_reddedilir(ad, degistir):
    g = copy.deepcopy(_uyum_sonucu()["kosullu_gruplari"][0])
    degistir(g)
    _grup_ayni_mi(g, False, ad)


def test_python_aynasi_ayni_degerler():
    """Profil alanları Python'da, zarf şemasında ve profil şemasında aynı sıradadır; değer kümeleri (ör. `isletme_turu`) yalnız profil şemasındadır, zarf profili serbest nesne taşır."""
    profil_semasi = json.loads((SEMALAR / "proje-profili.schema.json").read_text(encoding="utf-8"))
    beklenen = list(profil_semasi["properties"])
    assert list(zr.PROFIL_ALANLARI) == beklenen == _sema_yolu(("$defs", "UyumProfilAlani", "enum"))
    assert beklenen[-1] == "isletme_turu"
    veri = _fixture("zarf", "gecerli_uyum")
    veri["sonuclar"][0]["profil"]["isletme_turu"] = "sirket"
    _zarf_gecerli_olmali(veri, "isletme_turu")


def test_uyum_yeni_profil_alanlari_ve_her_zaman_tetigi_zarfta_tasinir():
    """Şema turu: yeni profil alanları netleştiren olarak koşullu kayıtta, özette ve grupta taşınır; `tetik` serbest nesnedir (kuralın tetiği olduğu gibi), `her_zaman` da geçer."""
    yeni = ["odeme_hizmeti_sunma", "elektronik_para_ihraci", "banka_hizmet_saglayicisi", "kritik_altyapi", "siber_guvenlik_urun_hizmeti_sunma", "abonelik_modeli", "isleme_sartlari", "yurt_ici_aktarim", "isletme_turu"]
    assert list(zr.PROFIL_ALANLARI)[-len(yeni):] == yeni
    for alan in yeni:
        assert alan in _sema_yolu(("$defs", "UyumProfilAlani", "enum")), alan
    # S-M7: fikstürün KENDİSİ en az bir yeni alanı netleştiren olarak taşır (prosedür: profil alanı eklenince gecerli_uyum.json bir arada değişir)
    ham = _fixture("zarf", "gecerli_uyum")["sonuclar"][0]
    assert [a for a in ham["kosullu"][0]["netlestiren_alanlar"] if a in yeni], "kosullu[0]"
    assert any(a in yeni for g in ham["kosullu_gruplari"] for a in g["netlestiren_alanlar"]), "kosullu_gruplari"
    veri = _fixture("zarf", "gecerli_uyum")
    s = veri["sonuclar"][0]
    s["kosullu"][0]["netlestiren_alanlar"] = list(yeni)
    s["kosullu"][0]["tetik"] = {"herhangi": [{"her_zaman": True}, {"odeme_hizmeti_sunma": True}]}
    s["kosullu_ozeti"][0]["netlestiren_alanlar"] = list(yeni)
    s["kosullu_gruplari"][0]["netlestiren_alanlar"] = list(yeni)
    _zarf_gecerli_olmali(veri, "yeni alanlar")
    # her_zaman bir profil alanı değildir: netleştiren olarak yazılamaz
    for alan, indeks in (("kosullu", 0), ("kosullu_ozeti", 0), ("kosullu_gruplari", 0)):
        kotu = copy.deepcopy(veri)
        kotu["sonuclar"][0][alan][indeks]["netlestiren_alanlar"] = ["her_zaman"]
        _zarf_gecersiz_olmali(kotu, f"her_zaman netleştiren olamaz: {alan}")


def test_uyarilar_girdi_ve_yanit_kirpildi_ayri_adlar():
    """`girdi_kirpildi` (şema/paket girdisi tavanı, kırpılan kısım TARANMADI) ve `yanit_kirpildi` (çıktı özetlendi/kırpıldı) ayrı adlardır; ikisi de bilinen uyarıdır."""
    ornekler = tuple(_sema_yolu(("$defs", "Uyarilar", "examples"))[0])
    for ad in ("girdi_kirpildi", "yanit_kirpildi", "yanit_hedefi_asildi", "boyut_kirpildi"):
        assert ad in zr.BILINEN_UYARILAR and ad in ornekler, ad


def test_uyari_mulga_mevzuat_kayitli():
    """F5: belge yürürlükten kaldırılmış mevzuattır (kapıda, `mevzuat_getir`de üretilir)."""
    assert "mulga_mevzuat" in zr.BILINEN_UYARILAR
    assert "mulga_mevzuat" in _sema_yolu(("$defs", "Uyarilar", "examples"))[0]


def test_uyari_metin_eski_olabilir_kayitli():
    """F7: kaynak bu türün metnini güncel tutmuyor olabilir (kapıda, `mevzuat_getir`de üretilir)."""
    assert "metin_eski_olabilir" in zr.BILINEN_UYARILAR
    assert "metin_eski_olabilir" in _sema_yolu(("$defs", "Uyarilar", "examples"))[0]


def test_uyari_govde_resim_olabilir_kayitli():
    """PDF'in gövdesi resimdir, okunan metin belgenin tamamı değildir (kapıda üretilir)."""
    assert "govde_resim_olabilir" in zr.BILINEN_UYARILAR
    assert "govde_resim_olabilir" in _sema_yolu(("$defs", "Uyarilar", "examples"))[0]


def test_arama_sonucu_guncelleme_tarihi():
    """F7: kaynağın metni son yazdığı gün; yalnız kapının `madde_agaci`sı doldurur, boşsa çıktıya yazılmaz."""
    arama = {"ogeler": [], "toplam": 0, "uyarilar": []}
    assert AramaSonucu.model_validate(arama).model_dump(mode="json") == arama
    assert AramaSonucu.model_validate({**arama, "guncelleme_tarihi": None}).model_dump(mode="json") == arama
    dolu = {**arama, "guncelleme_tarihi": "2025-05-13"}
    assert AramaSonucu.model_validate(dolu).model_dump(mode="json") == dolu
    for gun in ("2025-05-13", None):
        assert _tanim_dogrulayici("AramaSonucu").is_valid({**arama, "guncelleme_tarihi": gun})
    for kotu in ("13/5/2025", "2025-02-30", "2025-05-13T06:52:30.000+00:00", 20250513):
        assert not _model_kabul(AramaSonucu, {**arama, "guncelleme_tarihi": kotu}), kotu
        assert not _tanim_dogrulayici("AramaSonucu").is_valid({**arama, "guncelleme_tarihi": kotu}), kotu


def test_arama_sonucu_okunamayan_satir():
    """Tur 18: sayılan ama verilemeyen satır; eksik yoksa yazılmaz. TS testi aynı adı taşır (`zarf-sozlesme.test.ts`)."""
    arama = {"ogeler": [], "toplam": 0, "uyarilar": []}
    assert AramaSonucu.model_validate(arama).model_dump(mode="json") == arama
    dolu = {**arama, "okunamayan_satir": 3}
    assert AramaSonucu.model_validate(dolu).model_dump(mode="json") == dolu
    for n, gecerli in ((1, True), (162, True), (0, False), (-1, False), (1.5, False), ("1", False), (None, False), (True, False)):
        veri = {**arama, "okunamayan_satir": n}
        assert (_model_kabul(AramaSonucu, veri), _tanim_dogrulayici("AramaSonucu").is_valid(veri)) == (gecerli, gecerli), repr(n)


def test_arama_sonucu_okunamayan_adlar():
    """En çok beş kısa dosya adı; bağlantı kuracak karakter yok; yoksa yazılmaz. TS testi aynı adı taşır (`zarf-sozlesme.test.ts`)."""
    arama = {"ogeler": [], "toplam": 0, "uyarilar": [], "okunamayan_satir": 6}
    assert AramaSonucu.model_validate(arama).model_dump(mode="json") == arama
    ad = "20261218-1-1.pdf"
    dolu = {**arama, "okunamayan_adlar": [ad]}
    assert AramaSonucu.model_validate(dolu).model_dump(mode="json") == dolu
    ornekler = (([ad], True), ([ad] * 5, True), (["x" * 80], True), ([], False), ([ad] * 6, False), (["x" * 81], False), (["a b"], False), (["ğ.htm"], False), (["20261218_dosyalar/20261218-3.htm"], True), (["20261218%09-3.htm"], True), (["a](b"], False), (["<b>"], False), (["a`b"], False), (["a|b"], False), (["a:b"], False), (["a//b"], False), (["//a"], False), (["a/b/"], True), ([""], False), ([1], False), (ad, False), (None, False), (["x\n"], False))
    for adlar, gecerli in ornekler:
        veri = {**arama, "okunamayan_adlar": adlar}
        assert _model_kabul(AramaSonucu, veri) is gecerli, repr(adlar)
        if adlar != ["x\n"]:  # Python `jsonschema` `$`ı satır sonundan önce de eşler; kapının doğrulayıcısı eşlemez
            assert _tanim_dogrulayici("AramaSonucu").is_valid(veri) is gecerli, repr(adlar)


BILINEN_ALAN_FARKLARI = {
    "UyumIsaretcisi": {"kaynak_kolu", "alinma_zamani", "arsiv_skoru", "tamlik", "resmi_link_turu", "dogrulama_kaynagi", "eslesen_maddeler"},
}
"""Modelin taşıdığı, şemanın yazmadığı alanlar. `UyumIsaretcisi` `MevzuatKunye`den türer ve onun arşiv alanlarını da alır; şema onları saymaz."""


def test_alan_kumeleri_sema_ve_model_ayni():
    """Şemadaki her nesne tanımının Python modeli vardır ve ikisi aynı alanları taşır: bir tarafa eklenen alan öbüründe unutulmasın. TS testi aynı adı taşır."""
    farklar, bakilan = {}, 0
    for ad, tanim in _json(SEMALAR / "zarf.schema.json")["$defs"].items():
        if "properties" not in tanim:
            continue
        bakilan += 1
        alanlar = {bilgi.alias or alan for alan, bilgi in getattr(zr, ad).model_fields.items()}
        if fark := alanlar ^ set(tanim["properties"]):
            farklar[ad] = fark
    assert bakilan > 40
    assert farklar == BILINEN_ALAN_FARKLARI


# --- karşı görüş (`karsi_tez_tara`), dayanak durumu ve dağılım -------------------------------------------


@pytest.mark.parametrize(
    "model", [DegisiklikNotu, DayanakMaddesi, DayanakDurumu, DoktrinKunyesi, KararDagilimi, KarsiTezKarari, KarsiTezSonucu, BelgeGorunumu], ids=lambda m: m.__name__
)
def test_karsi_tez_alanlari_sema_ve_model_ayni(model):
    tanim = _sema_yolu(("$defs", model.__name__))
    alanlar = {bilgi.alias or ad: bilgi for ad, bilgi in model.model_fields.items()}
    assert set(tanim["properties"]) == set(alanlar)
    assert set(tanim["required"]) == {ad for ad, bilgi in alanlar.items() if bilgi.is_required()}
    assert tanim["additionalProperties"] is False


def _kt(veri):
    return veri["sonuclar"][0]


def _kt_karar(veri):
    return _kt(veri)["sonuc_gruplari"]["veri"]["gruplar"][0]["kararlar"][0]


def _kt_yaz(hedef, alan, deger) -> None:
    hedef[alan] = deger


def _kt_tekrar(hedef, alan, oge, kez) -> None:
    hedef[alan] = [copy.deepcopy(oge) for _ in range(kez)]


KARSI_TEZ_BOZMALARI = {
    "bolum_nedensiz": lambda v: _kt(v)["ust_kararlar"].update(durum="bos", neden=None),
    "bolum_neden_bosluk": lambda v: _kt(v)["ust_kararlar"].update(durum="bos", neden="  "),
    "bolum_neden_yok": lambda v: _kt_yaz(_kt(v), "ust_kararlar", {"durum": "bos", "veri": None}),
    "bolum_durumsuz": lambda v: _kt(v)["doktrin"].pop("durum"),
    "bolum_fazladan_alan": lambda v: _kt_yaz(_kt(v)["canli"], "ek", 1),
    "bolum_tamam_verisiz": lambda v: _kt_yaz(_kt(v)["dagilim"], "veri", None),
    "bolum_tamam_veri_yok": lambda v: _kt(v)["doktrin"].pop("veri"),
    "bolum_kismi_verisiz": lambda v: _kt_yaz(_kt(v)["sonuc_gruplari"], "veri", None),
    "grup_turu_okunamadi": lambda v: _kt_yaz(_kt(v)["sonuc_gruplari"]["veri"]["gruplar"][0], "tur", "okunamadi"),
    "ilk_derece_negatif": lambda v: _kt_yaz(_kt(v)["sonuc_gruplari"]["veri"], "ilk_derece", -1),
    "degisti_notsuz": lambda v: _kt_yaz(_kt_karar(v)["dayanak_durumu"]["maddeler"][0], "degisiklikler", []),
    "denetlenemedi_nedensiz": lambda v: _kt_yaz(_kt_karar(v)["dayanak_durumu"]["maddeler"][1], "neden", None),
    "denetlenemedi_neden_bosluk": lambda v: _kt_yaz(_kt_karar(v)["dayanak_durumu"]["maddeler"][1], "neden", " "),
    "kapsam_bos": lambda v: _kt_yaz(_kt(v), "kapsam", []),
    "soylenemeyen_bos": lambda v: _kt_yaz(_kt(v), "soylenemeyen", []),
    "bolum_yok": lambda v: _kt(v).pop("istisnalar"),
    "soylenemeyen_yok": lambda v: _kt(v).pop("soylenemeyen"),
    "alti_karar": lambda v: _kt_tekrar(_kt(v)["sonuc_gruplari"]["veri"]["gruplar"][0], "kararlar", _kt_karar(v), 6),
    "alti_makale": lambda v: _kt_tekrar(_kt(v)["doktrin"]["veri"], "makaleler", _kt(v)["doktrin"]["veri"]["makaleler"][0], 6),
    "alti_canli_kunye": lambda v: _kt_tekrar(_kt(v)["canli"]["veri"], "kunyeler", _kt(v)["canli"]["veri"]["kunyeler"][0], 6),
    "yirmi_bir_madde": lambda v: _kt_tekrar(_kt_karar(v)["dayanak_durumu"], "maddeler", _kt_karar(v)["dayanak_durumu"]["maddeler"][1], 21),
    "uc_degisiklik": lambda v: _kt_tekrar(
        _kt_karar(v)["dayanak_durumu"]["maddeler"][0], "degisiklikler", _kt_karar(v)["dayanak_durumu"]["maddeler"][0]["degisiklikler"][0], 3
    ),
    "not_metni_201": lambda v: _kt_yaz(_kt_karar(v)["dayanak_durumu"]["maddeler"][0]["degisiklikler"][0], "metin", "n" * 201),
    "not_takvim_disi": lambda v: _kt_yaz(_kt_karar(v)["dayanak_durumu"]["maddeler"][0]["degisiklikler"][0], "tarih", "2025-02-30"),
    "makale_linki_http": lambda v: _kt_yaz(_kt(v)["doktrin"]["veri"]["makaleler"][0], "link", "http://ornek.invalid/"),
    "makale_ozeti": lambda v: _kt_yaz(_kt(v)["doktrin"]["veri"]["makaleler"][0], "ozet", "x"),
    "dagilim_eksik_tur": lambda v: _kt(v)["dagilim"]["veri"][0]["tur_toplamlari"].pop("karma"),
    "dagilim_bilinmeyen_tur": lambda v: _kt_yaz(_kt(v)["dagilim"]["veri"][0]["tur_toplamlari"], "lehe", 0),
    "dagilim_negatif": lambda v: _kt_yaz(_kt(v)["dagilim"]["veri"][0], "payda", -1),
    "ayrilmis_alan_dolu": lambda v: _kt_yaz(_kt(v), "consensus_signal", "x"),
}


@pytest.mark.parametrize("ad", KARSI_TEZ_BOZMALARI)
def test_karsi_tez_gecersiz_bicimler_iki_tarafta_reddedilir(ad):
    """TS testi aynı adları taşır (`zarf-sozlesme.test.ts`)."""
    veri = _fixture("zarf", "gecerli_karsi_tez")
    _zarf_gecerli_olmali(veri, "taban")
    KARSI_TEZ_BOZMALARI[ad](veri)
    _zarf_gecersiz_olmali(veri, ad)


def test_konu_yeri_istege_bagli():
    veri = _fixture("zarf", "gecerli_karsi_tez")
    assert _kt_karar(veri)["konu_yeri"] == "degerlendirme"
    _kt_karar(veri)["konu_yeri"] = None
    _zarf_gecerli_olmali(veri, "null")
    del _kt_karar(veri)["konu_yeri"]  # eski sürümün yanıtı
    _zarf_gecerli_olmali(veri, "yok")
    assert not {"konu_yeri", "konu_yeri_nedeni"} & set(KarsiTezKarari.model_validate(_kt_karar(veri)).model_dump())
    _kt_karar(veri).update(konu_yeri="belirsiz", konu_yeri_nedeni=None)
    _zarf_gecerli_olmali(veri, "neden null")
    _kt_karar(veri)["konu_yeri_nedeni"] = "ölçülmedi"  # mahkemesi yüzünden etiketlenmeyen karar
    _zarf_gecerli_olmali(veri, "nedenli")
    assert KarsiTezKarari.model_validate(_kt_karar(veri)).model_dump()["konu_yeri_nedeni"] == "ölçülmedi"
    _kt_karar(veri)["konu_yeri_nedeni"] = 1
    _zarf_gecersiz_olmali(veri, "sayı")


def test_konu_alintisi_istege_bagli():
    veri = _fixture("zarf", "gecerli_karsi_tez")
    assert "konu_alintisi" not in KarsiTezKarari.model_validate(_kt_karar(veri)).model_dump()
    for deger in ("Tahliye taahhüdü geçerlidir.", None):
        _kt_karar(veri)["konu_alintisi"] = deger
        _zarf_gecerli_olmali(veri, str(deger))
    _kt_karar(veri)["konu_alintisi"] = 1
    _zarf_gecersiz_olmali(veri, "sayı")


def test_olculmeyen_kararlar_istege_bagli():
    veri = _fixture("zarf", "gecerli_karsi_tez")
    assert "olculmeyen_kararlar" not in _kt(veri)  # eski sürümün yanıtı
    _zarf_gecerli_olmali(veri, "yok")
    karar = _kt_karar(veri)
    for deger in (None, {"durum": "bos", "neden": "neden yazılı", "veri": None}, {"durum": "kismi", "neden": "ilgisi ölçülmedi", "veri": {"kararlar": [karar] * 3}}):
        _kt(veri)["olculmeyen_kararlar"] = deger
        _zarf_gecerli_olmali(veri, str(deger)[:40])
    for deger in ({"durum": "bos", "neden": None, "veri": None}, {"durum": "tamam", "veri": None}, {"durum": "kismi", "neden": "x", "veri": {"kararlar": [karar] * 4}}):
        _kt(veri)["olculmeyen_kararlar"] = deger
        _zarf_gecersiz_olmali(veri, str(deger)[:40])


@pytest.mark.parametrize("durum", ["bos", "yapilamadi"])
def test_bos_bolum_veri_tasiyabilir(durum):
    veri = _fixture("zarf", "gecerli_karsi_tez")
    _kt(veri)["sonuc_gruplari"].update(durum=durum, neden="neden yazılı")
    _kt(veri)["ust_kararlar"].update(durum=durum, neden="neden yazılı", veri=None)
    _zarf_gecerli_olmali(veri, durum)


def test_ilk_derece_yazilmazsa_sifirdir():
    veri = _fixture("zarf", "gecerli_karsi_tez")
    del _kt(veri)["sonuc_gruplari"]["veri"]["ilk_derece"]
    _zarf_gecerli_olmali(veri, "ilk_derece yok")
    assert Zarf.model_validate(veri).sonuclar[0].sonuc_gruplari.veri.ilk_derece == 0


def test_belge_gorunumu_dayanak_ve_dagilim_istege_bagli():
    s = _kt(_fixture("zarf", "gecerli_karsi_tez"))
    dolu = {"dayanak_durumu": s["sonuc_gruplari"]["veri"]["gruplar"][0]["kararlar"][0]["dayanak_durumu"], "karar_dagilimi": s["dagilim"]["veri"][0]}
    for ek in ({}, {"dayanak_durumu": None, "karar_dagilimi": None}, dolu):
        veri = _fixture("zarf", "gecerli_belgeli")
        veri["belgeler"][0].update(ek)
        _zarf_gecerli_olmali(veri, ",".join(ek))


# --- yakın maddeler (`mevzuat_ara`) ----------------------------------------------------------------------

_YER_ADRES = {"tr_uri": "tr://kanun/6098/m344"}
_YER_NUMARA = {"kanun": "2004", "madde": "62"}


@pytest.mark.parametrize(
    ("oge", "gecerli"),
    [
        ({"neden": "kanun_dili", **_YER_ADRES}, True),
        ({"neden": "kanun_dili", **_YER_NUMARA}, True),
        ({"neden": "sozluk", "soz": "ödeme emrine itiraz", **_YER_NUMARA, "baslik": "b" * 60}, True),
        ({"neden": "kanun_dili", **_YER_ADRES, "kanun": None, "madde": None}, True),
        ({"neden": "kanun_ici", "kanun": "6098", "maddeler": "345 Dava açma süresi"}, True),
        ({"neden": "kanun_dili", **_YER_ADRES, **_YER_NUMARA}, False),
        ({"neden": "kanun_dili", **_YER_ADRES, "madde": "344"}, False),
        ({"neden": "kanun_dili", "kanun": "2004"}, False),
        ({"neden": "kanun_dili"}, False),
        ({"neden": "sozluk", **_YER_ADRES}, False),
        ({"neden": "kanun_dili", "soz": "kira tespit", **_YER_ADRES}, False),
        ({"neden": "kanun_dili", **_YER_ADRES, "baslik": "b" * 61}, False),
        ({"neden": "kanun_dili", "kanun": "2004", "madde": "6" * 21}, False),
        ({"neden": "kanun_dili", "kanun": "2004", "madde": ""}, False),
        ({"neden": "kanun_dili", "kanun": "", "madde": "62"}, False),
        ({"neden": "kanun_dili", "kanun": "KHK-703", "madde": "1"}, False),
        ({"neden": "sozluk", "soz": "", **_YER_ADRES}, False),
        ({"neden": "sozluk", "soz": "  ", **_YER_ADRES}, False),
        ({"neden": "kanun_ici", "kanun": "609812", "maddeler": "345 Dava açma süresi"}, False),
        ({"neden": "kanun_ici", "kanun": "6098", "maddeler": ""}, False),
        ({"neden": "eslesti", **_YER_ADRES}, False),
    ],
)
def test_yakin_madde_yer_kurali(oge, gecerli):
    """TS testi aynı kuralı sınar (`yakin-madde-sozlesme.test.ts`, `yer_kurali`)."""
    veri = {**_fixture("zarf", "gecerli_sonuc_var"), "yakin_maddeler": [oge]}
    (_zarf_gecerli_olmali if gecerli else _zarf_gecersiz_olmali)(veri, str(oge))


@pytest.mark.parametrize("bosluk", ["\ufeff", "\x85", "\x1c", "\x1f", "\xa0", "\u3000", " \ufeff\x85\n"], ids=ascii)
def test_yalniz_bosluktan_olusan_soz_ve_maddeler_red(bosluk):
    """`\\s` her dilde aynı küme değildir (U+FEFF, U+0085, U+001C–U+001F). TS testi aynı adı taşır."""
    veri = _fixture("zarf", "gecerli_sonuc_var")
    for metin, denetle in ((bosluk, _zarf_gecersiz_olmali), (f"{bosluk}kira", _zarf_gecerli_olmali)):
        for oge in ({"neden": "sozluk", "soz": metin, **_YER_ADRES}, {"neden": "kanun_ici", "kanun": "6098", "maddeler": metin}):
            denetle({**veri, "yakin_maddeler": [oge]}, ascii(oge))


def test_yakin_maddeler_bir_ile_on_uc_oge():
    veri = _fixture("zarf", "gecerli_sonuc_var")
    for sayi, gecerli in ((0, False), (1, True), (13, True), (14, False)):
        veri["yakin_maddeler"] = [{"neden": "kanun_dili", "tr_uri": f"tr://kanun/6098/m{n}"} for n in range(1, sayi + 1)]
        (_zarf_gecerli_olmali if gecerli else _zarf_gecersiz_olmali)(veri, f"{sayi} öge")


def test_uyari_underlying_norm_amended_kayitli():
    """Kararın andığı madde karardan sonra değişmiş (kapıda, `karar_getir` ve `karsi_tez_tara`da üretilir)."""
    assert "underlying_norm_amended" in zr.BILINEN_UYARILAR
    assert "underlying_norm_amended" in _sema_yolu(("$defs", "Uyarilar", "examples"))[0]


def test_uyari_madde_harfi_ayrilamaz_kayitli():
    """Canlı kaynak madde numarasının harfini ayırmaz (kapıda, `karsi_tez_tara`da üretilir)."""
    assert "madde_harfi_ayrilamaz" in zr.BILINEN_UYARILAR
    assert "madde_harfi_ayrilamaz" in _sema_yolu(("$defs", "Uyarilar", "examples"))[0]


# --- kurum belgesi (`kurum_karari_ara`: bülten, genelge): üç uygulama aynı alanları taşır -------------------


def test_kurum_belgesi_alanlari_sema_ve_model_ayni():
    tanim = _sema_yolu(("$defs", "KurumBelgesi"))
    assert set(tanim["properties"]) == set(KurumBelgesi.model_fields)
    assert set(tanim["required"]) == {ad for ad, bilgi in KurumBelgesi.model_fields.items() if bilgi.is_required()}
    assert tanim["additionalProperties"] is False


KURUM_BELGESI_VAKALARI = {
    "on_bolum": (True, lambda s: s.update(eslesen_bolumler=["a" * 300] * 10)),
    "link_bos": (False, lambda s: s.update(resmi_link="")),
    "link_yok": (False, lambda s: s.pop("resmi_link")),
    "on_bir_bolum": (False, lambda s: s.update(eslesen_bolumler=["a"] * 11)),
    "bolum_yok": (False, lambda s: s.update(eslesen_bolumler=[])),
    "uzun_bolum_adi": (False, lambda s: s.update(eslesen_bolumler=["a" * 301])),
    "bos_bolum_adi": (False, lambda s: s.update(eslesen_bolumler=[""])),
    "bos_baslik": (False, lambda s: s.update(baslik="")),
    "durum_yok": (False, lambda s: s.pop("metin_durumu")),
    "tarih_bicimsiz": (False, lambda s: s.update(tarih="08.10.2026")),
    "sayi_tamsayi": (False, lambda s: s.update(sayi=374)),
    "tr_uri_bicimsiz": (False, lambda s: s.update(tr_uri="kurul/reklam/374")),
    "bilinmeyen_alan": (False, lambda s: s.update(metin="Örnek.")),
    "ayrilmis_alan_dolu": (False, lambda s: s.update(bayatlik="x")),
}


@pytest.mark.parametrize("ad", KURUM_BELGESI_VAKALARI)
def test_kurum_belgesi_uc_aynada_ayni(ad):
    """TS testi aynı adları taşır (`zarf-sozlesme.test.ts`)."""
    gecerli, boz = KURUM_BELGESI_VAKALARI[ad]
    veri = _fixture("zarf", "gecerli_kurum_belgesi")
    _zarf_gecerli_olmali(veri, "taban")
    boz(veri["sonuclar"][0])
    assert _zarf_kabul(veri) == (gecerli, gecerli), ad


def test_kurum_belgesi_bos_istege_bagli_alani_yazmaz():
    """zod gibi: verilmeyen `eslesen_bolumler` ve arşiv alanları çıktıda yoktur, null olabilen künye alanları null yazılır."""
    veri = _fixture("zarf", "gecerli_kurum_belgesi")["sonuclar"][1]
    for ad in ("sayi", "tarih", "tr_uri"):
        veri.pop(ad)
    cikti = KurumBelgesi.model_validate(veri).model_dump(mode="json")
    assert (cikti["sayi"], cikti["tarih"], cikti["tr_uri"]) == (None, None, None)
    assert not {"eslesen_bolumler", "alinma_zamani", "kaynak_kolu"} & set(cikti)


# --- resmî veri (`resmi_veri`): kanun ve karar olmayan veri; üç uygulama aynı alanları taşır -----------------


def test_resmi_veri_alanlari_sema_ve_model_ayni():
    tanim = _sema_yolu(("$defs", "ResmiVeri"))
    assert list(tanim["properties"]) == list(ResmiVeri.model_fields)
    assert set(tanim["required"]) == {ad for ad, bilgi in ResmiVeri.model_fields.items() if bilgi.is_required()}
    assert tanim["additionalProperties"] is False
    assert tuple(tanim["properties"]["veri_turu"]["enum"]) == zr.VERI_TURLERI


RESMI_VERI_VAKALARI = {
    "on_iki_bilgi": (True, lambda s: s.update(bilgi={f"a{i}": "x" * 4000 for i in range(12)})),
    "en_uzun_baslik": (True, lambda s: s.update(baslik="a" * 600)),
    "uzun_baslik": (False, lambda s: s.update(baslik="a" * 601)),
    "bos_baslik": (False, lambda s: s.update(baslik="")),
    "on_uc_bilgi": (False, lambda s: s.update(bilgi={f"a{i}": "x" for i in range(13)})),
    "uzun_bilgi": (False, lambda s: s.update(bilgi={"a": "x" * 4001})),
    "sayisal_bilgi": (False, lambda s: s.update(bilgi={"a": 5})),
    "bilgi_yok": (False, lambda s: s.pop("bilgi")),
    "baska_tur": (False, lambda s: s.update(veri_turu="kanun")),
    "tur_yok": (False, lambda s: s.pop("veri_turu")),
    "link_bos": (False, lambda s: s.update(resmi_link="")),
    "durum_yok": (False, lambda s: s.pop("metin_durumu")),
    "tarih_bicimsiz": (False, lambda s: s.update(tarih="24 Temmuz 1923")),
    "tr_adresi_almaz": (False, lambda s: s.update(tr_uri="tr://kurul/ornek/1")),
    "bilinmeyen_alan": (False, lambda s: s.update(metin="Örnek.")),
}


@pytest.mark.parametrize("ad", RESMI_VERI_VAKALARI)
def test_resmi_veri_uc_aynada_ayni(ad):
    """TS testi aynı adları taşır (`zarf-sozlesme.test.ts`)."""
    gecerli, boz = RESMI_VERI_VAKALARI[ad]
    veri = _fixture("zarf", "gecerli_resmi_veri")
    _zarf_gecerli_olmali(veri, "taban")
    boz(veri["sonuclar"][0])
    assert _zarf_kabul(veri) == (gecerli, gecerli), ad


# --- süre hesabı (`hesapla`): üç uygulama aynı alanları taşır, tarih ile neden birbirini dışlar --------------


def test_hesap_alanlari_sema_ve_model_ayni():
    """Null olabilen alan da atlanamaz; yalnız ayrılmış üç alan atlanabilir."""
    tanim = _sema_yolu(("$defs", "HesapSonucu"))
    assert set(tanim["properties"]) == set(HesapSonucu.model_fields)
    assert set(tanim["required"]) == {ad for ad, bilgi in HesapSonucu.model_fields.items() if bilgi.is_required()}
    assert set(tanim["properties"]) - set(tanim["required"]) == {"validity_signal", "bayatlik", "consensus_signal"}
    assert tanim["additionalProperties"] is False


HESAP_BOZMALARI = {
    "tarihsiz_tek_tarih": lambda s: s.update(durum="tek_tarih", en_erken=None, en_gec=None),
    "en_erken_yok": lambda s: s.update(en_erken=None),
    "en_gec_yok": lambda s: s.update(en_gec=None),
    "en_gec_yazilmamis": lambda s: s.pop("en_gec"),
    "tarihli_sonucta_neden": lambda s: s.update(neden="kural_bayat"),
    "tarihli_sonucta_ne_yapmali": lambda s: s.update(ne_yapmali="Örnek."),
    "takvim_disi_gun": lambda s: s["en_gec"].update(tarih="2027-02-30"),
    "gun_adi_yok": lambda s: s["en_erken"].pop("gun_adi"),
    "baslangicsiz": lambda s: s.pop("baslangic"),
    "olay_yazilmamis": lambda s: s["baslangic"].pop("olay"),
    "adim_dayanagi_yazilmamis": lambda s: s["adimlar"][0].pop("dayanak"),
    "surum_sifir": lambda s: s.update(surum=0),
    "yil_metin": lambda s: s["tatil_listesi"].update(yillar=["2026"]),
    "yil_kesirli": lambda s: s["tatil_listesi"].update(yillar=[2026.5]),
    "baslangic_gunu_bicimsiz": lambda s: s["baslangic"].update(tarih="28.10.2026"),
    "adim_gunu_bicimsiz": lambda s: s["adimlar"][0].update(gun="27.12.2026"),
    "dogrulama_tarihi_bicimsiz": lambda s: s.update(dogrulama_tarihi="15.12.2026"),
    "arsiv_metin_tarihi_bicimsiz": lambda s: s["metin_karsilastirma"].update(arsiv_metin_tarihi="20.12.2026"),
    "alinma_tarihi_bicimsiz": lambda s: s["tatil_listesi"].update(alinma_tarihi="24.12.2026"),
    "gunde_ek_alan": lambda s: s["en_erken"].update(saat="17:00"),
    "baslangicta_ek_alan": lambda s: s["baslangic"].update(saat="17:00"),
    "adimda_ek_alan": lambda s: s["adimlar"][0].update(saat="17:00"),
    "karsilastirmada_ek_alan": lambda s: s["metin_karsilastirma"].update({"not": "Örnek."}),
    "tatil_listesinde_ek_alan": lambda s: s["tatil_listesi"].update({"not": "Örnek."}),
    "dayanak_tertipli": lambda s: s["dayanaklar"][0].update(tertip="5"),
    "fazladan_alan": lambda s: s.update(son_gun="2026-12-28"),
    "ayrilmis_alan_dolu": lambda s: s.update(bayatlik="x"),
}


@pytest.mark.parametrize("ad", HESAP_BOZMALARI)
def test_hesap_gecersiz_bicimler_iki_tarafta_reddedilir(ad):
    """TS testi aynı adları taşır (`zarf-sozlesme.test.ts`)."""
    veri = _fixture("zarf", "gecerli_hesap")
    _zarf_gecerli_olmali(veri, "taban")
    HESAP_BOZMALARI[ad](veri["sonuclar"][0])
    _zarf_gecersiz_olmali(veri, ad)


@pytest.mark.parametrize(
    "degisiklik",
    [
        {"neden": None},
        {"ne_yapmali": None},
        {"ne_yapmali": "  "},
        {"en_erken": {"tarih": "2026-12-28", "gun_adi": "Pazartesi"}},
        {"en_gec": {"tarih": "2026-12-28", "gun_adi": "Pazartesi"}},
    ],
    ids=["nedensiz", "ne_yapmali_yok", "ne_yapmali_bosluk", "en_erken_dolu", "en_gec_dolu"],
)
def test_hesaplanamadi_tarih_tasimaz_neden_tasir(degisiklik):
    veri = _fixture("zarf", "gecersiz_hesap_nedensiz")
    veri["sonuclar"][0]["neden"] = "sure_listede_yok"
    _zarf_gecerli_olmali(veri, "taban")
    veri["sonuclar"][0].update(degisiklik)
    _zarf_gecersiz_olmali(veri, str(degisiklik))


def test_hesap_uyarilari_kayitli():
    for ad in ("iki_tarih", "hesaplanamadi", "metin_karsilastirilamadi"):
        assert ad in zr.BILINEN_UYARILAR, ad
        assert ad in _sema_yolu(("$defs", "Uyarilar", "examples"))[0], ad


# --- toplu iş (`toplu_sorgu`): üç uygulama aynı alanları taşır -------------------------------------------


@pytest.mark.parametrize("model", [TopluAday, TopluIs, TopluDokum], ids=lambda m: m.__name__)
def test_toplu_alanlari_sema_ve_model_ayni(model):
    """Null olabilen alan da atlanamaz."""
    tanim = _sema_yolu(("$defs", model.__name__))
    assert list(tanim["properties"]) == list(model.model_fields)
    assert tanim["required"] == [ad for ad, bilgi in model.model_fields.items() if bilgi.is_required()] == list(model.model_fields)
    assert tanim["additionalProperties"] is False


TOPLU_TABANLARI = {
    TopluIs: lambda: _fixture("zarf", "gecerli_toplu")["sonuclar"][3],
    TopluAday: lambda: _fixture("zarf", "gecerli_toplu")["sonuclar"][1]["adaylar"],
    TopluDokum: lambda: {"istenen": 0, "tam": 0, "yarim": 0, "yapilamayan": 0, "gecersiz": 0, "satirlar": []},
}


@pytest.mark.parametrize("model", TOPLU_TABANLARI, ids=lambda m: m.__name__)
def test_toplu_alanlari_her_degerde_ayni_hukum(model):
    """TS testiyle aynı değerler: tek uygulamada gevşeyen alan (atlanabilir, null, eksi, kesirli) burada düşer."""
    taban, sema = TOPLU_TABANLARI[model], _tanim_dogrulayici(model.__name__)
    assert sema.is_valid(taban()) and _model_kabul(model, taban())
    for alan in model.model_fields:
        eksik = taban()
        del eksik[alan]
        assert (sema.is_valid(eksik), _model_kabul(model, eksik)) == (False, False), f"{alan} atlanmış"
        for deger in (None, "x", "", 0, -1, 1.5, True, [], ["x"], {}):
            veri = {**taban(), alan: deger}
            assert _model_kabul(model, veri) == sema.is_valid(veri), f"{alan}={deger!r}"


def test_zarf_alanlari_sema_ve_model_ayni():
    """Python'da miras alınan ayrılmış alanlar önce gelir; sıra yalnız çıktıda sınanır (`test_dokum_basta_kalanlar_sonda_yazilir`)."""
    assert set(_sema_yolu(("properties",))) == set(Zarf.model_fields)
    assert not {"dokum", "kalanlar"} & set(_sema_yolu(("required",)))


def _dort_aday(v):
    adaylar = v["sonuclar"][1]["adaylar"]
    adaylar["kayitlar"] = [copy.deepcopy(adaylar["kayitlar"][0]) for _ in range(4)]


def _yarimsiz(v, **dokum):
    """Fixture'daki tek yarım satır (k4) tam koşmuş olur; döküm verilen sayıları alır."""
    v["sonuclar"][5].update(kosu="tam", neden=None)
    v["dokum"].update(dokum)
    return v


def _yalniz_yarim(v):
    v["dokum"].update(tam=7, yapilamayan=0)
    return v


TOPLU_BOZMALARI = {
    "dokum_yok": lambda v: v.pop("dokum"),
    "dokum_null": lambda v: v.update(dokum=None),
    "dokum_sayisi_yok": lambda v: v["dokum"].pop("yapilamayan"),
    "dokum_sayisi_metin": lambda v: v["dokum"].update(tam="6"),
    "dokum_satirsiz": lambda v: v["dokum"].pop("satirlar"),
    "dokumde_fazladan_alan": lambda v: v["dokum"].update(toplam=8),
    "kalanlar_dizi": lambda v: v.update(kalanlar=[]),
    "yapilamayan_isin_satiri": lambda v: v["sonuclar"][3].update(kosu="yapilamadi"),
    "null_alan_yazilmamis": lambda v: v["sonuclar"][0].pop("belge_sirasi"),
    "fazladan_alan": lambda v: v["sonuclar"][0].update(aciklama="x"),
    "ayrilmis_alan_yazilmis": lambda v: v["sonuclar"][0].update(validity_signal=None),
    "kayit_baska_tip": lambda v: v["sonuclar"][3].update(kayitlar=[v["sonuclar"][0]["dogrulama"]]),
    "dogrulama_baska_tip": lambda v: v["sonuclar"][0].update(dogrulama=v["sonuclar"][3]["kayitlar"][0]),
    "dort_aday": _dort_aday,
    "aday_sozu_yok": lambda v: v["sonuclar"][1]["adaylar"].pop("soz"),
    "gosterilen_eksi": lambda v: v["sonuclar"][3].update(gosterilen=-1),
    "belge_sirasi_eksi": lambda v: v["sonuclar"][6].update(belge_sirasi=-1),
    "yarim_is_nedensiz": lambda v: v["sonuclar"][5].update(neden=None),
    "tam_iste_neden": lambda v: v["sonuclar"][0].update(neden="sure"),
    "bilinmeyen_atifa_aday": lambda v: v["sonuclar"][1]["dogrulama"].update(var="bilinmiyor"),
    "eksik_is_uyarisiz": lambda v: v.update(uyari=["olumsuz_bulgu_var"]),
    "yalniz_yarim_uyarisiz": lambda v: v.update(uyari=[], dokum={**v["dokum"], "tam": 7, "yapilamayan": 0}),
    "yalniz_yapilamayan_uyarisiz": lambda v: _yarimsiz(v, tam=7, yarim=0).update(uyari=[]),
    "yapilamayan_kalansiz": lambda v: _yarimsiz(v, tam=7, yarim=0).update(kalanlar=None),
    "yapilamayan_kalani_yazilmamis": lambda v: v.pop("kalanlar"),
    "yarim_is_kalansiz": lambda v: _yalniz_yarim(v).update(kalanlar=None),
    "yarim_isin_kalani_yazilmamis": lambda v: _yalniz_yarim(v).pop("kalanlar"),
    "kalanlar_bos_nesne": lambda v: v.update(kalanlar={}),
    "kalanlar_bos_listeler": lambda v: v.update(kalanlar={"atiflar": [], "aramalar": [], "belgeler": []}),
    "kalanlar_liste_degil": lambda v: v.update(kalanlar={"aramalar": "k3"}),
    "kalanlar_baska_alan": lambda v: v.update(kalanlar={"isler": v["kalanlar"]["aramalar"]}),
    "yarim_satir_dokumde_yok": lambda v: v["dokum"].update(tam=7, yarim=0),
    "yarim_satirda_neden_yazilmamis": lambda v: v["sonuclar"][5].pop("neden"),
}


@pytest.mark.parametrize("ad", TOPLU_BOZMALARI)
def test_toplu_gecersiz_bicimler_iki_tarafta_reddedilir(ad):
    """TS testi aynı adları taşır (`zarf-sozlesme.test.ts`)."""
    veri = _fixture("zarf", "gecerli_toplu")
    _zarf_gecerli_olmali(veri, "taban")
    TOPLU_BOZMALARI[ad](veri)
    _zarf_gecersiz_olmali(veri, ad)


def test_eksiksiz_dokum_uyari_ve_kalan_istemez():
    """Geçersiz iş eksik sayılmaz: `kalanlar`a girmez, uyarısı da gerekmez."""
    veri = _yarimsiz(_fixture("zarf", "gecerli_toplu"), tam=7, yarim=0, yapilamayan=0, gecersiz=1)
    veri.update(uyari=[], kalanlar=None)
    _zarf_gecerli_olmali(veri)


def test_kayit_gelmeyen_is_kalan_istemez():
    """Kaynak yanıt verdi ve kayıt gelmedi: aynı girdi aynı yanıtı alır. Uyarı yine zorunludur, yapılamayan iş yine kalan ister."""
    veri = _yalniz_yarim(_fixture("zarf", "gecerli_toplu"))
    veri["sonuclar"][5]["neden"] = "kayit_gelmedi"
    veri["kalanlar"] = None
    _zarf_gecerli_olmali(veri)
    _zarf_gecersiz_olmali({**veri, "uyari": ["olumsuz_bulgu_var"]}, "uyarısız")
    _zarf_gecersiz_olmali({**veri, "dokum": {**veri["dokum"], "tam": 6, "yapilamayan": 1}}, "yapılamayan iş kalansız")


@pytest.mark.parametrize("liste", ["atiflar", "aramalar", "belgeler"])
def test_kalanlarda_tek_liste_yeter(liste):
    """`kalanlar` girdinin kendisidir: üç listeden birinin dolu olması yeter."""
    _zarf_gecerli_olmali({**_fixture("zarf", "gecerli_toplu"), "kalanlar": {liste: [{"ad": "x"}]}})


def test_yarim_satir_sayisi_dokumu_asmaz():
    """İçerik yoksa yarım işin satırı yazılmaz: satır sayısı dökümden az olabilir, çok olamaz. JSON Şema yalnız `yarim: 0` hâlini yazar."""
    veri = _fixture("zarf", "gecerli_toplu")
    veri["dokum"].update(tam=5, yarim=2)
    _zarf_gecerli_olmali(veri, "satırı yazılmayan yarım iş")
    veri["sonuclar"][0].update(kosu="yarim", neden="sure")
    _zarf_gecerli_olmali(veri, "iki satır, iki iş")
    veri["sonuclar"][3].update(kosu="yarim", neden="sure")
    assert _zarf_kabul(veri) == (True, False)


def test_eski_zarfta_dokum_null_olamaz():
    _zarf_gecersiz_olmali({**_fixture("zarf", "gecerli_sonuc_var"), "dokum": None})


@pytest.mark.parametrize("ek", [{"istenen": 14}, {"istenen": 0}, {"gecersiz": 1}, {"tam": 0, "yapilamayan": 0}], ids=str)
def test_dokum_toplami_tutar(ek):
    """Toplama JSON Şemada yazılamaz: model denetler."""
    veri = _fixture("zarf", "gecerli_toplu")
    veri["dokum"].update(ek)
    assert _zarf_kabul(veri) == (True, False)


@pytest.mark.parametrize("yol", [("belge_sirasi",), ("adaylar", "belge_sirasi")], ids=".".join)
def test_belge_sirasi_belgeler_icinde(yol):
    """İki dizinin karşılaştırması JSON Şemada yazılamaz: model denetler."""
    hazirla = _ic_alan("gecerli_toplu", "sonuclar", 2, *yol)
    _zarf_gecerli_olmali(hazirla(1), "belgelerde olan yer")
    assert _zarf_kabul(hazirla(2)) == (True, False)


TOPLU_ZARFLARI = ("gecerli_toplu", "gecerli_toplu_erisilemedi", "gecerli_toplu_kayit_gelmedi", "gecerli_toplu_kurum_belgesi")


def test_dokum_basta_kalanlar_sonda_yazilir():
    for ad in TOPLU_ZARFLARI:
        cikti = Zarf.model_validate(_fixture("zarf", ad)).model_dump(mode="json")
        assert (list(cikti)[0], list(cikti)[-1]) == ("dokum", "kalanlar"), ad
    # Yapılacak iş kalmadı: null yazılır, alanın yokluğuyla karışmaz.
    veri = {**_yarimsiz(_fixture("zarf", "gecerli_toplu"), tam=8, yarim=0, yapilamayan=0), "kalanlar": None}
    _zarf_gecerli_olmali(veri, "kalanlar null")
    assert Zarf.model_validate(veri).model_dump(mode="json")["kalanlar"] is None


def test_eski_zarflarda_toplu_alanlari_yazilmaz():
    for ad in sorted(BEKLENEN_GECERLI_ZARF.difference(TOPLU_ZARFLARI)):
        cikti = Zarf.model_validate(_fixture("zarf", ad)).model_dump(mode="json")
        assert not {"dokum", "kalanlar"} & set(cikti), ad


def test_tarihce_kaydinin_gazetesi_istege_baglidir():
    """İptal kararının Resmî Gazete'si notta yazmıyorsa alan hiç yoktur: null yazılmaz ve kabul edilmez."""
    veri = _fixture("zarf", "gecerli_tarihce")
    kayitlar = veri["sonuclar"][0]["kayitlar"]
    cikti = Zarf.model_validate(veri).model_dump(mode="json")["sonuclar"][0]["kayitlar"]
    assert [k.get("resmi_gazete", "yok") for k in cikti] == [k.get("resmi_gazete", "yok") for k in kayitlar]
    assert {"gun": "2012-05-05", "sayi": None} in [k.get("resmi_gazete") for k in cikti]
    dolu = next(k for k in kayitlar if "resmi_gazete" in k)
    dolu["resmi_gazete"] = {"gun": "2012-05-05", "sayi": "28283"}
    _zarf_gecerli_olmali(veri, "gazetenin sayısı")
    for bozuk in (None, {"gun": None, "sayi": None}, {"gun": "2012-05-05"}):
        dolu["resmi_gazete"] = bozuk
        _zarf_gecersiz_olmali(veri)


def test_tarihcenin_onceki_madde_metni_istege_baglidir():
    """Maddenin önceki bütünü elde yoksa alan hiç yoktur: null yazılmaz ve kabul edilmez."""
    veri = _fixture("zarf", "gecerli_tarihce")
    degisiklik = veri["sonuclar"][0]["kayitlar"][0]["degisiklikler"][0]
    degisiklik["onceki_madde_metni"] = "Uydurma eski metin."
    _zarf_gecerli_olmali(veri, "önceki madde metni")
    cikti = Zarf.model_validate(veri).model_dump(mode="json")["sonuclar"][0]["kayitlar"][0]["degisiklikler"]
    assert [d.get("onceki_madde_metni", "yok") for d in cikti] == ["Uydurma eski metin.", *["yok"] * (len(cikti) - 1)]
    degisiklik["onceki_madde_metni"] = None
    _zarf_gecersiz_olmali(veri)


def test_kurum_belgesi_is_kaydidir_aday_degildir():
    """Kurum belgesi işin kendi kaydı olabilir, atıf adayı olamaz: aday yalnız karar ve mevzuattır."""
    veri = _fixture("zarf", "gecerli_toplu_kurum_belgesi")
    _zarf_gecerli_olmali(veri)
    adayli = _fixture("zarf", "gecerli_toplu")
    adayli["sonuclar"][1]["adaylar"]["kayitlar"] = [veri["sonuclar"][0]["kayitlar"][0]]
    _zarf_gecersiz_olmali(adayli, "aday kurum belgesi")


def test_toplu_eksik_uyarisi_kayitli():
    assert "toplu_eksik" in zr.BILINEN_UYARILAR
    assert "toplu_eksik" in _sema_yolu(("$defs", "Uyarilar", "examples"))[0]


def test_satir_sayaci_uyarilari_kayitli():
    assert "satir_sayaci_uyusmuyor" in zr.BILINEN_UYARILAR
    assert "satir_sayaci_uyusmuyor" in _sema_yolu(("$defs", "Uyarilar", "examples"))[0]
    assert "okunamayan_satir/" in zr.BILINEN_UYARI_ONEKLERI
    assert "okunamayan_satir/" in _sema_yolu(("$defs", "Uyarilar", "x-bilinen-onekler"))


# --- Python modelinin gevşekliği (son inceleme 4/5 M-6): zod ve JSON Schema'yla aynı sıkılık -------------


def test_ic_ice_madde_dugumunde_tip_zorunlu():
    """`MaddeDugumu.cocuklar[i]` içinde `tip` yoksa JSON Schema ve zod reddeder; pydantic'in varsayılanı kabul ediyordu."""
    veri = _fixture("zarf", "gecerli_karisik_tipler")
    agac = next(s for s in veri["sonuclar"] if s["tip"] == "madde_dugumu")
    _zarf_gecerli_olmali(veri, "taban")
    del agac["cocuklar"][0]["tip"]
    _zarf_gecersiz_olmali(veri, "madde düğümü çocuğunda tip yok")


def test_uyum_isaretcisinde_tip_zorunlu():
    veri = _fixture("zarf", "gecerli_uyum")
    isaretci = veri["sonuclar"][0]["isaretciler"][0]
    _zarf_gecerli_olmali(veri, "taban")
    del isaretci["tip"]
    _zarf_gecersiz_olmali(veri, "uyum işaretçisinde tip yok")


@pytest.mark.parametrize(
    ("model", "tip"),
    [(Kunye, "karar"), (MevzuatKunye, "mevzuat"), (RGKalemi, "rg"), (KurumBelgesi, "kurum_belgesi"), (MaddeDugumu, "madde_dugumu"), (DogrulamaSonucu, "dogrulama"), (SaglikSonucu, "saglik"), (UyumSonucu, "uyum"), (KarsiTezSonucu, "karsi_tez"), (HesapSonucu, "hesap"), (TopluIs, "toplu_is"), (ResmiVeri, "resmi_veri")],
)
def test_tip_modelde_zorunlu_hem_ham_dogrulamada_hem_kurucuda(model, tip):
    """`tip` varsayılansız zorunlu alandır: `model_validate` da kurucu da onsuz reddeder (JSON Schema ve zod gibi); adaptörler `tip`'i açıkça yazar."""
    sonuclar = [s for ad in ("gecerli_karisik_tipler", "gecerli_uyum", "gecerli_karsi_tez", "gecerli_hesap", "gecerli_kurum_belgesi", "gecerli_toplu", "gecerli_resmi_veri") for s in _fixture("zarf", ad)["sonuclar"]]
    ornek = next(s for s in sonuclar if s["tip"] == tip)
    assert model.model_validate(ornek).tip == tip
    assert model(**ornek).tip == tip
    tipsiz = {k: v for k, v in ornek.items() if k != "tip"}
    with pytest.raises(ValidationError):
        model.model_validate(tipsiz)
    with pytest.raises(ValidationError):
        model(**tipsiz)
    assert model.model_fields["tip"].is_required()


@pytest.mark.parametrize("deger", [1, 1.0, "true", 0, "evet"])
def test_literal_true_alanlari_tamsayiyi_kabul_etmez(deger):
    """`dogrulanmamis` ve `dogrulanmadi` yalnız JSON `true` kabul eder; `1` Python'da `True == 1` olduğundan gevşekçe geçiyordu."""
    veri = _fixture("zarf", "gecerli_uyum")
    veri["sonuclar"][0]["isaretciler"][0]["dogrulanmamis"] = deger
    _zarf_gecersiz_olmali(veri, f"dogrulanmamis={deger!r}")
    veri = _fixture("zarf", "gecerli_uyum")
    veri["sonuclar"][0]["sema_isaretleri"][1]["dogrulanmadi"] = deger
    _zarf_gecersiz_olmali(veri, f"dogrulanmadi={deger!r}")

