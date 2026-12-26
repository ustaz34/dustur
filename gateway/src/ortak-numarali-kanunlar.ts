// Numarasını başka bir kanunla paylaşan kanunlar (`kunye_dogrula`, `mevzuat_getir` ve `mevzuat_ara` için). Yalnız sabit ve saf yardımcı.
//
// Kanun numaraları 1960'ta ve 1961'de baştan başladı: aynı numara iki ayrı kanunu gösterebilir. Kaynak (Bedesten) bazen ikisini de taşır (657, 3201, 4483 …: iki Kanun kaydı döner), bazen
// yalnız birini (aşağıdaki tablo), bazen de birinin Kanun, öbürünün `MULGA` kaydını (6570, bkz. `ilkSozcuk`).

import { KANUN_ADLARI } from "./kanun-adlari";
import { hedefTuruMu, mulgaAsilTuru } from "./mevzuat-turleri";
import type { MevzuatKunye } from "./tipler";
import { slug } from "./tr-uri";

/**
 * Kaynakta iki ayrı Kanun kaydı olan numaralar: biri 1960 öncesi seriden, öbürü güncel seriden (tohum tarandı, 23 Aralık 2026). Küme kapalıdır: eski serinin numaraları 7478'de biter, güncel seri onu geçti.
 * 1960 öncesindeki kanun için `mevzuat_no` ile çağrı önerilmez: önce güncel olanı getirir.
 */
export const KAYNAKTA_ORTAK_NOLAR: ReadonlySet<string> = new Set(["7", "477", "657", "697", "2548", "3201", "3259", "3670", "4325", "4483", "4760", "5368", "5661", "6551"]);

/**
 * Numarasını kaynaktaki bir kanunla paylaşan ama kendisi kaynakta OLMAYAN kanunlar: numara → tarihi. Kaynak değişiklik kanunlarını ve eski kanunların çoğunu taşımaz. Bu numaralarda bulunmayan
 * maddeye "yok", kalkmış maddeye "mülga" denmez: öbür kanunun maddesi olabilir.
 *
 * Yalnız, kaynaktaki kanunun son maddesini aşan bir maddesi bilinen kanunlar buradadır (gerçek atıf "yok" alırdı). Kanıt (tohum tarandı, 22 Aralık 2026): yürürlükteki mevzuatın metinlerinde
 * anılan en büyük maddesi ve anıldığı yer. 6763 ve 7163'te kaynak yalnız eski adaşın kaldırılmış hükümlerini taşır; 6763'ü anan 221 kararın hepsi 2016 tarihli kanunu anlatır.
 */
export const KAYNAKTA_OLMAYAN_ADAS: ReadonlyMap<string, string> = new Map([
  ["210", "4/1/1961"], // m. 16: 6802 m. 65'in notu; kaynaktaki Değerli Kâğıtlar Kanunu'nun son maddesi 8
  ["2566", "4/7/1934"], // m. 12: 6183 m. 116; kaynaktaki (Nakdi Tazminat) 4
  ["2587", "21/1/1982"], // m. 5: 1319 m. 16; kaynaktaki (soyadı verilmesi) 3
  ["3284", "7/5/1986"], // m. 24: 5434 geçici m. 178; kaynaktaki (Maden Hurdaları) 9
  ["4358", "13/1/1943"], // m. 14: 375 sayılı KHK m. 22; kaynaktaki (Vergi Kimlik Numarası) 7
  ["4784", "6/7/1945"], // m. 19: 6245 m. 63; kaynaktaki (Sosyal Sigortalar değişikliği) 3
  ["5602", "16/3/1950"], // Tapulama Kanunu, m. 50: 6245 m. 63; m. 27'yi bir Yargıtay kararı da anar; kaynaktaki (Şans Oyunları) 13
  ["6304", "9/5/2012"], // m. 24: 5978 geçici m. 2; kaynaktaki (Erbaş ve Erlerin Yol Masrafları) 3
  ["6326", "7/3/1954"], // Petrol Kanunu, m. 116: 5535 m. 9; kaynaktaki (Turist Rehberliği) 15
  ["6763", "24/11/2016"], // m. 45: 6100 geçici m. 4; kaynakta yalnız 1956 tarihli kanunun mülga hükümleri
  ["6772", "9/2/2017"], // m. 12: 5910 geçici m. 2; kaynaktaki (İlave Tediye) 8
  ["7163", "18/1/2019"], // m. 11: 5224 m. 5; kaynakta yalnız 1958 tarihli kanunun mülga hükümleri
  ["7338", "14/10/2021"], // m. 60: 5520 m. 32/A; kaynaktaki (Veraset ve İntikal Vergisi) 26
  ["7471", "7/11/2023"], // m. 18: 6754 geçici m. 2; kaynaktaki (TSK Giyecek ve Teçhizatı) 7
]);

