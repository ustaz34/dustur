// Bekçinin isteğe bağlı başlama sınırı (tur 8, Görev 12): çağrı katmanı sınırı bekçiye taşır, vermeyen araçların isteği eskisiyle aynıdır. Düz Node; bekçi ve yanıtlar sahtedir.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { kararAraZarfi, kararGetirZarfi } from "../src/araclar/karar";
import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../src/araclar/mevzuat";
import { resmiGazeteAraZarfi } from "../src/araclar/resmi-gazete";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import { tekCagri, yeniButce, type FederasyonBaglami, type FederasyonManifestleri } from "../src/federasyon";
import { yanitOnbellegi } from "../src/kaynak-onbellek";
import { kunyeDogrula } from "../src/kunye-dogrula";
import type { CagriSonucu } from "../src/tipler";
import aktifJson from "./manifestler/aktif.json";

beforeEach(() => {
  for (const yontem of ["log", "warn", "error"] as const) vi.spyOn(console, yontem).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const BOS: CagriSonucu = { tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [] } };
function baglam(): { ctx: FederasyonBaglami; istekler: CagriIstegi[] } {
  const istekler: CagriIstegi[] = [];
  const kv = { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined };
  const ctx = {
    env: { KUNYE_KV: kv },
    manifestler: aktifJson as unknown as FederasyonManifestleri,
    bekci: () => ({
      cagir: async (i: CagriIstegi) => (istekler.push(i), i.islem === "ara" || i.islem === "mevzuat_ara" ? BOS : ({ tamam: false, sebep: "http_500" } as CagriSonucu)),
      durum: async () => ({ devre: "kapali", son_kanarya: {} }) as BekciDurumu,
    }),
    arsiv: null,
    arkaPlan: () => undefined,
  } as unknown as FederasyonBaglami;
  return { ctx, istekler };
}

test.each([["önbelleksiz", false], ["yanıt önbelleğiyle", true]])("tekCagri sınırı bekçiye taşır, verilmezse alanı hiç yazmaz (%s)", async (_ad, onbellekli) => {
  const { ctx: temel, istekler } = baglam();
  const cagir = async (sinir?: number) => {
    const ctx = onbellekli ? { ...temel, yanitOnbellegi: yanitOnbellegi() } : temel;
    const butce = yeniButce(ctx);
    await tekCagri(ctx, butce, "bedesten", "ara", { sorgu: "x" }, ...(sinir === undefined ? [] : [sinir]));
    butce.birak();
    return istekler.at(-1)!;
  };
  const sinirsiz = await cagir();
  expect(Object.keys(sinirsiz).sort()).toEqual(["anahtar", "govde", "islem", "kaynak"]);
  // Sınır tek uçuş anahtarına ve kaynağa giden gövdeye girmez.
  expect(await cagir(3_000)).toStrictEqual({ ...sinirsiz, baslama_siniri_ms: 3_000 });
  expect(await cagir(0)).toStrictEqual({ ...sinirsiz, baslama_siniri_ms: 0 });
});

test("öbür araçların bekçiye giden isteğinde sınır yoktur", async () => {
  const araclar: [string, (ctx: FederasyonBaglami) => Promise<unknown>][] = [
    ["karar_ara", (c) => kararAraZarfi(c, { metin: "tahliye taahhüdü" })],
    ["karar_getir", (c) => kararGetirZarfi(c, { kimlik: "bedesten:123" })],
    ["mevzuat_ara", (c) => mevzuatAraZarfi(c, { ifade: "kira" })],
    ["mevzuat_getir", (c) => mevzuatGetirZarfi(c, { mevzuat_no: "6098" })],
    ["resmi_gazete_ara", (c) => resmiGazeteAraZarfi(c, { tarih_bas: "2026-12-01", tarih_bit: "2026-12-01" })],
    ["kunye_dogrula", (c) => kunyeDogrula(c, { metin: "Yargıtay 3. Hukuk Dairesi, E. 2019/1234, K. 2020/5678, T. 01.02.2020 kararı" })],
  ];
  for (const [ad, calistir] of araclar) {
    const { ctx, istekler } = baglam();
    await calistir(ctx);
    expect(istekler.length, ad).toBeGreaterThan(0);
    for (const i of istekler) expect(Object.keys(i).sort(), ad).toEqual(["anahtar", "govde", "islem", "kaynak"]);
  }
});

test("sınırı yalnız karşı görüş aracı ile yönetmeliğin ikinci metni verir", () => {
  const kok = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
  const dosyalar = readdirSync(kok, { recursive: true, encoding: "utf8" }).filter((d) => d.endsWith(".ts"));
  const gecen = dosyalar.filter((d) => /baslama_siniri_ms|baslamaSiniriMs|GOV_SIRA_AZAMI_MS/.test(readFileSync(join(kok, d), "utf8"))).map((d) => relative(kok, join(kok, d)).replaceAll("\\", "/"));
  expect(gecen.sort()).toEqual(["araclar/mevzuat.ts", "bekci.ts", "federasyon.ts", "karsi-tez/canli.ts"]);
});
