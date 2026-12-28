// Sözleşme testleri (Task 1).
//
// `contract/fixtures/` altındaki el yazması fixture'lar zod şemalarına karşı doğrulanır.
// Aynı fixture'ları TR tarafında `adapters-tr/tests/test_zarf_sozlesme.py` hem pydantic'e
// hem JSON Schema'ya karşı doğrular; iki testin adları aynıdır.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, expectTypeOf, test } from "vitest";
import { ZodObject } from "zod";

import * as tipler from "../src/tipler";
import {
  AramaSonucu,
  Belge,
  BILINEN_UYARI_ONEKLERI,
  BILINEN_UYARILAR,
  BOLUM_DURUMLARI,
  BolumDurumu,
  DAYANAK_DURUMLARI,
  DayanakDurumu,
  DayanakMaddesi,
  DEGISIKLIK_KAPSAMLARI,
  DEGISIKLIK_KAYNAKLARI,
  DEGISIKLIK_TURLERI,
  DegisiklikNotu,
  DogrulamaSonucu,
  DOKTRIN_KAYNAKLARI,
  DoktrinKunyesi,
  TOPLU_ADAY_ARAMALARI,
  TOPLU_ARACLARI,
  TOPLU_KOSULARI,
  TOPLU_NEDENLERI,
  TopluAday,
  TopluDokum,
  TopluIs,
  HAM_B64_AZAMI_KARAKTER,
  HATA_KODLARI,
  HESAP_KARSILASTIRMA_DURUMLARI,
  HESAP_OKUMALARI,
  HesapSonucu,
  HTTP_SEBEBI_KALIBI,
  ILK_DERECE_KAYNAKLARI,
  IsciCevabi,
  KAPSAM_NOTLARI,
  KararDagilimi,
  KarsiTezKarari,
  KarsiTezSonucu,
  KONU_YERLERI,
  Kunye,
  KurumBelgesi,
  ResmiVeri,
  ProjeTakipSonucu,
  CezaTutariSonucu,
  TakipSonucu,
  TarihceSonucu,
  VERI_TURLERI,
  MaddeDugumu,
  METIN_DURUMLARI,
  MevzuatKunye,
  RESMI_LINK_KALIBI,
  RG_BICIMLERI,
  RGKalemi,
  SAGLIK_DEGERLERI,
  SaglikSonucu,
  SEBEPLER,
  SONUC_TURLERI,
  TARIH_KALIBI,
  YURURLUKTE_DEGERLERI,
  ZAMAN_KALIBI,
  KaynakNobeti,
  NOBET_DURUMLARI,
  NOBET_NEDENLERI,
  SAKLAMA_BIRIMLERI,
  SAKLAMA_DURUMLARI,
  SAKLAMA_ROLLERI,
  SaklamaKaydi,
  SaklamaSuresi,
  UYUM_TETIK_DURUMLARI,
  UyumSaklama,
  UyumDayanagi,
  UyumKuralGrubu,
  UyumKuralOzeti,
  UyumSonucu,
  UyumVeriYeri,
  UyumVeriYeriKurali,
  UyumVeriYeriFiltreDisi,
  UyumYukumlulugu,
  type CagriSonucu,
  type KaynakSonucu,
  type Sebep,
  type Sonuc,
} from "../src/tipler";
import { GOVDE_RESIM_UYARISI } from "../src/govde-resim";
import { HESAP_DURUMLARI, HESAP_NEDENLERI, SURE_SECENEKLERI, type HesapCiktisi } from "../src/hesap/tipler";
import {
  AGENT_ACTION_HINTLERI,
  BELGE_ROLLERI,
  BelgeGorunumu,
  DURUMLAR,
  KAYNAK_DURUMLARI,
  KaynakDurumu,
  Zarf,
} from "../src/zarf";

import { CELISKI_TARAMALARI, DONEN_DURUMLAR, KURAL_ALANLARI, PROFIL_ALANLARI, VERI_YERLERI } from "../src/uyum/tipler";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SEMALAR = join(KOK, "contract", "schemas");
const FIXTURELAR = join(KOK, "contract", "fixtures");

const BEKLENEN_GECERLI_ZARF = [
  "gecerli_belgeli",
  "gecerli_ceza_tutari",
  "gecerli_hesap",
  "gecerli_karisik_tipler",
  "gecerli_karsi_tez",
  "gecerli_kaynak_aktif_degil",
  "gecerli_kaynak_erisilemedi",
  "gecerli_kaynak_kapali",
  "gecerli_kurum_belgesi",
  "gecerli_proje_takip",
  "gecerli_resmi_veri",
  "gecerli_rg_bolumu",
  "gecerli_sonuc_var",
  "gecerli_sonuc_yok",
  "gecerli_takip",
  "gecerli_tarihce",
  "gecerli_toplu",
  "gecerli_toplu_erisilemedi",
  "gecerli_toplu_kayit_gelmedi",
  "gecerli_toplu_kurum_belgesi",
  "gecerli_uyum",
  "gecerli_uyum_saklama",
  "gecerli_yakin_maddeler",
];
const BEKLENEN_GECERSIZ_ZARF = [
  "gecersiz_erisilemedi_icerikli",
  "gecersiz_hata_icerikte",
  "gecersiz_hesap_nedensiz",
  "gecersiz_kurum_belgesi_linksiz",
  "gecersiz_resmi_linksiz_karar",
  "gecersiz_sonuc_yok_sebepli",
  "gecersiz_toplu_dokumsuz",
  "gecersiz_yakin_madde_adressiz",
  "gecersiz_yakin_madde_bos_madde",
  "gecersiz_yakin_madde_bos_soz",
  "gecersiz_yakin_madde_kanun_bicimi",
  "gecersiz_yakin_maddeler_erisilemedi",
];
const BEKLENEN_ISCI = ["arama", "belge", "hata"];

// --- yardımcılar ----------------------------------------------------------------------

type Json = any;

const json = (yol: string): Json => JSON.parse(readFileSync(yol, "utf-8"));
const fixture = (klasor: string, ad: string): Json => json(join(FIXTURELAR, klasor, `${ad}.json`));
const fixtureAdlari = (klasor: string, onek = ""): string[] =>
  readdirSync(join(FIXTURELAR, klasor))
    .filter((d) => d.endsWith(".json") && d.startsWith(onek))
    .map((d) => d.slice(0, -".json".length))
    .sort();
const klon = <T>(v: T): T => structuredClone(v);

const zarfKabul = (veri: unknown): boolean => Zarf.safeParse(veri).success;
const isciKabul = (veri: unknown): boolean => IsciCevabi.safeParse(veri).success;

function zarfGecerliOlmali(veri: unknown, bilgi = ""): void {
  const sonuc = Zarf.safeParse(veri);
  if (!sonuc.success) throw new Error(`zod reddetti ${bilgi}: ${sonuc.error.message}`);
}

function zarfGecersizOlmali(veri: unknown, bilgi = ""): void {
  expect(zarfKabul(veri), `zod kabul etti ${bilgi}`).toBe(false);
}

// --- fixture kümesi -------------------------------------------------------------------

test("test_fixture_kumesi_tamam", () => {
  expect(fixtureAdlari("zarf", "gecerli_")).toEqual(BEKLENEN_GECERLI_ZARF);
  expect(fixtureAdlari("zarf", "gecersiz_")).toEqual(BEKLENEN_GECERSIZ_ZARF);
  expect(fixtureAdlari("isci")).toEqual(BEKLENEN_ISCI);
});

// --- brief'in yedi testi --------------------------------------------------------------

test("test_gecerli_fixturelar_dogrulanir", () => {
  for (const ad of BEKLENEN_GECERLI_ZARF) {
    const veri = fixture("zarf", ad);
    zarfGecerliOlmali(veri, ad);
    // Çıktı yeniden verilince aynı sonuç gelmelidir (varsayılanlar tamamlanmıştır).
    const ilk = Zarf.parse(veri);
    expect(Zarf.parse(JSON.parse(JSON.stringify(ilk))), `zarf/${ad} bir ayrıştırmada değişiyor`).toEqual(ilk);
  }
  for (const ad of BEKLENEN_ISCI) {
    const veri = fixture("isci", ad);
    const sonuc = IsciCevabi.safeParse(veri);
    if (!sonuc.success) throw new Error(`zod reddetti isci/${ad}: ${sonuc.error.message}`);
    expect(IsciCevabi.parse(JSON.parse(JSON.stringify(sonuc.data)))).toEqual(sonuc.data);
  }
});

test("test_gecersiz_fixturelar_reddedilir", () => {
  for (const ad of BEKLENEN_GECERSIZ_ZARF) zarfGecersizOlmali(fixture("zarf", ad), ad);
});

test("test_kaynak_erisilemedi_sebepsiz_reddedilir", () => {
  const temel = fixture("zarf", "gecerli_kaynak_erisilemedi");
  zarfGecerliOlmali(temel);

  const sebepsiz = klon(temel);
  delete sebepsiz.sebep;
  zarfGecersizOlmali(sebepsiz, "sebep yok");

  for (const bos of [null, ""]) {
    const veri = klon(temel);
    veri.sebep = bos;
    zarfGecersizOlmali(veri, `sebep=${JSON.stringify(bos)}`);
  }

  // ⇔ : sebep kaynak_erisilemedi dışındaki hiçbir durumda bulunamaz.
  for (const durum of ["sonuc_var", "sonuc_yok"]) {
    const veri = fixture("zarf", `gecerli_${durum}`);
    veri.sebep = "zaman_asimi";
    zarfGecersizOlmali(veri, `${durum} + sebep`);
  }
});

test("test_kaynak_erisilemedi_icerikli_reddedilir", () => {
  // Hata metni asla içerik olmaz: kaynak_erisilemedi ⇒ sonuclar ve belgeler boş.
  const temel = fixture("zarf", "gecerli_kaynak_erisilemedi");
  expect(temel.sonuclar).toEqual([]);
  expect(temel.belgeler).toEqual([]);
  zarfGecerliOlmali(temel);

  const belgeli = klon(temel);
  belgeli.belgeler = fixture("zarf", "gecerli_belgeli").belgeler;
  zarfGecersizOlmali(belgeli, "kaynak_erisilemedi + belgeler dolu");

  const sonuclu = klon(temel);
  sonuclu.sonuclar = fixture("zarf", "gecerli_sonuc_var").sonuclar;
  zarfGecersizOlmali(sonuclu, "kaynak_erisilemedi + sonuclar dolu");

  // Kısmi başarı üst düzeyde sonuc_var'dır; erişilemeyen kaynak kaynaklar_durumu'nda görünür.
  const kismi = fixture("zarf", "gecerli_karisik_tipler");
  expect(kismi.durum).toBe("sonuc_var");
  expect(kismi.kaynaklar_durumu.some((k: Json) => k.durum === "erisilemedi")).toBe(true);
  zarfGecerliOlmali(kismi);
});

test("test_sonuc_var_bos_sonuclar_reddedilir", () => {
  const veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar = [];
  zarfGecersizOlmali(veri, "sonuc_var, sonuclar ve belgeler boş");

  // belgeler doluysa sonuclar boş olabilir (getir araçları)...
  const belgeli = fixture("zarf", "gecerli_belgeli");
  expect(belgeli.sonuclar).toEqual([]);
  expect(belgeli.belgeler.length).toBeGreaterThan(0);
  zarfGecerliOlmali(belgeli);
  // ...ikisi de boşalırsa reddedilir.
  belgeli.belgeler = [];
  zarfGecersizOlmali(belgeli, "belgeli, belgeler boşaltıldı");

  // sonuc_yok ⇒ ikisi de boş.
  const yokSonuclu = fixture("zarf", "gecerli_sonuc_yok");
  yokSonuclu.sonuclar = fixture("zarf", "gecerli_sonuc_var").sonuclar;
  zarfGecersizOlmali(yokSonuclu, "sonuc_yok + sonuclar dolu");
  const yokBelgeli = fixture("zarf", "gecerli_sonuc_yok");
  yokBelgeli.belgeler = fixture("zarf", "gecerli_belgeli").belgeler;
  zarfGecersizOlmali(yokBelgeli, "sonuc_yok + belgeler dolu");
});

test("test_kapsam_notu_bilinmeyen_deger_reddedilir", () => {
  for (const deger of ["kamuya_acik_kaynak_yok", "secki", "kaynak_kapali", null]) {
    const veri = fixture("zarf", "gecerli_sonuc_var");
    veri.kapsam_notu = deger;
    zarfGecerliOlmali(veri, `kapsam_notu=${JSON.stringify(deger)}`);
  }
  for (const deger of ["baska", "", "SECKI", 1]) {
    const veri = fixture("zarf", "gecerli_sonuc_var");
    veri.kapsam_notu = deger;
    zarfGecersizOlmali(veri, `kapsam_notu=${JSON.stringify(deger)}`);
  }
});

test("test_dogrulama_sonucu_resmi_linksiz_gecerli", () => {
  const dogrulama: Json = {
    tip: "dogrulama",
    atif: { mahkeme: "Yargıtay", esas_no: "2026/6327" },
    var: "bilinmiyor",
    kunye_eslesir: "bilinmiyor",
    alinti_eslesir: "bilinmiyor",
    yururlukte: "bilinmiyor",
  };
  expect("resmi_link" in dogrulama).toBe(false);
  const veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar = [dogrulama];
  zarfGecerliOlmali(veri, "doğrulama, resmi_link yok");
  expect(Zarf.parse(veri).sonuclar[0]?.tip).toBe("dogrulama");

  // resmi_link ve hata_kodu isteğe bağlıdır (yok ya da null).
  dogrulama.resmi_link = null;
  dogrulama.hata_kodu = null;
  zarfGecerliOlmali(veri, "doğrulama, resmi_link null");

  // Ama enum'lar sıkıdır.
  for (const [alan, deger] of [
    ["var", "belki"],
    ["yururlukte", "iptal"],
    ["hata_kodu", "bilinmeyen"],
  ] as const) {
    const kotu = klon(dogrulama);
    kotu[alan] = deger;
    veri.sonuclar = [kotu];
    zarfGecersizOlmali(veri, `${alan}=${deger}`);
  }
});

