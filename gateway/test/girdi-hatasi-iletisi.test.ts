// Tur 33 §5–§8: girdi hataları ajanın düzeltebileceği sözü söyler; sayı olarak yazılan numara kabul edilir.

import { describe, expect, test } from "vitest";
import { z } from "zod";

import { CezaTutariGirdisi } from "../src/araclar/ceza-tutari";
import { KurumKarariAraGirdisi } from "../src/araclar/kurum-karari";
import { KARAR_ARA_TANIMI } from "../src/araclar/karar";
import { UYUM_KONTROL_TANIMI, uyumKontrolZarfi } from "../src/araclar/uyum";
import { MevzuatAraGirdisi, MevzuatGetirGirdisi } from "../src/araclar/mevzuat";
import { girdiDogrula, GirdiHatasi, KararAraGirdisi } from "../src/federasyon";
import { KunyeDogrulaGirdisi } from "../src/kunye-dogrula";
import { aramaCoz } from "../src/toplu/coz";
import { manifestler as MANIFESTLER } from "../src/manifestler";

function sorunlar(sema: z.ZodType, ham: unknown): string {
  try {
    girdiDogrula(sema, ham);
  } catch (hata) {
    expect(hata).toBeInstanceOf(GirdiHatasi);
    return (hata as GirdiHatasi).sorunlar.join("; ");
  }
  throw new Error("hata beklendi");
}

describe("sayı olarak yazılan numara", () => {
  test("canlıda reddedilen iki girdi kabul edilir", () => {
    expect(girdiDogrula(MevzuatGetirGirdisi, { mevzuat_no: 6098, madde: 49 })).toMatchObject({ mevzuat_no: "6098", madde: "49" });
    expect(girdiDogrula(CezaTutariGirdisi, { kanun_no: 6698, yil: "2027" })).toMatchObject({ kanun_no: "6698", yil: 2027 });
  });

  test("sayfa ve iç içe atıf alanları", () => {
    expect(girdiDogrula(MevzuatAraGirdisi, { mevzuat_no: 6098, sayfa: "2" })).toMatchObject({ mevzuat_no: "6098", sayfa: 2 });
    expect(girdiDogrula(KunyeDogrulaGirdisi, { atiflar: [{ tur: "kanun", no: 6098, madde: 49, fikra: "2" }] })).toMatchObject({ atiflar: [{ no: "6098", madde: "49", fikra: 2 }] });
  });

  test("kayıplı çeviri yapılmaz", () => {
    expect(sorunlar(MevzuatGetirGirdisi, { mevzuat_no: 60.98 })).toContain("mevzuat_no");
    expect(sorunlar(MevzuatAraGirdisi, { ifade: 6098 })).toContain("ifade: beklenen tür string");
    expect(sorunlar(MevzuatAraGirdisi, { ifade: "kira", sayfa: "iki" })).toContain("sayfa: beklenen tür number");
  });
});

describe("yanlış alan adı ve geçersiz değer", () => {
  test("doğru ad önerilir; yalnız aracın taşıdığı ad", () => {
    expect(sorunlar(KurumKarariAraGirdisi, { kurum: "cigm", tarih_bas: "2026-01-01", tarih_bit: "2026-02-01" })).toContain(
      "bilinmeyen alan: tarih_bas, tarih_bit — bunun yerine: tarih_bas → tarih_baslangic, tarih_bit → tarih_bitis",
    );
    expect(sorunlar(KararAraGirdisi, { ifade: "kira", sayfa_boyutu: 5 })).toContain("ifade → metin, sayfa_boyutu → boyut");
    expect(sorunlar(KararAraGirdisi, { metin: "kira", renk: 1 })).toBe("bilinmeyen alan: renk");
  });

  test("geçersiz seçenekte geçerli değerler yazar; uzun listede ilk 25 ve sayı", () => {
    expect(sorunlar(z.strictObject({ ad: z.enum(["a", "b"]) }), { ad: "gizli-deger" })).toBe("ad: geçersiz değer; yazılabilecekler: a, b");
    const uzun = z.enum(Array.from({ length: 30 }, (_, i) => `d${i}`) as [string, ...string[]]);
    expect(sorunlar(z.strictObject({ ad: uzun }), { ad: "x" })).toBe("ad: geçersiz değer; yazılabilecekler: d0, d1, d2, d3, d4, d5, d6, d7, d8, d9, d10, d11, d12, d13, d14, d15, d16, d17, d18, d19, d20, d21, d22, d23, d24, … toplam 30");
  });
});

describe("toplu_sorgu geçersiz iş", () => {
  test("hangi alanın neden geçersiz olduğunu değer yazmadan söyler", () => {
    const c = aramaCoz("kurum_karari_ara", { kurum: "cigm", tarih_bas: "2026-01-01" }, MANIFESTLER);
    expect(c).toMatchObject({ tamam: false });
    expect((c as { aciklama: string }).aciklama).toBe("bilinmeyen alan tarih_bas; tarih_baslangic yazın");
    const d = aramaCoz("karar_ara", { metin: "kira", boyut: "gizli" }, MANIFESTLER) as { aciklama: string };
    expect(d.aciklama).toBe("boyut: beklenen tür number");
  });

  test("sayı yazılan mevzuat_no iş koşar", () => {
    expect(aramaCoz("mevzuat_ara", { mevzuat_no: 6098 }, MANIFESTLER)).toMatchObject({ tamam: true, girdi: { mevzuat_no: "6098" } });
  });
});

describe("açıklama kodla aynı şeyi söyler", () => {
  test("karar_ara: kunye_dogrula yalnız Yargıtay/Danıştay içindir; karar_no tek başına yetmez", () => {
    expect(KARAR_ARA_TANIMI.description).toContain("Yargıtay ya da Danıştay kararını tek tek kunye_dogrula ile sorun");
    expect(KARAR_ARA_TANIMI.description).toContain("karar_no tek başına yetmez");
    expect(sorunlar(KararAraGirdisi, { karar_no: "2024/100" })).toContain("metin ya da esas_no verilmeli");
  });

  test("uyum_kontrol: yurt içi zorunluluk da insan incelemesi ister", () => {
    expect(UYUM_KONTROL_TANIMI.description).toContain("Yurt içinde tutma zorunluluğu");
  });
});

describe("uyum_kontrol aynı sayı dönüşümünü yapar", () => {
  test("rakam dizgisi yazılan sayı kabul edilir", async () => {
    const z = await uyumKontrolZarfi({ env: {} } as never, { profil: { calisan_sayisi: "50" } });
    expect(z.durum).toBe("sonuc_var");
  });
});
