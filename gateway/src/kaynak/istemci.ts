// Kaynak HTTP istemcisi (Python `adapters-tr/hukuk_tr/http.py` portu; Workers `fetch` üzerinde).
//
// Bütün kaynak istekleri `KaynakIstemcisi.istek` (ve `metinAl`/`jsonAl` sarmalayıcıları) üzerinden geçer; adaptörler `fetch`'i doğrudan kullanmaz.
//
// Sıra (her istekte):
//
// 0. Adres denetimi: adres `https` olmalı, varsayılan porta gitmeli, kullanıcı bilgisi ve IP host'u olmamalı ve `manifest.izinli_hostlar`
//    içinde olmalı; değilse `AdaptorHatasi("ayristirma", "izinsiz_host")` (istek atılmaz).
// 1. Hız: aynı istemcinin ardışık iki isteği arasında `hiz.saniye / hiz.istek` beklenir (ilk istekte beklenmez; her yönlendirme
//    sıçraması da bir istektir). Kova/devre kesici bu dosyada DEĞİLDİR: bekçi DO'sundadır (`bekci.ts`).
// 2. İstek gönderilir (toplam 20 sn, başlık ve gövde okuma dahil; adaptör tek istek için başka süre verebilir, `zamanAsimiMs`) ve `olay: "istek"` günlük satırı yazılır. Gövde akıştan okunur ve
//    en çok `GOVDE_AZAMI_BAYT` bayta izin verilir (aşılırsa `ayristirma`/`govde_cok_buyuk`; kısmi gövde kimseye verilmez).
//    Hata yanıtının (≥ 400) gövdesi yarıda kalırsa durum kodu ve `Retry-After` kaybolmaz: takılan ya da çözülemeyen gövde yanıtı yutmaz, 4. adım
//    eldeki kısımla sınıflandırır; kaynak bağlantıyı KESTİYSE sebep `baglanti_kesildi` kalır (≥ 30 dk devre, daha uzun `Retry-After`'a uyulur).
// 3. Yanıt yönlendirmeyse hedef 0. adımdaki denetimden geçer (`izinsiz_yonlendirme`), sınır aşılırsa `cok_fazla_yonlendirme`;
//    sonra 1.–2. adımlar her sıçrama için yinelenir (`redirect: "manual"`; yönlendirmeler elle izlenir).
// 4. Son yanıt algılayıcılardan (`algila`), `sebepEsle`'den ve kodlama/JSON çözümünden geçer.
//
// Güvenlik: TLS doğrulamasını Workers `fetch` yapar; bu dosya hiçbir TLS seçeneği yazmaz. Tarayıcı UA'sı taklit edilmez.
//
// Günlük: istek başına bir JSON satırı; URL, sorgu dizgisi, gövde, başlık ve kişi adı asla yazılmaz (yalnız `zaman`, `kova`, `kaynak`, `islem`, okunan gövde `bayt` sayısı,
// `olay`, `sure_ms`, varsa `sebep`; reddedilen yönlendirmede `hedef_host`). Hata `ayrinti` metinleri de bunları taşımaz.

import type { KaynakManifesti } from "../manifestler";
import { GERCEK_SAAT, type Saat } from "../saat";
import { istanbulZamani, type Sebep } from "../tipler";
import { baslikDegeri, captchaVarMi, sahteBasariMi, type Beklenen } from "./algila";
import { AdaptorHatasi } from "./hata";
import { baytlariCoz, beyanBul, latin1Coz } from "./kodlama";
import { RETRY_AFTER_AZAMI_SN } from "./sabitler";

export type { Beklenen };
export { RETRY_AFTER_AZAMI_SN };

/** Kaynağa giden tek isteğin toplam süresi (Global Constraints). */
export const ZAMAN_ASIMI_MS = 20_000;
/** Devre süresinin alt sınırı (429/403/418/428 → 120 sn): `retryAfterSn` bildirimi bunun altına inmez. Devreyi bekçi açar. */
export const DEVRE_TABAN_SN = 120;
/** `baglanti_kesildi` devresinin alt sınırı: ≥30 dk. */
export const BAGLANTI_KESILDI_DEVRE_SN = 1800;
/** Bir istekte izlenecek en çok yönlendirme (her sıçrama ayrı istektir: hız beklemesi ve günlük satırıyla). */
export const MAKS_YONLENDIRME = 5;
/** Captcha işareti ve hata etiketi aranan en çok gövde baytı. */
export const TARAMA_SINIRI_BAYT = 1 << 20;
/**
 * Bir kaynak yanıtından okunacak en çok gövde baytı (Workers `fetch` sıkıştırmayı açtıktan sonra sayılır). Aşılırsa okuma durur, akış iptal
 * edilir ve `AdaptorHatasi("ayristirma", "govde_cok_buyuk")` fırlar. `content-length` başlığına güvenilmez: karar okunan gerçek bayt sayısına göredir.
 * Yalnız başarılı (< 300) yanıtlara uygulanır; hata/yönlendirme yanıtları (≥ 300) içerik değildir ve yalnız ilk `TARAMA_SINIRI_BAYT` baytı sebep ve
 * captcha taramasında kullanılır (kalanı okunmaz), böylece büyük bir 429 sayfası devreyi açmaya devam eder.
 */
export const GOVDE_AZAMI_BAYT = 20 * 1024 * 1024;
/** UA sürümü: `loop-hukuk-altyapi/0.1.0 (+<iletişim>)`. */
export const UA_SURUMU = "0.1.0";
/**
 * `jsonAl`/`beklenen: "json"` için en çok iç içe `[`/`{` derinliği; aşan gövde `ayristirma`/`json_degil` olur.
 * Python `json.loads` varsayılan özyineleme sınırında (1000 çerçeve eksi o anki yığın, ~900–950 iç içe düzey) `RecursionError` verir ve
 * `http.py` bunu `json_degil` yapar. V8 `JSON.parse` sınırsız derinliği kabul ettiğinden aynı sonuç burada açıkça kurulur (aşağı akışta
 * özyinelemeli işleyenler — zod vb. — yığını taşırmasın). Gerçek kaynak JSON'ları 10 düzeyin altındadır.
 */
export const JSON_AZAMI_DERINLIK = 1000;

/**
 * JSON metninde `[`/`{` iç içeliği `sinir`i aşıyor mu? Dizge içindekiler (kaçışlı tırnaklar dahil) sayılmaz; tek geçiş, aşınca erken çıkar
 * (200 000 düzeyli düşmanca gövde ~1000 karakterde biter). Metin geçerli JSON olmak zorunda değildir: geçersizse ayrıştırma zaten `json_degil` verir.
 */
export function jsonCokDerinMi(metin: string, sinir: number = JSON_AZAMI_DERINLIK): boolean {
  let derinlik = 0;
  let dizgede = false;
  for (let i = 0; i < metin.length; i++) {
    const c = metin.charCodeAt(i);
    if (dizgede) {
      if (c === 92) {
        i += 1; // ters bölü kaçışı: sonraki karakter (`"` dahil) dizgeyi kapatmaz
      } else if (c === 34) {
        dizgede = false;
      }
    } else if (c === 34) {
      dizgede = true;
    } else if (c === 91 || c === 123) {
      derinlik += 1;
      if (derinlik > sinir) return true;
    } else if (c === 93 || c === 125) {
      if (derinlik > 0) derinlik -= 1;
    }
  }
  return false;
}

