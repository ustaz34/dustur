// Bedesten mevzuat türleri ve `tr://` türleriyle eşlemesi (Task 6).
//
// Sözlük ÖLÇÜLDÜ: Cloudflare çıkışından `POST /mevzuat/mevzuatTypes` ve her tür için `POST /mevzuat/searchDocuments` (docs/olcum/2026-12-mevzuat-turleri.json,
// 2026-12-20). Ölçülen gerçekler:
//
// - Arama süzgeci `mevzuatTurList` tür KODLARINI alır (`KANUN`, `KKY` ...), görünen adı (`Kanunlar`) değil; `mevzuatNo` ile birlikte verilince süzgeçler birleşir.
// - Arama sonucunda `mevzuatTur` bir nesnedir: `{ id, name, description, maddeSonuRegex }`; `name` kod, `id` sayısal koddur (mevzuat.gov.tr `MevzuatTur` ile aynı).
// - Aynı mevzuat numarası farklı türlerde bulunabilir (KHK 375 ve Kanun 375; yönetmelik alt türleri): numara DAİMA tür süzgeciyle birlikte sorgulanır.
// - Mülga mevzuat (canlı, 2026-12-22): `turler: ["MULGA"]` süzgeci `MULGA` (124 kayıt), `MULGA_KHK` (21) ve `MULGA_CBK` (23) kayıtlarını birlikte getirir; bu kayıtlar arasında yinelenen numara
//   yoktur. `MULGA_KHK` ve `MULGA_CBK` tür listesinde (`mevzuatTypes`) görünmez: sayısal kodları bilinmiyor, sözlükte yoklar.
//
// Bu modül hem adaptörün (`kaynak/adaptorler/bedesten-mevzuat.ts`: nesne biçimini okur) hem araçların (`araclar/mevzuat.ts`: hedef türü süzgeçler) ortak kaynağıdır;
// araçlar adaptör modüllerini içe aktarmadığı için sözlük bu tarafsız yerdedir.

import type { MevzuatKunye } from "./tipler";
import { mulgaTuruMu, slug, type DigerMevzuatTuru } from "./tr-uri";

export type BedestenMevzuatTuru = { readonly kod: string; readonly id: number; readonly ad: string };

/** Ölçülen 12 Bedesten mevzuat türü (`mevzuatTypes`). `ad` görünen addır (`mevzuatTurAdi`). */
export const BEDESTEN_MEVZUAT_TURLERI: readonly BedestenMevzuatTuru[] = [
  { kod: "KANUN", id: 1, ad: "Kanunlar" },
  { kod: "TUZUK", id: 2, ad: "Tüzükler" },
  { kod: "YONETMELIK", id: 3, ad: "Bakanlar Kurulu Yönetmelikleri" },
  { kod: "KHK", id: 4, ad: "Kanun Hükmünde Kararnameler" },
  { kod: "MULGA", id: 5, ad: "Mülga Mevzuat" },
  { kod: "KKY", id: 7, ad: "Kurum ve Kuruluş Yönetmelikleri" },
  { kod: "UY", id: 8, ad: "Üniversite Yönetmelikleri" },
  { kod: "TEBLIGLER", id: 9, ad: "Tebliğler" },
  { kod: "CB_KARARNAME", id: 19, ad: "Cumhurbaşkanı Kararnameleri" },
  { kod: "CB_KARAR", id: 20, ad: "Cumhurbaşkanı Kararları" },
  { kod: "CB_YONETMELIK", id: 21, ad: "Cumhurbaşkanlığı Yönetmelikleri" },
  { kod: "CB_GENELGE", id: 22, ad: "Cumhurbaşkanlığı Genelgeleri" },
];

/** Tür kodu → sayısal kod (`mevzuatTurId`); bilinmeyen kod için `undefined`. */
export const BEDESTEN_TUR_ID: ReadonlyMap<string, number> = new Map(BEDESTEN_MEVZUAT_TURLERI.map((t) => [t.kod, t.id]));

export type MevzuatHedefTuru = "kanun" | DigerMevzuatTuru;

/**
 * `tr://` türü → Bedesten tür kodları. `yonetmelik` dört Bedesten türünü kapsar (Bakanlar Kurulu, Cumhurbaşkanlığı, kurum ve kuruluş, üniversite yönetmelikleri);
 * adresteki numara bu dört tür arasında tekil olmayabilir (çözücü çoklu eşleşmede `eslesme_belirsiz` verir). `mulga`nın tek kodu üç mülga türünü de getirir (dosya başı).
 * `CB_KARAR`, `CB_GENELGE` ve `TUZUK` hiçbir `tr://` türüne bağlı değildir (çözülmez).
 */
