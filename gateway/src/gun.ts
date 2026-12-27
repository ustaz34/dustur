// Gün ve saat yardımcıları. zod'suzdur: betikten ayrı derlenen modüller de kullanır (`araclar/tarihce-modulu.ts`), `tipler.ts` orada zod'u ikinci kez pakete sokardı.

export const TARIH_KALIBI = /^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;

export function takvimdeVarMi(yyyyAaGg: string): boolean {
  const yil = Number(yyyyAaGg.slice(0, 4));
  const ay = Number(yyyyAaGg.slice(5, 7));
  const gun = Number(yyyyAaGg.slice(8, 10));
  const t = new Date(Date.UTC(yil, ay - 1, gun));
  return t.getUTCFullYear() === yil && t.getUTCMonth() === ay - 1 && t.getUTCDate() === gun;
}

/** `YYYY-AA-GG`, takvimde var olan bir gün (`tipler.ts` `Tarih` ile aynı ölçüt). */
export const gunMu = (s: unknown): s is string => typeof s === "string" && TARIH_KALIBI.test(s) && takvimdeVarMi(s);

/** `a`dan `b`ye kaç gün. */
export const gunFarki = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** `Europe/Istanbul` (UTC+3; Türkiye'de yaz saati uygulaması yoktur), `+03:00` ekli ISO 8601 (milisaniyeli). */
export function istanbulZamani(simdi: Date | number = new Date()): string {
  const ms = typeof simdi === "number" ? simdi : simdi.getTime();
  return new Date(ms + 3 * 3_600_000).toISOString().replace("Z", "+03:00");
}
