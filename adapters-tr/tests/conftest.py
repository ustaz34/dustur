"""Ortak test yardımcıları (Task 4).

- `SahteSaat`: sahte saat ve sahte uyku. Uyku saati ilerletir; testler gerçekten beklemez.
- `gercek_ag_yok`: ad çözümleme ve `socket.create_connection` yasaktır; taklit atlanırsa test patlar.
  Bu fixture kendiliğinden devreye girmez; ağ taklidi kullanan modüller `pytestmark = usefixtures(...)` ile ister.
  (`socket.socket.connect` yasaklanmaz: Windows'ta olay döngüsünün kendi soket çifti buna dayanır.)
"""

import asyncio
import socket

import pytest


class SahteSaat:
    """`saat()` şimdiki sahte zamanı verir; `await uyku(sn)` zamanı `sn` kadar ilerletir."""

    def __init__(self, t: float = 1000.0) -> None:
        self.t = t
        self.uykular: list[float] = []

    def __call__(self) -> float:
        return self.t

    async def uyku(self, sn: float) -> None:
        self.uykular.append(sn)
        self.t += sn
        await asyncio.sleep(0)


@pytest.fixture
def saat() -> SahteSaat:
    return SahteSaat()


@pytest.fixture
def gercek_ag_yok(monkeypatch):
    def yasak(*_a, **_k):
        raise AssertionError("testte gerçek ağ erişimi denendi")

    monkeypatch.setattr(socket, "getaddrinfo", yasak)
    monkeypatch.setattr(socket, "create_connection", yasak)
