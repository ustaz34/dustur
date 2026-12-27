// Proje kaydı ve olay → haber → teslimat bağı (tasarım 2026-12-27 proje aboneliği §6.2, §7, §8): gerçek Durable Object deposu ve gerçek `Teslimat`; gazete okuması, kapı, saat ve alıcı sahtedir. Ağa çıkılmaz.
//
// `Defter`in kendisi bu projede bağlı değildir (`teslimat.workers.test.ts`teki gerekçe): mantığı taşıyan `Projeler` sınanır, depo kapının bir SQLite Durable Object'inden ödünç alınır. Metinler uydurmadır.

import { createExecutionContext, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import haberSemasi from "../../../../contract/schemas/mevzuat-haberi.schema.json";
import type { SunucuAboneligi } from "../../../kaplar/bildirim/src/esles";
import { GUN_ACIKLAMASI, type Haber } from "../../../kaplar/bildirim/src/haber";
import { ALARM_AZAMI_MS, isoHafta, type OkumaYuzu, PROJE_AZAMI, Projeler, SAYFA_HABER, YARIM_IS_MS } from "../../../kaplar/bildirim/src/projeler";
import { Teslimat } from "../../../kaplar/bildirim/src/teslimat";
import type { EsitlemeSonucu, HaberSayfasi, IslenmeHali, OkumaDurumu, RpcIslemi, RpcIslemleri, SiraliOlay, Yanit } from "../../../kaplar/bildirim/src/yuz";
import type { ArsivMaddesi, KapiYaniti, KapiYuzu } from "../../../src/gazete/kapi-yuzu";
import type { Etkilenen, Olay } from "../../../src/gazete/tipler";
import { istanbulZamani } from "../../../src/gun";

const DK = 60_000;
const SAAT = 60 * DK;
const GUN = 24 * SAAT;
/** İstanbul saatiyle bir an. */
const an = (gun: string, saat = "13:10") => Date.parse(`${gun}T${saat}:00+03:00`);
/** 10 Aralık 2026 Perşembe. */
const PERSEMBE = "2026-12-10";
const KVKK = "tr://kanun/6698";
const HEDEF = "https://bildirim.ornek.invalid";
const KANCA = "https://program.example.com/kanca";

const etkilenen = (e: Partial<Etkilenen> = {}): Etkilenen => ({ adres: KVKK, ad: null, maddeler: ["9"], islem: "degisti", butunuyle: false, iliski: "degisen", simdi: "Yeni metin.", ...e });
const olay = (sira: number, o: Partial<Olay> = {}, gun = PERSEMBE, mukerrer: number | null = null): Olay => ({
  id: `rg:${gun}/${mukerrer ?? 0}/${sira}`,
  tur: "kanun_degisikligi",
  rg: { gun, mukerrer, sira, baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", resmi_link: `https://www.resmigazete.gov.tr/eskiler/${gun.replaceAll("-", "/")}-${sira}.htm` },
  degistiren: { tur: "kanun", no: "7599" },
  etkilenenler: [etkilenen()],
  yururluk: { gun, alinti: null },
  bilinmeyenler: [],
  ...o,
});
/** Olası: izlenen maddenin değil, aynı kanunun başka maddesinin değişikliği. */
const baskaMadde = (sira: number, gun = PERSEMBE) => olay(sira, { etkilenenler: [etkilenen({ maddeler: ["12"] })] }, gun);
/** Metni okunamamış, yalnız başlığıyla bilinen kalem. */
const metinsiz = (sira: number, baslik: string, gun = PERSEMBE) => {
  const o = olay(sira, { etkilenenler: [], bilinmeyenler: ["duzenleme", "metin", "yururluk"], yururluk: { gun: null, alinti: null } }, gun);
  return { ...o, rg: { ...o.rg, baslik } };
};
const KVKK_BASLIGI = "Kişisel Verilerin Korunması Kanununda Değişiklik Yapılmasına Dair Kanun";
const ILGISIZ_BASLIK = "Bazı Yatırımlara İlişkin Karar";

const abonelik = (takip: SunucuAboneligi["takip"] = [{ adres: `${KVKK}/m9` }], ek: Partial<SunucuAboneligi> = {}): SunucuAboneligi => ({ surum: 1, proje: "magaza", takip, konular: [], kurullar: [], ...ek });

const sema = z.fromJSONSchema(haberSemasi as unknown as Parameters<typeof z.fromJSONSchema>[0]);
const semayaUyar = (h: Haber): void => expect(sema.safeParse(h).error?.issues ?? []).toEqual([]);

class SahteSaat {
  now = an(PERSEMBE);
  /** Açıkken `bekle` hemen dolar: kapı süreyi aşmış olur. */
  sureDolsun = false;
  simdi() {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return this.sureDolsun ? Promise.resolve() : new Promise((coz) => iptal?.addEventListener("abort", () => coz(), { once: true }));
  }
}

class SahteOkuma implements OkumaYuzu {
  olaySatirlari: SiraliOlay[] = [];
  haller: IslenmeHali[] = [];
  /** Sonraki `oku`da deftere girecek olaylar. */
  gelecek: Olay[] = [];
  dusuk = false;
  hal: OkumaDurumu = { son_okuma: null, son_tam_gun: null, acik_gunler: [], bekleyen_kalem: 0, okunamayan: 0, defter_baslangici: "2026-10-01" };
  constructor(
    readonly saat: SahteSaat,
    readonly sql: SqlStorage,
  ) {
    // Gerçek okumanın tablolarından `Projeler`in baktığı sütunlar.
    sql.exec("CREATE TABLE okuma_kalem (id TEXT PRIMARY KEY, durum TEXT NOT NULL); CREATE TABLE okuma_olay (id TEXT NOT NULL, metinli INTEGER NOT NULL); CREATE TABLE okuma_fihrist (gun TEXT NOT NULL, okundu TEXT)");
  }
  ekle(...olaylar: Olay[]): void {
    for (const o of olaylar) {
      // Bir kimliğin metinsiz satırından sonraki satırı, kesik de olsa metinlidir.
      const metinli = !o.bilinmeyenler.includes("metin") || this.olaySatirlari.some((x) => x.olay.id === o.id);
      this.olaySatirlari.push({ sira: this.olaySatirlari.length + 1, olay: o });
      this.sql.exec("INSERT INTO okuma_olay (id, metinli) VALUES (?, ?)", o.id, metinli ? 1 : 0);
      this.sql.exec("INSERT OR REPLACE INTO okuma_kalem (id, durum) VALUES (?, ?)", o.id, metinli ? "okundu" : "bekliyor");
    }
  }
  /** Kalemin metni okundu, olay çıkmadı (ret kararı). */
  olaysiz(id: string): void {
    this.sql.exec("UPDATE okuma_kalem SET durum = 'okundu' WHERE id = ?", id);
  }
  islendi(olay_id: string, hal: IslenmeHali["hal"], adres = KVKK): void {
    this.haller.push({ sira: this.haller.length + 1, olay_id, adres, hal, metin_gunu: istanbulZamani(this.saat.now).slice(0, 10) });
  }
  async oku() {
    if (this.dusuk) throw new Error("okuma düştü");
    this.hal = { ...this.hal, son_okuma: new Date(this.saat.now).toISOString() };
    this.ekle(...this.gelecek.splice(0));
    return { istek: 1, yeniOlay: [], acikGunler: [] };
  }
  async islenmeYokla() {}
  olaylar({ sonra = 0, gunden = "", azami = 1_000 }: { sonra?: number; gunden?: string; azami?: number }) {
    return this.olaySatirlari.filter((x) => x.sira > sonra && x.olay.rg.gun >= gunden).slice(0, azami);
  }
  islenmeler({ sonra, azami = 1_000 }: { sonra: number; azami?: number }) {
    return this.haller.filter((x) => x.sira > sonra).slice(0, azami);
  }
  durum() {
    return this.hal;
  }
}

type Istek = { adres?: string; ad?: string; madde: string };
const ESKI_METIN: ArsivMaddesi = { metin: "Eski metin.", metin_gunu: "2026-12-05", son_degisiklik: "2024-03-12" };
type Ortam = {
  p: Projeler;
  t: Teslimat;
  saat: SahteSaat;
  okuma: SahteOkuma;
  sql: SqlStorage;
  /** Kapıya sorulan maddeler. */
  sorulan: Istek[];
  kapi: { madde: (g: Istek) => Promise<KapiYaniti<ArsivMaddesi>>; ad: (adres: string) => Promise<KapiYaniti<{ ad: string | null }>>; islendiMi: KapiYuzu["islendiMi"] };
  /** Programa giden mesajlar (sınama dışında). */
  gelen: { id: string; type: string; data: Record<string, unknown> }[];
  /** Aynı depoyla yeni nesne. `dusen`: kaçıncı `tekParca` biterken nesnenin düştüğü; ondan sonra hiçbir şey yazamaz. */
  yeniden: (dusen?: number) => Projeler;
  kos: (gun?: string, saat?: string) => Promise<void>;
  cagir: <K extends RpcIslemi>(islem: K, girdi: RpcIslemleri[K]["girdi"]) => Promise<RpcIslemleri[K]["veri"]>;
  haberler: (proje?: string) => Haber[];
};

let depoNo = 0;
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  vi.spyOn(console, "log").mockImplementation((s: unknown) => void gunluk.push(String(s)));
});
afterEach(() => void vi.restoreAllMocks());

