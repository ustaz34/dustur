// TLS köprüsü Container sunucusu (`kaplar/tls-koprusu/sunucu/sunucu.mjs`): saf `istekIsle` ve yerel döngü adresinde gerçek HTTP sunucusu (taşıma SAHTE; dış ağa çıkmaz).

import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import type https from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, test, vi } from "vitest";

import { GOVDE_AZAMI_BAYT, HATA_GOVDE_AZAMI_BAYT, ISTEK_GOVDE_AZAMI_BAYT } from "../../../kaplar/tls-koprusu/ortak/dogrulama.mjs";
import { guvenDeposuKur } from "../../../kaplar/tls-koprusu/sunucu/ca.mjs";
import { HATA_GOVDE_BEKLEME_MS, ZAMAN_ASIMI_MS } from "../../../kaplar/tls-koprusu/sunucu/tasima.mjs";
import { SIRA_AZAMI, VARSAYILAN_ARA_DIZINI, VARSAYILAN_SISTEM_PAKETI, baslat, istekIsle } from "../../../kaplar/tls-koprusu/sunucu/sunucu.mjs";
import type { Tasima } from "../../../kaplar/tls-koprusu/sunucu/tasima.mjs";

// `guvenDeposuKur` varsayılan olarak GERÇEKTİR (geçişli); yalnız "ortam değişkeni yok" testi, dosya sistemine bağlı kalmamak için tek seferlik sahte bir liste döndürür ve çağrı bağımsız değişkenlerini gözler.
vi.mock("../../../kaplar/tls-koprusu/sunucu/ca.mjs", async (orijinal) => {
  const gercek = await orijinal<typeof import("../../../kaplar/tls-koprusu/sunucu/ca.mjs")>();
  return { ...gercek, guvenDeposuKur: vi.fn(gercek.guvenDeposuKur) };
});

const UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)";
const ADRES = "https://www.kvkk.gov.tr/Icerik/5406/kurul-karar-ozetleri?q=gizli-arama-terimi";
const BU_DIZIN = dirname(fileURLToPath(import.meta.url));
const GERCEK_PEM = join(BU_DIZIN, "..", "..", "..", "kaplar", "tls-koprusu", "ca", "globalsign-gcc-r46-ov-tls-ca-2025.pem");
const KOK_PEM = join(BU_DIZIN, "..", "..", "fixtures", "tls-koprusu", "kok.pem");
const YAPAY_ARA_PEM = join(BU_DIZIN, "..", "..", "fixtures", "tls-koprusu", "ara.pem");

const tamamTasima: Tasima = async () => ({ durum: 200, basliklar: { "content-type": "text/html" }, govde: Buffer.from("tamam") });
const istekGovdesi = (o: unknown) => JSON.stringify(o);

