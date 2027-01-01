// `uyum_kontrol` ve `sema_tara` (uyum katmanı spec §5.4, §5.5, §6; Task 4).
//
// Bu araçlar KARAR VERMEZ ve belge yazmaz: "bu proje profili için katalogdaki hangi yükümlülükler doğuyor?" sorusunu kaynaklı bir liste olarak yanıtlar. Hiçbir yanıt
// "uygundur" ya da "yükümlülük yok" anlamına gelmez: katalog sınırlıdır, BOŞ LİSTE de bir bulgu değildir (`katalog_kapsami` neyin değerlendirildiğini söyler).
//
// --- Yanıt ----------------------------------------------------------------------------------------------------------------------
// Tek bir `uyum` sonucu (`UyumSonucu`), `durum: sonuc_var`, `kaynak: uyum`. `agent_action_hint` MOTORUN ipucudur (`require_human_review`: yurt içi zorunlu ya da lisans gerektiren
// kural tetiklendi ya da doğrulanmamış (taslak) daha kısıtlayıcı bir veri yeri kuralı var; aksi hâlde `proceed_with_caveat`; `hukuki_gorus_degildir` her yanıtta olduğundan `auto_proceed` hiç yoktur).
//   - `veri_yeri.belirlenemedi` ÇÖZÜLMEDİ demektir (`aciklama`, not ve `veri_yeri_cozulmedi` uyarısı bunu söyler); asla "serbest" ya da "sorun yok" değildir.
//   - `alanlar` süzgeci dışındaki bir veri yeri kuralı bekliyorsa (tetiği bilinmiyor) ya da bayatsa: `veri_yeri_filtre_disi` ve `veri_yeri_filtre_disi:<kimlik>` uyarısı.
//   - Katalogda değerlendirilecek kural yoksa (boş katalog ya da süzgeç hiçbirini seçmedi): `katalog_kapsami_yok` uyarısı ve not (kaç kural değerlendirildi).
//     `degerlendirilen_kural` YÜKÜMLÜLÜK LİSTESİ içindir; `veri_yeri_degerlendirilen_kural` süzgeçten bağımsız hesaplanan veri yeri için (not ikisini ayırır, çelişmez).
//   - `katalog kapsamı:` notu değerlendirilen kuralların dayandığı kanunları numarasıyla sayar: listede olmayan bir kanunun da değerlendirildiği sanılmasın. Liste katalogdan hesaplanır;
//     `uyum_kontrol` açıklamasındaki sabit liste testle katalogla eşit tutulur.
//   - `veri_yeri.gerekce_kurallari`: gerekçe kurallarından tam kaydı yanıtta olmayanlar dayanaklarıyla gelir (süzgeç dışı ya da boyut tavanında özetlenen): hüküm kaynaksız kalmaz.
//   - Dayanaklara `resmi_link` eklenir: YALNIZ dayanağın kendi `resmi_link`i ya da `tertip`i varsa kurulur (tr_uri'den tahmin edilmez); yoksa null ve not (bkz. `uyum/resmi-link.ts`).
//     Kuralın `istisnalar`ı (varsa) dayanaklarıyla birlikte aynı biçimde gelir.
//
// --- İşaretçiler (spec §5.5) ----------------------------------------------------------------------------------------------------
// `kapsam_disi` konularından, `arama-ipuclari.yaml` tablosunda kaydı olan ve İLGİLİ olan (değeri true/dolu/somut; `false`, `"bilinmiyor"` ve boş değer arama BAŞLATMAZ) en çok 3
// FARKLI arama için mevzuat.gov.tr/Bedesten `mevzuat_ara` (`mevzuatAraZarfi`: aynı bekçi yolu) çağrılır ve her aramadan ilk 3 künye `dogrulanmamis: true` işaretiyle döner.
// Konular alfabetik değil `ARAMA_ONCELIGI` sırasıyla seçilir (kişisel veri/KVKK ve yurt dışı aktarım önce); aynı ifadeyi paylaşan konular tek aramaya birleşir. `isaretci: false`
// ile arama tümüyle kapatılır. İşaretçi hiçbir zaman yükümlülük değildir. Arama hatası ya da kapalı kaynak yükümlülükleri etkilemez: `isaretci_aranamadi` uyarısı ve not eklenir.
// Motor yolunda (işaretçi gerekmeyen profil ya da `isaretci: false`) hiçbir ağ çağrısı yoktur; yalnız kaynak nöbetinin D1 satırı bir kez okunur (U5, ikinci tur Karar 10).
//
// --- sema_tara ------------------------------------------------------------------------------------------------------------------
// `semaTara` sonucu (işaretler [tavana kadar], `taranan`, uyarılar) yanıtta görünür. Tarama SÖZLÜK TABANLIDIR: işaret yokluğu bir bulgu değildir ("sessizlik bulgu değildir"); `taranan`
// neyin okunduğunu, `sutun_bulunamadi`/`paket_bulunamadi` hiçbir şeyin okunamadığını söyler. `profil_katkisi` verilen profile yazılır: verilen (ve `"bilinmiyor"` olmayan)
// alan önceliklidir, çelişki `profil_sema_celisiyor:<alan>` uyarısı ve `profil_katkisi[].celisiyor` ile açıkça söylenir; her katkı kaynağıyla (sütun/paket, güven) gelir.
// Birleşik profil motordan geçirilir (`alanlar`/`sorular` yok).
//
// --- Girdi sınırları (M-7) ------------------------------------------------------------------------------------------------------
// Şema metni ≤ `SEMA_METNI_AZAMI_KARAKTER`, liste biçimi ≤ `SEMA_TABLO_AZAMI` tablo ve TOPLAM ≤ `SEMA_LISTE_SUTUN_AZAMI` sütun (superRefine ile gerçekten sayılır), ad/tür ≤ `SEMA_AD_AZAMI`
// karakter, paket listesi ≤ `PAKET_ADEDI_AZAMI` ad (her biri ≤ `PAKET_AD_AZAMI`). Bunlar GİRDİNİN reddedildiği sınırlardır; tarayıcının kendi tavanları (2 MB, 5.000 sütun,
// 5.000 paket) bunların altında kalan girdiyi `girdi_kirpildi` uyarısıyla kırpar.
//
// --- Yanıt boyutu (MCP çıktı tavanı) --------------------------------------------------------------------------------------------
// Hedef: yanıt (zarfın JSON'u, tek kopya) `YANIT_BAYT_HEDEFI` = 24 KiB (≈ 6–8 bin token) altında kalır. İstemcilerin yaygın MCP çıktı tavanı ≈ 25 bin token'dır (≈ 75–100 KB JSON);
// uyarı eşiği ≈ 10 bin token (≈ 30 KB). Tavan SAYIYA değil BAYTA bağlıdır ve gerçek serileştirilmiş yanıtla ölçülür (gerçek katalogda bir kuralın tam kaydı 1,4–11,6 KB'dir; 57 kuralda ölçüldü). TEK bir
// bayt bütçesi vardır; kural kayıtları, şema işaretleri, profil katkısı ve işaretçi künyelerinin hiçbirinin sabit payı yoktur (düzeltme turu 2, N-I1):
//   1. Hepsi tam sığıyorsa hepsi tam döner.
//   2. Sığmıyorsa TABAN kurulur ve ölçülür: yükümlülükler özet (kimlik, başlık, alan, durum, bayat, lisans_gerektirir, dayanak_tr_uri [kaynak adresleri: `mevzuat_getir(tr_uri)`], netlestiren_alanlar),
//      koşullu kurallar ALAN GRUBU (`kosullu_gruplari`: alan, sayi, netlestiren_alanlar, kısa kimlik listesi), `TABAN_ISARET` işaret, katkı başına 1 kaynak, konu başına 1 künye. Taban
//      sığmazsa yükümlülükler de grup olur (`yukumlulukler_gruplari`), sonra işaret/katkı/künye de sıfırlanır; ARDINDAN kademeli gruplama (R3-M1): gruplu tabandan başlandıysa kalan bütçeyle öncelik
//      sırasındaki yükümlülüklerden en çok kaçının ÖZET olarak geri kazanılacağı gerçek yanıtla ölçülerek (ikili arama) bulunur, geri kalanı gruplu kalır (hepsi-ya-hiçbiri değil). Veri yeri gerekçesi
//      olan kurallar hiçbir zaman gruplanmaz (kaynakları kural başına özette kalır). SIRA BİLİNÇLİDİR (S-M6): şema işaretleri/katkı/künye/grup kimlikleri yükümlülük özetinden ÖNCE dağıtılır (sema_tara'nın
//      asıl çıktısı işaretlerdir; uyum_kontrol'de işaret yoktur). Etkisi yalnız ≥ 60 TETİKLENMİŞ kuralda ölçülür (n=60 dev profilde sema_tara 35 özet + 4 grup); gerçek katalogda 20 örnek profil 1–31 yükümlülük tetikler. Katalog
//      büyürse özet geri kazanımını işaret dağıtımının önüne almak (ya da işaretlere tavan koymak) gözden geçirilmelidir.
//   3. Kalan bütçe öncelik sırasıyla dağıtılır; her adım gerçek yanıtla ölçülür: şema işaretleri (özel nitelikli, yurt dışı paket ve yüksek güven önce; en çok `SEMA_ISARETI_BAYT_AZAMI`), katkı kaynakları
//      (`KATKI_BAYT_AZAMI`), işaretçi künyeleri (`KUNYE_BAYT_AZAMI`; `ad` ≤ `ISARETCI_AD_AZAMI` karakter), grup kimlik listeleri, en son TAM kayıtlar (sıra: kesin yükümlülük, profile özgüllük
//      [tetiğinde profilin bildiği özgül alan sayısı, `kisisel_veri` hariç], veri yeri gerekçesi, kimlik). Sığmayan uzun kural atlanır, sonrakiler denenir; atlanan kural özette ya da grup listesinde ADIYLA kalır (liste kısalsa da) ve not atlandığını söyler: önce gelen
//      kural hiç görünmezken sonra gelen tam yazılmaz.
//      `kimlikler` verildiyse tam kayıt yalnız istenenlerdir ve tabandan hemen sonra, öbür dağıtımlardan önce eklenir (sığmayan atlanır). İstenenlerden biri özetli tabana sığmıyorsa yükümlülükleri
//      alan gruplu taban da denenir; ilk seçimde olmayan bir istenen kural orada tam geliyorsa o taban kullanılır, sayı artmasa da (S2-M5, B9); kalan bütçe yine özet geri kazanımına gider.
//      `ne_kadar_saklanir` sorulduysa hedef `SAKLAMA_YANIT_BAYT_HEDEFI` = 28 KiB'dir (uyarı eşiğinin altı). Saklama bölümü kırpılmaz, ama hiçbir kuralın ADI da düşmez: grup listeleri bütün kimlikleri taşır, bölümün dayandığı kural özet kalır; yer yükümlülük özetlerinden
//      açılır. İkisi birlikte sığmazsa önce o özet bırakılır, adlar en son.
//   4. Kırpma `yanit_kirpildi` uyarısı ve SAYILARLA söylenir; hiçbir kural sessizce düşmez (tam + özet + grup `sayi` = motorun bulduğu kurallar). Taban bile hedefi aşarsa (ör. tüm ülke kodlarıyla
//      dev profil + yüzlerce veri yeri gerekçesi kuralı) `yanit_hedefi_asildi` uyarısı ve notu bunu AÇIKÇA söyler.
// `girdi_kirpildi` (tarayıcı girdisinin boyut tavanını aştığı: sonrası TARANMADI) `yanit_kirpildi`dan ayrıdır; ikisi de ayrı notla söylenir.
//
// --- Günlük ---------------------------------------------------------------------------------------------------------------------
// Profil değerleri, sütun/tablo/paket adları, şema metni ve sorgu metni HİÇBİR günlüğe yazılmaz (bu dosya günlük yazmaz; beklenmeyen hata `guvenli` ile yalnız
// `{zaman, olay, islem}` yazar). Yanıtın kendisi (çağırana dönen) profil ve işaret içerebilir.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { ABONELIK_NOTU, abonelikNotu } from "../abonelik-notu";
import { arsivAl, diziSorunu, GirdiHatasi, saatAl, type FederasyonBaglami } from "../federasyon";
import { sade, tanimi, turDonustur } from "../girdi-donustur";
import { HEDEF_TUR_ADLARI } from "../mevzuat-turleri";
import {
  MevzuatKunye,
  UyumIsaretcisi,
  UyumKuralGrubu,
  UyumKuralOzeti,
  UyumProfilKatkisi,
  UyumSemaIsareti,
  UyumSonucu,
  UyumVeriYeriKurali,
  type UyumDayanagi,
  type UyumIstisna,
  type UyumSaklama,
  type UyumVeriYeriFiltreDisi,
} from "../tipler";
import { ayristir, type TrUriTuru } from "../tr-uri";
import { Zarf } from "../zarf";
import { gomuluKurallar } from "../uyum/gomulu-kurallar";
import { aramaSirasi, katalogAramaIpuclari, konuIpucu, type AramaIpucu } from "../uyum/ipuclari";
import { bayatKuralUyarisi, kuralBayatMi, SORULAR, uyumDegerlendir, type Soru, type UyumDegerlendirmesi } from "../uyum/motor";
import { nobetOku, nobetYaniti, type NobetOkumasi } from "../uyum/nobet";
import { katalogSaklamaSozlugu, saklamaYaniti } from "../uyum/saklama";
import { bilinenDeger, tetikAlanlari, tetikDegerleri } from "../uyum/tetik";
import { dayanakBaglantisi } from "../uyum/resmi-link";
import { maddeAdi } from "../hesap/madde-izi";
import { trKucuk } from "../turkce";
import {
  SEMA_AZAMI_PAKET,
  SEMA_AZAMI_SUTUN,
  katalogSiniflandirmasi,
  semaTara,
  type SemaIsareti,
  type SemaTablo,
  type SemaTaramasi,
  type Siniflandirma,
} from "../uyum/sema";
import {
  DONEN_DURUMLAR,
  KIMLIK_DESENI,
  KURAL_ALANLARI,
  Katalog,
  INTERNET_HIZMET_ROLLERI,
  InternetHizmetRolu,
  ISLEME_SARTLARI,
  IslemeSarti,
  KuralAlani,
  PROFIL_ACIKLAMALARI,
  PROFIL_ALANLARI,
  ProjeProfili,
  TEKRAR_IPUCU,
  TICARI_ILETI_KANALLARI,
  TicariIletiKanali,
  ULKE_KODLARI,
  UlkeKodu,
  type Dayanak,
  type Istisna,
  type ProfilAlani,
  type Tetik,
  type VeriYeri,
} from "../uyum/tipler";
import type { AracBaglami } from "./baglam";
import { mevzuatAraZarfi } from "./mevzuat";
import { aracKaydet, benzersiz, guvenli, jsonBayt, YANIT_BAYT_HEDEFI, zarfKur, zarfSonucu } from "./ortak";

// --- sınırlar ---------------------------------------------------------------------------------------------------------------------

/** Şema metni için girdi sınırı (karakter): tarayıcının 2 MB (bayt) tavanının iki katı. Üstü reddedilir; 2 MB bayt ile bu sınır arası `girdi_kirpildi` ile kırpılır. */
export const SEMA_METNI_AZAMI_KARAKTER = 4 * 1024 * 1024;
/** Liste biçiminde en çok tablo sayısı. */
export const SEMA_TABLO_AZAMI = 5_000;
/** Liste biçiminde TOPLAM sütun sayısı sınırı: tarayıcı tavanının (5.000) dört katı; üstü reddedilir. */
export const SEMA_LISTE_SUTUN_AZAMI = 4 * SEMA_AZAMI_SUTUN;
/** Tablo, sütun adı ve tür için en çok karakter (tarayıcı eşleştirmede ilk 128'e bakar, fazlası `ayristirma_kismi` verir). */
export const SEMA_AD_AZAMI = 256;
/** `paketler` en çok kaç ad (tarayıcı tavanının iki katı; üstü reddedilir) ve bir ad en çok kaç karakter. */
export const PAKET_ADEDI_AZAMI = 2 * SEMA_AZAMI_PAKET;
export const PAKET_AD_AZAMI = 300;
/**
 * Yanıt boyut hedefi (bayt; değeri `ortak.ts`te, `mevzuat_ara` da kullanır): gerekçe başlık yorumunda ("Yanıt boyutu"). Testler gömülü gerçek KVKK kataloğuyla (`{kisisel_veri: true}`, 576 profil/süzgeç/soru bileşimi, `sema_tara`)
 * ve 60 kurallık sentetik katalogla bu hedefi sınar.
 */
export { YANIT_BAYT_HEDEFI };
/** Saklama bölümü taşıyan `uyum_kontrol` yanıtının hedefi (tasarım 2026-12-23 §2/6, §4). Bölüm yoksa (soru sorulmadı ya da sözlük bozuk) hedef `YANIT_BAYT_HEDEFI`dir. */
export const SAKLAMA_YANIT_BAYT_HEDEFI = 28 * 1024;
export { ABONELIK_NOTU };
/** Bütçeyi aşan yanıtta bile en çok bu kadar şema işareti (sayı sınırı; ayrıca bayt payı) listelenir. `taranan` ve `profil_katkisi` hâlâ TÜM işaretleri sayar. */
export const SEMA_ISARETI_CIKTI_AZAMI = 100;
/** Bütçeyi aşan yanıtta `sema_isaretleri`ne ayrılan en çok bayt (≈ 64 işaret, kısa adlarla; 257 karakterlik adlarla ≈ 24). */
export const SEMA_ISARETI_BAYT_AZAMI = 8 * 1024;
/** Bütçeyi aşan yanıtta `profil_katkisi` listesine ayrılan en çok bayt (kaynak listeleri bu paya göre kısalır; `kaynak_sayisi` değişmez). */
export const KATKI_BAYT_AZAMI = 3 * 1024;
/** İşaretçi künyeleri için en çok bayt (taban: konu başına 1 künye; kalan bütçe elverdiğince konu başına 3'e çıkar). */
export const KUNYE_BAYT_AZAMI = 3 * 1024;
/** İşaretçi künyesinde `ad` en çok bu kadar karakter (kod noktası); fazlası "…" ile kısaltılır ve notta söylenir (kaynak anormal uzun ad döndürebilir). */
export const ISARETCI_AD_AZAMI = 200;
/** Tam kayda yükseltme tahmini için pay: `yanit_kirpildi` notunun sayılara göre uzaması. Yalnız kaç ölçüm yapılacağını etkiler: pay yüzünden alınmayan aday gerçek yanıtla yeniden denenir (`terfiEt`). */
const BUTCE_MARJI = 512;
/** Tam kayda yükselen kuralın özet ya da grup kaydıyla birlikte notlardan düşebilecek en çok bayt. `fark`ı kalan yerden bu kadar uzun olan kural sığamaz: ölçülmeden atlanır. */
const NOT_KISALMA_AZAMI = 1536;
/** Elastik paylar (işaret, katkı, künye) için tahmin payı: her adım gerçek yanıtla ölçülüp doğrulanır. */
const ADIM_MARJI = 256;
/** Taban: bütçe çok dar iken bile (taban basamağında) listelenen en az şema işareti. */
const TABAN_ISARET = 3;
/** Özette kural başına yazılan madde sayısı (fazlası «(+N)»). */
const MADDE_YAZIMI_AZAMI = 3;
/** Ajanın yanıtta olduğu hâlde kullanıcıya yazmadığı tek yükümlülük (üçüncü kart ölçümü, 24 Aralık 2026): doğuyorsa ayrıca not düşülür. */
const AYDINLATMA_KURALI = "kvkk.aydinlatma.zorunlu_unsurlar";
/** Notlarda adı sayılan paket sayısı (fazlası "+N daha"). */
const NOT_PAKET_AZAMI = 10;
/** Çelişki taraması kısmi olmayan en çok bu kadar kural varsa notta kısmiler değil onlar sayılır. */
const KISMI_AYRIK_AZAMI = 2;
/** Profil katkısında listelenen kaynak (işaret) sayısı. */
export const KATKI_KAYNAGI_AZAMI = 10;
/** İşaretçi araması: en çok bu kadar konu, konu başına en çok bu kadar künye. */
export const ISARETCI_KONU_AZAMI = 3;
export const ISARETCI_KUNYE_AZAMI = 3;

// --- girdi şemaları -----------------------------------------------------------------------------------------------------------------

