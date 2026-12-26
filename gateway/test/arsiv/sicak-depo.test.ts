// Sıcak depo saf yardımcıları (Görev 5): src/arsiv/sicak-depo.ts içindeki ağ/depo gerektirmeyen işlevler (Node). D1'li davranışlar sicak-depo.workers.test.ts'te.

import { describe, expect, test } from "vitest";

import { parcala } from "../../src/arsiv/parcala";
import {
  ALINTI_AZAMI_KARAKTER,
  MAKS_METIN_KARAKTER,
  SOGUK_PLAN_BAYT,
  alintiYap,
  belgeKimligi,
  karakterSayisi,
  kaynakVeriBirlestir,
  satirlaraHazirla,
  sogukBoyutuAyikla,
  utcZamani,
} from "../../src/arsiv/sicak-depo";
import { Kunye, MevzuatKunye } from "../../src/tipler";

const maddeler = (metin: string): Array<string | null> => parcala(satirlaraHazirla(metin, "mevzuat"), "mevzuat").parcalar.map((p) => p.madde_no);

describe("satirlaraHazirla", () => {
  test("satir_sonlari_ve_NUL_normallesir", () => {
    expect(satirlaraHazirla("a\r\nb\rc\u0085d\u2028e\u2029f\ng", "karar")).toBe("a\nb\nc\nd\ne\nf\ng");
    expect(satirlaraHazirla("a\u0000b\u0000", "rg")).toBe("ab");
    // Karar ve RG metninde markdown süsüne dokunulmaz.
    expect(satirlaraHazirla("**MADDE 1 –** x", "karar")).toBe("**MADDE 1 –** x");
    // CRLF'li karar paragrafları parçalayıcının boş satır ayracına dönüşür.
    expect(parcala(satirlaraHazirla("Birinci paragraf.\r\n\r\nİkinci paragraf.", "karar"), "karar").parcalar).toHaveLength(1); // hedef boyun altında birleşir
  });

  test("markdown_susu_madde_basliklarindan_atilir", () => {
    expect(satirlaraHazirla("## MADDE 1 – Amaç", "mevzuat")).toBe("MADDE 1 – Amaç");
    expect(satirlaraHazirla("**MADDE 2 –** Kapsam", "mevzuat")).toBe("MADDE 2 – Kapsam");
    expect(satirlaraHazirla("**MADDE 3** – Tanım", "mevzuat")).toBe("MADDE 3 – Tanım");
    expect(satirlaraHazirla("__Madde 4/A –__ Özel", "mevzuat")).toBe("Madde 4/A – Özel");
    expect(satirlaraHazirla("> EK MADDE 1 - Ek", "mevzuat")).toBe("EK MADDE 1 - Ek");
    expect(satirlaraHazirla("### Geçici Madde 2", "mevzuat")).toBe("Geçici Madde 2");
    expect(maddeler("# KANUN\n## MADDE 1 – A\n**MADDE 2 –** B")).toEqual([null, "1", "2"]);
  });

  test("numara_ile_tire_arasindaki_yumusak_tire_maddeyi_oncekine_katmaz", () => {
    // Canlı TBK'da m.464 böyle yazılı (U+00AD): kendi parçası olmazsa metni aramada m.463 diye görünürdü.
    expect(maddeler("MADDE 463- a\n2. Malzeme ve iş araçları\nMADDE 464\u00ad- b\nMADDE 465- c")).toEqual(["463", "464", "465"]);
  });

  test("duz_satirlara_ve_govde_metnine_dokunulmaz", () => {
    for (const s of ["MADDE 5 uyarınca işlem yapılır.", "Madde 5 - 10 arası", "MADDE 1 – Amaç", "bkz. Madde 5 – ilgili hüküm", "Düz metin satırı **kalın** kalır"]) {
      expect(satirlaraHazirla(s, "mevzuat"), s).toBe(s);
    }
  });

  test("satir_ici_buyuk_harfli_basliklar_yeni_satira_alinir", () => {
    const tek = "KANUN MADDE 1 – A. MADDE 2 – B. EK MADDE 1 – C. GEÇİCİ MADDE 3 – D.";
    expect(satirlaraHazirla(tek, "mevzuat")).toBe("KANUN\nMADDE 1 – A.\nMADDE 2 – B.\nEK MADDE 1 – C.\nGEÇİCİ MADDE 3 – D.");
    expect(maddeler(tek)).toEqual([null, "1", "2", "ek_1", "gecici_3"]);
    // `EK`/`GEÇİCİ` ile `MADDE` arasında bölünmez; küçük harfli başlık ve tiresiz başlık satır ortasında bölünmez.
    expect(satirlaraHazirla("x. EK MADDE 5/A – y", "mevzuat")).toBe("x.\nEK MADDE 5/A – y");
    expect(satirlaraHazirla("x. Madde 6 – y", "mevzuat")).toBe("x. Madde 6 – y");
    expect(satirlaraHazirla("x. MADDE 6 uyarınca y", "mevzuat")).toBe("x. MADDE 6 uyarınca y");
    // Satır başındaki başlık yeniden bölünmez.
    expect(satirlaraHazirla("a\nMADDE 1 – b", "mevzuat")).toBe("a\nMADDE 1 – b");
  });

  test("onek_harf_ve_tire_kumesi_madde_ayiklayicininkiyle_aynidir", () => {
    // Satır hazırlığı kendi eski listesini tutuyordu: `MÜKERRER MADDE 28 –` önekinden bölünüp düz `28` etiketi alıyordu.
    const tek = "KANUN MADDE 28 – A. MÜKERRER MADDE 28 – B. MUVAKKAT MADDE 1 – C. EK GEÇİCİ MADDE 5 – D. MADDE 53/Ç – E. GEÇICI MADDE 2 – F. MADDE 54 ‒ G.";
    expect(satirlaraHazirla(tek, "mevzuat").split("\n")).toEqual(["KANUN", "MADDE 28 – A.", "MÜKERRER MADDE 28 – B.", "MUVAKKAT MADDE 1 – C.", "EK GEÇİCİ MADDE 5 – D.", "MADDE 53/Ç – E.", "GEÇICI MADDE 2 – F.", "MADDE 54 ‒ G."]);
    expect(maddeler(tek)).toEqual([null, "28", "mukerrer_28", "muvakkat_1", "ek_gecici_5", "53_ç", "gecici_2", "54"]);
    expect(satirlaraHazirla("**MÜKERRER MADDE 28 –** x", "mevzuat")).toBe("MÜKERRER MADDE 28 – x");
    expect(satirlaraHazirla("## Mükerrer Madde 28/A – x", "mevzuat")).toBe("Mükerrer Madde 28/A – x");
    expect(satirlaraHazirla("**MADDE 53/Ç –** x", "mevzuat")).toBe("MADDE 53/Ç – x");
    expect(satirlaraHazirla("a\nMÜKERRER MADDE 28 – x", "mevzuat")).toBe("a\nMÜKERRER MADDE 28 – x"); // satır başındaki başlık yeniden bölünmez
    expect(satirlaraHazirla("TEK MADDE 5 – x", "mevzuat")).toBe("TEK\nMADDE 5 – x"); // `TEK`in sonundaki `EK` önek değildir
  });

  test("idempotent_ve_saf", () => {
    const girdi = "# K\r\n**MADDE 1 –** A. MADDE 2 – B\u0000.";
    const bir = satirlaraHazirla(girdi, "mevzuat");
    expect(satirlaraHazirla(bir, "mevzuat")).toBe(bir);
    expect(satirlaraHazirla(girdi, "mevzuat")).toBe(bir);
  });
});

