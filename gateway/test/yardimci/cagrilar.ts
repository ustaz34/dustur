// Ajana verilen metinlerdeki (`src/yonerge.ts`, `yetenekler/<ad>/SKILL.md`) örnek araç çağrılarını ayrıştırır: `arac(alan:"değer",…)`.

type Json = any;
export type Cagri = { ad: string; ham: string; girdi: Record<string, Json> };

export const DIZGE = /"(?:[^"\\]|\\.)*"/g;

/** `bas`tan başlayan argüman listesinin kapanış ayracının yeri; dizgelerin içindeki ayraçlar sayılmaz. */
function kapanis(metin: string, bas: number): number {
  let derinlik = 1;
  for (const m of metin.slice(bas).matchAll(/"(?:[^"\\]|\\.)*"|[()]/g)) {
    if (m[0] === "(") derinlik += 1;
    if (m[0] === ")") derinlik -= 1;
    if (derinlik === 0) return bas + m.index;
  }
  throw new Error(`kapanmayan çağrı: ${metin.slice(bas, bas + 60)}`);
}

/** Metindeki `ad(alan: değer, …)` çağrıları, metin sırasıyla. Değerler JSON'dur; dizge dışında bırakılmış bir yer tutucu (`{…}`) ayrıştırılamaz ve hata fırlatır. */
export function cagrilar(metin: string): Cagri[] {
  const bulunan: Cagri[] = [];
  const baslangic = /([a-z0-9_]+)\(/g;
  for (let m = baslangic.exec(metin); m !== null; m = baslangic.exec(metin)) {
    const bas = m.index + m[0].length;
    const son = kapanis(metin, bas);
    const ham = metin.slice(bas, son);
    const govde = ham.replace(/"(?:[^"\\]|\\.)*"|([a-z_][a-z0-9_]*)\s*:/g, (parca: string, alan?: string) => (alan === undefined ? parca : `"${alan}":`));
    bulunan.push({ ad: m[1]!, ham: `${m[1]}(${ham})`, girdi: JSON.parse(`{${govde}}`) as Record<string, Json> });
    baslangic.lastIndex = son;
  }
  return bulunan;
}
