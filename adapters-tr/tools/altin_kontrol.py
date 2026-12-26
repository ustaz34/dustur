"""Altın dosya güncellik denetimi (son inceleme 4/5 M-4): `--kontrol` karşılığı.

`tools/altin_*.py` üreticileri TS tarafının altın dosyalarını Python işlevlerinden üretir:

- `altin_html`            → gateway/test/kaynak/altin/html.json, html-sabitler.json
- `altin_html_varliklari` → gateway/src/uretilen/html-varliklari.json
- `altin_pdf`             → gateway/test/kaynak/altin/pdf.json, pdf-ornek.ts, pdf/*.pdf
- `altin_rg_pdf`          → gateway/test/kaynak/altin/rg-pdf.json, rg-pdf-ornek.ts, pdf/rg_turkce_metin.pdf
- `altin_rg_url`          → gateway/test/kaynak/altin/rg-url.json

Bu betik her üreticiyi GEÇİCİ bir dizine yeniden çalıştırır (üreticilerin çıktı sabitleri geçici dizine çevrilir; depodaki hiçbir dosya yazılmaz) ve çıktıyı
depodakiyle bayt bayt karşılaştırır (satır sonları LF'ye normalize edilir; `.pdf` ikilidir ve olduğu gibi karşılaştırılır). Fark varsa üreticiyi çalıştırıp
çıktıyı commit edin. Ağ yoktur.

Kullanım (depo kökünden ya da herhangi bir yerden):

    adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_kontrol.py              # hepsi (altin_html ≈ 1 dk: kendi içinde pytest çalıştırır)
    adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_kontrol.py altin_rg_url # yalnız biri

Çıkış kodu: 0 = hepsi güncel; 1 = en az bir altın eski ya da eksik. CI'da `tests/test_altin_guncel.py` bunu çağırır.
"""

import contextlib
import importlib.util
import io
import shutil
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path
from types import ModuleType

ADAPTORLER = Path(__file__).resolve().parent.parent
DEPO = ADAPTORLER.parent
ARACLAR = Path(__file__).resolve().parent
ALTIN = Path("gateway") / "test" / "kaynak" / "altin"

# geçici dizindeki dosya → depodaki karşılığı (depoya göre yol)
Eslesme = dict[Path, Path]


def _altin_html(m: ModuleType, gecici: Path, depo: Path) -> Eslesme:
    m.CIKTI = gecici / ALTIN / "html.json"
    m.SABITLER_CIKTI = gecici / ALTIN / "html-sabitler.json"
    return {m.CIKTI: ALTIN / "html.json", m.SABITLER_CIKTI: ALTIN / "html-sabitler.json"}


def _altin_html_varliklari(m: ModuleType, gecici: Path, depo: Path) -> Eslesme:
    goreli = Path("gateway") / "src" / "uretilen" / "html-varliklari.json"
    m.CIKTI = gecici / goreli
    return {m.CIKTI: goreli}


def _pdf_dizinini_hazirla(gecici: Path, depo: Path) -> None:
    """Şifreli PDF'leri pypdf rastgele /ID ile üretir: üretici dosya zaten varsa yeniden üretmez. Depodaki PDF'ler geçici dizine kopyalanır."""
    hedef = gecici / ALTIN / "pdf"
    hedef.mkdir(parents=True, exist_ok=True)
    kaynak = depo / ALTIN / "pdf"
    if kaynak.is_dir():
        for dosya in kaynak.glob("*.pdf"):
            shutil.copy(dosya, hedef / dosya.name)


def _altin_pdf(m: ModuleType, gecici: Path, depo: Path) -> Eslesme:
    _pdf_dizinini_hazirla(gecici, depo)
    m.CIKTI = gecici / ALTIN
    m.PDF_DIZINI = m.CIKTI / "pdf"
    m.JSON_YOLU = m.CIKTI / "pdf.json"
    m.ORNEK_TS_YOLU = m.CIKTI / "pdf-ornek.ts"
    eslesme: Eslesme = {m.JSON_YOLU: ALTIN / "pdf.json", m.ORNEK_TS_YOLU: ALTIN / "pdf-ornek.ts"}
    kaynak = depo / ALTIN / "pdf"
    for dosya in sorted(kaynak.glob("*.pdf")) if kaynak.is_dir() else []:
        eslesme[m.PDF_DIZINI / dosya.name] = ALTIN / "pdf" / dosya.name
    return eslesme