describe("karakterSayisi ve alintiYap", () => {
  test("karakterSayisi_kod_noktasi_sayar_SQLite_LENGTH_gibi", () => {
    expect(karakterSayisi("")).toBe(0);
    expect(karakterSayisi("şğü")).toBe(3);
    expect(karakterSayisi("a😀b")).toBe(3); // BMP dışı karakter 1
    expect(karakterSayisi("😀😀")).toBe(2);
    expect(karakterSayisi("\ud83d")).toBe(1); // yalnız vekil
    expect(karakterSayisi("\ud83dx")).toBe(2);
  });

  test("alintiYap_bosluk_toplar_kirpar_ve_vekil_cifti_bolmez", () => {
    expect(alintiYap("  a \n\t b  ")).toBe("a b");
    const uzun = "x".repeat(1000);
    expect(alintiYap(uzun)).toHaveLength(ALINTI_AZAMI_KARAKTER);
    // Sınırda bir vekil çifti: yüksek vekil tek başına kalmaz.
    const sinirda = `${"x".repeat(ALINTI_AZAMI_KARAKTER - 1)}😀sonrası`;
    const a = alintiYap(sinirda);
    expect(a.length).toBeLessThanOrEqual(ALINTI_AZAMI_KARAKTER);
    expect(/[\ud800-\udbff]$/.test(a)).toBe(false);
    expect(alintiYap("kısa")).toBe("kısa");
  });
});

