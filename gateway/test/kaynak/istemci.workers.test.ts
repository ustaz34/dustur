// Kaynak HTTP istemcisi — Workers çalışma zamanı (workerd) duman testi.
//
// `istemci.test.ts` (düz Node) asıl davranış testidir; bu dosya aynı kodun workerd'de de çalıştığını doğrular: `URL` ayrıştırıcısı, `Headers.getSetCookie`,
// `ReadableStream` iptali, `AbortSignal.timeout`, `TextDecoder({fatal})` ve `String.fromCharCode.apply` davranışları çalışma zamanına bağlıdır.
// Kendi kendine yeter (Node modülü içe aktarmaz); `fetch` sahte işlevdir, canlı kaynağa istek atılmaz.

import { describe, expect, test } from "vitest";

import { manifestler } from "../../src/manifestler";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { baytlariCoz, beyanBul } from "../../src/kaynak/kodlama";
import { GOVDE_AZAMI_BAYT, KaynakIstemcisi, uaOlustur } from "../../src/kaynak/istemci";
import type { Saat } from "../../src/saat";

const UA = uaOlustur("ornek@ornek.test");
const RG = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218.htm";
const YARGITAY = "https://karararama-services.yargitay.gov.tr/api/kararlar";
const MEVZUAT = "https://www.mevzuat.gov.tr/mevzuatmetin/1.5.6698.pdf";
const MiB = 1024 * 1024;

const saat: Saat = { simdi: () => Date.UTC(2026, 11, 20, 12, 0, 0), bekle: async () => undefined };

type Cagri = { url: string; basliklar: Headers };
function istemciYap(kimlik: keyof typeof manifestler.kaynaklar, isleyici: (sira: number) => Response | Promise<Response>, ek: { zamanAsimiMs?: number } = {}) {
  const cagrilar: Cagri[] = [];
  const gunluk: Record<string, unknown>[] = [];
  const fetchFn = (async (girdi: unknown, init: RequestInit = {}): Promise<Response> => {
    cagrilar.push({ url: String(girdi), basliklar: new Headers(init.headers) });
    return isleyici(cagrilar.length - 1);
  }) as unknown as typeof fetch;
  const istemci = new KaynakIstemcisi(manifestler.kaynaklar[kimlik], UA, { fetchFn, saat, gunluk: (s) => gunluk.push({ ...s }), ...ek });
  return { istemci, cagrilar, gunluk };
}

async function hataAl(soz: Promise<unknown>): Promise<AdaptorHatasi> {
  try {
    await soz;
  } catch (e) {
    if (e instanceof AdaptorHatasi) return e;
    throw e;
  }
  throw new Error("AdaptorHatasi beklenirdi");
}

