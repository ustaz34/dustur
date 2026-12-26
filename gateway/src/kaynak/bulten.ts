// Bültenin tek biçimi (Tur 13, plan P7): her bölüm `## <başlık>` satırıyla başlar, gövde alt satırdan sürer, bölümler arasında boş satır vardır. Bölme kuralı kuruma özeldir ve uyarlayıcıda
// kalır; araç yalnız bu biçimi bilir. Saf modül.
//
// Gövdede `## ` ile başlayan satır `# ` yapılır: belgenin kendi metni bölüm açamaz. Yazan da okuyan da satır başını aynı kuralla (`^`, `m` kipi) bulur.

import { kirp, tekSatir } from "../metin-kesimi";

export type BultenBolumu = { baslik: string; govde: string };

/** `eslesen_bolumler` ögesinin sınırıyla aynıdır (`tipler.ts`). */
export const BOLUM_BASLIK_AZAMI = 300;

function baslikSatiri(baslik: string): string {
  const t = tekSatir(baslik);
  return t.length <= BOLUM_BASLIK_AZAMI ? t : kirp(t, BOLUM_BASLIK_AZAMI - 1); // `kirp` sona "…" ekler
}

/** Bölümler → bülten metni. Başlık tek satıra iner ve en çok `BOLUM_BASLIK_AZAMI` karakterdir; gövdenin iki ucundaki boşluk atılır. */
export function bultenMetni(bolumler: readonly BultenBolumu[]): string {
  return bolumler.map((b) => `## ${baslikSatiri(b.baslik)}\n${b.govde.trim().replace(/^## /gm, "# ")}`).join("\n\n");
}

/** `bultenMetni`nin tersi; `## ` satırı yoksa `[]`. İlk bölümden önceki metin atlanır (`bultenMetni` öyle metin yazmaz). */
export function bultenBolumleri(metin: string): BultenBolumu[] {
  return metin
    .split(/^## /m)
    .slice(1)
    .map((parca) => {
      const son = parca.indexOf("\n");
      return son === -1 ? { baslik: parca.trim(), govde: "" } : { baslik: parca.slice(0, son).trim(), govde: parca.slice(son + 1).trim() };
    });
}
