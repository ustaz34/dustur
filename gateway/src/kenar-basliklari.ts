// Kanun maddesinin kenar başlığı, üst başlıklarıyla (`Kira bedeli / Belirlenmesi`): konu aramasında önerilen maddenin yanına yazılır. Veri kanun metninden betikle üretilir (`scripts/kenar-basliklari.mjs`) ve yerel tohumun
// gününü taşır: sonradan değişen maddenin başlığı eski kalabilir. D1 okumaz.

import { gomuluJson } from "./gomulu-json";
import json from "./uretilen/kenar-basliklari.json?raw";

/** `b`: madde numarasıyla (`344`, `ek_2`, `179_b`) başlık; `y`: hükmü kalmamış maddeler. */
type Kanun = { readonly b: Readonly<Record<string, string>>; readonly y?: readonly string[] };

const KIMLIK_ONEKI = "bedesten_mevzuat:";
const veri = gomuluJson<{ kanunlar: Readonly<Record<string, Kanun>> }>(json);

/** Künye kimliğinin (`bedesten_mevzuat:103273`) kanunu. Kanun numarası anahtar değildir: aynı numarayı iki kanun taşıyabilir. */
function kanunu(kunyeKimligi: string): Kanun | undefined {
  if (!kunyeKimligi.startsWith(KIMLIK_ONEKI)) return undefined;
  const { kanunlar } = veri();
  const id = kunyeKimligi.slice(KIMLIK_ONEKI.length);
  return Object.hasOwn(kanunlar, id) ? kanunlar[id] : undefined;
}

/** Maddenin kenar başlığı (en çok 60 karakter); başlığı yoksa, hükmü kalmamışsa ya da kanun bilinmiyorsa `null`. */
export function kenarBasligi(kunyeKimligi: string, maddeNo: string): string | null {
  const b = kanunu(kunyeKimligi)?.b;
  return b !== undefined && Object.hasOwn(b, maddeNo) ? b[maddeNo]! : null;
}

/** Maddenin yerinde yalnız değişiklik notu mu var (`(Mülga: … md.)`)? Bilinmeyen kanun ve madde için `false`. */
export const hukmuKalmamis = (kunyeKimligi: string, maddeNo: string): boolean => kanunu(kunyeKimligi)?.y?.includes(maddeNo) ?? false;
