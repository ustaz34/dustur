// Arama ipuçları tablosu (`kurallar/siniflandirma/arama-ipuclari.yaml`) ve dayanak bağlantısı (`resmi-link.ts`) — uyum katmanı Task 4. Saf testler, ağ yok.
//
// Tablo, `uyum_kontrol`/`sema_tara` yanıtındaki işaretçilerin tek kaynağıdır: bir konunun satırı yoksa o konu için işaretçi aranmaz. Bu dosya (1) tablonun JSON Şema ve zod
// karşılıklarının aynı şeyi kabul ettiğini, (2) gömülü tablodaki her ifadenin `mevzuat_ara` girdisi olarak GEÇERLİ olduğunu (sessizce reddedilen bir ipucu olmasın), (3) konu
// sözlüğünün motorun sözlüğüyle aynı kaldığını sınar.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, test } from "vitest";

import { MevzuatAraGirdisi } from "../../src/araclar/mevzuat";
import { resmiLink } from "../../src/kaynak/adaptorler/mevzuat-gov";
import kurallarJson from "../../src/uretilen/kurallar.json";
import { ARAMA_IFADE_AZAMI, ARAMA_KONULARI, ARAMA_ONCELIGI, ARAMA_TUR_AZAMI, AramaIpucu, aramaSirasi, katalogAramaIpuclari, konuIpucu } from "../../src/uyum/ipuclari";
import { SORULAR } from "../../src/uyum/motor";
import { dayanakBaglantisi, mevzuatBaglantisiMi } from "../../src/uyum/resmi-link";
import { PROFIL_ALANLARI } from "../../src/uyum/tipler";
import { DEPO_KOKU } from "./yardimci";

type Json = any;

const sema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "siniflandirma.schema.json"), "utf-8")) as Json;
const ajv = new Ajv2020({ strict: false, allErrors: true });
ajv.addSchema(sema);
const ajvIpucu = ajv.compile({ $ref: `${sema.$id}#/$defs/AramaIpucu` });

const gomulu = katalogAramaIpuclari(kurallarJson);

