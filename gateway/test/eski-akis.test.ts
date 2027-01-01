// `kopanAkisiTamamla`: akış olduğu gibi (tamponlanmadan) geçer, yalnız yanıtsız kalan kimliklere hata eklenir.

import { describe, expect, test, vi } from "vitest";

import { istekOzetleri, kopanAkisiTamamla, type IstekOzeti } from "../src/eski-akis";

const kodla = (m: string): Uint8Array => new TextEncoder().encode(m);
const olay = (ileti: unknown): string => `event: message\ndata: ${JSON.stringify(ileti)}\n\n`;

function kur(istekler: IstekOzeti[]) {
  let ust!: ReadableStreamDefaultController<Uint8Array>;
  const birakildi = vi.fn();
  const govde = new ReadableStream<Uint8Array>({ start: (d) => void (ust = d), cancel: birakildi });
  const hatalar = vi.fn(async (kalan: IstekOzeti[]) => kalan.map(({ id }) => ({ id, mesaj: "koptu" })));
  const yanit = kopanAkisiTamamla(new Response(govde, { headers: { "content-type": "text/event-stream", "mcp-session-id": "o" } }), istekler, hatalar);
  return { ust, yanit, hatalar, birakildi };
}
const veriler = (metin: string): any[] => [...metin.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]!));

describe("kopanAkisiTamamla", () => {
  test("olaylar ve canlı tutma satırları, akış bitmeden olduğu gibi geçer", async () => {
    const { ust, yanit } = kur([{ id: 1 }]);
    const okuyucu = yanit.body!.getReader();
    for (const parca of [": keepalive\n\n", 'event: message\ndata: {"method":"notifications/progress","params":{},"jsonrpc":"2.0"}\n\n']) {
      ust.enqueue(kodla(parca));
      expect(new TextDecoder().decode((await okuyucu.read()).value)).toBe(parca);
    }
    expect(yanit.headers.get("mcp-session-id")).toBe("o");
  });

  test.each([
    ["sonuç (kimlik sonda)", { result: { metin: 'x"jsonrpc":"2.0","id":2}'.repeat(20_000) }, jsonrpc: "2.0", id: 1 }],
    ["hata (kimlik başta)", { jsonrpc: "2.0", id: 1, error: { code: -32602, message: "y".repeat(5000) } }],
  ])("büyük yanıt, parçalara bölünmüş %s: tanınır, hata eklenmez", async (_ad, ileti) => {
    const { ust, yanit, hatalar } = kur([{ id: 1 }]);
    const metin = olay(ileti);
    for (let i = 0; i < metin.length; i += 700) ust.enqueue(kodla(metin.slice(i, i + 700)));
    ust.close();
    expect(await yanit.text()).toBe(metin);
    expect(hatalar).not.toHaveBeenCalled();
  });

  test("yalnız yanıtsız kalan kimliğe eklenir; yanıtın içindeki kimlik benzeri söz sayılmaz; 5 ile «5» ayrıdır", async () => {
    const { ust, yanit } = kur([{ id: 1 }, { id: "1" }, { id: 2 }]);
    ust.enqueue(kodla(olay({ result: { metin: '"jsonrpc":"2.0","id":2}' }, jsonrpc: "2.0", id: 1 })));
    ust.close();
    const gelen = veriler(await yanit.text());
    expect(gelen.slice(1).map((g) => [g.id, g.error.message])).toEqual([
      ["1", "koptu"],
      [2, "koptu"],
    ]);
  });

  test("yarıda kalan olay kapatılır; hata veren üst akışta da eklenir", async () => {
    const { ust, yanit } = kur([{ id: 1 }]);
    const okuyucu = yanit.body!.getReader();
    ust.enqueue(kodla('event: message\ndata: {"result":{"yar'));
    let metin = new TextDecoder().decode((await okuyucu.read()).value);
    ust.error(new Error("koptu"));
    for (let s = await okuyucu.read(); !s.done; s = await okuyucu.read()) metin += new TextDecoder().decode(s.value);
    expect(metin).toContain('{"result":{"yar\n\nevent: message\ndata: {"jsonrpc":"2.0","id":1,"error"');
  });

  test("istemci akışı bırakırsa hiçbir şey eklenmez, üst akış da bırakılır", async () => {
    const { yanit, hatalar, birakildi } = kur([{ id: 1 }]);
    const okuyucu = yanit.body!.getReader();
    const okuma = okuyucu.read();
    await okuyucu.cancel();
    expect((await okuma).done).toBe(true);
    expect(birakildi).toHaveBeenCalled();
    expect(hatalar).not.toHaveBeenCalled();
  });

  test.each([600, 481, 257])("%i karakterlik kimlik izlenmez: normal biten yanıta olay eklenmez", async (uzunluk) => {
    const id = "k".repeat(uzunluk - 2); // JSON'u `uzunluk` karakter
    const { ust, yanit } = kur(istekOzetleri({ jsonrpc: "2.0", id, method: "ping" }));
    const metin = olay({ result: {}, jsonrpc: "2.0", id });
    ust.enqueue(kodla(metin));
    ust.close();
    expect(await yanit.text()).toBe(metin);
  });

  test("256 karakterlik kimlik izlenir", () => {
    expect(istekOzetleri({ jsonrpc: "2.0", id: "k".repeat(254), method: "ping" })).toHaveLength(1);
  });

  test("istek özetleri: bildirim ve yanıtlar sayılmaz, araç adı yalnız tools/call'da", () => {
    expect(
      istekOzetleri([
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: 1, result: {} },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "hesapla" } },
        { jsonrpc: "2.0", id: "a", method: "ping" },
        null,
      ]),
    ).toEqual([{ id: 2, arac: "hesapla" }, { id: "a" }]);
  });
});
