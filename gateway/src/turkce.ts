// Türkçe büyük/küçük harf yardımcıları (Task 13).
//
// `toLocaleLowerCase("tr-TR")` çalışma zamanının ICU verisine bağlıdır; bu yardımcılar `I`/`ı`/`İ`/`i` çiftini elle çevirip
// geri kalanını yerel ayardan bağımsız `toLowerCase`/`toUpperCase`'e bırakır. Sonuç, ICU'lu bir çalışma zamanında
// `toLocaleLowerCase("tr-TR")`/`toLocaleUpperCase("tr-TR")` ile aynıdır (testler bunu sınar), ICU'suz bir çalışma zamanında da değişmez.
// Her ikisi de önce NFC'ye normalleştirir (ayrışık `I` + U+0307, `İ` olur). `trKucuk` ayrıca küçük harften sonra kalan `i` + U+0307
// çiftini (birçok kütüphanenin `İ` küçültmesi; `i` + birleşik nokta) `i`ye indirir: ICU'nun `toLocaleLowerCase("tr-TR")` bunu bırakır,
// biz eşleştirmede istemeyiz (terim `i̇zmir` ile metindeki `izmir` aynı sayılır).
// Uzunluk: bu çift dışında `trKucuk(s).length === s.normalize("NFC").length` (İ iki karaktere açılmaz); çift her `i` + U+0307 için bir kod birimi
// kısalır. Uzunluğa güvenen çağıran (derinlik.ts pencere ofsetleri) çifti önceden atar ve kod noktası başına küçültür.

/** `İ` → `i`, `I` → `ı`, kalanı küçültür. */
export function trKucuk(s: string): string {
  return s.normalize("NFC").replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase().replace(/i\u0307/g, "i");
}

/** `i` → `İ`, `ı` → `I`, kalanı büyütür (`ß` → `SS` gibi uzunluk değişimleri olabilir). */
export function trBuyuk(s: string): string {
  return s.normalize("NFC").replace(/i/g, "İ").replace(/ı/g, "I").toUpperCase();
}
