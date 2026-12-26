// Uyum motoru testleri (Task 2). Test dosyası değildir: `motor.test.ts` (node) ve `motor.workers.test.ts` (workerd) çağırır; aynı tablolar iki çalışma
// zamanında da koşar. Ağ yok, dosya sistemi yok, saat yok (`simdi` her çağrıda verilir).

import { describe, expect, test, vi } from "vitest";

import gercekKatalog from "../../src/uretilen/kurallar.json";
import {
  bayatKuralUyarisi,
  DOGRULAMA_TAZELIK_GUN,
  HUKUKI_GORUS_UYARISI,
  profilCeliskileri,
  profilCeliskisiUyarisi,
  SORULAR,
  uyumDegerlendir,
  type DegerlendirmeGirdisi,
  type Soru,
  type UyumDegerlendirmesi,
} from "../../src/uyum/motor";
import { bilinenDeger, tetikAlanlari, tetikDegerlendir } from "../../src/uyum/tetik";
import {
  AKTARIM_DAYANAKLARI,
  INTERNET_HIZMET_ROLLERI,
  ISLEME_SARTLARI,
  ISLETME_TURLERI,
  Katalog,
  Kural,
  PROFIL_ALANLARI,
  ProjeProfili,
  SEKTORLER,
  TICARI_ILETI_KANALLARI,
  type Tetik,
  VERI_ISLEME_ROLLERI,
} from "../../src/uyum/tipler";
import { derinDondur, rastgeleUretec } from "./tetik-ortak";

// --- sabitler ve fikstür üreticileri -------------------------------------------------------------------------------------

const GUN_MS = 86_400_000;
const BUGUN = new Date("2026-12-20T09:00:00Z");
const BUGUN_TARIHI = "2026-12-20";

/** `tarih` (YYYY-AA-GG, UTC gece yarısı) + `gun` gün (+ `ms`). */
const gunSonra = (tarih: string, gun: number, ms = 0): Date => new Date(Date.parse(`${tarih}T00:00:00Z`) + gun * GUN_MS + ms);

const dayanak = (dogrulama_tarihi: string | null = BUGUN_TARIHI) => ({
  tr_uri: "tr://kanun/6698/m9/f4",
  alinti: "TEST ALINTISI",
  metin_sha256: "b".repeat(64),
  dogrulama_tarihi,
  dogrulama_kaynagi: "arsiv_tohum" as const,
});
const taslakDayanagi = { tr_uri: "tr://kanun/6698/m9", alinti: "TEST TASLAK", metin_sha256: null, dogrulama_tarihi: null, dogrulama_kaynagi: null };

/** Şemaya uygun test kuralı (Kural.parse ile doğrulanır, yani fikstürün kendisi geçerlidir). */
const kural = (k: Partial<Kural> & Pick<Kural, "kimlik" | "tetik">): Kural =>
  Kural.parse({
    surum: 1,
    baslik: `[TEST] ${k.kimlik}`,
    alan: "kvkk",
    yukumluluk: "TEST yükümlülüğü.",
    parametreler: [],
    dayanaklar: [dayanak()],
    durum: "ajan_incelemeli",
    ilgili: [],
    veri_yeri_etkisi: null,
    lisans_gerektirir: false,
    celiski_taramasi: "yapildi",
    celiski_notu: null,
    ...k,
  });

const katalog = (...kurallar: Kural[]): Katalog => ({ katalog_surumu: "0123456789ab", kurallar });

const degerlendir = (k: Katalog, p: ProjeProfili, g: Partial<DegerlendirmeGirdisi> = {}): UyumDegerlendirmesi =>
  uyumDegerlendir(k, p, { simdi: BUGUN, ...g });

const VERI: Soru[] = ["veri_nerede_durabilir"];
const kimlikler = (liste: Array<{ kimlik: string }>): string[] => liste.map((r) => r.kimlik);

const AKTARIM = kural({
  kimlik: "kvkk.t.aktarim_bildirimi",
  tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }, { aktarim_dayanagi: "standart_sozlesme" }] },
  parametreler: [{ ad: "bildirim_suresi", deger: 5, birim: "is_gunu", olcum_baslangici: "sozlesme_imza_tarihi" }],
  celiski_notu: { not: "TEST notu", tr_uri: ["tr://kurul/2024-1"] },
});
const YURT_ICI = kural({ kimlik: "kamu.t.veri_yurt_ici", alan: "kamu", tetik: { kamu_kurumu_musterisi: true }, veri_yeri_etkisi: "yurt_ici_zorunlu" });
const SERBEST = kural({
  kimlik: "e_ticaret.t.veri_serbest",
  alan: "e_ticaret",
  tetik: { alan: "sektor", icinde: ["e_ticaret", "saas"] },
  veri_yeri_etkisi: "serbest",
});
const KOSULLU_VERI = kural({
  kimlik: "kvkk.t.veri_kosullu",
  tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] },
  veri_yeri_etkisi: "kosullu",
});
const LISANS = kural({ kimlik: "odeme.t.lisans", alan: "odeme", tetik: { odeme_alma: true }, lisans_gerektirir: true });
const MESAFELI = kural({ kimlik: "e_ticaret.t.mesafeli", alan: "e_ticaret", tetik: { elektronik_ticaret: true } });
const TASLAK = kural({
  kimlik: "internet.t.taslak_log",
  alan: "internet",
  durum: "taslak",
  tetik: { log_tutma: true },
  dayanaklar: [taslakDayanagi],
  veri_yeri_etkisi: "yurt_ici_zorunlu",
  lisans_gerektirir: true,
});

const KATALOG = katalog(AKTARIM, YURT_ICI, SERBEST, KOSULLU_VERI, LISANS, MESAFELI, TASLAK);
/** KATALOG'daki 6 taslak-dışı kuralın bütün tetik alanları bilinen, hiçbir kuralı tetiklemeyen bir profil (sektör: saglik). */
const HICBIRI: ProjeProfili = {
  kisisel_veri: false,
  yurt_disi_aktarim: false,
  aktarim_dayanagi: "arizi",
  kamu_kurumu_musterisi: false,
  sektor: "saglik",
  odeme_alma: false,
  elektronik_ticaret: false,
};

const KAYIT_ANAHTARLARI = [
  "kimlik",
  "surum",
  "baslik",
  "alan",
  "yukumluluk",
  "parametreler",
  "dayanaklar",
  "durum",
  "lisans_gerektirir",
  "celiski_taramasi",
  "celiski_notu",
  "bayat",
  "istisnalar",
];

// --- rastgele tam profil (taslak özellik testi) ---------------------------------------------------------------------------

const rastgeleTamProfil = (r: ReturnType<typeof rastgeleUretec>): ProjeProfili => {
  const p: Record<string, unknown> = {};
  const alanDoldur = (ad: string, deger: () => unknown): void => {
    const x = r();
    if (x < 0.2) return; // eksik
    p[ad] = x < 0.35 ? "bilinmiyor" : deger();
  };
  const mantiksal = (): boolean => r() < 0.5;
  const altKume = <T>(d: readonly T[]): T[] => d.filter(() => r() < 0.5);
  alanDoldur("sektor", () => r.secim(SEKTORLER));
  alanDoldur("kisisel_veri", mantiksal);
  alanDoldur("ozel_nitelikli_veri", mantiksal);
  alanDoldur("cocuk_kullanici", mantiksal);
  alanDoldur("kullanici_ulkeleri", () => altKume(["TR", "DE", "US", "CN"]));
  alanDoldur("sunucu_ulkeleri", () => altKume(["TR", "DE", "US", "CN"]));
  alanDoldur("yurt_disi_aktarim", mantiksal);
  alanDoldur("aktarim_dayanagi", () => r.secim(AKTARIM_DAYANAKLARI));
  alanDoldur("odeme_alma", mantiksal);
  alanDoldur("elektronik_ticaret", mantiksal);
  alanDoldur("ticari_ileti", () => altKume(TICARI_ILETI_KANALLARI));
  alanDoldur("calisan_sayisi", () => Math.floor(r() * 1000));
  alanDoldur("yillik_bilanco_tl", () => Math.round(r() * 1e9) / 100);
  alanDoldur("kamu_kurumu_musterisi", mantiksal);
  // düzeltme turu 1B/2 alanları: PROFIL_ALANLARI'nın tamamı rastgele profilde yer alır (alan listesi geride kalmasın)
  alanDoldur("veri_isleme_rolu", () => r.secim(VERI_ISLEME_ROLLERI));
  alanDoldur("b2c_satis", mantiksal);
  alanDoldur("aracilik_hizmeti", mantiksal);
  alanDoldur("internet_hizmet_rolleri", () => altKume(INTERNET_HIZMET_ROLLERI));
  alanDoldur("dijital_icerik", mantiksal);
  alanDoldur("aktarim_kurul_izni", mantiksal);
  // şema turu: ödeme/banka/siber alanları
  alanDoldur("odeme_hizmeti_sunma", mantiksal);
  alanDoldur("elektronik_para_ihraci", mantiksal);
  alanDoldur("banka_hizmet_saglayicisi", mantiksal);
  alanDoldur("kritik_altyapi", mantiksal);
  alanDoldur("siber_guvenlik_urun_hizmeti_sunma", mantiksal);
  alanDoldur("abonelik_modeli", mantiksal);
  alanDoldur("isleme_sartlari", () => altKume(ISLEME_SARTLARI));
  alanDoldur("yurt_ici_aktarim", mantiksal);
  alanDoldur("isletme_turu", () => r.secim(ISLETME_TURLERI));
  // Tetik boş kalmasın: en az bir bilinen skaler alan. `log_tutma` ise bilinmeyen kalsın (taslak koşullu kuralın tetiği).
  p.kisisel_veri = mantiksal();
  if (r() < 0.5) p.log_tutma = "bilinmiyor";
  else delete p.log_tutma;
  return ProjeProfili.parse(p);
};

/** Verilen profil için KESİN doğru olan tetik: profildeki her bilinen alanı (boş diziler hariç) kendi değeriyle sınar. */
const profilTetigi = (p: ProjeProfili): Tetik => {
  const parcalar: Tetik[] = [];
  let sayac = 0;
  for (const alan of PROFIL_ALANLARI) {
    const v = bilinenDeger(p, alan);
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      if (v.length > 0) parcalar.push({ alan, icinde: [...v] } as Tetik);
    } else if (typeof v === "number") {
      parcalar.push((sayac++ % 2 === 0 ? { alan, ">=": v } : { alan, "<": v + 1 }) as Tetik);
    } else {
      parcalar.push({ [alan]: v } as Tetik);
    }
  }
  return { tum: parcalar };
};

// --- kayıt -------------------------------------------------------------------------------------------------------------

