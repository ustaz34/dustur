// `tasima.mjs` tip bildirimi.

import type { request } from "node:https";

export const ZAMAN_ASIMI_MS: number;
export const HATA_GOVDE_BEKLEME_MS: number;

export class KopruHatasi extends Error {
  constructor(kod: string, ayrinti?: string | null);
  kod: string;
  ayrinti: string | null;
}

export function hataSinifla(hata: unknown): KopruHatasi;
export function govdeyiCoz(bayt: Buffer, kodlama: string | undefined, azami: number): Buffer;

/** `kesildi`: yalnız kaynağın yarıda kestiği hata yanıtında (≥ 400). */
export type TasimaYaniti = { durum: number; basliklar: Record<string, string | string[] | undefined>; govde: Buffer; kesildi?: true };
export type Tasima = (url: URL, istek: { ua: string; basliklar: Record<string, string> }) => Promise<TasimaYaniti>;

export function httpsTasima(secenek: {
  ca: string[];
  zamanAsimiMs?: number;
  /** Hata yanıtının (≥ 400) gövdesi başlıklardan sonra en çok bu kadar beklenir (toplam süre daha önce dolarsa o geçerlidir). */
  hataGovdeBeklemeMs?: number;
  govdeAzami?: number;
  hataGovdeAzami?: number;
  enDusukTls?: "TLSv1.2" | "TLSv1.3";
  istekFn?: typeof request;
}): Tasima;

export function koprulemeIsle(
  ham: unknown,
  bagimlilik: { tasima: Tasima; izinliHostlar?: readonly string[] },
): Promise<{ durum: number; govde: Record<string, unknown> }>;
