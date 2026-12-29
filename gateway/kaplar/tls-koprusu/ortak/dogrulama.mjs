// TLS köprüsü: istek ve yanıt doğrulaması (SAF modül: ağ yok, Node'a özgü içe aktarma yok).
//
// Bu dosya iki yerde çalışır: köprü Worker'ında (`../src/index.ts`; Container'ı gereksiz uyandırmamak için isteği ÖNCE burada doğrular) ve
// Container içindeki sunucuda (`../sunucu/`; asıl doğrulama). Aynı kod iki yerde çalıştığından kurallar tek yerdedir.
//
// Köprünün işi: kapı Worker'ının `fetch`'i bazı kurum sitelerinde (KVKK, BDDK) sunucunun eksik ara sertifikası yüzünden 526 alır
// (docs/izinler/kvkk-2026-12-20.md §2). Container, sabitlenmiş ara sertifika (`../ca/`) ile TLS'i DOĞRULAYARAK sayfayı alır. TLS doğrulaması
// hiçbir yerde kapatılmaz; köprü açık bir vekil (proxy) değildir: yalnız aşağıdaki ana makine İZİN LİSTESİNE gider.
//
// Tel biçimi (Worker ↔ kapı ve Worker ↔ Container aynıdır):
//
//   İstek   POST /getir   {"url": "https://www.kvkk.gov.tr/...", "ua": "loop-hukuk-altyapi/0.1.0 (+...)", "basliklar": {"accept": "..."}}
//   Yanıt   200           {"durum": <kaynağın HTTP kodu>, "basliklar": {<alt küme>}, "govde": "<base64>", "govde_bayt": <sayı>, "kesildi"?: true}
//                         `kesildi`: kaynak HATA yanıtını (≥ 400) yarıda kesti; gövde okunan kısımdır, durum ve `retry-after` geçerlidir
//   Hata    4xx/5xx       {"hata": "<kod>", "ayrinti": "<kısa kod>"}   (köprünün kendi hatası; kaynağın 404/526'sı `durum`dur, hata DEĞİLDİR)
//
// Yönlendirmeler İZLENMEZ: kaynağın 3xx yanıtı `location` başlığıyla olduğu gibi döner; kapının istemcisi (`src/kaynak/istemci.ts`) hedefi kendi
// izin listesinden geçirip gerekirse yeni bir istek yapar (her sıçrama ayrı istek, ayrı hız beklemesi).

/** İzin listesi: köprünün gidebileceği tek ana makineler (küçük harf, noktasız son, bağlantı noktası yok). Yeni kaynak = bu liste + kaynak manifesti. */
export const IZINLI_HOSTLAR = Object.freeze(["www.kvkk.gov.tr", "kvkk.gov.tr", "www.bddk.org.tr", "www.bddk.gov.tr"]);
/**
 * En düşük TLS sürümü 1.2 olan siteler; öbürlerinde 1.3'tür (`../sunucu/tasima.mjs`). Sertifika doğrulaması ikisinde de aynıdır. BDDK sunucusunun 1.3 konuşup konuşmadığı ölçülmedi:
 * ölçülürse listeden çıkarılır.
 */
export const TLS_1_2_HOSTLARI = Object.freeze(["www.bddk.org.tr", "www.bddk.gov.tr"]);

/** Köprüye gönderilebilecek istek gövdesinin en büyük boyutu (bayt). */
export const ISTEK_GOVDE_AZAMI_BAYT = 8 * 1024;
/** Hedef adresin en çok karakteri. */
export const URL_AZAMI_KARAKTER = 2048;
/** `User-Agent` değerinin en çok karakteri. */
export const UA_AZAMI_KARAKTER = 300;
/** Kaynak yanıtının (çözülmüş) en çok baytı; aşılırsa `govde_cok_buyuk` (kısmi gövde verilmez). */
export const GOVDE_AZAMI_BAYT = 8 * 1024 * 1024;
/** Başarısız (≥ 300) yanıtlardan okunan en çok bayt: hata sayfası içerik değildir; kalanı atılır (kapının istemcisiyle aynı sınır). */
export const HATA_GOVDE_AZAMI_BAYT = 1024 * 1024;

/** `User-Agent` bu önekle başlamalıdır: köprü başka bir ürünün ya da tarayıcının kimliğine bürünmek için kullanılamaz (dürüst UA). */
export const UA_ONEKI = "loop-hukuk-altyapi/";

const ISTEK_ALANLARI = new Set(["url", "ua", "basliklar"]);
/** Çağıranın verebileceği istek başlıkları (başka hiçbiri iletilmez; `cookie` ve `authorization` dahil). */
export const ISTEK_BASLIKLARI = Object.freeze(["accept", "accept-language"]);
const BASLIK_DEGERI_AZAMI = 200;
const YAZDIRILABILIR_ASCII = /^[\x20-\x7e]+$/;

