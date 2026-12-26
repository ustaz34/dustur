// Kimlik doğrulamasız OAuth uçlarında (`/oauth/register`, `/oauth/token`) IP başına hız sınırı (R3 I-1) — Workers çalışma zamanında (Miniflare), tamamen yerel.
//
// `wrangler.jsonc` `ratelimits` bağlaması (`OAUTH_HIZ_SINIRI`, 10 istek / 60 sn) Miniflare'de yerel çalışır; ek ücret, WAF kuralı ya da alan adı gerekmez (workers.dev'de WAF hız kuralı tanımlanamaz).
// IP, Cloudflare'in her istekte eklediği `cf-connecting-ip` başlığından okunur; başlık yoksa (yerel/test) istek sınırlanmaz — bu yüzden `iskelet.workers.test.ts` gibi başlıksız testler etkilenmez.

import { createExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";

import calisan, { hizSiniriAnahtari, oauthHizSiniri, type HizSiniriDurumu } from "../src/index";

const IP_A = "203.0.113.10";
const IP_B = "203.0.113.11";
const KAYIT_GOVDESI = JSON.stringify({ client_name: "Hız testi", redirect_uris: ["https://istemci.test/geri"], grant_types: ["authorization_code"], response_types: ["code"], token_endpoint_auth_method: "none" });

function istek(yol: string, ip: string | null, yontem = "POST"): Request {
  const basliklar: Record<string, string> = { "content-type": yol.endsWith("/token") ? "application/x-www-form-urlencoded" : "application/json" };
  if (ip !== null) basliklar["cf-connecting-ip"] = ip;
  return new Request(`https://hukuk.test${yol}`, { method: yontem, headers: basliklar, ...(yontem === "POST" ? { body: yol.endsWith("/token") ? "grant_type=authorization_code" : KAYIT_GOVDESI } : {}) });
}

const cagir = (i: Request, ortam: Record<string, unknown> = {}): Promise<Response> => calisan.fetch(i, { ...env, ...ortam } as typeof env, createExecutionContext());

afterEach(() => vi.restoreAllMocks());

describe("R3 I-1: OAuth kayıt ve belirteç uçlarında IP başına hız sınırı", () => {
  test("ayni_ipden_register_10_istekten_sonra_429_retry_after_ve_json_govde", async () => {
    const durumlar: number[] = [];
    for (let i = 0; i < 10; i++) durumlar.push((await cagir(istek("/oauth/register", IP_A))).status);
    expect(durumlar).toEqual(Array(10).fill(201)); // sınır dahilinde kayıtlar normal çalışır
    const red = await cagir(istek("/oauth/register", IP_A));
    expect(red.status).toBe(429);
    expect(red.headers.get("retry-after")).toBe("60");
    expect(red.headers.get("cache-control")).toBe("no-store");
    expect(red.headers.get("content-type")).toContain("application/json");
    expect(await red.json()).toEqual({ error: "rate_limited", error_description: "Çok fazla istek: bir dakika sonra yeniden deneyin" });
  });

  test("baska_ip_ve_baska_uc_ayri_sayaç: register dolunca ayni_ip token'a, baska_ip register'a hala girebilir", async () => {
    const IP_C = "203.0.113.20";
    for (let i = 0; i < 10; i++) await cagir(istek("/oauth/register", IP_C));
    expect((await cagir(istek("/oauth/register", IP_C))).status).toBe(429);
    // token ucu kendi sayacına sahiptir (geçersiz istek 400/401 olur, 429 DEĞİL)
    expect((await cagir(istek("/oauth/token", IP_C))).status).not.toBe(429);
    // başka IP etkilenmez
    expect((await cagir(istek("/oauth/register", IP_B))).status).toBe(201);
  });

  test("token_ucu_da_sinirlanir", async () => {
    const IP_D = "203.0.113.30";
    const durumlar: number[] = [];
    for (let i = 0; i < 12; i++) durumlar.push((await cagir(istek("/oauth/token", IP_D))).status);
    expect(durumlar.slice(0, 10).every((d) => d !== 429)).toBe(true);
    expect(durumlar.slice(10)).toEqual([429, 429]);
  });

  test("ip_basligi_yoksa_sinirlanmaz_ve_diger_yollar_hic_sayilmaz", async () => {
    // Başlıksız istek (yerel `wrangler dev`/test): atfedilecek IP yok → sınırlanmaz.
    for (let i = 0; i < 15; i++) expect((await cagir(istek("/oauth/register", null))).status).toBe(201);
    // Sınırlı olmayan yollar (keşif belgeleri, /mcp, /authorize) aynı IP için hiç sayılmaz ve 429 almaz.
    const IP_E = "203.0.113.40";
    for (let i = 0; i < 15; i++) expect((await cagir(istek("/.well-known/oauth-authorization-server", IP_E, "GET"))).status).toBe(200);
    expect((await cagir(istek("/mcp", IP_E))).status).toBe(401);
    // GET (ör. CORS ön kontrolü OPTIONS) kayıt/token yollarında sayılmaz.
    const IP_F = "203.0.113.50";
    for (let i = 0; i < 15; i++) expect((await cagir(istek("/oauth/register", IP_F, "OPTIONS"))).status).not.toBe(429);
    expect((await cagir(istek("/oauth/register", IP_F))).status).toBe(201);
  });

  test("sinirlayici_cokerse_istek_gecer_ve_yalniz_sabit_gunluk_satiri_yazilir (fail-open, ayrıntı yok)", async () => {
    const hatalar: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void hatalar.push(a.map(String).join(" ")));
    const bozuk = { limit: async () => Promise.reject(new Error("sinirlayici-ic-ayrinti-ip-203.0.113.9")) };
    const y = await cagir(istek("/oauth/register", IP_A), { OAUTH_HIZ_SINIRI: bozuk });
    expect(y.status).toBe(201);
    expect(hatalar).toEqual([JSON.stringify({ olay: "hiz_siniri_hatasi" })]); // IP, yol ve hata iletisi yazılmaz
  });

  test("sinirlayici_yalniz_ip_ve_yol_anahtariyla_cagrilir_sorgu_ya_da_govde_gonderilmez", async () => {
    const anahtarlar: string[] = [];
    const sahte = { limit: async ({ key }: { key: string }) => (anahtarlar.push(key), { success: true }) };
    await cagir(istek("/oauth/register", IP_A), { OAUTH_HIZ_SINIRI: sahte });
    await cagir(istek("/oauth/token?client_secret=gizli", IP_A), { OAUTH_HIZ_SINIRI: sahte });
    expect(anahtarlar).toEqual([`/oauth/register|${IP_A}`, `/oauth/token|${IP_A}`]);
  });
});

