// Deneme betiği testleri: `tools/olcum/deneme-kaynak-acma.mjs --kume kurul` (Tur 7 KD) ve `--kume yeni-kaynaklar-2 | yeni-kaynaklar-3` (Tur 13), `--kume yeni-kaynaklar-4 | yeni-kaynaklar-5 | yeni-kaynaklar-6 | ad-denetimi-tbb` (Tur 17). Ölçüm Worker'ının yerine yerel bir sahte uç konur; hiçbir test gerçek bir siteye gitmez.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import hedeflerJson from "../src/uretilen/olcum-hedefleri.json";

const BETIK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "tools", "olcum", "deneme-kaynak-acma.mjs");
const SURE_MS = 60_000; // alt süreç testleri: ağır makine yükü payı

describe("deneme betiği", { timeout: SURE_MS }, () => {
  let dizin: string;
  let sunucu: Server;
  let gelen: string[];
  let parametreler: unknown[];
  let yanitla: () => unknown;

  const kaynakYaniti = (http_kodu: number, govde: string, ek: object = {}) => ({
    http_kodu,
    sure_ms: 1,
    icerik_turu: "text/html",
    captcha_isaretleri: [],
    hata: null,
    ham: { govde_b64: Buffer.from(govde).toString("base64"), govde_bayt: govde.length, govde_kesildi: false, basliklar: {}, cerez_var: false },
    ...ek,
  });
  const calistir = (...argumanlar: string[]) =>
    new Promise<{ kod: number | null; cikti: string }>((coz) => {
      const uc = `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}/__olcum`;
      const s = spawn(process.execPath, [BETIK, "--kume", "kurul", ...argumanlar, "--cikti", dizin, "--uc", uc]);
      let cikti = "";
      s.stdout.setEncoding("utf-8").on("data", (b) => (cikti += b));
      s.stderr.setEncoding("utf-8").on("data", (b) => (cikti += b));
      s.on("close", (kod) => coz({ kod, cikti }));
    });

  beforeEach(async () => {
    dizin = mkdtempSync(join(tmpdir(), "olcum-deneme-"));
    gelen = [];
    parametreler = [];
    yanitla = () => {
      throw new Error("beklenmeyen istek");
    };
    sunucu = createServer((istek, yanit) => {
      let govde = "";
      istek.on("data", (b) => (govde += b));
      istek.on("end", () => {
        gelen.push(JSON.parse(govde).hedef_kimligi);
        parametreler.push(JSON.parse(govde).parametreler);
        yanit.end(JSON.stringify(yanitla()));
      });
    });
    await new Promise<void>((coz) => sunucu.listen(0, "127.0.0.1", coz));
  });
  afterEach(async () => {
    await new Promise((coz) => sunucu.close(coz));
    rmSync(dizin, { recursive: true, force: true });
  });

  test("kuru_kosu_uc_hedefi_yazar_istek_atmaz", async () => {
    const { kod, cikti } = await calistir("--kuru");
    expect(kod).toBe(0);
    const { hedefler } = hedeflerJson as unknown as { hedefler: Record<string, { method: string; url: string }> };
    for (const kimlik of ["kurul_reklam", "kurul_rekabet", "kurul_spk"]) {
      expect(cikti).toContain(`${kimlik}, beklenen 200 text/html`);
      expect(hedefler[kimlik]!.method).toBe("GET");
    }
    expect(cikti).not.toContain("rg_fihrist");
    expect(hedefler["kurul_spk"]!.url).toBe("https://spk.gov.tr/spk-bultenleri/2026-yili-spk-bultenleri"); // ceza listesi uçları (ws.spk.gov.tr) kişi adı taşır: hedef değildir
    expect(gelen).toEqual([]);
  });

  test("temiz_yanit_yazilir_liste_baglantilari_sayilir_ikinci_istek_atilmaz", async () => {
    const pdf = (no: number) => `<a href="/data/0123456789abcdef01234567/2026-${no}.pdf">2026/${no}</a>`;
    yanitla = () => kaynakYaniti(200, `${pdf(2)}${pdf(1)}${pdf(1)}`); // yinelenen bağlantı bir kez sayılır
    const ilk = await calistir("spk");
    expect(ilk).toMatchObject({ kod: 0, cikti: expect.stringContaining("liste: 2 bağlantı") });
    expect(readFileSync(join(dizin, "spk.bin"), "utf-8")).toBe(`${pdf(2)}${pdf(1)}${pdf(1)}`);
    expect(JSON.parse(readFileSync(join(dizin, "spk.json"), "utf-8")).liste_baglantisi).toBe(2);
    expect(existsSync(join(dizin, "DUR.json"))).toBe(false);

    const iki = await calistir("spk");
    expect(iki).toMatchObject({ kod: 1, cikti: expect.stringContaining("daha önce gönderildi") });
    expect(gelen).toEqual(["kurul_spk"]);
  });

  test("listesiz_200_durma_isareti_degildir_ama_yazilir", async () => {
    yanitla = () => kaynakYaniti(200, "<html><div id=root></div></html>");
    expect(await calistir("rekabet")).toMatchObject({ kod: 0, cikti: expect.stringContaining("liste: 0 bağlantı") });
  });

  test.each([
    ["403", () => kaynakYaniti(403, "x")],
    ["302", () => kaynakYaniti(302, "")],
    ["200 engel sayfası", () => kaynakYaniti(200, "<html>Request Rejected</html>")],
    ["CAPTCHA", () => kaynakYaniti(200, "x", { captcha_isaretleri: ["g-recaptcha"] })],
  ])("durma_isaretinde_kalan_istek_atilmaz: %s", async (_ad, yanit) => {
    yanitla = yanit;
    expect((await calistir("reklam", "rekabet", "spk")).kod).toBe(2);
    expect(existsSync(join(dizin, "DUR.json"))).toBe(true);
    expect((await calistir("rekabet")).cikti).toContain("DUR.json var");
    expect(gelen).toEqual(["kurul_reklam"]);
  });

  test("diyanet_robots_404_izin_sayilir_durdurmaz_403_durdurur", async () => {
    yanitla = () => kaynakYaniti(404, "<html>yok</html>");
    expect((await calistir("robots", "--kume", "diyanet")).kod).toBe(0);
    expect(existsSync(join(dizin, "DUR.json"))).toBe(false);
    rmSync(join(dizin, "robots.gonderildi")); // yalnız test: aynı adım ikinci yanıtla denensin
    rmSync(join(dizin, "son.txt"));
    yanitla = () => kaynakYaniti(403, "x");
    expect((await calistir("robots", "--kume", "diyanet")).kod).toBe(2);
    expect(gelen).toEqual(["diyanet_robots", "diyanet_robots"]);
  });

  test("diyanet_yil_adresleri_kayitli_menuden_menude_olmayan_yil_istenemez", async () => {
    const { kod, cikti } = await calistir("--kuru", "--kume", "diyanet");
    expect(kod).toBe(0);
    for (const yil of [2022, 2023, 2024, 2025, 2026]) expect(cikti).toContain(`${yil}: diyanet_yil {"yil":"${yil}"}`);
    expect(cikti).toContain('2027: diyanet_gunler {"icerik":"154"}');
    expect(cikti).toContain('2028: diyanet_gunler {"icerik":"185"}');
    expect(await calistir("2021", "--kume", "diyanet")).toMatchObject({ kod: 1, cikti: expect.stringContaining("adım gerekli") });
    expect(gelen).toEqual([]);
  });

  test("diyanet_istenen_yilin_tablosu_yoksa_durur", async () => {
    // Site bulamadığı adrese 200 ile ana sayfasını verir; menü bütün yılların adını taşır, tablo taşımaz.
    yanitla = () => kaynakYaniti(200, "<li>2027 Yılı Dini Günler</li><li>2027 Yılı Resmi Tatiller</li>");
    expect(await calistir("2027", "2028", "--kume", "diyanet")).toMatchObject({ kod: 2, cikti: expect.stringContaining("2027 tablosu yok") });
    expect(gelen).toEqual(["diyanet_gunler"]);
    for (const ad of ["DUR.json", "son.txt", "2027.gonderildi"]) rmSync(join(dizin, ad)); // yalnız test: aynı adım tabloyla denensin
    yanitla = () => kaynakYaniti(200, `<table>${"<tr><td>MART -<b>20</b>27</td></tr>".repeat(15)}<tr><td>KURBAN BAYRAMI (1. Gün)</td></tr></table>`);
    expect((await calistir("2027", "--kume", "diyanet")).kod).toBe(0);
  });

  test("diyanet_yil_sayfasinda_404_durdurur_bilinen_numara_gonderilir", async () => {
    yanitla = () => kaynakYaniti(404, "<html>yok</html>");
    expect((await calistir("2027", "--kume", "diyanet")).kod).toBe(2);
    expect(gelen).toEqual(["diyanet_gunler"]);
    expect(parametreler).toEqual([{ icerik: "154" }]);
  });

  test("baska_kumenin_adimi_ve_bilinmeyen_kume_reddedilir", async () => {
    expect(await calistir("fihrist")).toMatchObject({ kod: 1, cikti: expect.stringContaining("adım gerekli") });
    expect(await calistir("spk", "--kume", "constructor")).toMatchObject({ kod: 1, cikti: expect.stringContaining("bilinmeyen küme") });
    expect(gelen).toEqual([]);
  });
});

