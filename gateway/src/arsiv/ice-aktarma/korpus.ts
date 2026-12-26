// Korpus içe aktarma Workflow'u (Görev 8): Hugging Face `mrfg/turkish-court-decisions` (SABİT commit, 30 Parquet, 11.045.085 karar) → soğuk katman (R2 gzip paketleri + D1 `arsiv_soguk.kunye`).
// Spec §5.5b; ölçüm ve yol kararı: docs/olcum/arsiv-gorev0-2026-12.md §7 (`ICE_AKTARMA_YOLU = workflow`).
//
// AKIŞ. Dosya başına bir `altbilgi` adımı (Parquet altbilgisi → satır grupları; `ice_aktarma` kaydı açılır/okunur), sonra satır grubu başına iki adım: `kota` (D1 yazma kotası AYRILIR) ve
// `grup` (grubun TÜM satırları işlenir). Bir Workflow adımı tek satır grubunu işler; grup bir kez indirilir ve pencere pencere akıtılır (`parquet.ts`), bellekte ikinci kez kopyalanmaz.
// Her satır: ikinci geçiş `maskele` (korpus zaten maskeli; sayı doğrulanır) → UTF-8 → SHA-256 → `PaketYazici.ekle` (bağımsız gzip üyesi). Paket dolunca: R2 `put`, SONRA o paketteki
// künyeler `INSERT OR IGNORE` ile D1'e.
//
// SICAK KOPYA (`aym_*`). AYM kararları (≈ 22,5 bin) ayrıca sıcak depoya `belgeYaz(vektorle: true)` ile alınır; bu, satır grubu adımında YAPILMAZ (bir grup 20–33 bin AYM kararı demektir ve
// karar başına ≈ 5–6 alt istek bir adımın 10.000 alt istek tavanını aşar). Bir `aym_*` dosyasının soğuk grupları bitince AYRI, SINIRLI adımlar (`sicak:<dosya>:<n>`) koşar: her adım en çok
// `SICAK_PARTI_BELGE` (500) karar işler — dosyanın künyelerini `corpus_id` ANAHTAR SAYFALAMASIYLA okur, metni az önce yazılmış R2 paketlerinden alır (`sogukMetinGetir`; Hugging Face'e
// DÖNÜLMEZ), `belgeYaz` çağırır. İLERLEME KALICIDIR (`is_durumu` `korpus_sicak:<dosya>` = son işlenen `corpus_id`): Workflow örneği değişse de ya da kota yüzünden uyunsa iş kaldığı
// partiden sürer. `belgeYaz` aynı belgeyi ikinci kez özdeş görüp `atlandi` döner, bu yüzden yarım kalan parti baştan işlenebilir. Bu ÜCRETSİZ DEĞİLDİR: `alinma_zamani` her çalışmada yeni olduğundan
// yeniden dokunulan özdeş bir karar 5 D1 çağrısı + 1 R2 okuması ve bir satır yazımı (`alinma_zamani` yükseltmesi) tutar (özdeş ve aynı zamanlı saf `atlandi` 2 D1 çağrısıdır). Yarım parti yeniden
// işlendiğinde bu en çok 499 karar için olur (bir yeniden deneme başına), yazılan satırlar `kotaAyir` ile sayılır ve alt istek bütçesinin (karar başına ≤ 7) içinde kalır.
// SICAĞA ALINAMAYAN KARARLAR KAYDEDİLİR: aynı `is_durumu` satırı dosya başına atlanan karar sayısını (`sicak_hata`) ve ilk `SICAK_HATA_KIMLIK_SINIRI` (20) kararın kimliğini
// (`sicak_hata_idler`; `<source>:<document_id>`, herkese açık karar kimliği, metin değil) taşır: günlük (`observability` yok) tek kaynak olmasın, çalıştırma bittikten sonra da hangi kararların
// sıcak katmanda eksik olduğu görülebilsin (soğuk katman her kararı yine de tutar: arama kapsamı boşluğudur, veri kaybı değil).
//
// SÖZLEŞME (künye alanları). `corpus_id = <source>:<document_id>`. `daire` = `court` (`aym_norm`'da `court` null: `""`), `daire_normal = daireNormal(daire)` (sürüm: `DAIRE_NORMAL_SURUMU`,
// `ice_aktarma.daire_normal_surumu`na yazılır). `raw_sha256` = DEPOLANAN metnin (`sogukMetinGetir`in döndürdüğü; ikinci geçiş maskelemesinden SONRAki dizge) UTF-8 baytlarının SHA-256'sı
// (küçük harfli onaltılık). `metin_uzunlugu` = aynı dizgenin KOD NOKTASI sayısı (`[...metin].length`; JS `.length` UTF-16'dır). `maskeli_sayisi` = korpusun `masked_count` + ikinci geçişin bulduğu.
//
// TEKRAR ÇALIŞTIRMA. İlerleme `ice_aktarma.satir_grubu` (= TAMAMLANAN grup sayısı; yalnız bir grubun TÜM künyeleri yazıldıktan sonra artar) ve `tamam`dır. Yeni bir Workflow örneği (ya da
// aynı örneğin yeniden denenen adımı) biten grupları atlar; yarım kalan grup baştan işlenir: künye yazımı `INSERT OR IGNORE`'dur. PAKET ANAHTARI İÇERİĞİ TAŞIR (`…-<sha256 ilk 16>.gz`):
// aynı anahtar = aynı bayt. Anahtar R2'de varsa asla yeniden yazılmaz (boyutu uyuşmuyorsa içe aktarma durur); farklı bayt üreten bir yeniden deneme FARKLI anahtar üretir, böylece daha önce
// işlenmiş bir künyenin gösterdiği paket asla ezilmez (eski künye eski paketi göstermeye devam eder; yetim paketler yalnız yer kaplar).
//
// UYUYAN ÖRNEK. 18 Ocak 2027'de uyanacak örnek bitene dek adım adları ve sonuç biçimleri değişmez (uyanan örnek biten adımları adlarıyla önbellekten alır).
//
// DOSYA ÖZETİ. Kaynak başına BİR `agac:<source>` adımı Hugging Face dizin listesini (`korpusAgacUrl`) alır; `altbilgi` adımı listedeki `size`ı dosyanın gerçek boyutuyla (1 baytlık Range
// yoklamasının `Content-Range` toplamı) karşılaştırır (uyuşmazsa `dosya_boyutu_uyusmuyor`, kalıcı) ve `lfs.oid`i (SHA-256) `ice_aktarma.dosya_sha256`ya yazar. Liste BİLGİ AMAÇLIDIR: alınamazsa
// ya da biçimi beklenmedikse `dosya_sha256` boş kalır ve içe aktarma sürer.
//
// SON DURUM. Bitişte `is_durumu` satırı (`korpus_ice_aktarma`) `durum: tamam | tamam_uyarili` ile birlikte atlanan satır sayılarını (`atlanan_*`) ve sıcak kopya sayılarını (`sicak`, `sicak_atlandi`,
// `sicak_hata`) taşır (bu ÇALIŞTIRMANIN toplamı). Sıcağa alınamayan karar oranı %1'i aşarsa durum `tamam_uyarili`dır.
//
// KOTA. Künye başına `KUNYE_SATIRI` (5) D1 satırı yazılır (Görev 3 ölçümü). Bir grubun `5 × satır` yazımı `kota` adımında `d1_yazilan_satir` sayacından BİR KEZ ayrılır; ayrılamazsa
// `is_durumu`na `beklemede:kota` yazılır ve Workflow `sleepUntil` ile bir sonraki dönem başına (ayın 18'i 00:00 UTC) kadar bekler: 55,2M satırlık yazım iki aya bölünür. Sayaç kapıyla ORTAKTIR:
// toplu yükleme (soğuk künye ve sıcak kopya) `KORPUS_YAZMA_TAVANI`nda (45M) durur; üst tavana (47M) dek kalan pay kapının ve `mevzuat-tohum`undur. Her paket R2'ye
// yazılmadan önce `r2_bayt` sayacından ayrılır; yazım gerçekleşmezse (`put` düştü ve nesne yok / başka yazıcı yazdı) ayrılan bayt iade edilir (`r2-kotasi.ts`, R1 M-3). `r2_bayt` ya da sıcak depo tavanı
// (`sicak_tavan`) dolarsa beklemek çözmez: `durdu:<neden>` yazılır ve Workflow yeniden denenmez.
// D1 TOPLAM DEPOLAMA (R1 M-4). Sıcak + soğuk veritabanı toplamı `D1_DEPOLAMA_TAVANI_BAYT` (7,5 GiB) bütçesini paylaşır: `kota` adımı her satır grubundan ÖNCE `depolamaTavaniDolu`ya bakar (`sicak_tavan`
// bayrağı aktif ya da ölçülmüş soğuk boyut + ölçülen sıcak boyut tavanda); doluysa grup başlamaz, `d1_yazilan_satir` ayrılmaz ve `durdu:sicak_tavan` yazılır. Aşım payı en çok bir satır grubudur.
// Ayrılan miktar iade edilmez (başarısız adım yeniden denenince fazla sayılır: tavan hiçbir zaman aşılmaz); gerçek `rows_written` tahmini aşarsa fark tavana BAKILMADAN sayaca eklenir (`kotaEkle`).
//
// SAYILMAYAN YAZIMLAR (kabul edilmiş, kasıtlı). (1) Her satır grubu adımı ≈ 8–10 `is_durumu`/`ice_aktarma` satırı yazar ve her R2 paketi için bir `kota` (`r2_bayt`) satırı güncellenir:
// toplam ≈ 10 bin satır (≈ %0,02 tavan) AYRILMADAN ve sayılmadan yazılır. (2) Bir grup ayın 18'inde 00:00 UTC'den ÖNCE ayrılıp sonra yazılırsa, grubun (≤ 555.080 satır) yazımı yeni döneme
// taşabilir ve yeni dönemin sayacında SAYILMAZ. (3) Durum ve özet yazımları: her sıcak kopya adımı iki `is_durumu` yükseltmesi yazar (`durumYaz` ve `korpus_sicak:<dosya>` ilerleme/atlanan kaydı;
// ≈ 46 adım, her kota durmasında bir tane daha, her biri ≈ 2–3 satır), bitişte `korpus_ice_aktarma` son durumu yazılır ve `altbilgi` adımı dosya başına bir `UPDATE ice_aktarma SET dosya_sha256`
// çalıştırır (30 × 1 satır): toplam birkaç yüz satır, AYRILMADAN ve sayılmadan yazılır. (4) Sıcak kopyada `belgeYaz` her AYM kararının satırlarını ayrı ayırır ve her ayırma bir `kota` satırını
// günceller: ≈ 23 bin satır. Dördü de üst tavanla (47M) dahil kota (50M) arasındaki 3M'lik payın içindedir; pay kapının sayılmayan yazımlarıyla ORTAKTIR (docs/kurulum.md §D.1 «Tavan dışı
// kalemler»). Grup sonunda gerçek `rows_written` ayrılan tahmini aşarsa fark `kotaEkle` ile SAYILIR (reddedilmez): sayaç tavanı aşarsa sonraki ayırmalar dönem sonuna dek reddedilir, yani harcama
// sınırı korunur.
//
// CPU. Bir adım bir grubu işler (≤ 111.016 satır, ≤ 167 MB açılmış metin). `limits.cpu_ms` 300.000 (Görev 3 §7 b) ve `limits.subrequests` YALNIZ içe aktarma Worker'ında (`wrangler.ice-aktarma.jsonc`,
// giriş `src/ice-aktarma-giris.ts`) tanımlıdır: içe aktarma kapı Worker'ından ayrılmıştır (981376b), kapıda `limits` YOKTUR. Gerçek CPU süresi bu ortamda ÖLÇÜLEMEDİ (yerel workerd saati CPU'da
// ilerlemez); canlıya almada Workers metriklerinden doğrulanmalıdır (Görev 14, kanarya).
//
// ÇALIŞTIRMA (runbook). Kapı Worker'ının `Env`inde `KORPUS_AKTAR` bağlaması YOKTUR; Workflow yalnız içe aktarma Worker'ında bağlıdır ve `wrangler workflows trigger korpus-aktar '<JSON>'
// --id korpus-<commit ilk 8>-<n> -c wrangler.yerel-ice-aktarma.jsonc` ile SABİT kimlikle başlatılır (örn. `korpus-e9062174-1`; docs/kurulum.md §D.4). Aynı anda iki örnek çalışırsa
// sonuç doğru kalır (künye `INSERT OR IGNORE`, paketler içerik adresli, soğuk ilerleme yalnız ileri, `belgeYaz` özdeş belgeyi atlar) ama aynı işi iki kez yapar ve kotayı iki kez harcar (sıcak ilerleme
// geri de yazılabilir: iş yeniden yapılır, bozulmaz); sabit kimlik ikinci başlatmayı reddeder.
//
// Günlük ve hata iletilerinde yalnız kimlik ve sayılar bulunur; metin asla.

