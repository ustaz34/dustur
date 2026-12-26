// Site haritasındaki adlar ve günler (`src/kaynak/site-haritasi.ts`). Ağ yoktur; haritalar uydurmadır.

import { describe, expect, test } from "vitest";

import { haritaOku } from "../../src/kaynak/site-haritasi";

const KALIP = /https:\/\/veri\.example\.com\/dataset\/([a-z0-9-]+)/;
const kayit = (loc: string, ek = ""): string => `<url>\n  <loc>${loc}</loc>${ek}\n</url>`;
const harita = (...kayitlar: string[]): string => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${kayitlar.join("\n")}</urlset>`;
const K = "https://veri.example.com/dataset";

describe("haritaOku", () => {
  test("ad kalıbın grubundan, tarih lastmod'un gününden okunur", () => {
    expect(haritaOku(harita(kayit(`${K}/otopark`, "<lastmod>2026-12-24</lastmod>"), kayit(`${K}/durak-listesi`, "<changefreq>daily</changefreq><lastmod> 2026-11-03T22:10:00+03:00 </lastmod>")), KALIP)).toEqual([
      { ad: "otopark", tarih: "2026-12-24" },
      { ad: "durak-listesi", tarih: "2026-11-03" },
    ]);
  });

  test.each([["yok", ""], ["boş", "<lastmod></lastmod>"], ["takvimde yok", "<lastmod>2026-02-30</lastmod>"], ["başka biçim", "<lastmod>24.12.2026</lastmod>"]])("lastmod %s: tarih null", (_ad, ek) => {
    expect(haritaOku(harita(kayit(`${K}/a`, ek), kayit(`${K}/b`, "<lastmod>2026-01-02</lastmod>")), KALIP)).toEqual([
      { ad: "a", tarih: null },
      { ad: "b", tarih: "2026-01-02" },
    ]);
  });

  test("başka ana makine ve kalıba bütünüyle uymayan adres girmez", () => {
    const disarida = ["https://veri.example.com.kotu.example/dataset/a", "https://kotu.example/?u=https://veri.example.com/dataset/a", "http://veri.example.com/dataset/a", `${K}/a/resource/1`, `${K}/A%20B`, "https://veri.example.com/organization/a"];
    expect(haritaOku(harita(...disarida.map((d) => kayit(d))), KALIP)).toEqual([]);
  });

  test("aynı ad bir kez verilir", () => {
    expect(haritaOku(harita(kayit(`${K}/a`, "<lastmod>2026-01-02</lastmod>"), kayit(`${K}/a`), kayit(`${K}/b`)), KALIP).map((x) => x.ad)).toEqual(["a", "b"]);
  });

  test("resim adresi kaydın adresi sayılmaz; CDATA ve &amp; çözülür", () => {
    const resimli = kayit(`${K}/a`, `<image:image><image:loc>${K}/resim</image:loc></image:image>`);
    expect(haritaOku(harita(resimli, kayit(`<![CDATA[${K}/b]]>`)), KALIP).map((x) => x.ad)).toEqual(["a", "b"]);
    expect(haritaOku(harita(kayit("https://veri.example.com/?a=1&amp;id=9")), /https:\/\/veri\.example\.com\/\?a=1&id=([0-9]+)/)).toEqual([{ ad: "9", tarih: null }]);
  });

  test("harita değilse boştur", () => {
    expect(haritaOku("<html><body>bakım</body></html>", KALIP)).toEqual([]);
    expect(haritaOku("", KALIP)).toEqual([]);
  });

  test("süre boyla doğru orantılıdır", () => {
    for (const birim of ["<url>", "<url><loc>", "<loc> ", "<lastmod>"]) {
      const bas = performance.now();
      haritaOku(birim.repeat(2_000_000 / birim.length), KALIP);
      expect(performance.now() - bas, birim).toBeLessThan(5_000);
    }
  });
});