// --- yeniden inceleme 1, N-5: bağlama yokluğu, 429 CORS, IPv6 /64 -------------------------------------------------------------------------------------

describe("N-5: OAUTH_HIZ_SINIRI bağlaması yokluğu yayımlanan kapıda yapılandırma hatasıdır (sessiz geçmez)", () => {
  const BAGLAMA_YOK = JSON.stringify({ olay: "hiz_siniri_baglamasi_yok" });
  const durum = (): HizSiniriDurumu => ({ baglamaYokBildirildi: false });
  const hatalar = (): string[] => {
    const satirlar: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void satirlar.push(a.map(String).join(" ")));
    return satirlar;
  };

  test("baglama_yoksa_istek_gecer_ve_isolate_basina_TEK_seferlik_sabit_satir_yazilir", async () => {
    const satirlar = hatalar();
    const d = durum();
    const ortam = { OAUTH_HIZ_SINIRI: undefined };
    for (let i = 0; i < 3; i++) expect(await oauthHizSiniri(istek("/oauth/register", IP_A), ortam, d)).toBeNull(); // fail-open: sahibin girişi kilitlenmez
    expect(await oauthHizSiniri(istek("/oauth/token", IP_B), ortam, d)).toBeNull();
    expect(satirlar).toEqual([BAGLAMA_YOK]); // tek satır; IP, yol, ortam değerleri yazılmaz
  });

  test("ip_basligi_yokken (yerel/test) ya da baglama varken ya da sinirsiz yolda yazilmaz", async () => {
    const satirlar = hatalar();
    expect(await oauthHizSiniri(istek("/oauth/register", null), { OAUTH_HIZ_SINIRI: undefined }, durum())).toBeNull();
    expect(await oauthHizSiniri(istek("/oauth/register", IP_A), { OAUTH_HIZ_SINIRI: { limit: async () => ({ success: true }) } }, durum())).toBeNull();
    expect(await oauthHizSiniri(istek("/mcp", IP_A), { OAUTH_HIZ_SINIRI: undefined }, durum())).toBeNull(); // sınırlı yol değil
    expect(await oauthHizSiniri(istek("/oauth/register", IP_A, "GET"), { OAUTH_HIZ_SINIRI: undefined }, durum())).toBeNull(); // POST değil
    expect(satirlar).toEqual([]);
  });

  test("varsayilan_isolate_durumu_uzerinden_de_tek_seferdir (kapı girişi durum geçirmez); ORTAM=gelistirme yayınında da (§A.10 geçici kurulumu herkese açıktır)", async () => {
    const satirlar = hatalar();
    for (let i = 0; i < 3; i++) expect((await cagir(istek("/oauth/register", IP_C_N5), { ORTAM: "gelistirme", OAUTH_HIZ_SINIRI: undefined })).status).toBe(201); // istek geçer
    expect(satirlar).toEqual([BAGLAMA_YOK]); // üç istek, tek satır (bu dosyadaki başka hiçbir test varsayılan durumla IP'li + bağlamasız çağırmaz)
  });
});

const IP_C_N5 = "203.0.113.77";

