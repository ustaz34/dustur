// Türkçe normalleştirme, kökleyici, güvenli FTS sorgusu ve maskeleme: workerd'de AYNI çıktı (Arşiv temeli, Görev 1).
//
// `src/arsiv/normal.ts` Node'da sınanır (normal.test.ts). Üretimde koşacağı yer Workers olduğundan (Unicode özellik kaçışları `\p{L}`, lookbehind, `normalize`,
// `toLowerCase`) ortak örnek tabloları burada da koşturulur; böylece iki çalışma zamanında çıktının aynı olduğu sabitlenir.

import { describe, expect, test } from "vitest";

import { FTS_SIRALAMA, KOKLEYICI_SURUMU, SORGU_AZAMI_TERIM, ftsSorgusu, hafifKok, kokMetin, maskele, normalMetin, snowballKok } from "../../src/arsiv/normal";
import { FTS_ORNEKLERI, MASKE_ORNEKLERI, NORMAL_ORNEKLERI, SNOWBALL_KOKLERI } from "./normal-ornekler";
import snowballReferans from "./snowball-referans.json";

describe("workerd'de arşiv normalleştirme", () => {
  test("normalMetin ortak örnekleri ve Türkçe i/ı", () => {
    for (const [girdi, normal] of NORMAL_ORNEKLERI) expect(normalMetin(girdi), JSON.stringify(girdi)).toBe(normal);
    expect(normalMetin("İSTANBUL")).toBe(normalMetin("istanbul"));
    expect(normalMetin("I\u0307STANBUL")).toBe("istanbul");
    expect(normalMetin("ISLAK")).toBe("ıslak");
    for (const s of ["m.5", "m. 5", "madde 5", "MADDE 5", "Madde-5"]) expect(normalMetin(s)).toContain("madde_5");
    for (const s of ["6098 sayılı", "6098 S.K.", "6098 sayili"]) expect(normalMetin(s)).toContain("kanun_6098");
  });

  test("kökleyici: Snowball başvuru çıktısı, hafif ve kökleme", () => {
    for (const [kelime, kok] of SNOWBALL_KOKLERI) expect(snowballKok(kelime), kelime).toBe(kok);
    for (const [kelime, kok] of snowballReferans.ciftler as Array<[string, string]>) expect(snowballKok(kelime), kelime).toBe(kok); // donmuş başvuru tablosu
    expect(KOKLEYICI_SURUMU).toBe("snowball@1");
    expect(kokMetin("madde_5 kanun_6098 2016 kiracının tazminatı")).toBe("madde_5 kanun_6098 2016 kiraç tazminat");
    expect(kokMetin(normalMetin("kiracının"))).toContain(kokMetin(normalMetin("kira")));
    expect(kokMetin("kiranın kiralar kitabı", "hafif")).toBe("kir kir kitap");
    expect(hafifKok("evlerinden")).toBe("ev");
  });

  test("ftsSorgusu ortak örnekleri", () => {
    for (const [sorgu, ifade] of FTS_ORNEKLERI) expect(ftsSorgusu(sorgu).ifade, JSON.stringify(sorgu)).toBe(ifade);
    const soru = "Kiracı kira bedelini iki ay ödemezse ev sahibi sözleşmeyi feshedip tahliye davası açabilir mi";
    expect(ftsSorgusu(soru).ifade!.split(" OR ")).toHaveLength(SORGU_AZAMI_TERIM); // 14 sözcük, `mi` atılır (13 terim), terim üst sınırı 12 (son inceleme R1 I-1); `AND` değil `OR`
    expect(FTS_SIRALAMA).toBe("bm25(parca_fts)");
  });

  test("maskele ortak örnekleri", () => {
    for (const [girdi, metin, sayi] of MASKE_ORNEKLERI) expect(maskele(girdi), girdi).toEqual({ metin, sayi });
    expect(maskele("Esas 2016/57111 Karar 2023/6863").sayi).toBe(0);
    expect(normalMetin("[TCKN] kira")).not.toContain("tckn");
  });
});
