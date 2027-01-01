// `kaynak_saglik` arşiv uyarıları: saf işlevler, düz Node. Canlı hâlin bütün zarfı `kaynak-saglik.workers.test.ts`tedir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { ZAMANLI_ISLER, type ZamanliIs } from "../../src/arsiv/is-izi";
import { KOTA_KALEMLERI } from "../../src/arsiv/kota";
import { OLU_ILETI_AZAMI, OLU_ILETILER_ADI } from "../../src/arsiv/olu-ileti-izi";
import { IS_DURUMU_ADLARI } from "../../src/arsiv/saglik";
import { durumUyarilari, DUSME_SOZU, kotaDoluNotu, kotaPayi, kotaYuzdeNotu, NOBET_DURUM_ADI, NOBET_ESKI_GUN, TAKIP_BASLANGIC, yuklemeSiniriNotu, type ArsivDurumu, type DurumSatiri, type Uyarilar } from "../../src/arsiv/saglik-uyarilari";
import { TAKIP_BASLANGIC_GUNU } from "../../src/arsiv/takip";
import { D1_YAZMA_TAVANI_AYLIK, KORPUS_YAZMA_TAVANI, KOTA_DONEM_GUNU } from "../../src/arsiv/tipler";
import { istanbulZamani } from "../../src/tipler";
import * as nobetModulu from "../../src/uyum/nobet";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SIMDI = new Date("2026-12-27T12:00:00.000Z");
const SAAT_MS = 3_600_000;
const once = (saat: number): string => istanbulZamani(SIMDI.getTime() - saat * SAAT_MS);
const TAZE: ArsivDurumu = { sicak_parca: 10, dlq: 0, yalnizFts: 0, kotaUyarilari: [] };
/** İşler aylardır koşuyor. */
const ESKI = "2026-10-01T03:30:00.000+03:00";
/** Her iş dün gece başarmış, tohum yüklü: uyarı ve not yok. */
const temelSatirlar = (): Record<string, unknown> => ({
  mevzuat_tohum: { durum: "tamam" },
  ...Object.fromEntries(Object.keys(ZAMANLI_ISLER).map((ad) => [`is:${ad}`, { ilk_kosu: ESKI, son_kosu: once(12), son_basari: once(12), sonuc: "tamam", hata_adi: null }])),
});
type Sonuc = Omit<Uyarilar, "bicimsiz"> & { bicimsiz?: string[] };
/** `bozuk`: JSON'u okunamayan satırlar. `bicimsiz` yalnız doluysa döner. */
const sor = (
  { takipSonGun = "2026-12-26", ...durum }: Partial<ArsivDurumu> & { takipSonGun?: string | null } = {},
  satirlar: Record<string, unknown> = {},
  { simdi = SIMDI, bozuk = [], okundu = true, guncelleme = once(1) }: { simdi?: Date; bozuk?: string[]; okundu?: boolean; guncelleme?: string } = {},
): Sonuc => {
  const hepsi = okundu ? { ...temelSatirlar(), "takip:son_gun": takipSonGun === null ? undefined : { gun: takipSonGun }, ...satirlar } : {};
  const harita = new Map(Object.entries(hepsi).flatMap(([ad, deger]) => (deger === undefined || bozuk.includes(ad) ? [] : [[ad, { deger, guncelleme } as DurumSatiri] as const])));
  const { bicimsiz, ...o } = durumUyarilari({ ...TAZE, ...durum }, { satirlar: harita, bozuk, okundu }, IS_DURUMU_ADLARI, simdi);
  return bicimsiz.length === 0 ? o : { ...o, bicimsiz };
};

test("duzgun_arsiv_uyari_ve_not_uretmez", () => {
  expect(sor()).toEqual({ uyarilar: [], notlar: [], ihtiyat: false });
});

