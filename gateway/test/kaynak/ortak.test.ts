// Ortak adaptör yardımcıları testleri: `src/kaynak/ortak.ts`.
// Python karşılığı: `adapters-tr/tests/test_ortak.py` (kanun numarası ve `bos_mu` testleri aynı adlarla) ve `_ortak.py`'nin adaptör testlerinde dolaylı sınanan
// davranışları (`test_bedesten.py`, `test_bedesten_mevzuat.py`, `test_yargitay.py`, `test_resmi_gazete.py`). Python fonksiyonlarının doğrudan testi olmayan
// yardımcılar için beklenen değerler Python 3.12'de (`adapters-tr/.venv`) `_ortak` fonksiyonları çalıştırılarak üretilmiştir; ayrıca ~90 bin girdilik bir
// rastgele/yapısal korpusta (ISO biçimleri, saat dilimleri, geçmiş dilim kayıtları) `gunOku` ile Python `gun_oku` birebir karşılaştırılmıştır (korpus depoya girmez;
// aşağıdaki `GUN_OKU` tablosu onun temsilci örneklemidir).
//
// Taşınmayan Python testleri (gerekçeli):
// - `test_bedesten_mevzuat_ve_mevzuat_gov_ayni_yardimcilari_kullanir_kopya_yok`: Python modül kimliklerini (`is`) karşılaştırır; TS adaptörleri henüz yok. Karşılığı:
//   `test_kopya_yardimci_kalmadi` (kaynak katmanında bu işlevler yalnız `ortak.ts`/`bedesten-ortak.ts`'te tanımlanır; adaptörler eklendikçe kendiliğinden denetler).
// - `test_zarf_sozlesme.py` model testleri: `gateway/test/zarf-sozlesme.test.ts` zaten aynı adlarla kapsar; burada modellerin `ortak.ts`'ten DOĞRU nesneler olarak
//   yeniden dışa aktarıldığı ve sözleşme fixture'larını çözdüğü sınanır.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import * as ortak from "../../src/kaynak/ortak";
import {
  AYRINTI_AZAMI_KARAKTER,
  DENETIM_KARAKTERLERI,
  TARIH_KALIBI,
  TARIH_TR_KALIBI,
  ayrintiMetni,
  belgeKur,
  bosMu,
  ekle,
  gunOku,
  kanunNoNormallestir,
  kimlikDenetle,
  metinListesiDenetle,
  metinYaDaNone,
  metniDenetle,
  nesneMi,
  numaralariDenetle,
  pozitifSayi,
  pythonMetni,
  sayfalamaDenetle,
  tamEslesir,
  tamSayiMi,
  tarihCoz,
  temizMetin,
} from "../../src/kaynak/ortak";
import { tekSatir } from "../../src/metin-kesimi";
import * as tipler from "../../src/tipler";
import * as trUri from "../../src/tr-uri";
import { KANUN_NO_AZAMI_HANE } from "../../src/tr-uri";
import { DEPO_KOKU } from "./yardimci";

function sebepAyrinti(is: () => unknown): [string, string | null] {
  try {
    is();
  } catch (e) {
    if (e instanceof AdaptorHatasi) return [e.sebep, e.ayrinti];
    throw e;
  }
  throw new Error("AdaptorHatasi bekleniyordu");
}

// --- test_ortak.py ------------------------------------------------------------------------------------------------

describe("kanun numarası (test_ortak.py)", () => {
  test.each([
    ["6698", "6698"],
    ["06698", "6698"],
    ["006698", "6698"],
    ["10", "10"],
    ["100", "100"],
    ["1", "1"],
    ["0001", "1"],
    ["9".repeat(9), "9".repeat(9)],
    ["0".repeat(500) + "6698", "6698"],
  ])("test_kanun_no_normallestir_bastaki_sifirlari_atar %s", (no, beklenen) => {
    expect(kanunNoNormallestir(no)).toBe(beklenen);
  });

  test("test_kanun_no_azami_hane_siniri_9", () => {
    expect(ortak.KANUN_NO_AZAMI_HANE).toBe(9);
    expect(ortak.KANUN_NO_AZAMI_HANE).toBe(KANUN_NO_AZAMI_HANE); // `tr-uri.ts` ile aynı sabit (yeniden tanım yok)
    expect(kanunNoNormallestir("1".repeat(9))).toBe("1".repeat(9));
    expect(kanunNoNormallestir("0" + "1".repeat(9))).toBe("1".repeat(9)); // baştaki sıfırlar sayılmaz
    for (const uzun of ["1".repeat(10), "9".repeat(30), "1".repeat(100_000), "0" + "1".repeat(10)]) {
      expect(kanunNoNormallestir(uzun)).toBeNull(); // sınırsız rakam dizisi adres/künye alanı olamaz
    }
  });

  test("test_kanun_no_normallestir_cok_uzun_girdide_hizli", () => {
    const baslangic = performance.now();
    expect(kanunNoNormallestir("0".repeat(2_000_000) + "5")).toBe("5");
    expect(kanunNoNormallestir("7".repeat(2_000_000))).toBeNull();
    expect(performance.now() - baslangic).toBeLessThan(5000); // doğrusal; üst sınır bol
  });

  test.each(["", "0", "000", "6698/A", "12a", "-5", " 6698", "6698 ", "6698\n", "٦٦٩٨", "６６９８", "5.0"])(
    "test_kanun_no_normallestir_rakam_dizisi_degilse_ya_da_yalniz_sifirsa_none %j",
    (no) => {
      expect(kanunNoNormallestir(no)).toBeNull();
    },
  );

  test("kanunNoNormallestir tr-uri.ts'tekinin AYNI işlevidir (ortak.ts'te kopya yok)", () => {
    expect(kanunNoNormallestir).toBe(trUri.kanunNoNormallestir);
    expect(ortak.kanunNoNormallestir).toBe(trUri.kanunNoNormallestir);
    expect(kanunNoNormallestir(null as unknown as string)).toBeNull(); // dize olmayan girdi (Python: TypeError) çağıran hatasıdır; adaptörler dize verir
  });
});

