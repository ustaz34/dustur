// Aşama 0 sunucu-tarafı ölçüm Worker ucu testleri (Task 3): `src/olcum.ts` ve üretilen izin listesi.
//
// Uç düz Node'da çalışır: gerçek `fetch` yerine `vi.stubGlobal("fetch", …)` kullanılır ve hiçbir test
// gerçek bir siteye gitmez (varsayılan taklit çağrıldığında patlar). Workers havuzu Task 11'de eklenir.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import hedeflerJson from "../src/uretilen/olcum-hedefleri.json";
import { CAPTCHA_ISARETLERI, GOVDE_SINIRI_BAYT, HOST_ARALIGI_MS, POLITIKA_METIN_KARAKTER, htmlMetni, olcumIstegi as olcumIstegiHam, type OlcumBagimliligi, type OlcumOrtami } from "../src/olcum";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..");
const KOK = join(GATEWAY, "..");
const BETIK = join(GATEWAY, "scripts", "olcum-hedefleri.mjs");
const URETILEN = join(GATEWAY, "src", "uretilen", "olcum-hedefleri.json");
const HEDEFLER_YAML = join(KOK, "tools", "olcum", "hedefler.yaml");

type Json = any;
const HEDEFLER: Record<string, Json> = (hedeflerJson as Json).hedefler;

const AC: OlcumOrtami = { OLCUM_ACIK: "1", OLCUM_UA_ILETISIM: "ornek@ornek.test" };
const CUMHURBASKANLIGI_ACIK: OlcumOrtami = { ...AC, OLCUM_CUMHURBASKANLIGI: "1" };

