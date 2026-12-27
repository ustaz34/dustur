// OpenAIRE açıkken bütün yol (Tur 18, Görev 9): cron → dilimin toplanması → ek depoyla arama → atıf notu. Düz Node'da koşar: `workers` projesinde `vi.mock` ana modül grafiğine yetişmez.
// Açık hâli `OPENAIRE_DILIMLERI`nin değeri kurar: açma da yalnız o satırdır. R2 bellektedir; ağ yoktur. Kayıtlar, adlar ve özet sentetiktir.

import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../../src/arsiv/normal";
import { doktrinAra, doktrinOnbelleginiBosalt } from "../../src/doktrin/ara";
import { DEPO_ONEKI, type DepoKaydi, type EkDepo } from "../../src/doktrin/depo-tipi";
import { ekDepoAnahtari, OPENAIRE_KAYIT_AZAMI, YIL_DILIMLERI, type OpenaireDilimi } from "../../src/doktrin/openaire";
import { doktrinDeposunuTazele } from "../../src/doktrin/topla";
import type { Env } from "../../src/env";
import { DOKTRIN_CRONU, zamanlanmisKur } from "../../src/zamanlanmis";

const durum = vi.hoisted(() => ({ dilimler: [] as readonly { ad: string; bas: number; bit: number }[] }));
vi.mock("../../src/doktrin/openaire", async (asil) => {
  const m = await asil<typeof import("../../src/doktrin/openaire")>();
  return Object.defineProperty({ ...m }, "OPENAIRE_DILIMLERI", { enumerable: true, get: () => durum.dilimler });
});

// Gerçek işlev çalışır; bir test yalnız dönüşünü değiştirir.
vi.mock("../../src/doktrin/topla", async (asil) => {
  const m = await asil<typeof import("../../src/doktrin/topla")>();
  return { ...m, doktrinDeposunuTazele: vi.fn(m.doktrinDeposunuTazele) };
});

const GUN_2 = Date.parse("2026-12-02T02:50:00Z");
const ANA = `${DEPO_ONEKI}2026-12.json.gz`;
const [GELECEK, YENI, ORTA, ESKI] = YIL_DILIMLERI as [OpenaireDilimi, OpenaireDilimi, OpenaireDilimi, OpenaireDilimi];

const kayit = (baslik: string, yil: number | null = 2015, ek: Partial<DepoKaydi> = {}): DepoKaydi => {
  const doi = `10.99999/${baslik.length}.${yil}.${ek.kaynak ?? "crossref"}`;
  return { baslik, yazarlar: ["Deneme1 Yazar1"], dergi: "Deneme Hukuk Dergisi", yil, cilt: null, sayi: null, doi, link: `https://doi.org/${doi}`, lisans: null, kaynak: "crossref", kok: kokMetin(normalMetin(baslik)), ...ek };
};
const ek = (baslik: string, yil: number | null = 2015, digeri: Partial<DepoKaydi> = {}): DepoKaydi => kayit(baslik, yil, { kaynak: "openaire", ...digeri });
const depo = (kayitlar: DepoKaydi[], digeri: Partial<EkDepo> = {}) => gzipSync(JSON.stringify({ surum: 1, ay: "2026-12", toplanma_tarihi: "2026-12-01", kokleyici_surumu: KOKLEYICI_SURUMU, eksik_dergiler: [], kayitlar, ...digeri }));

let nesneler: Map<string, Uint8Array>;
let cagrilar: string[];
const kova = {
  head: async (k: string) => (nesneler.has(k) ? { key: k } : null),
  get: async (k: string) => {
    cagrilar.push(`get ${k}`);
    const b = nesneler.get(k);
    return b === undefined ? null : { key: k, size: b.byteLength, etag: "e", body: new Response(b as Uint8Array<ArrayBuffer>).body };
  },
  put: async (k: string, b: Uint8Array) => (nesneler.set(k, b), { key: k }),
  list: async ({ prefix }: { prefix: string }) => (cagrilar.push("list"), { objects: [...nesneler.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
};
const deyim = { bind: () => deyim, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 1 } }) };
const d1 = { prepare: () => deyim, batch: async (l: unknown[]) => l.map(() => ({ meta: { changes: 1 } })) };
const ENV = { ARSIV_PAKET: kova, ARSIV_SICAK: d1, UA_ILETISIM: "https://hukuk.example/hakkinda" } as unknown as Env;

