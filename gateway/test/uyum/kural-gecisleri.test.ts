// Kural geçişleri (iniş hazırlığı): tetiği değişen / yeni katalog kuralları GERÇEK derlenmiş katalogla sabitlenir.
// Kaynak: task-9-kararlar.md (fesih_ve_iade, aracilik_sistemi, yurt_ici_aktarim, bilgi_verme `her_zaman`), sema-istekleri.md Ş1/Ş2/Ş4 (ödeme, bankacılık).
// İşleme şartı kuralları (Ş13) rol matrisiyle birlikte `test/araclar/uyum.test.ts` içinde sınanır. Düz Node, ağ yok.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

import kurallarJson from "../../src/uretilen/kurallar.json";
import { uyumDegerlendir, type UyumDegerlendirmesi } from "../../src/uyum/motor";
import { Katalog, ProjeProfili, type Kural } from "../../src/uyum/tipler";
import { ayristir } from "../../src/tr-uri";

const KATALOG: Katalog = Katalog.parse(kurallarJson as unknown);
const KURAL = new Map(KATALOG.kurallar.map((k) => [k.kimlik, k] as const));
/** Yanıtta dönebilen (taslak olmayan) kurallar. */
const DONEBILIR = KATALOG.kurallar.filter((k) => k.durum !== "taslak");
const SIMDI = new Date("2026-12-21T09:00:00Z");

type Hukum = "yukumluluk" | `kosullu[${string}]` | "yok";
const degerlendir = (profil: Record<string, unknown>): UyumDegerlendirmesi => uyumDegerlendir(KATALOG, ProjeProfili.parse(profil), { simdi: SIMDI });
function hukum(d: UyumDegerlendirmesi, kimlik: string): Hukum {
  if (d.yukumlulukler.some((r) => r.kimlik === kimlik)) return "yukumluluk";
  const k = d.kosullu.find((r) => r.kimlik === kimlik);
  return k === undefined ? "yok" : `kosullu[${[...k.netlestiren_alanlar].sort().join(",")}]`;
}
/** Kuralın ajana giden serbest metinleri. Dayanaklar yoktur: alıntı resmî metnin kopyasıdır, `dogrulama_kaynagi: arsiv_tohum` değeri de her kuralda bulunur. */
const gorunenMetinler = (k: Kural): string[] => [k.baslik, k.yukumluluk, k.celiski_notu?.not ?? "", ...(k.istisnalar ?? []).map((i) => i.ozet)];
/** Yönetmeliğin TL ile yazdığı bildirim eşiği (39080 m.82): ceza tutarı değildir, her yıl yeniden değerlenmez. Tutar testleri yalnız bu sözü ayırır; başka bir tutar yine «Kanunda yazan tutar» kalıbını ister. */
const YONETMELIK_ESIGI = "son on iki ayın işlem tutarı 50 milyon TL'yi aşarsa";
/** 200713012 m.5/1-b, c'deki kimlik tespiti eşikleri (son değişiklik RG 7/10/2026-33393): ceza değildir, yeniden değerlemeyle artmaz; yalnız kimlik tespiti kuralında geçer. */
const MASAK_ESIKLERI = ["toplamı 370.000 TL veya üzerindeyse", "(kripto varlık hizmet sağlayıcıda sınır 30.000 TL'dir)", "bu tutar 30.000 TL veya üzerindeyse"] as const;
const esiksiz = (metin: string): string => [YONETMELIK_ESIGI, ...MASAK_ESIKLERI].reduce((m, esik) => m.replace(esik, ""), metin);
/** Tablo: [ad, profil, kural kimliği → beklenen hüküm]. Her satır kuralın o profildeki hükmünü sabitler. */
function tablo(satirlar: Array<[string, Record<string, unknown>, Record<string, Hukum>]>): void {
  for (const [ad, profil, beklenen] of satirlar) {
    const d = degerlendir(profil);
    expect(Object.fromEntries(Object.keys(beklenen).map((k) => [k, hukum(d, k)])), ad).toEqual(beklenen);
  }
}

describe("kural geçişleri: katalog durumu", () => {
  test("geçiş kuralları katalogda ve taslak değil (kalıcı taslak olan bankacılık/ödeme kuralları hariç)", () => {
    const TASLAK_OLMAYAN = [
      "e_ticaret.abonelik.fesih_ve_iade",
      "e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk",
      "kvkk.isleme.yurt_ici_aktarim",
      "kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi",
      "kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri",
      "bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi",
      "bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi",
      "bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari",
      "odeme.izin.odeme_hizmeti_tcmb_izni",
      "odeme.izin.elektronik_para_ihraci_izni",
      "odeme.bildirim.faaliyet_baslama_ve_degisiklik",
      "odeme.kayit.yurt_ici_saklama",
    ];
    for (const k of TASLAK_OLMAYAN) expect(KURAL.get(k)?.durum, k).toBeDefined();
    for (const k of TASLAK_OLMAYAN) expect(KURAL.get(k)?.durum, k).not.toBe("taslak");
  });

  test("kalıcı taslaklar taslak kalır; eski ödeme kimliği (banka_izni) katalogda yok, TCMB adıyla var", () => {
    expect(KURAL.get("odeme.bilgi_sistemleri.banka_usul_esaslari")?.durum).toBe("taslak");
    expect(KURAL.get("bankacilik.bilgi_sistemleri.yonetmelik_yurt_ici_saklama")?.durum).toBe("taslak");
    expect(KURAL.has("odeme.izin.odeme_hizmeti_banka_izni")).toBe(false);
    expect(KURAL.has("odeme.izin.odeme_hizmeti_tcmb_izni")).toBe(true);
    // ilgili bağlantıları eski kimliği anmaz
    for (const k of KATALOG.kurallar) expect(k.ilgili, k.kimlik).not.toContain("odeme.izin.odeme_hizmeti_banka_izni");
  });

  test("izin kuralları lisans_gerektirir; yurt içi saklama kuralı yurt_ici_zorunlu etkisini korur", () => {
    expect(KURAL.get("odeme.izin.odeme_hizmeti_tcmb_izni")?.lisans_gerektirir).toBe(true);
    expect(KURAL.get("odeme.izin.elektronik_para_ihraci_izni")?.lisans_gerektirir).toBe(true);
    expect(KURAL.get("odeme.kayit.yurt_ici_saklama")?.veri_yeri_etkisi).toBe("yurt_ici_zorunlu");
  });
});

/** Katalogdaki taslakların TAM kümesi (son inceleme R2 I-4: taslakların tamamı pinlenir; bir kural taslaktan çıkarken ya da yeni taslak eklenirken bu liste bilerek değiştirilir). */
const TASLAK_KIMLIKLERI = [
  "bankacilik.bilgi_sistemleri.yonetmelik_yurt_ici_saklama",
  "kamu.veri_yeri.genelge_2019_12_kamu_verisi",
  "kvkk.imha.periyodik_imha",
  "kvkk.imha.saklama_ve_imha_politikasi",
  "kvkk.verbis.bildirim_icerigi_ve_degisiklik",
  "kvkk.verbis.sicile_kayit",
  "kvkk.veri_ihlali.kurul_72_saat",
  "odeme.bilgi_sistemleri.banka_usul_esaslari",
] as const;

describe("kural geçişleri: taslak kilidi ve durum karışımı (son inceleme R2 I-4, I-5)", () => {
  test("taslak kimlikleri TAM şu küme (8): hiçbiri sessizce terfi etmemiş, hiçbir yeni taslak sessizce eklenmemiş", () => {
    expect(KATALOG.kurallar.filter((k) => k.durum === "taslak").map((k) => k.kimlik).sort()).toEqual([...TASLAK_KIMLIKLERI]);
  });

  test("8 taslağın HEPSİ terfi_kilidi: true taşır; terfi_kilidi taşıyan her kural taslaktır (parametre hilesi tek koruma değil)", () => {
    for (const kimlik of TASLAK_KIMLIKLERI) expect(KURAL.get(kimlik)?.terfi_kilidi, kimlik).toBe(true);
    expect(KATALOG.kurallar.filter((k) => k.terfi_kilidi === true).map((k) => k.kimlik).sort()).toEqual([...TASLAK_KIMLIKLERI]);
  });

  // `kaynak_dogrulandi` (bağımsız incelemesi yapılmamış) kural yayımlanabilir ama bugün yoktur: 28. turun on bir kuralı 28 Aralık 2026'da onaylandı.
  test("katalogda hukukcu_onayli yok; durumlar yalnız taslak / ajan_incelemeli (kullanıcı kararı 2026-12-21: gerçek hukukçu yok)", () => {
    expect(KATALOG.kurallar.filter((k) => k.durum === "hukukcu_onayli").map((k) => k.kimlik)).toEqual([]);
    expect([...new Set(KATALOG.kurallar.map((k) => k.durum))].sort()).toEqual(["ajan_incelemeli", "taslak"]);
  });
});

describe("kural geçişleri: abonelik ve aracılık (6502, task-9-kararlar.md #3, #4)", () => {
  const FESIH = "e_ticaret.abonelik.fesih_ve_iade";
  const ARACILIK = "e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk";

  test("fesih_ve_iade: yalnız tüketiciye satış VE abonelik modeli; abonelik yoksa ya da B2B ise doğmaz; bilinmiyorsa koşullu", () => {
    tablo([
      ["b2c_abonelik", { b2c_satis: true, abonelik_modeli: true }, { [FESIH]: "yukumluluk" }],
      ["b2c_tek_seferlik", { b2c_satis: true, abonelik_modeli: false }, { [FESIH]: "yok" }],
      ["b2b_abonelik", { b2c_satis: false, abonelik_modeli: true }, { [FESIH]: "yok" }],
      ["b2c_abonelik_bilinmiyor", { b2c_satis: true, abonelik_modeli: "bilinmiyor" }, { [FESIH]: "kosullu[abonelik_modeli]" }],
      ["b2c_abonelik_yok_alan", { b2c_satis: true }, { [FESIH]: "kosullu[abonelik_modeli]" }],
      ["abonelik_var_b2c_bilinmiyor", { abonelik_modeli: true }, { [FESIH]: "kosullu[b2c_satis]" }],
      ["b2c_degil_abonelik_bilinmiyor", { b2c_satis: false }, { [FESIH]: "yok" }], // üçlü mantık: kesin false baskın
      ["bos_profil", {}, { [FESIH]: "kosullu[abonelik_modeli,b2c_satis]" }],
    ]);
  });

  test("aracilik_sistemi_ve_sorumluluk: aracılık VE tüketiciye satış; salt B2B aracılık doğmaz", () => {
    tablo([
      ["b2c_aracilik", { aracilik_hizmeti: true, b2c_satis: true }, { [ARACILIK]: "yukumluluk" }],
      ["b2b_aracilik", { aracilik_hizmeti: true, b2c_satis: false }, { [ARACILIK]: "yok" }],
      ["aracilik_yok", { aracilik_hizmeti: false, b2c_satis: true }, { [ARACILIK]: "yok" }],
      ["b2c_bilinmiyor", { aracilik_hizmeti: true }, { [ARACILIK]: "kosullu[b2c_satis]" }],
      ["aracilik_bilinmiyor", { b2c_satis: true }, { [ARACILIK]: "kosullu[aracilik_hizmeti]" }],
    ]);
  });
});

describe("kural geçişleri: kvkk.isleme.yurt_ici_aktarim (Ş14)", () => {
  const AKTARIM = "kvkk.isleme.yurt_ici_aktarim";
  test("kişisel veri VE yurt içi üçüncü kişiye aktarım; aktarım yoksa ya da kişisel veri yoksa doğmaz; bilinmiyorsa koşullu", () => {
    tablo([
      ["aktarim_var", { kisisel_veri: true, yurt_ici_aktarim: true }, { [AKTARIM]: "yukumluluk" }],
      ["aktarim_yok", { kisisel_veri: true, yurt_ici_aktarim: false }, { [AKTARIM]: "yok" }],
      ["aktarim_bilinmiyor", { kisisel_veri: true, yurt_ici_aktarim: "bilinmiyor" }, { [AKTARIM]: "kosullu[yurt_ici_aktarim]" }],
      ["aktarim_alan_yok", { kisisel_veri: true }, { [AKTARIM]: "kosullu[yurt_ici_aktarim]" }],
      ["kisisel_veri_yok", { kisisel_veri: false, yurt_ici_aktarim: true }, { [AKTARIM]: "yok" }],
      ["kisisel_veri_bilinmiyor", { kisisel_veri: "bilinmiyor", yurt_ici_aktarim: true }, { [AKTARIM]: "kosullu[kisisel_veri]" }],
    ]);
  });
  test("rol kapısı yoktur: veri işleyen de yurt içi aktarım yapabilir (kural rol ayrımı yapmaz)", () => {
    tablo([["isleyen", { kisisel_veri: true, veri_isleme_rolu: "isleyen", yurt_ici_aktarim: true }, { [AKTARIM]: "yukumluluk" }]]);
  });
});

describe("kural geçişleri: 7545 bilgi verme `her_zaman` (Ş9)", () => {
  const BILGI = "kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi";
  test("her profilde yükümlülük: boş profil, bilinmeyen alanlar, kamu dışı sektör, kişisel veri yok", () => {
    tablo([
      ["bos", {}, { [BILGI]: "yukumluluk" }],
      ["sektor_bilinmiyor", { sektor: "bilinmiyor" }, { [BILGI]: "yukumluluk" }],
      ["saas_kv_yok", { sektor: "saas", kisisel_veri: false, log_tutma: false, kamu_kurumu_musterisi: false }, { [BILGI]: "yukumluluk" }],
      ["bankacilik", { sektor: "bankacilik" }, { [BILGI]: "yukumluluk" }],
    ]);
  });
  test("tetik biçimi `her_zaman: true` (vekil sektör listesi geri gelmemiş)", () => {
    expect(KURAL.get(BILGI)?.tetik).toEqual({ her_zaman: true });
  });
});

describe("kural geçişleri: 7545 kamu bilişim sistemleri kriterleri `kritik_altyapi` kolu (Ş6)", () => {
  const KRIT = "kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri";
  test("tetik: herhangi[kamu_kurumu_musterisi, sektor: kamu, kritik_altyapi]", () => {
    expect(KURAL.get(KRIT)?.tetik).toEqual({ herhangi: [{ kamu_kurumu_musterisi: true }, { sektor: "kamu" }, { kritik_altyapi: true }] });
  });
  test("kritik altyapı kamu müşterisi olmadan da yükümlülük; açıkça false ve kamu değilse doğmaz; bilinmiyorsa koşullu [kritik_altyapi]", () => {
    tablo([
      ["kritik_ozel_sektor", { sektor: "saas", kamu_kurumu_musterisi: false, kritik_altyapi: true }, { [KRIT]: "yukumluluk" }],
      ["kritik_degil", { sektor: "e_ticaret", kamu_kurumu_musterisi: false, kritik_altyapi: false }, { [KRIT]: "yok" }],
      ["kritik_bilinmiyor", { sektor: "e_ticaret", kamu_kurumu_musterisi: false, kritik_altyapi: "bilinmiyor" }, { [KRIT]: "kosullu[kritik_altyapi]" }],
      ["kritik_alan_yok", { sektor: "e_ticaret", kamu_kurumu_musterisi: false }, { [KRIT]: "kosullu[kritik_altyapi]" }],
      ["bankacilik_kendiliginden_kritik_degil", { sektor: "bankacilik", kamu_kurumu_musterisi: false }, { [KRIT]: "kosullu[kritik_altyapi]" }],
      ["kamu_musterisi_kritik_bilinmiyor", { sektor: "saas", kamu_kurumu_musterisi: true }, { [KRIT]: "yukumluluk" }],
      ["kamu_sektoru_kritik_bilinmiyor", { sektor: "kamu", kamu_kurumu_musterisi: false }, { [KRIT]: "yukumluluk" }],
      ["kamu_musterisi_bilinmiyor_kritik_bilinmiyor", { sektor: "saas", kamu_kurumu_musterisi: "bilinmiyor" }, { [KRIT]: "kosullu[kamu_kurumu_musterisi,kritik_altyapi]" }],
      ["kamu_musterisi_bilinmiyor_kritik_false", { sektor: "saas", kamu_kurumu_musterisi: "bilinmiyor", kritik_altyapi: false }, { [KRIT]: "kosullu[kamu_kurumu_musterisi]" }],
      ["sektor_bilinmiyor_hepsi_false", { kamu_kurumu_musterisi: false, kritik_altyapi: false }, { [KRIT]: "kosullu[sektor]" }],
    ]);
  });
});

describe("kural geçişleri: bankacılık kuralları banka hizmet sağlayıcısına da bağlanır (Ş4)", () => {
  const BANKA_KURALLARI = [
    "bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi",
    "bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi",
    "bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari",
  ];
  const hepsi = (h: Hukum): Record<string, Hukum> => Object.fromEntries(BANKA_KURALLARI.map((k) => [k, h]));

  test("sektör bankacılık YA DA banka hizmet sağlayıcısı: biri doğruysa yükümlülük; ikisi de yanlışsa doğmaz; bilinmiyorsa koşullu", () => {
    tablo([
      ["banka", { sektor: "bankacilik", banka_hizmet_saglayicisi: false }, hepsi("yukumluluk")],
      ["banka_alan_yok", { sektor: "bankacilik" }, hepsi("yukumluluk")], // herhangi: bir kol doğruysa diğeri bilinmese de doğru
      ["hizmet_saglayici", { sektor: "saas", banka_hizmet_saglayicisi: true }, hepsi("yukumluluk")],
      ["saticidan_ibaret", { sektor: "saas", banka_hizmet_saglayicisi: false }, hepsi("yok")],
      ["e_ticaret", { sektor: "e_ticaret", banka_hizmet_saglayicisi: false }, hepsi("yok")],
      ["alan_bilinmiyor", { sektor: "saas", banka_hizmet_saglayicisi: "bilinmiyor" }, hepsi("kosullu[banka_hizmet_saglayicisi]")],
      ["alan_yok", { sektor: "saas" }, hepsi("kosullu[banka_hizmet_saglayicisi]")],
      ["sektor_bilinmiyor_hizmet_yok", { banka_hizmet_saglayicisi: false }, hepsi("kosullu[sektor]")],
    ]);
  });

  test("taslak yonetmelik_yurt_ici_saklama kuralı (Ş4 tetiğiyle) hiçbir yanıtta görünmez", () => {
    for (const profil of [{ sektor: "bankacilik" }, { banka_hizmet_saglayicisi: true }, {}]) {
      expect(hukum(degerlendir(profil), "bankacilik.bilgi_sistemleri.yonetmelik_yurt_ici_saklama"), JSON.stringify(profil)).toBe("yok");
    }
  });
});

describe("kural geçişleri: 6493 ödeme kuralları (Ş1/Ş2); bankalar ve PSP kullanan mağazalar hariç", () => {
  const IZIN = "odeme.izin.odeme_hizmeti_tcmb_izni";
  const EPARA = "odeme.izin.elektronik_para_ihraci_izni";
  const BILDIRIM = "odeme.bildirim.faaliyet_baslama_ve_degisiklik";
  const KAYIT = "odeme.kayit.yurt_ici_saklama";
  const USUL = "odeme.bilgi_sistemleri.banka_usul_esaslari";

  test("ödeme hizmeti sunan: izin + bildirim + kayıt; e-para izni doğmaz", () => {
    tablo([["odeme", { sektor: "fintech_odeme", odeme_hizmeti_sunma: true, elektronik_para_ihraci: false }, { [IZIN]: "yukumluluk", [EPARA]: "yok", [BILDIRIM]: "yukumluluk", [KAYIT]: "yukumluluk", [USUL]: "yok" }]]);
  });
  test("açık bankacılık (ödeme emri başlatma, hesap bilgisi hizmeti; fon tutulmaz, ödeme alınmaz): izin + bildirim + kayıt yükümlülüktür; alan false yazılırsa hiçbiri dönmez", () => {
    // 6493 m.12/1-f ve g: bu iki hizmette fon tutulması aranmaz. Alan açıklaması bunu söyler (düzeltme 3, B10); ikinci satır, açıklama yanlış anlaşılıp `false` yazıldığında neyin kaybolduğunu gösterir.
    const PROFIL = { sektor: "fintech_odeme", odeme_alma: false, elektronik_para_ihraci: false };
    tablo([
      ["acik_bankacilik", { ...PROFIL, odeme_hizmeti_sunma: true }, { [IZIN]: "yukumluluk", [EPARA]: "yok", [BILDIRIM]: "yukumluluk", [KAYIT]: "yukumluluk", [USUL]: "yok" }],
      ["acik_bankacilik_false_yazilirsa", { ...PROFIL, odeme_hizmeti_sunma: false }, { [IZIN]: "yok", [EPARA]: "yok", [BILDIRIM]: "yok", [KAYIT]: "yok", [USUL]: "yok" }],
    ]);
  });
  test("e-para ihraç eden: e-para izni + bildirim + kayıt; ödeme hizmeti izni doğmaz", () => {
    tablo([["epara", { sektor: "fintech_odeme", odeme_hizmeti_sunma: false, elektronik_para_ihraci: true }, { [IZIN]: "yok", [EPARA]: "yukumluluk", [BILDIRIM]: "yukumluluk", [KAYIT]: "yukumluluk", [USUL]: "yok" }]]);
  });
  test("banka ödeme hizmeti sunsa da (odeme_hizmeti_sunma: true) ödeme/e-para kuruluşu kuralları dönmez (6493 m.13/1-a: banka zaten ödeme hizmeti sağlayıcısıdır; p16 beklentisi); sektör bilinmiyorsa koşullu", () => {
    const YOK_HEPSI = { [IZIN]: "yok", [EPARA]: "yok", [BILDIRIM]: "yok", [KAYIT]: "yok", [USUL]: "yok" } as const;
    tablo([
      ["banka_odeme", { sektor: "bankacilik", odeme_hizmeti_sunma: true, elektronik_para_ihraci: false }, YOK_HEPSI],
      ["banka_epara", { sektor: "bankacilik", odeme_hizmeti_sunma: false, elektronik_para_ihraci: true }, YOK_HEPSI],
      ["banka_ikisi", { sektor: "bankacilik", odeme_hizmeti_sunma: true, elektronik_para_ihraci: true }, YOK_HEPSI],
      ["fintech_odeme_sektoru", { sektor: "fintech_odeme", odeme_hizmeti_sunma: true, elektronik_para_ihraci: true }, { [IZIN]: "yukumluluk", [EPARA]: "yukumluluk", [BILDIRIM]: "yukumluluk", [KAYIT]: "yukumluluk", [USUL]: "yok" }],
      ["sektor_bilinmiyor_odeme", { odeme_hizmeti_sunma: true, elektronik_para_ihraci: false }, { [IZIN]: "kosullu[sektor]", [EPARA]: "yok", [BILDIRIM]: "kosullu[sektor]", [KAYIT]: "kosullu[sektor]" }],
    ]);
  });
  test("PSP kullanan sıradan mağaza/fintech ödeme kuruluşu değildir: hiçbiri doğmaz (odeme_alma true olsa da)", () => {
    tablo([["psp", { odeme_alma: true, odeme_hizmeti_sunma: false, elektronik_para_ihraci: false, sektor: "fintech_odeme" }, { [IZIN]: "yok", [EPARA]: "yok", [BILDIRIM]: "yok", [KAYIT]: "yok", [USUL]: "yok" }]]);
  });
  test("alanlar bilinmiyorsa koşullu (herhangi: iki alan da netleştirir); ödeme_alma tek başına tetiklemez", () => {
    tablo([
      ["alanlar_yok", { sektor: "fintech_odeme", odeme_alma: true }, { [IZIN]: "kosullu[odeme_hizmeti_sunma]", [EPARA]: "kosullu[elektronik_para_ihraci]", [BILDIRIM]: "kosullu[elektronik_para_ihraci,odeme_hizmeti_sunma]", [KAYIT]: "kosullu[elektronik_para_ihraci,odeme_hizmeti_sunma]", [USUL]: "yok" }],
      ["alanlar_ve_sektor_yok", { odeme_alma: true }, { [IZIN]: "kosullu[odeme_hizmeti_sunma,sektor]", [EPARA]: "kosullu[elektronik_para_ihraci,sektor]", [BILDIRIM]: "kosullu[elektronik_para_ihraci,odeme_hizmeti_sunma,sektor]", [KAYIT]: "kosullu[elektronik_para_ihraci,odeme_hizmeti_sunma,sektor]", [USUL]: "yok" }],
      ["odeme_var_epara_bilinmiyor", { sektor: "fintech_odeme", odeme_hizmeti_sunma: true }, { [IZIN]: "yukumluluk", [EPARA]: "kosullu[elektronik_para_ihraci]", [BILDIRIM]: "yukumluluk", [KAYIT]: "yukumluluk" }],
    ]);
  });
  test("kayit.yurt_ici_saklama: sistem işleticiliği tetikte yoktur (Ş3 reddedildi) ve kural metni bunu söyler", () => {
    expect(KURAL.get(KAYIT)?.tetik).toEqual({ tum: [{ herhangi: [{ odeme_hizmeti_sunma: true }, { elektronik_para_ihraci: true }] }, { degil: { sektor: "bankacilik" } }] });
    expect(KURAL.get(KAYIT)?.yukumluluk).toContain("sistem işleticiliği (6493 m.4-5) bu kuralın tetiğinde olmaz");
  });
});

