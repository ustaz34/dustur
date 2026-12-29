// TÜFE sorgusunun okunması (Tur 43, düzeltme 1). Tablodaki ay VERİNİN ayıdır; «Ocak 2026 kira artış oranı» Aralık 2025 verisidir. Yanlış okunan sorgu başka bir ayın oranını verirdi.

import { describe, expect, test } from "vitest";

import { tufeSorgusu } from "../../../src/resmi-veri/tufe-sorgu";

const no = (yazim: string): number => Number(yazim.slice(0, 4)) * 12 + Number(yazim.slice(5)) - 1;
const ay = (n: number): string => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
const [ILK, SON] = [no("2005-01"), no("2026-11")];

/** Sorgunun seçtiği veri ayları, `a..b` kısaltmasıyla; belirsizse `?`, ay ve yıl istemiyorsa `*`. */
function secilen(sorgu: string): string {
  const o = tufeSorgusu(sorgu, ILK, SON);
  if (o.tur !== "secim") return o.tur === "belirsiz" ? "?" : "*";
  const dilim: [number, number][] = [];
  for (let n = ILK; n <= no("2027-12"); n++) {
    if (!o.uyar(n)) continue;
    const onceki = dilim.at(-1);
    if (onceki !== undefined && onceki[1] === n - 1) onceki[1] = n;
    else dilim.push([n, n]);
  }
  return dilim.map(([a, b]) => (a === b ? ay(a) : `${ay(a)}..${ay(b)}`)).join(" ");
}
const butunAylar = (ayNo: number): string => Array.from({ length: 23 }, (_, i) => ay((2005 + i) * 12 + ayNo - 1)).join(" ");

describe("veri ayı: kira niyeti yoksa yazılan ay", () => {
  test.each([
    "2026-03", "3/2026", "03.2026", "2026/3", "mart 2026", "Mart ayı 2026", "2026 mart", "2026 yılı mart ayı", "Mart ayında 2026", "2026-mart", "mart-2026", "2026 yılının Mart ayında",
    "2026 yılı 3. ay", "3. ay 2026", "2026 03", "15.03.2026", "15 Mart 2026", "2026'da martta", "Mart'ın 2026", "marttan 2026", "2026 yılı Mart ayının TÜFE oranı", "%25 zamlı TÜFE değil mart 2026 verisi 12 aylık", "2026-03-01", "01.03.2026",
  ])("«%s» → 2026-03", (sorgu) => {
    expect(secilen(sorgu)).toBe("2026-03");
  });

  test.each([
    ["Kasım'ın 2025", "2025-11"],
    ["2026 yılının Kasım ayında", "2026-11"],
    ["ağustostan 2025", "2025-08"],
    ["2026 ocakta", "2026-01"],
    ["2025 aralık, 2026 ocak", "2025-12..2026-01"],
    ["aralık 2025, ocak 2026", "2025-12..2026-01"],
    ["kasım 2025 ve ağustos 2026", "2025-11 2026-08"],
    ["2025-12 2026-10", "2025-12 2026-10"],
    ["2026 ocak ve mart", "2026-01 2026-03"],
    ["ocak, mart 2026", "2026-01 2026-03"],
    ["ocak 2024 ve 2025", "2024-01 2025-01"],
    ["2026", "2026-01..2026-12"],
    ["2025 ve 2026", "2025-01..2026-12"],
    ["2024 ve 2026", "2024-01..2024-12 2026-01..2026-12"],
    ["TÜİK 2026 yılı", "2026-01..2026-12"],
    ["Marrt 2026", "2026-01..2026-12"],
    ["March 2026", "2026-01..2026-12"],
    ["şubat", butunAylar(2)],
  ])("«%s»", (sorgu, beklenen) => {
    expect(secilen(sorgu)).toBe(beklenen);
  });
});