const YONLENDIRME_KODLARI: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);
const GOVDE_BASLIKLARI: ReadonlySet<string> = new Set(["content-type", "content-length", "transfer-encoding"]);
/** Okunmuş (çözülmüş) gövdeyi taşıyan yanıttan çıkarılan, tel kodlamasını anlatan başlıklar. */
const KODLAMA_BASLIKLARI: ReadonlySet<string> = new Set(["content-encoding", "content-length", "transfer-encoding"]);
const ALAN_DISI_BASLIKLAR: ReadonlySet<string> = new Set(["authorization", "proxy-authorization", "cookie"]);
/** Bekçinin devresini açan sebepler (burada yalnız `retryAfterSn` süresini belirler). */
const ACAN_SEBEPLER: ReadonlySet<string> = new Set(["hiz_siniri", "insan_dogrulamasi", "baglanti_kesildi", "http_403", "http_418", "http_428"]);

export type Yanit = {
  durum: number;
  /** Okunmuş gövdeyi anlatmayan başlıklar (`content-encoding`, `content-length`, `transfer-encoding` çıkarılmıştır). */
  basliklar: Headers;
  bayt: Uint8Array;
  /** Son sıçramanın adresi. */
  sonUrl: string;
};
/** `html` beklenirken (`metinAl`): `bayt` bayt kanıtıyla çözülmüş `metin`. */
export type MetinYaniti = Yanit & { metin: string };
/** `json` beklenirken (`jsonAl`): ayrıştırılmış `json`. */
export type JsonYaniti<T = unknown> = MetinYaniti & { json: T };

/** `istek`'in `hataIsaretleri` argümanı: `{ durum kodu: { gövde işareti: ayrıntı etiketi } }` (ör. Bedesten `{ 404: { "cm-service": "belge_servisi" } }`). */
export type HataIsaretleri = Readonly<Record<number, Readonly<Record<string, string>>>>;

export type IstekSecenekleri = {
  /**
   * @internal Yalnız `iptalGorunumu` doldurur: bu sinyal iptal edilmişse (adaptörün 45 sn işlem süresi aşıldı, çağrı terk edildi) istek ağa HİÇ çıkmaz ve hız sırasında yer
   * tutmaz; `AdaptorHatasi("zaman_asimi", "islem_suresi")` fırlar. Uçuştaki (zaten gönderilmiş) istek kendi süre sınırında biter; sınırı 20 sn'den uzun olan ya da `zamanAsimiMs` veren istek hemen kesilir.
   */
  iptal?: AbortSignal;
  /** Yalnız günlük içindir. */
  islem?: string;
  /** Bu isteğin (yönlendirmeleriyle her sıçramanın) süre sınırı; verilmezse istemcininki (`ZAMAN_ASIMI_MS`). Süre veren istek işlem sınırında (`cagir.ts`, 45 sn) uçuştayken de kesilir. */
  zamanAsimiMs?: number;
  /** JSON gövde (`content-type: application/json`; çağıranın başlığı önceliklidir). `govde` ile birlikte verilemez. */
  json?: unknown;
  /** Ham gövde (UTF-8 olarak gönderilir; içerik türünü çağıran `basliklar` ile verir). `json` ile birlikte verilemez. */
  govde?: string;
  /** Çağıranın başlıkları (`User-Agent` yasaktır: istemci belirler). */
  basliklar?: Record<string, string>;
  /**
   * Yanıtın durum kodu anahtarlardan biriyse, devre açmayan bir `http_<kod>` ise ve gövdesi (ilk `TARAMA_SINIRI_BAYT` bayt, büyük/küçük harf duyarsız)
   * o koda ait işaretlerden birini içeriyorsa `AdaptorHatasi.ayrinti` o işaretin ETİKETİ olur (ekleme sırasına göre ilk eşleşen). Gövde metni hiçbir
   * yere yazılmaz. `sebep` ve devre davranışı değişmez; 429/403/418/428 ve captcha için etiket yok sayılır. Gövde ISO-8859-1 olarak taranır:
   * işaretler ASCII olmalıdır.
   */
  hataIsaretleri?: HataIsaretleri;
  /** İzlenecek en çok yönlendirme (varsayılan `MAKS_YONLENDIRME`). 0: izlenmez, `cok_fazla_yonlendirme` olur; çağrı tek HTTP isteği kalsın diye (Resmî Gazete ve mevzuat.gov.tr'nin ortak kovası çağrı sayar). */
  yonlendirmeAzami?: number;
  /** Aynı ana makinenin `http:` adresine yönlendirme `https:` ile izlenir (CELLAR adreslerini öyle yazar); `http:`ye istek yine gitmez. */
  httpsYap?: boolean;
};

/** `istek`'in ek seçeneği: yanıttan ne beklendiği (Python `beklenen`). `metinAl`/`jsonAl` bunu kendileri verir. */
type BeklenenSecenegi = { beklenen?: Beklenen };

/** Test ve bekçi bağlantısı için enjekte edilebilen bağımlılıklar. */
export type IstemciSecenekleri = {
  fetchFn?: typeof fetch;
  saat?: Saat;
  /** Hız beklemesi (verilmezse `saat.bekle`). */
  bekle?: (ms: number) => Promise<void>;
  /** Günlük satırı alıcısı (verilmezse `console.log(JSON.stringify(satir))`). */
  gunluk?: (satir: Readonly<Record<string, unknown>>) => void;
  /** Tek isteğin süre sınırı; verilmezse `ZAMAN_ASIMI_MS` (20 sn). Üretimde yalnız köprülü kaynakta verilir (`cagir.ts`, `kopru.ts`); öbür değerler testler içindir. */
  zamanAsimiMs?: number;
};

/** İstemcinin manifestten kullandığı alanlar (her tam manifest bunu karşılar). */
export type IstemciManifesti = Pick<KaynakManifesti, "kimlik" | "kova" | "izinli_hostlar" | "hiz" | "devre_kesici_sn">;

// --- UA ---------------------------------------------------------------------------------------------

/**
 * `loop-hukuk-altyapi/<sürüm> (+<iletişim>)`. İletişim adresi zorunludur; boşsa ya da parantez/satır sonu içeriyorsa istek hiç çıkmaz:
 * `AdaptorHatasi("ayristirma", "yapilandirma")`. Başka ürünün UA'sı taklit edilmez (Global Constraints).
 */
export function uaOlustur(iletisim: string | null | undefined): string {
  const ham = (iletisim ?? "").trim();
  if (ham === "" || /[()\r\n]/.test(ham)) throw new AdaptorHatasi("ayristirma", "yapilandirma");
  return `loop-hukuk-altyapi/${UA_SURUMU} (+${ham})`;
}

// --- sebep eşleme -----------------------------------------------------------------------------------

/**
 * `fetch` istisna iletisinde (ve `cause` zincirinde) aranan SABİT TLS ifadeleri. Workers/Node/undici'nin belgelenmiş sertifika ve el sıkışma hata
 * iletileri ve kodlarıdır; istisnanın kendi iletisi hiçbir yere yazılmaz, yalnız eşleşip eşleşmediğine bakılır. Eşleşmeyen her ağ hatası
 * `baglanti_kesildi` olur (Python'daki gibi: TLS el sıkışma EOF'u/sıfırlaması kesilmedir, sertifika/protokol hatası `tls`'tir).
 */
const TLS_KALIBI =
  /tls peer's certificate|certificate verify failed|unable to verify the first certificate|unable to get (?:local )?issuer cert|self[- ]signed certificate|certificate has expired|does not match certificate|invalid ssl certificate|handshake fail|(?<![a-z0-9_])(?:cert_has_expired|depth_zero_self_signed_cert|self_signed_cert_in_chain|unable_to_verify_leaf_signature|unable_to_get_issuer_cert_locally|err_tls_cert_altname_invalid|tls_certificate_error|tls_protocol_error)(?![a-z0-9_])/i;
/** Gövde çözme (sıkıştırma) hataları: Python'da `httpx.DecodingError` → `ayristirma`. */
const COZME_KALIBI = /z_data_error|z_buf_error|incorrect header check|invalid (?:stored block|distance|code|block type)|decompress|decod(?:e|ing) (?:body|error|fail)/i;