test("test_isci_hata_cevabi_dogrulanir", () => {
  const veri = fixture("isci", "hata");
  const sonuc = IsciCevabi.safeParse(veri);
  expect(sonuc.success).toBe(true);
  expect(sonuc.data).toEqual({ hata: { sebep: "hiz_siniri", ayrinti: "Retry-After: 120", retry_after_sn: 120 } });

  // ayrinti ve retry_after_sn isteğe bağlıdır; http_<kod> geçerli sebeptir.
  const sade = IsciCevabi.safeParse({ hata: { sebep: "http_503" } });
  expect(sade.success).toBe(true);
  expect(sade.data).toEqual({ hata: { sebep: "http_503", ayrinti: null, retry_after_sn: null } });

  const kotuler: Record<string, unknown> = {
    sebepsiz: { hata: { ayrinti: "x" } },
    "bilinmeyen sebep": { hata: { sebep: "bilinmiyor" } },
    "negatif retry": { hata: { sebep: "hiz_siniri", retry_after_sn: -1 } },
    "metin retry": { hata: { sebep: "hiz_siniri", retry_after_sn: "120" } },
    "hem sonuc hem hata": { sonuc: {}, hata: { sebep: "tls" } },
    "ikisi de yok": {},
    "sonuc null": { sonuc: null },
    "hata null": { hata: null },
    "fazladan alan": { hata: { sebep: "tls" }, ek: 1 },
  };
  for (const [ad, kotu] of Object.entries(kotuler)) expect(isciKabul(kotu), ad).toBe(false);
});

// --- ek davranış testleri -------------------------------------------------------------

test("test_isci_sonuc_govdesi_dogru_modele_cozulur", () => {
  const arama = IsciCevabi.parse(fixture("isci", "arama"));
  if (!("sonuc" in arama)) throw new Error("arama çözülemedi");
  expect(AramaSonucu.parse(arama.sonuc).ogeler[0]?.tip).toBe("karar");

  const belge = IsciCevabi.parse(fixture("isci", "belge"));
  if (!("sonuc" in belge)) throw new Error("belge çözülemedi");
  expect(Belge.safeParse(belge.sonuc).success).toBe(true);
  expect((belge.sonuc as { kunye: unknown }).kunye).toBeNull();

  // `object` kolu: arama/belge olmayan işlemlerin gövdesi (ör. kanarya, sağlık).
  const serbest = { sonuc: { herhangi: ["bir", "gövde"] } };
  expect(IsciCevabi.parse(serbest)).toEqual(serbest);
  expect(isciKabul({ sonuc: ["dizi", "olamaz"] })).toBe(false);
});

test("test_arama_sonucu_guncelleme_tarihi (F7: kaynağın metni son yazdığı gün; yalnız madde_agaci doldurur)", () => {
  const arama = { ogeler: [], toplam: 0, uyarilar: [] };
  expect(AramaSonucu.parse(arama)).toEqual(arama); // yoksa çıktıya yazılmaz
  for (const gun of ["2025-05-13", null]) expect(AramaSonucu.parse({ ...arama, guncelleme_tarihi: gun })).toEqual({ ...arama, guncelleme_tarihi: gun });
  for (const kotu of ["13/5/2025", "2025-02-30", "2025-05-13T06:52:30.000+00:00", 20250513]) expect(AramaSonucu.safeParse({ ...arama, guncelleme_tarihi: kotu }).success, String(kotu)).toBe(false);
});

test("test_arama_sonucu_okunamayan_satir (Tur 18: sayılan ama verilemeyen satır; eksik yoksa yazılmaz)", () => {
  const ajv = new Ajv2020({ strict: false, validateFormats: false });
  const sema = json(join(SEMALAR, "zarf.schema.json"));
  const semaKabul = ajv.addSchema(sema).compile({ $ref: `${sema.$id}#/$defs/AramaSonucu` });
  const arama = { ogeler: [], toplam: 0, uyarilar: [] };
  expect(AramaSonucu.parse(arama)).not.toHaveProperty("okunamayan_satir");
  for (const [n, gecerli] of [[1, true], [162, true], [0, false], [-1, false], [1.5, false], ["1", false], [null, false]] as const) {
    const veri = { ...arama, okunamayan_satir: n };
    expect([AramaSonucu.safeParse(veri).success, semaKabul(veri)], String(n)).toEqual([gecerli, gecerli]);
  }
});

test("test_arama_sonucu_okunamayan_adlar (en çok beş kısa dosya adı; bağlantı kuracak karakter yok; yoksa yazılmaz)", () => {
  const ajv = new Ajv2020({ strict: false, validateFormats: false });
  const sema = json(join(SEMALAR, "zarf.schema.json"));
  const semaKabul = ajv.addSchema(sema).compile({ $ref: `${sema.$id}#/$defs/AramaSonucu` });
  const arama = { ogeler: [], toplam: 0, uyarilar: [], okunamayan_satir: 6 };
  expect(AramaSonucu.parse(arama)).not.toHaveProperty("okunamayan_adlar");
  const ad = "20261218-1-1.pdf";
  for (const [adlar, gecerli] of [[[ad], true], [Array(5).fill(ad), true], [["x".repeat(80)], true], [[], false], [Array(6).fill(ad), false], [["x".repeat(81)], false], [["a b"], false], [["ğ.htm"], false], [["20261218_dosyalar/20261218-3.htm"], true], [["20261218%09-3.htm"], true], [["a](b"], false], [["<b>"], false], [["a`b"], false], [["a|b"], false], [["a:b"], false], [["a//b"], false], [["//a"], false], [["a/b/"], true], [[""], false], [[1], false], [ad, false], [null, false]] as const) {
    const veri = { ...arama, okunamayan_adlar: adlar };
    expect([AramaSonucu.safeParse(veri).success, semaKabul(veri)], JSON.stringify(adlar)).toEqual([gecerli, gecerli]);
  }
});

test("test_alan_kumeleri_sema_ve_model_ayni (şemadaki nesne tanımı ile aynı adlı zod nesnesi aynı alanları taşır)", () => {
  // `MevzuatKunye`den türer ve onun arşiv alanlarını da alır; şema onları saymaz.
  const bilinen = { UyumIsaretcisi: ["alinma_zamani", "arsiv_skoru", "dogrulama_kaynagi", "eslesen_maddeler", "kaynak_kolu", "resmi_link_turu", "tamlik"] };
  const farklar: Record<string, string[]> = {};
  const bakilan: string[] = [];
  const modeller: Record<string, unknown> = { ...tipler };
  for (const [ad, tanim] of Object.entries<{ properties?: object }>(json(join(SEMALAR, "zarf.schema.json")).$defs)) {
    const model = modeller[ad];
    if (tanim.properties === undefined || !(model instanceof ZodObject)) continue;
    bakilan.push(ad);
    const [sema, zod] = [Object.keys(tanim.properties), Object.keys(model.shape)];
    const fark = [...sema.filter((a) => !zod.includes(a)), ...zod.filter((a) => !sema.includes(a))].sort();
    if (fark.length > 0) farklar[ad] = fark;
  }
  expect(bakilan).toContain("AramaSonucu");
  expect(bakilan.length).toBeGreaterThan(40);
  expect(farklar).toEqual(bilinen);
});

test("test_sonuc_tipleri_tip_alanina_gore_ayrilir", () => {
  const sonuclar = Zarf.parse(fixture("zarf", "gecerli_karisik_tipler")).sonuclar;
  expect(sonuclar.map((s) => s.tip)).toEqual([
    "karar",
    "karar",
    "mevzuat",
    "rg",
    "rg",
    "madde_dugumu",
    "dogrulama",
    "dogrulama",
    "saglik",
    "karar",
    "saglik", // kaynak: "arsiv" (Görev 13): arşiv bölümünü taşıyan sağlık ögesi
  ]);
  // her tip kendi şemasından geçer (tip → şema eşlemesi)
  const sema = {
    karar: Kunye,
    mevzuat: MevzuatKunye,
    rg: RGKalemi,
    kurum_belgesi: KurumBelgesi,
    madde_dugumu: MaddeDugumu,
    dogrulama: DogrulamaSonucu,
    saglik: SaglikSonucu,
    uyum: UyumSonucu,
    karsi_tez: KarsiTezSonucu,
    hesap: HesapSonucu,
    ceza_tutari: CezaTutariSonucu,
    toplu_is: TopluIs,
    resmi_veri: ResmiVeri,
    tarihce: TarihceSonucu,
    takip: TakipSonucu,
    proje_takip: ProjeTakipSonucu,
  } as const;
  for (const s of sonuclar) expect(sema[s.tip].safeParse(s).success, s.tip).toBe(true);

  // özyinelemeli madde ağacı
  const agac = sonuclar[5];
  if (agac?.tip !== "madde_dugumu") throw new Error("madde ağacı bekleniyordu");
  expect(agac.cocuklar[0]?.madde_no).toBe("5");

  // `atif` serbest kayıttır: metinden ayıklanan atıf çıkarıldığı sözü de taşır (`kunye_dogrula`).
  const dogrulama = sonuclar[7];
  if (dogrulama?.tip !== "dogrulama") throw new Error("doğrulama bekleniyordu");
  expect(dogrulama.atif["metindeki"]).toBe("KVKK m. 5");

  // AYM bireysel başvuru künyesinde karar_no null olabilir.
  const aym = sonuclar[9];
  if (aym?.tip !== "karar") throw new Error("künye bekleniyordu");
  expect([aym.tur, aym.karar_no]).toEqual(["AYM_BIREYSEL", null]);

  // `es_kimlikler` varsayılanı boş listedir; ayrılmış alanlar null'dır.
  const veri = fixture("zarf", "gecerli_sonuc_var");
  delete veri.sonuclar[0].es_kimlikler;
  const kunye = Zarf.parse(veri).sonuclar[0];
  if (kunye?.tip !== "karar") throw new Error("künye bekleniyordu");
  expect(kunye.es_kimlikler).toEqual([]);
  expect([kunye.validity_signal, kunye.bayatlik, kunye.consensus_signal]).toEqual([null, null, null]);
});

test.each(["karar", "mevzuat", "rg"])("test_resmi_link_karar_mevzuat_rg_icin_zorunlu %s", (tip) => {
  const ornek = fixture("zarf", "gecerli_karisik_tipler").sonuclar.find((s: Json) => s.tip === tip);
  expect(ornek.resmi_link).toBeTruthy();
  const vakalar: [string, unknown][] = [
    ["yok", undefined],
    ["null", null],
    ["bos", ""],
    ["bosluk", "   "],
    ["sekme_satir", "\t\n "],
  ];
  for (const [ad, deger] of vakalar) {
    const kotu = klon(ornek);
    if (ad === "yok") delete kotu.resmi_link;
    else kotu.resmi_link = deger;
    const veri = fixture("zarf", "gecerli_sonuc_var");
    veri.sonuclar = [kotu];
    zarfGecersizOlmali(veri, `${tip}: resmi_link ${ad}`);
  }
});

test.each([
  ["insan_dogrulamasi", true],
  ["izin_bekliyor", true],
  ["http_404", true],
  ["http_429", true],
  ["http_42", false],
  ["http_4290", false],
  ["http_", false],
  ["http_abc", false],
  ["zaman asimi", false],
  ["bilinmeyen_sebep", false],
] as const)("test_sebep_degerleri %s", (sebep, gecerli) => {
  const veri = fixture("zarf", "gecerli_kaynak_erisilemedi");
  veri.sebep = sebep;
  veri.kaynaklar_durumu[0].sebep = sebep;
  expect(zarfKabul(veri)).toBe(gecerli);
});

test("test_ayrilmis_alanlar_asama1de_yalniz_null", () => {
  const veri = fixture("zarf", "gecerli_sonuc_var");
  for (const alan of ["validity_signal", "bayatlik", "consensus_signal"]) {
    const dolu = alan === "bayatlik" ? { gun: 3 } : "valid";
    // Zarf düzeyi
    const temiz = klon(veri);
    temiz[alan] = null;
    zarfGecerliOlmali(temiz, `zarf.${alan}=null`);
    const zarfDolu = klon(veri);
    zarfDolu[alan] = dolu;
    zarfGecersizOlmali(zarfDolu, `zarf.${alan} dolu`);
    // Sonuç düzeyi
    const sonucDolu = klon(veri);
    sonucDolu.sonuclar[0][alan] = dolu;
    zarfGecersizOlmali(sonucDolu, `kunye.${alan} dolu`);
  }
});

test("test_bilinmeyen_alan_reddedilir", () => {
  let veri = fixture("zarf", "gecerli_sonuc_var");
  veri.fazladan = 1;
  zarfGecersizOlmali(veri, "zarfta fazladan alan");

  veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar[0].fazladan = 1;
  zarfGecersizOlmali(veri, "künyede fazladan alan");

  veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar[0].tip = "bilinmeyen_tip";
  zarfGecersizOlmali(veri, "bilinmeyen tip");
});

test("test_takvim_disi_tarih_ve_zaman_reddedilir", () => {
  let veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar[0].karar_tarihi = "2026-02-30";
  zarfGecersizOlmali(veri, "karar_tarihi 30 Şubat");

  veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar[0].karar_tarihi = "12.11.2026";
  zarfGecersizOlmali(veri, "karar_tarihi GG.AA.YYYY");

  for (const zaman of [
    "2026-12-19T10:00:00Z",
    "2026-12-19T10:00:00+00:00",
    "2026-12-19T10:00:00",
    "2026-12-19",
    "2026-12-19T10:00:00+03:00 ",
  ]) {
    veri = fixture("zarf", "gecerli_sonuc_var");
    veri.olcum_zamani = zaman;
    zarfGecersizOlmali(veri, `olcum_zamani=${zaman}`);
  }

  veri = fixture("zarf", "gecerli_sonuc_var");
  veri.olcum_zamani = "2026-02-30T10:00:00+03:00";
  zarfGecersizOlmali(veri, "olcum_zamani 30 Şubat");
});