describe("aralık", () => {
  test.each([
    ["Aralık 2025 - Kasım 2026", "2025-12..2026-11"],
    ["Aralık 2025-Kasım 2026", "2025-12..2026-11"],
    ["2025-12 - 2026-11", "2025-12..2026-11"],
    ["ocak 2025 – mart 2025", "2025-01..2025-03"],
    ["Ocak-Mart 2026", "2026-01..2026-03"],
    ["ocak ile mart 2026", "2026-01..2026-03"],
    ["2026 ocak ve mart arası", "2026-01..2026-03"],
    ["ocaktan marta 2026", "2026-01..2026-03"],
    ["2020-2026", "2020-01..2026-12"],
    ["2026-2020", "2020-01..2026-12"],
    ["2024 ile 2026 arasında", "2024-01..2026-12"],
    ["2024-2026 aralığında", "2024-01..2026-12"],
    ["2024'ten 2025'e kadar", "2024-01..2025-12"],
    ["2024'ten bugüne", "2024-01..2026-11"],
    ["2024 yılından beri", "2024-01..2026-11"],
    ["ocak 2024 sonrası", "2024-01..2026-11"],
    ["mart 2025'ten itibaren", "2025-03..2026-11"],
    ["2006 öncesi", "2005-01..2006-12"],
    ["haziran 2005 öncesi", "2005-01..2005-06"],
    ["2006 yılına kadar", "2005-01..2006-12"],
  ])("«%s»", (sorgu, beklenen) => {
    expect(secilen(sorgu)).toBe(beklenen);
  });
});

describe("kira niyeti: yazılan ay kira ayıdır, bir önceki ayın verisi verilir", () => {
  test.each([
    ["Aralık 2026 kira", "2026-11"],
    ["Ocak 2026 kira artış oranı", "2025-12"],
    ["2026 Ocak ayında yenilenen sözleşme için kira artışı", "2025-12"],
    ["kiracıya ocak 2026'da ne kadar zam yapılır", "2025-12"],
    ["kontratım 2026 mayısında doluyor", "2026-04"],
    ["ev sahibi 2026 mart", "2026-02"],
    ["mal sahibinin istediği artış, mart 2026", "2026-02"],
    ["kira için 12 ay ortalaması ocak 2026", "2025-12"],
    ["Ocak 2027 kira", "2026-12"],
    ["kira Ocak-Mart 2026", "2025-12..2026-02"],
    ["kira 2025 ocak, 2026 ocak", "2024-12 2025-12"],
    ["ocak 2025'ten beri kira", "2024-12..2026-11"],
    ["ocak ayı kira artışı", butunAylar(12)],
    // Yalnız yıl yazılınca kaydırma yoktur: kira ayını satır söyler.
    ["2026 kira artışı", "2026-01..2026-12"],
    ["2020-2026 kira artışları", "2020-01..2026-12"],
  ])("«%s»", (sorgu, beklenen) => {
    expect(secilen(sorgu)).toBe(beklenen);
  });

  test.each([
    ["ne zaman açıklandı mart 2026", "2026-03"],
    ["kiraz mart 2026", "2026-03"],
    ["mart 2026 artış oranı", "2026-03"],
    ["emekli zammı hesabı 2025 aralık TÜFE", "2025-12"],
    ["maaş zammı ocak 2026", "2026-01"],
    ["iş sözleşmesi ihbar 2026 mart", "2026-03"],
    ["2026 haziran TÜFE yenilendi mi", "2026-06"],
    ["2026-01 zammı", "2026-01"],
  ])("kira sözü yoksa kaydırılmaz: «%s»", (sorgu, beklenen) => {
    expect(secilen(sorgu)).toBe(beklenen);
  });
});