describe("zamanlanmış işler", () => {
  const iz = (son_basari: string | null, hata_adi: string | null = null, ilk_kosu = ESKI) => ({ ilk_kosu, son_kosu: once(1), son_basari, sonuc: hata_adi === null ? "tamam" : "dustu", hata_adi });

  // Tek gecelik düşmede iki başarının arası 48 saattir: uyarı ancak iki gece üst üste düşünce çıkar.
  test("gunluk_is_50_saat_sonra_duser", () => {
    for (const ad of ["gece_vektor", "takip", "nobet", "sinir_gunu", "kanarya"]) {
      expect(sor({}, { [`is:${ad}`]: iz(once(49.9), "Error") }).uyarilar, ad).toEqual([]);
      expect(sor({}, { [`is:${ad}`]: iz(once(50.1), "Error") }).uyarilar, ad).toEqual([`arsiv_is_dustu:${ad}`]);
    }
    const o = sor({}, { "is:takip": iz(once(50.1), "takip_beklenmeyen_hata"), "is:kanarya": iz(once(100)) });
    expect(o.uyarilar).toEqual(["arsiv_is_dustu:takip", "arsiv_is_dustu:kanarya"]);
    expect(o.notlar).toEqual(["takip: son başarı 2026-12-25; son koşu düştü: takip_beklenmeyen_hata.", "kanarya: son başarı 2026-12-23."]);
  });

  // Günde 144 kez koşar: 36 saatlik sessizlik tek düşme olamaz.
  test("on_dakikalik_isin_esigi_36_saat_kalir", () => {
    expect(sor({}, { "is:vektor_doldurma": iz(once(35.9), "Error") })).toEqual({ uyarilar: [], notlar: [], ihtiyat: false });
    expect(sor({}, { "is:vektor_doldurma": iz(once(36.1), "Error") }).uyarilar).toEqual(["arsiv_is_dustu:vektor_doldurma"]);
    const ilk = (saat: number) => ({ "is:takip": iz(once(1), null, once(saat)), ...Object.fromEntries(["gece_vektor", "nobet", "sinir_gunu", "kanarya", "metin_turu", "doktrin", "openaire"].map((ad) => [`is:${ad}`, iz(once(1), null, once(1))])), "is:vektor_doldurma": undefined });
    expect(sor({}, ilk(35)).uyarilar).toEqual([]);
    expect(sor({}, ilk(37)).uyarilar).toEqual(["arsiv_is_dustu:vektor_doldurma"]); // izi hiç yazılmamış
  });

  // Düşme D1'de bilinir: 50 saat dolmadan uyarı yok ama not var. On dakikada bir koşan iş bir tur düşebilir, aylık iş ayın ilk günlerinde ertelenir: onlar not düşürmez.
  test("son_kosusu_dusen_gunluk_is_uyarisiz_nottur", () => {
    const hepsi = Object.fromEntries(Object.keys(ZAMANLI_ISLER).map((ad) => [`is:${ad}`, iz(once(ad === "vektor_doldurma" ? 35 : 49), "Error")]));
    const o = sor({}, hepsi);
    expect(o).toMatchObject({ uyarilar: [], ihtiyat: false });
    expect(o.notlar).toEqual(["gece_vektor", "takip", "nobet", "sinir_gunu", "kanarya"].map((ad) => `${ad}: son başarı 2026-12-25; son koşu düştü: Error.`));
  });

  // Ömür ilk koşudan sayılır: hiç bitmeyen iş sonsuza dek notta kalmaz.
  test("hic_basarmayan_isin_omru_ilk_kosudan_sayilir", () => {
    expect(sor({}, { "is:takip": iz(null, "Error", once(49)) }).uyarilar).toEqual([]);
    expect(sor({}, { "is:takip": iz(null, "Error", once(51)) }).uyarilar).toEqual(["arsiv_is_dustu:takip"]);
    expect(sor({}, { "is:doktrin": iz(null, "yetersiz", once(34 * 24)) })).toEqual({ uyarilar: [], notlar: [], ihtiyat: false }); // ayın ilk haftasında ertelenir
    expect(sor({}, { "is:doktrin": iz(null, "yetersiz", once(36 * 24)) })).toMatchObject({ uyarilar: ["arsiv_is_dustu:doktrin"], notlar: ["doktrin: son başarı yok; son koşu düştü: yetersiz."] });
  });

  // Gece turu ortasında kesilirse sonraki işlerin izi hiç yazılmaz: en eski iz 50 saati geçtiyse o işler de koşmuş olmalıydı.
  test("izsiz_gunluk_is_en_eski_ize_gore_degerlendirilir", () => {
    const izsiz = { "is:takip": undefined, "is:nobet": undefined, "is:openaire": undefined };
    const ilk = (saat: number) => Object.fromEntries(["gece_vektor", "vektor_doldurma", "sinir_gunu", "kanarya", "metin_turu", "doktrin"].map((ad) => [`is:${ad}`, iz(once(1), null, once(saat))]));
    expect(sor({}, { ...ilk(49), ...izsiz })).toEqual({ uyarilar: [], ihtiyat: false, notlar: ["Koştuğu bilinmeyen iş: takip, nobet, openaire."] });
    const o = sor({}, { ...ilk(49), "is:kanarya": iz(once(1), null, once(51)), ...izsiz });
    expect(o.uyarilar).toEqual(["arsiv_is_dustu:takip", "arsiv_is_dustu:nobet"]);
    expect(o.notlar).toEqual(["Hiç bitmeyen iş: takip, nobet.", "Koştuğu bilinmeyen iş: openaire."]); // aylık iş sırasını bekliyor olabilir
    const yeni = Object.fromEntries(Object.keys(ZAMANLI_ISLER).map((ad) => [`is:${ad}`, undefined]));
    expect(sor({}, yeni)).toMatchObject({ uyarilar: [], notlar: [`Koştuğu bilinmeyen iş: ${Object.keys(ZAMANLI_ISLER).join(", ")}.`] });
  });

  // Yayından sonraki ilk gün izi yoktur, öbür izler eskidir: yersiz uyarı verilmez. İzi yazılınca ömrü 51 saattir.
  test("yeni_eklenen_metin_turu_izsizken_dusmus_sayilmaz", () => {
    expect(sor({}, { "is:metin_turu": undefined })).toEqual({ uyarilar: [], ihtiyat: false, notlar: ["Koştuğu bilinmeyen iş: metin_turu."] });
    expect(sor({}, { "is:metin_turu": iz(null, "Error", once(50.9)) }).uyarilar).toEqual([]);
    expect(sor({}, { "is:metin_turu": iz(null, "Error", once(51.1)) }).uyarilar).toEqual(["arsiv_is_dustu:metin_turu"]);
  });

  test("ayari_yazilmamis_is_dusmus_sayilmaz_eksik_ayar_soylenir", () => {
    for (const son of [null, once(90 * 24)])
      expect(sor({}, { "is:doktrin": iz(son, "ayar:UA_ILETISIM") })).toEqual({ uyarilar: [], ihtiyat: false, notlar: ["doktrin koşmuyor: UA_ILETISIM eksik ya da geçersiz."] });
  });

  // Aynı arıza iki uyarı vermez: başka uyarının söylediği neden yalnız notta kalır.
  test("nedeni_baska_uyarida_soylenen_is_ayrica_uyarmaz", () => {
    const eski = (ad: string, neden: string) => ({ [`is:${ad}`]: iz(once(100), neden) });
    expect(sor({ dlq: 600 }, eski("vektor_doldurma", "basarisiz_birikti")).uyarilar).toEqual(["arsiv_olu_ileti:600"]);
    expect(sor({ dlq: 0 }, eski("vektor_doldurma", "basarisiz_birikti")).uyarilar).toEqual(["arsiv_is_dustu:vektor_doldurma"]);
    for (const [kalem, uyari] of [["gomme_parca_aylik", "kota_dolu:gomme_parca_aylik"], ["vektor_saklanan", "kota_yuzde_80:vektor_saklanan"]] as const) {
      const o = sor({ kotaUyarilari: [uyari] }, eski("vektor_doldurma", `kota:${kalem}`));
      expect(o.uyarilar).toEqual([]);
      expect(o.notlar).toEqual([`vektor_doldurma: son başarı 2026-12-23; son koşu düştü: kota:${kalem}.`]);
    }
    expect(sor({ kotaUyarilari: ["kota_dolu:r2_bayt"] }, eski("gece_vektor", "kota:gomme_parca_aylik")).uyarilar).toEqual(["arsiv_is_dustu:gece_vektor"]);
  });

  // Aynı kuyruğu gece işi de on dakikalık doldurma da ölçer: arıza kalıcıysa uyarıyı doldurma verir, gece işi ikinci kez uyarmaz.
  test("gecici_olcum_hatasi_uyarmaz_kalicisi_bir_kez_uyarir", () => {
    const gecici = { "is:gece_vektor": iz(once(60), "kuyruk_olculemedi") };
    expect(sor({}, gecici).uyarilar).toEqual([]);
    expect(sor({}, { "is:vektor_doldurma": iz(once(35), "kuyruk_olculemedi") }).uyarilar).toEqual([]);
    const kalici = sor({}, { ...gecici, "is:vektor_doldurma": iz(once(37), "kuyruk_olculemedi") });
    expect(kalici.uyarilar).toEqual(["arsiv_is_dustu:vektor_doldurma"]);
    expect(kalici.notlar).toHaveLength(2);
  });

  // Ölçü zaten bir günlük duruşu söyler: uyarı ayrıca iki gün beklemez. İki iş aynı kuyruğu ölçer, uyarı bir kez çıkar.
  test("ilerlemeyen_kuyruk_ilk_olcumde_uyarir_ve_acikca_soylenir", () => {
    const NOT = "Arşiv kuyruğu ilerlemiyor (2026-12-27 14:00 ölçümü): en eski iş bir günden uzun süredir bekliyor, okunan yeni belgeler arşive girmiyor.";
    for (const ad of ["gece_vektor", "vektor_doldurma"]) {
      const o = sor({}, { [`is:${ad}`]: iz(once(2), "kuyruk_ilerlemiyor") });
      expect(o.uyarilar, ad).toEqual([`arsiv_is_dustu:${ad}`]);
      expect(o.notlar.filter((n) => n === NOT), ad).toHaveLength(1);
    }
    const ikisi = sor({}, { "is:gece_vektor": iz(once(60), "kuyruk_ilerlemiyor"), "is:vektor_doldurma": iz(once(30), "kuyruk_ilerlemiyor") });
    expect(ikisi.uyarilar).toEqual(["arsiv_is_dustu:vektor_doldurma"]);
    expect(ikisi.notlar.filter((n) => n === NOT)).toHaveLength(1);
  });

  // Gece işinin ölçüsü ertesi geceye dek durur: kuyruk o arada düzelmiş olabilir, on dakikalık doldurma da vektör bekleyen yoksa kuyruğu ölçmez.
  test("ilerlemeyen_kuyrugun_notu_olcumun_saatini_yazar", () => {
    const olcum = (saat: number, zaman: unknown = once(saat)) => ({ ...iz(once(60), "kuyruk_ilerlemiyor"), son_kosu: zaman });
    const not = (satirlar: Record<string, unknown>) => sor({}, satirlar).notlar.filter((n) => n.startsWith("Arşiv kuyruğu"));
    const NOT = (olcumu: string) => [`Arşiv kuyruğu ilerlemiyor${olcumu}: en eski iş bir günden uzun süredir bekliyor, okunan yeni belgeler arşive girmiyor.`];
    expect(not({ "is:gece_vektor": olcum(11.5) })).toEqual(NOT(" (2026-12-27 03:30 ölçümü)"));
    // ikisi de ölçtüyse yenisi
    expect(not({ "is:gece_vektor": olcum(11.5), "is:vektor_doldurma": olcum(0.5) })).toEqual(NOT(" (2026-12-27 14:30 ölçümü)"));
    for (const bozuk of [null, "dün"]) expect(not({ "is:gece_vektor": olcum(0, bozuk) }), String(bozuk)).toEqual(NOT(""));
  });

  test("aylik_is_35_gun_sonra_duser", () => {
    expect(sor({}, { "is:doktrin": iz(once(34 * 24), "yetersiz") }).uyarilar).toEqual([]);
    expect(sor({}, { "is:doktrin": iz(once(36 * 24), "yetersiz") }).uyarilar).toEqual(["arsiv_is_dustu:doktrin"]);
  });
});