test("test_zaman_kesirli_saniye_1_6_hane", () => {
  // 1–6 haneli kesir kabul edilir (Python isoformat() mikrosaniye yazar); saat dilimi yalnız +03:00.
  for (const kesir of ["", ".1", ".12", ".123", ".1234", ".12345", ".123456"]) {
    const veri = fixture("zarf", "gecerli_sonuc_var");
    veri.olcum_zamani = `2026-12-19T10:00:00${kesir}+03:00`;
    zarfGecerliOlmali(veri, `kesir=${JSON.stringify(kesir)}`);
  }
  for (const kesir of [".", ".1234567"]) {
    const veri = fixture("zarf", "gecerli_sonuc_var");
    veri.olcum_zamani = `2026-12-19T10:00:00${kesir}+03:00`;
    zarfGecersizOlmali(veri, `kesir=${JSON.stringify(kesir)}`);
  }
});

test("test_kunye_karar_no_bos_olabilir_esas_no_olamaz", () => {
  let veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar[0].karar_no = null;
  zarfGecerliOlmali(veri, "karar_no null");
  const kunye = Zarf.parse(veri).sonuclar[0];
  expect(kunye?.tip === "karar" && kunye.karar_no).toBeNull();

  delete veri.sonuclar[0].karar_no;
  zarfGecerliOlmali(veri, "karar_no yok");

  veri = fixture("zarf", "gecerli_sonuc_var");
  veri.sonuclar[0].karar_no = 5;
  zarfGecersizOlmali(veri, "karar_no tamsayı");

  for (const kotu of [null, "yok"]) {
    veri = fixture("zarf", "gecerli_sonuc_var");
    if (kotu === "yok") delete veri.sonuclar[0].esas_no;
    else veri.sonuclar[0].esas_no = null;
    zarfGecersizOlmali(veri, `esas_no ${kotu}`);
  }
});

test("test_tipler_siki_donusum_yok", () => {
  // `"1"` tamsayı, `"true"` bool, `true` tamsayı sayılmaz; üç uygulama da aynı kararı verir.
  const karisik = fixture("zarf", "gecerli_karisik_tipler");
  const vakalar: [(string | number)[], unknown][] = [
    [["toplam"], "9"],
    [["toplam"], 9.5],
    [["toplam"], -1],
    [["kaynaklar_durumu", 0, "toplam"], "2"],
    [["sonuclar", 3, "mukerrer"], true],
    [["sonuclar", 3, "sira"], "1"],
    [["sonuclar", 6, "var"], "true"],
    [["sonuclar", 6, "var"], 1],
    [["sonuclar", 8, "canli_toplam"], "1234"],
    [["sonuclar", 0, "es_kimlikler"], "tek-dizge"],
  ];
  expect(vakalar).toHaveLength(10);
  for (const [yol, deger] of vakalar) {
    const veri = klon(karisik);
    let hedef = veri;
    for (const anahtar of yol.slice(0, -1)) hedef = hedef[anahtar];
    hedef[yol[yol.length - 1] as string | number] = deger;
    zarfGecersizOlmali(veri, `${yol.join(".")}=${JSON.stringify(deger)}`);
  }
  zarfGecerliOlmali(karisik);
});

test("test_belge_ham_b64_tavani", () => {
  // IsciCevabi.sonuc'un `object` kolu bozuk bir Belge'yi de taşıyabileceğinden Belge doğrudan sınanır.
  const belge = fixture("isci", "belge").sonuc;
  const kabul = (veri: unknown): boolean => Belge.safeParse(veri).success;

  expect(kabul(belge)).toBe(true);
  belge.ham_b64 = "A".repeat(HAM_B64_AZAMI_KARAKTER);
  expect(kabul(belge)).toBe(true);
  belge.ham_b64 = "A".repeat(HAM_B64_AZAMI_KARAKTER + 1);
  expect(kabul(belge)).toBe(false);
  belge.ham_b64 = null;
  expect(kabul(belge)).toBe(true);
  for (const kotuSha of ["XYZ", "B".repeat(64), "a".repeat(63)]) {
    expect(kabul({ ...belge, ham_sha256: kotuSha }), kotuSha).toBe(false);
  }
});

// --- enum'lar: şema ⇄ sabitler ⇄ zod şemaları -------------------------------------------

type Hazirla = (deger: unknown) => Json;
type Yol = (string | number)[];

const semaYolu = (yol: Yol): Json =>
  yol.reduce((dugum: Json, anahtar) => dugum[anahtar], json(join(SEMALAR, "zarf.schema.json")));

const durumZarfi: Hazirla = (deger) => {
  const veri = fixture("zarf", (DURUMLAR as readonly unknown[]).includes(deger) ? `gecerli_${deger}` : "gecerli_sonuc_var");
  veri.durum = deger;
  return veri;
};

const sebepZarfi: Hazirla = (deger) => {
  const veri = fixture("zarf", "gecerli_kaynak_erisilemedi");
  veri.sebep = deger;
  veri.kaynaklar_durumu[0].sebep = deger;
  return veri;
};

/** `fixtureAdi` fixture'ında `yol` konumundaki alana değer yazan hazırlayıcı. */
const icAlan =
  (fixtureAdi: string, ...yol: Yol): Hazirla =>
  (deger) => {
    const veri = fixture("zarf", fixtureAdi);
    let hedef = veri;
    for (const anahtar of yol.slice(0, -1)) hedef = hedef[anahtar];
    hedef[yol[yol.length - 1] as string | number] = deger;
    return veri;
  };

/** Zod şemasının (nullable/default sarmalları açılarak) enum üyeleri. */
function enumUyeleri(sema: unknown): readonly unknown[] {
  let dugum = sema as Json;
  for (let i = 0; i < 5 && dugum && !("options" in dugum); i++) dugum = dugum.unwrap?.();
  if (!dugum || !("options" in dugum)) throw new Error("enum şeması açılamadı");
  return dugum.options;
}

interface EnumVakasi {
  ad: string;
  semaYolu: Yol;
  sabit: readonly string[];
  zod: unknown; // sebep için yok (özel doğrulayıcı)
  hazirla: Hazirla;
}

/** İlk toplu iş satırına alan yazar: `kosu` ile `neden` birlikte değişir (yarım iş neden ister, tam iş taşımaz). */
const topluSatiri = (ek: Json): Json => {
  const veri = fixture("zarf", "gecerli_toplu");
  Object.assign(veri.sonuclar[0], ek);
  if (ek.kosu === "yarim") Object.assign(veri.dokum, { tam: 5, yarim: 2 }); // satır dökümde de sayılır
  return veri;
};

/** Fixture'daki tek yarım satır (k4) tam koşmuş olur: dökümünde yarım iş olmayan vakalar içindir. */
const yarimsiz = (veri: Json): Json => {
  Object.assign(veri.sonuclar[5], { kosu: "tam", neden: null });
  return veri;
};

const KARSI_TEZ_MADDESI: Yol = ["sonuclar", 0, "sonuc_gruplari", "veri", "gruplar", 0, "kararlar", 0, "dayanak_durumu", "maddeler", 0];

