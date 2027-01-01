// Eski (el sıkışmalı, Durable Object'li) yol: çağrı sürerken nesne sıfırlanırsa istemci yanıtsız kalmaz; nesne olmayan `arguments` yeni yoldaki gibi reddedilir. Ağ yok: kaynak çağrıları asılı kalan sahte `fetch`e düşer.

import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

type Json = any;
const ADRES = "https://hukuk.test/mcp";
const SURUM = "2025-11-25";

// Asılı çağrı: nesnenin bekçi ve bildirim bağlamaları hiç yanıtlamayan sahteyle değiştirilir. Kaynağa `fetch`i asmak yetmez: sınama ortamında kaynak çağrısı ağa varmadan düşer ve aracın
// sıfırlamadan önce mi sonra mı biteceği yarışa kalır. Söz zamanlayıcıya bağlıdır (G/Ç'siz, hiç çözülmeyen sözü workerd hemen reddeder).
const asiliSoz = (): Promise<never> => new Promise((_c, reddet) => setTimeout(() => reddet(new Error("ağ yok")), 60_000));
beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ağ yok"));
});
afterEach(() => {
  vi.restoreAllMocks();
});

const istek = (govde: unknown, ek: Record<string, string> = {}): Promise<Response> =>
  exports.default.fetch(
    new Request(ADRES, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${env.GELISTIRME_API_ANAHTARI}`, ...ek },
      body: JSON.stringify(govde),
    }),
  );

const cagri = (id: unknown, name: string, args?: unknown): Json => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, ...(args === undefined ? {} : { arguments: args }) } });
const asili = (id: unknown): Json => cagri(id, "mevzuat_ara", { ifade: "kira bedeli" });

/** Akışı sonuna kadar okur; süre dolarsa düşer. */
async function iletiler(yanit: Response): Promise<Json[]> {
  const metin = await Promise.race([yanit.text(), new Promise<never>((_c, red) => setTimeout(() => red(new Error("akış kapanmadı")), 8000))]);
  return [...metin.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]!));
}

async function oturumAc(): Promise<Record<string, string>> {
  const yanit = await istek({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: SURUM, capabilities: {}, clientInfo: { name: "s", version: "0" } } });
  const [sonuc] = await iletiler(yanit);
  expect(sonuc.result.serverInfo.title).toBe("Düstur");
  const basliklar = { "mcp-session-id": yanit.headers.get("mcp-session-id")!, "mcp-protocol-version": SURUM };
  expect((await istek({ jsonrpc: "2.0", method: "notifications/initialized" }, basliklar)).status).toBe(202);
  const nesne = env.MCP_OBJECT.get(env.MCP_OBJECT.idFromName(`streamable-http:${basliklar["mcp-session-id"]}`));
  await runInDurableObject(nesne, (kapi: unknown) => {
    const ortam = (kapi as { env: Record<string, unknown> }).env;
    ortam.BEKCI = { idFromName: (ad: string) => ad, get: () => new Proxy({}, { get: (_h, ad) => (ad === "then" ? undefined : asiliSoz) }) };
    ortam.BILDIRIM = { cagir: asiliSoz };
  });
  return basliklar;
}

async function sifirla(basliklar: Record<string, string>): Promise<void> {
  await new Promise((c) => setTimeout(c, 500));
  const nesne = env.MCP_OBJECT.get(env.MCP_OBJECT.idFromName(`streamable-http:${basliklar["mcp-session-id"]}`));
  await runInDurableObject(nesne, (_n: unknown, s: DurableObjectState) => void s.abort("yayın")).catch(() => undefined);
}

describe("çağrı sürerken nesne sıfırlanırsa", () => {
  test("okuma aracında istemciye «yineleyin» diyen JSON-RPC hatası gelir", async () => {
    const h = await oturumAc();
    const yanit = await istek(asili(12), h);
    await sifirla(h);
    const gelen = await iletiler(yanit);
    expect(gelen).toHaveLength(1);
    expect(gelen[0]).toMatchObject({ jsonrpc: "2.0", id: 12, error: { code: -32603 } });
    expect(gelen[0].error.message).toContain("yineleyin");
    expect(gelen[0].error.message).not.toContain("İşlem yapılmış olabilir");
  });

  test("yazabilen araçta işlemin yapılmış olabileceği söylenir", async () => {
    const h = await oturumAc();
    // Bildirim Worker'ına giden çağrı (oturumAc) asılı kalır: yazabilen araç uçuştadır.
    const yanit = await istek(cagri("yaz-1", "proje_takip", { islem: "durum", proje: "deneme-projesi" }), h);
    await sifirla(h);
    const gelen = await iletiler(yanit);
    expect(gelen).toHaveLength(1);
    expect(gelen[0].id).toBe("yaz-1");
    expect(gelen[0].error.message).toContain("İşlem yapılmış olabilir");
    expect(gelen[0].error.message).toContain("durumuna bakın");
  });

  test("toplu istekte yalnız yanıtlanmayan kimliğe hata eklenir", async () => {
    const h = await oturumAc();
    const yanit = await istek([{ jsonrpc: "2.0", id: 1, method: "ping" }, asili(2)], h);
    await sifirla(h);
    const gelen = await iletiler(yanit);
    expect(gelen.map((g) => [g.id, "error" in g])).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  test("istemci iptal ettiyse hiçbir şey eklenmez", async () => {
    const h = await oturumAc();
    const yanit = await istek(asili(31), h);
    await new Promise((c) => setTimeout(c, 300));
    expect((await istek({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 31 } }, h)).status).toBe(202);
    await sifirla(h);
    expect(await iletiler(yanit)).toEqual([]);
  });

  test("aynı oturum sıfırlamadan sonra çalışır", async () => {
    const h = await oturumAc();
    const yanit = await istek(asili(40), h);
    await sifirla(h);
    await iletiler(yanit);
    const [liste] = await iletiler(await istek({ jsonrpc: "2.0", id: 41, method: "tools/list" }, h));
    expect(liste.result.tools.length).toBeGreaterThan(10);
  });
});

describe("yanıt geldiyse", () => {
  test("akışa hiçbir şey eklenmez", async () => {
    const h = await oturumAc();
    const gelen = await iletiler(await istek(cagri(5, "hesapla", { sure: "cayma", baslangic: "2026-12-01" }), h));
    expect(gelen).toHaveLength(1);
    expect(gelen[0].id).toBe(5);
    expect(gelen[0].result).toBeDefined();
  });
});

describe("nesne olmayan arguments", () => {
  test.each([
    ["null", null],
    ["dizi", []],
    ["dizgi", "{}"],
    ["sayı", 3],
  ])("%s: -32602 ve anlaşılır ileti", async (_ad, deger) => {
    const h = await oturumAc();
    const gelen = await iletiler(await istek(cagri(6, "hesapla", deger), h));
    expect(gelen).toHaveLength(1);
    expect(gelen[0]).toMatchObject({ id: 6, error: { code: -32602 } });
    expect(gelen[0].error.message).toContain("arguments");
    expect(gelen[0].error.message).not.toContain("invalid_type");
  });

  test("arguments hiç yoksa davranış değişmez (araç sonucu)", async () => {
    const h = await oturumAc();
    const [gelen] = await iletiler(await istek(cagri(7, "hesapla"), h));
    expect(gelen.result).toBeDefined();
  });
});
