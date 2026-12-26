// Pakette `kaynak/govde-semasi.ts` yerine geçer (wrangler.jsonc `alias`): gövde şemalarını ayrı modülden getirir. Modülü `scripts/pdfjs-ayir.mjs` derler; testler ve betikler `kaynak/sema.ts`i kullanır.
export const semaYukle = () => import("./uretilen/govde-semasi.mjs");
