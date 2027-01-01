// Programa teslimat (tasarım 2026-12-27 §8.2; ölçüt K7): gerçek Durable Object deposu, sahte saat, sahte alıcı. Ağa çıkılmaz.
//
// `ustaz-hukuk-bildirim`in Durable Object'i bu projede bağlı değildir (`gateway/wrangler.jsonc`yi değiştirmek gerekirdi). `Teslimat` yalnız `SqlStorage` ister: depo, kapının herhangi bir
// SQLite Durable Object'inden ödünç alınır (`kopru-worker.workers.test.ts`teki düzen). Her sınama kendi adıyla yeni bir nesne kullanır.

import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ANAHTAR_TAZELIK_SN } from "../../../kaplar/bildirim/src/http";
import { ARALIKLAR_SN, GUNLUK_TAVAN, Teslimat } from "../../../kaplar/bildirim/src/teslimat";

/** 27 Aralık 2026 12.00 İstanbul. */
const T0 = Date.UTC(2026, 11, 27, 9, 0, 0);
const DK = 60_000;
const SAAT = 60 * DK;
const GUN = 24 * SAAT;
const URL_A = "https://program.example.com/kanca";
const URL_B = "https://baska.example.com/kanca";

type Mesaj = { url: string; id: string; zaman: number; imzalar: string[]; govde: string; veri: { type: string; timestamp: string; data: Record<string, unknown> }; init: RequestInit };
type Alici = (m: Mesaj) => Response | Promise<Response>;

const haber = (no: number | string, ek: object = {}) => ({ id: `rg:2026-12-27/0/${no}:p1`, tur: "mevzuat.haber", govde: { no, ...ek } });
/** Programın kurulumda aldığı uç kimlikleri (adres → uç): mesajda gelmez. */
const kurulum = new Map<string, string>();
/** Alıcının vereceği doğrulama; üretim kodundan bağımsız yazıldı. */
async function dogrulama(uc: string, deger: unknown): Promise<string> {
  const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uc}.${deger}`));
  return btoa(String.fromCharCode(...new Uint8Array(ozet)));
}
/** Sınamaya doğru yanıt veren, haberde 200 dönen örnek program. */
const iyiAlici: Alici = async (m) => (m.veri.type === "takip.sinama" ? Response.json({ dogrulama: await dogrulama(kurulum.get(m.url)!, m.veri.data.deger) }) : new Response("tamam"));
const iso = (ms: number) => new Date(ms).toISOString();

class SahteSaat {
  now = T0;
  /** Açıkken `bekle` hemen dolar: alıcı süreyi aşmış olur. */
  sureDolsun = false;
  beklenen: number[] = [];
  simdi() {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    this.beklenen.push(ms);
    if (this.sureDolsun) return Promise.resolve();
    return new Promise((coz) => iptal?.addEventListener("abort", () => coz(), { once: true }));
  }
}

let depoNo = 0;
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  vi.spyOn(console, "log").mockImplementation((s: unknown) => void gunluk.push(String(s)));
});
afterEach(() => void vi.restoreAllMocks());

type Ortam = { t: Teslimat; saat: SahteSaat; gelen: Mesaj[]; alici: (a: Alici) => void; sql: SqlStorage; kur: () => Teslimat; kos: (ms?: number) => Promise<void> };

/** Sınamayı bir Durable Object'in içinde, boş depoyla koşar. */
function icinde(is: (o: Ortam) => Promise<void>): Promise<void> {
  const ad = env.BEKCI.idFromName(`teslimat-${depoNo++}`);
  return runInDurableObject(env.BEKCI.get(ad), async (_nesne, ctx) => {
    const saat = new SahteSaat();
    const gelen: Mesaj[] = [];
    let alici: Alici = iyiAlici;
    const getir = async (url: string, init: RequestInit): Promise<Response> => {
      const b = new Headers(init.headers);
      const govde = String(init.body);
      const m: Mesaj = { url, id: b.get("webhook-id")!, zaman: Number(b.get("webhook-timestamp")), imzalar: b.get("webhook-signature")!.split(" "), govde, veri: JSON.parse(govde), init };
      gelen.push(m);
      return alici(m);
    };
    const kur = () => new Teslimat({ sql: ctx.storage.sql, yasakHostlar: ["ustaz-hukuk.ornek.workers.dev"], saat, getir, rastgele: () => 0 });
    const t = kur();
    // `kos(ms)`: saat `ms` ilerler, sonra alarm çalmış gibi koşulur.
    const kos = async (ms = 0) => {
      saat.now += ms;
      await t.calistir(new Date(saat.now));
    };
    await is({ t, saat, gelen, alici: (a) => void (alici = a), sql: ctx.storage.sql, kur, kos });
  });
}

function ekleAdres(t: Teslimat, url = URL_A, proje = "p1"): string {
  const y = t.adresEkle(proje, url);
  if (!y.tamam) throw new Error(y.neden);
  kurulum.set(url, y.uc);
  return y.uc;
}

/** Sahipliği doğrulanmış uç; sınama mesajı `gelen`den temizlenir. */
async function acikUc(o: Ortam, url = URL_A, proje = "p1"): Promise<string> {
  const uc = ekleAdres(o.t, url, proje);
  await o.kos();
  o.gelen.length = 0;
  return uc;
}
const ucDurumu = (t: Teslimat, uc: string, proje = "p1") => t.durum(proje).uclar.find((u) => u.uc === uc)!;
const b64Coz = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function imzaTutar(acik: string, uc: string, m: Mesaj, imza: string): Promise<boolean> {
  const anahtar = await crypto.subtle.importKey("raw", b64Coz(acik.slice(5)), { name: "Ed25519" }, false, ["verify"]);
  const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uc}.${m.id}.${m.zaman}.${m.govde}`));
  return crypto.subtle.verify({ name: "Ed25519" }, anahtar, b64Coz(imza.slice(4)), ozet);
}

