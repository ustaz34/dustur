// Kanarya/bekçi testleri için GERÇEKÇİ sahte arama yanıtları: kaynağın künye türünde (karar, mevzuat, Resmî Gazete kalemi) TAM (bütün künye alanları dolu) öğeler.
//
// Kanarya sağlık ölçütü yanıtın `AramaSonucu` şemasına uymasını ve adaptörün bildirdiği künye alanlarının dolu olmasını ister (`kanarya-sonucu.ts`, `kanarya-alanlari.ts`):
// `{tip: "karar", kimlik: "sentetik:1"}` gibi eksik öğeler artık gerçek bir adaptör çıktısı DEĞİL, biçim kaymasıdır. `kaynak` verilmezse karar künyesi üretilir
// (bedesten/aym/kvkk/yargitay: aynı alan kümesi); `resmi_gazete` ve `mevzuat_gov` kendi künye türündendir (alan kümeleri farklıdır).

import { Kunye, MevzuatKunye, RGKalemi } from "../../src/tipler";

/** Bir yanıtta en çok bu kadar öğe üretilir (kaynakların sayfa tavanı gibi); `toplam` bundan büyük olabilir. */
export const ORNEK_OGE_TAVANI = 25;

/** `kaynak` için tam, geçerli bir künye (`i` ≥ 1: kimlik ve numaralar farklılaşır). */
export function ornekOge(kaynak: string | undefined, i: number): Record<string, unknown> {
  const sira = String(i).padStart(10, "0");
  if (kaynak === "resmi_gazete") {
    const url = `https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-${i}.htm`;
    return RGKalemi.parse({ tip: "rg", kaynak, kimlik: `rg:20261218-${i}`, tarih: "2026-12-18", mukerrer: null, sira: i, baslik: `Sentetik kalem ${i}`, url, bicim: "htm", resmi_link: url, tr_uri: `tr://rg/2026-12-18/${i}` }) as Record<string, unknown>;
  }
  if (kaynak === "mevzuat_gov") {
    const no = String(9000 + i);
    return MevzuatKunye.parse({
      tip: "mevzuat",
      kaynak,
      kimlik: `mevzuat_gov:1.5.${no}`,
      mevzuat_no: no,
      ad: `SENTETİK KANUN ${i}`,
      tur: "1",
      tertip: "5",
      rg_tarihi: "2011-02-04",
      rg_sayisi: "27836",
      resmi_link: `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=${no}&MevzuatTur=1&MevzuatTertip=5`,
      tr_uri: `tr://kanun/${no}`,
    }) as Record<string, unknown>;
  }
  return Kunye.parse({
    tip: "karar",
    kaynak: kaynak ?? "bedesten",
    kimlik: `${kaynak ?? "bedesten"}:${sira}`,
    tur: "YARGITAYKARARI",
    mahkeme: "Yargıtay",
    daire: "9. Hukuk Dairesi",
    esas_no: "2020/1",
    karar_no: "2021/2",
    karar_tarihi: "2025-03-15", // bedesten kanaryasının sorduğu aralıkta
    resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${sira}`,
    tr_uri: "tr://yargitay/9-hukuk-dairesi/2020-1/2021-2",
  }) as Record<string, unknown>;
}

/** `AramaSonucu` biçimli yanıt verisi: `n` öğe (en çok `ORNEK_OGE_TAVANI`), `toplam` (varsayılan `n`), `uyarilar`. */
export function ornekArama(kaynak: string | undefined, n: number, toplam: number = n, uyarilar: string[] = []): { ogeler: Record<string, unknown>[]; toplam: number; uyarilar: string[] } {
  return { ogeler: Array.from({ length: Math.min(n, ORNEK_OGE_TAVANI) }, (_, i) => ornekOge(kaynak, i + 1)), toplam, uyarilar };
}