const ENUM_VAKALARI: EnumVakasi[] = [
  { ad: "durum", semaYolu: ["properties", "durum", "enum"], sabit: DURUMLAR, zod: Zarf.shape.durum, hazirla: durumZarfi },
  { ad: "sebep", semaYolu: ["$defs", "Sebep", "anyOf", 0, "enum"], sabit: SEBEPLER, zod: null, hazirla: sebepZarfi },
  {
    ad: "kapsam_notu",
    semaYolu: ["$defs", "KapsamNotu", "enum"],
    sabit: KAPSAM_NOTLARI,
    zod: Zarf.shape.kapsam_notu,
    hazirla: icAlan("gecerli_sonuc_var", "kapsam_notu"),
  },
  {
    ad: "agent_action_hint",
    semaYolu: ["properties", "agent_action_hint", "enum"],
    sabit: AGENT_ACTION_HINTLERI,
    zod: Zarf.shape.agent_action_hint,
    hazirla: icAlan("gecerli_sonuc_var", "agent_action_hint"),
  },
  {
    ad: "ilk_derece_kaynagi",
    semaYolu: ["$defs", "Kunye", "properties", "ilk_derece_kaynagi", "enum"],
    sabit: ILK_DERECE_KAYNAKLARI,
    zod: Kunye.shape.ilk_derece_kaynagi,
    hazirla: icAlan("gecerli_sonuc_var", "sonuclar", 0, "ilk_derece_kaynagi"),
  },
  {
    ad: "yururlukte",
    semaYolu: ["$defs", "DogrulamaSonucu", "properties", "yururlukte", "enum"],
    sabit: YURURLUKTE_DEGERLERI,
    zod: DogrulamaSonucu.shape.yururlukte,
    hazirla: icAlan("gecerli_karisik_tipler", "sonuclar", 6, "yururlukte"),
  },
  {
    ad: "hata_kodu",
    semaYolu: ["$defs", "DogrulamaSonucu", "properties", "hata_kodu", "enum"],
    sabit: HATA_KODLARI,
    zod: DogrulamaSonucu.shape.hata_kodu,
    hazirla: icAlan("gecerli_karisik_tipler", "sonuclar", 7, "hata_kodu"),
  },
  {
    ad: "saglik",
    semaYolu: ["$defs", "SaglikSonucu", "properties", "saglik", "enum"],
    sabit: SAGLIK_DEGERLERI,
    zod: SaglikSonucu.shape.saglik,
    hazirla: icAlan("gecerli_karisik_tipler", "sonuclar", 8, "saglik"),
  },
  {
    ad: "uyum_veri_yeri",
    semaYolu: ["$defs", "UyumVeriYeri", "properties", "deger", "enum"],
    sabit: VERI_YERLERI,
    zod: UyumVeriYeri.shape.deger,
    hazirla: icAlan("gecerli_uyum", "sonuclar", 0, "veri_yeri", "deger"),
  },
  {
    ad: "uyum_durum",
    semaYolu: ["$defs", "UyumYukumlulugu", "properties", "durum", "enum"],
    sabit: DONEN_DURUMLAR,
    zod: UyumYukumlulugu.shape.durum,
    hazirla: icAlan("gecerli_uyum", "sonuclar", 0, "yukumlulukler", 0, "durum"),
  },
  {
    ad: "uyum_celiski_taramasi",
    semaYolu: ["$defs", "UyumYukumlulugu", "properties", "celiski_taramasi", "enum"],
    sabit: CELISKI_TARAMALARI,
    zod: UyumYukumlulugu.shape.celiski_taramasi,
    hazirla: icAlan("gecerli_uyum", "sonuclar", 0, "yukumlulukler", 0, "celiski_taramasi"),
  },
  {
    ad: "uyum_alan",
    semaYolu: ["$defs", "UyumYukumlulugu", "properties", "alan", "enum"],
    sabit: KURAL_ALANLARI,
    zod: UyumYukumlulugu.shape.alan,
    hazirla: icAlan("gecerli_uyum", "sonuclar", 0, "yukumlulukler", 0, "alan"),
  },
  {
    ad: "uyum_tetik_durumu",
    semaYolu: ["$defs", "UyumVeriYeriKurali", "properties", "tetik_durumu", "enum"],
    sabit: UYUM_TETIK_DURUMLARI,
    zod: UyumVeriYeriKurali.shape.tetik_durumu,
    hazirla: icAlan("gecerli_uyum", "sonuclar", 0, "veri_yeri", "gerekce_kurallari", 0, "tetik_durumu"),
  },
  {
    ad: "saklama_durumu",
    semaYolu: ["$defs", "SaklamaKaydi", "properties", "durum", "enum"],
    sabit: SAKLAMA_DURUMLARI,
    zod: SaklamaKaydi.shape.durum,
    hazirla: (deger) => {
      const veri = icAlan("gecerli_uyum_saklama", "sonuclar", 0, "saklama", "kayitlar", 1, "durum")(deger);
      if (deger === "tek_sure" || deger === "aralik") veri.sonuclar[0].saklama.kayitlar[1].en_az = { deger: 1, birim: "yil" }; // bu iki durum sayı ister
      return veri;
    },
  },
  {
    ad: "saklama_rolu",
    semaYolu: ["$defs", "SaklamaSuresi", "properties", "rol", "enum"],
    sabit: SAKLAMA_ROLLERI,
    zod: SaklamaSuresi.shape.rol,
    hazirla: icAlan("gecerli_uyum_saklama", "sonuclar", 0, "saklama", "kayitlar", 0, "sureler", 0, "rol"),
  },
  {
    ad: "saklama_birimi",
    semaYolu: ["$defs", "SaklamaSuresi", "properties", "birim", "enum"],
    sabit: SAKLAMA_BIRIMLERI,
    zod: SaklamaSuresi.shape.birim,
    hazirla: icAlan("gecerli_uyum_saklama", "sonuclar", 0, "saklama", "kayitlar", 0, "sureler", 0, "birim"),
  },
  {
    ad: "nobet_durumu",
    semaYolu: ["$defs", "KaynakNobeti", "properties", "durum", "enum"],
    sabit: NOBET_DURUMLARI,
    zod: KaynakNobeti.shape.durum,
    hazirla: icAlan("gecerli_uyum_saklama", "sonuclar", 0, "kaynak_nobeti", "durum"),
  },
  {
    ad: "nobet_nedeni",
    semaYolu: ["$defs", "KaynakNobeti", "properties", "degisen", "items", "properties", "neden", "enum"],
    sabit: NOBET_NEDENLERI,
    zod: KaynakNobeti.shape.degisen.element.shape.neden,
    hazirla: icAlan("gecerli_uyum_saklama", "sonuclar", 0, "kaynak_nobeti", "degisen", 0, "neden"),
  },
  {
    ad: "uyum_profil_alani",
    semaYolu: ["$defs", "UyumProfilAlani", "enum"],
    sabit: PROFIL_ALANLARI,
    zod: UyumVeriYeriFiltreDisi.shape.netlestiren_alanlar.element,
    hazirla: (deger) => {
      const veri = fixture("zarf", "gecerli_uyum");
      veri.sonuclar[0].veri_yeri_filtre_disi[0].netlestiren_alanlar = [deger];
      return veri;
    },
  },
  {
    ad: "bicim",
    semaYolu: ["$defs", "RGKalemi", "properties", "bicim", "enum"],
    sabit: RG_BICIMLERI,
    zod: RGKalemi.shape.bicim,
    hazirla: icAlan("gecerli_karisik_tipler", "sonuclar", 3, "bicim"),
  },
  {
    ad: "metin_durumu",
    semaYolu: ["$defs", "KurumBelgesi", "properties", "metin_durumu", "enum"],
    sabit: METIN_DURUMLARI,
    zod: KurumBelgesi.shape.metin_durumu,
    hazirla: icAlan("gecerli_kurum_belgesi", "sonuclar", 0, "metin_durumu"),
  },
  {
    ad: "rol",
    semaYolu: ["$defs", "BelgeGorunumu", "properties", "rol", "enum"],
    sabit: BELGE_ROLLERI,
    zod: BelgeGorunumu.shape.rol,
    hazirla: icAlan("gecerli_belgeli", "belgeler", 0, "rol"),
  },
  {
    ad: "kaynak_durumu",
    semaYolu: ["$defs", "KaynakDurumu", "properties", "durum", "enum"],
    sabit: KAYNAK_DURUMLARI,
    zod: KaynakDurumu.shape.durum,
    hazirla: icAlan("gecerli_sonuc_var", "kaynaklar_durumu", 0, "durum"),
  },
  {
    ad: "sonuc_turu",
    semaYolu: ["$defs", "SonucTuru", "enum"],
    sabit: SONUC_TURLERI,
    zod: KarsiTezKarari.shape.tur,
    hazirla: icAlan("gecerli_karsi_tez", "sonuclar", 0, "sonuc_gruplari", "veri", "gruplar", 0, "kararlar", 0, "tur"),
  },
  {
    ad: "konu_yeri",
    semaYolu: ["$defs", "KonuYeri", "enum"],
    sabit: KONU_YERLERI,
    zod: KarsiTezKarari.shape.konu_yeri,
    hazirla: icAlan("gecerli_karsi_tez", "sonuclar", 0, "sonuc_gruplari", "veri", "gruplar", 0, "kararlar", 0, "konu_yeri"),
  },
  {
    ad: "bolum_durumu",
    semaYolu: ["$defs", "BolumDurumu", "enum"],
    sabit: BOLUM_DURUMLARI,
    zod: BolumDurumu,
    hazirla: icAlan("gecerli_karsi_tez", "sonuclar", 0, "sonuc_gruplari", "durum"), // nedeni ve verisi dolu bölüm: beş durum da geçerli
  },
  {
    ad: "dayanak_durumu",
    semaYolu: ["$defs", "DayanakMaddesi", "properties", "durum", "enum"],
    sabit: DAYANAK_DURUMLARI,
    zod: DayanakMaddesi.shape.durum,
    hazirla: (deger) => {
      const veri = icAlan("gecerli_karsi_tez", ...KARSI_TEZ_MADDESI, "durum")(deger);
      KARSI_TEZ_MADDESI.reduce((h: Json, k) => h[k], veri).neden = "neden yazılı"; // notu da nedeni de olan madde: dört durum da geçerli
      return veri;
    },
  },
  {
    ad: "degisiklik_turu",
    semaYolu: ["$defs", "DegisiklikNotu", "properties", "tur", "enum"],
    sabit: DEGISIKLIK_TURLERI,
    zod: DegisiklikNotu.shape.tur,
    hazirla: icAlan("gecerli_karsi_tez", ...KARSI_TEZ_MADDESI, "degisiklikler", 0, "tur"),
  },
  {
    ad: "degisiklik_kapsami",
    semaYolu: ["$defs", "DegisiklikNotu", "properties", "kapsam", "enum"],
    sabit: DEGISIKLIK_KAPSAMLARI,
    zod: DegisiklikNotu.shape.kapsam,
    hazirla: icAlan("gecerli_karsi_tez", ...KARSI_TEZ_MADDESI, "degisiklikler", 0, "kapsam"),
  },
  {
    ad: "degisiklik_kaynagi",
    semaYolu: ["$defs", "DegisiklikNotu", "properties", "kaynak", "enum"],
    sabit: DEGISIKLIK_KAYNAKLARI,
    zod: DegisiklikNotu.shape.kaynak,
    hazirla: icAlan("gecerli_karsi_tez", ...KARSI_TEZ_MADDESI, "degisiklikler", 0, "kaynak"),
  },
  {
    ad: "doktrin_kaynagi",
    semaYolu: ["$defs", "DoktrinKunyesi", "properties", "kaynak", "enum"],
    sabit: DOKTRIN_KAYNAKLARI,
    zod: DoktrinKunyesi.shape.kaynak,
    hazirla: icAlan("gecerli_karsi_tez", "sonuclar", 0, "doktrin", "veri", "makaleler", 0, "kaynak"),
  },
  {
    ad: "hesap_suresi",
    semaYolu: ["$defs", "HesapSonucu", "properties", "sure", "enum"],
    sabit: SURE_SECENEKLERI,
    zod: HesapSonucu.shape.sure,
    hazirla: icAlan("gecerli_hesap", "sonuclar", 0, "sure"),
  },
  {
    ad: "hesap_durumu",
    semaYolu: ["$defs", "HesapSonucu", "properties", "durum", "enum"],
    sabit: HESAP_DURUMLARI,
    zod: HesapSonucu.shape.durum,
    hazirla: (deger) => {
      const veri = icAlan("gecerli_hesap", "sonuclar", 0, "durum")(deger);
      if (deger === "hesaplanamadi") Object.assign(veri.sonuclar[0], { en_erken: null, en_gec: null, neden: "kural_bayat", ne_yapmali: "Örnek." }); // tarih yerine neden ister
      return veri;
    },
  },
  {
    ad: "hesap_nedeni",
    semaYolu: ["$defs", "HesapSonucu", "properties", "neden", "enum"],
    sabit: HESAP_NEDENLERI,
    zod: HesapSonucu.shape.neden,
    hazirla: (deger) => icAlan("gecersiz_hesap_nedensiz", "sonuclar", 0, "neden")(deger ?? "madde_degismis"), // null yalnız tarihli sonuçta geçerlidir
  },
  {
    ad: "hesap_okumasi",
    semaYolu: ["$defs", "HesapSonucu", "properties", "adimlar", "items", "properties", "okuma", "enum"],
    sabit: HESAP_OKUMALARI,
    zod: HesapSonucu.shape.adimlar.element.shape.okuma,
    hazirla: icAlan("gecerli_hesap", "sonuclar", 0, "adimlar", 0, "okuma"),
  },
  {
    ad: "hesap_karsilastirma_durumu",
    semaYolu: ["$defs", "HesapSonucu", "properties", "metin_karsilastirma", "properties", "durum", "enum"],
    sabit: HESAP_KARSILASTIRMA_DURUMLARI,
    zod: HesapSonucu.shape.metin_karsilastirma.shape.durum,
    hazirla: icAlan("gecerli_hesap", "sonuclar", 0, "metin_karsilastirma", "durum"),
  },
  { ad: "toplu_araci", semaYolu: ["$defs", "TopluIs", "properties", "arac", "enum"], sabit: TOPLU_ARACLARI, zod: TopluIs.shape.arac, hazirla: icAlan("gecerli_toplu", "sonuclar", 0, "arac") },
  { ad: "toplu_kosusu", semaYolu: ["$defs", "TopluIs", "properties", "kosu", "enum"], sabit: TOPLU_KOSULARI, zod: TopluIs.shape.kosu, hazirla: (deger) => topluSatiri({ kosu: deger, neden: deger === "yarim" ? "sure" : null }) },
  { ad: "toplu_nedeni", semaYolu: ["$defs", "TopluIs", "properties", "neden", "enum"], sabit: TOPLU_NEDENLERI, zod: TopluIs.shape.neden, hazirla: (deger) => topluSatiri({ neden: deger, kosu: deger === null ? "tam" : "yarim" }) },
  { ad: "toplu_durumu", semaYolu: ["$defs", "TopluIs", "properties", "durum", "enum"], sabit: DURUMLAR, zod: TopluIs.shape.durum, hazirla: icAlan("gecerli_toplu", "sonuclar", 0, "durum") },
  {
    ad: "toplu_aday_aramasi",
    semaYolu: ["$defs", "TopluAday", "properties", "arama", "enum"],
    sabit: TOPLU_ADAY_ARAMALARI,
    zod: TopluAday.shape.arama,
    hazirla: icAlan("gecerli_toplu", "sonuclar", 1, "adaylar", "arama"),
  },
];

test.each(ENUM_VAKALARI)("test_enum_uyeleri_kabul_edilir $ad", ({ ad, semaYolu: yol, hazirla }) => {
  // Şemanın bildirdiği HER üye zod'dan da geçer.
  const uyeler: unknown[] = semaYolu(yol);
  expect(uyeler.length, ad).toBeGreaterThanOrEqual(2);
  for (const uye of uyeler) zarfGecerliOlmali(hazirla(uye), `${ad}=${JSON.stringify(uye)}`);
});

test.each(ENUM_VAKALARI)("test_enum_bilinmeyen_deger_reddedilir $ad", ({ ad, hazirla }) => {
  for (const kotu of ["bilinmeyen_deger", "", 7]) zarfGecersizOlmali(hazirla(kotu), `${ad}=${JSON.stringify(kotu)}`);
});

test.each(ENUM_VAKALARI)("test_enum_sema_sabit_ve_zod_esit $ad", ({ ad, semaYolu: yol, sabit, zod }) => {
  // Şema üyeleri = kod sabiti = zod enum üyeleri (el ile kopyalanan liste kayması burada yakalanır).
  const semaUyeleri = (semaYolu(yol) as unknown[]).filter((u) => u !== null);
  expect(semaUyeleri, `${ad}: şema ≠ sabit`).toEqual([...sabit]);
  if (zod !== null) expect(enumUyeleri(zod), `${ad}: zod ≠ sabit`).toEqual([...sabit]);
});

test("test_agent_action_hint_bilinmeyen_deger_reddedilir", () => {
  for (const kotu of ["auto-proceed", "AUTO_PROCEED", "proceed", null, true]) {
    const veri = fixture("zarf", "gecerli_sonuc_var");
    veri.agent_action_hint = kotu;
    zarfGecersizOlmali(veri, `agent_action_hint=${JSON.stringify(kotu)}`);
  }
});

test("test_enumlar_semayla_senkron", () => {
  // Enum dışındaki sabitler: örnekler, tavan ve regex'ler şemadakiyle birebir aynı.
  const tanimlar = semaYolu(["$defs"]);
  expect(tanimlar.KapsamNotu.enum).toContain(null);
  expect(tanimlar.Kunye.properties.ilk_derece_kaynagi.enum).toContain(null);
  expect(tanimlar.DogrulamaSonucu.properties.hata_kodu.enum).toContain(null);
  expect(tanimlar.Uyarilar.examples[0]).toEqual([...BILINEN_UYARILAR]);
  expect(tanimlar.Uyarilar["x-bilinen-onekler"]).toEqual([...BILINEN_UYARI_ONEKLERI]);
  expect(tanimlar.Belge.properties.ham_b64.anyOf[0].maxLength).toBe(HAM_B64_AZAMI_KARAKTER);
  expect(tanimlar.Sebep.anyOf[1].pattern).toBe(HTTP_SEBEBI_KALIBI.source);
  expect(tanimlar.Tarih.pattern).toBe(TARIH_KALIBI.source);
  expect(tanimlar.Zaman03.pattern).toBe(ZAMAN_KALIBI.source);
  expect(tanimlar.ResmiLink.pattern).toBe(RESMI_LINK_KALIBI.source);
});

test.each([
  ["2026-12-21", true],
  ["2024-02-29", true], // artık yıl
  [null, true],
  ["2026-02-30", false], // takvimde yok
  ["2025-02-29", false], // artık yıl değil
  ["2026-04-31", false],
  ["2026-13-01", false],
  ["2026-00-10", false],
  ["0999-01-01", false],
])("test_uyum_dayanak_dogrulama_tarihi_takvim_gunu_iki_tarafta_ayni[%s]", (tarih, beklenen) => {
  // R4 M-5: zod `UyumDayanagi` zarf `Tarih`ini (takvim denetimi) kullanır; katalog `Dayanak` ise yalnız deseni sınar (takvim denetimini kurallar.mjs yapar). Python testi aynı adı taşır.
  const kayit = klon(uyumSonucuFikstur().yukumlulukler[0].dayanaklar[0]);
  kayit.dogrulama_tarihi = tarih;
  expect(UyumDayanagi.safeParse(kayit).success).toBe(beklenen);
});

// --- uyum: kural özeti (yanıt boyut hedefi) ve gerekce_ozeti ------------------------------------------------------------

const uyumSonucuFikstur = (): Json => fixture("zarf", "gecerli_uyum").sonuclar[0];

