// Aşama 0 sunucu-tarafı ölçüm Worker ucu (Task 3): Cloudflare çıkışından, `tools/olcum/hedefler.yaml`
// içindeki hedeflere tek istek atar ve yalnız ölçümü döner.
//
//   POST /__olcum   gövde: {"hedef_kimligi": "<kimlik>", "parametreler"?: {"<ad>": "<değer>"}}
//   → {http_kodu, sure_ms, icerik_turu, captcha_isaretleri, hata}   (kaynağın içeriği dönmez; tek istisna `politika_` hedefleri, aşağıya bakın)
//
// Bu uç ana kapı Worker'ına BAĞLANMAZ (Task 11); `olcum-giris.ts` ayrı bir Worker olarak çalıştırılır:
// `npx wrangler dev --remote -c wrangler.olcum.jsonc` (ayrıntı: wrangler.olcum.jsonc).
//
// Güvenlik ve nezaket kuralları:
// - Yalnız `env.OLCUM_ACIK === "1"` iken açıktır; değilse her istek 404 alır (ucun varlığı sızdırılmaz).
// - Yalnız izin listesindeki kimlikler kabul edilir. Liste `hedefler.yaml`'dan ÜRETİLİR
//   (`npm run olcum-hedefleri` → src/uretilen/olcum-hedefleri.json); istek gövdesi URL, yöntem, gövde ya da
//   başlık veremez, yalnız kimlik ve dar bir karakter kümesindeki `{{ad}}` parametre değerleri.
// - Gövde JSON gider; hedefin gövdesi yalnız `form: { ad: değer }` ise form (`application/x-www-form-urlencoded`) gider. Form alanları da listedendir;
//   `form` JSON alanıyla ya da başka içerik türüyle birlikte yazılmışsa istek atılmaz.
// - `cumhurbaskanligi` kovası (RG, mevzuat.gov.tr, KAYSIS: aynı IP'yi birlikte kesti, ölçüm raporu 4. tur)
//   ayrıca `env.OLCUM_CUMHURBASKANLIGI === "1"` ister; probe'un varsayılan atlama kuralının aynısı.
// - İSTİSNA 3 (Tur 34): form gövdesi `jeton_sayfasi` (hedefle aynı ana makinede https adresi) taşırsa önce o sayfaya GET atılır, JETON_ARALIGI_MS beklenir ve sayfadaki
//   `__RequestVerificationToken` ile sayfanın yazdığı çerezler POST'a eklenir (tarayıcının yaptığı). Çerez ve jeton yanıta yazılmaz (ham sayfa gövdesi dışında). Sayfa 200 değilse,
//   insan doğrulaması işareti taşıyorsa ya da jeton yoksa POST GİTMEZ; sayfanın yanıtı döner.
// - `yol: kopru` taşıyan hedef (ara sertifika göndermeyen site) `env.TLS_KOPRUSU` servis bağlamasından, kapının istemcisiyle (`kaynak/kopru.ts`) gider. Bağlama yoksa `kopru_yok`; düz `fetch`e DÜŞÜLMEZ.
// - User-Agent `loop-hukuk-altyapi/<sürüm> (+<env.OLCUM_UA_ILETISIM>)`; iletişim adresi yoksa istek atılmaz.
// - Çerez ve Origin gönderilmez, yönlendirme izlenmez, TLS doğrulaması Cloudflare'in elindedir (Worker TLS
//   zinciri alamaz; zincir ölçümü probe'un işidir).
// - Gövdenin yalnız ilk 512 KiB'ı captcha işaretleri için taranır; hiçbir kısmı saklanmaz.
// - İSTİSNA (Task 12, kaynak politikası): kimliği `politika_` ile başlayan hedefler (robots.txt ve kurum gizlilik/KVKK sayfaları: sabit adresli,
//   herkese açık, GET) yanıtın METNİNİ de döner: `govde_metni` (en çok POLITIKA_METIN_KARAKTER karakter; HTML ise etiketler, script ve stil atılmış
//   düz metin) ve `govde_kesildi`. Metin olmayan içerik türlerinde (PDF vb.) `govde_metni: null`. Başka hiçbir hedefte içerik dönmez.
// - İSTİSNA 2 (Tur 7 O, kaynak açma denemesi): `env.OLCUM_HAM === "1"` iken yanıtın ÖZGÜN baytları da döner (`ham`: base64, sha256, birkaç başlık; en çok HAM_SINIRI_BAYT), adaptör
//   kaydedilmiş gerçek yanıtla çevrimdışı doğrulansın diye. Bu kipte her istekten önce çıkış denetlenir: Cloudflare çıkışı değilse (ör. `--remote` unutulmuş, istek ev IP'sinden çıkacak)
//   kaynağa GİDİLMEZ (`cikis_cloudflare_degil`). `kurul_` (Tur 7 KD) ve `diyanet_` (Tur 11) hedefleri yalnız bu kipte çalışır. Bayrak yapılandırmada yoktur, yalnız komut satırından açılır; çıktı git dışı dizine yazılır.
// - Hız: bu uç otomatik döngü çalıştırmaz. En iyi çaba olarak isolate içinde host başına son istek zamanı tutulur;
//   önceki istekten 3500 ms geçmediyse kaynağa gitmeden 429 `{hata: "hiz_siniri", bekle_ms}` döner. Isolate'lar
//   arası paylaşım garanti değildir; asıl bekleme isteği atan kişinin işidir (Step 7). Kova düzeyi (cumhurbaskanligi:
//   hostlar arası ≥3 sn) burada uygulanmaz.

