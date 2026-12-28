// Arşiv temeli: ortak tipler ve sabitler (Görev 4). Saf dosya: ağ, depo, saat yok.
//
// Sabitlerin kaynağı Görev 0 ölçüm raporudur: docs/olcum/arsiv-gorev0-2026-12.md (§11 sabitler tablosu, §10 maliyet, §8 D1 yazma ve depolama) ve
// kullanıcı kararı (2026-12-20: Vectorize AÇIK, embeddinggemma 256 boyut; AI Search kullanılmaz). Tavanlar spec §8.1 harcama tavanını uygular:
// dahil kotanın üstünde ayda ≤ 10 $, arşiv kalemleri (Vectorize + D1 + R2) ≤ 5 $. Bir sabiti değiştirmek maliyeti değiştirir: önce kullanıcıya sorulur.

import type { KaynakKolu, Sonuc, Tamlik } from "../tipler";

// --- kelime kolu ---------------------------------------------------------------------------------------

/** Kullanılan kökleyici (`normal.ts` `SECILEN_KOKLEYICI` ile aynı olmalıdır; test/arsiv/tipler.test.ts denetler). Rapor §2: Snowball. */
export const KOKLEYICI = "snowball" as const;

// --- anlam kolu (Vectorize + Workers AI) ---------------------------------------------------------------

/** Gömme modeli. Rapor §3, §11: 256 boyutta 768 ile recall farkı yok, maliyet 3 kat düşük. */
export const EMBED_MODELI = "@cf/google/embeddinggemma-2" as const;
/** Vektör boyutu (Vectorize endeksi `--dimensions=256 --metric=cosine`). Matryoshka: API `dimensions: 256` ile verir. */
export const VEKTOR_BOYUTU = 256;
/** Yeniden sıralayıcı KAPALI: recall@10 10 yapılandırmanın 9'unda düştü (rapor §3). */
export const RERANKER_ACIK: boolean = false;

// --- harcama tavanları (kota.ts) -----------------------------------------------------------------------

/**
 * Saklanan vektör sayısı tavanı (256 boyut). Bağlayıcı sınır Vectorize değil, D1 tavanıdır (7,5 GiB): kanaryada ölçülen 11,97 KB/parça ile soğuk künyeden (≤ 4,2 GB) sonra
 * ≈ 320 bin parçaya yer kalır (planlanan 215 bin).
 */
export const VEKTOR_TAVANI = 290_000;
/**
 * Ayda yazılabilecek D1 satırı (dahil kota 50M; spec §8.1): bütün yazarların ORTAK sayacının üst tavanı. Raporda 45M'di (§11), 2026-12-22'de 47M oldu: yine dahil kotanın içinde. 47M ÜST SINIRDIR,
 * daha yukarı çıkarılmaz: kalan 3M sayılmayan yazımlara (kota sayaçlarının kendisi, durum satırları; en kötü ay ≈ 2,98M, docs/kurulum.md §D.1 «Tavan dışı kalemler») ve ileride hesaba eklenecek
 * projelere kalır. İlk yükleme 56,0M satır olduğundan iki aya bölünür (rapor §8).
 */
export const D1_YAZMA_TAVANI_AYLIK = 47_000_000;
/**
 * Toplu içe aktarmanın (`korpus-aktar`) aynı sayaçtaki ALT tavanı (45M): yükleme burada uykuya geçer. Kalan 2M kapının (okunan karar ve kanunun arşive yazılması) ve `mevzuat-tohum`un payıdır;
 * pay ayrılmazsa yükleme sayacı doldurur ve dönem sonuna dek arşive hiçbir şey yazılamaz.
 */
export const KORPUS_YAZMA_TAVANI = D1_YAZMA_TAVANI_AYLIK - 2_000_000;
/**
 * Ayda OKUNABİLECEK D1 satırı (son inceleme R1 I-1; `d1_okunan_satir`). D1'de dahil okuma kotası 25 milyar satır/ay, aşımı milyon satır başına 0,001 $'dır; FTS5 sorgusu eşleşen parçanın ≈ 2 katı
 * satır okur (ölçüm: tek yaygın-terimli OR sorgusu hedef boyutta ≈ 430–580 bin satır) ve sorgu başına sayaç olmadan ücret tavanı yoktu. 20 milyar, dahil kotanın 5 milyar altındadır: arşivin sayılmayan
 * küçük okumalarına (anahtar aramaları, kuyruk, kota sayaçlarının kendisi) pay bırakır; tavanda arşiv kolunun FTS/soğuk künye/sayım okumaları atlanır, canlı kaynak etkilenmez.
 * Dönem `d1_yazilan_satir` ile aynıdır (fatura günü, `KOTA_DONEM_GUNU`).
 */
