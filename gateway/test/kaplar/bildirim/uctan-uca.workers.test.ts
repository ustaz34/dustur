// Gazeteden habere uçtan uca (tasarım 2026-12-27 proje aboneliği §5–§8): gerçek `Okuma`, `Projeler`, `Teslimat`, `httpIsle` ve gerçek çözümleyici, tek Durable Object deposunda. Sahte olan yalnız kapı, saat,
// GitHub'ın imza anahtarı ve programın alıcısıdır. Ağa çıkılmaz; başlıklar, metinler, tarihler ve düzenleme adları uydurmadır, kanun numaraları yalnız adres olarak kullanılır.
//
// Depo, `teslimat.workers.test.ts`teki gibi kapının bir SQLite Durable Object'inden ödünç alınır.

import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTVerifyGetKey, SignJWT } from "jose";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

import haberSemasi from "../../../../contract/schemas/mevzuat-haberi.schema.json";
import type { SunucuAboneligi } from "../../../kaplar/bildirim/src/esles";
import type { Haber } from "../../../kaplar/bildirim/src/haber";
import { httpIsle } from "../../../kaplar/bildirim/src/http";
import { GITHUB_KOKENI } from "../../../kaplar/bildirim/src/oidc";
import { Okuma } from "../../../kaplar/bildirim/src/okuma";
import { Projeler } from "../../../kaplar/bildirim/src/projeler";
import { Teslimat } from "../../../kaplar/bildirim/src/teslimat";
import type { DefterYuzu, EsitlemeSonucu, HaberSayfasi, RpcIslemi, RpcIslemleri, Yanit } from "../../../kaplar/bildirim/src/yuz";
import type { ArsivMaddesi, Fihrist, KalemMetni, KapiYaniti, KapiYuzu } from "../../../src/gazete/kapi-yuzu";
import type { GazeteKalemi } from "../../../src/gazete/tipler";

const KOKEN = "https://bildirim.ornek.invalid";
const KVKK = "tr://kanun/6698";
const TICARET = "tr://kanun/6563";
const IS = "tr://kanun/4857";

/** İstanbul saatiyle bir an. */
const an = (gun: string, saat = "13:10") => Date.parse(`${gun}T${saat}:00+03:00`);

class SahteSaat {
  now = an("2026-12-09");
  simdi() {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => iptal?.addEventListener("abort", () => coz(), { once: true }));
  }
}

const KAPALI = { tamam: false, sebep: "http_500" } as const;
/** Sahte kapı: `sayilar` fihristleri (`<gün>/<mükerrer>`), `metinler` başlıktan metni, `arsiv` `<adres>/m<madde>`den arşiv metnini verir. Bilinmeyen fihrist 404'tür, bilinmeyen metin alınamaz. */
class SahteKapi implements KapiYuzu {
  sayilar = new Map<string, Fihrist>();
  metinler = new Map<string, KalemMetni>();
  arsiv = new Map<string, ArsivMaddesi>();
  /** Arşivde metne işlenmiş değişiklikler: `<kanun>:<değiştiren>`. */
  islenen = new Set<string>();
  sorulan: string[] = [];

