// Kanun adı tablosunun ortak kısaltmaları (şerit M, M5): iki kanunun kısaltması sessizce birine bağlanmaz. Düz Node, ağ yok.

import { describe, expect, test } from "vitest";

import { atiflariAyiklaDetay } from "../src/atif-ayikla";
import { KANUN_ADLARI, KISALTMASI_ORTAK_KANUNLAR, ONCEKI_KANUNLAR, ORTAK_KISALTMALAR } from "../src/kanun-adlari";
import { adiylaKanun, adOku, yazimOnerisi } from "../src/mevzuat-adi";

/** Atıflar (`no:madde`) ve kanununa bağlanamayan madde sayısı. */
const coz = (metin: string): [string[], number] => {
  const { atiflar, cozulemeyenKanunMaddesi } = atiflariAyiklaDetay(metin);
  return [atiflar.map((a) => (a.tur === "kanun" ? `${a.no}:${a.madde}` : "karar")), cozulemeyenKanunMaddesi];
};

describe("TTK iki kanunun kısaltması: Türk Ticaret Kanunu (6102) ve Turizmi Teşvik Kanunu (2634)", () => {
  test("adı yazılan Türk Ticaret Kanunu turizm metninde de 6102'dir; tanımlı kısaltma 2634'ündür", () => {
    expect(coz("2634 sayılı Turizmi Teşvik Kanunu (TTK) uygulanır. Türk Ticaret Kanunu m. 5")).toEqual([["6102:5"], 0]);
    expect(coz("2634 sayılı TTK m. 8 ile Türk Ticaret Kanunu m. 18")).toEqual([["2634:8", "6102:18"], 0]);
    expect(coz("2634 sayılı Turizmi Teşvik Kanunu (TTK) m. 8. Türk Ticaret Kanunu m. 5. TTK m. 9")).toEqual([["2634:8", "6102:5", "2634:9"], 0]);
  });

  test("metin yalnız Turizmi Teşvik Kanunu'nu anıyorsa kısaltma Ticaret Kanunu'na bağlanmaz, sayaçta kalır", () => {
    for (const metin of ["2634 sayılı Kanun kapsamındaki tesis. TTK m. 9", "2634 sayılı Turizmi Teşvik Kanunu kapsamındaki tesis. TTK m. 9", "Turizmi Teşvik Kanunu'na göre belgeli tesis. TTK m. 9", "TURİZMİ TEŞVİK KANUNU gereği TTK m. 9"]) expect(coz(metin), metin).toEqual([[], 1]);
  });

  test("Turizmi Teşvik Kanunu hiç geçmiyorsa ya da Ticaret Kanunu da anılıyorsa 6102'dir", () => {
    expect(coz("TTK m. 18")).toEqual([["6102:18"], 0]);
    expect(coz("Turizm tesisi işleten tacir hakkında TTK m. 18")).toEqual([["6102:18"], 0]);
    expect(coz("Turizmi Teşvik Kanunu uygulanmaz. 6102 sayılı Kanun'un 5. maddesi. TTK m. 18")).toEqual([["6102:5", "6102:18"], 0]);
  });

  test("aramada numara hangisi olduğunu söyler; tek başına kısaltma bugünkü gibi 6102'dir", () => {
    for (const ifade of ["2634 TTK", "TTK 2634", "2634 sayılı TTK"]) expect(adOku(ifade).numaralar[0], ifade).toMatchObject({ no: "2634" });
    expect(adOku("TTK m. 18")).toMatchObject({ numaralar: [{ no: "6102" }], atif: { madde: "18" } });
  });
});

