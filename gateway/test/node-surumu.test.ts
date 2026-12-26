// Node sürümü tek değerdir (yeniden inceleme 3, Y-M6): yerel geliştirme (`.nvmrc`), `package.json` `engines` ve CI (`setup-node`) aynı sürümü söyler. Sürüm yükseltilirken dördü birlikte değişir.
// Kapsam dışı: TLS köprüsünün Container görüntüsü (Node 22, `kaplar/tls-koprusu/Dockerfile`; ci.yml yorumunda yazılı bilinen fark).

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";
import { parse } from "yaml";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const KOK = join(GATEWAY, "..");
const oku = (...yol: string[]): string => readFileSync(join(...yol), "utf8");

test("node_surumu_tek_deger: .nvmrc, engines (package.json + lock) ve CI node-version aynı", () => {
  const surum = oku(KOK, ".nvmrc").trim();
  expect(surum).toMatch(/^\d+\.\d+\.\d+$/);
  expect(JSON.parse(oku(GATEWAY, "package.json")).engines).toEqual({ node: surum });
  expect(JSON.parse(oku(GATEWAY, "package-lock.json")).packages[""].engines).toEqual({ node: surum });
  type Adim = { uses?: string; with?: Record<string, unknown> };
  const ci = parse(oku(KOK, ".github", "workflows", "ci.yml")) as { jobs: Record<string, { steps: Adim[] }> };
  const kurulumlar = Object.values(ci.jobs)
    .flatMap((is) => is.steps)
    .filter((a) => a.uses?.startsWith("actions/setup-node@"));
  expect(kurulumlar.length).toBeGreaterThan(0);
  for (const k of kurulumlar) expect(String(k.with?.["node-version"])).toBe(surum);
});
