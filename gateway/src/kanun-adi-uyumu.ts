// Atıfta yazan kanun adı, yazan numaranın gösterdiği kanunun adıyla AÇIKÇA uyuşmuyor mu? «5327 sayılı Türk Ceza Kanunu m. 3»te numara yanlıştır, ama 5327 sayılı kanunun da 3. maddesi vardır: hüküm temiz `var: true` çıkar.
//
// Kuşkuda uyuşmazlık sayılmaz. Büyük-küçük harf, Türkçe harf, «Kanunu» / «Yasası», ek ve tek harf farkı, eksik ad («Borçlar Kanunu») ve kısaltma («TCK», «KDV Kanunu») uyuşmazlık değildir. Kısaltma hiç
// karşılaştırılmaz: «5327 sayılı TCK» burada yakalanmaz, bakılan kanunun adını gören ajan yakalar. Bir kanunun yerini aldığı eski kanunla adı ve numarası da karışık yazılır (6100 / 1086): ikisi bir sayılır.
// Uyuşmazlık iki yolla kanıtlanır: ad tablodaki başka bir kanunun tam adıdır (`kanun-adlari.ts`), ya da bakılan kanunun adıyla tek ortak sözcüğü yoktur.

import { KANUN_ADLARI, ONCEKI_KANUNLAR } from "./kanun-adlari";
import { katla } from "./tr-uri";

// --- yazılan ad ---------------------------------------------------------------------------------------------------------------

/** Kanun adında geçebilen karakterler. Rakam, nokta, ayraç ve üç nokta adı bitirir. */
const AD = "[\\p{L}\\s,'’-]";
const KANUN_SOZU = "(?:anayasa|kanun|yasa)\\p{L}*";
/** Başka bir kanunu anan kanunun adı sürer: «Türk Ticaret Kanunu|nun Yürürlüğü ve Uygulama Şekli Hakkında Kanun». */
const UZANTI = `(?:${AD}{1,250}?(?:hakk[ıi]nda|dair|ili[şs]kin)\\s{1,3}kanun)?`;
/** Sözün okunan kısmı: atıf bundan kısadır. */
const SOZ_AZAMI = 1_000;

const TABLODAKI_KISALTMALAR = new Set(KANUN_ADLARI.flatMap((k) => k.kisaltmalar.map(katla)));

/** Adın içinde kısaltma var mı («KDV Kanunu», «TCK ve Ceza Muhakemesi Kanunu»)? Bütünüyle büyük harfli sözde kısaltma ünlüsüzdür, tablodadır ya da adın tek kısa sözcüğüdür. */
function kisaltmaliMi(ad: string, buyukHarfli: boolean): boolean {
  const sozcukler = ad.split(/[^\p{L}]+/u).filter((s) => s !== "");
  return sozcukler.some((s) => {
    if (s.length > 1 && !/[aeiou]/.test(katla(s))) return true;
    return /^\p{Lu}{2,6}$/u.test(s) && (!buyukHarfli || TABLODAKI_KISALTMALAR.has(katla(s)) || (s.length <= 4 && sozcukler.length === 1));
  });
}

/**
 * Atıfın sözünde (`soz`) `no` numarasının yanında yazan kanun adı: «5327 sayılı Türk Ceza Kanunu m. 3» ve «Türk Ceza Kanunu (5327) m. 3» → «Türk Ceza Kanunu». Kanun sözcüğünün eki atılır. Ad yazmıyorsa, kısaltmaysa,
 * nerede bittiği belli değilse ya da kanun adı gibi bitmiyorsa («söz konusu Kanun», «mezkûr Kanun») `null`.
 */