describe("arama ipuçları: şema ve zod eşdeğerliği", () => {
  test("konu_sozlugu_sema_zod_ve_motor_ayni", () => {
    expect([...ARAMA_KONULARI]).toEqual([...PROFIL_ALANLARI, ...SORULAR]);
    expect(ARAMA_KONULARI.at(-1)).toBe("ne_kadar_saklanir");
    expect(sema.$defs.AramaKonusu.enum).toEqual([...ARAMA_KONULARI]);
    expect(sema.$defs.AramaIpucu.properties.ifade.maxLength).toBe(ARAMA_IFADE_AZAMI);
    expect(sema.$defs.AramaIpucu.properties.ifade.minLength).toBe(2);
    expect(sema.$defs.AramaIpucu.properties.tur.maxLength).toBe(ARAMA_TUR_AZAMI);
    expect(sema.$defs.AramaIpucu.additionalProperties).toBe(false);
    expect(sema.$defs.AramaIpucu.required).toEqual(["konu", "ifade"]);
  });

  test("AramaIpucu_zod_ve_JSON_sema_ayni_belgeleri_kabul_eder", () => {
    const ornekler: unknown[] = [
      { konu: "log_tutma", ifade: "ab" },
      { konu: "log_tutma", ifade: "a" },
      { konu: "log_tutma", ifade: "a".repeat(250) },
      { konu: "log_tutma", ifade: "a".repeat(251) },
      { konu: "veri_nerede_durabilir", ifade: "Kişisel Veri", tur: "Kanun" },
      { konu: "veri_nerede_durabilir", ifade: "Kişisel Veri", tur: "" },
      { konu: "veri_nerede_durabilir", ifade: "Kişisel Veri", tur: "t".repeat(40) },
      { konu: "veri_nerede_durabilir", ifade: "Kişisel Veri", tur: "t".repeat(41) },
      { konu: "bilinmeyen_konu", ifade: "abc" },
      { konu: "sektor", ifade: "abc", ekstra: 1 },
      { ifade: "abc" },
      { konu: "sektor" },
      { konu: "sektor", ifade: 5 },
      { konu: 5, ifade: "abc" },
      null,
      [],
      "log_tutma",
    ];
    for (const o of ornekler) expect(AramaIpucu.safeParse(o).success, JSON.stringify(o)?.slice(0, 80)).toBe(ajvIpucu(o));
    // 2 karakter sınırı kod noktasıyla sayılır (Ajv): iki emoji 4 UTF-16 birimidir ama 2 kod noktasıdır; zod'da da geçer
    expect(AramaIpucu.safeParse({ konu: "sektor", ifade: "😀😀" }).success).toBe(ajvIpucu({ konu: "sektor", ifade: "😀😀" }));
  });

  test("gomulu_tablo_gecerli_ve_konular_tekil", () => {
    expect(gomulu.length).toBeGreaterThanOrEqual(10);
    for (const i of gomulu) expect(ajvIpucu(i), JSON.stringify(i)).toBe(true);
    const konular = gomulu.map((i) => i.konu);
    expect(new Set(konular).size).toBe(konular.length); // konu başına bir satır
    // yaml → json gömmesi: derleyici hepsini `siniflandirma.arama_ipuclari`na yazdı
    expect(gomulu).toEqual((kurallarJson as Json).siniflandirma.arama_ipuclari);
  });

  test("gomulu_her_ifade_mevzuat_ara_girdisi_olarak_gecerli", () => {
    // işaretçi hattı `mevzuatAraZarfi`ye bu girdiyi verir (`boyut: 3`); reddedilen bir ipucu sessizce işaretçisiz kalırdı
    for (const i of gomulu) {
      const girdi = { ifade: i.ifade, ...(i.tur === undefined ? {} : { tur: i.tur }), boyut: 3 };
      const s = MevzuatAraGirdisi.safeParse(girdi);
      expect(s.success, `${i.konu}: ${s.success ? "" : JSON.stringify(s.error.issues)}`).toBe(true);
    }
  });

  test("S-M4 gomulu_tabloda_yeni_odeme_ve_siber_alanlari_icin_ipucu_var: ödeme alanları odeme_alma ile AYNI ifade (tek aramaya birleşir), siber alanlar Siber Güvenlik Kanunu", () => {
    const ifade = (konu: string): string | undefined => gomulu.find((i) => i.konu === konu)?.ifade;
    expect(ifade("odeme_alma")).toBeDefined();
    expect(ifade("odeme_hizmeti_sunma")).toBe(ifade("odeme_alma"));
    expect(ifade("elektronik_para_ihraci")).toBe(ifade("odeme_alma"));
    expect(ifade("kritik_altyapi")).toBe("Siber Güvenlik Kanunu");
    expect(ifade("siber_guvenlik_urun_hizmeti_sunma")).toBe("Siber Güvenlik Kanunu");
  });

  test("gomulu_tabloda_bilerek_kaydi_olmayan_konular", () => {
    const konular = new Set(gomulu.map((i) => i.konu));
    for (const yok of ["sektor", "calisan_sayisi", "yillik_bilanco_tl", "isletme_turu"]) expect(konular.has(yok as never), yok).toBe(false); // mevzuat konusu değil, tetik girdisi
    expect(konular.has("ne_kadar_saklanir" as never)).toBe(false); // kapsam_disi'na hiç girmeyen soru: araması da yok
    for (const var_ of ["kisisel_veri", "log_tutma", "odeme_alma", "veri_nerede_durabilir"]) expect(konular.has(var_ as never), var_).toBe(true);
  });
});