const tekrarsiz = (liste: readonly string[]): boolean => new Set(liste).size === liste.length;
const BILINMIYOR = z.literal("bilinmiyor");
/** `kimlikler` girdisinin en çok kaç kuralı tam kayıtla isteyebileceği ve kimlik başına karakter tavanı (kimlikler yanıtta nota yansıtılabilir). */
export const KIMLIK_AZAMI = 12;
export const KIMLIK_UZUNLUGU_AZAMI = 200;
/** Yayımlanan şemada ülke kodu listesi `pattern` ile ifade edilir (bkz. `ortak.ts` `BUYUK_ENUM_ESIGI`): geçerli kod kümesi sunucuda doğrulanır, bu yüzden açıklamada söylenir. */
const ULKE_KODU_ACIKLAMASI =
  'ISO 3166-1 alpha-2 ülke kodları (büyük harf, örn. ["TR","DE","US"]; Birleşik Krallık için UK değil GB) ya da "bilinmiyor"; resmî listede olmayan kod ("UK", "XK", "ZZ" gibi) "Geçersiz girdi" ile ' +
  "reddedilir ve hata iletisi geçersiz kodu söyler.";
/** İki araçta ortaktır. «≈ 5–15 sn» bekçi aralıklarından hesaplandı (en çok 3 FARKLI arama; kova aralıkları ardışıklaştırır). */
const ISARETCI_ACIKLAMASI =
  "Katalogda karşılığı olmayan konular için doğrulanmamış işaretçi araması. VARSAYILAN false (isteğe bağlı, canlıda ÖLÇÜLMEDİ): ağ çağrısı yok. " +
  "true: en çok 3 arama (mevzuat.gov.tr + Bedesten); tahmini ek gecikme ≈ 5–15 sn, kaynak yavaşsa 50 sn'ye kadar. Yükümlülükler iki durumda da aynıdır.";

/**
 * `ProjeProfili` + dizi alanlarının boy sınırı (`kullanici_ulkeleri`/`sunucu_ulkeleri` en çok 249 ülke kodu, `ticari_ileti` en çok 3 kanal). Kabul ettiği/reddettiği değerler
 * dizi uzunluğu dışında `ProjeProfili` ile aynıdır (test/araclar/uyum.test.ts bunu sınar).
 */
export const ProfilGirdisi = ProjeProfili.extend({
  kullanici_ulkeleri: z.union([z.array(UlkeKodu).max(ULKE_KODLARI.length).refine(tekrarsiz, TEKRAR_IPUCU), BILINMIYOR]).optional().describe(ULKE_KODU_ACIKLAMASI),
  sunucu_ulkeleri: z.union([z.array(UlkeKodu).max(ULKE_KODLARI.length).refine(tekrarsiz, TEKRAR_IPUCU), BILINMIYOR]).optional().describe("Biçim kullanici_ulkeleri ile aynı."), // metin yinelenmez: araç şemasının tavanı dar
  ticari_ileti: z.union([z.array(TicariIletiKanali).max(TICARI_ILETI_KANALLARI.length).refine(tekrarsiz, TEKRAR_IPUCU), BILINMIYOR]).optional(),
  // ProjeProfili'den gelen `.describe` bu `extend` ile kaybolur: iki dizi alanı açıklamayı yeniden taşır (araç şemasına PROFIL_ACIKLAMALARI'ndan geçer)
  isleme_sartlari: z.union([z.array(IslemeSarti).max(ISLEME_SARTLARI.length).refine(tekrarsiz, TEKRAR_IPUCU), BILINMIYOR]).optional().describe(PROFIL_ACIKLAMALARI.isleme_sartlari),
  internet_hizmet_rolleri: z.union([z.array(InternetHizmetRolu).max(INTERNET_HIZMET_ROLLERI.length).refine(tekrarsiz, TEKRAR_IPUCU), BILINMIYOR]).optional().describe(PROFIL_ACIKLAMALARI.internet_hizmet_rolleri),
});

export const UyumKontrolGirdisi = z.strictObject({
  profil: ProfilGirdisi.describe(
    'Proje profili (kapalı sözlük; bilinmeyen alan reddedilir). Her alan isteğe bağlıdır ve "bilinmiyor" olabilir: tetiği o alana bağlı kural koşullu döner (kosullu[]), sessizce atlanmaz.',
  ),
  alanlar: z
    .array(KuralAlani)
    .min(1)
    .max(KURAL_ALANLARI.length)
    .refine(tekrarsiz, "aynı değer birden çok kez verilemez")
    .optional()
    .describe("Kural alanı süzgeci. Verilmezse bütün alanlar. veri_yeri ve saklama süzgeçten bağımsız, bütün kurallar üzerinden hesaplanır."),
  sorular: z
    .array(z.enum(SORULAR))
    .min(1)
    .max(SORULAR.length)
    .refine(tekrarsiz, "aynı değer birden çok kez verilemez")
    .optional()
    .describe("Kapalı sözlük. veri_nerede_durabilir → veri_yeri (belirlenemedi = ÇÖZÜLMEDİ). ne_kadar_saklanir → saklama: kayıt türüne göre en az ve en çok süre."),
  kimlikler: z
    .array(z.string().max(KIMLIK_UZUNLUGU_AZAMI).regex(KIMLIK_DESENI))
    .min(1)
    .max(KIMLIK_AZAMI)
    .refine(tekrarsiz, "aynı değer birden çok kez verilemez")
    .optional()
    .describe(
      `Tam kaydı istenen kural kimlikleri (en çok ${KIMLIK_AZAMI}; önceki yanıttaki özet/grup kimlikleri). Verilirse YALNIZ bu kurallar tam kayıt olur (sığdığı kadar; çelişki notu/istisnası olanlar önce), diğerleri özet/grup kalır; ` +
        "bu yanıtta olmayan kimlik yok sayılır (filtre_yok_sayildi).",
    ),
  isaretci: z.boolean().optional().describe(ISARETCI_ACIKLAMASI),
});
export type UyumKontrolGirdisi = z.infer<typeof UyumKontrolGirdisi>;

const SemaSutunu = z.strictObject({ ad: z.string().max(SEMA_AD_AZAMI), tur: z.string().max(SEMA_AD_AZAMI).optional() });
const SemaTablosu = z.strictObject({ tablo: z.string().max(SEMA_AD_AZAMI), sutunlar: z.array(SemaSutunu).max(SEMA_LISTE_SUTUN_AZAMI) });

export const SemaTaraGirdisi = z
  .strictObject({
    sema: z
      .union([z.string().max(SEMA_METNI_AZAMI_KARAKTER), z.array(SemaTablosu).max(SEMA_TABLO_AZAMI)])
      .optional()
      .describe(
        `Veritabanı şeması: DDL metni (yalnız basit CREATE TABLE ve ALTER TABLE … ADD COLUMN; en çok ${SEMA_METNI_AZAMI_KARAKTER} karakter, ilk 2 MB okunur) ya da tablo/sütun listesi ` +
          `[{tablo, sutunlar:[{ad, tur?}]}] (en çok ${SEMA_TABLO_AZAMI} tablo, toplam ${SEMA_LISTE_SUTUN_AZAMI} sütun; ad ve tur en çok ${SEMA_AD_AZAMI} karakter). ` +
          "sema ya da paketler zorunludur. Yalnız sütun ADLARI sınıflanır; tur KULLANILMAZ.",
      ),
    paketler: z
      .array(z.string().max(PAKET_AD_AZAMI))
      .max(PAKET_ADEDI_AZAMI)
      .optional()
      .describe(
        `npm, PyPI ya da SDK paket adları (en çok ${PAKET_ADEDI_AZAMI} ad, her biri en çok ${PAKET_AD_AZAMI} karakter; name@1.2, name==1.2, name[ekstra] biçimleri ada indirilir; ` +
          "npm:takma-ad, git+https://… ve file: biçimleri ÇÖZÜLMEZ ve sessizce eşleşmez). sema ya da paketler zorunludur.",
      ),
    profil: ProfilGirdisi.optional().describe(
      "Verilen proje profili (isteğe bağlı). Taramanın profil katkısı buna yazılır; verilen (ve bilinmiyor olmayan) alan önceliklidir, çelişki uyarı olarak bildirilir.",
    ),
    isaretci: z.boolean().optional().describe(ISARETCI_ACIKLAMASI),
  })
  .superRefine((g, ctx) => {
    if (g.sema === undefined && g.paketler === undefined) {
      ctx.addIssue({ code: "custom", message: "sema ya da paketler verilmeli (yalnız profil için uyum_kontrol kullanın)", path: ["sema"] });
    }
    if (Array.isArray(g.sema)) {
      // Tablo başına sınır zod'da; TOPLAM sınır burada gerçekten sayılır (açıklama "toplam" der).
      let toplam = 0;
      for (const t of g.sema) toplam += t.sutunlar.length;
      if (toplam > SEMA_LISTE_SUTUN_AZAMI) {
        ctx.addIssue({ code: "custom", message: `toplam sütun sayısı en çok ${SEMA_LISTE_SUTUN_AZAMI} olabilir`, path: ["sema"] });
      }
    }
  });
export type SemaTaraGirdisi = z.infer<typeof SemaTaraGirdisi>;

// --- girdi doğrulama (Türkçe, değer yansıtmaz) -------------------------------------------------------------------------------------

const BILINMEYEN_ALAN_AZAMI = 3;
const BILINMEYEN_ALAN_UZUNLUGU = 40;
/** Birleşimin tek anlamlı dalından en çok kaç sorun listelenir. */
const UNION_DAL_SORUN_AZAMI = 3;

function bilinmeyenAlanlar(anahtarlar: readonly unknown[]): string {
  const goster = anahtarlar.slice(0, BILINMEYEN_ALAN_AZAMI).map((a) => {
    const ad = String(a);
    return ad.length > BILINMEYEN_ALAN_UZUNLUGU ? `${ad.slice(0, BILINMEYEN_ALAN_UZUNLUGU)}…` : ad;
  });
  const fazla = anahtarlar.length - goster.length;
  return `${goster.join(", ")}${fazla > 0 ? ` (+${fazla} daha)` : ""}`;
}

/**
 * Zod sorununu `alan: açıklama` satırlarına çevirir: alan adı yoldadır, GİRİLEN DEĞER yansıtılmaz. Birleşim (union) hataları profilde her alan için olağandır ("bilinmiyor" ya da somut
 * değer); ama girdi birleşimin YALNIZ BİR dalının türündeyse (örn. `sema` için dizi) asıl sorun o dalın sorunudur (sınır aşıldı, öğe geçersiz) ve ayrıca söylenir.
 */
/** Ülke kodu dizileri: `profil.kullanici_ulkeleri.<i>` / `profil.sunucu_ulkeleri.<i>` (sema_tara'da da `profil.` altında). */
const ULKE_ALANLARI: readonly string[] = ["kullanici_ulkeleri", "sunucu_ulkeleri"];
const ulkeKoduYolu = (yol: readonly PropertyKey[]): boolean => yol.length >= 2 && typeof yol[yol.length - 1] === "number" && ULKE_ALANLARI.includes(String(yol[yol.length - 2]));
/** Geçersiz ülke kodlarını dizi yoluna göre biriktirir (tek satırda söylenir). */
type UlkeToplayici = Map<string, string[]>;
/** Ülke kodu hatasında adı söylenebilen değer: yalnız kısa, harf/rakamdan oluşan dizge (kullanıcının yazdığı kod); başka her şey (uzun/özel karakterli/dizge olmayan) adlandırılmaz. */
const ULKE_KODU_ADLANDIRILABILIR = /^[A-Za-z0-9]{1,8}$/;
const yoldakiDeger = (ham: unknown, yol: readonly PropertyKey[]): unknown => {
  let simdiki: unknown = ham;
  for (const anahtar of yol) {
    if (simdiki === null || typeof simdiki !== "object") return undefined;
    simdiki = (simdiki as Record<PropertyKey, unknown>)[anahtar];
  }
  return simdiki;
};
function ulkeKodunuTopla(yol: readonly PropertyKey[], ham: unknown, toplayici: UlkeToplayici): void {
  const dizi = yol.slice(0, -1).map(String).join(".");
  const deger = yoldakiDeger(ham, yol);
  const ad = typeof deger === "string" && ULKE_KODU_ADLANDIRILABILIR.test(deger) ? deger : "(adlandırılamadı: ülke kodu 2 harfli olmalı)";
  const liste = toplayici.get(dizi) ?? [];
  if (!liste.includes(ad)) liste.push(ad);
  toplayici.set(dizi, liste);
}
const ULKE_KODU_HATA_AZAMI = 5;
function ulkeSatirlari(toplayici: UlkeToplayici): string[] {
  return [...toplayici].map(([dizi, kodlar]) => {
    const goster = kodlar.slice(0, ULKE_KODU_HATA_AZAMI);
    const fazla = kodlar.length - goster.length;
    const ipucu = kodlar.includes("UK") ? "; Birleşik Krallık için UK değil GB" : "";
    return `${dizi}: geçersiz ülke kodu: ${goster.join(", ")}${fazla > 0 ? ` (+${fazla} daha)` : ""} (ISO 3166-1 alpha-2 resmî listesinde yok${ipucu})`;
  });
}

/** `aktarim_dayanagi` değeri olarak KALDIRILMIŞ literal (6698 m.9/9): yalnız bu sabit dize adıyla söylenir (kullanıcının serbest metni yansıtılmaz). */
const KALDIRILMIS_AKTARIM_DAYANAGI = "kurul_izni_ciddi_zarar";
const KALDIRILMIS_AKTARIM_DAYANAGI_SATIRI = (yol: string): string =>
  `${yol}: '${KALDIRILMIS_AKTARIM_DAYANAGI}' değeri KALDIRILDI: 6698 m.9/9 (ciddi zarar hâlinde Kurul izni) m.9/1–4 yollarından bağımsız ek bir izindir, tek değerli aktarim_dayanagi'na sığmaz. ` +
  "Aktarım yolunu aktarim_dayanagi'nda (örn. standart_sozlesme), m.9/9 iznini ayrı alanda bildirin: aktarim_kurul_izni: true";

/** Zod `expected` türünün söylenebilir (Türkçe) adları; boolean iki değerdir. */
const TUR_ADLARI: ReadonlyMap<string, string> = new Map([["number", "sayı"], ["int", "tamsayı"], ["string", "metin"], ["array", "dizi"], ["object", "nesne"]]);
const beklenenTurAdlari = (tur: string): string[] => (tur === "boolean" ? ["true", "false"] : [TUR_ADLARI.get(tur) ?? tur]);
const BEKLENEN_DEGER_AZAMI = 20;
/** `(beklenen: a | b | c)` (ilk 20); beklenen yoksa boş. Girilen değer değil, şemanın kendi değer kümesi yazılır (değer yansıtılmaz). */
function beklenenIletisi(degerler: readonly string[]): string {
  if (degerler.length === 0) return "";
  const goster = degerler.slice(0, BEKLENEN_DEGER_AZAMI);
  return ` (beklenen: ${goster.join(" | ")}${degerler.length > goster.length ? ` | … (+${degerler.length - goster.length})` : ""})`;
}

function sorunSatirlari(sorun: z.core.$ZodIssue, onek: readonly PropertyKey[], ham: unknown, ulkeler: UlkeToplayici): string[] {
  const yolDizisi = [...onek, ...sorun.path];
  const yol = yolDizisi.length > 0 ? yolDizisi.map(String).join(".") : "girdi";
  if ((sorun.code === "invalid_union" || sorun.code === "invalid_value") && yolDizisi[yolDizisi.length - 1] === "aktarim_dayanagi" && yoldakiDeger(ham, yolDizisi) === KALDIRILMIS_AKTARIM_DAYANAGI) {
    return [KALDIRILMIS_AKTARIM_DAYANAGI_SATIRI(yol)];
  }
  const ek = sorun as unknown as { maximum?: unknown; minimum?: unknown; expected?: unknown; keys?: unknown; origin?: unknown; errors?: unknown; values?: unknown };
  switch (sorun.code) {
    case "unrecognized_keys":
      return [`${yolDizisi.length > 0 ? `${yol}: ` : ""}bilinmeyen alan: ${Array.isArray(ek.keys) ? bilinmeyenAlanlar(ek.keys) : "?"}`];
    case "invalid_type":
      return [`${yol}: beklenen tür ${beklenenTurAdlari(String(ek.expected)).join(" | ")}`];
    case "invalid_union": {
      const dallar = Array.isArray(ek.errors) ? (ek.errors as z.core.$ZodIssue[][]) : [];
      // ülke kodu dizisindeki geçersiz kod(lar): hangi kodun geçersiz olduğu söylenir (kapalı, kısa bir alfabe; kullanıcının kendi yazdığı kod)
      const ulkeSorunlari = dallar.flat().filter((i) => i.code === "invalid_value" && ulkeKoduYolu([...yolDizisi, ...i.path]));
      if (ulkeSorunlari.length > 0) {
        for (const i of ulkeSorunlari) ulkeKodunuTopla([...yolDizisi, ...i.path], ham, ulkeler);
        return [];
      }
      // dizinin kendisi geçerli türde ama özel kuralı (örn. tekrar) bozuyor: dalın kendi iletisi söylenir ("aynı değer birden çok kez yazılamaz")
      const ozel = dallar.find((d) => d.length > 0 && d.every((i) => i.code === "custom"));
      if (ozel !== undefined) return ozel.slice(0, UNION_DAL_SORUN_AZAMI).flatMap((i) => sorunSatirlari(i, yolDizisi, ham, ulkeler));
      // girdi birleşimin YALNIZ BİR dalının türündeyse (örn. dizi) asıl sorun o dalın sorunudur: dizi öğesi geçersiz, sayı sınırı aşıldı...
      const turuUyan = dallar.filter((d) => d.length > 0 && !d.some((i) => i.path.length === 0 && (i.code === "invalid_type" || i.code === "invalid_value")));
      if (turuUyan.length >= 1) return turuUyan[0]!.slice(0, UNION_DAL_SORUN_AZAMI).flatMap((i) => sorunSatirlari(i, yolDizisi, ham, ulkeler));
      // hiçbir dalın türüne uymayan girdi: beklenen türleri ve değerleri söyle (kullanıcının girdisi yansıtılmaz; yalnız şemanın kümeleri)
      const beklenen = new Set<string>();
      for (const i of dallar.flat()) {
        if (i.path.length !== 0) continue;
        const e = i as unknown as { expected?: unknown; values?: unknown };
        if (i.code === "invalid_type") for (const ad of beklenenTurAdlari(String(e.expected))) beklenen.add(ad);
        else if (i.code === "invalid_value" && Array.isArray(e.values)) for (const v of e.values) beklenen.add(JSON.stringify(v));
      }
      return [`${yol}: geçersiz değer${beklenenIletisi([...beklenen])}`];
    }
    case "invalid_value":
      if (ulkeKoduYolu(yolDizisi)) {
        ulkeKodunuTopla(yolDizisi, ham, ulkeler);
        return [];
      }
      return [`${yol}: geçersiz değer${beklenenIletisi(Array.isArray(ek.values) ? ek.values.map((v) => JSON.stringify(v)) : [])}`];
    case "invalid_format":
      // girilen değer yansıtılmaz; yalnız beklenen biçim söylenir (kimlikler)
      return [`${yol}: geçersiz biçim (beklenen: küçük harf, rakam ve _ ile yazılmış, noktayla ayrılmış kural kimliği, örn. kvkk.veri_ihlali.bildirim_en_kisa_surede)`];
    case "too_big":
      return [`${yol}: en çok ${String(ek.maximum)}${ek.origin === "string" ? " karakter" : ek.origin === "array" ? " öğe" : ""} olabilir`];
    case "too_small":
      return [`${yol}: en az ${String(ek.minimum)}${ek.origin === "string" ? " karakter" : ek.origin === "array" ? " öğe" : ""} olmalı`];
    default:
      return [`${yol}: ${sorun.message}`];
  }
}

/** Sorun «dizi beklenirken metin ya da sayı» mı? Birleşimde (`dizi | "bilinmiyor"`) dizi dalının sorunu aranır. */
function diziDegilMi(sorun: z.core.$ZodIssue, ham: unknown): boolean {
  let deger = ham;
  for (const p of sorun.path) deger = (deger as Record<PropertyKey, unknown> | null | undefined)?.[p];
  if (typeof deger !== "string" && typeof deger !== "number") return false;
  if (sorun.code === "invalid_type") return sorun.expected === "array";
  // Birleşimin öbür dalları yalnız sabit olmalı: metni de alan alanda (`sema`) «dizi olarak yazılmalı» denmez.
  const diziDali = (d: readonly z.core.$ZodIssue[]): boolean => d.some((i) => i.code === "invalid_type" && i.expected === "array" && i.path.length === 0);
  return sorun.code === "invalid_union" && sorun.errors.some(diziDali) && sorun.errors.every((d) => diziDali(d) || d.every((i) => i.code === "invalid_value"));
}
/** Alan dizinin yanında `"bilinmiyor"` da alıyor mu? */
const tanimBilinmiyorlu = (sema: z.ZodType, yol: readonly PropertyKey[]): boolean => {
  let s: unknown = sema;
  for (const p of yol) s = tanimi(sade(s))?.shape?.[String(p)];
  return (s as z.ZodType | undefined)?.safeParse(BILINMIYOR_SOZU).success === true;
};
const BILINMIYOR_SOZU = "bilinmiyor";

