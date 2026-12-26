// Etiketleyiciyi (`bolum.ts`) ilk kullanımda yükler. Pakette bu modülün yerine `src/konu-yeri-ayri.mjs` geçer (wrangler.jsonc `alias`): cümle kalıpları betiği ≈19 KiB büyütürdü, oysa yalnız konulu aramada gerekir.
import type { konuYeri } from "./bolum";

/** Söz saklanmaz: yarıda kalan `import()` sıfırlanan bağlamla ölür (`kaynak/pdf.ts` `pdfjsYukle`). */
export const konuYeriYukle = async (): Promise<typeof konuYeri> => (await import("./bolum")).konuYeri;