let simdi = GUN_2;
const baglam = { env: ENV, saat: () => new Date(simdi) } as unknown as ArsivBaglami;
const ara = async (konu: string): Promise<string[]> => {
  const s = await doktrinAra(baglam, konu);
  expect(s.basarisiz).toBeNull();
  return s.makaleler.map((m) => `${m.kaynak} ${m.baslik}`);
};
async function cron(): Promise<void> {
  const bekleyenler: Promise<unknown>[] = [];
  const saat = { simdi: () => simdi, bekle: async (ms: number) => void (simdi += ms) };
  await zamanlanmisKur({ saat })({ cron: DOKTRIN_CRONU } as ScheduledController, ENV, { waitUntil: (s: Promise<unknown>) => void bekleyenler.push(s) } as unknown as ExecutionContext);
  await Promise.all(bekleyenler);
}

let gunluk: string[];
let istekler: URL[];
beforeEach(() => {
  simdi = GUN_2;
  nesneler = new Map([[ANA, depo([kayit("Tahliye Taahhüdünün Geçerliliği", 2016), kayit("Vergi Mahremiyeti", 2003)])]]);
  cagrilar = [];
  gunluk = [];
  istekler = [];
  durum.dilimler = YIL_DILIMLERI;
  doktrinOnbelleginiBosalt();
  for (const y of ["log", "error"] as const) vi.spyOn(console, y).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(String).join(" ")));
  vi.stubGlobal("fetch", async (adres: string) => {
    istekler.push(new URL(adres));
    const results = [
      { id: "1", mainTitle: "Tahliye Taahhüdünde İrade Bozukluğu", authors: [], descriptions: ["SENTETIK OZET METNI"], publicationDate: "2022-01-01", container: { name: "Deneme Hukuk Mecmuası" }, pids: [], instances: [{ type: "Article", urls: ["https://dergipark.org.tr/deneme/1"] }] },
      { id: "2", mainTitle: "TAHLİYE TAAHHÜDÜNÜN GEÇERLİLİĞİ", authors: [], publicationDate: "2016-01-01", container: { name: "Deneme Hukuk Mecmuası" }, pids: [], instances: [{ type: "Article", urls: ["https://dergipark.org.tr/deneme/2"] }] },
    ];
    return new Response(JSON.stringify({ header: { numFound: 2, nextCursor: null }, results }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("cron", () => {
  test("ana_depo_guncelse_bir_dilim_toplanir_ve_aranir", async () => {
    await cron();
    expect(istekler.map((a) => [a.hostname, a.searchParams.get("fromPublicationDate")])).toEqual([["api.openaire.eu", `${ORTA.bas}-01-01`]]); // ayın ikinci günü, ikinci dilim
    const yazilan = gunzipSync(nesneler.get(ekDepoAnahtari(ORTA))!).toString("utf8");
    expect((JSON.parse(yazilan) as EkDepo).kayitlar.map((k) => k.baslik)).toEqual(["Tahliye Taahhüdünde İrade Bozukluğu"]); // öbürü ana depoda var
    expect(yazilan + gunluk.join()).not.toContain("SENTETIK OZET");
    expect(await ara("tahliye taahhüdü")).toEqual(["crossref Tahliye Taahhüdünün Geçerliliği", "openaire Tahliye Taahhüdünde İrade Bozukluğu"]);
  });

  test("baslamamis_yilin_dilimi_istenmez", async () => {
    expect(GELECEK.bas).toBe(2027);
    durum.dilimler = [GELECEK];
    await cron();
    expect([istekler, nesneler.size]).toEqual([[], 1]);
    simdi = Date.parse("2027-01-02T02:50:00Z");
    nesneler.set(`${DEPO_ONEKI}2027-01.json.gz`, depo([kayit("Vergi Mahremiyeti")], { ay: "2027-01" }));
    await cron();
    expect(istekler.map((a) => a.searchParams.get("fromPublicationDate"))).toEqual(["2027-01-01"]);
  });

  test("crossref_gecesinde_calismaz", async () => {
    nesneler.clear(); // bu ayın deposu yok: Crossref'e gidilir ve yanıtı bozuk bulunur
    await cron();
    expect(new Set(istekler.map((a) => a.hostname))).toEqual(new Set(["api.crossref.org"]));
    expect(nesneler.size).toBe(0);
    // Depo bu gece yazıldıysa da: aylık toplama süreyi zaten kullanmıştır.
    nesneler.set(ANA, depo([kayit("Vergi Mahremiyeti")]));
    istekler = [];
    for (const sonuc of ["yazildi", "yetersiz", "atlandi"] as const) {
      vi.mocked(doktrinDeposunuTazele).mockResolvedValueOnce(sonuc);
      await cron();
      expect([istekler, [...nesneler.keys()]], sonuc).toEqual([[], [ANA]]);
    }
  });

  test("dilim_dusunce_sabit_satir", async () => {
    nesneler.set(ANA, new Uint8Array([1]));
    await cron();
    expect(gunluk).toEqual([JSON.stringify({ olay: "openaire_toplama_hatasi" })]);
  });

  test("kapaliyken_istek_gitmez_ek_depo_okunmaz", async () => {
    nesneler.set(ekDepoAnahtari(ORTA), depo([ek("Tahliye Taahhüdünde Şekil")]));
    durum.dilimler = [];
    await cron();
    expect([istekler, cagrilar, gunluk]).toEqual([[], [], []]);
    expect(await ara("tahliye taahhüdü")).toEqual(["crossref Tahliye Taahhüdünün Geçerliliği"]);
    expect(cagrilar).toEqual(["list", `get ${ANA}`]);
  });
});

describe("arama", () => {
  test("ek_depolar_ana_depoyla_aranir_yinelenmez", async () => {
    nesneler.set(ekDepoAnahtari(YENI), depo([ek("Tahliye Taahhüdünde Şekil", 2024), ek("Tahliye taahhüdünün geçerliliği!", 2016, { doi: null })]));
    nesneler.set(ekDepoAnahtari(ESKI), depo([ek("Tahliye Taahhüdünde Şekil", 2021, { doi: "10.99999/25.2024.OPENAIRE" }), ek("Tahliye Taahhüdü ve İcra", 2021)], { ay: "2026-11" }));
    nesneler.set(`${ekDepoAnahtari(YENI)}.yedek`, new Uint8Array([1])); // listede olmayan nesne okunmaz
    expect(await ara("tahliye taahhüdü")).toEqual(["crossref Tahliye Taahhüdünün Geçerliliği", "openaire Tahliye Taahhüdünde Şekil", "openaire Tahliye Taahhüdü ve İcra"]);
    expect(cagrilar.filter((c) => c === "list")).toHaveLength(1);
    expect(cagrilar).toHaveLength(4);
    expect((await doktrinAra(baglam, "tahliye taahhüdü")).depo_tarihi).toBe("2026-12-01");
    expect(cagrilar).toHaveLength(4); // önbellek
  });

  test("esit_puanda_ana_depo_once", async () => {
    const ana = [2014, 2015, 2016, 2017, 2018].map((yil) => kayit(`İş Kazası Tazminatı ${yil}`, yil));
    nesneler.set(ANA, depo([...ana, kayit("Vergi Mahremiyeti", 2003)]));
    nesneler.set(ekDepoAnahtari(YENI), depo([2020, 2021, 2022, 2023, 2024].map((yil) => ek(`İş Kazası Bildirimi ${yil}`, yil))));
    expect(await ara("iş kazası")).toEqual([2018, 2017, 2016, 2015, 2014].map((yil) => `crossref İş Kazası Tazminatı ${yil}`));
    // Yalnız eşitlikte: konuya daha çok uyan ek künye öndedir. Ana depo beşi doldurmuyorsa yer ek künyelerindir, yeniden eskiye.
    expect((await ara("iş kazası bildirimi"))[0]).toBe("openaire İş Kazası Bildirimi 2024");
    doktrinOnbelleginiBosalt();
    nesneler.set(ANA, depo(ana.slice(0, 2)));
    expect(await ara("iş kazası")).toEqual(["crossref İş Kazası Tazminatı 2015", "crossref İş Kazası Tazminatı 2014", ...[2024, 2023, 2022].map((yil) => `openaire İş Kazası Bildirimi ${yil}`)]);
  });

  // Ana depo her ay yenilenir, ek dilim ondan eski olabilir: derginin yılı ana depoya sonradan girdiyse DOI'siz ek künye aramada da düşer.
  test("dergisinin_yili_ana_depodaysa_doisiz_ek_kunye_aranmaz", async () => {
    nesneler.set(ekDepoAnahtari(YENI), depo([ek("Tahliye Taahhüdü", 2017, { doi: null, link: "https://hdl.handle.net/1/1" }), ek("Tahliye Taahhüdü", 2021, { doi: null, link: "https://hdl.handle.net/1/2" })]));
    expect((await doktrinAra(baglam, "tahliye taahhüdü")).makaleler.map((m) => [m.kaynak, m.yil])).toEqual([["crossref", 2016], ["openaire", 2021]]);
  });

  test("kokleyici_surumu_her_depoda_ayri_bakilir", async () => {
    nesneler.set(ekDepoAnahtari(YENI), depo([ek("Kefalet Sözleşmesinde Şekil", 2024, { kok: "eskikok" })], { kokleyici_surumu: "eski@0" }));
    expect(await ara("kefalet şekil")).toEqual(["openaire Kefalet Sözleşmesinde Şekil"]);
  });

  test("openaire_dusse_de_arama_calisir", async () => {
    nesneler.set(ekDepoAnahtari(ORTA), depo([ek("Tahliye Taahhüdünde Şekil", 2022)]));
    for (const bozuk of [new Uint8Array([1, 2]), gzipSync("{"), gzipSync("null"), depo([null as never]), depo([], { surum: 2 as never })]) {
      doktrinOnbelleginiBosalt();
      gunluk = [];
      nesneler.set(ekDepoAnahtari(YENI), bozuk);
      expect(await ara("tahliye taahhüdü")).toEqual(["crossref Tahliye Taahhüdünün Geçerliliği", "openaire Tahliye Taahhüdünde Şekil"]);
      expect(gunluk.map((g) => (JSON.parse(g) as { olay: string }).olay)).toEqual(["openaire_deposu_okunamadi"]);
    }
    // Eksik dizin bir saat değil, beş dakika tutulur.
    nesneler.set(ekDepoAnahtari(YENI), depo([ek("Tahliye Taahhüdü ve İcra", 2024)]));
    simdi += 299_999;
    expect(await ara("tahliye taahhüdü")).toHaveLength(2);
    simdi += 1;
    expect(await ara("tahliye taahhüdü")).toHaveLength(3);
    simdi += 3_599_999;
    cagrilar = [];
    await ara("tahliye taahhüdü");
    expect(cagrilar).toEqual([]);
  });

  test("kayit_azami_en_eski_yillari_dusurur", async () => {
    const cok = (n: number, yil: number): DepoKaydi[] => Array.from({ length: n }, (_, i) => ek(`Deneme ${yil} ${i}`, yil, { doi: `10.99999/${yil}.${i}` }));
    nesneler.set(ekDepoAnahtari(ESKI), depo([ek("Kefalet Sözleşmesinde Şekil", 2021), ek("Kefalet Sözleşmesinde Rıza", 2020), ek("Kefalet Sözleşmesinde Süre", 2019)]));
    nesneler.set(ekDepoAnahtari(YENI), depo(cok(OPENAIRE_KAYIT_AZAMI - 1, 2024)));
    expect(await ara("kefalet sözleşmesi")).toEqual(["openaire Kefalet Sözleşmesinde Şekil"]);
    expect(gunluk).toEqual([JSON.stringify({ olay: "openaire_kayit_azami", alinan: OPENAIRE_KAYIT_AZAMI, atilan: 2 })]);
  });
});
