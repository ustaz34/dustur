// Gün aritmetiği. Gün, `YYYY-AA-GG` dizgesidir; hesap yalnız UTC gün sayısıyla yapılır.
//
// Yerel saat hiçbir yerde kullanılmaz: `new Date(yıl, ay, gün)` ya da `getDate()` UTC'nin doğusunda ve batısında bir gün şaşar. Takvimde olmayan gün (`2026-02-30`)
// sonraki aya kaydırılmaz, `RangeError` verir: sessiz kayma geç tarih demektir.

import type { Gun } from "./tipler";

const GUN_MS = 86_400_000;
const GUN_ADLARI = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"] as const;

const yaz = (ms: number): Gun => new Date(ms).toISOString().slice(0, 10);

function coz(g: Gun): { ms: number; yil: number; ay: number; gun: number } {
  const [, yil, ay, gun] = (/^(\d{4})-(\d\d)-(\d\d)$/u.exec(g) ?? []).map(Number);
  if (yil === undefined || ay === undefined || gun === undefined) throw new RangeError(`gün YYYY-AA-GG biçiminde değil: ${g}`);
  const ms = Date.UTC(yil, ay - 1, gun);
  if (yaz(ms) !== g) throw new RangeError(`takvimde olmayan gün: ${g}`);
  return { ms, yil, ay, gun };
}

export const gunEkle = (g: Gun, n: number): Gun => yaz(coz(g).ms + n * GUN_MS);

/** `n` ay sonraki aynı gün; o ayda yoksa ayın son günü. */
export function ayEkle(g: Gun, n: number): Gun {
  const { yil, ay, gun } = coz(g);
  const ayinSonGunu = new Date(Date.UTC(yil, ay + n, 0)).getUTCDate();
  return yaz(Date.UTC(yil, ay - 1 + n, Math.min(gun, ayinSonGunu)));
}

/** 0 pazar … 6 cumartesi. */
export const haftaGunu = (g: Gun): number => new Date(coz(g).ms).getUTCDay();

export const gunAdi = (g: Gun): string => GUN_ADLARI[haftaGunu(g)]!;