import { kopruFetch, KOPRU_ISTEK_SINIRI_MS, type KopruBaglamasi } from "./kaynak/kopru";
import hedeflerJson from "./uretilen/olcum-hedefleri.json";

export const SURUM = "0.1.0";
export const ZAMAN_ASIMI_MS = 20_000;
export const HOST_ARALIGI_MS = 3500;
/** Jetonlu formda sayfa GET'i ile POST arası. */
export const JETON_ARALIGI_MS = 6000;
export const GOVDE_SINIRI_BAYT = 512 * 1024;
/** `OLCUM_HAM` kipinde okunan en çok bayt (bir kanunun tam metni 512 KiB'ı aşabilir; kesilen PDF okunamaz, kurul bültenleri büyük olabilir). */
export const HAM_SINIRI_BAYT = 12 * 1024 * 1024;
/** Çıkış denetimi: Cloudflare'in kendi izi. Worker'dan başka bir Cloudflare bölgesine giden isteğin adresi `2a06:98c0:3600::103`tür (Cloudflare HTTP başlıkları belgesi). */
export const CIKIS_IZI_URL = "https://www.cloudflare.com/cdn-cgi/trace";
const CLOUDFLARE_CIKISI = /^ip=2a06:98c[0-7]:/m;
/** Kimliği bu önekle başlayan hedeflerde yanıt metni de döner (yalnız robots.txt ve gizlilik/KVKK sayfaları). */
export const POLITIKA_ONEKI = "politika_";
export const POLITIKA_METIN_KARAKTER = 20_000;

// Küçük harfli arama dizgileri. tools/olcum/probe.py içindeki liste ile AYNI olmalı (Python testi denetler) ve ana kapının kullandığı `kaynak/captcha-isaretleri.ts` ile de AYNI olmalı
// (test/kaynak/captcha-isaretleri.test.ts denetler; ana kapı bu modülü İÇE AKTARMAZ: N-4). Python testi bu dosyada literal dizi aradığından liste burada yinelenir.
export const CAPTCHA_ISARETLERI = [
  "displaycaptcha",
  "recaptchatimeout",
  "data-sitekey",
  "cf-turnstile",
  "g-recaptcha",
  "recaptcha/api",
  "grecaptcha",
] as const;

export interface OlcumHedefi {
  kimlik: string;
  kova: string;
  method: "GET" | "POST";
  url: string;
  govde?: unknown;
  basliklar?: Record<string, string>;
  yol?: "kopru";
}

export interface OlcumOrtami {
  OLCUM_ACIK?: string;
  OLCUM_CUMHURBASKANLIGI?: string;
  OLCUM_UA_ILETISIM?: string;
  OLCUM_HAM?: string;
  TLS_KOPRUSU?: KopruBaglamasi;
}

/** Hız sınırı durumu ve saati; testler sahte saat ve taze durum verir. Varsayılan: isolate geneli. */
export interface OlcumBagimliligi {
  saat: () => number;
  sonIstek: Map<string, number>;
  uyku?: (ms: number) => Promise<unknown>;
}

export const VARSAYILAN_BAGIMLILIK: OlcumBagimliligi = { saat: () => Date.now(), sonIstek: new Map() };

