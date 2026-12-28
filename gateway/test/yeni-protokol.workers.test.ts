// MCP 2026-07-28 yolu (`src/yeni-protokol.ts`) ve Skills uzantısı, gerçek kapıdan: OAuth sağlayıcısı → `yeniSurumMu` → durumsuz yanıt.
//
// Üç ölçüt: resmî istemci (`@modelcontextprotocol/client`) bu sürümle bağlanıp araçları ve yetenekleri alır, metni özetiyle doğrular; aynı ham istek resmî sunucuya (`@modelcontextprotocol/server` `createMcpHandler`) da
// gönderilir ve yanıtın durum kodu, hata kodu ve biçimi karşılaştırılır; eski sürümle bağlananın yanıtı yeni yolun açık ya da kapalı olmasından etkilenmez. Ağ yok.

import { createExecutionContext } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { Client as EskiIstemci } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as EskiTasima } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { McpServer as EskiSunucu } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { memorySkillFiles, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import sozlesme from "../../contract/araclar.json";
import { araclariKaydet } from "../src/araclar";
import calisan, { yeniSurumMu } from "../src/index";
import { manifestler } from "../src/manifestler";
import { YENI_SURUM, yeniProtokolYaniti } from "../src/yeni-protokol";
import { YETENEKLER } from "../src/yetenekler";
import { SUNUCU_YONERGESI, sunucuYonergesi } from "../src/yonerge";

type Json = any;

const ADRES = "https://hukuk.test/mcp";
const UZANTI = "io.modelcontextprotocol/skills";
const META = "io.modelcontextprotocol/";
const yetki = { authorization: `Bearer ${env.GELISTIRME_API_ANAHTARI}` };

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("Hermetik test: ağ çağrısı yok");
  });
});
afterEach(() => void vi.restoreAllMocks());

/** Kapıya giden istekler; istemcinin hangi yoldan geçtiği `mcp-session-id`den ve sürüm başlığından görülür. */
function kapi() {
  const istekler: { surum: string | null; oturum: string | null; durum: number }[] = [];
  const getir = async (adres: string | URL | Request, secenek?: RequestInit): Promise<Response> => {
    const istek = new Request(adres as string, secenek as RequestInit);
    const yanit = await exports.default.fetch(istek);
    istekler.push({ surum: istek.headers.get("mcp-protocol-version"), oturum: yanit.headers.get("mcp-session-id"), durum: yanit.status });
    return yanit;
  };
  return { getir, istekler };
}

async function yeniIstemci() {
  const { getir, istekler } = kapi();
  const istemci = new Client({ name: "yeni-protokol-testi", version: "0.0.0" }, { versionNegotiation: { mode: "auto" } });
  await istemci.connect(new StreamableHTTPClientTransport(new URL(ADRES), { fetch: getir as typeof fetch, requestInit: { headers: yetki } }));
  return { istemci, istekler };
}

const zarf = (ek: Json = {}): Json => ({ [`${META}protocolVersion`]: YENI_SURUM, [`${META}clientInfo`]: { name: "ham", version: "0" }, [`${META}clientCapabilities`]: {}, ...ek });

/** Ham 2026-07-28 isteği. `basliklar`da `null` başlığı kaldırır. */
function ham(method: string, params: Json = {}, { basliklar = {}, meta = zarf(), govde }: { basliklar?: Record<string, string | null>; meta?: Json; govde?: string } = {}): Request {
  const h = new Headers({ "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": YENI_SURUM, "mcp-method": method, ...yetki });
  const ad = params.name ?? (method === "resources/read" ? params.uri : undefined);
  if (ad !== undefined) h.set("mcp-name", ad);
  for (const [k, v] of Object.entries(basliklar)) v === null ? h.delete(k) : h.set(k, v);
  return new Request(ADRES, { method: "POST", headers: h, body: govde ?? JSON.stringify({ jsonrpc: "2.0", id: 7, method, params: { ...params, ...(meta === undefined ? {} : { _meta: meta }) } }) });
}

