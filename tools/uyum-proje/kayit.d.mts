export type VarsayimDegeri = boolean | number | string | string[];
export type KararKaydi = {
  no: string;
  tarih: string;
  varsayim: Record<string, VarsayimDegeri>;
  kurallar: { kimlik: string; surum: number }[];
  katalog: string;
};
export function kaydiOku(metin: string, dosyaAdi: string): { tamam: true; kayit: KararKaydi } | { tamam: false; neden: string };
export function dizinOku(dizin: string): { kayitlar: KararKaydi[]; okunamayan: { dosya: string; neden: string }[]; profil: Record<string, unknown> | null };
export function okunmayanlar(dizin: string): { dizinler: { ad: string; kayitVar: boolean }[]; dosyalar: string[] };