describe("test_bos_mu", () => {
  test.each([
    [null, true],
    [undefined, true],
    ["", true],
    ["   ", true],
    ["\n\t", true],
    ["\u00a0", true], // Python `str.strip()` NBSP'yi de keser
    ["\u3000", true],
    ["\u001c", true], // Python boşluğu: U+001C
    ["\u0085", true],
    ["\ufeff", false], // JS `trim()` bunu keser, Python `strip()` kesmez
    ["\u200b", false],
    ["a", false],
    [0, false],
    [[], false],
    [false, false],
    [" a ", false],
    [{}, false],
  ])("%j → %s", (deger, bos) => {
    expect(bosMu(deger)).toBe(bos);
  });
});

/** Korunan yardımcı adları: bunlar kaynak katmanında yalnız `ortak.ts`, `bedesten-ortak.ts`, `saat-tr.ts` ve `truri.ts`'te BİLDİRİLEBİLİR. */
const KORUNAN_ADLAR = [
  "kanunNoNormallestir",
  "bosMu",
  "metinYaDaNone",
  "pozitifSayi",
  "tamSayiMi",
  "temizMetin",
  "ayrintiMetni",
  "gunOku",
  "tarihCoz",
  "kimlikDenetle",
  "metniDenetle",
  "sayfalamaDenetle",
  "numaralariDenetle",
  "metinListesiDenetle",
  "belgeKur",
  "veriyiAyikla",
  "belgeCoz",
  "belgeIstegi",
  "turleriDenetle",
  "bugun",
  "simdiIso",
  "simdiUtc",
];
const AD_DESENI = `(?:${KORUNAN_ADLAR.join("|")})`;
/** Yalnız `function X(` bildirimleri ve `export const|let|var X` bildirimleri: yerel bir `const bugun = ...` DEĞİŞKENİ (içe aktarılan işlevin sonucu vb.) ihlal sayılmaz. */
const KOPYA_BILDIRIMI = new RegExp(`\\bfunction\\*?\\s+${AD_DESENI}\\s*[(<]|\\bexport\\s+(?:const|let|var)\\s+${AD_DESENI}\\b`);
const YORUM_SATIRI = /^\s*(\/\/|\*|\/\*)/;

/** Bir kaynak satırı korunan bir yardımcıyı YENİDEN bildiriyor mu? (Yorum satırları sayılmaz.) */
function kopyaBildirimiMi(satir: string): boolean {
  return !YORUM_SATIRI.test(satir) && KOPYA_BILDIRIMI.test(satir);
}

test("kopya bildirimi deseni: işlev bildirimlerini ve dışa aktarılan sabitleri yakalar, yerel değişkenleri ve yorumları yakalamaz", () => {
  for (const ihlal of [
    "function bugun() {",
    "export function bosMu(deger: unknown): boolean {",
    "export async function belgeCoz(veri: Record<string, unknown>) {",
    "async function belgeKur(ham) {",
    "function* gunOku(x) {",
    "function temizMetin<T>(x: T) {",
    "export const simdiIso = () => 1;",
    "export let bugun = 1;",
  ]) {
    expect(kopyaBildirimiMi(ihlal), ihlal).toBe(true);
  }
  for (const temiz of [
    "const bugun = new Date();",
    "  const bosMu = bosMuMu(x);",
    "let simdiIso = ortak.simdiIso();",
    'import { bugun } from "../saat-tr";',
    "const x = bugun();",
    "ortak.bosMu(1)",
    "function bugunYaz() {",
    "function xbugun() {",
    "export const bugunKi = 1;",
    "// function bugun() {",
    " * export function bosMu() {",
  ]) {
    expect(kopyaBildirimiMi(temiz), temiz).toBe(false);
  }
});

