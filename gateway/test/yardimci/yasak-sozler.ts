// Araç açıklamasında ve çıktısının sabit metinlerinde geçmeyecek sözler (tasarım 2026-12-23 §2 ve K7). Yalnız test yardımcısıdır: kaynaktan alıntılanan metne (hüküm özeti, not, madde) uygulanmaz.

import { trKucuk } from "../../src/turkce";

/**
 * Küçük harfe çevrilmiş (`trKucuk`) metinde aranır. «genelde … buluyor» cümle sonunda kesilir, kısaltma noktasında (`m. 352`) kesilmez.
 * Çıplak «kesin» («kesin hüküm») ve «değişiklik yok» («… demek değildir») yasak değildir.
 * Olumsuz meşru cümleler de yasaktır («… eğilimini göstermez», «karşı karar yok demek değildir»): başka sözle yazın.
 */
export const YASAK_SOZLER: RegExp[] = [
  /çeliş(?:iyor|ir|mekte|kili)/g,
  /dayan(?:ıyor|ır|makta)/g,
  /değişme(?:di|miş)/g,
  /genel(?:de|likle)(?:[^.!?\n]|(?<=(?:^|\s)\p{L}{1,3})\.)*bul(?:uyor|ur|unuyor)/gu,
  /karşı karar (?:yok|bulunm)/g,
  /eğilim/g,
  /kesin(?:dir|likle)/g,
  /her zaman/g,
];

/** Metinde geçen yasak sözler; yoksa boş dizi. */
export function yasakSozBul(metin: string): string[] {
  const kucuk = trKucuk(metin);
  return YASAK_SOZLER.flatMap((kalip) => [...kucuk.matchAll(kalip)].map((m) => m[0]));
}
