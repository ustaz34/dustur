// Kapı iskeleti testleri (Task 11) — Workers çalışma zamanında (Miniflare), tamamen yerel.
//
// - Ağ yok: Access JWKS'i test anahtar çiftinden üretilir ve global `fetch` casusuyla sunulur.
//   Ana Worker testlerle aynı izolede koştuğundan casus onun dış çağrılarını da yakalar. Casus yalnız
//   `https://<ACCESS_TAKIM_ALANI>/cdn-cgi/access/certs` adresine yanıt verir; başka her adres hata fırlatır.
// - Sır yok: bağlamalar `vitest.config.ts` içindeki sahte değerlerdir.

import { createExecutionContext, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import { araclariKaydet } from "../src/araclar";
import { kurumKarariAra, kurumKarariGetir } from "../src/araclar/kurum-karari";
import { sahibiDogrula } from "../src/erisim";
import calisan, { HukukMCP, ISTEMCI_KAYIT_OMRU_SN, OAUTH_GOVDE_AZAMI_BAYT } from "../src/index";
import manifestler from "../src/uretilen/manifestler.json";
import { SUNUCU_YONERGESI, sunucuYonergesi } from "../src/yonerge";
import { LISTE_KURUMLARI } from "../src/kurumlar";
import { Zarf } from "../src/zarf";
import kaynakAktifDegilFixture from "../../contract/fixtures/zarf/gecerli_kaynak_aktif_degil.json";
import kaynakKapaliFixture from "../../contract/fixtures/zarf/gecerli_kaynak_kapali.json";

// --- sabitler ---------------------------------------------------------------------------

const KAYNAK = "https://hukuk.test/mcp";
const KID = "test-anahtar-1";
const SAHIP = "sahip@ornek.test";
const BASLIK = "Cf-Access-Jwt-Assertion";

const SERT_URL = `https://${env.ACCESS_TAKIM_ALANI}/cdn-cgi/access/certs`;
const ISSUER = `https://${env.ACCESS_TAKIM_ALANI}`;

type Json = any;

/** Araç listesi (tam, sıralı): Task 15'in 11 aracı + `kunye_dogrula` (Task 16) + `kaynak_saglik` (Task 17) + uyum katmanının `uyum_kontrol` ve `sema_tara` araçları + `hesapla` + `toplu_sorgu` + `karsi_tez_tara` + `yetenek_getir`. */
const ARAC_ADLARI = [
  "aym_ara",
  "aym_getir",
  "ceza_tutari",
  "hesapla",
  "ictihat_ara",
  "ictihat_getir",
  "karar_ara",
  "karar_getir",
  "karsi_tez_tara",
  "kaynak_saglik",
  "kunye_dogrula",
  "kurum_karari_ara",
  "kurum_karari_getir",
  "mevzuat_ara",
  "mevzuat_getir",
  "mevzuat_takip",
  "mevzuat_tarihce",
  "proje_takip",
  "resmi_gazete_ara",
  "resmi_veri",
  "sema_tara",
  "toplu_sorgu",
  "uyum_kontrol",
  "yetenek_getir",
];

// --- Access JWT üretimi ------------------------------------------------------------------

let dogruAnahtar: CryptoKeyPair;
let yabanciAnahtar: CryptoKeyPair;
let jwks: { keys: JWK[] };

beforeAll(async () => {
  dogruAnahtar = await generateKeyPair("RS256", { extractable: true });
  yabanciAnahtar = await generateKeyPair("RS256", { extractable: true });
  jwks = { keys: [{ ...(await exportJWK(dogruAnahtar.publicKey)), kid: KID, alg: "RS256", use: "sig" }] };
});

type JwtSecenekleri = {
  eposta?: string | null;
  aud?: string | string[];
  iss?: string;
  /** `null`: `exp` talebi hiç eklenmez. */
  bitis?: number | string | null;
  anahtar?: CryptoKey;
  kid?: string;
};

async function accessJwt(s: JwtSecenekleri = {}): Promise<string> {
  const talepler: Record<string, unknown> = { type: "app" };
  if (s.eposta !== null) talepler.email = s.eposta ?? SAHIP;
  const jwt = new SignJWT(talepler)
    .setProtectedHeader({ alg: "RS256", kid: s.kid ?? KID })
    .setIssuer(s.iss ?? ISSUER)
    .setAudience(s.aud ?? env.ACCESS_AUD)
    .setSubject("kullanici-1")
    .setIssuedAt();
  if (s.bitis !== null) jwt.setExpirationTime(s.bitis ?? "10m");
  return jwt.sign(s.anahtar ?? dogruAnahtar.privateKey);
}

// --- ağ yalıtımı -------------------------------------------------------------------------

let ucusanAdresler: string[];

beforeEach(() => {
  ucusanAdresler = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    const adres = typeof girdi === "string" ? girdi : girdi instanceof URL ? girdi.href : (girdi as Request).url;
    ucusanAdresler.push(adres);
    if (adres === SERT_URL) return Response.json(jwks);
    throw new Error(`Hermetik test: beklenmeyen ağ çağrısı (${new URL(adres).host})`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  // Hiçbir test, JWKS adresi dışında bir yere çıkmaya çalışmamış olmalı.
  expect(ucusanAdresler.filter((a) => a !== SERT_URL)).toEqual([]);
});

// --- MCP yardımcıları --------------------------------------------------------------------

async function mcp(
  govde: unknown,
  { token = env.GELISTIRME_API_ANAHTARI, oturum }: { token?: string | null; oturum?: string } = {},
): Promise<Response> {
  const basliklar: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (token !== null) basliklar.authorization = `Bearer ${token}`;
  if (oturum !== undefined) {
    basliklar["mcp-session-id"] = oturum;
    basliklar["mcp-protocol-version"] = LATEST_PROTOCOL_VERSION;
  }
  return exports.default.fetch(new Request(KAYNAK, { method: "POST", headers: basliklar, body: JSON.stringify(govde) }));
}

/** JSON ya da SSE gövdesinden `id` ile eşleşen JSON-RPC iletisini çıkarır. */
async function iletiOku(yanit: Response, id: number): Promise<Json> {
  const metin = await yanit.text();
  const tur = yanit.headers.get("content-type") ?? "";
  const iletiler: Json[] = tur.includes("text/event-stream")
    ? metin
        .split("\n")
        .filter((s) => s.startsWith("data:"))
        .map((s) => s.slice("data:".length).trim())
        .filter((s) => s.length > 0)
        .map((s) => JSON.parse(s))
    : [JSON.parse(metin)];
  const ileti = iletiler.find((i) => i.id === id);
  if (ileti === undefined) throw new Error(`yanıtta id=${id} iletisi yok: ${metin.slice(0, 300)}`);
  return ileti;
}

async function oturumAc(token?: string): Promise<{ oturum: string; baslangic: Json }> {
  const yanit = await mcp(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "iskelet-testi", version: "0.0.0" } },
    },
    { token },
  );
  expect(yanit.status).toBe(200);
  const oturum = yanit.headers.get("mcp-session-id");
  expect(oturum).toBeTruthy();
  const baslangic = await iletiOku(yanit, 1);
  const bildirim = await mcp({ jsonrpc: "2.0", method: "notifications/initialized" }, { token, oturum: oturum! });
  expect(bildirim.status).toBe(202);
  return { oturum: oturum!, baslangic };
}

