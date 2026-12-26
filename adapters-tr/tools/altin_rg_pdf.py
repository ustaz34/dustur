"""Türkçe metinli PDF altını (Cloudflare çıkışı, Task 10: Resmî Gazete adaptörü).

Task 3'ün PDF altınları yalnız ASCII'dir. Bu betik Türkçe harfleri (İ, ı, ş, ğ, ü, ö, ç, î) içeren küçük bir PDF kurar. YAZI TİPİ GÖMÜLMEZ (tescilli bir yazı
tipi dosyası ya da alt kümesi depoya girmez):

- yazı tipi: standart 14'ten `Helvetica` (`/Type1`, `FontFile` yok);
- `/Encoding << /BaseEncoding /WinAnsiEncoding /Differences [...] >>`: 128–140 numaralı kodlar standart Adobe glif adlarına bağlanır
  (`Idotaccent`, `Scedilla`, `scedilla`, `Gbreve`, `gbreve`, `dotlessi`, `Udieresis`, `udieresis`, `Odieresis`, `odieresis`, `Ccedilla`, `ccedilla`, `icircumflex`);
  pypdf ve PDF.js glif adlarını Adobe Glyph List üzerinden Unicode'a çevirir. Metindeki her Türkçe harf bu yoldan geçer;
- `hukuk_tr.pdf.pdf_metne` (pypdf) çıktısı Python altını olarak kaydedilir; TS tarafı (`unpdf`/PDF.js) aynı baytları işler ve boşluk-sadeleştirilmiş metni
  karşılaştırır (`gateway/test/kaynak/adaptorler/resmi-gazete.test.ts`, Workers'ta `resmi-gazete.workers.test.ts`).

Çalıştırma:
    adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_rg_pdf.py

Çıktılar:
- `gateway/test/kaynak/altin/pdf/rg_turkce_metin.pdf`
- `gateway/test/kaynak/altin/rg-pdf.json` (beklenen metin + Python `pdf_metne` çıktısı)
- `gateway/test/kaynak/altin/rg-pdf-ornek.ts` (Workers test havuzunda dosya sistemi olmadığı için aynı PDF base64 olarak; elle düzenlenmez)

Notlar:
- `adapters-tr/hukuk_tr` ve `tests/` dosyaları değiştirilmez; bu betik yalnız onları okur. Ağ ve yazı tipi dosyası yoktur.
- Çıktı belirlidir (rastgele /ID ya da zaman damgası yok): yeniden çalıştırma git farkı üretmez.
"""

import asyncio
import base64
import json
import sys
from pathlib import Path

ADAPTORLER = Path(__file__).resolve().parent.parent
DEPO = ADAPTORLER.parent
sys.path.insert(0, str(ADAPTORLER))
sys.path.insert(0, str(ADAPTORLER / "tests"))

from pdf_yardimci import _yaz  # noqa: E402
from pypdf import PdfWriter  # noqa: E402
from pypdf.generic import ArrayObject, DecodedStreamObject, DictionaryObject, NameObject, NumberObject  # noqa: E402

from hukuk_tr.pdf import pdf_metne  # noqa: E402

METIN = "Resmî Gazete İş Güvenliği Yönetmeliği ğüşıöç"
CIKTI = DEPO / "gateway" / "test" / "kaynak" / "altin"
PDF_YOLU = CIKTI / "pdf" / "rg_turkce_metin.pdf"
JSON_YOLU = CIKTI / "rg-pdf.json"
ORNEK_TS_YOLU = CIKTI / "rg-pdf-ornek.ts"

