// Arşiv temeli Görev 12a: zarfın arşiv alanları ve uyarı kayıtları (sözleşme testleri; düz Node).
//
// `Kunye`, `MevzuatKunye` ve `RGKalemi`ye eklenen isteğe bağlı alanlar (`kaynak_kolu`, `alinma_zamani`, `arsiv_skoru`, `tamlik`, `resmi_link_turu`, `dogrulama_kaynagi`) üç yerde aynıdır:
// zod (`src/tipler.ts`), JSON Schema (`contract/schemas/zarf.schema.json`) ve pydantic (`adapters-tr/hukuk_tr/zarf.py`; aynası `adapters-tr/tests/test_zarf_arsiv_alanlari.py`).
// Uyarı kayıtları (`BILINEN_UYARILAR`, `BILINEN_UYARI_ONEKLERI`) şemadaki `Uyarilar.examples` / `x-bilinen-onekler` ve Python ile birebir aynı olmalıdır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, test } from "vitest";

import { ARSIV_KOLU_UYARI_ONEKLERI, ARSIV_KOLU_UYARILARI } from "../../src/arsiv/ara";
import { KARAR_KOLU_UYARILARI } from "../../src/arsiv/karar-kolu";
import { KAYNAK_KOLLARI as ARSIV_KAYNAK_KOLLARI, TAMLIKLAR as ARSIV_TAMLIKLAR } from "../../src/arsiv/tipler";
import { ArsivSagligi, BILINEN_UYARI_ONEKLERI, BILINEN_UYARILAR, KAYNAK_KOLLARI, Kunye, KUNYE_DOGRULAMA_KAYNAKLARI, MevzuatKunye, RESMI_LINK_TURLERI, RGKalemi, TAMLIKLAR } from "../../src/tipler";
import { ajanIpucu, CAVEAT_UYARI_ONEKLERI, CAVEAT_UYARILARI, Zarf } from "../../src/zarf";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const zarfSemasi = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "zarf.schema.json"), "utf-8")) as { $id: string; $defs: Record<string, any> };
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema(zarfSemasi);
const semaDogrula = ajv.compile({ $ref: zarfSemasi.$id });

const ALANLAR = ["kaynak_kolu", "alinma_zamani", "arsiv_skoru", "tamlik", "resmi_link_turu", "dogrulama_kaynagi"] as const;

const kararKunyesi = (ozel: Record<string, unknown> = {}) => ({
  tip: "karar",
  kaynak: "korpus",
  kimlik: "korpus:yargitay:1038874300",
  tur: "YARGITAY",
  mahkeme: "Yargıtay",
  daire: "3. Hukuk Dairesi",
  esas_no: "2023/100",
  karar_no: "2024/200",
  karar_tarihi: "2024-03-15",
  resmi_link: "https://mevzuat.adalet.gov.tr/ictihat",
  tr_uri: "tr://yargitay/3-hukuk-dairesi/2023-100/2024-200",
  ilk_derece_kaynagi: null,
  alt_mahkeme: null,
  es_kimlikler: [],
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
  ...ozel,
});
const mevzuatKunyesi = (ozel: Record<string, unknown> = {}) => ({
  tip: "mevzuat",
  kaynak: "mevzuat_gov",
  kimlik: "mevzuat_gov:kanun.5.6098",
  mevzuat_no: "6098",
  ad: "Türk Borçlar Kanunu",
  tur: "Kanun",
  tertip: "5",
  rg_tarihi: "2011-02-04",
  rg_sayisi: "27836",
  gerekce_id: null,
  resmi_link: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6098",
  tr_uri: "tr://kanun/6098",
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
  ...ozel,
});
const rgKalemi = (ozel: Record<string, unknown> = {}) => ({
  tip: "rg",
  kaynak: "resmi_gazete",
  kimlik: "resmi_gazete:2026-12-19:1",
  tarih: "2026-12-19",
  mukerrer: null,
  sira: 1,
  baslik: "Kanun",
  url: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219.htm",
  bicim: "htm",
  resmi_link: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219.htm",
  tr_uri: "tr://rg/2026-12-19/1",
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
  ...ozel,
});