describe("sahiplik", () => {
  test("doğrulama dönmeden haber gitmez, dönünce aynı koşuda gider; uç kimliği mesajda yoktur", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.t.ekle(uc, haber(1));
      o.alici(() => new Response("tamam"));
      await o.kos();
      expect(o.gelen.map((m) => m.veri.type)).toEqual(["takip.sinama"]);
      expect(JSON.stringify([o.gelen[0]!.govde, ...new Headers(o.gelen[0]!.init.headers)])).not.toContain(uc);
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "dogrulanmadi", bekleyen: 0, dogrulama_bekleyen: 1, son_neden: "sinama_donmedi", sonraki_deneme: iso(T0 + 5_000) });

      o.alici(iyiAlici);
      await o.kos(5_000);
      expect(o.gelen.map((m) => m.veri.type)).toEqual(["takip.sinama", "takip.sinama", "mevzuat.haber"]);
      expect(o.gelen[1]!.id).toBe(o.gelen[0]!.id);
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "acik", bekleyen: 0, dogrulama_bekleyen: 0, son_neden: null, sonraki_deneme: null });
      expect(o.t.sonraki()).toBeNull();
    }));

  const json = (govde: unknown, tur = "application/json") => new Response(typeof govde === "string" ? govde : JSON.stringify(govde), { headers: { "content-type": tur } });
  test.each<[string, (m: Mesaj, dogru: string) => Response | Promise<Response>]>([
    ["mesajı olduğu gibi yansıtan", (m) => json(m.govde)],
    ["değeri dogrulama alanında yansıtan", (m) => json({ dogrulama: m.veri.data.deger })],
    ["değerin uçsuz özetini dönen", async (m) => json({ dogrulama: await dogrulama("", m.veri.data.deger) })],
    ["yanlış değer dönen", () => json({ dogrulama: "yanlis" })],
    ["doğru değeri başka metnin içinde dönen", (_m, dogru) => json({ dogrulama: `x${dogru}` })],
    ["doğru değeri başka alanda dönen", (_m, dogru) => json({ deger: dogru })],
    ["doğru değeri dizi içinde dönen", (_m, dogru) => json({ dogrulama: [dogru] })],
    ["JSON türü bildirmeyen", (_m, dogru) => json({ dogrulama: dogru }, "text/html")],
    ["bozuk JSON dönen", (_m, dogru) => json(`{"dogrulama":"${dogru}"`)],
    ["null dönen", () => json("null")],
    ["gövdesiz", () => new Response(null, { status: 204, headers: { "content-type": "application/json" } })],
    ["4 KB'ı aşan", (_m, dogru) => json(`{"dogrulama":"${dogru}"}${" ".repeat(4_096)}`)],
  ])("sınamayı geçemez: %s", (_ad, yanit) =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.alici(async (m) => yanit(m, await dogrulama(uc, m.veri.data.deger)));
      await o.kos();
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "dogrulanmadi", son_neden: "sinama_donmedi" });
    }),
  );

  test("karakter kümesi yazan tür ve fazladan alan kabul edilir", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.alici(async (m) => json({ dogrulama: await dogrulama(uc, m.veri.data.deger), surum: 2 }, "Application/JSON; charset=utf-8"));
      await o.kos();
      expect(ucDurumu(o.t, uc).durum).toBe("acik");
    }));

  test("başka ucun doğrulaması geçmez", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.alici(async (m) => json({ dogrulama: await dogrulama("uc_baska", m.veri.data.deger) }));
      await o.kos();
      expect(ucDurumu(o.t, uc).durum).toBe("dogrulanmadi");
    }));

  test("2xx olmayan yanıt doğru değeri taşısa da sahiplik sayılmaz", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.alici(async (m) => Response.json({ dogrulama: await dogrulama(uc, m.veri.data.deger) }, { status: 404 }));
      await o.kos();
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "dogrulanmadi", son_neden: "http_404" });
    }));

  test("yanıt gövdesinin 4 KB'tan sonrası okunmaz", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      let parca = 0;
      o.alici(() => {
        const govde = new ReadableStream<Uint8Array>(
          {
            pull(d) {
              parca += 1;
              d.enqueue(new Uint8Array(1_024).fill(32));
              if (parca > 50) d.close();
            },
          },
          { highWaterMark: 0 },
        );
        return new Response(govde, { headers: { "content-type": "application/json" } });
      });
      await o.kos();
      expect(parca).toBeLessThanOrEqual(6);
      expect(ucDurumu(o.t, uc).durum).toBe("dogrulanmadi");
    }));

  test("on denemede geçmezse dogrulanamadi olur, 30 gün günde bir yinelenir, sonra durur; bekleyen haber hep görünür", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.t.ekle(uc, haber(1));
      o.alici(() => new Response(null, { status: 401 }));
      const araliklar: number[] = [];
      for (let s = o.t.sonraki(); s !== null; s = o.t.sonraki()) {
        araliklar.push((s.getTime() - o.saat.now) / 1_000);
        await o.kos(s.getTime() - o.saat.now);
        const n = o.gelen.length;
        expect(ucDurumu(o.t, uc)).toMatchObject({ durum: n < 10 ? "dogrulanmadi" : "dogrulanamadi", bekleyen: 0, dogrulama_bekleyen: 1, teslim_edilemeyen: 0, son_neden: "http_401" });
        if (n === 10) expect(ucDurumu(o.t, uc).sonraki_deneme).toBe(iso(o.saat.now + GUN));
      }
      expect(araliklar).toEqual([...ARALIKLAR_SN, ...Array<number>(30).fill(86_400)]);
      expect(new Set(o.gelen.map((m) => m.id)).size).toBe(1);

      o.t.ekle(uc, haber(2));
      expect(o.t.sonraki()).toBeNull();
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "dogrulanamadi", dogrulama_bekleyen: 2, sonraki_deneme: null });

      // Yeniden ekleme: aynı uç kimliği, yeni değer; bekleyenler kendiliğinden gider.
      o.alici(iyiAlici);
      expect(ekleAdres(o.t)).toBe(uc);
      expect(ucDurumu(o.t, uc).durum).toBe("dogrulanmadi");
      await o.kos();
      expect(o.gelen.slice(40).map((m) => m.veri.type)).toEqual(["takip.sinama", "mevzuat.haber", "mevzuat.haber"]);
      expect(o.gelen[40]!.veri.data.deger).not.toBe(o.gelen[0]!.veri.data.deger);
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "acik", dogrulama_bekleyen: 0 });
    }));

  test("program beşinci gün düzelirse günlük sınama geçer, bekleyen haberler kendiliğinden gider", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.t.ekle(uc, haber(1));
      o.alici(() => new Response(null, { status: 401 }));
      for (let s = o.t.sonraki()!; s.getTime() < T0 + 5 * GUN; s = o.t.sonraki()!) await o.kos(s.getTime() - o.saat.now);
      o.alici(iyiAlici);
      o.t.ekle(uc, haber(2));
      const once = o.gelen.length;
      await o.kos(o.t.sonraki()!.getTime() - o.saat.now);
      expect(o.gelen.slice(once).map((m) => m.veri.data.no)).toEqual([undefined, 1, 2]);
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "acik", bekleyen: 0, dogrulama_bekleyen: 0 });
    }));

  test("art arda ekleme istek yağdırmaz: iki sınama arasında bir dakika, günde en çok on; fazlasının nedeni söylenir", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.alici(() => new Response(null, { status: 404 }));
      await o.kos();
      for (let i = 0; i < 250; i += 1) expect(o.t.adresEkle("p1", URL_A)).toEqual({ tamam: false, neden: expect.stringContaining("dakika") });
      await o.kos();
      expect(o.gelen).toHaveLength(1);
      expect(ucDurumu(o.t, uc).son_neden).toBe("http_404");

      o.saat.now += DK - 1;
      expect(o.t.adresEkle("p1", URL_A).tamam).toBe(false);
      o.saat.now += 1;
      for (let i = 2; i <= 10; i += 1) {
        expect(ekleAdres(o.t)).toBe(uc);
        await o.kos();
        expect(o.gelen).toHaveLength(i);
        o.saat.now += DK;
      }
      const sirada = o.t.sonraki();
      expect(o.t.adresEkle("p1", URL_A)).toEqual({ tamam: false, neden: expect.stringContaining("10") });
      expect(o.t.sonraki()).toEqual(sirada);
      expect(o.t.adresEkle("p1", URL_B).tamam).toBe(true); // başka adres etkilenmez

      o.saat.now = Date.UTC(2026, 11, 27, 21, 0, 0); // 28 Aralık 00.00 İstanbul
      expect(o.t.adresEkle("p1", URL_A).tamam).toBe(true);
    }));

  test("silip yeniden ekleme sınama tavanını aşamaz: projede günde 50 istek, nedeni söylenir, ertesi gün sürer", () =>
    icinde(async (o) => {
      o.alici(() => new Response(null, { status: 404 }));
      const nedenler = new Set<string>();
      for (let i = 0; i < 500; i += 1) {
        const y = o.t.adresEkle("p1", URL_A);
        await o.kos();
        if (y.tamam) o.t.adresSil("p1", y.uc);
        else nedenler.add(y.neden);
      }
      expect(o.gelen).toHaveLength(50);
      expect([...nedenler]).toEqual([expect.stringContaining("50")]);
      expect(o.t.durum("p1")).toMatchObject({ bugun_sinama: 50, sinama_tavani: 50, sinama_tavani_doldu: true, bugun_yollanan: 0, uclar: [] });

      expect(o.t.adresEkle("p2", URL_A).tamam).toBe(true); // başka projenin hakkı ayrıdır
      o.saat.now = Date.UTC(2026, 11, 27, 21, 0, 0); // 28 Aralık 00.00 İstanbul
      expect(o.t.durum("p1")).toMatchObject({ bugun_sinama: 0, sinama_tavani_doldu: false });
      expect(o.t.adresEkle("p1", URL_A).tamam).toBe(true);
    }));

  test("projede en çok 10 adres; sorgu ya da alt alan değiştirmek bunu aşmaz", () =>
    icinde(async (o) => {
      const uclar: string[] = [];
      for (let i = 0; i < 10; i += 1) uclar.push(ekleAdres(o.t, i % 2 ? `https://a${i}.example.com/` : `https://program.example.com/?${i}`));
      for (const url of ["https://program.example.com/?99", "https://a99.example.com/"]) expect(o.t.adresEkle("p1", url)).toEqual({ tamam: false, neden: expect.stringContaining("en çok 10 adres") });
      expect(o.t.durum("p1").uclar).toHaveLength(10);
      expect(o.t.adresEkle("p2", "https://program.example.com/?99").tamam).toBe(true);
      o.saat.now += DK;
      expect(ekleAdres(o.t, "https://program.example.com/?0")).toBe(uclar[0]); // kayıtlı adres yeniden sınanabilir
      o.t.adresSil("p1", uclar[1]!);
      expect(o.t.adresEkle("p1", "https://a99.example.com/").tamam).toBe(true);
    }));

  test("sınamanın yeniden denemeleri de 50'ye sayılır; dolunca yarına kalır, deneme harcanmaz, sağlam adresin haberi gider", () =>
    icinde(async (o) => {
      const saglam = await acikUc(o, URL_B);
      o.alici((m) => new Response(null, { status: m.url === URL_B ? 200 : 404 }));
      const olu = Array.from({ length: 9 }, (_, i) => ekleAdres(o.t, `https://program.example.com/?${i}`));
      const gunde = new Map<string, number>();
      for (let s = o.t.sonraki(), n = 0; s !== null; s = o.t.sonraki()) {
        await o.kos(Math.max(0, s.getTime() - o.saat.now));
        const gun = iso(o.saat.now + 3 * SAAT).slice(0, 10);
        gunde.set(gun, (gunde.get(gun) ?? 0) + o.gelen.length - n);
        n = o.gelen.length;
        if (o.t.durum("p1").sinama_tavani_doldu && gunde.size === 1) {
          o.t.ekle(saglam, haber(`h${n}`));
          await o.kos();
          expect(o.gelen).toHaveLength(n + 1);
          n += 1;
          expect(ucDurumu(o.t, olu[8]!).sonraki_deneme).toBe("2026-12-27T21:00:00.000Z");
        }
      }
      expect(gunde.get("2026-12-27")).toBe(49); // sağlam adresin sınamasıyla 50
      expect(Math.max(...gunde.values())).toBeLessThanOrEqual(50);
      // Ertelenen deneme sayılmaz: her ölü uç kırk kez sınandı.
      expect(olu.map((uc) => o.gelen.filter((m) => m.url === ucDurumu(o.t, uc).url).length)).toEqual(Array(9).fill(40));
    }));

  test("yoldaki eski sınama yeniden eklenen ucu etiketlemez, bekletmez, kapatmaz", () =>
    icinde(async (o) => {
      for (const [durum, basliklar] of [
        [401, {}],
        [429, { "retry-after": "86400" }],
        [410, {}],
      ] as const) {
        const url = `https://program.example.com/?${durum}`;
        const uc = ekleAdres(o.t, url);
        o.sql.exec("UPDATE teslimat_is SET deneme = 9 WHERE uc = ?", uc); // sıradaki, onuncu deneme
        o.alici(() => {
          o.saat.now += DK;
          ekleAdres(o.t, url);
          o.alici(iyiAlici);
          return new Response(null, { status: durum, headers: basliklar });
        });
        o.gelen.length = 0;
        const { kos } = o;
        await kos();
        // Aynı koşuda yeni sınama gider ve geçer.
        expect(o.gelen).toHaveLength(2);
        expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "acik", son_neden: null });
      }
    }));

  test("doğrulanmış adres yeniden eklenince sınama yollanmaz; kabul edilmeyen adres hiçbir şey yazmaz", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      for (let i = 0; i < 20; i += 1) expect(o.t.adresEkle("p1", URL_A)).toEqual({ tamam: true, uc, durum: "acik" });
      expect(o.t.sonraki()).toBeNull();
      expect(o.t.adresEkle("p1", "https://ustaz-hukuk.ornek.workers.dev/mcp")).toMatchObject({ tamam: false });
      expect(o.t.adresEkle("p1", "http://program.example.com/")).toMatchObject({ tamam: false });
      expect(o.t.durum("p1").uclar).toHaveLength(1);
    }));

  // `adres.test.ts` Node'da koşar; canlıda adresi workerd'nin `URL`ü çözer.
  test("IP'nin başka yazımları Workers çalışma zamanında da reddedilir", () =>
    icinde(async (o) => {
      for (const url of ["https://0x7f.1/", "https://2130706433/", "https://127.0.0.1./", "https://１２７.0.0.1/", "https://[::ffff:10.0.0.1]/", "https://x.internal./"])
        expect(o.t.adresEkle("p1", url), url).toMatchObject({ tamam: false });
      expect(o.t.sonraki()).toBeNull();
    }));

  test("aynı adres iki projede iki ayrı uçtur", () =>
    icinde(async (o) => {
      const a = ekleAdres(o.t, URL_A, "p1");
      const b = ekleAdres(o.t, URL_A, "p2");
      expect(a).not.toBe(b);
      for (const uc of [a, b]) expect(uc).toMatch(/^uc_[0-9a-f]{32}$/);
    }));
});

