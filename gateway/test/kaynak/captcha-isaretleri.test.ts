// Captcha işaret listesinin ortak modülü (`src/kaynak/captcha-isaretleri.ts`) ve ölçüm Worker'ından AYRIK olması (yeniden inceleme 1, N-4).
//
// `algila.ts` (ana kapıdaki canlı yanıt algılayıcısı) listeyi eskiden `../olcum`'dan alıyordu; `olcum.ts` ölçüm Worker'ının modülüdür (hedef listesi JSON'u `olcum-hedefleri.json` dahil) ve
// ana kapı paketine sızıyordu (≈ +35 KiB; işlevsel risk yok, "ölçüm ucu ana kapıya bağlanmaz" ilkesi bulanıyordu). Bu dosya üç şeyi sabitler: (1) ortak liste ölçüm listesiyle AYNI, (2) ana kapı
// kodu ölçüm modülünü içe aktarmaz (esbuild bağımlılık grafiğiyle KANITLANIR: yalnız metin taraması değil), (3) `algila.ts`'in türettiği zayıf işaretler ortak listeden gelir.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { describe, expect, test } from "vitest";

import { captchaVarMi } from "../../src/kaynak/algila";
import { CAPTCHA_ISARETLERI as ORTAK } from "../../src/kaynak/captcha-isaretleri";
import { CAPTCHA_ISARETLERI as OLCUM } from "../../src/olcum";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = join(GATEWAY, "src");

/** Bir giriş dosyasının esbuild bağımlılık grafiği (yalnız `src/` altı, depoya göre göreli, `/`li yollar). */
async function bagimliliklar(giris: string): Promise<string[]> {
  const sonuc = await build({
    entryPoints: [join(SRC, giris)],
    bundle: true,
    write: false,
    metafile: true,
    platform: "node",
    format: "esm",
    logLevel: "silent",
    // Bu testin sorusu yalnız "hangi DEPO dosyaları ana kapı grafiğinde": paketler (node_modules) ve çalışma zamanına özgü `cloudflare:*` içe aktarmaları grafiğe alınmaz.
    packages: "external",
    loader: { ".md": "text" }, // yetenekler `?raw` ile gelir
    external: ["cloudflare:*"],
  });
  return Object.keys(sonuc.metafile.inputs)
    .map((y) => relative(GATEWAY, join(GATEWAY, y)).split(sep).join("/"))
    .sort();
}

describe("captcha işaretleri: ortak modül", () => {
  test("ortak_liste_olcum_listesiyle_ayni: iki dizi bayt bayt aynı (Python probe testi olcum.ts'in literalini okur, bu test ikisini eşitler)", () => {
    expect([...ORTAK]).toEqual([...OLCUM]);
    expect([...ORTAK]).toEqual(["displaycaptcha", "recaptchatimeout", "data-sitekey", "cf-turnstile", "g-recaptcha", "recaptcha/api", "grecaptcha"]);
  });

  test("olcum_ts_kendi_literalini_tasir: Python test_probe.py `CAPTCHA_ISARETLERI = [...]` dizisini olcum.ts kaynağında arar", () => {
    const kaynak = readFileSync(join(SRC, "olcum.ts"), "utf8");
    const blok = /CAPTCHA_ISARETLERI\s*=\s*\[([\s\S]*?)\]/.exec(kaynak);
    expect(blok, "olcum.ts içinde CAPTCHA_ISARETLERI dizi literali").not.toBeNull();
    expect([...blok![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1])).toEqual([...ORTAK]);
  });

  test("algila_zayif_isaretleri_ortak_listeden_turetilir: her düz işaret (displaycaptcha hariç) hata kodunda yakalanır", () => {
    for (const isaret of ORTAK) {
      if (isaret === "displaycaptcha") continue;
      expect(captchaVarMi(`<x>${isaret}</x>`, {}, 403).length, isaret).toBeGreaterThan(0);
    }
  });
});

describe("ana kapı paketi ölçüm Worker'ının modülünü içermez (N-4)", () => {
  test("algila_ts_bagimlilik_grafiginde_olcum_ts_ve_olcum_hedefleri_yok", async () => {
    const girdiler = await bagimliliklar("kaynak/algila.ts");
    expect(girdiler).toContain("src/kaynak/algila.ts");
    expect(girdiler).toContain("src/kaynak/captcha-isaretleri.ts");
    expect(girdiler.filter((y) => /olcum/.test(y))).toEqual([]);
  });

  test("kapi_girisi_index_ts_grafiginde_olcum_modulu_yok (olcum-giris.ts yalnız ölçüm Worker'ının girişidir)", async () => {
    const girdiler = await bagimliliklar("index.ts");
    expect(girdiler.filter((y) => /olcum/.test(y))).toEqual([]);
  });

  test("olcum_modulunu_yalniz_olcum_girisi_ice_aktarir (kaynak taraması; grafik testinin yedeği)", () => {
    const dosyalar = (dizin: string): string[] => readdirSync(dizin, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dosyalar(join(dizin, e.name)) : e.name.endsWith(".ts") ? [join(dizin, e.name)] : []));
    const ihlal = dosyalar(SRC)
      .filter((y) => !/[\\/](olcum|olcum-giris)\.ts$/.test(y))
      .filter((y) => /from\s+["'](?:\.{1,2}\/)+olcum["']/.test(readFileSync(y, "utf8")))
      .map((y) => relative(GATEWAY, y).split(sep).join("/"));
    expect(ihlal).toEqual([]);
  });
});
