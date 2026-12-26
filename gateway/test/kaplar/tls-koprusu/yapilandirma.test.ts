// TLS köprüsü yapılandırması (statik): wrangler.jsonc, Dockerfile, .dockerignore, K4 taraması. Düz Node testi: dosyaları okur; Docker çalıştırmaz, ağa çıkmaz.
//
// Bu testler köprünün GÜVENLİK sınırlarını yapılandırma düzeyinde sabitler: genel adres yok (yalnız servis bağlaması), sır yok, görüntü yalnız kök olmayan kullanıcıyla ve
// sabitlenmiş sertifikayla çalışır, TLS doğrulamasını kapatan hiçbir desen yok.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { jsoncOku } from "../../yardimci/jsonc";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const KOK = join(GATEWAY, "..");
const KOPRU = join(GATEWAY, "kaplar", "tls-koprusu");

const oku = (...yol: string[]): string => readFileSync(join(KOPRU, ...yol), "utf8");
const wrangler = jsoncOku(oku("wrangler.jsonc")) as Record<string, unknown> & {
  name: string;
  main: string;
  workers_dev: boolean;
  preview_urls: boolean;
  containers: { class_name: string; scheduling_policy: string; images: Record<string, { dockerfile?: string; build_context?: string; image?: string }> }[];
  durable_objects: { bindings: { name: string; class_name: string }[] };
  exports: Record<string, { type: string; storage: string }>;
};
const dockerfileHam = oku("Dockerfile");
/**
 * Dockerfile'ın ETKİN talimatları: yorum satırları atılır, SONRA `\` ile bölünmüş satırlar birleştirilir. Talimat denetimleri bunun üzerinde yapılır; yoksa yorum satırına
 * çevrilmiş bir `RUN` (yapı sırasında sabitleme denetimi) ya da `USER` hâlâ "var" sayılırdı. Sıra Docker'ınkidir: yorumda satır devamı yoktur; önce birleştirilseydi `\` ile
 * biten bir yorum altındaki talimatı gizlerdi.
 */
