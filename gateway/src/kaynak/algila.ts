// Yanıt algılayıcıları: captcha işaretleri ve sahte başarı (Python `adapters-tr/hukuk_tr/algila.py` portu).
//
// CAPTCHA/WAF aşılmaz (Global Constraints): işaret görülünce istek durur ve sonuç `insan_dogrulamasi` olur.
// Sahte başarı, kaynağın "başarılı" kodla hata içeriği döndürmesidir (spec §5.7.6/3): 404 sayfasına yönlendirme,
// JSON beklerken HTML hata sayfası gibi.
//
// `Yanit` tipi `istemci.ts` içindedir; burada yalnız alanlarına (`sonUrl`, `basliklar`, `metin`, `bayt`, `json`) dayanılır
// (döngüsel içe aktarma olmasın diye yapısal bir tip kullanılır).

import { CAPTCHA_ISARETLERI as ORTAK_ISARETLER, ENGEL_CUMLELERI } from "./captcha-isaretleri";

export type Beklenen = "json" | "html" | "bayt";

/** `Headers` ya da düz nesne (büyük/küçük harf duyarsız okunur). */
export type BaslikKaynagi = Headers | Readonly<Record<string, string>> | null | undefined;

/** `sahteBasariMi`'nin ihtiyaç duyduğu alanlar (`Yanit` + `metinAl`/`jsonAl` çıktısı). */
export type AlgilaYaniti = {
  sonUrl: string;
  basliklar: BaslikKaynagi;
  bayt: Uint8Array;
  /** `html`/`json` beklenirken doludur; `bayt` beklenirken yok ya da `""`. */
  metin?: string;
  /** Yalnız `json` beklenirken ve gövde ayrıştırılabildiyse doludur. */
  json?: unknown;
};