function hataAdi(hata: unknown): string {
  if (hata !== null && typeof hata === "object") {
    const ad = (hata as { name?: unknown }).name;
    if (typeof ad === "string" && /^[A-Za-z0-9_]{1,64}$/.test(ad)) return ad;
  }
  return "Error";
}

function zamanAsimiMi(hata: unknown): boolean {
  const ad = hataAdi(hata);
  return ad === "TimeoutError" || ad === "AbortError";
}

/** Çağıran/yerel değer hatası (Python `ValueError` ailesi): kaynağa ya da ağa ait değildir, devre açmamalıdır. */
function degerHatasiMi(hata: unknown): boolean {
  return hata instanceof RangeError || hata instanceof URIError || hata instanceof SyntaxError;
}

/** İstisnanın ve `cause` zincirinin (en çok 4 düğüm) `message`/`code` metinleri. */
function hataMetinleri(hata: unknown): string[] {
  const metinler: string[] = [];
  let simdiki: unknown = hata;
  for (let i = 0; i < 4 && simdiki !== null && typeof simdiki === "object"; i += 1) {
    const { message, code, cause } = simdiki as { message?: unknown; code?: unknown; cause?: unknown };
    if (typeof message === "string") metinler.push(message);
    if (typeof code === "string") metinler.push(code);
    simdiki = cause;
  }
  if (typeof hata === "string") metinler.push(hata);
  return metinler;
}

function istisnaSebebi(hata: unknown): Sebep {
  if (zamanAsimiMi(hata)) return "zaman_asimi";
  const nesne = hata !== null && typeof hata === "object";
  if (degerHatasiMi(hata) || !(nesne || typeof hata === "string")) throw new Error("sınıflandırılamayan istisna");
  const metinler = hataMetinleri(hata);
  if (metinler.some((m) => TLS_KALIBI.test(m))) return "tls";
  if (metinler.some((m) => COZME_KALIBI.test(m))) return "ayristirma";
  return "baglanti_kesildi";
}

/** İstisna "karşı taraf bağlantıyı kesti" mi demek (`sebepEsle` ile aynı kural; sınıflandırılamayan yerel hata değildir)? */
function baglantiKesildiMi(hata: unknown): boolean {
  try {
    return istisnaSebebi(hata) === "baglanti_kesildi";
  } catch {
    return false;
  }
}

/**
 * HTTP kodu ya da istisnadan `sebep` (tek yerde eşleme; Global Constraints).
 *
 * - 429 → `hiz_siniri`.
 * - 403/418/428/503: captcha işareti varsa `insan_dogrulamasi`, yoksa `http_<kod>` (503: Cloudflare "Under Attack"/JS challenge sayfası 503 ile gelir; işaretsiz 503 devre açmaz).
 * - İstisnalar: zaman aşımı (`TimeoutError`/`AbortError`) → `zaman_asimi`; ileti ya da `cause` zincirinde sabit TLS ifadesi (`TLS_KALIBI`) → `tls`;
 *   gövde çözme hatası → `ayristirma`; başka her ağ hatası → `baglanti_kesildi`. `RangeError`/`URIError`/`SyntaxError` ve Error olmayan değerler
 *   sınıflandırılmaz (yerel hata: devre açılmamalı; `KaynakIstemcisi` bunu `ayristirma`/`yerel_hata` yapar).
 * - Diğer ≥400 (ve izlenmeyen 3xx) → `http_<kod>`.
 * - Başarılı (<400) kodlu ama captcha işaretli sayfa → `insan_dogrulamasi`.
 *
 * @throws Error hiçbir hata yoksa (kod başarılı ve captcha yok) ya da istisna kaynağa/ağa ait değilse.
 */
export function sebepEsle(kod: number | null, istisna: unknown, captcha: readonly string[]): Sebep {
  if (istisna !== null && istisna !== undefined) return istisnaSebebi(istisna);
  if (kod === null || kod === undefined) throw new Error("kod ya da istisna verilmeli");
  if (kod === 429) return "hiz_siniri";
  if (kod === 403 || kod === 418 || kod === 428 || kod === 503) return captcha.length > 0 ? "insan_dogrulamasi" : `http_${kod}`;
  if (kod >= 400) return `http_${kod}`;
  if (captcha.length > 0) return "insan_dogrulamasi";
  if (kod >= 300) return `http_${kod}`;
  throw new Error(`başarılı yanıt için sebep yok: ${kod}`);
}

const AY_ADLARI = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const HTTP_TARIHI =
  /^(?:[A-Za-z]{3},\s*)?(\d{1,2})\s+([A-Za-z]{3})\s+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(GMT|UTC?|Z|[+-]\d{4})?$/i;

/** RFC 2822 / IMF-fixdate tarihi (epoch ms) ya da `null` (Python `parsedate_to_datetime` alt kümesi; saat dilimsiz = UTC). */
function httpTarihiMs(ham: string): number | null {
  const e = HTTP_TARIHI.exec(ham);
  if (e === null) return null;
  const ay = AY_ADLARI.indexOf(e[2].toLowerCase());
  if (ay < 0) return null;
  let yil = Number(e[3]);
  if (e[3].length === 2) yil += yil < 50 ? 2000 : 1900;
  else if (e[3].length === 3) yil += 1900;
  const gun = Number(e[1]);
  const saat = Number(e[4]);
  const dakika = Number(e[5]);
  const saniye = e[6] === undefined ? 0 : Number(e[6]);
  if (gun < 1 || gun > 31 || saat > 23 || dakika > 59 || saniye > 60) return null;
  let ms = Date.UTC(yil, ay, gun, saat, dakika, saniye);
  const bolge = e[7];
  if (bolge !== undefined && /^[+-]\d{4}$/.test(bolge)) {
    const isaret = bolge.startsWith("-") ? -1 : 1;
    ms -= isaret * (Number(bolge.slice(1, 3)) * 60 + Number(bolge.slice(3, 5))) * 60_000;
  }
  // Date.UTC taşan günü sessizce kaydırır (31 Şubat → Mart): takvimde olmayan tarih geçersizdir.
  const kontrol = new Date(Date.UTC(yil, ay, gun));
  if (kontrol.getUTCMonth() !== ay || kontrol.getUTCDate() !== gun) return null;
  return ms;
}

/**
 * `Retry-After` (saniye ya da HTTP tarihi) → kaynağın verdiği HAM süre (sn): üst sınır uygulanmaz, tabana yükseltilmez. Çözülemeyen/boş değer `null`, geçmiş tarih 0.
 * `simdiMs`: tarih biçiminde kalan süreyi hesaplamak için şimdiki zaman (epoch ms).
 */
export function hamRetryAfterSnOku(basliklar: Headers, simdiMs: number): number | null {
  const ham = (baslikDegeri(basliklar, "retry-after") ?? "").trim();
  if (ham === "") return null;
  if (/^[0-9]+$/.test(ham)) return Math.min(Number(ham), Number.MAX_SAFE_INTEGER); // çok uzun rakam dizisi `Infinity` olmasın (JSON'da `null` görünürdü)
  const tarih = httpTarihiMs(ham);
  return tarih === null ? null : Math.max(0, Math.ceil((tarih - simdiMs) / 1000));
}

/** Devre süresine girecek `Retry-After` (sn): {@link hamRetryAfterSnOku} değeri, en çok `RETRY_AFTER_AZAMI_SN`. */
export function retryAfterSnOku(basliklar: Headers, simdiMs: number): number | null {
  const ham = hamRetryAfterSnOku(basliklar, simdiMs);
  return ham === null ? null : Math.min(ham, RETRY_AFTER_AZAMI_SN);
}

