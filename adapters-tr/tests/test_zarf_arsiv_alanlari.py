"""Arşiv temeli Görev 12a: zarfın arşiv alanları ve uyarı kayıtları (Python aynası).

`gateway/test/arsiv/zarf-alanlari.test.ts` ile aynı örnekleri hem JSON Schema'ya hem pydantic'e karşı doğrular. `Kunye`, `MevzuatKunye` ve `RGKalemi` isteğe bağlı
altı alan taşır (`kaynak_kolu`, `alinma_zamani`, `arsiv_skoru`, `tamlik`, `resmi_link_turu`, `dogrulama_kaynagi`); uyarı kayıtları gateway ve şemayla birebir aynıdır.
"""

import copy
import json
import re
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator
from pydantic import ValidationError
from referencing import Registry
from referencing.jsonschema import DRAFT202012

from hukuk_tr import zarf as zr
from hukuk_tr.zarf import Kunye, MevzuatKunye, RGKalemi, Zarf

KOK = Path(__file__).resolve().parents[2]
SEMA_YOLU = KOK / "contract" / "schemas" / "zarf.schema.json"
SEMA = json.loads(SEMA_YOLU.read_text(encoding="utf-8"))
ALANLAR = ("kaynak_kolu", "alinma_zamani", "arsiv_skoru", "tamlik", "resmi_link_turu", "dogrulama_kaynagi")

KAYIT = Registry().with_resources([(SEMA["$id"], DRAFT202012.create_resource(SEMA))])
DOGRULAYICI = Draft202012Validator(SEMA, registry=KAYIT, format_checker=Draft202012Validator.FORMAT_CHECKER)

ARSIV_ALANLARI = {
    "kaynak_kolu": "arsiv_soguk",
    "alinma_zamani": "2026-12-20T09:00:00.000+03:00",
    "arsiv_skoru": 0.0327,
    "tamlik": "tam",
    "resmi_link_turu": "arama_sayfasi",
    "dogrulama_kaynagi": "arsiv",
}
AYRILMIS = {"validity_signal": None, "bayatlik": None, "consensus_signal": None}


def _karar(**ozel):
    return {
        "tip": "karar",
        "kaynak": "korpus",
        "kimlik": "korpus:yargitay:1038874300",
        "tur": "YARGITAY",
        "mahkeme": "Yargıtay",
        "daire": "3. Hukuk Dairesi",
        "esas_no": "2023/100",
        "karar_no": "2024/200",
        "karar_tarihi": "2024-03-15",
        "resmi_link": "https://mevzuat.adalet.gov.tr/ictihat",
        "tr_uri": "tr://yargitay/3-hukuk-dairesi/2023-100/2024-200",
        "ilk_derece_kaynagi": None,
        "alt_mahkeme": None,
        "es_kimlikler": [],
        **AYRILMIS,
        **ozel,
    }


def _mevzuat(**ozel):
    return {
        "tip": "mevzuat",
        "kaynak": "mevzuat_gov",
        "kimlik": "mevzuat_gov:kanun.5.6098",
        "mevzuat_no": "6098",
        "ad": "Türk Borçlar Kanunu",
        "tur": "Kanun",
        "tertip": "5",
        "rg_tarihi": "2011-02-04",
        "rg_sayisi": "27836",
        "gerekce_id": None,
        "resmi_link": "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6098",
        "tr_uri": "tr://kanun/6098",
        **AYRILMIS,
        **ozel,
    }


def _rg(**ozel):
    return {
        "tip": "rg",
        "kaynak": "resmi_gazete",
        "kimlik": "resmi_gazete:2026-12-19:1",
        "tarih": "2026-12-19",
        "mukerrer": None,
        "sira": 1,
        "baslik": "Kanun",
        "url": "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219.htm",
        "bicim": "htm",
        "resmi_link": "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219.htm",
        "tr_uri": "tr://rg/2026-12-19/1",
        **AYRILMIS,
        **ozel,
    }


def _zarf(sonuclar):
    return {
        "durum": "sonuc_var",
        "sebep": None,
        "uyari": [],
        "kaynak": "arsiv",
        "kaynaklar_durumu": [{"kaynak": "arsiv", "durum": "tamam", "sebep": None, "toplam": len(sonuclar)}],
        "sorgu": {"metin": "kira"},
        "sorgu_yorumu": {"terimler": None, "maddeler": None, "notlar": []},
        "toplam": len(sonuclar),
        "kapsam_notu": None,
        "sonuclar": sonuclar,
        "belgeler": [],
        "agent_action_hint": "auto_proceed",
        "olcum_zamani": "2026-12-20T10:00:00+03:00",
        **AYRILMIS,
    }


