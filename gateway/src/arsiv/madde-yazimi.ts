// Arşivdeki parça numarasının (`gecici_5`, `179_b`) `mevzuat_getir`in `madde` alanındaki yazımı ve numarayla çağrısı başka bir kanunu açacak kanunlar. Saf: D1 okumaz.

import { KAYNAKTA_ORTAK_NOLAR } from "../ortak-numarali-kanunlar";
import type { MevzuatKunye } from "../tipler";
import { guncelKanunTertibiMi } from "./kanun-seri";
import { kanunKunyesiMi } from "./mevzuat-kolu";

/** Baştaki sıfırlar atılmış numara (`"06098"` → `"6098"`). */
export const kanunNoNormal = (no: string): string => no.replace(/^0+(?=[0-9])/, "");

/** Numarasını güncel seriden bir kanunla da paylaşan 1960 öncesi kanun: `mevzuat_no` ile çağrı önce öbürünü getirir, önerilmez. */
export const cagrisiYaniltir = (k: MevzuatKunye): boolean => kanunKunyesiMi(k) && k.tr_uri === null && !guncelKanunTertibiMi(k.tertip) && KAYNAKTA_ORTAK_NOLAR.has(kanunNoNormal(k.mevzuat_no));

const ONEK_YAZIMI: Readonly<Record<string, string>> = { ek: "ek ", gecici: "geçici ", muvakkat: "muvakkat ", mukerrer: "mükerrer ", ek_gecici: "ek geçici " };
/** Parça numarasının (`gecici_5`, `179_b`) `madde` alanındaki yazımı: `geçici 5`, `179/B`. */
export const maddeAlani = (parcaNo: string): string => {
  const [, onek, sayi, harf] = /^(?:([a-z_]+)_)?([0-9]+)(?:_(\p{L}+))?$/u.exec(parcaNo) ?? [];
  return sayi === undefined ? parcaNo : `${onek === undefined ? "" : (ONEK_YAZIMI[onek] ?? "")}${sayi}${harf === undefined ? "" : `/${harf.toLocaleUpperCase("tr")}`}`;
};
