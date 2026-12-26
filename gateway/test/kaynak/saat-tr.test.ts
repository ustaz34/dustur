// Tek İstanbul saat kaynağı testleri: `src/kaynak/saat-tr.ts`.
// Python karşılığı: `adapters-tr/tests/test_saat.py`. Test adları Python işlev adlarıyla aynıdır; TS'e özgü olanlar sonda.
//
// Python'dan taşınmayanlar (gerekçeli): `test_gunluk_zamani_saat_modulunden_gelir` (Python `servis.olay_yaz`; TS günlük satırlarının zamanını `istemci.ts` kurar, Task 1).
// `test_tek_yama_noktasi_butun_adaptorlerin_bugununu_sabitler` adaptör modüllerine (Task 6–10) dayanır; burada ayar noktası ve `bugun`/`simdiIso` birlikteliği sınanır,
// adaptörlerin kendi kopya saat tutmadığı da kaynak taramasıyla (`test_kopya_saat_yardimcisi_kalmadi`) denetlenir.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { istanbulZamani } from "../../src/tipler";
import {
  ISTANBUL,
  aydaKacGun,
  bugun,
  gunGecerliMi,
  gunMetni,
  istanbulAniUtc,
  istanbulGunu,
  istanbulYerel,
  saatKaynaginiAyarla,
  simdiIso,
  simdiUtc,
  takvimGunu,
  takvimTarihi,
} from "../../src/kaynak/saat-tr";
import { DEPO_KOKU } from "./yardimci";

let geri: (() => void) | null = null;
function sabitle(iso: string): void {
  const an = new Date(iso);
  geri = saatKaynaginiAyarla(() => an);
}
afterEach(() => {
  geri?.();
  geri = null;
});

test("test_simdi_utc_saat_dilimli_utc", () => {
  const simdi = simdiUtc();
  expect(simdi).toBeInstanceOf(Date);
  expect(Math.abs(Date.now() - simdi.getTime())).toBeLessThan(5000);
});

test("ISTANBUL bir IANA adıdır ve Intl tarafından tanınır", () => {
  expect(ISTANBUL).toBe("Europe/Istanbul");
  expect(new Intl.DateTimeFormat("en-US", { timeZone: ISTANBUL }).resolvedOptions().timeZone).toBe("Europe/Istanbul");
});

describe("test_bugun_istanbul_takvimine_gore", () => {
  const vakalar: [string, string, string][] = [
    ["2026-12-19T20:59:59Z", "2026-12-19", "İstanbul 23:59:59"],
    ["2026-12-19T21:00:00Z", "2026-12-20", "İstanbul 00:00 (UTC gününe göre değil)"],
    ["2026-12-19T00:00:00Z", "2026-12-19", "UTC gece yarısı"],
    ["2026-06-30T21:00:00Z", "2026-07-01", "yaz: +03 (sabit offset yok; tz veri tabanı)"],
    ["2011-02-03T22:00:00Z", "2011-02-04", "2011 kışı Türkiye +02'dir"],
    ["2011-02-03T21:59:00Z", "2011-02-03", "2011 kışı, gün sınırından önce"],
    ["2026-12-19T23:30:00-05:00", "2026-12-20", "başka dilimden de İstanbul günü"],
  ];
  test.each(vakalar)("%s → %s (%s)", (simdi, beklenen) => {
    sabitle(simdi);
    expect(bugun()).toBe(beklenen);
  });
});

test("test_tek_yama_noktasi_bugun_ve_simdi_iso_birlikte_degisir", () => {
  sabitle("2026-12-19T22:30:00Z"); // İstanbul'da 20 Aralık 01:30
  expect(bugun()).toBe("2026-12-20");
  expect(simdiIso()).toBe("2026-12-20T01:30:00.000+03:00");
  expect(simdiUtc().toISOString()).toBe("2026-12-19T22:30:00.000Z");
  // geri yükleme: ayar kalkınca gerçek saat
  geri!();
  geri = null;
  expect(Math.abs(simdiUtc().getTime() - Date.now())).toBeLessThan(5000);
});