  sayi(gun: string, sayi: string, basliklar: string[] = [], mukerrer: number | null = null): void {
    const govde = `${gun.replaceAll("-", "")}${mukerrer === null ? "" : `M${mukerrer}`}`;
    const kalemler = basliklar.map((baslik, i): GazeteKalemi => ({ gun, mukerrer, sira: i + 1, baslik, resmi_link: `https://ornek.invalid/${govde}-${i + 1}.htm`, kaynak_kalemi: { no: i + 1 } }));
    this.sayilar.set(`${gun}/${mukerrer ?? 0}`, { kalemler, mukerrerler: [], sayi });
  }
  async fihrist({ gun, mukerrer }: { gun: string; mukerrer?: number }): Promise<KapiYaniti<Fihrist>> {
    const veri = this.sayilar.get(`${gun}/${mukerrer ?? 0}`);
    return veri === undefined ? { tamam: false, sebep: "bulunamadi" } : { tamam: true, veri };
  }
  async kalem(k: GazeteKalemi): Promise<KapiYaniti<KalemMetni>> {
    const veri = this.metinler.get(k.baslik);
    return veri === undefined ? KAPALI : { tamam: true, veri };
  }
  async madde(g: { adres?: string; ad?: string; madde: string }): Promise<KapiYaniti<ArsivMaddesi>> {
    const yer = `${g.adres ?? g.ad}/m${g.madde}`;
    this.sorulan.push(yer);
    return { tamam: true, veri: this.arsiv.get(yer) ?? { metin: null, metin_gunu: null, son_degisiklik: null } };
  }
  async ad(): Promise<KapiYaniti<{ ad: string | null }>> {
    return { tamam: true, veri: { ad: null } };
  }
  async islendiMi(g: { kanun: string; degistiren: string }): Promise<KapiYaniti<{ islendi: boolean; metin_gunu: string | null }>> {
    return { tamam: true, veri: { islendi: this.islenen.has(`${g.kanun}:${g.degistiren}`), metin_gunu: "2026-12-14" } };
  }
}

type Mesaj = { url: string; id: string; type: string; data: Haber };
type Ortam = {
  kapi: SahteKapi;
  saat: SahteSaat;
  sql: SqlStorage;
  t: Teslimat;
  p: Projeler;
  /** Programlara giden mesajlar; sahiplik sınaması ile durum ve nabız mesajları dışında. */
  gelen: Mesaj[];
  /** Aynı depoyla yeni nesne. `bozuk`: tek parça yazım biter bitmez nesne düşer. */
  yeniden: (bozuk?: boolean) => Projeler;
  /** Zamanlanmış okuma, ardından iş kalmayana kadar alarm. */
  kos: (gun: string, saat: string) => Promise<void>;
  cagir: <K extends RpcIslemi>(islem: K, girdi: RpcIslemleri[K]["girdi"]) => Promise<RpcIslemleri[K]["veri"]>;
  /** GitHub işinin isteği: `depo`nun kimlik belgesiyle. */
  github: (depo: string, yol: string, govde?: unknown) => Promise<{ durum: number; veri: unknown }>;
  sayfa: (depo: string, sonra?: number) => Promise<HaberSayfasi>;
};

let cift: CryptoKeyPair;
let anahtarlar: JWTVerifyGetKey;
beforeAll(async () => {
  cift = await generateKeyPair("RS256", { extractable: true });
  anahtarlar = createLocalJWKSet({ keys: [{ ...(await exportJWK(cift.publicKey)), kid: "k1", alg: "RS256", use: "sig" }] });
});

let depoNo = 0;
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  for (const y of ["log", "info", "warn", "error"] as const) vi.spyOn(console, y).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(String).join(" ")));
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik sınama: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

const sema = z.fromJSONSchema(haberSemasi as unknown as Parameters<typeof z.fromJSONSchema>[0]);
const bayt = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const ozet = (metin: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(metin));

