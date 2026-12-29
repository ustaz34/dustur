// TLS köprüsü: HTTPS taşıma ve yanıt kurma (Container içinde çalışır).
//
// `httpsTasima`: `node:https` ile tek bir GET atar. TLS doğrulaması varsayılan olarak AÇIKTIR ve bu dosya hiçbir TLS doğrulama seçeneğine dokunmaz: güven deposu
// yalnız `ca` listesiyle (sistem kökleri + sabitlenmiş ara sertifika, bkz. ca.mjs) verilir; ana makine adı denetimi Node'un varsayılanıdır. En düşük sürüm
// TLS 1.3'tür (ölçümde www.kvkk.gov.tr TLSv1.3 pazarlık etti); 1.3 konuştuğu ölçülmemiş ana makine `TLS_1_2_HOSTLARI`na AÇIKÇA yazılır. Yönlendirme izlenmez
// (3xx olduğu gibi döner). Gövde `accept-encoding: identity` ile istenir; sunucu yine de sıkıştırırsa gzip/deflate/br çözülür ve ÇÖZÜLMÜŞ bayt sayısı sınırlanır
// (sıkıştırma bombasına karşı `maxOutputLength`).
//
// Yarıda kalan HATA yanıtı (≥ 400): başlıklar geldiyse durum kodu ve `retry-after` atılmaz. Gövde takılırsa başlıklardan sonra en çok `HATA_GOVDE_BEKLEME_MS` beklenir (toplam
// süre daha önce dolarsa o kadar) ve okunan kısım normal yanıt gibi döner; kaynak bağlantıyı keserse yanıt `kesildi: true` taşır (kapı bunu `baglanti_kesildi` sayar ve
// kaynağın `retry-after`'ına da uyar: src/kaynak/kopru.ts). Kapı bu yanıtı soğuk açılış dâhil 30 sn bekler
// (src/kaynak/kopru.ts `KOPRU_ISTEK_SINIRI_MS`); `toplu_sorgu` içinde 20 sn'dir ve geç kalan yanıtta kapı `zaman_asimi` görür.
// Başarılı ve yönlendirme yanıtlarında yarım gövde verilmez: hata kodu döner.
//
// `koprulemeIsle`: doğrulanmış isteği taşımaya verir ve tel yanıtını (`{durum, basliklar, govde, govde_bayt, kesildi?}`) ya da hata kodunu kurar. Taşıma enjekte edilir
// (testler ağa çıkmaz). Hata ayrıntısı yalnız kısa bir kod olur; adres, sorgu ve başlık değerleri hiçbir hataya girmez.

import https from "node:https";
import zlib from "node:zlib";

import { GOVDE_AZAMI_BAYT, HATA_GOVDE_AZAMI_BAYT, hataGovdesi, istekDogrula, TLS_1_2_HOSTLARI, yanitBasliklari } from "../ortak/dogrulama.mjs";

/**
 * Köprünün kaynağa attığı isteğin toplam süresi (bağlantı, TLS, başlık ve gövde). Kapının köprüye tanıdığı süre (src/kaynak/kopru.ts, 30 sn) hazır bekleme
 * (../src/index.ts, 14 sn) + bu süre + hata gövdesi beklemesinden uzun kalmalıdır.
 */
export const ZAMAN_ASIMI_MS = 12_000;
/**
 * Hata yanıtının (≥ 400) başlıkları geldikten sonra gövdesi için en çok bekleme. Bu gövde içerik değildir, kapı onu yalnız işaret (insan doğrulaması) için tarar; asıl bilgi
 * durum kodu ve `retry-after`'dır. Takılan gövde toplam süre dolana dek beklenseydi bunlar da, kapı 20 sn beklerken (`toplu_sorgu`),
 * soğuk Container'da yetişmezdi (9 + 12 = 21 sn).
 */
export const HATA_GOVDE_BEKLEME_MS = 2_000;