/**
 * Numarayı iki kanun mu taşıyor? 6570 tablolarda yoktur (kaynakta öbürünün yalnız kaldırılmış hükümleri var, bkz. `ilkSozcuk`) ve `tr://mulga/6570` araması güncel kanunu göstermez: burada yazılıdır.
 */
const numarasiOrtak = (no: string): boolean => KAYNAKTA_ORTAK_NOLAR.has(no) || KAYNAKTA_OLMAYAN_ADAS.has(no) || no === "6570";

/** Kararların madde sayımını gösteren yanıtın çekincesi (`mevzuat_getir`, `karsi_tez_tara`); numara tek kanununsa `null`. */
export const ortakNumaraSozu = (no: string): string | null => (numarasiOrtak(no) ? `${no} numarasını iki kanun taşıyor, sayım hangisi olduğunu ayırmaz` : null);

/**
 * Kanun adının katlanmış ilk sözcüğü. Aynı numaranın `MULGA` belgesi o numaradaki kanunun mu, başka bir kanunun mu? İlk sözcükler aynıysa onundur: kaynaktaki 63 çiftin 62'sinde aynıdır (adı yanlış
 * yazılmış kayıtlarda da), yalnız 6570'te farklıdır (bugün İstanbul Tahkim Merkezi Kanunu, belgesi 1955'in Gayrimenkul Kiraları Kanunu'nun).
 */
export const ilkSozcuk = (k: Pick<MevzuatKunye, "ad">): string | undefined => slug(k.ad).split("-")[0];

// --- yayım yılı ve adaş uyarısı (`mevzuat_ara`) ---------------------------------------------------------------------------------
// `7/3/1954 tarihli ve 6326 sayılı Kanun`: numarası tutan belge aranan kanun olmayabilir. Ad yazılmamışsa ayırt eden tek şey tarihtir.

/** Ölçülmüş (Resmî Gazete sayısı, yıl) çiftleri; arası doğrusal okunur. Kaynak çoğu kanunun yayım tarihini vermez, sayısını verir. İkisini de verdiği 216 kayıtta en büyük sapma 0,26 yıl (23 Aralık 2026). */
const SAYININ_YILI: readonly (readonly [sayi: number, yil: number])[] = [
  [622, 1927.5], [1532, 1930.49], [3329, 1936.45], [7469, 1950.24], [10139, 1959.13], [11766, 1964.57], [13943, 1971.67],
  [17207, 1981], [18761, 1985.39], [22355, 1995.56], [25088, 2003.31], [27905, 2011.28], [30354, 2018.18], [33373, 2026.71],
];

/** Yayım yılı, ondalıklı (`2000.12`); tarihi yoksa Resmî Gazete sayısından. İkisi de okunamıyorsa `null`. */
export function yayimYili({ rg_tarihi, rg_sayisi }: Pick<MevzuatKunye, "rg_tarihi" | "rg_sayisi">): number | null {
  const tarih = /^([0-9]{4})-([0-9]{2})/u.exec(rg_tarihi ?? "");
  if (tarih !== null) return Number(tarih[1]) + (Number(tarih[2]) - 0.5) / 12;
  const sayi = Number(/^[0-9]{1,5}(?![0-9])/u.exec(rg_sayisi ?? "")?.[0] ?? 0); // `24335 (Mükerrer)`
  if (sayi === 0) return null;
  const i = SAYININ_YILI.findIndex(([s]) => sayi <= s);
  const ust = i < 0 ? SAYININ_YILI.length - 1 : Math.max(i, 1);
  const [[s1, y1], [s2, y2]] = [SAYININ_YILI[ust - 1]!, SAYININ_YILI[ust]!];
  return y1 + ((sayi - s1) * (y2 - y1)) / (s2 - s1);
}

