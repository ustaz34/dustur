"""EMEKLİ — TR işçisi HTTP servisi (Task 10): beş adaptörü kimlik doğrulamalı küçük bir HTTP arayüzü olarak sunar.

EMEKLİ (son inceleme 4/5 M-13): mimari yalnız Cloudflare'dir; kapı kaynaklara Cloudflare çıkışından gider ve bu servise (Tunnel, VPC servisi, Access servis
token'ı) ARTIK BAĞLANMAZ. Python ağacı yalnız geliştirme/ölçüm içindir (Python ikizi, fixture ve altın dosya üreticileri). `hukuk-tr` komutu bu yüzden
`EMEKLI_BAYRAGI` (`--emekli-isciyi-baslat`) verilmedikçe açılmaz ve her başlatmada EMEKLİ uyarısı yazar.

Eski tasarım: servis kurucunun KENDİ Türkiye makinesinde çalışır, kapı ona Cloudflare Tunnel üzerinden bağlanırdı. Varsayılan olarak yalnız
`127.0.0.1`'e bağlanır.

Uç noktalar (hepsi `Authorization: Bearer <HUKUK_TR_ANAHTARI>` ister):

- `POST /v1/{kaynak}/{islem}`: gövde JSON nesnesidir ve `contract/schemas/isci.schema.json` →
  `islemler.<kaynak>.<islem>` şemasına uymalıdır. Yanıt `IsciCevabi`: `{"sonuc": ...}` ya da `{"hata": ...}`, HTTP 200.
  (`yargitay.sozluk` sonucu `{"sonuc": {"sozluk": {...}}}` olarak sarılır.)
- `POST /v1/{kaynak}/kanarya`: manifestteki `kanarya.islem` ve `kanarya.govde` ile adaptörün `kanarya`'sı çalışır (gövde yok sayılır).
- `GET /v1/saglik`: `{"surum", "kaynaklar": {kimlik: {"durum", "devre": "kapali"|"acik", "acan_sebep"?}}}`.

Süre sınırı: bir adaptör çağrısı en çok `ISLEM_ZAMAN_ASIMI_SN` (45 sn) sürer (`KaynakIstemcisi`'nin tek istek sınırı 20 sn'dir;
çok istekli işlemler, kova bekleme süreleri ve yerel işleme toplamda bunu aşabilir). Aşılırsa çağrı iptal edilir ve normal
`200 {"hata": {"sebep": "zaman_asimi", "ayrinti": "islem_suresi"}}` döner (500 değil: kaynak hatasıdır; kapı yeniden denemeyi
kendisi karara bağlar).

HTTP kodları: 200 (sonuç ya da kaynak hatası), 400 (`ayristirma/gecersiz_govde`), 401 (anahtar yok/yanlış), 404 (bilinmeyen kaynak ya
da işlem), 405, 413 (gövde > 64 KiB), 500 (`ayristirma/ic_hata`). Hata gövdeleri sabittir; gövde metni, şema iletisi ya da istisna iletisi
hiçbir yanıta ya da günlüğe girmez.

Başlatma (yalnız şu yollarla; ASGI `lifespan` her seferinde aynı denetimi yapar). EMEKLİ: konsol betiği ve `python -m` yolu emeklilik bayrağı ister:

    hukuk-tr --emekli-isciyi-baslat       # konsol betiği: uvicorn'u `access_log=False` ile kendisi başlatır
    python -m hukuk_tr.servis --emekli-isciyi-baslat   # aynısı
    uvicorn hukuk_tr.servis:app --no-access-log --host 127.0.0.1   # bayrak istemez (testler ve ölçüm); EMEKLİ uyarısı yazılmaz

`hukuk_tr/http.py` standart kütüphanenin `http` modülünü GÖLGELER: paket dizini `sys.path`'e girerse (örneğin
`python hukuk_tr/servis.py` ya da dizinin içinden `python -m servis`) `import http` bu dosyaya düşer ve çok sayıda standart
kütüphane modülü bozulur. Bu yüzden dosya doğrudan çalıştırılırsa kendini kapatır. Başlangıç denetimleri (hepsi geçmeden servis açılmaz):

- `HUKUK_TR_ANAHTARI` ≥ 32 bayt (anahtar hiçbir iletiye yazılmaz), `HUKUK_TR_UA_ILETISIM` dolu, `HUKUK_TR_ORTAM` ∈ {uretim, kabul};
- `aktif` her manifestin `politika_hatalari`'sı ve bütün manifestlerin `kova_hatalari`'sı boş (politika ihlali canlı trafiğe çıkmaz);
- her manifest işleminin adaptörde, bir gövde şemasında ve desteklenen bir dönüş tipinde karşılığı var; her adaptörün manifesti var.

Ortam değişkenleri: `HUKUK_TR_ANAHTARI`, `HUKUK_TR_UA_ILETISIM`, `HUKUK_TR_HOST` (127.0.0.1), `HUKUK_TR_PORT` (8787),
`HUKUK_TR_ORTAM` (`uretim` | `kabul`), `HUKUK_TR_KAYNAKLAR` (manifest dizini, isteğe bağlı), `BOZMA` (yalnız `kabul`, K3).

Günlük (`hukuk_tr`, JSON satırı): istek başına `{zaman, kova, kaynak, islem, olay: "cevap", durum: "ok"|"hata", sebep?, sure_ms}`;
500'de ayrıca yalnız istisnanın SINIF ADI (`istisna`). Sorgu, gövde, başlık, istemci adresi ve anahtar hiçbir koşulda yazılmaz.
"""

