// Pakette `yeni-protokol.ts` yerine geçer (wrangler.jsonc `alias`): MCP 2026-07-28 yolunu ayrı modülden getirir. Modülü `scripts/pdfjs-ayir.mjs` derler; testler `yeni-protokol.ts`i kullanır.
export const yeniProtokolYaniti = async (...girdi) => (await import("./uretilen/yeni-protokol.mjs")).yeniProtokolYaniti(...girdi);
export const sunucuyaSor = async (...girdi) => (await import("./uretilen/yeni-protokol.mjs")).sunucuyaSor(...girdi);
