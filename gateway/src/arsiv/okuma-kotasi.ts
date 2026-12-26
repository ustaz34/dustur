// D1 OKUNAN SATIR kotası (son inceleme R1 I-1): büyük okumaları (FTS5, soğuk künye sorguları, `COUNT(*)`) `d1_okunan_satir` akış sayacına bağlar.
//
// NEDEN. Cloudflare D1 okuma maliyeti SATIR başınadır (dahil kota ayda 25 milyar, aşımı milyon satır başına 0,001 $) ve harcamayı DURDURAN bir sınır sunmaz. FTS5 + JOIN planında bir sorgu
// eşleşen parçanın ≈ 2 katı satır okur (`LIMIT 50` bm25 sıralamasını kısmaz): hedef boyutta tek bir yaygın-terimli OR sorgusu yüz binlerce satırdır. Sayaç olmadan kullanıcı kontrollü trafik
// (ya da döngüye giren bir ajan) harcama tavanını aşabilirdi (`kota.ts`: ücretli işin ÖNCESİNDE ayır; dolunca işi YAPMA).
//
// AKIŞ (`okumaKotasiyla`). 1) Sorgudan ÖNCE `tahmin` satır AYRILIR (`kotaAyir`: tek atomik koşullu güncelleme; eşzamanlı çağrılar tavanı birlikte aşamaz). Ayrılamazsa `OkumaKotasiDolu` fırlar ve
// sorgu HİÇ çalışmaz. 2) Sorgu çalışır. 3) Sonuçtaki `meta.rows_read` (D1'in gerçek ölçüsü) ile tahmin uzlaştırılır: gerçek fazlaysa fark tavana bakmadan EKLENİR (`kotaEkle`: yapılmış okuma geri
// alınamaz; sayaç tavanı aşabilir, sonraki ayırmalar dönem sonuna dek reddedilir), azsa fark GERİ VERİLİR (`kotaAkisIade`: yalnız ayırma dönemi sürüyorsa). Dönem sorgu sırasında değiştiyse
// eski dönemin ayırması yeni dönemden düşülmez; gerçek okuma yeni döneme yazılır.
//
// ÇAĞRININ PAYI (`ab.okumaPayi`; yalnız toplu çağrıda vardır). Ortak sayaçtan ÖNCE sorulur: pay yetmiyorsa D1'e hiç gidilmeden `OkumaKotasiDolu` fırlar. Sorgu çalışmadıysa (ortak sayaç dolu ya da yanıtsız) ayrılan geri
// verilir; çalıştıysa pay da gerçek `rows_read` ile uzlaşır, ortak sayacın uzlaştırması düşse bile.
//
// TEMKİNLİ YÖN (tavan hiçbir zaman gizlice aşılmaz): `rows_read` ölçülemediyse (yok, sonlu/negatif olmayan tam sayı değil) tahmin OLDUĞU GİBİ kalır; sorgu hata verirse de tahmin iade edilmez (kaç
// satır okunduğu bilinemez; hata yayılır). Uzlaştırma hatası sorgu sonucunu BOZMAZ (okuma yapıldı): yalnız sayısal günlük satırı yazılır.
//
// TERK EDİLEN SORGU (yeniden inceleme 1, N-1). Çağıranlar bu sözü süre bütçesiyle yarıştırıp bırakabilir (`ara.ts` `kolCalistir`, `karar-kolu.ts` `butceyle`, `saglik.ts` `dene`, araç bütçesi). D1 sorgusu
// geri alınamaz: sürer ve faturalanır. Bu yüzden işin TAMAMI (ayırma + sorgu + uzlaştırma) daha BAŞLARKEN `ab.arkaPlan`a (`ctx.waitUntil`) verilir: hangi yarışta bırakılırsa bırakılsın sayaç gerçek
// `rows_read` ile uzlaşır. Kayıt tek yerdedir; yeni bir yarış noktası ayrıca bir şey yapmak zorunda değildir. Kalan sınır: isolate sorgu sürerken ölürse (deploy, çökme) sayaçta tahmin kalır.
//
// KAPSAM. Büyük okuyabilen yollar: FTS (`ara.ts`), TÜM soğuk künye sorgu biçimleri (`soguk.ts` `sogukKunyeAra`; SEC-2: dizin öneki taramayı her biçimde sınırlamaz, bu yüzden biçime göre küçük/büyük tahminle hepsi
// ölçülür ve sayaca gerçek `rows_read` yazılır) ve `kaynak_saglik` `COUNT(*) FROM parca` (`saglik.ts`). Birincil anahtarla tek satır okumalar (`sogukKunyeGetir`, belge/künye getirme), anahtar aramaları ve kota
// sayaçlarının kendisi sayılmaz (D1 dahil kotasındaki pay bunun içindir: tavan 20 milyar < 25 milyar).
//
// Günlük: yalnız sayılar ve sabit olay adı; sorgu metni, ifade ve hata iletisi ASLA yazılmaz.

