// Türkçe büyük/küçük harf yardımcıları (Task 13): src/turkce.ts. Saf mantık: Node ortamında koşar.

import { describe, expect, test } from "vitest";

import { trBuyuk, trKucuk } from "../src/turkce";

const ORNEKLER = [
  "ISPARTA",
  "Isparta",
  "İstanbul",
  "İSTANBUL'da",
  "ışık",
  "IŞIK",
  "ÇÖĞÜŞ çöğüş",
  "Hâkimler ve Savcılar Kurulu",
  "KİRA SÖZLEŞMESİ",
  "I\u0307ZMIR", // ayrışık: I + birleşik nokta
  "S\u0327anlıurfa", // ayrışık: S + çengel
  "karışık: Iİıi 123 ABC",
];

describe("trKucuk / trBuyuk", () => {
  test("Türkçe i/ı çiftleri", () => {
    expect(trKucuk("I")).toBe("ı");
    expect(trKucuk("İ")).toBe("i");
    expect(trKucuk("ISPARTA")).toBe("ısparta");
    expect(trKucuk("İSTANBUL")).toBe("istanbul");
    expect(trBuyuk("i")).toBe("İ");
    expect(trBuyuk("ı")).toBe("I");
    expect(trBuyuk("istanbul ışık")).toBe("İSTANBUL IŞIK");
  });

  test("i + birleşik nokta (U+0307) i olur; İ + U+0307 de", () => {
    expect(trKucuk("i\u0307zmir")).toBe("izmir");
    expect(trKucuk("İ\u0307ZMİR")).toBe("izmir");
    expect(trKucuk("I\u0307ZMIR")).toBe("izmır"); // NFC'de İ olur; sondaki I → ı
    expect(trKucuk("a\u0307")).toBe("ȧ"); // yalnız i için: a + nokta NFC'de ȧ olur ve korunur
  });

  test("NFC'ye normalleştirir; i + U+0307 çifti dışında uzunluk korunur (İ iki karaktere açılmaz)", () => {
    expect(trKucuk("I\u0307ZMIR")).toBe("izmır");
    expect(trKucuk("İ").length).toBe(1);
    expect(trKucuk("S\u0327anlı")).toBe("şanlı");
    for (const s of ORNEKLER) expect(trKucuk(s).length).toBe(s.normalize("NFC").length);
  });

  test("uzunluk korunmayan tek durum: i + U+0307 (her çift için bir kod birimi kısalır)", () => {
    expect(trKucuk("i\u0307").length).toBe(1);
    expect(trKucuk("İ\u0307").length).toBe(1);
    expect(trKucuk("i\u0307\u0307")).toBe("i\u0307"); // yalnız ilk nokta atılır; çok noktalı dizilerin hizası çağıranın işidir (derinlik.ts)
    expect(trKucuk("i\u0307i\u0307").length).toBe(2);
  });

  test("ICU'lu çalışma zamanında toLocaleLowerCase/UpperCase('tr-TR') ile aynıdır", () => {
    const icuVar = "I".toLocaleLowerCase("tr-TR") === "ı" && "i".toLocaleUpperCase("tr-TR") === "İ";
    expect(icuVar, "Node'da tam ICU beklenir").toBe(true);
    for (const s of ORNEKLER) {
      expect(trKucuk(s), s).toBe(s.normalize("NFC").toLocaleLowerCase("tr-TR"));
      expect(trBuyuk(s), s).toBe(s.normalize("NFC").toLocaleUpperCase("tr-TR"));
    }
  });
});
