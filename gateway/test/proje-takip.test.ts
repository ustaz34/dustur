// Projeye kopyalanan GitHub işi ve betiği (`tools/proje-takip/`; tasarım 2026-12-27 proje aboneliği §7.1, §7.4, §8.1). Ağ yok: GitHub ile sunucu bellekte taklit edilir. Metinler uydurmadır.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { parse } from "yaml";

import { aboneligiDenetle, esles, type SunucuAboneligi } from "../kaplar/bildirim/src/esles";
import { type Eskiden, type Haber, haberKimligi, kesinHaberler, okunamayanlarHaberi, olasiHaber } from "../kaplar/bildirim/src/haber";
import type { Durum, EsitlemeSonucu, HaberSayfasi } from "../kaplar/bildirim/src/yuz";
import type { Etkilenen, Olay } from "../src/gazete/tipler";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DIZIN = join(KOK, "tools/proje-takip");
const betik = await import(new URL("../../tools/proje-takip/mevzuat-takip.mjs", import.meta.url).href);
const { aboneligiHazirla, basligaYaz, BASLIK_AZAMI, calistir, etkisizlestir, GOVDE_AZAMI, haberIsareti, kayitKur, KOSU_AZAMI } = betik;

const BOT = "github-actions[bot]";
const SUNUCU = "https://bildirim.example.com";
const PROJE = "p0123456789abcdef";
const GUN = "2027-01-14";
const GUN_MS = 86_400_000;
const BELGE = "kimlik-belgesi-gizli";
const JETON = "github-jetonu-gizli";

// --- haber ------------------------------------------------------------------------------------------------------------

const etkilenen = (e: Partial<Etkilenen> = {}): Etkilenen => ({ adres: "tr://kanun/6698", ad: null, maddeler: ["9"], islem: "degisti", butunuyle: false, iliski: "degisen", simdi: "Yeni metin.", ...e });
const olay = (sira = 1, o: Partial<Olay> = {}): Olay => ({
  id: `rg:${GUN}/0/${sira}`,
  tur: "kanun_degisikligi",
  rg: { gun: GUN, mukerrer: null, sira, baslik: "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun", resmi_link: `https://www.resmigazete.gov.tr/eskiler/2027/01/20270114-${sira}.htm` },
  degistiren: { tur: "kanun", no: "7601" },
  etkilenenler: [etkilenen()],
  yururluk: { gun: "2027-03-01", alinti: null },
  bilinmeyenler: [],
  ...o,
});
const ESKI: Eskiden = { metin: "Eski metin.", metin_gunu: "2026-12-15", son_degisiklik: null, bekleyen_degistiren: null };
const LISTE = {
  surum: 1,
  proje: "magaza",
  takip: [
    { adres: "tr://kanun/6698/m9", neden: "yurt dışı aktarım kuralı", yerler: ["src/eposta/gonder.ts"] },
    { adres: "tr://kanun/6563", neden: "ticari ileti", yerler: ["src/kampanya/"] },
    { adres: "tr://yonetmelik/20237", ad: "Mesafeli Sözleşmeler Yönetmeliği", yerler: ["src/siparis/iade.ts"] },
  ],
  konular: ["elektronik ticaret"],
  kurullar: ["Kişisel Verileri Koruma Kurulu"],
};
const sunucuya = (l: typeof LISTE): SunucuAboneligi => ({ surum: 1, proje: l.proje, takip: l.takip.map(({ adres, ad }) => ({ adres, ...(ad !== undefined && { ad }) })), konular: l.konular, kurullar: l.kurullar });
/** Sunucunun kuracağı haber: eşleştirme ve haber kodu gerçektir. */
const haberKur = (o: Olay, { eskiden = [], metinsiz_id, liste = LISTE }: { eskiden?: Eskiden[]; metinsiz_id?: string; liste?: typeof LISTE } = {}): Haber => {
  const eslesme = esles(o, sunucuya(liste))!;
  const g = { projeNo: PROJE, eslesenler: [{ olay: o, eslesme, eskiden, metinsiz_id }], abonelikten_once: false };
  return eslesme.kesinlik === "kesin" ? kesinHaberler(g)[0]! : olasiHaber({ ...g, kurulus_gunu: GUN })!;
};
const islendi = (onceki: Haber, eski = false): Haber => ({ ...onceki, id: haberKimligi[eski ? "eski" : "islendi"](onceki.id, "tr://kanun/6698"), asama: "islendi", onceki: onceki.id });

const baglam = (x: object = {}) => ({ takip: LISTE.takip, yerGizli: false, ...x });
const govdesi = (h: Haber, x: object = {}): string => kayitKur(h, baglam(x)).govde;
/** Bölücü görünmez karakter olmadan: okuyanın gördüğü. */
const gorunen = (s: string) => s.replaceAll("\u200b", "");

// --- taklit GitHub ve sunucu ------------------------------------------------------------------------------------------

type Yorum = { body: string; user: { login: string } };
type Kayit = { number: number; title: string; body: string; state: string; state_reason?: string; closed_at: string | null; labels: { name: string }[]; user: { login: string }; comments: number; pull_request?: object };
type Istek = { yontem: string; url: string; govde: unknown; basliklar: Record<string, string>; yonlendirme: string | undefined };

const durumKur = (d: { calismiyor?: boolean; uc?: Partial<Durum["teslimat"]["uclar"][number]> } = {}): Durum => ({
  proje: "magaza",
  gazete: { son_okuma: "2027-01-14T04:10:00.000Z", son_tam_gun: "2027-01-13", acik_gunler: d.calismiyor ? ["2027-01-15"] : [], bekleyen_kalem: 0, okunamayan: 0, defter_baslangici: "2026-12-01", takip_calismiyor: d.calismiyor ?? false },
  abonelik: { satir: 3, guncelleme: "2027-01-01T04:43:00.000Z", kaynak: "github" },
  github: { depo_no: "1", dal: "main", son_ugrama: null, sessiz: false },
  teslimat: {
    bugun_yollanan: 0,
    gunluk_tavan: 200,
    tavan_doldu: false,
    bugun_sinama: 0,
    sinama_tavani: 50,
    sinama_tavani_doldu: false,
    ic_hata: null,
    uclar: d.uc === undefined ? [] : [{ uc: "uc_0123abcd", url: "https://program.example.com/gizli/yol", durum: "acik", bekleyen: 0, dogrulama_bekleyen: 0, teslim_edilemeyen: 0, sonraki_deneme: null, son_teslim: null, son_neden: null, ...d.uc }],
  },
});
const esitleme = (e: Partial<EsitlemeSonucu> = {}): EsitlemeSonucu => ({ eklenen: [], cikan: [], adi_bulunamayan: [], uyarilar: [], tarama_baslangici: null, ...e });

class Dunya {
  kayitlar: Kayit[] = [];
  yorumlar = new Map<number, Yorum[]>();
  istekler: Istek[] = [];
  beklemeler: number[] = [];
  cikti: string[] = [];
  haberler: Haber[] = [];
  durum = durumKur();
  put: { kod: number; veri: unknown } = { kod: 200, veri: esitleme() };
  sayfaBoyu = 100;
  simdi = Date.parse("2027-01-14T04:43:00Z");
  /** İsteği karşılamadan önce bakılır: dönen yanıt ya da fırlatılan hata geçerlidir. */
  araya: ((i: Istek) => Response | undefined) | undefined;

  ac(k: Partial<Kayit>): Kayit {
    const yeni: Kayit = { number: this.kayitlar.length + 1, title: "", body: "", state: "open", closed_at: null, labels: [{ name: "mevzuat" }], user: { login: BOT }, comments: 0, ...k };
    this.kayitlar.push(yeni);
    return yeni;
  }
  yorumla(no: number, body: string, login = BOT) {
    this.yorumlar.set(no, [...(this.yorumlar.get(no) ?? []), { body, user: { login } }]);
    this.kayitlar.find((k) => k.number === no)!.comments++;
  }

  getir = async (url: string, secenek: RequestInit = {}): Promise<Response> => {
    const istek: Istek = { yontem: secenek.method ?? "GET", url, govde: secenek.body === undefined ? undefined : JSON.parse(secenek.body as string), basliklar: secenek.headers as Record<string, string>, yonlendirme: secenek.redirect };
    this.istekler.push(istek);
    const araya = this.araya?.(istek);
    if (araya !== undefined) return araya;
    const u = new URL(url);
    if (u.host === "kimlik.example.com") return Response.json({ value: BELGE });
    if (u.origin === SUNUCU) return this.sunucu(istek, u);
    if (u.host === "api.github.com") return this.github(istek, u);
    throw new Error("beklenmeyen istek");
  };

  sunucu(i: Istek, u: URL): Response {
    if (i.basliklar.authorization !== `Bearer ${BELGE}`) return Response.json({ hata: "kimlik" }, { status: 401 });
    if (i.yontem === "PUT" && u.pathname === "/v1/abonelik") return Response.json(this.put.veri, { status: this.put.kod });
    if (i.yontem !== "GET" || u.pathname !== "/v1/haberler") return Response.json({ hata: "yol_yok" }, { status: 404 });
    const sonra = Number(u.searchParams.get("sonra"));
    const sayfa = this.haberler.map((haber, n) => ({ sira: (n + 1) * 10, haber })).filter((h) => h.sira > sonra);
    const kesit = sayfa.slice(0, this.sayfaBoyu);
    return Response.json({ haberler: kesit, son: kesit.at(-1)?.sira ?? sonra, dahasi: sayfa.length > kesit.length, durum: this.durum } satisfies HaberSayfasi);
  }

  github(i: Istek, u: URL): Response {
    const e = /^\/repos\/sahip\/depo\/issues(?:\/(\d+)(\/comments)?)?$/.exec(u.pathname);
    if (e === null || i.basliklar.authorization !== `Bearer ${JETON}`) return Response.json({}, { status: 404 });
    const no = Number(e[1]);
    const sayfala = (l: unknown[]) => {
      const [boy, s] = [Number(u.searchParams.get("per_page")), Number(u.searchParams.get("page"))];
      return Response.json(l.slice((s - 1) * boy, s * boy));
    };
    if (i.yontem === "GET" && e[2] !== undefined) return sayfala(this.yorumlar.get(no) ?? []);
    if (i.yontem === "GET") {
      expect(u.searchParams.get("labels")).toBe("mevzuat");
      expect(u.searchParams.get("state")).toBe("all");
      return sayfala(this.kayitlar.filter((k) => k.labels.some((l) => l.name === "mevzuat")));
    }
    const g = i.govde as { title: string; body: string; labels: string[]; state?: string };
    if (i.yontem === "POST" && e[2] !== undefined) return this.yorumla(no, g.body), Response.json({}, { status: 201 });
    if (i.yontem === "POST") return Response.json(this.ac({ title: g.title, body: g.body, labels: g.labels.map((name) => ({ name })) }), { status: 201 });
    Object.assign(this.kayitlar.find((k) => k.number === no)!, g, g.state === "closed" ? { closed_at: new Date(this.simdi).toISOString() } : {});
    return Response.json({});
  }

