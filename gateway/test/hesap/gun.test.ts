// Gün aritmetiği: yalnız UTC gün sayısı; saat dilimi ve yaz saati sonucu değiştirmez.

import { afterEach, describe, expect, test } from "vitest";

import { ayEkle, gunAdi, gunEkle, haftaGunu } from "../../src/hesap/gun";

describe("ayEkle", () => {
  test("ay_sonu_kisalir", () => {
    expect(ayEkle("2027-01-31", 1)).toBe("2027-02-28");
    expect(ayEkle("2028-01-31", 1)).toBe("2028-02-29");
    expect(ayEkle("2026-08-31", 1)).toBe("2026-09-30");
  });

  test("karşılık gelen gün varsa o gündür; kısalan ay sonraki aya taşmaz", () => {
    expect(ayEkle("2026-12-17", 1)).toBe("2027-01-17");
    expect(ayEkle("2027-02-28", 1)).toBe("2027-03-28");
    expect(ayEkle("2026-11-30", 1)).toBe("2026-12-30");
    expect(ayEkle("2026-12-31", 12)).toBe("2027-12-31");
    expect(ayEkle("2028-02-29", 12)).toBe("2029-02-28");
  });
});

describe("gunEkle", () => {
  test("ay, yıl ve artık yıl sınırını geçer", () => {
    expect(gunEkle("2026-12-31", 1)).toBe("2027-01-01");
    expect(gunEkle("2027-02-28", 1)).toBe("2027-03-01");
    expect(gunEkle("2028-02-28", 1)).toBe("2028-02-29");
    expect(gunEkle("2027-03-01", -1)).toBe("2027-02-28");
    expect(gunEkle("2026-10-28", 60)).toBe("2026-12-27");
    expect(gunEkle("2026-10-28", 0)).toBe("2026-10-28");
  });
});

test("gunAdi ve haftaGunu", () => {
  const adlar = ["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"].map(gunAdi);
  expect(adlar).toEqual(["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]);
  expect([haftaGunu("2027-01-03"), haftaGunu("2027-01-09")]).toEqual([0, 6]);
});

test("takvimde olmayan gün sessizce kaymaz, hata verir", () => {
  for (const g of ["2026-02-30", "2027-02-29", "2026-13-01", "2026-00-10", "2026-1-5", "2026-01-05T00:00", "0050-01-01", ""]) {
    expect(() => gunEkle(g, 1), g).toThrow(RangeError);
    expect(() => ayEkle(g, 1), g).toThrow(RangeError);
    expect(() => gunAdi(g), g).toThrow(RangeError);
  }
});

describe("saat dilimi", () => {
  const onceki = process.env.TZ;
  afterEach(() => {
    if (onceki === undefined) delete process.env.TZ;
    else process.env.TZ = onceki;
  });

  // Yerel saate kayan bir hesap UTC'nin batısında ya da doğusunda bir gün şaşar. İlk satır, dilimin gerçekten değiştiğini gösterir.
  test.each([
    ["America/Los_Angeles", 480],
    ["Pacific/Kiritimati", -840],
    ["UTC", 0],
  ])("%s: sonuç aynı", (dilim, fark) => {
    process.env.TZ = dilim;
    expect(new Date(Date.UTC(2027, 0, 15)).getTimezoneOffset()).toBe(fark);
    expect(gunEkle("2026-10-28", 60)).toBe("2026-12-27");
    expect(gunEkle("2026-03-07", 2)).toBe("2026-03-09");
    expect(ayEkle("2027-01-31", 1)).toBe("2027-02-28");
    expect(gunAdi("2027-01-04")).toBe("Pazartesi");
  });
});