describe("«N ay», göreli söz ve aralık sözü", () => {
  test.each([
    ["2026 kasım 12 ay ortalaması", "2026-11"],
    ["2026 yılı 11. ayında", "2026-11"],
    ["2026'nın 3. ayı", "2026-03"],
    ["2026'nın 3 ayı", "2026-03"],
    ["2024 yılından bu yana", "2024-01..2026-11"],
    ["2024'ten buyana", "2024-01..2026-11"],
    ["2024'ten şimdiye", "2024-01..2026-11"],
    ["2024'ten şimdiye kadar", "2024-01..2026-11"],
    ["2024'ten bugüne dek", "2024-01..2026-11"],
    ["2024'ten günümüze", "2024-01..2026-11"],
    ["Aralık-Şubat 2026", "2025-12..2026-02"],
    ["kira Aralık-Şubat 2026", "2025-11..2026-01"],
    ["5 yıldan sonra yenilenen mart 2026", "2026-03"],
    ["geçen yıl değil, 2025 aralık", "2025-12"],
  ])("«%s»", (sorgu, beklenen) => {
    expect(secilen(sorgu)).toBe(beklenen);
  });

  test.each([
    "2026 ilk 6 ay", "2026 ilk 3 ay enflasyon", "2026 son 3 ay", "2026 ilk altı ay", "3 ay önceki TÜFE", "ocak 2026'dan 3 ay sonra", "mart 2026'dan 2 yıl önce", "2026 6 ay", "3 aylık 2026", "2026 12 ay",
    "geçen yılın aralık ayında kira zammı", "geçen yıl", "bu yıl", "bu yıl ocak", "gelecek ay kira", "önümüzdeki ocak", "bu ayın oranı", "seneye kira", "2026 aralık-şubat",
    "geçtiğimiz 3 ayı ver", "geçen 6 ayı göster", "geçmiş üç ay", "önümüzdeki 3 ay kira", "önceki 6 ay", "geçtiğimiz yıl", "geçtiğimiz ocak", "geçtiğimiz ayın kira oranı",
  ])("emin olunmayan «%s» süzülmez", (sorgu) => {
    expect(secilen(sorgu)).toBe("?");
  });
});

describe("anlaşılamayan ve ay istemeyen sorgu", () => {
  test.each(["kira artış oranı", "TÜFE", "2026 13", "2026-13", "13/2026", "2026 ocak 45", "ocak mart 2025 2026 2024", "Marrt"])("«%s» süzülmez", (sorgu) => {
    expect(secilen(sorgu)).toBe("?");
  });

  test.each(["güncel kira artış oranı", "son TÜFE", "şu anki oran", "son 3 ay", "en güncel"])("«%s»: liste olağan verilir", (sorgu) => {
    expect(secilen(sorgu)).toBe("*");
  });

  test.each(["TBK 344 mart 2026", "6098 sayılı Kanun m. 344 mart 2026", "5 yıldan uzun sözleşme mart 2026"])("«%s»: madde ve süre sayıları ay sorgusunu bozmaz", (sorgu) => {
    expect(secilen(sorgu)).toBe("2026-03");
  });
});

describe("anlaşılan yazılır", () => {
  test.each([
    ["Ocak 2026 kira", "veri ayı 2025-12 (Ocak 2026 kira artış oranı)"],
    ["mart 2026", "veri ayı 2026-03 (Nisan 2026 kira artış oranı)"],
    ["ocak 2024 sonrası", "veri ayları 2024-01 … 2026-11 arası"],
    ["kasım 2025 ve ağustos 2026", "veri ayları 2025-11, 2026-08"],
    ["2026", "2026 yılının bütün ayları"],
    ["Marrt 2026", "2026 yılının bütün ayları"],
    ["2024 ve 2026 kira", "2024 ve 2026 yıllarının bütün ayları; satırdaki kira ayı bilgi.kira_ayi alanında"],
    ["şubat", "bütün yılların Şubat verisi"],
  ])("«%s»", (sorgu, beklenen) => {
    const o = tufeSorgusu(sorgu, ILK, SON);
    expect(o.tur === "secim" ? o.anlasilan : o.tur).toBe(beklenen);
  });

  test("uzun sorgu çabuk okunur", () => {
    const basla = Date.now();
    for (const parca of ["1 ", "ocak ", "2026-", "a", "12.", "kadar ", "'"]) tufeSorgusu(parca.repeat(5_000), ILK, SON);
    expect(Date.now() - basla).toBeLessThan(2_000);
  });
});
