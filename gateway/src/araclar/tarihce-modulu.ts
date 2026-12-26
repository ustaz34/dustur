// `mevzuat_tarihce` ve `mevzuat_takip` gövdelerinin ayrı modülü: `scripts/pdfjs-ayir.mjs` bunu `src/uretilen/tarihce.mjs` olarak derler. zod buraya girmemeli (`dayanak/tarihce-kopru.ts`).
export { kur } from "../dayanak/tarihce-kopru";
export { mevzuatTakipZarfi } from "./mevzuat-takip-govde";
export { mevzuatTarihceZarfi } from "./tarihce-govde";
