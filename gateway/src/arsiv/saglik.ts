// Arşiv sağlık bölümü (Görev 13; spec §6 "kaynak_saglik", §8.1): `kaynak_saglik` aracının `kaynak: "arsiv"` ögesindeki `arsiv` alanını İÇ durumdan kurar.
//
// YALNIZ İÇ DURUM OKUNUR: sıcak ve soğuk D1 (sayılar), `is_durumu` satırları (iş durumları), `kota` sayaçları (`kota.ts` `kotaDurumu`: kota tablosuna başka yerden SQL yazılmaz/okunmaz) ve DLQ derinliği
// (`Queue.metrics()`) ve makale deposunun nesne listesi (R2 `list`, nesneler açılmaz: `doktrin/depo-durumu.ts`). Kaynak sitelere, Hugging Face'e, Workers AI'a ve Vectorize'a HİÇ gidilmez (`ArsivBaglami`nın `hf`, `embed`, `vektor` dikişlerine dokunulmaz; testle korunur).
// `arsivSagligiOku` hiçbir şey yazmaz (yazan yalnız gece adımının `saglikSayiminiYaz`ıdır). Sorgu metni, belge metni ve kimlik listeleri okunmaz/yazılmaz: yalnız sayılar, durum adları ve tarihler.
//
// SAYILAR.
//   sicak_parca      `SELECT COUNT(*) FROM parca`; aynı deyim anlam aramasında hiç çıkmayacak belgeleri de sayar (`indeks_durumu = 'yalniz_fts'`, Resmî Gazete dışında: ≈ 24 bin satır; sayı nottadır). Sıcak katman tavanlıdır (≈ 215–290 bin parça), ama sayım o kadar satır OKUR: her sayım D1 `rows_read` harcar (sıcak parça sayısı kadar). Son inceleme R1 I-1: bu okuma
//                    `d1_okunan_satir` akış kaleminden AYRILIR (`okuma-kotasi.ts`: tahmin `D1_OKUMA_TAHMINI_PARCA_SAYIMI` ön ayrılır, sayımdan sonra gerçek `rows_read` ile uzlaştırılır) ve okunan satır sayısı günlüğe de
//                    yazılır (`arsiv_saglik_okuma`.`parca_rows_read`). Sayaç DOLUYSA sayım YAPILMAZ: `sicak_parca` null, `SICAK_PARCA_ATLANDI_NOTU` notu düşer; bu bir okuma hatası DEĞİLDİR (öge `bozuk` olmaz).
//                    GECE SAYIMI: tablo soğuk D1'de 8–10 sn sürer. Gece adımı sonunda sayımı `is_durumu`nun `saglik_sayimi` satırına yazar (`saglikSayiminiYaz`); satır `GECE_SAYIMI_OMRU_MS`ten taze ve `n` > 0 ise tablo okunmaz,
//                    zamanı notta yazar. Satır yoksa, eskiyse, bozuksa ya da sıfır yazılmışsa (`arsiv_bos` yanlış alarmı olmasın) aşağıdaki canlı sayım yapılır.
//                    Canlı sayımın sonucu isolate içinde `SAYIM_OMRU_MS` (5 dakika) tutulur, D1 bağlamasına göre: döngüyle çağıran istemci tabloyu her seferinde okutmaz. Yalnız başarılı ve sıfırdan büyük sayım tutulur; `is_durumu`,
//                    kota ve öbür okumalar her çağrıda tazedir.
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
//   hatası DEĞİLDİR. Geçerli bir satırdaki biçimi bozuk ALAN (ör. `takip:son_gun.gun` tarih değil) yalnız o alanı `null` yapar; bir uyarı ondan çıkarılıyorsa aynı not düşer (`bicimsiz`) ve ipucu ihtiyat olur. Not düşen bozuk kayıt öğeyi `bozuk` YAPMAZ: D1 okuması başarılıdır, bozulma veridedir.
//
// UYARILAR (`saglik-uyarilari.ts`): geride kalan takip, düşen zamanlanmış iş (`is:<ad>`, `is-izi.ts`), duran yükleme, ölü ileti, eskiyen nöbet, boş arşiv. Hiçbiri öğeyi `bozuk` yapmaz: `saglik` yalnız okumanın sonucudur.
//
// KOTA. `kota` = altı kalemin (`d1_okunan_satir` ve `gomme_parca_aylik` dahil) `{kullanilan, tavan}` değeri (`kotaDurumu`; dönemi geçmiş akış kalemi 0 görünür). Kota bölümü `sicak_parca` sayımından SONRA okunur: sayımın kendi harcaması
// (uzlaştırılmış) görünür ve sonuç sıraya bağlı değildir. Her kalem BAĞIMSIZ doğrulanır (`kullanilan` ve `tavan` negatif olmayan güvenli tamsayı olmalı): bozuk bir
// kalem (kota API'si negatif/kesirli/metin değer üretemez; yalnız elle SQL ya da bozulma) yalnız kendisini `null` yapar ve `arsiv_okunamadi: kota:<kalem>` notu düşer; diğer kalemler, uyarılar ve kaynakların
// sağlık sonuçları etkilenmez (aracın tamamı düşmez). Dolan kalem `kota_dolu:<kalem>` (caveat; sonucu notta), `kullanilan × 100 >= tavan × 80` olan öbür kalemler `kota_yuzde_80:<kalem>` uyarısı alır (`d1_yazilan_satir`da ikisi de toplu yükleme sınırından sonrasıdır: `kotaPayi`); ikisinde de günlük satırı
// (`arsiv_kota_yuzde_80`; spec §8.1 "tavanın %80'inde günlüğe uyarı"; plan metni "geçen" der, spec "ulaşan"dır: spec geçerli) yazılır. `kota_yuzde_80` caveat DEĞİLDİR (operasyon bilgisi; sonuçlar doğrudur).
//
// HATA. Her okuma bağımsızdır, en çok `OKUMA_ZAMAN_ASIMI_MS` sürer (soğuk künye sayımı düşerse bir kez yinelenir) ve hatası yalnız kendi alanını `null` yapar. Düşen en az bir D1 okuması varsa öge `bozuk`tur (`arsiv_kolu_hata/beklenmeyen` caveat uyarısı, `kaynaklar_durumu`nda
// `arsiv` `erisilemedi`); hata iletisi ya da yığın ASLA yazılmaz (yalnız alan adı). DLQ sayısı ve makale deposunun durumu yardımcı bilgidir: okunamamaları öğeyi `bozuk` yapmaz. Fırlatmaz.
//
// Bu modül hafiftir ve düz Node'da yüklenebilir (Workflow/Workers AI sınıfı getirmez): `doktrin/depo-durumu.ts`, `is-izi.ts`, `kota.ts`, `okuma-kotasi.ts`, `olu-ileti-izi.ts`, `saglik-uyarilari.ts`, `tipler.ts`.

