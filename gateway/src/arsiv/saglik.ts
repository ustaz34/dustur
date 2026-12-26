// Arşiv sağlık bölümü (Görev 13; spec §6 "kaynak_saglik", §8.1): `kaynak_saglik` aracının `kaynak: "arsiv"` ögesindeki `arsiv` alanını İÇ durumdan kurar.
//
// YALNIZ İÇ DURUM OKUNUR: sıcak ve soğuk D1 (sayılar), `is_durumu` satırları (iş durumları), `kota` sayaçları (`kota.ts` `kotaDurumu`: kota tablosuna başka yerden SQL yazılmaz/okunmaz) ve DLQ derinliği
// (`Queue.metrics()`). Kaynak sitelere, Hugging Face'e, Workers AI'a ve Vectorize'a HİÇ gidilmez (`ArsivBaglami`nın `hf`, `embed`, `vektor` dikişlerine dokunulmaz; testle korunur).
// Hiçbir şey yazılmaz. Sorgu metni, belge metni ve kimlik listeleri okunmaz/yazılmaz: yalnız sayılar, durum adları ve tarihler.
//
// SAYILAR.
//   sicak_parca      `SELECT COUNT(*) FROM parca`. Sıcak katman tavanlıdır (≈ 215–290 bin parça), ama sayım o kadar satır OKUR: her çağrı D1 `rows_read` harcar (sıcak parça sayısı kadar). Son inceleme R1 I-1: bu okuma
//                    `d1_okunan_satir` akış kaleminden AYRILIR (`okuma-kotasi.ts`: tahmin `D1_OKUMA_TAHMINI_PARCA_SAYIMI` ön ayrılır, sayımdan sonra gerçek `rows_read` ile uzlaştırılır) ve okunan satır sayısı günlüğe de
//                    yazılır (`arsiv_saglik_okuma`.`parca_rows_read`). Sayaç DOLUYSA sayım YAPILMAZ: `sicak_parca` null, `SICAK_PARCA_ATLANDI_NOTU` notu düşer; bu bir okuma hatası DEĞİLDİR (öge `bozuk` olmaz).
//                    Aracı sık aralıkla çağırmayın (araç açıklaması da söyler); gerekirse tek satırlık, isolate-içi (yazmasız) 60 sn önbellek eklenir (`{deger, ms}`, `ab.saat()` ile sınanır).
//   soguk_kunye      `SELECT MAX(rowid) FROM kunye`: 11 milyon satırlık tabloda `COUNT(*)` bütün tabloyu okurdu (D1 `rows_read`: MAX(rowid) 1, COUNT(*) tablo kadar). `kunye` tablosu YALNIZ eklenir (`INSERT OR IGNORE`,
//                    hiçbir yerde silinmez) ve rowid tablosunda (birincil anahtar METİN) yeni satırın rowid'i `MAX(rowid) + 1`dir; yok sayılan tekrar bir rowid tüketmez. Yani en büyük rowid satır sayısına
//                    eşittir. Silme ya da REPLACE/upsert eklenirse varsayım bozulur (silme: sayı bir ÜST SINIR olur; `INSERT OR REPLACE` yeni rowid alır: sayı FAZLA çıkar; sağlık notu `ARSIV_PAYDA_NOTU`).
//                    Üç şey bunu korur: `kunye`ye yazan her deyimin `INSERT OR IGNORE INTO kunye` olduğunu `src/**` taramasıyla sınayan test (dagitim-yapilandirma.test.ts), gönderilen SQL'in `COUNT` içermediğini
//                    ve `rows_read ≤ 1` olduğunu sınayan test ve REPLACE/silme sapmasını ölçen test (kaynak-saglik.workers.test.ts). Bu sayımı `COUNT(*)`'a çevirmeden ya da yazma türü eklemeden önce o testlere bakın.
//   vektor_bekleyen  `SELECT COUNT(*) FROM belge WHERE indeks_durumu = 'vektor_bekliyor'` (kısmi dizin `belge_vektor_bekliyor`; koşul metni dizinle birebir aynı olmalıdır: göç 0004).
//   dlq              `ARSIV_KUYRUK_OLU.metrics().backlogCount` (DLQ'nun üretici bağlaması). DLQ'nun tüketicisi YOKTUR: iletiler orada bekler. Bağlama yoksa, çağrı düşerse ya da yanıt biçimsizse `null` + not
//                    (`dlq_sayisi_okunamadi: <baglama_yok|zaman_asimi|okunamadi|gecersiz_yanit>`); uydurma 0 YOKTUR.
//
// İŞ DURUMLARI (`is_durumu`; adları yazıcılarla aynıdır, test denetler: yazıcı modüller Workflow sınıflarını getirdiğinden kapı bunları içe aktarmaz).
//   ice_aktarma `korpus_ice_aktarma`, tohum `mevzuat_tohum`: satırın İZİN LİSTESİNDEKİ düz alanları (+ `guncelleme`). Gelen satırda başka alan ya da iç içe değer olsa da çıktıya girmez.
//   takip `takip:son_gun`, `takip:son_ozet` (uyarı adları + sayılar), `takip:bekleyen` (aday sayısı), `takip:hatalar` (kalıcı kayıt sayıları + `gunler_yok` tarihleri). Hiç `takip:*` satırı yoksa `null`.
//   gece_vektor `gece_vektor_imleci` (rowid) ve `gece_vektor_hatalari` (kaç belgenin sayacı var, kaç belge atlandı): yalnız sayılar. Sayaç hata değil kuyruğa veriliştir (`kuyruk.ts`). Hiç satır yoksa `null`.
//   Biçimi bozuk bir SATIR (JSON olarak okunamıyor ya da nesne değil) o alanı `null` yapar, araç düşmez ve `arsiv_okunamadi: is_durumu:<satır adı>` notu düşer; satırın hiç olmaması (kayıt yok) not düşürmez ve okuma
//   hatası DEĞİLDİR. Geçerli bir satırdaki biçimi bozuk ALAN (ör. `takip:son_gun.gun` tarih değil) yalnız o alanı `null` yapar. Not düşen bozuk kayıt öğeyi `bozuk` YAPMAZ: D1 okuması başarılıdır, bozulma veridedir.
//
// KOTA. `kota` = altı kalemin (`d1_okunan_satir` ve `gomme_parca_aylik` dahil) `{kullanilan, tavan}` değeri (`kotaDurumu`; dönemi geçmiş akış kalemi 0 görünür). Kota bölümü `sicak_parca` sayımından SONRA okunur: sayımın kendi harcaması
// (uzlaştırılmış) görünür ve sonuç sıraya bağlı değildir. Her kalem BAĞIMSIZ doğrulanır (`kullanilan` ve `tavan` negatif olmayan güvenli tamsayı olmalı): bozuk bir
// kalem (kota API'si negatif/kesirli/metin değer üretemez; yalnız elle SQL ya da bozulma) yalnız kendisini `null` yapar ve `arsiv_okunamadi: kota:<kalem>` notu düşer; diğer kalemler, uyarılar ve kaynakların
// sağlık sonuçları etkilenmez (aracın tamamı düşmez). `kullanilan × 100 >= tavan × 80` olan her kalem için `kota_yuzde_80:<kalem>` uyarısı ve günlük satırı
// (`arsiv_kota_yuzde_80`; spec §8.1 "tavanın %80'inde günlüğe uyarı"; plan metni "geçen" der, spec "ulaşan"dır: spec geçerli) yazılır. Uyarı caveat DEĞİLDİR (operasyon bilgisi; sonuçlar doğrudur).
//
// HATA. Her okuma bağımsızdır, en çok `OKUMA_ZAMAN_ASIMI_MS` sürer (soğuk künye sayımı düşerse bir kez yinelenir) ve hatası yalnız kendi alanını `null` yapar. Düşen en az bir D1 okuması varsa öge `bozuk`tur (`arsiv_kolu_hata/beklenmeyen` caveat uyarısı, `kaynaklar_durumu`nda
// `arsiv` `erisilemedi`); hata iletisi ya da yığın ASLA yazılmaz (yalnız alan adı). DLQ sayısı yardımcı bilgidir: okunamaması öğeyi `bozuk` yapmaz. Fırlatmaz.
//
// Bu modül hafiftir ve düz Node'da yüklenebilir (Workflow/Workers AI sınıfı getirmez): `kota.ts`, `okuma-kotasi.ts`, `tipler.ts`.