describe("istekIsle", () => {
  test("health: GET 200 `ok`; başka yöntem 405", async () => {
    expect(await istekIsle({ yontem: "GET", yol: "/health", govde: "" }, { tasima: tamamTasima })).toEqual({ durum: 200, tur: "metin", govde: "ok" });
    expect(await istekIsle({ yontem: "POST", yol: "/health", govde: "" }, { tasima: tamamTasima })).toMatchObject({ durum: 405, govde: { hata: "yontem_yok" } });
  });

  test("bilinmeyen yol 404, /getir GET 405", async () => {
    expect(await istekIsle({ yontem: "GET", yol: "/", govde: "" }, { tasima: tamamTasima })).toMatchObject({ durum: 404, govde: { hata: "yok" } });
    expect(await istekIsle({ yontem: "GET", yol: "/proxy", govde: "" }, { tasima: tamamTasima })).toMatchObject({ durum: 404 });
    expect(await istekIsle({ yontem: "GET", yol: "/getir", govde: "" }, { tasima: tamamTasima })).toMatchObject({ durum: 405 });
  });

  test("biçimsiz JSON 400, aşırı büyük gövde 413 (taşıma çağrılmaz)", async () => {
    let cagri = 0;
    const tasima: Tasima = async () => (cagri += 1, { durum: 200, basliklar: {}, govde: Buffer.alloc(0) });
    expect(await istekIsle({ yontem: "POST", yol: "/getir", govde: "{bozuk" }, { tasima })).toMatchObject({ durum: 400, govde: { hata: "gecersiz_istek", ayrinti: "json" } });
    const buyuk = istekGovdesi({ url: ADRES, ua: UA, basliklar: { accept: "a".repeat(ISTEK_GOVDE_AZAMI_BAYT) } });
    expect(await istekIsle({ yontem: "POST", yol: "/getir", govde: buyuk }, { tasima })).toMatchObject({ durum: 413, govde: { hata: "istek_cok_buyuk" } });
    expect(cagri).toBe(0);
  });

  test("gunluge_yol_sorgu_ua_girmez: yalnız host, durum, bayt, süre", async () => {
    const satirlar: Record<string, unknown>[] = [];
    let t = 1000;
    const y = await istekIsle(
      { yontem: "POST", yol: "/getir", govde: istekGovdesi({ url: ADRES, ua: UA, basliklar: { accept: "text/html" } }) },
      { tasima: tamamTasima, gunluk: (s) => satirlar.push(s), simdi: () => (t += 7) },
    );
    expect(y.durum).toBe(200);
    expect(satirlar).toEqual([{ olay: "getir", host: "www.kvkk.gov.tr", durum: 200, bayt: 5, sure_ms: 7 }]);
    expect(JSON.stringify(satirlar)).not.toMatch(/gizli|Icerik|ornek|loop-hukuk|text\/html/);
  });

  test("hata_gunlugu_de_adres_tasimaz (izinsiz adres: host günlükte olabilir, yol ve sorgu olamaz)", async () => {
    const satirlar: Record<string, unknown>[] = [];
    const y = await istekIsle(
      { yontem: "POST", yol: "/getir", govde: istekGovdesi({ url: "https://evil.example/yol?q=gizli-terim", ua: UA }) },
      { tasima: tamamTasima, gunluk: (s) => satirlar.push(s) },
    );
    expect(y).toMatchObject({ durum: 400, govde: { hata: "izinsiz_adres", ayrinti: "host" } });
    expect(satirlar).toHaveLength(1);
    expect(satirlar[0]).toMatchObject({ olay: "getir_hata", host: "evil.example", hata: "izinsiz_adres" });
    expect(JSON.stringify(satirlar)).not.toMatch(/gizli|yol/);
  });

  test("adres ayrıştırılamazsa günlükte host null", async () => {
    const satirlar: Record<string, unknown>[] = [];
    await istekIsle({ yontem: "POST", yol: "/getir", govde: istekGovdesi({ url: "bu adres degil", ua: UA }) }, { tasima: tamamTasima, gunluk: (s) => satirlar.push(s) });
    expect(satirlar[0]).toMatchObject({ olay: "getir_hata", host: null });
  });
});

