// `kararAtfiNotu`nun ölçümü (tur 44, düzeltme turu 1): yanlış hazır çağrı, hiç not vermemekten kötüdür.

import { describe, expect, test } from "vitest";

import { kararAtfiNotu } from "../src/atif-ayikla";
import { daireCoz } from "../src/daire-normal";
import { KararAraGirdisi } from "../src/federasyon";
import { ATIF, KENAR, OLAGAN, TAZE_ATIF, TAZE_OLAGAN, IKINCI_ATIF, IKINCI_OLAGAN } from "./yardimci/karar-atfi-kumesi";

const HD9 = "9. Hukuk Dairesi";
const HD3 = "3. Hukuk Dairesi";
const D7 = "7. Daire";
const HGK = "Hukuk Genel Kurulu";
const CGK = "Ceza Genel Kurulu";

/** Numaralı hazır çağrının yazılabileceği tek daire ve esas; burada olmayan girdide numaralı çağrı yanlıştır. */
const DOGRU: Readonly<Record<string, readonly [string, string]>> = {
  // İşaretsiz ikiliyi ayıklayıcı tam atıf olarak okur (daire, esas, karar birlikte).
  "Y.3.HD 2017/1234-2018/567": [HD3, "2017/1234"],
  "(Yargıtay 9. HD., 12.03.2025, 2024/512, 2025/880)": [HD9, "2024/512"],
  "Yargıtay 9. HD 2024/512-2025/880": [HD9, "2024/512"],
  "Y. 3. HD., 2017/1234 E., 2018/567 K.": [HD3, "2017/1234"],
  "Yargıtay 3. Hukuk Dairesi 2017/1234 E. 2018/567 K.": [HD3, "2017/1234"],
  "Yargıtay 3. Hukuk Dairesi'nin 2017/1234 esas, 2018/567 karar sayılı ilamı": [HD3, "2017/1234"],
  "HGK 2017/3-1021 E., 2019/55 K.": [HGK, "2017/1021"],
  "HGK 2017/3-1021 E.": [HGK, "2017/1021"],
  "YHGK 2017/3-1021 E.": [HGK, "2017/1021"],
  "Yargıtay HGK E. 2017/(21)10-1021 K. 2019/55": [HGK, "2017/1021"],
  "Hukuk Genel Kurulu 2017/11-10 E.": [HGK, "2017/10"],
  "Ceza Genel Kurulu 2015/1-123 E. 2017/45 K.": [CGK, "2015/123"],
  "CGK 2015/123 E.": [CGK, "2015/123"],
  "Danıştay 7. D. E.2019/1111 K.2020/222": [D7, "2019/1111"],
  "Danıştay 7. Daire, E:2019/1111, K:2020/222": [D7, "2019/1111"],
  "Danıştay İDDK E.2019/1111 K.2020/222": ["İdare Dava Daireleri Kurulu", "2019/1111"],
  "Danıştay VDDK 2021/55 E.": ["Vergi Dava Daireleri Kurulu", "2021/55"],
  "Danıştay 10. Daire Başkanlığı 2018/99 Esas": ["10. Daire", "2018/99"],
  "D. 6. D., 2016/777 E.": ["6. Daire", "2016/777"],
  "9. HD 2024/512 E.": [HD9, "2024/512"],
  "9.HD, E. 2024/512, K. 2025/880": [HD9, "2024/512"],
  "Yargıtay 9. HD Esas No: 2024/512 Karar No: 2025/880": [HD9, "2024/512"],
  "Yargıtay 9. HD Esas no 2024/512, Karar no 2025/880": [HD9, "2024/512"],
  "Yargıtay 9. HD E.No:2024/512 K.No:2025/880": [HD9, "2024/512"],
  "Yargıtay 9. HD 2024/512 sayılı esas": [HD9, "2024/512"],
  "Yargıtay 9. HD 2024/512 Es.": [HD9, "2024/512"],
  "Yargıtay 9. HD K:2025/880 E:2024/512": [HD9, "2024/512"],
  "K. 2025/880 E. 2024/512 9. HD": [HD9, "2024/512"],
  "Yargıtay 9. Hukuk Dairesinin 12.03.2025 tarihli, 2024/512 E. sayılı kararı": [HD9, "2024/512"],
  "Yargıtay 9. HD 2024/512 E. numaralı dosya kıdem": [HD9, "2024/512"],
  "9. HD E.2024/512": [HD9, "2024/512"],
  "Yargıtay 9. HD E.2024/512 sayılı ilam": [HD9, "2024/512"],
  "9. HD E:2024/512": [HD9, "2024/512"],
  "9. HD E: 2024/512 K: 2025/880": [HD9, "2024/512"],
  "9. HD K: 2025/880, E: 2024/512": [HD9, "2024/512"],
  "Danıştay 7. Daire K:2020/222 E:2019/1111": [D7, "2019/1111"],
  "E:2024/512 9. HD": [HD9, "2024/512"],
  "HGK, E. 2017/3-1021": [HGK, "2017/1021"],
  "CGK 2015/1-123 E.": [CGK, "2015/123"],
  "HGK 2017/(3)-1021 E.": [HGK, "2017/1021"],
};

