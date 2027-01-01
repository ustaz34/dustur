// `ceza_tutari`: idari para cezasının bu yılki tutarı. Beklenen sayılar resmî tutarlardır (6698 m.18, Kurumun ilan ettiği); hesap her yıl kuruşu atar. Ağ yok.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { CEZA_TUTARI_TANIMI, cezaTutariAraci, CezaTutariGirdisi, cezaTutariZarfi } from "../../src/araclar/ceza-tutari";
import { ARAC_ONEKI } from "../../src/araclar/ortak";
import { ORANLAR, TEBLIGLER } from "../../src/ceza/veri";
import { girdiDogrula, GirdiHatasi, type FederasyonBaglami } from "../../src/federasyon";
import { manifestler } from "../../src/manifestler";
import { Zarf } from "../../src/zarf";
import { yasakSozBul } from "../yardimci/yasak-sozler";

type Json = any;

const SIMDI = Date.parse("2026-12-29T09:00:00Z");
const baglam = (simdi = SIMDI): FederasyonBaglami => ({ env: {}, manifestler, arsiv: null, saat: { simdi: () => simdi, bekle: async () => undefined } }) as unknown as FederasyonBaglami;
const sor = async (girdi: unknown, simdi = SIMDI): Promise<Json> => Zarf.parse(await cezaTutariZarfi(baglam(simdi), girdi));
const sonuc = async (girdi: unknown, simdi = SIMDI): Promise<Json> => (await sor(girdi, simdi)).sonuclar[0];
/** Bent harfi → [alt, üst]. */
const araliklar = (s: Json): Record<string, [number, number]> => Object.fromEntries(s.tutarlar.map((t: Json) => [/\(([a-zç])\)/.exec(t.ad)![1]!, [t.alt, t.ust]]));
const redMetni = (girdi: unknown): string => {
  try {
    girdiDogrula(CezaTutariGirdisi, girdi);
  } catch (hata) {
    if (hata instanceof GirdiHatasi) return hata.message;
    throw hata;
  }
  throw new Error(`kabul edildi: ${JSON.stringify(girdi)}`);
};

beforeEach(() => {
  vi.stubGlobal("fetch", () => {
    throw new Error("testte ağ yok");
  });
});
afterEach(() => void vi.unstubAllGlobals());

describe("ceza_tutari: resmî tutarlar", () => {
  test("6698_m18_2026_resmi_tutarlari_tutar", async () => {
    const a = araliklar(await sonuc({ kanun_no: "6698", yil: 2026 }));
    expect(Object.keys(a)).toEqual(["a", "b", "c", "ç", "d"]);
    expect(a["a"]).toEqual([85_437, 1_709_200]);
    expect(a["b"]).toEqual([256_357, 17_092_242]);
    expect(a["d"]).toEqual([90_308, 1_806_177]);
  });

  test("6698_m18_2024_ve_2023_resmi_tutarlari_tutar", async () => {
    expect(araliklar(await sonuc({ kanun_no: "6698", yil: 2024 }))["a"]).toEqual([47_303, 946_308]);
    expect(araliklar(await sonuc({ kanun_no: "6698", yil: 2023 }))["a"]).toEqual([29_852, 597_191]);
  });

  test("kurus_her_yil_atilir_adimlar_yil_oran_dayanak_tasir", async () => {
    const s = await sonuc({ tutar: 50_000, tutar_yili: 2024, yil: 2026 });
    expect(s.tutarlar).toEqual([
      {
        ad: "verilen tutar",
        alt: null,
        ust: null,
        tek: 90_308,
        tutar_yili: 2024,
        adimlar: [
          { oran_yili: 2024, oran: 43.93, dayanak: "tr://teblig/41075", alt: null, ust: null, tek: 71_965 },
          { oran_yili: 2025, oran: 25.49, dayanak: "tr://teblig/42717", alt: null, ust: null, tek: 90_308 },
        ],
      },
    ]);
  });

  test("oran_tablosu_2005ten_2026ya_eksiksizdir", () => {
    expect(Object.keys(ORANLAR).map(Number)).toEqual(Array.from({ length: 22 }, (_, i) => 2005 + i));
    expect(ORANLAR[2022]).toEqual({ baz: 12_293, dayanak: "tr://teblig/39846" });
  });

  test("buyuk_tutar_guvenli_tam_sayida_kalir", async () => {
    const s = await sonuc({ tutar: 1_000_000_000_000, tutar_yili: 2005, yil: 2027 });
    expect(Number.isSafeInteger(s.tutarlar[0].tek)).toBe(true);
    expect(s.tutarlar[0].adimlar).toHaveLength(22);
  });
});