describe("mesaj", () => {
  test("biçimi ve imzası Standard Webhooks'a uyar, yönlendirme izlenmez", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1, { ad: "Kişisel Verilerin Korunması Kanunu" }));
      await o.kos(3 * DK);
      const m = o.gelen[0]!;
      expect(m.url).toBe(URL_A);
      expect(m.init).toMatchObject({ method: "POST", redirect: "manual" });
      expect(new Headers(m.init.headers).get("content-type")).toBe("application/json");
      expect(m.id).toBe("rg:2026-12-27/0/1:p1");
      expect(m.zaman).toBe((T0 + 3 * DK) / 1_000);
      expect(m.veri).toEqual({ type: "mevzuat.haber", timestamp: "2026-12-27T09:00:00.000Z", data: { no: 1, ad: "Kişisel Verilerin Korunması Kanunu" } });
      const { acik } = (await o.t.anahtarlar())[0]!;
      expect(m.imzalar).toHaveLength(1);
      expect(await imzaTutar(acik, uc, m, m.imzalar[0]!)).toBe(true);
      expect(await imzaTutar(acik, "uc_baska", m, m.imzalar[0]!)).toBe(false);
      expect(JSON.stringify([...new Headers(m.init.headers)])).not.toContain(uc);
    }));

  test("aynı haber iki kez eklenirse tek teslimat; teslimden sonra da yinelenmez", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      o.t.ekle(uc, haber(1, { baska: true }));
      await o.kos();
      o.t.ekle(uc, haber(1));
      expect(o.t.sonraki()).toBeNull();
      await o.kos(GUN);
      expect(o.gelen).toHaveLength(1);
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 0, teslim_edilemeyen: 0, son_neden: null });
    }));

  test("20 KB'ı aşan haber yollanmaz ama kaybolmaz: durumda görünür", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1, { metin: "ş".repeat(10_240) }));
      expect(o.t.sonraki()).toBeNull();
      expect(ucDurumu(o.t, uc)).toMatchObject({ teslim_edilemeyen: 1, son_neden: "cok_buyuk" });
      expect(o.t.yenidenYolla(uc)).toBe(0);
    }));

  test("bilinmeyen uç ve imzalanamayan kimlik hemen hata verir", () =>
    icinde(async (o) => {
      expect(() => o.t.ekle("uc_yok", haber(1))).toThrow("bilinmeyen uç");
      const uc = await acikUc(o);
      expect(() => o.t.ekle(uc, { ...haber(1), id: "rg.1" })).toThrow(TypeError);
      expect(() => o.t.ekle(uc, { ...haber(1), id: "" })).toThrow(TypeError);
    }));

  test("gövdesi teslimden sonra saklanmaz", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1, { iz: "saklanan-metin" }));
      expect(JSON.stringify(o.sql.exec("SELECT * FROM teslimat_is").toArray())).toContain("saklanan-metin");
      await o.kos();
      expect(JSON.stringify(o.sql.exec("SELECT * FROM teslimat_is").toArray())).not.toContain("saklanan-metin");
    }));
});

