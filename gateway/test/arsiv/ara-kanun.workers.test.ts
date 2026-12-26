// Arşivin madde aramasında anılan kanun (tur 6, şerit N): `TBK kira bedelinin tespiti`nde konu bütün mevzuatta aranır, 6098'in eşleşen maddeleri genel sıradaki yerine bakılmadan önce gelir. Eşleşme bir kez çalışır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ADAY_SAYISI, arsivAra, FTS_SQL_KANUN, FTS_SQL_TUR, KANUN_PARCA_AZAMI } from "../../src/arsiv/ara";
import { arsivMevzuatAra } from "../../src/arsiv/mevzuat-kolu";
import { ftsSorgusu } from "../../src/arsiv/normal";
import { vektorle } from "../../src/arsiv/vektor";
import type { MevzuatKunye } from "../../src/tipler";
import type { ArsivKolu } from "../../src/zarf";
import { baglamEnv, DB, kanun, karar, sahteBaglam, temizle, yazBelge } from "./sicak-ortak";

beforeEach(async () => {
  await temizle();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

const yalniz = { vektorle: false };
const TBK = "tr://kanun/6098";
const dolgu = (n: number): string => "dolgu sözcüğü ".repeat(n);
/** Zürafayı uzun maddelerinde anan 6098 ile onu tek sözcükle anan `n` kanun: 6098'in parçaları genel sıranın sonundadır. */
async function yaz(ab: ReturnType<typeof sahteBaglam>, n: number): Promise<void> {
  await yazBelge(ab, kanun("6098"), `TÜRK BORÇLAR KANUNU\n${[1, 2, 3].map((i) => `MADDE ${i} – Zürafa ${dolgu(20 * i)}.`).join("\n")}\nMADDE 4 – Başka hüküm.`, yalniz);
  for (let i = 1; i <= n; i++) await yazBelge(ab, kanun(`${3000 + i}`), "MADDE 1 – Zürafa.", yalniz);
}
const maddeleri = (k: ArsivKolu): string[] => k.ogeler.map((o) => [(o as MevzuatKunye).mevzuat_no, ...((o as MevzuatKunye).eslesen_maddeler ?? []).map((m) => m.madde_no)].join("/"));

describe("arsivAra: `kanun`", () => {
  test("kanunun parçaları ilk 50 adayın dışında da kalsa kendi sırasıyla gelir; öbür liste kanunsuz aramanınkidir, FTS bir kez çalışır", async () => {
    let deyim = 0;
    const sayan = new Proxy(DB, {
      get(hedef, ad) {
        const v = Reflect.get(hedef, ad, hedef);
        if (ad === "prepare") return (sql: string) => (/parca_fts MATCH/.test(sql) && deyim++, hedef.prepare(sql));
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    const ab = sahteBaglam({ env: baglamEnv(sayan) });
    await yaz(ab, ADAY_SAYISI + 2);
    const kanunsuz = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat" });
    expect(kanunsuz.isabetler.map((i) => i.belge_kimlik)).not.toContain(TBK);
    expect(kanunsuz).not.toHaveProperty("kanunParcalari");
    deyim = 0;
    const s = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: TBK });
    expect(deyim).toBe(1);
    expect(s.kanunParcalari!.map((i) => [i.belge_kimlik, i.madde_no, i.skor])).toEqual([[TBK, "1", 1 / 61], [TBK, "2", 1 / 62], [TBK, "3", 1 / 63]]);
    expect(s.isabetler).toEqual(kanunsuz.isabetler);
  });

  test("kanun genel sırada da varsa iki kez gelmez; eşleşen parçası yoksa alan yoktur", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 2);
    const s = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: TBK });
    expect(s.kanunParcalari).toHaveLength(3);
    expect(s.isabetler.map((i) => i.belge_kimlik).sort()).toEqual(["tr://kanun/3001", "tr://kanun/3002"]);
    expect(s).not.toHaveProperty("digerParcalar"); // 6098'inkiler `kanunParcalari`ndadır
    for (const olmayan of ["tr://kanun/4857", "tr://kanun/9999"]) {
      const yok = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: olmayan });
      expect(yok, olmayan).not.toHaveProperty("kanunParcalari");
      expect(yok.isabetler.map((i) => i.belge_kimlik), olmayan).toContain(TBK);
    }
  });

  test("anlam aramasının sırası da sayılır: iki listede birinci olan parçanın skoru ikisinin toplamıdır, parça bir kez gelir", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), "MADDE 1 – Zürafa.\nMADDE 2 – Zürafa uzun boynuyla ağacın üst dallarındaki yaprakları yer.\nMADDE 3 – Deve.");
    expect(await vektorle(ab, TBK)).toBe("tamam");
    const s = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: TBK });
    expect(s.kanunParcalari!.slice(0, 2).map((i) => [i.madde_no, i.skor])).toEqual([["1", 2 / 61], ["2", 2 / 62]]);
    expect(new Set(s.kanunParcalari!.map((i) => i.parca_sira)).size).toBe(s.kanunParcalari!.length);
    expect(s.isabetler).toEqual([]);
  });

  test("konuyu başlığında taşıyan madde kanunun kendi listesinde de öne gelir; istenen madde yine baştadır", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), `Tanım\nMADDE 1 – Zürafa bakımı, zürafa bakımı, zürafa bakımı.\n\nZürafa bakımı\nMADDE 2 – ${dolgu(30)}uygulanır.\n\nSüre\nMADDE 3 – Zürafa bakımı ${dolgu(5)}sayılır.`, yalniz);
    const s = await arsivAra(ab, { metin: "zürafa bakımı", tur: "mevzuat", kanun: TBK });
    expect(s.kanunParcalari!.map((i) => [i.madde_no, i.skor])).toEqual([["2", 1 / 61], ["1", 1 / 62], ["3", 1 / 63]]);
    expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa bakımı", kanun: { no: "6098", madde: "3" } }))).toEqual(["6098/3/2/1"]);
  });

  test("istenen madde konuyla eşleşmese de numarasıyla gelir; eşleşmesi ayrı bildirilir, arşivde olmayan kanun hiç geçmez", async () => {
    const ab = sahteBaglam();
    const maddeler = Array.from({ length: KANUN_PARCA_AZAMI + 3 }, (_, i) => `MADDE ${i + 1} – Zürafa ${dolgu(5 + i)}.`);
    await yazBelge(ab, kanun("6098"), ["TÜRK BORÇLAR KANUNU", ...maddeler, `MADDE 40 – Zürafa ${dolgu(400)}.`, "MADDE 41 – Başka hüküm."].join("\n"), yalniz);
    await yazBelge(ab, kanun("3713"), `MADDE 5 – Zürafa.\nMADDE 18 – Zürafa ${dolgu(9)}.`, yalniz);
    const TMK = "tr://kanun/3713";
    const istenen = async (no: string, kanunlar = [TBK]) =>
      [...((await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: TBK, istenenMadde: { no, kanunlar } })).istenenMadde ?? [])].map(([k, { eslesme, parcalar }]) => [k, eslesme, [...new Set(parcalar.map((i) => i.madde_no))].join()]);
    expect((await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: TBK })).kanunParcalari!.map((i) => i.madde_no)).not.toContain("18");
    for (const [no, eslesme, parca] of [["18", "tutuyor", "18"], ["40", "zayif", "40"], ["41", "tasimiyor", "41"], ["900", "yok", ""]] as const) expect(await istenen(no), no).toEqual([[TBK, eslesme, parca]]);
    expect(await istenen("18", [TBK, TMK])).toEqual([[TBK, "tutuyor", "18"], [TMK, "tutuyor", "18"]]);
    expect(await istenen("41", [TBK, TMK, "tr://kanun/2004"])).toEqual([[TBK, "tasimiyor", "41"], [TMK, "yok", ""]]);

    const kolu = async (madde: string) => arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6098", madde }, boyut: 5 });
    expect(maddeleri(await kolu("18"))).toEqual(["6098/18/1/2/3/4"]); // eşleşen madde başta, öbür kanun yok
    for (const [madde, ilki, durum] of [["40", "6098/40/1/2/3/4", "zayif"], ["41", "6098/41/1/2/3/4", "tasimiyor"], ["900", "6098/1/2/3/4/5", "yok"]] as const) {
      const k = await kolu(madde);
      expect([maddeleri(k)[0], maddeleri(k)[1]?.slice(0, 5), k.istenenMadde], madde).toEqual([ilki, "3713/", { no: "6098", kimlik: TBK, eslesme: durum }]);
    }
    expect((await kolu("18")).istenenMadde).toEqual({ no: "6098", kimlik: TBK, eslesme: "tutuyor" });
    expect(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "2004", madde: "257" }, boyut: 5 })).not.toHaveProperty("istenenMadde");
  });

  test("konu kanunun hiçbir maddesiyle eşleşmese de istenen madde gelir", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("5237"), "TÜRK CEZA KANUNU\nMADDE 141 – Başka hüküm.\nMADDE 142 – Öbür hüküm.", yalniz);
    await yazBelge(ab, kanun("3001"), "MADDE 1 – Zürafa.", yalniz);
    const k = await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "5237", madde: "141" }, boyut: 5 });
    expect([maddeleri(k), k.istenenMadde]).toEqual([["5237/141", "3001/1"], { no: "5237", kimlik: "tr://kanun/5237", eslesme: "tasimiyor" }]);
  });

  // Ortak kısaltma: iki kanun da konuyla eşleşiyor, hangisinin arandığını eşleşme puanlarının oranı söyler (eşikler 1,5 ve 2). Puan maddenin uzunluğuyla ayarlanır.
  test.each([
    ["eşit eşleşme: tablodaki kanun, kesin değil", 5, 5, { oburOnde: false, kesin: false }, ["6098/1", "3713/1"]],
    ["öbürü az farkla iyi: yine tablodaki kanun", 14, 5, { oburOnde: false, kesin: false }, ["6098/1", "3713/1"]],
    ["öbürü belirgin iyi: öbürü önde, kesin değil", 30, 5, { oburOnde: true, kesin: false }, ["3713/1", "6098/1"]],
    ["öbürü çok iyi: öbürü önde, kesin", 90, 5, { oburOnde: true, kesin: true }, ["3713/1", "6098/1"]],
    ["tablodaki çok iyi: kesin", 5, 90, { oburOnde: false, kesin: true }, ["6098/1", "3713/1"]],
  ] as const)("%s", async (_, tablodaki, oburu, ortak, beklenen) => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), `MADDE 1 – Zürafa ${dolgu(tablodaki)}.`, yalniz);
    await yazBelge(ab, kanun("3713"), `MADDE 1 – Zürafa ${dolgu(oburu)}.\nMADDE 5 – Başka hüküm.`, yalniz);
    for (let i = 1; i <= 6; i++) await yazBelge(ab, kanun(`${3000 + i}`), `MADDE 1 – Deve ${dolgu(20)}.`, yalniz);
    const k = await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6098", obur: "3713" }, boyut: 5 });
    expect([k.ortak, maddeleri(k)]).toEqual([ortak, beklenen]);
  });

  test("ortak kısaltmada geride kalan kanunun istenen maddesi ancak konuyu tutuyorsa öne alınır", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), "MADDE 1 – Deve.\nMADDE 5 – Zürafa.", yalniz);
    await yazBelge(ab, kanun("3713"), "MADDE 1 – Zürafa.\nMADDE 5 – Başka hüküm.\nMADDE 6 – Zürafa.", yalniz);
    const kolu = async (madde: string) => maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6098", obur: "3713", madde }, boyut: 5 }));
    expect(await kolu("5")).toEqual(["6098/5", "3713/1/6"]);
  });

  test("istenen maddeyi yalnız anlam araması bulduysa da eşleşmiş sayılır", async () => {
    const ab = sahteBaglam();
    await yazBelge(ab, kanun("6098"), "MADDE 1 – Zürafa.\nMADDE 2 – Uzun boyunlu hayvan ağacın üst dallarındaki yaprakları yer.");
    expect(await vektorle(ab, TBK)).toBe("tamam");
    const s = await arsivAra(ab, { metin: "zürafa", tur: "mevzuat", kanun: TBK, istenenMadde: { no: "2", kanunlar: [TBK] } });
    expect([s.istenenMadde!.get(TBK)!.eslesme, s.istenenMadde!.get(TBK)!.parcalar.map((i) => i.madde_no)]).toEqual(["tutuyor", ["2"]]);
  });

  test("yalnız mevzuat aramasındadır", async () => {
    const ab = sahteBaglam();
    for (const tur of ["karar", undefined] as const) await expect(arsivAra(ab, { metin: "zürafa", ...(tur === undefined ? {} : { tur }), kanun: TBK })).rejects.toThrow(RangeError);
  });
});

