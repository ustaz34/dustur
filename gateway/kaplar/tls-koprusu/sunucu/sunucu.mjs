// TLS köprüsü: Container içindeki HTTP sunucusu (giriş noktası).
//
// Yalnız Worker'ın DO'sundan (`ctx.container.getTcpPort(8080)`) çağrılır; Container'ın dışa açık bir adresi yoktur.
//   GET  /health   → 200 "ok" (DO hazırlık denetimi)
//   POST /getir    → köprü isteği (bkz. ../ortak/dogrulama.mjs tel biçimi)
//
// Aynı anda tek istek işlenir (sıraya girer; sıra doluysa 503 `mesgul`): kaynağa nazik olmak hız sınırı kapıdadır (kova bekçisi), burada yalnız ek bir güvencedir.
// Günlük: istek başına tek JSON satırı `{zaman, olay, host, durum, bayt, sure_ms}` ya da `{zaman, olay, hata}`. Adres yolu, sorgu (kullanıcının aradığı terimleri taşıyabilir),
// başlık ve gövde asla yazılmaz.

import http from "node:http";
import { fileURLToPath } from "node:url";

import { HATA_DURUMLARI, ISTEK_GOVDE_AZAMI_BAYT, hataGovdesi } from "../ortak/dogrulama.mjs";
import { guvenDeposuKur } from "./ca.mjs";
import { httpsTasima, koprulemeIsle } from "./tasima.mjs";

/** Sıradaki (çalışan dahil) en çok istek. */
export const SIRA_AZAMI = 4;
/** Container'daki konumlar (Dockerfile ile AYNI: `apt-get install ca-certificates` ve `WORKDIR /opt/kopru` + `COPY ca/ ./ca/`); ortam değişkenleri yalnız testler içindir. */
export const VARSAYILAN_SISTEM_PAKETI = "/etc/ssl/certs/ca-certificates.crt";
export const VARSAYILAN_ARA_DIZINI = "/opt/kopru/ca";

/**
 * Bir HTTP isteğinin köprü yanıtı (saf: soket yok).
 *
 * @param {{ yontem: string, yol: string, govde: string }} istek
 * @param {{ tasima: import("./tasima.mjs").Tasima, izinliHostlar?: readonly string[], gunluk?: (satir: Record<string, unknown>) => void, simdi?: () => number }} bagimlilik
 * @returns {Promise<{ durum: number, tur: "json" | "metin", govde: unknown }>}
 */
export async function istekIsle(istek, bagimlilik) {
  const { gunluk = () => undefined, simdi = Date.now } = bagimlilik;
  if (istek.yol === "/health") return istek.yontem === "GET" ? { durum: 200, tur: "metin", govde: "ok" } : hata("yontem_yok");
  if (istek.yol !== "/getir") return hata("yok");
  if (istek.yontem !== "POST") return hata("yontem_yok");
  if (Buffer.byteLength(istek.govde) > ISTEK_GOVDE_AZAMI_BAYT) return hata("istek_cok_buyuk");

  let ham;
  try {
    ham = JSON.parse(istek.govde);
  } catch {
    return hata("gecersiz_istek", "json");
  }
  const baslangic = simdi();
  const sonuc = await koprulemeIsle(ham, bagimlilik);
  const host = ham !== null && typeof ham === "object" && typeof ham.url === "string" ? ana(ham.url) : null;
  if (sonuc.durum === 200) {
    const g = /** @type {{ durum: number, govde_bayt: number }} */ (sonuc.govde);
    gunluk({ olay: "getir", host, durum: g.durum, bayt: g.govde_bayt, sure_ms: simdi() - baslangic });
  } else {
    gunluk({ olay: "getir_hata", host, hata: /** @type {{ hata: string }} */ (sonuc.govde).hata, sure_ms: simdi() - baslangic });
  }
  return { durum: sonuc.durum, tur: "json", govde: sonuc.govde };
}

function hata(kod, ayrinti = null) {
  const h = hataGovdesi(kod, ayrinti);
  return { durum: h.durum, tur: /** @type {const} */ ("json"), govde: h.govde };
}

/** Container'ın çalıştığı yer: Cloudflare'in verdiği ortam değişkenlerinin kısa kodları (IP biçimli ya da uzun değer alınmaz). */
function konumKodu(ortam) {
  const parcalar = [ortam.CLOUDFLARE_LOCATION, ortam.CLOUDFLARE_REGION, ortam.CLOUDFLARE_COUNTRY_A2].filter((d) => d !== undefined && /^[A-Za-z0-9_-]{1,16}$/.test(d));
  return parcalar.length === 0 ? null : parcalar.join("/");
}

