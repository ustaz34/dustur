// `scripts/yapilandirma-esitligi.mjs` testleri (R3 I-5): git dışı yerel wrangler kopyası ↔ izlenen yapılandırma bağlama eşitliği.
//
// Gerçek `wrangler.yerel*.jsonc` dosyaları BU TESTLERDE AÇILMAZ (gerçek değer taşırlar): her vaka geçici dizinde, açıkça sahte (`GIZLI-…`) değerlerle kurulan dosyalarla çalışır.
// Temel güvence: betiğin çıktısında hiçbir değer görünmez (eşleşen, farklı ya da bozuk dosya içinde olsa bile).

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, test } from "vitest";

import { DOKTRIN_CRONU, DOLDURMA_CRONU, GECE_CRONU, KANARYA_CRONU } from "../src/zamanlanmis";

import { baglamalar, ciftiDenetle, cronSabitleri, jsoncCoz, karsilastir, VARSAYILAN_CIFTLER } from "../scripts/yapilandirma-esitligi.mjs";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const BETIK = join(GATEWAY, "scripts", "yapilandirma-esitligi.mjs");
const ANA = join(GATEWAY, "wrangler.jsonc");
const ICE = join(GATEWAY, "wrangler.ice-aktarma.jsonc");

const GECICI = mkdtempSync(join(tmpdir(), "yapilandirma-esitligi-"));
afterAll(() => rmSync(GECICI, { recursive: true, force: true }));

// Sahte "gerçek değerler": çıktıda ASLA görünmemeli.
const GIZLILER = ["GIZLI-ILETISIM-ornek@gizli.test", "GIZLI-d1-kimligi-0f0f", "GIZLI-kv-kimligi-ab12", "GIZLI-hesap-9999", "GIZLI-kova-adi"];

/** İzlenen yapılandırmanın tam bağlama kümesini taşıyan, değerleri gerçekmiş gibi dolu yerel kopya. */
function tamYerel(): string {
  return `{
  // yerel kopya (sahte)
  "name": "ustaz-hukuk",
  "account_id": "GIZLI-hesap-9999",
  "rules": [{ "type": "Text", "globs": ["**/*.json?raw"], "fallthrough": true }, { "type": "ESModule", "globs": ["**/uretilen/pdfjs.mjs", "**/uretilen/konu-yeri.mjs", "**/uretilen/govde-semasi.mjs", "**/uretilen/tarihce.mjs", "**/uretilen/yeni-protokol.mjs", "**/uretilen/yetenekler.mjs", "**/uretilen/resim.mjs"], "fallthrough": true }],
  "build": { "command": "node x.mjs" },
  "find_additional_modules": true,
  "alias": { "@modelcontextprotocol/client": "./a.ts", "@modelcontextprotocol/client/validators/cf-worker": "./a.ts", "@modelcontextprotocol/server": "./b.ts", "mimetext": "./d.ts", "unpdf/pdfjs": "./c.mjs", "./konu-yeri": "./e.mjs", "./govde-semasi": "./f.mjs", "../locales/index.js": "./g.ts", "./tarihce-yukle": "./j.mjs", "./yeni-protokol": "./h.mjs", "../yetenekler": "./i.mjs", "../resim-yukle": "./k.mjs" },
  "minify": true,
  "keep_names": true,
  "triggers": { "crons": ["17 6 * * *", "30 0 * * *", "3,13,23,33,43,53 * * * *", "50 2 * * *"] },
  "durable_objects": { "bindings": [{ "name": "MCP_OBJECT", "class_name": "HukukMCP" }, { "name": "BEKCI", "class_name": "KovaBekcisi" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["HukukMCP", "KovaBekcisi"] }],
  "kv_namespaces": [{ "binding": "OAUTH_KV", "id": "GIZLI-kv-kimligi-ab12" }, { "binding": "KUNYE_KV", "id": "GIZLI-kv-kimligi-ab12" }],
  "r2_buckets": [{ "binding": "HAM", "bucket_name": "GIZLI-kova-adi" }, { "binding": "ARSIV_PAKET", "bucket_name": "GIZLI-kova-adi" }],
  "d1_databases": [{ "binding": "ARSIV_SICAK", "database_name": "arsiv-sicak", "database_id": "GIZLI-d1-kimligi-0f0f" }, { "binding": "ARSIV_SOGUK", "database_name": "arsiv-soguk", "database_id": "GIZLI-d1-kimligi-0f0f" }],
  "vectorize": [{ "binding": "ARSIV_VEKTOR", "index_name": "arsiv-vektor" }],
  "ai": { "binding": "AI" },
  "queues": {
    "producers": [{ "binding": "ARSIV_KUYRUK", "queue": "ustaz-arsiv-ici" }, { "binding": "ARSIV_KUYRUK_OLU", "queue": "ustaz-arsiv-ici-olu" }],
    "consumers": [{ "queue": "ustaz-arsiv-ici", "max_batch_size": 5 }],
  },
  "services": [{ "binding": "TLS_KOPRUSU", "service": "ustaz-hukuk-tls-koprusu" }],
  "ratelimits": [{ "name": "OAUTH_HIZ_SINIRI", "namespace_id": "421001", "simple": { "limit": 10, "period": 60 } }],
  "vars": { "ORTAM": "uretim", "MCP_RESOURCE": "https://x.invalid/mcp", "ACCESS_TAKIM_ALANI": "", "ACCESS_AUD": "", "UA_ILETISIM": "GIZLI-ILETISIM-ornek@gizli.test", "AI_GATEWAY_KIMLIGI": "hukuk-arsiv" },
}`;
}