function girdiDogrula<T extends z.ZodType>(sema: T, ham: unknown): z.infer<T> {
  const sonuc = sema.safeParse(turDonustur(sema, ham));
  if (sonuc.success) return sonuc.data as z.infer<T>;
  const ulkeler: UlkeToplayici = new Map();
  // Dizi yerine metin: yalnız doğru biçim söylenir; metnin boyuna takılan dizi sınırı («en çok 8 karakter») yazılmaz.
  const diziler = sonuc.error.issues.flatMap((i) => (diziDegilMi(i, ham) ? [i.path] : []));
  const bozuk = new Set(diziler.map((y) => y.join(".")));
  const satirlar = [
    ...diziler.map((y) => `${diziSorunu(sema, y)}${tanimBilinmiyorlu(sema, y) ? ' ya da "bilinmiyor"' : ""}`),
    ...sonuc.error.issues.filter((i) => !bozuk.has(i.path.join("."))).flatMap((i) => sorunSatirlari(i, [], ham, ulkeler)),
  ];
  throw new GirdiHatasi([...satirlar, ...ulkeSatirlari(ulkeler)]);
}

// --- gömülü katalog ----------------------------------------------------------------------------------------------------------------

/** Araçların okuduğu kaynak: kural kataloğu, sütun/paket sözlükleri ve işaretçi arama ipuçları. Üretimde `kurallar.json`dan; testler kendi nesnesini verir. */
export type UyumKaynagi = { katalog: Katalog; siniflandirma: Siniflandirma; ipuclari: readonly AramaIpucu[]; /** Ham sözlük: biçimine soru sorulunca `saklamaYaniti` bakar. */ saklama?: unknown };

let gomulu: UyumKaynagi | undefined;

/** Derleme anında gömülen katalog (bir kez doğrulanıp bellekte tutulur; sözlük nesnesi sabit kalır: `semaTara` derlenmiş desenleri nesneye göre önbelleğe alır). */
export function gomuluUyumKaynagi(): UyumKaynagi {
  if (gomulu !== undefined) return gomulu;
  const kurallar = gomuluKurallar();
  gomulu = {
    katalog: Katalog.parse(kurallar),
    siniflandirma: katalogSiniflandirmasi(kurallar),
    ipuclari: katalogAramaIpuclari(kurallar),
    saklama: katalogSaklamaSozlugu(kurallar),
  };
  return gomulu;
}

// --- metinler ----------------------------------------------------------------------------------------------------------------------

const GENEL_NOT_BASI =
  "Bu yanıt hukuki görüş ya da uygunluk değerlendirmesi değildir; yükümlülük listesi yalnız katalogdaki kurallarla sınırlıdır. Listede bir yükümlülüğün olmaması, o yükümlülüğün " +
  "olmadığı anlamına gelmez; ";
const GENEL_NOT_SONU =
  " ve çelişki taraması yapılmamış ya da kısmi olabilir (tam kayıtta celiski_taramasi ve inceleme_notu, özette celiski_taramasi alanına bakın; alan gruplarında kural başına tarama bilgisi yoktur).";

/**
 * Yanıtın genel notu. Kuralların inceleme durumu DURUM KARIŞIMINDAN üretilir (R2 I-5): `ajan_incelemeli` kuralı "yalnız kaynak doğrulandı" kuralından ayırır ve hukukçu onayı hiçbir durumda iddia edilmez
 * (bu depoda gerçek hukukçu onayı yoktur; derleyici `hukukcu_onayli`yı reddeder, motora yine de gelirse "ajan incelemeli gibi ele alın" denir). `durumlar`: yanıttaki kuralların durumları (tam, özet, grup ayırt etmeksizin).
 */
export function genelNot(durumlar: readonly string[]): string {
  const say = (durum: string): number => durumlar.filter((d) => d === durum).length;
  const parcalar: string[] = [];
  if (say("ajan_incelemeli") > 0) parcalar.push(`${say("ajan_incelemeli")} kural ajan incelemelidir (hukukçu onaylı DEĞİL)`);
  if (say("kaynak_dogrulandi") > 0) parcalar.push(`${say("kaynak_dogrulandi")} kural yalnız kaynak doğrulandı (bağımsız hukuki inceleme yok)`);
  if (say("hukukcu_onayli") > 0) parcalar.push(`${say("hukukcu_onayli")} kuralın durumu hukukcu_onayli olarak kayıtlı ama bu sistemde gerçek hukukçu onayı doğrulanamaz: ajan incelemeli gibi ele alın`);
  const durum = parcalar.length === 0 ? "katalogdaki kurallar en çok ajan incelemelidir (hukukçu onaylı DEĞİL)" : `yanıttaki kuralların durumu: ${parcalar.join("; ")}`;
  return GENEL_NOT_BASI + durum + GENEL_NOT_SONU;
}

const PROFIL_CELISKISI_ONEKI = "profil_celiskisi:";

export const UZAKTAN_SATIS_NOTU =
  "uzaktan_satis: telefon gibi uzaktan iletişim araçlarıyla satışta da 6502 m.48 uygulanır; mesafeli sözleşme kuralları bu profilde dönmedi (elektronik_ticaret: false). Uzaktan satış varsa maddeyi mevzuat_getir(mevzuat_no: \"6502\", madde: \"48\") ile okuyun; profili değiştirmeyin. Satış yalnız iş yerinde yapılıyorsa bu notun gereği yoktur.";

export const SESSIZLIK_NOTU =
  "sema_tara sözlük tabanlıdır: işaret bulunmaması 'kişisel veri yok' ya da 'yurt dışına aktarım yok' demek değildir (sessizlik bulgu değildir). `taranan` neyin okunduğunu, " +
  "sutun_bulunamadi ve paket_bulunamadi uyarıları hiçbir şeyin okunamadığını söyler.";

const KAPSAM_DISI_NOTU =
  "kapsam_disi: profilde dolu ama katalogdaki hiçbir (taslak olmayan) kuralın tetiğinde geçmeyen alanlar ve yanıtlanamayan sorular (alanlar süzgecinden bağımsız hesaplanır); bunlar için katalogda yükümlülük ANALİZİ yoktur. " +
  "Değeri false olan bir alanın listede görünmesi (örn. odeme_alma: false) yalnız o beyanın katalogda bir kuralın tetiğinde kullanılmadığını söyler; bir eksiklik ya da yükümlülük bulgusu değildir. " +
  "isaretciler yalnız arama ipucudur (dogrulanmamis: true) ve yükümlülük değildir.";

/**
 * Mantıksal alanlar: yalnız AÇIK `true` bir kapsam sorusu doğurur (`false` ya da "bilinmiyor" bir olgu bildirmez). Aktarım Kurul izni (düzeltme turu 2) ve şema turunun ödeme/banka/siber alanları.
 * `alan=true` kapsanmış sayılması için taslak olmayan bir kuralın tetiğini SAĞLAYAN koşulda `alan: true` geçmelidir (`her_zaman` hiçbir alan değerini kapsamaz).
 */
export const YALNIZ_TRUE_KAPSAM_ALANLARI: ReadonlySet<ProfilAlani> = new Set<ProfilAlani>([
  "aktarim_kurul_izni",
  "odeme_hizmeti_sunma",
  "elektronik_para_ihraci",
  "banka_hizmet_saglayicisi",
  "kritik_altyapi",
  "siber_guvenlik_urun_hizmeti_sunma",
  "abonelik_modeli",
  "yurt_ici_aktarim",
]);
/** Yalnız aktarım olabilecek profilde (`yurt_disi_aktarim` açıkça `false` değil) sorulan alanlar. */
const AKTARIM_KAPSAM_ALANLARI: ReadonlySet<ProfilAlani> = new Set<ProfilAlani>(["aktarim_dayanagi", "aktarim_kurul_izni"]);

/**
 * Profilde bildirilen aktarım yolu, Kurul izni, internet hizmet rolü, ticari ileti kanalı ve (şema turu) ödeme hizmeti / elektronik para / banka hizmet sağlayıcılığı / kritik altyapı / siber güvenlik
 * ürün-hizmeti beyanı, abonelik, işleme şartı, yurt içi aktarım ve işletme türü: bunlardan katalogda hiçbir kuralın tetiğinde geçmeyen DEĞER, yanıtta "kapsamda kural yok" diye söylenir. Sıra bu dizinin sırasıdır (not metni sabit kalsın).
 */
export const KAPSAM_DEGERI_ALANLARI = [
  "aktarim_dayanagi",
  "aktarim_kurul_izni",
  "internet_hizmet_rolleri",
  "ticari_ileti",
  "odeme_hizmeti_sunma",
  "elektronik_para_ihraci",
  "banka_hizmet_saglayicisi",
  "kritik_altyapi",
  "siber_guvenlik_urun_hizmeti_sunma",
  "abonelik_modeli",
  "isleme_sartlari",
  "yurt_ici_aktarim",
  "isletme_turu",
] as const satisfies readonly ProfilAlani[];

/**
 * N-M4: kayıtlı bir profil değerinin katalogda KARŞILIĞI yoksa bu sessiz kalmamalı: "diğer yollar geçerli değil" izlenimi verilmez.
 * Kapsayan kural = taslak olmayan (taslak hiçbir zaman dönmez), tetiğini SAĞLAYAN koşulda `alan=değer` geçen (eşitlik ya da `icinde`; `degil` altındaki değer kapsamaz). Aktarım değerleri yalnız
 * aktarım olabilecek profilde (`yurt_disi_aktarim` açıkça `false` değil) sorulur; mantıksal alanlarda yalnız `true` sorulur. Dönen: kapsamsız `alan=değer` dizgeleri (`KAPSAM_DEGERI_ALANLARI` sırasıyla).
 */
function kapsamsizDegerler(kapsanan: ReadonlySet<string>, profil: ProjeProfili): string[] {
  const aktarimOlabilir = bilinenDeger(profil, "yurt_disi_aktarim") !== false;
  const sorulan: string[] = [];
  for (const alan of KAPSAM_DEGERI_ALANLARI) {
    const v = bilinenDeger(profil, alan);
    if (v === undefined) continue;
    if (AKTARIM_KAPSAM_ALANLARI.has(alan) && !aktarimOlabilir) continue;
    const adaylar: string[] = Array.isArray(v) ? v.map((x) => `${alan}=${String(x)}`) : YALNIZ_TRUE_KAPSAM_ALANLARI.has(alan) ? (v === true ? [`${alan}=true`] : []) : [`${alan}=${String(v)}`];
    for (const x of adaylar) if (!sorulan.includes(x)) sorulan.push(x); // aynı kanal/rol iki kez yazılsa da bir kez söylenir
  }
  return sorulan.filter((x) => !kapsanan.has(x));
}

/** Taslak olmayan kuralların tetiğini SAĞLAYAN koşullarda geçen `alan=değer` dizgeleri. */
function kapsananDegerler(katalog: Katalog): Set<string> {
  const kapsanan = new Set<string>();
  for (const k of katalog.kurallar) {
    if (k.durum === "taslak") continue;
    try {
      for (const x of tetikDegerleri(k.tetik)) kapsanan.add(x);
    } catch {
      // yapısı bozuk tetik hiçbir değeri kapsıyor sayılmaz (kapsama varsayılmaz)
    }
  }
  return kapsanan;
}

/**
 * N-M6: bildirilen sektöre bağlı (taslak olmayan) kural katalogda yoksa bunu söyleyen tek cümle; varsa ya da sektör bilinmiyorsa `null`. `kapsamda_kural_yok` listesine katılmaz: o not "bu değerleri kapsamaz"
 * der, oysa sektörün konusu başka alanla seçilmiş olabilir (`e_ticaret` ↔ `elektronik_ticaret`, `fintech_odeme` ↔ `odeme_hizmeti_sunma`).
 */
function sektorKapsamNotu(kapsanan: ReadonlySet<string>, profil: ProjeProfili): string | null {
  const sektor = bilinenDeger(profil, "sektor");
  if (sektor === undefined || kapsanan.has(`sektor=${String(sektor)}`)) return null;
  return (
    `sektor=${String(sektor)}: katalogda tetiği bu sektöre bağlı (sektöre özgü) kural yok; yanıttaki yükümlülükler profilin diğer alanlarından (örn. kisisel_veri, elektronik_ticaret, odeme_hizmeti_sunma) ` +
    "seçildi ve sektöre özgü mevzuatın tamamını kapsadığı söylenemez (eksiklik, yükümlülük bulunmadığı anlamına gelmez)."
  );
}

const AYRISTIRMA_NOTU =
  "ayristirma_kismi: yalnız basit CREATE TABLE ile ALTER TABLE … ADD COLUMN okunur; RENAME, MODIFY ve öbür değişiklikler TARANMAZ. Öbür her ifade (SET, INSERT, COMMIT gibi zararsızlar dahil) " +
  "bu uyarıyı verir; başka CREATE türleriyle eklenen sütunlar da TARANMAZ. Kapanmayan yapı, iç içe tür ya da çok uzun ad da aynı uyarıyı verir.";

/** Tarayıcı girdisinin boyut tavanını aştığı (`girdi_kirpildi`): kırpılan kısım TARANMADI. Çıktı kırpmasından (`yanit_kirpildi`) ayrı bir olaydır. */
const GIRDI_KIRPILDI_NOTU = (taranan: { tablo: number; sutun: number; paket: number }): string =>
  `girdi_kirpildi: şema ya da paket listesi tarayıcının boyut tavanını aştığı için yalnız tavana kadar olan kısmı tarandı (taranan: ${taranan.tablo} tablo, ${taranan.sutun} sütun, ${taranan.paket} paket); ` +
  "sonrası TARANMADI: işaret yokluğu bulgu değildir. Girdiyi bölüp ayrı çağrılarla tarayabilirsiniz.";

/**
 * Kırpma notlarının "nasıl daraltılır" önerileri, yanıtı veren araca göre (son inceleme S2-M3). `kimlikler` ve `alanlar` yalnız `uyum_kontrol`ün girdisidir, `sema_tara` ikisini de reddeder: onun notu
 * `uyum_kontrol`ü adıyla ve bu yanıttaki profille (taramanın katkısı yazılmış hâli) önerir. Değişmez: önerilen her girdi adı, önerilen aracın yayımlanan `inputSchema`sında vardır (testle denetlenir).
 */
const DARALTMA_ONERISI = {
  uyum_kontrol: {
    tamKayit: "kimlikler: [kimlik, …] (en çok 12; özet ya da grup listesindeki kimlikler) ile yeniden çağırın",
    alanSuzgeci: "alanlar süzgeci",
    kimligiOlmayan: "netlestiren_alanlar/alanlar daraltması",
    hedefAsildi: "Daha dar çağırın: daha az ülke kodu/paket/şema, alanlar süzgeci.",
  },
  sema_tara: {
    tamKayit:
      "uyum_kontrol'ü bu yanıttaki profil (sonuclar[0].profil) ve kimlikler: [kimlik, …] (en çok 12; özet ya da grup listesindeki kimlikler) ile çağırın (sema_tara kimlikler ve alanlar almaz)",
    alanSuzgeci: "uyum_kontrol'ün alanlar süzgeci",
    kimligiOlmayan: "netlestiren_alanlar ya da uyum_kontrol'ün alanlar daraltması",
    hedefAsildi: "Daha dar çağırın: daha az ülke kodu/paket/şema. Kural alanına göre daraltmak için uyum_kontrol'ü bu yanıttaki profil (sonuclar[0].profil) ve alanlar ile çağırın.",
  },
} as const;

function veriYeriAciklamasi(deger: VeriYeri, dogrulanmamisKisit = false): string {
  switch (deger) {
    case "serbest":
      return "serbest: yalnız tetiklenen ve 'serbest' diyen kural(lar)a dayanır (gerekce); bu bir hukuki görüş değildir ve başka bir yükümlülüğün olmadığı anlamına gelmez.";
    case "kosullu":
      return "kosullu: tetiklenen kurala göre bildirim, sözleşme ya da izin gerekebilir; gerekçe kurallarındaki yükümlülük metnine bakın.";
    case "yurt_ici_zorunlu":
      return "yurt_ici_zorunlu: tetiklenen kurala göre veri yurt içinde tutulmalıdır; insan incelemesi önerilir (agent_action_hint: require_human_review).";
    case "belirlenemedi":
      return dogrulanmamisKisit
        ? "çözülmedi (belirlenemedi): bu profil için DAHA KISITLAYICI olabilecek, kaynağı henüz doğrulanmamış bir hüküm katalogda bekliyor ve içeriği yanıtta gösterilmez; gerekçe alanındaki (varsa) kuralların " +
          "hükmü yalnız doğrulanmış kuralları söyler ve yeterli değildir. Bu 'serbest' ya da 'sorun yok' anlamına GELMEZ; verinin tutulabileceği yer doğrulanmış kuralların söylediğinden daha kısıtlı olabilir: bir hukukçuya danışın (agent_action_hint: require_human_review)."
        : "çözülmedi (belirlenemedi): katalogda bu profili kapsayan bir veri yeri kuralı yok ya da bir kuralın tetiği bilinmeyen profil alanlarına bağlı (kosullu ve gerekce). " +
          "Bu 'serbest' ya da 'sorun yok' anlamına GELMEZ; bilinmeyen alanları doldurup yeniden sorun ya da bir hukukçuya danışın.";
  }
}

// --- yardımcılar -------------------------------------------------------------------------------------------------------------------

type KatalogKapsami = { donebilir_kural: number; degerlendirilen_kural: number };

function katalogKapsami(k: Katalog, alanlar: readonly string[] | undefined): KatalogKapsami & { dayanilanlar: string } {
  const suzgec = alanlar !== undefined && alanlar.length > 0 ? new Set<string>(alanlar) : null;
  const donenler = k.kurallar.filter((r) => (DONEN_DURUMLAR as readonly string[]).includes(r.durum));
  const degerlendirilenler = donenler.filter((r) => suzgec === null || suzgec.has(r.alan));
  return { donebilir_kural: donenler.length, degerlendirilen_kural: degerlendirilenler.length, dayanilanlar: dayanilanDuzenlemeler(degerlendirilenler) };
}

/** Dayanak türlerinin okunur adı: mevzuat türleri ortak sözlükten, ötekiler burada. Kanunlar notta yalnız numarayla yazılır. */
const DAYANAK_TUR_ADLARI: Readonly<Record<TrUriTuru, string>> = {
  ...HEDEF_TUR_ADLARI,
  kurul: "Kurul kararı",
  rg: "Resmî Gazete",
  aym: "Anayasa Mahkemesi kararı",
  yargitay: "Yargıtay kararı",
  danistay: "Danıştay kararı",
  istinaf: "istinaf kararı",
  yerel: "yerel mahkeme kararı",
};
/** Adresin düzenlemeyi değil, içindeki yeri gösteren parçaları. */
const YER_PARCALARI: ReadonlySet<string> = new Set(["onek", "madde", "fikra", "bent"]);

/**
 * Kuralların dayandığı düzenlemeler (düzeltme 3, B8): dayanak ve istisna adreslerinin tür + numara parçası (madde, fıkra, bent atılır), tekil ve sayısal sıralı. Ajan, katalogda hiç bulunmayan bir kanunun
 * da değerlendirildiğini sanmasın diye notta sayılır; liste elle yazılmaz. Kanun dışındaki düzenleme türüyle yazılır; ayrıştırılamayan adres gizlenmez, olduğu gibi yazılır.
 */