describe("KaynakIstemcisi (workerd)", () => {
  test("başarılı yanıt: UA, gövde, başlıklar, son URL", async () => {
    const { istemci, cagrilar, gunluk } = istemciYap("yargitay", () => new Response('{"a":1}', { headers: { "content-type": "application/json", "x-deneme": "1" } }));
    const y = await istemci.jsonAl<{ a: number }>("GET", `${YARGITAY}?q=gizli`, { islem: "ara" });
    expect(y.json).toEqual({ a: 1 });
    expect(y.durum).toBe(200);
    expect(y.sonUrl).toBe(`${YARGITAY}?q=gizli`);
    expect(y.basliklar.get("x-deneme")).toBe("1");
    expect(cagrilar[0].basliklar.get("user-agent")).toBe("loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)");
    expect(JSON.stringify(gunluk)).not.toContain("gizli");
    expect(gunluk[0].olay).toBe("istek");
  });

  test("varsayılan fetch: `globalThis.fetch` nesne üyesi olarak çağrılmaz (Illegal invocation yok)", async () => {
    const asil = globalThis.fetch;
    let cagrildi = 0;
    globalThis.fetch = (async () => {
      cagrildi += 1;
      return new Response("<p>x</p>", { headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    try {
      const c = new KaynakIstemcisi(manifestler.kaynaklar.yargitay, UA, { saat, gunluk: () => undefined });
      expect((await c.metinAl("GET", YARGITAY)).metin).toBe("<p>x</p>");
      expect(cagrildi).toBe(1);
    } finally {
      globalThis.fetch = asil;
    }
  });

  test("izinsiz adresler (IDNA, IP, kullanıcı bilgisi, port, şema) workerd URL ayrıştırıcısında da reddedilir", async () => {
    for (const url of [
      "https://xn--/eskiler",
      "https://2130706433/x",
      "https://127.0.0.1/x",
      "https://[::1]/x",
      "https://kullanici@www.resmigazete.gov.tr/x",
      "https://www.resmigazete.gov.tr:8443/x",
      "http://www.resmigazete.gov.tr/x",
      "https://www.resmigazete.gov.tr.evil.com/x",
      "https://www.resmigazete.gov.tr@evil.com/x",
      "//evil.com/x",
      "",
    ]) {
      const { istemci, cagrilar } = istemciYap("resmi_gazete", () => new Response("sizdi"));
      const e = await hataAl(istemci.istek("GET", url));
      expect([e.sebep, e.ayrinti], url).toEqual(["ayristirma", "izinsiz_host"]);
      expect(cagrilar).toHaveLength(0);
    }
    const { istemci, cagrilar } = istemciYap("resmi_gazete", () => new Response("<p>tamam</p>", { headers: { "content-type": "text/html" } }));
    await istemci.metinAl("GET", "HTTPS://WWW.RESMIGAZETE.GOV.TR:443/eskiler/x.htm");
    expect(cagrilar[0].url).toBe("https://www.resmigazete.gov.tr/eskiler/x.htm");
  });

  test("izinsiz_yonlendirme_istek_atmaz", async () => {
    const { istemci, cagrilar } = istemciYap("resmi_gazete", (sira) => (sira === 0 ? new Response(null, { status: 302, headers: { location: "https://kotu.example/" } }) : new Response("sizdi")));
    const e = await hataAl(istemci.metinAl("GET", RG));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "izinsiz_yonlendirme"]);
    expect(cagrilar).toHaveLength(1);
  });

  test("izinli hosta göreli ve mutlak yönlendirme izlenir; çerez sıçramada taşınır", async () => {
    const { istemci, cagrilar } = istemciYap("mevzuat_gov", (sira) =>
      sira === 0
        ? new Response(null, { status: 302, headers: [["location", "/devam"], ["set-cookie", "JSESSIONID=xyz; Path=/"], ["set-cookie", "ad=\u00c4\u009f"]] })
        : new Response("<p>tamam</p>", { headers: { "content-type": "text/html; charset=utf-8" } }),
    );
    const y = await istemci.metinAl("GET", MEVZUAT);
    expect(y.sonUrl).toBe("https://www.mevzuat.gov.tr/devam");
    expect(cagrilar.map((c) => c.basliklar.get("cookie"))).toEqual([null, "JSESSIONID=xyz"]);
  });

  test("govde_tavani_akista_kesilir", async () => {
    const PARCA = 64 * 1024;
    const parca = new Uint8Array(PARCA).fill(0x79);
    let uretilen = 0;
    let iptal = false;
    let kalan = (21 * MiB) / PARCA;
    const akis = new ReadableStream<Uint8Array>(
      {
        pull(k) {
          if (kalan === 0) return k.close();
          kalan -= 1;
          uretilen += PARCA;
          k.enqueue(parca);
        },
        cancel() {
          iptal = true;
        },
      },
      { highWaterMark: 0 },
    );
    const yanit = new Response(akis, { status: 200, headers: { "content-type": "application/pdf" } });
    expect(yanit.headers.has("content-length")).toBe(false);
    const { istemci } = istemciYap("mevzuat_gov", () => yanit);
    const e = await hataAl(istemci.istek("GET", MEVZUAT));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "govde_cok_buyuk"]);
    expect(uretilen).toBeLessThanOrEqual(GOVDE_AZAMI_BAYT + PARCA);
    expect(iptal).toBe(true);
  });

  test("sahte_basari_200_waf", async () => {
    for (const sayfa of ['<div class="g-recaptcha" data-sitekey="6Lc"></div>', '<p id="isDisplayCaptcha">true</p>', "<script>reCaptchaTimeout()</script>"]) {
      const { istemci } = istemciYap("yargitay", () => new Response(sayfa, { headers: { "content-type": "text/html; charset=utf-8" } }));
      expect((await hataAl(istemci.jsonAl("GET", YARGITAY))).sebep, sayfa).toBe("insan_dogrulamasi");
    }
  });

  test("hata kodları ve retryAfterSn", async () => {
    const durumlar: [Response, string, number | null][] = [
      [new Response(null, { status: 429, headers: { "retry-after": "300" } }), "hiz_siniri", 300],
      [new Response("yasak", { status: 403 }), "http_403", 120],
      [new Response("hata", { status: 500 }), "http_500", null],
    ];
    for (const [yanit, sebep, retry] of durumlar) {
      const { istemci } = istemciYap("yargitay", () => yanit);
      const e = await hataAl(istemci.istek("GET", YARGITAY));
      expect([e.sebep, e.retryAfterSn]).toEqual([sebep, retry]);
    }
  });

  test("ağ hatası ve TLS hatası eşlemesi", async () => {
    const a = istemciYap("yargitay", () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }) });
    });
    expect((await hataAl(a.istemci.istek("GET", YARGITAY))).retryAfterSn).toBe(1800);
    const b = istemciYap("yargitay", () => {
      throw new Error("TLS peer's certificate is not trusted; reason = self signed certificate");
    });
    expect((await hataAl(b.istemci.istek("GET", YARGITAY))).sebep).toBe("tls");
  });

  test("zaman aşımı: başlık beklerken ve gövde okurken (AbortSignal.timeout)", async () => {
    const a = istemciYap("yargitay", () => new Promise<Response>(() => undefined), { zamanAsimiMs: 50 });
    expect((await hataAl(a.istemci.istek("GET", YARGITAY))).sebep).toBe("zaman_asimi");
    const takili = new ReadableStream<Uint8Array>({
      start(k) {
        k.enqueue(new TextEncoder().encode("ilk"));
      },
      pull: () => new Promise<void>(() => undefined),
    });
    const b = istemciYap("yargitay", () => new Response(takili), { zamanAsimiMs: 50 });
    expect((await hataAl(b.istemci.istek("GET", YARGITAY))).sebep).toBe("zaman_asimi");
  });

  test("hata yanıtının gövdesi ilk 1 MiB'tan sonra okunmaz", async () => {
    let parcalar = 0;
    let iptal = false;
    const akis = new ReadableStream<Uint8Array>(
      {
        pull(k) {
          parcalar += 1;
          k.enqueue(new Uint8Array(MiB).fill(0x65));
        },
        cancel() {
          iptal = true;
        },
      },
      { highWaterMark: 0 },
    );
    const { istemci } = istemciYap("yargitay", () => new Response(akis, { status: 429 }));
    expect((await hataAl(istemci.istek("GET", YARGITAY))).sebep).toBe("hiz_siniri");
    expect(parcalar).toBe(1);
    expect(iptal).toBe(true);
  });

  test("hız beklemesi saat.bekle ile yapılır", async () => {
    const bekler: number[] = [];
    const c = new KaynakIstemcisi(manifestler.kaynaklar.bedesten, UA, {
      fetchFn: (async () => new Response("<p>x</p>")) as unknown as typeof fetch,
      saat,
      bekle: async (ms) => void bekler.push(ms),
      gunluk: () => undefined,
    });
    await c.istek("GET", "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments");
    await c.istek("GET", "https://bedesten.adalet.gov.tr/emsal-karar/searchDocuments");
    expect(bekler).toEqual([3500]);
  });
});

