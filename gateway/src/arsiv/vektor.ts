// Vektör katmanı (Görev 5): parça vektörlerini üretir ve Vectorize'a yazar (`vektorle`), anlam aramasını yapar (`anlamAra`), vektörü bekleyen belgeleri sıralar (`vektorBekleyenler`).
//
// Atomiklik (spec §5.5): `belgeYaz` belgeyi `vektor_bekliyor` yazar; vektörler Vectorize'a yazılınca belge `tamam` olur. Vektör yazımı yarıda kalırsa belge `vektor_bekliyor` KALIR: FTS'te bulunur,
// anlam aramasında bulunmaz (`anlamAra` yalnız `tamam` belgeleri döndürür); gece Cron'u `vektorBekleyenler` ile onları yeniden dener. Vektör tavanı (`vektor_saklanan`) doluysa belge `yalniz_fts` olur.
//
// KOTA (kota.ts): `vektor_saklanan` STOK sayacıdır. `vektorle` belgenin kayıtlı vektör sayısına (`belge.vektor_sayisi`, migrations/arsiv_sicak/0002) göre YALNIZ NET artışı ayırır
// (yeniden dizinlemede aynı kimlikli vektörler yerinde değişir, artış yoktur). Sayaç Vectorize'daki GERÇEK vektör sayısını izler:
//   - Başarısız çağrı, ayırdığı miktarın yalnız KULLANILMAYAN kısmını iade eder: Vectorize'a yazılmış yeni vektörler (`yazilan - onceki`) kayıtlı kalır; kayıt (`vektor_sayisi = MAX(onceki, yazilan)`)
//     en iyi çabayla yazılır, yazılamazsa HİÇ iade edilmez (sayaç yüksek kalır: tavan aşılmaz; yeniden denemede aynı artış bir kez daha ayrılır, sayaç fazla sayılır ama asla eksik sayılmaz).
//   - Nihai durum güncellemesi `vektor_sayisi = ?onceki` koşullu (CAS): aynı belgeyi eşzamanlı işleyen iki çağrıdan yalnız biri kaydeder. Kaybeden artan vektör iadesini atlar ve kendi ayırdığını
//     YALNIZ kayıt zaten yazdığı kadarını (`yeni`) kapsıyorsa iade eder (tek atomik `UPDATE … SET vektor_sayisi = ?yeni WHERE vektor_sayisi < ?yeni`; `changes = 0` ⇒ kapsıyor ⇒ iade). Kayıt
//     YAZILDIYSA (kazanan daha azını kaydetmişti: örn. kısmi upsert sonrası) ya da bu güncelleme hata verdiyse iade YOKTUR: sayaç gerçeğin altına inmez (belirsizlikte iade edilmez).
//   - Belge küçüldüyse artan vektörler `deleteByIds` ile silinir ve SİLME BAŞARILI + kayıt güncellenmiş olduktan sonra tam bir kez iade edilir. Silme başarısızsa belge `vektor_bekliyor` KALIR
//     (`hata` döner, iade yok, kayıt değişmez): gece Cron'u yeniden dener, artan vektörler silinene dek belge `tamam` olmaz.
// `anlamAra` her çağrıda `vektor_sorgu_gunluk` ayırır.
//
// GÖMME KOTASI (son inceleme R1 M-1). `vektor_saklanan` yalnız SAKLANAN vektörü sınırlar; yeniden gömmede (içerik değişti, parça sayısı aynı/azaldı ⇒ `ek = 0`) hiçbir şey ayrılmaz, oysa Workers AI çağrısı yine de
// parça başına faturalanır. Bu yüzden Workers AI'a gitmeden ÖNCE gömülecek parça sayısı (`yeni`: ilk gömme de yeniden gömme de) `gomme_parca_aylik` akış sayacından ayrılır (tavan `GOMME_PARCA_TAVANI_AYLIK`). Sayaç dolunca:
// gömme HİÇ yapılmaz, stok için ayrılan miktar iade edilir (bir şey yazılmadı), belge `vektor_bekliyor` KALIR (`yalniz_fts` olmaz: kalıcı bir durum değildir, yeni dönemde gömülür; FTS'te bulunur, canlı kaynak etkilenmez)
// ve `"gomme_kotasi"` döner (çağıran yeniden DENEMEZ: dönem sonuna dek faydasız; gece Cron'u da sayaç doluyken kuyruğa atmaz, `kuyruk.ts`). Ayrılan miktar iade EDİLMEZ (akış kalemi sözleşmesi, `kota.ts`): gömme
// çağrısı düşse de Workers AI faturalamış olabilir, sayaç gerçeğin altında kalmaz. Sıra: önce stok (`kota`), sonra gömme (`gomme_kotasi`): stok dolu belge gömme sayacını harcamaz.
//
// BİLİNEN RİSK (kabul edilmiş, düzeltilmedi): BAYAT ANLIK GÖRÜNTÜ + KÜÇÜLEN YENİDEN YAZIM. Senaryo: (1) bir `vektorle` çağrısı belgeyi okur (örn. 8 parça, `onceki = 5`, artış 3'ü ayırır) ve gömmede beklerken;
// (2) belge 2 parçaya küçülecek biçimde yeniden yazılır ve ikinci bir `vektorle` çağrısı tamamlanır (2 vektör yazar, #2–#4'ü siler, CAS 5→2'yi kazanır, 3 iade eder); (3) ilk çağrı bayat
// anlık görüntüyle #0–#7'yi yazar, CAS'ı kaçırır ve (kayıt zaten `yeni`yi kapsadığından) kendi 3'ünü iade eder. SONUÇ: Vectorize'da #2–#7 YETİM vektör olarak kalır; `anlamAra` onları gizler (D1
// birleştirmesi: parçası olmayan/`tamam` olmayan isabet elenir) ama kimse silmez ve SAYAÇ BUNLARI EKSİK SAYAR (sayaç 2, gerçek 8). Kapatmak belge başına bir kilit/kira (yeni sütun) ya da stok
// sayacına tavansız ekleme (`kotaEkle` bunu bilerek yasaklar) gerektirir; üç koşulun aynı anda olması gerekir (yeniden yazımın belgeyi küçültmesi, çakışan ikinci çalışma, küçültenin önce bitmesi).
// Güvenlik ağı: Görev 14'teki mutabakat (`SUM(belge.vektor_sayisi)` ve `kota.vektor_saklanan` ile Vectorize `describe().vectorCount` karşılaştırması). Testle SABİTLENMEDİ (bilinen risk).
//
// YAZMA SINIRI. Vectorize dakikada ≈ 60 `upsert` çağrısından sonra hata veriyor (canlıda ölçüldü, 23 Aralık 2026; Cloudflare belgesinde yazmaz). Kuyruğa dönen belge yeniden gömülür (ücretli) ve dört teslimattan
// sonra DLQ'ya düşerdi; bu yüzden düşen yazma aynı çağrıda, üretilmiş gömmeyle yeniden denenir (`YAZMA_BEKLEMELERI_MS`). Sınır hatasının metni bilinmediğinden HER yazma hatası yeniden denenir; `upsert` aynı kimliklerle
// yinelenebilir. Beklerken ayrılan kota ayrılmış kalır, `yazilan` yalnız başarılı dilimle artar; belge o arada yeniden yazılır ya da başka bir çağrı kaydederse yukarıdaki CAS kuralı işler. Beklerken kesilen çağrının
// ayırması iade edilmez (sayaç yüksek kalır). Bekleme, yukarıdaki bilinen riskin penceresini belge başına en çok 75 sn uzatır. `deleteByIds` yeniden denenmez.
//
// Vektör kimliği `${belge_kimlik}#${sira}`; kimlik 64 baytı aşarsa `h~<sha256 hex ön eki>#${sira}` (belge kimliğinin tamamı metadata'da `belge_kimlik` olarak durur; `anlamAra` kimliği ayrıştırmaz,
// metadata'dan okur). Metadata: `tur`, `mahkeme_duzeyi` (yalnız karar), `yil`, `belge_kimlik`, `sira`. İlk üçü Vectorize'da dizinlidir (docs/kurulum.md §D), son ikisi dizinsizdir: dönüşte `returnMetadata: "all"`
// gerekir (bu yüzden `topK` ≤ 50).
//
// Günlük: yalnız kimlik, sayılar ve sabit adlar; metin, sorgu ve alıntı ASLA yazılmaz. Hata iletileri sabittir.

