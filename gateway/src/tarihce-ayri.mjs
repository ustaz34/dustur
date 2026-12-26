// Pakette `araclar/tarihce-yukle.ts` yerine geçer (wrangler.jsonc `alias`): gövdeleri ayrı modülden getirir. Modülü `scripts/pdfjs-ayir.mjs` derler; testler `araclar/tarihce-modulu.ts`i kullanır.
export const tarihceModulu = async () => import("./uretilen/tarihce.mjs");
