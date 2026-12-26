// Konu aramasında kanunun konuyla eşleşen öbür maddeleri (`kanunIci`): bugünkü kelime sorgusunun aynı eşleşmesinden, ikinci arama yapılmadan. İlk 50 parça ve sırası değişmez; yeni sorgu düşerse bugünkü sorgu bir kez koşar.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ADAY_SAYISI, arsivAra, FTS_SQL_KANUN, FTS_SQL_KANUN_ICI, FTS_SQL_TUR, KANUN_ICI_KANUN_AZAMI, KANUN_ICI_PARCA_AZAMI, type ArsivAramaGirdisi } from "../../src/arsiv/ara";
import { donemBasi } from "../../src/arsiv/kota";
import { arsivMevzuatAra } from "../../src/arsiv/mevzuat-kolu";
import { ftsSorgusu } from "../../src/arsiv/normal";
import { D1_OKUMA_TAHMINI_FTS, D1_OKUMA_TAHMINI_FTS_KANUN_ICI, D1_OKUMA_TAVANI_AYLIK } from "../../src/arsiv/tipler";
import { vektorle } from "../../src/arsiv/vektor";
import { baglamEnv, DB, hataliDb, kanun, karar, SAAT, sahteBaglam, temizle, yazBelge, type SahteBaglam } from "./sicak-ortak";

let satirlar: Array<Record<string, unknown>>;
beforeEach(async () => {
  await temizle();
  satirlar = [];
  vi.spyOn(console, "log").mockImplementation((x: unknown) => void satirlar.push(JSON.parse(String(x)) as Record<string, unknown>));
});
afterEach(() => void vi.restoreAllMocks());

const yalniz = { vektorle: false };
const TBK = "tr://kanun/6098";
const YENI_SORGU = /row_number\(\) OVER/;
const ZURAFA: ArsivAramaGirdisi = { metin: "zürafa", tur: "mevzuat" };
const dolgu = (n: number): string => "dolgu sözcüğü ".repeat(n);
const maddeler = (n: number, soz = "Zürafa"): string => Array.from({ length: n }, (_, i) => `MADDE ${i + 1} – ${soz}.`).join("\n");
const sayilar = (n: number, bas = 1): string[] => Array.from({ length: n }, (_, i) => `${bas + i}`);
/** Zürafayı uzun maddelerinde anan 6098 ile onu tek sözcükle anan, puanları eşit `n` kanun: 6098'in parçaları genel sıranın sonundadır. */
async function yaz(ab: SahteBaglam, n: number): Promise<void> {
  await yazBelge(ab, kanun("6098"), `TÜRK BORÇLAR KANUNU\n${[1, 2, 3].map((i) => `MADDE ${i} – Zürafa ${dolgu(20 * i)}.`).join("\n")}\nMADDE 4 – Başka hüküm.`, yalniz);
  for (let i = 1; i <= n; i++) await yazBelge(ab, kanun(`${3000 + i}`), "MADDE 1 – Zürafa.", yalniz);
}
/** Koşan kelime sorgularını (`parca_fts MATCH`) sırasıyla kaydeden, gerçek D1'e giden sarmalayıcı. */
function izle(gercek: D1Database = DB): { db: D1Database; ftsler: string[] } {
  const ftsler: string[] = [];
  const db = new Proxy(gercek, {
    get(hedef, ad) {
      if (ad === "prepare") return (sql: string) => (/parca_fts MATCH/.test(sql) && ftsler.push(sql), hedef.prepare(sql));
      const v = Reflect.get(hedef, ad, hedef);
      return typeof v === "function" ? v.bind(hedef) : v;
    },
  });
  return { db, ftsler };
}
/** `kanunIci` ayrılmış sonuç ve harita (düz dizi). */
const ayir = ({ kanunIci, ...kalan }: Awaited<ReturnType<typeof arsivAra>>) => ({ kalan, harita: kanunIci === undefined ? undefined : [...kanunIci].map(([k, m]) => [k, ...m]) });
const kullanilan = async (): Promise<number> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_okunan_satir'").first<number>("kullanilan")) ?? 0;
const sayaciDoldur = async (kalan = 0): Promise<unknown> =>
  DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_okunan_satir', ?1, ?2)").bind(donemBasi("d1_okunan_satir", SAAT), D1_OKUMA_TAVANI_AYLIK - kalan).run();