/** `istek`'in `hataIsaretleri` argümanını denetler ve işaretleri küçük harfe çevirip kopyalar (çağıran hatası: `TypeError`). */
export function hataIsaretleriniDenetle(hataIsaretleri: unknown): Map<number, Map<string, string>> {
  const sonuc = new Map<number, Map<string, string>>();
  if (hataIsaretleri === undefined || hataIsaretleri === null) return sonuc;
  if (typeof hataIsaretleri !== "object" || Array.isArray(hataIsaretleri)) {
    throw new TypeError("hataIsaretleri {durum kodu: {işaret: etiket}} olmalı");
  }
  for (const [anahtar, isaretler] of Object.entries(hataIsaretleri)) {
    const kod = /^[0-9]+$/.test(anahtar) ? Number(anahtar) : Number.NaN;
    if (!(kod >= 300 && kod <= 599)) {
      throw new TypeError(`hataIsaretleri anahtarı 300–599 arası HTTP durum kodu olmalı: ${JSON.stringify(anahtar)}`);
    }
    if (isaretler === null || typeof isaretler !== "object" || Array.isArray(isaretler) || Object.keys(isaretler).length === 0) {
      throw new TypeError(`hataIsaretleri[${kod}] boş olmayan {işaret: etiket} nesnesi olmalı`);
    }
    const kodlu = new Map<string, string>();
    for (const [isaret, etiket] of Object.entries(isaretler as Record<string, unknown>)) {
      if (isaret === "" || !/^[\x00-\x7f]*$/.test(isaret)) {
        throw new TypeError(`hataIsaretleri[${kod}] işareti boş olmayan ASCII dizgi olmalı: ${JSON.stringify(isaret)}`);
      }
      if (typeof etiket !== "string" || etiket === "") {
        throw new TypeError(`hataIsaretleri[${kod}] etiketi boş olmayan dizgi olmalı: ${JSON.stringify(isaret)}`);
      }
      kodlu.set(isaret.toLowerCase(), etiket);
    }
    sonuc.set(kod, kodlu);
  }
  return sonuc;
}

// --- çerezler ---------------------------------------------------------------------------------------

type Cerez = { ad: string; deger: string; alan: string; yalnizHost: boolean; yol: string; bitisMs: number | null; sira: number };

const ASCII_YAZDIRILABILIR = /^[\x20-\x7e]*$/;

/** RFC 6265 §5.1.4 varsayılan yol. */
function varsayilanYol(url: URL): string {
  const yol = url.pathname;
  if (!yol.startsWith("/")) return "/";
  const son = yol.lastIndexOf("/");
  return son <= 0 ? "/" : yol.slice(0, son);
}

function yolEsler(istekYolu: string, cerezYolu: string): boolean {
  if (istekYolu === cerezYolu) return true;
  return istekYolu.startsWith(cerezYolu) && (cerezYolu.endsWith("/") || istekYolu[cerezYolu.length] === "/");
}

/**
 * Bellekte tutulan çerez kavanozu (istemci örneği ömrünce; diske yazılmaz).
 *
 * Adı, değeri, alanı ya da yolu ASCII yazdırılabilir olmayan çerezi hiç saklamaz (yanıt yine normal işlenir). Python `_AsciiCerezPolitikasi` ile
 * aynı politika; çerez kuralları RFC 6265'in küçük bir alt kümesidir (host-only/Domain eşleşmesi, yol, `Max-Age`/`Expires`).
 */
export class CerezKavanozu {
  #cerezler: Cerez[] = [];
  #sayac = 0;

  get boyut(): number {
    return this.#cerezler.length;
  }

  temizle(): void {
    this.#cerezler = [];
  }

  /** `Set-Cookie` satırlarını işler (`url`: yanıtı veren adres). */
  isle(satirlar: readonly string[], url: URL, simdiMs: number): void {
    const host = url.hostname;
    for (const satir of satirlar) {
      const parcalar = satir.split(";");
      const ilk = parcalar[0];
      const esit = ilk.indexOf("=");
      if (esit < 0) continue;
      const ad = ilk.slice(0, esit).trim();
      const deger = ilk.slice(esit + 1).trim();
      if (ad === "") continue;
      let alanOz: string | null = null;
      let yolOz: string | null = null;
      let maxAge: number | null = null;
      let sonlanma: number | null = null;
      for (const p of parcalar.slice(1)) {
        const i = p.indexOf("=");
        const k = (i < 0 ? p : p.slice(0, i)).trim().toLowerCase();
        const v = i < 0 ? "" : p.slice(i + 1).trim();
        if (k === "domain" && v !== "") alanOz = v.replace(/^\./, "").toLowerCase();
        else if (k === "path") yolOz = v;
        else if (k === "max-age" && /^-?[0-9]+$/.test(v)) maxAge = Number(v);
        else if (k === "expires") {
          const t = Date.parse(v);
          if (!Number.isNaN(t)) sonlanma = t;
        }
      }
      let alan = host;
      let yalnizHost = true;
      if (alanOz !== null) {
        if (!alanOz.includes(".") || !(host === alanOz || host.endsWith(`.${alanOz}`))) continue; // başka siteye çerez yazılamaz
        alan = alanOz;
        yalnizHost = false;
      }
      const yol = yolOz !== null && yolOz.startsWith("/") ? yolOz : varsayilanYol(url);
      const bitisMs = maxAge !== null ? simdiMs + maxAge * 1000 : sonlanma;
      const ayni = (c: Cerez): boolean => c.ad === ad && c.alan === alan && c.yol === yol;
      if (bitisMs !== null && bitisMs <= simdiMs) {
        this.#cerezler = this.#cerezler.filter((c) => !ayni(c)); // silme isteği
        continue;
      }
      if (![ad, deger, alan, yol].every((d) => ASCII_YAZDIRILABILIR.test(d))) continue;
      this.#cerezler = this.#cerezler.filter((c) => !ayni(c));
      this.#cerezler.push({ ad, deger, alan, yalnizHost, yol, bitisMs, sira: (this.#sayac += 1) });
    }
  }

  /** `url` için gönderilecek `Cookie` başlığı değeri (yoksa `null`). Uzun yol önce, eşitlikte eski önce. */
  baslik(url: URL, simdiMs: number): string | null {
    const host = url.hostname;
    this.#cerezler = this.#cerezler.filter((c) => c.bitisMs === null || c.bitisMs > simdiMs);
    const uygun = this.#cerezler
      .filter((c) => (c.yalnizHost ? host === c.alan : host === c.alan || host.endsWith(`.${c.alan}`)) && yolEsler(url.pathname, c.yol))
      .sort((a, b) => b.yol.length - a.yol.length || a.sira - b.sira);
    return uygun.length === 0 ? null : uygun.map((c) => `${c.ad}=${c.deger}`).join("; ");
  }
}

// --- yardımcılar ------------------------------------------------------------------------------------

const YOK = (): undefined => undefined;

/**
 * Sinyal iptal edilince reddeden söz. İptal sinyaline uymayan işlemleri (askıda kalan bir `fetch`, kendiliğinden düşmeyen bir gövde akışı) zaman
 * aşımına bağlamak için `Promise.race` ile yarıştırılır. Reddi her durumda "işlenmiş" sayılır (yarışı yanıt kazanırsa işlenmemiş ret oluşmaz).
 */
function iptalSozu(sinyal: AbortSignal): Promise<never> {
  const soz = new Promise<never>((_, reddet) => {
    if (sinyal.aborted) reddet(sinyal.reason);
    else sinyal.addEventListener("abort", () => reddet(sinyal.reason), { once: true });
  });
  soz.catch(YOK);
  return soz;
}

/** @internal Yalnız testler: `iptalGorunumu`'nun sardığı gerçek istemciyi verir (görünümler çağrı başınadır; "kaynak başına tek örnek" bunun üzerinden sınanır). */
export const ASIL_ISTEMCI: unique symbol = Symbol("asil-istemci");

