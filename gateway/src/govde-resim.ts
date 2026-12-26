// Gövdesi (ya da bir sayfası) resim olan belgenin söylenişi. Metin katmanında yalnız üst bilgi, başlık ve imza varken belge «tam metin» diye verilmez (24 Aralık 2026: Karar 12142'nin yanıtı 140 karakterdi, uyarısızdı).
// Uyarıyı PDF'te `kaynak/pdf.ts`, Word belgesinde `kaynak/docx.ts` ekler (ölçüt `kaynak/pdf-resim.ts`te), adaptör `Belge.uyarilar`da taşır. Okuyan herkes buradan sorar: yanıt ve arşiv kaydı `tamlik: "kismi"` olur, okunan metinde bulunamayan söze «yok» denmez.

import type { Belge, Sonuc, Tamlik } from "./tipler";

export const GOVDE_RESIM_UYARISI = "govde_resim_olabilir";

/** Yanıtın notu. Kesin konuşmaz: sayfaların çoğu okunmuş, hatta resim bir filigran olabilir. Sayfa numarası yazılmaz: dönen metinde sayfa sınırı yoktur. */
export const GOVDE_RESIM_NOTU =
  "Belgenin en az bir sayfasında yazının yerinde resim ya da çizim olabilir; oradaki yazı okunmaz, metin eksik olabilir (metin birkaç satırsa yalnız üst bilgi, başlık ve imza okunmuş olabilir). Belgenin tamamına dayanmadan önce resmi_link'teki belgeyi açın";

// `pdf_donusturulemedi`nin, belgede resim bulunduğunu söyleyen iki ayrıntısı. Hata uyarı taşıyamaz: resimli belgeyi bozuk olandan bunlar ayırır, yanıta uyarıyı bunları gören ekler (`resimdenMi`).
/** Belgenin metni resim yüzünden verilemiyor. */
export const METIN_RESIMDE = "metin_resimde_olabilir";
/** Üstelik okunan yazıda istenen numara yok. */
export const NUMARA_RESIMDE = "numara_resimde_olabilir";
export const resimdenMi = (h: { sebep: string; ayrinti?: string }): boolean => h.sebep === "pdf_donusturulemedi" && (h.ayrinti === METIN_RESIMDE || h.ayrinti === NUMARA_RESIMDE);

export const NUMARA_RESIMDE_SOZU = "belgenin numarası resimde kalmış olabilir ya da bağlantı başka bir belgeyi açıyor";

export const govdeEksikMi = (belge: Pick<Belge, "uyarilar">): boolean => belge.uyarilar.includes(GOVDE_RESIM_UYARISI);

/** Kaynaktan bütün olarak istenen belgenin tamlığı. Arşive yazan yollar `tamlik`ı sabit yazmaz, buradan alır. */
export const belgeTamligi = (belge: Pick<Belge, "uyarilar">): Tamlik => (govdeEksikMi(belge) ? "kismi" : "tam");

/** Yanıta giren künye: gövdesi eksik belgede `tamlik: "kismi"` taşır. Önbelleğe ve arşive giden künyeye uygulanmaz: `tamlik` sunum bilgisidir, arşivde sütunu ayrıdır. */
export function sunulanKunye(belge: Pick<Belge, "kunye" | "uyarilar">): Sonuc | null {
  const k = belge.kunye;
  return k !== null && govdeEksikMi(belge) && (k.tip === "karar" || k.tip === "mevzuat" || k.tip === "rg") ? { ...k, tamlik: "kismi" } : k;
}
