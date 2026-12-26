// Mevzuat tohumu Workflow'u (Görev 9): açık lisanslı Hugging Face Parquet mevzuatı → SICAK depo (`belgeYaz`, `kaynak_kolu: arsiv_tohum`). Spec §5.5c; kullanıcı kararı (2026-12-20): kaynak sitelere
// toplu tarama yapılmaz, hazır açık veri kullanılır. Hiçbir canlı kaynak sitesine istek atılmaz; tek dış istek Hugging Face `Range` okumalarıdır (`ab.hf`, SABİT commit, `main` ASLA).
//
// İKİ TOHUM (`TOHUMLAR`):
//   deniz1923  `Deniz1923/turk-hukuku-endeksi` (CC0-1.0), madde düzeyi. `mevzuat/maddeler.parquet` (42.458 madde, 1.140 belge) + `mevzuat/mevzuat.parquet` (belge başına ek bilgi).
//              Bir mevzuat = bir `belgeYaz` belgesi; her madde bir parçadır (madde metni zaten `Madde 5/A – …` başlığıyla başlar; kenar başlığı ayrı sütundadır ve `denizMetni` onu maddenin üstüne koyar; `parcala` başlıkta böler, `madde_no` `5_a` olur).
//              `tamlik: tam`, `vektorle: true`. Belge `islenemeyen` işaretliyse `tamlik: kismi` (90 belge canlıdan tamamlanır).
//   mvdelibas  `mvdelibas/tr-mevzuat-kulliyat` (`public-domain-fsek-md-31`), paragraf düzeyi: yalnız aramada bulmak için. `tamlik: kismi`, `vektorle: false` (yalnız FTS). Belge kimliği `belge_id`'den.
//              Bu kaynak VARSAYILAN KAPALIDIR (`kaynaklar` verilmedikçe çalışmaz) ve commit/dosya listesi sabitlenene kadar çalışmaz (bkz. `TOHUMLAR.mvdelibas`).
//              AÇILMADAN ÖNCE ŞART (kullanıcı kararı): Kanun belgeleri kanun seri kuralına bağlanır. Bugün Kanun belgesi tertipsiz `tr://kanun/<no>` ile yazılır ve okuma (`arsiv/kanun-seri.ts`
//              `kanunKimligiYazilabilir`) tertipsizi hiç sunmaz: içerik ajana görünmez, yazma kotası boşa gider. Karar yazma anahtarını (ör. `tr://kanun/` yerine kaynak kimliği ya da seri taşıyan anahtar)
//              ve okuma süzgecini birlikte kapsar; spec §5.5c.
//
// KİMLİK. Belge kimliği `belgeKimligi(künye)`dir: güncel seri Kanun için `tr://kanun/<no>` (arama `kanun_N` atfını bu kimlikle yükseltir; canlıdan okunan aynı kanun AYNI kayıtta toplanır), öteki türler için
// künye kimliği. Deniz1923 `mevzuat_id` Bedesten `mevzuatId`'sidir (6698 → 104383, Görev 6 ölçümüyle aynı): künye canlı Bedesten künyesiyle AYNI kimliği (`bedesten_mevzuat:<id>`) ve resmî bağlantıyı
// taşır; böylece Kanun dışı türlerde de canlı okuma ve tohum tek kayıtta birleşir.
//
// KANUN SERİSİ (kimlik çakışması). Kanun numarası TEKİL DEĞİLDİR: 1960 öncesi ve sonrası iki ayrı numara dizisi vardır (aynı numaralı iki ayrı kanun; Deniz1923'te 14 numara, 28 belge) ve `tr://kanun/<no>`
// yalnız numarayı taşır. Numarayla anılan kanunun metni YANLIŞ kanundan gelmemelidir; "madde sayısı fazla olan kazanır" gibi sezgisel kazanan YOKTUR. Kural (Görev 9 düzeltme turu 1):
//   1. SERİ. `mevzuat.parquet`ın `tertip` (Düstur tertibi, INT64, boş yok) sütunu okunur (doğrulama: 1.146 satırın tamamı; KANUN için tertip 3 = 1960 öncesi, 4 ve 5 = 1960 sonrası; 14 çakışmanın
//      hepsinde bir belge {4, 5}, öteki 3'tür; tertip 3'ün en büyük kanun numarası 7478, tertip 4'ünkiler 7–351 ve 1960–61 kanunlarıdır). `tr://kanun/<no>` kimliğine YALNIZ `TOHUMLAR.deniz1923.guncelKanunTertipleri`
//      ({4, 5}) serisindeki kanun yazılır; 1960 öncesi seri (tertip 1–3; `eski_seri` sayar) Kanun dışı türler gibi `bedesten_mevzuat:<id>` anahtarıyla yazılır (`kanun-seri.ts`). Tertibi bilinmeyen kanun atlanır
//      (`seri_bilinmiyor`), tertibi Düstur aralığının (1–5) dışında olan kanun da atlanır ama AYRI sayılır (`seri_gecersiz`: 0, 6, 99 … bozuk veridir). Atlananlar kaybolmaz: canlı Bedesten okuması
//      `mevzuat_id` ile yine getirir. Kanun dışı türler (KHK, CBK, Tüzük) `bedesten_mevzuat:<id>` anahtarıyla yazılır; numaraya bağlı olmadıkları için çakışmazlar.
//      `mevzuat.parquet`ta aynı `mevzuat_id` birden çok satırda FARKLI tertiplerle geçerse (gerçek dosyada beklenmez: 1.146 benzersiz kimlik) ilk satırı seçmek dosya sırasına bağlı olurdu: o belge (türü ne olursa
//      olsun: tertip künyeye de yazılır) HİÇ yazılmaz, `tertip_celiskisi` olarak sayılır ve `tertip_celiskisi` günlüğü `mevzuat_id`leri taşır. Aynı tertiple tekrarlanan satır çelişki sayılmaz.
//   2. ÇAKIŞMA. İki seri ayrı kimlik taşır. Seri süzgecinden SONRA aynı `belge kimliği`ne yine de birden çok belge düşüyorsa (aynı seride iki numara) HİÇBİRİ yazılmaz: `cakisma` (belge) ve `cakisma_numara` (kimlik) sayılır, `kimlik_cakismasi`
//      günlüğü bütün kimlikleri taşır. Seri süzgecinin çözdüğü çakışmalar `seri_ile_cozulen` (günlük: `sonuc: seri_ile_cozuldu`) olarak sayılır.
// Gerçek veride eski seri 179 kanundur (İİK, FSEK, 6183, 7201 …); `tr://` adresleri yoktur (`contract/tr-uri.md`), numarayla ya da adla bulunurlar.
//
// KÜNYE. `rg_tarihi` GÜVENİLMEZ (215 boş, karışık biçim): hiç okunmaz, künyeye `null` yazılır (`rg_sayisi`, `gerekce_id` de `null`). `tertip` GÜVENİLİRDİR (boş yok) ve künyeye canlı Bedesten künyesiyle aynı
// biçimde (metin: "5") yazılır. `degisiklik_tablosu` ve `dipnotlar` (belge başına, `mevzuat.parquet`) ham metin olarak `kaynak_veri` JSON'una girer (alt proje 2 ayrıştırır); `kaynak_veri` ayrıca veri seti adını,
// commit kimliğini, veri setinin o commit'teki görüntü tarihini (`goruntu_tarihi`) ve lisansı taşır (kararlı: çalıştırma zamanı damgası yok). Mevzuat metni kamusal metindir (kişisel veri beklenmez);
// bu alanlar maskelenmez, uzunlukları `KAYNAK_ALAN_AZAMI` ile sınırlıdır (aşılırsa kesilir, `kesik` işaretlenir).
//
// `islenemeyen` (`mevzuat.parquet`): gerçek sütun METİNDİR (UTF8; `""` = işlenemeyen hüküm yok, doluysa işlenemeyen hükmü anlatır): dolu olan belge `tamlik: kismi` olur. `maddeler.parquet`ta bu sütun YOKTUR.
//
// ALINMA ZAMANI. `alinma_zamani` tohum commit'inin tarihi DEĞİL, içe aktarma zamanıdır (kaynak getirme zamanı): her parti için ayrı bir `zaman:` adımı UTC (`...Z`) anı alır; adım sonucu Workflow
// tarafından saklandığından yeniden denemede AYNI kalır (aynı belge yeniden yazılmaz: `belgeYaz` "içerik aynı → atlandi" der). Verinin NE KADAR ESKİ olduğu `kaynak_veri.goruntu_tarihi`nden (sabit
// commit'in veri seti görüntü tarihi) okunur: içe aktarma zamanı taze görünse de veri o tarihlidir (bayatlık hesabı ve RG yakalama için `alinma_zamani` DEĞİL bu alan kullanılmalıdır).
//
// CANLI KAYDI EZME. Aynı kimlikte canlıdan okunmuş TAM bir kayıt (`arsiv_sicak`/`canli`) varsa tohum onu yazmaz (`canli_var`): içe aktarma zamanı canlı okumadan sonra olabilir ve tohum anlık
// görüntüsü daha eskidir; "en yeni yazılır" kuralı ile taze kayıt bayat tohumla değiştirilmemelidir.
//
// AKIŞ (Workflow adımları; sonuçları 1 MiB altında kalır):
//   deniz1923:dizin            `maddeler.parquet`ın yalnız kimlik sütunları ve `mevzuat.parquet`ın `mevzuat_id` ve `tertip` sütunları okunur; belge başına satır aralığı + belge satırı + tertip; kanun serisi süzülür, çakışmalar çözülür; belgeler
//                              `PARTI_AZAMI_BELGE` belge / `PARTI_AZAMI_SATIR` madde sınırıyla partilere bölünür.
//   deniz1923:zaman:<i>        parti zamanı.
//   deniz1923:parti:<i>:<n>    parti: her belgenin satırları okunur, `belgeYaz` çağrılır (D1 kotası dolarsa `beklemede:kota` yazılır, `sleepUntil` ile sonraki döneme kadar beklenir, parti baştan koşar).
//   mvdelibas:altbilgi:<d>     dosya satır sayısı. mvdelibas:zaman:<d>:<imleç> / mvdelibas:parti:<d>:<imleç>:<n>: parti = `MVDELIBAS_PARTI_BELGE` belge; bir sonraki parti BELGE SINIRINDAN başlar (imleç
//                              satır sırasıdır: belge iki parti arasında bölünmez).
// Bir adımda D1 sorgusu sayısı sınırlıdır (belge başına ≈ 6): parti sınırları Workers'ın çağrı başına 1.000 sorgu sınırının altında kalır.
//
// SÜREKLİLİK. Aynı Workflow yeniden başlatıldığında aynı belgeler "içerik aynı → atlandi" olur (yalnız taze `alinma_zamani` yazılır: belge başına 1 satır). `is_durumu.mevzuat_tohum`:
// `{durum: calisiyor | beklemede:kota | tamam | durdu:<neden>, ...}`.
//
// BÜTÇE (mvdelibas). 1.190.385 paragraf ≈ 150–250 bin parça ≈ 1,3–2,2 GB D1: planlanan sıcak katmana (≈ 2,6 GB) EKLENİR ve `D1_DEPOLAMA_TAVANI_BAYT` (7,5 GiB, sıcak + soğuk) aşılabilir; tavan dolunca
// `belgeYaz` `sicak_tavan` verir ve BÜTÜN sıcağa alma durur. Bu yüzden kaynak isteğe bağlıdır ve bu görevde sabitlenmemiştir (maliyet kararı kullanıcıya aittir).
//
// Günlük ve hata iletilerinde yalnız kimlik ve sayılar bulunur; metin asla.

