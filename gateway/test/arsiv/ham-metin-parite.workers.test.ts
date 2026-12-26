// Ham baytlardan metin: canlı adaptör metni = arşiv kuyruğu tüketicisinin metni — PDF kolları (Görev 10 düzeltme turu 1, I-2), Workers çalışma zamanı (workerd).
//
// `ham-metin-parite.test.ts` (Node) HTML kaynaklarının paritesini sınar; PDF ayrıştırıcı (`unpdf`/PDF.js) üretimde Workers'ta çalıştığından PDF kolları burada workerd'de sınanır. Bu havuzda ana makinenin
// dosya sistemi yoktur: PDF'ler base64 olarak `kaynak/altin/*.ts`'ten gelir. `fetch` sahte işlevdir; canlı kaynağa istek atılmaz.

import { describe, expect, test } from "vitest";

import { hamdanMetin } from "../../src/arsiv/ham-metin";
import { getir as bedestenGetir } from "../../src/kaynak/adaptorler/bedesten";
import { kalemGetir } from "../../src/kaynak/adaptorler/resmi-gazete";
import { KaynakIstemcisi, uaOlustur } from "../../src/kaynak/istemci";
import { saatKaynaginiAyarla } from "../../src/kaynak/saat-tr";
import { manifestler } from "../../src/manifestler";
import type { Saat } from "../../src/saat";
import { Belge } from "../../src/tipler";
import { PDF_ORNEKLERI } from "../kaynak/altin/pdf-ornek";
import { RG_TURKCE_METIN, RG_TURKCE_PDF_BASE64 } from "../kaynak/altin/rg-pdf-ornek";

const saat: Saat = { simdi: () => Date.UTC(2026, 11, 20, 12, 0, 0), bekle: async () => undefined };

function b64Coz(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function istemciYap(kaynak: "bedesten" | "resmi_gazete", yanit: () => Response): KaynakIstemcisi {
  const fetchFn = (async (): Promise<Response> => yanit()) as unknown as typeof fetch;
  return new KaynakIstemcisi(manifestler.kaynaklar[kaynak], uaOlustur("ornek@ornek.test"), { fetchFn, saat, gunluk: () => undefined });
}

async function tuketiciMetni(kaynak: string, belge: Belge): Promise<string | null> {
  expect(belge.ham_b64).not.toBeNull();
  return hamdanMetin(kaynak, b64Coz(belge.ham_b64!), belge.mime, []);
}

describe("parite (workerd): PDF", () => {
  test("bedesten_metin_katmanli_pdf", async () => {
    const ornek = PDF_ORNEKLERI.find((o) => o.ad === "metin_katmanli")!;
    const istemci = istemciYap("bedesten", () => new Response(JSON.stringify({ data: { content: ornek.base64, mimeType: "application/pdf" }, metadata: {} }), { status: 200, headers: { "content-type": "application/json" } }));
    const belge = await bedestenGetir(istemci, { document_id: "sentetik-yargitay-1" });
    expect(belge.mime).toBe("application/pdf");
    expect(belge.metin.replace(/\s+/g, " ").trim()).toBe("Madde 1 Kanun metni");
    expect(await tuketiciMetni("bedesten", belge)).toBe(belge.metin);
  });

  test("bedesten_pdf_mime_beyansiz_baytlardan_sezilir", async () => {
    const ornek = PDF_ORNEKLERI.find((o) => o.ad === "metin_katmanli")!;
    const istemci = istemciYap("bedesten", () => new Response(JSON.stringify({ data: { content: ornek.base64 }, metadata: {} }), { status: 200, headers: { "content-type": "application/json" } }));
    const belge = await bedestenGetir(istemci, { document_id: "sentetik-yargitay-1" });
    expect(belge.mime).toBe("application/pdf");
    expect(await tuketiciMetni("bedesten", belge)).toBe(belge.metin);
  });

  test("resmi_gazete_turkce_harfli_pdf_kalemi", async () => {
    const geri = saatKaynaginiAyarla(() => new Date("2026-12-19T06:00:00Z")); // `urlDenetle` gün aralığı: bugün 2026-12-19
    try {
      const istemci = istemciYap("resmi_gazete", () => new Response(b64Coz(RG_TURKCE_PDF_BASE64), { status: 200, headers: { "content-type": "application/pdf" } }));
      const belge = Belge.parse(await kalemGetir(istemci, { url: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218.pdf" }));
      expect(belge.mime).toBe("application/pdf");
      expect(belge.metin.replace(/\s+/g, " ").trim()).toBe(RG_TURKCE_METIN);
      expect(await tuketiciMetni("resmi_gazete", belge)).toBe(belge.metin);
    } finally {
      geri();
    }
  });

  test("bozuk_pdf_tuketicide_de_pdf_donusturulemedi", async () => {
    const bozuk = new TextEncoder().encode("%PDF-1.4 bozuk");
    await expect(hamdanMetin("bedesten", bozuk, "application/pdf", [])).rejects.toMatchObject({ name: "AdaptorHatasi", sebep: "pdf_donusturulemedi" });
  });
});
