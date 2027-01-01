// `mevzuat_tarihce` ve `mevzuat_takip` gövdeleri ile `mevzuat_ara`nın alıntı tazeliği denetiminin ayrı modülü: `scripts/pdfjs-ayir.mjs` bunu `src/uretilen/tarihce.mjs` olarak derler. zod buraya girmemeli (`dayanak/tarihce-kopru.ts`).
export { kur } from "../dayanak/tarihce-kopru";
export { kanunuOku } from "../dayanak/tarihce-oku";
export { alintiTazeligi } from "./alinti-tazeligi";
export { degisiklikKanunu, degisiklikMetni, gecisNotu, suresindeAcilamadi } from "../dayanak/degisiklik-kanunu";
export { mevzuatTakipZarfi, takipDurumuOku } from "./mevzuat-takip-govde";
export { mevzuatTarihceZarfi } from "./tarihce-govde";