describe("yalnız adı ya da kısaltması yazılan kanun", () => {
  test("tablodaki her ad kendi kanununu verir, çok anlamlısı hiçbirini", () => {
    for (const { no, ad, digerAdlar = [], kisaltmalar } of KANUN_ADLARI) for (const yazilan of [ad, ...digerAdlar, ...kisaltmalar]) no === null ? expect(adiylaKanun(yazilan), yazilan).toBeUndefined() : expect(adiylaKanun(yazilan), yazilan).toMatchObject({ no, ad });
    for (const kisaltma of ORTAK_KISALTMALAR.keys()) expect(adiylaKanun(kisaltma), kisaltma).toBeUndefined();
  });

  test("kısaltması yürürlükteki başka bir kanunun da kısaltmasıysa o da söylenir; adı yazılan ve kısaltması tek kanunun olan söylenmez", () => {
    const oburler = [["TMK", "3713", "Terörle Mücadele Kanunu"], ["TTK", "2634", "Turizmi Teşvik Kanunu"], ["KMK", "5607", "Kaçakçılıkla Mücadele Kanunu"], ["KTK", "4925", "Karayolu Taşıma Kanunu"]] as const;
    for (const [kisaltma, no, ad] of oburler) {
      expect(adiylaKanun(kisaltma)?.obur, kisaltma).toEqual({ no, ad });
      expect(adiylaKanun(kisaltma.toLowerCase().split("").join(".") + ".")?.obur?.no, kisaltma).toBe(no); // `t.m.k.`
    }
    for (const { no, ad, digerAdlar = [], kisaltmalar } of KANUN_ADLARI) {
      if (no === null) continue;
      for (const yazilan of [ad, ...digerAdlar]) expect(adiylaKanun(yazilan)?.obur, yazilan).toBeUndefined();
      for (const k of kisaltmalar) expect(adiylaKanun(k)?.obur?.no, k).toBe(oburler.find(([kisaltma]) => kisaltma === k)?.[1]);
    }
  });

  test("kısaltması ortak kanunların tablosu: tablodaki öbür numaraların yürürlükteki, başka adlı olanları; adlarını ayıklayıcı da tanır", () => {
    const eskiler = new Set([...[...ONCEKI_KANUNLAR.values()].map((k) => k.no), "2675"]); // 2675: 5718 m. 64
    const beklenen = KANUN_ADLARI.flatMap((g) => (g.no === null ? [] : (g.digerNolar ?? []))).filter((no) => !eskiler.has(no) && no !== "1630"); // 1630: 5253 m. 34 (tablonun başlığı)
    expect([...KISALTMASI_ORTAK_KANUNLAR.keys()].sort()).toEqual([...beklenen].sort());
    for (const [no, ad] of KISALTMASI_ORTAK_KANUNLAR) {
      const satir = KANUN_ADLARI.find((g) => g.no !== null && g.digerNolar?.includes(no))!;
      const kisaltma = satir.kisaltmalar[0]!;
      expect(coz(`${ad} uygulanır. ${kisaltma} m. 5`), ad).toEqual([[], 1]); // adı anılan kanun kısaltmayı belirsiz kılar
      expect(coz(`${kisaltma} m. 5`), kisaltma).toEqual([[`${satir.no}:5`], 0]);
    }
  });

  test("noktalı, küçük harfli ve Türkçe karaktersiz yazım aynıdır; adın yanında başka söz varsa kanun okunmaz", () => {
    for (const yazilan of ["tbk", "T.B.K.", " TBK ", "Turk Borclar Kanunu"]) expect(adiylaKanun(yazilan)?.no, yazilan).toBe("6098");
    for (const yazilan of ["", "-", "6098", "TBK 344", "TBK m. 344", "eski TCK", "kira"]) expect(adiylaKanun(yazilan), yazilan).toBeUndefined();
  });
});

describe("yürürlükteki kanunun kaldırdığı önceki kanun", () => {
  test("yürürlükteki tablodadır; aynı adı taşıyan önceki, tablodaki öbür numaralardandır", () => {
    for (const [guncel, { no, ad }] of ONCEKI_KANUNLAR) {
      const satir = KANUN_ADLARI.find((g) => g.no === guncel);
      expect(satir, guncel).toBeDefined();
      if (satir!.digerNolar !== undefined) expect(satir!.digerNolar, guncel).toContain(no);
      expect(KANUN_ADLARI.find((g) => g.no === no)?.ad ?? ad, no).toBe(ad); // kendi satırı varsa (1086, 1412) adı aynıdır
    }
  });

  test("iki anlamlı ad tam bir yürürlükteki ve bir önceki kanundur", () => {
    for (const g of KANUN_ADLARI.filter((x) => x.no === null)) {
      const guncel = g.digerNolar!.filter((no) => ONCEKI_KANUNLAR.has(no));
      expect(guncel, g.ad).toHaveLength(1);
      expect(g.digerNolar, g.ad).toEqual(expect.arrayContaining([ONCEKI_KANUNLAR.get(guncel[0]!)!.no]));
    }
  });
});