import type { Env } from "../env";
import type { ArsivSagligi, Sebep } from "../tipler";
import type { ArsivBaglami } from "./baglam";
import { KOTA_KALEMLERI, kotaDurumu, type KotaKalemi } from "./kota";
import { OkumaKotasiDolu, okumaKotasiyla } from "./okuma-kotasi";
import { D1_OKUMA_TAHMINI_PARCA_SAYIMI } from "./tipler";

/** `is_durumu.ad`ları: yazıcılarla (`ice-aktarma/korpus.ts`, `ice-aktarma/mevzuat-tohum.ts`, `takip.ts`, `kuyruk.ts`) AYNI olmalıdır (kaynak-saglik.workers.test.ts denetler). */
export const IS_DURUMU_ADLARI = {
  ice_aktarma: "korpus_ice_aktarma",
  tohum: "mevzuat_tohum",
  takip_son_gun: "takip:son_gun",
  takip_son_ozet: "takip:son_ozet",
  takip_bekleyen: "takip:bekleyen",
  takip_hatalar: "takip:hatalar",
  gece_imleci: "gece_vektor_imleci",
  gece_hatalari: "gece_vektor_hatalari",
} as const;

/** Kota uyarısı eşiği (yüzde): `kullanilan × 100 >= tavan × KOTA_UYARI_YUZDESI`. Spec §8.1: "Tavanın %80'inde". */
export const KOTA_UYARI_YUZDESI = 80;
/** Uyarı adının öneki (`kota_yuzde_80:<kalem>`); `tipler.ts` `BILINEN_UYARI_ONEKLERI`nde, `zarf.schema.json` `x-bilinen-onekler`inde ve `zarf.py`de kayıtlıdır. */
export const KOTA_UYARI_ONEKI = "kota_yuzde_80:";
/** Arşiv ögesinin `arsiv_kolu_hata` uyarısı (kolların ortak "beklenmeyen" alt adı: `arsiv/kunye-kolu.ts`). */
export const ARSIV_HATA_UYARISI = "arsiv_kolu_hata/beklenmeyen";