describe("uyum: kural özeti ve gerekce_ozeti", () => {
  test("test_uyum_ozet_alanlari_sema_ve_model_ayni", () => {
    // Özet kimlik, başlık, alan, durum, bayat, lisans_gerektirir, celiski_taramasi, dayanak_tr_uri (kaynağa giden adresler), netlestiren_alanlar ve (R2 I-1) tam kaydın içeriğini söyleyen
    // celiski_notu_var / istisna_sayisi / parametre_sayisi taşır; metin ve alıntı taşımaz.
    const tanim = semaYolu(["$defs", "UyumKuralOzeti"]);
    const beklenen = ["alan", "baslik", "bayat", "celiski_notu_var", "celiski_taramasi", "dayanak_tr_uri", "durum", "istisna_sayisi", "kimlik", "lisans_gerektirir", "netlestiren_alanlar", "parametre_sayisi", "surum"];
    expect(Object.keys(tanim.properties).sort()).toEqual([...beklenen, "madde"].sort()); // madde sonradan eklendi: eski yanıtta yoktur
    expect([...tanim.required].sort()).toEqual(beklenen);
    expect(Object.keys(UyumKuralOzeti.shape).sort()).toEqual([...beklenen, "madde"].sort());
    expect(tanim.additionalProperties).toBe(false);
  });

  test("test_uyum_ozet_fikstur_kayitlari_gecerli", () => {
    const s = uyumSonucuFikstur();
    for (const [ad, kayitlar] of [
      ["yukumlulukler_ozeti", s.yukumlulukler_ozeti],
      ["kosullu_ozeti", s.kosullu_ozeti],
      ["veri_yeri.gerekce_ozeti", s.veri_yeri.gerekce_ozeti],
    ] as const) {
      expect(kayitlar.length, `fikstür ${ad} örneği taşımalı`).toBeGreaterThan(0);
      for (const kayit of kayitlar) expect(UyumKuralOzeti.safeParse(kayit).success, ad).toBe(true);
    }
  });

  test.each([
    ["surum_yok", (k: Json) => delete k.surum],
    ["surum_sifir", (k: Json) => (k.surum = 0)],
    ["surum_kesirli", (k: Json) => (k.surum = 1.5)],
    ["surum_metin", (k: Json) => (k.surum = "1")],
    ["dayanak_tr_uri_yok", (k: Json) => delete k.dayanak_tr_uri],
    ["dayanak_tr_uri_bos", (k: Json) => (k.dayanak_tr_uri = [])],
    ["dayanak_tr_uri_null", (k: Json) => (k.dayanak_tr_uri = null)],
    ["dayanak_tr_uri_metin", (k: Json) => (k.dayanak_tr_uri = "tr://kanun/6698/m9")],
    ["dayanak_tr_uri_oge_sayi", (k: Json) => (k.dayanak_tr_uri = [7])],
    ["dayanak_tr_uri_oge_bos", (k: Json) => (k.dayanak_tr_uri = [""])],
    ["dayanak_tr_uri_oge_bosluklu", (k: Json) => (k.dayanak_tr_uri = ["tr://kanun/6698 m9"])],
    ["dayanak_tr_uri_tr_degil", (k: Json) => (k.dayanak_tr_uri = ["https://example.com/x"])],
    ["durum_yok", (k: Json) => delete k.durum],
    ["durum_taslak", (k: Json) => (k.durum = "taslak")],
    ["bayat_yok", (k: Json) => delete k.bayat],
    ["bayat_metin", (k: Json) => (k.bayat = "false")],
    ["lisans_gerektirir_yok", (k: Json) => delete k.lisans_gerektirir],
    ["celiski_notu_var_yok", (k: Json) => delete k.celiski_notu_var],
    ["celiski_notu_var_metin", (k: Json) => (k.celiski_notu_var = "true")],
    ["istisna_sayisi_yok", (k: Json) => delete k.istisna_sayisi],
    ["istisna_sayisi_negatif", (k: Json) => (k.istisna_sayisi = -1)],
    ["istisna_sayisi_kesirli", (k: Json) => (k.istisna_sayisi = 1.5)],
    ["parametre_sayisi_yok", (k: Json) => delete k.parametre_sayisi],
    ["parametre_sayisi_metin", (k: Json) => (k.parametre_sayisi = "2")],
    ["alan_bilinmeyen", (k: Json) => (k.alan = "bilinmeyen")],
    ["yukumluluk_metni_tasimaz", (k: Json) => (k.yukumluluk = "metin")],
    ["alinti_tasimaz", (k: Json) => (k.dayanaklar = [])],
  ])("test_uyum_ozet_gecersiz_bicimler_iki_tarafta_reddedilir[%s]", (_ad, degistir) => {
    const kayit = klon(uyumSonucuFikstur().yukumlulukler_ozeti[0]);
    degistir(kayit);
    expect(UyumKuralOzeti.safeParse(kayit).success).toBe(false);
  });

  test("test_uyum_gerekce_ozeti_atlanabilir_ve_bos_sayilir", () => {
    const veriYeri = uyumSonucuFikstur().veri_yeri;
    expect(veriYeri.gerekce_ozeti.length, "fikstür gerekce_ozeti örneği taşımalı").toBeGreaterThan(0);
    expect(semaYolu(["$defs", "UyumVeriYeri", "properties", "gerekce_ozeti"]).default).toEqual([]);
    const { gerekce_ozeti: _atla, ...atlanmis } = veriYeri;
    const cozulmus = UyumVeriYeri.safeParse(atlanmis);
    expect(cozulmus.success).toBe(true);
    expect(cozulmus.success && cozulmus.data.gerekce_ozeti).toEqual([]);
    for (const kotu of [null, {}, "x", [null], [{ kimlik: "kvkk.x" }]]) {
      expect(UyumVeriYeri.safeParse({ ...veriYeri, gerekce_ozeti: kotu }).success, JSON.stringify(kotu)).toBe(false);
    }
  });

  test.each([
    ["SaklamaSuresi", SaklamaSuresi],
    ["SaklamaKaydi", SaklamaKaydi],
    ["UyumSaklama", UyumSaklama],
    ["KaynakNobeti", KaynakNobeti],
  ])("test_saklama_ve_nobet_alanlari_sema_ve_model_ayni[%s]", (ad, sema) => {
    const tanim = semaYolu(["$defs", ad]);
    expect(Object.keys(tanim.properties)).toEqual(Object.keys(sema.shape)); // sıra da aynıdır
    expect(tanim.required).toEqual(Object.keys(sema.shape)); // hepsi zorunlu; null olabilen alan atlanamaz
    expect(tanim.additionalProperties).toBe(false);
  });

  // Aynı adlar Python'da: `SAKLAMA_BOZMALARI` (test_zarf_sozlesme.py).
  test.each([
    ["birden_cok_baslangicta_en_az", (s: Json) => (s.saklama.kayitlar[0].durum = "birden_cok_baslangic")],
    ["sure_yok_iken_en_cok", (s: Json) => (s.saklama.kayitlar[1].en_cok = { deger: 2, birim: "yil" })],
    ["tek_sure_sayisiz", (s: Json) => (s.saklama.kayitlar[0].en_az = null)],
    ["aralik_sayisiz", (s: Json) => (s.saklama.kayitlar[1].durum = "aralik")],
    ["en_az_yok", (s: Json) => delete s.saklama.kayitlar[0].en_az],
    ["en_az_birimsiz", (s: Json) => delete s.saklama.kayitlar[0].en_az.birim],
    ["sure_sifir", (s: Json) => (s.saklama.kayitlar[0].sureler[0].deger = 0)],
    ["sure_metin", (s: Json) => (s.saklama.kayitlar[0].sureler[0].deger = "10")],
    ["sure_dayanaksiz", (s: Json) => (s.saklama.kayitlar[0].sureler[0].dayanak_tr_uri = [])],
    ["sure_baslangici_yazilmamis", (s: Json) => delete s.saklama.kayitlar[0].sureler[0].baslangic],
    ["adres_tr_degil", (s: Json) => (s.saklama.kayitlar[1].adresler = ["https://ornek.invalid/"])],
    ["netlestiren_bilinmeyen_alan", (s: Json) => (s.saklama.kayitlar[1].netlestiren_alanlar = ["tacir"])],
    ["donmeyen_kuralsiz_yazilmis", (s: Json) => delete s.saklama.donmeyen[0].kurallar],
    ["kuralsiz_adresi_yazilmamis", (s: Json) => delete s.saklama.kuralsiz[0].adres],
    ["saklama_uyarisiz", (s: Json) => delete s.saklama.uyari],
    ["saklama_fazladan_alan", (s: Json) => (s.saklama.ek = 1)],
    ["nobet_takvim_disi", (s: Json) => (s.kaynak_nobeti.son_denetim = "2027-02-30")],
    ["nobet_denetimi_yazilmamis", (s: Json) => delete s.kaynak_nobeti.son_denetim],
    ["guncel_nobet_tarihsiz", (s: Json) => Object.assign(s.kaynak_nobeti, { durum: "guncel", son_denetim: null })],
    ["nobet_nedensiz", (s: Json) => delete s.kaynak_nobeti.degisen[0].neden],
  ])("test_saklama_ve_nobet_gecersiz_bicimler_iki_tarafta_reddedilir[%s]", (ad, degistir) => {
    const veri = fixture("zarf", "gecerli_uyum_saklama");
    zarfGecerliOlmali(veri, "taban");
    degistir(veri.sonuclar[0]);
    zarfGecersizOlmali(veri, ad);
  });

  test("test_saklama_ve_nobet_atlanabilir_ve_null_olabilir", () => {
    for (const deger of [undefined, null]) {
      const veri = fixture("zarf", "gecerli_uyum_saklama");
      for (const alan of ["saklama", "kaynak_nobeti"]) {
        if (deger === undefined) delete veri.sonuclar[0][alan];
        else veri.sonuclar[0][alan] = deger;
      }
      zarfGecerliOlmali(veri, String(deger));
      if (deger === undefined) expect(Zarf.parse(veri).sonuclar[0]).not.toHaveProperty("saklama"); // yazılmayan alan çıktıya eklenmez
    }
  });

  test("test_uyum_gruplari_sema_ve_model_ayni", () => {
    // Alan grubu: yanıt boyut hedefi çok kural yüzünden aşılınca kural başına kayıt yerine alan bazında sayı + netleştiren alanlar + kısa kimlik listesi.
    const tanim = semaYolu(["$defs", "UyumKuralGrubu"]);
    const beklenen = ["alan", "kimlikler", "netlestiren_alanlar", "sayi"];
    expect(Object.keys(tanim.properties).sort()).toEqual(beklenen);
    expect([...tanim.required].sort()).toEqual(beklenen);
    expect(Object.keys(UyumKuralGrubu.shape).sort()).toEqual(beklenen);
    expect(tanim.additionalProperties).toBe(false);
    const s = uyumSonucuFikstur();
    for (const alan of ["kosullu_gruplari", "yukumlulukler_gruplari"]) {
      expect(semaYolu(["$defs", "UyumSonucu", "properties", alan]).default, alan).toEqual([]);
      expect(s[alan].length, `fikstür ${alan} örneği taşımalı`).toBeGreaterThan(0);
      for (const g of s[alan]) expect(UyumKuralGrubu.safeParse(g).success, alan).toBe(true);
      const { [alan]: _atla, ...atlanmis } = s;
      const cozulmus = UyumSonucu.safeParse(atlanmis);
      expect(cozulmus.success, alan).toBe(true);
      expect(cozulmus.success && (cozulmus.data as Json)[alan]).toEqual([]);
    }
  });

  test.each([
    ["sayi_yok", (g: Json) => delete g.sayi],
    ["sayi_sifir", (g: Json) => (g.sayi = 0)],
    ["sayi_negatif", (g: Json) => (g.sayi = -1)],
    ["sayi_kesirli", (g: Json) => (g.sayi = 1.5)],
    ["sayi_metin", (g: Json) => (g.sayi = "3")],
    ["alan_bilinmeyen", (g: Json) => (g.alan = "bilinmeyen")],
    ["alan_yok", (g: Json) => delete g.alan],
    ["kimlikler_yok", (g: Json) => delete g.kimlikler],
    ["kimlikler_null", (g: Json) => (g.kimlikler = null)],
    ["kimlikler_oge_sayi", (g: Json) => (g.kimlikler = [1])],
    ["netlestiren_bilinmeyen_alan", (g: Json) => (g.netlestiren_alanlar = ["bilinmeyen_alan"])],
    ["netlestiren_yok", (g: Json) => delete g.netlestiren_alanlar],
    ["fazla_alan", (g: Json) => (g.ek = 1)],
    ["kural_metni_tasimaz", (g: Json) => (g.yukumluluk = "metin")],
  ])("test_uyum_gruplari_gecersiz_bicimler_iki_tarafta_reddedilir[%s]", (_ad, degistir) => {
    const g = klon(uyumSonucuFikstur().kosullu_gruplari[0]);
    degistir(g);
    expect(UyumKuralGrubu.safeParse(g).success).toBe(false);
  });

  test("test_uyum_yeni_profil_alanlari_ve_her_zaman_tetigi_zarfta_tasinir", () => {
    // Şema turu: yeni profil alanları netleştiren olarak koşullu kayıtta, özette ve grupta taşınır; `tetik` serbest nesnedir (kuralın tetiği olduğu gibi), `her_zaman` da geçer.
    const YENI = ["odeme_hizmeti_sunma", "elektronik_para_ihraci", "banka_hizmet_saglayicisi", "kritik_altyapi", "siber_guvenlik_urun_hizmeti_sunma", "abonelik_modeli", "isleme_sartlari", "yurt_ici_aktarim", "isletme_turu"];
    expect([...PROFIL_ALANLARI].slice(-YENI.length)).toEqual(YENI);
    for (const alan of YENI) expect(semaYolu(["$defs", "UyumProfilAlani", "enum"]), alan).toContain(alan);
    // S-M7: fikstürün KENDİSİ en az bir yeni alanı netleştiren olarak taşır (prosedür: profil alanı eklenince gecerli_uyum.json bir arada değişir)
    const ham = fixture("zarf", "gecerli_uyum").sonuclar[0];
    expect(ham.kosullu[0].netlestiren_alanlar.filter((a: string) => YENI.includes(a)).length, "kosullu[0]").toBeGreaterThan(0);
    expect(ham.kosullu_gruplari.some((g: Json) => g.netlestiren_alanlar.some((a: string) => YENI.includes(a))), "kosullu_gruplari").toBe(true);
    const veri = fixture("zarf", "gecerli_uyum");
    const s = veri.sonuclar[0];
    s.kosullu[0].netlestiren_alanlar = [...YENI];
    s.kosullu[0].tetik = { herhangi: [{ her_zaman: true }, { odeme_hizmeti_sunma: true }] };
    s.kosullu_ozeti[0].netlestiren_alanlar = [...YENI];
    s.kosullu_gruplari[0].netlestiren_alanlar = [...YENI];
    zarfGecerliOlmali(veri, "yeni alanlar");
    // her_zaman bir profil alanı değildir: netleştiren olarak yazılamaz
    for (const yol of [["kosullu", 0], ["kosullu_ozeti", 0], ["kosullu_gruplari", 0]] as const) {
      const kotu = klon(veri);
      kotu.sonuclar[0][yol[0]][yol[1]].netlestiren_alanlar = ["her_zaman"];
      zarfGecersizOlmali(kotu, `her_zaman netleştiren olamaz: ${yol[0]}`);
    }
  });

  test("test_uyarilar_girdi_ve_yanit_kirpildi_ayri_adlar", () => {
    // `girdi_kirpildi` (şema/paket girdisi tavanı, kırpılan kısım TARANMADI) ve `yanit_kirpildi` (çıktı özetlendi/kırpıldı) ayrı adlardır; ikisi de bilinen uyarıdır.
    const ornekler: string[] = semaYolu(["$defs", "Uyarilar", "examples"])[0];
    for (const ad of ["girdi_kirpildi", "yanit_kirpildi", "yanit_hedefi_asildi", "boyut_kirpildi"]) {
      expect(BILINEN_UYARILAR as readonly string[], ad).toContain(ad);
      expect(ornekler, ad).toContain(ad);
    }
  });

  test("test_uyari_mulga_mevzuat_kayitli (F5: belge yürürlükten kaldırılmış mevzuattır)", () => {
    expect(BILINEN_UYARILAR as readonly string[]).toContain("mulga_mevzuat");
    expect(semaYolu(["$defs", "Uyarilar", "examples"])[0]).toContain("mulga_mevzuat");
  });

  test("test_uyari_metin_eski_olabilir_kayitli (F7: kaynak bu türün metnini güncel tutmuyor olabilir)", () => {
    expect(BILINEN_UYARILAR as readonly string[]).toContain("metin_eski_olabilir");
    expect(semaYolu(["$defs", "Uyarilar", "examples"])[0]).toContain("metin_eski_olabilir");
  });

  test("test_uyari_govde_resim_olabilir_kayitli (PDF'in gövdesi resim: okunan metin belgenin tamamı değil)", () => {
    expect(BILINEN_UYARILAR as readonly string[]).toContain(GOVDE_RESIM_UYARISI);
    expect(semaYolu(["$defs", "Uyarilar", "examples"])[0]).toContain(GOVDE_RESIM_UYARISI);
  });

  test("sorgu_dar_olabilir (karar_ara: ifadeyi kapı değiştirdi, canlı 0 döndü) kapıda ve şemada kayıtlıdır", () => {
    expect(BILINEN_UYARILAR as readonly string[]).toContain("sorgu_dar_olabilir");
    expect(semaYolu(["$defs", "Uyarilar", "examples"])[0]).toContain("sorgu_dar_olabilir");
  });

  test("sorgu_genisletildi (kurum_karari_ara, Rekabet: tam ifade yok, tırnaksız arandı) kapıda ve şemada kayıtlıdır", () => {
    expect(BILINEN_UYARILAR as readonly string[]).toContain("sorgu_genisletildi");
    expect(semaYolu(["$defs", "Uyarilar", "examples"])[0]).toContain("sorgu_genisletildi");
  });
});

