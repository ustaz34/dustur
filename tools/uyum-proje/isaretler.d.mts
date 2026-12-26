import type { Siniflandirma } from "../../gateway/src/uyum/sema";
import type { Fark } from "./diff.mjs";
import type { KararKaydi, VarsayimDegeri } from "./kayit.mjs";

export type SutunIsareti = { dosya: string; satir: number; tablo: string; sutun: string; siniflar: string[]; ozelNitelikli: boolean; guven: "yuksek" | "orta" };
export type PaketIsareti = { dosya: string; satir: number; paket: string; hizmet: string; yurtDisi: boolean; dogrulanmadi: boolean };
export type AdresIsareti = { dosya: string; satir: number; konak: string };
export type Isaretler = {
  sutunlar: SutunIsareti[];
  /** Eklenen satırlarda okunan ayrı sütunların sayısı. */
  okunanSutun: number;
  /** Bunlardan sözlükte karşılığı olmayanlar, `tablo.sutun`. */
  sozlukteOlmayanSutunlar: string[];
  paketler: PaketIsareti[];
  taninmayanPaketler: string[];
  adresler: AdresIsareti[];
  okunan: number;
  /** Taranmayan her dosya: okunamayanlar ve türü gereği atlananlar. `okunan + okunamayan.length` farktaki dosya sayısıdır. */
  okunamayan: string[];
  /** `okunamayan` ile aynı sırada; `turuGeregi`: kilit dosyası, test, belge gibi bilerek atlanan. */
  nedenler: { dosya: string; neden: string; turuGeregi: boolean }[];
  /** Konağı, kodlanmamış bir paroladan ayırt edilemeyen adresler: adı yazılmaz. */
  okunamayanAdresler: { dosya: string; satir: number }[];
  /** Eklenen satırda duran ama veri gönderilen yer sayılmayan konaklar (yorum, tıklanan bağlantı, çeviri ve paket dosyası, tanınmayan bağlantı türü). */
  sayilmayanKonaklar: string[];
  geriAlmaSutunlari: string[];
  kesildi: boolean;
};
export type EtkilenenKayit = { no: string; alan: string; deger: VarsayimDegeri };
export function isaretleriBul(diff: Fark, siniflandirma: Siniflandirma): Isaretler;
export function etkilenenAlanlar(isaretler: Isaretler): Map<string, object[]>;
export function etkilenenKayitlar(alanlar: Map<string, object[]>, kayitlar: KararKaydi[]): EtkilenenKayit[];
export function gorunur(metin: unknown): string;
export function jsonMetni(deger: unknown): string;
export function eksikNotlari(isaretler: Isaretler): string[];
export function raporMetni(isaretler: Isaretler, etkilenen: EtkilenenKayit[], ek?: { okunamayanKayitlar?: { dosya: string; neden: string }[] }): string;