/** Her okumanın en uzun süresi (ms). Aşan okuma düşmüş sayılır (alan `null`). */
export const OKUMA_ZAMAN_ASIMI_MS = 8000;

/** Arşiv ögesinin `payda_notu`: sayıların neyi saydığını söyler. */
export const ARSIV_PAYDA_NOTU =
  "Arşivin iç durumu: sicak_parca sıcak D1'deki metin parçası sayısıdır; soguk_kunye soğuk D1'deki karar künyesi sayısıdır (tablo yalnız eklenir: en büyük rowid; silme ya da yeniden yazma eklenirse sayı sapar); " +
  "vektor_bekleyen vektörü henüz üretilmemiş belgedir (FTS'te bulunur, anlam aramasında bulunmaz); gece_vektor.hata_sayaci hata sayısı değildir: vektör üretimi için kuyruğa verilen, bittiği " +
  "kayda henüz geçmemiş belge sayısıdır (on dakikada bir yenilenir, toplu dolumda 1.000'i bulması olağandır), 3 gece denenip bitmeyen belge atlanan'a geçer; dlq ölü mektup kuyruğundaki bekleyen iletidir (okunamıyorsa null); iletiler Cloudflare'in kuyruk " +
  "saklama süresi dolunca düşer, bu yüzden dlq: 0 geçmişte hiç hata olmadığı demek değildir (kalıcı iz: arsiv_kuyruk_olu_mektup günlük olayı). kota: akış kalemleri dönemle " +
  "sıfırlanır, stok kalemleri o an saklanan miktardır; d1_okunan_satir arşivin büyük D1 okumalarının (tam metin araması, soğuk künye sorguları, sicak_parca sayımı) gerçek okunan satır sayısıdır ve " +
  "dolunca o okumalar yapılmaz (arşiv kolu atlanır, canlı kaynak etkilenmez); gomme_parca_aylik ayda gömme (Workers AI) için gönderilen parça sayısıdır (ilk gömme ve yeniden gömme) ve dolunca yeni gömme yapılmaz: " +
  "belge vektörsüz (vektor_bekleyen) kalır, tam metin aramasında bulunur, sayaç ayın 18'inde sıfırlanır. Kaynak sitelere istek atılmaz.";

