// Alan adısız, ücretsiz dağıtım yapılandırması (Task 18): `wrangler.jsonc` ve kurulum belgesi.
//
// Düz Node testi: dosyaları okur, ağa ya da Cloudflare hesabına dokunmaz. Gerçek hesap alt alanı, e-posta (`UA_ILETISIM`) ya da
// kaynak kimliği (KV `id`'si) depoya girmemelidir: yer tutucular tanınabilir, boştur ya da bilerek geçersizdir (yanlışlıkla gerçek bir
// kaynağa bağlanmasın diye). Kaynak çağrıları kapı içinde yapılır: TR işçisi, Tunnel ve VPC bağlaması emekli (2026-12-20), yapılandırmada izleri yoktur.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { jsoncAyikla, jsoncOku } from "./yardimci/jsonc";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const KOK = join(GATEWAY, "..");

/** `gateway/src/**` altındaki bütün `.ts` dosyaları (mutlak yollar; üretilmiş `uretilen/` dahil). */
function srcDosyalari(dizin: string = join(GATEWAY, "src")): string[] {
  return readdirSync(dizin, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? srcDosyalari(join(dizin, d.name)) : d.name.endsWith(".ts") ? [join(dizin, d.name)] : []));
}

/** Kod taramaları için: açıklama satırları (`/* … *\/`, `// …`, SQL `-- …`) atılır; yorumda bir deyimden ya da bağlama adından söz etmek taramayı etkilemez. */
function yorumsuz(metin: string): string {
  return metin.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/^\s*--.*$/gm, "");
}

const wranglerMetni = readFileSync(join(GATEWAY, "wrangler.jsonc"), "utf-8");
const ayar = jsoncOku(wranglerMetni) as {
  name: string;
  main: string;
  workers_dev: boolean;
  preview_urls: boolean;
  routes?: unknown;
  route?: unknown;
  vpc_services?: unknown;
  kv_namespaces: Array<Record<string, unknown>>;
  vars: Record<string, string>;
};

describe("wrangler.jsonc: workers.dev, yer tutucular, emekli TR işçisi bağlaması", () => {
  test("worker_adi_ustaz_hukuk_ve_workers_dev_acik_onizleme_adresleri_kapali", () => {
    expect(ayar.name).toBe("ustaz-hukuk");
    expect(ayar.workers_dev).toBe(true);
    expect(ayar.preview_urls).toBe(false);
  });

  test("alan_adi_yok_route_ve_routes_tanimli_degil", () => {
    expect(ayar.routes).toBeUndefined();
    expect(ayar.route).toBeUndefined();
  });

  test("tr_isci_vpc_baglamasi_yok_kaynak_cagrilari_kapi_icinde", () => {
    // TR işçisi, Tunnel ve Workers VPC bağlaması 2026-12-20'de emekli edildi: yapılandırmada `vpc_services` ve `TR_ISCI*` adı geçmez (yorumlar dahil).
    expect(ayar.vpc_services).toBeUndefined();
    expect(wranglerMetni).not.toMatch(/vpc_services|TR_ISCI/);
  });

  test("ua_iletisim_bos_yer_tutucu_kapali_basarisiz", () => {
    // Kaynaklara giden isteklerin User-Agent iletişim adresi kişisel olabilir: izlenen dosyada BOŞ yer tutucudur (boşken kaynağa hiç istek çıkmaz).
    expect(Object.keys(ayar.vars)).toContain("UA_ILETISIM");
    expect(ayar.vars.UA_ILETISIM).toBe("");
  });

  test("izlenen_dosyada_gercek_kaynak_kimligi_yok_kv_id_verilmez", () => {
    // KV kimlikleri hesaba özeldir: `wrangler deploy` otomatik sağlar; gerçek kimlikler yalnız git dışı yerel kopyada tutulur (docs/kurulum.md §A.4).
    expect(ayar.kv_namespaces.length).toBeGreaterThan(0);
    for (const kv of ayar.kv_namespaces) expect(kv, JSON.stringify(kv)).not.toHaveProperty("id");
    expect(wranglerMetni).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i); // UUID
    expect(wranglerMetni).not.toMatch(/\b[0-9a-f]{32}\b/i); // KV kimliği biçimi
  });

  test("mcp_resource_yer_tutucu_gecersiz_alan_adi_ve_mcp_yolu", () => {
    const url = new URL(ayar.vars.MCP_RESOURCE!);
    expect(url.protocol).toBe("https:");
    expect(url.pathname).toBe("/mcp");
    // Gerçek bir ana bilgisayara işaret edemez: `.invalid` (RFC 6761).
    expect(url.hostname.endsWith(".invalid")).toBe(true);
    expect(url.hostname.startsWith("ustaz-hukuk.")).toBe(true);
  });

  test("access_degiskenleri_bos_yer_tutucu_kapali_basarisiz", () => {
    expect(ayar.vars.ACCESS_TAKIM_ALANI).toBe("");
    expect(ayar.vars.ACCESS_AUD).toBe("");
    expect(ayar.vars.ORTAM).toBe("uretim");
  });

  test("depoda_gercek_workers_dev_alt_alani_yok", () => {
    // Yalnız yer tutuculu (`<…>` içeren) workers.dev adresleri bulunabilir.
    for (const dosya of [join(GATEWAY, "wrangler.jsonc"), join(GATEWAY, "wrangler.ice-aktarma.jsonc"), join(KOK, "docs", "kurulum.md")]) {
      const metin = readFileSync(dosya, "utf-8");
      for (const eslesme of metin.matchAll(/[A-Za-z0-9<>_-]+\.[A-Za-z0-9<>_-]+\.workers\.dev/g)) {
        expect(eslesme[0], `${dosya}: ${eslesme[0]}`).toMatch(/[<>]/);
      }
    }
  });
});