describe("gece takibi", () => {
  test("uc_gune_kadar_uyari_yok_dorduncu_gun_var", () => {
    expect(sor({ takipSonGun: "2026-12-24" })).toMatchObject({ uyarilar: [], notlar: [] });
    const o = sor({ takipSonGun: "2026-12-23" });
    expect(o.uyarilar).toEqual(["takip_geride:2026-12-23"]);
    expect(o.notlar).toEqual(["Gece takibi 4 gün geride: 2026-12-23 sonrası için resmi_gazete_ara kullanın."]);
  });

  // Canlı, 28 Aralık 2026: takip her gece birkaç gün okuyup birikmişi kapatıyordu, «8 gün geride» sözü «durmuş» diye okundu.
  describe("geride kalan takibin son koşusu", () => {
    const AN = new Date("2026-12-28T00:00:00.000Z");
    const not = (ozet: unknown, simdi = AN, takipSonGun: string | null = "2026-12-20") =>
      sor({ takipSonGun }, { "takip:son_ozet": ozet }, { simdi }).notlar.find((n) => n.startsWith("Gece takibi "));
    const kosu = (gun_ilk: string | null, gun_son: string | null, zaman = "2026-12-27T00:30:05.430Z") => ({ zaman, gun_ilk, gun_son });
    const SONU = ": 2026-12-20 sonrası için resmi_gazete_ara kullanın.";

    test("ilerleyen_takip_durmadi_der_hizini_ve_kac_gecede_yetisecegini_yazar", () => {
      // 27 Aralık gecesi hedef 26 Aralık'tı: 6 gün kaldı. Her gece bir gün de eklenir: 5 gün okuyan gece açığı 4 kapatır.
      expect(not(kosu("2026-12-16", "2026-12-20"))).toBe(`Gece takibi 8 gün geride ama durmadı (son koşu 2026-12-27, 5 gün ilerledi; bu hızla yaklaşık 2 gecede yetişir)${SONU}`);
      expect(not(kosu("2026-12-19", "2026-12-20"))).toContain("2 gün ilerledi; bu hızla yaklaşık 6 gecede yetişir)");
      expect(not(kosu("2026-12-10", "2026-12-20"))).toContain("yaklaşık 1 gecede");
    });

    test("gun_istanbul_gunudur", () => expect(not(kosu("2026-12-16", "2026-12-20", "2026-12-27T22:30:00.000Z"))).toContain("son koşu 2026-12-28,"));

    // Hedef de her gece bir gün ilerler: gecede bir gün okuyan takip yeni günü karşılar, açığı kapatmaz.
    test("gecede_bir_gun_ilerleyen_takipte_acigin_kapanmadigi_yazar", () => {
      expect(not(kosu("2026-12-20", "2026-12-20"))).toBe(`Gece takibi 8 gün geride ama durmadı (son koşu 2026-12-27, 1 gün ilerledi; bu hızla açık kapanmıyor)${SONU}`);
      expect(not(kosu("2026-12-19", "2026-12-20"))).not.toContain("kapanmıyor");
    });

    // İnceleme, 28 Aralık 2026: özet yazamadan düşen gecede dünkü özetle «ama durmadı», altında «son koşu düştü» yazıyordu.
    test("son_kosu_dustuyse_durmadi_denmez", () => {
      const OZET = kosu("2026-12-16", "2026-12-20");
      const dusen = (son_kosu: unknown, ozet: unknown = OZET, takipSonGun: string | null = "2026-12-20") =>
        sor({ takipSonGun }, { "takip:son_ozet": ozet, "is:takip": { ilk_kosu: ESKI, son_kosu, son_basari: "2026-12-27T03:31:00.000+03:00", sonuc: "dustu", hata_adi: "TypeError" } }, { simdi: new Date("2026-12-28T06:00:00.000Z") }).notlar;
      const DUSTU = `Gece takibi 8 gün geride (son koşu 2026-12-28 düştü)${SONU}`;
      expect(dusen("2026-12-28T03:31:00.000+03:00")).toEqual([DUSTU, "takip: son başarı 2026-12-27; son koşu düştü: TypeError."]);
      // Yarıda düşen koşu özetini yazar, birkaç gün de okumuş olabilir: yine «durmadı» denmez.
      expect(dusen("2026-12-28T03:31:00.000+03:00", kosu("2026-12-16", "2026-12-20", "2026-12-28T00:30:05.430Z"))[0]).toBe(DUSTU);
      expect(dusen("2026-12-28T03:31:00.000+03:00", undefined)[0]).toBe(DUSTU);
      expect(dusen("dün")[0]).toBe(`Gece takibi 8 gün geride (son koşu düştü)${SONU}`);
      expect(dusen("2026-12-28T03:31:00.000+03:00", OZET, null)[0]).toBe("Gece takibi hiç gün okuyamadı (son koşu 2026-12-28 düştü): 2026-12-01 sonrası için resmi_gazete_ara kullanın.");
      // Düşen iz özetten eskiyse özet daha yeni bir koşunundur (o koşunun izi yazılamamış).
      expect(dusen("2026-12-26T03:31:00.000+03:00")[0]).toContain("ama durmadı (son koşu 2026-12-27, 5 gün ilerledi");
    });

    test("eski_ya_da_gun_okuyamayan_kosu_ilerlemiyor_denir", () => {
      expect(not(kosu(null, null))).toBe(`Gece takibi 8 gün geride (son koşu 2026-12-27, ilerlemiyor)${SONU}`);
      const otuzAlti = (ek: number) => new Date(Date.parse("2026-12-27T00:30:05.430Z") + 36 * SAAT_MS + ek);
      expect(not(kosu("2026-12-16", "2026-12-20"), otuzAlti(0))).toContain("ama durmadı");
      expect(not(kosu("2026-12-16", "2026-12-20"), otuzAlti(1))).toBe(`Gece takibi 8 gün geride (son koşu 2026-12-27, ilerlemiyor)${SONU}`);
      expect(not(kosu(null, null), AN, null)).toBe("Gece takibi hiç gün okuyamadı (son koşu 2026-12-27, ilerlemiyor): 2026-12-01 sonrası için resmi_gazete_ara kullanın.");
    });

    test("ozet_okunamiyorsa_surdugu_de_durdugu_da_soylenmez", () => {
      const yalin = `Gece takibi 8 gün geride${SONU}`;
      for (const ozet of [undefined, {}, kosu("2026-12-16", "2026-12-20", "dün"), { ...kosu("20261216", "2026-12-20") }, { zaman: "2026-12-27T00:30:05.430Z" }, kosu("2026-12-20", "2026-12-16")]) expect(not(ozet), JSON.stringify(ozet)).toBe(yalin);
    });

    test("yetismis_takipte_son_kosu_yazilmaz", () => expect(sor({ takipSonGun: "2026-12-26" }, { "takip:son_ozet": kosu(null, null) })).toEqual({ uyarilar: [], notlar: [], ihtiyat: false }));
  });

  test("takip_daha_kosmadiysa_sessiz_kalir", () => {
    const yeni = Object.fromEntries(Object.keys(ZAMANLI_ISLER).map((ad) => [`is:${ad}`, undefined]));
    expect(sor({ takipSonGun: null }, yeni).uyarilar).toEqual([]);
  });

  // Gazete ilk geceden beri açılmıyorsa `takip:son_gun` hiç yazılmaz, iz ise «tamam»dır.
  test("takip_kostu_ama_hic_gun_okuyamadiysa_geridedir", () => {
    const o = sor({ takipSonGun: null });
    expect(o.uyarilar).toEqual(["takip_geride:2026-12-01"]);
    expect(o.notlar).toEqual(["Gece takibi hiç gün okuyamadı: 2026-12-01 sonrası için resmi_gazete_ara kullanın."]);
    expect(TAKIP_BASLANGIC).toBe(TAKIP_BASLANGIC_GUNU);
    // Satır var ama okunamıyorsa «hiç okuyamadı» denmez: bilinmiyor.
    for (const s of [sor({}, {}, { bozuk: ["takip:son_gun"] }), sor({}, { "takip:son_gun": { gun: "20270101" } })]) {
      expect(s).toMatchObject({ uyarilar: [], notlar: [], ihtiyat: true });
    }
  });

  // `takip.ts` okuyamadığı günü listeye alıp ilerler: `son_gun` taze görünür, eksik gün yalnız listededir.
  test("okunamayan_gun_ve_mukerrer_son_gun_taze_olsa_da_geridedir", () => {
    const o = sor({}, { "takip:hatalar": { gunler_okunamadi: [{ gun: "2026-12-22", sayi: 2 }, { gun: "2026-12-21" }, { gun: "bozuk" }] } });
    expect(o.uyarilar).toEqual(["takip_geride:2026-12-21"]);
    expect(o).toMatchObject({ ihtiyat: true, bicimsiz: ["takip:hatalar"] }); // hangi günün eksik olduğu okunamıyor
    expect(o.notlar).toEqual(["Gece takibinde 2 okunmamış sayı (2026-12-21, 2026-12-22 (2. mükerrer))."]);

    const ikisi = sor({ takipSonGun: "2026-12-20" }, { "takip:hatalar": { gunler_okunamadi: [{ gun: "2026-12-18" }] } });
    expect(ikisi.uyarilar).toEqual(["takip_geride:2026-12-18"]); // tek uyarı, en eski gün
    expect(ikisi.notlar).toHaveLength(2);
    expect(sor({}, { "takip:hatalar": { gunler_okunamadi: [] } })).toMatchObject({ uyarilar: [], notlar: [] });
  });

  test("okunmamis_gun_listesi_kisalir", () => {
    const gunler_okunamadi = Array.from({ length: 7 }, (_, i) => ({ gun: `2026-12-1${i}` }));
    expect(sor({}, { "takip:hatalar": { gunler_okunamadi } }).notlar).toEqual(["Gece takibinde 7 okunmamış sayı (2026-12-10, 2026-12-11, 2026-12-12, 2026-12-13, 2026-12-14)."]);
  });

  // Kısmen okunan sayının tanınan kalemleri işlenmiştir ve tanınmayan bağlantı her gün çıkabilir: ayrı sayılır, «geride» denmez.
  test("kismen_okunan_sayi_hic_okunmayandan_ayri_sayilir_ve_geride_demez", () => {
    const kismi = (gun: string, ek = {}) => ({ gun, eksik: 2, bilinen: [`rg:${gun}-1`, "M1"], okuma: { n: 1, gece: "2026-12-26" }, ...ek });
    const o = sor({}, { "takip:hatalar": { gunler_okunamadi: [kismi("2026-12-23", { sayi: 1 }), { gun: "2026-12-22" }, kismi("2026-12-19")] } });
    expect(o.uyarilar).toEqual(["takip_geride:2026-12-22"]); // en eski gün 19 Aralık ama o okundu
    expect(o.notlar).toEqual(["Gece takibinde 1 okunmamış sayı (2026-12-22), 2 eksik okunan sayı (2026-12-19, 2026-12-23 (1. mükerrer))."]);

    const yalniz = sor({}, { "takip:hatalar": { gunler_okunamadi: [kismi("2026-12-19")] } });
    expect(yalniz).toEqual({ uyarilar: [], ihtiyat: false, notlar: ["Gece takibinde 1 eksik okunan sayı (2026-12-19)."] });
  });

  test("ozetlenen_eksikler_ve_yanit_vermeyen_sayfalar_nottadir", () => {
    const o = sor({}, { "takip:hatalar": {
      eksik_ozet: { sayfa: 12, ilk: "2026-12-01", son: "2026-12-14" },
      sayac: { "kaynak:2026-12-18": { n: 2, gece: "2026-12-26" }, "kaynak:rg:20261220-4": { n: 6, gece: "2026-12-25" }, "gun:2026-12-21": { n: 9, gece: "2026-12-26" }, "rg:20261219-3": 1 },
    } });
    expect(o).toEqual({ uyarilar: [], ihtiyat: false, notlar: ["Gece takibinde 12 izlenmeyen eksik sayı (2026-12-01, 2026-12-14), 2 yanıt vermeyen sayfa (en çok 6 gece)."] });
    // Alanları taşımayan ya da bozuk kayıt.
    for (const h of [{ gunler_okunamadi: [], sayac: {} }, { sayac: { "rg:20261219-3": 1 } }, { eksik_ozet: null, sayac: "x" }, { eksik_ozet: {} }]) expect(sor({}, { "takip:hatalar": h }).notlar, JSON.stringify(h)).toEqual([]);
  });

  // İki liste de kalıcıdır: takip bunları yeniden denemez. Yalnız sayı, uyarı yok.
  test("gecilen_mukerrer_ve_islenmeyen_degisiklik_sayisi_yalniz_nottur", () => {
    const mukerrer_yok = [{ gun: "2026-12-16", sayi: 1 }, { gun: "2026-12-17", sayi: 2 }];
    const islenmeyen = [{ id: "rg:20261218-4", gun: "2026-12-18", no: "6098", sha: "a" }];
    const notlar = (hatalar: Record<string, unknown>) => {
      const o = sor({}, { "takip:hatalar": hatalar });
      expect(o.uyarilar).toEqual([]);
      return o.notlar;
    };
    expect(notlar({ mukerrer_yok, islenmeyen })).toEqual(["Gece takibinde 2 bırakılan mükerrer, 1 işlenmemiş değişiklik."]);
    expect(notlar({ mukerrer_yok, islenmeyen: [] })).toEqual(["Gece takibinde 2 bırakılan mükerrer."]);
    expect(notlar({ islenmeyen })).toEqual(["Gece takibinde 1 işlenmemiş değişiklik."]);
    const bakilamayan = [{ id: "rg:20261210-1", gun: "2026-12-10", no: "20237", g: "yonetmelik" }];
    expect(notlar({ islenmeyen, bakilamayan })).toEqual(["Gece takibinde 1 işlenmemiş değişiklik, 1 güncel metnine bakılamayan yönetmelik/tebliğ değişikliği (işlenmiş olabilir)."]);
    expect(notlar({ islenmeyen, metin_birakilan: ["rg:20261218-4", "rg:20261218-5"] })).toEqual(["Gece takibinde 1 işlenmemiş değişiklik, 2 metni okunmadan bırakılan kanun ya da kararname."]);
    const anlasilamayan = [{ id: "rg:20261101-1", gun: "2026-11-01", no: "1", sha: "a", g: "cbk", degistiren: "191" }];
    expect(notlar({ islenmeyen, anlasilamayan })).toEqual(["Gece takibinde 1 işlenmemiş değişiklik, 1 metne işlenip işlenmediği anlaşılamayan kararname değişikliği."]);
    for (const bos of [{}, { mukerrer_yok: [], islenmeyen: [] }, { mukerrer_yok: "x", islenmeyen: 3, metin_birakilan: "x" }]) expect(notlar(bos)).toEqual([]); // alan yoksa sıfır
  });
});