import { GERCEK_SAAT } from "../saat";
import { Sonuc } from "../tipler";
import { ayristir, kunyedenUri } from "../tr-uri";
import { gemmaBelgeMetni, gemmaSorguMetni, type ArsivBaglami } from "./baglam";
import { kotaAyir, kotaIade } from "./kota";
import { maskeleSorgu } from "./normal";
import { BELGE_PARCA_AZAMI, type ParcaTuru } from "./parcala";
import { ALINTI_AZAMI_KARAKTER, alintiYap, gunluk } from "./sicak-depo";
import { KORPUS_EMSAL_ONEKI } from "./soguk";
import type { ArsivIsabeti, KaynakKolu } from "./tipler";

/** Bir `upsert` çağrısındaki en çok vektör (Workers sınırı 1000; yük boyutu için yarısı). */
export const VEKTOR_UPSERT_PARTI = 500;
/**
 * Düşen `upsert`ten sonraki beklemeler (ms), yani en çok 4 deneme. Toplam 60 sn'dir: ilk hatadan son denemeye dek dakikalık sınır penceresi mutlaka döner.
 * Hak BELGE başınadır, dilimler paylaşır (dilim başına olsaydı 2000 parçalık belge tek başına 5 dakika beklerdi). EN KÖTÜ DURUM: belge 60 + 3 × 5 = 75 sn, 5 belgelik parti (`max_batch_size`; sırayla işlenir)
 * 5 × 75 sn = 6,25 dakika bekler. Tüketicinin duvar saati sınırı 15 dakikadır: gömme ve D1'e 8,75 dakika kalır. Bekleme işlemci süresi (sınır 30 sn) harcamaz.
 */
