// Harcama tavanı sayaçları (Görev 4; spec §8.1 "Kod tarafı"). Cloudflare D1, Vectorize, R2 ve Queues için kullanımı DURDURAN bir harcama sınırı sunmaz (yalnız e-posta uyarısı);
// bu yüzden durdurma işini uygulama yapar: ücretli bir işten ÖNCE `kotaAyir` ile miktar ayrılır, `false` dönerse iş yapılmaz.
//
// Sayaçlar `arsiv_sicak` D1'indeki `kota` tablosundadır (migrations/arsiv_sicak/0001_baslangic.sql: `kalem`, `donem_bas`, `kullanilan`). Satır ilk kullanımda oluşur.
// TAVAN D1'de DEĞİL, kodda durur (`KOTA_TAVANLARI` ← tipler.ts): hem `kotaAyir` hem `kotaDurumu` her çağrıda koddaki değeri kullanır, bu yüzden bir sabit değişince
// mevcut satırlar da yeni tavanla çalışır ve eskimiş bir tavan hiçbir yerde saklanmaz.
//
// İki cins sayaç vardır:
//   - AKIŞ (dönemli): `d1_yazilan_satir`, `d1_okunan_satir`, `gomme_parca_aylik` ve `vektor_sorgu_gunluk`. Dönem değişince sayaç sıfırlanır.
//       · `vektor_sorgu_gunluk` günlüktür: UTC gece yarısı sıfırlanır.
//       · `d1_yazilan_satir`, `d1_okunan_satir` ve `gomme_parca_aylik` fatura dönemine bağlıdır: `KOTA_DONEM_GUNU` (18) günü 00:00 UTC'de sıfırlanır (abonelik fatura günüyle hizalı).
//         `d1_okunan_satir` (son inceleme R1 I-1) FTS/soğuk künye/sayım gibi büyük okumaların `meta.rows_read` toplamıdır: ön ayırma + gerçekle uzlaştırma (`okuma-kotasi.ts`).
//         `gomme_parca_aylik` (son inceleme R1 M-1) Workers AI'a gönderilen parça sayısıdır (ilk gömme ve yeniden gömme; `vektor.ts` `vektorle`): gömmeden ÖNCE ayrılır, çağrı düşse de iade edilmez.
//     Sıfırlama tembeldir: dönem değiştikten sonraki ilk `kotaAyir` çağrısı satırı yeni döneme alır.
//   - STOK (kalıcı): `vektor_saklanan` ve `r2_bayt` o an SAKLANAN miktardır. Hiçbir zaman sıfırlanmaz (fatura gününde de); silinen şeyin yeri `kotaIade` ile geri verilir.
//
// Atomiklik: ayırma TEK bir koşullu `UPDATE … WHERE kullanilan + ? <= tavan` ile yapılır; D1 her veritabanında yazmaları sıraya dizdiği için eşzamanlı çağrılar
// tavanı aşamaz. `kotaAyir` en çok 3 deyimlik tek bir `batch` çağrısıdır; kararlı durumda (satır var, dönem güncel) yalnız `UPDATE` bir satır yazar.
// `kotaEkle`: çoktan yapılmış harcamayı (örn. D1'in gerçek `rows_written`ı ayrılan tahmini aştı) tavana bakmadan AKIŞ sayacına ekler; stok kalemlerinde `RangeError`. `kota` tablosuna yalnız bu dosya yazar.

import {
  D1_OKUMA_TAVANI_AYLIK,
  D1_YAZMA_TAVANI_AYLIK,
  GOMME_PARCA_TAVANI_AYLIK,
  KOTA_DONEM_GUNU,
  R2_BAYT_TAVANI,
  VEKTOR_SORGU_TAVANI_GUNLUK,
  VEKTOR_TAVANI,
} from "./tipler";

export const KOTA_KALEMLERI = ["vektor_saklanan", "d1_yazilan_satir", "vektor_sorgu_gunluk", "r2_bayt", "d1_okunan_satir", "gomme_parca_aylik"] as const;
export type KotaKalemi = (typeof KOTA_KALEMLERI)[number];

