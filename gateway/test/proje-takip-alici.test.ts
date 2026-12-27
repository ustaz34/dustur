// Node alıcı örneği (`tools/proje-takip/alici/node.mjs`; tasarım 2026-12-27 proje aboneliği §8.2, K8). İmza üretim kodundandır (`imza.ts`); Python ikizinin sınaması `adapters-tr/tests/test_bildirim_alicisi.py`dedir.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { anahtarUret, imzala, ozelAnahtar } from "../kaplar/bildirim/src/imza";

const { aliciKur, bellekDeposu, dosyaDeposu, sinamaYaniti, sunucuKur } = await import(new URL("../../tools/proje-takip/alici/node.mjs", import.meta.url).href);

const UC = "uc_ornek";
const SIMDI = Date.parse("2027-01-14T04:43:00Z");
const GUN_MS = 86_400_000;
const HABER = { type: "mevzuat.haber", timestamp: "2027-01-14T04:43:00.000Z", data: { id: "rg:2027-01-14/0/1:p1", asama: "yayimlandi", baslik: "Kişisel Verilerin Korunması «ğüşıöç»" } };

let a: { ozel: string; acik: string };
let b: { ozel: string; acik: string };
beforeAll(async () => {
  a = await anahtarUret();
  b = await anahtarUret();
});

type Mesaj = { basliklar: Record<string, string>; govde: Buffer };
async function mesaj(govde: unknown = HABER, { id = "rg:2027-01-14/0/1:p1", an = SIMDI, uc = UC, ozel = [a.ozel] }: { id?: string; an?: number; uc?: string; ozel?: string[] } = {}): Promise<Mesaj> {
  const metin = typeof govde === "string" ? govde : JSON.stringify(govde);
  const zaman = Math.floor(an / 1_000);
  const imzalar = await Promise.all(ozel.map(async (o) => imzala(await ozelAnahtar(o), { uc, id, zaman, govde: metin })));
  return { basliklar: { "webhook-id": id, "webhook-timestamp": String(zaman), "webhook-signature": imzalar.join(" ") }, govde: Buffer.from(metin) };
}
type Gelen = { id: string; tur: string; veri: unknown; taninan: boolean };
function kur(ek: { anahtarlar?: string[]; depo?: unknown; isle?: (g: Gelen) => unknown } = {}) {
  const gelen: Gelen[] = [];
  const saat = { an: SIMDI };
  const alici = aliciKur({ uc: UC, anahtarlar: [a.acik], isle: (g: Gelen) => void gelen.push(g), simdi: () => saat.an, ...ek });
  return { alici, gelen, saat, yolla: (m: Mesaj): Promise<{ kod: number; yanit?: unknown }> => alici.karsila(m.basliklar, m.govde) };
}