describe("yükleme", () => {
  test("kota_beklemesi_ve_suren_yukleme_durmus_sayilmaz", () => {
    for (const durum of [
      { durum: "beklemede:kota", devam: "2027-01-18T00:00:00.000Z" },
      { durum: "beklemede:kota", devam: "2026-12-26T12:00:01.000Z" }, // günü geçti ama bir gün dolmadı
      { durum: "calisiyor" }, { durum: "tamam" }, { durum: "tamam_uyarili", devam: "2026-11-18T00:00:00.000Z" },
    ]) expect(sor({}, { korpus_ice_aktarma: durum }), JSON.stringify(durum)).toEqual({ uyarilar: [], notlar: [], ihtiyat: false });
    for (const durum of [{ durum: 5 }, {}, { durum: "beklemede:kota" }, { durum: "beklemede:kota", devam: "yakında" }]) {
      expect(sor({}, { korpus_ice_aktarma: durum }), JSON.stringify(durum)).toEqual({ uyarilar: [], notlar: [], ihtiyat: true, bicimsiz: ["korpus_ice_aktarma"] }); // sürüp sürmediği bilinmiyor
    }
  });

  // Satır her grupta yenilenir. D1 kesilirse `durdu` da yazılamaz, satır `calisiyor` kalır.
  test("bir_gundur_ilerlemeyen_yukleme_durmustur", () => {
    const calisan = { korpus_ice_aktarma: { durum: "calisiyor", grup: 9, toplam_grup: 200 } };
    expect(sor({}, calisan, { guncelleme: once(23.9) }).uyarilar).toEqual([]);
    for (const guncelleme of [once(24.1), "", "dün"]) {
      expect(sor({}, calisan, { guncelleme }), guncelleme).toEqual({ uyarilar: ["arsiv_yukleme_durdu"], ihtiyat: false, notlar: ["Karar yüklemesi ilerlemiyor (calisiyor): yeniden başlatın."] });
    }
  });

  test("duran_ya_da_gunu_gecen_yukleme_uyarir", () => {
    const durdu = sor({}, { korpus_ice_aktarma: { durum: "durdu:r2_bayt" }, mevzuat_tohum: { durum: "durdu:tur_siniri" } });
    expect(durdu.uyarilar).toEqual(["arsiv_yukleme_durdu"]); // iki yükleme, tek uyarı
    expect(durdu.notlar).toEqual(["Karar yüklemesi ilerlemiyor (durdu:r2_bayt): yeniden başlatın.", "Kanun yüklemesi ilerlemiyor (durdu:tur_siniri): yeniden başlatın."]);
    const gecti = sor({}, { korpus_ice_aktarma: { durum: "beklemede:kota", devam: "2026-12-18T00:00:00.000Z" } });
    expect(gecti.uyarilar).toEqual(["arsiv_yukleme_durdu"]);
    expect(gecti.notlar).toEqual(["Karar yüklemesi ilerlemiyor (beklemede:kota): yeniden başlatın."]);
  });
});