describe("FTS_SQL_KANUN", () => {
  const bagla = (sql: string, ifade: string, kimlik: string): D1PreparedStatement => (sql === FTS_SQL_KANUN ? DB.prepare(sql).bind(ifade, "mevzuat", 1, ADAY_SAYISI, 800, kimlik, KANUN_PARCA_AZAMI, "[]", null) : DB.prepare(sql).bind(ifade, "mevzuat", 1, ADAY_SAYISI, 800));

  test("eşleşme bir kez çalışır; parça ve belge satırına yalnız seçilenler için gidilir", async () => {
    await yaz(sahteBaglam(), 1);
    const plan = (await DB.prepare(`EXPLAIN QUERY PLAN ${FTS_SQL_KANUN}`).bind('kok:"kira"', "mevzuat", 1, ADAY_SAYISI, 800, TBK, KANUN_PARCA_AZAMI, JSON.stringify([TBK]), "3").all<{ detail: string }>()).results.map((r) => r.detail).join("\n");
    expect(plan.match(/SCAN parca_fts VIRTUAL TABLE INDEX/g)).toHaveLength(1);
    expect(plan).toMatch(/SCAN parca_fts VIRTUAL TABLE INDEX 0:M/);
    expect(plan).toMatch(/MATERIALIZE/);
    expect(plan).toMatch(/SEARCH (?:parca|kp) USING COVERING INDEX sqlite_autoindex_parca_1 \(belge_kimlik=\?\)/);
    expect(plan).toMatch(/SEARCH mp USING INDEX sqlite_autoindex_parca_1 \(belge_kimlik=\?\)/);
    expect(plan).not.toMatch(/SCAN (?:p|pp|kp|mp|parca|b|bb)\b/);
  });

  test("genel liste `FTS_SQL_TUR`unkinin aynısıdır; okunan satır onun iki katını bulmaz", async () => {
    const ab = sahteBaglam();
    await yaz(ab, ADAY_SAYISI + 10);
    await yazBelge(ab, karar(), Array.from({ length: 30 }, (_, i) => `${i + 1}. Zürafa hakkında ${dolgu(40)}`).join("\n\n"), yalniz);
    for (const metin of ["zürafa", "dolgu sözcüğü", "zürafa dolgu başka"]) {
      const { ifade } = ftsSorgusu(metin);
      const [tur, kanunlu] = [await bagla(FTS_SQL_TUR, ifade!, TBK).all<Record<string, unknown>>(), await bagla(FTS_SQL_KANUN, ifade!, TBK).all<Record<string, unknown>>()];
      const genel = kanunlu.results.filter((r) => r["kanunun"] === 0).map(({ kanunun: _, ...r }) => r);
      expect(genel, metin).toEqual(tur.results);
      expect(kanunlu.results.filter((r) => r["kanunun"] === 1).every((r) => r["belge_kimlik"] === TBK), metin).toBe(true);
      expect(kanunlu.meta.rows_read / tur.meta.rows_read, `${metin}: ${tur.meta.rows_read} → ${kanunlu.meta.rows_read}`).toBeLessThan(2);
      const maddeli = await DB.prepare(FTS_SQL_KANUN).bind(ifade!, "mevzuat", 1, ADAY_SAYISI, 800, TBK, KANUN_PARCA_AZAMI, JSON.stringify([TBK]), "4").all<Record<string, unknown>>();
      expect(maddeli.results.filter((r) => (r["kanunun"] as number) < 2), metin).toEqual(kanunlu.results);
      expect(maddeli.meta.rows_read - kanunlu.meta.rows_read, `${metin}: ${kanunlu.meta.rows_read} → ${maddeli.meta.rows_read}`).toBeLessThan(40); // kanunun kendi parçaları kadar
    }
  });
});