import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import { NonRetryableError } from "cloudflare:workflows";

import type { Env } from "../../env";
import { sha256Hex } from "../../ozet";
import { istanbulZamani } from "../../tipler";
import { arsivBaglami, type ArsivBaglami } from "../baglam";
import { kotaAyir, kotaEkle, sonrakiDonemBasi, type TavanGecersiz } from "../kota";
import { maskele } from "../normal";
import { ArsivPaketHatasi, PaketYazici } from "../paket";
import { r2KotasiylaYaz } from "../r2-kotasi";
import { belgeYaz, depolamaTavaniDolu, gunluk, karakterSayisi } from "../sicak-depo";
import { DAIRE_NORMAL_SURUMU, daireNormal, korpusKunyesi, sogukMetinGetir } from "../soguk";
import { HF_COMMIT, HF_DEPO, KORPUS_YAZMA_TAVANI, type SogukKunye } from "../tipler";
import { ParquetHatasi, parquetSatirGruplari, satirGrubuOku, type SatirGrubu } from "./parquet";
import { devamaDekUyu } from "./uyku";

// --- sabitler -------------------------------------------------------------------------------------------------

/** Korpusun Hugging Face deposu ve SABİTLENMİŞ commit'i (`main` ASLA kullanılmaz). Görev 3: `tools/arsiv-olcum/lib/hf.mjs`. Tanım `../tipler`dedir (kapı da `kaynak_veri` atfı için kullanır; bu dosya Workflow içe aktarır, kapıya girmez). */
export { HF_COMMIT, HF_DEPO } from "../tipler";

/** Künye başına yazılan D1 satırı (satır + birincil anahtar dizini + 3 ikincil dizin; Görev 3 §8 ölçümü). */
export const KUNYE_SATIRI = 5;

/** Toplu yüklemenin D1 yazma ayırmalarına verilen tavan: soğuk künye (`kotaAdimi`) ve sıcak kopya (`sicagaAl`). */
const KORPUS_TAVANLARI: TavanGecersiz = { d1_yazilan_satir: KORPUS_YAZMA_TAVANI };

/** `is_durumu.ad`: içe aktarmanın tek satırlık özet durumu (`deger_json.durum`: `calisiyor` | `beklemede:kota` | `tamam` | `durdu:<neden>`). */
export const ICE_AKTARMA_DURUM_ADI = "korpus_ice_aktarma";

/**
 * `is_durumu.ad` (ARSIV_SICAK): `arsiv_soguk` veritabanının SON bilinen boyutu. Her satır grubu adımından sonra yazılır: `deger_json = {"size_after": <bayt>}` (`sicak_tavan` bayrağındaki
 * `size_after` alanıyla aynı biçim). Sıcak depo, sıcak ile soğuğun TOPLAMINI `D1_DEPOLAMA_TAVANI_BAYT` (7,5 GiB) ile karşılaştırmak için okur. Değer D1'in her yazımda döndürdüğü
 * `meta.size_after`tır (soğuk veritabanı için); `is_durumu` tablosu `arsiv_sicak` göçlerindedir (migrations/arsiv_sicak/0001), bu yüzden SICAK veritabanına yazılır.
 */
export const SOGUK_BOYUT_ANAHTARI = "soguk_boyut_bayt";

/** Bir D1 `batch` çağrısındaki en çok künye (tek çağrı = tek sorgu; D1 tüm batch için 30 sn tavanı koyar). */
export const KUNYE_PARTISI = 250;

/**
 * Bir sıcak kopya adımının işlediği en çok karar (bkz. dosya başı "SICAK KOPYA"). Karar başına ≈ 6 alt istek (1 R2 aralık okuması + `belgeYaz`ın ≈ 4–5 D1 çağrısı) → adım başına
 * ≈ 3.000; Workers Paid'in adım/örnek başına 10.000 alt istek tavanının çok altındadır (karar başına 10 çağrıya çıksa bile 5.500).
 */
export const SICAK_PARTI_BELGE = 500;

