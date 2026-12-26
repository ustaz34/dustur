// Ceza infaz ve denetimli serbestlik istatistikleri (`sources/cte_istatistik.yaml`), `resmi_veri` aracının kaynağı: ortak uyarlayıcı `liste-belge.ts`. Yalnız künye verilir (`metin: yok`; nedeni manifestte).
// Buradaki tek fark: bağlantı belgeyi adlandırmıyorsa ad dosya adından okunur.

import { manifestler } from "../../manifestler";
import { veriAyari } from "../../resmi-veri/kaynaklar";
import { adDegilMi, dosyaAdi, veriKunyesi, veriListesiAdaptoru } from "./liste-belge";

const KAYNAK = "cte_istatistik";
/** Dosya adının başındaki yükleme anı. */
const DAMGA = /^[0-9]{17}/;
/** `1- Ceza …`: sayfadaki sıra, adın parçası değildir. */
const SIRA = /^[0-9]{1,2}[-.)]\s+/;

export const cteIstatistikAdaptoru = veriListesiAdaptoru(KAYNAK, manifestler, {
  kunye: (s, ayar) => {
    const ad = adDegilMi(s.metin) ? dosyaAdi(s.adres).replace(/\.pdf$/i, "").replace(DAMGA, "").replaceAll("_", " ") : s.metin;
    return veriKunyesi(KAYNAK, ayar, veriAyari(KAYNAK, manifestler)!, { ...s, metin: ad.trim().replace(SIRA, "").normalize("NFC") });
  },
});