import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";

import { NOKTASIZ_YUKLEM, birlesikBasligiAyir, kenarBasligi } from "../../araclar/kenar-basligi";
import { maddeDizini } from "../../araclar/madde-ayikla";
import type { Env } from "../../env";
import { sha256Hex } from "../../ozet";
import { MevzuatKunye, Tarih, istanbulZamani } from "../../tipler";
import { ayristir, kunyedenUri } from "../../tr-uri";
import { arsivBaglami, type ArsivBaglami } from "../baglam";
import { eskiSeriKanunuMu } from "../kanun-seri";
import { sonrakiDonemBasi } from "../kota";
import { MAKS_METIN_KARAKTER, belgeKimligi, belgeYaz, gunluk, satirlaraHazirla, type BelgeYazGirdisi } from "../sicak-depo";
import { ParquetHatasi, parquetAc, type ParquetDosyasi, type ParquetSemasi } from "./parquet";
import { devamaDekUyu } from "./uyku";

// --- tohumlar ---------------------------------------------------------------------------------------------------

export type DenizTohumu = {
  depo: string;
  /** 40 haneli HF commit kimliği (Görev 3: `tools/arsiv-olcum/lib/hf.mjs`). */
  commit: string;
  lisans: string;
  maddeler: string;
  belgeler: string;
  /** Veri setinin bu commit'teki görüntü tarihi (`YYYY-AA-GG`): `kaynak_veri.goruntu_tarihi`. `alinma_zamani` içe aktarma zamanıdır; verinin yaşı buradan okunur. */
  goruntuTarihi: string;
  /** `tr://kanun/<no>` kimliğine yazılabilen Düstur tertipleri (1960 sonrası numara dizisi). 1960 öncesi seri kaynak kimliğiyle yazılır (bkz. dosya başı "KANUN SERİSİ"). */
  guncelKanunTertipleri: readonly number[];
};

export type MvdelibasTohumu = {
  depo: string;
  /** SABİTLENMEMİŞ: `null` iken kaynak çalışmaz (`tohum_commit_sabit_degil`). Görev 3 raporunda bu deponun commit'i ve lisansı YOKTUR; sabitlerken veri kartından lisansın NC olmadığı doğrulanmalıdır. */
  commit: string | null;
  lisans: string;
  /** Commit'teki Parquet dosyalarının depo içi yolları (sırayla). Boşken kaynak çalışmaz (`tohum_dosyalari_belirsiz`). */
  dosyalar: readonly string[];
  /** Commit'in veri seti görüntü tarihi (`YYYY-AA-GG`); commit sabitlenirken birlikte kaydedilmelidir (`tohum_goruntu_tarihi_gecersiz`). */
  goruntuTarihi: string | null;
};

export type Tohumlar = { deniz1923: DenizTohumu; mvdelibas: MvdelibasTohumu };

/**
 * Tohum kaynakları. `deniz1923.commit` Görev 3 ölçümünde sabitlenmiştir (aynı commit uyum şeridinin kural doğrulamasında da kullanılır); lisans (CC0-1.0) o commit'teki veri kartından
 * (`license: cc0-1.0`) doğrulandı. `mvdelibas` için commit, dosya listesi ve sütun adları (`MVDELIBAS_SEMASI`) bu depoda KAYITLI DEĞİLDİR: sabitlenene kadar kapalı başarısız.
 */
export const TOHUMLAR: Tohumlar = {
  deniz1923: {
    depo: "Deniz1923/turk-hukuku-endeksi",
    commit: "2dc6169aeac1fa82ed39763c928c92f166ce2233",
    lisans: "CC0-1.0",
    maddeler: "mevzuat/maddeler.parquet",
    belgeler: "mevzuat/mevzuat.parquet",
    // Görev 3'te sabitlenirken veri setinin `lastModified` değeri (pin anında HEAD = bu commit): contract/fixtures/arsiv-degerlendirme.KAYNAK.md. Commit tarihi API'den ayrıca okunmadı.
    goruntuTarihi: "2026-12-15",
    // Doğrulandı (Görev 9 düzeltme turu 1): KANUN satırlarında tertip 3 (179) = 1960 öncesi, 4 (24, numaralar 7–351) ve 5 (712) = 1960 sonrası; 14 çakışmanın hepsi {3} ↔ {4 ya da 5}.
    guncelKanunTertipleri: [4, 5],
  },
  mvdelibas: {
    depo: "mvdelibas/tr-mevzuat-kulliyat",
    // KAPALI. Açmadan önce (commit, dosya listesi, lisans ve maliyet onayının yanında) Kanun seri kuralına bağlama ŞARTTIR (kullanıcı kararı; spec §5.5c): bu kaynağın Kanun belgeleri bugün tertipsiz
    // `tr://kanun/<no>` ile yazılır, okuma tertipsizi sunmaz ve yazma yanlış seriye düşebilir.
    commit: null,
    lisans: "public-domain-fsek-md-31",
    dosyalar: [],
    goruntuTarihi: null,
  },
};

/** Alınabilecek lisanslar (izin listesi). Ticari kullanımı yasaklayan (NC) ya da belirsiz lisanslı veri alınmaz (spec §5.5a, §5.9). */
export const IZINLI_LISANSLAR: readonly string[] = ["CC0-1.0", "public-domain-fsek-md-31"];

export const TOHUM_KAYNAKLARI = ["deniz1923", "mvdelibas"] as const;
export type TohumKaynagi = (typeof TOHUM_KAYNAKLARI)[number];

/** `is_durumu.ad`: tohumun tek satırlık özet durumu. */
export const TOHUM_DURUM_ADI = "mevzuat_tohum";

/** `BelgeYazGirdisi.kaynak` değerleri (`belge.kaynak`). */
export const DENIZ_KAYNAK_ADI = "deniz1923";
export const MVDELIBAS_KAYNAK_ADI = "mvdelibas";

/** Canlı Bedesten künyesiyle aynı alanlar (`kaynak/adaptorler/bedesten-mevzuat.ts` `KIMLIK_ONEKI`, `MEVZUAT_RESMI_LINK_SABLONU`; `kaynak/bedesten-ortak.ts` `KAYNAK`): test eşitliği denetler. */
export const BEDESTEN_KAYNAGI = "bedesten";
export const BEDESTEN_KIMLIK_ONEKI = "bedesten_mevzuat";
export const BEDESTEN_RESMI_LINK_SABLONU = "https://mevzuat.adalet.gov.tr/mevzuat/{mevzuat_id}";
/** Kaynağı belge sayfası vermeyen kayıtların resmî arama sayfası (`resmi_link` boş olamaz; spec §5.7). */
export const MEVZUAT_ARAMA_SAYFASI = "https://www.mevzuat.gov.tr";

// --- sınırlar ---------------------------------------------------------------------------------------------------

/** Bir Deniz1923 partisinin en çok belgesi ve maddesi (belge başına ≈ 6 D1 sorgusu; çağrı başına 1.000 sorgu sınırının çok altında). Tek belge bu sınırı aşarsa kendi partisini kurar. */
export const PARTI_AZAMI_BELGE = 40;
export const PARTI_AZAMI_SATIR = 4000;
/** Bir mvdelibas partisinin en çok belgesi, satırı ve (belge sınırında denetlenen) metin karakteri. */
export const MVDELIBAS_PARTI_BELGE = 80;
export const MVDELIBAS_PARTI_SATIR = 20_000;
export const MVDELIBAS_PARTI_KARAKTER = 6_000_000;
/** `tertip_celiskisi` günlüğünün taşıdığı en çok `mevzuat_id`. */
export const GUNLUK_KIMLIK_AZAMI = 100;
/** `kaynak_veri` içindeki her ham alanın (değişiklik tablosu, dipnotlar) en çok karakteri (UTF-16 kod birimi); D1 satırı 2 MB'ı aşmasın. */
export const KAYNAK_ALAN_AZAMI = 400_000;
/** `kaynak_veri`ye alınan en çok atıf sayısı ve her atıfın en çok karakteri (mvdelibas). */
export const ATIF_AZAMI_ADET = 5;
export const ATIF_AZAMI_KARAKTER = 500;

// --- Parquet şemaları ---------------------------------------------------------------------------------------------