import type { ArsivBaglami } from "./baglam";
import { donemBasi, kotaAkisIade, kotaAyir, kotaEkle } from "./kota";
import { gunluk } from "./sicak-depo";

/** Okuma kalemi adı (`kota.ts` `KOTA_KALEMLERI`). */
const KALEM = "d1_okunan_satir" as const;

/** `d1_okunan_satir` sayacı ya da toplu çağrının okuma payı doldu: büyük okuma YAPILMADI. Çağıran arşiv alt sorgusunu atlar (`arsiv_kolu_atlandi/okuma_kotasi`), canlı kaynak etkilenmez. İleti sabittir;
 * hangisinin dolduğunu `dolan` söyler. */
export class OkumaKotasiDolu extends Error {
  constructor(readonly dolan: "aylik_kota" | "cagri_payi") {
    super("okuma_kotasi_dolu");
    this.name = "OkumaKotasiDolu";
  }
}

/** Okuma kotası dolduğu için atlanan arşiv alt sorgusunun uyarısı (`ara.ts` `ARSIV_KOLU_UYARILARI` üyesi; atlama: hata ve caveat DEĞİL). */
export const OKUMA_KOTASI_UYARISI = "arsiv_kolu_atlandi/okuma_kotasi" as const;

const gercekOlcu = (d: unknown): number | null => (typeof d === "number" && Number.isSafeInteger(d) && d >= 0 ? d : null);

/**
 * `calistir`ı okuma kotasına bağlı çalıştırır (bkz. dosya başı). Sonucu olduğu gibi döner; D1 sonucunun `meta.rows_read` alanı gerçek harcama olarak okunur.
 * @param tahmin ön ayrılan satır (negatif olmayan tam sayı; yoksa `RangeError`)
 * @throws OkumaKotasiDolu sayaç ya da çağrının payı dolu (sorgu çalışmadı). Ayırma sırasındaki D1 hataları ve `calistir`ın hataları olduğu gibi yayılır.
 */
export function okumaKotasiyla<T extends object>(ab: ArsivBaglami, tahmin: number, calistir: () => Promise<T>): Promise<T> {
  const is = ayirCalistirUzlastir(ab, tahmin, calistir);
  try {
    ab.arkaPlan?.(
      is.then(
        () => undefined,
        () => undefined, // hata çağırana `is` üzerinden gider; arka plana verilen söz reddedilmez
      ),
    );
  } catch {
    // arka plan kaydı (`waitUntil`) yapılamadı: iş yine sürer, arama bundan düşmez
  }
  return is;
}

async function ayirCalistirUzlastir<T extends object>(ab: ArsivBaglami, tahmin: number, calistir: () => Promise<T>): Promise<T> {
  const db = ab.env.ARSIV_SICAK;
  const ayirmaZamani = ab.saat();
  if (ab.okumaPayi?.ayir(tahmin) === false) {
    gunluk(ab, "okuma_payi_dolu", { tahmin }); // ortak sayacın dolmasından ayrı olay: yalnız bu çağrıyı ilgilendirir
    throw new OkumaKotasiDolu("cagri_payi");
  }
  let ayrildi = false;
  try {
    ayrildi = await kotaAyir(db, KALEM, tahmin, ayirmaZamani);
  } finally {
    if (!ayrildi) ab.okumaPayi?.uzlastir(tahmin, 0); // sorgu çalışmayacak
  }
  if (!ayrildi) {
    gunluk(ab, "okuma_kotasi_dolu", { tahmin });
    throw new OkumaKotasiDolu("aylik_kota");
  }
  const sonuc = await calistir();
  const gercek = gercekOlcu((sonuc as { meta?: { rows_read?: unknown } }).meta?.rows_read);
  if (gercek === null) {
    gunluk(ab, "okuma_kotasi_olculemedi", { tahmin }); // tahmin kalır (temkinli yön)
    return sonuc;
  }
  ab.okumaPayi?.uzlastir(tahmin, gercek);
  try {
    const simdi = ab.saat();
    if (donemBasi(KALEM, ayirmaZamani) !== donemBasi(KALEM, simdi)) await kotaEkle(db, KALEM, gercek, simdi); // dönem sorguda değişti: ayırma eski dönemdeydi, okuma yeni dönemde yapıldı
    else if (gercek > tahmin) await kotaEkle(db, KALEM, gercek - tahmin, simdi);
    else if (gercek < tahmin) await kotaAkisIade(db, KALEM, tahmin - gercek, ayirmaZamani);
  } catch {
    // Okuma yapıldı ve sonuç elde: uzlaştırma düşerse sayaç gerçeğin altında/üstünde kalabilir (`gercek > tahmin` ise eksik): sayısal iz bırakılır, sonuç bozulmaz.
    gunluk(ab, "okuma_kotasi_uzlastirma_hatasi", { tahmin, gercek });
  }
  return sonuc;
}