export const HEDEF_TUR_KODLARI: Readonly<Record<MevzuatHedefTuru, readonly string[]>> = {
  kanun: ["KANUN"],
  yonetmelik: ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"],
  teblig: ["TEBLIGLER"],
  cbk: ["CB_KARARNAME"],
  khk: ["KHK"],
  mulga: ["MULGA"],
};

/** Hedef türün insan okunur adı (not ve ileti metinleri için). */
export const HEDEF_TUR_ADLARI: Readonly<Record<MevzuatHedefTuru, string>> = {
  kanun: "kanun",
  yonetmelik: "yönetmelik",
  teblig: "tebliğ",
  cbk: "Cumhurbaşkanlığı kararnamesi",
  khk: "kanun hükmünde kararname",
  mulga: "mülga mevzuat",
};

const BEDESTEN_TUR_IDLERI: ReadonlySet<number> = new Set(BEDESTEN_MEVZUAT_TURLERI.map((t) => t.id));

/**
 * Bir künyenin tür değeri → sayısal tür kodu (`mevzuatTurId`); tanınmıyorsa `undefined`. Kabul edilen biçimler: Bedesten tür kodu (`KKY`; büyük/küçük harf fark etmez) ve sayısal
 * kod (`7`: tamsayı ya da rakam dizisi; sözlükte olmayan kod tanınmaz). Ölçülen yanıtlarda tür kod metnidir (adaptör nesnenin `name`ini yazar); sayısal biçim ise başka bir kaynağın ya da
 * eski bir künyenin `tur` alanını (`"7"`) okuyabilmek içindir. Boş, kesirli, olumsuz ve sözlük dışı değerler `undefined` verir.
 */
export function bedestenTurId(tur: string | number): number | undefined {
  const metin = (typeof tur === "number" ? (Number.isInteger(tur) && tur >= 0 ? String(tur) : "") : tur).trim();
  if (/^[0-9]{1,3}$/.test(metin)) {
    const id = Number(metin);
    return BEDESTEN_TUR_IDLERI.has(id) ? id : undefined;
  }
  return BEDESTEN_TUR_ID.get(metin.toUpperCase());
}

/**
 * Bir künyenin tür değeri (`MevzuatKunye.tur`) hedef türe ait mi? Kod büyük/küçük harf duyarsız, sayısal kod `BEDESTEN_TUR_ID` üzerinden (bkz. `bedestenTurId`); tanınmayan tür hiçbir hedefe ait değildir.
 * Mülga türler yalnız `mulga` hedefine aittir (`mulgaTuruMu`): mülga KHK, yürürlükteki KHK'nın cevabı sayılmaz.
 */
export function hedefTuruMu(tur: string | number, hedef: MevzuatHedefTuru): boolean {
  if (hedef === "mulga") return mulgaTuruMu(String(tur));
  const id = bedestenTurId(tur);
  return id !== undefined && HEDEF_TUR_KODLARI[hedef].some((kod) => BEDESTEN_TUR_ID.get(kod) === id);
}

/** Mülga kaydın yürürlükteyken taşıdığı tür; `diger`: kaynağın kodu tanınmıyor (`MULGA_<YENİ>`). */
export type MulgaAsilTuru = "kanun" | "khk" | "cbk" | "diger";

/** Adı kararname olan mevzuat (`slug` üzerinde): `… CUMHURBAŞKANLIĞI KARARNAMESİ`, `… KANUN HÜKMÜNDE KARARNAME`. Adında kararname geçen kanun (`… KARARNAMENİN … KABULÜ HAKKINDA KANUN`) buna uymaz. */
const KARARNAME_ADI = /(?:^|-)(cumhurbaskanligi|kanun-hukmunde)-kararname(?:si)?$/;

/**
 * Mülga kaydın asıl türü; kayıt mülga değilse `null`. Bir Kanun isteğine yalnız mülga KANUN cevap verebilir, bu yüzden ayrım önemlidir. `MULGA` kodu kanundur, ama kaynak 34 sayılı Cumhurbaşkanlığı
 * kararnamesini de bu kodla taşır (ÖLÇÜLDÜ 2026-12-22: 124 `MULGA` kaydından yalnız 1'i): bu kodda ad da okunur, sondaki `(KARARNAME NUMARASI: 34)` atlanır.
 */
