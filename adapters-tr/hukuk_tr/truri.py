"""`tr://` adres üreticisi (Task 4). Tek kaynak `contract/tr-uri.md` belgesidir.

TS karşılığı `gateway/src/tr-uri.ts` (Task 13) aynı kurallara uyar ve aynı örnekleri sınar.

Burada yalnız üretim vardır (ayrıştırıcı kapıdadır). Üretilen her adres belgedeki kanonik biçimdedir.

Belgenin "Tanımsız noktalar" bölümünün bıraktığı seçimler (iki dilde aynı olmalı; testlerle sabittir):

- `kanun_uri`: düz sayılı (`5`), tek ya da çok harf ekli (`53/A`) ve kanonik yazılmış önekli (`ek 4`, `geçici 3`,
  `mükerrer 20/B`) madde yazılır. Başka her madde biçimi (`Ek Madde 1`, `gecici 3`, `5 mükerrer`, `5/A/2` ...) için
  madde düzeyi YAZILMAZ: üretici `None` dönmez, kanun düzeyine iner (`tr://kanun/<no>`). Dönüş tipi bu yüzden her
  zaman `str`'dir.
- `kanun_uri`: harf ekine YALNIZ slug'ın 1. adımı (NFC, katlama tablosu, küçük harf, U+0307 atımı) uygulanır ve sonuç
  `[a-z]+` olmalıdır. Katlanamayan bir karakter içeren ek (`5/aé`, `5/ß`) yazılmaz, madde düzeyi atlanır (kanun düzeyine
  inilir): karakter sessizce atılıp `m5-a` üretilmez.
- `kanun_uri`: kanun numarası rakam dizisi değilse ya da baştaki sıfırlar atıldıktan sonra `KANUN_NO_AZAMI_HANE` (9) haneyi aşıyorsa `ValueError` (çağıran hatası; sessizce
  adres uydurulmaz). TS `kanunUri` aynı iki koşulda `null` verir. Numara olduğu gibi yazılır (`06698` → `tr://kanun/06698`); normalleştirme çağırana aittir.
- `mulga_uri` (F5): `kanun_uri` ile aynı kurallar, `tr://mulga/<no>[/[<onek>-]m<madde>]` (yürürlükten kaldırılmış mevzuat; TS `mevzuatUri("mulga", …)`).
- Tür anahtar sözcükleri (`yargitay`, `danistay`, `yerel`, `istinaf`, `norm`, `bireysel`) dilbilgisi gereği
  küçük harftir; başka yazım ya da bilinmeyen tür için `None` döner.
- Numaralar künyedeki gibi korunur (`2026/0012` → `2026-0012`); başında/sonunda ve `/` çevresinde boşluk
  tolere edilir. Yıl tam dört, sıra bir ya da daha çok ASCII rakamdır (Unicode rakamlar kabul edilmez).
"""

import re
import unicodedata
from datetime import date

# 1. adım: Türkçe harf katlaması (küçük/büyük). `I` da `i` olur (Türkçe `ı` gibi), `İ` de.
_KATLAMA = str.maketrans(
    {
        "I": "i",
        "ı": "i",
        "İ": "i",
        "Ş": "s",
        "ş": "s",
        "Ğ": "g",
        "ğ": "g",
        "Ü": "u",
        "ü": "u",
        "Ö": "o",
        "ö": "o",
        "Ç": "c",
        "ç": "c",
        "Â": "a",
        "â": "a",
        "Î": "i",
        "î": "i",
        "Û": "u",
        "û": "u",
    }
)
_BIRLESIK_NOKTA = "\u0307"
_KAPATILAN_ONEKI = re.compile(r"\(kapatilan\)\s*")
_AYIRICI = re.compile(r"[^a-z0-9]+")

# Kanun serisi (Görev 12b ek 1; TS eşi `gateway/src/kaynak/kanun-serisi.ts`): Düstur tertibi 3 = 1960 öncesi (numaralar ≤ 7478), 4 ve 5 = 1960 sonrası. `tr://kanun/<no>` yalnız numarayı taşır: eski serinin
# kanunu için de üretilirse ajan o adresle YENİ serinin aynı numaralı kanununu okurdu. Canlı künyenin `tr_uri`si bu yüzden yalnız tertip 4/5 iken üretilir (tertip 3, bilinmiyor ya da başka → `None`).
GUNCEL_KANUN_TERTIPLERI = frozenset({"4", "5"})


def guncel_kanun_tertibi_mi(tertip: str | None) -> bool:
    """Tertip metni güncel seriden mi? Tam eşleşme aranır (`" 5"`, `"05"`, `"x"`, `None` bilinmeyen sayılır)."""
    return isinstance(tertip, str) and tertip in GUNCEL_KANUN_TERTIPLERI


