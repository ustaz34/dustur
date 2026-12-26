// Daire adını kaynağın TAM adına çevirme ve alanını bulma (şerit A, A3/A4): src/daire-normal.ts `daireCoz`, `yargitayAlani`. Saf mantık: Node ortamında koşar.
//
// Beklenen tam adlar kaynağın yazımlarıdır (22 Aralık 2026'da canlıda ölçüldü); yalnız iki Başkanlar Kurulu yerel korpus ölçümünden gelir. Arşiv anahtarı `daireNormal`ın altın
// tablosu (test/arsiv/korpus.workers.test.ts) burada DEĞİŞMEZ.

import { describe, expect, test } from "vitest";

import { arsivDaireAnahtari, arsivEtiketleri, DAIRE_NORMAL_SURUMU, daireCoz, daireNormal, yargitayAlani } from "../src/daire-normal";

describe("daireCoz", () => {
  test.each([
    ["9. Hukuk Dairesi", "hukuk", ["9. HD", "9 hd", "9.HD", "9HD", "9. H.D.", "9. hukuk dairesi", "9. HUKUK DAİRESİ", "9.Hukuk Dairesi", " 9. Hukuk Dairesi ", "09. HD", "9-hukuk-dairesi", "Yargıtay 9. HD", "Yargıtay 9. Hukuk Dairesi"]],
    ["12. Ceza Dairesi", "ceza", ["12 CD", "12. C.D.", "12CD", "12. ceza dairesi", "YARGITAY 12. CEZA DAİRESİ"]],
    ["Hukuk Genel Kurulu", "hukuk", ["HGK", "H.G.K.", "hgk", "hukuk genel kurulu", "Yargıtay Hukuk Genel Kurulu", "Yargıtay HGK"]],
    ["Ceza Genel Kurulu", "ceza", ["CGK", "C.G.K.", "Ceza Genel Kurulu"]],
    ["6. Daire", "idare", ["6. D.", "6 D", "6D", "6. Daire", "6. daire", "Danıştay 6. Daire", "DANIŞTAY 6. DAİRE", "Danıştay 6. D.", "Danıştay 6. Dairesi"]],
    ["İdare Dava Daireleri Kurulu", "idare", ["İDDK", "iddk", "İ.D.D.K.", "İdari Dava Daireleri Kurulu", "Danıştay İDDK"]],
    ["Vergi Dava Daireleri Kurulu", "idare", ["VDDK", "V.D.D.K.", "Vergi Dava Daireleri Kurulu"]],
  ] as const)("%s (%s)", (ad, alan, yazimlar) => {
    for (const y of yazimlar) expect(daireCoz(y), y).toEqual({ ad, alan });
  });

  test("Başkanlar kurullarının kaynaktaki yazımı ölçülmedi: çevrilir ama işaretlenir (0 sonuç yokluk sayılmaz)", () => {
    for (const y of ["HDBK", "Hukuk Daireleri Başkanlar Kurulu"]) expect(daireCoz(y), y).toEqual({ ad: "Hukuk Daireleri Başkanlar Kurulu", alan: "hukuk", olculmedi: true });
    for (const y of ["CDBK", "Yargıtay Ceza Daireleri Başkanlar Kurulu"]) expect(daireCoz(y), y).toEqual({ ad: "Ceza Daireleri Başkanlar Kurulu", alan: "ceza", olculmedi: true });
  });

  test("tanınmayan, eksik ya da mahkemesiyle çelişen ad çevrilmez", () => {
    for (const y of [
      "Ceza", "Hukuk", "9", "HD", "Daire", "0. HD", "100. Hukuk Dairesi",
      "İstanbul 3. Asliye Ticaret Mahkemesi", "İstanbul Bölge Adliye Mahkemesi 9. Hukuk Dairesi", "İstanbul 9. HD", // yerel ve istinaf adı mahkemenin TAM adıdır
      "Danıştay 9. Hukuk Dairesi", "Yargıtay 6. Daire", "Yargıtay İDDK", "Danıştay HGK",
      "Danıştay 15. Daire Başkanlığı", // korpusta "15. Daire"den AYRI bir ad: kaynağa olduğu gibi gitmeli
      "Birinci Bölüm", "constructor", "😀", " ", "",
    ])
      expect(daireCoz(y), y).toBeNull();
  });

  test("kapatılan daire öbür daireler gibidir: Bedesten onu öneksiz yazar (canlıda görüldü, 22 Aralık 2026), «(Kapatılan)» atılır", () => {
    for (const [y, ad, alan] of [
      ["15. CD", "15. Ceza Dairesi", "ceza"],
      ["(Kapatılan) 15. Ceza Dairesi", "15. Ceza Dairesi", "ceza"],
      ["(Kapatılan)11. Hukuk Dairesi", "11. Hukuk Dairesi", "hukuk"],
      ["(KAPATILAN) 13. HD", "13. Hukuk Dairesi", "hukuk"],
      ["Yargıtay (Kapatılan) 13. Hukuk Dairesi", "13. Hukuk Dairesi", "hukuk"], // atıflardaki yaygın yazım
      ["Kapatılan 22. HD", "22. Hukuk Dairesi", "hukuk"],
      ["Danıştay (Kapatılan) 15. D.", "15. Daire", "idare"],
      ["13. Hukuk Dairesi (Kapatılan)", "13. Hukuk Dairesi", "hukuk"],
      ["Yargıtay 17. (Kapatılan) Ceza Dairesi", "17. Ceza Dairesi", "ceza"],
    ] as const)
      expect(daireCoz(y), y).toEqual({ ad, alan });
  });
});