/** Köprünün kendi hatası (kod `HATA_DURUMLARI` anahtarlarından biri). */
export class KopruHatasi extends Error {
  /** @param {string} kod @param {string | null} [ayrinti] */
  constructor(kod, ayrinti = null) {
    super(kod);
    this.name = "KopruHatasi";
    this.kod = kod;
    this.ayrinti = ayrinti;
  }
}

/** Node/OpenSSL sertifika ve TLS hata kodları (`error.code`). */
const TLS_KODLARI = new Set([
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "CERT_REVOKED",
  "CERT_UNTRUSTED",
  "HOSTNAME_MISMATCH",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  // OpenSSL el sıkışma/protokol hatası (ör. sürüm uyuşmazlığı: sunucu TLS 1.3 konuşmuyor): Node bunu `EPROTO` koduyla bildirir.
  "EPROTO",
]);
const ZAMAN_KODLARI = new Set(["ETIMEDOUT", "ESOCKETTIMEDOUT", "ZAMAN_ASIMI"]);
/**
 * Bu Container'ın KENDİ ağından gelen, kaynağın bağlantıyı kesmesi anlamına GELMEYEN hatalar: ad çözümleme (DNS) ve bağlantı kurulamaması (reddedilme, ağ/ana makine
 * ulaşılamaz). Kaynak henüz TLS'e bile ulaşmadan olurlar; Container'ın çıkışı hazır olmadığında (soğuk başlatma, ağ ayarı) ya da geçici bir DNS arızasında görülür.
 * `ag_yok` olarak bildirilir ve kapıda `tr_isci_cevrimdisi`'ya eşlenir (kaynak devresini AÇMAZ). Kaynağın bağlantıyı kesmesi (`ECONNRESET`, `EPIPE`, yarıda kesilen yanıt)
 * ve tanınmayan hatalar `baglanti` kalır.
 */
const AG_KODLARI = new Set(["ENOTFOUND", "EAI_AGAIN", "EAI_FAIL", "EAI_NODATA", "EAI_NONAME", "ECONNREFUSED", "ENETUNREACH", "ENETDOWN", "EHOSTUNREACH", "EADDRNOTAVAIL"]);

/** `error.code` yalnız güvenli bir tanımlayıcıysa ayrıntı olur. */
function kodAyrintisi(hata) {
  const kod = hata !== null && typeof hata === "object" ? /** @type {{ code?: unknown }} */ (hata).code : undefined;
  return typeof kod === "string" && /^[A-Za-z0-9_]{1,64}$/.test(kod) ? kod : null;
}

/**
 * Taşıma istisnasını köprü hata koduna çevirir: `KopruHatasi` olduğu gibi; sertifika/TLS kodları → `tls`; zaman aşımı → `zaman_asimi`; Container'ın kendi ağ hataları
 * (DNS, bağlantı reddi, ulaşılamaz ağ) → `ag_yok`; başka her şey (kaynağın bağlantıyı kesmesi, tanınmayan hata) → `baglanti`.
 * @returns {KopruHatasi}
 */
export function hataSinifla(hata) {
  if (hata instanceof KopruHatasi) return hata;
  const kod = kodAyrintisi(hata);
  if (kod !== null && (TLS_KODLARI.has(kod) || kod.startsWith("ERR_SSL_") || kod.startsWith("ERR_TLS_") || kod.startsWith("ERR_OSSL_"))) return new KopruHatasi("tls", kod);
  // Kendi zamanlayıcımız dolduysa ayrıntı takılan evredir (`dns`, `tcp`, `tls`, `yanit`, `govde`).
  if (kod !== null && ZAMAN_KODLARI.has(kod)) return new KopruHatasi("zaman_asimi", /** @type {{ evre?: string }} */ (hata).evre ?? kod);
  if (kod !== null && AG_KODLARI.has(kod)) return new KopruHatasi("ag_yok", kod);
  return new KopruHatasi("baglanti", kod);
}

/**
 * Gövdeyi `content-encoding` değerine göre çözer; çözülmüş boyut `azami`yı aşarsa `govde_cok_buyuk`.
 * @param {Buffer} bayt @param {string | undefined} kodlama @param {number} azami
 */