/** Hiç sıfırlanmayan (stok) kalemler: `kotaIade` yalnız bunlara uygulanır. */
export type StokKalemi = "vektor_saklanan" | "r2_bayt";
/** Dönem değişince sıfırlanan (akış) kalemler. */
export type AkisKalemi = Exclude<KotaKalemi, StokKalemi>;

/**
 * Kalem başına tavan. Gerçek kaynak tipler.ts sabitleridir; `kotaAyir` ve `kotaDurumu` bu tabloyu HER çağrıda okur (D1'e kopyalanmaz).
 * Donmuştur: çalışma zamanında hiçbir kod değiştiremez. Testler bunun yerine `kotaAyir`/`kotaDurumu`'nun isteğe bağlı `tavanlar` parametresini kullanır.
 */
export const KOTA_TAVANLARI: Readonly<Record<KotaKalemi, number>> = Object.freeze({
  vektor_saklanan: VEKTOR_TAVANI,
  d1_yazilan_satir: D1_YAZMA_TAVANI_AYLIK,
  vektor_sorgu_gunluk: VEKTOR_SORGU_TAVANI_GUNLUK,
  r2_bayt: R2_BAYT_TAVANI,
  d1_okunan_satir: D1_OKUMA_TAVANI_AYLIK,
  gomme_parca_aylik: GOMME_PARCA_TAVANI_AYLIK,
});

/**
 * `KOTA_TAVANLARI`'nın üzerine yazılan kalemler. Üretimde tek kullanan toplu içe aktarmadır (`korpus.ts`): ortak `d1_yazilan_satir` sayacına koddaki tavandan DÜŞÜK bir alt tavanla bakar
 * (`KORPUS_YAZMA_TAVANI`). Testler bir sabitin değiştiğini ya da küçük bir tavanı benzetir.
 */
export type TavanGecersiz = Partial<Readonly<Record<KotaKalemi, number>>>;

function etkinTavan(kalem: KotaKalemi, gecersiz: TavanGecersiz | undefined): number {
  const tavan = gecersiz?.[kalem] ?? KOTA_TAVANLARI[kalem];
  if (!Number.isSafeInteger(tavan) || tavan < 0) throw new RangeError("kota_tavani_gecersiz");
  return tavan;
}

/** Dönem türü: `gunluk` UTC gece yarısı, `fatura` her ayın `KOTA_DONEM_GUNU`. günü 00:00 UTC, `kalici` hiç sıfırlanmaz (stok). */
const DONEMLER: Readonly<Record<KotaKalemi, "gunluk" | "fatura" | "kalici">> = {
  vektor_saklanan: "kalici",
  d1_yazilan_satir: "fatura",
  vektor_sorgu_gunluk: "gunluk",
  r2_bayt: "kalici",
  d1_okunan_satir: "fatura",
  gomme_parca_aylik: "fatura",
};

/** Stok kalemlerinin `donem_bas` değeri: "başlangıçtan beri". Hiçbir gerçek dönem bundan eski olamaz, bu yüzden sıfırlama hiç tetiklenmez. */
export const KALICI_DONEM_BASI = "1970-01-01T00:00:00.000Z";

export type KotaDurumu = { kullanilan: number; tavan: number; donem_bas: string };

function gecerliZaman(simdi: Date): number {
  const t = simdi instanceof Date ? simdi.getTime() : Number.NaN;
  if (!Number.isFinite(t)) throw new RangeError("kota_zamani_gecersiz");
  return t;
}

function gecerliMiktar(miktar: number): void {
  if (!Number.isSafeInteger(miktar) || miktar < 0) throw new RangeError("kota_miktari_gecersiz");
}

/** `simdi`'nin içinde bulunduğu dönemin başlangıcı (UTC). Yalnız akış kalemleri için. */
function donemBaslangici(kalem: AkisKalemi, simdi: Date): Date {
  const t = new Date(gecerliZaman(simdi));
  const y = t.getUTCFullYear();
  const a = t.getUTCMonth();
  if (DONEMLER[kalem] === "gunluk") return new Date(Date.UTC(y, a, t.getUTCDate()));
  // Bu ayın dönem günü geçtiyse bu ayın, geçmediyse önceki ayın 18'i (Date.UTC ay -1'i önceki yıla taşır).
  return new Date(Date.UTC(y, t.getUTCDate() >= KOTA_DONEM_GUNU ? a : a - 1, KOTA_DONEM_GUNU));
}

