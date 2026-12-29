"""`tr://` adresleri için iki dilde ortak örnekler (Task 13): `hukuk_tr/truri.py` ile `contract/fixtures/tr-uri/ornekler.json`.

Aynı dosyayı TS tarafı `gateway/test/tr-uri.test.ts` okur (`gateway/src/tr-uri.ts`). Tek kaynak `contract/tr-uri.md`
belgesidir; belgeyle çelişki varsa belge geçerlidir. Python'da ayrıştırıcı yoktur (`truri.py` yalnız üretir): geçerli ve
geçersiz adresleri bu dosyadaki, belgenin biçimsel dilbilgisinden (ABNF) yazılmış BAĞIMSIZ bir doğrulayıcı sınar.
Böylece örnek dosyasının kendisi de belgeye karşı denetlenmiş olur (TS ayrıştırıcısının yanlışını Python ile aynı yanlışın
örtmesi engellenir).

`parcalar` alanı yalnız TS beklentisidir; burada okunmaz.
"""

import json
import re
from datetime import date
from pathlib import Path
from typing import Any

import pytest

from hukuk_tr.truri import aym_uri, kanun_uri, karar_uri, mulga_uri, rg_uri, slug

KOK = Path(__file__).resolve().parents[2]
BELGE = (KOK / "contract" / "tr-uri.md").read_text(encoding="utf-8")
ORNEKLER: dict[str, Any] = json.loads((KOK / "contract" / "fixtures" / "tr-uri" / "ornekler.json").read_text(encoding="utf-8"))

# --- belgenin biçimsel dilbilgisinden (bağımsız) doğrulayıcı -----------------------------------------

_SAYI = r"[0-9]+"
_YIL = r"[0-9]{4}"
_SLUG = r"[a-z0-9]+(?:-[a-z0-9]+)*"
_NUMARA = rf"{_YIL}-{_SAYI}"
_MADDE = rf"(?:(?:ek|gecici|muvakkat|mukerrer|ek-gecici)-)?m{_SAYI}(?:-[a-z]+)?"
_KANUN = re.compile(rf"kanun/{_SAYI}(?:/{_MADDE}(?:/f{_SAYI}(?:/b-{_SLUG})?)?)?")
_RG = re.compile(rf"rg/(?P<yil>{_YIL})-(?P<ay>[0-9]{{2}})-(?P<gun>[0-9]{{2}})(?:/M(?P<muk>{_SAYI}))?/{_SAYI}(?:/ek[1-9][0-9]{{0,2}})?(?:/b(?:[2-9]|[1-9][0-9]+))?")
_KARAR = re.compile(rf"(?:yargitay|danistay|yerel|istinaf)/{_SLUG}/{_NUMARA}/{_NUMARA}")
_AYM = re.compile(rf"aym/(?:norm|bireysel)/{_NUMARA}")


def asama1_gecerli_mi(uri: str) -> bool:
    """`uri`, belgenin Aşama 1 dilbilgisine uyan kanonik bir adres mi? (Büyük/küçük harfe duyarlı; sondaki `/`, sorgu, parça yok.)"""
    if not isinstance(uri, str) or not uri.startswith("tr://"):
        return False
    govde = uri[len("tr://") :]
    if _KANUN.fullmatch(govde) or _KARAR.fullmatch(govde) or _AYM.fullmatch(govde):
        return True
    eslesme = _RG.fullmatch(govde)
    if eslesme is None:
        return False
    if eslesme["muk"] is not None and int(eslesme["muk"]) < 1:  # `/M<n>`: n >= 1
        return False
    try:
        date(int(eslesme["yil"]), int(eslesme["ay"]), int(eslesme["gun"]))  # takvimde var olan gün
    except ValueError:
        return False
    return True


# --- belge tabloları -----------------------------------------------------------------------------


def _tablo(baslik_satiri: str) -> list[list[str]]:
    satirlar = [s.strip() for s in BELGE.splitlines()]
    i = satirlar.index(baslik_satiri)
    sonuc: list[list[str]] = []
    for satir in satirlar[i + 2 :]:
        if not satir.startswith("|"):
            break
        sonuc.append([h.strip() for h in satir.strip().strip("|").split("|")])
    return sonuc


def _belge_ornek_adresleri() -> list[str]:
    blok = BELGE[BELGE.index("### Örnekler") :].split("```")[1]
    return [s.strip() for s in blok.splitlines() if s.strip().startswith("tr://")]


def _kimlik(o: dict[str, Any]) -> str:
    return json.dumps(o, ensure_ascii=True)[:90]


# --- dosyanın kendisi ----------------------------------------------------------------------------


def test_ornek_dosyasi_beklenen_bolumleri_icerir():
    beklenen = {
        "aciklama",
        "slug",
        "kanun",
        "rg",
        "karar",
        "aym",
        "gecerli_uriler",
        "gecersiz_uriler",
        "gecerli_asama2",
        "gecersiz_asama2",
    }
    assert set(ORNEKLER) == beklenen
    assert len(ORNEKLER["slug"]) >= 60
    assert len(ORNEKLER["kanun"]) >= 25
    assert len(ORNEKLER["rg"]) >= 8
    assert len(ORNEKLER["karar"]) >= 30
    assert len(ORNEKLER["gecerli_uriler"]) >= 18
    assert len(ORNEKLER["gecersiz_uriler"]) >= 60