const ARSIV_ALANLARI = {
  kaynak_kolu: "arsiv_soguk",
  alinma_zamani: "2026-12-20T09:00:00.000+03:00",
  arsiv_skoru: 0.0327,
  tamlik: "tam",
  resmi_link_turu: "arama_sayfasi",
  dogrulama_kaynagi: "arsiv",
};

function zarfKur(sonuclar: unknown[], ozel: Record<string, unknown> = {}) {
  return {
    durum: "sonuc_var",
    sebep: null,
    uyari: [],
    kaynak: "arsiv",
    kaynaklar_durumu: [{ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: sonuclar.length }],
    sorgu: { metin: "kira" },
    sorgu_yorumu: { terimler: null, maddeler: null, notlar: [] },
    toplam: sonuclar.length,
    kapsam_notu: null,
    sonuclar,
    belgeler: [],
    agent_action_hint: "auto_proceed",
    olcum_zamani: "2026-12-20T10:00:00+03:00",
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
    ...ozel,
  };
}

describe("zarf_semasi_yeni_alanlarla_gecerli", () => {
  test.each([
    ["karar künyesi", kararKunyesi(ARSIV_ALANLARI)],
    ["mevzuat künyesi", mevzuatKunyesi({ ...ARSIV_ALANLARI, kaynak_kolu: "arsiv_tohum", resmi_link_turu: "belge", tamlik: "kismi" })],
    ["rg kalemi", rgKalemi({ ...ARSIV_ALANLARI, kaynak_kolu: "arsiv_sicak", tamlik: "kismi" })],
  ])("%s: zod ve JSON Schema yeni alanları kabul eder", (_ad, kunye) => {
    const zarf = zarfKur([kunye]);
    expect(Zarf.safeParse(zarf).success, JSON.stringify(Zarf.safeParse(zarf).error?.issues)).toBe(true);
    expect(semaDogrula(zarf), JSON.stringify(semaDogrula.errors)).toBe(true);
    // Round-trip: alanlar olduğu gibi kalır.
    const cikti = Zarf.parse(zarf).sonuclar[0] as Record<string, unknown>;
    for (const a of ALANLAR) expect(cikti[a], a).toEqual((kunye as Record<string, unknown>)[a]);
  });

  test("alanlar isteğe bağlıdır: eski künyeler değişmeden geçerli ve çıktıda yeni anahtar YOK (geriye uyum)", () => {
    for (const kunye of [kararKunyesi(), mevzuatKunyesi(), rgKalemi()]) {
      const zarf = zarfKur([kunye]);
      expect(semaDogrula(zarf), JSON.stringify(semaDogrula.errors)).toBe(true);
      const cikti = Zarf.parse(zarf).sonuclar[0] as Record<string, unknown>;
      for (const a of ALANLAR) expect(a in cikti, a).toBe(false);
    }
  });

  test("alanlar null da olabilir (Python çıktısı boş alanı HİÇ yazmaz; null başka kaynaklardan gelse de zod ve şema kabul eder)", () => {
    for (const kunye of [kararKunyesi(), mevzuatKunyesi(), rgKalemi()]) {
      const zarf = zarfKur([{ ...kunye, kaynak_kolu: null, alinma_zamani: null, arsiv_skoru: null, tamlik: null, resmi_link_turu: null, dogrulama_kaynagi: null }]);
      expect(Zarf.safeParse(zarf).success).toBe(true);
      expect(semaDogrula(zarf), JSON.stringify(semaDogrula.errors)).toBe(true);
    }
  });

  test("geçersiz değerler hem zod hem şema tarafından reddedilir", () => {
    const kotu: Array<[string, unknown]> = [
      ["kaynak_kolu", "bilinmeyen"],
      ["kaynak_kolu", ""],
      ["alinma_zamani", "2026-12-20T09:00:00Z"], // yalnız +03:00
      ["alinma_zamani", "dün"],
      ["arsiv_skoru", -0.1],
      ["arsiv_skoru", "0.5"],
      ["tamlik", "yarim"],
      ["resmi_link_turu", "link"],
      ["dogrulama_kaynagi", "baska"],
    ];
    for (const kunye of [kararKunyesi, mevzuatKunyesi, rgKalemi]) {
      for (const [alan, deger] of kotu) {
        const zarf = zarfKur([kunye({ [alan]: deger })]);
        expect(Zarf.safeParse(zarf).success, `zod ${alan}=${JSON.stringify(deger)}`).toBe(false);
        expect(semaDogrula(zarf), `şema ${alan}=${JSON.stringify(deger)}`).toBe(false);
      }
    }
  });

  test("sonraki_bolum yalnız Resmî Gazete kaleminde ve tr:// adresi olarak geçer; null olabilir", () => {
    for (const [zarf, gecerli] of [
      [zarfKur([rgKalemi({ sonraki_bolum: "tr://rg/2026-12-19/1/b2" })]), true],
      [zarfKur([rgKalemi({ sonraki_bolum: null })]), true],
      [zarfKur([rgKalemi({ sonraki_bolum: "https://www.resmigazete.gov.tr/x" })]), false],
      [zarfKur([rgKalemi({ sonraki_bolum: 2 })]), false],
      [zarfKur([kararKunyesi({ sonraki_bolum: "tr://rg/2026-12-19/1/b2" })]), false],
    ] as const) {
      expect([Zarf.safeParse(zarf).success, semaDogrula(zarf)], JSON.stringify(zarf.sonuclar)).toEqual([gecerli, gecerli]);
    }
  });

  test("bilinmeyen künye alanı yine reddedilir (sıkılık korunur)", () => {
    expect(Zarf.safeParse(zarfKur([kararKunyesi({ arsiv_kolu: "x" })])).success).toBe(false);
    expect(semaDogrula(zarfKur([kararKunyesi({ arsiv_kolu: "x" })]))).toBe(false);
  });

  test("zod şeması üç künye tipinde de altı alanı taşır", () => {
    for (const sema of [Kunye, MevzuatKunye, RGKalemi]) for (const a of ALANLAR) expect(Object.keys(sema.shape), a).toContain(a);
  });

  test("enum kümeleri: zod sabitleri = şema = arşiv sabitleri", () => {
    const tanim = zarfSemasi.$defs;
    for (const tip of ["Kunye", "MevzuatKunye", "RGKalemi"]) {
      const p = tanim[tip].properties;
      for (const a of ALANLAR) expect(Object.keys(p), `${tip}.${a}`).toContain(a);
      expect(tanim[tip].required, tip).not.toEqual(expect.arrayContaining([...ALANLAR]));
      for (const a of ALANLAR) expect(tanim[tip].required, `${tip}.${a} zorunlu olmamalı`).not.toContain(a);
    }
    const uyeler = (ad: string): unknown[] => {
      const d = tanim[ad];
      return d.enum ?? d.anyOf?.[0]?.enum;
    };
    expect(uyeler("KaynakKolu")).toEqual([...KAYNAK_KOLLARI]);
    expect(uyeler("Tamlik")).toEqual([...TAMLIKLAR]);
    expect(uyeler("ResmiLinkTuru")).toEqual([...RESMI_LINK_TURLERI]);
    expect(uyeler("KunyeDogrulamaKaynagi")).toEqual([...KUNYE_DOGRULAMA_KAYNAKLARI]);
    // Arşiv modülünün SQL CHECK kümeleriyle aynı küme (tek kaynak).
    expect([...ARSIV_KAYNAK_KOLLARI]).toEqual([...KAYNAK_KOLLARI]);
    expect([...ARSIV_TAMLIKLAR]).toEqual([...TAMLIKLAR]);
  });
});

