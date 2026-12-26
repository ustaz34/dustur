export const KAPI_ANAHTAR_DEGISKENI: string;
export const KAPI_ARALIK_MS: number;
export type Saat = { simdi(): number; bekle(ms: number): Promise<void> };
export const gercekSaat: Saat;
export type Getir = (adres: string, secenek: any) => Promise<Response>;
export type UyumIstegi = { profil: Record<string, unknown> | null; kimlikler: string[] };
export class KapiHatasi extends Error {
  kod: string;
  constructor(kod: string, ek?: string);
}
export function zarfCoz(sonuc: unknown): any;
export function kapiKur(secenek: { adres: string; anahtar: string | undefined; getir?: Getir; saat?: Saat; bitis?: number }): { sor(istek: UyumIstegi): Promise<any> };
