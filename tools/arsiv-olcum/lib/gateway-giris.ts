// Yerel (Node) ölçüm betiklerinin kullandığı gateway işlevleri; esbuild ile .durum/gateway-yerel.mjs'e paketlenir (lib/derle.mjs).
// Yeniden yazım YOK: işlevler gateway/src altından olduğu gibi içe aktarılır.
export { normalMetin, kokMetin, ftsSorgusu, maskele, KOKLEYICILER, INDEKSLENMEYEN_BELIRTECLER, SORGU_DURAK_SOZCUKLERI } from "../../../gateway/src/arsiv/normal";
export { parcala, PARCA_HEDEF_TOKEN, PARCA_AZAMI_TOKEN, BELGE_PARCA_AZAMI } from "../../../gateway/src/arsiv/parcala";
export { kanunUri, aymUri, kararUri, ayristir, slug } from "../../../gateway/src/tr-uri";
export { tokenTahmini } from "../../../gateway/src/derinlik";