const aramaOlaylari = (): Array<Record<string, unknown>> => satirlar.filter((s) => s["olay"] === "arsiv_ara");
/** Parçaların `rowid`lerini ters çevirir (içerik ve `sira` aynı): eşit puanda sıranın `rowid`den geldiği görülür. */
async function rowidleriCevir(): Promise<void> {
  const { results } = await DB.prepare("SELECT rowid AS rid, belge_kimlik, sira, madde_no, ham, normal, kok FROM parca ORDER BY rowid").all<Record<string, string | number | null>>();
  const enBuyuk = Math.max(...results.map((r) => r["rid"] as number));
  await DB.prepare("DELETE FROM parca").run();
  await DB.batch(results.map((r) => DB.prepare("INSERT INTO parca (rowid, belge_kimlik, sira, madde_no, ham, normal, kok) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)").bind(enBuyuk + 1 - (r["rid"] as number), r["belge_kimlik"], r["sira"], r["madde_no"], r["ham"], r["normal"], r["kok"])));
}

describe("arsivAra: `kanunIci`", () => {
  test("ilk_50_ve_sirasi_ayni_fts_bir_kez", async () => {
    const { db, ftsler } = izle();
    const ab = sahteBaglam({ env: baglamEnv(db) });
    await yaz(ab, ADAY_SAYISI + 2);
    const onsuz = await arsivAra(ab, ZURAFA);
    expect(ftsler.splice(0)).toEqual([FTS_SQL_TUR]);
    const { kalan, harita } = ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true }));
    expect(ftsler).toEqual([FTS_SQL_KANUN_ICI]);
    expect(harita).toHaveLength(KANUN_ICI_KANUN_AZAMI);
    expect([kalan.isabetler, kalan.digerParcalar, kalan.uyarilar]).toEqual([onsuz.isabetler, onsuz.digerParcalar, onsuz.uyarilar]);
    expect(kalan).toEqual(onsuz);
    expect(onsuz.isabetler.length).toBeGreaterThan(0);
  });

  test("anlam aramasıyla ve vektörsüz belgelerle birleşen sonuç da aynıdır", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 4);
    await yazBelge(ab, kanun("4857"), `Zürafa bakımı\nMADDE 1 – ${dolgu(10)}uygulanır.\nMADDE 2 – Zürafa bakımı.\nMADDE 3 – Deve.`);
    expect(await vektorle(ab, "tr://kanun/4857")).toBe("tamam");
    for (const metin of ["zürafa", "zürafa bakımı", "dolgu sözcüğü"]) {
      const { kalan, harita } = ayir(await arsivAra(ab, { metin, tur: "mevzuat", kanunIci: true }));
      expect(kalan, metin).toEqual(await arsivAra(ab, { metin, tur: "mevzuat" }));
      expect(harita, metin).toBeDefined();
    }
  });

  test("maddeler_bm25_sirasinda", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 2);
    const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    expect(s.kanunIci!.get(TBK)).toEqual(["1", "2", "3"]);
    // Sıra maddenin kanundaki yeri değil puanıdır: en kısa madde en iyisidir.
    await yazBelge(ab, kanun("4857"), [30, 5, 60, 0].map((n, i) => `MADDE ${i + 1} – Zürafa ${dolgu(n)}.`).join("\n"), yalniz);
    expect((await arsivAra(ab, { ...ZURAFA, kanunIci: true })).kanunIci!.get("tr://kanun/4857")).toEqual(["4", "2", "1", "3"]);
  });

  test("en_cok_12_kanun_20_parca", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 14);
    const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    expect([KANUN_ICI_KANUN_AZAMI, KANUN_ICI_PARCA_AZAMI]).toEqual([12, 20]);
    expect([...s.kanunIci!.keys()]).toEqual(sayilar(12, 3001).map((n) => `tr://kanun/${n}`)); // 6098 kelime sırasında sonuncu
    await temizle();
    await yazBelge(ab, kanun("6098"), Array.from({ length: 25 }, (_, i) => `MADDE ${i + 1} – Zürafa ${dolgu(i)}.`).join("\n"), yalniz);
    expect(ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true })).harita).toEqual([[TBK, ...sayilar(20)]]);
  });

  test("12 kanun puana göre seçilir ve o sırayla gelir: kimliği ya da arşive giriş sırası önde olan değil", async () => {
    const ab = sahteBaglam();
    for (let i = 1; i <= 14; i++) await yazBelge(ab, kanun(`${3000 + i}`), `MADDE 1 – Zürafa ${dolgu(2 * (14 - i))}.`, yalniz); // en iyisi son yazılan 3014, en kötüsü 3001
    const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    expect([...s.kanunIci!.keys()]).toEqual(sayilar(12, 3003).reverse().map((n) => `tr://kanun/${n}`));
    expect([...s.kanunIci!.keys()]).toEqual(s.isabetler.slice(0, 12).map((i) => i.belge_kimlik));
  });

  test("20'den çok maddesi eşleşen kanunda en iyi 20 madde gelir, en iyisi önce: kanundaki ilk 20 değil", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), Array.from({ length: 25 }, (_, i) => `MADDE ${i + 1} – Zürafa ${dolgu(24 - i)}.`).join("\n"), yalniz); // en iyisi son madde
    expect(ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true })).harita).toEqual([[TBK, ...sayilar(20, 6).reverse()]]);
  });

  test("kanunun yeri en iyi maddesininkidir: en kötü eşleşme de onun olsa ilk 12'den düşmez", async () => {
    const ab = sahteBaglam();
    for (let i = 1; i <= 13; i++) await yazBelge(ab, kanun(`${3000 + i}`), `MADDE 1 – Zürafa ${dolgu(i)}.`, yalniz);
    await yazBelge(ab, kanun("6098"), `MADDE 1 – Zürafa.\nMADDE 2 – Zürafa ${dolgu(60)}.`, yalniz);
    expect(ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true })).harita).toEqual([[TBK, "1", "2"], ...sayilar(11, 3001).map((n) => [`tr://kanun/${n}`, "1"])]);
  });

  test("en iyi puanı eşit 12'den çok kanunda kelime sırasının ilk 12'si seçilir: listenin ilk kaydı haritadadır", async () => {
    const ab = sahteBaglam();
    for (let i = 13; i >= 1; i--) await yazBelge(ab, kanun(`${3000 + i}`), `MADDE 1 – Zürafa ${dolgu(9)}.\nMADDE 2 – Zürafa.`, yalniz); // ilk yazılan 3013 kelime sırasında birinci, kimlik sırasında sonuncu
    const bak = async (sira: string[]): Promise<void> => {
      const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
      expect(s.isabetler.map((i) => i.belge_kimlik)).toEqual(sira.map((n) => `tr://kanun/${n}`));
      expect(ayir(s).harita).toEqual(sira.slice(0, 12).map((n) => [`tr://kanun/${n}`, "2", "1"]));
    };
    await bak(sayilar(13, 3001).reverse());
    await rowidleriCevir();
    await bak(sayilar(13, 3001));
  });

  test("kanunun ilk 50 parçaya giremeyen maddeleri de gelir; ilk 50'de hiç parçası olmayan kanun gelmez", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("4857"), `MADDE 1 – Zürafa.\nMADDE 2 – Zürafa ${dolgu(40)}.`, yalniz);
    await yazBelge(ab, kanun("5237"), maddeler(ADAY_SAYISI, "Zürafa bir"), yalniz);
    await yazBelge(ab, kanun("6098"), `MADDE 1 – Zürafa ${dolgu(80)}.`, yalniz);
    const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    expect([...s.isabetler, ...(s.digerParcalar ?? [])].filter((i) => i.belge_kimlik === "tr://kanun/4857").map((i) => i.madde_no)).toEqual(["1"]);
    expect(ayir(s).harita).toEqual([["tr://kanun/4857", "1", "2"], ["tr://kanun/5237", ...sayilar(20)]]);
  });

  test("eşit puanlı parçalarda sıra parçanın yeridir: ilk 50 de kanunun maddeleri de her koşuda aynıdır", async () => {
    const ab = sahteBaglam();
    for (const no of ["3001", "3002", "3003"]) await yazBelge(ab, kanun(no), maddeler(25), yalniz); // 75 eşit puan: ilk 50 yalnız iki kanundandır
    const ilk = ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true }));
    expect(ilk.harita).toEqual([["tr://kanun/3001", ...sayilar(20)], ["tr://kanun/3002", ...sayilar(20)]]);
    expect(ilk.kalan).toEqual(await arsivAra(ab, ZURAFA));
    expect(ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true }))).toEqual(ilk);
    await rowidleriCevir();
    const ters = ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true }));
    const sondan = sayilar(20, 6).reverse(); // 25, 24, … 6
    expect(ters.harita).toEqual([["tr://kanun/3003", ...sondan], ["tr://kanun/3002", ...sondan]]);
    expect(ters.kalan).toEqual(await arsivAra(ab, ZURAFA));
  });

  test("birkaç parçaya bölünmüş madde bir kez, en iyi parçasının yerinde yazılır", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), `MADDE 1 – Zürafa ${dolgu(3)}.\nMADDE 2 – ${"Zürafa boynu uzun olan bir hayvandır. ".repeat(600)}\nMADDE 3 – Zürafa.\nMADDE 4 – Zürafa ${dolgu(6)}.`, yalniz);
    expect(await DB.prepare("SELECT count(*) AS n FROM parca WHERE madde_no = '2'").first("n")).toBeGreaterThan(1); // önkoşul: madde gerçekten bölündü
    const uzunlu = (await arsivAra(ab, { ...ZURAFA, kanunIci: true })).kanunIci!.get(TBK)!;
    expect([...uzunlu].sort()).toEqual(["1", "2", "3", "4"]);
    // İyi parçası önde, kötüsü sonda olan madde: yeri iyisininkidir.
    await DB.prepare("UPDATE parca SET madde_no = '3' WHERE madde_no = '4'").run();
    await DB.prepare("DELETE FROM parca WHERE madde_no = '2'").run();
    expect((await arsivAra(ab, { ...ZURAFA, kanunIci: true })).kanunIci!.get(TBK)).toEqual(["3", "1"]);
  });

  test("madde numarası olmayan parça listeye girmez; bütün eşleşmeleri böyle olan kanun da, hiç eşleşme yoksa alan da yoktur", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), "ZÜRAFA KANUNU\nMADDE 1 – Zürafa bakımı.\nMADDE 2 – Zürafa bakımı ve beslenmesi.", yalniz);
    await yazBelge(ab, kanun("3001"), "ZÜRAFA CETVELİ\nMADDE 1 – Deve.", yalniz);
    expect((await DB.prepare("SELECT belge_kimlik FROM parca WHERE madde_no IS NULL ORDER BY rowid").all()).results).toHaveLength(2); // önkoşul: iki kanunun da numarasız ilk parçası var
    const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    expect(s.isabetler.map((i) => i.belge_kimlik).sort()).toEqual(["tr://kanun/3001", TBK]);
    expect(ayir(s).harita).toEqual([[TBK, "1", "2"]]);
    await DB.prepare("UPDATE parca SET madde_no = '' WHERE madde_no = '1'").run(); // boş dizgi de numara değildir
    expect(ayir(await arsivAra(ab, { ...ZURAFA, kanunIci: true })).harita).toEqual([[TBK, "2"]]);
    await DB.prepare("UPDATE parca SET madde_no = NULL").run();
    const numarasiz = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    expect(numarasiz.isabetler).toHaveLength(2);
    expect(numarasiz).not.toHaveProperty("kanunIci");
    for (const metin of ["gergedan", "", null]) expect(await arsivAra(ab, { metin, tur: "mevzuat", kanunIci: true }), `${metin}`).not.toHaveProperty("kanunIci");
  });

  test("istenmezse_alan_yok", async () => {
    const { db, ftsler } = izle();
    const ab = sahteBaglam({ env: baglamEnv(db) });
    await yaz(ab, 2);
    expect(await arsivAra(ab, ZURAFA)).not.toHaveProperty("kanunIci");
    expect(ftsler.splice(0)).toEqual([FTS_SQL_TUR]);
    // Anılan kanunun kendi yolu vardır: `kanunIci` orada hiçbir şeyi değiştirmez.
    const kanunlu = await arsivAra(ab, { ...ZURAFA, kanun: TBK, kanunIci: true });
    expect(kanunlu).not.toHaveProperty("kanunIci");
    expect(ftsler.splice(0)).toEqual([FTS_SQL_KANUN]);
    expect(kanunlu).toEqual(await arsivAra(ab, { ...ZURAFA, kanun: TBK }));
    expect(kanunlu.kanunParcalari).toHaveLength(3);
    const { db: hatali, vurulan } = hataliDb(DB, /parca_fts MATCH/);
    expect((await arsivAra(sahteBaglam({ env: baglamEnv(hatali) }), { ...ZURAFA, kanun: TBK, kanunIci: true })).uyarilar).toEqual(["arsiv_kolu_hata/fts"]);
    expect(vurulan.sayi).toBe(1); // düşen kanun sorgusu yeniden denenmez
  });

  test("yalnız mevzuat aramasındadır", async () => {
    const ab = sahteBaglam();
    for (const tur of ["karar", "rg", undefined] as const) await expect(arsivAra(ab, { metin: "zürafa", ...(tur === undefined ? {} : { tur }), kanunIci: true }), `${tur}`).rejects.toThrow(RangeError);
  });

  test("yeni_sorgu_duserse_arama_eskisi_gibi_doner", async () => {
    const saglam = sahteBaglam();
    await yaz(saglam, ADAY_SAYISI + 2);
    const beklenen = await arsivAra(saglam, ZURAFA);
    const { db: hatali, vurulan } = hataliDb(DB, YENI_SORGU);
    const { db, ftsler } = izle(hatali);
    const ab = sahteBaglam({ env: baglamEnv(db) });
    await DB.prepare("DELETE FROM kota").run();
    satirlar = [];
    const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    expect(s).toEqual(beklenen);
    expect(s).not.toHaveProperty("kanunIci");
    expect(s.uyarilar).toEqual([]);
    expect(vurulan.sayi).toBe(1);
    expect(ftsler).toEqual([FTS_SQL_KANUN_ICI, FTS_SQL_TUR]);
    // Düşen sorgunun kaç satır okuduğu bilinmez, ayırması kalır; ikincisi kendi ayırmasını gerçekle uzlaştırır.
    expect(await kullanilan()).toBeGreaterThan(D1_OKUMA_TAHMINI_FTS_KANUN_ICI);
    expect(await kullanilan()).toBeLessThan(D1_OKUMA_TAHMINI_FTS_KANUN_ICI + D1_OKUMA_TAHMINI_FTS);
    expect(aramaOlaylari()).toEqual([expect.objectContaining({ kanun_ici: 0, kanun_ici_hata: 1, fts: ADAY_SAYISI })]);
  });

  test("bugünkü sorgu da düşerse uyarı bugünküdür ve üçüncü kez denenmez", async () => {
    await yaz(sahteBaglam(), 2);
    const { db: hatali, vurulan } = hataliDb(DB, /parca_fts MATCH/);
    const { db, ftsler } = izle(hatali);
    const s = await arsivAra(sahteBaglam({ env: baglamEnv(db) }), { ...ZURAFA, kanunIci: true });
    expect(s.uyarilar).toEqual(["arsiv_kolu_hata/fts"]);
    expect(s).not.toHaveProperty("kanunIci");
    expect([vurulan.sayi, ftsler]).toEqual([2, [FTS_SQL_KANUN_ICI, FTS_SQL_TUR]]);
    expect(aramaOlaylari()[0]).toMatchObject({ kanun_ici: 0, kanun_ici_hata: 1 });
  });

  test("yeni sorgu süre dolduktan sonra düşerse bugünkü sorgu koşmaz: sonucunu bekleyen yoktur", async () => {
    await yaz(sahteBaglam(), 2);
    const { db: izlenen, ftsler } = izle();
    const db = new Proxy(izlenen, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (YENI_SORGU.test(sql) ? (hedef.prepare(sql), { bind: () => ({ all: () => new Promise((_, red) => setTimeout(() => red(new Error("gec_hata")), 250)) }) }) : hedef.prepare(sql));
        const v = Reflect.get(hedef, ad, hedef);
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const ab = sahteBaglam({ env: baglamEnv(db) });
    const surenler: Promise<unknown>[] = [];
    ab.arkaPlan = (is) => void surenler.push(is);
    const s = await arsivAra(ab, { ...ZURAFA, kanunIci: true }, 50);
    expect(s.uyarilar).toContain("arsiv_kolu_hata/fts_zaman_asimi");
    expect(await kullanilan()).toBe(D1_OKUMA_TAHMINI_FTS_KANUN_ICI); // ön ayırma yeni sorgunun kendi tahminidir
    await Promise.all(surenler);
    await new Promise((coz) => setTimeout(coz, 100));
    expect(ftsler).toEqual([FTS_SQL_KANUN_ICI]);
    expect(await kullanilan()).toBe(D1_OKUMA_TAHMINI_FTS_KANUN_ICI);
  });

  test("kota_doluysa_yeniden_denenmez", async () => {
    await yaz(sahteBaglam(), 2);
    expect(D1_OKUMA_TAHMINI_FTS_KANUN_ICI).toBe(490_000);
    // İkinci durumda bugünkü sorgunun payı duruyor, yeni sorgununki yok: o da «dolu»dur, bugünkü sorguyla yeniden denenmez.
    for (const kalan of [0, D1_OKUMA_TAHMINI_FTS_KANUN_ICI - 1]) {
      await sayaciDoldur(kalan);
      const { db, ftsler } = izle();
      const s = await arsivAra(sahteBaglam({ env: baglamEnv(db) }), { ...ZURAFA, kanunIci: true });
      expect(s.uyarilar, `${kalan}`).toEqual(["arsiv_kolu_atlandi/okuma_kotasi"]);
      expect(s, `${kalan}`).not.toHaveProperty("kanunIci");
      expect(ftsler, `${kalan}`).toEqual([]);
      expect(await kullanilan(), `${kalan}`).toBe(D1_OKUMA_TAVANI_AYLIK - kalan);
    }
    expect(aramaOlaylari().map((o) => o["kanun_ici_hata"])).toEqual([0, 0]);
  });

  test("günlüğe yalnız kanun sayısı ve düşme bilgisi eklenir", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 2);
    await arsivAra(ab, { ...ZURAFA, kanunIci: true });
    await arsivAra(ab, ZURAFA);
    const [istenen, istenmeyen] = aramaOlaylari();
    expect(istenen).toMatchObject({ kanun_ici: 3, kanun_ici_hata: 0 });
    expect(istenmeyen).toMatchObject({ kanun_ici: 0, kanun_ici_hata: 0 });
    expect(istenen!["fts_rows_read"]).toBeGreaterThan(0);
    expect(JSON.stringify(istenen)).not.toMatch(/zürafa|6098/u);
  });
});