def _sema_ok(veri) -> bool:
    return DOGRULAYICI.is_valid(veri)


def _model_ok(veri) -> bool:
    try:
        Zarf.model_validate(veri)
    except ValidationError:
        return False
    return True


@pytest.mark.parametrize(
    "kunye",
    [
        _karar(**ARSIV_ALANLARI),
        _mevzuat(**{**ARSIV_ALANLARI, "kaynak_kolu": "arsiv_tohum", "resmi_link_turu": "belge", "tamlik": "kismi"}),
        _rg(**{**ARSIV_ALANLARI, "kaynak_kolu": "arsiv_sicak", "tamlik": "kismi"}),
    ],
    ids=["karar", "mevzuat", "rg"],
)
def test_zarf_semasi_yeni_alanlarla_gecerli(kunye):
    zarf = _zarf([kunye])
    assert _sema_ok(zarf), next(iter(DOGRULAYICI.iter_errors(zarf)), None)
    assert _model_ok(zarf)
    model = Zarf.model_validate(zarf).sonuclar[0]
    for alan in ALANLAR:
        assert getattr(model, alan) == kunye[alan], alan


@pytest.mark.parametrize("kunye", [_karar(), _mevzuat(), _rg()], ids=["karar", "mevzuat", "rg"])
def test_alanlar_istege_bagli_ve_null_olabilir(kunye):
    # Yok: eski içerik değişmeden geçerli. Null: Python çıktısı boş (None) arşiv alanını HİÇ yazmaz (`_bos_arsiv_alanlarini_yazma`); null yine de geçerlidir (şema ve zod başka kaynaktan gelen null'u kabul eder).
    for veri in (kunye, {**kunye, **{a: None for a in ALANLAR}}):
        zarf = _zarf([veri])
        assert _sema_ok(zarf), next(iter(DOGRULAYICI.iter_errors(zarf)), None)
        assert _model_ok(zarf)


GECERSIZ = [
    ("kaynak_kolu", "bilinmeyen"),
    ("kaynak_kolu", ""),
    ("alinma_zamani", "2026-12-20T09:00:00Z"),
    ("alinma_zamani", "dün"),
    ("arsiv_skoru", -0.1),
    ("arsiv_skoru", "0.5"),
    ("tamlik", "yarim"),
    ("resmi_link_turu", "link"),
    ("dogrulama_kaynagi", "baska"),
]


@pytest.mark.parametrize("uretici", [_karar, _mevzuat, _rg], ids=["karar", "mevzuat", "rg"])
@pytest.mark.parametrize(("alan", "deger"), GECERSIZ)
def test_gecersiz_arsiv_alanlari_reddedilir(uretici, alan, deger):
    zarf = _zarf([uretici(**{alan: deger})])
    assert not _sema_ok(zarf), f"şema kabul etti {alan}={deger!r}"
    assert not _model_ok(zarf), f"pydantic kabul etti {alan}={deger!r}"


def test_sonraki_bolum_yalniz_rg_kaleminde_tr_adresi():
    adres = "tr://rg/2026-12-19/1/b2"
    for kunye, gecerli in (
        (_rg(sonraki_bolum=adres), True),
        (_rg(sonraki_bolum=None), True),
        (_rg(sonraki_bolum="https://www.resmigazete.gov.tr/x"), False),
        (_rg(sonraki_bolum=2), False),
        (_karar(sonraki_bolum=adres), False),
    ):
        assert (_sema_ok(_zarf([kunye])), _model_ok(_zarf([kunye]))) == (gecerli, gecerli), kunye
    # Dolu alan yazılır, boş alan çıktıya hiç yazılmaz (kalemin eski çıktısı değişmez).
    assert RGKalemi.model_validate(_rg(sonraki_bolum=adres)).model_dump(mode="json")["sonraki_bolum"] == adres
    assert "sonraki_bolum" not in RGKalemi.model_validate(_rg()).model_dump(mode="json")


