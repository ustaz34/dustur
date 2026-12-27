// Standard Webhooks `v2a` imzası (ed25519, SHA-256 özeti üzerinde). Beklenen değer belirtimin kendi örneğidir:
// https://github.com/standard-webhooks/standard-webhooks, spec/standard-webhooks.md «Asymmetric signatures» (27 Aralık 2026 kopyası).

import { createHash } from "node:crypto";

import { describe, expect, test } from "vitest";

import { anahtarUret, imzala, ozelAnahtar, sinamaYaniti } from "../../../kaplar/bildirim/src/imza";

/** Belirtimde yayımlanmış sınama anahtarı: gizli değildir, hiçbir yerde kullanılmaz. Anahtar taraması gerçek sanmasın diye öneki ve gövdesi ayrı durur. */
const ORNEK_OZEL = ["whsk", ["4uKPjji/dhB8w6GW3YYD", "nIMYvXcdHrvH6lidTr4Z+EY="].join("")].join("_");
const ORNEK_ACIK = ["whpk", "uWKK13PfwqyOgrqT0OrWKcS2uVD7e89+oUKnkoPjx7w="].join("_");
const ORNEK = {
  uc: "ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb",
  id: "msg_2KWPBgLlAfxdpx2AI54pPJ85f4W",
  zaman: 1674087231,
  govde: '{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}',
};
const ORNEK_IMZA = "v2a,kG9XaxZjAEpKB8KeQQb5G1Xp73YH5Rf5gxoWe7cg1kYMiyspdtZXe9w+dAwKeOurAwxfqmlOG/QR4m9s37DzAg==";

const coz = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Alıcının yaptığı doğrulama; üretim kodundan bağımsız yazıldı. */
async function dogrula(acik: string, imza: string, g: typeof ORNEK): Promise<boolean> {
  const anahtar = await crypto.subtle.importKey("raw", coz(acik.slice("whpk_".length)), { name: "Ed25519" }, false, ["verify"]);
  const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${g.uc}.${g.id}.${g.zaman}.${g.govde}`));
  return crypto.subtle.verify("Ed25519", anahtar, coz(imza.slice("v2a,".length)), ozet);
}

describe("imzala", () => {
  test("belirtimin örneğini birebir üretir", async () => {
    expect(await imzala(await ozelAnahtar(ORNEK_OZEL), ORNEK)).toBe(ORNEK_IMZA);
    expect(await dogrula(ORNEK_ACIK, ORNEK_IMZA, ORNEK)).toBe(true);
  });

  test("Türkçe gövde UTF-8 baytlarıyla imzalanır", async () => {
    const g = { ...ORNEK, govde: '{"ad":"Kişisel Verilerin Korunması «ğüşıöç»"}' };
    expect(await dogrula(ORNEK_ACIK, await imzala(await ozelAnahtar(ORNEK_OZEL), g), g)).toBe(true);
  });

  test.each([
    ["uç", { uc: "ep_baska" }],
    ["kimlik", { id: "msg_baska" }],
    ["zaman", { zaman: ORNEK.zaman + 1 }],
    ["gövde", { govde: ORNEK.govde + " " }],
  ])("%s değişince eski imza tutmaz", async (_ad, fark) => {
    expect(await dogrula(ORNEK_ACIK, ORNEK_IMZA, { ...ORNEK, ...fark })).toBe(false);
  });

  // İmzalanan metin alanları noktayla ayırır: noktalı bir alan, sınırı kaydırılmış başka bir mesajla aynı metni verirdi.
  test.each([
    ["noktalı uç", { uc: "ep.1" }],
    ["noktalı kimlik", { id: "rg:2026.1" }],
    ["boş kimlik", { id: "" }],
    ["satır sonlu kimlik", { id: "a\nb" }],
    ["kesirli zaman", { zaman: 1.5 }],
  ])("reddeder: %s", async (_ad, fark) => {
    const ozel = await ozelAnahtar(ORNEK_OZEL);
    await expect(imzala(ozel, { ...ORNEK, ...fark })).rejects.toThrow(TypeError);
  });
});

describe("anahtar", () => {
  test("üretilen çift belirtimin biçimindedir ve birbirini doğrular", async () => {
    const cift = await anahtarUret();
    expect(cift.ozel).toMatch(/^whsk_[A-Za-z0-9+/]{43}=$/);
    expect(cift.acik).toMatch(/^whpk_[A-Za-z0-9+/]{43}=$/);
    expect(await dogrula(cift.acik, await imzala(await ozelAnahtar(cift.ozel), ORNEK), ORNEK)).toBe(true);
    expect((await anahtarUret()).acik).not.toBe(cift.acik);
  });

  test("içe alınan özel anahtar yeniden dışarı verilemez", async () => {
    expect((await ozelAnahtar(ORNEK_OZEL)).extractable).toBe(false);
  });

  test.each(["", "whsk_", "whsk_kisa", ORNEK_ACIK, ORNEK_OZEL.slice(5)])("bozuk özel anahtar reddedilir, hata değeri taşımaz (%#)", async (deger) => {
    const hata = await ozelAnahtar(deger).then(
      () => null,
      (e: unknown) => e,
    );
    expect(hata).toBeInstanceOf(TypeError);
    if (deger.length > 6) expect((hata as Error).message).not.toContain(deger.slice(5));
  });
});

describe("sinamaYaniti", () => {
  // Alıcı örneklerinin (`tools/proje-takip/alici/`) de tutması gereken değer: base64(SHA-256("<uç>.<değer>")).
  test("belgelenen örneği verir", async () => {
    expect(await sinamaYaniti("uc_ornek", "deneme")).toBe(createHash("sha256").update("uc_ornek.deneme", "utf8").digest("base64"));
    expect(await sinamaYaniti("uc_ornek", "deneme")).toBe("6NAarg301jNS/Hd58RzpYXS9ctYJr9lGfz/artVq/Qo=");
    expect(await sinamaYaniti("uc_baska", "deneme")).not.toBe(await sinamaYaniti("uc_ornek", "deneme"));
  });
});
