// R2 YAZIM kotası (son inceleme R1 M-3): R2'ye yazılan bayt `r2_bayt` STOK sayacına girer; yazım gerçekleşmediyse ayrılan yer geri verilir.
//
// NEDEN. Spec §8.1: paket + ham depolama TOPLAMI `R2_BAYT_TAVANI`'nı (12 GiB) aşmaz ve Cloudflare R2'de harcamayı durduran bir sınır yoktur (yalnız e-posta uyarısı). İki eksik vardı: (1) HAM yazımları
// (`ham-depo.ts`) sayaca hiç girmiyordu; (2) paket yazımında (`ice-aktarma/korpus.ts`) `put` düşerse ayrılan yer geri verilmiyordu (tekrar denemede aynı bayt bir daha ayrılır, sayaç gereksiz yere şişer).
// Bu modül iki yazıcının ortak kuralıdır: ayır → koşullu yaz → sonuca göre iade et.
//
// AKIŞ (`r2KotasiylaYaz`).
//   1) Yazmadan ÖNCE `bayt` ayrılır (`kotaAyir`: tek atomik koşullu güncelleme; eşzamanlı yazıcılar tavanı birlikte aşamaz). Ayrılamazsa `kota_dolu`: `yaz` HİÇ çağrılmaz.
//   2) `yaz()` KOŞULLU yazımdır (`onlyIf: { etagDoesNotMatch: "*" }`: nesne yoksa yazar): gerçekten yazdıysa `true`, nesne zaten varsa `false` (R2 `put` `null` döner). `false` ise ayrılan yer GERİ VERİLİR:
//      var olan nesneyi başka bir yazım sayaca zaten ekledi; aynı içerik adresli nesne iki kez sayılmaz (eşzamanlı iki yazıcıda da yalnız biri `yazildi` olur).
//   3) `yaz()` hata fırlatırsa sonuç BELİRSİZDİR (yazım gerçekten yapılmış, yanıt kaybolmuş olabilir). `nesneVar()` ile yoklanır: nesne YOKSA yazım yapılmamıştır → iade; nesne varsa ya da yoklama da
//      düşerse iade YOKTUR (sayaç gerçeğin altına inmez: belirsizlikte iade edilmez, tavan hiçbir zaman gizlice aşılmaz). Özgün hata her durumda yayılır.
//   4) İade başarısız olursa (`kotaIade` düştü) yazım sonucunu bozmaz: `iadeHatasi()` çağrılır (çağıran sabit bir günlük satırı yazar); sayaç yüksek kalır (güvenli yön).
//
// `simdi`: `r2_bayt` stok kalemidir; saat yalnız doğrulanır (dönem yoktur), değeri sonucu etkilemez.

import { kotaAyir, kotaIade } from "./kota";

export type R2KotasiylaYazGirdisi = {
  db: D1Database;
  simdi: Date;
  /** Yazılacak nesnenin bayt boyutu (negatif olmayan tam sayı; yoksa `kotaAyir` `RangeError` verir). */
  bayt: number;
  /** Koşullu yazım: nesneyi yazdıysa `true`, nesne zaten vardı (koşul reddetti) `false`. Altyapı hatası fırlatır. */
  yaz: () => Promise<boolean>;
  /** `yaz` hata fırlattığında nesnenin R2'de bulunup bulunmadığı (yoklama; `head`). */
  nesneVar: () => Promise<boolean>;
  /** İade (`kotaIade`) düştüğünde çağrılır; sonucu etkilemez. */
  iadeHatasi: () => void;
};

/** `yazildi`: bu çağrı nesneyi yazdı ve `bayt` sayaçta kaldı; `var`: nesne zaten vardı (ayrılan yer iade edildi); `kota_dolu`: sayaç dolu, HİÇBİR ŞEY yazılmadı. */
export type R2KotasiylaYazSonucu = "yazildi" | "var" | "kota_dolu";

async function iadeDene(g: R2KotasiylaYazGirdisi): Promise<void> {
  try {
    await kotaIade(g.db, "r2_bayt", g.bayt);
  } catch {
    g.iadeHatasi();
  }
}

/**
 * Bir R2 yazımını `r2_bayt` sayacına bağlar (bkz. dosya başı).
 * @throws `yaz`ın hatası olduğu gibi; ayırma sırasındaki D1 hataları (yazım yapılmaz). Geçersiz `bayt`/`simdi` için `RangeError`.
 */
export async function r2KotasiylaYaz(g: R2KotasiylaYazGirdisi): Promise<R2KotasiylaYazSonucu> {
  if (!(await kotaAyir(g.db, "r2_bayt", g.bayt, g.simdi))) return "kota_dolu";
  let yazildi: boolean;
  try {
    yazildi = await g.yaz();
  } catch (hata) {
    let yok = false;
    try {
      yok = !(await g.nesneVar());
    } catch {
      // yoklama da düştü: belirsiz, iade yok
    }
    if (yok) await iadeDene(g);
    throw hata;
  }
  if (!yazildi) {
    await iadeDene(g);
    return "var";
  }
  return "yazildi";
}