/**
 * `kalem` için `simdi`'nin dönem başı, `kota.donem_bas` biçiminde (UTC ISO 8601, sabit genişlik: metin sıralaması zaman sıralamasıdır).
 * Stok kalemleri için `simdi` ne olursa olsun `KALICI_DONEM_BASI` (geçersiz `simdi` yine de `RangeError`).
 */
export function donemBasi(kalem: KotaKalemi, simdi: Date): string {
  gecerliZaman(simdi);
  return DONEMLER[kalem] === "kalici" ? KALICI_DONEM_BASI : donemBaslangici(kalem as AkisKalemi, simdi).toISOString();
}

/** `simdi`'den sonraki ilk dönem başı (sayaç bu andan önce dolarsa işin bekleyeceği an; Görev 8 `sleep` için). Stok kalemlerinin sonraki dönemi yoktur: tipi izin vermez. */
export function sonrakiDonemBasi(kalem: AkisKalemi, simdi: Date): Date {
  const bas = donemBaslangici(kalem, simdi);
  if (DONEMLER[kalem] === "gunluk") return new Date(Date.UTC(bas.getUTCFullYear(), bas.getUTCMonth(), bas.getUTCDate() + 1));
  return new Date(Date.UTC(bas.getUTCFullYear(), bas.getUTCMonth() + 1, KOTA_DONEM_GUNU));
}

/**
 * `miktar` birimi `kalem` sayacından AYIRIR. Sayaç + miktar koddaki tavanı (`KOTA_TAVANLARI`) aşmıyorsa ayırır ve `true`, aşıyorsa hiçbir şey değiştirmeden `false` döner
 * (çağıran işi YAPMAZ). Akış kaleminde dönem değişmişse sayaç önce sıfırlanır; stok kaleminde hiç sıfırlanmaz. `miktar` negatif olmayan tam sayı olmalıdır
 * (yoksa `RangeError`: negatif miktar tavanı delerdi). Ayrılan miktar kendiliğinden iade edilmez: iş sonradan başarısız olursa akış kaleminde o dönem için harcanmış sayılır
 * (tavan daha erken dolar, hiçbir zaman aşılmaz); stok kaleminde yer yalnızca `kotaIade` ile açılır.
 *
 * `simdi` DAİMA `ab.saat()` olmalıdır (ya da testte açıkça verilen sabit bir an): çağıranın verdiği, gelecekteki bir zaman sayacı erken ileri alır ve sonraki gerçek çağrılar
 * için dönemi "geçmiş" bırakır. Dönem sınırına denk gelen çağrı (isolate saatleri milisaniyeler farklı olabilir) yeni dönemde sayılır; geriye giden saat sayacı sıfırlamaz.
 * `tavanlar`: bu çağrının tavanı (bkz. `TavanGecersiz`); verilmezse koddaki tavan.
 */
export async function kotaAyir(db: D1Database, kalem: KotaKalemi, miktar: number, simdi: Date, tavanlar?: TavanGecersiz): Promise<boolean> {
  gecerliMiktar(miktar);
  const tavan = etkinTavan(kalem, tavanlar);
  const donem = donemBasi(kalem, simdi);
  const sonuc = await db.batch([
    // 1) Satır yoksa oluştur (kararlı durumda hiçbir şey yazmaz).
    db.prepare("INSERT OR IGNORE INTO kota (kalem, donem_bas, kullanilan) VALUES (?1, ?2, 0)").bind(kalem, donem),
    // 2) Dönem değiştiyse yeni döneme al ve sıfırla (güncel dönemde hiçbir şey yazmaz; geriye gitmez; stok kalemlerinde hiç tetiklenmez).
    db.prepare("UPDATE kota SET donem_bas = ?2, kullanilan = 0 WHERE kalem = ?1 AND donem_bas < ?2").bind(kalem, donem),
    // 3) Asıl ayırma: tek atomik koşullu güncelleme; tavan koddan gelir.
    db.prepare("UPDATE kota SET kullanilan = kullanilan + ?1 WHERE kalem = ?2 AND kullanilan + ?1 <= ?3").bind(miktar, kalem, tavan),
  ]);
  return (sonuc[2]?.meta.changes ?? 0) === 1;
}