# Düstur tertipleri 1–5 (1–3 = 1960 öncesi eski seri, 4–5 = güncel seri; tohumun `eski_seri` aralığıyla aynı; TS eşi `TANINAN_KANUN_TERTIPLERI`). Bunların dışındaki ya da hiç okunamayan tertip BİLİNMEYEN
# tertiptir: künyede `tr_uri` yoktur ve bunun sebebi görünür olmalıdır (`tertip_bilinmiyor` uyarısı; 12b inceleme I-1). Eski seri (1–3) BEKLENEN bir durumdur: sessizdir.
TANINAN_KANUN_TERTIPLERI = frozenset({"1", "2", "3", "4", "5"})

TERTIP_BILINMIYOR_UYARISI = "tertip_bilinmiyor"
"""Adaptör uyarısı: Kanun künyesinde tertip bilinmiyor. `zarf.py` `BILINEN_UYARILAR`da kayıtlıdır (TS: `tipler.ts`, `zarf.ts` `CAVEAT_UYARILARI`, `zarf.schema.json`)."""


def kanun_tertibi_bilinmiyor_mu(tertip: str | None) -> bool:
    """Kanun künyesinin tertibi bilinmiyor mu (yok/boş/okunamayan ya da Düstur'un 1–5 tertibi dışında)? Tam eşleşme aranır."""
    return not isinstance(tertip, str) or tertip not in TANINAN_KANUN_TERTIPLERI


_MULGA_TURU = re.compile(r"(?:MULGA(?:_[A-Z0-9_]+)?|5)", re.IGNORECASE | re.ASCII)


def mulga_turu_mu(tur: str) -> bool:
    """Künyenin türü yürürlükten kaldırılmış mevzuat mı (F5; TS eşi `mulgaTuruMu`)? Bedesten'in türleri ölçüldü (2026-12-22): `MULGA`, `MULGA_KHK`, `MULGA_CBK`; sayısal kod `5`.

    Önekle tanınır: kaynak yeni bir `MULGA_<TÜR>` eklerse o kayıt da yürürlükte sanılmaz.
    """
    return _MULGA_TURU.fullmatch(tur.strip()) is not None


_KARAR_TURLERI = frozenset({"yargitay", "danistay", "yerel", "istinaf"})
_AYM_TIPLERI = frozenset({"norm", "bireysel"})

_SAYI = re.compile(r"[0-9]+")
KANUN_NO_AZAMI_HANE = 9
"""Normalleşmiş (baştaki sıfırları atılmış) kanun numarasının en çok hane sayısı. `tr://` dilbilgisinde `sayi = 1*DIGIT` sınırsızdır (`contract/tr-uri.md`); bu üst sınır onun bir alt
kümesidir (üretilen her adres geçerli kalır) ve kaynaktan gelen sınırsız rakam dizisinin sınırsız uzunlukta bir adres ve künye alanı olmasını önler. Gerçek kanun numaraları 5 haneyi
geçmez; 9 hane güvenli tamsayı sınırıdır. TS eşi: `gateway/src/tr-uri.ts` `KANUN_NO_AZAMI_HANE`; adaptörlerin `_ortak.py` modülü bu sabiti yeniden kullanır."""
_ESAS_KARAR = re.compile(r"([0-9]{4})\s*/\s*([0-9]+)")
_MADDE = re.compile(r"(?:(ek geçici|ek|geçici|muvakkat|mükerrer) )?([0-9]+)(?:\s*/\s*([^\W\d_]+))?")


def _katla(s: str) -> str:
    """Slug kuralının 1. adımı: NFC, Türkçe harf katlaması, küçük harf, birleşik nokta (U+0307) atımı. Tablo dışı karakterlere dokunmaz."""
    return unicodedata.normalize("NFC", s).translate(_KATLAMA).lower().replace(_BIRLESIK_NOKTA, "")


def slug(s: str) -> str:
    """Mahkeme ve daire adını adrese uygun ASCII dizgiye çevirir (belgedeki "Slug kuralı", 4 adım).

    Önce NFC'ye normalleştirilir (ayrışık `S` + çengel `Ş` olur). Sonuç boş kalabilir; boş slug ile adres üretilmez.
    """
    s = _katla(s)
    s = _KAPATILAN_ONEKI.sub("", s, count=1) if s.startswith("(kapatilan)") else s
    return _AYIRICI.sub("-", s).strip("-")


def _numara(s: object) -> str | None:
    """`"2026/6327"` → `"2026-6327"`; biçim bozuksa `None`."""
    if not isinstance(s, str):
        return None
    eslesme = _ESAS_KARAR.fullmatch(s.strip())
    return f"{eslesme.group(1)}-{eslesme.group(2)}" if eslesme else None