if __name__ == "__main__" and not __package__:  # `python hukuk_tr/servis.py`: sys.path[0] paket dizini olur ve `http.py` stdlib'i gölgeler
    raise SystemExit(
        "hukuk_tr/servis.py doğrudan çalıştırılamaz (paket dizinindeki http.py standart kütüphanenin http modülünü gölgeler).\n"
        "Şunlardan birini kullanın: `hukuk-tr`, `python -m hukuk_tr.servis` ya da `uvicorn hukuk_tr.servis:app --no-access-log`."
    )

import argparse
import asyncio
import contextlib
import copy
import dataclasses
import hmac
import ipaddress
import json
import logging
import os
import re
import sys
import time
import typing
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping
from datetime import date
from pathlib import Path
from typing import Any

import uvicorn
from pydantic import ValidationError
from starlette.applications import Starlette
from starlette.exceptions import HTTPException
from starlette.middleware import Middleware
from starlette.requests import ClientDisconnect, Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from hukuk_tr import http, kayit, yurutucu
from hukuk_tr.adaptorler._ortak import tarih_coz
from hukuk_tr.http import GUNLUK, KaynakIstemcisi, YapilandirmaHatasi, surum, ua_olustur
from hukuk_tr.manifest import KaynakManifest, kova_hatalari, politika_hatalari, tum_manifestler
from hukuk_tr.saat import simdi_iso
from hukuk_tr.sema import SemaHatasi, govde_dogrulayici, sema_var_mi
from hukuk_tr.zarf import AdaptorHatasi, AramaSonucu, Belge, HataGovdesi, IsciCevabi

# --- sabitler ------------------------------------------------------------------------------------

ANAHTAR_DEGISKENI = "HUKUK_TR_ANAHTARI"
UA_DEGISKENI = "HUKUK_TR_UA_ILETISIM"
HOST_DEGISKENI = "HUKUK_TR_HOST"
PORT_DEGISKENI = "HUKUK_TR_PORT"
ORTAM_DEGISKENI = "HUKUK_TR_ORTAM"
BOZMA_DEGISKENI = "BOZMA"

ANAHTAR_EN_AZ_BAYT = 32
VARSAYILAN_HOST = "127.0.0.1"
VARSAYILAN_PORT = 8787
ORTAMLAR = ("uretim", "kabul")
ISTEK_GOVDE_AZAMI_BAYT = 64 * 1024
"""İstek gövdesinin en büyük boyutu; aşılırsa 413 (gövde hiç işlenmez)."""
ISLEM_ZAMAN_ASIMI_SN = 45.0
"""Bir adaptör çağrısının (kova beklemesi, tüm kaynak istekleri ve yerel işleme dahil) sunucu tarafı toplam süre sınırı; aşılırsa
`zaman_asimi`/`islem_suresi` (HTTP 200). Çağrı anında okunur (testler değiştirir)."""

KANARYA = "kanarya"
"""`/v1/{kaynak}/kanarya` ayrılmış işlem adıdır: manifest `islemler`'inde bu ad bulunamaz."""
TS_YALNIZ_ISLEMLER: frozenset[tuple[str, str]] = frozenset({("bedesten", "mevzuat_turleri")})
"""Manifestte listelenen ama YALNIZ Cloudflare kapısındaki TS adaptöründe uygulanan işlemler `(kaynak, işlem)`. TR işçisi emekli olduğundan
bunlar Python'a taşınmaz; başlangıç denetimi bunların adaptörde bulunmamasını hata saymaz ve hizmet onları sunmaz (404). Başka her
manifest işlemi için adaptörde karşılık şarttır. Yeni bir TS-yalnız işlem yalnız elle ve gerekçesiyle buraya eklenir."""
SAGLIK_YOLU = "/v1/saglik"

_ANAHTAR_KALIBI = re.compile(r"[\x21-\x7e]+")
_OLAY_BILGISI = "hukuk_tr.bilgi"
"""ASGI kapsamında, uç noktaların günlük için bıraktığı `{kaynak, islem, durum, sebep, istisna}` sözlüğünün anahtarı."""
_SOZLUK = "sozluk"
"""`dict[str, str]` dönen işlem (Yargıtay sözlüğü): sonuç `{"sozluk": {...}}` olarak sarılır."""

# Sabit hata gövdeleri: ne istekten ne istisnadan hiçbir metin taşırlar.
_SABIT_HATALAR: dict[int, str] = {
    400: "gecersiz_govde",
    401: "yetkisiz",
    404: "bilinmeyen_islem",
    405: "yontem_yok",
    413: "govde_cok_buyuk",
    500: "ic_hata",
    503: "baslatilmadi",
}


# --- günlük --------------------------------------------------------------------------------------


def olay_yaz(olay: str, *, seviye: int = logging.INFO, **alanlar: Any) -> None:
    """`hukuk_tr` günlüğüne tek JSON satırı yazar. Çağıranlar sorgu, gövde, başlık ya da anahtar GEÇİRMEMELİDİR."""
    if GUNLUK.isEnabledFor(seviye):
        GUNLUK.log(seviye, json.dumps({"zaman": simdi_iso(), "olay": olay, **alanlar}, ensure_ascii=False))


