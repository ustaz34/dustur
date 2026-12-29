// PDF → metin (Python `adapters-tr/hukuk_tr/pdf.py` karşılığı). `pypdf` yerine `unpdf` (Workers için derlenmiş PDF.js).
//
// Davranış `pdf.py` ile aynıdır:
//   * Şifreli ve boş parolayla açılmayan PDF           → AdaptorHatasi("pdf_donusturulemedi", "sifreli")
//   * Metin katmanı yok (taranmış PDF; OCR yapılmaz)   → AdaptorHatasi("pdf_donusturulemedi", "metin_katmani_yok")
//   * Bozuk PDF                                        → AdaptorHatasi("pdf_donusturulemedi", "bozuk")
//   * Akışları 32 MiB'tan çoğa açılan PDF (Python'da yok) → AdaptorHatasi("pdf_donusturulemedi", "pdf_cok_buyuk")
//   * Başarıda: sayfa metinleri kırpılır, boş sayfalar atılır, "\n" ile birleştirilir.
//
// Python'da olmayan ek: gövdesi resim olan sayfa (üst bilgisi ve imzası metin) `uyarilar`a yazılır (`pdf-resim.ts`); Python ikizi emeklidir, uyarının yalnız adını taşır.
//
// Bilinçli sapma: bozuk girdide Python `ayrinti` olarak istisna sınıf adını yazar (`PdfReadError`, ...); JS istisna adları anlamlı
// olmadığı için burada sabit `"bozuk"` yazılır. Hata iletisi PDF içeriği ya da dosya yolu taşımaz.
//
// PDF.js ayrıştırması eşzamanlı bir iş parçacığı havuzunda değil, çağıranın isolate'ında koşar (Python'daki `PDF_YURUTUCU` karşılığı yoktur):
// CPU süresi sınırı çağıran tarafta (`kaynakCagirAyrintili` 45 sn sınırı ve Workers CPU bütçesi) denetlenir.

import { inflateSync } from "node:zlib";

import { definePDFJSModule, extractText, getDocumentProxy } from "unpdf";

import { gorunmezsiz } from "../gorunmez";
import { GOVDE_RESIM_UYARISI } from "../govde-resim";
import { AdaptorHatasi } from "./hata";
import { dosemeleriKapat, govdesiResimSayfaVarMi, RESIM_ALT_SINIRI_PIKSEL, resimNesnesiVarMi, tampon, type IsciKapisi, type IslemKodlari } from "./pdf-resim";

/** PDF.js şifre isteyen belge için bu adla istisna fırlatır (parola yok ya da yanlış: `PasswordException`). */
const SIFRE_ISTISNASI = "PasswordException";

function sifreHatasiMi(hata: unknown): boolean {
  return typeof hata === "object" && hata !== null && (hata as { name?: unknown }).name === SIFRE_ISTISNASI;
}

/**
 * PDF.js'i çağıranın kendi bağlamında yükler; söz saklanmaz. Workers'ta `import()` onu başlatan isteğe (burada bekçi DO'su) bağlıdır: o bağlam yükleme sürerken ölürse söz hiç sonuçlanmaz ve saklanmış olsaydı
 * o isolate'ta her PDF `bozuk` dönerdi. Yinelemek ucuzdur: yüklenmiş modülü çalışma zamanı saklar.
 *
 * Pakette `unpdf/pdfjs` yerine `src/pdfjs-ayri.mjs` geçer (`pdfjsYukle`); testlerde ve `alias`sız derlemede PDF.js'in kendisidir.
 */
async function pdfjsYukle(): Promise<unknown> {
  const modul: object & { pdfjsYukle?: () => Promise<unknown> } = await import("unpdf/pdfjs");
  return modul.pdfjsYukle === undefined ? modul : modul.pdfjsYukle();
}

/**
 * PDF'in resim olmayan akışları açılınca en çok bu kadar olabilir. PDF.js her akışı belleğe bütün açar: 400 KB'lık bir PDF belleği ≈ 850 MB büyütüyordu; isolate'ın 128 MB'ı aşılınca aynı anda koşan istekler de düşer.
 * Kayıtlı gerçek belgelerin en büyüğü 6,6 MiB'tır. 32 MiB'ta tepe artışı ≈ 45 MB'tır (Node).
 */
export const PDF_ACILAN_AZAMI_BAYT = 32 * 1024 * 1024;

/** Resim olmayan `FlateDecode` akışları birlikte sınırı aşıyor mu? Resimler PDF.js'te de açılmaz. Sayılmayan: şifreli belge, başka süzgeç (`LZWDecode`), iki kat sıkıştırılmış akışın ikinci katı. */
function acilincaBuyukMu(b: Uint8Array): boolean {
  const t = tampon(b);
  let boy = 0;
  let son = 0; // önceki akışın sonu
  for (let yer; (yer = t.indexOf("stream", son)) !== -1; ) {
    const sozluk = t.subarray(son, yer);
    const bas = yer + (b[yer + 6] === 0x0d ? 8 : 7); // `stream` ve satır sonu
    son = t.indexOf("endstream", bas);
    if (son === -1) son = b.length;
    const veri = b.subarray(bas, son);
    son += 9;
    if (resimNesnesiVarMi(sozluk) || !sozluk.includes("/FlateDecode")) continue;
    try {
      boy += inflateSync(veri, { finishFlush: 2 /* Z_SYNC_FLUSH: sonu eksik akış da sayılır */, maxOutputLength: PDF_ACILAN_AZAMI_BAYT - boy || 1 }).length;
    } catch (hata) {
      if ((hata as { code?: unknown }).code === "ERR_BUFFER_TOO_LARGE") return true; // öbür hatalar: bozuk ya da şifreli akış, kararı PDF.js verir
    }
  }
  return false;
}