async function dogrulama(uc: string, deger: unknown): Promise<string> {
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${uc}.${deger}`)))));
}

function icinde(is: (o: Ortam) => Promise<void>): Promise<void> {
  return runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName(`defter-${depoNo++}`)), async (_nesne, ctx) => {
    const saat = new SahteSaat();
    const { sql } = ctx.storage;
    const okuma = new SahteOkuma(saat, sql);
    const gelen: Ortam["gelen"] = [];
    const sorulan: Istek[] = [];
    const uclar = new Map<string, string>();
    const getir = async (url: string, init: RequestInit): Promise<Response> => {
      const m = JSON.parse(String(init.body)) as { type: string; data: Record<string, unknown> };
      if (m.type === "takip.sinama") return Response.json({ dogrulama: await dogrulama(uclar.get(url)!, m.data.deger) });
      gelen.push({ id: new Headers(init.headers).get("webhook-id")!, type: m.type, data: m.data });
      return new Response("tamam");
    };
    const t = new Teslimat({ sql, yasakHostlar: ["bildirim.ornek.invalid"], saat, getir, rastgele: () => 0 });
    const kapi: Ortam["kapi"] = { madde: async () => ({ tamam: true, veri: ESKI_METIN }), ad: async () => ({ tamam: true, veri: { ad: null } }), islendiMi: async () => ({ tamam: true, veri: { islendi: false, metin_gunu: null } }) };
    const yeniden = (dusen = Infinity) => {
      let parca = 0;
      return new Projeler({
        sql,
        tekParca: (f) =>
          ctx.storage.transactionSync(() => {
            const y = f();
            if (++parca >= dusen) throw new Error("nesne düştü");
            return y;
          }),
        okuma,
        kapi: { madde: (g) => (sorulan.push(g), kapi.madde(g)), ad: (a) => kapi.ad(a), islendiMi: (g) => kapi.islendiMi(g) },
        teslimat: t,
        saat,
        kendiKokeni: HEDEF,
      });
    };
    const p = yeniden();
    const cagir: Ortam["cagir"] = async (islem, girdi) => {
      const y = (await p.cagir(islem, girdi)) as Yanit<never>;
      if (!y.tamam) throw new Error(`${y.neden} ${JSON.stringify(y.hatalar ?? [])}`);
      if (islem === "adres_ekle") uclar.set((girdi as { url: string }).url, (y.veri as { uc: string }).uc);
      return y.veri;
    };
    const kos = async (gun?: string, s?: string) => {
      if (gun !== undefined) saat.now = an(gun, s);
      await p.kos(new Date(saat.now));
      await p.alarm(new Date(saat.now));
    };
    const haberler = (proje = "magaza") =>
      sql
        .exec<{ json: string }>("SELECT h.json FROM haber h JOIN proje p ON p.no = h.proje WHERE p.ad = ? ORDER BY h.sira", proje)
        .toArray()
        .map((s) => JSON.parse(s.json) as Haber);
    await is({ p, t, saat, okuma, sql, sorulan, kapi, gelen, yeniden, kos, cagir, haberler });
    // Yazılan her haber, hangi yoldan çıkmış olursa olsun, şemaya uyar.
    for (const s of sql.exec<{ json: string }>("SELECT json FROM haber").toArray()) semayaUyar(JSON.parse(s.json) as Haber);
  });
}

const projeNo = (o: Ortam, ad = "magaza") => o.sql.exec<{ no: string }>("SELECT no FROM proje WHERE ad = ?", ad).one().no;
/** Aboneliği kurulmuş, adresi doğrulanmış proje. */
async function kur(o: Ortam, a = abonelik()): Promise<string> {
  await o.cagir("esitle", { abonelik: a });
  await o.cagir("adres_ekle", { proje: a.proje, url: KANCA });
  await o.p.alarm(new Date(o.saat.now)); // sınama, sonra ilk nabız sıraya girer
  await o.p.alarm(new Date(o.saat.now));
  o.gelen.length = 0;
  return projeNo(o, a.proje);
}

describe("uçtan uca", () => {
  test("olay → haber → teslimat → sayfa: aynı haber iki kanalda da var, eskiden arşivden gelir", () =>
    icinde(async (o) => {
      const no = await kur(o);
      expect(no).toMatch(/^p[0-9a-f]{16}$/);
      o.okuma.gelecek = [olay(1), olay(2, { etkilenenler: [etkilenen({ adres: "tr://kanun/5651" })] })];
      await o.kos();

      const id = `rg:${PERSEMBE}/0/1:${no}`;
      expect(o.gelen.map((m) => [m.id, m.type])).toEqual([[id, "mevzuat.haber"]]);
      const sayfa = o.p.haberler(no, 0);
      expect(sayfa).toMatchObject({ dahasi: false, durum: { proje: "magaza" } });
      expect(sayfa.haberler.map((h) => h.haber.id)).toEqual([id]);
      expect(sayfa.haberler[0]!.haber).toEqual(o.gelen[0]!.data);
      expect(sayfa.haberler[0]!.haber.olaylar[0]!.eskiden).toEqual([{ ...ESKI_METIN, bekleyen_degistiren: null }]);
      expect(o.sorulan).toEqual([{ adres: KVKK, madde: "9" }]);
      expect(o.p.haberler(no, sayfa.son)).toMatchObject({ haberler: [], son: sayfa.son, dahasi: false });
    }));

  test("denetimin kendisi çalışıyor: şemaya uymayan haber reddedilir", () => {
    const iyi = { id: "deneme:a:p1", asama: "deneme", onceki: null, abonelikten_once: false, olaylar: [] };
    expect([iyi, { ...iyi, fazla: 1 }, { ...iyi, id: "a.b" }, { ...iyi, asama: "x" }].map((h) => sema.safeParse(h).success)).toEqual([true, false, false, false]);
  });
});

describe("haber kaybolmaz", () => {
  test("nesne yazımın hangi parçasında düşerse düşsün, yeniden işlenince her haber bir kez gider", async () => {
    const beklenen = (no: string) => [`rg:${PERSEMBE}/0/1:${no}`, `rg:${PERSEMBE}/0/1:${no}:islendi-kanun-6698`, `olasi:${PERSEMBE}:${no}`, `okunamayan:2026-W51:${no}`];
    let dusus = 0;
    for (let dusen = 1; dusen <= 9; dusen++)
      await icinde(async (o) => {
        const no = await kur(o);
        o.okuma.ekle(olay(1), baskaMadde(2), metinsiz(3, ILGISIZ_BASLIK));
        o.okuma.islendi(olay(1).id, "islendi");
        o.saat.now = an("2026-12-14", "07:10");
        await o.yeniden(dusen).kos(new Date(o.saat.now));
        if (o.haberler().length < 3) dusus++;
        for (const [gun, saat] of [["2026-12-14", "13:10"], ["2026-12-14", "23:10"], ["2026-12-15", "07:10"]] as const) {
          o.saat.now = an(gun, saat);
          const yeni = o.yeniden();
          await yeni.kos(new Date(o.saat.now));
          await yeni.alarm(new Date(o.saat.now));
        }
        const idler = o.haberler().map((h) => h.id.replace(/^olasi:[\d-]+/, `olasi:${PERSEMBE}`));
        expect(idler.sort(), String(dusen)).toEqual(beklenen(no).sort());
        expect(o.gelen.filter((m) => m.type === "mevzuat.haber").map((m) => m.id).sort(), String(dusen)).toEqual(o.haberler().map((h) => h.id).sort());
      });
    expect(dusus).toBeGreaterThan(2); // düşüşler gerçekten yazımın ortasına denk geldi
  });

  test("aynı olay iki kez işlenirse aynı kimlik ikinci haberi düşürür", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.ekle(olay(1));
      await o.kos();
      o.sql.exec("UPDATE proje SET islenen_olay_sirasi = 0");
      await o.kos();
      expect(o.haberler()).toHaveLength(1);
      expect(o.gelen).toHaveLength(1);
    }));

  test("kapı düşse, ret verse ya da hiç dönmese haber beklemez: eskiden alanları null gider", async () => {
    const kapilar: ((g: Istek) => Promise<KapiYaniti<ArsivMaddesi>>)[] = [() => Promise.reject(new Error("kapı yok")), async () => ({ tamam: false, sebep: "devre_acik" }), () => new Promise(() => {})];
    for (const madde of kapilar)
      await icinde(async (o) => {
        await kur(o);
        o.kapi.madde = madde;
        o.saat.sureDolsun = true;
        o.okuma.ekle(olay(1));
        await o.p.kos(new Date(o.saat.now));
        expect(o.haberler()[0]!.olaylar[0]!.eskiden).toEqual([{ metin: null, metin_gunu: null, son_degisiklik: null, bekleyen_degistiren: null }]);
      });
  });

  test("susan kapı her olayda yeniden beklenmez", () =>
    icinde(async (o) => {
      await kur(o);
      o.kapi.madde = async () => ({ tamam: false, sebep: "devre_acik" });
      o.okuma.ekle(...[1, 2, 3, 4, 5, 6].map((n) => olay(n)));
      await o.kos();
      expect(o.sorulan).toHaveLength(3);
      expect(o.haberler()).toHaveLength(6);
    }));

  test("okuma düşse de birikmiş olay işlenir", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.ekle(olay(1));
      o.okuma.dusuk = true;
      await o.kos();
      expect(o.haberler()).toHaveLength(1);
      expect(gunluk.join()).toContain("okuma_dustu");
    }));

  test("işlenemeyen olay öbür haberleri durdurmaz, haftalık listede başlığıyla çıkar", () =>
    icinde(async (o) => {
      const no = await kur(o);
      const bozuk = { ...olay(1), id: "rg.bozuk" }; // noktalı kimlik haber olamaz
      o.okuma.ekle(bozuk, olay(2));
      await o.kos();
      expect(o.haberler().map((h) => h.id)).toEqual([`rg:${PERSEMBE}/0/2:${no}`]);
      expect(gunluk.join()).toContain("olay_islenemedi");
      await o.kos("2026-12-14", "07:10");
      expect(o.haberler().at(-1)).toMatchObject({ asama: "okunamayanlar", kalemler: [{ gun: PERSEMBE, baslik: bozuk.rg.baslik }] });
    }));

  test("bir projenin hatası öbürünü durdurmaz; yarım iş erken yeniden denenir", () =>
    icinde(async (o) => {
      await kur(o, abonelik(undefined, { proje: "bozuk" }));
      await o.cagir("esitle", { abonelik: abonelik() });
      const saglam = o.sql.exec<{ abonelik: string }>("SELECT abonelik FROM proje WHERE ad = 'bozuk'").one().abonelik;
      o.sql.exec("UPDATE proje SET abonelik = '{' WHERE ad = 'bozuk'");
      o.okuma.ekle(olay(1));
      await o.kos();
      expect([o.haberler("bozuk").length, o.haberler().length]).toEqual([0, 1]);
      expect(o.p.sonraki()).toBe(o.saat.now + YARIM_IS_MS);
      o.sql.exec("UPDATE proje SET abonelik = ? WHERE ad = 'bozuk'", saglam);
      await o.p.alarm(new Date(o.saat.now));
      expect(o.haberler("bozuk")).toHaveLength(1);
      expect(o.p.sonraki()).toBeLessThanOrEqual(o.saat.now + ALARM_AZAMI_MS);
    }));

  test("haber iki yıl saklanır", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.ekle(olay(1));
      await o.kos();
      const T = o.saat.now;
      o.saat.now = T + 729 * GUN;
      await o.kos();
      expect(o.haberler().map((h) => h.asama)).toEqual(["yayimlandi"]);
      o.saat.now = T + 731 * GUN;
      await o.kos();
      expect(o.haberler()).toEqual([]);
    }));

  test("işlenemeyen proje sessiz kalmaz: 36 saat sonra «takip çalışmıyor» denir, düzelince haberi de gider", () =>
    icinde(async (o) => {
      const no = await kur(o);
      const olaylar = o.okuma.olaylar.bind(o.okuma);
      o.okuma.olaylar = (g) => {
        if (g.sonra === 0 && o.okuma.olaySatirlari.length > 0) throw new Error("satır okunamıyor");
        return olaylar(g);
      };
      o.okuma.ekle(olay(1));
      for (let i = 0; i < 4; i++) {
        await o.kos();
        o.saat.now += 12 * SAAT + DK;
      }
      const mesajlar = () => o.gelen.filter((m) => m.type !== "takip.nabiz").map((m) => m.data.durum ?? m.id);
      expect(mesajlar()).toEqual(["calismiyor"]);
      expect(o.p.haberler(no, 0)).toMatchObject({ haberler: [], durum: { gazete: { takip_calismiyor: true } } });
      o.okuma.olaylar = olaylar;
      await o.kos();
      expect(mesajlar().sort()).toEqual(["calismiyor", "duzeldi", `rg:${PERSEMBE}/0/1:${no}`]);
      expect(o.p.haberler(no, 0).durum.gazete.takip_calismiyor).toBe(false);
    }));

  test("elli satırdan uzun birikinti bütünüyle işlenir ve sayfa sayfa okunur", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle(...Array.from({ length: 120 }, (_, i) => olay(i + 1)));
      await o.kos();
      const idler: string[] = [];
      let sayfa: HaberSayfasi;
      let sonra = 0;
      const boylar: number[] = [];
      do {
        sayfa = o.p.haberler(no, sonra);
        idler.push(...sayfa.haberler.map((h) => h.haber.id));
        boylar.push(sayfa.haberler.length);
        sonra = sayfa.son;
      } while (sayfa.dahasi);
      expect(boylar).toEqual([SAYFA_HABER, SAYFA_HABER, 20]);
      expect(new Set(idler).size).toBe(120);
      // Defterde olmayan bir sıra (yeniden kurulmuş defter) haberi gizlemez.
      expect(o.p.haberler(no, 9_999).haberler).toHaveLength(SAYFA_HABER);
    }));

  test("abonelik yazılırken gelen olay düşmez: eski liste işlenmemişi, yeni liste sonrakini işler", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle(olay(1)); // işlenmemiş, eski listeyle eşleşir, yeni listede satırı yok
      o.kapi.madde = async () => {
        if (o.okuma.olaySatirlari.length === 1) o.okuma.ekle(olay(2, { etkilenenler: [etkilenen({ adres: "tr://kanun/5651", maddeler: ["4"] })] }));
        return { tamam: true, veri: ESKI_METIN };
      };
      await o.cagir("esitle", { abonelik: abonelik([{ adres: "tr://kanun/5651" }]) });
      await o.kos();
      expect(o.haberler().map((h) => h.id)[0]).toBe(`rg:${PERSEMBE}/0/1:${no}`);
      expect(o.haberler().some((h) => h.id.startsWith(`rg:${PERSEMBE}/0/2:`))).toBe(true);
    }));
});

describe("metni sonradan okunan olay", () => {
  test("ilk haberi gitmişse ikincisi onu sürdürür", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle(metinsiz(1, KVKK_BASLIGI));
      await o.kos();
      const ilk = o.haberler()[0]!;
      expect(ilk.id).toBe(`rg:${PERSEMBE}/0/1:${no}:metinsiz`);
      o.okuma.ekle(olay(1));
      await o.kos();
      const [, ikinci, ...fazla] = o.haberler();
      expect(fazla).toEqual([]);
      expect([ikinci!.id, ikinci!.onceki]).toEqual([`rg:${PERSEMBE}/0/1:${no}`, ilk.id]);
      // İkinci aşama yalnız son haberi sürdürür.
      o.okuma.islendi(olay(1).id, "islendi");
      await o.kos();
      expect(o.haberler().slice(2).map((h) => h.onceki)).toEqual([ikinci!.id]);
    }));

  test("metin sonradan KESİK okunursa da haber düşmez: aynı «metinsiz» kimliğe çarpmaz, öncekini sürdürür", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle(metinsiz(1, KVKK_BASLIGI), olay(1, { bilinmeyenler: ["metin"] }));
      await o.kos();
      const ilk = `rg:${PERSEMBE}/0/1:${no}:metinsiz`;
      expect(o.haberler().map((h) => [h.id, h.onceki, h.olaylar[0]!.eslesme.satirlar[0]!.tur])).toEqual([
        [ilk, null, "madde_belirsiz"],
        [`${ilk}:2`, ilk, "madde"],
      ]);
      o.sql.exec("UPDATE proje SET islenen_olay_sirasi = 1");
      await o.kos();
      expect(o.haberler()).toHaveLength(2);
      o.okuma.islendi(olay(1).id, "islendi");
      await o.kos();
      expect(o.haberler().slice(2).map((h) => h.onceki)).toEqual([`${ilk}:2`]);
      expect(o.gelen).toHaveLength(3);
    }));

  test("ilk haberi gitmemişse yenisi bağımsızdır", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.ekle(metinsiz(1, ILGISIZ_BASLIK));
      await o.kos();
      expect(o.haberler()).toEqual([]);
      o.okuma.ekle(olay(1));
      await o.kos();
      expect(o.haberler().map((h) => h.onceki)).toEqual([null]);
    }));
});

describe("eskiden", () => {
  test("aynı maddede işlenmemiş önceki değişikliğin numarası yazılır, işlenince yazılmaz", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.ekle(olay(1, { degistiren: { tur: "kanun", no: "7580" } }, "2026-12-01"), olay(3, { degistiren: { tur: "kanun", no: "7581" }, etkilenenler: [etkilenen({ maddeler: ["12"] })] }, "2026-12-02"), olay(1));
      await o.kos();
      const bekleyen = () => o.haberler().filter((h) => h.asama === "yayimlandi").map((h) => h.olaylar[0]!.eskiden[0]?.bekleyen_degistiren);
      expect(bekleyen()).toEqual([null, "7580"]);
      o.okuma.islendi("rg:2026-12-01/0/1", "islendi");
      await o.kos();
      o.okuma.ekle(olay(1, { degistiren: { tur: "kanun", no: "7600" } }, "2026-12-11"));
      await o.kos();
      expect(bekleyen().at(-1)).toBe("7599");
    }));

  test("değişikliği taşıyan metin «eskiden» diye yazılmaz", () =>
    icinde(async (o) => {
      await kur(o);
      o.kapi.madde = async () => ({ tamam: true, veri: { metin: "Yeni metin.", metin_gunu: "2026-12-12", son_degisiklik: PERSEMBE } });
      o.okuma.ekle(olay(1));
      await o.kos();
      expect(o.haberler()[0]!.olaylar[0]!.eskiden[0]!.metin).toBeNull();
    }));

  test("günlük yoklamanın henüz görmediği işlenme geç abonelikte kapıdan öğrenilir", () =>
    icinde(async (o) => {
      const sorular: unknown[] = [];
      o.kapi.islendiMi = async (g) => (sorular.push(g), { tamam: true, veri: { islendi: g.degistiren === "7599", metin_gunu: null } });
      o.okuma.ekle(olay(1, {}, "2026-12-01"), olay(1, { degistiren: { tur: "kanun", no: "7600" } }, "2026-12-02"));
      await o.cagir("esitle", { abonelik: abonelik() });
      expect(sorular).toEqual([{ kanun: "6698", degistiren: "7599" }, { kanun: "6698", degistiren: "7600" }]);
      expect(o.haberler().map((h) => h.olaylar[0]!.eskiden[0]!.metin)).toEqual([null, ESKI_METIN.metin]);
    }));

  test("yalnız izlenen, değişen maddeler sorulur: yeni madde ve ek cetvel sorulmaz; birden çok madde alt alta yazılır", () =>
    icinde(async (o) => {
      await kur(o, abonelik([{ adres: KVKK }]));
      o.kapi.madde = async ({ madde }) => ({ tamam: true, veri: { ...ESKI_METIN, metin: `Madde ${madde}` } });
      o.okuma.ekle(olay(1, { etkilenenler: [etkilenen({ maddeler: ["6", "geçici 1", "ek cetvel"] }), etkilenen({ maddeler: ["9/A"], islem: "eklendi" }), etkilenen({ adres: "tr://kanun/5651" })] }));
      await o.kos();
      expect(o.sorulan.map((s) => s.madde)).toEqual(["6", "geçici 1"]);
      expect(o.haberler()[0]!.olaylar[0]!.eskiden.map((e) => e.metin)).toEqual(["Madde 6\n\nMadde geçici 1", null, null]);
    }));
});

describe("metne işlenme", () => {
  test("metni okunmadan işlendiği görülen değişikliğin sonradan kurulan metinli haberi de «islendi» alır", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle({ ...metinsiz(1, KVKK_BASLIGI), etkilenenler: [etkilenen({ maddeler: null, simdi: null })] });
      o.okuma.islendi(olay(1).id, "islendi");
      await o.kos();
      const id = `rg:${PERSEMBE}/0/1:${no}`;
      expect(o.haberler().map((h) => h.id)).toEqual([`${id}:metinsiz`, `${id}:metinsiz:islendi-kanun-6698`]);
      o.okuma.ekle(olay(1));
      await o.kos();
      await o.kos();
      expect(o.haberler().slice(2).map((h) => [h.id, h.onceki])).toEqual([[id, `${id}:metinsiz`], [`${id}:islendi-kanun-6698`, id]]);
    }));

  test("islendi: ilk haberi sürdürür, yalnız o düzenlemenin kaydını taşır; izlenmeyen kanununki gitmez", () =>
    icinde(async (o) => {
      const no = await kur(o);
      const torba = olay(1, { etkilenenler: [etkilenen({ adres: "tr://kanun/5651", maddeler: ["4"] }), etkilenen()] });
      o.okuma.ekle(torba);
      await o.kos();
      o.okuma.islendi(torba.id, "islendi", "tr://kanun/5651");
      o.okuma.islendi(torba.id, "islendi");
      await o.kos("2026-12-16");
      const ilk = `${torba.id}:${no}`;
      const [, h, ...fazla] = o.haberler();
      expect(fazla).toEqual([]);
      expect(h).toMatchObject({ id: `${ilk}:islendi-kanun-6698`, asama: "islendi", onceki: ilk, abonelikten_once: false });
      expect(h!.olaylar[0]!.olay.etkilenenler.map((e) => e.adres)).toEqual([KVKK]);
      expect(h!.olaylar[0]!.eslesme.satirlar).toMatchObject([{ takip: 0, izlenen: `${KVKK}/m9`, tur: "madde", etkilenen: [0] }]);
      expect(h!.olaylar[0]!.eskiden).toEqual([]);
      expect(o.gelen.map((m) => m.id)).toEqual([ilk, h!.id]);
    }));

  test("eski: eskiden hâlâ eski metni taşır; kapı susarsa ilk haberdekini; ardından gelen islendi ayrıca gider", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle(olay(1), olay(2));
      await o.kos();
      o.okuma.islendi(olay(1).id, "eski");
      o.kapi.madde = async () => ({ tamam: true, veri: { ...ESKI_METIN, metin_gunu: "2027-01-09" } });
      await o.kos("2027-01-10");
      o.kapi.madde = async () => ({ tamam: false, sebep: "devre_acik" });
      o.okuma.islendi(olay(2).id, "eski");
      o.okuma.islendi(olay(1).id, "islendi");
      await o.kos("2027-01-11");
      const devam = o.haberler().filter((h) => h.asama === "islendi");
      expect(devam.map((h) => [h.id, h.olaylar[0]!.eskiden.map((e) => [e.metin, e.metin_gunu])])).toEqual([
        [`${olay(1).id}:${no}:eski-kanun-6698`, [["Eski metin.", "2027-01-09"]]],
        [`${olay(2).id}:${no}:eski-kanun-6698`, [["Eski metin.", "2026-12-05"]]],
        [`${olay(1).id}:${no}:islendi-kanun-6698`, []],
      ]);
    }));

  test("yalnız olası haberi almış projeye gitmez", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.ekle(baskaMadde(1));
      await o.kos(PERSEMBE, "23:10");
      o.okuma.islendi(baskaMadde(1).id, "islendi");
      await o.kos("2026-12-16");
      expect(o.haberler().map((h) => h.asama)).toEqual(["olasilar"]);
    }));
});

describe("günlük ve haftalık listeler", () => {
  test("olasılar günün son okumasından sonra tek haberdir", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.gelecek = [baskaMadde(1)];
      await o.kos(PERSEMBE, "07:10");
      o.okuma.gelecek = [baskaMadde(2)];
      await o.kos(PERSEMBE, "19:10");
      expect(o.haberler()).toEqual([]);
      await o.kos(PERSEMBE, "23:10");
      expect(o.haberler().map((h) => [h.id, h.olaylar.map((x) => x.olay.rg.sira)])).toEqual([[`olasi:${PERSEMBE}:${no}`, [1, 2]]]);
      await o.kos("2026-12-11", "23:10");
      expect(o.haberler()).toHaveLength(1);
    }));

  test("son okuma kaçtıysa ertesi günün ilk okumasında birikenlerin hepsi gider; akşamın haberi ona çarpmaz", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.gelecek = [baskaMadde(1)];
      await o.kos(PERSEMBE, "13:10");
      o.okuma.gelecek = [baskaMadde(1, "2026-12-11")];
      await o.kos("2026-12-11", "07:10");
      const siralar = () => o.haberler().map((h) => h.olaylar.map((x) => x.olay.id));
      expect(siralar()).toEqual([[`rg:${PERSEMBE}/0/1`, "rg:2026-12-11/0/1"]]);
      o.okuma.gelecek = [baskaMadde(2, "2026-12-11")];
      await o.kos("2026-12-11", "23:10");
      expect(siralar().slice(1)).toEqual([["rg:2026-12-11/0/2"]]);
      // Son okumadan sonra işlenen olay ertesi akşama kalır, düşmez.
      o.okuma.ekle(baskaMadde(3, "2026-12-11"));
      o.saat.now = an("2026-12-11", "23:40");
      await o.p.alarm(new Date(o.saat.now));
      await o.kos("2026-12-12", "07:10");
      expect(siralar()).toHaveLength(2);
      await o.kos("2026-12-12", "23:10");
      expect(siralar().slice(2)).toEqual([["rg:2026-12-11/0/3"]]);
    }));

  test("metni okununca kesinleşen kalem olası listesinden çıkar", () =>
    icinde(async (o) => {
      await kur(o, abonelik([{ adres: `${KVKK}/m9` }], { konular: ["yatırım kararı"] }));
      o.okuma.ekle(baskaMadde(1));
      await o.kos(PERSEMBE, "07:10");
      o.okuma.ekle(olay(1));
      await o.kos(PERSEMBE, "23:10");
      expect(o.haberler().map((h) => h.asama)).toEqual(["yayimlandi"]);
    }));

  test("okunamayanlar haftanın ilk okumasında, hâlâ okunamamış ve eşleşmemişse, bir kez yazılır", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle(metinsiz(1, ILGISIZ_BASLIK), metinsiz(2, "Sentetik Tarife Kararı"), metinsiz(3, KVKK_BASLIGI));
      await o.kos("2026-12-11", "07:10");
      expect(o.haberler().map((h) => h.asama)).toEqual(["yayimlandi"]); // 3: başlığıyla eşleşti
      o.okuma.ekle(olay(2, { etkilenenler: [etkilenen({ adres: "tr://kanun/5651" })] })); // 2 sonradan okundu, ilgisiz çıktı
      await o.kos("2026-12-13", "23:10");
      expect(o.haberler()).toHaveLength(1);
      await o.kos("2026-12-14", "07:10");
      expect(o.haberler().slice(1)).toEqual([
        { id: `okunamayan:2026-W51:${no}`, asama: "okunamayanlar", onceki: null, abonelikten_once: false, olaylar: [], kalemler: [{ gun: PERSEMBE, baslik: ILGISIZ_BASLIK, resmi_link: metinsiz(1, "").rg.resmi_link }] },
      ]);
      await o.kos("2026-12-14", "13:10");
      await o.kos("2026-12-21", "07:10");
      expect(o.haberler()).toHaveLength(2);
    }));

  test("metni okununca ilgisiz çıkan ya da olay olmayan kalem ne günün ne haftanın listesine girer", () =>
    icinde(async (o) => {
      await kur(o, abonelik([], { konular: ["elektronik ticaret"] }));
      const BASLIK = "Sentetik Elektronik Ticaret Kararı";
      const havuz = () => o.sql.exec("SELECT olay_id FROM proje_olasi").toArray().length;
      o.okuma.ekle(metinsiz(1, BASLIK), metinsiz(2, BASLIK), metinsiz(3, ILGISIZ_BASLIK), metinsiz(4, ILGISIZ_BASLIK), metinsiz(5, BASLIK));
      await o.kos(PERSEMBE, "07:10");
      expect(havuz()).toBe(3);
      o.okuma.ekle(olay(1, { etkilenenler: [etkilenen({ adres: "tr://kanun/5651" })] })); // 1: metni okundu, ilgisiz
      for (const sira of [2, 3]) o.okuma.olaysiz(olay(sira).id); // 2, 3: metni okundu, olay çıkmadı
      await o.kos(PERSEMBE, "23:10");
      await o.kos("2026-12-14", "07:10");
      // Okunamayan kalem yerinde durur: 5 olası, 4 okunamayan.
      expect(o.haberler().map((h) => [h.asama, h.olaylar.map((x) => x.olay.rg.sira), h.kalemler?.map((k) => k.resmi_link)])).toEqual([
        ["olasilar", [5], undefined],
        ["okunamayanlar", [], [olay(4).rg.resmi_link]],
      ]);
    }));

  test("üç günden eski açık gün haftalık listeye bir kez, iki kanala da yazılır: fihristi hiç gelmedi mi eksik mi geldi", () =>
    icinde(async (o) => {
      const no = await kur(o);
      const satir = (gun: string, aciklama: string) => ({ gun, baslik: "", resmi_link: `https://www.resmigazete.gov.tr/eskiler/2026/12/${gun.replaceAll("-", "")}.htm`, aciklama });
      o.sql.exec("INSERT INTO okuma_fihrist (gun, okundu) VALUES ('2026-12-09', NULL), (?, '2026-12-11'), (?, NULL), ('2026-12-11', NULL)", PERSEMBE, PERSEMBE);
      o.okuma.hal.acik_gunler = ["2026-11-01", "2026-12-09", PERSEMBE, "2026-12-11"]; // ilki projenin baktığı aralıktan eski, sonuncusu henüz üç günlük
      o.okuma.ekle(metinsiz(1, ILGISIZ_BASLIK, "2026-12-08"));
      await o.kos("2026-12-14", "07:10");
      const ilk = [satir("2026-12-09", GUN_ACIKLAMASI.okunamadi), satir(PERSEMBE, GUN_ACIKLAMASI.eksik), { gun: "2026-12-08", baslik: ILGISIZ_BASLIK, resmi_link: metinsiz(1, "", "2026-12-08").rg.resmi_link }];
      expect(o.p.haberler(no, 0).haberler.map((h) => [h.haber.asama, h.haber.kalemler])).toEqual([["okunamayanlar", ilk]]);
      expect(o.gelen.filter((m) => m.type === "mevzuat.haber").map((m) => m.data.kalemler)).toEqual([ilk]);
      for (const gun of ["2026-12-15", "2026-12-21", "2026-12-28"]) await o.kos(gun, "07:10");
      expect(o.haberler().map((h) => h.kalemler)).toEqual([ilk, [satir("2026-12-11", GUN_ACIKLAMASI.okunamadi)]]);
    }));

  test("ISO haftası yıl sonunda da artar", () => {
    expect(["2026-12-10", "2026-12-14", "2026-12-31", "2027-01-03", "2027-01-04"].map(isoHafta)).toEqual(["2026-W50", "2026-W51", "2026-W53", "2026-W53", "2027-W01"]);
  });
});

