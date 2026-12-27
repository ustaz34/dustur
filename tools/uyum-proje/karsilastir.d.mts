import type { Getir, Saat, UyumIstegi } from "./kapi.mjs";
import type { KararKaydi } from "./kayit.mjs";

export type BulguDurumu = "yeni_surum" | "kaynagi_degisti" | "bayat_kural" | "artik_donmuyor" | "gorulemedi" | "varsayim_degisti" | "nobet_guncel_degil";
export type Bulgu = { no: string | null; kimlik: string | null; durum: BulguDurumu; ayrinti: string };
/** `yanitlar`: `uyum_kontrol` zarfları. */
export function istekleriKur(kayitlar: KararKaydi[], profil: Record<string, unknown> | null, yanitlar?: any[]): UyumIstegi[];
export function karsilastir(kayitlar: KararKaydi[], profil: Record<string, unknown> | null, yanitlar: any[], secenek?: { sureDoldu?: boolean }): { bulgular: Bulgu[]; son_denetim: string | null };
export function calistir(
  argumanlar: string[],
  dikis: { ortam: Record<string, string | undefined>; getir?: Getir; saat?: Saat; yaz(metin: string): void; hataYaz(metin: string): void },
): Promise<number>;
