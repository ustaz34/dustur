// Kaynak HTTP istemcisi testleri: `src/kaynak/istemci.ts`.
// Python karşılığı: `adapters-tr/tests/test_http.py`. Test adları Python işlev adlarıyla aynıdır (kısmi taşınanlar ve taşınmayanlar `task-1-report.md`'de).
//
// Canlı kaynağa HİÇ istek atılmaz: `fetch` her zaman `yardimci.ts`'teki sahte işlevdir. Kova/devre kesici bekçi DO'sundadır (port farkı 1):
// burada yalnız hata `sebep`/`retryAfterSn` değerleri ve ardışık istekler arası bekleme sınanır. TLS bağlamı yoktur (port farkı 2).

import { describe, expect, test, vi } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import {
  BAGLANTI_KESILDI_DEVRE_SN,
  CerezKavanozu,
  DEVRE_TABAN_SN,
  GOVDE_AZAMI_BAYT,
  JSON_AZAMI_DERINLIK,
  KaynakIstemcisi,
  MAKS_YONLENDIRME,
  RETRY_AFTER_AZAMI_SN,
  TARAMA_SINIRI_BAYT,
  ZAMAN_ASIMI_MS,
  hamRetryAfterSnOku,
  hataIsaretleriniDenetle,
  jsonCokDerinMi,
  retryAfterSnOku,
  sebepEsle,
  uaOlustur,
} from "../../src/kaynak/istemci";
import {
  AYM_ARAMA,
  BEDESTEN,
  BEDESTEN_BELGE,
  MEVZUAT,
  RG,
  RG_ALAN,
  RG_WWW,
  UA,
  YABANCI,
  YARGITAY,
  akisYap,
  bayt,
  bos,
  fixtureOku,
  html,
  istemciYap,
  jsonYanit,
  manifestAl,
  sahteAg,
  sahteSaat,
  tekrarla,
  yonlendir,
} from "./yardimci";

const MiB = 1024 * 1024;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** Çözülmeyen (reddedilmeyen) bir söz için hata verir; reddedilirse `AdaptorHatasi`'nı döner (başka hata yeniden fırlatılır). */
async function hataAl(soz: Promise<unknown>): Promise<AdaptorHatasi> {
  try {
    await soz;
  } catch (e) {
    if (e instanceof AdaptorHatasi) return e;
    throw e;
  }
  throw new Error("AdaptorHatasi beklenirdi, istek başarıyla döndü");
}

/** Sebep, ayrıntı ve retryAfterSn üçlüsü. */
const ozet = (e: AdaptorHatasi): [string, string | null, number | null] => [e.sebep, e.ayrinti, e.retryAfterSn];

/** `fetch` ağ hatası gibi (Node/undici biçimi): `TypeError("fetch failed")` + `cause`. */
const agHatasi = (kod: string, ileti = kod): TypeError => new TypeError("fetch failed", { cause: Object.assign(new Error(ileti), { code: kod }) });
/** TLS sertifika hatası gibi (Workers/Node iletileri). */
const sertifikaHatasi = (): TypeError =>
  new TypeError("fetch failed", { cause: Object.assign(new Error("unable to get local issuer certificate"), { code: "UNABLE_TO_GET_ISSUER_CERT_LOCALLY" }) });

// --- uaOlustur ------------------------------------------------------------------------------------