/** Adaptör işlem süresi aşılıp çağrı terk edildiyse (iptal sinyali) hiçbir yeni istek başlatılmaz. */
function iptalDenetle(iptal: AbortSignal | undefined): void {
  if (iptal?.aborted === true) throw new AdaptorHatasi("zaman_asimi", "islem_suresi");
}

function birlestir(parcalar: readonly Uint8Array[], toplam: number): Uint8Array {
  if (parcalar.length === 1) return parcalar[0];
  const sonuc = new Uint8Array(toplam);
  let konum = 0;
  for (const p of parcalar) {
    sonuc.set(p, konum);
    konum += p.byteLength;
  }
  return sonuc;
}

type HamYanit = { durum: number; basliklar: Headers; bayt: Uint8Array };

// --- kaynak istemcisi -------------------------------------------------------------------------------

/**
 * Bir kaynağın (manifest) HTTP istemcisi. Örnek başına çerezler ve hız durumu tutulur.
 *
 * Host denetimi (SSRF ve açık yönlendirme koruması): her istek ve her yönlendirme sıçraması `https` olmalı, portu varsayılan (443) olmalı, kullanıcı bilgisi
 * ve IP host'u olmamalı ve `manifest.izinli_hostlar` içinde olmalıdır. İlk adres uymazsa istek hiç gönderilmez (`ayristirma`/`izinsiz_host`).
 * Yönlendirmeler elle izlenir (en çok `MAKS_YONLENDIRME`); uymayan bir `Location` izlenmez ve HİÇ istek gönderilmez (`ayristirma`/`izinsiz_yonlendirme`),
 * sınır aşılırsa `ayristirma`/`cok_fazla_yonlendirme`. Her sıçrama hız beklemesinden geçer ve ayrı günlük satırı yazar; `Yanit.sonUrl` son sıçramanın adresidir.
 *
 * Günlük: her giden istek için `olay: "istek"` satırı; reddedilen yönlendirme için ayrıca `olay: "izinsiz_yonlendirme"` satırı ve yalnız `hedef_host`
 * (çözülemiyorsa `null`; yol/sorgu asla).
 *
 * Python'dan bilinçli sapmalar: kova/devre kesici yoktur (bekçi DO'sundadır; burada yalnız ardışık istekler arası `hiz.saniye / hiz.istek` beklenir);
 * TLS bağlamı/ara sertifika paketi yoktur (Workers `fetch` yapar); çerezler istemci ömrünce bellekte tutulur; zaman aşımı `AbortSignal.timeout` ile başlık ve gövde
 * okumayı kapsar.
 */
export class KaynakIstemcisi {
  readonly #manifest: IstemciManifesti;
  readonly #ua: string;
  readonly #fetchFn: typeof fetch;
  readonly #saat: Saat;
  readonly #bekle: (ms: number) => Promise<void>;
  readonly #gunluk: (satir: Readonly<Record<string, unknown>>) => void;
  readonly #zamanAsimiMs: number;
  readonly #cerezler = new CerezKavanozu();
  #sonIstekMs: number | null = null;
  #hizSirasi: Promise<void> = Promise.resolve();

  constructor(manifest: IstemciManifesti, ua: string, secenekler: IstemciSecenekleri = {}) {
    if (!ua || /[\r\n]/.test(ua)) throw new AdaptorHatasi("ayristirma", "yapilandirma");
    try {
      new Headers({ "user-agent": ua });
    } catch {
      throw new AdaptorHatasi("ayristirma", "yapilandirma"); // başlık değeri olamayan UA (ör. Latin-1 dışı karakter)
    }
    this.#manifest = manifest;
    this.#ua = ua;
    this.#fetchFn = secenekler.fetchFn ?? ((girdi, init) => fetch(girdi, init)); // `fetch` bir nesne üyesi olarak çağrılırsa Workers "Illegal invocation" verir
    this.#saat = secenekler.saat ?? GERCEK_SAAT;
    const saat = this.#saat;
    this.#bekle = secenekler.bekle ?? ((ms) => saat.bekle(ms));
    this.#gunluk = secenekler.gunluk ?? ((satir) => console.log(JSON.stringify(satir)));
    this.#zamanAsimiMs = secenekler.zamanAsimiMs ?? ZAMAN_ASIMI_MS;
  }

  get manifest(): IstemciManifesti {
    return this.#manifest;
  }

  get ua(): string {
    return this.#ua;
  }

  /** Bellekteki çerez sayısı (testler ve tanı içindir; değerler açılmaz). */
  get cerezSayisi(): number {
    return this.#cerezler.boyut;
  }

  /** Çerezleri siler. Tekrar çağrılması ya da hiç istek atılmamış olması zararsızdır. */
  async kapat(): Promise<void> {
    this.#cerezler.temizle();
  }

