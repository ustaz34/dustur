"""Kaynaktan bağımsız adaptör yardımcıları (Task 5–7): Bedesten (`_bedesten_ortak.py`) ve Yargıtay (`yargitay.py`) kullanır.

Özel modüldür (adı `_` ile başlar) ve adaptör olarak kaydolmaz. Burada yalnız kaynağın biçimini bilmeyen kurallar durur:

- küçük yardımcılar: tamsayı, kırpılmış metin, boş değer, bir kez yazılan uyarı, güvenli kısaltma, `Europe/Istanbul` takvim günü
  (`hukuk_tr.saat`: tek saat kaynağı), Kanun numarası normalleşmesi (`kanun_no_normallestir`);
- girdi doğrulama (istek atılmadan): kimlik belirteci, sayfalama, esas/karar numaraları, ad listeleri, tarih;
- ham baytı `Belge`'ye kurma: `ham_sha256` her zaman, `ham_b64` yalnız ≤ 2 MiB ise.

Kaynağa özgü zarflar (Bedesten `{data, metadata}` zarfı, Yargıtay Spring sayfası) kendi modüllerindedir.

Hiçbir işlev günlük yazmaz, uyumaz, yeniden denemez ya da `AdaptorHatasi`'yı yutmaz.
"""

import base64
import hashlib
import re
from datetime import date, datetime
from typing import Any

from hukuk_tr.kodlama import gorunmezsiz
from hukuk_tr.saat import ISTANBUL
from hukuk_tr.truri import KANUN_NO_AZAMI_HANE  # tek tanım truri.py'dedir; adaptörler `_ortak.KANUN_NO_AZAMI_HANE` olarak da okur
from hukuk_tr.zarf import HAM_B64_AZAMI_BAYT, AdaptorHatasi, Belge

AYRINTI_AZAMI_KARAKTER = 200

TARIH_KALIBI = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
TARIH_TR_KALIBI = re.compile(r"[0-9]{2}\.[0-9]{2}\.[0-9]{4}")
DENETIM_KARAKTERLERI = re.compile(r"[\x00-\x1f\x7f]+")
_SAYI_KALIBI = re.compile(r"[0-9]{1,9}")


# --- küçük yardımcılar ------------------------------------------------------------------------------


def tam_sayi_mi(deger: Any) -> bool:
    return isinstance(deger, int) and not isinstance(deger, bool)


def pozitif_sayi(deger: Any) -> int | None:
    """Pozitif tamsayı ya da en çok 9 haneli ASCII rakam metni → `int`; başka her şey (bool, 0, negatif, float) `None`."""
    if isinstance(deger, bool):
        return None
    if isinstance(deger, int):
        return deger if deger > 0 else None
    if isinstance(deger, str) and _SAYI_KALIBI.fullmatch(deger.strip()):
        sayi = int(deger)
        return sayi if sayi > 0 else None
    return None


def metin_ya_da_none(deger: Any) -> str | None:
    """Görünmez karakterleri atılmış, kırpılmış metin; metin değilse ya da boşluktan ibaretse `None`."""
    if not isinstance(deger, str):
        return None
    deger = gorunmezsiz(deger).strip()
    return deger or None


def bos_mu(deger: Any) -> bool:
    """Yok (`None`) ya da boşluktan ibaret metin: alan "yanıtta yok" sayılır, uyarı gerektirmez."""
    return deger is None or (isinstance(deger, str) and not deger.strip())


def kanun_no_normallestir(no: str) -> str | None:
    """Kanun numarası → baştaki sıfırları atılmış rakam dizisi (`"06698"` → `"6698"`); rakam dizisi değilse, yalnız sıfırlardan
    oluşuyorsa ya da normalleşmiş hâli `KANUN_NO_AZAMI_HANE` haneyi aşıyorsa `None`. `kanun_uri` yalnız bu değerle çağrılır
    (`tr://kanun/06698`, `tr://kanun/0` ve sınırsız uzunlukta adres üretilmez). Baştaki sıfırlar sayılmaz: `"0000006698"` → `"6698"`."""
    if not re.fullmatch(r"[0-9]+", no):
        return None
    normal = no.lstrip("0")
    return normal if 0 < len(normal) <= KANUN_NO_AZAMI_HANE else None


def ekle(uyarilar: list[str], uyari: str) -> None:
    """Uyarıyı yalnız henüz yoksa ekler (aynı uyarı bir kez yazılır)."""
    if uyari not in uyarilar:
        uyarilar.append(uyari)


def temiz_metin(deger: str, azami: int | None = None) -> str:
    """Kaynağın serbest metnini güvenli kısaltır: görünmez karakterler atılır, denetim karakterleri boşluk olur, boşluklar teke iner, `azami`ye kırpılır."""
    metin = " ".join(DENETIM_KARAKTERLERI.sub(" ", gorunmezsiz(deger)).split())
    return metin if azami is None else metin[:azami]


