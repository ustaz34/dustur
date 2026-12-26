"""Tek saat kaynağı: `Europe/Istanbul` takvimi (Bedesten, Yargıtay, Resmî Gazete, günlük satırları).

Daha önce `bugun`/`simdi_utc` üç yerde (`_ortak`, `bedesten`, `yargitay`) ve günlük zaman damgası iki yerde (`http`, `servis`)
ayrı ayrı yazılıydı; kural tek yerde olsun diye burada toplanır. Testler "şimdi"yi YALNIZ buradan, `saat.simdi_utc`'yi
değiştirerek belirler: `bugun` her çağrıda `simdi_utc`'yi modül düzeyinde arar, bu yüzden tek yama noktası bütün adaptörlerin
"bugün"ünü sabitler. Hiçbir işlev günlük yazmaz.
"""

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

ISTANBUL = ZoneInfo("Europe/Istanbul")
"""Türkiye takvimi (`zoneinfo`; sabit +03 değil: 2016 öncesi yaz/kış saati de doğru hesaplanır)."""


def simdi_utc() -> datetime:
    """Şimdiki an (saat dilimli, UTC). Testler bunu değiştirerek "bugün"ü ve günlük zamanını belirler."""
    return datetime.now(UTC)


def bugun() -> date:
    """Bugünün tarihi, `Europe/Istanbul` takvimine göre (UTC gününe göre değil)."""
    return simdi_utc().astimezone(ISTANBUL).date()


def simdi_iso() -> str:
    """Günlük satırlarının zamanı: İstanbul saatiyle ISO 8601, milisaniye hassasiyetli (`2026-12-19T15:00:00.000+03:00`)."""
    return simdi_utc().astimezone(ISTANBUL).isoformat(timespec="milliseconds")
