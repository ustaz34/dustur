"""PDF → metin testleri (Task 4): `hukuk_tr/pdf.py`. PDF'ler bellekte kurulur; dosya ya da ağ yoktur."""

import threading

import pytest
from pdf_yardimci import _yaz, metinli_pdf, metinsiz_pdf
from pypdf import PdfWriter

import hukuk_tr.pdf as pdf_modulu
from hukuk_tr.pdf import pdf_metne
from hukuk_tr.zarf import AdaptorHatasi


async def test_pdf_metin_katmanli_cozulur():
    metin = await pdf_metne(metinli_pdf("Madde 1 Kanun metni"))
    assert "Madde 1 Kanun metni" in metin


async def test_pdf_sayfalar_satirla_birlestirilir():
    metin = await pdf_metne(metinli_pdf("Birinci sayfa", "Ikinci sayfa"))
    assert metin.index("Birinci sayfa") < metin.index("Ikinci sayfa")
    assert "\n" in metin


async def test_pdf_metinsiz_pdf_donusturulemedi():
    with pytest.raises(AdaptorHatasi) as e:
        await pdf_metne(metinsiz_pdf())
    assert e.value.sebep == "pdf_donusturulemedi"


async def test_pdf_yalniz_bosluk_metni_metinsiz_sayilir():
    with pytest.raises(AdaptorHatasi) as e:
        await pdf_metne(metinli_pdf("   "))
    assert e.value.sebep == "pdf_donusturulemedi"


@pytest.mark.parametrize(
    ("karsilik", "beklenen"),
    [
        ("00E7", "Kararç metni"),  # eşleme gerçekten okunuyor
        ("0041DB40DC490042", "KararAB metni"),
        ("DB40DC49202E0041", "KararA metni"),
    ],
)
async def test_pdf_harfle_eslenen_gorunmez_karakter_atilir(karsilik, beklenen):
    """Vakalar `gateway/test/kaynak/belge-metni.test.ts`tekilerle aynıdır."""
    assert await pdf_metne(metinli_pdf("Karar\x80 metni", esleme=karsilik)) == beklenen


async def test_pdf_yalniz_gorunmez_karakter_metinsiz_sayilir():
    with pytest.raises(AdaptorHatasi) as e:
        await pdf_metne(metinli_pdf("\x80", esleme="DB40DC490020"))
    assert (e.value.sebep, e.value.ayrinti) == ("pdf_donusturulemedi", "metin_katmani_yok")


@pytest.mark.parametrize("bayt", [b"", b"PDF degil", b"%PDF-1.4\n%bozuk\n", b"<html>hata sayfasi</html>"])
async def test_pdf_bozuk_girdi_donusturulemedi(bayt):
    with pytest.raises(AdaptorHatasi) as e:
        await pdf_metne(bayt)
    assert e.value.sebep == "pdf_donusturulemedi"


async def test_pdf_sifreli_pdf_donusturulemedi():
    yazici = PdfWriter()
    yazici.add_blank_page(width=100, height=100)
    yazici.encrypt("kullanici-parolasi")
    with pytest.raises(AdaptorHatasi) as e:
        await pdf_metne(_yaz(yazici))
    assert e.value.sebep == "pdf_donusturulemedi"


async def test_pdf_cozme_olay_dongusunu_tutmaz_sinirli_adli_yurutucuda_calisir(monkeypatch):
    """CPU işi varsayılan yürütücüde (`asyncio.to_thread`) değil, sınırlı ve adlı `PDF_YURUTUCU`'da çalışır (I2: zaman aşımından sonra da sınırlı)."""
    kim: list[str] = []
    gercek = pdf_modulu._metne_cevir

    def gozcu(b):
        kim.append(threading.current_thread().name)
        return gercek(b)

    monkeypatch.setattr(pdf_modulu, "_metne_cevir", gozcu)
    assert "tamam" in await pdf_metne(metinli_pdf("tamam"))
    assert len(kim) == 1 and kim[0].startswith("pdf-ayristirma") and kim[0] != threading.current_thread().name
    assert pdf_modulu.PDF_YURUTUCU.is_parcacigi == 2