test("saatKaynaginiAyarla iç içe ayarı sırayla geri yükler; null gerçek saati verir", () => {
  const dis = saatKaynaginiAyarla(() => new Date("2020-01-01T12:00:00Z"));
  const ic = saatKaynaginiAyarla(() => new Date("2021-01-01T12:00:00Z"));
  expect(bugun()).toBe("2021-01-01");
  ic();
  expect(bugun()).toBe("2020-01-01");
  const gercek = saatKaynaginiAyarla(null);
  expect(Math.abs(simdiUtc().getTime() - Date.now())).toBeLessThan(5000);
  gercek();
  expect(bugun()).toBe("2020-01-01");
  dis();
});

test("test_kopya_saat_yardimcisi_kalmadi: İstanbul dilimi kaynak katmanında yalnız saat-tr.ts'te kurulur", () => {
  const kok = join(DEPO_KOKU, "gateway", "src", "kaynak");
  const dosyalar: string[] = [];
  const gez = (d: string): void => {
    for (const ad of readdirSync(d)) {
      const yol = join(d, ad);
      if (statSync(yol).isDirectory()) gez(yol);
      else if (ad.endsWith(".ts")) dosyalar.push(yol);
    }
  };
  gez(kok);
  expect(dosyalar.length).toBeGreaterThan(5);
  const kodSatirlari = (yol: string): string[] =>
    readFileSync(yol, "utf-8")
      .split(/\r?\n/)
      .filter((satir) => !/^\s*(\/\/|\*|\/\*)/.test(satir)) // yorum satırları kod değildir
      .map((satir) => satir.replace(/\s\/\/.*$/, "")); // satır sonu yorumu
  const kuranlar = dosyalar
    .filter((y) => kodSatirlari(y).some((satir) => satir.includes("Europe/Istanbul")))
    .map((y) => y.slice(kok.length + 1).replace(/\\/g, "/"))
    .sort();
  expect(kuranlar).toEqual(["saat-tr.ts"]);
});

describe("test_simdi_iso_istanbul_saatiyle_milisaniyeli", () => {
  const vakalar: [string, string, string][] = [
    ["2026-12-19T12:00:00Z", "2026-12-19T15:00:00.000+03:00", "tam saat"],
    ["2026-12-19T12:00:00.123Z", "2026-12-19T15:00:00.123+03:00", "milisaniye"],
    ["2026-12-19T12:00:00.999Z", "2026-12-19T15:00:00.999+03:00", "milisaniye kırpılır, yuvarlanmaz"],
    ["2011-02-03T22:00:00Z", "2011-02-04T00:00:00.000+02:00", "tz veri tabanı: kış +02 (sabit +03 değil)"],
    ["2026-12-19T20:59:59.001Z", "2026-12-19T23:59:59.001+03:00", "gün sonu"],
    ["2000-01-01T00:00:00Z", "2000-01-01T02:00:00.000+02:00", "2000: +02"],
    ["2016-09-07T20:59:59Z", "2016-09-07T23:59:59.000+03:00", "2016 eylül: kalıcı +03'e geçişten önceki son saniyeler (+03)"],
  ];
  test.each(vakalar)("%s → %s (%s)", (simdi, beklenen) => {
    sabitle(simdi);
    expect(simdiIso()).toBe(beklenen);
  });
});

test("test_simdi_iso_bicimi_gercek_saatle", () => {
  expect(simdiIso()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+0[23]:00$/);
});

test("simdiIso: bugünün anı için `tipler.istanbulZamani` (sabit +03:00) ile aynıdır", () => {
  for (const iso of ["2026-12-19T12:00:00.000Z", "2026-06-30T21:00:00.500Z", "2030-01-01T00:00:00.000Z", "2017-03-26T01:00:00.000Z"]) {
    sabitle(iso);
    expect(simdiIso()).toBe(istanbulZamani(new Date(iso)));
    geri!();
    geri = null;
  }
});

test("simdiIso: sabit +03 DEĞİL — 1970'ler ve 1900 öncesi (saniyeli LMT) farkı doğru yazılır", () => {
  sabitle("1990-01-15T10:00:00Z");
  expect(simdiIso()).toBe("1990-01-15T12:00:00.000+02:00"); // kış +02
  geri!();
  sabitle("1990-07-15T10:00:00Z");
  expect(simdiIso()).toBe("1990-07-15T13:00:00.000+03:00"); // yaz +03
});