def test_ortak_ornekler_belgedeki_slug_ve_katlama_tablolarini_kapsar():
    ortak = {o["girdi"]: o["slug"] for o in ORNEKLER["slug"]}
    for girdi_hucresi, slug_hucresi in _tablo("| Girdi | Slug |"):
        assert ortak.get(girdi_hucresi.strip("`")) == slug_hucresi.strip("`"), girdi_hucresi
    katlama = _tablo("| Girdi | Çıktı |")
    assert len(katlama) >= 9
    for girdi_hucresi, cikti_hucresi in katlama:
        for harf in re.findall(r"`([^`]+)`", girdi_hucresi):
            assert ortak.get(harf) == cikti_hucresi.strip("`"), harf


def test_belgedeki_ornek_adresler_ortak_ornekte_ve_dilbilgisine_uygun():
    gecerli = {o["uri"] for o in ORNEKLER["gecerli_uriler"]}
    adresler = _belge_ornek_adresleri()
    assert len(adresler) >= 12
    for adres in adresler:
        assert adres in gecerli, adres
        assert asama1_gecerli_mi(adres), adres


# --- Python üreticileri ortak örneklere uyar ---------------------------------------------------


@pytest.mark.parametrize("o", ORNEKLER["slug"], ids=[_kimlik(o) for o in ORNEKLER["slug"]])
def test_slug_ortak_ornekler(o):
    assert slug(o["girdi"]) == o["slug"]


@pytest.mark.parametrize("o", ORNEKLER["karar"], ids=[_kimlik(o) for o in ORNEKLER["karar"]])
def test_karar_uri_ortak_ornekler(o):
    assert karar_uri(o["tur"], o["birim"], o["esas_no"], o["karar_no"]) == o["uri"]


@pytest.mark.parametrize("o", ORNEKLER["kanun"], ids=[_kimlik(o) for o in ORNEKLER["kanun"]])
def test_kanun_uri_ortak_ornekler(o):
    if o.get("hata"):
        assert o["uri"] is None
        with pytest.raises(ValueError):
            kanun_uri(o["no"], o["madde"])
    else:
        assert kanun_uri(o["no"], o["madde"]) == o["uri"]


@pytest.mark.parametrize("o", ORNEKLER["kanun"], ids=[_kimlik(o) for o in ORNEKLER["kanun"]])
def test_mulga_uri_kanun_uri_ile_ayni_kurallar(o):
    """F5: numara ve madde kuralları aynıdır; yalnız tür sözcüğü değişir (TS `mevzuatUri("mulga", …)`)."""
    if o.get("hata"):
        with pytest.raises(ValueError):
            mulga_uri(o["no"], o["madde"])
    else:
        assert mulga_uri(o["no"], o["madde"]) == o["uri"].replace("tr://kanun/", "tr://mulga/")


def test_mulga_adresleri_ortak_ornekte_python_ureticisiyle_ayni():
    gecerli = {o["uri"] for o in ORNEKLER["gecerli_asama2"] if o["tur"] == "mulga"}
    assert gecerli == {mulga_uri("818"), mulga_uri("818", "125"), mulga_uri("1475", "13/A"), mulga_uri("506", "geçici 20")}


@pytest.mark.parametrize("o", ORNEKLER["rg"], ids=[_kimlik(o) for o in ORNEKLER["rg"]])
def test_rg_uri_ortak_ornekler(o):
    gun = date.fromisoformat(o["tarih"])
    if o.get("hata"):
        assert o["uri"] is None
        with pytest.raises(ValueError):
            rg_uri(gun, o["mukerrer"], o["sira"], o.get("bolum"), o.get("ek"))
    else:
        assert rg_uri(gun, o["mukerrer"], o["sira"], o.get("bolum"), o.get("ek")) == o["uri"]


@pytest.mark.parametrize("o", ORNEKLER["aym"], ids=[_kimlik(o) for o in ORNEKLER["aym"]])
def test_aym_uri_ortak_ornekler(o):
    assert aym_uri(o["tip"], o["no"]) == o["uri"]


# --- dilbilgisi (bağımsız doğrulayıcı) ----------------------------------------------------------


def test_uretilen_her_adres_dilbilgisine_uyar():
    uretilen = [o["uri"] for ad in ("kanun", "rg", "karar", "aym") for o in ORNEKLER[ad] if o["uri"] is not None]
    assert len(uretilen) > 40
    for uri in uretilen:
        assert asama1_gecerli_mi(uri), uri


def test_gecerli_uriler_dilbilgisine_uyar():
    for o in ORNEKLER["gecerli_uriler"]:
        assert asama1_gecerli_mi(o["uri"]), o["uri"]


def test_gecersiz_uriler_dilbilgisine_uymaz():
    for o in ORNEKLER["gecersiz_uriler"]:
        assert not asama1_gecerli_mi(o["uri"]), f"{o['uri']!r}: {o['neden']}"


def test_asama2_adresleri_asama1_dilbilgisine_uymaz():
    for o in ORNEKLER["gecerli_asama2"] + ORNEKLER["gecersiz_asama2"]:
        assert o["uri"].startswith("tr://")
        assert not asama1_gecerli_mi(o["uri"]), o["uri"]
    turler = {o["tur"] for o in ORNEKLER["gecerli_asama2"]}
    assert turler == {"khk", "cbk", "yonetmelik", "teblig", "mulga", "kurul"}
