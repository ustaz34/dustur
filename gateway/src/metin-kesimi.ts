// Metin kesme yardımcıları (`derinlik.ts` ile `mevzuat-derinlik.ts` ortak kullanır). Saf ve eşzamanlıdır; uzunluklar UTF-16 kod birimidir, vekil çifti hiçbir yerde bölünmez.

import { gorunmezsiz } from "./gorunmez";

const yuksekVekilMi = (kod: number) => kod >= 0xd800 && kod <= 0xdbff;
const dusukVekilMi = (kod: number) => kod >= 0xdc00 && kod <= 0xdfff;

/** `i` konumu bir vekil çiftinin ortasında mı (`metin[i-1]` yüksek, `metin[i]` düşük vekil)? */
export function vekilCiftiOrtasi(metin: string, i: number): boolean {
  return i > 0 && i < metin.length && yuksekVekilMi(metin.charCodeAt(i - 1)) && dusukVekilMi(metin.charCodeAt(i));
}

export function tekSatir(s: string): string {
  return gorunmezsiz(s).replace(/\s+/g, " ").trim();
}

/** En çok `azami` karaktere kırpar (vekil çiftini bölmez); kırpıldıysa sonuna "…" ekler. */
export function kirp(s: string, azami: number): string {
  if (s.length <= azami) return s;
  let son = azami;
  if (vekilCiftiOrtasi(s, son)) son--;
  return `${s.slice(0, son)}…`;
}

/** `n`nin `eslesme` çevresindeki penceresi: en çok `azami` karakter ("…" işaretleri dahil). */
export function pencere(n: string, eslesme: { i: number; uzunluk: number }, azami: number): string {
  const govde = azami - 2; // iki "…" payı
  let bas = Math.max(0, eslesme.i - Math.floor(govde / 2));
  let son = Math.min(n.length, bas + govde);
  bas = Math.max(0, son - govde);
  const yakin = 40; // kenarı bir kelime sınırına çekmek için en çok bu kadar bakılır; eşleşmenin kendisi dışarıda bırakılmaz
  if (bas > 0) {
    const bosluk = n.slice(bas, Math.min(eslesme.i, bas + yakin)).search(/\s/);
    if (bosluk >= 0) bas += bosluk + 1;
    if (vekilCiftiOrtasi(n, bas)) bas++;
  }
  if (son < n.length) {
    const alt = Math.max(eslesme.i + eslesme.uzunluk, son - yakin);
    const bosluk = n.slice(alt, son).search(/\s\S*$/);
    if (bosluk >= 0) son = alt + bosluk;
    if (vekilCiftiOrtasi(n, son)) son--;
  }
  return `${bas > 0 ? "…" : ""}${n.slice(bas, son).trim()}${son < n.length ? "…" : ""}`;
}
