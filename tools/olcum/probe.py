"""Aşama 0 sunucu-tarafı ölçüm aracı (Task 3; spec §5.7.7 ve §9 Aşama 0). EMEKLİ YOL: ölçümün esas kapısı ölçüm Worker'ıdır.

ESAS YOL: `cd gateway && npx wrangler dev --remote -c wrangler.olcum.jsonc` (Cloudflare çıkışı; `docs/kurulum.md` §C). Kullanıcı kuralı: ev IP'sinden kaynak sitelere istek
atılmaz (Cumhurbaşkanlığı siteleri RG, mevzuat.gov.tr ve KAYSIS bu IP'yi kesti; Yargıtay 403 verdi). Bu CLI yalnız kurucunun KENDİ makinesinden bilinçli, tek seferlik
ve gözetimli bir ölçüm gerektiğinde, açık onayla çalışır:

- VARSAYILAN KURU KOŞUDUR: bayraksız çağrı hiçbir istek atmaz, yalnız planlanan/atlanacak hedefleri yazar. İletişim adresinin ortamda tanımlı olması canlı koşuyu AÇMAZ.
- Canlı koşu için `--ev-ip-onayliyorum` gerekir ve stderr'e büyük bir uyarı yazılır.
- KAPALI kaynakların (`yargitay_*`, `seddk_*`, `kaysis_*`) hedefleri varsayılan kümede yoktur; yalnız `--kova <kova> --hedef <kimlik>` birlikte verilirse çalışır.
- `cumhurbaskanligi` kovası yalnız `--kova cumhurbaskanligi` ile ve son ölçümden ≥24 saat sonra çalışır.
- `kurul_*` (üç kurul ve yeni kaynak adayları) ve `diyanet_*` hedefleri buradan HİÇBİR seçimle çalışmaz: onay yalnız Cloudflare çıkışı içindir.

Her hedef için tek bir istek atar ve şunları kaydeder: HTTP kodu, süre, içerik türü, TLS doğrulaması ve el sıkışma aşaması, beyan edilen ve bayttan ölçülen karakter
kodlaması, captcha işaretleri. Yanıt gövdesi saklanmaz.

    uv run --project adapters-tr python tools/olcum/probe.py --kuru                                                    # (varsayılan) istek atmadan plan
    uv run --project adapters-tr python tools/olcum/probe.py --ev-ip-onayliyorum --iletisim <e-posta ya da URL> --cikti docs/olcum/<tarih>-sunucu.json
    uv run --project adapters-tr python tools/olcum/probe.py --ev-ip-onayliyorum ... --kova cumhurbaskanligi --hedef rg_fihrist   # tek istek, ≥24 saat sonra

(httpx, certifi ve pyyaml adapters-tr ortamındadır; `python tools/olcum/probe.py` da çalışır, bu üçü kuruluysa.)
Yer tutuculu hedefler için `--parametre belge_id=<değer>` (hedefler.yaml'daki `{{ad}}` yer tutucuları).

Ham yanıt örnekleri (isteğe bağlı, Step 7 tek-istek doğrulamaları için): `--ornek-dizini .ornekler`. Verilirse her yanıtın
ham baytları (gövde sınırı 512 KiB; sıkıştırma çözülmüş) `<dizin>/<kimlik>.bin`, yanında durum kodu, içerik türü ve
beyan/ölçülen kodlama `<dizin>/<kimlik>.json` olarak yazılır. Varsayılan KAPALIDIR; gövdeler stdout/stderr'e yazılmaz ve
çıktı JSON'una girmez. `.ornekler/` git'te yok sayılır. Karar metinleri kişisel veri içerebilir: bir örnek fixture'a
dönüşmeden önce PII kuralından (spec §5.7.6 md. 10; Task 10) geçirilmelidir; ham örnek asla commit edilmez.

Kurallar (Global Constraints):

- TLS doğrulaması hiçbir yerde kapatılmaz: bağlam `ssl.create_default_context(cafile=certifi.where())`.
  Ara sertifika eksikse yalnız hata sınıfı kaydedilir (`tls_dogrulama: "eksik_ara"`); zinciri kurulum sahibi
  `openssl s_client -showcerts` ile inceler, ara sertifikayı CA'nın resmî deposundan parmak iziyle doğrulayıp
  `adapters-tr/hukuk_tr/certs/<host>.pem` altına ekler (docs/kurulum.md).
- CAPTCHA/WAF aşılmaz. İşaret görülürse (ya da 403/418/428/429, ya da yanıt alınamazsa) aynı kovanın kalan
  hedefleri bu çalıştırmada atlanır: ardışık denemeyle engel uzatılmaz.
- `kova: cumhurbaskanligi` hedefleri varsayılan olarak ATLANIR (aynı IP'yi RG, mevzuat.gov.tr ve KAYSIS birlikte
  kesti; ölçüm raporu, 4. tur). Yalnız `--kova cumhurbaskanligi` ile ve son ölçümden ≥24 saat sonra çalışır.
- Çerez gönderilmez (her ölçüm yeni bir istemciyle yapılır), `Origin` gönderilmez, yönlendirme izlenmez,
  ortam proxy'leri kullanılmaz (`trust_env=False`): ölçülen şey bu makinenin doğrudan çıkışıdır.
- Host başına istekler arası ≥3,5 sn, `cumhurbaskanligi` kovasında hostlar arası da ≥3 sn beklenir; bekleme
  önceki isteğin BİTİŞİNDEN sayılır. Eşzamanlılık 1.
- User-Agent: `loop-hukuk-altyapi/<sürüm> (+<iletişim>)`; iletişim adresi HER ZAMAN gerekir (`olc` iletişimsiz UA'yı
  reddeder, CLI iletişim olmadan çalışmaz). İletişim adresi çıktı dosyasına yazılmaz.

Bu dosya `hukuk_tr` paketinden hiçbir şey içe aktarmaz; bağımsız bir CLI'dır.
"""