describe("FTS_SQL_KANUN_ICI", () => {
  const TUR_BAGLARI = ["mevzuat", 1, ADAY_SAYISI, 800] as const;

  test("sorgu_plani", async () => {
    await yaz(sahteBaglam(), 1);
    const { results } = await DB.prepare(`EXPLAIN QUERY PLAN ${FTS_SQL_KANUN_ICI}`).bind('kok:"kira"', ...TUR_BAGLARI, KANUN_ICI_KANUN_AZAMI, KANUN_ICI_PARCA_AZAMI).all<{ detail: string }>();
    const plan = results.map((r) => r.detail).join("\n");
    expect(plan.match(/SCAN parca_fts VIRTUAL TABLE INDEX 0:M/g)).toHaveLength(1);
    expect(plan.match(/parca_fts/g)).toHaveLength(1);
    expect(plan).not.toMatch(/INDEX \d+:=/);
    expect(plan).toMatch(/SEARCH kp USING COVERING INDEX sqlite_autoindex_parca_1 \(belge_kimlik=\?\)/);
    expect(plan).not.toMatch(/SCAN (p|kp|pp|b|bb)\b/);
  });

  test("ilk 50 satır `FTS_SQL_TUR`unkinin aynısıdır; ek okuma eşleşmelerle sınırlıdır, arşivin geri kalanıyla büyümez", async () => {
    const ab = sahteBaglam();
    await yaz(ab, ADAY_SAYISI + 10);
    await yazBelge(ab, karar(), Array.from({ length: 30 }, (_, i) => `${i + 1}. Zürafa hakkında ${dolgu(40)}`).join("\n\n"), yalniz);
    const artislar = new Map<string, number>();
    const olc = async (metin: string): Promise<void> => {
      const { ifade } = ftsSorgusu(metin);
      const bugunku = await DB.prepare(FTS_SQL_TUR).bind(ifade, ...TUR_BAGLARI).all<Record<string, unknown>>();
      const yeni = await DB.prepare(FTS_SQL_KANUN_ICI).bind(ifade, ...TUR_BAGLARI, KANUN_ICI_KANUN_AZAMI, KANUN_ICI_PARCA_AZAMI).all<Record<string, unknown>>();
      expect(yeni.results.filter((r) => r["kanunun"] === 0).map(({ kanunun: _k, rid: _r, ...r }) => r), metin).toEqual(bugunku.results);
      const icindekiler = yeni.results.filter((r) => r["kanunun"] !== 0);
      expect(icindekiler.length, metin).toBeGreaterThan(0);
      expect(icindekiler.every((r) => r["kanunun"] === 4 && r["ham"] === "" && String(r["belge_kimlik"]).startsWith("tr://kanun/")), metin).toBe(true); // karar yok, metin taşınmaz
      const eslesen = (await DB.prepare("SELECT count(*) AS n FROM parca_fts WHERE parca_fts MATCH ?1").bind(ifade).first<number>("n"))!;
      const artis = yeni.meta.rows_read - bugunku.meta.rows_read;
      expect(artis, `${metin}: ${eslesen} eşleşme, ${bugunku.meta.rows_read} → ${yeni.meta.rows_read}`).toBeLessThan(3 * eslesen + 10 * ADAY_SAYISI);
      expect(artislar.get(metin) ?? artis, metin).toBe(artis);
      artislar.set(metin, artis);
    };
    const konular = ["zürafa", "dolgu sözcüğü", "zürafa dolgu başka"];
    for (const metin of konular) await olc(metin);
    for (let i = 1; i <= 20; i++) await yazBelge(ab, kanun(`${7000 + i}`), maddeler(10, "Deve"), yalniz); // hiçbiri eşleşmiyor
    for (const metin of konular) await olc(metin);
  });
});