/** `maddeler.parquet`: Görev 3'te okunan altı sütun (+ isteğe bağlı `madde_baslik`). `islenemeyen` bu dosyada YOKTUR (yalnız `mevzuat.parquet`ta). */
export const MADDELER_SEMASI: ParquetSemasi = {
  sutunlar: ["mevzuat_id", "tur", "mevzuat_no", "mevzuat_adi", "madde_no", "madde_baslik", "metin"],
  zorunlu: ["mevzuat_id", "tur", "mevzuat_no", "mevzuat_adi", "madde_no", "metin"],
};
/** Dizin için yalnız kimlik sütunları (indirilen veri küçük kalır). */
const MADDELER_DIZIN_SEMASI: ParquetSemasi = { sutunlar: ["mevzuat_id", "tur", "mevzuat_no"], zorunlu: ["mevzuat_id", "tur", "mevzuat_no"] };
/** `mevzuat.parquet`: belge başına ek bilgi. Tam metin (`tam_metin`) maddelerden kurulduğu için OKUNMAZ; `rg_tarihi` GÜVENİLMEZ olduğundan okunmaz. */
export const BELGELER_SEMASI: ParquetSemasi = { sutunlar: ["mevzuat_id", "islenemeyen", "degisiklik_tablosu", "dipnotlar"], zorunlu: ["mevzuat_id"] };
/** Dizin için: `mevzuat_id` ve `tertip` (INT64, boş yok; kanun serisini belirler: `tertip` olmadan kanun seri denetimi yapılamaz, bu yüzden zorunludur). */
export const BELGELER_DIZIN_SEMASI: ParquetSemasi = { sutunlar: ["mevzuat_id", "tertip"], zorunlu: ["mevzuat_id", "tertip"] };
/**
 * mvdelibas sütunları. DOĞRULANMAMIŞTIR: depoda yalnız `belge_id` (belge kimliği) ve satır başına `atif` bilgisi vardır (plan Görev 9, spec §5.5c); öteki adlar varsayımdır ve commit
 * sabitlenirken HF'deki gerçek şemayla karşılaştırılmalıdır. Zorunlu sütunlardan biri yoksa kaynak durur (`parquet_sutun_yok`); isteğe bağlılar yoksa künyede boş kalır.
 */
export const MVDELIBAS_SEMASI: ParquetSemasi = {
  sutunlar: ["belge_id", "tur", "mevzuat_no", "mevzuat_adi", "metin", "atif"],
  zorunlu: ["belge_id", "metin"],
};

// Adım yapılandırmaları (korpus.ts ile aynı değerler). Yeniden deneme geçici hatalar içindir; kalıcı olanlar `NonRetryableError` ile hemen durur.
const KISA: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" }, timeout: "2 minutes" };
const ALTBILGI: WorkflowStepConfig = { retries: { limit: 5, delay: "20 seconds", backoff: "exponential" }, timeout: "5 minutes" };
const PARTI: WorkflowStepConfig = { retries: { limit: 3, delay: "30 seconds", backoff: "exponential" }, timeout: "15 minutes" };

// --- tipler -----------------------------------------------------------------------------------------------------

export type MevzuatTohumYuku = { kaynaklar?: string[] };

/** Testlerin enjekte edebildiği bağımlılıklar (üretimde verilmez). */
export type TohumBagimliliklari = { belgeYaz?: typeof belgeYaz; tohumlar?: Tohumlar };

/** Belge başına işlem sayaçları (bir partinin ya da bütün çalıştırmanın toplamı). */
type Sayaclar = {
  /** Okunan madde/paragraf satırı. */
  satir: number;
  /** `belgeYaz`a gönderilen belge. */
  belge: number;
  yeni: number;
  guncellendi: number;
  atlandi: number;
  /** `belgeYaz`ın yazdığı parça. */
  parca: number;
  /** `tamlik: kismi` gönderilen ya da kesilen belge. */
  kismi: number;
  kesildi: number;
  /** Canlıdan okunmuş tam kayıt olduğu için yazılmayan tohum belgesi. */
  canli_var: number;
  /** mvdelibas: aynı kanun Deniz1923'te var, yazılmadı. */
  ikinci_kaynak: number;
  /** Künyesi kurulamayan ya da `belgeYaz`ın `RangeError` verdiği belge (belirleyici: yeniden denemek aynı sonucu verir). */
  hata: number;
  /** `tavan_denetimi_yapilamadi` uyarısı (yazım yapıldı). */
  uyari: number;
  /** Metni olmayan belge ya da satır. */
  bos: number;
};

const bosSayaclar = (): Sayaclar => ({ satir: 0, belge: 0, yeni: 0, guncellendi: 0, atlandi: 0, parca: 0, kismi: 0, kesildi: 0, canli_var: 0, ikinci_kaynak: 0, hata: 0, uyari: 0, bos: 0 });
const SAYAC_ALANLARI = Object.keys(bosSayaclar()) as Array<keyof Sayaclar>;
function topla(hedef: Sayaclar, ek: Sayaclar): void {
  for (const k of SAYAC_ALANLARI) hedef[k] += ek[k];
}

/**
 * Bir partinin sonucu. `kota`: parti YARIM kaldı (yazılanlar yazıldı); `neden`/`devam` bakın. `yazilan`: YARIM kalan geçişte `yeni`/`guncellendi` yazılan belgelerin kimlikleri (sonraki geçiş bunları
 * "atlandi" olarak yeniden saymasın diye taşınır; `tamam` sonuçta boştur). Bir partide en çok `PARTI_AZAMI_BELGE` / `MVDELIBAS_PARTI_BELGE` kimlik: adım sonucu 1 MiB'ın çok altında kalır.
 */
type PartiSonucu = Sayaclar & { durum: "tamam" | "kota"; neden: string | null; devam: string | null; yazilan: string[] };
/** mvdelibas partisi: `sonraki` bir sonraki partinin ilk satırı (dosya sonunda `satirSayisi`). */
type MvdelibasPartisi = PartiSonucu & { sonraki: number };

export type KaynakSonucu = Sayaclar & {
  parti: number;
  /** Deniz1923: `mevzuat.parquet`ta olup maddesi bulunmayan belge. */
  maddesiz: number;
  /** Deniz1923: eski seri (tertip 1–3: 1960 öncesi) olduğu için `tr://kanun/<no>` ile değil kaynak kimliğiyle yazılan kanun (`belge`ye dahildir). */
  eski_seri: number;
  /** Deniz1923: tertibi ne eski ne yazılabilen seride (0, 6, 99 …) olduğu için yazılmayan kanun; `eski_seri` ile karıştırılmaz (bozuk bir sütun eski seri sayısının içinde kaybolmasın). */
  seri_gecersiz: number;
  /** Deniz1923: tertibi bilinmediği (`mevzuat.parquet`ta satırı yok ya da tertip boş) için yazılmayan kanun. */
  seri_bilinmiyor: number;
  /** Deniz1923: seri süzgecinden sonra AYNI belge kimliğine düşen ve hiçbiri YAZILMAYAN belge sayısı. */
  cakisma: number;
  /** Deniz1923: yukarıdaki çakışmaların kimlik (numara) sayısı. */
  cakisma_numara: number;
  /** Deniz1923: `mevzuat.parquet`ta aynı `mevzuat_id` birden çok satırda ve tertipleri ÇELİŞKİLİ olduğu için (hangisinin doğru olduğu bilinemez) hiç yazılmayan belge sayısı. */
  tertip_celiskisi: number;
  /** Deniz1923: seri süzgecinin çözdüğü çakışmaların kimlik sayısı (güncel seri yazıldı, tertibi bilinmeyen ya da geçersiz olan atlandı). */
  seri_ile_cozulen: number;
};
export type TohumSonucu = { deniz1923: KaynakSonucu | null; mvdelibas: KaynakSonucu | null; bekleme: number };

const bosKaynakSonucu = (): KaynakSonucu => ({ ...bosSayaclar(), parti: 0, maddesiz: 0, eski_seri: 0, seri_gecersiz: 0, seri_bilinmiyor: 0, cakisma: 0, cakisma_numara: 0, tertip_celiskisi: 0, seri_ile_cozulen: 0 });

/** Kota yüzünden yarım kalan geçişlerde ZATEN yazılmış belgeler: sayaçları ve kimlikleri (yeniden koşuda "içerik aynı → atlandi" görünürler). */
type OncekiYazilan = { yeni: number; guncellendi: number; parca: number; uyari: number; kimlikler: Set<string> };
const bosOncekiYazilan = (): OncekiYazilan => ({ yeni: 0, guncellendi: 0, parca: 0, uyari: 0, kimlikler: new Set() });

/** Bir geçişin belge izi: `onceki` = önceki (yarım kalan) geçişlerde bu çalıştırmanın yazdığı belge kimlikleri; `yazilan` = bu geçişte `yeni`/`guncellendi` yazılanlar. */
type GecisIzi = { onceki: ReadonlySet<string>; yazilan: string[] };

/** Yarım kalan (`kota`) geçişin yazdıklarını sonraki geçişlere taşır. */
function oncekiyeEkle(onceki: OncekiYazilan, s: PartiSonucu): void {
  for (const k of ["yeni", "guncellendi", "parca", "uyari"] as const) onceki[k] += s[k];
  for (const kimlik of s.yazilan) onceki.kimlikler.add(kimlik);
}

/**
 * Bir partinin SON (tamamlanan) geçişini toplama ekler. Kota ile yarım kalan geçişlerde yazılan belgeler yeniden koşuda "içerik aynı → atlandi" olur; `belge` sayacı zaten bütün parti belgesini sayar.
 * Bu yüzden yarım geçişlerin `belge`/`atlandi`/`satir` sayaçları toplanmaz, yalnız o geçişte YAZILAN belgeler (`yeni`, `guncellendi`, `parca`, `uyari`) eklenir. Son geçişte o belgeler "atlandi"
 * SAYILMAZ (`belgeyiYaz`, `GecisIzi.onceki`): `atlandi`dan sonradan düşmek yerine hiç eklenmez, böylece `atlandi` hiçbir zaman negatif olmaz ve uykuda canlıdan TAM kayıt gelen (`canli_var`) bir belge
 * başka bir belgenin `atlandi`sını azaltmaz. (`yeni` yazılmış belge `canli_var` ise: `yeni` o belgenin bir kez yazıldığını, `canli_var` şimdiki sahibinin canlı kayıt olduğunu söyler.)
 */
