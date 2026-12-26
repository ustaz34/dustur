// Python boşluk kümesi ve `pyKirp` (src/py-bosluk.ts; birleştirme D5). `tr-uri.ts` ve `araclar/madde-ayikla.ts` bunu paylaşır.
//
// Küme Python `str.isspace()` ile aynıdır (adapters-tr `truri.py`/`mevzuat_gov.py` Python `strip()`/`\s` kullanır): `tr-uri` eşlik fikstürleri
// (`contract/fixtures/tr-uri/ornekler.json`) `tr-uri.test.ts`'te geçer; burada küme tanımının iki biçimi (regex sınıfı ve kod birimi üyeliği) ve eski regex
// tabanlı kırpmayla davranış eşitliği BÜTÜN BMP'de sınanır.

import { describe, expect, test } from "vitest";

import { pyKirp as maddeAyiklaPyKirp } from "../src/araclar/madde-ayikla";
import { PYTHON_BOSLUGU, pyBosluk, pyKirp } from "../src/py-bosluk";

/** Eski (ikinci dereceden) uygulama: yalnız davranış karşılaştırması için, KISA girdilerde. */
const ESKI_KIRP = new RegExp(`^[${PYTHON_BOSLUGU}]+|[${PYTHON_BOSLUGU}]+$`, "g");
const SINIF = new RegExp(`^[${PYTHON_BOSLUGU}]$`);

describe("py-bosluk", () => {
  test("küme Python str.isspace() ile aynı: regex sınıfı ve kod birimi üyeliği bütün BMP'de eşit; bilinen üyeler ve üye olmayanlar", () => {
    const ayrilan: string[] = [];
    for (let kod = 0; kod <= 0xffff; kod++) {
      const harf = String.fromCharCode(kod);
      if (SINIF.test(harf) !== pyBosluk(kod)) ayrilan.push(kod.toString(16));
    }
    expect(ayrilan).toEqual([]);
    // Python'da boşluk (JS `trim()` ile farkı): U+001C–U+001F, U+0085; Python'da boşluk DEĞİL: U+FEFF, U+200B
    for (const kod of [0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000]) {
      expect(pyBosluk(kod), kod.toString(16)).toBe(true);
    }
    for (const kod of [0x00, 0x08, 0x0e, 0x1b, 0x21, 0x84, 0x86, 0x9f, 0xa1, 0x167f, 0x1681, 0x200b, 0x200c, 0x200d, 0x2027, 0x202a, 0x202e, 0x2060, 0x3001, 0xfeff]) {
      expect(pyBosluk(kod), kod.toString(16)).toBe(false);
    }
  });

  test("pyKirp bütün BMP kod birimlerinde eski regex kırpmasıyla aynı sonucu verir (uçta, ortada, tek başına)", () => {
    const ayrilan: string[] = [];
    for (let kod = 0; kod <= 0xffff; kod++) {
      const c = String.fromCharCode(kod);
      for (const girdi of [`${c}a${c}`, `a${c}b`, c, `${c}${c}x`, `x${c}${c}`]) {
        if (pyKirp(girdi) !== girdi.replace(ESKI_KIRP, "")) ayrilan.push(`${kod.toString(16)}:${JSON.stringify(girdi)}`);
      }
    }
    expect(ayrilan).toEqual([]);
    expect(pyKirp("")).toBe("");
    expect(pyKirp("   ")).toBe("");
    expect(pyKirp("\u0085\u001fa b\u3000")).toBe("a b");
    expect(pyKirp("\ufeffa\ufeff")).toBe("\ufeffa\ufeff"); // U+FEFF boşluk değildir
  });

  test("madde-ayikla.ts aynı işlevi yeniden dışa aktarır (tek uygulama)", () => {
    expect(maddeAyiklaPyKirp).toBe(pyKirp);
  });

  test("iki uçlu tarama doğrusaldır: 2 milyon karakterlik iç boşluk dizisi", () => {
    const bosluk = " ".repeat(2_000_000);
    const bas = performance.now();
    expect(pyKirp(`${bosluk}a${bosluk}b${bosluk}`)).toBe(`a${bosluk}b`);
    expect(performance.now() - bas).toBeLessThan(1000);
  });
});
