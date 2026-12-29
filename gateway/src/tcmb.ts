// TCMB mevzuat sayfaları: bölüm listesi ve sorgudan bölüm seçimi. Uyarlayıcı (`kaynak/adaptorler/tcmb.ts`) ve arama (`araclar/tcmb.ts`) aynı listeyi kullanır. Saf modül.
//
// Sitenin araması `robots.txt`de yasaktır (`*/search+results`): arama kapının kendisindedir, bir istek 5 sn sürdüğünden on üç sayfanın en çok üçü okunur.

import { trKucuk } from "./turkce";

/** Kod → sayfanın adresteki adı, sorguda bölümü adıyla söyleyen yazımlar ve konu sözleri. Sıra, puanı eşit bölümlerin sırasıdır. */
export const BOLUMLER = {
  odeme: ["Odeme+Sistemleri", "ödeme sistemleri|ödeme", "ödeme|e ?para|elektronik para|kare ?kod|açık bankacılık|veri paylaşım|öhvps|6493|fast(?!\\p{L})|iban(?!\\p{L})|cüzdan|çek(?!\\p{L})|takas|kripto"],
  kanun_6493: ["6493", "6493 sayılı kanun", "6493"],
  kambiyo: ["Kambiyo", "kambiyo", "kambiyo|döviz|ihracat|ithalat|sermaye hareket|görünmeyen|yurt ?dışı kredi|kredi(?!\\p{L}* kart)|altın"],
  bankacilik: ["Bankacilik", "bankacılık", "zorunlu karşılık|faiz|reeskont|mevduat|katılım fon|kredi kart|ücret|komisyon|masraf|zk(?!\\p{L})|finansal tüketici|ticari müşteri|yuvam|(?<!açık )bankacılık"],
  dis_ticaret: ["Dis+Ticaret", "dış ticaret", "dış ticaret|ihracatı teşvik|transit ticaret|harç istisna|dahilde işleme"],
  emisyon: ["Emisyon", "emisyon", "banknot|maden[iî] para|emisyon|sahte para|nakit yönetim|nys(?!\\p{L})|yıpran|eskim|yırtık|para değiş|tedavül"],
  isci_dovizleri: ["Isci+Dovizleri", "işçi dövizleri", "işçi döviz|kmdth|süper döviz|kredi mektup"],
  piyasalar: ["Piyasalar", "piyasalar", "piyasa|repo(?!\\p{L})|swap|likidite|teminat|eft(?!\\p{L})"],
  istatistik: ["Istatistik", "istatistik", "istatistik|anket|veri bildirim|ödemeler dengesi|fiyat endeksi"],
  operasyon: ["Operasyon+Mevzuat", "operasyon", "operasyon|döviz satış|yuvam"],
  tarife: ["Tarife+Cetveli", "tarife cetveli|tarife", "tarife|ücret|komisyon|masraf"],
  kanun: ["TCMB+Kanunu", "tcmb kanunu|merkez bankası kanunu|türkiye cumhuriyet merkez bankası kanunu", "merkez bankası kanunu|1211"],
  esas: ["TCMB+Esas+Mukavelesi", "esas mukavelesi", "esas mukavele|hissedar"],
} as const;
export type Bolum = keyof typeof BOLUMLER;
export const BOLUM_KODLARI = Object.keys(BOLUMLER) as Bolum[];
export const BOLUM_AZAMI = 3;
/** Adında `(Mülga)` ya da `- Mülga` yazan belge yürürlükten kalkmıştır; «Mülga Kanuna İlişkin» öyle değildir. */
export const mulgaMi = (ad: string): boolean => /\(\s*mülga\s*\)|\p{Pd}\s*mülga(?![\p{L} ])/iu.test(ad);
/** Hiçbir sözü tanınmayan sorguda bakılanlar. */
const VARSAYILAN: readonly Bolum[] = ["odeme", "kambiyo", "bankacilik"];

/** Seçilen bölümlerde ayırt edici eşleşme yoksa sıradaki bakılacaklar. */
export const SONRAKI: readonly Bolum[] = [...new Set<Bolum>([...VARSAYILAN, "piyasalar", "emisyon", "operasyon", ...BOLUM_KODLARI])];

const duz = (metin: string): string => trKucuk(metin).replace(/[-_’']/g, " ").replace(/\s+/g, " ").trim();
/** Notta yazılan bölüm kodu (`dis_ticaret`) ya da Türkçe adı. */
const adiyla = (yazi: string): Bolum | undefined => BOLUM_KODLARI.find((k) => duz(yazi) !== "" && (duz(k) === duz(yazi) || BOLUMLER[k][1].split("|").includes(duz(yazi))));

/** Konu sözleri; `k` ile biten söz ekte yumuşayabilir (`istatistiği`, `karşılığı`). */
const KONU_KALIPLARI = BOLUM_KODLARI.map((k) => ({ k, kalip: new RegExp(`(?<![\\p{L}\\p{N}])(?:${BOLUMLER[k][2].replace(/k(?=$|[ |()])/gu, "[kğ]")})`, "gu") }));

/** Okunacak bölümler (en çok üç) ve başlıklarda aranacak konu. `kambiyo: ihracat` bölümü seçer; yalnız bölüm adı yazıldıysa o bölüm listelenir (`konu: ""`). */
export function bolumSec(sorgu: string): { bolumler: Bolum[]; konu: string } {
  const iki = sorgu.indexOf(":");
  const onek = iki < 0 ? undefined : adiyla(sorgu.slice(0, iki));
  if (onek !== undefined) return { bolumler: [onek], konu: sorgu.slice(iki + 1).trim() };
  const yazilan = adiyla(sorgu);
  if (yazilan !== undefined) return { bolumler: [yazilan], konu: "" };
  const metin = duz(sorgu);
  if (metin === "") return { bolumler: ["odeme"], konu: "" };
  const puanlar = KONU_KALIPLARI.map(({ k, kalip }) => ({ k, puan: new Set(Array.from(metin.matchAll(kalip), (e) => e[0].replace(/ğ$/u, "k"))).size }));
  const secilen = puanlar.filter((p) => p.puan > 0).sort((a, b) => b.puan - a.puan).slice(0, BOLUM_AZAMI).map((p) => p.k);
  return { bolumler: secilen.length > 0 ? secilen : [...VARSAYILAN], konu: sorgu.trim() };
}