test("test_kopya_yardimci_kalmadi: ortak yardımcılar kaynak katmanında yalnız ortak.ts, bedesten-ortak.ts, saat-tr.ts ve truri.ts'te bildirilir", () => {
  const kok = join(DEPO_KOKU, "gateway", "src", "kaynak");
  const izinli = new Set(["ortak.ts", "bedesten-ortak.ts", "saat-tr.ts", "truri.ts"]);
  const dosyalar: string[] = [];
  const gez = (d: string): void => {
    for (const ad of readdirSync(d)) {
      const yol = join(d, ad);
      if (statSync(yol).isDirectory()) gez(yol);
      else if (ad.endsWith(".ts")) dosyalar.push(yol);
    }
  };
  gez(kok);
  const goreli = (y: string): string => y.slice(kok.length + 1).replace(/\\/g, "/");
  const ihlaller = dosyalar
    .filter((y) => !izinli.has(goreli(y)))
    .filter((y) => readFileSync(y, "utf-8").split(/\r?\n/).some(kopyaBildirimiMi))
    .map(goreli);
  expect(ihlaller).toEqual([]);
});

// --- tamsayı, nesne, sayı, metin ----------------------------------------------------------------------------------

describe("tamSayiMi / nesneMi", () => {
  test("tamSayiMi: yalnız güvenli tamsayı (bool, kesirli, metin, null değil)", () => {
    for (const d of [0, 1, -1, 5, 2 ** 31, Number.MAX_SAFE_INTEGER]) expect(tamSayiMi(d), String(d)).toBe(true);
    for (const d of [true, false, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "1", null, undefined, [], {}, Number.MAX_SAFE_INTEGER + 1, 10 ** 20]) {
      expect(tamSayiMi(d), String(d)).toBe(false);
    }
  });

  test("nesneMi: JSON nesnesi (dizi ve null değil)", () => {
    expect(nesneMi({})).toBe(true);
    expect(nesneMi({ a: 1 })).toBe(true);
    for (const d of [null, undefined, [], [1], "x", 5, true]) expect(nesneMi(d)).toBe(false);
  });
});

describe("pozitifSayi", () => {
  // Python `pozitif_sayi` (Python 3.12 ile üretilmiş); `2.0` ve sınırsız `int` JS'te ayırt edilemez/temsil edilemez (modül belgesi).
  const vakalar: [unknown, number | null][] = [
    [1, 1],
    [5, 5],
    [123456789, 123456789],
    [1234567890, 1234567890], // sayı olarak sınırsız (yalnız METİN 9 haneyle sınırlı)
    [0, null],
    [-1, null],
    [true, null],
    [false, null],
    [1.5, null],
    ["5", 5],
    [" 5 ", 5],
    ["0", null],
    ["00", null],
    ["000000001", 1],
    ["1234567890", null], // 10 hane
    ["123456789", 123456789],
    ["-5", null],
    ["+5", null],
    ["5.0", null],
    ["", null],
    ["  ", null],
    ["5\n", 5],
    ["\u00a05\u00a0", 5],
    ["٥", null],
    ["１２", null],
    [null, null],
    [undefined, null],
    [[], null],
    ["1_0", null],
    ["0x10", null],
    ["1e3", null],
    ["5 5", null],
    [2 ** 53, null], // güvenli tamsayı değil (Python int olarak döner; belge)
  ];
  test.each(vakalar)("%j → %s", (girdi, beklenen) => {
    expect(pozitifSayi(girdi)).toBe(beklenen);
  });
});

describe("metinYaDaNone", () => {
  test.each([
    ["a", "a"],
    ["  a b  ", "a b"],
    ["", null],
    ["   ", null],
    ["\u00a0\u3000", null],
    [null, null],
    [undefined, null],
    [5, null],
    [["a"], null],
    ["\ufeffx", "\ufeffx"],
  ])("%j → %j", (girdi, beklenen) => {
    expect(metinYaDaNone(girdi)).toBe(beklenen);
  });
});

test("ekle: aynı uyarı bir kez yazılır, sıra korunur", () => {
  const u: string[] = [];
  ekle(u, "boyut_kirpildi");
  ekle(u, "filtre_yok_sayildi");
  ekle(u, "boyut_kirpildi");
  expect(u).toEqual(["boyut_kirpildi", "filtre_yok_sayildi"]);
});