  /**
   * Bu istemciye bağlı, ÇAĞRI-ÖZEL görünüm (R3 M-1). Adaptöre bu verilir: adaptörün işlem süresi (45 sn) dolup `iptal` sinyali iptal edilince terk edilen adaptör
   * `istek`/`metinAl`/`jsonAl` ile YENİ istek (ya da yönlendirme sıçraması, hız beklemesi) başlatamaz, `AdaptorHatasi("zaman_asimi", "islem_suresi")` alır.
   * Çerez kavanozu, hız sırası ve manifest istemciyle ortaktır; yalnız iptal denetimi eklenir. Uçuştaki istek (kendi süre sınırına dek) etkilenmez; `zamanAsimiMs` veren ya da sınırı 20 sn'den uzun istek kesilir.
   * `kisaSure`: isteklerin ve istemcinin uzun süresi yok sayılır, hiçbiri 20 sn'yi aşmaz.
   * (`Proxy`: `#` özel alanlı sınıfta görünümün `this`'i hedefe bağlanmalıdır.)
   */
  iptalGorunumu(iptal: AbortSignal, kisaSure = false): KaynakIstemcisi {
    return new Proxy(this, {
      get(hedef, ozellik) {
        if (ozellik === ASIL_ISTEMCI) return hedef;
        if (ozellik === "istek" || ozellik === "metinAl" || ozellik === "jsonAl") {
          const islev = Reflect.get(hedef, ozellik, hedef) as (yontem: string, url: string, secenekler: IstekSecenekleri) => unknown;
          return (yontem: string, url: string, secenekler: IstekSecenekleri = {}) => islev.call(hedef, yontem, url, { ...secenekler, iptal, ...(kisaSure ? { zamanAsimiMs: hedef.#zamanAsimiMs > ZAMAN_ASIMI_MS ? ZAMAN_ASIMI_MS : undefined } : {}) });
        }
        const deger: unknown = Reflect.get(hedef, ozellik, hedef);
        return typeof deger === "function" ? (deger as (...a: unknown[]) => unknown).bind(hedef) : deger;
      },
    });
  }

  /** `html` bekler: yanıt `metin`i bayt kanıtıyla çözülür (UTF-8 → windows-1254). */
  metinAl(yontem: "GET" | "POST", url: string, secenekler: IstekSecenekleri = {}): Promise<MetinYaniti> {
    return this.istek(yontem, url, { ...secenekler, beklenen: "html" });
  }

  /** `json` bekler: yanıt `json`u ayrıştırılmıştır; JSON yerine HTML gelirse `ayristirma`/`sahte_basari`, bozuk JSON `ayristirma`/`json_degil`. */
  jsonAl<T = unknown>(yontem: "GET" | "POST", url: string, secenekler: IstekSecenekleri = {}): Promise<JsonYaniti<T>> {
    return this.istek(yontem, url, { ...secenekler, beklenen: "json" }) as Promise<JsonYaniti<T>>;
  }

  /**
   * Kaynağa istek atar (yönlendirmeleri izleyerek) ve doğrulanmış `Yanit` döner; her kaynak hatası `AdaptorHatasi`'dır.
   *
   * `beklenen` verilmezse `bayt` (yalnız bayt düzeyi denetimler: durum kodu, captcha, `/404.html` sahte başarısı).
   *
   * Yönlendirmede yöntem şu kurallara uyar: 303 → GET; 302 → GET; 301 + POST → GET (gövde ve gövde başlıkları atılır); 307/308 yöntemi ve gövdeyi korur.
   *
   * @throws AdaptorHatasi izinsiz host/şema/IP ya da yönlendirme; ağ/TLS/zaman aşımı hatası; 4xx/5xx; captcha işareti; sahte başarı; kodlama ya da JSON çözme hatası.
   * @throws TypeError çağıran hatası (`User-Agent` başlığı, hem `json` hem `govde`, GET ile `json`/`govde`, biçimi bozuk `hataIsaretleri`, geçersiz başlık değeri).
   */
  istek(yontem: "GET" | "POST", url: string, secenekler: IstekSecenekleri & { beklenen: "json" }): Promise<JsonYaniti>;
  istek(yontem: "GET" | "POST", url: string, secenekler: IstekSecenekleri & { beklenen: "html" }): Promise<MetinYaniti>;
  istek(yontem: "GET" | "POST", url: string, secenekler?: IstekSecenekleri & BeklenenSecenegi): Promise<Yanit>;
  async istek(yontem: "GET" | "POST", url: string, secenekler: IstekSecenekleri & BeklenenSecenegi = {}): Promise<Yanit> {
    const { islem = null, json, govde, basliklar, hataIsaretleri, beklenen = "bayt", iptal, yonlendirmeAzami = MAKS_YONLENDIRME, httpsYap = false, zamanAsimiMs } = secenekler;
    if (json !== undefined && govde !== undefined) throw new TypeError("json ve govde birlikte verilemez");
    // `fetch` GET/HEAD isteğine gövde verilince TypeError atar; bu çağıran hatası ağ kopması (devre açan `baglanti_kesildi`) sanılmasın diye ağa çıkmadan reddedilir.
    // (Tür yalnız GET|POST kabul eder; çalışma zamanı denetimi JS çağıranlarını ve `as` ile geçirilen `HEAD`'i de kapsar.)
    if ((json !== undefined || govde !== undefined) && yontem !== "POST") throw new TypeError("json/govde yalnız POST isteğiyle gönderilebilir");
    for (const ad of Object.keys(basliklar ?? {})) {
      if (ad.toLowerCase() === "user-agent") throw new TypeError("User-Agent başlığı istemci tarafından belirlenir; çağıran değiştiremez");
    }
    const isaretlerKodlu = hataIsaretleriniDenetle(hataIsaretleri);
    let hedef = this.#hedefDenetle(url, "izinsiz_host"); // ağa çıkmadan önce
    let baslik: Record<string, string> = { ...(basliklar ?? {}) };
    new Headers(baslik); // geçersiz başlık adı/değeri çağıranın hatasıdır (TypeError): ağa çıkmadan önce
    let govdeBayt: Uint8Array | null = null;
    if (json !== undefined) {
      govdeBayt = new TextEncoder().encode(JSON.stringify(json));
      if (!Object.keys(baslik).some((a) => a.toLowerCase() === "content-type")) baslik["content-type"] = "application/json";
    } else if (govde !== undefined) {
      govdeBayt = new TextEncoder().encode(govde); // `Uint8Array` gövdede fetch kendiliğinden `content-type` eklemez
    }

    let yontemSimdi: "GET" | "POST" = yontem;
    let izlenen = 0;
    for (;;) {
      iptalDenetle(iptal); // terk edilmiş çağrı yeni sıçrama/istek başlatmaz (ilk turda: hiç başlatmaz)
      await this.#hizBekle(iptal);
      const baslangic = this.#saat.simdi();
      let sebep: string | null = null;
      let yanitBayti: number | null = null;
      let yonlendirme: { kod: number; yeni: URL } | null = null;
      try {
        try {
          const ham = await this.#tekIstek(yontemSimdi, hedef, baslik, govdeBayt, zamanAsimiMs, iptal);
          yanitBayti = ham.bayt.byteLength;
          const yeni = this.#yonlendirmeHedefi(ham, hedef, izlenen, yonlendirmeAzami, islem, httpsYap);
          if (yeni === null) return this.#yanitiIsle(ham, hedef, beklenen, isaretlerKodlu);
          yonlendirme = { kod: ham.durum, yeni };
        } catch (hata) {
          // Kaynağın beklenmedik baytları/başlıkları çağırana değer hatası olarak sızmaz (Python `ValueError`): `yanit_cozulemedi`.
          // Programlama hataları (TypeError ...) olduğu gibi yayılır (çağıran `ic_hata` yapar).
          if (hata instanceof AdaptorHatasi || !degerHatasiMi(hata)) throw hata;
          throw new AdaptorHatasi("ayristirma", "yanit_cozulemedi");
        }
      } catch (hata) {
        if (hata instanceof AdaptorHatasi) sebep = hata.sebep;
        throw hata;
      } finally {
        this.#gunlukYaz("istek", islem, {
          sure_ms: Math.max(Math.round(this.#saat.simdi() - baslangic), 0),
          // Okunan gövde baytı (R3 M-10: bekçi DO'sunun 128 MB belleğiyle ilişkilendirmek için; içerik asla yazılmaz). Yanıt hiç alınamadıysa yok.
          ...(yanitBayti !== null ? { bayt: yanitBayti } : {}),
          ...(sebep !== null ? { sebep } : {}),
        });
      }
      izlenen += 1;
      if (yonlendirme === null) throw new Error("yönlendirme hedefi yok"); // ulaşılamaz: yanıt ya döndü ya da fırlattı
      const { kod, yeni } = yonlendirme;
      const sonraki = this.#yonlendirmeIstegi(kod, yontemSimdi, govdeBayt, baslik, hedef, yeni);
      yontemSimdi = sonraki.yontem;
      govdeBayt = sonraki.govde;
      baslik = sonraki.basliklar;
      hedef = yeni;
    }
  }

  // iç adımlar

  /** Ardışık iki isteğin başlangıcı arasında `hiz.saniye / hiz.istek` bekler (ilk istekte beklemez). Eşzamanlı çağrılar sıraya girer. */
  async #hizBekle(iptal?: AbortSignal): Promise<void> {
    const onceki = this.#hizSirasi;
    let birak: () => void = YOK;
    this.#hizSirasi = new Promise<void>((coz) => {
      birak = coz;
    });
    await onceki;
    try {
      // Sırada beklerken süre dolduysa bekleme hiç başlamaz. Bu bir DOĞRULUK denetimi değildir (istek çıkmasını aşağıdaki ikinci denetim engeller, sonraki çağrının başlangıç anı da değişmez):
      // terk edilmiş çağrı yalnız boş yere bir hız aralığı boyunca zamanlayıcı ve sıra tutmasın diye vardır (N-7a; istemci.test.ts pinler).
      iptalDenetle(iptal);
      if (this.#sonIstekMs !== null) {
        const hiz = this.#manifest.hiz;
        const aralikMs = (hiz.saniye / hiz.istek) * 1000;
        const gerek = aralikMs - (this.#saat.simdi() - this.#sonIstekMs);
        if (gerek > 0) await this.#bekle(gerek);
      }
      iptalDenetle(iptal); // beklerken doldu: istek çıkmaz; `#sonIstekMs` güncellenmez (terk edilen çağrı sırayı ilerletmez)
      this.#sonIstekMs = this.#saat.simdi();
    } finally {
      birak();
    }
  }

  /**
   * Tek satır JSON günlüğü: `{zaman, kova, kaynak, islem, olay, ...alanlar}`.
   * Adres, sorgu, gövde ve başlık hiçbir koşulda yazılmaz (`hedef_host` yalnız host adıdır).
   */
  #gunlukYaz(olay: string, islem: string | null, alanlar: Record<string, unknown>): void {
    try {
      this.#gunluk({
        zaman: istanbulZamani(this.#saat.simdi()),
        kova: this.#manifest.kova,
        kaynak: this.#manifest.kimlik,
        islem,
        olay,
        ...alanlar,
      });
    } catch {
      // günlük yardımcısı asla isteği düşürmez
    }
  }