describe("ölü iletiler", () => {
  const ileti = (sebep: string, zaman: string) => ({ kimlik: "a", tur: "vektor", sebep, zaman });
  const YENI = "2026-12-23T19:35:00.000Z";
  const kayit = { sebepler: { "vektor_hatasi:gomme": 300, ham_yok: 1 }, son: [ileti("vektor_hatasi:gomme", "2026-10-02T10:00:00.000Z"), ileti("vektor_hatasi:gomme", "2026-12-20T10:00:00.000Z"), ileti("ham_yok", YENI)] };
  const NOT = "Son 30 günde bitmeyen işler: vektor_hatasi:gomme 1, ham_yok 1 (sonuncusu 2026-12-23); baştan beri toplam 301.";

  test("not_belge_eksik_demez_nereye_bakilacagini_soyler", () => {
    const o = sor({ dlq: 261 });
    expect(o.uyarilar).toEqual(["arsiv_olu_ileti:261"]);
    expect(o.notlar).toEqual(["261 arka plan işi dört denemede bitmedi; belge sonradan tamamlanmış olabilir."]);
    expect(o.notlar.join()).not.toMatch(/eksik|kayıp/);
    expect(sor({ dlq: 2 }, { [OLU_ILETILER_ADI]: kayit }).notlar[1]).toBe(NOT);
  });

  test("ileti_kuyruktan_dusse_de_izi_30_gun_gorunur", () => {
    expect(sor({ dlq: 0 }, { [OLU_ILETILER_ADI]: kayit })).toMatchObject({ uyarilar: [], notlar: [NOT] });
    expect(sor({ dlq: null }, { [OLU_ILETILER_ADI]: kayit }).notlar).toHaveLength(1);
    expect(sor({ dlq: 0, takipSonGun: "2027-01-24" }, { [OLU_ILETILER_ADI]: kayit, ...Object.fromEntries(Object.keys(ZAMANLI_ISLER).map((ad) => [`is:${ad}`, { son_basari: "2027-01-25T03:00:00.000+03:00" }])) }, { simdi: new Date("2027-01-25T12:00:00.000Z") }).notlar).toEqual([]);
  });

  // Listeye sığmayan iletiler sayılamaz: 30 günlük pencere listeyi dolduruyorsa sayı alt sınırdır.
  test("liste_doluysa_en_az_denir_sifirlanan_sayim_gununu_yazar", () => {
    const son = Array.from({ length: OLU_ILETI_AZAMI }, () => ileti("ham_yok", YENI));
    expect(sor({}, { [OLU_ILETILER_ADI]: { sebepler: { ham_yok: 80 }, son } }).notlar).toEqual(["Son 30 günde bitmeyen işler: en az ham_yok 50 (sonuncusu 2026-12-23); baştan beri toplam 80."]);
    const eskisiVar = [ileti("ham_yok", "2026-10-02T10:00:00.000Z"), ...son.slice(1)];
    expect(sor({}, { [OLU_ILETILER_ADI]: { sebepler: { ham_yok: 80 }, son: eskisiVar } }).notlar[0]).toContain("işler: ham_yok 49 (");
    const sifirlanan = { sifirlandi: "2026-12-22T03:00:00.000+03:00", sebepler: { ham_yok: 1 }, son: [ileti("ham_yok", YENI)] };
    expect(sor({}, { [OLU_ILETILER_ADI]: sifirlanan }).notlar).toEqual(["Son 30 günde bitmeyen işler: ham_yok 1 (sonuncusu 2026-12-23); 2026-12-22 gününden beri toplam 1."]);
  });
});