def ayrinti_metni(deger: Any) -> str:
    """Kaynağın hata metnini `ayrinti` için güvenli kısaltır (`temiz_metin`, en çok `AYRINTI_AZAMI_KARAKTER`)."""
    return temiz_metin(str(deger), AYRINTI_AZAMI_KARAKTER)


def gun_oku(deger: Any) -> date | None:
    """Kaynak tarihi (Türkiye takvim günü). Kaynak gece yarısını UTC anı olarak verebilir (`2024-12-31T21:00:00.000Z` = 1 Ocak 2025).

    Saat dilimli değerler İstanbul gününe çevrilir; saat dilimsiz tarihler olduğu gibi okunur.

    Raises:
        ValueError: değer dolu ama okunamıyorsa (boş değer `None` döner).
    """
    if deger is None or deger == "":
        return None
    if not isinstance(deger, str):
        raise ValueError("tarih metin değil")
    metin = deger.strip()
    if TARIH_KALIBI.fullmatch(metin):
        return date.fromisoformat(metin)
    if TARIH_TR_KALIBI.fullmatch(metin):
        return datetime.strptime(metin, "%d.%m.%Y").date()
    an = datetime.fromisoformat(metin)
    return an.astimezone(ISTANBUL).date() if an.tzinfo is not None else an.date()


# --- girdi doğrulama (istek atılmadan) --------------------------------------------------------------


def tarih_coz(deger: Any) -> date | None:
    """`date`, `YYYY-AA-GG` metni ya da `None` kabul eder (işçi gövdesinde tarihler metindir; `datetime` kabul edilmez).

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_tarih`.
    """
    if deger is None:
        return None
    if isinstance(deger, date) and not isinstance(deger, datetime):
        return deger
    if isinstance(deger, str) and TARIH_KALIBI.fullmatch(deger):
        try:
            return date.fromisoformat(deger)
        except ValueError:
            pass
    raise AdaptorHatasi("ayristirma", "gecersiz_tarih")


def kimlik_denetle(deger: Any, kalip: re.Pattern[str]) -> str:
    """Kaynaktan gelen bir kimliğin `kalip`a tam uyan güvenli belirteç olduğunu denetler.

    Raises:
        AdaptorHatasi: `ayristirma`/`gecersiz_kimlik`.
    """
    if not isinstance(deger, str) or not kalip.fullmatch(deger):
        raise AdaptorHatasi("ayristirma", "gecersiz_kimlik")
    return deger


def metni_denetle(deger: Any, ayrinti: str) -> None:
    """Yok (`None`) ya da metin olmalı; başka tip `ayristirma`/`ayrinti`. (Boşluktan ibaret metin gövdede yok sayılır.)"""
    if deger is not None and not isinstance(deger, str):
        raise AdaptorHatasi("ayristirma", ayrinti)


def sayfalama_denetle(sayfa: Any, boyut: Any, *, ilk_sayfa: int = 1) -> None:
    """`sayfa` ≥ `ilk_sayfa` ve `boyut` ≥ 1 tamsayı olmalı (bool, float, metin değil); aksi halde `ayristirma`/`gecersiz_sayfalama`."""
    if not (tam_sayi_mi(sayfa) and sayfa >= ilk_sayfa and tam_sayi_mi(boyut) and boyut >= 1):
        raise AdaptorHatasi("ayristirma", "gecersiz_sayfalama")


def numaralari_denetle(**numaralar: Any) -> None:
    """Esas/karar yıl ve sıra parametreleri yok (`None`) ya da ≥ 1 tamsayı olmalı (bool, float, metin değil)."""
    for deger in numaralar.values():
        if deger is not None and not (tam_sayi_mi(deger) and deger >= 1):
            raise AdaptorHatasi("ayristirma", "gecersiz_esas_karar_no")


def metin_listesi_denetle(deger: Any, ayrinti: str, *, azami: int | None = None) -> list[str]:
    """Boş olmayan, her öğesi boşluktan ibaret olmayan metin listesi (en çok `azami` öğe); aksi halde `ayristirma`/`ayrinti`."""
    if (
        not isinstance(deger, (list, tuple))
        or not deger
        or not all(isinstance(m, str) and m.strip() for m in deger)
        or (azami is not None and len(deger) > azami)
    ):
        raise AdaptorHatasi("ayristirma", ayrinti)
    return list(deger)


# --- belge -------------------------------------------------------------------------------------------


def belge_kur(ham: bytes, mime: str, metin: str) -> Belge:
    """Künyesiz `Belge`: ham baytın SHA-256'sı her zaman, base64'ü yalnız ≤ `HAM_B64_AZAMI_BAYT` ise taşınır."""
    return Belge(
        kunye=None,
        mime=mime,
        metin=metin,
        ham_sha256=hashlib.sha256(ham).hexdigest(),
        ham_b64=base64.b64encode(ham).decode("ascii") if len(ham) <= HAM_B64_AZAMI_BAYT else None,
    )