// Etiketsiz (düz metin) alanlar `htmlMetne`den geçmez: süzgeç ortak yardımcılardadır. Vakalar Python `test_ortak.py`dekilerle aynıdır.
describe("görünmez yönerge karakterleri düz alana girmez", () => {
  const GORUNMEZ_VAKALARI = [
    ["Karar\u{e0049}\u{e007f} metni", "Karar metni"],
    ["a \u202e b\u202c", "a b"],
    ["\u2066\u061c\u{e0041}", ""],
    ["hâkim i\u0307şçi kâ\xadğıt a\u0302 x\u200dy", "hâkim i\u0307şçi kâ\xadğıt a\u0302 x\u200dy"],
    ["a\u{e0100}b\u{e01ef}c\u2061d\u2064e\ufff9f\ufffbg", "abcdefg"], // değişke seçici ekleri, görünmez işleçler, satır arası imleri
  ] as const;
  test.each(GORUNMEZ_VAKALARI)("%j → %j", (girdi, beklenen) => {
    expect(temizMetin(girdi)).toBe(beklenen);
    expect(tekSatir(girdi)).toBe(beklenen);
    const ham = metinYaDaNone(girdi);
    expect(ham === null).toBe(beklenen === "");
    expect((ham ?? "").replace(/ +/g, " ")).toBe(beklenen);
  });
});

describe("temizMetin", () => {
  // [girdi, azami, beklenen]: Python `temiz_metin` ile üretilmiştir.
  const vakalar: [string, number | null, string][] = [
    ["a\nb\x00c", null, "a b c"],
    ["  a   b\t\tc  ", null, "a b c"],
    ["a\u00a0b\u3000c", null, "a b c"],
    ["a\x1cb\x85c", null, "a b c"],
    ["\ufeffx\u200by", null, "\ufeffx\u200by"], // U+FEFF ve U+200B Python boşluğu değildir
    ["x".repeat(300), 200, "x".repeat(200)],
    ["😀".repeat(300), 5, "😀".repeat(5)],
    ["a😀b😀c", 3, "a😀b"],
    ["a😀b😀c", 2, "a😀"],
    ["éé", 1, "é"],
    ["", 5, ""],
    ["abc", 0, ""],
    ["   ", null, ""],
    ["a\u2028b", null, "a b"],
    ["e\u0301x", 2, "e\u0301"], // kod noktası sayar (birleşik karakter ayrı sayılır)
    ["\x7fa\x7f", null, "a"],
    ["abcd", -1, "abc"], // Python s[:-1]: negatif azami sondan atar
    ["a😀b😀c", -1, "a😀b😀"],
    ["ab", -5, ""],
  ];
  test.each(vakalar)("%j (azami %s)", (girdi, azami, beklenen) => {
    expect(temizMetin(girdi, azami)).toBe(beklenen);
  });

  test("kesilen metin yetim vekil içermez", () => {
    const k = temizMetin("😀".repeat(10), 3);
    expect(Array.from(k)).toHaveLength(3);
    expect(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(k)).toBe(false);
  });

  test("DENETIM_KARAKTERLERI global durum taşımaz (lastIndex)", () => {
    for (let i = 0; i < 3; i += 1) expect(DENETIM_KARAKTERLERI.test("a\nb")).toBe(true);
    expect(temizMetin("a\nb")).toBe("a b");
    expect(AYRINTI_AZAMI_KARAKTER).toBe(200);
  });

  test("büyük girdide doğrusal", () => {
    const bas = performance.now();
    expect(temizMetin("a \n".repeat(500_000))).toHaveLength(500_000 * 2 - 1);
    expect(performance.now() - bas).toBeLessThan(5000);
  });
});

describe("pythonMetni / ayrintiMetni (Python `str()`)", () => {
  // [girdi, beklenen]: Python `ayrinti_metni(girdi)` ile üretilmiştir.
  const vakalar: [unknown, string][] = [
    ["düz", "düz"],
    ["a\nb\x00" + "x".repeat(300), "a b " + "x".repeat(196)],
    [null, "None"],
    [true, "True"],
    [false, "False"],
    [0, "0"],
    [1, "1"],
    [1.5, "1.5"],
    [[1, "a", null, true, ["b"]], "[1, 'a', None, True, ['b']]"],
    [{ a: 1, b: "x'y", c: null, d: [1.5, "é"] }, "{'a': 1, 'b': \"x'y\", 'c': None, 'd': [1.5, 'é']}"],
    [["it's", 'say "hi"', "both ' and \""], "[\"it's\", 'say \"hi\"', 'both \\' and \"']"],
    [{ "k\n": "\t" }, "{'k\\n': '\\t'}"],
    [["\x7f\u200b\u2028é😀\u00a0"], "['\\x7f\\u200b\\u2028é😀\\xa0']"],
    ["FMTY=ERROR", "FMTY=ERROR"],
  ];
  test.each(vakalar)("%j", (girdi, beklenen) => {
    expect(ayrintiMetni(girdi)).toBe(beklenen);
  });

  test("pythonMetni: dize olduğu gibi; undefined None", () => {
    expect(pythonMetni("x\ny")).toBe("x\ny");
    expect(pythonMetni(undefined)).toBe("None");
    expect(pythonMetni(10 ** 20)).toBe("100000000000000000000");
  });

  test("ayrintiMetni en çok 200 kod noktası", () => {
    expect(Array.from(ayrintiMetni("😀".repeat(500)))).toHaveLength(200);
  });
});

