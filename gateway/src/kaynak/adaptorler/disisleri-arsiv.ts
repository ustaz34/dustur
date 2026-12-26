// Türkiye'nin kurucu antlaşmaları (`sources/disisleri_arsiv.yaml`), `resmi_veri` aracının kaynağı: ortak uyarlayıcı `liste-belge.ts`. Yalnız künye verilir (`metin: yok`: dosyalar tarama). Buradaki tek fark: metnin dili
// belgenin adından ayrı alana alınır.

import { manifestler } from "../../manifestler";
import { veriAyari } from "../../resmi-veri/kaynaklar";
import { veriKunyesi, veriListesiAdaptoru } from "./liste-belge";

const KAYNAK = "disisleri_arsiv";
const DIL = "\\p{Lu}\\p{Ll}*[cç][ae]";
/** Adın sonundaki dil: `- Fransızca`, `– Fransızca, Arapça`, `– Türkçe-Fransızca Matbu`. Ardındaki söz (`Protokol`, `Matbu`) aynı adlı belgeleri ayırır, adda kalır. */
const DIL_EKI = new RegExp(`\\s[-–]\\s(${DIL}(?:(?:-|, | ve )${DIL})*)(?: (\\p{L}.{0,60}))?$`, "u");

export const disisleriArsivAdaptoru = veriListesiAdaptoru(KAYNAK, manifestler, {
  kunye: (s, ayar) => {
    const [ek, dil, kalan] = DIL_EKI.exec(s.metin) ?? [];
    const metin = ek === undefined ? s.metin : s.metin.slice(0, -ek.length) + (kalan === undefined ? "" : ` – ${kalan}`);
    const kunye = veriKunyesi(KAYNAK, ayar, veriAyari(KAYNAK, manifestler)!, { ...s, metin });
    return kunye === null || dil === undefined ? kunye : { ...kunye, bilgi: { ...kunye.bilgi, dil } };
  },
});
