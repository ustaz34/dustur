// Arşiv soğuk katmanı: gzip paket biçimi (Görev 7). Spec §5.2 "Soğuk metin paketleri (R2)".
//
// Biçim: bir paket nesnesi (R2) art arda eklenmiş bağımsız gzip ÜYELERİdir (RFC 1952: birden çok üyenin ardı ardına yazılması geçerli bir gzip akışıdır). Her karar metni kendi
// başına bir üyedir ve `kunye(paket, ofset, uzunluk)` o üyenin paketteki bayt aralığıdır: tek karar = tek R2 aralık okuması (`get(paket, { range })`) + `uyeCoz`.
// Böylece 11M ayrı R2 nesnesi yazılmaz (yazma ücreti ≈ 50 $ olurdu) ve paketin tamamı hiç okunmaz.
//
// Metin UTF-8 baytlarıdır. Eşsiz (eşleşmemiş) vekil kod birimleri UTF-8'e kodlanamaz ve U+FFFD olur (`TextEncoder` davranışı): geçerli UTF-16 metinde bayt tam geri gelir
// (başındaki U+FEFF dahil: kod çözücü BOM'u atmaz). `CompressionStream`/`DecompressionStream` workerd'de ve Node 18+'da vardır.
//
// Hata sözleşmesi: bozuk bir üye `ArsivPaketHatasi` (sebep `ayristirma`, ayrıntı `arsiv_paket`) fırlatır; bu bir `AdaptorHatasi`dir ve çağıran onu zarfta
// `kaynak_erisilemedi(arsiv)` durumuna çevirir (spec §5.8). Hata iletileri sabittir: ne metin ne bayt içerir.

import { AdaptorHatasi } from "../kaynak/hata";

/** Bir paket nesnesinin hedef boyutu: `PaketYazici.doluMu()` bu boyuta ulaşınca çağıran paketi bitirip yenisini açar (spec: 1–4 MB). */
export const PAKET_HEDEF_BAYT = 2 * 1024 * 1024;
/**
 * Sıkıştırılmış tek üyenin üst sınırı. Korpusun en uzun kararı 1,25M karakterdir (≤ 2,5 MB UTF-8, gzip ile ≈ 1 MB): sınır bunun çok üstünde ama sınırlıdır; böylece bozuk bir
 * künye satırı (`uzunluk` = 500 MB) okuyucuyu belleksiz bırakamaz.
 */
export const UYE_AZAMI_BAYT = 4 * 1024 * 1024;
/** Açılmış tek üyenin üst sınırı (gzip bombasına karşı). 1,25M karakter ≤ 3,75 MB UTF-8'dir. */
export const COZULMUS_AZAMI_BAYT = 16 * 1024 * 1024;

/** `ArsivPaketHatasi.ayrinti` değerleri. */
export type ArsivPaketAyrintisi = "arsiv_paket" | "arsiv_paket_yok" | "arsiv_paket_r2";

/**
 * Soğuk paket okunamadı. Zarfta `durum: "kaynak_erisilemedi"` olarak sunulur (`durum` alanı bunu söyler); `sebep`/`ayrinti` zarfın sebep alanına gider:
 * - `ayristirma` / `arsiv_paket`: bozuk üye, yanlış aralık ya da künye satırı tutarsız;
 * - `indeks_yok` / `arsiv_paket_yok`: künyenin gösterdiği paket nesnesi R2'de yok;
 * - `baglanti_kesildi` / `arsiv_paket_r2`: R2 geçici olarak yanıt vermedi.
 * İleti sabittir (`<sebep>: <ayrıntı>`); metin ya da bayt içermez.
 */
export class ArsivPaketHatasi extends AdaptorHatasi {
  readonly durum = "kaynak_erisilemedi" as const;

  constructor(sebep: "ayristirma" | "indeks_yok" | "baglanti_kesildi", ayrinti: ArsivPaketAyrintisi) {
    super(sebep, ayrinti);
    this.name = "ArsivPaketHatasi";
  }
}

const bozukUye = (): ArsivPaketHatasi => new ArsivPaketHatasi("ayristirma", "arsiv_paket");

// --- akış yardımcıları -----------------------------------------------------------------------------------------

function birlestir(parcalar: readonly Uint8Array[], toplam: number): Uint8Array {
  const cikti = new Uint8Array(toplam);
  let yer = 0;
  for (const p of parcalar) {
    cikti.set(p, yer);
    yer += p.byteLength;
  }
  return cikti;
}

/** Akışı bellekte toplar; `azami` baytı aşarsa akışı iptal eder ve `RangeError` fırlatır (sıkıştırma/açma çıktısı sınırsız büyüyemez). */
async function akisiTopla(akis: ReadableStream<Uint8Array>, azami: number): Promise<Uint8Array> {
  const okuyucu = akis.getReader();
  const parcalar: Uint8Array[] = [];
  let toplam = 0;
  try {
    for (;;) {
      const { done, value } = await okuyucu.read();
      if (done) break;
      toplam += value.byteLength;
      if (toplam > azami) {
        await okuyucu.cancel();
        throw new RangeError("akis_siniri_asildi");
      }
      parcalar.push(value);
    }
  } finally {
    okuyucu.releaseLock();
  }
  return birlestir(parcalar, toplam);
}