/** İfadedeki yıl belgeninki mi? Kabul ile yayım arasında yıl dönebilir. */
const yiliTutuyor = (k: MevzuatKunye, yil: number): boolean | null => {
  const y = yayimYili(k);
  return y === null ? null : Math.abs(Math.floor(y) - yil) <= 1;
};
const kanunMu = (k: MevzuatKunye): boolean => hedefTuruMu(k.tur, "kanun");

/** Notlarda anılan belge adı, en çok 160 karakter. */
export const kisaAd = (ad: string): string => ([...ad].length > 160 ? `${[...ad].slice(0, 159).join("")}…` : ad);

/** Aynı numaralı kanunları kendi aralarında sıralar: ifadedeki yılı tutan, sonra güncel seriden olan önce (eski serinin `tr_uri`si yoktur). Öbür türlerin yeri değişmez. */
export function kanunSirasi(ogeler: readonly MevzuatKunye[], yil: number | null): MevzuatKunye[] {
  const sira = (k: MevzuatKunye): number => (yil !== null && yiliTutuyor(k, yil) === true ? 0 : 2) + (k.tr_uri === null ? 1 : 0);
  const kanunlar = ogeler.filter(kanunMu).sort((a, b) => sira(a) - sira(b));
  return ogeler.map((k) => (kanunMu(k) ? kanunlar.shift()! : k));
}

/**
 * Adı yazılmadan, numarasıyla (ve varsa tarihiyle) anılan kanun `ogeler`in ilki olmayabilir: neden? `null`: tarih ilk belgenin, ya da numarayı bilinen başka bir kanun taşımıyor. Numara tablodaki (`KANUN_ADLARI`) bir
 * kanununsa tarihsiz anılış odur: `657 sayılı Kanun` herkes için Devlet Memurları Kanunu'dur, 1925 tarihli adaşı değil.
 */
export function adasUyarisi(no: string, ogeler: readonly MevzuatKunye[], yil: number | null): string | null {
  const [ilk, ...oburleri] = ogeler.filter((k) => kanunMu(k) || mulgaAsilTuru(k) === "kanun");
  if (ilk === undefined || ilk !== ogeler[0]) return null;
  const olmayan = KAYNAKTA_OLMAYAN_ADAS.get(no);
  if (yil !== null) {
    const tutuyor = yiliTutuyor(ilk, yil);
    if (tutuyor === true) return null;
    if (olmayan !== undefined && Math.abs(Number(olmayan.slice(-4)) - yil) <= 1) return `${no} sayılı ${olmayan} tarihli kanun kaynakta yok; ${kisaAd(ilk.ad)} aynı numaralı başka bir kanundur`;
    if (tutuyor === false) return `${no} = ${kisaAd(ilk.ad)} ${Math.floor(yayimYili(ilk)!)} yılından, ifadedeki tarih ${yil}; aynı numarayı taşıyan başka bir kanun aranıyor olabilir`;
    if (olmayan !== undefined) return null;
  }
  if (KANUN_ADLARI.some((g) => g.no === no)) return null;
  const adas = oburleri.find((k) => ilkSozcuk(k) !== ilkSozcuk(ilk));
  if (adas !== undefined) return `${no} numarasını birden çok kanun taşıyor (${kisaAd(ilk.ad)}; ${kisaAd(adas.ad)}), ifade hangisi olduğunu söylemiyor`;
  return olmayan === undefined ? null : `${no} numarasını ${olmayan} tarihli, kaynakta olmayan başka bir kanun da taşıyor; aranan o ise sonuç başka kanundur`;
}
