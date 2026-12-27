// Geçmiş ve takip gövdelerini ilk çağrıda yükler. Pakette bu modülün yerine `src/tarihce-ayri.mjs` geçer (wrangler.jsonc `alias`): gövdeler betiği ≈30 KiB büyütürdü, oysa yalnız bu iki araç ile `mevzuat_ara`nın arşivden alıntı yapan araması kullanır.

/** Söz saklanmaz: yarıda kalan `import()` sıfırlanan bağlamla ölür (`kaynak/pdf.ts` `pdfjsYukle`). */
export const tarihceModulu = async (): Promise<typeof import("./tarihce-modulu")> => import("./tarihce-modulu");