export function motorTestleriniKaydet(): void {
  describe("motor: tablo (beklenen yükümlülük kümeleri)", () => {
    const TABLO: Array<{ ad: string; profil: ProjeProfili; yukumlulukler: string[]; veriYeri: { deger: string; gerekce: string[] }; ipucu: string }> = [
      {
        ad: "aktarım + e-ticaret SaaS: serbest ve koşullu birlikte → koşullu kazanır",
        profil: {
          kisisel_veri: true,
          yurt_disi_aktarim: true,
          aktarim_dayanagi: "standart_sozlesme",
          kamu_kurumu_musterisi: false,
          sektor: "saas",
          odeme_alma: false,
          elektronik_ticaret: true,
        },
        yukumlulukler: ["e_ticaret.t.mesafeli", "e_ticaret.t.veri_serbest", "kvkk.t.aktarim_bildirimi", "kvkk.t.veri_kosullu"],
        veriYeri: { deger: "kosullu", gerekce: ["e_ticaret.t.veri_serbest", "kvkk.t.veri_kosullu"] },
        ipucu: "proceed_with_caveat",
      },
      {
        ad: "kamu müşterisi + ödeme: yurt içi zorunlu ve lisans → insan incelemesi",
        profil: { ...HICBIRI, kamu_kurumu_musterisi: true, sektor: "kamu", odeme_alma: true },
        yukumlulukler: ["kamu.t.veri_yurt_ici", "odeme.t.lisans"],
        veriYeri: { deger: "yurt_ici_zorunlu", gerekce: ["kamu.t.veri_yurt_ici"] },
        ipucu: "require_human_review",
      },
      {
        ad: "sağlık sektörü, hiçbir kural tetiklenmiyor: veri yeri belirlenemedi",
        profil: HICBIRI,
        yukumlulukler: [],
        veriYeri: { deger: "belirlenemedi", gerekce: [] },
        ipucu: "proceed_with_caveat",
      },
      {
        ad: "e-ticaret sektörü, yalnız serbest kural tetikleniyor",
        profil: { ...HICBIRI, sektor: "e_ticaret" },
        yukumlulukler: ["e_ticaret.t.veri_serbest"],
        veriYeri: { deger: "serbest", gerekce: ["e_ticaret.t.veri_serbest"] },
        ipucu: "proceed_with_caveat",
      },
    ];

    test.each(TABLO)("$ad", ({ profil, yukumlulukler, veriYeri, ipucu }) => {
      const s = degerlendir(KATALOG, profil, { sorular: VERI });
      expect(kimlikler(s.yukumlulukler)).toEqual(yukumlulukler);
      expect(s.kosullu).toEqual([]); // profildeki bütün tetik alanları bilinir
      expect(s.veri_yeri).toEqual(veriYeri);
      expect(s.ipucu).toBe(ipucu);
      expect(s.katalog_surumu).toBe(KATALOG.katalog_surumu);
    });
  });

  describe("motor: bilinmeyen alan (Review Focus 1)", () => {
    test("bilinmeyen_alan_kosullu_doner: sessizce atlanmaz, hangi alanlar netleştirir söylenir", () => {
      const s = degerlendir(KATALOG, { kisisel_veri: true, aktarim_dayanagi: "bilinmiyor" });
      expect(s.yukumlulukler).toEqual([]);
      // taslak hariç 6 kuralın hepsinin tetiği bilinmiyor (kimliğe göre sıralı)
      expect(kimlikler(s.kosullu)).toEqual([
        "e_ticaret.t.mesafeli",
        "e_ticaret.t.veri_serbest",
        "kamu.t.veri_yurt_ici",
        "kvkk.t.aktarim_bildirimi",
        "kvkk.t.veri_kosullu",
        "odeme.t.lisans",
      ]);
      const aktarim = s.kosullu.find((r) => r.kimlik === "kvkk.t.aktarim_bildirimi")!;
      expect(aktarim.netlestiren_alanlar).toEqual(["aktarim_dayanagi", "yurt_disi_aktarim"]); // kisisel_veri bilindiği için yok
      expect(s.kosullu.find((r) => r.kimlik === "kvkk.t.veri_kosullu")!.netlestiren_alanlar).toEqual(["yurt_disi_aktarim"]);
      expect(s.kosullu.find((r) => r.kimlik === "odeme.t.lisans")!.netlestiren_alanlar).toEqual(["odeme_alma"]);
      // koşullu kayıt yükümlülük metnini, parametreleri ve dayanakları taşır: ajan neyin netleşeceğini görür
      expect(aktarim.yukumluluk).toBe(AKTARIM.yukumluluk);
      expect(aktarim.parametreler).toEqual(AKTARIM.parametreler);
      expect(aktarim.dayanaklar).toEqual(AKTARIM.dayanaklar);
    });

    test("kosullu_kayit_tetigi_oldugu_gibi_tasir: hangi değerin kuralı geçerli kıldığı görünür; kopyadır", () => {
      const s = degerlendir(KATALOG, { kisisel_veri: true, aktarim_dayanagi: "bilinmiyor" });
      const aktarim = s.kosullu.find((r) => r.kimlik === "kvkk.t.aktarim_bildirimi")!;
      expect(aktarim.tetik).toEqual(AKTARIM.tetik);
      expect(aktarim.tetik).toEqual({ tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }, { aktarim_dayanagi: "standart_sozlesme" }] });
      expect(aktarim.tetik).not.toBe(AKTARIM.tetik); // kopya
      const serbest = s.kosullu.find((r) => r.kimlik === "e_ticaret.t.veri_serbest")!;
      expect(serbest.tetik).toEqual({ alan: "sektor", icinde: ["e_ticaret", "saas"] });
      // yükümlülükler[] kayıtları tetik taşımaz (yalnız kosullu[])
      const tam = degerlendir(KATALOG, { ...HICBIRI, kisisel_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme" });
      for (const r of tam.yukumlulukler) expect(r).not.toHaveProperty("tetik");
    });

    test("eksik_alan_ile_bilinmiyor_degeri_ayni_sonucu_verir", () => {
      const eksik = degerlendir(KATALOG, { kisisel_veri: true });
      const acik = degerlendir(KATALOG, {
        kisisel_veri: true,
        yurt_disi_aktarim: "bilinmiyor",
        aktarim_dayanagi: "bilinmiyor",
        kamu_kurumu_musterisi: "bilinmiyor",
        sektor: "bilinmiyor",
        odeme_alma: "bilinmiyor",
        elektronik_ticaret: "bilinmiyor",
      });
      // eksik alan ile açık "bilinmiyor" aynı çıktıyı verir (kapsam dışı yalnız BİLİNEN alanlardan hesaplanır, ikisinde de boş)
      expect(JSON.stringify(acik)).toBe(JSON.stringify(eksik));
    });

    test("bir_kural_kesin_yanlissa_bilinmeyen_alanlar_onu_koşullu_yapmaz", () => {
      const s = degerlendir(KATALOG, { kisisel_veri: false, aktarim_dayanagi: "bilinmiyor" });
      expect(kimlikler(s.kosullu)).not.toContain("kvkk.t.aktarim_bildirimi");
      expect(kimlikler(s.kosullu)).not.toContain("kvkk.t.veri_kosullu");
      expect(kimlikler(s.yukumlulukler)).toEqual([]);
    });

    test("tam_bilinen_profilde_kural_kosullu_degil_yukumluluktur", () => {
      const s = degerlendir(KATALOG, { ...HICBIRI, kisisel_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme" });
      expect(kimlikler(s.yukumlulukler)).toEqual(["kvkk.t.aktarim_bildirimi", "kvkk.t.veri_kosullu"]);
      expect(s.kosullu).toEqual([]);
    });
  });

  describe("motor: her_zaman tetiği (şema turu, Ş9)", () => {
    const HER_ZAMAN = kural({ kimlik: "kamu.t.her_zaman", alan: "kamu", tetik: { her_zaman: true } });

    test("her_profilde_yukumluluk: boş profil, bütün alanları bilinmiyor profil ve dolu profil; koşullu ya da netleştiren alan üretmez", () => {
      const hepsiBilinmiyor = Object.fromEntries(PROFIL_ALANLARI.map((a) => [a, "bilinmiyor"])) as ProjeProfili;
      for (const profil of [{}, hepsiBilinmiyor, HICBIRI, { ...HICBIRI, sektor: "bankacilik" }] as ProjeProfili[]) {
        const s = degerlendir(katalog(HER_ZAMAN), profil);
        expect(kimlikler(s.yukumlulukler)).toEqual(["kamu.t.her_zaman"]);
        expect(s.kosullu).toEqual([]);
      }
    });

    test("her_zaman_yanindaki_kurallari_degistirmez: koşullu kural koşullu kalır, her_zaman kuralı yükümlülük olur", () => {
      const s = degerlendir(katalog(HER_ZAMAN, LISANS), {});
      expect(kimlikler(s.yukumlulukler)).toEqual(["kamu.t.her_zaman"]);
      expect(s.kosullu.map((r) => ({ kimlik: r.kimlik, netlestiren: r.netlestiren_alanlar }))).toEqual([{ kimlik: "odeme.t.lisans", netlestiren: ["odeme_alma"] }]);
    });

    test("her_zaman_bir_profil_alanini_kapsamaz: dolu alan başka kuralda geçmedikçe kapsam dışı kalır (sessizce kapsanmış sayılmaz)", () => {
      expect(degerlendir(katalog(HER_ZAMAN), { sektor: "saas", kisisel_veri: true }).kapsam_disi).toEqual(["kisisel_veri", "sektor"]);
    });

    test("yeni_bool_alanlar_tetikte_calisir: bilinmiyor → koşullu (netleştiren alanla), false → tetiklenmez, true → yükümlülük", () => {
      for (const alan of ["odeme_hizmeti_sunma", "elektronik_para_ihraci", "banka_hizmet_saglayicisi", "kritik_altyapi", "siber_guvenlik_urun_hizmeti_sunma", "abonelik_modeli", "yurt_ici_aktarim"] as const) {
        const k = katalog(kural({ kimlik: `odeme.t.${alan}`, alan: "odeme", tetik: { [alan]: true } as Tetik }));
        const bilinmiyor = degerlendir(k, {});
        expect(bilinmiyor.yukumlulukler, alan).toEqual([]);
        expect(bilinmiyor.kosullu.map((r) => r.netlestiren_alanlar), alan).toEqual([[alan]]);
        expect(degerlendir(k, { [alan]: false }).kosullu, alan).toEqual([]);
        expect(kimlikler(degerlendir(k, { [alan]: false }).yukumlulukler), alan).toEqual([]);
        expect(kimlikler(degerlendir(k, { [alan]: true }).yukumlulukler), alan).toEqual([`odeme.t.${alan}`]);
      }
    });
  });

  describe("motor: veri yeri (Review Focus 2, 3)", () => {
    test("kapsanmayan_sektor_belirlenemedi: sağlık sektörünü kapsayan kural yok → asla serbest, konu kapsam dışı", () => {
      const s = degerlendir(KATALOG, HICBIRI, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [] });
      expect(s.veri_yeri?.deger).not.toBe("serbest");
      expect(s.kapsam_disi).toContain("veri_nerede_durabilir");
      expect(s.yukumlulukler).toEqual([]);
    });

    test("en_kisitlayici_veri_yeri_kazanir: serbest + yurt içi zorunlu → yurt içi zorunlu; iki kural da gerekçede", () => {
      const p: ProjeProfili = { ...HICBIRI, sektor: "saas", kamu_kurumu_musterisi: true };
      const s = degerlendir(KATALOG, p, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "yurt_ici_zorunlu", gerekce: ["e_ticaret.t.veri_serbest", "kamu.t.veri_yurt_ici"] });
      expect(s.ipucu).toBe("require_human_review");
      expect(s.kapsam_disi).not.toContain("veri_nerede_durabilir");
    });

    test("en_kisitlayici_veri_yeri_kazanir: serbest + koşullu → koşullu; üçü birden → yurt içi zorunlu", () => {
      const serbestKosullu: ProjeProfili = { ...HICBIRI, sektor: "saas", kisisel_veri: true, yurt_disi_aktarim: true };
      expect(degerlendir(KATALOG, serbestKosullu, { sorular: VERI }).veri_yeri).toEqual({
        deger: "kosullu",
        gerekce: ["e_ticaret.t.veri_serbest", "kvkk.t.veri_kosullu"],
      });
      const hepsi: ProjeProfili = { ...serbestKosullu, kamu_kurumu_musterisi: true };
      expect(degerlendir(KATALOG, hepsi, { sorular: VERI }).veri_yeri).toEqual({
        deger: "yurt_ici_zorunlu",
        gerekce: ["e_ticaret.t.veri_serbest", "kamu.t.veri_yurt_ici", "kvkk.t.veri_kosullu"],
      });
    });

    test("en_kisitlayici_veri_yeri_kazanir: katalog sırası sonucu değiştirmez", () => {
      const p: ProjeProfili = { ...HICBIRI, sektor: "saas", kisisel_veri: true, yurt_disi_aktarim: true, kamu_kurumu_musterisi: true };
      const ileri = degerlendir(katalog(SERBEST, KOSULLU_VERI, YURT_ICI), p, { sorular: VERI }).veri_yeri;
      const geri = degerlendir(katalog(YURT_ICI, KOSULLU_VERI, SERBEST), p, { sorular: VERI }).veri_yeri;
      expect(geri).toEqual(ileri);
      expect(ileri?.deger).toBe("yurt_ici_zorunlu");
    });

    test("sorulmadikca_veri_yeri_null_ve_konu_kapsam_disi_degil", () => {
      const s = degerlendir(KATALOG, HICBIRI);
      expect(s.veri_yeri).toBeNull();
      expect(s.kapsam_disi).not.toContain("veri_nerede_durabilir");
    });

    test("yalniz_bilinmiyor_veri_yeri_kurali: değer belirlenemedi, gerekçede listelenir, kosullu[]da durur, konu kapsam dışı değil", () => {
      // sektör sağlık (serbest yanlış), kamu bilinmiyor (yurt içi koşullu), kişisel veri bilinmiyor (koşullu veri yeri bilinmiyor)
      const s = degerlendir(KATALOG, { sektor: "saglik" }, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: ["kamu.t.veri_yurt_ici", "kvkk.t.veri_kosullu"] });
      expect(kimlikler(s.kosullu)).toEqual(expect.arrayContaining(["kamu.t.veri_yurt_ici", "kvkk.t.veri_kosullu"]));
      expect(s.kapsam_disi).not.toContain("veri_nerede_durabilir");
      expect(s.ipucu).toBe("proceed_with_caveat"); // bilinmiyor olan yurt içi kuralı tetiklenmiş sayılmaz
    });

    test("bekleyen_daha_kisitlayici_kural_varken_deger_verilmez: tetiklenen serbest + bekleyen yurt_ici_zorunlu → belirlenemedi, gerekçe ikisini de sayar", () => {
      // serbest tetiklenir (sektör saas); yurt içi kuralın tetiği bilinmiyor (kamu_kurumu_musterisi eksik); koşullu veri yeri kuralı kesin yanlış
      const s = degerlendir(KATALOG, { sektor: "saas", kisisel_veri: false }, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: ["e_ticaret.t.veri_serbest", "kamu.t.veri_yurt_ici"] });
      expect(s.veri_yeri?.deger).not.toBe("serbest");
      expect(kimlikler(s.kosullu)).toContain("kamu.t.veri_yurt_ici"); // bekleyen kural ajana kosullu[]da da görünür
      expect(kimlikler(s.yukumlulukler)).toContain("e_ticaret.t.veri_serbest");
      expect(s.ipucu).toBe("proceed_with_caveat"); // bekleyen yurt içi kuralı tetiklenmiş sayılmaz
      expect(s.kapsam_disi).not.toContain("veri_nerede_durabilir");
    });

    test("bekleyen_daha_kisitlayici_kural_varken_deger_verilmez: tetiklenen serbest + bekleyen koşullu → belirlenemedi", () => {
      // serbest tetiklenir; koşullu kuralın tetiği (yurt_disi_aktarim eksik) bilinmiyor; yurt içi kural kesin yanlış
      const s = degerlendir(KATALOG, { sektor: "saas", kisisel_veri: true, kamu_kurumu_musterisi: false }, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: ["e_ticaret.t.veri_serbest", "kvkk.t.veri_kosullu"] });
    });

    test("bekleyen_daha_kisitlayici_kural_varken_deger_verilmez: tetiklenen koşullu + bekleyen yurt_ici_zorunlu → belirlenemedi; bekleyenlerin hepsi gerekçede", () => {
      // koşullu tetiklenir; yurt içi (kamu eksik) ve serbest (sektör eksik) kuralların tetiği bilinmiyor
      const s = degerlendir(KATALOG, { kisisel_veri: true, yurt_disi_aktarim: true }, { sorular: VERI });
      expect(s.veri_yeri).toEqual({
        deger: "belirlenemedi",
        gerekce: ["e_ticaret.t.veri_serbest", "kamu.t.veri_yurt_ici", "kvkk.t.veri_kosullu"],
      });
    });

    test("bekleyen_daha_az_kisitlayici_kural_degeri_bozmaz: tetiklenen koşullu + bekleyen serbest → koşullu (gerekçede yalnız tetiklenen)", () => {
      // koşullu tetiklenir; serbest kuralın tetiği (sektör eksik) bilinmiyor; yurt içi kural kesin yanlış
      const s = degerlendir(KATALOG, { kisisel_veri: true, yurt_disi_aktarim: true, kamu_kurumu_musterisi: false }, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "kosullu", gerekce: ["kvkk.t.veri_kosullu"] });
      expect(kimlikler(s.kosullu)).toContain("e_ticaret.t.veri_serbest"); // bekleyen kural yine kosullu[]da
    });

    test("tetiklenen_yurt_ici_zorunlu_her_seyi_gecer: bekleyen kurallar ne olursa olsun yurt_ici_zorunlu", () => {
      // yurt içi tetiklenir; serbest (sektör eksik) ve koşullu (kisisel_veri eksik) kuralların tetiği bilinmiyor
      const s = degerlendir(KATALOG, { kamu_kurumu_musterisi: true }, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "yurt_ici_zorunlu", gerekce: ["kamu.t.veri_yurt_ici"] });
      expect(kimlikler(s.kosullu)).toEqual(expect.arrayContaining(["e_ticaret.t.veri_serbest", "kvkk.t.veri_kosullu"]));
      expect(s.ipucu).toBe("require_human_review");
    });

    test("esit_kisitlamadaki_bekleyen_kural_degeri_bozmaz; yalniz_kesin_daha_kisitlayici_olan_bozar", () => {
      const SERBEST_B = kural({ kimlik: "e_ticaret.t.veri_serbest_b", alan: "e_ticaret", tetik: { odeme_alma: true }, veri_yeri_etkisi: "serbest" });
      const KOSULLU_B = kural({ kimlik: "kvkk.t.veri_kosullu_b", tetik: { cocuk_kullanici: true }, veri_yeri_etkisi: "kosullu" });
      // serbest tetiklenir, öbür serbest kural bekliyor → serbest
      expect(degerlendir(katalog(SERBEST, SERBEST_B), { sektor: "saas" }, { sorular: VERI }).veri_yeri).toEqual({
        deger: "serbest",
        gerekce: ["e_ticaret.t.veri_serbest"],
      });
      // koşullu tetiklenir; koşullu (eşit) ve serbest (daha gevşek) kurallar bekliyor → koşullu
      const p: ProjeProfili = { kisisel_veri: true, yurt_disi_aktarim: true };
      expect(degerlendir(katalog(KOSULLU_VERI, KOSULLU_B, SERBEST_B), p, { sorular: VERI }).veri_yeri).toEqual({
        deger: "kosullu",
        gerekce: ["kvkk.t.veri_kosullu"],
      });
      // ... ama bekleyenler arasında yurt içi zorunlu da varsa → belirlenemedi
      expect(degerlendir(katalog(KOSULLU_VERI, KOSULLU_B, YURT_ICI), p, { sorular: VERI }).veri_yeri).toEqual({
        deger: "belirlenemedi",
        gerekce: ["kamu.t.veri_yurt_ici", "kvkk.t.veri_kosullu", "kvkk.t.veri_kosullu_b"], // tetiklenen + bekleyenlerin hepsi, kimliğe göre
      });
      // bekleyen yurt içi kuralı yoksa aynı katalog koşullu verir
      expect(degerlendir(katalog(KOSULLU_VERI, KOSULLU_B), p, { sorular: VERI }).veri_yeri).toEqual({
        deger: "kosullu",
        gerekce: ["kvkk.t.veri_kosullu"],
      });
    });

    test("belirsiz_veri_yeri_katalog_sirasindan_bagimsiz_ve_sorulmazsa_hesaplanmaz", () => {
      const p: ProjeProfili = { sektor: "saas", kisisel_veri: false };
      const ileri = degerlendir(KATALOG, p, { sorular: VERI });
      const geri = degerlendir({ ...KATALOG, kurallar: [...KATALOG.kurallar].reverse() }, p, { sorular: VERI });
      expect(JSON.stringify(geri)).toBe(JSON.stringify(ileri));
      expect(degerlendir(KATALOG, p).veri_yeri).toBeNull();
    });

    test("taslak_veri_yeri_kurali_degeri_yukseltmez_ama_daha_kisitlayiciysa_belirlenemedi_ve_insan_incelemesi_olur (R2 I-3): taslağın kimliği ve içeriği gösterilmez", () => {
      const s = degerlendir(KATALOG, { ...HICBIRI, log_tutma: true }, { sorular: VERI }); // taslak (yurt içi zorunlu) tetiği doğru
      // değer yurt_ici_zorunlu DEĞİL (taslak hüküm vermez), serbest DEĞİL; gerekçede taslak yok; yalnız işaret
      expect(s.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [], dogrulanmamis_kisit: true });
      expect(s.ipucu).toBe("require_human_review");
      expect(JSON.stringify(s)).not.toContain("taslak");
      // tetiği YANLIŞ taslak hiçbir şeyi değiştirmez
      const yanlis = degerlendir(KATALOG, { ...HICBIRI, log_tutma: false }, { sorular: VERI });
      expect(yanlis.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [] });
      expect(yanlis.ipucu).toBe("proceed_with_caveat");
      // tetiği BİLİNMEYEN taslak da değiştirmez (içerik sızdırmamak ve her profili belirlenemediye çekmemek için)
      const bilinmiyor = degerlendir(KATALOG, HICBIRI, { sorular: VERI });
      expect(bilinmiyor.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [] });
      expect(bilinmiyor.ipucu).toBe("proceed_with_caveat");
      // soru sorulmadıysa veri yeri hiç hesaplanmaz ve taslak ipucuyu etkilemez
      const sorusuz = degerlendir(KATALOG, { ...HICBIRI, log_tutma: true });
      expect(sorusuz.veri_yeri).toBeNull();
      expect(sorusuz.ipucu).toBe("proceed_with_caveat");
    });

    test("taslak_daha_kisitlayici_degilse_degeri_bozmaz: taslak 'serbest' ya da eşit/az kısıtlayıcı taslak; daha kısıtlayıcı taslak serbest/kosullu değeri belirlenemediye çevirir (R2 I-3)", () => {
      const taslakEtkisi = (etki: "serbest" | "kosullu" | "yurt_ici_zorunlu") =>
        kural({ kimlik: "kvkk.t.taslak_etki", durum: "taslak", tetik: { kisisel_veri: true }, dayanaklar: [taslakDayanagi], veri_yeri_etkisi: etki });
      const sade = (etki: "serbest" | "kosullu" | "yurt_ici_zorunlu", dogrulanmis: Kural[]): UyumDegerlendirmesi =>
        degerlendir(katalog(taslakEtkisi(etki), ...dogrulanmis), { kisisel_veri: true, yurt_disi_aktarim: true, sektor: "saas" }, { sorular: VERI });
      const kosulluDogrulanmis = kural({ kimlik: "kvkk.t.dogrulanmis_kosullu", tetik: { kisisel_veri: true }, veri_yeri_etkisi: "kosullu" });
      // doğrulanmış kosullu + taslak yurt_ici_zorunlu → belirlenemedi (taslak kimliği gerekçede YOK)
      expect(sade("yurt_ici_zorunlu", [kosulluDogrulanmis]).veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: ["kvkk.t.dogrulanmis_kosullu"], dogrulanmamis_kisit: true });
      // doğrulanmış kosullu + taslak kosullu (eşit) → değer korunur
      expect(sade("kosullu", [kosulluDogrulanmis]).veri_yeri).toEqual({ deger: "kosullu", gerekce: ["kvkk.t.dogrulanmis_kosullu"] });
      // doğrulanmış kosullu + taslak serbest (az kısıtlayıcı) → değer korunur
      expect(sade("serbest", [kosulluDogrulanmis]).veri_yeri).toEqual({ deger: "kosullu", gerekce: ["kvkk.t.dogrulanmis_kosullu"] });
      // hiçbir doğrulanmış kural yokken: yalnız taslak serbest kısıtlayıcı sayılmaz (belirlenemedi, işaretsiz); taslak kosullu/yurt_ici_zorunlu işaretlenir
      expect(sade("serbest", []).veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [] });
      expect(sade("kosullu", []).veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [], dogrulanmamis_kisit: true });
      // doğrulanmış yurt_ici_zorunlu + taslak yurt_ici_zorunlu (eşit) → değer korunur, işaret yok
      const yurtIci = kural({ kimlik: "kvkk.t.dogrulanmis_yurt_ici", tetik: { kisisel_veri: true }, veri_yeri_etkisi: "yurt_ici_zorunlu" });
      expect(sade("yurt_ici_zorunlu", [yurtIci]).veri_yeri).toEqual({ deger: "yurt_ici_zorunlu", gerekce: ["kvkk.t.dogrulanmis_yurt_ici"] });
    });

    test("bos_katalog: veri yeri belirlenemedi ve konu kapsam dışı", () => {
      const s = degerlendir(katalog(), {}, { sorular: VERI });
      expect(s.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [] });
      expect(s.kapsam_disi).toEqual(["veri_nerede_durabilir"]);
    });
  });

  describe("motor: taslak asla dönmez (U3)", () => {
    test("rastgele_profil_PROFIL_ALANLARI_nin_tamamini_uretir: alan listesi geride kalmaz (N-M5c)", () => {
      const r = rastgeleUretec(20261221);
      const gorulen = new Set<string>();
      for (let n = 0; n < 200; n++) for (const [alan, deger] of Object.entries(rastgeleTamProfil(r))) if (deger !== "bilinmiyor") gorulen.add(alan);
      // `log_tutma` bilerek hiç bilinen değer almaz (U3: koşullu taslağın tetiği)
      expect([...PROFIL_ALANLARI].filter((alan) => alan !== "log_tutma" && !gorulen.has(alan))).toEqual([]);
    });

    test("taslak_asla_donmez: 200 rastgele profil; tetiği her zaman doğru taslak kural hiçbir çıktıda yok", () => {
      const r = rastgeleUretec(20261221);
      for (let n = 0; n < 200; n++) {
        const p = rastgeleTamProfil(r);
        const dogruTetik = profilTetigi(p);
        // öncül: profil için tetik gerçekten doğru; koşullu taslağın tetiği bilinmiyor
        expect(tetikDegerlendir(dogruTetik, p).sonuc).toBe("dogru");
        expect(tetikDegerlendir({ log_tutma: true }, p).sonuc).toBe("bilinmiyor");

        const taslakDogru = kural({
          kimlik: "kvkk.t.taslak_her_zaman",
          durum: "taslak",
          tetik: dogruTetik,
          dayanaklar: [taslakDayanagi],
          veri_yeri_etkisi: "yurt_ici_zorunlu",
          lisans_gerektirir: true,
        });
        const taslakKosullu = kural({ kimlik: "kvkk.t.taslak_kosullu", durum: "taslak", tetik: { log_tutma: true }, dayanaklar: [taslakDayanagi], veri_yeri_etkisi: "kosullu" });
        const ikiz = kural({ kimlik: "kvkk.t.dogrulandi_ikiz", durum: "kaynak_dogrulandi", tetik: dogruTetik });

        const s = degerlendir(katalog(taslakDogru, taslakKosullu, ikiz), p, { sorular: VERI, alanlar: n % 2 === 0 ? undefined : ["kvkk"] });
        expect(kimlikler(s.yukumlulukler)).toEqual(["kvkk.t.dogrulandi_ikiz"]); // ikiz (taslak değil) döner, taslaklar dönmez
        expect(s.kosullu).toEqual([]);
        expect(JSON.stringify(s)).not.toContain("taslak");
        // R2 I-3: taslağın veri_yeri_etkisi DEĞER üretmez ve kimliği gerekçeye girmez; ama tetiği doğru ve daha kısıtlayıcıysa değer belirlenemedi + insan incelemesi (içeriksiz işaret)
        expect(s.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [], dogrulanmamis_kisit: true });
        expect(s.ipucu).toBe("require_human_review");
      }
    });

    test("yalniz_taslak_olan_katalog: hiçbir şey dönmez ve taslakta geçen alanlar kapsam dışıdır", () => {
      const s = degerlendir(katalog(TASLAK), { log_tutma: true, kisisel_veri: true });
      expect(s.yukumlulukler).toEqual([]);
      expect(s.kosullu).toEqual([]);
      expect(s.kapsam_disi).toEqual(["kisisel_veri", "log_tutma"]); // taslak "log_tutma"yı kapsıyor sayılmaz
      expect(s.ipucu).toBe("proceed_with_caveat");
    });

    test("tanınmayan_durum_donmez: yalnız bilinen üç durum döner (allowlist)", () => {
      const bozuk = { ...MESAFELI, kimlik: "e_ticaret.t.bozuk_durum", durum: "yok_boyle_durum" } as unknown as Kural;
      const s = degerlendir(katalog(bozuk, MESAFELI), { elektronik_ticaret: true });
      expect(kimlikler(s.yukumlulukler)).toEqual(["e_ticaret.t.mesafeli"]);
    });

    test("uc_donebilen_durumun_ucu_de_doner_ve_durum_yazar", () => {
      const k = katalog(
        kural({ kimlik: "kvkk.t.a", durum: "kaynak_dogrulandi", tetik: { kisisel_veri: true } }),
        kural({ kimlik: "kvkk.t.b", durum: "ajan_incelemeli", tetik: { kisisel_veri: true } }),
        kural({ kimlik: "kvkk.t.c", durum: "hukukcu_onayli", tetik: { kisisel_veri: true } }),
      );
      const s = degerlendir(k, { kisisel_veri: true });
      expect(s.yukumlulukler.map((r) => [r.kimlik, r.durum])).toEqual([
        ["kvkk.t.a", "kaynak_dogrulandi"],
        ["kvkk.t.b", "ajan_incelemeli"],
        ["kvkk.t.c", "hukukcu_onayli"],
      ]);
    });
  });

  describe("motor: belirlenimcilik (U2) ve saflık", () => {
    const P: ProjeProfili = {
      kisisel_veri: true,
      yurt_disi_aktarim: true,
      aktarim_dayanagi: "standart_sozlesme",
      sektor: "saas",
      kamu_kurumu_musterisi: true,
      odeme_alma: true,
      ozel_nitelikli_veri: false,
      log_tutma: "bilinmiyor",
    };
    const G: Partial<DegerlendirmeGirdisi> = { sorular: VERI };

    test("belirlenimcilik: aynı profil 100 kez → JSON.stringify birebir aynı", () => {
      const ilk = JSON.stringify(degerlendir(KATALOG, P, G));
      expect(JSON.parse(ilk).yukumlulukler.length).toBeGreaterThan(0); // boş çıktıyla geçmesin
      for (let i = 0; i < 100; i++) expect(JSON.stringify(degerlendir(KATALOG, P, G))).toBe(ilk);
    });

    test("belirlenimcilik: katalogdaki kural sırası ve profil anahtar sırası çıktıyı değiştirmez", () => {
      const ilk = JSON.stringify(degerlendir(KATALOG, P, G));
      const r = rastgeleUretec(7);
      for (let i = 0; i < 25; i++) {
        const karisik = [...KATALOG.kurallar].sort(() => r() - 0.5);
        const profil = Object.fromEntries([...Object.entries(P)].sort(() => r() - 0.5)) as ProjeProfili;
        expect(JSON.stringify(degerlendir({ ...KATALOG, kurallar: karisik }, profil, G))).toBe(ilk);
      }
      expect(JSON.stringify(degerlendir({ ...KATALOG, kurallar: [...KATALOG.kurallar].reverse() }, P, G))).toBe(ilk);
    });

    test("girdiler_degismez: dondurulmuş katalog ve profil ile çalışır", () => {
      const donuk = derinDondur(structuredClone(KATALOG));
      const donukProfil = derinDondur(structuredClone(P));
      const donukG = derinDondur({ sorular: [...VERI] as Soru[], alanlar: ["kvkk", "kamu", "e_ticaret"], simdi: new Date(BUGUN) });
      expect(JSON.stringify(uyumDegerlendir(donuk, donukProfil, donukG))).toBe(JSON.stringify(degerlendir(KATALOG, P, { sorular: VERI, alanlar: ["kvkk", "kamu", "e_ticaret"] })));
    });

    test("cikti_katalogla_bellek_paylasmaz: çıktıyı değiştirmek katalogu ve sonraki çağrıları etkilemez", () => {
      const once = JSON.stringify(degerlendir(KATALOG, P, G));
      const s = degerlendir(KATALOG, P, G);
      const kayit = s.yukumlulukler.find((r) => r.kimlik === "kvkk.t.aktarim_bildirimi")!;
      expect(kayit.parametreler).not.toBe(AKTARIM.parametreler);
      expect(kayit.dayanaklar[0]).not.toBe(AKTARIM.dayanaklar[0]);
      kayit.dayanaklar[0]!.alinti = "DEĞİŞTİRİLDİ";
      kayit.parametreler.push({ ad: "x", deger: 1, birim: null, olcum_baslangici: null });
      kayit.celiski_notu!.not = "DEĞİŞTİRİLDİ";
      const kosulluKayit = s.kosullu.find((r) => r.kimlik === "e_ticaret.t.mesafeli")!; // P'de elektronik_ticaret eksik → koşullu
      (kosulluKayit.tetik as { elektronik_ticaret: boolean }).elektronik_ticaret = false;
      s.uyarilar.push("x");
      s.kapsam_disi.push("x");
      expect(JSON.stringify(degerlendir(KATALOG, P, G))).toBe(once);
      expect(AKTARIM.dayanaklar[0]!.alinti).toBe("TEST ALINTISI");
      expect(AKTARIM.celiski_notu!.not).toBe("TEST notu");
      expect(MESAFELI.tetik).toEqual({ elektronik_ticaret: true });
    });

    test("kayit_ve_ust_duzey_anahtarlar_sabit_sozlesmedir: yükümlülük kaydına iç alanlar (tetik, ilgili, veri_yeri_etkisi) sızmaz", () => {
      const s = degerlendir(KATALOG, P, G);
      expect(Object.keys(s)).toEqual(["katalog_surumu", "yukumlulukler", "kosullu", "veri_yeri", "kapsam_disi", "uyarilar", "ipucu"]);
      expect(s.yukumlulukler.length).toBeGreaterThan(0);
      for (const r of s.yukumlulukler) expect(Object.keys(r)).toEqual(KAYIT_ANAHTARLARI);
      const kosullu = degerlendir(KATALOG, { kisisel_veri: true }, G).kosullu;
      expect(kosullu.length).toBeGreaterThan(0);
      for (const r of kosullu) expect(Object.keys(r)).toEqual([...KAYIT_ANAHTARLARI, "netlestiren_alanlar", "tetik"]); // tetik yalnız kosullu[]da
      expect(Object.keys(s.veri_yeri!)).toEqual(["deger", "gerekce"]);
    });

    test("istisnalar: kuralda yoksa [] ; varsa derin kopya olarak aynen geçer (kosullu kayıtta da); katalogla bellek paylaşmaz", () => {
      const istisna = { dayanak: { ...dayanak(), tertip: "5" }, ozet: "TEST istisna özeti" };
      const k = katalog(
        kural({ kimlik: "kvkk.t.a_istisnasiz", tetik: { kisisel_veri: true } }),
        kural({ kimlik: "kvkk.t.b_istisnali", tetik: { kisisel_veri: true }, istisnalar: [istisna] }),
        kural({ kimlik: "kvkk.t.c_kosullu", tetik: { odeme_alma: true }, istisnalar: [istisna] }),
        kural({ kimlik: "kvkk.t.d_taslak", durum: "taslak", dayanaklar: [taslakDayanagi], tetik: { kisisel_veri: true }, istisnalar: [{ dayanak: taslakDayanagi, ozet: "TASLAK" }] }),
      );
      const s = degerlendir(k, { kisisel_veri: true }, G);
      expect(kimlikler(s.yukumlulukler)).toEqual(["kvkk.t.a_istisnasiz", "kvkk.t.b_istisnali"]); // taslağın istisnası da dönmez
      expect(s.yukumlulukler[0]!.istisnalar).toEqual([]);
      expect(s.yukumlulukler[1]!.istisnalar).toEqual([istisna]);
      expect(s.kosullu[0]!.istisnalar).toEqual([istisna]);
      expect(Object.keys(s.yukumlulukler[1]!)).toEqual(KAYIT_ANAHTARLARI);
      expect(JSON.stringify(s)).not.toContain("TASLAK");
      // bellek paylaşımı yok: çıktıyı değiştirmek kataloğu değiştirmez
      s.yukumlulukler[1]!.istisnalar[0]!.ozet = "DEĞİŞTİ";
      s.yukumlulukler[1]!.istisnalar[0]!.dayanak.tertip = "9";
      expect(k.kurallar[1]!.istisnalar![0]!.ozet).toBe("TEST istisna özeti");
      expect(k.kurallar[1]!.istisnalar![0]!.dayanak.tertip).toBe("5");
      // atlanan istisnalar ile boş istisnalar aynı çıktıyı verir
      const bos = degerlendir(katalog(kural({ kimlik: "kvkk.t.a_istisnasiz", tetik: { kisisel_veri: true }, istisnalar: [] })), { kisisel_veri: true }, G);
      expect(bos.yukumlulukler[0]!.istisnalar).toEqual([]);
    });

    test("gunluge_yazmaz: profil değerleri hiçbir console çıktısına sızmaz", () => {
      const spyler = (["log", "info", "warn", "error", "debug"] as const).map((ad) => vi.spyOn(console, ad).mockImplementation(() => {}));
      try {
        degerlendir(KATALOG, P, G);
        degerlendir(KATALOG, {}, G);
        for (const spy of spyler) expect(spy).not.toHaveBeenCalled();
      } finally {
        for (const spy of spyler) spy.mockRestore();
      }
    });

    test("simdi_gecersizse_RangeError: bayatlık sessizce 'bayat değil' olmasın", () => {
      expect(() => uyumDegerlendir(KATALOG, P, { simdi: new Date("gecersiz") })).toThrow(RangeError);
      expect(() => uyumDegerlendir(KATALOG, P, {} as DegerlendirmeGirdisi)).toThrow(RangeError);
      expect(() => uyumDegerlendir(KATALOG, P, { simdi: BUGUN.getTime() as unknown as Date })).toThrow(RangeError);
    });

    test("bozuk_tetikli_kural_sessizce_atlanmaz: motor TypeError ile durur", () => {
      const bozuk = { ...MESAFELI, kimlik: "e_ticaret.t.bozuk", tetik: { tum: [] } } as unknown as Kural;
      expect(() => degerlendir(katalog(bozuk), { elektronik_ticaret: true })).toThrow(TypeError);
    });
  });

  describe("motor: bayatlık", () => {
    const TARIH = "2026-06-01";
    const BASIT = (tarihler: Array<string | null>) =>
      katalog(kural({ kimlik: "kvkk.t.bayat_deneme", tetik: { kisisel_veri: true }, dayanaklar: tarihler.map((t) => dayanak(t)) }));
    const P = { kisisel_veri: true } satisfies ProjeProfili;

    test("bayatlik_180_gun_siniri: dogrulama_tarihi + 180 gün → bayat değil; + 181 gün → bayat ve uyarı", () => {
      expect(DOGRULAMA_TAZELIK_GUN).toBe(180);
      const k = BASIT([TARIH]);

      const sinirda = degerlendir(k, P, { simdi: gunSonra(TARIH, 180) });
      expect(sinirda.yukumlulukler[0]!.bayat).toBe(false);
      expect(sinirda.uyarilar).toEqual([HUKUKI_GORUS_UYARISI]);

      const asildi = degerlendir(k, P, { simdi: gunSonra(TARIH, 181) });
      expect(asildi.yukumlulukler[0]!.bayat).toBe(true);
      expect(asildi.uyarilar).toEqual([HUKUKI_GORUS_UYARISI, bayatKuralUyarisi("kvkk.t.bayat_deneme")]);
      expect(asildi.uyarilar).toContain("bayat_kural:kvkk.t.bayat_deneme");
    });

    test("bayatlik_gun_sinirlari: UTC takvim günü esas; gün içindeki saat sonucu değiştirmez", () => {
      const k = BASIT([TARIH]);
      const bayatMi = (simdi: Date): boolean => degerlendir(k, P, { simdi }).yukumlulukler[0]!.bayat;
      expect(bayatMi(gunSonra(TARIH, 0))).toBe(false);
      expect(bayatMi(gunSonra(TARIH, 179))).toBe(false);
      expect(bayatMi(gunSonra(TARIH, 180, GUN_MS - 1))).toBe(false); // 180. günün son milisaniyesi
      expect(bayatMi(gunSonra(TARIH, 181))).toBe(true); // 181. gün 00:00:00.000Z
      expect(bayatMi(gunSonra(TARIH, 181, 12 * 3_600_000))).toBe(true);
      expect(bayatMi(gunSonra(TARIH, 400))).toBe(true);
      expect(bayatMi(gunSonra(TARIH, -10))).toBe(false); // doğrulama tarihi gelecekte: bayat değil
    });

    test("birden_cok_dayanak: en eski doğrulama belirler", () => {
      const k = BASIT(["2026-12-01", TARIH]);
      expect(degerlendir(k, P, { simdi: gunSonra(TARIH, 181) }).yukumlulukler[0]!.bayat).toBe(true);
      expect(degerlendir(BASIT(["2026-12-01", "2026-11-15"]), P, { simdi: gunSonra(TARIH, 181) }).yukumlulukler[0]!.bayat).toBe(false);
    });

    test("dogrulama_tarihi_yok_ya_da_cozulemiyor: bayat sayılır (tazelik iddia edilmez)", () => {
      expect(degerlendir(BASIT([null]), P).yukumlulukler[0]!.bayat).toBe(true);
      const bozukTarih = katalog({
        ...kural({ kimlik: "kvkk.t.bozuk_tarih", tetik: { kisisel_veri: true } }),
        dayanaklar: [{ ...dayanak(), dogrulama_tarihi: "dün" }],
      } as Kural);
      expect(degerlendir(bozukTarih, P).yukumlulukler[0]!.bayat).toBe(true);
    });

    test("imkansiz_dogrulama_tarihi_bayat_sayilir: ileri kaydırılıp taze görünmez (2026-02-30, 2026-04-31, 2026-13-01, 0050-01-01)", () => {
      // Her örnekte "simdi", Date.UTC'nin kaydırdığı tarihin 9 gün sonrası: kaydırma olsaydı kural taze görünürdü.
      const bozukTarihli = (tarih: string) =>
        katalog({
          ...kural({ kimlik: "kvkk.t.bayat_deneme", tetik: { kisisel_veri: true } }),
          dayanaklar: [{ ...dayanak(), dogrulama_tarihi: tarih }], // Kural.parse'ı atlar: şema bu değerlerin bir kısmını zaten reddeder
        } as Kural);
      const ORNEKLER: Array<[string, string]> = [
        ["2026-02-30", "2026-03-11"], // → 2026-03-02
        ["2026-04-31", "2026-05-10"], // → 2026-05-01
        ["2026-13-01", "2027-01-10"], // → 2027-01-01
        ["0050-01-01", "1950-01-10"], // → 1950-01-01
        ["2026-02-29", "2026-03-10"], // 2026 artık yıl değil → 2026-03-01
        ["2026-00-10", "2026-01-15"], // ay 0 → 2025-12-10
        ["2026-06-00", "2026-06-10"], // gün 0 → 2026-05-31
      ];
      for (const [tarih, simdi] of ORNEKLER) {
        const s = degerlendir(bozukTarihli(tarih), P, { simdi: new Date(`${simdi}T00:00:00Z`) });
        expect(s.yukumlulukler[0]!.bayat, `${tarih} bayat sayılmalı`).toBe(true);
        expect(s.uyarilar, tarih).toEqual([HUKUKI_GORUS_UYARISI, "bayat_kural:kvkk.t.bayat_deneme"]);
      }
      // kontrol: gerçek takvim günleri (artık gün dahil) kaydırılmaz ve taze kalır
      for (const [tarih, simdi] of [["2026-02-28", "2026-03-10"], ["2024-02-29", "2024-03-10"], ["2026-12-31", "2027-01-05"], ["1000-01-01", "1000-01-10"]] as const) {
        const s = degerlendir(bozukTarihli(tarih), P, { simdi: new Date(`${simdi}T00:00:00Z`) });
        expect(s.yukumlulukler[0]!.bayat, `${tarih} taze sayılmalı`).toBe(false);
        expect(s.uyarilar, tarih).toEqual([HUKUKI_GORUS_UYARISI]);
      }
      // gerçek günün 180/181 sınırı artık gün üzerinden de doğru: 2024-02-29 + 180 → 2024-08-27, +181 → 2024-08-28
      expect(degerlendir(bozukTarihli("2024-02-29"), P, { simdi: gunSonra("2024-02-29", 180) }).yukumlulukler[0]!.bayat).toBe(false);
      expect(degerlendir(bozukTarihli("2024-02-29"), P, { simdi: gunSonra("2024-02-29", 181) }).yukumlulukler[0]!.bayat).toBe(true);
    });

    test("bayat_uyarisi_yalniz_donen_kurallar_icin: yanlış çıkan bayat kural uyarı üretmez; koşullu bayat kural üretir; uyarılar sıralı", () => {
      const eski = (kimlik: string, tetik: Tetik) => kural({ kimlik, tetik, dayanaklar: [dayanak(TARIH)] });
      const k = katalog(
        eski("kvkk.t.z_bayat_dogru", { kisisel_veri: true }),
        eski("kvkk.t.a_bayat_dogru", { kisisel_veri: true }),
        eski("kvkk.t.m_bayat_kosullu", { odeme_alma: true }),
        eski("kvkk.t.n_bayat_yanlis", { kisisel_veri: false }),
        kural({ kimlik: "kvkk.t.taze", tetik: { kisisel_veri: true } }),
      );
      const s = degerlendir(k, P, { simdi: gunSonra(TARIH, 300) });
      expect(s.uyarilar).toEqual([
        HUKUKI_GORUS_UYARISI,
        "bayat_kural:kvkk.t.a_bayat_dogru",
        "bayat_kural:kvkk.t.m_bayat_kosullu",
        "bayat_kural:kvkk.t.z_bayat_dogru",
      ]);
      expect(s.kosullu[0]!.bayat).toBe(true);
      expect(s.yukumlulukler.find((r) => r.kimlik === "kvkk.t.taze")!.bayat).toBe(false); // 2026-12-20 doğrulaması, 2027-03-28'de 98 günlük
    });

    test("istisna_dayanagi_da_bayatligi_belirler: kuralın dayanakları taze olsa da eski doğrulamalı istisna kuralı bayat yapar", () => {
      const istisna = (tarih: string | null) => ({ dayanak: dayanak(tarih), ozet: "TEST istisna özeti" });
      const kuralIle = (...istisnalar: ReturnType<typeof istisna>[]) =>
        katalog(kural({ kimlik: "kvkk.t.istisnali", tetik: { kisisel_veri: true }, dayanaklar: [dayanak(TARIH)], istisnalar }));
      const bayatMi = (k: Katalog, gun: number): boolean => degerlendir(k, P, { simdi: gunSonra(TARIH, gun) }).yukumlulukler[0]!.bayat;
      expect(bayatMi(kuralIle(istisna(TARIH)), 180)).toBe(false);
      expect(bayatMi(kuralIle(istisna(TARIH)), 181)).toBe(true);
      // dayanaklar taze (2026-12-01), istisna eski (2026-06-01): bayat; istisna da taze olsa bayat değil
      const taze = (kim: string, ist: Array<ReturnType<typeof istisna>>) => katalog(kural({ kimlik: kim, tetik: { kisisel_veri: true }, dayanaklar: [dayanak("2026-12-01")], istisnalar: ist }));
      const simdi = new Date("2026-12-10T00:00:00Z");
      expect(degerlendir(taze("kvkk.t.a", [istisna(TARIH)]), P, { simdi }).yukumlulukler[0]!.bayat).toBe(true);
      expect(degerlendir(taze("kvkk.t.b", [istisna("2026-12-05")]), P, { simdi }).yukumlulukler[0]!.bayat).toBe(false);
      expect(degerlendir(taze("kvkk.t.c", [istisna("2026-12-05"), istisna(null)]), P, { simdi }).yukumlulukler[0]!.bayat).toBe(true); // doğrulama tarihi yok: bayat
      expect(degerlendir(taze("kvkk.t.d", []), P, { simdi }).yukumlulukler[0]!.bayat).toBe(false);
      expect(degerlendir(taze("kvkk.t.a", [istisna(TARIH)]), P, { simdi }).uyarilar).toEqual([HUKUKI_GORUS_UYARISI, "bayat_kural:kvkk.t.a"]);
    });

    test("taze_kural_icin_uyari_yok", () => {
      const s = degerlendir(KATALOG, { kisisel_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme" });
      expect(s.yukumlulukler.length).toBeGreaterThan(0);
      expect(s.yukumlulukler.every((r) => !r.bayat)).toBe(true);
      expect(s.uyarilar).toEqual([HUKUKI_GORUS_UYARISI]);
    });
  });

  describe("motor: ipucu", () => {
    test("ipucu_kurali: yurt içi zorunlu → require_human_review (sorular olmadan da)", () => {
      const s = degerlendir(KATALOG, { ...HICBIRI, kamu_kurumu_musterisi: true });
      expect(kimlikler(s.yukumlulukler)).toEqual(["kamu.t.veri_yurt_ici"]);
      expect(s.veri_yeri).toBeNull();
      expect(s.ipucu).toBe("require_human_review");
    });

    test("ipucu_kurali: lisans gerektiren kural tetiklendi → require_human_review", () => {
      const s = degerlendir(KATALOG, { ...HICBIRI, odeme_alma: true });
      expect(kimlikler(s.yukumlulukler)).toEqual(["odeme.t.lisans"]);
      expect(s.ipucu).toBe("require_human_review");
    });

    test("ipucu_kurali: diğer her durumda proceed_with_caveat", () => {
      expect(degerlendir(KATALOG, HICBIRI).ipucu).toBe("proceed_with_caveat"); // hiçbir şey tetiklenmedi
      expect(degerlendir(KATALOG, { ...HICBIRI, elektronik_ticaret: true }).ipucu).toBe("proceed_with_caveat"); // sıradan kural
      expect(degerlendir(KATALOG, { ...HICBIRI, sektor: "saas" }, { sorular: VERI }).ipucu).toBe("proceed_with_caveat"); // serbest
      expect(degerlendir(katalog(), {}).ipucu).toBe("proceed_with_caveat"); // boş katalog
      expect(degerlendir(KATALOG, { ...HICBIRI, kisisel_veri: true, yurt_disi_aktarim: true }, { sorular: VERI }).ipucu).toBe("proceed_with_caveat"); // koşullu
    });

    test("ipucu_kurali: yalnız tetiği bilinmiyor olan lisans/yurt içi kural insan incelemesi gerektirmez (tetiklenmedi)", () => {
      const s = degerlendir(KATALOG, {});
      expect(kimlikler(s.kosullu)).toEqual(expect.arrayContaining(["odeme.t.lisans", "kamu.t.veri_yurt_ici"]));
      expect(s.ipucu).toBe("proceed_with_caveat");
    });

    test("ipucu_kurali: süzgeç dışı kalan kuralın bayrakları yanıta girmediği için sayılmaz; ama yanıttaki veri yeri sayılır", () => {
      const p: ProjeProfili = { ...HICBIRI, kamu_kurumu_musterisi: true, odeme_alma: true };
      expect(degerlendir(KATALOG, p, { alanlar: ["kvkk"] }).ipucu).toBe("proceed_with_caveat");
      // veri yeri soruldu: yurt içi zorunlu sonuç yanıtta, dolayısıyla insan incelemesi
      const s = degerlendir(KATALOG, p, { alanlar: ["kvkk"], sorular: VERI });
      expect(s.veri_yeri?.deger).toBe("yurt_ici_zorunlu");
      expect(s.ipucu).toBe("require_human_review");
    });
  });

  describe("motor: uyarı", () => {
    test("hukuki_gorus_uyarisi_her_zaman: boş katalog, taslak-only, tam eşleşme, süzgeç, soru; hepsinde ilk uyarı", () => {
      const durumlar: UyumDegerlendirmesi[] = [
        degerlendir(katalog(), {}),
        degerlendir(katalog(TASLAK), { log_tutma: true }),
        degerlendir(KATALOG, HICBIRI),
        degerlendir(KATALOG, { ...HICBIRI, odeme_alma: true, kamu_kurumu_musterisi: true }, { sorular: VERI }),
        degerlendir(KATALOG, {}, { alanlar: ["kvkk"] }),
        degerlendir(KATALOG, {}, { alanlar: ["yok_boyle_alan"] }),
        degerlendir(KATALOG, { kisisel_veri: true }, { simdi: gunSonra(BUGUN_TARIHI, 1000) }),
      ];
      for (const s of durumlar) expect(s.uyarilar[0]).toBe("hukuki_gorus_degildir");
      expect(HUKUKI_GORUS_UYARISI).toBe("hukuki_gorus_degildir");
    });

    test("hic_kural_tetiklenmedi: boş yükümlülükler; 'uygundur' anlamına gelecek hiçbir değer yok", () => {
      const s = degerlendir(KATALOG, HICBIRI, { sorular: VERI });
      expect(s.yukumlulukler).toEqual([]);
      expect(s.kosullu).toEqual([]);
      expect(s.veri_yeri?.deger).toBe("belirlenemedi");
      expect(s.ipucu).toBe("proceed_with_caveat");
    });
  });

  describe("motor: alanlar süzgeci", () => {
    // kvkk (aktarim, kosullu_veri), e_ticaret (serbest, mesafeli), odeme (lisans), kamu (yurt_ici) kurallarının hepsi tetiklenir
    const HEPSI: ProjeProfili = {
      kisisel_veri: true,
      yurt_disi_aktarim: true,
      aktarim_dayanagi: "standart_sozlesme",
      kamu_kurumu_musterisi: true,
      sektor: "saas",
      odeme_alma: true,
      elektronik_ticaret: true,
    };

    test("alanlar_suzgeci: alanlar: ['kvkk'] → yalnız kvkk kuralları döner; kapsam_disi bu süzgece göre hesaplanır", () => {
      const suzulmemis = degerlendir(KATALOG, HEPSI);
      expect(kimlikler(suzulmemis.yukumlulukler)).toEqual([
        "e_ticaret.t.mesafeli",
        "e_ticaret.t.veri_serbest",
        "kamu.t.veri_yurt_ici",
        "kvkk.t.aktarim_bildirimi",
        "kvkk.t.veri_kosullu",
        "odeme.t.lisans",
      ]);
      expect(suzulmemis.kapsam_disi).toEqual([]); // her alan bir kuralın tetiğinde geçiyor

      const s = degerlendir(KATALOG, HEPSI, { alanlar: ["kvkk"] });
      expect(kimlikler(s.yukumlulukler)).toEqual(["kvkk.t.aktarim_bildirimi", "kvkk.t.veri_kosullu"]);
      expect(s.yukumlulukler.every((r) => r.alan === "kvkk")).toBe(true);
      // R2 I-2: kapsam_disi `alanlar` süzgecinden BAĞIMSIZDIR. kvkk kuralları yalnız kisisel_veri, yurt_disi_aktarim, aktarim_dayanagi'ni kapsar ama katalogun öbür alanlardaki kuralları da
      // (e_ticaret, kamu, odeme) profilin kalan alanlarını kapsar: bu alanlar "katalogda analiz yok" değildir, yalnız süzgeç görünümü daraltmıştır.
      expect(s.kapsam_disi).toEqual([]);
    });

    test("alanlar_suzgeci: koşullu liste de süzülür", () => {
      const s = degerlendir(KATALOG, {}, { alanlar: ["odeme"] });
      expect(kimlikler(s.kosullu)).toEqual(["odeme.t.lisans"]);
    });

    test("alanlar_suzgeci: birden çok alan; tekrar ve sıra önemsiz", () => {
      const a = degerlendir(KATALOG, HEPSI, { alanlar: ["odeme", "kamu"] });
      const b = degerlendir(KATALOG, HEPSI, { alanlar: ["kamu", "odeme", "kamu"] });
      expect(kimlikler(a.yukumlulukler)).toEqual(["kamu.t.veri_yurt_ici", "odeme.t.lisans"]);
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    });

    test("alanlar_suzgeci: boş liste süzgeç yok demektir; tanınmayan alan adı hiçbir kural getirmez", () => {
      expect(JSON.stringify(degerlendir(KATALOG, HEPSI, { alanlar: [] }))).toBe(JSON.stringify(degerlendir(KATALOG, HEPSI)));
      const s = degerlendir(KATALOG, HEPSI, { alanlar: ["yok_boyle_alan"] });
      expect(s.yukumlulukler).toEqual([]);
      expect(s.kosullu).toEqual([]);
      // süzgeçte hiç kural yok ama alanlar katalogun (süzgeçten bağımsız) kurallarının tetiklerinde geçer: kapsam dışı değildir (R2 I-2)
      expect(s.kapsam_disi).toEqual([]);
    });

    test("alanlar_suzgeci_veri_yerini_daraltmaz: süzgeç dışındaki yurt içi zorunlu kural yüzünden yanlışlıkla 'serbest' denmez", () => {
      const p: ProjeProfili = { ...HICBIRI, sektor: "saas", kamu_kurumu_musterisi: true };
      // yalnız e_ticaret süzgeci: serbest kural süzgeçte, yurt içi (kamu) kural süzgeç dışı
      const s = degerlendir(KATALOG, p, { alanlar: ["e_ticaret"], sorular: VERI });
      expect(kimlikler(s.yukumlulukler)).toEqual(["e_ticaret.t.veri_serbest"]); // yanıtın yükümlülükleri süzgeçte
      expect(s.veri_yeri).toEqual({ deger: "yurt_ici_zorunlu", gerekce: ["e_ticaret.t.veri_serbest", "kamu.t.veri_yurt_ici"] });
      // süzgeç veri yeri sorusunu da kapsam dışına itmez
      const hicVeriKurali = degerlendir(KATALOG, HICBIRI, { alanlar: ["odeme"], sorular: VERI });
      expect(hicVeriKurali.veri_yeri).toEqual({ deger: "belirlenemedi", gerekce: [] });
      expect(hicVeriKurali.kapsam_disi).toContain("veri_nerede_durabilir");
    });
  });

  describe("motor: kapsam dışı", () => {
    test("kapsam_disi: profilde dolu ama hiçbir tetikte geçmeyen alanlar; eksik ve 'bilinmiyor' alanlar listelenmez; sıralı", () => {
      const p: ProjeProfili = {
        kisisel_veri: true, // tetiklerde geçer
        cocuk_kullanici: true, // geçmez
        ozel_nitelikli_veri: false, // false bilinen değerdir → geçmez, listelenir
        log_tutma: "bilinmiyor", // taslakta geçer ama bilinmiyor: listelenmez
        ticari_ileti: [], // bilinen boş liste → dolu, geçmez, listelenir
        calisan_sayisi: 0, // 0 bilinen değerdir
        // sunucu_ulkeleri eksik: listelenmez
      };
      expect(degerlendir(KATALOG, p).kapsam_disi).toEqual(["calisan_sayisi", "cocuk_kullanici", "ozel_nitelikli_veri", "ticari_ileti"]);
    });

    test("kapsam_disi: yalnız taslak kuralda geçen alan kapsanmış sayılmaz; taslak olmayan kuralda geçen sayılır", () => {
      const k = katalog(
        kural({ kimlik: "kvkk.t.dogrulanmis", tetik: { kisisel_veri: true } }),
        kural({ kimlik: "kvkk.t.taslak_olan", durum: "taslak", tetik: { cocuk_kullanici: true }, dayanaklar: [taslakDayanagi] }),
      );
      expect(degerlendir(k, { kisisel_veri: true, cocuk_kullanici: true }).kapsam_disi).toEqual(["cocuk_kullanici"]);
    });

    test("kapsam_disi: tetik içinde derin ve herhangi/degil altında geçen alan kapsanır", () => {
      const k = katalog(kural({ kimlik: "kvkk.t.derin", tetik: { degil: { herhangi: [{ alan: "sunucu_ulkeleri", icinde: ["US"] }, { tum: [{ log_tutma: true }] }] } } }));
      expect(degerlendir(k, { sunucu_ulkeleri: ["TR"], log_tutma: false, cocuk_kullanici: false }).kapsam_disi).toEqual(["cocuk_kullanici"]);
    });

    test("kapsam_disi: yanıtlanamayan sorular listelenir; tekrarlı soru tekrarlanmaz; kuralı olan soru girmez", () => {
      const bilinmeyenSoru = "baska_bir_soru" as unknown as Soru;
      const s = degerlendir(KATALOG, HICBIRI, { sorular: [bilinmeyenSoru, "veri_nerede_durabilir", "veri_nerede_durabilir"] });
      expect(s.kapsam_disi).toEqual(["baska_bir_soru", "veri_nerede_durabilir"]); // HICBIRI'nde veri yeri kuralı yok
      const yanitli = degerlendir(KATALOG, { ...HICBIRI, kamu_kurumu_musterisi: true }, { sorular: VERI });
      expect(yanitli.kapsam_disi).not.toContain("veri_nerede_durabilir");
    });

    test("kapsam_disi: boş katalogda bütün dolu alanlar kapsam dışıdır (asla 'uygundur' denmez)", () => {
      const s = degerlendir(katalog(), { kisisel_veri: true, sektor: "saas" });
      expect(s.yukumlulukler).toEqual([]);
      expect(s.kapsam_disi).toEqual(["kisisel_veri", "sektor"]);
    });

    test("sorular_sozlugu: veri_nerede_durabilir motorda, ne_kadar_saklanir uyum/saklama.ts'te yanıtlanır", () => {
      expect([...SORULAR]).toEqual(["veri_nerede_durabilir", "ne_kadar_saklanir"]);
    });

    test("yeni_soru_kapsam_disina_dusmez: motor saklama sorusunu yanıtlamaz ama kapsam dışı da saymaz; değerlendirme değişmez", () => {
      for (const k of [KATALOG, katalog()]) {
        for (const p of [HICBIRI, { kisisel_veri: true }] as ProjeProfili[]) {
          expect(degerlendir(k, p, { sorular: ["ne_kadar_saklanir"] })).toEqual(degerlendir(k, p));
        }
      }
    });
  });

  describe("motor: son inceleme düzeltmeleri (R2 I-2, I-6)", () => {
    test("I-2 kapsam_disi alanlar süzgecinden bağımsız: süzgeç dışı alandaki kuralın kapsadığı alan kapsam dışı DEĞİLDİR; hiçbir kuralın kapsamadığı alan hâlâ kapsam dışıdır", () => {
      const k = katalog(
        kural({ kimlik: "kvkk.t.kv", tetik: { kisisel_veri: true } }),
        kural({ kimlik: "e_ticaret.t.et", alan: "e_ticaret", tetik: { elektronik_ticaret: true } }),
        kural({ kimlik: "internet.t.log", alan: "internet", tetik: { alan: "internet_hizmet_rolleri", icinde: ["yer_saglayici"] } }),
      );
      const p: ProjeProfili = { kisisel_veri: true, elektronik_ticaret: true, internet_hizmet_rolleri: ["yer_saglayici"], cocuk_kullanici: true };
      const suzgecli = degerlendir(k, p, { alanlar: ["kvkk"] });
      expect(kimlikler(suzgecli.yukumlulukler)).toEqual(["kvkk.t.kv"]); // görünüm daraldı
      expect(suzgecli.kapsam_disi).toEqual(["cocuk_kullanici"]); // elektronik_ticaret ve internet_hizmet_rolleri kapsam dışı DEĞİL
      // süzgeçsiz çağrıyla aynı kapsam dışı
      expect(suzgecli.kapsam_disi).toEqual(degerlendir(k, p).kapsam_disi);
      // süzgeç hiçbir kuralı seçmese de kapsam dışı aynı
      expect(degerlendir(k, p, { alanlar: ["saglik"] }).kapsam_disi).toEqual(["cocuk_kullanici"]);
      // taslak kuralda geçen alan hâlâ kapsanmış sayılmaz
      const taslakli = katalog(kural({ kimlik: "kvkk.t.kv2", tetik: { kisisel_veri: true } }), kural({ kimlik: "e_ticaret.t.taslak", alan: "e_ticaret", durum: "taslak", dayanaklar: [taslakDayanagi], tetik: { elektronik_ticaret: true } }));
      expect(degerlendir(taslakli, p, { alanlar: ["kvkk"] }).kapsam_disi).toEqual(["cocuk_kullanici", "elektronik_ticaret", "internet_hizmet_rolleri"]);
    });

    const CELISKILER: Array<[string, ProjeProfili, string]> = [
      ["kisisel_veri yok + özel nitelikli", { kisisel_veri: false, ozel_nitelikli_veri: true }, "profil_celiskisi:kisisel_veri+ozel_nitelikli_veri"],
      ["kisisel_veri yok + yurt içi aktarım", { kisisel_veri: false, yurt_ici_aktarim: true }, "profil_celiskisi:kisisel_veri+yurt_ici_aktarim"],
      ["kisisel_veri yok + işleme şartı", { kisisel_veri: false, isleme_sartlari: ["acik_riza"] }, "profil_celiskisi:kisisel_veri+isleme_sartlari"],
      ["yurt dışı aktarım yok + aktarım dayanağı", { yurt_disi_aktarim: false, aktarim_dayanagi: "standart_sozlesme" }, "profil_celiskisi:yurt_disi_aktarim+aktarim_dayanagi"],
      ["yurt dışı aktarım yok + Kurul izni", { yurt_disi_aktarim: false, aktarim_kurul_izni: true }, "profil_celiskisi:yurt_disi_aktarim+aktarim_kurul_izni"],
      ["yurt dışı aktarım yok + yurt dışı sunucu (kişisel veri bilinmiyor)", { yurt_disi_aktarim: false, sunucu_ulkeleri: ["US"] }, "profil_celiskisi:yurt_disi_aktarim+sunucu_ulkeleri"],
      ["yurt dışı aktarım yok + yurt dışı sunucu (kişisel veri var)", { kisisel_veri: true, yurt_disi_aktarim: false, sunucu_ulkeleri: ["US"] }, "profil_celiskisi:yurt_disi_aktarim+sunucu_ulkeleri"],
      ["yurt dışı aktarım yok + yurt dışı sunucu (kişisel veri 'bilinmiyor')", { kisisel_veri: "bilinmiyor", yurt_disi_aktarim: false, sunucu_ulkeleri: ["US", "TR"] }, "profil_celiskisi:yurt_disi_aktarim+sunucu_ulkeleri"],
      ["sektör bankacılık + banka hizmet sağlayıcısı", { sektor: "bankacilik", banka_hizmet_saglayicisi: true }, "profil_celiskisi:sektor+banka_hizmet_saglayicisi"],
      ["elektronik ticaret yok + aracılık (aracı, elektronik ticaret ortamını sağlayandır)", { elektronik_ticaret: false, aracilik_hizmeti: true }, "profil_celiskisi:elektronik_ticaret+aracilik_hizmeti"],
      ["işletme yok + elektronik ticaret", { isletme_turu: "yok", elektronik_ticaret: true }, "profil_celiskisi:isletme_turu+elektronik_ticaret"],
      ["işletme yok + aracılık", { isletme_turu: "yok", aracilik_hizmeti: true }, "profil_celiskisi:isletme_turu+aracilik_hizmeti"],
      ["işletme yok + tüketiciye satış", { isletme_turu: "yok", b2c_satis: true }, "profil_celiskisi:isletme_turu+b2c_satis"],
    ];

    // Son inceleme turu 2, N-M2: kesin olmayan çiftler çıkarıldı (yanlış pozitif); kalan yedi çift tanım gereği çelişkidir. Sekizinci çift (elektronik_ticaret + aracilik_hizmeti),
    // alan Kanundaki tanımını alınca kesinleşti: ortam sağlamak da çevrim içi ticari faaliyettir (6563 m.2/1-a, d).
    // Son üç çift: elektronik ticaret iktisadi ve ticari faaliyettir (6563 m.2/1-a); işletmesi olmadığını söyleyen proje satış yapıyorsa iki değerden biri yanlıştır.
    test("N-M2 yanlış pozitif YOK: kişisel veri yokken yurt dışı sunucu; ödeme hizmeti sunan ama kendi satışı olmayan; kendi mağazası olup aracılık yapmayan; kamu sektörü ama müşterisi kamu değil", () => {
      const yanlisPozitifler: Array<[string, ProjeProfili]> = [
        ["kişisel veri yok → aktarım da yoktur: yurt dışı sunucu çelişki değildir", { kisisel_veri: false, sunucu_ulkeleri: ["US"], yurt_disi_aktarim: false }],
        ["kişisel veri yok + yurt dışı sunucu + diğer açık değerler", { kisisel_veri: false, ozel_nitelikli_veri: false, yurt_disi_aktarim: false, sunucu_ulkeleri: ["US", "DE"] }],
        ["ödeme kuruluşu: kendi satışında ödeme almıyor ama ödeme hizmeti sunuyor (alanın tanımı yok)", { odeme_alma: false, odeme_hizmeti_sunma: true }],
        ["kendi mağazası: elektronik ticaret var, aracılık yok (çift tek yönlüdür)", { elektronik_ticaret: true, aracilik_hizmeti: false }],
        ["sektör kamu ama müşterisi kamu kurumu değil (kendi iç projesi olabilir)", { kamu_kurumu_musterisi: false, sektor: "kamu" }],
      ];
      for (const [ad, p] of yanlisPozitifler) {
        expect({ ad, uyarilar: profilCeliskileri(p) }, ad).toEqual({ ad, uyarilar: [] });
        expect(degerlendir(KATALOG, p).uyarilar.some((u) => u.startsWith("profil_celiskisi:")), ad).toBe(false);
      }
    });

    test("I-6 profil_celiskisi: açık çelişkiler uyarı verir (her çift ayrı ayrı)", () => {
      for (const [ad, profil, uyari] of CELISKILER) {
        expect({ ad, uyarilar: profilCeliskileri(profil) }, ad).toEqual({ ad, uyarilar: [uyari] });
        const s = degerlendir(KATALOG, profil);
        expect(s.uyarilar[0], ad).toBe(HUKUKI_GORUS_UYARISI);
        expect(s.uyarilar, ad).toContain(uyari);
      }
      expect(profilCeliskisiUyarisi("kisisel_veri", "ozel_nitelikli_veri")).toBe("profil_celiskisi:kisisel_veri+ozel_nitelikli_veri");
    });

    test("I-6 çelişki YOK: tutarlı, eksik, 'bilinmiyor' ve tek yönlü değerler uyarı vermez; yurt dışı değilse TR sunucu çelişki değildir", () => {
      const tutarli: ProjeProfili[] = [
        {},
        { kisisel_veri: false },
        { kisisel_veri: false, ozel_nitelikli_veri: false, yurt_disi_aktarim: false, aktarim_dayanagi: "bilinmiyor" },
        { kisisel_veri: "bilinmiyor", ozel_nitelikli_veri: true },
        { kisisel_veri: true, ozel_nitelikli_veri: true, yurt_ici_aktarim: true, isleme_sartlari: ["acik_riza"] },
        { yurt_disi_aktarim: false, sunucu_ulkeleri: ["TR"], aktarim_kurul_izni: false },
        { yurt_disi_aktarim: "bilinmiyor", sunucu_ulkeleri: ["US"], aktarim_dayanagi: "arizi" },
        { yurt_disi_aktarim: true, sunucu_ulkeleri: ["US"], aktarim_dayanagi: "arizi", aktarim_kurul_izni: true },
        { kisisel_veri: false, isleme_sartlari: [] }, // boş dizi: hiçbir şart (çelişki değil)
        { odeme_alma: true, odeme_hizmeti_sunma: true },
        { sektor: "bankacilik", banka_hizmet_saglayicisi: false },
        { sektor: "saas", banka_hizmet_saglayicisi: true }, // bankaya hizmet veren SaaS: doğru kullanım
        { kamu_kurumu_musterisi: true, sektor: "kamu" },
        { elektronik_ticaret: false, aracilik_hizmeti: false },
        { elektronik_ticaret: true, aracilik_hizmeti: true }, // pazaryeri
        { aracilik_hizmeti: true }, // elektronik_ticaret eksik
        { elektronik_ticaret: "bilinmiyor", aracilik_hizmeti: true },
        { isletme_turu: "yok" },
        { isletme_turu: "yok", elektronik_ticaret: false, aracilik_hizmeti: false, b2c_satis: false }, // gelir getirmeyen kişisel site
        { isletme_turu: "yok", elektronik_ticaret: "bilinmiyor", b2c_satis: "bilinmiyor" },
        { isletme_turu: "bilinmiyor", elektronik_ticaret: true, aracilik_hizmeti: true, b2c_satis: true },
        { isletme_turu: "esnaf_serbest_meslek", elektronik_ticaret: true, b2c_satis: true }, // evinde ürettiğini internetten satan
        { isletme_turu: "sirket", elektronik_ticaret: true, aracilik_hizmeti: true, b2c_satis: true },
      ];
      for (const p of tutarli) expect(profilCeliskileri(p), JSON.stringify(p)).toEqual([]);
    });

    test("I-6 yanıtı DEĞİŞTİRMEZ: çelişkili profilin kural hükümleri saf tetik değerlendirmesiyle aynı; uyarı sıralı ve tekrarsız; belirlenimci", () => {
      const p: ProjeProfili = { kisisel_veri: false, ozel_nitelikli_veri: true, yurt_disi_aktarim: false, aktarim_dayanagi: "standart_sozlesme", sektor: "bankacilik", banka_hizmet_saglayicisi: true };
      const s = degerlendir(KATALOG, p, { sorular: VERI });
      const beklenenUyarilar = [
        "profil_celiskisi:kisisel_veri+ozel_nitelikli_veri",
        "profil_celiskisi:sektor+banka_hizmet_saglayicisi",
        "profil_celiskisi:yurt_disi_aktarim+aktarim_dayanagi",
      ];
      expect(s.uyarilar.filter((u) => u.startsWith("profil_celiskisi:"))).toEqual(beklenenUyarilar);
      expect(s.uyarilar[0]).toBe(HUKUKI_GORUS_UYARISI);
      expect(new Set(s.uyarilar).size).toBe(s.uyarilar.length);
      // hüküm değişmedi: yükümlülük/koşullu kümesi kural kural tetikDegerlendir ile aynı (motor çelişkiyi çözmez)
      const dogrular = KATALOG.kurallar.filter((r) => r.durum !== "taslak" && tetikDegerlendir(r.tetik, p).sonuc === "dogru").map((r) => r.kimlik).sort();
      const bilinmeyenler = KATALOG.kurallar.filter((r) => r.durum !== "taslak" && tetikDegerlendir(r.tetik, p).sonuc === "bilinmiyor").map((r) => r.kimlik).sort();
      expect(kimlikler(s.yukumlulukler)).toEqual(dogrular);
      expect(kimlikler(s.kosullu)).toEqual(bilinmeyenler);
      expect(JSON.stringify(degerlendir(KATALOG, p, { sorular: VERI }))).toBe(JSON.stringify(s));
    });

    test("I-6 profil_celiskisi uyarısı bayat uyarılardan SONRA gelir ve gerçek katalogda çelişkili profil uyarı verir", () => {
      const eski = kural({ kimlik: "kvkk.t.eski", tetik: { kisisel_veri: false }, dayanaklar: [dayanak("2020-01-01")] });
      const s = degerlendir(katalog(eski), { kisisel_veri: false, ozel_nitelikli_veri: true });
      expect(s.uyarilar).toEqual([HUKUKI_GORUS_UYARISI, "bayat_kural:kvkk.t.eski", "profil_celiskisi:kisisel_veri+ozel_nitelikli_veri"]);
      const gercek = Katalog.parse(gercekKatalog);
      const g = degerlendir(gercek, { kisisel_veri: false, ozel_nitelikli_veri: true });
      expect(g.uyarilar).toContain("profil_celiskisi:kisisel_veri+ozel_nitelikli_veri");
    });
  });

  describe("motor: gerçek katalog", () => {
    test("gercek_katalog_motorla_uyumlu: şemadan geçer, her tetik motorca çözülür, taslak dönmez, çıktı belirlenimci", () => {
      const k = Katalog.parse(gercekKatalog);
      for (const r of k.kurallar) expect(() => tetikAlanlari(r.tetik), r.kimlik).not.toThrow();
      const taslaklar = new Set(k.kurallar.filter((r) => r.durum === "taslak").map((r) => r.kimlik));
      const profiller: ProjeProfili[] = [{}, { kisisel_veri: true }, { sektor: "saglik", kisisel_veri: true, yurt_disi_aktarim: true, sunucu_ulkeleri: ["US"] }];
      for (const p of profiller) {
        const s = degerlendir(k, p, { sorular: VERI });
        expect(s.katalog_surumu).toBe(k.katalog_surumu);
        expect(s.uyarilar[0]).toBe(HUKUKI_GORUS_UYARISI);
        for (const r of [...s.yukumlulukler, ...s.kosullu]) expect(taslaklar.has(r.kimlik), `${r.kimlik} taslak`).toBe(false);
        expect(JSON.stringify(degerlendir(k, p, { sorular: VERI }))).toBe(JSON.stringify(s));
      }
    });
  });
}