export function yazilanKanunAdi(soz: string, no: string): string | null {
  const s = soz.slice(0, SOZ_AZAMI);
  const onde = new RegExp(`(?<!\\p{N})${no}\\s{0,3}(?:say[ıi]l[ıi]|numaral[ıi]|no['’]?lu|sy?\\.)\\s{1,3}(${AD}{0,200}?)(?<!\\p{L})(${KANUN_SOZU}${UZANTI})`, "iu").exec(s);
  const arkada = onde === null ? new RegExp(`(?<!\\p{L})(${AD}{0,200}?)(?<!\\p{L})(${KANUN_SOZU}${UZANTI})\\s{0,3}\\(\\s{0,3}(?:say[ıi]\\s{0,2}:?|no\\.?\\s{0,2}:?)?\\s{0,3}${no}(?!\\p{N})`, "iu").exec(s) : null;
  const [, once, kanun] = onde ?? arkada ?? [];
  if (once === undefined || kanun === undefined) return null;
  const ad = once.replace(/^[\s,'’-]+/, "");
  if (ad === "" && !/^anayasa/i.test(kanun)) return null; // «657 sayılı Kanunla bu Kanunun ek … dair Kanun»
  if (kisaltmaliMi(ad, !/\p{Ll}/u.test(ad + kanun))) return null;
  const butun = `${ad}${ekiAt(kanun)}`.replace(/\s+/g, " ").trim();
  return AD_SONU.test(katla(butun)) && !sozcukleri(butun).every((s) => DOLGU.has(s)) ? butun : null;
}

/** Kanun adının sonu (katlanmış). */
const AD_SONU = /(?:kanunu|yasasi|(?:hakkinda(?:ki)?|dair|iliskin|medeni) (?:kanun|yasa)|anayasa(?:si)?)$/u;
/** Yalnız bunlardan oluşan söz, sonu ada benzese de ad değildir: «söz konusu Kanunu'nun». */
const DOLGU = new Set(["soz", "konusu", "mezkur", "anilan", "ilgili", "bu", "isbu", "ozel", "torba", "yururlukte", "bulunan", "yukarida", "belirtilen"]);

/** «Kanununun», «Yasası'nın» → «Kanunu», «Yasası»; «Hakkında Kanun'un» → «Hakkında Kanun». */
const ekiAt = (kanun: string): string => kanun.replace(/((?:anayasa|yasa)(?:s[ıi])?|kanun(?:u(?=n[aıiu]|n?da|$))?)\p{L}*$/iu, "$1");

// --- karşılaştırma --------------------------------------------------------------------------------------------------------------

/** Adı ayırt etmeyen sözcükler (katlanmış). */
const BOS_SOZCUK = /^(?:ve|ile|veya|hakkinda(?:ki)?|dair|iliskin|sayili|tarihli|kanun\p{L}*|yasa\p{L}*|mulga|eski|onceki|yeni|yururlukteki|yururlukten|kaldirilmis|kaldirilan|hukumleri|\p{L})$/u;
/** Yalnız bunların ortak olması iki adı benzer yapmaz. */
const ORTAK_SOZCUK = new Set(["turk", "turkiye", "cumhuriyeti"]);
const sozcukleri = (ad: string): string[] => katla(ad).split(/[^a-z]+/).filter((s) => s !== "" && !BOS_SOZCUK.test(s));

/** Aynı sözcüğün iki yazımı olabilir mi: kısa olan uzunun başıdır ve kalan bir ek boyundadır («tuketici» / «tuketicinin»), başları aynıdır («cocuk» / «cocugu», «donusum» / «donusturulmesi») ya da aralarında bir harf fark vardır. */
function sozcukUyar(a: string, b: string): boolean {
  const [kisa, uzun] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < kisa.length && kisa[i] === uzun[i]) i++;
  if (i === kisa.length) return i >= 5 || uzun.length - i <= 4;
  return i >= 5 || (i >= 4 && i === kisa.length - 1) || (kisa.length >= 5 && kisa.slice(kisa.length === uzun.length ? i + 1 : i) === uzun.slice(i + 1));
}

/** Tablodaki adlar → bu adla yazılabilecek kanunların numaraları (kaldırdığı ya da yerini alan kanun dâhil) ve adın bugünkü sahibi. */
const BILINENLER: ReadonlyMap<string, { nolar: ReadonlySet<string>; sahibi: string | null }> = (() => {
  const harita = new Map<string, { nolar: Set<string>; sahibi: string | null }>();
  const ekle = (ad: string, nolar: readonly (string | undefined)[], sahibi: string | null): void => {
    const anahtar = sozcukleri(ad).join(" ");
    const k = harita.get(anahtar) ?? { nolar: new Set<string>(), sahibi };
    for (const no of nolar) if (no !== undefined) k.nolar.add(no);
    harita.set(anahtar, k);
  };
  for (const { no, ad, digerAdlar = [], digerNolar = [] } of KANUN_ADLARI) {
    // `digerNolar` kısaltması ortak kanunları da taşır (TMK: 3713): adı ortak olanlar yalnız numarasız satırda ondan okunur.
    for (const a of [ad, ...digerAdlar]) ekle(a, no === null ? digerNolar : [no, ONCEKI_KANUNLAR.get(no)?.no], no);
  }
  for (const [no, eski] of ONCEKI_KANUNLAR) ekle(eski.ad, [eski.no, no], null);
  return harita;
})();

/**
 * Atıfta yazan ad (`yazilan`) `no` sayılı kanunun kaynaktaki adlarının (`adlar`; numarayı birden çok kanun taşıyabilir) hiçbiriyle uyuşmuyorsa sonuç doludur. `sahibi`: adın tablodaki kanununun numarası, bilinmiyorsa `null`.
 * Uyuşuyorsa ya da kuşkuluysa `null`.
 */
export function adUyusmazligi(yazilan: string, no: string, adlar: readonly string[]): { sahibi: string | null } | null {
  const y = sozcukleri(yazilan);
  if (adlar.length === 0 || y.every((s) => ORTAK_SOZCUK.has(s))) return null;
  const bilinen = BILINENLER.get(y.join(" "));
  if (bilinen?.nolar.has(no) === true) return null;
  const kaynaktakiler = adlar.map(sozcukleri);
  if (kaynaktakiler.some((k) => y.every((s) => k.some((x) => sozcukUyar(s, x))))) return null; // eksik ad
  if (bilinen !== undefined) return { sahibi: bilinen.sahibi };
  return kaynaktakiler.some((k) => y.some((s) => !ORTAK_SOZCUK.has(s) && k.some((x) => sozcukUyar(s, x)))) ? null : { sahibi: null };
}
