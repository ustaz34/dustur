// TLS köprüsü Worker'ı (`kaplar/tls-koprusu/src/index.ts`) Workers çalışma zamanında: istek ön doğrulaması ve Durable Object'e iletme.
// Container GERÇEKTEN başlatılmaz: Worker testlerinde `KOPRU` bağlaması sahte bir ad alanıdır (yalnız `getByName("tekil").fetch` çağrılır); Durable Object testlerinde (N-7b) gerçek `TlsKoprusu`
// sınıfı sahte bir `ctx.container` ile kurulur.

import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, test, vi } from "vitest";

import kopru, { TlsKoprusu } from "../../../kaplar/tls-koprusu/src/index";
import { ISINMA_PENCERESI_MS, ISTEK_GOVDE_AZAMI_BAYT, hataGovdesi } from "../../../kaplar/tls-koprusu/ortak/dogrulama.mjs";

const UA = "loop-hukuk-altyapi/0.1.0 (+ornek@ornek.test)";
const ADRES = "https://www.kvkk.gov.tr/Icerik/5406/kurul-karar-ozetleri";

type Cagri = { ad: string; url: string; yontem: string; govde: string };

function sahteEnv() {
  const cagrilar: Cagri[] = [];
  const env = {
    KOPRU: {
      getByName(ad: string) {
        return {
          async fetch(istek: Request): Promise<Response> {
            cagrilar.push({ ad, url: istek.url, yontem: istek.method, govde: await istek.text() });
            return new Response(JSON.stringify({ durum: 200, basliklar: {}, govde: "", govde_bayt: 0 }), { status: 200, headers: { "content-type": "application/json" } });
          },
        };
      },
    },
  };
  return { env: env as unknown as Parameters<NonNullable<typeof kopru.fetch>>[1], cagrilar };
}

const istek = (govde: unknown, ek: RequestInit = {}, yol = "/getir") =>
  new Request(`https://kopru.invalid${yol}`, { method: "POST", body: typeof govde === "string" ? govde : JSON.stringify(govde), ...ek });
const calistir = (i: Request, e = sahteEnv()) => kopru.fetch!(i, e.env).then((y) => ({ y, ...e }));

describe("köprü Worker'ı", () => {
  test("saglik: GET 200 ve Container'a dokunmaz; POST 405", async () => {
    const { y, cagrilar } = await calistir(new Request("https://kopru.invalid/saglik"));
    expect(y.status).toBe(200);
    expect(await y.json()).toEqual({ tamam: true });
    const { y: p } = await calistir(new Request("https://kopru.invalid/saglik", { method: "POST" }));
    expect(p.status).toBe(405);
    expect(cagrilar).toEqual([]);
  });

  test("bilinmeyen yol 404, /getir için GET 405 (Container'a gidilmez)", async () => {
    const e = sahteEnv();
    expect((await calistir(new Request("https://kopru.invalid/"), e)).y.status).toBe(404);
    expect((await calistir(new Request("https://kopru.invalid/proxy", { method: "POST", body: "{}" }), e)).y.status).toBe(404);
    expect((await calistir(new Request("https://kopru.invalid/getir"), e)).y.status).toBe(405);
    expect(e.cagrilar).toEqual([]);
  });

  test("gecerli_istek_tek_ornege_iletilir: gövde olduğu gibi, POST /getir", async () => {
    const govde = { url: ADRES, ua: UA, basliklar: { accept: "text/html" } };
    const { y, cagrilar } = await calistir(istek(govde));
    expect(y.status).toBe(200);
    expect(cagrilar).toHaveLength(1);
    expect(cagrilar[0]).toMatchObject({ ad: "tekil", yontem: "POST", url: "https://kopru/getir" });
    expect(JSON.parse(cagrilar[0]!.govde)).toEqual(govde);
  });

  test("gecersiz_istek_container_uyandirmaz: izinsiz adres/UA/başlık/biçim hepsi Worker'da reddedilir", async () => {
    const e = sahteEnv();
    const vakalar: [unknown, number, string][] = [
      [{ url: "https://evil.example/x", ua: UA }, 400, "izinsiz_adres"],
      [{ url: "http://www.kvkk.gov.tr/", ua: UA }, 400, "izinsiz_adres"],
      [{ url: "https://127.0.0.1/", ua: UA }, 400, "izinsiz_adres"],
      [{ url: ADRES, ua: "Mozilla/5.0" }, 400, "gecersiz_ua"],
      [{ url: ADRES, ua: UA, basliklar: { cookie: "a=b" } }, 400, "izinsiz_baslik"],
      [{ url: ADRES, ua: UA, yontem: "POST" }, 400, "gecersiz_istek"],
      ["{bozuk json", 400, "gecersiz_istek"],
      [[ADRES], 400, "gecersiz_istek"],
    ];
    for (const [govde, durum, hata] of vakalar) {
      const { y } = await calistir(istek(govde), e);
      expect(y.status, JSON.stringify(govde)).toBe(durum);
      expect(await y.json(), JSON.stringify(govde)).toMatchObject({ hata });
    }
    expect(e.cagrilar).toEqual([]);
  });

  test("aşırı büyük gövde 413 (Container'a gidilmez)", async () => {
    const e = sahteEnv();
    const { y } = await calistir(istek("x".repeat(ISTEK_GOVDE_AZAMI_BAYT + 1)), e);
    expect(y.status).toBe(413);
    expect(await y.json()).toMatchObject({ hata: "istek_cok_buyuk" });
    expect(e.cagrilar).toEqual([]);
  });

  test("bildirilen content-length tavanı aşıyorsa gövde hiç okunmaz (413, Container'a gidilmez)", async () => {
    const e = sahteEnv();
    let cekilen = 0;
    // `highWaterMark: 0`: akış kendiliğinden ön doldurma yapmaz; `pull` yalnız biri gövdeyi OKURSA çağrılır.
    const akis = new ReadableStream<Uint8Array>(
      {
        pull(denetci) {
          cekilen += 1;
          denetci.enqueue(new TextEncoder().encode("x".repeat(1024)));
          if (cekilen >= 4) denetci.close();
        },
      },
      { highWaterMark: 0 },
    );
    const i = new Request("https://kopru.invalid/getir", {
      method: "POST",
      body: akis,
      headers: { "content-length": String(ISTEK_GOVDE_AZAMI_BAYT + 1) },
      // @ts-expect-error Workers ve undici akış gövdesi için `duplex` ister; lib.dom tipinde yoktur
      duplex: "half",
    });
    const { y } = await calistir(i, e);
    expect(y.status).toBe(413);
    expect(await y.json()).toMatchObject({ hata: "istek_cok_buyuk" });
    expect(cekilen).toBe(0); // gövde akışından tek parça bile çekilmedi
    expect(e.cagrilar).toEqual([]);
  });

  test("content-length tavanın tam sınırında ya da yoksa istek normal işlenir", async () => {
    const e = sahteEnv();
    const govde = JSON.stringify({ url: ADRES, ua: UA });
    const { y } = await calistir(istek(govde, { headers: { "content-length": String(new TextEncoder().encode(govde).length) } }), e);
    expect(y.status).toBe(200);
    expect(e.cagrilar).toHaveLength(1);
  });

  test("hata yanıtları önbelleğe alınmaz ve JSON'dur", async () => {
    const { y } = await calistir(istek({ url: "https://evil.example/", ua: UA }));
    expect(y.headers.get("content-type")).toContain("application/json");
    expect(y.headers.get("cache-control")).toBe("no-store");
  });
});