def gunlugu_ayarla() -> None:
    """`hukuk_tr` günlüğünü INFO'ya çeker ve hiç işleyicisi yoksa tek bir akış işleyicisi (stderr) ekler. Tekrar çağrılabilir."""
    if not GUNLUK.isEnabledFor(logging.INFO):
        GUNLUK.setLevel(logging.INFO)
    if not GUNLUK.handlers:
        isleyici = logging.StreamHandler()
        isleyici.setFormatter(logging.Formatter("%(message)s"))
        GUNLUK.addHandler(isleyici)


# --- yapılandırma ve başlangıç denetimleri ---------------------------------------------------------


@dataclasses.dataclass(frozen=True)
class _IslemBilgisi:
    """Bir manifest işleminin başlangıçta çözülen özellikleri."""

    beklenen: Any
    """Dönüş tipi: `AramaSonucu`, `Belge` ya da `_SOZLUK`."""
    tarih_alanlari: frozenset[str]
    """`date` kabul eden parametreler: gövdedeki `YYYY-AA-GG` metni `date`'e çevrilir."""


@dataclasses.dataclass
class Durum:
    """Başlangıç denetimlerinin sonucu; ASGI `lifespan` durumu olarak her isteğe iletilir."""

    anahtar: bytes = dataclasses.field(repr=False)  # `repr`/günlük/hata ayıklayıcı çıktısına asla girmez
    ortam: str
    manifestler: dict[str, KaynakManifest]
    adaptorler: dict[str, Any]
    islemler: dict[tuple[str, str], _IslemBilgisi]
    istemciler: dict[str, KaynakIstemcisi]
    bozma_istemcileri: list[KaynakIstemcisi] = dataclasses.field(default_factory=list)


def _izinler_dizini() -> Path:
    """Kullanıcı onaylı politika istisnalarının (`docs/izinler`) dizini: paket verisi > depodaki `docs/izinler` > yok.

    Hiçbiri yoksa var olmayan bir yol döner: istisna aranır ama bulunmaz ve onaya bağlı her `aktif` manifest reddedilir.
    """
    from importlib import resources

    paket = Path(str(resources.files("hukuk_tr").joinpath("izinler")))
    if paket.is_dir():
        return paket
    return Path(__file__).resolve().parents[2] / "docs" / "izinler"


def ortam_oku() -> str:
    deger = os.environ.get(ORTAM_DEGISKENI, "uretim").strip()
    if deger not in ORTAMLAR:
        raise YapilandirmaHatasi(f"{ORTAM_DEGISKENI} {' ya da '.join(ORTAMLAR)} olmalı (verilen: {deger!r})")
    return deger


def host_oku() -> str:
    return os.environ.get(HOST_DEGISKENI, VARSAYILAN_HOST).strip() or VARSAYILAN_HOST


def port_oku() -> int:
    ham = os.environ.get(PORT_DEGISKENI, "").strip()
    if not ham:
        return VARSAYILAN_PORT
    if not (ham.isascii() and ham.isdigit() and 1 <= int(ham) <= 65535):
        raise YapilandirmaHatasi(f"{PORT_DEGISKENI} 1–65535 arası bir tamsayı olmalı")
    return int(ham)


def loopback_mu(host: str) -> bool:
    if host.lower() == "localhost":
        return True
    try:
        return ipaddress.ip_address(host.strip("[]")).is_loopback
    except ValueError:
        return False


def _anahtar_oku() -> bytes:
    """`HUKUK_TR_ANAHTARI` ≥ 32 bayt, boşluksuz yazdırılabilir ASCII olmalı. İletiler anahtarı (ya da uzunluğunu) ASLA yazmaz."""
    ham = os.environ.get(ANAHTAR_DEGISKENI, "").strip()
    if not ham:
        raise YapilandirmaHatasi(
            f"{ANAHTAR_DEGISKENI} tanımlı değil: en az {ANAHTAR_EN_AZ_BAYT} bayt rastgele bir anahtar gerekir "
            "(üretmek için: python -c \"import secrets; print(secrets.token_urlsafe(48))\")"
        )
    if not _ANAHTAR_KALIBI.fullmatch(ham):
        raise YapilandirmaHatasi(f"{ANAHTAR_DEGISKENI} yalnız yazdırılabilir ASCII karakterler içermeli (boşluk ve satır sonu yok)")
    anahtar = ham.encode("ascii")
    if len(anahtar) < ANAHTAR_EN_AZ_BAYT:
        raise YapilandirmaHatasi(f"{ANAHTAR_DEGISKENI} çok kısa: en az {ANAHTAR_EN_AZ_BAYT} bayt olmalı")
    return anahtar


def _islem_bilgisi(islem: Callable[..., Any]) -> _IslemBilgisi:
    """İşlevin ek açıklamalarından dönüş tipi ve `date` parametreleri; desteklenmiyorsa `YapilandirmaHatasi`."""
    try:
        ipuclari = typing.get_type_hints(islem)
    except Exception as hata:  # çözülemeyen ek açıklama
        raise YapilandirmaHatasi(f"ek açıklamalar çözülemedi ({type(hata).__name__})") from hata
    donus = ipuclari.get("return")
    if donus in (AramaSonucu, Belge):
        beklenen: Any = donus
    elif typing.get_origin(donus) is dict and typing.get_args(donus) == (str, str):
        beklenen = _SOZLUK
    else:
        raise YapilandirmaHatasi(f"desteklenmeyen dönüş tipi: {donus!r} (AramaSonucu, Belge ya da dict[str, str] olmalı)")
    tarihler = frozenset(ad for ad, ip in ipuclari.items() if ad != "return" and (ip is date or date in typing.get_args(ip)))
    return _IslemBilgisi(beklenen, tarihler)