/** Kaynak yanıtından kapıya iletilen başlıklar (alt küme). `set-cookie` ve gövdeyi anlatan başlıklar (`content-encoding`, `content-length`, `transfer-encoding`) iletilmez. */
export const YANIT_BASLIKLARI = Object.freeze([
  "content-type",
  "content-language",
  "content-disposition",
  "last-modified",
  "etag",
  "location",
  "retry-after",
  "cache-control",
  // Cloudflare "bu yanıt bir challenge" bildirir (kapının captcha algılayıcısı insan doğrulaması sayar: src/kaynak/algila.ts).
  "cf-mitigated",
]);
/** `x-captcha-*` başlıkları da iletilir: kapının istemcisi 403/429'da insan doğrulaması işaretini bunlardan okur. */
const YANIT_BASLIK_ONEKI = "x-captcha-";
const YANIT_BASLIK_DEGERI_AZAMI = 2048;

/** Köprünün kendi hata kodlarının HTTP durumu. Kapı `hata` koduna bakar, durum yalnız tanı içindir. */
export const HATA_DURUMLARI = Object.freeze({
  gecersiz_istek: 400,
  izinsiz_adres: 400,
  gecersiz_ua: 400,
  izinsiz_baslik: 400,
  istek_cok_buyuk: 413,
  govde_cok_buyuk: 502,
  govde_cozulemedi: 502,
  desteklenmeyen_kodlama: 502,
  tls: 502,
  baglanti: 502,
  ag_yok: 503,
  zaman_asimi: 504,
  mesgul: 503,
  hazir_degil: 503,
  isinma: 503,
  yok: 404,
  yontem_yok: 405,
  ic_hata: 500,
});

/**
 * Container soğuk başlangıcından (`container.start`) sonra `baglanti` hatasının "ısınma" sayıldığı süre. Soğuk başlangıç ~9 sn, hazır bekleme en çok 14 sn, ilk getirme
 * 12 sn'ye kadar sürer; Container'ın çıkışı bu sürede hazır olmayabilir ve tanınmayan taşıma hatası `baglanti` olarak döner. Kapıda `baglanti` ≥ 30 dk kaynak devresi
 * açtığından (kvkk'yı yarım saat kapatır), pencere içindeki `baglanti` `isinma` (503) olarak bildirilir: devre açmaz, sonraki çağrı sıcak Container'ı bulur.
 */
export const ISINMA_PENCERESI_MS = 30_000;

/**
 * `baglanti` hatası Container başlatıldıktan sonraki `ISINMA_PENCERESI_MS` içinde mi oluştu? Saf işlev (saat dışarıdan verilir). Başlatma anı bilinmiyorsa (Durable Object
 * yeniden başladı, Container zaten çalışıyordu) ya da saat geri gittiyse `false`: kapalı başarısız, gerçek bağlantı kopması kaynağın devresini açar.
 *
 * @param {unknown} hata köprü hata kodu @param {number | undefined} baslatildiMs `container.start` anı (epoch ms) @param {number} simdiMs
 */
export function isinmaHatasiMi(hata, baslatildiMs, simdiMs) {
  if (hata !== "baglanti" || typeof baslatildiMs !== "number" || !Number.isFinite(baslatildiMs) || !Number.isFinite(simdiMs)) return false;
  const gecen = simdiMs - baslatildiMs;
  return gecen >= 0 && gecen <= ISINMA_PENCERESI_MS;
}

/** @param {string} hata @param {string | null} [ayrinti] */
export function hataGovdesi(hata, ayrinti = null) {
  const durum = Object.hasOwn(HATA_DURUMLARI, hata) ? HATA_DURUMLARI[/** @type {keyof typeof HATA_DURUMLARI} */ (hata)] : 500;
  return { durum, govde: { hata, ayrinti } };
}

const red = (hata, ayrinti) => ({ tamam: false, hata, ayrinti });

/** IPv4 (WHATWG ayrıştırıcısı ondalık/sekizlik/onaltılık biçimleri noktalı biçime çevirir) ya da köşeli parantezli IPv6. */
function ipMi(host) {
  return /^\[.*\]$/.test(host) || /^[0-9]+(?:\.[0-9]+){3}$/.test(host);
}