describe("arsivMevzuatAra: `kanunIci`", () => {
  test("kol_haritayi_tasir", async () => {
    const { db, ftsler } = izle();
    const ab = sahteBaglam({ env: baglamEnv(db) });
    await yaz(ab, 4);
    const onsuz = await arsivMevzuatAra(ab, { ifade: "zürafa" });
    expect(ftsler.splice(0)).toEqual([FTS_SQL_TUR]);
    expect(onsuz).not.toHaveProperty("kanunIci");
    const { kanunIci, ...kalan } = await arsivMevzuatAra(ab, { ifade: "zürafa", kanunIci: true });
    expect(ftsler).toEqual([FTS_SQL_KANUN_ICI]);
    expect(kanunIci).toEqual((await arsivAra(ab, { ...ZURAFA, kanunIci: true })).kanunIci);
    expect(kanunIci!.get(TBK)).toEqual(["1", "2", "3"]);
    expect(kalan.ogeler).toEqual(onsuz.ogeler);
    expect(kalan).toEqual(onsuz);
  });

  test("kanun anılmışsa kolda da istenmez, arşivde olmasa ya da numarası geçersiz olsa bile; süzgeç bütün kayıtları elese de harita gelir", async () => {
    const { db, ftsler } = izle();
    const ab = sahteBaglam({ env: baglamEnv(db) });
    await yaz(ab, 2);
    for (const [no, sql] of [["6098", FTS_SQL_KANUN], ["2004", FTS_SQL_KANUN], ["123456789012", FTS_SQL_TUR]] as const) {
      const k = await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no }, kanunIci: true });
      expect(k, no).not.toHaveProperty("kanunIci");
      expect(ftsler.splice(0), no).toEqual([sql]);
      expect(k, no).toEqual(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no } }));
      ftsler.splice(0);
    }
    const elenen = await arsivMevzuatAra(ab, { ifade: "zürafa", kanunIci: true, turSuzgeci: () => false });
    expect([elenen.ogeler, elenen.kanunIci!.size]).toEqual([[], 3]); // hangi kanunun yazılacağını haritayı kullanan seçer
    expect(await arsivMevzuatAra(ab, { ifade: "gergedan", kanunIci: true })).not.toHaveProperty("kanunIci");
  });
});