def _manifest_adaptor_hatalari(
    manifestler: Mapping[str, KaynakManifest], adaptorler: Mapping[str, Any]
) -> tuple[list[str], dict[tuple[str, str], _IslemBilgisi]]:
    """Manifest ↔ adaptör ↔ gövde şeması uyumu. Dönen sözlük her (kaynak, işlem) için çözülmüş bilgidir."""
    hatalar: list[str] = []
    bilgiler: dict[tuple[str, str], _IslemBilgisi] = {}
    for kimlik in sorted(set(adaptorler) - set(manifestler)):
        hatalar.append(f"{kimlik}: [manifest_yok] kayıtlı adaptörün manifesti yok")
    for kimlik, m in sorted(manifestler.items()):
        adaptor = adaptorler.get(kimlik)
        if adaptor is None:
            hatalar.append(f"{kimlik}: [adaptor_yok] manifestin kayıtlı adaptörü yok (hukuk_tr.adaptorler entry-point'i)")
            continue
        if KANARYA in m.islemler:
            hatalar.append(f"{kimlik}: [ayrilmis_islem] {KANARYA!r} ayrılmış bir işlem adıdır")
        for ad in m.islemler:
            islev = adaptor.islemler.get(ad)
            if islev is None:
                if (kimlik, ad) not in TS_YALNIZ_ISLEMLER:
                    hatalar.append(f"{kimlik}.{ad}: [islem_yok] manifest işlemi adaptörde tanımlı değil")
                continue
            if not sema_var_mi(kimlik, ad):
                hatalar.append(f"{kimlik}.{ad}: [sema_yok] isci.schema.json içinde islemler.{kimlik}.{ad} gövde şeması yok")
                continue
            try:
                bilgiler[(kimlik, ad)] = _islem_bilgisi(islev)
            except YapilandirmaHatasi as hata:
                hatalar.append(f"{kimlik}.{ad}: [donus_tipi] {hata}")
    return hatalar, bilgiler


def baslangic_denetimi() -> Durum:
    """Bütün başlangıç denetimlerini yapar ve istekleri karşılamaya hazır `Durum` döner.

    Hata varsa hepsi tek `YapilandirmaHatasi` iletisinde toplanır (anahtar iletilere girmez). Kabul ortamında `BOZMA` okunur ve
    `hukuk_tr.bozma` (yalnız burada, tembel) içe aktarılır; üretimde `BOZMA` yok sayılır ve modül yüklenmez.
    """
    hatalar: list[str] = []

    def dene(islev: Callable[[], Any]) -> Any:
        try:
            return islev()
        except (YapilandirmaHatasi, SemaHatasi, ValueError) as hata:
            hatalar.append(str(hata))
            return None

    ortam = dene(ortam_oku)
    anahtar = dene(_anahtar_oku)
    dene(ua_olustur)  # HUKUK_TR_UA_ILETISIM zorunlu
    dene(port_oku)
    adaptorler: dict[str, Any] = {}
    try:
        kayit.entry_pointleri_yukle()
        adaptorler = dict(kayit.ADAPTORLER)
    except RuntimeError as hata:
        hatalar.append(str(hata))
    manifestler: dict[str, KaynakManifest] = dene(tum_manifestler) or {}

    izinler = _izinler_dizini()
    for m in manifestler.values():
        if m.durum == "aktif":  # politika ihlali canlı trafiğe çıkmaz
            hatalar.extend(politika_hatalari(m, izinler))
    hatalar.extend(kova_hatalari(manifestler))
    uyum_hatalari, islemler = _manifest_adaptor_hatalari(manifestler, adaptorler)
    hatalar.extend(uyum_hatalari)

    istemciler: dict[str, KaynakIstemcisi] = {}
    bozma_istemcileri: list[KaynakIstemcisi] = []
    if not hatalar and ortam == "kabul":
        bozma_istemcileri = _bozma_istemcileri(manifestler, istemciler, hatalar)
    if not hatalar:
        for kimlik, m in manifestler.items():
            if m.durum == "aktif" and kimlik not in istemciler:
                istemci = dene(lambda k=kimlik: kayit.istemci(k))
                if istemci is not None:
                    istemciler[kimlik] = istemci
    if hatalar or anahtar is None or ortam is None:
        raise YapilandirmaHatasi("\n".join(f"- {h}" for h in hatalar))
    return Durum(anahtar, ortam, manifestler, adaptorler, islemler, istemciler, bozma_istemcileri)


def _bozma_istemcileri(
    manifestler: Mapping[str, KaynakManifest], istemciler: dict[str, KaynakIstemcisi], hatalar: list[str]
) -> list[KaynakIstemcisi]:
    """K3: `HUKUK_TR_ORTAM=kabul` iken `BOZMA` verilmişse ilgili kaynakların istemcilerini bozulmuş taşımayla kurar."""
    deger = os.environ.get(BOZMA_DEGISKENI, "").strip()
    if not deger:
        return []
    from hukuk_tr import bozma  # yalnız kabul ortamında içe aktarılır (üretimde modül hiç yüklenmez)

    olusturulan: list[KaynakIstemcisi] = []
    try:
        mod, kaynaklar = bozma.coz(deger)
        ua = ua_olustur()
        for kimlik, m in manifestler.items():
            if m.durum == "aktif" and (kaynaklar is None or kimlik in kaynaklar):
                istemci = bozma.istemci_olustur(m, ua, http.KOVALAR, mod)
                istemciler[kimlik] = istemci
                olusturulan.append(istemci)
        olay_yaz("bozma_etkin", seviye=logging.WARNING, mod=mod, kaynaklar=sorted(i.manifest.kimlik for i in olusturulan))
    except (bozma.BozmaHatasi, YapilandirmaHatasi) as hata:
        hatalar.append(str(hata))
    return olusturulan