import { doktrinDurumNotu } from "../doktrin/depo-durumu";
import { gunMu } from "../gun";
import type { Env } from "../env";
import { istanbulZamani, type ArsivSagligi, type Sebep } from "../tipler";
import type { ArsivBaglami } from "./baglam";
import { IS_IZI_ONEKI, ZAMANLI_ISLER } from "./is-izi";
import { KOTA_KALEMLERI, kotaDurumu, type KotaKalemi } from "./kota";
import { OkumaKotasiDolu, okumaKotasiyla } from "./okuma-kotasi";
import { OLU_ILETILER_ADI } from "./olu-ileti-izi";
import { durumUyarilari, kotaDoluNotu, kotaPayi, kotaYuzdeNotu, NOBET_DURUM_ADI, yuklemeSiniriNotu, type DurumSatiri } from "./saglik-uyarilari";
import { D1_OKUMA_TAHMINI_PARCA_SAYIMI } from "./tipler";

/** `is_durumu.ad`ları: yazıcılarla (`ice-aktarma/korpus.ts`, `ice-aktarma/mevzuat-tohum.ts`, `takip.ts`, `kuyruk.ts`, `uyum/nobet.ts`) AYNI olmalıdır (kaynak-saglik.workers.test.ts denetler). */
export const IS_DURUMU_ADLARI = {
  ice_aktarma: "korpus_ice_aktarma",
  tohum: "mevzuat_tohum",
  takip_son_gun: "takip:son_gun",
  takip_son_ozet: "takip:son_ozet",
  takip_bekleyen: "takip:bekleyen",
  takip_hatalar: "takip:hatalar",
  gece_imleci: "gece_vektor_imleci",
  gece_hatalari: "gece_vektor_hatalari",
  olu_iletiler: OLU_ILETILER_ADI,
  nobet: NOBET_DURUM_ADI,
  sayim: "saglik_sayimi",
} as const;

