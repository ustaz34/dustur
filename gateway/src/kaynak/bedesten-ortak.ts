// Bedesten içtihat (`bedesten.ts`) ve mevzuat (`bedesten-mevzuat.ts`) işlemlerinin ortak yardımcıları (Python `adapters-tr/hukuk_tr/adaptorler/_bedesten_ortak.py` portu).
//
// İki işlem grubu da aynı `kimlik = "bedesten"` adaptörünün işlemleridir. Ortak parçalar buradadır ki içtihat ile mevzuat modülleri birbirini içe aktarmasın (döngü olmaz)
// ve aynı kural iki yerde yazılmasın:
//
// - Bedesten yanıt zarfı: `{"data": ..., "metadata": {FMTY, FMTE}}`. Hata zarf içinde 200 koduyla gelir (`veriyiAyikla`).
// - Belge çözme: `data.content` base64, `mimeType` HTML ya da PDF (`belgeCoz`, `belgeIstegi`).
// - Bedesten kimlik belirteci ve tür listesi doğrulaması.
//
// Kaynaktan bağımsız yardımcılar (`temizMetin`, `gunOku`, sayfalama, ham baytı `Belge`'ye kurma ...) `ortak.ts`'tedir.
//
// Hiçbir işlev günlük yazmaz, uyumaz, yeniden denemez ya da `AdaptorHatasi`'yı yutmaz.
//
// Python'dan farklar: `html_metne_asenkron` (yürütücüde) yerine eşzamanlı `htmlMetne` çağrılır (Workers'ta iş parçacığı havuzu yoktur; CPU sınırı çağıran tarafta
// denetlenir, bkz. `pdf.ts`). `belgeCoz`/`belgeIstegi` `Belge` zod şemasından geçmiş nesne döner (`Belge` modeli doğrulaması Python'da kurucudaydı).

import type { Belge } from "../tipler";
import { PYTHON_BOSLUGU, pyKirp } from "../py-bosluk";
import { AdaptorHatasi } from "./hata";
import { htmlMetne } from "./html";
import type { HataIsaretleri, KaynakIstemcisi } from "./istemci";
import { baytlariCoz } from "./kodlama";
import { ayrintiMetni, belgeKur, kimlikDenetle as kimlikDenetleKalip, metinListesiDenetle, nesneMi, pythonMetni } from "./ortak";
import { pdfMetne } from "./pdf";
import { KAYNAK_ARIZASI } from "./sabitler";

/** Adaptörün kaynak kimliği (`sources/bedesten.yaml`); içtihat ve mevzuat künyelerinde `kaynak` budur. */
export const KAYNAK = "bedesten";

export const UYGULAMA_ADI = "UyapMevzuat";

/** `metadata.FMTY` başarı değeri. ÖLÇÜLDÜ (Task 6, mevzuat `mevzuatTypes` ve `searchDocuments` yanıtları): başarıda `SUCCESS` gelir. */
export const FMTY_BASARI = "SUCCESS";

/**
 * ÖLÇÜLDÜ (Task 6): başarılı mevzuat yanıtlarında `metadata.FMTE` (hata iletisi alanı) BOŞ DEĞİLDİR; `FMTY: "SUCCESS"` ile birlikte bu başarı iletisini taşır
 * (`FMU` de aynı metindir). `FMTE` başarıda boş olacak varsayımı canlı yanıtı topluca reddederdi. Yalnız bu TAM metin, `FMTY = SUCCESS` iken hata sayılmaz; başka her dolu
 * `FMTE` (ör. 21 kayıt isteyince dönen "Kayıt sayısı 20'den fazla olamaz") hâlâ hatadır. Emekli Python portu (`adapters-tr/hukuk_tr/adaptorler/_bedesten_ortak.py`) bu istisnayı 2026-12-21'e kadar taşımıyordu (canlı başarı
 * yanıtlarını reddederdi); içtihat yanıtının gerçek yapısını taşıyan fixture (`sentetik_arama_gercek_yapi.json`) Python testlerine de girince aynı istisna oraya da eklendi.
 */
export const FMTE_BASARI_METNI = "İşlem başarıyla gerçekleştirildi!";

/**
 * Kaynağın kendi iç servisinin arızası: «Gerçekleştirdiğiniz işlemde Hata Oluştu !:mevzuat-service null» (canlıda görüldü, 27 Aralık 2026; içtihatta `emsal-karar-service`). HTTP kodu 200'dür; sorguyla ya da bizim
 * okumamızla ilgisi yoktur, bu yüzden `ayristirma` değil `http_503`/`KAYNAK_ARIZASI` olur. Yalnız iletinin sonundaki `…-service null` tanınır: öbür iletiler sorguya bağlı olabilir.
 */
