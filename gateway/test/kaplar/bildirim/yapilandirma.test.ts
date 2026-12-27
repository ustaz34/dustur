// Bildirim Worker'ının yapılandırması (statik; tasarım 2026-12-27 proje aboneliği §5, §9). Düz Node sınaması: dosyaları okur, ağa çıkmaz.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";
import { unstable_readConfig } from "wrangler";

import { yapilandirma, YapilandirmaHatasi } from "../../../kaplar/bildirim/src/ortam";
import { jsoncOku } from "../../yardimci/jsonc";

const KAP = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "kaplar", "bildirim");
const oku = (...yol: string[]): string => readFileSync(join(KAP, ...yol), "utf8");
const ayar = jsoncOku(oku("wrangler.jsonc")) as Record<string, unknown> & { vars: { KENDI_KOKENI: string; KAPI_KOKENI: string } };

describe("wrangler.jsonc (bildirim Worker'ı)", () => {
  test("ad, giriş, genel adres ve günlük", () => {
    expect(ayar).toMatchObject({ name: "ustaz-hukuk-bildirim", main: "src/index.ts", compatibility_date: "2026-12-01", workers_dev: true, preview_urls: false, observability: { enabled: false } });
    expect(ayar.compatibility_flags).toEqual(["global_fetch_strictly_public"]);
  });

  test("okuma saatleri İstanbul 07.10, 13.10, 19.10, 23.10", () => {
    expect(ayar.triggers).toEqual({ crons: ["10 4,10,16,20 * * *"] });
  });

  test("tek bağ kapının dar girişidir: kaynağa, arşive, OAuth deposuna erişim ve sır yok", () => {
    expect(ayar.services).toEqual([{ binding: "KAPI", service: "ustaz-hukuk", entrypoint: "GazeteKapisi" }]);
    expect(ayar.durable_objects).toEqual({ bindings: [{ name: "DEFTER", class_name: "Defter" }] });
    expect(ayar.exports).toEqual({ Defter: { type: "durable-object", storage: "sqlite" } });
    expect(Object.keys(ayar).sort()).toEqual(
      ["name", "main", "compatibility_date", "compatibility_flags", "rules", "workers_dev", "preview_urls", "observability", "triggers", "services", "durable_objects", "exports", "vars"].sort(),
    );
    expect(Object.keys(ayar.vars).sort()).toEqual(["KAPI_KOKENI", "KENDI_KOKENI"]);
  });

  test("gömülü JSON'lar kapıdaki kuralla metin modülü olur", () => {
    const kapi = jsoncOku(readFileSync(join(KAP, "..", "..", "wrangler.jsonc"), "utf8")) as { rules: { type: string }[] };
    expect(ayar.rules).toEqual(kapi.rules.filter((k) => k.type === "Text"));
  });

  test("wrangler'ın kendi okuyucusundan geçer", () => {
    expect(unstable_readConfig({ config: join(KAP, "wrangler.jsonc") }, { hideWarnings: true }).name).toBe("ustaz-hukuk-bildirim");
  });

  test("depoda gerçek köken yoktur; giriş dosyası bağlanan sınıfları dışa verir", () => {
    for (const koken of Object.values(ayar.vars)) expect(koken).toMatch(/^https:\/\/[a-z.-]+\.invalid$/);
    for (const dosya of ["wrangler.jsonc", ...readdirSync(join(KAP, "src")).map((ad) => join("src", ad))]) expect(oku(dosya), dosya).not.toMatch(/https?:\/\/[a-z0-9.-]+\.workers\.dev/i);
    const giris = oku("src", "index.ts");
    expect(giris).toMatch(/^export \{ Defter \};$/m);
    expect(giris).toMatch(/^export class ProjeTakip extends WorkerEntrypoint/m);
  });
});

describe("yer tutucu kökenle çalışılmaz", () => {
  const IYI = { KENDI_KOKENI: "https://bildirim.example.com", KAPI_KOKENI: "https://kapi.example.com" };

  test("gerçek kökenlerin ana makineleri yasak adreslerdir", () => {
    expect(yapilandirma(IYI)).toEqual({ kendiKokeni: IYI.KENDI_KOKENI, yasakHostlar: ["bildirim.example.com", "kapi.example.com"] });
  });

  test("depodaki hâliyle yayımlanırsa hata hangi değişkenin eksik olduğunu söyler", () => {
    expect(() => yapilandirma(ayar.vars)).toThrow(/KENDI_KOKENI hâlâ yer tutucu/);
    expect(() => yapilandirma({ ...IYI, KAPI_KOKENI: ayar.vars.KAPI_KOKENI })).toThrow(/KAPI_KOKENI hâlâ yer tutucu/);
  });

  test.each(["", "http://kapi.example.com", "https://kapi.example.com/", "https://kapi.example.com/mcp", "kapi.example.com", undefined])("«%s» köken değildir", (koken) => {
    expect(() => yapilandirma({ ...IYI, KAPI_KOKENI: koken as string })).toThrow(YapilandirmaHatasi);
  });
});
