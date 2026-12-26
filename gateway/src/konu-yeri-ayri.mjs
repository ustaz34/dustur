// Pakette `karsi-tez/konu-yeri.ts` yerine geçer (wrangler.jsonc `alias`): `konuYeri` ile `ele`yi ayrı modülden getirir. Modülü `scripts/pdfjs-ayir.mjs` derler; testler ve betikler `karsi-tez/bolum.ts`i kullanır.
export const konuYeriYukle = () => import("./uretilen/konu-yeri.mjs");