/**
 * Köprü isteğini doğrular. Hiçbir şey fırlatmaz.
 *
 * Kurallar: gövde bir nesne ve yalnız `url`, `ua`, `basliklar` taşır; `url` en çok 2048 karakter, denetim karakteri/boşluk içermez, `https`, varsayılan port,
 * kullanıcı bilgisiz, IP olmayan ve ana makinesi `izinliHostlar` içinde (tam eşleşme; alt alan ve sondaki nokta kabul edilmez; büyük harfli ana makine WHATWG ayrıştırıcısınca küçültülür ve ondan sonra karşılaştırılır) olmalı; `ua`
 * `UA_ONEKI` ile başlayan yazdırılabilir ASCII; `basliklar` yalnız `ISTEK_BASLIKLARI`.
 *
 * @param {unknown} ham
 * @param {readonly string[]} [izinliHostlar]
 * @returns {{ tamam: true, url: URL, ua: string, basliklar: Record<string, string> } | { tamam: false, hata: string, ayrinti: string }}
 */
export function istekDogrula(ham, izinliHostlar = IZINLI_HOSTLAR) {
  if (ham === null || typeof ham !== "object" || Array.isArray(ham)) return red("gecersiz_istek", "govde_nesne_degil");
  const nesne = /** @type {Record<string, unknown>} */ (ham);
  for (const anahtar of Object.keys(nesne)) {
    if (!ISTEK_ALANLARI.has(anahtar)) return red("gecersiz_istek", "bilinmeyen_alan");
  }

  const { url: hamUrl, ua, basliklar: hamBasliklar } = nesne;
  if (typeof hamUrl !== "string" || hamUrl === "" || hamUrl.length > URL_AZAMI_KARAKTER || /[\x00-\x20\x7f]/.test(hamUrl)) {
    return red("gecersiz_istek", "url");
  }
  let url;
  try {
    url = new URL(hamUrl);
  } catch {
    return red("gecersiz_istek", "url");
  }
  const host = url.hostname;
  if (url.protocol !== "https:") return red("izinsiz_adres", "sema");
  if (url.username !== "" || url.password !== "") return red("izinsiz_adres", "kullanici_bilgisi");
  if (url.port !== "") return red("izinsiz_adres", "port");
  if (host === "" || ipMi(host)) return red("izinsiz_adres", "ip");
  if (!izinliHostlar.includes(host)) return red("izinsiz_adres", "host");

  if (typeof ua !== "string" || ua.length > UA_AZAMI_KARAKTER || !YAZDIRILABILIR_ASCII.test(ua) || !ua.startsWith(UA_ONEKI)) {
    return red("gecersiz_ua", "ua");
  }

  /** @type {Record<string, string>} */
  const basliklar = {};
  if (hamBasliklar !== undefined) {
    if (hamBasliklar === null || typeof hamBasliklar !== "object" || Array.isArray(hamBasliklar)) return red("gecersiz_istek", "basliklar");
    for (const [ad, deger] of Object.entries(hamBasliklar)) {
      const kucuk = ad.toLowerCase();
      if (!ISTEK_BASLIKLARI.includes(kucuk)) return red("izinsiz_baslik", "baslik_adi");
      if (typeof deger !== "string" || deger === "" || deger.length > BASLIK_DEGERI_AZAMI || !YAZDIRILABILIR_ASCII.test(deger)) {
        return red("izinsiz_baslik", "baslik_degeri");
      }
      basliklar[kucuk] = deger;
    }
  }
  return { tamam: true, url, ua, basliklar };
}

/**
 * Kaynak yanıt başlıklarından kapıya iletilecek alt kümeyi (küçük harfli ad → tek dize) seçer. Girdi bir `[ad, değer]` çifti dizisi, bir `Headers` ya da düz nesnedir
 * (Node'un `IncomingMessage.headers` değerleri dizi olabilir: ilk değer alınır). Aşırı uzun değerler atılır.
 *
 * @param {Iterable<[string, string | string[] | undefined]> | Record<string, string | string[] | undefined>} girdi
 * @returns {Record<string, string>}
 */
export function yanitBasliklari(girdi) {
  /** @type {Record<string, string>} */
  const sonuc = {};
  const cift = Symbol.iterator in Object(girdi) ? /** @type {Iterable<[string, string | string[] | undefined]>} */ (girdi) : Object.entries(girdi);
  for (const [ad, ham] of cift) {
    const kucuk = String(ad).toLowerCase();
    if (!YANIT_BASLIKLARI.includes(kucuk) && !kucuk.startsWith(YANIT_BASLIK_ONEKI)) continue;
    const deger = Array.isArray(ham) ? ham[0] : ham;
    if (typeof deger !== "string" || deger.length > YANIT_BASLIK_DEGERI_AZAMI || /[\r\n\x00]/.test(deger)) continue;
    if (!Object.hasOwn(sonuc, kucuk)) sonuc[kucuk] = deger;
  }
  return sonuc;
}
