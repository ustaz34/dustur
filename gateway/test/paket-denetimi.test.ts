// Paket denetiminin (scripts/paket-denetimi.mjs) kuralları, elle kurulmuş küçük paketlerle. Gerçek paketi kuran ve çalıştıran denetim CI'da ayrı adımdır (`npm run paket-denetimi -- --kontrol`). Ağ yok.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build } from "esbuild";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { createMimeMessage } from "../src/bos-moduller/mimetext";
import { jsoncOku } from "./yardimci/jsonc";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const { acilisModulleri, paketSorunlari, SINIRLAR } = await import(/* @vite-ignore */ pathToFileURL(join(GATEWAY, "scripts", "paket-denetimi.mjs")).href);

type Ithal = [yol: string, tur: string];
/** esbuild metafile'ı: modül → çıktıdaki baytı ve içe aktardıkları. Çıktı `index.js`tir. */
const meta = (moduller: Record<string, { bayt: number; ithal?: Ithal[] }>) => ({
  inputs: Object.fromEntries(Object.entries(moduller).map(([yol, { ithal = [] }]) => [yol, { imports: ithal.map(([path, kind]) => ({ path, kind })) }])),
  outputs: { "gecici/index.js": { entryPoint: "src/index.ts", inputs: Object.fromEntries(Object.entries(moduller).map(([yol, { bayt }]) => [yol, { bytesInOutput: bayt }])) } },
});

const PAKET = meta({
  "src/index.ts": { bayt: 10, ithal: [["src/bekci.ts", "import-statement"], ["src/araclar/index.ts", "dynamic-import"], ["cloudflare:workers", "import-statement"]] },
  "src/bekci.ts": { bayt: 20, ithal: [["node_modules/zod/index.js", "import-statement"]] },
  "node_modules/zod/index.js": { bayt: 5, ithal: [["node_modules/zod/ortak.cjs", "require-call"]] },
  "node_modules/zod/ortak.cjs": { bayt: 1 },
  "src/araclar/index.ts": { bayt: 400, ithal: [["src/bekci.ts", "import-statement"], ["src/hukum.ts", "import-statement"]] },
  "src/hukum.ts": { bayt: 300 },
});
const olcum = (ek: object = {}) => ({ meta: PAKET, toplam: 1000, betik: 736, ...ek });

describe("acilisModulleri", () => {
  test("girişten durağan içe aktarmayla ulaşılanlardır; dinamik `import`un ardındakiler sayılmaz", () => {
    expect([...acilisModulleri(PAKET)].sort()).toEqual(["node_modules/zod/index.js", "node_modules/zod/ortak.cjs", "src/bekci.ts", "src/index.ts"]);
  });

  test("dinamik yüklenen modül başka yoldan durağan içe aktarılırsa açılışa girer", () => {
    const m = structuredClone(PAKET);
    m.inputs["src/bekci.ts"]!.imports.push({ path: "src/araclar/index.ts", kind: "import-statement" });
    expect([...acilisModulleri(m)]).toEqual(expect.arrayContaining(["src/araclar/index.ts", "src/hukum.ts"]));
  });

  test("kaynak_katmani_acilista_yuklenmez", async () => {
    // Kapının gerçek içe aktarma ağacı; paketler ve gömülü metinler dışarıda bırakılır (onlar kaynak katmanına ulaşmaz).
    const { metafile } = await build({ absWorkingDir: GATEWAY, entryPoints: ["src/index.ts"], bundle: true, format: "esm", outdir: "gecici", write: false, metafile: true, packages: "external", external: ["*?raw"], logLevel: "silent" });
    const acilis = [...acilisModulleri(metafile)] as string[];
    expect(acilis).toEqual(expect.arrayContaining(["src/index.ts", "src/bekci.ts", "src/manifestler.ts"]));
    expect(acilis.filter((yol) => yol.startsWith("src/kaynak/"))).toEqual(["src/kaynak/sabitler.ts"]);
    expect(acilis).not.toContain("src/uretilen/isci-dogrulayici.mjs");
    // Ağaçta vardır, yalnız ilk çağrıya ertelenmiştir.
    expect(Object.keys(metafile.inputs)).toEqual(expect.arrayContaining(["src/kaynak/cagir.ts", "src/kaynak/adaptorler/bedesten.ts", "src/uretilen/isci-dogrulayici.mjs"]));
  });
});