describe("GVK ve KDVK tek kanundur, SPK iki kanun ve bir kurul", () => {
  test("GVK 193, KDVK 3065: aramada ve atıfta", () => {
    for (const [ifade, no, madde] of [["GVK m. 40", "193", "40"], ["KDVK 29", "3065", "29"], ["Gelir Vergisi Kanunu madde 40", "193", "40"], ["K.D.V.K. m. 29/1", "3065", "29"]] as const) {
      const o = adOku(ifade);
      expect(o.numaralar[0]?.no ?? o.tablo?.girdi.no, ifade).toBe(no); // Türkçe resmî ad kaynakta adıyla aranır, numarası okunmaz
      expect(o.atif?.madde, ifade).toBe(madde);
    }
    expect(coz("GVK m. 40 ve KDVK m. 29")).toEqual([["193:40", "3065:29"], 0]);
    expect(coz("193 sayılı GVK'nın 40. maddesi")).toEqual([["193:40"], 0]);
  });

  test("KTK 2918, PVSK 2559, MÖHUK 5718, ÖTVK 4760: aramada ve atıfta; adları da tabloda", () => {
    for (const [ifade, no, madde] of [
      ["KTK m. 85", "2918", "85"], ["PVSK 4", "2559", "4"], ["MÖHUK m. 54", "5718", "54"], ["ÖTVK 7", "4760", "7"], ["Ö.T.V.K. m. 7/1", "4760", "7"], ["Karayolları Trafik Kanunu madde 85", "2918", "85"], ["Polis Vazife ve Salâhiyet Kanunu m. 4", "2559", "4"],
    ] as const) {
      const o = adOku(ifade);
      expect(o.numaralar[0]?.no ?? o.tablo?.girdi.no, ifade).toBe(no);
      expect(o.atif?.madde, ifade).toBe(madde);
    }
    expect(coz("KTK m. 85, PVSK m. 4, MÖHUK m. 54 ve ÖTVK m. 7")).toEqual([["2918:85", "2559:4", "5718:54", "4760:7"], 0]);
    // Numarası yazılmışsa kısaltma onundur: 4925 Karayolu Taşıma Kanunu, 2675 eski MÖHUK
    expect(coz("2675 sayılı MÖHUK'un 34. maddesi; 4925 sayılı KTK m. 9")).toEqual([["2675:34", "4925:9"], 0]);
    for (const ifade of ["4925 sayılı KTK", "KTK 4925"]) expect(adOku(ifade).numaralar[0], ifade).toMatchObject({ no: "4925" });
  });

  test("KVK iki kanundur, KİK kanun da kurum da olabilir: hiçbirine bağlanmaz, olabilecekleri söylenir", () => {
    const KVK = "birden çok kanunun kısaltması: KVK (5520 Kurumlar Vergisi Kanunu, 6698 Kişisel Verilerin Korunması Kanunu); numarasını yazın";
    const KIK = "kanunun da kurumun da kısaltması: KİK (4734 Kamu İhale Kanunu, Kamu İhale Kurumu); kanunsa numarasını yazın";
    for (const [ifadeler, soz] of [[["KVK", "KVK m. 5", "KVK Kurulu", "kvk 5"], KVK], [["KİK", "KİK m. 10", "KİK kararı", "KİK 22/D"], KIK]] as const)
      for (const ifade of ifadeler) {
        expect(adOku(ifade).numaralar, ifade).toEqual([]);
        expect(yazimOnerisi(ifade, true), ifade).toContain(soz);
        expect(yazimOnerisi(ifade, true).join(" "), ifade).not.toContain("tanınmayan");
      }
    for (const k of ["KVK", "KİK"]) expect(KANUN_ADLARI.some((g) => g.kisaltmalar.includes(k)), k).toBe(false);
    expect(coz("KVK m. 5 ve KİK m. 10")[0]).toEqual([]);
    // Numarası ya da adı da yazılmış
    for (const ifade of ["4734 kik 10", "kvk 5520", "6698 sayılı KVK", "Kamu İhale Kanunu (KİK) m. 21", "Kurumlar Vergisi Kanunu (KVK)", "kisisel verilerin korunmasi kanunu KVK", "Kamu İhale Kurumu (KİK) kararı", "Sermaye Piyasası Kanunu (SPK) m. 5"])
      expect(yazimOnerisi(ifade, true).join(" "), ifade).not.toContain("kısaltması:");
    expect(yazimOnerisi("Borçlar Kanunu (BK) m. 41", true).join(" ")).toContain("birden çok kanunun kısaltması: BK (818, 6098)"); // adı da ortak
    for (const [ifade, no] of [["5520 KVK", "5520"], ["5520 sayılı KVK m. 5", "5520"], ["4734 KİK 10", "4734"]] as const) expect(adOku(ifade).numaralar, ifade).toMatchObject([{ no }]);
  });

  test("Türkçe karaktersiz yazılmış çok anlamlı kısaltma da tanınır", () => {
    for (const ifade of ["KIK", "KIK m. 22", "kik"]) expect(yazimOnerisi(ifade, true)[0], ifade).toBe("kanunun da kurumun da kısaltması: KİK (4734 Kamu İhale Kanunu, Kamu İhale Kurumu); kanunsa numarasını yazın");
  });

  test("SPK'ya numara verilmez, üçü de söylenir", () => {
    const spk = ORTAK_KISALTMALAR.get("SPK")!;
    expect(spk).toEqual([{ no: "6362", ad: "Sermaye Piyasası Kanunu" }, { no: "2820", ad: "Siyasi Partiler Kanunu" }, { no: null, ad: "Sermaye Piyasası Kurulu" }]);
    expect(KANUN_ADLARI.some((k) => k.kisaltmalar.includes("SPK"))).toBe(false);
    for (const ifade of ["SPK", "SPK m. 128", "spk 128"]) {
      expect(adOku(ifade).numaralar, ifade).toEqual([]);
      expect(yazimOnerisi(ifade, true), ifade).toContain("kanunun da kurumun da kısaltması: SPK (6362 Sermaye Piyasası Kanunu, 2820 Siyasi Partiler Kanunu, Sermaye Piyasası Kurulu); kanunsa numarasını yazın");
      expect(yazimOnerisi(ifade, true).join(" "), ifade).not.toContain("tanınmayan");
    }
    expect(coz("SPK m. 128")).toEqual([[], 1]);
    expect(adOku("6362 sayılı SPK").numaralar).toMatchObject([{ no: "6362" }]);
  });
});
