"""PDF → metin altın (golden) çıktı üreticisi (Cloudflare çıkışı, Task 3).

`tests/test_pdf.py` içindeki her vakanın PDF'ini `tests/pdf_yardimci.py` ile kurar, `hukuk_tr.pdf.pdf_metne`'den geçirir ve
`gateway/test/kaynak/altin/pdf/<ad>.pdf` + `gateway/test/kaynak/altin/pdf.json` dosyalarını yazar. TS tarafı (`gateway/src/kaynak/pdf.ts`)
aynı baytları `unpdf` ile işler ve sonucu bu altınla karşılaştırır.

Çalıştırma (adapters-tr dizininden ya da herhangi bir yerden):
    adapters-tr/.venv/Scripts/python.exe -X utf8 adapters-tr/tools/altin_pdf.py

Notlar:
- `adapters-tr/hukuk_tr` ve `tests/` dosyaları değiştirilmez; bu betik yalnız onları okur.
- Hata vakalarında `ayrinti`, TS beklentisidir: bozuk girdide Python sınıf adı (`PdfReadError`, `EmptyFileError`, ...) yerine sabit
  `"bozuk"` yazılır (bilinçli sapma: JS istisna adları anlamlı değildir). Python'un gerçek değeri `python_ayrinti` alanında kalır.
- Şifreli PDF'leri pypdf rastgele /ID ve anahtarla üretir. Çalıştırmalar arasında git farkı çıkmasın diye bu vakaların PDF'i dosya
  zaten varsa yeniden üretilmez, mevcut baytlar okunup Python'dan geçirilir (yeniden üretmek için dosyayı silin).
- `gateway/test/kaynak/altin/pdf-ornek.ts` de buradan üretilir: Workers test havuzunda (workerd) ana makinenin dosya sistemi yoktur,
  bu yüzden Workers testi (`test/kaynak/pdf.workers.test.ts`) örnek PDF'leri base64 olarak bu dosyadan alır.
"""

import asyncio
import base64
import io
import json
import sys
from pathlib import Path

ADAPTORLER = Path(__file__).resolve().parent.parent
DEPO = ADAPTORLER.parent
sys.path.insert(0, str(ADAPTORLER))
sys.path.insert(0, str(ADAPTORLER / "tests"))

from pdf_yardimci import _yaz, metinli_pdf, metinsiz_pdf  # noqa: E402
from pypdf import PdfReader, PdfWriter  # noqa: E402

from hukuk_tr.pdf import pdf_metne  # noqa: E402
from hukuk_tr.zarf import AdaptorHatasi  # noqa: E402

CIKTI = DEPO / "gateway" / "test" / "kaynak" / "altin"
PDF_DIZINI = CIKTI / "pdf"
JSON_YOLU = CIKTI / "pdf.json"
ORNEK_TS_YOLU = CIKTI / "pdf-ornek.ts"

# PDF'i rastgele üretilen vakalar: dosya varsa baytları yeniden kullanılır (modül notuna bakın).
RASTGELE = ("sifreli_kullanici_parolali", "sifreli_bos_parola_acilir")
# Workers testinin kullandığı vakalar (metin, şifreli hata, bozuk hata).
WORKERS_ORNEKLERI = ("metin_katmanli", "sifreli_kullanici_parolali", "bozuk_html")

# TS'de de aynı kalan ayrıntılar; bunun dışındaki her ayrıntı (istisna sınıf adı) TS'de "bozuk" olur.
SABIT_AYRINTILAR = ("sifreli", "metin_katmani_yok")


def _sifreli_bos_parola() -> bytes:
    """Kullanıcı parolası boş, sahip parolası dolu: boş parolayla açılır (`decrypt("")` başarılı) ve metin okunur."""
    yazici = PdfWriter()
    sayfa_pdf = metinli_pdf("Sifreli ama bos parolayla acilir")
    for sayfa in PdfReader(io.BytesIO(sayfa_pdf)).pages:
        yazici.add_page(sayfa)
    yazici.encrypt(user_password="", owner_password="sahip-parolasi")
    return _yaz(yazici)


def _sifreli_kullanici_parolali() -> bytes:
    yazici = PdfWriter()
    yazici.add_blank_page(width=100, height=100)
    yazici.encrypt("kullanici-parolasi")
    return _yaz(yazici)