describe("temizlik", () => {
  const satir = (o: Ortam) => Number(o.sql.exec("SELECT COUNT(*) AS n FROM teslimat_is WHERE sinama IS NULL").one().n);

  test("teslim edilen 90, teslim edilemeyen 180 gün sonra, ekleme sırasında silinir; o güne kadar yineleme koruması sürer", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      await o.kos();
      o.t.ekle(uc, haber(2, { metin: "x".repeat(21_000) })); // cok_buyuk: teslim edilemedi
      o.saat.now = T0 + 90 * GUN - 1;
      o.t.ekle(uc, haber(1));
      expect(o.t.sonraki()).toBeNull();
      expect(satir(o)).toBe(2);

      o.saat.now = T0 + 90 * GUN;
      o.t.ekle(uc, haber(3));
      await o.kos();
      expect(satir(o)).toBe(2); // 1 gitti, 3 geldi
      expect(ucDurumu(o.t, uc).teslim_edilemeyen).toBe(1);

      o.saat.now = T0 + 180 * GUN - 1;
      o.t.ekle(uc, haber(4));
      expect(ucDurumu(o.t, uc).teslim_edilemeyen).toBe(1);
      o.saat.now += 1;
      o.t.ekle(uc, haber(5));
      expect(ucDurumu(o.t, uc).teslim_edilemeyen).toBe(0);
    }));

  test("süre son denemeden başlar; yeniden yollanan haber silinmez", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.alici(() => new Response(null, { status: 500 }));
      o.t.ekle(uc, haber(1));
      for (const sn of ARALIKLAR_SN) await o.kos(sn * 1_000);
      const bitti = o.saat.now;
      o.saat.now = bitti + 180 * GUN - 1;
      o.t.ekle(uc, haber(2));
      expect(o.t.yenidenYolla(uc)).toBe(1);
      o.saat.now += GUN;
      o.t.ekle(uc, haber(3));
      expect(ucDurumu(o.t, uc).bekleyen).toBe(3);
    }));

  test("doğrulanamayan adreste bekleyen haber de 180 günden sonra silinir", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.t.ekle(uc, haber(1));
      o.saat.now += 180 * GUN - 1;
      o.t.ekle(uc, haber(2));
      expect(ucDurumu(o.t, uc).dogrulama_bekleyen).toBe(2);
      o.saat.now += 1;
      o.t.ekle(uc, haber(3));
      expect(ucDurumu(o.t, uc).dogrulama_bekleyen).toBe(2);
    }));

  test("birikmiş satırlar küçük parçalarla silinir", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      for (let i = 1; i <= 50; i += 1) o.t.ekle(uc, haber(i));
      for (let i = 0; i < 5; i += 1) await o.kos();
      o.saat.now += 91 * GUN;
      const sayilar = [];
      for (let i = 51; i <= 53; i += 1) {
        o.t.ekle(uc, haber(i));
        sayilar.push(satir(o));
      }
      expect(sayilar).toEqual([32, 13, 3]); // çağrı başına 20 satır; ilkinde biri teslim edilmiş sınama mesajıdır
    }));
});