/** R3 I-5'in anlattığı ESKİ yerel kopya: tek cron, yalnız HAM R2, D1/Vectorize/AI/Queues/servis/ratelimit yok. */
function eskiYerel(): string {
  return `{
  "name": "ustaz-hukuk",
  "triggers": { "crons": ["17 6 * * *"] },
  "durable_objects": { "bindings": [{ "name": "MCP_OBJECT", "class_name": "HukukMCP" }, { "name": "BEKCI", "class_name": "KovaBekcisi" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["HukukMCP", "KovaBekcisi"] }],
  "kv_namespaces": [{ "binding": "OAUTH_KV", "id": "GIZLI-kv-kimligi-ab12" }, { "binding": "KUNYE_KV", "id": "GIZLI-kv-kimligi-ab12" }],
  "r2_buckets": [{ "binding": "HAM", "bucket_name": "GIZLI-kova-adi" }],
  "vars": { "ORTAM": "uretim", "MCP_RESOURCE": "https://x.invalid/mcp", "ACCESS_TAKIM_ALANI": "", "ACCESS_AUD": "", "UA_ILETISIM": "GIZLI-ILETISIM-ornek@gizli.test" },
}`;
}

let sayac = 0;
function yaz(icerik: string): string {
  const yol = join(GECICI, `yerel-${++sayac}.jsonc`);
  mkdirSync(GECICI, { recursive: true });
  writeFileSync(yol, icerik, "utf8");
  return yol;
}

const gizliYok = (metin: string): void => {
  for (const g of GIZLILER) expect(metin, `çıktıda değer sızdı: ${g}`).not.toContain(g);
};

describe("bağlama adlarının çıkarılması", () => {
  test("izlenen_wrangler_jsonc_beklenen_bagllama_kumesini_tasir (hız sınırlayıcı, kuyruklar, D1, servis, dört cron)", () => {
    const { adlar, cronSayisi } = baglamalar(jsoncCoz(readFileSync(ANA, "utf8"))!);
    expect(cronSayisi).toBe(4);
    for (const beklenen of [
      "kv:OAUTH_KV",
      "kv:KUNYE_KV",
      "r2:HAM",
      "r2:ARSIV_PAKET",
      "d1:ARSIV_SICAK",
      "d1:ARSIV_SOGUK",
      "vectorize:ARSIV_VEKTOR",
      "ai:AI",
      "kuyruk_uretici:ARSIV_KUYRUK",
      "kuyruk_uretici:ARSIV_KUYRUK_OLU",
      "kuyruk_tuketici:ustaz-arsiv-ici",
      "do:MCP_OBJECT",
      "do:BEKCI",
      "do_sinifi:HukukMCP",
      "do_sinifi:KovaBekcisi",
      "servis:TLS_KOPRUSU",
      "ratelimit:OAUTH_HIZ_SINIRI",
      "var:UA_ILETISIM",
      "modul_kurali:**/*.json?raw",
      "modul_kurali:**/uretilen/govde-semasi.mjs",
      "takma_ad:./govde-semasi",
      "takma_ad:../locales/index.js",
      "takma_ad:@modelcontextprotocol/client",
      "takma_ad:@modelcontextprotocol/server",
      "paketleme:minify",
      "paketleme:keep_names",
      "paketleme:find_additional_modules",
      "paketleme:build",
    ]) {
      expect(adlar, beklenen).toContain(beklenen);
    }
  });

  test("degerler_okunmaz: yalniz adlar (id, database_id, bucket_name, vars degerleri ciktida yok)", () => {
    const { adlar } = baglamalar(jsoncCoz(tamYerel())!);
    gizliYok(adlar.join("\n"));
  });
});