// --- yalnız TS'de bulunan kapı içi tipler ---------------------------------------------

// --- karşı görüş (`karsi_tez_tara`), dayanak durumu ve dağılım: üç uygulama aynı alanları taşır ------------------------------------

describe("karşı görüş", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  const zarfSemasi = json(join(SEMALAR, "zarf.schema.json"));
  ajv.addSchema(zarfSemasi);
  const semaKabul = ajv.compile({ $ref: zarfSemasi.$id });

  test.each([
    ["DegisiklikNotu", DegisiklikNotu],
    ["DayanakMaddesi", DayanakMaddesi],
    ["DayanakDurumu", DayanakDurumu],
    ["DoktrinKunyesi", DoktrinKunyesi],
    ["KararDagilimi", KararDagilimi],
    ["KarsiTezKarari", KarsiTezKarari],
    ["KarsiTezSonucu", KarsiTezSonucu],
    ["BelgeGorunumu", BelgeGorunumu],
  ] as const)("test_karsi_tez_alanlari_sema_ve_model_ayni[%s]", (ad, model) => {
    const tanim = semaYolu(["$defs", ad]);
    expect(Object.keys(tanim.properties).sort()).toEqual(Object.keys(model.shape).sort());
    expect(tanim.additionalProperties).toBe(false);
    // Zorunlu alan = atlanınca reddedilen alan.
    const zorunlu = Object.entries(model.shape).filter(([, alan]) => !alan.safeParse(undefined).success).map(([k]) => k);
    expect([...tanim.required].sort()).toEqual(zorunlu.sort());
  });

  const sonuc = (v: Json): Json => v.sonuclar[0];
  const karar = (v: Json): Json => sonuc(v).sonuc_gruplari.veri.gruplar[0].kararlar[0];
  const tekrar = (oge: Json, n: number): Json[] => Array.from({ length: n }, () => klon(oge));

  // Python testi aynı adları taşır (`test_karsi_tez_gecersiz_bicimler_iki_tarafta_reddedilir`).
  test.each([
    ["bolum_nedensiz", (v: Json) => Object.assign(sonuc(v).ust_kararlar, { durum: "bos", neden: null })],
    ["bolum_neden_bosluk", (v: Json) => Object.assign(sonuc(v).ust_kararlar, { durum: "bos", neden: "  " })],
    ["bolum_neden_yok", (v: Json) => (sonuc(v).ust_kararlar = { durum: "bos", veri: null })],
    ["bolum_durumsuz", (v: Json) => delete sonuc(v).doktrin.durum],
    ["bolum_fazladan_alan", (v: Json) => (sonuc(v).canli.ek = 1)],
    ["bolum_tamam_verisiz", (v: Json) => (sonuc(v).dagilim.veri = null)],
    ["bolum_tamam_veri_yok", (v: Json) => delete sonuc(v).doktrin.veri],
    ["bolum_kismi_verisiz", (v: Json) => (sonuc(v).sonuc_gruplari.veri = null)],
    ["grup_turu_okunamadi", (v: Json) => (sonuc(v).sonuc_gruplari.veri.gruplar[0].tur = "okunamadi")],
    ["ilk_derece_negatif", (v: Json) => (sonuc(v).sonuc_gruplari.veri.ilk_derece = -1)],
    ["degisti_notsuz", (v: Json) => (karar(v).dayanak_durumu.maddeler[0].degisiklikler = [])],
    ["denetlenemedi_nedensiz", (v: Json) => (karar(v).dayanak_durumu.maddeler[1].neden = null)],
    ["denetlenemedi_neden_bosluk", (v: Json) => (karar(v).dayanak_durumu.maddeler[1].neden = " ")],
    ["kapsam_bos", (v: Json) => (sonuc(v).kapsam = [])],
    ["soylenemeyen_bos", (v: Json) => (sonuc(v).soylenemeyen = [])],
    ["bolum_yok", (v: Json) => delete sonuc(v).istisnalar],
    ["soylenemeyen_yok", (v: Json) => delete sonuc(v).soylenemeyen],
    ["alti_karar", (v: Json) => (sonuc(v).sonuc_gruplari.veri.gruplar[0].kararlar = tekrar(karar(v), 6))],
    ["alti_makale", (v: Json) => (sonuc(v).doktrin.veri.makaleler = tekrar(sonuc(v).doktrin.veri.makaleler[0], 6))],
    ["alti_canli_kunye", (v: Json) => (sonuc(v).canli.veri.kunyeler = tekrar(sonuc(v).canli.veri.kunyeler[0], 6))],
    ["yirmi_bir_madde", (v: Json) => (karar(v).dayanak_durumu.maddeler = tekrar(karar(v).dayanak_durumu.maddeler[1], 21))],
    ["uc_degisiklik", (v: Json) => (karar(v).dayanak_durumu.maddeler[0].degisiklikler = tekrar(karar(v).dayanak_durumu.maddeler[0].degisiklikler[0], 3))],
    ["not_metni_201", (v: Json) => (karar(v).dayanak_durumu.maddeler[0].degisiklikler[0].metin = "n".repeat(201))],
    ["not_takvim_disi", (v: Json) => (karar(v).dayanak_durumu.maddeler[0].degisiklikler[0].tarih = "2025-02-30")],
    ["makale_linki_http", (v: Json) => (sonuc(v).doktrin.veri.makaleler[0].link = "http://ornek.invalid/")],
    ["makale_ozeti", (v: Json) => (sonuc(v).doktrin.veri.makaleler[0].ozet = "x")],
    ["dagilim_eksik_tur", (v: Json) => delete sonuc(v).dagilim.veri[0].tur_toplamlari.karma],
    ["dagilim_bilinmeyen_tur", (v: Json) => (sonuc(v).dagilim.veri[0].tur_toplamlari.lehe = 0)],
    ["dagilim_negatif", (v: Json) => (sonuc(v).dagilim.veri[0].payda = -1)],
    ["ayrilmis_alan_dolu", (v: Json) => (sonuc(v).consensus_signal = "x")],
  ] as [string, (v: Json) => void][])("test_karsi_tez_gecersiz_bicimler_iki_tarafta_reddedilir[%s]", (ad, boz) => {
    const veri = fixture("zarf", "gecerli_karsi_tez");
    zarfGecerliOlmali(veri, "taban");
    expect(semaKabul(veri), "taban: şema").toBe(true);
    boz(veri);
    zarfGecersizOlmali(veri, ad);
    if (ad !== "not_takvim_disi") expect(semaKabul(veri), `${ad}: şema`).toBe(false); // takvim denetimi JSON Şemada `format`tır (burada kapalı; Python testi açar)
  });

  test("test_konu_yeri_istege_bagli", () => {
    const veri = fixture("zarf", "gecerli_karsi_tez");
    expect(karar(veri).konu_yeri).toBe("degerlendirme");
    karar(veri).konu_yeri = null;
    zarfGecerliOlmali(veri, "null");
    delete karar(veri).konu_yeri; // eski sürümün yanıtı
    zarfGecerliOlmali(veri, "yok");
    expect(semaKabul(veri)).toBe(true);
    expect("konu_yeri" in KarsiTezKarari.parse(karar(veri))).toBe(false);
    // Mahkemesi yüzünden etiketlenmeyen kararın nedeni de öyle.
    expect("konu_yeri_nedeni" in KarsiTezKarari.parse(karar(veri))).toBe(false);
    for (const neden of [null, "ölçülmedi"]) {
      Object.assign(karar(veri), { konu_yeri: "belirsiz", konu_yeri_nedeni: neden });
      zarfGecerliOlmali(veri, String(neden));
      expect(semaKabul(veri), String(neden)).toBe(true);
    }
    karar(veri).konu_yeri_nedeni = 1;
    zarfGecersizOlmali(veri, "sayı");
    expect(semaKabul(veri)).toBe(false);
  });

  test("test_konu_alintisi_istege_bagli", () => {
    const veri = fixture("zarf", "gecerli_karsi_tez");
    expect("konu_alintisi" in KarsiTezKarari.parse(karar(veri))).toBe(false);
    for (const deger of ["Tahliye taahhüdü geçerlidir.", null]) {
      karar(veri).konu_alintisi = deger;
      zarfGecerliOlmali(veri, String(deger));
      expect(semaKabul(veri), String(deger)).toBe(true);
    }
    karar(veri).konu_alintisi = 1;
    zarfGecersizOlmali(veri, "sayı");
    expect(semaKabul(veri)).toBe(false);
  });

  test("test_olculmeyen_kararlar_istege_bagli", () => {
    const veri = fixture("zarf", "gecerli_karsi_tez");
    expect("olculmeyen_kararlar" in sonuc(veri)).toBe(false); // eski sürümün yanıtı
    zarfGecerliOlmali(veri, "yok");
    const kararlar = (n: number): Json[] => Array.from({ length: n }, () => karar(veri));
    for (const deger of [null, { durum: "bos", neden: "neden yazılı", veri: null }, { durum: "kismi", neden: "ilgisi ölçülmedi", veri: { kararlar: kararlar(3) } }]) {
      sonuc(veri).olculmeyen_kararlar = deger;
      zarfGecerliOlmali(veri, JSON.stringify(deger).slice(0, 40));
      expect(semaKabul(veri), JSON.stringify(deger).slice(0, 40)).toBe(true);
    }
    for (const deger of [{ durum: "bos", neden: null, veri: null }, { durum: "tamam", veri: null }, { durum: "kismi", neden: "x", veri: { kararlar: kararlar(4) } }]) {
      sonuc(veri).olculmeyen_kararlar = deger;
      zarfGecersizOlmali(veri, JSON.stringify(deger).slice(0, 40));
      expect(semaKabul(veri), JSON.stringify(deger).slice(0, 40)).toBe(false);
    }
  });

  test("test_bos_bolum_veri_tasiyabilir", () => {
    for (const durum of ["bos", "yapilamadi"]) {
      const veri = fixture("zarf", "gecerli_karsi_tez");
      Object.assign(sonuc(veri).sonuc_gruplari, { durum, neden: "neden yazılı" });
      Object.assign(sonuc(veri).ust_kararlar, { durum, neden: "neden yazılı", veri: null });
      zarfGecerliOlmali(veri, durum);
      expect(semaKabul(veri), durum).toBe(true);
    }
  });

  test("test_belge_gorunumu_dayanak_ve_dagilim_istege_bagli", () => {
    const s = sonuc(fixture("zarf", "gecerli_karsi_tez"));
    for (const ek of [{}, { dayanak_durumu: null, karar_dagilimi: null }, { dayanak_durumu: s.sonuc_gruplari.veri.gruplar[0].kararlar[0].dayanak_durumu, karar_dagilimi: s.dagilim.veri[0] }]) {
      const veri = fixture("zarf", "gecerli_belgeli");
      Object.assign(veri.belgeler[0], ek);
      zarfGecerliOlmali(veri, Object.keys(ek).join());
      expect(semaKabul(veri), JSON.stringify(semaKabul.errors)).toBe(true);
      expect(Zarf.parse(veri).belgeler[0]).toMatchObject(ek);
    }
  });
});

// --- süre hesabı (`hesapla`): üç uygulama aynı alanları taşır, tarih ile neden birbirini dışlar ----------------------------------------