describe("ARAMA_ONCELIGI (işaretçi konu seçimi)", () => {
  test("her_konu_tam_bir_kez_ve_kisisel_veri_ile_aktarim_basta", () => {
    expect([...ARAMA_ONCELIGI].sort()).toEqual([...ARAMA_KONULARI].sort()); // eksik ya da fazla konu yok: yeni konu önceliksiz kalamaz
    expect(new Set(ARAMA_ONCELIGI).size).toBe(ARAMA_ONCELIGI.length);
    expect(ARAMA_ONCELIGI.slice(0, 3)).toEqual(["kisisel_veri", "ozel_nitelikli_veri", "yurt_disi_aktarim"]); // KVKK ve yurt dışı aktarım önce
    expect([...ARAMA_ONCELIGI]).not.toEqual([...ARAMA_ONCELIGI].sort()); // alfabetik değil
    expect(aramaSirasi("kisisel_veri")).toBe(0);
    expect(aramaSirasi("yillik_bilanco_tl")).toBe(ARAMA_ONCELIGI.length - 1);
    expect(aramaSirasi("tablo_disi_konu")).toBe(ARAMA_ONCELIGI.length); // bilinmeyen en sona
  });

  test("tablodaki_her_konunun_onceligi_vardir", () => {
    for (const i of gomulu) expect(aramaSirasi(i.konu), i.konu).toBeLessThan(ARAMA_ONCELIGI.length);
  });
});

describe("katalogAramaIpuclari / konuIpucu", () => {
  test("alan_yoksa_bos_liste_bozuksa_hata", () => {
    expect(katalogAramaIpuclari({ siniflandirma: { sutunlar: [], paketler: [] } })).toEqual([]);
    expect(katalogAramaIpuclari({})).toEqual([]); // eski katalog: sözlük bile yok
    expect(katalogAramaIpuclari({ siniflandirma: { arama_ipuclari: [] } })).toEqual([]);
    expect(() => katalogAramaIpuclari({ siniflandirma: { arama_ipuclari: [{ konu: "log_tutma" }] } })).toThrow(); // bozuk tablo sessizce yok sayılmaz
    expect(() => katalogAramaIpuclari({ siniflandirma: { arama_ipuclari: "x" } })).toThrow();
    expect(() => katalogAramaIpuclari({ siniflandirma: { arama_ipuclari: [{ konu: "yok", ifade: "abc" }] } })).toThrow();
  });

  test("konuIpucu_konuya_gore_bulur", () => {
    const tablo = [
      { konu: "log_tutma", ifade: "birinci" },
      { konu: "odeme_alma", ifade: "ikinci", tur: "Kanun" },
    ] as const;
    expect(konuIpucu(tablo, "odeme_alma")).toEqual({ konu: "odeme_alma", ifade: "ikinci", tur: "Kanun" });
    expect(konuIpucu(tablo, "sektor")).toBeUndefined();
    expect(konuIpucu([], "log_tutma")).toBeUndefined();
  });
});