test("nobet_14_gunden_eskiyse_uyarir_haftalik_araliga_alarm_vermez_okunmamis_kanun_nottur", () => {
  const kanunlar = (...gunler: (string | null)[]) => ({ [NOBET_DURUM_ADI]: { surum: 1, kanunlar: Object.fromEntries(gunler.map((son_okuma, i) => [String(6000 + i), { son_okuma }])), degisenler: {} } });
  expect(sor({}, kanunlar("2026-12-25", "2026-12-13"))).toEqual({ uyarilar: [], notlar: [], ihtiyat: false });
  expect(sor({}, kanunlar("2026-12-25", null, null))).toEqual({ uyarilar: [], ihtiyat: false, notlar: ["Kaynak nöbetinde henüz hiç okunmayan kanun: 6001, 6002."] });
  for (const k of [kanunlar("2026-12-25", "20261225"), { [NOBET_DURUM_ADI]: { surum: 1 } }]) expect(sor({}, k)).toEqual({ uyarilar: [], notlar: [], ihtiyat: true, bicimsiz: [NOBET_DURUM_ADI] });
  expect(sor({}, kanunlar("2026-12-25", "2026-12-12", "2026-12-01"))).toEqual({
    uyarilar: ["nobet_guncel_degil"], ihtiyat: true, notlar: ["Kaynak nöbetinin 14 günden uzun süredir okuyamadığı kanun: 6002 (son okuma 2026-12-01), 6001 (son okuma 2026-12-12)."],
  });
  expect([NOBET_DURUM_ADI, NOBET_ESKI_GUN]).toEqual([nobetModulu.NOBET_ADI, nobetModulu.NOBET_ESKI_GUN]);
});

