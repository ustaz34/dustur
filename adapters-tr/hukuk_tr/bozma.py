"""K3 bozma kancası (Task 10): kabul denemelerinde bir kaynağı bilerek bozar.

YALNIZ `HUKUK_TR_ORTAM=kabul` iken ve `servis.baslangic_denetimi` içinden tembel içe aktarılır; üretimde bu modül hiç yüklenmez
ve `BOZMA` ortam değişkeni yok sayılır. Amaç kapının hata yollarını (K3) gerçek işçi üzerinden denemektir: devre kesici açılır mı,
`sonuc_yok` yerine `kaynak_erisilemedi` mi döner, vb.

`BOZMA` değeri `mod` ya da `mod:kaynak[,kaynak...]` biçimindedir (kaynak verilmezse bütün aktif kaynaklar bozulur):

- `dns`: kaynağın adı çözülemez. İstemci host izin listesini AYNEN uygular; bozulan yalnız ağ katmanıdır: taşıma, gerçek bir ad
  sorgusu yapmadan `socket.gaierror`'dan türeyen `httpx.ConnectError` fırlatır → `baglanti_kesildi`.
- `tls`: güven çapası olmayan (boş CA paketi) bir TLS bağlamı kullanılır; sertifika ve host adı doğrulaması AÇIK kalır, yalnız
  hiçbir sertifikaya güvenilmez → `tls`. (Gerçek ağa gider; el sıkışma sertifika hatasıyla biter.)
- `429`: sahte `429` yanıtı → `hiz_siniri` ve kovanın devresi açılır.
- `captcha`: sahte `403` + `data-sitekey` işareti → `insan_dogrulamasi`; istek durur, hiçbir şey aşılmaz.

Enjeksiyon `KaynakIstemcisi`'nin `transport`/`ssl_ctx` kancalarıyla yapılır; üretim kod yolları değişmez. TLS doğrulaması hiçbir modda
kapatılmaz.
"""

import socket
import ssl

import httpx

from hukuk_tr.http import KaynakIstemcisi, KovaKayitDefteri
from hukuk_tr.manifest import KaynakManifest

MODLAR = ("dns", "tls", "429", "captcha")
CAPTCHA_GOVDESI = '<html><body><div class="g-recaptcha" data-sitekey="bozma-kancasi"></div></body></html>'


class BozmaHatasi(ValueError):
    """Geçersiz `BOZMA` değeri."""


def coz(deger: str) -> tuple[str, frozenset[str] | None]:
    """`mod` ya da `mod:kaynak[,kaynak...]` → `(mod, kaynaklar | None)`. Bilinmeyen mod `BozmaHatasi`."""
    mod, ayirac, kaynaklar = deger.strip().partition(":")
    mod = mod.strip().lower()
    if mod not in MODLAR:
        raise BozmaHatasi(f"BOZMA {', '.join(MODLAR)} değerlerinden biri olmalı (isteğe bağlı ':kaynak,kaynak' eki ile)")
    if not ayirac:
        return mod, None
    secilen = frozenset(k.strip() for k in kaynaklar.split(",") if k.strip())
    if not secilen:
        raise BozmaHatasi("BOZMA içinde ':' sonrası en az bir kaynak kimliği olmalı")
    return mod, secilen


class CozulemeyenAdTasimasi(httpx.AsyncBaseTransport):
    """Her isteği, gerçek bir ad sorgusu yapmadan, ad çözülemedi hatasıyla (`socket.gaierror` → `httpx.ConnectError`) bitirir."""

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        try:
            raise socket.gaierror(getattr(socket, "EAI_NONAME", -2), "bozma: ad çözülemiyor")
        except socket.gaierror as hata:
            raise httpx.ConnectError("bozma: ad çözülemiyor", request=request) from hata


def guven_capasiz_baglam() -> ssl.SSLContext:
    """Doğrulaması AÇIK ama hiçbir güven çapası yüklenmemiş bağlam: sertifika ve host adı denetlenir, hiçbir sertifika geçemez."""
    baglam = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)  # sertifika zorunlu ve host adı denetimi açık gelir; varsayılan CA'lar yüklenmez
    return baglam


def sahte_yanit_tasimasi(kod: int, *, govde: str = "", basliklar: dict[str, str] | None = None) -> httpx.MockTransport:
    return httpx.MockTransport(lambda istek: httpx.Response(kod, text=govde, headers=basliklar))


def istemci_olustur(manifest: KaynakManifest, ua: str, kovalar: KovaKayitDefteri, mod: str) -> KaynakIstemcisi:
    """`mod` için bozulmuş bir `KaynakIstemcisi`. Host izin listesi, kova hızı ve devre kesici gerçek kodla çalışmaya devam eder."""
    if mod == "dns":
        return KaynakIstemcisi(manifest, ua, kovalar, transport=CozulemeyenAdTasimasi())
    if mod == "tls":
        return KaynakIstemcisi(manifest, ua, kovalar, ssl_ctx=guven_capasiz_baglam())
    if mod == "429":
        return KaynakIstemcisi(manifest, ua, kovalar, transport=sahte_yanit_tasimasi(429, govde="bozma: hız sınırı"))
    if mod == "captcha":
        return KaynakIstemcisi(
            manifest, ua, kovalar, transport=sahte_yanit_tasimasi(403, govde=CAPTCHA_GOVDESI, basliklar={"Content-Type": "text/html"})
        )
    raise BozmaHatasi(f"bilinmeyen bozma modu: {mod!r}")