describe("UA", () => {
  test("ua_olustur_bicimi", () => {
    const ua = uaOlustur("ornek@ornek.test");
    expect(ua).toBe("loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)");
    expect(uaOlustur("  ortamdan@ornek.test ")).toBe("loop-hukuk-altyapi/0.1.0 (+ortamdan@ornek.test)");
  });

  test.each(["", "   ", "a (b)", "x\r\ny", "(+boyle)"])("ua_olustur_gecersiz_iletisim: %j", (iletisim) => {
    try {
      uaOlustur(iletisim);
      expect.unreachable("hata beklenirdi");
    } catch (e) {
      expect(e).toBeInstanceOf(AdaptorHatasi);
      expect([(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti]).toEqual(["ayristirma", "yapilandirma"]);
    }
  });

  test("ua_olustur_ortam_degiskeni_yoksa (iletişim tanımsız/null)", () => {
    expect(() => uaOlustur(undefined)).toThrow(AdaptorHatasi);
    expect(() => uaOlustur(null)).toThrow(AdaptorHatasi);
  });

  test("istemci kurucusu boş ya da satır sonlu UA ile kurulmaz", () => {
    for (const ua of ["", "a\nb", "a\r"]) {
      expect(() => new KaynakIstemcisi(manifestAl("yargitay"), ua)).toThrow(AdaptorHatasi);
    }
  });
});

// --- hız: kova bekçide; istemci ardışık istekleri aralar (port farkı 1) ---------------------------------

describe("hız", () => {
  test("ilk istek beklemez", async () => {
    const { istemci, saat } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    await istemci.istek("POST", BEDESTEN, { json: { a: 1 } });
    expect(saat.bekler).toEqual([]);
  });

  test("ardisik_istekler_kova_hizinda_beklenir", async () => {
    const { istemci, saat, ag } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    for (let i = 0; i < 3; i += 1) await istemci.istek("POST", BEDESTEN, { json: { a: 1 } });
    expect(saat.bekler).toEqual([3500, 3500]); // bedesten: 1 istek / 3,5 sn
    expect(ag.cagri).toBe(3);
  });

  test("yeterince zaman geçtiyse beklenmez; kısmen geçtiyse kalan kadar beklenir", async () => {
    const { istemci, saat } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    await istemci.istek("POST", BEDESTEN, { json: {} });
    saat.t += 10_000;
    await istemci.istek("POST", BEDESTEN, { json: {} });
    expect(saat.bekler).toEqual([]);
    saat.t += 1_000;
    await istemci.istek("POST", BEDESTEN, { json: {} });
    expect(saat.bekler).toEqual([2500]);
  });

  test("hiz.istek > 1 ise aralık hiz.saniye / hiz.istek olur", async () => {
    const manifest = { ...manifestAl("bedesten"), hiz: { istek: 2, saniye: 10, eszamanli: 5 } };
    const { istemci, saat } = istemciYap("bedesten", () => html("<p>tamam</p>"), { manifest });
    await istemci.istek("GET", BEDESTEN);
    await istemci.istek("GET", BEDESTEN);
    expect(saat.bekler).toEqual([5000]);
  });

  test("farkli_kovadaki_kaynaklar_birbirini_beklemez", async () => {
    const a = istemciYap("bedesten", () => html("<p>tamam</p>"));
    const b = istemciYap("yargitay", () => html("<p>tamam</p>"));
    await Promise.all([a.istemci.istek("GET", BEDESTEN), b.istemci.istek("GET", YARGITAY)]);
    expect(a.saat.bekler).toEqual([]);
    expect(b.saat.bekler).toEqual([]);
  });

  test("slot_hata_olsa_da_birakilir", async () => {
    const { istemci, saat } = istemciYap("bedesten", () => bos(500));
    for (let i = 0; i < 3; i += 1) {
      const e = await hataAl(istemci.istek("GET", BEDESTEN)); // hız sırası takılsaydı ikinci çağrıda sonsuza dek beklerdi
      expect(e.sebep).toBe("http_500");
    }
    expect(saat.bekler).toEqual([3500, 3500]);
  });

  test("eşzamanlı istekler sıraya girer: yalnız ikincisi bekler", async () => {
    const { istemci, saat, ag } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    await Promise.all([istemci.istek("GET", BEDESTEN), istemci.istek("GET", BEDESTEN), istemci.istek("GET", BEDESTEN)]);
    expect(ag.cagri).toBe(3);
    expect(saat.bekler).toEqual([3500, 3500]);
  });

  test("`bekle` seçeneği saat.bekle'yi geçersiz kılar", async () => {
    const beklenen: number[] = [];
    const { istemci, saat } = istemciYap("bedesten", () => html("<p>tamam</p>"), {
      bekle: async (ms) => {
        beklenen.push(ms);
      },
    });
    await istemci.istek("GET", BEDESTEN);
    await istemci.istek("GET", BEDESTEN);
    expect(beklenen).toEqual([3500]);
    expect(saat.bekler).toEqual([]);
  });
});

// --- çağrı-özel iptal görünümü (R3 M-1: 45 sn'de terk edilen adaptör yeni istek başlatmasın) ---------------

describe("iptalGorunumu (adaptör işlem süresi aşılınca)", () => {
  const ZAMAN_ASIMI = ["zaman_asimi", "islem_suresi", null] as const;
  const ozet = (e: AdaptorHatasi) => [e.sebep, e.ayrinti, e.retryAfterSn];

  test("iptal edilmeden önce görünüm istemciyle aynı çalışır; manifest/ua/çerez sayısı devredilir; istemci örneği paylaşılır", async () => {
    const { istemci, ag, saat } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    const gorunum = istemci.iptalGorunumu(new AbortController().signal);
    expect(gorunum).toBeInstanceOf(KaynakIstemcisi);
    expect(gorunum.manifest).toBe(istemci.manifest);
    expect(gorunum.ua).toBe(istemci.ua);
    const a = await gorunum.metinAl("GET", BEDESTEN);
    expect(a.metin).toContain("tamam");
    await gorunum.jsonAl("GET", BEDESTEN).catch(() => undefined); // html yanıtı json değil: hata önemsiz, yalnız istek çıkması
    await istemci.istek("GET", BEDESTEN);
    expect(ag.cagri).toBe(3);
    expect(saat.bekler).toEqual([3500, 3500]); // görünüm ve istemci AYNI hız sırasını paylaşır
    expect(gorunum.cerezSayisi).toBe(istemci.cerezSayisi);
  });

  test("iptal sonrası istek/metinAl/jsonAl ağa ÇIKMAZ ve hız beklemesi başlatmaz: zaman_asimi/islem_suresi", async () => {
    const { istemci, ag, saat, gunluk } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    const kontrol = new AbortController();
    const gorunum = istemci.iptalGorunumu(kontrol.signal);
    await gorunum.metinAl("GET", BEDESTEN); // sıcak: bir önceki istek var, sonraki bekleme gerektirirdi
    const gunlukOnce = gunluk.length;
    kontrol.abort();
    for (const cagri of [
      () => gorunum.istek("GET", BEDESTEN),
      () => gorunum.metinAl("GET", BEDESTEN),
      () => gorunum.jsonAl("POST", BEDESTEN, { json: { a: 1 } }),
    ]) {
      expect(ozet(await hataAl(cagri())), cagri.toString()).toEqual([...ZAMAN_ASIMI]);
    }
    expect(ag.cagri).toBe(1);
    expect(saat.bekler).toEqual([]); // iptal edilmiş çağrı hız sırasında yer tutmaz
    expect(gunluk).toHaveLength(gunlukOnce); // istek günlüğü de yazılmadı
  });

  test("iptal sonrası temel istemci ve başka görünümler etkilenmez", async () => {
    const { istemci, ag } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    const kontrol = new AbortController();
    const eski = istemci.iptalGorunumu(kontrol.signal);
    kontrol.abort();
    await hataAl(eski.istek("GET", BEDESTEN));
    expect((await istemci.istek("GET", BEDESTEN)).durum).toBe(200);
    expect((await istemci.iptalGorunumu(new AbortController().signal).istek("GET", BEDESTEN)).durum).toBe(200);
    expect(ag.cagri).toBe(2);
  });

  test("yönlendirme izlenirken iptal edilirse sonraki sıçrama ağa çıkmaz", async () => {
    const kontrol = new AbortController();
    const { istemci, ag } = istemciYap("bedesten", (istek, sira) => {
      if (sira === 0) {
        kontrol.abort(); // süre ilk yanıt dönerken doldu
        return yonlendir(302, "https://bedesten.adalet.gov.tr/baska");
      }
      return html("<p>ikinci</p>");
    });
    const e = await hataAl(istemci.iptalGorunumu(kontrol.signal).istek("GET", BEDESTEN));
    expect(ozet(e)).toEqual([...ZAMAN_ASIMI]);
    expect(ag.cagri).toBe(1);
  });

  test("hız beklemesi sırasında iptal edilirse bekleme bitince istek ÇIKMAZ ve sonraki çağrıların sırası bozulmaz", async () => {
    const kontrol = new AbortController();
    const beklenen: number[] = [];
    const { istemci, ag } = istemciYap("bedesten", () => html("<p>tamam</p>"), {
      bekle: async (ms) => {
        beklenen.push(ms);
        kontrol.abort(); // bekleme sırasında süre doldu
      },
    });
    await istemci.istek("GET", BEDESTEN); // ilk istek: beklemez
    const e = await hataAl(istemci.iptalGorunumu(kontrol.signal).istek("GET", BEDESTEN));
    expect(ozet(e)).toEqual([...ZAMAN_ASIMI]);
    expect(beklenen).toEqual([3500]);
    expect(ag.cagri).toBe(1);
    // Hız sırası serbest bırakıldı: sonraki (iptal edilmemiş) çağrı takılmaz.
    expect((await istemci.istek("GET", BEDESTEN)).durum).toBe(200);
    expect(ag.cagri).toBe(2);
  });

  test("N-7a: hız SIRASINDA (önceki çağrıyı) beklerken iptal edilen çağrı kendi bekleyişini hiç başlatmaz; sonraki çağrı normal aralıkla çıkar", async () => {
    const kontrol = new AbortController();
    const saat = sahteSaat();
    const { istemci, ag } = istemciYap("bedesten", () => html("<p>tamam</p>"), {
      saat,
      bekle: async (ms) => {
        kontrol.abort(); // öndeki çağrı aralığını beklerken sıradakinin süresi dolar
        await saat.bekle(ms);
      },
    });
    await istemci.istek("GET", BEDESTEN);
    const onde = istemci.istek("GET", BEDESTEN);
    const terk = hataAl(istemci.iptalGorunumu(kontrol.signal).istek("GET", BEDESTEN));
    expect(ozet(await terk)).toEqual([...ZAMAN_ASIMI]);
    await onde;
    expect(ag.cagri).toBe(2);
    expect(saat.bekler).toEqual([3500]); // yalnız öndeki bekledi: terk edilen zamanlayıcı kurmadı
    await istemci.istek("GET", BEDESTEN);
    expect(saat.bekler).toEqual([3500, 3500]); // sonraki çağrı normal aralığını bekler
  });

  test("kendi `iptal` seçeneğini veren çağıran görünümün sinyalini ezemez", async () => {
    const { istemci, ag } = istemciYap("bedesten", () => html("<p>tamam</p>"));
    const kontrol = new AbortController();
    kontrol.abort();
    const baska = new AbortController(); // iptal edilmemiş
    const e = await hataAl(istemci.iptalGorunumu(kontrol.signal).istek("GET", BEDESTEN, { iptal: baska.signal }));
    expect(ozet(e)).toEqual([...ZAMAN_ASIMI]);
    expect(ag.cagri).toBe(0);
  });
});

// --- Retry-After ve devre süresi bildirimi (devreyi bekçi açar; burada yalnız `retryAfterSn`) -----------

describe("retry-after ve retryAfterSn", () => {
  test("429_devreyi_120sn_acar_ve_istek_atilmaz", async () => {
    // Devre ve "istek atılmaz" bekçidedir (port farkı 1); burada: 429 → hiz_siniri ve bekçiye 120 sn bildirilir.
    const { istemci, ag } = istemciYap("resmi_gazete", () => bos(429));
    const e = await hataAl(istemci.istek("GET", RG));
    expect([e.sebep, e.retryAfterSn]).toEqual(["hiz_siniri", 120]);
    expect(ag.cagri).toBe(1);
  });

  test("retry_after_daha_buyukse_o_kullanilir", async () => {
    const { istemci } = istemciYap("resmi_gazete", () => bos(429, { "retry-after": "300" }));
    const e = await hataAl(istemci.istek("GET", RG));
    expect([e.sebep, e.retryAfterSn]).toEqual(["hiz_siniri", 300]);
  });

  test("retry_after_kucukse_manifest_suresi_kalir", async () => {
    const { istemci } = istemciYap("resmi_gazete", () => bos(429, { "retry-after": "5" }));
    expect((await hataAl(istemci.istek("GET", RG))).retryAfterSn).toBe(120);
  });

  test("retry_after_http_tarihi_ve_bozuk_deger", async () => {
    const bozuk = istemciYap("resmi_gazete", () => bos(429, { "retry-after": "bu bir tarih degil" }));
    expect((await hataAl(bozuk.istemci.istek("GET", RG))).retryAfterSn).toBe(120); // çözülemeyen değer yok sayılır
    const gecmis = istemciYap("resmi_gazete", () => bos(429, { "retry-after": "Wed, 21 Oct 2015 07:28:00 GMT" })); // geçmiş tarih
    expect((await hataAl(gecmis.istemci.istek("GET", RG))).retryAfterSn).toBe(120);
  });

  test("gelecekteki HTTP tarihi kalan süreye çevrilir (sahte saate göre)", async () => {
    const saat = sahteSaat();
    const tarih = new Date(saat.t + 450_000).toUTCString(); // +450 sn
    const { istemci } = istemciYap("resmi_gazete", () => bos(429, { "retry-after": tarih }), { saat });
    expect((await hataAl(istemci.istek("GET", RG))).retryAfterSn).toBe(450);
  });

  test("retry_after_uste_sinirlidir", async () => {
    const { istemci } = istemciYap("resmi_gazete", () => bos(429, { "retry-after": "99999999999" }));
    expect((await hataAl(istemci.istek("GET", RG))).retryAfterSn).toBe(RETRY_AFTER_AZAMI_SN);
    expect(RETRY_AFTER_AZAMI_SN).toBe(86_400);
  });

  test("retryAfterSnOku: saniye, tarih, boş, bozuk, sınırlar", () => {
    const simdi = Date.UTC(2026, 11, 20, 12, 0, 0);
    const oku = (deger: string): number | null => retryAfterSnOku(new Headers({ "retry-after": deger }), simdi);
    expect(oku("0")).toBe(0);
    expect(oku("  42 ")).toBe(42);
    expect(oku("")).toBeNull();
    expect(oku("   ")).toBeNull();
    expect(oku("-5")).toBeNull();
    expect(oku("5.5")).toBeNull();
    expect(oku("\u00b2")).toBeNull(); // ASCII olmayan rakam benzeri karakterler sayı değildir
    expect(oku("123456789")).toBe(86_400); // 9 haneli ama sınırı aşar
    expect(oku("1234567890123")).toBe(86_400);
    expect(oku("Sun, 20 Dec 2026 12:05:00 GMT")).toBe(300);
    expect(oku("Sun, 20 Dec 2026 12:00:00.5 GMT")).toBeNull();
    expect(oku("20 Dec 2026 12:05:00 +0000")).toBe(300);
    expect(oku("Sun, 20 Dec 2026 15:05:00 +0300")).toBe(300); // saat dilimi uygulanır
    expect(oku("Sun, 20 Dec 2026 12:05:00")).toBe(300); // dilimsiz = UTC
    expect(oku("Sun, 20 Dec 2026 11:00:00 GMT")).toBe(0); // geçmiş
    expect(oku("Mon, 21 Dec 2126 12:00:00 GMT")).toBe(86_400); // çok uzak gelecek: üst sınır
    expect(oku("Sun, 31 Feb 2026 12:00:00 GMT")).toBeNull(); // takvimde olmayan gün
    expect(oku("yarin")).toBeNull();
    expect(retryAfterSnOku(new Headers(), simdi)).toBeNull();
  });

  test("hamRetryAfterSnOku: kaynağın istediği süre kırpılmadan ve tabana yükseltilmeden okunur", () => {
    const simdi = Date.UTC(2026, 11, 20, 12, 0, 0);
    const oku = (deger: string): number | null => hamRetryAfterSnOku(new Headers({ "retry-after": deger }), simdi);
    expect(oku("0")).toBe(0);
    expect(oku(" 30 ")).toBe(30);
    expect(oku("604800")).toBe(604_800); // bir günlük üst sınır yalnız devre kararındadır (`retryAfterSnOku`)
    expect(oku("Sun, 20 Dec 2026 12:05:00 GMT")).toBe(300);
    expect(oku("Tue, 22 Dec 2026 12:00:00 GMT")).toBe(172_800);
    expect(oku("Sun, 20 Dec 2026 11:00:00 GMT")).toBe(0); // geçmiş tarih: bekleme istenmiyor
    // Sonsuza taşan rakam dizisi sonlu kalır: `JSON.stringify(Infinity)` günlüğe "kaynak süre vermedi" (`null`) yazardı.
    expect(oku("9".repeat(400))).toBe(Number.MAX_SAFE_INTEGER);
    for (const bozuk of ["", "   ", "-5", "5.5", "yarin", "Sun, 31 Feb 2026 12:00:00 GMT"]) expect(oku(bozuk), JSON.stringify(bozuk)).toBeNull();
    expect(hamRetryAfterSnOku(new Headers(), simdi)).toBeNull();
  });

  test.each<[string, number, Record<string, string>, [string, number | null, number | null]]>([
    ["tabandan kısa", 429, { "retry-after": "30" }, ["hiz_siniri", 120, 30]],
    ["tabandan uzun", 429, { "retry-after": "300" }, ["hiz_siniri", 300, 300]],
    ["bir günden uzun", 429, { "retry-after": "604800" }, ["hiz_siniri", RETRY_AFTER_AZAMI_SN, 604_800]],
    ["sıfır", 429, { "retry-after": "0" }, ["hiz_siniri", 120, 0]],
    ["çözülemeyen", 429, { "retry-after": "yarin" }, ["hiz_siniri", 120, null]],
    ["başlık yok", 429, {}, ["hiz_siniri", 120, null]],
    ["403", 403, { "retry-after": "45" }, ["http_403", 120, 45]],
    ["devre açmayan hata", 503, { "retry-after": "30" }, ["http_503", 30, 30]],
  ])("ham süre hatada ayrıca taşınır, devre süresi değişmez: %s", async (_ad, durum, basliklar, beklenen) => {
    const { istemci } = istemciYap("yargitay", () => bos(durum, basliklar));
    const e = await hataAl(istemci.istek("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn, e.kaynakRetryAfterSn]).toEqual(beklenen);
  });

  test.each([
    [400, "http_400"],
    [404, "http_404"],
    [500, "http_500"],
    [502, "http_502"],
    [503, "http_503"],
  ])("diger_hata_kodlari_http_kod_olur_devre_acmaz: %i", async (kod, sebep) => {
    const { istemci } = istemciYap("yargitay", () => new Response("hata", { status: kod }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual([sebep, null]); // devre açmayan hatada retryAfterSn yok
  });

  test("devre açmayan hatada Retry-After başlığı olduğu gibi bildirilir", async () => {
    const { istemci } = istemciYap("yargitay", () => bos(503, { "retry-after": "30" }));
    expect((await hataAl(istemci.istek("GET", YARGITAY))).retryAfterSn).toBe(30);
  });

  test("418_istek_boyunca_sebepler_ve_devre", async () => {
    const a = istemciYap("yargitay", () => new Response('<p id="isDisplayCaptcha">true</p>', { status: 418 }));
    expect(ozet(await hataAl(a.istemci.jsonAl("GET", YARGITAY))).filter((_, i) => i !== 1)).toEqual(["insan_dogrulamasi", 120]);
    const b = istemciYap("yargitay", () => new Response("I'm a teapot", { status: 418 }));
    expect(ozet(await hataAl(b.istemci.jsonAl("GET", YARGITAY))).filter((_, i) => i !== 1)).toEqual(["http_418", 120]);
  });

  describe("Cloudflare challenge yanıtları (R3 I-2, SEC-1)", () => {
    const CF_GOVDE = '<html><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt={};</script></body></html>';
    const KARAR_GOVDESI = "<html><body><p>Davalı 'just a moment' dedi; recaptcha, turnstile, g-recaptcha ve grecaptcha anlatımları delil sayılmadı.</p></body></html>";

    test("503_challenge_sayfasi_insan_dogrulamasi_ve_devre_120", async () => {
      const { istemci } = istemciYap("yargitay", () => new Response(CF_GOVDE, { status: 503, headers: { "content-type": "text/html" } }));
      const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
      expect([e.sebep, e.retryAfterSn]).toEqual(["insan_dogrulamasi", 120]);
      expect(e.ayrinti).toContain("_cf_chl_opt");
    });

    test("403_yalniz_baslikli_challenge_sayfasi_insan_dogrulamasi", async () => {
      const { istemci } = istemciYap("yargitay", () => new Response("<html><head><title>Just a moment...</title></head></html>", { status: 403, headers: { "content-type": "text/html" } }));
      expect((await hataAl(istemci.metinAl("GET", YARGITAY))).sebep).toBe("insan_dogrulamasi");
    });

    test("503_cf_mitigated_basligi_govdesiz_da_insan_dogrulamasi", async () => {
      const { istemci } = istemciYap("yargitay", () => bos(503, { "cf-mitigated": "challenge" }));
      const e = await hataAl(istemci.istek("GET", YARGITAY));
      expect([e.sebep, e.retryAfterSn, e.ayrinti]).toEqual(["insan_dogrulamasi", 120, "HTTP 503; isaret: header:cf-mitigated"]);
    });

    test("200_ile_gelen_challenge_govdesi_insan_dogrulamasidir_ayristirma_hatasi_degil", async () => {
      const { istemci } = istemciYap("yargitay", () => new Response(CF_GOVDE, { status: 200, headers: { "content-type": "text/html" } }));
      const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
      expect([e.sebep, e.retryAfterSn]).toEqual(["insan_dogrulamasi", 120]);
    });

    test("200_cf_mitigated_basligi_gövde_ne_olursa_olsun_insan_dogrulamasi", async () => {
      const { istemci } = istemciYap("yargitay", () => new Response('{"a":1}', { status: 200, headers: { "cf-mitigated": "challenge", "content-type": "application/json" } }));
      expect((await hataAl(istemci.jsonAl("GET", YARGITAY))).sebep).toBe("insan_dogrulamasi");
    });

    test("SEC-1: 200 yanıtta düz metinde 'just a moment', recaptcha, turnstile geçen karar gövdesi devreyi AÇMAZ (hata değil, normal yanıt)", async () => {
      const { istemci } = istemciYap("yargitay", () => new Response(KARAR_GOVDESI, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));
      const y = await istemci.metinAl("GET", YARGITAY);
      expect(y.durum).toBe(200);
      expect(y.metin).toContain("just a moment");
      // JSON gövdede de aynı: karar metni alanı
      const j = istemciYap("yargitay", () => jsonYanit({ metin: "Taraf 'just a moment' dedi; g-recaptcha, cf-turnstile, grecaptcha ve recaptcha/api anlatımı." }));
      expect((await j.istemci.jsonAl<{ metin: string }>("GET", YARGITAY)).json.metin).toContain("g-recaptcha");
    });

    test("SEC-1: sitekeysiz turnstile/recaptcha işaretli 200 sayfa normal yanıttır; aynı gövde 403'te insan_dogrulamasidir", async () => {
      const sayfa = '<html><div class="cf-turnstile"></div><script src="https://www.google.com/recaptcha/api.js"></script><p>içerik</p></html>';
      const a = istemciYap("yargitay", () => new Response(sayfa, { status: 200, headers: { "content-type": "text/html" } }));
      expect((await a.istemci.metinAl("GET", YARGITAY)).durum).toBe(200);
      const b = istemciYap("yargitay", () => new Response(sayfa, { status: 403, headers: { "content-type": "text/html" } }));
      expect((await hataAl(b.istemci.metinAl("GET", YARGITAY))).sebep).toBe("insan_dogrulamasi");
    });

    test("normal_200_sayfasindaki_jsd_betigi_ve_x_captcha_basligi_hata_degildir", async () => {
      const sayfa = '<html><script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script><p>içerik</p></html>';
      const { istemci } = istemciYap("yargitay", () => new Response(sayfa, { status: 200, headers: { "content-type": "text/html", "x-captcha-verified": "true" } }));
      const y = await istemci.metinAl("GET", YARGITAY);
      expect(y.durum).toBe(200);
    });

    test("503_jsd_betigi_tek_basina_insan_dogrulamasi (hata kodunda zayıf işaret sayılır)", async () => {
      const sayfa = '<html><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script></html>';
      const { istemci } = istemciYap("yargitay", () => new Response(sayfa, { status: 503, headers: { "content-type": "text/html" } }));
      expect((await hataAl(istemci.metinAl("GET", YARGITAY))).sebep).toBe("insan_dogrulamasi");
    });
  });

  test.each([
    [403, "http_403"],
    [428, "http_428"],
  ])("403_ve_428_devreyi_acar: %i", async (kod, sebep) => {
    const { istemci } = istemciYap("yargitay", () => new Response("yasak", { status: kod }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual([sebep, 120]);
  });

  test("yonlendirme_sonrasi_hop_429_devreyi_acar", async () => {
    const { istemci } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(302, `${RG_WWW}/y`) : bos(429)));
    const e = await hataAl(istemci.istek("GET", RG));
    expect([e.sebep, e.retryAfterSn]).toEqual(["hiz_siniri", 120]);
  });

  test("devre_suresi_tabani_120_manifest_daha_kisaysa", async () => {
    const kisa = { ...manifestAl("resmi_gazete"), devre_kesici_sn: 10 };
    const durumlar: [Response, string][] = [
      [bos(429), "hiz_siniri"],
      [new Response("yasak", { status: 403 }), "http_403"],
      [new Response("demlik", { status: 418 }), "http_418"],
      [new Response("onkosul", { status: 428 }), "http_428"],
      [new Response('<div data-sitekey="k"></div>', { status: 200 }), "insan_dogrulamasi"],
      [bos(429, { "retry-after": "5" }), "hiz_siniri"],
    ];
    for (const [yanit, sebep] of durumlar) {
      const { istemci } = istemciYap("resmi_gazete", yanit, { manifest: kisa });
      const e = await hataAl(istemci.istek("GET", RG));
      expect([e.sebep, e.retryAfterSn], sebep).toEqual([sebep, DEVRE_TABAN_SN]);
    }
  });

  test("devre_suresi_manifest_daha_uzunsa_o_kullanilir_baglanti_kesildi_30dk_alt_sinirli", async () => {
    const uzun = { ...manifestAl("resmi_gazete"), devre_kesici_sn: 600 };
    const kisa = { ...manifestAl("resmi_gazete"), devre_kesici_sn: 10 };
    const a = istemciYap("resmi_gazete", () => bos(429), { manifest: uzun });
    expect((await hataAl(a.istemci.istek("GET", RG))).retryAfterSn).toBe(600);
    const b = istemciYap(
      "resmi_gazete",
      () => {
        throw new TypeError("fetch failed");
      },
      { manifest: kisa },
    );
    expect(ozet(await hataAl(b.istemci.istek("GET", RG))).filter((_, i) => i !== 1)).toEqual(["baglanti_kesildi", BAGLANTI_KESILDI_DEVRE_SN]);
  });
});

// --- sebep eşleme ------------------------------------------------------------------------------------

describe("sebepEsle", () => {
  test("dns_hatasi_baglanti_kesildi", () => {
    expect(sebepEsle(null, agHatasi("ENOTFOUND", "getaddrinfo ENOTFOUND www.resmigazete.gov.tr"), [])).toBe("baglanti_kesildi");
    expect(sebepEsle(null, new Error("Hostname could not be resolved"), [])).toBe("baglanti_kesildi");
    expect(sebepEsle(null, agHatasi("ECONNREFUSED"), [])).toBe("baglanti_kesildi");
    expect(sebepEsle(null, agHatasi("ECONNRESET"), [])).toBe("baglanti_kesildi");
    expect(sebepEsle(null, new TypeError("Network connection lost."), [])).toBe("baglanti_kesildi");
    expect(sebepEsle(null, new TypeError("fetch failed", { cause: new Error("other side closed") }), [])).toBe("baglanti_kesildi");
  });

  test("ssl_hatasi_tls", () => {
    expect(sebepEsle(null, sertifikaHatasi(), [])).toBe("tls");
    expect(sebepEsle(null, new Error("TLS peer's certificate is not trusted; reason = self signed certificate"), [])).toBe("tls");
    expect(sebepEsle(null, new TypeError("fetch failed", { cause: new Error("self signed certificate in certificate chain") }), [])).toBe("tls");
    expect(sebepEsle(null, new Error("SSL handshake failed"), [])).toBe("tls");
    expect(sebepEsle(null, new Error("Hostname/IP does not match certificate's altnames"), [])).toBe("tls");
    expect(sebepEsle(null, new TypeError("fetch failed", { cause: { code: "CERT_HAS_EXPIRED" } }), [])).toBe("tls");
    expect(sebepEsle(null, new TypeError("fetch failed", { cause: { code: "tls_certificate_error" } }), [])).toBe("tls");
  });

  test("tls_kalibi_sozcuk_sinirlarinda_eslesir", () => {
    expect(sebepEsle(null, new TypeError("fetch failed", { cause: { code: "XCERT_HAS_EXPIREDX" } }), [])).toBe("baglanti_kesildi");
  });

  test("tls_el_sikisma_kesilmesi_baglanti_kesildi (EOF/sıfırlama sertifika sorunu değildir)", () => {
    for (const ileti of ["EOF occurred in violation of protocol", "TLS connection closed unexpectedly", "socket hang up", "read ECONNRESET"]) {
      expect(sebepEsle(null, new TypeError("fetch failed", { cause: new Error(ileti) }), []), ileti).toBe("baglanti_kesildi");
    }
  });

  test("rst_zinciri_ve_sertifika_hatasi_tls (neden zinciri üç kademe)", () => {
    const ic = new Error("certificate verify failed");
    const orta = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET", cause: ic });
    const ust = new TypeError("fetch failed", { cause: orta });
    expect(sebepEsle(null, ust, [])).toBe("tls");
  });

  test("neden zinciri döngüsü takılmaz (sınırlı derinlik)", () => {
    const a: { message: string; cause?: unknown } = { message: "a" };
    const b: { message: string; cause?: unknown } = { message: "b", cause: a };
    a.cause = b; // döngü
    expect(sebepEsle(null, Object.assign(new TypeError("fetch failed"), { cause: a }), [])).toBe("baglanti_kesildi");
  });

  test("zaman_asimi_sebebi", () => {
    expect(sebepEsle(null, new DOMException("The operation was aborted due to timeout", "TimeoutError"), [])).toBe("zaman_asimi");
    expect(sebepEsle(null, new DOMException("This operation was aborted", "AbortError"), [])).toBe("zaman_asimi");
    expect(sebepEsle(null, AbortSignal.abort().reason, [])).toBe("zaman_asimi");
  });

  test("diger_istisnalar", () => {
    expect(sebepEsle(null, new TypeError("incorrect header check"), [])).toBe("ayristirma"); // gövde çözme hatası (Python `DecodingError`)
    expect(sebepEsle(null, new TypeError("fetch failed", { cause: { code: "Z_DATA_ERROR" } }), [])).toBe("ayristirma");
    // kaynağa/ağa ait olmayan istisna sınıflandırılmaz (yerel hata)
    for (const yerel of [new RangeError("x"), new URIError("x"), new SyntaxError("x"), "düz dizgi olmayan", 42]) {
      if (typeof yerel === "string") continue; // dizgi fırlatan `fetch` ağ hatası sayılır (aşağıda)
      expect(() => sebepEsle(null, yerel, [])).toThrow();
    }
    expect(() => sebepEsle(null, null, [])).toThrow(); // hata yok
    expect(() => sebepEsle(null, undefined, [])).toThrow();
  });

  test("503_captcha_isaretli_insan_dogrulamasi_isaretsiz_http_503 (R3 I-2)", () => {
    expect(sebepEsle(503, null, ["cf-turnstile"])).toBe("insan_dogrulamasi");
    expect(sebepEsle(503, null, ["header:cf-mitigated"])).toBe("insan_dogrulamasi");
    expect(sebepEsle(503, null, [])).toBe("http_503"); // işaretsiz 503 devre açmaz (geçici sunucu hatası)
    expect(sebepEsle(502, null, ["cf-turnstile"])).toBe("http_502"); // yalnız 403/418/428/503'te belirleyici
  });

  test("418_captcha_isaretli_insan_dogrulamasi_isaretsiz_http_418", () => {
    expect(sebepEsle(418, null, ["data-sitekey"])).toBe("insan_dogrulamasi");
    expect(sebepEsle(418, null, [])).toBe("http_418");
    expect(sebepEsle(403, null, ["isDisplayCaptcha: true"])).toBe("insan_dogrulamasi");
    expect(sebepEsle(403, null, [])).toBe("http_403");
    expect(sebepEsle(428, null, ["reCaptchaTimeout"])).toBe("insan_dogrulamasi");
    expect(sebepEsle(428, null, [])).toBe("http_428");
  });

  test("http_kodu_esleme_tablosu", () => {
    expect(sebepEsle(429, null, [])).toBe("hiz_siniri");
    expect(sebepEsle(429, null, ["data-sitekey"])).toBe("hiz_siniri"); // 429 her zaman hız sınırı
    expect(sebepEsle(404, null, [])).toBe("http_404");
    expect(sebepEsle(404, null, ["data-sitekey"])).toBe("http_404"); // captcha yalnız 403/418/428'de belirleyici
    expect(sebepEsle(500, null, [])).toBe("http_500");
    expect(sebepEsle(503, null, [])).toBe("http_503");
    expect(sebepEsle(304, null, [])).toBe("http_304"); // izlenmeyen yönlendirme
    expect(sebepEsle(200, null, ["data-sitekey"])).toBe("insan_dogrulamasi"); // 200 kodlu captcha sayfası
    expect(() => sebepEsle(200, null, [])).toThrow(); // hata yok
    expect(() => sebepEsle(null, null, [])).toThrow();
  });
});

// --- ağ hataları (istek boyunca) -----------------------------------------------------------------------

describe("ağ hataları", () => {
  test("baglanti_sifirlandi_baglanti_kesildi_ve_devre_30dk", async () => {
    const { istemci, ag } = istemciYap("resmi_gazete", () => {
      throw agHatasi("ECONNRESET", "Connection reset by peer");
    });
    const e = await hataAl(istemci.istek("GET", RG));
    expect([e.sebep, e.retryAfterSn]).toEqual(["baglanti_kesildi", 1800]);
    expect(e.ayrinti).toBe("TypeError"); // yalnız istisna sınıf adı
    expect(ag.cagri).toBe(1);
  });

  test("dns_hatasi_baglanti_kesildi_istek_boyunca", async () => {
    const { istemci } = istemciYap("yargitay", () => {
      throw agHatasi("ENOTFOUND", "getaddrinfo ENOTFOUND karararama-services.yargitay.gov.tr");
    });
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["baglanti_kesildi", 1800]);
  });

  test("ssl_hatasi_tls_istek_boyunca_devre_acmaz", async () => {
    const { istemci } = istemciYap("yargitay", () => {
      throw sertifikaHatasi();
    });
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["tls", null]); // sertifika sorunu kaynağı yormaz: devre açan sebeplerden değil
  });

  test("diger_ssl_hatalari_tls_kalir_ve_devre_acmaz", async () => {
    for (const hata of [sertifikaHatasi(), new Error("SSL handshake failed"), new Error("TLS peer's certificate is not trusted; reason = self signed certificate")]) {
      const { istemci } = istemciYap("yargitay", () => {
        throw hata;
      });
      const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
      expect([e.sebep, e.retryAfterSn]).toEqual(["tls", null]);
    }
  });

  test("rst_zinciri_ve_sertifika_hatasi_tls_ve_devre_acmaz", async () => {
    const hata = new TypeError("fetch failed", { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET", cause: new Error("certificate verify failed") }) });
    const { istemci } = istemciYap("yargitay", () => {
      throw hata;
    });
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["tls", null]);
  });

  test("tls_el_sikisma_kesilmesi_baglanti_kesildi_ve_30dk_devre", async () => {
    const { istemci } = istemciYap("yargitay", () => {
      throw new TypeError("fetch failed", { cause: new Error("EOF occurred in violation of protocol") });
    });
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["baglanti_kesildi", 1800]);
  });

  test.each([
    ["ECONNREFUSED"],
    ["ECONNRESET"],
    ["ECONNABORTED"],
    ["EPIPE"],
    ["ENOTFOUND"],
    ["ENETUNREACH"],
    ["EHOSTUNREACH"],
  ])("ag_hatalari_baglanti_kesildi_ve_devre_acar: %s", async (kod) => {
    const { istemci } = istemciYap("yargitay", () => {
      throw agHatasi(kod);
    });
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["baglanti_kesildi", 1800]);
  });

  test("httpx_ag_hatasi_baska_oserror_neden_olsa_da_baglanti_kesildi (Error + ENETUNREACH nedeni)", async () => {
    const { istemci } = istemciYap("yargitay", () => {
      throw Object.assign(new Error("ag"), { cause: Object.assign(new Error("Network is unreachable"), { code: "ENETUNREACH" }) });
    });
    expect((await hataAl(istemci.jsonAl("GET", YARGITAY))).sebep).toBe("baglanti_kesildi");
  });

  test.each([new RangeError("x"), new SyntaxError("y"), new URIError("z")])("yerel_os_hatasi_yerel_hata_ve_devre_acmaz: %s", async (hata) => {
    const { istemci } = istemciYap("yargitay", () => {
      throw hata;
    });
    expect(ozet(await hataAl(istemci.jsonAl("GET", YARGITAY)))).toEqual(["ayristirma", "yerel_hata", null]);
  });

  test("ag_hatasi_gunlugu_ve_hata_ayrintisi_url_icermez", async () => {
    const { istemci, gunluk } = istemciYap("yargitay", (i) => {
      throw new TypeError(`baglanti kurulamadi: ${i.url}`); // istisna metni URL içerir
    });
    const e = await hataAl(istemci.jsonAl("GET", `${YARGITAY}?searchText=gizli`));
    expect(String(e)).not.toContain("gizli");
    expect(String(e)).not.toContain("searchText");
    expect(JSON.stringify(gunluk)).not.toContain("gizli");
  });

  test("toplam_zaman_asimi_zaman_asimi_sebebi (fetch sinyale uyar)", async () => {
    const { istemci } = istemciYap(
      "yargitay",
      (_i, _s, init) =>
        new Promise<Response>((_, reddet) => {
          init.signal?.addEventListener("abort", () => reddet(init.signal?.reason));
        }),
      { zamanAsimiMs: 50 },
    );
    const e = await hataAl(istemci.istek("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["zaman_asimi", null]); // devre açan sebep değil
  });

  test("zaman aşımı: sinyali yok sayan ya da hiç dönmeyen fetch de düşer", async () => {
    const { istemci } = istemciYap("yargitay", () => new Promise<Response>(() => undefined), { zamanAsimiMs: 50 });
    expect((await hataAl(istemci.istek("GET", YARGITAY))).sebep).toBe("zaman_asimi");
  });

  test("zaman aşımı gövde okumayı da kapsar (başlık geldi, gövde akmıyor)", async () => {
    const takili = new ReadableStream<Uint8Array>({
      start(k) {
        k.enqueue(enc.encode("ilk"));
      },
      pull: () => new Promise<void>(() => undefined), // ikinci parça hiç gelmez
    });
    const { istemci } = istemciYap("yargitay", () => new Response(takili, { status: 200 }), { zamanAsimiMs: 50 });
    expect((await hataAl(istemci.istek("GET", YARGITAY))).sebep).toBe("zaman_asimi");
  });

  test("geç dönen yanıtın gövdesi zaman aşımından sonra bırakılır", async () => {
    let iptal = false;
    const akis = new ReadableStream<Uint8Array>({
      pull: () => new Promise<void>(() => undefined),
      cancel: () => {
        iptal = true;
      },
    });
    const { istemci } = istemciYap(
      "yargitay",
      () => new Promise<Response>((coz) => setTimeout(() => coz(new Response(akis, { status: 200 })), 120)),
      { zamanAsimiMs: 30 },
    );
    expect((await hataAl(istemci.istek("GET", YARGITAY))).sebep).toBe("zaman_asimi");
    await new Promise((r) => setTimeout(r, 200));
    expect(iptal).toBe(true);
  });

  test("20 sn zaman aşımı, redirect=manual ve UA ile kurulur", async () => {
    expect(ZAMAN_ASIMI_MS).toBe(20_000);
    const { istemci, ag } = istemciYap("yargitay", () => html("<p>x</p>"));
    await istemci.istek("GET", YARGITAY);
    expect(ag.istekler[0].redirect).toBe("manual"); // yönlendirmeleri istemci elle, host denetimiyle izler
    expect(ag.istekler[0].basliklar.get("user-agent")).toBe(UA);
  });

  test("fetchFn_enjekte_edilebilir (transport_enjekte_edilebilir)", async () => {
    const { istemci, ag } = istemciYap("yargitay", () => jsonYanit({ enjekte: true }));
    const y = await istemci.jsonAl("GET", YARGITAY);
    expect(y.json).toEqual({ enjekte: true });
    expect(ag.istekler.map((i) => i.url)).toEqual([YARGITAY]);
  });

  test("kapat_tekrar_cagrilabilir_ve_sonra_yeniden_acilir", async () => {
    const { istemci } = istemciYap("yargitay", () => html("<p>x</p>"));
    await istemci.kapat(); // hiç açılmadan kapatmak zararsız
    await istemci.istek("GET", YARGITAY);
    await istemci.kapat();
    await istemci.kapat();
    await istemci.istek("GET", YARGITAY);
  });
});

// --- hata_isaretleri -----------------------------------------------------------------------------------

// Son inceleme 1 M-1: hata yanıtının (≥ 400) durum kodu ve `Retry-After`'ı başlıklarla gelir. Gövdesi takılınca ya da kesilince ikisi de atılıyordu: 429 devreyi açmıyor, kanarya
// `Retry-After` görmeden 60 sn sonra yeniden deniyordu. Gövde yalnız işaret taraması içindir; okunamaması yanıtı yutmaz.
describe("gövdesi yarıda kalan hata yanıtı", () => {
  const MANIFEST_DEVRE_SN = manifestAl("yargitay").devre_kesici_sn;
  /** `ilk` baytlarını verir, sonra hiç parça üretmez ve kapanmaz. */
  const takilan = (ilk = "ilk", iptalde: () => void = () => undefined): ReadableStream<Uint8Array> =>
    new ReadableStream<Uint8Array>({
      start(k) {
        k.enqueue(enc.encode(ilk));
      },
      pull: () => new Promise<void>(() => undefined),
      cancel: iptalde,
    });
  /** `ilk` baytlarını verir, sonra `hata` ile düşer (varsayılan: karşı taraf bağlantıyı kesti). */
  const kesilen = (ilk = "ilk", hata: unknown = new TypeError("terminated", { cause: Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" }) })): ReadableStream<Uint8Array> => {
    let verildi = false;
    return new ReadableStream<Uint8Array>({
      pull(k) {
        if (verildi) {
          k.error(hata);
          return;
        }
        verildi = true;
        k.enqueue(enc.encode(ilk));
      },
    });
  };
  const yanit = (govde: ReadableStream<Uint8Array>, durum: number, basliklar: Record<string, string> = {}): Response =>
    new Response(govde, { status: durum, headers: { "content-type": "text/html", ...basliklar } });
  const kisa = { zamanAsimiMs: 50 };

  test.each<[number, Record<string, string>, [string, string, number | null]]>([
    [503, { "retry-after": "3600" }, ["http_503", "HTTP 503", 3600]],
    [503, {}, ["http_503", "HTTP 503", null]],
    [429, { "retry-after": "7200" }, ["hiz_siniri", "HTTP 429", 7200]],
    [429, {}, ["hiz_siniri", "HTTP 429", MANIFEST_DEVRE_SN]],
    [403, {}, ["http_403", "HTTP 403", MANIFEST_DEVRE_SN]],
  ])("gövde TAKILIRSA (20 sn dolarsa) durum kodu ve Retry-After korunur: %i %j", async (durum, basliklar, beklenen) => {
    let birakildi = false;
    const { istemci, ag, gunluk } = istemciYap("yargitay", () => yanit(takilan("ilk", () => { birakildi = true; }), durum, basliklar), kisa);
    expect(ozet(await hataAl(istemci.istek("GET", YARGITAY)))).toEqual(beklenen);
    expect(ag.cagri).toBe(1);
    expect(birakildi).toBe(true); // bağlantı açık bırakılmaz
    expect(gunluk.at(-1)).toMatchObject({ olay: "istek", sebep: beklenen[0], bayt: 3 }); // günlükte de gerçek sebep ve okunan bayt
  });

  test("takılan gövdenin okunabilen kısmındaki işaretler geçerlidir: captcha sayfası ve hata etiketi", async () => {
    const captcha = istemciYap("yargitay", () => yanit(takilan("<script>window._cf_chl_opt={};</script>"), 503, { "retry-after": "30" }), kisa);
    expect((await hataAl(captcha.istemci.istek("GET", YARGITAY))).sebep).toBe("insan_dogrulamasi");
    const etiket = istemciYap("bedesten", () => yanit(takilan('{"service":"cm-service"'), 404), kisa);
    expect(ozet(await hataAl(etiket.istemci.istek("GET", BEDESTEN_BELGE, { hataIsaretleri: { 404: { "cm-service": "belge_servisi" } } })))).toEqual(["http_404", "belge_servisi", null]);
  });

  test("çözülemeyen (bozuk sıkıştırılmış) 429 gövdesi de hız sınırıdır, ayrıştırma hatası değil", async () => {
    const bozuk = new TypeError("terminated", { cause: Object.assign(new Error("incorrect header check"), { code: "Z_DATA_ERROR" }) });
    const { istemci } = istemciYap("yargitay", () => yanit(kesilen("ilk", bozuk), 429, { "retry-after": "7200" }));
    expect(ozet(await hataAl(istemci.istek("GET", YARGITAY)))).toEqual(["hiz_siniri", "HTTP 429", 7200]);
  });

  test.each<[number, Record<string, string>, number]>([
    [429, { "retry-after": "7200" }, 7200],
    [503, { "retry-after": "3600" }, 3600],
    [503, { "retry-after": "60" }, BAGLANTI_KESILDI_DEVRE_SN],
    [503, {}, BAGLANTI_KESILDI_DEVRE_SN],
  ])("gövde KESİLİRSE baglanti_kesildi (≥ 30 dk devre) kalır; daha uzun Retry-After'a uyulur: %i %j", async (durum, basliklar, sure) => {
    const { istemci } = istemciYap("yargitay", () => yanit(kesilen(), durum, basliklar));
    const e = await hataAl(istemci.istek("GET", YARGITAY));
    expect(ozet(e)).toEqual(["baglanti_kesildi", "TypeError", sure]);
    expect(e.kaynakRetryAfterSn).toBe(basliklar["retry-after"] === undefined ? null : Number(basliklar["retry-after"])); // 30 dk tabanı ham değeri ezmez
  });

  test("yönlendirme yanıtı: takılan gövdeyle izlenmez (zaman_asimi, tek istek); bildirdiyse Retry-After'ı taşınır", async () => {
    const sade = istemciYap("yargitay", () => yanit(takilan(), 302, { location: YARGITAY }), kisa);
    expect(ozet(await hataAl(sade.istemci.istek("GET", YARGITAY)))).toEqual(["zaman_asimi", "TimeoutError", null]);
    expect(sade.ag.cagri).toBe(1);
    const bekle = istemciYap("yargitay", () => yanit(takilan(), 302, { location: YARGITAY, "retry-after": "3600" }), kisa);
    expect(ozet(await hataAl(bekle.istemci.istek("GET", YARGITAY)))).toEqual(["zaman_asimi", "TimeoutError", 3600]);
  });

  test("başarılı yanıtın yarım gövdesi kimseye verilmez ve sebebi değişmez (başlıktaki Retry-After sayılmaz)", async () => {
    const takili = istemciYap("yargitay", () => yanit(takilan(), 200, { "retry-after": "3600" }), kisa);
    expect(ozet(await hataAl(takili.istemci.istek("GET", YARGITAY)))).toEqual(["zaman_asimi", "TimeoutError", null]);
    const kesik = istemciYap("yargitay", () => yanit(kesilen(), 200, { "retry-after": "7200" }));
    expect(ozet(await hataAl(kesik.istemci.istek("GET", YARGITAY)))).toEqual(["baglanti_kesildi", "TypeError", BAGLANTI_KESILDI_DEVRE_SN]);
  });
});

describe("hata_isaretleri", () => {
  const CM_SERVICE_GOVDESI = '{"status":404,"error":"Not Found","message":"cm-service 404 NOT_FOUND"}';
  const CM_SERVICE_404 = { 404: { "cm-service": "belge_servisi" } };
  const yanit = (kod: number, metin: string) => (): Response => new Response(metin, { status: kod });

  test("hata_isaretleri_govdede_isaret_varsa_ayrinti_etikete_doner", async () => {
    const { istemci } = istemciYap("bedesten", yanit(404, CM_SERVICE_GOVDESI));
    const e = await hataAl(istemci.jsonAl("POST", BEDESTEN_BELGE, { json: { x: 1 }, hataIsaretleri: CM_SERVICE_404 }));
    expect(ozet(e)).toEqual(["http_404", "belge_servisi", null]);
    expect(String(e)).not.toContain("cm-service"); // gövde metni değil, çağıranın etiketi yazılır
  });

  test("hata_isaretleri_buyuk_kucuk_harf_duyarsizdir", async () => {
    const { istemci } = istemciYap("bedesten", yanit(404, "CM-SERVICE 404"));
    expect((await hataAl(istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: CM_SERVICE_404 }))).ayrinti).toBe("belge_servisi");
  });

  test("hata_isareti_yoksa_ya_da_verilmemisse_ayrinti_degismez", async () => {
    const a = istemciYap("bedesten", yanit(404, "baska bir hata"));
    expect(ozet(await hataAl(a.istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: CM_SERVICE_404 })))).toEqual(["http_404", "HTTP 404", null]);
    const b = istemciYap("bedesten", yanit(404, CM_SERVICE_GOVDESI));
    const e = await hataAl(b.istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {} }));
    expect([e.sebep, e.ayrinti]).toEqual(["http_404", "HTTP 404"]);
  });

  test.each([
    [429, "hiz_siniri"],
    [403, "http_403"],
  ])("hata_isaretleri_devre_acan_hatalarin_ayrintisini_degistirmez: %i", async (kod, sebep) => {
    const { istemci } = istemciYap("bedesten", yanit(kod, CM_SERVICE_GOVDESI));
    const e = await hataAl(istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: CM_SERVICE_404 }));
    expect([e.sebep, e.ayrinti]).toEqual([sebep, `HTTP ${kod}`]);
  });

  test.each([500, 502, 503, 400, 410])("hata_isaretleri_yalniz_verilen_durum_koduna_uygulanir: %i", async (kod) => {
    // İşaret 404'e bağlıdır: `cm-service` geçen 500/502 düz `http_5xx` kalır (etiket yalnız 404'te).
    const { istemci } = istemciYap("bedesten", yanit(kod, CM_SERVICE_GOVDESI));
    const e = await hataAl(istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: CM_SERVICE_404 }));
    expect([e.sebep, e.ayrinti]).toEqual([`http_${kod}`, `HTTP ${kod}`]);
  });

  test("hata_isaretleri_birden_cok_durum_kodu_ve_isaret", async () => {
    const isaretler = { 404: { "yok-servis": "servis_yok", "cm-service": "belge_servisi" }, 410: { "cm-service": "kaldirildi" } };
    const a = istemciYap("bedesten", yanit(410, "cm-service"));
    expect(ozet(await hataAl(a.istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: isaretler })))).toEqual(["http_410", "kaldirildi", null]);
    const b = istemciYap("bedesten", yanit(404, "yok-servis ve cm-service"));
    expect((await hataAl(b.istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: isaretler }))).ayrinti).toBe("servis_yok"); // ilk eşleşen (ekleme sırası)
  });

  test.each<[string, unknown]>([
    ["ASCII olmayan işaret: gövde latin-1 çözüldüğü için eşleşemez", { 404: { "çm-service": "belge_servisi" } }],
    ["ASCII olmayan işaret (noktasız ı)", { 404: { "cm-servıce": "belge_servisi" } }],
    ["bir işaret geçerli, biri ASCII değil", { 404: { "cm-service": "belge_servisi", ğ: "etiket" } }],
    ["boş işaret her gövdeyle eşleşirdi", { 404: { "": "belge_servisi" } }],
    ["boş etiket", { 404: { "cm-service": "" } }],
    ["etiket null", { 404: { "cm-service": null } }],
    ["etiket sayı", { 404: { "cm-service": 7 } }],
    ["anahtar HTTP durum kodu (sayı) olmalı", { abc: { "cm-service": "belge_servisi" } }],
    ["anahtar negatif/ondalık", { "-404": { "cm-service": "x" } }],
    ["yalnız hata kodları (≥300): 200", { 200: { "cm-service": "belge_servisi" } }],
    ["yalnız hata kodları (≥300): 299", { 299: { "cm-service": "belge_servisi" } }],
    ["700", { 700: { "cm-service": "belge_servisi" } }],
    ["değer nesne değil", { 404: "cm-service" }],
    ["boş işaret nesnesi", { 404: {} }],
    ["dizi işaret nesnesi", { 404: ["cm-service"] }],
    ["eski düz biçim", { "cm-service": "belge_servisi" }],
    ["üst düzey dizi", [404]],
    ["üst düzey dizgi", "404"],
  ])("hata_isaretleri_bozuksa_istek_atilmadan_value_error: %s", async (_ad, bozuk) => {
    const { istemci, ag } = istemciYap("bedesten", yanit(404, CM_SERVICE_GOVDESI));
    await expect(istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: bozuk as never })).rejects.toThrow(/hataIsaretleri/);
    await expect(istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: bozuk as never })).rejects.toBeInstanceOf(TypeError);
    expect(ag.cagri).toBe(0); // çağıran hatası: ağa çıkılmaz
  });

  test("hata_isaretleri_bos_sozluk_ya_da_none_kabul_edilir", async () => {
    for (const bos_ of [undefined, {}]) {
      const { istemci } = istemciYap("bedesten", yanit(404, CM_SERVICE_GOVDESI));
      const e = await hataAl(istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: bos_ }));
      expect(e.ayrinti).toBe("HTTP 404");
    }
    expect(hataIsaretleriniDenetle(null).size).toBe(0);
  });

  test("hata_isaretleri_basarili_yaniti_etkilemez", async () => {
    const { istemci } = istemciYap("bedesten", () => jsonYanit({ data: { content: "cm-service" } }));
    const y = await istemci.jsonAl("POST", BEDESTEN_BELGE, { json: {}, hataIsaretleri: CM_SERVICE_404 });
    expect(y.json).toEqual({ data: { content: "cm-service" } });
  });

  test("hataIsaretleriniDenetle işaretleri küçük harfe çevirip kopyalar", () => {
    const sonuc = hataIsaretleriniDenetle({ 404: { "CM-Service": "belge_servisi" } });
    expect([...sonuc.get(404)!]).toEqual([["cm-service", "belge_servisi"]]);
  });
});