/** Nottaki numaralı hazır çağrıların alanları. */
const cagrilar = (not: string): Record<string, string>[] =>
  [...not.matchAll(/karar_ara\(((?:[a-z_]+:"(?:[^"\\]|\\.)*",?)+)\)/gu)].map((c) => Object.fromEntries([...c[1]!.matchAll(/([a-z_]+):("(?:[^"\\]|\\.)*")/gu)].map((a) => [a[1]!, JSON.parse(a[2]!) as string])));

const yanlisMi = (metin: string): boolean =>
  cagrilar(kararAtfiNotu(metin) ?? "").some((g) => {
    const beklenen = DOGRU[metin];
    if (beklenen === undefined || g["esas_no"] !== beklenen[1] || !KararAraGirdisi.safeParse(g).success) return true;
    return daireCoz(g["daire"] ?? "")?.ad !== beklenen[0];
  });

describe("kararAtfiNotu ölçümü", () => {
  test("yanlis_hazir_cagri_yok", () => {
    expect([...OLAGAN, ...ATIF, ...KENAR].filter(yanlisMi)).toEqual([]);
  });

  test("olagan_sozde_yersiz_not_en_cok_iki", () => {
    expect(OLAGAN).toHaveLength(70);
    expect(OLAGAN.filter((m) => kararAtfiNotu(m) !== null).length).toBeLessThanOrEqual(2);
  });

  test("atif_yaziminda_eksik_not_en_cok_on", () => {
    expect(ATIF).toHaveLength(56);
    expect(ATIF.filter((m) => kararAtfiNotu(m) === null).length).toBeLessThanOrEqual(10);
  });

  test.each<[string, string | null]>([
    ["İstanbul BAM 12. HD 2022/300 E.", 'mahkeme_duzeyi: ["istinaf"]'],
    ["Ankara Bölge Adliye Mahkemesi 3. Hukuk Dairesi 2022/300 E.", 'mahkeme_duzeyi: ["istinaf"]'],
    ["İzmir BAM 4. CD E.2021/5", 'mahkeme_duzeyi: ["istinaf"]'],
    ["Ankara 3. İş Mahkemesi 2022/100 E.", 'mahkeme_duzeyi: ["ilk_derece"]'],
    ["AYM, E. 2016/19, K. 2016/17", 'mahkeme_duzeyi: ["anayasa"]'],
    ["Uyuşmazlık Mahkemesi E. 2023/10 K. 2023/20", 'mahkeme_duzeyi: ["uyusmazlik"]'],
    ["Sayıştay 5. Daire 2019/44 ilam", 'kurum_karari_ara(kurum:"sayistay")'],
    ["İstanbul 3. İş Mahkemesi 2020/44 E. kararı Yargıtay 9. HD bozdu", null],
    ["2024/512 E. 2025/880 K.", null],
    ["9. HD 2025/880 K.", null],
    ["12. Ceza Dairesi Esas: 2023/77", null],
  ])("numarasiz_not: %s", (metin, ek) => {
    const not = kararAtfiNotu(metin)!;
    expect(not).toContain("karar numarası taşıyor");
    expect(not).toContain("esas_no");
    expect(cagrilar(not)).toEqual([]);
    expect(not).not.toMatch(/\d{4}\/\d/u);
    if (ek !== null) expect(not).toContain(ek);
  });

  test.each(["icra dosyası 2023/4567 E. ödeme emrine itiraz", "İstanbul 5. İcra Dairesi 2023/4567 E. takibe itiraz", "E. 2023/1 sayılı yazı görüşü", "esas 2024/5 ihale", "Yargıtay 1. HD 2019/2020 adli yılı iş bölümü", "9. HD 2024/3 ay süreli"])(
    "yarim_isaret_not_cikarmaz: %s",
    (metin) => {
      expect(kararAtfiNotu(metin)).toBeNull();
    },
  );

  test("uzun_girdide_sure", () => {
    const t = Date.now();
    for (const m of ["9. HD 2024/1 ".repeat(16_000), `2024/1${" ".repeat(200_000)}E.`, "1.".repeat(100_000), "mahkeme ".repeat(30_000)]) kararAtfiNotu(m);
    expect(Date.now() - t).toBeLessThan(5_000);
  });
});

