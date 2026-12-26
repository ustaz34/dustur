// Hugging Face Parquet aralık okuyucusu (Görev 8): `hyparquet` sarmalı. Korpus (5,5 GB, 30 dosya, 280 satır grubu) asla bütün indirilmez; her istek `ab.hf(url, [ilk, son])`
// ile BİR bayt aralığıdır (İKİ UÇ DA DAHİL: hyparquet `slice(bas, son)` `son` HARİÇtir, buradan `[bas, son - 1]` verilir; bkz. baglam.ts).
//
// Biçim bilgisi (Görev 3 ölçümü, docs/olcum/arsiv-gorev0-2026-12.md §7): sıkıştırma ZSTD, sayfa/offset dizini YOK, dosyalar `karar_tarihi` sıralı, satır grubu başına
// ≤ 167 MB açılmış metin, ≤ 32 MB sıkıştırılmış metin yığını. Sayfa dizini olmadığı için bir satır grubunun sütun yığınları her pencerede yeniden indirilemez:
// `dosyaAc` bir aralığı TEK KEZ indirir ve (sınırlı bir önbellekte) tutar; pencereler aynı baytları paylaşır, satır grubu bellekte ikinci kez KOPYALANMAZ.
//
// ZSTD çözücüsü `fzstd`'dir (saf JS). `hyparquet-compressors` Worker'da KULLANILAMAZ: `compressors` nesnesi modül yüklenirken `hysnappy` WASM'ını derler (`new WebAssembly.Module`),
// workerd çalışma zamanında WASM kodu üretmeyi yasaklar. Ölçüm Worker'ı da aynı nedenle `fzstd`'yi doğrudan kullandı. Dosyalar yalnız ZSTD (ve sıkıştırmasız) kodek içerir;
// başka bir kodek hyparquet'ten "unsupported compression codec" hatası olarak düşer, sessizce yanlış çözülmez.
//
// Görev 9 (mevzuat tohumu) aynı okuyucuyu kullanır: sütun kümesi `ParquetSemasi` ile verilir (varsayılan korpus), `parquetAc` bir dosyayı BİR KEZ açar (altbilgi + aralık önbelleği
// paylaşılır) ve istenen satır aralıklarını (satır grubu sınırlarını aşabilir) akıtır.
//
// Metin asla günlüğe/hataya yazılmaz.

import { decompress as zstdAc } from "fzstd";
import { parquetMetadataAsync, parquetReadObjects, type AsyncBuffer, type Compressors, type FileMetaData } from "hyparquet";

import type { ArsivBaglami } from "../baglam";

/**
 * Bir satır grubunun betimleyicisi. `bas`: dosyadaki İLK SATIRIN sırası (0 tabanlı, dosya genelinde); `uzunluk`: grubun AÇILMIŞ bayt boyutu (Parquet `total_byte_size`;
 * pencere boyunu bundan hesaplarız); `satir`: satır sayısı.
 */
export type SatirGrubu = { sira: number; bas: number; uzunluk: number; satir: number };

/** Okunan sütunlar. Yalnız bunlar indirilir/çözülür (`id` = `source:document_id` olduğundan, `year` ve `month` künyede olmadığından okunmaz). */
export const PARQUET_SUTUNLARI = ["source", "document_id", "court", "esas_no", "karar_no", "karar_tarihi", "text_len", "masked_count", "text"] as const;
/** Bunlardan biri dosyada yoksa dosya korpus biçiminde değildir. */
export const PARQUET_ZORUNLU_SUTUNLAR = ["source", "document_id", "text"] as const;

/**
 * Okunacak sütunlar: `sutunlar`dan dosyada bulunanlar okunur (olmayan sessizce atlanır, satırda `undefined` görünür); `zorunlu` olanlardan biri yoksa dosya beklenen biçimde değildir
 * (`parquet_sutun_yok`, kalıcı). Yalnız listelenen sütunların yığınları indirilir/çözülür.
 */
export type ParquetSemasi = { readonly sutunlar: readonly string[]; readonly zorunlu: readonly string[] };
/** Korpus dosyalarının şeması (Görev 8; varsayılan). */
export const KORPUS_SEMASI: ParquetSemasi = { sutunlar: PARQUET_SUTUNLARI, zorunlu: PARQUET_ZORUNLU_SUTUNLAR };