/**
 * Gövde resmi çıkarımı için (`govde-resmi.ts`) belgeyi açar. `secenek` PDF.js'e olduğu gibi gider; `b` kopyalanır. Dönen `kapat` mutlaka çağrılır.
 */
export async function pdfBelgesiAc(b: Uint8Array, secenek: Record<string, unknown>) {
  const data = new Uint8Array(b);
  dosemeleriKapat(data);
  const pdfjs = (await pdfjsYukle()) as typeof import("unpdf/pdfjs");
  definePDFJSModule(async () => pdfjs);
  const isci = new pdfjs.PDFWorker({ verbosity: 0 });
  try {
    const belge = await getDocumentProxy(data, { ...secenek, verbosity: 0, worker: isci });
    const kapat = async (): Promise<void> => {
      await belge.loadingTask.destroy();
      isci.destroy();
    };
    return { belge, ops: pdfjs.OPS as IslemKodlari, kapi: isci.port as unknown, kapat };
  } catch (hata) {
    isci.destroy();
    throw hata;
  }
}

/**
 * Sayfa başına ham metin ve gövdesi resim olan sayfa var mı (resim nesnesi olmayan PDF'te bakılmaz). PDF.js bayt dizisinin sahipliğini devralır (tamponu ayırır); çağıranın baytları tüketilmesin diye kopya verilir.
 */
async function sayfalariOku(b: Uint8Array, herSayfa: boolean): Promise<{ sayfalar: string[]; govdeResim: boolean }> {
  const data = new Uint8Array(b); // kopya (yeni ArrayBuffer): `b` ham belge arşivi gibi başka yerlerde de kullanılabilir
  const resimli = resimNesnesiVarMi(b);
  if (resimli) dosemeleriKapat(data);
  const pdfjs = (await pdfjsYukle()) as typeof import("unpdf/pdfjs");
  definePDFJSModule(async () => pdfjs); // `unpdf` da kendi yükleme sözünü saklar; her çağrıda yenisi verilir. `getDocumentProxy` ile arasına `await` girmez.
  const verbosity = 0; // yalnız hatalar: PDF.js uyarıları belge içeriğinden türeyen dizgiler günlüğe yazmasın
  const isci = new pdfjs.PDFWorker({ verbosity });
  try {
    const belge = await getDocumentProxy(data, { verbosity, worker: isci, maxImageSize: RESIM_ALT_SINIRI_PIKSEL }); // resim sınırı metni etkilemez (`pdf-resim.ts`)
    try {
      const text = (await extractText(belge, { mergePages: false })).text.map(gorunmezsiz); // görünmez karakter sayfanın yazısından sayılmaz
      return { sayfalar: text, govdeResim: resimli && (await govdesiResimSayfaVarMi(belge, isci.port as unknown as IsciKapisi, text, pdfjs.OPS as IslemKodlari, herSayfa)) };
    } finally {
      await belge.loadingTask.destroy();
    }
  } finally {
    isci.destroy();
  }
}

/**
 * PDF baytlarından metin katmanını çıkarır. Bir sayfanın gövdesi resimse `uyarilar`a `govde_resim_olabilir` eklenir: dönen metin belgenin tamamı değildir. Liste bu yüzden ZORUNLUDUR: belgesine taşımayı unutan çağıran
 * derlenmez.
 *
 * `herSayfa`: yazısı bol sayfadaki büyük resim de uyarı verir (olağan ölçüt yalnız az metinli sayfaya bakar, `pdf-resim.ts`).
 *
 * @throws AdaptorHatasi `pdf_donusturulemedi`: metin katmanı yoksa (taranmış PDF), PDF bozuksa ya da şifreliyse.
 *   `ayrinti` yalnız `"metin_katmani_yok"`, `"sifreli"`, `"pdf_cok_buyuk"` ya da `"bozuk"` olur. Metin katmanı olmayan belgede resim bulunduysa uyarı hatadan önce `uyarilar`a yazılmıştır.
 */
export async function pdfMetne(b: Uint8Array, uyarilar: string[], herSayfa = false): Promise<string> {
  if (acilincaBuyukMu(b)) throw new AdaptorHatasi("pdf_donusturulemedi", "pdf_cok_buyuk");
  let okunan: { sayfalar: string[]; govdeResim: boolean };
  try {
    okunan = await sayfalariOku(b, herSayfa);
  } catch (hata) {
    if (hata instanceof AdaptorHatasi) throw hata;
    // pypdf gibi PDF.js de bozuk girdide çok çeşitli istisnalar atar; hepsi `bozuk`. Boş parolayla açılmayan şifreli belge ayrıdır.
    throw new AdaptorHatasi("pdf_donusturulemedi", sifreHatasiMi(hata) ? "sifreli" : "bozuk");
  }
  const metin = okunan.sayfalar
    .map((s) => s.trim())
    .filter((s) => s !== "")
    .join("\n");
  if (okunan.govdeResim) uyarilar.push(GOVDE_RESIM_UYARISI);
  if (metin === "") throw new AdaptorHatasi("pdf_donusturulemedi", "metin_katmani_yok"); // taranmış (görüntü) PDF: OCR yapılmaz
  return metin;
}