// --- sahte başarı, captcha ve kodlama (istek boyunca) ---------------------------------------------------

describe("sahte başarı ve captcha", () => {
  test("404_html_yonlendirmesi_ayristirma_istek_boyunca", async () => {
    const { istemci } = istemciYap("resmi_gazete", (_i, sira) =>
      sira === 0 ? yonlendir(302, "https://www.resmigazete.gov.tr/404.html") : html("<html>Sayfa bulunamadı</html>"),
    );
    const e = await hataAl(istemci.metinAl("GET", RG));
    expect([e.sebep, e.ayrinti, e.retryAfterSn]).toEqual(["ayristirma", "sahte_basari", null]); // sahte başarı devre açmaz
  });

  test("json_beklenirken_html_ayristirma_istek_boyunca", async () => {
    const { istemci } = istemciYap("yargitay", () => html("<!DOCTYPE html><html>Hata</html>"));
    const e = await hataAl(istemci.jsonAl("POST", YARGITAY, { json: { a: 1 } }));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "sahte_basari"]);
  });

  test("json_beklenirken_bozuk_json_ayristirma", async () => {
    const { istemci } = istemciYap("yargitay", () => new Response('{"a": ', { headers: { "content-type": "application/json" } }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "json_degil"]);
  });

  test("cok_derin_json_recursion_hatasi_ayristirma", async () => {
    // Python `json.loads` 200 000 düzeyde RecursionError verir ve `json_degil` olur; V8 `JSON.parse` vermez, bu yüzden açık derinlik sınırı vardır.
    const govde = "[".repeat(200_000) + "]".repeat(200_000);
    const { istemci } = istemciYap("yargitay", () => new Response(govde, { headers: { "content-type": "application/json" } }));
    const e = await hataAl(istemci.istek("GET", YARGITAY, { beklenen: "json" }));
    expect(ozet(e)).toEqual(["ayristirma", "json_degil", null]); // devre açmaz
  });

  test("json_derinlik_siniri_tam_sinirda_gecer_bir_fazlasi_json_degil", async () => {
    const derin = (n: number): string => "[".repeat(n) + "]".repeat(n);
    const tam = istemciYap("yargitay", () => new Response(derin(JSON_AZAMI_DERINLIK), { headers: { "content-type": "application/json" } }));
    expect((await tam.istemci.jsonAl("GET", YARGITAY)).json).not.toBeUndefined();
    const fazla = istemciYap("yargitay", () => new Response(derin(JSON_AZAMI_DERINLIK + 1), { headers: { "content-type": "application/json" } }));
    expect(ozet(await hataAl(fazla.istemci.jsonAl("GET", YARGITAY)))).toEqual(["ayristirma", "json_degil", null]);
    // nesne ve dizi iç içeliği birlikte sayılır
    const karisik = '{"a":['.repeat(JSON_AZAMI_DERINLIK / 2 + 1) + "0" + "]}".repeat(JSON_AZAMI_DERINLIK / 2 + 1);
    const k = istemciYap("yargitay", () => new Response(karisik, { headers: { "content-type": "application/json" } }));
    expect(ozet(await hataAl(k.istemci.jsonAl("GET", YARGITAY)))).toEqual(["ayristirma", "json_degil", null]);
  });

  test("cok_derin_json_ayristiriciya_hic_verilmez", async () => {
    const govde = "[".repeat(50_000) + "]".repeat(50_000);
    const { istemci } = istemciYap("yargitay", () => new Response(govde, { headers: { "content-type": "application/json" } }));
    const ayristir = vi.spyOn(JSON, "parse");
    try {
      await hataAl(istemci.jsonAl("GET", YARGITAY));
      expect(ayristir).not.toHaveBeenCalled();
    } finally {
      ayristir.mockRestore();
    }
  });

  test("metinAl_ve_html_beklerken_derin_ic_ice_gövde_json_sayilmaz", async () => {
    // derinlik sınırı yalnız `beklenen: "json"` içindir
    const govde = "<html>" + "[".repeat(5000) + "</html>";
    const { istemci } = istemciYap("yargitay", () => html(govde));
    expect((await istemci.metinAl("GET", YARGITAY)).metin).toBe(govde);
  });

  describe("jsonCokDerinMi", () => {
    test("dizge_icindeki_parantezler_ve_kacisli_tirnaklar_sayilmaz", () => {
      expect(jsonCokDerinMi('"' + "[".repeat(5000) + '"', 10)).toBe(false);
      expect(jsonCokDerinMi('{"a":"' + "{[".repeat(5000) + '"}', 10)).toBe(false);
      // kaçışlı tırnak dizgeyi kapatmaz: sonrası hâlâ dizge içindedir
      expect(jsonCokDerinMi('"\\"' + "[".repeat(50) + '"', 10)).toBe(false);
      // ters bölünün kendisi kaçışlıysa (\\) tırnak dizgeyi kapatır: sonrası kod
      expect(jsonCokDerinMi('"\\\\"' + "[".repeat(50), 10)).toBe(true);
    });

    test("kardesler_ve_kapanan_ust_duzeyler_birikmez", () => {
      expect(jsonCokDerinMi("[" + "[],".repeat(100_000) + "[]]", 3)).toBe(false);
      expect(jsonCokDerinMi("[[[]]]", 3)).toBe(false);
      expect(jsonCokDerinMi("[[[[]]]]", 3)).toBe(true);
      // fazla kapanan parantez derinliği negatife çekmez (geçersiz JSON zaten json_degil olur)
      expect(jsonCokDerinMi("]]]]" + "[[[", 3)).toBe(false);
      expect(jsonCokDerinMi("]]]]" + "[[[[", 3)).toBe(true);
    });

    test("varsayilan_sinir_JSON_AZAMI_DERINLIK_ve_bos_metin", () => {
      expect(JSON_AZAMI_DERINLIK).toBe(1000);
      expect(jsonCokDerinMi("")).toBe(false);
      expect(jsonCokDerinMi("[".repeat(1000))).toBe(false);
      expect(jsonCokDerinMi("[".repeat(1001))).toBe(true);
    });

    test("gercekci_buyuk_govde_tek_geciste_hizli_taranir", () => {
      const kayit = '{"id":"123","metin":"Karar [özet] {not} \\"alıntı\\"","liste":[1,2,3,{"x":[]}]},';
      const govde = "[" + kayit.repeat(Math.ceil((20 * 1024 * 1024) / kayit.length)) + "0]";
      let ms = Infinity;
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        expect(jsonCokDerinMi(govde)).toBe(false);
        ms = Math.min(ms, performance.now() - t);
      }
      expect(ms).toBeLessThan(1000); // 20 MiB; ölçülen onlarca ms
    });
  });

  test("isDisplayCaptcha_true_insan_dogrulamasi_istek_boyunca", async () => {
    // 200 kodlu sayfa bile olsa captcha işareti görülünce durulur ve devre açılır (bekçiye 120 sn bildirilir)
    const { istemci } = istemciYap("mevzuat_gov", () => html('<html><p id="isDisplayCaptcha">true</p></html>'));
    const e = await hataAl(istemci.metinAl("GET", MEVZUAT));
    expect([e.sebep, e.retryAfterSn]).toEqual(["insan_dogrulamasi", 120]);
  });

  test("isDisplayCaptcha_false_normal_sayfadir", async () => {
    const { istemci } = istemciYap("mevzuat_gov", () => html('<html><p id="isDisplayCaptcha">false</p><p>Madde 1</p></html>'));
    expect((await istemci.metinAl("GET", MEVZUAT)).metin).toContain("Madde 1");
  });

  test("captcha_basligi_insan_dogrulamasi", async () => {
    const { istemci } = istemciYap("mevzuat_gov", () => new Response("yasak", { status: 403, headers: { "x-captcha-verified": "false" } }));
    expect((await hataAl(istemci.metinAl("GET", MEVZUAT))).sebep).toBe("insan_dogrulamasi");
  });

  test("sahte_basari_200_waf", async () => {
    // Review Focus 4: 200 dönen WAF/CAPTCHA sayfası sonuç olarak ayrıştırılmaz; `insan_dogrulamasi` döner.
    const sayfalar = [
      '<html><body><div class="g-recaptcha" data-sitekey="6Lc"></div></body></html>',
      '<html><p id="isDisplayCaptcha">true</p></html>',
      "<script>reCaptchaTimeout()</script>",
      '{"isDisplayCaptcha": true, "x": 1}',
      '{"FMTE": "DisplayCaptcha"}',
    ];
    for (const sayfa of sayfalar) {
      for (const cagri of ["metinAl", "jsonAl", "istek"] as const) {
        const { istemci } = istemciYap("yargitay", () => html(sayfa));
        const e = await hataAl(istemci[cagri]("GET", YARGITAY));
        expect([e.sebep, e.ayrinti?.startsWith("HTTP 200; isaret: ")], `${cagri}: ${sayfa}`).toEqual(["insan_dogrulamasi", true]);
      }
    }
    // JSON yanıtı olarak ayrıştırılabilse bile (200 + `application/json` + captcha bayrağı) sonuç sayılmaz
    const json = istemciYap("yargitay", () => jsonYanit({ isDisplayCaptcha: true, content: [{ id: "1" }] }));
    expect((await hataAl(json.istemci.jsonAl("GET", YARGITAY))).sebep).toBe("insan_dogrulamasi");
  });

  test("x_captcha_basligi_normal_200de_isaret_degildir", async () => {
    const { istemci } = istemciYap("mevzuat_gov", () => html("<p>Madde 1</p>", 200, { "x-captcha-verified": "false" }));
    expect((await istemci.metinAl("GET", MEVZUAT)).metin).toContain("Madde 1");
  });

  test.each([
    [403, "insan_dogrulamasi"],
    [418, "insan_dogrulamasi"],
    [428, "insan_dogrulamasi"],
    [429, "hiz_siniri"],
  ])("x_captcha_basligi_engel_kodlarinda_isarettir: %i", async (kod, sebep) => {
    const { istemci } = istemciYap("mevzuat_gov", () => new Response("engel", { status: kod, headers: { "x-captcha-verified": "false" } }));
    const e = await hataAl(istemci.metinAl("GET", MEVZUAT));
    expect(e.sebep).toBe(sebep);
    if (kod !== 429) expect(e.ayrinti).toContain("x-captcha-verified");
  });

  test.each([404, 500])("x_captcha_basligi_diger_hata_kodlarinda_isaret_degildir: %i", async (kod) => {
    const { istemci } = istemciYap("mevzuat_gov", () => new Response("hata", { status: kod, headers: { "x-captcha-verified": "false" } }));
    expect((await hataAl(istemci.metinAl("GET", MEVZUAT))).sebep).toBe(`http_${kod}`);
  });

  test("x_captcha_baslikli_200de_govde_isareti_yine_durdurur", async () => {
    const { istemci } = istemciYap("mevzuat_gov", () => html('<div data-sitekey="k"></div>', 200, { "x-captcha-verified": "false" }));
    expect((await hataAl(istemci.metinAl("GET", MEVZUAT))).sebep).toBe("insan_dogrulamasi");
  });

  test("html_windows_1254_icerik_turu_ile_cozulur", async () => {
    const govde = `<html><body>${"İstanbul ığdır şöyle çok güzel. ".repeat(20)}</body></html>`;
    // windows-1254 bayt: tabloyu tersine çevirmek yerine fixture baytlarıyla da sınanır (aşağıdaki rg testi)
    const kodlu = Uint8Array.from(govde, (c) => {
      const harita: Record<string, number> = { İ: 0xdd, ı: 0xfd, ş: 0xfe, ö: 0xf6, ç: 0xe7, ü: 0xfc, ğ: 0xf0 };
      return harita[c] ?? c.charCodeAt(0);
    });
    const { istemci } = istemciYap("resmi_gazete", () => bayt(kodlu, 200, { "content-type": "text/html; charset=windows-1254" }));
    expect((await istemci.metinAl("GET", RG)).metin).toBe(govde);
  });

  test("mojibake_ayristirma_kodlama_istek_boyunca", async () => {
    const dogru = enc.encode("Çağrı ışığı İstanbul şöyle üç. ".repeat(20));
    const bozuk = enc.encode(String.fromCharCode(...dogru)); // UTF-8'i latin-1 sanıp yeniden UTF-8'e çevirmek
    const { istemci } = istemciYap("resmi_gazete", () => bayt(bozuk, 200, { "content-type": "text/html; charset=utf-8" }));
    const e = await hataAl(istemci.metinAl("GET", RG));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "kodlama"]);
  });

  test("rg_fihrist_baslikta_charset_yok", async () => {
    // Review Focus 1 (istemci düzeyi): Resmî Gazete fihristi windows-1254'tür, başlıkta charset YOK; kodlama yalnız `<meta>`'dadır.
    const ham = fixtureOku("rg", "sentetik_fihrist_20261218.htm");
    const { istemci } = istemciYap("resmi_gazete", () => bayt(ham, 200, { "content-type": "text/html" }));
    const y = await istemci.metinAl("GET", RG);
    expect(y.metin).toContain("Resmî Gazete");
    expect(y.metin).toContain("Aralık");
    expect(y.metin).not.toContain("\ufffd");
    expect(y.bayt).toEqual(ham); // ham bayt aynen korunur
    // başlık hiç içerik türü taşımasa da sonuç aynıdır
    const yok = istemciYap("resmi_gazete", () => bayt(ham, 200));
    expect((await yok.istemci.metinAl("GET", RG)).metin).toBe(y.metin);
  });
});