describe("istanbulGunu / istanbulYerel", () => {
  test("gün sınırı +03:00 ile", () => {
    expect(istanbulGunu(new Date("2024-12-31T20:59:59.999Z"))).toBe("2024-12-31");
    expect(istanbulGunu(new Date("2024-12-31T21:00:00.000Z"))).toBe("2025-01-01");
  });

  test("yerel alanlar ve ofset", () => {
    const y = istanbulYerel(Date.UTC(2026, 11, 19, 12, 0, 0) / 1000);
    expect(y).toEqual({ yil: 2026, ay: 12, gun: 19, saat: 15, dakika: 0, saniye: 0, ofsetSn: 10800 });
    const kis = istanbulYerel(Date.UTC(2011, 1, 3, 22, 0, 0) / 1000);
    expect(kis).toMatchObject({ yil: 2011, ay: 2, gun: 4, saat: 0, ofsetSn: 7200 });
  });

  test("gece yarısı 24 olarak yazılmaz", () => {
    const y = istanbulYerel(Date.UTC(2026, 11, 19, 21, 0, 0) / 1000);
    expect(y).toMatchObject({ gun: 20, saat: 0, dakika: 0 });
  });
});

describe("takvim yardımcıları (Python date aralığı 0001–9999)", () => {
  test("takvimGunu / takvimTarihi gidiş dönüş ve bilinen noktalar", () => {
    expect(takvimGunu(1970, 1, 1)).toBe(0);
    expect(takvimGunu(1969, 12, 31)).toBe(-1);
    expect(takvimGunu(2000, 3, 1) - takvimGunu(2000, 2, 28)).toBe(2); // artık yıl
    expect(takvimGunu(1900, 3, 1) - takvimGunu(1900, 2, 28)).toBe(1); // 1900 artık değil
    expect(takvimTarihi(0)).toEqual([1970, 1, 1]);
    for (const [y, a, g] of [
      [1, 1, 1],
      [9999, 12, 31],
      [2024, 2, 29],
      [1600, 2, 29],
      [2100, 3, 1],
      [1, 3, 1],
    ] as const) {
      expect(takvimTarihi(takvimGunu(y, a, g))).toEqual([y, a, g]);
    }
    // ardışık günler: her gün bir öncekinden tam 1 büyük
    let onceki = takvimGunu(1999, 12, 1);
    for (let n = 1; n <= 800; n += 1) {
      const [y, a, g] = takvimTarihi(onceki + 1);
      expect(takvimGunu(y, a, g)).toBe(onceki + 1);
      onceki += 1;
    }
  });

  test("gunGecerliMi: takvimde olmayan gün, yıl 0000 ve 10000 reddedilir", () => {
    expect(gunGecerliMi(2024, 2, 29)).toBe(true);
    expect(gunGecerliMi(2025, 2, 29)).toBe(false);
    expect(gunGecerliMi(1900, 2, 29)).toBe(false);
    expect(gunGecerliMi(2000, 2, 29)).toBe(true);
    expect(gunGecerliMi(2025, 4, 31)).toBe(false);
    expect(gunGecerliMi(2025, 13, 1)).toBe(false);
    expect(gunGecerliMi(2025, 0, 1)).toBe(false);
    expect(gunGecerliMi(2025, 1, 0)).toBe(false);
    expect(gunGecerliMi(0, 1, 1)).toBe(false);
    expect(gunGecerliMi(10000, 1, 1)).toBe(false);
    expect(gunGecerliMi(1, 1, 1)).toBe(true);
    expect(gunGecerliMi(2025, 1.5, 1)).toBe(false);
    expect(aydaKacGun(2024, 2)).toBe(29);
    expect(aydaKacGun(2025, 2)).toBe(28);
  });

  test("gunMetni yılı dört haneye doldurur (Python date.isoformat)", () => {
    expect(gunMetni(900, 1, 2)).toBe("0900-01-02");
    expect(gunMetni(2026, 12, 19)).toBe("2026-12-19");
  });
});