let sonrakiId = 100;
async function aracListesi(oturum: string, token?: string): Promise<Json> {
  const id = ++sonrakiId;
  const yanit = await mcp({ jsonrpc: "2.0", id, method: "tools/list", params: {} }, { token, oturum });
  expect(yanit.status).toBe(200);
  return (await iletiOku(yanit, id)).result;
}

/** Aracı çağırır; araç sonucunu (`result`) döndürür. */
async function aracCagir(oturum: string, ad: string, argumanlar: Record<string, unknown>): Promise<Json> {
  const id = ++sonrakiId;
  const yanit = await mcp({ jsonrpc: "2.0", id, method: "tools/call", params: { name: ad, arguments: argumanlar } }, { oturum });
  expect(yanit.status).toBe(200);
  const ileti = await iletiOku(yanit, id);
  expect(ileti.error).toBeUndefined();
  return ileti.result;
}

/** Araç sonucundaki zarfı (JSON metin içeriği) çözer ve sözleşmeye karşı doğrular. */
function zarfOku(sonuc: Json): Json {
  expect(sonuc.isError ?? false).toBe(false);
  const zarf = JSON.parse(sonuc.content[0].text);
  expect(sonuc.content[0].type).toBe("text");
  expect(sonuc.structuredContent).toEqual(zarf);
  expect(Zarf.safeParse(zarf).success).toBe(true);
  return zarf;
}

// --- /authorize yardımcıları -------------------------------------------------------------

const YONLENDIRME = "https://istemci.test/geri";

function base64url(bayt: ArrayBuffer | Uint8Array): string {
  const b = bayt instanceof Uint8Array ? bayt : new Uint8Array(bayt);
  return btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function pkce(): Promise<{ dogrulayici: string; meydanOkuma: string }> {
  const dogrulayici = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dogrulayici));
  return { dogrulayici, meydanOkuma: base64url(ozet) };
}

async function istemciKaydet(ad = "Test İstemcisi"): Promise<string> {
  const yanit = await exports.default.fetch(
    new Request("https://hukuk.test/oauth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: ad,
        redirect_uris: [YONLENDIRME],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    }),
  );
  expect(yanit.status).toBe(201);
  return ((await yanit.json()) as Json).client_id;
}

function yetkiAdresi(istemciKimligi: string, meydanOkuma: string): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: istemciKimligi,
    redirect_uri: YONLENDIRME,
    code_challenge: meydanOkuma,
    code_challenge_method: "S256",
    state: "durum-1",
    resource: KAYNAK,
  });
  return `https://hukuk.test/authorize?${q}`;
}

function erisimli(jwt: string | null, ek: Record<string, string> = {}): Record<string, string> {
  return jwt === null ? ek : { [BASLIK]: jwt, ...ek };
}

/** İstemci kaydeder, onay ekranını açar. */
async function onayEkraniAc(ad?: string) {
  const istemci = await istemciKaydet(ad);
  const { dogrulayici, meydanOkuma } = await pkce();
  const yanit = await exports.default.fetch(new Request(yetkiAdresi(istemci, meydanOkuma), { headers: erisimli(await accessJwt()) }));
  const html = await yanit.text();
  const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1];
  const cerez = yanit.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { istemci, dogrulayici, yanit, html, handle, cerez };
}

async function onayGonder(handle: string, cerez: string, karar: "onayla" | "reddet", jwt: string | null): Promise<Response> {
  return exports.default.fetch(
    new Request("https://hukuk.test/authorize", {
      method: "POST",
      headers: erisimli(jwt, { "content-type": "application/x-www-form-urlencoded", cookie: cerez }),
      body: new URLSearchParams({ handle, karar }),
      redirect: "manual", // 302'yi izleme: istemcinin dönüş adresine gidilmez
    }),
  );
}

/** Ana Worker'ı verilen (değiştirilmiş) ortamla doğrudan çağırır. */
async function ortamla(degisiklik: Record<string, unknown>, istek: Request): Promise<Response> {
  return calisan.fetch(istek, { ...env, ...degisiklik } as typeof env, createExecutionContext());
}

// ========================================================================================
// MCP
// ========================================================================================

describe("MCP", () => {
  // Eski protokolle (`initialize`) bağlanan istemci yönergeyi Durable Object'in kurduğu sunucudan alır; yeni protokolün yolu `yeni-protokol.workers.test.ts`tedir.
  test("arşivi olmayan kurulumda eski protokolün yönergesi de konu araması önermez", async () => {
    const kapi = env.MCP_OBJECT.get(env.MCP_OBJECT.idFromName("streamable-http:arsivsiz-yonerge"));
    const [arsivli, arsivsiz] = await runInDurableObject(kapi, (_nesne: unknown, durum: DurableObjectState) =>
      [env, { ...env, ARSIV_SICAK: undefined }].map((ortam) => (new HukukMCP(durum as never, ortam as never).server.server as unknown as { _instructions: string })._instructions),
    );
    expect(arsivli).toBe(sunucuYonergesi(manifestler as never, true));
    expect(arsivsiz).toBe(sunucuYonergesi(manifestler as never, false));
    expect(arsivsiz).not.toBe(arsivli);
  });

  test("test_mcp_initialize_ve_araclar_listelenir", async () => {
    // Araçların tam listesi (11 + `kunye_dogrula` + `kaynak_saglik` + `uyum_kontrol` + `sema_tara` + `hesapla` + `toplu_sorgu` + `karsi_tez_tara`). Girdi şemaları `araclar.workers.test.ts`'te ve `contract/araclar.json`'da.
    const { oturum, baslangic } = await oturumAc();
    expect(baslangic.result.serverInfo.name).toBe("loop-hukuk"); // ad değişmez: kayıtlı bağlantılar ona bakar
    expect(baslangic.result.serverInfo.title).toBe("Düstur");
    expect(baslangic.result.capabilities.tools).toBeDefined();
    expect(baslangic.result.instructions).toBe(SUNUCU_YONERGESI); // ajan bu metni araçları yüklemeden görür (içeriği: yonerge.test.ts)

    const { tools } = await aracListesi(oturum);
    expect(tools.map((t: Json) => t.name).sort()).toEqual(ARAC_ADLARI);
    for (const arac of tools.filter((t: Json) => t.name.startsWith("kurum_karari_"))) {
      expect(arac.inputSchema.type).toBe("object");
      expect(arac.inputSchema.properties.kurum.type).toBe("string");
      expect(arac.inputSchema.required).toEqual(["kurum"]);
    }
  });

  test("test_belirtecsiz_mcp_istegi_401", async () => {
    const yanit = await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { token: null });
    expect(yanit.status).toBe(401);
  });

  test("test_gelistirmede_yanlis_anahtar_401", async () => {
    const yanit = await mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { token: "yanlis-anahtar" });
    expect(yanit.status).toBe(401);
  });
});

// ========================================================================================
// Geliştirme Bearer yolu
// ========================================================================================

