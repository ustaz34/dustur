// Tetik dili değerlendiricisi testleri (Task 2). Test dosyası değildir: `tetik.test.ts` (node) ve `motor.workers.test.ts` (workerd) çağırır;
// aynı tablolar iki çalışma zamanında da koşar. Ağ yok, dosya sistemi yok, saat yok.

import { describe, expect, test, vi } from "vitest";

import { bilinenDeger, tetikAlanlari, tetikDegerleri, tetikDegerlendir, type TetikSonucu } from "../../src/uyum/tetik";
import { PROFIL_ALANLARI, ProjeProfili, SAYISAL_ALANLAR, Tetik, type ProfilAlani } from "../../src/uyum/tipler";

// --- yardımcılar -------------------------------------------------------------------------------------------------------

/** mulberry32: küçük, belirli, tohumlu rastgele sayı üreteci (testler tekrarlanabilir olsun). */
export const rastgeleUretec = (tohum: number) => {
  let t = tohum >>> 0;
  const sonraki = (): number => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(sonraki, {
    secim: <T>(dizi: readonly T[]): T => dizi[Math.floor(sonraki() * dizi.length)]!,
  });
};

/** Nesneyi ve içindekileri dondurur: motor/değerlendirici girdiyi değiştirmeye kalkarsa (katı kipte) TypeError alınır. */
export const derinDondur = <T>(d: T): T => {
  if (typeof d === "object" && d !== null && !Object.isFrozen(d)) {
    Object.freeze(d);
    for (const v of Object.values(d)) derinDondur(v);
  }
  return d;
};

const kisa = (s: TetikSonucu): "D" | "Y" | "B" => (s === "dogru" ? "D" : s === "yanlis" ? "Y" : "B");
const degerlendir = (t: unknown, p: unknown) => tetikDegerlendir(t as Tetik, p as ProjeProfili);

// --- tablolar ----------------------------------------------------------------------------------------------------------

// Profil: kisisel_veri doğru, log_tutma açıkça "bilinmiyor", odeme_alma eksik.
const PROFIL: ProjeProfili = { kisisel_veri: true, log_tutma: "bilinmiyor" };
const YAPRAKLAR = {
  D: { tetik: { kisisel_veri: true } as Tetik, sonuc: "D", alanlar: [] as ProfilAlani[] },
  Y: { tetik: { kisisel_veri: false } as Tetik, sonuc: "Y", alanlar: [] as ProfilAlani[] },
  B1: { tetik: { odeme_alma: true } as Tetik, sonuc: "B", alanlar: ["odeme_alma"] as ProfilAlani[] },
  B2: { tetik: { log_tutma: true } as Tetik, sonuc: "B", alanlar: ["log_tutma"] as ProfilAlani[] },
  // şema turu: `her_zaman` her profilde doğrudur (alan taşımaz, "bilinmiyor" olamaz); tablolar onu da gezer
  H: { tetik: { her_zaman: true } as Tetik, sonuc: "D", alanlar: [] as ProfilAlani[] },
} as const;
type YaprakAdi = keyof typeof YAPRAKLAR;
const YAPRAK_ADLARI = Object.keys(YAPRAKLAR) as YaprakAdi[];

// Elle yazılmış Kleene tabloları (satır × sütun = D/Y/B çifti). Formülden türetilmez, bilerek açık yazılır.
const TUM_TABLOSU: Record<string, "D" | "Y" | "B"> = {
  DD: "D", DY: "Y", DB: "B",
  YD: "Y", YY: "Y", YB: "Y",
  BD: "B", BY: "Y", BB: "B",
};
const HERHANGI_TABLOSU: Record<string, "D" | "Y" | "B"> = {
  DD: "D", DY: "D", DB: "D",
  YD: "D", YY: "Y", YB: "B",
  BD: "D", BY: "B", BB: "B",
};
const DEGIL_TABLOSU: Record<"D" | "Y" | "B", "D" | "Y" | "B"> = { D: "Y", Y: "D", B: "B" };

const birlesimAlanlari = (adlar: YaprakAdi[]): ProfilAlani[] => [...new Set(adlar.flatMap((a) => YAPRAKLAR[a].alanlar))].sort();

// --- rastgele ağaçlar: ses (soundness) özellik testi ---------------------------------------------------------------------

type AlanTanimi = { ad: ProfilAlani; alanlar: readonly unknown[]; yaprak: (r: ReturnType<typeof rastgeleUretec>) => Tetik };

const altKume = <T>(r: ReturnType<typeof rastgeleUretec>, d: readonly T[]): T[] => {
  const secilen = d.filter(() => r() < 0.5);
  return secilen.length > 0 ? secilen : [r.secim(d)];
};
const SEKTOR_DEGERLERI = ["saglik", "kamu", "saas", "diger"] as const;
const ULKELER = ["TR", "DE", "US"] as const;
const ULKE_KUMELERI: string[][] = [[], ["TR"], ["DE"], ["US"], ["TR", "DE"], ["TR", "US"], ["DE", "US"], ["TR", "DE", "US"]];
const SAYILAR = [0, 10, 49, 50, 51, 1000] as const;

