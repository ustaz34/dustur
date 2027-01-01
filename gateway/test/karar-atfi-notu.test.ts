// `karar_ara.metin`e yazılan karar atfı (tur 44, Y2): hazır çağrı notu. Saf işlev; uçtan uca yolu `federasyon.test.ts`te.

import { describe, expect, test } from "vitest";

import { kararAtfiNotu, atiflariAyiklaDetay } from "../src/atif-ayikla";

describe("kararAtfiNotu", () => {
  test("tam_atif_iki_hazir_cagriyi_verir", () => {
    const not = kararAtfiNotu("Yargıtay 9. HD 2024/512 E. 2025/880 K.")!;
    expect(not).toContain('karar_ara(daire:"9. Hukuk Dairesi",esas_no:"2024/512")');
    const metin = /kunye_dogrula\(metin:"([^"]+)"\)/u.exec(not)![1]!;
    expect(atiflariAyiklaDetay(metin).atiflar).toEqual([expect.objectContaining({ tur: "karar", esas_no: "2024/512", karar_no: "2025/880" })]);
  });

  test.each([
    ["9. HD 2024/512 E.", 'karar_ara(daire:"9. Hukuk Dairesi",esas_no:"2024/512")'],
  ])("yarim_atif_esas_ile: %s", (metin, cagri) => {
    expect(kararAtfiNotu(metin)).toContain(cagri);
  });

  test("yalniz_karar_numarasinda_not_numarasizdir", () => {
    const not = kararAtfiNotu("9. HD 2025/880 K.")!;
    expect(not).toContain("esas_no alanına");
    expect(not).not.toContain("2025/880");
  });

  test.each([
    "kira artışı 2024 yılı",
    "6098 sayılı Kanun m. 344 kira",
    "TBK 344 2023/2024 adli yılı kira",
    "Yargıtay kararları 2024/25 adli yıl",
    "2019/12 sayılı genelge mobbing",
    "Kurulun 2019/10 sayılı Karar özeti",
    "KVKK Karar No: 2019/10 çerez",
    "4857 sayılı İş Kanunu 25/II fesih",
    "1/3 oranında indirim 2023/12 dönemi e-tebligat",
    "AİHM 61496/08 özel hayat",
  ])("olagan_sorguda_not_cikmaz: %s", (metin) => {
    expect(kararAtfiNotu(metin)).toBeNull();
  });

  test("uzun_girdide_sure", () => {
    const t = Date.now();
    kararAtfiNotu(`${"9. HD 2024/".repeat(5_000)}${" ".repeat(20_000)}E.`);
    expect(Date.now() - t).toBeLessThan(2_000);
  });
});
