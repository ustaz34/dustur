// Kanaryanın manifestteki gövdesi → adaptöre sırayla denenecek gövdeler.
//
// `gun: dun` her gün başka bir günü sorar: sabit gün, sonraki günlerin sayfa yapısı değişse de sağlıklı görünürdü. O gün gazete çıkmadıysa (404) ya da yalnız mükerrer çıktıysa geriye doğru bakılır:
// dünden en çok dört gün öncesine, en çok iki ek istekle. Aradaki günler atlanır: dört günlük bayram böyle aşılır. Başka her hata alarmdır, sonraki güne geçilmez.
//
// Geçici hatada çalıştırıcı (`src/kanarya.ts`) kanaryayı bir kez yineler. O zaman gazetesiz olduğu görülen günler yeniden sorulmaz ve ilk denemede giden istekler düşülür: bir kanaryada en çok üç istek.

import { bugun, gunMetni, takvimGunu, takvimTarihi } from "./saat-tr";
import { AdaptorHatasi } from "./hata";

export const DUN = "dun";
/** Dünden kaç gün geriye. */
const GERIYE = [0, 1, 4];

/** `sira`: yeniden denemede, ilk denemenin düştüğü günün sırası (`yinelemeSirasi`). O güne kadar `sira + 1` istek gitmiştir. */
export function kanaryaGovdeleri(govde: Readonly<Record<string, unknown>>, sira?: unknown): Readonly<Record<string, unknown>>[] {
  if (govde["gun"] !== DUN) return [govde];
  const [yil, ay, gun] = bugun().split("-").map(Number) as [number, number, number];
  const govdeler = GERIYE.map((n) => ({ ...govde, gun: gunMetni(...takvimTarihi(takvimGunu(yil, ay, gun) - 1 - n)) }));
  return sira === 0 || sira === 1 ? govdeler.slice(sira, -1) : govdeler;
}

/** Düşen günün sırası; `null`: üç isteğin üçü de gitti, yeniden denenmez. */
export const yinelemeSirasi = (sira: number): number | null => (sira + 1 < GERIYE.length ? sira : null);

/** O gün gazete yok: kaynak sağlamdır, önceki güne bakılır. */
export const oGunYokMu = (hata: unknown): boolean => hata instanceof AdaptorHatasi && (hata.sebep === "http_404" || hata.ayrinti?.startsWith("yalniz_mukerrer_fihristi:") === true);
