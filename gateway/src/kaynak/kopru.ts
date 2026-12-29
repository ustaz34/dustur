// TLS köprüsü istemcisi: `egress: kap` kaynaklarının istekleri bu `fetch` benzeri işlevden geçer (`cagir.ts` `istemciAl`).
//
// Neden var: bazı kurum siteleri (KVKK, BDDK) TLS'te ara sertifikayı göndermez; Workers `fetch` bu sitelerde 526 alır. İstek, ayrı bir Worker'daki
// Cloudflare Container'a (`gateway/kaplar/tls-koprusu/`) servis bağlamasıyla (`env.TLS_KOPRUSU`) iletilir; Container TLS'i DOĞRULAYARAK (sabitlenmiş ara sertifika)
// sayfayı alır. TLS doğrulaması hiçbir yerde kapatılmaz. Tel biçimi ve köprünün kuralları: `kaplar/tls-koprusu/ortak/dogrulama.mjs`, `README.md`.
//
// KESİN KURAL: bağlama yoksa AÇIK hata (`ayristirma/kopru_yok`). Düz `fetch`'e SESSİZCE DÜŞÜLMEZ: düz fetch bu kaynakta 526 verirdi ve köprünün ana makine
// izin listesi/UA/boyut tavanı gibi güvencelerini atlardı. (Testler `CagirSecenekleri.fetchFn` ile sahte ağ enjekte edebilir; üretimde bu seçenek verilmez.)
//
// Sınırlar (köprünün tel biçiminden): yalnız GET; gövde yok; yalnız `accept` ve `accept-language` iletilir (çerez/yetkilendirme başlığı gitmez, `set-cookie` dönmez);
// yönlendirme köprüde İZLENMEZ (3xx `location` ile döner; `KaynakIstemcisi` hedefi kendi izin listesinden geçirip yeni istek atar, her sıçrama ayrı hız beklemesi).
//
// UA kuralı (R3 M-9): köprü `User-Agent`'ı YALNIZ yazdırılabilir ASCII (0x20-0x7e) kabul eder. `UA_ILETISIM` ASCII dışı (ğ, ç, ş …) ya da denetim/biçim karakteri
// taşırsa köprü her çağrıyı `gecersiz_ua` ile reddederdi; kapıda bu `kopru_reddetti` olarak görünür ve kvkk sessizce kapanırdı. Bu yüzden istek köprüye gitmeden
// `ayristirma/kopru_ua_ascii_degil` ile durdurulur: iletişim adresini ASCII yazın (ör. e-posta adresi ya da `https://` sitesi; IDN için punycode).
//
// Hata eşleme (köprünün `hata` kodu → `AdaptorHatasi`; köprünün kendi iletisi/ayrıntısı hiçbir yere yazılmaz, `ayrinti` sabit dizgidir):
//   tls                           → tls/kopru_tls                      (devre açmaz)
//   zaman_asimi                   → zaman_asimi/kopru_zaman_asimi[_<evre>]  (devre açmaz; evre: dns, tcp, tls, yanit, govde)
//   baglanti                      → baglanti_kesildi/kopru_baglanti    (≥ 30 dk devre: kaynak bağlantıyı kesiyor: sıfırlama, yarıda kesilen yanıt)
//   ag_yok                        → tr_isci_cevrimdisi/kopru_ag_yok    (Container'ın KENDİ ağı: DNS, bağlantı reddi, ulaşılamaz ağ; kaynak suçlanmaz, devre açmaz)
//   govde_cok_buyuk               → ayristirma/govde_cok_buyuk
//   govde_cozulemedi, desteklenmeyen_kodlama → ayristirma/yanit_cozulemedi
//   mesgul, hazir_degil           → tr_isci_cevrimdisi/kopru_mesgul, kopru_hazir_degil  (köprü katmanı geçici dolu/uyanıyor: devre açmaz)
//   (`ag_yok` ve `hazir_degil` en çok üç kez, uyuyan köprüdeki `zaman_asimi` bir kez kendiliğinden yeniden denenir: `SITEYE_ULASMADI`, `UYANIK_MS`)
//   isinma                        → tr_isci_cevrimdisi/kopru_isinma    (Container soğuk başlangıcının ilk 30 sn'sindeki `baglanti`: köprü Worker'ı yeniden yazar; devre açmaz, R3 I-5)
//   gecersiz_istek, izinsiz_adres, gecersiz_ua, izinsiz_baslik, istek_cok_buyuk → ayristirma/kopru_reddetti  (yapılandırma/programlama hatası)
//   başka her köprü hatası, biçimsiz yanıt, köprüye erişilemedi → tr_isci_cevrimdisi/kopru_hatasi | kopru_yaniti_gecersiz | kopru_erisilemedi
//   200 zarfında `kesildi: true`  → kaynak hata yanıtını (≥ 400) yarıda kesti: gövde akışı okunan kısımdan sonra ağ hatasıyla biter; sebep ve devre süresi, doğrudan
//                                   kaynaklarla AYNI yerde belirlenir (`istemci.ts`: baglanti_kesildi, ≥ 30 dk; kaynağın daha uzun `retry-after`'ına uyulur)
// `tr_isci_cevrimdisi` eski işçi hattının sebebiydi (bekci.ts): burada "aradaki köprü katmanı yanıt vermedi, kaynağın kendisi suçlanmıyor" anlamında kullanılır
// ve devre açmaz.

