r"""İşçi istek gövdesi şemaları (Task 10): `contract/schemas/isci.schema.json` → `islemler.<kaynak>.<islem>`.

Servis her isteği, adaptöre vermeden önce buradaki doğrulayıcıyla denetler; testler de aynı doğrulayıcıyı kullanır
(`tests/bedesten_yardimci.py` buraya yönlenir: kurulum tek yerde). Şemalar `zarf.schema.json` ve
`kaynak-manifest.schema.json` dosyalarına `$ref` verir; bu yüzden dizindeki bütün `*.schema.json` dosyaları `$id`'leriyle
bir kayıt defterine konur (Draft 2020-12).

`pattern` anahtar sözcüğü ECMA-262 anlamıyla uygulanır: JSON Schema desenleri ECMA düzenli ifadesidir ve Python `re` ile iki yerde AYRILIR
(servis gövdeleri bu doğrulayıcıdan geçtiği için, `_ECMA_DOGRULAYICI`, desen `ecma_kalibi` ile çevrilerek derlenir):

- `$` (m bayrağı yok) ECMA'da YALNIZ girdinin sonunda eşleşir; Python'da sondaki bir `\n`'den ÖNCE de eşleşir, yani `^[0-9]{4}/[0-9]+$` desenini
  `"2026/1\n"` geçerdi. Kaçışsız ve sınıf dışı her `$` `\Z`'ye çevrilir.
- `\s`/`\S` (şemalarda KULLANILIR: `sorgu`, `ifade`, `turler[]`/`kaynaklar[]` öğeleri, `^https://\S+$`, `[\s\S]`): ECMA'nın boşluk kümesi Python'unkinden
  farklıdır. Yalnız Python'da boşluk olanlar: U+001C-U+001F ve U+0085; yalnız ECMA'da boşluk olan: U+FEFF. Yani `"\u0085"` ya da `"\x1c"` gövdesi
  kapıda (JS) `\S` desenini geçerken işçide (Python) reddedilirdi, `"\ufeff"` ise tersi. Her ikisi de ECMA kümesine çevrilir:
  `\s` = `[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]`, `\S` onun tümleyeni (sınıf içinde üyeleri satır içine yazılır).

Şema dosyaları (ve TS tarafındaki aynası) DEĞİŞMEZ: yalnız bu işçi doğrulaması ECMA'yla hizalanır. Çevrilmeyenler (şemalarda kullanılmaz; bu
KULLANILMAMA `tests/test_sema.py`'de şema dosyalarından denetlenir): `\d`/`\w`/`\b` ve `.` sınıflarının Unicode farkları.

Şema dizini: paket verisi (`hukuk_tr/sema/`, wheel'e `contract/schemas` dizininden eklenir) varsa o; yoksa (geliştirme
ağacı) depodaki `contract/schemas/`. Bulunamazsa `SemaHatasi`.
"""

import json
import re
from functools import cache
from importlib import resources
from pathlib import Path

from jsonschema import Draft202012Validator, ValidationError, validators
from referencing import Registry
from referencing.jsonschema import DRAFT202012

ISCI_SEMASI = "isci.schema.json"


class SemaHatasi(RuntimeError):
    """Şema dizini bulunamadı ya da bir işlemin gövde şeması yok."""


def sema_dizini() -> Path:
    paket = Path(str(resources.files("hukuk_tr").joinpath("sema")))
    if paket.is_dir():
        return paket
    gelistirme = Path(__file__).resolve().parents[2] / "contract" / "schemas"
    if gelistirme.is_dir():
        return gelistirme
    raise SemaHatasi("gövde şemaları bulunamadı: paket verisi (hukuk_tr/sema) ve depo contract/schemas yok")


def _siniflar_uret() -> tuple[str, str]:
    """ECMA `\\s` kümesinin üyeleri (sınıf gövdesi) ve tümleyeni (Unicode'un tamamı üzerinden aralıklar)."""
    bosluk = sorted({0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, *range(0x2000, 0x200B), 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF})

    def kod(n: int) -> str:
        return f"\\u{n:04x}" if n <= 0xFFFF else f"\\U{n:08x}"

    def aralik(a: int, b: int) -> str:
        return kod(a) if a == b else f"{kod(a)}-{kod(b)}"

    uyeler, tumleyen, onceki = [], [], 0
    gruplar: list[tuple[int, int]] = []
    for n in bosluk:  # ardışık üyeleri aralığa topla
        if gruplar and gruplar[-1][1] == n - 1:
            gruplar[-1] = (gruplar[-1][0], n)
        else:
            gruplar.append((n, n))
    for a, b in gruplar:
        uyeler.append(aralik(a, b))
        if a > onceki:
            tumleyen.append(aralik(onceki, a - 1))
        onceki = b + 1
    tumleyen.append(aralik(onceki, 0x10FFFF))
    return "".join(uyeler), "".join(tumleyen)


_ECMA_BOSLUK, _ECMA_BOSLUK_DEGIL = _siniflar_uret()


