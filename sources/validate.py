"""CI girişi: kaynak manifestlerini, kapalı listeyi ve politika kurallarını doğrular.

Mantığın tamamı `hukuk_tr.manifest` içindedir; bu dosya yalnız onu çağırır ve çıkış kodunu belirler.

    uv run --project adapters-tr python sources/validate.py [kaynak_dizini]

Çıkış kodu 0: temiz. 1: en az bir hata (iletiler stderr'e, her satıra bir hata).
`kaynak_dizini` verilmezse depodaki `sources/` kullanılır.
"""

import sys
from pathlib import Path

from hukuk_tr.manifest import dogrula_hepsi


def main(argumanlar: list[str]) -> int:
    for akis in (sys.stdout, sys.stderr):
        akis.reconfigure(encoding="utf-8")
    kok = Path(__file__).resolve().parents[1]
    kaynaklar = Path(argumanlar[0]) if argumanlar else kok / "sources"
    hatalar = dogrula_hepsi(kok, kaynaklar)
    for hata in hatalar:
        print(hata, file=sys.stderr)
    if hatalar:
        print(f"başarısız: {len(hatalar)} hata ({kaynaklar})", file=sys.stderr)
        return 1
    print(f"tamam: kaynak manifestleri ve politika kuralları geçerli ({kaynaklar})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