import type { Env } from "../env";
import { AdaptorHatasi } from "./hata";
import { BAGLANTI_KESILDI_DEVRE_SN, DEVRE_TABAN_SN } from "./istemci";

/**
 * Köprüden geçen tek isteğin kapıdaki süre sınırı (öbür kaynaklarda `istemci.ts` 20 sn). Köprünün en uzun süresi sığmalı, yoksa ne yavaş sitenin yanıtı ne köprünün hata kodu kapıya yetişir:
 * Container'ı bekleme 14 sn (`src/index.ts` `HAZIR_BEKLEME_MS`) + siteye tanınan 12 sn ve yarım hata gövdesi için 2 sn (`sunucu/tasima.mjs`) + pay. Bağı `kopru-suresi.test.ts` tutar.
 * İşlem sınırı (`cagir.ts`, 45 sn) bunun üstündedir.
 */
export const KOPRU_ISTEK_SINIRI_MS = 30_000;

/**
 * UYANAN KÖPRÜNÜN AĞI GEÇ GELİR. Ölçüldü (canlı, 28 Aralık 2026): Container `/health`e yanıt verdiğinde çıkışı daha hazır değildi; ilk istek 2,8 sn'de `ag_yok` aldı, köprü uyanıkken aynı istek 1,5 sn'de geldi. Kapı bu
 * hatalarda bekleyip kendisi yeniden dener: istek siteye hiç ulaşmamıştır, siteye ek yük binmez. Ağ hazır değilken istek hata almadan askıda da kalabilir (`zaman_asimi`): bir kez yinelenir.
 * Beklemeler ve denemeler isteğin süre sınırı içindedir; sınır dolarsa istemci `zaman_asimi` verir.
 */
const SITEYE_ULASMADI: ReadonlySet<unknown> = new Set(["ag_yok", "hazir_degil"]);
const YENIDEN_DENEME_MS = [2_000, 4_000, 6_000] as const;
/**
 * Köprü bu süre içinde ayaktaysa ağı vardır: hata sitedendir (yavaşlık, bağlantıyı reddetme), HİÇBİR hata yinelenmez. Container boşta 2 dakikada durur (`src/index.ts` `BOSTA_MS`), süre ondan kısadır.
 */
