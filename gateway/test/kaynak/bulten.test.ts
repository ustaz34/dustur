// Bülten biçimi (Tur 13, Görev 1): `src/kaynak/bulten.ts`. Uyarlayıcı yazar, araç okur; ikisi de yalnız bu biçimi bilir (plan P7). Örnekler sentetiktir.

import { describe, expect, test } from "vitest";

import { BOLUM_BASLIK_AZAMI, bultenBolumleri, bultenMetni } from "../../src/kaynak/bulten";
import { KurumBelgesi } from "../../src/tipler";

const IKI = [
  { baslik: "2026/1 — Örnek Ticaret A.Ş. — örnek konu", govde: "Birinci paragraf.\n\nİkinci paragraf." },
  { baslik: "2026/2 — [gerçek kişi] — başka konu", govde: "Tek paragraf." },
];

describe("bulten_gidis_donus", () => {
  test("iki bölüm → metin → aynı iki bölüm", () => {
    const metin = bultenMetni(IKI);
    expect(metin).toBe(`## ${IKI[0]!.baslik}\n${IKI[0]!.govde}\n\n## ${IKI[1]!.baslik}\n${IKI[1]!.govde}`);
    expect(bultenBolumleri(metin)).toEqual(IKI);
  });

  test("gövdede `## ` ile başlayan satır bölüm açmaz", () => {
    for (const ayirici of ["\n", "\r\n", "\r", "\u2028"]) {
      const metin = bultenMetni([{ baslik: "A", govde: `önce${ayirici}## Sahte başlık${ayirici}## İkinci sahte${ayirici}sonra` }, { baslik: "B", govde: "## baştaki" }]);
      const bolumler = bultenBolumleri(metin);
      expect(bolumler.map((b) => b.baslik), JSON.stringify(ayirici)).toEqual(["A", "B"]);
      expect(bolumler[0]!.govde).toBe(`önce${ayirici}# Sahte başlık${ayirici}# İkinci sahte${ayirici}sonra`);
      expect(bolumler[1]!.govde).toBe("# baştaki");
    }
  });

  test("bölüm açmayan işaretlere dokunulmaz", () => {
    const govde = "### üç işaret\n##bitişik\nmetin içinde ## işaret\n # tek";
    expect(bultenBolumleri(bultenMetni([{ baslik: "A", govde }]))).toEqual([{ baslik: "A", govde }]);
  });

  test("uzun başlık 300 karaktere kısalır, 300 karakterlik başlık değişmez, emoji bölünmez", () => {
    const [tam, uzun, emoji] = bultenBolumleri(bultenMetni([{ baslik: "a".repeat(300), govde: "" }, { baslik: "b".repeat(301), govde: "" }, { baslik: `${"c".repeat(298)}😀😀`, govde: "" }]));
    expect(tam!.baslik).toBe("a".repeat(300));
    expect(uzun!.baslik).toBe(`${"b".repeat(299)}…`);
    expect(uzun!.baslik).toHaveLength(300);
    expect(emoji!.baslik).toBe(`${"c".repeat(298)}…`);
  });

  test("başlık tek satıra iner: satır sonu taşıyan başlık gövdeye taşmaz", () => {
    expect(bultenBolumleri(bultenMetni([{ baslik: " İki\n## satırlı\tbaşlık ", govde: "gövde" }]))).toEqual([{ baslik: "İki ## satırlı başlık", govde: "gövde" }]);
  });

  test("boş gövde ve boş liste", () => {
    expect(bultenBolumleri(bultenMetni([{ baslik: "A", govde: "" }, { baslik: "B", govde: " \n" }]))).toEqual([{ baslik: "A", govde: "" }, { baslik: "B", govde: "" }]);
    expect(bultenMetni([])).toBe("");
  });

  test("`## ` yoksa bölüm yok", () => {
    for (const metin of ["", "düz metin", "# tek\n### üç", " ## girintili", "##"]) expect(bultenBolumleri(metin), metin).toEqual([]);
  });
});

test("en uzun başlık sözleşmenin `eslesen_bolumler` sınırıdır", () => {
  const belge = (baslik: string) => ({ tip: "kurum_belgesi", kaynak: "reklam", kimlik: "reklam:374", kurum: "Reklam Kurulu", tur: "REKLAM_KURULU_BULTENI", baslik: "Örnek", metin_durumu: "acilabilir", resmi_link: "https://ornek.invalid/b", eslesen_bolumler: [baslik] });
  expect(KurumBelgesi.safeParse(belge("a".repeat(BOLUM_BASLIK_AZAMI))).success).toBe(true);
  expect(KurumBelgesi.safeParse(belge("a".repeat(BOLUM_BASLIK_AZAMI + 1))).success).toBe(false);
});