export interface OlcumYaniti {
  http_kodu: number | null;
  sure_ms: number;
  icerik_turu: string | null;
  captcha_isaretleri: string[];
  hata: string | null;
  /** Yalnız `politika_` hedeflerinde: yanıt metni (metin olmayan türde `null`). */
  govde_metni?: string | null;
  govde_kesildi?: boolean;
  /** Yalnız `OLCUM_HAM` kipinde. */
  ham?: HamKayit;
}

export interface HamKayit {
  govde_b64: string;
  govde_bayt: number;
  govde_sha256: string;
  govde_kesildi: boolean;
  basliklar: Record<string, string>;
  /** Kaynak çerez yazdı mı (adı ve değeri kaydedilmez). */
  cerez_var: boolean;
}

const HEDEFLER = (hedeflerJson as unknown as { hedefler: Record<string, OlcumHedefi> }).hedefler;

const PARAMETRE_AD = /^[a-z_][a-z0-9_]*$/;
const PARAMETRE_DEGER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const YER_TUTUCU = /\{\{([a-z_][a-z0-9_]*)\}\}/g;
const KISITLI_KOVA = "cumhurbaskanligi";
/** Kurul siteleri ve Diyanet takvimi: onay yalnız Cloudflare çıkışı içindir, o yüzden çıkışın denetlendiği ham kip zorunludur. */
const HAM_ZORUNLU_ONEKLERI = ["kurul_", "diyanet_"];

class ParametreEksik extends Error {
  ad: string;
  constructor(ad: string) {
    super(ad);
    this.ad = ad;
  }
}

const yanit = (durum: number, govde: unknown, ek: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(govde), {
    status: durum,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...ek },
  });

const nesneMi = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);

// --- parametreler ({{ad}} yer tutucuları) ---------------------------------------------------------

function dizgileriDonustur(deger: unknown, f: (s: string) => string): unknown {
  if (typeof deger === "string") return f(deger);
  if (Array.isArray(deger)) return deger.map((v) => dizgileriDonustur(v, f));
  if (nesneMi(deger)) return Object.fromEntries(Object.entries(deger).map(([k, v]) => [k, dizgileriDonustur(v, f)]));
  return deger;
}

function yerTutucular(hedef: OlcumHedefi): string[] {
  const adlar: string[] = [];
  const topla = (metin: string): string => {
    for (const eslesme of metin.matchAll(YER_TUTUCU)) adlar.push(eslesme[1]!);
    return metin;
  };
  topla(hedef.url);
  dizgileriDonustur(hedef.govde, topla);
  return [...new Set(adlar)];
}

function parametreUygula(hedef: OlcumHedefi, parametreler: Record<string, string>): OlcumHedefi {
  const eksik = yerTutucular(hedef).find((ad) => !Object.hasOwn(parametreler, ad));
  if (eksik !== undefined) throw new ParametreEksik(eksik);
  const degistir = (metin: string): string => metin.replace(YER_TUTUCU, (_t, ad: string) => parametreler[ad]!);
  const sonuc: OlcumHedefi = { ...hedef, url: degistir(hedef.url) };
  if (hedef.govde !== undefined) sonuc.govde = dizgileriDonustur(hedef.govde, degistir);
  return sonuc;
}

/** `parametreler` geçerliyse sözlük, değilse hata iletisi döner. Değerler yola ve gövdeye girer: dar küme. */
function parametreleriDogrula(ham: unknown): Record<string, string> | string {
  if (ham === undefined) return {};
  if (!nesneMi(ham)) return "parametreler ad→değer nesnesi olmalı";
  const sonuc: Record<string, string> = {};
  for (const [ad, deger] of Object.entries(ham)) {
    if (!PARAMETRE_AD.test(ad)) return `geçersiz parametre adı: ${ad}`;
    if (typeof deger !== "string" || !PARAMETRE_DEGER.test(deger)) return `geçersiz parametre değeri: ${ad}`;
    sonuc[ad] = deger;
  }
  return sonuc;
}

// --- gövde ------------------------------------------------------------------------------------------

const FORM_TURU = "application/x-www-form-urlencoded";

