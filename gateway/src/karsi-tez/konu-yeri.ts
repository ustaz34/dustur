// Etiketleyiciyi (`bolum.ts`) ve elemeyi (`ele.ts`) ilk kullanımda yükler. Pakette bu modülün yerine `src/konu-yeri-ayri.mjs` geçer (wrangler.jsonc `alias`): cümle kalıpları betiği ≈19 KiB büyütürdü, oysa yalnız konulu aramada gerekir.
import type * as Bolum from "./bolum";

/** Söz saklanmaz: yarıda kalan `import()` sıfırlanan bağlamla ölür (`kaynak/pdf.ts` `pdfjsYukle`). */
export const konuYeriYukle = (): Promise<Pick<typeof Bolum, "konuYeri" | "ele">> => import("./bolum");