describe("abonelik", () => {
  test("yeni satır için son 30 gün taranır, abonelikten önce diye işaretlenir; işlenmişse devamı da gelir", () =>
    icinde(async (o) => {
      o.okuma.ekle(olay(1, {}, "2026-11-01"), olay(1, {}, "2026-12-01"), baskaMadde(2, "2026-12-02"));
      o.okuma.islendi("rg:2026-12-01/0/1", "islendi");
      const s = await o.cagir("esitle", { abonelik: abonelik() });
      expect(s).toEqual({ eklenen: [`${KVKK}/m9`], cikan: [], adi_bulunamayan: [], uyarilar: [], tarama_baslangici: "2026-11-10" });
      const ilk = o.haberler();
      expect(ilk.map((h) => [h.asama, h.abonelikten_once])).toEqual([["yayimlandi", true], ["islendi", true], ["olasilar", true]]);
      expect(ilk[0]!.olaylar[0]!.eskiden[0]!.metin).toBeNull(); // arşivdeki artık yeni metindir
      await o.kos();
      expect(o.haberler()).toHaveLength(3);

      const iki = await o.cagir("esitle", { abonelik: abonelik([{ adres: KVKK }], { konular: ["kişisel veri"] }) });
      expect(iki).toMatchObject({ eklenen: [KVKK, "konu: kişisel veri"], cikan: [`${KVKK}/m9`] });
      expect(o.haberler().slice(3).every((h) => h.abonelikten_once)).toBe(true);
      expect((await o.cagir("esitle", { abonelik: abonelik([{ adres: KVKK }], { konular: ["kişisel veri"] }) })).eklenen).toEqual([]);
    }));

  test("defter 30 günden kısaysa taramanın başladığı gün defterinkidir; boşsa null", () =>
    icinde(async (o) => {
      o.okuma.hal.defter_baslangici = "2026-12-08";
      expect((await o.cagir("esitle", { abonelik: abonelik() })).tarama_baslangici).toBe("2026-12-08");
      o.okuma.hal.defter_baslangici = null;
      expect((await o.cagir("esitle", { abonelik: abonelik() })).tarama_baslangici).toBeNull();
    }));

  const YONETMELIK = "tr://yonetmelik/20237";
  const ADI = "Mesafeli Sözleşmeler Yönetmeliği";
  const degisen = olay(5, { tur: "yonetmelik", degistiren: null, etkilenenler: [etkilenen({ adres: null, ad: ADI, maddeler: ["7"] })] });

  test("adı yazılmamış yönetmeliğin adını kapı verir; haber adıyla eşleşir, eskiden adresiyle sorulur", () =>
    icinde(async (o) => {
      o.kapi.ad = async () => ({ tamam: true, veri: { ad: ADI } });
      expect(await o.cagir("esitle", { abonelik: abonelik([{ adres: YONETMELIK }]) })).toMatchObject({ adi_bulunamayan: [], uyarilar: [] });
      o.okuma.ekle(degisen);
      await o.kos();
      expect(o.haberler().map((h) => h.olaylar[0]!.eslesme.satirlar[0]!.tur)).toEqual(["ad"]);
      expect(o.sorulan).toEqual([{ adres: YONETMELIK, madde: "7" }]);
    }));

  test("bulunamayan ad söylenir; kapı hatası «bulunamadı» sayılmaz, yeniden sorulur ve arada geçen olay taranır", () =>
    icinde(async (o) => {
      expect((await o.cagir("esitle", { abonelik: abonelik([{ adres: YONETMELIK }]) })).adi_bulunamayan).toEqual([YONETMELIK]);
      o.kapi.ad = async () => ({ tamam: false, sebep: "devre_acik" });
      const y = await o.cagir("esitle", { abonelik: abonelik([{ adres: YONETMELIK }]) });
      expect([y.adi_bulunamayan, y.uyarilar.map((u) => u.satir)]).toEqual([[], ["takip[0].ad"]]);
      o.okuma.ekle(degisen);
      await o.kos();
      expect(o.haberler()).toEqual([]);
      o.kapi.ad = async () => ({ tamam: true, veri: { ad: ADI } });
      await o.kos();
      expect(o.haberler().map((h) => h.asama)).toEqual(["yayimlandi"]);
      // Kapı sonra yine sussa da bilinen ad yitmez.
      o.kapi.ad = async () => ({ tamam: false, sebep: "devre_acik" });
      expect(await o.cagir("esitle", { abonelik: abonelik([{ adres: YONETMELIK }]) })).toMatchObject({ eklenen: [], cikan: [], uyarilar: [] });
    }));

  test("geçersiz abonelik yazılmaz, proje de kurulmaz", () =>
    icinde(async (o) => {
      const y = await o.p.cagir("esitle", { abonelik: { ...abonelik(), yerler: ["src/gizli.ts"] } });
      expect(y).toMatchObject({ tamam: false, neden: "abonelik_gecersiz", hatalar: [{ satir: "yerler" }] });
      expect(o.sql.exec("SELECT no FROM proje").toArray()).toEqual([]);
    }));
});