import argparse
import codecs
import dataclasses
import json
import os
import re
import ssl
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import certifi
import httpx
import yaml

SURUM = "0.1.0"
VARSAYILAN_HEDEFLER = Path(__file__).with_name("hedefler.yaml")

HOST_ARALIGI_SN = 3.5
KOVA_ARALIKLARI_SN = {"cumhurbaskanligi": 3.0}  # Global Constraints: 1 istek / 3 sn (hostlar arası dahil)
VARSAYILAN_ATLANAN_KOVA = "cumhurbaskanligi"
# KAPALI kaynakların (sources/yargitay.yaml durum: kapali; sources/kapali.yaml seddk, kaysis) hedefleri varsayılan kümede yoktur: Cloudflare çıkışından da açılmıyorlar
# ve bu makineden denemek yalnız engeli uzatır. Önekler `sources/` kayıtlarıyla testle eşleştirilir (test_kapali_kaynak_oneki_kayitlarla_tutarli).
KAPALI_KAYNAK_ONEKLERI = ("yargitay_", "seddk_", "kaysis_")
YALNIZ_WORKER_ONEKLERI = ("kurul_", "diyanet_")  # yalnız ölçüm Worker'ından (Cloudflare çıkışı) denenir; bu betik hiçbir seçimle istek atmaz
EV_IP_BAYRAGI = "--ev-ip-onayliyorum"
ZAMAN_ASIMI_SN = 20.0
GOVDE_SINIRI_BAYT = 512 * 1024
ENGEL_KODLARI = (403, 418, 428, 429)

# Küçük harfli arama dizgileri. gateway/src/olcum.ts içindeki liste ile AYNI olmalı (test denetler).
CAPTCHA_ISARETLERI = (
    "displaycaptcha",  # isDisplayCaptcha / DisplayCaptcha
    "recaptchatimeout",
    "data-sitekey",
    "cf-turnstile",
    "g-recaptcha",
    "recaptcha/api",
    "grecaptcha",
)

_AD = re.compile(r"[a-z][a-z0-9_]*")
_PARAMETRE_AD = re.compile(r"[a-z_][a-z0-9_]*")
_PARAMETRE_DEGER = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}")
_YER_TUTUCU = re.compile(r"\{\{([a-z_][a-z0-9_]*)\}\}")
_UA_KALIBI = re.compile(r"loop-hukuk-altyapi/\S+ \(\+[^()\r\n]+\)")
_YASAK_BASLIKLAR = {"cookie", "set-cookie", "origin", "authorization", "proxy-authorization", "host", "user-agent"}
_HEDEF_ALANLARI = {"kimlik", "kova", "method", "url", "govde", "basliklar", "yol"}
_TURKCE_HARFLER = frozenset("şŞğĞıİçÇöÖüÜ")
_META_CHARSET = re.compile(rb"<meta[^>]+?charset\s*=\s*[\"']?\s*([A-Za-z0-9_.:\-]+)", re.IGNORECASE)
_BASLIK_CHARSET = re.compile(r"charset\s*=\s*[\"']?([^\s;\"']+)", re.IGNORECASE)


# --- tipler ---------------------------------------------------------------------------------------


class HedefHatasi(ValueError):
    """hedefler.yaml geçersiz."""


class KosuHatasi(ValueError):
    """Çalıştırma isteği geçersiz (bilinmeyen hedef kimliği gibi)."""


class ParametreEksik(Exception):
    def __init__(self, ad: str) -> None:
        super().__init__(ad)
        self.ad = ad


@dataclass(frozen=True)
class Hedef:
    kimlik: str
    kova: str
    method: str
    url: str
    govde: Any = None
    basliklar: dict[str, str] | None = None


@dataclass(frozen=True)
class OlcumSonucu:
    """Tek isteğin ölçümü. `el_sikisma_asamasi`: başarısızlığın olduğu aşama; başarıda `None`.

    `tls_dogrulama`: "tamam" (el sıkışma bitti ve sertifika doğrulandı), "eksik_ara" (yalnız "unable to get
    local issuer certificate"), "hata" (diğer her başarısızlık; TCP aşamasında kalındıysa TLS hiç denenmemiştir,
    bunu `el_sikisma_asamasi: "tcp"` söyler).
    """

    kimlik: str
    host: str
    url: str
    http_kodu: int | None
    sure_ms: int
    icerik_turu: str | None
    hata: str | None
    tls_dogrulama: str
    tls_hata_sinifi: str | None
    el_sikisma_asamasi: str | None
    beyan_charset: str | None
    olculen_charset: str | None
    captcha_isaretleri: list[str]


@dataclass
class KosuSonucu:
    sonuclar: list[OlcumSonucu]
    atlananlar: list[dict[str, str]]


# --- hedefler.yaml --------------------------------------------------------------------------------


def host_al(url: str) -> str:
    return urlsplit(url).hostname or ""