describe("yeniden deneme", () => {
  test("500: on deneme, standardın aralıklarıyla; sonra teslim_edilemedi, yeniden_yolla aynı kimlikle", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.alici(() => new Response("hata", { status: 500 }));
      o.t.ekle(uc, haber(1));
      const zamanlar: number[] = [];
      for (let s = o.t.sonraki(); s !== null; s = o.t.sonraki()) {
        zamanlar.push((s.getTime() - o.saat.now) / 1_000);
        // Vaktinden bir milisaniye önce koşulursa gitmez.
        const once = o.gelen.length;
        await o.kos(s.getTime() - o.saat.now - 1);
        expect(o.gelen).toHaveLength(once);
        await o.kos(1);
      }
      expect(zamanlar).toEqual([...ARALIKLAR_SN]);
      expect(o.gelen).toHaveLength(10);
      expect(new Set(o.gelen.map((m) => `${m.id} ${m.govde}`)).size).toBe(1);
      expect(new Set(o.gelen.map((m) => m.zaman)).size).toBe(10); // her deneme kendi zamanıyla yeniden imzalanır
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "acik", bekleyen: 0, teslim_edilemeyen: 1, son_neden: "http_500" });

      o.alici(iyiAlici);
      expect(o.t.yenidenYolla(uc)).toBe(1);
      await o.kos();
      expect(o.gelen).toHaveLength(11);
      expect(o.gelen[10]).toMatchObject({ id: o.gelen[0]!.id, govde: o.gelen[0]!.govde });
      expect(ucDurumu(o.t, uc)).toMatchObject({ teslim_edilemeyen: 0, son_teslim: new Date(o.saat.now).toISOString() });
      expect(o.t.yenidenYolla(uc)).toBe(0);
    }));

  test("rastgele pay yalnız geciktirir, en çok onda bir", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      const t = new Teslimat({ sql: o.sql, yasakHostlar: [], saat: o.saat, getir: async () => new Response(null, { status: 500 }), rastgele: () => 0.999 });
      t.ekle(uc, haber(1));
      await t.calistir(new Date(o.saat.now));
      await t.calistir(new Date((o.saat.now += 6_000)));
      const sn = (t.sonraki()!.getTime() - o.saat.now) / 1_000;
      expect(sn).toBeGreaterThan(300);
      expect(sn).toBeLessThanOrEqual(330);
    }));

  test.each([
    ["saniye", "600", 600],
    ["tarih", new Date(T0 + 600_000).toUTCString(), 600],
    ["aralıktan kısa", "1", 5],
    ["geçmiş tarih", new Date(T0 - 600_000).toUTCString(), 5],
    ["bozuk", "yarın", 5],
    ["eksi", "-600", 5],
    ["aşırı uzun: bir gün", "999999999", 86_400],
  ])("429 + Retry-After (%s)", (_ad, deger, sn) =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.alici(() => new Response(null, { status: 429, headers: { "retry-after": deger } }));
      o.t.ekle(uc, haber(1));
      await o.kos();
      expect((o.t.sonraki()!.getTime() - T0) / 1_000).toBe(sn);
    }),
  );

  test("Retry-After aynı uca giden öbür haberi de bekletir, başka ucu bekletmez", () =>
    icinde(async (o) => {
      const a = await acikUc(o, URL_A);
      const b = await acikUc(o, URL_B);
      o.alici((m) => (m.url === URL_A ? new Response(null, { status: 503, headers: { "retry-after": "600" } }) : new Response("tamam")));
      o.t.ekle(a, haber(1));
      await o.kos();
      o.t.ekle(a, haber(2));
      o.t.ekle(b, haber(3));
      await o.kos(599_000);
      expect(o.gelen.map((m) => m.veri.data.no)).toEqual([1, 3]);
      await o.kos(1_000);
      expect(o.gelen.map((m) => m.veri.data.no).sort()).toEqual([1, 1, 2, 3]);
    }));

  test("yeniden_yolla ucun Retry-After beklemesini de sıfırlar; sayıya sınama mesajı girmez", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.alici(() => new Response(null, { status: 503, headers: o.gelen.length >= 10 ? { "retry-after": "86400" } : {} }));
      o.t.ekle(uc, haber(1));
      for (const sn of ARALIKLAR_SN) await o.kos(sn * 1_000);
      expect(o.gelen).toHaveLength(10);
      o.alici(iyiAlici);
      expect(o.t.yenidenYolla(uc)).toBe(1);
      expect(o.t.sonraki()!.getTime()).toBe(o.saat.now);
      await o.kos();
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 0, teslim_edilemeyen: 0 });

      const b = ekleAdres(o.t, URL_B);
      o.alici(() => new Response(null, { status: 404 }));
      while (o.t.sonraki() !== null) await o.kos(o.t.sonraki()!.getTime() - o.saat.now);
      expect(o.t.yenidenYolla(b)).toBe(0);
      expect(o.t.sonraki()).toBeNull();
    }));

  test("301 izlenmez, başarısız sayılır", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.alici(() => new Response(null, { status: 301, headers: { location: URL_B } }));
      o.t.ekle(uc, haber(1));
      await o.kos();
      expect(o.gelen.map((m) => m.url)).toEqual([URL_A]);
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 1, son_neden: "yonlendirme" });
    }));

  test("410 adresi kapatır: bekleyenler ve sonradan gelenler yollanmaz ama listede kalır; yeniden doğrulanınca yeniden_yolla ile gider", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.alici(() => new Response(null, { status: 500 }));
      o.t.ekle(uc, haber(1));
      await o.kos();
      o.alici(() => new Response(null, { status: 410 }));
      o.t.ekle(uc, haber(2));
      await o.kos();
      o.t.ekle(uc, haber(3));
      expect(o.t.sonraki()).toBeNull();
      await o.kos(GUN);
      expect(o.gelen).toHaveLength(2);
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "kapali", bekleyen: 0, teslim_edilemeyen: 3, son_neden: "adres_kapandi" });
      expect(o.t.yenidenYolla(uc)).toBe(0);

      o.alici(iyiAlici);
      expect(ekleAdres(o.t)).toBe(uc);
      await o.kos();
      expect(o.t.yenidenYolla(uc)).toBe(3);
      await o.kos();
      expect(o.gelen.slice(3).map((m) => m.veri.data.no).sort()).toEqual([1, 2, 3]);
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "acik", teslim_edilemeyen: 0 });
    }));

  test("adres kapanıp yeniden eklenince yoldaki eski haberin 410'u ve Retry-After'ı yeni sınamaya geçmez, 200'ü sayılır", () =>
    icinde(async (o) => {
      for (const [durum, basliklar, edilemeyen] of [
        [410, {}, 2],
        [503, { "retry-after": "86400" }, 2],
        [200, {}, 1],
      ] as const) {
        const url = `https://program.example.com/?${durum}`;
        const uc = await acikUc(o, url);
        o.saat.now += DK;
        o.t.ekle(uc, haber(1));
        o.t.ekle(uc, haber(2));
        o.alici(async (m) => {
          if (m.veri.type === "takip.sinama") return iyiAlici(m);
          if (m.veri.data.no === 1) return new Response(null, { status: 410 });
          await vi.waitFor(() => expect(ucDurumu(o.t, uc).durum).toBe("kapali"), { interval: 1 });
          expect(ekleAdres(o.t, url)).toBe(uc);
          return new Response(null, { status: durum, headers: basliklar });
        });
        await o.kos();
        expect(o.gelen.map((m) => m.veri.type), `${durum}`).toEqual(["mevzuat.haber", "mevzuat.haber", "takip.sinama"]);
        expect(ucDurumu(o.t, uc), `${durum}`).toMatchObject({ durum: "acik", bekleyen: 0, teslim_edilemeyen: edilemeyen, sonraki_deneme: null });
        o.alici(iyiAlici);
      }
    }));

  test("15 saniyede yanıt gelmezse başarısız sayılır ve istek iptal edilir", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      let sinyal: AbortSignal | null | undefined;
      o.alici((m) => {
        sinyal = m.init.signal;
        return new Promise<Response>(() => {});
      });
      o.t.ekle(uc, haber(1));
      o.saat.beklenen = [];
      o.saat.sureDolsun = true;
      await o.kos();
      expect(o.saat.beklenen).toEqual([15_000]);
      expect(sinyal?.aborted).toBe(true);
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 1, son_neden: "zaman_asimi" });
    }));

  test("sınama yanıtının gövdesi asılı kalırsa da süre dolar", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.alici(async () => {
        // Başlıklar geldikten sonra süre dolar.
        return new Response(new ReadableStream({ start() {} }), { headers: { "content-type": "application/json" } });
      });
      const bekle = o.saat.bekle.bind(o.saat);
      o.saat.bekle = (ms, iptal) => (ms === 15_000 ? new Promise((coz) => setTimeout(coz, 20)) : bekle(ms, iptal));
      await o.kos();
      expect(ucDurumu(o.t, uc)).toMatchObject({ durum: "dogrulanmadi", son_neden: "zaman_asimi" });
    }));

  test("200 + 5 MB gövde: başarılı, gövde okunmaz ve bırakılır", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      let uretilen = 0;
      let birakildi = false;
      o.alici(
        () =>
          new Response(
            new ReadableStream<Uint8Array>(
              {
                pull(d) {
                  uretilen += 1_048_576;
                  d.enqueue(new Uint8Array(1_048_576));
                  if (uretilen >= 5 * 1_048_576) d.close();
                },
                cancel() {
                  birakildi = true;
                },
              },
              { highWaterMark: 0 },
            ),
          ),
      );
      o.t.ekle(uc, haber(1));
      await o.kos();
      expect(uretilen).toBe(0);
      expect(birakildi).toBe(true);
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 0, teslim_edilemeyen: 0 });
    }));

  test("bağlantı hatası yeniden denenir; hatanın iletisi saklanmaz, günlüğe yazılmaz", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.alici(() => Promise.reject(new TypeError(`bağlanamadı: ${URL_A}`)));
      o.t.ekle(uc, haber(1));
      for (const sn of ARALIKLAR_SN) await o.kos(sn * 1_000);
      expect(ucDurumu(o.t, uc)).toMatchObject({ teslim_edilemeyen: 1, son_neden: "baglanti" });
      expect(gunluk.map((s) => JSON.parse(s))).toEqual([{ olay: "teslim_edilemedi", uc, neden: "baglanti" }]);
    }));
});