describe("baslat (yerel döngü adresinde gerçek HTTP sunucusu, sahte taşıma)", () => {
  const acik: { close: (geri?: () => void) => void }[] = [];
  afterEach(async () => {
    await Promise.all(acik.splice(0).map((s) => new Promise<void>((coz) => s.close(() => coz()))));
  });

  /** Geçerli bir `ca/` dizini: gerçek sabitlenmiş ara sertifika. */
  function caDizini(): string {
    const dizin = mkdtempSync(join(tmpdir(), "kopru-ca-"));
    writeFileSync(join(dizin, "ara.pem"), readFileSync(GERCEK_PEM));
    return dizin;
  }

  /** Sistem deposu olarak yapay kök, `ca/` olarak (varsayılan) GERÇEK sabitlenmiş ara sertifika; döngü adresinde, rastgele portta dinler. */
  function ortam(ekle: Record<string, string> = {}): Record<string, string> {
    const sistem = join(mkdtempSync(join(tmpdir(), "kopru-sistem-")), "sistem.pem");
    writeFileSync(sistem, readFileSync(KOK_PEM));
    return { KOPRU_SISTEM_CA: sistem, KOPRU_CA_DIZINI: caDizini(), PORT: "0", KOPRU_DINLE: "127.0.0.1", ...ekle };
  }

  async function ayaga(ortamDegerleri: Record<string, string>, tasima: Tasima, satirlar: Record<string, unknown>[] = []): Promise<string> {
    const sunucu = baslat(ortamDegerleri, { tasima, gunluk: (s) => satirlar.push(s) });
    acik.push(sunucu);
    await new Promise<void>((coz) => sunucu.once("listening", () => coz()));
    return `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}`;
  }

  /** `https.request` yerine geçen sahte işlev: seçenekleri kaydeder, 200 + "tamam" döner (GERÇEK `httpsTasima` ona bağlanır; ağa çıkılmaz). */
  function sahteHttps(yanit: { durum?: number; govde?: Buffer } = {}) {
    const secenekler: Record<string, unknown>[] = [];
    const istekFn = ((secenek: Record<string, unknown>, geri: (y: PassThrough) => void) => {
      secenekler.push(secenek);
      const istek = Object.assign(new EventEmitter(), {
        destroy() {},
        end() {
          setImmediate(() => {
            const y = Object.assign(new PassThrough(), { statusCode: yanit.durum ?? 200, headers: { "content-type": "text/html" } });
            geri(y);
            y.end(yanit.govde ?? "tamam");
          });
        },
      });
      return istek;
    }) as unknown as typeof https.request;
    return { istekFn, secenekler };
  }

  const pemler = (metin: string): string[] => metin.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];

  test("uretim_baglantisi_gercek_httpsTasima: TLS ≥ 1.3, güven listesi = sistem kökleri + sabitlenmiş ara sertifika, başka TLS seçeneği yok", async () => {
    const { istekFn, secenekler } = sahteHttps();
    const sunucu = baslat(ortam(), { istekFn, gunluk: () => undefined });
    acik.push(sunucu);
    await new Promise<void>((coz) => sunucu.once("listening", () => coz()));
    const taban = `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}`;
    const y = await fetch(`${taban}/getir`, { method: "POST", body: istekGovdesi({ url: ADRES, ua: UA }) });
    expect(y.status).toBe(200);
    expect(secenekler).toHaveLength(1);
    const s = secenekler[0]!;
    // (S1) TLS tabanı yükseltilmemiş/gevşetilmemiş: ≥ 1.3.
    expect(s.minVersion).toBe("TLSv1.3");
    // Seçenek anahtarları TAM listedir: doğrulamayı gevşeten ya da başka bir TLS ayarı sessizce eklenemez.
    expect(Object.keys(s).sort()).toEqual(["agent", "headers", "hostname", "method", "minVersion", "path", "port", "protocol", "servername"]);
    // (S2) `ca` listesi: sistem paketinin her sertifikası + sabitlenmiş ara sertifika (ve başka bir şey değil), bu sırayla.
    const beklenen = [...pemler(readFileSync(KOK_PEM, "utf8")), ...pemler(readFileSync(GERCEK_PEM, "utf8"))];
    expect(beklenen.length).toBeGreaterThanOrEqual(2);
    const agent = s.agent as { options: { ca?: string[] } };
    expect(agent.options.ca).toEqual(beklenen);
    expect(agent.options.ca).toContain(pemler(readFileSync(GERCEK_PEM, "utf8"))[0]);
  });

  /** Üretim bağlantısıyla (`baslat` → GERÇEK `httpsTasima`) tek köprü isteği; sahte `https.request` verilen yanıtı üretir. */
  async function uretimIstegi(yanit: { durum?: number; govde?: Buffer }): Promise<{ y: Response; secenekler: Record<string, unknown>[] }> {
    const { istekFn, secenekler } = sahteHttps(yanit);
    const sunucu = baslat(ortam(), { istekFn, gunluk: () => undefined });
    acik.push(sunucu);
    await new Promise<void>((coz) => sunucu.once("listening", () => coz()));
    const taban = `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}`;
    const y = await fetch(`${taban}/getir`, { method: "POST", body: istekGovdesi({ url: ADRES, ua: UA }) });
    return { y, secenekler };
  }

  test("uretim_baglantisi_yanit_govdesi_tavani_8_MiB: tavanı aşan yanıt govde_cok_buyuk, tam tavan geçer (M-R3 S9)", async () => {
    expect(GOVDE_AZAMI_BAYT).toBe(8 * 1024 * 1024);
    const asan = await uretimIstegi({ govde: Buffer.alloc(GOVDE_AZAMI_BAYT + 1, 0x78) });
    expect(asan.y.status).toBe(502);
    expect(await asan.y.json()).toMatchObject({ hata: "govde_cok_buyuk" });
    const tam = await uretimIstegi({ govde: Buffer.alloc(GOVDE_AZAMI_BAYT, 0x78) });
    expect(tam.y.status).toBe(200);
    expect(((await tam.y.json()) as { govde_bayt: number }).govde_bayt).toBe(GOVDE_AZAMI_BAYT);
  });

  test("uretim_baglantisi_hata_sayfasi_gövdesi_1_MiB_ile_kesilir", async () => {
    expect(HATA_GOVDE_AZAMI_BAYT).toBe(1024 * 1024);
    const { y } = await uretimIstegi({ durum: 404, govde: Buffer.alloc(HATA_GOVDE_AZAMI_BAYT + 4096, 0x78) });
    expect(y.status).toBe(200);
    expect(((await y.json()) as { durum: number; govde_bayt: number }).govde_bayt).toBe(HATA_GOVDE_AZAMI_BAYT);
  });

  test("konum: hata yanıtında Cloudflare ortam değişkenlerinin kısa kodu başlıkta; IP biçimli değer ve başarılı yanıt taşımaz", async () => {
    const sor = async (ek: Record<string, string>, yol: string) => {
      const sunucu = baslat({ ...ortam(), ...ek }, { istekFn: sahteHttps().istekFn, gunluk: () => undefined });
      await new Promise<void>((coz) => sunucu.once("listening", () => coz()));
      try {
        const y = await fetch(`http://127.0.0.1:${(sunucu.address() as AddressInfo).port}${yol}`);
        return y.headers.get("x-kopru-konum");
      } finally {
        await new Promise<void>((coz) => sunucu.close(() => coz()));
      }
    };
    const cf = { CLOUDFLARE_LOCATION: "ist01", CLOUDFLARE_REGION: "EEUR", CLOUDFLARE_COUNTRY_A2: "TR" };
    expect(await sor(cf, "/yok")).toBe("ist01/EEUR/TR");
    expect(await sor({ CLOUDFLARE_LOCATION: "203.0.113.9", CLOUDFLARE_COUNTRY_A2: "TR" }, "/yok")).toBe("TR");
    expect(await sor({}, "/yok")).toBeNull();
    expect(await sor(cf, "/health")).toBeNull();
  });

  test("uretim_baglantisi_kaynak_zaman_asimi_12_sn_sisirilemez, hata gövdesi beklemesi 2 sn (M-R3 S8, S3-M1)", async () => {
    // Kapının tek istek sınırı 20 sn: köprünün kaynak zaman aşımı bunun altında ve mutlak olarak 12 sn'dir; hata yanıtının (≥ 400) gövdesi başlıklardan sonra en çok 2 sn beklenir.
    // Zamanlayıcılar `httpsTasima` içinde kurulur.
    expect(ZAMAN_ASIMI_MS).toBe(12_000);
    expect(HATA_GOVDE_BEKLEME_MS).toBe(2_000);
    const sureler: number[] = [];
    const gercek = globalThis.setTimeout;
    const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((islev: () => void, sure?: number, ...a: unknown[]) => {
      if (typeof sure === "number") sureler.push(sure);
      return (gercek as (...x: unknown[]) => unknown)(islev, sure, ...a);
    }) as unknown as typeof setTimeout);
    try {
      const { y } = await uretimIstegi({ durum: 503 });
      expect(y.status).toBe(200);
    } finally {
      spy.mockRestore();
    }
    expect(sureler).toContain(ZAMAN_ASIMI_MS);
    expect(sureler).toContain(HATA_GOVDE_BEKLEME_MS);
    expect(sureler.filter((s) => s > 20_000)).toEqual([]); // 20 sn'den uzun hiçbir zamanlayıcı kurulmaz
  });

  test("varsayilan_konumlar_dockerfile_ile_ayni: ortam degiskeni yoksa Debian paketi ve /opt/kopru/ca okunur (S3)", () => {
    expect(VARSAYILAN_SISTEM_PAKETI).toBe("/etc/ssl/certs/ca-certificates.crt");
    expect(VARSAYILAN_ARA_DIZINI).toBe("/opt/kopru/ca");
    const mock = vi.mocked(guvenDeposuKur);
    mock.mockReturnValueOnce(["-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----"]);
    const sunucu = baslat({ PORT: "0", KOPRU_DINLE: "127.0.0.1" }, { tasima: tamamTasima, gunluk: () => undefined });
    acik.push(sunucu);
    expect(mock).toHaveBeenLastCalledWith({ sistemPaketi: "/etc/ssl/certs/ca-certificates.crt", araDizini: "/opt/kopru/ca" });
    // Ortam değişkeni verilirse o kullanılır (varsayılan yalnız yoksa).
    const e = ortam();
    const sunucu2 = baslat(e, { tasima: tamamTasima, gunluk: () => undefined });
    acik.push(sunucu2);
    expect(mock).toHaveBeenLastCalledWith({ sistemPaketi: e.KOPRU_SISTEM_CA, araDizini: e.KOPRU_CA_DIZINI });
  });

  test("baslangic_sabitleme_tutmazsa_sunucu_baslamaz: listede olmayan sertifika, boş dizin, boş sistem paketi", () => {
    const yapay = mkdtempSync(join(tmpdir(), "kopru-yapay-"));
    writeFileSync(join(yapay, "ara.pem"), readFileSync(YAPAY_ARA_PEM));
    expect(() => baslat(ortam({ KOPRU_CA_DIZINI: yapay }), { tasima: tamamTasima })).toThrowError(/sabitlenmemiş sertifika/);
    expect(() => baslat(ortam({ KOPRU_CA_DIZINI: mkdtempSync(join(tmpdir(), "kopru-bos-")) }), { tasima: tamamTasima })).toThrowError(/bulunamadı/);
    const bosSistem = join(mkdtempSync(join(tmpdir(), "kopru-bs-")), "sistem.pem");
    writeFileSync(bosSistem, "");
    expect(() => baslat(ortam({ KOPRU_SISTEM_CA: bosSistem }), { tasima: tamamTasima })).toThrowError(/sistem kök paketi boş/);
  });

  test("health_ve_getir_uctan_uca", async () => {
    const satirlar: Record<string, unknown>[] = [];
    const taban = await ayaga(ortam(), tamamTasima, satirlar);
    const h = await fetch(`${taban}/health`);
    expect([h.status, await h.text()]).toEqual([200, "ok"]);
    const y = await fetch(`${taban}/getir`, { method: "POST", body: istekGovdesi({ url: ADRES, ua: UA }) });
    expect(y.status).toBe(200);
    expect(y.headers.get("content-type")).toContain("application/json");
    expect(y.headers.get("cache-control")).toBe("no-store");
    const g = (await y.json()) as { durum: number; govde: string };
    expect(g.durum).toBe(200);
    expect(Buffer.from(g.govde, "base64").toString()).toBe("tamam");
    expect(JSON.stringify(satirlar)).not.toMatch(/gizli|Icerik/);
  });

  test("sunucu_tarafinda_da_izin_listesi_gecerlidir (Worker'ı atlayan istek)", async () => {
    let cagri = 0;
    const taban = await ayaga(ortam(), async () => (cagri += 1, { durum: 200, basliklar: {}, govde: Buffer.alloc(0) }));
    const y = await fetch(`${taban}/getir`, { method: "POST", body: istekGovdesi({ url: "https://169.254.169.254/latest", ua: UA }) });
    expect(y.status).toBe(400);
    expect(await y.json()).toMatchObject({ hata: "izinsiz_adres" });
    expect(cagri).toBe(0);
  });

  test("aşırı büyük istek gövdesi taşımaya ulaşmaz: 413 (ya da bağlantı kesilir)", async () => {
    let cagri = 0;
    const taban = await ayaga(ortam(), async () => (cagri += 1, { durum: 200, basliklar: {}, govde: Buffer.alloc(0) }));
    // Worker bu büyüklükteki isteği zaten Container'a göndermez; bu savunma derinliğidir. İstemci yanıtı okuyamadan bağlantı kapanabilir.
    const sonuc = await fetch(`${taban}/getir`, { method: "POST", body: "x".repeat(ISTEK_GOVDE_AZAMI_BAYT + 1) }).then(
      (y) => y.status,
      () => "baglanti_kesildi",
    );
    expect([413, "baglanti_kesildi"]).toContain(sonuc);
    expect(cagri).toBe(0);
  });

  test("tek_seferde_tek_istek_ve_sira_dolunca_mesgul: kaynağa eşzamanlı yük binmez", async () => {
    let calisan = 0;
    let enCok = 0;
    let serbest: () => void = () => undefined;
    const kapi = new Promise<void>((coz) => (serbest = coz));
    const tasima: Tasima = async () => {
      calisan += 1;
      enCok = Math.max(enCok, calisan);
      await kapi;
      calisan -= 1;
      return { durum: 200, basliklar: {}, govde: Buffer.from("x") };
    };
    const taban = await ayaga(ortam(), tasima);
    const gonder = () => fetch(`${taban}/getir`, { method: "POST", body: istekGovdesi({ url: ADRES, ua: UA }) });
    const bekleyenler = Array.from({ length: SIRA_AZAMI }, gonder);
    // Sıra doluyken gelen istek hemen 503 `mesgul` alır.
    await new Promise((coz) => setTimeout(coz, 100));
    const fazla = await gonder();
    expect(fazla.status).toBe(503);
    expect(await fazla.json()).toMatchObject({ hata: "mesgul" });
    serbest();
    const yanitlar = await Promise.all(bekleyenler);
    expect(yanitlar.map((y) => y.status)).toEqual(Array(SIRA_AZAMI).fill(200));
    expect(enCok).toBe(1);
  });
});