describe("geliştirme anahtarı", () => {
  const baslat = (token: string = env.GELISTIRME_API_ANAHTARI!) =>
    new Request(KAYNAK, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "iskelet-testi", version: "0.0.0" } },
      }),
    });

  test("test_ortam_degistirme_yardimcisi_dogru_anahtarla_gelistirmede_gecer", async () => {
    // Olumlu kontrol: aşağıdaki ret testleri aynı yoldan geçer; bu test o yolun kendiliğinden 401 vermediğini gösterir.
    expect((await ortamla({}, baslat())).status).toBe(200);
    expect((await ortamla({ ORTAM: "gelistirme" }, baslat())).status).toBe(200);
  });

  test("test_uretimde_gelistirme_anahtari_reddedilir", async () => {
    // Anahtar doğru; ortam "uretim": 401 ya da 403. Oturum açılmadan reddedilir.
    const yanit = await ortamla({ ORTAM: "uretim" }, baslat());
    expect([401, 403]).toContain(yanit.status);
    expect(yanit.headers.get("mcp-session-id")).toBeNull();
  });

  test.each([["Uretim"], ["gelistirme "], ["GELISTIRME"], [""], ["development"]])(
    "test_gelistirme_disi_ortam_degeri_%j_anahtari_reddeder",
    async (ortam) => {
      const yanit = await ortamla({ ORTAM: ortam }, baslat());
      expect([401, 403]).toContain(yanit.status);
    },
  );

  test("test_gelistirme_anahtari_bos_ise_hicbir_belirtec_gecmez", async () => {
    expect([401, 403]).toContain((await ortamla({ GELISTIRME_API_ANAHTARI: "" }, baslat(""))).status);
    expect([401, 403]).toContain((await ortamla({ GELISTIRME_API_ANAHTARI: "" }, baslat())).status);
    expect([401, 403]).toContain((await ortamla({ GELISTIRME_API_ANAHTARI: undefined }, baslat())).status);
    expect([401, 403]).toContain((await ortamla({ GELISTIRME_API_ANAHTARI: "" }, baslat("yanlis"))).status);
  });

  test("test_gelistirme_anahtari_32_karakterden_kisaysa_dogru_sunulsa_da_reddedilir", async () => {
    // Kapıyı kapalı tutan yön: kısa anahtar sessizce kabul edilmez (docs/kurulum.md §A.10).
    const kisa = "k".repeat(31);
    expect([401, 403]).toContain((await ortamla({ GELISTIRME_API_ANAHTARI: kisa }, baslat(kisa))).status);
  });

  test("test_gelistirmede_anahtarin_oneki_ya_da_uzantisi_gecmez", async () => {
    const dogru = env.GELISTIRME_API_ANAHTARI!;
    for (const deneme of [dogru.slice(0, -1), `${dogru}x`, dogru.toUpperCase()]) {
      expect([401, 403], deneme).toContain((await ortamla({}, baslat(deneme))).status);
    }
  });

  test("test_gelistirmede_dogru_anahtar_kabul_edilir", async () => {
    const { oturum } = await oturumAc(env.GELISTIRME_API_ANAHTARI);
    expect((await aracListesi(oturum)).tools).toHaveLength(ARAC_ADLARI.length);
  });
});

// ========================================================================================
// Sahip doğrulaması (/authorize, Cloudflare Access)
// ========================================================================================

