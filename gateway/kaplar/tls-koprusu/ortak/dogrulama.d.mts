// `dogrulama.mjs` tip bildirimi (testler ve köprü Worker'ı için).

export const IZINLI_HOSTLAR: readonly string[];
export const TLS_1_2_HOSTLARI: readonly string[];
export const ISTEK_GOVDE_AZAMI_BAYT: number;
export const URL_AZAMI_KARAKTER: number;
export const UA_AZAMI_KARAKTER: number;
export const GOVDE_AZAMI_BAYT: number;
export const HATA_GOVDE_AZAMI_BAYT: number;
export const UA_ONEKI: string;
export const ISTEK_BASLIKLARI: readonly string[];
export const YANIT_BASLIKLARI: readonly string[];
export const HATA_DURUMLARI: Readonly<Record<string, number>>;
export const ISINMA_PENCERESI_MS: number;

export function isinmaHatasiMi(hata: unknown, baslatildiMs: number | undefined, simdiMs: number): boolean;

export function hataGovdesi(hata: string, ayrinti?: string | null): { durum: number; govde: { hata: string; ayrinti: string | null } };

export type IstekDogrulama =
  | { tamam: true; url: URL; ua: string; basliklar: Record<string, string> }
  | { tamam: false; hata: string; ayrinti: string };

export function istekDogrula(ham: unknown, izinliHostlar?: readonly string[]): IstekDogrulama;

export function yanitBasliklari(
  girdi: Iterable<[string, string | string[] | undefined]> | Record<string, string | string[] | undefined>,
): Record<string, string>;