function partiyiTopla(hedef: Sayaclar, son: Sayaclar, onceki: OncekiYazilan): void {
  topla(hedef, son);
  hedef.yeni += onceki.yeni;
  hedef.guncellendi += onceki.guncellendi;
  hedef.parca += onceki.parca;
  hedef.uyari += onceki.uyari;
}

/** Bilerek durma (bekleme çözmez): neden `durdu:<neden>` olarak yazılır, Workflow yeniden denenmez. */
class TohumDurdu extends Error {
  constructor(readonly neden: string) {
    super(`tohum_durdu: ${neden}`);
    this.name = "TohumDurdu";
  }
}

type DenizBelgesi = {
  id: string;
  /** Belge kimliği (`belgeKimligi`): çakışma çözümü ve canlı kayıt denetimi bununla yapılır. */
  kimlik: string;
  tur: string;
  no: string;
  /** `maddeler.parquet`ta ilk satır ve satır sayısı. */
  bas: number;
  n: number;
  /** `mevzuat.parquet`ta satır sırası; yoksa -1. */
  belge: number;
  /** `mevzuat.parquet` `tertip` (Düstur tertibi); satır ya da değer yoksa `null`. */
  tertip: number | null;
};

type DenizDizini = {
  partiler: DenizBelgesi[][];
  belge: number;
  maddesiz: number;
  eskiSeri: number;
  seriGecersiz: number;
  seriBilinmiyor: number;
  cakisma: number;
  cakismaNumara: number;
  tertipCeliskisi: number;
  seriIleCozulen: number;
};

// --- yardımcılar ------------------------------------------------------------------------------------------------

const metinMi = (x: unknown): x is string => typeof x === "string";

/** Parquet kimlik/numara hücresi → boş olmayan düz metin (metin, sayı ya da bigint kabul edilir); yoksa `null`. */
function kimlikMetni(x: unknown): string | null {
  if (typeof x === "string") return x.trim() === "" ? null : x.trim();
  if (typeof x === "number" && Number.isSafeInteger(x)) return String(x);
  if (typeof x === "bigint") return x.toString();
  return null;
}

/** Parquet tam sayı hücresi (INT64 → `bigint`, INT32 → sayı, ya da rakam metni) → güvenli tam sayı; yoksa `null`. */
function tamSayi(x: unknown): number | null {
  if (typeof x === "bigint") return x >= 0n && x <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(x) : null;
  if (typeof x === "number") return Number.isSafeInteger(x) && x >= 0 ? x : null;
  if (typeof x === "string" && /^\d{1,9}$/.test(x.trim())) return Number(x.trim());
  return null;
}

/**
 * `islenemeyen` hücresi işaretli mi? Gerçek sütun METİNDİR (UTF8; `""` = işlenemeyen hüküm yok, doluysa hükmü anlatır: Görev 9 düzeltme turu 1'de altbilgiden doğrulandı); öteki türler
 * (mantıksal, sayı, liste) savunma amaçlı kabul edilir: `true`, sıfırdan farklı sayı, boş olmayan liste ve `0`/`false`/`hayır`/`yok`/boş dışındaki metin işaretlidir.
 */
export function isaretliMi(x: unknown): boolean {
  if (typeof x === "boolean") return x;
  if (typeof x === "number") return Number.isFinite(x) && x !== 0;
  if (typeof x === "bigint") return x !== 0n;
  if (typeof x === "string") return !["", "0", "false", "hayır", "hayir", "yok", "no"].includes(x.trim().toLowerCase());
  if (Array.isArray(x)) return x.length > 0;
  return false;
}

/** Kod noktası sınırında (vekil çifti bölünmez) en çok `azami` UTF-16 kod birimi. */
function kisalt(metin: string, azami: number): { metin: string; kesik: boolean } {
  if (metin.length <= azami) return { metin, kesik: false };
  let son = azami;
  const c = metin.charCodeAt(son - 1);
  if (c >= 0xd800 && c <= 0xdbff) son--;
  return { metin: metin.slice(0, son), kesik: true };
}

/** Hugging Face adresi: `resolve/<commit>/<yol>` (sabit commit; her yol parçası kodlanır). */
export function tohumUrl(depo: string, commit: string, yol: string): string {
  return `https://huggingface.co/datasets/${depo}/resolve/${commit}/${yol.split("/").map(encodeURIComponent).join("/")}`;
}

/** Kalıcı Hugging Face/Parquet hatası yeniden denenmez; geçici olan (ağ, 5xx) olduğu gibi yayılır. */
function kaliciysaDurdur(hata: unknown): unknown {
  return hata instanceof ParquetHatasi && hata.kalici ? new NonRetryableError(hata.neden) : hata;
}

/** `is_durumu` tek satırını yazar (upsert). Yalnız durum alanları; metin yok. */
async function durumYaz(ab: ArsivBaglami, alanlar: Record<string, string | number | boolean | null>): Promise<void> {
  await ab.env.ARSIV_SICAK.prepare(
    "INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme",
  )
    .bind(TOHUM_DURUM_ADI, JSON.stringify(alanlar), istanbulZamani(ab.saat()))
    .run();
}

/**
 * Mevzuat künyesi (canlı Bedesten künyesiyle aynı alanlar). `rg_tarihi`, `rg_sayisi` ve `gerekce_id` HİÇ doldurulmaz (`null`): tohum bu bilgilere güvenilir kaynak değildir (`rg_tarihi`: 215 boş, karışık
 * biçim). `tertip` verilirse künyeye canlı Bedesten künyesiyle aynı biçimde (metin) yazılır. Kanun için numara normalleşir (baştaki sıfırlar atılır) ve `tr_uri` künyeden üretilir (`kunyedenUri`);
 * 1960 öncesi kanunda canlı künyedeki gibi `null`dur. Geçersiz alanlar `ZodError` verir.
 */
export function mevzuatKunyesi(k: { kaynak: string; kimlik: string; no: string; ad: string; tur: string; resmiLink: string; tertip?: number | null }): MevzuatKunye {
  const taslak = MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: k.kaynak,
    kimlik: k.kimlik,
    mevzuat_no: k.no,
    ad: k.ad,
    tur: k.tur,
    tertip: k.tertip === undefined || k.tertip === null ? null : String(k.tertip),
    rg_tarihi: null,
    rg_sayisi: null,
    gerekce_id: null,
    resmi_link: k.resmiLink,
    tr_uri: null,
  });
  const uri = kunyedenUri(taslak);
  const normalNo = uri === null ? taslak.mevzuat_no : (ayristir(uri)?.parcalar.no ?? taslak.mevzuat_no);
  return MevzuatKunye.parse({ ...taslak, mevzuat_no: normalNo, tr_uri: eskiSeriKanunuMu(taslak) ? null : uri });
}

/** Deniz1923 künyesi: kimlik, kaynak ve resmî bağlantı canlı Bedesten kaydıyla aynıdır (`mevzuat_id` = Bedesten `mevzuatId`). */
function denizKunyesi(id: string, tur: string, no: string, ad: string, tertip: number | null): MevzuatKunye {
  return mevzuatKunyesi({
    kaynak: BEDESTEN_KAYNAGI,
    kimlik: `${BEDESTEN_KIMLIK_ONEKI}:${id}`,
    no,
    ad,
    tur,
    tertip,
    resmiLink: BEDESTEN_RESMI_LINK_SABLONU.replace("{mevzuat_id}", encodeURIComponent(id)),
  });
}

/** Bir çalıştırmanın `alinma_zamani`: şimdi, UTC (`...Z`, ms). Yalnız `step.do` içinde çağrılır. */
const alinmaZamani = async (ab: ArsivBaglami): Promise<string> => ab.saat().toISOString();

/**
 * Verilen kimliklerden CANLIDAN okunmuş TAM kaydı olanlar. Tohum bunları yazmaz (bkz. dosya başı "CANLI KAYDI EZME"). Tek sorgu: kimlikler `json_each` ile verilir.
 */