export const D1_OKUMA_TAVANI_AYLIK = 20_000_000_000;
/**
 * Ayda GÖMÜLEBİLECEK parça sayısı (son inceleme R1 M-1; `gomme_parca_aylik`): Workers AI gömme çağrılarının (`vektorle`, ilk gömme VE yeniden gömme) parça sayacı. `vektor_saklanan` yalnız SAKLANAN vektörü
 * sınırlar; içeriği değişen belgenin yeniden gömülmesi (parça sayısı aynı/azaldı ⇒ net artış 0) stok ayırmadığından gömme maliyeti sayaçsız kalıyordu. Doğrudan harcama sınırı yalnız AI Gateway aylık 1 $ ayarıdır
 * (kurulum adımı); bu sayaç kodla ikinci, bağımsız emniyet kemeridir.
 * DEĞER (1 milyon): (a) tüm arşivin (`VEKTOR_TAVANI` 290 bin parça) ayda ≈ 3,4 kez gömülmesine yeter: ilk yükleme + yeniden gömmeler + gece tekrar denemeleri sığar, sınırsız yeniden gömme döngüsü (örn. dinamik HTML'in her okumada
 * değişen `ham_sha256`'sı, R1 M-2) sığmaz. (b) Maliyet üst sınırı: ölçüm raporu §10: embeddinggemma ≈ 0,0017 $/milyon token (31,92M token ≈ 0,054 $); parça başına en çok `PARCA_AZAMI_TOKEN` (2000) token ⇒ 1 milyon parça EN KÖTÜ
 * ≈ 3,4 $, ölçülen ortalama (≈ 830 token/parça) ≈ 1,4 $, hedef boy (1000 token) ≈ 1,7 $: beklenen 0,7–1,4 $/ay harcamayla birlikte en kötü durum bile spec §8.1'in ≤ 5 $ arşiv bütçesinin altında kalır
 * (2 milyon parça en kötü ≈ 6,8 $ ile aşardı). Dönem `d1_yazilan_satir` ile aynıdır (fatura günü, `KOTA_DONEM_GUNU`). Tavan dolunca gömme atlanır, belge `vektor_bekliyor` kalır (FTS'te bulunur), yeni dönemde sürer;
 * canlı kaynak etkilenmez. Tavan artışı maliyet artışıdır: önce kullanıcıya sorulur.
 */
export const GOMME_PARCA_TAVANI_AYLIK = 1_000_000;
/**
 * Okuma kalemine ÖN AYIRMA tahminleri (satır). Sorgu bitince gerçek `meta.rows_read` ile uzlaştırılır (`okuma-kotasi.ts`): tahmin yalnız eşzamanlı çağrıların tavanı birlikte aşmasını ve
 * sayaç dolmak üzereyken sorgunun çalışıp çalışmayacağını belirler. FTS: canlıda sorgu başına 220–455 bin satır okundu (2026-12-23; sıcakta 165.615 parça: eşleşen parçalar + süzgeç kümesi). Tahmin bu aralığın
 * ucundadır: ayrılan pay gerçeğin altında kalmaz, fazlası sorgu bitince iade edilir.
 */