/** `sicak_parca` sayımı `d1_okunan_satir` kotası dolu olduğu için YAPILMADI (okuma düşmedi: öge bozuk değil); `sorgu_yorumu.notlar`a düşer. Ajana dönen metindir: dahili süreç adı taşımaz. */
export const SICAK_PARCA_ATLANDI_NOTU = "sicak_parca: sayım atlandı (d1_okunan_satir kotası dolu); sayım sıcak parça sayısı kadar satır okur";

/** `korpus_ice_aktarma` satırından çıktıya giren alanlar (korpus.ts `durumYaz` çağrıları). */
export const ICE_AKTARMA_ALANLARI: readonly string[] = [
  "durum",
  "dosya",
  "grup",
  "toplam_grup",
  "asama",
  "devam",
  "satir",
  "kunye",
  "atlanan_kimliksiz",
  "atlanan_kaynak_uyumsuz",
  "atlanan_metinsiz",
  "atlanan_cok_buyuk",
  "sicak",
  "sicak_atlandi",
  "sicak_hata",
];
/** `mevzuat_tohum` satırından çıktıya giren alanlar (mevzuat-tohum.ts `durumYaz` çağrıları). */
export const TOHUM_ALANLARI: readonly string[] = ["durum", "kaynak", "kaynaklar", "parti", "toplam_parti", "dosya", "satir", "toplam_satir", "deniz1923_belge", "mvdelibas_belge", "devam"];

/** Çıktıdaki metin değerinin en çok uzunluğu (daha uzun değer atılır). */
const METIN_AZAMI = 120;
/** `takip:son_ozet.uyarilar` ve `takip:hatalar.gunler_yok` için üst sınırlar. */
const UYARI_AZAMI = 50;
const GUN_AZAMI = 100;

const GUN_KALIBI = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const UYARI_ADI_KALIBI = /^[A-Za-z0-9_:/=.,-]{1,120}$/;

export type ArsivSaglikOkumasi = {
  arsiv: ArsivSagligi;
  /** `bozuk`: en az bir D1 okuması düştü (DLQ sayısı sayılmaz). */
  saglik: "saglikli" | "bozuk";
  /** `kota_yuzde_80:<kalem>` (KOTA_KALEMLERI sırası). */
  uyarilar: string[];
  /** `sorgu_yorumu.notlar`a eklenecekler. */
  notlar: string[];
  /** Düşen okumaların alan adları (boşsa `saglikli`). */
  okunamayan: string[];
  /** `okunamayan` doluysa `kaynaklar_durumu` sebebi: yalnız zaman aşımı varsa `zaman_asimi`, yoksa `baglanti_kesildi`. */
  sebep: Sebep | null;
};

type Okuma<T> = { tamam: true; deger: T } | { tamam: false; sebep: "zaman_asimi" | "hata" };

/** `sicak_parca` sayımı için "okuma kotası dolu, sorgu gönderilmedi" işareti (okuma hatası değildir). */
const KOTA_DOLU: unique symbol = Symbol("okuma_kotasi_dolu");

class OkumaZamanAsimi extends Error {}