const etkinTalimatlar = (ham: string): string =>
  ham
    .split(/\r?\n/)
    .filter((satir) => !/^\s*#/.test(satir))
    .join("\n")
    .replace(/\\\n/g, " ");
const dockerfile = etkinTalimatlar(dockerfileHam);
/** `FROM` satırları: [görüntü, gerisi]. Docker talimat adında büyük/küçük harf ayırmaz ve baştaki boşluğu yok sayar. */
const tabanlar = (talimatlar: string) => [...talimatlar.matchAll(/^[ \t]*FROM[ \t]+(\S+)(.*)$/gim)].map((m) => [m[1]!, m[2]!] as const);
/** `COPY --from=<kaynak>` kaynakları (`--from` başka bayraklardan sonra da gelebilir). */
const kopyaKaynaklari = (talimatlar: string) => [...talimatlar.matchAll(/^[ \t]*COPY[ \t](?:.*[ \t])?--from=(\S+)/gim)].map((m) => m[1]!);

describe("wrangler.jsonc (köprü Worker'ı)", () => {
  test("genel_adres_yok: workers.dev, önizleme adresi, rota, zamanlayıcı ve dış bağlama tanımlı değil", () => {
    expect(wrangler.name).toBe("ustaz-hukuk-tls-koprusu");
    expect(wrangler.workers_dev).toBe(false);
    expect(wrangler.preview_urls).toBe(false);
    for (const anahtar of ["routes", "route", "triggers", "services", "kv_namespaces", "r2_buckets", "d1_databases", "queues", "vars", "ai", "vectorize", "vpc_services", "secrets"]) {
      expect(wrangler[anahtar], anahtar).toBeUndefined();
    }
  });

  test("platform_gunlugu_kapali: istek adresleri (sorgu terimleri) platform günlüğüne yazılmaz", () => {
    expect(wrangler.observability).toEqual({ enabled: false });
  });

  test("container_ve_durable_object_birbirine_bagli", () => {
    expect(wrangler.containers).toHaveLength(1);
    const c = wrangler.containers[0]!;
    expect(c.class_name).toBe("TlsKoprusu");
    expect(c.scheduling_policy).toBe("durable_object");
    expect(Object.keys(c.images)).toEqual(["base"]);
    expect(c.images.base).toEqual({ dockerfile: "./Dockerfile" });
    expect(wrangler.durable_objects.bindings).toEqual([{ name: "KOPRU", class_name: "TlsKoprusu" }]);
    expect(wrangler.exports.TlsKoprusu).toEqual({ type: "durable-object", storage: "sqlite" });
    // Worker kodu aynı adlı sınıfı dışa aktarır ve görüntüyü `images.base` adıyla seçer.
    const kod = oku("src", "index.ts");
    expect(kod).toMatch(/export class TlsKoprusu extends DurableObject/);
    expect(kod).toContain("container.images.base");
    expect(existsSync(join(KOPRU, wrangler.main))).toBe(true);
  });

  test("container_tek_ornek_kodla_saglanir: yapılandırmada max_instances YOK (wrangler DO-yönetimli Container'da reddeder), Worker yalnız tek adlı Durable Object'e gider (R5 M-11, Y-C1)", () => {
    // `max_instances` DO-yönetimli Container'da desteklenmez (wrangler 4.176: "Unsupported fields for Durable Object-managed Containers"); alan hiçbir container kaydında bulunmaz.
    // Asıl denetim wrangler'ın kendi doğrulamasıdır: test/wrangler-dogrulama.test.ts. Bu test yalnız TEK ÖRNEĞİN kodla sağlandığını sabitler.
    for (const container of wrangler.containers) expect(container).not.toHaveProperty("max_instances");
    expect(oku("wrangler.jsonc")).not.toMatch(/^[^/\n]*"max_instances"/m); // yorum satırları dışında alan yok
    const kod = oku("src", "index.ts");
    expect(kod).toContain('const TEK_ORNEK = "tekil"');
    // Container'a giden TEK yol bu adlı örnektir: her Durable Object örneği kendi Container'ını yönetir, yani başka bir ad/kimlik üretmek ikinci bir Container demektir.
    expect([...kod.matchAll(/\bKOPRU\.(\w+)\(([^)]*)\)/g)].map((m) => `${m[1]}(${m[2]})`)).toEqual(["getByName(TEK_ORNEK)"]);
  });

  test("kapi_baglamasi_onerisi: README ve wrangler yorumu aynı servis adını söyler", () => {
    const bagi = '"services": [{ "binding": "TLS_KOPRUSU", "service": "ustaz-hukuk-tls-koprusu" }]';
    expect(oku("wrangler.jsonc")).toContain(bagi);
    // Kapı Worker'ı bu bağlamayı `env.TLS_KOPRUSU` adıyla okur.
    expect(readFileSync(join(GATEWAY, "src", "kaynak", "kopru.ts"), "utf8")).toContain("TLS_KOPRUSU");
  });
});

