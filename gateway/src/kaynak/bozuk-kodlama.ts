// Yanlış kod sayfasıyla okunan PDF metninin onarımı. Yazı tipi windows-1254 baytlarını MacRoman diye tanıtıyor: `ü` `¸`, `ö` `ˆ` çıkıyor; «üye» metinde bulunmuyor, alıntı bozuk çıkıyor. `ğ ş ı İ Ş Ğ` yazı tipinde adıyla
// yazılı olduğundan doğru geliyor.
//
// ÖLÇÜLDÜ (25 Aralık 2026, AB Başkanlığı'nın 1/80 sayılı Karar dosyası): 20.756 karakterin 681'i bozuktu, onarımdan sonra 0.
//
// Tablo elle yazılıdır: `TextDecoder("macintosh")` Workers'ta denenmedi (iki kod sayfasıyla karşılaştırması testtedir). Saf modül.

/** Bozuk karakter → aslı; ikisi aynı baytın iki okunuşudur. Bölünmez boşluk düz boşluk olur. */
const TABLO: Readonly<Record<string, string>> = {
  ...{ "¸": "ü", ˆ: "ö", Á: "ç", "‹": "Ü", "÷": "Ö", "«": "Ç", "‚": "â", Ó: "î", "˚": "û", "¬": "Â" },
  ...{ í: "’", ë: "‘", ì: "“", î: "”", ñ: "–", ó: "—", ï: "•", ß: "§", "∞": "°", "´": "«", ª: "»", Ä: "€", "†": " " },
};
/** Üç nokta `Ö` diye gelir; ardında harf yoktur. */
const UC_NOKTA = "Ö(?!\\p{L})";
const BOZUK = new RegExp(`[${Object.keys(TABLO).join("")}]|${UC_NOKTA}`, "gu");
/** Metin sağlamsa bunlardan en az birini taşır. */
const GERCEK_HARF = /[üöçÜÇ]|Ö(?=\p{L})/u;
/** `Á` yalnız küçük harften sonra bozuktur: `MÁRTA` bir addır. */
const BELIRTI = /(?<=\p{L})[¸ˆ](?=\p{L})|(?<=\p{Ll})Á(?=\p{L})/gu;
const EN_AZ_BELIRTI = 10;
/** Hiçbir dilin sözcüğünde bulunmayan: iki harf arasında işaret ya da yazı tipinin özel kodu, küçük harften sonra aksanlı büyük harf, çözülemeyen harf. */
const BOZUK_HARF = /(?<=\p{L})[¸ˆ˚˛˝ˇ˘˙˜¯÷¬∞≠≤≥∂∑∏π∫Ω√ƒ≈∆◊⁄‡†¤€¥¢£¿¡‹›„‰\ue000-\uf8ff](?=\p{L})|(?<=\p{Ll})[ÁÍÓÚÌÒÙÈËÊÎÏÔÛÂÀÃÅÄÆØÑ](?!\p{Lu})|(?<=\p{L})\ufffd|\ufffd(?=\p{L})/gu;

/** Onarılan metinde beklenmeyen karakter: tablonun ürettiklerinden ve yazı tipinde adıyla yazılı Türkçe harflerden başkası. Aynı yanlış okumanın artığıdır (`m²` → `m≤`, `é` → `È`); aslı tahmin edilmez. */
const BEKLENMEYEN = `[^\\0-\\x7f\\s${Object.values(TABLO).join("")}…ğĞıİşŞ\\ue000-\\uf8fe]`;
/** Satır başında tek başına duran işaret ve yazı tipinin özel kodu madde imi olabilir, sayılmaz (`∑`, `·` baytıdır). Ölçü ve sayı işaretinin (`² ³ ½ ¹ ¼ ¾ ×`) okunuşu madde imi değildir, orada da sayılır. */
const ARTIK = new RegExp(`(?<=\\S[ \\t]{0,3})${BEKLENMEYEN}|${BEKLENMEYEN}(?=\\S)|[≤≥Ωπºæ◊≠√]|(?<=\\p{L})[\\ue000-\\uf8fe](?=\\p{L})`, "gu");

const say = (metin: string, kalip: RegExp): number => metin.match(kalip)?.length ?? 0;

/** Metinde okunamayan harf sayısı. */
export const bozukHarfSayisi = (metin: string): number => say(metin, BOZUK_HARF);

/**
 * Metin bu nedenle bozulmuşsa onarılmış hâli, değilse aynen kendisi. Onarım yalnız metinde hiç gerçek `ü ö ç` yokken ve en az on bozuk harf varken yapılır: Fransızca «déjà» ve sağlam belgedeki tırnak değişmez.
 * `kalan`: dönen metindeki okunamayan karakterler. Onarılmayan metinde yalnız hiçbir dilde bulunmayan dizi sayılır: orada `≤` gerçek işarettir.
 */
export function macRomanOnar(metin: string): { metin: string; onarildi: boolean; kalan: number } {
  const onarildi = !GERCEK_HARF.test(metin) && say(metin, BELIRTI) >= EN_AZ_BELIRTI;
  const sonuc = onarildi ? metin.replace(BOZUK, (h) => TABLO[h] ?? "…") : metin;
  return { metin: sonuc, onarildi, kalan: onarildi ? say(sonuc.normalize("NFC"), ARTIK) : bozukHarfSayisi(sonuc) };
}