/** Yanıtın JSON-RPC iletisi: JSON gövde ya da olay akışının son iletisi. */
async function ileti(yanit: Response): Promise<Json> {
  const metin = await yanit.text();
  if (!yanit.headers.get("content-type")?.startsWith("text/event-stream")) return metin === "" ? null : JSON.parse(metin);
  return JSON.parse([...metin.matchAll(/^data: (.*)$/gm)].at(-1)![1]!);
}

/** Aynı araçları ve yetenekleri sunan resmî sunucu. */
async function resmiSunucu(istek: Request): Promise<Response> {
  const katalog = await SkillsExtension.load(memorySkillFiles(Object.fromEntries(YETENEKLER.map((y) => [`${y.ad}/SKILL.md`, y.metin]))), { strict: true, cacheHint: { ttlMs: 300_000, cacheScope: "private" } });
  return createMcpHandler(
    () => {
      const server = new McpServer({ name: "loop-hukuk", title: "Düstur", version: "0.1.0" }, { instructions: SUNUCU_YONERGESI, capabilities: { tools: { listChanged: false }, resources: { listChanged: false } } });
      araclariKaydet(server as unknown as EskiSunucu, { env, manifestler });
      katalog.attach(server);
      return server;
    },
    { legacy: "reject" },
  ).fetch(istek);
}

