"""`hukuk_tr/saat.py`: tek İstanbul saat kaynağı (eskiden `_ortak`, `bedesten`, `yargitay`, `http` ve `servis`te kopyaydı)."""

import re
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path

import pytest

from hukuk_tr import http, saat, servis
from hukuk_tr.adaptorler import _ortak, bedesten, resmi_gazete, yargitay


def test_simdi_utc_saat_dilimli_utc():
    simdi = saat.simdi_utc()
    assert simdi.tzinfo is UTC and abs(datetime.now(UTC) - simdi) < timedelta(seconds=5)


@pytest.mark.parametrize(
    ("simdi", "beklenen"),
    [
        (datetime(2026, 12, 19, 20, 59, 59, tzinfo=UTC), date(2026, 12, 19)),  # İstanbul 23:59:59
        (datetime(2026, 12, 19, 21, 0, 0, tzinfo=UTC), date(2026, 12, 20)),  # İstanbul 00:00 (UTC gününe göre değil)
        (datetime(2026, 12, 19, 0, 0, tzinfo=UTC), date(2026, 12, 19)),
        (datetime(2026, 6, 30, 21, 0, tzinfo=UTC), date(2026, 7, 1)),  # yaz: +03 (sabit offset yok; zoneinfo)
        (datetime(2011, 2, 3, 22, 0, tzinfo=UTC), date(2011, 2, 4)),  # 2011 kışı Türkiye +02'dir
        (datetime(2011, 2, 3, 21, 59, tzinfo=UTC), date(2011, 2, 3)),
        (datetime(2026, 12, 19, 23, 30, tzinfo=timezone(timedelta(hours=-5))), date(2026, 12, 20)),  # başka dilimden de İstanbul günü
    ],
)
def test_bugun_istanbul_takvimine_gore(monkeypatch, simdi, beklenen):
    monkeypatch.setattr(saat, "simdi_utc", lambda: simdi)
    assert saat.bugun() == beklenen


def test_tek_yama_noktasi_butun_adaptorlerin_bugununu_sabitler(monkeypatch):
    """`saat.simdi_utc` değişince Bedesten, Yargıtay ve Resmî Gazete'nin "bugün"ü birlikte değişir (kopya saat yok)."""
    monkeypatch.setattr(saat, "simdi_utc", lambda: datetime(2026, 12, 19, 22, 30, tzinfo=UTC))  # İstanbul'da 20 Aralık 01:30
    assert saat.bugun() == date(2026, 12, 20)
    for modul in (bedesten, yargitay, resmi_gazete):
        assert modul.bugun is saat.bugun
        assert modul.bugun() == date(2026, 12, 20)


def test_kopya_saat_yardimcisi_kalmadi():
    for modul in (_ortak, bedesten, yargitay, resmi_gazete, http, servis):
        for ad in ("simdi_utc", "_simdi_iso", "_ISTANBUL"):
            assert not hasattr(modul, ad), (modul.__name__, ad)
    assert _ortak.ISTANBUL is saat.ISTANBUL and bedesten.ISTANBUL is saat.ISTANBUL
    paket = Path(saat.__file__).parent
    kuranlar = sorted(str(y.relative_to(paket)) for y in paket.rglob("*.py") if "ZoneInfo(" in y.read_text(encoding="utf-8"))
    assert kuranlar == ["saat.py"]  # İstanbul dilimi yalnız burada kurulur


@pytest.mark.parametrize(
    ("simdi", "beklenen"),
    [
        (datetime(2026, 12, 19, 12, 0, tzinfo=UTC), "2026-12-19T15:00:00.000+03:00"),
        (datetime(2026, 12, 19, 12, 0, 0, 123456, tzinfo=UTC), "2026-12-19T15:00:00.123+03:00"),  # milisaniye: kırpılır
        (datetime(2011, 2, 3, 22, 0, tzinfo=UTC), "2011-02-04T00:00:00.000+02:00"),  # zoneinfo: kış +02 (sabit +03 değil)
    ],
)
def test_simdi_iso_istanbul_saatiyle_milisaniyeli(monkeypatch, simdi, beklenen):
    monkeypatch.setattr(saat, "simdi_utc", lambda: simdi)
    assert saat.simdi_iso() == beklenen


def test_simdi_iso_bicimi_gercek_saatle():
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+0[23]:00", saat.simdi_iso())


def test_gunluk_zamani_saat_modulunden_gelir(monkeypatch, caplog):
    """`http` ve `servis` günlük satırlarının `zaman`ı aynı kaynaktan gelir (iki yerde ayrı bir saat yok)."""
    import json
    import logging

    monkeypatch.setattr(saat, "simdi_utc", lambda: datetime(2026, 12, 19, 12, 0, tzinfo=UTC))
    caplog.set_level(logging.INFO, logger="hukuk_tr")
    servis.olay_yaz("deneme")
    satir = json.loads(next(k.getMessage() for k in caplog.records if k.name == "hukuk_tr"))
    assert satir["zaman"] == "2026-12-19T15:00:00.000+03:00"