def test_bilinmeyen_kunye_alani_reddedilir():
    zarf = _zarf([_karar(arsiv_kolu="x")])
    assert not _sema_ok(zarf)
    assert not _model_ok(zarf)


def test_enum_kumeleri_sema_ve_model_ayni():
    tanim = SEMA["$defs"]
    assert tuple(tanim["KaynakKolu"]["enum"]) == zr.KAYNAK_KOLLARI
    assert tuple(tanim["Tamlik"]["enum"]) == zr.TAMLIKLAR
    assert tuple(tanim["ResmiLinkTuru"]["enum"]) == zr.RESMI_LINK_TURLERI
    assert tuple(tanim["KunyeDogrulamaKaynagi"]["enum"]) == zr.KUNYE_DOGRULAMA_KAYNAKLARI
    for model, ad in ((Kunye, "Kunye"), (MevzuatKunye, "MevzuatKunye"), (RGKalemi, "RGKalemi")):
        for alan in ALANLAR:
            assert alan in model.model_fields, f"{ad}.{alan}"
            assert alan in tanim[ad]["properties"], f"şema {ad}.{alan}"
            assert alan not in tanim[ad]["required"], f"şema {ad}.{alan} zorunlu olmamalı"


def test_uyari_kayitlari_gateway_ve_sema_ile_ayni():
    tanim = SEMA["$defs"]
    assert tuple(tanim["Uyarilar"]["examples"][0]) == zr.BILINEN_UYARILAR
    assert tuple(tanim["Uyarilar"]["x-bilinen-onekler"]) == zr.BILINEN_UYARI_ONEKLERI
    for ad in ("bayat_veri", "sicak_tavan", "takip_kaynak_kapali", "tavan_denetimi_yapilamadi"):
        assert ad in zr.BILINEN_UYARILAR, ad
    for onek in ("arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/"):
        assert onek in zr.BILINEN_UYARI_ONEKLERI, onek

    # Gateway tarafındaki aynı kayıtlar (tipler.ts) ve arşiv kolunun ürettiği 14 uyarı (ara.ts): metin olarak okunur, böylece Node çalıştırılmaz.
    tipler = (KOK / "gateway" / "src" / "tipler.ts").read_text(encoding="utf-8")
    blok = re.search(r"export const BILINEN_UYARILAR = \[(.*?)\] as const;", tipler, re.S)
    assert blok is not None
    assert tuple(re.findall(r'^\s*"([^"]+)",', blok.group(1), re.M)) == zr.BILINEN_UYARILAR
    onek_blok = re.search(r"export const BILINEN_UYARI_ONEKLERI = \[(.*?)\] as const;", tipler, re.S)
    assert onek_blok is not None
    assert tuple(re.findall(r'^\s*"([^"]+)",', onek_blok.group(1), re.M)) == zr.BILINEN_UYARI_ONEKLERI

    ara = (KOK / "gateway" / "src" / "arsiv" / "ara.ts").read_text(encoding="utf-8")
    oneks = re.search(r"export const ARSIV_KOLU_UYARI_ONEKLERI = \[(.*?)\] as const;", ara, re.S)
    assert oneks is not None
    assert tuple(re.findall(r'"([^"]+)"', oneks.group(1))) == tuple(o for o in zr.BILINEN_UYARI_ONEKLERI if o.startswith("arsiv_kolu_"))


def test_python_cikti_bos_arsiv_alanlarini_yazmaz_dolu_alani_yazar_ve_sema_kabul_eder():
    # Python adaptörleri yeni alanları doldurmaz: boş (None) alanlar çıktıya YAZILMAZ (mevcut sabit çıktılar ve `additionalProperties: false` olan gömülü künyeler değişmez);
    # dolu alan yazılır ve şema kabul eder. Şema `null`ı da kabul eder (gateway/zod `nullable`: aşağıdaki girdi gidiş-dönüşü).
    kunye = Kunye.model_validate(_karar())
    dokum = kunye.model_dump(mode="json")
    for alan in ALANLAR:
        assert alan not in dokum, alan
    assert _sema_ok(_zarf([dokum]))
    dolu = Kunye.model_validate({**_karar(), "kaynak_kolu": "arsiv_soguk", "tamlik": "tam", "arsiv_skoru": 0.5}).model_dump(mode="json")
    assert (dolu["kaynak_kolu"], dolu["tamlik"], dolu["arsiv_skoru"]) == ("arsiv_soguk", "tam", 0.5)
    assert all(alan not in dolu for alan in ("alinma_zamani", "resmi_link_turu", "dogrulama_kaynagi"))
    assert _sema_ok(_zarf([dolu]))
    # null girdi (başka bir uçtan gelen JSON) geçerlidir ve çıktıda yok sayılır.
    nulllu = {**_karar(), **{alan: None for alan in ALANLAR}}
    assert Kunye.model_validate(nulllu).model_dump(mode="json") == dokum
    assert _sema_ok(_zarf([nulllu]))
    assert copy.deepcopy(dokum) == dokum