const SERVIS_ARIZASI = /-service\s+null$/;

/**
 * Kaynağın verdiği kimlikler (`documentId`, `mevzuatId`, `maddeId`, `gerekceId`) için güvenli belirteç kalıbı. Python `BELGE_KIMLIGI_KALIBI` (`fullmatch` ile kullanılır):
 * burada da çıplak kalıptır, `kimlikDenetle` tam eşleşme arar. İşçi şemalarındaki `pattern` değeri `^<source>$`'dır.
 */
export const BELGE_KIMLIGI_KALIBI = /[A-Za-z0-9_-]{1,64}/;

/**
 * `getDocumentContent`/`getGerekceContent` yanıtı için `{durum kodu: {gövde işareti: ayrıntı etiketi}}` (`KaynakIstemcisi.istek`'in `hataIsaretleri`): yalnız 404 ve
 * `cm-service` gövdesi `AdaptorHatasi("http_404", "belge_servisi")` olur; `cm-service` geçen 500/502 düz `http_5xx` kalır.
 */
export const BELGE_SERVISI_ISARETLERI: HataIsaretleri = { 404: { "cm-service": "belge_servisi" } };

// --- girdi doğrulama (istek atılmadan) ---------------------------------------------------------------------------------

/**
 * Kaynaktan gelen bir kimliğin (`document_id`, `mevzuat_id`, `madde_id`, `gerekce_id`) güvenli belirteç olduğunu denetler (`ortak.kimlikDenetle`'nin Bedesten kalıbıyla çağrısı).
 *
 * @throws {AdaptorHatasi} `ayristirma`/`gecersiz_kimlik`.
 */
export function kimlikDenetle(deger: unknown): string {
  return kimlikDenetleKalip(deger, BELGE_KIMLIGI_KALIBI);
}

/**
 * Boş olmayan, her öğesi boşluktan ibaret olmayan metin listesi; aksi halde `ayristirma`/`gecersiz_tur`.
 *
 * @throws {AdaptorHatasi}
 */
export function turleriDenetle(turler: unknown): string[] {
  return metinListesiDenetle(turler, "gecersiz_tur");
}

// --- yanıt zarfı -------------------------------------------------------------------------------------------------------

/**
 * `{"data": ..., "metadata": {FMTY, FMTE}}` zarfını denetler ve `data` nesnesini (`listeOlabilir` ise listeyi de) döner.
 *
 * `FMTE` doluysa (`FMTY = SUCCESS` ile gelen `FMTE_BASARI_METNI` hariç) ya da `FMTY` var (ve null değil) ama `FMTY_BASARI` değilse, ayrıca `data` null/beklenen tipte değilse
 * `AdaptorHatasi("ayristirma", ...)`. `FMTY` yoksa ve `FMTE` boşsa yanıt başarılıdır.
 *
 * @throws {AdaptorHatasi} `ayristirma`: `govde_nesne_degil`, `FMTE` metni (en çok 200 karakter, denetim karakterleri boşluk), `FMTY=<değer>`, `data_yok`. `http_503`/`KAYNAK_ARIZASI`: `SERVIS_ARIZASI`.
 */
export function veriyiAyikla(govde: unknown, listeOlabilir?: false): Record<string, unknown>;
export function veriyiAyikla(govde: unknown, listeOlabilir: boolean): Record<string, unknown> | unknown[];
export function veriyiAyikla(govde: unknown, listeOlabilir = false): Record<string, unknown> | unknown[] {
  if (!nesneMi(govde)) throw new AdaptorHatasi("ayristirma", "govde_nesne_degil");
  const meta = nesneMi(govde.metadata) ? govde.metadata : {};
  const fmte = meta.FMTE;
  const fmty = meta.FMTY;
  const basariIletisi = fmty === FMTY_BASARI && typeof fmte === "string" && pyKirp(fmte) === FMTE_BASARI_METNI;
  const ileti = basariIletisi || fmte === null || fmte === undefined ? "" : pyKirp(pythonMetni(fmte));
  if (SERVIS_ARIZASI.test(ileti)) throw new AdaptorHatasi("http_503", KAYNAK_ARIZASI);
  if (ileti !== "") throw new AdaptorHatasi("ayristirma", ayrintiMetni(fmte));
  if (fmty !== null && fmty !== undefined && fmty !== FMTY_BASARI) throw new AdaptorHatasi("ayristirma", ayrintiMetni(`FMTY=${pythonMetni(fmty)}`));
  const veri = govde.data;
  if (!(nesneMi(veri) || (listeOlabilir && Array.isArray(veri)))) throw new AdaptorHatasi("ayristirma", "data_yok");
  return veri as Record<string, unknown> | unknown[];
}