const istek = (govde: unknown, init: RequestInit = {}, yol = "/__olcum") =>
  new Request(`https://olcum.test${yol}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof govde === "string" ? govde : JSON.stringify(govde),
    ...init,
  });

// Her çağrı taze hız sınırı durumu ve her okumada 10 sn ilerleyen saat alır: host hız sınırı testleri dışında
// ardışık istekler birbirini engellemez. Hız sınırı testleri `olcumIstegiHam`'a kendi durumunu ve saatini verir.
const olcumIstegi = (istek: Request, ortam: OlcumOrtami): Promise<Response> => {
  let t = 0;
  return olcumIstegiHam(istek, ortam, { saat: () => (t += 10_000), sonIstek: new Map() });
};

const yanitiOku = async (y: Response): Promise<Json> => JSON.parse(await y.text());

let fetchTaklit: ReturnType<typeof vi.fn>;
const taklitYanit = (govde: ConstructorParameters<typeof Response>[0] = "merhaba", init: ResponseInit = {}) =>
  fetchTaklit.mockImplementation(async () => new Response(govde, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init }));

beforeEach(() => {
  fetchTaklit = vi.fn(() => {
    throw new Error("testte gerçek ağ erişimi denendi");
  });
  vi.stubGlobal("fetch", fetchTaklit);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("bayrak ve yönlendirme", () => {
  test("test_bayrak_kapaliyken_404", async () => {
    for (const ortam of [{}, { OLCUM_ACIK: "0" }, { OLCUM_ACIK: "true" }, { OLCUM_ACIK: "" }, { OLCUM_ACIK: "1 " }] as OlcumOrtami[]) {
      const y = await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), ortam);
      expect(y.status, JSON.stringify(ortam)).toBe(404);
      expect(await yanitiOku(y)).toEqual({ hata: "bulunamadi" });
    }
    // bayrak kapalıyken yöntem ve yol da ayrım yaptırmaz (ucun varlığı sızdırılmaz)
    expect((await olcumIstegi(new Request("https://olcum.test/__olcum"), {})).status).toBe(404);
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("bayrak_acikken_yanlis_yol_404_yanlis_yontem_405", async () => {
    expect((await olcumIstegi(istek({}, {}, "/baska"), AC)).status).toBe(404);
    expect((await olcumIstegi(istek({}, {}, "/__olcum/"), AC)).status).toBe(404);
    const get = await olcumIstegi(new Request("https://olcum.test/__olcum"), AC);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("gecersiz_govde_400", async () => {
    for (const govde of ["{bozuk", "null", "[]", "42", {}, { hedef_kimligi: 7 }, { hedef_kimligi: "" }]) {
      const y = await olcumIstegi(istek(govde), AC);
      expect(y.status, JSON.stringify(govde)).toBe(400);
    }
    expect(fetchTaklit).not.toHaveBeenCalled();
  });
});

describe("politika metni (Task 12)", () => {
  const sor = async (kimlik: string) => yanitiOku(await olcumIstegi(istek({ hedef_kimligi: kimlik }), CUMHURBASKANLIGI_ACIK));
  const metin = (govde: string, tur = "text/plain; charset=utf-8") => taklitYanit(govde, { headers: { "content-type": tur } });

  test("politika_hedefi_robots_metnini_doner_ve_yedi_alan", async () => {
    metin("User-agent: Googlebot\nNoindex:\n");
    const veri = await sor("politika_resmi_gazete_robots");
    expect(Object.keys(veri).sort()).toEqual(["captcha_isaretleri", "govde_kesildi", "govde_metni", "hata", "http_kodu", "icerik_turu", "sure_ms"]);
    expect(veri).toMatchObject({ http_kodu: 200, icerik_turu: "text/plain", govde_metni: "User-agent: Googlebot\nNoindex:\n", govde_kesildi: false, hata: null });
  });

  test("politika_olmayan_hedefte_icerik_donmez", async () => {
    metin("gizli içerik şğı");
    for (const kimlik of ["seddk_ana", "rg_fihrist", "bedesten_ictihat_ara"]) {
      const veri = await sor(kimlik);
      expect(Object.keys(veri).sort(), kimlik).toEqual(["captcha_isaretleri", "hata", "http_kodu", "icerik_turu", "sure_ms"]);
      expect(JSON.stringify(veri), kimlik).not.toContain("gizli");
    }
  });

  test("html_gizlilik_sayfasi_etiket_script_stil_yorum_atilir_turkce_korunur", async () => {
    metin(
      '<!doctype html><html><head><title>Gizlilik</title><style>.a{color:red}</style><script>var x="<p>sahte</p>";</script></head>' +
        "<body><!-- gizli yorum --><h1>Gizlilik Politikası</h1><p>İletişim &amp; veri&nbsp;sorumlusu: Cumhurbaşkanlığı</p><script>alert(1)</script><noscript>js kapalı</noscript><p>Çerezler</p></body></html>",
      "text/html; charset=utf-8",
    );
    const veri = await sor("politika_mevzuat_gov_gizlilik");
    expect(veri.govde_metni).toBe("Gizlilik\nGizlilik Politikası\nİletişim & veri sorumlusu: Cumhurbaşkanlığı\nÇerezler");
    expect(veri.govde_metni).not.toMatch(/sahte|alert|color|gizli yorum|js kapalı/);
  });

  test("turkce_buyuk_I_noktali_dizinleri_kaydirmaz", () => {
    // `İ` küçük harfe çevrilince iki kod birimi olur; ASCII-yalnız küçültme dizinleri korumalı.
    expect(htmlMetni("<p>İİİİİ</p><SCRIPT>kotu()</SCRIPT><p>sonra</p>")).toBe("İİİİİ\nsonra");
  });

  test("varlik_cozumu_tek_seferliktir_amp_lt_iki_kez_cozulmez", () => {
    expect(htmlMetni("<p>&amp;lt;b&amp;gt; &lt;i&gt; &quot;x&quot; &#39;y&#39;</p>")).toBe("&lt;b&gt; <i> \"x\" 'y'");
  });

  test("kapanmayan_script_ve_etiket_sonsuz_donguye_girmez_oncesi_korunur", () => {
    expect(htmlMetni("<p>önce</p><script>var a = 1;")).toBe("önce");
    expect(htmlMetni("<p>önce</p><p kapanmayan")).toBe("önce");
    expect(htmlMetni("<p>önce</p><!-- kapanmayan yorum")).toBe("önce");
  });

  test("windows_1254_ust_bilgiden_cozulur", async () => {
    // ş=FE ı=FD ğ=F0 İ=DD (windows-1254)
    const bayt = new Uint8Array([0xdd, 0x6c, 0x65, 0x74, 0x69, 0xfe, 0x69, 0x6d, 0x20, 0xfd, 0xf0]);
    fetchTaklit.mockImplementation(async () => new Response(bayt, { status: 200, headers: { "content-type": "text/plain; charset=windows-1254" } }));
    expect((await sor("politika_aym_kvkk")).govde_metni).toBe("İletişim ığ");
  });

  test("metin_olmayan_icerik_turunde_null", async () => {
    taklitYanit("%PDF-1.7 ...", { headers: { "content-type": "application/pdf" } });
    const veri = await sor("politika_aym_kvkk");
    expect(veri).toMatchObject({ http_kodu: 200, icerik_turu: "application/pdf", govde_metni: null, govde_kesildi: false });
  });

  test("uzun_metin_sinira_kesilir_ve_kesildi_isaretlenir", async () => {
    metin("a".repeat(POLITIKA_METIN_KARAKTER + 500));
    const veri = await sor("politika_bedesten_robots");
    expect(veri.govde_metni).toHaveLength(POLITIKA_METIN_KARAKTER);
    expect(veri.govde_kesildi).toBe(true);
  });

  test("hata_yanitinin_metni_de_doner_404_ve_captcha_isareti_yine_taranir", async () => {
    taklitYanit("<html><body>Bulunamadı <div class='g-recaptcha'></div></body></html>", { status: 404, headers: { "content-type": "text/html" } });
    const veri = await sor("politika_bedesten_robots");
    expect(veri).toMatchObject({ http_kodu: 404, govde_metni: "Bulunamadı", captcha_isaretleri: ["g-recaptcha"] });
  });
});

describe("izin listesi", () => {
  test("test_izin_listesi_disi_kimlik_403", async () => {
    const kimlikler = ["yok_boyle_hedef", "https://ornek.test/", "../seddk_ana", "constructor", "__proto__", "toString", "hasOwnProperty", "SEDDK_ANA"];
    for (const hedef_kimligi of kimlikler) {
      const y = await olcumIstegi(istek({ hedef_kimligi }), AC);
      expect(y.status, hedef_kimligi).toBe(403);
      expect(await yanitiOku(y)).toEqual({ hata: "izin_listesi_disi" });
    }
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("izinli_kimlik_listedeki_istegi_gonderir_ve_yalniz_besi_alani_doner", async () => {
    taklitYanit("<html>Türkçe şğı</html>");
    const y = await olcumIstegi(istek({ hedef_kimligi: "bedesten_ictihat_ara" }), AC);
    expect(y.status).toBe(200);
    expect(y.headers.get("cache-control")).toBe("no-store");
    const veri = await yanitiOku(y);
    expect(Object.keys(veri).sort()).toEqual(["captcha_isaretleri", "hata", "http_kodu", "icerik_turu", "sure_ms"]);
    expect(veri).toMatchObject({ http_kodu: 200, icerik_turu: "text/html", captcha_isaretleri: [], hata: null });
    expect(typeof veri.sure_ms).toBe("number");
    expect(JSON.stringify(veri)).not.toContain("Türkçe"); // kaynağın içeriği asla dönmez

    expect(fetchTaklit).toHaveBeenCalledTimes(1);
    const [url, init] = fetchTaklit.mock.calls[0] as [string, RequestInit];
    const hedef = HEDEFLER["bedesten_ictihat_ara"];
    expect(url).toBe(hedef.url);
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify(hedef.govde)); // gövde listedeki gibi, UTF-8 metin
    expect(init.redirect).toBe("manual"); // yönlendirme izlenmez
    const basliklar = Object.fromEntries(Object.entries(init.headers as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    expect(basliklar["user-agent"]).toBe("loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)");
    expect(basliklar["content-type"]).toBe("application/json");
    for (const yasak of ["cookie", "origin", "authorization", "referer"]) expect(basliklar).not.toHaveProperty(yasak);
  });

  test("get_hedefi_govdesiz_gonderilir", async () => {
    taklitYanit("{}", { headers: { "content-type": "application/json" } });
    await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), AC);
    const [url, init] = fetchTaklit.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://www.seddk.gov.tr/");
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
  });

  test("politika_hedefleri_tek_govdesiz_get_atar_cumhurbaskanligi_bayragi_ister", async () => {
    const kimlikler = Object.keys(HEDEFLER).filter((k) => k.startsWith("politika_"));
    expect(kimlikler.length).toBeGreaterThanOrEqual(12); // bedesten 3, aym 3, mevzuat_gov 3, resmi_gazete 3
    for (const kimlik of kimlikler) {
      const hedef = HEDEFLER[kimlik];
      expect(hedef.method, kimlik).toBe("GET");
      expect(hedef.govde, kimlik).toBeUndefined();
      expect(hedef.url, kimlik).not.toContain("{{");
      fetchTaklit.mockClear();
      taklitYanit("User-agent: *\nDisallow:\n", { headers: { "content-type": "text/plain" } });
      if (hedef.kova === "cumhurbaskanligi") {
        const kapali = await olcumIstegi(istek({ hedef_kimligi: kimlik }), AC);
        expect(kapali.status, kimlik).toBe(403);
        expect(await yanitiOku(kapali)).toEqual({ hata: "kova_kapali" });
        expect(fetchTaklit, kimlik).not.toHaveBeenCalled();
      }
      const y = await olcumIstegi(istek({ hedef_kimligi: kimlik }), CUMHURBASKANLIGI_ACIK);
      expect(y.status, kimlik).toBe(200);
      expect(fetchTaklit, kimlik).toHaveBeenCalledTimes(1); // URL başına tek istek
      const [url, init] = fetchTaklit.mock.calls[0] as [string, RequestInit];
      expect(url, kimlik).toBe(hedef.url);
      expect(init.method, kimlik).toBe("GET");
      expect(init.body, kimlik).toBeUndefined();
      expect(init.redirect, kimlik).toBe("manual");
    }
  });

  test("istek_govdesindeki_fazladan_alanlar_hedefi_degistiremez", async () => {
    taklitYanit();
    await olcumIstegi(istek({ hedef_kimligi: "seddk_ana", url: "https://kotu.test/", method: "POST", govde: { x: 1 }, basliklar: { cookie: "a=b" } }), AC);
    const [url, init] = fetchTaklit.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://www.seddk.gov.tr/");
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
  });

  test("ua_iletisimi_yoksa_istek_atilmaz", async () => {
    for (const ortam of [{ OLCUM_ACIK: "1" }, { OLCUM_ACIK: "1", OLCUM_UA_ILETISIM: "  " }] as OlcumOrtami[]) {
      const y = await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), ortam);
      expect(y.status).toBe(500);
      expect((await yanitiOku(y)).hata).toContain("OLCUM_UA_ILETISIM");
    }
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("ua_iletisimi_parantez_ve_satir_sonu_icermez_python_ile_ayni", async () => {
    for (const iletisim of ["a(b@ornek.test", "a)b@ornek.test", "(a@ornek.test)", "a@ornek.test\r\nX-Enjekte: 1", "a@ornek\ntest", "a\rb"]) {
      const y = await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), { OLCUM_ACIK: "1", OLCUM_UA_ILETISIM: iletisim });
      expect(y.status, JSON.stringify(iletisim)).toBe(500);
      expect((await yanitiOku(y)).hata).toContain("parantez ya da satır sonu");
    }
    expect(fetchTaklit).not.toHaveBeenCalled();
    // kenardaki boşluk/satır sonu kırpılır (Python'daki strip gibi); geçerli adres çalışır
    taklitYanit();
    const y = await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), { OLCUM_ACIK: "1", OLCUM_UA_ILETISIM: " a@ornek.test\n" });
    expect(y.status).toBe(200);
    const init = fetchTaklit.mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>)["user-agent"]).toBe("loop-hukuk-altyapi/0.1.0 (+a@ornek.test)");
  });
});

describe("host hız sınırı", () => {
  const T0 = 1_000_000;
  const kur = () => {
    const durum = { t: T0 };
    const bagimlilik: OlcumBagimliligi = { saat: () => durum.t, sonIstek: new Map() };
    const al = (hedef_kimligi: string, ortam: OlcumOrtami = AC) => olcumIstegiHam(istek({ hedef_kimligi }), ortam, bagimlilik);
    return { durum, bagimlilik, al };
  };

  test("test_host_basina_3500ms_429_bekle_ms_ve_istek_atilmaz", async () => {
    taklitYanit();
    const { durum, al } = kur();
    expect(HOST_ARALIGI_MS).toBe(3500);

    expect((await al("seddk_ana")).status).toBe(200);
    durum.t = T0 + 1000;
    const y = await al("seddk_ana");
    expect(y.status).toBe(429);
    expect(await yanitiOku(y)).toEqual({ hata: "hiz_siniri", bekle_ms: 2500 });
    expect(fetchTaklit).toHaveBeenCalledTimes(1); // reddedilen istek kaynağa gitmedi

    durum.t = T0 + 3499;
    expect((await al("seddk_ana")).status).toBe(429);
    expect(fetchTaklit).toHaveBeenCalledTimes(1);

    // reddedilen istekler beklemeyi uzatmadı: 3500 ms dolunca geçer
    durum.t = T0 + 3500;
    expect((await al("seddk_ana")).status).toBe(200);
    expect(fetchTaklit).toHaveBeenCalledTimes(2);
  });

  test("ayni_host_farkli_hedefler_ayni_siniri_paylasir_farkli_host_etkilenmez", async () => {
    taklitYanit();
    const { durum, al } = kur();
    expect((await al("bedesten_mevzuat_turleri")).status).toBe(200);
    durum.t = T0 + 10;
    expect((await al("bedesten_mevzuat_madde_agaci")).status).toBe(429); // aynı host: bedesten.adalet.gov.tr
    expect((await al("yargitay_daireler")).status).toBe(200); // başka host
    expect(fetchTaklit).toHaveBeenCalledTimes(2);
  });

  test("bekleme_istegin_bitisinden_sayilir", async () => {
    const { durum, al } = kur();
    fetchTaklit.mockImplementation(async () => {
      durum.t += 2000; // kaynak 2 sn yanıtladı
      return new Response("ok", { status: 200 });
    });
    expect((await al("seddk_ana")).status).toBe(200); // başlangıç T0, bitiş T0+2000
    durum.t = T0 + 2000 + 1000;
    const y = await al("seddk_ana");
    expect(y.status).toBe(429);
    expect((await yanitiOku(y)).bekle_ms).toBe(2500);
  });

  test("gecersiz_ve_yetkisiz_istekler_hiz_sinirini_tuketmez", async () => {
    taklitYanit();
    const { al } = kur();
    expect((await al("yok_boyle_hedef")).status).toBe(403);
    expect((await al("rg_fihrist")).status).toBe(403); // cumhurbaskanligi kapalı
    expect((await olcumIstegiHam(istek({ hedef_kimligi: "yargitay_karar" }), AC, kur().bagimlilik)).status).toBe(422);
    expect((await al("seddk_ana")).status).toBe(200); // aynı saatte, hâlâ ilk istek
  });

  test("varsayilan_bagimlilik_isolate_genelinde_tek_durum_kullanir", async () => {
    taklitYanit();
    // VARSAYILAN_BAGIMLILIK ile art arda iki istek: ikincisi 429 (gerçek saat, ms'lik fark)
    const bir = await olcumIstegiHam(istek({ hedef_kimligi: "aym_ara" }), AC);
    const iki = await olcumIstegiHam(istek({ hedef_kimligi: "aym_ara" }), AC);
    expect(bir.status).toBe(200);
    expect(iki.status).toBe(429);
    expect(fetchTaklit).toHaveBeenCalledTimes(1);
  });
});

describe("jetonlu form (GET → çerez ve jetonla POST)", () => {
  const SAYFA = '<form><input name="__RequestVerificationToken" type="hidden" value="JETON-1" /></form>';
  const HAMLI: OlcumOrtami = { ...AC, OLCUM_HAM: "1" };
  const kimlik = "kurul_sayistay_ara_liste";
  let beklemeler: number[];
  const gonder = () => olcumIstegiHam(istek({ hedef_kimligi: kimlik }), HAMLI, { saat: () => 0, sonIstek: new Map(), uyku: async (ms) => void beklemeler.push(ms) });
  /** İlk çağrı çıkış izidir, sonra sırayla verilen yanıtlar. */
  const sirayla = (...yanitlar: Response[]) =>
    fetchTaklit.mockImplementation(async (url: string) => (url.includes("cdn-cgi/trace") ? new Response("ip=2a06:98c0:3600::103\n") : yanitlar.shift()!));
  const sayfa = (govde: string, status = 200) =>
    new Response(govde, { status, headers: [["content-type", "text/html"], ["set-cookie", "a=1; path=/; HttpOnly"], ["set-cookie", "b=2; secure"]] });
  beforeEach(() => {
    beklemeler = [];
  });

  test("once_sayfa_sonra_jeton_ve_cerezle_post_arada_alti_saniye", async () => {
    sirayla(sayfa(SAYFA), new Response('{"data":[]}', { headers: { "content-type": "application/json" } }));
    const sonuc = (await (await gonder()).json()) as Json;
    expect(sonuc).toMatchObject({ http_kodu: 200, icerik_turu: "application/json", hata: null });
    expect(beklemeler).toEqual([6000]);
    const cagrilar = fetchTaklit.mock.calls.slice(1) as [string, RequestInit][];
    expect(cagrilar.map(([url, i]) => [url, i.method, i.redirect])).toEqual([
      ["https://www.sayistay.gov.tr/KararlarDaire", "GET", "manual"],
      ["https://www.sayistay.gov.tr/KararlarDaire/DataTablesList", "POST", "manual"],
    ]);
    const basliklar = cagrilar[1]![1].headers as Record<string, string>;
    expect(basliklar["cookie"]).toBe("a=1; b=2");
    expect(basliklar["user-agent"]).toBe((cagrilar[0]![1].headers as Record<string, string>)["user-agent"]);
    const form = new URLSearchParams(cagrilar[1]![1].body as string);
    expect(form.get("__RequestVerificationToken")).toBe("JETON-1");
    expect(form.get("KararlarDaireAra.WEBKARARMETNI")).toBe("ek ders");
    expect(form.get("length")).toBe("10");
    expect(form.has("jeton_sayfasi")).toBe(false);
    expect(JSON.stringify(sonuc)).not.toContain("a=1");
  });

  test.each<[string, Response, Json]>([
    ["418", sayfa("engel", 418), { http_kodu: 418, hata: null }],
    ["insan doğrulaması", sayfa(SAYFA + '<div class="g-recaptcha"></div>'), { http_kodu: 200, captcha_isaretleri: ["g-recaptcha"] }],
    ["jetonsuz sayfa", sayfa("<html></html>"), { hata: "jeton_bulunamadi" }],
  ])("sayfada_%s_varsa_post_gitmez", async (_ad, ilk, beklenen) => {
    sirayla(ilk);
    expect(await (await gonder()).json()).toMatchObject(beklenen);
    expect(fetchTaklit).toHaveBeenCalledTimes(2); // iz + GET
    expect(beklemeler).toEqual([]);
  });
});

describe("köprülü hedef (yol: kopru)", () => {
  const IZ = "https://www.cloudflare.com/cdn-cgi/trace";
  const HAMLI: OlcumOrtami = { ...AC, OLCUM_HAM: "1" };
  const kimlik = "kurul_bddk_55_liste";
  const gonder = (ortam: OlcumOrtami) => olcumIstegiHam(istek({ hedef_kimligi: kimlik }), ortam, { saat: () => 0, sonIstek: new Map() });
  const kopru = (durum: number, zarf: unknown) => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(zarf), { status: durum }));
    return { fetch };
  };
  const izYaniti = () => fetchTaklit.mockImplementation(async () => new Response("ip=2a06:98c0:3600::103\n"));

  test("istek_kopruden_gider_duz_fetch_yalniz_cikis_izini_alir", async () => {
    izYaniti();
    const govde = "<a>karar</a>";
    const baglama = kopru(200, { durum: 200, basliklar: { "content-type": "text/html; charset=utf-8" }, govde: btoa(govde), govde_bayt: govde.length });
    const sonuc = (await (await gonder({ ...HAMLI, TLS_KOPRUSU: baglama })).json()) as Json;
    expect(sonuc).toMatchObject({ http_kodu: 200, icerik_turu: "text/html", hata: null, ham: { govde_b64: btoa(govde) } });
    expect(fetchTaklit.mock.calls.map((c) => c[0])).toEqual([IZ]);
    expect(baglama.fetch).toHaveBeenCalledTimes(1);
    const girdi = JSON.parse(baglama.fetch.mock.calls[0]![1]!.body as string) as Json;
    expect(girdi.url).toBe("https://www.bddk.org.tr/Mevzuat/Liste/55");
    expect(girdi.ua).toMatch(/^loop-hukuk-altyapi\//);
  });

  test("baglama_yoksa_kopru_yok_ve_duz_fetch_e_dusulmez", async () => {
    izYaniti();
    const yanit = await gonder(HAMLI);
    expect(yanit.status).toBe(500);
    expect(await yanit.json()).toEqual({ hata: "kopru_yok" });
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("koprunun_hata_kodu_gorunur", async () => {
    izYaniti();
    const sonuc = (await (await gonder({ ...HAMLI, TLS_KOPRUSU: kopru(502, { hata: "izinsiz_adres" }) })).json()) as Json;
    expect(sonuc.http_kodu).toBeNull();
    expect(sonuc.hata).toContain("izinsiz_adres");
    expect(fetchTaklit.mock.calls.map((c) => c[0])).toEqual([IZ]);
  });

  test("yalniz_bddk_hedefleri_kopruludur_ve_servis_bagi_yapilandirmadadir", () => {
    const koprulu = Object.values(HEDEFLER).filter((h: Json) => h.yol !== undefined) as Json[];
    expect(koprulu.map((h) => h.kimlik)).toEqual(
      ["kopru_robots", "55_liste", "58_liste", "49_liste", ...["50", "51", "52", "54", "56", "63", "karar", "eski", "taslak", "arama"].map((a) => `${a}_liste`)].map((a) => `kurul_bddk_${a}`),
    );
    for (const h of koprulu) expect([h.yol, h.method, new URL(h.url).host], h.kimlik).toEqual(["kopru", "GET", "www.bddk.org.tr"]);
  });
});

describe("wrangler.olcum.jsonc", () => {
  test("yayimlanmaz_ve_varsayilan_kapali", () => {
    const metin = readFileSync(join(GATEWAY, "wrangler.olcum.jsonc"), "utf-8");
    const ayar: Json = JSON.parse(metin.split("\n").filter((satir) => !satir.trim().startsWith("//")).join("\n"));
    expect(ayar.name).toBe("hukuk-olcum");
    expect(ayar.main).toBe("src/olcum-giris.ts");
    expect(ayar.workers_dev).toBe(false);
    expect(ayar.preview_urls).toBe(false);
    expect(ayar.vars).toEqual({ OLCUM_ACIK: "0" }); // bayrak yalnız komut satırından (--var) açılır
    expect(ayar.routes).toBeUndefined();
    expect(ayar.services).toEqual([{ binding: "TLS_KOPRUSU", service: "ustaz-hukuk-tls-koprusu" }]);
  });
});

describe("cumhurbaskanligi kovası", () => {
  const KIMLIKLER = ["rg_fihrist", "mevzuat_gov_ara", "kaysis_ana"];

  test("varsayilan_kapali_403_ve_istek_atilmaz", async () => {
    for (const hedef_kimligi of KIMLIKLER) {
      const y = await olcumIstegi(istek({ hedef_kimligi }), AC);
      expect(y.status, hedef_kimligi).toBe(403);
      expect(await yanitiOku(y)).toEqual({ hata: "kova_kapali" });
    }
    expect((await olcumIstegi(istek({ hedef_kimligi: "rg_fihrist" }), { ...AC, OLCUM_CUMHURBASKANLIGI: "evet" })).status).toBe(403);
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("acikca_acilinca_calisir", async () => {
    taklitYanit();
    const y = await olcumIstegi(istek({ hedef_kimligi: "rg_fihrist" }), CUMHURBASKANLIGI_ACIK);
    expect(y.status).toBe(200);
    expect(fetchTaklit).toHaveBeenCalledTimes(1);
  });
});

describe("parametreler", () => {
  test("eksik_parametre_422_ve_istek_atilmaz", async () => {
    const y = await olcumIstegi(istek({ hedef_kimligi: "yargitay_karar" }), AC);
    expect(y.status).toBe(422);
    expect(await yanitiOku(y)).toEqual({ hata: "parametre_eksik:karar_uuid" });
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("gecerli_parametre_yola_ve_govdeye_konur", async () => {
    taklitYanit();
    await olcumIstegi(istek({ hedef_kimligi: "yargitay_karar", parametreler: { karar_uuid: "abc-123" } }), AC);
    expect((fetchTaklit.mock.calls[0] as [string])[0]).toBe("https://karararama-services.yargitay.gov.tr/api/kararlar/karar/abc-123");

    await olcumIstegi(istek({ hedef_kimligi: "bedesten_ictihat_belge", parametreler: { belge_id: "9876" } }), AC);
    const init = fetchTaklit.mock.calls[1]![1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ data: { documentId: "9876" }, applicationName: "UyapMevzuat" });
  });

  test("gecersiz_parametre_400", async () => {
    const kotuler: unknown[] = ["../x", "..", "a/b", "a b", "", "-x", "x".repeat(101), 7, null, { ic: "x" }];
    for (const deger of kotuler) {
      const y = await olcumIstegi(istek({ hedef_kimligi: "yargitay_karar", parametreler: { karar_uuid: deger } }), AC);
      expect(y.status, JSON.stringify(deger)).toBe(400);
    }
    for (const parametreler of [[], "x", 5, { Karar_uuid: "1" }]) {
      const y = await olcumIstegi(istek({ hedef_kimligi: "yargitay_karar", parametreler }), AC);
      expect(y.status, JSON.stringify(parametreler)).toBe(400);
    }
    expect(fetchTaklit).not.toHaveBeenCalled();
  });
});

describe("ölçüm sonucu", () => {
  test("captcha_isareti_ve_baslik_yakalanir", async () => {
    taklitYanit('<div class="g-recaptcha" data-sitekey="6Lc-ornek"></div>', { status: 418, headers: { "content-type": "text/html", "X-Captcha-Verified": "false" } });
    const veri = await yanitiOku(await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), AC));
    expect(veri.http_kodu).toBe(418);
    expect(veri.captcha_isaretleri).toEqual(["data-sitekey", "g-recaptcha", "header:x-captcha-verified"]);
  });

  test("yonlendirme_olduğu_gibi_raporlanir", async () => {
    taklitYanit(null, { status: 302, headers: { location: "https://baska.test/" } });
    const veri = await yanitiOku(await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), AC));
    expect(veri).toMatchObject({ http_kodu: 302, icerik_turu: null, hata: null });
    expect(fetchTaklit).toHaveBeenCalledTimes(1); // Location'a gidilmedi
  });

  test("ag_hatasi_sonuc_satiridir_http_200", async () => {
    fetchTaklit.mockImplementation(async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("reset"), { code: "ECONNRESET" }) });
    });
    const y = await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), AC);
    expect(y.status).toBe(200);
    const veri = await yanitiOku(y);
    expect(veri.http_kodu).toBeNull();
    expect(veri.hata).toContain("TypeError");
    expect(veri.hata).toContain("ECONNRESET");
    expect(veri.captcha_isaretleri).toEqual([]);
  });

  test("govde_sinirlanir_sinirdan_sonraki_isaret_aranmaz", async () => {
    const dolgu = "a".repeat(GOVDE_SINIRI_BAYT + 1000);
    taklitYanit(`${dolgu}data-sitekey`);
    const veri = await yanitiOku(await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), AC));
    expect(veri.http_kodu).toBe(200);
    expect(veri.captcha_isaretleri).toEqual([]);

    taklitYanit(`data-sitekey${dolgu}`);
    expect((await yanitiOku(await olcumIstegi(istek({ hedef_kimligi: "seddk_ana" }), AC))).captcha_isaretleri).toEqual(["data-sitekey"]);
  });

  test("captcha_isaretleri_probe_ile_ayni_liste", () => {
    // Python tarafı (adapters-tr/tests/test_probe.py) bu dizinin kaynağını probe.CAPTCHA_ISARETLERI ile karşılaştırır.
    expect([...CAPTCHA_ISARETLERI]).toEqual(["displaycaptcha", "recaptchatimeout", "data-sitekey", "cf-turnstile", "g-recaptcha", "recaptcha/api", "grecaptcha"]);
  });
});

// Alt süreç testleri: her test `node scripts/olcum-hedefleri.mjs`ı 2–10 kez SENKRON başlatır (spawnSync). Boştaki makinede bir süreç ~0,1 sn, en uzun test ~1,3 sn sürer;
// ağır makine yükünde (başka vitest/derleme koşuları) süreç başlatma onlarca kat yavaşlar ve varsayılan 5 sn aşılır. Süre sınırı yük payıdır, sürecin
// kendisi `spawnSync` `timeout`u ile ayrıca sınırlıdır (takılan süreç testi sonsuza dek bekletmez).
const ALT_SUREC_TEST_ZAMAN_ASIMI_MS = 300_000;
const ALT_SUREC_ZAMAN_ASIMI_MS = 50_000;

describe("üretilen izin listesi", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
  const gecici: string[] = [];
  const geciciDizin = (): string => {
    const dizin = mkdtempSync(join(tmpdir(), "olcum-hedefleri-"));
    gecici.push(dizin);
    return dizin;
  };
  afterAll(() => {
    for (const dizin of gecici) rmSync(dizin, { recursive: true, force: true });
  });
  const calistir = (...argumanlar: string[]) => spawnSync(process.execPath, [BETIK, ...argumanlar], { cwd: GATEWAY, encoding: "utf-8", timeout: ALT_SUREC_ZAMAN_ASIMI_MS });
  const oku = (yol: string): string => readFileSync(yol, "utf-8").replace(/\r\n/g, "\n");

  test("test_uretilen_izin_listesi_guncel", () => {
    const sonuc = calistir("--kontrol");
    expect(sonuc.stderr).toBe("");
    expect(sonuc.status).toBe(0);
    const taze = join(geciciDizin(), "taze.json");
    expect(calistir("--cikti", taze).status).toBe(0);
    expect(oku(taze)).toBe(oku(URETILEN));
  });

  test("uretim_belirli_lf_ve_turkce_karakterler_kacissiz", () => {
    const dizin = geciciDizin();
    const bir = join(dizin, "bir.json");
    const iki = join(dizin, "iki.json");
    expect(calistir("--cikti", bir).status).toBe(0);
    expect(calistir("--cikti", iki).status).toBe(0);
    expect(readFileSync(bir).equals(readFileSync(iki))).toBe(true);
    const metin = readFileSync(bir, "utf-8");
    expect(metin).not.toContain("\r");
    expect(metin.endsWith("}\n") && !metin.endsWith("\n\n")).toBe(true);
    expect(metin.startsWith("\uFEFF")).toBe(false);
    // gövde anahtar sırası yaml'daki gibi kalır: Worker ve probe aynı baytları gönderir
    expect(JSON.stringify(HEDEFLER["bedesten_ictihat_ara"].govde)).toBe(
      JSON.stringify(parse(readFileSync(HEDEFLER_YAML, "utf-8")).hedefler.find((h: Json) => h.kimlik === "bedesten_ictihat_ara").govde),
    );
  });

  test("izin_listesi_yaml_ile_ayni_kimlikler_ve_alanlar", () => {
    const yaml: Json[] = parse(readFileSync(HEDEFLER_YAML, "utf-8")).hedefler;
    expect(Object.keys(HEDEFLER)).toEqual(yaml.map((h) => h.kimlik));
    for (const h of yaml) expect(HEDEFLER[h.kimlik], h.kimlik).toEqual(h);
  });

  test("izin_listesi_degismezleri_cerez_origin_yok_https_host_sabit", () => {
    for (const [kimlik, h] of Object.entries<Json>(HEDEFLER)) {
      expect(h.kimlik).toBe(kimlik);
      expect(["GET", "POST"]).toContain(h.method);
      expect(new URL(h.url).protocol, kimlik).toBe("https:");
      expect(h.url.split("/")[2], kimlik).not.toContain("{"); // yer tutucu host'a girmez
      const adlar = Object.keys(h.basliklar ?? {}).map((a) => a.toLowerCase());
      for (const yasak of ["cookie", "set-cookie", "origin", "authorization", "host", "user-agent"]) expect(adlar, kimlik).not.toContain(yasak);
      if (h.method === "GET") expect(h.govde, kimlik).toBeUndefined();
    }
    expect(HEDEFLER["kaysis_ana"].kova).toBe("cumhurbaskanligi");
    expect(HEDEFLER["seddk_ana"].kova).toBe("seddk");
  });

  test("kontrol_eski_dosyada_ve_dosya_yokken_basarisiz_yeniden_uretimle_duzelir", () => {
    const dizin = geciciDizin();
    const girdi = join(dizin, "hedefler.yaml");
    cpSync(HEDEFLER_YAML, girdi);
    const cikti = join(dizin, "olcum-hedefleri.json");

    const yok = calistir("--girdi", girdi, "--cikti", cikti, "--kontrol");
    expect(yok.status).toBe(1);
    expect(existsSync(cikti)).toBe(false); // --kontrol yazmaz

    expect(calistir("--girdi", girdi, "--cikti", cikti).status).toBe(0);
    expect(calistir("--girdi", girdi, "--cikti", cikti, "--kontrol").status).toBe(0);

    writeFileSync(girdi, readFileSync(girdi, "utf-8").replace("seddk_ana", "seddk_baska"));
    const eski = calistir("--girdi", girdi, "--cikti", cikti, "--kontrol");
    expect(eski.status).toBe(1);
    expect(eski.stderr).toContain("güncel değil");
    expect(eski.stderr).toContain("npm run olcum-hedefleri");

    expect(calistir("--girdi", girdi, "--cikti", cikti).status).toBe(0);
    expect(JSON.parse(oku(cikti)).hedefler).toHaveProperty("seddk_baska");

    writeFileSync(cikti, oku(cikti).replace(/\n/g, "\r\n")); // Windows'ta autocrlf
    expect(calistir("--girdi", girdi, "--cikti", cikti, "--kontrol").status).toBe(0);
  });

  test("uretici_bozuk_girdiyi_reddeder", () => {
    const dizin = geciciDizin();
    const cikti = join(dizin, "o.json");
    const dene = (metin: string) => {
      const girdi = join(dizin, "h.yaml");
      writeFileSync(girdi, metin);
      return calistir("--girdi", girdi, "--cikti", cikti);
    };
    const temel = "hedefler:\n  - {kimlik: a, kova: k, method: GET, url: 'https://ornek.test/a'}\n";
    expect(dene(temel).status).toBe(0);
    for (const bozuk of [
      "baska: []\n",
      "hedefler: []\n",
      temel + "  - {kimlik: a, kova: k, method: GET, url: 'https://ornek.test/b'}\n", // tekrar
      "hedefler:\n  - {kimlik: a, kova: k, method: PUT, url: 'https://ornek.test/a'}\n",
      "hedefler:\n  - {kimlik: a, kova: k, method: GET, url: 'http://ornek.test/a'}\n",
      "hedefler:\n  - {kimlik: a, kova: k, method: GET, url: 'https://ornek.test/a', basliklar: {Cookie: 'x=1'}}\n",
      "hedefler:\n  - {kimlik: a, kova: k, method: GET, url: 'https://ornek.test/a', basliklar: {ORIGIN: 'https://x.test'}}\n",
      "hedefler:\n  - {kimlik: a, kova: k, method: GET, url: 'https://{{h}}.test/a'}\n",
      "hedefler:\n  - {kimlik: a, kova: k, method: GET, url: 'https://ornek.test/a', fazla: 1}\n",
    ]) {
      const sonuc = dene(bozuk);
      expect(sonuc.status, bozuk).toBe(1);
      expect(sonuc.stderr, bozuk).not.toBe("");
    }
  });
});

// Form gövdesi (Tur 17): hedefin gövdesi `{ form: { ad: değer } }` ise JSON değil form gider. Alanlar yalnız izin listesinden gelir.
describe("form_govdesi", () => {
  const HAM: OlcumOrtami = { ...AC, OLCUM_HAM: "1" };
  const hedefCagrilari = () => (fetchTaklit.mock.calls as Array<[string, RequestInit]>).filter(([url]) => !url.includes("/cdn-cgi/trace"));
  const GECICI = "kurul_form_denemesi";
  /** Listeye yalnız test süresince bir hedef koyar (Worker aynı nesneyi okur). */
  const gonder = async (ek: object, fazla: object = {}) => {
    HEDEFLER[GECICI] = { kimlik: GECICI, kova: "deneme", method: "POST", url: "https://ornek.test/uc", ...ek };
    return olcumIstegi(istek({ hedef_kimligi: GECICI, ...fazla }), HAM);
  };
  beforeEach(() => {
    fetchTaklit.mockImplementation(async (url: string) => new Response(url.includes("/cdn-cgi/trace") ? "ip=2a06:98c0:3600::103\n" : "{}"));
  });
  afterEach(() => {
    delete HEDEFLER[GECICI];
  });

  test("urlencoded_gider_turkce_harf_ve_koseli_ayrac_bozulmaz", async () => {
    const form = { draw: "1", "search[value]": "", kelime: "ş ı&=+" };
    expect((await gonder({ govde: { form } })).status).toBe(200);
    const [[url, init]] = hedefCagrilari() as [[string, RequestInit]];
    expect(url).toBe("https://ornek.test/uc");
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(init.body).toBe("draw=1&search%5Bvalue%5D=&kelime=%C5%9F+%C4%B1%26%3D%2B");
    expect([...new URLSearchParams(init.body as string)]).toEqual(Object.entries(form));
  });

  test("alanlar_yalniz_listeden_gelir_istekle_verilemez", async () => {
    await gonder({ govde: { form: { start: "0" } } }, { form: { start: "9" }, govde: { form: { start: "9" } }, basliklar: { "content-type": "text/plain" } });
    expect(hedefCagrilari()[0]![1].body).toBe("start=0");
    expect((await olcumIstegi(istek({ hedef_kimligi: "seddk_ana", govde: { form: { a: "1" } } }), AC)).status).toBe(200);
    expect(hedefCagrilari()[1]![1]).toMatchObject({ method: "GET", body: undefined }); // formu olmayan hedefe form eklenemez
  });

  test.each([
    ["JSON alanıyla birlikte", { govde: { form: { a: "1" }, b: 2 } }],
    ["JSON başlığıyla birlikte", { govde: { form: { a: "1" } }, basliklar: { "Content-Type": "application/json" } }],
    ["form nesne değil", { govde: { form: ["a"] } }],
    ["değer dizgi değil", { govde: { form: { a: 1 } } }],
  ])("bozuk_form_hedefi_gonderilmez: %s", async (_ad, ek) => {
    const y = await gonder(ek);
    expect(y.status).toBe(500);
    expect((await yanitiOku(y)).hata).toMatch(/^yapilandirma: /); // koşucu bunu yerel ret sayar: hak harcanmaz
    expect(fetchTaklit).not.toHaveBeenCalled();
  });

  test("listedeki_form_hedefleri_sabittir", () => {
    const formlar = Object.values(HEDEFLER).filter((h: Json) => h.govde?.form !== undefined) as Json[];
    expect(formlar.map((h) => h.kimlik)).toEqual(["kurul_tihek_veri_liste", "kurul_tihek_suz_liste", "kurul_sayistay_ara_liste", "kurul_sayistay_ilam_liste", "kurul_sayistay_kararno_liste", "kurul_sayistay_sayfa_liste", "kurul_sayistay_yil_liste"]);
    for (const h of formlar) {
      expect(h.method, h.kimlik).toBe("POST");
      expect(Object.keys(h.govde), h.kimlik).toEqual(h.kimlik.startsWith("kurul_sayistay_") ? ["jeton_sayfasi", "form"] : ["form"]);
      for (const deger of Object.values(h.govde.form)) expect(deger, h.kimlik).toEqual(expect.any(String));
      expect(JSON.stringify(h), h.kimlik).not.toContain("{{"); // yer tutucu olsaydı değeri isteği atan verirdi
    }
  });
});

// Kaynak açma denemesi (Tur 7 O): `OLCUM_HAM=1` iken yanıtın ÖZGÜN baytları döner ve istek yalnız Cloudflare çıkışından gider. Bayrak yalnız komut satırından açılır.
describe("ham yanıt (OLCUM_HAM)", () => {
  const IZ = "https://www.cloudflare.com/cdn-cgi/trace";
  const HAM: OlcumOrtami = { ...CUMHURBASKANLIGI_ACIK, OLCUM_HAM: "1" };
  /** Çıkış izi `ip` ile, hedef `yanit` ile karşılanır; hedefe giden çağrıları döner. */
  const sahte = (ip: string, yanit: () => Response) =>
    fetchTaklit.mockImplementation(async (url: string) => (url === IZ ? new Response(`fl=1\nip=${ip}\ncolo=IST\n`) : yanit()));
  const hedefCagrilari = () => (fetchTaklit.mock.calls as Array<[string, RequestInit]>).filter(([url]) => url !== IZ);
  const CF_IP = "2a06:98c0:3600::103";

  test("ozgun_baytlar_base64_ve_sha256_doner_windows_1254_bozulmaz", async () => {
    const bayt = new Uint8Array([0x3c, 0x61, 0x3e, 0xdd, 0xfe, 0xf0, 0x00, 0xff]);
    sahte(CF_IP, () => new Response(bayt, { status: 200, headers: { "content-type": "text/html", "set-cookie": "gizli=deger" } }));
    const veri = await yanitiOku(await olcumIstegi(istek({ hedef_kimligi: "rg_fihrist" }), HAM));
    expect(new Uint8Array(Buffer.from(veri.ham.govde_b64, "base64"))).toEqual(bayt);
    expect(veri.ham).toMatchObject({ govde_bayt: 8, govde_kesildi: false, basliklar: { "content-type": "text/html" }, cerez_var: true });
    expect(veri.ham.govde_sha256).toBe(createHash("sha256").update(bayt).digest("hex"));
    expect(JSON.stringify(veri)).not.toContain("gizli=deger"); // çerez değeri yazılmaz
    expect(hedefCagrilari()).toHaveLength(1);
  });

  test.each([["ev IP'si", "203.0.113.7"], ["boş", ""], ["başka IPv6", "2001:db8::1"]])("cikis_cloudflare_degilse_kaynaga_gidilmez: %s", async (_ad, ip) => {
    sahte(ip, () => new Response("x"));
    const y = await olcumIstegi(istek({ hedef_kimligi: "rg_fihrist" }), HAM);
    expect(y.status).toBe(403);
    expect(await yanitiOku(y)).toEqual({ hata: "cikis_cloudflare_degil" }); // IP yanıta yazılmaz
    expect(hedefCagrilari()).toHaveLength(0);
  });

  test("kurul_ve_diyanet_hedefi_ham_kipi_kapaliyken_reddedilir", async () => {
    // Çıkış denetimi yalnız ham kipte vardır: bayrak unutulursa istek ev IP'sinden çıkabilir ya da tek deneme hakkı ham yanıtsız harcanırdı.
    for (const hedef_kimligi of ["kurul_reklam", "kurul_rekabet", "kurul_spk", "diyanet_robots", "diyanet_gunler", "diyanet_yil", "diyanet_aralik"]) {
      const y = await olcumIstegi(istek({ hedef_kimligi }), AC);
      expect(y.status, hedef_kimligi).toBe(403);
      expect(await yanitiOku(y)).toEqual({ hata: "ham_kipi_gerekli" });
    }
    expect(fetchTaklit).not.toHaveBeenCalled();
    sahte(CF_IP, () => new Response("x"));
    expect((await olcumIstegi(istek({ hedef_kimligi: "kurul_spk" }), { ...AC, OLCUM_HAM: "1" })).status).toBe(200); // cumhurbaskanligi bayrağı gerekmez
    expect(hedefCagrilari()).toHaveLength(1);
  });

  test("cikis_izi_alinamazsa_kaynaga_gidilmez", async () => {
    fetchTaklit.mockImplementation(async () => {
      throw new Error("ağ yok");
    });
    const y = await olcumIstegi(istek({ hedef_kimligi: "rg_fihrist" }), HAM);
    expect(await yanitiOku(y)).toEqual({ hata: "cikis_cloudflare_degil" });
    expect(hedefCagrilari()).toHaveLength(0);
  });

  test("yonlendirme_izlenmez_location_ve_retry_after_gorunur", async () => {
    sahte(CF_IP, () => new Response(null, { status: 302, headers: { location: "https://ornek.test/dogrula", "retry-after": "60" } }));
    const veri = await yanitiOku(await olcumIstegi(istek({ hedef_kimligi: "mevzuat_gov_metin" }), HAM));
    expect(veri).toMatchObject({ http_kodu: 302, ham: { govde_bayt: 0, basliklar: { location: "https://ornek.test/dogrula", "retry-after": "60" } } });
    expect(hedefCagrilari()).toHaveLength(1);
  });

  test("bayrak_kapaliyken_ham_alani_ve_cikis_izi_istegi_yok", async () => {
    taklitYanit("<a>x</a>");
    const veri = await yanitiOku(await olcumIstegi(istek({ hedef_kimligi: "rg_fihrist" }), CUMHURBASKANLIGI_ACIK));
    expect(veri).not.toHaveProperty("ham");
    expect(fetchTaklit).toHaveBeenCalledTimes(1);
  });

  test("kalem_sirasi_parametredir_arama_en_az_uc_kayit_ister", async () => {
    sahte(CF_IP, () => new Response("x"));
    expect((await olcumIstegi(istek({ hedef_kimligi: "rg_kalem_htm" }), HAM)).status).toBe(422);
    await olcumIstegi(istek({ hedef_kimligi: "rg_kalem_htm", parametreler: { rg_sira: "4" } }), HAM);
    expect(hedefCagrilari().map(([url]) => url)).toEqual(["https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-4.htm"]);
    expect(HEDEFLER["mevzuat_gov_ara"].govde.length).toBeGreaterThanOrEqual(3); // kanarya `boyut` bu kayıtla seçilir (R-M1)
  });
});