/** Kota uyarısı eşiği (yüzde): `kullanilan × 100 >= tavan × KOTA_UYARI_YUZDESI`; ikisi de `kotaPayi`nın verdiği ölçüdür. Spec §8.1: "Tavanın %80'inde". */
export const KOTA_UYARI_YUZDESI = 80;
/** Uyarı adının öneki (`kota_yuzde_80:<kalem>`); `tipler.ts` `BILINEN_UYARI_ONEKLERI`nde, `zarf.schema.json` `x-bilinen-onekler`inde ve `zarf.py`de kayıtlıdır. */
export const KOTA_UYARI_ONEKI = "kota_yuzde_80:";
/** Tavanı dolan kalemin uyarı öneki; aynı kaleme `kota_yuzde_80` düşmez. */
export const KOTA_DOLU_ONEKI = "kota_dolu:";
/** Arşiv ögesinin `arsiv_kolu_hata` uyarısı (kolların ortak "beklenmeyen" alt adı: `arsiv/kunye-kolu.ts`). */
export const ARSIV_HATA_UYARISI = "arsiv_kolu_hata/beklenmeyen";

/** Her okumanın en uzun süresi (ms). Aşan okuma düşmüş sayılır (alan `null`). */
export const OKUMA_ZAMAN_ASIMI_MS = 8000;

/** Arşiv ögesinin `payda_notu`: sayıların neyi saydığını söyler. */
export const ARSIV_PAYDA_NOTU =
  "Arşivin iç durumu: sicak_parca metin parçası (son gece sayımı; yoksa o anki), soguk_kunye karar künyesi, vektor_bekleyen anlam aramasında daha çıkmayan belgedir. " +
  "gece_vektor.hata_sayaci hata sayısı değildir: vektörü kuyruktaki belgedir; 3 gece bitmeyen atlanan'a geçer. " +
  "dlq ölü iletidir: saklama süresi dolunca düşer, 0 geçmişte hata olmadığını göstermez. d1_okunan_satir arşivin okuduğu satırdır.";

/** Gece sayımı bundan eskiyse kullanılmaz: bir gece atlanmış demektir. */
const GECE_SAYIMI_OMRU_MS = 36 * 60 * 60_000;

/** `sicak_parca` sayımı `d1_okunan_satir` kotası dolu olduğu için YAPILMADI (okuma düşmedi: öge bozuk değil); `sorgu_yorumu.notlar`a düşer. Ajana dönen metindir: dahili süreç adı taşımaz. */
export const SICAK_PARCA_ATLANDI_NOTU = "sicak_parca sayılmadı: d1_okunan_satir kotası dolu";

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

const UYARI_ADI_KALIBI = /^[A-Za-z0-9_:/=.,-]{1,120}$/;