// --- belge -------------------------------------------------------------------------------------------------------------

/** Python doğruluk değeri (`or` zincirleri için): `None`, `False`, `0`, `""`, `[]`, `{}` yanlıştır. */
function pyDogru(deger: unknown): boolean {
  if (deger === null || deger === undefined || deger === false || deger === 0 || deger === "") return false;
  if (Array.isArray(deger)) return deger.length > 0;
  if (nesneMi(deger)) return Object.keys(deger).length > 0;
  return true;
}

/** `mimeType` (bazen `mimetype`) alanı: parametresiz, küçük harfli; yoksa `null`. */
function mimeOku(veri: Record<string, unknown>): string | null {
  const ham = pyDogru(veri.mimeType) ? veri.mimeType : veri.mimetype;
  if (typeof ham !== "string" || pyKirp(ham) === "") return null;
  return pyKirp(ham.split(";", 1)[0]!).toLowerCase();
}

/** Mime beyan edilmediyse baytlardan: `%PDF-` ile başlıyorsa PDF, `<` ile başlıyorsa HTML. (İlk 1024 baytın başındaki BOM ve boşluk baytları atılır.) */
function mimeSezgisi(ham: Uint8Array): string | null {
  const ATILAN = new Set([0xef, 0xbb, 0xbf, 0x20, 0x09, 0x0d, 0x0a]);
  const son = Math.min(ham.length, 1024);
  let i = 0;
  while (i < son && ATILAN.has(ham[i]!)) i += 1;
  if (i + 5 <= son && ham[i] === 0x25 && ham[i + 1] === 0x50 && ham[i + 2] === 0x44 && ham[i + 3] === 0x46 && ham[i + 4] === 0x2d) return "application/pdf"; // %PDF-
  if (i < son && ham[i] === 0x3c) return "text/html"; // <
  return null;
}

const B64_KALIBI = /^[A-Za-z0-9+/]*={0,2}$/;
const B64_TABLO = (() => {
  const t = new Int16Array(128).fill(-1);
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (let i = 0; i < abc.length; i += 1) t[abc.charCodeAt(i)] = i;
  return t;
})();
const BOSLUK_GENEL = new RegExp(`[${PYTHON_BOSLUGU}]+`, "g");

/**
 * Python `base64.b64decode(s, validate=True)` (3.12; `binascii.a2b_base64(strict_mode=True)`): yalnız `[A-Za-z0-9+/]` ve en çok iki sondaki `=`; başta `=` yok; eksik ya da fazla
 * dolgu yok (`YQ`, `YQ=`, `YQ===`, `AAAA=`, `AAA==` hepsi geçersiz; veri 4'ün katı değilse dolgu tam olarak tamamlamalıdır). Geçersizse `null`. Boşluk temizliği çağıranındır.
 */
export function b64KatiCoz(s: string): Uint8Array | null {
  if (!B64_KALIBI.test(s)) return null;
  let n = s.length;
  while (n > 0 && s.charCodeAt(n - 1) === 0x3d) n -= 1;
  const dolgu = s.length - n;
  if (n === 0) return dolgu > 0 ? null : new Uint8Array(0); // yalnız `=`: başta dolgu
  const k = n % 4;
  if (k === 1 || (k === 0 && dolgu !== 0) || (k === 2 && dolgu !== 2) || (k === 3 && dolgu !== 1)) return null;
  const tam = n - k;
  const cikti = new Uint8Array((tam / 4) * 3 + (k === 0 ? 0 : k - 1));
  let o = 0;
  for (let i = 0; i < tam; i += 4) {
    const v = (B64_TABLO[s.charCodeAt(i)]! << 18) | (B64_TABLO[s.charCodeAt(i + 1)]! << 12) | (B64_TABLO[s.charCodeAt(i + 2)]! << 6) | B64_TABLO[s.charCodeAt(i + 3)]!;
    cikti[o++] = (v >> 16) & 0xff;
    cikti[o++] = (v >> 8) & 0xff;
    cikti[o++] = v & 0xff;
  }
  if (k === 2) {
    cikti[o++] = ((B64_TABLO[s.charCodeAt(tam)]! << 2) | (B64_TABLO[s.charCodeAt(tam + 1)]! >> 4)) & 0xff;
  } else if (k === 3) {
    const v = (B64_TABLO[s.charCodeAt(tam)]! << 10) | (B64_TABLO[s.charCodeAt(tam + 1)]! << 4) | (B64_TABLO[s.charCodeAt(tam + 2)]! >> 2);
    cikti[o++] = (v >> 8) & 0xff;
    cikti[o++] = v & 0xff;
  }
  return cikti;
}

