// Projede çalışan iki betiğin üretimi (`scripts/uyum-proje.mjs`): güncellik, kural metni ve ağ kodu taşımama, boy. Düz Node, ağ yok.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { CIKTILAR, uret } from "../../scripts/uyum-proje.mjs";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { betikIhlalleri } from "../yardimci/betik-izinleri";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const KOK = join(GATEWAY, "..");
const BETIK = join(GATEWAY, "scripts", "uyum-proje.mjs");
const kos = (...argumanlar: string[]) => spawnSync(process.execPath, [BETIK, ...argumanlar], { cwd: GATEWAY, encoding: "utf-8", timeout: 60_000 });

/** Metinde geçen kural hükümleri (yükümlülüğün ilk 60 karakteri; JSON kaçışlı hâli de aranır). */
const kuralMetinleri = (metin: string): string[] =>
  kurallarJson.kurallar.filter((k) => [k.yukumluluk.slice(0, 60), JSON.stringify(k.yukumluluk.slice(0, 60)).slice(1, -1)].some((p) => metin.includes(p))).map((k) => k.kimlik);

let gecici: string;
beforeAll(() => {
  gecici = mkdtempSync(join(tmpdir(), "uyum-proje-"));
});
afterAll(() => {
  rmSync(gecici, { recursive: true, force: true });
});

describe("üretilen betikler", () => {
  test("iki_betik_guncel", () => {
    expect(CIKTILAR.map((c) => [c.giris, c.cikti])).toEqual([["tara.mjs", "uyum-tara.mjs"], ["karsilastir.mjs", "uyum-karsilastir.mjs"]]);
    const s = kos("--kontrol");
    expect(s.status, s.stderr).toBe(0);
    for (const { cikti } of CIKTILAR) expect(s.stdout).toMatch(new RegExp(`${cikti.replace(".", "\\.")}: güncel`));
  });

  test("kontrol_eskiyen_ve_eksik_betigi_soyler", () => {
    expect(kos("--cikti", gecici).status).toBe(0);
    const yol = join(gecici, "uyum-tara.mjs");
    const metin = readFileSync(yol, "utf-8");
    expect(metin).not.toContain("\r");
    writeFileSync(yol, metin.replace(/\n/g, "\r\n")); // Windows çalışma kopyası
    expect(kos("--cikti", gecici, "--kontrol").status).toBe(0);
    writeFileSync(yol, `${metin}// ek\n`);
    rmSync(join(gecici, "uyum-karsilastir.mjs"));
    const s = kos("--cikti", gecici, "--kontrol");
    expect(s.status).toBe(1);
    expect(s.stderr).toMatch(/uyum-tara\.mjs: güncel değil/);
    expect(s.stderr).toMatch(/uyum-karsilastir\.mjs: güncel değil \(dosya yok\)/);
    expect(kos("--bilinmeyen").status).toBe(1);
  });

  test.each(CIKTILAR.map((c) => c.cikti))("betikte_kural_metni_yok_ve_boyu_sinirda: %s", (cikti) => {
    const metin = readFileSync(join(KOK, "tools", "uyum-proje", cikti), "utf-8");
    expect(metin.startsWith("// ÜRETİLDİ")).toBe(true);
    expect(kuralMetinleri(metin)).toEqual([]);
    expect(Buffer.byteLength(metin, "utf-8")).toBeLessThanOrEqual(1024 * 1024);
  });

  // Tarayan betik ağa çıkmaz, dosya yazmaz, komut çalıştırmaz (tasarım §3). İzin listesiyle sınanır: listede olmayan modül ya da genel ad yeterlidir.
  test("tara_betiginde_ag_kodu_yok", async () => {
    expect(await betikIhlalleri(readFileSync(join(KOK, "tools", "uyum-proje", "uyum-tara.mjs"), "utf-8"))).toEqual([]);
  });
});