describe("uyarı kayıtları (Görev 12a ek 1 ve 2)", () => {
  test("üç arşiv kolu öneki gateway, şema ve ara.ts'te aynıdır", () => {
    expect([...ARSIV_KOLU_UYARI_ONEKLERI]).toEqual(["arsiv_kolu_hata/", "arsiv_kolu_atlandi/", "arsiv_kolu_kesildi/"]);
    for (const onek of ARSIV_KOLU_UYARI_ONEKLERI) {
      expect(BILINEN_UYARI_ONEKLERI, onek).toContain(onek);
      expect(zarfSemasi.$defs.Uyarilar["x-bilinen-onekler"], onek).toContain(onek);
    }
    expect(zarfSemasi.$defs.Uyarilar["x-bilinen-onekler"]).toEqual([...BILINEN_UYARI_ONEKLERI]);
  });

  test("arsivAra'nın ürettiği 15 uyarının hepsi kayıtlı bir önek altındadır", () => {
    expect(ARSIV_KOLU_UYARILARI).toHaveLength(15); // 15.: `arsiv_kolu_atlandi/okuma_kotasi` (son inceleme R1 I-1; önek zaten kayıtlıdır: yeni önek yok)
    expect(ARSIV_KOLU_UYARILARI).toContain("arsiv_kolu_atlandi/okuma_kotasi");
    for (const u of ARSIV_KOLU_UYARILARI) expect(BILINEN_UYARI_ONEKLERI.some((o) => u.startsWith(o)), u).toBe(true);
  });

  test("yeni sabit uyarılar kayıtlıdır: bayat_veri, sicak_tavan, takip_kaynak_kapali, tavan_denetimi_yapilamadi", () => {
    for (const u of ["bayat_veri", "sicak_tavan", "takip_kaynak_kapali", "tavan_denetimi_yapilamadi"]) {
      expect(BILINEN_UYARILAR, u).toContain(u);
      expect(zarfSemasi.$defs.Uyarilar.examples[0], u).toContain(u);
    }
    expect(zarfSemasi.$defs.Uyarilar.examples[0]).toEqual([...BILINEN_UYARILAR]);
  });

  test("underlying_norm_amended kayıtlıdır ve proceed_with_caveat verir", () => {
    expect(BILINEN_UYARILAR).toContain("underlying_norm_amended");
    expect(BILINEN_UYARILAR).toContain("madde_harfi_ayrilamaz"); // karsi_tez_tara'nın canlı kolu
    expect(zarfSemasi.$defs.Uyarilar.examples[0]).toContain("underlying_norm_amended");
    expect(ajanIpucu({ durum: "sonuc_var", kaynaklar_durumu: [{ kaynak: "arsiv", durum: "tamam", sebep: null, toplam: 1 }], uyari: ["underlying_norm_amended"] })).toBe("proceed_with_caveat");
  });

  test("bayat_veri ve arşiv kolu hata/kesildi uyarıları proceed_with_caveat verir; atlandi bilgi amaçlıdır", () => {
    expect(CAVEAT_UYARILARI).toContain("bayat_veri");
    const girdi = { durum: "sonuc_var" as const, kaynaklar_durumu: [{ kaynak: "arsiv", durum: "tamam" as const, sebep: null, toplam: 1 }] };
    expect(ajanIpucu({ ...girdi, uyari: ["bayat_veri"] })).toBe("proceed_with_caveat");
    expect(ajanIpucu({ ...girdi, uyari: ["arsiv_kolu_hata/fts"] })).toBe("proceed_with_caveat");
    for (const u of KARAR_KOLU_UYARILARI) expect(ajanIpucu({ ...girdi, uyari: [u] }), u).toBe("proceed_with_caveat"); // karar kolunun kendi uyarıları (künye, beklenmeyen, zaman_asimi)
    expect(ajanIpucu({ ...girdi, uyari: ["arsiv_kolu_kesildi/soguk"] })).toBe("proceed_with_caveat");
    expect(CAVEAT_UYARI_ONEKLERI).toEqual(expect.arrayContaining(["arsiv_kolu_hata/", "arsiv_kolu_kesildi/"]));
    expect(ajanIpucu({ ...girdi, uyari: ["arsiv_kolu_atlandi/soguk_tur"] })).toBe("auto_proceed");
    expect(ajanIpucu({ ...girdi, uyari: ["sicak_tavan"] })).toBe("auto_proceed");
  });
});