describe("paketSorunlari", () => {
  test("sınırların içindeki paket temizdir", () => {
    expect(paketSorunlari(olcum())).toEqual([]);
  });

  test("toplam boy, betik boyu ve açılışta çalışan boy ayrı ayrı sınırlıdır; sınırın kendisi geçer", () => {
    expect(paketSorunlari(olcum({ toplam: SINIRLAR.toplam }))).toEqual([]);
    expect(paketSorunlari(olcum({ toplam: SINIRLAR.toplam + 1 }))).toEqual([expect.stringContaining("paketin toplam boyu")]);
    expect(paketSorunlari(olcum({ betik: SINIRLAR.betik + 1 }))).toEqual([expect.stringContaining("betiğin boyu")]);
    const agir = structuredClone(PAKET);
    agir.outputs["gecici/index.js"]!.inputs["src/bekci.ts"]!.bytesInOutput = SINIRLAR.acilis;
    expect(paketSorunlari(olcum({ meta: agir }))).toEqual([expect.stringContaining("açılışta çalışan")]);
  });

  test("pakete girmemesi gereken modül adıyla yazılır; çıktıda baytı yoksa sorun değildir", () => {
    const istemci = "../node_modules/@modelcontextprotocol/client/dist/index.mjs";
    for (const yol of [istemci, "node_modules/@modelcontextprotocol/server/dist/index.mjs", "src/uretilen/kurallar.json?raw", "src/uretilen/kenar-basliklari.json", "src/uretilen/kenar-basliklari.sikisik.json?raw", "src/uretilen/manifestler.json", "node_modules/unpdf/dist/pdfjs.mjs", "src/uretilen/pdfjs.mjs", "src/karsi-tez/bolum.ts", "src/uretilen/konu-yeri.mjs", "src/kaynak/sema.ts", "src/uretilen/isci-dogrulayici.mjs", "src/uretilen/govde-semasi.mjs", "src/araclar/tarihce-govde.ts", "src/araclar/mevzuat-takip-govde.ts", "src/uretilen/tarihce.mjs", "src/yeni-protokol.ts", "src/uretilen/yeni-protokol.mjs", "src/yetenekler.ts", "src/uretilen/yetenekler.mjs", "yetenekler/emsal-karar/SKILL.md?raw"]) {
      const m = meta({ "src/index.ts": { bayt: 10 }, [yol]: { bayt: 7 } });
      expect(paketSorunlari(olcum({ meta: m })), yol).toEqual([expect.stringContaining(yol.replace(/^.*node_modules\//, ""))]);
    }
    expect(paketSorunlari(olcum({ meta: meta({ "src/index.ts": { bayt: 10 }, [istemci]: { bayt: 0 } }) }))).toEqual([]);
    // Küçük JSON'lar ve SDK v1 serbesttir.
    expect(paketSorunlari(olcum({ meta: meta({ "src/index.ts": { bayt: 10 }, "node_modules/ajv/dist/refs/data.json": { bayt: 7 }, "node_modules/@modelcontextprotocol/sdk/dist/esm/types.js": { bayt: 7 } }) }))).toEqual([]);
  });

  test("zod_dilleri_betige_girmez: yalnız İngilizce iletiler kalır, kapı başka dil istemez", async () => {
    const ayar = "wrangler.jsonc `alias`";
    for (const yol of ["node_modules/zod/v4/locales/index.js", "../node_modules/zod/v4/locales/tr.js"]) {
      expect(paketSorunlari(olcum({ meta: meta({ "src/index.ts": { bayt: 10 }, [yol]: { bayt: 7 } }) })), yol).toEqual([`${yol.replace(/^.*node_modules\//, "")} betiğe girmiş (${ayar} çalışmıyor)`]);
    }
    expect(paketSorunlari(olcum({ meta: meta({ "src/index.ts": { bayt: 10 }, "node_modules/zod/v4/locales/en.js": { bayt: 7 }, "src/bos-moduller/zod-dilleri.ts": { bayt: 7 } }) }))).toEqual([]);
    // Yerine geçen modül İngilizceyi aynen verir; kapının kodunda `z.locales` geçmez.
    const { alias } = jsoncOku(readFileSync(join(GATEWAY, "wrangler.jsonc"), "utf-8")) as { alias: Record<string, string> };
    expect(alias["../locales/index.js"]).toBe("./src/bos-moduller/zod-dilleri.ts");
    expect(Object.entries(await import("../src/bos-moduller/zod-dilleri"))).toEqual([["en", z.locales.en]]);
    const kaynaklar = readdirSync(join(GATEWAY, "src"), { recursive: true, encoding: "utf-8" }).filter((ad) => ad.endsWith(".ts") && !ad.includes("bos-moduller"));
    expect(kaynaklar.filter((ad) => /\blocales\b/.test(readFileSync(join(GATEWAY, "src", ad), "utf-8")))).toEqual([]);
  });

  test("mimetext_betige_girmez", () => {
    // wrangler.jsonc'den `alias` satırı silinmiş paket: `agents` asıl modülü ve onun `mime-db`sini getirir.
    const mimetext = "../node_modules/mimetext/dist/mimetext.node.es.js";
    const mimeDb = "../node_modules/mimetext/node_modules/mime-db/db.json";
    const aliassiz = meta({
      "src/index.ts": { bayt: 10, ithal: [["../node_modules/agents/dist/email-agent.js", "import-statement"]] },
      "../node_modules/agents/dist/email-agent.js": { bayt: 5, ithal: [[mimetext, "dynamic-import"]] },
      [mimetext]: { bayt: 7, ithal: [[mimeDb, "require-call"]] },
      [mimeDb]: { bayt: 9 },
      "node_modules/mime-db/db.json": { bayt: 9 },
    });
    expect(paketSorunlari(olcum({ meta: aliassiz }))).toEqual(["mimetext/dist/mimetext.node.es.js", "mimetext/node_modules/mime-db/db.json", "mime-db/db.json"].map((ad) => `${ad} betiğe girmiş (wrangler.jsonc \`alias\` çalışmıyor)`));
    // Yerine geçen boş modül serbesttir; çağrılırsa açık hata verir.
    const { alias } = jsoncOku(readFileSync(join(GATEWAY, "wrangler.jsonc"), "utf-8")) as { alias: Record<string, string> };
    expect(alias.mimetext).toBe("./src/bos-moduller/mimetext.ts");
    expect(paketSorunlari(olcum({ meta: meta({ "src/index.ts": { bayt: 10 }, "src/bos-moduller/mimetext.ts": { bayt: 7 } }) }))).toEqual([]);
    expect(() => createMimeMessage()).toThrow("mimetext");
  });

  test("açılışta çalışan kaynak katmanı sorundur; dinamik `import`un ardındaysa değildir", () => {
    const katman = ["src/kaynak/cagir.ts", "src/kaynak/adaptorler/aym.ts", "src/kaynak/istemci.ts", "src/kaynak/html.ts", "src/kaynak/pdf.ts"];
    const kur = (tur: string) => meta({ "src/index.ts": { bayt: 10, ithal: katman.map((yol): Ithal => [yol, tur]) }, ...Object.fromEntries(katman.map((yol) => [yol, { bayt: 7 }])) });
    expect(paketSorunlari(olcum({ meta: kur("dynamic-import") }))).toEqual([]);
    expect(paketSorunlari(olcum({ meta: kur("import-statement") })).sort()).toEqual([...katman].sort().map((yol) => expect.stringContaining(`${yol} açılışta çalışıyor`)));
    // Bekçinin açılışta okuduğu sabitler serbesttir.
    expect(paketSorunlari(olcum({ meta: meta({ "src/index.ts": { bayt: 10, ithal: [["src/kaynak/sabitler.ts", "import-statement"]] }, "src/kaynak/sabitler.ts": { bayt: 1 } }) }))).toEqual([]);
  });
});