def _hedef_olustur(ham: Any, sira: int) -> Hedef:
    ne = f"hedefler[{sira}]"
    if not isinstance(ham, dict):
        raise HedefHatasi(f"{ne}: bir nesne olmalı")
    fazla = sorted(set(ham) - _HEDEF_ALANLARI)
    if fazla:
        raise HedefHatasi(f"{ne}: bilinmeyen alan(lar): {', '.join(map(str, fazla))}")
    for alan in ("kimlik", "kova", "method", "url"):
        if not isinstance(ham.get(alan), str) or not ham[alan]:
            raise HedefHatasi(f"{ne}: '{alan}' dolu bir dizgi olmalı")
    kimlik = ham["kimlik"]
    if not _AD.fullmatch(kimlik):
        raise HedefHatasi(f"{ne}: kimlik küçük harf, rakam ve _ içermeli: {kimlik!r}")
    ne = f"hedef {kimlik}"
    if not _AD.fullmatch(ham["kova"]):
        raise HedefHatasi(f"{ne}: kova küçük harf, rakam ve _ içermeli")
    if ham["method"] not in ("GET", "POST"):
        raise HedefHatasi(f"{ne}: method GET ya da POST olmalı")

    parca = urlsplit(ham["url"])
    if parca.scheme != "https" or not parca.hostname:
        raise HedefHatasi(f"{ne}: url https ile başlayan ve host içeren bir adres olmalı")
    if "@" in parca.netloc or "{{" in parca.netloc:
        raise HedefHatasi(f"{ne}: url host'unda kullanıcı bilgisi ya da yer tutucu olamaz")
    if parca.fragment:
        raise HedefHatasi(f"{ne}: url parça (#) içeremez")

    govde = ham.get("govde")
    if govde is not None:
        if ham["method"] != "POST":
            raise HedefHatasi(f"{ne}: GET hedefinde govde olamaz")
        if not isinstance(govde, (dict, list)):
            raise HedefHatasi(f"{ne}: govde nesne ya da liste olmalı")
        try:
            json.dumps(govde, ensure_ascii=False)
        except (TypeError, ValueError) as hata:
            raise HedefHatasi(f"{ne}: govde JSON'a çevrilemiyor: {hata}") from None

    basliklar = ham.get("basliklar")
    if basliklar is not None:
        if not isinstance(basliklar, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in basliklar.items()):
            raise HedefHatasi(f"{ne}: basliklar ad→değer (dizgi) eşlemesi olmalı")
        for ad in basliklar:
            if ad.lower() in _YASAK_BASLIKLAR:
                raise HedefHatasi(f"{ne}: yasak başlık: {ad.lower()} (çerez ve Origin gönderilmez, UA probe'dan gelir)")

    # Köprülü hedef yalnız ölçüm Worker'ınındır; `kurul_` önekini probe hiçbir seçimle çalıştırmaz.
    if "yol" in ham and (ham["yol"] != "kopru" or ham["method"] != "GET" or not kimlik.startswith("kurul_")):
        raise HedefHatasi(f"{ne}: yol yalnız 'kopru' olabilir; GET ve kurul_ önekli hedefte")
    return Hedef(kimlik=kimlik, kova=ham["kova"], method=ham["method"], url=ham["url"], govde=govde, basliklar=basliklar)


def hedefleri_yukle(yol: Path | str) -> list[Hedef]:
    """hedefler.yaml'ı okur ve doğrular; sırayı korur."""
    try:
        veri = yaml.safe_load(Path(yol).read_text(encoding="utf-8").lstrip("\ufeff"))
    except (OSError, yaml.YAMLError) as hata:
        raise HedefHatasi(f"{yol}: okunamadı: {hata}") from None
    if not isinstance(veri, dict) or not isinstance(veri.get("hedefler"), list):
        raise HedefHatasi(f"{yol}: kök nesnede 'hedefler' listesi olmalı")
    hedefler = [_hedef_olustur(h, i) for i, h in enumerate(veri["hedefler"])]
    gorulen: set[str] = set()
    for h in hedefler:
        if h.kimlik in gorulen:
            raise HedefHatasi(f"hedef kimliği tekrar ediyor: {h.kimlik}")
        gorulen.add(h.kimlik)
    if not hedefler:
        raise HedefHatasi(f"{yol}: hedef listesi boş")
    return hedefler


# --- parametreler ({{ad}} yer tutucuları) -----------------------------------------------------------


def parametreleri_oku(girdiler: Sequence[str]) -> dict[str, str]:
    """`ad=değer` çiftleri. Değer yola ve gövdeye girdiği için dar bir karakter kümesiyle sınırlıdır."""
    sonuc: dict[str, str] = {}
    for girdi in girdiler:
        ad, ayrac, deger = girdi.partition("=")
        if not ayrac or not _PARAMETRE_AD.fullmatch(ad):
            raise ValueError(f"parametre 'ad=değer' biçiminde olmalı (ad küçük harf/rakam/_): {girdi!r}")
        if not _PARAMETRE_DEGER.fullmatch(deger):
            raise ValueError(f"parametre değeri harf/rakam ile başlamalı, yalnız harf, rakam, . _ - içermeli, ≤100 karakter: {ad}")
        sonuc[ad] = deger
    return sonuc


def _dizgileri_gez(deger: Any):
    if isinstance(deger, str):
        yield deger
    elif isinstance(deger, dict):
        for v in deger.values():
            yield from _dizgileri_gez(v)
    elif isinstance(deger, list):
        for v in deger:
            yield from _dizgileri_gez(v)


def _dizgileri_donustur(deger: Any, f: Callable[[str], str]) -> Any:
    if isinstance(deger, str):
        return f(deger)
    if isinstance(deger, dict):
        return {k: _dizgileri_donustur(v, f) for k, v in deger.items()}
    if isinstance(deger, list):
        return [_dizgileri_donustur(v, f) for v in deger]
    return deger