function dayanilanDuzenlemeler(kurallar: Katalog["kurallar"]): string {
  const turler = new Map<string, Set<string>>();
  for (const { tr_uri } of kurallar.flatMap((r) => [...r.dayanaklar, ...(r.istisnalar ?? []).map((i) => i.dayanak)])) {
    const adres = ayristir(tr_uri);
    const tur = adres === null ? "adres" : DAYANAK_TUR_ADLARI[adres.tur];
    const parcalar = adres === null ? [tr_uri] : Object.entries(adres.parcalar).flatMap(([ad, deger]) => (YER_PARCALARI.has(ad) ? [] : [deger]));
    turler.set(tur, (turler.get(tur) ?? new Set()).add(parcalar.join("/")));
  }
  const sirali = (tur: string): string[] => [...(turler.get(tur) ?? [])].sort((a, b) => Number(a) - Number(b) || (a < b ? -1 : a > b ? 1 : 0));
  const kanunlar = sirali(DAYANAK_TUR_ADLARI.kanun);
  const digerleri = [...turler.keys()].filter((tur) => tur !== DAYANAK_TUR_ADLARI.kanun).flatMap((tur) => sirali(tur).map((no) => `${tur} ${no}`));
  return [
    ...(kanunlar.length > 0 ? [`Dayanılan kanunlar: ${kanunlar.join(", ")}`] : []),
    ...(digerleri.length > 0 ? [`${kanunlar.length > 0 ? "diğer dayanaklar" : "Dayanılan düzenlemeler"}: ${digerleri.join(", ")}`] : []),
  ].join("; ");
}

/**
 * `veri_yeri` süzgeçten bağımsız hesaplanır (motor); ama `alanlar` süzgeci varken gerekçe kurallarının kaydı süzgeçli sonuçta bulunmaz. Gerekçede geçen bir kural süzgeçli
 * `yukumlulukler`/`kosullu` listesinde yoksa süzgeçsiz ikinci bir değerlendirme yapılır ve döner; aksi hâlde `d` aynen döner (ikinci değerlendirme yok).
 */
function suzgecsizDegerlendirme(k: Katalog, profil: ProjeProfili, d: UyumDegerlendirmesi, simdi: Date, alanlar: readonly string[] | undefined, sorular: readonly Soru[]): UyumDegerlendirmesi {
  if (d.veri_yeri === null || alanlar === undefined || alanlar.length === 0) return d;
  const icerde = new Set([...d.yukumlulukler, ...d.kosullu].map((r) => r.kimlik));
  if (d.veri_yeri.gerekce.every((kimlik) => icerde.has(kimlik))) return d;
  return uyumDegerlendir(k, profil, { sorular, simdi });
}

/**
 * `alanlar` süzgeci DIŞINDAKİ bir veri yeri kuralı `veri_yeri.gerekce`de geçiyor ve bekliyor (tetiği bilinmiyor) ya da bayatsa bunu söyler (`tam`: süzgeçsiz değerlendirme;
 * motor süzgeç dışı kuralları `yukumlulukler`/`kosullu` listesine koymaz, uyarı da üretmez). Bekleyen VE bayat kural iki kayıt verir.
 */
function filtreDisiVeriYeri(d: UyumDegerlendirmesi, tam: UyumDegerlendirmesi): UyumVeriYeriFiltreDisi[] {
  if (d.veri_yeri === null || tam === d) return [];
  const icerde = new Set([...d.yukumlulukler, ...d.kosullu].map((r) => r.kimlik));
  const disarida = d.veri_yeri.gerekce.filter((kimlik) => !icerde.has(kimlik));
  const bekleyen = new Map(tam.kosullu.map((r) => [r.kimlik, r]));
  const bayat = new Set(tam.yukumlulukler.filter((r) => r.bayat).map((r) => r.kimlik));
  const sonuc: UyumVeriYeriFiltreDisi[] = [];
  for (const kimlik of disarida) {
    const b = bekleyen.get(kimlik);
    if (b !== undefined) {
      sonuc.push({ kimlik, neden: "tetik_bilinmiyor", netlestiren_alanlar: b.netlestiren_alanlar });
      if (b.bayat) sonuc.push({ kimlik, neden: "bayat", netlestiren_alanlar: [] });
    } else if (bayat.has(kimlik)) sonuc.push({ kimlik, neden: "bayat", netlestiren_alanlar: [] });
  }
  return sonuc;
}

/**
 * `veri_yeri` hükmünün gerekçe kurallarından `alanlar` süzgecinin DIŞINDA kalanlar (yani `yukumlulukler[]`/`kosullu[]`da ve onların özetlerinde OLMAYANLAR): bir veri yeri hükmü
 * kaynaksız kalmaz. Kayıtlar `tam` (süzgeçsiz) değerlendirmeden alınır; tetiği sağlanan kural `tetiklendi`, bekleyen `bekliyor` (netlestiren alanlarıyla) olur. Süzgeç yoksa liste boştur.
 */
type GerekceAdayi = { r: UyumDegerlendirmesi["yukumlulukler"][number]; bekliyor: boolean; netlestiren: ProfilAlani[] };

function suzgecDisiGerekce(d: UyumDegerlendirmesi, tam: UyumDegerlendirmesi): GerekceAdayi[] {
  if (d.veri_yeri === null) return [];
  const icerde = new Set([...d.yukumlulukler, ...d.kosullu].map((r) => r.kimlik));
  const kayitlar = new Map<string, GerekceAdayi>([
    ...tam.yukumlulukler.map((r): [string, GerekceAdayi] => [r.kimlik, { r, bekliyor: false, netlestiren: [] }]),
    ...tam.kosullu.map((r): [string, GerekceAdayi] => [r.kimlik, { r, bekliyor: true, netlestiren: r.netlestiren_alanlar }]),
  ]);
  return d.veri_yeri.gerekce.filter((kimlik) => !icerde.has(kimlik)).flatMap((kimlik) => {
    const e = kayitlar.get(kimlik);
    return e === undefined ? [] : [e];
  });
}

// --- sema: profil birleştirme ---------------------------------------------------------------------------------------------------------

const KATKI_ALANLARI = ["kisisel_veri", "ozel_nitelikli_veri", "cocuk_kullanici", "yurt_disi_aktarim"] as const satisfies readonly ProfilAlani[];
type KatkiAlani = (typeof KATKI_ALANLARI)[number];

/** Paket işareti mi? (`yurt_disi` yalnız paket işaretlerinde bulunur.) */
const paketIsaretiMi = (i: SemaIsareti): boolean => i.yurt_disi !== undefined;

/** Bir profil katkısını doğuran işaretler (kaynak). */
const KATKI_KAYNAGI: Record<KatkiAlani, (i: SemaIsareti) => boolean> = {
  kisisel_veri: () => true,
  ozel_nitelikli_veri: (i) => i.ozel_nitelikli,
  cocuk_kullanici: (i) => !paketIsaretiMi(i) && i.sinif === "cocuk",
  yurt_disi_aktarim: (i) => paketIsaretiMi(i) && i.yurt_disi === true,
};

type Birlesim = { profil: ProjeProfili; katkilar: UyumProfilKatkisi[]; celiskiler: KatkiAlani[] };

/**
 * Taramanın profil katkısını verilen profile yazar. KURAL: verilen alan önceliklidir. Yalnız eksik ya da `"bilinmiyor"` alan doldurulur; verilen değer taramanın bulgusuyla
 * çelişiyorsa (`true` önerildi, `false` verildi) verilen değer korunur ve çelişki açıkça bildirilir. Katkı `"bilinmiyor"` (çocuk kullanıcı) ise bir değeri geçersiz kılmaz.
 */
function profilBirlestir(verilen: ProjeProfili, tarama: SemaTaramasi): Birlesim {
  const profil: Record<string, unknown> = { ...verilen };
  const katkilar: UyumProfilKatkisi[] = [];
  const celiskiler: KatkiAlani[] = [];
  for (const alan of KATKI_ALANLARI) {
    const deger = tarama.profil_katkisi[alan];
    if (deger === undefined) continue;
    const v = verilen[alan];
    const bos = v === undefined || v === "bilinmiyor";
    const celisiyor = !bos && deger !== "bilinmiyor" && v !== deger;
    if (bos) profil[alan] = deger;
    if (celisiyor) celiskiler.push(alan);
    const kaynaklar = tarama.isaretler
      .filter(KATKI_KAYNAGI[alan])
      .map((i) => ({ yer: i.yer, guven: i.guven }))
      .sort((a, b) => (a.guven === b.guven ? 0 : a.guven === "yuksek" ? -1 : 1));
    katkilar.push(
      UyumProfilKatkisi.parse({
        alan,
        deger,
        verilen: v ?? null,
        uygulandi: bos,
        celisiyor,
        kaynak_sayisi: kaynaklar.length,
        kaynaklar: kaynaklar.slice(0, KATKI_KAYNAGI_AZAMI),
      }),
    );
  }
  return { profil: profil as ProjeProfili, katkilar, celiskiler };
}

// --- işaretçiler ---------------------------------------------------------------------------------------------------------------------

type IsaretciSonucu = { isaretciler: UyumIsaretcisi[]; uyarilar: string[]; notlar: string[] };

type AramaSonucu = { tur: "kunyeler"; kunyeler: MevzuatKunye[]; kismi: string[] } | { tur: "yok" } | { tur: "hata"; sebep: string };

async function tekAra(ctx: FederasyonBaglami, ipucu: AramaIpucu): Promise<AramaSonucu> {
  try {
    const zarf = await mevzuatAraZarfi(ctx, { ifade: ipucu.ifade, ...(ipucu.tur === undefined ? {} : { tur: ipucu.tur }), boyut: ISARETCI_KUNYE_AZAMI }, { yakinMaddeler: false }); // yalnız künyeler okunur
    const erisilemeyen = zarf.kaynaklar_durumu.filter((s) => s.durum === "erisilemedi").map((s) => `${s.kaynak}: ${s.sebep ?? "bilinmiyor"}`);
    if (zarf.durum === "kaynak_erisilemedi") return { tur: "hata", sebep: erisilemeyen.length > 0 ? erisilemeyen.join(", ") : (zarf.sebep ?? "bilinmiyor") };
    if (zarf.durum === "sonuc_yok") return { tur: "yok" };
    const kunyeler = zarf.sonuclar.filter((s): s is MevzuatKunye => s.tip === "mevzuat").slice(0, ISARETCI_KUNYE_AZAMI);
    return kunyeler.length === 0 ? { tur: "yok" } : { tur: "kunyeler", kunyeler, kismi: erisilemeyen };
  } catch {
    // Araç çağrısı hiçbir zaman işaretçi yüzünden düşmez: ayrıntı (girdi içerebilir) günlüğe de yanıta da yazılmaz.
    return { tur: "hata", sebep: "arama_basarisiz" };
  }
}

/**
 * Konu bir işaretçi araması BAŞLATACAK kadar ilgili mi? Profil alanı için değer `true`, dolu dizi, somut metin (`"bilinmiyor"` değil) ya da pozitif sayı olmalı: `false`
 * ("çocuk kullanıcı yok"), `"bilinmiyor"` ve boş değer arama başlatmaz. Motorun sorusu (`veri_nerede_durabilir`) kapsam dışıysa soruldu demektir: ilgilidir.
 */
function konuIlgiliMi(konu: string, profil: ProjeProfili, sorular: readonly string[]): boolean {
  if ((SORULAR as readonly string[]).includes(konu)) return sorular.includes(konu);
  const deger = (profil as Record<string, unknown>)[konu];
  if (deger === true) return true;
  if (typeof deger === "string") return deger.length > 0 && deger !== "bilinmiyor";
  if (Array.isArray(deger)) return deger.length > 0;
  if (typeof deger === "number") return deger > 0;
  return false;
}

/** `varsayilan`: `isaretci` girdide hiç verilmedi (R2 I-7: varsayılan false); not "verildi" demez, açmanın yolunu söyler. */
type IsaretciSecenegi = { acik: boolean; varsayilan: boolean; profil: ProjeProfili; sorular: readonly string[] };

/**
 * `kapsam_disi` konularından İLGİLİ olanlar (bkz. `konuIlgiliMi`) `ARAMA_ONCELIGI` sırasıyla (kişisel veri/KVKK önce) dizilir, aynı ifadeyi paylaşanlar tek aramaya birleşir ve ilk
 * `ISARETCI_KONU_AZAMI` FARKLI arama için `mevzuat_ara` çağrılır. Hiçbir durumda fırlatmaz. Konu yoksa ya da `acik: false` ise hiçbir çağrı yapılmaz (U5).
 */
async function isaretciAra(ctx: FederasyonBaglami, ipuclari: readonly AramaIpucu[], kapsamDisi: readonly string[], secenek: IsaretciSecenegi): Promise<IsaretciSonucu> {
  const bos: IsaretciSonucu = { isaretciler: [], uyarilar: [], notlar: [] };
  if (kapsamDisi.length === 0) return bos;
  if (!secenek.acik) {
    return {
      ...bos,
      notlar: [
        secenek.varsayilan
          ? `isaretci: işaretçi araması varsayılan olarak kapalı (isaretci=false); yapılmadı (kapsam dışı konular: ${kapsamDisi.join(", ")}). Aramak için isaretci=true verin (canlıda ölçülmedi; tahmini ek gecikme ≈ 5–15 sn).`
          : `isaretci: isaretci=false verildi; işaretçi araması yapılmadı (kapsam dışı konular: ${kapsamDisi.join(", ")}).`,
      ],
    };
  }

  const ilgili = kapsamDisi.filter((konu) => konuIlgiliMi(konu, secenek.profil, secenek.sorular));
  const ilgisiz = kapsamDisi.filter((konu) => !ilgili.includes(konu));
  const kayitsiz = ilgili.filter((konu) => konuIpucu(ipuclari, konu) === undefined);
  const notlar: string[] = [];
  if (ilgisiz.length > 0) notlar.push(`isaretci: değeri false, bilinmiyor ya da boş olan konular için arama başlatılmadı: ${ilgisiz.join(", ")}`);
  if (kayitsiz.length > 0) notlar.push(`isaretci: arama ipucu tanımlı olmayan konular için işaretçi aranmadı: ${kayitsiz.join(", ")}`);

  // öncelik sırası, sonra ifadeye göre birleştirme (aynı (ifade, tür) bir kez aranır; temsilci konu önceliği yüksek olandır), sonra kesme
  const anahtar = (i: AramaIpucu): string => JSON.stringify([i.ifade, i.tur ?? null]);
  const kayitli = ilgili.flatMap((konu) => {
    const ipucu = konuIpucu(ipuclari, konu);
    return ipucu === undefined ? [] : [ipucu];
  });
  kayitli.sort((a, b) => aramaSirasi(a.konu) - aramaSirasi(b.konu));
  const gruplar = new Map<string, { ipucu: AramaIpucu; konular: string[] }>();
  for (const i of kayitli) {
    const g = gruplar.get(anahtar(i));
    if (g === undefined) gruplar.set(anahtar(i), { ipucu: i, konular: [i.konu] });
    else g.konular.push(i.konu);
  }
  const liste = [...gruplar.values()];
  const secilen = liste.slice(0, ISARETCI_KONU_AZAMI);
  const atlanan = liste.slice(ISARETCI_KONU_AZAMI).flatMap((g) => g.konular);
  if (atlanan.length > 0) notlar.push(`isaretci: en çok ${ISARETCI_KONU_AZAMI} arama yapılır (öncelik: kişisel veri ve yurt dışı aktarım önce); aranmayan konular: ${atlanan.join(", ")}`);
  const birlesen = secilen.filter((g) => g.konular.length > 1);
  if (birlesen.length > 0) notlar.push(`isaretci: aynı aramayla karşılanan konular: ${birlesen.map((g) => g.konular.join(" + ")).join("; ")}`);
  if (secilen.length === 0) return { isaretciler: [], uyarilar: [], notlar };

  // üç aramaya kadar eşzamanlı (her arama kendi 50 sn bütçesine ve bekçi hız sınırına tabidir; kova aralıkları pratikte ardışıklaştırır)
  const sonuclar = await Promise.all(secilen.map((g) => tekAra(ctx, g.ipucu)));

  const isaretciler: UyumIsaretcisi[] = [];
  const uyarilar: string[] = [];
  secilen.forEach((g, sira) => {
    const konu = g.ipucu.konu;
    const s = sonuclar[sira] ?? { tur: "hata" as const, sebep: "arama_basarisiz" };
    if (s.tur === "kunyeler") {
      for (const kunye of s.kunyeler) isaretciler.push(UyumIsaretcisi.parse({ ...kunye, ad: kisalt(kunye.ad, ISARETCI_AD_AZAMI), dogrulanmamis: true, konu }));
      if (s.kunyeler.some((kunye) => [...kunye.ad].length > ISARETCI_AD_AZAMI)) notlar.push(`isaretci: ${konu}: bazı künye adları ${ISARETCI_AD_AZAMI} karaktere kısaltıldı (tam ad için mevzuat_ara)`);
      if (s.kismi.length > 0) {
        uyarilar.push("isaretci_aranamadi");
        notlar.push(`isaretci: ${konu}: kaynakların bir kısmı erişilemedi (${s.kismi.join(", ")}); sonuç eksik olabilir`);
      }
    } else if (s.tur === "yok") {
      notlar.push(`isaretci: ${konu}: sonuç bulunamadı (bu, ilgili mevzuatın olmadığı anlamına gelmez)`);
    } else {
      uyarilar.push("isaretci_aranamadi");
      notlar.push(`isaretci: ${konu}: arama yapılamadı (${s.sebep}); yükümlülükler etkilenmedi`);
    }
  });
  return { isaretciler, uyarilar: benzersiz(uyarilar), notlar };
}

// --- boyut sınırları ---------------------------------------------------------------------------------------------------------------------

/**
 * Dayanağa kaynak bağlantısı ekler. Katalogdaki `tertip` ve `resmi_link` yanıta GİTMEZ (bağlantıya dönüşür); dayanak ikisini de taşımıyorsa `resmi_link` null olur
 * (`tr_uri`den tahmin edilmez).
 */
const baglantiliDayanak = ({ tertip, resmi_link: acikBaglanti, ...dy }: Dayanak): UyumDayanagi => ({ ...dy, resmi_link: dayanakBaglantisi({ tr_uri: dy.tr_uri, tertip, resmi_link: acikBaglanti }) });
const baglantili = (dayanaklar: readonly Dayanak[]): UyumDayanagi[] => dayanaklar.map(baglantiliDayanak);
const baglantiliIstisnalar = (istisnalar: readonly Istisna[]): UyumIstisna[] => istisnalar.map((i) => ({ ozet: i.ozet, dayanak: baglantiliDayanak(i.dayanak) }));

/**
 * Kuralın inceleme durumunun düz cümlesi (her tam kayıtta `inceleme_notu`). Çelişki taraması `kismi` ise bunu AÇIKÇA söyler: tarama yalnız ikincil kaynaklardan yapılmıştır, canlı Kurul
 * kararı ve içtihat taraması yapılmamıştır (aleyhte/çelişen karar bulunmadığı söylenemez). Hiçbir durum tam bir taramayı ima etmez; `yapildi` bile "çelişki yok" demez.
 */
export function incelemeNotu(durum: string, celiskiTaramasi: string): string {
  const inceleme =
    durum === "hukukcu_onayli"
      ? "durum hukukcu_onayli olarak kayıtlı ama gerçek hukukçu onayı bu sistemde doğrulanamaz; ajan incelemeli gibi ele alın"
      : durum === "ajan_incelemeli"
        ? "ajan incelemeli; hukukçu onaylı değil"
        : "yalnız kaynak doğrulandı; bağımsız hukuki inceleme yok";
  const celiski =
    celiskiTaramasi === "yapildi"
      ? "çelişki taraması yapıldı (bulgular varsa celiski_notu'nda; çelişki bulunmaması kuralın doğruluğu demek değildir)"
      : celiskiTaramasi === "kismi"
        ? "çelişki taraması kısmi — canlı Kurul/içtihat taraması yapılmadı"
        : "çelişki taraması yapılmadı";
  return `${inceleme}; ${celiski}`;
}

type OzetKaynagi = {
  kimlik: string;
  surum: number;
  baslik: string;
  alan: KuralAlani;
  durum: string;
  bayat: boolean;
  lisans_gerektirir: boolean;
  celiski_taramasi: string;
  dayanaklar: readonly Pick<Dayanak, "tr_uri" | "alinti">[];
  /** Özet yalnız VARLIĞINI/SAYISINI taşır (R2 I-1): metin tam kayıttadır, `kimlikler` ile istenir. */
  celiski_notu: unknown;
  istisnalar: readonly unknown[];
  parametreler: readonly unknown[];
};