export const D1_OKUMA_TAHMINI_FTS = 450_000;
/** `FTS_SQL_KANUN_ICI` (konu aramasında kanunun öbür maddeleri): `D1_OKUMA_TAHMINI_FTS` + ölçülen en büyük artış (38.721 satır; yerel arşiv, 82 konu). */
export const D1_OKUMA_TAHMINI_FTS_KANUN_ICI = 490_000;
/** `kaynak_saglik` `SELECT COUNT(*) FROM parca`: sıcak parça sayısı kadar satır (tavanlı katman ≈ 215–290 bin parça; `VEKTOR_TAVANI` üstü pay ile). */
export const D1_OKUMA_TAHMINI_PARCA_SAYIMI = 300_000;
/**
 * Soğuk künye sorgularının (`soguk.ts` `sogukSorguKur`) ve sıcakta numara aramasının (`ara.ts` `sicakNumarayla`) ön ayırma tahminleri: TÜM biçimler okuma kotasından geçer (SEC-2); tahmin yalnız kapı ve eşzamanlılık içindir, sayaca gerçek `rows_read` yazılır.
 *   NUMARA: DAİRESİZ esas/karar numarası (bütün daire adlarında dizinle). Canlıda 91 ad için ≈ 450 satır (28 Aralık 2026). Sıcakta esas numarası da birim başına birkaç satır okur.
 *   SICAK_KARAR_NO: sıcakta yalnız karar numarası: istenen mahkemelerin sıcaktaki adresleri kadar satır.
 *   DAIRE: daire öneki var ama tarih/kaynak süzgeci dizinsiz (`daire_normal` önekindeki künyeler taranabilir; büyük daire yüz binlerce künye).
 *   KUCUK: dizinle sınırlanan biçimler (daire + esas/karar nokta araması, yalnız daire, tarih aralığı ± kaynak): `LIMIT` kadar satır.
 */
export const D1_OKUMA_TAHMINI_NUMARA = 1_000;
export const D1_OKUMA_TAHMINI_SICAK_KARAR_NO = 10_000;
export const D1_OKUMA_TAHMINI_SOGUK_DAIRE = 100_000;
export const D1_OKUMA_TAHMINI_SOGUK_KUCUK = 300;
/**
 * Günde en çok Vectorize sorgusu. Spec §8.1 ayda ≤ 300.000 sorgu der (256 boyut + 215 bin vektörde ≈ 0,84 $/ay); en uzun ay 31 gün olduğundan 9.600 × 31 = 297.600 ≤ 300.000
 * (rapor §11'in önerdiği 10.000 × 31 = 310.000 bu tavanı aşardı). Dolunca o gün yalnız FTS çalışır.
 */
export const VEKTOR_SORGU_TAVANI_GUNLUK = 9_600;
/** R2 paket ve ham depolama tavanı. gzip paket tahmini ≈ 11,5 GB: tavana yakın (rapor §7, §12). */
export const R2_BAYT_TAVANI = 12 * 2 ** 30;
/**
 * D1 toplam depolama tavanı. Kanaryanın ölçüsüyle (2026-12-22: 11,97 KB/parça, 381 B/künye) tam korpus 6,4–6,8 GB tutar; tavan bunun üstünde, 8,05 GB'dır (kullanıcı onayı 2026-12-22;
 * önceki 6 GiB yüklemenin sonunda dolardı). BU SABİTİ `kota.ts` sayaçları UYGULAMAZ (depolama bir akış ya da kota sayacı değil, anlık boyuttur):
 * uygulama sıcağa alma görevine (plan Görev 5) aittir; her yazımda D1'in döndürdüğü `meta.size_after` bu sabitle karşılaştırılır ve aşılırsa yeni sıcağa alma durur.
 */
export const D1_DEPOLAMA_TAVANI_BAYT = 7.5 * 2 ** 30;
/** Kota döneminin başladığı ayın günü (UTC): abonelik fatura günüyle hizalıdır. Günlük kalem bundan bağımsız UTC gece yarısı sıfırlanır. */
export const KOTA_DONEM_GUNU = 18;

// --- arama ---------------------------------------------------------------------------------------------

/** Arşiv kolunun aracın 50 sn'lik bütçesinden alabileceği en çok süre (spec §5.4). Aşan alt sorgu `zaman_asimi` olur, kalanlar döner. */
export const ARSIV_BUTCESI_MS = 5000;
/** Karşılıklı sıra birleştirme (RRF) sabiti `k`. */
export const RRF_K = 60;

// --- korpus kaynağı -------------------------------------------------------------------------------------

/**
 * Korpusun Hugging Face deposu ve SABİTLENMİŞ commit'i (`main` ASLA kullanılmaz). `ice-aktarma/korpus.ts` yeniden dışa açar; kapı (`karar-kolu.ts`) soğuktan sıcağa alınan karar için AYNI
 * `kaynak_veri` atfını yazar (iki yoldan gelen aynı karar tek atıf olarak birleşir: `kaynakVeriBirlestir`).
 */