export function mulgaAsilTuru(k: Pick<MevzuatKunye, "tur" | "ad">): MulgaAsilTuru | null {
  if (!mulgaTuruMu(k.tur)) return null;
  switch (k.tur.trim().toUpperCase()) {
    case "MULGA_KHK":
      return "khk";
    case "MULGA_CBK":
      return "cbk";
    case "MULGA":
    case "5": {
      const kararname = KARARNAME_ADI.exec(slug(k.ad.replace(/\([^()]*\)\s*$/, "")));
      return kararname === null ? "kanun" : kararname[1] === "cumhurbaskanligi" ? "cbk" : "khk";
    }
    default:
      return "diger";
  }
}

/**
 * Künyenin türü OKUNAMADI mı? Adaptör okuyamadığı türü boş metin (`""`) olarak yazar (bkz. `bedesten-mevzuat.ts` `mevzuatKunyesi`); bu, "başka bir türdür" değil "türü bilinmiyor"dur:
 * `hedefTuruMu` yanlış verir ama kaydın hedef türde OLMADIĞI söylenemez. Çağıran bu kaydı sessizce atmaz (yokluk kanıtı sayılmaz).
 */
export function turOkunamadi(tur: string | number): boolean {
  return typeof tur === "number" ? !Number.isInteger(tur) : tur.trim() === "";
}

// `mevzuat_ara` `tur` girdisi: tür adı slug'ı → Bedesten kodları. Anahtarlar `tr://` türleri, tür kodlarının slug'ları (`cb-kararname`, `kky`, `uy` ...) ve birkaç yaygın ad.
const TUR_TAKMA_ADLARI: ReadonlyMap<string, readonly string[]> = (() => {
  const harita = new Map<string, readonly string[]>();
  for (const t of BEDESTEN_MEVZUAT_TURLERI) harita.set(slug(t.kod), [t.kod]);
  for (const [tur, kodlar] of Object.entries(HEDEF_TUR_KODLARI)) harita.set(tur, kodlar);
  harita.set("kanunlar", ["KANUN"]);
  harita.set("yonetmelikler", HEDEF_TUR_KODLARI.yonetmelik);
  harita.set("tebligler", ["TEBLIGLER"]);
  harita.set("cumhurbaskanligi-kararnamesi", ["CB_KARARNAME"]);
  harita.set("cumhurbaskani-kararnamesi", ["CB_KARARNAME"]);
  harita.set("kanun-hukmunde-kararname", ["KHK"]);
  // Kaynağın görünen tür adları (`mevzuatTurAdi`, ölçülmüş) ve tekilleri.
  for (const t of BEDESTEN_MEVZUAT_TURLERI) if (!harita.has(slug(t.ad))) harita.set(slug(t.ad), [t.kod]);
  harita.set("cumhurbaskanligi-genelgesi", ["CB_GENELGE"]);
  harita.set("genelge", ["CB_GENELGE"]);
  harita.set("genelgeler", ["CB_GENELGE"]);
  harita.set("cumhurbaskanligi-yonetmeligi", ["CB_YONETMELIK"]);
  harita.set("cumhurbaskani-karari", ["CB_KARAR"]);
  harita.set("kurum-yonetmeligi", ["KKY"]);
  harita.set("universite-yonetmeligi", ["UY"]);
  return harita;
})();

/** `tur` alanının açıklamasında ve tanınmayan türün notunda yazan adlar; her biri `bedestenTurKodlari`nden geçer. */
export const MEVZUAT_TUR_ADLARI = [
  "Kanun", "KHK", "Tüzük", "Yönetmelik", "Cumhurbaşkanlığı Yönetmeliği", "Kurum Yönetmeliği", "Üniversite Yönetmeliği", "Tebliğ", "Cumhurbaşkanlığı Kararnamesi", "Cumhurbaşkanı Kararı", "Genelge", "Mülga",
] as const;

/** `mevzuat_ara`nın `tur` girdisini Bedesten kodlarına çevirir (`Kanun` → `["KANUN"]`, `Yönetmelik` → dört yönetmelik kodu); tanınmayan ad için `null`. */
export function bedestenTurKodlari(tur: string): readonly string[] | null {
  return TUR_TAKMA_ADLARI.get(slug(tur)) ?? null;
}
