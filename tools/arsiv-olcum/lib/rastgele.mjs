// Tohumlu, yinelenebilir rastgelelik (mulberry32). Örneklemin tamamı sabit tohumdan türer.
export const TOHUM = 20261220;
export function rastgele(tohum = TOHUM) {
  let a = tohum >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Fisher–Yates; `n` elemanlık rastgele alt küme (indeks dizisi, sıralı). */
export function altKume(uzunluk, n, rnd) {
  const idx = Array.from({ length: uzunluk }, (_, i) => i);
  const k = Math.min(n, uzunluk);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rnd() * (uzunluk - i));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, k).sort((a, b) => a - b);
}
export function karistir(dizi, rnd) {
  const a = dizi.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