  kos(ek: Record<string, string | undefined> = {}): Promise<number> {
    this.istekler = [];
    this.beklemeler = [];
    this.cikti = [];
    return calistir({
      ortam: {
        GITHUB_TOKEN: JETON,
        GITHUB_REPOSITORY: "sahip/depo",
        GITHUB_EVENT_NAME: "schedule",
        ACTIONS_ID_TOKEN_REQUEST_URL: "https://kimlik.example.com/al?api-version=2",
        ACTIONS_ID_TOKEN_REQUEST_TOKEN: "istek-jetonu-gizli",
        BILDIRIM_ADRESI: `${SUNUCU}/`,
        DEPO_OZEL: "true",
        ...ek,
      },
      kok: proje,
      getir: this.getir,
      bekle: async (ms: number) => void this.beklemeler.push(ms),
      yaz: (s: string) => void this.cikti.push(s),
      simdi: () => this.simdi,
    });
  }
  acik = (soz: string) => this.kayitlar.filter((k) => k.state === "open" && k.title.includes(soz));
  yazmalar = () => this.istekler.filter((i) => i.url.includes("api.github.com") && i.yontem !== "GET");
}

let proje: string;
let d: Dunya;
const listeYaz = (icerik: unknown, ad = "abonelik.json") => writeFileSync(join(proje, "docs/hukuk", ad), typeof icerik === "string" || icerik instanceof Uint8Array ? icerik : JSON.stringify(icerik));
beforeEach(() => {
  proje = mkdtempSync(join(tmpdir(), "proje-takip-"));
  mkdirSync(join(proje, "docs/hukuk"), { recursive: true });
  listeYaz(LISTE);
  d = new Dunya();
});
afterEach(() => rmSync(proje, { recursive: true, force: true }));

// --- sınamalar --------------------------------------------------------------------------------------------------------