describe("karşılaştırma ve çıktı", () => {
  test("izlenen_yapilandirma_kendisiyle_esittir_ve_tam_yerel_kopya_esittir", () => {
    const ana = jsoncCoz(readFileSync(ANA, "utf8"))!;
    expect(karsilastir(ana, ana)).toMatchObject({ eksik: [], fazla: [], cronEksik: 0 });
    const r = ciftiDenetle(ANA, yaz(tamYerel()));
    expect(r.kod).toBe(0);
    expect(r.satirlar.join("\n")).toContain("eşit");
    gizliYok(r.satirlar.join("\n"));
  });

  test("eski_yerel_kopya: eksik_baglamalar_listelenir_cikis_1_deger_yazdirilmaz (R3 I-5 senaryosu)", () => {
    const r = ciftiDenetle(ANA, yaz(eskiYerel()));
    expect(r.kod).toBe(1);
    const cikti = r.satirlar.join("\n");
    for (const eksik of ["d1:ARSIV_SICAK", "d1:ARSIV_SOGUK", "vectorize:ARSIV_VEKTOR", "ai:AI", "kuyruk_uretici:ARSIV_KUYRUK", "kuyruk_tuketici:ustaz-arsiv-ici", "servis:TLS_KOPRUSU", "ratelimit:OAUTH_HIZ_SINIRI", "r2:ARSIV_PAKET", "var:AI_GATEWAY_KIMLIGI", "modul_kurali:**/*.json?raw", "takma_ad:@modelcontextprotocol/client", "paketleme:minify"]) {
      expect(cikti, eksik).toContain(eksik);
    }
    expect(cikti).toContain("EKSİK cron");
    expect(cikti).not.toContain("r2:HAM"); // olan bağlama eksik değildir
    gizliYok(cikti);
  });

  test("fazla_baglama_varsayilan_hata_degil_siki_modda_hata", () => {
    const fazla = tamYerel().replace('"vars": {', '"vars": { "YEREL_EK": "GIZLI-ILETISIM-ornek@gizli.test", ');
    const yol = yaz(fazla);
    const r = ciftiDenetle(ANA, yol);
    expect(r.kod).toBe(0);
    expect(r.satirlar.join("\n")).toContain("var:YEREL_EK");
    gizliYok(r.satirlar.join("\n"));
    expect(ciftiDenetle(ANA, yol, { siki: true }).kod).toBe(1);
  });

  test("bildirim_bagi: izlenen dosyada yorum satırıdır; yerel kopyada açılınca dosya geçerli kalır ve fazlalık hata sayılmaz", () => {
    const metin = readFileSync(ANA, "utf8");
    const BAG = '{ "binding": "BILDIRIM", "service": "ustaz-hukuk-bildirim", "entrypoint": "ProjeTakip" },';
    expect(baglamalar(jsoncCoz(metin)!).adlar).not.toContain("servis:BILDIRIM"); // etkin bağ, hizmet daha yokken kapının deploy'unu düşürür
    expect(metin.split(`// ${BAG}`)).toHaveLength(2);
    const acik = metin.replace(`// ${BAG}`, BAG);
    expect((jsoncCoz(acik) as { services: unknown }).services).toEqual([
      { binding: "BILDIRIM", service: "ustaz-hukuk-bildirim", entrypoint: "ProjeTakip" },
      { binding: "TLS_KOPRUSU", service: "ustaz-hukuk-tls-koprusu" },
    ]);
    const r = ciftiDenetle(ANA, yaz(acik));
    expect(r.kod).toBe(0);
    expect(r.satirlar.join("\n")).toMatch(/FAZLA .*servis:BILDIRIM/);
  });

  test("yerel_kopya_yoksa_atlanir_cikis_0", () => {
    const r = ciftiDenetle(ANA, join(GECICI, "yok.jsonc"));
    expect(r.kod).toBe(0);
    expect(r.satirlar.join(" ")).toContain("yerel kopya yok, atlandı");
  });

  test("bozuk_dosya: ayristirilamadi_denir_ve_JSON_parse_iletisi_(dosya_parcasi)_YAZILMAZ", () => {
    const bozuk = yaz('{ "vars": { "UA_ILETISIM": "GIZLI-ILETISIM-ornek@gizli.test" ');
    const r = ciftiDenetle(ANA, bozuk);
    expect(r.kod).toBe(1);
    expect(r.satirlar.join("\n")).toContain("ayrıştırılamadı");
    gizliYok(r.satirlar.join("\n"));
    const kok = yaz('["GIZLI-ILETISIM-ornek@gizli.test"]'); // nesne değil
    expect(ciftiDenetle(ANA, kok).kod).toBe(1);
    gizliYok(ciftiDenetle(ANA, kok).satirlar.join("\n"));
  });

  test("ice_aktarma_yapilandirmasi_de_ayristirilir_ve_varsayilan_ciftler_iki_dosyayi_kapsar", () => {
    expect(VARSAYILAN_CIFTLER).toEqual([
      ["wrangler.yerel.jsonc", "wrangler.jsonc"],
      ["wrangler.yerel-ice-aktarma.jsonc", "wrangler.ice-aktarma.jsonc"],
    ]);
    const ice = jsoncCoz(readFileSync(ICE, "utf8"));
    expect(ice).not.toBeNull();
    expect(baglamalar(ice!).adlar.length).toBeGreaterThan(0);
  });
});

