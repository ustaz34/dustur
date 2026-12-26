// PDF → metin: Workers çalışma zamanında (workerd, Miniflare) çıkarım. Üretim ortamı Workers olduğu için `unpdf`'in serverless PDF.js
// derlemesi, şifre istisnasının adı ve bayt dizisi sahipliği burada da sınanır; asıl altın karşılaştırması `pdf.test.ts`'tedir (node havuzu).
//
// Bu havuzda ana makinenin dosya sistemi yoktur (`node:fs` yalnız sanal dosya sistemini görür): örnek PDF'ler base64 olarak
// `altin/pdf-ornek.ts`'ten gelir (üretici: adapters-tr/tools/altin_pdf.py). Ağ yoktur.

import { describe, expect, test, vi } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import { pdfMetne } from "../../src/kaynak/pdf";
import { PDF_ORNEKLERI, type PdfOrnegi } from "./altin/pdf-ornek";
import { govdesiResimPdf, pdfKur, sikistirilmisPdf } from "./pdf-kur";

function bayt(ornek: PdfOrnegi): Uint8Array {
  return Uint8Array.from(atob(ornek.base64), (c) => c.charCodeAt(0));
}

function ornekAl(ad: string): PdfOrnegi {
  const ornek = PDF_ORNEKLERI.find((o) => o.ad === ad);
  if (!ornek) throw new Error(`örnek yok: ${ad}`);
  return ornek;
}

describe("pdfMetne (Workers çalışma zamanı)", () => {
  test("gövdesi resim olan sayfa burada da saptanır", async () => {
    const uyarilar: string[] = [];
    expect(await pdfMetne(govdesiResimPdf(), uyarilar)).toContain("Karar Sayisi: 99999");
    expect(uyarilar).toEqual(["govde_resim_olabilir"]);
  });

  test("çizimle dolu sayfa saat donukken de sınırda kesilir, metni döner", async () => {
    const saat = vi.spyOn(Date, "now").mockReturnValue(Date.now()); // üretimde saat CPU işi sürerken ilerlemez; yerel workerd'de ilerler
    try {
      const uyarilar: string[] = [];
      const pdf = pdfKur([{ metin: [[50, 800, "EK: HARITA"]], resimler: [["L", 480, 760, 60, 60]], ham: "0 0 m 9 9 l S\n".repeat(1_000_000) }], { L: { en: 400, boy: 300 } });
      const bas = performance.now();
      expect(await pdfMetne(pdf, uyarilar)).toBe("EK: HARITA");
      expect(uyarilar).toEqual(["govde_resim_olabilir"]);
      expect(performance.now() - bas).toBeLessThan(5_000);
    } finally {
      saat.mockRestore();
    }
  }, 60_000);

  test("örnek vakalar vardır: metin, şifreli ve bozuk", () => {
    expect(PDF_ORNEKLERI.map((o) => o.ad).sort()).toEqual(["bozuk_html", "metin_katmanli", "sifreli_kullanici_parolali"]);
  });

  test("metin katmanlı PDF'in metni Python altınıyla aynı çıkar", async () => {
    const ornek = ornekAl("metin_katmanli");
    expect(ornek.sonuc.tur).toBe("metin");
    const metin = await pdfMetne(bayt(ornek), []);
    expect(metin.replace(/\s+/g, " ")).toBe(ornek.sonuc.tur === "metin" ? ornek.sonuc.metin.replace(/\s+/g, " ") : "");
  });

  test("şifreli PDF: pdf_donusturulemedi/sifreli (PasswordException Workers'ta da adıyla gelir)", async () => {
    const ornek = ornekAl("sifreli_kullanici_parolali");
    const hata = await pdfMetne(bayt(ornek), []).then(
      () => null,
      (e: unknown) => e,
    );
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    expect((hata as AdaptorHatasi).sebep).toBe("pdf_donusturulemedi");
    expect((hata as AdaptorHatasi).ayrinti).toBe("sifreli");
  });

  test("bozuk girdi: pdf_donusturulemedi/bozuk", async () => {
    const ornek = ornekAl("bozuk_html");
    const hata = await pdfMetne(bayt(ornek), []).then(
      () => null,
      (e: unknown) => e,
    );
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    expect((hata as AdaptorHatasi).sebep).toBe("pdf_donusturulemedi");
    expect((hata as AdaptorHatasi).ayrinti).toBe("bozuk");
  });

  test("sınırdan çoğa açılan PDF açılmadan bırakılır", async () => {
    const pdf = sikistirilmisPdf(["BT /F1 10 Tf 50 700 Td (olagan yazi) Tj ET\n" + " ".repeat(40 * 1024 * 1024)]);
    await expect(pdfMetne(pdf, [])).rejects.toMatchObject({ sebep: "pdf_donusturulemedi", ayrinti: "pdf_cok_buyuk" });
    expect(await pdfMetne(sikistirilmisPdf(["BT /F1 10 Tf 50 700 Td (olagan yazi) Tj ET\n" + " ".repeat(8 * 1024 * 1024)]), [])).toBe("olagan yazi");
  });

  test("çağıranın baytları tüketilmez: aynı bayt dizisiyle iki kez çağrılabilir", async () => {
    const girdi = bayt(ornekAl("metin_katmanli"));
    const uzunluk = girdi.byteLength;
    const ilk = await pdfMetne(girdi, []);
    expect(girdi.byteLength).toBe(uzunluk);
    expect(await pdfMetne(girdi, [])).toBe(ilk);
  });
});