describe("/authorize sahip doğrulaması", () => {
  test("test_authorize_access_jwtsiz_403", async () => {
    const yanit = await exports.default.fetch(new Request("https://hukuk.test/authorize"));
    expect(yanit.status).toBe(403);
    // Gövde ayrıntı sızdırmaz.
    expect(await yanit.text()).not.toMatch(/jwt|aud|iss|eposta|e-posta|ornek\.test/i);
  });

  test("test_authorize_baska_eposta_403", async () => {
    const jwt = await accessJwt({ eposta: "baska@ornek.test" });
    const yanit = await exports.default.fetch(new Request("https://hukuk.test/authorize", { headers: erisimli(jwt) }));
    expect(yanit.status).toBe(403);
  });

  test("test_authorize_sahip_eposta_gecer", async () => {
    // Geçerli imza + doğru aud/iss + sahip e-postası → erişim kapısı geçilir ve onay ekranı gelir.
    const { yanit, html, handle } = await onayEkraniAc("Hukuk Ajanı");
    expect(yanit.status).toBe(200);
    expect(yanit.headers.get("content-type")).toMatch(/^text\/html/);
    expect(yanit.headers.get("cache-control")).toMatch(/no-store/);
    expect(html).toContain("Hukuk Ajanı");
    expect(html).toContain("istemci.test");
    expect(handle).toBeTruthy();
  });

  test("test_authorize_sahip_gecer_ama_gecersiz_oauth_istegi_400", async () => {
    const jwt = await accessJwt();
    const yanit = await exports.default.fetch(new Request("https://hukuk.test/authorize", { headers: erisimli(jwt) }));
    expect(yanit.status).toBe(400);
  });

  test("test_authorize_eposta_buyuk_kucuk_harf_ve_bosluk_duyarsiz", async () => {
    const istemci = await istemciKaydet();
    const { meydanOkuma } = await pkce();
    const jwt = await accessJwt({ eposta: "SAHIP@Ornek.TEST" });
    const adres = yetkiAdresi(istemci, meydanOkuma);
    const yanit = await ortamla({ SAHIP_EPOSTA: "  Sahip@ornek.test \n" }, new Request(adres, { headers: erisimli(jwt) }));
    expect(yanit.status).toBe(200);
  });

  test.each<[string, () => Promise<string | null>]>([
    ["imza_baska_anahtarla_atilmis", () => accessJwt({ anahtar: yabanciAnahtar.privateKey })],
    ["jwks_te_olmayan_kid", () => accessJwt({ kid: "bilinmeyen-kid" })],
    ["yanlis_aud", () => accessJwt({ aud: "baska-uygulamanin-aud-etiketi" })],
    ["aud_listesinde_yok", () => accessJwt({ aud: ["x-1", "x-2"] })],
    ["yanlis_iss", () => accessJwt({ iss: "https://baska-takim.access.invalid" })],
    ["suresi_dolmus", () => accessJwt({ bitis: Math.floor(Date.now() / 1000) - 3600 })],
    ["exp_talebi_yok_omursuz_belirtec", () => accessJwt({ bitis: null })],
    ["eposta_talebi_yok", () => accessJwt({ eposta: null })],
    ["bozuk_belirtec", async () => "bu.bir.jwt-degil"],
    ["bos_belirtec", async () => ""],
  ])("test_authorize_%s_403", async (_ad, uret) => {
    const jwt = await uret();
    const yanit = await exports.default.fetch(new Request("https://hukuk.test/authorize", { headers: erisimli(jwt) }));
    expect(yanit.status).toBe(403);
  });

  test("test_authorize_imzasiz_alg_none_403", async () => {
    const b64 = (o: unknown) => base64url(new TextEncoder().encode(JSON.stringify(o)));
    const jwt = `${b64({ alg: "none", typ: "JWT" })}.${b64({ email: SAHIP, aud: [env.ACCESS_AUD], iss: ISSUER, exp: 4102444800 })}.`;
    const yanit = await exports.default.fetch(new Request("https://hukuk.test/authorize", { headers: erisimli(jwt) }));
    expect(yanit.status).toBe(403);
  });

  test.each([["ACCESS_TAKIM_ALANI"], ["ACCESS_AUD"], ["SAHIP_EPOSTA"]])("test_authorize_%s_bos_ise_kapali_basarisiz_403", async (ad) => {
    const jwt = await accessJwt();
    for (const deger of ["", "   ", undefined]) {
      const yanit = await ortamla({ [ad]: deger }, new Request("https://hukuk.test/authorize", { headers: erisimli(jwt) }));
      expect(yanit.status).toBe(403);
    }
  });

  test("test_authorize_takim_alani_gecersiz_bicimliyse_403_ve_ag_cagrisi_yok", async () => {
    const jwt = await accessJwt();
    for (const takim of ["https://takim.access.invalid", "takim.access.invalid/yol", "takim.access.invalid:8443", "ta kim.invalid", "tek"]) {
      const yanit = await ortamla({ ACCESS_TAKIM_ALANI: takim }, new Request("https://hukuk.test/authorize", { headers: erisimli(jwt) }));
      expect(yanit.status).toBe(403);
    }
    expect(ucusanAdresler).toEqual([]);
  });

  test("test_authorize_post_access_jwtsiz_403", async () => {
    const yanit = await exports.default.fetch(
      new Request("https://hukuk.test/authorize", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ handle: "x", karar: "onayla" }),
      }),
    );
    expect(yanit.status).toBe(403);
  });

  test("test_onay_ekrani_istemci_adini_kacirir", async () => {
    const { html } = await onayEkraniAc('<script>alert("x")</script>');
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
  });

  test("test_oauth_akisi_onaydan_belirtece_ve_mcp_cagrisina", async () => {
    const { istemci, dogrulayici, handle, cerez } = await onayEkraniAc();
    expect(handle).toBeTruthy();

    // Onay yalnız Access'ten geçen sahipçe verilebilir.
    expect((await onayGonder(handle!, cerez, "onayla", null)).status).toBe(403);
    expect((await onayGonder(handle!, cerez, "onayla", await accessJwt({ eposta: "baska@ornek.test" }))).status).toBe(403);

    const onay = await onayGonder(handle!, cerez, "onayla", await accessJwt());
    expect(onay.status).toBe(302);
    const yonlendirme = new URL(onay.headers.get("location")!);
    expect(`${yonlendirme.origin}${yonlendirme.pathname}`).toBe(YONLENDIRME);
    expect(yonlendirme.searchParams.get("state")).toBe("durum-1");
    const kod = yonlendirme.searchParams.get("code");
    expect(kod).toBeTruthy();

    const belirtecYaniti = await exports.default.fetch(
      new Request("https://hukuk.test/oauth/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: kod!,
          redirect_uri: YONLENDIRME,
          client_id: istemci,
          code_verifier: dogrulayici,
          resource: KAYNAK,
        }),
      }),
    );
    expect(belirtecYaniti.status).toBe(200);
    const { access_token } = (await belirtecYaniti.json()) as Json;
    expect(access_token).toBeTruthy();

    const { oturum } = await oturumAc(access_token);
    const { tools } = await aracListesi(oturum, access_token);
    expect(tools.map((t: Json) => t.name).sort()).toEqual(ARAC_ADLARI);
  });

  test("test_onay_reddedilirse_istemciye_access_denied_doner", async () => {
    const { handle, cerez } = await onayEkraniAc();
    const yanit = await onayGonder(handle!, cerez, "reddet", await accessJwt());
    expect(yanit.status).toBe(302);
    const yonlendirme = new URL(yanit.headers.get("location")!);
    expect(yonlendirme.searchParams.get("error")).toBe("access_denied");
    expect(yonlendirme.searchParams.get("code")).toBeNull();
  });

  test("test_onay_ekrani_cerceveleme_basligi_ve_host_on_ekli_baglama_cerezi", async () => {
    const { yanit, html } = await onayEkraniAc();
    expect(yanit.status).toBe(200);
    // Çerçevelenemez: tıklama hırsızlığına karşı.
    expect(yanit.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    // R3 M-8: `form-action` BİLEREK yok. Onay formu /authorize'a POST eder ve OAuth akışı istemcinin `redirect_uri`'sine (harici adres) 302 ile döner; Chromium `form-action`'ı
    // form gönderiminin yönlendirmelerine de uygular, bu yüzden `form-action 'self'` akışı kırar. Çıkış, form eylemi sabit `/authorize` olduğundan (tüm değerler kaçışlı) kapalıdır.
    expect(yanit.headers.get("content-security-policy")).not.toContain("form-action");
    expect(html).toContain('<form method="post" action="/authorize">');
    // Tutamacı bu tarayıcıya bağlayan çerez: __Host- öneki Secure, Path=/ ve Domain'siz olmayı zorunlu kılar.
    const cerezler = yanit.headers.getSetCookie();
    const baglama = cerezler.filter((c) => c.startsWith("__Host-"));
    expect(baglama).toHaveLength(1);
    expect(baglama[0]).toMatch(/;\s*Secure/i);
    expect(baglama[0]).toMatch(/;\s*Path=\//i);
    expect(baglama[0]).not.toMatch(/;\s*Domain=/i);
  });

  test("test_onay_cerezsiz_ya_da_yabanci_cerezle_400_ve_kod_yok", async () => {
    const a = await onayEkraniAc();
    const b = await onayEkraniAc();
    expect(a.cerez).not.toBe("");
    expect(b.cerez).not.toBe(a.cerez);
    const bozukCerez = `${a.cerez.split("=")[0]}=bozuk-deger`;

    const denemeler: [string, string][] = [
      ["cerezsiz", ""],
      ["baska_onay_ekraninin_cerezi", b.cerez],
      ["bozuk_cerez", bozukCerez],
    ];
    for (const karar of ["onayla", "reddet"] as const) {
      for (const [ad, cerez] of denemeler) {
        // Access JWT'si ve tutamaç geçerli; yalnız tarayıcı bağı yok ya da yanlış.
        const yanit = await onayGonder(a.handle!, cerez, karar, await accessJwt());
        expect(yanit.status, `${karar}/${ad}`).toBe(400);
        expect(yanit.headers.get("location") ?? "", `${karar}/${ad}`).not.toMatch(/code=/);
        expect(await yanit.text(), `${karar}/${ad}`).not.toMatch(/code=/);
      }
    }

    // Olumlu kontrol: aynı yardımcılar doğru çerezle onay verir; ret yolları yardımcıdan değil bağdan kaynaklanıyordu.
    const c = await onayEkraniAc();
    expect((await onayGonder(c.handle!, c.cerez, "onayla", await accessJwt())).status).toBe(302);
  });

  test("test_onay_tutamaci_tek_kullanimlik", async () => {
    const { handle, cerez } = await onayEkraniAc();
    expect((await onayGonder(handle!, cerez, "onayla", await accessJwt())).status).toBe(302);
    expect((await onayGonder(handle!, cerez, "onayla", await accessJwt())).status).toBe(400);
  });

  test("test_dinamik_istemci_kaydi_90_gunde_silinir", async () => {
    const istemci = await istemciKaydet();
    const { keys } = await env.OAUTH_KV.list({ prefix: `client:${istemci}` });
    expect(keys).toHaveLength(1);
    const kalanSn = keys[0].expiration! - Date.now() / 1000;
    const doksanGunSn = 90 * 24 * 60 * 60;
    expect(ISTEMCI_KAYIT_OMRU_SN).toBe(doksanGunSn);
    expect(kalanSn).toBeGreaterThan(doksanGunSn - 300);
    expect(kalanSn).toBeLessThanOrEqual(doksanGunSn + 5);
  });

  test("test_authorize_disindaki_yollar_404", async () => {
    const yanit = await exports.default.fetch(new Request("https://hukuk.test/baska"));
    expect(yanit.status).toBe(404);
  });
});