/**
 * `is_durumu.ad` öneki: `aym_*` dosyasının sıcak kopya ilerlemesi. `korpus_sicak:<dosya yolu>` → `{"son": <son işlenen corpus_id | null>, "tamam": <boolean>, "sicak_hata": <sayı>, "sicak_hata_idler": <string[]>}`.
 * `sicak_hata` dosyanın TÜM örnekleri boyunca sıcağa alınamayıp atlanan karar sayısıdır (ilerleme yazımıyla aynı satırda artar, bu yüzden yeniden denemede çift sayılmaz); `sicak_hata_idler` ilk
 * `SICAK_HATA_KIMLIK_SINIRI` atlanan kararın `corpus_id`sidir. Eski satırlarda iki alan da yoktur (0 / boş sayılır).
 */
export const SICAK_ILERLEME_ONEKI = "korpus_sicak:";

/** `korpus_sicak:<dosya>` satırında kimliği saklanan atlanan karar sayısının üst sınırı (ilk N; toplam sayı `sicak_hata`da eksiksiz tutulur). Kimlikler herkese açık karar kimlikleridir (kişisel veri değil). */
export const SICAK_HATA_KIMLIK_SINIRI = 20;

/** Sıcağa alınamayan karar oranı bu yüzdeyi AŞARSA (`sicak_hata × 100 > işlenen × bu`) içe aktarma `durum: "tamam_uyarili"` olarak biter. */
export const SICAK_HATA_ORANI_YUZDE = 1;

function dosyalar(source: string, adet: number): Array<{ yol: string; source: string }> {
  const doldur = (n: number): string => String(n).padStart(5, "0");
  return Array.from({ length: adet }, (_, i) => ({ yol: `data/${source}/train-${doldur(i)}-of-${doldur(adet)}.parquet`, source }));
}

/** 30 Parquet dosyası (Görev 3 raporu §0/§7; sabit commit'te): aym_bb 1, aym_norm 1, danistay 2, emsal 9, yargitay 17. Sıra içe aktarma sırasıdır (küçükten büyüğe). */
export const KORPUS_DOSYALARI: Array<{ yol: string; source: string }> = [
  ...dosyalar("aym_bb", 1),
  ...dosyalar("aym_norm", 1),
  ...dosyalar("danistay", 2),
  ...dosyalar("emsal", 9),
  ...dosyalar("yargitay", 17),
];

/** Dosyanın Hugging Face adresi: `resolve/<commit>/` (sabit). */
export function korpusDosyaUrl(yol: string): string {
  return `https://huggingface.co/datasets/${HF_DEPO}/resolve/${HF_COMMIT}/${yol}`;
}

/** Bir kaynak dizininin (`data/<source>`) Hugging Face dosya listesi adresi (sabit commit; `ice_aktarma.dosya_sha256` için). */
export function korpusAgacUrl(source: string): string {
  return `https://huggingface.co/api/datasets/${HF_DEPO}/tree/${HF_COMMIT}/data/${source}`;
}

// Adım yapılandırmaları. Yeniden deneme geçici hatalar içindir (ağ, D1); kalıcı olanlar `NonRetryableError` ile hemen durur.
const KISA: WorkflowStepConfig = { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" }, timeout: "2 minutes" };
const ALTBILGI: WorkflowStepConfig = { retries: { limit: 5, delay: "20 seconds", backoff: "exponential" }, timeout: "5 minutes" };
const GRUP: WorkflowStepConfig = { retries: { limit: 3, delay: "30 seconds", backoff: "exponential" }, timeout: "30 minutes" };
const SICAK: WorkflowStepConfig = { retries: { limit: 3, delay: "30 seconds", backoff: "exponential" }, timeout: "15 minutes" };

// --- tipler ---------------------------------------------------------------------------------------------------

type DosyaBilgisi = { yol: string; source: string };
type Yuk = { dosyalar?: string[] };

/** Atlanan satırların nedenleri (satır içe aktarılmadı; sayısı günlükte ve sonuçta görünür). */
type Atlanan = { kimliksiz: number; kaynak_uyumsuz: number; metinsiz: number; cok_buyuk: number };

type GrupSonucu = {
  /** `tamam`: grup bitti ve ilerleme yazıldı. `kota`: grup YARIM bırakıldı (ilerleme yazılmadı); `neden` ve (yalnız `d1_yazilan_satir`) `devam` bakın. */
  durum: "tamam" | "kota";
  neden: string | null;
  devam: string | null;
  satir: number;
  /** D1'e GERÇEKTEN eklenen künye (`INSERT OR IGNORE`ın değiştirdiği satır). */
  kunye: number;
  /** Zaten var olduğu için eklenmeyen künye (tekrar çalıştırma ya da korpusta yinelenen `corpus_id`). */
  kunye_var: number;
  paket: number;
  paket_bayt: number;
  /** Anahtarı R2'de zaten bulunan (yeniden yazılmayan) paket. */
  paket_var: number;
  d1_satir: number;
  /** İkinci geçişin bulduğu EK maskeleme (korpus zaten maskeli: beklenen 0). */
  ek_maskeli: number;
  /** Parquet `text_len` ile ikinci geçişten ÖNCEKİ metnin kod noktası sayısı uyuşmayan satır. */
  uzunluk_uyumsuz: number;
  atlanan: Atlanan;
};

/**
 * Bir sıcak kopya adımının sonucu. `devam`: parti bitti, dosyada daha karar olabilir; `bitti`: dosya bitti (ilerleme `tamam` yazıldı); `kota`: `belgeYaz` kota/tavan yüzünden durdu
 * (ilerleme o ana kadar yazıldı; `neden` ve (yalnız `d1_yazilan_satir`) `devam_zamani`).
 */
type SicakSonucu = {
  durum: "devam" | "bitti" | "kota";
  neden: string | null;
  devam_zamani: string | null;
  /** Bu adımda künye sayfasından okunan karar sayısı (≤ `SICAK_PARTI_BELGE`). */
  okunan: number;
  /** `belgeYaz` `yeni`/`guncellendi`. */
  sicak: number;
  /** `belgeYaz` `atlandi` (zaten özdeş kayıt vardı). */
  sicak_atlandi: number;
  /** Sıcağa alınamayan karar (geçersiz künye, okunamayan/bozuk paket, `belgeYaz` `RangeError`): belirleyici, yeniden denemek aynı sonucu verir. */
  sicak_hata: number;
  /** Bu adımda sıcağa alınamayan ilk `SICAK_HATA_KIMLIK_SINIRI` kararın `corpus_id`si (kalıcı kayda eklenir; metin değil). */
  sicak_hata_idler: string[];
};

const bosSonuc = (): GrupSonucu => ({
  durum: "tamam",
  neden: null,
  devam: null,
  satir: 0,
  kunye: 0,
  kunye_var: 0,
  paket: 0,
  paket_bayt: 0,
  paket_var: 0,
  d1_satir: 0,
  ek_maskeli: 0,
  uzunluk_uyumsuz: 0,
  atlanan: { kimliksiz: 0, kaynak_uyumsuz: 0, metinsiz: 0, cok_buyuk: 0 },
});

/**
 * Çalıştırmanın toplamı (`korpusIceAktar` dönüşü; yalnız bu çalıştırmanın işi). `sicak*`: `aym_*` sıcak kopyası (bkz. `SicakSonucu`); `sicak_parti`: koşan sıcak adım sayısı.
 */
export type KorpusSonucu = Omit<GrupSonucu, "durum" | "neden" | "devam"> & {
  dosya: number;
  grup: number;
  bekleme: number;
  sicak: number;
  sicak_atlandi: number;
  sicak_hata: number;
  sicak_parti: number;
};

type Acilis = { tamam: boolean; baslangic: number; gruplar: SatirGrubu[] };
/** `durdu`: beklemekle çözülmeyen durma (sıcak + soğuk D1 toplamı tavanda; grup HİÇ başlamadı, kota ayrılmadı). */
type KotaSonucu = { tamam: boolean; devam: string | null; durdu?: "sicak_tavan" };
/** Hugging Face dizin listesinden bir dosyanın bilgisi: `lfs.oid` (SHA-256) ve bayt boyutu. */
type DosyaAgaci = { sha256: string | null; boyut: number | null };

/** Beklemekle çözülmeyen durma (R2 ya da sıcak depo tavanı). */
class KorpusDurdu extends Error {
  constructor(readonly neden: "r2_bayt" | "sicak_tavan" | "d1_yazilan_satir") {
    super(`korpus_durdu: ${neden}`);
    this.name = "KorpusDurdu";
  }
}

/** Testlerin enjekte edebildiği bağımlılıklar (üretimde verilmez). */
export type KorpusBagimliliklari = { belgeYaz?: typeof belgeYaz };

// --- yardımcılar ----------------------------------------------------------------------------------------------

// Özet ve kod noktası sayısı ortak yardımcılardır (`../../ozet` `sha256Hex`, `../sicak-depo` `karakterSayisi`; son inceleme R1 M-9: yerel kopyalar kaldırıldı).
const KODLAYICI = new TextEncoder();

const metinMi = (x: unknown): x is string => typeof x === "string";
const bosDegilMetin = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);

