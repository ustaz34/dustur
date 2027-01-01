// Bildirim Worker'ının parçaları arasındaki sözleşme (tasarım 2026-12-27 proje aboneliği §7, §8). Saf tip dosyası; `tools/proje-takip` betiği ve `proje_takip` aracı da bu biçimleri okur.
//
// PROJE: `projeNo` sunucunun ürettiği kimliktir (`p` + 16 küçük onaltılık hane) ve değişmez. Kullanıcı projeyi ADIYLA (`abonelik.json`daki `proje`) söyler. Depo eklenince `repository_id` projeye bağlanır.

import type { Ariza } from "../../../src/ariza";
import type { Olay } from "../../../src/gazete/tipler";
import type { AbonelikHatasi, SunucuAboneligi } from "./esles";
import type { Haber, OkunamayanKalem } from "./haber";
import type { AcikAnahtar, TeslimatDurumu, UcDurumu } from "./teslimat";

export type { SunucuAboneligi };

// --- gazete okuması (`okuma.ts`) --------------------------------------------------------------------------------------

export type OkumaSonucu = { istek: number; /** Bu okumada yazılan olay satırları. */ yeniOlay: number[]; acikGunler: string[] };
export type OkumaDurumu = {
  /** Sitenin son yanıt verdiği okuma, ISO: fihrist geldi ya da son gelen fihristin üzerinden 96 saat geçmeden 404 alındı (yayımsız gün). */
  son_okuma: string | null;
  /** Ertesi gün yeniden okunup kapanan son gün. */
  son_tam_gun: string | null;
  acik_gunler: string[];
  bekleyen_kalem: number;
  /** Defterdeki, METNİ okunamayan bütün kalemler. Haftalık `okunamayanlar` haberi başka şeyi sayar: son listeden sonra gelen, metni ya da düzenlemesi okunamayan ve projenin satırlarıyla eşleşmeyen kalemleri. */
  okunamayan: number;
  /** Defterin ilk günü; hiç okunmadıysa null. */
  defter_baslangici: string | null;
};
/** `sira` artan satır numarasıdır. Metni okunamamış kalem HEMEN metinsiz olay olur (`bilinmeyenler`de `metin`); metin sonra okununca AYNI `olay.id` ile yeni bir satır yazılır. */
export type SiraliOlay = { sira: number; olay: Olay };
/** `islendi`: arşivdeki metin değişikliği taşıyor. `eski`: 30 gün geçti, kaynak hâlâ eski metni veriyor (sonra `islendi` gelebilir). */
export type IslenmeHali = { sira: number; olay_id: string; adres: string; hal: "islendi" | "eski"; metin_gunu: string | null };

// --- proje (`projeler.ts`, `defter.ts`) -------------------------------------------------------------------------------

export type Durum = {
  proje: string;
  gazete: OkumaDurumu & { /** 36 saattir gazete okunamadı. */ takip_calismiyor: boolean };
  abonelik: { satir: number; guncelleme: string | null; kaynak: AbonelikKaynagi | null };
  /** Projeye GitHub deposu bağlı değilse null. `sessiz`: iş üç gündür uğramadı. */
  github: { depo_no: string; dal: string; son_ugrama: string | null; sessiz: boolean } | null;
  teslimat: TeslimatDurumu;
  /** Yalnız GitHub işine (`/v1/haberler`): kapının arıza kaydı. Kapıdan okunamadıysa alan yoktur. */
  sunucu_arizalari?: Ariza[];
};
export type AbonelikKaynagi = "github" | "mcp";
export type EsitlemeSonucu = {
  eklenen: string[];
  cikan: string[];
  /** Kanun dışı, adı yazılmamış ve arşivde de adı bulunamayan adresler: izlenmiyor. */
  adi_bulunamayan: string[];
  uyarilar: AbonelikHatasi[];
  /** Geriye dönük taramanın başladığı gün; defter boşsa null. */
  tarama_baslangici: string | null;
};
export type SiraliHaber = { sira: number; haber: Haber };
/** `son`: sayfadaki son sıra (sayfa boşsa istenen `sonra`). `dahasi`: aynı istek `sonra=son` ile yinelenmeli. */
export type HaberSayfasi = { haberler: SiraliHaber[]; son: number; dahasi: boolean; durum: Durum };