describe("kararAtfiNotu: izin listesi (düzeltme turu 2)", () => {
  const cagriYazimi = (metin: string): string | null => {
    const [g] = cagrilar(kararAtfiNotu(metin) ?? "");
    return g === undefined ? null : `C|${g["daire"]}|${g["esas_no"]}`;
  };

  test("taze_kumede_yanlis_hazir_cagri_yok", () => {
    expect([...TAZE_ATIF, ...TAZE_OLAGAN].flatMap(([m, beklenen]) => (cagriYazimi(m) === null || cagriYazimi(m) === beklenen ? [] : [`${m} => ${cagriYazimi(m)}`]))).toEqual([]);
  });

  test("taze_olagan_sozde_yersiz_not_yok", () => {
    expect(TAZE_OLAGAN.map(([m]) => m).filter((m) => kararAtfiNotu(m) !== null)).toEqual([]);
  });

  test.each([
    "9. HD 2023/4411",
    "Yargıtay 9. HD 2024/512",
    "9. HD 2024/512 esas alınmalı",
    "Yargıtay 9. HD karara esas 2023/4411 sayılı rapor",
    "9. HD 2024/512 K. 2025/880",
    "9. HD E.2024/512 sayılı; 5. İş Mah. 2021/3 E.",
    "9. HD 2024/512 E. dosyası ATM kararından",
    "Yargıtay 9. Hukuk Dairesi'nin bozması sonrası Dairenin 2024/5 E. dosyası ve mahkemece verilen karar",
  ])("cagri_yazilmaz: %s", (metin) => {
    expect(cagriYazimi(metin)).toBeNull();
  });

  test.each(["karar 2025/14 sayılı yönetmelik danıştay iptal", "iş mahkemesi karar 2025/2026 harç"])("olagan_sozde_yalin_karar_isaret_sayilmaz: %s", (metin) => {
    expect(kararAtfiNotu(metin)).toBeNull();
  });

  test.each(["9. HD 2023/4411", "9. HD 2023/4411 numaralı karar", "Yargıtay 10. HD 2022/990 (K)", "9. HD 2023/4411, kıdem tazminatı"])("isaretsiz_atif_numarasiz_not: %s", (metin) => {
    const not = kararAtfiNotu(metin)!;
    expect(not).toContain("karar numarası taşıyor");
    expect(not).not.toMatch(/\d{4}\/\d/u);
  });

  test("yalniz_karar_numarasinda_tek_basina_aranamaz_der", () => {
    expect(kararAtfiNotu("9. HD 2025/880 K.")).toContain("Karar numarası tek başına aranamaz");
  });
});

/** Bütün söz dar dilbilgisine uyar: numaralı hazır çağrı yazılır. */
const GECERLI: readonly (readonly [string, string, string])[] = [
  ["9. HD 2024/512 E.", HD9, "2024/512"],
  ["Yargıtay 9. HD E.2024/512", HD9, "2024/512"],
  ["T.C. Yargıtay 9. Hukuk Dairesi E:2024/512 K:2025/880", HD9, "2024/512"],
  ["Y. 3. HD., 2017/1234 E., 2018/567 K.", HD3, "2017/1234"],
  ["Yargıtay 9. HD K:2025/880 E:2024/512", HD9, "2024/512"],
  ["Yargıtay 9. HD Esas No: 2024/512 Karar No: 2025/880", HD9, "2024/512"],
  ["Yargıtay 9. Hukuk Dairesinin 12.03.2025 tarihli, 2024/512 E. sayılı kararı", HD9, "2024/512"],
  ["Yargıtay 9. Hukuk Dairesi'nin 2024/512 Esas, 2025/880 Karar sayılı ilamı.", HD9, "2024/512"],
  ["HGK 2017/3-1021 E., 2019/55 K.", HGK, "2017/1021"],
  ["Yargıtay Ceza Genel Kurulu E. 2015/1-123", CGK, "2015/123"],
  ["Danıştay 7. D. E.2019/1111 K.2020/222", D7, "2019/1111"],
  ["Danıştay İDDK 2019/1111 Esas", "İdare Dava Daireleri Kurulu", "2019/1111"],
];