const UYANIK_MS = 110_000;
/** Köprünün ayakta olduğunu gösteren hatalar (`ag_yok`ta Container ayaktadır, ağı sonraki çağrıya dek açılır). */
const AYAKTA: ReadonlySet<unknown> = new Set(["zaman_asimi", "tls", "baglanti", "ag_yok"]);

/** Servis bağlaması (`Fetcher`) olarak kullanılan en küçük yüzey (`Env.TLS_KOPRUSU?: Fetcher`; testler yalnız `fetch` taşıyan sahte verir). */
export type KopruBaglamasi = { fetch(girdi: string, init?: RequestInit): Promise<Response> };

/** Köprüye istek adresi: yalnız yol anlamlıdır (servis bağlaması ana makineye bakmaz). */
const KOPRU_ADRESI = "https://tls-koprusu/getir";

/** Çözülmüş gövde üst sınırı (köprü 8 MiB'de keser; bu yalnız kapının kendi savunmasıdır). */
const GOVDE_UST_BAYT = 8 * 1024 * 1024;

/** Köprünün UA kuralı (ortak/dogrulama.mjs `YAZDIRILABILIR_ASCII`): yalnız 0x20-0x7e. */
const YAZDIRILABILIR_ASCII = /^[\x20-\x7e]+$/;

const GECERSIZ_ISTEK_KODLARI: ReadonlySet<string> = new Set(["gecersiz_istek", "izinsiz_adres", "gecersiz_ua", "izinsiz_baslik", "istek_cok_buyuk"]);
/** Köprünün zaman aşımında bildirdiği evreler (`sunucu/tasima.mjs`); eski köprü evre yerine `ZAMAN_ASIMI` yollar. */
const EVRELER: ReadonlySet<unknown> = new Set(["dns", "tcp", "tls", "yanit", "govde"]);
/** Gövdesi olamayan durum kodları (`new Response(govde, { status })` bunlarda gövdeyi reddeder). */
const GOVDESIZ_DURUMLAR: ReadonlySet<number> = new Set([204, 205, 304]);
/** Kapı, köprüye istek başlıklarından yalnız bunları iletir (köprü yanıtta `x-captcha-*`, `cf-mitigated` ve küçük bir alt küme döner: ortak/dogrulama.mjs). */
const KOPRUYE_ISTEK_BASLIKLARI = ["accept", "accept-language"] as const;

/** `env.TLS_KOPRUSU` (varsa ve `fetch` işlevi taşıyorsa). */
export function kopruBaglamasi(env: Env): KopruBaglamasi | undefined {
  const aday: unknown = (env as unknown as { TLS_KOPRUSU?: unknown }).TLS_KOPRUSU;
  if (aday === null || typeof aday !== "object") return undefined;
  return typeof (aday as { fetch?: unknown }).fetch === "function" ? (aday as KopruBaglamasi) : undefined;
}

function zamanAsimiMi(hata: unknown): boolean {
  if (hata === null || typeof hata !== "object") return false;
  const ad = (hata as { name?: unknown }).name;
  return ad === "TimeoutError" || ad === "AbortError";
}

/** `ms` bekler; sinyal önce iptal edilirse beklemeyi bırakıp `false` döner. */
function bekle(ms: number, sinyal: AbortSignal | null | undefined): Promise<boolean> {
  return new Promise((coz) => {
    if (sinyal?.aborted === true) return coz(false);
    const bitir = (doldu: boolean): void => {
      clearTimeout(zaman);
      sinyal?.removeEventListener("abort", iptal);
      coz(doldu);
    };
    const iptal = (): void => bitir(false);
    const zaman = setTimeout(() => bitir(true), ms);
    sinyal?.addEventListener("abort", iptal, { once: true });
  });
}

function cevrimdisi(ayrinti: string): AdaptorHatasi {
  return new AdaptorHatasi("tr_isci_cevrimdisi", ayrinti);
}

