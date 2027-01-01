// Zamanlanmış işlerin izi (`is_durumu` `is:<ad>`): yerel gerçek D1.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { hataAdi, isIziYaz, ZAMANLI_ISLER, type ZamanliIs } from "../../src/arsiv/is-izi";
import { istanbulZamani } from "../../src/tipler";
import { DB, hataliDb, temizle } from "./sicak-ortak";

const T0 = Date.parse("2026-12-27T00:30:00.000Z");
const DAKIKA = 60_000;
const oku = async (ad: ZamanliIs) => {
  const s = await DB.prepare("SELECT deger_json, guncelleme FROM is_durumu WHERE ad = ?1").bind(`is:${ad}`).first<{ deger_json: string; guncelleme: string }>();
  return s === null ? null : ({ ...(JSON.parse(s.deger_json) as object), guncelleme: s.guncelleme } as Record<string, unknown>);
};

beforeEach(temizle);
afterEach(() => vi.restoreAllMocks());

describe("isIziYaz", () => {
  test("basari_ve_dusme_yazilir_son_basari_dusmede_korunur", async () => {
    await isIziYaz(DB, "takip", null, T0);
    const ilk = istanbulZamani(T0);
    expect(await oku("takip")).toEqual({ ilk_kosu: ilk, son_kosu: ilk, son_basari: ilk, sonuc: "tamam", hata_adi: null, guncelleme: ilk });

    const ikinci = istanbulZamani(T0 + 24 * 60 * DAKIKA);
    await isIziYaz(DB, "takip", "takip_beklenmeyen_hata", T0 + 24 * 60 * DAKIKA);
    expect(await oku("takip")).toEqual({ ilk_kosu: ilk, son_kosu: ikinci, son_basari: ilk, sonuc: "dustu", hata_adi: "takip_beklenmeyen_hata", guncelleme: ikinci });

    await isIziYaz(DB, "takip", null, T0 + 48 * 60 * DAKIKA);
    expect(await oku("takip")).toMatchObject({ son_basari: istanbulZamani(T0 + 48 * 60 * DAKIKA), sonuc: "tamam", hata_adi: null });
  });

  test("hic_basarmamis_iste_son_basari_null", async () => {
    await isIziYaz(DB, "doktrin", "yetersiz", T0);
    expect(await oku("doktrin")).toMatchObject({ son_basari: null, sonuc: "dustu", hata_adi: "yetersiz" });
    await isIziYaz(DB, "doktrin", "atlandi", T0 + DAKIKA);
    expect(await oku("doktrin")).toMatchObject({ ilk_kosu: istanbulZamani(T0), son_basari: null, hata_adi: "atlandi" }); // ömür ilk koşudan sayılır
  });

  // Elle bozulan satır (JSON değil ya da nesne değil) sonraki koşuda düzelir; düşen koşuda da, seyrek yazan işte de.
  test("bozuk_satir_kendini_onarir", async () => {
    for (const ad of ["takip", "vektor_doldurma"] as const)
      for (const bozuk of ["bozuk{", "[]", "null", "5"])
        for (const neden of [null, "Error"]) {
          await isIziYaz(DB, ad, null, T0);
          await DB.prepare("UPDATE is_durumu SET deger_json = ?1 WHERE ad = ?2").bind(bozuk, `is:${ad}`).run();
          const an = istanbulZamani(T0 + DAKIKA);
          await isIziYaz(DB, ad, neden, T0 + DAKIKA);
          expect(await oku(ad), `${ad} ${bozuk} ${neden}`).toEqual({ ilk_kosu: an, son_kosu: an, son_basari: neden === null ? an : null, sonuc: neden === null ? "tamam" : "dustu", hata_adi: neden, guncelleme: an });
          await temizle();
        }
  });

  // D1 yazma payı: on dakikada bir koşan iş günde 144 değil en çok 24 satır yazar.
  test("seyrek_yazim_saatte_bir_ya_da_sonuc_degisince", async () => {
    const yazilan = async (neden: string | null, dakika: number): Promise<boolean> => {
      const simdi = T0 + dakika * DAKIKA;
      await isIziYaz(DB, "vektor_doldurma", neden, simdi);
      return (await oku("vektor_doldurma"))!.son_kosu === istanbulZamani(simdi);
    };
    expect(await yazilan(null, 3)).toBe(true);
    for (const d of [13, 23, 33, 43, 53]) expect(await yazilan(null, d)).toBe(false);
    expect(await yazilan(null, 63)).toBe(true); // bir saat doldu
    expect(await yazilan("Error", 73)).toBe(true); // sonuç değişti
    expect(await yazilan("Error", 83)).toBe(false);
    expect(await yazilan(null, 93)).toBe(true); // düzeldi

    let yazma = 0;
    for (let d = 100; d < 100 + 24 * 60; d += 10) if (await yazilan(null, d)) yazma++;
    expect(yazma).toBeLessThanOrEqual(24);
    // Öbür işler her koşuda yazar.
    await isIziYaz(DB, "takip", null, T0);
    await isIziYaz(DB, "takip", null, T0 + DAKIKA);
    expect((await oku("takip"))!.son_kosu).toBe(istanbulZamani(T0 + DAKIKA));
  });

  test("veritabani_yoksa_ya_da_duserse_firlatmaz", async () => {
    const hata = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await isIziYaz(undefined, "nobet", null, T0);
    expect(hata).not.toHaveBeenCalled();
    await isIziYaz(hataliDb(DB, /is_durumu/).db, "nobet", null, T0);
    expect(hata.mock.calls.map((c) => c[0])).toEqual([JSON.stringify({ olay: "is_izi_yazilamadi", is: "nobet" })]);
  });
});

test("hata_adi_yalniz_sabit_ad_tasir", () => {
  expect(hataAdi(new TypeError("gizli ayrıntı"))).toBe("TypeError");
  const e = new Error("gizli");
  e.name = "ad: gizli metin";
  expect(hataAdi(e)).toBe("bilinmeyen");
  expect(hataAdi("gizli metin")).toBe("bilinmeyen");
});

test("gunluk_isler_50_saat_doldurma_36_saat_aylik_isler_35_gun", () => {
  expect(ZAMANLI_ISLER).toEqual({ gece_vektor: 50, vektor_doldurma: 36, takip: 50, nobet: 50, sinir_gunu: 50, kanarya: 50, metin_turu: 51, doktrin: 35 * 24, openaire: 35 * 24 });
});