const ALAN_TANIMLARI: AlanTanimi[] = [
  { ad: "kisisel_veri", alanlar: [true, false], yaprak: (r) => ({ kisisel_veri: r.secim([true, false]) }) },
  { ad: "yurt_disi_aktarim", alanlar: [true, false], yaprak: (r) => ({ yurt_disi_aktarim: r.secim([true, false]) }) },
  {
    ad: "sektor",
    alanlar: SEKTOR_DEGERLERI,
    yaprak: (r) => (r() < 0.5 ? { sektor: r.secim(SEKTOR_DEGERLERI) } : { alan: "sektor", icinde: altKume(r, SEKTOR_DEGERLERI) }),
  },
  { ad: "sunucu_ulkeleri", alanlar: ULKE_KUMELERI, yaprak: (r) => ({ alan: "sunucu_ulkeleri", icinde: altKume(r, ULKELER) }) },
  {
    ad: "calisan_sayisi",
    alanlar: SAYILAR,
    yaprak: (r) => {
      const x = r();
      return x < 0.34
        ? { calisan_sayisi: r.secim(SAYILAR) }
        : x < 0.67
          ? { alan: "calisan_sayisi", ">=": r.secim([10, 50]) }
          : { alan: "calisan_sayisi", "<": r.secim([10, 50, 51]) };
    },
  },
];

const rastgeleAgac = (r: ReturnType<typeof rastgeleUretec>, derinlik: number): Tetik => {
  if (derinlik === 0 || r() < 0.35) return r() < 0.08 ? { her_zaman: true } : r.secim(ALAN_TANIMLARI).yaprak(r);
  const x = r();
  const cocuklar = (): Tetik[] => Array.from({ length: 1 + Math.floor(r() * 3) }, () => rastgeleAgac(r, derinlik - 1));
  if (x < 0.4) return { tum: cocuklar() };
  if (x < 0.8) return { herhangi: cocuklar() };
  return { degil: rastgeleAgac(r, derinlik - 1) };
};

const rastgeleProfil = (r: ReturnType<typeof rastgeleUretec>): Record<string, unknown> => {
  const p: Record<string, unknown> = {};
  for (const t of ALAN_TANIMLARI) {
    const x = r();
    if (x < 0.25) continue; // eksik
    p[t.ad] = x < 0.5 ? "bilinmiyor" : r.secim(t.alanlar);
  }
  return p;
};

// --- kayıt -------------------------------------------------------------------------------------------------------------