/**
 * `miktar` birimi AKIŞ sayacına, tavana BAKMADAN ekler (`kotaAyir`'in tersi: reddetmez). Tek kullanım yeri: ÇOKTAN YAPILMIŞ ve geri alınamaz bir harcamayı kaydetmek (örn. D1'in
 * `meta.rows_written` değeri ayırılan tahmini aştı: yazılmış satır yazılmamış olmaz). Sayaç tavanı aşabilir; sonraki `kotaAyir` çağrıları dönem sonuna dek reddedilir (harcama sınırı korunur).
 * Yalnız AKIŞ kalemleri için (`d1_yazilan_satir`, `d1_okunan_satir`, `gomme_parca_aylik`, `vektor_sorgu_gunluk`; izin listesi): STOK kalemleri (`vektor_saklanan`, `r2_bayt`) ve bilinmeyen her ad `RangeError` verir (stok, ayırma olmadan tavanın üstüne çıkarılamaz;
 * stok artışı her zaman `kotaAyir` ile ayrılır). Dönem davranışı `kotaAyir`'inkiyle aynıdır: satır yoksa oluşur, dönemi geçmişse önce yeni döneme alınıp sıfırlanır, sonra eklenir
 * (eski dönemin sayacına yazılmaz); saat geriye giderse dönem geri alınmaz. Tek `batch` (en çok 3 deyim; kararlı durumda yalnız artırma satır yazar). `miktar` negatif olmayan tam sayı olmalıdır.
 */
export async function kotaEkle(db: D1Database, kalem: AkisKalemi, miktar: number, simdi: Date): Promise<void> {
  gecerliMiktar(miktar);
  // İZİN LİSTESİ: yalnız dönemli (akış) kalemler geçer; stok kalemi de, bilinmeyen/yanlış tipli bir ad da `RangeError` verir (tür sistemini aşan çağıranda sessizce yeni satır açılmaz).
  const tur: unknown = typeof kalem === "string" && Object.hasOwn(DONEMLER, kalem) ? DONEMLER[kalem] : undefined;
  if (tur !== "gunluk" && tur !== "fatura") throw new RangeError("kota_eklemesi_yalniz_akis_kalemi");
  const donem = donemBasi(kalem, simdi);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO kota (kalem, donem_bas, kullanilan) VALUES (?1, ?2, 0)").bind(kalem, donem),
    db.prepare("UPDATE kota SET donem_bas = ?2, kullanilan = 0 WHERE kalem = ?1 AND donem_bas < ?2").bind(kalem, donem),
    db.prepare("UPDATE kota SET kullanilan = kullanilan + ?1 WHERE kalem = ?2").bind(miktar, kalem),
  ]);
}

/**
 * Akış sayacından `miktar` birimi GERİ VERİR; yalnız sayaç hâlâ `ayirmaZamani`nın DÖNEMİNDEYSE (`kotaIade`'nin akış kalemleri için dönem korumalı karşılığı). Tek kullanım yeri: ön ayırma tahmini
 * gerçek harcamadan büyük çıktığında farkı geri vermek (`okuma-kotasi.ts`: ayrılan tahmin 150 bin satır, sorgu 2 bin satır okudu). Dönem değişmişse (sayaç yeni döneme alındıysa) hiçbir şey yapmaz:
 * eski dönemin ayırması yeni dönemin sayacından düşemez (`kotaIade`nin akış kalemlerini yasaklama gerekçesi). Hiçbir zaman 0'ın altına inmez; satır yoksa hiçbir şey yapmaz (satır oluşturmaz).
 * İzin listesi: yalnız dönemli (akış) kalemler; stok kalemi ve bilinmeyen ad `RangeError`. `miktar` negatif olmayan tam sayı, `ayirmaZamani` geçerli bir an olmalıdır.
 */