/** Sınamayı bir Durable Object'in içinde, boş depoyla koşar. Yazılan her haber, hangi yoldan çıkmış olursa olsun, şemaya uymalıdır. */
function icinde(is: (o: Ortam) => Promise<void>): Promise<void> {
  return runInDurableObject(env.BEKCI.get(env.BEKCI.idFromName(`uctan-uca-${depoNo++}`)), async (_nesne, ctx) => {
    const { sql } = ctx.storage;
    const saat = new SahteSaat();
    const kapi = new SahteKapi();
    const gelen: Mesaj[] = [];
    /** Programın kurulumda aldığı uç kimliği (adres → uç): mesajda gelmez. */
    const kurulum = new Map<string, string>();
    /** Örnek program: imzayı kendi hesabıyla denetler, sahiplik sınamasına doğru yanıt verir. */
    const getir = async (url: string, istek: RequestInit): Promise<Response> => {
      const b = new Headers(istek.headers);
      const [id, zaman, govde, uc] = [b.get("webhook-id")!, b.get("webhook-timestamp")!, String(istek.body), kurulum.get(url)!];
      const { acik } = (await t.anahtarlar())[0]!;
      const anahtar = await crypto.subtle.importKey("raw", bayt(acik.slice("whpk_".length)), { name: "Ed25519" }, false, ["verify"]);
      expect(await crypto.subtle.verify({ name: "Ed25519" }, anahtar, bayt(b.get("webhook-signature")!.slice("v2a,".length)), await ozet(`${uc}.${id}.${zaman}.${govde}`))).toBe(true);
      const m = JSON.parse(govde) as { type: string; data: Haber & { deger: string } };
      if (m.type === "takip.sinama") return Response.json({ dogrulama: btoa(String.fromCharCode(...new Uint8Array(await ozet(`${uc}.${m.data.deger}`)))) });
      if (m.type === "mevzuat.haber") gelen.push({ url, id, type: m.type, data: m.data });
      return new Response("tamam");
    };
    const t = new Teslimat({ sql, yasakHostlar: [new URL(KOKEN).hostname], saat, getir, rastgele: () => 0 });
    const okuma = new Okuma({ sql, kapi });
    const yeniden = (bozuk = false) =>
      new Projeler({
        sql,
        tekParca: (f) =>
          ctx.storage.transactionSync(() => {
            const y = f();
            if (bozuk) throw new Error("nesne düştü");
            return y;
          }),
        okuma,
        kapi,
        teslimat: t,
        saat,
        kendiKokeni: KOKEN,
      });
    const p = yeniden();
    const alarm = async () => {
      do await p.alarm(new Date(saat.now));
      while (p.sonraki() <= saat.now);
    };
    const cagir: Ortam["cagir"] = async (islem, girdi) => {
      const y = (await p.cagir(islem, girdi)) as Yanit<never>;
      if (!y.tamam) throw new Error(`${y.neden} ${JSON.stringify(y.hatalar ?? [])}`);
      if (islem === "adres_ekle") kurulum.set((girdi as { url: string }).url, (y.veri as { uc: string }).uc);
      await alarm();
      return y.veri;
    };
    const defter: DefterYuzu = {
      depoProjesi: async (no) => p.depoProjesi(no),
      haberler: async (no, sonra) => p.haberler(no, sonra),
      abonelikYaz: (no, a) => p.abonelikYaz(no, a),
      anahtarlar: () => t.anahtarlar(),
      cagir: (islem, girdi) => p.cagir(islem, girdi),
    };
    const github: Ortam["github"] = async (depo, yol, govde) => {
      const sn = Math.floor(saat.now / 1_000);
      const belge = await new SignJWT({ iss: GITHUB_KOKENI, aud: KOKEN, repository_id: depo, event_name: "schedule", ref: "refs/heads/main", iat: sn, nbf: sn, exp: sn + 300 })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .sign(cift.privateKey);
      const istek = new Request(KOKEN + yol, {
        headers: { authorization: `Bearer ${belge}`, "content-type": "application/json" },
        ...(govde !== undefined && { method: "PUT", body: JSON.stringify(govde) }),
      });
      const y = await httpIsle(istek, { defter, hedefKitle: KOKEN, anahtarlar, an: new Date(saat.now) });
      return { durum: y.status, veri: await y.json() };
    };
    const kos: Ortam["kos"] = async (gun, s) => {
      saat.now = an(gun, s);
      await p.kos(new Date(saat.now));
      await alarm();
    };
    const sayfa: Ortam["sayfa"] = async (depo, sonra = 0) => {
      const y = await github(depo, `/v1/haberler?sonra=${sonra}`);
      expect(y.durum).toBe(200);
      return y.veri as HaberSayfasi;
    };
    await is({ kapi, saat, sql, t, p, gelen, yeniden, kos, cagir, github, sayfa });
    for (const { json } of sql.exec<{ json: string }>("SELECT json FROM haber").toArray()) expect(sema.safeParse(JSON.parse(json)).error?.issues ?? []).toEqual([]);
  });
}

const abonelik = (proje: string, takip: SunucuAboneligi["takip"], ek: Partial<SunucuAboneligi> = {}): SunucuAboneligi => ({ surum: 1, proje, takip, konular: [], kurullar: [], ...ek });
const kimlikler = (haberler: { id: string }[]) => haberler.map((h) => h.id);