// --- N-7b: Durable Object'in ısınma penceresi (baslatildiMs + isinmaYaniti) uçtan uca, sahte Container ile ---------------------------------------------

describe("TlsKoprusu (Durable Object): ısınma penceresi", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const T0 = Date.UTC(2026, 11, 21, 12, 0, 0);
  const BAGLANTI = hataGovdesi("baglanti", "ECONNRESET");
  const json = (durum: number, govde: unknown) => new Response(typeof govde === "string" ? govde : JSON.stringify(govde), { status: durum, headers: { "x-iz": "container" } });

  /**
   * `DurableObject` tabanı yalnız GERÇEK bir `DurableObjectState` kabul eder; köprünün kendi bağlaması bu projede yoktur (Container ister). Durum nesnesi kapının herhangi bir DO'sundan ödünç alınır,
   * yalnız `container` özelliği sahtesiyle değiştirilir.
   */
  const icinde = (is: (ctx: DurableObjectState) => Promise<void>): Promise<void> => runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName("n7b")), (_nesne, ctx) => is(ctx));

  /** Gerçek sınıf + sahte Container. `calisiyor`: nesne kurulurken Container zaten ayakta (DO yeniden başlamış). */
  function kur(ctx: DurableObjectState, yanit: () => Response, calisiyor = false) {
    vi.useFakeTimers({ toFake: ["Date"], now: T0 });
    const kayit = { baslatma: 0, iletilen: [] as string[], gunluk: [] as string[] };
    vi.spyOn(console, "log").mockImplementation((s: unknown) => void kayit.gunluk.push(String(s)));
    const container = {
      running: calisiyor,
      images: { base: "goruntu" },
      start() {
        kayit.baslatma += 1;
        container.running = true;
      },
      setInactivityTimeout: async () => undefined,
      getTcpPort: () => ({
        async fetch(girdi: Request | string): Promise<Response> {
          const url = typeof girdi === "string" ? girdi : girdi.url;
          if (url.endsWith("/health")) return new Response("ok");
          kayit.iletilen.push(url);
          return yanit();
        },
      }),
    };
    Object.defineProperty(ctx, "container", { value: container, configurable: true });
    const nesne = new TlsKoprusu(ctx, {} as never);
    const getir = () => nesne.fetch(new Request("https://kopru/getir", { method: "POST", body: "{}" }));
    return { getir, kayit, container };
  }

  test("soguk_baslangicta_baglanti_hatasi_isinma_olur: 502 → 503 isinma, sabit günlük (adres/ayrıntı yok)", async () => icinde(async (ctx) => {
    const { getir, kayit } = kur(ctx, () => json(BAGLANTI.durum, BAGLANTI.govde));
    const y = await getir();
    expect(y.status).toBe(503);
    expect(await y.json()).toMatchObject({ hata: "isinma" });
    expect(kayit.baslatma).toBe(1);
    expect(kayit.iletilen).toEqual(["http://container/getir"]);
    expect(kayit.gunluk).toEqual([JSON.stringify({ olay: "kopru_isinma", baslatmadan_beri_ms: 0 })]);
  }));

  test("pencere_sinirinda_isinma_disinda_baglanti: sıcak Container yeniden başlatılmaz, süre İLK başlatmadan ölçülür", async () => icinde(async (ctx) => {
    const { getir, kayit } = kur(ctx, () => json(BAGLANTI.durum, BAGLANTI.govde));
    await getir();
    vi.setSystemTime(T0 + ISINMA_PENCERESI_MS);
    expect((await getir()).status).toBe(503);
    vi.setSystemTime(T0 + ISINMA_PENCERESI_MS + 1);
    const gec = await getir();
    expect(gec.status).toBe(502); // gerçek kopma: kapıda devre açar
    expect(await gec.json()).toEqual(BAGLANTI.govde);
    expect(kayit.baslatma).toBe(1);
  }));

  test("container_durup_yeniden_baslatilirsa_pencere_yeniden_acilir", async () => icinde(async (ctx) => {
    const { getir, kayit, container } = kur(ctx, () => json(BAGLANTI.durum, BAGLANTI.govde));
    await getir();
    vi.setSystemTime(T0 + 10 * ISINMA_PENCERESI_MS);
    container.running = false; // boşta kalınca durdu
    expect((await getir()).status).toBe(503);
    expect(kayit.baslatma).toBe(2);
  }));

  test("baslatma_ani_bilinmiyorsa (Container zaten çalışıyordu) isinma SAYILMAZ: kapalı başarısız", async () => icinde(async (ctx) => {
    const { getir, kayit } = kur(ctx, () => json(BAGLANTI.durum, BAGLANTI.govde), true);
    expect((await getir()).status).toBe(502);
    expect(kayit.baslatma).toBe(0);
    expect(kayit.gunluk).toEqual([JSON.stringify({ olay: "kopru_hata", kod: "baglanti", ayrinti: "ECONNRESET", ayakta_ms: null, konum: null })]);
  }));

  test("basarisiz_istek_tek_satir_kopru_hata_yazar: kod, evre, ayakta_ms, konum; başarılı istek yazmaz", async () => icinde(async (ctx) => {
    let yanit = () => new Response(JSON.stringify({ durum: 200, basliklar: {}, govde: "", govde_bayt: 0 }), { status: 200 });
    const { getir, kayit } = kur(ctx, () => yanit());
    await getir();
    expect(kayit.gunluk).toEqual([]);
    vi.setSystemTime(T0 + 5_000);
    yanit = () => new Response(JSON.stringify({ hata: "zaman_asimi", ayrinti: "tls" }), { status: 504, headers: { "x-kopru-konum": "ist01/EEUR/TR" } });
    const y = await getir();
    expect(y.status).toBe(504);
    expect(await y.json()).toEqual({ hata: "zaman_asimi", ayrinti: "tls" });
    expect(kayit.gunluk).toEqual([JSON.stringify({ olay: "kopru_hata", kod: "zaman_asimi", ayrinti: "tls", ayakta_ms: 5_000, konum: "ist01/EEUR/TR" })]);
    // Serbest metin (adres taşıyabilir) günlüğe girmez.
    kayit.gunluk.length = 0;
    yanit = () => new Response(JSON.stringify({ hata: "tls", ayrinti: "https://www.kvkk.gov.tr/?q=x" }), { status: 502, headers: { "x-kopru-konum": "203.0.113.9" } });
    await getir();
    expect(kayit.gunluk).toEqual([JSON.stringify({ olay: "kopru_hata", kod: "tls", ayrinti: null, ayakta_ms: 5_000, konum: null })]);
  }));

  test("pencere_icinde_baska_yanitlar_dokunulmadan_gecer: 200 zarfı, başka hata, 502 ama köprünün biçimi değil", async () => icinde(async (ctx) => {
    for (const [durum, govde] of [
      [200, { durum: 502, basliklar: {}, govde: "", govde_bayt: 0 }],
      [504, { hata: "zaman_asimi" }],
      [502, { hata: "baska" }],
      [502, "<html>json değil</html>"],
    ] as const) {
      const y = await kur(ctx, () => json(durum, govde)).getir();
      expect(y.status).toBe(durum);
      expect(y.headers.get("x-iz")).toBe("container");
      expect(await y.text()).toBe(typeof govde === "string" ? govde : JSON.stringify(govde));
    }
  }));
});
