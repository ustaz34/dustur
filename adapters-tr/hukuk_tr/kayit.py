"""Adaptör kayıt defteri ve kaynak istemcisi önbelleği (Task 4, spec §5.9).

Yeni kaynak eklemek çekirdek koda dokunmayı gerektirmez: adaptör, `hukuk_tr.adaptorler` entry-point grubuna
kaydolur ve `entry_pointleri_yukle()` onu bulur. Bir giriş `Adaptor` yapısına uyan bir NESNE ya da MODÜL'e çözülür:

    [project.entry-points."hukuk_tr.adaptorler"]
    bedesten = "hukuk_tr.adaptorler.bedesten"            # modül: kimlik, islemler ve kanarya tanımlar
    ornek = "paket.modul:ADAPTOR"                        # nesne

`istemci(kimlik)` kaynak başına süreç boyunca tek `KaynakIstemcisi` verir (manifest `HUKUK_TR_KAYNAKLAR`
ya da paket verisinden, UA `HUKUK_TR_UA_ILETISIM`'den, kova defteri süreç geneli `http.KOVALAR`).
"""

import importlib.metadata
import re
from collections.abc import Awaitable, Callable
from typing import Any, Protocol, runtime_checkable

from hukuk_tr import http
from hukuk_tr.http import KaynakIstemcisi, ua_olustur
from hukuk_tr.manifest import tum_manifestler
from hukuk_tr.zarf import AramaSonucu

ENTRY_POINT_GRUBU = "hukuk_tr.adaptorler"
_KIMLIK_KALIBI = re.compile(r"[a-z][a-z0-9_]*")


@runtime_checkable
class Adaptor(Protocol):
    """Bir kaynağın adaptörü: kimliği, işlemleri ve sağlık kanaryası.

    `islemler`: işlem adı → anahtar sözcük parametreli `async` işlev (işçi istek gövdesi parametrelerdir).
    `kanarya(istemci, govde)`: manifestteki kanarya işlemini `govde` ile çalıştırır.
    """

    kimlik: str
    islemler: dict[str, Callable[..., Awaitable[Any]]]

    async def kanarya(self, istemci: KaynakIstemcisi, govde: dict) -> AramaSonucu: ...


ADAPTORLER: dict[str, Adaptor] = {}
_ISTEMCILER: dict[str, KaynakIstemcisi] = {}


def kaydet(a: Adaptor) -> None:
    """Adaptörü kimliğiyle kaydeder. Aynı nesneyi yeniden kaydetmek zararsızdır; aynı kimlikle başka nesne `ValueError`.

    Raises:
        ValueError: `Adaptor` yapısına uymuyorsa ya da kimlik başka bir adaptörde kullanılıyorsa.
    """
    kimlik = getattr(a, "kimlik", None)
    if not isinstance(a, Adaptor):
        raise ValueError(f"adaptör kimlik, islemler ve kanarya tanımlamalı: {a!r}")
    if not isinstance(kimlik, str) or not _KIMLIK_KALIBI.fullmatch(kimlik):
        raise ValueError(f"adaptör kimliği [a-z][a-z0-9_]* olmalı: {kimlik!r}")
    islemler = a.islemler
    if not isinstance(islemler, dict) or not all(isinstance(ad, str) and callable(f) for ad, f in islemler.items()):
        raise ValueError(f"{kimlik}: islemler ad → çağrılabilir sözlüğü olmalı")
    if not callable(a.kanarya):
        raise ValueError(f"{kimlik}: kanarya çağrılabilir olmalı")
    mevcut = ADAPTORLER.get(kimlik)
    if mevcut is not None and mevcut is not a:
        raise ValueError(f"adaptör kimliği zaten kayıtlı: {kimlik}")
    ADAPTORLER[kimlik] = a


def entry_pointleri_yukle() -> list[str]:
    """`hukuk_tr.adaptorler` grubundaki her girişi yükler, `Adaptor`'a çözer ve kaydeder; yüklenen kimlikleri döner.

    Raises:
        RuntimeError: bir giriş yüklenemezse ya da `Adaptor` yapısına uymayan bir şeye çözülürse (iletide giriş adı vardır).
    """
    yuklenen: list[str] = []
    for giris in importlib.metadata.entry_points(group=ENTRY_POINT_GRUBU):
        try:
            adaptor = giris.load()
            kaydet(adaptor)
        except Exception as hata:
            raise RuntimeError(f"adaptör girişi yüklenemedi: {giris.name} ({type(hata).__name__})") from hata
        yuklenen.append(adaptor.kimlik)
    return yuklenen


def istemci(kimlik: str) -> KaynakIstemcisi:
    """Kaynak başına süreç boyunca tek `KaynakIstemcisi`.

    Raises:
        ValueError: manifestlerde böyle bir kaynak yoksa.
        YapilandirmaHatasi: `HUKUK_TR_UA_ILETISIM` tanımlı değilse.
    """
    mevcut = _ISTEMCILER.get(kimlik)
    if mevcut is not None:
        return mevcut
    manifestler = tum_manifestler()
    if kimlik not in manifestler:
        raise ValueError(f"bilinmeyen kaynak: {kimlik}")
    yeni = KaynakIstemcisi(manifestler[kimlik], ua_olustur(), http.KOVALAR)  # KOVALAR çağrı anında okunur (testler değiştirir)
    _ISTEMCILER[kimlik] = yeni
    return yeni


async def istemcileri_kapat() -> None:
    """Bütün kaynak istemcilerini kapatır ve önbelleği boşaltır (süreç kapanırken ve testlerde)."""
    istemciler = list(_ISTEMCILER.values())
    _ISTEMCILER.clear()
    for i in istemciler:
        await i.kapat()
