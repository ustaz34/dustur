// MCP 2026-07-28 yolu: durumsuz Streamable HTTP ve Skills uzantısı (`io.modelcontextprotocol/skills`, SEP-2640).
//
// Bu sürümde oturum ve `initialize` yoktur: her istek kendi sürümünü ve istemci yeteneklerini `_meta`da taşır, tek POST ile yanıtlanır. Eski sürümle bağlananlar `McpAgent`te kalır (`index.ts` `yeniSurumMu`); bu dosya onlar için
// yüklenmez bile. Araçlar ve `tr://` şablonu iki yolda AYNI kayıttan gelir (`araclariKaydet`): burada istek başına bir SDK v1 sunucusu kurulur ve ileti ona bellek içinden verilir.
//
// NEDEN ELLE: `@modelcontextprotocol/server` 2.4.0 bu sürümü ve yetenekleri kendisi sunar, ama kendi zod kopyasıyla 369 KiB'dır; paketin sınırına (`scripts/paket-denetimi.mjs`) 238 KiB kalmıştı (26 Aralık 2026). Burası onun
// ret kurallarını izler: `test/yeni-protokol.workers.test.ts` aynı istekleri ona da gönderip yanıtları karşılaştırır ve resmî istemciyle (`@modelcontextprotocol/client`) bağlanır.
//
// Pakette ayrı modüldür (`src/yeni-protokol-ayri.mjs`, wrangler.jsonc `alias`): betiği büyütmesin. Bu yüzden projeden yalnız tip alır; gerekenler `YeniProtokolBaglami` ile gelir.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

import type { Yetenek } from "./yetenekler";

export const YENI_SURUM = "2026-07-28";
export const YETENEK_UZANTISI = "io.modelcontextprotocol/skills";
const META = "io.modelcontextprotocol/";
/** Eski yolun ileti sınırıyla aynı (`agents/mcp` `MAXIMUM_MESSAGE_SIZE_BYTES`). */
const GOVDE_AZAMI = 4 * 1024 * 1024;
const CANLI_TUTMA_MS = 15_000;
/** Beş dakika: yayın metni değiştirirse istemci eski özetle en çok bu kadar kalır (özet tutmayan metni zaten yüklemez, kaydı yeniler). */
const TAZELIK = { ttlMs: 300_000, cacheScope: "private" };

/** `Mcp-Name` başlığının gövdedeki karşılığı. */
const AD_ALANI: Readonly<Record<string, string>> = { "tools/call": "name", "prompts/get": "name", "resources/read": "uri" };
/** SDK v1 sunucusunun karşıladığı yöntemler; öbürleri (oturum, kayıt düzeyi, abonelik) bu sürümde ya yoktur ya da burada sunulmaz. */
const ARAC_YONTEMLERI: ReadonlySet<string> = new Set(["tools/list", "tools/call", "resources/list", "resources/templates/list", "resources/read"]);

export type YeniProtokolBaglami = {
  sunucu: { name: string; version: string };
  yonerge: string;
  /** Araçları ve kaynak şablonunu taşıyan, hiçbir yere bağlı olmayan yeni sunucu. */
  sunucuKur: () => McpServer;
  yetenekler: readonly Yetenek[];
};

type Nesne = Record<string, unknown>;
type Kimlik = string | number;
type Hata = { code: number; message: string; data?: unknown };
type Sonuc = { result: Nesne } | { error: Hata };

const nesneMi = (v: unknown): v is Nesne => typeof v === "object" && v !== null && !Array.isArray(v);

const hataYaniti = (durum: number, error: Hata, id: Kimlik | null = null): Response =>
  Response.json({ jsonrpc: "2.0", id, error }, { status: durum, headers: { "cache-control": "no-store", ...(durum === 405 ? { allow: "POST" } : {}) } });