// --- tarih --------------------------------------------------------------------------------------------------------

describe("gunOku (Python gun_oku; 3.12 `datetime.fromisoformat` ile birebir)", () => {
  // [girdi, beklenen]: Python 3.12 `_ortak.gun_oku` ile üretilmiştir; "HATA" = ValueError/OverflowError (TS: RangeError).
  const GUN_OKU: [unknown, string | null][] = [
    ["2025-06-03", "2025-06-03"],
    ["2024-12-31T21:00:00.000Z", "2025-01-01"],
    ["2024-12-31T20:59:59.999Z", "2024-12-31"],
    ["2024-12-31T21:00:00+00:00", "2025-01-01"],
    ["2025-01-01T00:00:00+03:00", "2025-01-01"],
    ["2024-12-31T23:30:00-05:00", "2025-01-01"],
    ["2024-12-31 21:00:00", "2024-12-31"],
    ["2024-12-31T21:00:00", "2024-12-31"],
    ["20241231T210000Z", "2025-01-01"],
    ["2025-W23-2", "2025-06-03"],
    ["2025W232", "2025-06-03"],
    ["2025-W01", "2024-12-30"],
    ["2020-W53-1", "2020-12-28"],
    ["2025-W53-1", "HATA"],
    ["03.06.2025", "2025-06-03"],
    ["  2025-06-03  ", "2025-06-03"],
    ["2025-06-03\n", "2025-06-03"],
    ["2011-02-03T22:00:00Z", "2011-02-04"],
    ["2011-02-03T21:59:59Z", "2011-02-03"],
    ["2015-03-29T00:30:00Z", "2015-03-29"],
    ["2016-09-07T20:59:59Z", "2016-09-07"],
    ["2016-09-07T21:00:00Z", "2016-09-08"],
    ["1985-03-30T22:30:00Z", "1985-03-31"],
    ["2025-06-03T10:00:00.1234567Z", "2025-06-03"],
    ["2025-06-03T10", "2025-06-03"],
    ["2025-06-03T10:00", "2025-06-03"],
    ["2025-06-03T10:00:00,5", "2025-06-03"],
    ["2025-06-03t10:00:00", "2025-06-03"],
    ["2025-06-03_10:00:00", "2025-06-03"],
    ["2025-06-03T10:00:00+03:99", "2025-06-03"],
    ["2025-06-03T10:00:00 +03:00", "2025-06-03"],
    ["0001-01-01T00:00:00Z", "0001-01-01"],
    ["0001-01-01", "0001-01-01"],
    ["9999-12-31", "9999-12-31"],
    ["9999-12-31T20:59:59Z", "9999-12-31"],
    ["2025-06-03T21:00:00-00:00", "2025-06-04"],
    ["2025-06-03T21:00:00+0000", "2025-06-04"],
    ["2025-02-30", "HATA"],
    ["2025-02-29", "HATA"],
    ["2024-02-29", "2024-02-29"],
    ["0000-01-01", "HATA"],
    ["31.02.2025", "HATA"],
    ["3.6.2025", "HATA"],
    ["00.01.2025", "HATA"],
    ["29.02.2024", "2024-02-29"],
    ["29.02.2025", "HATA"],
    ["", null],
    ["   ", "HATA"],
    ["x", "HATA"],
    ["2025-06-03T", "HATA"],
    ["2025-06-03T24:00:00", "HATA"],
    ["2025-06-03T10:60", "HATA"],
    ["2025-06-03T10:00:60", "HATA"],
    ["2025-06-03T10:00:00+24:00", "HATA"],
    ["2025-06-03T10:00:00Zjunk", "HATA"],
    ["2025-06-03T10:00:00.", "HATA"],
    ["0001-01-01T00:00:00+03:00", "HATA"],
    ["9999-12-31T22:59:59Z", "HATA"], // İstanbul'da yıl 10000: Python OverflowError
    ["9999-12-31T23:00:00Z", "HATA"],
    ["\u0662\u0660\u0662\u0665-\u0660\u0666-\u0660\u0663", "HATA"], // Arap-Hint rakamları
    ["\uff12\uff10\uff12\uff15-\uff10\uff16-\uff10\uff13", "HATA"], // tam genişlikli rakamlar
    ["2025-06-03\u0000", "HATA"],
    ["2025-6-3", "HATA"],
    ["2025/06/03", "HATA"],
    ["2025-06-03T10:00:00+3", "HATA"],
    ["2025-W00-1", "HATA"],
    ["2025-W54-1", "HATA"],
    ["2025-W01-8", "HATA"],
  ];

  test.each(GUN_OKU)("%j → %s", (girdi, beklenen) => {
    if (beklenen === "HATA") expect(() => gunOku(girdi)).toThrow(RangeError);
    else expect(gunOku(girdi)).toBe(beklenen);
  });

  test("boş değerler null; metin olmayan RangeError", () => {
    expect(gunOku(null)).toBeNull();
    expect(gunOku(undefined)).toBeNull();
    expect(gunOku("")).toBeNull();
    for (const d of [5, 1.5, true, [], {}, ["2025-06-03"], new Date()]) expect(() => gunOku(d), String(d)).toThrow(RangeError);
  });

  test("yetim vekil içeren değer RangeError (Python: UTF-8'e çevrilemez)", () => {
    expect(() => gunOku("2025-06-03\ud800")).toThrow(RangeError);
    expect(() => gunOku("2025-06-03T\udc00")).toThrow(RangeError);
  });

  test("hata iletisi girdiyi içermez (kişisel veri günlüğe/ayrıntıya sızmasın)", () => {
    for (const d of ["gizli-ad-2025", "2025-02-30"]) {
      try {
        gunOku(d);
      } catch (e) {
        expect(String((e as Error).message)).not.toContain(d);
      }
    }
  });

  test("kalıplar demirlidir (satır sonu ve fazlalık eşleşmez)", () => {
    expect(TARIH_KALIBI.test("2025-06-03")).toBe(true);
    expect(TARIH_KALIBI.test("2025-06-03\n")).toBe(false);
    expect(TARIH_TR_KALIBI.test("03.06.2025")).toBe(true);
    expect(TARIH_TR_KALIBI.test("3.6.2025")).toBe(false);
  });

  test("çok uzun girdide doğrusal", () => {
    const bas = performance.now();
    expect(() => gunOku("x".repeat(1_000_000))).toThrow(RangeError);
    expect(() => gunOku("2025-06-03" + " ".repeat(1_000_000) + "x")).toThrow(RangeError);
    expect(gunOku("2025-06-03" + " ".repeat(1_000_000))).toBe("2025-06-03");
    expect(performance.now() - bas).toBeLessThan(5000);
  });
});