// --- sınamalar --------------------------------------------------------------------------------------------------------

const D9 = "2026-12-09";
const D10 = "2026-12-10";
const TORBA = "7599 Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun";
const TORBA_METNI = [
  "MADDE 1 – 24/3/2016 tarihli ve 6698 sayılı Kişisel Verilerin Korunması Kanununun 9 uncu maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.",
  "“(1) Deneme kaydı, sentetik kurulun izniyle aktarılır.”",
  "MADDE 2 – 22/5/2003 tarihli ve 4857 sayılı İş Kanununun 41 inci maddesinin ikinci fıkrası aşağıdaki şekilde değiştirilmiştir.",
  "“Deneme çalışması, sentetik ücretle karşılanır.”",
  "MADDE 3 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.",
  "MADDE 4 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
].join("\n");
const YONETMELIK = "Sentetik Satış Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik";
const YONETMELIK_METNI = [
  "MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan Sentetik Satış Yönetmeliğinin 5 inci maddesinin ikinci fıkrası aşağıdaki şekilde değiştirilmiştir.",
  "“(2) Deneme ürünü on gün içinde geri alınır.”",
  "MADDE 2 – Bu Yönetmelik yayımı tarihinde yürürlüğe girer.",
  "MADDE 3 – Bu Yönetmelik hükümlerini Ticaret Bakanı yürütür.",
].join("\n");
const IPTAL = "Anayasa Mahkemesinin 16/7/2026 Tarihli ve E: 2025/901, K: 2026/902 Sayılı Kararı";
const RET = "Anayasa Mahkemesinin 16/7/2026 Tarihli ve E: 2025/903, K: 2026/904 Sayılı Kararı";
const aymMetni = (hukum: string): string =>
  [
    "ANAYASA MAHKEMESİ KARARI",
    "Karar Tarihi : 16/7/2026",
    "İTİRAZIN KONUSU: 23/10/2014 tarihli ve 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun’un 12. maddesinin (1) numaralı fıkrasının iptaline karar verilmesi talebidir.",
    "VI. HÜKÜM",
    `23/10/2014 tarihli ve 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun’un 12. maddesinin (1) numaralı fıkrasının ${hukum}`,
    "16/7/2026 tarihinde karar verildi.",
  ].join("\n");
const IPTAL_METNI = aymMetni("Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE");
const RET_METNI = aymMetni("Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE");
/** Gövdesi resim olan iki karar: biri konusuyla tutar, öbürü hiçbir aboneliğe bağlanamaz. */
const RESIM_KONULU = "Sentetik Elektronik Ticaret Desteklerine İlişkin Karar (Karar Sayısı: 11001)";
const RESIM_ILGISIZ = "Sentetik Tarım Desteklerine İlişkin Karar (Karar Sayısı: 11002)";
const DAYANAK = "Sentetik Aydınlatma Yönetmeliği";
const DAYANAK_METNI = [
  "Dayanak",
  "MADDE 1 – (1) Bu Yönetmelik, 24/3/2016 tarihli ve 6698 sayılı Kişisel Verilerin Korunması Kanununun 22 nci maddesine dayanılarak hazırlanmıştır.",
  "MADDE 2 – (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.",
].join("\n");
const metin = (m: string | null): KalemMetni => ({ metin: m, tam: true });

const MAGAZA = abonelik("magaza", [{ adres: `${KVKK}/m9` }, { adres: TICARET }, { ad: "Sentetik Satış Yönetmeliği" }], { konular: ["elektronik ticaret"] });
const FABRIKA = abonelik("fabrika", [{ adres: IS }]);
const MAGAZA_DEPOSU = "1001";
const MAGAZA_ADRESI = "https://magaza.example.com/mevzuat";
const FABRIKA_ADRESI = "https://fabrika.example.com/mevzuat";