# --- ASGI yardımcıları -----------------------------------------------------------------------------


def _sabit_hata(kod: int, basliklar: Mapping[str, str] | None = None) -> JSONResponse:
    """Sabit gövdeli hata yanıtı: `{"hata":{"sebep":"ayristirma","ayrinti":<kod için sabit etiket>}}`."""
    return JSONResponse({"hata": {"sebep": "ayristirma", "ayrinti": _SABIT_HATALAR[kod]}}, status_code=kod, headers=dict(basliklar or {}))


def _bilgi(scope: Scope) -> dict[str, Any]:
    return scope.setdefault(_OLAY_BILGISI, {})


class _Koruma:
    """En dış katman: her isteği günlüğe yazar ve yakalanmamış her istisnayı sabit 500'e çevirir.

    Starlette'in `ServerErrorMiddleware`'i istisnayı yanıttan sonra yeniden fırlatır ve sunucu onu iletisiyle (gövdeden bir parça
    taşıyabilir) yığın izi olarak günlüğe yazardı; burada yakalanır, yalnız sınıf adı yazılır.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        baslangic = time.monotonic()
        bilgi = _bilgi(scope)
        durum_kodu: int | None = None

        async def gonder(mesaj: Message) -> None:
            nonlocal durum_kodu
            if mesaj["type"] == "http.response.start":
                durum_kodu = mesaj["status"]
            await send(mesaj)

        try:
            await self.app(scope, receive, gonder)
        except Exception as hata:
            bilgi["istisna"] = type(hata).__name__  # iletisi hiçbir yere yazılmaz
            if durum_kodu is None:
                await _sabit_hata(500)(scope, receive, gonder)
        finally:
            if durum_kodu is not None:
                self._yaz(bilgi, durum_kodu, baslangic)

    @staticmethod
    def _yaz(bilgi: Mapping[str, Any], durum_kodu: int, baslangic: float) -> None:
        hata = durum_kodu >= 400 or bilgi.get("durum") == "hata"
        alanlar: dict[str, Any] = {
            "kova": bilgi.get("kova"),
            "kaynak": bilgi.get("kaynak"),
            "islem": bilgi.get("islem"),
            "durum": "hata" if hata else "ok",
        }
        sebep = bilgi.get("sebep") or (f"http_{durum_kodu}" if durum_kodu >= 400 else None)
        if sebep is not None:
            alanlar["sebep"] = sebep
        if "istisna" in bilgi:
            alanlar["istisna"] = bilgi["istisna"]
        olay_yaz("cevap", **alanlar, sure_ms=max(round((time.monotonic() - baslangic) * 1000), 0))


class _KimlikDenetimi:
    """`Authorization: Bearer <anahtar>` denetimi: yönlendirmeden ÖNCE çalışır (bilinmeyen yol da 401 alır).

    Karşılaştırma `hmac.compare_digest` ile bayt üzerindedir. Başlık hiçbir yere yazılmaz ve yanıtta yinelenmez.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "websocket":
            await send({"type": "websocket.close", "code": 1008})
            return
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        durum: Durum | None = (scope.get("state") or {}).get("servis")
        if durum is None:  # lifespan çalışmadı (ör. TestClient bağlam yöneticisiz): hiçbir şey sunulmaz
            await _sabit_hata(503)(scope, receive, send)
            return
        if not self._yetkili(scope, durum.anahtar):
            await _sabit_hata(401, {"WWW-Authenticate": "Bearer"})(scope, receive, send)
            return
        await self.app(scope, receive, send)

    @staticmethod
    def _yetkili(scope: Scope, anahtar: bytes) -> bool:
        basliklar = [d for a, d in scope["headers"] if a == b"authorization"]
        if len(basliklar) != 1:  # yok ya da belirsiz (birden çok)
            return False
        sema, _, belirtec = basliklar[0].partition(b" ")
        if sema.lower() != b"bearer":
            return False
        return hmac.compare_digest(belirtec, anahtar)


# --- uç noktalar -----------------------------------------------------------------------------------


class _GecersizGovde(Exception):
    """İstek gövdesi kullanılamaz (400); iletisi yoktur."""


class _GovdeCokBuyuk(Exception):
    """İstek gövdesi `ISTEK_GOVDE_AZAMI_BAYT`'ı aştı (413)."""


class _SonucTipiHatasi(Exception):
    """Adaptörün sonucu işlemin dönüş tipine uymuyor (500; sınıf adı günlüğe yazılır, ayrıntı yazılmaz)."""


def _durum(request: Request) -> Durum:
    return request.state.servis


def _uzunlugu_denetle(request: Request) -> None:
    """`Content-Length` verilmişse sayı olmalı ve sınırı aşmamalı (başlığa güvenilmez; yalnız büyük bir iddia boşuna okutulmaz)."""
    uzunluk = request.headers.get("content-length")
    if uzunluk is None:
        return
    if not (uzunluk.isascii() and uzunluk.isdigit()):
        raise _GecersizGovde
    if len(uzunluk) > 10 or int(uzunluk) > ISTEK_GOVDE_AZAMI_BAYT:
        raise _GovdeCokBuyuk


