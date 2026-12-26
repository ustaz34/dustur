"""Servis testlerinin ortak yardımcıları (`test_servis.py`, `test_servis_uvicorn.py`).

Hiçbir test gerçek bir siteye gitmez: beş kaynağın istemcisi manifestten kurulur ve `httpx.MockTransport`'a bağlanır, `kayit._ISTEMCILER`
önbelleğine konur; servis `kayit.istemci()` ile bunları bulur. Kova defteri ve saat sahtedir. Anahtar testte üretilir (depoya yazılmaz).
"""

import json
import re
import secrets
from collections.abc import Callable
from pathlib import Path

import httpx
from jsonschema import Draft202012Validator

from hukuk_tr.http import KaynakIstemcisi, KovaKayitDefteri
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.sema import isci_sema, kayit_defteri

TESTLER = Path(__file__).parent
MANIFESTLER = TESTLER / "manifestler"
UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)"
KAYNAKLAR = ("aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay")

UUID_B1 = "00000000-0000-4000-8000-0000000000b1"


def anahtar_uret() -> str:
    """Test için ≥ 32 baytlık rastgele anahtar (her çağrıda farklı; hiçbir dosyaya yazılmaz)."""
    return secrets.token_urlsafe(48)


def fixture(kaynak: str, ad: str):
    return json.loads((TESTLER / "fixtures" / kaynak / ad).read_text(encoding="utf-8"))


def json_yanit(nesne, kod: int = 200) -> httpx.Response:
    return httpx.Response(kod, content=json.dumps(nesne).encode("utf-8"), headers={"content-type": "application/json"})


class SahteAg:
    """Kaynak başına sıradaki hazır yanıtları (ya da `istek → yanıt` işlevlerini) veren, gelen her isteği kaydeden sahte ağ."""

    def __init__(self) -> None:
        self.yanitlar: dict[str, list] = {}
        self.istekler: list[tuple[str, httpx.Request]] = []

    def yanit(self, kimlik: str, *yanitlar) -> None:
        self.yanitlar[kimlik] = list(yanitlar)

    def _isleyici(self, kimlik: str) -> Callable[[httpx.Request], httpx.Response]:
        def isle(istek: httpx.Request) -> httpx.Response:
            self.istekler.append((kimlik, istek))
            kuyruk = self.yanitlar.get(kimlik)
            assert kuyruk, f"{kimlik}: beklenmeyen kaynak isteği"
            yanit = kuyruk.pop(0) if len(kuyruk) > 1 else kuyruk[0]
            return yanit(istek) if callable(yanit) else yanit

        return isle

    def istemciler(self, manifestler: Path, kovalar: KovaKayitDefteri, saat) -> dict[str, KaynakIstemcisi]:
        return {
            kimlik: KaynakIstemcisi(
                manifest_yukle(manifestler / f"{kimlik}.yaml"),
                UA,
                kovalar,
                saat=saat,
                transport=httpx.MockTransport(self._isleyici(kimlik)),
            )
            for kimlik in KAYNAKLAR
        }

    def kaynak_istekleri(self, kimlik: str) -> list[httpx.Request]:
        return [i for k, i in self.istekler if k == kimlik]


def manifest_dizini(hedef: Path, degisiklikler: dict[str, Callable[[str], str]] | None = None, *, eklenecek: dict[str, str] | None = None) -> Path:
    """`tests/manifestler/` kopyası; `degisiklikler[kimlik]` o manifestin metnini değiştirir, `eklenecek[kimlik]` yeni dosya ekler."""
    hedef.mkdir(parents=True, exist_ok=True)
    for yol in MANIFESTLER.glob("*.yaml"):
        metin = yol.read_text(encoding="utf-8")
        if degisiklikler and yol.stem in degisiklikler:
            metin = degisiklikler[yol.stem](metin)
        (hedef / yol.name).write_text(metin, encoding="utf-8")
    for kimlik, metin in (eklenecek or {}).items():
        (hedef / f"{kimlik}.yaml").write_text(metin, encoding="utf-8")
    return hedef


def durum_degistir(yeni: str) -> Callable[[str], str]:
    return lambda metin: re.sub(r"^durum: aktif$", f"durum: {yeni}", metin, flags=re.MULTILINE)


def degistir(eski: str, yeni: str) -> Callable[[str], str]:
    """Satır BAŞINDA başlayan ilk `eski` metnini `yeni` ile değiştirir (başlıktaki açıklama satırlarına dokunmaz)."""
    kalip = re.compile("^" + re.escape(eski), re.MULTILINE)

    def f(metin: str) -> str:
        assert kalip.search(metin), f"{eski!r} manifestte satır başında yok"
        return kalip.sub(lambda _: yeni, metin, count=1)

    return f


def isci_cevap_dogrulayici() -> Draft202012Validator:
    """`isci.schema.json` kökü: `{"sonuc": ...}` ya da `{"hata": ...}` (tam biri)."""
    return Draft202012Validator(
        {"$ref": isci_sema()["$id"]}, registry=kayit_defteri(), format_checker=Draft202012Validator.FORMAT_CHECKER
    )
