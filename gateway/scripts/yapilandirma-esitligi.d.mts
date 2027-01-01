export const VARSAYILAN_CIFTLER: readonly (readonly [string, string])[];
export function jsoncCoz(metin: string): Record<string, unknown> | null;
export function baglamalar(ayar: Record<string, unknown>): { adlar: string[]; cronSayisi: number };
export function cronSabitleri(): Record<string, string>;
export function karsilastir(
  ana: Record<string, unknown>,
  yerel: Record<string, unknown>,
): { eksik: string[]; fazla: string[]; cronEksik: number; cronFarkli: boolean; ortamFarkli: boolean; anaSayisi: number; yerelSayisi: number };
export function ciftiDenetle(anaYol: string, yerelYol: string, secenek?: { siki?: boolean }): { satirlar: string[]; kod: number };
