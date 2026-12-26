import type { FarkDosyasi } from "./diff.mjs";

export type OkunanSutun = { ad: string; satir: number };
/** `model`: tablonun veritabanındaki adı farkta görünmüyor; `tablo` model ya da sınıf adıdır. */
export type OkunanTablo = { tablo: string; sutunlar: OkunanSutun[]; model?: true };
export type Bicim = "sql" | "prisma" | "package_json" | "requirements" | "pyproject" | "kod";
export type BicimSonucu = {
  bicim: Bicim | null;
  tablolar: OkunanTablo[];
  paketler: string[];
  paketSatirlari: number[];
  silinen: { tablolar: OkunanTablo[]; paketler: string[]; paketSatirlari: number[] };
  /** Göçün geri alma bölümünde kaldığı için sayılmayan sütunlar. */
  geriAlma: OkunanTablo[];
  taninmayanSema: boolean;
  /** Eklenen satırlarda şema tanımı belirtisi var ama sütun çıkmadı: ekrana yazılan neden. */
  kismen: string | null;
  kirpildi: boolean;
};
export type GorunumSatiri = { satir: number; metin: string; degisti: boolean };
export const BILINMEYEN_TABLO: string;
export const AZAMI_SATIR: number;
export function okuyucuAdi(yol: string): string | null;
export function uzunSatirVarMi(dosya: FarkDosyasi): boolean;
export function boslukKis(metin: string): string;
export function yorumsuz(metinler: string[], tur: string): string[];
export function dosyaSinifi(yol: string): string | null;
export function paketDosyasiMi(yol: string): boolean;
export function uzanti(yol: string): string;
export function gorunumler(dosya: FarkDosyasi, tur: "+" | "-"): { baslik: string; satirlar: GorunumSatiri[] }[];
export type SemaTanimlari = { model: Set<string>; enum: Set<string>; tablo: Map<string, { ad: string | null; acik: boolean }> };
export function semaTanimlari(dosyalar: FarkDosyasi[]): SemaTanimlari;
export function bicimCoz(dosya: FarkDosyasi, tanimlar?: SemaTanimlari): BicimSonucu;