const SOZLER = [
  "Ankara", "İzmir", "Konya", "BAM", "istinaf", "mahkemesi", "mahk.", "mahkemece", "ATM", "atm", "İş M.", "Asliye", "yerel", "icra", "dosyası", "takibi", "arabuluculuk", "Askeri", "Sayıştay", "kıdem",
  "genelgeler", "yılları", "arası", "tebligat", "raporu", "ilk", "bozma", "K./E.", "E/K", "ve",
];

describe("kararAtfiNotu: bütün söz dilbilgisine uymalı (düzeltme turu 3)", () => {
  const ikinciler = [...IKINCI_ATIF, ...IKINCI_OLAGAN];

  test("ikinci_kumede_yanlis_hazir_cagri_yok", () => {
    const yazim = (metin: string): string | null => {
      const [g] = cagrilar(kararAtfiNotu(metin) ?? "");
      return g === undefined ? null : `C|${g["daire"]}|${g["esas_no"]}`;
    };
    expect(ikinciler.flatMap(([m, beklenen]) => (yazim(m) === null || yazim(m) === beklenen ? [] : [`${m} => ${yazim(m)}`]))).toEqual([]);
  });

  test.each(GECERLI)("gecerli: %s", (metin, daire, esas) => {
    expect(cagrilar(kararAtfiNotu(metin) ?? "")).toEqual([{ daire, esas_no: esas }]);
  });

  test("yabanci_soz_eklenince_cagri_yok", () => {
    expect(SOZLER).toHaveLength(30);
    const gecen: string[] = [];
    for (const [atif] of GECERLI) {
      const p = atif.split(" ");
      for (const soz of SOZLER) for (let i = 0; i <= p.length; i++) {
        const metin = [...p.slice(0, i), soz, ...p.slice(i)].join(" ");
        if (cagrilar(kararAtfiNotu(metin) ?? "").length > 0) gecen.push(metin);
      }
    }
    expect(gecen).toEqual([]);
  }, 120_000);

  test.each([
    "Yargıtay 9. HD 2021/100-2022/200 sayılı genelgeler",
    "Yargıtay 9. HD 2023/2024-2024/2025 adli yılları",
    "Y.3.HD 2017/1234-2018/567",
    "Yargıtay 9. HD 2024/512, 2024/513",
    "9. HD 2024/512, 2025/880 K.",
    "9. HD K./E. 2025/880-2024/512",
    "Ankara 23. HD E. 2022/1904",
    "Askeri Yargıtay 3. CD 2012/45 E.",
    "Yargıtay 30. HD 2024/1 E.",
    "9. Hukuk Dairesi 2024/512 E.",
    "Danıştay 9. HD 2024/512 E.",
    "2019/41-2019/88 E.",
  ])("dilbilgisi_disi: %s", (metin) => {
    expect(cagrilar(kararAtfiNotu(metin) ?? "")).toEqual([]);
  });

  test("kotu_girdide_geri_donus_yavaslatmaz", () => {
    const t = Date.now();
    for (const bas of ["Yargıtay 9. HD ", "9. HD 12.03.2025 tarihli, ", "E. "]) for (const parca of ["E. ", "2024/1 E., ", " ,", "12.03.2025 ", "sayılı ", "1-"]) {
      const metin = (bas + parca.repeat(500)).slice(0, 500) + "x";
      for (let i = 0; i < 20; i++) kararAtfiNotu(metin);
    }
    expect(Date.now() - t).toBeLessThan(15_000);
  }, 30_000);
});