describe("doğrulama", () => {
  test("doğru mesaj kabul edilir ve bir kez işlenir; yinelenene 200 döner", async () => {
    const { gelen, yolla } = kur();
    const m = await mesaj();
    expect(await yolla(m)).toEqual({ kod: 200 });
    expect(await yolla(m)).toEqual({ kod: 200 });
    expect(await yolla(await mesaj(HABER, { an: SIMDI + 60_000 }))).toEqual({ kod: 200 }); // yeniden deneme: aynı kimlik, yeni imza
    expect(gelen).toEqual([{ id: "rg:2027-01-14/0/1:p1", tur: "mevzuat.haber", veri: HABER.data, taninan: true }]);
  });

  test("belirtimin örnek imzası doğrulanır", async () => {
    const acik = ["whpk", "uWKK13PfwqyOgrqT0OrWKcS2uVD7e89+oUKnkoPjx7w="].join("_");
    const govde = '{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}';
    const gelen: Gelen[] = [];
    const alici = aliciKur({ uc: "ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb", anahtarlar: [acik], isle: (g: Gelen) => void gelen.push(g), simdi: () => 1_674_087_231_000 });
    const basliklar = {
      "webhook-id": "msg_2KWPBgLlAfxdpx2AI54pPJ85f4W",
      "webhook-timestamp": "1674087231",
      "webhook-signature": "v2a,kG9XaxZjAEpKB8KeQQb5G1Xp73YH5Rf5gxoWe7cg1kYMiyspdtZXe9w+dAwKeOurAwxfqmlOG/QR4m9s37DzAg==",
    };
    expect((await alici.karsila(basliklar, Buffer.from(govde))).kod).toBe(200);
    expect(gelen[0]!.taninan).toBe(false);
  });

  test("bir baytı değişmiş gövde, kimlik, zaman ya da imza reddedilir", async () => {
    const { gelen, yolla } = kur();
    const m = await mesaj();
    const govde = Buffer.from(m.govde);
    govde[20]! ^= 1;
    const imza = m.basliklar["webhook-signature"]!;
    const bozuklar: Mesaj[] = [
      { ...m, govde },
      { ...m, basliklar: { ...m.basliklar, "webhook-id": "rg:2027-01-14/0/2:p1" } },
      { ...m, basliklar: { ...m.basliklar, "webhook-timestamp": String(SIMDI / 1_000 + 1) } },
      { ...m, basliklar: { ...m.basliklar, "webhook-signature": imza.slice(0, 10) + (imza[10] === "A" ? "B" : "A") + imza.slice(11) } },
      { ...m, basliklar: { ...m.basliklar, "webhook-signature": imza.replace("v2a,", "v1a,") } },
      { ...m, basliklar: { ...m.basliklar, "webhook-signature": "" } },
      { ...m, basliklar: {} },
    ];
    for (const x of bozuklar) expect(await yolla(x)).toEqual({ kod: 401 });
    expect(gelen).toEqual([]);
  });

  test("beş dakikadan eski ya da ileri mesaj reddedilir", async () => {
    const { yolla } = kur();
    expect((await yolla(await mesaj(HABER, { an: SIMDI - 301_000 }))).kod).toBe(401);
    expect((await yolla(await mesaj(HABER, { an: SIMDI + 301_000 }))).kod).toBe(401);
    expect((await yolla(await mesaj(HABER, { an: SIMDI - 299_000 }))).kod).toBe(200);
  });

  test("bilinmeyen anahtar ve başka uca giden mesaj reddedilir", async () => {
    const { yolla } = kur();
    expect((await yolla(await mesaj(HABER, { ozel: [b.ozel] }))).kod).toBe(401);
    expect((await yolla(await mesaj(HABER, { uc: "uc_baska" }))).kod).toBe(401);
  });

  test("anahtar yenilenirken eski ya da yeni anahtarı bilen alıcı kabul eder", async () => {
    const m = await mesaj(HABER, { ozel: [b.ozel, a.ozel] });
    expect((await kur().yolla(m)).kod).toBe(200);
    expect((await kur({ anahtarlar: [b.acik] }).yolla(m)).kod).toBe(200);
    expect((await kur({ anahtarlar: [b.acik, a.acik] }).yolla(await mesaj())).kod).toBe(200);
  });

  test("bozuk ayar baştan reddedilir", () => {
    expect(() => kur({ anahtarlar: [] })).toThrow(TypeError);
    expect(() => kur({ anahtarlar: [a.ozel] })).toThrow(/whpk_/);
  });
});

describe("mesaj türleri", () => {
  test("sınamaya uç kimliğiyle hesaplanan yanıt döner; yinelenince de", async () => {
    expect(sinamaYaniti(UC, "deneme")).toBe("6NAarg301jNS/Hd58RzpYXS9ctYJr9lGfz/artVq/Qo=");
    const { gelen, yolla } = kur();
    const m = await mesaj({ type: "takip.sinama", data: { deger: "deneme" } }, { id: "sinama:1" });
    const beklenen = { kod: 200, yanit: { dogrulama: "6NAarg301jNS/Hd58RzpYXS9ctYJr9lGfz/artVq/Qo=" } };
    expect(await yolla(m)).toEqual(beklenen);
    expect(await yolla(m)).toEqual(beklenen);
    expect(gelen).toEqual([]);
    // İmzasız sınama yanıtlanmaz.
    expect(await yolla({ ...m, basliklar: { ...m.basliklar, "webhook-signature": "v2a,x" } })).toEqual({ kod: 401 });
  });

  test("durum ve nabız tanınır; tanınmayan tür atılmaz, kaydedilir", async () => {
    const { gelen, yolla } = kur();
    for (const [i, type] of ["takip.durum", "takip.nabiz", "takip.yeni_tur"].entries()) expect((await yolla(await mesaj({ type, data: {} }, { id: `m${i}` }))).kod).toBe(200);
    expect(gelen.map((g) => [g.tur, g.taninan])).toEqual([["takip.durum", true], ["takip.nabiz", true], ["takip.yeni_tur", false]]);
  });

  test("imzası doğru ama JSON olmayan gövde 400 döner", async () => {
    for (const govde of ["{", "[]", "null", '{"data":{}}']) expect((await kur().yolla(await mesaj(govde))).kod).toBe(400);
  });

  test("program hata verirse 500 döner; yeniden yollanan mesaj işlenir", async () => {
    let bozuk = true;
    const islenen: string[] = [];
    const { yolla } = kur({
      isle: ({ id }) => {
        if (bozuk) throw new Error("veritabanı kapalı");
        islenen.push(id);
      },
    });
    const m = await mesaj();
    expect((await yolla(m)).kod).toBe(500);
    bozuk = false;
    expect((await yolla(m)).kod).toBe(200);
    expect((await yolla(m)).kod).toBe(200);
    expect(islenen).toHaveLength(1);
  });

  test("aynı anda gelen iki kopya bir kez işlenir", async () => {
    let n = 0;
    const { yolla } = kur({ isle: async () => void (n++, await new Promise((r) => setTimeout(r, 20))) });
    const m = await mesaj();
    expect((await Promise.all([yolla(m), yolla(m)])).map((y) => y.kod)).toEqual([200, 200]);
    expect(n).toBe(1);
  });
});

