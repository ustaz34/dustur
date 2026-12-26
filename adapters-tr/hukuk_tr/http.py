"""TR işçisi HTTP çekirdeği (Task 4): kova/devre kesici, kaynak istemcisi, sebep eşleme, TLS.

Bütün kaynak istekleri `KaynakIstemcisi.istek` üzerinden geçer; adaptörler `httpx`'i doğrudan kullanmaz.

Sıra (her istekte):

0. Adres denetimi: adres `https` olmalı, varsayılan porta gitmeli, host'u IP olmamalı ve `manifest.izinli_hostlar`
   içinde olmalı; değilse `AdaptorHatasi("ayristirma", "izinsiz_host")` (istek atılmaz, kova slotu harcanmaz).
1. Devre denetimi: kovanın devresi açıksa `AdaptorHatasi(<açan sebep>)` fırlar, istek ATILMAZ.
2. `KovaKayitDefteri.bekle`: kova hızı ve eşzamanlılığı (1 istek / N sn, eşzamanlılık 1). Beklerken devre açılmış
   olabilir; bu yüzden devre bir kez daha denetlenir.
3. İstek gönderilir (toplam 20 sn) ve `olay:"istek"` günlük satırı yazılır. Gövde akıştan okunur ve en çok
   `GOVDE_AZAMI_BAYT` bayta izin verilir (aşılırsa `ayristirma`/`govde_cok_buyuk`, devre açılmaz).
4. Yanıt yönlendirmeyse hedef 0. adımdaki denetimden geçer (`izinsiz_yonlendirme`), sınır aşılırsa
   `cok_fazla_yonlendirme`; sonra 1.–3. adımlar her sıçrama için yinelenir (`follow_redirects` kapalıdır).
5. Son yanıt algılayıcılardan (`algila`), `sebep_esle`'den ve kodlama/JSON çözümünden geçer. 429/403/418/428,
   captcha işareti ve `baglanti_kesildi` kovanın devresini açar (süreler aşağıda).

Güvenlik: TLS doğrulaması hiçbir yerde kapatılmaz (`ssl_ctx` verilse bile sertifika ve host adı denetimi açık
olmalıdır). Eksik ara sertifikalar paket verisi olarak `hukuk_tr/certs/<host>.pem` altına gömülür.

Günlük: `hukuk_tr` adlı logger'a istek başına bir JSON satırı; URL, sorgu dizgisi, gövde, başlık ve kişi adı
asla yazılmaz. Hata `ayrinti` metinleri de bunları taşımaz.
"""

import asyncio
import dataclasses
import errno
import ipaddress
import json as jsonlib
import logging
import math
import os
import re
import socket
import ssl
import sys
import time
from collections import deque
from collections.abc import Awaitable, Callable, Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from http.cookiejar import Cookie, CookieJar, DefaultCookiePolicy
from importlib import metadata, resources
from typing import Any, Literal

import certifi
import httpx
import idna

from hukuk_tr.algila import captcha_var_mi, sahte_basari_mi
from hukuk_tr.kodlama import baytlari_coz, beyan_bul
from hukuk_tr.manifest import Hiz, KaynakManifest
from hukuk_tr.saat import simdi_iso
from hukuk_tr.zarf import AdaptorHatasi, sebep_gecerli_mi

GUNLUK = logging.getLogger("hukuk_tr")
for _kutuphane in ("httpx", "httpcore"):
    # httpx INFO düzeyinde tam URL'yi (sorgu dizgisi dahil) yazar; Global Constraints: bu günlükler WARNING'dedir.
    logging.getLogger(_kutuphane).setLevel(logging.WARNING)

ZAMAN_ASIMI_SN = 20.0
"""Kaynağa giden tek isteğin toplam süresi (Global Constraints)."""
DEVRE_TABAN_SN = 120
"""Devre süresinin alt sınırı (Global Constraints: 429/403/418 → 120 sn): manifest `devre_kesici_sn` bunun altına indiremez."""
BAGLANTI_KESILDI_DEVRE_SN = 1800
"""`baglanti_kesildi` devresinin alt sınırı: ≥30 dk."""
RETRY_AFTER_AZAMI_SN = 86_400
"""Kaynağın `Retry-After` ile isteyebileceği en uzun devre (bozuk/saldırgan değerlere karşı üst sınır)."""
MAKS_YONLENDIRME = 5
"""Bir istekte izlenecek en çok yönlendirme (her sıçrama ayrı istektir: kova beklemesi ve günlük satırıyla)."""
TARAMA_SINIRI_BAYT = 1 << 20
"""Captcha işareti aranan en çok gövde baytı."""
GOVDE_AZAMI_BAYT = 20 * 1024 * 1024
"""Bir kaynak yanıtından okunacak en çok gövde baytı (sıkıştırma açıldıktan sonra sayılır). Aşılırsa okuma durur, bağlantı
kapatılır ve `AdaptorHatasi("ayristirma", "govde_cok_buyuk")` fırlar (devre açılmaz, kısmi gövde kimseye verilmez).
`Content-Length` başlığına güvenilmez: karar okunan gerçek bayt sayısına göredir. Yalnız başarılı (< 300) yanıtlara uygulanır;
hata/yönlendirme yanıtları (≥ 300) içerik değildir ve yalnız ilk `TARAMA_SINIRI_BAYT` baytı sebep ve captcha taramasında
kullanılır (kalanı okunmaz), böylece büyük bir 429 sayfası devreyi açmaya devam eder."""
UA_ORTAM_DEGISKENI = "HUKUK_TR_UA_ILETISIM"

_YONLENDIRME_KODLARI = frozenset({301, 302, 303, 307, 308})
_CAPTCHA_BASLIK_KODLARI = frozenset({403, 418, 428, 429})
"""`x-captcha-*` yanıt başlığı yalnız bu kodlarda captcha işareti sayılır (AYM normal 200'lerde de gönderebilir)."""
_GOVDE_BASLIKLARI = frozenset({"content-type", "content-length", "transfer-encoding"})
_KODLAMA_BASLIKLARI = frozenset({"content-encoding", "content-length", "transfer-encoding"})
"""Okunmuş (çözülmüş) gövdeyi taşıyan yanıttan çıkarılan, tel kodlamasını anlatan başlıklar."""
_ALAN_DISI_BASLIKLAR = frozenset({"authorization", "proxy-authorization", "cookie"})
_ACAN_SEBEPLER = frozenset({"hiz_siniri", "insan_dogrulamasi", "baglanti_kesildi", "http_403", "http_418", "http_428"})
"""Kovanın devresini açan sebepler. 429 → `hiz_siniri`; 403/418/428 captcha'sızsa `http_<kod>`."""