def yer_tutucular(h: Hedef) -> list[str]:
    adlar = [m.group(1) for s in [h.url, *_dizgileri_gez(h.govde)] for m in _YER_TUTUCU.finditer(s)]
    return list(dict.fromkeys(adlar))


def parametre_uygula(h: Hedef, parametreler: Mapping[str, str]) -> Hedef:
    eksik = next((ad for ad in yer_tutucular(h) if ad not in parametreler), None)
    if eksik is not None:
        raise ParametreEksik(eksik)

    def degistir(metin: str) -> str:
        return _YER_TUTUCU.sub(lambda m: parametreler[m.group(1)], metin)

    return dataclasses.replace(h, url=degistir(h.url), govde=_dizgileri_donustur(h.govde, degistir))


# --- ölçüm: TLS, kodlama, captcha ------------------------------------------------------------------


def tls_baglami() -> ssl.SSLContext:
    """Doğrulaması AÇIK bağlam: certifi CA paketi, sertifika zorunlu, host adı denetimi açık."""
    return ssl.create_default_context(cafile=certifi.where())


class AsamaIzleyici:
    """httpcore "trace" eklentisi: istek yaşam döngüsünde en son BAŞLAYAN aşama (tcp, tls ya da http)."""

    def __init__(self) -> None:
        self.son: str | None = None

    def __call__(self, olay: str, bilgi: Any) -> None:
        if not olay.endswith(".started"):
            return
        if olay.startswith("connection.connect_tcp"):
            self.son = "tcp"
        elif olay.startswith("connection.start_tls"):
            self.son = "tls"
        elif olay.startswith(("http11.", "http2.")):
            self.son = "http"


def _zincir(hata: BaseException) -> list[BaseException]:
    zincir: list[BaseException] = []
    while hata is not None and not any(hata is e for e in zincir) and len(zincir) < 10:
        zincir.append(hata)
        hata = hata.__cause__ or hata.__context__
    return zincir


def _dogrulama_mesaji(hata: ssl.SSLCertVerificationError) -> str:
    return getattr(hata, "verify_message", None) or str(hata)


def el_sikisma_siniflandir(hata: BaseException, izlenen: str | None = None) -> tuple[str, str | None, str]:
    """Başarısız isteği `(tls_dogrulama, tls_hata_sinifi, el_sikisma_asamasi)` üçlüsüne çevirir.

    Aşama, izleyici (`AsamaIzleyici`) bir şey gördüyse oradan; görmediyse (taklit/ham istisna) istisna
    türünden çıkarılır: SSL hatası ve bağlantı sıfırlanması bağlantı kurulurken "tls", reddedilen bağlantı,
    DNS ve bağlantı zaman aşımı "tcp", yanıt aşamasındaki httpx hataları "http".
    """
    zincir = _zincir(hata)
    sertifika = next((e for e in zincir if isinstance(e, ssl.SSLCertVerificationError)), None)
    ssl_hatasi = next((e for e in zincir if isinstance(e, ssl.SSLError)), None)
    sifirlama = next((e for e in zincir if isinstance(e, (ConnectionResetError, ConnectionAbortedError))), None)

    if izlenen:
        asama = izlenen
    elif sertifika or ssl_hatasi:
        asama = "tls"
    elif isinstance(hata, httpx.HTTPError) and not isinstance(hata, (httpx.ConnectError, httpx.ConnectTimeout)):
        asama = "http"
    elif sifirlama:
        asama = "tls"
    else:
        asama = "tcp"

    if asama == "http":
        return "tamam", None, "http"  # el sıkışma bitmişti
    if sertifika is not None and "unable to get local issuer certificate" in _dogrulama_mesaji(sertifika).lower():
        return "eksik_ara", type(sertifika).__name__, asama
    ozel = sertifika or ssl_hatasi or sifirlama or zincir[-1]
    return "hata", (type(ozel).__name__ if asama == "tls" else None), asama


def _hata_metni(hata: BaseException) -> str:
    metin = f"{type(hata).__name__}: {hata}"
    kok = _zincir(hata)[-1]
    if kok is not hata:
        metin += f" (neden: {type(kok).__name__})"
    return metin[:300]


def icerik_turu_al(baslik: str | None) -> str | None:
    if not baslik:
        return None
    return baslik.split(";")[0].strip().lower() or None


def beyan_charset_bul(baslik: str | None, govde: bytes) -> str | None:
    """Beyan edilen kodlama: önce Content-Type başlığı, yoksa HTML meta (ilk 16 KiB)."""
    if baslik and (e := _BASLIK_CHARSET.search(baslik)):
        return e.group(1).lower()
    if e := _META_CHARSET.search(govde[:16384]):
        return e.group(1).decode("ascii").lower()
    return None


def charset_olc(govde: bytes, kesildi: bool = False) -> str | None:
    """Bayttan ölçülen kodlama: "ascii", "utf-8", "windows-1254" (Türkçe harf içeriyorsa) ya da "bilinmiyor"."""
    if not govde:
        return None
    if govde.isascii():
        return "ascii"
    try:
        # gövde sınırda kesildiyse son çok baytlı karakter yarım olabilir: final=False bunu hata saymaz
        codecs.getincrementaldecoder("utf-8")().decode(govde, final=not kesildi)
        return "utf-8"
    except UnicodeDecodeError:
        pass
    try:
        metin = govde.decode("cp1254")
    except UnicodeDecodeError:
        return "bilinmiyor"
    return "windows-1254" if _TURKCE_HARFLER & set(metin) else "bilinmiyor"