/** Köprünün hata kodunu `AdaptorHatasi`'ya çevirir (yukarıdaki tablo). `devreKesiciSn` manifestin `devre_kesici_sn` değeridir. */
function kopruHatasi(kod: unknown, evre: unknown, devreKesiciSn: number): AdaptorHatasi {
  switch (kod) {
    case "tls":
      return new AdaptorHatasi("tls", "kopru_tls");
    case "zaman_asimi":
      return new AdaptorHatasi("zaman_asimi", EVRELER.has(evre) ? `kopru_zaman_asimi_${String(evre)}` : "kopru_zaman_asimi");
    case "baglanti":
      return new AdaptorHatasi("baglanti_kesildi", "kopru_baglanti", Math.max(DEVRE_TABAN_SN, devreKesiciSn, BAGLANTI_KESILDI_DEVRE_SN));
    case "ag_yok":
      return cevrimdisi("kopru_ag_yok");
    case "govde_cok_buyuk":
      return new AdaptorHatasi("ayristirma", "govde_cok_buyuk");
    case "govde_cozulemedi":
    case "desteklenmeyen_kodlama":
      return new AdaptorHatasi("ayristirma", "yanit_cozulemedi");
    case "mesgul":
      return cevrimdisi("kopru_mesgul");
    case "hazir_degil":
      return cevrimdisi("kopru_hazir_degil");
    case "isinma":
      return cevrimdisi("kopru_isinma");
    default:
      if (typeof kod === "string" && GECERSIZ_ISTEK_KODLARI.has(kod)) return new AdaptorHatasi("ayristirma", "kopru_reddetti");
      return cevrimdisi("kopru_hatasi");
  }
}

function base64Coz(metin: string): Uint8Array | null {
  try {
    const ikili = atob(metin);
    const bayt = new Uint8Array(ikili.length);
    for (let i = 0; i < ikili.length; i += 1) bayt[i] = ikili.charCodeAt(i);
    return bayt;
  } catch {
    return null;
  }
}

/** Kaynağın yarıda kestiği yanıtın gövdesi: okunan baytlar, ardından ağ hatası (`fetch`'in kopan bir yanıtta verdiği gibi). */
function kesikGovde(bayt: Uint8Array): ReadableStream<Uint8Array> {
  let verildi = false;
  return new ReadableStream<Uint8Array>({
    pull(denetci) {
      if (verildi || bayt.byteLength === 0) {
        denetci.error(new TypeError("Network connection lost."));
        return;
      }
      verildi = true;
      denetci.enqueue(bayt);
    },
  });
}

/** Köprünün 200 zarfından (`{durum, basliklar, govde, govde_bayt, kesildi?}`) `Response` kurar; biçim bozuksa `null`. */
function zarftanYanit(zarf: unknown): Response | null {
  if (zarf === null || typeof zarf !== "object" || Array.isArray(zarf)) return null;
  const { durum, basliklar, govde, govde_bayt: govdeBayt, kesildi } = zarf as Record<string, unknown>;
  if (typeof durum !== "number" || !Number.isInteger(durum) || durum < 200 || durum > 599) return null;
  if (basliklar === null || typeof basliklar !== "object" || Array.isArray(basliklar)) return null;
  if (typeof govde !== "string" || typeof govdeBayt !== "number" || govdeBayt > GOVDE_UST_BAYT || govde.length > Math.ceil(GOVDE_UST_BAYT / 3) * 4) return null;
  if (kesildi !== undefined && typeof kesildi !== "boolean") return null;
  const bayt = base64Coz(govde);
  if (bayt === null || bayt.byteLength !== govdeBayt) return null;
  const basliklarYeni = new Headers();
  for (const [ad, deger] of Object.entries(basliklar)) {
    if (typeof deger !== "string") return null;
    try {
      basliklarYeni.append(ad, deger);
    } catch {
      return null; // geçersiz başlık adı/değeri
    }
  }
  return new Response(GOVDESIZ_DURUMLAR.has(durum) ? null : kesildi === true ? kesikGovde(bayt) : bayt, { status: durum, headers: basliklarYeni });
}