function negatifOlmayanTam(x: unknown): number | null {
  if (typeof x === "bigint") return x >= 0n && x <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(x) : null;
  return typeof x === "number" && Number.isSafeInteger(x) && x >= 0 ? x : null;
}

/** `karar_tarihi`: `YYYY-AA-GG` dizgesi ya da `Date` (Parquet DATE); başka her şey `null`. Takvim doğrulaması `korpusKunyesi`'ndedir. */
function tarihMetni(x: unknown): string | null {
  if (typeof x === "string") return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(x) ? x : null;
  if (x instanceof Date && Number.isFinite(x.getTime())) return x.toISOString().slice(0, 10);
  return null;
}

function toplamaEkle(hedef: GrupSonucu, ek: GrupSonucu): void {
  for (const k of ["satir", "kunye", "kunye_var", "paket", "paket_bayt", "paket_var", "d1_satir", "ek_maskeli", "uzunluk_uyumsuz"] as const) hedef[k] += ek[k];
  for (const k of ["kimliksiz", "kaynak_uyumsuz", "metinsiz", "cok_buyuk"] as const) hedef.atlanan[k] += ek.atlanan[k];
}

/** `is_durumu` (ARSIV_SICAK) tek satırını yazar (upsert). */
async function isDurumuYaz(ab: ArsivBaglami, ad: string, deger: unknown): Promise<void> {
  await ab.env.ARSIV_SICAK.prepare(
    "INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme",
  )
    .bind(ad, JSON.stringify(deger), istanbulZamani(ab.saat()))
    .run();
}

/** `arsiv_soguk` boyutunu `is_durumu`na yazar (upsert; `SOGUK_BOYUT_ANAHTARI`). */
async function sogukBoyutunuYaz(ab: ArsivBaglami, boyut: number): Promise<void> {
  await isDurumuYaz(ab, SOGUK_BOYUT_ANAHTARI, { size_after: boyut });
}

/** Adım boyunca soğuk D1'den gelen son `meta.size_after`. */
type BoyutKaydi = { son: number | null };
function boyutuKaydet(kayit: BoyutKaydi, deger: unknown): void {
  if (typeof deger === "number" && Number.isFinite(deger) && deger > 0) kayit.son = deger;
}

/** `is_durumu` tek satırını yazar (upsert). Yalnız durum alanları; metin yok. */
async function durumYaz(ab: ArsivBaglami, alanlar: Record<string, string | number | boolean | null>): Promise<void> {
  await isDurumuYaz(ab, ICE_AKTARMA_DURUM_ADI, alanlar);
}

/** Paket R2 anahtarı: sabit commit, kaynak, dosya no, grup ve paket sırası + paketin SHA-256'sının ilk 16 hanesi (içerik anahtarın parçasıdır). */
function paketAnahtari(d: DosyaBilgisi, grupSira: number, paketSira: number, ozet: string): string {
  const no = /train-([0-9]{5})-of-/.exec(d.yol)?.[1] ?? "00000";
  return `korpus/${HF_COMMIT.slice(0, 8)}/${d.source}/${no}/g${String(grupSira).padStart(3, "0")}-p${String(paketSira).padStart(4, "0")}-${ozet.slice(0, 16)}.gz`;
}

// --- adımlar --------------------------------------------------------------------------------------------------

function yukuCoz(yuk: Yuk | null | undefined): DosyaBilgisi[] {
  if (yuk?.dosyalar === undefined) return KORPUS_DOSYALARI;
  if (!Array.isArray(yuk.dosyalar)) throw new NonRetryableError("korpus_dosyalar_gecersiz");
  for (const yol of yuk.dosyalar) if (!KORPUS_DOSYALARI.some((d) => d.yol === yol)) throw new NonRetryableError("korpus_dosyasi_bilinmiyor");
  return KORPUS_DOSYALARI.filter((d) => (yuk.dosyalar as string[]).includes(d.yol)); // sıra her zaman KORPUS_DOSYALARI sırasıdır
}