describe("tarihCoz", () => {
  test("null/undefined → null; geçerli YYYY-AA-GG aynen", () => {
    expect(tarihCoz(null)).toBeNull();
    expect(tarihCoz(undefined)).toBeNull();
    expect(tarihCoz("2025-06-03")).toBe("2025-06-03");
    expect(tarihCoz("2024-02-29")).toBe("2024-02-29");
    expect(tarihCoz("0001-01-01")).toBe("0001-01-01");
    expect(tarihCoz("9999-12-31")).toBe("9999-12-31");
  });

  test.each([
    "2025-02-29",
    "0000-01-01",
    "2025-6-3",
    "2025-06-03\n",
    " 2025-06-03",
    "03.06.2025",
    "",
    "２０２５-０６-０３",
    "2025-13-01",
    "2025-00-10",
    "2025-06-03T10:00:00Z",
    20250603,
    true,
    ["x"],
    {},
  ])("gecersiz_tarih: %j", (d) => {
    expect(sebepAyrinti(() => tarihCoz(d))).toEqual(["ayristirma", "gecersiz_tarih"]);
  });

  test("JS Date kabul edilmez (Python `datetime` gibi)", () => {
    expect(sebepAyrinti(() => tarihCoz(new Date("2025-06-03T00:00:00Z")))).toEqual(["ayristirma", "gecersiz_tarih"]);
  });
});

// --- girdi doğrulama ------------------------------------------------------------------------------------------------