/** Kuralın dayandığı maddeler, dayanak sırasıyla: `6698 m.5, m.6`, `213 m.253, m.254, 193 m.46 (+2)`. Metni iptal ya da mülga olan madde öyle yazılır (`5651 m.9 (iptal)`): özette alıntı yoktur. Kanun maddesi olmayan dayanak adresiyle yazılır. */
function maddeYazimi(dayanaklar: OzetKaynagi["dayanaklar"]): string {
  const adlar = benzersiz(
    dayanaklar.map(({ tr_uri, alinti }) => {
      const kalkan = /^\((İptal|Mülga)/u.exec(alinti)?.[1];
      return `${maddeAdi(tr_uri)}${kalkan === undefined ? "" : ` (${trKucuk(kalkan)})`}`;
    }),
  );
  // öncekiyle aynı kanunun numarası yinelenmez
  const yazilan = adlar.slice(0, MADDE_YAZIMI_AZAMI).join(", ").replace(/(?<=([^\s,]+) [^,]+, )\1 /gu, "");
  return adlar.length > MADDE_YAZIMI_AZAMI ? `${yazilan} (+${adlar.length - MADDE_YAZIMI_AZAMI})` : yazilan;
}

/**
 * Kuralın özeti: yanıt boyut hedefi aşılınca tam kayıt yerine yazılır. Kaynağa giden adresleri (`dayanak_tr_uri`, tekrarsız) ve durumunu taşır; yükümlülük metni, alıntı ve
 * parametre taşımaz. `taslak` durumlu kural buraya gelirse zod reddeder (taslak hiçbir zaman dönmez).
 */
const ozetle = (r: OzetKaynagi, netlestiren: readonly ProfilAlani[] = []): UyumKuralOzeti =>
  UyumKuralOzeti.parse({
    kimlik: r.kimlik,
    madde: maddeYazimi(r.dayanaklar),
    surum: r.surum,
    baslik: r.baslik,
    alan: r.alan,
    durum: r.durum,
    bayat: r.bayat,
    lisans_gerektirir: r.lisans_gerektirir,
    celiski_taramasi: r.celiski_taramasi,
    dayanak_tr_uri: [...new Set(r.dayanaklar.map((dy) => dy.tr_uri))],
    netlestiren_alanlar: [...netlestiren],
    celiski_notu_var: r.celiski_notu !== null && r.celiski_notu !== undefined,
    istisna_sayisi: r.istisnalar.length,
    parametre_sayisi: r.parametreler.length,
  });

/** Şema işaretinin önem puanı: özel nitelikli, yurt dışına veri gönderen paket ve yüksek güvenli işaretler önce. */
const isaretPuani = (i: SemaIsareti): number => (i.ozel_nitelikli ? 4 : 0) + (i.yurt_disi === true ? 2 : 0) + (i.guven === "yuksek" ? 1 : 0);

/** İşaret sıraları, önem sırasıyla (puan azalan, eşitlikte girdi sırası). */
const isaretSirasi = (isaretler: readonly SemaIsareti[]): number[] => isaretler.map((_, sira) => sira).sort((a, b) => isaretPuani(isaretler[b]!) - isaretPuani(isaretler[a]!) || a - b);

/**
 * Şema işaretlerinin en çok `azami` tanesi: önem sırasıyla (özel nitelikli, yurt dışına veri gönderen paket ve yüksek güvenli işaretler ÖNCE); seçilenler yine girdi sırasında döner.
 * `azami` altındaysa hiçbir şey değişmez.
 */
function isaretSec(isaretler: readonly SemaIsareti[], azami: number): SemaIsareti[] {
  if (isaretler.length <= azami) return [...isaretler];
  return isaretSirasi(isaretler)
    .slice(0, azami)
    .sort((a, b) => a - b)
    .map((sira) => isaretler[sira]!);
}

/** İşaretlerin önem sırasıyla (bkz. `isaretSirasi`) her birinin yanıttaki baytı (+1: ayraç): elastik pay bu toplamlarla hesaplanır. */
const isaretMaliyetleri = (isaretler: readonly SemaIsareti[]): number[] => isaretSirasi(isaretler).map((sira) => jsonBayt(UyumSemaIsareti.parse(isaretler[sira]!)) + 1);

/** Katkı başına en çok `n` kaynak listelenirse `profil_katkisi`nın baytı (`kaynak_sayisi` her zaman tümünü sayar). */
const katkiBayti = (katkilar: readonly UyumProfilKatkisi[], n: number): number => jsonBayt(katkilar.map((k) => ({ ...k, kaynaklar: k.kaynaklar.slice(0, n) })));

/** İşaretçi künyelerinden konu başına ilk `n`i (arama sırası korunur). */
function kunyeSinirla(kunyeler: readonly UyumIsaretcisi[], n: number): UyumIsaretcisi[] {
  const sayac = new Map<string, number>();
  return kunyeler.filter((k) => {
    const say = sayac.get(k.konu) ?? 0;
    sayac.set(k.konu, say + 1);
    return say < n;
  });
}

/** Metni en çok `azami` kod noktaya indirir (fazlaysa "…" ile biter; vekil çiftler bölünmez). */
function kisalt(metin: string, azami: number): string {
  const noktalar = [...metin];
  return noktalar.length <= azami ? metin : `${noktalar.slice(0, azami - 1).join("")}…`;
}

/** `sinif sayı` dökümü (çoktan aza, eşitlikte ada göre); kırpılan işaretlerin yanıtta görünmeyen kısmını da sayar. */
function sinifDokumu(isaretler: readonly SemaIsareti[]): string {
  const sayac = new Map<string, number>();
  for (const i of isaretler) sayac.set(i.sinif, (sayac.get(i.sinif) ?? 0) + 1);
  return [...sayac].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([sinif, n]) => `${sinif} ${n}`).join(", ");
}

/** Ad listesi nota sığacak kadar: ilk `NOT_PAKET_AZAMI` ad + "(+N daha)". */
function adListesi(adlar: readonly string[]): string {
  const goster = adlar.slice(0, NOT_PAKET_AZAMI);
  const fazla = adlar.length - goster.length;
  return `${goster.join(", ")}${fazla > 0 ? ` (+${fazla} daha)` : ""}`;
}

// --- ortak yanıt kurucu ---------------------------------------------------------------------------------------------------------------

type SemaCiktisi = { tarama: SemaTaramasi; birlesim: Birlesim };

type YanitGirdisi = {
  ctx: FederasyonBaglami;
  kaynak: UyumKaynagi;
  profil: ProjeProfili;
  alanlar: readonly string[] | undefined;
  sorular: readonly Soru[] | undefined;
  /** Tam kaydı istenen kural kimlikleri (R2 I-1); verilmezse seçim öncelik sırasıyla yapılır. */
  kimlikler: readonly string[] | undefined;
  /** İşaretçi aramasına izin var mı (girdideki `isaretci`, varsayılan FALSE: R2 I-7, canlıda ölçülmedi). */
  isaretci: boolean;
  /** `isaretci` girdide hiç verilmedi (not "verildi" demesin). */
  isaretciVarsayilan: boolean;
  sorgu: Record<string, unknown>;
  sema: SemaCiktisi | null;
  /** Kaynak nöbetinin D1 satırı; okunamadıysa `durum: null` (`nobetOku` asla fırlatmaz). */
  nobet: NobetOkumasi;
};

/** Yükseltme sırasındaki bir kural: tam kayıt ya da özet olarak yanıtta MUTLAKA bulunur (hiçbiri düşmez). */
export type Aday = {
  kimlik: string;
  /** `kimlikler` ile tam kaydı İSTENEN kural (her şeyden önce gelir). */
  istenen: boolean;
  /**
   * Tam kaydın taşıdığı, özetin taşımadığı bilgi derecesi (R2 I-1; son inceleme turu 2, N-M3): 2 = çelişki notu var (72 saat / AYM iptali gibi, yanıta ulaşması en değerli), 1 = yalnız istisnası var,
   * 0 = ikisi de yok. Tek bir "izli" bayrağı 17 istisnalı kuralla 4 çelişki notlu kuralı eşitliyor ve notluları kimlik sırasına bırakıyordu.
   */
  iz: 0 | 1 | 2;
  /** Tetiği bilinmiyor (`kosullu`) ya da bekleyen süzgeç dışı gerekçe kuralı: kesin yükümlülükten sonra gelir. */
  bekliyor: boolean;
  /** Tetikte geçen ve profilin BİLDİĞİ özgül alan sayısı (`kisisel_veri` her kuralın kapısı olduğundan sayılmaz). */
  ozgul: number;
  /** `veri_yeri` hükmünün gerekçesi mi. */
  gerekce: boolean;
  /** Tam kaydın özete göre ek baytı (tam kayda yükseltmenin maliyeti). */
  fark: number;
};

/**
 * Yükseltme sırası: istenen (`kimlikler`) kural önce, sonra kesin yükümlülük (bekleyen sonra), sonra çelişki notu olanlar, sonra yalnız istisnası olanlar (tam kaydın en çok bilgi taşıdığı kurallar;
 * N-M3: iki kademe), sonra profile özgüllük (çok olan önce), sonra veri yeri gerekçesi, sonra kimlik (belirlenimli). Kimlik sırası TEK başına belirleyici değildir.
 * Test için dışa açıktır (`istenen` satırı yalnız özet/grup sırasını etkiler: `yukSirasi`; N-M5).
 */
export const adayKarsilastir = (a: Aday, b: Aday): number =>
  Number(b.istenen) - Number(a.istenen) ||
  Number(a.bekliyor) - Number(b.bekliyor) ||
  b.iz - a.iz ||
  b.ozgul - a.ozgul ||
  Number(b.gerekce) - Number(a.gerekce) ||
  (a.kimlik < b.kimlik ? -1 : a.kimlik > b.kimlik ? 1 : 0);

/** Yanıtın hangi parçaları hangi ayrıntıyla yazıldığı: `tam` kimlikleri tam kayıtla, geri kalan kurallar özetle; `isaretN`/`katkiN` `sema_tara` listeleri. */
type Secim = {
  tam: Set<string>;
  /** Tam kayda yükseltilmeyen (veri yeri gerekçesi olmayan) koşullu kuralların alan gruplarında en çok kaç kimlik listelenir (`sayi` hepsini sayar). `Infinity` hepsi (saklama yanıtı varken). */
  kimlikN: number;
  /**
   * Kademeli gruplama (R3-M1): tam kaydı olmayan, veri yeri gerekçesi OLMAYAN yükümlülüklerden öncelik sırasıyla (`adayKarsilastir`) en çok kaçı ÖZET kalır; geri kalanı alan grubu olur.
   * `Infinity` hepsi özet, `0` hepsi grup. Gerekçe yükümlülükleri hiçbir zaman gruplanmaz.
   */
  yukOzetN: number;
  /** Saklama yanıtının dayandığı kurallardan (yükümlülük ya da koşullu) en çok kaçı gruba inmez, özet kalır. `Infinity` hepsi; saklama sorulmadıysa etkisizdir. */
  saklamaOzetN: number;
  isaretN: number;
  katkiN: number;
  /** Konu başına listelenen işaretçi künyesi sayısı. */
  kunyeN: number;
  /** Hedef tutturulamadıysa gerçek yanıtın baytı (yanıt bunu açıkça söyler: `yanit_hedefi_asildi`); aksi hâlde null. */
  asildi: number | null;
};

/**
 * Elastik bütçe (düzeltme turu 2, N-I1): tek bir bayt bütçesi, hiçbir pay SABİT değildir. Sıra: (1) TABAN: her şey en küçük hâlde (özet/grup, `TABAN_ISARET` işaret, katkı başına 1 kaynak, konu başına 1 künye,
 * kimlik listesi yok); sığmazsa yükümlülükler de grup olur, sonra işaret/katkı/künye de sıfırlanır; (2) kalan bütçe öncelik sırasıyla dağıtılır: şema işaretleri (en çok `SEMA_ISARETI_BAYT_AZAMI`),
 * katkı kaynakları (`KATKI_BAYT_AZAMI`), işaretçi künyeleri (`KUNYE_BAYT_AZAMI`), grup kimlik listeleri, en son tam kayıtlar. Her adım gerçek yanıtla ölçülür; en sıkı tabana rağmen sığmazsa
 * yanıt bunu AÇIKÇA söyler (`yanit_hedefi_asildi`).
 */
const GRUP_KIMLIK_AZAMI = 12;
const GRUP_KIMLIK_ADIMLARI: readonly number[] = [GRUP_KIMLIK_AZAMI, 6, 3];

/**
 * Taban seçimi (R3-M2): `tabanlar` gevşekten sıkıya sıralıdır; ilk SIĞAN (`boyut <= hedef`) seçilir, sıkı tabanlar yalnız öncekiler sığmayınca kurulur/ölçülür. Hiçbiri sığmazsa en sıkı taban
 * `sigdi: false` ile döner (çağıran `yanit_hedefi_asildi` söyler). Boş liste programlama hatasıdır (`RangeError`).
 */
export function tabanSec<S, Z>(tabanlar: readonly S[], kur: (taban: S) => Z, olc: (cikti: Z) => number, hedef: number): { secim: S; cikti: Z; boyut: number; sigdi: boolean } {
  if (tabanlar.length === 0) throw new RangeError("tabanSec: en az bir taban gerekir");
  let son: { secim: S; cikti: Z; boyut: number; sigdi: boolean } | undefined;
  for (const taban of tabanlar) {
    const cikti = kur(taban);
    const boyut = olc(cikti);
    son = { secim: taban, cikti, boyut, sigdi: boyut <= hedef };
    if (son.sigdi) return son;
  }
  return son!;
}

/**
 * Tam kayda terfi (R3-M2, düzeltme 3 B9): `siraliAdaylar` öncelik sırasıyla verilir. 1) TAHMİN: her adayın `fark`ı (tam kaydın özete göre ek baytı) `kullanilan`a eklenir, `kullanilan + fark + marj > hedef`
 * olan ilk adayda durulur (sonraki küçük aday öne geçmez); `atla` true ise (açıkça istenen kimlikler, N-M1) sığmayan aday ATLANIR ve sonrakiler denenir: büyük bir kural küçük istenen
 * kuralı engellemez (sığmayanlar notta adıyla yazılır). 2) ÖLÇÜM: `boyutla` gerçek yanıtı ölçer; hedefi aşıyorsa terfiler SONDAN geri alınır (son terfi ilk çıkar) ve yeniden ölçülür. 3) KALANLAR: `marj`
 * yüzünden dışarıda kalmış ama gerçekte sığan kayıt kaybolmasın diye alınmayan ilk adaydan başlayarak her aday gerçek yanıtla denenir: sığan alınır, sığmayanda durulur (`atla` ise atlanır). Bu adım yalnız
 * ekler, küme küçülmez; ek ölçüm en çok "alınan + 1", `atla` ile en çok kalan aday sayısıdır.
 * Dönen `boyut`, dönen `tam` kümesinin ölçümüdür: `boyutla`nın hedefi AŞMAYAN son çağrısı (sonraki çağrılar alınmayan denemelerdir). `tahminle`: ilk iki aşamanın bıraktığı küme.
 */
export function terfiEt(
  siraliAdaylar: readonly { kimlik: string; fark: number }[],
  kullanilan: number,
  hedef: number,
  marj: number,
  boyutla: (tam: ReadonlySet<string>) => number,
  atla = false,
): { tam: Set<string>; boyut: number; tahminle: Set<string> } {
  const tam = new Set<string>();
  const terfi: string[] = [];
  let tahmin = kullanilan;
  for (const a of siraliAdaylar) {
    if (tahmin + a.fark + marj > hedef) {
      if (atla) continue; // açıkça istenen kurallarda (`kimlikler`): sığmayan atlanır, sonraki küçük aday alınır (N-M1)
      break;
    }
    tam.add(a.kimlik);
    terfi.push(a.kimlik);
    tahmin += a.fark;
  }
  let boyut = boyutla(tam);
  while (boyut > hedef && terfi.length > 0) {
    tam.delete(terfi.pop()!);
    boyut = boyutla(tam);
  }
  const tahminle = new Set(tam);
  for (const a of siraliAdaylar) {
    if (tam.has(a.kimlik)) continue;
    const deneme = boyutla(new Set([...tam, a.kimlik]));
    if (deneme <= hedef) {
      tam.add(a.kimlik);
      boyut = deneme;
    } else if (!atla) break;
  }
  return { tam, boyut, tahminle };
}

/** Yanıtta tam, özet ya da grup olarak yer alacak bir kural kaydı (üç liste: yükümlülük, koşullu, süzgeç dışı veri yeri gerekçesi). */
type Oge = {
  kimlik: string;
  alan: KuralAlani;
  /** `veri_yeri.gerekce` içinde: gerekçe kuralları gruplanmaz (kaynak adresleri kural başına özette kalır). */
  gerekce: boolean;
  netlestiren: readonly ProfilAlani[];
  tam: unknown;
  ozet: UyumKuralOzeti;
};

/** Kuralları `alan`a göre gruplar (alan sırası `KURAL_ALANLARI`, grup içinde girdi sırası): `sayi` hepsini sayar, `kimlikler` ilk `kimlikN`i ve `adiKalir` olanların hepsini listeler. */
function gruplaOgeleri(ogeler: readonly Oge[], kimlikN: number, adiKalir: (kimlik: string) => boolean): UyumKuralGrubu[] {
  const gruplar = new Map<string, Oge[]>();
  for (const o of ogeler) {
    const liste = gruplar.get(o.alan);
    if (liste === undefined) gruplar.set(o.alan, [o]);
    else liste.push(o);
  }
  return KURAL_ALANLARI.filter((alan) => gruplar.has(alan)).map((alan) => {
    const g = gruplar.get(alan)!;
    const sayac = new Map<ProfilAlani, number>();
    for (const o of g) for (const a of o.netlestiren) sayac.set(a, (sayac.get(a) ?? 0) + 1);
    // çok kuralı çözen alan önce; eşitlikte profil alan sırası (belirlenimli)
    const netlestiren = [...sayac].sort((x, y) => y[1] - x[1] || PROFIL_ALANLARI.indexOf(x[0]) - PROFIL_ALANLARI.indexOf(y[0])).map(([a]) => a);
    return UyumKuralGrubu.parse({ alan, sayi: g.length, netlestiren_alanlar: netlestiren, kimlikler: g.filter((o, i) => i < kimlikN || adiKalir(o.kimlik)).map((o) => o.kimlik) });
  });
}

/** Saklama yanıtının dayandığı kurallar (dönmeyen kayıtlarınki girmez). */
const saklamaDayanaklari = (saklama: UyumSaklama | null): ReadonlySet<string> => new Set((saklama?.kayitlar ?? []).flatMap((x) => [...x.kurallar, ...x.sureler.map((s) => s.kimlik)]));

/**
 * `saklama` da süzgeçten bağımsızdır: süresi ya da açıklaması yanıtta kullanılan ama `yukumlulukler`/`kosullu` listesinde olmayan kurallar. Bunlar da nöbete, bayatlık uyarısına ve notlara
 * girer; yoksa süzgeçli çağrıda süre, kaynağı değişmiş ya da doğrulaması eskimiş bir kuraldan sessizce gelirdi.
 */
function suzgecDisiSaklama(k: Katalog, d: UyumDegerlendirmesi, kullanilan: ReadonlySet<string>): Katalog["kurallar"] {
  const icerde = new Set([...d.yukumlulukler, ...d.kosullu].map((r) => r.kimlik));
  return k.kurallar.filter((r) => kullanilan.has(r.kimlik) && !icerde.has(r.kimlik));
}

/** Katalogda veri yerini etkileyebilen (`veri_yeri_etkisi` olan, taslak olmayan) kural sayısı. */
const veriYeriEtkiliKural = (k: Katalog): number =>
  k.kurallar.filter((r) => (DONEN_DURUMLAR as readonly string[]).includes(r.durum) && r.veri_yeri_etkisi !== null && r.veri_yeri_etkisi !== undefined).length;