# --- Görev 12b: eşleşen maddeler ve doğrulama kaynağı (gateway/test/arsiv/zarf-alanlari.test.ts aynası) -----------------------------

MADDE = {"madde_no": "5", "tr_uri": "tr://kanun/6098/m5", "alinti": "Kiracı kira bedelini ödemekle yükümlüdür.", "skor": 0.0327}


def _dogrulama(**ozel):
    return {
        "tip": "dogrulama",
        "atif": {"tur": "karar", "mahkeme": "Yargıtay", "daire": "3. Hukuk Dairesi", "esas_no": "2023/100", "karar_no": "2024/200"},
        "var": True,
        "kunye_eslesir": True,
        "alinti_eslesir": "bilinmiyor",
        "yururlukte": "bilinmiyor",
        "hata_kodu": None,
        "resmi_link": None,
        **AYRILMIS,
        **ozel,
    }


@pytest.mark.parametrize("maddeler", [[MADDE], [{**MADDE, "tr_uri": None, "madde_no": "gecici_1"}], [], None])
def test_eslesen_maddeler_sema_ve_model_kabul_eder(maddeler):
    zarf = _zarf([_mevzuat(eslesen_maddeler=maddeler)])
    assert _sema_ok(zarf), next(iter(DOGRULAYICI.iter_errors(zarf)), None)
    assert _model_ok(zarf)
    sonuc = Zarf.model_validate(zarf).model_dump(mode="json")["sonuclar"][0]
    if maddeler is None:
        assert "eslesen_maddeler" not in sonuc  # boş alan çıktıya yazılmaz (geriye uyum)
    else:
        assert sonuc["eslesen_maddeler"] == maddeler


def test_eslesen_maddeler_zorunlu_degil():
    zarf = _zarf([_mevzuat()])
    assert _sema_ok(zarf)
    assert _model_ok(zarf)
    assert "eslesen_maddeler" not in SEMA["$defs"]["MevzuatKunye"]["required"]
    assert "eslesen_maddeler" in MevzuatKunye.model_fields
    assert "eslesen_maddeler" not in Zarf.model_validate(zarf).model_dump(mode="json")["sonuclar"][0]


@pytest.mark.parametrize(
    "maddeler",
    [
        [{**MADDE, "skor": -1}],
        [{**MADDE, "skor": "1"}],
        [{**MADDE, "madde_no": 5}],
        [{**MADDE, "tr_uri": "https://ornek.test"}],
        [{**MADDE, "alinti": None}],
        [{**MADDE, "fazla": 1}],
        [{"madde_no": "5", "alinti": "x", "skor": 1}],
        "5",
    ],
)
def test_eslesen_maddeler_gecersiz_reddedilir(maddeler):
    zarf = _zarf([_mevzuat(eslesen_maddeler=maddeler)])
    assert not _sema_ok(zarf)
    assert not _model_ok(zarf)


@pytest.mark.parametrize("uretici", [_karar, _rg], ids=["karar", "rg"])
def test_eslesen_maddeler_yalniz_mevzuat_kunyesinde(uretici):
    zarf = _zarf([uretici(eslesen_maddeler=[MADDE])])
    assert not _sema_ok(zarf)
    assert not _model_ok(zarf)


@pytest.mark.parametrize("deger", ["canli", "arsiv", None])
def test_dogrulama_kaynagi_dogrulama_sonucunda_kabul(deger):
    zarf = _zarf([_dogrulama(dogrulama_kaynagi=deger)])
    assert _sema_ok(zarf), next(iter(DOGRULAYICI.iter_errors(zarf)), None)
    assert _model_ok(zarf)
    sonuc = Zarf.model_validate(zarf).model_dump(mode="json")["sonuclar"][0]
    if deger is None:
        assert "dogrulama_kaynagi" not in sonuc
    else:
        assert sonuc["dogrulama_kaynagi"] == deger