def karar_uri(tur: str, daire_ya_da_mahkeme: str, esas_no: str, karar_no: str) -> str | None:
    """`tr://<tur>/<slug>/<esasYil>-<esasNo>/<kararYil>-<kararNo>`.

    `tur`: `yargitay`, `danistay`, `yerel` ya da `istinaf`. Tür bilinmiyorsa, slug boşsa ya da esas/karar numarası
    `YYYY/N` biçiminde değilse adres üretilemez: `None`.
    """
    if tur not in _KARAR_TURLERI or not isinstance(daire_ya_da_mahkeme, str):
        return None
    birim = slug(daire_ya_da_mahkeme)
    esas, karar = _numara(esas_no), _numara(karar_no)
    if not birim or esas is None or karar is None:
        return None
    return f"tr://{tur}/{birim}/{esas}/{karar}"


def kanun_uri(no: str, madde: str | None = None) -> str:
    """`tr://kanun/<no>[/[<onek>-]m<madde>]`. Tanımsız madde biçimi için kanun düzeyine iner (modül belgesine bakın).

    Raises:
        ValueError: `no` rakam dizisi değilse ya da baştaki sıfırlar atıldıktan sonra 9 haneyi aşıyorsa.
    """
    return _mevzuat_uri("kanun", no, madde)


def mulga_uri(no: str, madde: str | None = None) -> str:
    """`tr://mulga/<no>[/[<onek>-]m<madde>]` (F5): yürürlükten kaldırılmış mevzuat. Numara ve madde kuralları, `ValueError` dahil, `kanun_uri` ile aynıdır."""
    return _mevzuat_uri("mulga", no, madde)


def _mevzuat_uri(tur: str, no: str, madde: str | None) -> str:
    if not isinstance(no, str) or not _SAYI.fullmatch(no.strip()):
        raise ValueError(f"kanun numarası rakam dizisi olmalı: {no!r}")
    if len(no.strip().lstrip("0")) > KANUN_NO_AZAMI_HANE:
        raise ValueError(f"kanun numarası baştaki sıfırlar atıldıktan sonra en çok {KANUN_NO_AZAMI_HANE} hane olmalı (9 hane sınırı): {no[:40]!r}")
    temel = f"tr://{tur}/{no.strip()}"
    if not isinstance(madde, str):
        return temel
    eslesme = _MADDE.fullmatch(unicodedata.normalize("NFC", madde).strip())
    if eslesme is None:
        return temel
    onek, sayi, harf = eslesme.groups()
    maddeli = f"{temel}/{'' if onek is None else slug(onek) + '-'}m{sayi}"
    if harf is None:
        return maddeli
    harf_kati = _katla(harf)  # yalnız 1. adım: tablo dışı karakter ayırıcı sayılıp atılmaz (`aé` → `a` olmaz)
    if not re.fullmatch(r"[a-z]+", harf_kati):  # katlanamayan harf: madde biçimi tanımsız
        return temel
    return f"{maddeli}-{harf_kati}"


def rg_uri(tarih: date, mukerrer: int | None, sira: int, bolum: int | None = None, ek: int | None = None) -> str:
    """`tr://rg/<YYYY-AA-GG>[/M<n>]/<sira>[/ek<e>][/b<k>]` (`ek`: kalemin ek dosyası, 1–999). PDF kaleminde `sira = 0`; mükerrer değilse `mukerrer=None`.
    `bolum` uzun kalemin okunacak bölümüdür (2 ya da büyük); verilmezse kalemin kanonik adresi üretilir (ilk bölüm odur).

    Raises:
        ValueError: `mukerrer` 1'den, `bolum` 2'den küçükse, `ek` 1–999 dışındaysa ya da `sira` negatifse.
    """
    if mukerrer is not None and (isinstance(mukerrer, bool) or not isinstance(mukerrer, int) or mukerrer < 1):
        raise ValueError(f"mükerrer sayı numarası en az 1 olmalı (mükerrer değilse None): {mukerrer!r}")
    if isinstance(sira, bool) or not isinstance(sira, int) or sira < 0:
        raise ValueError(f"sıra negatif olmayan bir tamsayı olmalı: {sira!r}")
    if bolum is not None and (isinstance(bolum, bool) or not isinstance(bolum, int) or bolum < 2):
        raise ValueError(f"bölüm en az 2 olmalı (ilk bölüm için None): {bolum!r}")
    if ek is not None and (isinstance(ek, bool) or not isinstance(ek, int) or not 1 <= ek <= 999):
        raise ValueError(f"ek numarası 1–999 olmalı (ek değilse None): {ek!r}")
    parca = f"/M{mukerrer}" if mukerrer is not None else ""
    son = f"/ek{ek}" if ek is not None else ""
    son += f"/b{bolum}" if bolum is not None else ""
    return f"tr://rg/{tarih.isoformat()}{parca}/{sira}{son}"


def aym_uri(tip: str, no: str) -> str | None:
    """`tr://aym/<norm|bireysel>/<yil>-<no>`; `no` `"2019/12345"` biçimindedir. Üretilemezse `None`."""
    numara = _numara(no)
    if tip not in _AYM_TIPLERI or numara is None:
        return None
    return f"tr://aym/{tip}/{numara}"
