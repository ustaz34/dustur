// Belge baytları → metin. Tür içerik türü başlığından değil ilk baytlardan belirlenir: başlık dış sitenin beyanıdır, yanlış olabilir.
//
//   * zip                      → `docxMetne` (`word/document.xml`i olmayan zip: `zip_bicimi`)
//   * `.doc` (OLE)             → `pdf_donusturulemedi`/`doc_bicimi`: eski Word biçimi okunmaz
//   * HTML                     → `ayristirma`/`belge_html`: belge yerine hata ya da oturum sayfası gelmiştir
//   * PDF                      → `pdfMetne` (görüntü, şifreli ve bozuk PDF'in hataları oradadır). İmza ilk 1.024 baytın herhangi bir yerinde olabilir (PDF okuyucuların kuralı), bu yüzden en son aranır.
//   * başka                    → `ayristirma`/`belge_turu_bilinmiyor`

import { BELGE_METIN_AZAMI_KARAKTER, docxMetne, metinCokBuyuk } from "./docx";
import { AdaptorHatasi } from "./hata";
import { pdfMetne } from "./pdf";

export { BELGE_METIN_AZAMI_KARAKTER };

const PDF_MIME = "application/pdf";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Türe bakılan ilk bayt sayısı. */
const BAKILAN_BAYT = 1024;
/** Zip: olağan girdi, boş arşiv, bölünmüş arşiv. */
const ZIP_IMZALARI = ["PK\u0003\u0004", "PK\u0005\u0006", "PK\u0007\u0008"];
const OLE_IMZASI = "\u00d0\u00cf\u0011\u00e0";
const HTML_BASI = /^<(?:!--|(?:!doctype\s+html|html|head|title|meta|link|script|style|body|iframe|div|table|center|font|h1|p|a|b|br)[\s>/])/;

type BelgeTuru = "pdf" | "zip" | "doc" | "html" | null;

function belgeTuru(b: Uint8Array): BelgeTuru {
  let bas = "";
  for (const x of b.subarray(0, BAKILAN_BAYT)) bas += String.fromCharCode(x); // bayt başına bir karakter
  if (ZIP_IMZALARI.some((imza) => bas.startsWith(imza))) return "zip";
  if (bas.startsWith(OLE_IMZASI)) return "doc";
  const metin = bas.replace(/^(?:\u00ef\u00bb\u00bf)?[ \t\r\n]*/, "").toLowerCase(); // UTF-8 BOM ve boşluk
  if (HTML_BASI.test(metin) || (metin.startsWith("<?xml") && metin.includes("<html"))) return "html";
  return bas.includes("%PDF-") ? "pdf" : null;
}

/**
 * Belgenin metni ve ilk baytlarından anlaşılan türü. Resimde yazı kalmış olabilecek belgenin uyarısı `uyarilar`a eklenir (`pdfMetne`, `docxMetne`), metni verilemiyorsa hatadan önce. `herSayfa` yalnız PDF içindir:
 * DOCX'te sayfa bilinmez, büyük resim yazının çokluğuna bakılmadan sayılır.
 *
 * @throws {AdaptorHatasi} `pdf_donusturulemedi` / `metin_katmani_yok`, `sifreli`, `bozuk`, `pdf_cok_buyuk`, `doc_bicimi`, `zip_bicimi`, `docx_bozuk`, `docx_cok_buyuk`;
 *   `ayristirma` / `belge_html`, `belge_turu_bilinmiyor`, `belge_metni_cok_buyuk`.
 */
export async function belgeMetni(b: Uint8Array, uyarilar: string[], herSayfa = false): Promise<{ metin: string; mime: string }> {
  switch (belgeTuru(b)) {
    case "pdf": {
      const metin = await pdfMetne(b, uyarilar, herSayfa);
      if (metin.length > BELGE_METIN_AZAMI_KARAKTER) throw metinCokBuyuk();
      return { metin, mime: PDF_MIME };
    }
    case "zip":
      return { metin: await docxMetne(b, uyarilar), mime: DOCX_MIME }; // metin sınırını kendisi, okurken uygular
    case "doc":
      throw new AdaptorHatasi("pdf_donusturulemedi", "doc_bicimi");
    case "html":
      throw new AdaptorHatasi("ayristirma", "belge_html");
    default:
      throw new AdaptorHatasi("ayristirma", "belge_turu_bilinmiyor");
  }
}
