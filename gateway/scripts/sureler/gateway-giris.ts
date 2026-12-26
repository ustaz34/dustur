// arsiv-metni.mjs'in gateway kaynağından kullandığı işlevler (esbuild ile paketlenir; tsc kapsamında değildir). Arşiv metni de madde izi de Worker'da bu işlevlerle kurulur; ikinci bir kopya yazılmaz.
export { denizMetni } from "../../src/arsiv/ice-aktarma/mevzuat-tohum";
export { maskele, normalMetin } from "../../src/arsiv/normal";
export { parcala } from "../../src/arsiv/parcala";
export { arsivMetni, satirlaraHazirla } from "../../src/arsiv/sicak-depo";
export { maddeAnahtari, maddeIzi, maddeMetni } from "../../src/hesap/madde-izi";
export { ayristir } from "../../src/tr-uri";