export type ArsivSaglikOkumasi = {
  arsiv: ArsivSagligi;
  /** `bozuk`: en az bir D1 okuması düştü (DLQ sayısı sayılmaz). */
  saglik: "saglikli" | "bozuk";
  /** `saglik-uyarilari.ts` uyarıları, ardından kota (KOTA_KALEMLERI sırası). */
  uyarilar: string[];
  /** Notlarda, uyarı adı caveat olmasa da ihtiyat gerektiren bilgi var. */
  ihtiyat: boolean;
  /** `sorgu_yorumu.notlar`a eklenecekler. */
  notlar: string[];
  /** Düşen okumaların alan adları (boşsa `saglikli`). */
  okunamayan: string[];
  /** `okunamayan` doluysa `kaynaklar_durumu` sebebi: yalnız zaman aşımı varsa `zaman_asimi`, yoksa `baglanti_kesildi`. */
  sebep: Sebep | null;
};

type Okuma<T> = { tamam: true; deger: T } | { tamam: false; sebep: "zaman_asimi" | "hata" };

/** `sicak_parca` sayımı için "okuma kotası dolu, sorgu gönderilmedi" işareti (okuma hatası değildir). */
const KOTA_DOLU: unique symbol = Symbol();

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

const metinOrNull = (x: unknown): string | null => (typeof x === "string" && x.length <= METIN_AZAMI ? x : null);
const sayiOrNull = (x: unknown): number | null => (sayiMi(x) ? x : null);
const listeUzunlugu = (x: unknown): number => (Array.isArray(x) ? x.length : 0);
const gunOrNull = (x: unknown): string | null => (gunMu(x) ? x : null);
const alanSayisi = (x: unknown): number => Object.keys(Object(x) as object).length;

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
  if (!(sonGun || sonOzet || bekleyen || hatalar)) return null;

  const gun = gunOrNull(sonGun?.deger.gun);

  let ozet: NonNullable<ArsivSagligi["takip"]>["son_ozet"] = null;
  if (sonOzet !== undefined) {
    const o = sonOzet.deger;
    const uyarilar: Record<string, number> = {};
    for (const [ad, n] of Object.entries(Object(o.uyarilar) as object).slice(0, UYARI_AZAMI)) if (UYARI_ADI_KALIBI.test(ad) && sayiMi(n)) uyarilar[ad] = n;
    ozet = {
      zaman: metinOrNull(o.zaman),
      gun_ilk: gunOrNull(o.gun_ilk),
      gun_son: gunOrNull(o.gun_son),
      istek: sayiOrNull(o.istek),
      guncellenen: sayiOrNull(o.guncellenen),
      tazelenen: sayiOrNull(o.tazelenen),
      bekleyen: sayiOrNull(o.bekleyen),
      uyarilar,
    };
  }

  const liste = bekleyen?.deger.liste;
  const aday = Array.isArray(liste) ? liste.length : null;

  let hataSayilari: NonNullable<ArsivSagligi["takip"]>["hatalar"] = null;
  let gunlerYok: string[] = [];
  if (hatalar !== undefined) {
    const h = hatalar.deger;
    hataSayilari = { sayac: alanSayisi(h.sayac), atlanan: listeUzunlugu(h.atlanan), bulunamayan: listeUzunlugu(h.bulunamayan), kesilen: listeUzunlugu(h.kesilen) };
    if (Array.isArray(h.gunler_yok)) gunlerYok = h.gunler_yok.filter(gunMu).slice(-GUN_AZAMI);
  }

  return { son_gun: gun, son_ozet: ozet, bekleyen: aday, hatalar: hataSayilari, gunler_yok: gunlerYok };
}

function geceOzeti(satirlar: Map<string, DurumSatiri>): ArsivSagligi["gece_vektor"] {
  const imlec = satirlar.get(IS_DURUMU_ADLARI.gece_imleci);
  const hatalar = satirlar.get(IS_DURUMU_ADLARI.gece_hatalari);
  if (imlec === undefined && hatalar === undefined) return null;
  const h = hatalar?.deger ?? {};
  return {
    imlec: sayiOrNull(imlec?.deger.rowid),
    hata_sayaci: alanSayisi(h.sayac),
    atlanan: listeUzunlugu(h.atlanan),
  };
}