describe("nabız", () => {
  test("sekiz gün nabız gelmezse uyarır; nabız gelince susar", async () => {
    const { alici, saat, yolla } = kur();
    expect(alici.nabizDenetle()).toBeNull();
    saat.an += 8 * GUN_MS - 1;
    expect(alici.nabizDenetle()).toBeNull();
    saat.an += 1;
    expect(alici.nabizDenetle()).toContain("8 gündür nabız gelmedi");
    await yolla(await mesaj(HABER, { an: saat.an }));
    expect(alici.nabizDenetle()).not.toBeNull();
    await yolla(await mesaj({ type: "takip.nabiz", data: { son_okuma: null } }, { id: "nabiz:1", an: saat.an }));
    expect(alici.nabizDenetle()).toBeNull();
    saat.an += 8 * GUN_MS;
    expect(alici.nabizDenetle()).not.toBeNull();
  });
});

describe("depo", () => {
  let dizin: string;
  beforeAll(() => void (dizin = mkdtempSync(join(tmpdir(), "alici-"))));
  afterAll(() => rmSync(dizin, { recursive: true, force: true }));

  test("yeniden başlayan program görülen mesajı ve nabız başlangıcını unutmaz", async () => {
    const yol = join(dizin, "durum.json");
    const m = await mesaj();
    await kur({ depo: dosyaDeposu(yol) }).yolla(m);
    const ikinci = kur({ depo: dosyaDeposu(yol) });
    expect((await ikinci.yolla(m)).kod).toBe(200);
    expect(ikinci.gelen).toEqual([]);
    expect(JSON.parse(readFileSync(yol, "utf-8")).baslangic).toBe(SIMDI);
  });

  test("bozuk depo boş sayılmaz", () => {
    const yol = join(dizin, "bozuk.json");
    writeFileSync(yol, "{");
    expect(() => kur({ depo: dosyaDeposu(yol) })).toThrow();
  });

  test("200 günden eski kimlikler silinir", async () => {
    const depo = bellekDeposu();
    const { saat, yolla } = kur({ depo });
    await yolla(await mesaj());
    saat.an += 201 * GUN_MS;
    await yolla(await mesaj(HABER, { id: "yeni", an: saat.an }));
    expect(Object.keys(depo.oku().gorulen)).toEqual(["yeni"]);
  });
});

test("HTTP: sınama yanıtı application/json'dur, büyük gövde ve başka yöntem reddedilir", async () => {
  const { alici } = kur();
  const sunucu = sunucuKur(alici);
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  const adres = `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}/`;
  try {
    const m = await mesaj({ type: "takip.sinama", data: { deger: "deneme" } }, { id: "sinama:1" });
    const y = await fetch(adres, { method: "POST", headers: m.basliklar, body: new Uint8Array(m.govde) });
    expect(y.status).toBe(200);
    expect(y.headers.get("content-type")).toBe("application/json");
    expect(await y.json()).toEqual({ dogrulama: "6NAarg301jNS/Hd58RzpYXS9ctYJr9lGfz/artVq/Qo=" });
    expect((await fetch(adres)).status).toBe(405);
    expect((await fetch(adres, { method: "POST", body: "x".repeat(70_000) })).status).toBe(413);
  } finally {
    sunucu.closeAllConnections();
    sunucu.close();
  }
});