describe("iş dosyası", () => {
  const metin = readFileSync(join(DIZIN, "mevzuat-takip.yml"), "utf-8");
  const is = parse(metin);
  const adimlar = is.jobs.takip.steps;

  test("günde dört kez ve elle; en az izin; tek koşu; on dakika", () => {
    expect(is.on).toEqual({ schedule: [{ cron: "43 4,10,16,20 * * *" }], workflow_dispatch: null });
    expect(is.permissions).toEqual({ contents: "read", issues: "write", "id-token": "write" });
    expect(is.concurrency).toEqual({ group: "mevzuat-takip", "cancel-in-progress": false });
    expect(Object.keys(is.jobs)).toEqual(["takip"]);
    expect(is.jobs.takip.permissions).toBeUndefined();
    expect(is.jobs.takip["timeout-minutes"]).toBe(10);
  });

  test("tek aksiyon checkout'tur; deponun kendi işindeki özetle sabittir, jeton diskte kalmaz", () => {
    const kullanilan = adimlar.flatMap((a: { uses?: string }) => a.uses ?? []);
    expect(kullanilan).toHaveLength(1);
    expect(kullanilan[0]).toMatch(/^actions\/checkout@[0-9a-f]{40}$/);
    expect(readFileSync(join(KOK, ".github/workflows/ci.yml"), "utf-8")).toContain(kullanilan[0]);
    expect(adimlar[0].with).toEqual({ "persist-credentials": false });
  });

  test("adres depo değişkeninden gelir; sır yok", () => {
    expect(adimlar[1].env).toEqual({ GITHUB_TOKEN: "${{ github.token }}", BILDIRIM_ADRESI: "${{ vars.BILDIRIM_ADRESI }}", DEPO_OZEL: "${{ github.event.repository.private }}" });
    expect(adimlar[1].run).toBe("node .github/scripts/mevzuat-takip.mjs");
    expect(metin).not.toMatch(/secrets\./);
  });

  test("betik ve Node alıcısı yalnız Node'un kendi modüllerini kullanır", () => {
    for (const yol of ["bagla.mjs", "mevzuat-takip.mjs", "alici/node.mjs"]) {
      const kaynak = readFileSync(join(DIZIN, yol), "utf-8");
      expect([...kaynak.matchAll(/^import .* from "([^"]+)"/gm)].map((e) => e[1]).filter((m) => !m!.startsWith("node:"))).toEqual([]);
      expect(kaynak).not.toMatch(/\bimport\(|\brequire\(/);
    }
  });
});

describe("listeyi yollama", () => {
  test("yalnız adres, ad, konu ve kurul gider; yerler, neden ve tanınmayan alan hiçbir istekte yoktur", async () => {
    listeYaz({ ...LISTE, notlar: "gizli-not", takip: [{ ...LISTE.takip[0], aciklama: "gizli-aciklama" }, ...LISTE.takip.slice(1)] });
    d.haberler = [haberKur(olay())];
    expect(await d.kos()).toBe(0);
    const put = d.istekler.find((i) => i.yontem === "PUT")!;
    expect(put.url).toBe(`${SUNUCU}/v1/abonelik`);
    expect(put.govde).toEqual(sunucuya(LISTE));
    const sunucuyaGiden = JSON.stringify(d.istekler.filter((i) => !i.url.includes("api.github.com")));
    for (const gizli of ["src/", "yerler", "neden", "yurt dışı", "gizli-not", "gizli-aciklama"]) expect(sunucuyaGiden).not.toContain(gizli);
    expect(d.cikti.join("\n")).toContain("notlar, takip[0].aciklama");
    // Yer yalnız projenin kendi kaydına yazılır.
    expect(d.kayitlar[0]!.body).toContain("`src/eposta/gonder.ts`");
  });

  test("değişmeyen liste de her koşuda yollanır", async () => {
    await d.kos();
    await d.kos();
    expect(d.istekler.filter((i) => i.yontem === "PUT")).toHaveLength(1);
    expect(d.kayitlar).toEqual([]);
  });

  test("kimlik belgesi sunucunun kökeni için alınır; belge ve jetonlar çıktıya ve kayda yazılmaz, yönlendirme izlenmez", async () => {
    d.haberler = [haberKur(olay())];
    await d.kos({ BILDIRIM_ADRESI: `${SUNUCU}/bir/yol/` });
    const [belge, ...fazla] = d.istekler.filter((i) => i.url.includes("kimlik.example.com"));
    expect(fazla).toEqual([]);
    expect(new URL(belge!.url).searchParams.get("audience")).toBe(SUNUCU);
    expect(new URL(belge!.url).searchParams.get("api-version")).toBe("2");
    expect(d.istekler.find((i) => i.yontem === "PUT")!.url).toBe(`${SUNUCU}/v1/abonelik`);
    expect(d.istekler.every((i) => i.yonlendirme === "error")).toBe(true);
    // Jeton sunucuya, belge GitHub API'sine gitmez.
    expect(JSON.stringify(d.istekler.filter((i) => i.url.startsWith(SUNUCU)))).not.toContain(JETON);
    expect(JSON.stringify(d.istekler.filter((i) => i.url.includes("api.github.com")))).not.toContain(BELGE);
    expect(d.cikti.join("\n") + JSON.stringify(d.kayitlar)).not.toMatch(/gizli/);
  });

  test("eklenen ve çıkan: tek satır özet çıktıya; çıkan varsa ayrıca kayda", async () => {
    d.put.veri = esitleme({ eklenen: ["tr://kanun/6563"] });
    await d.kos();
    expect(d.cikti.filter((s) => s.startsWith("Liste yenilendi"))).toEqual(["Liste yenilendi: 1 satır eklendi, 0 satır çıktı."]);
    expect(d.kayitlar).toEqual([]);
    d.put.veri = esitleme({ cikan: ["tr://kanun/5651", "konu: çerez"] });
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.title).toBe("Mevzuat takibi: listeden 2 satır çıktı");
    expect(d.kayitlar[0]!.body).toContain("`tr://kanun/5651`");
  });

  test("çıkan satırların kaydı yeniden denenir; olmazsa satırlar çıktıda kalır, öbür yazmalar sürer", async () => {
    d.put.veri = esitleme({ cikan: ["tr://kanun/5651"] });
    d.haberler = [haberKur(olay())];
    let n = 0;
    d.araya = (i) => (i.yontem === "POST" && JSON.stringify(i.govde).includes("satır çıktı") && n++ < 3 ? new Response("", { status: 502 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.kayitlar.map((k) => k.title)).toEqual(["6698 m.9 değişti"]);
    expect(d.cikti.join("\n")).toMatch(/tr:\/\/kanun\/5651.*yeniden bildirilmeyecek/);
    n = 1;
    expect(await d.kos()).toBe(0);
    expect(d.acik("satır çıktı")).toHaveLength(1);
  });

  test("çıkan satırların kaydı yanıtı kaybolsa da bir kez açılır; 429'da yeniden denenir", async () => {
    d.put.veri = esitleme({ cikan: ["tr://kanun/5651"] });
    const satirMi = (i: Istek) => i.yontem === "POST" && JSON.stringify(i.govde).includes("satır çıktı");
    d.araya = (i) => {
      if (!satirMi(i)) return undefined;
      const g = i.govde as { title: string; body: string };
      d.ac({ title: g.title, body: g.body });
      return new Response("", { status: 502 });
    };
    expect(await d.kos()).toBe(0);
    expect(d.acik("satır çıktı")).toHaveLength(1);
    // Aynı satır sonra yeniden çıkarsa eski kayıt yenisinin yerini tutmaz.
    let n = 0;
    d.araya = (i) => (satirMi(i) && n++ < 2 ? new Response("", { status: n === 1 ? 502 : 429 }) : undefined);
    expect(await d.kos()).toBe(0);
    expect(d.acik("satır çıktı")).toHaveLength(2);
    expect(n).toBe(3);
  });

  test("adı bulunamayan satır izlenmiyordur: uyarı kaydı açılır, düzelince kapanır", async () => {
    d.put.veri = esitleme({ adi_bulunamayan: ["tr://teblig/40000"] });
    await d.kos();
    await d.kos();
    expect(d.acik("izlenmiyor")).toHaveLength(1);
    expect(d.kayitlar[0]!.body).toContain("tr://teblig/40000");
    d.put.veri = esitleme();
    await d.kos();
    expect(d.acik("izlenmiyor")).toEqual([]);
  });

  const bozuk: [string, unknown, string][] = [
    ["yok", null, "bulunamadı"],
    ["boş", "", "boş"],
    ["bozuk JSON", '{ "surum": 1, ', "JSON olarak okunamadı"],
    ["UTF-8 değil", Buffer.from([0x7b, 0x22, 0xfe, 0x22, 0x7d]), "UTF-8 değil"],
    ["şemaya uymuyor", { ...LISTE, takip: [{ adres: "6698 m.9" }] }, "adres tanınmadı"],
    ["izlenecek satır yok", { surum: 1, proje: "magaza", takip: [], konular: [], kurullar: [] }, "liste boş"],
  ];
  test.each(bozuk)("okunamayan liste (%s): kayıt açılır, sunucuya liste gitmez, haberler yine alınır, çıkış 1", async (_ad, icerik, neden) => {
    if (icerik === null) rmSync(join(proje, "docs/hukuk/abonelik.json"));
    else listeYaz(icerik);
    d.haberler = [haberKur(olay())];
    expect(await d.kos()).toBe(1);
    expect(d.istekler.some((i) => i.yontem === "PUT")).toBe(false);
    const [uyari] = d.acik("Mevzuat takibi: liste okunamadı");
    expect(uyari!.body).toContain(neden);
    expect(uyari!.body).toContain("elindeki **eski** listeyle");
    const haber = d.acik("6698 m.9 değişti")[0]!;
    expect(haber.body).toContain("abonelik listesi okunamadığı için yazılamadı");
    // Sürerken yenisi açılmaz; düzelince kapanır.
    expect(await d.kos()).toBe(1);
    expect(d.kayitlar).toHaveLength(2);
    listeYaz(LISTE);
    expect(await d.kos()).toBe(0);
    expect(uyari!.state).toBe("closed");
    expect(d.yorumlar.get(uyari!.number)![0]!.body).toContain("Düzeldi");
  });

  test("sunucu 400 dönerse hataları kayda yazılır; neden değişince aynı kayıt güncellenir", async () => {
    d.put = { kod: 400, veri: { hata: "abonelik_gecersiz", hatalar: [{ satir: "konular[0]", neden: "konu en az iki sözcük olmalı @biri" }] } };
    expect(await d.kos()).toBe(1);
    const [uyari] = d.acik("liste okunamadı");
    expect(uyari!.body).toContain("`konular[0]`: konu en az iki sözcük olmalı");
    expect(uyari!.body).not.toContain("@biri");
    listeYaz("{");
    expect(await d.kos()).toBe(1);
    expect(d.acik("liste okunamadı")).toHaveLength(1);
    expect(uyari!.body).toContain("JSON olarak okunamadı");
    expect(d.yorumlar.size).toBe(0);
  });

  test("sunucuda hiç liste yoksa «eski listeyle sürüyor» denmez; sunucuya ulaşılamadıysa bilinmediği söylenir", async () => {
    listeYaz("{");
    d.durum.abonelik = { satir: 0, guncelleme: null, kaynak: null };
    await d.kos();
    expect(d.acik("liste okunamadı")[0]!.body).toContain("şu an **hiçbir düzenleme izlenmiyor**");
    expect(d.acik("liste okunamadı")[0]!.body).not.toContain("eski");
    d.araya = (i) => (i.url.startsWith(SUNUCU) ? new Response("", { status: 500 }) : undefined);
    await d.kos();
    expect(d.acik("liste okunamadı")[0]!.body).toContain("daha önce yollanmış bir liste varsa");
  });

  test("413: liste sunucuya büyük geldiyse bu da liste sorunudur", async () => {
    d.put = { kod: 413, veri: { hata: "govde" } };
    expect(await d.kos()).toBe(1);
    expect(d.acik("liste okunamadı")[0]!.body).toContain("çok büyük");
    expect(d.acik("sunucuya ulaşılamadı")).toEqual([]);
  });

  test("403: zamanlanmış koşuda uyarı açılır, elle başka daldan koşulduysa yalnız söylenir", async () => {
    d.put = { kod: 403, veri: { hata: "dal" } };
    expect(await d.kos({ GITHUB_EVENT_NAME: "workflow_dispatch" })).toBe(1);
    expect(d.kayitlar).toEqual([]);
    expect(d.cikti.join("\n")).toContain("yalnız ana daldan yenilenir");
    expect(await d.kos()).toBe(1);
    expect(d.acik("liste okunamadı")[0]!.body).toContain("`depo_ekle`");
  });

  test("betiğin denetimi şemayla aynı belgeleri kabul eder", () => {
    const sema = JSON.parse(readFileSync(join(KOK, "contract/schemas/proje-aboneligi.schema.json"), "utf-8"));
    const kabul = new Ajv2020({ strict: true, unicodeRegExp: true }).compile(sema);
    const t = (...takip: unknown[]) => ({ ...sunucuya(LISTE), takip });
    const belgeler: unknown[] = [
      sunucuya(LISTE), [], null, 5, {}, { ...sunucuya(LISTE), surum: 2 }, { ...sunucuya(LISTE), proje: " " }, { ...sunucuya(LISTE), proje: "a".repeat(101) },
      { surum: 1, proje: "x", takip: [], konular: [] }, { surum: 1, proje: "x", takip: [], konular: ["kişisel veri"], kurullar: [] }, { ...sunucuya(LISTE), konular: [""] }, { ...sunucuya(LISTE), kurullar: "KVKK" },
      { ...sunucuya(LISTE), konular: Array(51).fill("kişisel veri") }, t(null), t({}), t({ ad: "X Yönetmeliği" }), t({ adres: "tr://yonetmelik/5" }), t({ adres: "tr://yonetmelik/5", ad: " " }), t({ adres: null, ad: "X" }),
      t({ adres: "tr://kanun/6698/gecici-m1" }), t({ adres: "tr://kanun/6698/m9/f2/b-a-1" }), t({ adres: "tr://yonetmelik/5/m1/f2", ad: "X" }), t({ adres: "tr://mulga/5" }), t({ adres: "tr://kanun/6698/m6-a" }), t({ ad: "a".repeat(701) }),
      t(...Array(501).fill({ adres: "tr://kanun/6698" })),
    ];
    for (const b of belgeler) expect([b, aboneligiHazirla(JSON.stringify(b)).yollanan !== null]).toEqual([b, kabul(b)]);
    const { yollanan } = aboneligiHazirla(JSON.stringify(LISTE));
    expect(aboneligiDenetle(yollanan).hatalar).toEqual([]);
  });
});

describe("haberi alma", () => {
  test("bütün sayfalar baştan okunur; aynı haber ikinci koşuda yeni kayıt açmaz", async () => {
    d.sayfaBoyu = 2;
    d.haberler = [1, 2, 3, 4, 5].map((s) => haberKur(olay(s)));
    expect(await d.kos()).toBe(0);
    expect(d.istekler.filter((i) => i.url.includes("/v1/haberler")).map((i) => new URL(i.url).search)).toEqual(["?sonra=0", "?sonra=20", "?sonra=40"]);
    expect(d.kayitlar).toHaveLength(5);
    expect(d.kayitlar[0]!.body.split("\n")[0]).toBe(`<!-- mevzuat-haberi:${d.haberler[0]!.id} -->`);
    d.kayitlar[1]!.state = "closed";
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar).toHaveLength(5);
    expect(d.yazmalar()).toEqual([]);
  });

  test("işaret yalnız işin kendi kaydında ve ilk satırda sayılır", async () => {
    const haber = haberKur(olay());
    d.ac({ body: haberIsareti(haber.id), user: { login: "biri" } });
    d.ac({ body: haberIsareti(haber.id), pull_request: {} });
    d.ac({ body: `Alıntı\n${haberIsareti(haber.id)}` });
    d.haberler = [haber];
    await d.kos();
    expect(d.kayitlar).toHaveLength(4);
    await d.kos();
    expect(d.kayitlar).toHaveLength(4);
  });

  test("kayıt listesi sayfa sayfa okunur: işaret ikinci sayfadaysa da bulunur", async () => {
    const haber = haberKur(olay());
    for (let i = 0; i < 100; i++) d.ac({ body: "başka" });
    d.ac({ body: haberIsareti(haber.id), state: "closed" });
    d.haberler = [haber];
    await d.kos();
    expect(d.yazmalar()).toEqual([]);
  });

  test.each([502, 403])("kayıt listesi yarıda kesilirse (%i) hiç kayıt açılmaz, çıkış 1", async (status) => {
    for (let i = 0; i < 100; i++) d.ac({ body: "başka" });
    listeYaz("{");
    d.haberler = [haberKur(olay())];
    d.araya = (i) => (i.url.includes("page=2") ? Response.json({ message: "x" }, { status }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.yazmalar()).toEqual([]);
    expect(d.kayitlar).toHaveLength(100);
    expect(d.cikti.join("\n")).toContain("hiç kayıt açılmadı");
  });

  test("bir koşuda en çok 20 kayıt; kalanı söylenir ve sonraki koşuda açılır, devamı da ayrı kayıt olmaz", async () => {
    const haberler = Array.from({ length: 23 }, (_, i) => haberKur(olay(i + 1)));
    d.haberler = [...haberler, islendi(haberler[22]!)];
    expect(await d.kos()).toBe(0);
    expect(KOSU_AZAMI).toBe(20);
    expect(d.kayitlar).toHaveLength(20);
    expect(d.cikti.join("\n")).toContain("4 haber sonraki koşuya kaldı");
    await d.kos();
    expect(d.kayitlar).toHaveLength(23);
    expect(d.yorumlar.get(23)).toHaveLength(1);
    expect(d.cikti.join("\n")).not.toContain("sonraki koşuya");
  });

  test("işlendi haberi ilk kaydın altına bir kez yorum olur; başkasının yorumundaki işaret sayılmaz", async () => {
    const ilk = haberKur(olay());
    d.haberler = [ilk];
    await d.kos();
    d.haberler.push(islendi(ilk, true), islendi(ilk));
    d.yorumla(1, haberIsareti(d.haberler[1]!.id), "biri");
    await d.kos();
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    const yorumlar = d.yorumlar.get(1)!.filter((y) => y.user.login === BOT).map((y) => y.body);
    expect(yorumlar).toHaveLength(2);
    expect(yorumlar[0]).toContain("kaynak hâlâ eski metni veriyor");
    expect(yorumlar[1]).toContain("birleştirilmiş metnine işlendi");
  });

  test("önceki kaydı bulunamayan işlendi haberi kendi kaydını açar", async () => {
    d.haberler = [islendi(haberKur(olay()))];
    await d.kos();
    expect(d.kayitlar[0]!.title).toBe("6698: değişiklik metne işlendi");
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
  });

  test("metni sonradan okunan haber önceki kayda yorum olur; onun işlendi haberi de aynı kayda gider", async () => {
    const metinsiz = haberKur(olay(1, { bilinmeyenler: ["metin", "yururluk"], etkilenenler: [etkilenen({ maddeler: null, simdi: null })], yururluk: { gun: null, alinti: null } }));
    d.haberler = [metinsiz];
    await d.kos();
    expect(d.kayitlar[0]!.title).toContain("(metni okunamadı)");
    const okunan = haberKur(olay(), { metinsiz_id: metinsiz.id });
    expect(okunan.onceki).toBe(metinsiz.id);
    d.haberler.push(okunan);
    await d.kos();
    d.haberler.push(islendi(okunan));
    await d.kos();
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.yorumlar.get(1)!.map((y) => y.body.split("\n")[0])).toEqual([haberIsareti(okunan.id), haberIsareti(d.haberler[2]!.id)]);
    expect(d.yorumlar.get(1)![0]!.body).toContain("6698 m.9 değişti");
    expect(d.kayitlar[0]!.title).toBe("6698 m.9 değişti");
  });

  test("metinsiz kayıt kapatılmışsa asıl haberle yeniden açılır; işlendi haberi kapalı kaydı açmaz", async () => {
    const metinsiz = haberKur(olay(1, { bilinmeyenler: ["metin", "yururluk"], etkilenenler: [etkilenen({ maddeler: null, simdi: null })], yururluk: { gun: null, alinti: null } }));
    d.haberler = [metinsiz];
    await d.kos();
    d.kayitlar[0]!.state = "closed";
    const okunan = haberKur(olay(), { metinsiz_id: metinsiz.id });
    d.haberler.push(okunan);
    await d.kos();
    expect(d.kayitlar[0]!.state).toBe("open");
    d.kayitlar[0]!.state = "closed";
    d.haberler.push(islendi(okunan));
    await d.kos();
    expect(d.yorumlar.get(1)).toHaveLength(2);
    expect(d.kayitlar[0]!.state).toBe("closed");
  });

  test("metinsiz kaydın güncellemesi düşerse yorum da yazılmaz; sonraki koşuda ikisi birden yazılır", async () => {
    const metinsiz = haberKur(olay(1, { bilinmeyenler: ["metin", "yururluk"], etkilenenler: [etkilenen({ maddeler: null, simdi: null })], yururluk: { gun: null, alinti: null } }));
    d.haberler = [metinsiz];
    await d.kos();
    d.kayitlar[0]!.state = "closed";
    d.haberler.push(haberKur(olay(), { metinsiz_id: metinsiz.id }));
    d.araya = (i) => (i.yontem === "PATCH" ? new Response("", { status: 502 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.yorumlar.size).toBe(0);
    d.araya = undefined;
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar).toMatchObject([{ state: "open", title: "6698 m.9 değişti" }]);
    expect(d.yorumlar.get(1)).toHaveLength(1);
  });

  test("deneme haberi «deneme» etiketiyle açılır", async () => {
    d.haberler = [{ id: haberKimligi.deneme("a1", PROJE), asama: "deneme", onceki: null, abonelikten_once: false, olaylar: [] }];
    await d.kos();
    expect(d.kayitlar[0]!.labels.map((l) => l.name)).toEqual(["mevzuat", "deneme"]);
    expect(d.kayitlar[0]!.title).toMatch(/^Deneme/);
    expect(d.kayitlar[0]!.body).toContain("Bu bir denemedir");
  });

  test("kayıt açılırken GitHub hata verirse çıkış 1; yanıtı kaybolan istek aynı koşuda yinelenmez", async () => {
    d.haberler = [haberKur(olay(1)), haberKur(olay(2))];
    d.araya = (i) => {
      if (i.yontem === "POST") throw new TypeError("fetch failed");
      return undefined;
    };
    expect(await d.kos()).toBe(1);
    expect(d.yazmalar()).toHaveLength(2);
    d.araya = undefined;
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar).toHaveLength(2);
  });

  const reddet = (yol: RegExp, status: number) => (i: Istek) => (i.yontem !== "GET" && yol.test(i.url) ? Response.json({}, { status }) : undefined);

  test.each([403, 404, 410])("altına yorum yazılamayan kaydın (%i) haberi ayrı kayıt olur, sonrakiler sürer, yinelenmez", async (status) => {
    const ilk = haberKur(olay());
    d.haberler = [ilk];
    await d.kos();
    d.haberler.push(islendi(ilk), haberKur(olay(2)));
    d.araya = reddet(/issues\/1\/comments/, status);
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar.map((k) => k.title)).toEqual(["6698 m.9 değişti", "6698: değişiklik metne işlendi", "6698 m.9 değişti"]);
    expect(d.kayitlar[1]!.body).toContain("Bu haber #1 kaydının devamıdır");
    expect(await d.kos()).toBe(0);
    expect(d.yazmalar()).toEqual([]);
  });

  test("bir haber yazılamazsa öbürleri yazılır, çıkış 1; yazılamayan sonraki koşuda yazılır, devamı ayrı kayıt olmaz", async () => {
    const ilk = haberKur(olay(1));
    d.haberler = [ilk, islendi(ilk), haberKur(olay(2)), haberKur(olay(3))];
    let n = 0;
    d.araya = (i) => (i.yontem === "POST" && n++ === 0 ? new Response("", { status: 502 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.kayitlar).toHaveLength(2);
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar).toHaveLength(3);
    expect(d.yorumlar.get(3)).toHaveLength(1);
  });

  test("yorum listesi 403 dönerse haber ikinci kez yazılmaz: sonraki koşuda bakılır", async () => {
    const ilk = haberKur(olay());
    d.haberler = [ilk, islendi(ilk)];
    await d.kos();
    d.haberler.push(haberKur(olay(2)));
    d.araya = (i) => (i.yontem === "GET" && i.url.includes("/issues/1/comments") ? Response.json({}, { status: 403 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.kayitlar.map((k) => k.title)).toEqual(["6698 m.9 değişti", "6698 m.9 değişti"]);
    d.araya = undefined;
    expect(await d.kos()).toBe(0);
    expect(d.yazmalar()).toEqual([]);
  });

  test("ayrıntısı kabul edilmeyen haber (422) aynı koşuda yalın kayıtla yazılır; iş kırmızı kalmaz", async () => {
    const h = haberKur(olay(1, { rg: { ...olay().rg, baslik: "Uydurma @biri Kanunu" }, etkilenenler: [etkilenen({ ad: "Uydurma @biri" })] }));
    d.haberler = [h, haberKur(olay(2))];
    d.araya = (i) => (i.yontem === "POST" && (i.govde as { body: string }).body.includes("@\u200bbiri") && (i.govde as { body: string }).body.includes("Şimdi") ? Response.json({}, { status: 422 }) : undefined);
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar).toHaveLength(2);
    const { title, body, labels } = d.kayitlar[0]!;
    expect(title).toBe("Mevzuat haberi: Resmî Gazete 14 Ocak 2027");
    expect(body.split("\n")[0]).toBe(haberIsareti(h.id));
    expect(body).toContain("**6698 m.9 değişti**");
    expect(body).toContain("- 14 Ocak 2027: [resmî metin](https://www.resmigazete.gov.tr/");
    expect(labels).toEqual([{ name: "mevzuat" }]);
    expect(d.cikti.join("\n")).toContain(h.id);
    expect(await d.kos()).toBe(0);
    expect(d.yazmalar()).toEqual([]);
  });

  test("yalın kaydı da kabul edilmeyen haber kimliği ve başlığıyla söylenir, arkasındaki yirmi haberi durdurmaz", async () => {
    d.haberler = Array.from({ length: 20 }, (_, i) => haberKur(olay(i + 1)));
    d.araya = (i) => (i.yontem === "POST" && (i.govde as { body: string }).body.includes("/0/1:") ? Response.json({}, { status: 422 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.kayitlar).toHaveLength(19);
    expect(d.yazmalar()).toHaveLength(21);
    expect(d.cikti.join("\n")).toContain(`«6698 m.9 değişti» haberi (${d.haberler[0]!.id})`);
  });

  test("GitHub hiç yazdırmıyorsa üç denemede durulur", async () => {
    d.haberler = Array.from({ length: 10 }, (_, i) => haberKur(olay(i + 1)));
    d.araya = (i) => (i.url.includes("api.github.com") && i.yontem !== "GET" ? Response.json({}, { status: 403 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.yazmalar()).toHaveLength(3);
    expect(d.cikti.join("\n")).toContain("kalan haberler sonraki koşuda denenecek");
  });

  test("etiketi konamayan kayıt sonraki koşuda bulunamazdı: iş durur", async () => {
    d.haberler = [haberKur(olay(1)), haberKur(olay(2))];
    d.araya = (i) => (i.yontem === "POST" ? Response.json({ ...d.ac({ labels: [] }) }, { status: 201 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.kayitlar).toHaveLength(1);
    expect(d.cikti.join("\n")).toContain("etiketi konamadı");
  });

  test("biçimi okunamayan haber de düşmez", async () => {
    d.haberler = [{ id: "rg:x:p", asama: "yayimlandi", onceki: null, abonelikten_once: false, olaylar: [{ olay: null }] } as unknown as Haber];
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar[0]!.title).toContain("biçimi okunamadı");
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
  });
});

describe("kayıt metni", () => {
  test("başlık, künye, eski ve yeni metin, yürürlük, yer", () => {
    const o = olay(1, { etkilenenler: [etkilenen({ simdi: "Aktarım izne bağlıdır." })] });
    const { baslik, govde } = kayitKur(haberKur(o, { eskiden: [{ ...ESKI, metin: "Aktarım yasaktır.", bekleyen_degistiren: "7599" }] }), baglam());
    expect(baslik).toBe("6698 m.9 değişti");
    expect(govde).toContain("Resmî Gazete 14 Ocak 2027, 1. sıra · 7601 sayılı Kanun · [resmî metin](https://www.resmigazete.gov.tr/eskiler/2027/01/20270114-1.htm)");
    expect(govde).toMatch(/\*\*Eskiden\*\* \(metnin günü: 15 Aralık 2026; [^)]*7599 sayılı değişiklikten öncedir\):\n> Aktarım yasaktır\./);
    expect(govde).toContain("**Şimdi**:\n> Aktarım izne bağlıdır.");
    expect(govde).toContain("**Yürürlük:** 1 Mart 2027");
    expect(govde).toContain("**Programında değdiği yer:** `src/eposta/gonder.ts` (neden: yurt dışı aktarım kuralı)");
    expect(govde).not.toContain("src/kampanya");
  });

  test("eski metin yoksa bu haberde olmadığı söylenir, arşivde olmadığı ileri sürülmez; yürürlük günü ve hükmü birlikte yazılır", () => {
    const govde = govdesi(haberKur(olay(1, { yururluk: { gun: "2027-03-01", alinti: "Bu Kanun 1/3/2027 tarihinde yürürlüğe girer." } }), { eskiden: [{ ...ESKI, metin: null }] }));
    expect(govde).toContain("eski metin bu haberde yok (arşivde olmayabilir ya da o an okunamamış olabilir)");
    expect(govde).toContain("**Yürürlük:** 1 Mart 2027");
    expect(govde).toContain("**Yürürlük hükmü**:\n> Bu Kanun 1/3/2027 tarihinde yürürlüğe girer.");
  });

  test("kanun dışı düzenlemede metnin son değişikliği yazılır, bilinmiyorsa söylenir", () => {
    const o = olay(1, { tur: "yonetmelik", degistiren: null, etkilenenler: [etkilenen({ adres: "tr://yonetmelik/20237", ad: "Mesafeli Sözleşmeler Yönetmeliği", maddeler: ["15"] })] });
    const h = haberKur(o, { eskiden: [ESKI] });
    expect(kayitKur(h, baglam()).baslik).toBe("Mesafeli Sözleşmeler Yönetmeliği m.15 değişti");
    expect(govdesi(h)).toContain("metnin taşıdığı son değişiklik bilinmiyor");
    expect(govdesi(h)).toContain("`src/siparis/iade.ts`");
    expect(govdesi(haberKur(o, { eskiden: [{ ...ESKI, son_degisiklik: "2025-05-24" }] }))).toContain("metindeki son değişiklik: 24 Mayıs 2025");
  });

  test("sıraya körlemesine güvenilmez: liste değişmişse yer adresten bulunur, bulunamazsa söylenir", () => {
    const h = haberKur(olay());
    expect(h.olaylar[0]!.eslesme.satirlar[0]!.takip).toBe(0);
    const ters = [...LISTE.takip].reverse();
    expect(govdesi(h, { takip: ters })).toContain("**Programında değdiği yer:** `src/eposta/gonder.ts`");
    expect(govdesi(h, { takip: ters })).not.toContain("iade.ts");
    const eksik = govdesi(h, { takip: LISTE.takip.slice(1) });
    expect(eksik).not.toMatch(/src\//);
    expect(eksik).toContain("liste haberden sonra değişmiş olabilir");
  });

  test("aynı kanunun izlenen başka maddesi, değişen maddenin yeri gibi yazılmaz", () => {
    const liste = { ...LISTE, takip: [{ adres: "tr://kanun/6698/m12", neden: "güvenlik", yerler: ["src/guvenlik.ts"] }, LISTE.takip[0]!] };
    const govde = govdesi(haberKur(olay(), { liste }), { takip: liste.takip });
    expect(govde).toContain("**Programında değdiği yer:** `src/eposta/gonder.ts`");
    expect(govde).toContain("**Değebileceği başka yer:** `src/guvenlik.ts` (neden: güvenlik)");
  });

  test("metni okunamamış haber: yer, sunucunun yazdığı izlenen adresle bulunur; adı uzun satır da", () => {
    const h = (izlenen?: string): Haber => {
      const o = olay(1, { etkilenenler: [], bilinmeyenler: ["metin"], rg: { ...olay().rg, baslik: "Kişisel Verilerin Korunması Kanununda Değişiklik Yapılmasına Dair Kanun" } });
      return { ...haberKur(olay()), olaylar: [{ olay: o, eslesme: { kesinlik: "kesin", satirlar: [{ takip: 2, tur: "madde_belirsiz", maddeler: null, etkilenen: [], ...(izlenen !== undefined && { izlenen }) }] }, eskiden: [] }] };
    };
    expect(govdesi(h("tr://kanun/6698/m9"))).toContain("**Programında değdiği yer:** `src/eposta/gonder.ts`");
    expect(govdesi(h())).toContain("yeri bulunamadı");
    const ad = `  ${"Uzun  Adlı\n".repeat(30)}Yönetmelik`;
    expect(govdesi(h("Uzun Adlı ".repeat(20)), { takip: [{ ad, yerler: ["src/uzun.ts"] }] })).toContain("`src/uzun.ts`");
    // Satır listeden çıktıysa kaydın adresine düşülür.
    const asil = haberKur(olay());
    Object.assign(asil.olaylar[0]!.eslesme.satirlar[0]!, { izlenen: "tr://kanun/6698/m9/f1" });
    expect(govdesi(asil)).toContain("`src/eposta/gonder.ts`");
  });

  test("neden: kesin türlerin her birinin cümlesi vardır, olası neden «ayrıca» diye ardından gelir", () => {
    const neden = (...turler: string[]) => {
      const h = haberKur(olay());
      h.olaylar[0]!.eslesme.satirlar = turler.map((tur) => ({ ...h.olaylar[0]!.eslesme.satirlar[0]!, tur })) as never;
      return /\*\*Neden geldi:\*\* (.*)/.exec(govdesi(h))?.[1];
    };
    expect(neden("baska_madde", "madde")).toBe("izlediğiniz bir maddede değişiklik var. Ayrıca: izlediğiniz düzenlemenin başka bir maddesi değişti ya da yeni madde eklendi.");
    for (const tur of ["butunuyle", "madde", "madde_belirsiz", "kanun", "ad", "kurul"]) expect(neden(tur)).toMatch(/^izlediğiniz /);
  });

  test("kesik okunan metin: bir bölümünün okunamadığı söylenir", () => {
    const { baslik, govde } = kayitKur(haberKur(olay(1, { bilinmeyenler: ["metin"] })), baglam());
    expect(baslik).toBe("6698 m.9 değişti (metnin bir bölümü okunamadı)");
    expect(govde).toContain("gazetedeki metnin bir bölümü okunamadı");
    expect(govde).toContain("> Yeni metin.");
  });

  test("adla eşleşen satır: adres habere girmemişse ad başlıkta aranır", () => {
    const o = olay(1, { tur: "yonetmelik", degistiren: null, etkilenenler: [], rg: { ...olay().rg, baslik: "Mesafeli Sözleşmeler Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik" } });
    const h: Haber = { ...haberKur(olay()), olaylar: [{ olay: o, eslesme: { kesinlik: "kesin", satirlar: [{ takip: 2, tur: "ad", maddeler: null, etkilenen: [] }] }, eskiden: [] }] };
    expect(govdesi(h)).toContain("`src/siparis/iade.ts`");
    expect(govdesi(h, { takip: [LISTE.takip[2], LISTE.takip[1], LISTE.takip[0]] })).not.toMatch(/src\//);
  });

  test("önekli ve harfli maddeler adresle eşleşir", () => {
    for (const [madde, yol, ad] of [["geçici 11", "gecici-m11", "geçici m.11"], ["6/A", "m6-a", "m.6/A"], ["mükerrer 20/B", "mukerrer-m20-b", "mükerrer m.20/B"]] as const) {
      const liste = { ...LISTE, takip: [{ adres: `tr://kanun/193/${yol}`, neden: "x", yerler: ["src/vergi.ts"] }] };
      const h = haberKur(olay(1, { etkilenenler: [etkilenen({ adres: "tr://kanun/193", maddeler: [madde] })] }), { liste });
      expect(kayitKur(h, baglam()).baslik).toBe(`193 ${ad} değişti`);
      expect(govdesi(h, { takip: liste.takip })).toContain("**Programında değdiği yer:** `src/vergi.ts`");
    }
  });

  test("abonelik.yerel.json varsa yer kayda girmez, bilgisayarda gösterileceği yazar", async () => {
    d.haberler = [haberKur(olay(1))];
    listeYaz({ takip: [] }, "abonelik.yerel.json");
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.body).toContain("**Programında değdiği yer:** etkilenen yer bilgisayarda gösterilir.");
    expect(d.kayitlar[0]!.body).not.toMatch(/src\/|yurt dışı aktarım/);
  });

  test.each([
    ["özel", "true", "listede etkilenen yer yazılmamış."],
    ["açık", "false", "etkilenen yer listede yazmıyor; varsa bilgisayardaki `abonelik.yerel.json`dadır."],
    ["açık mı bilinmeyen", undefined, "etkilenen yer listede yazmıyor; varsa bilgisayardaki `abonelik.yerel.json`dadır."],
  ])("hiçbir satırda yer yazmıyorsa %s depoda olmayan yer vaat edilmez", async (_ad, DEPO_OZEL, soz) => {
    listeYaz({ ...LISTE, takip: LISTE.takip.map(({ yerler: _yerler, ...t }) => t) });
    d.haberler = [haberKur(olay(1))];
    await d.kos({ DEPO_OZEL });
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.body).toContain(`**Programında değdiği yer:** ${soz}`);
    expect(d.kayitlar[0]!.body).not.toMatch(/bilgisayarda gösterilir|yurt dışı aktarım/);
  });

  test("anlaşılamayan, kısaltılan ve sığmayan söylenir", () => {
    const h = haberKur(olay(1, { bilinmeyenler: ["madde", "yururluk"], yururluk: { gun: null, alinti: null }, etkilenenler: [etkilenen({ maddeler: null })] }));
    const o = h.olaylar[0]!;
    o.olay.rg.kisaltildi = true;
    o.olay.etkilenenler[0]!.kisaltildi = true;
    o.eskiden = [{ ...ESKI, metin: null, kisaltildi: true }];
    Object.assign(o, { sigmayan_kayit: 7, sigmayan_satir: 3, diger_adresler: ["tr://kanun/5651"] });
    const govde = govdesi(h);
    for (const soz of ["hangi maddenin değiştiği anlaşılamadı ve yürürlük günü okunamadı", "metin kısaltıldı, tamamı resmî metindedir", "eski metin bu habere sığmadı", "7 düzenleme daha", "3 satırı daha", "5651 sayılı Kanun", "**Yürürlük:** günü okunamadı"]) expect(govde).toContain(soz);
    const sigmayan = okunamayanlarHaberi({ projeNo: PROJE, kurulus_haftasi: "2027-W02", kalemler: [{ gun: GUN, baslik: "Karar Sayısı: 1", resmi_link: "https://ornek.invalid/1" }] })!;
    sigmayan.sigmayan = 4;
    expect(kayitKur(sigmayan, baglam()).baslik).toBe("Resmî Gazete'de izlediklerinizle ilgisi anlaşılamayan 5 kalem");
    expect(govdesi(sigmayan)).toContain("Listeye sığmayan 4 kalem daha var");
  });

  test("haftalık listede yalnız gün taşıyan satır da yazılır", () => {
    const kalem = { gun: GUN, baslik: "Karar Sayısı: 1", resmi_link: "https://ornek.invalid/1" };
    const h = (...kalemler: object[]) => ({ id: "okunamayan:2027-W02:p1", asama: "okunamayanlar", onceki: null, abonelikten_once: false, olaylar: [], kalemler }) as unknown as Haber;
    const gun = { gun: "2027-01-10", baslik: "", resmi_link: "https://ornek.invalid/10" };
    const { baslik, govde } = kayitKur(h(kalem, gun, { gun: "2027-01-11", aciklama: "fihrist @biri gelmedi" }), baglam());
    expect(baslik).toBe("Resmî Gazete'de izlediklerinizle ilgisi anlaşılamayan 1 kalem ve okunamayan 2 gün");
    // İki sayı tutmaz, kayıt nedenini söyler: liste eşleşmeyenleri ve son listeden sonrasını, `durum` bugüne kadar metni okunamayanların hepsini sayar.
    expect(govde).toContain("Bu listede izlediğiniz satırlarla eşleşmeyen ve son listeden sonra gelen kalemler var. `proje_takip` `durum` yanıtındaki «metni okunamadı» sayısı ise bugüne kadar metni okunamayan bütün kalemlerdir.");
    // Düzenlemesi başlığından belli olan kalem de, izlenmiyorsa ve metni okunamadıysa listededir.
    const belli = kayitKur(h({ ...kalem, baslik: "Mesafeli Sözleşmeler Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik" }), baglam());
    expect(belli.govde).toContain("Mesafeli Sözleşmeler Yönetmeliğinde Değişiklik");
    expect(belli.baslik + belli.govde).not.toMatch(/yer almaz|düzenlemeye değdiği çıkarılamayan/);
    expect(govde).toContain("- 14 Ocak 2027: Karar Sayısı: 1 · [resmî metin](https://ornek.invalid/1)\n- 10 Ocak 2027: bu günün gazetesi okunamadı · [resmî metin](https://ornek.invalid/10)\n");
    expect(gorunen(govde)).toContain("- 11 Ocak 2027: fihrist @biri gelmedi\n");
    expect(govde).not.toMatch(/@biri|undefined|null/);
    const yalnizGun = kayitKur(h(gun), baglam());
    expect(yalnizGun.baslik).toBe("Resmî Gazete'de okunamayan 1 gün");
    expect(yalnizGun.govde).not.toContain("proje_takip");
  });

  test("olası haber: neden geldiği ve kesin olmadığı yazılır", () => {
    const h = haberKur(olay(1, { etkilenenler: [etkilenen({ maddeler: ["12"] })] }));
    expect(h.asama).toBe("olasilar");
    const { baslik, govde } = kayitKur(h, baglam());
    expect(baslik).toBe("İlgili olabilecek 1 yayım: Resmî Gazete 14 Ocak 2027");
    expect(govde).toContain("kesin eşleşme değildir");
    expect(govde).toContain("başka bir maddesi değişti");
    expect(govde).toContain("`src/eposta/gonder.ts`");
  });

  test("torba kanunun başlığı 200 karakteri, gövdesi 60.000 karakteri aşmaz; bağlantı ve işaret durur", () => {
    const h = haberKur(olay());
    const cok = Array.from({ length: 60 }, (_, i) => etkilenen({ adres: `tr://kanun/${1000 + i}`, maddeler: ["1", "2", "3"], simdi: "&<@#_*".repeat(250) }));
    h.olaylar[0]!.olay.etkilenenler = cok;
    h.olaylar[0]!.eslesme.satirlar[0]!.etkilenen = cok.map((_, i) => i);
    const { baslik, govde } = kayitKur(h, baglam());
    expect(baslik.length).toBeLessThanOrEqual(BASLIK_AZAMI);
    expect(baslik).toMatch(/değişiklik daha$/);
    expect(govde.length).toBeLessThanOrEqual(GOVDE_AZAMI);
    expect(govde.startsWith(haberIsareti(h.id))).toBe(true);
    expect(govde).toContain("[resmî metin](https://www.resmigazete.gov.tr/");
  });

  test("hiçbir kayıt uygunluk yargısı ya da yapılacak iş yazmaz", () => {
    const ilk = haberKur(olay(), { eskiden: [ESKI] });
    const metinler = [ilk, islendi(ilk), islendi(ilk, true), haberKur(olay(1, { etkilenenler: [etkilenen({ maddeler: ["12"] })] }))].map((h) => govdesi(h));
    for (const m of metinler) expect(m).not.toMatch(/uygundur|uyumludur|yapmalısınız|yapmanız gerekir|güncelleyin|değiştirin/i);
  });
});

describe("dış metin etkisizdir", () => {
  const KOTU = "@biri ve #12, GH-7 <!-- mevzuat-haberi:rg:sahte --> <img src=x onerror=y> [tıkla](https://kotu.invalid) ![r](https://kotu.invalid/r.png) www.kotu.invalid &#64;biri `kod` **kalın**\n/close\n# Başlık\n- [ ] görev\n1. sıra\n===\n\u202egizli\u200b";
  const denetle = (s: string) => {
    expect(s).not.toMatch(/@biri|#12|#64;|GH-7|<!--|-->|<img|(?<!\\)\]\(|https:\/\/kotu|www\.kotu|mevzuat-haberi|\u202e/);
  };

  test("gövdede: anma, kayıt numarası, HTML, bağlantı, resim, satır başı komutu", () => {
    const s = etkisizlestir(KOTU);
    denetle(s);
    expect(s).toContain("&lt;img src=x");
    expect(s).toContain("&amp;#\u200b64;");
    const satirlar = s.split("\n");
    expect(satirlar.every((x: string) => !/^(?:\/|# |- |\d+\. |=)/.test(x))).toBe(true);
    expect(s).toContain("\\`kod\\` \\*\\*kalın\\*\\*");
  });

  test("bütün dış alanlar: başlık, ad, şimdi, eski metin, yürürlük alıntısı, liste", async () => {
    const o = olay(1, { rg: { ...olay().rg, baslik: KOTU }, etkilenenler: [etkilenen({ ad: KOTU, simdi: KOTU })], yururluk: { gun: null, alinti: KOTU } });
    const kesin = haberKur(o, { eskiden: [{ ...ESKI, metin: KOTU }] });
    const olasi = haberKur(olay(2, { tur: "yonetmelik", rg: { ...olay(2).rg, baslik: `Elektronik Ticaret Yönetmeliği ${KOTU}` }, etkilenenler: [etkilenen({ adres: null, ad: KOTU })] }), { eskiden: [ESKI] });
    expect(olasi.asama).toBe("olasilar");
    const haftalik = okunamayanlarHaberi({ projeNo: PROJE, kurulus_haftasi: "2027-W02", kalemler: [{ gun: GUN, baslik: KOTU, resmi_link: "https://ornek.invalid/1" }] })!;
    d.haberler = [kesin, haftalik, olasi];
    await d.kos();
    expect(d.kayitlar).toHaveLength(3);
    for (const k of d.kayitlar) {
      denetle(k.title);
      const [isaret, ...kalan] = k.body.split("\n");
      expect(isaret).toMatch(/^<!-- mevzuat-haberi:[A-Za-z0-9:/_-]+ -->$/);
      // Bizim kurduğumuz bağlantı dışında köşeli ayraçlı bağlantı yoktur.
      denetle(kalan.join("\n").replaceAll("[resmî metin](https://", ""));
      expect(kalan.some((s) => /^\s*\//.test(s))).toBe(false);
    }
  });

  test("başlık tek satırdır ve sınırı aşmaz", () => {
    denetle(basligaYaz(KOTU));
    expect(basligaYaz("a\nb\r\nc")).toBe("a b c");
    const uzun = basligaYaz("😀".repeat(300));
    expect(uzun.length).toBeLessThanOrEqual(BASLIK_AZAMI);
    expect(uzun).toMatch(/^(?:😀)+…$/u);
  });

  test("bağlantı yalnız https'tir ve ayracı kapatamaz", () => {
    const h = haberKur(olay());
    const link = (resmi_link: string) => govdesi({ ...h, olaylar: [{ ...h.olaylar[0]!, olay: olay(1, { rg: { ...olay().rg, resmi_link } }) }] });
    expect(link("https://ornek.invalid/a)[x](https://kotu.invalid")).toContain("[resmî metin](https://ornek.invalid/a%29%5Bx%5D%28https://kotu.invalid)");
    for (const kotu of ["javascript:alert(1)", "http://ornek.invalid/", "bozuk"]) expect(link(kotu)).toContain("resmî metin: bağlantı okunamadı");
  });

  test("işaret kimliği yorumu erken kapatamaz", () => {
    expect(haberIsareti("rg:2027-01-14/0/1:p1:once-ab")).toBe("<!-- mevzuat-haberi:rg:2027-01-14/0/1:p1:once-ab -->");
    expect(haberIsareti("a--><b>")).toBe("<!-- mevzuat-haberi:a--%3E%3Cb%3E -->");
  });

  test("çıktıda iş komutu kalmaz", async () => {
    d.put.veri = esitleme({ uyarilar: [{ satir: "konular[0]", neden: "x\n::set-output name=a::b ##[error]c" }] });
    await d.kos();
    expect(d.cikti.join("\n")).not.toMatch(/^::|name=a::|##\[/m);
  });

  test("uzun metinde süre doğrusaldır", () => {
    const bas = performance.now();
    for (const s of ["@#", "mevzuat-", "<!--", " \n", "1.", "\\", "GH-", "www."]) etkisizlestir(s.repeat(100_000));
    expect(performance.now() - bas).toBeLessThan(5_000);
  });
});

describe("sunucu arızası", () => {
  const ariza = (ne: string, tur = "ariza", kod = tur === "ariza" ? "kaynak" : "aym_iptali") => ({ kod, ne, ne_yapmali: "kaynak_saglik() ile bakın.", ilk_gun: "2027-01-12", tur }) as never;
  const kapat = (no: number) => void Object.assign(d.kayitlar[no]!, { state: "closed", closed_at: new Date(d.simdi).toISOString() });
  const yorumlar = (no: number) => (d.yorumlar.get(no) ?? []).map((y) => y.body);
  const bildir = (...arizalar: never[]) => void (d.durum = { ...durumKur(), sunucu_arizalari: arizalar });

  test("tek kayıt açılır, değişince güncellenir, bitince kapanır", async () => {
    bildir(ariza("aym kaynağı çalışmıyor"));
    expect(await d.kos()).toBe(0);
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.title).toBe("Düstur sunucusunda arıza");
    expect(d.yazmalar()).toEqual([]);
    expect(gorunen(d.kayitlar[0]!.body)).toContain("- aym kaynağı çalışmıyor (ilk gün: 12 Ocak 2027). kaynak\\_saglik() ile bakın.");
    bildir(ariza("bddk kaynağı çalışmıyor"));
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.body).toContain("bddk kaynağı");
    bildir();
    await d.kos();
    expect(d.kayitlar[0]).toMatchObject({ state: "closed", state_reason: "completed" });
  });

  test("hatırlatma ayrı kayıttır ve arıza demez", async () => {
    bildir(ariza("Sertifika bitiyor: 90 gün kaldı", "hatirlatma"));
    await d.kos();
    expect(d.kayitlar.map((k) => k.title)).toEqual(["Düstur: bakım günü yaklaşıyor"]);
    expect(d.kayitlar[0]!.body).not.toMatch(/arıza|sorun(ları)? bildiriyor/i);
    bildir(ariza("Sertifika bitiyor: 89 gün kaldı", "hatirlatma"));
    await d.kos();
    expect(d.kayitlar[0]!.body).toContain("89 gün");
    expect(d.yorumlar.size).toBe(0);
    bildir(ariza("Arşiv boş", "ariza", "arsiv_bos"), ariza("Sertifika bitiyor: 89 gün kaldı", "hatirlatma"));
    await d.kos();
    expect(d.acik("sunucusunda arıza")).toHaveLength(1);
    expect(d.kayitlar).toHaveLength(2);
    bildir(ariza("Arşiv boş", "ariza", "arsiv_bos"));
    await d.kos();
    expect(d.kayitlar[0]).toMatchObject({ state: "closed" });
    expect(d.acik("sunucusunda arıza")).toHaveLength(1);
  });

  test("açık kayda yeni kod girince yalnız yeniler yorum olur; sıra, sayı ve gün değişince olmaz", async () => {
    const [a, b, c] = [ariza("A çalışmıyor"), ariza("Arşiv boş", "ariza", "arsiv_bos"), ariza("Kota doldu", "ariza", "kota_dolu")];
    bildir(a, b);
    await d.kos();
    expect(d.yorumlar.size).toBe(0);
    for (const l of [[b, a], [b], [a, b]]) {
      bildir(...(l as never[]));
      await d.kos();
    }
    expect(d.yorumlar.size).toBe(0);
    bildir(a, b, c);
    await d.kos();
    await d.kos();
    expect(yorumlar(1)).toHaveLength(1);
    expect(yorumlar(1)[0]).toContain("Kota doldu");
    expect(yorumlar(1)[0]).not.toContain("Arşiv boş");
    expect(d.kayitlar[0]!.body).toContain("Kota doldu");
  });

  const adli = (...adlar: string[]) => Object.assign(ariza(`${adlar.length} kaynak çalışmıyor (${adlar.join(", ")})`) as object, { adlar }) as never;

  test("aynı türden ikinci sorun da yorum olur; düşen yalnız gövdeyi değiştirir", async () => {
    bildir(adli("kvkk"));
    await d.kos();
    d.simdi += 2 * GUN_MS;
    bildir(adli("kvkk", "rekabet"));
    await d.kos();
    await d.kos();
    expect(yorumlar(1)).toHaveLength(1);
    expect(yorumlar(1)[0]).toContain("Yeni olan: rekabet.");
    bildir(adli("kvkk"));
    await d.kos();
    expect(yorumlar(1)).toHaveLength(1);
    expect(d.kayitlar[0]!.body).not.toContain("(kvkk, rekabet)");
  });

  test("gidip gelen kaynak için 7 günde en çok bir yorum", async () => {
    bildir(adli("kvkk"));
    await d.kos();
    const oyna = async (...adlar: string[]) => {
      d.simdi += GUN_MS;
      bildir(adli(...adlar));
      await d.kos();
      return yorumlar(1).length;
    };
    // 1. gün rekabet girer (yorum), sonra gün aşırı gidip gelir: 8. güne dek yorum yok.
    const sayilar = [];
    for (let gun = 1; gun <= 10; gun++) sayilar.push(await oyna(...(gun % 2 === 1 ? ["kvkk", "rekabet"] : ["kvkk"])));
    expect(sayilar).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2, 2]);
    expect(d.kayitlar).toHaveLength(1);
  });

  test("adlar alanı olmayan sunucuyla açılan kayda adlı kalem gelince bir kez yorum olur; kötü ad atılır", async () => {
    bildir(ariza("kvkk kaynağı çalışmıyor"));
    await d.kos();
    bildir(Object.assign(ariza("kvkk kaynağı çalışmıyor") as object, { adlar: ["kvkk", "a --> @x", 5] }) as never);
    await d.kos();
    await d.kos();
    expect(yorumlar(1)).toHaveLength(1);
    expect(yorumlar(1)[0]).not.toContain("@x");
    expect(d.kayitlar[0]!.body.split("\n\n")[1]).toMatch(/^<!-- mevzuat-kodlar:[a-z0-9_:@!,-]* -->$/);
  });

  const kalemli = (kod: string, ...adlar: string[]) => Object.assign(ariza(`${kod} (${adlar.join(", ")})`, "ariza", kod) as object, { adlar }) as never;

  test("«sık sık» ile düz arıza aynı anahtardır: kapatılan kayıt açılmaz, açık kayda yorum yazılmaz", async () => {
    bildir(kalemli("kaynak", "kvkk"));
    await d.kos();
    bildir(kalemli("sik_kaynak", "kvkk"));
    await d.kos();
    expect(d.yorumlar.size).toBe(0);
    kapat(0);
    d.simdi += GUN_MS;
    await d.kos();
    bildir(kalemli("kaynak", "kvkk"));
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
  });

  test("dünün kotası tek başına kayıt açmaz; açık kayıtta görünür", async () => {
    const kota = () => kalemli("kota_dolu_dun", "vektor_sorgu_gunluk");
    for (let gun = 0; gun < 6; gun++) {
      bildir(...((gun % 2 === 0 ? [kota()] : []) as never[]));
      await d.kos();
      d.simdi += GUN_MS;
    }
    expect(d.kayitlar).toEqual([]);
    bildir(kalemli("kaynak", "kvkk"), kota());
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.body).toContain("kota");
    kapat(0);
    d.simdi += GUN_MS;
    bildir(kota());
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
  });

  test.each(["ariza", "hatirlatma"])("kullanıcının kapattığı kayıt yalnız kendi kodlarını susturur (%s)", async (tur) => {
    const [a, b] = [ariza("Birinci", tur, "bir_1"), ariza("İkinci", tur, "iki_2")];
    bildir(a);
    await d.kos();
    kapat(0);
    d.simdi += GUN_MS;
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    bildir(a, b);
    await d.kos();
    expect(d.kayitlar).toHaveLength(2);
    expect(d.kayitlar[1]).toMatchObject({ state: "open" });
    expect(d.kayitlar[1]!.body).toContain("İkinci");
    kapat(1);
    bildir(b, a);
    await d.kos();
    expect(d.kayitlar).toHaveLength(2);
  });

  test("alan yoksa (eski sunucu) ve sunucuya ulaşılamadıysa dokunulmaz", async () => {
    await d.kos();
    expect(d.kayitlar).toEqual([]);
    bildir(ariza("Arşiv boş"));
    await d.kos();
    d.durum = durumKur();
    await d.kos();
    expect(d.acik("sunucusunda arıza")).toHaveLength(1);
    d.araya = (i) => {
      if (i.url.startsWith(SUNUCU)) throw new TypeError("fetch failed");
      return undefined;
    };
    await d.kos();
    expect(d.acik("sunucusunda arıza")).toHaveLength(1);
  });
});

describe("uyarılar", () => {
  const kesik = (i: Istek) => {
    if (i.url.startsWith(SUNUCU)) throw new TypeError("fetch failed");
    return undefined;
  };

  test("sunucuya ulaşılamadı: üç deneme (5, 20 sn), tek kayıt; düzelince yorumla kapanır", async () => {
    d.araya = kesik;
    expect(await d.kos()).toBe(0);
    expect(d.istekler.filter((i) => i.yontem === "PUT")).toHaveLength(3);
    expect(d.beklemeler.slice(0, 2)).toEqual([5_000, 20_000]);
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.title).toBe("Mevzuat takibi: sunucuya ulaşılamadı");
    expect(d.kayitlar[0]!.body).toContain("değişiklik olmadığı anlamına **gelmez**");
    d.araya = undefined;
    d.haberler = [haberKur(olay())];
    await d.kos();
    expect(d.kayitlar[0]).toMatchObject({ state: "closed", state_reason: "completed" });
    expect(d.yorumlar.get(1)).toHaveLength(1);
    expect(d.kayitlar).toHaveLength(2);
    // Yeni kesinti yeni kayıttır.
    d.araya = kesik;
    await d.kos();
    expect(d.acik("sunucuya ulaşılamadı")).toHaveLength(1);
    expect(d.kayitlar).toHaveLength(3);
  });

  test("tek ağ hatası uyarı açmaz", async () => {
    let n = 0;
    d.araya = (i) => (i.url.startsWith(SUNUCU) && n++ < 2 ? new Response("", { status: 503 }) : undefined);
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar).toEqual([]);
  });

  test("401 beklenmeden kayda yazılır: depo eklenmemiş ya da adres yanlış", async () => {
    d.araya = (i) => (i.url.startsWith(SUNUCU) ? Response.json({ hata: "kimlik" }, { status: 401 }) : undefined);
    expect(await d.kos()).toBe(0);
    expect(d.beklemeler).toEqual([]);
    expect(d.kayitlar[0]!.body).toContain("depo eklenmemiş olabilir (`proje_takip` `depo_ekle`) ya da `BILDIRIM_ADRESI` yanlış");
  });

  test.each([
    ["adres yok", { BILDIRIM_ADRESI: "" }, "BILDIRIM_ADRESI"],
    ["https değil", { BILDIRIM_ADRESI: "http://bildirim.example.com" }, "BILDIRIM_ADRESI"],
    ["izin yok", { ACTIONS_ID_TOKEN_REQUEST_URL: undefined }, "id-token"],
  ])("kurulum eksiği sessiz kalmaz (%s)", async (_ad, ek, soz) => {
    await d.kos(ek);
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.body).toContain(soz);
    expect(d.istekler.some((i) => i.url.includes("bildirim.example.com"))).toBe(false);
  });

  test("haberler yarıda kesilirse okunanlar yazılır, uyarı açılır, öbür açık uyarılara dokunulmaz", async () => {
    d.sayfaBoyu = 1;
    d.haberler = [haberKur(olay(1)), haberKur(olay(2))];
    d.araya = (i) => (i.url.includes("sonra=10") ? new Response("", { status: 500 }) : undefined);
    await d.kos();
    expect(d.acik("6698 m.9 değişti")).toHaveLength(1);
    expect(d.acik("sunucuya ulaşılamadı")).toHaveLength(1);
    d.araya = undefined;
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    d.araya = kesik;
    await d.kos();
    expect(d.acik("Resmî Gazete okunamıyor")).toHaveLength(1);
  });

  test("ilerlemeyen sayfa döngüye girmez", async () => {
    d.araya = (i) => (i.url.includes("/v1/haberler") ? Response.json({ haberler: [], son: 0, dahasi: true, durum: d.durum }) : undefined);
    await d.kos();
    expect(d.istekler.filter((i) => i.url.includes("/v1/haberler"))).toHaveLength(1);
    expect(d.acik("sunucuya ulaşılamadı")).toHaveLength(1);
  });

  test("gazete okunamıyor: son okuma ve açık günler yazılır, tek kayıt, düzelince kapanır", async () => {
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.yazmalar()).toEqual([]); // aynı uyarı yeniden yazılmaz
    expect(d.kayitlar[0]!.title).toContain("Mevzuat takibi çalışmıyor");
    expect(d.kayitlar[0]!.body).toContain("Son okuma: 14 Ocak 2027 07.10");
    expect(d.kayitlar[0]!.body).toContain("15 Ocak 2027");
    d.durum = durumKur();
    await d.kos();
    expect(d.kayitlar[0]!.state).toBe("closed");
  });

  test("okuma düzelince uyarı kapanır; hâlâ okunamayan günler kapanış yorumunda sayılır", async () => {
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    d.durum = durumKur();
    d.durum.gazete.acik_gunler = ["2027-01-10", "2027-01-12"];
    await d.kos();
    expect(d.kayitlar.map((k) => k.state)).toEqual(["closed"]);
    expect(d.yorumlar.get(1)!.map((y) => y.body)).toEqual(["Düzeldi: Resmî Gazete yeniden okunuyor. Şu günler hâlâ okunamadı: 10 Ocak 2027, 12 Ocak 2027; kapanmayan gün haftalık listede bir kez bildirilir."]);
  });

  test("tek tek okunamayan gün ayrı uyarı açmaz: sunucu onu haftalık listede bildirir", async () => {
    d.durum.gazete.acik_gunler = ["2027-01-02"];
    await d.kos();
    expect(d.kayitlar).toEqual([]);
  });

  test("kilitli uyarı kaydı kapanırken haberleri durdurmaz ve yeniden denenmez", async () => {
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    d.durum = durumKur();
    d.haberler = [haberKur(olay(1)), haberKur(olay(2))];
    d.araya = (i) => (i.yontem === "POST" && i.url.includes("/issues/1/comments") ? Response.json({}, { status: 403 }) : undefined);
    expect(await d.kos()).toBe(0);
    expect(d.kayitlar.map((k) => k.state)).toEqual(["closed", "open", "open"]);
    await d.kos();
    expect(d.yazmalar()).toEqual([]);
  });

  test("bir uyarı yazılamazsa öbür uyarı ve haberler yazılır, çıkış 1", async () => {
    d.durum = durumKur({ calismiyor: true, uc: { teslim_edilemeyen: 1 } });
    d.haberler = [haberKur(olay())];
    d.araya = (i) => (i.yontem === "POST" && JSON.stringify(i.govde).includes("mevzuat-uyari:gazete") ? new Response("", { status: 502 }) : undefined);
    expect(await d.kos()).toBe(1);
    expect(d.kayitlar.map((k) => k.title)).toEqual(["Mevzuat takibi: programa ulaşılamadı", "6698 m.9 değişti"]);
  });

  test.each([
    ["doğrulanamadı", { durum: "dogrulanamadi", dogrulama_bekleyen: 2 }, ["adres doğrulanamadı", "2 haber adresin doğrulanmasını bekliyor"]],
    ["doğrulama bekliyor", { durum: "dogrulanmadi", dogrulama_bekleyen: 1 }, ["1 haber adresin doğrulanmasını bekliyor"]],
    ["teslim edilemedi", { teslim_edilemeyen: 5, son_neden: "http_500" }, ["5 haber teslim edilemedi", "`http_500`"]],
    ["kapandı", { durum: "kapali" }, ["410"]],
  ] as const)("programa ulaşılamadı (%s): hangi uç, kaç haber; adresin yolu yazılmaz", async (_ad, uc, sozler) => {
    d.durum = durumKur({ uc });
    await d.kos();
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    const { title, body } = d.kayitlar[0]!;
    expect(title).toBe("Mevzuat takibi: programa ulaşılamadı");
    for (const s of ["`program.example.com`", "uç …abcd", ...sozler]) expect(body).toContain(s);
    expect(body).not.toMatch(/gizli|uc_0123/);
    d.durum = durumKur({ uc: {} });
    await d.kos();
    expect(d.kayitlar[0]!.state).toBe("closed");
  });

  test("programın adresi gizli kalır: liste okunamadıysa, yerler gizliyse, depo açıksa ya da açık olup olmadığı bilinmiyorsa", async () => {
    const adresYok = () => {
      const [k] = d.acik("programa ulaşılamadı");
      expect(k!.body).toContain("uç …abcd: 1 haber teslim edilemedi");
      expect(JSON.stringify(d.kayitlar) + JSON.stringify([...d.yorumlar])).not.toContain("program.example.com");
      expect(d.cikti.join("\n")).not.toContain("program.example.com");
    };
    const yeni = () => {
      d = new Dunya();
      d.durum = durumKur({ uc: { teslim_edilemeyen: 1 } });
    };
    for (const DEPO_OZEL of ["false", "", undefined]) {
      yeni();
      await d.kos({ DEPO_OZEL });
      adresYok();
    }
    for (const liste of ["{", sunucuya(LISTE)]) {
      yeni();
      listeYaz(liste);
      await d.kos();
      adresYok();
    }
    yeni();
    listeYaz(LISTE);
    listeYaz({}, "abonelik.yerel.json");
    await d.kos();
    adresYok();
  });

  test("bekleyen sayısı değişince aynı kayıt güncellenir, yorum yazılmaz", async () => {
    d.durum = durumKur({ uc: { teslim_edilemeyen: 1 } });
    await d.kos();
    d.durum = durumKur({ uc: { teslim_edilemeyen: 2 } });
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    expect(d.kayitlar[0]!.body).toContain("2 haber teslim edilemedi");
    expect(d.yorumlar.size).toBe(0);
  });

  test("kullanıcının kapattığı uyarı sorun sürerken hemen yeniden açılmaz; yedi gün sonra açılır", async () => {
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    Object.assign(d.kayitlar[0]!, { state: "closed", closed_at: new Date(d.simdi).toISOString() });
    d.simdi += 6 * 86_400_000;
    await d.kos();
    expect(d.kayitlar).toHaveLength(1);
    d.simdi += 2 * 86_400_000;
    await d.kos();
    expect(d.acik("Mevzuat takibi çalışmıyor")).toHaveLength(1);
  });

  test("kullanıcının kapattığı uyarıdan sonra sorun düzelip yinelenirse yenisi açılır", async () => {
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    Object.assign(d.kayitlar[0]!, { state: "closed", closed_at: new Date(d.simdi).toISOString() });
    d.durum = durumKur();
    await d.kos();
    expect(d.yorumlar.size).toBe(0);
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    expect(d.kayitlar).toHaveLength(2);
  });

  test("başkasının açtığı uyarı işaretli kayıt sayılmaz ve kapatılmaz", async () => {
    d.ac({ body: "<!-- mevzuat-uyari:gazete -->", user: { login: "biri" } });
    d.durum = durumKur({ calismiyor: true });
    await d.kos();
    expect(d.kayitlar).toHaveLength(2);
    d.durum = durumKur();
    await d.kos();
    expect(d.kayitlar.map((k) => k.state)).toEqual(["open", "closed"]);
  });
});

test("dizinde beklenen dosyalar vardır", () => {
  expect(readdirSync(DIZIN).sort()).toEqual(["README.md", "alici", "bagla.mjs", "mevzuat-takip.mjs", "mevzuat-takip.yml"]);
  expect(readdirSync(join(DIZIN, "alici")).filter((a) => a !== "__pycache__").sort()).toEqual(["node.mjs", "python.py"]);
  expect(gorunen(etkisizlestir("@a"))).toBe("@a");
});