/** Hedefin gidecek gövdesi ve içerik türü: `govde: { form: { ad: değer } }` form, öbür her gövde JSON. Gövdesiz hedefte `undefined`, bozuk form hedefinde `null`. */
function gidecekGovde({ url, govde, basliklar }: OlcumHedefi): { metin: string; tur: string; jetonSayfasi?: string } | null | undefined {
  if (govde === undefined) return undefined;
  if (!nesneMi(govde) || !Object.hasOwn(govde, "form")) return { metin: JSON.stringify(govde), tur: "application/json" };
  const { form, jeton_sayfasi: jeton, ...json } = govde;
  if (jeton !== undefined) {
    // Çerez ve jeton başka ana makineye taşınmaz.
    const sayfa = typeof jeton === "string" ? URL.parse(jeton) : null;
    if (sayfa === null || sayfa.protocol !== "https:" || sayfa.host !== new URL(url).host) return null;
  }
  const turVar = Object.keys(basliklar ?? {}).some((ad) => ad.toLowerCase() === "content-type");
  if (turVar || Object.keys(json).length > 0 || !nesneMi(form) || !Object.values(form).every((v) => typeof v === "string")) return null;
  return { metin: new URLSearchParams(form as Record<string, string>).toString(), tur: FORM_TURU, ...(typeof jeton === "string" ? { jetonSayfasi: jeton } : {}) };
}

// --- ölçüm ------------------------------------------------------------------------------------------

const icerikTuru = (baslik: string | null): string | null => baslik?.split(";")[0]?.trim().toLowerCase() || null;

function hataMetni(hata: unknown): string {
  const e = hata as { name?: string; message?: string; cause?: { code?: string; name?: string } };
  let metin = `${e?.name ?? "Error"}: ${e?.message ?? String(hata)}`;
  if (e?.cause) metin += ` (neden: ${e.cause.code ?? e.cause.name ?? "bilinmiyor"})`;
  return metin.slice(0, 300);
}

// --- politika metni (`politika_` hedefleri) -----------------------------------------------------------

const METIN_TURU = /^(text\/|application\/(json|xml|xhtml\+xml)\b|application\/[a-z0-9.+-]+\+(json|xml)$)/;

