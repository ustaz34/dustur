"""Resmî Gazete bağlantı çözümü altını (Cloudflare çıkışı, Task 10): `resmi_gazete._dosya_adi` (Python `urljoin`/`urlsplit`) çıktıları.

TS adaptörü (`gateway/src/kaynak/adaptorler/resmi-gazete.ts`) WHATWG `URL` yerine Python'un `urllib.parse` davranışını taşır (ters bölü, `%2e%2e`,
`;params`, `HTTP:` şeması vb. WHATWG'de farklıdır). Bu betik çok sayıda `href` kombinasyonunu gerçek Python işleviyle çözer ve her `ORNEKLEME`'nci vakayı
(+ az raslanan biçimler için tüm eşleşen vakaların bir kısmını) `gateway/test/kaynak/altin/rg-url.json`'a yazar; TS testi aynı vakaları `dosyaAdi` ile çözüp
karşılaştırır. (Geliştirme sırasında 66 549 vakanın TAMAMI karşılaştırıldı: 0 fark; depoya yalnız örneklem girer.)

Çalıştırma:
    adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_rg_url.py

`adapters-tr/hukuk_tr` ve `tests/` değiştirilmez; ağ yoktur. Çıktı belirlidir.
"""

import itertools
import json
import sys
from datetime import date
from pathlib import Path

ADAPTORLER = Path(__file__).resolve().parent.parent
DEPO = ADAPTORLER.parent
sys.path.insert(0, str(ADAPTORLER))

from hukuk_tr.adaptorler import resmi_gazete as rg  # noqa: E402

CIKTI = DEPO / "gateway" / "test" / "kaynak" / "altin" / "rg-url.json"
ORNEKLEME = 97  # asal: dönüşümlü eksenlerle çakışıp bir boyutu atlamasın

SEMALAR = ["", "http:", "https:", "HTTPS:", "ftp:", "javascript:", "//", "http://", "https://", "https:\\\\", "https:///", "HTTP://", "mailto:", "x1:", "1x:", ":"]
KONAKLAR = [
    "", "www.resmigazete.gov.tr", "WWW.RESMIGAZETE.GOV.TR", "www.resmigazete.gov.tr:443", "user@www.resmigazete.gov.tr", "kotu.example", "[::1]", "[bozuk", "bozuk]",
    "www.resmigazete.gov.tr.", "ＷＷＷ.resmigazete.gov.tr", "resmigazete.gov.tr", "resmigazete.gov.tr:80", "www.resmigazete.gov.tr:8443",
]
YOLLAR = [
    "", "/", "/eskiler/2026/12/20261218-5.htm", "20261218-5.htm", "./20261218-5.htm", "../12/20261218-5.htm", "../../2026/12/20261218-5.htm",
    "/eskiler/2026/12/../12/20261218-5.htm", "%2e%2e/12/20261218-5.htm", "20261218-5.htm;p", ";p", "..;p", "a/../20261218-5.htm", "/./eskiler/2026/12/20261218-5.htm",
    "//x", "20261218M1-1.htm", "x/y/z", "20261218.pdf", "20261218M1.htm", "/eskiler/2026/12/", "..", ".", "./", "../", "\\20261218-5.htm", "/eskiler\\2026/12/20261218-5.htm",
    "20261218-5.htm/", "a//b/../20261218-5.htm", "/eskiler//2026/12/20261218-5.htm", "/Eskiler/2026/12/20261218-5.htm",
]
SONEKLER = ["", "?q", "#f", "?q#f", "#f?q", "?", "#", ";z", "?a=b/c", "#/x/../y"]


def main() -> None:
    gun = date(2026, 12, 18)
    adres = rg.fihrist_url(gun)
    hrefler = [s + k + y + e for s, k, y, e in itertools.product(SEMALAR, KONAKLAR, YOLLAR, SONEKLER)]
    hrefler += [y + e for y in YOLLAR for e in SONEKLER]
    hrefler = sorted({h for h in hrefler if h and not rg._KONTROL_KARAKTERI.search(h)})
    sonuc = [(h, rg._dosya_adi(h, adres, gun)) for h in hrefler]
    eslesen = [v for v in sonuc if v[1] is not None]
    eslesmeyen = [v for v in sonuc if v[1] is None]
    secilen = eslesen[::31] + eslesmeyen[::ORNEKLEME]  # eşleşenler seyrek: onlar az yük taşıyan, ama en çok kural taşıyan vakalar
    govde = {
        "uretici": "adapters-tr/tools/altin_rg_url.py",
        "fihrist_adresi": adres,
        "gun": gun.isoformat(),
        "toplam_vaka": len(sonuc),
        "toplam_eslesen": len(eslesen),
        "vakalar": [[h, v] for h, v in secilen],
    }
    CIKTI.write_text(json.dumps(govde, ensure_ascii=False, indent=0) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(secilen)} vaka yazıldı ({len(sonuc)} üretildi, {len(eslesen)} eşleşen)")


if __name__ == "__main__":
    main()
