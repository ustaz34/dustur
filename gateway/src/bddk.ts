// BDDK mevzuat listeleri (`www.bddk.org.tr/Mevzuat/Liste/<no>`): liste kodları, sorgudan liste seçimi ve listeye bağlı notlar. Uyarlayıcı (`kaynak/adaptorler/bddk.ts`) ve arama (`araclar/bddk.ts`) aynı tabloyu kullanır. Saf modül.
//
// Sitenin arama formu (`/Home/Ara`, 29 Aralık 2026 ölçümü) mevzuattan yalnız en yeni beş belgeyi gösterir ve metinde aradığına dair iz yoktur (beşinin de başlığı sözü taşır): kullanılmaz. Konu sorgusunda üç çekirdek liste her zaman okunur; sözlük yalnız ek listeyi ve okuma sırasını seçer. Hiçbir yürürlükteki başlık sözlerin hepsini taşımıyorsa kalan küçük listeler de okunur (`KUCUK_LISTELER`). 49 (Kanunlar) okunmaz: bağlantıları mevzuat.gov.tr'yedir, kanun `mevzuat_getir`dedir.

import { trKucuk } from "./turkce";

/** Kod → liste numarası ve sorguda listeyi adıyla söyleyen yazımlar. Sıra, «bakılmayan» notunun sırasıdır. */
export const BDDK_LISTELERI = {
  karar: [55, "karar|kararlar|kurul kararları"],
  karar_rg_disi: [56, "karar rg disi|yayımlanmayan kararlar"],
  banka: [50, "banka|bankacılık"],
  kart: [51, "kart|kartlar"],
  finansal: [52, "finansal"],
  bddk: [54, "bddk|kurum"],
  taslak: [58, "taslak|taslaklar"],
  mulga: [63, "mülga"],
} as const;
export type BddkBolumu = keyof typeof BDDK_LISTELERI;
export const BDDK_KODLARI = Object.keys(BDDK_LISTELERI) as BddkBolumu[];
export const bddkListeAdresi = (bolum: BddkBolumu): string => `https://www.bddk.org.tr/Mevzuat/Liste/${BDDK_LISTELERI[bolum][0]}`;
/** Kurul kararı numarasının durabileceği listeler. */
export const KARAR_BOLUMLERI: readonly BddkBolumu[] = ["karar", "karar_rg_disi"];
/** Belgelerin büyük çoğunluğunu taşıyan listeler: konu sorgusunda her zaman okunur. */
const CEKIRDEK: readonly BddkBolumu[] = ["banka", "karar", "karar_rg_disi"];
/** İlk turda okunan listenin en çoğu: çekirdek ve bir ek liste. `toplu_sorgu` payı buna göre ayrılır; orada kalan listeler yalnız önbellekten okunur. */
export const BOLUM_AZAMI = CEKIRDEK.length + 1;