async function canliTamKayitlar(ab: ArsivBaglami, kimlikler: readonly string[]): Promise<Set<string>> {
  if (kimlikler.length === 0) return new Set();
  const r = await ab.env.ARSIV_SICAK.prepare("SELECT kimlik FROM belge WHERE tamlik = 'tam' AND kaynak_kolu IN ('canli', 'arsiv_sicak') AND kimlik IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(kimlikler))
    .all<{ kimlik: string }>();
  return new Set(r.results.map((s) => s.kimlik));
}

/** Verilen kimliklerden Deniz1923 tohumundan yazılmış olanlar (mvdelibas'ın "kanun ikinci kaynaktan tekrar yazılmaz" denetimi). */
async function ilkKaynaktaOlanlar(ab: ArsivBaglami, kimlikler: readonly string[]): Promise<Set<string>> {
  if (kimlikler.length === 0) return new Set();
  const r = await ab.env.ARSIV_SICAK.prepare("SELECT kimlik FROM belge WHERE kaynak_kolu = 'arsiv_tohum' AND kaynak = ?2 AND kimlik IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(kimlikler), DENIZ_KAYNAK_ADI)
    .all<{ kimlik: string }>();
  return new Set(r.results.map((s) => s.kimlik));
}

/** `belgeYaz` `kota` döndü: parti yarım bırakılır (bkz. `kotaSonucu`). */
class TohumKotasi extends Error {
  constructor(readonly neden: "sicak_tavan" | "d1_yazilan_satir") {
    super(`tohum_kotasi: ${neden}`);
    this.name = "TohumKotasi";
  }
}

/**
 * Bir belgeyi `belgeYaz` ile yazar ve sayaçlara işler. `kota` durumu yukarı fırlatılır (`TohumKotasi`; o belge yazılmamıştır, sayılmaz); `RangeError` (geçersiz künye vb.) belirleyicidir:
 * belge `hata` sayılır, parti sürer. D1 hataları yayılır (adım yeniden denenir).
 */
async function belgeyiYaz(ab: ArsivBaglami, yaz: typeof belgeYaz, girdi: BelgeYazGirdisi, ist: Sayaclar, iz: GecisIzi): Promise<void> {
  ist.belge++;
  let sonuc: Awaited<ReturnType<typeof belgeYaz>>;
  try {
    sonuc = await yaz(ab, girdi);
  } catch (hata) {
    if (hata instanceof RangeError) {
      ist.hata++;
      gunluk(ab, "tohum_belge_hatasi", { kaynak: girdi.kaynak, kunye_kimlik: girdi.belge.kunye !== null && "kimlik" in girdi.belge.kunye ? girdi.belge.kunye.kimlik : "", neden: hata.message });
      return;
    }
    throw hata;
  }
  if (sonuc.durum === "kota") {
    ist.belge--;
    throw new TohumKotasi(sonuc.uyari === "sicak_tavan" ? "sicak_tavan" : "d1_yazilan_satir");
  }
  if (sonuc.durum === "atlandi") {
    // Önceki (yarım kalan) geçişte BU çalıştırma yazdıysa belge orada `yeni`/`guncellendi` sayıldı (`partiyiTopla`): burada tekrar "atlandi" sayılmaz.
    if (!iz.onceki.has(sonuc.kimlik)) ist.atlandi++;
  } else {
    if (sonuc.durum === "yeni") ist.yeni++;
    else ist.guncellendi++;
    iz.yazilan.push(sonuc.kimlik);
  }
  ist.parca += sonuc.parca;
  if (sonuc.uyari === "tavan_denetimi_yapilamadi") ist.uyari++;
  if (sonuc.kesildi === true || girdi.tamlik === "kismi") ist.kismi++;
  if (sonuc.kesildi === true) ist.kesildi++;
}

/** Parti `TohumKotasi` ile yarım kalırsa sonuç: `d1_yazilan_satir` ise bir sonraki dönem başı (devam), `sicak_tavan` ise beklemek çözmez. */
function kotaSonucu(ab: ArsivBaglami, ist: Sayaclar, iz: GecisIzi, k: TohumKotasi): PartiSonucu {
  const devam = k.neden === "d1_yazilan_satir" ? sonrakiDonemBasi("d1_yazilan_satir", ab.saat()).toISOString() : null;
  return { ...ist, durum: "kota", neden: k.neden, devam, yazilan: iz.yazilan };
}

/** Deniz1923 `kaynak_veri` JSON'u (kararlı: zaman damgası yok). Ham alanlar `KAYNAK_ALAN_AZAMI` ile sınırlıdır. */
function denizKaynakVeri(t: DenizTohumu, id: string, ek: { degisiklik_tablosu: string | null; dipnotlar: string | null }): string {
  const kesik: string[] = [];
  const alan = (ad: "degisiklik_tablosu" | "dipnotlar"): string | null => {
    const v = ek[ad];
    if (v === null) return null;
    const k = kisalt(v, KAYNAK_ALAN_AZAMI);
    if (k.kesik) kesik.push(ad);
    return k.metin;
  };
  const degisiklik = alan("degisiklik_tablosu");
  const dipnot = alan("dipnotlar");
  return JSON.stringify({
    veri_seti: t.depo,
    hf_commit: t.commit,
    goruntu_tarihi: t.goruntuTarihi,
    lisans: t.lisans,
    kaynak_dosya: t.maddeler,
    mevzuat_id: id,
    ...(degisiklik === null ? {} : { degisiklik_tablosu: degisiklik }),
    ...(dipnot === null ? {} : { dipnotlar: dipnot }),
    ...(kesik.length === 0 ? {} : { kesik }),
  });
}

// --- tohum denetimleri -------------------------------------------------------------------------------------------

/** `kanunUri` (tr-uri.ts) önekine bağlıdır; test eşitliği denetler. */
export const KANUN_URI_ONEKI = "tr://kanun/";

const COMMIT_KALIBI = /^[0-9a-f]{40}$/;

/** Bir kaynağın çalışmaya hazır olduğunu denetler (kapalı başarısız): lisans izin listesinde, commit 40 haneli, (mvdelibas) dosya listesi dolu. */
function tohumuDenetle(ad: TohumKaynagi, t: Tohumlar[TohumKaynagi]): void {
  if (!IZINLI_LISANSLAR.includes(t.lisans)) throw new TohumDurdu("tohum_lisansi_uygun_degil");
  if (t.commit === null || !COMMIT_KALIBI.test(t.commit)) throw new TohumDurdu("tohum_commit_sabit_degil");
  if (ad === "mvdelibas" && (t as MvdelibasTohumu).dosyalar.length === 0) throw new TohumDurdu("tohum_dosyalari_belirsiz");
  // Görüntü tarihi commit ile birlikte kaydedilir (`kaynak_veri.goruntu_tarihi`): yoksa ya da takvimde var olan bir gün değilse kaynak çalışmaz. `Date.parse` yetmez (V8 `2026-02-31`i
  // bir sonraki aya taşırarak kabul eder); katı `Tarih` şeması (biçim + takvimde var olan gün) kullanılır.
  if (!Tarih.safeParse(t.goruntuTarihi).success) throw new TohumDurdu("tohum_goruntu_tarihi_gecersiz");
}

function yukuCoz(yuk: MevzuatTohumYuku | null | undefined): TohumKaynagi[] {
  if (yuk?.kaynaklar === undefined) return ["deniz1923"];
  if (!Array.isArray(yuk.kaynaklar)) throw new NonRetryableError("tohum_kaynaklar_gecersiz");
  for (const k of yuk.kaynaklar) if (!(TOHUM_KAYNAKLARI as readonly string[]).includes(k)) throw new NonRetryableError("tohum_kaynagi_bilinmiyor");
  return TOHUM_KAYNAKLARI.filter((k) => (yuk.kaynaklar as string[]).includes(k)); // sıra her zaman TOHUM_KAYNAKLARI sırasıdır (Deniz1923 önce)
}

// --- Deniz1923 ---------------------------------------------------------------------------------------------------

/**
 * Dizin adımı: `maddeler.parquet`ın kimlik sütunları ardışık kosulara ayrılır (aynı `mevzuat_id` ardışık olmalı; değilse `maddeler_gruplu_degil`), `mevzuat.parquet`ın `mevzuat_id` ve `tertip`
 * sütunları satır sırasına eşlenir, kanun serisi süzülür ve aynı belge kimliğine düşen belgeler çözülür (dosya başı "KANUN SERİSİ"), belgeler partilere bölünür. Metin okunmaz (yalnız kısa kimlik
 * sütunları).
 */
async function denizDizini(ab: ArsivBaglami, t: DenizTohumu): Promise<DenizDizini> {
  let maddeler: ParquetDosyasi;
  let belgeler: ParquetDosyasi;
  try {
    maddeler = await parquetAc(ab, tohumUrl(t.depo, t.commit, t.maddeler), MADDELER_DIZIN_SEMASI);
    belgeler = await parquetAc(ab, tohumUrl(t.depo, t.commit, t.belgeler), BELGELER_DIZIN_SEMASI);
  } catch (hata) {
    throw kaliciysaDurdur(hata);
  }

  const kosular: Array<{ id: string; tur: string; no: string; bas: number; n: number }> = [];
  const gorulen = new Set<string>();
  let su: (typeof kosular)[number] | null = null;
  let i = 0;
  try {
    for await (const s of maddeler.oku(0, maddeler.satirSayisi, { pencereSatir: 10_000 })) {
      const id = kimlikMetni(s.mevzuat_id);
      if (id === null) throw new NonRetryableError("deniz_mevzuat_id_yok");
      if (su !== null && su.id === id) su.n++;
      else {
        if (gorulen.has(id)) throw new NonRetryableError("maddeler_gruplu_degil");
        gorulen.add(id);
        su = { id, tur: kimlikMetni(s.tur) ?? "", no: kimlikMetni(s.mevzuat_no) ?? "", bas: i, n: 1 };
        kosular.push(su);
      }
      i++;
    }
  } catch (hata) {
    throw kaliciysaDurdur(hata);
  }

  const belgeSirasi = new Map<string, number>();
  const tertipler = new Map<string, number | null>();
  /** Birden çok satırda, birbirinden FARKLI tertiplerle geçen `mevzuat_id`ler: ilk satırı seçmek dosya sırasına bağlı olurdu (bkz. dosya başı "KANUN SERİSİ"); belge hiç yazılmaz. */
  const celisenTertip = new Set<string>();
  let b = 0;
  try {
    for await (const s of belgeler.oku(0, belgeler.satirSayisi, { pencereSatir: 10_000 })) {
      const id = kimlikMetni(s.mevzuat_id);
      if (id !== null) {
        const tertip = tamSayi(s.tertip);
        if (!belgeSirasi.has(id)) {
          belgeSirasi.set(id, b);
          tertipler.set(id, tertip);
        } else if (tertipler.get(id) !== tertip) celisenTertip.add(id); // aynı tertiple tekrarlanan satır çelişki değildir (seri kararı değişmez)
      }
      b++;
    }
  } catch (hata) {
    throw kaliciysaDurdur(hata);
  }
  let maddesiz = belgeSirasi.size;
  for (const k of kosular) if (belgeSirasi.has(k.id)) maddesiz--;

  // Belge kimliği, kanun serisi ve çakışma (dosya başı "KANUN SERİSİ"). Sezgisel kazanan YOKTUR.
  let eskiSeri = 0; // kaynak kimliğiyle yazılan 1960 öncesi kanun
  const adaylar: DenizBelgesi[] = [];
  const celiskili: string[] = []; // `maddeler.parquet`ta maddesi olan ve tertibi çelişkili belgeler (`mevzuat_id`, dosya sırasıyla)
  for (const k of kosular) {
    if (celisenTertip.has(k.id)) {
      celiskili.push(k.id);
      continue;
    }
    const tertip = tertipler.get(k.id) ?? null;
    let kimlik: string;
    try {
      const kunye = denizKunyesi(k.id, k.tur, k.no, "", tertip);
      kimlik = belgeKimligi(kunye);
      if (eskiSeriKanunuMu(kunye)) eskiSeri++;
    } catch {
      throw new NonRetryableError("deniz_kunye_kurulamadi"); // tür/numara okunamayan belge: veri biçimi bozuk
    }
    adaylar.push({ id: k.id, kimlik, tur: k.tur, no: k.no, bas: k.bas, n: k.n, belge: belgeSirasi.get(k.id) ?? -1, tertip });
  }
  const kanunMu = (a: DenizBelgesi): boolean => a.kimlik.startsWith(KANUN_URI_ONEKI);
  /** Yazılabilir belge: kimliği `tr://kanun/<no>` olmayan her belge (1960 öncesi kanun da); o kimlikte yalnız 1960 sonrası serisi (`guncelKanunTertipleri`). */
  const yazilabilirMi = (a: DenizBelgesi): boolean => !kanunMu(a) || (a.tertip !== null && t.guncelKanunTertipleri.includes(a.tertip));
  const gruplar = new Map<string, DenizBelgesi[]>();
  for (const a of adaylar) {
    const g = gruplar.get(a.kimlik);
    if (g === undefined) gruplar.set(a.kimlik, [a]);
    else g.push(a);
  }
  let seriGecersiz = 0;
  let seriBilinmiyor = 0;
  let cakisma = 0;
  let cakismaNumara = 0;
  let seriIleCozulen = 0;
  const yazilacak = new Set<string>(); // `mevzuat_id`
  for (const [kimlik, grup] of gruplar) {
    const guncel = grup.filter(yazilabilirMi);
    for (const a of grup) {
      if (yazilabilirMi(a)) continue;
      if (a.tertip === null) seriBilinmiyor++;
      else seriGecersiz++;
    }
    if (grup.length > 1) {
      const sonuc = guncel.length === 1 ? "seri_ile_cozuldu" : "hicbiri_yazilmadi";
      gunluk(ab, "kimlik_cakismasi", { kimlik, sonuc, belgeler: grup.map((a) => `${a.id}:t${a.tertip ?? "?"}:n${a.n}`).join(",") });
    }
    if (guncel.length === 1) {
      yazilacak.add((guncel[0] as DenizBelgesi).id);
      if (grup.length > 1) seriIleCozulen++;
    } else if (guncel.length > 1) {
      cakisma += guncel.length; // aynı seride aynı kimlik: HİÇBİRİ yazılmaz (hangisinin doğru olduğu bilinemez)
      cakismaNumara++;
    }
  }
  if (celiskili.length > 0) {
    // Günlüğe en çok `GUNLUK_KIMLIK_AZAMI` kimlik yazılır (satır boyutu); sayı her zaman tamdır.
    gunluk(ab, "tertip_celiskisi", { belge: celiskili.length, kimlikler: celiskili.slice(0, GUNLUK_KIMLIK_AZAMI).join(","), kesik: celiskili.length > GUNLUK_KIMLIK_AZAMI });
  }
  const secilen = adaylar.filter((a) => yazilacak.has(a.id));
  gunluk(ab, "kanun_serisi_ozeti", {
    belge: secilen.length,
    eski_seri: eskiSeri,
    seri_gecersiz: seriGecersiz,
    seri_bilinmiyor: seriBilinmiyor,
    cakisma,
    cakisma_numara: cakismaNumara,
    tertip_celiskisi: celiskili.length,
    seri_ile_cozulen: seriIleCozulen,
  });

  const partiler: DenizBelgesi[][] = [];
  let satir = 0;
  for (const a of secilen) {
    const son = partiler[partiler.length - 1];
    if (son === undefined || son.length >= PARTI_AZAMI_BELGE || satir + a.n > PARTI_AZAMI_SATIR) {
      partiler.push([a]);
      satir = a.n;
    } else {
      son.push(a);
      satir += a.n;
    }
  }
  return { partiler, belge: secilen.length, maddesiz, eskiSeri, seriGecersiz, seriBilinmiyor, cakisma, cakismaNumara, tertipCeliskisi: celiskili.length, seriIleCozulen };
}

// `madde_baslik` hücresi TEMİZ DEĞİLDİR: veri seti iki `MADDE` satırı arasında başlık sandığı her şeyi boşlukla birleştirip hücreye koyar ve önceki maddenin metninden düşürür. ÖLÇÜLDÜ (27.437 dolu hücre):
// 247'si önceki maddenin son cümlesiyle ya da kaldırılmış bendiyle başlar (TMK m.734: `… bir yıl geçmekle düşer.[39] c. Kullanılması`), birkaç yüzü önceki maddenin bentleri, cetveli ya da metinde satırı olmayan maddelerdir.

/** `[39]`, `8`; bitişik iki dipnot `2021` (2575 m.15: `20` ve `21`). */
const DIPNOT = "(?: ?\\[[0-9]{1,3}\\]|[0-9]{1,4}(?![0-9]))";
/** Hücrenin içindeki bölüm satırı (`… Türkiye Varlık Fonu ALTINCI KISIM BAKANLIKLAR …`). */
const BOLUM = " \\p{Lu}+ (?:KİTAP|KISIM|BÖLÜM|AYIRIM)";
/**
 * Önceki maddenin bittiği yer, dört biçimden biri: noktası ardında dipnot imi olan söz; noktalanmış yüklem (`… seçilir.`, `… zorundadır.”`; dipnotsuz başka söz başlık olabilir: İİK m.121 `Paraya çevirmenin diğer tarzı.`); noktası unutulmuş
 * yüklem, ardında büyük harf ya da hücrenin sonu (`… sorumludurlar Yabancı …`; `Yenilenebilir Kaynaklar` değil), `-nır` ile biteni yalnız bölüm satırının önünde (TMK m.717: `… belirlenir İKİNCİ AYIRIM …`; `Rehinli Taşınır Sicili` addır);
 * kaldırılmış bent (`a) (Mülga: … md.)`). `(Ek: …)` bitirmez: ardından bendin kendi metni gelir.
 */
const ONCEKININ_SONU = new RegExp(`(?:\\p{Ll}{3}[)”"’]?\\.${DIPNOT}+|[ıiuü]r\\.[”"]?|${NOKTASIZ_YUKLEM}(?= \\p{Lu}|$)|n[ıiuü]r,?(?=${BOLUM})|\\([^()]*(?:Mülga|İptal)[^()]*\\)${DIPNOT}*)(?= |$)`, "gu");
/** Metinde satırı olmayan madde: `MADDE 34 ilâ 37 – (… işlenmiştir.)`; 3146'da `adde 34 –` yazılmış. */
const MADDE_SATIRI = /(?:^| )(?:MADDE|M?adde|(?:Ek|Geçici|Mükerrer|Muvakkat) madde) ?[(0-9–-]/;
/** Başlık olamayan kalan: önceki maddeye eklenmiş bent (`d) (Ek: … md.) …`) ya da cetvel hücreleri (yan yana iki sayı). */
const EKLI_BENT_YA_DA_CETVEL = /^[^ ]{1,5} ?[.)–-] ?\((?:Ek|Değişik)|[0-9] [0-9]/;
/** Bundan uzun hücre cetvel ya da kanunun künyesiyle birleşmiştir (633 m.1); konan en uzun başlık satırı 186 karakterdir. */
const HUCRE_BASLIK_AZAMI = 200;
const BENT_SIRASI = "abcçdefgğhıijklmnoöprsştuüvyz";
const BENT = /(?:^| )\p{Ll}\) /u;
const HUCREDE_BOLUM = new RegExp(BOLUM, "u");

/** Hücre, önceki maddenin yarım kalan metnini mi sürdürüyor: iki noktadan sonraki cetvel ya da son bendin ardından gelen bent (`ç) …` → `d) …`)? */
function oncekiniSurdurur(onceki: string, hucre: string): boolean {
  const satir = onceki.trimEnd().split("\n").at(-1)!.trim();
  return satir.endsWith(":") || (satir[1] === ")" && hucre[1] === ")" && BENT_SIRASI.includes(satir[0]!) && BENT_SIRASI.indexOf(hucre[0]!) === BENT_SIRASI.indexOf(satir[0]!) + 1);
}

/** Hücre, kaynaktaki yerlerine ayrılmış: `onceki` önceki maddenin düşürülmüş sonu, `baslik` bu maddenin başlık satırları (boşsa hücrede başlık olduğu anlaşılan bir şey yoktur). */
function hucreyiAyir(hucre: unknown, oncekiMetin: string): { onceki: string; baslik: string[] } {
  const duz = metinMi(hucre) ? hucre.replace(/\s+/g, " ").trim() : "";
  if (MADDE_SATIRI.test(duz)) return { onceki: "", baslik: [] };
  const son = [...duz.matchAll(ONCEKININ_SONU)].at(-1);
  let kesim = son === undefined ? 0 : son.index + son[0].length;
  if (BENT.test(duz.slice(0, kesim)) && duz.slice(kesim).search(BENT) === 0) {
    // Liste kesimde bitmiyor. Bittiği yeri ancak bölüm satırı gösterir (son bent ile başlık arasında ayraç yoktur); o yoksa hiçbir bent geri verilmez: yarım liste tam gibi durur.
    const bolum = duz.slice(kesim).search(HUCREDE_BOLUM);
    if (bolum < 0) return { onceki: "", baslik: [] };
    kesim += bolum;
  }
  const onceki = duz.slice(0, kesim);
  const kalan = duz.slice(kesim).trim();
  const baslikDegil = kalan === "" || kalan.length > HUCRE_BASLIK_AZAMI || EKLI_BENT_YA_DA_CETVEL.test(kalan) || (kesim === 0 && oncekiniSurdurur(oncekiMetin, kalan));
  return { onceki: oncekiMetin.includes(onceki) ? "" : onceki, baslik: baslikDegil ? [] : (birlesikBasligiAyir(kalan) ?? []) };
}

/**
 * Belgenin tam metni: her maddenin üstünde, kaynağın yazdığı gibi ayrı satırlarda kenar başlığı. Yalnız `parcala`nın O MADDENİN başlığı saydığı satır konur (aynı kural, `kenarBasligi`): öbürü önceki maddenin parçasına
 * girerdi. Metni `MADDE N` satırıyla başlamayan satıra (başlığı zaten yazılıysa da) bir şey konmaz. Konmayan hücre metinde yoktur (1.196 hücre: 401'inde metinde satırı olmayan bir madde
 * vardır, en az 43'ünde ardındaki maddenin başlığı da onunla yitiyor, 213 m.87; kalanı bölüm satırı, önceki maddenin bentleri, yakınında başka başlık olmayan ya da biçimi tanınmayan başlık).
 */
export function denizMetni(maddeler: readonly { baslik: unknown; metin: string }[]): string {
  const satirlar = maddeler.map(({ baslik, metin }, i) => ({ ...hucreyiAyir(baslik, maddeler[i - 1]?.metin ?? ""), metin }));
  const kur = (metni: (m: string) => string): { metin: string; ofsetler: number[] } => {
    let metin = "";
    const ofsetler = satirlar.map((s) => {
      metin += `${metin === "" ? "" : "\n\n"}${s.onceki === "" ? "" : `${s.onceki}\n\n`}${s.baslik.map((b) => `${b}\n`).join("")}`;
      const ofset = metin.length;
      metin += metni(s.metin);
      return ofset;
    });
    return { metin, ofsetler };
  };
  const { metin, ofsetler } = kur((m) => satirlaraHazirla(m, "mevzuat"));
  const { basliklar } = maddeDizini(metin, true);
  const sira = new Map(basliklar.map((b, i) => [b.ofset, i]));
  satirlar.forEach((s, i) => {
    if (kenarBasligi(metin, basliklar, sira.get(ofsetler[i]!) ?? -1) !== s.baslik.join("\n")) s.baslik = [];
  });
  return kur((m) => m).metin;
}

/** Bir Deniz1923 partisini yazar. Bütün belgeler sırayla işlenir; kota dolarsa yarım kalır (yazılanlar yazılmıştır). */
async function denizPartisi(ab: ArsivBaglami, t: DenizTohumu, parti: readonly DenizBelgesi[], zaman: string, bag: TohumBagimliliklari, onceki: ReadonlySet<string>): Promise<PartiSonucu> {
  const yaz = bag.belgeYaz ?? belgeYaz;
  const ist = bosSayaclar();
  const iz: GecisIzi = { onceki, yazilan: [] };
  let maddeler: ParquetDosyasi;
  let belgeler: ParquetDosyasi | null = null;
  try {
    maddeler = await parquetAc(ab, tohumUrl(t.depo, t.commit, t.maddeler), MADDELER_SEMASI);
    if (parti.some((b) => b.belge >= 0)) belgeler = await parquetAc(ab, tohumUrl(t.depo, t.commit, t.belgeler), BELGELER_SEMASI);
  } catch (hata) {
    throw kaliciysaDurdur(hata);
  }
  const canli = await canliTamKayitlar(
    ab,
    parti.map((b) => b.kimlik),
  );

  try {
    for (const b of parti) {
      if (canli.has(b.kimlik)) {
        ist.canli_var++;
        continue;
      }
      const satirlar: { baslik: unknown; metin: string }[] = [];
      let ad = "";
      let islenemeyen = false;
      try {
        for await (const r of maddeler.oku(b.bas, b.bas + b.n)) {
          if (kimlikMetni(r.mevzuat_id) !== b.id) throw new NonRetryableError("deniz_dizin_uyusmuyor");
          ist.satir++;
          if (ad === "" && metinMi(r.mevzuat_adi)) ad = r.mevzuat_adi.trim();
          if (metinMi(r.metin) && r.metin.trim() !== "") satirlar.push({ baslik: r.madde_baslik, metin: r.metin });
        }
      } catch (hata) {
        throw kaliciysaDurdur(hata);
      }
      let degisiklik: string | null = null;
      let dipnotlar: string | null = null;
      if (belgeler !== null && b.belge >= 0) {
        try {
          for await (const r of belgeler.oku(b.belge, b.belge + 1)) {
            if (kimlikMetni(r.mevzuat_id) !== b.id) throw new NonRetryableError("deniz_dizin_uyusmuyor");
            if (isaretliMi(r.islenemeyen)) islenemeyen = true;
            degisiklik = metinMi(r.degisiklik_tablosu) && r.degisiklik_tablosu !== "" ? r.degisiklik_tablosu : null;
            dipnotlar = metinMi(r.dipnotlar) && r.dipnotlar !== "" ? r.dipnotlar : null;
          }
        } catch (hata) {
          throw kaliciysaDurdur(hata);
        }
      }
      if (satirlar.length === 0) {
        ist.bos++;
        continue;
      }
      let kunye: MevzuatKunye;
      try {
        kunye = denizKunyesi(b.id, b.tur, b.no, ad, b.tertip);
      } catch {
        ist.hata++;
        gunluk(ab, "tohum_kunye_kurulamadi", { kaynak: DENIZ_KAYNAK_ADI, mevzuat_id: b.id });
        continue;
      }
      const metin = denizMetni(satirlar);
      await belgeyiYaz(
        ab,
        yaz,
        {
          belge: { kunye, mime: "text/plain", metin, ham_sha256: await sha256Hex(metin), ham_b64: null, uyarilar: [] },
          kaynak: DENIZ_KAYNAK_ADI,
          kaynak_kolu: "arsiv_tohum",
          tamlik: islenemeyen ? "kismi" : "tam",
          alinma_zamani: zaman,
          kaynak_veri: denizKaynakVeri(t, b.id, { degisiklik_tablosu: degisiklik, dipnotlar }),
          vektorle: true,
        },
        ist,
        iz,
      );
    }
  } catch (hata) {
    if (hata instanceof TohumKotasi) return kotaSonucu(ab, ist, iz, hata);
    throw hata;
  }
  gunluk(ab, "tohum_parti_tamam", { kaynak: DENIZ_KAYNAK_ADI, belge: ist.belge, yeni: ist.yeni, guncellendi: ist.guncellendi, atlandi: ist.atlandi, parca: ist.parca, canli_var: ist.canli_var, hata: ist.hata });
  return { ...ist, durum: "tamam", neden: null, devam: null, yazilan: [] };
}

// --- mvdelibas ---------------------------------------------------------------------------------------------------

type MvdelibasBelgesi = { id: string; tur: string; no: string; ad: string; paragraflar: string[]; atiflar: string[]; karakter: number; kesik: boolean };

function mvdelibasKunyesi(d: MvdelibasBelgesi): MevzuatKunye {
  return mevzuatKunyesi({ kaynak: MVDELIBAS_KAYNAK_ADI, kimlik: `${MVDELIBAS_KAYNAK_ADI}:${d.id}`, no: d.no, ad: d.ad === "" ? d.id : d.ad, tur: d.tur, resmiLink: MEVZUAT_ARAMA_SAYFASI });
}

function mvdelibasKaynakVeri(t: MvdelibasTohumu, d: MvdelibasBelgesi): string {
  return JSON.stringify({
    veri_seti: t.depo,
    hf_commit: t.commit,
    ...(t.goruntuTarihi === null ? {} : { goruntu_tarihi: t.goruntuTarihi }),
    lisans: t.lisans,
    belge_id: d.id,
    ...(d.atiflar.length === 0 ? {} : { atif: d.atiflar }),
    ...(d.kesik ? { kesik: ["metin"] } : {}),
  });
}

/**
 * Bir mvdelibas partisi: `imlec` satırından başlayarak en çok `MVDELIBAS_PARTI_BELGE` belge (ya da satır/karakter sınırı) okur; belge satırları ARDIŞIKTIR (`belge_id` değişince belge biter).
 * Sonraki parti belge sınırından başlar (`sonraki`). Aynı kanun Deniz1923'te varsa belge atlanır (`ikinci_kaynak`).
 */
async function mvdelibasPartisi(
  ab: ArsivBaglami,
  t: MvdelibasTohumu,
  yol: string,
  imlec: number,
  zaman: string,
  bag: TohumBagimliliklari,
  onceki: ReadonlySet<string>,
): Promise<MvdelibasPartisi> {
  if (t.commit === null) throw new NonRetryableError("tohum_commit_sabit_degil");
  const yaz = bag.belgeYaz ?? belgeYaz;
  const ist = bosSayaclar();
  const iz: GecisIzi = { onceki, yazilan: [] };
  const belgeler: MvdelibasBelgesi[] = [];
  let toplamKarakter = 0;
  let sonraki: number;
  try {
    const dosya = await parquetAc(ab, tohumUrl(t.depo, t.commit, yol), MVDELIBAS_SEMASI);
    if (imlec >= dosya.satirSayisi) return { ...ist, durum: "tamam", neden: null, devam: null, yazilan: [], sonraki: dosya.satirSayisi };
    sonraki = dosya.satirSayisi;
    let su: MvdelibasBelgesi | null = null;
    let i = imlec;
    for await (const s of dosya.oku(imlec, dosya.satirSayisi)) {
      const id = kimlikMetni(s.belge_id);
      if (id === null) throw new NonRetryableError("mvdelibas_belge_id_yok");
      if (su === null || su.id !== id) {
        if (su !== null) {
          belgeler.push(su);
          if (belgeler.length >= MVDELIBAS_PARTI_BELGE || i - imlec >= MVDELIBAS_PARTI_SATIR || toplamKarakter >= MVDELIBAS_PARTI_KARAKTER) {
            sonraki = i; // sonraki parti bu belgenin ilk satırından başlar
            su = null;
            break;
          }
        }
        su = { id, tur: kimlikMetni(s.tur) ?? "", no: kimlikMetni(s.mevzuat_no) ?? "", ad: metinMi(s.mevzuat_adi) ? s.mevzuat_adi.trim() : "", paragraflar: [], atiflar: [], karakter: 0, kesik: false };
      }
      ist.satir++;
      i++;
      if (metinMi(s.metin) && s.metin.trim() !== "") {
        if (su.karakter + s.metin.length > MAKS_METIN_KARAKTER) su.kesik = true; // belge kesilir (bellek sınırı); `belgeYaz` zaten `kismi` yazar
        else {
          su.paragraflar.push(s.metin);
          su.karakter += s.metin.length + 2;
          toplamKarakter += s.metin.length + 2;
        }
      }
      if (metinMi(s.atif) && s.atif !== "" && su.atiflar.length < ATIF_AZAMI_ADET) {
        const a = kisalt(s.atif, ATIF_AZAMI_KARAKTER).metin;
        if (!su.atiflar.includes(a)) su.atiflar.push(a);
      }
    }
    if (su !== null) belgeler.push(su); // dosya sonu: son belge tamam
  } catch (hata) {
    throw kaliciysaDurdur(hata);
  }

  // Aynı kanun Deniz1923'te varsa yazılmaz (spec §5.5c: "Kanunlarda Tohum 1 öncelikli").
  const kunyeler = new Map<MvdelibasBelgesi, MevzuatKunye | null>();
  for (const d of belgeler) {
    try {
      kunyeler.set(d, mvdelibasKunyesi(d));
    } catch {
      kunyeler.set(d, null);
    }
  }
  const kanunlar = [...kunyeler.values()].flatMap((k) => (k === null ? [] : [belgeKimligi(k)])).filter((k) => k.startsWith("tr://kanun/"));
  const ilk = await ilkKaynaktaOlanlar(ab, kanunlar);

  try {
    for (const d of belgeler) {
      const kunye = kunyeler.get(d) ?? null;
      if (kunye === null) {
        ist.hata++;
        gunluk(ab, "tohum_kunye_kurulamadi", { kaynak: MVDELIBAS_KAYNAK_ADI, belge_id: d.id });
        continue;
      }
      if (ilk.has(belgeKimligi(kunye))) {
        ist.ikinci_kaynak++;
        continue;
      }
      if (d.paragraflar.length === 0) {
        ist.bos++;
        continue;
      }
      const metin = d.paragraflar.join("\n\n");
      await belgeyiYaz(
        ab,
        yaz,
        {
          belge: { kunye, mime: "text/plain", metin, ham_sha256: await sha256Hex(metin), ham_b64: null, uyarilar: [] },
          kaynak: MVDELIBAS_KAYNAK_ADI,
          kaynak_kolu: "arsiv_tohum",
          tamlik: "kismi",
          alinma_zamani: zaman,
          kaynak_veri: mvdelibasKaynakVeri(t, d),
          vektorle: false,
        },
        ist,
        iz,
      );
    }
  } catch (hata) {
    if (hata instanceof TohumKotasi) return { ...kotaSonucu(ab, ist, iz, hata), sonraki: imlec };
    throw hata;
  }
  gunluk(ab, "tohum_parti_tamam", { kaynak: MVDELIBAS_KAYNAK_ADI, belge: ist.belge, yeni: ist.yeni, guncellendi: ist.guncellendi, atlandi: ist.atlandi, parca: ist.parca, ikinci_kaynak: ist.ikinci_kaynak, hata: ist.hata });
  return { ...ist, durum: "tamam", neden: null, devam: null, yazilan: [], sonraki };
}

// --- Workflow ----------------------------------------------------------------------------------------------------

/** Aylık D1 kotası dolduğunda: durumu yaz, sonra bir sonraki dönem başına kadar uyu. */
async function bekle(ab: ArsivBaglami, step: WorkflowStep, ad: string, kaynak: TohumKaynagi, devam: string | null): Promise<void> {
  if (devam === null) throw new NonRetryableError("kota_devam_zamani_yok");
  await step.do(`bekle-durum:${ad}`, KISA, () => durumYaz(ab, { durum: "beklemede:kota", kaynak, devam }));
  await devamaDekUyu(ab, step, `bekle:${ad}`, new Date(devam));
}

async function denizAktar(ab: ArsivBaglami, step: WorkflowStep, t: DenizTohumu, bag: TohumBagimliliklari, sonuc: KaynakSonucu, bekleme: { n: number }): Promise<void> {
  const dizin = await step.do("deniz1923:dizin", ALTBILGI, () => denizDizini(ab, t));
  sonuc.maddesiz = dizin.maddesiz;
  sonuc.eski_seri = dizin.eskiSeri;
  sonuc.seri_gecersiz = dizin.seriGecersiz;
  sonuc.seri_bilinmiyor = dizin.seriBilinmiyor;
  sonuc.cakisma = dizin.cakisma;
  sonuc.cakisma_numara = dizin.cakismaNumara;
  sonuc.tertip_celiskisi = dizin.tertipCeliskisi;
  sonuc.seri_ile_cozulen = dizin.seriIleCozulen;
  for (const [i, parti] of dizin.partiler.entries()) {
    const zaman = await step.do(`deniz1923:zaman:${i}`, KISA, () => alinmaZamani(ab));
    const onceki = bosOncekiYazilan();
    for (let n = 0; ; n++) {
      const ad = `deniz1923:parti:${i}:${n}`;
      const s = await step.do(ad, PARTI, () => denizPartisi(ab, t, parti, zaman, bag, onceki.kimlikler));
      if (s.durum === "tamam") {
        partiyiTopla(sonuc, s, onceki);
        break;
      }
      if (s.neden !== "d1_yazilan_satir" || s.devam === null) throw new TohumDurdu(s.neden ?? "kota");
      oncekiyeEkle(onceki, s);
      bekleme.n++;
      await bekle(ab, step, ad, "deniz1923", s.devam);
    }
    sonuc.parti++;
    await step.do(`durum:deniz1923:${i}`, KISA, () => durumYaz(ab, { durum: "calisiyor", kaynak: "deniz1923", parti: i + 1, toplam_parti: dizin.partiler.length }));
  }
}

async function mvdelibasAktar(ab: ArsivBaglami, step: WorkflowStep, t: MvdelibasTohumu, bag: TohumBagimliliklari, sonuc: KaynakSonucu, bekleme: { n: number }): Promise<void> {
  if (t.commit === null) throw new TohumDurdu("tohum_commit_sabit_degil");
  const commit = t.commit;
  for (const [d, yol] of t.dosyalar.entries()) {
    const acilis = await step.do(`mvdelibas:altbilgi:${d}`, ALTBILGI, async () => {
      try {
        return { satir: (await parquetAc(ab, tohumUrl(t.depo, commit, yol), MVDELIBAS_SEMASI)).satirSayisi };
      } catch (hata) {
        throw kaliciysaDurdur(hata);
      }
    });
    let imlec = 0;
    while (imlec < acilis.satir) {
      const zaman = await step.do(`mvdelibas:zaman:${d}:${imlec}`, KISA, () => alinmaZamani(ab));
      let sonraki = imlec;
      const onceki = bosOncekiYazilan();
      for (let n = 0; ; n++) {
        const ad = `mvdelibas:parti:${d}:${imlec}:${n}`;
        const s = await step.do(ad, PARTI, () => mvdelibasPartisi(ab, t, yol, imlec, zaman, bag, onceki.kimlikler));
        if (s.durum === "tamam") {
          partiyiTopla(sonuc, s, onceki);
          sonraki = s.sonraki;
          break;
        }
        if (s.neden !== "d1_yazilan_satir" || s.devam === null) throw new TohumDurdu(s.neden ?? "kota");
        oncekiyeEkle(onceki, s);
        bekleme.n++;
        await bekle(ab, step, ad, "mvdelibas", s.devam);
      }
      if (sonraki <= imlec) throw new NonRetryableError("mvdelibas_ilerleme_yok"); // sonsuz döngü koruması
      sonuc.parti++;
      imlec = sonraki;
      await step.do(`durum:mvdelibas:${d}:${imlec}`, KISA, () => durumYaz(ab, { durum: "calisiyor", kaynak: "mvdelibas", dosya: d, satir: imlec, toplam_satir: acilis.satir }));
    }
  }
}

/**
 * Tohumun gövdesi (Workflow `run`'ı bunu çağırır; testler sahte `ab` ve sahte `step` ile doğrudan çağırır). `step` dışında hiçbir yan etki yoktur: Workflow bir örneği yeniden
 * oynattığında gövde baştan koşar ve adımlar önbellekten döner; bu yüzden zaman (tek istisna `uyku.ts`), D1 ve Hugging Face yalnız `step.do` içinde kullanılır.
 */
export async function mevzuatTohumuAktar(ab: ArsivBaglami, step: WorkflowStep, yuk: MevzuatTohumYuku | null | undefined, bag: TohumBagimliliklari = {}): Promise<TohumSonucu> {
  const kaynaklar = yukuCoz(yuk);
  const tohumlar = bag.tohumlar ?? TOHUMLAR;
  const sonuc: TohumSonucu = { deniz1923: null, mvdelibas: null, bekleme: 0 };
  const bekleme = { n: 0 };
  try {
    for (const k of kaynaklar) {
      tohumuDenetle(k, tohumlar[k]);
      const kaynakSonucu = bosKaynakSonucu();
      sonuc[k] = kaynakSonucu;
      if (k === "deniz1923") await denizAktar(ab, step, tohumlar.deniz1923, bag, kaynakSonucu, bekleme);
      else await mvdelibasAktar(ab, step, tohumlar.mvdelibas, bag, kaynakSonucu, bekleme);
    }
    sonuc.bekleme = bekleme.n;
    await step.do("durum:tamam", KISA, () =>
      durumYaz(ab, { durum: "tamam", kaynaklar: kaynaklar.join(","), deniz1923_belge: sonuc.deniz1923?.belge ?? 0, mvdelibas_belge: sonuc.mvdelibas?.belge ?? 0 }),
    );
  } catch (hata) {
    const neden = hata instanceof TohumDurdu ? hata.neden : "hata";
    await step.do("durum:durdu", KISA, () => durumYaz(ab, { durum: `durdu:${neden}` }));
    if (hata instanceof TohumDurdu) throw new NonRetryableError(hata.message);
    throw hata;
  }
  return sonuc;
}

/**
 * Mevzuat tohumu. Tek seferliktir: `env.MEVZUAT_TOHUM.create({ params: { kaynaklar?: string[] } })`. `kaynaklar` verilmezse yalnız `deniz1923`; `mvdelibas` AÇIKÇA istenmedikçe çalışmaz ve
 * `TOHUMLAR.mvdelibas` sabitlenmediyse (commit, dosyalar) `durdu:tohum_commit_sabit_degil` ile durur. Tekrar çalıştırmada aynı belgeler "içerik aynı → atlandi" olur.
 */
export class MevzuatTohum extends WorkflowEntrypoint<Env, MevzuatTohumYuku> {
  async run(olay: WorkflowEvent<MevzuatTohumYuku>, step: WorkflowStep): Promise<TohumSonucu> {
    return await mevzuatTohumuAktar(arsivBaglami(this.env), step, olay.payload);
  }
}
