// Uyum araçlarının ve projede çalışan betiklerin sabit metinlerinde geçmeyecek sözler (uyum ikinci tur planı, Global Constraints). Yalnız test yardımcısıdır: kural metnine ve kanun alıntısına uygulanmaz.

import { trKucuk } from "../../src/turkce";

/** Küçük harfe çevrilmiş (`trKucuk`) metinde aranır. «geçtiği» ve «vazgeçti» yasak değildir. */
export const UYUM_YASAK_SOZLERI: RegExp[] = [/uygundur/g, /uyumlu/g, /temiz/g, /(?<!\p{L})geçti(?!ğ)/gu, /sorun yok/g, /yükümlülük yok/g, /değişmedi/g];

/** Metinde geçen yasak sözler; yoksa boş dizi. */
export function uyumYasakSozBul(metin: string): string[] {
  const kucuk = trKucuk(metin);
  return UYUM_YASAK_SOZLERI.flatMap((kalip) => [...kucuk.matchAll(kalip)].map((m) => m[0]));
}