export function govdeyiCoz(bayt, kodlama, azami) {
  const k = (kodlama ?? "identity").trim().toLowerCase();
  if (k === "" || k === "identity") return bayt;
  const secenek = { maxOutputLength: azami };
  try {
    if (k === "gzip" || k === "x-gzip") return zlib.gunzipSync(bayt, secenek);
    if (k === "deflate") return zlib.inflateSync(bayt, secenek);
    if (k === "br") return zlib.brotliDecompressSync(bayt, secenek);
  } catch (hata) {
    if (kodAyrintisi(hata) === "ERR_BUFFER_TOO_LARGE") throw new KopruHatasi("govde_cok_buyuk", "cozulmus");
    throw new KopruHatasi("govde_cozulemedi", kodAyrintisi(hata));
  }
  throw new KopruHatasi("desteklenmeyen_kodlama", null);
}

/**
 * @typedef {{ durum: number, basliklar: Record<string, string | string[] | undefined>, govde: Buffer, kesildi?: true }} TasimaYaniti `kesildi`: yalnız kaynağın yarıda kestiği hata yanıtında (≥ 400)
 * @typedef {(url: URL, istek: { ua: string, basliklar: Record<string, string> }) => Promise<TasimaYaniti>} Tasima
 */

/**
 * Gerçek taşıma: `node:https`, `ca` güven deposu, varsayılan TLS ≥ 1.3, yönlendirme yok.
 *
 * @param {{ ca: string[], zamanAsimiMs?: number, hataGovdeBeklemeMs?: number, govdeAzami?: number, hataGovdeAzami?: number, enDusukTls?: "TLSv1.2" | "TLSv1.3", istekFn?: typeof https.request }} secenek
 * @returns {Tasima}
 */