describe("komut satırı", () => {
  test("npm_betigi_tanimli: npm run yapilandirma-esitligi", () => {
    const paket = JSON.parse(readFileSync(join(GATEWAY, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(paket.scripts["yapilandirma-esitligi"]).toBe("node scripts/yapilandirma-esitligi.mjs");
  });

  const calistir = (...argv: string[]) => spawnSync(process.execPath, [BETIK, ...argv], { encoding: "utf8", cwd: GATEWAY });

  test("eksik_varsa_cikis_1_stdout_yalniz_adlar", () => {
    const r = calistir("--ana", ANA, "--yerel", yaz(eskiYerel()));
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("EKSİK");
    gizliYok(r.stdout + r.stderr);
  });

  test("esitse_cikis_0", () => {
    const r = calistir("--ana", ANA, "--yerel", yaz(tamYerel()));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("eşit");
    gizliYok(r.stdout + r.stderr);
  });

  test("varsayilan_cift_yerel_yoksa_atlanir_cikis_0 (temiz checkout/CI)", () => {
    // Bu test gerçek `wrangler.yerel*.jsonc` dosyasına BAKMAZ: yoklarsa atlanır; varsa değerleri yazmadan karşılaştırır (çıkış kodu geliştiricinin kopyasına bağlıdır, yalnız çıktı sızıntısı denetlenir).
    const r = calistir();
    expect([0, 1]).toContain(r.status);
    gizliYok(r.stdout + r.stderr);
    expect(r.stdout).not.toContain("@"); // e-posta biçimli hiçbir değer yazılmaz
  });
});

describe("değer farkı: cron ifadeleri ve ORTAM", () => {
  const degistir = (eski: string, yeni: string): string => {
    const metin = tamYerel();
    expect(metin).toContain(eski);
    return yaz(metin.replace(eski, yeni));
  };

  test("gece_cronu_farkli_yazilmissa 'farklı: cron' der, çıkış 1, ifade yazılmaz", () => {
    const r = ciftiDenetle(ANA, degistir('"30 0 * * *"', '"0 0 * * *"'));
    expect(r.kod).toBe(1);
    const cikti = r.satirlar.join("\n");
    expect(cikti).toContain("farklı: cron");
    expect(cikti).not.toContain("0 0 * * *");
    expect(cikti).not.toContain("30 0");
    expect(cikti).not.toContain("eşit");
    gizliYok(cikti);
  });

  // docs/kurulum.md §A.4: kurulum ilk Cron'a kendi dakikasını ve saatini (3–20 UTC) yazar.
  test.each(['"41 6 * * *"', '"41 11 * * *"', '"0 3 * * *"', '"59 20 * * *"'])("kanaryanin_dakikasi_ve_saati_bilerek_farkli_olabilir: %s", (yeni) => {
    const r = ciftiDenetle(ANA, degistir('"17 6 * * *"', yeni));
    expect(r.kod).toBe(0);
    expect(r.satirlar.join("\n")).not.toContain("farklı");
  });

  // Kapı sabit ifadeleri birebir eşler (src/zamanlanmis.ts): fazladan boşluk taşıyan satır kanaryaya düşer.
  test.each(['"30  0 * * *"', '"30 0 * * * "', '" 30 0 * * *"'])("gece_cronunda_fazladan_bosluk_farktir: %s", (yeni) => {
    const r = ciftiDenetle(ANA, degistir('"30 0 * * *"', yeni));
    expect(r.kod).toBe(1);
    expect(r.satirlar.join("\n")).toContain("farklı: cron");
  });

  test.each([
    ["saati 3'ten küçük", '"17 2 * * *"'],
    ["saati 20'den büyük", '"17 21 * * *"'],
    ["saati liste", '"17 6,7 * * *"'],
    ["ayın günü farklı", '"17 6 1 * *"'],
    ["ayı farklı", '"17 6 * 1 *"'],
    ["gün alanı farklı", '"17 6 * * 1"'],
    ["dakikası yineleme", '"*/5 6 * * *"'],
  ])("kanaryanin_%s_ise_farkli_sayilir", (_ad, yeni) => {
    const r = ciftiDenetle(ANA, degistir('"17 6 * * *"', yeni));
    expect(r.kod).toBe(1);
    expect(r.satirlar.join("\n")).toContain("farklı: cron");
  });

  test("doldurma_ve_doktrin_cronlarinin_dakikasi_hosgorulmez", () => {
    for (const [eski, yeni] of [
      ['"50 2 * * *"', '"51 2 * * *"'],
      ['"3,13,23,33,43,53 * * * *"', '"4,14,24,34,44,54 * * * *"'],
    ] as const) {
      expect(ciftiDenetle(ANA, degistir(eski, yeni)).kod, yeni).toBe(1);
    }
  });

  test("cron_sirasi_onemsiz", () => {
    const r = ciftiDenetle(ANA, degistir('"17 6 * * *", "30 0 * * *"', '"30 0 * * *", "17 6 * * *"'));
    expect(r.kod).toBe(0);
  });

  test("ORTAM_farkli_ise 'farklı: ORTAM' der, çıkış 1, değer yazılmaz", () => {
    const r = ciftiDenetle(ANA, degistir('"ORTAM": "uretim"', '"ORTAM": "gelistirme"'));
    expect(r.kod).toBe(1);
    const cikti = r.satirlar.join("\n");
    expect(cikti).toContain("farklı: ORTAM");
    expect(cikti).toContain("--var ile verin"); // ne yapılacağı da söylenir
    expect(cikti).not.toContain("gelistirme");
    expect(cikti).not.toContain("uretim");
    gizliYok(cikti);
  });

  test("komut_satiri_ORTAM_farkinda_cikis_1_deger_yazmaz", () => {
    const r = spawnSync(process.execPath, [BETIK, "--ana", ANA, "--yerel", degistir('"ORTAM": "uretim"', '"ORTAM": "GIZLI-hesap-9999"')], { encoding: "utf8", cwd: GATEWAY });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("farklı: ORTAM");
    gizliYok(r.stdout + r.stderr);
  });
});

test("cron_sabitleri_zamanlanmis_tsten_okunur", () => {
  expect(cronSabitleri()).toEqual({ KANARYA: KANARYA_CRONU, GECE: GECE_CRONU, DOLDURMA: DOLDURMA_CRONU, DOKTRIN: DOKTRIN_CRONU });
});