describe("resmî istemci 2026-07-28 ile bağlanır", () => {
  test("sürüm, yönerge ve sunucu adı gelir; oturum (Durable Object) açılmaz", async () => {
    const { istemci, istekler } = await yeniIstemci();
    expect(istemci.getNegotiatedProtocolVersion()).toBe(YENI_SURUM);
    expect(istemci.getInstructions()).toBe(SUNUCU_YONERGESI);
    expect(istemci.getServerCapabilities()).toMatchObject({ tools: {}, resources: {}, extensions: { [UZANTI]: {} } });
    expect(istemci.getServerVersion()).toMatchObject({ name: "loop-hukuk" });
    await istemci.listTools();
    expect(istekler.length).toBeGreaterThan(1);
    for (const i of istekler) expect(i).toEqual({ surum: YENI_SURUM, oturum: null, durum: 200 });
    await istemci.close();
  });

  test("araçların hepsi sözleşmedeki şemalarıyla gelir", async () => {
    const { istemci } = await yeniIstemci();
    const { tools } = await istemci.listTools();
    const sirali = tools.map(({ name, inputSchema }) => ({ name, inputSchema })).sort((a, b) => (a.name < b.name ? -1 : 1));
    expect(sirali.map((t) => t.name)).toEqual(sozlesme.araclar.map((t) => t.name));
    expect(sirali).toEqual(sozlesme.araclar);
    await istemci.close();
  });

  test("araç çağrısı eski yolla aynı yanıtı verir: başarı, geçersiz girdi ve bilinmeyen araç", async () => {
    const { istemci } = await yeniIstemci();
    const eski = new EskiIstemci({ name: "eski", version: "0" });
    await eski.connect(new EskiTasima(new URL(ADRES), { fetch: kapi().getir as typeof fetch, requestInit: { headers: yetki } }));
    const sade = (s: Json): Json => {
      const { _meta: _m, resultType: _t, ...kalan } = s;
      return JSON.parse(JSON.stringify(kalan).replace(/(olcum_zamani\\*":\\*")[^"\\]*/g, "$1"));
    };
    for (const [name, args] of [
      ["hesapla", { sure: "cayma", baslangic: "2026-12-01" }],
      ["uyum_kontrol", { profil: { sektor: "e_ticaret" } }],
      ["yetenek_getir", { ad: "emsal-karar" }],
      ["karar_ara", { metin: "kira", yanlis_alan: 1 }],
      ["olmayan_arac", {}],
    ] as const) {
      const [a, b] = await Promise.all([istemci.callTool({ name, arguments: args }), eski.callTool({ name, arguments: args })]);
      expect(sade(a), name).toEqual(sade(b));
    }
    await istemci.close();
    await eski.close();
  });

  test("yetenekler listelenir; her metin yayımlanan boy, özet ve ön bilgiyle doğrulanır", async () => {
    const { istemci } = await yeniIstemci();
    const yetenekler = new SkillsClient(istemci);
    expect(yetenekler.supported).toBe(true);
    const { skills } = await yetenekler.list();
    expect(skills.map((s) => s.uri)).toEqual(YETENEKLER.map((y) => `skill://${y.ad}/SKILL.md`));
    for (const kayit of skills) {
      expect((await yetenekler.get(kayit.uri)).skill).toEqual(kayit);
      const dosya = await yetenekler.read(kayit); // özet, boy ya da ön bilgi tutmazsa SkillVerificationError
      expect(dosya.verified).toBe(true);
      expect(dosya.body!.trimStart()).toBe(YETENEKLER.find((y) => y.ad === kayit.frontmatter.name)!.govde);
    }
    expect((await istemci.listResources()).resources).toEqual([]);
    await istemci.close();
  });

  test("`tr://` şablonu yeni yolda da okunur; geçersiz adres -32602", async () => {
    const { istemci } = await yeniIstemci();
    expect((await istemci.listResourceTemplates()).resourceTemplates.map((t) => t.uriTemplate)).toEqual(["tr://{+yol}"]);
    await expect(istemci.readResource({ uri: "tr://KANUN/6698" })).rejects.toMatchObject({ code: -32602 });
    await istemci.close();
  });
});

describe("aynı ham isteğe resmî sunucuyla aynı yanıt", () => {
  const uri = "skill://emsal-karar/SKILL.md";
  const istekler: [string, () => Request][] = [
    ["skills/list", () => ham("skills/list")],
    ["skills/get", () => ham("skills/get", { uri })],
    ["resources/read", () => ham("resources/read", { uri })],
    ["Mcp-Name kodlu", () => ham("resources/read", { uri }, { basliklar: { "mcp-name": `=?base64?${btoa(uri)}?=` } })],
    ["yetenekleri bildirmeyen istemci", () => ham("skills/list", {}, { meta: zarf({ [`${META}clientCapabilities`]: { extensions: {} } }) })],
    ["bilinmeyen yetenek", () => ham("skills/get", { uri: "skill://olmayan/SKILL.md" })],
    ["uri'siz skills/get", () => ham("skills/get")],
    ["bilinmeyen yetenek dosyası", () => ham("resources/read", { uri: "skill://emsal-karar/yok.md" })],
    ["geçersiz imleçli skills/list", () => ham("skills/list", { cursor: "uydurma" })],
    ["biçimsiz imleçli skills/list", () => ham("skills/list", { cursor: 3 })],
    ["girdisi null araç çağrısı", () => ham("tools/call", { name: "hesapla", arguments: null })],
    ["girdisi dizi araç çağrısı", () => ham("tools/call", { name: "hesapla", arguments: [] })],
    ["adsız araç çağrısı", () => ham("tools/call", { arguments: {} })],
    ["adı sayı olan araç çağrısı", () => ham("tools/call", { arguments: {} }, { govde: JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: 5, arguments: {}, _meta: zarf() } }) })],
    ["bilinmeyen yöntem", () => ham("olmayan/yontem")],
    ["prompts/list", () => ham("prompts/list")],
    ["yöntem başlığı yok", () => ham("skills/list", {}, { basliklar: { "mcp-method": null } })],
    ["yöntem başlığı başka", () => ham("skills/list", {}, { basliklar: { "mcp-method": "tools/list" } })],
    ["ad başlığı yok", () => ham("resources/read", { uri }, { basliklar: { "mcp-name": null } })],
    ["ad başlığı başka", () => ham("tools/call", { name: "hesapla", arguments: {} }, { basliklar: { "mcp-name": "karar_ara" } })],
    ["ad başlığı bozuk kodlu", () => ham("resources/read", { uri }, { basliklar: { "mcp-name": "=?base64?%%%?=" } })],
    ["başlık ile zarfın sürümü ayrı", () => ham("skills/list", {}, { basliklar: { "mcp-protocol-version": "2027-01-01" } })],
    ["desteklenmeyen yeni sürüm", () => ham("skills/list", {}, { basliklar: { "mcp-protocol-version": "2027-01-01" }, meta: zarf({ [`${META}protocolVersion`]: "2027-01-01" }) })],
    ["zarf yok", () => ham("skills/list", {}, { meta: undefined })],
    ["zarfta istemci yetenekleri yok", () => ham("skills/list", {}, { meta: { [`${META}protocolVersion`]: YENI_SURUM } })],
    ["bozuk JSON", () => ham("skills/list", {}, { govde: "{" })],
    ["toplu ileti", () => ham("skills/list", {}, { govde: JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "skills/list", params: { _meta: zarf() } }]) })],
    ["JSON-RPC değil", () => ham("skills/list", {}, { govde: '{"a":1}' })],
    ["bildirim", () => ham("notifications/x", {}, { govde: JSON.stringify({ jsonrpc: "2.0", method: "notifications/x", params: { _meta: zarf() } }) })],
    ["içerik türü başka", () => ham("skills/list", {}, { basliklar: { "content-type": "text/plain" } })],
    ["GET", () => new Request(ADRES, { headers: { "mcp-protocol-version": YENI_SURUM, ...yetki } })],
    ["DELETE", () => new Request(ADRES, { method: "DELETE", headers: { "mcp-protocol-version": YENI_SURUM, ...yetki } })],
  ];
  // Yetenek bildiriminde iki bilerek ayrılık vardır: dizin okuma (`directoryRead`) sunulmaz, değişmeyen listeler için `listChanged` yazılmaz; yanıt ayrıca beş dakika saklanabilir.
  test("server/discover", async () => {
    const [a, b] = [await ileti(await exports.default.fetch(ham("server/discover"))), await ileti(await resmiSunucu(ham("server/discover")))];
    expect(a).toEqual({ ...b, result: { ...b.result, ttlMs: 300_000, capabilities: { tools: {}, resources: {}, extensions: { [UZANTI]: {} } } } });
  });

  test.each(istekler)("%s", async (_ad, kur) => {
    const [biz, resmi] = await Promise.all([exports.default.fetch(kur()), resmiSunucu(kur())]);
    const [a, b] = [await ileti(biz), await ileti(resmi)];
    expect(biz.status).toBe(resmi.status);
    // Sıra bizde yönlendiriciden denetime gider, resmî sunucuda adres sırasıdır.
    a?.result?.skills?.sort((x: Json, y: Json) => (x.uri < y.uri ? -1 : 1));
    if (b?.error === undefined) expect(a).toEqual(b);
    else expect({ id: a.id, code: a.error.code, supported: a.error.data?.supported }).toEqual({ id: b.id, code: b.error.code, supported: b.error.data?.supported });
  });
});