const soz = (kalip: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${kalip})`, "u");
const TASLAK = soz("taslak|taslağ|görüşe aç");
const MULGA = soz("mülga|yürürlükten kal[dk]|eski(?![\\p{L}])|4389|bankalar kanunu");
/** Kart ve bireysel kredi sınırı: kararları Resmî Gazete'de yayımlanmayan listededir (29 Aralık 2026 listelerinde ölçüldü), o liste önce okunur. */
const KART = soz("kredi kart|banka kart|kartlı ödeme|asgari ödeme|nakit avans|nakit çek");
const BIREYSEL = soz("taksit|vade sınır|tüketici kredi|ihtiyaç kredi|konut kredi|taşıt kredi|kredi değer|kredi limit|kredili mevduat|kmh|risk ağırlığ|cep telefon|peşinat");
/** Tam eşleşme yoksa sırayla okunan listeler. */
export const KUCUK_LISTELER: readonly BddkBolumu[] = ["mulga", "finansal", "kart", "bddk", "taslak"];
/** Çekirdekten ÖNCE okunan ek liste, öncelik sırasıyla; yalnız ilki. */
const EK: readonly (readonly [RegExp, BddkBolumu])[] = [
  [TASLAK, "taslak"],
  [MULGA, "mulga"],
  [KART, "kart"],
  [soz("faktoring|finansal kiralama|leasing|finansman şirket|tasarruf finansman"), "finansal"],
];
/** Taslak ya da mülga listesinin kendisini isteyen sözler: çekirdek okunmaz. */
const YALNIZ_LISTE = /^(?:(?:son|yeni|güncel|en|tüm|liste\p{L}*|hangi|neler|var|yönetmeli\p{L}*|tebliğ\p{L}*)(?: |$))*$/u;

const duz = (metin: string): string => trKucuk(metin).replace(/[-_’']/g, " ").replace(/\s+/g, " ").trim();
const adiyla = (yazi: string): BddkBolumu | undefined => BDDK_KODLARI.find((k) => duz(yazi) !== "" && (duz(k) === duz(yazi) || BDDK_LISTELERI[k][1].split("|").includes(duz(yazi))));
/** Listeyi seçtiren, başlıklarda yazmayan sözler. */
const LISTE_SOZU = /(?<![\p{L}\p{N}])(?:taslak\p{L}*|taslağ\p{L}*|mülga|bddk\p{L}*)(?![\p{L}\p{N}])/giu;

/** Okunacak listeler (okuma sırasıyla) ve başlıklarda aranacak konu. `kart: konu` listeyi seçer; yalnız liste adı yazıldıysa o liste verilir (`konu: ""`). */
export function bddkBolumleri(sorgu: string): { bolumler: BddkBolumu[]; konu: string; genisler?: true } {
  const iki = sorgu.indexOf(":");
  const onek = iki < 0 ? undefined : adiyla(sorgu.slice(0, iki));
  if (onek !== undefined) return { bolumler: [onek], konu: sorgu.slice(iki + 1).trim() };
  const yazilan = adiyla(sorgu);
  if (yazilan !== undefined) return { bolumler: [yazilan], konu: "" };
  const metin = duz(sorgu);
  if (metin === "") return { bolumler: [...KARAR_BOLUMLERI], konu: "" };
  const konu = sorgu.replace(LISTE_SOZU, " ").replace(/\s+/g, " ").trim();
  const ek = EK.filter(([kalip]) => kalip.test(metin)).map(([, b]) => b)[0];
  if ((ek === "taslak" || ek === "mulga") && !(TASLAK.test(metin) && MULGA.test(metin)) && YALNIZ_LISTE.test(duz(konu))) return { bolumler: [ek], konu };
  const cekirdek: readonly BddkBolumu[] = KART.test(metin) || BIREYSEL.test(metin) ? ["karar_rg_disi", "banka", "karar"] : CEKIRDEK;
  return { bolumler: [...(ek === undefined ? [] : [ek]), ...cekirdek], konu, genisler: true };
}

export const bddkDogrulanamadiNotu = (kimlik: string): string =>
  `${kimlik}: taslak ya da mülga olup olmadığı doğrulanamadı; kurum_karari_ara(kurum: "bddk", sorgu: "taslak: …") ya da "mülga: …" ile bakın`;

export const BDDK_DISARIDA_NOTU = "bağlantı BDDK sitesinin dışında (mevzuat.gov.tr ya da Resmî Gazete): metni buradan verilmez; resmî bağlantıdan, kanun ve yönetmelikse mevzuat_getir ile açın";

/** Listeden okunmuş künyenin kimliğindeki harf (`bddk:t1366`) taslağı ve mülgayı söyler; ajanın yazdığı harf kanıt değildir (`kurum-getir.ts: bddkAdresle`). */
export function bddkDurumNotu(kimlik: string): string | null {
  if (kimlik.startsWith("bddk:t")) return `${kimlik}: düzenleme taslağıdır, yani taslaktır; yürürlükte değildir`;
  return kimlik.startsWith("bddk:m") ? `${kimlik}: mülga düzenlemedir, yürürlükten kalkmıştır` : null;
}