describe("arsivMevzuatAra: `kanun`", () => {
  test("ilk kayıt anılan kanundur, öbürleri ardından gelir; `boyut` hepsinin toplamıdır", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 8);
    expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6098" }, boyut: 5 }))).toEqual(["6098/1/2/3", "3001/1", "3002/1", "3003/1", "3004/1"]);
    expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", boyut: 5 }))).not.toContain("6098/1");
  });

  test("arşivde olmayan ya da eşleşen maddesi çıkmayan kanunda öbür kanunlar gelir", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 2);
    await yazBelge(ab, kanun("4857"), "MADDE 1 – Başka hüküm.", yalniz);
    for (const no of ["4857", "2004"]) expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no }, boyut: 5 })), no).toEqual(["3001/1", "3002/1", "6098/1/2/3"]);
  });

  test("madde de yazılmışsa yalnız o kanun gelir, yazılan madde baştadır", async () => {
    const ab = sahteBaglam();
    await yaz(ab, 3);
    await yazBelge(ab, kanun("3009"), "MADDE 3 – Zürafa.", yalniz);
    expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6098", madde: "3" }, boyut: 5 }))).toEqual(["6098/3/1/2"]);
    // Madde konuyla eşleşmediyse (4: başka hüküm, 40: yok) öbür kanunlar kalır, aynı numaralı maddesi eşleşen önce gelir
    expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6098", madde: "4" }, boyut: 5 }))).toEqual(["6098/4/1/2/3", "3001/1", "3002/1", "3003/1", "3009/3"]);
    await yazBelge(ab, kanun("3010"), "MADDE 40 – Zürafa hakkında hüküm.", yalniz);
    expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6098", madde: "40" }, boyut: 5 })).slice(0, 2)).toEqual(["6098/1/2/3", "3010/40"]);
    // Harfli madde: ifadede `305/A`, arşivde `305_a`
    await yazBelge(ab, kanun("6100"), `MADDE 1 – Zürafa.\nMADDE 305 – Zürafa ${dolgu(5)}.\nMADDE 305/A – Zürafa ${dolgu(40)}.`, yalniz);
    expect(maddeleri(await arsivMevzuatAra(ab, { ifade: "zürafa", kanun: { no: "6100", madde: "305/A" }, boyut: 5 }))).toEqual([expect.stringMatching(/^6100\/305[/_]a\//iu)]);
  });
});
