// `mevzuat_tarihce` ve `mevzuat_takip` gövdeleri ile `mevzuat_ara`nın alıntı tazeliği denetiminin ayrı modülü: `scripts/pdfjs-ayir.mjs` bunu `src/uretilen/tarihce.mjs` olarak derler. zod buraya girmemeli (`dayanak/tarihce-kopru.ts`).
export { kur } from "../dayanak/tarihce-kopru";
export { alintiTazeligi } from "./alinti-tazeligi";
export { mevzuatTakipZarfi, takipDurumuOku } from "./mevzuat-takip-govde";
export { mevzuatTarihceZarfi } from "./tarihce-govde";
