// sema testleri için ortak yardımcılar (test dosyası değildir; vitest yalnız *.test.ts koşar).

import katalog from "../../src/uretilen/kurallar.json";
import { katalogSiniflandirmasi, semaTara, type SemaTaramasi, type Siniflandirma } from "../../src/uyum/sema";

/** Derlenmiş katalogdaki (`kurallar/siniflandirma/*.yaml`) gerçek sözlükler. */
export const SOZLUK: Siniflandirma = katalogSiniflandirmasi(katalog);

/** DDL (ve isteğe bağlı paket listesi) tarar, gerçek sözlükle. */
export const tara = (sema: string, paketler?: string[]): SemaTaramasi => semaTara({ sema, paketler }, SOZLUK);

/** Tek bir sütun adı için: `CREATE TABLE t ("ad" text)` tarar (tırnaklı ad: her adı olduğu gibi verir). */
export const sutunTara = (ad: string): SemaTaramasi => semaTara({ sema: [{ tablo: "t", sutunlar: [{ ad }] }] }, SOZLUK);

export const yerler = (t: SemaTaramasi): string[] => t.isaretler.map((i) => i.yer);
export const siniflar = (t: SemaTaramasi): string[] => t.isaretler.map((i) => i.sinif);

/**
 * `ms` cinsinden en iyi (en küçük) süre. `esikMs`in altına inen ilk ölçümde durur: olağan durumda tek ölçüm yeter, makine yük altındaysa ölçüm `deneme` kez yinelenir (3 deneme yetmiyordu: en ağır
 * girdi boş makinede ~260–360 ms sürer, eşik 500 ms'dir). Fazla deneme gerçek bir gerilemeyi gizlemez: üstel ya da karesel iş her denemede eşiği aşar.
 */
export function enIyiSure(is: () => unknown, esikMs: number, deneme = 10): number {
  let en = Infinity;
  for (let i = 0; i < deneme && en >= esikMs; i++) {
    const t0 = performance.now();
    is();
    en = Math.min(en, performance.now() - t0);
  }
  return en;
}