describe("proje ve depo", () => {
  test("dal tam adıyla da yazılabilir; yalnız önek dal değildir", () =>
    icinde(async (o) => {
      await o.cagir("depo_ekle", { proje: "magaza", depo_no: "5", dal: "refs/heads/surum/1" });
      expect(o.p.depoProjesi("5")).toMatchObject({ dal: "surum/1" });
      expect(await o.p.cagir("depo_ekle", { proje: "magaza", depo_no: "5", dal: "refs/heads/" })).toMatchObject({ tamam: false, neden: "girdi_gecersiz" });
    }));

  test("yeni adrese projenin son 30 gündeki haberleri aynı kimlikle gider; deneme, eski haber ve ikinci kez gitmez", () =>
    icinde(async (o) => {
      await o.cagir("esitle", { abonelik: abonelik() });
      await o.cagir("depo_ekle", { proje: "magaza", depo_no: "5", dal: "main" });
      o.okuma.ekle(olay(1));
      await o.kos();
      await o.kos("2026-12-20");
      o.okuma.ekle(olay(2, {}, "2026-12-20"));
      await o.cagir("dene", { proje: "magaza" });
      await o.kos("2027-01-10");
      const [eski, yeni] = o.haberler().map((h) => h.id);
      expect([eski, yeni]).toEqual([expect.stringContaining(PERSEMBE), expect.stringContaining("deneme")]);
      const gidenler = async (url: string) => {
        o.gelen.length = 0;
        await o.cagir("adres_ekle", { proje: "magaza", url });
        for (let i = 0; i < 3; i++) await o.p.alarm(new Date(o.saat.now));
        return o.gelen.filter((m) => m.type === "mevzuat.haber").map((m) => m.id);
      };
      const son = o.haberler().filter((h) => h.olaylar[0]?.olay.rg.gun === "2026-12-20").map((h) => h.id);
      expect(son).toHaveLength(1);
      expect(await gidenler(KANCA)).toEqual(son);
      expect(await gidenler(KANCA)).toEqual([]);
      expect(await gidenler("https://ikinci.example.com/kanca")).toEqual(son);
    }));

  test("yeni adrese yerine yenisi geçmiş metinsiz haber de onun «islendi»si de gitmez; yenisi geçmemiş olan gider", () =>
    icinde(async (o) => {
      const no = (await o.cagir("esitle", { abonelik: abonelik() }), projeNo(o));
      const kvkk = { etkilenenler: [etkilenen({ maddeler: null, simdi: null })] };
      o.okuma.ekle({ ...metinsiz(1, KVKK_BASLIGI), ...kvkk }, { ...metinsiz(2, KVKK_BASLIGI), ...kvkk });
      for (const sira of [1, 2]) o.okuma.islendi(olay(sira).id, "islendi");
      await o.kos();
      o.okuma.ekle(olay(1));
      await o.kos();
      expect(o.haberler()).toHaveLength(6);
      await o.cagir("adres_ekle", { proje: "magaza", url: KANCA });
      for (let i = 0; i < 3; i++) await o.p.alarm(new Date(o.saat.now));
      const id = (sira: number) => `rg:${PERSEMBE}/0/${sira}:${no}`;
      const beklenen = [id(1), `${id(1)}:islendi-kanun-6698`, `${id(2)}:metinsiz`, `${id(2)}:metinsiz:islendi-kanun-6698`];
      expect(o.gelen.filter((m) => m.type === "mevzuat.haber").map((m) => m.id).sort()).toEqual(beklenen.sort());
    }));

  test("dokuz yeni adresin geçmişi günlük payı doldurmaz: günün haberi hepsine o gün gider, geçmiş izleyen günlere yayılır, eksilmez", () =>
    icinde(async (o) => {
      await kur(o);
      const bosalt = async () => {
        do await o.p.alarm(new Date(o.saat.now));
        while (o.p.sonraki() <= o.saat.now);
      };
      o.okuma.ekle(...Array.from({ length: 30 }, (_, i) => olay(i + 1)));
      await o.kos();
      await bosalt();
      o.gelen.length = 0;
      o.saat.now = an("2026-12-11", "06:00");
      for (let i = 0; i < 9; i++) await o.cagir("adres_ekle", { proje: "magaza", url: `https://program${i}.example.com/kanca` });
      await bosalt();
      const gelenler = () => o.gelen.filter((m) => m.type === "mevzuat.haber").map((m) => m.id);
      expect(gelenler()).toHaveLength(100);
      o.okuma.ekle(olay(1, {}, "2026-12-11"));
      await o.kos("2026-12-11", "07:10");
      await bosalt();
      const bugunku = () => gelenler().filter((id) => id.startsWith("rg:2026-12-11"));
      expect([bugunku().length, gelenler().length]).toEqual([10, 110]);
      const { teslimat } = (await o.cagir("durum", { proje: "magaza" })).projeler[0]!;
      expect([teslimat.tavan_doldu, teslimat.uclar.reduce((n, u) => n + u.bekleyen, 0), teslimat.uclar.at(-1)!.sonraki_deneme]).toEqual([false, 170, new Date(an("2026-12-13", "00:00")).toISOString()]);
      for (const gun of ["2026-12-12", "2026-12-13"]) {
        await o.kos(gun, "07:10");
        await bosalt();
      }
      const sayi = new Map<string, number>();
      for (const id of gelenler()) sayi.set(id, (sayi.get(id) ?? 0) + 1);
      expect([sayi.size, [...sayi.values()].filter((n) => n === 9).length, bugunku().length]).toEqual([31, 30, 10]);
    }));

  test("ad benzersizdir, en çok 20 proje olur", () =>
    icinde(async (o) => {
      for (let i = 0; i < PROJE_AZAMI; i++) await o.cagir("depo_ekle", { proje: `proje ${i}`, depo_no: String(100 + i), dal: "main" });
      await o.cagir("depo_ekle", { proje: " proje  1 ", depo_no: "101", dal: "ana" });
      expect(o.sql.exec("SELECT no FROM proje").toArray()).toHaveLength(PROJE_AZAMI);
      expect(await o.p.cagir("esitle", { abonelik: abonelik() })).toEqual({ tamam: false, neden: "proje_siniri" });
      expect(await o.p.cagir("depo_ekle", { proje: "yeni", depo_no: "999", dal: "main" })).toEqual({ tamam: false, neden: "proje_siniri" });
      expect(o.p.depoProjesi("999")).toBeNull();
    }));

  test("depo bağlanınca liste yalnız depodan, kendi projesine ve kendi adıyla yazılır", () =>
    icinde(async (o) => {
      expect(await o.cagir("depo_ekle", { proje: "magaza", depo_no: "812345678", dal: "main" })).toEqual({ hedef_kitle: HEDEF });
      const { projeNo: no, dal } = o.p.depoProjesi("812345678")!;
      expect(dal).toBe("main");
      expect(await o.p.cagir("esitle", { abonelik: abonelik() })).toEqual({ tamam: false, neden: "depo_var" });
      expect(await o.p.abonelikYaz(no, abonelik(undefined, { proje: "baska" }))).toMatchObject({ tamam: false, neden: "abonelik_gecersiz", hatalar: [{ satir: "proje" }] });
      expect(await o.p.abonelikYaz(no, null)).toMatchObject({ tamam: false, neden: "abonelik_gecersiz" });
      expect(await o.p.abonelikYaz(no, abonelik())).toMatchObject({ tamam: true, veri: { eklenen: [`${KVKK}/m9`] } as Partial<EsitlemeSonucu> });
      expect((await o.cagir("durum", { proje: "magaza" })).projeler[0]!.abonelik).toMatchObject({ satir: 1, kaynak: "github" });

      await o.cagir("esitle", { abonelik: abonelik(undefined, { proje: "baska" }) });
      expect(await o.p.abonelikYaz(projeNo(o, "baska"), abonelik(undefined, { proje: "baska" }))).toEqual({ tamam: false, neden: "proje_yok" }); // deposu yok
      expect(await o.p.cagir("depo_ekle", { proje: "baska", depo_no: "812345678", dal: "main" })).toEqual({ tamam: false, neden: "depo_baskasinda" });
      expect(await o.p.cagir("depo_ekle", { proje: "hiç yok", depo_no: "812345678", dal: "main" })).toEqual({ tamam: false, neden: "depo_baskasinda" });
    }));
});