describe("ceza_tutari: sıra ve dürüstlük", () => {
  test("teblig_varsa_once_o_soylenir_hesap_yapilmaz", async () => {
    const z = await sor({ kanun_no: "6502", yil: 2027 });
    const s = z.sonuclar[0];
    expect(s.resmi_teblig).toEqual({ ad: expect.stringContaining("6502"), tr_uri: "tr://rg/2026-12-25/9" });
    expect(s.tutarlar).toEqual([]);
    expect(s.uyarilar.join(" ")).toContain("mevzuat_getir");
    expect(z.uyari).not.toContain("hesaplanamadi");
  });

  test("teblig_varken_tutar_verilirse_hesap_yalniz_karsilastirmadir", async () => {
    const s = await sonuc({ kanun_no: "6502", yil: 2027, tutar: 1_000, tutar_yili: 2026 });
    expect(s.tutarlar[0].tek).toBe(1_278);
    expect(s.uyarilar.join(" ")).toContain("resmî tebliğ geçerlidir");
  });

  test("teblig_yili_disinda_onceki_aralik_gazetesine_gonderir", async () => {
    const z = await sor({ kanun_no: "6102", yil: 2025 });
    expect(z.sonuclar[0].resmi_teblig).toBeNull();
    expect(z.sonuclar[0].uyarilar.join(" ")).toContain("o yılın tebliği bu sürümde yok");
    expect(z.uyari).toContain("hesaplanamadi");
    expect(z.agent_action_hint).toBe("require_human_review");
  });

  test("4054_tebligi_yalniz_m16_1_alt_sinirini_ilan_eder", async () => {
    const s = await sonuc({ kanun_no: "4054", yil: 2027 });
    expect(s.resmi_teblig.tr_uri).toBe("tr://rg/2026-12-11/15");
    expect(s.resmi_teblig.ad).toContain("Alt Sınırının");
    expect(s.uyarilar.join(" ")).toContain("yalnız m.16/1 alt sınırı");
  });

  test("on_iki_2027_tebligi_tablodadir", () => {
    expect(Object.keys(TEBLIGLER[2027]!).sort()).toEqual(["2872", "4054", "4646", "5015", "5300", "5307", "6102", "6446", "6502", "6563", "6585", "7381"]);
  });

  test.each([
    ["tebligli", { kanun_no: "6502", yil: 2027, tutar: 1_000, tutar_yili: 2004 }],
    ["tebligsiz_yil", { kanun_no: "6502", yil: 2025, tutar: 1_000, tutar_yili: 2004 }],
  ])("%s: hesap engellendiyse karşılaştırma hesabı vaat edilmez", async (_ad, girdi) => {
    const s = await sonuc(girdi);
    expect(s.tutarlar).toEqual([]);
    expect(s.uyarilar.join(" ")).toContain("2005'ten önceki");
    expect(s.uyarilar.join(" ")).not.toContain("karşılaştırma");
  });

  test("tebligli_kanunda_tutarsiz_sorguda_tek_cumle_once_tebligi_sonra_hesabi_soyler", async () => {
    const s = await sonuc({ kanun_no: "6502", yil: 2025 });
    expect(s.uyarilar).toHaveLength(1);
    expect(s.uyarilar[0]).toMatch(/Resmî Gazete'de arayın; bulunamazsa tutar ve tutar_yili yazarak karşılaştırma hesabı isteyin\.$/);
    // hesaplanamayan yılda hesap önerilmez
    expect((await sonuc({ kanun_no: "6502", yil: 2029 })).uyarilar.join(" ")).not.toContain("tutar_yili yazarak");
  });

  test.each([
    ["6502", "tr://rg/2025-12-23/6"],
    ["6585", "tr://rg/2025-12-20/8"],
    ["6102", "tr://rg/2025-12-17/6"],
    ["6563", "tr://rg/2025-12-25/2"],
  ])("%s: 2026 tebliği söylenir", async (kanun_no, tr_uri) => {
    const s = await sonuc({ kanun_no, yil: 2026 });
    expect(s.resmi_teblig).toEqual({ ad: `${kanun_no} sayılı Kanun: 2026 yılı idari para cezası tutarları tebliği`, tr_uri });
  });

  test("2027_tebliglerinin_adi_gazetedeki_addir", async () => {
    expect((await sonuc({ kanun_no: "6502", yil: 2027 })).resmi_teblig.ad).toBe(
      "6502 Sayılı Tüketicinin Korunması Hakkında Kanunun 77 nci Maddesine Göre 2027 Yılında Uygulanacak Olan İdari Para Cezalarına İlişkin Tebliğ",
    );
    for (const [no, t] of Object.entries(TEBLIGLER[2027]!)) expect(t.ad, no).toContain(`${no} Sayılı`);
  });

  test("aciklama_2026_tebliglerini_de_anar", () => {
    expect(CEZA_TUTARI_TANIMI.description).toContain("2026 ve 2027");
  });

  test("213_icin_hesap_yapilmaz_tutar_verilse_de", async () => {
    const z = await sor({ kanun_no: "213", tutar: 1_000, tutar_yili: 2025 });
    expect(z.sonuclar[0].tutarlar).toEqual([]);
    expect(z.sonuclar[0].uyarilar.join(" ")).toContain("kesir kuralı");
    expect(z.uyari).toContain("hesaplanamadi");
  });

  test("tabloda_olmayan_kanunda_hesap_yapilir_ama_bakilmadigi_soylenir", async () => {
    const s = await sonuc({ kanun_no: "4925", tutar: 1_000, tutar_yili: 2025 });
    expect(s.tutarlar[0].tek).toBe(1_254);
    expect(s.uyarilar.join(" ")).toContain("bakılmadı");
    expect((await sonuc({ tutar: 1_000, tutar_yili: 2025 })).uyarilar.join(" ")).toContain("bakılmadı");
    expect((await sonuc({ kanun_no: "5326", tutar: 1_000, tutar_yili: 2025 })).uyarilar.join(" ")).not.toContain("bakılmadı");
  });

  test("yil_yazilmazsa_istanbul_yilidir", async () => {
    expect((await sonuc({ kanun_no: "6698" })).yil).toBe(2026);
    // 31 Aralık 22.00 UTC İstanbul'da 1 Ocak'tır
    expect((await sonuc({ kanun_no: "6698" }, Date.parse("2026-12-31T22:00:00Z"))).yil).toBe(2027);
  });

  test.each([
    ["ilan_edilmemis_yil", { tutar: 1_000, tutar_yili: 2025, yil: 2028 }, "oran daha ilan edilmedi ya da bu sürümde yok"],
    ["2005_oncesi_tutar_yili", { tutar: 1_000, tutar_yili: 2004, yil: 2026 }, "2005'ten önceki"],
    ["geriye_hesap", { tutar: 1_000, tutar_yili: 2026, yil: 2025 }, "geriye hesap yapılmaz"],
    ["6698_yururlukten_once", { kanun_no: "6698", yil: 2015 }, "2015 yılında yoktu"],
  ])("%s: tutar verilmez, nedeni söylenir", async (_ad, girdi, soz) => {
    const z = await sor(girdi);
    expect(z.sonuclar[0].tutarlar).toEqual([]);
    expect(z.sonuclar[0].uyarilar.join(" ")).toContain(soz);
    expect(z.uyari).toContain("hesaplanamadi");
  });

  test("sonradan_eklenen_bent_eklendigi_yildan_once_yazilmaz", async () => {
    const s = await sonuc({ kanun_no: "6698", yil: 2023 });
    expect(Object.keys(araliklar(s))).toEqual(["a", "b", "c", "ç"]);
    expect(s.uyarilar.join(" ")).toContain("(d)");
  });

  test("notlar_ve_kural_her_yanitta_ipucu_hicbir_zaman_otomatik_degil", async () => {
    for (const girdi of [{ kanun_no: "6698" }, { tutar: 100, tutar_yili: 2025 }, { kanun_no: "6502", yil: 2027 }]) {
      const z = await sor(girdi);
      expect(z.agent_action_hint).not.toBe("auto_proceed");
      expect(z.uyari).toContain("hukuki_gorus_degildir");
      const notlar = z.sorgu_yorumu.notlar.join(" ");
      for (const soz of ["Nispi", "fiilin işlendiği yıl", "ilan ettiği tutar", "hukuki görüş değildir"]) expect(notlar).toContain(soz);
      expect(z.sonuclar[0].kural.tr_uri).toBe("tr://kanun/5326/m17");
      expect(z.sonuclar[0].kural.metin).toContain("küsuru dikkate alınmaz");
      expect(yasakSozBul(JSON.stringify(z))).toEqual([]);
    }
  });
});

describe("ceza_tutari: girdi ve tanım", () => {
  test("kanun_no_ya_da_tutar_ikilisi_zorunlu", () => {
    expect(redMetni({})).toContain("kanun_no");
    expect(redMetni({ tutar: 100 })).toContain("tutar_yili");
    expect(redMetni({ kanun_no: "6698", tutar_yili: 2025 })).toContain("tutar:");
    expect(redMetni({ tutar: 0, tutar_yili: 2025 })).toContain("tutar");
    expect(redMetni({ tutar: 1.5, tutar_yili: 2025 })).toContain("tutar");
    expect(redMetni({ kanun_no: "Borçlar Kanunu" })).toContain("kanun_no");
    expect(redMetni({ kanun_no: "6698", bilinmeyen: 1 })).toContain("bilinmeyen");
  });

  test("aciklama_onekle_2048_karaktere_sigar", () => {
    expect([...(ARAC_ONEKI + CEZA_TUTARI_TANIMI.description)].length).toBeLessThanOrEqual(2_048);
  });

  test("arac_gecersiz_girdide_hata_sonucu_verir", async () => {
    const y = (await cezaTutariAraci({}, baglam())) as Json;
    expect(y.isError).toBe(true);
    expect(y.content[0].text).toContain("Geçersiz girdi");
  });
});