// --- Yanit ---------------------------------------------------------------------------------------------

describe("Yanit", () => {
  test("yanit_alanlari_json", async () => {
    const { istemci } = istemciYap("yargitay", () => jsonYanit({ content: [{ id: "1" }], totalElements: 1 }, 200, { "x-deneme": "1" }));
    const y = await istemci.jsonAl("GET", YARGITAY);
    expect(y.durum).toBe(200);
    expect(y.sonUrl).toBe(YARGITAY);
    expect(y.json).toEqual({ content: [{ id: "1" }], totalElements: 1 });
    expect(JSON.parse(y.metin)).toEqual(y.json);
    expect(JSON.parse(dec.decode(y.bayt))).toEqual(y.json);
    expect(y.basliklar.get("x-deneme")).toBe("1");
    expect(y.basliklar.get("X-Deneme")).toBe("1"); // büyük/küçük harf duyarsız
  });

  test("yanit_bayt_ve_html", async () => {
    const ikili = Uint8Array.of(...enc.encode("%PDF-1.4\n"), 0xff, 0xfe, 0x00, ...enc.encode("ikili"));
    const a = istemciYap("mevzuat_gov", () => bayt(ikili, 200, { "content-type": "application/pdf" }));
    const y = await a.istemci.istek("GET", MEVZUAT);
    expect(y.bayt).toEqual(ikili);
    expect("metin" in y).toBe(false); // bayt beklenirken metin/json yok
    expect("json" in y).toBe(false);

    const b = istemciYap("resmi_gazete", () => html("<html><body>Merhaba</body></html>"));
    const h = await b.istemci.metinAl("GET", RG);
    expect(h.metin).toContain("Merhaba");
    expect("json" in h).toBe(false);
  });

  test("yanit_son_url_yonlendirmeyi_izler", async () => {
    const { istemci } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(301, "https://www.resmigazete.gov.tr/yeni") : html("<p>tamam</p>")));
    expect((await istemci.metinAl("GET", RG)).sonUrl).toBe("https://www.resmigazete.gov.tr/yeni");
  });

  test("içerik kodlama başlıkları okunmuş gövdeyi anlatmadığı için çıkarılır; diğerleri korunur", async () => {
    const { istemci } = istemciYap("yargitay", () => html("<p>x</p>", 200, { "content-encoding": "gzip", "x-baska": "1", "set-cookie": "a=1" }));
    const y = await istemci.metinAl("GET", YARGITAY);
    for (const ad of ["content-encoding", "content-length", "transfer-encoding"]) expect(y.basliklar.has(ad)).toBe(false);
    expect(y.basliklar.get("x-baska")).toBe("1");
    expect(y.basliklar.get("content-type")).toBe("text/html; charset=utf-8");
  });
});