/** `Content-Range: bytes 0-0/<toplam>` toplamı; `null` = öğrenilemedi (içe aktarmayı durdurmaz). */
async function dosyaBoyu(ab: ArsivBaglami, url: string): Promise<number | null> {
  try {
    const yanit = await ab.hf(url, [0, 0]);
    await yanit.arrayBuffer();
    if (yanit.status !== 206) return null;
    const m = /^bytes [0-9]+-[0-9]+\/([0-9]+)$/.exec(yanit.headers.get("content-range") ?? "");
    const n = m === null ? NaN : Number(m[1]);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Dizin listesinden (`agacAdimi`) gelen bilgiyi işler: listedeki `size` ile dosyanın GERÇEK boyutu (Range yoklamasının `Content-Range` toplamı) uyuşmuyorsa içe aktarma kalıcı hatayla durur;
 * `ice_aktarma.dosya_sha256` boşsa listedeki `lfs.oid` (SHA-256) yazılır, doluysa ve farklıysa durur. Boyut yoklaması başarısızsa karşılaştırma atlanır (bilgi amaçlıdır).
 */
async function dosyaOzetiniIsle(ab: ArsivBaglami, d: DosyaBilgisi, agac: DosyaAgaci, kayitliOzet: string | null): Promise<void> {
  if (agac.boyut !== null) {
    const gercek = await dosyaBoyu(ab, korpusDosyaUrl(d.yol));
    if (gercek !== null && gercek !== agac.boyut) throw new NonRetryableError("dosya_boyutu_uyusmuyor");
  }
  if (agac.sha256 === null) return;
  if (kayitliOzet !== null) {
    if (kayitliOzet !== agac.sha256) throw new NonRetryableError("dosya_sha256_uyusmuyor");
    return;
  }
  await ab.env.ARSIV_SOGUK.prepare("UPDATE ice_aktarma SET dosya_sha256 = ?2 WHERE dosya = ?1 AND dosya_sha256 IS NULL").bind(d.yol, agac.sha256).run();
}

/**
 * `data/<source>` dizininin dosya listesi (kaynak başına BİR istek; `dosya_sha256` ve boyut denetimi için). BİLGİ AMAÇLIDIR: ağ hatası, 4xx/5xx ya da beklenmeyen biçim `null` döner ve
 * içe aktarma `dosya_sha256` boş kalarak sürer. Kaynağın bütün dosyaları zaten bitmiş ya da özeti yazılmışsa Hugging Face'e gidilmez. Yanıt biçimi (Hub API `tree`: `[{type, path, size,
 * oid, lfs?: {oid, size, pointerSize}}]`; `lfs.oid` = SHA-256) `huggingface_hub` istemcisinin ayrıştırıcısından alınmıştır, CANLI doğrulanmamıştır.
 */
async function agacAdimi(ab: ArsivBaglami, source: string, yollar: readonly string[]): Promise<Record<string, DosyaAgaci> | null> {
  const yer = yollar.map((_, i) => `?${i + 1}`).join(", ");
  const kayitlar = (
    await ab.env.ARSIV_SOGUK.prepare(`SELECT hf_depo, hf_commit, dosya_sha256, daire_normal_surumu, satir_grubu, tamam FROM ice_aktarma WHERE dosya IN (${yer})`)
      .bind(...yollar)
      .all<{ hf_depo: string; hf_commit: string; dosya_sha256: string | null; daire_normal_surumu: string | null; satir_grubu: number; tamam: number }>()
  ).results;
  // Uyumsuz kayıt (`altbilgi` adımı kalıcı hatayla durduracak) varken Hugging Face'e gidilmez; bütün dosyalar bitmiş ya da özeti yazılmışsa da gidilmez.
  const uyumsuz = (r: (typeof kayitlar)[number]): boolean =>
    r.hf_depo !== HF_DEPO || r.hf_commit !== HF_COMMIT || (r.daire_normal_surumu !== DAIRE_NORMAL_SURUMU && !(r.daire_normal_surumu === null && r.satir_grubu === 0));
  if (kayitlar.some(uyumsuz)) return null;
  if (kayitlar.filter((r) => r.tamam === 1 || r.dosya_sha256 !== null).length >= yollar.length) return null;
  let govde: unknown;
  try {
    const yanit = await ab.hf(korpusAgacUrl(source));
    if (!yanit.ok) {
      await yanit.body?.cancel();
      return null;
    }
    govde = await yanit.json();
  } catch {
    return null;
  }
  if (!Array.isArray(govde)) return null;
  const sonuc: Record<string, DosyaAgaci> = {};
  for (const e of govde as unknown[]) {
    if (typeof e !== "object" || e === null) continue;
    const { type, path, size, lfs } = e as { type?: unknown; path?: unknown; size?: unknown; lfs?: unknown };
    if (type !== "file" || typeof path !== "string" || !yollar.includes(path)) continue;
    const oid = typeof lfs === "object" && lfs !== null ? (lfs as { oid?: unknown }).oid : undefined;
    sonuc[path] = {
      sha256: typeof oid === "string" && /^[0-9a-f]{64}$/.test(oid) ? oid : null,
      boyut: typeof size === "number" && Number.isSafeInteger(size) && size > 0 ? size : null,
    };
  }
  return sonuc;
}

/** Dosya kaydını açar/okur ve (bitmemişse) Parquet altbilgisinden satır gruplarını çıkarır. Bitmiş dosya için Hugging Face'e HİÇ gidilmez. */
async function altbilgiAdimi(ab: ArsivBaglami, d: DosyaBilgisi, agac: DosyaAgaci | null): Promise<Acilis> {
  const soguk = ab.env.ARSIV_SOGUK;
  const simdi = istanbulZamani(ab.saat());
  await soguk
    .prepare("INSERT OR IGNORE INTO ice_aktarma (dosya, hf_depo, hf_commit, dosya_sha256, satir_grubu, tamam, guncelleme) VALUES (?1, ?2, ?3, NULL, 0, 0, ?4)")
    .bind(d.yol, HF_DEPO, HF_COMMIT, simdi)
    .run();
  // Sürümü yalnız HİÇ grup yazılmamış kayda işle; yazılmış kaydın sürümü değiştirilmez.
  await soguk
    .prepare("UPDATE ice_aktarma SET daire_normal_surumu = ?2 WHERE dosya = ?1 AND daire_normal_surumu IS NULL AND satir_grubu = 0")
    .bind(d.yol, DAIRE_NORMAL_SURUMU)
    .run();
  const kayit = await soguk
    .prepare("SELECT hf_depo, hf_commit, dosya_sha256, daire_normal_surumu, satir_grubu, tamam FROM ice_aktarma WHERE dosya = ?1")
    .bind(d.yol)
    .first<{ hf_depo: string; hf_commit: string; dosya_sha256: string | null; daire_normal_surumu: string | null; satir_grubu: number; tamam: number }>();
  if (kayit === null) throw new Error("ice_aktarma_kaydi_yok");
  // Farklı commit'ten ya da farklı daire anahtarıyla yazılmış satırlarla karışmaz: operatör karar verir.
  if (kayit.hf_depo !== HF_DEPO || kayit.hf_commit !== HF_COMMIT) throw new NonRetryableError("ice_aktarma_commit_uyusmuyor");
  if (kayit.daire_normal_surumu !== DAIRE_NORMAL_SURUMU) throw new NonRetryableError("ice_aktarma_daire_normal_surumu_uyusmuyor");
  if (kayit.tamam === 1) return { tamam: true, baslangic: kayit.satir_grubu, gruplar: [] };
  if (agac !== null) await dosyaOzetiniIsle(ab, d, agac, kayit.dosya_sha256);
  let gruplar: SatirGrubu[];
  try {
    gruplar = await parquetSatirGruplari(ab, korpusDosyaUrl(d.yol));
  } catch (hata) {
    throw kaliciysaDurdur(hata);
  }
  if (!Number.isSafeInteger(kayit.satir_grubu) || kayit.satir_grubu < 0 || kayit.satir_grubu > gruplar.length) throw new NonRetryableError("ice_aktarma_ilerleme_gecersiz");
  return { tamam: false, baslangic: kayit.satir_grubu, gruplar };
}

/** Kalıcı Hugging Face/Parquet hatası yeniden denenmez; geçici olan (ağ, 5xx) olduğu gibi yayılır. */
function kaliciysaDurdur(hata: unknown): unknown {
  return hata instanceof ParquetHatasi && hata.kalici ? new NonRetryableError(hata.neden) : hata;
}

/**
 * Grubun D1 yazımını (`KUNYE_SATIRI × satır`) aylık sayaçtan BİR KEZ ayırır; ayrılamazsa bir sonraki dönem başını (ISO) bildirir. Ayırmadan ÖNCE sıcak + soğuk D1 toplamı `D1_DEPOLAMA_TAVANI_BAYT`ta mı bakılır
 * (`depolamaTavaniDolu`, son inceleme R1 M-4): doluysa `durdu: "sicak_tavan"` döner, kota ayrılmaz, grup yazılmaz.
 */
async function kotaAdimi(ab: ArsivBaglami, g: SatirGrubu): Promise<KotaSonucu> {
  const miktar = KUNYE_SATIRI * g.satir;
  if (miktar > KORPUS_YAZMA_TAVANI) throw new NonRetryableError("grup_aylik_tavandan_buyuk"); // alt tavana hiçbir dönemde sığmaz: beklemek çözmez
  if (await depolamaTavaniDolu(ab.env.ARSIV_SICAK)) {
    gunluk(ab, "korpus_depolama_tavani_dolu", { grup: g.sira });
    return { tamam: false, devam: null, durdu: "sicak_tavan" };
  }
  const simdi = ab.saat();
  if (await kotaAyir(ab.env.ARSIV_SICAK, "d1_yazilan_satir", miktar, simdi, KORPUS_TAVANLARI)) return { tamam: true, devam: null };
  return { tamam: false, devam: sonrakiDonemBasi("d1_yazilan_satir", simdi).toISOString() };
}

type KunyeSatiri = Omit<SogukKunye, "paket">;

const KUNYE_EKLE_SQL = `INSERT OR IGNORE INTO kunye (corpus_id, source, daire, daire_normal, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`;

async function kunyeleriYaz(
  ab: ArsivBaglami,
  satirlar: readonly KunyeSatiri[],
  paket: string,
  daireNormali: ReadonlyMap<string, string>,
  ist: GrupSonucu,
  boyut: BoyutKaydi,
): Promise<void> {
  const soguk = ab.env.ARSIV_SOGUK;
  const ekle = soguk.prepare(KUNYE_EKLE_SQL);
  for (let i = 0; i < satirlar.length; i += KUNYE_PARTISI) {
    const dilim = satirlar.slice(i, i + KUNYE_PARTISI);
    const sonuclar = await soguk.batch(
      dilim.map((k) =>
        ekle.bind(k.corpus_id, k.source, k.daire, daireNormali.get(k.daire) ?? "", k.esas_no, k.karar_no, k.karar_tarihi, k.metin_uzunlugu, k.maskeli_sayisi, paket, k.ofset, k.uzunluk, k.raw_sha256),
      ),
    );
    let eklenen = 0;
    for (const s of sonuclar) {
      eklenen += s.meta?.changes ?? 0;
      ist.d1_satir += s.meta?.rows_written ?? 0;
      boyutuKaydet(boyut, s.meta?.size_after);
    }
    ist.kunye += eklenen;
    ist.kunye_var += dilim.length - eklenen;
  }
}

/**
 * Paketi R2'ye YAZAR. Anahtar varsa ASLA ezilmez (aynı boyutta ise zaten yazılmıştır; farklı boyutta ise çakışma: durur). Yazmadan önce `r2_bayt` ayrılır; yazım gerçekleşmediyse (`put` düştü ve nesne yok,
 * ya da koşullu yazım `null` döndü: başka yazıcı yazdı) ayrılan bayt geri verilir (`r2-kotasi.ts`; son inceleme R1 M-3). `put` belirsiz düşerse (nesne var ya da yoklama da düştü) iade yoktur.
 */
async function paketiYaz(ab: ArsivBaglami, anahtar: string, bayt: Uint8Array, ist: GrupSonucu): Promise<void> {
  const kova = ab.env.ARSIV_PAKET;
  const var_ = await kova.head(anahtar);
  if (var_ !== null) {
    if (var_.size !== bayt.byteLength) throw new NonRetryableError("paket_anahtari_cakisiyor");
    ist.paket_var++;
    return;
  }
  const sonuc = await r2KotasiylaYaz({
    db: ab.env.ARSIV_SICAK,
    simdi: ab.saat(),
    bayt: bayt.byteLength,
    // `etagDoesNotMatch: "*"`: yalnız nesne YOKSA yazılır (eşzamanlı yazan varsa `null` döner; ezme olmaz).
    yaz: async () => (await kova.put(anahtar, bayt, { httpMetadata: { contentType: "application/gzip" }, onlyIf: { etagDoesNotMatch: "*" } })) !== null,
    nesneVar: async () => (await kova.head(anahtar)) !== null,
    iadeHatasi: () => gunluk(ab, "korpus_r2_iade_hatasi", { bayt: bayt.byteLength }),
  });
  if (sonuc === "kota_dolu") throw new KorpusDurdu("r2_bayt");
  if (sonuc === "var") {
    const sonra = await kova.head(anahtar);
    if (sonra === null || sonra.size !== bayt.byteLength) throw new NonRetryableError("paket_anahtari_cakisiyor");
    ist.paket_var++;
    return;
  }
  ist.paket++;
  ist.paket_bayt += bayt.byteLength;
}

type HazirSatir = Omit<KunyeSatiri, "ofset" | "uzunluk" | "metin_uzunlugu" | "maskeli_sayisi" | "raw_sha256"> & { metin: string; korpus_maskeli: number; text_len: number | null };

/** Parquet satırından künye taslağı; kullanılamayan satır için atlama nedeni. */
function satiriHazirla(s: Record<string, unknown>, kaynak: string): HazirSatir | keyof Pick<Atlanan, "kimliksiz" | "kaynak_uyumsuz" | "metinsiz"> {
  const belge = typeof s.document_id === "number" || typeof s.document_id === "bigint" ? String(s.document_id) : bosDegilMetin(s.document_id);
  if (belge === null) return "kimliksiz";
  if (s.source !== kaynak) return "kaynak_uyumsuz";
  if (!metinMi(s.text)) return "metinsiz";
  return {
    corpus_id: `${kaynak}:${belge}`,
    source: kaynak,
    // `aym_norm`da `court` null: künye `daire` NOT NULL olduğundan boş dizge (Görev 7 raporu §4).
    daire: metinMi(s.court) ? s.court : "",
    esas_no: metinMi(s.esas_no) ? s.esas_no : "",
    karar_no: metinMi(s.karar_no) ? s.karar_no : null,
    karar_tarihi: tarihMetni(s.karar_tarihi),
    metin: s.text,
    korpus_maskeli: negatifOlmayanTam(s.masked_count) ?? 0,
    text_len: negatifOlmayanTam(s.text_len),
  };
}

/** Bir satır grubunu işler (bkz. dosya başı). `kota` döndürürse grup YARIM kalmıştır: ilerleme yazılmaz, yeniden işlenir. */
async function grupAdimi(ab: ArsivBaglami, d: DosyaBilgisi, g: SatirGrubu, toplamGrup: number): Promise<GrupSonucu> {
  const soguk = ab.env.ARSIV_SOGUK;
  const ist = bosSonuc();
  const url = korpusDosyaUrl(d.yol);
  const daireOnbellek = new Map<string, string>();
  let yazici = new PaketYazici();
  let bekleyen: KunyeSatiri[] = [];
  let paketSira = 0;
  const boyut: BoyutKaydi = { son: null };

  await durumYaz(ab, { durum: "calisiyor", dosya: d.yol, grup: g.sira, toplam_grup: toplamGrup });

  const bosalt = async (): Promise<void> => {
    if (yazici.uyeSayisi === 0) return;
    const bayt = yazici.bitir();
    const anahtar = paketAnahtari(d, g.sira, paketSira, await sha256Hex(bayt));
    // Önce paket (R2), SONRA onu gösteren künyeler: künye hiçbir zaman olmayan bir pakete işaret etmez.
    await paketiYaz(ab, anahtar, bayt, ist);
    await kunyeleriYaz(ab, bekleyen, anahtar, daireOnbellek, ist, boyut);
    paketSira++;
    yazici = new PaketYazici();
    bekleyen = [];
  };

  try {
    for await (const ham of satirGrubuOku(ab, url, g)) {
      ist.satir++;
      const h = satiriHazirla(ham, d.source);
      if (typeof h === "string") {
        ist.atlanan[h]++;
        continue;
      }
      // İkinci geçiş maskeleme: korpus zaten maskeli, beklenen ek sayı 0. Depolanan metin bu dizgedir.
      const maske = maskele(h.metin);
      ist.ek_maskeli += maske.sayi;
      const ilkUzunluk = h.text_len === null ? null : karakterSayisi(h.metin);
      if (ilkUzunluk !== null && ilkUzunluk !== h.text_len) ist.uzunluk_uyumsuz++;
      const metin = maske.metin;
      const ozet = await sha256Hex(KODLAYICI.encode(metin));
      let yer: { ofset: number; uzunluk: number };
      try {
        yer = await yazici.ekle(metin);
      } catch (hata) {
        if (hata instanceof RangeError && hata.message === "paket_uyesi_cok_buyuk") {
          ist.atlanan.cok_buyuk++;
          continue;
        }
        throw hata;
      }
      if (!daireOnbellek.has(h.daire)) daireOnbellek.set(h.daire, daireNormal(h.daire));
      const k: KunyeSatiri = {
        corpus_id: h.corpus_id,
        source: h.source,
        daire: h.daire,
        esas_no: h.esas_no,
        karar_no: h.karar_no,
        karar_tarihi: h.karar_tarihi,
        metin_uzunlugu: maske.sayi === 0 && ilkUzunluk !== null ? ilkUzunluk : karakterSayisi(metin),
        maskeli_sayisi: h.korpus_maskeli + maske.sayi,
        ofset: yer.ofset,
        uzunluk: yer.uzunluk,
        raw_sha256: ozet,
      };
      bekleyen.push(k);

      if (yazici.doluMu()) await bosalt();
    }
    await bosalt();
  } catch (hata) {
    if (hata instanceof KorpusDurdu) {
      // Biriken (yazılmamış) satırlar atılır; ilerleme yazılmadığından grup yeniden işlenir.
      const devam = hata.neden === "d1_yazilan_satir" ? sonrakiDonemBasi("d1_yazilan_satir", ab.saat()).toISOString() : null;
      if (boyut.son !== null) await sogukBoyutunuYaz(ab, boyut.son); // yarım kalan adım da künye yazmış olabilir
      return { ...ist, durum: "kota", neden: hata.neden, devam };
    }
    throw kaliciysaDurdur(hata);
  }

  // Gerçek yazım ayrılan miktarı aştıysa fark `kotaEkle` ile sayaca EKLENİR: yazım zaten olmuştur, bu yüzden tavana bakılmaz ve reddedilmez (`kotaAyir` sayaç + fark tavanı aşacaksa reddederdi
  // ve fazla yazım eksik sayılırdı). Sayaç tavanı aşabilir; sonraki `kotaAyir` çağrıları dönem sonuna dek reddedilir (harcama sınırı korunur; bkz. dosya başı, "SAYILMAYAN YAZIMLAR").
  const ayrilan = KUNYE_SATIRI * g.satir;
  if (ist.d1_satir > ayrilan) await kotaEkle(ab.env.ARSIV_SICAK, "d1_yazilan_satir", ist.d1_satir - ayrilan, ab.saat());

  // İlerleme EN SON ve yalnız ileri yönde: grubun bütün künyeleri yazıldı.
  const ilerlemeSonucu = await soguk
    .prepare("UPDATE ice_aktarma SET satir_grubu = ?2, tamam = ?3, guncelleme = ?4 WHERE dosya = ?1 AND satir_grubu <= ?2")
    .bind(d.yol, g.sira + 1, g.sira + 1 === toplamGrup ? 1 : 0, istanbulZamani(ab.saat()))
    .run();
  // Her satır grubu adımından sonra soğuk veritabanının boyutu sıcak tarafa yazılır (bkz. `SOGUK_BOYUT_ANAHTARI`): ilerleme güncellemesi adımın SON soğuk yazımıdır.
  boyutuKaydet(boyut, ilerlemeSonucu.meta?.size_after);
  if (boyut.son !== null) await sogukBoyutunuYaz(ab, boyut.son);
  await durumYaz(ab, { durum: "calisiyor", dosya: d.yol, grup: g.sira + 1, toplam_grup: toplamGrup });
  gunluk(ab, "korpus_grup_tamam", {
    dosya: d.yol,
    grup: g.sira,
    satir: ist.satir,
    kunye: ist.kunye,
    kunye_var: ist.kunye_var,
    paket: ist.paket,
    paket_var: ist.paket_var,
    ek_maskeli: ist.ek_maskeli,
    uzunluk_uyumsuz: ist.uzunluk_uyumsuz,
    atlanan: ist.atlanan.kimliksiz + ist.atlanan.kaynak_uyumsuz + ist.atlanan.metinsiz + ist.atlanan.cok_buyuk,
  });
  return ist;
}

// --- sıcak kopya (aym_*) --------------------------------------------------------------------------------------

type SicakIlerleme = { son: string | null; tamam: boolean; sicak_hata: number; sicak_hata_idler: string[] };

const sicakIlerlemeAdi = (d: DosyaBilgisi): string => `${SICAK_ILERLEME_ONEKI}${d.yol}`;

async function sicakIlerlemeOku(ab: ArsivBaglami, d: DosyaBilgisi): Promise<SicakIlerleme> {
  const satir = await ab.env.ARSIV_SICAK.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(sicakIlerlemeAdi(d)).first<{ deger_json: string }>();
  if (satir === null) return { son: null, tamam: false, sicak_hata: 0, sicak_hata_idler: [] };
  try {
    const j = JSON.parse(satir.deger_json) as { son?: unknown; tamam?: unknown; sicak_hata?: unknown; sicak_hata_idler?: unknown };
    // Atlanan karar alanları sonradan eklendi: eski satırlarda yoktur (0 / boş); VARSA geçerli olmalıdır.
    const hata = j.sicak_hata ?? 0;
    const idler = j.sicak_hata_idler ?? [];
    if (
      (j.son === null || typeof j.son === "string") &&
      typeof j.tamam === "boolean" &&
      typeof hata === "number" &&
      Number.isSafeInteger(hata) &&
      hata >= 0 &&
      Array.isArray(idler) &&
      idler.every((x) => typeof x === "string")
    )
      return { son: j.son, tamam: j.tamam, sicak_hata: hata, sicak_hata_idler: idler as string[] };
  } catch {
    // aşağıda kalıcı hata
  }
  throw new NonRetryableError("korpus_sicak_ilerleme_gecersiz"); // elle bozulmuş kayıt: operatör karar verir
}

const sicakIlerlemeYaz = async (ab: ArsivBaglami, d: DosyaBilgisi, k: SicakIlerleme): Promise<void> => isDurumuYaz(ab, sicakIlerlemeAdi(d), k);

/**
 * Anahtar sayfalaması: `corpus_id = <source>:<document_id>` olduğundan `(<source>:, <source>;)` aralığı (`;` = `:`'dan sonraki karakter) tam o kaynağın künyeleridir ve birincil anahtar
 * dizininde sıralı taranır. Üst sınır şarttır: olmasa son sayfa, kaynağın ardındaki milyonlarca künyeyi (`danistay:…`) boşuna tarardı.
 */
const KUNYE_SAYFA_SQL = `SELECT corpus_id, source, daire, esas_no, karar_no, karar_tarihi, metin_uzunlugu, maskeli_sayisi, paket, ofset, uzunluk, raw_sha256
  FROM kunye WHERE corpus_id > ?1 AND corpus_id < ?2 ORDER BY corpus_id LIMIT ?3`;

/**
 * Bir `aym_*` kararını sıcak depoya alır (metin soğuk R2 paketinden). Kota/tavan durması `KorpusDurdu` nedenini döndürür (çağıran ilerlemeyi yazıp durur); sıcağa alınamayan karar
 * (geçersiz künye, bozuk/eksik paket, özet uyuşmazlığı, `belgeYaz` `RangeError`) `sicak_hata` sayılır ve atlanır: hepsi belirleyicidir, yeniden denemek aynı sonucu verir.
 * Geçici hatalar (R2 bağlantısı, D1) olduğu gibi yayılır: adım yeniden denenir. Günlüğe yalnız kimlik ve neden yazılır.
 */
async function sicagaAl(ab: ArsivBaglami, yaz: typeof belgeYaz, k: SogukKunye, ist: SicakSonucu): Promise<KorpusDurdu["neden"] | null> {
  const hata = (neden: string): null => {
    ist.sicak_hata++;
    if (ist.sicak_hata_idler.length < SICAK_HATA_KIMLIK_SINIRI) ist.sicak_hata_idler.push(k.corpus_id);
    gunluk(ab, "korpus_sicak_atlandi", { corpus_id: k.corpus_id, neden });
    return null;
  };
  let kunye: ReturnType<typeof korpusKunyesi>;
  try {
    kunye = korpusKunyesi(k);
  } catch {
    return hata("kunye_gecersiz");
  }
  let metin: string;
  try {
    metin = await sogukMetinGetir(ab, k);
  } catch (e) {
    if (e instanceof ArsivPaketHatasi && e.sebep !== "baglanti_kesildi") return hata("paket_okunamadi");
    throw e;
  }
  if ((await sha256Hex(KODLAYICI.encode(metin))) !== k.raw_sha256) return hata("ozet_uyusmuyor");
  let sonuc: Awaited<ReturnType<typeof belgeYaz>>;
  try {
    sonuc = await yaz(ab, {
      belge: { kunye, mime: "text/plain", metin, ham_sha256: k.raw_sha256, ham_b64: null, uyarilar: [] },
      kaynak: "korpus",
      kaynak_kolu: "arsiv_soguk",
      tamlik: "tam",
      alinma_zamani: istanbulZamani(ab.saat()),
      kaynak_veri: JSON.stringify({ korpus: HF_DEPO, hf_commit: HF_COMMIT, corpus_id: k.corpus_id }),
      // İlk yazımda `vektor_bekliyor`: özdeş belgeyi yeniden yazan `belgeYaz` (`atlandi`) eski bayrağı korur, sonradan `true`ya çevrilemez. Vektörleme ayrı hattır (`vektorle`/gece Cron'u).
      vektorle: true,
    }, KORPUS_TAVANLARI);
  } catch (e) {
    if (e instanceof RangeError) return hata("belge_gecersiz");
    throw e; // D1 hataları: adım yeniden denenir
  }
  if (sonuc.durum === "kota") return sonuc.uyari === "sicak_tavan" ? "sicak_tavan" : "d1_yazilan_satir";
  if (sonuc.durum === "atlandi") ist.sicak_atlandi++;
  else ist.sicak++;
  return null;
}

/**
 * Bir `aym_*` dosyasının sıcak kopyasının BİR partisi (≤ `SICAK_PARTI_BELGE` karar; bkz. dosya başı). Kalıcı ilerlemeden (son `corpus_id`) sonraki künyeleri okur, işler, ilerlemeyi yazar.
 * Hugging Face'e gitmez. Kota durmasında o ana kadar işlenenin ilerlemesi yazılır ve `durum: "kota"` döner (durdurulan karar bir sonraki partide yeniden denenir).
 */
async function sicakPartiAdimi(ab: ArsivBaglami, d: DosyaBilgisi, bag: KorpusBagimliliklari): Promise<SicakSonucu> {
  const yaz = bag.belgeYaz ?? belgeYaz;
  const ist: SicakSonucu = { durum: "devam", neden: null, devam_zamani: null, okunan: 0, sicak: 0, sicak_atlandi: 0, sicak_hata: 0, sicak_hata_idler: [] };
  const ilerleme = await sicakIlerlemeOku(ab, d);
  if (ilerleme.tamam) return { ...ist, durum: "bitti" };
  await durumYaz(ab, { durum: "calisiyor", dosya: d.yol, asama: "sicak", son: ilerleme.son });
  const sayfa = await ab.env.ARSIV_SOGUK.prepare(KUNYE_SAYFA_SQL).bind(ilerleme.son ?? `${d.source}:`, `${d.source};`, SICAK_PARTI_BELGE).all<SogukKunye>();
  const satirlar = sayfa.results;
  ist.okunan = satirlar.length;
  let son = ilerleme.son;
  // Kalıcı kayıt: ilerleme ile atlanan karar sayısı/kimlikleri AYNI satırda yazılır (adım yeniden denenirse ikisi de önceki kayıttan yeniden kurulur: çift sayım olmaz).
  const kayit = (tamam: boolean): SicakIlerleme => ({
    son,
    tamam,
    sicak_hata: ilerleme.sicak_hata + ist.sicak_hata,
    sicak_hata_idler: [...ilerleme.sicak_hata_idler, ...ist.sicak_hata_idler].slice(0, SICAK_HATA_KIMLIK_SINIRI),
  });
  for (const k of satirlar) {
    const durdu = await sicagaAl(ab, yaz, k, ist);
    if (durdu !== null) {
      if (son !== ilerleme.son) await sicakIlerlemeYaz(ab, d, kayit(false));
      return { ...ist, durum: "kota", neden: durdu, devam_zamani: durdu === "d1_yazilan_satir" ? sonrakiDonemBasi("d1_yazilan_satir", ab.saat()).toISOString() : null };
    }
    son = k.corpus_id;
  }
  const bitti = satirlar.length < SICAK_PARTI_BELGE;
  await sicakIlerlemeYaz(ab, d, kayit(bitti));
  gunluk(ab, "korpus_sicak_parti", { dosya: d.yol, okunan: ist.okunan, sicak: ist.sicak, sicak_atlandi: ist.sicak_atlandi, sicak_hata: ist.sicak_hata, bitti });
  return { ...ist, durum: bitti ? "bitti" : "devam" };
}

// --- Workflow -------------------------------------------------------------------------------------------------

/** `korpusIceAktar`ın çalıştırma boyunca biriktirdiği sayaçlar (adım sonuçlarından; Workflow yeniden oynatmasında aynı sonuçlardan yeniden kurulur). */
type Sayaclar = { bekleme: number; sicak: number; sicak_atlandi: number; sicak_hata: number; sicak_parti: number };

/** Son durum: sıcağa alınamayan karar oranı `SICAK_HATA_ORANI_YUZDE`yi AŞARSA `tamam_uyarili` (içe aktarma bitmiştir ama sıcak kopya eksiktir; operatör `sicak_hata`ya bakar). */
export function sonDurum(c: Pick<Sayaclar, "sicak" | "sicak_atlandi" | "sicak_hata">): "tamam" | "tamam_uyarili" {
  const islenen = c.sicak + c.sicak_atlandi + c.sicak_hata;
  return c.sicak_hata * 100 > islenen * SICAK_HATA_ORANI_YUZDE ? "tamam_uyarili" : "tamam";
}

/**
 * Korpus içe aktarmasının gövdesi (Workflow `run`'ı bunu çağırır; testler sahte `ab` ve sahte `step` ile doğrudan çağırır). `step` dışında hiçbir yan etki yoktur: Workflow bir örneği
 * yeniden oynattığında (uyku sonrası vb.) gövde baştan koşar ve adımlar önbellekten döner; bu yüzden zaman (tek istisna `uyku.ts`), D1 ve R2 yalnız `step.do` içinde kullanılır.
 */
export async function korpusIceAktar(ab: ArsivBaglami, step: WorkflowStep, yuk: Yuk | null | undefined, bag: KorpusBagimliliklari = {}): Promise<KorpusSonucu> {
  const secilen = yukuCoz(yuk);
  const toplam = bosSonuc();
  const say: Sayaclar = { bekleme: 0, sicak: 0, sicak_atlandi: 0, sicak_hata: 0, sicak_parti: 0 };
  const agaclar = new Map<string, Record<string, DosyaAgaci> | null>();
  let dosyaSayisi = 0;
  let grupSayisi = 0;
  try {
    for (const d of secilen) {
      if (!agaclar.has(d.source)) {
        const yollar = secilen.filter((x) => x.source === d.source).map((x) => x.yol);
        agaclar.set(d.source, await step.do(`agac:${d.source}`, KISA, () => agacAdimi(ab, d.source, yollar)));
      }
      const agac = agaclar.get(d.source)?.[d.yol] ?? null;
      const acilis = await step.do(`altbilgi:${d.yol}`, ALTBILGI, () => altbilgiAdimi(ab, d, agac));
      if (!acilis.tamam) {
        for (const g of acilis.gruplar.slice(acilis.baslangic)) {
          for (let n = 0; ; n++) {
            const ad = `${d.yol}:${g.sira}:${n}`;
            const k = await step.do(`kota:${ad}`, KISA, () => kotaAdimi(ab, g));
            if (k.durdu !== undefined) throw new KorpusDurdu(k.durdu);
            if (!k.tamam) {
              say.bekleme++;
              await bekle(ab, step, ad, d.yol, g.sira, k.devam);
              continue;
            }
            const s = await step.do(`grup:${ad}`, GRUP, () => grupAdimi(ab, d, g, acilis.gruplar.length));
            if (s.durum === "tamam") {
              toplamaEkle(toplam, s);
              grupSayisi++;
              break;
            }
            if (s.neden !== "d1_yazilan_satir" || s.devam === null) throw new KorpusDurdu((s.neden ?? "r2_bayt") as KorpusDurdu["neden"]);
            say.bekleme++;
            await bekle(ab, step, `${ad}:grup`, d.yol, g.sira, s.devam);
          }
        }
        dosyaSayisi++;
      }
      // Soğuk gruplar bitti (bu çalıştırmada ya da önceki bir çalıştırmada): `aym_*` için sıcak kopya. İlerleme kalıcıdır; bitmişse tek bir okuma adımıdır.
      if (d.source.startsWith("aym_")) await sicakKopya(ab, step, d, bag, say);
    }
    const son = sonDurum(say);
    await step.do("durum:tamam", KISA, () =>
      durumYaz(ab, {
        durum: son,
        dosya: dosyaSayisi,
        grup: grupSayisi,
        satir: toplam.satir,
        kunye: toplam.kunye,
        atlanan_kimliksiz: toplam.atlanan.kimliksiz,
        atlanan_kaynak_uyumsuz: toplam.atlanan.kaynak_uyumsuz,
        atlanan_metinsiz: toplam.atlanan.metinsiz,
        atlanan_cok_buyuk: toplam.atlanan.cok_buyuk,
        sicak: say.sicak,
        sicak_atlandi: say.sicak_atlandi,
        sicak_hata: say.sicak_hata,
      }),
    );
  } catch (hata) {
    const neden = hata instanceof KorpusDurdu ? hata.neden : "hata";
    await step.do("durum:durdu", KISA, () => durumYaz(ab, { durum: `durdu:${neden}` }));
    if (hata instanceof KorpusDurdu) throw new NonRetryableError(hata.message);
    throw hata;
  }
  const { durum: _durum, neden: _neden, devam: _devam, ...sonuc } = toplam;
  return { ...sonuc, dosya: dosyaSayisi, grup: grupSayisi, bekleme: say.bekleme, sicak: say.sicak, sicak_atlandi: say.sicak_atlandi, sicak_hata: say.sicak_hata, sicak_parti: say.sicak_parti };
}

/**
 * Bir `aym_*` dosyasının sıcak kopyası: bitene dek ayrı, sınırlı adımlar (`sicak:<dosya>:<n>`). Kota durmasında (`d1_yazilan_satir`) bir sonraki dönem başına kadar uyunur ve iş KALICI
 * ilerlemeden sürer (soğuk gruplara ya da Hugging Face'e dönülmez); `sicak_tavan` beklemekle çözülmez: durur.
 */
async function sicakKopya(ab: ArsivBaglami, step: WorkflowStep, d: DosyaBilgisi, bag: KorpusBagimliliklari, say: Sayaclar): Promise<void> {
  for (let n = 0; ; n++) {
    const ad = `sicak:${d.yol}:${n}`;
    const s = await step.do(ad, SICAK, () => sicakPartiAdimi(ab, d, bag));
    say.sicak_parti++;
    say.sicak += s.sicak;
    say.sicak_atlandi += s.sicak_atlandi;
    say.sicak_hata += s.sicak_hata;
    if (s.durum === "bitti") return;
    if (s.durum === "devam") continue;
    if (s.neden !== "d1_yazilan_satir" || s.devam_zamani === null) throw new KorpusDurdu((s.neden ?? "sicak_tavan") as KorpusDurdu["neden"]);
    say.bekleme++;
    await bekle(ab, step, ad, d.yol, null, s.devam_zamani);
  }
}

/** Aylık D1 kotası dolduğunda: durumu yaz, sonra bir sonraki dönem başına kadar uyu. `grup`: soğuk satır grubunun sırası (sıcak kopyada `null`). */
async function bekle(ab: ArsivBaglami, step: WorkflowStep, ad: string, dosya: string, grup: number | null, devam: string | null): Promise<void> {
  if (devam === null) throw new NonRetryableError("kota_devam_zamani_yok");
  await step.do(`bekle-durum:${ad}`, KISA, () => durumYaz(ab, { durum: "beklemede:kota", dosya, grup, devam }));
  await devamaDekUyu(ab, step, `bekle:${ad}`, new Date(devam));
}

/**
 * Hugging Face korpusunu soğuk katmana aktarır. Tek seferliktir; kapıdan değil `wrangler workflows trigger korpus-aktar '{"dosyalar":[…]}'` ile başlatılır (docs/kurulum.md §D.4; yük `{ dosyalar?: string[] }`). `dosyalar` verilmezse 30 dosyanın hepsi
 * (KORPUS_DOSYALARI sırasıyla); verilirse yalnız o `yol`lar. Bitmiş dosya ve gruplar tekrar çalıştırmada atlanır.
 */
export class KorpusIceAktarma extends WorkflowEntrypoint<Env, Yuk> {
  async run(olay: WorkflowEvent<Yuk>, step: WorkflowStep): Promise<KorpusSonucu> {
    return await korpusIceAktar(arsivBaglami(this.env), step, olay.payload);
  }
}

