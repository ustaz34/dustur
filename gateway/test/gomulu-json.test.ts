// Büyük gömülü JSON'lar pakete metin olarak girer ve ilk kullanımda ayrıştırılır (src/gomulu-json.ts): açılışta ne derlenir ne ayrıştırılır. Ağ yok.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterEach, describe, expect, test, vi } from "vitest";

import { gomuluJson } from "../src/gomulu-json";
import { jsoncOku } from "./yardimci/jsonc";

const { paketSorunlari }: any = await import(/* @vite-ignore */ pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "paket-denetimi.mjs")).href);

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");

afterEach(() => void vi.restoreAllMocks());

describe("gomuluJson", () => {
  test("metin ilk çağrıya kadar ayrıştırılmaz, sonra bir kez ayrıştırılır ve hep aynı nesne döner", () => {
    const ayristir = vi.spyOn(JSON, "parse");
    const oku = gomuluJson<{ a: number[] }>('{"a":[1,2]}');
    expect(ayristir).not.toHaveBeenCalled();
    const ilk = oku();
    expect(ilk).toEqual({ a: [1, 2] });
    expect(oku()).toBe(ilk);
    expect(ayristir).toHaveBeenCalledTimes(1);
  });

  test("`kur` verilirse tablo ilk çağrıda bir kez kurulur", () => {
    const kur = vi.fn((sozcukler: string[]) => new Set(sozcukler));
    const oku = gomuluJson('["a","b"]', kur);
    expect(kur).not.toHaveBeenCalled();
    expect([...oku()]).toEqual(["a", "b"]);
    expect(oku()).toBe(oku());
    expect(kur).toHaveBeenCalledTimes(1);
  });

  test("`rules` satırını bilmeyen paketleyici (düz esbuild) JSON'u nesne verir: olduğu gibi döner", () => {
    const nesne = { a: 1 };
    expect(gomuluJson<{ a: number }>(nesne)()).toBe(nesne);
  });
});