describe("katmanlama (Görev 12a düzeltme 1, M5)", () => {
  test("zarf.ts arşiv alt modüllerinden (R2/D1/paket bağımlı soğuk katman dahil) içe aktarma yapmaz; daireNormal tek kaynaktan", async () => {
    const kaynak = readFileSync(join(KOK, "gateway", "src", "zarf.ts"), "utf-8");
    expect(kaynak).not.toMatch(/from\s+["']\.\/arsiv\//);
    const ortak = await import("../../src/daire-normal");
    const soguk = await import("../../src/arsiv/soguk");
    expect(soguk.daireNormal).toBe(ortak.daireNormal); // `arsiv/soguk` yeniden dışa açar: eski içe aktarmalar aynı işlevi görür
    expect(soguk.DAIRE_NORMAL_SURUMU).toBe(ortak.DAIRE_NORMAL_SURUMU);
  });
});

describe("Görev 12b: eşleşen maddeler ve doğrulama kaynağı (isteğe bağlı, geriye uyumlu)", () => {
  const dogrulama = (ozel: Record<string, unknown> = {}) => ({
    tip: "dogrulama",
    atif: { tur: "karar", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2023/100", karar_no: "2024/200" },
    var: true,
    kunye_eslesir: true,
    alinti_eslesir: "bilinmiyor",
    yururlukte: "bilinmiyor",
    hata_kodu: null,
    resmi_link: null,
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
    ...ozel,
  });
  const MADDE = { madde_no: "5", tr_uri: "tr://kanun/6098/m5", alinti: "Kiracı kira bedelini ödemekle yükümlüdür.", skor: 0.0327 };

  test("MevzuatKunye.eslesen_maddeler: zod ve JSON Schema kabul eder, round-trip aynı kalır; alan zorunlu değildir", () => {
    for (const maddeler of [[MADDE], [{ ...MADDE, tr_uri: null, madde_no: "gecici_1" }], [], null]) {
      const zarf = zarfKur([mevzuatKunyesi({ eslesen_maddeler: maddeler })]);
      expect(Zarf.safeParse(zarf).success, JSON.stringify(Zarf.safeParse(zarf).error?.issues)).toBe(true);
      expect(semaDogrula(zarf), JSON.stringify(semaDogrula.errors)).toBe(true);
      expect((Zarf.parse(zarf).sonuclar[0] as Record<string, unknown>)["eslesen_maddeler"]).toEqual(maddeler);
    }
    const alansiz = zarfKur([mevzuatKunyesi()]);
    expect(Zarf.safeParse(alansiz).success).toBe(true);
    expect(semaDogrula(alansiz)).toBe(true);
    expect(zarfSemasi.$defs.MevzuatKunye.required).not.toContain("eslesen_maddeler");
    expect(Object.keys(MevzuatKunye.shape)).toContain("eslesen_maddeler");
  });

  test("eslesen_maddeler geçersiz biçimleri reddeder (zod ve şema)", () => {
    const kotu: unknown[] = [
      [{ ...MADDE, skor: -1 }],
      [{ ...MADDE, skor: "1" }],
      [{ ...MADDE, madde_no: 5 }],
      [{ ...MADDE, tr_uri: "https://ornek.test" }],
      [{ ...MADDE, alinti: null }],
      [{ ...MADDE, fazla: 1 }],
      [{ madde_no: "5", alinti: "x", skor: 1 }], // tr_uri zorunlu (null olabilir)
      "5",
    ];
    for (const m of kotu) {
      const zarf = zarfKur([mevzuatKunyesi({ eslesen_maddeler: m })]);
      expect(Zarf.safeParse(zarf).success, JSON.stringify(m)).toBe(false);
      expect(semaDogrula(zarf), JSON.stringify(m)).toBe(false);
    }
  });

  test("eslesen_maddeler yalnız mevzuat künyesindedir (karar ve rg künyesi kabul etmez)", () => {
    for (const k of [kararKunyesi({ eslesen_maddeler: [MADDE] }), rgKalemi({ eslesen_maddeler: [MADDE] })]) {
      expect(Zarf.safeParse(zarfKur([k])).success).toBe(false);
      expect(semaDogrula(zarfKur([k]))).toBe(false);
    }
  });

  test("DogrulamaSonucu.dogrulama_kaynagi: canli | arsiv | null kabul, başkası ret; alan zorunlu değil", () => {
    for (const d of ["canli", "arsiv", null]) {
      const zarf = zarfKur([dogrulama({ dogrulama_kaynagi: d })]);
      expect(Zarf.safeParse(zarf).success, String(d)).toBe(true);
      expect(semaDogrula(zarf), String(d)).toBe(true);
      expect((Zarf.parse(zarf).sonuclar[0] as Record<string, unknown>)["dogrulama_kaynagi"]).toBe(d);
    }
    const alansiz = zarfKur([dogrulama()]);
    expect(Zarf.safeParse(alansiz).success).toBe(true);
    expect(semaDogrula(alansiz)).toBe(true);
    for (const d of ["baska", "", 1, true]) {
      const zarf = zarfKur([dogrulama({ dogrulama_kaynagi: d })]);
      expect(Zarf.safeParse(zarf).success, String(d)).toBe(false);
      expect(semaDogrula(zarf), String(d)).toBe(false);
    }
    expect(zarfSemasi.$defs.DogrulamaSonucu.required).not.toContain("dogrulama_kaynagi");
    expect(zarfSemasi.$defs.DogrulamaSonucu.properties.dogrulama_kaynagi.anyOf).toEqual([{ $ref: "#/$defs/KunyeDogrulamaKaynagi" }, { type: "null" }]);
  });
});

describe("Görev 13: kaynak_saglik arşiv bölümü (isteğe bağlı, geriye uyumlu)", () => {
  const BOLUM = {
    sicak_parca: 215000,
    soguk_kunye: 11000000,
    vektor_bekleyen: 12,
    dlq: 0,
    gece_vektor: { imlec: 42, hata_sayaci: 3, atlanan: 1 },
    ice_aktarma: { durum: "tamam", dosya: 30, kunye: 900, guncelleme: "2026-12-21T04:00:00.000+03:00" },
    tohum: null,
    takip: {
      son_gun: "2026-12-20",
      son_ozet: { zaman: "2026-12-21T01:00:00.000Z", gun_ilk: "2026-12-20", gun_son: "2026-12-20", istek: 12, guncellenen: 3, tazelenen: 2, bekleyen: 2, uyarilar: { takip_ogen_atlandi: 1 } },
      bekleyen: 2,
      hatalar: { sayac: 2, atlanan: 1, bulunamayan: 0, kesilen: 0 },
      gunler_yok: ["2026-12-18"],
    },
    kota: {
      vektor_saklanan: { kullanilan: 1000, tavan: 290000 },
      d1_yazilan_satir: { kullanilan: 5000, tavan: 45000000 },
      vektor_sorgu_gunluk: { kullanilan: 0, tavan: 9600 },
      r2_bayt: { kullanilan: 1048576, tavan: 12884901888 },
      d1_okunan_satir: { kullanilan: 120000, tavan: 20000000000 },
      gomme_parca_aylik: { kullanilan: 3000, tavan: 1000000 },
    },
  };
  const saglik = (ozel: Record<string, unknown> = {}) => ({
    tip: "saglik",
    kaynak: "arsiv",
    saglik: "saglikli",
    son_kanarya: null,
    canli_toplam: null,
    payda_notu: null,
    arsiv: BOLUM,
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
    ...ozel,
  });

  test("zod ve JSON Schema arşiv bölümünü kabul eder; round-trip aynı kalır; kaynak ögesinde alan yoktur", () => {
    const zarf = zarfKur([saglik()]);
    expect(Zarf.safeParse(zarf).success, JSON.stringify(Zarf.safeParse(zarf).error?.issues)).toBe(true);
    expect(semaDogrula(zarf), JSON.stringify(semaDogrula.errors)).toBe(true);
    expect((Zarf.parse(zarf).sonuclar[0] as { arsiv: unknown }).arsiv).toEqual(BOLUM);
    // Alan isteğe bağlıdır: kaynak ögesi (arsiv yok) geçerlidir ve çıktıda `arsiv` anahtarı YOKTUR; null da kabul edilir.
    const { arsiv: _y, ...kaynakOgesi } = saglik({ kaynak: "bedesten" });
    for (const oge of [kaynakOgesi, saglik({ kaynak: "bedesten", arsiv: null })]) {
      const z = zarfKur([oge]);
      expect(Zarf.safeParse(z).success).toBe(true);
      expect(semaDogrula(z), JSON.stringify(semaDogrula.errors)).toBe(true);
    }
    expect(Object.keys(Zarf.parse(zarfKur([kaynakOgesi])).sonuclar[0] as object)).not.toContain("arsiv");
  });

  // Bozuk bir kota sayacı aracı düşürmez (Task 13 M-3): o kalem `null` olur, diğerleri aynen kalır. Üç şema (zod, JSON Schema, Python modeli) aynı yönde gevşer; `null` yalnız KALEM düzeyindedir
  // (kalem anahtarı yine zorunludur: "eksik kota kalemi" reddedilir; ölçü içinde `null` yoktur: aşağıdaki geçersiz örnekler).
  test("bozuk kota kalemi null olabilir (kalem başına): zod ve JSON Schema kabul eder, round-trip aynı kalır", () => {
    for (const kalem of ["vektor_saklanan", "d1_yazilan_satir", "vektor_sorgu_gunluk", "r2_bayt", "d1_okunan_satir", "gomme_parca_aylik"] as const) {
      const bolum = { ...BOLUM, kota: { ...BOLUM.kota, [kalem]: null } };
      const zarf = zarfKur([saglik({ arsiv: bolum })]);
      expect(Zarf.safeParse(zarf).success, `${kalem}: ${JSON.stringify(Zarf.safeParse(zarf).error?.issues)}`).toBe(true);
      expect(semaDogrula(zarf), `${kalem}: ${JSON.stringify(semaDogrula.errors)}`).toBe(true);
      expect((Zarf.parse(zarf).sonuclar[0] as { arsiv: unknown }).arsiv).toEqual(bolum);
    }
  });

  test.each([
    ["bilinmeyen üst alan", { ...BOLUM, metin: "gizli" }],
    ["kota ölçüsünde null alan", { ...BOLUM, kota: { ...BOLUM.kota, r2_bayt: { kullanilan: null, tavan: 2 } } }],
    ["eksik alan", (({ dlq: _d, ...k }) => k)(BOLUM)],
    ["negatif sayı", { ...BOLUM, sicak_parca: -1 }],
    ["kesirli sayı", { ...BOLUM, dlq: 1.5 }],
    ["metin sayı", { ...BOLUM, soguk_kunye: "5" }],
    ["eksik kota kalemi", { ...BOLUM, kota: { vektor_saklanan: BOLUM.kota.vektor_saklanan } }],
    ["eksik okunan satır kalemi (zorunlu: son inceleme R1 I-1)", { ...BOLUM, kota: (({ d1_okunan_satir: _o, ...k }) => k)(BOLUM.kota) }],
    ["eksik gömme kalemi (zorunlu: son inceleme R1 M-1)", { ...BOLUM, kota: (({ gomme_parca_aylik: _g, ...k }) => k)(BOLUM.kota) }],
    ["fazla kota kalemi", { ...BOLUM, kota: { ...BOLUM.kota, d1_bilinmeyen_kalem: { kullanilan: 0, tavan: 1 } } }],
    ["kota ölçüsünde fazla alan", { ...BOLUM, kota: { ...BOLUM.kota, r2_bayt: { kullanilan: 1, tavan: 2, donem_bas: "x" } } }],
    ["kota tavanı negatif", { ...BOLUM, kota: { ...BOLUM.kota, r2_bayt: { kullanilan: 1, tavan: -2 } } }],
    ["kota kullanılanı negatif", { ...BOLUM, kota: { ...BOLUM.kota, r2_bayt: { kullanilan: -1, tavan: 2 } } }],
    ["gece alanı eksik", { ...BOLUM, gece_vektor: { imlec: 1, hata_sayaci: 0 } }],
    ["iş durumunda iç içe değer", { ...BOLUM, tohum: { durum: "tamam", ic: { x: 1 } } }],
    ["takip tazelenen sayısı negatif", { ...BOLUM, takip: { ...BOLUM.takip, son_ozet: { ...BOLUM.takip.son_ozet, tazelenen: -1 } } }],
    ["takip uyarı sayısı negatif", { ...BOLUM, takip: { ...BOLUM.takip, son_ozet: { ...BOLUM.takip.son_ozet, uyarilar: { x: -1 } } } }],
  ])("geçersiz arşiv bölümü reddedilir (zod ve JSON Schema): %s", (_ad, bolum) => {
    const zarf = zarfKur([saglik({ arsiv: bolum })]);
    expect(Zarf.safeParse(zarf).success).toBe(false);
    expect(semaDogrula(zarf)).toBe(false);
  });

  test("kota kalemleri ve kota_yuzde_80: öneki gateway, şema ve Python'da aynıdır", () => {
    const kalemler = ["vektor_saklanan", "d1_yazilan_satir", "vektor_sorgu_gunluk", "r2_bayt", "d1_okunan_satir", "gomme_parca_aylik"];
    expect(Object.keys(zarfSemasi.$defs.ArsivSagligi.properties.kota.anyOf[0].properties)).toEqual(kalemler);
    expect(zarfSemasi.$defs.ArsivSagligi.properties.kota.anyOf[0].required).toEqual(kalemler);
    expect(BILINEN_UYARI_ONEKLERI).toContain("kota_yuzde_80:");
    expect(zarfSemasi.$defs.Uyarilar["x-bilinen-onekler"]).toContain("kota_yuzde_80:");
    // Operasyon bilgisidir: caveat değil.
    const girdi = { durum: "sonuc_var" as const, kaynaklar_durumu: [{ kaynak: "arsiv", durum: "tamam" as const, sebep: null, toplam: null }] };
    expect(ajanIpucu({ ...girdi, uyari: ["kota_yuzde_80:r2_bayt"] })).toBe("auto_proceed");
    expect(CAVEAT_UYARI_ONEKLERI).not.toContain("kota_yuzde_80:");
    // Zod şemasının kota kalemleri JSON Schema ile aynı sırada.
    expect(Object.keys(ArsivSagligi.shape.kota.unwrap().shape)).toEqual(kalemler);
  });
});
