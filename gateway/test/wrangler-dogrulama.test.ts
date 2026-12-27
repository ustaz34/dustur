// Wrangler'ın KENDİ yapılandırma doğrulaması (ağsız): izlenen dört `wrangler*.jsonc` dosyası wrangler'ın okuyucusundan (`unstable_readConfig` → normalizeAndValidateConfig) geçer.
//
// Neden var (yeniden inceleme 3, Y-C1): JSON-şekil testleri (yapilandirma.test.ts, dagitim-yapilandirma.test.ts) alanın VARLIĞINI/DEĞERİNİ doğrular; wrangler'ın o alanı KABUL ETTİĞİNİ doğrulamaz.
// Köprüde `containers[].max_instances` testle zorunlu tutuluyordu ama Durable Object yönetimli Container'larda wrangler 4.176 bu alanı REDDEDİYORDU: `wrangler deploy` hata verirdi,
// hiçbir test kırmızı olmazdı. Bu test o sınıfı kapatır: yapılandırma, dağıtımı yapacak aracın kendi doğrulayıcısından geçmek zorundadır.
//
// Ağsızlık: `unstable_readConfig` yalnız dosyayı okur ve doğrular (eşzamanlıdır; Cloudflare API'sine, Docker'a ya da kaynak sitelere çıkmaz). Yine de her çağrı, ağa çıkan yolları
// (fetch, soket bağlantısı, DNS) çağrı süresince kapatan bir kılıf içinde koşar ve bir deneme olursa test düşer: "ağsız" bir varsayım değil, denetlenen bir özelliktir.

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import dns from "node:dns";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterAll, describe, expect, test } from "vitest";
import { unstable_readConfig } from "wrangler";

import { jsoncOku } from "./yardimci/jsonc";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const KOPRU = join(GATEWAY, "kaplar", "tls-koprusu");

/** Depoda izlenen dört wrangler yapılandırması (git dışı `wrangler.yerel*.jsonc` kopyaları burada DEĞİLDİR: onlar kullanıcı makinesindedir). */
const IZLENEN_YAPILANDIRMALAR = [
  ["kapı Worker'ı", join(GATEWAY, "wrangler.jsonc")],
  ["ölçüm Worker'ı", join(GATEWAY, "wrangler.olcum.jsonc")],
  ["arşiv içe aktarma Worker'ı", join(GATEWAY, "wrangler.ice-aktarma.jsonc")],
  ["TLS köprüsü Worker'ı", join(KOPRU, "wrangler.jsonc")],
  ["bildirim Worker'ı", join(GATEWAY, "kaplar", "bildirim", "wrangler.jsonc")],
] as const;

/**
 * `islem` SIRASINDA ağa çıkan yolları kapatır (fetch, `net.Socket#connect`, `dns.lookup`) ve denemeleri kaydeder; yolları HER durumda geri koyar.
 * `islem` eşzamanlı olmalıdır (wrangler'ın okuyucusu öyledir): eşzamanlıyken başka bir görev araya giremez, yani vitest'in kendi iletişim kanalına dokunulmaz.
 */
function agsiz<T>(islem: () => T): { sonuc: T; denemeler: string[] } {
  const denemeler: string[] = [];
  const oncekiFetch = globalThis.fetch;
  const oncekiBaglan = net.Socket.prototype.connect;
  const oncekiDns = dns.lookup;
  globalThis.fetch = (() => {
    denemeler.push("fetch");
    throw new Error("ag_kapali: fetch");
  }) as typeof fetch;
  net.Socket.prototype.connect = function () {
    denemeler.push("net.Socket.connect");
    throw new Error("ag_kapali: soket");
  } as typeof net.Socket.prototype.connect;
  dns.lookup = (() => {
    denemeler.push("dns.lookup");
    throw new Error("ag_kapali: dns");
  }) as unknown as typeof dns.lookup;
  try {
    return { sonuc: islem(), denemeler };
  } finally {
    globalThis.fetch = oncekiFetch;
    net.Socket.prototype.connect = oncekiBaglan;
    dns.lookup = oncekiDns;
  }
}

/** Yapılandırmayı wrangler'ın kendi okuyucusundan geçirir; doğrulama hatasında wrangler'ın iletisiyle fırlatır. Ağa çıkma denemesi olursa ayrıca düşer. */
function wranglerOkur(yol: string, okuyucu: typeof unstable_readConfig = unstable_readConfig) {
  const { sonuc, denemeler } = agsiz(() => okuyucu({ config: yol }, { hideWarnings: true }));
  if (denemeler.length > 0) throw new Error(`wrangler okuyucusu ağa çıkmayı denedi: ${denemeler.join(", ")}`);
  return sonuc;
}

