// Gövde resmi çıkarımını ilk gerektiğinde yükler. Pakette bu modülün yerine `src/resim-ayri.mjs` geçer (wrangler.jsonc `alias`): JBIG2 çözücüsü betiği ≈130 KiB büyütürdü.
export const resimModulu = async (): Promise<typeof import("./kaynak/govde-resmi")> => import("./kaynak/govde-resmi");