def _altin_rg_pdf(m: ModuleType, gecici: Path, depo: Path) -> Eslesme:
    _pdf_dizinini_hazirla(gecici, depo)
    m.CIKTI = gecici / ALTIN
    m.PDF_YOLU = m.CIKTI / "pdf" / "rg_turkce_metin.pdf"
    m.JSON_YOLU = m.CIKTI / "rg-pdf.json"
    m.ORNEK_TS_YOLU = m.CIKTI / "rg-pdf-ornek.ts"
    return {m.PDF_YOLU: ALTIN / "pdf" / "rg_turkce_metin.pdf", m.JSON_YOLU: ALTIN / "rg-pdf.json", m.ORNEK_TS_YOLU: ALTIN / "rg-pdf-ornek.ts"}


def _altin_rg_url(m: ModuleType, gecici: Path, depo: Path) -> Eslesme:
    m.CIKTI = gecici / ALTIN / "rg-url.json"
    return {m.CIKTI: ALTIN / "rg-url.json"}


URETICILER: dict[str, Callable[[ModuleType, Path, Path], Eslesme]] = {
    "altin_html": _altin_html,
    "altin_html_varliklari": _altin_html_varliklari,
    "altin_pdf": _altin_pdf,
    "altin_rg_pdf": _altin_rg_pdf,
    "altin_rg_url": _altin_rg_url,
}


def _uretici_yukle(ad: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(f"_altin_kontrol_{ad}", ARACLAR / f"{ad}.py")
    assert spec is not None and spec.loader is not None
    modul = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = modul
    spec.loader.exec_module(modul)
    return modul


def _bayt(yol: Path) -> bytes:
    veri = yol.read_bytes()
    return veri if yol.suffix == ".pdf" else veri.replace(b"\r\n", b"\n")


def kontrol(ad: str, depo: Path = DEPO) -> list[str]:
    """Üreticiyi geçici dizinde çalıştırır; depodakinden farklı ya da depoda eksik dosyaların `depo`ya göre yollarını (posix) döner. [] = güncel."""
    hazirla = URETICILER[ad]  # bilinmeyen üretici: KeyError
    with tempfile.TemporaryDirectory() as gecici_ad:
        gecici = Path(gecici_ad)
        modul = _uretici_yukle(ad)
        if hasattr(modul, "DEPO"):
            modul.DEPO = gecici  # üreticiler çıktı yolunu `DEPO`'ya göre yazdırır (relative_to)
        eslesme = hazirla(modul, gecici, depo)
        for uretilen in eslesme:
            uretilen.parent.mkdir(parents=True, exist_ok=True)  # bazı üreticiler çıktı dizinini kendileri açmaz
        with contextlib.redirect_stdout(io.StringIO()):  # üreticilerin ilerleme çıktısı (konsol kodlamasından bağımsız)
            modul.main()
        farkli: list[str] = []
        for uretilen, goreli in eslesme.items():
            depodaki = depo / goreli
            if not uretilen.is_file() or not depodaki.is_file() or _bayt(uretilen) != _bayt(depodaki):
                farkli.append(goreli.as_posix())
        return sorted(farkli)


def main(argv: list[str] | None = None) -> int:
    for akis in (sys.stdout, sys.stderr):
        if hasattr(akis, "reconfigure"):
            akis.reconfigure(errors="replace")
    adlar = list(sys.argv[1:] if argv is None else argv) or list(URETICILER)
    bilinmeyen = [a for a in adlar if a not in URETICILER]
    if bilinmeyen:
        print(f"bilinmeyen üretici: {', '.join(bilinmeyen)}; geçerli: {', '.join(URETICILER)}", file=sys.stderr)
        return 2
    eski = 0
    for ad in adlar:
        farklar = kontrol(ad)
        if farklar:
            eski += 1
            print(f"{ad}: ESKİ ya da eksik: {', '.join(farklar)} → python adapters-tr/tools/{ad}.py çalıştırıp çıktıyı commit edin")
        else:
            print(f"{ad}: güncel")
    return 1 if eski else 0


if __name__ == "__main__":
    sys.exit(main())