/** `=?base64?…?=` ile yazılmış başlık değeri; çözülemezse `null`. */
function baslikDegeri(ham: string): string | null {
  const kodlu = /^=\?base64\?(.*)\?=$/.exec(ham)?.[1];
  if (kodlu === undefined) return ham;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(kodlu), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** Sürümün istediği zarf ve başlıklar (specification/2026-07-28 basic/transports/streamable-http, «Server Validation»). Uygunsa `null`. */
function istekSorunu(istek: Request, yontem: string, params: Nesne): Hata | null {
  const surum = istek.headers.get("mcp-protocol-version");
  const meta = nesneMi(params._meta) ? params._meta : {};
  const istenen = meta[`${META}protocolVersion`];
  if (typeof istenen !== "string" || !nesneMi(meta[`${META}clientCapabilities`])) return { code: -32602, message: `Invalid params: _meta must carry ${META}protocolVersion and ${META}clientCapabilities` };
  const uyusmaz = (baslik: string): Hata => ({ code: -32020, message: `Header mismatch: ${baslik} is missing or does not match the request body` });
  if (surum !== istenen) return uyusmaz("MCP-Protocol-Version");
  if (istenen !== YENI_SURUM) return { code: -32022, message: `Unsupported protocol version: ${istenen}`, data: { supported: [YENI_SURUM], requested: istenen } };
  if (istek.headers.get("mcp-method") !== yontem) return uyusmaz("Mcp-Method");
  const ad = Object.hasOwn(AD_ALANI, yontem) ? params[AD_ALANI[yontem]!] : undefined;
  return typeof ad === "string" && baslikDegeri(istek.headers.get("mcp-name") ?? "") !== ad ? uyusmaz("Mcp-Name") : null;
}

/** İletiyi SDK v1 sunucusuna bellek içinden verir. */
export async function sunucuyaSor(sunucu: McpServer, method: string, params: Nesne): Promise<Sonuc> {
  return new Promise<Sonuc>((coz, reddet) => {
    const tasima: Transport = {
      start: async () => {},
      close: async () => {},
      send: async (ileti) => {
        if ("result" in ileti || "error" in ileti) coz(ileti as Sonuc);
      },
    };
    sunucu.connect(tasima).then(() => tasima.onmessage!({ jsonrpc: "2.0", id: 1, method, params }), reddet);
  });
}

type YetenekKaydi = { uri: string; frontmatter: { name: string; description: string }; resources: { uri: string; digest: string; size: number }[] };

/** `skills/list` kaydı. Özet ve boy, `resources/read`in vereceği baytlardan hesaplanır: yayımlanan metinden ayrı düşemezler. */
async function yetenekKaydi({ ad, aciklama, metin }: Yetenek): Promise<YetenekKaydi> {
  const uri = `skill://${ad}/SKILL.md`;
  const baytlar = new TextEncoder().encode(metin);
  const ozet = [...new Uint8Array(await crypto.subtle.digest("SHA-256", baytlar))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { uri, frontmatter: { name: ad, description: aciklama }, resources: [{ uri, digest: `sha256:${ozet}`, size: baytlar.length }] };
}

const gecersiz = (neden: string): Sonuc => ({ error: { code: -32602, message: `Invalid params: ${neden}` } });

async function yanitla(yontem: string, params: Nesne, b: YeniProtokolBaglami): Promise<Sonuc> {
  const yetenek = b.yetenekler.find((y) => params.uri === `skill://${y.ad}/SKILL.md`);
  switch (yontem) {
    case "server/discover":
      return { result: { supportedVersions: [YENI_SURUM], capabilities: { tools: {}, resources: {}, extensions: { [YETENEK_UZANTISI]: {} } }, instructions: b.yonerge, ...TAZELIK } };
    case "skills/list":
      if (params.cursor !== undefined) return gecersiz("cursor"); // liste tek sayfadır, imleç verilmez
      return { result: { skills: await Promise.all(b.yetenekler.map(yetenekKaydi)), ...TAZELIK } };
    case "skills/get":
      return yetenek === undefined ? { error: { code: -32602, message: "Unknown skill" } } : { result: { skill: await yetenekKaydi(yetenek), ...TAZELIK } };
  }
  if (yontem === "resources/read" && yetenek !== undefined) return { result: { contents: [{ uri: params.uri, mimeType: "text/markdown", text: yetenek.metin }], ...TAZELIK } };
  if (!ARAC_YONTEMLERI.has(yontem)) return { error: { code: -32601, message: "Method not found" } };
  // SDK v1 bunları iç hata (-32603) sayar.
  if (yontem === "tools/call" && (typeof params.name !== "string" || (params.arguments !== undefined && !nesneMi(params.arguments)))) return gecersiz("name, arguments");
  const { _meta: _zarf, ...girdi } = params;
  const yanit = await sunucuyaSor(b.sunucuKur(), yontem, girdi);
  if ("error" in yanit || yontem === "tools/call") return yanit;
  // `tr://` okuması canlı kaynağa gider: saklanmaz.
  return { result: { ...yanit.result, ...TAZELIK, ...(yontem === "resources/read" ? { ttlMs: 0 } : {}) } };
}

/** Beklenmeyen istisna istemciye ve günlüğe ayrıntısız gider (araçların kendi hataları buraya düşmez: `araclar/ortak.ts` `hataSonucu`). */
async function guvenliYanitla(yontem: string, params: Nesne, b: YeniProtokolBaglami): Promise<Sonuc> {
  try {
    const yanit = await yanitla(yontem, params, b);
    if ("error" in yanit) return { error: yanit.error };
    return { result: { ...yanit.result, resultType: "complete", _meta: { ...(yanit.result._meta as Nesne | undefined), [`${META}serverInfo`]: b.sunucu } } };
  } catch {
    console.error(JSON.stringify({ olay: "yeni_protokol_hatasi" }));
    return { error: { code: -32603, message: "Internal server error" } };
  }
}

/** Araç çağrısı akışla yanıtlanır: uzun süren aramada (`karsi_tez_tara`, `toplu_sorgu`) araya giren sunucular sessiz bağlantıyı kapatmasın. İlk satır hemen gider. */
function akisYaniti(is: Promise<object>): Response {
  const kodla = new TextEncoder();
  let sayac: ReturnType<typeof setInterval>;
  const govde = new ReadableStream<Uint8Array>({
    async start(d) {
      const canliTut = (): void => d.enqueue(kodla.encode(": keepalive\n\n"));
      canliTut();
      sayac = setInterval(canliTut, CANLI_TUTMA_MS);
      const ileti = await is;
      clearInterval(sayac);
      try {
        d.enqueue(kodla.encode(`event: message\ndata: ${JSON.stringify(ileti)}\n\n`));
        d.close();
      } catch {
        // istemci akışı kapattı (iptal): yanıt atılır
      }
    },
    cancel: () => clearInterval(sayac),
  });
  return new Response(govde, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
}

/** `/mcp`ye 2026-07-28 (ya da daha yeni) sürümle gelen istek. Kimlik doğrulaması çağırandadır (`OAuthProvider`). */
export async function yeniProtokolYaniti(istek: Request, b: YeniProtokolBaglami): Promise<Response> {
  if (istek.method !== "POST") return hataYaniti(405, { code: -32000, message: "Method not allowed." });
  if (!/^application\/json\s*(?:;|$)/i.test(istek.headers.get("content-type") ?? "")) return hataYaniti(415, { code: -32000, message: "Unsupported Media Type: Content-Type must be application/json" });
  if (Number(istek.headers.get("content-length")) > GOVDE_AZAMI) return hataYaniti(413, { code: -32000, message: "Request body too large" });
  let ileti: unknown;
  try {
    const metin = await istek.text();
    if (metin.length > GOVDE_AZAMI) return hataYaniti(413, { code: -32000, message: "Request body too large" });
    ileti = JSON.parse(metin);
  } catch {
    return hataYaniti(400, { code: -32700, message: "Parse error: the request body is not valid JSON" });
  }
  if (!nesneMi(ileti) || ileti.jsonrpc !== "2.0" || typeof ileti.method !== "string") return hataYaniti(400, { code: -32600, message: "Bad Request: the request body is not a single JSON-RPC request" });
  if (!("id" in ileti)) return new Response(null, { status: 202 }); // bildirim: bu sürümde işlenecek bildirim yoktur
  const { id, method } = ileti;
  if (typeof id !== "string" && typeof id !== "number") return hataYaniti(400, { code: -32600, message: "Bad Request: invalid JSON-RPC id" });
  const params = nesneMi(ileti.params) ? ileti.params : {};
  const sorun = istekSorunu(istek, method, params);
  if (sorun !== null) return hataYaniti(400, sorun, id);

  const yanit = guvenliYanitla(method, params, b).then((sonuc) => ({ jsonrpc: "2.0" as const, id, ...sonuc }));
  if (method === "tools/call") return akisYaniti(yanit);
  const ozet = await yanit;
  if ("error" in ozet && ozet.error.code === -32601) return hataYaniti(404, ozet.error, id);
  return Response.json(ozet, { headers: { "cache-control": "no-store" } });
}
