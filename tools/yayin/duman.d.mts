export const SURE_AZAMI_MS: number;
export const CAGRILAR: readonly {
  readonly arac: string;
  readonly girdi: Readonly<Record<string, unknown>>;
  readonly durumlar: readonly string[];
  readonly yer: "icerik" | "zarf";
  readonly gecmeli: string;
}[];
export function dumanKos(secenek: { adres?: string; anahtar?: string; yaz?: (satir: string) => void; sureMs?: number; bekleMs?: number }): Promise<number>;