describe("belgeKimligi", () => {
  const karar = (ozel: Record<string, unknown>): Kunye =>
    Kunye.parse({ tip: "karar", kaynak: "yargitay", kimlik: "yargitay:1", tur: "YARGITAY", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2020/100", karar_no: "2021/200", resmi_link: "https://ornek.test/1", ...ozel });

  test("adres_uretilebiliyorsa_tr_uri_yoksa_kunye_kimligi", () => {
    expect(belgeKimligi(karar({}))).toBe("tr://yargitay/3-hukuk-dairesi/2020-100/2021-200");
    expect(belgeKimligi(karar({ tur: "EMSAL" }))).toBe("yargitay:1");
    const kanun = MevzuatKunye.parse({ tip: "mevzuat", kaynak: "mevzuat_gov", kimlik: "mevzuat_gov:kanun.5.6098", mevzuat_no: "6098", ad: "TBK", tur: "Kanun", resmi_link: "https://ornek.test/k" });
    expect(belgeKimligi(kanun)).toBe("tr://kanun/6098");
    expect(belgeKimligi({ ...kanun, tur: "Yönetmelik" })).toBe("mevzuat_gov:kanun.5.6098"); // künyeden yalnız Kanun adresi üretilir
  });
});

describe("utcZamani", () => {
  test("ofsetli_zamanlar_UTC_ms_biciminde_sabit_genislige_cevrilir", () => {
    expect(utcZamani("2027-01-20T15:00:00.000+03:00")).toBe("2027-01-20T12:00:00.000Z");
    expect(utcZamani("2027-01-20T12:00:00Z")).toBe("2027-01-20T12:00:00.000Z");
    expect(utcZamani("2027-01-20T12:00:00.5Z")).toBe("2027-01-20T12:00:00.500Z");
    expect(utcZamani("2027-01-20T23:30:00-05:00")).toBe("2027-01-21T04:30:00.000Z");
    expect(utcZamani("2027-01-20T12:00:00.123456Z")).toBe("2027-01-20T12:00:00.123Z");
    // Farklı ofsetler doğru sıralanır (metin olarak değil, an olarak): 11:30+03:00 = 08:30Z < 09:00Z.
    expect(utcZamani("2027-01-22T11:30:00.000+03:00") < utcZamani("2027-01-22T09:00:00.000Z")).toBe(true);
    // Sabit genişlik: metin sıralaması zaman sırasıdır.
    expect(utcZamani("2027-01-20T12:00:00Z").length).toBe(24);
  });

  test("gecersiz_bicim_ya_da_tarih_RangeError", () => {
    for (const k of ["", "2027-01-20", "2027-01-20T10:00:00", "2027-01-20 10:00:00Z", "yarın", "2027-13-45T10:00:00Z", "2027-01-20T25:00:00Z", "2027-01-20T10:00:00z", "2027-01-20T10:00:00+0300", " 2027-01-20T10:00:00Z"]) {
      expect(() => utcZamani(k), k).toThrow(RangeError);
    }
    expect(() => utcZamani(12345 as unknown as string)).toThrow(RangeError);
    expect(() => utcZamani(undefined as unknown as string)).toThrow(RangeError);
  });
});

describe("sogukBoyutuAyikla", () => {
  test("size_after_bayt_ve_duz_sayi_kabul_edilir", () => {
    expect(sogukBoyutuAyikla('{"size_after":4000000000}')).toEqual({ bayt: 4_000_000_000, bilinen: true });
    expect(sogukBoyutuAyikla('{"bayt":123}')).toEqual({ bayt: 123, bilinen: true });
    expect(sogukBoyutuAyikla("777")).toEqual({ bayt: 777, bilinen: true });
    expect(sogukBoyutuAyikla('{"size_after":0}')).toEqual({ bayt: 0, bilinen: true });
  });

  test("yok_ya_da_bozuk_olunca_plan_boyutu_varsayilir", () => {
    const plan = { bayt: SOGUK_PLAN_BAYT, bilinen: false };
    for (const d of [undefined, null, "", "{bozuk", "null", "[]", "{}", '{"size_after":"çok"}', '{"size_after":-1}', "-5", '"4000"', "true"]) {
      expect(sogukBoyutuAyikla(d as string | null | undefined), String(d)).toEqual(plan);
    }
    expect(SOGUK_PLAN_BAYT).toBe(3_850_000_000);
  });
});

describe("kaynakVeriBirlestir", () => {
  test("tek_farkli_deger_ozgun_metniyle_doner_hic_deger_yoksa_null", () => {
    expect(kaynakVeriBirlestir(undefined, '{"lisans": "CC0"}')).toBe('{"lisans": "CC0"}'); // biçim korunur (yeniden serileştirilmez)
    expect(kaynakVeriBirlestir('{"a":1}', '{"a":1}')).toBe('{"a":1}');
    expect(kaynakVeriBirlestir("düz atıf", "düz atıf")).toBe("düz atıf");
    expect(kaynakVeriBirlestir(null, undefined, "")).toBeNull();
    expect(kaynakVeriBirlestir()).toBeNull();
  });

  test("farkli_degerler_JSON_dizisinde_birlesir_idempotent_ve_siralidir", () => {
    const iki = kaynakVeriBirlestir('{"atif":"A"}', '{"lisans":"B"}')!;
    expect(JSON.parse(iki)).toEqual([{ atif: "A" }, { lisans: "B" }]);
    // Aynı girdi yeniden uygulanınca sütun DEĞİŞMEZ (kayıtlı birleşim + aynı yeni değer).
    expect(kaynakVeriBirlestir(iki, '{"lisans":"B"}')).toBe(iki);
    expect(kaynakVeriBirlestir(iki, '{"atif":"A"}')).toBe(iki);
    // Üçüncü bir kaynak eklenir; düz metin kaynak dizide metin olarak durur.
    expect(JSON.parse(kaynakVeriBirlestir(iki, "düz atıf")!)).toEqual([{ atif: "A" }, { lisans: "B" }, "düz atıf"]);
    // Dizi girdi öğelerine açılır; öğe eşitliği JSON eşitliğidir (anahtar sırası dahil).
    expect(JSON.parse(kaynakVeriBirlestir('["x","y"]', '"y"', "z")!)).toEqual(["x", "y", "z"]);
  });

  test("en_cok_16_deger_tutulur_en_eskiler_duser", () => {
    const hepsi = Array.from({ length: 20 }, (_, i) => `k${i}`);
    const sonuc = JSON.parse(kaynakVeriBirlestir(...hepsi)!) as string[];
    expect(sonuc).toHaveLength(16);
    expect(sonuc[0]).toBe("k4");
    expect(sonuc.at(-1)).toBe("k19");
  });
});

test("MAKS_METIN_KARAKTER_4_milyon", () => {
  expect(MAKS_METIN_KARAKTER).toBe(4_000_000);
});
