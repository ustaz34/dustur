type Dilim = { paket: string; bas: number; son: number; satir: number };
/** Denemenin `plan.json`u: aralık → adım → paket. */
export type DenemePlani = { paket: string; dilimler: Dilim[]; eksik: boolean }[][][];
export type Aralik = { bas: number; son: number; satir: number };
export type Yuk = { is: "say"; surum: string; bas: number; son: number };
/** `liste`: madde → kararların JSON kayıtları. */
export type Sayimlar = { dagilim: Map<string, number>; genel: Map<string, number>; liste: Map<string, string[]> };
/** `ozet.json`un bakılan alanları. */
export type KanaryaOzeti = { surum: string; bas: number; son: number; kunye_satiri: number; islenen: number; durum: string };
export type KanaryaDosyalari = {
  ozet: KanaryaOzeti;
  genel: string;
  kovalar: { dizin: { surum: string; kova: number; maddeler: Record<string, { d: [number, number]; l: [string | null, string | null, number, number, number][] }> }; bin: Uint8Array }[];
};

export const OKUNAN_KANUNLAR: readonly string[];
export function araliklar(plan: DenemePlani): Aralik[];
export function yukler(plan: DenemePlani): Yuk[];
export function denemeOku(metinler: { dagilim: string; genel: string; liste: string }): Sayimlar;
export function kanaryaOku(surumler: readonly KanaryaDosyalari[]): Sayimlar & { surumler: KanaryaOzeti[] };
export function karsilastir(
  beklenen: readonly Aralik[],
  deneme: Sayimlar,
  kanarya: Sayimlar & { surumler: readonly KanaryaOzeti[] },
): { sorunlar: string[]; karar: number; artan: Record<string, number>; eklenen: Record<string, number> };
export function calistir(argv: readonly string[], yaz: (satir: string) => void): Promise<number>;
