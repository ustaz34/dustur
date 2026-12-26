// Deneme takvimi: §4.4'ün sabit günleri ve 2017–2028 dini bayramlarının ilk günleri.
//
// Bayram günleri Umm el-Kura hesabıdır; RESMÎ DEĞİLDİR ve Türkiye'de ilan edilen günden sapabilir. Yalnız test verisidir: `sureler/` altına ve üretilen kataloğa girmez (plan, Kapı 1).

import type { Gun, Takvim } from "../../src/hesap/tipler";

/** 2429 m.1 ve m.2'deki sabit günler. Hafta sonu burada yazmaz; `gunTuru` kendisi bilir. */
export const SABIT_GUNLER: Takvim["sabit"] = [
  { ay_gun: "01-01", tur: "tatil" },
  { ay_gun: "04-23", tur: "tatil" },
  { ay_gun: "05-01", tur: "tatil" },
  { ay_gun: "05-19", tur: "tatil" },
  { ay_gun: "07-15", tur: "tatil" },
  { ay_gun: "08-30", tur: "tatil" },
  { ay_gun: "10-28", tur: "yarim" },
  { ay_gun: "10-29", tur: "tatil" },
];

const BAYRAMLAR: Record<string, { ramazan: Gun; kurban: Gun }> = {
  "2017": { ramazan: "2017-06-25", kurban: "2017-09-01" },
  "2018": { ramazan: "2018-06-15", kurban: "2018-08-21" },
  "2019": { ramazan: "2019-06-04", kurban: "2019-08-11" },
  "2020": { ramazan: "2020-05-24", kurban: "2020-07-31" },
  "2021": { ramazan: "2021-05-13", kurban: "2021-07-20" },
  "2022": { ramazan: "2022-05-02", kurban: "2022-07-09" },
  "2023": { ramazan: "2023-04-21", kurban: "2023-06-28" },
  "2024": { ramazan: "2024-04-10", kurban: "2024-06-16" },
  "2025": { ramazan: "2025-03-30", kurban: "2025-06-06" },
  "2026": { ramazan: "2026-03-20", kurban: "2026-05-27" },
  "2027": { ramazan: "2027-03-09", kurban: "2027-05-16" },
  "2028": { ramazan: "2028-02-26", kurban: "2028-05-05" },
};

const KAYNAK = "deneme verisi (Umm el-Kura hesabı, resmî değildir)";

/** Bütün yıllar (2017–2028). */
export const denemeTakvimi: Takvim = { sabit: SABIT_GUNLER, dini: BAYRAMLAR, kaynak: KAYNAK, alinma_tarihi: null };

/** Aynı takvim, yalnız verilen yılların bayram listesiyle. */
export const yalnizYillar = (...yillar: number[]): Takvim => ({
  ...denemeTakvimi,
  dini: Object.fromEntries(Object.entries(BAYRAMLAR).filter(([yil]) => yillar.includes(Number(yil)))),
});