# (kod, Adobe glif adı, Unicode karakter): WinAnsi'de olmayan ya da olsa da glif adı yolundan geçsin diye yeniden bağlanan kodlar.
FARKLAR: list[tuple[int, str, str]] = [
    (128, "Idotaccent", "İ"),
    (129, "Scedilla", "Ş"),
    (130, "scedilla", "ş"),
    (131, "Gbreve", "Ğ"),
    (132, "gbreve", "ğ"),
    (133, "dotlessi", "ı"),
    (134, "Udieresis", "Ü"),
    (135, "udieresis", "ü"),
    (136, "Odieresis", "Ö"),
    (137, "odieresis", "ö"),
    (138, "Ccedilla", "Ç"),
    (139, "ccedilla", "ç"),
    (140, "icircumflex", "î"),
]
KOD = {karakter: kod for kod, _ad, karakter in FARKLAR}


def _kodla(metin: str) -> bytes:
    cikti = bytearray()
    for karakter in metin:
        if karakter in KOD:
            cikti.append(KOD[karakter])
        elif ord(karakter) < 128:
            cikti.append(ord(karakter))
        else:
            raise SystemExit(f"kodlanamayan karakter: {karakter!r}")
    return bytes(cikti)


def _pdf_kur() -> bytes:
    yazici = PdfWriter()
    sayfa = yazici.add_blank_page(width=420, height=100)
    farklar = ArrayObject([NumberObject(FARKLAR[0][0])])
    for _kod, ad, _karakter in FARKLAR:  # kodlar ardışıktır: tek `Differences` başlangıç kodu yeter
        farklar.append(NameObject(f"/{ad}"))
    yazi_tipi = yazici._add_object(
        DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
                NameObject("/Encoding"): DictionaryObject(
                    {
                        NameObject("/Type"): NameObject("/Encoding"),
                        NameObject("/BaseEncoding"): NameObject("/WinAnsiEncoding"),
                        NameObject("/Differences"): farklar,
                    }
                ),
            }
        )
    )
    sayfa[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): yazi_tipi})})
    icerik = DecodedStreamObject()
    icerik.set_data(b"BT /F1 14 Tf 15 45 Td <" + _kodla(METIN).hex().upper().encode("ascii") + b"> Tj ET")
    sayfa[NameObject("/Contents")] = yazici._add_object(icerik)
    return _yaz(yazici)


def _bosluk_sadelestir(metin: str) -> str:
    return " ".join(metin.split())


def _ornek_ts(pdf: bytes) -> str:
    return "\n".join(
        [
            "// ÜRETİLDİ: adapters-tr/tools/altin_rg_pdf.py (elle düzenlenmez).",
            "// Workers test havuzunda (workerd) ana makinenin dosya sistemi yoktur; `adaptorler/resmi-gazete.workers.test.ts` Türkçe PDF'i buradan alır.",
            "// Yazı tipi gömülü değildir: Helvetica + `/Encoding /Differences` (Adobe glif adları).",
            "",
            f"export const RG_TURKCE_PDF_BASE64 = {json.dumps(base64.b64encode(pdf).decode('ascii'))};",
            f"export const RG_TURKCE_METIN = {json.dumps(METIN, ensure_ascii=False)};",
            "",
        ]
    )


def main() -> None:
    pdf = _pdf_kur()
    PDF_YOLU.parent.mkdir(parents=True, exist_ok=True)
    PDF_YOLU.write_bytes(pdf)
    python_metni = asyncio.run(pdf_metne(pdf))
    if _bosluk_sadelestir(python_metni) != METIN:
        raise SystemExit(f"Python pdf_metne beklenen metni vermedi: {python_metni!r} != {METIN!r}")
    govde = {
        "uretici": "adapters-tr/tools/altin_rg_pdf.py",
        "dosya": "pdf/rg_turkce_metin.pdf",
        "yazi_tipi": "Helvetica (standart 14; yazı tipi gömülü değil), /Encoding /Differences ile Adobe glif adları",
        "beklenen": METIN,
        "python_metin": python_metni,
    }
    JSON_YOLU.write_text(json.dumps(govde, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    ORNEK_TS_YOLU.write_text(_ornek_ts(pdf), encoding="utf-8", newline="\n")
    print(f"{PDF_YOLU.relative_to(DEPO)}: {len(pdf)} bayt; Python metni: {python_metni!r}")


if __name__ == "__main__":
    main()
