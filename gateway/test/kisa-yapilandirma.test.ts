// `scripts/kisa-yapilandirma.mjs`: kısa kurulumun yapılandırması (docs/kurulum.md «En kısa yol»). Gerçek `wrangler.yerel*.jsonc` dosyaları açılmaz ve yazılmaz.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { CIKARILAN, kisalt } from "../scripts/kisa-yapilandirma.mjs";
import { baglamalar, jsoncCoz } from "../scripts/yapilandirma-esitligi.mjs";
import { KANARYA_CRONU } from "../src/zamanlanmis";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const ana = jsoncCoz(readFileSync(join(GATEWAY, "wrangler.jsonc"), "utf-8"))! as Record<string, unknown> & { vars: Record<string, string>; triggers: { crons: string[] } };

describe("kısa kurulum yapılandırması", () => {
  const kisa = kisalt(ana);

  test("yalnız kendiliğinden açılan bağlamalar kalır", () => {
    for (const ad of CIKARILAN) expect(kisa, ad).not.toHaveProperty(ad);
    // Yeni bir bağlama türü eklenirse burada görünür: ya kısa kurulumda da çalışır (listeye yazılır) ya da `CIKARILAN`a girer.
    expect(baglamalar(kisa).adlar.filter((ad) => !/^(var|paketleme|takma_ad|modul_kurali|do_sinifi):/.test(ad)).sort()).toEqual(["do:BEKCI", "do:MCP_OBJECT", "kv:KUNYE_KV", "kv:OAUTH_KV", "ratelimit:OAUTH_HIZ_SINIRI"]);
    expect(kisa.triggers.crons).toEqual([KANARYA_CRONU]);
  });

  test("öbür ayarlar izlenen dosyayla aynıdır; girdi değişmez", () => {
    const { vars, triggers: _cron, ...kalan } = kisa;
    for (const [ad, deger] of Object.entries(kalan)) expect(deger, ad).toEqual(ana[ad]);
    const { AI_GATEWAY_KIMLIGI: _ag, ...degiskenler } = ana.vars;
    expect(vars).toEqual(degiskenler);
    expect(ana.triggers.crons.length).toBeGreaterThan(1);
    expect(ana).toHaveProperty("d1_databases");
  });
});