export const YAZMA_BEKLEMELERI_MS: readonly number[] = [10_000, 20_000, 30_000];
/** Her beklemeye eklenen rastgele payın üst sınırı (ms): aynı anda sınıra takılan tüketiciler birlikte dönmesin. Yalnız uzatır. */
export const YAZMA_BEKLEME_PAYI_MS = 5_000;
/** Bir `deleteByIds` çağrısındaki en çok kimlik. */
export const VEKTOR_SILME_PARTI = 500;
/** `anlamAra` `topK` üst sınırı: dizinsiz metadata (`belge_kimlik`, `sira`) için `returnMetadata: "all"`, kesin puan için `returnValues: true` gerekir ve Vectorize bu durumda en çok 50 sonuç verir. */
export const ANLAM_TOPK_AZAMI = 50;
/**
 * `anlamAra`nın alt skor eşiği (kesin kosinüs; karar ve mevzuat için aynı): skoru bundan düşük eşleşme atılır. Vectorize ne kadar uzak olursa olsun en yakın parçaları verir; eşik olmasa vektörü yazılmış birkaç karar her
 * aramada sonuç diye gelirdi. Eşiği geçen ilgisiz parça azalır ama bitmez (rastgele karar parçasında %4,5–9): yalnız anlamla gelen sonuç ayrıca bildirilir (`zarf.ts` `anlamBildirimi`).
 * Ölçüm: docs/olcum/2026-12-22-anlam-esigi.md. Gömme modeli ya da görev öneki değişirse yeniden ölçülür.
 */
export const ANLAM_ALT_ESIK = 0.75;
/** `vektorBekleyenler` tek çağrıda en çok kaç kimlik verir. */
export const BEKLEYEN_AZAMI = 1000;

// --- vektör kimliği ve metadata -------------------------------------------------------------------------

const ID_AZAMI_BAYT = 64;
const HASH_ONEKI = "h~";
const HASH_HEX_UZUNLUGU = 48; // 192 bit
/** Bir belgenin en büyük `sira` değerinin hane sayısı (parcala.ts `BELGE_PARCA_AZAMI`); düzen belge başına SABİTTİR (sınırda bir belgenin kimlikleri iki düzene bölünmez). */
const SIRA_HANE = String(BELGE_PARCA_AZAMI - 1).length;

const kodla = new TextEncoder();

/**
 * Belgenin vektör kimliği ön eki: belge kimliğinin kendisi (en kötü `sira` ile birlikte 64 bayta sığıyorsa) ya da kimliğin SHA-256 özetinin ilk 48 hex karakteri (`h~` önekli).
 * `h~` ile başlayan gerçek bir kimlik de özetlenir: iki düzenin kimlikleri çakışamaz.
 */