/** İki proje: mağazanın hem deposu hem programı var, listesini depo yollar; fabrikanın yalnız programı var. @returns proje numaraları. */
async function kur(o: Ortam): Promise<{ magaza: string; fabrika: string }> {
  o.kapi.sayi("2026-12-08", "33099");
  o.kapi.sayi(D9, "33100");
  await o.kos(D9, "13:10");
  await o.cagir("depo_ekle", { proje: "magaza", depo_no: MAGAZA_DEPOSU, dal: "main" });
  const y = await o.github(MAGAZA_DEPOSU, "/v1/abonelik", MAGAZA);
  expect(y).toMatchObject({ durum: 200, veri: { eklenen: [`${KVKK}/m9`, TICARET, "Sentetik Satış Yönetmeliği", "konu: elektronik ticaret"], cikan: [], adi_bulunamayan: [] } satisfies Partial<EsitlemeSonucu> });
  await o.cagir("esitle", { abonelik: FABRIKA });
  await o.cagir("adres_ekle", { proje: "magaza", url: MAGAZA_ADRESI });
  await o.cagir("adres_ekle", { proje: "fabrika", url: FABRIKA_ADRESI });
  const no = (ad: string) => o.sql.exec<{ no: string }>("SELECT no FROM proje WHERE ad = ?", ad).one().no;
  return { magaza: no("magaza"), fabrika: no("fabrika") };
}

