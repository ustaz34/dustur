import { describe, expect, test } from "vitest";
import { KANUN_KABUL_YILI, kararKanundanEskiMi } from "../../src/dayanak/kanun-kabul-yili";

/** Tablonun bağımsız incelemede tek tek doğrulanmış hâli (23 Aralık 2026). Yanlış yazılan yıl kararı sessizce yanlış yere koyar: satır değişirse kanıtı yeniden bakılır. */
const DOGRULANAN = `
    5271:2004 6100:2011 5237:2004 1412:1929 5320:2005 2577:1982 1086:1927 6723:2016 2004:1932 6102:2011 2709:1982 6098:2011 4721:2001 2797:1983 3713:1991
    2942:1983 5607:2007 2918:1983 3402:1987 5510:2006 7079:2018 4857:2003 6545:2014 213:1961 7201:1959 5235:2004 5684:2007 7242:2020 7188:2019 6831:1956
    492:1964 5275:2004 506:1964 6769:2016 6325:2012 6217:2011 7423:2022 4734:2002 818:1926 1136:1969 7165:2019 657:1965 3194:1985 6356:2012 5326:2005
    6183:1953 765:1926 4458:1999 5252:2004 3095:1984 6136:1953 6762:1956 2576:1982 2802:1983 6749:2016 6087:2010 2886:1983 4733:2002 6459:2013 4650:2001
`;

describe("KANUN_KABUL_YILI", () => {
  test("butun_satirlar_sabit", () => {
    expect([...KANUN_KABUL_YILI].map(([no, yil]) => `${no}:${yil}`)).toEqual(DOGRULANAN.trim().split(/\s+/));
  });

  test("kanun_kabul_yili", () => {
    expect(KANUN_KABUL_YILI.get("6098")).toBe(2011);
    expect(KANUN_KABUL_YILI.get("4721")).toBe(2001);
    expect(KANUN_KABUL_YILI.get("5237")).toBe(2004);
    expect(KANUN_KABUL_YILI.get("657")).toBe(1965);
  });

  test("satirlar_numara_ve_makul_yil_tasir", () => {
    expect(KANUN_KABUL_YILI.size).toBeGreaterThanOrEqual(55);
    for (const [no, yil] of KANUN_KABUL_YILI) {
      expect(no).toMatch(/^[1-9][0-9]{0,4}$/);
      expect(Number.isInteger(yil) && yil >= 1923 && yil <= 2026).toBe(true);
    }
  });
});

describe("kararKanundanEskiMi", () => {
  test("yil_karsilastirilir", () => {
    expect(kararKanundanEskiMi("6098", "1998-05-01")).toBe(true);
    expect(kararKanundanEskiMi("6098", "2010-12-31")).toBe(true);
    expect(kararKanundanEskiMi("6098", "2011-01-01")).toBe(false); // kabul yılı: gün ayrımı yapılmaz
    expect(kararKanundanEskiMi("6098", "2020-05-01")).toBe(false);
    expect(kararKanundanEskiMi("657", "1955-03-01")).toBe(true);
  });

  test("tabloda_olmayan_kanun_ve_okunamayan_tarih_null", () => {
    expect(kararKanundanEskiMi("99999", "1998-05-01")).toBeNull();
    expect(kararKanundanEskiMi("3201", "1950-05-01")).toBeNull(); // iki ayrı kanun
    expect(kararKanundanEskiMi("6098", "")).toBeNull();
    expect(kararKanundanEskiMi("6098", "1.5.1998")).toBeNull();
  });
});