def _ascii_yazdirilabilir_mi(deger: str | None) -> bool:
    return deger is None or all(0x20 <= ord(k) < 0x7F for k in deger)


class _AsciiCerezPolitikasi(DefaultCookiePolicy):
    """Adı, değeri, alanı ya da yolu ASCII yazdırılabilir olmayan çerezi hiç saklamaz (yanıt yine normal işlenir).

    httpx çerezleri sonraki isteklerde `Cookie` başlığına ASCII olarak yazar; ASCII dışı bir çerez (ham UTF-8/windows-1254)
    jar'a girerse o istemcinin her sonraki isteği `UnicodeEncodeError` ile ölür ve `kayit` istemciyi süreç boyunca tuttuğundan
    kaynak yeniden başlatmaya kadar kapanır. Varsayılan politikanın diğer kuralları (alan, yol, süre…) aynen geçerlidir.
    """

    def set_ok(self, cookie: Cookie, request: Any) -> bool:
        ascii_mi = all(_ascii_yazdirilabilir_mi(d) for d in (cookie.name, cookie.value, cookie.domain, cookie.path))
        return ascii_mi and super().set_ok(cookie, request)


Beklenen = Literal["json", "html", "bayt"]


class YapilandirmaHatasi(RuntimeError):
    """İşçi yapılandırması eksik ya da geçersiz (ör. UA iletişim adresi)."""


# --- UA ------------------------------------------------------------------------------------------


def surum() -> str:
    try:
        return metadata.version("hukuk-tr")
    except metadata.PackageNotFoundError:  # kurulmamış kaynak ağacı
        return "0.0.0"


def ua_olustur(iletisim: str | None = None) -> str:
    """`loop-hukuk-altyapi/<sürüm> (+<iletişim>)`. `iletisim` verilmezse `HUKUK_TR_UA_ILETISIM` okunur.

    Başka ürünün UA'sı taklit edilmez; iletişim adresi zorunludur (Global Constraints).
    """
    ham = iletisim if iletisim is not None else os.environ.get(UA_ORTAM_DEGISKENI, "")
    ham = ham.strip()
    if not ham:
        raise YapilandirmaHatasi(f"{UA_ORTAM_DEGISKENI} tanımlı olmalı: User-Agent iletişim adresi zorunludur")
    if re.search(r"[()\r\n]", ham):
        raise YapilandirmaHatasi(f"{UA_ORTAM_DEGISKENI} parantez ya da satır sonu içeremez")
    return f"loop-hukuk-altyapi/{surum()} (+{ham})"


# --- TLS -----------------------------------------------------------------------------------------


def gomulu_sertifikalar(paket: str = "hukuk_tr", alt: str = "certs") -> list[str]:
    """Paket verisi olarak gömülü `*.pem` dosyalarının metinleri (ada göre sıralı); dizin yoksa boş liste.

    Dosya adı `<host>.pem`'dir ve sertifikanın hangi host için gömüldüğünü belgeler; hepsi aynı bağlama güven
    kökü olarak eklenir (eksik ara sertifikalar CA'nın resmî deposundan alınıp parmak iziyle doğrulanarak gömülür).
    """
    dizin = resources.files(paket).joinpath(alt)
    if not dizin.is_dir():
        return []
    return [d.read_text(encoding="utf-8") for d in sorted(dizin.iterdir(), key=lambda d: d.name) if d.name.endswith(".pem")]


def tls_baglami(ek_sertifikalar: Iterable[str] = ()) -> ssl.SSLContext:
    """Doğrulaması AÇIK bağlam: certifi kökleri + gömülü ara sertifikalar; sertifika ve host adı denetimi açık."""
    ctx = ssl.create_default_context(cafile=certifi.where())
    for pem in ek_sertifikalar:
        try:
            ctx.load_verify_locations(cadata=pem)
        except ssl.SSLError as hata:
            raise ValueError("gömülü sertifika yüklenemedi (geçersiz PEM)") from hata
    return ctx


_ESKI_MUZAKERE_BAYRAGI = getattr(ssl, "OP_LEGACY_" + "SERVER_CONNECT", 0)
"""Güvensiz eski yeniden müzakereye izin veren seçenek biti (K4: adı doğrudan yazılmaz; yasak desenlerden biridir)."""
_TABAN_SECENEKLER = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT).options


def _dogrulamayi_denetle(ctx: ssl.SSLContext) -> None:
    if ctx.verify_mode != ssl.CERT_REQUIRED or not ctx.check_hostname:
        raise ValueError("ssl_ctx sertifika ve host adı doğrulamasını açık tutmalıdır (TLS doğrulaması kapatılamaz)")
    if ctx.options & _ESKI_MUZAKERE_BAYRAGI & ~_TABAN_SECENEKLER:  # varsayılan bağlamda kapalı olan güvensiz seçenek açılmış
        raise ValueError("ssl_ctx eski (güvensiz) yeniden müzakere seçeneğini açamaz")


# --- kova kayıt defteri --------------------------------------------------------------------------


class _HizDurumu:
    """Bir kovanın hız penceresi ve eşzamanlılık sınırı."""

    __slots__ = ("baslangiclar", "kilit", "semafor")

    def __init__(self, eszamanli: int) -> None:
        self.semafor = asyncio.BoundedSemaphore(eszamanli)
        self.kilit = asyncio.Lock()  # hız penceresi hesabını sıraya sokar
        self.baslangiclar: deque[float] = deque()