/** Çözücüler: yalnız ZSTD (bkz. dosya başı). */
export const PARQUET_SIKISTIRICILARI: Compressors = { ZSTD: (girdi) => zstdAc(girdi) };

/** Bir pencerenin hedef AÇILMIŞ bayt boyutu (JS dizgisi olarak ≈ 2 katı yer tutar). */
export const PENCERE_HEDEF_BAYT = 8 * 1024 * 1024;
/** Pencerenin en çok satırı (küçük satırlı gruplarda yüz binlerce satırı tek dizide tutmamak için). */
export const PENCERE_AZAMI_SATIR = 5000;
/** Aralık önbelleğinin toplam üst sınırı (en büyük sıkıştırılmış metin yığını 31,6 MB). */
const ONBELLEK_AZAMI_BAYT = 64 * 1024 * 1024;

/**
 * Hugging Face / Parquet okuma hatası. `kalici` `true` ise (404, 403, biçim hatası …) yeniden denemek anlamsızdır; çağıran bunu yeniden denenmez hataya çevirir.
 * İleti sabittir: URL ya da metin içermez.
 */
export class ParquetHatasi extends Error {
  constructor(
    readonly neden: string,
    readonly kalici: boolean,
  ) {
    super(neden);
    this.name = "ParquetHatasi";
  }
}

// --- dosya ---------------------------------------------------------------------------------------------------

function durumHatasi(durum: number): ParquetHatasi {
  // 408/429 ve 5xx geçicidir; diğer 4xx (404, 403, 410 …) sabitlenmiş commit'te kalıcı bir sorundur.
  const gecici = durum === 408 || durum === 429 || durum >= 500;
  return new ParquetHatasi(`hf_http_${durum}`, !gecici);
}

/** `Content-Range: bytes 0-0/<toplam>` başlığından dosya boyu (bir baytlık aralık isteği). Başlık yoksa ya da geçersizse hata. */
async function dosyaBoyu(ab: ArsivBaglami, url: string): Promise<number> {
  const yanit = await ab.hf(url, [0, 0]);
  try {
    if (yanit.status !== 206) throw durumHatasi(yanit.status);
    const m = /^bytes 0-0\/([0-9]{1,15})$/.exec(yanit.headers.get("content-range") ?? "");
    const boy = m === null ? Number.NaN : Number(m[1]);
    if (!Number.isSafeInteger(boy) || boy < 12) throw new ParquetHatasi("parquet_boyu_okunamadi", true);
    return boy;
  } finally {
    await yanit.body?.cancel();
  }
}

/** Bir Parquet dosyasının aralık okuyan `AsyncBuffer`'ı. Aynı aralık bir kez indirilir (eşzamanlı istekler de paylaşır); toplam önbellek `ONBELLEK_AZAMI_BAYT`'a kırpılır. */
async function dosyaAc(ab: ArsivBaglami, url: string): Promise<AsyncBuffer> {
  const byteLength = await dosyaBoyu(ab, url);
  const onbellek = new Map<string, Promise<ArrayBuffer>>();
  const boyutlar = new Map<string, number>();
  let toplam = 0;

  async function indir(bas: number, son: number): Promise<ArrayBuffer> {
    const yanit = await ab.hf(url, [bas, son - 1]);
    if (yanit.status !== 206) {
      await yanit.body?.cancel();
      throw durumHatasi(yanit.status);
    }
    const veri = await yanit.arrayBuffer();
    if (veri.byteLength !== son - bas) throw new ParquetHatasi("parquet_aralik_boyu_uyusmuyor", false);
    return veri;
  }

  return {
    byteLength,
    async slice(bas: number, son: number = byteLength): Promise<ArrayBuffer> {
      if (!Number.isSafeInteger(bas) || !Number.isSafeInteger(son) || bas < 0 || bas > son || son > byteLength) throw new RangeError("parquet_aralik_gecersiz");
      if (bas === son) return new ArrayBuffer(0);
      const anahtar = `${bas}-${son}`;
      const var_ = onbellek.get(anahtar);
      if (var_ !== undefined) {
        // En son kullanılan sona taşınır (eskiyi atarken ilk girenden başlanır).
        onbellek.delete(anahtar);
        onbellek.set(anahtar, var_);
        return await var_;
      }
      const istek = indir(bas, son);
      onbellek.set(anahtar, istek);
      let veri: ArrayBuffer;
      try {
        veri = await istek;
      } catch (hata) {
        onbellek.delete(anahtar);
        throw hata;
      }
      boyutlar.set(anahtar, veri.byteLength);
      toplam += veri.byteLength;
      // Yeni girişi koruyarak en eskileri at.
      for (const k of [...onbellek.keys()]) {
        if (toplam <= ONBELLEK_AZAMI_BAYT || onbellek.size <= 1) break;
        if (k === anahtar) continue;
        onbellek.delete(k);
        toplam -= boyutlar.get(k) ?? 0;
        boyutlar.delete(k);
      }
      return veri;
    },
  };
}

