// Site haritasındaki adresler (Tur 18): listesi olmayan ama haritasında her ögenin adresi yazan açık veri siteleri için.

import { gunGecerliMi } from "./saat-tr";

const alan = (kayit: string, ad: string): string => (new RegExp(`<${ad}(?:\\s[^<>]*)?>([^<]*)`, "i").exec(kayit)?.[1] ?? "").trim();

/** `lastmod`un yazdığı gün (`YYYY-AA-GG`); yazmıyorsa ya da takvimde yoksa `null`. */
function yazilanGun(lastmod: string): string | null {
  const e = /^([0-9]{4})-([0-9]{2})-([0-9]{2})(?![0-9])/.exec(lastmod);
  return e !== null && gunGecerliMi(Number(e[1]), Number(e[2]), Number(e[3])) ? e[0] : null;
}

/**
 * Haritanın `kalip`a BÜTÜNÜYLE uyan adresleri, sırayla; `ad` kalıbın ilk grubudur. Ana makine kalıpta yazar: başka sitenin adresi girmez. Aynı ad bir kez, ilk yazılışıyla verilir. `tarih` ögenin değil kaydının son değiştiği gündür.
 * Hiç adres yoksa (harita değil, harita dizini) sonuç boştur; bunun kayma olup olmadığını çağıran söyler.
 */
export function haritaOku(xml: string, kalip: RegExp): { ad: string; tarih: string | null }[] {
  const tam = new RegExp(`^(?:${kalip.source})$`, kalip.flags.replace(/[gy]/g, ""));
  const ogeler = new Map<string, string | null>();
  for (const kayit of xml.replace(/<!\[CDATA\[|\]\]>/g, "").split(/<url(?=[\s>])/i).slice(1)) {
    const ad = tam.exec(alan(kayit, "loc").replaceAll("&amp;", "&"))?.[1];
    if (ad !== undefined && !ogeler.has(ad)) ogeler.set(ad, yazilanGun(alan(kayit, "lastmod")));
  }
  return [...ogeler].map(([ad, tarih]) => ({ ad, tarih }));
}
