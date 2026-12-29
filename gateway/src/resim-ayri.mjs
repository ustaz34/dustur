// Pakette `resim-yukle.ts` yerine geçer (wrangler.jsonc `alias`): gövde resmi çıkarımını ayrı modülden getirir. Modülü `scripts/pdfjs-ayir.mjs` derler; testler `kaynak/govde-resmi.ts`i kullanır.
export const resimModulu = async () => import("./uretilen/resim.mjs");
