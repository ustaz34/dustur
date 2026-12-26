// Kararın kendi metnindeki «izinsiz kopyalanması ve dağıtılması hukuki sorumluluk gerektirir» uyarısı: taşıyan belgenin metni hiç verilmez, künyesi ve resmî bağlantısı verilir. Saf modül.
// Bölmeden ve süzgeçten önce, ham metinde aranır.

import { trKucuk } from "../turkce";
import { AdaptorHatasi } from "./hata";

export const KOPYA_YASAGI = "kopya_yasagi";
export const KOPYA_NOTU = "metni verilmedi: belge izinsiz kopyalanmasını yasaklayan bir uyarı taşıyor; resmî bağlantıdan açın";

const IZINSIZ = "(?:izinsiz|izin(?:i)?(?:alin|veril)ma?e?(?:dan|den|ksizin)|izniol(?:madan|maksizin)|iznialin(?:madan|maksizin))";
const EYLEM = "(?:kopya|cogalt|dagit)";
/** Yalnız harfler kalmış metinde. Uyarı ya sonucunu söyler (`… sorumluluk gerektirir`, `… yasaktır`), ya `kopyalanamaz` der, ya iki eylemi birlikte sayar: «izinsiz çoğaltılan eser»i anlatan karar uyarı taşımaz. */
const UYARI = new RegExp(`${IZINSIZ}[a-z]{0,30}?(?:${EYLEM}[a-z]{0,90}?(?:sorumlulu[kg]|yasaktir|yasaklan|suctur|yasalislem|kanuniislem)|(?:kopyalan|cogaltil|dagitil)amaz)|${IZINSIZ}(?:olarak)?${EYLEM}[a-z]{0,12}?ve(?:ya)?${EYLEM}`);

/** Yazım, aralıklı harf, satır sonu ve tire farkı kalmasın: `İZİN-\nSİZ` → `izinsiz`. */
const harfleri = (metin: string): string => trKucuk(metin).normalize("NFKD").replace(/ı/g, "i").replace(/[^a-z]/g, "");

export const kopyaUyarisiVarMi = (metin: string): boolean => UYARI.test(harfleri(metin));

/** @throws {AdaptorHatasi} `pdf_donusturulemedi`/`kopya_yasagi`: belge uyarıyı taşıyor (sebep, metni verilmeyen «Hizmete Özel» belgeninkiyle aynıdır). */
export function kopyaUyarisiniDenetle(metin: string): void {
  if (kopyaUyarisiVarMi(metin)) throw new AdaptorHatasi("pdf_donusturulemedi", KOPYA_YASAGI);
}