describe("büyük gömülü JSON'lar", () => {
  /** Bu boydan büyük JSON, JS olarak derlenmez. Boy, betiğe girdiği gibi boşluksuz ölçülür. */
  const SINIR = 64 * 1024;
  const dosyalar = (dizin: string): string[] => readdirSync(dizin, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? dosyalar(join(dizin, d.name)) : [join(dizin, d.name)]));
  const KAYNAKLAR = dosyalar(join(GATEWAY, "src")).filter((d) => d.endsWith(".ts"));
  /** `import type` pakete girmez: sayılmaz. */
  const icerik = (yol: string): string => readFileSync(yol, "utf-8").replace(/^import type .*$/gmu, "");

  test("yalnız `?raw` ile içe aktarılır", () => {
    const buyukler = readdirSync(join(GATEWAY, "src", "uretilen")).filter((ad) => ad.endsWith(".json") && Buffer.byteLength(JSON.stringify(JSON.parse(readFileSync(join(GATEWAY, "src", "uretilen", ad), "utf-8")))) > SINIR);
    expect(buyukler.sort()).toEqual(["kenar-basliklari.json", "kenar-basliklari.sikisik.json", "konu-sozlugu.json", "kurallar.json", "manifestler.json", "sureler.json"]);
    const metinler = KAYNAKLAR.map((d) => [relative(GATEWAY, d), icerik(d)] as const);
    for (const ad of buyukler) {
      // `kenar-basliklari.json` depoda okunmak içindir: kapı onun sıkıştırılmış kopyasını okur.
      expect(metinler.filter(([, m]) => m.includes(`uretilen/${ad}?raw"`)).length, ad).toBe(ad === "kenar-basliklari.json" ? 0 : 1);
      expect(metinler.filter(([, m]) => m.includes(`uretilen/${ad}"`)).map(([d]) => d), ad).toEqual([]);
    }
  });

  // Metin modülü olan her dosyayı paket denetimi de tanır: betiğe girerse (`rules` çalışmıyor, biri `?raw`sız içe aktarmış) adıyla söyler.
  test("`?raw` ile içe aktarılan her JSON'u paket denetimi betikte görünce yazar; hiçbiri `?raw`sız içe aktarılmaz", () => {
    const metinler = KAYNAKLAR.map((d) => ({ d, m: icerik(d) }));
    const hamlar = metinler.flatMap(({ d, m }) => [...m.matchAll(/^import \w+ from "(\.[^"]+\.json)\?raw";$/gmu)].map((x) => relative(GATEWAY, resolve(dirname(d), x[1]!)).replaceAll("\\", "/")));
    // Dördü bir sözlüğün parçasıdır: `karar-sozluk.json` ve `spk-sozluk.json` `reklam-sozluk.json`a, `tihek-sozluk.json` ikisine ektir; aynı dosya birden çok yerden okunur.
    expect([...new Set(hamlar)].sort()).toEqual(["src/doktrin/dergiler.json", "src/i-kokleri.json", "src/kaynak/karar-sozluk.json", "src/kaynak/reklam-sozluk.json", "src/kaynak/spk-sozluk.json", "src/kaynak/tihek-sozluk.json", "src/kucuk-kanun-nolari.json", ...["html-varliklari", "kenar-basliklari.sikisik", "konu-sozlugu", "kurallar", "manifestler", "sapka-sozlugu", "sureler"].map((ad) => `src/uretilen/${ad}.json`)]);
    for (const yol of hamlar) {
      const meta = { inputs: { "src/index.ts": { imports: [] }, [yol]: { imports: [] } }, outputs: { "index.js": { entryPoint: "src/index.ts", inputs: { "src/index.ts": { bytesInOutput: 1 }, [yol]: { bytesInOutput: 1 } } } } };
      expect(paketSorunlari({ meta, toplam: 2, betik: 2 }), yol).toEqual([expect.stringContaining(yol)]);
      expect(metinler.filter(({ m }) => m.includes(`${yol.replace(/^.*\//u, "/")}"`)).map(({ d }) => relative(GATEWAY, d)), yol).toEqual([]);
    }
  });

  // Modül yüklenirken ayrıştırılsaydı açılıştan kaçırılan iş ilk içe aktarmaya taşınırdı.
  test("veri tabloları modül yüklenince değil ilk kullanımda, bir kez ayrıştırılır", async () => {
    const oku = (yol: string): string => readFileSync(join(GATEWAY, "src", yol), "utf-8").replaceAll("\r\n", "\n");
    const kullan: [string, () => Promise<() => unknown>][] = [
      ["uretilen/html-varliklari.json", async () => { const { htmlMetne } = await import("../src/kaynak/html"); return () => htmlMetne("<p>&ccedil;</p>"); }],
      ["uretilen/sapka-sozlugu.json", async () => { const { ikinciArama } = await import("../src/mevzuat-adi"); return () => ikinciArama("Hakimler Kanunu", "+Hakimler +Kanunu"); }],
      ["i-kokleri.json", async () => { const { aramaIfadesi } = await import("../src/arama-ifadesi"); return () => aramaIfadesi("KIRA TESPITI", { kip: "zorunlu" }); }],
      ["kucuk-kanun-nolari.json", async () => { const { kanunNosuOlabilir } = await import("../src/mevzuat-adi"); return () => kanunNosuOlabilir("657"); }],
      ["kaynak/reklam-sozluk.json", async () => { const { gerekceyiSuz } = await import("../src/kaynak/reklam-bulteni"); return () => gerekceyiSuz("Karar verilmiştir."); }],
      ["kaynak/karar-sozluk.json", async () => { const { karariSuz } = await import("../src/kaynak/karar-suzgeci"); return () => karariSuz("Karar verilmiştir."); }],
      ["kaynak/tihek-sozluk.json", async () => { const { tihekSozcukleri } = await import("../src/kaynak/karar-suzgeci"); return () => tihekSozcukleri("Karar verilmiştir."); }],
      ["doktrin/dergiler.json", async () => { const { dergiler } = await import("../src/doktrin/dergiler"); return () => dergiler(); }],
    ];
    for (const [yol, yukle] of kullan) {
      const metin = oku(yol);
      vi.resetModules();
      const ayristir = vi.spyOn(JSON, "parse");
      const kac = (): number => ayristir.mock.calls.filter(([m]) => typeof m === "string" && m.replaceAll("\r\n", "\n") === metin).length;
      const is = await yukle();
      expect(kac(), `${yol}: yüklenince`).toBe(0);
      is();
      is();
      expect(kac(), `${yol}: iki kullanımda`).toBe(1);
      ayristir.mockRestore();
    }
  });

  // HTML tablosunu Python üreticisi bayt bayt denetler (`adapters-tr/tests/test_altin_guncel.py`), dergi listesini `test/doktrin/ayristir.test.ts`; bu liste elle yazılır ve başka yerde denetlenmez.
  test("i-kokleri.json: 355 kök, küçük harfli; `İ`siz büyük yazımı aynı olan iki kök yoktur (sonraki öncekini ezerdi)", () => {
    const kokler = (JSON.parse(readFileSync(join(GATEWAY, "src", "i-kokleri.json"), "utf-8")) as string[]).flatMap((s) => s.split(" "));
    expect(kokler).toHaveLength(355);
    for (const k of kokler) expect(k).toMatch(/^[a-zçğıöşü]{2,}\$?$/u);
    expect(new Set(kokler.map((k) => k.replaceAll("ı", "i"))).size).toBe(355);
  });

  test("wrangler.jsonc `?raw` JSON'larını metin modülü yapar", () => {
    const { rules } = jsoncOku(readFileSync(join(GATEWAY, "wrangler.jsonc"), "utf-8")) as { rules?: unknown };
    expect(rules).toContainEqual({ type: "Text", globs: ["**/*.json?raw"], fallthrough: true });
  });
});