async def _govdeyi_oku(request: Request) -> bytes:
    _uzunlugu_denetle(request)
    parcalar: list[bytes] = []
    toplam = 0
    try:
        async for parca in request.stream():
            toplam += len(parca)
            if toplam > ISTEK_GOVDE_AZAMI_BAYT:
                raise _GovdeCokBuyuk
            parcalar.append(parca)
    except ClientDisconnect as hata:
        raise _GecersizGovde from hata
    return b"".join(parcalar)


def _sabit_reddet(_: str) -> Any:
    raise ValueError("NaN ve Infinity geçerli JSON değildir")


def _govde_nesnesi(ham: bytes) -> dict[str, Any]:
    """UTF-8 JSON nesnesi; başka her şey `_GecersizGovde` (iletiler yutulur: gövdeden parça taşıyabilirler)."""
    try:
        veri = json.loads(ham.decode("utf-8"), parse_constant=_sabit_reddet)
    except (ValueError, RecursionError) as hata:  # UnicodeDecodeError ve JSONDecodeError ValueError'dır
        raise _GecersizGovde from hata
    if not isinstance(veri, dict):
        raise _GecersizGovde
    return veri


def _sema_gecerli_mi(kaynak: str, islem: str, govde: dict[str, Any]) -> bool:
    """Gövdeyi `islemler.<kaynak>.<islem>` şemasına karşı denetler. Şema iletisi ya da geçersiz değer ASLA dışarı çıkmaz."""
    try:
        return govde_dogrulayici(islem, kaynak).is_valid(govde)
    except RecursionError:  # aşırı iç içe (ama ayrıştırılabilen) gövde
        return False


def _tarihleri_cevir(govde: dict[str, Any], tarih_alanlari: frozenset[str]) -> dict[str, Any]:
    """Adaptörün `date` kabul ettiği parametrelerdeki `YYYY-AA-GG` metinlerini `date`'e çevirir (`AdaptorHatasi`: gecersiz_tarih)."""
    return {ad: (tarih_coz(deger) if ad in tarih_alanlari and isinstance(deger, str) else deger) for ad, deger in govde.items()}


def _cevap_govdesi(sonuc: Any, beklenen: Any) -> dict[str, Any]:
    """Adaptör sonucunu `IsciCevabi` tel biçimine çevirir ve işlemin dönüş tipine göre yeniden doğrular.

    `IsciCevabi.sonuc` serbest nesneyi de kabul eder; bu yüzden beklenen tip burada ayrıca zorlanır: arama işlemi
    `AramaSonucu`, getir/metin/kalem işlemleri `Belge`, Yargıtay sözlüğü `str → str` sözlüğü üretmelidir.
    """
    try:
        if beklenen == _SOZLUK:
            if not isinstance(sonuc, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in sonuc.items()):
                raise _SonucTipiHatasi
            govde = IsciCevabi(sonuc={"sozluk": dict(sonuc)}).model_dump(mode="json")
        else:
            if not isinstance(sonuc, beklenen):
                raise _SonucTipiHatasi
            govde = IsciCevabi(sonuc=sonuc).model_dump(mode="json")
            beklenen.model_validate(govde["sonuc"])  # tel biçimi, kapının okuyacağı tipe geri çözülebilmeli
    except ValidationError as hata:
        raise _SonucTipiHatasi from hata
    return govde


def _hata_cevabi(hata: AdaptorHatasi) -> dict[str, Any]:
    return IsciCevabi(hata=HataGovdesi(sebep=hata.sebep, ayrinti=hata.ayrinti, retry_after_sn=hata.retry_after_sn)).model_dump(mode="json")


def _kapali_kaynak_cevabi(m: KaynakManifest) -> dict[str, Any]:
    sebep = "izin_bekliyor" if m.durum == "izin_bekliyor" else "kaynak_aktif_degil"
    return IsciCevabi(hata=HataGovdesi(sebep=sebep)).model_dump(mode="json")


async def _sureli_cagir(cagri: Callable[[], Awaitable[Any]]) -> Any:
    """`cagri()`'yı `ISLEM_ZAMAN_ASIMI_SN` içinde bekler; sınır aşılırsa iptal eder ve `AdaptorHatasi("zaman_asimi", "islem_suresi")` atar.

    Yalnız BU sınırın dolması çevrilir (`expired()`): adaptörün kendi `TimeoutError`'ı sınıflanmadan yükselir (500).
    """
    sinir = asyncio.timeout(ISLEM_ZAMAN_ASIMI_SN)
    try:
        async with sinir:
            return await cagri()
    except TimeoutError:
        if sinir.expired():
            raise AdaptorHatasi("zaman_asimi", "islem_suresi") from None
        raise