export function httpsTasima({
  ca,
  zamanAsimiMs = ZAMAN_ASIMI_MS,
  hataGovdeBeklemeMs = HATA_GOVDE_BEKLEME_MS,
  govdeAzami = GOVDE_AZAMI_BAYT,
  hataGovdeAzami = HATA_GOVDE_AZAMI_BAYT,
  enDusukTls = "TLSv1.3",
  istekFn = https.request,
}) {
  const agent = new https.Agent({ ca, keepAlive: false, maxSockets: 1 });
  return (url, { ua, basliklar }) =>
    new Promise((coz, reddet) => {
      let bitti = false;
      /** @type {import("node:http").ClientRequest | undefined} */
      let istek;
      /** Hata yanıtının gövde beklemesi; yalnız ≥ 400 başlıkları gelince kurulur. @type {ReturnType<typeof setTimeout> | undefined} */
      let hataZamani;
      const bitir = (/** @type {(d: unknown) => void} */ islev, /** @type {unknown} */ deger) => {
        if (bitti) return;
        bitti = true;
        clearTimeout(zaman);
        clearTimeout(hataZamani);
        islev(deger);
      };
      /** Başlıkları gelmiş hata yanıtının (≥ 400) o ana kadar okunan hâli; başka durumda `null`. @type {(() => TasimaYaniti) | null} */
      let yarimHataYaniti = null;
      /** Toplam süre hangi evrede doldu (teşhis; adres ya da IP taşımaz). */
      let evre = "dns";
      const sureDoldu = () => {
        if (yarimHataYaniti !== null) bitir(coz, yarimHataYaniti());
        else bitir(reddet, Object.assign(new Error("zaman_asimi"), { code: "ZAMAN_ASIMI", evre }));
        istek?.destroy();
      };
      const zaman = setTimeout(sureDoldu, zamanAsimiMs);
      /** Bağlantı düştü. Node bunu yanıt başlamışsa bile önce `istek`te bildirebilir (TCP sıfırlaması): iki nesnenin dinleyicisi de buraya gelir. */
      const dustu = (/** @type {unknown} */ hata) => {
        if (yarimHataYaniti === null) bitir(reddet, hata);
        else bitir(coz, hataSinifla(hata).kod === "baglanti" ? { ...yarimHataYaniti(), kesildi: true } : yarimHataYaniti());
      };

      istek = istekFn(
        {
          protocol: "https:",
          hostname: url.hostname,
          servername: url.hostname,
          port: 443,
          path: `${url.pathname}${url.search}`,
          method: "GET",
          agent,
          minVersion: TLS_1_2_HOSTLARI.includes(url.hostname) ? "TLSv1.2" : enDusukTls,
          headers: { ...basliklar, "user-agent": ua, "accept-encoding": "identity", host: url.host },
        },
        (yanit) => {
          evre = "govde";
          const durum = yanit.statusCode ?? 0;
          const sinir = durum < 300 ? govdeAzami : hataGovdeAzami;
          /** @type {Buffer[]} */
          const parcalar = [];
          let toplam = 0;
          // Toplam süre dolduktan sonra gelen başlıklar yeni zamanlayıcı kurmaz.
          if (durum >= 400 && !bitti) {
            yarimHataYaniti = () => ({ durum, basliklar: yanit.headers, govde: Buffer.concat(parcalar) });
            hataZamani = setTimeout(sureDoldu, hataGovdeBeklemeMs);
          }
          yanit.on("data", (/** @type {Buffer} */ parca) => {
            if (bitti) return;
            toplam += parca.length;
            if (toplam > sinir) {
              if (durum < 300) {
                // İçerik sınırı aşıldı: kısmi gövde kimseye verilmez.
                bitir(reddet, new KopruHatasi("govde_cok_buyuk", "tel"));
              } else {
                // Hata/yönlendirme sayfası içerik değildir: ilk `sinir` bayt yeter, kalanı atılır.
                parcalar.push(parca.subarray(0, parca.length - (toplam - sinir)));
                try {
                  bitir(coz, { durum, basliklar: yanit.headers, govde: Buffer.concat(parcalar) });
                } catch (hata) {
                  bitir(reddet, hata);
                }
              }
              yanit.destroy();
              istek?.destroy();
              return;
            }
            parcalar.push(parca);
          });
          yanit.on("end", () => {
            try {
              const ham = Buffer.concat(parcalar);
              const govde = durum < 300 ? govdeyiCoz(ham, firstHeader(yanit.headers["content-encoding"]), govdeAzami) : ham;
              bitir(coz, { durum, basliklar: yanit.headers, govde });
            } catch (hata) {
              bitir(reddet, hata);
            }
          });
          yanit.on("error", dustu);
          yanit.on("aborted", () => dustu(Object.assign(new Error("baglanti"), { code: "ECONNRESET" })));
        },
      );
      istek.on("error", dustu);
      // `keepAlive: false`: soket her istekte yenidir, olaylar sırayla gelir.
      istek.on("socket", (soket) => {
        soket.once("lookup", () => (evre = "tcp"));
        soket.once("connect", () => (evre = "tls"));
        soket.once("secureConnect", () => (evre = "yanit"));
      });
      istek.end();
    });
}

/** @param {string | string[] | undefined} deger */
function firstHeader(deger) {
  return Array.isArray(deger) ? deger[0] : deger;
}

/**
 * Köprü isteğini işler: doğrular, taşıma ile alır, tel yanıtını kurar.
 *
 * @param {unknown} ham JSON olarak ayrıştırılmış istek gövdesi
 * @param {{ tasima: Tasima, izinliHostlar?: readonly string[] }} bagimlilik
 * @returns {Promise<{ durum: number, govde: Record<string, unknown> }>}
 */
export async function koprulemeIsle(ham, { tasima, izinliHostlar }) {
  const d = istekDogrula(ham, izinliHostlar);
  if (!d.tamam) return hataGovdesi(d.hata, d.ayrinti);
  try {
    const y = await tasima(d.url, { ua: d.ua, basliklar: d.basliklar });
    return {
      durum: 200,
      govde: {
        durum: y.durum,
        basliklar: yanitBasliklari(y.basliklar),
        govde: y.govde.toString("base64"),
        govde_bayt: y.govde.length,
        ...(y.kesildi === true ? { kesildi: true } : {}),
      },
    };
  } catch (hata) {
    const k = hataSinifla(hata);
    return hataGovdesi(k.kod, k.ayrinti);
  }
}