  /**
   * `AdaptorHatasi` kurar; devre açan sebeplerde `retryAfterSn`'i bekçinin devre süresiyle (en az 120 sn; `baglanti_kesildi` en az 30 dk) doldurur.
   * Kaynağın gerçekten verdiği süre `kaynakRetryAfterSn`'de değişmeden kalır.
   */
  #hata(sebep: string, ayrinti: string, basliklar: Headers = new Headers()): AdaptorHatasi {
    const simdi = this.#saat.simdi();
    const ham = hamRetryAfterSnOku(basliklar, simdi);
    const retryAfter = retryAfterSnOku(basliklar, simdi);
    if (!ACAN_SEBEPLER.has(sebep)) return new AdaptorHatasi(sebep, ayrinti, retryAfter, ham);
    let sure = Math.max(DEVRE_TABAN_SN, this.#manifest.devre_kesici_sn, retryAfter ?? 0);
    if (sebep === "baglanti_kesildi") sure = Math.max(sure, BAGLANTI_KESILDI_DEVRE_SN);
    return new AdaptorHatasi(sebep, ayrinti, sure, ham);
  }

  /** `https`, varsayılan port, kullanıcı bilgisiz, IP olmayan ve `izinli_hostlar` içindeki host'u zorunlu kılar; yoksa `ayristirma`. Adresin kendisi hiçbir yere yazılmaz. */
  #hedefDenetle(url: string | URL, ayrinti: "izinsiz_host" | "izinsiz_yonlendirme"): URL {
    let hedef: URL;
    try {
      hedef = url instanceof URL ? url : new URL(url);
    } catch {
      throw new AdaptorHatasi("ayristirma", ayrinti);
    }
    const host = hedef.hostname.toLowerCase();
    if (hedef.protocol !== "https:" || host === "" || hedef.port !== "" || hedef.username !== "" || hedef.password !== "") {
      throw new AdaptorHatasi("ayristirma", ayrinti);
    }
    // IP adresi (v4/v6): izin listesinde olsa bile reddedilir. WHATWG ayrıştırıcısı ondalık/sekizlik/onaltılık IPv4'ü noktalı biçime çevirir.
    if (/^\[.*\]$/.test(host) || /^[0-9]+(?:\.[0-9]+){3}$/.test(host)) throw new AdaptorHatasi("ayristirma", ayrinti);
    if (!this.#manifest.izinli_hostlar.includes(host)) throw new AdaptorHatasi("ayristirma", ayrinti);
    return hedef;
  }

