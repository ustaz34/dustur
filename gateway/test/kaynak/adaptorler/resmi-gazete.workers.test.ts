// Resmî Gazete adaptörü — Workers çalışma zamanı (workerd) duman testi.
//
// `resmi-gazete.test.ts` (düz Node) asıl davranış testidir; bu dosya aynı `kalem_getir` yolunun (istemci → `unpdf`/PDF.js → `belgeKur`/`crypto.subtle`) Türkçe harfli PDF ile
// workerd'de de çalıştığını doğrular. Bu havuzda ana makinenin dosya sistemi yoktur: PDF base64 olarak `altin/rg-pdf-ornek.ts`'ten gelir (üretici:
// adapters-tr/tools/altin_rg_pdf.py; yazı tipi gömülü değildir, Helvetica + `/Encoding /Differences`). `fetch` sahte işlevdir, canlı kaynağa istek atılmaz.

import { describe, expect, test } from "vitest";

import { kalemGetir, resmiGazeteAdaptoru } from "../../../src/kaynak/adaptorler/resmi-gazete";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { KaynakIstemcisi, uaOlustur } from "../../../src/kaynak/istemci";
import { saatKaynaginiAyarla } from "../../../src/kaynak/saat-tr";
import type { Saat } from "../../../src/saat";
import { manifestler } from "../../../src/manifestler";
import { Belge } from "../../../src/tipler";
import { RG_TURKCE_METIN, RG_TURKCE_PDF_BASE64 } from "../altin/rg-pdf-ornek";

const PDF_URL = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218.pdf";
const saat: Saat = { simdi: () => Date.UTC(2026, 11, 20, 12, 0, 0), bekle: async () => undefined };
const pdfBayti = Uint8Array.from(atob(RG_TURKCE_PDF_BASE64), (c) => c.charCodeAt(0));
const boslukSadelestir = (s: string): string => s.replace(/\s+/g, " ").trim();

async function sha256Hex(b: Uint8Array): Promise<string> {
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", b));
  return Array.from(ozet, (x) => x.toString(16).padStart(2, "0")).join("");
}

function istemciYap(yanit: () => Response) {
  const istekler: string[] = [];
  const fetchFn = (async (girdi: unknown): Promise<Response> => {
    istekler.push(String(girdi));
    return yanit();
  }) as unknown as typeof fetch;
  return { istemci: new KaynakIstemcisi(manifestler.kaynaklar.resmi_gazete, uaOlustur("ornek@ornek.test"), { fetchFn, saat, gunluk: () => undefined }), istekler };
}

describe("resmiGazeteAdaptoru (workerd)", () => {
  test("kalem_getir .pdf: Türkçe harfli PDF'ten metin Python altınıyla aynı çıkar (İ, ı, ş, ğ, ü, ö, ç, î)", async () => {
    const geri = saatKaynaginiAyarla(() => new Date("2026-12-19T06:00:00Z")); // bugün = 2026-12-19 (`urlDenetle` gün aralığı)
    try {
      const { istemci, istekler } = istemciYap(() => new Response(pdfBayti, { status: 200, headers: { "content-type": "application/pdf" } }));
      const belge = Belge.parse(await kalemGetir(istemci, { url: PDF_URL }));
      expect(boslukSadelestir(belge.metin)).toBe(RG_TURKCE_METIN);
      expect(belge.mime).toBe("application/pdf");
      expect(belge.kunye).toBeNull();
      expect(belge.ham_sha256).toBe(await sha256Hex(pdfBayti));
      expect(Uint8Array.from(atob(belge.ham_b64 ?? ""), (c) => c.charCodeAt(0))).toEqual(pdfBayti);
      expect(istekler).toEqual([PDF_URL]);
    } finally {
      geri();
    }
  });

  test("kalem_getir HTM: windows-1254 baytları workerd'de de doğru çözülür; gün aralığı dışı adres kaynağa gitmeden reddedilir", async () => {
    const geri = saatKaynaginiAyarla(() => new Date("2026-12-19T06:00:00Z"));
    try {
      // "Şirket İşlemleri Çağrısı" windows-1254 baytları: Ş=0xDE, İ=0xDD, ş=0xFE, Ç=0xC7, ğ=0xF0, ı=0xFD (ASCII harfler olduğu gibi)
      const govde = Uint8Array.from([
        // kalem sayfasının gazete satırı (î=0xEE): kısa ve satırsız gövde `kalem_degil` sayılır
        ...new TextEncoder().encode("<p>Resm"), 0xee, ...new TextEncoder().encode(" Gazete</p><p>"),
        0xde, 0x69, 0x72, 0x6b, 0x65, 0x74, 0x20, 0xdd, 0xfe, 0x6c, 0x65, 0x6d, 0x6c, 0x65, 0x72, 0x69, 0x20, 0xc7, 0x61, 0xf0, 0x72, 0xfd, 0x73, 0xfd,
        ...new TextEncoder().encode("</p>"),
      ]);
      const { istemci, istekler } = istemciYap(() => new Response(govde, { status: 200, headers: { "content-type": "text/html" } }));
      const belge = Belge.parse(await kalemGetir(istemci, { url: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm" }));
      expect(belge.metin.split(/\n+/)).toEqual(["Resmî Gazete", "Şirket İşlemleri Çağrısı"]);
      expect(istekler.length).toBe(1);

      const gelecek = await kalemGetir(istemci, { url: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261220-1.htm" }).then(
        () => null,
        (e: unknown) => e,
      );
      expect(gelecek).toBeInstanceOf(AdaptorHatasi);
      expect([(gelecek as AdaptorHatasi).sebep, (gelecek as AdaptorHatasi).ayrinti]).toEqual(["ayristirma", "gecersiz_url"]);
      expect(istekler.length).toBe(1); // ikinci istek ağa çıkmadı
    } finally {
      geri();
    }
  });

  test("adaptör iki işlemi ve tarih alanını bildirir", () => {
    expect(resmiGazeteAdaptoru.kimlik).toBe("resmi_gazete");
    expect(Object.keys(resmiGazeteAdaptoru.islemler).sort()).toEqual(["fihrist", "kalem_getir"]);
    expect(resmiGazeteAdaptoru.tarihAlanlari).toEqual({ fihrist: ["gun"] });
  });
});