/** `is`i en çok `ms` bekler; fırlatmaz (hata iletisi taşınmaz). */
async function dene<T>(is: () => Promise<T>, ms = OKUMA_ZAMAN_ASIMI_MS): Promise<Okuma<T>> {
  let zamanlayici: ReturnType<typeof setTimeout> | undefined;
  try {
    const deger = await Promise.race([
      is(),
      new Promise<never>((_, red) => {
        zamanlayici = setTimeout(() => red(new OkumaZamanAsimi()), ms);
      }),
    ]);
    return { tamam: true, deger };
  } catch (e) {
    return { tamam: false, sebep: e instanceof OkumaZamanAsimi ? "zaman_asimi" : "hata" };
  } finally {
    if (zamanlayici !== undefined) clearTimeout(zamanlayici);
  }
}

/** `dene`, düşerse bir kez daha: uzun süre sorulmamış soğuk D1 ilk okumada düşebiliyor (canlı, 2026-12-23: yinelenen okuma yanıt verdi). İlk düşüş günlüğe yazılır: yanıtta görünmez. */
async function ikiKezDene<T>(alan: string, is: () => Promise<T>, ms: number): Promise<Okuma<T>> {
  const ilk = await dene(is, ms);
  if (ilk.tamam) return ilk;
  gunluk({ olay: "arsiv_saglik_yineleme", alan, sebep: ilk.sebep });
  return dene(is, ms);
}

