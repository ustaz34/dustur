"""PDF → metin (Task 4). `pypdf` eşzamanlı ve CPU'ya bağlıdır: olay döngüsünü tutmasın diye SINIRLI, adlı bir yürütücüde çalışır.

Varsayılan yürütücü (`asyncio.to_thread`) kullanılmaz (P3 düzeltme turu 1, I2): çağıranı zaman aşımına uğrayan iş orada sürer ve havuzu doyurur.
`PDF_YURUTUCU` aynı anda en çok `PDF_AYRISTIRMA_IS_PARCACIGI` iş çalıştırır; kuyrukta beklerken çağıranı iptal edilen iş hiç başlamaz.
Başlamış bir `pypdf` işi iptal edilemez (kütüphane iptal işaretçisi yoklamaz): en çok iki iş zaman aşımından sonra da sürebilir, ondan fazlası değil.
"""

import io

from pypdf import PdfReader

from hukuk_tr.kodlama import gorunmezsiz
from hukuk_tr.yurutucu import SinirliYurutucu
from hukuk_tr.zarf import AdaptorHatasi

PDF_AYRISTIRMA_IS_PARCACIGI = 2
PDF_YURUTUCU = SinirliYurutucu("pdf-ayristirma", PDF_AYRISTIRMA_IS_PARCACIGI)


def _metne_cevir(b: bytes) -> str:
    okuyucu = PdfReader(io.BytesIO(b))
    if okuyucu.is_encrypted and not okuyucu.decrypt(""):  # boş parolayla açılmayan PDF okunamaz
        raise AdaptorHatasi("pdf_donusturulemedi", "sifreli")
    sayfalar = [gorunmezsiz(sayfa.extract_text() or "") for sayfa in okuyucu.pages]
    metin = "\n".join(s.strip() for s in sayfalar if s.strip())
    if not metin:
        raise AdaptorHatasi("pdf_donusturulemedi", "metin_katmani_yok")  # taranmış (görüntü) PDF: OCR yapılmaz
    return metin


async def pdf_metne(b: bytes) -> str:
    """PDF baytlarından metin katmanını çıkarır.

    Raises:
        AdaptorHatasi: `pdf_donusturulemedi`; metin katmanı yoksa (taranmış PDF), PDF bozuksa ya da şifreliyse.
        `ayrinti` yalnız sınıf adıdır (PDF içeriği ya da dosya yolu taşımaz).
    """
    try:
        return await PDF_YURUTUCU.calistir(_metne_cevir, b)
    except AdaptorHatasi:
        raise
    except Exception as hata:  # pypdf bozuk girdide çok çeşitli istisnalar atar (RecursionError dahil)
        raise AdaptorHatasi("pdf_donusturulemedi", type(hata).__name__) from hata