// `isDisplayCaptcha` bayrağı "true" ya da "false" olabilir (Danıştay sayfasında gerçek bayrak `<p id="isDisplayCaptcha">false</p>`,
// spec §5.7.6): yalnız `true` captcha demektir. Çıplak `DisplayCaptcha` (emsal "FMTE" alanı) ise bayrak değeri
// açıkça `false` olmayan her geçişte işarettir.
//
// Tarama süresi doğrusaldır (düşmanca 1 MiB gövdede de): iki yerde ikinci dereceden geri izleme kapatıldı.
// - Etiket desenlerinde `id="isdisplaycaptcha"` sonrası boşluk `[^>]{0,256}` ile sınırlıdır (Python'daki `[^>]*` kapanmayan
//   etiketlerde her tekrar için gövdenin sonuna kadar tarar; 1 MiB'de dakikalar sürer). Gerçek etiketin `id`'den sonraki öznitelikleri
//   256 karakterin çok altındadır; daha uzun aralık bayrak sayılmaz.
// - Metin desenlerinde `\s*["']?\s*` birbiriyle örtüşen iki boşluk koşuluydu (`isdisplaycaptcha=` + çok boşluk: ikinci dereceden);
//   eşdeğer biçimi `\s*(?:["']\s*)?` aynı dili tanır, örtüşmez.
const BAYRAK_TRUE_METIN = /isdisplaycaptcha["']?\s*[:=]\s*(?:["']\s*)?true/i;
const BAYRAK_TRUE_ETIKET = /id\s*=\s*["']isdisplaycaptcha["'][^>]{0,256}>\s*true/i;
const BAYRAK_FALSE_METIN = /isdisplaycaptcha["']?\s*[:=]\s*(?:["']\s*)?false/gi;
const BAYRAK_FALSE_ETIKET = /id\s*=\s*["']isdisplaycaptcha["'][^>]{0,256}>\s*false/gi;
const CIPLAK = /displaycaptcha/gi;

export const ISARET_BAYRAK_METIN = "isDisplayCaptcha: true";
export const ISARET_BAYRAK_ETIKET = '<p id="isDisplayCaptcha">true';
export const ISARET_CIPLAK = "DisplayCaptcha";

// Düz (bayraksız) gövde işaretleri: [bildirilen ad, küçük harfli aranan]. GÜÇLÜ işaretler her durum kodunda sayılır; ZAYIF işaretler yalnız hata durum kodunda (≥ 400),
// durum bilinmiyorsa ya da bir güçlü işaretle (gövde ya da başlık) birlikte sayılır (SEC-1): bir karar/mevzuat metni ("just a moment", "recaptcha", "turnstile" ...) 200 yanıtta kaynak
// devresini HAKSIZ açamaz (kaynak erişilemez olurdu = hizmet reddi). Yapısal olmayan (düz metin) bir ifade tek başına hiçbir kodda işaret değildir.
//
// GÜÇLÜ (yapısal; gerçek metinde rastlanmaz): `reCaptchaTimeout`, `data-sitekey` (eski Danıştay/emsal işaretleri; adları korunur), `_cf_chl_opt` (Cloudflare challenge sayfası betiğinin genel
// nesnesi), bayraklar (yukarıda) ve başlıklar (`cf-mitigated: challenge`, `x-captcha-*`).
// ZAYIF: ölçüm Worker'ıyla ORTAK listeden (`captcha-isaretleri.ts` `CAPTCHA_ISARETLERI`: `cf-turnstile`, `g-recaptcha`, `recaptcha/api`, `grecaptcha` ...) TÜRETİLEN işaretler (iki liste bir daha ayrışamaz: R3 I-2;
// ortak modül `olcum.ts`i içe aktarmaz: ölçüm Worker'ının modülü ana kapı paketine girmez, N-4),
// challenge sayfası başlığı (`<title>Just a moment...`) ve `/cdn-cgi/challenge-platform` (Cloudflare "JS algılamaları" normal sayfalara da `.../scripts/jsd/main.js` ekler).
// `displaycaptcha` bayrak mantığıyla yukarıda ayrıca ele alınır.
//
// BİLİNÇLİ KARAR (N-9): 200 yanıtta PROGRAMATİK widget (`turnstile.render(...)`, `challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`, reCAPTCHA v3 `recaptcha/api.js?render=<anahtar>`,
// `grecaptcha.execute`) işaret SAYILMAZ. Bu izler karar metniyle karışmaz ama sayfanın ENGELLENDİĞİNİ de göstermez: reCAPTCHA v3 tasarımı gereği görünmezdir ve sitenin her sayfasına konur, Turnstile da çoğu
// kez yalnız bir formu korur; gerçek sayfa içeriği aynı yanıttadır. İşaret sayılsaydı şablonuna v3 ekleyen bir kaynağın devresi her sağlıklı yanıtta açılırdı (SEC-1'in kapattığı hata sınıfı). "Widget var"
// ile "içerik widget'ın arkasında" ayrımını veren güvenli bir yapısal iz yoktur; ikinci durumda adaptör beklediği içeriği bulamaz ve `ayristirma` ile DURUR (widget çözülmez, atlatılmaz; hız aralığı korunur).
// Engelleyici sayfalar zaten yakalanır: `cf-mitigated: challenge`, `_cf_chl_opt`, `data-sitekey` her kodda; reCAPTCHA izleri hata kodunda.
type DuzIsaret = { ad: string; aranan: string; guclu: boolean };
const ESKI_DUZ_ISARETLER: readonly DuzIsaret[] = [
  { ad: "reCaptchaTimeout", aranan: "recaptchatimeout", guclu: true },
  { ad: "data-sitekey", aranan: "data-sitekey", guclu: true },
];
const OLCUMDEN_DUZ_ISARETLER: readonly DuzIsaret[] = ORTAK_ISARETLER.filter(
  (isaret) => isaret !== "displaycaptcha" && !ESKI_DUZ_ISARETLER.some((e) => e.aranan === isaret),
).map((isaret) => ({ ad: isaret, aranan: isaret, guclu: false }));
const DUZ_ISARETLER: readonly DuzIsaret[] = [...ESKI_DUZ_ISARETLER, ...OLCUMDEN_DUZ_ISARETLER, { ad: "_cf_chl_opt", aranan: "_cf_chl_opt", guclu: true }];
/** ZAYIF işaret: Cloudflare yönetilen-challenge yolu (aynı yolda normal sayfalarda JS algılama betiği de bulunur: bkz. üstteki not). */
const ZAYIF_ISARET_CF = "/cdn-cgi/challenge-platform";
/** ZAYIF işaret: yalnız `<title>` içindeki "Just a moment..." (Cloudflare challenge sayfası başlığı); düz metindeki ifade işaret DEĞİLDİR. */
const ISARET_CF_BASLIK = "just a moment";
/** `<title` etiketi en çok bu kadar kez denenir (gerçek sayfada bir tane vardır; düşmanca gövdede tarama doğrusal kalır). */
const BASLIK_DENEME_AZAMI = 8;

/** `x-captcha-*` yanıt başlığı yalnız bu kodlarda captcha işareti sayılır (AYM normal 200'lerde de gönderebilir). */
export const X_CAPTCHA_BASLIK_KODLARI: ReadonlySet<number> = new Set([403, 418, 428, 429]);

/** Engel cümlesi, gövde en çok bu kadar karakterse metinde de aranır (F5 sayfası ~250 bayttır; en kısa gerçek kanun ve kalem sayfaları bundan uzundur). */
export const ENGEL_GOVDE_AZAMI = 4096;

/** 200 kodlu engel sayfasının bulunan cümleleri: `<title>` başında (her boyda) ya da kısa gövdenin herhangi bir yerinde. Uzun metinde geçen cümle sayılmaz. */
const engelCumleleri = (kucuk: string): string[] => ENGEL_CUMLELERI.filter((c) => baslikIleBaslarMi(kucuk, c) || (kucuk.length <= ENGEL_GOVDE_AZAMI && kucuk.includes(c)));

/** Küçük harfli gövdede `<title ...>` içeriği `aranan` ile mi başlıyor? Yalnız başlık etiketinin içeriği sayılır; düz metin ve başka etiketler sayılmaz. */
function baslikIleBaslarMi(kucuk: string, aranan: string): boolean {
  let i = kucuk.indexOf("<title");
  for (let deneme = 0; i !== -1 && deneme < BASLIK_DENEME_AZAMI; deneme++) {
    const kapanis = kucuk.indexOf(">", i + 6);
    if (kapanis === -1) return false;
    if (kucuk.slice(kapanis + 1, kapanis + 41).trimStart().startsWith(aranan)) return true;
    i = kucuk.indexOf("<title", kapanis);
  }
  return false;
}

/** Büyük/küçük harf duyarsız başlık değeri (`Headers` ya da düz nesne). */
export function baslikDegeri(basliklar: BaslikKaynagi, ad: string): string | null {
  if (basliklar === null || basliklar === undefined) return null;
  if (basliklar instanceof Headers) return basliklar.get(ad);
  const hedef = ad.toLowerCase();
  for (const [anahtar, deger] of Object.entries(basliklar)) {
    if (anahtar.toLowerCase() === hedef) return deger;
  }
  return null;
}

function baslikAdlari(basliklar: BaslikKaynagi): string[] {
  if (basliklar === null || basliklar === undefined) return [];
  if (basliklar instanceof Headers) return [...basliklar.keys()];
  return Object.keys(basliklar);
}

/** Küresel desenin eşleşme sayısı (Python `len(re.findall(...))`: çakışmasız). */
function say(desen: RegExp, metin: string): number {
  desen.lastIndex = 0;
  let n = 0;
  while (desen.exec(metin) !== null) {
    n += 1;
    if (desen.lastIndex === 0) break; // boş eşleşmede sonsuz döngüye karşı (desenler boş eşleşmez; savunma)
  }
  return n;
}

/**
 * Gövde ve başlıklardaki captcha işaretlerinin (sabit adlarla, tekrarsız, sıralı) listesi; boş liste = işaret yok.
 *
 * GÜÇLÜ işaretler her durum kodunda sayılır: `isDisplayCaptcha: true` (JSON/JS), `<p id="isDisplayCaptcha">true`, çıplak `DisplayCaptcha`, `reCaptchaTimeout`, `data-sitekey`, `_cf_chl_opt`, engel cümleleri (`engelCumleleri`); başlık olarak
 * `cf-mitigated: challenge` (tek başına yeterlidir; Cloudflare "bu yanıt bir challenge" der) ve `x-captcha-*` (`header:<ad>`; yalnız `X_CAPTCHA_BASLIK_KODLARI`: AYM normal 200'lerde de gönderebilir).
 * ZAYIF işaretler (`cf-turnstile`, `g-recaptcha`, `recaptcha/api`, `grecaptcha`, `<title>Just a moment`, `/cdn-cgi/challenge-platform`) yalnız hata kodunda (≥ 400), durum bilinmiyorsa ya da bir güçlü
 * işaretle birlikte sayılır (SEC-1: 200 yanıttaki düz metin devre açamaz). Düz işaret listesi `captcha-isaretleri.ts`'tedir; ölçüm aracındaki (`olcum.ts`) kopyanın aynı kaldığını `test/kaynak/captcha-isaretleri.test.ts` denetler.
 *
 * @param durum HTTP durum kodu. Verilmezse (durum bilinmiyor) `x-captcha-*` başlığı ve zayıf işaretler sayılır.
 */
export function captchaVarMi(govde: string, basliklar: BaslikKaynagi, durum?: number): string[] {
  const guclular: string[] = [];
  if (BAYRAK_TRUE_METIN.test(govde)) guclular.push(ISARET_BAYRAK_METIN);
  if (BAYRAK_TRUE_ETIKET.test(govde)) guclular.push(ISARET_BAYRAK_ETIKET);
  const tum = say(CIPLAK, govde);
  if (tum > say(BAYRAK_FALSE_METIN, govde) + say(BAYRAK_FALSE_ETIKET, govde)) guclular.push(ISARET_CIPLAK);

  const kucuk = govde.toLowerCase();
  guclular.push(...engelCumleleri(kucuk));
  const duzler = DUZ_ISARETLER.filter((i) => kucuk.includes(i.aranan));
  const zayiflar = duzler.filter((i) => !i.guclu).map((i) => i.ad);
  if (baslikIleBaslarMi(kucuk, ISARET_CF_BASLIK)) zayiflar.push(ISARET_CF_BASLIK);
  if (kucuk.includes(ZAYIF_ISARET_CF)) zayiflar.push(ZAYIF_ISARET_CF);

  const basliklarIsaret = new Set<string>();
  if ((baslikDegeri(basliklar, "cf-mitigated") ?? "").trim().toLowerCase() === "challenge") basliklarIsaret.add("header:cf-mitigated");
  if (durum === undefined || X_CAPTCHA_BASLIK_KODLARI.has(durum)) {
    for (const ad of baslikAdlari(basliklar)) {
      const k = ad.toLowerCase();
      if (k.startsWith("x-captcha")) basliklarIsaret.add(`header:${k}`);
    }
  }

  const gucluVar = guclular.length > 0 || duzler.some((i) => i.guclu) || basliklarIsaret.size > 0;
  const zayifSayilir = gucluVar || durum === undefined || durum >= 400;
  // Sabit çıktı sırası: bayraklar, düz işaretler (liste sırası), başlık, yol, başlık işaretleri.
  const bulunan = [...guclular];
  for (const i of duzler) if (i.guclu || zayifSayilir) bulunan.push(i.ad);
  if (zayifSayilir) bulunan.push(...zayiflar.filter((z) => z === ISARET_CF_BASLIK), ...zayiflar.filter((z) => z === ZAYIF_ISARET_CF));
  bulunan.push(...[...basliklarIsaret].sort());
  return bulunan;
}

const BASTAKI_BOSLUK = /^[\ufeff \t\r\n]+/;

function htmlGibiMi(y: AlgilaYaniti): boolean {
  const ham = y.metin ? y.metin : new TextDecoder("utf-8").decode(y.bayt.subarray(0, 2048));
  const govde = ham.replace(BASTAKI_BOSLUK, "");
  if (govde.startsWith("<")) return true; // JSON hiçbir zaman `<` ile başlamaz
  const tur = (baslikDegeri(y.basliklar, "content-type") ?? "").toLowerCase();
  return tur.includes("html") && (y.json === undefined || y.json === null); // etiket html ama gövde ayrıştırılamadı
}

/**
 * `"ayristirma"` ya da `null`.
 * - `sonUrl` yolunda `/404.html` varsa (kaynak hata sayfasına yönlendirdi, kodu 200).
 * - JSON beklenirken HTML geldiyse.
 */
export function sahteBasariMi(y: AlgilaYaniti, beklenen: Beklenen): "ayristirma" | null {
  let yol = "";
  try {
    yol = new URL(y.sonUrl).pathname;
  } catch {
    yol = "";
  }
  if (yol.includes("/404.html")) return "ayristirma";
  if (beklenen === "json" && htmlGibiMi(y)) return "ayristirma";
  return null;
}