/**
 * Köprü bağlamasını `fetch` gibi kullanılabilir yapar (`KaynakIstemcisi`'nin `fetchFn` dikişi). Yalnız GET desteklenir (gövdeli istek `ayristirma/kopru_yalniz_get`).
 *
 * @param baglama `env.TLS_KOPRUSU`
 * @param secenek.devreKesiciSn kaynağın manifest `devre_kesici_sn` değeri (`baglanti_kesildi` devre süresi için)
 */
export function kopruFetch(baglama: KopruBaglamasi, secenek: { devreKesiciSn?: number } = {}): typeof fetch {
  const devreKesiciSn = secenek.devreKesiciSn ?? 0;
  let sonAyakta = Number.NEGATIVE_INFINITY;
  return (async (girdi: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : girdi.url;
    const yontem = (init.method ?? "GET").toUpperCase();
    if (yontem !== "GET" || (init.body !== undefined && init.body !== null)) throw new AdaptorHatasi("ayristirma", "kopru_yalniz_get");
    const basliklar = new Headers(init.headers);
    const ua = basliklar.get("user-agent");
    if (ua === null) throw new AdaptorHatasi("ayristirma", "yapilandirma"); // KaynakIstemcisi UA'yı her zaman koyar; yoksa yapılandırma hatası
    if (!YAZDIRILABILIR_ASCII.test(ua)) throw new AdaptorHatasi("ayristirma", "kopru_ua_ascii_degil"); // köprü zaten `gecersiz_ua` ile reddeder; nedeni açık söyle (R3 M-9)
    const iletilecek: Record<string, string> = {};
    for (const ad of KOPRUYE_ISTEK_BASLIKLARI) {
      const deger = basliklar.get(ad);
      if (deger !== null) iletilecek[ad] = deger;
    }

    const uyanik = Date.now() - sonAyakta < UYANIK_MS;
    for (let deneme = 0; ; deneme += 1) {
      let yanit: Response;
      let zarf: unknown;
      try {
        yanit = await baglama.fetch(KOPRU_ADRESI, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: adres, ua, basliklar: iletilecek }),
          ...(init.signal === undefined || init.signal === null ? {} : { signal: init.signal }),
        });
        const metin = await yanit.text();
        try {
          zarf = JSON.parse(metin);
        } catch {
          throw cevrimdisi("kopru_yaniti_gecersiz");
        }
      } catch (hata) {
        if (hata instanceof AdaptorHatasi) throw hata;
        if (zamanAsimiMi(hata)) throw hata; // KaynakIstemcisi bunu `zaman_asimi` yapar
        throw cevrimdisi("kopru_erisilemedi"); // bağlama reddetti/Worker çöktü: iletisi (adres taşıyabilir) yazılmaz
      }

      if (yanit.status === 200) {
        const sonuc = zarftanYanit(zarf);
        if (sonuc === null) throw cevrimdisi("kopru_yaniti_gecersiz");
        sonAyakta = Date.now();
        return sonuc;
      }
      const { hata: kod, ayrinti: evre } = zarf !== null && typeof zarf === "object" ? (zarf as { hata?: unknown; ayrinti?: unknown }) : {};
      const ara = uyanik ? undefined : SITEYE_ULASMADI.has(kod) ? YENIDEN_DENEME_MS[deneme] : kod === "zaman_asimi" && deneme === 0 ? 0 : undefined;
      if (AYAKTA.has(kod)) sonAyakta = Date.now(); // yinelemeden önce: yineleme süre sınırında kesilebilir
      if (ara !== undefined && (ara === 0 || (await bekle(ara, init.signal)))) continue;
      throw kod === undefined ? cevrimdisi("kopru_erisilemedi") : kopruHatasi(kod, evre, devreKesiciSn);
    }
  }) as typeof fetch;
}