test("arşivi olmayan kurulumda yönerge konu aramasını önermez", async () => {
  const sor = async (ortam: Partial<typeof env>) => (await ileti(await calisan.fetch(ham("server/discover"), { ...env, ...ortam }, createExecutionContext()))).result.instructions;
  expect(await sor({})).toBe(SUNUCU_YONERGESI);
  expect(await sor({ ARSIV_SICAK: undefined } as never)).toBe(sunucuYonergesi(manifestler, false));
});

describe("eski sürümle bağlananın yolu", () => {
  /** `initialize` → `tools/list` → bilinmeyen kaynak; her adımın durum kodu, başlıkları ve gövdesi. */
  async function gezinti(ortam: Partial<typeof env> & { YENI_PROTOKOL?: string }, surum: string) {
    const gonder = async (govde: Json, ek: Record<string, string> = {}) => {
      const istek = new Request(ADRES, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...yetki, ...ek }, body: JSON.stringify(govde) });
      const yanit = await calisan.fetch(istek, { ...env, ...ortam } as typeof env, createExecutionContext());
      const { "mcp-session-id": oturum, ...basliklar } = Object.fromEntries(yanit.headers);
      return { oturum, kayit: { durum: yanit.status, basliklar, ileti: yanit.status === 202 ? null : await ileti(yanit) } };
    };
    const ilk = await gonder({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: surum, capabilities: {}, clientInfo: { name: "eski", version: "0" } } });
    expect(ilk.oturum).toBeTruthy();
    const ek = { "mcp-session-id": ilk.oturum!, ...(surum >= "2025-06-18" ? { "mcp-protocol-version": surum } : {}) };
    const kalan = [];
    for (const govde of [{ jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 2, method: "tools/list" }, { jsonrpc: "2.0", id: 3, method: "resources/read", params: { uri: "skill://emsal-karar/SKILL.md" } }]) kalan.push((await gonder(govde, ek)).kayit);
    return [ilk.kayit, ...kalan];
  }

  test.each(["2025-03-26", "2025-06-18", "2025-11-25"])("%s: oturum açılır, yanıtlar yeni yol kapalıyken aldıklarıyla aynıdır", async (surum) => {
    const acik = await gezinti({}, surum);
    expect(acik).toEqual(await gezinti({ YENI_PROTOKOL: "kapali" }, surum));
    expect(acik[0]!.ileti.result).toMatchObject({ protocolVersion: surum, instructions: SUNUCU_YONERGESI });
    expect(acik[0]!.ileti.result.capabilities.extensions).toBeUndefined();
    expect(acik[2]!.ileti.result.tools).toHaveLength(sozlesme.araclar.length);
  });

  test("`yeniSurumMu`: yalnız 2026-07-28 ve sonrası; başlıksız, eski ya da biçimsiz değer ve kapatılmış yol eski yoldur", () => {
    const sor = (surum: string | null, ortam = {}): boolean => yeniSurumMu(new Request(ADRES, surum === null ? {} : { headers: { "mcp-protocol-version": surum } }), ortam);
    for (const s of [null, "", "2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25", "2026-07-27", "9", "yeni", "2026-07-28-taslak"]) expect(sor(s), String(s)).toBe(false);
    for (const s of ["2026-07-28", "2027-01-01"]) expect(sor(s), s).toBe(true);
    expect(sor("2026-07-28", { YENI_PROTOKOL: "kapali" })).toBe(false);
  });

  test("yeni yol kapatılınca yeni istemci `initialize` ile eski yoldan bağlanır", async () => {
    const getir = async (adres: string | URL | Request, secenek?: RequestInit) => calisan.fetch(new Request(adres as string, secenek as RequestInit), { ...env, YENI_PROTOKOL: "kapali" } as typeof env, createExecutionContext());
    const istemci = new Client({ name: "geri-donus", version: "0" }, { versionNegotiation: { mode: "auto" } });
    await istemci.connect(new StreamableHTTPClientTransport(new URL(ADRES), { fetch: getir as typeof fetch, requestInit: { headers: yetki } }));
    expect(istemci.getNegotiatedProtocolVersion()).toBe("2025-11-25");
    expect((await istemci.listTools()).tools).toHaveLength(sozlesme.araclar.length);
    await istemci.close();
  });
});