/** `neden` sabit koddur (aşağıdaki `RED`); kullanıcıya dönük cümleyi çağıran yazar. */
export type Yanit<T> = { tamam: true; veri: T } | { tamam: false; neden: string; hatalar?: AbonelikHatasi[] };
export const RED = {
  islem_yok: "islem_yok",
  girdi: "girdi_gecersiz",
  proje_yok: "proje_yok",
  proje_dolu: "proje_siniri",
  abonelik: "abonelik_gecersiz",
  /** Projede GitHub deposu var: liste yalnız ana daldan yenilenir. */
  depo_var: "depo_var",
  /** Depo başka projeye bağlı. */
  depo_baskasinda: "depo_baskasinda",
  uc_yok: "uc_yok",
  kanal_yok: "kanal_yok",
} as const;

/** `ProjeTakip.cagir(islem, girdi)` RPC'sinin işlemleri: girdi → veri. `oner` kapıda çalışır, buraya gelmez. */
export type RpcIslemleri = {
  esitle: { girdi: { abonelik: SunucuAboneligi }; veri: EsitlemeSonucu };
  /** `okundu`: önceki yanıttaki `son`; imleci oraya ilerletir. Verilmezse aynı haberler yine gelir. */
  yeni: { girdi: { proje: string; okundu?: number }; veri: HaberSayfasi };
  /** `proje` yoksa bütün projeler. */
  durum: { girdi: { proje?: string }; veri: { projeler: Durum[] } };
  adres_ekle: { girdi: { proje: string; url: string }; veri: { uc: string; durum: UcDurumu; anahtarlar: AcikAnahtar[] } };
  adres_sil: { girdi: { proje: string; uc: string }; veri: { birakilan_haber: number } };
  /** `depo_no`: GitHub'ın `repository_id`si (yalnız rakam); `dal`: varsayılan dalın adı. `hedef_kitle`: işin `BILDIRIM_ADRESI`si. */
  depo_ekle: { girdi: { proje: string; depo_no: string; dal: string }; veri: { hedef_kitle: string } };
  /** İki kanala da `deneme` haberi. */
  dene: { girdi: { proje: string }; veri: { id: string; github: boolean; uc_sayisi: number } };
  yeniden_yolla: { girdi: { proje: string; uc: string; id?: string }; veri: { yollanan: number } };
  /** Projeyi, haberlerini, uçlarını ve depo bağını siler; geri alınmaz. `depo_no`: bağı silinen depo. */
  kaldir: { girdi: { proje: string }; veri: { silinen_haber: number; silinen_uc: number; depo_no: string | null } };
};
export type RpcIslemi = keyof RpcIslemleri;

/** `Defter`in dışarıya (HTTP yüzü ve RPC girişi) açtığı yöntemler. */
export interface DefterYuzu {
  depoProjesi(depoNo: string): Promise<{ projeNo: string; dal: string } | null>;
  /** GitHub işinin uğradığını da yazar. null: proje bu arada kaldırıldı. */
  haberler(projeNo: string, sonra: number): Promise<HaberSayfasi | null>;
  abonelikYaz(projeNo: string, abonelik: unknown): Promise<Yanit<EsitlemeSonucu>>;
  anahtarlar(): Promise<AcikAnahtar[]>;
  cagir(islem: string, girdi: unknown): Promise<Yanit<unknown>>;
}

// --- HTTP (`http.ts`) -------------------------------------------------------------------------------------------------
//
//   GET  /v1/haberler?sonra=<sıra>   200 HaberSayfasi
//   PUT  /v1/abonelik                200 EsitlemeSonucu · 400 { hata: "abonelik_gecersiz", hatalar } · 403 { hata: "dal" }
//   GET  /v1/anahtar                 200 { anahtarlar: AcikAnahtar[] } (kimliksiz)
//   Kimlik: `Authorization: Bearer <GitHub OIDC belgesi>`, hedef kitlesi Worker'ın kendi kökeni. 401 { hata: "kimlik" } · 503 { hata: "kimlik_denetlenemedi" }

export type HttpHatasi = { hata: string; hatalar?: AbonelikHatasi[] };

// --- programa giden mesajlar (`webhook` gövdesinin `type` ve `data`sı) ------------------------------------------------
//
//   mevzuat.haber   Haber
//   takip.sinama    { deger }  (`teslimat.ts`)
//   takip.durum     DurumMesaji
//   takip.nabiz     { son_okuma }  yalnız GitHub'ı olmayan projeye, haftada bir

export const HABER_TURU = "mevzuat.haber";
export const DURUM_TURU = "takip.durum";
export const NABIZ_TURU = "takip.nabiz";
export type DurumMesaji = { kanal: "gazete" | "github"; durum: "calismiyor" | "duzeldi"; /** Kanalın son çalıştığı an, ISO. */ son: string | null };

export type { OkunamayanKalem };