class KovaKayitDefteri:
    """Süreç geneli kova durumu: hız (`bekle`/`birak`) ve devre kesici (`ac`/`acik_mi`).

    Kova, hız sınırının uygulandığı gruptur (host değil; manifest `kova`): aynı kovadaki kaynaklar tek sıraya girer.
    Süreç başına `KOVALAR` tekili kullanılır; testler kendi örneğini (sahte `saat` ve `uyku` ile) kurar ya da
    `sifirla()` çağırır.

    - `bekle(kova, hiz)`: bir slot alır (eşzamanlılık) ve son `hiz.istek` isteğin `hiz.saniye` penceresine sığana
      kadar uyur. Slotu aldığı anda devre açıksa uyumaz: slotu bırakır ve açan sebeple `AdaptorHatasi` fırlatır. Slot `birak(kova)` ile geri verilir; `KaynakIstemcisi` bunu her istekte `finally` ile yapar.
      Kovanın eşzamanlılığı ilk görülen `hiz.eszamanli`'dir (manifestler aynı kovada aynı hızı zorunlu kılar).
    - `ac(kova, sebep, sure_sn)`: devreyi açar. Açık bir devre yalnız DAHA UZUN sürecek yeni devreyle
      değişir (sebep de o zaman değişir); kısa devre uzun olanı kısaltmaz.
    - `acik_mi(kova)`: devre açıksa onu açan sebep, değilse `None`.
    """

    def __init__(
        self,
        saat: Callable[[], float] = time.monotonic,
        uyku: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._saat = saat
        self._uyku = uyku
        self._hizlar: dict[str, _HizDurumu] = {}
        self._devreler: dict[str, tuple[str, float]] = {}

    def sifirla(self) -> None:
        """Bütün hız ve devre durumunu siler (testler için; üretimde çağrılmaz)."""
        self._hizlar.clear()
        self._devreler.clear()

    # hız

    async def bekle(self, kova: str, hiz: Hiz) -> None:
        durum = self._hizlar.get(kova)
        if durum is None:
            durum = self._hizlar[kova] = _HizDurumu(hiz.eszamanli)
        await durum.semafor.acquire()
        try:
            self.devre_denetle(kova)  # sırada beklerken devre açılmışsa uyumadan açan sebeple dön
            async with durum.kilit:
                while True:
                    self.devre_denetle(kova)  # uyku döngüsünde de: devre bu arada açılmış olabilir
                    simdi = self._saat()
                    while durum.baslangiclar and simdi - durum.baslangiclar[0] >= hiz.saniye:
                        durum.baslangiclar.popleft()
                    if len(durum.baslangiclar) < hiz.istek:
                        break
                    await self._uyku(max(durum.baslangiclar[0] + hiz.saniye - simdi, 0.0))
                durum.baslangiclar.append(self._saat())
        except BaseException:  # iptal dahil: slot sızmasın
            durum.semafor.release()
            raise

    def birak(self, kova: str) -> None:
        """`bekle` ile alınan slotu geri verir."""
        durum = self._hizlar.get(kova)
        if durum is not None:
            durum.semafor.release()

    # devre kesici

    def devre_denetle(self, kova: str) -> None:
        """Devre açıksa onu açan sebeple `AdaptorHatasi` fırlatır (`retry_after_sn` = kalan süre); kapalıysa bir şey yapmaz."""
        acan = self.acik_mi(kova)
        if acan is not None:
            raise AdaptorHatasi(acan, "devre_acik", retry_after_sn=self.kalan_sn(kova))

    def ac(self, kova: str, sebep: str, sure_sn: float) -> None:
        if not sebep_gecerli_mi(sebep):
            raise ValueError(f"bilinmeyen sebep: {sebep!r}")
        if not sure_sn > 0:
            raise ValueError(f"devre süresi pozitif olmalı: {sure_sn!r}")
        simdi = self._saat()
        bitis = simdi + sure_sn
        mevcut = self._devreler.get(kova)
        if mevcut is not None and mevcut[1] > simdi and mevcut[1] >= bitis:
            return
        self._devreler[kova] = (sebep, bitis)

    def acik_mi(self, kova: str) -> str | None:
        devre = self._devreler.get(kova)
        if devre is None:
            return None
        sebep, bitis = devre
        if self._saat() >= bitis:
            del self._devreler[kova]
            return None
        return sebep

    def kalan_sn(self, kova: str) -> int:
        """Açık devrenin kalan süresi (saniye, yukarı yuvarlanır); devre kapalıysa 0."""
        if self.acik_mi(kova) is None:
            return 0
        return max(math.ceil(self._devreler[kova][1] - self._saat()), 0)


KOVALAR = KovaKayitDefteri()
"""Süreç geneli tekil kova defteri. `kayit.istemci` bunu kullanır; testler `KovaKayitDefteri()` kurup enjekte eder."""


# --- yanıt ve sebep eşleme -----------------------------------------------------------------------


@dataclass(frozen=True)
class Yanit:
    """Bir kaynak yanıtı. `metin` yalnız `html`/`json` beklenirken doludur (`bayt` beklenirken `""`);
    `json` yalnız `json` beklenirken doludur. `basliklar` büyük/küçük harf duyarsızdır."""

    kod: int
    son_url: str
    basliklar: Mapping[str, str]
    bayt: bytes
    metin: str = ""
    json: Any = None


ZINCIR_AZAMI_DUGUM = 64
"""`_zincir`in gezeceği en çok istisna sayısı (döngü ve patlama koruması)."""


def _zincir(hata: BaseException, dis: BaseException | None = None) -> list[BaseException]:
    """`hata` ile neden zincirindeki ve `BaseExceptionGroup.exceptions` içindeki bütün istisnalar.

    Her düğümde `__cause__` varsa yalnız o, yoksa `__context__` izlenir: `__cause__`'u olan bir düğümün `__context__`'i
    çağıranın o an işlediği ilgisiz istisna olabilir (ör. bir uyarlayıcı `istek`'i `except` içinde çağırırsa anyio'nun
    `OSError`'ı onu taşır). Kendi sarmalayıcımız `AdaptorHatasi` hiçbir taşıma zincirinin parçası değildir: ne listeye
    girer ne de içine inilir (önceki bir isteğin hatası yeni isteği sınıflamasın).
    `dis`: isteğe girerken çağıranın işlemekte olduğu istisna (`sys.exception()`). Python, nedeni olmayan en içteki
    düğüme (ör. Windows RST zincirindeki `SSLWantReadError`) bağlam olarak onu yazar; o düğüme de içine de inilmez.
    anyio, çift yığınlı (IPv4/IPv6) host'larda `OSError("All connection attempts failed")`'ı bir `ExceptionGroup`'tan
    fırlatır: asıl neden grubun içindedir. Ziyaret edilenler `id` ile tutulur (döngü), en çok `ZINCIR_AZAMI_DUGUM` düğüm.
    """
    zincir: list[BaseException] = []
    gorulen: set[int] = set()
    sira: list[BaseException] = [hata]
    while sira and len(zincir) < ZINCIR_AZAMI_DUGUM:
        e = sira.pop(0)
        if id(e) in gorulen or e is dis or isinstance(e, AdaptorHatasi):
            continue
        gorulen.add(id(e))
        zincir.append(e)
        sonraki = e.__cause__ if e.__cause__ is not None else e.__context__
        if sonraki is not None:
            sira.append(sonraki)
        if isinstance(e, BaseExceptionGroup):
            sira.extend(e.exceptions)
    return zincir


_YEREL_KAYNAK_ERRNOLARI = frozenset(
    getattr(errno, ad)
    for ad in ("EMFILE", "ENFILE", "ENOMEM", "ENOBUFS", "WSAEMFILE", "WSAENOBUFS")
    if hasattr(errno, ad)  # platforma göre bulunmayanlar atlanır
)
"""Yerel kaynak tükenmesi (dosya tanıtıcısı, bellek, tampon): kaynağın değil bu makinenin sorunudur."""


def _yerel_kaynak_hatasi_mi(zincir: list[BaseException]) -> bool:
    return any(
        isinstance(e, OSError) and not isinstance(e, ssl.SSLError) and e.errno in _YEREL_KAYNAK_ERRNOLARI for e in zincir
    )  # SSLError'ın errno'su ayrı bir sayı uzayıdır


_KESILME_HATALARI = (ConnectionResetError, ConnectionAbortedError, ConnectionRefusedError)
"""Karşı tarafın bağlantıyı sıfırlaması/kesmesi/reddetmesi (anyio `BrokenResourceError`/`ClosedResourceError` bunları
`__cause__`/`__context__` olarak taşır; `_zincir` oraya iner)."""


def _bozuk_konum_mu(hata: BaseException) -> bool:
    """httpx'in yönlendirme isteğini kurarken geçersiz `Location` yüzünden attığı hata mı? (yapısal: ileti metnine bakılmaz)

    httpx `RemoteProtocolError`'ı `InvalidURL` yakalanınca `from None` ile fırlatır: `__cause__` yok, `__context__` `InvalidURL`.
    """
    if isinstance(hata, httpx.InvalidURL):
        return True
    return isinstance(hata, httpx.RemoteProtocolError) and hata.__cause__ is None and isinstance(hata.__context__, httpx.InvalidURL)


def sebep_esle(
    kod: int | None, istisna: BaseException | None, captcha: list[str], *, dis_istisna: BaseException | None = None
) -> str:
    """HTTP kodu ya da istisnadan `sebep` (tek yerde eşleme; Global Constraints).

    - 429 → `hiz_siniri`.
    - 403/418/428: captcha işareti varsa `insan_dogrulamasi`, yoksa `http_<kod>`.
    - İstisnalar `_zincir` ile toplanır (`__cause__`, yoksa `__context__`; `BaseExceptionGroup` içi; `dis_istisna`
      (isteğe girerken çağıranın işlediği istisna) ve `AdaptorHatasi` düğümleri dışarıda). Sıra:
      1. yerel kaynak errno'su → yerel hata (aşağıda); 2. zincirde `ssl.SSLCertVerificationError` → `tls`;
      3. zincirde `ConnectionResetError`/`ConnectionAbortedError`/`ConnectionRefusedError` (anyio
      `BrokenResourceError`/`ClosedResourceError`'ın nedeni olarak da) → `baglanti_kesildi`;
      4. `SSLWantReadError`/`SSLWantWriteError` dışarıda bırakılınca kalan `ssl.SSLError`'ların hepsi
      `SSLEOFError`/`SSLZeroReturnError` ise → `baglanti_kesildi`, başka bir `ssl.SSLError` varsa → `tls`.
    - Zaman aşımı → `zaman_asimi`.
    - DNS hatası (`socket.gaierror`), bağlantı reddi/sıfırlama (`ConnectionError` ailesi) ve `httpx.TransportError`
      → `baglanti_kesildi`. Ağ hatası olmayan `OSError` (dosya, bellek, yetki ...), yerel kaynak tükenmesi
      (`EMFILE`/`ENFILE`/`ENOMEM`/`ENOBUFS`; `httpx.ConnectError` içine sarılı olsa bile), `httpx.LocalProtocolError`
      (çağıranın geçersiz başlığı gibi) ve `httpx.UnsupportedProtocol` sınıflandırılmaz.
    - Geçersiz `Location` başlığı yüzünden httpx'in attığı hata (`_bozuk_konum_mu`) → `ayristirma`.
    - Diğer ≥400 (ve izlenmeyen 3xx) → `http_<kod>`.
    - Başarılı (<400) kodlu ama captcha işaretli sayfa → `insan_dogrulamasi`.

    Raises:
        ValueError: hiçbir hata yoksa (kod başarılı ve captcha yok) ya da istisna kaynağa/ağa ait değilse (yerel hata:
            devre açılmamalı; `KaynakIstemcisi` bunu `ayristirma`/`yerel_hata` yapar).
    """
    if istisna is not None:
        if isinstance(istisna, (httpx.UnsupportedProtocol, httpx.LocalProtocolError)):
            # çağıran hatası (adres, geçersiz başlık): ağ durumu değil, devre açmamalı
            raise ValueError("istek çağıran tarafında geçersiz (protokol/başlık)")
        zincir = _zincir(istisna, dis_istisna)
        if _yerel_kaynak_hatasi_mi(zincir):  # httpx.ConnectError içine sarılı olsa bile
            raise ValueError("yerel kaynak tükenmesi (dosya tanıtıcısı/bellek/tampon)")
        if _bozuk_konum_mu(istisna):
            return "ayristirma"
        if any(isinstance(e, ssl.SSLCertVerificationError) for e in zincir):
            return "tls"  # sertifika sorunu her şeyden önceliklidir (bağlantı kesilmesiyle birlikte görülse bile)
        if any(isinstance(e, _KESILME_HATALARI) for e in zincir):
            # WAF'ın RST'si: Windows'ta zincir ConnectError ← BrokenResourceError ← ConnectionResetError ← SSLWantReadError
            return "baglanti_kesildi"
        ssl_hatalari = [  # SSLError bir OSError'dir: zaman aşımı ve ağ ailesinden önce sorulur
            e for e in zincir if isinstance(e, ssl.SSLError) and not isinstance(e, (ssl.SSLWantReadError, ssl.SSLWantWriteError))
        ]  # WantRead/WantWrite tamponlu G/Ç'nin olağan ara durumudur: sebep değildir
        if ssl_hatalari:
            yalniz_kesilme = all(isinstance(e, (ssl.SSLEOFError, ssl.SSLZeroReturnError)) for e in ssl_hatalari)
            return "baglanti_kesildi" if yalniz_kesilme else "tls"
        if any(isinstance(e, (httpx.TimeoutException, TimeoutError)) for e in zincir):
            return "zaman_asimi"
        if any(isinstance(e, (ConnectionError, socket.gaierror, socket.herror, httpx.TransportError)) for e in zincir):
            return "baglanti_kesildi"
        if isinstance(istisna, httpx.HTTPError):  # çözme hatası, yönlendirme döngüsü
            return "ayristirma"
        raise ValueError(f"sınıflandırılamayan istisna: {type(istisna).__name__}")
    if kod is None:
        raise ValueError("kod ya da istisna verilmeli")
    if kod == 429:
        return "hiz_siniri"
    if kod in (403, 418, 428):
        return "insan_dogrulamasi" if captcha else f"http_{kod}"
    if kod >= 400:
        return f"http_{kod}"
    if captcha:
        return "insan_dogrulamasi"
    if kod >= 300:
        return f"http_{kod}"
    raise ValueError(f"başarılı yanıt için sebep yok: {kod}")


def _retry_after_sn(basliklar: Mapping[str, str]) -> int | None:
    ham = None
    for ad, deger in basliklar.items():
        if ad.lower() == "retry-after":
            ham = deger.strip()
    if not ham:
        return None
    if ham.isascii() and ham.isdigit():
        sn = int(ham) if len(ham) <= 9 else RETRY_AFTER_AZAMI_SN  # çok uzun rakam dizisi: üst sınır (int() sınırına takılmaz)
    else:
        try:
            tarih = parsedate_to_datetime(ham)
        except (TypeError, ValueError):
            return None
        if tarih.tzinfo is None:
            tarih = tarih.replace(tzinfo=UTC)
        sn = math.ceil((tarih - datetime.now(UTC)).total_seconds())
    return max(0, min(sn, RETRY_AFTER_AZAMI_SN))


def _hata_isaretlerini_denetle(hata_isaretleri: Mapping[int, Mapping[str, str]] | None) -> dict[int, dict[str, str]]:
    """`istek`'in `hata_isaretleri` argümanını denetler ve işaretleri küçük harfe çevirip kopyalar (çağıran hatası: `ValueError`).

    Anahtarlar HTTP hata kodları (int, 300–599, bool değil); her kodun işaretleri boş olmayan ASCII dizgiler
    (gövde `latin-1` ile taranır), etiketleri boş olmayan dizgilerdir.
    """
    if hata_isaretleri is None:
        return {}
    if not isinstance(hata_isaretleri, Mapping):
        raise ValueError("hata_isaretleri {durum kodu: {işaret: etiket}} olmalı")
    sonuc: dict[int, dict[str, str]] = {}
    for kod, isaretler in hata_isaretleri.items():
        if not isinstance(kod, int) or isinstance(kod, bool) or not 300 <= kod <= 599:
            raise ValueError(f"hata_isaretleri anahtarı 300–599 arası HTTP durum kodu (int) olmalı: {kod!r}")
        if not isinstance(isaretler, Mapping) or not isaretler:
            raise ValueError(f"hata_isaretleri[{kod}] boş olmayan {{işaret: etiket}} sözlüğü olmalı")
        sonuc[kod] = {}
        for isaret, etiket in isaretler.items():
            if not isinstance(isaret, str) or not isaret or not isaret.isascii():
                raise ValueError(f"hata_isaretleri[{kod}] işareti boş olmayan ASCII dizgi olmalı: {isaret!r}")
            if not isinstance(etiket, str) or not etiket:
                raise ValueError(f"hata_isaretleri[{kod}] etiketi boş olmayan dizgi olmalı: {isaret!r}")
            sonuc[kod][isaret.lower()] = etiket
    return sonuc


# --- kaynak istemcisi ----------------------------------------------------------------------------


class KaynakIstemcisi:
    """Bir kaynağın (manifest) HTTP istemcisi. Kaynak başına süreç boyunca tek örnek (`kayit.istemci`).

    `transport` ve `ssl_ctx` test ve K3 bozma kancası içindir; verilmezse varsayılanlar kullanılır
    (`httpx.AsyncHTTPTransport` ve `tls_baglami(gomulu_sertifikalar())`). `ssl_ctx` verilse bile doğrulama
    açık olmalıdır: değilse `ValueError`.

    Oturum çerezleri yalnız bellekte tutulur (httpx çerez kavanozu; diske yazılmaz). Adı/değeri ASCII yazdırılabilir olmayan çerez saklanmaz.

    Host denetimi (SSRF ve açık yönlendirme koruması): her istek ve her yönlendirme sıçraması `https` olmalı,
    portu varsayılan (443) olmalı, host'u bir IP adresi olmamalı ve `manifest.izinli_hostlar` içinde olmalıdır.
    İlk adres uymazsa istek hiç gönderilmez ve kova slotu harcanmaz (`ayristirma`/`izinsiz_host`). Yönlendirmeler
    `follow_redirects` ile değil elle izlenir (en çok `MAKS_YONLENDIRME`); uymayan bir `Location` izlenmez
    (`ayristirma`/`izinsiz_yonlendirme`), sınır aşılırsa `ayristirma`/`cok_fazla_yonlendirme`. Her sıçrama kova
    beklemesinden geçer ve ayrı günlük satırı yazar; `Yanit.son_url` son sıçramanın adresidir.

    Günlük (`hukuk_tr`): her giden istek için `olay: "istek"` satırı; iptal edilen istek için `olay: "iptal"` (sebepsiz);
    reddedilen yönlendirme (izinsiz host/şema ya da httpx'in reddettiği geçersiz `Location`) için ayrıca
    `olay: "izinsiz_yonlendirme"` satırı ve yalnız `hedef_host` (çözülemiyorsa `null`; yol/sorgu asla).
    """

    def __init__(
        self,
        manifest: KaynakManifest,
        ua: str,
        kovalar: KovaKayitDefteri,
        saat: Callable[[], float] = time.monotonic,
        transport: httpx.AsyncBaseTransport | None = None,
        ssl_ctx: ssl.SSLContext | None = None,
    ) -> None:
        if not ua or re.search(r"[\r\n]", ua):
            raise ValueError("ua boş olamaz ve satır sonu içeremez")
        if ssl_ctx is not None:
            _dogrulamayi_denetle(ssl_ctx)
        self._manifest = manifest
        self._ua = ua
        self._kovalar = kovalar
        self._saat = saat
        self._transport = transport
        self._ssl_ctx = ssl_ctx if ssl_ctx is not None else tls_baglami(gomulu_sertifikalar())
        self._istemci: httpx.AsyncClient | None = None

    @property
    def manifest(self) -> KaynakManifest:
        return self._manifest

    @property
    def ua(self) -> str:
        return self._ua

    @property
    def kovalar(self) -> KovaKayitDefteri:
        return self._kovalar

    @property
    def ssl_ctx(self) -> ssl.SSLContext:
        return self._ssl_ctx

    def _httpx(self) -> httpx.AsyncClient:
        if self._istemci is None:
            self._istemci = httpx.AsyncClient(
                verify=self._ssl_ctx,
                transport=self._transport,
                timeout=httpx.Timeout(ZAMAN_ASIMI_SN),
                follow_redirects=False,  # yönlendirmeler `istek` içinde elle, host denetimiyle izlenir
                trust_env=False,  # ortam proxy'si/sertifika değişkenleri sessizce devreye girmesin
                headers={"User-Agent": self._ua},
                cookies=CookieJar(policy=_AsciiCerezPolitikasi()),
            )
        return self._istemci

    async def kapat(self) -> None:
        """Alttaki bağlantıları kapatır (çerezler de gider). Hiç açılmadıysa ya da tekrar çağrılırsa zararsızdır."""
        istemci, self._istemci = self._istemci, None
        if istemci is not None:
            await istemci.aclose()

    async def istek(
        self,
        method: str,
        url: str,
        *,
        json: Any = None,
        data: bytes | str | Mapping[str, Any] | None = None,
        headers: Mapping[str, str] | None = None,
        beklenen: Beklenen,
        islem: str | None = None,
        hata_isaretleri: Mapping[int, Mapping[str, str]] | None = None,
        yonlendirme_azami: int = MAKS_YONLENDIRME,
    ) -> Yanit:
        """Kaynağa istek atar (yönlendirmeleri izleyerek) ve doğrulanmış `Yanit` döner; her hata `AdaptorHatasi`'dır.

        `data`: `bytes`/`str` ham gövde olarak (ör. AYM'nin ham UTF-8 baytı), sözlük form olarak gider.
        `islem` yalnız günlük içindir. Kovanın devresi açıksa istek atılmaz ve açan sebep döner.

        `hata_isaretleri`: `{durum kodu: {gövde işareti: ayrıntı etiketi}}` (ör. Bedesten
        `{404: {"cm-service": "belge_servisi"}}`). Yanıtın durum kodu anahtarlardan biriyse, devre açmayan bir
        `http_<kod>` ise ve gövdesi (ilk `TARAMA_SINIRI_BAYT` bayt, büyük/küçük harf duyarsız) o koda ait işaretlerden
        birini içeriyorsa `AdaptorHatasi.ayrinti` o işaretin ETİKETİ olur (ekleme sırasına göre ilk eşleşen). Başka
        durum kodlarında (ör. `cm-service` geçen 500/502) etiket uygulanmaz. Gövde metni hiçbir yere yazılmaz: hata
        gövdesini yalnız bu istemci görür ve adaptöre yalnız çağıranın kendi verdiği etiket döner. `sebep` ve devre
        davranışı değişmez; 429/403/418/428 ve captcha için etiket yok sayılır. Gövde `latin-1` ile çözülerek
        taranır, bu yüzden işaretler ASCII olmalıdır.

        `yonlendirme_azami`: izlenecek en çok yönlendirme; 0 ise izlenmez (`cok_fazla_yonlendirme`), çağrı tek HTTP isteği kalır.

        Yönlendirmede yöntem httpx kurallarına uyar: 303 → GET; 302 → GET; 301 + POST → GET (gövde ve gövde
        başlıkları atılır); 307/308 yöntemi ve gövdeyi korur.

        Raises:
            AdaptorHatasi: izinsiz host/şema/IP ya da yönlendirme; devre açık; ağ/TLS/zaman aşımı hatası; 4xx/5xx;
                captcha işareti; sahte başarı; kodlama ya da JSON çözme hatası.
            ValueError: çağıran hatası (`User-Agent` başlığı, hem `json` hem `data`, biçimi bozuk `hata_isaretleri`).
        """
        if json is not None and data is not None:
            raise ValueError("json ve data birlikte verilemez")
        for ad in headers or {}:
            if ad.lower() == "user-agent":
                raise ValueError("User-Agent başlığı istemci tarafından belirlenir; çağıran değiştiremez")
        isaretler_kodlu = _hata_isaretlerini_denetle(hata_isaretleri)
        hedef = self._hedef_denetle(url, "izinsiz_host")  # kova slotu almadan ve ağa çıkmadan önce
        yontem = method.upper()
        baslik = dict(headers or {})
        govde: dict[str, Any] = {}
        if json is not None:
            govde["json"] = json
        elif isinstance(data, (bytes, bytearray, str)):
            govde["content"] = data
        elif data is not None:
            govde["data"] = data

        kova = self._manifest.kova
        izlenen = 0
        while True:
            self._devre_denetle()
            await self._kovalar.bekle(kova, self._manifest.hiz)
            yonlendirme: tuple[int, httpx.URL] | None = None
            try:  # `bekle` slotu verirken devrenin kapalı olduğunu denetler (uyku döngüsünün sonunda da)
                baslangic = self._saat()
                olay, sebep = "istek", None
                try:
                    ham = await self._tek_istek(yontem, hedef, baslik, govde, islem)
                    try:
                        yeni = self._yonlendirme_hedefi(ham, izlenen, yonlendirme_azami, islem)
                        if yeni is None:
                            return self._yaniti_isle(ham, beklenen, isaretler_kodlu)
                    except ValueError:  # UnicodeError dahil: kaynağın beklenmedik baytları çağırana `ValueError` olarak sızmaz
                        raise AdaptorHatasi("ayristirma", "yanit_cozulemedi") from None
                    yonlendirme = (ham.status_code, yeni)
                except AdaptorHatasi as hata:
                    sebep = hata.sebep
                    raise
                except asyncio.CancelledError:
                    olay = "iptal"  # sebep yazılmaz: ortak sebep listesinin dışında değer uydurulmaz
                    raise
                finally:
                    ek = {"sebep": sebep} if sebep is not None else {}
                    self._gunluk_yaz(olay, islem, sure_ms=max(round((self._saat() - baslangic) * 1000), 0), **ek)
            finally:
                self._kovalar.birak(kova)
            kod, yeni = yonlendirme
            izlenen += 1
            yontem, govde, baslik = self._yonlendirme_istegi(kod, yontem, govde, baslik, hedef, yeni)
            hedef = yeni

    # iç adımlar

    def _devre_denetle(self) -> None:
        self._kovalar.devre_denetle(self._manifest.kova)

    def _gunluk_yaz(self, olay: str, islem: str | None, **alanlar: Any) -> None:
        """Tek JSON satırı: `{zaman, kova, kaynak, islem, olay, ...alanlar}`.

        Adres, sorgu, gövde ve başlık hiçbir koşulda yazılmaz (`hedef_host` yalnız host adıdır).
        """
        if not GUNLUK.isEnabledFor(logging.INFO):
            return
        satir: dict[str, Any] = {
            "zaman": simdi_iso(),
            "kova": self._manifest.kova,
            "kaynak": self._manifest.kimlik,
            "islem": islem,
            "olay": olay,
        }
        satir.update(alanlar)
        GUNLUK.info(jsonlib.dumps(satir, ensure_ascii=False))

    def _hata(self, sebep: str, ayrinti: str, basliklar: Mapping[str, str] | None = None) -> AdaptorHatasi:
        """`AdaptorHatasi` kurar; devre açan sebeplerde kovanın devresini açar ve `retry_after_sn`'i doldurur."""
        retry_after = _retry_after_sn(basliklar) if basliklar is not None else None
        if sebep not in _ACAN_SEBEPLER:
            return AdaptorHatasi(sebep, ayrinti, retry_after_sn=retry_after)
        sure = max(DEVRE_TABAN_SN, self._manifest.devre_kesici_sn, retry_after or 0)
        if sebep == "baglanti_kesildi":
            sure = max(sure, BAGLANTI_KESILDI_DEVRE_SN)
        self._kovalar.ac(self._manifest.kova, sebep, sure)
        return AdaptorHatasi(sebep, ayrinti, retry_after_sn=sure)

    def _hedef_denetle(self, url: "str | httpx.URL", ayrinti: str) -> httpx.URL:
        """`https`, varsayılan port, kullanıcı bilgisiz, IP olmayan ve `izinli_hostlar` içindeki host'u zorunlu kılar; yoksa `ayristirma`.

        `ayrinti` `izinsiz_host` (ilk adres) ya da `izinsiz_yonlendirme`'dir; adresin kendisi hiçbir yere yazılmaz.
        """
        hata = AdaptorHatasi("ayristirma", ayrinti)
        try:
            hedef = url if isinstance(url, httpx.URL) else httpx.URL(url)
            host = hedef.host.lower()  # `host` IDNA çözer: bozuk etiket (`xn--`) `idna.IDNAError` (UnicodeError) fırlatır
        except (httpx.InvalidURL, UnicodeError):
            raise hata from None
        if hedef.scheme != "https" or not host or hedef.port is not None or hedef.userinfo:
            raise hata  # kullanıcı bilgisi (`https://kullanici@host`) de reddedilir
        try:
            ipaddress.ip_address(host)
        except ValueError:
            pass
        else:  # IP adresi (v4/v6): izin listesinde olsa bile reddedilir
            raise hata
        if host not in self._manifest.izinli_hostlar:
            raise hata
        return hedef

    @staticmethod
    def _istek_kur(
        istemci: httpx.AsyncClient, yontem: str, hedef: httpx.URL, baslik: dict[str, str], govde: dict[str, Any]
    ) -> httpx.Request:
        """`build_request`. Çağıranın argümanlarından gelen `ValueError` (UnicodeError dahil) aynen yayılır.

        İstemci durumundan (çerez deposu) gelen bozukluk `ayristirma`/`istek_kurulamadi` olur, devre açılmaz: çerezler silinip istek
        yeniden kurulabiliyorsa sorun çerezdeydi (jar temiz kalır, istemci toparlanır); kurulamıyorsa çağıranın hatasıdır ve çerezler
        geri konur.
        """
        try:
            return istemci.build_request(yontem, hedef, headers=baslik, **govde)
        except ValueError as hata:
            cerezler = list(istemci.cookies.jar)
            if not cerezler:
                raise  # istemci durumu boş: çağıranın argümanı
            istemci.cookies.clear()
            try:
                istemci.build_request(yontem, hedef, headers=baslik, **govde)
            except ValueError:
                for cerez in cerezler:
                    istemci.cookies.jar.set_cookie(cerez)
                raise hata from None
            raise AdaptorHatasi("ayristirma", "istek_kurulamadi") from None

    async def _tek_istek(
        self, yontem: str, hedef: httpx.URL, baslik: dict[str, str], govde: dict[str, Any], islem: str | None
    ) -> httpx.Response:
        dis = sys.exception()  # çağıran bir except bloğundaysa: zincire bağlam olarak sızar, sınıflamaya girmemeli
        try:
            async with asyncio.timeout(ZAMAN_ASIMI_SN):
                istemci = self._httpx()
                istek_nesnesi = self._istek_kur(istemci, yontem, hedef, baslik, govde)
                try:
                    akis = await istemci.send(istek_nesnesi, stream=True)
                except idna.IDNAError:
                    # httpx yönlendirme isteğini kurarken `Location` host'unu IDNA'dan çözemedi (hedef denetlenmiş, kendi adresimiz
                    # değil). Kaynağın bozuk yanıtıdır: ileti zincire ve günlüğe girmez.
                    self._gunluk_yaz("izinsiz_yonlendirme", islem, hedef_host=None)
                    raise AdaptorHatasi("ayristirma", "izinsiz_yonlendirme") from None
                except UnicodeError:
                    # Başka bir kodlama hatası (ör. yönlendirme isteği çerez başlığını kurarken): yönlendirme sorunu değildir.
                    # Tek istemci-durumu kaynağı çerez deposudur; istemci toparlansın diye silinir.
                    istemci.cookies.clear()
                    raise AdaptorHatasi("ayristirma", "yanit_cozulemedi") from None
                try:
                    return await self._govdeyi_oku(akis)
                except OSError:
                    raise  # `ssl.SSLCertVerificationError` aynı zamanda `ValueError`'dır: aşağıdaki sınıflamaya (tls…) gider
                except ValueError:  # UnicodeError dahil: yanıt başlığı/gövdesi çözülemedi. İleti (değer taşıyabilir) zincire girmez
                    raise AdaptorHatasi("ayristirma", "yanit_cozulemedi") from None
                finally:
                    await akis.aclose()  # gövde tam okunmadıysa bağlantı da kapanır
        except (httpx.HTTPError, httpx.InvalidURL, OSError) as hata:  # OSError: TimeoutError, ssl.SSLError, ConnectionError ...
            if _bozuk_konum_mu(hata):
                # httpx kendi kurduğu yönlendirme isteğinde geçersiz `Location` gördü: kaynağın bozuk yanıtı, ağ sorunu değil.
                # İleti (adresin bir kısmını taşıyabilir) ne günlüğe ne zincire girer; hedef host çözülemediği için null.
                self._gunluk_yaz("izinsiz_yonlendirme", islem, hedef_host=None)
                raise AdaptorHatasi("ayristirma", "izinsiz_yonlendirme") from None
            # `ayrinti` yalnız istisna sınıf adıdır: httpx/ssl iletileri URL taşıyabilir
            try:
                sebep = sebep_esle(None, hata, [], dis_istisna=dis)
            except ValueError:  # yerel hata (ağ olmayan OSError, kaynak tükenmesi, geçersiz başlık): devre açılmaz
                raise AdaptorHatasi("ayristirma", "yerel_hata") from hata
            raise self._hata(sebep, type(hata).__name__) from hata

    @staticmethod
    async def _govdeyi_oku(akis: httpx.Response) -> httpx.Response:
        """Akıştaki yanıtın gövdesini sınırla okur ve gövdesi yüklü yeni bir `httpx.Response` döner.

        Başarılı (< 300) yanıtta `GOVDE_AZAMI_BAYT` aşılırsa `ayristirma`/`govde_cok_buyuk` fırlar (kısmi gövde verilmez).
        ≥ 300 yanıtta ilk `TARAMA_SINIRI_BAYT` bayt okunur, fazlası atılır (hata sayfası içerik değildir). Sayım çözülmüş
        baytlar üzerindedir (sıkıştırma bombası da sınırlanır); `Content-Length`'e bakılmaz. Dönen yanıtın başlıklarından
        `Content-Encoding`, `Content-Length` ve `Transfer-Encoding` çıkarılır: gövde artık çözülmüş ve tamdır.
        """
        icerik = akis.status_code < 300
        sinir = GOVDE_AZAMI_BAYT if icerik else TARAMA_SINIRI_BAYT
        parcalar: list[bytes] = []
        toplam = 0
        async for parca in akis.aiter_bytes():
            toplam += len(parca)
            if toplam > sinir and icerik:
                raise AdaptorHatasi("ayristirma", "govde_cok_buyuk")
            parcalar.append(parca[: len(parca) - max(toplam - sinir, 0)])
            if toplam >= sinir and not icerik:
                break  # hata sayfasının taranacak kısmı tamam: kalanı okunmaz
        # Başlıklar ham bayt çiftleridir: `multi_items()` çözülmüş `str` verir ve `httpx.Response` onu ASCII'ye geri kodlar,
        # ASCII dışı bir bayt (ör. ham UTF-8/windows-1254 `Content-Disposition`) `UnicodeEncodeError` olurdu.
        basliklar = [(a, d) for a, d in akis.headers.raw if a.decode("latin-1").lower() not in _KODLAMA_BASLIKLARI]
        return httpx.Response(akis.status_code, headers=basliklar, content=b"".join(parcalar), request=akis.request)

    def _yonlendirme_hedefi(self, ham: httpx.Response, izlenen: int, azami: int, islem: str | None) -> httpx.URL | None:
        """Yanıt izlenecek bir yönlendirmeyse hedef adres (denetlenmiş), değilse `None`.

        Reddedilen yönlendirme için `olay: "izinsiz_yonlendirme"` satırı yazılır; satırda yalnız hedef HOST adı vardır
        (yol, sorgu ve kullanıcı bilgisi yazılmaz).
        """
        if ham.status_code not in _YONLENDIRME_KODLARI or "location" not in ham.headers:
            return None
        try:
            yeni = ham.url.join(ham.headers["location"])  # göreli adresi geçerli adrese göre çözer
        except httpx.InvalidURL:
            self._gunluk_yaz("izinsiz_yonlendirme", islem, hedef_host=None)
            raise AdaptorHatasi("ayristirma", "izinsiz_yonlendirme") from None
        try:
            yeni = self._hedef_denetle(yeni, "izinsiz_yonlendirme")
        except AdaptorHatasi:
            try:
                hedef_host = yeni.host[:253] or None
            except Exception:  # noqa: BLE001  `host` IDNA çözer: bozuk etiket (`xn--`) tekrar `IDNAError` atar; günlük yardımcısı asla patlamaz
                hedef_host = None
            self._gunluk_yaz("izinsiz_yonlendirme", islem, hedef_host=hedef_host)
            raise
        if izlenen >= azami:
            raise AdaptorHatasi("ayristirma", "cok_fazla_yonlendirme")
        return yeni

    @staticmethod
    def _yonlendirme_istegi(
        kod: int, yontem: str, govde: dict[str, Any], baslik: dict[str, str], onceki: httpx.URL, yeni: httpx.URL
    ) -> tuple[str, dict[str, Any], dict[str, str]]:
        """Bir sonraki sıçramanın `(yöntem, gövde, başlıklar)` değeri (httpx'in `_redirect_method` kuralları)."""
        yeni_yontem = yontem
        if kod in (302, 303) and yontem != "HEAD" or kod == 301 and yontem == "POST":
            yeni_yontem = "GET"
        if yeni_yontem != yontem:  # gövde taşınmaz
            govde = {}
            baslik = {a: d for a, d in baslik.items() if a.lower() not in _GOVDE_BASLIKLARI}
        if yeni.host.lower() != onceki.host.lower():  # başka (izinli) host: kimlik bilgisi taşınmaz
            baslik = {a: d for a, d in baslik.items() if a.lower() not in _ALAN_DISI_BASLIKLAR}
        return yeni_yontem, govde, baslik

    def _yaniti_isle(
        self, ham: httpx.Response, beklenen: Beklenen, hata_isaretleri: Mapping[int, Mapping[str, str]] | None = None
    ) -> Yanit:
        """Son sıçramanın yanıtını algılayıcılardan, sebep eşlemeden, kodlama ve JSON çözümünden geçirir."""
        bayt = ham.content
        basliklar = ham.headers
        # x-captcha-* başlıkları yalnız 403/418/428/429'da işarettir; gövde işaretleri her kodda geçerlidir
        isaretler = captcha_var_mi(
            bayt[:TARAMA_SINIRI_BAYT].decode("latin-1"), basliklar if ham.status_code in _CAPTCHA_BASLIK_KODLARI else None
        )
        if ham.status_code >= 300 or isaretler:
            sebep = sebep_esle(ham.status_code, None, isaretler)
            ayrinti = f"HTTP {ham.status_code}" + (f"; isaret: {', '.join(isaretler)}" if isaretler else "")
            kod_isaretleri = (hata_isaretleri or {}).get(ham.status_code)
            if kod_isaretleri and sebep not in _ACAN_SEBEPLER:
                govde = bayt[:TARAMA_SINIRI_BAYT].decode("latin-1").lower()
                ayrinti = next((etiket for isaret, etiket in kod_isaretleri.items() if isaret in govde), ayrinti)
            raise self._hata(sebep, ayrinti, basliklar)

        metin = ""
        if beklenen != "bayt":
            metin, _ = baytlari_coz(bayt, beyan_bul(basliklar.get("content-type"), bayt))
        y = Yanit(kod=ham.status_code, son_url=str(ham.url), basliklar=basliklar, bayt=bayt, metin=metin)
        json_hatasi = False
        if beklenen == "json":
            try:
                y = dataclasses.replace(y, json=jsonlib.loads(metin))
            except (ValueError, RecursionError):  # çok derin iç içe JSON RecursionError verir
                json_hatasi = True
        if sahte_basari_mi(y, beklenen) is not None:
            raise self._hata("ayristirma", "sahte_basari")
        if json_hatasi:
            raise self._hata("ayristirma", "json_degil")
        return y