describe("kimlikDenetle (kalıba tam uyum)", () => {
  const KALIP = /[A-Za-z0-9_-]{1,64}/;
  test.each(["a", "A-b_9", "104383", "sentetik-madde-1", "1".repeat(64)])("geçerli %j", (k) => {
    expect(kimlikDenetle(k, KALIP)).toBe(k);
  });

  test.each(["", " ", "a b", "a/b", "../x", "a?b=1", "a\n", "x".repeat(65), "ğ", "1;2", null, undefined, 123, 4.5, true, ["a"], {}, "a\u00a0", "٣"])(
    "gecersiz_kimlik: %j",
    (k) => {
      expect(sebepAyrinti(() => kimlikDenetle(k, KALIP))).toEqual(["ayristirma", "gecersiz_kimlik"]);
    },
  );

  test("tam eşleşme: çıplak kalıp alternatifli olsa da tüm metni arar (Python fullmatch)", () => {
    const k = /a|ab/;
    expect(tamEslesir(k, "ab")).toBe(true); // `^a$|^ab$` olsaydı da, `^(?:a|ab)$` doğru çalışır
    expect(tamEslesir(k, "abc")).toBe(false);
    expect(tamEslesir(/[0-9]+/, "123\n")).toBe(false);
    expect(tamEslesir(/[0-9]+/g, "123")).toBe(true); // `g` bayrağı lastIndex sızdırmaz
    expect(tamEslesir(/[0-9]+/g, "123")).toBe(true);
  });
});

describe("metniDenetle", () => {
  test("yok ya da metin kabul edilir (boşluk dahil)", () => {
    for (const d of [null, undefined, "", "a", "   "]) expect(() => metniDenetle(d, "gecersiz_phrase")).not.toThrow();
  });
  test.each([5, [], ["a"], {}, true, 0])("başka tip → ayristirma/ayrinti: %j", (d) => {
    expect(sebepAyrinti(() => metniDenetle(d, "gecersiz_phrase"))).toEqual(["ayristirma", "gecersiz_phrase"]);
  });
});

describe("sayfalamaDenetle", () => {
  test.each([
    [1, 1, 1],
    [0, 1, 0],
    [5, 5, 5],
    [2 ** 40, 1, 1],
  ])("geçerli (%s, %s, ilk %s)", (s, b, ilk) => {
    expect(() => sayfalamaDenetle(s, b, ilk)).not.toThrow();
  });

  test.each([
    [0, 1, 1],
    [1, 0, 1],
    [-1, 1, 0],
    [1, true, 1],
    [true, 1, 1],
    [1.5, 1, 1],
    ["1", 1, 1],
    [1, "1", 1],
    [null, 1, 1],
    [4, 5, 5],
  ])("gecersiz_sayfalama (%j, %j, ilk %s)", (s, b, ilk) => {
    expect(sebepAyrinti(() => sayfalamaDenetle(s, b, ilk))).toEqual(["ayristirma", "gecersiz_sayfalama"]);
  });

  test("ilk_sayfa varsayılanı 1", () => {
    expect(() => sayfalamaDenetle(1, 1)).not.toThrow();
    expect(sebepAyrinti(() => sayfalamaDenetle(0, 1))).toEqual(["ayristirma", "gecersiz_sayfalama"]);
  });
});

describe("numaralariDenetle", () => {
  test.each([{}, { a: null }, { a: undefined }, { a: 1, b: 2 }, { a: 2 ** 40 }, { a: 1, b: null, c: 7 }])("geçerli %j", (n) => {
    expect(() => numaralariDenetle(n)).not.toThrow();
  });
  test.each([{ a: 0 }, { a: -1 }, { a: true }, { a: false }, { a: 1.5 }, { a: "1" }, { a: 1, b: null, c: 0 }])("gecersiz_esas_karar_no %j", (n) => {
    expect(sebepAyrinti(() => numaralariDenetle(n))).toEqual(["ayristirma", "gecersiz_esas_karar_no"]);
  });
});

describe("metinListesiDenetle", () => {
  test("geçerli liste kopya olarak döner", () => {
    const girdi = ["a", "b"];
    const sonuc = metinListesiDenetle(girdi, "gecersiz_x");
    expect(sonuc).toEqual(["a", "b"]);
    expect(sonuc).not.toBe(girdi);
    expect(metinListesiDenetle(["a", "a", "a"], "gecersiz_x", 3)).toHaveLength(3);
  });
  test.each([
    [[], null],
    [["a", " "], null],
    [["a", "a", "a"], 2],
    [null, null],
    ["ab", null],
    [[1], null],
    [["\u3000"], null],
    [["a", "\u0085"], null],
    [{}, null],
    [5, null],
    [["a", null], null],
  ])("gecersiz_x: %j (azami %s)", (g, azami) => {
    expect(sebepAyrinti(() => metinListesiDenetle(g, "gecersiz_x", azami))).toEqual(["ayristirma", "gecersiz_x"]);
  });
});

// --- belge ----------------------------------------------------------------------------------------------------------