function tamSayi(deger: bigint | number): number {
  const n = Number(deger);
  if (!Number.isSafeInteger(n) || n < 0) throw new ParquetHatasi("parquet_sayi_gecersiz", true);
  return n;
}

/** Zorunlu sütunlar yoksa hata; varsa okunacak sütunların listesi. */
function sutunlariDenetle(meta: FileMetaData, sema: ParquetSemasi): string[] {
  const adlar = meta.schema.slice(1).map((s) => s.name);
  for (const z of sema.zorunlu) if (!adlar.includes(z)) throw new ParquetHatasi("parquet_sutun_yok", true);
  return sema.sutunlar.filter((s) => adlar.includes(s));
}

function gruplariCikar(meta: FileMetaData): SatirGrubu[] {
  const gruplar: SatirGrubu[] = [];
  let bas = 0;
  for (const [sira, rg] of meta.row_groups.entries()) {
    const satir = tamSayi(rg.num_rows);
    gruplar.push({ sira, bas, uzunluk: tamSayi(rg.total_byte_size), satir });
    bas += satir;
  }
  if (bas !== tamSayi(meta.num_rows)) throw new ParquetHatasi("parquet_satir_sayisi_uyusmuyor", true);
  return gruplar;
}

// --- genel arayüz -------------------------------------------------------------------------------------------

/**
 * Dosyanın satır gruplarını (altbilgiden) döner. İstekler: bir baytlık boyut yoklaması (`Content-Range`) + son 512 KiB (altbilgi; büyükse bir istek daha). Veri sütunlarına dokunmaz.
 * @throws {ParquetHatasi} HF hatası, korpus biçiminde olmayan dosya.
 */
export async function parquetSatirGruplari(ab: ArsivBaglami, url: string, sema: ParquetSemasi = KORPUS_SEMASI): Promise<SatirGrubu[]> {
  const dosya = await dosyaAc(ab, url);
  const meta = await parquetMetadataAsync(dosya);
  sutunlariDenetle(meta, sema);
  return gruplariCikar(meta);
}

/** Pencere satır sayısı: hedef bayt / satır başına ortalama açılmış bayt, 1 ile `PENCERE_AZAMI_SATIR` arasına kırpılır. */
export function pencereSatiri(grup: SatirGrubu, hedefBayt: number = PENCERE_HEDEF_BAYT): number {
  if (grup.satir <= 0 || grup.uzunluk <= 0) return Math.min(Math.max(grup.satir, 1), PENCERE_AZAMI_SATIR);
  return Math.max(1, Math.min(PENCERE_AZAMI_SATIR, Math.floor((hedefBayt * grup.satir) / grup.uzunluk)));
}

/** `[bas, son)` satırlarını pencere pencere akıtır; verilen satırın dizideki yeri hemen boşaltılır (bkz. `satirGrubuOku`). */
async function* pencereliOku(
  dosya: AsyncBuffer,
  meta: FileMetaData,
  sutunlar: string[],
  bas: number,
  son: number,
  pencere: number,
): AsyncGenerator<Record<string, unknown>, void, undefined> {
  for (let b = bas; b < son; b += pencere) {
    const satirlar = (await parquetReadObjects({
      file: dosya,
      metadata: meta,
      columns: sutunlar,
      compressors: PARQUET_SIKISTIRICILARI,
      rowStart: b,
      rowEnd: Math.min(b + pencere, son),
    })) as Array<Record<string, unknown> | undefined>;
    for (let i = 0; i < satirlar.length; i++) {
      const satir = satirlar[i] as Record<string, unknown>;
      satirlar[i] = undefined; // verilen satırın yeri hemen boşalır (pencere dizisi bütün satırları canlı tutmasın)
      yield satir;
    }
  }
}