/** Üstbilgideki ya da (HTML ise) ilk 4 KiB'daki `<meta charset>` bildiriminden kodlama; tanınmazsa utf-8. */
function kodlamaBul(baslik: string | null, ilkBaytlar: Uint8Array): string {
  const adaylar: string[] = [];
  const bas = baslik?.match(/charset\s*=\s*["']?([A-Za-z0-9_.:-]+)/i)?.[1];
  if (bas) adaylar.push(bas);
  const meta = new TextDecoder("latin1").decode(ilkBaytlar.subarray(0, 4096)).match(/<meta[^>]+?charset\s*=\s*["']?\s*([A-Za-z0-9_.:-]+)/i)?.[1];
  if (meta) adaylar.push(meta);
  for (const aday of adaylar) {
    try {
      new TextDecoder(aday); // geçersiz etiket RangeError atar
      return aday;
    } catch {
      /* sıradaki aday */
    }
  }
  return "utf-8";
}

const HTML_ATLANAN = ["script", "style", "noscript", "svg", "template"];

/** HTML'den düz metin: etiketler atılır, script/style/noscript/svg/template gövdesi atılır, boşluklar daraltılır. Doğrusal tarama (iç içe regex yok). */
export function htmlMetni(html: string): string {
  // Yalnız ASCII harfler küçültülür: `toLowerCase()` Türkçe `İ`'yi iki kod birimine çevirir ve `html` ile `kucuk` dizinleri kayardı.
  const kucuk = html.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
  const parcalar: string[] = [];
  let i = 0;
  while (i < html.length) {
    const ac = html.indexOf("<", i);
    if (ac === -1) {
      parcalar.push(html.slice(i));
      break;
    }
    parcalar.push(html.slice(i, ac));
    if (html.startsWith("<!--", ac)) {
      const son = html.indexOf("-->", ac + 4);
      i = son === -1 ? html.length : son + 3;
      continue;
    }
    const kapat = html.indexOf(">", ac + 1);
    if (kapat === -1) break; // kapanmayan etiket: kalanı at
    const ad = /^<\/?([a-z][a-z0-9]*)/.exec(kucuk.slice(ac, ac + 20))?.[1];
    i = kapat + 1;
    if (ad !== undefined && HTML_ATLANAN.includes(ad) && kucuk[ac + 1] !== "/") {
      const son = kucuk.indexOf(`</${ad}`, i);
      if (son === -1) break; // kapanmayan script: kalanı at
      const sonKapat = html.indexOf(">", son);
      i = sonKapat === -1 ? html.length : sonKapat + 1;
    } else if (ad !== undefined && /^(p|div|br|li|tr|h[1-6]|section|article|ul|ol|table|footer|header|main|nav)$/.test(ad)) {
      parcalar.push("\n");
    }
  }
  return parcalar
    .join("")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&") // en sona: "&amp;lt;" iki kez çözülmesin
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** `politika_` hedefi için yanıt metni; metin olmayan içerik türünde `null`. */
function politikaMetni(icerik: Uint8Array, tur: string | null, baslik: string | null): { govde_metni: string | null; govde_kesildi: boolean } {
  if (tur === null || !METIN_TURU.test(tur)) return { govde_metni: null, govde_kesildi: false };
  let metin: string;
  try {
    metin = new TextDecoder(kodlamaBul(baslik, icerik)).decode(icerik);
  } catch {
    metin = new TextDecoder().decode(icerik);
  }
  if (tur === "text/html" || tur === "application/xhtml+xml") metin = htmlMetni(metin);
  const kesildi = metin.length > POLITIKA_METIN_KARAKTER || icerik.byteLength >= GOVDE_SINIRI_BAYT;
  return { govde_metni: metin.slice(0, POLITIKA_METIN_KARAKTER), govde_kesildi: kesildi };
}

// --- ham yanıt (`OLCUM_HAM`) ----------------------------------------------------------------------------

const HAM_BASLIKLAR = ["content-type", "location", "retry-after", "server", "cf-mitigated"];

async function hamKayit(icerik: Uint8Array, basliklar: Headers): Promise<HamKayit> {
  let ikili = "";
  for (let i = 0; i < icerik.byteLength; i += 0x8000) ikili += String.fromCharCode(...icerik.subarray(i, i + 0x8000));
  const ozet = new Uint8Array(await crypto.subtle.digest("SHA-256", icerik));
  const secilen: Record<string, string> = {};
  for (const ad of HAM_BASLIKLAR) {
    const deger = basliklar.get(ad);
    if (deger !== null) secilen[ad] = deger;
  }
  return {
    govde_b64: btoa(ikili),
    govde_bayt: icerik.byteLength,
    govde_sha256: [...ozet].map((b) => b.toString(16).padStart(2, "0")).join(""),
    govde_kesildi: icerik.byteLength >= HAM_SINIRI_BAYT,
    basliklar: secilen,
    cerez_var: basliklar.has("set-cookie"),
  };
}

/** İstek Cloudflare çıkışından mı gidiyor? Belirlenemezse `false` (kaynağa gidilmez). */
async function cloudflareCikisiMi(): Promise<boolean> {
  try {
    const y = await fetch(CIKIS_IZI_URL, { signal: AbortSignal.timeout(ZAMAN_ASIMI_MS) });
    return y.ok && CLOUDFLARE_CIKISI.test(await y.text());
  } catch {
    return false;
  }
}

/** Gövdenin ilk `sinir` baytı; sınıra gelince akış iptal edilir. */
async function govdeOku(y: Response, sinir: number): Promise<Uint8Array> {
  if (!y.body) return new Uint8Array();
  const okuyucu = y.body.getReader();
  const parcalar: Uint8Array[] = [];
  let toplam = 0;
  for (;;) {
    const { done, value } = await okuyucu.read();
    if (done) break;
    const kalan = sinir - toplam;
    if (value.byteLength > kalan) {
      parcalar.push(value.subarray(0, kalan));
      toplam += kalan;
      await okuyucu.cancel();
      break;
    }
    parcalar.push(value);
    toplam += value.byteLength;
  }
  const birlesik = new Uint8Array(toplam);
  let konum = 0;
  for (const parca of parcalar) {
    birlesik.set(parca, konum);
    konum += parca.byteLength;
  }
  return birlesik;
}

function captchaIsaretleri(govde: Uint8Array, basliklar: Headers): string[] {
  const metin = new TextDecoder().decode(govde).toLowerCase();
  const bulunan: string[] = CAPTCHA_ISARETLERI.filter((isaret) => metin.includes(isaret));
  const baslik = new Set<string>();
  for (const ad of basliklar.keys()) if (ad.toLowerCase().startsWith("x-captcha")) baslik.add(`header:${ad.toLowerCase()}`);
  return [...bulunan, ...[...baslik].sort()];
}

async function olc(
  hedef: OlcumHedefi,
  govde: { metin: string; tur: string; jetonSayfasi?: string } | undefined,
  ua: string,
  ham: boolean,
  uyku: (ms: number) => Promise<unknown>,
  kopru?: KopruBaglamasi,
): Promise<OlcumYaniti> {
  const basliklar: Record<string, string> = {};
  for (const [ad, deger] of Object.entries(hedef.basliklar ?? {})) basliklar[ad.toLowerCase()] = deger;
  basliklar["user-agent"] = ua;
  if (govde !== undefined) basliklar["content-type"] ??= govde.tur;

  let kod: number | null = null;
  let tur: string | null = null;
  const baslangic = performance.now();
  const sure = (): number => Math.round(performance.now() - baslangic);
  const kopruden = kopru === undefined ? null : kopruYolu(kopru);
  try {
    let metin = govde?.metin;
    if (govde?.jetonSayfasi !== undefined) {
      const s = await fetch(govde.jetonSayfasi, { method: "GET", headers: { "user-agent": ua }, redirect: "manual", signal: AbortSignal.timeout(ZAMAN_ASIMI_MS) });
      kod = s.status;
      tur = icerikTuru(s.headers.get("content-type"));
      const sayfa = await govdeOku(s, ham ? HAM_SINIRI_BAYT : GOVDE_SINIRI_BAYT);
      const isaretler = captchaIsaretleri(sayfa, s.headers);
      const jeton = /name="__RequestVerificationToken"[^>]*?\svalue="([^"]+)"/.exec(new TextDecoder().decode(sayfa))?.[1];
      if (s.status !== 200 || isaretler.length > 0 || jeton === undefined) {
        const hata = s.status === 200 && isaretler.length === 0 ? "jeton_bulunamadi" : null;
        return { http_kodu: kod, sure_ms: sure(), icerik_turu: tur, captcha_isaretleri: isaretler, hata, ...(ham ? { ham: await hamKayit(sayfa, s.headers) } : {}) };
      }
      const cerez = s.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
      if (cerez !== "") basliklar["cookie"] = cerez;
      metin = `${metin}&${new URLSearchParams({ __RequestVerificationToken: jeton })}`;
      kod = null;
      tur = null;
      await uyku(JETON_ARALIGI_MS);
    }
    const y = await (kopruden?.getir ?? fetch)(hedef.url, {
      method: hedef.method,
      headers: basliklar,
      body: metin,
      redirect: "manual",
      signal: AbortSignal.timeout(kopruden === null ? ZAMAN_ASIMI_MS : KOPRU_ISTEK_SINIRI_MS),
    });
    kod = y.status;
    tur = icerikTuru(y.headers.get("content-type"));
    const icerik = await govdeOku(y, ham ? HAM_SINIRI_BAYT : GOVDE_SINIRI_BAYT);
    const sonuc: OlcumYaniti = { http_kodu: kod, sure_ms: sure(), icerik_turu: tur, captcha_isaretleri: captchaIsaretleri(icerik, y.headers), hata: null };
    if (hedef.kimlik.startsWith(POLITIKA_ONEKI)) Object.assign(sonuc, politikaMetni(icerik, tur, y.headers.get("content-type")));
    if (ham) sonuc.ham = await hamKayit(icerik, y.headers);
    return sonuc;
  } catch (hata) {
    return { http_kodu: kod, sure_ms: sure(), icerik_turu: tur, captcha_isaretleri: [], hata: `${kopruden?.kod() ? `kopru: ${kopruden.kod()}; ` : ""}${hataMetni(hata)}` };
  }
}

// --- köprü (`yol: kopru`) ----------------------------------------------------------------------------

/** Köprüden geçen `fetch` ve köprünün son hata kodu (`kopru.ts` kodu kendi sebebine çevirir; ölçümde ham kod da görünür). */
function kopruYolu(baglama: KopruBaglamasi): { getir: typeof fetch; kod: () => string | null } {
  let kod: string | null = null;
  const getir = kopruFetch({
    async fetch(girdi, init) {
      const y = await baglama.fetch(girdi, init);
      if (y.status !== 200) {
        const zarf: unknown = await y
          .clone()
          .json()
          .catch(() => null);
        kod = nesneMi(zarf) && typeof zarf["hata"] === "string" ? zarf["hata"].slice(0, 60) : `http_${y.status}`;
      }
      return y;
    },
  });
  return { getir, kod: () => kod };
}

// --- uç ---------------------------------------------------------------------------------------------

export async function olcumIstegi(istek: Request, ortam: OlcumOrtami, bagimlilik: OlcumBagimliligi = VARSAYILAN_BAGIMLILIK): Promise<Response> {
  if (ortam.OLCUM_ACIK !== "1") return yanit(404, { hata: "bulunamadi" });
  if (new URL(istek.url).pathname !== "/__olcum") return yanit(404, { hata: "bulunamadi" });
  if (istek.method !== "POST") return yanit(405, { hata: "yontem_desteklenmiyor" }, { allow: "POST" });

  let girdi: unknown;
  try {
    girdi = await istek.json();
  } catch {
    return yanit(400, { hata: "gecersiz_json" });
  }
  if (!nesneMi(girdi)) return yanit(400, { hata: "gecersiz_govde" });
  const kimlik = girdi["hedef_kimligi"];
  if (typeof kimlik !== "string" || kimlik === "") return yanit(400, { hata: "hedef_kimligi_eksik" });

  if (!Object.hasOwn(HEDEFLER, kimlik)) return yanit(403, { hata: "izin_listesi_disi" });
  const hedef = HEDEFLER[kimlik]!;
  if (hedef.kova === KISITLI_KOVA && ortam.OLCUM_CUMHURBASKANLIGI !== "1") return yanit(403, { hata: "kova_kapali" });
  if (HAM_ZORUNLU_ONEKLERI.some((onek) => kimlik.startsWith(onek)) && ortam.OLCUM_HAM !== "1") return yanit(403, { hata: "ham_kipi_gerekli" });
  const iletisim = ortam.OLCUM_UA_ILETISIM?.trim();
  if (!iletisim) return yanit(500, { hata: "yapilandirma: OLCUM_UA_ILETISIM yok (User-Agent iletişim adresi gerekli)" });
  if (/[()\r\n]/.test(iletisim)) return yanit(500, { hata: "yapilandirma: OLCUM_UA_ILETISIM parantez ya da satır sonu içeremez" });

  const parametreler = parametreleriDogrula(girdi["parametreler"]);
  if (typeof parametreler === "string") return yanit(400, { hata: parametreler });
  let uygulanan: OlcumHedefi;
  try {
    uygulanan = parametreUygula(hedef, parametreler);
  } catch (hata) {
    if (hata instanceof ParametreEksik) return yanit(422, { hata: `parametre_eksik:${hata.ad}` });
    throw hata;
  }
  const govde = gidecekGovde(uygulanan);
  if (govde === null) return yanit(500, { hata: "yapilandirma: form gövdesi tek başına ve yalnız dizgi değerlerle verilir" });

  if (uygulanan.yol === "kopru" && ortam.TLS_KOPRUSU === undefined) return yanit(500, { hata: "kopru_yok" });

  // Host başına hız sınırı: reddedilen istek kaynağa gitmez ve bekleme süresini uzatmaz (son zaman güncellenmez).
  const host = new URL(uygulanan.url).hostname;
  const simdi = bagimlilik.saat();
  const son = bagimlilik.sonIstek.get(host);
  if (son !== undefined) {
    const gecen = Math.max(simdi - son, 0);
    if (gecen < HOST_ARALIGI_MS) return yanit(429, { hata: "hiz_siniri", bekle_ms: HOST_ARALIGI_MS - gecen });
  }
  const ham = ortam.OLCUM_HAM === "1";
  if (ham && !(await cloudflareCikisiMi())) return yanit(403, { hata: "cikis_cloudflare_degil" });
  bagimlilik.sonIstek.set(host, simdi); // eşzamanlı ikinci istek hemen reddedilsin
  const uyku = bagimlilik.uyku ?? ((ms: number) => new Promise((coz) => setTimeout(coz, ms)));
  const sonuc = await olc(uygulanan, govde, `loop-hukuk-altyapi/${SURUM} (+${iletisim})`, ham, uyku, uygulanan.yol === "kopru" ? ortam.TLS_KOPRUSU : undefined);
  bagimlilik.sonIstek.set(host, bagimlilik.saat()); // bekleme önceki isteğin bitişinden sayılır (probe ile aynı)
  return yanit(200, sonuc);
}
