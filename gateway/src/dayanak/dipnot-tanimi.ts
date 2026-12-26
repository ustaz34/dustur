// Dipnot tanımları: kanunun dipnotlarından maddenin kendi tanımları (kurallar `madde-oku.ts` başında). D1'e ve zod'a dokunmaz: ayrı derlenen geçmiş modülü de kullanır.

import { dipnotlariBul } from "../araclar/dipnot";
import { trKucuk } from "../turkce";

/** Tanım maddeyi değil, üstündeki başlığı anlatıyor: `bu bölüm başlığı … iken`, `Onikinci Babın başlığı`, `Bu üst başlık`. Türkçe küçültülmüş metinde aranır. */
const UST_BASLIK = /(?<!\p{L})(?:bölüm|kısım|kısm|kitap|kitab|ayırım|fasıl|fasl|bap|bab|üst)\p{L}*\s[^]{0,120}?başlı/u;
const BU_MADDE = /bu madde|maddenin/u;

export const IM = /\[([1-9][0-9]{0,2})\]/g;

/** Dipnot numarası → `[n] tanım`. İki ayrı tanımı olan numara alınmaz (`dipnotlariBul`). */
export function tanimlariCoz(kaynak: string): Map<number, string> {
  // `dipnotlariBul` tanımı, imi metinde önce geçen satırda tanır: numaralar başa im olarak yazılır.
  const nolar = new Set([...kaynak.matchAll(/^\[([1-9][0-9]{0,2})\]/gm)].map((m) => m[1]));
  if (nolar.size === 0) return new Map();
  const imler = `im ${[...nolar].map((no) => `[${no}]`).join(" ")}`;
  return new Map(dipnotlariBul(imler, `${imler}\n${kaynak}`).dipnotlar.map((d) => [d.no, `[${d.no}] ${d.metin}`]));
}

function ustBaslikMi(tanim: string): boolean {
  const t = trKucuk(tanim);
  return UST_BASLIK.test(t) && !BU_MADDE.test(t);
}

/**
 * Maddenin imlerinin tanımları, artan sırada (`dipnotlariBul` öyle bekler); yalnız üst başlığı anlatan tanım alınmaz. `govde`: maddenin kendi başlığının yeri.
 */
export function maddeTanimlari(metin: string, govde: number, tanimlar: ReadonlyMap<number, string>): { satirlar: string[]; eksik: number[] } {
  const yerler = [...metin.matchAll(IM)].map((m) => [Number(m[1]), m.index] as const);
  const satirlar: string[] = [];
  const eksik: number[] = [];
  for (const no of [...new Set(yerler.map(([n]) => n))].sort((a, b) => a - b)) {
    const tanim = tanimlar.get(no);
    if (tanim === undefined) eksik.push(no);
    else if (yerler.some(([n, yer]) => n === no && yer >= govde) || !ustBaslikMi(tanim)) satirlar.push(tanim);
  }
  return { satirlar, eksik };
}

/** Canlı metnin dipnot bloğunun başı. */
export const BLOK_BASI = /(?:^|\n)(?=\[1\] )/;