describe("dayanakBaglantisi", () => {
  const ON = "https://www.mevzuat.gov.tr/";

  test("tertipli_kanun_dayanagi_icin_mevzuat_gov_baglantisi", () => {
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/6698", tertip: "5" })).toBe(resmiLink(1, "6698", "5"));
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/6698/m9/f4", tertip: "5" })).toBe("https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5");
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/007000", tertip: "5" })).toBe(resmiLink(1, "7000", "5")); // baştaki sıfırlar atılır
  });

  test("ayni_numara_farkli_tertipte_farkli_baglanti_numaradan_tertip_cikarilmaz", () => {
    // Kanun numaraları 1960'ta yeniden başladı: 3201, 4760, 5846 (FSEK) ve 6551 gibi numaralar birden çok tertipte farklı kanunlardır; tertip bildirilmeden bağlantı KURULMAZ.
    for (const no of ["3000", "3201", "4760", "5846", "6551", "6698", "7499", "818", "1"]) {
      expect(dayanakBaglantisi({ tr_uri: `tr://kanun/${no}` }), no).toBeNull();
      expect(dayanakBaglantisi({ tr_uri: `tr://kanun/${no}/m1`, tertip: undefined, resmi_link: undefined }), no).toBeNull();
    }
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/3201", tertip: "3" })).toBe(resmiLink(1, "3201", "3"));
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/3201", tertip: "5" })).toBe(resmiLink(1, "3201", "5"));
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/3201", tertip: "3" })).not.toBe(dayanakBaglantisi({ tr_uri: "tr://kanun/3201", tertip: "5" }));
    // düşük numaralı kanun da bildirilen tertiple kurulur (eşik yok)
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/818", tertip: "3" })).toBe(resmiLink(1, "818", "3"));
  });

  test("kurulamayan_her_sey_null_tahmin_edilmez", () => {
    for (const u of ["tr://yonetmelik/12345", "tr://teblig/1", "tr://cbk/1", "tr://khk/1", "tr://kurul/kvkk/2024-1", "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880", "tr://rg/2026-01-01/1", "tr://bilinmeyen/x", "tr://kanun/", "tr://kanun/ABC", "https://example.com", "", "tr://kanun/12345678901"]) {
      // kanun dışı türler için tür kodu doğrulanmadığından tertip tek başına bağlantı üretmez
      expect(dayanakBaglantisi({ tr_uri: u, tertip: "5" }), u).toBeNull();
      expect(dayanakBaglantisi({ tr_uri: u }), u).toBeNull();
    }
    for (const tertip of ["", "0", "05", "100", "a", " 5", "5 ", "5\n"]) expect(dayanakBaglantisi({ tr_uri: "tr://kanun/6698", tertip }), JSON.stringify(tertip)).toBeNull();
  });

  test("acik_resmi_link_oncelikli_ve_olduğu_gibi_döner", () => {
    const link = `${ON}mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5`;
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/6698", resmi_link: link })).toBe(link);
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/6698", tertip: "3", resmi_link: link })).toBe(link); // tertipten önceliklidir
    // kanun dışı tür için tek yol açık bağlantıdır
    expect(dayanakBaglantisi({ tr_uri: "tr://yonetmelik/12345", resmi_link: `${ON}x` })).toBe(`${ON}x`);
    expect(dayanakBaglantisi({ tr_uri: "tr://kanun/6698", resmi_link: "https://mevzuat.gov.tr/a" })).toBe("https://mevzuat.gov.tr/a");
  });

  test("gecersiz_ya_da_yabanci_resmi_link_null_tertipe_dusulmez", () => {
    const kotu = [
      "http://www.mevzuat.gov.tr/x",
      "https://example.com/mevzuat",
      "https://mevzuat.gov.tr.evil.com/x",
      "https://www.mevzuat.gov.tr@evil.com/x",
      "https://user:pw@www.mevzuat.gov.tr/x",
      "https://www.mevzuat.gov.tr:8443/x",
      "https://www.mevzuat.gov.tr:443/x",
      "https://www.mevzuat.gov.tr",
      "https://MEVZUAT.gov.tr/x",
      "https://www.mevzuat.gov.tr/a b",
      "https://www.mevzuat.gov.tr/ç",
      "javascript:alert(1)",
      "//www.mevzuat.gov.tr/x",
      "",
      `${ON}${"a".repeat(500)}`,
    ];
    for (const resmi_link of kotu) {
      expect(mevzuatBaglantisiMi(resmi_link), resmi_link).toBe(false);
      // geçersiz açık bağlantı katalog hatasıdır: sessizce tertipten kurulmaz, null döner
      expect(dayanakBaglantisi({ tr_uri: "tr://kanun/6698", tertip: "5", resmi_link }), resmi_link).toBeNull();
    }
    for (const iyi of [ON, `${ON}mevzuat?MevzuatNo=1`, "https://mevzuat.gov.tr/x"]) expect(mevzuatBaglantisiMi(iyi), iyi).toBe(true);
  });
});
