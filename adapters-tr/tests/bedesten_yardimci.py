"""Bedesten testlerinin ortak yardımcıları (`test_bedesten.py`, `test_bedesten_mevzuat.py`; `test_yargitay.py` da kullanır).

Hiçbir test gerçek bir siteye gitmez: istemci manifestten kurulur, HTTP katmanı `httpx.MockTransport` ile taklit edilir,
kova ve saat sahtedir. Fixture'lar `tests/fixtures/bedesten/sentetik_*.json`: uydurma, taraf içermeyen içeriktir.
`Hat` ve `govde_dogrulayici` varsayılan olarak Bedesten içindir; Yargıtay testleri `manifest=` ve `kaynak=` verir.
"""

import json
from pathlib import Path

import httpx

from hukuk_tr.http import KaynakIstemcisi
from hukuk_tr.manifest import manifest_yukle
from hukuk_tr.sema import govde_dogrulayici, isci_sema  # noqa: F401  (testler buradan içe aktarır)

TESTLER = Path(__file__).parent
FIXTURELER = TESTLER / "fixtures" / "bedesten"
MANIFESTLER = TESTLER / "manifestler"
KOK = TESTLER.parent.parent
SEMALAR = KOK / "contract" / "schemas"
GERCEK_MANIFEST = KOK / "sources" / "bedesten.yaml"
UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)"


def fixture(ad: str) -> dict:
    return json.loads((FIXTURELER / ad).read_text(encoding="utf-8"))


class Hat:
    """MockTransport'a bağlı istemci; gelen istekleri kaydeder ve sıradaki hazır yanıtı döner."""

    def __init__(self, kovalar, saat, *yanitlar: httpx.Response, manifest: Path = MANIFESTLER / "bedesten.yaml") -> None:
        self.istekler: list[httpx.Request] = []
        self._yanitlar = list(yanitlar)
        self.istemci = KaynakIstemcisi(
            manifest_yukle(manifest),
            UA,
            kovalar,
            saat=saat,
            transport=httpx.MockTransport(self._isle),
        )

    def _isle(self, istek: httpx.Request) -> httpx.Response:
        self.istekler.append(istek)
        assert self._yanitlar, "beklenenden fazla istek atıldı"
        return self._yanitlar.pop(0) if len(self._yanitlar) > 1 else self._yanitlar[0]

    @property
    def govde(self) -> dict:
        """Son isteğin JSON gövdesi."""
        return json.loads(self.istekler[-1].content)


def json_yanit(nesne: dict, kod: int = 200) -> httpx.Response:
    return httpx.Response(kod, json=nesne)


# --- işçi gövde şemaları (contract/schemas/isci.schema.json: islemler.<kaynak>.*) -----------------
# Doğrulayıcı kurulumu üretim kodundadır (`hukuk_tr.sema`): servis ve testler aynı kayıt defterini ve biçim denetimini kullanır.
