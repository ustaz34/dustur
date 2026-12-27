"""Testlerde bellekte PDF kuran yardımcılar (`test_pdf.py`, `test_resmi_gazete.py`): dosya ya da ağ yoktur."""

import io

from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


def _yaz(yazici: PdfWriter) -> bytes:
    tampon = io.BytesIO()
    yazici.write(tampon)
    return tampon.getvalue()


def metinli_pdf(*sayfalar: str, esleme: str | None = None) -> bytes:
    """Her sayfada (ASCII, standart Helvetica) bir satır metin olan küçük PDF. `esleme`: 0x80 kodunun `ToUnicode` karşılığı (UTF-16BE, onaltılık)."""
    yazici = PdfWriter()
    ek = {}
    if esleme is not None:
        cmap = DecodedStreamObject()
        cmap.set_data(f"begincmap\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n1 beginbfchar\n<80> <{esleme}>\nendbfchar\nendcmap".encode("ascii"))
        ek = {NameObject("/ToUnicode"): yazici._add_object(cmap)}
    for metin in sayfalar:
        sayfa = yazici.add_blank_page(width=300, height=200)
        yazi_tipi = yazici._add_object(
            DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                    **ek,
                }
            )
        )
        sayfa[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): yazi_tipi})}
        )
        akis = DecodedStreamObject()
        akis.set_data(f"BT /F1 12 Tf 20 100 Td ({metin}) Tj ET".encode("latin-1"))
        sayfa[NameObject("/Contents")] = yazici._add_object(akis)
    return _yaz(yazici)


def metinsiz_pdf() -> bytes:
    yazici = PdfWriter()
    yazici.add_blank_page(width=100, height=100)
    return _yaz(yazici)
