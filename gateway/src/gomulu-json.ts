// Pakete gömülen büyük JSON'lar ve veri tabloları (`*.json?raw`): Worker açılırken ne derlenir ne ayrıştırılır, ilk kullanımda bir kez ayrıştırılır.
//
// `?raw` ile içe aktarılan dosyayı `wrangler.jsonc`nin `rules` satırı metin modülü yapar, Vite (testler) de dizgi verir. Satırı bilmeyen paketleyici (betiklerin düz esbuild'i, satırı eksik kalmış yerel yapılandırma)
// aynı dosyayı JSON nesnesi olarak verir: o da kabul edilir, yalnız açılış yavaşlar.

/** Gömülü JSON'u okuyan işlev: ilk çağrıda ayrıştırır, sonra hep aynı nesneyi döner. `kur`: ayrıştırılandan kurulan tablo (`Map`, `Set`); o da bir kez kurulur. */
export function gomuluJson<T>(modul: string | object): () => T;
export function gomuluJson<H, T>(modul: string | object, kur: (ham: H) => T): () => T;
export function gomuluJson<T>(modul: string | object, kur: (ham: any) => T = (ham) => ham): () => T {
  let deger: T | undefined;
  return () => (deger ??= kur(typeof modul === "string" ? JSON.parse(modul) : modul));
}
