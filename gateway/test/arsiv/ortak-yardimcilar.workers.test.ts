// Son inceleme R1 M-8, M-9: ortak yardımcıların ÇALIŞMA ZAMANI eşitliği (kaynak taraması: ortak-yardimcilar.test.ts).

import { describe, expect, test } from "vitest";

import { sha256Hex } from "../../src/ozet";
import { KARAR_KOLU_UYARILARI } from "../../src/arsiv/karar-kolu";
import { KOL_UYARILARI } from "../../src/arsiv/kol-uyarilari";
import { KUNYE_KOLU_UYARILARI } from "../../src/arsiv/kunye-kolu";
import { MEVZUAT_KOLU_UYARILARI } from "../../src/arsiv/mevzuat-kolu";
import { karakterSayisi } from "../../src/arsiv/sicak-depo";
import { TAKIP_BEKLEYEN_AZAMI } from "../../src/arsiv/takip";
import { BEKLEYEN_AZAMI } from "../../src/arsiv/vektor";

describe("M-9: kol uyarı kümesi tek kaynak", () => {
  test("üç kol aynı diziyi paylaşır; küme kapalıdır ve arsiv_kolu_hata/ önekindedir", () => {
    expect(KARAR_KOLU_UYARILARI).toBe(KOL_UYARILARI);
    expect(MEVZUAT_KOLU_UYARILARI).toBe(KOL_UYARILARI);
    expect(KUNYE_KOLU_UYARILARI).toBe(KOL_UYARILARI);
    expect([...KOL_UYARILARI]).toEqual(["arsiv_kolu_hata/kunye", "arsiv_kolu_hata/beklenmeyen", "arsiv_kolu_hata/zaman_asimi"]);
    expect(KOL_UYARILARI.every((u) => u.startsWith("arsiv_kolu_hata/"))).toBe(true);
  });
});

describe("M-8: aynı ad farklı anlam yok", () => {
  test("vektör bekleyen sınırı 1000, takip aday listesi sınırı 300 (ayrı adlar, ayrı değerler)", () => {
    expect(BEKLEYEN_AZAMI).toBe(1000);
    expect(TAKIP_BEKLEYEN_AZAMI).toBe(300);
  });
});

describe("M-9: ortak özet ve kod noktası yardımcıları (ice-aktarma kopyalarının yerine)", () => {
  test("sha256Hex hem metin hem bayt için bilinen özetleri üretir (boş girdi ve 'abc')", async () => {
    const bos = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(await sha256Hex("")).toBe(bos);
    expect(await sha256Hex(new Uint8Array(0))).toBe(bos);
    expect(await sha256Hex("abc")).toBe(abc);
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(abc);
  });

  test("karakterSayisi kod noktası sayar (vekil çifti 1; yalnız kalan yarım vekil 1)", () => {
    for (const s of ["", "abc", "şğüçöıİ", "😀", "a😀b𝒳", "\ud83d", "\ude00\ud83d", "\ud83dx", "x\ud83d\ude00\ud83d", "😀😀😀"]) expect(karakterSayisi(s)).toBe([...s].length);
  });
});