export function tetikTestleriniKaydet(): void {
  describe("tetik: üç değerli mantık tabloları", () => {
    test("tum_dogruluk_tablosu: bir yanlış → yanlış; yanlış yok, bilinmiyor var → bilinmiyor", () => {
      for (const a of YAPRAK_ADLARI) {
        for (const b of YAPRAK_ADLARI) {
          const beklenen = TUM_TABLOSU[YAPRAKLAR[a].sonuc + YAPRAKLAR[b].sonuc]!;
          const s = tetikDegerlendir({ tum: [YAPRAKLAR[a].tetik, YAPRAKLAR[b].tetik] }, PROFIL);
          expect(kisa(s.sonuc), `tum(${a}, ${b})`).toBe(beklenen);
          expect(s.bilinmeyenAlanlar, `tum(${a}, ${b}) alanları`).toEqual(beklenen === "B" ? birlesimAlanlari([a, b]) : []);
        }
      }
    });

    test("herhangi_dogruluk_tablosu: bir doğru → doğru; doğru yok, bilinmiyor var → bilinmiyor", () => {
      for (const a of YAPRAK_ADLARI) {
        for (const b of YAPRAK_ADLARI) {
          const beklenen = HERHANGI_TABLOSU[YAPRAKLAR[a].sonuc + YAPRAKLAR[b].sonuc]!;
          const s = tetikDegerlendir({ herhangi: [YAPRAKLAR[a].tetik, YAPRAKLAR[b].tetik] }, PROFIL);
          expect(kisa(s.sonuc), `herhangi(${a}, ${b})`).toBe(beklenen);
          expect(s.bilinmeyenAlanlar, `herhangi(${a}, ${b}) alanları`).toEqual(beklenen === "B" ? birlesimAlanlari([a, b]) : []);
        }
      }
    });

    test("degil_bilinmiyoru_korur: doğru ↔ yanlış, bilinmiyor kendini (alanlarıyla) korur", () => {
      for (const a of YAPRAK_ADLARI) {
        const beklenen = DEGIL_TABLOSU[YAPRAKLAR[a].sonuc];
        const s = tetikDegerlendir({ degil: YAPRAKLAR[a].tetik }, PROFIL);
        expect(kisa(s.sonuc), `degil(${a})`).toBe(beklenen);
        expect(s.bilinmeyenAlanlar).toEqual(beklenen === "B" ? birlesimAlanlari([a]) : []);
      }
      // çift olumsuzlama bilinmiyoru koruyarak geri verir
      expect(tetikDegerlendir({ degil: { degil: YAPRAKLAR.B1.tetik } }, PROFIL)).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["odeme_alma"] });
      expect(tetikDegerlendir({ degil: { degil: YAPRAKLAR.D.tetik } }, PROFIL)).toEqual({ sonuc: "dogru", bilinmeyenAlanlar: [] });
    });

    test("uc_cocuklu_ve_ic_ice_birlesimler", () => {
      const { D, Y, B1, B2 } = YAPRAKLAR;
      const bilinmiyorBeklenen = { sonuc: "bilinmiyor", bilinmeyenAlanlar: ["log_tutma", "odeme_alma"] };
      expect(tetikDegerlendir({ tum: [B1.tetik, D.tetik, B2.tetik] }, PROFIL)).toEqual(bilinmiyorBeklenen);
      expect(tetikDegerlendir({ tum: [B1.tetik, Y.tetik, B2.tetik] }, PROFIL)).toEqual({ sonuc: "yanlis", bilinmeyenAlanlar: [] });
      expect(tetikDegerlendir({ herhangi: [B1.tetik, Y.tetik, B2.tetik] }, PROFIL)).toEqual(bilinmiyorBeklenen);
      expect(tetikDegerlendir({ herhangi: [B1.tetik, D.tetik, B2.tetik] }, PROFIL)).toEqual({ sonuc: "dogru", bilinmeyenAlanlar: [] });
      // tum([herhangi([B1, D]), degil(Y)]) = tum([D, D]) = D
      expect(tetikDegerlendir({ tum: [{ herhangi: [B1.tetik, D.tetik] }, { degil: Y.tetik }] }, PROFIL).sonuc).toBe("dogru");
      // tum([herhangi([B1, Y]), degil(Y)]) = tum([B, D]) = B
      expect(tetikDegerlendir({ tum: [{ herhangi: [B1.tetik, Y.tetik] }, { degil: Y.tetik }] }, PROFIL)).toEqual({
        sonuc: "bilinmiyor",
        bilinmeyenAlanlar: ["odeme_alma"],
      });
      // degil(tum([B1, Y])) = degil(Y) = D; degil(herhangi([B1, Y])) = degil(B) = B
      expect(tetikDegerlendir({ degil: { tum: [B1.tetik, Y.tetik] } }, PROFIL).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ degil: { herhangi: [B1.tetik, Y.tetik] } }, PROFIL)).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["odeme_alma"] });
    });

    test("bilinmeyen_alanlar_siralidir_ve_tekrarsizdir", () => {
      const t: Tetik = { tum: [{ log_tutma: true }, { odeme_alma: true }, { log_tutma: false }, { elektronik_ticaret: true }, { odeme_alma: false }] };
      expect(tetikDegerlendir(t, {}).bilinmeyenAlanlar).toEqual(["elektronik_ticaret", "log_tutma", "odeme_alma"]);
    });

    test("belirli_sonucta_bilinmeyen_alan_listesi_bos: baskın çocuk belirlediyse diğer eksikler sorulmaz", () => {
      expect(tetikDegerlendir({ tum: [{ odeme_alma: true }, { kisisel_veri: false }] }, PROFIL)).toEqual({ sonuc: "yanlis", bilinmeyenAlanlar: [] });
      expect(tetikDegerlendir({ herhangi: [{ odeme_alma: true }, { kisisel_veri: true }] }, PROFIL)).toEqual({ sonuc: "dogru", bilinmeyenAlanlar: [] });
    });
  });

  describe("tetik: yapraklar", () => {
    test("eksik_alan_ve_bilinmiyor_degeri_ayni_sonucu_verir", () => {
      const eksik = tetikDegerlendir({ odeme_alma: true }, {});
      const acik = tetikDegerlendir({ odeme_alma: true }, { odeme_alma: "bilinmiyor" });
      expect(eksik).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["odeme_alma"] });
      expect(acik).toEqual(eksik);
    });

    test("esitlik: mantıksal, sayı ve sıralı değerler; false/0 bilinen değerdir (bilinmiyor değil)", () => {
      expect(tetikDegerlendir({ kisisel_veri: true }, { kisisel_veri: true }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ kisisel_veri: true }, { kisisel_veri: false }).sonuc).toBe("yanlis");
      expect(tetikDegerlendir({ kisisel_veri: false }, { kisisel_veri: false }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ sektor: "saglik" }, { sektor: "saglik" }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ sektor: "saglik" }, { sektor: "kamu" }).sonuc).toBe("yanlis");
      expect(tetikDegerlendir({ aktarim_dayanagi: "standart_sozlesme" }, { aktarim_dayanagi: "acik_riza" }).sonuc).toBe("yanlis");
      expect(tetikDegerlendir({ aktarim_dayanagi: "standart_sozlesme" }, { aktarim_dayanagi: "bilinmiyor" }).sonuc).toBe("bilinmiyor");
      expect(tetikDegerlendir({ calisan_sayisi: 50 }, { calisan_sayisi: 50 }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ calisan_sayisi: 50 }, { calisan_sayisi: 51 }).sonuc).toBe("yanlis");
      expect(tetikDegerlendir({ calisan_sayisi: 0 }, { calisan_sayisi: 0 }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ yillik_bilanco_tl: 1_500_000.5 }, { yillik_bilanco_tl: 1_500_000.5 }).sonuc).toBe("dogru");
    });

    test("icinde_skaler_alan: değer listede mi", () => {
      const t: Tetik = { alan: "sektor", icinde: ["saglik", "kamu"] };
      expect(tetikDegerlendir(t, { sektor: "saglik" }).sonuc).toBe("dogru");
      expect(tetikDegerlendir(t, { sektor: "kamu" }).sonuc).toBe("dogru");
      expect(tetikDegerlendir(t, { sektor: "saas" }).sonuc).toBe("yanlis");
      expect(tetikDegerlendir(t, {})).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["sektor"] });
      expect(tetikDegerlendir(t, { sektor: "bilinmiyor" }).sonuc).toBe("bilinmiyor");
      const d: Tetik = { alan: "aktarim_dayanagi", icinde: ["standart_sozlesme", "taahhutname"] };
      expect(tetikDegerlendir(d, { aktarim_dayanagi: "taahhutname" }).sonuc).toBe("dogru");
      expect(tetikDegerlendir(d, { aktarim_dayanagi: "arizi" }).sonuc).toBe("yanlis");
    });

    test("icinde_dizi_alani_kesisim: boş olmayan kesişim doğru, tüm listeyi içermek gerekmez", () => {
      const t: Tetik = { alan: "kullanici_ulkeleri", icinde: ["DE", "US"] };
      expect(tetikDegerlendir(t, { kullanici_ulkeleri: ["TR", "DE"] }).sonuc).toBe("dogru"); // kesişim {DE}
      expect(tetikDegerlendir(t, { kullanici_ulkeleri: ["DE"] }).sonuc).toBe("dogru");
      expect(tetikDegerlendir(t, { kullanici_ulkeleri: ["TR", "FR"] }).sonuc).toBe("yanlis"); // kesişim boş
      expect(tetikDegerlendir(t, { kullanici_ulkeleri: [] }).sonuc).toBe("yanlis"); // bilinen boş liste = yanlış (bilinmiyor değil)
      expect(tetikDegerlendir(t, {})).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["kullanici_ulkeleri"] });
      expect(tetikDegerlendir(t, { kullanici_ulkeleri: "bilinmiyor" }).sonuc).toBe("bilinmiyor");

      const s: Tetik = { alan: "sunucu_ulkeleri", icinde: ["US", "CN"] };
      expect(tetikDegerlendir(s, { sunucu_ulkeleri: ["US"] }).sonuc).toBe("dogru");
      expect(tetikDegerlendir(s, { sunucu_ulkeleri: ["TR", "DE"] }).sonuc).toBe("yanlis");

      const i: Tetik = { alan: "ticari_ileti", icinde: ["sms", "eposta"] };
      expect(tetikDegerlendir(i, { ticari_ileti: ["arama", "sms"] }).sonuc).toBe("dogru");
      expect(tetikDegerlendir(i, { ticari_ileti: ["arama"] }).sonuc).toBe("yanlis");
      expect(tetikDegerlendir(i, { ticari_ileti: [] }).sonuc).toBe("yanlis");
    });

    test("sayisal_karsilastirma_sinirlari: >= eşik dahil, < eşik hariç", () => {
      const p = { calisan_sayisi: 50 };
      expect(tetikDegerlendir({ alan: "calisan_sayisi", ">=": 50 }, p).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ alan: "calisan_sayisi", ">=": 51 }, p).sonuc).toBe("yanlis");
      expect(tetikDegerlendir({ alan: "calisan_sayisi", ">=": 49 }, p).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ alan: "calisan_sayisi", "<": 50 }, p).sonuc).toBe("yanlis");
      expect(tetikDegerlendir({ alan: "calisan_sayisi", "<": 51 }, p).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ alan: "calisan_sayisi", "<": 1 }, { calisan_sayisi: 0 }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ alan: "calisan_sayisi", ">=": 0 }, { calisan_sayisi: 0 }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ alan: "yillik_bilanco_tl", ">=": 1_000_000.5 }, { yillik_bilanco_tl: 1_000_000.5 }).sonuc).toBe("dogru");
      expect(tetikDegerlendir({ alan: "yillik_bilanco_tl", "<": 1_000_000.5 }, { yillik_bilanco_tl: 1_000_000.5 }).sonuc).toBe("yanlis");
      expect(tetikDegerlendir({ alan: "calisan_sayisi", ">=": 50 }, {})).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["calisan_sayisi"] });
      expect(tetikDegerlendir({ alan: "yillik_bilanco_tl", "<": 5 }, { yillik_bilanco_tl: "bilinmiyor" })).toEqual({
        sonuc: "bilinmiyor",
        bilinmeyenAlanlar: ["yillik_bilanco_tl"],
      });
    });

    test("profil_degeri_beklenen_turde_degilse_bilinmiyor: ne doğru ne yanlış uydurulur", () => {
      const bilinmiyorBeklenen = (alan: ProfilAlani) => ({ sonuc: "bilinmiyor", bilinmeyenAlanlar: [alan] });
      expect(degerlendir({ calisan_sayisi: 50 }, { calisan_sayisi: "elli" })).toEqual(bilinmiyorBeklenen("calisan_sayisi"));
      expect(degerlendir({ alan: "calisan_sayisi", ">=": 1 }, { calisan_sayisi: "elli" })).toEqual(bilinmiyorBeklenen("calisan_sayisi"));
      expect(degerlendir({ alan: "calisan_sayisi", ">=": 1 }, { calisan_sayisi: Number.NaN })).toEqual(bilinmiyorBeklenen("calisan_sayisi"));
      expect(degerlendir({ alan: "calisan_sayisi", "<": 1 }, { calisan_sayisi: Number.POSITIVE_INFINITY })).toEqual(bilinmiyorBeklenen("calisan_sayisi"));
      expect(degerlendir({ kisisel_veri: true }, { kisisel_veri: "evet" })).toEqual(bilinmiyorBeklenen("kisisel_veri"));
      expect(degerlendir({ kisisel_veri: true }, { kisisel_veri: null })).toEqual(bilinmiyorBeklenen("kisisel_veri"));
      expect(degerlendir({ alan: "kullanici_ulkeleri", icinde: ["TR"] }, { kullanici_ulkeleri: "TR" })).toEqual(bilinmiyorBeklenen("kullanici_ulkeleri"));
      expect(degerlendir({ alan: "sektor", icinde: ["saglik"] }, { sektor: ["saglik"] })).toEqual(bilinmiyorBeklenen("sektor"));
    });

    test("yalniz_profilin_kendi_alanlari_okunur: prototipten gelen değer bilinmiyor sayılır", () => {
      const miras = Object.create({ kisisel_veri: true }) as ProjeProfili;
      expect(tetikDegerlendir({ kisisel_veri: true }, miras).sonuc).toBe("bilinmiyor");
      expect(bilinenDeger(miras, "kisisel_veri")).toBeUndefined();
    });

    test("bilinen_deger: eksik/null/'bilinmiyor' → undefined; false, 0 ve boş dizi bilinen değerdir", () => {
      expect(bilinenDeger({}, "kisisel_veri")).toBeUndefined();
      expect(bilinenDeger({ kisisel_veri: "bilinmiyor" }, "kisisel_veri")).toBeUndefined();
      expect(bilinenDeger({ kisisel_veri: undefined }, "kisisel_veri")).toBeUndefined();
      expect(bilinenDeger({ kisisel_veri: false }, "kisisel_veri")).toBe(false);
      expect(bilinenDeger({ calisan_sayisi: 0 }, "calisan_sayisi")).toBe(0);
      expect(bilinenDeger({ ticari_ileti: [] }, "ticari_ileti")).toEqual([]);
    });
  });

  describe("tetik: bozuk tetik güvenli başarısız olur", () => {
    const BOZUKLAR: Array<[string, unknown]> = [
      ["boş nesne", {}],
      ["null", null],
      ["dizi", [{ kisisel_veri: true }]],
      ["dize", "kisisel_veri"],
      ["boş tum", { tum: [] }],
      ["boş herhangi", { herhangi: [] }],
      ["tum liste değil", { tum: { kisisel_veri: true } }],
      ["iki anahtarlı eşitlik", { kisisel_veri: true, odeme_alma: true }],
      ["bilinmeyen anahtar", { yok_boyle_alan: true }],
      ["dizi alanında eşitlik", { kullanici_ulkeleri: "TR" }],
      ["eşitlik değeri nesne", { kisisel_veri: { a: 1 } }],
      ["eşitlik değeri sonsuz", { calisan_sayisi: Number.POSITIVE_INFINITY }],
      ["icinde izinsiz alanda", { alan: "kisisel_veri", icinde: [true] }],
      ["icinde boş liste", { alan: "sektor", icinde: [] }],
      ["icinde liste değil", { alan: "sektor", icinde: "saglik" }],
      ["alan bilinmeyen", { alan: "yok", icinde: ["x"] }],
      ["sayısal izinsiz alanda", { alan: "sektor", ">=": 1 }],
      ["sayısal eşik dize", { alan: "calisan_sayisi", "<": "5" }],
      ["sayısal eşik sonsuz", { alan: "calisan_sayisi", ">=": Number.POSITIVE_INFINITY }],
      ["alan düğümünde işlem yok", { alan: "calisan_sayisi" }],
      ["alan düğümünde bilinmeyen işlem", { alan: "calisan_sayisi", ">": 5 }],
      ["alan düğümünde fazla anahtar", { alan: "calisan_sayisi", ">=": 5, "<": 9 }],
      ["her_zaman yanlış", { her_zaman: false }],
      ["her_zaman dize", { her_zaman: "true" }],
      ["her_zaman sayı", { her_zaman: 1 }],
      ["her_zaman null", { her_zaman: null }],
      ["her_zaman bilinmiyor", { her_zaman: "bilinmiyor" }],
      ["her_zaman ek anahtar", { her_zaman: true, kisisel_veri: true }],
      ["her_zaman alan düğümüyle karışık", { her_zaman: true, alan: "sektor", icinde: ["kamu"] }],
      ["her_zaman alan adı olarak", { alan: "her_zaman", icinde: [true] }],
      ["her_zaman altında bozuk çocuk", { tum: [{ her_zaman: true }, { her_zaman: false }] }],
    ];

    test.each(BOZUKLAR)("%s → TypeError (hangi profille çağrılırsa çağrılsın)", (_ad, bozuk) => {
      expect(() => degerlendir(bozuk, {})).toThrow(TypeError);
      expect(() => degerlendir(bozuk, { kisisel_veri: true, calisan_sayisi: 50, sektor: "saglik" })).toThrow(TypeError);
      expect(() => tetikAlanlari(bozuk as Tetik)).toThrow(TypeError);
    });

    test("kisa_devre_yok: baskın çocuk olsa da kardeşteki bozukluk yakalanır", () => {
      expect(() => degerlendir({ tum: [{ kisisel_veri: false }, { yok_boyle_alan: 1 }] }, { kisisel_veri: true })).toThrow(TypeError);
      expect(() => degerlendir({ herhangi: [{ kisisel_veri: true }, { tum: [] }] }, { kisisel_veri: true })).toThrow(TypeError);
      expect(() => degerlendir({ degil: { degil: { tum: [] } } }, {})).toThrow(TypeError);
    });

    test("hata_iletisi_profil_degeri_icermez", () => {
      const gizli = "COK-GIZLI-PROFIL-DEGERI-12345";
      try {
        degerlendir({ sektor: "saglik", odeme_alma: true }, { sektor: gizli });
        expect.unreachable("TypeError beklenirdi");
      } catch (e) {
        expect(e).toBeInstanceOf(TypeError);
        expect(String((e as Error).message)).not.toContain(gizli);
      }
    });
  });

  describe("tetik: saflık", () => {
    test("girdiyi_degistirmez_ve_gunluge_yazmaz", () => {
      const spyler = (["log", "info", "warn", "error", "debug"] as const).map((ad) => vi.spyOn(console, ad).mockImplementation(() => {}));
      try {
        const t = derinDondur<Tetik>({ tum: [{ kisisel_veri: true }, { herhangi: [{ alan: "sektor", icinde: ["saglik"] }, { degil: { odeme_alma: true } }] }] });
        const p = derinDondur<ProjeProfili>({ kisisel_veri: true, sektor: "saglik", log_tutma: "bilinmiyor" });
        const ilk = tetikDegerlendir(t, p);
        for (let i = 0; i < 20; i++) expect(tetikDegerlendir(t, p)).toEqual(ilk);
        expect(tetikAlanlari(t)).toEqual(["kisisel_veri", "odeme_alma", "sektor"]);
        for (const spy of spyler) expect(spy).not.toHaveBeenCalled();
      } finally {
        for (const spy of spyler) spy.mockRestore();
      }
    });

    test("sonuc_nesneleri_taze: çağıran dizileri değiştirse bile sonraki çağrı etkilenmez", () => {
      const t: Tetik = { odeme_alma: true };
      const a = tetikDegerlendir(t, {});
      a.bilinmeyenAlanlar.push("sektor");
      expect(tetikDegerlendir(t, {})).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["odeme_alma"] });
    });
  });

  describe("tetik: her_zaman (şema turu, Ş9)", () => {
    test("her_profilde_dogru_ve_bilinmiyor_olamaz", () => {
      const dogru = { sonuc: "dogru", bilinmeyenAlanlar: [] };
      expect(degerlendir({ her_zaman: true }, {})).toEqual(dogru);
      expect(degerlendir({ her_zaman: true }, PROFIL)).toEqual(dogru);
      // bütün alanları "bilinmiyor" olan profilde bile doğru: "bilinmiyor" davranışı hiç yoktur
      const hepsiBilinmiyor = Object.fromEntries(PROFIL_ALANLARI.map((a) => [a, "bilinmiyor"]));
      expect(degerlendir({ her_zaman: true }, hepsiBilinmiyor)).toEqual(dogru);
      expect(degerlendir({ her_zaman: true }, { sektor: "kamu", kisisel_veri: false, calisan_sayisi: 0 })).toEqual(dogru);
    });

    test("birlesimlerde: tum bilinmiyoru korur, herhangi doğruyla kısa devre eder, degil yanlış yapar", () => {
      // tum([H, B1]) = B (yalnız B1'in alanı sorulur; her_zaman soru doğurmaz)
      expect(degerlendir({ tum: [{ her_zaman: true }, { odeme_alma: true }] }, {})).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["odeme_alma"] });
      expect(degerlendir({ tum: [{ her_zaman: true }, { kisisel_veri: true }] }, PROFIL)).toEqual({ sonuc: "dogru", bilinmeyenAlanlar: [] });
      expect(degerlendir({ tum: [{ her_zaman: true }, { kisisel_veri: false }] }, PROFIL)).toEqual({ sonuc: "yanlis", bilinmeyenAlanlar: [] });
      // herhangi([H, B1]) = D: bilinmeyen alanlar boş
      expect(degerlendir({ herhangi: [{ her_zaman: true }, { odeme_alma: true }] }, {})).toEqual({ sonuc: "dogru", bilinmeyenAlanlar: [] });
      // degil(H) = Y (geçerli ama hiç tetiklenmez); çift olumsuzlama geri doğru yapar
      expect(degerlendir({ degil: { her_zaman: true } }, {})).toEqual({ sonuc: "yanlis", bilinmeyenAlanlar: [] });
      expect(degerlendir({ degil: { degil: { her_zaman: true } } }, {})).toEqual({ sonuc: "dogru", bilinmeyenAlanlar: [] });
      expect(degerlendir({ tum: [{ her_zaman: true }] }, {})).toEqual({ sonuc: "dogru", bilinmeyenAlanlar: [] });
    });

    test("alan_ve_deger_toplamaya_katilmaz: kapsam hesabı her_zaman'dan alan ya da değer çıkarmaz", () => {
      expect(tetikAlanlari({ her_zaman: true })).toEqual([]);
      expect(tetikAlanlari({ herhangi: [{ her_zaman: true }, { odeme_alma: true }] })).toEqual(["odeme_alma"]);
      expect([...tetikDegerleri({ her_zaman: true })]).toEqual([]);
      expect([...tetikDegerleri({ tum: [{ her_zaman: true }, { odeme_hizmeti_sunma: true }, { alan: "sektor", icinde: ["kamu"] }] })].sort()).toEqual(["odeme_hizmeti_sunma=true", "sektor=kamu"]);
      // tek sayıda degil altındaki değer sayılmaz kuralı yeni alanlar için de geçerlidir
      expect([...tetikDegerleri({ degil: { kritik_altyapi: true } })]).toEqual([]);
    });

    test("isletme_turu_tek_degerlidir: icinde listeye bakar, bilinmiyor ve eksik alan sonucu askıda bırakır, 'yok' bilinen bir değerdir", () => {
      const tacir: Tetik = { alan: "isletme_turu", icinde: ["sirket", "tacir_sahis"] };
      for (const [deger, sonuc] of [["sirket", "dogru"], ["tacir_sahis", "dogru"], ["esnaf_serbest_meslek", "yanlis"], ["yok", "yanlis"], ["bilinmiyor", "bilinmiyor"]] as const) {
        expect(degerlendir(tacir, { isletme_turu: deger }).sonuc, deger).toBe(sonuc);
      }
      expect(degerlendir(tacir, {})).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["isletme_turu"] });
      expect(degerlendir({ isletme_turu: "yok" }, { isletme_turu: "yok" }).sonuc).toBe("dogru");
    });

    test("yeni_bool_alanlar_digerleri_gibi: bilinmiyor/eksik → bilinmiyor, false bilinen değerdir", () => {
      for (const alan of ["odeme_hizmeti_sunma", "elektronik_para_ihraci", "banka_hizmet_saglayicisi", "kritik_altyapi", "siber_guvenlik_urun_hizmeti_sunma", "abonelik_modeli", "yurt_ici_aktarim"] as const) {
        expect(degerlendir({ [alan]: true }, {}), alan).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: [alan] });
        expect(degerlendir({ [alan]: true }, { [alan]: "bilinmiyor" }), alan).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: [alan] });
        expect(degerlendir({ [alan]: true }, { [alan]: true }).sonuc, alan).toBe("dogru");
        expect(degerlendir({ [alan]: true }, { [alan]: false }).sonuc, alan).toBe("yanlis");
        expect(degerlendir({ [alan]: false }, { [alan]: false }).sonuc, alan).toBe("dogru");
        expect(() => degerlendir({ alan, icinde: [true] }, {}), alan).toThrow(TypeError);
        expect(() => degerlendir({ alan, ">=": 1 }, {}), alan).toThrow(TypeError);
      }
    });
  });

  describe("tetik: isleme_sartlari dizi alanı (şema turu, Ş13)", () => {
    const T: Tetik = { alan: "isleme_sartlari", icinde: ["acik_riza", "sozlesme"] };
    test("icinde_kesisim: boş olmayan kesişim doğru; boş liste yanlış; eksik/bilinmiyor bilinmiyor + netleştiren alan; eşitlik yapı hatası", () => {
      expect(degerlendir(T, { isleme_sartlari: ["kanun", "sozlesme"] }).sonuc).toBe("dogru");
      expect(degerlendir(T, { isleme_sartlari: ["acik_riza"] }).sonuc).toBe("dogru");
      expect(degerlendir(T, { isleme_sartlari: ["kanun", "mesru_menfaat"] }).sonuc).toBe("yanlis");
      expect(degerlendir(T, { isleme_sartlari: [] }).sonuc).toBe("yanlis");
      expect(degerlendir(T, {})).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["isleme_sartlari"] });
      expect(degerlendir(T, { isleme_sartlari: "bilinmiyor" })).toEqual({ sonuc: "bilinmiyor", bilinmeyenAlanlar: ["isleme_sartlari"] });
      expect(degerlendir({ degil: T }, { isleme_sartlari: ["kanun"] }).sonuc).toBe("dogru");
      expect(() => degerlendir({ isleme_sartlari: "acik_riza" }, {})).toThrow(TypeError); // dizi alanında eşitlik yok
      expect(() => degerlendir({ alan: "isleme_sartlari", ">=": 1 }, {})).toThrow(TypeError);
    });
    test("tetikDegerleri: her şart isleme_sartlari=<şart> olarak toplanır (kapsam hesabı); degil altı sayılmaz", () => {
      expect([...tetikDegerleri(T)].sort()).toEqual(["isleme_sartlari=acik_riza", "isleme_sartlari=sozlesme"]);
      expect([...tetikDegerleri({ degil: T })]).toEqual([]);
      expect(tetikAlanlari(T)).toEqual(["isleme_sartlari"]);
    });
  });

  describe("tetik: alan-tür kuralları tipler.ts ile tutarlı", () => {
    test("dizi_alanlari_zod_ile_ayni_kume: eşitlik tam olarak dizi alanlarında reddedilir", () => {
      for (const alan of PROFIL_ALANLARI) {
        const diziMi = ProjeProfili.safeParse({ [alan]: [] }).success; // yalnız dizi değerli alanlar [] kabul eder
        let firlatti = false;
        try {
          degerlendir({ [alan]: true }, {});
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
          firlatti = true;
        }
        expect(firlatti, `${alan}: eşitlik reddi ↔ dizi alanı`).toBe(diziMi);
      }
    });

    test("icinde_ve_sayisal_izinli_alanlar_Tetik_zod_semasiyla_ayni", () => {
      const ICINDE_ORNEKLERI: unknown[][] = [["saglik"], ["standart_sozlesme"], ["TR"], ["sms"], ["yer_saglayici"], ["acik_riza"], ["tacir_sahis"]];
      for (const alan of PROFIL_ALANLARI) {
        const zodIcinde = ICINDE_ORNEKLERI.some((liste) => Tetik.safeParse({ alan, icinde: liste }).success);
        const zodSayisal = Tetik.safeParse({ alan, ">=": 1 }).success && Tetik.safeParse({ alan, "<": 1 }).success;
        const motor = (t: unknown): boolean => {
          try {
            degerlendir(t, {});
            return true;
          } catch (e) {
            if (!(e instanceof TypeError)) throw e;
            return false;
          }
        };
        // motorun yapı denetimi, değer kümesini bilmeden yalnız alan izinlerini sınar: zod'un kabul ettiği her örnek motorda da geçerli olmalı, tersi de.
        const motorIcinde = ICINDE_ORNEKLERI.some((liste) => motor({ alan, icinde: liste }));
        expect(motorIcinde, `${alan}: icinde`).toBe(zodIcinde);
        expect(motor({ alan, ">=": 1 }) && motor({ alan, "<": 1 }), `${alan}: sayısal`).toBe(zodSayisal);
        expect(zodSayisal, `${alan}: sayısal alan kümesi`).toBe((SAYISAL_ALANLAR as readonly string[]).includes(alan));
      }
    });
  });

  describe("tetik: tetikAlanlari", () => {
    test("tetikte_gecen_alanlar_siralidir_ve_tekrarsizdir", () => {
      const t: Tetik = {
        tum: [
          { sektor: "kamu" },
          { degil: { herhangi: [{ alan: "sunucu_ulkeleri", icinde: ["US"] }, { sektor: "saglik" }, { alan: "calisan_sayisi", ">=": 5 }] } },
          { odeme_alma: true },
        ],
      };
      expect(tetikAlanlari(t)).toEqual(["calisan_sayisi", "odeme_alma", "sektor", "sunucu_ulkeleri"]);
    });
  });

  describe("tetik: ses (soundness) özellik testi", () => {
    // Tetik belirli (doğru/yanlış) sonuç verdiyse, profildeki bilinmeyen alanlar her şekilde doldurulduğunda sonuç AYNI kalmalı; alanlar tam bilinince
    // sonuç asla "bilinmiyor" olmamalı. (Kleene mantığı bilinmiyoru gereğinden fazla da bildirebilir; ama bilinen sonucu asla yanlış bildirmez.)
    test("belirli_sonuc_her_tamamlamada_degismez", () => {
      const r = rastgeleUretec(20261220);
      const say: Record<TetikSonucu, number> = { dogru: 0, yanlis: 0, bilinmiyor: 0 };
      const tanimlar = new Map(ALAN_TANIMLARI.map((t) => [t.ad, t] as const));
      const ihlaller: string[] = []; // on binlerce karşılaştırma var: tek tek `expect` yerine ihlalleri toplayıp sonda tek `expect`

      for (let n = 0; n < 400; n++) {
        const t = rastgeleAgac(r, 3);
        const p = rastgeleProfil(r);
        const durum = `${JSON.stringify(t)} ${JSON.stringify(p)}`;
        const s = tetikDegerlendir(t, p as ProjeProfili);
        say[s.sonuc]++;

        const eksikler = tetikAlanlari(t).filter((a) => bilinenDeger(p as ProjeProfili, a) === undefined);

        // bilinmeyenAlanlar ⊆ tetikte geçen ∧ profilde bilinmeyen; yalnız "bilinmiyor" sonucunda dolu
        for (const a of s.bilinmeyenAlanlar) if (!eksikler.includes(a)) ihlaller.push(`${durum}: ${a} bilinmeyen alan değil`);
        if ((s.sonuc === "bilinmiyor") !== (s.bilinmeyenAlanlar.length > 0)) ihlaller.push(`${durum}: sonuç ile bilinmeyenAlanlar uyumsuz`);
        if (eksikler.length === 0 && s.sonuc === "bilinmiyor") ihlaller.push(`${durum}: bütün alanlar bilinirken bilinmiyor`);

        // tüm tamamlamalar (kartezyen çarpım)
        let tamamlamalar: Array<Record<string, unknown>> = [{ ...p }];
        for (const a of eksikler) {
          tamamlamalar = tamamlamalar.flatMap((kismi) => tanimlar.get(a)!.alanlar.map((deger) => ({ ...kismi, [a]: deger })));
        }
        for (const tam of tamamlamalar) {
          const sonuc = tetikDegerlendir(t, tam as ProjeProfili).sonuc;
          if (sonuc === "bilinmiyor") ihlaller.push(`${durum}: tamamlanmış profilde bilinmiyor`);
          else if (s.sonuc !== "bilinmiyor" && sonuc !== s.sonuc) ihlaller.push(`${durum}: ${s.sonuc} dendi, tamamlamada ${sonuc} çıktı`);
        }
      }
      expect(ihlaller.slice(0, 5)).toEqual([]);
      // özellik testi boş geçilmesin: üç sonuç da yeterince görülmüş olmalı
      expect(say.dogru).toBeGreaterThan(30);
      expect(say.yanlis).toBeGreaterThan(30);
      expect(say.bilinmiyor).toBeGreaterThan(30);
    });
  });
}