describe("N-5: 429 yanıtı CORS başlıklarını taşır (tarayıcı tabanlı DCR istemcisi 429'u görebilsin)", () => {
  const doldur = async (ip: string, origin: string | null): Promise<Response> => {
    const sinirlayici = { limit: async () => ({ success: false }) };
    const i = istek("/oauth/register", ip);
    if (origin !== null) i.headers.set("origin", origin);
    return (await oauthHizSiniri(i, { OAUTH_HIZ_SINIRI: sinirlayici }, { baglamaYokBildirildi: true }))!;
  };

  test("origin_varsa_yansitilir_vary_ve_retry_after_acik_gosterilir", async () => {
    const y = await doldur(IP_A, "https://istemci.ornek.test");
    expect(y.status).toBe(429);
    expect(y.headers.get("access-control-allow-origin")).toBe("https://istemci.ornek.test");
    expect(y.headers.get("vary")).toBe("Origin");
    expect(y.headers.get("access-control-expose-headers")).toBe("Retry-After");
    expect(y.headers.get("retry-after")).toBe("60"); // mevcut başlıklar korunur
    expect(y.headers.get("cache-control")).toBe("no-store");
  });

  test("origin_yoksa_CORS_basligi_eklenmez", async () => {
    const y = await doldur(IP_A, null);
    expect(y.status).toBe(429);
    expect(y.headers.get("access-control-allow-origin")).toBeNull();
    expect(y.headers.get("vary")).toBeNull();
  });
});

describe("Access yapılandırılmamış kapıda hız sınırı kayıt denetiminden ÖNCE gelir", () => {
  const ACCESSSIZ = { ACCESS_TAKIM_ALANI: "", ACCESS_AUD: "", SAHIP_EPOSTA: "" };

  test("reddedilen kayitlar da sayilir: 10 x 403, sonra 429 (gercek baglama)", async () => {
    const IP_G = "203.0.113.60";
    const durumlar: number[] = [];
    for (let i = 0; i < 12; i++) durumlar.push((await cagir(istek("/oauth/register", IP_G), ACCESSSIZ)).status);
    expect(durumlar).toEqual([...Array(10).fill(403), 429, 429]);
  });

  test("sinir asilmissa yanit 429'dur ve Access'li kapidakiyle bire bir aynidir", async () => {
    const dolu = { OAUTH_HIZ_SINIRI: { limit: async () => ({ success: false }) } };
    const ozet = async (ortam: Record<string, unknown>) => {
      const i = istek("/oauth/register", IP_A);
      i.headers.set("origin", "https://istemci.ornek.test");
      const y = await cagir(i, { ...dolu, ...ortam });
      return { durum: y.status, basliklar: Object.fromEntries(y.headers), govde: await y.text() };
    };
    const accessli = await ozet({});
    expect(accessli.durum).toBe(429);
    expect(await ozet(ACCESSSIZ)).toEqual(accessli);
  });

  test.each<[string, string | null, unknown]>([
    ["sınırlayıcı çökerse", IP_A, { limit: async () => Promise.reject(new Error("ariza")) }],
    ["bağlama yoksa", IP_A, undefined],
    ["IP başlığı yoksa", null, { limit: async () => ({ success: false }) }],
  ])("%s yalniz sinir atlanir, kayit yine 403", async (_ad, ip, sinirlayici) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await cagir(istek("/oauth/register", ip), { ...ACCESSSIZ, OAUTH_HIZ_SINIRI: sinirlayici })).status).toBe(403);
  });
});

describe("N-5: IPv6 istemciler /64 öneki üzerinden sayılır (adres döndürerek sınırı aşma yolu kapalı)", () => {
  test.each([
    ["203.0.113.9", "203.0.113.9"],
    ["2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:db8:1:2::/64"],
    ["2001:DB8:1:2:0:0:0:1", "2001:db8:1:2::/64"], // büyük/küçük harf ve sıfır dolguları aynı öneke düşer
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["2001:0db8:0000:0000:ffff::7", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["::ffff:203.0.113.9", "203.0.113.9"], // IPv4'ün IPv6 gösterimi: IPv4 anahtarıyla aynı sayaç
    ["fe80::1%eth0", "fe80:0:0:0::/64"], // bölge kimliği atılır
  ])("anahtar(%s) = %s", (ip, beklenen) => {
    expect(hizSiniriAnahtari(ip)).toBe(beklenen);
  });

  test.each(["", "xyz", "1:2:3:4:5:6:7:8:9", "2001:db8::1::2", "12345::1", "g::1"])("cozulemeyen_adres_(%s)_oldugu_gibi_kalir_kapali_basarisiz_degil_ayri_sayac", (ip) => {
    expect(hizSiniriAnahtari(ip)).toBe(ip);
  });

  test("ayni_64_onekindeki_iki_adres_AYNI_sayaca_yazar_baska_onek_ayri", async () => {
    const anahtarlar: string[] = [];
    const sahte = { limit: async ({ key }: { key: string }) => (anahtarlar.push(key), { success: true }) };
    const ortam = { OAUTH_HIZ_SINIRI: sahte };
    const d: HizSiniriDurumu = { baglamaYokBildirildi: true };
    for (const ip of ["2001:db8:1:2::1", "2001:db8:1:2:dead:beef:0:9", "2001:db8:1:3::1"]) await oauthHizSiniri(istek("/oauth/register", ip), ortam, d);
    expect(anahtarlar).toEqual(["/oauth/register|2001:db8:1:2::/64", "/oauth/register|2001:db8:1:2::/64", "/oauth/register|2001:db8:1:3::/64"]);
  });
});