// Site site kümeler: her sitede önce robots.txt, sonra (kural izin veriyorsa) tek liste sayfası. Bir sitedeki durma yalnız o siteyi durdurur.
describe("deneme betiği: site site kümeler", { timeout: SURE_MS }, () => {
  type Hedef = { kova: string; method: string; url: string };
  type Yanit = { kod?: number; tur?: string; govde?: string; basliklar?: Record<string, string>; captcha?: string[]; hata?: string; kesildi?: boolean };
  const { hedefler } = hedeflerJson as unknown as { hedefler: Record<string, Hedef> };
  const LISTE: Yanit = { govde: '<a href="/UstKurulKarar/Detay/1">1</a>' };
  const ROBOTS_YOK: Yanit = { kod: 404, govde: "yok" };
  const robots = (govde: string): Yanit => ({ tur: "text/plain", govde });

  let dizin: string;
  let sunucu: Server;
  let gelen: string[];
  let yanitlar: Record<string, Yanit>;
  let isci: ((kimlik: string) => { durum: number; govde: unknown } | null) | null;

  const calistir = (...argumanlar: string[]) =>
    new Promise<{ kod: number | null; cikti: string }>((coz) => {
      const uc = `http://127.0.0.1:${(sunucu.address() as AddressInfo).port}/__olcum`;
      // Aralık yalnız sahte uçta kısaltılabilir (asıl uçta değişken yok sayılır).
      const s = spawn(process.execPath, [BETIK, ...argumanlar, "--cikti", dizin, "--uc", uc], { env: { ...process.env, OLCUM_TEST_ARALIK_MS: "1" } });
      let cikti = "";
      s.stdout.setEncoding("utf-8").on("data", (b) => (cikti += b));
      s.stderr.setEncoding("utf-8").on("data", (b) => (cikti += b));
      s.on("close", (kod) => coz({ kod, cikti }));
    });
  const kume2 = (...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-2", ...siteler);

  beforeEach(async () => {
    dizin = mkdtempSync(join(tmpdir(), "olcum-site-"));
    gelen = [];
    yanitlar = {};
    isci = null;
    sunucu = createServer((istek, yanit) => {
      let govde = "";
      istek.on("data", (b) => (govde += b));
      istek.on("end", () => {
        const kimlik = JSON.parse(govde).hedef_kimligi as string;
        gelen.push(kimlik);
        const ret = isci?.(kimlik);
        if (ret) return void yanit.writeHead(ret.durum).end(JSON.stringify(ret.govde));
        const y = yanitlar[kimlik] ?? { kod: 599 }; // beklenmeyen istek: site durur, `gelen` onu gösterir
        const icerik = y.govde ?? "";
        yanit.end(
          JSON.stringify({
            http_kodu: y.hata ? null : (y.kod ?? 200),
            sure_ms: 1,
            icerik_turu: y.tur ?? "text/html",
            captcha_isaretleri: y.captcha ?? [],
            hata: y.hata ?? null,
            ...(y.hata ? {} : { ham: { govde_b64: Buffer.from(icerik).toString("base64"), govde_bayt: icerik.length, govde_kesildi: y.kesildi ?? false, basliklar: y.basliklar ?? {}, cerez_var: false } }),
          }),
        );
      });
    });
    await new Promise<void>((coz) => sunucu.listen(0, "127.0.0.1", coz));
  });
  afterEach(async () => {
    await new Promise((coz) => sunucu.close(coz));
    rmSync(dizin, { recursive: true, force: true });
  });

  test.each([
    ["yeni-kaynaklar-2", 24, 46],
    ["yeni-kaynaklar-3", 29, 55],
    ["yeni-kaynaklar-4", 10, 20],
    ["yeni-kaynaklar-7", 10, 20],
  ])("kuru_plan_istek_sayisini_yazar_istek_atmaz: %s", async (kume, siteSayisi, istekSayisi) => {
    const { kod, cikti } = await calistir("--kume", kume, "--kuru");
    expect(kod).toBe(0);
    expect(cikti).toContain(`${siteSayisi} site, en çok ${istekSayisi} istek`);
    expect(gelen).toEqual([]);

    const plan = [...cikti.matchAll(/^ {2,}(kurul_[a-z_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
    expect(plan).toHaveLength(istekSayisi);
    const hostlar = new Map<string, string[]>();
    for (const { kimlik, url } of plan) {
      expect(hedefler[kimlik], kimlik).toMatchObject({ method: "GET", url: url.href });
      expect(hedefler[kimlik]!.kova).not.toBe("cumhurbaskanligi");
      hostlar.set(url.host, [...(hostlar.get(url.host) ?? []), url.pathname]);
    }
    expect(hostlar.size).toBe(siteSayisi); // aynı site iki ad altında yinelenmez
    for (const [host, yollar] of hostlar) {
      expect(yollar.length, host).toBeLessThanOrEqual(2);
      expect(yollar[0], host).toBe("/robots.txt"); // önce kural
      expect(yollar.slice(1), host).not.toContain("/robots.txt");
    }
  });

  test("robots_yasakliyorsa_liste_istegi_hic_gitmez_obur_site_surer", async () => {
    yanitlar = { kurul_rtuk_robots: robots("User-agent: *\nDisallow: /ust-kurul\n"), kurul_hsk_robots: ROBOTS_YOK, kurul_hsk_liste: { govde: '<a href="/Eklentiler/1.pdf">1</a>' } };
    const { kod, cikti } = await kume2("rtuk", "hsk");
    expect(gelen).toEqual(["kurul_rtuk_robots", "kurul_hsk_robots", "kurul_hsk_liste"]);
    expect(kod).toBe(0);
    expect(cikti).toMatch(/rtuk: DURDU.*robots\.txt yasaklıyor.*\/ust-kurul/);
    expect(cikti).toMatch(/hsk: TEMİZ/);
    expect(JSON.parse(readFileSync(join(dizin, "rtuk.DUR.json"), "utf-8")).neden).toContain("robots.txt yasaklıyor");
  });

  test.each<[string, Yanit, boolean]>([
    ["404: dosya yok", ROBOTS_YOK, true],
    ["200 ama HTML: dosya yok", { govde: "<!DOCTYPE html><title>Ana sayfa</title>" }, true],
    ["ana sayfaya yönlendirme: dosya yok", { kod: 302, basliklar: { location: "https://www.rtuk.gov.tr/" } }, true],
    ["404 sayfasına yönlendirme: dosya yok", { kod: 302, basliklar: { location: "/404.html" } }, true],
    ["adı 404 ile biten sayfaya yönlendirme: dosya yok", { kod: 302, basliklar: { location: "https://www.rtuk.gov.tr/Error404" } }, true],
    ["adında 404 geçen başka sayfaya yönlendirme: kural okunmadı", { kod: 302, basliklar: { location: "/haber-404-sayili-karar" } }, false],
    ["boş dosya", robots(""), true],
    ["boş Disallow", robots("User-agent: *\nDisallow:\n"), true],
    ["başka botun yasağı", robots("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /api/\n"), true],
    ["daha uzun Allow kazanır", robots("User-agent: *\nDisallow: /\nAllow: /ust-kurul-kararlari\n"), true],
    ["sona bağlı kalıp uymaz", robots("User-agent: *\nDisallow: /ust-kurul$\n"), true],
    ["tam yasak", robots("User-agent: *\nDisallow: /\n"), false],
    ["joker", robots("User-agent: *\nDisallow: /*kararlari\n"), false],
    ["aynı grupta iki bot", robots("User-agent: *\nCrawl-delay: 1\nUser-agent: GPTBot\nDisallow: /\n"), false],
    ["bize özel grup", robots("User-agent: *\nAllow: /\n\nUser-agent: Loop-Hukuk-Altyapi\nDisallow: /\n"), false],
    ["CRLF, BOM ve açıklama", robots("\uFEFFuser-agent: * # herkes\r\nDISALLOW: /ust-kurul-kararlari # liste\r\n"), false],
    ["başka robots adresine yönlendirme: kural okunmadı", { kod: 301, basliklar: { location: "https://rtuk.gov.tr/robots.txt" } }, false],
    ["başka siteye yönlendirme", { kod: 302, basliklar: { location: "https://giris.ornek.test/" } }, false],
    ["403", { kod: 403, govde: "x" }, false],
    ["500", { kod: 500, govde: "x" }, false],
    ["ağ hatası", { hata: "TimeoutError: süre" }, false],
    ["CAPTCHA", { govde: "<html>", captcha: ["g-recaptcha"] }, false],
    ["çok uzun Crawl-delay", robots("User-agent: *\nCrawl-delay: 3600\n"), false],
  ])("robots_karari: %s", async (_ad, yanit, gider) => {
    yanitlar = { kurul_rtuk_robots: yanit, kurul_rtuk_liste: LISTE };
    const { cikti } = await kume2("rtuk");
    expect(gelen, cikti).toEqual(gider ? ["kurul_rtuk_robots", "kurul_rtuk_liste"] : ["kurul_rtuk_robots"]);
    expect(existsSync(join(dizin, "rtuk.DUR.json"))).toBe(!gider);
  });

  test("bir_sitedeki_durma_obur_siteleri_durdurmaz_ikinci_kosu_yinelemez", async () => {
    yanitlar = { kurul_rtuk_robots: ROBOTS_YOK, kurul_rtuk_liste: { govde: "<html>Request Rejected</html>" }, kurul_kdk_robots: { hata: "Error: ağ" }, kurul_hsk_robots: ROBOTS_YOK, kurul_hsk_liste: { govde: "<p>" } };
    const ilk = await kume2("rtuk", "kdk", "hsk");
    const beklenen = ["kurul_rtuk_robots", "kurul_rtuk_liste", "kurul_kdk_robots", "kurul_hsk_robots", "kurul_hsk_liste"];
    expect(gelen).toEqual(beklenen);
    expect(ilk.kod).toBe(0);
    expect(ilk.cikti).toContain("1 site temiz, 2 site durdu");
    expect(existsSync(join(dizin, "DUR.json"))).toBe(false); // kümenin tamamını durduran işaret yazılmaz
    expect(existsSync(join(dizin, "hsk_liste.bin"))).toBe(true);

    await kume2("rtuk", "kdk", "hsk");
    expect(gelen).toEqual(beklenen);
  });

  test("yarida_kalan_site_kaldigi_yerden_surer", async () => {
    yanitlar = { kurul_rtuk_robots: robots("User-agent: *\nDisallow: /api/\n"), kurul_rtuk_liste: LISTE };
    isci = (kimlik) => (kimlik === "kurul_rtuk_liste" ? { durum: 429, govde: { hata: "hiz_siniri", bekle_ms: 1 } } : null);
    expect((await kume2("rtuk")).cikti).toContain("Worker reddetti (hiz_siniri)"); // kaynağa gidilmedi: hak harcanmaz
    isci = null;
    expect((await kume2("rtuk")).cikti).toMatch(/rtuk: TEMİZ.*liste: 1 bağlantı/);
    expect(gelen).toEqual(["kurul_rtuk_robots", "kurul_rtuk_liste", "kurul_rtuk_liste"]);
  });

  test("cikis_cloudflare_degilse_butun_kume_durur", async () => {
    isci = () => ({ durum: 403, govde: { hata: "cikis_cloudflare_degil" } });
    const { kod, cikti } = await kume2("rtuk", "hsk");
    expect(kod).toBe(1);
    expect(cikti).toContain("cikis_cloudflare_degil");
    expect(gelen).toEqual(["kurul_rtuk_robots"]);
    expect(existsSync(join(dizin, "kurul_rtuk_robots.gonderildi"))).toBe(false);
    expect(existsSync(join(dizin, "rtuk_robots.gonderildi"))).toBe(false);
  });

  test("ham_yanit_gelmezse_butun_kume_durur", async () => {
    isci = () => ({ durum: 200, govde: { http_kodu: 200, sure_ms: 1, icerik_turu: "text/plain", captcha_isaretleri: [], hata: null } });
    expect(await kume2("rtuk", "hsk")).toMatchObject({ kod: 2, cikti: expect.stringContaining("OLCUM_HAM kapalı") });
    expect(gelen).toEqual(["kurul_rtuk_robots"]);
  });

  test("site_adi_gerekir_ve_kume_disi_site_reddedilir", async () => {
    expect(await kume2()).toMatchObject({ kod: 1, cikti: expect.stringContaining("site gerekli") });
    expect(await kume2("ibb")).toMatchObject({ kod: 1, cikti: expect.stringContaining("site gerekli") });
    expect(await kume2("rtuk", "hepsi")).toMatchObject({ kod: 1, cikti: expect.stringContaining("site gerekli") });
    expect(gelen).toEqual([]);
  });

  test("listesi_olmayan_sitede_tam_yasak_temiz_sayilmaz", async () => {
    yanitlar = { kurul_tbinternet_robots: robots("User-agent: *\nDisallow: /\n"), kurul_wto_robots: robots("User-agent: *\nDisallow: /api/\n") };
    const { cikti } = await calistir("--kume", "yeni-kaynaklar-3", "tbinternet", "wto");
    expect(cikti).toMatch(/tbinternet: DURDU.*robots\.txt yasaklıyor \(Disallow: \/\)/);
    expect(cikti).toMatch(/wto: TEMİZ.*liste istenmedi/);
  });

  test("tirnaksiz_baglantilar_da_sayilir", async () => {
    yanitlar = { kurul_hsk_robots: ROBOTS_YOK, kurul_hsk_liste: { govde: "<p><a href=/Eklentiler/1-ilke-karari.pdf target=_blank>1</a><p><a href=/Eklentiler/2.pdf>2</a><a href='/a b.docx'>3</a><a href=/liste>4</a>" } };
    expect((await kume2("hsk")).cikti).toMatch(/hsk: TEMİZ.*liste: 3 bağlantı/);
  });

  describe("yeni-kaynaklar-2b", () => {
    const AKSAM = "2026-12-24T17:30:00Z";
    const ERTESI = "2026-12-25T10:00:00Z";
    const kume2b = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-2b", "--simdi", simdi, ...siteler);
    /** Önceki kümenin robots kaydı. */
    const robotsKaydi = (ad: string, zaman: string, yanit: { kod: number; govde?: string; location?: string }) => {
      const govde = yanit.govde ?? "";
      writeFileSync(join(dizin, `${ad}_robots.gonderildi`), zaman);
      writeFileSync(join(dizin, `${ad}_robots.bin`), govde);
      const ham = { govde_bayt: govde.length, govde_kesildi: false, basliklar: yanit.location ? { location: yanit.location } : {}, cerez_var: false };
      writeFileSync(join(dizin, `${ad}_robots.json`), JSON.stringify({ adim: `${ad}_robots`, zaman_utc: zaman, yanit: { http_kodu: yanit.kod, sure_ms: 1, icerik_turu: "text/plain", captcha_isaretleri: [], hata: null, ham } }));
    };
    const PDF: Yanit = { tur: "application/pdf", govde: "%PDF-1.7" };

    test("kuru_plan", async () => {
      const { kod, cikti } = await kume2b(AKSAM, "--kuru");
      expect(kod).toBe(0);
      expect(cikti).toContain("30 site, en çok 59 istek");
      expect(cikti).toMatch(/kdk_2 \(zamanı gelmedi/);
      expect(gelen).toEqual([]);
      const plan = [...cikti.matchAll(/^ {2,}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan).toHaveLength(59);
      const hostlar = new Map<string, number>();
      for (const { kimlik, url } of plan) {
        expect(hedefler[kimlik], kimlik).toMatchObject({ url: url.href });
        expect(hedefler[kimlik]!.kova).not.toBe("cumhurbaskanligi");
        if (url.pathname !== "/robots.txt") hostlar.set(url.host, (hostlar.get(url.host) ?? 0) + 1);
      }
      for (const [host, sayi] of hostlar) expect(sayi, host).toBeLessThanOrEqual(["epdk.gov.tr", "ticaret.gov.tr"].includes(host) ? 2 : 1); // epdk: betiği ve gösterdiği veri ucu; ticaret: PDF, ertesi gün DOCX
    });

    test("taze_robots_yeniden_istenmez_bayat_robots_bir_kez_yenilenir", async () => {
      robotsKaydi("epdk", "2026-12-25T09:45:00Z", { kod: 302, location: "https://www.epdk.gov.tr/" });
      yanitlar = { kurul_epdk_robots: ROBOTS_YOK, kurul_epdk_betik_liste: { tur: "application/javascript", govde: "grecaptcha access denied", captcha: ["grecaptcha"] }, kurul_epdk_veri_liste: { tur: "application/json", govde: "[]" } };
      const { cikti } = await kume2b(ERTESI, "epdk_betik");
      expect(gelen).toEqual(["kurul_epdk_betik_liste"]);
      expect(cikti).toMatch(/epdk_betik: TEMİZ/); // betik dosyasında captcha sözcüğü geçmesi işaret değildir
      gelen.length = 0;
      await kume2b("2026-12-26T10:00:00Z", "epdk_veri");
      expect(gelen).toEqual(["kurul_epdk_robots", "kurul_epdk_veri_liste"]);
      expect(JSON.parse(readFileSync(join(dizin, "epdk_robots.json"), "utf-8")).zaman_utc).toBe("2026-12-25T09:45:00Z"); // ilk kayıt ezilmez
      expect(existsSync(join(dizin, "epdk_robots_2.json"))).toBe(true);
    });

    test("taze_kayittaki_yasak_ve_okunamayan_robots_ornek_belgeyi_durdurur", async () => {
      robotsKaydi("ticaret", "2026-12-24T17:10:00Z", { kod: 522 });
      robotsKaydi("rekabet", "2026-12-24T17:10:00Z", { kod: 200, govde: "User-agent: *\nDisallow: /Karar\n" });
      robotsKaydi("spk", "2026-12-24T17:10:00Z", { kod: 404 });
      yanitlar = { kurul_spk_belge_liste: PDF };
      const { cikti } = await kume2b(AKSAM, "reklam_belge", "rekabet_belge", "spk_belge");
      expect(gelen).toEqual(["kurul_spk_belge_liste"]);
      expect(cikti).toMatch(/reklam_belge: DURDU.*HTTP 522/);
      expect(cikti).toMatch(/rekabet_belge: DURDU.*robots\.txt yasaklıyor/);
      expect(cikti).toMatch(/spk_belge: TEMİZ/);
    });

    test("aksam_hepsi_denince_yalniz_uc_kurulun_belgesi_gider", async () => {
      for (const ad of ["ticaret", "rekabet", "spk"]) robotsKaydi(ad, "2026-12-24T17:02:00Z", { kod: 404 });
      yanitlar = { kurul_reklam_belge_liste: PDF, kurul_rekabet_belge_liste: PDF, kurul_spk_belge_liste: PDF };
      const { cikti } = await kume2b(AKSAM, "hepsi"); // aynı siteye günde bir kez gidilir: öbürleri bugün okundu
      expect(gelen).toEqual(["kurul_reklam_belge_liste", "kurul_rekabet_belge_liste", "kurul_spk_belge_liste"]);
      expect(cikti).toContain("3 site temiz, 0 site durdu, 27 site bekliyor");
    });

    test("kurul_belgeleri_1959dan_once_oburleri_ertesi_gunden_once_istenmez", async () => {
      const { cikti } = await kume2b("2026-12-24T16:30:00Z", "reklam_belge", "kdk_2");
      expect(cikti).toMatch(/reklam_belge: BEKLİYOR/);
      expect((await kume2b(AKSAM, "kdk_2")).cikti).toMatch(/kdk_2: BEKLİYOR/);
      expect(gelen).toEqual([]);
      robotsKaydi("kdk", "2026-12-24T09:30:00Z", { kod: 522 }); // bayat başarısız kayıt: bir kez daha denenir
      const plan = (await kume2b(AKSAM, "--kuru")).cikti; // plan tazeliğe isteğin gideceği saatte bakar, bugün değil
      expect(plan).toMatch(/kurul_kdk_robots: \S+$/m);
      expect(plan).toContain("en çok 59 istek");
      yanitlar = { kurul_kdk_robots: ROBOTS_YOK, kurul_kdk_liste: { govde: "<p>" } };
      expect((await kume2b(ERTESI, "kdk_2")).cikti).toMatch(/kdk_2: TEMİZ/);
      await kume2b(ERTESI, "kdk_2");
      expect(gelen).toEqual(["kurul_kdk_robots", "kurul_kdk_liste"]);
    });

    test("docx_bulteni_siteye_giden_son_istekten_24_saat_sonra_gider", async () => {
      const DOCX: Yanit = { tur: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", govde: "PK" };
      const docx = async (simdi: string) => (await kume2b(simdi, "reklam_docx")).cikti;
      yanitlar = { kurul_ticaret_robots: ROBOTS_YOK, kurul_reklam_belge_liste: PDF, kurul_reklam_docx_liste: DOCX };
      expect(await docx("2026-12-25T17:00:59Z")).toMatch(/reklam_docx: BEKLİYOR.*2026-12-25T17:01:00\.000Z sonrası/); // akşamki deneme hiç koşmamış olsa da
      await kume2b("2026-12-24T17:40:00Z", "reklam_belge"); // akşamki deneme gecikti
      expect(gelen).toEqual(["kurul_ticaret_robots", "kurul_reklam_belge_liste"]);
      gelen.length = 0;
      expect(await docx("2026-12-25T17:39:59Z")).toMatch(/reklam_docx: BEKLİYOR.*2026-12-25T17:40:00\.000Z sonrası/);
      expect(gelen).toEqual([]);
      expect(await docx("2026-12-25T17:40:00Z")).toMatch(/reklam_docx: TEMİZ/);
      expect(gelen).toEqual(["kurul_ticaret_robots", "kurul_reklam_docx_liste"]); // robots kaydı 24 saati doldurdu, yenilenir
    });

    test("docx_bulteni_pdf_ile_ayni_kosuda_gitmez", async () => {
      robotsKaydi("ticaret", "2026-12-25T17:30:00Z", { kod: 404 });
      yanitlar = { kurul_reklam_belge_liste: PDF };
      const { cikti } = await kume2b("2026-12-25T18:00:00Z", "reklam_belge", "reklam_docx"); // akşamki deneme bir gün kaydı
      expect(gelen).toEqual(["kurul_reklam_belge_liste"]);
      expect(cikti).toMatch(/reklam_docx: BEKLİYOR.*2026-12-26T18:00:00/);
    });

    test("okunamayan_kayit_zamani_istegi_acmaz", async () => {
      writeFileSync(join(dizin, "reklam_belge_liste.gonderildi"), ""); // yazılırken kesilmiş
      expect((await kume2b("2026-12-26T10:00:00Z", "reklam_docx")).cikti).toMatch(/reklam_docx: BEKLİYOR/);
      expect(gelen).toEqual([]);
    });

    test("kesilen_belge_soylenir_beklenmeyen_tur_durdurur", async () => {
      robotsKaydi("spk", "2026-12-24T17:10:00Z", { kod: 404 });
      robotsKaydi("rekabet", "2026-12-24T17:10:00Z", { kod: 404 });
      yanitlar = { kurul_spk_belge_liste: { ...PDF, kesildi: true }, kurul_rekabet_belge_liste: { govde: "<html>" } };
      const { cikti } = await kume2b(AKSAM, "spk_belge", "rekabet_belge");
      expect(cikti).toMatch(/spk_belge: TEMİZ.*KESİLDİ/);
      expect(cikti).toMatch(/rekabet_belge: DURDU.*beklenmeyen içerik türü/);
    });

    test("simdi_yalniz_sahte_ucta_degisir", () => {
      const cikti = execFileSync(process.execPath, [BETIK, "--kume", "yeni-kaynaklar-2b", "--kuru", "--simdi", ERTESI, "--cikti", dizin], { encoding: "utf-8" });
      expect(cikti).toContain("--simdi yok sayıldı");
    });
  });

  describe("yeni-kaynaklar-4", () => {
    const kume4 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-4", "--simdi", simdi, ...siteler);
    const gonderildi = (ad: string, zaman: string) => writeFileSync(join(dizin, `${ad}.gonderildi`), zaman);
    const PDF: Yanit = { tur: "application/pdf", govde: "%PDF-1.7" };

    test("ornek_belge_listesiyle_ayni_sitede_kisi_listesi_degil", async () => {
      const { cikti } = await kume4("2026-12-25T10:00:00Z", "--kuru");
      const belgeler = [...cikti.matchAll(/^ {2}kurul_([a-z]+)_belge_liste: (https:\S+)$/gm)].map((m) => ({ ad: m[1]!, url: new URL(m[2]!) }));
      expect(belgeler.map((b) => b.ad)).toEqual(["rtuk", "hsk", "tbb", "csgb", "uyusmazlik", "cigm", "higm", "adb", "bilirkisilik", "yok"]);
      for (const { ad, url } of belgeler) {
        expect(url.host, ad).toBe(new URL(hedefler[`kurul_${ad}_robots`]!.url).host); // başka ana makine olsaydı onun robots.txt'si de okunurdu
        expect(hedefler[`kurul_${ad}_belge_liste`]!.kova, ad).toBe(hedefler[`kurul_${ad}_liste`]!.kova);
        expect(decodeURI(url.pathname), ad).not.toMatch(/kararname|sicil|atama|listesi/i);
      }
    });

    test("listenin_okunmasindan_24_saat_gecmeden_istek_gitmez_sonra_robots_yenilenir_belge_bir_kez_istenir", async () => {
      gonderildi("hsk_robots", "2026-12-24T09:31:31.431Z");
      gonderildi("hsk_liste", "2026-12-24T11:00:00.000Z"); // liste kümenin ortak saatinden geç okunmuş
      yanitlar = { kurul_hsk_robots: ROBOTS_YOK, kurul_hsk_belge_liste: PDF };
      expect((await kume4("2026-12-25T10:59:59Z", "hsk_belge")).cikti).toMatch(/hsk_belge: BEKLİYOR.*2026-12-25T11:00:00\.000Z sonrası/);
      expect(gelen).toEqual([]);
      expect((await kume4("2026-12-25T11:00:00Z", "hsk_belge")).cikti).toMatch(/hsk_belge: TEMİZ/);
      await kume4("2026-12-25T11:01:00Z", "hsk_belge");
      expect(gelen).toEqual(["kurul_hsk_robots", "kurul_hsk_belge_liste"]);
      expect(readFileSync(join(dizin, "hsk_robots.gonderildi"), "utf-8")).toBe("2026-12-24T09:31:31.431Z"); // dünkü kayıt ezilmez
    });

    test("dunku_kayit_yoksa_da_ortak_saatten_once_gitmez", async () => {
      expect((await kume4("2026-12-25T09:35:00Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 10 site bekliyor");
      expect(gelen).toEqual([]);
    });

    test("belge_yolu_yasaksa_ve_beklenmeyen_turde_yalniz_o_site_durur", async () => {
      yanitlar = {
        kurul_cigm_robots: robots("User-agent: *\nDisallow: /Resimler/\n"),
        kurul_higm_robots: ROBOTS_YOK,
        kurul_higm_belge_liste: { govde: "<html>bulunamadı</html>" },
        kurul_rtuk_robots: ROBOTS_YOK,
        kurul_rtuk_belge_liste: { govde: "<html>karar</html>" },
      };
      const { cikti } = await kume4("2026-12-25T10:00:00Z", "cigm_belge", "higm_belge", "rtuk_belge");
      expect(gelen).toEqual(["kurul_cigm_robots", "kurul_higm_robots", "kurul_higm_belge_liste", "kurul_rtuk_robots", "kurul_rtuk_belge_liste"]);
      expect(cikti).toMatch(/cigm_belge: DURDU.*robots\.txt yasaklıyor \(Disallow: \/Resimler\/\)/);
      expect(cikti).toMatch(/higm_belge: DURDU.*beklenmeyen içerik türü: text\/html/);
      expect(cikti).toMatch(/rtuk_belge: TEMİZ/);
    });
  });

  describe("yeni-kaynaklar-5", () => {
    const kume5 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-5", "--simdi", simdi, ...siteler);
    const gonderildi = (ad: string, zaman: string) => writeFileSync(join(dizin, `${ad}.gonderildi`), zaman);
    const OGLEN = "2026-12-26T09:51:06Z"; // öğlenki kümenin son temasından 24 saat sonra
    const AKSAM = "2026-12-26T17:10:00Z"; // ticaret.gov.tr'ye 25 Aralık akşamı giden istekten 24 saat sonra
    const TIHEK: Yanit = { tur: "text/html", govde: '{"recordsTotal":2,"data":[{"baslik":"x","karar":"abc123.pdf"},{"baslik":"y","karar":"def456.pdf"}]}' };
    const PDF: Yanit = { tur: "application/pdf", govde: "%PDF-1.7" };

    test("kuru_plan_her_ana_makinede_once_robots", async () => {
      const { kod, cikti } = await kume5(AKSAM, "--kuru");
      expect(kod).toBe(0);
      expect(cikti).toContain("14 site, en çok 24 istek");
      expect(gelen).toEqual([]);
      const plan = [...cikti.matchAll(/^ {2,}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan).toHaveLength(24);
      const hostlar = new Map<string, string[]>();
      for (const { kimlik, url } of plan) {
        expect(hedefler[kimlik], kimlik).toMatchObject({ method: /^kurul_tihek_(veri|suz)_liste$/.test(kimlik) ? "POST" : "GET", url: url.href });
        expect(hedefler[kimlik]!.kova).not.toBe("cumhurbaskanligi");
        hostlar.set(url.host, [...(hostlar.get(url.host) ?? []), url.pathname]);
      }
      expect(Object.fromEntries([...hostlar].map(([host, yollar]) => [host, yollar.length - 1]))).toEqual({
        "www.tihek.gov.tr": 3, // uç, süzgeçli uç, bir karar
        "www.kgk.gov.tr": 2,
        "normlex.ilo.org": 1,
        "acikerisim.tbmm.gov.tr": 1,
        "veriportali.tuik.gov.tr": 1,
        "acikveri.konya.bel.tr": 1,
        "yonetim.trdizin.gov.tr": 1,
        "trdizin.gov.tr": 1,
        "www.un.org": 1,
        "ticaret.gov.tr": 2,
      });
      for (const [host, yollar] of hostlar) expect(yollar.indexOf("/robots.txt"), host).toBe(0);
    });

    test("kume_yeni_kaynaklar_5: son_temastan_24_saat_gecmeden_istek_kurulmaz_ticaret_oburlerini_bekletmez", async () => {
      expect((await kume5("2026-12-26T09:51:05Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 14 site bekliyor");
      expect(gelen).toEqual([]);
      yanitlar = { kurul_bm_kosul_robots: ROBOTS_YOK, kurul_bm_kosul_liste: { govde: "<p>" } };
      const { cikti } = await kume5(OGLEN, "gumruk_yil", "bm_kosul");
      expect(cikti).toMatch(/gumruk_yil: BEKLİYOR.*2026-12-26T17:10:00\.000Z sonrası/);
      expect(cikti).toMatch(/bm_kosul: TEMİZ/);
      expect(gelen).toEqual(["kurul_bm_kosul_robots", "kurul_bm_kosul_liste"]);
    });

    test("ticaret_siteye_giden_son_istekten_sayilir", async () => {
      gonderildi("reklam_docx_liste", "2026-12-25T18:30:00Z"); // akşamki istek gecikti
      expect((await kume5("2026-12-26T18:29:59Z", "gumruk_yil", "gumruk_belge")).cikti).toMatch(/gumruk_yil: BEKLİYOR.*2026-12-26T18:30:00\.000Z sonrası[^]*gumruk_belge: BEKLİYOR/);
      expect(gelen).toEqual([]);
      yanitlar = { kurul_ticaret_robots: ROBOTS_YOK, kurul_gumruk_yil_liste: { govde: '<a href="/data/1/2026-12.pdf">2026/12</a>' }, kurul_gumruk_belge_liste: PDF };
      expect((await kume5("2026-12-26T18:30:00Z", "gumruk_yil", "gumruk_belge")).cikti).toContain("2 site temiz");
      expect(gelen).toEqual(["kurul_ticaret_robots", "kurul_gumruk_yil_liste", "kurul_gumruk_belge_liste"]);
    });

    test("tihek_ucu_kayit_vermezse_ikinci_istek_ve_karar_gitmez", async () => {
      yanitlar = { kurul_tihek_www_robots: ROBOTS_YOK, kurul_tihek_veri_liste: { govde: '{"recordsTotal":0,"data":[]}' } };
      const { cikti } = await kume5(OGLEN, "tihek_suz", "tihek_veri", "tihek_belge"); // sıra karışsa da önce uç
      expect(gelen).toEqual(["kurul_tihek_www_robots", "kurul_tihek_veri_liste"]);
      expect(cikti).toMatch(/tihek_suz: BEKLİYOR.*önce tihek_veri/);
      expect(cikti).toMatch(/tihek_belge: BEKLİYOR.*önce tihek_veri/);
    });

    test("tihek_ucu_kayit_verirse_uc_istek_tek_robots", async () => {
      yanitlar = { kurul_tihek_www_robots: ROBOTS_YOK, kurul_tihek_veri_liste: TIHEK, kurul_tihek_suz_liste: TIHEK, kurul_tihek_belge_liste: PDF };
      const { cikti } = await kume5(OGLEN, "tihek_suz", "tihek_veri", "tihek_belge"); // yazıldığı sırada değil, önce uç
      expect(cikti).toMatch(/tihek_veri: TEMİZ.*liste: 2 bağlantı/);
      expect(gelen).toEqual(["kurul_tihek_www_robots", "kurul_tihek_veri_liste", "kurul_tihek_suz_liste", "kurul_tihek_belge_liste"]);
    });

    test("bayat_robots_ucuncu_kez_de_yenilenir_eski_kayitlar_ezilmez_biten_site_yeniden_sormaz", async () => {
      gonderildi("konya_robots", "2026-12-24T09:38:58.841Z");
      gonderildi("konya_robots_2", "2026-12-25T09:47:23.240Z");
      writeFileSync(join(dizin, "konya_robots_2.json"), JSON.stringify({ yanit: { http_kodu: 522, icerik_turu: "text/plain", captcha_isaretleri: [], hata: null, ham: { basliklar: {} } } }));
      yanitlar = { kurul_konya_robots: robots("User-agent: *\nDisallow: /api/\nCrawl-Delay: 0.001\n"), kurul_konya_2_liste: { tur: "application/xml", govde: "<loc>https://ornek.test/1</loc><loc>https://ornek.test/2</loc>" } };
      expect((await kume5(OGLEN, "--kuru")).cikti).toMatch(/kurul_konya_robots: \S+$/m); // dünkü 522 kaydı bugünün kuralı sayılmaz
      expect((await kume5(OGLEN, "konya_harita")).cikti).toMatch(/konya_harita: TEMİZ.*liste: 2 bağlantı/);
      expect(gelen).toEqual(["kurul_konya_robots", "kurul_konya_2_liste"]);
      expect(readFileSync(join(dizin, "konya_robots_2.gonderildi"), "utf-8")).toBe("2026-12-25T09:47:23.240Z");
      expect(existsSync(join(dizin, "konya_robots_3.json"))).toBe(true);
      await kume5("2026-12-28T10:00:00Z", "konya_harita");
      expect(gelen).toHaveLength(2);
    });

    test("konya_robots_yine_acilmazsa_site_haritasi_istenmez", async () => {
      yanitlar = { kurul_konya_robots: { kod: 522, tur: "text/plain", govde: "error code: 522" } };
      expect((await kume5(OGLEN, "konya_harita")).cikti).toMatch(/konya_harita: DURDU.*HTTP 522/);
      await kume5("2026-12-28T10:00:00Z", "konya_harita");
      expect(gelen).toEqual(["kurul_konya_robots"]);
    });

    test("tr_dizin_ucunun_kendi_robotsu_yasaklarsa_uca_gidilmez_kosul_sayfasi_gider", async () => {
      yanitlar = { kurul_tr_dizin_uc_robots: robots("User-agent: *\nDisallow: /api/\n"), kurul_tr_dizin_kosul_robots: ROBOTS_YOK, kurul_tr_dizin_kosul_liste: { govde: "<p>" } };
      const { cikti } = await kume5(OGLEN, "tr_dizin_uc", "tr_dizin_kosul");
      expect(gelen).toEqual(["kurul_tr_dizin_uc_robots", "kurul_tr_dizin_kosul_robots", "kurul_tr_dizin_kosul_liste"]);
      expect(cikti).toMatch(/tr_dizin_uc: DURDU.*robots\.txt yasaklıyor/);
    });

    test.each<[string, Yanit, boolean]>([
      ["403", { kod: 403, govde: "x" }, false],
      ["429", { kod: 429, govde: "x" }, false],
      ["ağ hatası", { hata: "TimeoutError: süre" }, false],
      ["PDF yerine 200 engel sayfası", { govde: "<html>Request Rejected</html>" }, false],
      ["404: yalnız o adres", ROBOTS_YOK, true],
      ["beklenmeyen tür: yalnız o adres", { govde: "<html>" }, true],
    ])("engel_isareti_ayni_ana_makinenin_kalan_isteklerini_de_durdurur: %s", async (_ad, yanit, gider) => {
      yanitlar = { kurul_kgk_robots: ROBOTS_YOK, kurul_kgk_pdf_liste: yanit, kurul_kgk_html_liste: { govde: "<p>" }, kurul_bm_kosul_robots: ROBOTS_YOK, kurul_bm_kosul_liste: { govde: "<p>" } };
      const { cikti } = await kume5(OGLEN, "kgk_pdf", "kgk_html", "bm_kosul");
      expect(gelen).toEqual(["kurul_kgk_robots", "kurul_kgk_pdf_liste", ...(gider ? ["kurul_kgk_html_liste"] : []), "kurul_bm_kosul_robots", "kurul_bm_kosul_liste"]);
      if (!gider) expect(cikti).toMatch(/kgk_html: DURDU.*aynı sitede kgk_pdf durdu/);
    });
  });

  describe("yeni-kaynaklar-6", () => {
    const kume6 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-6", "--simdi", simdi, ...siteler);

    test("kuru_plan_uc_kaynak_birer_ornek_vakiflar_yok", async () => {
      const { kod, cikti } = await kume6("2026-12-25T11:00:00Z", "--kuru");
      expect(kod).toBe(0);
      expect(cikti).toContain("3 site, en çok 6 istek");
      expect(cikti).not.toMatch(/zamanı gelmedi|vgm/); // vakıf listesinin satırı ayrı sayfaya bağlanmıyor, telefon ve e-posta taşıyor
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan.map((p) => [p.url.host, p.url.pathname === "/robots.txt"])).toEqual(["www.ab.gov.tr", "www.hcch.net", "api.openaire.eu"].flatMap((h) => [[h, true], [h, false]]));
      for (const { kimlik, url } of plan) expect(hedefler[kimlik], kimlik).toMatchObject({ method: "GET", url: url.href });
      const { searchParams } = plan.at(-1)!.url;
      expect(Object.fromEntries(searchParams)).toEqual({ type: "publication", countryCode: "TR", search: "hukuk", pageSize: "5" }); // anahtar ve iletişim bilgisi yok
      expect(gelen).toEqual([]);
    });

    test("listenin_okunmasindan_24_saat_gecmeden_istek_gitmez_robots_yenilenir", async () => {
      expect((await kume6("2026-12-25T09:38:04Z", "ab_baskanligi_belge", "hcch_belge")).cikti).toContain("2 site bekliyor");
      for (const [ad, zaman] of [["hcch_robots", "2026-12-24T09:37:54.113Z"], ["hcch_liste", "2026-12-24T09:38:04.681Z"]] as const) writeFileSync(join(dizin, `${ad}.gonderildi`), zaman);
      yanitlar = {
        kurul_hcch_robots: robots("User-agent: *\nDisallow: /admin/\nCrawl-delay: 0.001\n"),
        kurul_hcch_belge_liste: { govde: '<a href="/en/instruments/conventions/status-table/authority/?sid=1&amp;cid=29">1</a>' },
        kurul_openaire_robots: ROBOTS_YOK,
        kurul_openaire_liste: { tur: "application/json", govde: '{"header":{"numFound":2},"results":[{"mainTitle":"a"},{"mainTitle":"b"}]}' },
      };
      const { cikti } = await kume6("2026-12-25T11:00:00Z", "hcch_belge", "openaire");
      expect(gelen).toEqual(["kurul_hcch_robots", "kurul_hcch_belge_liste", "kurul_openaire_robots", "kurul_openaire_liste"]);
      expect(cikti).toMatch(/hcch_belge: TEMİZ.*liste: 1 bağlantı/);
      expect(cikti).toMatch(/openaire: TEMİZ.*liste: 2 bağlantı/);
      expect(existsSync(join(dizin, "hcch_robots_2.json"))).toBe(true);
    });
  });

  describe("ad-denetimi-tbb", () => {
    const denetim = (simdi: string, ...ek: string[]) => calistir("--kume", "ad-denetimi-tbb", "--simdi", simdi, ...ek);
    const SAAT = "2026-12-26T10:05:38Z"; // siteye son istekten 24 saat sonra
    const SAYFALAR = [2149, 2147, 2115, 2118, 2123, 2124, 2125, 2126, 2127].map((no) => `kurul_tbb_${no}_liste`);
    const DOLGU = "<p>Şikâyetli avukatın eylemi Avukatlık Kanunu'nun 34. maddesine aykırıdır. Türkiye Barolar Birliği Disiplin Kurulu dosyayı inceledi, … Barosu Disiplin Kurulu kararını onadı.</p>".repeat(4);
    const karar = (govde: string): Yanit => ({ govde: `<nav><a>Menüdeki Örnek Kişisoy</a></nav><article class="dk-doc" id="k"><h2>Karar</h2>${DOLGU}${govde}</article><footer>Altta Deneme ÖRNEKSOY</footer>` });
    /** Dün okunan sayfanın kaydı: yeniden istenmez, denetime girer. */
    const dunku = (y: Yanit) => {
      writeFileSync(join(dizin, "tbb_robots.gonderildi"), "2026-12-25T10:05:31.111Z");
      writeFileSync(join(dizin, "tbb_robots.json"), JSON.stringify({ yanit: { http_kodu: 404 } }));
      writeFileSync(join(dizin, "tbb_belge_liste.gonderildi"), "2026-12-25T10:05:37.897Z");
      writeFileSync(join(dizin, "tbb_belge_liste.bin"), y.govde!);
      writeFileSync(join(dizin, "tbb_belge_liste.json"), JSON.stringify({ yanit: { http_kodu: 200, ham: { govde_kesildi: false } } }));
    };
    const hepsi = (y: Yanit) => Object.fromEntries([["kurul_tbb_robots", ROBOTS_YOK], ...SAYFALAR.map((k) => [k, y] as [string, Yanit])]);

    test("on_sayfa_dokuz_yeni_istek_24_saat_dolmadan_gitmez", async () => {
      dunku(karar(""));
      expect((await denetim("2026-12-26T10:05:37Z", "hepsi")).cikti).toContain("10 site bekliyor");
      expect((await denetim(SAAT, "--kuru")).cikti).toContain("10 site, en çok 10 istek");
      expect(gelen).toEqual([]);
      yanitlar = hepsi(karar(""));
      const { cikti } = await denetim(SAAT, "hepsi");
      expect(gelen).toEqual(["kurul_tbb_robots", ...SAYFALAR]);
      expect(cikti).toMatch(/Ad denetimi: 10\/10 sayfa okundu, açık ad adayı 0 /);
      expect((await denetim(SAAT, "hepsi")).cikti).toContain("Ad denetimi: 10/10 sayfa okundu"); // ikinci koşu istek atmaz, yalnız sayar
      expect(gelen).toHaveLength(10);
    });

    test.each<[string, string, number]>([
      ["Ad Soyad", "<p>dosyada Örnekil Denemeoğlu dinlendi</p>", 1],
      ["Ad SOYAD", "<p>vekili Örnekil DENEMEOĞLU geldi</p>", 1],
      ["AD SOYAD", "<p>ÖRNEKİL DENEMEOĞLU geldi</p>", 1],
      ["üç sözcük, tek aday", "<p>tanık Örnekil Naz Denemeoğlu</p>", 1],
      ["unvan ve tek ad", "<p>Av. Örnekil savunma verdi</p>", 1],
      ["yalnız yaygın ad", "<p>dosyada Ayşe'nin parası</p>", 1],
      ["kurum sözcüğüne bitişik ad", "<p>Şikâyetli Avukat Örnekil Denemeoğlu</p>", 1],
      ["harf varlığı ve etiketle bölünmüş ad", "<p>tanık <b>&#xD6;rnekil</b>&nbsp;Denemeo&#287;lu</p>", 1],
      ["görünmez karakter", "<p>dosyada \u00d6rnek\u00adil&#x200B; Denemeoğlu</p>", 1],
      ["ayrık yazılmış ilk harf", "<p>dosyada O\u0308rnekil Denemeoğlu</p>", 1],
      ["iki kişi", "<p>tanık Örnekil Denemeoğlu, tanık Deneme Örneksoy</p>", 2],
      ["küçük harfli sıfattan sonra tek ad", "<p>tanık Örnekil ve davalı Denemeoğlu dinlendi</p>", 2],
      ["baş harf ve soyadı", "<p>A. Denemeoğlu ile Örnekil D. geldi</p>", 2],
      ["yalnız ad, ardında isimli", "<p>Örnekil isimli kişi</p>", 1],
      ["kurum sözcüğüyle başlayan soyadı", "<p>Örnekil Türkoğlu, Deneme Konuksoy ve Örnekil Kararlıoğlu</p>", 3],
      ["ad da olan sözcük", "<p>Adalet Örneksoy ile Eylül Denemeoğlu</p>", 2],
      ["üç noktayla biten ad", "<p>Örnekil Denemeoğlu…</p>", 1],
      ["kapatılmış ad", "<p>Avukat A… B… ile Av. ... ve K.L. dinlendi, Ö.D. geldi</p>", 0],
      ["kurum ve kanun adları", "<p>Ankara Barosu, Yargıtay Ceza Genel Kurulu, Türk Ceza Kanunu, Cumhuriyet Başsavcılığı, Asliye Ceza Mahkemesi, Adalet Bakanlığı, AVUKATLIK KANUNU'nun, Baro Yönetim Kurulu, 15 Eylül 2024 Pazar</p>", 0],
      ["suç ve ceza adları", "<p>Görevi Kötüye Kullanma, Tedbiren İşten Yasaklanmasına, KARAR VERİLMESİNE YER OLMADIĞINA, Avukatlık Asgari Ücret Tarifesi</p>", 0],
    ])("ad_adayi_sayimi: %s", async (_ad, govde, sayi) => {
      dunku(karar(govde));
      yanitlar = hepsi(karar(""));
      const { cikti } = await denetim(SAAT, "hepsi");
      expect(cikti).toContain(`10/10 sayfa okundu, açık ad adayı ${sayi} `);
      expect(cikti).toMatch(new RegExp(`tbb_belge: açık ad adayı ${sayi}, `));
    });

    test("cikti_yalniz_sayi_yazar_adaylar_git_disi_dosyada", async () => {
      dunku(karar("<p>tanık Örnekil Denemeoğlu dinlendi</p>"));
      yanitlar = hepsi(karar("<p>Av. Deneme Örneksoy</p>"));
      const { cikti } = await denetim(SAAT, "hepsi");
      expect(cikti).toContain("açık ad adayı 10 (10 sayfada)");
      expect(cikti).not.toMatch(/örnek|deneme(?!-)|kişisoy|dinlendi/i);
      const adaylar = JSON.parse(readFileSync(join(dizin, "tbb_ad_adaylari.json"), "utf-8"));
      expect(adaylar).toHaveLength(10);
      expect(adaylar[0]).toMatchObject({ sayfa: "tbb_belge", aday: "Örnekil Denemeoğlu" });
    });

    test("okunamayan_sayfa_sifir_aday_sayilmaz", async () => {
      dunku(karar(""));
      yanitlar = { ...hepsi(karar("")), kurul_tbb_2115_liste: ROBOTS_YOK, kurul_tbb_2118_liste: { govde: "<html>Bakım çalışması</html>" }, kurul_tbb_2123_liste: { ...karar(""), kesildi: true }, kurul_tbb_2124_liste: karar("<p>&Yacute;rnek</p>") };
      const { cikti } = await denetim(SAAT, "hepsi");
      expect(cikti).toContain("Ad denetimi: 6/10 sayfa okundu");
      expect(cikti).toContain("DENETİM TAMAMLANMADI");
      for (const no of [2115, 2118, 2123, 2124]) expect(cikti).toMatch(new RegExp(`tbb_${no}: okunamadı`));
    });

    test("engel_sayfasi_kalanlari_durdurur_karardaki_ayni_sozcukler_durdurmaz", async () => {
      dunku(karar(""));
      yanitlar = { ...hepsi(karar("<p>siteye erişim engellendi</p>")), kurul_tbb_2115_liste: { govde: "<html>Request Rejected</html>" } };
      const { cikti } = await denetim(SAAT, "hepsi");
      expect(gelen).toEqual(["kurul_tbb_robots", ...SAYFALAR.slice(0, 3)]);
      expect(cikti).toContain("Ad denetimi: 3/10 sayfa okundu");
      expect(cikti).toMatch(/tbb_2118: DURDU.*aynı sitede tbb_2115 durdu/);
    });
  });

  describe("yeni-kaynaklar-7", () => {
    const SIMDI = "2026-12-29T12:00:00Z";
    const kume7 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-7", "--simdi", simdi, ...siteler);

    test("plan_gorevdeki_adresler_gib_epdk_ve_btk_yasakli_yollari_yok", async () => {
      const { cikti } = await kume7(SIMDI, "--kuru");
      const plan = Object.fromEntries([...cikti.matchAll(/^ {2}(kurul_[a-z_]+): (https:\S+)$/gm)].map((m) => [m[1]!, m[2]!]));
      expect(Object.values(plan).filter((u) => !u.endsWith("/robots.txt") && !u.includes("/app/query/results"))).toEqual([
        "https://www.bddk.org.tr/Mevzuat/Liste/55",
        "https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Banka+Hakkinda/Mevzuat/",
        "https://www.coe.int/en/web/cepej/cepej-stat",
        "https://icsid.worldbank.org/cases/case-database",
        "https://www.sigortatahkim.org/content/CmsFiles/karardrgs60.pdf",
        "https://kararlar.ombudsman.gov.tr/",
        "https://www.btk.gov.tr/kurul-kararlari",
        "https://www.sayistay.gov.tr/KararlarDaire",
        "https://www.ihale.gov.tr/",
      ]);
      const hudoc = new URL(plan["kurul_hudoc_liste"]!);
      expect(hudoc.origin + hudoc.pathname).toBe("https://hudoc.echr.coe.int/app/query/results");
      expect(hudoc.searchParams.get("query")).toContain('respondent="TUR"');
      expect(hudoc.searchParams.get("query")).toContain('languageisocode="TUR"');
      expect(hudoc.searchParams.get("sort")).toBe("kpdate Descending");
      expect(hudoc.searchParams.get("length")).toBe("5");
      expect(cikti).not.toMatch(/gib\.gov\.tr|epdk|btk\.gov\.tr\/(?:api|_next)\//);
      expect(gelen).toEqual([]);
    });

    test("ayni_sitenin_eski_robots_hedefi_kullanilir_son_temastan_24_saat_gecmeden_gitmez", async () => {
      const { cikti } = await kume7("2026-12-26T09:51:05Z", "cepej", "sigortatahkim", "kdk");
      expect(cikti).toContain("0 site temiz, 0 site durdu, 3 site bekliyor");
      expect(gelen).toEqual([]);
      yanitlar = {
        kurul_coe_robots: ROBOTS_YOK,
        kurul_cepej_stat_liste: { govde: "<html>cepej</html>" },
        kurul_sigorta_tahkim_robots: ROBOTS_YOK,
        kurul_sigortatahkim_liste: { tur: "application/pdf", govde: "%PDF-1.7" },
      };
      const sonra = (await kume7(SIMDI, "cepej", "sigortatahkim")).cikti;
      expect(sonra).toContain("2 site temiz, 0 site durdu");
      expect(gelen).toEqual(["kurul_coe_robots", "kurul_cepej_stat_liste", "kurul_sigorta_tahkim_robots", "kurul_sigortatahkim_liste"]);
    });

    test("hudoc_json_yaniti_sayilir_btk_yasagi_yalniz_btk_yi_durdurur", async () => {
      yanitlar = {
        kurul_hudoc_robots: ROBOTS_YOK,
        kurul_hudoc_liste: { tur: "application/json", govde: '{"results":[{"columns":{"itemid":"001-1"}},{"columns":{"itemid":"001-2"}}]}' },
        kurul_btk_robots: robots("User-agent: *\nAllow: /\nDisallow: /kurul-kararlari\n"),
      };
      const { cikti } = await kume7(SIMDI, "hudoc", "btk");
      expect(gelen).toEqual(["kurul_hudoc_robots", "kurul_hudoc_liste", "kurul_btk_robots"]);
      expect(cikti).toMatch(/hudoc: TEMİZ.*liste: 2 bağlantı/);
      expect(cikti).toMatch(/btk: DURDU.*robots\.txt yasaklıyor/);
    });
  });

  describe("yeni-kaynaklar-8", () => {
    const kume8 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-8", "--simdi", simdi, ...siteler);
    const SIMDI = "2026-12-29T00:25:00Z";

    test("plan_adresleri_robots_once_btk_yasakli_yol_yok", async () => {
      const { cikti } = await kume8(SIMDI, "--kuru");
      expect(cikti).toContain("14 site, en çok 21 istek");
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan).toHaveLength(21);
      for (const { kimlik, url } of plan) {
        expect(hedefler[kimlik], kimlik).toMatchObject({ url: url.href, method: kimlik === "kurul_sayistay_ara_liste" ? "POST" : "GET" });
        if (url.host === "www.btk.gov.tr") expect(url.pathname).not.toMatch(/^\/(?:api|_next)\//);
      }
      const sorgu = (kimlik: string) => plan.find((p) => p.kimlik === kimlik)!.url.searchParams;
      expect(sorgu("kurul_hudoc_konu_liste").get("query")).toBe('contentsitename:ECHR AND "kişisel" AND "veri" AND (kpdate>="2020-01-01T00:00:00.0Z" AND kpdate<="2026-12-28T23:59:59.0Z") AND languageisocode="TUR"');
      expect(sorgu("kurul_hudoc_basvuru_liste").get("query")).toBe('contentsitename:ECHR AND appno="61496/08"');
      expect(sorgu("kurul_hudoc_basvuru_liste").get("length")).toBe("50");
      expect(sorgu("kurul_hudoc_kimlik_liste").get("query")).toBe('contentsitename:ECHR AND itemid="001-253561"');
      expect(sorgu("kurul_hudoc_yedek_liste").get("query")).toBe('contentsitename:ECHR AND "kişisel" AND "veri" AND (languageisocode="ENG" OR languageisocode="FRE")');
      expect(sorgu("kurul_hudoc_belge_liste").get("id")).toBe("001-253561");
      expect(gelen).toEqual([]);
    });

    test("saat_03_22_den_once_hicbiri_gitmez", async () => {
      expect((await kume8("2026-12-29T00:21:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 14 site bekliyor");
      expect(gelen).toEqual([]);
    });

    test("ayni_sitenin_robots_u_bir_kez_okunur_engel_sozu_gecen_karar_durdurmaz", async () => {
      yanitlar = {
        kurul_hudoc_robots: ROBOTS_YOK,
        kurul_hudoc_belge_liste: { govde: "<p>KORKMAZ: erişim engellendi</p>" },
        kurul_hudoc_basvuru_liste: { tur: "application/json", govde: '{"results":[{"columns":{"itemid":"001-1"}}]}' },
      };
      const { cikti } = await kume8(SIMDI, "hudoc_belge", "hudoc_basvuru");
      expect(gelen).toEqual(["kurul_hudoc_robots", "kurul_hudoc_belge_liste", "kurul_hudoc_basvuru_liste"]);
      expect(cikti).toContain("2 site temiz, 0 site durdu");
    });
  });

  describe("yeni-kaynaklar-9", () => {
    const kume9 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-9", "--simdi", simdi, ...siteler);
    const SIMDI = "2026-12-29T00:20:00Z";

    test("yalniz_bddk_robots_ve_uc_liste_03_20_den_once_gitmez", async () => {
      const { cikti } = await kume9(SIMDI, "--kuru");
      expect(cikti).toContain("3 site, en çok 4 istek");
      expect([...cikti.matchAll(/^ {2}kurul_[a-z0-9_]+: (https:\S+)$/gm)].map((m) => m[1])).toEqual(
        ["robots.txt", "Mevzuat/Liste/55", "Mevzuat/Liste/58", "Mevzuat/Liste/49"].map((y) => `https://www.bddk.org.tr/${y}`),
      );
      expect((await kume9("2026-12-29T00:19:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 3 site bekliyor");
      expect(gelen).toEqual([]);
    });

    test("robots_404_kural_yok_sayilir_robots_bir_kez_okunur", async () => {
      const karar = { govde: '<a href="/Mevzuat/DokumanGetir/1">k</a>' };
      yanitlar = { kurul_bddk_kopru_robots: ROBOTS_YOK, kurul_bddk_55_liste: karar, kurul_bddk_58_liste: karar, kurul_bddk_49_liste: karar };
      const { cikti } = await kume9(SIMDI, "hepsi");
      expect(gelen).toEqual(["kurul_bddk_kopru_robots", "kurul_bddk_55_liste", "kurul_bddk_58_liste", "kurul_bddk_49_liste"]);
      expect(cikti).toContain("3 site temiz, 0 site durdu");
    });

    test("kopru_yoksa_hak_harcanmaz", async () => {
      isci = () => ({ durum: 500, govde: { hata: "kopru_yok" } });
      expect(await kume9(SIMDI, "bddk_55")).toMatchObject({ kod: 1, cikti: expect.stringContaining("Worker reddetti (kopru_yok)") });
      expect(existsSync(join(dizin, "bddk_kopru_robots.gonderildi"))).toBe(false);
    });
  });

  describe("yeni-kaynaklar-10", () => {
    const kume10 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-10", "--simdi", simdi, ...siteler);

    test("plan_adresleri_bilinen_sitelerdedir_saat_04_30_dan_once_gitmez", async () => {
      const { cikti } = await kume10("2026-12-29T01:30:00Z", "--kuru");
      expect(cikti).toContain("18 site, en çok 21 istek");
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan).toHaveLength(21);
      for (const { kimlik, url } of plan) {
        expect(hedefler[kimlik], kimlik).toMatchObject({ url: url.href, method: /^kurul_sayistay_(?!robots)/.test(kimlik) ? "POST" : "GET" });
        expect(["www.sayistay.gov.tr", "www.tcmb.gov.tr", "www.btk.gov.tr"]).toContain(url.host);
        expect(url.pathname, kimlik).not.toMatch(/search\+results|^\/(?:api|_next)\//);
      }
      const form = (ad: string) => (hedefler[`kurul_sayistay_${ad}_liste`] as unknown as { govde: { form: Record<string, string> } }).govde.form;
      const fark = (ad: string) => Object.fromEntries(Object.entries(form(ad)).filter(([a, v]) => form("ara")[a] !== v));
      expect(fark("ilam")).toEqual({ "KararlarDaireAra.ILAMNO": "409", "KararlarDaireAra.WEBKARARMETNI": "" });
      expect(fark("kararno")).toEqual({ "columns[2][search][value]": "35815", "KararlarDaireAra.WEBKARARMETNI": "" });
      expect(fark("sayfa")).toEqual({ start: "10" });
      expect(fark("yil")).toEqual({ "KararlarDaireAra.KARARTRHBaslangic": "2024", "KararlarDaireAra.KARARTRHBitis": "2024", "KararlarDaireAra.WEBKARARMETNI": "" });
      expect((await kume10("2026-12-29T01:29:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 18 site bekliyor");
      expect(gelen).toEqual([]);
    });
  });

  describe("yeni-kaynaklar-11", () => {
    const kume11 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-11", "--simdi", simdi, ...siteler);
    const SIMDI = "2026-12-29T04:00:00Z";
    const YOLLAR = ["Liste/50", "Liste/51", "Liste/52", "Liste/54", "Liste/56", "Liste/63", "DokumanGetir/1351", "DokumanGetir/39", "DokumanGetir/1366"];

    test("yalniz_bddk_alti_liste_uc_belge_ve_arama_06_45_ten_once_gitmez", async () => {
      const { cikti } = await kume11(SIMDI, "--kuru");
      expect(cikti).toContain("10 site, en çok 11 istek");
      expect([...cikti.matchAll(/^ {2}kurul_[a-z0-9_]+: (https:\S+)$/gm)].map((m) => m[1])).toEqual(
        ["robots.txt", ...YOLLAR.map((y) => `Mevzuat/${y}`), "Home/Ara?metin=kredi%20kart%C4%B1"].map((y) => `https://www.bddk.org.tr/${y}`),
      );
      expect((await kume11("2026-12-29T03:44:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 10 site bekliyor");
      expect(gelen).toEqual([]);
    });

    test("belge_pdf_word_ya_da_sayfa_olarak_kabul_edilir", async () => {
      const liste = { govde: '<a href="/Mevzuat/DokumanGetir/1">k</a>' };
      yanitlar = {
        kurul_bddk_kopru_robots: ROBOTS_YOK,
        ...Object.fromEntries(["50", "51", "52", "54", "56", "63"].map((n) => [`kurul_bddk_${n}_liste`, liste])),
        kurul_bddk_karar_liste: { tur: "application/pdf", govde: "%PDF-1.7" },
        kurul_bddk_eski_liste: { tur: "application/msword", govde: "x" },
        kurul_bddk_taslak_liste: { tur: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", govde: "PK" },
        kurul_bddk_arama_liste: liste,
      };
      const { cikti } = await kume11(SIMDI, "hepsi");
      expect(cikti).toContain("10 site temiz, 0 site durdu");
      expect(gelen).toHaveLength(11);
    });
  });

  describe("yeni-kaynaklar-12", () => {
    const kume12 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-12", "--simdi", simdi, ...siteler);

    test("hudoc_ingilizce_yedek_sorgu_ve_iki_tbb_karari_07_50_den_once_gitmez", async () => {
      const { cikti } = await kume12("2026-12-29T04:50:00Z", "--kuru");
      expect(cikti).toContain("3 site, en çok 5 istek");
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan.map((p) => p.url.host + (p.url.pathname.startsWith("/app/") ? "/app" : p.url.pathname))).toEqual([
        "hudoc.echr.coe.int/robots.txt",
        "hudoc.echr.coe.int/app",
        "www.barobirlik.org.tr/robots.txt",
        "www.barobirlik.org.tr/disiplin-kararlari/169",
        "www.barobirlik.org.tr/disiplin-kararlari/233",
      ]);
      const sorgu = plan[1]!.url.searchParams;
      expect(sorgu.get("query")).toBe('contentsitename:ECHR AND "journalist" AND "Twitter" AND "Turkey" AND (languageisocode="ENG" OR languageisocode="FRE")');
      expect(sorgu.get("length")).toBe("20");
      expect((await kume12("2026-12-29T04:49:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 3 site bekliyor");
      expect(gelen).toEqual([]);
    });
  });

  describe("yeni-kaynaklar-13", () => {
    const kume13 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-13", "--simdi", simdi, ...siteler);

    test("uc_hudoc_sorgusu_basin_bulteni_dislanmis_08_51_den_once_gitmez", async () => {
      const { cikti } = await kume13("2026-12-29T05:51:00Z", "--kuru");
      expect(cikti).toContain("3 site, en çok 4 istek");
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan.map((p) => p.url.pathname)).toEqual(["/robots.txt", "/app/query/results", "/app/query/results", "/app/query/results"]);
      for (const { url } of plan) expect(url.host).toBe("hudoc.echr.coe.int");
      for (const { url } of plan.slice(1)) expect(url.searchParams.get("query")).toMatch(/^contentsitename:ECHR AND \(NOT \(doctype=PR OR doctype=HFCOMOLD OR doctype=HECOMOLD\)\) AND /);
      expect((await kume13("2026-12-29T05:50:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 3 site bekliyor");
      expect(gelen).toEqual([]);
    });
  });

  describe("yeni-kaynaklar-14", () => {
    const kume14 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-14", "--simdi", simdi, ...siteler);

    test("tufe_kumesi_once_robots_api_yok_tcmb_bir_saat_bekler", async () => {
      const { cikti } = await kume14("2026-12-29T07:35:59Z", "--kuru");
      expect(cikti).toContain("5 site, en çok 9 istek");
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan.map((p) => p.url.host + (p.url.pathname.startsWith("/wps/") ? "/wps" : p.url.pathname))).toEqual([
        "veriportali.tuik.gov.tr/robots.txt",
        "veriportali.tuik.gov.tr/tr/press/58299",
        "veriportali.tuik.gov.tr/tr",
        "data.tuik.gov.tr/robots.txt",
        "data.tuik.gov.tr/",
        "www.tuik.gov.tr/robots.txt",
        "www.tuik.gov.tr/",
        "www.tcmb.gov.tr/robots.txt",
        "www.tcmb.gov.tr/wps",
      ]);
      for (const { kimlik, url } of plan) {
        expect(hedefler[kimlik], kimlik).toMatchObject({ method: "GET", url: url.href });
        expect(url.pathname).not.toContain("/api/");
      }
      expect(cikti).toContain("tcmb_tufe (zamanı gelmedi: 2026-12-29T07:36:00.000Z sonrası)");
      expect(cikti).not.toMatch(/^tuik_[a-z]+ \(zamanı/m);
      expect(gelen).toEqual([]);
    });

    test("robots_yasaklarsa_tuik_sayfalari_istenmez", async () => {
      yanitlar = { kurul_tuik_robots: robots("User-agent: *\nDisallow: /\n") };
      const { cikti } = await kume14("2026-12-29T07:00:00Z", "tuik_bulten", "tuik_ana");
      expect(cikti).toContain("0 site temiz, 2 site durdu");
      expect(gelen).toEqual(["kurul_tuik_robots"]);
    });
  });

  describe("yeni-kaynaklar-15", () => {
    const kume15 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-15", "--simdi", simdi, ...siteler);
    const SIMDI = "2026-12-29T07:44:00Z";

    test("tuik_bulten_uclari_ve_yasal_uyari_10_44_ten_once_ve_ek_ust_bilgiyle_gitmez", async () => {
      const { cikti } = await kume15(SIMDI, "--kuru");
      expect(cikti).toContain("3 site, en çok 5 istek");
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan.map((p) => p.url.host + p.url.pathname)).toEqual([
        "veriportali.tuik.gov.tr/robots.txt",
        "veriportali.tuik.gov.tr/api/tr/press/58299",
        "veriportali.tuik.gov.tr/api/tr/press/latest",
        "www.tuik.gov.tr/robots.txt",
        "www.tuik.gov.tr/Kurumsal/Yasal_Uyari",
      ]);
      for (const { kimlik, url } of plan) {
        expect(hedefler[kimlik], kimlik).toMatchObject({ method: "GET", url: url.href });
        expect(hedefler[kimlik], kimlik).not.toHaveProperty("basliklar");
      }
      expect((await kume15("2026-12-29T07:43:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 3 site bekliyor");
      expect(gelen).toEqual([]);
    });

    test("json_beklenen_turdur_kurum_robots_404_kural_degildir", async () => {
      yanitlar = {
        kurul_tuik_robots: robots("User-agent: *\nAllow: /\n"),
        kurul_tuik_bulten_api_liste: { tur: "application/json", govde: '{"id":58299}' },
        kurul_tuik_son_api_liste: { tur: "application/json", govde: "[]" },
        kurul_tuik_kurum_robots: ROBOTS_YOK,
        kurul_tuik_yasal_liste: { govde: "<p>uyarı</p>" },
      };
      const { cikti } = await kume15(SIMDI, "hepsi");
      expect(cikti).toContain("3 site temiz, 0 site durdu");
      expect(gelen).toHaveLength(5);
    });
  });

  describe("yeni-kaynaklar-16", () => {
    const kume16 = (simdi: string, ...siteler: string[]) => calistir("--kume", "yeni-kaynaklar-16", "--simdi", simdi, ...siteler);
    const SIMDI = "2026-12-29T08:46:00Z";

    test("iki_betik_11_46_dan_once_gitmez_javascript_beklenen_turdur", async () => {
      const { cikti } = await kume16(SIMDI, "--kuru");
      const plan = [...cikti.matchAll(/^ {2}(kurul_[a-z0-9_]+): (https:\S+)$/gm)].map((m) => ({ kimlik: m[1]!, url: new URL(m[2]!) }));
      expect(plan.map((p) => p.url.host + p.url.pathname)).toEqual(["veriportali.tuik.gov.tr/robots.txt", "veriportali.tuik.gov.tr/assets/index-SETwwOjD.js", "veriportali.tuik.gov.tr/assets/toFullyQualifiedUrl-BPmCG_8O.js"]);
      for (const { kimlik } of plan) expect(hedefler[kimlik], kimlik).not.toHaveProperty("basliklar");
      expect((await kume16("2026-12-29T08:45:59Z", "hepsi")).cikti).toContain("0 site temiz, 0 site durdu, 2 site bekliyor");
      expect(gelen).toEqual([]);
      yanitlar = {
        kurul_tuik_robots: robots("User-agent: *\nAllow: /\n"),
        kurul_tuik_betik_liste: { tur: "text/javascript", govde: "export{}" },
        kurul_tuik_betik_adres_liste: { tur: "application/javascript", govde: "export{}" },
      };
      expect((await kume16(SIMDI, "hepsi")).cikti).toContain("2 site temiz, 0 site durdu");
      expect(gelen).toHaveLength(3);
    });
  });

  test("daha_once_gonderilen_robots_yanitsizsa_liste_gitmez", async () => {
    writeFileSync(join(dizin, "rtuk_robots.gonderildi"), "x"); // betik yanıtı yazamadan kesilmiş
    expect((await kume2("rtuk")).cikti).toMatch(/rtuk: DURDU.*robots yanıtı kaydedilmemiş/);
    expect(gelen).toEqual([]);
  });
});
