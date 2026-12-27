// Metindeki madde aralığının deseni ve ortasının ne zaman açılamayacağı. Karar sayımı (`karar-kaydi.ts`) aralığın bütün maddelerini sayar, karşı görüş aracının süzgeci (`karsi-tez/suzgec.ts`) içinde yalnız
// istenen maddeyi arar. Saf.
import { trKucuk } from "../../turkce";

/** Aralık en çok bu kadar maddeyse (iki uç dahil) açılır. */
export const ARALIK_AZAMI = 10;
/**
 * "344-347", "344. ila 347.", "344'üncü ilâ 347'nci", "49 ile 52. maddeleri arasında". İkinci uç ileri bakışta okunur: "50-51-53"te 51 iki çifte de girer. "49/2-3" (fıkra), "2015/2-5" ve "12-15.05.2015"
 * tutmaz. Gruplar: uç, harfi, «ile», uç, harfi.
 */
export const ARALIK =
  /(?<![\d/]|\d\.)(\d{1,4})(\/\p{L}(?!\p{L}))?(?:['’]?\s?[ıiuü]?nc[ıiuü])?\.?\s?(?:[-–—]\s?|il[aâ]\s|(ile)\s(?=\d{1,4}\.?\s?(?:['’]?\p{L}{2,4}\s)?maddeler\p{L}{0,6}\saras))(?=(\d{1,4})(?!\d|\.\d)(\/\p{L}(?!\p{L}))?)/gu;
const ONEK = /(?<!\p{L})(ek|geçici|mükerrer|muvakkat)\s(?:madde(?:ler)?\s)?$/u;

/** Aralığın önündeki «ek», «geçici»: iki ucun da önekidir. */
export const aralikOneki = (metin: string, { index }: RegExpExecArray): string | undefined => ONEK.exec(trKucuk(metin.slice(Math.max(0, index - 24), index)))?.[1];

/** Ortadaki maddelerin anıldığı söylenemez: harfli ya da önekli uç, «49 ile 52. maddeleri arasında», uzun aralık, "50-52-53" listesi, "3-5/1" (3 ile 5/1 de olabilir). */
export function acilmaz(metin: string, m: RegExpExecArray): boolean {
  const son = m.index + m[0].length + m[4]!.length;
  return (
    (m[2] ?? m[3] ?? m[5] ?? aralikOneki(metin, m)) !== undefined ||
    Number(m[4]) - Number(m[1]) >= ARALIK_AZAMI ||
    /\d\s?[-–—]\s?$/u.test(metin.slice(Math.max(0, m.index - 4), m.index)) ||
    /^(?:\/|\s?[-–—]\s?)\d/u.test(metin.slice(son, son + 4))
  );
}