function gunluk(satir: Record<string, unknown>): void {
  try {
    console.log(JSON.stringify(satir));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

const sayiMi = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const nesneMi = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

function jsonOku(metin: string): unknown {
  try {
    return JSON.parse(metin) as unknown;
  } catch {
    return undefined;
  }
}

/** Okunabilir bir `is_durumu` satırı: değer JSON NESNESİdir (bozuk satır haritaya girmez; bkz. `arsivSagligiOku`). */
type DurumSatiri = { deger: Record<string, unknown>; guncelleme: string };

const gunMu = (x: unknown): x is string => typeof x === "string" && GUN_KALIBI.test(x);
const metinOrNull = (x: unknown): string | null => (typeof x === "string" && x.length <= METIN_AZAMI ? x : null);
const sayiOrNull = (x: unknown): number | null => (sayiMi(x) ? x : null);
const listeUzunlugu = (x: unknown): number => (Array.isArray(x) ? x.length : 0);

/** İzin listesindeki düz alanlar (+ `guncelleme`, ≤ `METIN_AZAMI` karakter: aşarsa `null`). Satır yoksa (kayıt yok ya da bozuk) `null`. */
function izinliAlanlar(satir: DurumSatiri | undefined, izinli: readonly string[]): Record<string, string | number | boolean | null> | null {
  if (satir === undefined) return null;
  const cikti: Record<string, string | number | boolean | null> = {};
  for (const ad of izinli) {
    if (!Object.hasOwn(satir.deger, ad)) continue;
    const v = satir.deger[ad];
    if (v === null || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= METIN_AZAMI)) cikti[ad] = v;
  }
  cikti.guncelleme = metinOrNull(satir.guncelleme);
  return cikti;
}

function takipOzeti(satirlar: Map<string, DurumSatiri>): ArsivSagligi["takip"] {
  const sonGun = satirlar.get(IS_DURUMU_ADLARI.takip_son_gun);
  const sonOzet = satirlar.get(IS_DURUMU_ADLARI.takip_son_ozet);
  const bekleyen = satirlar.get(IS_DURUMU_ADLARI.takip_bekleyen);
  const hatalar = satirlar.get(IS_DURUMU_ADLARI.takip_hatalar);
  if (sonGun === undefined && sonOzet === undefined && bekleyen === undefined && hatalar === undefined) return null;

  const gun = sonGun !== undefined && gunMu(sonGun.deger.gun) ? sonGun.deger.gun : null;

  let ozet: NonNullable<ArsivSagligi["takip"]>["son_ozet"] = null;
  if (sonOzet !== undefined) {
    const o = sonOzet.deger;
    const uyarilar: Record<string, number> = {};
    if (nesneMi(o.uyarilar)) {
      for (const [ad, n] of Object.entries(o.uyarilar).slice(0, UYARI_AZAMI)) if (UYARI_ADI_KALIBI.test(ad) && sayiMi(n)) uyarilar[ad] = n;
    }
    ozet = {
      zaman: metinOrNull(o.zaman),
      gun_ilk: gunMu(o.gun_ilk) ? o.gun_ilk : null,
      gun_son: gunMu(o.gun_son) ? o.gun_son : null,
      istek: sayiOrNull(o.istek),
      guncellenen: sayiOrNull(o.guncellenen),
      bekleyen: sayiOrNull(o.bekleyen),
      uyarilar,
    };
  }

  const aday = bekleyen !== undefined && Array.isArray(bekleyen.deger.liste) ? bekleyen.deger.liste.length : null;

  let hataSayilari: NonNullable<ArsivSagligi["takip"]>["hatalar"] = null;
  let gunlerYok: string[] = [];
  if (hatalar !== undefined) {
    const h = hatalar.deger;
    hataSayilari = { sayac: nesneMi(h.sayac) ? Object.keys(h.sayac).length : 0, atlanan: listeUzunlugu(h.atlanan), bulunamayan: listeUzunlugu(h.bulunamayan), kesilen: listeUzunlugu(h.kesilen) };
    if (Array.isArray(h.gunler_yok)) gunlerYok = h.gunler_yok.filter(gunMu).slice(-GUN_AZAMI);
  }

  return { son_gun: gun, son_ozet: ozet, bekleyen: aday, hatalar: hataSayilari, gunler_yok: gunlerYok };
}

function geceOzeti(satirlar: Map<string, DurumSatiri>): ArsivSagligi["gece_vektor"] {
  const imlec = satirlar.get(IS_DURUMU_ADLARI.gece_imleci);
  const hatalar = satirlar.get(IS_DURUMU_ADLARI.gece_hatalari);
  if (imlec === undefined && hatalar === undefined) return null;
  const h = hatalar?.deger;
  return {
    imlec: imlec === undefined ? null : sayiOrNull(imlec.deger.rowid),
    hata_sayaci: h !== undefined && nesneMi(h.sayac) ? Object.keys(h.sayac).length : 0,
    atlanan: h === undefined ? 0 : listeUzunlugu(h.atlanan),
  };
}

/** DLQ derinliği: `{deger}` ya da okunamama sebebi (`dlq_sayisi_okunamadi: <sebep>`). Fırlatmaz. */
async function dlqOku(ab: ArsivBaglami, zamanAsimiMs: number): Promise<{ deger: number } | { sebep: "baglama_yok" | "zaman_asimi" | "okunamadi" | "gecersiz_yanit" }> {
  // Tip (`Env`) bağlamayı zorunlu ve yalnız `metrics()` taşıyan olarak bildirir; çalışma zamanında (testte, yanlış yapılandırmada) eksik/biçimsiz olabilir: koruma yine de gerekir.
  const kuyruk: Env["ARSIV_KUYRUK_OLU"] | null | undefined = ab.env.ARSIV_KUYRUK_OLU;
  if (kuyruk === undefined || kuyruk === null) return { sebep: "baglama_yok" };
  if (typeof kuyruk.metrics !== "function") return { sebep: "okunamadi" };
  const o = await dene((): Promise<unknown> => kuyruk.metrics(), zamanAsimiMs);
  if (!o.tamam) return { sebep: o.sebep === "zaman_asimi" ? "zaman_asimi" : "okunamadi" };
  const sayi = nesneMi(o.deger) ? o.deger.backlogCount : undefined;
  return sayiMi(sayi) ? { deger: sayi } : { sebep: "gecersiz_yanit" };
}

/**
 * Arşivin sağlık bölümü. ASLA fırlatmaz (`ab.env`'in D1 bağlamaları açık olmalıdır: arşiv kapalıysa çağrılmaz). Hiçbir yazma, kaynak isteği, gömme ya da Vectorize çağrısı yapmaz.
 * `okumaZamanAsimiMs`: @internal yalnız testler (asılı bir okumayı kısa sürede sınamak için); üretimde verilmez.
 */
export async function arsivSagligiOku(ab: ArsivBaglami, okumaZamanAsimiMs: number = OKUMA_ZAMAN_ASIMI_MS): Promise<ArsivSaglikOkumasi> {
  const sicak = ab.env.ARSIV_SICAK;
  const soguk = ab.env.ARSIV_SOGUK;
  const adlar = Object.values(IS_DURUMU_ADLARI);

  const [parca, bekleyen, kunye, durumlar, dlq] = await Promise.all([
    // Sayım sıcak parça sayısı kadar satır okur: `d1_okunan_satir` kotasından ayrılır (dolu ise `KOTA_DOLU`, sorgu gönderilmez).
    dene(async () => {
      try {
        return await okumaKotasiyla(ab, D1_OKUMA_TAHMINI_PARCA_SAYIMI, () => sicak.prepare("SELECT COUNT(*) AS n FROM parca").all<{ n: number }>());
      } catch (e) {
        if (e instanceof OkumaKotasiDolu) return KOTA_DOLU;
        throw e;
      }
    }, okumaZamanAsimiMs),
    dene(() => sicak.prepare("SELECT COUNT(*) AS n FROM belge WHERE indeks_durumu = 'vektor_bekliyor'").first<{ n: number }>(), okumaZamanAsimiMs),
    ikiKezDene("soguk_kunye", () => soguk.prepare("SELECT MAX(rowid) AS n FROM kunye").first<{ n: number | null }>(), okumaZamanAsimiMs),
    dene(
      () =>
        sicak
          .prepare(`SELECT ad, deger_json, guncelleme FROM is_durumu WHERE ad IN (${adlar.map((_, i) => `?${i + 1}`).join(", ")})`)
          .bind(...adlar)
          .all<{ ad: string; deger_json: string; guncelleme: string }>(),
      okumaZamanAsimiMs,
    ),
    dlqOku(ab, okumaZamanAsimiMs),
  ]);
  // Kota bölümü sayımın uzlaştırılmış harcamasını da gösterir: sayımdan SONRA okunur.
  const kota = await dene(() => kotaDurumu(sicak, ab.saat()), okumaZamanAsimiMs);

  const okunamayan: string[] = [];
  const zamanAsimlari: string[] = [];
  /** `arsiv_okunamadi` notundaki adlar: düşen okumalar (`okunamayan`) + okunan ama biçimi bozuk kayıtlar (`is_durumu:<ad>`, `kota:<kalem>`; öğeyi bozuk YAPMAZ). Okuma sırasıyla birikir. */
  const notAlanlari: string[] = [];
  const dusen = (alan: string, o: Okuma<unknown>): void => {
    if (o.tamam) return;
    okunamayan.push(alan);
    notAlanlari.push(alan);
    if (o.sebep === "zaman_asimi") zamanAsimlari.push(alan);
  };

  let sicakParca: number | null = null;
  let sayimAtlandi = false;
  if (parca.tamam) {
    const sayim = parca.deger;
    if (sayim === KOTA_DOLU) {
      sayimAtlandi = true; // okuma kotası dolu: sayım yapılmadı (null); okuma hatası değil
    } else {
      sicakParca = sayiOrNull(sayim.results[0]?.n);
      gunluk({ olay: "arsiv_saglik_okuma", parca_rows_read: sayiOrNull(sayim.meta?.rows_read), sure_ms: typeof sayim.meta?.duration === "number" ? Math.round(sayim.meta.duration) : null });
    }
  }
  dusen("sicak_parca", parca);

  let sogukKunye: number | null = null;
  if (kunye.tamam) sogukKunye = kunye.deger === null ? 0 : (sayiOrNull(kunye.deger.n) ?? 0); // boş tablo: MAX(rowid) NULL
  dusen("soguk_kunye", kunye);

  const vektorBekleyen = bekleyen.tamam ? sayiOrNull(bekleyen.deger?.n) : null;
  dusen("vektor_bekleyen", bekleyen);

  const satirlar = new Map<string, DurumSatiri>();
  if (durumlar.tamam) {
    const bozukSatirlar = new Set<string>();
    for (const s of durumlar.deger.results) {
      const deger = jsonOku(s.deger_json);
      if (nesneMi(deger) && typeof s.guncelleme === "string") satirlar.set(s.ad, { deger, guncelleme: s.guncelleme });
      else bozukSatirlar.add(s.ad); // JSON değil, nesne değil (dizi, null, sayı…) ya da `guncelleme` metin değil: satır "var ama bozuk"
    }
    // Not sırası D1 sonuç sırasından bağımsızdır: `IS_DURUMU_ADLARI` sırası.
    for (const ad of adlar) if (bozukSatirlar.has(ad)) notAlanlari.push(`is_durumu:${ad}`);
  }
  dusen("is_durumu", durumlar);

  const uyarilar: string[] = [];
  const yuzdeler: string[] = [];
  let kotaBolumu: ArsivSagligi["kota"] = null;
  if (kota.tamam) {
    // Kalem başına güvenli okuma: bozuk (negatif, kesirli, metin…) bir kalem yalnız kendisini null yapar; aracın geri kalanı etkilenmez.
    const bolum = {} as NonNullable<ArsivSagligi["kota"]>;
    for (const kalem of KOTA_KALEMLERI as readonly KotaKalemi[]) {
      const { kullanilan, tavan } = kota.deger[kalem];
      if (!sayiMi(kullanilan) || !sayiMi(tavan)) {
        bolum[kalem] = null;
        notAlanlari.push(`kota:${kalem}`);
        continue;
      }
      bolum[kalem] = { kullanilan, tavan };
      if (tavan > 0 && kullanilan * 100 >= tavan * KOTA_UYARI_YUZDESI) {
        uyarilar.push(`${KOTA_UYARI_ONEKI}${kalem}`);
        yuzdeler.push(`${kalem} %${Math.floor((kullanilan * 100) / tavan)}`);
        gunluk({ olay: "arsiv_kota_yuzde_80", kalem, kullanilan, tavan });
      }
    }
    kotaBolumu = bolum;
  }
  dusen("kota", kota);

  const notlar: string[] = [];
  if (sayimAtlandi) notlar.push(SICAK_PARCA_ATLANDI_NOTU);
  if (yuzdeler.length > 0) notlar.push(`kota_yuzde_80: ${yuzdeler.join(", ")}`);
  if (notAlanlari.length > 0) notlar.push(`arsiv_okunamadi: ${notAlanlari.join(", ")}`);
  let dlqSayisi: number | null = null;
  if ("deger" in dlq) dlqSayisi = dlq.deger;
  else notlar.push(`dlq_sayisi_okunamadi: ${dlq.sebep}`);

  const arsiv: ArsivSagligi = {
    sicak_parca: sicakParca,
    soguk_kunye: sogukKunye,
    vektor_bekleyen: vektorBekleyen,
    dlq: dlqSayisi,
    gece_vektor: durumlar.tamam ? geceOzeti(satirlar) : null,
    ice_aktarma: durumlar.tamam ? izinliAlanlar(satirlar.get(IS_DURUMU_ADLARI.ice_aktarma), ICE_AKTARMA_ALANLARI) : null,
    tohum: durumlar.tamam ? izinliAlanlar(satirlar.get(IS_DURUMU_ADLARI.tohum), TOHUM_ALANLARI) : null,
    takip: durumlar.tamam ? takipOzeti(satirlar) : null,
    kota: kotaBolumu,
  };
  const sebep: Sebep | null = okunamayan.length === 0 ? null : zamanAsimlari.length === okunamayan.length ? "zaman_asimi" : "baglanti_kesildi";
  return { arsiv, saglik: okunamayan.length === 0 ? "saglikli" : "bozuk", uyarilar, notlar, okunamayan, sebep };
}