export async function vektorKimligiOnEki(belgeKimlik: string): Promise<string> {
  const bayt = kodla.encode(belgeKimlik);
  if (bayt.length + 1 + SIRA_HANE <= ID_AZAMI_BAYT && !belgeKimlik.startsWith(HASH_ONEKI)) return belgeKimlik;
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", bayt));
  const hex = Array.from(ozet, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${HASH_ONEKI}${hex.slice(0, HASH_HEX_UZUNLUGU)}`;
}

export const vektorKimligi = (onEk: string, sira: number): string => `${onEk}#${sira}`;

export type VektorMetadata = { tur: string; yil?: number; mahkeme_duzeyi?: string };
/** Adresi üretilemeyen kararın `mahkeme_duzeyi` değeri. Mahkemesi bilinmediğinden süzgeçli anlam araması onu her zaman getirir; çağıran künyesinden süzer. */
const ADRESSIZ = "adressiz";

const yilOku = (tarih: unknown): number | undefined => {
  if (typeof tarih !== "string") return undefined;
  const y = Number(tarih.slice(0, 4));
  return Number.isInteger(y) && y >= 1000 && y <= 9999 ? y : undefined;
};

/**
 * Vektör metadata'sının künyeden gelen kısmı. `yil`: karar tarihi / mevzuatın Resmî Gazete tarihi / RG kaleminin tarihi (yoksa alan YOKTUR). `mahkeme_duzeyi` yalnız kararda: künyeden
 * üretilen `tr://` adresinin mahkemesi (`yargitay | danistay | aym | yerel | istinaf`); adres üretilemiyorsa korpusun emsal kaydında `emsal`, öbürlerinde `adressiz`.
 */
export function vektorMetadata(tur: ParcaTuru, kunye: Sonuc | null): VektorMetadata {
  const meta: VektorMetadata = { tur };
  if (kunye === null) return meta;
  const yil = kunye.tip === "karar" ? yilOku(kunye.karar_tarihi) : kunye.tip === "mevzuat" ? yilOku(kunye.rg_tarihi) : kunye.tip === "rg" ? yilOku(kunye.tarih) : undefined;
  if (yil !== undefined) meta.yil = yil;
  if (kunye.tip === "karar") {
    const uri = kunyedenUri(kunye);
    const mahkeme = uri === null ? undefined : ayristir(uri)?.tur;
    meta.mahkeme_duzeyi = mahkeme ?? (kunye.kimlik.startsWith(KORPUS_EMSAL_ONEKI) ? "emsal" : ADRESSIZ);
  }
  return meta;
}

// --- vektörü bekleyenler --------------------------------------------------------------------------------

/**
 * `vektor_bekliyor` belgelerin kimlikleri, EN ESKİ yazılandan başlayarak (D1 `rowid` sırası = ekleme sırası). `yalniz_fts` belgeler (kota dolu ya da `vektorle: false`) döndürülmez.
 * @param sinir 1 ile `BEKLEYEN_AZAMI` arası (üstü kırpılır); tam sayı değilse `RangeError`.
 */
export async function vektorBekleyenler(ab: ArsivBaglami, sinir: number): Promise<string[]> {
  if (!Number.isSafeInteger(sinir)) throw new RangeError("vektor_bekleyen_siniri_gecersiz");
  if (sinir <= 0) return [];
  const satirlar = await ab.env.ARSIV_SICAK.prepare("SELECT kimlik FROM belge WHERE indeks_durumu = 'vektor_bekliyor' ORDER BY rowid LIMIT ?1").bind(Math.min(sinir, BEKLEYEN_AZAMI)).all<{ kimlik: string }>();
  return satirlar.results.map((s) => s.kimlik);
}

// --- vektörleme -----------------------------------------------------------------------------------------

type BelgeSatiri = { tur: ParcaTuru; kunye_json: string; indeks_durumu: string; vektor_sayisi: number; alinma_zamani: string; ham_sha256: string | null };

function kunyeOku(json: string): Sonuc | null {
  try {
    const k = Sonuc.safeParse(JSON.parse(json));
    return k.success ? k.data : null;
  } catch {
    return null;
  }
}

/** `vektorle_hata` günlüğünün `asama`sı: hata hangi adımda çıktı (`hazirlik`: belge ve parça okuması, kota ayırması; `kayit`: yazmadan sonraki D1 kaydı). */
export type VektorAsamasi = "hazirlik" | "gomme" | "yazma" | "kayit";

const HIZ_SINIRI_IZI = /\b429\b|\brate\b|rate[\s_-]?limit|too[\s_-]?many/i;
/** Hatanın günlüğe yazılabilen sabit adı. İletinin kendisi yazılmaz: belge metni taşıyabilir. */
function hataNedeni(e: unknown): "hiz_siniri" | "diger" {
  const ileti = (e as { message?: unknown } | null | undefined)?.message;
  return typeof ileti === "string" && HIZ_SINIRI_IZI.test(ileti) ? "hiz_siniri" : "diger";
}

/** `vektorle` sonucu (bkz. işlevin açıklaması). */
export type VektorSonucu = "tamam" | "kota" | "gomme_kotasi" | "hata";

/**
 * Bir belgenin parçalarını gömer ve Vectorize'a yazar (bkz. dosya başı).
 *   - `tamam`: vektörler yazıldı, belge `tamam` oldu (zaten `tamam` olan belge için de `tamam`, hiçbir şey yapılmaz).
 *   - `kota`: `vektor_saklanan` tavanı doldu; belge `yalniz_fts` oldu (FTS'te bulunur). Çağıran `sicak_tavan` uyarısını yazar.
 *   - `gomme_kotasi`: `gomme_parca_aylik` tavanı doldu (bkz. dosya başı); gömme yapılmadı, belge `vektor_bekliyor` KALDI (FTS'te bulunur), stok ayırması iade edildi. Çağıran yeniden denemez (dönem sonuna dek faydasız).
 *   - `hata`: belge yok, parçası yok, gömme/Vectorize/D1 hatası (Vectorize yazması önce yerinde yeniden denenir: çağrı 75 sn uzayabilir), artan vektörler silinemedi, belge işlem sırasında yeniden yazıldı ya da aynı belgeyi eşzamanlı işleyen başka bir çağrı önce kaydetti.
 *     Belge durumu `tamam` OLMAZ (`vektor_bekliyor` kalır); kota sayacı Vectorize'daki gerçek vektör sayısını izler (bkz. dosya başı); çağıran yeniden dener.
 * `vektor_bekliyor` ve `yalniz_fts` belgeler işlenir (açık çağrı niyettir: `yalniz_fts` belgeler yalnız çağıran isterse denenir).
 * `adim.asama`: işin geldiği adım; `hata` dönünce çağıran nerede düştüğünü buradan okur.
 */
export async function vektorle(ab: ArsivBaglami, belgeKimlik: string, adim: { asama: VektorAsamasi } = { asama: "hazirlik" }): Promise<VektorSonucu> {
  const db = ab.env.ARSIV_SICAK;
  let ayrilan = 0; // ayrılmış ve henüz kullanıma ya da iadeye bağlanmamış ek kota
  let onceki = 0; // belgenin okunduğu andaki kayıtlı vektör sayısı
  let yazilan = 0; // Vectorize'a BAŞARIYLA yazılmış (upsert dilimi tamamlanmış) vektör sayısı
  let kaydedildi = false; // nihai durum güncellemesi uygulandı (vektör sayısı kalıcı)
  let yazmaYeniden = 0; // Vectorize yazmasının yeniden deneme sayısı (belgenin bütün dilimleri için)
  try {
    const belge = await db
      .prepare("SELECT tur, kunye_json, indeks_durumu, vektor_sayisi, alinma_zamani, ham_sha256 FROM belge WHERE kimlik = ?1")
      .bind(belgeKimlik)
      .first<BelgeSatiri>();
    if (belge === null) {
      gunluk(ab, "vektorle_belge_yok", { kimlik: belgeKimlik });
      return "hata";
    }
    if (belge.indeks_durumu === "tamam") return "tamam";
    const parcalar = (await db.prepare("SELECT sira, ham FROM parca WHERE belge_kimlik = ?1 ORDER BY sira").bind(belgeKimlik).all<{ sira: number; ham: string }>()).results;
    if (parcalar.length === 0) {
      gunluk(ab, "vektorle_parca_yok", { kimlik: belgeKimlik });
      return "hata";
    }
    onceki = belge.vektor_sayisi;
    const yeni = parcalar.length;

    // Yalnız NET artış ayrılır: ilk `onceki` kimlik yerinde değişir.
    const ek = Math.max(0, yeni - onceki);
    if (ek > 0) {
      if (!(await kotaAyir(db, "vektor_saklanan", ek, ab.saat()))) {
        await db.prepare("UPDATE belge SET indeks_durumu = 'yalniz_fts' WHERE kimlik = ?1 AND indeks_durumu <> 'yalniz_fts'").bind(belgeKimlik).run();
        gunluk(ab, "vektorle_kota", { kimlik: belgeKimlik, parca: yeni, uyari: "sicak_tavan" });
        return "kota";
      }
      ayrilan = ek;
    }

    // Gömme (Workers AI) parça başına faturalanır: gönderilecek parça sayısı ayrılamazsa çağrı YAPILMAZ. Ek (`ek > 0`) ayrılmış olsa bile yazılacak bir şey yok: stok ayırması iade edilir.
    if (!(await kotaAyir(db, "gomme_parca_aylik", yeni, ab.saat()))) {
      const iade = ayrilan;
      ayrilan = 0;
      if (iade > 0) await iadeEt(ab, belgeKimlik, iade);
      gunluk(ab, "vektorle_gomme_kotasi", { kimlik: belgeKimlik, parca: yeni });
      return "gomme_kotasi";
    }

    adim.asama = "gomme";
    const vektorler = await ab.embed(parcalar.map((p) => gemmaBelgeMetni(p.ham)));
    if (vektorler.length !== yeni) throw new Error("embed_sayisi_uyumsuz");
    const onEk = await vektorKimligiOnEki(belgeKimlik);
    const ortak = vektorMetadata(belge.tur, kunyeOku(belge.kunye_json));
    adim.asama = "yazma";
    for (let i = 0; i < yeni; i += VEKTOR_UPSERT_PARTI) {
      const dilim = parcalar.slice(i, i + VEKTOR_UPSERT_PARTI);
      const kayitlar = dilim.map((p, j) => ({ id: vektorKimligi(onEk, p.sira), values: vektorler[i + j]!, metadata: { ...ortak, belge_kimlik: belgeKimlik, sira: p.sira } }));
      // `upsert` yalnız `{ mutationId }` döner: yazılan sayı kendi girdilerimizdir, sonuçtan hiçbir alan okunmaz. Hata fırlatan dilim YAZILMAMIŞ sayılır.
      for (;;) {
        try {
          await ab.vektor.upsert(kayitlar);
          break;
        } catch (e) {
          const bekleme = YAZMA_BEKLEMELERI_MS[yazmaYeniden];
          if (bekleme === undefined) throw e;
          yazmaYeniden++;
          await (ab.bekle ?? GERCEK_SAAT.bekle)(bekleme + Math.random() * YAZMA_BEKLEME_PAYI_MS);
          // Beklerken belge yeniden yazıldıysa eldeki vektörler eskidir; yenisi vektörlenmiş de olabilir, ezilmez.
          const ayni = await db.prepare("SELECT 1 FROM belge WHERE kimlik = ?1 AND alinma_zamani = ?2 AND ham_sha256 IS ?3").bind(belgeKimlik, belge.alinma_zamani, belge.ham_sha256).first();
          if (ayni === null) throw e;
        }
      }
      yazilan += dilim.length;
    }
    adim.asama = "kayit";

    // Belge küçüldüyse artan vektörleri sil. Silme başarısızsa belge `tamam` OLMAZ: artan vektörler kayıtlı kalır (sayaçta sayılır; sorguda D1 birleştirmesi onları eler) ve gece Cron'u yeniden dener.
    // Bu noktada `ayrilan` 0'dır (küçülen belgede net artış yoktur): iade edilecek bir şey, değiştirilecek bir kayıt yok.
    let silindi = false;
    if (onceki > yeni) {
      try {
        const fazla = Array.from({ length: onceki - yeni }, (_, i) => vektorKimligi(onEk, yeni + i));
        for (let i = 0; i < fazla.length; i += VEKTOR_SILME_PARTI) await ab.vektor.deleteByIds(fazla.slice(i, i + VEKTOR_SILME_PARTI));
        silindi = true;
      } catch {
        gunluk(ab, "vektorle_fazla_vektor_silinemedi", { kimlik: belgeKimlik, adet: onceki - yeni });
        return "hata";
      }
    }

    // Nihai kayıt, `vektor_sayisi` DEĞİŞMEDİYSE uygulanır (CAS): aynı belgeyi eşzamanlı işleyen çağrı önce kaydettiyse bu çağrı hiçbir şeyi ezmez.
    // Belge işlem sırasında YENİDEN YAZILDIYSA (zaman ya da ham özet değişti) parçalar eskidir: vektör sayısı yine de kaydedilir (yazıldılar), durum `tamam` OLMAZ.
    const guncel = await db
      .prepare(
        `UPDATE belge SET vektor_sayisi = ?2,
           indeks_durumu = CASE WHEN alinma_zamani = ?3 AND ham_sha256 IS ?4 THEN 'tamam' ELSE indeks_durumu END
         WHERE kimlik = ?1 AND vektor_sayisi = ?5 RETURNING indeks_durumu`,
      )
      .bind(belgeKimlik, yeni, belge.alinma_zamani, belge.ham_sha256, onceki)
      .first<{ indeks_durumu: string }>();
    if (guncel === null) {
      // Eşzamanlı çağrı önce kaydetti (ya da belge silindi). Vektörleri biz de yazdık (aynı kimlikler), ama kazanan daha AZINI kaydetmiş olabilir (örn. kısmi upsert sonrası kayıt `yazilan`dır):
      // ayırdığımız miktarı yalnız kayıt `yeni` kadarını ZATEN kapsıyorsa iade ederiz. Tek atomik güncelleme: `changes = 0` ⇒ kayıt kapsıyor ⇒ iade; `changes = 1` ⇒ kaydı BİZ tamamladık, ayırdığımız
      // artık gerçek kullanımdır ⇒ iade yok. Güncelleme hata verirse de iade yok (belirsizlikte iade edilmez). Artan vektörlerin (varsa) iadesi kazananındır.
      let iade = 0;
      try {
        const kayit = await db.prepare("UPDATE belge SET vektor_sayisi = ?2 WHERE kimlik = ?1 AND vektor_sayisi < ?2").bind(belgeKimlik, yeni).run();
        if ((kayit.meta?.changes ?? 0) === 0) iade = ayrilan;
      } catch {
        gunluk(ab, "vektorle_kayit_hata", { kimlik: belgeKimlik, yazilan: yeni });
      }
      gunluk(ab, "vektorle_cakisma", { kimlik: belgeKimlik, ayrilan, iade });
      ayrilan = 0;
      if (iade > 0) await iadeEt(ab, belgeKimlik, iade);
      return "hata";
    }
    kaydedildi = true;
    ayrilan = 0; // vektörler yazıldı ve kaydedildi: ayrılan miktar artık gerçek kullanımdır
    if (silindi) await iadeEt(ab, belgeKimlik, onceki - yeni); // silme başarılı VE kayıt güncellendi: tam bir kez iade
    if (guncel.indeks_durumu !== "tamam") {
      gunluk(ab, "vektorle_belge_degisti", { kimlik: belgeKimlik });
      return "hata";
    }
    gunluk(ab, "vektorlendi", { kimlik: belgeKimlik, vektor: yeni, onceki, silinen: silindi ? onceki - yeni : 0, yazma_yeniden: yazmaYeniden });
    return "tamam";
  } catch (e) {
    // Hata iletisi günlüğe yazılmaz (gömme/Vectorize hata gövdeleri metin taşıyabilir): yalnız adım ve sabit neden.
    gunluk(ab, "vektorle_hata", { kimlik: belgeKimlik, ayrilan, yazilan, ...adim, neden: hataNedeni(e), yazma_yeniden: yazmaYeniden });
    // Vectorize'a yazılmış YENİ vektörler (`yazilan - onceki`) gerçek kullanımdır: önce kaydedilir, sonra yalnız kullanılmayan kısım iade edilir. Kayıt yazılamazsa hiçbir şey iade edilmez
    // (sayaç yüksek kalır, asla eksik kalmaz).
    const yeniVektor = Math.max(0, yazilan - onceki);
    let iade = ayrilan;
    if (yeniVektor > 0 && !kaydedildi) {
      try {
        await db.prepare("UPDATE belge SET vektor_sayisi = MAX(vektor_sayisi, ?2) WHERE kimlik = ?1").bind(belgeKimlik, yazilan).run();
        iade = Math.max(0, ayrilan - yeniVektor);
      } catch {
        gunluk(ab, "vektorle_kayit_hata", { kimlik: belgeKimlik, yazilan });
        iade = 0;
      }
    }
    if (iade > 0) await iadeEt(ab, belgeKimlik, iade);
    return "hata";
  }
}

/** `vektor_saklanan` iadesi; başarısızsa yalnız günlüğe yazılır (sayaç yüksek kalır, tavan aşılmaz). */
async function iadeEt(ab: ArsivBaglami, belgeKimlik: string, adet: number): Promise<void> {
  try {
    await kotaIade(ab.env.ARSIV_SICAK, "vektor_saklanan", adet);
  } catch {
    gunluk(ab, "vektorle_iade_hata", { kimlik: belgeKimlik, adet });
  }
}

// --- anlam araması --------------------------------------------------------------------------------------

/**
 * `anlamAra` hatası: `asama` hangi aşamanın düştüğünü söyler (çağıran uyarı adını buradan türetir: `arsiv_kolu_hata/<asama>`).
 * `kota`: günlük Vectorize sorgu tavanı doldu (gömme ve sorgu YAPILMADI); `embed`: gömme başarısız; `vektor`: Vectorize sorgusu başarısız; `d1`: kota sayacı ya da D1 birleştirmesi başarısız.
 * Ileti sabittir; sorguyu ya da hata gövdesini taşımaz.
 */
export class AnlamAramaHatasi extends Error {
  readonly asama: "kota" | "embed" | "vektor" | "d1";
  constructor(asama: AnlamAramaHatasi["asama"]) {
    super(`anlam_ara_${asama}`);
    this.name = "AnlamAramaHatasi";
    this.asama = asama;
  }
}

const TURLER: ReadonlySet<string> = new Set(["mevzuat", "karar", "rg"]);

type MetadataDegeri = { belge_kimlik?: unknown; sira?: unknown };

/**
 * Anlam (vektör) araması: sorguyu gömer, Vectorize'ı sorgular, bulunan parçaları D1'den tamamlar. Sonuçlar Vectorize skoruna (kosinüs; yüksek = yakın) göre sıralıdır; her öğe bir PARÇADIR
 * (belge düzeyine indirme çağıranın işidir, `rrf`). Yalnız `indeks_durumu = 'tamam'` belgelerin ve D1'de hâlâ var olan parçaların isabetleri döner (yarım ya da artık vektörler elenir).
 * `mahkemeler` (karar aramasında; `tr://<mahkeme>/…` adresindeki ad ya da `emsal`): Vectorize `mahkeme_duzeyi` metadata'sıyla (`vektorMetadata`) topK'dan ÖNCE süzer. Mahkemesi bilinmeyen karar (`adressiz`) her zaman gelir,
 * çağıran onu künyesinden süzer.
 * Skoru `ANLAM_ALT_ESIK`ten düşük eşleşme atılır (günlükte `elenen`).
 * `topK` 1..`ANLAM_TOPK_AZAMI` arasına kırpılır. Boş sorgu `[]` verir (kota harcanmaz). Sorgu, gömülmeden önce belge metninin kurallarına ek olarak öbekli kimlik ve ön eksiz cep yazımları da MASKELENİR (`maskeleSorgu`): ham kimlik/IBAN/kart numarası Workers AI'a gitmez.
 * @throws AnlamAramaHatasi `kota` | `embed` | `vektor` | `d1` (bkz. sınıf). Geçersiz `tur` için `RangeError`.
 */
export async function anlamAra(ab: ArsivBaglami, sorgu: string, filtre: { tur?: "mevzuat" | "karar" | "rg"; mahkemeler?: readonly string[] }, topK: number): Promise<ArsivIsabeti[]> {
  const kirpilmis = typeof sorgu === "string" ? sorgu.trim() : "";
  if (kirpilmis === "") return [];
  const tur = filtre?.tur;
  if (tur !== undefined && !TURLER.has(tur)) throw new RangeError("anlam_ara_tur_gecersiz");
  const k = Number.isFinite(topK) ? Math.min(Math.max(Math.trunc(topK), 1), ANLAM_TOPK_AZAMI) : 10;
  const db = ab.env.ARSIV_SICAK;

  // 1) Günlük sorgu tavanı (dolunca gömme ve sorgu hiç yapılmaz).
  let ayrildi: boolean;
  try {
    ayrildi = await kotaAyir(db, "vektor_sorgu_gunluk", 1, ab.saat());
  } catch {
    throw new AnlamAramaHatasi("d1");
  }
  if (!ayrildi) throw new AnlamAramaHatasi("kota");

  // 2) Gömme (sorgu öneki çağıranda: `embed` metni olduğu gibi gönderir). Sorgu Workers AI'a gitmeden MASKELENİR (TCKN/IBAN/kart/telefon...): belge metni de maskeli gömüldüğünden eşleşme bozulmaz.
  let vektor: number[];
  try {
    const v = (await ab.embed([gemmaSorguMetni(maskeleSorgu(kirpilmis))]))[0];
    if (v === undefined) throw new Error("embed_bos");
    vektor = v;
  } catch {
    throw new AnlamAramaHatasi("embed");
  }

  // 3) Vectorize. `returnValues` yalnız puan içindir: onsuz puan yaklaşıktır, büyük dizinde kosinüsün belirgin altına düşer ve eşik doğru sonucu elerdi. Dönen vektörler kullanılmaz, burada bırakılır.
  const mahkemeler = filtre?.mahkemeler;
  const filter: VectorizeVectorMetadataFilter = { ...(tur === undefined ? {} : { tur: { $eq: tur } }), ...(mahkemeler === undefined ? {} : { mahkeme_duzeyi: { $in: [...mahkemeler, ADRESSIZ] } }) };
  let eslesmeler: Array<Pick<VectorizeMatch, "score" | "metadata">>;
  try {
    const sonuc = await ab.vektor.query(vektor, { topK: k, returnValues: true, returnMetadata: "all", ...(Object.keys(filter).length === 0 ? {} : { filter }) });
    eslesmeler = sonuc.matches.map(({ score, metadata }) => ({ score, metadata }));
  } catch {
    throw new AnlamAramaHatasi("vektor");
  }
  const adaylar: Array<{ kimlik: string; sira: number; skor: number }> = [];
  let elenen = 0;
  for (const m of eslesmeler) {
    const meta = (m.metadata ?? {}) as MetadataDegeri;
    if (typeof meta.belge_kimlik === "string" && meta.belge_kimlik !== "" && typeof meta.sira === "number" && Number.isInteger(meta.sira) && meta.sira >= 0 && Number.isFinite(m.score)) {
      if (m.score < ANLAM_ALT_ESIK) elenen++;
      else adaylar.push({ kimlik: meta.belge_kimlik, sira: meta.sira, skor: m.score });
    }
  }
  if (adaylar.length === 0) {
    gunluk(ab, "anlam_ara", { eslesme: eslesmeler.length, elenen, isabet: 0, tur: tur ?? null });
    return [];
  }

  // 4) D1 birleştirmesi: parça var mı, belge `tamam` mı; alıntıyı ve madde numarasını al. Çift (kimlik, sira) tek JSON parametresidir (D1: sorgu başına ≤ 100 bağlı parametre).
  let satirlar: Array<{ belge_kimlik: string; sira: number; madde_no: string | null; ham: string; kaynak_kolu: KaynakKolu }>;
  try {
    satirlar = (
      await db
        .prepare(
          `SELECT p.belge_kimlik AS belge_kimlik, p.sira AS sira, p.madde_no AS madde_no, substr(p.ham, 1, ?2) AS ham, b.kaynak_kolu AS kaynak_kolu
           FROM json_each(?1) j
           JOIN parca p ON p.belge_kimlik = json_extract(j.value, '$[0]') AND p.sira = json_extract(j.value, '$[1]')
           JOIN belge b ON b.kimlik = p.belge_kimlik
           WHERE b.indeks_durumu = 'tamam' AND (?3 IS NULL OR b.tur = ?3)`,
        )
        .bind(JSON.stringify(adaylar.map((a) => [a.kimlik, a.sira])), 2 * ALINTI_AZAMI_KARAKTER, tur ?? null)
        .all<{ belge_kimlik: string; sira: number; madde_no: string | null; ham: string; kaynak_kolu: KaynakKolu }>()
    ).results;
  } catch {
    throw new AnlamAramaHatasi("d1");
  }
  const harita = new Map(satirlar.map((s) => [`${s.belge_kimlik}\u0000${s.sira}`, s]));
  const isabetler: ArsivIsabeti[] = [];
  for (const a of adaylar) {
    const s = harita.get(`${a.kimlik}\u0000${a.sira}`);
    if (s !== undefined) isabetler.push({ belge_kimlik: a.kimlik, skor: a.skor, kaynak_kolu: s.kaynak_kolu, parca_sira: a.sira, madde_no: s.madde_no, alinti: alintiYap(s.ham) });
  }
  gunluk(ab, "anlam_ara", { eslesme: eslesmeler.length, elenen, isabet: isabetler.length, tur: tur ?? null });
  return isabetler;
}