type Sayim = { n: number; yalniz_fts: number };
const SAYIM_OMRU_MS = 5 * 60_000;
let sayimlar = new WeakMap<D1Database, { ms: number; sayim: Sayim }>();
/** Yalnız sınamalar içindir: aynı D1 bağlamasını paylaşırlar. */
export const saglikSayimlariniBosalt = (): void => void (sayimlar = new WeakMap());

/** `sicak_parca` ve anlam aramasına hiç girmeyecek belgeler (Resmî Gazete künyeleri bilerek öyledir: sayılmaz). İkisi de tabloyu okur: tek deyim, tek kota ayırması. */
const SAYIM_SQL = "SELECT (SELECT COUNT(*) FROM parca) AS n, (SELECT COUNT(*) FROM belge WHERE indeks_durumu = 'yalniz_fts' AND tur <> 'rg') AS yalniz_fts";

/** Sayımı yapar; okuma kotası ayrılır (dolu ise `OkumaKotasiDolu`). */
async function sayimOku(ab: ArsivBaglami): Promise<Sayim | undefined> {
  const { results, meta } = await okumaKotasiyla(ab, D1_OKUMA_TAHMINI_PARCA_SAYIMI, () => ab.env.ARSIV_SICAK.prepare(SAYIM_SQL).all<Sayim>());
  gunluk({ olay: "arsiv_saglik_okuma", parca_rows_read: sayiOrNull(meta?.rows_read), sure_ms: typeof meta?.duration === "number" ? Math.round(meta.duration) : null });
  return results[0];
}

/** Gece adımının sonu: sayımı `is_durumu`na yazar. Fırlatabilir (çağıran yakalar). */
export async function saglikSayiminiYaz(ab: ArsivBaglami): Promise<void> {
  const sayim = await sayimOku(ab);
  if (sayim === undefined) return;
  const zaman = ab.saat().toISOString();
  await ab.env.ARSIV_SICAK.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme")
    .bind(IS_DURUMU_ADLARI.sayim, JSON.stringify({ n: sayim.n, yalniz_fts: sayim.yalniz_fts, zaman }), zaman)
    .run();
}

/** Kullanılabilir gece sayımı; yoksa, eskiyse, biçimsizse ya da `n` sıfırsa `null` (canlı sayılır). */
function geceSayimi(satirlar: readonly { ad: string; deger_json: string }[], simdi: number): (Sayim & { zaman: number }) | null {
  const deger = jsonOku(satirlar.find((s) => s.ad === IS_DURUMU_ADLARI.sayim)?.deger_json ?? "null");
  if (!nesneMi(deger) || !sayiMi(deger.n) || !sayiMi(deger.yalniz_fts) || typeof deger.zaman !== "string") return null;
  const zaman = Date.parse(deger.zaman);
  return deger.n > 0 && simdi - zaman <= GECE_SAYIMI_OMRU_MS ? { n: deger.n, yalniz_fts: deger.yalniz_fts, zaman } : null;
}