// ========================================================================================
// İstemci kaydı (/oauth/register): Access yapılandırılmadan kapalı
// ========================================================================================

describe("/oauth/register: Access yapılandırılmamışken kapalı", () => {
  // Canlı gözlem: Access'siz geçici kurulumda (docs/kurulum.md §A.10) `/authorize` herkese 403 verirken kayıt ucu açıktı: hiçbir işe yaramayan her kayıt KV'ye 90 günlük bir yazımdı.
  const ORIGIN = "https://istemci.ornek.test";
  const kayit = (ek: Record<string, string> = {}, yontem = "POST"): Request =>
    new Request("https://hukuk.test/oauth/register", {
      method: yontem,
      headers: { "content-type": "application/json", ...ek },
      ...(yontem === "POST"
        ? { body: JSON.stringify({ client_name: "Kayıt testi", redirect_uris: [YONLENDIRME], grant_types: ["authorization_code"], response_types: ["code"], token_endpoint_auth_method: "none" }) }
        : {}),
    });

  /** Her yöntem çağrısını kaydeden KV: ret, KV'ye hiç dokunmadan verilmeli. */
  function sayanKv(): { kv: KVNamespace; cagrilar: string[] } {
    const cagrilar: string[] = [];
    const kv = new Proxy(env.OAUTH_KV, {
      get(hedef, ad) {
        const deger = Reflect.get(hedef, ad) as unknown;
        if (typeof deger !== "function") return deger;
        return (...a: unknown[]) => {
          cagrilar.push(String(ad));
          return (deger as (...b: unknown[]) => unknown).apply(hedef, a);
        };
      },
    });
    return { kv, cagrilar };
  }

  const KAPALI_AYARLAR: Array<[string, Record<string, unknown>]> = [
    ...["ACCESS_TAKIM_ALANI", "ACCESS_AUD", "SAHIP_EPOSTA"].flatMap((ad): Array<[string, Record<string, unknown>]> => [
      [`${ad} boş`, { [ad]: "" }],
      [`${ad} yalnız boşluk`, { [ad]: "   " }],
      [`${ad} tanımsız`, { [ad]: undefined }],
    ]),
    ["üçü de boş (geçici kurulum)", { ACCESS_TAKIM_ALANI: "", ACCESS_AUD: "", SAHIP_EPOSTA: "" }],
    ["takım alanı şemalı", { ACCESS_TAKIM_ALANI: "https://takim.access.invalid" }],
    ["takım alanı yollu", { ACCESS_TAKIM_ALANI: "takim.access.invalid/yol" }],
    ["takım alanı tek etiket", { ACCESS_TAKIM_ALANI: "tek" }],
  ];
  const ACIK_AYARLAR: Array<[string, Record<string, unknown>]> = [
    ["yapılandırılmış", {}],
    ["büyük harf ve boşluk", { ACCESS_TAKIM_ALANI: "  Takim.Access.INVALID \n", ACCESS_AUD: ` ${env.ACCESS_AUD} `, SAHIP_EPOSTA: " Sahip@Ornek.TEST " }],
  ];

  test.each(KAPALI_AYARLAR)("%s: 403 JSON, ne yapılacağını söyler, KV'ye hiç dokunmaz", async (_ad, ayar) => {
    const { kv, cagrilar } = sayanKv();
    const yanit = await ortamla({ ...ayar, OAUTH_KV: kv }, kayit());
    expect(yanit.status).toBe(403);
    expect(yanit.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(yanit.headers.get("cache-control")).toBe("no-store");
    expect(yanit.headers.get("retry-after")).toBeNull(); // beklemekle açılmaz: yeniden deneme önerilmez
    const govde = (await yanit.json()) as Json;
    expect(Object.keys(govde).sort()).toEqual(["error", "error_description"]);
    expect(govde.error).toBe("access_denied");
    expect(govde.error_description).toMatch(/^İstemci kaydı kapalı: .*Cloudflare Access.* yapılandırılmamış\. .*docs\/kurulum\.md §A\.7.*yeniden yayımla.*§A\.10.*anahtarla bağlanır\.$/);
    expect(cagrilar).toEqual([]);
  });

  // İki uç da girişsizdir. Kayıt KV'de 90 gün kalır: sınır olmasaydı tek istek 1 MiB'a kadar yer tutardı. Belirteç isteğini kütüphane, istemciyi tanımadan bütünüyle belleğe okur.
  describe("gövde sınırı", () => {
    const boyda = (bayt: number): string => {
      const bos = JSON.stringify({ client_name: "", redirect_uris: [YONLENDIRME], token_endpoint_auth_method: "none" });
      return bos.replace('"client_name":""', `"client_name":"${"a".repeat(bayt - bos.length)}"`);
    };
    const govdeli = (body: BodyInit, ek: Record<string, string> = {}, uc = "register"): Request =>
      new Request(`https://hukuk.test/oauth/${uc}`, { method: "POST", headers: { "content-type": uc === "token" ? "application/x-www-form-urlencoded" : "application/json", ...ek }, body });

    test("sınırdaki kayıt geçer; bir bayt fazlası ve 100 KB 413 alır, KV'ye hiç dokunulmaz", async () => {
      expect(OAUTH_GOVDE_AZAMI_BAYT).toBe(16 * 1024);
      expect((await ortamla({}, govdeli(boyda(OAUTH_GOVDE_AZAMI_BAYT)))).status).toBe(201);
      for (const bayt of [OAUTH_GOVDE_AZAMI_BAYT + 1, 100_000]) {
        const { kv, cagrilar } = sayanKv();
        const yanit = await ortamla({ OAUTH_KV: kv }, govdeli(boyda(bayt), { origin: ORIGIN }));
        expect(yanit.status, String(bayt)).toBe(413);
        expect(await yanit.json()).toEqual({ error: "invalid_request", error_description: expect.stringContaining("16 KiB") });
        expect(yanit.headers.get("access-control-allow-origin")).toBe(ORIGIN);
        expect(cagrilar).toEqual([]);
      }
    });

    test("boyu bildirilmeyen gövde okunurken sayılır: sınırdan sonrası okunmaz", async () => {
      const { kv, cagrilar } = sayanKv();
      let verilen = 0;
      const akis = new ReadableStream<Uint8Array>({
        pull(d) {
          verilen += 4096;
          if (verilen > 1_000_000) d.close();
          else d.enqueue(new Uint8Array(4096).fill(0x61));
        },
      });
      const istek = govdeli(akis);
      expect(istek.headers.get("content-length")).toBeNull();
      expect((await ortamla({ OAUTH_KV: kv }, istek)).status).toBe(413);
      expect(verilen).toBeLessThan(64 * 1024);
      expect(cagrilar).toEqual([]);
    });

    test("belirteç isteği de sınırlıdır: sınırdaki istek kütüphaneye gider, bir bayt fazlası 413 alır", async () => {
      const belirtec = (bayt: number): string => "grant_type=authorization_code&code=".padEnd(bayt, "a");
      const sigan = await ortamla({}, govdeli(belirtec(OAUTH_GOVDE_AZAMI_BAYT), {}, "token"));
      expect([sigan.status, ((await sigan.json()) as Json).error]).toEqual([401, "invalid_client"]);
      const { kv, cagrilar } = sayanKv();
      const yanit = await ortamla({ OAUTH_KV: kv }, govdeli(belirtec(OAUTH_GOVDE_AZAMI_BAYT + 1), { origin: ORIGIN }, "token"));
      expect(yanit.status).toBe(413);
      expect(await yanit.json()).toEqual({ error: "invalid_request", error_description: expect.stringContaining("16 KiB") });
      expect(yanit.headers.get("access-control-allow-origin")).toBe(ORIGIN);
      expect(cagrilar).toEqual([]);
    });

    test.each([["register"], ["token"]])("%s: yarıda kopan gövde istisna olmaz, 400 invalid_request döner", async (uc) => {
      const { kv, cagrilar } = sayanKv();
      const kopan = new ReadableStream<Uint8Array>({
        start: (d) => d.enqueue(new TextEncoder().encode('{"client_name":')),
        pull: (d) => d.error(new Error("bağlantı koptu")),
      });
      const yanit = await ortamla({ OAUTH_KV: kv }, govdeli(kopan, {}, uc));
      expect([yanit.status, ((await yanit.json()) as Json).error]).toEqual([400, "invalid_request"]);
      expect(cagrilar).toEqual([]);
    });

    test("kapalı kayıt ucu büyük gövdeye de 403 verir", async () => {
      expect((await ortamla({ ACCESS_AUD: "" }, govdeli(boyda(100_000)))).status).toBe(403);
    });
  });

  test("ret metni hangi ayarın eksik olduğunu ve ayar değerlerini söylemez (her durumda aynı gövde)", async () => {
    const govdeler = new Set<string>();
    for (const [, ayar] of KAPALI_AYARLAR) govdeler.add(await (await ortamla(ayar, kayit())).text());
    expect(govdeler.size).toBe(1);
    expect([...govdeler][0]).not.toMatch(/ACCESS_(?:TAKIM|AUD)|SAHIP_EPOSTA|e-?posta|ornek\.test|takim\.access/i);
  });

  test("olumlu kontrol: sayan KV, yapılandırılmış kapıda kaydın yazımını görür", async () => {
    const { kv, cagrilar } = sayanKv();
    expect((await ortamla({ OAUTH_KV: kv }, kayit())).status).toBe(201);
    expect(cagrilar).toContain("put");
  });

  test.each([["gelistirme"], ["uretim"]])("ORTAM=%s ölçütü değiştirmez: Access yoksa 403, varsa 201", async (ortam) => {
    expect((await ortamla({ ORTAM: ortam, ACCESS_AUD: "" }, kayit())).status).toBe(403);
    expect((await ortamla({ ORTAM: ortam }, kayit())).status).toBe(201);
  });

  test("ölçüt sahip doğrulamasınınkiyle aynı: kayıt, ancak `sahibiDogrula` ayar hatası vermiyorsa açık", async () => {
    for (const [ad, ayar] of [...KAPALI_AYARLAR, ...ACIK_AYARLAR]) {
      const sahip = await sahibiDogrula(new Request("https://hukuk.test/authorize"), { ...env, ...ayar } as typeof env); // belirteçsiz: ayar tamsa neden `baslik_yok`
      const ayarHatasi = !sahip.tamam && /^ayar_/.test(sahip.neden);
      expect(sahip, ad).toEqual({ tamam: false, neden: ayarHatasi ? expect.stringMatching(/^ayar_(?:eksik|gecersiz)$/) : "baslik_yok" });
      expect((await ortamla(ayar, kayit())).status, ad).toBe(ayarHatasi ? 403 : 201);
    }
    for (const [ad, ayar] of ACIK_AYARLAR) expect((await ortamla(ayar, kayit())).status, ad).toBe(201);
  });

  test("Origin varsa 429'daki CORS başlıkları, yoksa hiçbiri", async () => {
    const ayar = { ACCESS_TAKIM_ALANI: "" };
    const kaynakli = await ortamla(ayar, kayit({ origin: ORIGIN }));
    expect(kaynakli.status).toBe(403);
    // Politika tek yerden: 429 ile başlık başlık aynı (gövde ve `retry-after` dışında).
    const sinirli = await ortamla({ OAUTH_HIZ_SINIRI: { limit: async () => ({ success: false }) } }, kayit({ origin: ORIGIN, "cf-connecting-ip": "203.0.113.200" }));
    expect(sinirli.status).toBe(429);
    const basliklar = (y: Response) => Object.fromEntries([...y.headers].filter(([ad]) => ad !== "retry-after"));
    expect(basliklar(kaynakli)).toEqual(basliklar(sinirli));
    expect(kaynakli.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(kaynakli.headers.get("vary")).toBe("Origin");

    const kaynaksiz = await ortamla(ayar, kayit());
    expect(kaynaksiz.headers.get("access-control-allow-origin")).toBeNull();
    expect(kaynaksiz.headers.get("vary")).toBeNull();
  });

  test("POST kayıt dışındaki her şey Access'li kapıyla aynı: OPTIONS, GET, keşif belgeleri, /oauth/token", async () => {
    const kapali = { ACCESS_TAKIM_ALANI: "", ACCESS_AUD: "", SAHIP_EPOSTA: "" };
    const belirtecIstegi = () =>
      new Request("https://hukuk.test/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=authorization_code" });
    const istekler: Array<[string, number | null, () => Request]> = [
      ["OPTIONS kayıt", 204, () => kayit({ origin: ORIGIN, "access-control-request-method": "POST" }, "OPTIONS")],
      ["GET kayıt", 405, () => kayit({}, "GET")],
      ["yetki sunucusu belgesi", 200, () => new Request("https://hukuk.test/.well-known/oauth-authorization-server")],
      ["kaynak belgesi", 200, () => new Request("https://hukuk.test/.well-known/oauth-protected-resource/mcp")],
      ["belirteç ucu", null, belirtecIstegi],
    ];
    const ozet = async (y: Response) => ({ durum: y.status, basliklar: Object.fromEntries(y.headers), govde: await y.text() });
    for (const [ad, durum, uret] of istekler) {
      const acik = await ozet(await ortamla({}, uret()));
      expect(await ozet(await ortamla(kapali, uret())), ad).toEqual(acik);
      if (durum !== null) expect(acik.durum, ad).toBe(durum);
      else expect(acik.durum, ad).not.toBe(403);
    }
  });

  test("geliştirme anahtarıyla /mcp, Access'siz kapıda da çalışır (kayıt gerekmez)", async () => {
    const yanit = await ortamla(
      { ACCESS_TAKIM_ALANI: "", ACCESS_AUD: "", SAHIP_EPOSTA: "" },
      new Request(KAYNAK, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${env.GELISTIRME_API_ANAHTARI}` },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "iskelet-testi", version: "0.0.0" } },
        }),
      }),
    );
    expect(yanit.status).toBe(200);
    expect(yanit.headers.get("mcp-session-id")).toBeTruthy();
  });
});

// ========================================================================================
// kurum_karari_ara / kurum_karari_getir
// ========================================================================================

describe("kurum kararı araçları", () => {
  const KAPALI = manifestler.kapali;

  test("test_kurum_karari_gib_izin_bekliyor_ve_kaynak_kapali", async () => {
    const { oturum } = await oturumAc();
    for (const [ad, girdi] of [
      ["kurum_karari_ara", { kurum: "gib", sorgu: "özelge" }],
      ["kurum_karari_getir", { kurum: "gib", karar_id: "2024/123" }],
    ] as const) {
      const zarf = zarfOku(await aracCagir(oturum, ad, girdi));
      expect(zarf.durum).toBe("kaynak_erisilemedi");
      expect(zarf.sebep).toBe("izin_bekliyor");
      expect(zarf.kapsam_notu).toBe("kaynak_kapali");
      expect(zarf.sonuclar).toEqual([]);
      expect(zarf.belgeler).toEqual([]);
      expect(zarf.toplam).toBeNull();
      expect(zarf.kaynak).toBe("gib");
      expect(zarf.kaynaklar_durumu).toEqual([{ kaynak: "gib", durum: "erisilemedi", sebep: "izin_bekliyor", toplam: null }]);
      expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
      expect(zarf.sorgu).toEqual(girdi);
      // Kaynağın adı, gerekçesi ve resmî sayfası yalnız şemanın izin verdiği yerde (`sorgu_yorumu.notlar`) taşınır.
      const notlar = zarf.sorgu_yorumu.notlar.join("\n");
      expect(notlar).toContain("GİB özelgeler");
      expect(notlar).toContain("robots Disallow: / (ölçüldü)");
      expect(notlar).toContain("https://www.gib.gov.tr");
      // `null` kapsam dışında hiçbir ek anahtar yok: zarfın tüm anahtarları sözleşmenin anahtarlarıdır.
      expect(Object.keys(zarf).sort()).toEqual(Object.keys(Zarf.parse(zarf)).sort());
    }
  });

  // İki ayrı test: KVKK kovası 1 istek / 5 sn'dir (gerçek bekçi başarısız çağrıdan sonra da aralığı korur ve bekçi durumu dosya boyunca yaşar).
  test.each([
    ["kurum_karari_ara", { kurum: "kvkk" }],
    ["kurum_karari_getir", { kurum: "kvkk", karar_id: "tr://kurul/kvkk/2024-2196" }],
  ] as const)("test_kurum_karari_kvkk_baglandi_kopru_baglamasi_yoksa_acik_hata_duz_fetch_yok %s", async (ad, girdi) => {
    // KVKK (Görev 7) artık bağlı ve aktiftir: araç gerçek bekçi → kaynak çağırıcısı yolundan gider. Test ortamında `TLS_KOPRUSU` servis bağlaması YOKTUR; `egress: kap` kaynak
    // sessizce düz `fetch`'e DÜŞMEZ (kvkk.gov.tr'ye giden hiçbir istek yok): `ayristirma` zarfa yansır (`ayrinti.kvkk` notu). (Bağlama `wrangler.jsonc`'ye eklenince canlıda çalışır.)
    const { oturum } = await oturumAc();
    const zarf = zarfOku(await aracCagir(oturum, ad, girdi));
    expect(zarf.durum, ad).toBe("kaynak_erisilemedi");
    expect(zarf.sebep, ad).toBe("ayristirma");
    expect(zarf.kapsam_notu).toBeNull();
    expect(zarf.sonuclar).toEqual([]);
    expect(zarf.belgeler).toEqual([]);
    expect(zarf.kaynak).toBe("kvkk");
    expect(zarf.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "erisilemedi", sebep: "ayristirma", toplam: null }]);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    // Test ortamında `UA_ILETISIM` da yoktur: kaynak çağırıcısı ya UA yapılandırmasında (`yapilandirma`) ya da köprü bağlamasında (`kopru_yok`) durur; ikisi de istek ÇIKMADAN açık hatadır
    // (`kopru_yok` tek başına, UA verilince: `kaynak/adaptorler/kvkk.test.ts` "kopru_baglamasi_yoksa_acik_hata_duz_fetch_yok").
    expect(zarf.sorgu_yorumu.notlar.some((n: string) => /^ayrinti\.kvkk: (?:kopru_yok|yapilandirma)$/.test(n))).toBe(true);
  }, 15_000); // bekçi durumu test dosyası boyunca yaşar: ikinci KVKK çağrısı ilkinden sonra 5 sn bekler

  test("test_kurum_karari_zarfi_sozlesme_fixturelariyla_birebir_ayni", async () => {
    // contract/fixtures/zarf/gecerli_kaynak_kapali.json ve gecerli_kaynak_aktif_degil.json araç çıktısından üretilmiştir;
    // TS ve Python eşlik testleri bunları şemaya karşı doğrular. Bu test, araç çıktısı kayarsa fixture'ların eskimesini engeller.
    // Yalnız `olcum_zamani` (anlık) karşılaştırma dışıdır.
    // `kaynak_aktif_degil` örneği KVKK'nın `aktif` olmayan durumuyla üretilir (KVKK Görev 7'de aktif oldu): gerçek paket DEĞİŞMEZ, derin kopyada durum `olculecek` yapılır.
    const kvkkPasif = structuredClone(manifestler) as typeof manifestler;
    // Öbür kurumlar da kapatılır: açık olanları «bağlı kurumlar» notu sayar, örnek her yeni kurumda eskirdi (notun kendisi: `kurum-liste.test.ts`).
    for (const kurum of ["kvkk", ...LISTE_KURUMLARI]) (kvkkPasif.kaynaklar as unknown as Record<string, { durum: string }>)[kurum]!.durum = "olculecek";
    for (const [girdi, fixture, kullanilan] of [
      [{ kurum: "gib", sorgu: "özelge" }, kaynakKapaliFixture, manifestler],
      [{ kurum: "kvkk", sorgu: "açık rıza" }, kaynakAktifDegilFixture, kvkkPasif],
    ] as const) {
      const zarf = (await kurumKarariAra(girdi, { env, manifestler: kullanilan })).structuredContent as Json;
      expect({ ...zarf, olcum_zamani: fixture.olcum_zamani }).toEqual(fixture);
      expect(Zarf.safeParse(fixture).success).toBe(true);
      // Zaman damgasının kendisi de sözleşmeye uyar ve +03:00'dır.
      expect(Zarf.safeParse(zarf).success).toBe(true);
      expect(zarf.olcum_zamani).toMatch(/\+03:00$/);
    }
  });

  test("test_kurum_karari_manifestteki_her_kapali_kaynak_kendi_sebebiyle_doner", async () => {
    const { oturum } = await oturumAc();
    expect(KAPALI.length).toBeGreaterThan(0);
    for (const kayit of KAPALI) {
      const zarf = zarfOku(await aracCagir(oturum, "kurum_karari_ara", { kurum: kayit.kimlik }));
      expect(zarf.sebep, kayit.kimlik).toBe(kayit.sebep);
      expect(zarf.kapsam_notu, kayit.kimlik).toBe("kaynak_kapali");
      expect(zarf.kaynak).toBe(kayit.kimlik);
      // Notlar yalnız manifestte değeri olan alanlardan kurulur; `null` kaydın yerine metin yazılmaz.
      const notlar: string[] = zarf.sorgu_yorumu.notlar;
      expect(notlar.some((n) => n.startsWith("kaynak_adi: ")), kayit.kimlik).toBe(typeof kayit.ad === "string" && kayit.ad.length > 0);
      expect(notlar.some((n) => n.startsWith("resmi_sayfa: ")), kayit.kimlik).toBe(
        typeof kayit.resmi_sayfa === "string" && kayit.resmi_sayfa.length > 0,
      );
      expect(notlar.join("\n"), kayit.kimlik).not.toMatch(/\bnull\b|\bundefined\b/);
    }
  });

  test("test_kurum_karari_eslesme_tam_ve_buyuk_kucuk_harf_duyarli", async () => {
    const { oturum } = await oturumAc();
    for (const kurum of ["gi", "gib2", "__proto__", "constructor"]) {
      // Hiç tanınmayan ad kaynak sorunu değil, girdi hatasıdır (2.15).
      const sonuc = await aracCagir(oturum, "kurum_karari_ara", { kurum });
      expect(sonuc.isError, kurum).toBe(true);
      expect(sonuc.content[0].text, kurum).toMatch(/kurum: tanınmayan ad; .*kvkk/);
    }
    // Tur 31: harf farkı ve kenar boşluğu kapalı kaynağı yine bulur.
    for (const kurum of ["GIB", "Gib", "gib ", " gib"]) {
      const zarf = zarfOku(await aracCagir(oturum, "kurum_karari_ara", { kurum }));
      expect([zarf.kaynak, zarf.kapsam_notu, zarf.sorgu.kurum], kurum).toEqual(["gib", "kaynak_kapali", kurum]);
    }
  });

  test("test_kurum_karari_gecersiz_girdi_arac_hatasi_doner_istisna_firlatmaz", async () => {
    const { oturum } = await oturumAc();
    const gecersizler: Record<string, unknown>[] = [
      {},
      { kurum: "" },
      { kurum: "   " },
      { kurum: 5 },
      { kurum: "k".repeat(65) },
      { kurum: "gib", sorgu: "s".repeat(501) },
      { kurum: "gib", sayfa: 0 },
      { kurum: "gib", sayfa: 1.5 },
      { kurum: "gib", sayfa_boyutu: 1000 },
      { kurum: "gib", tarih_baslangic: "2024-13-40" },
    ];
    for (const girdi of gecersizler) {
      const sonuc = await aracCagir(oturum, "kurum_karari_ara", girdi);
      expect(sonuc.isError, JSON.stringify(girdi)).toBe(true);
      expect(sonuc.content[0].type).toBe("text");
    }
    const getirGecersiz = await aracCagir(oturum, "kurum_karari_getir", { kurum: "gib", karar_id: "k".repeat(257) });
    expect(getirGecersiz.isError).toBe(true);
  });

  describe("araç işlevi doğrudan (MCP katmanından bağımsız doğrulama)", () => {
    const baglam = { env, manifestler };

    test("test_gecersiz_girdi_isError_sonucu_doner", async () => {
      const gecersizler: unknown[] = [
        undefined,
        null,
        "gib",
        [],
        {},
        { kurum: "" },
        { kurum: "   " },
        { kurum: 5 },
        { kurum: "k".repeat(65) },
        { kurum: "gib", sorgu: "s".repeat(501) },
        { kurum: "gib", sorgu: 5 },
        { kurum: "gib", sayfa: 0 },
        { kurum: "gib", sayfa: "bir" },
        { kurum: "gib", sayfa_boyutu: 51 },
        { kurum: "gib", tarih_baslangic: "2024-02-30" },
        { kurum: "gib", tarih_bitis: "dün" },
        { kurum: "gib", bilinmeyen_anahtar: 1 },
      ];
      for (const girdi of gecersizler) {
        for (const islev of [kurumKarariAra, kurumKarariGetir]) {
          const sonuc = await islev(girdi, baglam);
          expect(sonuc.isError, JSON.stringify(girdi)).toBe(true);
          expect(sonuc.content[0]).toMatchObject({ type: "text" });
          expect(sonuc.structuredContent).toBeUndefined();
        }
      }
    });

    test("test_gecerli_girdi_sinirlarda_kabul_edilir", async () => {
      const sonuc = await kurumKarariAra(
        { kurum: "gib", sorgu: "s".repeat(500), sayfa: 1, sayfa_boyutu: 50, tarih_baslangic: "2024-02-29", tarih_bitis: "2024-12-31" },
        baglam,
      );
      expect(sonuc.isError).toBeUndefined();
      expect(Zarf.safeParse(sonuc.structuredContent).success).toBe(true);
    });

    test("test_sorgu_zarfa_oldugu_gibi_girer", async () => {
      const girdi = { kurum: "gib", sorgu: "özelge", sayfa: 2 };
      const sonuc = await kurumKarariAra(girdi, baglam);
      expect((sonuc.structuredContent as Json).sorgu).toEqual(girdi);
    });

    test("test_manifestte_bozuk_sebep_arac_hatasi_olur_zarf_uretilmez", async () => {
      const bozuk = { ...manifestler, kapali: [{ ...manifestler.kapali[0], sebep: "uydurma_sebep" }] };
      const sonuc = await kurumKarariAra({ kurum: manifestler.kapali[0].kimlik }, { env, manifestler: bozuk });
      expect(sonuc.isError).toBe(true);
    });

    test("test_eksik_ad_ve_sayfa_anahtarlari_zarfta_yer_almaz_null_yazilmaz", async () => {
      const eksik = { ...manifestler, kapali: [{ kimlik: "yalin", sebep: "izin_bekliyor" }] } as unknown as typeof manifestler;
      const sonuc = await kurumKarariAra({ kurum: "yalin" }, { env, manifestler: eksik });
      const zarf = sonuc.structuredContent as Json;
      expect(zarf.sebep).toBe("izin_bekliyor");
      expect(zarf.kapsam_notu).toBe("kaynak_kapali");
      expect(zarf.sorgu_yorumu.notlar).toEqual([]);
      expect(JSON.stringify(zarf.sorgu_yorumu.notlar)).not.toMatch(/null|undefined/);
    });
  });
});

// ========================================================================================
// Kayıt
// ========================================================================================

describe("araç kaydı", () => {
  test("test_araclari_kaydet_butun_araclari_ve_tr_kaynak_sablonunu_kaydeder", async () => {
    const kayitlar: string[] = [];
    const kaynaklar: string[] = [];
    const sahte = {
      registerTool: (ad: string) => {
        kayitlar.push(ad);
        return {};
      },
      tool: (ad: string) => {
        kayitlar.push(ad);
        return {};
      },
      registerResource: (ad: string) => {
        kaynaklar.push(ad);
        return {};
      },
    };
    araclariKaydet(sahte as never, { env, manifestler });
    expect(kayitlar.sort()).toEqual(ARAC_ADLARI);
    expect(kaynaklar).toEqual(["tr"]);
  });
});