/**
 * Ham baytlardan metin (Bedesten `Belge`sinin `metin`i): HTML ise `htmlMetne` (baytlar `baytlariCoz` ile, beyansız), PDF ise `pdfMetne`. `belgeCoz`un kullandığı TEK çıkarım yoludur; arşiv kuyruğu
 * tüketicisi (`arsiv/ham-metin.ts`) R2'deki ham baytlardan aynı metni bu işlevle yeniden üretir (parite testi: `test/arsiv/ham-metin-parite.*`).
 *
 * @param mime `belgeCoz`un çözdüğü (küçük harfli, parametresiz) içerik türü; HTML ya da PDF dışı tür `desteklenmeyen_mime` olur.
 * @param uyarilar gövdesi resim olan PDF'in uyarısı buraya eklenir (`pdfMetne`).
 * @throws {AdaptorHatasi} `ayristirma`/`desteklenmeyen_mime`, `kodlama`, `html_cok_buyuk`; `pdf_donusturulemedi`.
 */
export async function belgeMetniCikar(ham: Uint8Array, mime: string, uyarilar: string[]): Promise<string> {
  if (mime === "text/html" || mime === "application/xhtml+xml") return htmlMetne(baytlariCoz(ham, null)[0]);
  if (mime === "application/pdf") return pdfMetne(ham, uyarilar);
  throw new AdaptorHatasi("ayristirma", "desteklenmeyen_mime");
}

/**
 * `data` nesnesindeki `content` (base64) ve `mimeType` alanlarından künyesiz `Belge` kurar.
 *
 * HTML ise `htmlMetne` (baytlar `baytlariCoz` ile, beyansız), PDF ise `pdfMetne` uygulanır. Ham bayt `ham_sha256` ve (≤ 2 MiB ise) `ham_b64` olarak taşınır.
 *
 * @throws {AdaptorHatasi} `ayristirma` (`icerik_yok`, `base64_bozuk`, `desteklenmeyen_mime`, `bos_metin`, `html_cok_buyuk`, ...) ya da `pdf_donusturulemedi`.
 */
export async function belgeCoz(veri: Record<string, unknown>): Promise<Belge> {
  const icerik = veri.content;
  if (typeof icerik !== "string" || pyKirp(icerik) === "") throw new AdaptorHatasi("ayristirma", "icerik_yok");
  const ham = b64KatiCoz(icerik.replace(BOSLUK_GENEL, ""));
  if (ham === null) throw new AdaptorHatasi("ayristirma", "base64_bozuk");
  if (ham.length === 0) throw new AdaptorHatasi("ayristirma", "icerik_yok");

  const mime = mimeOku(veri) || mimeSezgisi(ham);
  if (mime === null) throw new AdaptorHatasi("ayristirma", "desteklenmeyen_mime");
  const uyarilar: string[] = [];
  const metin = await belgeMetniCikar(ham, mime, uyarilar);
  if (pyKirp(metin) === "") throw new AdaptorHatasi("ayristirma", "bos_metin");

  return { ...(await belgeKur(ham, mime, metin)), uyarilar };
}

/**
 * Bir belge ucuna (`getDocumentContent`, `getGerekceContent`) POST atar ve yanıtı `Belge`'ye çözer.
 *
 * 404 + `cm-service` gövdesi `AdaptorHatasi("http_404", "belge_servisi")` olur (`BELGE_SERVISI_ISARETLERI`).
 */
export async function belgeIstegi(istemci: KaynakIstemcisi, url: string, govde: Record<string, unknown>, islem: string): Promise<Belge> {
  const yanit = await istemci.istek("POST", url, { json: govde, beklenen: "json", islem, hataIsaretleri: BELGE_SERVISI_ISARETLERI });
  return belgeCoz(veriyiAyikla(yanit.json));
}