describe("koşu", () => {
  test("eşzamanlı iki koşu aynı haberi iki kez yollamaz", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      await Promise.all([o.kos(), o.kos()]);
      expect(o.gelen).toHaveLength(1);
    }));

  test("yolda kesilen koşudan sonra yeni nesne kaldığı yerden sürer, deneme sayısı artmış kalır", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      o.alici(() => new Promise<Response>(() => {})); // yanıt hiç gelmez; nesne bu sırada düşer
      void o.t.calistir(new Date(o.saat.now));
      await vi.waitFor(() => expect(o.gelen).toHaveLength(1));
      const yeni = o.kur();
      o.alici(iyiAlici);
      const s = yeni.sonraki()!;
      expect(s.getTime()).toBeGreaterThan(o.saat.now);
      o.saat.now = s.getTime();
      await yeni.calistir(s);
      expect(o.gelen).toHaveLength(2);
      expect(ucDurumu(yeni, uc)).toMatchObject({ bekleyen: 0, teslim_edilemeyen: 0 });
      expect(yeni.sonraki()).toBeNull();
    }));

  test("son denemesi yolda kesilen haber askıda kalmaz: teslim_edilemedi olur", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      o.sql.exec("UPDATE teslimat_is SET deneme = 10, son_neden = 'http_500' WHERE sinama IS NULL");
      await o.kos();
      expect(o.gelen).toHaveLength(0);
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 0, teslim_edilemeyen: 1 });
    }));

  test("bir koşu sınırlı iş yapar, kalan için sonraki() geçmişte ya da şimdidedir; hepsi gider", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      for (let i = 1; i <= 50; i += 1) o.t.ekle(uc, haber(i));
      let ucusta = 0;
      let enCok = 0;
      o.alici(async () => {
        enCok = Math.max(enCok, (ucusta += 1));
        await new Promise((coz) => setTimeout(coz, 1));
        ucusta -= 1;
        return new Response("tamam");
      });
      await o.kos();
      expect(o.gelen.length).toBeLessThan(50);
      expect(o.t.sonraki()!.getTime()).toBeLessThanOrEqual(o.saat.now);
      for (let i = 0; i < 10 && o.t.sonraki() !== null; i += 1) await o.kos();
      expect(o.gelen).toHaveLength(50);
      expect(enCok).toBeLessThanOrEqual(5);
    }));

  test("iç hata fırlatmaz, günlüğe sabit ad yazar, sonraki() sıcak döngüye izin vermez", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      o.sql.exec("UPDATE teslimat_anahtar SET ozel = 'bozuk'");
      await expect(o.kos()).resolves.toBeUndefined();
      expect(o.gelen).toHaveLength(0);
      expect(gunluk).toEqual(['{"olay":"teslimat_ic_hata"}']);
      expect(o.t.sonraki()!.getTime()).toBe(o.saat.now + 60_000);
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 1, teslim_edilemeyen: 0, sonraki_deneme: iso(o.saat.now + 60_000) });
    }));

  test("süren iç hata durumda sabit kodla görünür, nesne yeniden kurulunca da; geçince kalkar", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      expect(o.t.durum("p1").ic_hata).toBeNull();
      o.t.ekle(uc, haber(1));
      const { ozel } = o.sql.exec<{ ozel: string }>("SELECT ozel FROM teslimat_anahtar").one();
      o.sql.exec("UPDATE teslimat_anahtar SET ozel = 'bozuk'");
      await o.kos();
      expect(o.t.durum("p1").ic_hata).toBe("teslimat_ic_hata");
      const yeni = o.kur();
      expect(yeni.durum("p1").ic_hata).toBe("teslimat_ic_hata");
      expect(yeni.sonraki()!.getTime()).toBe(o.saat.now + 60_000);

      o.sql.exec("UPDATE teslimat_anahtar SET ozel = ?", ozel);
      await o.kos(60_000);
      expect(o.gelen).toHaveLength(1);
      expect(o.t.durum("p1").ic_hata).toBeNull();
      expect(o.kur().durum("p1").ic_hata).toBeNull();
    }));

  test("iç hatanın işi silinirse de hata bir sonraki başarılı koşuda kalkar, alarm sonra susar", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      o.sql.exec("UPDATE teslimat_anahtar SET ozel = 'bozuk'");
      await o.kos();
      o.t.adresSil("p1", uc);
      expect(o.t.durum("p2").ic_hata).toBe("teslimat_ic_hata");
      expect(o.t.sonraki()!.getTime()).toBe(o.saat.now + 60_000);
      await o.kos(60_000);
      expect(o.t.durum("p2").ic_hata).toBeNull();
      expect(o.t.sonraki()).toBeNull();
    }));

  test("iç hata sürerken öbür işin ileri tarihi beklenmez: hata bir dakika sonraki başarılı koşuda kalkar", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      const b = await acikUc(o, URL_B, "p2");
      o.alici(() => new Response(null, { status: 500 }));
      o.t.ekle(b, haber(2));
      for (const sn of ARALIKLAR_SN.slice(0, 5)) await o.kos(sn * 1_000); // p2'nin sıradaki denemesi 5 saat sonra
      const ileri = o.saat.now + 5 * SAAT;
      expect(o.t.sonraki()!.getTime()).toBe(ileri);

      const { ozel } = o.sql.exec<{ ozel: string }>("SELECT ozel FROM teslimat_anahtar").one();
      o.sql.exec("UPDATE teslimat_anahtar SET ozel = 'bozuk'");
      o.t.ekle(uc, haber(1));
      await o.kos();
      o.t.adresSil("p1", uc);
      o.sql.exec("UPDATE teslimat_anahtar SET ozel = ?", ozel);
      expect(o.t.sonraki()!.getTime()).toBe(o.saat.now + 60_000);
      await o.kos(60_000);
      expect(o.t.durum("p3").ic_hata).toBeNull();
      expect(o.t.sonraki()!.getTime()).toBe(ileri);
    }));

  test("beşten çok birikmiş uçta da sıra döner: en uzun süredir istek gitmeyen uç önce", () =>
    icinde(async (o) => {
      const olu = [];
      for (let i = 0; i < 7; i += 1) olu.push(await acikUc(o, `https://program.example.com/?${i}`));
      const saglam = await acikUc(o, URL_B);
      o.alici((m) => new Response(null, { status: m.url === URL_B ? 200 : 500 }));
      for (const uc of olu) for (let i = 1; i <= 20; i += 1) o.t.ekle(uc, haber(i));
      o.t.ekle(saglam, haber("s1"));
      await o.kos();
      expect(o.gelen).toHaveLength(20);
      expect(o.gelen.findIndex((m) => m.url === URL_B)).toBeLessThan(8);
      // Yük eşit dağılır: hiçbir uç öbüründen iki istekten fazla önde değil.
      const sayilar = olu.map((_, i) => o.gelen.filter((m) => m.url.endsWith(`?${i}`)).length);
      expect(Math.max(...sayilar) - Math.min(...sayilar)).toBeLessThanOrEqual(1);
    }));

  test("ölü uçta biriken 60 haber sağlam ucun haberini geciktirmez, günlük tavanı doldurmaz", () =>
    icinde(async (o) => {
      const olu = await acikUc(o, URL_A);
      const saglam = await acikUc(o, URL_B);
      o.alici((m) => new Response(null, { status: m.url === URL_A ? 500 : 200 }));
      for (let i = 1; i <= 60; i += 1) o.t.ekle(olu, haber(i));
      o.t.ekle(saglam, haber("s1"));
      await o.kos(); // sıradaki 60 haberin ardında beklemez: ilk koşuda gider
      expect(o.gelen.filter((m) => m.url === URL_B).map((m) => m.veri.data.no)).toEqual(["s1"]);

      while (o.t.sonraki()!.getTime() <= T0 + 11 * SAAT) await o.kos(Math.max(0, o.t.sonraki()!.getTime() - o.saat.now));
      expect(o.gelen.filter((m) => m.url === URL_A).length).toBeGreaterThan(GUNLUK_TAVAN);
      o.t.ekle(saglam, haber("s2"));
      await o.kos();
      expect(ucDurumu(o.t, saglam)).toMatchObject({ bekleyen: 0, teslim_edilemeyen: 0, son_teslim: iso(o.saat.now) });
      expect(o.t.durum("p1")).toMatchObject({ bugun_yollanan: 62, bugun_sinama: 2, tavan_doldu: false });
    }));

  test("silinen adresin bütün izi silinir, bekleyeni yollanmaz", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      o.t.ekle(uc, haber(1));
      o.t.ekle(uc, haber(2, { metin: "x".repeat(21_000) })); // teslim edilemedi
      expect(o.t.adresSil("p2", uc)).toBeNull();
      expect(o.t.adresSil("p1", uc)).toBe(2); // sınama mesajı sayılmaz
      expect(o.t.adresSil("p1", uc)).toBeNull();
      expect(o.t.sonraki()).toBeNull();
      await o.kos();
      expect(o.gelen).toHaveLength(0);
      expect(o.t.durum("p1").uclar).toEqual([]);
      expect(JSON.stringify([...o.sql.exec("SELECT * FROM teslimat_is"), ...o.sql.exec("SELECT * FROM teslimat_uc")])).toBe("[]");
    }));

  test("yanıt beklenirken silinen adres geri gelmez", () =>
    icinde(async (o) => {
      const uc = ekleAdres(o.t);
      o.alici((m) => {
        o.t.adresSil("p1", uc);
        return iyiAlici(m);
      });
      await o.kos();
      expect(o.t.durum("p1").uclar).toEqual([]);
    }));
});