async function yanitKur(g: YanitGirdisi): Promise<Zarf> {
  const simdiMs = saatAl(g.ctx).simdi();
  const simdi = new Date(simdiMs);
  const sorular = g.sorular ?? [];
  const k = g.kaynak.katalog;

  const d = uyumDegerlendir(k, g.profil, {
    ...(g.alanlar === undefined ? {} : { alanlar: g.alanlar }),
    ...(g.sorular === undefined ? {} : { sorular: g.sorular }),
    simdi,
  });
  const { dayanilanlar, ...kapsam } = katalogKapsami(k, g.alanlar);
  const tam = suzgecsizDegerlendirme(k, g.profil, d, simdi, g.alanlar, sorular);
  const filtreDisi = filtreDisiVeriYeri(d, tam);
  const veriYeriKuralSayisi = d.veri_yeri === null ? null : veriYeriEtkiliKural(k);

  // saklama yalnız sorulursa hesaplanır; motorun süzgeçli çıktısını değil bütün kataloğu kullanır
  const saklama = sorular.includes("ne_kadar_saklanir") ? saklamaYaniti({ katalog: k, sozluk: g.kaynak.saklama ?? null, profil: g.profil }) : null;
  const saklamaBolumu = saklama?.saklama ?? null;
  const hedef = saklamaBolumu === null ? YANIT_BAYT_HEDEFI : SAKLAMA_YANIT_BAYT_HEDEFI;
  const saklamaKurallari = saklamaDayanaklari(saklamaBolumu);
  const saklamaDisi = suzgecDisiSaklama(k, d, saklamaKurallari);
  /** Yanıtın dayandığı her kural, birer kez: yükümlülük, koşullu, süzgeç dışındaki veri yeri gerekçesi ve saklama kuralı. */
  const kullanilanKurallar = [...new Map([...d.yukumlulukler, ...d.kosullu, ...suzgecDisiGerekce(d, tam).map((e) => e.r), ...saklamaDisi].map((r) => [r.kimlik, r] as const)).values()];

  const uyarilarTaban: string[] = [...d.uyarilar, ...saklamaDisi.filter((r) => kuralBayatMi(r, simdi)).map((r) => bayatKuralUyarisi(r.kimlik)).sort()];
  // genel not yanıttaki kuralların DURUM KARIŞIMINDAN üretilir (R2 I-5)
  const notlarTaban: string[] = [genelNot(kullanilanKurallar.map((r) => r.durum))];
  // Mesafeli sözleşme kurallarının tetiği çevrim içi satışa bağlıdır: telefonla satan projede sessizce düşmesinler. Yükümlülük üretilmez.
  if (g.profil.b2c_satis === true && g.profil.elektronik_ticaret === false && g.profil.aracilik_hizmeti === false && (g.alanlar === undefined || g.alanlar.includes("e_ticaret"))) notlarTaban.push(UZAKTAN_SATIS_NOTU);
  // kısa yönlendirmeler; belli kuralların metni istenmişse (`kimlikler`) yer onlarındır
  if (g.kimlikler === undefined) {
    notlarTaban.push(...abonelikNotu(g.ctx.env));
    const aydinlatma = d.yukumlulukler.find((r) => r.kimlik === AYDINLATMA_KURALI);
    const rol = g.profil.veri_isleme_rolu;
    // kuralın yükümlüsü «veri sorumlusu veya yetkilendirdiği kişi»dir, tetiği ise role bakmaz
    if (aydinlatma !== undefined)
      notlarTaban.push(
        `${maddeYazimi(aydinlatma.dayanaklar)}: ${
          rol === "isleyen"
            ? `aydınlatmanın yükümlüsü veri sorumlusudur (${AYDINLATMA_KURALI}); işleyen, yalnız onun yetkilendirdiği kişiyse yapar.`
            : `${rol === "sorumlu" || rol === "her_ikisi" ? "" : "veri sorumlusuysanız "}aydınlatma yükümlülüğü doğuyor (${AYDINLATMA_KURALI}); sonuca maddesiyle yazın.`
        }`,
      );
    const ulkeler = g.profil.kullanici_ulkeleri;
    // GDPR yalnız AB üyelerinde değil Norveç, İzlanda ve Lihtenştayn'da da uygulanır: ülke listesi tutulmaz, not koşullu yazılır
    if (d.yukumlulukler.some((r) => r.alan === "kvkk") && (!Array.isArray(ulkeler) || ulkeler.some((u) => u !== "TR")))
      notlarTaban.push('AB\'de kullanıcı varsa GDPR\'ı ezberden yazmayın, okuyun: resmi_veri {"kaynak":"cellar","kimlik":"cellar:32016R0679","sorgu":"Article 17"}. AB\'deki kişilere mal ya da hizmet sunuyorsanız uygulanıp uygulanmadığını Article 3\'ten okuyun; Türkiye\'de kendiliğinden bağlayıcı değildir.');
  }

  // Sicile kayıt (6698 m.16) katalogda dönebilen bir kural değildir: söylenmezse KVKK listesi tam sanılır. Yükümlüsü veri sorumlusudur; yalnız işleyene yazılmaz.
  if (g.profil.veri_isleme_rolu !== "isleyen" && kullanilanKurallar.some((r) => r.alan === "kvkk")) notlarTaban.push("6698 m.16 (VERBİS kaydı) değerlendirilmedi; istisnaları Kurul kararlarındadır.");

  const suzgecVar = g.alanlar !== undefined && g.alanlar.length > 0;
  const veriYeriNotu =
    d.veri_yeri !== null && suzgecVar
      ? ` veri_yeri süzgeçten bağımsızdır: veri yeri etkisi olan ${veriYeriKuralSayisi} kuralla hesaplandı (kaynakları veri_yeri.gerekce_kurallari, veri_yeri.gerekce_ozeti ya da yukumlulukler/kosullu içindedir).`
      : "";
  const saklamaNotu =
    saklamaBolumu !== null && suzgecVar
      ? ` saklama süzgeçten bağımsızdır: bütün kurallara bakıldı${
          saklamaDisi.length === 0 ? "" : `; süzgeç dışından ${saklamaDisi.length} kural kullanıldı (${dayanilanDuzenlemeler(saklamaDisi)}). Bu kuralların sürümü ve metni için alanlar süzgeci olmadan yeniden sorun`
        }.`
      : "";
  const suzgecsizNotu = veriYeriNotu + saklamaNotu;
  if (kapsam.degerlendirilen_kural === 0) {
    uyarilarTaban.push("katalog_kapsami_yok");
    notlarTaban.push(
      kapsam.donebilir_kural === 0
        ? `katalog kapsamı yok: katalogda (sürüm ${d.katalog_surumu}) döndürülebilir kural yok; 0 kural değerlendirildi. Boş yanıt "yükümlülük yok" ya da "uygundur" demek DEĞİLDİR.`
        : `katalog kapsamı yok: alanlar süzgeci hiçbir kuralı seçmedi; yükümlülük listesi için 0 kural değerlendirildi (katalogda ${kapsam.donebilir_kural} döndürülebilir kural var).${suzgecsizNotu} Boş yanıt "yükümlülük yok" ya da "uygundur" demek DEĞİLDİR.`,
    );
  } else {
    // süzgeçli çağrıda veri_yeri ve saklama bütün kurallarla hesaplanır (`suzgecsizNotu`): "değerlendirilmedi" cümlesi orada yalnız yükümlülük listesi için doğrudur
    notlarTaban.push(
      `katalog kapsamı: ${kapsam.degerlendirilen_kural} kural değerlendirildi (katalogda ${kapsam.donebilir_kural} döndürülebilir kural). ` +
        `${dayanilanlar}; ${suzgecsizNotu === "" ? "" : "yükümlülük listesi için "}bu listede olmayan hiçbir düzenleme değerlendirilmedi.${suzgecsizNotu}`,
    );
  }

  if (saklama !== null && saklamaBolumu === null) notlarTaban.push("saklama: süre bilgisi verilemedi; bu, saklama gerekmediği anlamına gelmez.");
  const nobet = nobetYaniti(g.nobet, kullanilanKurallar);
  uyarilarTaban.push(...nobet.uyarilar);
  notlarTaban.push(...nobet.notlar);

  // --- kayıtlar: her kural hem tam hem özet biçimde hazırlanır (bütçe sonra seçer) --------------------------------------------------------------------------------------
  const gerekceKimlikleri = new Set(d.veri_yeri?.gerekce ?? []);
  const kuralTetigi = new Map<string, Tetik>();
  for (const r of k.kurallar) if (!kuralTetigi.has(r.kimlik)) kuralTetigi.set(r.kimlik, r.tetik);
  const ozgullukSayisi = (kimlik: string): number => {
    const t = kuralTetigi.get(kimlik);
    return t === undefined ? 0 : tetikAlanlari(t).filter((a) => a !== "kisisel_veri" && bilinenDeger(g.profil, a) !== undefined).length;
  };
  // `fark`: tam kayda yükseltmenin ek baytı. Bütçe aşıldığında gerekçe (ya da saklama yanıtının dayanağı) olmayan koşullu kural zaten yalnız bir grup girdisidir (özeti yoktur): fark tam kaydın kendisi alınır (tutucu tahmin).
  const istenenKimlikler = g.kimlikler === undefined ? null : new Set(g.kimlikler);
  const adayOlustur = (kimlik: string, bekliyor: boolean, tamKayit: unknown, ozet: UyumKuralOzeti, iz: 0 | 1 | 2): Aday => {
    const gerekce = gerekceKimlikleri.has(kimlik);
    const grupta = bekliyor && !gerekce && !saklamaKurallari.has(kimlik);
    return { kimlik, istenen: istenenKimlikler?.has(kimlik) === true, iz, bekliyor, ozgul: ozgullukSayisi(kimlik), gerekce, fark: Math.max(0, jsonBayt(tamKayit) - (grupta ? 0 : jsonBayt(ozet))) };
  };
  const izDerecesi = (r: { celiski_notu: unknown; istisnalar: readonly unknown[] }): 0 | 1 | 2 => (r.celiski_notu !== null && r.celiski_notu !== undefined ? 2 : r.istisnalar.length > 0 ? 1 : 0);

  const adaylar: Aday[] = [];
  const yukumlulukler = d.yukumlulukler.map((r) => {
    const tamKayit = { ...r, inceleme_notu: incelemeNotu(r.durum, r.celiski_taramasi), dayanaklar: baglantili(r.dayanaklar), istisnalar: baglantiliIstisnalar(r.istisnalar) };
    const ozet = ozetle(r);
    adaylar.push(adayOlustur(r.kimlik, false, tamKayit, ozet, izDerecesi(r)));
    return { kimlik: r.kimlik, alan: r.alan, gerekce: gerekceKimlikleri.has(r.kimlik), netlestiren: [], tam: tamKayit, ozet } satisfies Oge;
  });
  const kosullu = d.kosullu.map((r) => {
    const tamKayit = { ...r, inceleme_notu: incelemeNotu(r.durum, r.celiski_taramasi), dayanaklar: baglantili(r.dayanaklar), istisnalar: baglantiliIstisnalar(r.istisnalar) };
    const ozet = ozetle(r, r.netlestiren_alanlar);
    adaylar.push(adayOlustur(r.kimlik, true, tamKayit, ozet, izDerecesi(r)));
    return { kimlik: r.kimlik, alan: r.alan, gerekce: gerekceKimlikleri.has(r.kimlik), netlestiren: r.netlestiren_alanlar, tam: tamKayit, ozet } satisfies Oge;
  });
  const gerekceDisi = suzgecDisiGerekce(d, tam).map(({ r, bekliyor, netlestiren }) => {
    // `durum` motor tipinde `taslak`ı da içerir ama taslak hiçbir zaman dönmez: zod sözleşmeyi çalışma zamanında da zorlar.
    const tamKayit = UyumVeriYeriKurali.parse({ kimlik: r.kimlik, baslik: r.baslik, alan: r.alan, durum: r.durum, bayat: r.bayat, celiski_taramasi: r.celiski_taramasi, inceleme_notu: incelemeNotu(r.durum, r.celiski_taramasi), tetik_durumu: bekliyor ? "bekliyor" : "tetiklendi", dayanaklar: baglantili(r.dayanaklar) });
    const ozet = ozetle(r, netlestiren);
    adaylar.push(adayOlustur(r.kimlik, bekliyor, tamKayit, ozet, izDerecesi(r)));
    return { kimlik: r.kimlik, alan: r.alan, gerekce: true, netlestiren, tam: tamKayit, ozet } satisfies Oge;
  });

  // `kimlikler`: bu yanıtta (yükümlülük, koşullu ya da veri yeri gerekçesi olarak) bulunmayan kimlik YOK SAYILIR. Bulunmama nedeni (katalogda yok, tetiklenmedi, süzgeç dışı, döndürülemez) AYIRT EDİLMEZ:
  // aynı cümle; böylece bir kimliğin katalogda olup olmadığı (taslak dâhil) bu yoldan sızmaz.
  const adayKimlikleri = new Set(adaylar.map((a) => a.kimlik));
  const bulunmayanKimlikler = (g.kimlikler ?? []).filter((kimlik) => !adayKimlikleri.has(kimlik));
  if (bulunmayanKimlikler.length > 0) {
    uyarilarTaban.push("filtre_yok_sayildi");
    notlarTaban.push(
      `kimlikler: ${bulunmayanKimlikler.length} kimlik bu yanıttaki kurallar arasında yok, yok sayıldı (${adListesi(bulunmayanKimlikler.map((kimlik) => kisalt(kimlik, 80)))}): ` +
        "yalnız bu profil için yükümlülük ya da koşullu olarak (ya da veri yeri gerekçesi olarak) dönen kuralın kimliği istenebilir; kimliği yanıttaki özet/grup listelerinden alın.",
    );
  }

  // çelişki notunu «kurma» diye okuyan ajan, kanunun istediği adımı koddan çıkarıyor (üçüncü kart ölçümü). Notların kimi yürürlüğe girmiş, kimi ileride girecek bir iptali yazar: söz ikisine de uyar
  // Gün nottan, «yürürlük » sözünden sonra okunur (kesin gün «≈» taşımaz; notta karar tarihi de geçer): kural çoğu yanıtta özet gelir, notun metni orada yoktur
  const iptalGunu = (not: string): string => {
    const [gun] = not.includes("iptal") ? (/(?<=yürürlük )≈?\d{1,2}\/\d{1,2}\/\d{4}/u.exec(not) ?? []) : [];
    return gun === undefined ? "" : `; iptalin yürürlüğü ${gun}`;
  };
  const notlular = d.yukumlulukler.filter((r) => r.celiski_notu != null && istenenKimlikler?.has(r.kimlik) !== false);
  if (notlular.length > 0) {
    notlarTaban.push(
      `celiski_notu: ${adListesi(notlular.map((r) => `${r.kimlik} (${maddeYazimi(r.dayanaklar)}${iptalGunu(r.celiski_notu!.not)})`))}: «yapmayın» demek değildir, yükümlülüğü yalnız bu not yüzünden çıkarmayın; notu kullanıcıya bildirin.${
        notlular.some((r) => r.celiski_notu!.not.includes("iptal")) ? " İptal edilen hükme, iptalin yürürlük gününden sonra dayanmayın." : ""
      }`,
    );
  }

  // çelişki taraması KISMİ olan kurallar (yanıtın dayandığı her kural; hangi biçimde yazıldığından bağımsız): uyarı + not, tam taramaymış gibi görünmez
  const kismiKurallar = kullanilanKurallar.filter((r) => r.celiski_taramasi === "kismi").map((r) => r.kimlik).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (kismiKurallar.length > 0) {
    uyarilarTaban.push("celiski_taramasi_kismi");
  }
  // `kimlikler` verildiyse yalnız istenenlerin adı yazılır (yer istenen metinlere kalır); öbür kısmi kurallar sayıyla söylenir
  const kismiIstenen = istenenKimlikler === null ? kismiKurallar : kismiKurallar.filter((kimlik) => istenenKimlikler.has(kimlik));
  const kismiIstenmeyen = kismiKurallar.length - kismiIstenen.length;
  // Hemen hepsi kısmiyse on ad ve «+46 daha» yerine ayrık olanlar yazılır: hem kısadır hem hangi kuralın taranmış olduğunu söyler
  const kismiOlmayan = kullanilanKurallar.filter((r) => r.celiski_taramasi !== "kismi").map((r) => r.kimlik);
  const kismiHepsi = istenenKimlikler === null && kismiKurallar.length > NOT_PAKET_AZAMI && kismiOlmayan.length <= KISMI_AYRIK_AZAMI;
  const kismiAdlari = kismiHepsi ? `${kismiOlmayan.length === 0 ? "" : `${kismiOlmayan.join(", ")} dışında `}yanıttaki kuralların hepsi` : [...(kismiIstenen.length > 0 ? [adListesi(kismiIstenen)] : []), ...(kismiIstenmeyen > 0 ? [`istenmeyen ${kismiIstenmeyen} kural`] : [])].join(" ve ");
  // yükümlülüklerin yükseltme/gruplama önceliği (`adayKarsilastir`): kademeli gruplamada ilk `yukOzetN` yükümlülük özet kalır
  const yukSirasi = new Map([...adaylar].sort(adayKarsilastir).map((a, i) => [a.kimlik, i] as const));
  // saklama yanıtının dayandığı kurallar aynı öncelikle: `saklamaOzetN` hepsine yetmezse ilkleri özet kalır
  const saklamaSirasi = new Map([...yukSirasi.keys()].filter((kimlik) => saklamaKurallari.has(kimlik) && !gerekceKimlikleri.has(kimlik)).map((kimlik, i) => [kimlik, i] as const));
  const saklamaOzetiKalir = (kimlik: string, s: Pick<Secim, "saklamaOzetN">): boolean => (saklamaSirasi.get(kimlik) ?? Infinity) < s.saklamaOzetN;

  // işaretçiler (yalnız ilgili kapsam dışı konu varsa ve tabloda kaydı olan konu için ağa gidilir; bütçeden bağımsız, bir kez)
  const isaretci = await isaretciAra(g.ctx, g.kaynak.ipuclari, d.kapsam_disi, { acik: g.isaretci, varsayilan: g.isaretciVarsayilan, profil: g.profil, sorular });
  const kapsanan = kapsananDegerler(g.kaynak.katalog);
  const kapsamsiz = kapsamsizDegerler(kapsanan, g.profil);
  const sektorNotu = sektorKapsamNotu(kapsanan, g.profil);

  const oneri = DARALTMA_ONERISI[g.sema === null ? "uyum_kontrol" : "sema_tara"];
  const taranan = g.sema?.tarama.isaretler ?? [];
  const katkilar = g.sema?.birlesim.katkilar ?? [];

  /**
   * Yanıtta istenebilir TEK kural istenmiş ve o da sığmamışsa öneri (S2-M5): kimlik sayısı azaltılamaz. Alan süzgeci öbür alanların özet ve gruplarını yanıttan çıkarır; bütün kurallar zaten o alandaysa süzgeç
   * hiçbir şey değiştirmez, kuralın dayanak adresleri verilir.
   */
  const tekKuralOnerisi = (kimlik: string): string => {
    const kural = [...yukumlulukler, ...kosullu, ...gerekceDisi].find((e) => e.kimlik === kimlik)!;
    return [...yukumlulukler, ...kosullu].some((e) => e.alan !== kural.alan)
      ? `Aynı kimlikle ve alanlar: ["${kural.alan}"] ile yeniden çağırın.`
      : `Yanıttaki bütün kurallar zaten bu alanda; kuralın kaynağını mevzuat_getir(tr_uri) ile okuyun: ${adListesi(kural.ozet.dayanak_tr_uri)}.`;
  };

  // --- yanıtı verilen seçimle kurar ---------------------------------------------------------------------------------------------------------------------------------
  const kur = (secim: Secim): Zarf => {
    const uyarilar = [...uyarilarTaban];
    const notlar = [...notlarTaban];
    const secili = (e: { kimlik: string }): boolean => secim.tam.has(e.kimlik);
    /** Gruba inmeyen kural: veri yeri hükmünün gerekçesi ya da saklama yanıtının dayanağı. */
    const ozetKalir = (e: Oge): boolean => e.gerekce || saklamaOzetiKalir(e.kimlik, secim);
    const adlarTam = secim.kimlikN === Infinity;
    // Tam yazılan bir kuraldan önce gelen ama tam metni sığmayan kurallar. Adları grup listesi kısalsa da yazılır.
    const sonTamSira = istenenKimlikler === null ? Math.max(-1, ...[...secim.tam].map((kimlik) => yukSirasi.get(kimlik)!)) : -1;
    const atlandiMi = (kimlik: string): boolean => !secim.tam.has(kimlik) && yukSirasi.get(kimlik)! < sonTamSira;
    const atlanan = adaylar.filter((a) => atlandiMi(a.kimlik)).length;
    // Yükümlülük: tam ▸ özet (kaynak adresleriyle) ▸ öncelik sırasının sonundakiler alan grubu (`yukOzetN`; veri yeri gerekçesi olanlar hiçbir zaman gruplanmaz). Koşullu: tam ▸ alan grubu (gerekçe olanlar kural başına özet).
    // Saklama yanıtının dayandığı kural da, yer kaldıkça, gruplanmaz (`saklamaOzetN`).
    const yukKalan = yukumlulukler.filter((e) => !secili(e));
    const yukOzetKalan = new Set(
      yukKalan
        .filter((e) => !ozetKalir(e))
        .sort((a, b) => yukSirasi.get(a.kimlik)! - yukSirasi.get(b.kimlik)!)
        .slice(0, secim.yukOzetN),
    );
    const yukGrubuOgeleri = yukKalan.filter((e) => !ozetKalir(e) && !yukOzetKalan.has(e));
    const yukumlulukTam = yukumlulukler.filter(secili).map((e) => e.tam);
    const yukumlulukOzeti = yukKalan.filter((e) => !yukGrubuOgeleri.includes(e)).map((e) => e.ozet);
    const yukumlulukGruplari = gruplaOgeleri(yukGrubuOgeleri, secim.kimlikN, atlandiMi);
    const kosKalan = kosullu.filter((e) => !secili(e));
    const kosGrubuOgeleri = kosKalan.filter((e) => !ozetKalir(e));
    const kosulluTam = kosullu.filter(secili).map((e) => e.tam);
    const kosulluOzetKalan = kosKalan.filter(ozetKalir);
    const kosulluOzeti = kosulluOzetKalan.map((e) => e.ozet);
    const kosulluGruplari = gruplaOgeleri(kosGrubuOgeleri, secim.kimlikN, atlandiMi);
    const gerekceTam = gerekceDisi.filter(secili).map((e) => e.tam);
    const gerekceOzeti = gerekceDisi.filter((e) => !secili(e)).map((e) => e.ozet);

    // çelişki taraması KISMİ kurallar: sayı + kimlikler; gruba inenler için ek cümle (gruplar kural başına celiski_taramasi taşımaz)
    if (kismiKurallar.length > 0) {
      const grupluKimlik = new Set([...yukGrubuOgeleri, ...kosGrubuOgeleri].map((e) => e.kimlik));
      const gruptaKismi = kismiKurallar.filter((kimlik) => grupluKimlik.has(kimlik)).length;
      notlar.push(
        `celiski_taramasi_kismi: ${kismiKurallar.length} kuralın çelişki taraması KISMİ (yalnız ikincil kaynaklardan; canlı Kurul kararı ve içtihat taraması yapılmadı): ${kismiAdlari}. ` +
          "Bu kurallar için aleyhte ya da çelişen bir Kurul kararı/içtihat bulunmadığı söylenemez." +
          (gruptaKismi > 0 && !kismiHepsi
            ? ` Bunlardan ${gruptaKismi}'i alan gruplarında (yukumlulukler_gruplari / kosullu_gruplari): gruplar kural başına celiski_taramasi taşımaz; bu notta adı geçmeyen gruplu bir kuralın çelişki taramasının tam olduğu söylenemez (yanit_kirpildi notundaki yollarla ayrıntıya inilir).`
            : ""),
      );
    }

    // kural kayıtları: tam, özet ya da grup; hiçbiri düşmez (sayılar notta)
    if (yukumlulukOzeti.length + yukGrubuOgeleri.length + kosulluOzeti.length + kosGrubuOgeleri.length + gerekceOzeti.length > 0) {
      uyarilar.push("yanit_kirpildi");
      // `kimlikler` verildiyse yer istenen metinlerindir: yanıtta özet yoksa özeti anlatan iki söz yazılmaz
      const ozetAnlatilir = istenenKimlikler === null || yukumlulukOzeti.length + kosulluOzeti.length + gerekceOzeti.length > 0;
      const parcalar: string[] = [];
      const grupCumlesi = (adet: number, gruplar: readonly UyumKuralGrubu[], alanAdi: string): string =>
        `${adet}'i alan gruplarında (${alanAdi}: ${gruplar.length} grup; ${adlarTam ? "kimliklerin hepsi listelenir" : `grup başına en çok ${Math.max(secim.kimlikN, ...gruplar.map((x) => x.kimlikler.length))} kimlik listelenir, kalanı sayi içindedir`})`;
      if (yukumlulukOzeti.length + yukGrubuOgeleri.length > 0) {
        const alt = [`${yukumlulukTam.length}'i tam`];
        if (yukumlulukOzeti.length > 0) alt.push(`${yukumlulukOzeti.length}'i özet (yukumlulukler_ozeti)`);
        if (yukGrubuOgeleri.length > 0) alt.push(grupCumlesi(yukGrubuOgeleri.length, yukumlulukGruplari, "yukumlulukler_gruplari"));
        parcalar.push(`yukumlulukler: ${yukumlulukler.length} yükümlülükten ${alt.join(", ")}`);
      }
      if (kosulluOzeti.length + kosGrubuOgeleri.length > 0) {
        const alt = [`${kosulluTam.length}'i tam`];
        if (kosGrubuOgeleri.length > 0) alt.push(grupCumlesi(kosGrubuOgeleri.length, kosulluGruplari, "kosullu_gruplari"));
        if (kosulluOzeti.length > 0) {
          const neden = [kosulluOzetKalan.some((e) => e.gerekce) ? "veri yeri hükmünün gerekçeleri" : "", kosulluOzetKalan.some((e) => !e.gerekce) ? "saklama yanıtının dayandığı kurallar" : ""].filter((x) => x !== "");
          alt.push(`${kosulluOzeti.length}'i özet (kosullu_ozeti; ${neden.join(" ve ")})`);
        }
        parcalar.push(`kosullu: ${kosullu.length} koşullu kuraldan ${alt.join(", ")}`);
      }
      if (gerekceOzeti.length > 0) parcalar.push(`veri_yeri.gerekce_kurallari: ${gerekceDisi.length} süzgeç dışı gerekçe kuralından ${gerekceTam.length}'i tam, ${gerekceOzeti.length}'i özet (veri_yeri.gerekce_ozeti)`);
      notlar.push(
        `yanit_kirpildi: yanıt boyut hedefi (${hedef / 1024} KiB) nedeniyle ${parcalar.join("; ")}. ` +
          (istenenKimlikler === null
            ? secim.tam.size === 0
              ? ""
              : "Tam kayıtlar çelişki notu/istisnası olan ve profile özgü kurallara öncelik verilerek seçildi. "
            : `Tam kayıtlar kimlikler ile istenen kurallarla sınırlandı (en çok ${KIMLIK_AZAMI}; sığdığı kadar). `) +
          (atlanan > 0 ? `Önce gelen ${atlanan} kuralın tam metni sığmadığı için atlandı: adı özet ya da grup listesindedir, metnini kimliğiyle isteyin. ` : "") +
          (ozetAnlatilir
            ? "Özette yükümlülük metni ve alıntı yoktur: bir"
            : "Bir") +
          ` kuralın tam kaydı için ${oneri.tamKayit}, kaynak metin için mevzuat_getir(tr_uri) kullanın. Alan gruplarında tr_uri yoktur; netlestiren_alanlar çok kuralı çözenden başlar. ` +
          `Ayrıntıya inme yolları: netlestiren_alanlar doldurulup yeniden sorulursa koşullu liste daralır; ${oneri.alanSuzgeci} YALNIZ kurallar birden çok alana dağılmışsa daraltır` +
          `${saklamaBolumu === null ? ' (tek alan baskınsa, örn. alanlar: ["kvkk"], aynı sonucu verir)' : ""}${adlarTam ? "" : `; kimliği yazılmayan kurallar için ${oneri.kimligiOlmayan} gerekir`}` +
          // saklama yanıtında yer dardır: kaynak metnin yolu yukarıda yazılıdır, yinelenmez
          (saklamaBolumu === null
            ? ". "
            : "; saklama yanıtı da yer kapladı: yükümlülüklerin ayrıntısı için `sorular` vermeden yeniden çağırın; gruptaki kesin yükümlülüğün metni için `kimlikler` ekleyin. ") +
          "Hiçbir kural düşmedi: tam + özet + grup sayıları tüm kuralları kapsar.",
      );
    }

    if (istenenKimlikler !== null) {
      const bulunan = [...istenenKimlikler].filter((kimlik) => adayKimlikleri.has(kimlik));
      const sigmayan = bulunan.filter((kimlik) => !secim.tam.has(kimlik));
      if (sigmayan.length > 0) {
        if (!uyarilar.includes("yanit_kirpildi")) uyarilar.push("yanit_kirpildi");
        notlar.push(
          `yanit_kirpildi: kimlikler: ${istenenKimlikler.size} istenen kuraldan ${sigmayan.length}'inin tam kaydı yanıt boyut bütçesine (${hedef / 1024} KiB) sığmadı, özet/grup olarak yanıtta: ${adListesi(sigmayan)}. ` +
            (bulunan.length > 1 ? "Daha az kimlikle (ya da alanlar/profil daraltılarak) yeniden çağırın." : tekKuralOnerisi(sigmayan[0]!)),
        );
      }
    }

    if (d.veri_yeri !== null) {
      notlar.push(`veri_yeri: ${veriYeriAciklamasi(d.veri_yeri.deger, d.veri_yeri.dogrulanmamis_kisit === true)}`);
      if (d.veri_yeri.deger === "belirlenemedi") uyarilar.push("veri_yeri_cozulmedi");
    }
    for (const f of filtreDisi) {
      uyarilar.push(`veri_yeri_filtre_disi:${f.kimlik}`);
    }
    if (filtreDisi.length > 0) {
      notlar.push(
        `veri_yeri_filtre_disi: alanlar süzgecinin dışındaki ${benzersiz(filtreDisi.map((f) => f.kimlik)).join(", ")} kuralı veri_yeri'ni etkiliyor ama bekliyor (tetik bilinmiyor) ya da bayat; ` +
          "netlestiren_alanlar bilinirse sonuç değişebilir.",
      );
    }
    // veri yeri hükmünün gerekçe kuralları: tam kaydı yukumlulukler/kosullu içinde olmayanların kaynağı (hüküm kaynaksız kalmaz)
    const tamKimlikler = new Set([...yukumlulukTam, ...kosulluTam].map((r) => r.kimlik));
    const gerekceDisinda = [...gerekceKimlikleri].filter((kimlik) => !tamKimlikler.has(kimlik));
    if (d.veri_yeri !== null && gerekceDisinda.length > 0) {
      notlar.push(
        `veri_yeri.gerekce: ${gerekceDisinda.join(", ")} kuralının tam kaydı yukumlulukler/kosullu içinde yok; kaynakları veri_yeri.gerekce_kurallari (tam kayıt; yalnız alanlar süzgecinin dışındakiler) ya da ` +
          "özet olarak yukumlulukler_ozeti/kosullu_ozeti/veri_yeri.gerekce_ozeti içinde (dayanak_tr_uri).",
      );
    }
    if (d.kosullu.length > 0) notlar.push(`${d.kosullu.length} kural koşullu: netlestiren_alanlar bilinmeden geçerli olup olmadığı söylenemez (sessizce atlanmadı).`);
    const celiskiler = d.uyarilar.filter((u) => u.startsWith(PROFIL_CELISKISI_ONEKI));
    if (celiskiler.length > 0) {
      notlar.push(
        `${celiskiler.join(", ")}: profilde açıkça bildirilen bu değer çiftleri birbiriyle bağdaşmıyor; profil OLDUĞU GİBİ değerlendirildi (sonuç değişmedi) ama bu çelişki kuralların beklenenden azını ya da çoğunu getirmiş olabilir. ` +
          "Hangisinin doğru olduğunu belirleyip profili düzelterek yeniden sorun." +
          // satış alanını `false` yapmak uyarıyı susturur ama 6563 ve 6502 kurallarını düşürür
          (celiskiler.some((u) => u.startsWith(`${PROFIL_CELISKISI_ONEKI}isletme_turu+`))
            ? " isletme_turu çiftinde emin değilseniz isletme_turu'nu \"bilinmiyor\" yazın; satış alanını uyarı kalksın diye false yapmayın."
            : ""),
      );
    }
    if (d.kapsam_disi.length > 0) notlar.push(KAPSAM_DISI_NOTU);
    if (sektorNotu !== null) notlar.push(sektorNotu);
    if (kapsamsiz.length > 0) {
      notlar.push(
        `kapsamda_kural_yok: ${kapsamsiz.join(", ")}: profilde bildirilen bu değerler katalogda doğrulanmış (taslak olmayan) hiçbir kuralın tetiğinde geçmiyor; yukarıdaki yükümlülükler bu değerleri kapsamaz. ` +
          "Konuyla ilgili bir kural katalogda olsa bile tetiği bu değere bağlı değilse bu profilde seçilmemiştir. " +
          "Bu, ilgili yükümlülük bulunmadığı anlamına gelmez (kapsamda eksiktir): hükmü mevzuat_getir / mevzuat_ara ile kaynağından okuyun.",
      );
    }

    // sema_tara
    let semaIsaretleri: SemaIsareti[] | null = null;
    let profilKatkisi: UyumProfilKatkisi[] | null = null;
    if (g.sema !== null) {
      const t = g.sema.tarama;
      uyarilar.push(...t.uyarilar);
      for (const alan of g.sema.birlesim.celiskiler) uyarilar.push(`profil_sema_celisiyor:${alan}`);
      notlar.push(SESSIZLIK_NOTU);
      notlar.push(`taranan: ${t.taranan.tablo} tablo, ${t.taranan.sutun} sütun, ${t.taranan.paket} paket; ${t.isaretler.length} işaret.`);
      if (t.uyarilar.includes("girdi_kirpildi")) notlar.push(GIRDI_KIRPILDI_NOTU(t.taranan));
      if (t.uyarilar.includes("ayristirma_kismi")) notlar.push(AYRISTIRMA_NOTU);
      const dogrulanmayan = benzersiz(t.isaretler.filter((i) => i.dogrulanmadi === true).map((i) => i.yer.replace(/^paket:/, "")));
      if (dogrulanmayan.length > 0) {
        notlar.push(`yurt_disi: false değeri doğrulanmamış paketler (${adListesi(dogrulanmayan)}): false 'yurt dışına aktarım yok' anlamına GELMEZ.`);
      }
      for (const alan of g.sema.birlesim.celiskiler) {
        notlar.push(`profil_sema_celisiyor:${alan}: verilen profil değeri taramanın bulgusuyla çelişiyor; verilen değer kullanıldı (tarama sözlük tabanlıdır, çelişki bir yanlış pozitif de olabilir).`);
      }
      semaIsaretleri = isaretSec(t.isaretler, secim.isaretN);
      if (t.isaretler.length > secim.isaretN) {
        if (!uyarilar.includes("yanit_kirpildi")) uyarilar.push("yanit_kirpildi");
        const ozel = t.isaretler.filter((i) => i.ozel_nitelikli).length;
        const yurtDisi = t.isaretler.filter((i) => i.yurt_disi === true).length;
        notlar.push(
          `yanit_kirpildi: sema_isaretleri: ${t.isaretler.length} işaretten ${secim.isaretN}'i listelendi (özel nitelikli, yurt dışı paket ve yüksek güvenli işaretler önce; en çok ${SEMA_ISARETI_CIKTI_AZAMI} işaret ve ` +
            `${SEMA_ISARETI_BAYT_AZAMI / 1024} KiB, kalan yanıt bütçesine göre); ${t.isaretler.length - secim.isaretN}'i listelenmedi. Tümü: ${t.isaretler.length} işaret (${ozel} özel nitelikli, ${yurtDisi} yurt dışı paket); ` +
            `sınıf dağılımı: ${sinifDokumu(t.isaretler)}. profil_katkisi ve sema_taranan tümünü kapsar.`,
        );
      }
      profilKatkisi = katkilar.map((kt) => ({ ...kt, kaynaklar: kt.kaynaklar.slice(0, secim.katkiN) }));
      const kisaltilan = katkilar.filter((kt) => kt.kaynaklar.length > secim.katkiN);
      if (kisaltilan.length > 0) {
        if (!uyarilar.includes("yanit_kirpildi")) uyarilar.push("yanit_kirpildi");
        notlar.push(
          `yanit_kirpildi: profil_katkisi: ${kisaltilan.map((kt) => kt.alan).join(", ")} katkısının kaynak listesi ilk ${secim.katkiN} ile sınırlandı (kalan yanıt bütçesine göre, en çok ${KATKI_BAYT_AZAMI / 1024} KiB); ` +
            "kaynak_sayisi tümünü sayar.",
        );
      }
    }

    // dayanak bağlantıları (tam kayıtlı yükümlülük/koşullu/gerekçe kurallarında; özetlerde bağlantı yoktur)
    const baglantisiz = [...yukumlulukTam, ...kosulluTam].flatMap((r) => [...r.dayanaklar, ...r.istisnalar.map((i) => i.dayanak)]).filter((dy) => dy.resmi_link === null).length;
    if (baglantisiz > 0) {
      notlar.push(`resmi_link: ${baglantisiz} dayanak için kaynak sitesi bağlantısı kurulamadı (null; katalogda dayanak tertip ya da resmi_link taşımıyor, numaradan tahmin edilmez); metin için mevzuat_getir(tr_uri) kullanın.`);
    }

    uyarilar.push(...isaretci.uyarilar);
    notlar.push(...isaretci.notlar);
    const isaretciler = kunyeSinirla(isaretci.isaretciler, secim.kunyeN);
    if (isaretciler.length < isaretci.isaretciler.length) {
      if (!uyarilar.includes("yanit_kirpildi")) uyarilar.push("yanit_kirpildi");
      notlar.push(
        `yanit_kirpildi: isaretciler: ${isaretci.isaretciler.length} künyeden ${isaretciler.length}'i listelendi (konu başına en çok ${secim.kunyeN}; yanıt boyut bütçesi); ` +
          "kalanlara ilgili konunun aramasını mevzuat_ara ile yineleyerek ulaşılır. İşaretçi künyeleri yükümlülük değildir.",
      );
    }
    if (secim.asildi !== null) {
      uyarilar.push("yanit_hedefi_asildi");
      notlar.push(
        `yanit_hedefi_asildi: yanıt boyut hedefi (${hedef / 1024} KiB) TUTTURULAMADI (≈ ${(secim.asildi / 1024).toFixed(1)} KiB): en sıkı biçimde (kural kayıtları alan grubu/özet, şema işaretleri ve künyeler en aza) bile sabit parçalar ` +
          `(profil yankısı, notlar, veri yeri gerekçe listesi, veri yeri gerekçe özetleri, saklama) bütçeyi aşıyor. Hiçbir kural düşmedi; istemcinin çıktı tavanı aşılabilir. ${oneri.hedefAsildi}`,
      );
    }

    const sonuc = UyumSonucu.parse({
      tip: "uyum",
      katalog_surumu: d.katalog_surumu,
      katalog_kapsami: { ...kapsam, veri_yeri_degerlendirilen_kural: veriYeriKuralSayisi },
      profil: g.profil,
      yukumlulukler: yukumlulukTam,
      kosullu: kosulluTam,
      yukumlulukler_ozeti: yukumlulukOzeti,
      kosullu_ozeti: kosulluOzeti,
      kosullu_gruplari: kosulluGruplari,
      yukumlulukler_gruplari: yukumlulukGruplari,
      veri_yeri: d.veri_yeri === null ? null : { deger: d.veri_yeri.deger, gerekce: d.veri_yeri.gerekce, gerekce_kurallari: gerekceTam, gerekce_ozeti: gerekceOzeti, aciklama: veriYeriAciklamasi(d.veri_yeri.deger, d.veri_yeri.dogrulanmamis_kisit === true) },
      veri_yeri_filtre_disi: filtreDisi,
      kapsam_disi: d.kapsam_disi,
      isaretciler,
      sema_isaretleri: semaIsaretleri === null ? null : semaIsaretleri.map((i) => UyumSemaIsareti.parse(i)),
      sema_taranan: g.sema === null ? null : g.sema.tarama.taranan,
      profil_katkisi: profilKatkisi,
      ...(saklama === null ? {} : { saklama: saklamaBolumu }),
      kaynak_nobeti: nobet.kaynak_nobeti,
    });

    const zarf = zarfKur({
      durum: "sonuc_var",
      uyari: uyarilar,
      kaynaklarDurumu: [{ kaynak: "uyum", durum: "tamam", toplam: 1 }],
      sorgu: g.sorgu,
      notlar,
      toplam: 1,
      sonuclar: [sonuc],
      simdi: simdiMs,
    });
    // `agent_action_hint` motorun ipucudur (`zarfKur`un `ajanIpucu`su yalnız caveat üretir; require_human_review motordan ya da saklama yanıtından gelir).
    return Zarf.parse({ ...zarf, agent_action_hint: saklama?.insanIncelemesi === true ? "require_human_review" : d.ipucu });
  };

  // --- bayt bütçesi (elastik) -------------------------------------------------------------------------------------------------------------------------------------
  // 1) hepsi tam sığıyorsa hepsi tam. 2) TABAN: her şey en küçük hâlde; sığmazsa yükümlülükler de alan grubu, sonra işaret/katkı/künye sıfır. 3) Taban sığmıyorsa `yanit_hedefi_asildi` açıkça söylenir.
  // 4) Kalan bütçe öncelik sırasıyla dağıtılır (işaret → katkı → künye → grup kimlik listeleri → tam kayıtlar); her adım gerçek yanıtla ölçülür. Ölçüm tahmin değil, kurulan yanıtın kendisidir.
  const olc = (z: Zarf): number => jsonBayt(z);
  const sema = g.sema !== null;
  // `kimlikler` verildiyse "tam" YALNIZ istenenlerdir (R2 I-1); verilmediyse her şey tam sığıyorsa hepsi tam
  // Saklama yanıtı varken kimlik listeleri kısalmaz (I3): adı yazılmayan kural `kimlikler` ile de istenemez, saklama yanıtı da öbür kuralların adını yanıttan düşürmez.
  const tumuTam = (): Secim => ({
    tam: new Set(adaylar.filter((a) => istenenKimlikler === null || a.istenen).map((a) => a.kimlik)),
    kimlikN: saklamaBolumu === null ? GRUP_KIMLIK_AZAMI : Infinity,
    yukOzetN: Infinity,
    saklamaOzetN: Infinity,
    isaretN: Math.min(taranan.length, SEMA_ISARETI_CIKTI_AZAMI),
    katkiN: KATKI_KAYNAGI_AZAMI,
    kunyeN: ISARETCI_KUNYE_AZAMI,
    asildi: null,
  });
  let secim = tumuTam();
  let zarf = kur(secim);
  if (olc(zarf) <= hedef) return zarf;

  const adsizTabanlar: Secim[] = [
    { tam: new Set(), kimlikN: 0, yukOzetN: Infinity, saklamaOzetN: Infinity, isaretN: Math.min(taranan.length, TABAN_ISARET), katkiN: 1, kunyeN: 1, asildi: null },
    { tam: new Set(), kimlikN: 0, yukOzetN: 0, saklamaOzetN: Infinity, isaretN: Math.min(taranan.length, TABAN_ISARET), katkiN: 1, kunyeN: 1, asildi: null },
    { tam: new Set(), kimlikN: 0, yukOzetN: 0, saklamaOzetN: Infinity, isaretN: 0, katkiN: 0, kunyeN: 0, asildi: null },
  ];
  // Saklama yanıtı varken aynı tabanlar bütün adlarla denenir; sığmazsa önce dayanılan kuralın özeti, ancak o da yetmezse adlar bırakılır (bayt hedefi aşılmaz, not söyler).
  const enSiki: Secim = { ...adsizTabanlar.at(-1)!, saklamaOzetN: 0 };
  const tabanlar = saklamaBolumu === null ? adsizTabanlar : [...adsizTabanlar.map((x) => ({ ...x, kimlikN: Infinity })), { ...enSiki, kimlikN: Infinity }, enSiki];
  const tabanSonucu = tabanSec(tabanlar, kur, olc, hedef);
  secim = tabanSonucu.secim;
  zarf = tabanSonucu.cikti;
  let kullanilan = tabanSonucu.boyut;
  if (!tabanSonucu.sigdi) return kur({ ...secim, asildi: kullanilan }); // en sıkı hâl de sığmıyor: açıkça söylenir (hiçbir kural düşmeden)

  /** Adayı gerçek yanıtla ölçer; sığıyorsa kabul eder (`secim`, `kullanilan` güncellenir). */
  const kabulEt = (aday: Secim): boolean => {
    const z = kur(aday);
    const boyut = olc(z);
    if (boyut > hedef) return false;
    secim = aday;
    zarf = z;
    kullanilan = boyut;
    return true;
  };
  const kalan = (): number => hedef - kullanilan - ADIM_MARJI;
  /** Adayları geçerli seçimin üstüne terfi ettirir (`terfiEt`); `yanit`, dönen kümenin ölçülmüş yanıtıdır (hedefi aşmayan son ölçüm). */
  const terfiEttir = (sirali: readonly Aday[], atla = false): ReturnType<typeof terfiEt> & { yanit: Zarf } => {
    let yanit = zarf;
    const terfi = terfiEt(
      sirali,
      kullanilan,
      hedef,
      BUTCE_MARJI,
      (tam) => {
        const z = kur({ ...secim, tam: new Set(tam) });
        const boyut = olc(z);
        if (boyut <= hedef) yanit = z;
        return boyut;
      },
      atla,
    );
    return { ...terfi, yanit };
  };

  // `kimlikler` (R2 I-1): istenen kuralların tam kayıtları TABANDAN HEMEN SONRA, işaret/katkı/künye dağıtımından önce terfi eder (kullanıcının açıkça istediği ayrıntı; sığdığı kadar, kalanı notta).
  // Terfi sırası `adayKarsilastir` (çelişki notu, sonra istisnası olanlar önce); sığmayan istenen kural ATLANIR, sonraki küçük istenen alınır (N-M1); her adım gerçek yanıtla ölçülür, hedef aşılırsa son terfi geri alınır.
  // İstenenlerden biri bile sığmadıysa sıradaki daha sıkı taban (yükümlülükler özet yerine alan grubu) denenir (S2-M5). İlk tabanda TAHMİNLE alınanlar (`tahminle`) orada yerini korur, kalanlar aynı öncelik
  // sırasıyla ve ölçülerek eklenir (tahmin kullanılmaz: `fark` özetin yerini aldığını varsayar, gruplu tabanda özet yoktur). İlk seçimde olmayan bir istenen kural orada tam geliyorsa o taban kullanılır, SAYI
  // ARTMASA DA (B9): özetli tabanın son boşluğuna ölçülerek giren küçük bir kural, gruplu tabanda gelecek öncelikli kuralın yerini almasın. Öyle bir kural yoksa ilk seçim aynen kalır; istenenlerin hepsi ilk
  // tabanda sığdıysa bu adım hiç çalışmaz.
  if (istenenKimlikler !== null) {
    const istenenler = adaylar.filter((a) => a.istenen).sort(adayKarsilastir);
    const terfi = terfiEttir(istenenler, true);
    secim = { ...secim, tam: terfi.tam };
    zarf = terfi.yanit;
    kullanilan = terfi.boyut;

    const sikiTaban = tabanlar[tabanlar.indexOf(tabanSonucu.secim) + 1];
    // adları ya da saklama kuralının özetini bırakan tabana istenen kural için inilmez
    if (terfi.tam.size < istenenler.length && sikiTaban !== undefined && sikiTaban.kimlikN === secim.kimlikN && sikiTaban.saklamaOzetN === secim.saklamaOzetN) {
      const ilk = { secim, zarf, kullanilan };
      if (kabulEt({ ...sikiTaban, tam: terfi.tahminle })) {
        for (const a of istenenler) if (!terfi.tahminle.has(a.kimlik)) kabulEt({ ...secim, tam: new Set([...secim.tam, a.kimlik]) });
      }
      if ([...secim.tam].every((kimlik) => terfi.tam.has(kimlik))) ({ secim, zarf, kullanilan } = ilk);
    }
  }

  // şema işaretleri (önem sırasıyla; en çok SEMA_ISARETI_BAYT_AZAMI ve SEMA_ISARETI_CIKTI_AZAMI)
  if (sema && taranan.length > secim.isaretN) {
    const maliyet = isaretMaliyetleri(taranan);
    const azami = Math.min(taranan.length, SEMA_ISARETI_CIKTI_AZAMI);
    const bas = secim.isaretN;
    let harcanan = maliyet.slice(0, bas).reduce((t, m) => t + m, 0);
    const izin = Math.min(SEMA_ISARETI_BAYT_AZAMI, harcanan + Math.max(0, kalan()));
    let n = bas;
    while (n < azami && harcanan + maliyet[n]! <= izin) harcanan += maliyet[n++]!;
    while (n > bas && !kabulEt({ ...secim, isaretN: n })) n--;
  }
  // profil katkısı kaynakları
  if (sema && katkilar.length > 0 && secim.katkiN < KATKI_KAYNAGI_AZAMI) {
    const mevcut = katkiBayti(katkilar, secim.katkiN);
    const izin = Math.min(KATKI_BAYT_AZAMI, mevcut + Math.max(0, kalan()));
    let n = secim.katkiN;
    while (n < KATKI_KAYNAGI_AZAMI && katkiBayti(katkilar, n + 1) <= izin) n++;
    const bas = secim.katkiN;
    while (n > bas && !kabulEt({ ...secim, katkiN: n })) n--;
  }
  // işaretçi künyeleri
  if (isaretci.isaretciler.length > 0 && secim.kunyeN < ISARETCI_KUNYE_AZAMI) {
    const mevcut = jsonBayt(kunyeSinirla(isaretci.isaretciler, secim.kunyeN));
    const izin = Math.min(KUNYE_BAYT_AZAMI, mevcut + Math.max(0, kalan()));
    let n = secim.kunyeN;
    while (n < ISARETCI_KUNYE_AZAMI && jsonBayt(kunyeSinirla(isaretci.isaretciler, n + 1)) <= izin) n++;
    const bas = secim.kunyeN;
    while (n > bas && !kabulEt({ ...secim, kunyeN: n })) n--;
  }
  // grup kimlik listeleri (grup yoksa anlamsız; yükümlülükler gruplanmışsa onlar da dahil)
  if (secim.kimlikN === 0) for (const n of GRUP_KIMLIK_ADIMLARI) if (kabulEt({ ...secim, kimlikN: n })) break;
  // saklama yanıtının dayandığı kurallar: hepsi özet sığmadıysa sığdığı kadarı
  if (secim.saklamaOzetN === 0) for (let n = saklamaSirasi.size - 1; n > 0; n--) if (kabulEt({ ...secim, saklamaOzetN: n })) break;

  // kademeli gruplama (R3-M1): gruplu tabandan başlandıysa kalan bütçeyle en çok kaç yükümlülük ÖZET olarak geri kazanılır (gerçek yanıtla ölçülen ikili arama; `hepsi özet` taban 2'de sığmadı)
  if (secim.yukOzetN === 0) {
    const gruplanabilir = yukumlulukler.filter((e) => !e.gerekce && !saklamaOzetiKalir(e.kimlik, secim)).length;
    let alt = 0; // sığıyor (mevcut seçim)
    let ust = gruplanabilir; // hepsi özet: sığmıyor
    while (ust - alt > 1) {
      const orta = Math.floor((alt + ust) / 2);
      if (kabulEt({ ...secim, yukOzetN: orta })) alt = orta;
      else ust = orta;
    }
  }

  // tam kayıtlar: sığdığı kadar, profile özgüllük sırasıyla. Kademeli gruplamadan sonra kalan bütçe bir özetten azdır (ikili aramanın kuralı), bir tam kaydın ek baytından da azdır: pratikte terfi
  // olmaz; olursa gerçek ölçüm (terfiEt'in ikinci aşaması) hedefi yine korur.
  if (istenenKimlikler !== null) return zarf; // `kimlikler` verildiyse tam kayıt YALNIZ istenenlerdir (yukarıda terfi etti)
  // Önce sığan en uzun ön ek, sonra kalanlar AYNI sırayla: sığmayan atlanır, sonraki denenir. `terfiEt`in atlamalı kipi burada kullanılmaz: tahmin payına takılan ama gerçekte sığan kuralın yerini
  // sonraki küçük kural alırdı. Burada her kural, kendisinden önce gelenler yerleştikten sonra gerçek yanıtla denenir.
  const sirali = [...adaylar].sort(adayKarsilastir);
  const onEk = terfiEttir(sirali);
  secim = { ...secim, tam: onEk.tam };
  zarf = onEk.yanit;
  kullanilan = onEk.boyut;
  for (const a of sirali) {
    if (secim.tam.has(a.kimlik) || a.fark - NOT_KISALMA_AZAMI > hedef - kullanilan) continue;
    kabulEt({ ...secim, tam: new Set([...secim.tam, a.kimlik]) });
  }
  return zarf;
}