describe("Dockerfile", () => {
  test("yapi_baglami_dosyalari_var: COPY edilen her dizin yerinde, çalıştırılan dosya bu dizinlerden birinde", () => {
    const kopyalar = [...dockerfile.matchAll(/^COPY (\S+)\/ /gm)].map((m) => m[1]!);
    expect(kopyalar.sort()).toEqual(["ca", "ortak", "sunucu"]);
    for (const d of kopyalar) expect(statSync(join(KOPRU, d)).isDirectory(), d).toBe(true);
    expect(dockerfile).toMatch(/CMD \["node", "\/opt\/kopru\/sunucu\/sunucu\.mjs"\]/);
    expect(existsSync(join(KOPRU, "sunucu", "sunucu.mjs"))).toBe(true);
    // Sunucunun içe aktardığı ortak modül görüntüde `../ortak/` olarak çözülür: dizin düzeni aynı kalmalı.
    expect(readFileSync(join(KOPRU, "sunucu", "sunucu.mjs"), "utf8")).toContain('from "../ortak/dogrulama.mjs"');
  });

  test("taban_goruntu_ozetle_sabit: tek FROM, tam sürüm etiketi (22.x.y) + 64 haneli özet (etiket tek başına yer değiştirir); COPY --from ile gelen dış görüntü de özetli", () => {
    const bulunan = tabanlar(dockerfile);
    expect(bulunan).toHaveLength(1);
    // Tam sürüm: yalnız `22` yazılsaydı etiket hiç değişmezdi; Dependabot yalnız özeti değişen satıra öneri açmayabilir (README «Taban görüntüyü güncelleme»).
    expect(bulunan[0]![0]).toMatch(/^node:22\.\d+\.\d+-bookworm-slim@sha256:[0-9a-f]{64}$/);
    expect(bulunan[0]![1]).toBe(""); // `AS …` ya da başka aşama yok
    // Adlı aşama olmadığı için (üst satır) her `COPY --from=<kaynak>` dış bir görüntüdür.
    expect(kopyaKaynaklari(dockerfile).filter((kaynak) => !/@sha256:[0-9a-f]{64}$/.test(kaynak))).toEqual([]);
  });

  test("goruntu_ayiklayicilari: küçük harf, girinti, başka bayraklar ve `\\` ile biten yorum görüntüyü gizlemez; yerel COPY görüntü sayılmaz", () => {
    expect(tabanlar(etkinTalimatlar("# not \\\nfrom alpine:3\n  FROM\tbusybox\n# FROM yorum\n")).map(([goruntu]) => goruntu)).toEqual(["alpine:3", "busybox"]);
    expect(kopyaKaynaklari("COPY ca/ ./ca/\nCOPY --from=alpine:3 /a /b\ncopy --link --chown=node --from=busybox /a /b")).toEqual(["alpine:3", "busybox"]);
  });

  test("kok_olmayan_kullanici_ve_8080: worker kodunun bağlandığı port ile aynı", () => {
    expect(dockerfile).toMatch(/^USER node$/m);
    expect(dockerfile).toMatch(/^EXPOSE 8080$/m);
    expect(oku("src", "index.ts")).toMatch(/const PORT = 8080;/);
    expect(oku("sunucu", "sunucu.mjs")).toContain("ortam.PORT ?? 8080");
  });

  test("etkin_talimat_ayiklayici_yorumlari_atar_ve_devam_satirlarini_birlestirir", () => {
    expect(dockerfile).not.toMatch(/^\s*#/m);
    expect(dockerfile).not.toContain("\\\n");
    expect(dockerfile).toMatch(/^RUN apt-get update +&& apt-get install/m); // iki satırlık RUN tek satır oldu
    expect(dockerfileHam).toMatch(/^#/m); // ham dosyada yorum vardır (ayıklayıcı gerçekten bir şey atıyor)
  });

  test("sistem_kok_deposu_ve_yapi_sirasinda_sabitleme_denetimi", () => {
    expect(dockerfile).toMatch(/^RUN apt-get update +&& apt-get install -y --no-install-recommends ca-certificates/m);
    // Yapı sırasında sabitleme denetimi ETKİN bir RUN talimatı olmalı (yoruma çevrilirse görüntü sabitlemesiz oluşurdu; çalışma zamanındaki denetim yine de kapalı başarısızdır).
    const yapiAdimi = dockerfile.split("\n").find((satir) => /^RUN\b/.test(satir) && satir.includes("guvenDeposuKur("));
    expect(yapiAdimi, "guvenDeposuKur çağıran etkin RUN talimatı").toBeDefined();
    expect(yapiAdimi).toContain("import { guvenDeposuKur } from '/opt/kopru/sunucu/ca.mjs'");
    // Adım BAŞARISIZLIĞI görüntüyü durdurmalı: kapanış tırnağından sonra hiçbir şey yok (`|| true`, `; …`, `&& …` ile başarısızlık yutulamaz).
    expect(yapiAdimi).toMatch(/^RUN node --input-type=module -e "[^"]+"$/);
    expect(dockerfile).not.toMatch(/\|\||\bset \+e\b|\bexit 0\b|\btrue\b/);
    // Yapı adımı, sunucunun çalışma zamanında okuduğu AYNI iki konumu denetler (sunucu.mjs varsayılanları).
    expect(yapiAdimi).toContain("sistemPaketi: '/etc/ssl/certs/ca-certificates.crt'");
    expect(yapiAdimi).toContain("araDizini: '/opt/kopru/ca'");
    const sunucu = oku("sunucu", "sunucu.mjs");
    expect(sunucu).toContain('VARSAYILAN_SISTEM_PAKETI = "/etc/ssl/certs/ca-certificates.crt"');
    expect(sunucu).toContain('VARSAYILAN_ARA_DIZINI = "/opt/kopru/ca"');
    // `/opt/kopru` çalışma dizini + `COPY ca/ ./ca/` → araDizini; yapı adımı çalışma zamanındaki `node sunucu.mjs` ile aynı görüntü katmanında.
    expect(dockerfile).toMatch(/^WORKDIR \/opt\/kopru$/m);
    expect(dockerfile).toMatch(/^COPY ca\/ \.\/ca\/$/m);
    expect(dockerfile.indexOf(yapiAdimi!)).toBeGreaterThan(dockerfile.indexOf("COPY sunucu/ ./sunucu/")); // sunucu/ca.mjs kopyalandıktan SONRA
    expect(dockerfile.indexOf(yapiAdimi!)).toBeLessThan(dockerfile.indexOf("USER node"));
  });

  test("gevsetme_yok: güvensiz indirme/sertifika bayrakları ve doğrulama ortam değişkenleri Dockerfile'da bulunmaz", () => {
    expect(dockerfile).not.toMatch(/--insecure|--no-check-certificate|--allow-unauthenticated|strict-ssl\s*=?\s*false|\bcurl\b.*\s-k\b/i);
    expect(dockerfile).not.toMatch(/NODE_TLS|NODE_EXTRA_CA_CERTS/);
    expect(dockerfile).not.toMatch(/^ENV .*(?:KEY|SECRET|TOKEN|PASSWORD)/im);
  });

  test("dockerignore: Worker kodu ve yapılandırma görüntüye girmez", () => {
    const yoksay = oku(".dockerignore").split(/\r?\n/).filter(Boolean);
    expect(yoksay).toEqual(expect.arrayContaining(["src/", "wrangler.jsonc", "node_modules/"]));
  });
});

describe("K4 taraması (TLS doğrulaması hiçbir yerde kapatılmaz)", () => {
  // CI'daki `grep -rnEf .github/k4-desenler.txt` ile AYNI desenler; desenler dosyadan okunur (bu dosyada yazılmaz).
  const desenler = readFileSync(join(KOK, ".github", "k4-desenler.txt"), "utf8")
    .split(/\r?\n/)
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => new RegExp(d));
  const UZANTILAR = /\.(?:py|ts|mts|js|mjs|jsonc|sh)$/;

  function dosyalar(dizin: string): string[] {
    return readdirSync(dizin, { withFileTypes: true }).flatMap((e) => {
      const yol = join(dizin, e.name);
      if (e.isDirectory()) return e.name === "node_modules" ? [] : dosyalar(yol);
      return UZANTILAR.test(e.name) ? [yol] : [];
    });
  }

  test("desen_dosyasi_okunur_ve_bos_degil", () => {
    expect(desenler.length).toBeGreaterThanOrEqual(7);
  });

  test("kopru_kaynaklari_testleri_ve_istemcisi_desen_icermez", () => {
    const taranacak = [
      ...dosyalar(KOPRU),
      ...dosyalar(join(GATEWAY, "test", "kaplar")),
      join(GATEWAY, "src", "kaynak", "kopru.ts"),
      join(GATEWAY, "src", "kaynak", "cagir.ts"),
      join(GATEWAY, "test", "kaynak", "kopru.test.ts"),
    ].filter((y) => existsSync(y));
    expect(taranacak.length).toBeGreaterThan(10);
    const ihlaller: string[] = [];
    for (const yol of taranacak) {
      const satirlar = readFileSync(yol, "utf8").split(/\r?\n/);
      satirlar.forEach((satir, i) => {
        if (desenler.some((d) => d.test(satir))) ihlaller.push(`${relative(KOK, yol)}:${i + 1}`);
      });
    }
    expect(ihlaller).toEqual([]);
  });
});