describe("kimlik ve hata", () => {
  test("belirteçsiz ya da yanlış anahtarla 401: yeni yola ulaşılmaz", async () => {
    for (const authorization of [null, "Bearer yanlis"]) {
      const yanit = await exports.default.fetch(ham("skills/list", {}, { basliklar: { authorization } }));
      expect(yanit.status).toBe(401);
      expect(await yanit.text()).not.toContain("skill://");
    }
  });

  test("beklenmeyen istisna ayrıntısız döner ve günlüğe yalnız sabit olay adı yazılır", async () => {
    const gunluk = vi.spyOn(console, "error").mockImplementation(() => {});
    const baglam = { sunucu: { name: "x", version: "0" }, yonerge: "", yetenekler: YETENEKLER, sunucuKur: (): never => { throw new Error("gizli ayrıntı"); } };
    for (const istek of [ham("tools/list"), ham("tools/call", { name: "hesapla", arguments: {} })]) {
      const yanit = await ileti(await yeniProtokolYaniti(istek, baglam));
      expect(yanit).toEqual({ jsonrpc: "2.0", id: 7, error: { code: -32603, message: "Internal server error" } });
    }
    expect(gunluk.mock.calls).toEqual([['{"olay":"yeni_protokol_hatasi"}'], ['{"olay":"yeni_protokol_hatasi"}']]);
  });

  test("4 MiB'ı aşan gövde 413", async () => {
    const yanit = await exports.default.fetch(ham("skills/list", {}, { govde: `"${"a".repeat(4 * 1024 * 1024)}"` }));
    expect(yanit.status).toBe(413);
  });
});