describe("günlük tavan", () => {
  test("projede günde 200 mesaj: dolunca kalan ertesi İstanbul gününe kalır, durumda yazar, deneme harcanmaz", () =>
    icinde(async (o) => {
      const uc = await acikUc(o); // sınama mesajı ayrı sayılır
      const b = await acikUc(o, URL_B, "p2");
      for (let i = 1; i <= 205; i += 1) o.t.ekle(uc, haber(i));
      for (let i = 0; i < 20 && o.t.sonraki() !== null && o.t.sonraki()!.getTime() <= o.saat.now; i += 1) await o.kos();
      expect(GUNLUK_TAVAN).toBe(200);
      expect(o.gelen).toHaveLength(200);
      expect(o.t.durum("p1")).toMatchObject({ bugun_yollanan: 200, gunluk_tavan: 200, tavan_doldu: true });
      expect(ucDurumu(o.t, uc).bekleyen).toBe(5);
      // 28 Aralık 00.00 İstanbul
      expect(o.t.sonraki()!.toISOString()).toBe("2026-12-27T21:00:00.000Z");

      // Başka proje etkilenmez.
      o.t.ekle(b, haber(1));
      await o.kos();
      expect(o.gelen).toHaveLength(201);

      await o.kos(12 * SAAT);
      expect(o.gelen).toHaveLength(206);
      expect(o.t.durum("p1")).toMatchObject({ bugun_yollanan: 5, tavan_doldu: false });
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 0, teslim_edilemeyen: 0 });
    }));
});

