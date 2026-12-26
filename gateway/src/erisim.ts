// Erişim denetimi (Task 11): sahip doğrulaması ve geliştirme Bearer anahtarı.
//
// Hiçbir yerde belirteç, e-posta ya da anahtar günlüğe yazılmaz ya da yanıta konmaz.

import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";

import type { Env } from "./env";

export const ACCESS_BASLIGI = "Cf-Access-Jwt-Assertion";

/** Reddin sebebi; yalnız günlük ve testler içindir, istemciye gösterilmez. */
export type RedNedeni =
  | "ayar_eksik"
  | "ayar_gecersiz"
  | "baslik_yok"
  | "eposta_yok"
  | "eposta_uyusmuyor"
  | `belirtec_gecersiz:${string}`;

export type SahipSonucu = { tamam: true } | { tamam: false; neden: RedNedeni };

/** Şemasız, yolsuz, portsuz alan adı (en az iki etiket). `https://` önekli ya da `/yol` içeren değer reddedilir. */
const TAKIM_ALANI_KALIBI = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

// JWKS çözücüleri izolede kalır; jose anahtarları kendi önbelleğinde (10 dk) tutar, bilinmeyen `kid`'de
// en çok 30 sn'de bir yeniden çeker (anahtar dönüşü).
const cozuculer = new Map<string, JWTVerifyGetKey>();

function anahtarCozucu(takimAlani: string): JWTVerifyGetKey {
  let cozucu = cozuculer.get(takimAlani);
  if (cozucu === undefined) {
    cozucu = createRemoteJWKSet(new URL(`https://${takimAlani}/cdn-cgi/access/certs`), { timeoutDuration: 5_000 });
    cozuculer.set(takimAlani, cozucu);
  }
  return cozucu;
}

function bosDegil(deger: unknown): deger is string {
  return typeof deger === "string" && deger.trim().length > 0;
}

/** Access'in doğrulamada kullanılan (normalleştirilmiş) ayarları ya da neden kullanılamadıkları. */
export type ErisimAyari =
  | { tamam: true; takim: string; aud: string; sahip: string }
  | { tamam: false; neden: Extract<RedNedeni, "ayar_eksik" | "ayar_gecersiz"> };

/**
 * Cloudflare Access yapılandırılmış mı? Ölçüt TEK yerdedir: `/authorize` (`sahibiDogrula`) ve istemci kaydı (`src/index.ts` `kayitKapaliYaniti`) aynı sonucu kullanır.
 * Yalnız ayarlara bakar (üçü de dolu, takım alanı biçimce geçerli); ağa çıkmaz ve Access uygulamasının gerçekten kurulu olduğunu göstermez.
 */
export function erisimAyari(env: Env): ErisimAyari {
  const { ACCESS_TAKIM_ALANI: takimHam, ACCESS_AUD: aud, SAHIP_EPOSTA: sahip } = env as Partial<Env>;
  if (!bosDegil(takimHam) || !bosDegil(aud) || !bosDegil(sahip)) return { tamam: false, neden: "ayar_eksik" };

  const takim = takimHam.trim().toLowerCase();
  if (!TAKIM_ALANI_KALIBI.test(takim)) return { tamam: false, neden: "ayar_gecersiz" };
  return { tamam: true, takim, aud: aud.trim(), sahip: sahip.trim().toLowerCase() };
}

/**
 * `Cf-Access-Jwt-Assertion` başlığını Access'in JWKS'ine (`https://<ACCESS_TAKIM_ALANI>/cdn-cgi/access/certs`),
 * `ACCESS_AUD` hedef kitlesine ve `https://<ACCESS_TAKIM_ALANI>` düzenleyicisine göre doğrular; `email` talebi
 * `SAHIP_EPOSTA`'ya eşit olmalıdır (büyük/küçük harf ve baştaki/sondaki boşluk yok sayılır).
 * Ayarlardan biri boşsa ya da bozuksa ({@link erisimAyari}) kapalı başarısız olur.
 */
export async function sahibiDogrula(istek: Request, env: Env): Promise<SahipSonucu> {
  const ayar = erisimAyari(env);
  if (!ayar.tamam) return ayar;

  const belirtec = istek.headers.get(ACCESS_BASLIGI);
  if (belirtec === null || belirtec.trim().length === 0) return { tamam: false, neden: "baslik_yok" };

  let eposta: unknown;
  try {
    const { payload } = await jwtVerify(belirtec.trim(), anahtarCozucu(ayar.takim), {
      algorithms: ["RS256"], // Access RS256 ile imzalar; `none` ve HMAC reddedilir.
      issuer: `https://${ayar.takim}`,
      audience: ayar.aud,
      // jose `exp` yoksa süre denetimini atlar; ömürsüz belirteç kabul edilmesin.
      requiredClaims: ["exp"],
      clockTolerance: 10,
    });
    eposta = payload.email;
  } catch (hata) {
    // Yalnız jose'un sabit hata kodu: belirteç, talepler ve e-posta asla yazılmaz.
    const kod = hata instanceof errors.JOSEError ? hata.code : "ERR_BILINMEYEN";
    return { tamam: false, neden: `belirtec_gecersiz:${kod}` };
  }

  if (typeof eposta !== "string" || eposta.trim().length === 0) return { tamam: false, neden: "eposta_yok" };
  if (eposta.trim().toLowerCase() !== ayar.sahip) return { tamam: false, neden: "eposta_uyusmuyor" };
  return { tamam: true };
}

/** Eşit uzunlukta özetler üzerinde sabit zamanlı karşılaştırma (uzunluk ve içerik zamanlama sızdırmaz). */
export async function sabitZamanliEsitMi(a: string, b: string): Promise<boolean> {
  const kodla = new TextEncoder();
  const [ozetA, ozetB] = await Promise.all([
    crypto.subtle.digest("SHA-256", kodla.encode(a)),
    crypto.subtle.digest("SHA-256", kodla.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(ozetA, ozetB);
}

/**
 * Geliştirme anahtarının kabul edilen en kısa uzunluğu (karakter). Daha kısa bir `GELISTIRME_API_ANAHTARI` SESSİZCE reddedilir:
 * kapı kapalı kalır (kısa/tahmin edilebilir anahtar `/mcp` üzerinde deneme-yanılmaya açıktır). `docs/kurulum.md` §A.10'daki
 * `secrets.token_urlsafe(48)` 64 karakter üretir.
 */
export const GELISTIRME_ANAHTARI_ASGARI_UZUNLUK = 32;

/**
 * Geliştirme Bearer yolu: yalnız `ORTAM` tam olarak `"gelistirme"` ve `GELISTIRME_API_ANAHTARI` en az
 * {@link GELISTIRME_ANAHTARI_ASGARI_UZUNLUK} karakterken, sunulan belirteç anahtara eşitse geçerlidir. Başka her durumda
 * (üretim, boş/kısa anahtar dahil) reddedilir.
 */
export async function gelistirmeAnahtariGecerliMi(env: Env, belirtec: string): Promise<boolean> {
  if (env.ORTAM !== "gelistirme") return false;
  const anahtar = env.GELISTIRME_API_ANAHTARI;
  if (typeof anahtar !== "string" || anahtar.length < GELISTIRME_ANAHTARI_ASGARI_UZUNLUK) return false;
  if (typeof belirtec !== "string" || belirtec.length === 0) return false;
  return sabitZamanliEsitMi(belirtec, anahtar);
}
