// `konu/` betiklerinin gateway kaynağından kullandıkları (`tohum-kanunlari.mjs` esbuild ile paketler; tsc kapsamında değildir). Arşiv metni Worker'da bu işlevlerle kurulur; madde satırı, hükmü kalmamış madde ve arama
// terimleri de oradaki kurallarla bulunur: ikinci bir kopya yazılmaz.
export { MADDE_HARFI, MADDE_ONEKI, MADDE_TIRESI } from "../../src/araclar/madde-ayikla";
export { YALNIZ_NOT_RE } from "../../src/arsiv/baslik-sirasi";
export { denizMetni } from "../../src/arsiv/ice-aktarma/mevzuat-tohum";
export { SORGU_DURAK_SOZCUKLERI, ftsSorgusu, kokMetin, maskele, normalMetin, sozcukBicimleri } from "../../src/arsiv/normal";
export { parcala } from "../../src/arsiv/parcala";
export { arsivMetni, satirlaraHazirla } from "../../src/arsiv/sicak-depo";
export { ayristir } from "../../src/tr-uri";
export { trKucuk } from "../../src/turkce";