async def islem_ucu(request: Request) -> Response:
    """`POST /v1/{kaynak}/{islem}` ve `POST /v1/{kaynak}/kanarya`."""
    durum = _durum(request)
    bilgi = _bilgi(request.scope)
    kaynak, islem = request.path_params["kaynak"], request.path_params["islem"]
    manifest = durum.manifestler.get(kaynak)
    kanarya = islem == KANARYA
    if manifest is None or not (kanarya or islem in manifest.islemler) or (kaynak, islem) in TS_YALNIZ_ISLEMLER:
        return _sabit_hata(404)  # kaynak/islem adları (kullanıcı girdisi) günlüğe de yanıta da girmez; TS-yalnız işlem Python'da sunulmaz
    bilgi.update(kova=manifest.kova, kaynak=kaynak, islem=islem)

    if manifest.durum != "aktif":
        cevap = _kapali_kaynak_cevabi(manifest)
        bilgi.update(durum="hata", sebep=cevap["hata"]["sebep"])
        return JSONResponse(cevap)

    try:
        if kanarya:
            _uzunlugu_denetle(request)  # gövde yok sayılır ama sınırı aşan bir gövde yine reddedilir
            govde = copy.deepcopy(manifest.kanarya.govde)  # adaptör kendi kopyasını değiştirebilir: manifest bozulmaz
            beklenen, tarih_alanlari = AramaSonucu, frozenset()  # kanarya gövdesindeki tarihleri adaptörün `kanarya`'sı çevirir
        else:
            govde = _govde_nesnesi(await _govdeyi_oku(request))
            if not _sema_gecerli_mi(kaynak, islem, govde):
                raise _GecersizGovde
            bilgisi = durum.islemler[(kaynak, islem)]
            beklenen, tarih_alanlari = bilgisi.beklenen, bilgisi.tarih_alanlari
    except _GecersizGovde:
        bilgi.update(durum="hata", sebep="http_400")
        return _sabit_hata(400)
    except _GovdeCokBuyuk:
        bilgi.update(durum="hata", sebep="http_413")
        return _sabit_hata(413)

    adaptor = durum.adaptorler[kaynak]
    istemci = durum.istemciler[kaynak]
    try:
        if kanarya:
            sonuc = await _sureli_cagir(lambda: adaptor.kanarya(istemci, govde))
        else:
            degiskenler = _tarihleri_cevir(govde, tarih_alanlari)
            sonuc = await _sureli_cagir(lambda: adaptor.islemler[islem](istemci, **degiskenler))
        cevap = _cevap_govdesi(sonuc, beklenen)
    except AdaptorHatasi as hata:
        bilgi.update(durum="hata", sebep=hata.sebep)
        return JSONResponse(_hata_cevabi(hata))
    except Exception as hata:  # iletisi (sorgudan parça taşıyabilir) hiçbir yere yazılmaz; yalnız sınıf adı
        bilgi.update(durum="hata", sebep="http_500", istisna=type(hata).__name__)
        return _sabit_hata(500)
    bilgi["durum"] = "ok"
    return JSONResponse(cevap)


async def saglik_ucu(request: Request) -> Response:
    """`GET /v1/saglik`: kaynak başına manifest durumu ve kovanın devre kesici durumu."""
    _bilgi(request.scope).update(islem="saglik")
    kaynaklar: dict[str, dict[str, str]] = {}
    for kimlik, m in sorted(_durum(request).manifestler.items()):
        acan = http.KOVALAR.acik_mi(m.kova)  # KOVALAR çağrı anında okunur (testler değiştirir)
        satir = {"durum": m.durum, "devre": "kapali" if acan is None else "acik"}
        if acan is not None:
            satir["acan_sebep"] = acan
        kaynaklar[kimlik] = satir
    return JSONResponse({"surum": surum(), "kaynaklar": kaynaklar})


async def _http_istisnasi(request: Request, hata: Exception) -> Response:
    kod = hata.status_code if isinstance(hata, HTTPException) and hata.status_code in _SABIT_HATALAR else 500
    basliklar = dict(hata.headers or {}) if isinstance(hata, HTTPException) else {}
    return _sabit_hata(kod, basliklar)


# --- uygulama --------------------------------------------------------------------------------------


def _yasam_dongusu_yap(hazir: Durum | None) -> Callable[[Starlette], contextlib.AbstractAsyncContextManager[dict[str, Any]]]:
    """`lifespan` kurar. `hazir` verilmişse (`main` denetimi zaten yaptı) o kullanılır: denetim ve bozma kurulumu bir kez yapılır."""

    @contextlib.asynccontextmanager
    async def yasam_dongusu(app: Starlette) -> AsyncIterator[dict[str, Any]]:
        gunlugu_ayarla()
        # `uvicorn hukuk_tr.servis:app` --no-access-log olmadan başlatılsa bile istemci adresi ve yol yazan erişim günlüğü kapalı kalır.
        logging.getLogger("uvicorn.access").disabled = True
        # herhangi bir ihlal: servis açılmaz (uvicorn "Application startup failed" ile çıkar)
        durum = hazir if hazir is not None else baslangic_denetimi()
        olay_yaz(
            "basladi",
            surum=surum(),
            ortam=durum.ortam,
            kaynaklar={k: m.durum for k, m in sorted(durum.manifestler.items())},
        )
        try:
            yield {"servis": durum}
        finally:
            yurutucu.hepsini_kapat()  # sürmekte olan ayrıştırma işleri iptal işaretçisini görür, kuyruktakiler atılır (beklenmez)
            for istemci in durum.bozma_istemcileri:
                await istemci.kapat()
            await kayit.istemcileri_kapat()

    return yasam_dongusu