test("nobetin_okuyamadigi_kanunun_numarasi_nedeni_ve_gecesi_notta_yazar", () => {
  const satir = (kanunlar: Record<string, unknown>) => ({ [NOBET_DURUM_ADI]: { surum: 1, kanunlar, degisenler: {} } });
  const okunmamis = (neden: string, ilk = "2026-12-26") => ({ son_okuma: null, dusme: { neden, ilk } });
  const not = (neden: string): string => sor({}, satir({ "657": okunmamis(neden) })).notlar.join("|");
  expect(not("metin_yarim")).toBe("Kaynak nöbetinde henüz hiç okunmayan kanun: 657 (2026-12-26 gecesinden beri metninin sonu görülemiyor).");
  expect(not("kunye_yok")).toContain("657 (2026-12-26 gecesinden beri künyesi bulunamıyor).");
  expect(not("kunye_belirsiz")).toContain("beri numarasını birden çok künye taşıyor).");
  expect(not("madde_yok")).toContain("beri dayanılan maddeler metninde bulunamıyor).");
  expect(not("bicimsiz")).toContain("beri kaynağın yanıtı çözülemiyor).");
  for (const sebep of ["ayristirma", "ayristirma_kaymasi"]) expect(not(sebep), sebep).toContain("beri kaynağın yanıtı çözülemiyor).");
  for (const sebep of ["http_503", "zaman_asimi", "http_403", "toString"]) expect(not(sebep), sebep).toContain("beri kaynaktan alınamıyor)."); // iç ad yazılmaz
  for (const neden of nobetModulu.OKUMA_NEDENLERI) expect(DUSME_SOZU.has(neden), neden).toBe(true);
  // bozuk neden, gün ve numara notu bozmaz
  for (const dusme of [null, "x", { neden: 5, ilk: "2026-12-26" }, { neden: "kunye_yok", ilk: "dün" }]) expect(sor({}, satir({ "657": { son_okuma: null, dusme } })).notlar, JSON.stringify(dusme)).toEqual(["Kaynak nöbetinde henüz hiç okunmayan kanun: 657."]);
  expect(sor({}, satir({ "<b>": { son_okuma: null } })).notlar).toEqual(["Kaynak nöbetinde henüz hiç okunmayan kanun: ?."]);
  expect(sor({}, satir(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [String(n), { son_okuma: null }])))).notlar).toEqual(["Kaynak nöbetinde henüz hiç okunmayan kanun: 1, 2, 3, 4, 5 ve 2 kanun daha."]);
  // hiç okunamayan kanun da iki hafta sonra uyarıdır; ayrı iki not çıkmaz
  expect(sor({}, satir({ "657": okunmamis("kunye_yok", "2026-12-12"), "6100": { son_okuma: "2026-12-10", dusme: { neden: "http_503", ilk: "2026-12-17" } } }))).toEqual({
    uyarilar: ["nobet_guncel_degil"], ihtiyat: true,
    notlar: ["Kaynak nöbetinin 14 günden uzun süredir okuyamadığı kanun: 6100 (son okuma 2026-12-10; 2026-12-17 gecesinden beri kaynaktan alınamıyor), 657 (2026-12-12 gecesinden beri künyesi bulunamıyor)."],
  });
});

test("bos_arsiv_ve_yuklenmemis_tohum", () => {
  expect(sor({ sicak_parca: 0 }, { mevzuat_tohum: undefined })).toEqual({ uyarilar: ["arsiv_bos"], ihtiyat: false, notlar: ["Arşiv boş: konu aranamaz; kanun tohumunu yükleyin."] });
  expect(sor({}, { mevzuat_tohum: undefined })).toEqual({ uyarilar: [], ihtiyat: true, notlar: ["Kanun tohumu yok: konu araması eksik kalır."] });
  expect(sor({ sicak_parca: null }, { mevzuat_tohum: undefined })).toEqual({ uyarilar: [], ihtiyat: false, notlar: [] }); // sayılamadı: boş denmez
});

test("anlam_aramasina_girmeyen_belgeler_nottadir", () => {
  expect(sor({ yalnizFts: 12 })).toEqual({ uyarilar: [], ihtiyat: false, notlar: ["12 belge anlam aramasında çıkmaz."] });
});

test("is_durumu_okunamadiysa_ona_dayanan_uyari_uretilmez", () => {
  const o = sor({ dlq: 3 }, {}, { okundu: false });
  expect(o).toMatchObject({ uyarilar: ["arsiv_olu_ileti:3"], ihtiyat: false }); // okuma hatasının kendi uyarısı var
  expect(o.notlar).toHaveLength(1);
});

// Geride olup olmadığı okunamayan satırdan anlaşılamaz: ipucu «devam» olamaz. Uyarı üretmeyen satırın bozulması ihtiyat gerektirmez.
test("uyariya_kaynak_olan_satir_okunamiyorsa_ihtiyat", () => {
  for (const ad of ["takip:hatalar", "takip:son_gun", "nobet:uyum", "korpus_ice_aktarma", "mevzuat_tohum", "is:takip"]) expect(sor({}, {}, { bozuk: [ad] }), ad).toEqual({ uyarilar: [], notlar: [], ihtiyat: true });
  for (const ad of ["takip:son_ozet", "takip:bekleyen", "gece_vektor_imleci", "gece_vektor_hatalari", OLU_ILETILER_ADI]) expect(sor({}, {}, { bozuk: [ad] }), ad).toEqual({ uyarilar: [], notlar: [], ihtiyat: false });
});

test("kota_dolu_notu_sonucu_ve_yenilenme_gununu_soyler", () => {
  const TAVAN = 47_000_000;
  expect(kotaDoluNotu("d1_yazilan_satir", 45_344_045, TAVAN)).toBeNull(); // canlı, 27 Aralık 2026
  expect(kotaDoluNotu("d1_yazilan_satir", TAVAN - 1_000, TAVAN)).toBeNull();
  // Bir belge onlarca satır ayırır: sayaç tavana tam değmeden de yazma durur.
  expect(kotaDoluNotu("d1_yazilan_satir", TAVAN - 999, TAVAN)).toBe("kota_dolu: d1_yazilan_satir: arşive yeni belge girmez, gece takibi ilerlemez; ayın 18'inde yenilenir.");
  expect(KOTA_DONEM_GUNU).toBe(18); // notların yazdığı gün
  expect(kotaDoluNotu("vektor_sorgu_gunluk", 9_600, 9_600)).toMatch(/arşiv yarına kadar yalnız sözcükle aranır\.$/);
  for (const kalem of ["vektor_saklanan", "r2_bayt"] as const) expect(kotaDoluNotu(kalem, 1e10, 1e10)).not.toMatch(/yenilenir/); // stok kalemi sıfırlanmaz
  for (const kalem of KOTA_KALEMLERI) expect(kotaDoluNotu(kalem, 1e10, 1e10), kalem).toMatch(new RegExp(`^kota_dolu: ${kalem}: [^.]+\\.$`));
});

