// Pakette `unpdf/pdfjs` yerine geçer (wrangler.jsonc `alias`): PDF.js'i ayrı modülden getirir. Modülü `scripts/pdfjs-ayir.mjs` koyar; testler ve betikler gerçek `unpdf/pdfjs`i kullanır.
// İşlevdir, üst düzey `await` değil: paketleyici üst düzeydeki sözü isolate boyunca saklardı (nedeni `kaynak/pdf.ts` `pdfjsYukle`de).
export const pdfjsYukle = () => import("./uretilen/pdfjs.mjs");