describe("kurum_belgesi_uc_aynada_ayni", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  const zarfSemasi = json(join(SEMALAR, "zarf.schema.json"));
  ajv.addSchema(zarfSemasi);
  const semaKabul = ajv.compile({ $ref: zarfSemasi.$id });

  test("alanlar şemada ve modelde aynı", () => {
    const tanim = semaYolu(["$defs", "KurumBelgesi"]);
    expect(Object.keys(tanim.properties)).toEqual(Object.keys(KurumBelgesi.shape)); // sıra da aynıdır
    expect(tanim.required).toEqual(["tip", "kaynak", "kimlik", "kurum", "tur", "baslik", "metin_durumu", "resmi_link"]);
    expect(tanim.additionalProperties).toBe(false);
  });

  test("atlanan alanlar: null olabilenler null olur, isteğe bağlılar yazılmaz", () => {
    const veri = fixture("zarf", "gecerli_kurum_belgesi");
    const { sayi: _s, tarih: _t, tr_uri: _u, ...kisa } = veri.sonuclar[1];
    veri.sonuclar = [kisa];
    zarfGecerliOlmali(veri);
    const s = Zarf.parse(veri).sonuclar[0]!;
    expect(s).toMatchObject({ tip: "kurum_belgesi", sayi: null, tarih: null, tr_uri: null, validity_signal: null });
    expect(s).not.toHaveProperty("eslesen_bolumler");
    expect(s).not.toHaveProperty("alinma_zamani");
  });

  // Python testi aynı adları taşır (`KURUM_BELGESI_VAKALARI`).
  test.each([
    ["on_bolum", true, (s: Json) => (s.eslesen_bolumler = Array(10).fill("a".repeat(300)))],
    ["link_bos", false, (s: Json) => (s.resmi_link = "")],
    ["link_yok", false, (s: Json) => delete s.resmi_link],
    ["on_bir_bolum", false, (s: Json) => (s.eslesen_bolumler = Array(11).fill("a"))],
    ["bolum_yok", false, (s: Json) => (s.eslesen_bolumler = [])],
    ["uzun_bolum_adi", false, (s: Json) => (s.eslesen_bolumler = ["a".repeat(301)])],
    ["bos_bolum_adi", false, (s: Json) => (s.eslesen_bolumler = [""])],
    ["bos_baslik", false, (s: Json) => (s.baslik = "")],
    ["durum_yok", false, (s: Json) => delete s.metin_durumu],
    ["tarih_bicimsiz", false, (s: Json) => (s.tarih = "08.10.2026")],
    ["sayi_tamsayi", false, (s: Json) => (s.sayi = 374)],
    ["tr_uri_bicimsiz", false, (s: Json) => (s.tr_uri = "kurul/reklam/374")],
    ["bilinmeyen_alan", false, (s: Json) => (s.metin = "Örnek.")],
    ["ayrilmis_alan_dolu", false, (s: Json) => (s.bayatlik = "x")],
  ] as [string, boolean, (s: Json) => unknown][])("%s: %s", (ad, gecerli, boz) => {
    const veri = fixture("zarf", "gecerli_kurum_belgesi");
    boz(veri.sonuclar[0]);
    expect(zarfKabul(veri), `zod: ${ad}`).toBe(gecerli);
    expect(semaKabul(veri), `şema: ${ad}`).toBe(gecerli);
  });
});

describe("resmi_veri_uc_aynada_ayni", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  const zarfSemasi = json(join(SEMALAR, "zarf.schema.json"));
  ajv.addSchema(zarfSemasi);
  const semaKabul = ajv.compile({ $ref: zarfSemasi.$id });

  test("alanlar ve veri türleri şemada ve modelde aynı", () => {
    const tanim = semaYolu(["$defs", "ResmiVeri"]);
    expect(Object.keys(tanim.properties)).toEqual(Object.keys(ResmiVeri.shape)); // sıra da aynıdır
    expect(tanim.required).toEqual(["tip", "kaynak", "kimlik", "kurum", "veri_turu", "baslik", "metin_durumu", "resmi_link", "bilgi"]);
    expect(tanim.additionalProperties).toBe(false);
    expect(tanim.properties.veri_turu.enum).toEqual([...VERI_TURLERI]);
    expect([...VERI_TURLERI]).toEqual(["istatistik", "acik_veri", "meclis_karari", "uluslararasi_belge", "sicil_kaydi", "yayin"]);
  });

  test("tarih yazılmazsa null olur", () => {
    const veri = fixture("zarf", "gecerli_resmi_veri");
    delete veri.sonuclar[0].tarih;
    zarfGecerliOlmali(veri);
    expect(Zarf.parse(veri).sonuclar[0]).toMatchObject({ tip: "resmi_veri", tarih: null });
  });

  // Python testi aynı adları taşır (`RESMI_VERI_VAKALARI`).
  test.each([
    ["on_iki_bilgi", true, (s: Json) => (s.bilgi = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`a${i}`, "x".repeat(4000)])))],
    ["en_uzun_baslik", true, (s: Json) => (s.baslik = "a".repeat(600))],
    ["uzun_baslik", false, (s: Json) => (s.baslik = "a".repeat(601))],
    ["bos_baslik", false, (s: Json) => (s.baslik = "")],
    ["on_uc_bilgi", false, (s: Json) => (s.bilgi = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`a${i}`, "x"])))],
    ["uzun_bilgi", false, (s: Json) => (s.bilgi = { a: "x".repeat(4001) })],
    ["sayisal_bilgi", false, (s: Json) => (s.bilgi = { a: 5 })],
    ["bilgi_yok", false, (s: Json) => delete s.bilgi],
    ["baska_tur", false, (s: Json) => (s.veri_turu = "kanun")],
    ["tur_yok", false, (s: Json) => delete s.veri_turu],
    ["link_bos", false, (s: Json) => (s.resmi_link = "")],
    ["durum_yok", false, (s: Json) => delete s.metin_durumu],
    ["tarih_bicimsiz", false, (s: Json) => (s.tarih = "24 Temmuz 1923")],
    ["tr_adresi_almaz", false, (s: Json) => (s.tr_uri = "tr://kurul/ornek/1")],
    ["bilinmeyen_alan", false, (s: Json) => (s.metin = "Örnek.")],
  ] as [string, boolean, (s: Json) => unknown][])("%s: %s", (ad, gecerli, boz) => {
    const veri = fixture("zarf", "gecerli_resmi_veri");
    boz(veri.sonuclar[0]);
    expect(zarfKabul(veri), `zod: ${ad}`).toBe(gecerli);
    expect(semaKabul(veri), `şema: ${ad}`).toBe(gecerli);
  });
});

describe("süre hesabı", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  const zarfSemasi = json(join(SEMALAR, "zarf.schema.json"));
  ajv.addSchema(zarfSemasi);
  const semaKabul = ajv.compile({ $ref: zarfSemasi.$id });
  const nedenli = (): Json => {
    const veri = fixture("zarf", "gecersiz_hesap_nedensiz");
    veri.sonuclar[0].neden = "sure_listede_yok";
    return veri;
  };

  test("tip_akis_ciktisiyla_ayni", () => {
    // `tsc` denetler: akışın çıktısına alan eklenir ya da türü değişirse sözleşme de değişmelidir.
    type Govde = Omit<HesapSonucu, "tip" | "validity_signal" | "bayatlik" | "consensus_signal">;
    expectTypeOf<Govde>().toEqualTypeOf<HesapCiktisi>();
  });

  test("test_hesap_alanlari_sema_ve_model_ayni", () => {
    const tanim = semaYolu(["$defs", "HesapSonucu"]);
    const ayrilmis = ["validity_signal", "bayatlik", "consensus_signal"];
    expect(Object.keys(tanim.properties)).toEqual(Object.keys(HesapSonucu.shape)); // sıra da aynıdır
    expect(tanim.required).toEqual(Object.keys(HesapSonucu.shape).filter((a) => !ayrilmis.includes(a))); // null olabilen alan atlanamaz
    expect(tanim.additionalProperties).toBe(false);
  });

  // Python testi aynı adları taşır (`HESAP_BOZMALARI`).
  test.each([
    ["tarihsiz_tek_tarih", (s: Json) => Object.assign(s, { durum: "tek_tarih", en_erken: null, en_gec: null })],
    ["en_erken_yok", (s: Json) => (s.en_erken = null)],
    ["en_gec_yok", (s: Json) => (s.en_gec = null)],
    ["en_gec_yazilmamis", (s: Json) => delete s.en_gec],
    ["tarihli_sonucta_neden", (s: Json) => (s.neden = "kural_bayat")],
    ["tarihli_sonucta_ne_yapmali", (s: Json) => (s.ne_yapmali = "Örnek.")],
    ["takvim_disi_gun", (s: Json) => (s.en_gec.tarih = "2027-02-30")],
    ["gun_adi_yok", (s: Json) => delete s.en_erken.gun_adi],
    ["baslangicsiz", (s: Json) => delete s.baslangic],
    ["olay_yazilmamis", (s: Json) => delete s.baslangic.olay],
    ["adim_dayanagi_yazilmamis", (s: Json) => delete s.adimlar[0].dayanak],
    ["surum_sifir", (s: Json) => (s.surum = 0)],
    ["yil_metin", (s: Json) => (s.tatil_listesi.yillar = ["2026"])],
    ["yil_kesirli", (s: Json) => (s.tatil_listesi.yillar = [2026.5])],
    ["baslangic_gunu_bicimsiz", (s: Json) => (s.baslangic.tarih = "28.10.2026")],
    ["adim_gunu_bicimsiz", (s: Json) => (s.adimlar[0].gun = "27.12.2026")],
    ["dogrulama_tarihi_bicimsiz", (s: Json) => (s.dogrulama_tarihi = "15.12.2026")],
    ["arsiv_metin_tarihi_bicimsiz", (s: Json) => (s.metin_karsilastirma.arsiv_metin_tarihi = "20.12.2026")],
    ["alinma_tarihi_bicimsiz", (s: Json) => (s.tatil_listesi.alinma_tarihi = "24.12.2026")],
    ["gunde_ek_alan", (s: Json) => (s.en_erken.saat = "17:00")],
    ["baslangicta_ek_alan", (s: Json) => (s.baslangic.saat = "17:00")],
    ["adimda_ek_alan", (s: Json) => (s.adimlar[0].saat = "17:00")],
    ["karsilastirmada_ek_alan", (s: Json) => (s.metin_karsilastirma.not = "Örnek.")],
    ["tatil_listesinde_ek_alan", (s: Json) => (s.tatil_listesi.not = "Örnek.")],
    ["dayanak_tertipli", (s: Json) => (s.dayanaklar[0].tertip = "5")],
    ["fazladan_alan", (s: Json) => (s.son_gun = "2026-12-28")],
    ["ayrilmis_alan_dolu", (s: Json) => (s.bayatlik = "x")],
  ] as [string, (s: Json) => void][])("test_hesap_gecersiz_bicimler_iki_tarafta_reddedilir[%s]", (ad, boz) => {
    const veri = fixture("zarf", "gecerli_hesap");
    zarfGecerliOlmali(veri, "taban");
    expect(semaKabul(veri), "taban: şema").toBe(true);
    boz(veri.sonuclar[0]);
    zarfGecersizOlmali(veri, ad);
    if (ad !== "takvim_disi_gun") expect(semaKabul(veri), `${ad}: şema`).toBe(false); // takvim denetimi JSON Şemada `format`tır (Python testi açar)
  });

  test.each([
    ["nedensiz", (s: Json) => (s.neden = null)],
    ["ne_yapmali_yok", (s: Json) => (s.ne_yapmali = null)],
    ["ne_yapmali_bosluk", (s: Json) => (s.ne_yapmali = "  ")],
    ["en_erken_dolu", (s: Json) => (s.en_erken = { tarih: "2026-12-28", gun_adi: "Pazartesi" })],
    ["en_gec_dolu", (s: Json) => (s.en_gec = { tarih: "2026-12-28", gun_adi: "Pazartesi" })],
  ] as [string, (s: Json) => void][])("test_hesaplanamadi_tarih_tasimaz_neden_tasir[%s]", (ad, boz) => {
    const veri = nedenli();
    zarfGecerliOlmali(veri, "taban");
    expect(semaKabul(veri), "taban: şema").toBe(true);
    boz(veri.sonuclar[0]);
    zarfGecersizOlmali(veri, ad);
    expect(semaKabul(veri), `${ad}: şema`).toBe(false);
  });

  test("test_hesap_uyarilari_kayitli", () => {
    for (const ad of ["iki_tarih", "hesaplanamadi", "metin_karsilastirilamadi"]) {
      expect(BILINEN_UYARILAR as readonly string[], ad).toContain(ad);
      expect(semaYolu(["$defs", "Uyarilar", "examples"])[0], ad).toContain(ad);
    }
  });
});

// --- toplu iş (`toplu_sorgu`): üç uygulama aynı alanları taşır; davranış `toplu/sozlesme.test.ts`tedir -------------------------------