# (ad, baytlar, açıklama) — `tests/test_pdf.py` vakaları ile birebir; sonda aynı yardımcıyla kurulan iki ek vaka.
VAKALAR: list[tuple[str, bytes, str]] = [
    ("metin_katmanli", metinli_pdf("Madde 1 Kanun metni"), "test_pdf_metin_katmanli_cozulur"),
    ("sayfalar_satirla_birlestirilir", metinli_pdf("Birinci sayfa", "Ikinci sayfa"), "test_pdf_sayfalar_satirla_birlestirilir"),
    ("metinsiz", metinsiz_pdf(), "test_pdf_metinsiz_pdf_donusturulemedi"),
    ("yalniz_bosluk_metni", metinli_pdf("   "), "test_pdf_yalniz_bosluk_metni_metinsiz_sayilir"),
    ("bozuk_bos", b"", "test_pdf_bozuk_girdi_donusturulemedi[b'']"),
    ("bozuk_pdf_degil", b"PDF degil", "test_pdf_bozuk_girdi_donusturulemedi[b'PDF degil']"),
    ("bozuk_baslik_yalniz", b"%PDF-1.4\n%bozuk\n", "test_pdf_bozuk_girdi_donusturulemedi[b'%PDF-1.4...']"),
    ("bozuk_html", b"<html>hata sayfasi</html>", "test_pdf_bozuk_girdi_donusturulemedi[b'<html>...']"),
    ("sifreli_kullanici_parolali", _sifreli_kullanici_parolali(), "test_pdf_sifreli_pdf_donusturulemedi"),
    # Ek vakalar (aynı `pdf.py` davranışının sınırları; yeni davranış değil):
    ("bos_sayfa_atilir", metinli_pdf("Birinci", "   ", "Ucuncu"), "boş sayfa atılır, kalanlar '\\n' ile birleşir"),
    ("sifreli_bos_parola_acilir", _sifreli_bos_parola(), "boş parolayla açılan şifreli PDF okunur"),
]


def _uret(ad: str, bayt: bytes, aciklama: str) -> tuple[dict, bytes]:
    yol = PDF_DIZINI / f"{ad}.pdf"
    if ad in RASTGELE and yol.exists():
        bayt = yol.read_bytes()
    else:
        yol.write_bytes(bayt)
    vaka: dict = {"ad": ad, "dosya": f"pdf/{ad}.pdf", "kaynak_vaka": aciklama}
    try:
        metin = asyncio.run(pdf_metne(bayt))
    except AdaptorHatasi as hata:
        vaka["sonuc"] = "hata"
        vaka["sebep"] = hata.sebep
        vaka["ayrinti"] = hata.ayrinti if hata.ayrinti in SABIT_AYRINTILAR else "bozuk"
        vaka["python_ayrinti"] = hata.ayrinti
    else:
        vaka["sonuc"] = "metin"
        vaka["metin"] = metin
    return vaka, bayt


def _ornek_ts(vakalar: list[dict], baytlar: dict[str, bytes]) -> str:
    satirlar = [
        "// ÜRETİLDİ: adapters-tr/tools/altin_pdf.py (elle düzenlenmez).",
        "// Workers test havuzunda (workerd) ana makinenin dosya sistemi yoktur; `pdf.workers.test.ts` örnek PDF'leri buradan alır.",
        "// Beklenen sonuçlar `pdf.json` ile aynıdır (Python `hukuk_tr.pdf.pdf_metne` çıktısı; hata `ayrinti`si TS beklentisidir).",
        "",
        "export interface PdfOrnegi {",
        "  ad: string;",
        "  base64: string;",
        '  sonuc: { tur: "metin"; metin: string } | { tur: "hata"; sebep: string; ayrinti: string };',
        "}",
        "",
        "export const PDF_ORNEKLERI: PdfOrnegi[] = [",
    ]
    for v in vakalar:
        if v["ad"] not in WORKERS_ORNEKLERI:
            continue
        sonuc = (
            {"tur": "metin", "metin": v["metin"]}
            if v["sonuc"] == "metin"
            else {"tur": "hata", "sebep": v["sebep"], "ayrinti": v["ayrinti"]}
        )
        satirlar += [
            "  {",
            f"    ad: {json.dumps(v['ad'])},",
            f"    base64: {json.dumps(base64.b64encode(baytlar[v['ad']]).decode('ascii'))},",
            f"    sonuc: {json.dumps(sonuc, ensure_ascii=False)},",
            "  },",
        ]
    satirlar += ["];", ""]
    return "\n".join(satirlar)


def main() -> None:
    PDF_DIZINI.mkdir(parents=True, exist_ok=True)
    vakalar: list[dict] = []
    baytlar: dict[str, bytes] = {}
    for ad, bayt, aciklama in VAKALAR:
        vaka, kullanilan = _uret(ad, bayt, aciklama)
        vakalar.append(vaka)
        baytlar[ad] = kullanilan
    govde = {"uretici": "adapters-tr/tools/altin_pdf.py", "vakalar": vakalar}
    JSON_YOLU.write_text(json.dumps(govde, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    ORNEK_TS_YOLU.write_text(_ornek_ts(vakalar, baytlar), encoding="utf-8", newline="\n")
    for v in vakalar:
        ozet = v["metin"] if v["sonuc"] == "metin" else f"HATA {v['sebep']}/{v['ayrinti']} (py: {v['python_ayrinti']})"
        print(f"{v['ad']:32s} {ozet!r}")


if __name__ == "__main__":
    main()