def test_dogrulama_kaynagi_zorunlu_degil():
    zarf = _zarf([_dogrulama()])
    assert _sema_ok(zarf)
    assert _model_ok(zarf)
    assert "dogrulama_kaynagi" not in SEMA["$defs"]["DogrulamaSonucu"]["required"]
    assert "dogrulama_kaynagi" not in Zarf.model_validate(zarf).model_dump(mode="json")["sonuclar"][0]


@pytest.mark.parametrize("deger", ["baska", "", 1, True])
def test_dogrulama_kaynagi_gecersiz_reddedilir(deger):
    zarf = _zarf([_dogrulama(dogrulama_kaynagi=deger)])
    assert not _sema_ok(zarf)
    assert not _model_ok(zarf)


# --- Görev 13: kaynak_saglik arşiv bölümü ------------------------------------------------------------------------------------------------------

ARSIV_BOLUMU = {
    "sicak_parca": 215000,
    "soguk_kunye": 11000000,
    "vektor_bekleyen": 12,
    "dlq": 0,
    "gece_vektor": {"imlec": 42, "hata_sayaci": 3, "atlanan": 1},
    "ice_aktarma": {"durum": "tamam", "dosya": 30, "kunye": 900, "guncelleme": "2026-12-21T04:00:00.000+03:00"},
    "tohum": None,
    "takip": {
        "son_gun": "2026-12-20",
        "son_ozet": {"zaman": "2026-12-21T01:00:00.000Z", "gun_ilk": "2026-12-20", "gun_son": "2026-12-20", "istek": 12, "guncellenen": 3, "tazelenen": 2, "bekleyen": 2, "uyarilar": {"takip_ogen_atlandi": 1}},
        "bekleyen": 2,
        "hatalar": {"sayac": 2, "atlanan": 1, "bulunamayan": 0, "kesilen": 0},
        "gunler_yok": ["2026-12-18"],
    },
    "kota": {
        "vektor_saklanan": {"kullanilan": 1000, "tavan": 290000},
        "d1_yazilan_satir": {"kullanilan": 5000, "tavan": 45000000},
        "vektor_sorgu_gunluk": {"kullanilan": 0, "tavan": 9600},
        "r2_bayt": {"kullanilan": 1048576, "tavan": 12884901888},
        "d1_okunan_satir": {"kullanilan": 120000, "tavan": 20000000000},
        "gomme_parca_aylik": {"kullanilan": 3000, "tavan": 1000000},
    },
}


def _saglik(**ozel):
    return {"tip": "saglik", "kaynak": "arsiv", "saglik": "saglikli", "son_kanarya": None, "canli_toplam": None, "payda_notu": None, "arsiv": copy.deepcopy(ARSIV_BOLUMU), **AYRILMIS, **ozel}


def test_arsiv_bolumu_sema_ve_model_kabul_eder_ve_round_trip_ayni_kalir():
    zarf = _zarf([_saglik()])
    assert _sema_ok(zarf), next(iter(DOGRULAYICI.iter_errors(zarf)), None)
    assert _model_ok(zarf)
    assert Zarf.model_validate(zarf).model_dump(mode="json")["sonuclar"][0]["arsiv"] == ARSIV_BOLUMU


@pytest.mark.parametrize("kalem", ["vektor_saklanan", "d1_yazilan_satir", "vektor_sorgu_gunluk", "r2_bayt", "d1_okunan_satir", "gomme_parca_aylik"])
def test_bozuk_kota_kalemi_null_olabilir_kalem_basina(kalem):
    # Bozuk bir kota sayacı aracı düşürmez (Task 13 M-3): o kalem `null` olur, diğerleri aynen kalır; üç şema (zod, JSON Schema, Python modeli) aynı yönde gevşer.
    bolum = _bolum(kota={**ARSIV_BOLUMU["kota"], kalem: None})
    zarf = _zarf([_saglik(arsiv=bolum)])
    assert _sema_ok(zarf), next(iter(DOGRULAYICI.iter_errors(zarf)), None)
    assert _model_ok(zarf)
    assert Zarf.model_validate(zarf).model_dump(mode="json")["sonuclar"][0]["arsiv"] == bolum


