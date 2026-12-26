"""Yanıt algılayıcıları (Task 4): captcha işaretleri ve sahte başarı.

CAPTCHA/WAF aşılmaz (Global Constraints): işaret görülünce istek durur ve sonuç `insan_dogrulamasi` olur.
Sahte başarı, kaynağın "başarılı" kodla hata içeriği döndürmesidir (spec §5.7.6/3): 404 sayfasına yönlendirme,
JSON beklerken HTML hata sayfası gibi.

`Yanit` tipi `hukuk_tr.http` içindedir; burada yalnız alanlarına (`son_url`, `basliklar`, `metin`, `bayt`, `json`)
dayanılır (döngüsel içe aktarma olmasın diye tip yalnız tip denetiminde içe aktarılır).
"""

import re
from collections.abc import Mapping
from typing import TYPE_CHECKING, Literal
from urllib.parse import urlsplit

if TYPE_CHECKING:
    from hukuk_tr.http import Yanit

Beklenen = Literal["json", "html", "bayt"]

# `isDisplayCaptcha` bayrağı "true" ya da "false" olabilir (Danıştay sayfasında gerçek bayrak `<p id="isDisplayCaptcha">false</p>`,
# spec §5.7.6): yalnız `true` captcha demektir. Çıplak `DisplayCaptcha` (emsal "FMTE" alanı) ise bayrak değeri
# açıkça `false` olmayan her geçişte işarettir.
_BAYRAK_TRUE_METIN = re.compile(r"isdisplaycaptcha[\"']?\s*[:=]\s*[\"']?\s*true", re.IGNORECASE)
_BAYRAK_TRUE_ETIKET = re.compile(r"id\s*=\s*[\"']isdisplaycaptcha[\"'][^>]*>\s*true", re.IGNORECASE)
_BAYRAK_FALSE_METIN = re.compile(r"isdisplaycaptcha[\"']?\s*[:=]\s*[\"']?\s*false", re.IGNORECASE)
_BAYRAK_FALSE_ETIKET = re.compile(r"id\s*=\s*[\"']isdisplaycaptcha[\"'][^>]*>\s*false", re.IGNORECASE)
_CIPLAK = re.compile(r"displaycaptcha", re.IGNORECASE)

ISARET_BAYRAK_METIN = "isDisplayCaptcha: true"
ISARET_BAYRAK_ETIKET = '<p id="isDisplayCaptcha">true'
ISARET_CIPLAK = "DisplayCaptcha"
ENGEL_CUMLELERI = ("request rejected", "the requested url was rejected")
"""200 koduyla dönebilen WAF engel sayfasının bilinen cümleleri. Kapıdaki liste: `gateway/src/kaynak/captcha-isaretleri.ts` (eşitliği test denetler)."""
ENGEL_GOVDE_AZAMI = 4096
"""Cümle, gövde en çok bu kadar karakterse metinde de aranır; uzun gövdede yalnız `<title>` başında (kanun metninde geçen cümle devre açmasın)."""
_BASLIK = re.compile(r"<title[^>]{0,256}>\s{0,40}([^<]{0,64})")
_DUZ_ISARETLER = (("reCaptchaTimeout", "recaptchatimeout"), ("data-sitekey", "data-sitekey"))


def _baslik(basliklar: Mapping[str, str] | None, ad: str) -> str | None:
    """Büyük/küçük harf duyarsız başlık değeri (`httpx.Headers` ya da düz sözlük)."""
    for anahtar, deger in (basliklar or {}).items():
        if anahtar.lower() == ad:
            return deger
    return None


def captcha_var_mi(govde: str, basliklar: Mapping[str, str] | None) -> list[str]:
    """Gövde ve başlıklardaki captcha işaretlerinin (sabit adlarla, tekrarsız, sıralı) listesi; boş liste = işaret yok.

    Gövde işaretleri (büyük/küçük harf duyarsız): `isDisplayCaptcha: true` (JSON/JS), `<p id="isDisplayCaptcha">true`,
    çıplak `DisplayCaptcha`, `reCaptchaTimeout`, `data-sitekey`, `ENGEL_CUMLELERI`. Başlık işareti: `x-captcha-*` başlıkları
    (`header:<ad>`), spec §5.7.6 ile Task 3 ölçüm aracının işaret listesiyle uyumludur. `KaynakIstemcisi` başlıkları
    yalnız 403/418/428/429 yanıtlarında verir (AYM normal 200'lerde de gönderebilir); başka kodda `basliklar=None` geçer.
    """
    bulunan: list[str] = []
    if _BAYRAK_TRUE_METIN.search(govde):
        bulunan.append(ISARET_BAYRAK_METIN)
    if _BAYRAK_TRUE_ETIKET.search(govde):
        bulunan.append(ISARET_BAYRAK_ETIKET)
    tum = len(_CIPLAK.findall(govde))
    if tum > len(_BAYRAK_FALSE_METIN.findall(govde)) + len(_BAYRAK_FALSE_ETIKET.findall(govde)):
        bulunan.append(ISARET_CIPLAK)
    kucuk = govde.lower()
    baslik = m.group(1) if (m := _BASLIK.search(kucuk)) else ""
    bulunan += [c for c in ENGEL_CUMLELERI if baslik.startswith(c) or (len(kucuk) <= ENGEL_GOVDE_AZAMI and c in kucuk)]
    bulunan += [ad for ad, aranan in _DUZ_ISARETLER if aranan in kucuk]
    bulunan += sorted({f"header:{ad.lower()}" for ad in (basliklar or {}) if ad.lower().startswith("x-captcha")})
    return bulunan


def _html_gibi_mi(y: "Yanit") -> bool:
    govde = (y.metin or y.bayt[:2048].decode("utf-8", errors="replace")).lstrip("\ufeff \t\r\n")
    if govde.startswith("<"):  # JSON hiçbir zaman `<` ile başlamaz
        return True
    tur = (_baslik(y.basliklar, "content-type") or "").lower()
    return "html" in tur and y.json is None  # etiket html ama gövde ayrıştırılamadı


def sahte_basari_mi(y: "Yanit", beklenen: Beklenen) -> str | None:
    """`"ayristirma"` ya da `None`.

    - `son_url` yolunda `/404.html` varsa (kaynak hata sayfasına yönlendirdi, kodu 200).
    - JSON beklenirken HTML geldiyse.
    """
    if "/404.html" in urlsplit(y.son_url).path:
        return "ayristirma"
    if beklenen == "json" and _html_gibi_mi(y):
        return "ayristirma"
    return None