// --- uyum_kontrol -----------------------------------------------------------------------------------------------------------------------

export async function uyumKontrolZarfi(ctx: FederasyonBaglami, girdi: unknown, kaynak: UyumKaynagi = gomuluUyumKaynagi()): Promise<Zarf> {
  const g = girdiDogrula(UyumKontrolGirdisi, girdi);
  return yanitKur({
    ctx,
    kaynak,
    profil: g.profil,
    alanlar: g.alanlar,
    sorular: g.sorular,
    kimlikler: g.kimlikler,
    isaretci: g.isaretci ?? false,
    isaretciVarsayilan: g.isaretci === undefined,
    // profil BURADA yinelenmez (R2 M-10): tek kopya `sonuclar[0].profil`dedir
    sorgu: {
      ...(g.alanlar === undefined ? {} : { alanlar: g.alanlar }),
      ...(g.sorular === undefined ? {} : { sorular: g.sorular }),
      ...(g.kimlikler === undefined ? {} : { kimlikler: g.kimlikler }),
      ...(g.isaretci === undefined ? {} : { isaretci: g.isaretci }),
    },
    sema: null,
    nobet: await nobetOku(arsivAl(ctx), saatAl(ctx).simdi()),
  });
}

// --- sema_tara --------------------------------------------------------------------------------------------------------------------------

