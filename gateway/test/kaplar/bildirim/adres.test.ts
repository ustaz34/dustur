// Programa mesaj adresinin denetimi (tasarım 2026-12-27 §8.2, §9): yalnız https, 443, alan adı; IP, kullanıcı bilgisi, iç ağ adı ve kendi sunucularımız reddedilir.

import { describe, expect, test } from "vitest";

import { adresiDenetle } from "../../../kaplar/bildirim/src/adres";

const BIZIM = ["ustaz-hukuk.ornek.workers.dev", "ustaz-hukuk-bildirim.ornek.workers.dev"];
const denetle = (url: string) => adresiDenetle(url, BIZIM);

describe("adresiDenetle", () => {
  test.each([
    ["https://program.example.com/mevzuat", "https://program.example.com/mevzuat"],
    ["https://program.example.com:443/a?b=1", "https://program.example.com/a?b=1"],
    ["  HTTPS://Program.Example.COM/Yol#parca ", "https://program.example.com/Yol"],
    ["https://şirket.com.tr/kanca", "https://xn--irket-idb.com.tr/kanca"],
    ["https://program.ornek.workers.dev/kanca", "https://program.ornek.workers.dev/kanca"],
    ["https://10.example.com/", "https://10.example.com/"],
  ])("kabul eder ve sadeleştirir: %s", (url, sade) => {
    expect(denetle(url)).toEqual({ tamam: true, url: sade });
  });

  test.each([
    ["düz http", "http://program.example.com/"],
    ["başka şema", "ftp://program.example.com/"],
    ["veri adresi", "data:text/plain,merhaba"],
    ["bozuk adres", "program.example.com/kanca"],
    ["boş", ""],
    ["IPv4", "https://10.0.0.1"],
    ["açık IPv4", "https://8.8.8.8/kanca"],
    ["onaltılık IPv4", "https://0x7f.1/"],
    ["tek sayı IPv4", "https://2130706433/"],
    ["sekizlik IPv4", "https://0177.0.0.1/"],
    ["noktayla biten IPv4", "https://127.0.0.1./"],
    ["tam genişlikte rakamla IPv4", "https://１２７.0.0.1/"],
    ["IPv6", "https://[::1]"],
    ["IPv4 taşıyan IPv6", "https://[::ffff:10.0.0.1]/"],
    ["kullanıcı bilgisi", "https://a:b@x.com"],
    ["yalnız kullanıcı adı", "https://a@x.com/"],
    ["yalnız parola", "https://:b@x.com/"],
    ["başka kapı", "https://x.com:8443"],
    ["80 kapısı", "https://x.com:80/"],
    ["localhost", "https://localhost"],
    ["localhost altı", "https://a.localhost/"],
    ["noktasız ad", "https://sunucu/kanca"],
    ["iç ağ", "https://x.internal"],
    ["iç ağ, büyük harf", "https://X.INTERNAL/"],
    ["noktayla biten iç ağ", "https://x.internal./"],
    ["yerel ağ", "https://yazici.local/"],
    ["ev ağı", "https://kutu.home.arpa/"],
    ["tor", "https://ornekornek.onion/"],
    ["noktayla biten ad", "https://program.example.com./"],
  ])("reddeder: %s", (_ad, url) => {
    const y = denetle(url);
    expect(y.tamam).toBe(false);
    if (!y.tamam) expect(y.neden).toMatch(/^[^\n]{10,120}$/);
  });

  test.each([
    "https://ustaz-hukuk.ornek.workers.dev/mcp",
    "https://ustaz-hukuk-bildirim.ornek.workers.dev/v1/haberler",
    "https://USTAZ-HUKUK.ornek.workers.dev/",
    "https://alt.ustaz-hukuk.ornek.workers.dev/",
    "https://a1b2c3-ustaz-hukuk.ornek.workers.dev/", // sürüm önizleme adresi
  ])("kendi sunucumuzu reddeder: %s", (url) => {
    expect(denetle(url)).toEqual({ tamam: false, neden: expect.stringContaining("kendi sunucumuz") });
  });

  test("yasak listedeki büyük harf ve boş satır denetimi bozmaz", () => {
    expect(adresiDenetle("https://kapi.example.com/", ["KAPI.example.com", ""]).tamam).toBe(false);
    expect(adresiDenetle("https://program.example.com/", ["", " "]).tamam).toBe(true);
  });

  test("ret nedeni adresi yinelemez (neden günlüğe ve ekrana gider)", () => {
    const y = denetle("https://gizli-kullanici:gizli-parola@x.com/gizli-yol");
    expect(JSON.stringify(y)).not.toContain("gizli");
  });

  test("çok uzun adres reddedilir, denetim hızlıdır", () => {
    const basla = performance.now();
    expect(denetle(`https://${"a.".repeat(500_000)}com/`).tamam).toBe(false);
    expect(denetle(`https://x.com/${"a".repeat(2_048)}`).tamam).toBe(false);
    expect(performance.now() - basla).toBeLessThan(500);
  });
});
