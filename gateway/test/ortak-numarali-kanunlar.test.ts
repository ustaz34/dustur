// Aynı numarayı taşıyan kanunlar: yayım yılı ve adaş uyarısı (şerit M, M2). Düz Node, ağ yok.

import { describe, expect, test } from "vitest";

import { adasUyarisi, yayimYili } from "../src/ortak-numarali-kanunlar";
import { belge } from "./sahte-mevzuat";

const kunye = (no: string, ad: string, rg_sayisi: string | null, rg_tarihi: string | null = null) => ({ ...belge(no, ad), rg_sayisi, rg_tarihi });

describe("yayım yılı", () => {
  test("tarih yoksa Resmî Gazete sayısından okunur (kaynağın verdiği gerçek çiftler)", () => {
    for (const [sayi, tarih] of [
      ["904", "1928-06-03"], ["9013", "1955-05-25"], ["10696", "1961-01-02"], ["12355", "1966-07-22"], ["13576", "1970-08-11"], ["18681", "1985-03-01"], ["23962", "2000-02-12"], ["24335 (Mükerrer)", "2001-03-03"],
      ["26301", "2006-09-26"], ["29190", "2014-11-29"], ["33119", "2025-12-24"],
    ] as const) {
      const yil = Number(tarih.slice(0, 4));
      expect(Math.floor(yayimYili(kunye("1", "X", null, tarih))!), tarih).toBe(yil);
      expect(Math.abs(yayimYili(kunye("1", "X", sayi))! - yayimYili(kunye("1", "X", null, tarih))!), sayi).toBeLessThan(0.5);
    }
    // 765, 743 ve 818 sayılı kanunlar 1926'da yayımlandı: ilk dayanaktan küçük sayı da okunur
    for (const sayi of ["320", "339", "366"]) expect(Math.floor(yayimYili(kunye("1", "X", sayi))!), sayi).toBe(1926);
  });

  test("ikisi de yoksa ya da sayı okunamıyorsa bilinmez", () => {
    for (const sayi of [null, "", "Mükerrer"]) expect(yayimYili(kunye("1", "X", sayi))).toBeNull();
  });
});

describe("adaş uyarısı", () => {
  const YENI = kunye("4483", "MEMURLAR VE DİĞER KAMU GÖREVLİLERİNİN YARGILANMASI HAKKINDA KANUN", "23896");
  const ESKI = kunye("4483", "İZMİR TRAMVAY VE ELEKTRİK TÜRK ANONİM ŞİRKETİ HAKKINDA KANUN", "5472");
  const REHBER = kunye("6326", "TURİST REHBERLİĞİ MESLEĞİ KANUNU", "28331");

  test("ifadedeki yıl belgeninkiyse uyarı yok, değilse var; bir yıl fark yayım gecikmesidir", () => {
    expect(adasUyarisi("4483", [YENI, ESKI], 1999)).toBeNull();
    expect(adasUyarisi("6326", [REHBER], 2012)).toBeNull();
    expect(adasUyarisi("6326", [REHBER], 2011)).toBeNull();
    for (const yil of [1960, 2000, 2010, 2014]) expect(adasUyarisi("6326", [REHBER], yil)).toBe(`6326 = TURİST REHBERLİĞİ MESLEĞİ KANUNU 2012 yılından, ifadedeki tarih ${yil}; aynı numarayı taşıyan başka bir kanun aranıyor olabilir`);
  });

  test("ilk belge kanun değilse söylenecek bir şey yoktur: uyarı ilk sonucu anlatır", () => {
    const karar = { ...kunye("6326", "BİR DENEME KARARI (KARAR SAYISI: 6326)", "32000"), tur: "CB_KARAR" };
    for (const yil of [null, 1954, 1960]) {
      expect(adasUyarisi("6326", [karar, REHBER], yil)).toBeNull();
      expect(adasUyarisi("6326", [REHBER, karar], yil)).not.toBeNull();
    }
  });

  test("tarih yoksa: kaynakta iki kanun varsa ikisi de, öbürü kaynakta yoksa tarihi söylenir", () => {
    expect(adasUyarisi("4483", [YENI, ESKI], null)).toBe(`4483 numarasını birden çok kanun taşıyor (${YENI.ad}; ${ESKI.ad}), ifade hangisi olduğunu söylemiyor`);
    expect(adasUyarisi("6326", [REHBER], null)).toBe("6326 numarasını 7/3/1954 tarihli, kaynakta olmayan başka bir kanun da taşıyor; aranan o ise sonuç başka kanundur");
    expect(adasUyarisi("4857", [kunye("4857", "İŞ KANUNU", "25134")], null)).toBeNull();
  });

  test("ifadedeki tarih kaynakta olmayan adaşınsa kaynakta yok denir; belgenin yılı bilinmese de", () => {
    const yilsiz = kunye("6326", "TURİST REHBERLİĞİ MESLEĞİ KANUNU", null);
    for (const k of [REHBER, yilsiz]) expect(adasUyarisi("6326", [k], 1954)).toBe("6326 sayılı 7/3/1954 tarihli kanun kaynakta yok; TURİST REHBERLİĞİ MESLEĞİ KANUNU aynı numaralı başka bir kanundur");
    expect(adasUyarisi("6326", [yilsiz], 2012)).toBeNull();
  });

  test("tablodaki kanunun numarası tarihsizken onundur, başka yılın tarihi yazılmışsa değildir", () => {
    const [memur, harita] = [kunye("657", "DEVLET MEMURLARI KANUNU", "12056"), kunye("657", "HARİTA MÜDÜRİYETİ UMUMİYESİ KANUNU", "99")];
    expect(adasUyarisi("657", [memur, harita], null)).toBeNull();
    expect(adasUyarisi("657", [memur], 1925)).toContain("1965 yılından, ifadedeki tarih 1925");
  });

  test("aynı kanunun kaldırılmış hükümleri adaş değildir; belge yoksa söylenecek bir şey yoktur", () => {
    const kaldirilmis = { ...kunye("213", "VERGİ USUL KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "10705"), tur: "MULGA" };
    expect(adasUyarisi("213", [kunye("213", "VERGİ USUL KANUNU", "10705"), kaldirilmis], null)).toBeNull();
    expect(adasUyarisi("6326", [], null)).toBeNull();
  });
});