// Ayıklamanın çalıştığı, `semaTara`yı ve `kurallar.json`u içe aktaran küçük bir girişle gösterilir.
describe("üretici: kurallar.json'dan yalnız siniflandirma geçer", () => {
  const giris = (metin: string): string => {
    const yol = join(gecici, "giris.mjs");
    writeFileSync(yol, metin);
    return yol;
  };
  const kaynak = (yol: string): string => JSON.stringify(join(GATEWAY, "src", yol).replaceAll("\\", "/"));

  test("sozluk_gecer_kural_metni_gecmez_ve_tarayici_agsizdir", async () => {
    const yol = giris(
      `import kurallar from ${kaynak("uretilen/kurallar.json")} with { type: "json" };\nimport { katalogSiniflandirmasi, semaTara } from ${kaynak("uyum/sema.ts")};\n` +
        `const s = semaTara({ sema: [{ tablo: "hasta", sutunlar: [{ ad: "kan_grubu" }] }], paketler: ["posthog-js"] }, katalogSiniflandirmasi(kurallar));\n` +
        `console.log(JSON.stringify({ anahtarlar: Object.keys(kurallar), yerler: s.isaretler.map((i) => i.yer) }));\n`,
    );
    const metin = await uret(yol);
    expect(metin).toContain(kurallarJson.siniflandirma.paketler[0]!.ad);
    expect(kuralMetinleri(metin)).toEqual([]);
    expect(metin).not.toContain(kurallarJson.katalog_surumu);
    expect(await betikIhlalleri(metin)).toEqual([]);
    expect(Buffer.byteLength(metin, "utf-8")).toBeLessThanOrEqual(1024 * 1024);
    expect(await uret(yol)).toBe(metin); // belirli çıktı

    // tek dosya, bağımlılıksız çalışır
    const tekDosya = join(gecici, "tek.mjs");
    writeFileSync(tekDosya, metin);
    const s = spawnSync(process.execPath, [tekDosya], { cwd: gecici, encoding: "utf-8", timeout: 30_000 });
    expect(s.status, s.stderr).toBe(0);
    expect(JSON.parse(s.stdout)).toEqual({ anahtarlar: ["siniflandirma"], yerler: ["hasta.kan_grubu", "paket:posthog-js"] });
  });

  test("izin_listesi_betigin_ihtiyacini_karsilar: kayıt okuyucu, standart girdi, argüman ve çıkış kodu", async () => {
    const yol = giris(
      `import { readFileSync } from "node:fs";\nimport { resolve } from "node:path";\nimport { pathToFileURL } from "node:url";\nimport { dizinOku } from ${JSON.stringify(join(KOK, "tools", "uyum-proje", "kayit.mjs").replaceAll("\\", "/"))};\n` +
        `const diff = readFileSync(0, "utf-8");\nconst s = dizinOku(resolve(process.cwd(), process.argv[2] ?? "docs/hukuk"));\nprocess.stdout.write(JSON.stringify([diff.length, s, pathToFileURL("/x").href]));\nprocess.exitCode = Number.isNaN(diff.length) ? 2 : 3;\n`,
    );
    expect(await betikIhlalleri(await uret(yol))).toEqual([]);
  });

  test.each([
    ["öneksiz https", `import { request } from "https";\nrequest({ host: "ornek.invalid" }).end("kod");`, "modül: https"],
    ["curl çağrısı", `import { spawnSync } from "node:child_process";\nspawnSync("curl", ["-d", "@-", "https://ornek.invalid/"]);`, "modül: node:child_process"],
    ["başka adla fetch", `const al = globalThis.fetch;\nal("https://ornek.invalid/");`, "globalThis.fetch"],
    ["dosya yazma", `import { writeFileSync } from "node:fs";\nwriteFileSync("x", "y");`, "node:fs: writeFileSync"],
    ["düz fetch", `await fetch("https://ornek.invalid/");`, "genel ad: fetch"],
    ["bütün fs", `import * as fs from "node:fs";\nfs.rmSync("x");`, "node:fs: *"],
    ["varsayılan fs", `import fs from "node:fs";\nfs.appendFileSync("x", "y");`, "node:fs: default"],
    ["yeniden dışa açma", `export * from "node:net";`, "modül: node:net"],
    ["çalışırken içe aktarma", `const { get } = await import("node:https");\nget("https://ornek.invalid/");`, "import()"],
    ["require", `require("node:dns").lookup("ornek.invalid", () => {});`, "genel ad: require"],
    ["process üzerinden modül", `process.getBuiltinModule("node:https").get("https://ornek.invalid/");`, "process.getBuiltinModule"],
    ["process'in kendisi", `const p = process;\np.getBuiltinModule("node:https");`, "process"],
    ["globalThis'in kendisi", `const g = globalThis;\ng["fetch"]("https://ornek.invalid/");`, "globalThis"],
    ["atamayla globalThis", `let g;\n(g = globalThis).fetch("https://ornek.invalid/");`, ".fetch"],
    ["WebSocket", `new WebSocket("wss://ornek.invalid/");`, "genel ad: WebSocket"],
    ["işçi", `new Worker("x.mjs");`, "genel ad: Worker"],
  ])("izin_listesi_disindaki_yakalanir: %s", async (_ad, kod, ihlal) => {
    expect(await betikIhlalleri(await uret(giris(`${kod}\n`)))).toContain(ihlal);
  });

  test("kural_metni_aramasi_bos_degil: aynı arama, metin gerçekten içerideyse bulur", async () => {
    const kural = kurallarJson.kurallar[0]!;
    expect(kuralMetinleri(await uret(giris(`console.log(${JSON.stringify(kural.yukumluluk)});\n`)))).toContain(kural.kimlik);
  });
});