/** Günlüğe yalnız ana makine girer (yol ve sorgu girmez). */
function ana(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Gövdeyi `ISTEK_GOVDE_AZAMI_BAYT`'a kadar okur; aşılırsa `null`. */
function govdeOku(istek) {
  return new Promise((coz) => {
    /** @type {Buffer[]} */
    const parcalar = [];
    let toplam = 0;
    istek.on("data", (/** @type {Buffer} */ p) => {
      toplam += p.length;
      if (toplam > ISTEK_GOVDE_AZAMI_BAYT) {
        // Fazlası okunmaz; 413 yanıtı yazıldıktan sonra bağlantı kapatılır (bkz. `baslat` içindeki `yaz`).
        coz(null);
        istek.pause();
        return;
      }
      parcalar.push(p);
    });
    istek.on("end", () => coz(Buffer.concat(parcalar).toString("utf8")));
    istek.on("error", () => coz(null));
  });
}

/**
 * Giriş noktası: güven deposunu kurar (sabitleme tutmazsa BAŞLAMAZ) ve dinler.
 *
 * Ortam: `KOPRU_SISTEM_CA` (sistem kök paketi), `KOPRU_CA_DIZINI` (sabitlenmiş ara sertifikalar), `PORT` (8080), `KOPRU_DINLE` (adres; Container'da `0.0.0.0`).
 * `secenek.tasima`, `secenek.istekFn` ve `secenek.gunluk` yalnız testler içindir (ağa çıkmayan sahte taşıma; GERÇEK `httpsTasima`'ya verilen sahte `https.request`, böylece üretim bağlantısı
 * sınanır; günlük alıcısı); verilmezse gerçek `node:https` taşıması ve `console.log` kullanılır. Üretim TLS ayarları (`httpsTasima` varsayılanları: TLS ≥ 1.3, doğrulama açık)
 * burada DEĞİŞTİRİLMEZ: yalnız `ca` listesi verilir.
 *
 * @param {Record<string, string | undefined>} [ortam]
 * @param {{ tasima?: import("./tasima.mjs").Tasima, istekFn?: typeof import("node:https").request, gunluk?: (satir: Record<string, unknown>) => void }} [secenek]
 */
export function baslat(ortam = process.env, secenek = {}) {
  const ca = guvenDeposuKur({
    sistemPaketi: ortam.KOPRU_SISTEM_CA ?? VARSAYILAN_SISTEM_PAKETI,
    araDizini: ortam.KOPRU_CA_DIZINI ?? VARSAYILAN_ARA_DIZINI,
  });
  const tasima = secenek.tasima ?? httpsTasima({ ca, istekFn: secenek.istekFn });
  const gunluk = secenek.gunluk ?? ((/** @type {Record<string, unknown>} */ satir) => console.log(JSON.stringify({ zaman: new Date().toISOString(), ...satir })));

  const konum = konumKodu(ortam);
  let sirada = 0;
  let onceki = Promise.resolve();
  const sunucu = http.createServer((istek, yanit) => {
    const yol = (istek.url ?? "/").split("?")[0] ?? "/";
    const yaz = (/** @type {{ durum: number, tur: string, govde: unknown }} */ s) => {
      // İstek gövdesi tam okunmadıysa (aşırı büyük istek ya da sıra dolu) yanıttan sonra bağlantı kapanır: kalan baytlar işlenmez.
      const kapat = !istek.complete;
      yanit.writeHead(s.durum, {
        "content-type": s.tur === "json" ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
        "cache-control": "no-store",
        // Yalnız hata yanıtında: köprü Worker'ının günlük satırı için (../src/index.ts).
        ...(s.durum !== 200 && konum !== null ? { "x-kopru-konum": konum } : {}),
        ...(kapat ? { connection: "close" } : {}),
      });
      yanit.end(s.tur === "json" ? JSON.stringify(s.govde) : String(s.govde));
      if (kapat) yanit.once("finish", () => istek.destroy());
    };
    if (sirada >= SIRA_AZAMI) {
      const h = hataGovdesi("mesgul");
      yaz({ durum: h.durum, tur: "json", govde: h.govde });
      return;
    }
    sirada += 1;
    const is = onceki.then(async () => {
      const govde = istek.method === "POST" ? await govdeOku(istek) : "";
      if (govde === null) {
        const h = hataGovdesi("istek_cok_buyuk");
        return { durum: h.durum, tur: /** @type {const} */ ("json"), govde: h.govde };
      }
      return istekIsle({ yontem: istek.method ?? "GET", yol, govde }, { tasima, gunluk });
    });
    onceki = is.then(
      () => undefined,
      () => undefined,
    );
    is.then(yaz, () => {
      const h = hataGovdesi("ic_hata");
      yaz({ durum: h.durum, tur: "json", govde: h.govde });
    })
      .catch(() => undefined) // yanıt yazılamadıysa (istemci gitti) süreç çökmez
      .finally(() => {
        sirada -= 1;
      });
  });
  const port = Number(ortam.PORT ?? 8080);
  sunucu.listen(port, ortam.KOPRU_DINLE ?? "0.0.0.0", () => gunluk({ olay: "basladi", port, durumlar: Object.keys(HATA_DURUMLARI).length }));
  return sunucu;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) baslat();
