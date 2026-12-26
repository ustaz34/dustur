// Değişiklik notlarının tarihçeye giren ayrıntısı: değişen yer, iptal kararının sayısı, okunamayan notlar. Notun kendisini `degisiklik-notu.ts` okur. Yalnız ayrı derlenen geçmiş modülü kullanır (`araclar/tarihce-modulu.ts`).

import { trKucuk } from "../turkce";
import { dipnotNotlari, DIPNOT_IMI, GUN, HUKUM_SOZU, IM, kendiMaddesi, kisalt, kucult, metinNotlari, PARCA_SOZU, TIRE, TIRELER, TIRNAK, TUR_SOZU, type Aday, type EkOkuyucu, type NotEki } from "./degisiklik-notu";

/** `E.: 2014/177, K.: 2015/49`, `E:2014/62, K:2014/125`, `Esas 2017/1, Karar 2018/2`. Türkçe küçültülmüş metinde aranır. */
const ESAS_KARAR = /(?<!\p{L})e(?:sas)?[\s.:]{0,4}(?:sayısı[\s:]{0,3})?(\d{4}\/\d{1,4})[^\d]{1,20}?k(?:arar)?[\s.:]{0,4}(?:sayısı[\s:]{0,3})?(\d{4}\/\d{1,4})(?!\d)/u;
function aymOku(k: string): NotEki["aym"] {
  const m = ESAS_KARAR.exec(k);
  return m === null ? null : { esas: m[1]!, karar: m[2]! };
}

/** Tür sözü atılınca parçanın adı kalır: `değişik ikinci fıkra` → `ikinci fıkra`, `ek` → null. */
const YER_DISI = /(?<!\p{L})(?:yeniden düzenle\p{L}*|de[ğg]işi\p{L}*|değiştir\p{L}*|mülga|iptal(?: edilen)?|ek|ile birlikte|rg)(?!\p{L})/gu;
function sozunYeri(soz: string): string | null {
  const y = soz.replace(YER_DISI, " ").replace(/[^\p{L}\p{N}()/,. ]/gu, " ").replace(/\s+/g, " ").trim();
  return y !== "" && (PARCA_SOZU.test(y) || HUKUM_SOZU.test(y)) ? y.slice(0, 80) : null;
}

/** Notun hemen önündeki im, yazıldığı gibi: `(3)`, `a)`. */
function onundekiIm(k: string, ham: string, basSonu: number | null, bas: number): string | null {
  const ilk = Math.max(basSonu !== null && bas >= basSonu ? basSonu : 0, bas - 60);
  const once = k.slice(ilk, bas).replace(DIPNOT_IMI, " ");
  const m = IM.exec(once);
  return m === null ? null : ham.slice(ilk + m.index, ilk + m.index + m[0].length).replace(new RegExp(`^[\\s\\])${TIRELER}]+(?=.)`, "u"), "").trim() || null;
}

