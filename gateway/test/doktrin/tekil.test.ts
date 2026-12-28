import { describe, expect, test } from "vitest";
import { ayniMakaleleriBirlestir } from "../../src/doktrin/tekil";
import type { DoktrinKunyesi } from "../../src/tipler";

const kunye = (ek: Partial<DoktrinKunyesi>): DoktrinKunyesi => ({
  baslik: "Ön Ödemeli Konut Satışında Cayma Hakkının Kullanılması", yazarlar: ["Deneme Yazar"], dergi: "Deneme Hukuk Dergisi", yil: 2022, cilt: null, sayi: null,
  doi: "10.1234/bir", link: "https://doi.org/10.1234/bir", lisans: null, kaynak: "crossref", ...ek,
});
const doisiz = (ek: Partial<DoktrinKunyesi>): DoktrinKunyesi => kunye({ kaynak: "doaj", doi: null, link: "https://doaj.org/article/ab", cilt: "5", sayi: "2", ...ek });
const say = (...k: DoktrinKunyesi[]): number => ayniMakaleleriBirlestir(k).length;

describe("ayniMakaleleriBirlestir: birleşenler", () => {
  test("bir_yanda_cilt_sayi_yok_ve_son_sozcuk_farkli", () => {
    const doili = kunye({ baslik: "7392 Sayılı Kanun un Ön Ödemeli Konut Satışı ve Mesafeli Sözleşmeler Bakımından Getirdiği Değişiklikler" });
    const obur = doisiz({ baslik: "7392 SAYILI KANUN'UN ÖN ÖDEMELİ KONUT SATIŞI VE MESAFELİ SÖZLEŞMELER BAKIMINDAN GETİRDİĞİ YENİLİKLER", lisans: "CC BY-NC" });
    for (const sira of [[doili, obur], [obur, doili]]) {
      expect(ayniMakaleleriBirlestir(sira)).toEqual([{ ...doili, cilt: "5", sayi: "2", lisans: "CC BY-NC" }]);
    }
  });

  test("yazim_hatasi_ve_yer_degistirmis_cilt_sayi", () => {
    const a = kunye({ baslik: "Yargıtay Kararları Işığında Milletlerarası Usul Hukukukunda Yabancılık Teminatından Kaynaklanan Problemler", cilt: "2", sayi: "4" });
    const b = doisiz({ baslik: "Yargıtay Kararları Işığında Milletlerarası Usul Hukukunda Yabancılık Teminatından Kaynaklanan Problemler", cilt: "4", sayi: "2" });
    expect(ayniMakaleleriBirlestir([a, b])).toEqual([a]);
  });

  test.each([
    ["yinelenen_hece", "Hukukukunda", "Hukukunda"],
    ["eksik_iyelik_eki", "Sonuçları", "Sonuçlar"],
    ["almanca_cekim_eki", "Jugendarrestes", "Jugendarrest"],
  ])("yazim_farki: %s", (_ad, a, b) => {
    const baslik = (s: string): string => `Yargıtay Kararları Işığında Milletlerarası Usul ${s} Yabancılık Teminatından Kaynaklanan Problemler`;
    expect([say(kunye({ baslik: baslik(a) }), doisiz({ baslik: baslik(b) })), say(kunye({ baslik: baslik(b) }), doisiz({ baslik: baslik(a) }))]).toEqual([1, 1]);
  });

  test("erken_gorunum_ve_basili_kayit_iki_doi_alsa_da_tektir", () => {
    const erken = kunye({ lisans: "CC BY 4.0" });
    const basili = kunye({ baslik: `${kunye({}).baslik} / Right of Withdrawal`, doi: "10.1234/iki", link: "https://doi.org/10.1234/iki", cilt: "69", sayi: "3" });
    expect(ayniMakaleleriBirlestir([erken, basili])).toEqual([{ ...basili, lisans: "CC BY 4.0" }]);
  });

  test("ayni_sayida_iki_kez_kaydedilen_makale", () => {
    expect(say(kunye({ cilt: "25", sayi: "3" }), kunye({ cilt: "25", sayi: "3", doi: "10.1234/iki" }))).toBe(1);
  });
});