export async function kotaAkisIade(db: D1Database, kalem: AkisKalemi, miktar: number, ayirmaZamani: Date): Promise<void> {
  gecerliMiktar(miktar);
  const tur: unknown = typeof kalem === "string" && Object.hasOwn(DONEMLER, kalem) ? DONEMLER[kalem] : undefined;
  if (tur !== "gunluk" && tur !== "fatura") throw new RangeError("kota_akis_iadesi_yalniz_akis_kalemi");
  const donem = donemBasi(kalem, ayirmaZamani);
  await db.prepare("UPDATE kota SET kullanilan = MAX(0, kullanilan - ?1) WHERE kalem = ?2 AND donem_bas = ?3").bind(miktar, kalem, donem).run();
}

/**
 * Silinen şeyin yerini STOK sayacına geri verir (örn. silinen vektör sayısı ya da R2 baytı): `kullanilan` `miktar` kadar azalır, hiçbir zaman 0'ın altına inmez.
 * SÖZLEŞME: yalnız GERÇEKTEN silinen kadar iade edilir (silme başarıyla sonuçlandıktan SONRA) ve aynı silme iki kez iade EDİLMEZ. Çift iade sayacı gerçek kullanımın altına indirir
 * ve tavanı deler; sayaç bunu ayırt edemez. Silme başarısızsa ya da belirsizse iade yapılmaz (sayaç gereğinden yüksek kalır: tavan hiçbir zaman aşılmaz).
 * Tek atomik `UPDATE … SET kullanilan = MAX(0, kullanilan - ?)`. Satır yoksa hiçbir şey yapmaz. Yalnız stok kalemlerine uygulanır (`vektor_saklanan`, `r2_bayt`): akış kalemlerinde
 * iade, başka bir dönemin sayacından düşebileceği için yanlış sayım olurdu (`RangeError`). `miktar` negatif olmayan tam sayı olmalıdır.
 */
export async function kotaIade(db: D1Database, kalem: StokKalemi, miktar: number): Promise<void> {
  gecerliMiktar(miktar);
  if (DONEMLER[kalem] !== "kalici") throw new RangeError("kota_iadesi_yalniz_stok_kalemi");
  await db.prepare("UPDATE kota SET kullanilan = MAX(0, kullanilan - ?1) WHERE kalem = ?2").bind(miktar, kalem).run();
}

/**
 * Bütün kalemlerin güncel durumu (yalnız okur, satır yazmaz); `tavan` koddan gelir. Satırı henüz oluşmamış ya da dönemi geçmiş akış kalemi `kullanilan: 0` ve güncel
 * `donem_bas` ile görünür (bir sonraki `kotaAyir` onu gerçekten sıfırlar). Stok kalemleri saklanan miktarı olduğu gibi gösterir. `tavanlar`: @internal yalnız testler.
 */
export async function kotaDurumu(db: D1Database, simdi: Date, tavanlar?: TavanGecersiz): Promise<Record<KotaKalemi, KotaDurumu>> {
  const satirlar = await db.prepare("SELECT kalem, donem_bas, kullanilan FROM kota").all<{ kalem: string; donem_bas: string; kullanilan: number }>();
  const harita = new Map(satirlar.results.map((s) => [s.kalem, s]));
  const cikti = {} as Record<KotaKalemi, KotaDurumu>;
  for (const kalem of KOTA_KALEMLERI) {
    const guncel = donemBasi(kalem, simdi);
    const satir = harita.get(kalem);
    const tavan = etkinTavan(kalem, tavanlar);
    if (satir === undefined) cikti[kalem] = { kullanilan: 0, tavan, donem_bas: guncel };
    else if (satir.donem_bas < guncel) cikti[kalem] = { kullanilan: 0, tavan, donem_bas: guncel };
    else cikti[kalem] = { kullanilan: satir.kullanilan, tavan, donem_bas: satir.donem_bas };
  }
  return cikti;
}
