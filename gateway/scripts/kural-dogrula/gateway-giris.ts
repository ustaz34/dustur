// kural-dogrula'nın gateway'den kullandığı işlevler. esbuild ile paketlenir (gateway.mjs); tsc kapsamında DEĞİLDİR (include: src, test).
export { normalMetin } from "../../src/arsiv/normal";
export { maddeMetni } from "../../src/hesap/madde-izi";
export { ayristir, uret } from "../../src/tr-uri";