// --- istek gövdesi, başlıklar, çerezler -------------------------------------------------------------------

describe("istek gövdesi ve başlıklar", () => {
  test("ua_gonderilir_ve_cagiran_ezemez", async () => {
    const { istemci, ag } = istemciYap("yargitay", () => html("<p>tamam</p>"));
    await istemci.istek("GET", YARGITAY, { basliklar: { Referer: "https://yargitay.test/", "X-Ozel": "1" } });
    expect(ag.istekler[0].basliklar.get("user-agent")).toBe(UA);
    expect(ag.istekler[0].basliklar.get("referer")).toBe("https://yargitay.test/");
    expect(ag.istekler[0].basliklar.get("x-ozel")).toBe("1");
    const yasakBasliklar: Record<string, string>[] = [{ "User-Agent": "Mozilla/5.0" }, { "user-agent": "x" }];
    for (const baslik of yasakBasliklar) {
      await expect(istemci.istek("GET", YARGITAY, { basliklar: baslik })).rejects.toThrow(/User-Agent/);
    }
    expect(ag.cagri).toBe(1); // reddedilen istek hiç gönderilmedi
  });

  test("json_ve_ham_bayt_govde", async () => {
    const { istemci, ag } = istemciYap("aym", () => jsonYanit({ tamam: true }));
    await istemci.jsonAl("POST", AYM_ARAMA, { json: { sorgu: "kira" } });
    expect(JSON.parse(dec.decode(ag.istekler[0].govde!))).toEqual({ sorgu: "kira" });
    expect(ag.istekler[0].basliklar.get("content-type")).toBe("application/json");

    const ham = enc.encode('{"query":"şüphe"}');
    await istemci.jsonAl("POST", AYM_ARAMA, { govde: '{"query":"şüphe"}', basliklar: { "Content-Type": "application/json" } });
    expect(ag.istekler[1].govde).toEqual(ham); // ham UTF-8 bayt aynen gider
    expect(ag.istekler[1].basliklar.get("content-type")).toBe("application/json");

    await istemci.jsonAl("POST", AYM_ARAMA, { govde: "a=b" });
    expect(ag.istekler[2].govde).toEqual(enc.encode("a=b"));
    expect(ag.istekler[2].basliklar.has("content-type")).toBe(false); // fetch'in kendiliğinden `text/plain` eklemesi engellenir (bayt gövde)

    await expect(istemci.jsonAl("POST", "https://kararlarbilgibankasi.anayasa.gov.tr/x", { json: {}, govde: "x" })).rejects.toThrow(/json ve govde/);
  });

  test("cagiran_hatasi_olan_value_error_yine_yayilir", async () => {
    const { istemci } = istemciYap("yargitay", () => jsonYanit({}));
    const hata = await istemci.jsonAl("POST", YARGITAY, { json: { a: 1 }, govde: "b=c" }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(hata).toBeInstanceOf(TypeError);
    expect(hata).not.toBeInstanceOf(AdaptorHatasi);
  });

  test("cagiran_argumani_kodlanamazsa_value_error_kalir_ve_cerezler_korunur", async () => {
    const { istemci, ag } = istemciYap("mevzuat_gov", () => new Response("x", { headers: { "set-cookie": "JSESSIONID=abc123; Path=/" } }));
    await istemci.istek("GET", MEVZUAT); // ASCII çerez kavanozda
    const hata = await istemci.istek("GET", MEVZUAT, { basliklar: { "X-Ad": "karar_ğ" } }).then(
      () => null,
      (e: unknown) => e,
    ); // çağıranın hatası (Latin-1 dışı başlık değeri)
    expect(hata).toBeInstanceOf(TypeError);
    expect(hata).not.toBeInstanceOf(AdaptorHatasi);
    await istemci.istek("GET", MEVZUAT);
    expect(ag.istekler.map((i) => i.basliklar.get("cookie"))).toEqual([null, "JSESSIONID=abc123"]); // hata anında jar silinmedi
  });

  test("geçersiz başlık adı çağıranın hatasıdır ve ağa çıkılmaz", async () => {
    const { istemci, ag } = istemciYap("yargitay", () => html("<p>x</p>"));
    await expect(istemci.istek("GET", YARGITAY, { basliklar: { "kötü ad": "1" } })).rejects.toBeInstanceOf(TypeError);
    await expect(istemci.istek("GET", YARGITAY, { basliklar: { "X-Bozuk": "a\nb" } })).rejects.toBeInstanceOf(TypeError);
    expect(ag.cagri).toBe(0);
  });

  // `fetch` GET/HEAD'e gövde verilince TypeError atar; bu, ağ kopması (30 dk devreli `baglanti_kesildi`) diye eşlenmemeli:
  // çağıran hatası olarak ağa çıkmadan, hız yuvası ve günlük satırı harcamadan reddedilir.
  test.each([
    ["GET + json", "GET", { json: { a: 1 } }],
    ["GET + json: null", "GET", { json: null }],
    ["GET + govde", "GET", { govde: "a=b" }],
    ["GET + boş govde", "GET", { govde: "" }],
    ["HEAD (tür dışı çağıran) + govde", "HEAD", { govde: "a=b" }],
  ] as const)("get_ile_json_ya_da_govde_cagiran_hatasidir_ve_ag_cagrilmaz: %s", async (_ad, yontem, secenek) => {
    const { istemci, ag, saat, gunluk } = istemciYap("yargitay", () => jsonYanit({}));
    const hata = await istemci.istek(yontem as "GET", YARGITAY, secenek).then(
      () => null,
      (e: unknown) => e,
    );
    expect(hata).toBeInstanceOf(TypeError);
    expect(hata).not.toBeInstanceOf(AdaptorHatasi); // devre açan `baglanti_kesildi` ya da başka kaynak sebebi değil
    expect(ag.cagri).toBe(0); // fetchFn hiç çağrılmadı
    expect(saat.bekler).toEqual([]);
    expect(gunluk).toEqual([]);
    // jsonAl/metinAl sarmalayıcıları da aynı yoldan geçer
    await expect(istemci.jsonAl(yontem as "GET", YARGITAY, secenek)).rejects.toBeInstanceOf(TypeError);
    expect(ag.cagri).toBe(0);
    // reddedilen çağrı hız yuvası harcamaz: sonraki gerçek istek beklemeden gider
    await istemci.istek("GET", YARGITAY);
    expect(ag.cagri).toBe(1);
    expect(saat.bekler).toEqual([]);
    expect(ag.istekler[0].govde).toBeNull();
  });

  test("post_ile_json_ve_govde_eskisi_gibi_gonderilir", async () => {
    const { istemci, ag } = istemciYap("yargitay", () => jsonYanit({}));
    await istemci.istek("POST", YARGITAY, { json: { a: 1 } });
    await istemci.istek("POST", YARGITAY, { govde: "a=b" });
    expect(ag.istekler.map((i) => i.yontem)).toEqual(["POST", "POST"]);
    expect(ag.istekler[0].govde).toEqual(enc.encode('{"a":1}'));
    expect(ag.istekler[1].govde).toEqual(enc.encode("a=b"));
  });
});

describe("çerezler", () => {
  test("oturum_cerezleri_yalniz_bellekte_tutulur", async () => {
    const { istemci, ag } = istemciYap("mevzuat_gov", (_i, sira) => (sira === 0 ? html("<p>ilk</p>", 200, { "set-cookie": "JSESSIONID=abc123; Path=/" }) : html("<p>ikinci</p>")));
    await istemci.istek("GET", MEVZUAT);
    await istemci.istek("GET", MEVZUAT);
    const cerezler = ag.istekler.map((i) => i.basliklar.get("cookie"));
    expect(cerezler[0]).toBeNull();
    expect(cerezler[1]).toBe("JSESSIONID=abc123"); // çerez oturum boyunca bellekte taşındı
    expect(istemci.cerezSayisi).toBe(1);
    await istemci.kapat();
    expect(istemci.cerezSayisi).toBe(0); // kapatınca çerezler de gider
  });

  test.each([
    ["deger-utf8", "sid=\u00c4\u009f; Path=/"],
    ["deger-cp1254", "sid=\u00f0; Path=/"],
    ["ad-utf8", "\u00c4\u009fid=abc; Path=/"],
    ["ad-cp1254", "\u00f0id=abc"],
    ["tirnakli-utf8", 'sid="\u00c4\u009f"'],
    ["yol-utf8", "sid=abc; Path=/\u00c4\u009f"],
  ])("ascii_disi_set_cookie_istemciyi_zehirlemez_cerez_geri_gonderilmez: %s", async (_ad, cerez) => {
    const { istemci, ag } = istemciYap("mevzuat_gov", (_i, sira) =>
      sira === 0 ? new Response("%PDF-1", { headers: [["content-type", "application/pdf"], ["set-cookie", cerez]] }) : new Response("%PDF-1", { headers: { "content-type": "application/pdf" } }),
    );
    for (let i = 0; i < 3; i += 1) {
      const y = await istemci.istek("GET", MEVZUAT);
      expect([y.durum, dec.decode(y.bayt)]).toEqual([200, "%PDF-1"]);
    }
    expect(ag.istekler.map((i) => i.basliklar.get("cookie"))).toEqual([null, null, null]); // ASCII yazdırılabilir olmayan çerez saklanmadı, geri de gönderilmedi
    expect(istemci.cerezSayisi).toBe(0);
  });

  test("ascii_cerez_yine_saklanir_ve_gonderilir_ascii_disi_olan_atilir", async () => {
    const { istemci, ag } = istemciYap("mevzuat_gov", (_i, sira) =>
      sira === 0
        ? new Response("x", { headers: [["set-cookie", "JSESSIONID=abc123; Path=/"], ["set-cookie", "ad=\u00c4\u009f; Path=/"], ["set-cookie", "b=2"]] })
        : new Response("x"),
    );
    for (let i = 0; i < 3; i += 1) await istemci.istek("GET", MEVZUAT);
    const cerezler = ag.istekler.map((i) => i.basliklar.get("cookie"));
    expect(cerezler[0]).toBeNull();
    expect(cerezler[1]).toBe(cerezler[2]);
    expect(cerezler[1]!.split("; ").sort()).toEqual(["JSESSIONID=abc123", "b=2"]); // ASCII çerezler oturum boyunca taşınır, ğ'li olan yok
  });

  test("yonlendirme_yanitindaki_cerez_sonraki_sicramada_gonderilir", async () => {
    const { istemci, ag } = istemciYap("mevzuat_gov", (_i, sira) => (sira === 0 ? yonlendir(302, "/devam", { "set-cookie": "JSESSIONID=xyz; Path=/" }) : html("<p>tamam</p>")));
    await istemci.istek("GET", MEVZUAT);
    expect(ag.istekler.map((i) => i.basliklar.get("cookie"))).toEqual([null, "JSESSIONID=xyz"]);
  });

  test("yonlendirme_ve_ascii_disi_set_cookie_yonlendirmeyi_izler_yanlis_etiketlenmez", async () => {
    const { istemci, ag, gunluk } = istemciYap("resmi_gazete", (_i, sira) =>
      sira === 0 ? yonlendir(302, "/eskiler/yeni.htm", { "set-cookie": "sid=\u00c4\u009f; Path=/" }) : html("<p>tamam</p>"),
    );
    const y = await istemci.metinAl("GET", RG);
    expect([y.durum, y.metin, ag.cagri]).toEqual([200, "<p>tamam</p>", 2]);
    expect(gunluk.filter((s) => s.olay === "izinsiz_yonlendirme")).toEqual([]);
  });

  test("caller'ın Cookie başlığı kavanozdakini ezer (kavanoz yalnız Cookie yoksa eklenir)", async () => {
    const { istemci, ag } = istemciYap("mevzuat_gov", (_i, sira) => (sira === 0 ? new Response("x", { headers: { "set-cookie": "a=1; Path=/" } }) : new Response("x")));
    await istemci.istek("GET", MEVZUAT);
    await istemci.istek("GET", MEVZUAT, { basliklar: { Cookie: "ozel=2" } });
    expect(ag.istekler[1].basliklar.get("cookie")).toBe("ozel=2");
  });
});

describe("CerezKavanozu", () => {
  const url = (s: string): URL => new URL(s);
  const simdi = 1_000_000;

  test("host-only çerez yalnız aynı host'a gider; Domain çerezi alt alan adlarına da", () => {
    const k = new CerezKavanozu();
    k.isle(["a=1; Path=/", "b=2; Domain=resmigazete.gov.tr; Path=/"], url("https://www.resmigazete.gov.tr/x"), simdi);
    expect(k.baslik(url("https://www.resmigazete.gov.tr/x"), simdi)?.split("; ").sort()).toEqual(["a=1", "b=2"]);
    expect(k.baslik(url("https://resmigazete.gov.tr/x"), simdi)).toBe("b=2");
    expect(k.baslik(url("https://sub.resmigazete.gov.tr/x"), simdi)).toBe("b=2");
    expect(k.baslik(url("https://evil.example.com/x"), simdi)).toBeNull();
  });

  test("başka siteye ya da tek etiketli alana (TLD) çerez yazılamaz", () => {
    const k = new CerezKavanozu();
    k.isle(["a=1; Domain=evil.example.com", "b=2; Domain=gov.tr.evil.com", "c=3; Domain=tr"], url("https://www.resmigazete.gov.tr/"), simdi);
    expect(k.boyut).toBe(0);
  });

  test("yol eşleşmesi ve uzun yol önce", () => {
    const k = new CerezKavanozu();
    k.isle(["a=1; Path=/"], url("https://x.gov.tr/"), simdi);
    k.isle(["b=2; Path=/api"], url("https://x.gov.tr/"), simdi);
    expect(k.baslik(url("https://x.gov.tr/api/kararlar"), simdi)).toBe("b=2; a=1");
    expect(k.baslik(url("https://x.gov.tr/apix"), simdi)).toBe("a=1");
    expect(k.baslik(url("https://x.gov.tr/"), simdi)).toBe("a=1");
  });

  test("varsayılan yol isteğin dizinidir", () => {
    const k = new CerezKavanozu();
    k.isle(["a=1"], url("https://x.gov.tr/eskiler/2026/12/liste.htm"), simdi);
    expect(k.baslik(url("https://x.gov.tr/eskiler/2026/12/baska.htm"), simdi)).toBe("a=1");
    expect(k.baslik(url("https://x.gov.tr/eskiler/2026"), simdi)).toBeNull();
  });

  test("Max-Age ve Expires: süre dolunca gitmez; sıfır/geçmiş silme isteğidir", () => {
    const k = new CerezKavanozu();
    k.isle(["a=1; Max-Age=10", "b=2; Expires=Thu, 01 Jan 1970 00:00:01 GMT", "c=3; Max-Age=0"], url("https://x.gov.tr/"), simdi);
    expect(k.baslik(url("https://x.gov.tr/"), simdi + 5_000)).toBe("a=1");
    expect(k.baslik(url("https://x.gov.tr/"), simdi + 11_000)).toBeNull();
    k.isle(["d=4; Path=/"], url("https://x.gov.tr/"), simdi);
    k.isle(["d=; Max-Age=0; Path=/"], url("https://x.gov.tr/"), simdi);
    expect(k.baslik(url("https://x.gov.tr/"), simdi)).toBeNull();
  });

  test("aynı ad+alan+yol eskisinin yerine geçer; boş ad ve '=' yok atılır", () => {
    const k = new CerezKavanozu();
    k.isle(["a=1", "a=2", "=bos", "esitsiz", "b = 3 ; Secure; HttpOnly; SameSite=Lax"], url("https://x.gov.tr/"), simdi);
    expect(k.baslik(url("https://x.gov.tr/"), simdi)?.split("; ").sort()).toEqual(["a=2", "b=3"]);
  });

  test("temizle", () => {
    const k = new CerezKavanozu();
    k.isle(["a=1"], url("https://x.gov.tr/"), simdi);
    k.temizle();
    expect(k.boyut).toBe(0);
  });
});

// --- günlük --------------------------------------------------------------------------------------------

describe("günlük", () => {
  test("istek_gunlugu_sorgu_dizgisi_icermez", async () => {
    const { istemci, gunluk } = istemciYap("yargitay", () => jsonYanit({ content: [] }));
    await istemci.jsonAl("GET", `${YARGITAY}?searchText=Ahmet%20Yilmaz%20kira&page=0`, { islem: "ara", basliklar: { "X-Gizli": "gizli-baslik-degeri" } });
    expect(gunluk).toHaveLength(1);
    const satir = gunluk[0];
    expect(Object.keys(satir).sort()).toEqual(["bayt", "islem", "kaynak", "kova", "olay", "sure_ms", "zaman"]);
    expect([satir.kova, satir.kaynak, satir.islem, satir.olay]).toEqual(["yargitay", "yargitay", "ara", "istek"]);
    expect(Number.isInteger(satir.sure_ms) && (satir.sure_ms as number) >= 0).toBe(true);
    expect(String(satir.zaman).endsWith("+03:00")).toBe(true);
    const ham = JSON.stringify(satir);
    for (const yasak of ["searchText", "Ahmet", "Yilmaz", "kira", "page", "?", "gizli", "X-Gizli", "karararama", "https"]) expect(ham, yasak).not.toContain(yasak);
  });

  test("R3 M-10: istek günlüğü okunan yanıt gövdesinin bayt sayısını taşır (bellek tanısı); ağ hatasında alan yoktur", async () => {
    const govde = "x".repeat(1234);
    const { istemci, gunluk } = istemciYap("yargitay", () => html(govde));
    await istemci.istek("GET", YARGITAY);
    expect(gunluk[0]!.bayt).toBe(1234);
    // Hata yanıtında da (kısmi, sınırlı okuma) bayt yazılır; yanıt hiç alınamadıysa yazılmaz.
    const hata = istemciYap("yargitay", () => new Response("yok", { status: 500 }));
    await hataAl(hata.istemci.istek("GET", YARGITAY));
    expect(hata.gunluk[0]!.bayt).toBe(3);
    const kopuk = istemciYap("yargitay", () => {
      throw new TypeError("ağ koptu");
    });
    await hataAl(kopuk.istemci.istek("GET", YARGITAY));
    expect(kopuk.gunluk[0]).not.toHaveProperty("bayt");
    expect(JSON.stringify(gunluk[0])).not.toContain("xxxx"); // gövde metni asla yazılmaz
  });

  test("istek_gunlugu_islem_varsayilan_null_ve_hata_sebebi", async () => {
    const { istemci, gunluk } = istemciYap("bedesten", () => new Response("hata", { status: 500 }));
    await hataAl(istemci.jsonAl("GET", `${BEDESTEN}?phrase=gizli`));
    expect(gunluk).toHaveLength(1);
    expect(gunluk[0].islem).toBeNull();
    expect(gunluk[0].sebep).toBe("http_500");
    expect(gunluk[0].kova).toBe("bedesten");
    expect(JSON.stringify(gunluk[0])).not.toContain("gizli");
  });

  test("sure_ms sahte saatten ölçülür", async () => {
    const saat = sahteSaat();
    const { istemci, gunluk } = istemciYap("yargitay", async () => {
      saat.t += 250;
      return html("<p>x</p>");
    }, { saat });
    await istemci.istek("GET", YARGITAY);
    expect(gunluk[0].sure_ms).toBe(250);
  });

  test("varsayılan günlük `console.log` ile tek JSON satırı yazar", async () => {
    const satirlar: string[] = [];
    const eski = console.log;
    console.log = (...a: unknown[]) => void satirlar.push(String(a[0]));
    try {
      const ag = sahteAg(() => html("<p>x</p>"));
      const c = new KaynakIstemcisi(manifestAl("yargitay"), UA, { fetchFn: ag.fetchFn, saat: sahteSaat() });
      await c.istek("GET", `${YARGITAY}?searchText=gizli`);
    } finally {
      console.log = eski;
    }
    expect(satirlar).toHaveLength(1);
    expect(JSON.parse(satirlar[0]).olay).toBe("istek");
    expect(satirlar[0]).not.toContain("gizli");
  });

  test("günlük alıcısı hata fırlatsa istek düşmez", async () => {
    const ag = sahteAg(() => html("<p>x</p>"));
    const c = new KaynakIstemcisi(manifestAl("yargitay"), UA, {
      fetchFn: ag.fetchFn,
      saat: sahteSaat(),
      gunluk: () => {
        throw new Error("günlük bozuk");
      },
    });
    expect((await c.metinAl("GET", YARGITAY)).metin).toBe("<p>x</p>");
  });
});

// --- host ve yönlendirme denetimi (SSRF / açık yönlendirme koruması) ---------------------------------------

describe("host ve yönlendirme denetimi", () => {
  test.each([
    YABANCI,
    "https://sub.www.resmigazete.gov.tr/x", // alt alan adı izin listesinde değil
    "https://www.resmigazete.gov.tr.evil.com/x", // sonek hilesi
    "https://evil.com/?h=www.resmigazete.gov.tr",
    "https://www.resmigazete.gov.tr@evil.com/x", // kullanıcı bilgisi hilesi: gerçek host evil.com
    "https://www.resmigazete.gov.tr.:443/x", // sondaki nokta
    "http://www.resmigazete.gov.tr/x", // https değil
    "ftp://www.resmigazete.gov.tr/x",
    "file:///etc/passwd",
    "https://93.184.216.34/x", // IP adresi
    "https://127.0.0.1/x",
    "https://[::1]/x",
    "https://[2001:db8::1]/x",
    "https://2130706433/x", // ondalık IP
    "https://0x7f.1/x", // onaltılık IP
    "https://www.resmigazete.gov.tr:8443/x", // varsayılan olmayan port
    "https://www.resmigazete.gov.tr:80/x",
    "https://kullanici@www.resmigazete.gov.tr/x", // kullanıcı bilgisi (izinli host'ta bile)
    "https://kullanici:parola@www.resmigazete.gov.tr/x",
    "//evil.com/x",
    "/eskiler/20261218.htm", // göreli adres
    "www.resmigazete.gov.tr/x",
    "",
    "https://xn--/eskiler", // bozuk IDNA
    "https://xn--a/x",
    "https://evil.com\\@www.resmigazete.gov.tr/x", // ters bölü hilesi: gerçek host evil.com
  ])("izinsiz_adres_hic_istek_atilmadan_ve_slot_harcamadan_reddedilir: %j", async (url) => {
    const { istemci, ag, gunluk, saat } = istemciYap("resmi_gazete", () => html("<p>sizdi</p>")); // hangi adrese olursa olsun yakalar
    const e = await hataAl(istemci.metinAl("GET", url));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "izinsiz_host"]);
    expect(ag.cagri).toBe(0); // ağa hiç çıkılmadı
    expect(gunluk).toEqual([]); // istek atılmadığı için günlük satırı yok
    // hız penceresi harcanmadı: ardından gelen meşru istek beklemeden gider
    await istemci.metinAl("GET", RG);
    expect(saat.bekler).toEqual([]);
  });

  test("hata_ayrintisi_adresi_icermez", async () => {
    const { istemci } = istemciYap("resmi_gazete", () => html("x"));
    const e = await hataAl(istemci.metinAl("GET", "https://evil.example.com/gizli-yol?searchText=gizli"));
    expect(String(e)).not.toContain("evil");
    expect(String(e)).not.toContain("gizli");
  });

  test.each([RG, RG_ALAN, "HTTPS://WWW.RESMIGAZETE.GOV.TR/eskiler/x.htm", "https://www.resmigazete.gov.tr:443/eskiler/x.htm"])("izinli_adresler_kabul_edilir: %s", async (url) => {
    const { istemci, ag } = istemciYap("resmi_gazete", () => html("<p>tamam</p>"));
    await istemci.metinAl("GET", url);
    expect(ag.cagri).toBe(1);
    expect(new URL(ag.istekler[0].url).protocol).toBe("https:");
  });

  test("izin_listesi_kaynak_basinadir", async () => {
    // resmi_gazete'nin izinli hostu mevzuat_gov için izinli değildir
    const { istemci } = istemciYap("mevzuat_gov", () => html("x"));
    expect((await hataAl(istemci.metinAl("GET", RG))).ayrinti).toBe("izinsiz_host");
  });

  test("izinsiz_yonlendirme_istek_atmaz", async () => {
    // Review Focus 2: izinli listede olmayan hosta 3xx → ikinci istek GÖNDERİLMEZ, sonuç ayristirma/izinsiz_yonlendirme.
    const { istemci, ag } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(302, "https://kotu.example/") : html("<p>sizdi</p>")));
    const e = await hataAl(istemci.metinAl("GET", RG));
    expect([e.sebep, e.ayrinti, e.retryAfterSn]).toEqual(["ayristirma", "izinsiz_yonlendirme", null]);
    expect(ag.cagri).toBe(1);
    expect(ag.istekler.map((i) => new URL(i.url).hostname)).toEqual(["www.resmigazete.gov.tr"]);
  });

  test("yabanci_hosta_yonlendirme_izlenmez", async () => {
    const { istemci, ag, gunluk } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(302, YABANCI) : html("<p>sizdi</p>")));
    const e = await hataAl(istemci.metinAl("GET", RG));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "izinsiz_yonlendirme"]);
    expect(ag.cagri).toBe(1); // yabancı adrese istek gitmedi
    expect(gunluk.map((s) => s.olay)).toEqual(["izinsiz_yonlendirme", "istek"]); // reddedilen yönlendirme + atılan tek istek
    expect(gunluk[1].sebep).toBe("ayristirma");
    expect(Object.keys(gunluk[0]).sort()).toEqual(["hedef_host", "islem", "kaynak", "kova", "olay", "zaman"]);
    expect(gunluk[0].hedef_host).toBe("evil.example.com");
  });

  test.each([
    "http://www.resmigazete.gov.tr/yeni", // https'ten http'ye düşürme
    "https://93.184.216.34/yeni",
    "https://[::1]/yeni",
    "https://www.resmigazete.gov.tr:8443/yeni",
    "//evil.example.com/yeni", // şema-göreli
    "https://www.resmigazete.gov.tr@evil.example.com/yeni",
    "https://www.resmigazete.gov.tr.evil.example.com/yeni",
    "ftp://www.resmigazete.gov.tr/yeni",
    "https://kullanici:parola@www.resmigazete.gov.tr/yeni", // kullanıcı bilgisi
  ])("gecersiz_yonlendirme_hedefleri_izlenmez: %s", async (konum) => {
    const { istemci, ag } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(301, konum) : html("<p>sizdi</p>")));
    const e = await hataAl(istemci.metinAl("GET", RG));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "izinsiz_yonlendirme"]);
    expect(ag.cagri).toBe(1);
  });

  test("izinli_baska_hosta_yonlendirme_izlenir", async () => {
    const { istemci, ag, saat, gunluk } = istemciYap("resmi_gazete", (_i, sira) =>
      sira === 0 ? yonlendir(301, `${RG_WWW}/eskiler/2026/12/20261218.htm`) : html("<p>Resmî Gazete</p>"),
    );
    const y = await istemci.metinAl("GET", RG_ALAN, { islem: "liste" });
    expect(ag.cagri).toBe(2);
    expect(y.sonUrl).toBe(`${RG_WWW}/eskiler/2026/12/20261218.htm`); // son sıçramanın adresi
    expect(y.metin).toContain("Resmî Gazete");
    expect(saat.bekler).toEqual([3000]); // her sıçrama hız beklemesinden geçer (cumhurbaskanligi: 1 istek / 3 sn)
    expect(gunluk).toHaveLength(2); // her sıçrama ayrı istek satırı
    expect(gunluk.map((s) => s.islem)).toEqual(["liste", "liste"]);
    expect(gunluk.every((s) => !("sebep" in s))).toBe(true);
  });

  test("goreli_yonlendirme_gecerli_adrese_gore_cozulur", async () => {
    const { istemci } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(302, "/yeni/yer.htm?a=1") : html("<p>tamam</p>")));
    expect((await istemci.metinAl("GET", RG)).sonUrl).toBe(`${RG_WWW}/yeni/yer.htm?a=1`);
  });

  test("yonlendirme_zinciri_sinira_kadar_izlenir_ve_asilirsa_hata", async () => {
    const zincir = (uzunluk: number) => (_i: unknown, sira: number): Response => (sira < uzunluk ? yonlendir(302, `${RG_WWW}/atla/${sira + 1}`) : html("<p>vardi</p>"));
    // tam sınır: MAKS_YONLENDIRME yönlendirme izlenir, sonuncusu 200
    const a = istemciYap("resmi_gazete", zincir(MAKS_YONLENDIRME));
    expect((await a.istemci.metinAl("GET", RG)).metin).toContain("vardi");
    expect(a.ag.cagri).toBe(MAKS_YONLENDIRME + 1);
    // bir fazlası: hata, ve fazladan istek atılmaz
    const b = istemciYap("resmi_gazete", zincir(MAKS_YONLENDIRME + 1));
    const e = await hataAl(b.istemci.metinAl("GET", RG));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "cok_fazla_yonlendirme"]);
    expect(b.ag.cagri).toBe(MAKS_YONLENDIRME + 1);
    expect(MAKS_YONLENDIRME).toBe(5);
  });

  test("yonlendirme_dongusu_cok_fazla_yonlendirme", async () => {
    const { istemci, ag } = istemciYap("resmi_gazete", () => yonlendir(302, RG));
    expect((await hataAl(istemci.metinAl("GET", RG))).ayrinti).toBe("cok_fazla_yonlendirme");
    expect(ag.cagri).toBe(MAKS_YONLENDIRME + 1);
  });

  test.each([
    [303, "POST", false],
    [302, "POST", false],
    [301, "POST", false],
    [307, "POST", true],
    [308, "POST", true],
    [303, "GET", false],
    [307, "GET", false],
  ] as const)("yonlendirmede_yontem_ve_govde_httpx_kurallarina_uyar: %i %s", async (kod, yontem, korunur) => {
    const { istemci, ag } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(kod, "/sonuc") : html("<p>tamam</p>")));
    const y = await istemci.metinAl(yontem, RG, { basliklar: { "X-Ozel": "1" }, ...(yontem === "POST" ? { json: { a: 1 } } : {}) });
    expect(ag.cagri).toBe(2);
    const [ilk, ikinci] = ag.istekler;
    expect(new URL(ikinci.url).pathname).toBe("/sonuc");
    expect(y.sonUrl).toBe(`${RG_WWW}/sonuc`);
    expect(ikinci.basliklar.get("x-ozel")).toBe("1"); // çağıranın başlıkları sıçramada taşınır
    if (korunur) {
      expect(ikinci.yontem).toBe(yontem);
      expect(dec.decode(ikinci.govde!)).toBe('{"a":1}');
      expect(ikinci.govde).toEqual(ilk.govde);
      expect(ikinci.basliklar.get("content-type")).toBe("application/json");
    } else {
      expect(ikinci.yontem).toBe("GET");
      expect(ikinci.govde).toBeNull();
      expect(ikinci.basliklar.has("content-type")).toBe(false);
    }
  });

  test("yonlendirmede_ham_bayt_govde_307de_ayni_gider", async () => {
    const { istemci, ag } = istemciYap("aym", (_i, sira) => (sira === 0 ? yonlendir(307, "/tekrar") : jsonYanit({ ok: true })));
    await istemci.jsonAl("POST", "https://kararlarbilgibankasi.anayasa.gov.tr/api/x", { govde: '{"query":"şüphe"}' });
    expect(ag.istekler[0].govde).toEqual(enc.encode('{"query":"şüphe"}'));
    expect(ag.istekler[1].govde).toEqual(ag.istekler[0].govde);
    expect(ag.istekler[1].yontem).toBe("POST");
  });

  test("baska_izinli_hosta_geciste_kimlik_basliklari_dusurulur", async () => {
    const { istemci, ag } = istemciYap("resmi_gazete", (_i, sira) => {
      if (sira === 0) return yonlendir(302, `${RG_WWW}/y`);
      if (sira === 1) return yonlendir(302, "/z"); // www -> www: aynı host, başlıklar kalır
      return html("<p>tamam</p>");
    });
    await istemci.metinAl("GET", RG_ALAN, { basliklar: { Authorization: "Bearer x", "X-Ozel": "1", "Proxy-Authorization": "p" } });
    expect(ag.istekler[0].basliklar.get("authorization")).toBe("Bearer x");
    expect(ag.istekler[1].basliklar.has("authorization")).toBe(false); // resmigazete.gov.tr -> www.resmigazete.gov.tr
    expect(ag.istekler[1].basliklar.has("proxy-authorization")).toBe(false);
    expect(ag.istekler[1].basliklar.get("x-ozel")).toBe("1");
    expect(ag.istekler[2].basliklar.has("authorization")).toBe(false);
    expect(ag.istekler[2].basliklar.get("x-ozel")).toBe("1");
  });

  test("konumsuz_3xx_http_kod_hatasidir", async () => {
    const { istemci } = istemciYap("resmi_gazete", () => bos(304));
    expect((await hataAl(istemci.metinAl("GET", RG))).sebep).toBe("http_304");
  });

  test("kullanici_bilgili_adres_izinli_host_olsa_da_reddedilir", async () => {
    for (const url of ["https://kullanici@www.mevzuat.gov.tr/x", "https://kullanici:parola@www.mevzuat.gov.tr/x", "https://:parola@www.mevzuat.gov.tr/x"]) {
      const { istemci, ag } = istemciYap("mevzuat_gov", () => html("<p>sizdi</p>"));
      const e = await hataAl(istemci.metinAl("GET", url));
      expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "izinsiz_host"]);
      expect(ag.cagri).toBe(0);
      expect(String(e)).not.toContain("kullanici");
      expect(String(e)).not.toContain("parola");
    }
  });

  test("cagiranin_bozuk_idna_hostu_izinsiz_host_ayristirma", async () => {
    const { istemci } = istemciYap("resmi_gazete", () => html("x"));
    const e = await hataAl(istemci.metinAl("GET", "https://xn--/eskiler"));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "izinsiz_host"]);
  });

  test.each([
    ["https://evil.example.com/gizli/yol?token=abc#parca", "evil.example.com"],
    ["https://kullanici:parola@evil.example.com/gizli/yol", "evil.example.com"],
    ["http://www.resmigazete.gov.tr/gizli/yol?token=abc", "www.resmigazete.gov.tr"],
    ["https://93.184.216.34:8443/gizli/yol?token=abc", "93.184.216.34"],
    ["//evil.example.com/gizli/yol", "evil.example.com"],
  ])("reddedilen_yonlendirme_yalniz_hedef_hostu_gunluge_yazar: %s", async (konum, beklenenHost) => {
    const { istemci, gunluk } = istemciYap("resmi_gazete", () => yonlendir(302, konum));
    const e = await hataAl(istemci.metinAl("GET", `${RG}?searchText=gizli-sorgu`, { islem: "liste" }));
    expect(e.ayrinti).toBe("izinsiz_yonlendirme");
    const satirlar = gunluk.filter((s) => s.olay === "izinsiz_yonlendirme");
    expect(satirlar).toHaveLength(1);
    const [satir] = satirlar;
    expect(Object.keys(satir).sort()).toEqual(["hedef_host", "islem", "kaynak", "kova", "olay", "zaman"]);
    expect([satir.kova, satir.kaynak, satir.islem, satir.hedef_host]).toEqual(["cumhurbaskanligi", "resmi_gazete", "liste", beklenenHost]);
    const hepsi = JSON.stringify(gunluk);
    for (const yasak of ["gizli", "yol", "token", "abc", "parca", "kullanici", "parola", "8443", "?", "#", "searchText"]) expect(hepsi, yasak).not.toContain(yasak);
  });

  test("cozulemeyen_yonlendirme_hedefi_hedef_host_null", async () => {
    const { istemci, gunluk } = istemciYap("resmi_gazete", () => yonlendir(302, "https://www.resmigazete.gov.tr:abc/gizli?x=1"));
    const e = await hataAl(istemci.metinAl("GET", RG, { islem: "liste" }));
    expect([e.sebep, e.ayrinti, e.retryAfterSn]).toEqual(["ayristirma", "izinsiz_yonlendirme", null]); // bozuk Location devre açmaz
    const satir = gunluk.find((s) => s.olay === "izinsiz_yonlendirme")!;
    expect(satir.hedef_host).toBeNull();
    expect(JSON.stringify(gunluk)).not.toContain("gizli");
    expect(gunluk.map((s) => s.olay)).toEqual(["izinsiz_yonlendirme", "istek"]);
  });

  test("bozuk_konumdan_cikan_host_yol_ve_sorgu_icermez", async () => {
    const { istemci, gunluk } = istemciYap("resmi_gazete", () => yonlendir(302, "https://[bozuk/gizli?x=1"));
    await hataAl(istemci.metinAl("GET", RG));
    const satir = gunluk.find((s) => s.olay === "izinsiz_yonlendirme")!;
    expect(satir.hedef_host === null || (!String(satir.hedef_host).includes("/") && !String(satir.hedef_host).includes("?"))).toBe(true);
    expect(JSON.stringify(gunluk)).not.toContain("gizli");
  });

  test("kabul_edilen_yonlendirme_izinsiz_yonlendirme_satiri_yazmaz", async () => {
    const { istemci, gunluk } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(301, `${RG_WWW}/y`) : html("<p>tamam</p>")));
    await istemci.metinAl("GET", RG_ALAN);
    expect(gunluk.map((s) => s.olay)).toEqual(["istek", "istek"]);
  });

  test.each(["https://xn--/", "https://xn--a/x", "//xn--"])("location_hostu_idna_cozulemezse_izinsiz_yonlendirme_value_error_sizmaz: %s", async (konum) => {
    const { istemci, gunluk } = istemciYap("resmi_gazete", () => yonlendir(302, konum));
    const e = await hataAl(istemci.metinAl("GET", RG, { islem: "liste" }));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "izinsiz_yonlendirme"]);
    expect(e.cause).toBeUndefined();
    expect(gunluk.map((s) => s.olay)).toEqual(["izinsiz_yonlendirme", "istek"]);
    expect(JSON.stringify(gunluk)).not.toContain("xn--");
  });

  test("bozuk_location_izinsiz_yonlendirme_devre_acmaz", async () => {
    const { istemci, gunluk, ag } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(302, "https://www.resmigazete.gov.tr:abc/x") : html("<p>tamam</p>")));
    const e = await hataAl(istemci.metinAl("GET", `${RG}?searchText=gizli-sorgu`, { islem: "liste" }));
    expect(ozet(e)).toEqual(["ayristirma", "izinsiz_yonlendirme", null]);
    expect(gunluk.map((s) => s.olay)).toEqual(["izinsiz_yonlendirme", "istek"]);
    expect(gunluk[0].hedef_host).toBeNull();
    expect(gunluk[0].islem).toBe("liste");
    expect(gunluk[1].sebep).toBe("ayristirma");
    const hepsi = JSON.stringify(gunluk);
    for (const yasak of ["abc", "gizli", "searchText", "resmigazete.gov.tr"]) expect(hepsi, yasak).not.toContain(yasak);
    // devre açılmadığı için ardından gelen istek gider
    const y = await istemci.metinAl("GET", RG);
    expect([y.durum, ag.cagri]).toEqual([200, 2]);
  });

  test.each([
    ["mutlak-latin1(utf8)", "https://www.resmigazete.gov.tr/eskiler/\u00c4\u009f.htm"],
    ["mutlak-cp1254", "https://www.resmigazete.gov.tr/eskiler/\u00f0.htm"],
    ["goreli-latin1(utf8)", "/eskiler/\u00c4\u009f.htm"],
    ["goreli-cp1254", "/eskiler/\u00f0.htm"],
  ])("ascii_disi_location_izinli_hostta_yonlendirmeyi_izler: %s", async (_ad, konum) => {
    const { istemci, ag } = istemciYap("resmi_gazete", (_i, sira) => (sira === 0 ? yonlendir(302, konum) : html("<p>tamam</p>")));
    const y = await istemci.metinAl("GET", RG);
    expect([y.durum, y.metin, ag.cagri]).toEqual([200, "<p>tamam</p>", 2]);
    expect(ag.istekler[1].url.startsWith("https://www.resmigazete.gov.tr/eskiler/")).toBe(true);
  });

  test.each([
    ["latin1(utf8)", "https://yabanci.example/\u00c4\u009f"],
    ["cp1254", "https://yabanci.example/\u00f0"],
  ])("ascii_disi_location_izinsiz_hostta_izinsiz_yonlendirme_devre_acmaz: %s", async (_ad, konum) => {
    const { istemci } = istemciYap("resmi_gazete", () => yonlendir(302, konum));
    const e = await hataAl(istemci.metinAl("GET", RG));
    expect(ozet(e)).toEqual(["ayristirma", "izinsiz_yonlendirme", null]);
  });
});