/** DLQ derinliği: `{deger}` ya da okunamama sebebi (`dlq_sayisi_okunamadi: <sebep>`). Fırlatmaz. */
async function dlqOku(ab: ArsivBaglami, zamanAsimiMs: number): Promise<{ deger: number } | { sebep: "baglama_yok" | "zaman_asimi" | "okunamadi" | "gecersiz_yanit" }> {
  // Tip (`Env`) bağlamayı zorunlu ve yalnız `metrics()` taşıyan olarak bildirir; çalışma zamanında (testte, yanlış yapılandırmada) eksik/biçimsiz olabilir: koruma yine de gerekir.
  const kuyruk: Env["ARSIV_KUYRUK_OLU"] | null | undefined = ab.env.ARSIV_KUYRUK_OLU;
  if (kuyruk === undefined || kuyruk === null) return { sebep: "baglama_yok" };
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
  const adlar: string[] = [...Object.values(IS_DURUMU_ADLARI), ...Object.keys(ZAMANLI_ISLER).map((ad) => `${IS_IZI_ONEKI}${ad}`)];
  const simdi = ab.saat();

  // Sayım bu okumayı bekler: gece sayımı aynı sorgunun satırlarındadır.
  const durumSozu = dene(
    () =>
      sicak
        .prepare(`SELECT ad, deger_json, guncelleme FROM is_durumu WHERE ad IN (${adlar.map((_, i) => `?${i + 1}`).join(", ")})`)
        .bind(...adlar)
        .all<{ ad: string; deger_json: string; guncelleme: string }>(),
    okumaZamanAsimiMs,
  );
  let geceZamani: number | null = null;
  // Sayım sıcak parça sayısı kadar satır okur: `d1_okunan_satir` kotasından ayrılır (dolu ise `KOTA_DOLU`, sorgu gönderilmez).
  const parcaSozu = durumSozu.then((d) => {
    // Durum satırları süresinde gelmediyse aynı D1'den bir de sayım beklenmez.
    if (!d.tamam && d.sebep === "zaman_asimi") return d;
    const gece = d.tamam ? geceSayimi(d.deger.results, simdi.getTime()) : null;
    if (gece !== null) {
      geceZamani = gece.zaman;
      return { tamam: true as const, deger: gece };
    }
    return dene(async () => {
      const tutulan = sayimlar.get(sicak);
      if (tutulan !== undefined && simdi.getTime() - tutulan.ms < SAYIM_OMRU_MS) return tutulan.sayim;
      try {
        const sayim = await sayimOku(ab);
        if (sayim !== undefined && sayim.n > 0) sayimlar.set(sicak, { ms: simdi.getTime(), sayim });
        return sayim;
      } catch (e) {
        if (e instanceof OkumaKotasiDolu) return KOTA_DOLU;
        throw e;
      }
    }, okumaZamanAsimiMs);
  });

  const [parca, bekleyen, kunye, durumlar, dlq, makale] = await Promise.all([
    parcaSozu,
    dene(() => sicak.prepare("SELECT COUNT(*) AS n FROM belge WHERE indeks_durumu = 'vektor_bekliyor'").first<{ n: number }>(), okumaZamanAsimiMs),
    ikiKezDene("soguk_kunye", () => soguk.prepare("SELECT MAX(rowid) AS n FROM kunye").first<{ n: number | null }>(), okumaZamanAsimiMs),
    durumSozu,
    dlqOku(ab, okumaZamanAsimiMs),
    dene(() => doktrinDurumNotu(ab.env.ARSIV_PAKET, istanbulZamani(simdi).slice(0, 10)), okumaZamanAsimiMs),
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
  let yalnizFts: number | null = null;
  let sayimAtlandi = false;
  if (parca.tamam) {
    const sayim = parca.deger;
    if (sayim === KOTA_DOLU) {
      sayimAtlandi = true; // okuma kotası dolu: sayım yapılmadı (null); okuma hatası değil
    } else {
      sicakParca = sayiOrNull(sayim?.n);
      yalnizFts = sayiOrNull(sayim?.yalniz_fts);
    }
  }
  dusen("sicak_parca", parca);

  let sogukKunye: number | null = null;
  if (kunye.tamam) sogukKunye = kunye.deger === null ? 0 : (sayiOrNull(kunye.deger.n) ?? 0); // boş tablo: MAX(rowid) NULL
  dusen("soguk_kunye", kunye);

  const vektorBekleyen = bekleyen.tamam ? sayiOrNull(bekleyen.deger?.n) : null;
  dusen("vektor_bekleyen", bekleyen);

  const satirlar = new Map<string, DurumSatiri>();
  const bozuk: string[] = [];
  if (durumlar.tamam) {
    for (const s of durumlar.deger.results) {
      const deger = jsonOku(s.deger_json);
      if (nesneMi(deger) && typeof s.guncelleme === "string") satirlar.set(s.ad, { deger, guncelleme: s.guncelleme });
      else bozuk.push(s.ad); // JSON değil, nesne değil (dizi, null, sayı…) ya da `guncelleme` metin değil: satır "var ama bozuk"
    }
    // Not sırası D1 sonuç sırasından bağımsızdır: `IS_DURUMU_ADLARI` sırası.
  }
  dusen("is_durumu", durumlar);

  const kotaUyarilari: string[] = [];
  const dolanlar: string[] = [];
  const yuzdeler: string[] = [];
  const olaganlar: string[] = [];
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
      const pay = kotaPayi(kalem, kullanilan, tavan);
      if (pay.tavan > 0 && pay.kullanilan * 100 >= pay.tavan * KOTA_UYARI_YUZDESI) {
        const doluNotu = kotaDoluNotu(kalem, kullanilan, tavan);
        kotaUyarilari.push(`${doluNotu === null ? KOTA_UYARI_ONEKI : KOTA_DOLU_ONEKI}${kalem}`);
        if (doluNotu === null) yuzdeler.push(kotaYuzdeNotu(kalem, kullanilan, tavan, simdi));
        else dolanlar.push(doluNotu);
        gunluk({ olay: "arsiv_kota_yuzde_80", kalem, kullanilan, tavan });
      } else {
        const not = yuklemeSiniriNotu(kalem, kullanilan, tavan, simdi);
        if (not !== null) olaganlar.push(not);
      }
    }
    kotaBolumu = bolum;
  }
  dusen("kota", kota);

  const dlqSayisi = "deger" in dlq ? dlq.deger : null;
  // `is_durumu` okunamadıysa `satirlar` boştur: aşağıdaki bölümler null olur.
  const takip = takipOzeti(satirlar);
  const durum = durumUyarilari({ sicak_parca: sicakParca, dlq: dlqSayisi, yalnizFts, kotaUyarilari }, { satirlar, bozuk, okundu: durumlar.tamam }, IS_DURUMU_ADLARI, simdi);
  notAlanlari.push(...[...bozuk, ...durum.bicimsiz].map((ad) => `is_durumu:${ad}`));
  const notlar = [...durum.notlar, makale.tamam ? makale.deger : "Makale deposu okunamadı.", ...dolanlar];
  if (sayimAtlandi) notlar.push(SICAK_PARCA_ATLANDI_NOTU);
  if (geceZamani !== null) notlar.push(`sicak_parca son gece sayımıdır (${istanbulZamani(geceZamani)}).`);
  if (yuzdeler.length > 0) notlar.push(`kota_yuzde_80: ${yuzdeler.join(", ")}`);
  notlar.push(...olaganlar);
  if (notAlanlari.length > 0) notlar.push(`arsiv_okunamadi: ${notAlanlari.join(", ")}`);
  if ("sebep" in dlq) notlar.push(`dlq_sayisi_okunamadi: ${dlq.sebep}`);

  const arsiv: ArsivSagligi = {
    sicak_parca: sicakParca,
    soguk_kunye: sogukKunye,
    vektor_bekleyen: vektorBekleyen,
    dlq: dlqSayisi,
    gece_vektor: geceOzeti(satirlar),
    ice_aktarma: izinliAlanlar(satirlar.get(IS_DURUMU_ADLARI.ice_aktarma), ICE_AKTARMA_ALANLARI),
    tohum: izinliAlanlar(satirlar.get(IS_DURUMU_ADLARI.tohum), TOHUM_ALANLARI),
    takip,
    kota: kotaBolumu,
  };
  const sebep: Sebep | null = okunamayan.length === 0 ? null : zamanAsimlari.length === okunamayan.length ? "zaman_asimi" : "baglanti_kesildi";
  return { arsiv, saglik: okunamayan.length === 0 ? "saglikli" : "bozuk", uyarilar: [...durum.uyarilar, ...kotaUyarilari], ihtiyat: durum.ihtiyat, notlar, okunamayan, sebep };
}