describe("toplu iş", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  const zarfSemasi = json(join(SEMALAR, "zarf.schema.json"));
  ajv.addSchema(zarfSemasi);
  const semaKabul = ajv.compile({ $ref: zarfSemasi.$id });

  test.each([
    ["TopluAday", TopluAday],
    ["TopluIs", TopluIs],
    ["TopluDokum", TopluDokum],
  ] as const)("test_toplu_alanlari_sema_ve_model_ayni[%s]", (ad, model) => {
    const tanim = semaYolu(["$defs", ad]);
    expect(Object.keys(tanim.properties)).toEqual(Object.keys(model.shape)); // sıra da aynıdır
    expect(tanim.required).toEqual(Object.keys(model.shape)); // null olabilen alan da atlanamaz
    expect(tanim.additionalProperties).toBe(false);
  });

  // Her alan, her değerle: zod ile şema aynı hükmü verir. Tek uygulamada gevşeyen alan (atlanabilir, null, eksi, kesirli) burada düşer. Python testi aynı değerlerle şemayı pydantic'le karşılaştırır.
  test.each([
    ["TopluIs", TopluIs, (): Json => fixture("zarf", "gecerli_toplu").sonuclar[3], ["neden", "ayni", "durum", "dogrulama", "toplam", "adaylar", "belge_sirasi"]],
    ["TopluAday", TopluAday, (): Json => fixture("zarf", "gecerli_toplu").sonuclar[1].adaylar, ["belge_sirasi"]],
    ["TopluDokum", TopluDokum, (): Json => ({ istenen: 0, tam: 0, yarim: 0, yapilamayan: 0, gecersiz: 0, satirlar: [] }), []],
  ] as const)("test_toplu_alanlari_her_degerde_ayni_hukum[%s]", (ad, model, taban, nullOlabilen) => {
    const sema = ajv.compile({ $ref: `${zarfSemasi.$id}#/$defs/${ad}` });
    expect([model.safeParse(taban()).success, sema(taban())]).toEqual([true, true]);
    for (const alan of Object.keys(model.shape)) {
      const { [alan]: _silinen, ...eksik } = taban();
      expect([model.safeParse(eksik).success, sema(eksik)], `${alan} atlanmış`).toEqual([false, false]);
      for (const deger of [null, "x", "", 0, -1, 1.5, true, [], ["x"], {}]) {
        const veri = { ...taban(), [alan]: deger };
        expect(model.safeParse(veri).success, `${alan}=${JSON.stringify(deger)}`).toBe(sema(veri));
      }
    }
    const kabul = Object.keys(model.shape).filter((alan) => model.safeParse({ ...taban(), [alan]: null }).success);
    expect(kabul).toEqual([...nullOlabilen]);
  });

  test("test_zarf_alanlari_sema_ve_model_ayni_sirada", () => {
    const alanlar = Object.keys(semaYolu(["properties"]));
    expect(alanlar).toEqual(Object.keys(Zarf.shape));
    expect([alanlar[0], alanlar.at(-1)]).toEqual(["dokum", "kalanlar"]);
    for (const ad of ["dokum", "kalanlar"]) expect(semaYolu(["required"]), ad).not.toContain(ad);
  });

  test("test_toplu_is_birlesimin_sonunda", () => {
    expect(semaYolu(["$defs", "Sonuc", "oneOf"]).at(-1)).toEqual({ $ref: "#/$defs/TopluIs" });
    const { sonuclar } = Zarf.parse(fixture("zarf", "gecerli_toplu"));
    expect(new Set(sonuclar.map((s) => s.tip))).toEqual(new Set(["toplu_is"]));
  });

  // Python testi aynı adları taşır (`TOPLU_BOZMALARI`).
  test.each([
    ["dokum_yok", (v: Json) => delete v.dokum],
    ["dokum_null", (v: Json) => (v.dokum = null)],
    ["dokum_sayisi_yok", (v: Json) => delete v.dokum.yapilamayan],
    ["dokum_sayisi_metin", (v: Json) => (v.dokum.tam = "6")],
    ["dokum_satirsiz", (v: Json) => delete v.dokum.satirlar],
    ["dokumde_fazladan_alan", (v: Json) => (v.dokum.toplam = 8)],
    ["kalanlar_dizi", (v: Json) => (v.kalanlar = [])],
    ["yapilamayan_isin_satiri", (v: Json) => (v.sonuclar[3].kosu = "yapilamadi")],
    ["null_alan_yazilmamis", (v: Json) => delete v.sonuclar[0].belge_sirasi],
    ["fazladan_alan", (v: Json) => (v.sonuclar[0].aciklama = "x")],
    ["ayrilmis_alan_yazilmis", (v: Json) => (v.sonuclar[0].validity_signal = null)],
    ["kayit_baska_tip", (v: Json) => (v.sonuclar[3].kayitlar = [v.sonuclar[0].dogrulama])],
    ["dogrulama_baska_tip", (v: Json) => (v.sonuclar[0].dogrulama = v.sonuclar[3].kayitlar[0])],
    ["dort_aday", (v: Json) => (v.sonuclar[1].adaylar.kayitlar = Array.from({ length: 4 }, () => klon(v.sonuclar[1].adaylar.kayitlar[0])))],
    ["aday_sozu_yok", (v: Json) => delete v.sonuclar[1].adaylar.soz],
    ["gosterilen_eksi", (v: Json) => (v.sonuclar[3].gosterilen = -1)],
    ["belge_sirasi_eksi", (v: Json) => (v.sonuclar[6].belge_sirasi = -1)],
    ["yarim_is_nedensiz", (v: Json) => (v.sonuclar[5].neden = null)],
    ["tam_iste_neden", (v: Json) => (v.sonuclar[0].neden = "sure")],
    ["bilinmeyen_atifa_aday", (v: Json) => (v.sonuclar[1].dogrulama.var = "bilinmiyor")],
    ["eksik_is_uyarisiz", (v: Json) => (v.uyari = ["olumsuz_bulgu_var"])],
    ["yalniz_yarim_uyarisiz", (v: Json) => Object.assign(v, { uyari: [], dokum: { ...v.dokum, tam: 7, yapilamayan: 0 } })],
    ["yalniz_yapilamayan_uyarisiz", (v: Json) => Object.assign(yarimsiz(v), { uyari: [], dokum: { ...v.dokum, tam: 7, yarim: 0 } })],
    ["yapilamayan_kalansiz", (v: Json) => Object.assign(yarimsiz(v), { kalanlar: null, dokum: { ...v.dokum, tam: 7, yarim: 0 } })],
    ["yapilamayan_kalani_yazilmamis", (v: Json) => delete v.kalanlar],
    ["yarim_is_kalansiz", (v: Json) => Object.assign(v, { kalanlar: null, dokum: { ...v.dokum, tam: 7, yapilamayan: 0 } })],
    ["yarim_isin_kalani_yazilmamis", (v: Json) => delete Object.assign(v, { dokum: { ...v.dokum, tam: 7, yapilamayan: 0 } }).kalanlar],
    ["kalanlar_bos_nesne", (v: Json) => (v.kalanlar = {})],
    ["kalanlar_bos_listeler", (v: Json) => (v.kalanlar = { atiflar: [], aramalar: [], belgeler: [] })],
    ["kalanlar_liste_degil", (v: Json) => (v.kalanlar = { aramalar: "k3" })],
    ["kalanlar_baska_alan", (v: Json) => (v.kalanlar = { isler: v.kalanlar.aramalar })],
    ["yarim_satir_dokumde_yok", (v: Json) => Object.assign(v.dokum, { tam: 7, yarim: 0 })],
    ["yarim_satirda_neden_yazilmamis", (v: Json) => delete v.sonuclar[5].neden],
  ] as [string, (v: Json) => void][])("test_toplu_gecersiz_bicimler_iki_tarafta_reddedilir[%s]", (ad, boz) => {
    const veri = fixture("zarf", "gecerli_toplu");
    zarfGecerliOlmali(veri, "taban");
    expect(semaKabul(veri), "taban: şema").toBe(true);
    boz(veri);
    zarfGecersizOlmali(veri, ad);
    expect(semaKabul(veri), `${ad}: şema`).toBe(false);
  });

  test("test_eksiksiz_dokum_uyari_ve_kalan_istemez", () => {
    // Geçersiz iş eksik sayılmaz: `kalanlar`a girmez, uyarısı da gerekmez.
    const veri = yarimsiz(fixture("zarf", "gecerli_toplu"));
    Object.assign(veri, { uyari: [], kalanlar: null, dokum: { ...veri.dokum, tam: 7, yarim: 0, yapilamayan: 0, gecersiz: 1 } });
    zarfGecerliOlmali(veri);
    expect(semaKabul(veri)).toBe(true);
  });

  // Kaynak yanıt verdi ve kayıt gelmedi: aynı girdi aynı yanıtı alır, iş `kalanlar`a girmez. Uyarı yine zorunludur, yapılamayan iş yine kalan ister.
  test("test_kayit_gelmeyen_is_kalan_istemez", () => {
    const veri = fixture("zarf", "gecerli_toplu");
    Object.assign(veri, { kalanlar: null, dokum: { ...veri.dokum, tam: 7, yapilamayan: 0 } });
    veri.sonuclar[5].neden = "kayit_gelmedi";
    zarfGecerliOlmali(veri);
    expect(semaKabul(veri)).toBe(true);
    for (const boz of [{ uyari: ["olumsuz_bulgu_var"] }, { dokum: { ...veri.dokum, tam: 6, yapilamayan: 1 } }]) {
      zarfGecersizOlmali({ ...veri, ...boz });
      expect(semaKabul({ ...veri, ...boz })).toBe(false);
    }
  });

  test("test_eski_zarfta_dokum_null_olamaz", () => {
    const veri = { ...fixture("zarf", "gecerli_sonuc_var"), dokum: null };
    zarfGecersizOlmali(veri);
    expect(semaKabul(veri)).toBe(false);
  });

  // `kalanlar` girdinin kendisidir: üç listeden birinin dolu olması yeter.
  test.each([["atiflar"], ["aramalar"], ["belgeler"]])("test_kalanlarda_tek_liste_yeter[%s]", (liste) => {
    const veri = { ...fixture("zarf", "gecerli_toplu"), kalanlar: { [liste]: [{ ad: "x" }] } };
    zarfGecerliOlmali(veri);
    expect(semaKabul(veri)).toBe(true);
  });

  // İçerik yoksa yarım işin satırı yazılmaz: satır sayısı dökümden az olabilir, çok olamaz. İki sayının karşılaştırması JSON Şemada yazılamaz (yalnız `yarim: 0` hâli yazılır): açıklamasında söyler.
  test("test_yarim_satir_sayisi_dokumu_asmaz", () => {
    const veri = fixture("zarf", "gecerli_toplu");
    Object.assign(veri.dokum, { tam: 5, yarim: 2 });
    zarfGecerliOlmali(veri, "satırı yazılmayan yarım iş");
    expect(semaKabul(veri)).toBe(true);
    Object.assign(veri.sonuclar[0], { kosu: "yarim", neden: "sure" });
    zarfGecerliOlmali(veri, "iki satır, iki iş");
    Object.assign(veri.sonuclar[3], { kosu: "yarim", neden: "sure" });
    zarfGecersizOlmali(veri, "üç satır, iki iş");
    expect(Zarf.safeParse(veri).error?.issues.map((s) => s.path.join("."))).toEqual(["dokum.yarim"]);
    expect(semaKabul(veri)).toBe(true);
    expect(semaYolu(["$defs", "TopluDokum", "description"])).toContain("Yarım koşan satır sayısı yarim'ı aşmaz (içerik yoksa satır yazılmaz); sayıyı zod ve Python denetler.");
  });

  // Toplama JSON Şemada yazılamaz: zod ve Python denetler, şema açıklamasında söyler.
  test.each([[{ istenen: 14 }], [{ istenen: 0 }], [{ gecersiz: 1 }], [{ tam: 0, yapilamayan: 0 }]])("test_dokum_toplami_tutar[%j]", (ek) => {
    const veri = fixture("zarf", "gecerli_toplu");
    Object.assign(veri.dokum, ek);
    zarfGecersizOlmali(veri);
    expect(semaKabul(veri)).toBe(true);
    expect(semaYolu(["$defs", "TopluDokum", "description"])).toContain("istenen = tam + yarim + yapilamayan + gecersiz; toplamı zod ve Python denetler.");
  });

  // İki dizinin karşılaştırması JSON Şemada yazılamaz: zod ve Python denetler, şema açıklamasında söyler.
  test("test_belge_sirasi_belgeler_icinde", () => {
    for (const yol of [["belge_sirasi"], ["adaylar", "belge_sirasi"]]) {
      const veri = icAlan("gecerli_toplu", "sonuclar", 2, ...yol)(2);
      zarfGecersizOlmali(veri, yol.join("."));
      expect(semaKabul(veri)).toBe(true);
      zarfGecerliOlmali(icAlan("gecerli_toplu", "sonuclar", 2, ...yol)(1), yol.join("."));
    }
    for (const tanim of ["TopluIs", "TopluAday"]) expect(semaYolu(["$defs", tanim, "properties", "belge_sirasi", "description"]), tanim).toMatch(/belgeler dizisindeki yeri .*Dizide var olduğunu zod ve Python denetler\.$/);
  });

  test("test_sorgu_aciklamasi_toplu_istisnasini_soyler", () => {
    expect(semaYolu(["properties", "sorgu", "description"])).toBe("Aracın girdisi, olduğu gibi; toplu_sorgu'da işlerin adları.");
  });

  // Kurum belgesi işin kendi kaydı olabilir, atıf adayı olamaz: aday yalnız karar ve mevzuattır.
  test("test_kurum_belgesi_is_kaydidir_aday_degildir", () => {
    const veri = fixture("zarf", "gecerli_toplu_kurum_belgesi");
    zarfGecerliOlmali(veri);
    expect(semaKabul(veri)).toBe(true);
    const adayli = fixture("zarf", "gecerli_toplu");
    adayli.sonuclar[1].adaylar.kayitlar = [veri.sonuclar[0].kayitlar[0]];
    zarfGecersizOlmali(adayli);
    expect(semaKabul(adayli)).toBe(false);
  });

  test("test_toplu_eksik_uyarisi_kayitli", () => {
    expect(BILINEN_UYARILAR as readonly string[]).toContain("toplu_eksik");
    expect(semaYolu(["$defs", "Uyarilar", "examples"])[0]).toContain("toplu_eksik");
  });

  test("test_satir_sayaci_uyarilari_kayitli", () => {
    expect(BILINEN_UYARILAR as readonly string[]).toContain("satir_sayaci_uyusmuyor");
    expect(semaYolu(["$defs", "Uyarilar", "examples"])[0]).toContain("satir_sayaci_uyusmuyor");
    expect(BILINEN_UYARI_ONEKLERI as readonly string[]).toContain("okunamayan_satir/");
    expect(semaYolu(["$defs", "Uyarilar", "x-bilinen-onekler"])).toContain("okunamayan_satir/");
    expect(semaYolu(["$defs", "Uyarilar", "description"])).toContain("okunamayan_satir/<sayı>");
  });
});

describe("kapı içi tipler", () => {
  test("test_cagri_sonucu_ve_kaynak_sonucu_tipleri", () => {
    const tamam: CagriSonucu<AramaSonucu> = { tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [] } };
    const hata: CagriSonucu = { tamam: false, sebep: "http_503", ayrinti: "sentetik" };
    if (tamam.tamam) expectTypeOf(tamam.veri).toEqualTypeOf<AramaSonucu>();
    if (!hata.tamam) expectTypeOf(hata.sebep).toEqualTypeOf<Sebep>();

    const ogeler: Sonuc[] = [];
    const kaynakTamam: KaynakSonucu = { kaynak: "bedesten", tamam: true, ogeler, toplam: 0, uyarilar: [] };
    const kaynakHata: KaynakSonucu = { kaynak: "yargitay", tamam: false, sebep: "hiz_siniri" };
    expect(kaynakTamam.tamam && kaynakHata.tamam === false).toBe(true);
    if (!kaynakHata.tamam) expectTypeOf(kaynakHata.sebep).toEqualTypeOf<Sebep>();
  });
});