describe("belgeKur", () => {
  const enc = new TextEncoder();

  test("küçük ham bayt: sha256 ve base64 dolu, künye yok, uyarı yok", async () => {
    const ham = enc.encode("<p>merhaba</p>");
    const belge = await belgeKur(ham, "text/html", "merhaba");
    expect(belge).toEqual({
      kunye: null,
      mime: "text/html",
      metin: "merhaba",
      ham_sha256: createHash("sha256").update(ham).digest("hex"),
      ham_b64: Buffer.from(ham).toString("base64"),
      uyarilar: [],
    });
    expect(tipler.Belge.safeParse(belge).success).toBe(true);
  });

  test("test_tam_sinirdaki_ham_belgede_ham_b64_dolu: tam 2 MiB", async () => {
    const ham = new Uint8Array(tipler.HAM_B64_AZAMI_BAYT).fill(0x61);
    const belge = await belgeKur(ham, "text/html", "a");
    expect(belge.ham_b64).not.toBeNull();
    expect(Buffer.from(belge.ham_b64!, "base64").equals(Buffer.from(ham))).toBe(true);
    expect(belge.ham_b64!.length).toBe(tipler.HAM_B64_AZAMI_KARAKTER);
  });

  test("test_buyuk_ham_belgede_ham_b64_none_ama_sha_dolu: 2 MiB + 1", async () => {
    const ham = new Uint8Array(tipler.HAM_B64_AZAMI_BAYT + 1).fill(0x61);
    const belge = await belgeKur(ham, "application/pdf", "a");
    expect(belge.ham_b64).toBeNull();
    expect(belge.ham_sha256).toBe(createHash("sha256").update(ham).digest("hex"));
  });

  test("ikili baytların tamamı (0x00–0xff) base64'te kayıpsız", async () => {
    const ham = Uint8Array.from({ length: 512 }, (_, i) => i % 256);
    const belge = await belgeKur(ham, "application/pdf", "x");
    expect(Buffer.from(belge.ham_b64!, "base64").equals(Buffer.from(ham))).toBe(true);
  });

  test("boş ham bayt: bilinen SHA-256", async () => {
    const belge = await belgeKur(new Uint8Array(0), "text/html", "x");
    expect(belge.ham_sha256).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(belge.ham_b64).toBe("");
  });
});

// --- modeller: tipler.ts'ten yeniden dışa aktarım ---------------------------------------------------------------------

describe("modeller (zod; tipler.ts ile aynı nesneler, ikinci tanım yok)", () => {
  test("her model tipler.ts'teki ile aynı nesne", () => {
    for (const ad of ["Kunye", "MevzuatKunye", "RGKalemi", "MaddeDugumu", "AramaSonucu", "Belge", "Sonuc", "AltMahkeme", "HAM_B64_AZAMI_BAYT", "HAM_B64_AZAMI_KARAKTER"] as const) {
      expect((ortak as Record<string, unknown>)[ad], ad).toBe((tipler as Record<string, unknown>)[ad]);
    }
  });

  const oku = (...yol: string[]): any => JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", ...yol), "utf-8"));

  test("sözleşme fixture'ları: sonuç tipleri `tip` alanına göre ayrılır (test_sonuc_tipleri_tip_alanina_gore_ayrilir)", () => {
    const sonuclar = oku("zarf", "gecerli_karisik_tipler.json").sonuclar as unknown[];
    const cozulen = sonuclar.map((s) => ortak.Sonuc.parse(s));
    const tipler_ = new Set(cozulen.map((s) => s.tip));
    expect(tipler_.has("karar") && tipler_.has("mevzuat") && tipler_.has("rg")).toBe(true);
    for (const s of sonuclar as { tip: string }[]) {
      if (s.tip === "karar") expect(ortak.Kunye.safeParse(s).success).toBe(true);
      if (s.tip === "mevzuat") expect(ortak.MevzuatKunye.safeParse(s).success).toBe(true);
      if (s.tip === "rg") expect(ortak.RGKalemi.safeParse(s).success).toBe(true);
      if (s.tip === "madde_dugumu") expect(ortak.MaddeDugumu.safeParse(s).success).toBe(true);
    }
  });

  test("işçi fixture'ları: arama → AramaSonucu, belge → Belge", () => {
    expect(ortak.AramaSonucu.safeParse(oku("isci", "arama.json").sonuc).success).toBe(true);
    expect(ortak.Belge.safeParse(oku("isci", "belge.json").sonuc).success).toBe(true);
  });

  test("modeller sıkıdır: bilinmeyen alan ve resmi_link'siz karar reddedilir", () => {
    const k = oku("zarf", "gecerli_karisik_tipler.json").sonuclar.find((s: { tip: string }) => s.tip === "karar");
    expect(ortak.Kunye.safeParse({ ...k, ekstra: 1 }).success).toBe(false);
    const { resmi_link: _atilan, ...linksiz } = k;
    expect(ortak.Kunye.safeParse(linksiz).success).toBe(false);
  });
});