def captcha_isaretleri_bul(govde: bytes, basliklar: httpx.Headers) -> list[str]:
    metin = govde.decode("latin-1").lower()
    bulunan = [isaret for isaret in CAPTCHA_ISARETLERI if isaret in metin]
    bulunan += sorted({f"header:{ad.lower()}" for ad in basliklar.keys() if ad.lower().startswith("x-captcha")})
    return bulunan


def _govdeyi_oku(yanit: httpx.Response) -> tuple[bytes, bool]:
    parcalar: list[bytes] = []
    toplam = 0
    for parca in yanit.iter_bytes():
        kalan = GOVDE_SINIRI_BAYT - toplam
        if len(parca) > kalan:
            parcalar.append(parca[:kalan])
            return b"".join(parcalar), True
        parcalar.append(parca)
        toplam += len(parca)
    return b"".join(parcalar), False


def olc(
    hedef: Hedef,
    *,
    ua: str,
    saat: Callable[[], float] = time.monotonic,
    ssl_ctx: ssl.SSLContext | None = None,
    transport: httpx.BaseTransport | None = None,
    ornek_dizini: Path | None = None,
) -> OlcumSonucu:
    """Tek hedefe tek istek atar ve ölçer. Ağ başarısızlığında istisna fırlatmaz: her başarısızlık bir sonuç satırıdır.

    `ua` zorunludur ve iletişim adresi taşımalıdır (`ua_uret` üretir); yoksa istek atılmadan `ValueError`.
    `ornek_dizini` verilirse yanıt alındığında ham baytlar ve yan dosya oraya yazılır (başarısız isteklerde yazılmaz).
    `transport` yalnız testler içindir (ağsız istek ve istisna zinciri enjeksiyonu); CLI onu vermez.
    """
    if not _UA_KALIBI.fullmatch(ua):
        raise ValueError("User-Agent 'loop-hukuk-altyapi/<sürüm> (+<iletişim>)' biçiminde ve iletişim adresli olmalı (ua_uret)")
    host = host_al(hedef.url)
    basliklar = dict(hedef.basliklar or {})
    icerik: bytes | None = None
    if hedef.govde is not None:
        icerik = json.dumps(hedef.govde, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if not any(ad.lower() == "content-type" for ad in basliklar):
            basliklar["Content-Type"] = "application/json"

    izleyici = AsamaIzleyici()
    kod: int | None = None
    tur: str | None = None
    ornek: tuple[bytes, bool] | None = None
    baslangic = saat()
    try:
        with httpx.Client(
            verify=ssl_ctx or tls_baglami(),
            transport=transport,
            trust_env=False,
            follow_redirects=False,
            timeout=httpx.Timeout(ZAMAN_ASIMI_SN),
            headers={"User-Agent": ua},
        ) as istemci:
            with istemci.stream(hedef.method, hedef.url, content=icerik, headers=basliklar, extensions={"trace": izleyici}) as yanit:
                kod = yanit.status_code
                baslik = yanit.headers.get("content-type")
                tur = icerik_turu_al(baslik)
                govde, kesildi = _govdeyi_oku(yanit)
                bitis = saat()
                sonuc = OlcumSonucu(
                    kimlik=hedef.kimlik,
                    host=host,
                    url=hedef.url,
                    http_kodu=kod,
                    sure_ms=round((bitis - baslangic) * 1000),
                    icerik_turu=tur,
                    hata=None,
                    tls_dogrulama="tamam",
                    tls_hata_sinifi=None,
                    el_sikisma_asamasi=None,
                    beyan_charset=beyan_charset_bul(baslik, govde),
                    olculen_charset=charset_olc(govde, kesildi),
                    captcha_isaretleri=captcha_isaretleri_bul(govde, yanit.headers),
                )
                ornek = (govde, kesildi)
    except Exception as hata:  # noqa: BLE001 — ölçüm aracı: her başarısızlık bir sonuç satırı olur
        bitis = saat()
        tls_dogrulama, tls_sinifi, asama = el_sikisma_siniflandir(hata, izleyici.son)
        ornek = None
        sonuc = OlcumSonucu(
            kimlik=hedef.kimlik,
            host=host,
            url=hedef.url,
            http_kodu=kod,
            sure_ms=round((bitis - baslangic) * 1000),
            icerik_turu=tur,
            hata=_hata_metni(hata),
            tls_dogrulama=tls_dogrulama,
            tls_hata_sinifi=tls_sinifi,
            el_sikisma_asamasi=asama,
            beyan_charset=None,
            olculen_charset=None,
            captcha_isaretleri=[],
        )
    if ornek_dizini is not None and ornek is not None:
        _ornek_yaz(ornek_dizini, sonuc, *ornek)  # ağ hatası sayılmasın diye try dışında
    return sonuc


def _ornek_yaz(dizin: Path, sonuc: OlcumSonucu, govde: bytes, kesildi: bool) -> None:
    """Ham yanıt örneği: `<kimlik>.bin` (bayt) ve `<kimlik>.json` (durum, içerik türü, beyan/ölçülen kodlama)."""
    if not _AD.fullmatch(sonuc.kimlik):
        raise ValueError(f"örnek dosyası için geçersiz hedef kimliği: {sonuc.kimlik!r}")
    dizin.mkdir(parents=True, exist_ok=True)
    (dizin / f"{sonuc.kimlik}.bin").write_bytes(govde)
    yan = {
        "kimlik": sonuc.kimlik,
        "http_kodu": sonuc.http_kodu,
        "icerik_turu": sonuc.icerik_turu,
        "beyan_charset": sonuc.beyan_charset,
        "olculen_charset": sonuc.olculen_charset,
        "bayt": len(govde),
        "kesildi": kesildi,
    }
    (dizin / f"{sonuc.kimlik}.json").write_text(json.dumps(yan, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


# --- çalıştırma: seçim, bekleme, devre ---------------------------------------------------------------


def _atlanan(h: Hedef, neden: str) -> dict[str, str]:
    return {"kimlik": h.kimlik, "kova": h.kova, "neden": neden}


def kapali_kaynak_mi(h: Hedef) -> bool:
    return h.kimlik.startswith(KAPALI_KAYNAK_ONEKLERI)


def plan(
    hedefler: Sequence[Hedef],
    *,
    kovalar: Sequence[str] | None = None,
    hedef_kimlikleri: Sequence[str] | None = None,
    parametreler: Mapping[str, str] | None = None,
) -> tuple[list[Hedef], list[dict[str, str]]]:
    """Çalışacak hedefler (parametreler uygulanmış) ve nedenleriyle atlananlar. İstek atmaz.

    Varsayılan kümede yoktur: `cumhurbaskanligi` kovası (yalnız `kovalar` ile) ve KAPALI kaynakların hedefleri (yalnız `kovalar` VE `hedef_kimlikleri` birlikte).
    `YALNIZ_WORKER_ONEKLERI` hedefleri her seçimde atlanır.
    """
    parametreler = parametreler or {}
    if hedef_kimlikleri:
        bilinen = {h.kimlik for h in hedefler}
        bilinmeyen = [k for k in hedef_kimlikleri if k not in bilinen]
        if bilinmeyen:
            raise KosuHatasi(f"bilinmeyen hedef kimliği: {', '.join(bilinmeyen)}")
    if kovalar and hedef_kimlikleri:
        kova_of = {h.kimlik: h.kova for h in hedefler}
        celisen = [f"{k} ({kova_of[k]} kovası)" for k in hedef_kimlikleri if kova_of[k] not in kovalar]
        if celisen:  # sessizce "hiçbir şey çalışmadı" olmasın
            raise KosuHatasi(f"--hedef ile --kova çelişiyor: {', '.join(celisen)}; --kova {', '.join(kovalar)} seçimi bu hedefleri kapsamıyor")
    if kovalar:
        bilinen_kovalar = {h.kova for h in hedefler}
        bilinmeyen = [k for k in kovalar if k not in bilinen_kovalar]
        if bilinmeyen:  # yazım hatası sessizce "hiçbir şey çalışmadı" olmasın
            raise KosuHatasi(f"bilinmeyen kova: {', '.join(bilinmeyen)} (var olanlar: {', '.join(sorted(bilinen_kovalar))})")

    calisacak: list[Hedef] = []
    atlanan: list[dict[str, str]] = []
    for h in hedefler:
        if hedef_kimlikleri and h.kimlik not in hedef_kimlikleri:
            continue
        if kovalar and h.kova not in kovalar:
            continue
        if h.kimlik.startswith(YALNIZ_WORKER_ONEKLERI):
            atlanan.append(_atlanan(h, "yalniz_cloudflare_cikisi"))
            continue
        if not kovalar and h.kova == VARSAYILAN_ATLANAN_KOVA:
            atlanan.append(_atlanan(h, "cumhurbaskanligi_varsayilan_atlanir"))
            continue
        if kapali_kaynak_mi(h) and not (kovalar and hedef_kimlikleri):
            atlanan.append(_atlanan(h, "kapali_kaynak_varsayilan_atlanir"))
            continue
        try:
            calisacak.append(parametre_uygula(h, parametreler))
        except ParametreEksik as eksik:
            atlanan.append(_atlanan(h, f"parametre_eksik:{eksik.ad}"))
    return calisacak, atlanan


def devre_sebebi(s: OlcumSonucu) -> str | None:
    """Kovanın kalan hedeflerini durduran sonuç: captcha, engel kodu ya da yanıt alınamaması.

    Eksik ara sertifika (`eksik_ara`) beklenen bir zincir sorunudur, engel belirtisi değildir: kovayı durdurmaz.
    Sıfırlama, zaman aşımı ve diğer yanıtsızlıklar durdurur.
    """
    if s.tls_dogrulama == "eksik_ara":
        return None
    if s.captcha_isaretleri:
        return "insan_dogrulamasi"
    if s.http_kodu in ENGEL_KODLARI:
        return f"http_{s.http_kodu}"
    if s.http_kodu is None:
        return "yanit_alinamadi"
    return None


def kos(
    hedefler: Sequence[Hedef],
    *,
    kovalar: Sequence[str] | None = None,
    hedef_kimlikleri: Sequence[str] | None = None,
    parametreler: Mapping[str, str] | None = None,
    saat: Callable[[], float] = time.monotonic,
    uyku: Callable[[float], None] = time.sleep,
    olc_fn: Callable[[Hedef], OlcumSonucu] | None = None,
    ua: str | None = None,
    ilerleme: Callable[[OlcumSonucu], None] | None = None,
    ornek_dizini: Path | None = None,
    ev_ip_onayi: bool = False,
) -> KosuSonucu:
    """Hedefleri sırayla (eşzamanlılık 1) ölçer. `kovalar` verilmezse `cumhurbaskanligi` kovası ve kapalı kaynakların hedefleri atlanır.

    `olc_fn` verilmezse `olc` kullanılır (GERÇEK AĞ): bu yol yalnız `ev_ip_onayi=True` ile açılır, yoksa `KosuHatasi` (istek atılmadan). `ua` verilmediyse
    `ua_uret(None)` ile HUKUK_TR_UA_ILETISIM'den kurulur ve iletişim yoksa `ValueError` fırlatılır (istek atılmadan). `ornek_dizini` yalnız bu varsayılan `olc` için geçerlidir.
    """
    calisacak, atlanan = plan(hedefler, kovalar=kovalar, hedef_kimlikleri=hedef_kimlikleri, parametreler=parametreler)
    if olc_fn is None:
        if not ev_ip_onayi:
            raise KosuHatasi(f"gerçek ağ ölçümü ev IP'sinden kaynak sitelere istek atar: yalnız açık onayla çalışır ({EV_IP_BAYRAGI} / ev_ip_onayi=True)")
        ua_degeri = ua if ua is not None else ua_uret(None)
        ctx = tls_baglami()

        def olc_fn(h: Hedef) -> OlcumSonucu:
            return olc(h, ua=ua_degeri, saat=saat, ssl_ctx=ctx, ornek_dizini=ornek_dizini)

    sonuclar: list[OlcumSonucu] = []
    acik_devreler: dict[str, str] = {}
    son_host: dict[str, float] = {}
    son_kova: dict[str, float] = {}
    for h in calisacak:
        if h.kova in acik_devreler:
            atlanan.append(_atlanan(h, f"devre_acik:{acik_devreler[h.kova]}"))
            continue
        host = host_al(h.url)
        simdi = saat()
        gerekli = 0.0
        if host in son_host:
            gerekli = max(gerekli, son_host[host] + HOST_ARALIGI_SN - simdi)
        aralik = KOVA_ARALIKLARI_SN.get(h.kova)
        if aralik is not None and h.kova in son_kova:
            gerekli = max(gerekli, son_kova[h.kova] + aralik - simdi)
        if gerekli > 0:
            uyku(gerekli)

        sonuc = olc_fn(h)
        sonuclar.append(sonuc)
        if ilerleme:
            ilerleme(sonuc)
        bitis = saat()
        son_host[host] = bitis
        son_kova[h.kova] = bitis
        sebep = devre_sebebi(sonuc)
        if sebep:
            acik_devreler[h.kova] = sebep
    return KosuSonucu(sonuclar=sonuclar, atlananlar=atlanan)


# --- CLI -------------------------------------------------------------------------------------------


def ua_uret(iletisim: str | None) -> str:
    deger = (iletisim if iletisim is not None else os.environ.get("HUKUK_TR_UA_ILETISIM", "")).strip()
    if not deger:
        raise ValueError("User-Agent için iletişim adresi gerekli: --iletisim <e-posta ya da URL> ya da HUKUK_TR_UA_ILETISIM ortam değişkeni")
    if any(c in deger for c in "()\r\n"):
        raise ValueError("iletişim adresi parantez ya da satır sonu içeremez")
    return f"loop-hukuk-altyapi/{SURUM} (+{deger})"


def _arguman_ayristirici() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="probe.py",
        description="Aşama 0 sunucu-tarafı ölçümü: her hedefe tek istek; HTTP kodu, TLS, kodlama, captcha, süre.",
    )
    ap.add_argument("--cikti", help="JSON çıktı dosyası (verilmezse stdout)")
    ap.add_argument("--hedefler", default=str(VARSAYILAN_HEDEFLER), help="hedef listesi (varsayılan: hedefler.yaml)")
    ap.add_argument("--kova", action="append", default=[], help="yalnız bu kovanın hedefleri (tekrarlanabilir); cumhurbaskanligi yalnız böyle çalışır")
    ap.add_argument("--hedef", action="append", default=[], help="yalnız bu kimlikli hedef (tekrarlanabilir)")
    ap.add_argument("--parametre", action="append", default=[], help="yer tutucu değeri ad=değer (tekrarlanabilir)")
    ap.add_argument("--iletisim", help="User-Agent iletişim adresi (ya da HUKUK_TR_UA_ILETISIM)")
    ap.add_argument("--kuru", action="store_true", help="istek atmadan planlanan/atlanacak hedefleri yaz (VARSAYILAN davranış; onay bayrağıyla birlikte verilirse yine istek atılmaz)")
    ap.add_argument(
        EV_IP_BAYRAGI,
        dest="ev_ip_onayi",
        action="store_true",
        help="CANLI koşu: bu makinenin (ev) IP'sinden kaynak sitelere gerçek istek at. Bayraksız her koşu kuru koşudur. Esas yol ölçüm Worker'ıdır (docs/kurulum.md §C)",
    )
    ap.add_argument(
        "--ornek-dizini",
        help="ham yanıt örneklerini <dizin>/<kimlik>.bin (+ .json yan dosyası) olarak yaz (varsayılan KAPALI; kişisel veri içerebilir: "
        "fixture olmadan önce PII kuralından geçmeli, commit edilmez; .ornekler/ git'te yok sayılır)",
    )
    return ap


def _atlanan_metni(a: dict[str, str]) -> str:
    ipucu = ""
    if a["neden"] == "cumhurbaskanligi_varsayilan_atlanir":
        ipucu = " (cumhurbaskanligi kovası yalnız --kova cumhurbaskanligi ile ve son ölçümden ≥24 saat sonra çalışır)"
    elif a["neden"] == "kapali_kaynak_varsayilan_atlanir":
        ipucu = " (kapalı kaynak: yalnız --kova <kova> ve --hedef <kimlik> birlikte verilirse çalışır)"
    elif a["neden"] == "yalniz_cloudflare_cikisi":
        ipucu = " (yalnız ölçüm Worker'ından denenir; bu betikte açan seçenek yok)"
    return f"{a['neden']}{ipucu}"


KURU_KOSU_UYARISI = (
    f"KURU KOŞU: hiçbir istek atılmadı (varsayılan). Canlı koşu {EV_IP_BAYRAGI} ister; esas ölçüm yolu ölçüm Worker'ıdır "
    "(cd gateway && npx wrangler dev --remote -c wrangler.olcum.jsonc; docs/kurulum.md §C)."
)
CANLI_KOSU_UYARISI = (
    "UYARI: CANLI KOŞU. Bu makinenin (ev) IP'sinden kaynak sitelere GERÇEK istek atılacak. Kullanıcı kuralı: ev IP'sinden kaynak sitelere istek atılmaz; "
    "Cumhurbaşkanlığı siteleri (RG, mevzuat.gov.tr, KAYSIS) bu IP'yi daha önce kesti, Yargıtay 403 verdi. Esas yol ölçüm Worker'ıdır "
    "(cd gateway && npx wrangler dev --remote -c wrangler.olcum.jsonc). Devam ediliyor çünkü " + EV_IP_BAYRAGI + " verildi; engel belirtisinde kova durur, ardışık deneme yapılmaz."
)


def _yaz_utf8(akis: Any) -> None:
    if hasattr(akis, "reconfigure"):
        akis.reconfigure(encoding="utf-8")


def main(
    argumanlar: Sequence[str] | None = None,
    *,
    saat: Callable[[], float] = time.monotonic,
    uyku: Callable[[float], None] = time.sleep,
) -> int:
    _yaz_utf8(sys.stdout)
    _yaz_utf8(sys.stderr)
    args = _arguman_ayristirici().parse_args(argumanlar)
    try:
        hedefler = hedefleri_yukle(args.hedefler)
        parametreler = parametreleri_oku(args.parametre)
        calisacak, atlanan = plan(hedefler, kovalar=args.kova, hedef_kimlikleri=args.hedef, parametreler=parametreler)
        if args.kuru or not args.ev_ip_onayi:  # VARSAYILAN KURU: canlı koşu yalnız açık onay bayrağıyla (iletişim adresi koruma sayılmaz)
            for h in calisacak:
                print(f"planlanan: {h.kimlik} ({h.kova}) {h.method} {host_al(h.url)}")
            for a in atlanan:
                print(f"atlanacak: {a['kimlik']} ({a['kova']}) — {_atlanan_metni(a)}")
            if not args.kuru:
                print(KURU_KOSU_UYARISI, file=sys.stderr)
            return 0
        ua = ua_uret(args.iletisim)
    except ValueError as hata:  # HedefHatasi ve KosuHatasi de ValueError'dır
        print(f"hata: {hata}", file=sys.stderr)
        return 2

    print(CANLI_KOSU_UYARISI, file=sys.stderr)  # ilk istekten ÖNCE
    ornek_dizini = Path(args.ornek_dizini) if args.ornek_dizini else None
    if ornek_dizini is not None:
        try:
            ornek_dizini.mkdir(parents=True, exist_ok=True)  # yazılamıyorsa hiçbir istek atılmadan dur
        except OSError as hata:
            print(f"hata: örnek dizini oluşturulamadı: {hata}", file=sys.stderr)
            return 2
        print(
            f"UYARI: ham yanıt örnekleri {ornek_dizini} altına yazılacak; kişisel veri içerebilir, commit edilmez, "
            "fixture olmadan önce PII kuralından geçirilmelidir.",
            file=sys.stderr,
        )

    if VARSAYILAN_ATLANAN_KOVA in args.kova:
        print(
            "UYARI: cumhurbaskanligi kovası (RG, mevzuat.gov.tr, KAYSIS) son ölçümden en az 24 saat sonra çalıştırılmalı "
            "(ölçüm raporu, 4. tur); engel belirtisinde kova bu çalıştırmada durdurulur.",
            file=sys.stderr,
        )

    def ilerleme(s: OlcumSonucu) -> None:
        print(f"{s.kimlik}: http={s.http_kodu} aşama={s.el_sikisma_asamasi} tls={s.tls_dogrulama} {s.sure_ms} ms", file=sys.stderr)

    kosu = kos(
        hedefler,
        kovalar=args.kova,
        hedef_kimlikleri=args.hedef,
        parametreler=parametreler,
        saat=saat,
        uyku=uyku,
        ua=ua,
        ilerleme=ilerleme,
        ornek_dizini=ornek_dizini,
        ev_ip_onayi=True,  # yukarıda bayrakla doğrulandı
    )
    for a in kosu.atlananlar:
        print(f"atlandı: {a['kimlik']} — {_atlanan_metni(a)}", file=sys.stderr)

    cikti = {
        "surum": SURUM,
        "zaman_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "kovalar": sorted(args.kova),
        "sonuclar": [dataclasses.asdict(s) for s in kosu.sonuclar],
        "atlananlar": kosu.atlananlar,
    }
    metin = json.dumps(cikti, ensure_ascii=False, indent=2) + "\n"
    if args.cikti:
        yol = Path(args.cikti)
        yol.parent.mkdir(parents=True, exist_ok=True)
        yol.write_text(metin, encoding="utf-8", newline="\n")
    else:
        sys.stdout.write(metin)
    return 0


if __name__ == "__main__":
    sys.exit(main())