/** Baytları tek bir gzip üyesine sıkıştırır (başlık + veri + CRC32/ISIZE sonlandırıcısı: tek başına açılabilir). */
async function gzipUyesi(bayt: Uint8Array): Promise<Uint8Array> {
  try {
    return await akisiTopla(new Blob([bayt]).stream().pipeThrough(new CompressionStream("gzip")), UYE_AZAMI_BAYT);
  } catch (hata) {
    if (hata instanceof RangeError) throw new RangeError("paket_uyesi_cok_buyuk");
    throw hata;
  }
}

// --- yazıcı ----------------------------------------------------------------------------------------------------

/**
 * Bir paket nesnesini biriktirir. Her `ekle` metni bağımsız bir gzip üyesi olarak sona ekler ve üyenin paketteki bayt aralığını döner (`ofset`, sıkıştırılmış `uzunluk`):
 * çağıran bunu künye satırına yazar. Çağrılar sıraya girer (eşzamanlı çağrıda bile ofsetler çağrı sırasına göredir).
 *
 * Kullanım: `ekle` ... `doluMu()` olunca `bitir()` ile baytları al, R2'ye yaz, yeni yazıcı aç. Paket hedef boyutu geçtiği ilk üyede dolu sayılır; bu yüzden paket
 * `PAKET_HEDEF_BAYT` + en çok bir üye kadar olabilir (üye ≤ `UYE_AZAMI_BAYT`).
 */
export class PaketYazici {
  #parcalar: Uint8Array[] = [];
  #bayt = 0;
  #uye = 0;
  #bitti = false;
  #bekleyen = 0;
  #sira: Promise<unknown> = Promise.resolve();

  /** `metin`i yeni bir gzip üyesi olarak ekler. Boş metin geçerlidir (≈ 20 baytlık üye). `bitir()`'den sonra `RangeError`. */
  ekle(metin: string): Promise<{ ofset: number; uzunluk: number }> {
    if (this.#bitti) return Promise.reject(new RangeError("paket_yazici_bitti"));
    if (typeof metin !== "string") return Promise.reject(new TypeError("metin_dizgi_olmali"));
    this.#bekleyen++;
    const is = this.#sira.then(async () => {
      try {
        const uye = await gzipUyesi(new TextEncoder().encode(metin));
        const ofset = this.#bayt;
        this.#parcalar.push(uye);
        this.#bayt += uye.byteLength;
        this.#uye++;
        return { ofset, uzunluk: uye.byteLength };
      } finally {
        this.#bekleyen--;
      }
    });
    this.#sira = is.catch(() => undefined); // bir üyenin hatası sonraki çağrıları tıkamaz
    return is;
  }

  /** Paket hedef boyuta (`PAKET_HEDEF_BAYT`) ulaştı mı. */
  doluMu(): boolean {
    return this.#bayt >= PAKET_HEDEF_BAYT;
  }

  /** Şimdiye kadar eklenen sıkıştırılmış bayt (paketin boyutu). */
  get boyut(): number {
    return this.#bayt;
  }

  /** Eklenen üye sayısı. */
  get uyeSayisi(): number {
    return this.#uye;
  }

  /** Paketi tek bir `Uint8Array` olarak verir ve yazıcıyı kapatır (sonra `ekle` reddedilir). Bekleyen bir `ekle` varken `Error` fırlatır. Birden çok çağrı aynı baytı verir. */
  bitir(): Uint8Array {
    if (this.#bekleyen > 0) throw new Error("paket_yazici_bekleyen_ekle_var");
    this.#bitti = true;
    const paket = birlestir(this.#parcalar, this.#bayt);
    this.#parcalar = [paket]; // sonraki bitir() aynı baytı yeniden birleştirmeden verir
    return paket;
  }
}

// --- okuyucu ---------------------------------------------------------------------------------------------------

/** En küçük geçerli gzip üyesi: 10 bayt başlık + 2 bayt boş deflate + 8 bayt sonlandırıcı. */
const GZIP_EN_KISA = 20;

/**
 * Tek bir gzip üyesinin baytlarını (R2 aralık okumasının tam çıktısı) metne açar. Üye bozuksa (başlık, deflate, CRC32/ISIZE, kesik bayt, GEREKENDEN FAZLA bayt, geçersiz
 * UTF-8, açılmış boyut sınırı) `ArsivPaketHatasi("ayristirma", "arsiv_paket")` fırlatır. workerd'in `DecompressionStream`'i sıkıdır (workerd'de doğrulandı): üyenin
 * ardında bayt kalırsa ("Trailing bytes") ya da veri kesikse hata verir; bu yüzden yanlış sınırlı bir künye aralığı (komşu üyeye taşan ya da erken biten) sessizce kabul edilmez.
 */
export async function uyeCoz(bayt: Uint8Array): Promise<string> {
  if (!(bayt instanceof Uint8Array) || bayt.byteLength < GZIP_EN_KISA || bayt.byteLength > UYE_AZAMI_BAYT || bayt[0] !== 0x1f || bayt[1] !== 0x8b || bayt[2] !== 8) throw bozukUye();
  let acilmis: Uint8Array;
  try {
    acilmis = await akisiTopla(new Blob([bayt]).stream().pipeThrough(new DecompressionStream("gzip")), COZULMUS_AZAMI_BAYT);
  } catch {
    throw bozukUye();
  }
  try {
    // `ignoreBOM: true`: baştaki U+FEFF metnin parçasıdır, atılmaz (bayt tam geri gelsin). `fatal`: geçersiz UTF-8 sessizce U+FFFD olmaz.
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(acilmis);
  } catch {
    throw bozukUye();
  }
}