describe("kural geçişleri: 28. turda eklenen kurallar yalnız muhatabına döner", () => {
  const ICERIK = "e_ticaret.abonelik.sozlesme_icerigi";
  const DOGRULAMA = "e_ticaret.aracilik.satici_dogrulama", SOZLESME = "e_ticaret.aracilik.sozlesme_ve_haksiz_uygulama";
  const KORUMA = "odeme.fon.koruma_hesabi", GUVENLIK = "odeme.guvenlik.kimlik_dogrulama";
  const MASAK = ["kimlik_tespiti", "supheli_islem", "muhafaza_ve_bilgi"].map((k) => `odeme.masak.${k}`);
  const hepsi = (kimlikler: readonly string[], h: Hukum): Record<string, Hukum> => Object.fromEntries(kimlikler.map((k) => [k, h]));

  test("abonelik sözleşmesinin içeriği fesih kuralıyla birlikte döner: tüketiciye satış VE abonelik; biri bilinmiyorsa koşullu", () => {
    expect(KURAL.get(ICERIK)?.tetik).toEqual(KURAL.get("e_ticaret.abonelik.fesih_ve_iade")!.tetik);
    tablo([
      ["b2c_abonelik", { b2c_satis: true, abonelik_modeli: true }, { [ICERIK]: "yukumluluk" }],
      ["b2c_tek_seferlik", { b2c_satis: true, abonelik_modeli: false }, { [ICERIK]: "yok" }],
      ["b2b_abonelik", { b2c_satis: false, abonelik_modeli: true }, { [ICERIK]: "yok" }],
      ["abonelik_bilinmiyor", { b2c_satis: true }, { [ICERIK]: "kosullu[abonelik_modeli]" }],
    ]);
  });

  test("pazar yeri kuralları işletmeler arası pazar yerine de döner (6563 m.2/1-f alıcıyı tüketiciyle sınırlamaz), kendi malını satana dönmez", () => {
    tablo([
      ["tuketici_pazar_yeri", { aracilik_hizmeti: true, b2c_satis: true }, hepsi([DOGRULAMA, SOZLESME], "yukumluluk")],
      ["isletmeler_arasi", { aracilik_hizmeti: true, b2c_satis: false }, hepsi([DOGRULAMA, SOZLESME], "yukumluluk")],
      ["kendi_magazasi", { aracilik_hizmeti: false, b2c_satis: true, elektronik_ticaret: true }, hepsi([DOGRULAMA, SOZLESME], "yok")],
      ["bilinmiyor", { elektronik_ticaret: true }, hepsi([DOGRULAMA, SOZLESME], "kosullu[aracilik_hizmeti]")],
    ]);
  });

  test("fon koruma ve kimlik doğrulama ödeme ve elektronik para kuruluşuna döner; bankaya ve PSP kullanan mağazaya dönmez (39080 m.83/2; 39081 m.31/2)", () => {
    const IKISI = [KORUMA, GUVENLIK];
    for (const k of IKISI) expect(KURAL.get(k)?.tetik, k).toEqual(KURAL.get("odeme.kayit.yurt_ici_saklama")!.tetik);
    tablo([
      ["odeme_kurulusu", { sektor: "fintech_odeme", odeme_hizmeti_sunma: true, elektronik_para_ihraci: false }, hepsi(IKISI, "yukumluluk")],
      ["epara_kurulusu", { sektor: "fintech_odeme", odeme_hizmeti_sunma: false, elektronik_para_ihraci: true }, hepsi(IKISI, "yukumluluk")],
      ["banka", { sektor: "bankacilik", odeme_hizmeti_sunma: true, elektronik_para_ihraci: true }, hepsi(IKISI, "yok")],
      ["psp_kullanan_magaza", { sektor: "e_ticaret", odeme_alma: true, odeme_hizmeti_sunma: false, elektronik_para_ihraci: false }, hepsi(IKISI, "yok")],
      ["sektor_bilinmiyor", { odeme_hizmeti_sunma: true, elektronik_para_ihraci: false }, hepsi(IKISI, "kosullu[sektor]")],
    ]);
  });

  test("MASAK kuralları yalnız yükümlü olduğu kesin projeye döner: ödeme ve elektronik para kuruluşu, banka (200713012 m.4/1-a, e); pazar yeri ve mağaza için dönmez", () => {
    tablo([
      ["odeme_kurulusu", { sektor: "fintech_odeme", odeme_hizmeti_sunma: true, elektronik_para_ihraci: false }, hepsi(MASAK, "yukumluluk")],
      ["epara_kurulusu", { sektor: "fintech_odeme", odeme_hizmeti_sunma: false, elektronik_para_ihraci: true }, hepsi(MASAK, "yukumluluk")],
      ["odeme_hizmeti_sunmayan_banka", { sektor: "bankacilik", odeme_hizmeti_sunma: false, elektronik_para_ihraci: false }, hepsi(MASAK, "yukumluluk")],
      ["pazar_yeri (ölçeğini profil söylemez: B43)", { sektor: "e_ticaret", aracilik_hizmeti: true, odeme_alma: true, odeme_hizmeti_sunma: false, elektronik_para_ihraci: false }, hepsi(MASAK, "yok")],
      ["psp_kullanan_yazilim", { sektor: "saas", odeme_alma: true, odeme_hizmeti_sunma: false, elektronik_para_ihraci: false }, hepsi(MASAK, "yok")],
      ["hicbiri_bilinmiyor", {}, hepsi(MASAK, "kosullu[elektronik_para_ihraci,odeme_hizmeti_sunma,sektor]")],
    ]);
  });

  test("bağımsız incelemesi bitmemiş kural yok; metni 28. turda değişen on birinin onayı bugünkü sürümünedir ve her dayanağı damgalı", () => {
    // Onay, onaylanan metnindir: metin değişince `durum` kaynak_dogrulandi'ya düşer ve kimlik burada görünür (`docs/uyum-bakim.md` §3).
    expect(KATALOG.kurallar.filter((r) => r.durum === "kaynak_dogrulandi").map((r) => r.kimlik)).toEqual([]);
    const ONAYLANAN: Record<string, number> = {
      [ICERIK]: 2,
      [DOGRULAMA]: 2,
      [SOZLESME]: 2,
      [KORUMA]: 2,
      [GUVENLIK]: 4,
      [MASAK[0]!]: 3,
      [MASAK[1]!]: 3,
      [MASAK[2]!]: 2,
      "e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk": 10,
      "e_ticaret.mesafeli_sozlesme.on_bilgilendirme": 9,
      "e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet": 7,
    };
    for (const [k, surum] of Object.entries(ONAYLANAN)) {
      const r = KURAL.get(k)!;
      expect([r.surum, r.durum, r.celiski_taramasi], k).toEqual([surum, "ajan_incelemeli", "kismi"]);
      for (const x of [...r.dayanaklar, ...(r.istisnalar ?? []).map((i) => i.dayanak)]) expect(x.metin_sha256, `${k} ${x.tr_uri}`).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  test("ödeme kuralları izinsiz projeye «artık sunabilirsin» demez: görevin izinli kuruluşa ait olduğunu ve izin kuralını söyler", () => {
    for (const k of [KORUMA, GUVENLIK, MASAK[0]!]) {
      expect(KURAL.get(k)!.yukumluluk, k).toMatch(/Kural izinli kuruluş/u);
      expect(KURAL.get(k)!.yukumluluk, k).toContain("odeme.izin.odeme_hizmeti_tcmb_izni");
    }
  });
});

describe("kural geçişleri: iniş incelemesi düzeltmeleri (6493 m.28/m.31 yaptırımı, m.12/5, kapsam)", () => {
  const dayanakUri = (kimlik: string): string[] => (KURAL.get(kimlik)?.dayanaklar ?? []).map((d) => d.tr_uri);
  const IZIN = "odeme.izin.odeme_hizmeti_tcmb_izni";
  const EPARA = "odeme.izin.elektronik_para_ihraci_izni";
  const KAYIT = "odeme.kayit.yurt_ici_saklama";
  const USUL = "odeme.bilgi_sistemleri.banka_usul_esaslari";
  const BILDIRIM = "odeme.bildirim.faaliyet_baslama_ve_degisiklik";

  test("izin kuralları: m.28/1–2 yaptırımı dayanak ve metinde; m.12/5 (b) istisnasının özetinde; terfi sonrası çelişki taraması kismi, durum ajan_incelemeli", () => {
    for (const k of [IZIN, EPARA]) {
      const r = KURAL.get(k)!;
      expect(dayanakUri(k), k).toEqual(expect.arrayContaining(["tr://kanun/6493/m28/f1", "tr://kanun/6493/m28/f2"]));
      expect(r.yukumluluk, k).toContain("m.28/1");
      expect(r.yukumluluk, k).toContain("bir yıldan üç yıla kadar hapis");
      expect(r.celiski_taramasi, k).toBe("kismi"); // denetleyici terfisi (iniş): ikincil kaynaklı tarama
      expect(r.durum, k).toBe("ajan_incelemeli");
      for (const d of r.dayanaklar) expect(d.metin_sha256, `${k} ${d.tr_uri}`).toMatch(/^[0-9a-f]{64}$/); // her dayanak kural-dogrula ile damgalı
    }
    const izin = KURAL.get(IZIN)!;
    expect(dayanakUri(IZIN)).toEqual(expect.arrayContaining(["tr://kanun/6493/m13/f1", "tr://kanun/6493/m12/f5"]));
    expect(izin.yukumluluk).toContain("Banka (TCMB) ve ödeme hizmeti sağlayıcısı");
    expect(izin.yukumluluk).toContain("izlenimini yaratacak");
    // İçerik turu 5: «izin sahibiyseniz karşılanmıştır», izinli kuruluşun yeni bir hizmet türü eklerken «başka izin gerekmez» diye okuyabileceği kadar genişti.
    expect(izin.yukumluluk).toContain("İzniniz sunduğunuz hizmeti kapsıyorsa bu yükümlülük karşılanmıştır");
    expect(izin.yukumluluk).not.toContain("İzin sahibiyseniz");
    expect(izin.istisnalar?.[2]?.ozet).toContain("ihraç edenle yapılan ticari anlaşma çerçevesinde"); // m.12/2-h koşulu özetten düşmez: istisna Kanundakinden geniş görünmesin
    expect(izin.yukumluluk).toContain("(m.12/5)");
    expect(izin.istisnalar?.[0]?.ozet).toContain("m.12/5"); // (b) ticari temsilci özeti Banka yetkisini anar
    expect(izin.surum).toBeGreaterThanOrEqual(5);
  });

  test("e-para izni: istisna özeti alıntının içermediği iddiayı ayrı dayanağa bağlar (m.18/5 ikinci cümle); kapalı devre istisnası dar yazılır", () => {
    const r = KURAL.get(EPARA)!;
    expect(dayanakUri(EPARA)).toContain("tr://kanun/6493/m18/f5");
    expect(r.istisnalar?.[0]?.ozet).toContain("bu alıntıda yoktur");
    expect(r.yukumluluk).toContain("uyumlu araç istisnaya girmez"); // 39080 m.5/7 kesin konuşur: önceki «girmeyebilir» çekincesi, sözleşmeyle büyüyen ağı açık bırakıyordu
    expect(r.ilgili).toEqual(expect.arrayContaining(["odeme.bildirim.faaliyet_baslama_ve_degisiklik", KAYIT]));
    expect(r.surum).toBeGreaterThanOrEqual(3);
  });

  test("saklama: dayanak KANUN m.23/1 (yönetmelik değil), m.31/1 yaptırımı, kapsam cümlesi, başlıkta sistem işleticisi tetik iddiası yok, KVKK imha kuralları ilgili", () => {
    const r = KURAL.get(KAYIT)!;
    expect(dayanakUri(KAYIT)).toEqual(expect.arrayContaining(["tr://kanun/6493/m23/f1", "tr://kanun/6493/m31/f1"]));
    expect(dayanakUri(KAYIT).every((u) => u.startsWith("tr://kanun/"))).toBe(true); // yönetmelik/tebliğ dayanağı yok
    expect(r.yukumluluk).toContain("doğrudan KANUNDAN doğar");
    expect(r.yukumluluk).toContain("m.31/1");
    expect(r.yukumluluk).toContain("projenin tüm verisini ya da tüm sistemlerini değil");
    expect(r.baslik).toContain("sistem işleticisi tetikte yoktur");
    expect(r.ilgili).toEqual(expect.arrayContaining(["kvkk.imha.saklama_ve_imha_politikasi", "kvkk.imha.sebeplerin_ortadan_kalkmasi", USUL]));
    expect(r.veri_yeri_etkisi).toBe("yurt_ici_zorunlu"); // kapsam cümlesiyle birlikte korunur
    expect(r.surum).toBeGreaterThanOrEqual(5);
    // içerik incelemesi K1: Kanun bu kuruluşlar için başka konuları da Bankaya bırakır (m.14/6, 18/6, 21/4, 21/6); "yalnız" denemez
    expect(r.yukumluluk).not.toMatch(/Kanunda yalnız/);
    // K3: bu kuruluşların sistemlerinin yerini Kanun değil Bankanın Tebliği söyler (39081 m.21); metni okundu, kural zorunluluğu adresiyle yazar («Görev 3g» tablosu)
    expect(r.yukumluluk).not.toMatch(/sonucuna dayanak olamaz|kanun metninden çıkmaz/);
    // Kanun on yılın başlangıcını yazmaz (parametre `olcum_baslangici: null`): metin de söyler
    expect(r.parametreler.find((p) => p.ad === "kayit_saklama_suresi_en_az")).toMatchObject({ deger: 10, birim: "yil", olcum_baslangici: null });
    expect(r.yukumluluk).toContain("hangi andan başladığını yazmaz");
  });

  test("banka cümlesi: dört ödeme kuralı da bankaların kapsam dışı kalmasını Kanunun lafzına dayandırır; 'yükümlülükleri bankacılık kurallarındadır' demez (katalog bankaların bütün yükümlülüklerini içermez)", () => {
    for (const k of [IZIN, EPARA, KAYIT, BILDIRIM]) {
      const y = KURAL.get(k)!.yukumluluk;
      expect(y, k).toContain("Bankalar (5411 kapsamında, sektor: bankacilik) bu kuralın kapsamı dışındadır: ");
      expect(y, k).not.toContain("bankacılık kurallarındadır");
    }
    for (const k of [IZIN, EPARA, KAYIT]) expect(KURAL.get(k)!.yukumluluk, k).toMatch(/bu, bankaların .{5,60} yükümlülüğü bulunmadığı anlamına gelmez/);
    // m.21/1 bankaları da Banka denetimine sokar: m.21/3 (bilgi ve belge verme) onlar için de geçerlidir
    expect(KURAL.get(BILDIRIM)!.yukumluluk).toMatch(/bilgi ve belge verme yükümlülüğü \(m\.21\/3\) ise bankalar için de geçerlidir \(m\.21\/1\)/);
  });

  test("taslak bilgi sistemleri kuralı: banka dışlaması kardeşleriyle aynı; veri_yeri_etkisi kendi metniyle tutarlı (kosullu, yurt_ici_zorunlu değil); hâlâ taslak", () => {
    const r = KURAL.get(USUL)!;
    expect(r.durum).toBe("taslak");
    expect(r.veri_yeri_etkisi).toBe("kosullu");
    expect(r.tetik).toEqual({ tum: [{ herhangi: [{ odeme_hizmeti_sunma: true }, { elektronik_para_ihraci: true }] }, { degil: { sektor: "bankacilik" } }] });
    expect(r.tetik).toEqual(KURAL.get(KAYIT)!.tetik); // kardeş kuralla aynı tetik
    expect(r.dayanaklar.map((d) => d.alinti)).toEqual(["Ödeme kuruluşu ve elektronik para kuruluşunun faaliyetlerini yürütmede kullandıkları bilgi sistemlerine ilişkin usul ve esaslar Bankaca belirlenir."]);
    // taslak kural hiçbir yanıtta görünmez (ne yükümlülük ne koşullu)
    tablo([["odeme_ve_epara", { sektor: "fintech_odeme", odeme_hizmeti_sunma: true, elektronik_para_ihraci: true }, { [USUL]: "yok" }]]);
  });

  test("bildirim: m.19 alıntısı tohumla BİREBİR kalır (yazım hatası dâhil); kural içeriği değişmedi", () => {
    const m19 = KURAL.get(BILDIRIM)!.dayanaklar.find((d) => d.tr_uri === "tr://kanun/6493/m19")!;
    expect(m19.alinti).toContain("16 ncıve 17 nci"); // tohum yazım hatası: kural-dogrula birebir sınar; canlı kaynak notu YAML yorumundadır
    expect(m19.metin_sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("kural geçişleri: fatura, defter ve ticari belge saklama `isletme_turu`na bakar (ikinci tur, Görev 9)", () => {
  const VERGI = "e_ticaret.kayit.vergi_defter_belge_saklama";
  const TICARI = "e_ticaret.kayit.ticari_defter_belge_saklama";
  const DIJITAL = "e_ticaret.kayit.ticari_belge_elektronik_saklama";
  const UCU: readonly string[] = [VERGI, TICARI, DIJITAL];
  const ucu = (profil: Record<string, unknown>): Hukum[] => {
    const d = uyumDegerlendir(KATALOG, ProjeProfili.parse(profil), { simdi: SIMDI });
    return UCU.map((k) => hukum(d, k));
  };
  const hepsi = (h: Hukum): Hukum[] => [h, h, h];
  const ORNEKLER: { kimlik: string; profil: Record<string, unknown> }[] = JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "contract", "fixtures", "uyum-profilleri.json"), "utf-8"),
  ).profiller;

  test("tetik_yalniz_isletme_turune_bakar: ticari kurallar iki tacire, vergi kuralı esnafa da; e-ticaret alanları artık etkilemez", () => {
    expect(KURAL.get(TICARI)!.tetik).toEqual({ alan: "isletme_turu", icinde: ["sirket", "tacir_sahis"] });
    expect(KURAL.get(DIJITAL)!.tetik).toEqual({ alan: "isletme_turu", icinde: ["sirket", "tacir_sahis"] });
    expect(KURAL.get(VERGI)!.tetik).toEqual({ alan: "isletme_turu", icinde: ["sirket", "tacir_sahis", "esnaf_serbest_meslek"] });
  });

  // Kullanıcı onayı 24 Aralık 2026: profilde artık işletme türü alanı var; «profil söylemez» diyen cümle yanlış olurdu.
  test("son_cumle_alani_bilir: iki ticari kural yalnız işletme türü yazmıyorsa sordurur; vergi kuralının sorusu alanla yanıtlanmaz, kalır", () => {
    const SON = " Profilde işletme türü yazmıyorsa işletmenin tacir olup olmadığı kullanıcıya sorulur.";
    for (const kimlik of [TICARI, DIJITAL]) {
      expect(KURAL.get(kimlik)!.yukumluluk.trimEnd().endsWith(SON), kimlik).toBe(true);
      expect(KURAL.get(kimlik)!.yukumluluk, kimlik).not.toContain("profil söylemez");
    }
    expect(KURAL.get(VERGI)!.yukumluluk.trimEnd().endsWith("İşletmenin defter tutmak zorunda olup olmadığını profil söylemez; kullanıcıya sorulur.")).toBe(true);
    expect(KURAL.get(TICARI)!.kart!.acik).toBe("Her müşteri iletisinin ticari yazışma sayılıp sayılmadığını Kanun açıkça yazmaz; öbür müşteri verisi bu kurala girmez.");
    for (const k of UCU) expect(JSON.stringify(KURAL.get(k)!.kart), k).not.toContain("Tacir olup olmadığınız");
  });

  // 213 m.254 yalnız alınması zorunlu üç belgeyi sayar; 193 m.46 basit usulde alış, gider ve hasılat belgesinin hepsini, m.9 muaf esnafa mükelleften aldığını saklatır. Metin bunları eksik söylerse esnaf saklaması gereken belgeyi siler.
  test("defter_tutmayan_esnaf_neyi_saklar: basit usul (193 m.46) ve muaf esnaf (193 m.9) kendi maddesiyle yazar; yazışma yalnız tüccarındır (213 m.241)", () => {
    const k = KURAL.get(VERGI)!;
    expect(k.yukumluluk).toContain(
      "tarih sırasıyla saklar (m.254). Kazancı basit usulde tespit edilen, mal alışını, giderini ve hasılatını gösteren belgelerin hepsini saklar (ör. kestiği fatura, aldığı serbest meslek makbuzu; 193 sayılı Kanun m.46)." +
        " Vergiden muaf esnaf, gelir ve kurumlar vergisi mükelleflerinden aldığı mal ve gider belgelerini saklar (193 m.9). Bu iki madde süre yazmaz, silmeden önce sorulur; m.46, 213 sayılı Kanunun belge ve muhafaza hükümlerine gönderir (sözleşme, vergi makbuzu dâhil; m.242). Belge, ona uygulanan",
    );
    expect(k.istisnalar!.map((i) => i.ozet)).toEqual([
      "Defter tutma mecburiyeti m.173'te sayılanlara uygulanmaz; almaya mecbur oldukları fatura, gider pusulası ve müstahsil makbuzunu yine saklarlar (m.254)." +
        " Bunlardan kazancı basit usulde tespit edilen, mal alış, gider ve hasılat belgelerinin hepsini (193 m.46); vergiden muaf esnaf, gelir ve kurumlar vergisi mükelleflerinden aldığı mal ve gider belgelerini saklar (193 m.9). Gelir ya da kurumlar vergisinden muaf olan, götürü usulde belirlenmeyen başka vergisi için defter tutar (m.173 son fıkra).",
    ]);
    const alinti = (uri: string) => k.dayanaklar.find((d) => d.tr_uri === uri)?.alinti;
    expect(alinti("tr://kanun/193/m46")).toContain("mal alış ve giderleri ile hasılatlarını gösteren belgeleri ayrı ayrı dosyalarda saklamak zorundadırlar");
    expect(alinti("tr://kanun/193/m9")).toBe("Esnaf muaflığından faydalananlar faaliyetleri ile ilgili olarak satın aldıkları mallara ve giderlerine ilişkin, gelir ve kurumlar vergisi mükelleflerinden aldıkları belgeleri saklamak zorundadırlar.");
    expect(k.yukumluluk).toContain("vergi belgelerini (m.227-242; ör. fatura, ücret bordrosu, tüccarın ticari yazışması)");
  });

  // 213 m.114: zamanaşımı durabilir ya da geç başlayabilir; yalnız «duran» sorulursa geç başlayan süre gözden kaçar.
  test("silmeden_once_dolmamis_zamanasimina_bakilir: inceleme tarh zamanaşımının sonuna kadar yapılabilir (213 m.138)", () => {
    expect(KURAL.get(VERGI)!.yukumluluk).toContain(
      "Vergi incelemesi, tarh zamanaşımının sonuna kadar yapılabilir (m.138); bu süre durabilir ya da geç başlayabilir (m.114). Bu yüzden silmeden önce süren inceleme, dava ya da dolmamış zamanaşımı olup olmadığına bakılır.",
    );
  });

  test("alan_verilmezse_uc_kural_kosullu: yanıt eksik alanı adıyla söyler; internetten satış yapıp yapmamak sonucu değiştirmez", () => {
    for (const profil of [{}, { isletme_turu: "bilinmiyor" }, { elektronik_ticaret: true, aracilik_hizmeti: true, b2c_satis: true }, { elektronik_ticaret: false, aracilik_hizmeti: false, b2c_satis: false }]) {
      expect(ucu(profil), JSON.stringify(profil)).toEqual(hepsi("kosullu[isletme_turu]"));
    }
  });

  test("esnafta_yalniz_vergi_kurali", () => {
    expect(ucu({ isletme_turu: "esnaf_serbest_meslek" })).toEqual(["yukumluluk", "yok", "yok"]);
  });

  test("isletme_yoksa_ucu_de_donmez", () => {
    expect(ucu({ isletme_turu: "yok", elektronik_ticaret: true, b2c_satis: true })).toEqual(hepsi("yok"));
  });

  test("isletme_yok_ama_satis_var: yanıt iki değerin bağdaşmadığını söyler; hiçbir kuralın hükmü değişmez", () => {
    const satis = { elektronik_ticaret: true, aracilik_hizmeti: true, b2c_satis: true };
    const kos = (profil: Record<string, unknown>) => uyumDegerlendir(KATALOG, ProjeProfili.parse(profil), { simdi: SIMDI });
    const uyarilar = (d: UyumDegerlendirmesi): string[] => d.uyarilar.filter((u) => u.startsWith("profil_celiskisi:"));
    const donen = (d: UyumDegerlendirmesi): string[] => [...d.yukumlulukler, ...d.kosullu].map((k) => k.kimlik);
    const yok = kos({ ...satis, isletme_turu: "yok" });
    expect(uyarilar(yok)).toEqual(["profil_celiskisi:isletme_turu+aracilik_hizmeti", "profil_celiskisi:isletme_turu+b2c_satis", "profil_celiskisi:isletme_turu+elektronik_ticaret"]);
    // Uyarı kuralı geri getirmez: üç saklama kuralı «yok» yazana dönmez, ötekiler alan hiç yazılmamış gibidir.
    const yazilmamis = kos(satis);
    expect(uyarilar(yazilmamis)).toEqual([]);
    expect(donen(yok)).toEqual(donen(yazilmamis).filter((k) => !UCU.includes(k)));
  });
  test.todo("isletme_yoksa_ucu_de_donmez_saklama_adini_yazar: `saklama.donmeyen` kaydın adını yazar (Görev 2'nin sözlüğü inince, Görev 7 Adım 5)");

  test("sirket_on_profilin_disinda_da_doner: üç e-ticaret alanı da false olan yazılım ajansı (p12) ve banka hizmet sağlayıcısı (p17)", () => {
    for (const no of ["p12", "p17"]) {
      const { profil } = ORNEKLER.find((o) => o.kimlik.startsWith(`${no}-`))!;
      expect([profil.elektronik_ticaret, profil.aracilik_hizmeti, profil.b2c_satis], `${no}: önceki tetikle dönmezdi`).toEqual([false, false, false]);
      for (const isletme_turu of ["sirket", "tacir_sahis"]) expect(ucu({ ...profil, isletme_turu }), `${no} ${isletme_turu}`).toEqual(hepsi("yukumluluk"));
    }
  });

  test("eski_yirmi_profil_gecerli_kalir: alanı bilmeyen profil kabul edilir, üç kural hepsinde koşulludur", () => {
    expect(ORNEKLER).toHaveLength(20);
    for (const { kimlik, profil } of ORNEKLER) {
      expect(profil, kimlik).not.toHaveProperty("isletme_turu");
      expect(ProjeProfili.safeParse(profil).success, kimlik).toBe(true);
      expect(ucu(profil), kimlik).toEqual(hepsi("kosullu[isletme_turu]"));
    }
  });
});

describe("kural içeriği: son inceleme düzeltmeleri (R2 M-1, M-12)", () => {
  test("M-1: taslak kuralın kimliği hiçbir taslak olmayan kuralın yanıtta görünen metninde geçmez (celiski_notu, yukumluluk, baslik, dayanak alıntıları); '72 saat' ikincil-kaynak etiketiyle kalır", () => {
    const taslaklar = KATALOG.kurallar.filter((k) => k.durum === "taslak").map((k) => k.kimlik);
    expect(taslaklar.length).toBeGreaterThan(0);
    for (const k of KATALOG.kurallar.filter((r) => r.durum !== "taslak")) {
      // `ilgili` yanıta GİTMEZ (tam kayıt alanları: kimlik, baslik, yukumluluk, parametreler, dayanaklar, celiski_notu, istisnalar); yanıta giden alanlar taslak kimliğini anmaz
      const gorunen = JSON.stringify([k.baslik, k.yukumluluk, k.parametreler, k.dayanaklar, k.celiski_notu, k.istisnalar ?? []]);
      for (const taslak of taslaklar) expect(gorunen, `${k.kimlik} → ${taslak}`).not.toContain(taslak);
      // kimliğini yazmadan da taslağa gönderme yapılmaz (son inceleme 2 S2-M4): ajan göndermeyi çözemez, taslağın varlığı belli olur
      expect(gorunen, k.kimlik).not.toMatch(/taslak kural|taslak olarak|doğrulaması bekliyor/i);
      // `ilgili` listesi de yanıta gitmez: ona yapılan gönderme ("bkz. ilgili kurallar") çözülemez (içerik incelemesi K2)
      expect(gorunen, k.kimlik).not.toMatch(/bkz\.? ilgili|ilgili kural/i);
    }
    const not = KURAL.get("kvkk.veri_ihlali.bildirim_en_kisa_surede")!.celiski_notu!;
    expect(not.not).toContain("72 saat");
    expect(not.not).toContain("ikincil kaynak, doğrulanmadı");
    expect(not.not).not.toContain("kaynak beklediği için yanıtta dönmez"); // taslağın varlığına işaret eden cümle yok
    expect(not.tr_uri).toEqual(["tr://kurul/kvkk/2019-10"]);
    // sayısal süre yalnız KURULA bildirim içindir (nota göre ilgili kişiye bildirimde sayı yok): metin iki bildirimi karıştırmaz
    expect(KURAL.get("kvkk.veri_ihlali.bildirim_en_kisa_surede")!.yukumluluk).toContain("Kurul bu ibareyi Kurula bildirim için sayısal bir süreyle somutlaştırmıştır");
  });

  // Görünen metinde tırnak içinde duran ama kuralın kendi dayanak alıntısında GEÇMEYEN ifadeler ve türleri. Listede olmayan yeni bir ifade testi kırar: ya alıntıya eklenir ya da kaynağı
  // denetlenip buraya yazılır. Kaynaksız bir ifadenin kanun lafzı gibi okunması içerik incelemesinde gerçek bir kusur olarak çıktı (K2: "kanunda öngörülen saklama süresi").
  const ALINTI_DISI_IFADELER: Record<string, "düzenleme ya da sistem adı" | "reddedilen sonuç" | "kanun lafzı (tohumda görüldü)" | "yönetmelik lafzı (metni okundu)" | "karar ibaresi" | "metnin kendi cümlesi"> = {
    "Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik": "düzenleme ya da sistem adı",
    "Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik": "düzenleme ya da sistem adı",
    "yurt dışında barındırma serbest": "reddedilen sonuç",
    "kriter yok": "reddedilen sonuç",
    "gibi vasıtalar": "kanun lafzı (tohumda görüldü)", // 6563 m.2
    "uyarı yöntemi": "kanun lafzı (tohumda görüldü)", // 5651 m.2 (6518 ile ek)
    "…ile 11 inci…": "kanun lafzı (tohumda görüldü)", // 6502 m.48/6
    "…ve 15 inci…": "kanun lafzı (tohumda görüldü)", // 6502 m.48/6
    "ödeme aracının kabulü": "yönetmelik lafzı (metni okundu)", // 39080 m.3/1-ğğ
    tanıtım: "yönetmelik lafzı (metni okundu)", // 20914 m.8/6
    "işlem rehberi": "yönetmelik lafzı (metni okundu)", // 39927 m.7/1
    "tüketici sözleşmeleri": "karar ibaresi", // AYM E.2024/187; 6563'ün resmî birleştirilmiş metni, dipnot 2
    "Bankalar …": "metnin kendi cümlesi",
  };

  test("tırnak içindeki her ifade kuralın kendi alıntısında geçer ya da türüyle listelenmiştir (kaynaksız ifade kanun lafzı gibi okunmaz)", () => {
    const duz = (s: string): string => s.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("tr");
    const listeli = new Set(Object.keys(ALINTI_DISI_IFADELER).map(duz));
    const kullanilan = new Set<string>();
    let sayi = 0;
    for (const k of KATALOG.kurallar.filter((r) => r.durum !== "taslak")) {
      const istisnalar = k.istisnalar ?? [];
      const alintilar = duz([...k.dayanaklar, ...istisnalar.map((i) => i.dayanak)].map((d) => d.alinti).join(" ¦ "));
      for (const metin of gorunenMetinler(k)) {
        // kesme işareti ek ayırıcı da olabilir ("m.31/1'e"): yalnız harfe/rakama bitişik olmayan tek tırnak ifadeyi açar
        for (const m of metin.matchAll(/"([^"]{3,200})"|(?<![\p{L}\d])'([^']{3,200})'(?!\p{L})|«([^»]{3,200})»|“([^”]{3,200})”/gu)) {
          const ifade = duz(m[1] ?? m[2] ?? m[3] ?? m[4] ?? "");
          sayi++;
          if (alintilar.includes(ifade)) continue;
          expect(listeli.has(ifade), `${k.kimlik}: "${ifade}" kuralın alıntılarında yok ve listede değil`).toBe(true);
          kullanilan.add(ifade);
        }
      }
    }
    expect(sayi).toBeGreaterThan(20); // desen bir şey yakalıyor (boşa geçmiyor)
    expect([...listeli].filter((i) => !kullanilan.has(i)), "listede kalmış ama artık kullanılmayan ifade").toEqual([]);
  });

  test("tutar yazan her metin bunun Kanunda yazan tutar olduğunu söyler: idari para cezası her takvim yılı başında yeniden değerleme oranında artırılarak uygulanır (5326 m.17/7)", () => {
    // Ajan Kanundaki tutarı uygulanan tutar sanmasın. Gün karşılığı adli para cezası para birimiyle yazılmaz; bu testin dışındadır.
    const tutarVar = (metin: string): boolean => /(?<!\p{L})(?:lira|tl(?!\p{L}))|₺/u.test(metin.toLocaleLowerCase("tr"));
    expect(["bir milyon Türk lirasından", "ON MİLYON TÜRK LİRASI", "100 milyon TL'yi", "₺5.000", '{"birim":"tl"}'].filter((m) => !tutarVar(m))).toEqual([]);
    expect(tutarVar("beşyüz günden binbeşyüz güne kadar adli para cezası")).toBe(false);
    let sayi = 0;
    for (const k of KATALOG.kurallar.filter((r) => r.durum !== "taslak")) {
      const tutarli = [k.yukumluluk, ...(k.istisnalar ?? []).map((i) => i.ozet)].map(esiksiz).filter(tutarVar);
      if (tutarVar(JSON.stringify(k.parametreler))) tutarli.push(k.yukumluluk); // parametre çekince taşıyamaz: yükümlülük metni söyler
      for (const metin of tutarli) expect(metin, k.kimlik).toContain("Kanunda yazan tutar");
      sayi += tutarli.length;
    }
    expect(sayi).toBeGreaterThan(0); // desen bir şey yakalıyor (boşa geçmiyor)
  });

  test("M-12: sözleşme ve meşru menfaat şartı metinleri özel nitelikli veriye dayanak olamayacağını söyler; durum ajan_incelemeli kalır (düşürülmedi)", () => {
    for (const kimlik of ["kvkk.isleme.sozlesme_sarti", "kvkk.isleme.mesru_menfaat_sarti"]) {
      const r = KURAL.get(kimlik)!;
      expect(r.yukumluluk, kimlik).toMatch(/Özel nitelikli kişisel veriler (de )?bu şarta dayandırılamaz \(6 ncı madde\)/);
      expect(r.durum, kimlik).toBe("ajan_incelemeli");
      expect(r.surum, kimlik).toBeGreaterThanOrEqual(7);
      expect(r.baslik, kimlik).toContain("(özel nitelikli veri hariç)"); // kırpılan yanıtta yalnız başlık görünür: sınır orada da durur
      expect(r.yukumluluk, kimlik).toContain("maddenin üçüncü fıkrasında sayılan hâller arasında bu şart yoktur"); // gerekçe metinde
      // iddianın kaynağı kayıttadır: m.6 değişirse parmak izi bu iki kuralı da işaretler (son inceleme 2, Bölüm B önerisi)
      expect(r.dayanaklar.map((d) => d.tr_uri), kimlik).toContain("tr://kanun/6698/m6/f3");
      expect(r.yukumluluk, kimlik).toMatch(/^Bu şarta dayanılarak açık rıza aranmaksızın işleme, /); // başlıktan koparılınca "açık rızasız işlemenin tek yolu bu" diye okunmaz
    }
    // seçmeli işleme şartı: özel nitelikli profil + meşru menfaat seçili → kural yine döner (kural içeriği uyarıyı taşır; tetik değişmedi)
    const d = degerlendir({ kisisel_veri: true, ozel_nitelikli_veri: true, veri_isleme_rolu: "sorumlu", isleme_sartlari: ["mesru_menfaat"] });
    expect(hukum(d, "kvkk.isleme.mesru_menfaat_sarti")).toBe("yukumluluk");
    expect(d.yukumlulukler.find((r) => r.kimlik === "kvkk.isleme.mesru_menfaat_sarti")!.yukumluluk).toContain("Özel nitelikli kişisel veriler bu şarta dayandırılamaz");
  });
});

describe("kural içeriği: çalışma sözcükleri ve ikinci öneri turu (kit planı, Görev 3)", () => {
  // «tohum» yerel mevzuat kopyasıdır, «kapı» bu projenin MCP kapısıdır. Gerçek «kapı» sözcüğü («kapıdan satış», «kapıda ödeme») yakalanmaz.
  const CALISMA_SOZCUGU =
    /[Tt]ohum|\/kapı(?!\p{L})|(?<!\p{L})[Kk]apı (?:tara|çağrı|yanıt)|(?<!\p{L})[Kk]apıdan (?:doğrulan|teyit|okun|alınma|alınarak)|(?<!\p{L})[Kk]apıda doğrulan/u;

  test("gorunen_metinde_calisma_sozcugu_yok: ajan «tohum»un ve «kapı»nın bu projedeki anlamını bilmez", () => {
    for (const ic of ["kanun tohumunda yoktur", "kapıdan doğrulanmadı", "kapıdan alınmadan", "kapıdan alınarak", "kapıda doğrulanmadan", "Bedesten/kapı", "Kapı taraması"]) {
      expect(ic).toMatch(CALISMA_SOZCUGU);
    }
    for (const gercek of ["kapıdan satış", "kapıda ödeme", "kapıda kimlik doğrulaması", "kapıya teslim", "kapı numarası", "kapıdan alınan kargo"]) {
      expect(gercek).not.toMatch(CALISMA_SOZCUGU);
    }
    for (const k of DONEBILIR) for (const m of gorunenMetinler(k)) expect(m, k.kimlik).not.toMatch(CALISMA_SOZCUGU);
  });

  test("istisna_cumlesi_yukumlulugu_kendiliginden_kaldirmaz: istisnaya giren işte yükümlülük doğmayabilir; metin «kaldırmaz» diye kesin konuşmaz", () => {
    for (const k of DONEBILIR) expect(k.yukumluluk, k.kimlik).not.toContain("İstisnalar yükümlülüğü kaldırmaz:");
  });

  test("odeme_kurallari_ikinci_oneri_turu", () => {
    expect(KURAL.get("odeme.kayit.yurt_ici_saklama")!.yukumluluk).toContain("bu belge ve kayıtlar kişisel veri içerse de süre dolmadan imha edilemez");
    expect(KURAL.get("odeme.izin.elektronik_para_ihraci_izni")!.yukumluluk).toContain('Kanun bu istisnayı "sadece" sözüyle sınırlar;');
    expect(KURAL.get("odeme.bildirim.faaliyet_baslama_ve_degisiklik")!.baslik).toContain("Bankaya (TCMB)");
  });

  test("odeme_saklama_metni_sade: değiştiren kanun, cümle sırası ve profil alanı adları çıktı; sistem işleticisi sınırı kaldı", () => {
    const y = KURAL.get("odeme.kayit.yurt_ici_saklama")!.yukumluluk;
    expect(y).not.toMatch(/6637|yükümlülüğü \(birinci cümle\)|Tetik yalnız/);
    expect(y).toContain("Sınır: sistem işleticiliği (6493 m.4-5)");
  });

  test("kanal_cekincesi_dort_ticari_ileti_kuralinda_ayni: push ve mesajlaşma için sonuç bildirmez; tanımın maddesini (6563 m.2/1-c) dördü de aynı kısa sözle anar", () => {
    const kurallar = DONEBILIR.filter((k) => k.alan === "ticari_ileti");
    expect(kurallar).toHaveLength(4);
    for (const k of kurallar) {
      expect(k.yukumluluk, k.kimlik).toContain(
        'Kanundaki ileti tanımı (m.2/1-c) açık uçludur ("gibi vasıtalar"): push bildirimi ve mesajlaşma uygulaması iletilerinin kapsama girip girmediği hukuki değerlendirmedir.',
      );
    }
  });

  test("siber_bildirim_kurali_inceleme_onerileri: suç ile kabahatin ilişkisi 5326 m.15/3'ten yazılır; «önceden kayıt istemez» cümlesi yalnız Kanun metni için konuşur", () => {
    const r = KURAL.get("kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi")!;
    expect(r.yukumluluk).toContain("aynı fiile suçtan yaptırım uygulanabiliyorsa yalnız o uygulanır, uygulanamıyorsa idari para cezası verilir (5326 m.15/3)");
    expect(r.yukumluluk).not.toContain("dışlayıp dışlamadığı");
    expect(r.yukumluluk).toContain("Yalnız Kanun metnine bakılırsa bu üç bent önceden kayıt ya da başvuru istemez;");
    // 5326 metinde numarasıyla anılır, dayanak DEĞİLDİR: araç açıklaması ve kapsam belgesi yalnız katalogun dayandığı kanunları sayar
    expect(r.dayanaklar.map((d) => d.tr_uri).filter((u) => u.startsWith("tr://kanun/5326"))).toEqual([]);
  });
});

describe("kural içeriği: onayda çıkan öneriler (kit planı, Görev 3b)", () => {
  const metin = (kimlik: string): string => KURAL.get(kimlik)!.yukumluluk;

  test("siber_guvenlik_faaliyet_yasagi: belgelendirmeyi süresinde tamamlamayan siber güvenlik alanında faaliyette bulunamaz; unvan ya da tasfiye yükü yalnız ticaret şirketi içindir (7545 geçici m.1/4)", () => {
    expect(metin("kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri")).toContain(
      "siber güvenlik alanında faaliyet gösteren ticaret şirketleri, dernekler, dernek federasyonları ve vakıflar, uygulama düzenlemelerinin yürürlüğe girmesinden itibaren bir yıl içinde " +
        "sertifikasyon, yetkilendirme ve belgelendirmeyi tamamlamazsa siber güvenlik alanında faaliyette bulunamaz; bu durumdaki ticaret şirketi ayrıca unvan ve faaliyet konularındaki",
    );
  });

  test("istisnanin_sonucu_kanunun_sozuyle: «aranmaz», «uygulanmaz» ve «aksini kararlaştırabilir» birbirinin yerine geçmez; istisnanın dokunmadığı hüküm de yazılır", () => {
    // 6563 m.6/1 son cümle ve m.6/2 yalnız onay şartını düşürür; m.8/1 ret hakkını bütün alıcılara tanır
    expect(metin("ticari_ileti.onay.onceden_onay")).toContain(
      "İstisnaya giren ileti için önceden onay aranmaz, alıcının ret hakkı ise sürer (m.8/1); iletinin istisnaya girdiğini projenin olguları göstermelidir.",
    );
    // 6563 m.3/3 aksine anlaşmaya izin verir, m.3/5 uygulamayı kaldırır; ikisi de yalnız birinci ve ikinci fıkrayı anar
    const bilgi = metin("e_ticaret.hizmet_saglayici.sozlesme_oncesi_bilgi");
    expect(bilgi).toContain("taraflar tüketici değilse birinci ve ikinci fıkranın ((a)–(d) ile meslek odası bilgisi) aksini kararlaştırabilir, kararlaştırmadıkça bu fıkralar uygulanır (m.3/3)");
    expect(bilgi).toContain("yapılan sözleşmelere bu iki fıkra uygulanmaz (m.3/5). Saklama imkânına ilişkin dördüncü fıkra her iki hâlde de uygulanır.");
    // 6563 m.4/3 iki fıkranın tamamını (m.4/1-c dâhil), m.4/4 yalnız m.4/1-a, 4/1-b ve 4/2'yi anar
    const siparis = metin("e_ticaret.siparis.siparis_esaslari");
    expect(siparis).toContain("taraflar tüketici değilse bu esasların hepsinin aksini kararlaştırabilir, kararlaştırmadıkça esaslar uygulanır (m.4/3)");
    expect(siparis).toContain("yapılan sözleşmelere uygulanmaz, beyanların gerçekleşme anına ilişkin kural ise uygulanır (m.4/4)");
    for (const m of [bilgi, siparis]) expect(m).toContain("Sözleşmenin istisnaya girdiğini projenin olguları göstermelidir.");
    // 5411 m.73/4 "sır saklama yükümlülüğü dışındadır" der; m.73/3 amaç ve ölçülülük sınırını istisna tutulan hâllere de uygular
    expect(metin("bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi")).toContain(
      "giren hâller sır saklama yükümlülüğünün dışındadır (m.73/4), ama yukarıdaki amaç ve ölçülülük sınırı onlarda da geçerlidir (m.73/3); koşulların bulunduğunu projenin olguları göstermelidir.",
    );
    // 6502 m.48/6: ayrıklar yalnız (b) ve (d) bentlerinin içindedir
    expect(metin("e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk")).toContain("(b) ve (d) bentlerindeki kısmî ayrıklardır ve `istisnalar` alanındadır; yalnız bu iki bendi daraltır.");
  });

  test("kaldirmaz_sozu_tek_basina_kalmaz: istisna için «yükümlülüğü kaldırmaz» diyen cümle, istisnada neyin aranmadığını ya da neyin sürdüğünü de söyler", () => {
    const KALDIRMAZ = /yükümlülü(?:ğü|kleri) (?:kendiliğinden )?(?:ortadan )?kaldırmaz([^.;]*)/gu;
    const acikta = (m: string): string[] => [...m.matchAll(KALDIRMAZ)].map((x) => x[1] ?? "").filter((devam) => !/aranmaz|uygulanmaz|yine gerekir/u.test(devam));
    for (const soz of ["yükümlülüğü kendiliğinden kaldırmaz", "yükümlülüğü kaldırmaz", "yükümlülüğü ortadan kaldırmaz", "yükümlülükleri kaldırmaz", "yükümlülükleri kendiliğinden ortadan kaldırmaz"]) {
      expect(acikta(`İstisnalar ${soz}: ajan, bunlara girip girmediğini kendi olgularına göre değerlendirir.`), soz).toHaveLength(1);
    }
    // 5651 ek m.4/17'nin kendi sözü istisnayı değil, başka bir sıfattan doğan yükümlülüğün sürdüğünü anlatır: yakalanmaz
    expect(acikta("içerik veya yer sağlayıcısı olmasından doğan sorumluluk ve yükümlülüklerini ortadan kaldırmaz.")).toEqual([]);
    expect(acikta("bu istisnalar yükümlülüğü kendiliğinden kaldırmaz: istisnaya giren hizmet için bu izin aranmaz, ama")).toEqual([]);
    for (const k of DONEBILIR) for (const m of gorunenMetinler(k)) expect(acikta(m), k.kimlik).toEqual([]);
  });

  test("tarama_notu_neyin_tarandigini_soyler: çelişki notu taranmayan yeri adıyla yazar; «bulunamadı» sözü yalnız bakılan kaynak için konuşur", () => {
    const not = (kimlik: string): string => KURAL.get(kimlik)!.celiski_notu!.not;
    for (const k of ["e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet", "e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk", "internet.yer_saglayici.hukuka_aykiri_icerik"]) {
      expect(not(k), k).toContain("Bedesten'de içtihat taraması yapılmadı");
    }
    expect(not("internet.yer_saglayici.hukuka_aykiri_icerik")).toContain("ikincil kaynaklarda iptal sonrası içtihat bulunamadı");
  });

  test("iptalin_gunu_resmi_metinden: AYM E.2024/187 iki kuralda da kesin günle ve kaynağıyla yazılır; resmî metnin söylemediği söylenmiş gibi yazılmaz", () => {
    // 6502'nin resmî birleştirilmiş metni, dipnot 14: ibare «…ile 11 inci…», yürürlük 2/3/2027
    for (const k of DONEBILIR) for (const m of gorunenMetinler(k)) expect(m, k.kimlik).not.toMatch(/(?:≈|yaklaşık) ?2\/3\/2027/u);
    const aracilik = KURAL.get("e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk")!;
    const ayrik = aracilik.istisnalar!.find((i) => i.ozet.includes("11 inci"))!.ozet;
    for (const m of [aracilik.yukumluluk, ayrik, aracilik.celiski_notu!.not]) {
      expect(m).toContain("'…ile 11 inci…' ibaresi");
      expect(m).toMatch(/resmî birleştirilmiş metni, dipnot 14/u);
      expect(m).toContain("2/3/2027");
      expect(m).not.toMatch(/ikincil kaynak|33268|kapsamı dışında/u); // dipnot Resmî Gazete sayısını da «ve 15 inci» kısmının akıbetini de yazmaz
    }
    for (const m of [aracilik.yukumluluk, aracilik.celiski_notu!.not]) expect(m).toContain("karar metni okunmadı");
    // 6563'ün resmî birleştirilmiş metni, dipnot 2: m.9/1, «tüketici sözleşmeleri» yönünden, 2/3/2027. Öbür iki fıkrada dipnot yoktur; «karar kapsamı dışında» demek dipnotun sözü olmazdı
    const icerik = KURAL.get("e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet")!;
    for (const m of [icerik.yukumluluk, icerik.celiski_notu!.not]) {
      expect(m).toMatch(/'tüketici sözleşmeleri' yönünden iptal/u);
      expect(m).toMatch(/2\/3\/2027[^.]*6563[^.]*resmî birleştirilmiş metni, dipnot 2(?!\d)/u);
      expect(m).toContain("iptal dipnotu yoktur");
      expect(m).toContain("karar metni resmî kaynaktan okunmadı");
      expect(m).not.toMatch(/dipnot 14|kapsam dışı|iptal kapsamında|alomaliye|hukukihaber/u);
    }
    expect(icerik.yukumluluk).not.toMatch(/ikincil/u);
    expect(icerik.celiski_notu!.not).toContain("Yargıtay kararları ikincil kaynaktandır"); // çekince artık yalnız onlar içindir
  });

  test("istisna_anlatimi_her_yerde_ayni: README, şemalar ve tipler istisnayı kural metinleriyle aynı dille anlatır (istisna yükümlülüğü kaldırabilir, kuralı yanıttan çıkarmaz)", () => {
    const kok = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    for (const f of ["kurallar/README.md", "contract/schemas/kural.schema.json", "contract/schemas/zarf.schema.json", "gateway/src/uyum/tipler.ts", "gateway/src/tipler.ts", "adapters-tr/hukuk_tr/zarf.py"]) {
      const metin = readFileSync(join(kok, f), "utf-8");
      expect(metin, f).not.toMatch(/[İi]stisna(?:lar)? yükümlülüğü (?:KALDIRMAZ|kaldırmaz)/u);
      expect(metin, f).toMatch(/İstisna kuralı yanıttan (?:ÇIKARMAZ|çıkarmaz)/u);
    }
  });
});

describe("kural içeriği: özne, kapsam, istisna, süre ve sonuç Kanunla karşılaştırıldı (kit planı, Görev 3c)", () => {
  const DESTEK = "bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari";
  const SIR = "bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi";
  const KRITER = "kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri";
  const metin = (kimlik: string): string => KURAL.get(kimlik)!.yukumluluk;

  test("destek_hizmeti_taniminin_iki_kolu: kredi işlemleri yalnız banka ADINA yapan kolda dışarıdadır; kredi yazılımı veren proje kendini kapsam dışı saymaz (5411 m.3)", () => {
    expect(metin(DESTEK)).toContain(
      "bankanın mevduat veya katılım fonu kabulü ile kredi işlemleri dışında kalan faaliyetlerini banka adına gerçekleştiren kuruluş; ya da bankanın mevduat veya katılım fonu kabulü " +
        "dışındaki herhangi bir faaliyetinin (kredi işlemleri ve pazarlama dâhil, reklam hariç) gerçekleştirilmesinde bankaya yardımcı nitelikte hizmet veren kuruluş.",
    );
  });

  test("destek_hizmeti_kurulusu_kuruma_dogrudan_yukumlu: bilgi, belge ve sistem erişimi Yönetmelikten değil Kanundan doğar (5411 m.95, m.96); yaptırımı (m.147, m.148, m.153) ve dayanağı yazılıdır, başlık da söyler", () => {
    const r = KURAL.get(DESTEK)!;
    for (const soz of [
      "Kurumun (BDDK) 5411 sayılı Kanunla ilgili istediği bilgi ve belgeleri, gizli olsa da, onun belirlediği sürede verir",
      "yerinde denetim yapan Kurum personeline açar ve verilerin güvenliğini sağlar (m.95, m.96)",
      "hapis cezası gerektirir (m.153)",
      "destek hizmeti kuruluşu sayılmayan kişilerden de bilgi ve belge isteyebilir (m.95;",
      "Bankanın denetim komitesi de anlaşmalı destek hizmeti kuruluşundan bilgi ve belge alabilir (m.24)",
      "aykırılığa idari para cezası verilir, m.147/1-b",
      "bu karar ve düzenlemelere uymayan bankaya ve ilgili gerçek ya da tüzel kişiye idari para cezası verilir (m.148/1-b)",
    ]) {
      expect(r.yukumluluk).toContain(soz);
    }
    expect(r.yukumluluk).not.toContain("Kurum denetimi bankadan"); // denetim yalnız «bankadan yansıyan» bir şey değildir
    expect(r.dayanaklar.map((d) => d.tr_uri)).toEqual(expect.arrayContaining(["tr://kanun/5411/m95", "tr://kanun/5411/m96"])); // madde değişirse parmak izi kuralı işaretler
    expect(r.baslik).toContain("hizmeti verenin BDDK'ya bilgi verme yükümlülüğü"); // hizmet sağlayıcının yanıtında kural çoğu zaman yalnız başlığıyla (özet) görünür
  });

  test("yabanci_merci_talebini_kurum_karsilar: banka ancak Kurul izniyle (yalnız kendi sırrında yönetim kurulu kararı ve önceden bildirimle) yanıt verebilir, hizmet sağlayıcı veremez; öbür hâller Kanundaki koşullarıyla sayılır (5411 m.73/4, 98/3)", () => {
    const ozet = KURAL.get(SIR)!.istisnalar![0]!.ozet;
    expect(ozet).toContain(
      "mercilerin taleplerinin Kurumca (BDDK) karşılanması; banka, müşteri sırrında ancak Kurul izniyle, yalnız kendisine ait banka sırrında yönetim kurulu kararı ve Kuruma önceden yazılı bildirimle yanıt verebilir " +
        "(m.98/3; Yönetmelik m.5/5, 6/9); hizmet sağlayıcının yanıtı buna girmez.",
    );
    // Kanunda gizlilik sözleşmesi koşulu bu hâlden SONRA gelir ve sonraki hâllerin hepsine bağlanır
    const kosul = ozet.indexOf("Gizlilik sözleşmesi yapılması ve yalnız belirtilen amaçlarla sınırlı kılınması koşuluyla:");
    expect(kosul).toBeGreaterThan(ozet.indexOf("Kurumca (BDDK)"));
    for (const hal of [
      "bankaların ve finansal kuruluşların kendi aralarında doğrudan ya da Risk Merkezi veya en az beşinin kurduğu şirket aracılığıyla yaptığı bilgi ve belge alışverişi", // başka aracı istisnaya girmez
      "sermayelerinin en az yüzde onunu temsil eden payların satışı için muhtemel alıcıların değerlemesi",
      "en az yüzde on paylı, yurt içi ya da yurt dışı ana ortaklıkların konsolide finansal tablo, risk yönetimi ve iç denetim çalışmaları",
      "varlıklarının (krediler dâhil) ya da bunlara dayalı menkul kıymetlerin satışı için değerleme",
      "hizmet alımı ve bağımsız denetim (ikinci istisna)",
    ]) {
      expect(ozet.indexOf(hal), hal).toBeGreaterThan(kosul);
    }
  });

  test("sir_saklamanin_oznesi_suresi_ve_sonucu: yükümlülük bankanın kendi sırlarını öğreneni de bağlar, görevden ayrıldıktan sonra da sürer (5411 m.73/3); cezanın kime verildiği, artırım ve görev yasağının yeri ile süresi yazılıdır (m.159)", () => {
    expect(metin(SIR)).toContain(
      "bankanın sırlarına ya da müşteri verisine erişiyor ya da bunları işliyorsa bu yükümlüler arasında olabilir; bunların hiçbirine erişmeyen bir proje için kural, dönse de, uygulanmaz.",
    );
    expect(metin(SIR)).toContain("mercilerden başkasına açıklayamaz; bu yükümlülük görevden ayrıldıktan sonra da devam eder.");
    expect(metin(SIR)).toContain("Uymayanlara ve bu sırları açıklayan üçüncü kişilere bir yıldan üç yıla kadar hapis");
    expect(metin(SIR)).toContain(
      "Yarar sağlamak amacıyla açıklamada ceza altıda bir artırılır; fiilin önemine göre 5411'e tabi kuruluşlarda en az iki yıl ya da sürekli görev yasağı da verilir (m.159/2).",
    );
  });

  test("tedarik_gorevi_satin_alanindir: 7545 m.7/1-c kullanılacak yeri sınırlar, alıcıyı değil; kamu kurumu için satın alan yüklenici de yetkili kaynaktan alır (m.16/10)", () => {
    const r = KURAL.get(KRITER)!;
    expect(r.yukumluluk).toContain("tedarik etmek, satın alanın görevidir: çoğunlukla kamu kurumunun ya da kritik altyapı işleticisinin, onlar için satın alıyorsa yüklenicinin.");
    expect(r.yukumluluk).toContain("Uymayana idari para cezası verilir (m.16/10).");
    // m.6/1-ı: ürünü kamu kurumuna satın alıp kuran da «tedarik edecek» kişidir, belgelendirme sürecinin dışında değildir
    expect(r.yukumluluk).toContain("asgari güvenlik kriterlerini belirler, bunları sağlayacak ya da tedarik edecek kişilere yönelik sertifikasyon, yetkilendirme ve belgelendirme süreçlerini yönetir;");
    expect(r.yukumluluk).toContain(
      "Siber güvenlik ürün ya da hizmeti sunmayan, kamu kurumu ya da kritik altyapı için böyle bir ürün ya da hizmet de satın almayan genel yazılım ve hizmet sağlayıcıları için bu tedarik ve " +
        "belgelendirme yükümlülükleri uygulanmaz;",
    );
    expect(r.baslik).toMatch(/^Kamu kurumu ve kritik altyapı sistemlerinde /); // tetik kritik altyapıyı da kapsar; örnek profillerin hiçbirinde tam kayıt değildir, ajan başlığı görür
    expect(r.baslik).toContain("yetkili kaynaktan satın alma, sunanlar için belgelendirme");
  });

  test("belgelendirmeyi_tamamlamayan_tuzel_kisi: dernek, federasyon ve vakfın tüzel kişiliği mahkeme kararıyla sona erer (7545 geçici m.1/4); kapsam dışı faaliyetler yazılıdır (m.2/2)", () => {
    expect(metin(KRITER)).toContain(
      "tasfiye sürecini başlatmak zorundadır; dernek, federasyon ve vakfın tüzel kişiliğine ise Başkanlığın talebi üzerine mahkeme kararıyla son verilir (geçici m.1/4;",
    );
    expect(metin(KRITER)).toMatch(/2559, 2692 ve 2803 .{5,40}2937.{5,60}211.{5,80}7545 sayılı Kanunun kapsamı dışındadır \(m\.2\/2\)/);
  });

  test("onaydan_kalan_uc_kucuk_oneri: paylaşım yasağı veriyi esas alır (5411 m.73/3); sosyal ağ sağlayıcının ek m.4 yükümlülükleri saklıdır (5651); (c) bendinin yazımı (6563 m.3/1-c)", () => {
    const yetki = metin("bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi");
    expect(yetki).toContain("Bilgi sistemlerine ilişkin yetkinin muhatabı bankalardır;");
    expect(yetki).toContain("Paylaşım ve aktarımı yasaklama yetkisi ise bankayı değil veriyi esas alır (m.73/3)");
    expect(metin("internet.yer_saglayici.hukuka_aykiri_icerik")).toContain("sosyal ağ sağlayıcının ek m.4'teki yükümlülükleri saklıdır.");
    expect(metin("e_ticaret.hizmet_saglayici.sozlesme_oncesi_bilgi")).toContain("(c) sözleşme metninin, sözleşme kurulduktan sonra hizmet sağlayıcı tarafından saklanıp saklanmayacağı,");
  });
});

describe("kural içeriği: kuralın bütünü Kanunla karşılaştırıldı (kit planı, Görev 3d)", () => {
  const ARTAR = "her yıl yeniden değerleme oranında artar: 5326 m.17/7";
  const KAMUDA = "kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi yapılır (m.18/4).";
  const VERMEK = "suçtur (m.17/1; 5237 m.136: iki yıldan dört yıla kadar hapis).";
  const MESAFELI_TANIM =
    "Mesafeli sözleşme, tarafların eş zamanlı fiziksel varlığı olmaksızın, uzaktan pazarlama için kurulmuş bir sistem içinde, kurulduğu an da dâhil uzaktan iletişim araçlarıyla " +
    "(ör. internet, telefon) kurulan sözleşmedir (m.48/1).";
  const CEZA_6502 = `Aykırılıkta idari para cezası verilir (m.77/1-a; Kanunda yazan tutar her işlem ya da sözleşme için 2.200 TL, ${ARTAR}; yıllık toplamın sınırı m.77/19'dadır).`;
  // Kural yönetmelik cümlesi de taşıdığı için ceza cümlesi aykırılığın KANUNDAKİ maddesini söyler: yönetmeliğe aykırılığın cezası ayrıdır (6563 m.12/1-d), bu tutara bağlanmaz.
  const HIZMET_SAGLAYICI = "hizmet sağlayıcıya (elektronik ticaret faaliyetinde bulunan kişi, m.2/1-ç) ve aracı hizmet sağlayıcıya idari para cezası verilir";
  const ESKI_KAPSAM = "tüketiciye elektronik ticaretle satış yapan"; // tetik artık aracı platforma da döner

  type Beklenen = { baslik?: string; var?: string[]; yok?: string[]; ozet?: Record<number, string[]> };
  // Her satır, denetim bulgusunun kapandığı sözdür: özne, kapsam, istisna, süre ya da sonuç. Söz düşerse ajan yükümlülüğü, muhatabını ya da sonucunu yanlış okur.
  const ICERIK: Record<string, Beklenen> = {
    // --- KVKK, yurt içi
    "kvkk.imha.sebeplerin_ortadan_kalkmasi": {
      var: ["Buna aykırı olarak veriyi silmeyen veya anonim hâle getirmeyenler 5237 m.138'e göre cezalandırılır (m.17/2; bir yıldan iki yıla kadar hapis)."],
      ozet: { 0: ["Silme, yok etme ve anonim hâle getirmeye ilişkin diğer kanunlardaki hükümler saklıdır (m.7/2):", "mevzuatta öngörülen saklama süresi dolmadan veri silinmez (m.4/2-d)."] },
    },
    "kvkk.veri_sorumlusu.rol_ayrimi": {
      baslik: "(her işleme için ayrı belirlenir)",
      var: [
        "Kanun, yükümlülükleri role göre veri sorumlusuna ve/veya veri işleyene yükler.",
        "ve her işleme için bu tanımlara göre ayrı belirlenir: başkası adına veri işleyen şirket, amacını ve vasıtasını kendisinin belirlediği, kayıt sisteminden de sorumlu olduğu işlemede " +
          "(ör. kendi üye ve çalışan kayıtları) veri sorumlusudur.",
      ],
      yok: ["sistemini de yönettiği"], // m.3/1-ı sistemden sorumlu olmayı arar: kaydını başkasının yazılımında tutan şirket de veri sorumlusudur
    },
    "kvkk.isleme.yurt_ici_aktarim": {
      var: [
        "özel nitelikli olmayan veride 5 inci maddenin ikinci fıkrasındaki, özel nitelikli veride ise yeterli önlemler alınmak kaydıyla yalnız 6 ncı maddenin üçüncü fıkrasındaki şartlardan birinin",
        `Kişisel veriyi hukuka aykırı olarak bir başkasına vermek ${VERMEK}`,
      ],
    },
    "kvkk.aydinlatma.zorunlu_unsurlar": {
      var: ["Uymayan veri sorumlusuna idari para cezası verilir (m.18/1-a; kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi, m.18/4)."],
      ozet: {
        0: ["Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, işlemenin suç", "m.10 (aydınlatma) uygulanmaz (m.28/2-a)."],
        1: ["Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla, ilgili kişinin kendisinin alenileştirdiği", "m.10 uygulanmaz (m.28/2-b)."],
        2: ["Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla,", "m.10 uygulanmaz (m.28/2-c)."],
        3: ["Kanunun amacına ve temel ilkelerine uygun ve orantılı olmak kaydıyla,", "m.10 uygulanmaz (m.28/2-ç)."],
      },
    },
    "kvkk.veri_guvenligi.teknik_idari_tedbirler": {
      var: [
        "hukuka aykırı olarak işlenmesini ve bu verilere hukuka aykırı olarak erişilmesini önlemek, verilerin muhafazasını sağlamak amacıyla",
        "tedbirleri almak; ayrıca kendi kurum veya kuruluşunda Kanun hükümlerinin uygulanmasını sağlamak amacıyla gerekli denetimleri yapmak veya yaptırmak zorundadır.",
        "Veri işleyen de bu tedbirlerden müştereken sorumludur (m.12/2).",
        "Uymayan veri sorumlusuna idari para cezası verilir (m.18/1-b; Kanunda yazan tutar 15.000–1.000.000 TL,",
        KAMUDA,
      ],
    },
    "kvkk.kurul_inceleme.karar_yerine_getirme": {
      var: [
        "veri işlenmesinin veya verinin yurt dışına aktarılmasının durdurulmasına da karar verebilir (m.15/7); otuz günlük süre giderme kararı içindir, Kanun durdurma kararı için süre yazmaz.",
        "Kurulun bu kararlarını yerine getirmeyen veri sorumlusuna idari para cezası verilir (m.18/1-c; Kanunda yazan tutar 25.000–1.000.000 TL,",
        KAMUDA,
      ],
    },
    "kvkk.veri_guvenligi.veri_isleyen_musterek_sorumluluk": {
      var: [
        "Kişisel verileri veri sorumlusu adına başka bir gerçek veya tüzel kişi (veri işleyen) işliyorsa, veri sorumlusu güvenlik tedbirlerinin alınmasından bu kişiyle müştereken sorumludur.",
        "Veri sorumluları ile veri işleyen kişiler, öğrendikleri kişisel verileri Kanuna aykırı olarak başkasına açıklayamaz ve işleme amacı dışında kullanamaz; bu yükümlülük görevden ayrıldıktan sonra da sürer.",
        "Aykırılıkta idari para cezası yalnız veri sorumlusuna verilir (m.18/1-b, 18/2; kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi, m.18/4).",
        `Kişisel veriyi hukuka aykırı olarak bir başkasına vermek, yaymak veya ele geçirmek ise rolden bağımsız olarak ${VERMEK}`,
      ],
    },
    "kvkk.isleme.isleme_sartlari": {
      var: [
        // m.5/2 ile m.6/3 arasındaki dört fark: iki şart yok, ikisi daha dar
        "(sözleşme ve meşru menfaat şartları o listede yoktur, özel nitelikli veriye dayanak olamaz; hukuki yükümlülük şartı ise orada yalnız istihdam, iş sağlığı ve güvenliği, sosyal güvenlik, " +
          "sosyal hizmetler ve sosyal yardım alanlarındaki yükümlülükleri kapsar, m.6/3-f; alenileştirme şartı orada, işlemenin alenileştirme iradesine uygunluğunu da arar, m.6/3-ç).",
        "Kişisel veriyi hukuka aykırı olarak kaydetmek suçtur (m.17/1; 5237 m.135: bir yıldan üç yıla kadar hapis).",
      ],
    },
    "kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar": { var: ["(c) fiili imkânsızlık nedeniyle rızasını açıklayamayacak durumdaki"] },

    // --- KVKK, yurt dışı
    "kvkk.yurt_disi_aktarim.genel_sistem": {
      var: [
        "Veri sorumlusu ve veri işleyen, kişisel verileri yurt dışına yalnız şu yollarla aktarabilir.",
        "Kurul, aktarımın durdurulmasına karar verebilir (m.15/7); karara uymayan veri sorumlusuna idari para cezası verilir (m.18/1-c, 18/2; " +
          "kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi, m.18/4).",
        `Kişisel veriyi hukuka aykırı olarak bir başkasına vermek ${VERMEK}`,
      ],
    },
    "kvkk.yurt_disi_aktarim.yeterlilik_karari": {
      var: [
        "Yeterlilik kararı Kurulca verilir ve Resmî Gazete'de yayımlanır; karar en geç dört yılda bir değerlendirilir.",
        "Kurul, değerlendirme sonucunda veya gerekli gördüğü diğer hâllerde kararı ileriye etkili olmak üzere değiştirebilir, askıya alabilir veya kaldırabilir (m.9/2).",
      ],
    },
    "kvkk.yurt_disi_aktarim.standart_sozlesme": {
      var: ["başka bir metin (ör. tarafların kendi hazırladığı sözleşme ya da Avrupa Birliği'nin standart sözleşme maddeleri) bu bent kapsamında standart sözleşme sayılmaz."],
    },
    "kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi": {
      var: [
        "İlk bildirimi (m.9/5) yapmayan veri sorumlusuna ya da veri işleyene (gerçek kişi ya da özel hukuk tüzel kişisi) idari para cezası verilir (m.18/1-d, 18/2; Kanunda yazan tutar 50.000–1.000.000 TL,",
        KAMUDA,
      ],
    },
    "kvkk.yurt_disi_aktarim.arizi_aktarim": {
      var: [
        "Yeterlilik kararı yoksa ve 9 uncu maddenin dördüncü fıkrasındaki uygun güvencelerden hiçbiri sağlanamıyorsa,",
      ],
    },

    // --- e-ticaret ve ticari ileti
    "e_ticaret.kayit.bilgi_belge_saklama": {
      baslik: "6563 sayılı Kanun kapsamındaki iş ve işlemlere ilişkin",
      var: [
        "Hizmet sağlayıcı (profil: elektronik_ticaret) ve aracı hizmet sağlayıcı (profil: aracilik_hizmeti), 6563 sayılı Kanun kapsamındaki",
        "noksansız ve gerçeğe uygun olarak vermekle, yazılı ve sözlü bilgi taleplerini karşılamakla, her türlü yardım ve kolaylığı göstermekle yükümlüdür.",
        "Kanuna aykırı davranana (m.11/3) idari para cezası verilir (m.12/1-e; Kanunda yazan tutar 50.000–250.000 TL,",
      ],
    },
    "e_ticaret.mesafeli_sozlesme.ifa_suresi": {
      var: [
        "Satıcı veya sağlayıcı edimini bu süre içinde yerine getirmezse tüketici, mal için de hizmet için de sözleşmeyi feshedebilir (iadenin süresi ve faizi: Yönetmelik m.16/3).",
        MESAFELI_TANIM,
        "bedeli onun adına tahsil ediyorsa teslim veya ifadan onunla birlikte müteselsilen sorumludur; bedelin teslim veya ifadan sonra aktarıldığı durumlar bunun dışındadır " +
          "(m.48/6-d; ayıplı mal ve hizmetten doğan haklara ilişkin ikinci ayrık ile öbür sorumlulukları e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk kuralındadır).", // m.11 ayrığının iptali (2/3/2027) yalnız o kuralda izlenir: docs/uyum-bakim.md §1
        "Abonelik mal için de kurulabilir (m.52/1); mal aboneliği hizmet sayılmaz.",
        CEZA_6502,
      ],
      yok: [ESKI_KAPSAM, "dijital hizmete erişim, abonelik"], // abonelik kendiliğinden hizmet değildir: mal aboneliğinde otuz günlük üst sınır geçerlidir
    },
    "e_ticaret.mesafeli_sozlesme.cayma_hakki": {
      var: [
        MESAFELI_TANIM,
        "cayma m.49/5'te ayrıca düzenlenir: süre yine on dört gündür, sigorta ve bireysel emeklilikte cayma süresi için diğer mevzuatın tüketici lehine hükümleri uygulanır; usul ve esasları ayrı yönetmeliktedir (m.49/7; tr://yonetmelik/20495);",
        "bedeli onun adına tahsil ediyorsa cayma hakkına ilişkin yükümlülüklerden onunla birlikte müteselsilen sorumludur; bedelin teslim veya ifadan sonra aktarıldığı durumlar bunun dışındadır (m.48/6-d;",
        CEZA_6502,
      ],
      yok: [ESKI_KAPSAM],
    },
    "e_ticaret.mesafeli_sozlesme.on_bilgilendirme": {
      var: [
        "Yolcu taşımada Yönetmelik m.5/1-a, b ve d'deki bilgiler yine verilir (Yönetmelik m.2/2-h).", // m.2/2-h: yolcu taşıma kapsam dışıdır ama bu üç bilgi saklıdır; kapsam cümlesi tek başına okunursa süren görev düşer
        MESAFELI_TANIM,
        "ilişkin mesafeli sözleşmelerde bilgilendirme m.49/2–3'te ayrıca düzenlenir; usul ve esasları ayrı yönetmeliktedir (m.49/7; tr://yonetmelik/20495).",
        "ön bilgilendirmenin yapılmasından, teyidinden ve ispatından satıcı veya sağlayıcıyla birlikte müteselsilen sorumludur (m.48/6-a;",
        CEZA_6502,
      ],
      yok: [ESKI_KAPSAM],
    },
    "ticari_ileti.icerik.onaya_uygunluk_ve_bilgiler": {
      var: [`Kanuna aykırılıkta (m.7) ${HIZMET_SAGLAYICI}: Kanunda yazan tutar içerik onaya uygun değilse 1.000–5.000 TL (m.12/1-a), iletideki bilgiler eksikse 1.000–10.000 TL (m.12/1-b),`],
    },
    "ticari_ileti.ret.ret_hakki_ve_durdurma": { var: [`Kanuna aykırılıkta (m.8/2–3) ${HIZMET_SAGLAYICI} (m.12/1-c; Kanunda yazan tutar 2.000–15.000 TL,`] },
    "ticari_ileti.sistem.onay_ve_ret_sistemi": {
      var: [
        "Ticaret Bakanlığı, ticari elektronik ileti onaylarının alınmasına",
        "sisteme aktarılmayan onaylar geçersiz kabul edilir, bunlara dayanan ileti onaysız gönderilmiş olur (m.6/1).",
      ],
      yok: ["Kanun metninde sayısal süre yoktur"], // aynı söz iki kez geçiyordu
    },

    // --- internet
    "internet.yer_saglayici.trafik_bilgisi_saklama": {
      var: [
        "Rolün projeye uyup uymadığını 5651 m.2 tanımlarına göre değerlendirin.",
        "Yer sağlayıcılık bildiriminde bulunmayan ya da 5651'deki yükümlülüklerini yerine getirmeyen yer sağlayıcıya Siber Güvenlik Başkanı idari para cezası verir (m.5/6; Kanunda yazan tutar 100.000–1.000.000 TL,",
        "Bildirimin usulü Kanunda yazmaz; yönetmelik, yer sağlayıcıları işin niteliğine göre sınıflandırıp hak ve yükümlülüklerini farklılaştırabilir (m.5/4).",
      ],
    },
    "internet.icerik_cikarma.karar_uygulama_suresi": {
      var: [
        "(yaşam hakkı, can ve mal güvenliği, millî güvenlik,",
        "Türkiye'den günlük erişimi on milyondan fazla olan sosyal ağ sağlayıcı, gecikmesinde sakınca bulunan hâlde verilen 8/A kararını derhâl ve en geç bir saat içinde uygular (ek m.4/22).",
        "Erişim sağlayıcı için dört saat, özel hayatın gizliliği tedbirinde (m.9/A-3) ve sosyal ağın ya da oyun platformunun bant genişliğini daraltma kararında da (ek m.4, 5) geçerlidir.",
        // hâkimin verdiği 8/A kararına uymamak adli para cezası değil, m.8/A-5'teki idari para cezasını gerektirir
        "Karara uymamanın sonucu: m.8 koruma tedbirinde (hâkim, mahkeme ya da savcı kararı) içerik, yer veya erişim sağlayıcının sorumlularına 500–3.000 gün adli para cezası (m.8/10); idari para cezası olarak Kanunda yazan tutar idari tedbirde 10.000–100.000 TL (m.8/11), " +
          "8/A kararında 50.000–500.000 TL (m.8/A-5),",
        `Türkiye'den günlük erişimi bir milyondan fazla olan yurt dışı kaynaklı sosyal ağda 1.000.000 TL (ek m.4/9; m.8/10'daki adli ceza da elli bin gündür), ${ARTAR}.`,
        "İdari tedbire cezadan sonra yirmi dört saat içinde de uymayan erişim sağlayıcının yetkilendirmesi iptal edilebilir (m.8/11).",
        "adli mercie vermeyen sağlayıcının sorumlularına 3.000–10.000 gün adli para cezası verilir (m.8/A-4).",
      ],
    },
    "internet.erisim_saglayici.yukumlulukler": {
      var: [
        "en az üç ay önce durumu Siber Güvenlik Başkanlığına (m.2/1-v),",
        "Rolün projeye uyup uymadığını 5651 m.2 tanımlarına göre değerlendirin.",
        "(b), (c) ya da (ç)'yi yerine getirmeyene Siber Güvenlik Başkanı idari para cezası verir (m.6/3; Kanunda yazan tutar 10.000–50.000 TL,",
        "Erişim Sağlayıcıları Birliğine üye olmayan internet servis sağlayıcısı faaliyette bulunamaz (m.6/A-10).",
        "Birliğe yapılan tebligat erişim sağlayıcıya yapılmış sayılır (m.6/A-1, 7); kararların bildirimi ve uygulanması için gereken altyapıyı erişim sağlayıcı kurar (m.6/A-6, 7).",
      ],
    },
    "internet.saglayicilar.tanitici_bilgi": {
      var: [
        "Rolün projeye uyup uymadığını 5651 m.2 tanımlarına göre değerlendirin.",
        "Yükümlülüğe uymayan sağlayıcıya Siber Güvenlik Başkanı idari para cezası verir (m.3/2; Kanunda yazan tutar 2.000–50.000 TL,",
        "aynı yolla bildirilebilir ve bildirimi izleyen beşinci günün sonunda tebliğ edilmiş sayılır (m.3/5).",
      ],
      yok: ["uygulama notu"], // Kanunda olmayan öneri, kural metni gibi duruyordu
    },
    "internet.yer_saglayici.hukuka_aykiri_icerik": {
      var: ["ya da yer sağlayıcılık bildiriminde bulunmayan yer sağlayıcıya idari para cezası verilir (m.5/6; Kanunda yazan tutar 100.000–1.000.000 TL,"],
    },

    // --- siber güvenlik, ödeme, bankacılık
    "kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi": {
      var: [
        "kolluk istihbaratı ile MİT ve TSK İç Hizmet kanunlarına göre yürütülen faaliyetler hariçtir (m.2/2).",
        "(bilgi, belge, veri ve kayıt talebinden kendi mevzuatı gerekçe gösterilerek kaçınılamaz: m.6/1-ç)",
        "(siber olay: sistemin ya da verinin gizlilik, bütünlük veya erişilebilirliğinin ihlali, m.3/1-g)",
        "(a) ve (b)'ye uymayanlara idari para cezası verilir (m.16/10'da (d) yer almaz; Kanunda yazan tutar 1–10 milyon TL,",
        "karar verilinceye kadar yinelenen kabahate, en çok iki katına artırılan tek ceza verilir (m.17/2).",
        "Uygulama düzenlemeleri çıkana kadar mevcut düzenlemelerin Kanuna aykırı olmayan hükümleri uygulanır (geçici m.1/6).",
      ],
      yok: ["7590", "(a), (b) ve (c) bentlerine"], // (c) satın alma bendi bu kuralda anlatılmaz
    },
    "odeme.izin.odeme_hizmeti_tcmb_izni": {
      var: [
        "Banka ve kredi kartlarında 5464 sayılı Kanunun ve düzenlemelerinin yer verdiği hususlara 6493 uygulanmaz (m.24/1): kredi kartı çıkarmak ve üye işyeri anlaşması yapmak için izin " +
          "TCMB'den değil BDDK'dan alınır (5464 m.4); bunları izinsiz yapmak suçtur (5464 m.38).",
        "Öteki ödeme hizmetlerinde (ör. para transferi) TCMB izni yine aranır.",
        "suçtur (tüzel kişide ceza görevlilere verilir, iş yeri de kapatılabilir: m.28/3);",
        "istisnaya giren hizmet için bu izin aranmaz; istisnanın uygulanıp uygulanmadığı somut olgulara göre değerlendirilir.",
        "işlemleri toplam büyüklük ve etki alanında belirleyeceği seviyeye ulaşırsa bunları ödeme hizmeti saymaya karar verebilir (m.12/5);",
        "ödeme hizmeti sunmuş olmaz (odeme_hizmeti_sunma: false).",
        "izin almadan ticaret unvanı, belge, ilan, reklam ya da kamuoyu açıklamasında ödeme kuruluşu gibi",
        "Ödeme hizmeti sunmak isteyen ödeme kuruluşu Bankadan izin almak kaydıyla",
      ],
      ozet: { 0: ["(Bankanın büyüklük/etki alanı belirlemesi saklı: m.12/5)."] },
    },
    "odeme.bildirim.faaliyet_baslama_ve_degisiklik": {
      var: [
        "on gün içinde bunu Bankaya (TCMB) bildirir (6493 m.15/5;",
        "izinden itibaren bir ay içinde de üyelik için Türkiye Ödeme ve Elektronik Para Kuruluşları Birliğine başvurur (ek m.1/1).",
        "Bankanın istediği bilgi ve belgelerin geçerliliğini etkileyecek herhangi bir değişiklik olursa sistem işleticisi, ödeme kuruluşu ve elektronik para kuruluşu Bankayı derhâl bilgilendirir (m.23/3).",
        "Ödeme kuruluşu, elektronik para kuruluşu ve ilgili diğer kişiler, Bankanın yerinde denetiminde istenen her bilgi ve belgeyi verir,",
        "(m.21/3). İzin almamış bir projenin faaliyete başlama bildirimi yoktur.",
        "Banka, m.23/3'e aykırılıkta ya da izinden sonra bir yıl içinde faaliyete başlanmamışsa izni iptal edebilir (m.16/1-a, d; m.19); ayrı cezası olmayan aykırılıkta kuruluşa idari para cezası verir " +
          `(m.27/1; Kanunda yazan tutar 40.000–900.000 TL, ${ARTAR}; menfaat ya da zarar varsa onun en az iki katı).`,
        "m.23/3 bankaları saymaz; denetimde bilgi ve belge verme yükümlülüğü (m.21/3) ise bankalar için de geçerlidir (m.21/1).",
        "Denetimi engellemek bir yıldan üç yıla kadar hapis, istenen bilgi ve belgeyi vermemek üç aydan bir yıla kadar hapis ve adli para cezası gerektirir (m.29).",
      ],
    },
    "odeme.izin.elektronik_para_ihraci_izni": {
      var: [
        "Elektronik para; fon karşılığı ihraç edilen, elektronik olarak saklanan, ödeme işleminde kullanılan ve ihraç eden dışındakilerce de ödeme aracı olarak kabul edilen parasal değerdir (m.3/1-ç).",
        "(Bankanın bunları kapsama alma yetkisi saklıdır)",
        "adli para cezası gerektirir; tüzel kişide ceza görevlilere verilir, iş yeri de kapatılabilir (m.28).",
        "elektronik para ihraç etmiş olmaz (elektronik_para_ihraci: false).",
      ],
      yok: ["bu suçun temelidir"], // Kanunda olmayan açıklama
      ozet: { 0: ["belirleyeceği büyüklük ve etki alanına ulaşırsa bunları kapsama alabilir (m.18/5 ikinci cümle; bu alıntıda yoktur)."] },
    },
    "bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi": {
      var: ["Bu karar ve düzenlemelere uymayan bankaya ve ilgili gerçek ya da tüzel kişiye idari para cezası verilir (m.148/1-b)."],
    },
    "bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi": {
      var: ["Ücret hesabı, sosyal güvenlik ve sosyal yardım bilgilerinin m.73/3'teki koşullarla orada sayılan kurumlara verilmesi sırrın ifşası sayılmaz."],
    },
  };

  test.each(Object.entries(ICERIK))("icerik_kanunla_ortusur: %s", (kimlik, b) => {
    const r = KURAL.get(kimlik)!;
    if (b.baslik !== undefined) expect(r.baslik).toContain(b.baslik);
    for (const soz of b.var ?? []) expect(r.yukumluluk).toContain(soz);
    for (const soz of b.yok ?? []) expect(r.yukumluluk).not.toContain(soz);
    for (const [no, sozler] of Object.entries(b.ozet ?? {})) for (const soz of sozler) expect(r.istisnalar?.[Number(no)]?.ozet, `istisna ${no}`).toContain(soz);
  });

  test("ceza_kalibi_tek: tutar yazan her metin yıllık artışı aynı sözle ve maddesiyle söyler (5326 m.17/7; 5549'un cezasında o Kanunun kendi maddesi, m.28); kalıbın dışında kalan tutar bugünkü ceza sanılır", () => {
    const KALIP = /Kanunda yazan tutar[\s\S]*?artar: (?:5326 m\.17\/7|5549 m\.28)/g;
    const ARTAR_5549 = "her yıl yeniden değerleme oranında artar: 5549 m.28";
    const say = (metin: string, soz: string): number => metin.split(soz).length - 1;
    let sayi = 0;
    for (const k of DONEBILIR) {
      for (const m of gorunenMetinler(k)) {
        expect(m, k.kimlik).not.toContain("Kanundaki tutar");
        const beklenen = k.dayanaklar.some((x) => x.tr_uri.startsWith("tr://kanun/5549/")) ? ARTAR_5549 : ARTAR; // iki Kanunun artış maddesi karışmaz
        expect(say(m, "Kanunda yazan tutar"), k.kimlik).toBe(say(m, beklenen));
        expect(esiksiz(m).replace(KALIP, ""), `${k.kimlik}: kalıbın dışında tutar`).not.toMatch(/\bTL\b|Türk [Ll]iras/);
        sayi += say(m, beklenen);
      }
    }
    expect(sayi).toBeGreaterThanOrEqual(17);
  });

  test("mesafeli_sozlesme_platforma_da_doner: kendisi satmayan platform da ön bilgilendirmeden, bedeli tahsil ediyorsa ifa ve caymadan satıcıyla birlikte sorumludur (6502 m.48/6-a, d)", () => {
    const hepsi = (h: Hukum): Record<string, Hukum> =>
      Object.fromEntries(["on_bilgilendirme", "cayma_hakki", "ifa_suresi"].map((k) => [`e_ticaret.mesafeli_sozlesme.${k}`, h]));
    tablo([
      ["kendi_magazasi", { b2c_satis: true, elektronik_ticaret: true, aracilik_hizmeti: false }, hepsi("yukumluluk")],
      ["pazaryeri_ya_da_ilan_platformu", { b2c_satis: true, elektronik_ticaret: true, aracilik_hizmeti: true }, hepsi("yukumluluk")],
      ["platform e-ticareti false yazmış (çelişki uyarısı alır, kural yine döner)", { b2c_satis: true, elektronik_ticaret: false, aracilik_hizmeti: true }, hepsi("yukumluluk")],
      ["isletmeler_arasi_platform", { b2c_satis: false, elektronik_ticaret: true, aracilik_hizmeti: true }, hepsi("yok")],
      ["telefonla_satis (bilinen boşluk: docs/uyum-kapsam.md §2)", { b2c_satis: true, elektronik_ticaret: false, aracilik_hizmeti: false }, hepsi("yok")],
      ["aracilik_bilinmiyor", { b2c_satis: true, elektronik_ticaret: false }, hepsi("kosullu[aracilik_hizmeti]")],
      ["iki_alan_da_bilinmiyor", { b2c_satis: true }, hepsi("kosullu[aracilik_hizmeti,elektronik_ticaret]")],
      ["tuketici_bilinmiyor", { elektronik_ticaret: true }, hepsi("kosullu[b2c_satis]")],
    ]);
  });
});

describe("kural içeriği: denetimden kalanlar (kit planı, Görev 3e)", () => {
  const onay = (): Kural => KURAL.get("ticari_ileti.onay.onceden_onay")!;

  test("kvkk_cezasinda_kamu_ayrigi: idari para cezası yazan her KVKK metni, kamu kurumunda ve bu nitelikteki meslek kuruluşunda disiplin işlemi yapıldığını aynı sözle söyler (6698 m.18/4)", () => {
    const cezali = DONEBILIR.filter((k) => k.alan === "kvkk" && k.yukumluluk.includes("idari para cezası"));
    expect(cezali.length).toBeGreaterThanOrEqual(6);
    const eksik = cezali.filter((k) => !/kamu kurumu ve bu nitelikteki meslek kuruluşunda disiplin işlemi(?: yapılır \(|, )m\.18\/4\)/.test(k.yukumluluk)).map((k) => k.kimlik);
    expect(eksik).toEqual([]);
  });

  test("onaysiz_iletinin_cezasi: muhatabı ve tutarı yazılı (6563 m.12/1-a); toplu gönderimde on katına kadar artırılır (m.12/2)", () => {
    expect(onay().yukumluluk).toContain(
      "Kanuna aykırılıkta (m.6/1) hizmet sağlayıcıya (elektronik ticaret faaliyetinde bulunan kişi, m.2/1-ç) ve aracı hizmet sağlayıcıya idari para cezası verilir (m.12/1-a; Kanunda yazan tutar 1.000–5.000 TL, " +
        "her yıl yeniden değerleme oranında artar: 5326 m.17/7); onaysız ileti bir defada birden fazla kişiye gönderilmişse ceza on katına kadar artırılır (m.12/2).",
    );
  });

  test("onayin_aranmadigi_haller_maddesiyle: tacir ve esnafın ölçütü (6102 m.12, 15, 16) ile 1/5/2015'ten önce onayla kurulmuş veri tabanı (6563 geçici m.1/1) yazılı; ret hakkı ikisinde de sürer", () => {
    const y = onay().yukumluluk;
    expect(y).toContain("(b) esnaf ve tacirlere (tacir: 6102 m.12 ve 16; esnaf: 6102 m.15) önceden onay alınmaksızın ticari elektronik ileti gönderilebilir, ama");
    expect(y).toContain(
      "Kanunun yürürlüğe girdiği 1/5/2015'ten önce, ticari elektronik ileti göndermek için onay alınarak oluşturulmuş veri tabanlarına onay şartı (m.6/1) uygulanmaz (geçici m.1/1); bu onaylar da İYS'de kayıtlı olmalıdır (Yönetmelik m.5/3), ret hakkı da sürer.", // sistem kuralı «İYS'de onayı olmayana ileti göndermez» der: ikisi birlikte döner
    );
    expect(y).toContain("alıcının ret hakkı ise sürer (m.8/1)");
    // geçici madde, ceza maddesi ve 6102 metinde numarasıyla anılır, dayanak DEĞİLDİR
    expect([...new Set([...onay().dayanaklar, ...(onay().istisnalar ?? []).map((i) => i.dayanak)].map((x) => x.tr_uri.split("/").slice(0, 5).join("/")))].sort()).toEqual([
      "tr://kanun/6563/m2",
      "tr://kanun/6563/m6",
    ]);
  });
});

describe("kural içeriği: mesafeli sözleşmede kapsam ve cayma istisnaları (kit planı, Görev 3f)", () => {
  // Mesafeli Sözleşmeler Yönetmeliği (mevzuat no 20237) dayanak DEĞİLDİR: metin onu adıyla ve adresiyle anar, örnekleri «ör.» ile verir, listeyi adreste okutur.
  // 28/12/2026'da mevzuat.gov.tr'nin birleştirilmiş metniyle karşılaştırıldı (son değişiklik RG 24/5/2025-32909, yürürlük 1/1/2026): kural adresteki metnin eski olduğunu artık söylemez, değişen hükmü kendisi söyler.
  const MESAFELI = DONEBILIR.filter((k) => k.kimlik.startsWith("e_ticaret.mesafeli_sozlesme."));
  const KAPSAM =
    "Kapsam dışı sözleşmeleri (m.48/7) Mesafeli Sözleşmeler Yönetmeliği m.2/2 sayar: ör. finansal hizmetler (6502 m.49 uygulanır), konut kiralama, paket tur, yolcu taşıma " +
    "(bazı yükümlülükler sürer); bu kuralı uygulamadan önce listeye bakın (tr://yonetmelik/20237/m2).";

  test("kapsam_disi_cumlesi_her_mesafeli_kuralda_ayni: tur, kiralama ya da finansal hizmet yazan ajan, kuralı uygulamadan önce kapsam dışı listesine bakar", () => {
    expect(MESAFELI.map((k) => k.kimlik.split(".")[2]).sort()).toEqual(["aracilik_sistemi_ve_sorumluluk", "cayma_hakki", "ifa_suresi", "on_bilgilendirme"]);
    for (const k of MESAFELI) {
      expect(k.yukumluluk.split(KAPSAM).length - 1, k.kimlik).toBe(1);
      expect(k.yukumluluk, k.kimlik).not.toContain("metni bu katalogda doğrulanmadı"); // bu yönetmeliğin metni okundu
    }
  });

  test("yonetmeligin_metni_eski_denmez: hiçbir mesafeli kural adresteki metnin 10/8/2024'te kaldığını ya da değişikliğin ikincil kaynaktan bilindiğini söylemez", () => {
    for (const k of MESAFELI) {
      expect(k.yukumluluk, k.kimlik).not.toMatch(/10\/8\/2024|Bu adresteki metin|[Oo] değişiklikle/u);
      expect(k.yukumluluk, k.kimlik).not.toMatch(/32909[^)]*ikincil|m\.15\/1-i[^.;]*ikincil/u); // yalnız Yönetmelik değişikliği için aranır
    }
  });

  // Yönetmelik m.12/5 (değişik: RG 24/5/2025-32909, yürürlük 1/1/2026): platform kuran ajan iade masrafını tüketiciye yazmasın.
  test("iade_masrafi: cayma, ön bilgilendirme ve aracılık kuralları masrafın tüketiciden istenemeyeceğini, aracılık kuralı ayrıca ne zaman aracının karşılayacağını söyler (Yönetmelik m.12/4–5)", () => {
    const y = (k: string): string => KURAL.get(`e_ticaret.mesafeli_sozlesme.${k}`)!.yukumluluk;
    expect(y("cayma_hakki")).toContain(
      "Satıcının ön bilgilendirmede belirttiği taşıyıcıyla yapılan iadenin masrafı tüketiciden istenemez; taşıyıcı belirtilmemişse de istenemez. Belirtilen taşıyıcının tüketicinin bulunduğu yerde şubesi yoksa " +
        "satıcı, malı ek masraf istemeden tüketiciden aldırır (Yönetmelik m.12/5). Geri ödeme, tüketicinin satın alırken kullandığı ödeme aracına uygun biçimde, masraf ya da yükümlülük getirmeden tek seferde yapılır (Yönetmelik m.12/4).",
    );
    expect(y("on_bilgilendirme")).toContain("İade masrafı, satıcının belirttiği taşıyıcıyla yapılan iadede de taşıyıcı hiç belirtilmemişse de tüketiciden istenemez (Yönetmelik m.12/5)."); // yalnız «belirtilmemişse» demek, «belirtirsem isteyebilirim» diye okunur
    expect(y("aracilik_sistemi_ve_sorumluluk")).toContain(
      "İade masrafı, satıcının belirttiği taşıyıcıyla yapılan iadede de taşıyıcı hiç belirtilmemişse de tüketiciden istenemez. Taşıyıcının ön bilgilendirmede yer almaması ya da tüketicinin bulunduğu yerde şubesinin olmaması " +
        "aracı hizmet sağlayıcıdan kaynaklanıyorsa masrafı ve malın tüketiciden alınmasını o karşılar (Yönetmelik m.12/5).",
    );
  });

  test("cayma_hakkinin_kullanilamadigi_sozlesmeler: iki dijital örnek bendiyle ve «aksi kararlaştırılmadıkça» kaydıyla yazılıdır (Yönetmelik m.15/1-ğ, h); hiç uygulanmadan kalkan ve Danıştay'ın iptal ettiği istisnalar da konusuyla söylenir", () => {
    const y = KURAL.get("e_ticaret.mesafeli_sozlesme.cayma_hakki")!.yukumluluk;
    expect(y).toContain(
      "Taraflarca aksi kararlaştırılmadıkça, Yönetmelik m.15/1'de sayılan sözleşmelerde cayma hakkı kullanılamaz; dijital içerik ve hizmette (profil: dijital_icerik) ör. " +
        "(ğ) elektronik ortamda anında ifa edilen hizmet ya da tüketiciye anında teslim edilen gayrimaddi mal, (h) cayma süresi dolmadan tüketicinin onayıyla ifasına başlanan hizmet. " +
        "Yönetmeliğin cep telefonu, akıllı saat, tablet ve bilgisayar istisnası (m.15/1-i) ile ön bilgilendirmede yazılan iade masrafını tüketiciye yükleyen hükmü (m.13/3) hiç uygulanmadan kaldırıldı (geçici m.1; RG 24/5/2025-32909, yürürlük 1/1/2026). " +
        "Danıştay 10. Dairesi şu istisnaları iptal etti (6/5/2026, E.2022/5534, K.2026/2753): trafikte tescili zorunlu taşınırlar ile kaydı ya da tescili zorunlu insansız hava araçları (m.15/1-ı), canlı müzayede (m.15/1-j), kılavuzuna göre satıcının ya da yetkili servisin kurduğu veya monte ettiği mallar (m.15/1-k). Cayma süresinin başlangıcı, bildirim ve iade usulü gibi ayrıntılar da bu Yönetmeliktedir (m.9, 11–13).",
    );
    expect(y).toContain("(m.49/7; tr://yonetmelik/20495); onun m.13'te saydığı sözleşmelerde (ör. döviz, menkul kıymet, konut finansmanı) cayma yoktur."); // m.13'te olmayan sözleşmede (ör. taşıt kredisi) hak sürer
  });

  test("bilgi_listesinin_yeri_ve_tarihi: ön bilgilendirme ve aracılık kuralları listenin yerini maddesiyle, değişen bentlerini de söyler", () => {
    expect(KURAL.get("e_ticaret.mesafeli_sozlesme.on_bilgilendirme")!.yukumluluk).toContain(
      `${KAPSAM} Bilgilendirilecek hususların listesi Yönetmelik m.5/1'dedir. (g) ve (k) bentleri 1/1/2026'da değişti (RG 24/5/2025-32909): (g), cayma hakkı varsa, bu hakkın kullanılma şartlarını, süresini, usulünü ve satıcının iade için öngördüğü taşıyıcıya ilişkin bilgileri; (k), tüketici hakem heyetine ya da, dava açmadan önce arabulucuya başvurmak şartıyla (6502 m.73/A), tüketici mahkemesine başvurulabileceği bilgisini ister. İade masrafı, satıcının belirttiği taşıyıcıyla yapılan iadede de taşıyıcı hiç belirtilmemişse de tüketiciden istenemez (Yönetmelik m.12/5). Bilgilendirmenin biçimi, teyidi ve ilgili öbür yükümlülükler Yönetmelik m.6–8'dedir. Yolcu taşımada`,
    );
    expect(KURAL.get("e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk")!.yukumluluk).toContain(
      `${KAPSAM} Ön bilgilendirmenin ve sistemin ayrıntıları da bu Yönetmeliktedir (m.5–8, 12/A); m.5/1-g ve k 1/1/2026'da değişti (RG 24/5/2025-32909).`,
    );
  });

  test("metindeki_tr_adresi_acilir: görünen metinde geçen her tr:// adresi olduğu gibi kopyalanıp açılabilir (arkasına noktalama yapışmaz)", () => {
    const adresler = KATALOG.kurallar.flatMap((k) => gorunenMetinler(k).flatMap((m) => [...m.matchAll(/tr:\/\/[^\s()«»"']+/gu)].map((x) => [k.kimlik, x[0]] as const)));
    expect(adresler.filter(([, adres]) => ayristir(adres) === null)).toEqual([]);
    expect(adresler.map(([, adres]) => adres)).toEqual(expect.arrayContaining(["tr://yonetmelik/20237/m2", "tr://yonetmelik/20495", "tr://teblig/39081/m21", "tr://yonetmelik/34360/m29"])); // desen bir şey yakalıyor (boşa geçmiyor)
  });
});

describe("kural içeriği: hükmü yönetmelikten ya da tebliğden gelen cümle adresini taşır (kit planı, Görev 3g)", () => {
  // Yönetmelik ve tebliğ dayanak DEĞİLDİR: alıntıları ve parmak izleri yoktur. Metinleri 22/12/2026'da kapıdan okundu; kural hükmü kısaca söyler ve ajanı adrese gönderir.
  // Taslaklar da denetlenir: metinleri aynı düzenlemelerden gelir ve terfi edince yanıta girer.
  const hepsi = (k: Kural): string => gorunenMetinler(k).join("\n");
  const duzenlemeler = (k: Kural): string[] => [...hepsi(k).matchAll(/tr:\/\/((?:yonetmelik|teblig)\/\d+)/gu)].map((x) => x[1]!);

  test("adres_duzenleme_basina_bir_kez: bir kuralda her yönetmeliğin ve tebliğin adresi bir kez yazılır; sonraki anmalar «Yönetmelik m.6» der", () => {
    let sayi = 0;
    for (const k of KATALOG.kurallar) {
      const d = duzenlemeler(k);
      expect(d.filter((x, i) => d.indexOf(x) !== i), k.kimlik).toEqual([]);
      sayi += d.length;
    }
    expect(sayi).toBeGreaterThanOrEqual(35); // desen bir şey yakalıyor (boşa geçmiyor)
  });

  test("madde_anan_kural_adresi_de_verir: «Yönetmelik m.», «Tebliğ m.» ya da «bu Yönetmelik» yazan metin hangi düzenlemeyi kastettiğini adresiyle söyler", () => {
    const anan = (desen: RegExp, on: string): void => {
      const kurallar = KATALOG.kurallar.filter((k) => desen.test(hepsi(k)));
      expect(kurallar.length, String(desen)).toBeGreaterThan(0);
      expect(kurallar.filter((k) => !hepsi(k).includes(on)).map((k) => k.kimlik), String(desen)).toEqual([]);
    };
    anan(/(?:Yönetmelik|Yönetmeliği) m\.\d|bu Yönetmelik/u, "tr://yonetmelik/");
    anan(/(?:Tebliğ|Tebliği) m\.\d/u, "tr://teblig/");
    // İki yönetmelik anan kuralda ikinci anma numarayla yapılır («39080 m.18»): o numaranın adresi de aynı kuralda durur
    const numarali = KATALOG.kurallar.flatMap((k) => [...hepsi(k).matchAll(/(?<![/\d])(\d{5,}) m\.\d/gu)].map((x) => ({ k, no: x[1]! })));
    expect(numarali.length).toBeGreaterThan(0);
    expect(numarali.filter(({ k, no }) => !duzenlemeler(k).some((d) => d.endsWith(`/${no}`))).map(({ k, no }) => `${k.kimlik}: ${no}`)).toEqual([]);
  });

  test("metni_okunan_duzenlemeye_dogrulanmadi_denmez: dönen hiçbir kural bir yönetmeliğin metninin doğrulanmadığını söylemez; bayat kalabilen adrese «güncel» de demez", () => {
    for (const k of DONEBILIR) {
      expect(hepsi(k), k.kimlik).not.toMatch(/(?:metni|metinleri) bu katalogda doğrulanma/u);
      expect(hepsi(k), k.kimlik).not.toMatch(/[Gg]üncel (?:liste|metin|metni)/u);
    }
  });

  test("yonetmelik_ve_teblig_dayanak_degildir: dayanaklar ve istisna dayanakları yalnız kanundandır", () => {
    for (const k of KATALOG.kurallar) for (const d of [...k.dayanaklar, ...(k.istisnalar ?? []).map((i) => i.dayanak)]) expect(d.tr_uri, k.kimlik).toMatch(/^tr:\/\/kanun\/\d+\/m/);
  });

  test("ceza_kanundaki_yukumluluge_baglidir: yönetmelik hükmü taşıyan kuralda ceza cümlesi, hangi Kanun hükmüne aykırılığın cezalandırıldığını söyler", () => {
    // «Aykırılıkta …», «Uymayan …», «Bildirmeyen …» diye açılan ceza cümlesi önündeki yönetmelik hükümlerini de kapsar okunur; oysa yönetmeliğe aykırılığın cezası ayrıdır (6563 m.12/1-d) ya da
    // Kanunda yazılı değildir (standart sözleşmedeki değişikliğin yeniden bildirimi).
    const GENEL = /(?:^|[.;] )(?:Aykırılıkta|Uymayan|Bildirmeyen)/u;
    // Genel açılışın doğru olduğu kurallar, nedeniyle
    const AYRIK = [
      "bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi", // hemen önündeki cümle Kanundaki yükümlülüktür (5411 m.73/3, 159/1)
      "e_ticaret.mesafeli_sozlesme.cayma_hakki", // 6502 m.77/1-a, yönetmeliğe yetki veren m.48/7'yi de sayar (üç kuralda)
      "e_ticaret.mesafeli_sozlesme.ifa_suresi",
      "e_ticaret.mesafeli_sozlesme.on_bilgilendirme",
      "kvkk.aydinlatma.zorunlu_unsurlar", // 6698 m.18/1-a aydınlatma yükümlülüğünün kendisini cezalandırır; Tebliğ onun nasıl yerine getirileceğini söyler
    ];
    expect(KATALOG.kurallar.filter((k) => duzenlemeler(k).length > 0 && GENEL.test(k.yukumluluk)).map((k) => k.kimlik).sort()).toEqual(AYRIK);
  });

  test("yonetmelik_esigi_bir_kuralda: tutar testlerinin ayırdığı TL eşiği yalnız ödeme izni kuralında ve bir kez geçer", () => {
    expect(KATALOG.kurallar.filter((k) => hepsi(k).includes(YONETMELIK_ESIGI)).map((k) => k.kimlik)).toEqual(["odeme.izin.odeme_hizmeti_tcmb_izni"]);
    expect(hepsi(KURAL.get("odeme.izin.odeme_hizmeti_tcmb_izni")!).split(YONETMELIK_ESIGI)).toHaveLength(2);
    for (const esik of MASAK_ESIKLERI) {
      expect(KATALOG.kurallar.filter((k) => hepsi(k).includes(esik)).map((k) => k.kimlik), esik).toEqual(["odeme.masak.kimlik_tespiti"]);
      expect(hepsi(KURAL.get("odeme.masak.kimlik_tespiti")!).split(esik), esik).toHaveLength(2);
    }
  });

  test("yonetmeligin_kapsami_da_yazilir: Yönetmelikten ödev alan kural, Yönetmeliğin bağlamadığı kişileri de söyler (39927 m.2/2, 20914 m.2/2)", () => {
    // Kanunun «hizmet sağlayıcı»sı geniştir (6563 m.2/1-ç); 39927 yalnız ETHS ile ETAHS'yi bağlar ve yalnız yetkilendirildiği işi yapan bankayı, sigortacıyı, seyahat acentasını onlardan saymaz (6563 m.1/3).
    const eticaret = DONEBILIR.filter((k) => hepsi(k).includes("tr://yonetmelik/39927"));
    expect(eticaret.length).toBeGreaterThanOrEqual(3); // desen bir şey yakalıyor (boşa geçmiyor)
    for (const k of eticaret) expect(k.yukumluluk.includes("Yönetmelik m.2/2") || (k.istisnalar ?? []).some((i) => i.dayanak.tr_uri === "tr://kanun/6563/m1/f3"), k.kimlik).toBe(true);
    // Ticari iletide ayrık tek kuralda yazılıdır; öbürleri de aynı tetikle, onunla birlikte döner
    const ileti = DONEBILIR.filter((k) => k.alan === "ticari_ileti");
    expect(new Set(ileti.map((k) => JSON.stringify(k.tetik))).size).toBe(1);
    expect(ileti.filter((k) => k.yukumluluk.includes("Yönetmelik m.2/2")).map((k) => k.kimlik)).toEqual(["ticari_ileti.sistem.onay_ve_ret_sistemi"]);
  });

  /** Noktalı virgül de cümle sınırıdır; ayraç içindeki («(Tebliğ m.21/4; 6698 m.9 saklıdır)») değildir. */
  const cumleler = (metin: string): string[] => metin.split(/(?<=;) (?![^()]*\))|(?<=\.) (?=[A-ZÇĞİÖŞÜ«"(])/u);

  /** Kuralın yükümlülük metni ile istisna özetlerinin cümleleri. */
  const kuralCumleleri = (k: Kural): string[] => [k.yukumluluk, ...(k.istisnalar ?? []).map((i) => i.ozet)].flatMap(cumleler);

  test("kapali_liste_acik_birakilmaz: muafiyet cümlesi listeyi «gibi» ya da «vb.» ile açmaz; Yönetmeliğin uygulanmadığını söyleyen cümle listeyi «m.X'de sayılan» diye bağlar", () => {
    const hepsi = DONEBILIR.flatMap((k) => kuralCumleleri(k).map((c) => ({ kimlik: k.kimlik, c })));
    const bagli = (c: string): boolean => /m\.\d+\/\d+'de sayılan/u.test(c);
    // Bu listeler sınırlıdır (39927 m.2/2, 20914 m.2/2, 15481 m.1/2). «Banka gibi kuruluşlar» dense, izinle ya da belgeyle çalışan otel, özel okul, otobüs firması da ayrık sanılırdı.
    const kapsam = hepsi.filter(({ c }) => /Yönetmelik.*uygulanmaz|Yönetmelik değil, Kanun uygulanır/u.test(c));
    expect(kapsam.length).toBeGreaterThanOrEqual(4); // desen bir şey yakalıyor (boşa geçmiyor)
    expect(kapsam.filter(({ c }) => !bagli(c))).toEqual([]);
    // «Teknik hizmetler (altyapı bakımı vb.) ödeme hizmeti sayılmaz» denirse, fon tutmayan her proje kendini listeye katar. Açık söz yalnız Kanun da öyle yazıyorsa kalır:
    const KANUNUN_ACIK_SOZU = [/benzeri bireysel iletişim araçlarıyla/u /* 6563 m.3/5, 4/4 */, /araştırma, planlama ve istatistik gibi amaçlarla/u /* 6698 m.28/1-b */,
      /bayilik ve acentelik gibi sözleşmelerle/u /* 6563 ek m.2/11, 39927 m.33/4 */, /yerine getirilmesi gibi bir amaçla/u /* 39927 m.11/5 */];
    const acik = hepsi.filter(({ c }) => /uygulanmaz|aranmaz|sayılmaz|gerekmez|yoktur|kapsamı dışındadır|ayrıktır/u.test(c) && /(?<!\p{L})(?:gibi|vb\.|vs\.|benzer\p{L}*)(?!\p{L})/u.test(c));
    for (const soz of KANUNUN_ACIK_SOZU) expect(acik.some(({ c }) => soz.test(c)), String(soz)).toBe(true); // kullanılmayan izin kalmaz
    expect(acik.filter(({ c }) => !bagli(c) && !KANUNUN_ACIK_SOZU.some((soz) => soz.test(c)))).toEqual([]);
  });

  // Koşulu eksik yazılan ayrık, ajana düzenlemenin vermediği bir serbestlik verir. Koşullar kuralın sözünden değil düzenlemenin maddesinden alınmıştır; hepsi AYNI cümlede durur.
  const SIR = "bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi", SAKLAMA = "odeme.kayit.yurt_ici_saklama", IZIN = "odeme.izin.odeme_hizmeti_tcmb_izni", EPARA = "odeme.izin.elektronik_para_ihraci_izni";
  const ARACILIK = "e_ticaret.mesafeli_sozlesme.aracilik_sistemi_ve_sorumluluk", ICERIK = "e_ticaret.abonelik.sozlesme_icerigi";
  const DOGRULAMA = "e_ticaret.aracilik.satici_dogrulama", SOZLESME = "e_ticaret.aracilik.sozlesme_ve_haksiz_uygulama";
  const KORUMA = "odeme.fon.koruma_hesabi", GUVENLIK = "odeme.guvenlik.kimlik_dogrulama";
  const KIMLIK = "odeme.masak.kimlik_tespiti", SUPHELI = "odeme.masak.supheli_islem", MUHAFAZA = "odeme.masak.muhafaza_ve_bilgi";
  const AYRIKLAR: [ad: string, kimlik: string, capa: RegExp, kosullar: Record<string, RegExp>][] = [
    ["işlem emri talimat yerine geçer", SIR, /müşterinin emri/u, {
      "39171 m.6/6: banka ya da ödeme sistemiyle etkileşim": /başka banka ya da ödeme sistemiyle/u, // yoksa kart kuryesine verilen adres de emirle serbest sanılır
      "39171 m.6/6: paylaşım işlemin zorunlu unsuru": /paylaşılmadan tamamlanamayan/u,
      "39171 m.6/6: yalnız o paylaşım bakımından": /bu paylaşım için talimat yerine geçer/u,
    }],
    ["bankanın vekiline bilgi", SIR, /vekiline/u, { "39171 m.5/7: banka taraf": /Bankanın taraf olduğu uyuşmazlıkta/u, "39171 m.5/7: tarafların bilgisi": /uyuşmazlığın taraflarına ait/u, "39171 m.5/7: ispat": /ispat için zorunlu/u }],
    ["yabancı mercie banka sırrı", SIR, /yanıt verebilir/u, {
      "5411 m.98/3: müşteri sırrı izinle": /müşteri sırrında ancak Kurul izniyle/u, "39171 m.5/5: karar": /yalnız kendisine ait banka sırrında yönetim kurulu kararı/u, "39171 m.6/9: bildirim": /Kuruma önceden yazılı bildirimle/u,
    }],
    ["yabancı iş ortağının sistemi", SAKLAMA, /yabancı iş ortağının sistemi/u, {
      "39080 m.19/1: gönderen ya da alıcı yurt dışında": /Göndereni ya da alıcısı yurt dışında olan ödemede/u, // iki tarafı da Türkiye'de olan ödemede bu iş birliğiyle hizmet sunulamaz
      "39080 m.19/7: izin": /TCMB izinli/u, "39080 m.19/13: işlemler": /bütün işlemler kuruluşun sisteminden geçer/u, "39080 m.19/13: denetim izi": /denetim izini kuruluş tutarsa/u,
    }],
    ["bulutta test ortamı", SAKLAMA, /test ve geliştirme ortamı/u, { "39081 m.16/7: veri": /müşteri verisi içermeyen/u, "39081 m.16/7: tedbir": /güvenlik tedbirleri alınırsa/u }],
    ["verinin yurt dışına verilmesi", SAKLAMA, /yurt dışına verilebilir/u, {
      "39081 m.21/4: taraflardan biri yurt dışında": /yurt dışı taraflı işlemde/u, "39081 m.21/4: ölçü": /yalnız gereken veri/u, "39081 m.21/4: kayıt yurt içinde kalır": /yurt içindeki kaydı kalmak üzere/u,
      "39081 m.21/4: talep ya da talimat": /müşterinin talep ya da talimatıyla/u, "39081 m.21/4: 6698 m.9": /6698 m\.9 saklıdır/u,
    }],
    ["teknik hizmet ödeme hizmeti sayılmaz", IZIN, /^Teknik hizmet sağlayanların/u, {
      "6493 m.12/2-ğ: yalnız sayılan hizmetler": /m\.12\/2-ğ'de sayılan hizmetleri/u, "6493 m.12/2-ğ: fonun sahibi olmama": /işlemin hiçbir anında transfer edilen fonun sahibi değillerse/u,
    }],
    ["hizmet ağında geçen ön ödemeli araç", EPARA, /hizmet ağında geçen araç/u, { "39080 m.5/7: mağaza ya da mağaza ağı": /yalnız belirli bir mağazada ya da mağaza ağında kullanılabilmelidir/u }],
    ["Kanun kapsamı dışındaki ön ödemeli araç", EPARA, /ön ödemeli araçlar Kanun kapsamı dışındadır \(m/u, { "6493 m.18/5: anlaşma": /anlaşmayla belirli bir hizmet ağında/u }],
    ["birincil sistem sayılmayan sistem", "bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi", /bunun dışında kalabilir/u, {
      "34360 m.25/3: süreç": /İş süreci yürütmeyen/u, "34360 m.25/3: sır olup olmadığı belirsiz veri de": /hassas ya da sır olabilecek veri işlemeyen, iletmeyen ve saklamayan/u,
    }],
    ["bilgi sisteminde destek hizmeti", "bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari", /destek hizmeti olarak alınabilir/u, { "15481 m.4/8": /karar gücü ve sorumluluk bankada kalırsa/u }],
    ["temsilci listesi", EPARA, /ayrıktır/u, { "39080 m.18/23": /işi yalnız elektronik para dağıtmak ve fona çevirmek olan/u }],
    // --- 28. tur
    ["kamu platformundan kurulan abonelik", ARACILIK, /ortak kamu elektronik platformu/u, {
      "20237 m.20/2: yalnız abonelik sözleşmesi": /abonelik sözleşmesi/u, "20237 m.20/2: görev satıcıya geçer": /satıcı ya da sağlayıcınındır/u,
    }],
    ["abonelikte yazılmayabilecek bilgi", ICERIK, /yer verilmeyebilir/u, {
      "20480 m.6/2: dört sektörün dışında": /Elektrik, su, doğal gaz ve elektronik haberleşme dışındaki abonelikte/u, "20480 m.6/2: yalnız altı bent": /yalnız şu altı bilgiye/u,
    }],
    ["abonelikte toplam fiyat", ICERIK, /\(d\) aranmaz/u, { "20480 m.6/3: elektronik haberleşme girmez": /elektrik, su ve doğal gaz aboneliğinde yalnız/u }],
    ["sunulmayan hizmetin bedeli", ICERIK, /sunmadığı hizmetin bedelini isteyemez/u, { "20480 m.8/2, son cümle: ön ödemeli hizmet": /^Ön ödemeli hizmet dışında/u, "20480 m.8/2: başlangıç": /hizmetin tüketiciye fiilen sunulmasıyla başlar/u }],
    ["ürün listelemeyen satıcı", DOGRULAMA, /doğrulama zorunlu değildir/u, { "39927 m.6/3": /satıcının ürün listelemediği yılda/u }],
    ["yalnız kendi markasını satan pazar yeri", DOGRULAMA, /doğrulama aranmaz/u, {
      "6563 ek m.2/11: münhasıran kendi markası": /Münhasıran pazar yerinin kendi markasını taşıyan ürünlerin/u, "6563 ek m.2/11: sözleşme": /bayilik ve acentelik gibi sözleşmelerle satışa sunulduğu/u,
    }],
    ["başka marka da satan pazar yeri", DOGRULAMA, /doğrulama gerekir/u, { "39927 m.33/4: münhasıran": /başka markanın ürünü de satılıyorsa/u }],
    ["sözleşmeye yazılmayabilecek sıralama ölçütü", SOZLESME, /yer vermek zorunlu değildir/u, {
      "39927 m.15/3: yalnız (ç) bendi": /\(ç\) bendi için/u, "39927 m.15/3: manipülasyon ve zarar": /arama sonuçlarının manipüle edilmesi yoluyla alıcının aldatılmasına ya da zararına yol açacak/u,
    }],
    ["hizmetin kısıtlanabilmesi", SOZLESME, /^hizmet ancak/u, { "39927 m.17/3: açıklama yetersiz ya da yok": /ancak açıklama yetersizse ya da hiç gelmezse/u }],
    ["kısıtlanan satıcının siparişleri", SOZLESME, /mevcut siparişlerinin işlerini yürütür/u, { "39927 m.17/5: ölçü": /sözleşmeye ve hukuka uygun olmak kaydıyla yalnız/u }],
    ["açıklama istemeden cezai şart", SOZLESME, /\(ğ\) satıcıdan/u, { "39927 m.11/2-ğ: sözleşmede yazılı": /aracılık sözleşmesinde belirtilen cezai şartı gerektiren durum belge ve kayıtla tespit edilebiliyorsa hariç/u }],
    ["süresi beklenmeyen sözleşme değişikliği", SOZLESME, /iki süre de uygulanmaz/u, {
      "39927 m.16/2: satıcının lehine": /Satıcının lehine olan/u, "39927 m.16/2: satıcıya bildirilir": /ona bildirilen/u, "39927 m.16/2: yalnız on beş gün": /on beş günlük süre/u,
      "39927 m.16/4: zorunlu değişiklik": /düzenleyici ve denetleyici otoritenin karar ya da düzenlemesi nedeniyle zorunlu değişiklikte/u,
    }],
    ["hizmetin derhâl kısıtlanması", SOZLESME, /derhâl kısıtlanabilir/u, {
      "39927 m.17/7: hâller": /Mevzuattan kaynaklanan sebeple ya da kamu düzenini ilgilendiren, gecikmesinde sakınca bulunan veya dolandırıcılık, veri ihlali ya da başka siber güvenlik riski/u,
      "39927 m.17/7: gerekçe": /gerekçe gecikmeksizin bildirilir/u,
    }],
    ["satıcı ödemesinin ertelenmesi", SOZLESME, /\(a\) bendi uygulanmaz/u, { "39927 m.11/5": /hukuka aykırı faaliyetin önlenmesi ve mevzuattaki yükümlülüğün yerine getirilmesi gibi bir amaçla/u }],
    ["satıcı ödemesinde mahsup", SOZLESME, /tam ödenmiş sayılır/u, { "39927 m.11/4-a: muaccel alacak": /aracılık hizmetinden doğan muaccel alacağını/u, "39927 m.11/4-a: merci kararı": /adli veya idari merci kararıyla satıcı adına/u }],
    ["koruma hesabının nemalandırılması", KORUMA, /nemalandırılabilir/u, { "39080 m.36/A-1: yabancı para": /yabancı para hesapları dışında/u, "39080 m.34/3, 35/3: aynı banka, gecelik": /aynı bankada gecelik vadeyle/u,
      "39080 m.36/A-5: anapara": /anaparanın korunması esastır/u, "39080 m.36/A-5: varlık": /yalnız düşük riskli ve likit varlık kullanılır/u, "39080 m.36/A-2: dönüş": /anapara ve net nema ertesi iş günü koruma hesabına döner/u,
    }],
    ["faaliyet izni durdurulan kuruluşta nemalandırma", KORUMA, /nemalandırılamaz/u, { "39080 m.36/A-4": /faaliyet izni geçici olarak durdurulmuşsa/u }],
    ["ödeme aracıyla alınan elektronik para fonu", KORUMA, /insansız hizmet noktasından/u, {
      "39080 m.35/2: kullanıma geçince": /kuruluşun hesabına geçtiğinde ya da başka biçimde kullanımına hazır olduğunda/u, "39080 m.35/2: üst sınır": /elektronik paranın ihracından itibaren beş iş gününü geçmeden/u,
    }],
    ["sigortanın teminat yerine geçmesi", KORUMA, /mesleki sorumluluk sigortası/u, { "39080 m.33/9: yalnız hesap bilgisi hizmeti": /yalnız hesap bilgisi hizmeti sunan kuruluşta/u }],
    ["nemalandırma süresi", KORUMA, /^Nemalandırma süresince fon/u, { "39080 m.36/A-3: kullanım yasağı": /hiçbir amaçla kullanılamaz/u, "39080 m.36/A-3: yeterli fon": /hemen yapması gereken ödemeler için yeterli fon bulundurur/u }],
    ["müşteri bazında kayıt", KORUMA, /bu aranmaz/u, { "39080 m.35/4": /anonim ön ödemeli araçta/u }],
    ["tek bileşenli doğrulama", GUVENLIK, /tek bileşen yeter/u, { "39081 m.10/26: uygulama etkin": /Mobil uygulama müşterinin sahip olduğu bileşen olarak etkinse/u }],
    // m.10/26 yalnız 8. fıkrayı gevşetir; güçlü kimlik doğrulamayı ayrıca isteyen 9–11. fıkra ve 9'un ayrığı (12) burada yazılmazsa uzaktan açılan cüzdanda eşik üstü ödeme tek bileşenle geçerdi
    ["tek bileşen genel kuralın ayrığıdır", GUVENLIK, /^Bu ayrık/u, { "39081 m.10/26: yalnız sekizinci fıkra": /yalnız genel kuralı \(Tebliğ m\.10\/8\) gevşetir/u }],
    ["uzaktan sözleşmeden sonra kimlik tespiti gerektiren ödeme", GUVENLIK, /^Uzaktan sözleşme kurulduktan sonra/u, {
      "39081 m.10/9: 5549 kapsamı": /5549 sayılı Kanuna göre kimlik tespiti gerektiren ödeme/u, "39081 m.10/9: kanal": /elektronik kanaldan başlatılırsa/u,
      "39081 m.10/9: tek bileşenli işlemde de": /gönderen ile alıcı aynı olsa da güçlü kimlik doğrulama kullanılır/u,
    }],
    ["kimlik tespiti gerektiren ödemede zorunlu olmama", GUVENLIK, /bunun zorunlu olmaması için/u, {
      "39081 m.10/12: onay": /müşterinin onayının sözleşmeyle ya da güvenli yöntemle alınmış olması/u, "39081 m.10/12: alıcı": /alıcının güvenli alıcılar listesinde bulunması birlikte aranır/u,
      "39081 m.10/12: 5549 saklı": /5549'dan doğan yükümlülükler saklıdır/u,
    }],
    ["güçlü kimlik doğrulamanın ayrıca istendiği anlar", GUVENLIK, /^Düzenli ödeme talimatı verilirken/u, {
      "39081 m.10/11: hassas veri": /hassas müşteri verisine erişilirken/u, "39081 m.10/10: güvenli alıcılar": /güvenli alıcılar listesi/u, "39081 m.10/10: tek bileşenli işlemler": /tek bileşenle yapılabilecek işlemler listesi/u,
      "39081 m.10/10: ulaştırma bilgisi": /ödeme ve doğrulama aracının ulaştırıldığı telefon ve adres gibi bilgiler değiştirilirken de/u,
    }],
    ["uzaktan tespitte kabul edilen belge", GUVENLIK, /yakın alan iletişimiyle \(NFC\) doğrulanır/u, {
      "39081 m.3/1-bbbb: yalnız kimlik kartı": /bu Tebliğde yalnız T\.C\. kimlik kartı, Tebliğ m\.3\/1-bbbb\)/u,
    }],
    // m.22/1-c yalnız «kimlik belgesi» (T.C. kimlik kartı) içindir; yabancı pasaportuna açılmış okunursa optik okumaya düşen akış kurulur
    ["NFC yedek yöntemi", GUVENLIK, /m\.22\/1-c/u, {
      "39081 m.22/1-c: yalnız kimlik kartı": /yapılamazsa kimlik kartında Tebliğ m\.22\/1-c/u,
    }],
    ["NFC yedek yönteminin ek koşulu", GUVENLIK, /ilk finansal hareketin/u, {
      "38566 m.6/4": /^bunlara ek olarak, sürekli iş ilişkisi kurulmadan önce ilk finansal hareketin kişinin başka bir finansal kuruluştaki hesabından yapılması zorunludur/u,
      "38566 m.6/4: tanıma esasları": /o kuruluşta müşterinin tanınmasına ilişkin esaslar uygulanıyor olmalıdır/u,
    }],
    ["kimlik paylaşım sisteminden teyit", GUVENLIK, /kimlik paylaşım sisteminden/u, { "38566 m.4/A-1: yalnız kimlik kartıyla yapılan tespit": /^Kimlik kartıyla yapılan tespitte/u }],
    ["yabancının uzaktan kimlik tespiti", GUVENLIK, /^Türk uyruklu olmayan gerçek kişinin/u, {
      "39081 m.22/16: pasaport": /ICAO 9303 standardına uygun, NFC özellikli pasaportla/u, "38566 m.4/C (1)-a: görüntülü görüşme": /özel eğitim verilmiş personelin görüntülü görüşmesiyle/u,
      "38566 m.4/C: adres": /tr:\/\/teblig\/38566\/m4-c/u,
    }],
    ["yabancıda NFC doğrulaması yapılamazsa", GUVENLIK, /iş ilişkisi kurulamaz/u, {
      "38566 m.4/C (1)-b": /NFC ile doğrulanamazsa uzaktan kimlik tespitiyle iş ilişkisi kurulamaz/u,
    }],
    ["pasaportla edinilen müşterinin sınırları", GUVENLIK, /riskli olarak belirlediği/u, {
      "38566 m.4/C (3): riskli ülke": /vatandaşını bu yolla müşteri kabul edemez/u,
    }],
    ["pasaportla açılan hesaba para girişi", GUVENLIK, /hesaba para yalnız/u, {
      "38566 m.4/C (5)-c": /yurt dışında kendi adına açılmış banka hesaplarından gelir, yurt dışına da yalnız kendi adına açılmış banka hesaplarına çıkar/u, "38566 m.6/2: ayrık": /yüz yüze kimlik tespiti yapılırsa bu sınır kalkar/u,
    }],
    ["SMS ile gelen kod", GUVENLIK, /SMS ile gelen kod/u, { "39081 m.10/20: uygulaması etkin müşteri": /mobil uygulamasını etkinleştirmiş müşteride/u }],
    ["SIM kart değişikliği", GUVENLIK, /90 gün boyunca/u, { "39081 m.10/21: teyit": /müşteri değişikliği açıkça teyit etmedikçe/u }],
    ["uzaktan kimlik tespiti", KIMLIK, /sürekli iş ilişkisi kurulurken kullanılabilir/u, {
      "200713012 m.6/A: kendi mevzuatı": /yükümlünün kendi mevzuatı yüz yüze gelmeden sözleşme kurulmasına izin veriyorsa/u, "200713012 m.6/A: kim": /gerçek kişi ya da ticaret siciline kayıtlı tüzel kişiyle/u,
    }],
    ["tutar eşiği", KIMLIK, /370\.000 TL/u, { "200713012 m.5/1-b: kripto varlık": /kripto varlık hizmet sağlayıcıda sınır 30\.000 TL'dir/u }],
    ["kimliği tespit edilmiş müşterinin sonraki işlemi", KIMLIK, /kayıttakiyle karşılaştırılır/u, {
      "200713012 m.16/1: önceden, usulünce": /Kimliği daha önce usulünce tespit edilmiş müşterinin/u, "200713012 m.16/1: sürekli iş ilişkisi": /sürekli iş ilişkisindeki/u,
      "200713012 m.16/1: hangi işlem": /kimlik tespiti gerektiren sonraki yüz yüze işleminde/u,
    }],
    ["imza örneği alınmaması", KIMLIK, /imza örneği almayabilir/u, {
      "200713012 m.16/1: finansal kuruluş": /^Banka, ödeme ve elektronik para kuruluşu/u, "200713012 m.16/1: kanal": /internet ya da mobil kanaldan/u,
      "200713012 m.16/1: kod": /müşterinin kayıtlı ve önceden doğrulanmış cep telefonuna kısa mesajla \(SMS\) gönderdiği tek kullanımlık kodla/u,
    }],
    ["aynı kuruluş içindeki aktarım", KIMLIK, /cüzdandan cüzdana/u, {
      "200713012 m.3/1-e: tanım": /Elektronik transfer, başka bir finansal kuruluştaki alıcıya yapılan gönderimdir/u, "200713012 m.5/1-b": /sınır \(b\) bendindekidir/u,
    }],
    ["var olan müşteride tespit yapılamaması", KIMLIK, /iş ilişkisi sona erdirilir/u, {
      "200713012 m.22/2: şüphe": /^\(e\) bendindeki şüphe üzerine/u, "200713012 m.22/2: yapılamama": /gereken tespit ve teyit yapılamazsa/u,
    }],
    ["uzaktan yapılan sonraki işlem", KIMLIK, /yüz yüze olmayan sistemde/u, { "200713012 m.16/1, son cümle": /müşterinin kimliğini doğrulayan ve bilgisini güncel tutan tedbirler alınır/u }],
    ["yükümlü pazar yeri", KIMLIK, /başka işleri de sayar/u, { "200713012 m.4/1-y: ölçek": /orta ya da daha büyük ölçekli pazar yeri/u }],
    ["basitleştirilmiş tedbir", KIMLIK, /Basitleştirilmiş tedbir/u, { "200713012 m.26/1: izin": /ancak Hazine ve Maliye Bakanlığının izin verdiği işlemde/u }],
    ["kurulmayan iş ilişkisinin değerlendirilmesi", SUPHELI, /m\.22\/3/u, {
      "200713012 m.22/1: kurulmayan ilişki": /kurulmayan iş ilişkisinin ve yapılmayan işlemin/u, "200713012 m.22/2: şüphe": /kimlik bilgisindeki şüphe üzerine gereken tespit ve teyit yapılamadığı için sona erdirilen/u,
    }],
    ["şüpheli işlemi bilebilecek olan", SUPHELI, /mahkemeler bunun dışındadır/u, { "5549 m.4/2: denetim elemanı": /yükümlülük denetimiyle görevli denetim elemanları/u, "5549 m.4/2: mahkeme": /yargılama sırasında/u }],
  ];

  test.each(AYRIKLAR)("ayrik_butun_kosullariyla_yazilir: %s", (_ad, kimlik, capa, kosullar) => {
    const c = kuralCumleleri(KURAL.get(kimlik)!).filter((x) => capa.test(x));
    expect(c, String(capa)).toHaveLength(1);
    expect(Object.entries(kosullar).filter(([, k]) => !k.test(c[0]!)).map(([madde]) => madde)).toEqual([]);
  });

  type Beklenen = { baslik?: string; var?: string[]; yok?: string[]; ozet?: Record<number, string[]> };
  // Her satır, denetimde bulunan bir eksiğin kapandığı sözdür: söz düşerse, kuralın geri kalanına uyan bir yazılım yönetmeliğe aykırı kurulabilir.
  const HUKUM: Record<string, Beklenen> = {
    // --- 28. tur: mesafeli satışta kayıt, abonelik sözleşmesi, pazar yeri, müşteri fonu, kimlik doğrulama, MASAK
    [ARACILIK]: {
      var: [
        "(c) bendindeki işlem kayıtları üç yıl tutulur (Yönetmelik m.12/A-5, 20/2); abonelik sözleşmesi, kamu hizmetlerinin tek noktadan sunulduğu ortak kamu elektronik platformu üzerinden kurulursa bu görev satıcı ya da " +
          "sağlayıcınındır (Yönetmelik m.20/2). 6563 sayılı Kanun kapsamındaki iş ve işlemlerin kaydında on yıllık süre ayrıca işler, kayıt iki süre de dolmadan silinmez (e_ticaret.kayit.bilgi_belge_saklama).",
        "O günden başlayarak 11 inci maddedeki (ayıplı mal) hakların ayrığına dayanmayın; bendin iptalden sonraki tam hâlini dipnot yazmaz, karar metni okunmadı; (e)",
      ],
    },
    "e_ticaret.mesafeli_sozlesme.on_bilgilendirme": {
      var: [
        "Satıcı veya sağlayıcı; cayma hakkı, bilgilendirme, teslimat ve Yönetmelikteki öbür yükümlülüklerine dair her işlemin bilgi ve belgesini üç yıl saklar (Yönetmelik m.20/1); 6563 sayılı Kanun kapsamındaki " +
          "kayıtta on yıllık süre ayrıca işler, kayıt iki süre de dolmadan silinmez (e_ticaret.kayit.bilgi_belge_saklama).",
      ],
    },
    [ICERIK]: {
      var: [
        "Sözleşme en az on iki punto büyüklüğünde, anlaşılabilir bir dilde, açık, sade ve okunabilir olur (Yönetmelik m.5/2).",
        // Altı bent (e, f, g, ı, k, m) yalnız dört sektörde zorunludur; öbür on bir bent her abonelikte aranır (m.6/1–2)
        "(d) bütün vergiler dâhil toplam fiyat; (ğ) hizmetin mücbir sebeple",
        "(e) bedel tarifeyle hesaplanıyorsa",
        "(m) fesihte iadesi öngörülen cihazın nasıl geri verileceği. Bu dört sektörde altısı da zorunludur;",
        "eksikliği ek ödeme istemeden derhâl giderir, gidermezse tüketici cezai şart, tazminat ya da başka adla bir ödeme yapmadan sözleşmeyi feshedebilir (Yönetmelik m.7/1).",
        "hiçbir bedel isteyemez (Yönetmelik m.13/2; uzatma m.52/3)",
        // 20480 m.6'nın saymadığı, internetten satışta ön bilgilendirmede yine istenen iki bilgi (20237 m.5/1-ı, k)
        "varsa tüketiciden istenen depozito ya da öbür mali teminat ile şartları",
        "tüketici mahkemesinde dava açmadan önce arabulucuya başvurma şartı (ayrıkları 6502 m.73/A'dadır)",
      ],
    },
    [DOGRULAMA]: {
      var: [
        "sözleşmeye ve siparişe imkân vermeden yalnız ilan yayımlayan ortam bu tanıma girmez",
        "kendi elektronik ticaret ortamında sözleşme yapılmasına veya sipariş verilmesine imkân sağlayan aracı (m.2/1-f, 2/1-h)", // satıcının kendi sitesine altyapı satan yazılım pazar yeri değildir
        "satıcıdan aldığı belgelerden doğrular (ek m.2/1-ç; tr://yonetmelik/39927/m6); bilgilerini doğrulamadığı satıcıya aracılık hizmeti sunamaz (Yönetmelik m.6/3).", // yasak Kanunda değil, Yönetmeliktedir
        "en fazla üç iş günü süre verir; süresinde güncellemeyen satıcıya, güncelleyene kadar yalnız mevcut siparişleri için hizmet sunabilir (Yönetmelik m.6/3)",
        "istenen, bu bilgilerin kendisi değil pazar yerinde bulunduğu bilgisidir (Yönetmelik m.6/4)", // «doğrulanan bilgiyi yayımla» diye okunursa satıcının T.C. kimlik numarası açığa çıkar
      ],
      yok: ["on milyar", "net işlem hacmi"], // m.6 ölçeğe bakmaz (6563 ek m.2/1); eşikli yükümlülük bu kurala karışmaz
    },
    [SOZLESME]: {
      var: [
        "satıcı bu süre dolmadan sistemden bildirerek sözleşmeyi tazminatsız feshedebilir (Yönetmelik m.16/1–3)",
        "sözleşmeye ve siparişe imkân vermeden yalnız ilan yayımlayan ortam bu tanıma girmez",
        "satıcının teknik geliştirme yapmasını gerektiren", // m.16/2: otuz günü satıcının işi başlatır, pazar yerininki değil
        "Karar, açıklamanın ulaşmasından itibaren yedi iş günü içinde, açıklama gelmezse verilen sürenin sonunda bildirilir (Yönetmelik m.17/1–3).",
        "Yönetmelik m.16, bildirimi ve süresi yapılan değişikliği (ç) bendindeki yasağın dışında tutan bir hüküm taşımaz.",
        "(a) bendinde, pazar yerinin ekonomik bütünlük içinde bulunduğu ödeme hizmeti sağlayıcısına yapılan ödeme pazar yerine yapılmış sayılır (ek m.1/3; Yönetmelik m.11/3).",
        "f, g ve ğ yalnız Yönetmeliktedir",
        "itibaren beş iş günü içinde satıcıya eksiksiz ödenmemesi",
        "Orta, büyük ve çok büyük ölçekli pazar yerinin ek yükümlülükleri bu kuralda yoktur.",
        "ek m.1'deki haksız uygulamaların cezası ayrıca yazılıdır (m.12/1-ç ve g ila j).",
      ],
      yok: ["on milyar", "net işlem hacmi"],
    },
    [KORUMA]: {
      var: [
        "saat 16.30'da (yarım iş gününde 12.00'de) hâlâ ödenmemiş tutar", // RG 19/3/2026-33201 ile değişen saatler
        "saatler RG 19/3/2026-33201 ile değişti",
        "alınırken alıcısı belli olmayan fon da buna girer", // m.34/1, son cümle
        "elektronik parayla yapılanlar dışındaki ödeme hizmetleri için aldığı fon, ödeme fonunun usulüyle korunur (Yönetmelik m.34, 35/5)",
        // En ağır yaptırım: anılmazsa müşteri parasını kullanmanın bedeli idari para cezası sanılır
        "zimmetine geçiren ortak, yönetici, mensup, görevli ya da bunlar adına hareket eden kişi altı yıldan on iki yıla kadar hapis ve beş bin güne kadar adli para cezasıyla cezalandırılır (m.36/1).",
        "Posta ve Telgraf Teşkilatı Anonim Şirketi de bu maddelerin dışında tutulmuştur (Yönetmelik m.83/1).",
      ],
    },
    [GUVENLIK]: {
      var: [
        "(ör. telefonun kendi kilidi) bu bileşenlerden sayılmaz (Tebliğ m.10/8)",
        "Banka ve kredi kartlarında 5464 sayılı Kanunun ve düzenlemelerinin yer verdiği hususlara 6493 ve bu Tebliğ uygulanmaz (m.24/1; Tebliğ m.31/3).",
        "4/9/2026'da değişti (RG 4/9/2026-33360)",
        "Uygulamadaki ilk oturumda ya da güçlü kimlik doğrulamayla açılan son oturumun üzerinden 90 günden fazla geçmişse", // m.10/26 «veya» der
        "kendiliğinden gönderemez, müşteri girer (Tebliğ m.10/22)",
        "Güçlü kimlik doğrulamada müşterinin bildiği bileşeni", // m.10/22'nin koşulu
        "Telefonla yapılan işlemlerde, finansal olmayanlar dâhil, güçlü kimlik doğrulama esastır (Tebliğ m.10/27).",
        "Posta ve Telgraf Teşkilatı Anonim Şirketi ise Tebliğ m.16 dışında bu Tebliğe tabidir (Tebliğ m.31/1).",
      ],
    },
    [KIMLIK]: {
      var: [
        "(a) sürekli iş ilişkisi kurulurken (ör. hesap açılırken) tutar gözetmeksizin;",
        "İki tutar da 7/10/2026'da değişti (RG 7/10/2026-33393).",
        "ceza, işlem tutarının yüzde beşinden az olmamak üzere iki kat uygulanır; yıllık toplamın sınırı m.13/5'tedir.",
        "başkası hesabına hareket edip etmediğine ilişkin yazılı beyan da alır; beyan sözleşmede ya da ayrı bir formda olabilir (Yönetmelik m.3/1-f, 17/1).", // kayıt ekranında bir soru eksik kalırdı
        "evraka işlemi yapanın adı soyadı yazılır ve imza örneği alınır.",
        "doğrulama işlemin niteliğine ve riskine uygun olur, işlemi yapanın o müşteri olduğuna yeterli güvence verir ve yetkisiz işleme karşı güvenlik tedbiri içerir.",
      ],
    },
    [SUPHELI]: {
      var: [
        "şüphenin oluştuğu tarihten itibaren en geç on iş günü içinde bildirir",
        "Bildirimin yapılacağı da söylenemez ve yasak, bildirimi öğrenen personeli de bağlar (Yönetmelik m.29/1–2)",
        "yurt dışındaki merkeze, şubeye, acenteye, temsilciye, ticari vekile ve benzeri bağlı birime de hiçbir şekilde verilemez (Yönetmelik m.29/3).", // grup içi raporlama
        "sona erdirilen iş ilişkisinin şüpheli işlem olup olmadığı ayrıca değerlendirilir (Yönetmelik m.22/3).",
        "Uyum görevlisi atanan yükümlüde uyum görevlisine yapılan dâhili bildirimler de gizlilik kapsamındadır (Yönetmelik m.29/2).",
      ],
    },
    [MUHAFAZA]: {
      var: [
        "Hesapla ilgili kimlik tespiti belgesinde sekiz yıl, hesabın kapatıldığı tarihte başlar (tr://yonetmelik/200713012/m46).",
        "6493 sayılı Kanunda yer alan hususlarla ilgili belge ve kayıtları en az on yıl yurt içinde saklar (odeme.kayit.yurt_ici_saklama)", // sekiz yıl, on yılı kısaltmaz
        "banka, aldığı yazıları ve faaliyetleriyle ilgili belgeleri on yıl saklar (5411 sayılı Kanun m.42);", // kural bankaya da döner; yazılmazsa banka sekiz yılda silerdi
        "istenen usul, şekil ve sürede gecikmeksizin",
        "bilgi işlem sisteminin tamamını denetimin amacına uygun olarak denetim elemanlarına açar ve verilerin güvenliğini sağlar (Yönetmelik m.31/3)",
        "en az yedi gün süre verilir",
      ],
    },
    // --- KVKK
    "kvkk.yurt_disi_aktarim.genel_sistem": {
      var: [
        "Aktarım, kişisel verinin yurt dışındaki veri sorumlusuna ya da veri işleyene iletilmesi veya başka bir yolla erişilebilir kılınmasıdır: Türkiye'deki sunucuda duran veriyi yurt dışındaki " +
          "hizmet sağlayıcının erişimine açmak da aktarımdır (m.9/11; tr://yonetmelik/40863/m4).",
        "Aktarımı yapan veri işleyen, veri sorumlusunun talimatlarına da uymak zorundadır (Yönetmelik m.5).",
      ],
    },
    "kvkk.yurt_disi_aktarim.arizi_aktarim": {
      var: [
        // sınır kayıt sayısı değil: kayıtların bir bölümünü bütün kategorileriyle aktarmak da yasaktır (m.16/3-a)
        "beden bütünlüğünün korunması için zorunlu olması; (f) kamuya veya meşru menfaati bulunan kişilere açık bir sicilden, sicile erişim şartları sağlanarak ve meşru menfaati olan kişinin talebiyle aktarım " +
          "yapılması (verilerin ya da veri kategorilerinin tamamı aktarılamaz: tr://yonetmelik/40863/m16).",
        "Arızi aktarım düzenli olmayan, tek veya birkaç sefer gerçekleşen, süreklilik arz etmeyen ve olağan faaliyet akışı içinde bulunmayan aktarımdır (m.9/11; Yönetmelik m.16/1). Ürünün olağan " +
          "işleyişindeki aktarım (ör. kullanıcı verisini yurt dışındaki sunucuda tutmak) arızi değildir; açık rıza bunu değiştirmez.",
      ],
      yok: ["Kanunda tanımlı değildir", "Sözcük anlamıyla"],
    },
    "kvkk.yurt_disi_aktarim.standart_sozlesme": {
      var: ["Metin hiçbir değişiklik yapılmadan kullanılır; tarafların ya da imzaya yetkili temsilcilerinin imzalaması zorunludur (tr://yonetmelik/40863/m14)."],
    },
    "kvkk.yurt_disi_aktarim.standart_sozlesme_bildirimi": {
      var: [
        "Bildirimi sözleşmede belirlenen taraf, belirlenmemişse veri aktaran yapar; taraflar ya da sözleşmedeki bilgiler değişirse veya sözleşme sona ererse aynı usulle yeniden bildirilir (tr://yonetmelik/40863/m14).",
        "Bildirimle yükümlü veri işleyen, talimat beklemeden bildirir (Yönetmelik m.7/3).", // genel_sistem'deki «talimatlara uyar» cümlesiyle birlikte okuyan ajan beş iş gününü talimat beklerken kaçırmasın
      ],
    },
    "kvkk.riza.acik_riza_nitelikleri": { var: ["Aydınlatma ile açık rızanın alınması ayrı ayrı yapılır, tek onayda birleştirilmez (tr://teblig/24454/m5)."] },
    "kvkk.aydinlatma.zorunlu_unsurlar": {
      var: [
        "(ç) kişisel veri toplamanın yöntemi (otomatik olup olmadığı) ve hukuki sebebi (5 ve 6 ncı maddelerdeki şartlardan hangisi olduğu: tr://teblig/24454/m5);",
        "Amaç değişirse yeni amaç için işlemeden önce ayrıca aydınlatma yapılır. Veri ilgili kişiden alınmamışsa aydınlatma, elde edilmesinden itibaren makul sürede; veri iletişimde kullanılacaksa ilk " +
          "iletişimde; aktarılacaksa en geç ilk aktarımda yapılır (Tebliğ m.5/1-b, 6/1).",
      ],
    },
    "kvkk.ilgili_kisi.haklar": {
      var: ["Silme talebinde işleme şartlarının tamamı kalkmışsa, veri sorumlusu durumu veriyi aktardığı üçüncü kişiye bildirir ve gereğini yaptırır (tr://yonetmelik/24038/m12)."],
    },
    "kvkk.ilgili_kisi.basvuru_sonuclandirma": {
      var: [
        "yazılı olarak ya da KEP, güvenli elektronik imza, mobil imza, önceden bildirdiği ve sistemde kayıtlı e-posta adresi veya başvuru için geliştirilmiş bir yazılımla iletir; başvuru tarihi, " +
          "talebin tebliğ edildiği ya da ulaştığı tarihtir (tr://teblig/24455/m5).",
        "Cevapta veri sorumlusunun ya da temsilcisinin bilgileri, başvuranın kimlik ve iletişim bilgileri, talep konusu ve veri sorumlusunun açıklamaları bulunur (Tebliğ m.6/4).",
      ],
    },
    "kvkk.imha.sebeplerin_ortadan_kalkmasi": {
      var: [
        "Silme, verinin ilgili kullanıcılar (teknik depolama, koruma ve yedekleme sorumluları dışında veriyi işleyenler) için hiçbir şekilde erişilemez ve yeniden kullanılamaz kılınmasıdır (tr://yonetmelik/24038/m8).",
        "saklama ve imha politikası hazırlamış olanda ilk periyodik imhada (aralığı en çok altı ay), politika hazırlamakla, yani VERBİS'e kayıtla yükümlü olmayanda üç ay içinde yapılır; işlemler kaydedilir, kayıtlar en az " +
          "üç yıl saklanır (Kanun m.7/3; Yönetmelik m.5, 7/3, 11).",
      ],
    },
    "kvkk.imha.periyodik_imha": {
      baslik: "politika hazırlama yükümlülüğü olmayan veri sorumlusu için üç ay", // politikasını yükümlü olduğu hâlde hazırlamamış proje üç aylık düzene girmez
      var: ["(tr://yonetmelik/24038/m11)", "kayıtlar, diğer hukuki yükümlülükler hariç, en az üç yıl saklanır (Yönetmelik m.7/3)."],
    },
    "kvkk.imha.saklama_ve_imha_politikasi": {
      var: [
        "politika en az şunları içerir: amaç, kayıt ortamları, terim tanımları, saklama ve imha sebepleri, güvenli saklama ve imha tedbirleri, görevlilerin unvan, birim ve görevleri, süre tablosu, " +
          "periyodik imha süresi, güncellemeler (tr://yonetmelik/24038/m6); uygulanan imha yöntemleri de politikada ve prosedürde açıklanır (Yönetmelik m.7/4).",
      ],
    },
    "kvkk.verbis.sicile_kayit": {
      var: [
        "Sonradan kayıt yükümlüsü olan, yükümlülüğün doğmasından itibaren otuz gün içinde kaydolur (tr://yonetmelik/24276/m8).",
        "Türkiye'de yerleşik olmayan veri sorumlusu, işlemeye başlamadan önce temsilcisi aracılığıyla kaydolur (Yönetmelik m.5).",
      ],
    },
    "kvkk.verbis.bildirim_icerigi_ve_degisiklik": {
      var: ["değişiklikler derhâl, en geç değişiklik tarihinden itibaren yedi gün içinde VERBİS üzerinden Başkanlığa bildirilir (m.16/4; tr://yonetmelik/24276/m13)."],
    },

    // --- ticari ileti
    "ticari_ileti.sistem.onay_ve_ret_sistemi": {
      var: [
        "Bu sistemin uygulamadaki adı İleti Yönetim Sistemidir (İYS). İleti gönderen İYS'ye kaydolur ve İYS'de onayı olmayana ileti göndermez (tr://yonetmelik/20914/m5); " +
          "özel okulun öğrenci ve velisine iletisi gibi Yönetmelik m.2/2'de sayılanlara Yönetmelik uygulanmaz, Kanunda ise böyle bir ayrık yoktur.",
        "İYS dışında alınan onay üç iş günü içinde İYS'ye kaydedilir, hizmet sağlayıcıya gelen ret de üç iş günü içinde İYS'ye bildirilir (Yönetmelik m.7/11, 9/6).",
        "Onay gerektirmeyen iletide İYS denetimi yapılmaz; tacir ve esnafın adresi ise önce İYS'ye kaydedilir, ret durumu oradan denetlenir (Yönetmelik m.6/5–6).",
        "Başkası adına gönderen aracı, gönderenin kaydını ve alıcının onayını önce İYS'den denetler; aracının bu görevi e-postada uygulanmaz (Yönetmelik m.11/6–7, 17/A).",
      ],
      yok: ["ikincil kaynak"],
    },
    "ticari_ileti.onay.onceden_onay": {
      var: [
        "Onay kutusu önceden seçili olamaz, onay mal ya da hizmetin ön şartı yapılamaz, ileti göndererek onay istenemez; Bakanlığın ileti yönetim sistemi " +
          "(İYS) dışında alınan onayda ad ve soyad da bulunur; elektronik alınmışsa 24 saat içinde, ret yoluyla birlikte alıcıya bildirilir (tr://yonetmelik/20914/m7).", // İYS üzerinden alınan onayda ikisi de aranmaz (m.7/1, 7/3)
        "gönderilebilir, ama adresleri önce İYS'ye kaydedilir ve ret durumu oradan denetlenir (Yönetmelik m.6/6).",
        "Sipariş, teslimat, tahsilat ve üyelik bildirimlerinde de onay aranmaz; tanıtım içeremezler (Yönetmelik m.6/2).",
      ],
      ozet: { 1: ["gönderilebilir; adresleri önce İYS'ye kaydedilir, ret durumu denetlenir (Yönetmelik m.6/6)."] },
    },
    "ticari_ileti.ret.ret_hakki_ve_durdurma": {
      var: [
        "üç iş günü içinde alıcıya ticari elektronik ileti göndermeyi durdurur ve reddi İleti Yönetim Sistemine (İYS) bildirir; mevzuatın zorunlu kıldığı bildirimler sürer; " +
          "ret yolu her iletide ve iletinin gönderildiği kanalda (SMS'te SMS) sunulur (tr://yonetmelik/20914/m9 ve m.10).",
      ],
    },
    "ticari_ileti.icerik.onaya_uygunluk_ve_bilgiler": {
      var: [
        "Tacir ticaret unvanını ve MERSİS numarasını, esnaf adını, soyadını ve T.C. ya da vergi kimlik numarasını verir (SMS'te tacir için MERSİS numarası, aramada unvan ya da ad ve soyad yeter);",
        'niteliği anlaşılmayan iletiye "tanıtım" gibi bir ibare konur: e-postada konu satırına, SMS\'te ve aramada başa (tr://yonetmelik/20914/m8).',
      ],
    },

    // --- e-ticaret ve internet
    "e_ticaret.abonelik.fesih_ve_iade": {
      var: [
        "belirsiz süreli veya süresi bir yıl ya da daha uzun olan belirli süreli abonelik sözleşmesini", // tam bir yıllık plan da serbestçe feshedilir
        "(tam bir yıllık sözleşmede dayanak Yönetmeliktir: tr://yonetmelik/20480/m22);",
        "koşulları değiştirirse ya da hizmetten yararlanmaya engel olabilecek geçerli bir sebep varsa (Yönetmelik m.22/2) tüketici sözleşmeyi feshedebilir.",
        "aboneliğe son verme isteğini bildirimin ulaşmasından itibaren en geç yedi gün içinde yerine getirir (Abonelik Sözleşmeleri Yönetmeliği m.24/1;",
        "süreli yayında süre daha uzundur: m.24/2) ve feshi tüketiciye yazılı olarak ya da kalıcı veri saklayıcısıyla bildirir (Yönetmelik m.25/1); abonelik bu sürede sona erdirilmezse, sürenin bitiminden itibaren",
      ],
      yok: ["bir yıldan daha uzun", "ikincil kaynağa göre"],
    },
    "e_ticaret.siparis.siparis_esaslari": {
      var: [
        "(2) alıcının siparişini aldığını gecikmeksizin hem sitede ya da uygulamada hem de e-posta, SMS ya da telefon gibi bir araçla teyit eder (tr://yonetmelik/39927/m9);",
        // 39927 m.2/2 (6563 m.1/3) bu kuruluşları ETHS ya da ETAHS saymaz: Yönetmeliğin ekleri onlara yüklenmez; Kanundaki ödev «hizmet sağlayıcı» sıfatıyla sürer
        "Pazar yeri işleten de bunlara uyar (Yönetmelik m.8–9). Yönetmelik m.2/2'de sayılanlara (ör. yalnız yetkilendirildiği işi yapan banka, ödeme kuruluşu) Yönetmelik değil, Kanun uygulanır.",
      ],
    },
    "e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet": {
      var: [
        "yayımdan kaldırarak hukuka aykırı hususu gerekçesiyle hizmet sağlayıcıya (tr://yonetmelik/39927/m10) ve ilgili kamu kurum ve kuruluşlarına bildirir (m.9/2).",
        "Yönetmelik kaldırmayı, haberdar olunmasından ya da şikâyetin ulaşmasından itibaren en geç 48 saatle, yeniden yayımı haklı itirazın ulaşmasından itibaren en geç 24 saatle sınırlar (Yönetmelik m.10/2, 12/3, 14/1); " +
          "bilgisi ya da belgesi eksik başvuru işleme alınmaz, eksiklik başvurana bildirilir (Yönetmelik m.12/2, 13/2).",
      ],
      yok: ["Not (yönetmelik"],
    },
    "e_ticaret.hizmet_saglayici.sozlesme_oncesi_bilgi": {
      var: [
        '(a) alıcıların kolayca ulaşabileceği şekilde ve güncel olarak tanıtıcı bilgilerini (ana sayfadaki "iletişim" başlığında; ör. MERSİS numarası, KEP adresi, telefon: tr://yonetmelik/39927/m5);',
        '(b)–(ç) ve uyuşmazlık yolları ana sayfadaki "işlem rehberi" başlığındadır; pazar yeri işleten de bunlara uyar (Yönetmelik m.6–7). ' +
          "Yönetmelik m.2/2'de sayılanlara (ör. yalnız yetkilendirildiği işi yapan banka, ödeme kuruluşu) Yönetmelik değil, Kanun uygulanır.",
      ],
    },
    "e_ticaret.kayit.bilgi_belge_saklama": {
      var: ["Ticari ileti onayının kaydı, on yıl dolsa da, onay sürdükçe ve bitiminden sonra üç yıl saklanır (tr://yonetmelik/20914/m13)."],
    },
    "internet.yer_saglayici.trafik_bilgisi_saklama": {
      var: ["Kayıtların bütünlük değeri (hash) zaman damgasıyla saklanır (tr://yonetmelik/11746/m7 saklama süresi için altı ay der; Kanundaki en az bir yıl geçerlidir)."], // yönetmelik Kanunun gerisinde kaldı: adrese giden ajan altı ayı uygulamasın
    },
    "internet.erisim_saglayici.yukumlulukler": {
      var: ["(b)'deki süre Yönetmelikte bir yıldır; kayıtların bütünlük değeri (hash) zaman damgasıyla saklanır (tr://yonetmelik/11679/m15)."],
    },

    // --- ödeme ve bankacılık
    "odeme.izin.odeme_hizmeti_tcmb_izni": {
      var: [
        "İş yeriyle anlaşıp ödeme aracıyla ödenen tutarı ona aktarmak ise TCMB izni isteyen \"ödeme aracının kabulü\" olabilir (tr://yonetmelik/39080/m3). Öteki ödeme hizmetlerinde", // yalnız BDDK'ya yönelen proje TCMB iznini atlamasın
        `bu iki istisnada ${YONETMELIK_ESIGI} her yıl ocakta Bankaya rapor verilir (Yönetmelik m.82).`,
      ],
      ozet: {
        1: [
          "Teknik hizmet sağlayanların m.12/2-ğ'de sayılan hizmetleri (ör. provizyon desteği, veri işleme/saklama/güvenlik, altyapı tedariki ve bakımı), işlemin hiçbir anında transfer edilen fonun sahibi değillerse, ödeme hizmeti sayılmaz.",
          "Ödeme emri başlatma ve hesap bilgisi hizmeti fon tutulmasa da ödeme hizmetidir (m.12/1-f, g).", // «fon tutmuyorum» diyen açık bankacılık projesi kendini ayrık sanmasın: izinsiz faaliyet suçtur (m.28)
          "Başka sağlayıcıların hesabını ya da kartını tanımlatıp ödeme yaptıran dijital cüzdanı ise kural olarak ödeme hizmeti sağlayıcısı sunar (Yönetmelik m.4/A).",
        ],
        2: ["Sözleşmeyle eklenen her iş yerinde geçerli olacak biçimde tasarlanan araç sınırlı ağ sayılmaz (Yönetmelik m.4/14)."],
      },
    },
    "odeme.izin.elektronik_para_ihraci_izni": {
      var: [
        'Kanun bu istisnayı "sadece" sözüyle sınırlar; hizmet ağında geçen araç yalnız belirli bir mağazada ya da mağaza ağında kullanılabilmelidir; ' +
          "sözleşmeyle eklenen her iş yerinde geçerli olacak biçimde tasarlanan ya da kartlı sistem kuruluşlarıyla uyumlu araç istisnaya girmez (tr://yonetmelik/39080/m5).",
        "Lisanslı kuruluş adına ödeme hizmeti sunan proje, onun Türkiye Ödeme ve Elektronik Para Kuruluşları Birliği listesine kayıtlı temsilcisi olmalıdır; işi yalnız elektronik para dağıtmak ve fona çevirmek olan ayrıktır (Yönetmelik m.18).",
      ],
      ozet: { 0: ["ya da anlaşmayla belirli bir hizmet ağında kullanılabilen ön ödemeli araçlar"] }, // 6493 m.18/5: «yapılan bir anlaşma sonucunda»
    },
    "odeme.kayit.yurt_ici_saklama": {
      var: [
        "Bankanın Tebliği bu kuruluşların birincil ve ikincil sistemleri ile veri yedekleme merkezlerini, ödeme işlemi için dış hizmet verenin sistem ve yedeklerini de yurt içinde tutmayı zorunlu kılar (tr://teblig/39081/m21). " +
          "Göndereni ya da alıcısı yurt dışında olan ödemede TCMB izinli yabancı iş ortağının sistemi, bütün işlemler kuruluşun sisteminden geçer ve denetim izini kuruluş tutarsa yurt dışında olabilir (tr://yonetmelik/39080/m19).", // Tebliğ m.21/1'in sakladığı ayrık
        // m.16/7: yurt içi koşulu her veri için, özel ya da topluluk bulutu sınırı üç veri türü için; son cümlesi: ücret tablosu taşıyan test ortamı yasak sanılmasın
        "Bulut yurt içinde kurulu olur; müşteri verisi, kişisel veri ya da rekabete duyarlı veri (ücret, komisyon, faiz gibi) için yalnız kuruluşa ayrılmış özel bulut ya da Tebliğ m.16/7'deki koşullarla " +
          "topluluk bulutu olabilir; müşteri verisi içermeyen test ve geliştirme ortamı, güvenlik tedbirleri alınırsa, bu sınırların dışındadır.",
        "yurt dışı taraflı işlemde yalnız gereken veri, yurt içindeki kaydı kalmak üzere, müşterinin talep ya da talimatıyla yurt dışına verilebilir (Tebliğ m.21/4; 6698 m.9 saklıdır).",
        "Kanun, sürenin hangi andan başladığını yazmaz. On yıl dolsa da kimlik tespiti belgeleri hesap kapandıktan, hesap yoksa son işlemden sonra sekiz yıl (tr://yonetmelik/200713012/m46), temsilci belgeleri temsilcilik bittikten sonra en az on yıl " +
          "(39080 m.18) saklanır. Kanundaki saklama yükümlülüğüne (m.23/1) uymamak m.31/1'e göre", // öbür iki süre yönetmeliktendir: suç yalnız m.23/1 yükümlülüğüne bağlıdır
      ],
    },
    "bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi": {
      var: [
        "bankaların birincil ve ikincil sistemleri ile yedeklerini, bu kapsamdaki bir faaliyet için alınan dış hizmet ya da bulutta sağlayıcının sistem ve yedeklerini de yurt içinde tutmayı zorunlu kılar (Yönetmelik m.25);",
        "bu sistemler için bulut tek bankaya ayrılmış özel bulut olur, topluluk bulutu Kurul iznine bağlıdır (Yönetmelik m.29/11).",
        "İş süreci yürütmeyen, hassas ya da sır olabilecek veri işlemeyen, iletmeyen ve saklamayan sistem bunun dışında kalabilir (Yönetmelik m.25/3).",
      ],
    },
    "bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari": {
      var: [
        'Hizmet veren kural olarak sermaye şirketi olur ("Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik", tr://yonetmelik/15481/m6); işi, aynı nitelikleri taşıyan alt yükleniciye ancak bankanın ' +
          "izniyle, onun için de risk ve yeterlilik raporu hazırlanınca devreder (Yönetmelik m.5/5). Yönetmelik, m.1/2'de sayılan hizmetlere (ör. avukatlık, danışmanlık, eğitim, bankanın teknik ekipmanının bakımı) uygulanmaz.",
        "Yönetmelik m.4 şunları da kapatır: kredi talebini değerlendirme, kredi teklifi ve kararı, kredi riskini izleme (istihbarat toplama hariç), mevduat ya da katılım fonu kabulü ve pazarlaması, kiralık kasa, emanet ve saklama.",
        "Bilgi sistemi, karar gücü ve sorumluluk bankada kalırsa destek hizmeti olarak alınabilir (Yönetmelik m.4/8).",
        "Kurul, bilgi sistemlerinde dış hizmeti ve bulutu ayrıca düzenlemiştir (tr://yonetmelik/34360/m29).",
      ],
    },
    "bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi": {
      var: [
        "Kişinin banka müşterisi olduğunu gösteren her bilgi de sırdır; önceden var olan ad ya da telefon da bunu gösterecek biçimde işlenince sır olur",
        "Rıza, talep ya da talimat hizmetin ön şartı yapılamaz; talep ve talimat yazılı ya da kanıtlanabilir kalıcı veri saklayıcısıyla alınır, elektronik bankacılıkta görüntülenebilir, süreklisi aynı yolla " +
          "iptal edilebilir; fon transferi gibi, başka banka ya da ödeme sistemiyle bilgi paylaşılmadan tamamlanamayan işlemde müşterinin emri bu paylaşım için talimat yerine geçer (Yönetmelik m.6/3–4, 6/6).",
        "Sağlık ve cinsel hayata ilişkin veriler bu istisnalarla paylaşılamaz (Yönetmelik m.6/2).",
      ],
      ozet: {
        0: ["iç denetim çalışmaları (müşterinin kimliği, ortak müşteri değilse kural olarak, iç denetimde ise her zaman gizlenir: Yönetmelik m.6);"],
        // Dört ayrığın dördü de yazılıdır: biri eksik kalırsa ajan, banka avukatına belge vermek için borçlunun talimatını arar (m.6/5 son cümle)
        1: [
          "Birincil sistem dışındaki destek ya da hizmet alımında müşterinin talep ya da talimatı da gerekir; değerleme, derecelendirme ve bağımsız denetim ayrıktır. " +
            "Bankanın taraf olduğu uyuşmazlıkta, uyuşmazlığın taraflarına ait ve ispat için zorunlu bilgiyi vekiline vermesi de ayrıktır (Yönetmelik m.5/7, 6/5).",
        ],
      },
    },
  };

  test.each(Object.entries(HUKUM))("hukum_yonetmelikle_ortusur: %s", (kimlik, b) => {
    const r = KURAL.get(kimlik)!;
    if (b.baslik !== undefined) expect(r.baslik).toContain(b.baslik);
    for (const soz of b.var ?? []) expect(r.yukumluluk).toContain(soz);
    for (const soz of b.yok ?? []) expect(r.yukumluluk).not.toContain(soz);
    for (const [no, sozler] of Object.entries(b.ozet ?? {})) for (const soz of sozler) expect(r.istisnalar?.[Number(no)]?.ozet, `istisna ${no}`).toContain(soz);
  });
});