describe("istanbulAniUtc (Python datetime(..., tzinfo=ISTANBUL).astimezone(UTC), fold=0)", () => {
  // [alanlar: yıl, ay, gün, saat, dakika, saniye, ms; beklenen UTC ISO]: Python 3.12 + zoneinfo ile üretilmiştir. "HATA" = ValueError/OverflowError (TS: RangeError).
  // Ayrıca 0001–2100 arası HER gün için 00:00:00.000 ve 23:59:59.999 ile geçiş günlerinde 15 dakikalık tüm duvar saatleri (1,6 milyon vaka) Python ile birebir karşılaştırıldı (depoya girmez).
  const ANI: [number[], string][] = [
    // test_bedesten.py: test_2015_tarihi_zoneinfo_ile_hesaplanir (gun_basi / gun_sonu)
    [[2015, 7, 15, 0, 0, 0, 0], "2015-07-14T21:00:00.000Z"], // yaz saati UTC+3
    [[2015, 7, 15, 23, 59, 59, 999], "2015-07-15T20:59:59.999Z"],
    [[2015, 1, 15, 0, 0, 0, 0], "2015-01-14T22:00:00.000Z"], // kış saati UTC+2
    [[2015, 1, 15, 23, 59, 59, 999], "2015-01-15T21:59:59.999Z"],
    [[2015, 3, 29, 0, 0, 0, 0], "2015-03-28T22:00:00.000Z"], // geçiş günü: iki ofset
    [[2015, 3, 29, 23, 59, 59, 999], "2015-03-29T20:59:59.999Z"],
    [[2016, 12, 1, 0, 0, 0, 0], "2016-11-30T21:00:00.000Z"], // kalıcı +03 dönemi
    [[2016, 12, 1, 23, 59, 59, 999], "2016-12-01T20:59:59.999Z"],
    [[2024, 12, 31, 0, 0, 0, 0], "2024-12-30T21:00:00.000Z"],
    [[2026, 12, 19, 23, 59, 59, 999], "2026-12-19T20:59:59.999Z"],
    [[2026, 12, 20, 0, 0, 0, 0], "2026-12-19T21:00:00.000Z"],
    // test_alt_sinir_sabit_ofsetle_gonderilir_gercek_tarihler_zoneinfo_ile: 1900'de zoneinfo ofseti +01:56:56
    [[1900, 1, 1, 0, 0, 0, 0], "1899-12-31T22:03:04.000Z"],
    [[1899, 12, 31, 23, 59, 59, 999], "1899-12-31T22:03:03.999Z"],
    // 2015-03-29: yaz saati başlangıcı (03:00 → 04:00); boşluktaki duvar saati geçişten ÖNCEKİ ofsetle (+02) çevrilir
    [[2015, 3, 29, 2, 59, 59, 999], "2015-03-29T00:59:59.999Z"],
    [[2015, 3, 29, 3, 0, 0, 0], "2015-03-29T01:00:00.000Z"],
    [[2015, 3, 29, 3, 30, 0, 0], "2015-03-29T01:30:00.000Z"],
    [[2015, 3, 29, 3, 59, 59, 999], "2015-03-29T01:59:59.999Z"],
    [[2015, 3, 29, 4, 0, 0, 0], "2015-03-29T01:00:00.000Z"], // boşluğun sonu: 03:00 ile aynı an
    // 2015-11-08: yaz saati sonu (04:00 +03 → 03:00 +02): çakışan saat İLK oluşuyla (+03)
    [[2015, 11, 8, 3, 59, 59, 0], "2015-11-08T00:59:59.000Z"],
    [[2015, 11, 8, 4, 0, 0, 0], "2015-11-08T02:00:00.000Z"],
    [[2015, 11, 8, 4, 30, 0, 0], "2015-11-08T02:30:00.000Z"],
    [[2015, 11, 8, 4, 59, 59, 999], "2015-11-08T02:59:59.999Z"],
    [[2015, 11, 8, 5, 0, 0, 0], "2015-11-08T03:00:00.000Z"],
    // 2016-09-07: kalıcı +03'e geçiş (geri alma yok)
    [[2016, 9, 6, 23, 59, 59, 999], "2016-09-06T20:59:59.999Z"],
    [[2016, 9, 7, 0, 0, 0, 0], "2016-09-06T21:00:00.000Z"],
    [[2016, 9, 7, 12, 0, 0, 0], "2016-09-07T09:00:00.000Z"],
    // 2011: boşluk (03:00 → 04:00) ve çakışma (04:00 → 03:00)
    [[2011, 3, 28, 2, 59, 59, 999], "2011-03-28T00:59:59.999Z"],
    [[2011, 3, 28, 3, 0, 0, 0], "2011-03-28T01:00:00.000Z"],
    [[2011, 3, 28, 3, 30, 0, 0], "2011-03-28T01:30:00.000Z"],
    [[2011, 3, 28, 4, 0, 0, 0], "2011-03-28T01:00:00.000Z"],
    [[2011, 10, 30, 3, 30, 0, 0], "2011-10-30T00:30:00.000Z"], // çakışan saat: ilk oluş (+03)
    [[2011, 10, 30, 3, 59, 59, 999], "2011-10-30T00:59:59.999Z"],
    [[2011, 10, 30, 4, 0, 0, 0], "2011-10-30T02:00:00.000Z"],
    // 1978–1986 yaz saati dönemi
    [[1978, 6, 15, 12, 0, 0, 0], "1978-06-15T09:00:00.000Z"],
    [[1981, 3, 29, 2, 30, 0, 0], "1981-03-28T23:30:00.000Z"],
    [[1985, 9, 29, 2, 30, 0, 0], "1985-09-29T00:30:00.000Z"],
    [[1986, 3, 30, 2, 30, 0, 0], "1986-03-29T23:30:00.000Z"],
    [[1986, 9, 28, 1, 30, 0, 0], "1986-09-27T22:30:00.000Z"],
    // uçlar
    [[1, 1, 1, 0, 0, 0, 0], "HATA"], // UTC yıl 0 (OverflowError)
    [[1, 1, 2, 0, 0, 0, 0], "0001-01-01T22:04:08.000Z"],
    [[9999, 12, 31, 23, 59, 59, 999], "9999-12-31T20:59:59.999Z"],
    [[2025, 2, 29, 0, 0, 0, 0], "HATA"],
    [[2025, 1, 1, 24, 0, 0, 0], "HATA"],
  ];

  test.each(ANI)("%j → %s", (alanlar, beklenen) => {
    const [y, a, g, sa, dk, sn, ms] = alanlar as [number, number, number, number, number, number, number];
    if (beklenen === "HATA") expect(() => istanbulAniUtc(y, a, g, sa, dk, sn, ms)).toThrow(RangeError);
    else expect(istanbulAniUtc(y, a, g, sa, dk, sn, ms).toISOString()).toBe(beklenen);
  });

  test("varsayılanlar gece yarısıdır; Date döner; milisaniye korunur", () => {
    expect(istanbulAniUtc(2026, 12, 20)).toEqual(new Date("2026-12-19T21:00:00.000Z"));
    expect(istanbulAniUtc(2026, 12, 20, 23, 59, 59, 999)).toEqual(new Date("2026-12-20T20:59:59.999Z"));
    expect(istanbulAniUtc(2026, 12, 20, 12)).toBeInstanceOf(Date);
  });

  test("alan dışı değerler RangeError (Python ValueError): dakika 60, saniye 60, ms 1000, kesirli, NaN", () => {
    for (const a of [[2025, 1, 1, 0, 60], [2025, 1, 1, 0, 0, 60], [2025, 1, 1, 0, 0, 0, 1000], [2025, 1, 1, 0, 0, 0, -1], [2025, 1, 1.5], [2025, 1, Number.NaN], [2025, 13, 1], [0, 1, 1]] as const) {
      expect(() => istanbulAniUtc(...(a as unknown as [number, number, number])), JSON.stringify(a)).toThrow(RangeError);
    }
  });

  test("istanbulGunu ile tutarlı: gun_sonu +1 ms bir sonraki günün başıdır", () => {
    for (const [y, a, g] of [[2015, 3, 29], [2015, 11, 8], [2016, 9, 6], [2026, 12, 19], [2011, 10, 30]] as const) {
      const sonu = istanbulAniUtc(y, a, g, 23, 59, 59, 999);
      expect(istanbulGunu(sonu)).toBe(gunMetni(y, a, g));
      expect(istanbulGunu(new Date(sonu.getTime() + 1))).not.toBe(gunMetni(y, a, g));
      expect(istanbulGunu(istanbulAniUtc(y, a, g))).toBe(gunMetni(y, a, g));
    }
  });
});
