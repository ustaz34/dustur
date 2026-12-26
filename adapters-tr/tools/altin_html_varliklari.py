"""HTML5 adlandırılmış karakter başvurusu tablosu üreticisi (Cloudflare çıkışı, Task 2).

`html.entities.html5` (CPython 3.12.12; `html.unescape` ve `kodlama._oznitelik_kacisi` bunu kullanır) tablosunu
`gateway/src/uretilen/html-varliklari.json` olarak yazar (kapı onu ilk kullanımda ayrıştırır: `gateway/src/gomulu-json.ts`). Workers çalışma zamanında `html.entities` yoktur; TS ayrıştırıcısı (`html.ts`) aynı tabloyu
kullanır, böylece `&copy`, `&notit;` gibi noktalı virgülsüz eski adlar ve en uzun ön ek kuralı Python ile birebir aynı çözülür.

Çalıştırma:
    adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_html_varliklari.py

Çıktı belirleyicidir (anahtarlar sıralı). Dosya elle düzenlenmez.
"""

import json
import sys
from html.entities import html5
from pathlib import Path

DEPO = Path(__file__).resolve().parent.parent.parent
CIKTI = DEPO / "gateway" / "src" / "uretilen" / "html-varliklari.json"


def main() -> int:
    ogeler = sorted(html5.items())
    satirlar = ",\n".join(f"{json.dumps(ad)}:{json.dumps(deger)}" for ad, deger in ogeler)
    kaynak = f"CPython {sys.version.split()[0]} html.entities.html5 ({len(ogeler)} girdi; noktalı virgüllü ve eski noktalı virgülsüz adlar)"
    uretim = "ÜRETİLMİŞ DOSYA: elle düzenlemeyin. Üreten: adapters-tr/tools/altin_html_varliklari.py"
    govde = f'{{"uretim":{json.dumps(uretim, ensure_ascii=False)},\n"kaynak":{json.dumps(kaynak, ensure_ascii=False)},\n"varliklar":{{\n{satirlar}\n}}}}\n'
    CIKTI.parent.mkdir(parents=True, exist_ok=True)
    CIKTI.write_text(govde, encoding="utf-8", newline="\n")
    print(f"{len(ogeler)} girdi, {len(govde.encode('utf-8')) / 1024:.0f} KiB → {CIKTI}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