describe("kodlama (workerd)", () => {
  // `sentetik_fihrist_20261218.htm`'in başı: windows-1254 baytları (Resmî = ...0xEE; Aralık = ...0xFD), kodlama yalnız `<meta>`'da.
  const ham = (() => {
    const kes = "<html><head><meta http-equiv=\"Content-Type\" content=\"text/html; charset=windows-1254\"><title>Sentetik Resm\u00ee Gazete - 18 Aral\u00fdk 2026</title></head><body>SENTET\u00dd\u00c7 \u00d0\u00de \u00f0\u00fe\u00fd</body></html>";
    return Uint8Array.from(kes, (c) => c.charCodeAt(0));
  })();

  test("rg_fihrist_baslikta_charset_yok", () => {
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(ham)).toThrow();
    const beyan = beyanBul("text/html", ham);
    expect(beyan).toBe("windows-1254");
    const [metin, kodlama] = baytlariCoz(ham, beyan);
    expect(kodlama).toBe("windows-1254");
    expect(metin).toContain("Resmî Gazete");
    expect(metin).toContain("18 Aralık 2026"); // 0xFD → ı
    expect(metin).toContain("SENTETİÇ ĞŞ ğşı"); // 0xDD İ, 0xD0 Ğ, 0xDE Ş, 0xF0 ğ, 0xFE ş
    expect(metin).not.toContain("\ufffd");
  });

  test("UTF-8 BOM atılır; geçerli UTF-8 beyana rağmen UTF-8'dir; tanımsız 1254 baytı U+FFFD olur", () => {
    expect(baytlariCoz(new TextEncoder().encode("\ufeffMerhaba İstanbul"), null)).toEqual(["Merhaba İstanbul", "utf-8"]);
    expect(baytlariCoz(new TextEncoder().encode("Çağrı ışığı"), "windows-1254")).toEqual(["Çağrı ışığı", "utf-8"]);
    expect(baytlariCoz(Uint8Array.of(0x61, 0x81, 0x62), null)).toEqual(["a\ufffdb", "windows-1254"]);
  });

  test("mojibake reddedilir", () => {
    const dogru = new TextEncoder().encode("Çağrı ışığı İstanbul şöyle üç. ".repeat(20));
    const bozuk = new TextEncoder().encode(String.fromCharCode(...dogru));
    expect(() => baytlariCoz(bozuk, "utf-8")).toThrow(AdaptorHatasi);
  });

  test("büyük 1254 gövde parça sınırlarında bozulmaz", () => {
    const metin = "İstanbul ığdır şöyle çok güzel. ".repeat(10_000);
    const harita: Record<string, number> = { İ: 0xdd, ı: 0xfd, ş: 0xfe, ö: 0xf6, ç: 0xe7, ü: 0xfc, ğ: 0xf0 };
    const bayt = Uint8Array.from(metin, (c) => harita[c] ?? c.charCodeAt(0));
    const [cozulen, kodlama] = baytlariCoz(bayt, null);
    expect(kodlama).toBe("windows-1254");
    expect(cozulen === metin).toBe(true);
  });
});