describe("wrangler.jsonc: arşiv temeli bağlamaları (Aşama 2 / Alt proje 1)", () => {
  type Tam = {
    account_id?: unknown;
    d1_databases: Array<Record<string, unknown>>;
    vectorize: Array<Record<string, unknown>>;
    ai: Record<string, unknown>;
    queues: { producers: Array<Record<string, unknown>>; consumers: Array<Record<string, unknown>> };
    r2_buckets: Array<Record<string, unknown>>;
    workflows?: unknown;
    limits?: unknown;
    vars: Record<string, string>;
  };
  const tam = jsoncOku(wranglerMetni) as Tam;
  const envMetni = readFileSync(join(GATEWAY, "src", "env.ts"), "utf-8");

  test("dagitim_yapilandirmasi_arsiv_baglamalarini_icerir", () => {
    // D1: iki veritabanı, göç dizinleri gerçekten var ve göç dosyası içeriyor.
    expect(tam.account_id).toBeUndefined();
    const d1 = Object.fromEntries(tam.d1_databases.map((d) => [d.binding as string, d]));
    expect(Object.keys(d1).sort()).toEqual(["ARSIV_SICAK", "ARSIV_SOGUK"]);
    expect(d1.ARSIV_SICAK).toMatchObject({ database_name: "arsiv-sicak", migrations_dir: "migrations/arsiv_sicak" });
    expect(d1.ARSIV_SOGUK).toMatchObject({ database_name: "arsiv-soguk", migrations_dir: "migrations/arsiv_soguk" });
    for (const d of tam.d1_databases) {
      expect(d, JSON.stringify(d)).not.toHaveProperty("database_id"); // gerçek kimlik yalnız git dışı yerel kopyada (docs/kurulum.md §A.4)
      const dizin = join(GATEWAY, d.migrations_dir as string);
      expect(readdirSync(dizin)).toContain("0001_baslangic.sql");
    }
    // Vectorize, Workers AI, kuyruk (DLQ ve en çok 3 deneme), R2, Workflow'lar.
    expect(tam.vectorize).toEqual([{ binding: "ARSIV_VEKTOR", index_name: "arsiv-vektor" }]);
    expect(tam.ai).toEqual({ binding: "AI" });
    expect(tam.queues.producers).toEqual([
      { binding: "ARSIV_KUYRUK", queue: "ustaz-arsiv-ici" },
      { binding: "ARSIV_KUYRUK_OLU", queue: "ustaz-arsiv-ici-olu" }, // DLQ üreticisi: yalnız `metrics()` (kaynak_saglik arşiv bölümü, Görev 13)
    ]);
    expect(tam.queues.consumers).toEqual([{ queue: "ustaz-arsiv-ici", max_batch_size: 5, max_concurrency: 5, max_retries: 3, dead_letter_queue: "ustaz-arsiv-ici-olu" }]);
    expect(tam.r2_buckets).toEqual(
      expect.arrayContaining([
        { binding: "HAM", bucket_name: "loop-hukuk-ham" },
        { binding: "ARSIV_PAKET", bucket_name: "loop-hukuk-arsiv" },
      ]),
    );
    // İçe aktarma Workflow'ları ve `limits` (cpu_ms, subrequests) kapıda DEĞİL, ayrı içe aktarma Worker'ındadır (aşağıdaki "wrangler.ice-aktarma.jsonc" bloğu): `limits` Worker'ın TÜM
    // çağrılarına uygulanır; kapıya konsaydı kimlik doğrulamalı MCP yüzeyi de 5 dk CPU ve binlerce alt isteğe açılırdı.
    expect(tam.workflows).toBeUndefined();
    expect(tam.limits).toBeUndefined();
    // AI Gateway kimliği değişken olarak verilir.
    expect(tam.vars.AI_GATEWAY_KIMLIGI).toBe("hukuk-arsiv");
    // Gerçek hesap kimliği yok (yukarıdaki UUID ve 32 onaltılık denetimlerine ek olarak).
    expect(wranglerMetni).not.toMatch(/"(?:database_id|account_id)"\s*:/);
  });

  test("env_ts_ayni_baglama_adlarini_tasir", () => {
    // Her yeni bağlama ve değişken `Env` arayüzünde de bildirilmeli (yoksa kod `env.ARSIV_…`'e tipli erişemez).
    for (const ad of ["ARSIV_SICAK", "ARSIV_SOGUK", "ARSIV_VEKTOR", "AI", "ARSIV_KUYRUK", "ARSIV_KUYRUK_OLU", "ARSIV_PAKET", "AI_GATEWAY_KIMLIGI"]) {
      expect(envMetni, ad).toMatch(new RegExp(`^\\s+${ad}: `, "m"));
    }
    // Workflow bağlamaları kapıda yok: `Env` onları taşımaz (yoksa `env.KORPUS_AKTAR` tipli ama çalışma zamanında undefined olurdu).
    for (const ad of ["KORPUS_AKTAR", "MEVZUAT_TOHUM", "KARAR_SAYIMI"]) expect(envMetni, ad).not.toMatch(new RegExp(`^\\s+${ad}: `, "m"));
    expect(envMetni).toContain("ARSIV_KUYRUK: Queue<ArsivMesaji>");
  });
});