describe("kanallar", () => {
  const durumlar = (o: Ortam) => o.gelen.filter((m) => m.type === "takip.durum").map((m) => [m.data.kanal, m.data.durum]);

  test("36 saat okunamayan gazete bir kez, düzelince bir kez bildirilir; boşluk kapanmadan düzeldi denmez; cron gerekmez", () =>
    icinde(async (o) => {
      const no = await kur(o);
      await o.kos();
      const sonOkuma = o.okuma.hal.son_okuma;
      o.saat.now += 36 * SAAT;
      await o.p.alarm(new Date(o.saat.now));
      expect(o.p.haberler(no, 0).durum.gazete.takip_calismiyor).toBe(false);
      o.saat.now += DK;
      await o.p.alarm(new Date(o.saat.now));
      await o.p.alarm(new Date(o.saat.now));
      expect(o.gelen.filter((m) => m.type === "takip.durum").map((m) => m.data)).toEqual([{ kanal: "gazete", durum: "calismiyor", son: sonOkuma }]);
      expect(o.p.haberler(no, 0).durum.gazete.takip_calismiyor).toBe(true);
      for (const gun of [PERSEMBE, istanbulZamani(o.saat.now).slice(0, 10)]) {
        o.okuma.hal.acik_gunler = [gun];
        await o.kos();
        expect(durumlar(o)).toHaveLength(1);
      }
      o.okuma.hal.acik_gunler = [];
      await o.kos();
      await o.kos();
      expect(durumlar(o)).toEqual([["gazete", "calismiyor"], ["gazete", "duzeldi"]]);
    }));

  test("her kesinti bildirilir: temiz defterde de, bir gün kalıcı açıkken de sıra çalışmıyor, düzeldi, çalışmıyor", async () => {
    for (const acik of [[], [PERSEMBE]])
      await icinde(async (o) => {
        const no = await kur(o);
        o.okuma.hal.acik_gunler = acik;
        await o.kos("2026-12-14", "07:10"); // açık gün haftalık listeyle bildirilir
        expect([o.haberler().length, durumlar(o)]).toEqual([acik.length, []]);
        expect(o.p.haberler(no, 0).durum.gazete).toMatchObject({ takip_calismiyor: false, acik_gunler: acik });
        const kesinti = async (gun: string) => {
          o.saat.now = an(gun, "07:10");
          for (let i = 0; i < 2; i++) await o.p.alarm(new Date(o.saat.now));
        };
        await kesinti("2026-12-16");
        await o.kos("2026-12-16", "13:10");
        await o.kos("2026-12-16", "19:10");
        await kesinti("2026-12-19");
        expect(durumlar(o)).toEqual([["gazete", "calismiyor"], ["gazete", "duzeldi"], ["gazete", "calismiyor"]]);
      });
  });

  test("kesintinin açık bıraktığı gün kapanmadan ya da listeyle bildirilmeden düzeldi denmez", () =>
    icinde(async (o) => {
      await kur(o);
      await o.kos();
      o.saat.now = an("2026-12-12", "07:10");
      await o.p.alarm(new Date(o.saat.now));
      o.okuma.hal.acik_gunler = [PERSEMBE];
      for (const gun of ["2026-12-12", "2026-12-13"]) await o.kos(gun, "13:10");
      expect([durumlar(o), o.haberler()]).toEqual([[["gazete", "calismiyor"]], []]);
      await o.kos("2026-12-14", "07:10");
      expect(o.haberler().map((h) => h.kalemler!.map((k) => [k.gun, k.aciklama]))).toEqual([[[PERSEMBE, GUN_ACIKLAMASI.okunamadi]]]);
      expect(durumlar(o)).toEqual([["gazete", "calismiyor"], ["gazete", "duzeldi"]]);
    }));

  test("okuma durmuşken haftalık liste kurulmaz: kesintinin günleri okunamadı diye yazılmaz; okuma dönünce kurulur", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.ekle(metinsiz(1, ILGISIZ_BASLIK));
      await o.kos();
      o.okuma.dusuk = true;
      o.okuma.hal.acik_gunler = [PERSEMBE, "2026-12-11"];
      for (const gun of ["2026-12-14", "2026-12-15"]) await o.kos(gun, "07:10");
      expect([durumlar(o), o.haberler()]).toEqual([[["gazete", "calismiyor"]], []]);
      o.okuma.dusuk = false;
      o.okuma.hal.acik_gunler = [PERSEMBE]; // biri okundu, öbürü hâlâ açık
      await o.kos("2026-12-16", "07:10");
      expect(o.haberler().map((h) => h.kalemler!.map((k) => [k.gun, k.baslik]))).toEqual([[[PERSEMBE, ""], [PERSEMBE, ILGISIZ_BASLIK]]]);
      expect(durumlar(o)).toEqual([["gazete", "calismiyor"], ["gazete", "duzeldi"]]);
    }));

  test("hiç okuma yapılamadıysa 36 saat kuruluştan sayılır", () =>
    icinde(async (o) => {
      await kur(o);
      o.saat.now += 37 * SAAT;
      await o.p.alarm(new Date(o.saat.now));
      expect(durumlar(o)).toEqual([["gazete", "calismiyor"]]);
    }));

  test("GitHub işi üç gün uğramazsa programa bir kez, uğrayınca bir kez bildirilir", () =>
    icinde(async (o) => {
      const no = await kur(o);
      await o.cagir("depo_ekle", { proje: "magaza", depo_no: "5", dal: "main" });
      for (const saat of [0, 3 * 24, 1, 1]) {
        o.saat.now += saat * SAAT;
        await o.kos();
      }
      expect(durumlar(o)).toEqual([["github", "calismiyor"]]);
      expect((await o.cagir("durum", {})).projeler[0]!.github).toMatchObject({ sessiz: true, son_ugrama: null });
      expect(o.p.haberler(no, 0).durum.github).toMatchObject({ sessiz: false, son_ugrama: new Date(o.saat.now).toISOString() });
      await o.kos();
      expect(durumlar(o)).toEqual([["github", "calismiyor"], ["github", "duzeldi"]]);
    }));

  test("deposu değişen projede yeni depo uğramadan «düzeldi» denmez", () =>
    icinde(async (o) => {
      const no = await kur(o);
      await o.cagir("depo_ekle", { proje: "magaza", depo_no: "5", dal: "main" });
      o.saat.now += 3 * GUN + DK;
      await o.kos();
      await o.cagir("depo_ekle", { proje: "magaza", depo_no: "6", dal: "main" });
      await o.kos();
      expect(durumlar(o)).toEqual([["github", "calismiyor"]]);
      o.p.haberler(no, 0);
      await o.kos();
      expect(durumlar(o)).toEqual([["github", "calismiyor"], ["github", "duzeldi"]]);
    }));

  test("nabız haftada bir, yalnız GitHub'ı olmayan projeye gider", () =>
    icinde(async (o) => {
      await kur(o);
      const nabizlar = () => o.gelen.filter((m) => m.type === "takip.nabiz").length;
      for (let i = 0; i < 14; i++) {
        o.saat.now += 12 * SAAT;
        await o.kos();
      }
      expect(nabizlar()).toBe(1);
      await o.cagir("depo_ekle", { proje: "magaza", depo_no: "5", dal: "main" });
      o.saat.now += 8 * GUN;
      await o.kos();
      expect(nabizlar()).toBe(1);
    }));

  test("alarm en geç altı saat sonraya, bekleyen mesaj varsa ona kurulur; hiçbir hatada fırlatmaz", () =>
    icinde(async (o) => {
      await kur(o);
      expect(o.p.sonraki()).toBe(o.saat.now + ALARM_AZAMI_MS);
      o.okuma.ekle(olay(1));
      await o.p.kos(new Date(o.saat.now));
      expect(o.p.sonraki()).toBeLessThanOrEqual(o.saat.now);
      o.okuma.durum = () => {
        throw new Error("depo okunamadı");
      };
      o.okuma.olaylar = () => {
        throw new Error("depo okunamadı");
      };
      await expect(o.p.alarm(new Date(o.saat.now))).resolves.toBeUndefined();
      await expect(o.p.kos(new Date(o.saat.now))).resolves.toBeUndefined();
      expect(o.gelen).toHaveLength(1); // denetim düşse de bekleyen haber gider
      expect(o.p.sonraki()).toBe(o.saat.now + YARIM_IS_MS);
    }));
});