export async function semaTaraZarfi(ctx: FederasyonBaglami, girdi: unknown, kaynak: UyumKaynagi = gomuluUyumKaynagi()): Promise<Zarf> {
  const g = girdiDogrula(SemaTaraGirdisi, girdi);
  const tarama = semaTara(
    { ...(g.sema === undefined ? {} : { sema: g.sema as string | SemaTablo[] }), ...(g.paketler === undefined ? {} : { paketler: g.paketler }) },
    kaynak.siniflandirma,
  );
  const birlesim = profilBirlestir(g.profil ?? {}, tarama);
  // Şemanın kendisi yanıta YAZILMAZ (2 MB'a kadar olabilir): `sorgu` yalnız boyutları söyler.
  const sorgu = {
    ...(g.sema === undefined ? {} : { sema: typeof g.sema === "string" ? { bicim: "metin", karakter: g.sema.length } : { bicim: "liste", tablo: g.sema.length } }),
    ...(g.paketler === undefined ? {} : { paketler: { adet: g.paketler.length } }),
    profil_verildi: g.profil !== undefined,
    ...(g.isaretci === undefined ? {} : { isaretci: g.isaretci }),
  };
  const nobet = await nobetOku(arsivAl(ctx), saatAl(ctx).simdi());
  return yanitKur({ ctx, kaynak, profil: birlesim.profil, alanlar: undefined, sorular: undefined, kimlikler: undefined, isaretci: g.isaretci ?? false, isaretciVarsayilan: g.isaretci === undefined, sorgu, sema: { tarama, birlesim }, nobet });
}

// --- araç kaydı ---------------------------------------------------------------------------------------------------------------------------

export const uyumKontrol = guvenli("uyum_kontrol", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await uyumKontrolZarfi(ctx, girdi)));
export const semaTaraAraci = guvenli("sema_tara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => zarfSonucu(await semaTaraZarfi(ctx, girdi)));

/** Açıklama en çok 2.048 karakterdir, kritik bilgi ilk 500'dedir (test/araclar-listesi.test.ts). Yanıt alanlarının ayrıntısı dosya başında, çalışma anında da yanıtın notlarındadır. */
export const UYUM_KONTROL_TANIMI = {
  title: "Uyum kontrolü",
  description:
    "Bir yazılım projesinin profili için KATALOGDAKİ hangi hukuki yükümlülüklerin doğduğunu kaynağıyla döner. Bir özelliği tasarlamadan ya da kodlamadan önce çağırın. " +
    "KARAR VERMEZ, hukuki görüş değildir; 'uygundur' ya da 'yükümlülük yok' demez: katalog sınırlıdır ve BOŞ LİSTE bir bulgu değildir. " +
    "Kurallar ajan incelemelidir, hukukçu onaylı DEĞİLDİR. " +
    'profil: bilmediğiniz alana "bilinmiyor" yazın; dizi alanlarında geçerli TÜM değerleri yazın (yazılmayan değere bağlı kural dönmez; boş dizi = hiçbiri); ' +
    "hiçbir kuralın tetiğinde geçmiyorsa alan kapsam_disi'nda, değer kapsamda_kural_yok (not) ile söylenir. " +
    "kimlikler: tam kaydı istenen kurallar (en çok 12; verilirse öbürleri özet kalır). Yanıt boyut sınırını aşarsa kurallar özet ya da alan grubu olur, hiçbiri düşmez. " +
    "sorular: veri_yeri, saklama; belirlenemedi ÇÖZÜLMEDİ. " +
    "Uyarılar: bağdaşmayan iki değer profil_celiskisi:<a>+<b>; 180 günden eski doğrulama bayat_kural:<kimlik>. Lisans kuralı kesinse ipucu require_human_review. Yurt içinde tutma zorunluluğu da öyle. " +
    "isaretci VARSAYILAN false. " +
    "Katalog yalnız şu kanunlara dayanır: 193 (gelir vergisi), 213 (vergi usul), 5411 (bankacılık), 5549 (MASAK), 5651 (internet), 6102 (ticaret), 6493 (ödeme), 6502 (tüketici), 6563 (e-ticaret), 6698 (KVKK), 7545 (siber güvenlik); başka kanun, kuralın anmadığı yönetmelik ve tebliğ DEĞERLENDİRİLMEZ.",
  sema: UyumKontrolGirdisi,
} as const;

export const SEMA_TARA_TANIMI = {
  title: "Şema ve paket taraması",
  description:
    "Veritabanı şemasındaki (DDL ya da tablo/sütun listesi) kişisel ve özel nitelikli veri sütunlarını ve paket listesindeki yurt dışına veri gönderen hizmetleri işaretler, bulguyu " +
    "(verilen profille birleştirerek) uyum motorundan geçirir ve uyum_kontrol ile aynı biçimde yükümlülükleri döner (boyut sınırları ve isaretci aynıdır). sema ya da " +
    "paketler zorunludur. Tarama SÖZLÜK TABANLIDIR: " +
    "işaret bulunmaması 'kişisel veri yok' ya da 'yurt dışına aktarım yok' demek DEĞİLDİR (sessizlik bulgu değildir); sema_taranan neyin okunduğunu (tablo, sutun, paket), " +
    "sutun_bulunamadi ve paket_bulunamadi uyarıları hiçbir şeyin okunamadığını söyler. Sütunlar yalnız ADLARINA göre sınıflanır (tur okunur ama kullanılmaz); eşleşme bir yükümlülük " +
    "değil bir işarettir (guven: yuksek | orta; orta yanlış pozitif olabilir). Paketlerde yurt_disi=false doğrulanmamışsa dogrulanmadi=true ve yurt_disi_dogrulanmadi:<paket> " +
    "uyarısı vardır: false 'aktarım yok' anlamına gelmez. ayristirma_kismi uyarısı okunamayan her ifadede (SET, INSERT, COMMIT dahil) çıkar: " +
    "ALTER TABLE … ADD COLUMN okunur; RENAME, MODIFY ve öbür değişiklikler TARANMAZ. Boyut tavanını aşan girdi kırpılır (girdi_kirpildi: sonrası TARANMAZ); yanıt boyutu için en çok 100 işaret ve ≈ 8 KiB listelenir, kalan bütçe elverdiğince (özel nitelikli, yurt dışı paket ve " +
    "yüksek güvenli olanlar önce; yanit_kirpildi uyarısı, sınıf dağılımı notta; sema_taranan ve kaynak_sayisi tümünü sayar; hedef tutturulamazsa yanit_hedefi_asildi). profil_katkisi verilen profile yazılır: verilen (bilinmiyor olmayan) alan önceliklidir ve çelişki " +
    "profil_sema_celisiyor:<alan> uyarısıyla bildirilir; her katkı kaynağıyla (sütun/paket ve güven) gelir. Tek satıcının paketleri kesin sayılmaz: katkı \"bilinmiyor\" olur " +
    "(o alana bağlı kurallar koşullu döner); sütun işareti ya da iki ayrı satıcının paketi kesindir. isaretci VARSAYILAN false (mevzuat_ara işaretçi araması kapalı, ağ çağrısı yok); true ilgili kapsam dışı konular için " +
    "arama açar (tahmini 5–15 sn gecikme, canlıda ölçülmedi). Hukuki görüş değildir.",
  sema: SemaTaraGirdisi,
  /** `sema` ya da `paketler` zorunludur (zod `superRefine`); yayımlanan şemada da "en az biri" ifade edilir. `not` biçimi: araç şemasının üst düzeyinde `anyOf` kullanılamaz. */
  jsonSemaEki: { not: { properties: { sema: { not: {} }, paketler: { not: {} } } } },
} as const;

export function uyumAraclariniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "uyum_kontrol", UYUM_KONTROL_TANIMI, (girdi) => uyumKontrol(girdi, ctx));
  aracKaydet(server, "sema_tara", SEMA_TARA_TANIMI, (girdi) => semaTaraAraci(girdi, ctx));
}