/**
 * Bir satır grubunun satırlarını SIRAYLA, pencere pencere akıtır: aynı anda yalnız bir pencere (≈ 8 MiB açılmış metin) satır nesnesi olarak bellekte durur ve verilen satırın
 * dizideki yeri hemen boşaltılır. Grubun sütun yığınları (`secenek.sema`, varsayılan `KORPUS_SEMASI`) bir kez indirilir ve pencereler arasında paylaşılır.
 * Satır nesnesi alanları hyparquet'ten geldiği gibidir (`INT64` sütunlar `bigint` olabilir; boş alanlar `null`). `grup` altbilgiyle uyuşmuyorsa `ParquetHatasi`.
 * `secenek.pencereSatir` (testler) pencere boyunu doğrudan verir.
 */
export async function* satirGrubuOku(
  ab: ArsivBaglami,
  url: string,
  grup: SatirGrubu,
  secenek: { pencereSatir?: number; pencereBayt?: number; sema?: ParquetSemasi } = {},
): AsyncGenerator<Record<string, unknown>, void, undefined> {
  const dosya = await dosyaAc(ab, url);
  const meta = await parquetMetadataAsync(dosya);
  const sutunlar = sutunlariDenetle(meta, secenek.sema ?? KORPUS_SEMASI);
  const gercek = gruplariCikar(meta)[grup.sira];
  if (gercek === undefined || gercek.bas !== grup.bas || gercek.satir !== grup.satir) throw new ParquetHatasi("parquet_grup_uyusmuyor", true);

  const pencere = secenek.pencereSatir ?? pencereSatiri(gercek, secenek.pencereBayt);
  if (!Number.isSafeInteger(pencere) || pencere < 1) throw new RangeError("parquet_pencere_gecersiz");
  yield* pencereliOku(dosya, meta, sutunlar, grup.bas, grup.bas + grup.satir, pencere);
}

/** `parquetAc`ın döndürdüğü açık dosya. */
export type ParquetDosyasi = {
  readonly satirSayisi: number;
  readonly gruplar: SatirGrubu[];
  /**
   * `[bas, son)` satırlarını SIRAYLA akıtır (satır grubu sınırları aşılabilir; `satirGrubuOku` ile aynı pencereleme ve bellek kuralı). Aynı dosya üzerinde birçok kez çağrılabilir:
   * sütun yığınları aralık önbelleğinden gelir (bir kez indirilir). Aralık dosya dışındaysa `RangeError` (çağrı anında).
   */
  oku(bas: number, son: number, secenek?: { pencereSatir?: number; pencereBayt?: number }): AsyncGenerator<Record<string, unknown>, void, undefined>;
};

/**
 * Bir Parquet dosyasını açar: boyut yoklaması + altbilgi (2 istek; büyük altbilgide 3) ve sütun denetimi (`sema`). Veri sütunlarına henüz dokunmaz.
 * @throws {ParquetHatasi} HF hatası, `sema.zorunlu` sütunlardan biri olmayan dosya.
 */
export async function parquetAc(ab: ArsivBaglami, url: string, sema: ParquetSemasi): Promise<ParquetDosyasi> {
  const dosya = await dosyaAc(ab, url);
  const meta = await parquetMetadataAsync(dosya);
  const sutunlar = sutunlariDenetle(meta, sema);
  const gruplar = gruplariCikar(meta);
  const satirSayisi = tamSayi(meta.num_rows);
  const toplamBayt = gruplar.reduce((t, g) => t + g.uzunluk, 0);
  return {
    satirSayisi,
    gruplar,
    oku(bas, son, secenek = {}) {
      if (!Number.isSafeInteger(bas) || !Number.isSafeInteger(son) || bas < 0 || bas > son || son > satirSayisi) throw new RangeError("parquet_satir_araligi_gecersiz");
      const pencere = secenek.pencereSatir ?? pencereSatiri({ sira: 0, bas: 0, uzunluk: toplamBayt, satir: satirSayisi }, secenek.pencereBayt);
      if (!Number.isSafeInteger(pencere) || pencere < 1) throw new RangeError("parquet_pencere_gecersiz");
      return pencereliOku(dosya, meta, sutunlar, bas, son, pencere);
    },
  };
}