describe("RPC", () => {
  test("yeni: imleç yalnız okundu ile ve yalnız verilmiş sıraya kadar ilerler, GitHub'ınkinden ayrıdır", () =>
    icinde(async (o) => {
      const no = await kur(o);
      o.okuma.ekle(olay(1), olay(2));
      await o.kos();
      const ilk = await o.cagir("yeni", { proje: "magaza" });
      expect(ilk.haberler).toHaveLength(2);
      expect((await o.cagir("yeni", { proje: "magaza" })).haberler).toHaveLength(2);
      o.okuma.ekle(olay(3));
      await o.kos();
      const sonraki = await o.cagir("yeni", { proje: "magaza", okundu: 9_999_999 }); // uydurma sıra görülmemiş haberi atlatmaz
      expect(sonraki.haberler.map((h) => h.haber.olaylar[0]!.olay.rg.sira)).toEqual([3]);
      expect((await o.cagir("yeni", { proje: "magaza", okundu: sonraki.son })).haberler).toEqual([]);
      expect((await o.cagir("yeni", { proje: "magaza", okundu: 1 })).haberler).toEqual([]);
      expect(o.p.haberler(no, 0).haberler).toHaveLength(3);
      expect((await o.cagir("durum", {})).projeler[0]!.github).toBeNull();
    }));

  test("adres yalnız kendi projesinden silinir ve yeniden yollanır", () =>
    icinde(async (o) => {
      await kur(o);
      await o.cagir("esitle", { abonelik: abonelik(undefined, { proje: "baska" }) });
      const uc = (await o.cagir("durum", { proje: "magaza" })).projeler[0]!.teslimat.uclar[0]!.uc;
      for (const islem of ["yeniden_yolla", "adres_sil"] as const) expect(await o.p.cagir(islem, { proje: "baska", uc })).toEqual({ tamam: false, neden: "uc_yok" });
      expect(await o.cagir("yeniden_yolla", { proje: "magaza", uc })).toEqual({ yollanan: 0 });
      expect(await o.cagir("adres_sil", { proje: "magaza", uc })).toEqual({ birakilan_haber: 0 });
      expect(await o.p.cagir("adres_sil", { proje: "magaza", uc })).toEqual({ tamam: false, neden: "uc_yok" });
    }));

  test("dene: kanal yoksa ret, varsa iki kanala da deneme haberi", () =>
    icinde(async (o) => {
      await o.cagir("esitle", { abonelik: abonelik() });
      expect(await o.p.cagir("dene", { proje: "magaza" })).toEqual({ tamam: false, neden: "kanal_yok" });
      const no = await kur(o);
      await o.cagir("depo_ekle", { proje: "magaza", depo_no: "5", dal: "main" });
      const [bir, iki] = [await o.cagir("dene", { proje: "magaza" }), await o.cagir("dene", { proje: "magaza" })];
      expect(bir).toMatchObject({ github: true, uc_sayisi: 1 });
      expect(iki.id).not.toBe(bir.id);
      await o.p.alarm(new Date(o.saat.now));
      expect(o.gelen.map((m) => m.id)).toEqual([bir.id, iki.id]);
      expect(o.p.haberler(no, 0).haberler.map((h) => h.haber.asama)).toEqual(["deneme", "deneme"]);
    }));

  test("bozuk girdi, bilinmeyen işlem ve proje sabit kodla reddedilir; değer yanıtta yinelenmez", () =>
    icinde(async (o) => {
      const neden = async (islem: string, girdi: unknown) => ((await o.p.cagir(islem, girdi)) as { neden: string }).neden;
      expect([await neden("yok", {}), await neden("toString", {}), await neden("yeni", null), await neden("yeni", { proje: "magaza" })]).toEqual(["islem_yok", "islem_yok", "girdi_gecersiz", "proje_yok"]);
      const y = await o.p.cagir("depo_ekle", { proje: "magaza", depo_no: "gizli/depo", dal: "main", fazla: 1 });
      expect(y).toMatchObject({ tamam: false, neden: "girdi_gecersiz" });
      expect(JSON.stringify(y)).not.toContain("gizli");
      await o.cagir("esitle", { abonelik: abonelik() });
      expect(await o.p.cagir("adres_ekle", { proje: "magaza", url: "https://bildirim.ornek.invalid/x" })).toMatchObject({ tamam: false, neden: "girdi_gecersiz", hatalar: [{ satir: "url" }] });
    }));

  test("günlüğe başlık, metin, adres ve proje adı yazılmaz", () =>
    icinde(async (o) => {
      await kur(o);
      o.okuma.dusuk = true;
      o.okuma.ekle({ ...olay(1), id: "rg.bozuk" }, olay(2));
      o.kapi.madde = () => Promise.reject(new Error("Eski metin."));
      await o.kos();
      expect(gunluk.length).toBeGreaterThan(0);
      for (const s of ["Bazı Kanunlarda", "metin.", "example.com", "magaza", "resmigazete"]) expect(gunluk.join("\n")).not.toContain(s);
    }));
});

