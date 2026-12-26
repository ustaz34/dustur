// Türkiye–AB ortaklık belgeleri (`sources/ab_baskanligi.yaml`), `resmi_veri` aracının kaynağı: ortak uyarlayıcı `liste-belge.ts`. Buradaki farklar: bozuk kodlanmış metin onarılır, İngilizce belge tanınır, dosya adı başlıktan
// başka karar numarası yazıyorsa künyeye eklenir.

import { manifestler } from "../../manifestler";
import { ayriNumara, DOSYA_NUMARASI, HARF_UYARISI, veriAyari } from "../../resmi-veri/kaynaklar";
import { macRomanOnar } from "../bozuk-kodlama";
import { duzMetin, veriKunyesi, veriListesiAdaptoru } from "./liste-belge";

const KAYNAK = "ab_baskanligi";
/** Sayfa her adın önüne `·` koyar. */
const MADDE_IMI = /^[·•\s]+/;
const INGILIZCE_DOSYA = /_eng?\.pdf$/i;
/** Dosya adı söylemiyorsa başlığın kendisi: `Customs Union Action Plan`. */
const INGILIZCE_BASLIK = /(?<!\p{L})(?:the|of|union|council)(?!\p{L})/iu;
/** `1964_1_64_okk_tr.pdf`, `2001_1_2001_sayili_okk_eng.pdf`: Ortaklık Konseyi kararının numarası. ÖLÇÜLDÜ (24 Aralık 2026): numaralı 58 belgenin 57'sinde başlıktakiyle aynı; başlığı «1/76» olanın dosyası `2_76`. */
const DOSYADAKI_NUMARA = /[/_]([0-9]{1,3})_((?:19|20)?[0-9]{2})_(?:sayili_)?okk/i;

export const abBaskanligiAdaptoru = veriListesiAdaptoru(KAYNAK, manifestler, {
  kunye: (s, ayar) => {
    const kunye = veriKunyesi(KAYNAK, ayar, veriAyari(KAYNAK, manifestler)!, { ...s, metin: s.metin.replace(MADDE_IMI, "") });
    if (kunye === null) return null;
    const [, sayi, yil] = DOSYADAKI_NUMARA.exec(s.adres) ?? [];
    const baska = sayi === undefined || yil === undefined ? null : ayriNumara(kunye.baslik, sayi, yil);
    const ingilizce = INGILIZCE_DOSYA.test(s.adres) || INGILIZCE_BASLIK.test(kunye.baslik);
    return { ...kunye, bilgi: { ...kunye.bilgi, ...(ingilizce ? { dil: "İngilizce" } : {}), ...(baska === null ? {} : { [DOSYA_NUMARASI]: baska }) } };
  },
  isle: (metin) => {
    const s = macRomanOnar(metin);
    return { metin: duzMetin(s.metin), uyarilar: s.kalan === 0 ? [] : [HARF_UYARISI] };
  },
});