describe("günlük tavan ve yeniden deneme", () => {
  test("dolan haber tavanı sıradaki sınamayı ertelemez", () =>
    icinde(async (o) => {
      const uclar = [];
      for (let i = 0; i < 5; i += 1) uclar.push(await acikUc(o, `https://program.example.com/?${i}`));
      const yeni = ekleAdres(o.t);
      o.alici((m) => new Response(null, { status: m.url === URL_A ? 404 : 200 }));
      for (let i = 1; i <= 200; i += 1) o.t.ekle(uclar[0]!, haber(i));
      for (let i = 0; i < 11; i += 1) await o.kos();
      expect(o.t.durum("p1").tavan_doldu).toBe(true);
      await o.kos(DK); // sınama yinelenir: sıradaki seçimde yeni uç en sondadır
      expect(ekleAdres(o.t)).toBe(yeni);
      for (const uc of uclar) o.t.ekle(uc, haber("son")); // ilk beşlik yalnız ertelenen haberlerdir
      o.gelen.length = 0;
      await o.kos();
      expect(o.gelen.map((m) => m.veri.type)).toEqual(["takip.sinama"]);
    }));

  test("dolan sınama tavanı bekleyen haberi ertelemez", () =>
    icinde(async (o) => {
      const saglam = await acikUc(o, URL_B);
      o.alici(() => new Response(null, { status: 500 }));
      o.t.ekle(saglam, haber(1));
      await o.kos();
      await o.kos(5_000); // sıradaki deneme 5 dakika sonra
      const yeni = ekleAdres(o.t);
      o.sql.exec("UPDATE teslimat_gun SET sinama = 50");
      await o.kos();
      expect(ucDurumu(o.t, yeni).sonraki_deneme).toBe("2026-12-27T21:00:00.000Z");
      expect(ucDurumu(o.t, saglam).sonraki_deneme).toBe(iso(o.saat.now + 300_000));
    }));

  test("tavan dolunca yalnız yeni mesaj bekler: başlamış olanın yeniden denemesi sürer", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      let kirik = true;
      o.alici((m) => new Response(null, { status: m.veri.data.no === 1 && kirik ? 500 : 200 }));
      for (let i = 1; i <= 201; i += 1) o.t.ekle(uc, haber(i));
      for (let i = 0; i < 11; i += 1) await o.kos();
      expect(o.t.durum("p1")).toMatchObject({ bugun_yollanan: 200, tavan_doldu: true });
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 2, sonraki_deneme: iso(T0 + 5_000) });
      kirik = false;
      await o.kos(5_000);
      expect(ucDurumu(o.t, uc)).toMatchObject({ bekleyen: 1, sonraki_deneme: "2026-12-27T21:00:00.000Z" });
      expect(o.t.durum("p1").bugun_yollanan).toBe(200);
    }));
});

describe("anahtar", () => {
  test("ilk kullanımda bir kez üretilir, nesne yeniden kurulunca aynı kalır, özel yarısı dışarı verilmez", () =>
    icinde(async (o) => {
      const [a, b] = await Promise.all([o.t.anahtarlar(), o.t.anahtarlar()]);
      expect(a).toEqual([{ acik: expect.stringMatching(/^whpk_[A-Za-z0-9+/]{43}=$/), bitis: null }]);
      expect(b).toEqual(a);
      expect(await o.kur().anahtarlar()).toEqual(a);
    }));

  test("yenilenince eskisi 30 gün birlikte imzalar, sonra silinir", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      const [eski] = await o.t.anahtarlar();
      expect(await o.t.anahtarYenile()).toEqual({ tamam: true });
      const ikisi = await o.t.anahtarlar();
      expect(ikisi).toEqual([
        { acik: expect.stringMatching(/^whpk_/), bitis: null },
        { acik: eski!.acik, bitis: "2027-01-26" }, // İstanbul günü
      ]);
      expect(ikisi[0]!.acik).not.toBe(eski!.acik);
      o.t.ekle(uc, haber(1));
      await o.kos(30 * GUN - 1);
      const m = o.gelen[0]!;
      expect(m.imzalar).toHaveLength(2);
      expect(await imzaTutar(ikisi[0]!.acik, uc, m, m.imzalar[0]!)).toBe(true);
      expect(await imzaTutar(eski!.acik, uc, m, m.imzalar[1]!)).toBe(true);

      o.t.ekle(uc, haber(2));
      await o.kos(1);
      expect(o.gelen[1]!.imzalar).toHaveLength(1);
      expect(await o.t.anahtarlar()).toEqual([ikisi[0]]);
      expect(o.sql.exec("SELECT COUNT(*) AS n FROM teslimat_anahtar").one().n).toBe(1);
    }));

  test("`/v1/anahtar` tazeliği (5 dakika) örtüşmenin içindedir: yenilemeden önce alınmış liste yeni mesajı doğrular", () =>
    icinde(async (o) => {
      const uc = await acikUc(o);
      const onbellekte = await o.t.anahtarlar();
      expect(await o.t.anahtarYenile()).toEqual({ tamam: true });
      o.t.ekle(uc, haber(1));
      await o.kos(2 * ANAHTAR_TAZELIK_SN * 1_000); // izoledeki ve alıcıdaki süre art arda
      const m = o.gelen[0]!;
      expect(await Promise.all(m.imzalar.map((i) => imzaTutar(onbellekte[0]!.acik, uc, m, i)))).toContain(true);
      expect(2 * ANAHTAR_TAZELIK_SN * 1_000).toBeLessThan(30 * GUN);
    }));

  test("yenileme günde en çok bir kezdir; aynı anda gelen iki çağrıdan biri yeniler", () =>
    icinde(async (o) => {
      await o.t.anahtarlar(); // ilk üretim yenileme sayılmaz
      const y = await Promise.all([o.t.anahtarYenile(), o.t.anahtarYenile()]);
      expect(y).toEqual([{ tamam: true }, { tamam: false, neden: expect.stringContaining("bugün") }]);
      const once = await o.t.anahtarlar();
      expect(once).toHaveLength(2);
      o.saat.now = Date.UTC(2026, 11, 27, 21, 0, 0) - 1;
      expect((await o.kur().anahtarYenile()).tamam).toBe(false);
      expect(await o.t.anahtarlar()).toEqual(once);
      o.saat.now += 1; // 28 Aralık 00.00 İstanbul
      expect(await o.t.anahtarYenile()).toEqual({ tamam: true });
      expect(await o.t.anahtarlar()).toHaveLength(3);
    }));
});