describe("wrangler'ın kendi doğrulaması: izlenen yapılandırmalar geçer (ağsız)", () => {
  test.each(IZLENEN_YAPILANDIRMALAR)("%s: unstable_readConfig hatasız geçer ve ağa çıkmaz", (_ad, yol) => {
    const yapilandirma = wranglerOkur(yol);
    expect(yapilandirma.name).toMatch(/^[a-z][a-z0-9-]+$/);
  });

  test("izlenen_her_wrangler_dosyasi_listede: yeni bir wrangler*.jsonc eklenirse bu listeye girmek zorundadır", () => {
    const dosyalar = [
      ...readdirSync(GATEWAY)
        .filter((ad) => /^wrangler.*\.jsonc$/.test(ad) && !/^wrangler\.yerel/.test(ad))
        .map((ad) => join(GATEWAY, ad)),
      ...readdirSync(join(GATEWAY, "kaplar"), { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => join(GATEWAY, "kaplar", d.name, "wrangler.jsonc"))
        .filter((yol) => existsSync(yol)),
    ].sort();
    expect(dosyalar).toEqual(IZLENEN_YAPILANDIRMALAR.map(([, yol]) => yol).sort());
  });
});

describe("denetimin kendisi çalışıyor (olumsuz kontrol): wrangler'ın reddedeceği yapılandırma bu kılıfta da reddedilir", () => {
  const gecici = mkdtempSync(join(tmpdir(), "wrangler-dogrulama-"));
  afterAll(() => rmSync(gecici, { recursive: true, force: true }));

  /** Köprü yapılandırmasının bir kopyası; `main` ve Dockerfile yolları mutlaktır (kopya depo dışında). */
  function kopruKopyasi(ad: string, degistir: (container: Record<string, unknown>) => void): string {
    const cfg = jsoncOku(readFileSync(join(KOPRU, "wrangler.jsonc"), "utf8")) as { main: string; containers: Record<string, unknown>[] };
    cfg.main = join(KOPRU, cfg.main);
    cfg.containers[0]!.images = { base: { dockerfile: join(KOPRU, "Dockerfile") } };
    degistir(cfg.containers[0]!);
    const yol = join(gecici, `${ad}.jsonc`);
    writeFileSync(yol, JSON.stringify(cfg));
    return yol;
  }

  test("degistirilmemis_kopya_gecer: olumsuz kontroller yanlış nedenle (kopya düzeni) kırmızı olmaz", () => {
    expect(() => wranglerOkur(kopruKopyasi("temiz", () => {}))).not.toThrow();
  });

  test("max_instances_do_yonetimli_containerda_reddedilir: Y-C1 hata sınıfı yakalanır", () => {
    const yol = kopruKopyasi("max-instances", (c) => {
      c.max_instances = 1;
    });
    expect(() => wranglerOkur(yol)).toThrow(/Unsupported fields for Durable Object-managed Containers[\s\S]*max_instances/);
  });

  test("bilinmeyen_container_alani_reddedilir: yalnız max_instances'a özgü değil, sınıfın tamamı", () => {
    const yol = kopruKopyasi("bilinmeyen", (c) => {
      c.rolling_update = true;
    });
    expect(() => wranglerOkur(yol)).toThrow(/Unsupported fields for Durable Object-managed Containers[\s\S]*rolling_update/);
  });
});

describe("ağ kılıfı", () => {
  test("kilif_fetch_soket_ve_dns_denemesini_yakalar_ve_yollari_geri_koyar", () => {
    const fetchOnce = globalThis.fetch;
    const baglanOnce = net.Socket.prototype.connect;
    const dnsOnce = dns.lookup;
    const { denemeler } = agsiz(() => {
      for (const deneme of [() => globalThis.fetch("https://ornek.invalid/"), () => new net.Socket().connect(9, "127.0.0.1"), () => dns.lookup("ornek.invalid", () => {})]) {
        try {
          deneme();
        } catch {
          /* beklenen: kılıf fırlatır */
        }
      }
    });
    expect(denemeler).toEqual(["fetch", "net.Socket.connect", "dns.lookup"]);
    expect(globalThis.fetch).toBe(fetchOnce);
    expect(net.Socket.prototype.connect).toBe(baglanOnce);
    expect(dns.lookup).toBe(dnsOnce);
  });

  test("okuyucu_agi_denerse_wranglerOkur_duser: sessiz geçmez", () => {
    // Okuyucu bir gün ağa çıkarsa (ör. güncelleme denetimi) test, hatayı yutsa bile düşer.
    const aciktanAciga = (() => {
      try {
        void globalThis.fetch("https://ornek.invalid/");
      } catch {
        /* okuyucu hatayı yutuyor: kılıf yine de denemeyi kaydeder */
      }
      return { name: "x" };
    }) as unknown as typeof unstable_readConfig;
    expect(() => wranglerOkur("kullanilmaz.jsonc", aciktanAciga)).toThrow(/ağa çıkmayı denedi: fetch/);
  });
});