describe("yazma sayacı ve yaklaşan kota", () => {
  const AN = new Date("2026-12-28T00:00:00.000Z");
  const PAY = D1_YAZMA_TAVANI_AYLIK - KORPUS_YAZMA_TAVANI;

  // Toplu yükleme bilerek 45 milyonda durur: %96 «dolmak üzere» demek değildir, ölçü kalan 2 milyondur.
  test("yazma_sayacinda_olcu_gundelik_paydir_obur_kalemlerde_tavandir", () => {
    expect(kotaPayi("d1_yazilan_satir", 45_350_268, D1_YAZMA_TAVANI_AYLIK)).toEqual({ kullanilan: 350_268, tavan: PAY });
    expect(kotaPayi("d1_yazilan_satir", 40_000_000, D1_YAZMA_TAVANI_AYLIK).kullanilan).toBeLessThan(0);
    for (const kalem of KOTA_KALEMLERI.filter((k) => k !== "d1_yazilan_satir")) expect(kotaPayi(kalem, 5, 10), kalem).toEqual({ kullanilan: 5, tavan: 10 });
  });

  test("yukleme_sinirda_durduysa_not_kalani_ve_sifirlanma_gununu_soyler_varmadiysa_not_yok", () => {
    expect(yuklemeSiniriNotu("d1_yazilan_satir", 45_350_268, D1_YAZMA_TAVANI_AYLIK, AN)).toBe(
      "d1_yazilan_satir %96, olağan: toplu yükleme 45.000.000 satırda bilerek durdurulur; gündelik yazıma 1.649.732 satır kaldı, sayaç 2027-01-18 günü sıfırlanır.",
    );
    expect(yuklemeSiniriNotu("d1_yazilan_satir", KORPUS_YAZMA_TAVANI, D1_YAZMA_TAVANI_AYLIK, AN)).toContain("2.000.000 satır kaldı");
    expect(yuklemeSiniriNotu("d1_yazilan_satir", KORPUS_YAZMA_TAVANI - 1, D1_YAZMA_TAVANI_AYLIK, AN)).toBeNull();
    for (const kalem of KOTA_KALEMLERI.filter((k) => k !== "d1_yazilan_satir")) expect(yuklemeSiniriNotu(kalem, 46_000_000, D1_YAZMA_TAVANI_AYLIK, AN), kalem).toBeNull();
  });

  test("yaklasan_her_kalemin_notu_kalani_ve_sifirlanma_gununu_soyler", () => {
    expect(kotaYuzdeNotu("d1_yazilan_satir", 46_700_000, D1_YAZMA_TAVANI_AYLIK, AN)).toBe("d1_yazilan_satir gündelik payı %85 (kalan 300.000, 2027-01-18 günü sıfırlanır)");
    expect(kotaYuzdeNotu("vektor_saklanan", 246_500, 290_000, AN)).toBe("vektor_saklanan %85 (kalan 43.500, sıfırlanmaz)");
    expect(kotaYuzdeNotu("r2_bayt", 8, 10, AN)).toBe("r2_bayt %80 (kalan 2, sıfırlanmaz)");
    expect(kotaYuzdeNotu("gomme_parca_aylik", 800_000, 1_000_000, new Date("2027-01-18T00:00:00.000Z"))).toBe("gomme_parca_aylik %80 (kalan 200.000, 2027-02-18 günü sıfırlanır)");
    expect(kotaYuzdeNotu("vektor_sorgu_gunluk", 8_000, 9_600, new Date("2026-12-28T21:30:00.000Z"))).toBe("vektor_sorgu_gunluk %83 (kalan 1.600, 2026-12-29 günü sıfırlanır)");
  });

  test("dolan_stok_kalemi_sifirlanmadigini_soyler", () => {
    for (const kalem of KOTA_KALEMLERI) expect(kotaDoluNotu(kalem, 1e10, 1e10)!.includes("sıfırlanmaz"), kalem).toBe(kalem === "vektor_saklanan" || kalem === "r2_bayt");
  });
});

test("notlar_tek_cumledir_ve_ic_ad_tasimaz", () => {
  const { notlar } = sor(
    { sicak_parca: 0, dlq: 5, takipSonGun: "2026-12-01", yalnizFts: 3 },
    { "is:takip": { son_basari: null }, "is:nobet": undefined, "is:doktrin": { son_basari: null }, korpus_ice_aktarma: { durum: "durdu:x" }, "takip:hatalar": { gunler_okunamadi: [{ gun: "2026-12-02" }], mukerrer_yok: [{ gun: "2026-12-03", sayi: 1 }] }, "takip:son_ozet": { zaman: "2026-12-27T00:30:00.000Z", gun_ilk: "2026-11-28", gun_son: "2026-12-01" }, [NOBET_DURUM_ADI]: { kanunlar: { a: { son_okuma: "2026-11-01" } } } },
  );
  expect(notlar).toHaveLength(10);
  for (const n of notlar) {
    expect(n, n).toMatch(/^[^.]+(?:\d\. mükerrer[^.]*)?\.$/);
    expect(n, n).not.toMatch(/is_durumu|DLQ|cron|korpus|D1|R2/);
  }
});

describe("docs/kurulum.md: arşiv uyarıları", () => {
  const belge = readFileSync(join(KOK, "docs", "kurulum.md"), "utf-8").replaceAll("\r\n", "\n");
  const bolum = belge.slice(belge.indexOf("### D.11 Arşiv uyarıları: ne yapılır"));

  test("her_uyarinin_ne_yapilir_satiri_var", () => {
    // Adlar kaynaktan okunur: belgesiz uyarı eklenemez.
    const kaynak = readFileSync(join(KOK, "gateway", "src", "arsiv", "saglik-uyarilari.ts"), "utf-8");
    const adlar = new Set([...kaynak.matchAll(/uyarilar\.push\((?:\.\.\.\w+\.map\(\(ad\) => )?["`]([a-z_]+)/g)].map((m) => m[1]!));
    expect([...adlar].sort()).toEqual(["arsiv_bos", "arsiv_is_dustu", "arsiv_olu_ileti", "arsiv_yukleme_durdu", "nobet_guncel_degil", "takip_geride"]);
    for (const ad of [...adlar, "kota_dolu"]) expect(bolum, ad).toMatch(new RegExp(`^\\| \`${ad}(?::<[^>]+>)?\` \\| [^|]{20,} \\| [^|]{20,} \\|$`, "m"));
    for (const is of Object.keys(ZAMANLI_ISLER)) expect(bolum, is).toContain(`\`${is}\``);
  });

  test("yeni_kurulumda_olagan_iki_uyari_dogrulama_adiminda_yazar", () => {
    const satir = belge.split("\n").find((s) => s.startsWith("4. **Günlük kanarya cron'u çalışıyor mu?**"))!;
    expect(satir).not.toContain("etkin kaynaklar `saglikli`, uyarı yok");
    for (const parca of ["`arsiv_bos`", "`takip_geride:<gün>`", "§D.11"]) expect(satir).toContain(parca);
    expect(TAKIP_BASLANGIC).toBe("2026-12-01"); // §D.11 aynı günü yazar
    expect(bolum).toContain("1 Aralık 2026");
  });

  test("olu_ileti_kaydi_notu_anlatildigi_gibi", () => {
    const satir = belge.split("\n").find((s) => s.startsWith("(1) DLQ'ya düşen iletiler"))!;
    for (const parca of ["son 30 günün nedenlerini", "«en az»", "baştan beri", "`sifirlandi`"]) expect(satir).toContain(parca);
  });
});