def test_arsiv_alani_istege_bagli_kaynak_ogesinde_cikti_yok():
    kaynak_ogesi = _saglik(kaynak="bedesten")
    del kaynak_ogesi["arsiv"]
    for oge in (kaynak_ogesi, _saglik(kaynak="bedesten", arsiv=None)):
        zarf = _zarf([oge])
        assert _sema_ok(zarf), next(iter(DOGRULAYICI.iter_errors(zarf)), None)
        assert _model_ok(zarf)
        assert "arsiv" not in Zarf.model_validate(zarf).model_dump(mode="json")["sonuclar"][0]
    assert "arsiv" not in SEMA["$defs"]["SaglikSonucu"]["required"]


def _bolum(**degisiklik):
    bolum = copy.deepcopy(ARSIV_BOLUMU)
    bolum.update(degisiklik)
    return bolum


@pytest.mark.parametrize(
    "bolum",
    [
        {**_bolum(), "metin": "gizli"},
        {k: v for k, v in ARSIV_BOLUMU.items() if k != "dlq"},
        _bolum(sicak_parca=-1),
        _bolum(dlq=1.5),
        _bolum(soguk_kunye="5"),
        _bolum(kota={"vektor_saklanan": ARSIV_BOLUMU["kota"]["vektor_saklanan"]}),
        _bolum(kota={k: v for k, v in ARSIV_BOLUMU["kota"].items() if k != "d1_okunan_satir"}),
        _bolum(kota={k: v for k, v in ARSIV_BOLUMU["kota"].items() if k != "gomme_parca_aylik"}),
        _bolum(kota={**ARSIV_BOLUMU["kota"], "d1_bilinmeyen_kalem": {"kullanilan": 0, "tavan": 1}}),
        _bolum(kota={**ARSIV_BOLUMU["kota"], "r2_bayt": {"kullanilan": 1, "tavan": 2, "donem_bas": "x"}}),
        _bolum(kota={**ARSIV_BOLUMU["kota"], "r2_bayt": {"kullanilan": 1, "tavan": -2}}),
        _bolum(kota={**ARSIV_BOLUMU["kota"], "r2_bayt": {"kullanilan": -1, "tavan": 2}}),
        _bolum(kota={**ARSIV_BOLUMU["kota"], "r2_bayt": {"kullanilan": None, "tavan": 2}}),
        _bolum(gece_vektor={"imlec": 1, "hata_sayaci": 0}),
        _bolum(tohum={"durum": "tamam", "ic": {"x": 1}}),
        _bolum(takip={**ARSIV_BOLUMU["takip"], "son_ozet": {**ARSIV_BOLUMU["takip"]["son_ozet"], "uyarilar": {"x": -1}}}),
        _bolum(takip={**ARSIV_BOLUMU["takip"], "son_ozet": {**ARSIV_BOLUMU["takip"]["son_ozet"], "tazelenen": -1}}),
    ],
    ids=["ust_alan", "eksik", "negatif", "kesirli", "metin_sayi", "eksik_kota", "eksik_okunan_satir_kalemi", "eksik_gomme_kalemi", "fazla_kota", "kota_olcusu_fazla", "tavan_negatif", "kullanilan_negatif", "kullanilan_null", "gece_eksik", "ic_ice_deger", "uyari_negatif", "tazelenen_negatif"],
)
def test_gecersiz_arsiv_bolumu_reddedilir(bolum):
    zarf = _zarf([_saglik(arsiv=bolum)])
    assert not _sema_ok(zarf)
    assert not _model_ok(zarf)


def test_kota_kalemleri_ve_uyari_oneki_sema_ile_ayni():
    kalemler = ["vektor_saklanan", "d1_yazilan_satir", "vektor_sorgu_gunluk", "r2_bayt", "d1_okunan_satir", "gomme_parca_aylik"]
    kota = SEMA["$defs"]["ArsivSagligi"]["properties"]["kota"]["anyOf"][0]
    assert list(kota["properties"]) == kalemler and kota["required"] == kalemler
    assert list(zr.ArsivKota.model_fields) == kalemler
    assert "kota_yuzde_80:" in zr.BILINEN_UYARI_ONEKLERI
    assert "kota_yuzde_80:" in SEMA["$defs"]["Uyarilar"]["x-bilinen-onekler"]