@cache
def ecma_kalibi(kalip: str) -> re.Pattern[str]:
    """ECMA-262 `pattern` dizgisi → Python deseni (modül notu): kaçışsız ve karakter sınıfı dışındaki her `$` `\\Z` olur (yalnız girdi sonu);
    `\\s`/`\\S` ECMA'nın boşluk kümesine çevrilir (sınıf dışında `[...]`, sınıf içinde üyeleri satır içine).

    `\\$` (düz dolar) ve `[$]` (sınıf içi) olduğu gibi kalır. Geçersiz desen `re.error` fırlatır (şema hatası).
    """
    parcalar: list[str] = []
    i, sinifta = 0, False
    while i < len(kalip):
        c = kalip[i]
        if c == "\\" and i + 1 < len(kalip):  # kaçış dizisi (`\$`, `\\`, `\S`...)
            k = kalip[i + 1]
            if k in "sS":
                uyeler = _ECMA_BOSLUK if k == "s" else _ECMA_BOSLUK_DEGIL
                parcalar.append(uyeler if sinifta else f"[{uyeler}]")
            else:
                parcalar.append(kalip[i : i + 2])  # öteki kaçışlar iki karakter olduğu gibi
            i += 2
            continue
        if sinifta:
            sinifta = c != "]"
            parcalar.append(c)
        elif c == "[":
            sinifta = True
            parcalar.append(c)
        else:
            parcalar.append("\\Z" if c == "$" else c)
        i += 1
    return re.compile("".join(parcalar))


def _ecma_pattern(dogrulayici, kalip, ornek, sema):
    """`pattern` anahtar sözcüğü: `jsonschema`'nın kendisiyle aynı (`re.search`), ama desen `ecma_kalibi` ile derlenir."""
    if dogrulayici.is_type(ornek, "string") and not ecma_kalibi(kalip).search(ornek):
        yield ValidationError(f"{ornek!r} does not match {kalip!r}")


_ECMA_DOGRULAYICI = validators.extend(Draft202012Validator, {"pattern": _ecma_pattern})
"""`Draft202012Validator` + ECMA `$` anlamı (`pattern`); başka her anahtar sözcük kütüphanenin kendisidir."""


@cache
def isci_sema() -> dict:
    """`isci.schema.json` içeriği (paylaşılan nesne: değiştirmeyin)."""
    return json.loads((sema_dizini() / ISCI_SEMASI).read_text(encoding="utf-8"))


@cache
def kayit_defteri() -> Registry:
    kaynaklar = []
    for yol in sorted(sema_dizini().glob("*.schema.json")):
        sema = json.loads(yol.read_text(encoding="utf-8"))
        kaynaklar.append((sema["$id"], DRAFT202012.create_resource(sema)))
    return Registry().with_resources(kaynaklar)


ORTAK_SEMA = "liste_belge"
"""Kendi şeması olmayan ve manifestinde `genel_adaptor` taşıyan kaynağın gövdeleri: `islemler.liste_belge`. `veri` bloğu olan kaynağınki `islemler.resmi_veri`dir."""


def _sema_adi(kaynak: str, islem: str, genel: bool | str) -> str | None:
    """Gövdeyi tanımlayan `islemler` anahtarı: kaynağın kendisi, yoksa ortak şema (`genel`: adı; `True` ise `ORTAK_SEMA`); ikisi de yoksa None."""
    islemler = isci_sema().get("islemler", {})
    for ad in (kaynak, ORTAK_SEMA if genel is True else genel) if genel else (kaynak,):
        tanim = islemler.get(ad)
        if isinstance(tanim, dict) and isinstance(tanim.get(islem), dict):
            return ad
    return None


def sema_var_mi(kaynak: str, islem: str, genel: bool | str = False) -> bool:
    """`islemler.<kaynak>.<islem>` şeması (yoksa ve `genel` ise ortak şema) tanımlı mı?"""
    return _sema_adi(kaynak, islem, genel) is not None


@cache
def govde_dogrulayici(islem: str, kaynak: str = "bedesten", genel: bool | str = False) -> Draft202012Validator:
    """`islemler.<kaynak>.<islem>` gövde şemasının doğrulayıcısı (biçim denetimleri açık). Şema yoksa `SemaHatasi`.

    `genel`: kaynağın kendi şeması yoksa ortak şema: manifestte `genel_adaptor` varsa `True`, `veri` bloğu varsa `"resmi_veri"`. Argüman sırası eski test yardımcısıyla aynıdır (`islem` önce, `kaynak` varsayılan `bedesten`).
    """
    ad = _sema_adi(kaynak, islem, genel)
    if ad is None:
        raise SemaHatasi(f"{kaynak}.{islem}: isci.schema.json içinde gövde şeması yok")
    return _ECMA_DOGRULAYICI(
        {"$ref": f"{isci_sema()['$id']}#/islemler/{ad}/{islem}"},
        registry=kayit_defteri(),
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )
