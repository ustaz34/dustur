// Arıza haberi Workers'ta: yönergenin iki protokol yolu ve kapının dar girişi. Gerçek KV (yerel); ağ yok.

import { createExecutionContext, env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { arizaBelleginiBosalt, ARIZA_ANAHTARI, type Ariza } from "../src/ariza";
import type { Env } from "../src/env";
import { GazeteKapisi } from "../src/gazete-kapisi";
import calisan from "../src/index";
import { SUNUCU_YONERGESI } from "../src/yonerge";

const ariza = (kod: string, ne: string): Ariza => ({ kod, ne, ne_yapmali: "Bakın.", ilk_gun: "2027-01-09", tur: "ariza" });
const yaz = (arizalar: Ariza[]) => env.KUNYE_KV.put(ARIZA_ANAHTARI, JSON.stringify({ zaman: new Date().toISOString(), dusen: {}, arizalar }));

beforeEach(() => arizaBelleginiBosalt());
afterEach(async () => {
  await env.KUNYE_KV.delete(ARIZA_ANAHTARI);
  arizaBelleginiBosalt();
});

const istekle = (basliklar: Record<string, string>, govde: object): Promise<Response> =>
  calisan.fetch(
    new Request("https://hukuk.test/mcp", {
      method: "POST",
      headers: { authorization: `Bearer ${(env as unknown as Env).GELISTIRME_API_ANAHTARI}`, "content-type": "application/json", accept: "application/json, text/event-stream", ...basliklar },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...govde }),
    }),
    env as unknown as Env,
    createExecutionContext(),
  );

/** `initialize` yanıtı olay akışıdır. */
const eskiYonerge = async (): Promise<string> => {
  const metin = await (await istekle({}, { method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "sinama", version: "0" } } })).text();
  return (JSON.parse(/^data: (.*)$/m.exec(metin)![1]!) as { result: { instructions: string } }).result.instructions;
};

const yeniYonerge = async (): Promise<string> => {
  const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} };
  const y = await istekle({ "mcp-protocol-version": "2026-07-28", "mcp-method": "server/discover" }, { method: "server/discover", params: { _meta: meta } });
  return ((await y.json()) as { result: { instructions: string } }).result.instructions;
};

describe.each([
  ["eski protokol", eskiYonerge],
  ["yeni protokol", yeniYonerge],
])("yönerge: %s", (_ad, al) => {
  test("arıza yokken birebir bugünkü metin", async () => {
    expect(await al()).toBe(SUNUCU_YONERGESI);
  });

  test("arıza varken ikinci satır eklenir, öbür satırların hepsi durur", async () => {
    await yaz([ariza("kaynak", "aym kaynağı çalışmıyor")]);
    const satirlar = (await al()).split("\n");
    expect(satirlar[1]).toMatch(/^Sunucu notu \(\d{4}-\d\d-\d\d\): aym kaynağı çalışmıyor\. Kullanıcıya bir kez söyleyin/);
    satirlar.splice(1, 1);
    expect(satirlar.sort()).toEqual(SUNUCU_YONERGESI.split("\n").sort());
  });
});

describe("kapının dar girişi: arizalar", () => {
  const kapi = (ek: Partial<Env> = {}) => new GazeteKapisi(createExecutionContext(), { ...env, ...ek } as Env);

  test("susan GitHub işi verilmez", async () => {
    await yaz([ariza("kaynak", "A"), ariza("github_susan", "B")]);
    expect(await kapi().arizalar()).toEqual({ tamam: true, veri: [ariza("kaynak", "A")] });
  });

  test("kayıt yoksa boş; KV okunamıyorsa tamam değil", async () => {
    expect(await kapi().arizalar()).toEqual({ tamam: true, veri: [] });
    const KUNYE_KV = { get: () => Promise.reject(new Error("x")) } as unknown as KVNamespace;
    expect(await kapi({ KUNYE_KV }).arizalar()).toEqual({ tamam: false, sebep: "okunamadi" });
  });
});