export const HF_DEPO = "mrfg/turkish-court-decisions";
export const HF_COMMIT = "e9062174adcdee8386b94cebd01df7264268e86b";

// --- tipler --------------------------------------------------------------------------------------------

/**
 * Bir sonucun hangi koldan geldiği (SQL `belge.kaynak_kolu` CHECK'iyle aynı küme). Tanım `src/tipler.ts`tedir (zarf sözleşmesinin parçasıdır: `Kunye.kaynak_kolu`); burada yeniden dışa açılır.
 * `canli`: kaynak sitenin kendisinden; `arsiv_sicak`: canlıdan okunup arşive alınmış; `arsiv_soguk`: korpus künyesi (metin R2 paketinde); `arsiv_tohum`: hazır açık veri tohumu (mevzuat).
 * DİKKAT: SQL sütunu belgenin ARŞİVE GİRİŞ kaynağını söyler (canlıdan okunan belge `canli` yazılır); zarfta arşivden sunulan belge `arsiv_sicak` olur (`karar-kolu.ts` `sunumKolu`).
 */
export { KAYNAK_KOLLARI, type KaynakKolu } from "../tipler";

/** `kismi` belge (örn. paragraf düzeyi tohum) asla tam metin diye dönmez. SQL `belge.tamlik` CHECK'iyle aynı küme (tanım `src/tipler.ts`te). */
export { TAMLIKLAR, type Tamlik } from "../tipler";

/**
 * `vektor_bekliyor`: D1'ye yazıldı, vektör henüz yok (FTS'te bulunur, anlam aramasında bulunmaz); `tamam`; `yalniz_fts`: vektör kotası dolduğu için vektörsüz kalır.
 * SQL `belge.indeks_durumu` CHECK'iyle aynı küme.
 */
export const INDEKS_DURUMLARI = ["vektor_bekliyor", "tamam", "yalniz_fts"] as const;
export type IndeksDurumu = (typeof INDEKS_DURUMLARI)[number];

/**
 * Read-through kuyruk mesajı (Görev 10; `arsiv/kuyruk.ts`). İKİ biçim vardır:
 *   - OKUMA (canlıdan okunan belge): `kaynak`, `kimlik`, `ham_sha256` R2 `HAM` anahtarını (`ham/<kaynak>/<kimlik>/<ham_sha256>`) verir. Belge METNİ ve ham bayt mesajda GİTMEZ, R2'den okunur.
 *     `kunye`: belgenin künyesi (kamuya açık üst veri; metin değil): tüketici künyeyi başka yerden aramaz. Zorunludur (tipte de): üretici künyeyi bilmiyorsa mesaj göndermez.
 *     `tamlik`: yoksa `tam`. `kismi`: belge kaynağın TAMAMI değil (örn. `mevzuat_getir` tek madde isteği): arşivde asla tam diye dönmez.
 *   - VEKTÖR (gece yeniden kuyruklama): belge D1'de zaten vardır (`vektor_bekliyor`); yalnız vektör hattı çalışır. `kimlik` belgenin birincil anahtarıdır.
 */
export type ArsivMesaji = ArsivOkumaMesaji | ArsivVektorMesaji;
export type ArsivOkumaMesaji = { kaynak: string; kimlik: string; ham_sha256: string; kunye: Sonuc; tamlik?: Tamlik; islem?: undefined };
export type ArsivVektorMesaji = { islem: "vektorle"; kimlik: string };

/** Arşiv kolunun tek isabeti (parça düzeyinden belge düzeyine indirilmiş). */
export type ArsivIsabeti = {
  belge_kimlik: string;
  skor: number;
  kaynak_kolu: KaynakKolu;
  parca_sira: number | null;
  madde_no: string | null;
  alinti: string;
};

/** `arsiv_soguk.kunye` satırı. Metin D1'de değildir: `paket` R2 nesnesi, `ofset`/`uzunluk` o nesnedeki gzip üyesinin bayt aralığıdır. */
export type SogukKunye = {
  corpus_id: string;
  source: string;
  daire: string;
  esas_no: string;
  karar_no: string | null;
  karar_tarihi: string | null;
  metin_uzunlugu: number;
  maskeli_sayisi: number;
  paket: string;
  ofset: number;
  uzunluk: number;
  raw_sha256: string;
};
