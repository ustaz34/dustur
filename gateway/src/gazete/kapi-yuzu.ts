// Kapının bildirim Worker'ına açtığı dar girişin biçimi (tasarım 2026-12-27 proje aboneliği §5). Saf tip dosyası: kapı uygular (`gazete-kapisi.ts`), bildirim Worker'ı servis bağıyla çağırır.

import type { Ariza } from "../ariza";
import type { GazeteKalemi } from "./tipler";

/** Bildirimin günlük payı doldu: kalem okunamadı sayılmaz, sonraki okumaya kalır. */
export const GUNLUK_TAVAN_DOLDU = "gunluk_tavan";
/** Fihrist ya da kalem kaynakta yok (404). */
export const BULUNAMADI = "bulunamadi";

/** `sebep` sabit koddur: `GUNLUK_TAVAN_DOLDU`, `BULUNAMADI` ya da bekçinin sebep kodu. */
export type KapiYaniti<T> = { tamam: true; veri: T } | { tamam: false; sebep: string };

export type Fihrist = { kalemler: GazeteKalemi[]; /** Aynı günün başka mükerrer sayıları (1, 2, …). */ mukerrerler: number[]; /** Resmî Gazete'nin sayı numarası; okunamazsa null. */ sayi: string | null; /** Fihristte okunamayan kalem satırı sayısı: liste eksik olabilir. */ okunamayan_satir?: number };
/** `metin: null`: belge geldi ama gövdesi resim (ya da boş); yeniden denemek değiştirmez. `tam: false`: metin kesik. */
export type KalemMetni = { metin: string | null; tam: boolean };
export type ArsivMaddesi = { metin: string | null; metin_gunu: string | null; son_degisiklik: string | null };

export interface KapiYuzu {
  fihrist(g: { gun: string; mukerrer?: number }): Promise<KapiYaniti<Fihrist>>;
  kalem(k: GazeteKalemi): Promise<KapiYaniti<KalemMetni>>;
  /** Yalnız arşiv; kaynağa gitmez. Arşivde yoksa alanlar null. */
  madde(g: { adres?: string; ad?: string; madde: string }): Promise<KapiYaniti<ArsivMaddesi>>;
  /** `tr://yonetmelik/40863` → düzenlemenin adı. */
  ad(adres: string): Promise<KapiYaniti<{ ad: string | null }>>;
  /** Arşivdeki kanun metni `degistiren` numaralı kanunun değişikliğini taşıyor mu. */
  /** Kapının arıza kaydı (proje adı taşıyan arıza hariç). Eski kapıda yoktur: çağrı fırlatır. */
  arizalar?(): Promise<KapiYaniti<Ariza[]>>;
  islendiMi(g: { kanun: string; degistiren: string }): Promise<KapiYaniti<{ islendi: boolean; metin_gunu: string | null }>>;
}