describe("wrangler.jsonc: arşiv kuyruğu (read-through) ve gece cron'u (Görev 10)", () => {
  type Kuyruklu = {
    triggers: { crons: string[] };
    queues: { producers: Array<Record<string, unknown>>; consumers: Array<Record<string, unknown>> };
    limits?: unknown;
    workflows?: unknown;
  };
  const k = jsoncOku(wranglerMetni) as Kuyruklu;

  test("tuketici_uc_denemeden_sonra_olu_mektup_kuyruguna_dusurur", () => {
    // Tek tüketici: `max_retries: 3` (ilk teslimattan sonra en çok 3 yeniden deneme) ve ayrı bir ölü mektup kuyruğu (DLQ). Kalıcı hata sessizce yutulmaz: ileti DLQ'da görünür.
    expect(k.queues.consumers).toHaveLength(1);
    const [tuketici] = k.queues.consumers;
    expect(tuketici).toMatchObject({ max_retries: 3 });
    expect(typeof tuketici!.dead_letter_queue).toBe("string");
    expect(tuketici!.dead_letter_queue).not.toBe(tuketici!.queue);
    // DLQ'nun kendi tüketicisi yoktur (iletiler incelenmek üzere beklemede kalır; bir tüketici onları sessizce silerdi).
    expect(k.queues.consumers.map((c) => c.queue)).not.toContain(tuketici!.dead_letter_queue);
    // DLQ'ya ileti GÖNDEREN bir üretici yoktur: tek istisna `ARSIV_KUYRUK_OLU` bağlamasıdır ve yalnız `metrics()` (bekleyen ileti sayısı; `kaynak_saglik` arşiv bölümü, Görev 13) içindir.
    expect(k.queues.producers.filter((p) => p.queue === tuketici!.dead_letter_queue).map((p) => p.binding)).toEqual(["ARSIV_KUYRUK_OLU"]);
  });

  test("dlq_uretici_baglamasi_yalniz_metrics_icin_kullanilir_hicbir_kod_ileti_gondermez", () => {
    // `ARSIV_KUYRUK_OLU`: kaynak kodunda yalnız `arsiv/saglik.ts` okur, `metrics` dışında hiçbir yöntem çağrılmaz (send/sendBatch yok).
    const saglik = readFileSync(join(GATEWAY, "src", "arsiv", "saglik.ts"), "utf-8");
    expect(saglik).toMatch(/ARSIV_KUYRUK_OLU/);
    expect(saglik).not.toMatch(/ARSIV_KUYRUK_OLU[^;\n]*\.(send|sendBatch)\b/);
    expect(saglik).not.toMatch(/\.(send|sendBatch)\(/);
  });

  // M-4 (Task 13 incelemesi): koruma tek dosyalık metin taramasına dayanmasın. (1) Tip: `Env.ARSIV_KUYRUK_OLU` yalnız `metrics`i açar (derleme zamanı; ihlal `tsc`de görünür: `test/arsiv/dlq-baglamasi-tipi.ts`).
  // (2) Kaynak: bağlama adı `src/**`'de YALNIZ `env.ts` (tanım) ve `arsiv/saglik.ts` (okuma) dosyalarında geçer; yeni bir dosya bağlamayı kullanmaya başlarsa bu test düşer ve gözden geçirilir.
  test("dlq_uretici_baglamasi_src_icinde_yalniz_env_ts_ve_arsiv_saglik_ts_dosyalarinda_gecer", () => {
    const bulunan = srcDosyalari()
      .filter((yol) => yorumsuz(readFileSync(yol, "utf-8")).includes("ARSIV_KUYRUK_OLU"))
      .map((yol) => relative(join(GATEWAY, "src"), yol).split(sep).join("/"))
      .sort();
    expect(bulunan).toEqual(["arsiv/saglik.ts", "env.ts"]);
    expect(readFileSync(join(GATEWAY, "src", "env.ts"), "utf-8")).toMatch(/^\s+ARSIV_KUYRUK_OLU: Pick<Queue<ArsivMesaji>, "metrics">;/m); // `Queue<…>` değil: `send` tipte yok
  });

  // M-1 (Task 13 incelemesi): `kaynak_saglik` `soguk_kunye`yi `MAX(rowid)` ile sayar (11 M satırda `COUNT(*)` bütün tabloyu okurdu); bu, `kunye` yalnız `INSERT OR IGNORE` ile büyüdüğü sürece satır sayısına eşittir
  // (yok sayılan tekrar rowid tüketmez). `INSERT OR REPLACE`/upsert sayıyı şişirir, silme üst sınıra çevirir (ölçüm: kaynak-saglik.workers.test.ts). `kunye`ye yazan her deyim bu yüzden tam olarak
  // `INSERT OR IGNORE INTO kunye` olmalıdır; başka bir yazma (REPLACE, UPDATE, DELETE, çakışmada güncelleme) eklenirse bu test düşer: önce `arsiv/saglik.ts` `soguk_kunye` sayımı gözden geçirilmelidir.
  test("kunye_tablosuna_yazan_her_deyim_yalniz_insert_or_ignore_dir_max_rowid_sayimi_bunu_varsayar", () => {
    const YAZMA = /\b(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM)\s+["`\[]?kunye\b/gi;
    const yazmalar: string[] = [];
    const dosyalar = [...srcDosyalari(), ...readdirSync(join(GATEWAY, "migrations", "arsiv_soguk")).filter((a) => a.endsWith(".sql")).map((a) => join(GATEWAY, "migrations", "arsiv_soguk", a))];
    for (const yol of dosyalar) {
      const metin = yorumsuz(readFileSync(yol, "utf-8"));
      for (const m of metin.matchAll(YAZMA)) {
        // Deyimin gövdesi: SQL metninin kapandığı yere (ters tırnak, çift tırnak ya da `;`) kadar.
        const govde = metin.slice(m.index).split(/[`";]/, 1)[0]!;
        yazmalar.push(`${relative(GATEWAY, yol).split(sep).join("/")}: ${m[0].replace(/\s+/g, " ")}${/\bON\s+CONFLICT\b/i.test(govde) ? " … ON CONFLICT" : ""}`);
      }
    }
    expect(yazmalar).toEqual(["src/arsiv/ice-aktarma/korpus.ts: INSERT OR IGNORE INTO kunye"]);
  });

  test("tuketici_parti_ve_eszamanlilik_acikca_sabitlenir_30_sn_cpu_sinirina_sigar", () => {
    // Varsayılanlar (parti 10, eşzamanlılık otomatik) bırakılırsa en kötü 10'luk parti (2 MiB HTML ≈ 2,5 sn CPU/belge, sıralı) ≈ 25 sn ile varsayılan 30 sn CPU sınırına dayanır; kapıya `limits` konmaz.
    const [t] = k.queues.consumers;
    const EN_KOTU_BELGE_CPU_SN = 2.5; // Node ölçümünden ekstrapolasyon (workerd'de ölçülmedi): Görev 14 kanaryasında doğrulanır
    expect(Number.isInteger(t!.max_batch_size)).toBe(true);
    expect((t!.max_batch_size as number) * EN_KOTU_BELGE_CPU_SN).toBeLessThanOrEqual(30 / 2); // en az 2 kat pay
    expect(t!.max_batch_size as number).toBeGreaterThanOrEqual(1);
    // Gece 1000 vektör iletisi aynı D1'e ve Workers AI'ya yüklenir: otomatik eşzamanlılık (onlarca tüketici) yerine küçük, açık bir üst sınır.
    expect(Number.isInteger(t!.max_concurrency)).toBe(true);
    expect(t!.max_concurrency as number).toBeGreaterThanOrEqual(1);
    expect(t!.max_concurrency as number).toBeLessThanOrEqual(5);
  });

  test("tuketici_max_retries_kodla_ayni_ve_son_teslimat_olu_mektup_esigidir", () => {
    // `KUYRUK_MAX_RETRIES` (arsiv/kuyruk.ts) son teslimatı (`attempts > KUYRUK_MAX_RETRIES`) belirler: wrangler'daki `max_retries` ile ayrışırsa `arsiv_kuyruk_olu_mektup` olayı yanlış denemede yazılır.
    const kuyrukMetni = readFileSync(join(GATEWAY, "src", "arsiv", "kuyruk.ts"), "utf-8");
    const m = /export const KUYRUK_MAX_RETRIES = (\d+);/.exec(kuyrukMetni);
    expect(m, "KUYRUK_MAX_RETRIES bulunamadı").not.toBeNull();
    expect(Number(m![1])).toBe(k.queues.consumers[0]!.max_retries);
  });

  test("uretici_ve_tuketici_ayni_kuyruk_adlari_ustaz_oneklidir", () => {
    // Kuyruk adları hesapta benzersizdir: projeye ait `ustaz-` öneki (worker adı `ustaz-hukuk` ile aynı aile).
    expect(k.queues.producers).toHaveLength(2);
    expect(k.queues.producers[0]).toEqual({ binding: "ARSIV_KUYRUK", queue: "ustaz-arsiv-ici" });
    expect(k.queues.consumers[0]!.queue).toBe(k.queues.producers[0]!.queue);
    // İkinci üretici DLQ'nun kendisidir (yalnız `metrics()`): tüketicinin `dead_letter_queue` değeriyle aynı kuyruğa bağlanmak ZORUNDADIR (başka kuyruğun sayısı DLQ sayılmaz).
    expect(k.queues.producers[1]).toEqual({ binding: "ARSIV_KUYRUK_OLU", queue: k.queues.consumers[0]!.dead_letter_queue });
    for (const ad of [k.queues.producers[0]!.queue, k.queues.producers[1]!.queue, k.queues.consumers[0]!.dead_letter_queue]) expect(ad, String(ad)).toMatch(/^ustaz-[a-z0-9-]+$/);
  });

  test("kurulum_belgesi_ayni_kuyruk_adlarini_olusturur", () => {
    // docs/kurulum.md §D.2 komutları wrangler.jsonc ile aynı adları açmalı (adlar eşleşmezse deploy kuyruğu bulamaz).
    const kurulum = readFileSync(join(KOK, "docs", "kurulum.md"), "utf-8");
    for (const ad of [k.queues.consumers[0]!.queue, k.queues.consumers[0]!.dead_letter_queue]) {
      expect(kurulum, String(ad)).toMatch(new RegExp("^npx wrangler queues create " + String(ad) + "\\s*$", "m"));
    }
    expect(kurulum).not.toMatch(/queues create arsiv-ici/); // eski, önekli olmayan ad
  });

  test("dort_cron_kanarya_gece_bakimi_vektor_doldurma_ve_doktrin", () => {
    // 17 6 * * * = 09:17 İstanbul (kanarya); 30 0 * * * = 03:30 İstanbul (gece arşiv bakımı: yarım kalan vektörleri yeniden kuyruğa atar). src/zamanlanmis.ts ifadeye göre ayırır.
    // Üçüncüsü on dakikada bir vektör kuyruğunu doldurur; dakikaları gece işininkiyle (30) çakışmaz: ikisi aynı anda koşup aynı belgeyi iki kez atmasın.
    // Dördüncüsü (50 2 * * * = 05:50 İstanbul) doktrin künyelerini toplar; dakikası hiçbir işinkiyle çakışmaz.
    expect(k.triggers.crons).toEqual(["17 6 * * *", "30 0 * * *", "3,13,23,33,43,53 * * * *", "50 2 * * *"]);
    expect(k.triggers.crons[2]!.split(" ")[0]!.split(",")).not.toContain("30");
    const zamanlanmis = readFileSync(join(GATEWAY, "src", "zamanlanmis.ts"), "utf-8");
    for (const ifade of k.triggers.crons) expect(zamanlanmis, ifade).toContain('"' + ifade + '"');
  });

  test("kapida_limits_ve_workflows_kuyruk_eklenince_de_yok", () => {
    // Kuyruk tüketicisi kapıda çalışır: `limits` (cpu_ms, subrequests) Worker'ın TÜM çağrılarına uygulanacağından kapıya konmaz (ayrı içe aktarma Worker'ı).
    expect(k.limits).toBeUndefined();
    expect(k.workflows).toBeUndefined();
  });

  test("queue_isleyicisi_varsayilan_disa_aktarimda_ve_gece_adimi_zamanlanmista_baglidir", () => {
    const indexMetni = readFileSync(join(GATEWAY, "src", "index.ts"), "utf-8");
    expect(indexMetni).toMatch(/^\s+queue: async \(parti: MessageBatch<ArsivMesaji>, ortam: Env\) => \(await import\("\.\/arsiv\/kuyruk"\)\)\.arsivKuyruguIsle\(parti, ortam\),/m);
    expect(readFileSync(join(GATEWAY, "src", "zamanlanmis.ts"), "utf-8")).toMatch(/geceYenidenKuyrukla\(env, dikis\.arsiv\)/);
  });
});

describe("wrangler.jsonc: TLS köprüsü servis bağlaması", () => {
  type Kapi = {
    services?: Array<Record<string, unknown>>;
    containers?: unknown;
    workflows?: unknown;
    limits?: unknown;
    durable_objects: { bindings: Array<{ name: string; class_name: string }> };
    [anahtar: string]: unknown;
  };
  const kapi = jsoncOku(wranglerMetni) as Kapi;
  const kopruAyari = jsoncOku(readFileSync(join(GATEWAY, "kaplar", "tls-koprusu", "wrangler.jsonc"), "utf-8")) as { name: string };

  test("tls_koprusu_servis_baglamasi_var_ve_hedefi_kopru_worker_inin_adidir", () => {
    // Köprüye erişimin TEK yolu: genel adresi yoktur (kaplar/tls-koprusu/wrangler.jsonc; yapilandirma.test.ts). Hedef ad köprünün kendi `name`iyle birebir aynı olmalı (yoksa deploy çözemez).
    expect(kapi.services).toEqual([{ binding: "TLS_KOPRUSU", service: "ustaz-hukuk-tls-koprusu" }]);
    expect(kopruAyari.name).toBe("ustaz-hukuk-tls-koprusu");
    expect(kapi.services?.[0]?.service).toBe(kopruAyari.name);
    // Bağlama yalnız ad + hedef taşır: başka bir ortama/giriş noktasına yönlendirme (`environment`, `entrypoint`, `props`) yoktur.
    expect(Object.keys(kapi.services?.[0] ?? {}).sort()).toEqual(["binding", "service"]);
  });

  test("kapida_container_ve_kopru_durable_object_i_yok_limits_ve_workflows_hala_yok", () => {
    // Container ve onun Durable Object'i (`KOPRU`) köprü Worker'ındadır; kapı yalnız servis bağlaması tutar. `limits` ve `workflows` kapıya SIZMAMALI (yukarıdaki arşiv bloğu ve ice-aktarma bloğu):
    // `limits` Worker'ın TÜM çağrılarına uygulanır, kimlik doğrulamalı MCP yüzeyini de açardı.
    expect(kapi.containers).toBeUndefined();
    expect(kapi.durable_objects.bindings.map((b) => b.name).sort()).toEqual(["BEKCI", "MCP_OBJECT"]);
    expect(kapi.workflows).toBeUndefined();
    expect(kapi.limits).toBeUndefined();
    // Genel yüzey değişmedi: köprü bağlaması yeni bir rota ya da alan adı getirmez.
    expect(ayar.workers_dev).toBe(true);
    expect(ayar.routes).toBeUndefined();
    expect(ayar.route).toBeUndefined();
  });

  test("env_ts_tls_koprusu_istege_bagli_fetcher_olarak_bildirilir", () => {
    // İsteğe bağlı (`?`): bağlama yokken kapı AÇIK hata verir (`ayristirma/kopru_yok`, kaynak/kopru.ts); zorunlu bildirmek bu yolu tipten gizlerdi.
    const envMetni = readFileSync(join(GATEWAY, "src", "env.ts"), "utf-8");
    expect(envMetni).toMatch(/^\s+TLS_KOPRUSU\?: Fetcher;/m);
    expect(envMetni).toMatch(/^\s+BILDIRIM\?: /m); // bağ izlenen dosyada kapalıdır (`yapilandirma-esitligi.test.ts`)
  });
});

describe("wrangler.jsonc: OAuth hız sınırı bağlaması (R3 I-1)", () => {
  type Hiz = { ratelimits?: Array<{ name: string; namespace_id: string; simple: { limit: number; period: number }; scope?: string }> };
  const hiz = jsoncOku(wranglerMetni) as Hiz;

  test("ratelimits_baglamasi_OAUTH_HIZ_SINIRI_10_istek_60_sn_ve_wrangler_semasina_uygun", () => {
    // Sözdizimi kurulu wrangler (4.176) şemasından doğrulandı: üst düzey `ratelimits[]` = { name, namespace_id (metin), simple: { limit, period ∈ {10, 60} }, scope? }.
    expect(hiz.ratelimits).toEqual([{ name: "OAUTH_HIZ_SINIRI", namespace_id: expect.stringMatching(/^[0-9]+$/), simple: { limit: 10, period: 60 } }]);
    const sema = JSON.parse(readFileSync(join(GATEWAY, "node_modules", "wrangler", "config-schema.json"), "utf-8")) as { definitions: { RawConfig: { properties: Record<string, unknown> } } };
    expect(Object.keys(sema.definitions.RawConfig.properties)).toContain("ratelimits"); // sözdizimi kurulu sürümde destekleniyor
    const oge = (sema.definitions.RawConfig.properties.ratelimits as { items: { required: string[]; properties: { simple: { properties: { period: { enum: number[] } } } } } }).items;
    expect(oge.required).toEqual(["name", "namespace_id", "simple"]);
    expect(oge.properties.simple.properties.period.enum).toContain(hiz.ratelimits![0]!.simple.period);
  });

  test("env_ts_baglamayi_istege_bagli_RateLimit_olarak_bildirir_ve_index_ts_yalniz_register_ile_token_yollarini_sinirlar", () => {
    const envMetni = readFileSync(join(GATEWAY, "src", "env.ts"), "utf-8");
    expect(envMetni).toMatch(/^\s+OAUTH_HIZ_SINIRI\?: RateLimit;/m);
    const indexMetni = readFileSync(join(GATEWAY, "src", "index.ts"), "utf-8");
    expect(indexMetni).toMatch(/^const KAYIT_YOLU = "\/oauth\/register";$/m);
    expect(indexMetni).toMatch(/new Set\(\[KAYIT_YOLU, "\/oauth\/token"\]\)/);
    // Sıra: önce hız sınırı, sonra Access'siz kapıda kapalı kayıt, sonra kayıt gövdesinin sınırı, en son OAuth sağlayıcısı.
    expect(indexMetni).toMatch(
      /= \(await oauthHizSiniri\(istek, ortam\)\) \?\? kayitKapaliYaniti\(istek, ortam\) \?\? \(await oauthGovdesiniSinirla\(istek\)\);\r?\n\s+return gecen instanceof Response \? gecen : saglayici\.fetch\(gecen, ortam, ctx\);/,
    );
  });

  test("wrangler_jsonc_hiz_sinirini_WAF_kurali_onerisi_olarak_birakmaz: kod duzeyinde sinir yorumu var", () => {
    expect(wranglerMetni).not.toMatch(/WAF'ta bu yola\s+bir hız sınırı kuralı/);
    expect(wranglerMetni).toMatch(/Hız sınırı[\s\S]*KOD DÜZEYİNDE/);
  });
});

describe("wrangler.jsonc: günlük/observability kararı (R3 M-12)", () => {
  test("kapida_kalici_gunluk_workers_logs_ACIK_DEGIL_ve_karar_yorumda_belgeli", () => {
    // Kütüphane/SDK günlükleri (agents, OAuth sağlayıcısı, MCP SDK) denetlenemez; kod günlükleri sorgu/PII taşımayacak biçimde yazılır ama kütüphane çıktısı ayrı. Bu yüzden Workers Logs
    // (kalıcı günlük) kapalıdır: `observability` ya hiç yoktur ya da `enabled: true` DEĞİLDİR. Açmak kullanıcı kararıdır (önce kütüphane günlükleri denetlenmeli); bu test o kararı pinler.
    const gozlem = (ayar as { observability?: { enabled?: boolean } }).observability;
    expect(gozlem === undefined || gozlem.enabled !== true).toBe(true);
    expect(wranglerMetni).toMatch(/Workers Logs/);
    expect(wranglerMetni).toMatch(/wrangler tail/);
  });
});

describe("package.json: @modelcontextprotocol/server bağımlılığı (R3 M-13)", () => {
  test("agents_mcp_bu_paketi_ice_aktariyorsa_bagimlilik_gereklidir_aksi_halde_kaldirilmalidir", () => {
    // 3-rapor M-13 "kullanılmıyor" dedi; ama `agents/mcp` (src/index.ts'in McpAgent'i) paketi STATİK içe aktarır ve `agents` bunu yalnız İSTEĞE BAĞLI peer olarak bildirir:
    // paket `package.json`dan çıkarılırsa npm onu yüklemez ve `wrangler deploy` paketlemesi `agents/mcp` içinde çözümlenemeyen içe aktarmayla düşer. Bu test iki yönde tutarlılığı zorlar:
    // agents içe aktarmayı bıraktığı gün (sürüm yükseltmesi) bağımlılığın kaldırılması gerektiği burada görünür.
    const paket = JSON.parse(readFileSync(join(GATEWAY, "package.json"), "utf-8")) as { dependencies: Record<string, string> };
    const agentsMcp = readFileSync(join(GATEWAY, "node_modules", "agents", "dist", "mcp", "index.js"), "utf-8");
    const ice = /from "@modelcontextprotocol\/server"/.test(agentsMcp);
    if (ice) expect(paket.dependencies).toHaveProperty("@modelcontextprotocol/server");
    else expect(paket.dependencies, "agents/mcp artık paketi içe aktarmıyor: bağımlılığı kaldırın").not.toHaveProperty("@modelcontextprotocol/server");
    // src, test ve scripts bu paketi doğrudan kullanmaz (doğrudan kullanım yok; bağımlılık yalnız agents/mcp içindir).
    for (const dosya of [...srcDosyalari()]) expect(readFileSync(dosya, "utf-8"), dosya).not.toMatch(/from "@modelcontextprotocol\/server/);
  });
});

describe("wrangler.ice-aktarma.jsonc: ayrı, dışa kapalı içe aktarma Worker'ı", () => {
  type Ice = {
    name: string;
    main: string;
    workers_dev: boolean;
    preview_urls: boolean;
    routes?: unknown;
    route?: unknown;
    triggers?: unknown;
    durable_objects?: unknown;
    migrations?: unknown;
    queues?: unknown;
    services?: unknown;
    limits?: { cpu_ms?: number; subrequests?: number };
    d1_databases: Array<Record<string, unknown>>;
    r2_buckets: Array<Record<string, unknown>>;
    workflows: Array<Record<string, unknown>>;
    vars: Record<string, string>;
    [anahtar: string]: unknown;
  };
  const iceMetni = readFileSync(join(GATEWAY, "wrangler.ice-aktarma.jsonc"), "utf-8");
  const ice = jsoncOku(iceMetni) as Ice;
  const kapi = jsoncOku(wranglerMetni) as { d1_databases: Array<Record<string, unknown>>; r2_buckets: Array<Record<string, unknown>> };

  test("limits_yalniz_burada_cpu_ve_alt_istek_kapida_yok", () => {
    // `limits` Worker'ın TÜM çağrılarına uygulanır: yalnız dışa kapalı içe aktarma Worker'ında olmalı (kapıda `limits` yok: yukarıdaki blok).
    expect(ice.limits).toEqual({ cpu_ms: 300000, subrequests: 1000000 });
    expect((jsoncOku(wranglerMetni) as { limits?: unknown }).limits).toBeUndefined();
    // Değerlerin en büyük satır grubu ölçülmeden indirilmeyeceği yorumda yazılıdır (ilk kanarya: 2026-12-22, küçük AYM dosyası).
    expect(iceMetni).toMatch(/ölçülmeden DÜŞÜRÜLMEZ/);
  });

  test("workers_dev_kapali_sifir_genel_yuzey", () => {
    expect(ice.workers_dev).toBe(false);
    expect(ice.preview_urls).toBe(false);
    for (const ad of ["routes", "route", "triggers", "durable_objects", "migrations", "queues", "services", "vpc_services", "assets", "browser", "containers"]) {
      expect(ice[ad], ad).toBeUndefined();
    }
  });

  test("ad_giris_ve_uc_workflow_sinifi", () => {
    expect(ice.name).toBe("ustaz-hukuk-ice-aktarma");
    expect(ice.name).not.toBe(ayar.name);
    expect(ice.main).toBe("src/ice-aktarma-giris.ts");
    expect(Object.fromEntries(ice.workflows.map((w) => [w.name as string, [w.binding, w.class_name]]))).toEqual({
      "korpus-aktar": ["KORPUS_AKTAR", "KorpusIceAktarma"],
      "mevzuat-tohum": ["MEVZUAT_TOHUM", "MevzuatTohum"],
      "karar-sayimi": ["KARAR_SAYIMI", "KararSayimi"],
    });
    // Workflow tanımı yerel bir sınıfa bağlıdır: `script_name` (başka Worker'a çapraz bağlama) yoktur.
    for (const w of ice.workflows) expect(w, JSON.stringify(w)).not.toHaveProperty("script_name");
  });

  test("yalniz_workflow_in_kullandigi_baglamalar_kapidakilerle_ayni_kaynaklar", () => {
    // Aynı veritabanları ve kova (yoksa içe aktarma başka bir yere yazar); gömme/vektör bağlaması YOK (içe aktarma gömme yapmaz).
    expect(Object.fromEntries(ice.d1_databases.map((d) => [d.binding as string, d]))).toEqual(
      Object.fromEntries(kapi.d1_databases.map((d) => [d.binding as string, d])),
    );
    expect(ice.r2_buckets).toEqual([{ binding: "ARSIV_PAKET", bucket_name: "loop-hukuk-arsiv" }]);
    expect(kapi.r2_buckets).toEqual(expect.arrayContaining(ice.r2_buckets));
    for (const ad of ["vectorize", "ai", "kv_namespaces"]) expect(ice[ad], ad).toBeUndefined();
    expect(Object.keys(ice.vars)).toEqual(["UA_ILETISIM"]);
    expect(ice.vars.UA_ILETISIM).toBe("");
  });

  test("gercek_kaynak_kimligi_ve_hesap_yok", () => {
    expect(ice).not.toHaveProperty("account_id");
    for (const d of ice.d1_databases) expect(d, JSON.stringify(d)).not.toHaveProperty("database_id");
    expect(iceMetni).not.toMatch(/"(?:database_id|account_id)"\s*:/);
    expect(iceMetni).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(iceMetni).not.toMatch(/\b[0-9a-f]{32}\b/i);
  });

  test("kapi_paketi_icerik_aktarma_modullerini_dis_aktarmaz", () => {
    // Kapının girişi (src/index.ts) Workflow sınıflarını dışa aktarmaz ve içe aktarma modüllerini içe almaz (hyparquet/fzstd kapı paketine girmesin).
    const indexMetni = readFileSync(join(GATEWAY, "src", "index.ts"), "utf-8");
    expect(indexMetni).not.toMatch(/KorpusIceAktarma|MevzuatTohum|KararSayimi|ice-aktarma|hyparquet|fzstd/);
    // İçe aktarma girişi üç sınıfı dışa aktarır ve yalnız onları (+ 404 `fetch`).
    const girisMetni = readFileSync(join(GATEWAY, "src", "ice-aktarma-giris.ts"), "utf-8");
    expect(girisMetni).toMatch(/export \{ KorpusIceAktarma \} from "\.\/arsiv\/ice-aktarma\/korpus"/);
    expect(girisMetni).toMatch(/export \{ MevzuatTohum \} from "\.\/arsiv\/ice-aktarma\/mevzuat-tohum"/);
    expect(girisMetni).toMatch(/export \{ KararSayimi \} from "\.\/arsiv\/ice-aktarma\/karar-sayimi"/);
  });
});

/**
 * Kaynak metinde `ORTAM` DEĞERİNİ OKUYAN yerlerin sayısı (yorum satırları sayılmaz). Üç biçim yakalanır:
 *  - üye erişimi: herhangi bir tanımlayıcıdan sonra `.ORTAM` ya da `?.ORTAM` (`env.ORTAM`, `ortam.ORTAM`, `this.env.ORTAM`);
 *  - köşeli erişim: `env["ORTAM"]`;
 *  - yapı bozumlama: `{ ... ORTAM ... }` deseninin ardından `:` (tür), `=` (atama) ya da `) =>` / `) {` (parametre) gelmesi.
 * `Env` arayüzündeki üye bildirimi (`ORTAM: "uretim" | "gelistirme";`) okuma DEĞİLDİR ve sayılmaz.
 * Sınır: dinamik erişim (`env[anahtar]`) statik olarak yakalanamaz.
 */
function ortamOkumaSayisi(kaynak: string): number {
  const kod = kaynak
    .split(/\r?\n/)
    .filter((satir) => !/^\s*(\/\/|\*|\/\*)/.test(satir)) // yorum satırları
    .join("\n");
  const uye = kod.match(/(?:\?\.|\.)\s*ORTAM\b/g)?.length ?? 0;
  const kose = kod.match(/\[\s*["'`]ORTAM["'`]\s*\]/g)?.length ?? 0;
  const bozumlama = kod.match(/\{[^{}]*\bORTAM\b[^{}]*\}\s*(?::|=(?!=)|\)\s*(?:=>|\{))/g)?.length ?? 0;
  return uye + kose + bozumlama;
}

describe("ORTAM === \"gelistirme\" denetiminin açtığı yerler", () => {
  test("yalniz_belgelenen_uc_yer_ORTAM_okur", () => {
    // docs/kurulum.md §A.10 tablosu: yalnız erisim.ts (geliştirme anahtarı: 1). (Eski TR işçisi istemcisinin http izni ve loopback istisnası, istemciyle birlikte kalktı.)
    // Yeni bir yer eklenirse (örn. ayrıntılı hata/günlük; `env.ORTAM`, `ortam.ORTAM` ya da `const { ORTAM } = env`) bu test düşer:
    // önce tabloyu ve güvenlik etkisini güncelleyin.
    const dizin = join(GATEWAY, "src");
    const sayilar: Record<string, number> = {};
    for (const ad of readdirSync(dizin).filter((a) => a.endsWith(".ts"))) {
      const adet = ortamOkumaSayisi(readFileSync(join(dizin, ad), "utf-8"));
      if (adet > 0) sayilar[ad] = adet;
    }
    expect(sayilar).toEqual({ "erisim.ts": 1 });
  });

  describe("ortamOkumaSayisi (bekçinin kendisi)", () => {
    test.each([
      ["env_noktasi", 'if (env.ORTAM === "gelistirme") return true;'],
      ["baska_tanimlayici_noktasi", 'if (ortam.ORTAM !== "uretim") gevset();'],
      ["this_env", 'const acik = this.env.ORTAM === "gelistirme";'],
      ["istege_bagli_zincir", 'const o = env?.ORTAM;'],
      ["kose_cift_tirnak", 'const o = env["ORTAM"];'],
      ["kose_tek_tirnak", "const o = env['ORTAM'];"],
      ["bozumlama_tek_satir", "const { ORTAM } = env;"],
      ["bozumlama_yeniden_adlandirma", "const { baska, ORTAM: o } = env;"],
      ["bozumlama_cok_satir", "const {\n  baska,\n  ORTAM,\n} = env;"],
      ["bozumlama_parametre_turlu", "function f({ ORTAM }: Env) { return ORTAM; }"],
      ["bozumlama_ok_islevi_parametresi", "const f = ({ ORTAM }) => ORTAM;"],
    ])("yakalar_%s", (_ad, kaynak) => {
      expect(ortamOkumaSayisi(kaynak), kaynak).toBeGreaterThanOrEqual(1);
    });

    test.each([
      ["arayuz_uyesi", 'interface Env {\n  ORTAM: "uretim" | "gelistirme";\n  BASKA?: string;\n}'],
      ["satir_yorumu", '// env.ORTAM === "gelistirme" burada yorumdur'],
      ["blok_yorum_govdesi", "/**\n * ortam.ORTAM ve const { ORTAM } = env\n */"],
      ["benzer_adlar", "const a = env.ORTAMLAR; const b = KORTAM; const c = env.XORTAM;"],
      ["nesne_degeri_yazma", 'const yeni = { ...env, ORTAM: "uretim" };'],
    ])("saymaz_%s", (_ad, kaynak) => {
      expect(ortamOkumaSayisi(kaynak), kaynak).toBe(0);
    });

    test("her_okuma_ayri_sayilir", () => {
      expect(ortamOkumaSayisi('a(env.ORTAM); b(ortam.ORTAM); const { ORTAM } = env;')).toBe(3);
    });
  });
});

describe("wrangler.jsonc: ORTAM yorumu", () => {
  test("gecici_canli_yayin_var_ORTAM_gelistirme_yorumda_gecer", () => {
    const i = wranglerMetni.indexOf('"ORTAM": "uretim"');
    expect(i).toBeGreaterThan(0);
    // `"ORTAM": "uretim"` satırından hemen önceki yorum bloğu.
    const yorum = wranglerMetni.slice(wranglerMetni.lastIndexOf('"vars"', i), i);
    expect(yorum).toContain("--var ORTAM:gelistirme");
    expect(yorum).toContain("§A.10");
    expect(yorum).toMatch(/\.dev\.vars/);
    expect(yorum).not.toMatch(/yalnız \.dev\.vars ile açılır/); // eski (artık eksik) iddia
  });
});

describe("git dışı yerel yapılandırma", () => {
  test("gitignore_gateway_wrangler_yerel_kopyalarini_kapsar", () => {
    // Hesaba/kişiye özel değerler (UA_ILETISIM, KV kimlikleri) yalnız bu kopyalarda tutulur (docs/kurulum.md §A.4); izlenen wrangler.jsonc yer tutucuda kalır.
    const satirlar = readFileSync(join(KOK, ".gitignore"), "utf-8")
      .split(/\r?\n/)
      .map((satir) => satir.trim());
    expect(satirlar).toContain("gateway/wrangler.yerel*.jsonc");
    // Kalıp gerçekten yerel kopyaları ve ikincisini (geliştirme) eşler, izlenen dosyayı eşlemez.
    const kalip = /^wrangler\.yerel.*\.jsonc$/;
    expect(kalip.test("wrangler.yerel.jsonc")).toBe(true);
    expect(kalip.test("wrangler.yerel-gelistirme.jsonc")).toBe(true);
    expect(kalip.test("wrangler.yerel-ice-aktarma.jsonc")).toBe(true); // içe aktarma Worker'ının D1 kimlikli yerel kopyası (docs/kurulum.md §D.4)
    expect(kalip.test("wrangler.jsonc")).toBe(false);
    expect(kalip.test("wrangler.ice-aktarma.jsonc")).toBe(false); // izlenen, kimliksiz dosya
    expect(kalip.test("wrangler.olcum.jsonc")).toBe(false);
  });
});

describe("jsonc yardımcısı", () => {
  test("dizgi_icindeki_egik_cizgiler_korunur_yorumlar_ve_sondaki_virgul_atilir", () => {
    const metin = `{
      // satır yorumu
      "a": "https://x.invalid/mcp", // sonda yorum
      /* blok */ "b": [1, 2,],
    }`;
    expect(jsoncOku(metin)).toEqual({ a: "https://x.invalid/mcp", b: [1, 2] });
    expect(jsoncAyikla(metin)).toContain("https://x.invalid/mcp");
  });

  test("dizgi_icindeki_virgul_parantez_dizileri_ve_kacisli_tirnaklar_bozulmaz", () => {
    // Dizgi içindeki `,}` / `,]` sondaki virgül DEĞİLDİR; yorum benzeri `//` ve `/*` de dizgi içinde korunur.
    const metin = String.raw`{
      "a": ",}",
      "b": ",]",
      "c": "kacis \", } ve // yorum degil /* de degil */",
      "d": [1, 2, ],   // sondaki virgul gercek
      "e": { "x": 1, },
    }`;
    expect(jsoncOku(metin)).toEqual({
      a: ",}",
      b: ",]",
      c: 'kacis ", } ve // yorum degil /* de degil */',
      d: [1, 2],
      e: { x: 1 },
    });
  });

  test("yorumdan_sonra_gelen_kapanista_sondaki_virgul_atilir", () => {
    expect(jsoncOku('{"a": [1, /* araya yorum */ ], "b": 2, // son\n}')).toEqual({ a: [1], b: 2 });
  });
});
