// PDF.js'in yüklenişi (`src/kaynak/pdf.ts` + pakette `src/pdfjs-ayri.mjs`). Workers'ta `import()` onu başlatan isteğe bağlıdır: o bağlam yükleme sürerken ölürse söz hiç sonuçlanmaz.
// Burada ölü söz, hiç sonuçlanmayan bir sözdür; gerçek ölüm (`ctx.abort`) paketlenmiş kapıda sınanır: `npm run paket-denetimi -- --kontrol`.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, vi } from "vitest";

import { pdfMetne } from "../../src/kaynak/pdf";

const yukleme = vi.hoisted(() => ({ sayi: 0 }));

vi.mock("unpdf/pdfjs", (asil) => ({
  pdfjsYukle: () => {
    yukleme.sayi += 1;
    return yukleme.sayi === 1 ? new Promise(() => undefined) : asil();
  },
}));

test("PDF.js ilk PDF'e kadar yüklenmez; yükleyen bağlam ölürse sonraki PDF ölü söze takılmaz", async () => {
  const pdf = new Uint8Array(readFileSync(join(import.meta.dirname, "altin", "pdf", "bos_sayfa_atilir.pdf")));
  expect(yukleme.sayi).toBe(0);

  void pdfMetne(pdf, []); // hiç sonuçlanmaz
  await vi.waitFor(() => expect(yukleme.sayi).toBe(1));

  expect(await pdfMetne(pdf, [])).toBe("Birinci\nUcuncu");
  expect(await pdfMetne(pdf, [])).toBe("Birinci\nUcuncu");
  expect(yukleme.sayi).toBe(3);
});