test("gazete günü: her değişiklik doğru projeye doğru kesinlikle, iki kanalda aynı kimlikle gider; metin sonradan okunur, sonra metne işlenir", () =>
  icinde(async (o) => {
    const { magaza, fabrika } = await kur(o);
    o.kapi.arsiv.set(`${KVKK}/m9`, { metin: "Eski dokuzuncu madde.", metin_gunu: "2026-12-01", son_degisiklik: "2024-03-12" });
    o.kapi.arsiv.set(`${IS}/m41`, { metin: "Eski kırk birinci madde.", metin_gunu: "2026-12-01", son_degisiklik: null });

    // 07.10: torba kanunun metni alınamıyor, iki kararın gövdesi resim.
    o.kapi.sayi(D10, "33101", [TORBA, YONETMELIK, IPTAL, RET, RESIM_KONULU, RESIM_ILGISIZ, DAYANAK]);
    for (const [baslik, m] of [[YONETMELIK, YONETMELIK_METNI], [IPTAL, IPTAL_METNI], [RET, RET_METNI], [RESIM_KONULU, null], [RESIM_ILGISIZ, null], [DAYANAK, DAYANAK_METNI]] as const) o.kapi.metinler.set(baslik, metin(m));
    await o.kos(D10, "07:10");

    const id = (sira: number, proje = magaza) => `rg:${D10}/0/${sira}:${proje}`;
    const program = (url: string) => o.gelen.filter((m) => m.url === url);
    // Hangi kanunları değiştirdiği başlığından anlaşılmayan torba kanun kimseye kesin haber olmaz; olasılar günün sonunu bekler.
    expect(kimlikler(program(MAGAZA_ADRESI)).sort()).toEqual([id(2), id(3)]);
    expect(program(FABRIKA_ADRESI)).toEqual([]);
    const sabah = await o.sayfa(MAGAZA_DEPOSU);
    const haberi = (s: HaberSayfasi, k: string) => s.haberler.find((h) => h.haber.id === k)!.haber;
    expect(haberi(sabah, id(2)).olaylar[0]).toMatchObject({
      olay: { tur: "yonetmelik", etkilenenler: [{ ad: "Sentetik Satış Yönetmeliği", maddeler: ["5"], islem: "degisti", simdi: "(2) Deneme ürünü on gün içinde geri alınır." }] },
      eslesme: { kesinlik: "kesin", satirlar: [{ takip: 2, tur: "ad", maddeler: ["5"], etkilenen: [0] }] },
    });
    expect(haberi(sabah, id(3)).olaylar[0]).toMatchObject({
      olay: { tur: "aym_iptal", degistiren: { tur: "aym" }, etkilenenler: [{ adres: TICARET, maddeler: ["12"], islem: "iptal" }] },
      eslesme: { kesinlik: "kesin", satirlar: [{ takip: 1, tur: "kanun", maddeler: ["12"], etkilenen: [0] }] },
    });

    // 13.10: torba kanunun metni okunuyor; iki projeye ayrı haber, her birinde kendi maddesi ve eski metni.
    o.kapi.metinler.set(TORBA, metin(TORBA_METNI));
    await o.kos(D10, "13:10");
    const torba = haberi(await o.sayfa(MAGAZA_DEPOSU), id(1));
    expect(torba).toMatchObject({ asama: "yayimlandi", onceki: null, abonelikten_once: false });
    expect(torba.olaylar[0]!.eslesme).toEqual({ kesinlik: "kesin", satirlar: [{ takip: 0, tur: "madde", izlenen: `${KVKK}/m9`, maddeler: ["9"], etkilenen: [0] }] });
    expect(torba.olaylar[0]!.olay.etkilenenler.map((e) => [e.adres, e.maddeler, e.simdi])).toEqual([
      [KVKK, ["9"], "(1) Deneme kaydı, sentetik kurulun izniyle aktarılır."],
      [IS, ["41"], "Deneme çalışması, sentetik ücretle karşılanır."],
    ]);
    expect(torba.olaylar[0]!.eskiden.map((e) => [e.metin, e.metin_gunu])).toEqual([["Eski dokuzuncu madde.", "2026-12-01"], [null, null]]);
    expect(kimlikler(program(FABRIKA_ADRESI))).toEqual([id(1, fabrika)]);
    expect(program(FABRIKA_ADRESI)[0]!.data.olaylar[0]).toMatchObject({ eslesme: { satirlar: [{ takip: 0, tur: "kanun", maddeler: ["41"], etkilenen: [1] }] }, eskiden: [{ metin: null }, { metin: "Eski kırk birinci madde." }] });

    // 23.10: günün olasıları tek haber: takipteki kanuna dayanan yeni yönetmelik ile konusu başlıkta geçen resim karar.
    await o.kos(D10, "19:10");
    await o.kos(D10, "23:10");
    const aksam = haberi(await o.sayfa(MAGAZA_DEPOSU), `olasi:${D10}:${magaza}`);
    expect(aksam.asama).toBe("olasilar");
    expect(aksam.olaylar.map((x) => [x.olay.rg.sira, x.eslesme.kesinlik, x.eslesme.satirlar.map((s) => s.tur), x.olay.bilinmeyenler.includes("metin")])).toEqual([
      [5, "olasi", ["konu"], true],
      [7, "olasi", ["dayanak"], false],
    ]);

    // Pazartesi: metni okunamamış karar, konusunu izlemeyen projede haftalık listeye yazılır; ret kararı ve haberi gitmiş kalemler yazılmaz.
    for (const [i, gun] of ["2026-12-11", "2026-12-12", "2026-12-13"].entries()) {
      o.kapi.sayi(gun, String(33102 + i));
      await o.kos(gun, "07:10");
    }
    o.kapi.sayi("2026-12-14", "33105");
    // Aynı gün değişiklik kanunun arşivdeki metnine de işlenmiş bulunur: yalnız mağazanın izlediği kanun.
    o.kapi.islenen.add("6698:7599");
    await o.kos("2026-12-14", "07:10");
    const son = await o.sayfa(MAGAZA_DEPOSU);
    const satir = (baslik: string, sira: number) => ({ gun: D10, baslik, resmi_link: `https://ornek.invalid/20261210-${sira}.htm` });
    expect(haberi(son, `okunamayan:2026-W51:${magaza}`)).toMatchObject({ asama: "okunamayanlar", kalemler: [satir(RESIM_ILGISIZ, 6)] });
    expect(program(FABRIKA_ADRESI).at(-1)).toMatchObject({ id: `okunamayan:2026-W51:${fabrika}`, data: { kalemler: [satir(RESIM_KONULU, 5), satir(RESIM_ILGISIZ, 6)] } });
    const islendi = haberi(son, `${id(1)}:islendi-kanun-6698`);
    expect(islendi).toMatchObject({ asama: "islendi", onceki: id(1) });
    expect(islendi.olaylar[0]!.olay.etkilenenler.map((e) => e.adres)).toEqual([KVKK]);
    expect(kimlikler(program(FABRIKA_ADRESI)).some((k) => k.includes("islendi"))).toBe(false);

    // İki kanal birebir aynı haberleri taşır, hiçbiri yinelenmez; imleçten sonrası boştur.
    expect(kimlikler(son.haberler.map((h) => h.haber)).sort()).toEqual([id(1), id(2), id(3), `${id(1)}:islendi-kanun-6698`, `olasi:${D10}:${magaza}`, `okunamayan:2026-W51:${magaza}`].sort());
    expect(kimlikler(program(MAGAZA_ADRESI)).sort()).toEqual(kimlikler(son.haberler.map((h) => h.haber)).sort());
    for (const m of program(MAGAZA_ADRESI)) expect(m.data).toEqual(haberi(son, m.id));
    expect(await o.sayfa(MAGAZA_DEPOSU, son.son)).toMatchObject({ haberler: [], son: son.son, dahasi: false });
    expect(son.durum.gazete).toMatchObject({ acik_gunler: [], bekleyen_kalem: 0, takip_calismiyor: false });

    // Günlüğe başlık, metin, adres ve proje adı sızmaz.
    for (const s of ["Sentetik", "Bazı Kanunlarda", "madde", "example.com", "ornek.invalid", "magaza", "fabrika"]) expect(gunluk.join("\n")).not.toContain(s);
  }));