// --- `Defter`in kendisi -----------------------------------------------------------------------------------------------
//
// Gazete okuması (`okuma.ts`) ve HTTP yüzü (`http.ts`, `oidc.ts`) başka şeritlerde yazıldı: birleşene kadar bu sınamalar atlanır.

const birlesti = Object.keys(import.meta.glob("../../../kaplar/bildirim/src/{okuma,http,oidc}.ts")).length === 3;

describe.skipIf(!birlesti)("Defter nesnesi ve Worker girişleri", () => {
  const ORTAM = { KENDI_KOKENI: "https://bildirim.ornek.example", KAPI_KOKENI: "https://kapi.ornek.example" };
  const kapali = async () => ({ tamam: false, sebep: "devre_acik" }) as const;
  const KAPI = { fihrist: kapali, kalem: kapali, madde: kapali, ad: kapali, islendiMi: kapali };

  /** Gerçek depo, sahte alarm: ödünç alınan nesnenin alarm işleyicisi yoktur. */
  function nesne(is: (yap: (ortam?: object) => Promise<InstanceType<(typeof import("../../../kaplar/bildirim/src/defter"))["Defter"]>>, alarm: { an: number | null }) => Promise<void>): Promise<void> {
    return runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName(`defter-nesne-${depoNo++}`)), async (_nesne, ctx) => {
      const alarm: { an: number | null } = { an: null };
      Object.defineProperty(ctx.storage, "getAlarm", { value: async () => alarm.an, configurable: true });
      Object.defineProperty(ctx.storage, "setAlarm", { value: async (ms: number) => void (alarm.an = ms), configurable: true });
      const { Defter } = await import("../../../kaplar/bildirim/src/defter");
      vi.spyOn(console, "error").mockImplementation((s: unknown) => void gunluk.push(String(s)));
      await is(async (ortam = {}) => new Defter(ctx, { ...ORTAM, KAPI, ...ortam } as never), alarm);
    });
  }

  test("alarm kurulur kurulmaz vardır, her işten ve her alarmdan sonra yeniden kurulur", () =>
    nesne(async (yap, alarm) => {
      const d = await yap();
      await vi.waitFor(() => expect(alarm.an).not.toBeNull());
      expect(await d.cagir("esitle", { abonelik: abonelik() })).toMatchObject({ tamam: true });
      for (const is of [() => d.alarm(), () => d.kos(new Date()), () => d.cagir("durum", {})]) {
        alarm.an = null;
        await is();
        expect(alarm.an).toBeGreaterThan(Date.now());
        expect(alarm.an).toBeLessThanOrEqual(Date.now() + ALARM_AZAMI_MS);
      }
      // Mesaj sıraya girince alarm hemen çalar.
      await d.cagir("adres_ekle", { proje: "magaza", url: KANCA });
      expect(alarm.an).toBeLessThanOrEqual(Date.now());
      // Kendi iki sunucumuzun adresi mesaj adresi olamaz.
      for (const url of [ORTAM.KENDI_KOKENI, ORTAM.KAPI_KOKENI]) expect(await d.cagir("adres_ekle", { proje: "magaza", url: `${url}/x` })).toMatchObject({ tamam: false });
      expect(await d.cagir("depo_ekle", { proje: "magaza", depo_no: "7", dal: "main" })).toEqual({ tamam: true, veri: { hedef_kitle: ORTAM.KENDI_KOKENI } });
      expect(await d.depoProjesi("7")).toMatchObject({ dal: "main" });
      expect((await d.anahtarlar())[0]!.acik).toMatch(/^whpk_/);
    }));

  test("sık çağrı kurulu alarmı ertelemez; daha erken iş öne alır", () =>
    nesne(async (yap, alarm) => {
      const d = await yap();
      await vi.waitFor(() => expect(alarm.an).not.toBeNull());
      await d.cagir("esitle", { abonelik: abonelik() });
      const ilk = alarm.an!;
      const T = Date.now();
      vi.spyOn(Date, "now").mockImplementation(() => T + 5 * SAAT);
      for (let i = 0; i < 3; i++) await d.anahtarlar();
      await d.cagir("durum", {});
      expect(alarm.an).toBe(ilk);
      await d.cagir("adres_ekle", { proje: "magaza", url: KANCA });
      expect(alarm.an).toBeLessThan(ilk);
    }));

  test("gerçek okumayla uçtan uca: fihrist → metin → olay → haber → GitHub sayfası", () =>
    nesne(async (yap) => {
      const baslik = "Kişisel Verilerin Korunması Kanununda Değişiklik Yapılmasına Dair Kanun";
      const metin = `Kanun No. 7601\nMADDE 1- 24/3/2016 tarihli ve 6698 sayılı Kişisel Verilerin Korunması Kanununun 9 uncu maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) Örnek veri, örnek şartla aktarılır.”\nMADDE 2- Bu Kanun yayımı tarihinde yürürlüğe girer.\nMADDE 3- Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`;
      const d = await yap({
        KAPI: {
          ...KAPI,
          fihrist: async ({ gun, mukerrer }: { gun: string; mukerrer?: number }) =>
            mukerrer !== undefined
              ? { tamam: false, sebep: "bulunamadi" }
              : { tamam: true, veri: { kalemler: [{ gun, mukerrer: null, sira: 1, baslik: `7601 ${baslik}`, resmi_link: "https://www.resmigazete.gov.tr/ornek.htm", kaynak_kalemi: null }], mukerrerler: [], sayi: "33100", okunamayan_satir: 0 } },
          kalem: async () => ({ tamam: true, veri: { metin, tam: true } }),
          madde: async () => ({ tamam: true, veri: ESKI_METIN }),
        },
      });
      await d.cagir("depo_ekle", { proje: "magaza", depo_no: "7", dal: "main" });
      const no = (await d.depoProjesi("7"))!.projeNo;
      expect(await d.abonelikYaz(no, abonelik())).toMatchObject({ tamam: true });
      await d.kos(new Date());
      const { haberler, durum } = (await d.haberler(no, 0))!;
      expect(haberler.length).toBeGreaterThan(0);
      for (const { haber } of haberler) {
        semayaUyar(haber);
        expect(haber).toMatchObject({ asama: "yayimlandi", onceki: null, abonelikten_once: false });
        expect(haber.olaylar[0]!.eslesme.satirlar[0]).toMatchObject({ takip: 0, tur: "madde", maddeler: ["9"] });
        expect(haber.olaylar[0]!.eskiden[0]!.metin).toBe(ESKI_METIN.metin);
      }
      expect(durum.gazete).toMatchObject({ takip_calismiyor: false });
      expect(durum.gazete.son_okuma).not.toBeNull();
      const once = haberler.length;
      await d.kos(new Date());
      expect((await d.haberler(no, 0))!.haberler).toHaveLength(once);
    }));

  test("beklenmeyen hatanın iletisi dışarı çıkmaz; yer tutucu kökenle nesne açık hatayla kurulmaz", () =>
    nesne(async (yap) => {
      const d = await yap();
      expect(await d.haberler("p0", 0)).toBeNull(); // kaldırılmış proje hata değildir
      await expect(d.haberler(Symbol("x") as never, 0)).rejects.toThrow(/^defter_ic_hata$/);
      await d.cagir("esitle", { abonelik: abonelik() });
      const bozuk = {
        get proje(): string {
          throw new Error("gizli ileti");
        },
      };
      expect(await d.cagir("durum", bozuk)).toEqual({ tamam: false, neden: "ic_hata" });
      expect(gunluk.join()).not.toContain("gizli");
      await expect(yap({ KENDI_KOKENI: "https://bildirim.ornek.invalid" })).rejects.toThrow(/KENDI_KOKENI hâlâ yer tutucu/);
    }));

  test("girişler tek nesneye gider; yer tutucu kökenle üçü de açık hata verir", () =>
    nesne(async (yap) => {
      const { default: worker, ProjeTakip } = await import("../../../kaplar/bildirim/src/index");
      const d = await yap();
      const adlar: string[] = [];
      const ortam = { ...ORTAM, KAPI, DEFTER: { getByName: (ad: string) => (adlar.push(ad), d) } } as never;
      const sor = (o: never) => worker.fetch(new Request(`${ORTAM.KENDI_KOKENI}/v1/anahtar`) as never, o);
      const kapidan = (o: never) => new ProjeTakip(createExecutionContext() as never, o).cagir("durum", {});
      const zamanla = (o: never) => worker.scheduled({} as never, o);

      expect(((await (await sor(ortam)).json()) as { anahtarlar: unknown[] }).anahtarlar).toHaveLength(1);
      expect(await kapidan(ortam)).toEqual({ tamam: true, veri: { projeler: [] } });
      await zamanla(ortam);
      expect(adlar).toEqual(["tekil", "tekil", "tekil"]);

      const eksik = { ...(ortam as object), KAPI_KOKENI: "https://ustaz-hukuk.ornek.invalid" } as never;
      const y = await sor(eksik);
      expect([y.status, await y.json()]).toEqual([500, { hata: "yapilandirma_eksik" }]);
      expect(await kapidan(eksik)).toEqual({ tamam: false, neden: "yapilandirma_eksik" });
      await expect(zamanla(eksik)).rejects.toThrow("yapilandirma_eksik");
      expect(gunluk.join()).toContain("KAPI_KOKENI hâlâ yer tutucu");
      expect(adlar).toHaveLength(3);
    }));
});