def uygulama_yap(durum: Durum | None = None) -> Starlette:
    """Yeni bir ASGI uygulaması. Başlangıç denetimleri `lifespan`'dadır: içe aktarmak hiçbir ortam değişkenine bakmaz.

    `durum` yalnız `main` içindir: denetimi önceden yapmış çağıran sonucu verir, `lifespan` onu yeniden hesaplamaz.
    """
    uygulama = Starlette(
        routes=[
            Route(SAGLIK_YOLU, saglik_ucu, methods=["GET"]),
            Route("/v1/{kaynak}/{islem}", islem_ucu, methods=["POST"]),
        ],
        middleware=[Middleware(_Koruma), Middleware(_KimlikDenetimi)],
        exception_handlers={404: _http_istisnasi, 405: _http_istisnasi},
        lifespan=_yasam_dongusu_yap(durum),
    )
    uygulama.router.redirect_slashes = False  # `/v1/saglik/` 307 değil sabit 404 olur (kimlik denetimi yine önce çalışır)
    return uygulama


app = uygulama_yap()


# --- sunucu ----------------------------------------------------------------------------------------


def sunucu_yapilandirmasi(durum: Durum | None = None) -> uvicorn.Config:
    """uvicorn yapılandırması: erişim günlüğü KAPALI (istemci adresi ve yol yazılmaz), vekil başlıkları güvenilmez.

    `durum` verilirse uygulama onunla kurulur (başlangıç denetimi yinelenmez); verilmezse modül düzeyindeki `app` kullanılır.

    `HUKUK_TR_HOST` loopback değilse (yalnız Tunnel'ın bağlanması beklenir) uyarı günlüğe yazılır; anahtar uyarıya girmez.
    """
    gunlugu_ayarla()
    host, port = host_oku(), port_oku()
    if not loopback_mu(host):
        olay_yaz(
            "uyari",
            seviye=logging.WARNING,
            mesaj=f"{HOST_DEGISKENI}={host} loopback değil: servis ağdan erişilebilir. Yalnız Cloudflare Tunnel yerel bağlanmalıdır; "
            "güvenlik duvarını ve anahtarı denetleyin.",
        )
    uygulama = app if durum is None else uygulama_yap(durum)
    return uvicorn.Config(uygulama, host=host, port=port, access_log=False, proxy_headers=False, server_header=False)


_YARDIM = f"""\
ortam değişkenleri:
  {ANAHTAR_DEGISKENI}   zorunlu; en az {ANAHTAR_EN_AZ_BAYT} bayt rastgele (python -c "import secrets; print(secrets.token_urlsafe(48))")
  {UA_DEGISKENI}        zorunlu; User-Agent'a yazılan iletişim adresi (e-posta ya da URL; parantez içeremez)
  {HOST_DEGISKENI}          varsayılan {VARSAYILAN_HOST}; loopback dışı bir değer uyarı üretir
  {PORT_DEGISKENI}          varsayılan {VARSAYILAN_PORT}
  {ORTAM_DEGISKENI}         uretim (varsayılan) | kabul (K3 bozma kancası: yalnız kabul denemeleri için)
  HUKUK_TR_KAYNAKLAR     isteğe bağlı manifest dizini (varsayılan: pakete gömülü sources/)

Servis yalnız bu komutla, `python -m hukuk_tr.servis` ile ya da `uvicorn hukuk_tr.servis:app --no-access-log` ile başlatılır.
"""

EMEKLI_BAYRAGI = "--emekli-isciyi-baslat"
EMEKLI_UYARISI = (
    "UYARI: hukuk-tr (TR işçisi) EMEKLİ: mimari yalnız Cloudflare'dir; kapı kaynaklara Cloudflare çıkışından gider ve bu servise bağlanmaz "
    "(Tunnel, VPC servisi ve Access servis token'ı kurulmaz; bkz. docs/kurulum.md). Bu servis yalnız geliştirme ve ölçüm içindir, canlı kurulumun parçası değildir."
)


def main(argv: list[str] | None = None) -> int:
    """`hukuk-tr` konsol betiği: denetimleri yapar, hata varsa anlaşılır bir iletiyle (anahtarsız) çıkar, yoksa uvicorn'u başlatır."""
    ayrisimci = argparse.ArgumentParser(
        prog="hukuk-tr",
        description="EMEKLİ: Türk hukuku TR işçisi (beş kaynak adaptörünü kimlik doğrulamalı HTTP servisi olarak sunar). Mimari yalnız Cloudflare'dir; bu servis canlı kurulumun parçası değildir.",
        epilog=_YARDIM,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ayrisimci.add_argument(EMEKLI_BAYRAGI, action="store_true", help="EMEKLİ servisi yine de başlat (yalnız geliştirme/ölçüm; bayrak verilmezse servis açılmaz)")
    arguman = ayrisimci.parse_args(argv)
    for akis in (sys.stdout, sys.stderr):  # Türkçe iletiler dar bir konsol kodlamasında (ör. cp437) çökmesin
        if hasattr(akis, "reconfigure"):
            akis.reconfigure(errors="replace")
    print(EMEKLI_UYARISI, file=sys.stderr)
    if not arguman.emekli_isciyi_baslat:
        print(f"hukuk-tr açılmadı: servis emekli. Yine de geliştirme/ölçüm için başlatmak istiyorsanız {EMEKLI_BAYRAGI} verin.", file=sys.stderr)
        return 2
    gunlugu_ayarla()
    try:
        durum = baslangic_denetimi()  # tek denetim: sonuç lifespan'a aktarılır (bozma istemcileri ve `bozma_etkin` bir kez)
        yapilandirma = sunucu_yapilandirmasi(durum)
    except YapilandirmaHatasi as hata:
        print(f"hukuk-tr başlatılamadı:\n{hata}", file=sys.stderr)
        return 2
    uvicorn.Server(yapilandirma).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