describe("yargitayAlani (sonuç künyesindeki daire)", () => {
  test("hukuk/ceza dairesi ve genel kurulu tanınır", () => {
    for (const d of ["9. Hukuk Dairesi", "(Kapatılan) 22. Hukuk Dairesi", "Hukuk Genel Kurulu"]) expect(yargitayAlani(d), d).toBe("hukuk");
    for (const d of ["12. Ceza Dairesi", "(Kapatılan)15. Ceza Dairesi", "Ceza Genel Kurulu"]) expect(yargitayAlani(d), d).toBe("ceza");
  });
  test("başka her ad null: tanınmayan daire süzülmez", () => {
    for (const d of ["6. Daire", "İçtihadı Birleştirme Büyük Genel Kurulu", "Ceza Daireleri Başkanlar Kurulu", "Büyük Genel Kurul", "Ceza", ""]) expect(yargitayAlani(d), d).toBeNull();
  });
});

test("arşiv anahtarı ve sürümü değişmedi", () => {
  expect(DAIRE_NORMAL_SURUMU).toBe("1");
  expect(daireNormal("9HD")).toBe("9hd"); // rakama bitişik kısaltmayı yalnız `daireCoz` açar
  expect(daireNormal("Danıştay 6. Daire")).toBe("danistay-6-daire");
});

describe("arsivEtiketleri: Danıştay biriminin arşivdeki iki etiketi", () => {
  test("kapatılan dairenin öneki ayrı birim yapmaz; Yargıtay'ın ve tanınmayan adın etiketi olduğu gibi kalır", () => {
    const ONBES = ["15. Daire", "Danıştay 15. Daire Başkanlığı"];
    for (const ad of ["15. Daire", "(Kapatılan) 15. Daire", "Danıştay (Kapatılan) 15. Daire Başkanlığı", "Danıştay 15. Daire Başkanlığı"]) expect([arsivEtiketleri(ad), arsivDaireAnahtari(ad)], ad).toEqual([ONBES, "15-daire"]);
    for (const ad of ["(Kapatılan) 15. Ceza Dairesi", "9. Hukuk Dairesi", "Birinci Bölüm", "-"]) expect(arsivEtiketleri(ad), ad).toEqual([ad]);
  });
});