/** İki noktalı not yazımı: günü okunamayan (`17/8/1883`, `31/2/2010`) not da sayılır. `(Ek 3 üncü madde …)` değildir. */
const BICIMSIZ_NOT = /^\(\s{0,3}[^():;\d]{0,60}?(?:değişik|mülga|iptal|(?<!\p{L})ek|düzenleme)[^():;\d]{0,40}:\s{0,3}(?:\d|rg|khk)/u;
/** Tarihi yazılmamış değişiklik: `(Mülga)`, `(Değişik ikinci fıkra)`, `(Ek:)`. İçinde gün olan ya da başka kanunu anan ayraç değildir. */
const TARIHSIZ = new RegExp(`^\\(\\s{0,3}(?:(?:son|ilk|\\p{L}{2,9}nc[iıuü])\\s(?:fıkra|cümle|bent|paragraf)\\s)?(?:değişik|mülga|iptal|ek|yeniden düzenleme)(?:\\s(?:son|ilk|\\p{L}{2,9}nc[iıuü]))?(?:\\s(?:fıkra|cümle|bent|paragraf|ibare))?\\s{0,3}(?::[^\\d()]{0,80})?\\)`, "u");

// --- bir ayraçta birden çok işlem (tohumda 22.542 not ayracının 189'unda bir işlem okunmuyordu, 26 Aralık 2026) -----------------------

const MAHKEME_ADI = "ana(?:yasa)?[\\s.]{0,5}mah";
/** İşlemin başı: `Mülga: 31/5/2006`, `Değişik üçüncü cümle: 23/2/2017`, `İptal: Anayasa Mah…`. */
const ISLEM_BASI = `(?:${TUR_SOZU})[^:;()\\d]{0,40}:\\s{0,3}(?:rg|khk|${MAHKEME_ADI}|\\d)`;
const TERS = new RegExp(`^\\(?\\s{0,5}${MAHKEME_ADI}[^()]{0,250}?karar[^()]{0,40}?iptal`, "u");
/** `(8/7/1971 – 1425/7 md. ile gelen … hükmü olup … teselsül ettirilmiştir.; Mülga: …)`: baştaki gün maddenin geldiği kanunundur, değişiklik ondan sonradır. */
const GUNLE_BASLAYAN = new RegExp(`^\\(\\s{0,5}(?:${GUN}|\\d{3,5} sayılı kanun)[^()]{0,400}?${ISLEM_BASI}`, "u");
const ARA = new RegExp(`(?:[.,¸)]|(?<!\\p{L})md\\.?)\\s{0,3}(?=(?:\\p{L}{1,20}\\s{1,2}){0,4}?${ISLEM_BASI})`, "gu");
const ILK_GUN = new RegExp(GUN, "u");
const TUR_BASTA = new RegExp(`^(?:${TUR_SOZU})`, "u");
const duzelt = (ic: string): string => ic.replace(/(mahkemesi[’'‘]?nin);/gu, "$1,").replace(/:\s{0,2}:/g, (x) => `:${" ".repeat(x.length - 1)}`);
function parcala(ic: string): string[] {
  const cikti: string[] = [];
  // `Anayasa Mahkemesi’nin; 10/2/2011 tarihli` ve `Mülga: : 31/5/2006`: ikinci im yazım hatasıdır.
  for (const p of duzelt(ic).split(";")) {
    // İşlem ancak bir günden sonra biter; `4, 5, 6. ncı fıkralar mülga: …`de nokta sıra sayısınındır (6023 m.18).
    const ilkGun = p.search(ILK_GUN);
    let bas = 0;
    for (const m of p.matchAll(ARA)) {
      if (ilkGun < 0 || m.index < ilkGun || (/^\d\./.test(p.slice(m.index - 1, m.index + 1)) && !TUR_BASTA.test(p.slice(m.index + m[0].length)))) continue;
      cikti.push(p.slice(bas, m.index + m[0].length));
      bas = m.index + m[0].length;
    }
    cikti.push(p.slice(bas));
  }
  return cikti;
}
/** İşlem sayılan yazımlar: iptal kararı; tür sözü ve gün; türü tanınmasa da `söz: gün - kanun/madde` (`Yeniden Yürürlük: …`); baştaki `gün - kanun/madde md.;`. */
const ISLEM = new RegExp(
  `(?<!\\p{L})iptal[^:()\\d]{0,40}:\\s{0,3}${MAHKEME_ADI}|${MAHKEME_ADI}[^()]{0,250}?karar[^()]{0,40}?iptal|(?:${TUR_SOZU})[^:;()\\d]{0,60}:\\s{0,3}(?:(?:rg|khk)\\s{0,3}${TIRE}?\\s{0,3})?${GUN}|(?<!kab[uü]l\\s{0,3}):\\s{0,3}${GUN}\\s{0,3}${TIRE}\\s{0,3}(?:khk\\s{0,3}${TIRE}\\s{0,3})?\\d{1,5}\\s?/|^\\s{0,5}${GUN}\\s{0,3}${TIRE}\\s{0,3}\\d{1,5}\\s?/\\s?\\d{1,3}\\s?md\\.?\\s{0,3};`,
  "gu",
);
const beklenen = (ic: string): number => [...duzelt(ic).replace(/\([^()]*\)/g, (x) => " ".repeat(x.length)).matchAll(ISLEM)].length;

/** Değişiklik bildiren ama günü ya da kanunu okunamayan dipnot. */
const FIILLI = /(?:değiştiril|eklen|çıkart?ıl|yürürlükten kaldırıl|iptal edil)miş/u;

export type AyrintiliNot = Aday;
/**
 * Tarihçe için aynı notlar, metindeki sırayla ve tekilleştirilmeden: bir kanun maddenin üç fıkrasını değiştirdiyse üç not döner. `tanimlar`: maddenin dipnot tanımları (`[n]` imi olmadan). `maddeDisi`: metin bir
 * maddenin değil (künye, cetvel); başlık aranmaz. `okunamayan`: değişiklik bildiren ama tarihi okunamayan notlar.
 */
export function ayrintiliNotlar(metin: string, tanimlar: readonly string[], maddeDisi = false): { notlar: AyrintiliNot[]; okunamayan: string[] } {
  const okunamayan: string[] = [];
  const okuyucu: EkOkuyucu = { okunamayan, aym: aymOku, yer: sozunYeri, im: onundekiIm, gomulu: (k, bas) => TERS.test(k.slice(bas, bas + 400)) || GUNLE_BASLAYAN.test(duzelt(k.slice(bas, bas + 600))), parcala, beklenen, ters: (k) => TERS.test(k), kararSayisi: (s) => /^[^\d]{0,15}\d{1,2}\/\d{2,5}\s{1,3}sayılı/u.test(s), tarihsiz: (k, bas) => TARIHSIZ.exec(k.slice(bas, bas + 160))?.[0].length ?? 0, bicimsiz: (k, bas) => BICIMSIZ_NOT.test(k.slice(bas, bas + 60)) };
  const notlar = metinNotlari(maddeDisi ? { ...kucult(metin), basSonu: null } : kendiMaddesi(metin), okuyucu);
  for (const t of tanimlar) {
    const bulunan = dipnotNotlari(t, okuyucu);
    if (bulunan.length === 0 && FIILLI.test(trKucuk(t).replace(TIRNAK, " "))) okunamayan.push(kisalt(t));
    notlar.push(...bulunan);
  }
  return { notlar, okunamayan };
}