describe("ayniMakaleleriBirlestir: ayrı kalanlar", () => {
  const uzun = "Trafik Kazalarında Zamanaşımı Sürelerinin Başlangıcı ve Uygulanması Üzerine Bir İnceleme";
  test.each([
    ["seri_roma_rakami", { baslik: `${uzun} I` }, { baslik: `${uzun} II` }],
    ["seri_bolum_numarasi", { baslik: `${uzun} Bölüm 1` }, { baslik: `${uzun} Bölüm 2` }],
    ["sigortaci_ile_sigortali", { baslik: `Sigortacının ${uzun}` }, { baslik: `Sigortalının ${uzun}` }],
    ["ihtiyati_ile_ihtiyari", { baslik: `İhtiyati ${uzun}` }, { baslik: `İhtiyari ${uzun}` }],
    ["tuketici_ile_tuketim", { baslik: `Tüketici ${uzun}` }, { baslik: `Tüketim ${uzun}` }],
    ["isleten_ile_isletme", { baslik: `İşletenin ${uzun}` }, { baslik: `İşletmenin ${uzun}` }],
    ["sigorta_ile_sigortali", { baslik: `Sigorta ${uzun}` }, { baslik: `Sigortalı ${uzun}` }],
    ["numarasiz_yazi_ile_serinin_birinci_kismi", { baslik: `${uzun} Sorunu` }, { baslik: `${uzun} Sorunu I` }],
    ["egik_cizgiden_sonra_kisim_numarasi", { baslik: uzun }, { baslik: `${uzun} / II` }],
    ["ortadaki_kisim_numarasi", { baslik: `Zamanaşımı Sorunu ${uzun}` }, { baslik: `Zamanaşımı Sorunu I ${uzun}` }],
    ["egik_cizgiden_sonra_bolum", { baslik: uzun }, { baslik: `${uzun} / II. Bölüm` }],
    ["egik_cizgiden_sonra_part", { baslik: uzun }, { baslik: `${uzun} / Part II` }],
    ["alici_ile_satici_yazim_hatasi_degildir", { baslik: `Alıcının ${uzun}` }, { baslik: `Satıcının ${uzun}` }],
    ["kisa_baslikta_tek_sozcuk_farki", { baslik: "Anonim Şirketlerde Pay Devri" }, { baslik: "Limited Şirketlerde Pay Devri" }],
    ["ortada_tek_sozcuk_farki", { baslik: `Kira Sözleşmesinde ${uzun}` }, { baslik: `Eser Sözleşmesinde ${uzun}` }],
    ["baska_yazar", {}, { yazarlar: ["Başka Biri"] }],
    ["yazari_bilinmeyen", {}, { yazarlar: [] }],
    ["baska_yil", {}, { yil: 2023 }],
    ["baska_dergi", {}, { dergi: "Öbür Hukuk Dergisi" }],
  ] satisfies [string, Partial<DoktrinKunyesi>, Partial<DoktrinKunyesi>][])("doili_ve_doisiz: %s", (_ad, a, b) => {
    expect(say(kunye(a), doisiz(b))).toBe(2);
  });

  test("baska_sayidaki_ayni_baslik_ayri_kalir", () => {
    expect(say(kunye({ cilt: "5", sayi: "1" }), doisiz({}))).toBe(2);
    expect(say(kunye({ cilt: "12", sayi: "1" }), kunye({ cilt: "12", sayi: "3", doi: "10.1234/iki" }))).toBe(2);
  });

  test("son_sozcugu_farkli_ama_doili_kaydin_yeri_belli", () => {
    expect(say(kunye({ baslik: `${uzun} ve Sonuçları`, cilt: "5", sayi: "2" }), doisiz({ baslik: `${uzun} ve Sorunları` }))).toBe(2);
  });

  test("iki_doi_genel_baslik_ya_da_farkli_yazar_listesi", () => {
    const yer = { cilt: "25", sayi: "3" };
    expect(say(kunye({ ...yer, baslik: "Kitap İncelemesi" }), kunye({ ...yer, baslik: "Kitap İncelemesi", doi: "10.1234/iki" }))).toBe(2);
    expect(say(kunye(yer), kunye({ ...yer, doi: "10.1234/iki", yazarlar: ["Deneme Yazar", "İkinci Yazar"] }))).toBe(2);
    expect(say(kunye(yer), kunye({ ...yer, doi: "10.1234/iki", baslik: `${kunye({}).baslik} II` }))).toBe(2);
  });

  test("ikizini_bulmus_kayit_benzerini_de_yutmaz", () => {
    const baslik = `${uzun} ve Sonuçları`;
    expect(say(kunye({ baslik }), doisiz({ baslik }), doisiz({ baslik: `${uzun} ve Sorunları`, link: "https://doaj.org/article/cd" }))).toBe(2);
  });

  test("iki_adayi_olan_doisiz_kayit_ayri_kalir", () => {
    expect(say(kunye({ cilt: "5", sayi: "1" }), kunye({ cilt: "6", sayi: "1", doi: "10.1234/iki" }), doisiz({ cilt: null, sayi: null }))).toBe(3);
  });

  test("iki_ayri_sayidaki_adayi_olan_yersiz_doili_kayit_ayri_kalir", () => {
    const [bir, iki, yersiz] = [kunye({ cilt: "1", sayi: "1" }), kunye({ cilt: "1", sayi: "2", doi: "10.1234/iki" }), kunye({ doi: "10.1234/uc" })];
    expect([say(bir, iki, yersiz), say(bir, yersiz)]).toEqual([3, 1]);
  });

  test("uzun_baslikta_sure", () => {
    const k = Array.from({ length: 400 }, (_, i) => doisiz({ baslik: `${"a ".repeat(2000)}${i}`, link: `https://doaj.org/article/${i}` }));
    const bas = performance.now();
    expect(say(kunye({ baslik: "a ".repeat(2000) }), ...k)).toBe(401);
    expect(performance.now() - bas).toBeLessThan(2000);
  });
});