// --- ASCII dışı yanıt başlıkları ---------------------------------------------------------------------------

describe("ASCII dışı yanıt başlıkları", () => {
  test.each([
    ["utf8", "karar_\u00c4\u009f.pdf"],
    ["cp1254", "karar_\u00f0.pdf"],
  ])("ascii_disi_baslikli_basarili_yanit_hatasiz_doner_ve_ham_bayt_korunur: %s", async (_ad, dosya) => {
    const baslik = `attachment; filename="${dosya}"`;
    const { istemci } = istemciYap("mevzuat_gov", () => new Response("%PDF-1", { headers: [["content-type", "application/pdf"], ["content-disposition", baslik]] }));
    const y = await istemci.istek("GET", MEVZUAT);
    expect([y.durum, dec.decode(y.bayt)]).toEqual([200, "%PDF-1"]);
    expect(y.basliklar.get("content-disposition")).toBe(baslik); // bayt bayt aynı (Latin-1 olarak)
  });

  test.each([
    ["utf8", "Çok fazla istek: yavaşla".split("").map((c) => (c.charCodeAt(0) > 255 ? "?" : c)).join("")],
    ["cp1254", "\u00c7ok fazla istek: yava\u00fe la"],
  ])("ascii_disi_baslikli_hata_yaniti_sebebi_korur_ve_devreyi_acar: %s", async (_ad, deger) => {
    const durumlar: [number, string, string, number | null][] = [
      [429, "yavasla", "hiz_siniri", 120],
      [403, "yasak", "http_403", 120],
      [403, '<div data-sitekey="x"></div>', "insan_dogrulamasi", 120],
      [500, "hata", "http_500", 7],
    ];
    for (const [kod, govde, sebep, retry] of durumlar) {
      const { istemci } = istemciYap("yargitay", () => new Response(govde, { status: kod, headers: [["x-mesaj", deger], ["retry-after", "7"]] }));
      const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
      expect([e.sebep, e.retryAfterSn], `${kod} ${govde}`).toEqual([sebep, retry]);
    }
  });

  test("retry_after_ascii_disi_bayt_icerirse_devre_yine_acilir", async () => {
    const { istemci } = istemciYap("yargitay", () => new Response("x", { status: 429, headers: [["retry-after", "\u00ff\u00fe"]] }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["hiz_siniri", 120]);
  });
});

// --- yanıt yolundaki çözme hataları ---------------------------------------------------------------------

describe("yanıt yolundaki çözme hataları", () => {
  test.each([new RangeError("x"), new URIError("x"), new SyntaxError("x")])("yanit_yolundaki_cozme_hatasi_adaptor_hatasina_cevrilir_devre_acmaz (gövde akışı): %s", async (hata) => {
    const akis = new ReadableStream<Uint8Array>({
      pull() {
        throw hata;
      },
    });
    const { istemci, gunluk } = istemciYap("yargitay", () => new Response(akis, { status: 200 }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY, { islem: "ara" }));
    expect(ozet(e)).toEqual(["ayristirma", "yanit_cozulemedi", null]);
    expect(e.cause).toBeUndefined(); // özgün ileti zincire girmez
    expect([gunluk[0].olay, gunluk[0].sebep]).toEqual(["istek", "ayristirma"]);
  });

  test.each([new RangeError("x"), new URIError("x"), new SyntaxError("x")])("yanit_yolundaki_cozme_hatasi_adaptor_hatasina_cevrilir_devre_acmaz (başlıklar): %s", async (hata) => {
    const sahte = {
      status: 200,
      body: null,
      headers: {
        [Symbol.iterator]() {
          throw hata;
        },
        getSetCookie: () => [],
        get: () => null,
      },
    } as unknown as Response;
    const { istemci } = istemciYap("yargitay", () => sahte);
    expect(ozet(await hataAl(istemci.jsonAl("GET", YARGITAY)))).toEqual(["ayristirma", "yanit_cozulemedi", null]);
  });

  test("gövde akışı TypeError'ı ağ kopması sayılır (baglanti_kesildi), yerel değer hatası değildir", async () => {
    const akis = new ReadableStream<Uint8Array>({
      pull() {
        throw new TypeError("kendi hatam");
      },
    });
    const { istemci } = istemciYap("yargitay", () => new Response(akis, { status: 200 }));
    // Gövde akışı hatası bir TypeError ise ağ kopması (fetch/undici biçimi) sayılır; çağıran hatası gibi yayılmaz.
    expect((await hataAl(istemci.jsonAl("GET", YARGITAY))).sebep).toBe("baglanti_kesildi");
  });

  test("govde_okurken_baglanti_kesilirse_baglanti_kesildi", async () => {
    let ilk = true;
    const akis = new ReadableStream<Uint8Array>({
      pull(k) {
        if (ilk) {
          ilk = false;
          k.enqueue(enc.encode("ilk"));
        } else {
          k.error(new TypeError("network error", { cause: { code: "ECONNRESET" } }));
        }
      },
    });
    const { istemci } = istemciYap("yargitay", () => new Response(akis, { status: 200 }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["baglanti_kesildi", 1800]);
  });

  test("govde_okurken_ham_ssl_sertifika_hatasi_tls_olur_devre_acmaz", async () => {
    let ilk = true;
    const akis = new ReadableStream<Uint8Array>({
      pull(k) {
        if (ilk) {
          ilk = false;
          k.enqueue(enc.encode("ilk"));
        } else {
          k.error(new Error("TLS peer's certificate is not trusted; reason = certificate verify failed"));
        }
      },
    });
    const { istemci } = istemciYap("yargitay", () => new Response(akis, { status: 200 }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual(["tls", null]);
  });

  test("send_sirasinda_rastgele_deger_hatasi_yerel_hata (fetch RangeError fırlatır)", async () => {
    const { istemci } = istemciYap("yargitay", () => {
      throw new RangeError("x");
    });
    expect(ozet(await hataAl(istemci.jsonAl("GET", YARGITAY)))).toEqual(["ayristirma", "yerel_hata", null]);
  });
});

// --- gövde boyutu sınırı (GOVDE_AZAMI_BAYT) -------------------------------------------------------------

describe("gövde sınırı", () => {
  const PDF_BASLIGI = { "content-type": "application/pdf" };

  test("govde_siniri_20_mib", () => {
    expect(GOVDE_AZAMI_BAYT).toBe(20 * 1024 * 1024);
    expect(TARAMA_SINIRI_BAYT).toBe(1 << 20);
  });

  test("govde_tam_sinirda_gecer", async () => {
    const govde = new Uint8Array(GOVDE_AZAMI_BAYT).fill(0x78);
    const { istemci } = istemciYap("mevzuat_gov", () => bayt(govde, 200, PDF_BASLIGI));
    const y = await istemci.istek("GET", MEVZUAT);
    expect(y.bayt.byteLength).toBe(GOVDE_AZAMI_BAYT);
    expect([y.durum, y.basliklar.get("content-type")]).toEqual([200, "application/pdf"]);
  });

  test("govde_siniri_bir_bayt_asinca_govde_cok_buyuk_ve_devre_acmaz", async () => {
    const govde = new Uint8Array(GOVDE_AZAMI_BAYT + 1).fill(0x78);
    const { istemci, gunluk } = istemciYap("mevzuat_gov", () => bayt(govde, 200, PDF_BASLIGI));
    const e = await hataAl(istemci.istek("GET", MEVZUAT, { islem: "metin" }));
    expect(ozet(e)).toEqual(["ayristirma", "govde_cok_buyuk", null]); // kaynağın hatası değil, devre açılmaz
    expect(gunluk).toHaveLength(1);
    expect([gunluk[0].olay, gunluk[0].sebep]).toEqual(["istek", "ayristirma"]); // yine tek istek satırı
  });

  test("govde_tavani_akista_kesilir", async () => {
    // Review Focus 3: `content-length` yok, 21 MiB akan gövde → hata; okunan bayt ≤ 20 MiB + 64 KiB; bellek patlamaz (akış iptal edilir).
    const PARCA = 64 * 1024;
    const parca = new Uint8Array(PARCA).fill(0x79);
    const izlenen = akisYap(tekrarla(parca, (21 * MiB) / PARCA));
    const yanit = new Response(izlenen.akis, { status: 200, headers: PDF_BASLIGI });
    expect(yanit.headers.has("content-length")).toBe(false); // gövde boyutu bildirilmiyor
    const { istemci } = istemciYap("mevzuat_gov", () => yanit);
    const e = await hataAl(istemci.istek("GET", MEVZUAT));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "govde_cok_buyuk"]);
    expect(izlenen.uretilenBayt).toBeLessThanOrEqual(GOVDE_AZAMI_BAYT + PARCA);
    expect(izlenen.uretilenBayt).toBeLessThan(21 * MiB); // kalan okunmadı
    expect(izlenen.iptalEdildi).toBe(true); // bağlantı kapatıldı
  });

  test("parcali_govde_content_length_olmadan_sayilir_ve_okuma_durur", async () => {
    const mib = new Uint8Array(MiB).fill(0x79);
    const akis = akisYap(tekrarla(mib, 40)); // toplam 40 MiB, content-length yok (chunked)
    const { istemci } = istemciYap("mevzuat_gov", () => new Response(akis.akis, { status: 200 }));
    const e = await hataAl(istemci.istek("GET", MEVZUAT));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "govde_cok_buyuk"]);
    expect(akis.uretilenParca).toBe(21); // 20 MiB sığar, 21. parça sınırı aşar: kalanı okunmaz
    expect(akis.iptalEdildi).toBe(true);
  });

  test("parcali_govde_tam_sinirda_birlesir", async () => {
    const mib = new Uint8Array(MiB).fill(0x7a);
    const akis = akisYap(tekrarla(mib, 20));
    const { istemci } = istemciYap("mevzuat_gov", () => new Response(akis.akis, { status: 200, headers: PDF_BASLIGI }));
    const y = await istemci.istek("GET", MEVZUAT);
    expect(y.bayt.byteLength).toBe(20 * MiB);
    expect(y.bayt[0]).toBe(0x7a);
    expect(y.bayt[y.bayt.byteLength - 1]).toBe(0x7a);
  });

  test("küçük parçalı gövde doğru sırayla birleşir", async () => {
    const parcalar = ["bir", "iki", "üç", "dört"].map((s) => enc.encode(s));
    const akis = akisYap(parcalar);
    const { istemci } = istemciYap("yargitay", () => new Response(akis.akis, { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } }));
    expect(dec.decode((await istemci.istek("GET", YARGITAY)).bayt)).toBe("birikiüçdört");
  });

  test("yalanci_kucuk_content_length_guvenilmez", async () => {
    const govde = new Uint8Array(GOVDE_AZAMI_BAYT + 1).fill(0x78);
    const { istemci } = istemciYap("mevzuat_gov", () => bayt(govde, 200, { ...PDF_BASLIGI, "content-length": "10" })); // kaynak "10 bayt" diyor, gerçekte 20 MiB + 1 geliyor
    const e = await hataAl(istemci.istek("GET", MEVZUAT));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "govde_cok_buyuk"]);
  });

  test("content_length_sinirin_ustunde_ama_gercek_govde_kucukse_gercek_bayt_sayilir", async () => {
    const { istemci } = istemciYap("mevzuat_gov", () => bayt(enc.encode("%PDF-kucuk"), 200, { ...PDF_BASLIGI, "content-length": String(GOVDE_AZAMI_BAYT * 5) })); // karar başlığa değil okunan bayta göre verilir
    expect(dec.decode((await istemci.istek("GET", MEVZUAT)).bayt)).toBe("%PDF-kucuk");
  });

  /** Çalışma zamanının `content-encoding` gövdeyi kendiliğinden açmasını taklit eder: sayım çözülmüş baytlar üzerindedir. */
  async function gzipYanit(duz: Uint8Array, basliklar: Record<string, string>): Promise<Response> {
    const sikisik = new Blob([duz]).stream().pipeThrough(new CompressionStream("gzip"));
    const sikisikBayt = new Uint8Array(await new Response(sikisik).arrayBuffer());
    const acik = new Blob([sikisikBayt]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(acik, { status: 200, headers: { ...basliklar, "content-encoding": "gzip" } });
  }

  test("sikistirilmis_govde_cozulmus_bayt_uzerinden_sinirlanir", async () => {
    const yanit = await gzipYanit(new Uint8Array(GOVDE_AZAMI_BAYT + 1).fill(0x61), PDF_BASLIGI);
    const { istemci } = istemciYap("mevzuat_gov", () => yanit);
    const e = await hataAl(istemci.istek("GET", MEVZUAT));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "govde_cok_buyuk"]);
  });

  test("sikistirilmis_kucuk_govde_cozulur", async () => {
    const yanit = await gzipYanit(enc.encode("<p>çözüldü</p>"), { "content-type": "text/html; charset=utf-8" });
    const { istemci } = istemciYap("yargitay", () => yanit);
    const y = await istemci.metinAl("GET", YARGITAY);
    expect([y.metin, dec.decode(y.bayt)]).toEqual(["<p>çözüldü</p>", "<p>çözüldü</p>"]);
    expect(y.basliklar.has("content-encoding")).toBe(false);
  });

  test.each([
    [500, "http_500", null],
    [429, "hiz_siniri", 120],
    [302, "http_302", null],
  ] as const)("hata_yanitinin_govdesi_taramaya_yetecek_kadar_okunur_sebep_korunur: %i", async (kod, sebep, retry) => {
    const akis = akisYap(tekrarla(new Uint8Array(MiB).fill(0x65), 40)); // 40 MiB'lık hata sayfası: yalnız ilk TARAMA_SINIRI_BAYT'ı taranır
    const { istemci } = istemciYap("yargitay", () => new Response(akis.akis, { status: kod }));
    const e = await hataAl(istemci.jsonAl("GET", YARGITAY));
    expect([e.sebep, e.retryAfterSn]).toEqual([sebep, retry]); // govde_cok_buyuk değil: 429 devreyi açmaya devam eder
    expect(akis.uretilenParca).toBe(1); // 1 MiB okundu, kalanı okunmadan bağlantı kapatıldı
    expect(akis.iptalEdildi).toBe(true);
  });

  test("hata_yanitinda_captcha_isareti_taranan_ilk_megabaytta_bulunur", async () => {
    const isaret = enc.encode('<div data-sitekey="x"></div>');
    const ilk = new Uint8Array(MiB).fill(0x20);
    ilk.set(isaret);
    const akis = akisYap([ilk, new Uint8Array(GOVDE_AZAMI_BAYT).fill(0x61)]);
    const { istemci } = istemciYap("yargitay", () => new Response(akis.akis, { status: 403 }));
    expect((await hataAl(istemci.jsonAl("GET", YARGITAY))).sebep).toBe("insan_dogrulamasi");
    expect(akis.uretilenParca).toBe(1);
  });

  test("hata yanıtının 1 MiB sınırı parça ortasına denk gelirse fazlası atılır", async () => {
    const akis = akisYap([new Uint8Array(MiB - 10).fill(0x20), enc.encode('<div data-sitekey="x"></div>' + " ".repeat(5000))]);
    const { istemci } = istemciYap("yargitay", () => new Response(akis.akis, { status: 403 }));
    // `data-sitekey` 1 MiB sınırından SONRA başlıyor: taranan kısımda işaret yok → düz http_403
    expect((await hataAl(istemci.jsonAl("GET", YARGITAY))).sebep).toBe("http_403");
  });
});