  async #tekIstek(
    yontem: "GET" | "POST",
    hedef: URL,
    baslik: Record<string, string>,
    govde: Uint8Array | null,
    zamanAsimiMs: number | undefined,
    islemIptali: AbortSignal | undefined,
  ): Promise<HamYanit> {
    const sure = AbortSignal.timeout(zamanAsimiMs ?? this.#zamanAsimiMs);
    // Uzatılmış istek işlem sınırını aşabilir: bekçi yuvayı bırakınca uçuşta kalmasın (`hiz.eszamanli`).
    const uzatilmis = zamanAsimiMs !== undefined || this.#zamanAsimiMs > ZAMAN_ASIMI_MS;
    const sinyal = !uzatilmis || islemIptali === undefined ? sure : AbortSignal.any([sure, islemIptali]);
    const iptal = iptalSozu(sinyal);
    const basliklar = new Headers(baslik);
    basliklar.set("user-agent", this.#ua);
    if (!basliklar.has("cookie")) {
      const cerez = this.#cerezler.baslik(hedef, this.#saat.simdi());
      if (cerez !== null) basliklar.set("cookie", cerez);
    }
    const cagri = this.#fetchFn;
    let yanit: Response;
    let yarisKaybedildi = false;
    try {
      const fetchSozu = cagri(hedef.href, { method: yontem, headers: basliklar, body: govde ?? undefined, redirect: "manual", signal: sinyal });
      // Yarışı kaybeden çağrının sonradan dönen reddi yutulur, sonradan dönen yanıtın gövdesi bırakılır.
      fetchSozu.then((y) => {
        if (yarisKaybedildi) void y.body?.cancel().catch(YOK);
      }, YOK);
      yanit = await Promise.race([fetchSozu, iptal]);
    } catch (hata) {
      yarisKaybedildi = true;
      throw this.#agHatasi(hata);
    }
    let bayt: Uint8Array;
    try {
      bayt = await this.#govdeOku(yanit.status, yanit.body, sinyal);
    } catch (hata) {
      if (hata instanceof AdaptorHatasi || degerHatasiMi(hata)) throw hata; // değer hatası `istek`te `yanit_cozulemedi` olur
      throw this.#agHatasi(hata, yanit.status >= 300 ? yanit.headers : undefined); // kaynağın `Retry-After`'ı kopan yanıtta da geçerlidir
    }
    const suzulmus = new Headers();
    for (const [ad, deger] of yanit.headers) {
      if (!KODLAMA_BASLIKLARI.has(ad.toLowerCase())) suzulmus.append(ad, deger);
    }
    const setCookie = typeof yanit.headers.getSetCookie === "function" ? yanit.headers.getSetCookie() : [];
    this.#cerezler.isle(setCookie, hedef, this.#saat.simdi());
    return { durum: yanit.status, basliklar: suzulmus, bayt };
  }

  /**
   * `fetch`/gövde istisnasını `AdaptorHatasi`'ya çevirir. `ayrinti` yalnız istisna sınıf adıdır: `fetch` iletileri URL taşıyabilir.
   * `basliklar`: gövdesi yarıda kalan (≥ 300) yanıtın başlıkları (`Retry-After` için).
   */
  #agHatasi(hata: unknown, basliklar?: Headers): AdaptorHatasi {
    if (hata instanceof AdaptorHatasi) return hata;
    let sebep: Sebep;
    try {
      sebep = sebepEsle(null, hata, []);
    } catch {
      return new AdaptorHatasi("ayristirma", "yerel_hata"); // yerel hata: devre açılmaz
    }
    return this.#hata(sebep, hataAdi(hata), basliklar);
  }

  /**
   * Akıştaki yanıtın gövdesini sınırla okur.
   *
   * Başarılı (< 300) yanıtta `GOVDE_AZAMI_BAYT` aşılırsa `ayristirma`/`govde_cok_buyuk` fırlar (akış iptal edilir, kısmi gövde verilmez).
   * ≥ 300 yanıtta ilk `TARAMA_SINIRI_BAYT` bayt okunur, fazlası atılır (hata sayfası içerik değildir). Sayım çözülmüş baytlar üzerindedir
   * (sıkıştırma bombası da sınırlanır); `content-length`'e bakılmaz.
   *
   * Hata yanıtında (≥ 400) gövde yalnız işaret taraması içindir: okuma süre dolduğu ya da gövde çözülemediği için düşerse o ana kadar okunan kısım döner ve yanıt
   * durum kodu + `Retry-After` ile sınıflanır (aksi hâlde 429 devreyi açmaz, kanarya `Retry-After`'ı görmeden yeniden denerdi). Bağlantının KESİLMESİ bunun
   * dışındadır: hata fırlar, `baglanti_kesildi` olur.
   */
  async #govdeOku(durum: number, akis: ReadableStream<Uint8Array> | null, sinyal: AbortSignal): Promise<Uint8Array> {
    if (akis === null) return new Uint8Array(0);
    const okuyucu = akis.getReader();
    const icerik = durum < 300;
    const sinir = icerik ? GOVDE_AZAMI_BAYT : TARAMA_SINIRI_BAYT;
    const parcalar: Uint8Array[] = [];
    let toplam = 0;
    let tam = false;
    // Süre dolarsa akış iptal edilir: bekleyen `read()` `done` ile çözülür (akışın sinyale kendiliğinden uymasına güvenilmez; okuma başına yarış kurulmaz).
    const sureDoldu = (): void => void okuyucu.cancel(sinyal.reason).catch(YOK);
    sinyal.addEventListener("abort", sureDoldu, { once: true });
    try {
      if (sinyal.aborted) throw sinyal.reason;
      for (;;) {
        const { done, value } = await okuyucu.read();
        if (sinyal.aborted) throw sinyal.reason;
        if (done) {
          tam = true;
          break;
        }
        toplam += value.byteLength;
        if (toplam > sinir && icerik) throw new AdaptorHatasi("ayristirma", "govde_cok_buyuk");
        parcalar.push(toplam > sinir ? value.subarray(0, value.byteLength - (toplam - sinir)) : value);
        if (toplam >= sinir && !icerik) break; // hata sayfasının taranacak kısmı tamam: kalanı okunmaz
      }
    } catch (hata) {
      if (durum < 400 || baglantiKesildiMi(hata)) throw hata;
    } finally {
      sinyal.removeEventListener("abort", sureDoldu);
      if (!tam) void okuyucu.cancel().catch(YOK); // gövde tam okunmadıysa bağlantı da kapanır
    }
    return parcalar.length === 0 ? new Uint8Array(0) : birlestir(parcalar, Math.min(toplam, sinir));
  }

  /**
   * Yanıt izlenecek bir yönlendirmeyse hedef adres (denetlenmiş), değilse `null`.
   * Reddedilen yönlendirme için `olay: "izinsiz_yonlendirme"` satırı yazılır; satırda yalnız hedef HOST adı vardır (yol, sorgu ve kullanıcı bilgisi yazılmaz).
   */
  #yonlendirmeHedefi(ham: HamYanit, onceki: URL, izlenen: number, azami: number, islem: string | null, httpsYap: boolean): URL | null {
    const konum = ham.basliklar.get("location");
    if (!YONLENDIRME_KODLARI.has(ham.durum) || konum === null) return null;
    let yeni: URL;
    try {
      yeni = new URL(konum, onceki); // göreli adresi geçerli adrese göre çözer
      if (httpsYap && yeni.protocol === "http:" && yeni.host === onceki.host) yeni.protocol = "https:";
    } catch {
      this.#gunlukYaz("izinsiz_yonlendirme", islem, { hedef_host: null });
      throw new AdaptorHatasi("ayristirma", "izinsiz_yonlendirme");
    }
    try {
      yeni = this.#hedefDenetle(yeni, "izinsiz_yonlendirme");
    } catch (hata) {
      let hedefHost: string | null = null;
      try {
        hedefHost = yeni.hostname.slice(0, 253) || null;
      } catch {
        hedefHost = null; // günlük yardımcısı asla patlamaz
      }
      this.#gunlukYaz("izinsiz_yonlendirme", islem, { hedef_host: hedefHost });
      throw hata;
    }
    if (izlenen >= azami) throw new AdaptorHatasi("ayristirma", "cok_fazla_yonlendirme");
    return yeni;
  }

  /** Bir sonraki sıçramanın yöntemi, gövdesi ve başlıkları (httpx'in `_redirect_method` kuralları). */
  #yonlendirmeIstegi(
    kod: number,
    yontem: "GET" | "POST",
    govde: Uint8Array | null,
    baslik: Record<string, string>,
    onceki: URL,
    yeni: URL,
  ): { yontem: "GET" | "POST"; govde: Uint8Array | null; basliklar: Record<string, string> } {
    let yeniYontem: "GET" | "POST" = yontem;
    if (kod === 302 || kod === 303 || (kod === 301 && yontem === "POST")) yeniYontem = "GET";
    let yeniGovde = govde;
    let yeniBaslik = baslik;
    if (yeniYontem !== yontem) {
      // gövde taşınmaz
      yeniGovde = null;
      yeniBaslik = Object.fromEntries(Object.entries(yeniBaslik).filter(([a]) => !GOVDE_BASLIKLARI.has(a.toLowerCase())));
    }
    if (yeni.hostname.toLowerCase() !== onceki.hostname.toLowerCase()) {
      // başka (izinli) host: kimlik bilgisi taşınmaz
      yeniBaslik = Object.fromEntries(Object.entries(yeniBaslik).filter(([a]) => !ALAN_DISI_BASLIKLAR.has(a.toLowerCase())));
    }
    return { yontem: yeniYontem, govde: yeniGovde, basliklar: yeniBaslik };
  }

  /** Son sıçramanın yanıtını algılayıcılardan, sebep eşlemeden, kodlama ve JSON çözümünden geçirir. */
  #yanitiIsle(ham: HamYanit, sonUrl: URL, beklenen: Beklenen, hataIsaretleri: ReadonlyMap<number, ReadonlyMap<string, string>>): Yanit {
    const { bayt, basliklar, durum } = ham;
    // Başlık ve gövde işaretlerinin hangi durum kodunda geçerli olduğu `captchaVarMi`'dedir (x-captcha-* yalnız 403/418/428/429; `cf-mitigated: challenge` her kodda; gövde işaretleri her kodda)
    const taranan = latin1Coz(bayt.subarray(0, TARAMA_SINIRI_BAYT));
    const isaretler = captchaVarMi(taranan, basliklar, durum);
    if (durum >= 300 || isaretler.length > 0) {
      const sebep = sebepEsle(durum, null, isaretler);
      let ayrinti = `HTTP ${durum}` + (isaretler.length > 0 ? `; isaret: ${isaretler.join(", ")}` : "");
      const kodIsaretleri = hataIsaretleri.get(durum);
      if (kodIsaretleri !== undefined && !ACAN_SEBEPLER.has(sebep)) {
        const govde = taranan.toLowerCase();
        for (const [isaret, etiket] of kodIsaretleri) {
          if (govde.includes(isaret)) {
            ayrinti = etiket;
            break;
          }
        }
      }
      throw this.#hata(sebep, ayrinti, basliklar);
    }

    let metin = "";
    if (beklenen !== "bayt") [metin] = baytlariCoz(bayt, beyanBul(basliklar.get("content-type"), bayt));
    const y: Yanit & { metin: string; json?: unknown } = { durum, basliklar, bayt, sonUrl: sonUrl.href, metin };
    let jsonHatasi = false;
    if (beklenen === "json") {
      if (jsonCokDerinMi(metin)) {
        jsonHatasi = true; // Python `RecursionError` (çok derin iç içe JSON) → `json_degil`; `json` boş kalır
      } else {
        try {
          y.json = JSON.parse(metin);
        } catch {
          jsonHatasi = true; // SyntaxError (ve olası RangeError)
        }
      }
    }
    if (sahteBasariMi({ sonUrl: y.sonUrl, basliklar, bayt, metin, json: y.json }, beklenen) !== null) throw this.#hata("ayristirma", "sahte_basari");
    if (jsonHatasi) throw this.#hata("ayristirma", "json_degil");
    if (beklenen === "bayt") return { durum, basliklar, bayt, sonUrl: y.sonUrl };
    return y;
  }
}
