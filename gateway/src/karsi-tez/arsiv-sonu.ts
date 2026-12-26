// `karar_ara`nın arşiv sonu notu. Ayrı dosyadadır: `aday.ts` `federasyon.ts`i içe aktarır, o da bunu ancak not gerekince yükler.

import type { ArsivBaglami } from "../arsiv/baglam";
import { butceyle } from "../arsiv/karar-kolu";
import { daireCoz } from "../daire-normal";
import type { KararAraGirdisi } from "../federasyon";
import { VARSAYILAN_ALANLAR } from "../karar-sabitleri";
import { YANIT_OKUMA_MS } from "../kaynak-onbellek";
import { MAHKEMELER, sogukSonTarih } from "./aday";

/**
 * Boş dönen soru arşivin sınır gününden (`sogukSonTarih`) sonrasını da kapsıyorsa o gün yazılır: 0 sonuç «karar yok» diye okunmasın (Danıştay arşivinde 2026 çok seyrektir). Süresinde okunamayan gün yazılmaz.
 */
export async function arsivSonuNotu(ab: ArsivBaglami, { daire, alan, mahkeme_duzeyi, tarih_bit }: KararAraGirdisi): Promise<string[]> {
  if (tarih_bit === undefined || mahkeme_duzeyi?.includes("yuksek_yargi") === false) return [];
  const daireAlani = daireCoz(daire ?? "")?.alan;
  const alanlar: readonly string[] = daireAlani === undefined ? (alan ?? VARSAYILAN_ALANLAR) : [daireAlani];
  const gunler: string[] = [];
  for (const m of ["yargitay", "danistay"] as const) {
    if (!alanlar.some((a) => (a === "idare") === (m === "danistay"))) continue;
    const son = await butceyle(ab, () => sogukSonTarih(ab, m), YANIT_OKUMA_MS, () => null).catch(() => null);
    if (son !== null && son.sinir < tarih_bit) gunler.push(`${MAHKEMELER[m]} kararları ${son.sinir}`);
  }
  return gunler.length === 0 ? [] : [`arsiv_sonu: arşivde ${gunler.join(", ")} gününe kadar; sonrası için 0 sonuç kesin değildir`];
}