test("metni alınamayan kanun başlığıyla hemen haber olur; metin okununca gelen haber onu sürdürür, metne işlenme yalnız sonuncuya bağlanır", () =>
  icinde(async (o) => {
    const { magaza } = await kur(o);
    const baslik = "7601 – 6698 Sayılı Kişisel Verilerin Korunması Kanununda Değişiklik Yapılmasına Dair Kanun";
    o.kapi.sayi(D10, "33101", [baslik]);
    await o.kos(D10, "07:10");
    const id = `rg:${D10}/0/1:${magaza}`;
    const [ilk] = (await o.sayfa(MAGAZA_DEPOSU)).haberler;
    expect(ilk!.haber).toMatchObject({ id: `${id}:metinsiz`, onceki: null, olaylar: [{ eslesme: { kesinlik: "kesin", satirlar: [{ takip: 0, tur: "madde_belirsiz" }] } }] });
    expect(ilk!.haber.olaylar[0]!.olay.bilinmeyenler).toContain("metin");

    o.kapi.metinler.set(baslik, metin(TORBA_METNI));
    o.kapi.sayi("2026-12-11", "33102");
    await o.kos("2026-12-11", "07:10");
    o.kapi.islenen.add("6698:7601");
    o.kapi.sayi("2026-12-12", "33103");
    await o.kos("2026-12-12", "07:10");

    const sayfa = await o.sayfa(MAGAZA_DEPOSU);
    expect(sayfa.haberler.map(({ haber }) => [haber.id, haber.onceki])).toEqual([
      [`${id}:metinsiz`, null],
      [id, `${id}:metinsiz`],
      [`${id}:islendi-kanun-6698`, id],
    ]);
    expect(kimlikler(o.gelen.filter((m) => m.url === MAGAZA_ADRESI))).toEqual(kimlikler(sayfa.haberler.map((h) => h.haber)));
  }));

test("nesne haberi yazarken düşerse hiçbir parça kalmaz; yeni nesne aynı haberi iki projeye de birer kez yollar", () =>
  icinde(async (o) => {
    const { magaza, fabrika } = await kur(o);
    o.kapi.sayi(D10, "33101", [TORBA]);
    o.kapi.metinler.set(TORBA, metin(TORBA_METNI));
    o.saat.now = an(D10, "07:10");
    await o.yeniden(true).kos(new Date(o.saat.now));
    expect((await o.sayfa(MAGAZA_DEPOSU)).haberler).toEqual([]);
    await o.kos(D10, "07:25");
    await o.kos(D10, "13:10");
    expect(kimlikler(o.gelen)).toEqual([`rg:${D10}/0/1:${magaza}`, `rg:${D10}/0/1:${fabrika}`]);
    expect(kimlikler((await o.sayfa(MAGAZA_DEPOSU)).haberler.map((h) => h.haber))).toEqual([`rg:${D10}/0/1:${magaza}`]);
  }));
