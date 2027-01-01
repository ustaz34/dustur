// `uyum_kontrol` ve `sema_tara` araçları (uyum katmanı Task 4) — düz Node, sahte bekçi, ağ yok.
//
// Motor (`uyumDegerlendir`) ve tarayıcı (`semaTara`) kendi test dosyalarında sınanır (test/uyum/); burada ARAÇ katmanı sınanır: girdi doğrulaması, zarfa uyum
// (zod + JSON Şema), işaretçi hattı (bekçi yolu, kapalı kaynak), profil birleştirme, günlük gizliliği ve araç sözleşmesi. Bekçi, saat, KV ve R2 sahtedir
// (`FederasyonBaglami` dikişleri; `araclar.test.ts` ile aynı desen). Bu dosyadaki kurallar sentetiktir (`[TEST]` başlıklı; her testin kendi kataloğu); gömülü gerçek katalog (62 kural; R2 M-11: eski
// başlık "henüz kural yok" diyordu) yalnız "gömülü katalog" ve gerçek-katalog bölümlerinde kullanılır; sözlükler (sütun/paket) gömülü gerçek sözlüklerdir.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import type { BekciDurumu, CagriIstegi, Saat } from "../../src/bekci";
import { araclariKaydet } from "../../src/araclar";
import { ResmiVeriGirdisi } from "../../src/araclar/resmi-veri";
import type { Env } from "../../src/env";
import { AB_HUKUKU } from "../../src/resmi-veri/kaynaklar";
import type { FederasyonBaglami, FederasyonManifestleri } from "../../src/federasyon";
import {
  adayKarsilastir,
  genelNot,
  ISARETCI_AD_AZAMI,
  KAPSAM_DEGERI_ALANLARI,
  YALNIZ_TRUE_KAPSAM_ALANLARI,
  ISARETCI_KONU_AZAMI,
  ISARETCI_KUNYE_AZAMI,
  KATKI_BAYT_AZAMI,
  KATKI_KAYNAGI_AZAMI,
  PAKET_ADEDI_AZAMI,
  PAKET_AD_AZAMI,
  ProfilGirdisi,
  SEMA_AD_AZAMI,
  SEMA_ISARETI_CIKTI_AZAMI,
  SEMA_LISTE_SUTUN_AZAMI,
  SEMA_METNI_AZAMI_KARAKTER,
  SEMA_TABLO_AZAMI,
  SESSIZLIK_NOTU,
  SEMA_TARA_TANIMI,
  UYUM_KONTROL_TANIMI,
  ABONELIK_NOTU,
  SAKLAMA_YANIT_BAYT_HEDEFI,
  YANIT_BAYT_HEDEFI,
  gomuluUyumKaynagi,
  incelemeNotu,
  tabanSec,
  terfiEt,
  SemaTaraGirdisi,
  semaTaraAraci,
  semaTaraZarfi,
  uyumAraclariniKaydet,
  uyumKontrol,
  uyumKontrolZarfi,
  type UyumKaynagi,
} from "../../src/araclar/uyum";
import { BUYUK_ENUM_ESIGI } from "../../src/araclar/ortak";
import { manifestler as gercekManifestler } from "../../src/manifestler";
import { istanbulZamani, type CagriSonucu, type MevzuatKunye, type Sonuc, type UyumSonucu as UyumSonucuTipi } from "../../src/tipler";
import { ayristir, uret } from "../../src/tr-uri";
import type { AramaIpucu } from "../../src/uyum/ipuclari";
import {
  AKTARIM_DAYANAKLARI,
  INTERNET_HIZMET_ROLLERI,
  ISLEME_SARTLARI,
  Kural,
  Katalog,
  KURAL_ALANLARI,
  ProjeProfili,
  PROFIL_ACIKLAMALARI,
  PROFIL_ALANLARI,
  SEKTOR_ACIKLAMASI,
  SEKTORLER,
  TICARI_ILETI_KANALLARI,
  ULKE_KODLARI,
  type Tetik,
} from "../../src/uyum/tipler";
import { uyumDegerlendir } from "../../src/uyum/motor";
import { bilinenDeger, tetikAlanlari } from "../../src/uyum/tetik";
import { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { ARAC_ONEKI } from "../../src/araclar/ortak";

// --- sahte altyapı ------------------------------------------------------------------------------------------------------------

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const GATEWAY = join(KOK, "gateway");
const zarfSemasi = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "zarf.schema.json"), "utf-8")) as { $id: string };
const isci = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "isci.schema.json"), "utf-8")) as { $id: string };
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema(zarfSemasi);
ajv.addSchema(isci);
const zarfDogrula = ajv.compile({ $ref: zarfSemasi.$id });

type Json = any;
type Yanitlayici = (istek: CagriIstegi, kova: string) => CagriSonucu | Promise<CagriSonucu>;

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 19, 9, 0, 0); // 2026-12-19 12:00 İstanbul
  simdi(): number {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      iptal?.addEventListener("abort", () => coz(), { once: true });
    });
  }
}

class SahteBekci {
  cagrilar: { kova: string; istek: CagriIstegi }[] = [];
  yanitlar = new Map<string, Yanitlayici>();
  /** Şemaya uymayan istek gövdeleri (her testten sonra boş olmalı). */
  govdeHatalari: string[] = [];

  yanit(kaynak: string, islem: string, y: Yanitlayici | CagriSonucu): this {
    this.yanitlar.set(`${kaynak}/${islem}`, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kova, istek });
      const dogrula = ajv.compile({ $ref: `${isci.$id}#/islemler/${istek.kaynak}/${istek.islem}` });
      if (!dogrula(JSON.parse(JSON.stringify(istek.govde)))) this.govdeHatalari.push(`${istek.kaynak}/${istek.islem} ${JSON.stringify(istek.govde)} ${JSON.stringify(dogrula.errors)}`);
      await new Promise<void>((coz) => setTimeout(coz, 1));
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`);
      return y === undefined ? arama([]) : y(istek, kova);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
  });
  kaynaga(kaynak: string, islem?: string): CagriIstegi[] {
    return this.cagrilar.map((c) => c.istek).filter((i) => i.kaynak === kaynak && (islem === undefined || i.islem === islem));
  }
}

class SahteKV {
  depo = new Map<string, { deger: string; metadata: unknown }>();
  async get(anahtar: string): Promise<string | null> {
    return this.depo.get(anahtar)?.deger ?? null;
  }
  async getWithMetadata(anahtar: string): Promise<{ value: string | null; metadata: unknown }> {
    const k = this.depo.get(anahtar);
    return { value: k?.deger ?? null, metadata: k?.metadata ?? null };
  }
  async put(anahtar: string, deger: string, secenek?: { metadata?: unknown }): Promise<void> {
    this.depo.set(anahtar, { deger, metadata: secenek?.metadata ?? null });
  }
}

class SahteR2 {
  yazilanlar = new Map<string, Uint8Array>();
  async head(anahtar: string): Promise<object | null> {
    return this.yazilanlar.has(anahtar) ? {} : null;
  }
  async put(anahtar: string, bayt: Uint8Array): Promise<object> {
    this.yazilanlar.set(anahtar, bayt);
    return {};
  }
}

type Duzen = { ctx: FederasyonBaglami; bekci: SahteBekci; saat: SahteSaat };

function manifestler(degistir?: (m: { kaynaklar: Record<string, Record<string, unknown>> }) => void): FederasyonManifestleri {
  const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, Record<string, unknown>> };
  degistir?.(kopya);
  return kopya as unknown as FederasyonManifestleri;
}

let acikDuzenler: Duzen[] = [];
function yeniDuzen(m: FederasyonManifestleri = manifestler()): Duzen {
  const bekci = new SahteBekci();
  const saat = new SahteSaat();
  const arkaPlan: Promise<unknown>[] = [];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: new SahteKV() as unknown as KVNamespace, HAM: new SahteR2() as unknown as R2Bucket },
    manifestler: m,
    bekci: bekci.ucu,
    saat,
    arkaPlan: (soz) => void arkaPlan.push(soz),
  };
  const d = { ctx, bekci, saat };
  acikDuzenler.push(d);
  return d;
}

// --- veri üreticileri ---------------------------------------------------------------------------------------------------------

const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;
const arama = (ogeler: Sonuc[], toplam: number = ogeler.length): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar: [] } });

function bedestenMevzuat(id: string, no: string, ad: string): MevzuatKunye {
  return {
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${id}`,
    mevzuat_no: no,
    ad,
    tur: "Kanun",
    tertip: null,
    rg_tarihi: "2016-04-07",
    rg_sayisi: "29677",
    gerekce_id: null,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${id}`,
    tr_uri: `tr://kanun/${no}`,
    ...AYRILMIS,
  };
}


const BUGUN_TARIHI = "2026-12-10"; // sahte saatten (2026-12-19) 9 gün önce: bayat değil

/** Kanun dayanakları varsayılan olarak `tertip: "5"` taşır (bağlantı yalnız tertipten/açık bağlantıdan kurulur; numaradan tahmin edilmez). */
const dayanak = (tr_uri = "tr://kanun/6698/m9/f4", dogrulama_tarihi: string | null = BUGUN_TARIHI) => ({
  tr_uri,
  ...(tr_uri.startsWith("tr://kanun/") ? { tertip: "5" } : {}),
  alinti: "TEST ALINTISI",
  metin_sha256: "b".repeat(64),
  dogrulama_tarihi,
  dogrulama_kaynagi: "arsiv_tohum" as const,
});

/** Şemaya uygun test kuralı (`Kural.parse` ile doğrulanır, yani fikstürün kendisi geçerlidir). */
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

const AKTARIM = kural({
  kimlik: "kvkk.t.aktarim_bildirimi",
  tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] },
  parametreler: [{ ad: "bildirim_suresi", deger: 5, birim: "is_gunu", olcum_baslangici: "sozlesme_imza_tarihi" }],
  dayanaklar: [dayanak("tr://kanun/6698/m9/f4"), dayanak("tr://kurul/kvkk/2024-1")],
});
const YURT_ICI = kural({ kimlik: "kamu.t.veri_yurt_ici", alan: "kamu", tetik: { kamu_kurumu_musterisi: true }, veri_yeri_etkisi: "yurt_ici_zorunlu" });
const SERBEST = kural({ kimlik: "e_ticaret.t.veri_serbest", alan: "e_ticaret", tetik: { alan: "sektor", icinde: ["e_ticaret", "saas"] }, veri_yeri_etkisi: "serbest" });
const KOSULLU_VERI = kural({ kimlik: "kvkk.t.veri_kosullu", tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] }, veri_yeri_etkisi: "kosullu" });
const LISANS = kural({ kimlik: "odeme.t.lisans", alan: "odeme", tetik: { odeme_alma: true }, lisans_gerektirir: true });
const OZEL_NITELIKLI = kural({ kimlik: "kvkk.t.ozel_nitelikli", tetik: { ozel_nitelikli_veri: true } });
const BAYAT = kural({ kimlik: "e_ticaret.t.bayat", alan: "e_ticaret", tetik: { elektronik_ticaret: true }, dayanaklar: [dayanak("tr://kanun/6502/m48", "2026-01-01")] });

const katalog = (...kurallar: Kural[]): Katalog => ({ katalog_surumu: "0123456789ab", kurallar });

const gercek = gomuluUyumKaynagi();
const IPUCLARI: AramaIpucu[] = [
  { konu: "log_tutma", ifade: "internet ortamında yapılan yayınların düzenlenmesi" },
  { konu: "ticari_ileti", ifade: "elektronik ticaretin düzenlenmesi" },
  { konu: "odeme_alma", ifade: "ödeme hizmetleri" },
  { konu: "cocuk_kullanici", ifade: "çocuk" },
];
const kaynak = (kurallar: Kural[] = [], ipuclari: readonly AramaIpucu[] = IPUCLARI): UyumKaynagi => ({ katalog: katalog(...kurallar), siniflandirma: gercek.siniflandirma, ipuclari });

// --- yanıt okuyucular ---------------------------------------------------------------------------------------------------------

function zarfOku(sonuc: CallToolResult): Zarf {
  expect(sonuc.isError ?? false, JSON.stringify(sonuc.content)).toBe(false);
  expect(sonuc.content[0]).toMatchObject({ type: "text" });
  const zarf = JSON.parse((sonuc.content[0] as { text: string }).text) as Zarf;
  expect(sonuc.structuredContent).toEqual(zarf);
  const s = Zarf.safeParse(zarf);
  expect(s.success, s.success ? "" : JSON.stringify(s.error.issues)).toBe(true);
  expect(zarfDogrula(zarf), JSON.stringify(zarfDogrula.errors)).toBe(true);
  return zarf;
}

function hataMetni(sonuc: CallToolResult): string {
  expect(sonuc.isError, JSON.stringify(sonuc.content)).toBe(true);
  expect(sonuc.structuredContent).toBeUndefined();
  return (sonuc.content[0] as { text: string }).text;
}

/** Yanıtın tek `uyum` sonucu. */
function uyumSonucu(z: Zarf): UyumSonucuTipi {
  expect(z.sonuclar).toHaveLength(1);
  const s = z.sonuclar[0]!;
  expect(s.tip).toBe("uyum");
  return s as UyumSonucuTipi;
}

const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

/** `uyum_kontrol`/`sema_tara` zarfı (araç sarmalayıcısı değil): kendi kaynağımızla. */
const kontrol = async (d: Duzen, girdi: unknown, k: UyumKaynagi = kaynak()): Promise<Zarf> => {
  const z = await uyumKontrolZarfi(d.ctx, girdi, k);
  expect(zarfDogrula(JSON.parse(JSON.stringify(z))), JSON.stringify(zarfDogrula.errors)).toBe(true);
  return z;
};
const tara = async (d: Duzen, girdi: unknown, k: UyumKaynagi = kaynak()): Promise<Zarf> => {
  const z = await semaTaraZarfi(d.ctx, girdi, k);
  expect(zarfDogrula(JSON.parse(JSON.stringify(z))), JSON.stringify(zarfDogrula.errors)).toBe(true);
  return z;
};

// --- günlük ve ağ gözcüleri -----------------------------------------------------------------------------------------------------

let gunlukGozculeri: MockInstance[] = [];
let fetchGozcusu: MockInstance;
const gunlukMetni = (): string =>
  gunlukGozculeri
    .flatMap((g) => g.mock.calls)
    .map((c) => c.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "))
    .join("\n");

beforeEach(() => {
  acikDuzenler = [];
  gunlukGozculeri = (["log", "error", "warn", "info", "debug"] as const).map((ad) => vi.spyOn(console, ad).mockImplementation(() => undefined));
  fetchGozcusu = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("test ağa çıkamaz");
  });
});
afterEach(() => {
  for (const d of acikDuzenler) expect(d.bekci.govdeHatalari).toEqual([]);
  vi.restoreAllMocks();
});

// ========================================================================================
// uyum_kontrol: girdi
// ========================================================================================

describe("uyum_kontrol: girdi doğrulaması", () => {
  test("gecersiz_profil_isError", async () => {
    const d = yeniDuzen();
    const vakalar: Array<[string, unknown, string]> = [
      ["bilinmeyen profil alanı", { profil: { bilinmeyen_alan: 1 } }, "bilinmeyen_alan"],
      ["yanlış tür", { profil: { kisisel_veri: "gizli-deger-1" } }, "profil.kisisel_veri"],
      ["geçersiz ülke kodu", { profil: { sunucu_ulkeleri: ["ZZ"] } }, "profil.sunucu_ulkeleri"],
      ["negatif sayı", { profil: { calisan_sayisi: -1 } }, "profil.calisan_sayisi"],
      ["geçersiz sektör", { profil: { sektor: "gizli-sektor-2" } }, "profil.sektor"],
      ["profil yok", {}, "profil"],
      ["üst düzey bilinmeyen alan", { profil: {}, ekstra: 1 }, "ekstra"],
      ["tekrarlı alanlar", { profil: {}, alanlar: ["kvkk", "kvkk"] }, "alanlar"],
      ["boş alanlar", { profil: {}, alanlar: [] }, "alanlar"],
      ["bilinmeyen soru", { profil: {}, sorular: ["gizli-soru-3"] }, "sorular"],
      ["çok uzun ülke listesi", { profil: { kullanici_ulkeleri: Array<string>(250).fill("TR") } }, "profil.kullanici_ulkeleri"],
    ];
    for (const [ad, girdi, alan] of vakalar) {
      const metin = hataMetni(await uyumKontrol(girdi, d.ctx));
      expect(metin, ad).toMatch(/^Geçersiz girdi: /);
      expect(metin, ad).toContain(alan);
      expect(metin, ad).not.toMatch(/gizli-/); // girilen değer yansıtılmaz
    }
    for (const girdi of [undefined, null, "profil", [], 5]) expect(hataMetni(await uyumKontrol(girdi, d.ctx)), String(girdi)).toMatch(/^Geçersiz girdi: /);
    expect(d.bekci.cagrilar).toEqual([]); // geçersiz girdi bekçiye gitmez
    expect(fetchGozcusu).not.toHaveBeenCalled();
  });

  test("gecersiz_ulke_kodu_adlandirilir: hata geçersiz kodu söyler (UK için GB ipucu); en çok 5 ad, uzun/özel karakterli değer adlandırılmaz", async () => {
    const d = yeniDuzen();
    // tek geçersiz kod: sunucu tarafı hatası kodu adıyla söyler (ne olduğunu aramadan anlaşılır)
    let metin = hataMetni(await uyumKontrol({ profil: { sunucu_ulkeleri: ["ZZ"] } }, d.ctx));
    expect(metin).toContain("profil.sunucu_ulkeleri: geçersiz ülke kodu: ZZ (ISO 3166-1 alpha-2 resmî listesinde yok)");
    expect(metin).not.toContain("GB"); // ipucu yalnız UK için
    // UK özel ipucu; geçerli kodlar (TR, DE) adlandırılmaz; sıra girdi sırası; kod tek kez
    metin = hataMetni(await uyumKontrol({ profil: { kullanici_ulkeleri: ["TR", "UK", "DE", "ZZ", "UK"] } }, d.ctx));
    expect(metin).toContain("profil.kullanici_ulkeleri: geçersiz ülke kodu: UK, ZZ (ISO 3166-1 alpha-2 resmî listesinde yok; Birleşik Krallık için UK değil GB)");
    expect(metin).not.toMatch(/geçersiz ülke kodu:[^\n]*\bTR\b/);
    // çok sayıda: en çok 5 ad, kalanı "(+N daha)"
    metin = hataMetni(await uyumKontrol({ profil: { sunucu_ulkeleri: ["AA", "DD", "FF", "QQ", "XX", "YY", "ZZ"] } }, d.ctx));
    expect(metin).toContain("geçersiz ülke kodu: AA, DD, FF, QQ, XX (+2 daha)");
    expect(metin).not.toMatch(/YY|ZZ/);
    // aynı hatada iki dizi: ayrı satırlar
    metin = hataMetni(await uyumKontrol({ profil: { sunucu_ulkeleri: ["ZZ"], kullanici_ulkeleri: ["QQ"] } }, d.ctx));
    expect(metin).toContain("profil.sunucu_ulkeleri: geçersiz ülke kodu: ZZ");
    expect(metin).toContain("profil.kullanici_ulkeleri: geçersiz ülke kodu: QQ");
    // adlandırılamayan değerler (uzun, özel karakterli, dizge olmayan) YANSITILMAZ
    metin = hataMetni(await uyumKontrol({ profil: { sunucu_ulkeleri: ["<gizli-script>", "gizli-ulke-kodu-cok-uzun", 42, "ZZ"] } }, d.ctx));
    expect(metin).toContain("geçersiz ülke kodu: (adlandırılamadı: ülke kodu 2 harfli olmalı), ZZ");
    expect(metin).not.toMatch(/gizli|script|42/);
    // sema_tara'da da aynı (profil.* altında)
    metin = hataMetni(await semaTaraAraci({ sema: "CREATE TABLE t (a int)", profil: { kullanici_ulkeleri: ["UK"] } }, d.ctx));
    expect(metin).toContain("profil.kullanici_ulkeleri: geçersiz ülke kodu: UK");
    expect(metin).toContain("Birleşik Krallık için UK değil GB");
    // yayımlanan alan açıklaması da hata iletisinin geçersiz kodu söylediğini bildirir
    for (const soz of ["hata iletisi geçersiz kodu söyler", "UK değil GB"]) expect(ProfilGirdisi.shape.kullanici_ulkeleri.description).toContain(soz);
    expect(ProfilGirdisi.shape.sunucu_ulkeleri.description).toBe("Biçim kullanici_ulkeleri ile aynı.");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("ProfilGirdisi_ProjeProfili_ile_ayni_kuraldir_dizi_boyu_disinda", () => {
    const gecerli: unknown[] = [
      {},
      { sektor: "saas", kisisel_veri: true, calisan_sayisi: 10, yillik_bilanco_tl: 0 },
      { sektor: "bilinmiyor", kisisel_veri: "bilinmiyor", kullanici_ulkeleri: "bilinmiyor", ticari_ileti: "bilinmiyor", calisan_sayisi: "bilinmiyor" },
      { kullanici_ulkeleri: ["TR", "DE"], sunucu_ulkeleri: [], ticari_ileti: ["sms", "eposta", "arama"], aktarim_dayanagi: "standart_sozlesme" },
      { kullanici_ulkeleri: [...ULKE_KODLARI] }, // 249 FARKLI kod: tekrarsız dizinin üst sınırı
    ];
    const gecersiz: unknown[] = [
      { bilinmeyen: 1 },
      { kisisel_veri: "evet" },
      { kullanici_ulkeleri: ["ZZ"] },
      { kullanici_ulkeleri: "TR" },
      { ticari_ileti: ["faks"] },
      { calisan_sayisi: -5 },
      { calisan_sayisi: 2.5 }, // tam sayı olmalı (R2 I-6)
      { kullanici_ulkeleri: ["TR", "TR"] }, // tekrar reddedilir (R2 M-7)
      { ticari_ileti: ["sms", "sms"] },
      { sektor: "diger2" },
      { aktarim_dayanagi: "bilinmeyen_dayanak" },
      null,
      [],
    ];
    for (const g of [...gecerli, ...gecersiz]) {
      expect(ProfilGirdisi.safeParse(g).success, JSON.stringify(g)?.slice(0, 80)).toBe(ProjeProfili.safeParse(g).success);
    }
    for (const g of gecerli) expect(ProfilGirdisi.safeParse(g).success).toBe(true);
    // dizi boyu (girdi sınırı): tekrarsız dizi en çok 249 ülke kodu taşıyabildiğinden 250 öğe ikisinde de reddedilir (tekrar); boy sınırı ProfilGirdisi'nde ayrıca durur (savunma derinliği)
    const uzun = { kullanici_ulkeleri: [...ULKE_KODLARI, "TR"] };
    expect(ProjeProfili.safeParse(uzun).success).toBe(false);
    expect(ProfilGirdisi.safeParse(uzun).success).toBe(false);
    // alan kümesi ProjeProfili ile aynı
    expect(Object.keys(ProfilGirdisi.shape).sort()).toEqual([...PROFIL_ALANLARI].sort());
  });
});

// ========================================================================================
// uyum_kontrol: yanıt
// ========================================================================================

describe("uyum_kontrol: yanıt", () => {
  test("yanit_zarfa_uyar", async () => {
    const d = yeniDuzen();
    const profil = { kisisel_veri: true, yurt_disi_aktarim: true, kamu_kurumu_musterisi: false, odeme_alma: false };
    const z = await kontrol(d, { profil }, kaynak([AKTARIM, YURT_ICI, LISANS]));
    // zod + JSON Şema: `kontrol` ajv'yi, `zarfOku` ikisini de koşturur (araç sonucu yolu; gömülü katalog)
    const arac = zarfOku(await uyumKontrol({ profil }, d.ctx));
    expect(arac.sonuclar).toHaveLength(1);
    expect(Zarf.safeParse(JSON.parse(JSON.stringify(z))).success).toBe(true);

    expect(z.durum).toBe("sonuc_var");
    expect(z.kaynak).toBe("uyum");
    expect(z.toplam).toBe(1);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "uyum", durum: "tamam", sebep: null, toplam: 1 }]);
    expect(z.sorgu).toEqual({}); // profil sorguda yinelenmez (R2 M-10): tek kopya sonuclar[0].profil
    expect(z.uyari).toContain("hukuki_gorus_degildir");
    expect(z.agent_action_hint).toBe("proceed_with_caveat"); // auto_proceed hiçbir uyum yanıtında yok
    const s = uyumSonucu(z);
    expect(notlar(z)).toContain(genelNot(s.yukumlulukler.map((r) => r.durum)));
    expect(s.katalog_surumu).toBe("0123456789ab");
    expect(s.katalog_kapsami).toEqual({ donebilir_kural: 3, degerlendirilen_kural: 3, veri_yeri_degerlendirilen_kural: null });
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual(["kvkk.t.aktarim_bildirimi"]);
    expect(s.kosullu).toEqual([]);
    expect(s.veri_yeri).toBeNull();
    expect(s.sema_isaretleri).toBeNull();
    expect(s.sema_taranan).toBeNull();
    expect(s.profil_katkisi).toBeNull();
    expect(s.profil).toEqual(profil);

    // dayanaklar: tr_uri + alıntı + resmi_link (kurulabiliyorsa mevzuat.gov.tr; kurulamıyorsa null ve not)
    const dayanaklar = s.yukumlulukler[0]!.dayanaklar;
    expect(dayanaklar.map((x) => x.tr_uri)).toEqual(["tr://kanun/6698/m9/f4", "tr://kurul/kvkk/2024-1"]);
    expect(dayanaklar[0]!.resmi_link).toBe("https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5");
    expect(dayanaklar[1]!.resmi_link).toBeNull();
    expect(notlar(z)).toMatch(/resmi_link: 1 dayanak için/);
    // parametreler makinece okunur
    expect(s.yukumlulukler[0]!.parametreler).toEqual([{ ad: "bildirim_suresi", deger: 5, birim: "is_gunu", olcum_baslangici: "sozlesme_imza_tarihi" }]);
  });

  test("motor_yolu_agsiz", async () => {
    const d = yeniDuzen();
    // profilin her dolu alanı bir kuralın tetiğinde: kapsam_disi boş, işaretçi aranmaz
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true } }, kaynak([AKTARIM]));
    expect(uyumSonucu(z).kapsam_disi).toEqual([]);
    expect(uyumSonucu(z).isaretciler).toEqual([]);
    expect(d.bekci.cagrilar).toHaveLength(0);
    expect(fetchGozcusu).toHaveBeenCalledTimes(0);
    // araç yolu da aynı: gömülü katalog (boş profil → kapsam dışı yok → ağ yok)
    zarfOku(await uyumKontrol({ profil: {} }, d.ctx));
    expect(d.bekci.cagrilar).toHaveLength(0);
    expect(fetchGozcusu).toHaveBeenCalledTimes(0);
  });

  test("katalog_kapsami_yok: boş katalog açıkça söyler, boş liste 'yükümlülük yok' değildir", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kisisel_veri: true } }, kaynak([]));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler).toEqual([]);
    expect(s.katalog_kapsami).toEqual({ donebilir_kural: 0, degerlendirilen_kural: 0, veri_yeri_degerlendirilen_kural: null });
    expect(z.uyari).toContain("katalog_kapsami_yok");
    expect(notlar(z)).toMatch(/döndürülebilir kural yok; 0 kural değerlendirildi/);
    expect(notlar(z)).toContain('Boş yanıt "yükümlülük yok" ya da "uygundur" demek DEĞİLDİR.');
    expect(Object.keys(uyumSonucu(z)).some((a) => /uygun|compliant/i.test(a))).toBe(false); // olumlu bir uygunluk alanı yok
    expect(z.agent_action_hint).not.toBe("auto_proceed");

    // süzgeç hiçbir kuralı seçmedi: ayrı ve açık mesaj (katalogda kural var)
    const suzulmus = await kontrol(d, { profil: { kisisel_veri: true }, alanlar: ["odeme"] }, kaynak([AKTARIM]));
    expect(suzulmus.uyari).toContain("katalog_kapsami_yok");
    expect(uyumSonucu(suzulmus).katalog_kapsami).toEqual({ donebilir_kural: 1, degerlendirilen_kural: 0, veri_yeri_degerlendirilen_kural: null });
    expect(notlar(suzulmus)).toMatch(/alanlar süzgeci hiçbir kuralı seçmedi; yükümlülük listesi için 0 kural değerlendirildi \(katalogda 1 döndürülebilir kural var\)/);

    // kural varsa uyarı yok ve kaç kuralın değerlendirildiği söylenir
    const normal = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true } }, kaynak([AKTARIM, LISANS]));
    expect(normal.uyari).not.toContain("katalog_kapsami_yok");
    expect(notlar(normal)).toMatch(/katalog kapsamı: 2 kural değerlendirildi/);

    // taslak kural döndürülebilir değildir
    const taslak = await kontrol(d, { profil: {} }, kaynak([kural({ kimlik: "kvkk.t.taslak", tetik: { kisisel_veri: true }, durum: "taslak", dayanaklar: [{ ...dayanak(), metin_sha256: null, dogrulama_tarihi: null, dogrulama_kaynagi: null }] })]));
    expect(uyumSonucu(taslak).katalog_kapsami).toEqual({ donebilir_kural: 0, degerlendirilen_kural: 0, veri_yeri_degerlendirilen_kural: null });
    expect(taslak.uyari).toContain("katalog_kapsami_yok");
  });

  test("gomulu_katalog_gecerli_ve_sozlukleri_dolu", () => {
    expect(Katalog.safeParse(gercek.katalog).success).toBe(true);
    expect(gercek.siniflandirma.sutunlar.length).toBeGreaterThan(10);
    expect(gercek.siniflandirma.paketler.length).toBeGreaterThan(10);
    expect(gercek.ipuclari.length).toBeGreaterThan(5);
    expect(gomuluUyumKaynagi()).toBe(gercek); // bir kez kurulur, bellekte tutulur
  });

  test("veri_yeri_belirlenemedi_cozulmedi_diye_soylenir_ve_asla_temiz_degildir", async () => {
    const d = yeniDuzen();
    // tetiği bilinmeyen alana (yurt_disi_aktarim) bağlı veri yeri kuralı bekliyor
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" }, sorular: ["veri_nerede_durabilir"] }, kaynak([KOSULLU_VERI]));
    const s = uyumSonucu(z);
    expect(s.veri_yeri?.deger).toBe("belirlenemedi");
    expect(s.veri_yeri?.aciklama).toMatch(/^çözülmedi \(belirlenemedi\)/);
    expect(s.veri_yeri?.aciklama).toMatch(/GELMEZ/);
    expect(s.veri_yeri?.aciklama).not.toMatch(/^serbest/);
    expect(z.uyari).toContain("veri_yeri_cozulmedi");
    expect(notlar(z)).toMatch(/veri_yeri: çözülmedi \(belirlenemedi\)/);
    expect(s.kosullu.map((r) => r.kimlik)).toEqual(["kvkk.t.veri_kosullu"]);
    expect(s.kosullu[0]!.netlestiren_alanlar).toEqual(["yurt_disi_aktarim"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat"); // "çözülmedi" ile temiz ipucu (auto_proceed) çıkmaz
    expect(notlar(z)).toContain("Bu 'serbest' ya da 'sorun yok' anlamına GELMEZ"); // "sorun yok" yalnız olumsuzlama olarak geçer
    expect(s.veri_yeri?.deger).not.toBe("serbest");

    // katalogda kapsayan kural yok: yine çözülmedi
    const bos = await kontrol(d, { profil: { sektor: "oyun" }, sorular: ["veri_nerede_durabilir"] }, kaynak([]));
    expect(uyumSonucu(bos).veri_yeri?.deger).toBe("belirlenemedi");
    expect(bos.uyari).toEqual(expect.arrayContaining(["veri_yeri_cozulmedi", "katalog_kapsami_yok"]));
  });

  test("veri_yeri_serbest_ve_yurt_ici_zorunlu_aciklamalari", async () => {
    const d = yeniDuzen();
    const serbest = await kontrol(d, { profil: { sektor: "e_ticaret" }, sorular: ["veri_nerede_durabilir"] }, kaynak([SERBEST]));
    expect(uyumSonucu(serbest).veri_yeri?.deger).toBe("serbest");
    expect(uyumSonucu(serbest).veri_yeri?.aciklama).toMatch(/hukuki görüş değildir/);
    expect(serbest.uyari).not.toContain("veri_yeri_cozulmedi");

    const yurtIci = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, sorular: ["veri_nerede_durabilir"] }, kaynak([YURT_ICI]));
    expect(uyumSonucu(yurtIci).veri_yeri?.deger).toBe("yurt_ici_zorunlu");
    expect(yurtIci.agent_action_hint).toBe("require_human_review");
  });

  test("veri_yeri_filtre_disi: alanlar süzgeci dışındaki bekleyen veri yeri kuralı açıkça söylenir", async () => {
    const d = yeniDuzen();
    const z = await kontrol(
      d,
      { profil: { sektor: "e_ticaret", kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" }, alanlar: ["e_ticaret"], sorular: ["veri_nerede_durabilir"] },
      kaynak([SERBEST, KOSULLU_VERI]),
    );
    const s = uyumSonucu(z);
    // süzgeçteki kural yükümlülükte; süzgeç dışındaki (kvkk) kural yükümlülükte/koşullu listede YOK ama veri yerini etkiliyor
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual(["e_ticaret.t.veri_serbest"]);
    expect(s.kosullu).toEqual([]);
    expect(s.veri_yeri?.deger).toBe("belirlenemedi"); // veri_yeri süzgeçten bağımsız hesaplanır
    expect(s.veri_yeri?.gerekce).toContain("kvkk.t.veri_kosullu");
    expect(s.veri_yeri_filtre_disi).toEqual([{ kimlik: "kvkk.t.veri_kosullu", neden: "tetik_bilinmiyor", netlestiren_alanlar: ["yurt_disi_aktarim"] }]);
    expect(z.uyari).toEqual(expect.arrayContaining(["veri_yeri_filtre_disi:kvkk.t.veri_kosullu", "veri_yeri_cozulmedi"]));
    expect(notlar(z)).toMatch(/veri_yeri_filtre_disi: alanlar süzgecinin dışındaki kvkk\.t\.veri_kosullu/);

    // süzgeç yoksa ya da kural süzgeçteyse alan boş
    const suzgecsiz = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" }, sorular: ["veri_nerede_durabilir"] }, kaynak([KOSULLU_VERI]));
    expect(uyumSonucu(suzgecsiz).veri_yeri_filtre_disi).toEqual([]);
    expect(suzgecsiz.uyari.some((u) => u.startsWith("veri_yeri_filtre_disi:"))).toBe(false);
  });

  test("veri_yeri_filtre_disi: süzgeç dışında hem bekleyen hem bayat kural iki kayıt verir; süzgeç İÇİNDEKİ bekleyen kural filtre dışı sayılmaz", async () => {
    const d = yeniDuzen();
    const bayatBekleyen = kural({
      kimlik: "kvkk.t.veri_bayat_bekleyen",
      tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] },
      veri_yeri_etkisi: "kosullu",
      dayanaklar: [dayanak("tr://kanun/6698/m9", "2026-01-01")],
    });
    const profil = { sektor: "e_ticaret", kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" };
    const dis = await kontrol(d, { profil, alanlar: ["e_ticaret"], sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([SERBEST, bayatBekleyen]));
    expect(uyumSonucu(dis).veri_yeri_filtre_disi).toEqual([
      { kimlik: "kvkk.t.veri_bayat_bekleyen", neden: "tetik_bilinmiyor", netlestiren_alanlar: ["yurt_disi_aktarim"] },
      { kimlik: "kvkk.t.veri_bayat_bekleyen", neden: "bayat", netlestiren_alanlar: [] },
    ]);
    expect(dis.uyari).toContain("veri_yeri_filtre_disi:kvkk.t.veri_bayat_bekleyen"); // uyarı tekildir (iki neden `veri_yeri_filtre_disi[]`da)

    // aynı kural süzgeç İÇİNDE: kosullu[]'da görünür, filtre dışı sayılmaz (uyarı ve kayıt yok)
    const ic = await kontrol(d, { profil, alanlar: ["kvkk"], sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([SERBEST, bayatBekleyen]));
    expect(uyumSonucu(ic).kosullu.map((r) => r.kimlik)).toEqual(["kvkk.t.veri_bayat_bekleyen"]);
    expect(uyumSonucu(ic).veri_yeri_filtre_disi).toEqual([]);
    expect(ic.uyari.some((u) => u.startsWith("veri_yeri_filtre_disi:"))).toBe(false);
  });

  test("veri_yeri_filtre_disi: süzgeç dışındaki bayat kural", async () => {
    const d = yeniDuzen();
    const bayatYurtIci = kural({ kimlik: "kamu.t.bayat_yurt_ici", alan: "kamu", tetik: { kamu_kurumu_musterisi: true }, veri_yeri_etkisi: "yurt_ici_zorunlu", dayanaklar: [dayanak("tr://kanun/6698/m9", "2026-01-01")] });
    const z = await kontrol(d, { profil: { sektor: "e_ticaret", kamu_kurumu_musterisi: true }, alanlar: ["e_ticaret"], sorular: ["veri_nerede_durabilir"] }, kaynak([SERBEST, bayatYurtIci]));
    const s = uyumSonucu(z);
    expect(s.veri_yeri?.deger).toBe("yurt_ici_zorunlu");
    expect(s.veri_yeri_filtre_disi).toEqual([{ kimlik: "kamu.t.bayat_yurt_ici", neden: "bayat", netlestiren_alanlar: [] }]);
    expect(z.uyari).toContain("veri_yeri_filtre_disi:kamu.t.bayat_yurt_ici");
  });

  test("bayat_kural_ve_ajan_ipucu: lisans ve yurt içi zorunlu → insan incelemesi", async () => {
    const d = yeniDuzen();
    const bayat = await kontrol(d, { profil: { elektronik_ticaret: true } }, kaynak([BAYAT]));
    expect(bayat.uyari).toContain("bayat_kural:e_ticaret.t.bayat");
    expect(uyumSonucu(bayat).yukumlulukler[0]!.bayat).toBe(true);
    expect(bayat.agent_action_hint).toBe("proceed_with_caveat");

    const lisans = await kontrol(d, { profil: { odeme_alma: true } }, kaynak([LISANS]));
    expect(uyumSonucu(lisans).yukumlulukler[0]!.lisans_gerektirir).toBe(true);
    expect(lisans.agent_action_hint).toBe("require_human_review");

    const normal = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true } }, kaynak([AKTARIM]));
    expect(normal.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("kosullu: bilinmeyen alana bağlı kural sessizce atlanmaz", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" } }, kaynak([AKTARIM]));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler).toEqual([]);
    expect(s.kosullu.map((r) => r.kimlik)).toEqual(["kvkk.t.aktarim_bildirimi"]);
    expect(s.kosullu[0]!.netlestiren_alanlar).toEqual(["yurt_disi_aktarim"]);
    expect(s.kosullu[0]!.dayanaklar[0]!.resmi_link).toContain("MevzuatNo=6698");
    expect(notlar(z)).toMatch(/1 kural koşullu/);
  });
});

// ========================================================================================
// işaretçiler
// ========================================================================================

describe("uyum_kontrol: işaretçiler (mevzuat_ara, doğrulanmamış)", () => {
  test("isaretci_kaynak_kapali: kaynak kapalıyken yükümlülükler döner, uyarı eklenir", async () => {
    const d = yeniDuzen(
      manifestler((m) => {
        m.kaynaklar["bedesten"]!["durum"] = "olculecek";
        m.kaynaklar["mevzuat_gov"]!["durum"] = "olculecek";
      }),
    );
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true, log_tutma: true }, isaretci: true }, kaynak([AKTARIM]));
    const s = uyumSonucu(z);
    expect(z.durum).toBe("sonuc_var");
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual(["kvkk.t.aktarim_bildirimi"]); // yükümlülükler etkilenmedi
    expect(s.kapsam_disi).toEqual(["log_tutma"]);
    expect(s.isaretciler).toEqual([]);
    expect(z.uyari).toContain("isaretci_aranamadi");
    expect(notlar(z)).toMatch(/isaretci: log_tutma: arama yapılamadı/);
    expect(notlar(z)).toMatch(/yükümlülükler etkilenmedi/);
    expect(d.bekci.cagrilar).toHaveLength(0); // kapalı kaynağa gidilmez
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("isaretci_bekci_hatasi: kaynak erişilemezse yanıt düşmez", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", { tamam: false, sebep: "zaman_asimi" }).yanit("mevzuat_gov", "ara", { tamam: false, sebep: "baglanti_kesildi" });
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true, log_tutma: true }, isaretci: true }, kaynak([AKTARIM]));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler).toHaveLength(1);
    expect(s.isaretciler).toEqual([]);
    expect(z.uyari).toContain("isaretci_aranamadi");
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "uyum", durum: "tamam", sebep: null, toplam: 1 }]); // işaretçi kaynak durumunu bozmaz
  });

  test("isaretci_kismi_kesinti: Bedesten 403, yedek mevzuat.gov.tr çalışır → künyeler döner, isaretci_aranamadi ve eksik sonuç notu", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", { tamam: false, sebep: "http_403" }).yanit("mevzuat_gov", "ara", arama([bedestenMevzuat("1", "5651", "İnternet Ortamında Yapılan Yayınların Düzenlenmesi Hakkında Kanun")]));
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true, log_tutma: true }, isaretci: true }, kaynak([AKTARIM]));
    const s = uyumSonucu(z);
    expect(z.durum).toBe("sonuc_var");
    expect(s.isaretciler).toHaveLength(1); // çalışan kaynağın künyesi korunur
    expect(s.isaretciler[0]).toMatchObject({ mevzuat_no: "5651", dogrulanmamis: true, konu: "log_tutma" });
    expect(z.uyari).toContain("isaretci_aranamadi"); // eksik sonuç uyarısız kalmaz
    expect(notlar(z)).toMatch(/isaretci: log_tutma: kaynakların bir kısmı erişilemedi \(bedesten: http_403\); sonuç eksik olabilir/);
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual(["kvkk.t.aktarim_bildirimi"]); // yükümlülükler etkilenmedi
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "uyum", durum: "tamam", sebep: null, toplam: 1 }]);
  });

  test("isaretci_basarili: dogrulanmamis=true, konu etiketli, yükümlülük değil", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("1", "5651", "İnternet Ortamında Yapılan Yayınların Düzenlenmesi Hakkında Kanun")]));
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true, log_tutma: true }, isaretci: true }, kaynak([AKTARIM]));
    const s = uyumSonucu(z);
    expect(s.kapsam_disi).toEqual(["log_tutma"]);
    expect(s.isaretciler).toHaveLength(1);
    expect(s.isaretciler[0]).toMatchObject({ tip: "mevzuat", mevzuat_no: "5651", dogrulanmamis: true, konu: "log_tutma" });
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual(["kvkk.t.aktarim_bildirimi"]); // işaretçi yükümlülüklere girmez
    expect(z.uyari).not.toContain("isaretci_aranamadi");
    expect(notlar(z)).toContain("isaretciler yalnız arama ipucudur");
    // bekçiye yalnız tablodaki ifade gider (profil değerleri değil), boyut 3
    const govde = d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde as Json;
    expect(govde).toMatchObject({ ad: "internet ortamında yapılan yayınların düzenlenmesi", boyut: ISARETCI_KUNYE_AZAMI });
    expect(JSON.stringify(d.bekci.cagrilar)).not.toMatch(/kisisel_veri|yurt_disi_aktarim/);
  });

  test("isaretci_siniri: en çok 3 farklı arama x 3 künye; seçim ilgi sırasıyla (alfabetik değil)", async () => {
    const d = yeniDuzen();
    const bes = Array.from({ length: 5 }, (_, i) => bedestenMevzuat(String(i), String(7000 + i), `Kanun ${i}`));
    d.bekci.yanit("bedesten", "mevzuat_ara", arama(bes));
    // dört konu kayıtlı: odeme_alma, ticari_ileti, cocuk_kullanici, log_tutma; öncelik sırası (ARAMA_ONCELIGI): odeme_alma, ticari_ileti, cocuk_kullanici, log_tutma
    // (alfabetik sıra cocuk_kullanici, log_tutma, odeme_alma olurdu); kisisel_veri'nin ipucu yok
    const profil = { log_tutma: true, ticari_ileti: ["sms"], odeme_alma: true, cocuk_kullanici: true, kisisel_veri: true };
    const z = await kontrol(d, { profil, isaretci: true }, kaynak([]));
    const s = uyumSonucu(z);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")).toHaveLength(ISARETCI_KONU_AZAMI);
    expect(s.isaretciler.length).toBe(ISARETCI_KONU_AZAMI * ISARETCI_KUNYE_AZAMI);
    for (const konu of ["odeme_alma", "ticari_ileti", "cocuk_kullanici"]) expect(s.isaretciler.filter((i) => i.konu === konu), konu).toHaveLength(ISARETCI_KUNYE_AZAMI);
    expect(s.isaretciler.some((i) => i.konu === "log_tutma")).toBe(false);
    expect(notlar(z)).toContain(`en çok ${ISARETCI_KONU_AZAMI} arama yapılır (öncelik: kişisel veri ve yurt dışı aktarım önce); aranmayan konular: log_tutma`);
    expect(notlar(z)).toContain("arama ipucu tanımlı olmayan konular için işaretçi aranmadı: kisisel_veri");
  });

  test("isaretci_ilgi_sirasi: kişisel veri/KVKK ve yurt dışı aktarım önce; false değerli alan arama başlatmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", (istek) => arama([bedestenMevzuat(String((istek.govde as Json).ad.length), "6698", (istek.govde as Json).ad)])); // kaynak gibi: aranan adı taşıyan belge
    // gerçek ipucu tablosu; katalog boş: her dolu alan kapsam dışı
    const z = await kontrol(
      d,
      { profil: { cocuk_kullanici: false, elektronik_ticaret: true, kisisel_veri: true, yurt_disi_aktarim: true, odeme_alma: true, log_tutma: true, ticari_ileti: ["sms"], kamu_kurumu_musterisi: false }, isaretci: true },
      { ...kaynak([]), ipuclari: gercek.ipuclari },
    );
    const s = uyumSonucu(z);
    const aranan = d.bekci.kaynaga("bedesten", "mevzuat_ara").map((i) => (i.govde as Json).ad as string).sort();
    expect(aranan).toEqual(
      [
        "Kişisel Verilerin Korunması Kanunu", // kisisel_veri (KVKK)
        "Kişisel Verilerin Yurt Dışına Aktarılmasına İlişkin Usul ve Esaslar", // yurt_disi_aktarim
        "Ödeme Hizmetleri ve Elektronik Para Kuruluşları", // odeme_alma
      ].sort(),
    );
    expect([...new Set(s.isaretciler.map((i) => i.konu))].sort()).toEqual(["kisisel_veri", "odeme_alma", "yurt_disi_aktarim"]);
    // false değerli alanlar arama başlatmadı ve bu söylendi; kota yüzünden aranmayanlar da
    expect(notlar(z)).toContain("değeri false, bilinmiyor ya da boş olan konular için arama başlatılmadı: cocuk_kullanici, kamu_kurumu_musterisi");
    expect(notlar(z)).toMatch(/aranmayan konular: [a-z_, ]*elektronik_ticaret/);
    expect(s.kapsam_disi).toEqual(expect.arrayContaining(["cocuk_kullanici", "kamu_kurumu_musterisi"])); // yine kapsam dışı (kapsam eksiği saklanmaz)
  });

  test("isaretci_ifade_birlesmesi: aynı ifadeyi paylaşan konular tek aramaya birleşir ve kotayı yemez", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", (istek) => arama([bedestenMevzuat("1", "6698", (istek.govde as Json).ad)])); // kaynak gibi: aranan adı taşıyan belge
    // kisisel_veri + ozel_nitelikli_veri (aynı KVKK ifadesi) + yurt_disi_aktarim + aktarim_dayanagi + sunucu_ulkeleri (aynı aktarım ifadesi) + odeme_alma + log_tutma
    const z = await kontrol(
      d,
      { profil: { kisisel_veri: true, ozel_nitelikli_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "arizi", sunucu_ulkeleri: ["US"], odeme_alma: true, log_tutma: true }, isaretci: true },
      { ...kaynak([]), ipuclari: gercek.ipuclari },
    );
    const s = uyumSonucu(z);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")).toHaveLength(3); // KVKK, aktarım, ödeme; 4 konu birleşti
    expect([...new Set(s.isaretciler.map((i) => i.konu))].sort()).toEqual(["kisisel_veri", "odeme_alma", "yurt_disi_aktarim"]); // temsilci: öncelikli konu
    expect(notlar(z)).toContain("aynı aramayla karşılanan konular: kisisel_veri + ozel_nitelikli_veri; yurt_disi_aktarim + aktarim_dayanagi + sunucu_ulkeleri");
    expect(notlar(z)).toContain("aranmayan konular: log_tutma"); // yalnız gerçekten sığmayan konu
  });

  test("S-M4 yeni ödeme alanları için işaretçi: odeme_hizmeti_sunma + elektronik_para_ihraci tek aramaya birleşir (odeme_alma ifadesi); siber alanlar ayrı arama", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("1", "6493", "Örnek Ödeme Kanunu")]));
    const z = await kontrol(d, { profil: { odeme_hizmeti_sunma: true, elektronik_para_ihraci: true }, isaretci: true }, { ...kaynak([]), ipuclari: gercek.ipuclari });
    const s = uyumSonucu(z);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")).toHaveLength(1);
    expect(s.isaretciler.length).toBeGreaterThan(0);
    expect(new Set(s.isaretciler.map((i) => i.konu))).toEqual(new Set(["odeme_hizmeti_sunma"])); // temsilci: öncelikli konu
    expect(notlar(z)).toContain("aynı aramayla karşılanan konular: odeme_hizmeti_sunma + elektronik_para_ihraci");
    expect(notlar(z)).not.toContain("arama ipucu tanımlı olmayan konular için işaretçi aranmadı");
    const d2 = yeniDuzen();
    d2.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("2", "7545", "Örnek Siber Kanun")]));
    const z2 = await kontrol(d2, { profil: { kritik_altyapi: true, siber_guvenlik_urun_hizmeti_sunma: true }, isaretci: true }, { ...kaynak([]), ipuclari: gercek.ipuclari });
    expect(d2.bekci.kaynaga("bedesten", "mevzuat_ara")).toHaveLength(1); // iki siber konu tek arama
    expect(uyumSonucu(z2).isaretciler.length).toBeGreaterThan(0);
  });

  test("isaretci_false: ağ çağrısı yok, yükümlülükler aynı, söylenir", async () => {
    const profil = { kisisel_veri: true, yurt_disi_aktarim: true, log_tutma: true, odeme_alma: true };
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("1", "5651", "Örnek Kanun")]));
    const acik = await kontrol(d, { profil, isaretci: true }, kaynak([AKTARIM]));
    expect(uyumSonucu(acik).isaretciler.length).toBeGreaterThan(0);
    const aramaSayisi = d.bekci.cagrilar.length;
    expect(aramaSayisi).toBeGreaterThan(0);

    const kapali = await kontrol(d, { profil, isaretci: false }, kaynak([AKTARIM]));
    expect(d.bekci.cagrilar).toHaveLength(aramaSayisi); // yeni çağrı yok
    expect(fetchGozcusu).not.toHaveBeenCalled();
    expect(uyumSonucu(kapali).isaretciler).toEqual([]);
    expect(uyumSonucu(kapali).kapsam_disi).toEqual(["log_tutma", "odeme_alma"]); // kapsam eksiği yine söylenir
    expect(notlar(kapali)).toContain("isaretci=false verildi; işaretçi araması yapılmadı (kapsam dışı konular: log_tutma, odeme_alma)");
    expect(kapali.uyari).not.toContain("isaretci_aranamadi");
    expect(kapali.sorgu).toMatchObject({ isaretci: false });
    expect(uyumSonucu(kapali).yukumlulukler).toEqual(uyumSonucu(acik).yukumlulukler); // işaretçi yükümlülükleri etkilemez
    // araç yolu: isaretci doğrulanır (boolean)
    expect(hataMetni(await uyumKontrol({ profil: {}, isaretci: "hayir" }, d.ctx))).toContain("isaretci");
    // sema_tara da aynı seçeneği taşır
    const d2 = yeniDuzen();
    const sk = await tara(d2, { sema: "CREATE TABLE a (email text)", isaretci: false });
    expect(d2.bekci.cagrilar).toHaveLength(0);
    expect(uyumSonucu(sk).isaretciler).toEqual([]);
    expect(sk.sorgu).toMatchObject({ isaretci: false });
  });

  test("isaretci_ilgisiz_alanlar: yalnız false/bilinmiyor değerli profilde hiç arama yok", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { cocuk_kullanici: false, odeme_alma: false, kisisel_veri: "bilinmiyor", ticari_ileti: [] }, isaretci: true }, { ...kaynak([]), ipuclari: gercek.ipuclari });
    expect(d.bekci.cagrilar).toHaveLength(0);
    expect(uyumSonucu(z).isaretciler).toEqual([]);
    expect(notlar(z)).toContain("değeri false, bilinmiyor ya da boş olan konular için arama başlatılmadı");
  });

  test("isaretci: tabloda kaydı olmayan konu aranmaz ve söylenir; sonuç yoksa 'olmadığı anlamına gelmez'", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { calisan_sayisi: 12 }, isaretci: true }, kaynak([]));
    expect(uyumSonucu(z).kapsam_disi).toEqual(["calisan_sayisi"]);
    expect(d.bekci.cagrilar).toHaveLength(0);
    expect(notlar(z)).toContain("arama ipucu tanımlı olmayan konular için işaretçi aranmadı: calisan_sayisi");

    const d2 = yeniDuzen();
    const z2 = await kontrol(d2, { profil: { log_tutma: true }, isaretci: true }, kaynak([])); // bekçi boş döner
    expect(uyumSonucu(z2).isaretciler).toEqual([]);
    expect(notlar(z2)).toMatch(/log_tutma: sonuç bulunamadı \(bu, ilgili mevzuatın olmadığı anlamına gelmez\)/);
    expect(z2.uyari).not.toContain("isaretci_aranamadi");
  });

  test("isaretci: ayıklanan sorgu tablodaki ifadedir (kullanıcı verisi aramaya girmez)", async () => {
    const d = yeniDuzen();
    await kontrol(d, { profil: { log_tutma: true, calisan_sayisi: 424242, sunucu_ulkeleri: ["IS"] }, isaretci: true }, kaynak([]));
    for (const c of d.bekci.cagrilar) expect(JSON.stringify(c.istek.govde)).not.toMatch(/424242|"IS"/);
  });
});

// ========================================================================================
// yanıt boyutu (I-3) ve veri yeri kaynağı (I-4)
// ========================================================================================

/** Gerçek boyda sentetik kural: ~420 karakter yükümlülük, iki dayanak (298 karakter alıntı), parametre (spec §5.6 hedefi 40–60 kural). */
function buyukKatalog(adet: number, tetik: Tetik, ek: Partial<Kural> = {}): Kural[] {
  return Array.from({ length: adet }, (_, i) => {
    const alan = KURAL_ALANLARI[i % KURAL_ALANLARI.length]!;
    return kural({
      kimlik: `${alan}.t.sentetik_${String(i).padStart(2, "0")}`,
      alan,
      tetik,
      yukumluluk: "Sentetik yükümlülük metni; gerçek boyutu temsil eder. ".repeat(8).slice(0, 420),
      parametreler: [{ ad: "bildirim_suresi", deger: 5, birim: "is_gunu", olcum_baslangici: "sozlesme_imza_tarihi" }],
      dayanaklar: [
        { ...dayanak("tr://kanun/6698/m9/f4"), alinti: "A".repeat(298) },
        { ...dayanak("tr://kanun/6563/m6"), alinti: "B".repeat(298) },
      ],
      ...ek,
    });
  });
}
const baytSayisi = (z: unknown): number => new TextEncoder().encode(JSON.stringify(z)).length;
const jsonBaytTest = baytSayisi;

// Ölçülen (Windows/Node, sentetik 60 kural, tam kayıt ≈ 1,9 KB): sınırsız ≈ 113 KB; bayt bütçesi altında ≈ 23–24 KiB; gerçek KVKK kataloğu için aşağıdaki "gerçek KVKK kataloğu" bloğu.
const OZET_ANAHTARLARI = ["alan", "baslik", "bayat", "celiski_notu_var", "celiski_taramasi", "dayanak_tr_uri", "durum", "istisna_sayisi", "kimlik", "lisans_gerektirir", "madde", "netlestiren_alanlar", "parametre_sayisi", "surum"];
const GRUP_ANAHTARLARI = ["alan", "kimlikler", "netlestiren_alanlar", "sayi"];

const topla = (l: readonly { sayi: number }[]): number => l.reduce((t, g) => t + g.sayi, 0);
/** Yanıttaki yükümlülük kuralı sayısı: tam + özet + alan grupları (`sayi`). */
const yukSayisi = (s: UyumSonucuTipi): number => s.yukumlulukler.length + s.yukumlulukler_ozeti.length + topla(s.yukumlulukler_gruplari);
/** Yanıttaki koşullu kural sayısı: tam + özet + alan grupları (`sayi`). */
const kosSayisi = (s: UyumSonucuTipi): number => s.kosullu.length + s.kosullu_ozeti.length + topla(s.kosullu_gruplari);

/**
 * Yanıt, motorun bulduğu kural kümesiyle tutarlı: hiçbir kural düşmedi (sayılar), adıyla görünenler motorun kuralları, grup `sayi`/`netlestiren_alanlar` tam kayıt/özet dışında kalan
 * (gerekçe olmayan) kurallardan hesaplanır ve kimlik listeleri kırpılmadıysa kümeler eşittir.
 */
function dagilimKontrol(s: UyumSonucuTipi, e: { yukumlulukler: readonly { kimlik: string; alan: string }[]; kosullu: readonly { kimlik: string; alan: string; netlestiren_alanlar: readonly string[] }[] }, ad: string): void {
  expect(yukSayisi(s), `${ad}: yükümlülük sayısı`).toBe(e.yukumlulukler.length);
  expect(kosSayisi(s), `${ad}: koşullu sayısı`).toBe(e.kosullu.length);
  const adli = (tam: readonly { kimlik: string }[], ozet: readonly { kimlik: string }[], gruplar: readonly { kimlikler: readonly string[] }[]): string[] => [
    ...tam.map((r) => r.kimlik),
    ...ozet.map((r) => r.kimlik),
    ...gruplar.flatMap((g) => g.kimlikler),
  ];
  const yukAdli = adli(s.yukumlulukler, s.yukumlulukler_ozeti, s.yukumlulukler_gruplari);
  const kosAdli = adli(s.kosullu, s.kosullu_ozeti, s.kosullu_gruplari);
  const yukMotor = new Set(e.yukumlulukler.map((r) => r.kimlik));
  const kosMotor = new Set(e.kosullu.map((r) => r.kimlik));
  expect(new Set(yukAdli).size, `${ad}: yükümlülük kimlikleri tekrarsız`).toBe(yukAdli.length);
  expect(new Set(kosAdli).size, `${ad}: koşullu kimlikleri tekrarsız`).toBe(kosAdli.length);
  for (const k of yukAdli) expect(yukMotor.has(k), `${ad}: ${k} motorun yükümlülüğü`).toBe(true);
  for (const k of kosAdli) expect(kosMotor.has(k), `${ad}: ${k} motorun koşullu kuralı`).toBe(true);
  // kimlik listeleri kırpılmadıysa kümeler eşit
  if (s.yukumlulukler_gruplari.every((g) => g.kimlikler.length === g.sayi)) expect([...yukAdli].sort(), `${ad}: yükümlülük kimlikleri`).toEqual([...yukMotor].sort());
  if (s.kosullu_gruplari.every((g) => g.kimlikler.length === g.sayi)) expect([...kosAdli].sort(), `${ad}: koşullu kimlikleri`).toEqual([...kosMotor].sort());
  // gruplar: grup, tam kayıt ve özetlerde olmayan kuralların alan bazında toplamı; netlestiren_alanlar o kuralların birleşimi (çok kuralı çözen önce)
  const adiylaGorunen = new Set([...s.kosullu.map((r) => r.kimlik), ...s.kosullu_ozeti.map((r) => r.kimlik)]);
  const gruplanan = e.kosullu.filter((r) => !adiylaGorunen.has(r.kimlik));
  expect(s.kosullu_gruplari.map((g) => g.alan), `${ad}: kosullu_gruplari alan sırası`).toEqual(KURAL_ALANLARI.filter((a) => gruplanan.some((r) => r.alan === a)));
  for (const g of s.kosullu_gruplari) {
    const uyeler = gruplanan.filter((r) => r.alan === g.alan);
    expect(g.sayi, `${ad}: ${g.alan} sayi`).toBe(uyeler.length);
    expect(new Set(g.netlestiren_alanlar), `${ad}: ${g.alan} netlestiren_alanlar`).toEqual(new Set(uyeler.flatMap((r) => r.netlestiren_alanlar)));
    const sayac = (a: string): number => uyeler.filter((r) => r.netlestiren_alanlar.includes(a)).length;
    for (let i = 1; i < g.netlestiren_alanlar.length; i++) expect(sayac(g.netlestiren_alanlar[i - 1]!), `${ad}: ${g.alan} netlestiren sırası`).toBeGreaterThanOrEqual(sayac(g.netlestiren_alanlar[i]!));
    for (const k of g.kimlikler) expect(uyeler.some((r) => r.kimlik === k), `${ad}: ${k} grubunun üyesi`).toBe(true);
    expect(Object.keys(g).sort()).toEqual(GRUP_ANAHTARLARI);
  }
}

describe("yanıt boyutu sınırı (MCP çıktı tavanı, bayt bütçesi)", () => {
  test("60_kuralli_katalog_bos_profil: hepsi koşullu → bütçeye sığan kadarı tam, kalanı ALAN GRUBU (sayı, netlestiren alanlar, kısa kimlik listesi); yanıt hedefin altında ve bütçe boşa harcanmaz", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(60, { kisisel_veri: true });
    const z = await kontrol(d, { profil: {}, isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    const bayt = baytSayisi(z);
    expect(s.yukumlulukler).toEqual([]);
    // kural başına özet yok: bütçe aşılınca koşullu kurallar alan grubudur; tam kayıt sayısı özetlere göre çok daha fazla (grup ≈ 8 kimlik, özet ≈ 300 bayt/kural)
    expect(s.kosullu.length).toBeGreaterThanOrEqual(5);
    expect(s.kosullu_ozeti).toEqual([]);
    expect(s.kosullu.length + topla(s.kosullu_gruplari)).toBe(60);
    // hiçbir kural sessizce düşmedi: tam + grup sayıları = katalog; 60 kuralın 8 alana dağılımı sayilarda
    const tamKimlik = s.kosullu.map((r) => r.kimlik);
    const gruptaKalan = kurallar.filter((r) => !tamKimlik.includes(r.kimlik));
    expect(s.kosullu_gruplari.map((g) => [g.alan, g.sayi])).toEqual(KURAL_ALANLARI.map((a) => [a, gruptaKalan.filter((r) => r.alan === a).length] as [string, number]).filter(([, n]) => n > 0));
    // tüm kurallar aynı özgüllükte: tam kayıtlar kimlik sırasının KESİN ön eki (sığmayan ilk kayıtta durulur, daha küçüğü öne geçmez)
    expect([...tamKimlik].sort()).toEqual(kurallar.map((r) => r.kimlik).sort().slice(0, tamKimlik.length));
    for (const g of s.kosullu_gruplari) {
      expect(Object.keys(g).sort()).toEqual(GRUP_ANAHTARLARI);
      expect(g.netlestiren_alanlar).toEqual(["kisisel_veri"]);
      expect(g.kimlikler).toEqual(gruptaKalan.filter((r) => r.alan === g.alan).map((r) => r.kimlik).slice(0, 12)); // grup içinde girdi sırası, en çok 12 kimlik
    }
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(z.uyari).not.toContain("boyut_kirpildi");
    expect(notlar(z)).toMatch(/yanit_kirpildi: yanıt boyut hedefi \(24 KiB\) nedeniyle kosullu: 60 koşullu kuraldan \d+'i tam, \d+'i alan gruplarında \(kosullu_gruplari: \d grup; grup başına en çok 12 kimlik listelenir, kalanı sayi içindedir\)/);
    expect(notlar(z)).toContain("Hiçbir kural düşmedi");
    // N-M2: "çare" cümlesi doğru söyler: alanlar süzgeci tek alan baskınsa aynı sonucu verir; etkili yollar netlestiren_alanlar ve mevzuat_getir
    expect(notlar(z)).toContain("netlestiren_alanlar doldurulup yeniden sorulursa koşullu liste daralır");
    expect(notlar(z)).toContain("alanlar süzgeci YALNIZ kurallar birden çok alana dağılmışsa");
    expect(notlar(z)).toContain("aynı sonucu verir");
    expect(notlar(z)).toContain("kaynak metin için mevzuat_getir(tr_uri) kullanın. Alan gruplarında tr_uri yoktur;"); // S-M5: çare yalnız özetteki kurallar için
    expect(notlar(z)).toContain("kimlikler: [kimlik, …] (en çok 12; özet ya da grup listesindeki kimlikler) ile yeniden çağırın"); // R2 I-1: ayrıntıya inme yolu kimlikler
    expect(notlar(z)).not.toContain("Tam kayıtlar için uyum_kontrol'ü alanlar süzgeciyle daraltarak çağırın");
    // sınır olmasaydı: tam kayıt başına ≈ 1,9 KB × 60 ≈ 110 KB (bu yanıtın ≥ 4 katı)
    expect(baytSayisi(s.kosullu[0]) * 60).toBeGreaterThan(4 * YANIT_BAYT_HEDEFI);
    expect(bayt).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    // bütçe kullanılır: artan pay en çok bir tam kayıt + pay kadar (marj 512 bayt + not uzaması)
    expect(bayt).toBeGreaterThan(YANIT_BAYT_HEDEFI - baytSayisi(s.kosullu[0]) - 1024);
    // hint motordan: lisans ya da yurt içi zorunlu yok → caveat
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("46_kuralli_katalog_hepsi_tetiklenir: yükümlülükler de bayt bütçesine bağlıdır; özetler tetiklenmiş kuralın kaynağını taşır", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(46, { kisisel_veri: true }); // özet `madde` taşıyınca ≈ 30 bayt büyüdü: 49 kuralda ikinci tam kayda yer kalmıyordu
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler.length).toBeGreaterThanOrEqual(2);
    expect(s.yukumlulukler.length + s.yukumlulukler_ozeti.length).toBe(46);
    expect(s.kosullu).toEqual([]);
    expect([...s.yukumlulukler.map((r) => r.kimlik), ...s.yukumlulukler_ozeti.map((r) => r.kimlik)].sort()).toEqual(kurallar.map((r) => r.kimlik).sort());
    expect(s.yukumlulukler_ozeti.every((o) => o.netlestiren_alanlar.length === 0)).toBe(true); // tetiklenmiş: netleştirilecek alan yok
    expect(s.yukumlulukler_ozeti.every((o) => o.dayanak_tr_uri.length === 2)).toBe(true);
    expect(notlar(z)).toMatch(/yukumlulukler: 46 yükümlülükten \d+'i tam, \d+'i özet \(yukumlulukler_ozeti\)/);
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });

  test("butce_altinda_hicbir_sey_ozetlenmez: 1..55 kuralda yanit_kirpildi yalnız bütçe aşılınca; her yanıt ≤ hedef; tam kayıt sayısı bütçeyle sınırlı", async () => {
    const d = yeniDuzen();
    let kirpilmayanEnBuyuk = 0;
    let ilkKirpilan = 0;
    for (let n = 1; n <= 55; n++) {
      const z = await uyumKontrolZarfi(d.ctx, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(buyukKatalog(n, { kisisel_veri: true })));
      const s = uyumSonucu(z);
      const bayt = baytSayisi(z);
      expect(bayt, `n=${n}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(s.yukumlulukler.length + s.yukumlulukler_ozeti.length, `n=${n}`).toBe(n);
      const kirpildi = z.uyari.includes("yanit_kirpildi");
      expect(kirpildi, `n=${n}`).toBe(s.yukumlulukler_ozeti.length > 0);
      if (kirpildi) ilkKirpilan = ilkKirpilan === 0 ? n : ilkKirpilan;
      else kirpilmayanEnBuyuk = n;
    }
    // kırpma bir kez başlar ve bir daha geri dönmez; bütçe birkaç kayda yeter, 55'e yetmez
    expect(kirpilmayanEnBuyuk).toBeGreaterThanOrEqual(5);
    expect(ilkKirpilan).toBe(kirpilmayanEnBuyuk + 1);
  });

  test("ozetlenen_kurallar_ajan_ipucunu_etkilemez: ipucu motorun tüm kurallarından gelir", async () => {
    const d = yeniDuzen();
    // 40 yükümlülük + kimlik sırasında SON lisans gerektiren kural: uzundur, bütçe dışında kalır, özette
    const normal = buyukKatalog(40, { kisisel_veri: true });
    const lisansli = kural({ kimlik: "ticari_ileti.t.zz_lisans", alan: "ticari_ileti", tetik: { kisisel_veri: true }, lisans_gerektirir: true, yukumluluk: "x".repeat(20_000) });
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([...normal, lisansli]));
    const ozet = uyumSonucu(z).yukumlulukler_ozeti.find((o) => o.kimlik === "ticari_ileti.t.zz_lisans");
    expect(ozet).toMatchObject({ lisans_gerektirir: true, dayanak_tr_uri: ["tr://kanun/6698/m9/f4"] });
    expect(z.agent_action_hint).toBe("require_human_review");
  });

  test("profile_ozgu_kural_oncelikli (R-I1): kimlik sırasında SONDAKİ özgül kurallar tam kayıt alır, genel kurallar özetlenir", async () => {
    const d = yeniDuzen();
    const genel = buyukKatalog(27, { kisisel_veri: true }, { alan: "kvkk" }).map((r, i) => ({ ...r, kimlik: `kvkk.t.a_genel_${String(i).padStart(2, "0")}` }));
    const buyuk = { yukumluluk: "Sentetik yükümlülük metni; gerçek boyutu temsil eder. ".repeat(8).slice(0, 420), dayanaklar: [{ ...dayanak("tr://kanun/6698/m9/f4"), alinti: "A".repeat(298) }, { ...dayanak("tr://kanun/6698/m9/f5"), alinti: "B".repeat(298) }] };
    const ozgul = [
      kural({ kimlik: "kvkk.t.z_standart_sozlesme", tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }, { aktarim_dayanagi: "standart_sozlesme" }] }, ...buyuk }),
      kural({ kimlik: "kvkk.t.z_standart_sozlesme_bildirimi", tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }, { aktarim_dayanagi: "standart_sozlesme" }] }, ...buyuk }),
      kural({ kimlik: "kvkk.t.z_genel_sistem", tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] }, ...buyuk }),
      // `kisisel_veri` her KVKK kuralının kapısıdır, özgüllük sayılmaz: yalnız `kamu_kurumu_musterisi`ne bağlı kural da genel kurallardan özgüldür
      kural({ kimlik: "kvkk.t.z_kamu_musterisi", tetik: { kamu_kurumu_musterisi: true }, ...buyuk }),
    ];
    const profil = { kisisel_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme", kamu_kurumu_musterisi: true } as const;
    const z = await kontrol(d, { profil, isaretci: false }, kaynak([...genel, ...ozgul]));
    const s = uyumSonucu(z);
    const tam = s.yukumlulukler.map((r) => r.kimlik);
    expect(s.yukumlulukler_ozeti.length).toBeGreaterThan(10); // bütçe aşıldı (31 kural; 27 genel; özetler R2 I-1 ile ≈ 65, `madde` ile ≈ 30 bayt büyüdü, bu yüzden 40/36 değil: notlar uzayınca 40 genelde artık hiç tam genel kayıt kalmıyordu)
    // özgül dördü de tam kayıt (kimlik sırası onları sona atardı); genel kurallardan yalnız bütçenin kalanı
    for (const k of ozgul.map((r) => r.kimlik)) expect(tam, k).toContain(k);
    // geri kalan tam kayıtlar genel kuralların kimlik sırasındaki KESİN ön eki
    const tamGenel = tam.filter((k) => k.startsWith("kvkk.t.a_genel_"));
    expect(tamGenel.length).toBeGreaterThanOrEqual(1);
    expect(tamGenel).toEqual(genel.map((r) => r.kimlik).sort().slice(0, tamGenel.length));
    expect(tam).toHaveLength(ozgul.length + tamGenel.length);
    expect(s.yukumlulukler_ozeti.every((o) => o.kimlik.startsWith("kvkk.t.a_genel_"))).toBe(true);
    expect(s.yukumlulukler.length + s.yukumlulukler_ozeti.length).toBe(31);
  });

  test("kesin_yukumluluk_bekleyenden_once: bütçe kısıtlıyken tetiklenmiş kurallar tam, tetiği bilinmeyenler sonra gelir", async () => {
    const d = yeniDuzen();
    const bekleyen = buyukKatalog(40, { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] }, { alan: "kvkk" }).map((r, i) => ({ ...r, kimlik: `kvkk.t.a_bekleyen_${String(i).padStart(2, "0")}` }));
    const kesin = buyukKatalog(3, { kisisel_veri: true }, { alan: "kvkk" }).map((r, i) => ({ ...r, kimlik: `kvkk.t.z_kesin_${i}` }));
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([...bekleyen, ...kesin]));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler).toHaveLength(3);
    expect(s.yukumlulukler_ozeti).toEqual([]);
    expect(s.kosullu.length).toBeGreaterThan(0);
    expect(s.kosullu_gruplari).toHaveLength(1); // hepsi kvkk
    expect(s.kosullu_gruplari[0]).toMatchObject({ alan: "kvkk", netlestiren_alanlar: ["yurt_disi_aktarim"] });
    expect(s.kosullu.length + topla(s.kosullu_gruplari)).toBe(40);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });
});

// ========================================================================================
// ölçekleme: 40–120+ kurallı katalog (düzeltme turu 2): koşullu kurallar alan grubu, kesin yükümlülük öncelikli, hiçbir kural düşmeden ≤ 24 KiB
// ========================================================================================

/** 120 kurallık gerçekçi dağılımlı sentetik katalog: 8 alan, 10 farklı tetik, her 7. kuralda veri yeri etkisi, bir lisans gerektiren kural, gerçek boyda kayıtlar (≈ 1,9 KB). */
function katalog120(): Kural[] {
  const tetikler: Tetik[] = [
    { kisisel_veri: true },
    { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] },
    { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }, { aktarim_dayanagi: "standart_sozlesme" }] },
    { odeme_alma: true },
    { elektronik_ticaret: true },
    { alan: "ticari_ileti", icinde: ["sms", "eposta"] },
    { log_tutma: true },
    { alan: "sektor", icinde: ["e_ticaret", "saas"] },
    { kamu_kurumu_musterisi: true },
    { tum: [{ kisisel_veri: true }, { cocuk_kullanici: true }] },
  ];
  const veriYeri = ["serbest", "kosullu", "yurt_ici_zorunlu"] as const;
  return buyukKatalog(120, { kisisel_veri: true }).map((r, i) => ({
    ...r,
    kimlik: `${r.alan}.t.alt_baslik_${String(i).padStart(3, "0")}_ornek_kural`,
    tetik: tetikler[i % tetikler.length]!,
    veri_yeri_etkisi: i % 7 === 0 ? veriYeri[(i / 7) % 3]! : null,
    lisans_gerektirir: i === 5,
  }));
}

describe("ölçekleme: 120 kurallı katalog ve alan grupları (düzeltme turu 2)", () => {
  const SIMDI = (d: Duzen): Date => new Date(d.saat.now);
  const motor = (kurallar: Kural[], profil: object, alanlar?: string[], sorular?: string[], d?: Duzen) =>
    uyumDegerlendir(katalog(...kurallar), profil as never, { ...(alanlar === undefined ? {} : { alanlar }), ...(sorular === undefined ? {} : { sorular: sorular as never }), simdi: new Date(d?.saat.now ?? Date.UTC(2026, 11, 19, 9)) });

  test("120_kurali_bos_profil_ve_kisisel_veri: ≤ 24 KiB, koşullu kurallar alan grubu, sayılar motorla eşit", async () => {
    const d = yeniDuzen();
    const kurallar = katalog120();
    for (const profil of [{}, { kisisel_veri: true }, { kisisel_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme" }]) {
      const z = await kontrol(d, { profil, isaretci: false }, kaynak(kurallar));
      const s = uyumSonucu(z);
      const ad = JSON.stringify(profil);
      expect(baytSayisi(z), ad).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      dagilimKontrol(s, motor(kurallar, profil, undefined, undefined, d), ad);
      expect(z.uyari, ad).toContain("yanit_kirpildi");
      // koşullu kurallar kural başına özet değil alan grubudur
      expect(s.kosullu_ozeti.every((o) => o.kimlik !== undefined)).toBe(true);
      expect(s.kosullu_gruplari.length, ad).toBeGreaterThan(0);
      expect(s.kosullu.length + s.yukumlulukler.length, `${ad}: bütçe tam kayda da yeter`).toBeGreaterThan(0);
      expect(notlar(z), ad).toContain("alanlar süzgeci YALNIZ kurallar birden çok alana dağılmışsa");
    }
  });

  test("120_kurali_en_kotu_bilesim: kisisel_veri × yurt_disi × aktarim_dayanagi × odeme × e-ticaret × {süzgeçsiz, alanlar, soru}: her yanıt ≤ 24 KiB, hiçbir kural düşmez", { timeout: 300_000 }, async () => {
    const d = yeniDuzen();
    const kurallar = katalog120();
    const kisisel = [true, "bilinmiyor", false, undefined] as const;
    const yurtDisi = [true, false, "bilinmiyor", undefined] as const;
    const dayanaklar = ["standart_sozlesme", "arizi", undefined] as const;
    const odeme = [true, undefined] as const;
    const eTicaret = [true, undefined] as const;
    const suzgecler: Array<{ alanlar?: string[]; sorular?: string[] }> = [{}, { alanlar: ["kvkk"] }, { sorular: ["veri_nerede_durabilir"] }];
    let sayac = 0;
    let kirpilan = 0;
    let enBuyuk = 0;
    for (const kv of kisisel)
      for (const yd of yurtDisi)
        for (const ad of dayanaklar)
          for (const od of odeme)
            for (const et of eTicaret)
              for (const sz of suzgecler) {
                const profil = {
                  ...(kv === undefined ? {} : { kisisel_veri: kv }),
                  ...(yd === undefined ? {} : { yurt_disi_aktarim: yd }),
                  ...(ad === undefined ? {} : { aktarim_dayanagi: ad }),
                  ...(od === undefined ? {} : { odeme_alma: od }),
                  ...(et === undefined ? {} : { elektronik_ticaret: et }),
                };
                const z = await uyumKontrolZarfi(d.ctx, { profil, ...sz, isaretci: false }, kaynak(kurallar));
                const bilgi = JSON.stringify({ profil, ...sz });
                const bayt = baytSayisi(z);
                enBuyuk = Math.max(enBuyuk, bayt);
                expect(bayt, bilgi).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
                dagilimKontrol(uyumSonucu(z), motor(kurallar, profil, sz.alanlar, sz.sorular, d), bilgi);
                if (z.uyari.includes("yanit_kirpildi")) kirpilan++;
                sayac++;
              }
    expect(sayac).toBe(576);
    expect(kirpilan).toBeGreaterThan(300);
    expect(enBuyuk).toBeGreaterThan(YANIT_BAYT_HEDEFI * 0.8); // bütçe boşa harcanmıyor: en büyük yanıt hedefe yakın
  });

  test("120_kurali_sema_tara_en_kotu: büyük şema + paketler + 120 kural → ≤ 24 KiB", async () => {
    const d = yeniDuzen();
    const kurallar = katalog120();
    const uzunAd = (on: string, i: number): string => `${on}_${i}_${"kolon_adi_".repeat(30)}`.slice(0, 128);
    const sutunlar = [...Array.from({ length: 1500 }, (_, i) => ({ ad: uzunAd("email", i) })), ...Array.from({ length: 400 }, (_, i) => ({ ad: uzunAd("saglik_raporu", i) }))];
    const paketler = ["iyzipay", "netgsm", "@netgsm/sms", "paytr", "iletimerkezi", "craftgate", "@craftgate/craftgate", "stripe", "@sentry/node", "posthog-js"];
    for (const profil of [{}, { kisisel_veri: true }, { kisisel_veri: "bilinmiyor", yurt_disi_aktarim: false }]) {
      const z = await tara(d, { sema: [{ tablo: "musteri", sutunlar }], paketler, profil, isaretci: false }, kaynak(kurallar));
      const s = uyumSonucu(z);
      const ad = JSON.stringify(profil);
      expect(baytSayisi(z), ad).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      dagilimKontrol(s, motor(kurallar, s.profil), ad);
      expect(s.sema_isaretleri!.length, ad).toBeGreaterThan(0);
      expect(s.sema_isaretleri!.some((i) => i.ozel_nitelikli), ad).toBe(true); // özel nitelikli işaretler önce
      expect(s.sema_taranan, ad).toEqual({ tablo: 1, sutun: 1900, paket: 10 });
      expect(z.uyari, ad).toContain("yanit_kirpildi");
    }
  });

  test("120_tetiklenmis_kural_son_basamak: özetleri bile sığmayan yükümlülükler alan grubu olur; sayılar ve kimlik listeleri korunur", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(120, { kisisel_veri: true });
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(s.yukumlulukler_gruplari.length).toBeGreaterThan(0);
    expect(topla(s.yukumlulukler_gruplari)).toBeGreaterThan(30); // kademeli gruplama (R3-M1): baştaki kuralların özeti korunur, geri kalanı gruplanır
    expect(s.yukumlulukler_ozeti.length + s.yukumlulukler.length).toBeGreaterThan(30);
    expect(yukSayisi(s)).toBe(120);
    expect(s.kosullu).toEqual([]);
    for (const g of s.yukumlulukler_gruplari) {
      expect(Object.keys(g).sort()).toEqual(GRUP_ANAHTARLARI);
      expect(g.netlestiren_alanlar).toEqual([]); // tetiklenmiş: netleştirilecek alan yok
      expect(g.kimlikler.length).toBeLessThanOrEqual(g.sayi);
      expect(g.kimlikler.length).toBeLessThanOrEqual(12);
    }
    expect(notlar(z)).toMatch(/yukumlulukler: 120 yükümlülükten \d+'i tam(, \d+'i özet \(yukumlulukler_ozeti\))?, \d+'i alan gruplarında \(yukumlulukler_gruplari: \d grup;/);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("lisans_gerektiren_kural_gruba_girse_de_ipucu_korunur: ajan ipucu motorun tüm kurallarından gelir", async () => {
    const d = yeniDuzen();
    const kurallar = katalog120(); // 5. kural (bankacilik alanı, ticari_ileti tetiği) lisans gerektirir
    const z = await kontrol(d, { profil: { ticari_ileti: ["sms"], kisisel_veri: true }, isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    const lisansli = kurallar.find((r) => r.lisans_gerektirir)!;
    // kural ya tam ya da kuralın alan grubunun içinde (kimlik listesi kırpılmış olabilir); ipucu her durumda motordan
    const gorunur = [...s.yukumlulukler, ...s.kosullu].some((r) => r.kimlik === lisansli.kimlik) || s.yukumlulukler_ozeti.some((o) => o.kimlik === lisansli.kimlik) || s.kosullu_gruplari.some((g) => g.alan === lisansli.alan);
    expect(gorunur).toBe(true);
    expect(z.agent_action_hint).toBe("require_human_review");
  });

  test("veri_yeri_gerekcesi_olan_kosullu_kural_gruplanmaz: kaynağı (dayanak_tr_uri) kural başına özette kalır", async () => {
    const d = yeniDuzen();
    const kurallar = katalog120();
    const z = await kontrol(d, { profil: {}, sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(s.veri_yeri?.deger).toBe("belirlenemedi");
    const gerekce = s.veri_yeri!.gerekce;
    expect(gerekce.length).toBe(kurallar.filter((r) => r.veri_yeri_etkisi !== null).length); // 18
    const gruptaAdiGecen = new Set(s.kosullu_gruplari.flatMap((g) => g.kimlikler));
    for (const k of gerekce) expect(gruptaAdiGecen.has(k), `${k} gruplandı`).toBe(false);
    const gorunen = new Map([...s.kosullu, ...s.kosullu_ozeti].map((r) => [r.kimlik, r]));
    for (const k of gerekce) expect(gorunen.has(k), `${k} yanıtta tam ya da özet`).toBe(true);
    for (const o of s.kosullu_ozeti) {
      expect(gerekce).toContain(o.kimlik);
      expect(o.dayanak_tr_uri.length).toBeGreaterThanOrEqual(1);
    }
    expect(s.kosullu_gruplari.length).toBeGreaterThan(0);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });
});

// ========================================================================================
// N-I1: elastik bütçe: işaretler, katkı, künyeler, kural kayıtları TEK bayt bütçesinde (sabit pay yok); hedef tutturulamazsa yanıt bunu söyler
// ========================================================================================

describe("elastik bütçe: sema_tara ve uyum_kontrol, tüm paylar tek bütçede (düzeltme turu 2, N-I1/N-M1)", () => {
  const TUM_ULKELER = [...ULKE_KODLARI];
  /** İnceleme karşı örneği: iki tam ülke dizisi (profil yankısı ≈ 2,6 KB; R2 M-10 sonrası yanıtta yalnız `sonuclar[0].profil` içinde, `sorgu`da yinelenmez). */
  const ULKE_PROFILI = { sunucu_ulkeleri: TUM_ULKELER, kullanici_ulkeleri: TUM_ULKELER };
  const SOZLUK_SUTUNLARI = ["email", "telefon", "tckn", "adres", "dogum_tarihi", "saglik_raporu", "iban", "kredi_karti", "ip_adresi", "parola", "cinsiyet", "uyruk"];
  /** 32 tablo × 21 sütun; adlar sözlük sözcüğü + Türkçe/çok baytlı ek (bayt ölçüsü karakter ölçüsünden büyük). */
  const buyukSema = (): Array<{ tablo: string; sutunlar: Array<{ ad: string }> }> =>
    Array.from({ length: 32 }, (_, t) => ({
      tablo: `tablo_${t}`,
      sutunlar: Array.from({ length: 21 }, (_, c) => ({ ad: `${SOZLUK_SUTUNLARI[(t + c) % SOZLUK_SUTUNLARI.length]}_ğüşöç漢😀_${c}` })),
    }));
  const sozlukPaketleri = (): string[] =>
    gercek.siniflandirma.paketler.map((p) => p.ad).filter((ad) => !ad.includes("*")).slice(0, 69);

  test("inceleme_karsi_ornegi: gerçek katalog + 32×21 şema + 69 paket + iki 249'luk ülke dizisi ≤ 24 KiB (eski: 25.023 B)", async () => {
    const d = yeniDuzen();
    const paketler = sozlukPaketleri();
    expect(paketler.length).toBe(69);
    const z = await tara(d, { sema: buyukSema(), paketler, profil: ULKE_PROFILI, isaretci: false }, gercek);
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(z.uyari).not.toContain("yanit_hedefi_asildi");
    expect(s.sema_taranan).toEqual({ tablo: 32, sutun: 672, paket: 69 });
    expect(s.sema_isaretleri!.length).toBeGreaterThan(10);
    dagilimKontrol(s, uyumDegerlendir(gercek.katalog, s.profil as never, { simdi: new Date(d.saat.now) }), "karşı örnek");
  });

  test.each([
    ["gerçek katalog", () => gercek],
    ["60 kural", () => kaynak(katalog120().slice(0, 60))],
    ["120 kural", () => kaynak(katalog120())],
  ])("iki_arac_iki_ulke_dizisiyle_%s: sema_tara ve uyum_kontrol ≤ 24 KiB, hiçbir kural düşmez, sinyal yok", async (_ad, kaynakUret) => {
    const d = yeniDuzen();
    const k = kaynakUret();
    const kurallar = k.katalog.kurallar;
    const profiller = [ULKE_PROFILI, { ...ULKE_PROFILI, kisisel_veri: true }, { ...ULKE_PROFILI, kisisel_veri: "bilinmiyor", yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme" }];
    for (const profil of profiller) {
      const ad = `${_ad} ${JSON.stringify(Object.keys(profil))}`;
      const kz = await uyumKontrolZarfi(d.ctx, { profil, isaretci: false }, k);
      expect(baytSayisi(kz), `${ad} uyum_kontrol`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(kz.uyari).not.toContain("yanit_hedefi_asildi");
      dagilimKontrol(uyumSonucu(kz), uyumDegerlendir(k.katalog, profil as never, { simdi: new Date(d.saat.now) }), `${ad} uyum_kontrol`);
      const z = await semaTaraZarfi(d.ctx, { sema: buyukSema(), paketler: sozlukPaketleri(), profil, isaretci: false }, k);
      const s = uyumSonucu(z);
      expect(baytSayisi(z), `${ad} sema_tara`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(z.uyari).not.toContain("yanit_hedefi_asildi");
      dagilimKontrol(s, uyumDegerlendir(k.katalog, s.profil as never, { simdi: new Date(d.saat.now) }), `${ad} sema_tara`);
      expect(s.sema_isaretleri!.length, ad).toBeGreaterThan(0); // taban: bütçe ne kadar dar olursa olsun işaretler yok sayılmaz
    }
    expect(kurallar.length).toBeGreaterThan(20);
  });

  test("sema_tara_katalog_olcegi: 23 → 200 kural, 2 ülke dizisi: her ölçekte ≤ 24 KiB (eski: ≥ 33 kuralda aşım)", async () => {
    const d = yeniDuzen();
    const tabanKatalog = katalog120();
    for (const adet of [23, 33, 40, 60, 80, 100, 120]) {
      const k = kaynak(tabanKatalog.slice(0, adet));
      const z = await semaTaraZarfi(d.ctx, { sema: buyukSema(), paketler: sozlukPaketleri(), profil: { ...ULKE_PROFILI, kisisel_veri: true }, isaretci: false }, k);
      expect(baytSayisi(z), `${adet} kural`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(z.uyari, `${adet} kural`).not.toContain("yanit_hedefi_asildi");
    }
  });

  test("isaretci_kunyeleri_butcede: uzun ve çok baytlı künye adları kısaltılır, künye sayısı kalan bütçeye göre; hiçbiri sessizce düşmez", async () => {
    const d = yeniDuzen();
    const uzunAd = "😀".repeat(600);
    d.bekci.yanit("bedesten", "mevzuat_ara", arama(Array.from({ length: 3 }, (_, i) => bedestenMevzuat(String(i), String(5651 + i), uzunAd))));
    const kurallar = buyukKatalog(120, { kisisel_veri: true });
    const profil = { kisisel_veri: true, odeme_alma: true, log_tutma: true, ticari_ileti: ["sms"] } as const;
    const z = await kontrol(d, { profil, isaretci: true }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(s.isaretciler.length).toBeGreaterThanOrEqual(3); // konu başına en az 1 künye
    for (const i of s.isaretciler) expect([...i.ad].length).toBeLessThanOrEqual(ISARETCI_AD_AZAMI);
    expect(s.isaretciler.some((i) => i.ad.endsWith("…"))).toBe(true);
    expect(notlar(z)).toMatch(/isaretci: \w+: bazı künye adları 200 karaktere kısaltıldı/);
    // künye sayısı bütçeye göre: konu başına ≤ 3; kısıldıysa not sayıları söyler
    const toplamKunye = d.bekci.kaynaga("bedesten", "mevzuat_ara").length * 3;
    if (s.isaretciler.length < toplamKunye) expect(notlar(z)).toMatch(/yanit_kirpildi: isaretciler: \d+ künyeden \d+'i listelendi \(konu başına en çok \d/);
    expect(yukSayisi(s)).toBe(120);
  });

  test("kunyeler_butce_bolusur: bütçe genişken tüm künyeler (konu başına 3) listelenir, ad kısaltması yine de notta", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama(Array.from({ length: 3 }, (_, i) => bedestenMevzuat(String(i), String(5651 + i), "A".repeat(300)))));
    const z = await kontrol(d, { profil: { kisisel_veri: true, log_tutma: true }, isaretci: true }, kaynak([AKTARIM]));
    const s = uyumSonucu(z);
    expect(s.isaretciler).toHaveLength(3);
    expect(z.uyari).not.toContain("yanit_kirpildi");
    expect(s.isaretciler.every((i) => [...i.ad].length === ISARETCI_AD_AZAMI)).toBe(true);
    expect(notlar(z)).toContain("isaretci: log_tutma: bazı künye adları 200 karaktere kısaltıldı (tam ad için mevzuat_ara)");
  });

  test("kunyeler_elastik: ad uzunluğu arttıkça künye sayısı konu başına 3 → 1'e kademeli iner (gerçek katalog); kısmi aralık vardır, hiçbir konu künyesiz kalmaz", async () => {
    const profil = { kisisel_veri: true, odeme_alma: true, log_tutma: true, ticari_ileti: ["sms"] } as never;
    const sayilar: number[] = [];
    let konuSayisi = 0;
    for (let harf = 5; harf <= 200; harf += 5) {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", arama(Array.from({ length: 3 }, (_, i) => bedestenMevzuat(String(i), String(5651 + i), "😀".repeat(harf)))));
      const z = await kontrol(d, { profil, isaretci: true }, gercek);
      const s = uyumSonucu(z);
      expect(baytSayisi(z), `ad=${harf}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      const konular = new Set(s.isaretciler.map((i) => i.konu));
      konuSayisi = Math.max(konuSayisi, konular.size);
      for (const konu of konular) expect(s.isaretciler.filter((i) => i.konu === konu).length, `ad=${harf} ${konu}`).toBeLessThanOrEqual(ISARETCI_KUNYE_AZAMI);
      sayilar.push(s.isaretciler.length);
      const tam = konular.size * ISARETCI_KUNYE_AZAMI;
      if (s.isaretciler.length < tam) expect(notlar(z), `ad=${harf}`).toMatch(new RegExp(`yanit_kirpildi: isaretciler: ${tam} künyeden ${s.isaretciler.length}'i listelendi`));
    }
    expect(konuSayisi).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < sayilar.length; i++) expect(sayilar[i]!, `ad uzadıkça künye sayısı artmaz (${sayilar.join(",")})`).toBeLessThanOrEqual(sayilar[i - 1]!);
    expect(sayilar[0]).toBe(konuSayisi * ISARETCI_KUNYE_AZAMI); // kısa adlar: hepsi
    expect(sayilar.some((n) => n > konuSayisi && n < konuSayisi * ISARETCI_KUNYE_AZAMI), `kısmi künye aralığı yok (${sayilar.join(",")})`).toBe(true); // elastik: ne hep 1 ne hep 3
  });

  test("hedef_tutturulamazsa_yanit_soyler: gerekçe kuralları gruplanmaz; 120 gerekçe kuralı + büyük profil → yanit_hedefi_asildi uyarısı ve notu, sayılar eksiksiz", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(120, { kisisel_veri: true }, { veri_yeri_etkisi: "serbest" });
    const z = await kontrol(d, { profil: { kisisel_veri: true, ...ULKE_PROFILI }, sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeGreaterThan(YANIT_BAYT_HEDEFI); // gerekçe kuralları kural başına özet kalır (kaynakları görünür)
    expect(z.uyari).toContain("yanit_hedefi_asildi");
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(notlar(z)).toMatch(/yanit_hedefi_asildi: yanıt boyut hedefi \(24 KiB\) TUTTURULAMADI \(≈ \d+\.\d KiB\)/);
    expect(notlar(z)).toContain("Hiçbir kural düşmedi");
    expect(yukSayisi(s)).toBe(120);
    expect(s.veri_yeri!.gerekce).toHaveLength(120);
    expect(s.yukumlulukler.length + s.yukumlulukler_ozeti.length).toBe(120);
    expect(s.yukumlulukler_ozeti.every((o) => o.dayanak_tr_uri.length === 2)).toBe(true);
  });

  test("yanit_hedefi_asildi_yalniz_asilinca: hedefin altındaki hiçbir yanıtta sinyal yok", async () => {
    const d = yeniDuzen();
    for (const k of [kaynak(), kaynak(katalog120()), gercek]) {
      const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, k);
      expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(z.uyari).not.toContain("yanit_hedefi_asildi");
      expect(notlar(z)).not.toContain("yanit_hedefi_asildi");
    }
  });
});

describe("gerçek KVKK kataloğu: yanıt boyutu ve seçim (R-I1, R-I2)", () => {
  const GERCEK = gomuluUyumKaynagi();
  const PROFILLER_SAYISI = 576;
  const SIMDI = (d: Duzen): Date => new Date(d.saat.now);

  /** Motorun beklediği kural kümesiyle yanıt aynı: hiçbir kural düşmedi (tam + özet = motor), gerekçe kuralları yanıtta bir yerde. */
  function bolumlemeKontrol(d: Duzen, z: Zarf, profil: object, alanlar: string[] | undefined, sorular: string[] | undefined, ad: string): void {
    const s = uyumSonucu(z);
    const e = uyumDegerlendir(GERCEK.katalog, profil as never, { ...(alanlar === undefined ? {} : { alanlar }), ...(sorular === undefined ? {} : { sorular: sorular as never }), simdi: SIMDI(d) });
    dagilimKontrol(s, e, ad);
    if (s.veri_yeri !== null) {
      const yanitta = new Set([...s.yukumlulukler, ...s.yukumlulukler_ozeti, ...s.kosullu, ...s.kosullu_ozeti, ...s.veri_yeri.gerekce_kurallari, ...s.veri_yeri.gerekce_ozeti].map((r) => r.kimlik));
      for (const kimlik of s.veri_yeri.gerekce) expect(yanitta.has(kimlik), `${ad}: gerekçe ${kimlik} yanıtta`).toBe(true);
    }
    for (const o of [...s.yukumlulukler_ozeti, ...s.kosullu_ozeti, ...(s.veri_yeri?.gerekce_ozeti ?? [])]) expect(o.dayanak_tr_uri.length, `${ad}: ${o.kimlik} dayanak_tr_uri`).toBeGreaterThanOrEqual(1);
  }

  test("gercek_katalog_gozlem: katalog yeterince büyük (tam kayıtlar bütçeyi gerçekten aşabilir)", () => {
    expect(GERCEK.katalog.kurallar.length).toBeGreaterThanOrEqual(23);
    const toplam = JSON.stringify(GERCEK.katalog.kurallar).length;
    expect(toplam).toBeGreaterThan(YANIT_BAYT_HEDEFI); // her kural tam kayıtla dönse yanıt hedefi aşardı
  });

  test("inceleme_ornek_profili: yurt dışı aktarım kuralları tam kayıt, kalanı kaynağıyla özet", async () => {
    const d = yeniDuzen();
    const profil = { kisisel_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme" } as const;
    const z = await kontrol(d, { profil, isaretci: false }, GERCEK);
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    bolumlemeKontrol(d, z, profil, undefined, undefined, "inceleme profili");
    // R2 I-1 (c): tam kayıt seçiminde çelişki notu/istisnası taşıyan kurallar ÖNCE gelir (özgüllük bunların içinde belirleyicidir). Eski beklenti (yurt_disi_aktarim kuralları her zaman tam) DEĞİŞTİ:
    // o kurallar özet kalabilir; tam kaydı `kimlikler` ile alınır (aşağıda). Bu, 72 saat/AYM gibi çelişki notlarının yanıta ulaşmasının bedelidir.
    const kimlikten = new Map(GERCEK.katalog.kurallar.map((r) => [r.kimlik, r]));
    const izli = (kimlik: string): boolean => {
      const r = kimlikten.get(kimlik)!;
      return (r.celiski_notu !== null && r.celiski_notu !== undefined) || (r.istisnalar ?? []).length > 0;
    };
    const tam = s.yukumlulukler.map((r) => r.kimlik);
    expect(tam.length).toBeGreaterThan(0);
    if (tam.some((k) => !izli(k))) expect(s.yukumlulukler_ozeti.some((o) => izli(o.kimlik)), "izli kural özet kalırken izsiz kural tam kayıt aldı").toBe(false);
    else expect(tam.every(izli)).toBe(true);
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(s.yukumlulukler_ozeti.length).toBeGreaterThan(0);
    // her özet kaynağıyla gelir (kuralın dayanaklarının tr_uri'si) ve çelişki notu/istisna/parametre varlığını SAYILARLA söyler (R2 I-1 b)
    for (const o of s.yukumlulukler_ozeti) {
      const r = kimlikten.get(o.kimlik)!;
      expect(o.dayanak_tr_uri).toEqual([...new Set(r.dayanaklar.map((dy) => dy.tr_uri))]);
      expect(o.celiski_notu_var, o.kimlik).toBe(r.celiski_notu !== null && r.celiski_notu !== undefined);
      expect(o.istisna_sayisi, o.kimlik).toBe((r.istisnalar ?? []).length);
      expect(o.parametre_sayisi, o.kimlik).toBe(r.parametreler.length);
    }
    // ayrıntıya inme: profilin özgül kuralları `kimlikler` ile tam kayıt olarak istenir
    const ozgul = ["kvkk.yurt_disi_aktarim.standart_sozlesme", "kvkk.yurt_disi_aktarim.genel_sistem"];
    const z2 = await kontrol(d, { profil, isaretci: false, kimlikler: ozgul }, GERCEK);
    expect(baytSayisi(z2)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(uyumSonucu(z2).yukumlulukler.map((r) => r.kimlik).sort()).toEqual([...ozgul].sort());
  });

  test("yalniz_kisisel_veri_true: eski en kötü durum (45,5 KB) hedefin altında", async () => {
    const d = yeniDuzen();
    const profil = { kisisel_veri: true };
    const z = await kontrol(d, { profil, isaretci: false }, GERCEK);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    bolumlemeKontrol(d, z, profil, undefined, undefined, "kisisel_veri:true");
    const s = uyumSonucu(z);
    expect(s.yukumlulukler.length + s.kosullu.length).toBeGreaterThan(0); // en azından bazı kayıtlar tam
    expect(z.uyari).toContain("yanit_kirpildi");
  });

  test("veri_nerede_durabilir_en_kotu_durum: kisisel_veri true, diğer alanlar bilinmiyor + soru (eski ölçüm 53,9 KB)", async () => {
    const d = yeniDuzen();
    const profil = { kisisel_veri: true, ozel_nitelikli_veri: "bilinmiyor", yurt_disi_aktarim: "bilinmiyor", aktarim_dayanagi: "bilinmiyor", veri_isleme_rolu: "bilinmiyor", kamu_kurumu_musterisi: "bilinmiyor" };
    const z = await kontrol(d, { profil, sorular: ["veri_nerede_durabilir"], isaretci: false }, GERCEK);
    const bayt = baytSayisi(z);
    expect(bayt).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    bolumlemeKontrol(d, z, profil, undefined, ["veri_nerede_durabilir"], "bilinmiyor + soru");
    expect(uyumSonucu(z).veri_yeri).not.toBeNull();
  });

  test("alan_suzgeci_disi_gerekce: süzgeç dışı veri yeri kuralları gerekce_kurallari ya da gerekce_ozeti'nde; hiçbiri kaynaksız kalmaz", async () => {
    const d = yeniDuzen();
    const profil = { kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" };
    const z = await kontrol(d, { profil, alanlar: ["kamu"], sorular: ["veri_nerede_durabilir"], isaretci: false }, GERCEK);
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    bolumlemeKontrol(d, z, profil, ["kamu"], ["veri_nerede_durabilir"], "kamu süzgeci");
    // `kamu` alanında yükümlülük yalnız 7545 bilgi verme kuralıdır (`her_zaman` tetiği, Ş9: her profilde doğru); kamu_bilisim_sistemleri_kriterleri bu profilde koşullu.
    // Veri yeri hükmü ise süzgeç dışı kurallardan gelir.
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual(["kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi"]);
    expect(s.veri_yeri!.gerekce.length).toBeGreaterThan(0);
    expect(s.veri_yeri!.gerekce_kurallari.length + s.veri_yeri!.gerekce_ozeti.length).toBe(s.veri_yeri!.gerekce.length);
    expect(s.katalog_kapsami.veri_yeri_degerlendirilen_kural).toBe(GERCEK.katalog.kurallar.filter((r) => r.veri_yeri_etkisi !== null && r.veri_yeri_etkisi !== undefined && r.durum !== "taslak").length);
  });

  test("576_profil_bilesimi: her yanıt ≤ hedef, kural sayıları motorla eşit, hiçbir kural düşmez", { timeout: 300_000 }, async () => {
    const d = yeniDuzen();
    const kisisel = [true, "bilinmiyor", false, undefined] as const;
    const yurtDisi = [true, false, "bilinmiyor", undefined] as const;
    const dayanaklar = ["standart_sozlesme", "arizi", "bilinmiyor", undefined] as const;
    const roller = [undefined, "sorumlu", "her_ikisi"] as const;
    const suzgecler: Array<{ alanlar?: string[]; sorular?: string[] }> = [{}, { alanlar: ["kvkk"] }, { sorular: ["veri_nerede_durabilir"] }];
    let sayac = 0;
    let enBuyuk = 0;
    let enBuyukAd = "";
    let kirpilan = 0;
    for (const kv of kisisel)
      for (const yd of yurtDisi)
        for (const ad of dayanaklar)
          for (const rol of roller)
            for (const sz of suzgecler) {
              const profil = {
                ...(kv === undefined ? {} : { kisisel_veri: kv }),
                ...(yd === undefined ? {} : { yurt_disi_aktarim: yd }),
                ...(ad === undefined ? {} : { aktarim_dayanagi: ad }),
                ...(rol === undefined ? {} : { veri_isleme_rolu: rol }),
              };
              const z = await uyumKontrolZarfi(d.ctx, { profil, ...sz, isaretci: false }, GERCEK);
              const ozet = `kv=${String(kv)} yd=${String(yd)} ad=${String(ad)} rol=${String(rol)} ${JSON.stringify(sz)}`;
              const bayt = baytSayisi(z);
              if (bayt > enBuyuk) {
                enBuyuk = bayt;
                enBuyukAd = ozet;
              }
              expect(bayt, ozet).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
              bolumlemeKontrol(d, z, profil, sz.alanlar, sz.sorular, ozet);
              if (z.uyari.includes("yanit_kirpildi")) kirpilan++;
              sayac++;
            }
    expect(sayac).toBe(PROFILLER_SAYISI);
    expect(kirpilan).toBeGreaterThan(0); // bütçe gerçekten devreye giriyor
    // en büyük yanıt da şema doğrulamasından geçer (ajv: JSON Şema ↔ zod eşdeğerliği)
    const en = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, GERCEK);
    expect(baytSayisi(en)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(enBuyuk, enBuyukAd).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });

  test("sema_tara_buyuk_sema_gercek_katalog: uzun adlı çok işaret + paketler → yanıt ≤ hedef, işaretler ve katkı kırpılır, sayılar saklanmaz", async () => {
    const d = yeniDuzen();
    const uzunAd = (on: string, i: number): string => `${on}_${i}_${"kolon_adi_".repeat(30)}`.slice(0, 128);
    const sutunlar = [
      ...Array.from({ length: 1500 }, (_, i) => ({ ad: uzunAd("email", i) })),
      ...Array.from({ length: 400 }, (_, i) => ({ ad: uzunAd("saglik_raporu", i) })),
    ];
    const paketler = ["iyzipay", "netgsm", "@netgsm/sms", "paytr", "iletimerkezi", "craftgate", "@craftgate/craftgate", "stripe", "@sentry/node", "posthog-js"];
    const z = await tara(d, { sema: [{ tablo: "musteri", sutunlar }], paketler, isaretci: false }, GERCEK);
    const s = uyumSonucu(z);
    expect(s.sema_taranan!.sutun).toBe(1900);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(s.sema_isaretleri!.length).toBeLessThanOrEqual(SEMA_ISARETI_CIKTI_AZAMI);
    expect(s.sema_isaretleri!.length).toBeLessThan(1900); // listeler kırpıldı
    expect(z.uyari).toContain("yanit_kirpildi");
    // kırpma sayıları ve sınıf dağılımı notta; profil katkısı tümünü sayar
    expect(notlar(z)).toMatch(/sema_isaretleri: \d+ işaretten \d+'i listelendi/);
    const kisisel = s.profil_katkisi!.find((k) => k.alan === "kisisel_veri")!;
    expect(kisisel.kaynaklar.length).toBeGreaterThanOrEqual(3); // elastik: taban 1 değil, kalan bütçe katkıya da gider
    expect(kisisel.kaynak_sayisi).toBeGreaterThan(1000);
    // katkı listeleri bayt payına (KATKI_BAYT_AZAMI) göre kısalır; kaynak_sayisi tümünü sayar ve notta söylenir
    for (const kt of s.profil_katkisi!.filter((k) => k.kaynak_sayisi >= KATKI_KAYNAGI_AZAMI)) expect(kt.kaynaklar.length, kt.alan).toBeLessThan(KATKI_KAYNAGI_AZAMI);
    expect(s.profil_katkisi!.filter((k) => k.kaynak_sayisi >= KATKI_KAYNAGI_AZAMI).length).toBeGreaterThanOrEqual(2);
    expect(jsonBaytTest(s.profil_katkisi)).toBeLessThanOrEqual(KATKI_BAYT_AZAMI);
    expect(notlar(z)).toMatch(/yanit_kirpildi: profil_katkisi: [^\n]*kaynak listesi ilk \d+ ile sınırlandı/);
    // özel nitelikli işaretler önce listelenir
    expect(s.sema_isaretleri!.some((i) => i.ozel_nitelikli)).toBe(true);
    expect(s.yukumlulukler.length + s.yukumlulukler_ozeti.length + s.kosullu.length + s.kosullu_ozeti.length).toBeGreaterThan(0);
    // yanıt şemaya uygun (tara() ajv ile doğruladı); işaretler özet gerçeklerle tutarlı
    expect(s.sema_taranan).toEqual({ tablo: 1, sutun: 1900, paket: 10 });
  });

  test("sema_tara_enumerasyon: farklı şema boyları ve profil katkılarıyla yanıt ≤ hedef", { timeout: 300_000 }, async () => {
    const d = yeniDuzen();
    const sutun = (n: number, on: string) => Array.from({ length: n }, (_, i) => ({ ad: `${on}_${i}` }));
    const vakalar: Array<[string, unknown]> = [
      ["boş şema + stripe", { paketler: ["stripe"] }],
      ["50 email", { sema: [{ tablo: "t", sutunlar: sutun(50, "email") }] }],
      ["300 email + sağlık", { sema: [{ tablo: "t", sutunlar: [...sutun(300, "email"), ...sutun(40, "saglik_raporu")] }], paketler: ["stripe", "@sentry/node"] }],
      ["5000 sütun", { sema: [{ tablo: "t", sutunlar: sutun(5000, "tckn") }] }],
      ["çok tablo", { sema: Array.from({ length: 400 }, (_, i) => ({ tablo: `tablo_${i}`, sutunlar: [{ ad: "email" }, { ad: "telefon" }] })) }],
    ];
    for (const profil of [{}, { kisisel_veri: true }, { kisisel_veri: "bilinmiyor", yurt_disi_aktarim: false }]) {
      for (const [ad, girdi] of vakalar) {
        const z = await semaTaraZarfi(d.ctx, { ...(girdi as object), profil, isaretci: false }, GERCEK);
        expect(baytSayisi(z), `${ad} ${JSON.stringify(profil)}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
        expect(Zarf.safeParse(JSON.parse(JSON.stringify(z))).success, ad).toBe(true);
      }
    }
  });
});

describe("veri_yeri hükmünün kaynağı (I-4)", () => {
  const VERI_KAMU = kural({ kimlik: "kamu.t.veri_yurt_ici", alan: "kamu", tetik: { kamu_kurumu_musterisi: true }, veri_yeri_etkisi: "yurt_ici_zorunlu", dayanaklar: [dayanak("tr://kanun/5018/m1")] });
  const VERI_KVKK = kural({ kimlik: "kvkk.t.veri_kosullu", tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] }, veri_yeri_etkisi: "kosullu", dayanaklar: [dayanak("tr://kanun/6698/m9")] });

  test("suzgec_disi_tetiklenmis_ve_bekleyen_kural: gerekce_kurallari dayanaklarıyla gelir; '0 kural değerlendirildi' çelişmez", async () => {
    const d = yeniDuzen();
    // alanlar süzgeci kamu: e_ticaret'teki SERBEST kural tetiklenir, kvkk'daki kural bekler → veri_yeri belirlenemedi; ikisi de süzgeç dışı
    const z = await kontrol(
      d,
      { profil: { sektor: "e_ticaret", kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" }, alanlar: ["kamu"], sorular: ["veri_nerede_durabilir"], isaretci: false },
      kaynak([SERBEST, VERI_KVKK]),
    );
    const s = uyumSonucu(z);
    expect(s.yukumlulukler).toEqual([]); // süzgeçte kural yok
    expect(s.kosullu).toEqual([]);
    expect(s.veri_yeri?.deger).toBe("belirlenemedi"); // yine de hüküm var (veri yeri süzgeçten bağımsız)
    expect([...(s.veri_yeri?.gerekce ?? [])].sort()).toEqual(["e_ticaret.t.veri_serbest", "kvkk.t.veri_kosullu"]);
    // hükmün kaynağı: iki gerekçe kuralının da dayanağı yanıtta
    const kurallar = Object.fromEntries((s.veri_yeri?.gerekce_kurallari ?? []).map((r) => [r.kimlik, r]));
    expect(Object.keys(kurallar).sort()).toEqual(["e_ticaret.t.veri_serbest", "kvkk.t.veri_kosullu"]);
    expect(kurallar["e_ticaret.t.veri_serbest"]).toMatchObject({ alan: "e_ticaret", durum: "ajan_incelemeli", bayat: false, tetik_durumu: "tetiklendi" });
    expect(kurallar["kvkk.t.veri_kosullu"]).toMatchObject({ alan: "kvkk", tetik_durumu: "bekliyor" });
    for (const r of Object.values(kurallar)) {
      expect(r.dayanaklar[0]).toMatchObject({ tr_uri: expect.stringMatching(/^tr:\/\/kanun\/6698\/m9/), alinti: "TEST ALINTISI", metin_sha256: "b".repeat(64), resmi_link: expect.stringContaining("MevzuatNo=6698") });
    }
    expect(z.uyari).toEqual(expect.arrayContaining(["veri_yeri_filtre_disi:kvkk.t.veri_kosullu", "veri_yeri_cozulmedi"]));
    expect(notlar(z)).toMatch(/veri_yeri\.gerekce: [^\n]*kuralının tam kaydı yukumlulukler\/kosullu içinde yok; kaynakları veri_yeri\.gerekce_kurallari/);

    // sayılar çelişmez: liste için 0, veri yeri için bütün kurallar
    expect(s.katalog_kapsami).toEqual({ donebilir_kural: 2, degerlendirilen_kural: 0, veri_yeri_degerlendirilen_kural: 2 });
    expect(z.uyari).toContain("katalog_kapsami_yok");
    expect(notlar(z)).toContain("yükümlülük listesi için 0 kural değerlendirildi");
    expect(notlar(z)).toContain("veri_yeri süzgeçten bağımsızdır: veri yeri etkisi olan 2 kuralla hesaplandı");
    expect(notlar(z)).not.toMatch(/süzgeci hiçbir kuralı seçmedi; 0 kural/); // eski, yanlış cümle yok
  });

  test("suzgec_disi_tetiklenmis_yurt_ici_kural: hüküm yurt_ici_zorunlu, kuralın dayanağı yanıtta, insan incelemesi", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, alanlar: ["kvkk"], sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([VERI_KAMU, SERBEST]));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler).toEqual([]);
    expect(s.veri_yeri?.deger).toBe("yurt_ici_zorunlu");
    expect(s.veri_yeri?.gerekce).toEqual(["kamu.t.veri_yurt_ici"]);
    expect(s.veri_yeri?.gerekce_kurallari).toHaveLength(1);
    expect(s.veri_yeri?.gerekce_kurallari[0]).toMatchObject({ kimlik: "kamu.t.veri_yurt_ici", tetik_durumu: "tetiklendi" });
    expect(s.veri_yeri?.gerekce_kurallari[0]!.dayanaklar[0]).toMatchObject({ tr_uri: "tr://kanun/5018/m1", resmi_link: expect.stringContaining("MevzuatNo=5018") });
    expect(s.katalog_kapsami).toMatchObject({ donebilir_kural: 2, degerlendirilen_kural: 0, veri_yeri_degerlendirilen_kural: 2 });
    expect(z.agent_action_hint).toBe("require_human_review");
  });

  test("suzgec_ici_gerekce_kurali_cogaltilmaz: tam kaydı yukumlulukler'de olan kural gerekce_kurallari'nda tekrarlanmaz", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, alanlar: ["kamu"], sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([VERI_KAMU]));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual(["kamu.t.veri_yurt_ici"]);
    expect(s.veri_yeri?.deger).toBe("yurt_ici_zorunlu");
    expect(s.veri_yeri?.gerekce_kurallari).toEqual([]);
    expect(s.katalog_kapsami).toEqual({ donebilir_kural: 1, degerlendirilen_kural: 1, veri_yeri_degerlendirilen_kural: 1 });
    expect(notlar(z)).not.toContain("veri_yeri.gerekce:");
    expect(z.uyari).not.toContain("veri_yeri_filtre_disi:kamu.t.veri_yurt_ici");
    // süzgeçsiz: aynı
    const duz = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([VERI_KAMU]));
    expect(uyumSonucu(duz).veri_yeri?.gerekce_kurallari).toEqual([]);
    expect(notlar(duz)).not.toContain("veri_yeri süzgeçten bağımsızdır");
  });

  test("veri_yeri_degerlendirilen_kural_yalniz_veri_yerini_etkileyenleri_sayar: etkisi olmayan ve taslak kurallar sayılmaz", async () => {
    const d = yeniDuzen();
    const TASLAK = kural({ kimlik: "kvkk.t.veri_taslak", tetik: { kisisel_veri: true }, veri_yeri_etkisi: "serbest", durum: "taslak" });
    const z = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([VERI_KAMU, SERBEST, AKTARIM, LISANS, OZEL_NITELIKLI, TASLAK]));
    const s = uyumSonucu(z);
    // 5 döndürülebilir kural (taslak hiç dönmez); yalnız VERI_KAMU ve SERBEST veri yerini etkiler
    expect(s.katalog_kapsami).toEqual({ donebilir_kural: 5, degerlendirilen_kural: 5, veri_yeri_degerlendirilen_kural: 2 });
    // süzgeç varken de aynı sayı (notta): 2, 5 değil
    const f = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, alanlar: ["odeme"], sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([VERI_KAMU, SERBEST, AKTARIM, LISANS, OZEL_NITELIKLI, TASLAK]));
    expect(uyumSonucu(f).katalog_kapsami.veri_yeri_degerlendirilen_kural).toBe(2);
    expect(notlar(f)).toContain("veri yeri etkisi olan 2 kuralla hesaplandı");
    expect(notlar(f)).not.toContain("bütün");
    // soru sorulmadıysa veri yeri hükmü yok
    const sorusuz = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, isaretci: false }, kaynak([VERI_KAMU, SERBEST]));
    expect(uyumSonucu(sorusuz).katalog_kapsami.veri_yeri_degerlendirilen_kural).toBeNull();
  });

  // NOT (R2 I-1): özetler 3 alan (celiski_notu_var, istisna_sayisi, parametre_sayisi) kazandı (≈ +65 bayt/özet); gerekçe kuralları gruplanamadığından 60 gerekçe kuralı artık hedefe sığmaz → 48
  test("bayt_butcesinde_ozetlenen_gerekce_kurali: kaynağı özette (dayanak_tr_uri) ve notta; gerekce_kurallari yalnız süzgeç dışıdır", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(48, { kamu_kurumu_musterisi: true }, { veri_yeri_etkisi: "yurt_ici_zorunlu" });
    const z = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler.length + s.yukumlulukler_ozeti.length).toBe(48);
    expect(s.yukumlulukler_ozeti.length).toBeGreaterThan(10);
    expect(s.veri_yeri?.gerekce).toHaveLength(48);
    expect(s.katalog_kapsami.veri_yeri_degerlendirilen_kural).toBe(48);
    // süzgeç yok: süzgeç dışı gerekçe yok; özetteki gerekçe kurallarının kaynağı kendi özetinde (dayanak_tr_uri) ve notta
    expect(s.veri_yeri?.gerekce_kurallari).toEqual([]);
    expect(s.veri_yeri?.gerekce_ozeti).toEqual([]);
    for (const o of s.yukumlulukler_ozeti) {
      expect(s.veri_yeri?.gerekce).toContain(o.kimlik);
      expect(o.dayanak_tr_uri).toEqual(["tr://kanun/6698/m9/f4", "tr://kanun/6563/m6"]);
    }
    expect(notlar(z)).toMatch(/veri_yeri\.gerekce: [^\n]*kuralının tam kaydı yukumlulukler\/kosullu içinde yok[^\n]*dayanak_tr_uri/);
    expect(z.agent_action_hint).toBe("require_human_review");
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });

  test("kimliklerle_istenince_ozet_yoksa_ozet_anlatilmaz: yer istenen metinlere kalır; üç özet listesinden biri doluysa ya da kimlikler yoksa anlatılır", async () => {
    const d = yeniDuzen();
    const kamu = buyukKatalog(48, { kamu_kurumu_musterisi: true }, { veri_yeri_etkisi: "yurt_ici_zorunlu" });
    const kamuDisi = kamu.filter((r) => r.alan !== "kvkk");
    const veri = buyukKatalog(60, { kisisel_veri: true });
    const veriYeri = { sorular: ["veri_nerede_durabilir"], isaretci: false };
    const haller: [string, [number, number, number], boolean, Zarf][] = [
      ["yukumlulukler_ozeti", [1, 0, 0], true, await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: [veri[0]!.kimlik], isaretci: false }, kaynak(veri.slice(0, 49)))],
      ["kosullu_ozeti", [0, 1, 0], true, await kontrol(d, { profil: {}, kimlikler: [kamu[0]!.kimlik], ...veriYeri }, kaynak(kamu))],
      ["gerekce_ozeti", [0, 0, 1], true, await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, alanlar: ["kvkk"], kimlikler: [kamuDisi[0]!.kimlik], ...veriYeri }, kaynak(kamuDisi))],
      ["özet yok", [0, 0, 0], false, await kontrol(d, { profil: {}, kimlikler: [veri[0]!.kimlik], isaretci: false }, kaynak(veri))],
      ["özet de kimlikler de yok", [0, 0, 0], true, await kontrol(d, { profil: {}, isaretci: false }, kaynak(veri))],
    ];
    for (const [ad, dolu, anlatir, z] of haller) {
      const s = uyumSonucu(z);
      expect([s.yukumlulukler_ozeti, s.kosullu_ozeti, s.veri_yeri?.gerekce_ozeti ?? []].map((x) => Math.sign(x.length)), ad).toEqual(dolu);
      const not = z.sorgu_yorumu.notlar.find((n) => n.startsWith("yanit_kirpildi: yanıt boyut hedefi"))!;
      expect(not.includes("Özette yükümlülük metni"), ad).toBe(anlatir);
      expect(not.includes("yükümlülük metni ve alıntı yoktur: bir kuralın tam kaydı için kimlikler: "), ad).toBe(anlatir);
      expect(/\. Bir kuralın tam kaydı için kimlikler: /.test(not), ad).toBe(!anlatir);
      expect(not, ad).toMatch(/\. Hiçbir kural düşmedi: tam \+ özet \+ grup sayıları tüm kuralları kapsar\.$/);
    }
  });

  test("suzgec_disi_gerekce_butcede_bolunur: süzgeç dışı gerekçe kuralları gerekce_kurallari (tam) ve gerekce_ozeti (özet) olarak yanıtta; hiçbiri düşmez", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(46, { kamu_kurumu_musterisi: true }, { veri_yeri_etkisi: "yurt_ici_zorunlu" });
    const z = await kontrol(d, { profil: { kamu_kurumu_musterisi: true }, alanlar: ["kvkk"], sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    const v = s.veri_yeri!;
    const disarida = kurallar.filter((r) => r.alan !== "kvkk").map((r) => r.kimlik).sort(); // 40 kural süzgeç dışında
    expect(disarida.length).toBe(40);
    expect([...v.gerekce_kurallari, ...v.gerekce_ozeti].map((r) => r.kimlik).sort()).toEqual(disarida);
    expect(v.gerekce_ozeti.length).toBeGreaterThan(0);
    for (const o of v.gerekce_ozeti) expect(o).toMatchObject({ durum: "ajan_incelemeli", bayat: false, dayanak_tr_uri: ["tr://kanun/6698/m9/f4", "tr://kanun/6563/m6"], netlestiren_alanlar: [] });
    for (const r of v.gerekce_kurallari) expect(r.dayanaklar.length).toBeGreaterThanOrEqual(1);
    // süzgeç içindeki 6 kural yukumlulukler(+ozeti)'nde
    expect(s.yukumlulukler.length + s.yukumlulukler_ozeti.length).toBe(6);
    expect(v.gerekce).toHaveLength(46);
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(notlar(z)).toMatch(/veri_yeri\.gerekce_kurallari: 40 süzgeç dışı gerekçe kuralından \d+'i tam, \d+'i özet \(veri_yeri\.gerekce_ozeti\)/);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });
});

// ========================================================================================
// sema_tara
// ========================================================================================

describe("sema_tara", () => {
  test("sema_tara_bos_girdi_isError", async () => {
    const d = yeniDuzen();
    const vakalar: Array<[string, unknown, string]> = [
      ["hiçbir şey yok", {}, "sema"],
      ["yalnız profil", { profil: { kisisel_veri: true } }, "sema ya da paketler verilmeli"],
      ["sema tür hatası", { sema: 42 }, "sema"],
      ["paketler tür hatası", { paketler: 42 }, "paketler: dizi olarak yazılmalı"],
      ["paketler öğe hatası", { paketler: [1] }, "paketler.0"],
      ["bilinmeyen alan", { sema: "", ekstra: true }, "ekstra"],
      ["profil hatası", { sema: "CREATE TABLE a (x int)", profil: { bilinmeyen: 1 } }, "bilinmeyen"],
      ["liste tablosu hatası", { sema: [{ tablo: "a" }] }, "sema"],
      ["liste ek alan", { sema: [{ tablo: "a", sutunlar: [{ ad: "x", ekstra: 1 }] }] }, "sema"],
    ];
    for (const [ad, girdi, parca] of vakalar) {
      const metin = hataMetni(await semaTaraAraci(girdi, d.ctx));
      expect(metin, ad).toMatch(/^Geçersiz girdi: /);
      expect(metin, ad).toContain(parca);
    }
    for (const girdi of [undefined, null, "sema", [], 5]) expect(hataMetni(await semaTaraAraci(girdi, d.ctx)), String(girdi)).toMatch(/^Geçersiz girdi: /);
    expect(hataMetni(await semaTaraAraci({ sema: 42 }, d.ctx))).not.toContain("dizi olarak");
    zarfOku(await semaTaraAraci({ paketler: "stripe" }, d.ctx)); // tek paket adı tek öğeli dizidir
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("sema_tara_girdi_sinirlari: aşan girdi reddedilir (sessizce kırpılmaz), tarayıcı tavanı altındaki kırpma ayrıdır", async () => {
    const d = yeniDuzen();
    const asiri: Array<[string, unknown, string]> = [
      ["şema metni", { sema: "x".repeat(SEMA_METNI_AZAMI_KARAKTER + 1) }, `en çok ${SEMA_METNI_AZAMI_KARAKTER} karakter`],
      ["tablo sayısı", { sema: Array.from({ length: SEMA_TABLO_AZAMI + 1 }, () => ({ tablo: "t", sutunlar: [] })) }, `en çok ${SEMA_TABLO_AZAMI} öğe`],
      ["tablo adı", { sema: [{ tablo: "t".repeat(SEMA_AD_AZAMI + 1), sutunlar: [] }] }, `en çok ${SEMA_AD_AZAMI} karakter`],
      ["sütun adı", { sema: [{ tablo: "t", sutunlar: [{ ad: "a".repeat(SEMA_AD_AZAMI + 1) }] }] }, `en çok ${SEMA_AD_AZAMI} karakter`],
      ["sütun türü", { sema: [{ tablo: "t", sutunlar: [{ ad: "a", tur: "a".repeat(SEMA_AD_AZAMI + 1) }] }] }, `en çok ${SEMA_AD_AZAMI} karakter`],
      ["paket adedi", { paketler: Array.from({ length: PAKET_ADEDI_AZAMI + 1 }, () => "a") }, `en çok ${PAKET_ADEDI_AZAMI} öğe`],
      ["paket adı", { paketler: ["a".repeat(PAKET_AD_AZAMI + 1)] }, `en çok ${PAKET_AD_AZAMI} karakter`],
    ];
    for (const [ad, girdi, parca] of asiri) {
      const metin = hataMetni(await semaTaraAraci(girdi, d.ctx));
      expect(metin, ad).toContain(parca);
    }
    // sınırın tam üstündeki (kabul edilen) girdi geçer
    const sinirda = await tara(d, { sema: [{ tablo: "t", sutunlar: [{ ad: "a".repeat(SEMA_AD_AZAMI) }] }], paketler: ["a".repeat(PAKET_AD_AZAMI)] });
    expect(sinirda.durum).toBe("sonuc_var");
    expect(SEMA_LISTE_SUTUN_AZAMI).toBeGreaterThan(5000); // girdi sınırı tarayıcının kırpma tavanının (5.000) üstünde: kırpma ile ret ayrı
  });

  test("sema_tara_toplam_sutun_siniri: tablo başına değil TOPLAM sütun sayısı sınırlanır (M-2)", async () => {
    const d = yeniDuzen();
    const tablo = (n: number, ad: string) => ({ tablo: ad, sutunlar: Array.from({ length: n }, (_, i) => ({ ad: `c${i}` })) });
    // 3 x 10.000 = 30.000: her tablo tek başına sınırın altında ama toplam aşıyor
    const metin = hataMetni(await semaTaraAraci({ sema: [tablo(10_000, "a"), tablo(10_000, "b"), tablo(10_000, "c")] }, d.ctx));
    expect(metin).toContain(`toplam sütun sayısı en çok ${SEMA_LISTE_SUTUN_AZAMI} olabilir`);
    expect(metin).toMatch(/^Geçersiz girdi: sema: /);
    // tam sınırda kabul (tarayıcı kendi tavanında kırpar, bu ayrı bir uyarıdır)
    const sinirda = await tara(d, { sema: [tablo(10_000, "a"), tablo(10_000, "b")] });
    expect(sinirda.uyari).toContain("girdi_kirpildi"); // tarayıcı tavanı (5.000 sütun): GİRDİ kırpması, çıktı kırpması (yanit_kirpildi) değil
    expect(sinirda.uyari).not.toContain("yanit_kirpildi");
    expect(notlar(sinirda)).toMatch(/girdi_kirpildi: şema ya da paket listesi tarayıcının boyut tavanını aştığı için yalnız tavana kadar olan kısmı tarandı \(taranan: \d+ tablo, 5000 sütun, 0 paket\)/);
    expect(uyumSonucu(sinirda).sema_taranan!.sutun).toBe(5000);
    // sınırın bir üstü reddedilir
    hataMetni(await semaTaraAraci({ sema: [tablo(10_000, "a"), tablo(10_000, "b"), tablo(1, "c")] }, d.ctx));
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("sema_tara_profil_birlesimi: verilen alan kazanır, çelişki söylenir, katkı kaynağıyla gelir", async () => {
    const d = yeniDuzen();
    const ddl = "CREATE TABLE musteri (email text, saglik_raporu text, ogrenci_no int); CREATE TABLE urun (urun_adi text);";
    const z = await tara(
      d,
      { sema: ddl, paketler: ["stripe", "@sentry/node"], profil: { sektor: "saas", kisisel_veri: "bilinmiyor", yurt_disi_aktarim: false, cocuk_kullanici: false } }, // iki yurt dışı paket: katkı kesin (R2 M-4: tek paket "bilinmiyor" olurdu)
      kaynak([
        kural({ kimlik: "kvkk.t.ozel_nitelikli", tetik: { ozel_nitelikli_veri: true } }),
        kural({ kimlik: "kvkk.t.kisisel", tetik: { kisisel_veri: true } }),
        kural({ kimlik: "kvkk.t.aktarim", tetik: { yurt_disi_aktarim: true } }),
      ]),
    );
    const s = uyumSonucu(z);
    // birleşik profil: bilinmiyor → doldu; eksik → doldu; verilen (false) kazandı
    expect(s.profil).toEqual({ sektor: "saas", kisisel_veri: true, ozel_nitelikli_veri: true, yurt_disi_aktarim: false, cocuk_kullanici: false });
    // motor birleşik profille çalıştı
    expect(s.yukumlulukler.map((r) => r.kimlik).sort()).toEqual(["kvkk.t.kisisel", "kvkk.t.ozel_nitelikli"]);
    expect(z.uyari).toContain("profil_sema_celisiyor:yurt_disi_aktarim");
    expect(z.uyari).not.toContain("profil_sema_celisiyor:kisisel_veri");
    expect(z.uyari).not.toContain("profil_sema_celisiyor:cocuk_kullanici"); // taramanın 'bilinmiyor' katkısı verilen false'u geçersiz kılmaz, çelişki sayılmaz
    expect(notlar(z)).toMatch(/profil_sema_celisiyor:yurt_disi_aktarim: verilen profil değeri taramanın bulgusuyla çelişiyor; verilen değer kullanıldı/);

    const katki = Object.fromEntries((s.profil_katkisi ?? []).map((k) => [k.alan, k]));
    expect(Object.keys(katki).sort()).toEqual(["cocuk_kullanici", "kisisel_veri", "ozel_nitelikli_veri", "yurt_disi_aktarim"]);
    expect(katki["kisisel_veri"]).toMatchObject({ deger: true, verilen: "bilinmiyor", uygulandi: true, celisiyor: false });
    expect(katki["ozel_nitelikli_veri"]).toMatchObject({ deger: true, verilen: null, uygulandi: true, celisiyor: false });
    expect(katki["yurt_disi_aktarim"]).toMatchObject({ deger: true, verilen: false, uygulandi: false, celisiyor: true });
    expect(katki["cocuk_kullanici"]).toMatchObject({ deger: "bilinmiyor", verilen: false, uygulandi: false, celisiyor: false });
    // kaynak izlenebilir: sütun/paket yeri ve güven
    expect(katki["ozel_nitelikli_veri"]!.kaynaklar).toEqual([{ yer: "musteri.saglik_raporu", guven: "yuksek" }]);
    expect(katki["yurt_disi_aktarim"]!.kaynaklar).toEqual([{ yer: "paket:stripe", guven: "yuksek" }, { yer: "paket:@sentry/node", guven: "orta" }]);
    expect(katki["cocuk_kullanici"]!.kaynaklar.map((k) => k.yer)).toEqual(["musteri.ogrenci_no"]);
    expect(katki["kisisel_veri"]!.kaynak_sayisi).toBe(5); // email, saglik_raporu, ogrenci_no, paket:stripe, paket:@sentry/node
    expect(katki["kisisel_veri"]!.kaynaklar.length).toBeLessThanOrEqual(KATKI_KAYNAGI_AZAMI);
    // yüksek güven önce
    const guvenler = katki["kisisel_veri"]!.kaynaklar.map((k) => k.guven);
    expect(guvenler).toEqual([...guvenler].sort((a, b) => (a === b ? 0 : a === "yuksek" ? -1 : 1)));
  });

  test("sema_tara_profil_katkisi: profil verilmezse tarama profili kurar; katkı yoksa alan açılmaz", async () => {
    const d = yeniDuzen();
    const z = await tara(d, { sema: "CREATE TABLE a (email text)" });
    expect(uyumSonucu(z).profil).toEqual({ kisisel_veri: true });
    expect(uyumSonucu(z).profil_katkisi).toHaveLength(1);
    expect(z.sorgu).toEqual({ sema: { bicim: "metin", karakter: "CREATE TABLE a (email text)".length }, profil_verildi: false });

    const bos = await tara(d, { sema: "CREATE TABLE a (urun_adi text, fiyat int)" });
    expect(uyumSonucu(bos).profil).toEqual({});
    expect(uyumSonucu(bos).profil_katkisi).toEqual([]);
  });

  test("sema_tara_cikti: taranan, sessizlik notu, sutun_bulunamadi, paket_bulunamadi", async () => {
    const d = yeniDuzen();
    const z = await tara(d, { sema: "CREATE TABLE a (urun_adi text, fiyat int); CREATE TABLE b (stok int)" });
    const s = uyumSonucu(z);
    expect(s.sema_taranan).toEqual({ tablo: 2, sutun: 3, paket: 0 });
    expect(s.sema_isaretleri).toEqual([]); // işaret yok
    expect(notlar(z)).toContain(SESSIZLIK_NOTU);
    expect(notlar(z)).toContain("sessizlik bulgu değildir");
    expect(notlar(z)).toContain("taranan: 2 tablo, 3 sütun, 0 paket; 0 işaret.");
    expect(Object.keys(s).some((a) => /uygun|compliant/i.test(a))).toBe(false);
    expect(z.uyari).toContain("hukuki_gorus_degildir");

    // okunacak sütun yok → sutun_bulunamadi (işaret yokluğu ile 'hiçbir şey okunmadı' ayrışır)
    const okunmadi = await tara(d, { sema: "SELECT 1" });
    expect(okunmadi.uyari).toEqual(expect.arrayContaining(["sutun_bulunamadi", "ayristirma_kismi"]));
    expect(uyumSonucu(okunmadi).sema_taranan).toEqual({ tablo: 0, sutun: 0, paket: 0 });
    expect(notlar(okunmadi)).toContain("ayristirma_kismi: yalnız basit CREATE TABLE ile ALTER TABLE … ADD COLUMN okunur; RENAME, MODIFY ve öbür değişiklikler TARANMAZ.");
    expect(SEMA_TARA_TANIMI.description).toContain("ALTER TABLE … ADD COLUMN okunur; RENAME, MODIFY ve öbür değişiklikler TARANMAZ.");
    // girdi alanının açıklaması da söyler: yoksa ajan göç dosyasını göndermez
    const sozlesme = JSON.parse(readFileSync(join(KOK, "contract", "araclar.json"), "utf-8")) as { araclar: { name: string; inputSchema: Json }[] };
    const semaAciklamasi = JSON.stringify(sozlesme.araclar.find((x) => x.name === "sema_tara")!.inputSchema);
    expect(semaAciklamasi).toContain("DDL metni (yalnız basit CREATE TABLE ve ALTER TABLE … ADD COLUMN; en çok ");
    expect(semaAciklamasi).toContain("sema ya da paketler zorunludur. Yalnız sütun ADLARI sınıflanır; tur KULLANILMAZ.");

    const paketsiz = await tara(d, { paketler: [] });
    expect(paketsiz.uyari).toContain("paket_bulunamadi");
    expect(paketsiz.uyari).not.toContain("sutun_bulunamadi"); // şema verilmedi: sütun uyarısı yok
    expect(uyumSonucu(paketsiz).sema_taranan).toEqual({ tablo: 0, sutun: 0, paket: 0 });

    // her iki girdi de boş
    const ikisi = await tara(d, { sema: "", paketler: [] });
    expect(ikisi.uyari).toEqual(expect.arrayContaining(["sutun_bulunamadi", "paket_bulunamadi"]));
  });

  test("sema_tara_paketler: yurt_disi_dogrulanmadi uyarısı ve not; false 'aktarım yok' değildir", async () => {
    const d = yeniDuzen();
    const z = await tara(d, { paketler: ["iyzipay", "stripe", "ollama", "@netgsm/sms"] });
    const s = uyumSonucu(z);
    expect(z.uyari).toEqual(expect.arrayContaining(["yurt_disi_dogrulanmadi:iyzipay", "yurt_disi_dogrulanmadi:@netgsm/sms"]));
    expect(z.uyari).not.toContain("yurt_disi_dogrulanmadi:ollama");
    expect(z.uyari).not.toContain("yurt_disi_dogrulanmadi:stripe");
    const iyzi = s.sema_isaretleri!.find((i) => i.yer === "paket:iyzipay")!;
    expect(iyzi).toMatchObject({ yurt_disi: false, dogrulanmadi: true });
    expect(s.sema_isaretleri!.find((i) => i.yer === "paket:stripe")).toMatchObject({ yurt_disi: true, dogrulanmadi: null });
    expect(notlar(z)).toMatch(/false 'yurt dışına aktarım yok' anlamına GELMEZ/);
    expect(notlar(z)).toContain("iyzipay");
    expect(s.sema_taranan).toEqual({ tablo: 0, sutun: 0, paket: 4 });
    // yalnız stripe yurt dışı (TEK yurt dışı paket işareti kesin değildir, R2 M-4): yurt_disi_aktarim "bilinmiyor"; 4 paket işareti kisisel_veri'yi kesin yapar
    expect(s.profil).toEqual({ kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" });
  });

  test("sema_tara_cikti_siniri: çok işaret kırpılır, öncelik özel niteliklide, sayılar ve sınıf dağılımı notta, taranan ve katkı hepsini sayar", async () => {
    const d = yeniDuzen();
    const sutunlar = [
      ...Array.from({ length: SEMA_ISARETI_CIKTI_AZAMI + 50 }, (_, i) => ({ ad: `email_${i}` })),
      { ad: "saglik_raporu" }, // sıralamada EN SONDA ama özel nitelikli: kırpmada elenmez
    ];
    const z = await tara(d, { sema: [{ tablo: "t", sutunlar }], paketler: ["stripe"] });
    const s = uyumSonucu(z);
    const toplam = SEMA_ISARETI_CIKTI_AZAMI + 50 + 1 + 1; // email_* + saglik_raporu + paket:stripe
    expect(s.sema_isaretleri).toHaveLength(SEMA_ISARETI_CIKTI_AZAMI);
    expect(s.sema_isaretleri!.map((i) => i.yer)).toEqual(expect.arrayContaining(["t.saglik_raporu", "paket:stripe"])); // özel nitelikli ve yurt dışı paket önce
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(z.uyari).not.toContain("girdi_kirpildi");
    expect(notlar(z)).toContain(`${toplam} işaretten ${SEMA_ISARETI_CIKTI_AZAMI}'i listelendi`);
    expect(notlar(z)).toContain(`${toplam - SEMA_ISARETI_CIKTI_AZAMI}'i listelenmedi`);
    expect(notlar(z)).toMatch(/1 özel nitelikli, 1 yurt dışı paket/);
    expect(notlar(z)).toMatch(/sınıf dağılımı: iletisim \d+/);
    expect(s.sema_taranan!.sutun).toBe(SEMA_ISARETI_CIKTI_AZAMI + 51);
    expect(s.profil_katkisi!.find((k) => k.alan === "kisisel_veri")!.kaynak_sayisi).toBe(toplam);
    expect(s.profil_katkisi!.find((k) => k.alan === "kisisel_veri")!.kaynaklar).toHaveLength(KATKI_KAYNAGI_AZAMI);
    // listelenenler girdi sırasında
    const yerler = s.sema_isaretleri!.map((i) => i.yer);
    const sira = (y: string): number => (y === "t.saglik_raporu" ? 10_000 : y.startsWith("paket:") ? 10_001 : Number(y.split("_")[1]));
    expect(yerler.map(sira)).toEqual([...yerler.map(sira)].sort((a, b) => a - b));
  });

  test("sema_tara_yanit_boyutu: 1000 işaret ve uzun ad listesi yanıtı hedefin altında tutar", async () => {
    const d = yeniDuzen();
    const sutunlar = Array.from({ length: 1000 }, (_, i) => ({ ad: i % 10 === 0 ? `saglik_raporu_${i}` : `email_${i}` }));
    const paketler = ["iyzipay", "netgsm", "@netgsm/sms", "paytr", "iletimerkezi", "craftgate", "@craftgate/craftgate", "stripe", "@sentry/node", "posthog-js"];
    const z = await tara(d, { sema: [{ tablo: "musteri", sutunlar }], paketler });
    const bayt = new TextEncoder().encode(JSON.stringify(z)).length;
    expect(uyumSonucu(z).sema_taranan!.sutun).toBe(1000);
    expect(uyumSonucu(z).sema_isaretleri!.length).toBeLessThanOrEqual(SEMA_ISARETI_CIKTI_AZAMI);
    expect(bayt).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });

  test("sema_tara_tablo_listesi_ve_tur_kullanilmaz", async () => {
    const d = yeniDuzen();
    // `tur` okunur ama eşleştirmede kullanılmaz (M-1): aynı ad, farklı tür → aynı sonuç
    const a = await tara(d, { sema: [{ tablo: "t", sutunlar: [{ ad: "tckn", tur: "varchar(11)" }, { ad: "urun_adi", tur: "email" }] }] });
    const b = await tara(d, { sema: [{ tablo: "t", sutunlar: [{ ad: "tckn" }, { ad: "urun_adi" }] }] });
    expect(uyumSonucu(a).sema_isaretleri).toEqual(uyumSonucu(b).sema_isaretleri);
    expect(uyumSonucu(a).sema_isaretleri!.map((i) => i.yer)).toEqual(["t.tckn"]);
    expect(SEMA_TARA_TANIMI.description).toMatch(/tur okunur ama kullanılmaz/);
    expect(SEMA_TARA_TANIMI.description).toMatch(/sessizlik bulgu değildir/);
    expect(SEMA_TARA_TANIMI.description).toMatch(/ayristirma_kismi.*SET, INSERT, COMMIT/s);
  });
});

// ========================================================================================
// günlük gizliliği
// ========================================================================================

describe("günlük: girdi hiçbir yere yazılmaz", () => {
  test("girdi_gunluge_yazilmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("1", "5651", "Örnek Kanun")]));

    // uyum_kontrol: profil değerleri
    zarfOku(await uyumKontrol({ profil: { calisan_sayisi: 424242, yillik_bilanco_tl: 987654321, sunucu_ulkeleri: ["IS"], sektor: "oyun", log_tutma: true }, isaretci: true }, d.ctx)); // işaretçi araması açık: günlük satırı üretir
    // sema_tara: sütun, tablo ve paket adları + şema metni
    zarfOku(
      await semaTaraAraci(
        { sema: "CREATE TABLE musteri_gizli_tablo_xyz (gizli_email_sutunu_xyz text, tckn_gizli_xyz text)", paketler: ["gizli-paket-sdk-xyz@1.2.3"], profil: { calisan_sayisi: 111222 } },
        d.ctx,
      ),
    );
    zarfOku(await semaTaraAraci({ sema: [{ tablo: "liste_gizli_tablo_xyz", sutunlar: [{ ad: "gizli_telefon_xyz" }] }] }, d.ctx));
    // geçersiz girdiler
    await uyumKontrol({ profil: { kisisel_veri: "gizli-deger-998877" } }, d.ctx);
    await semaTaraAraci({ sema: "x", paketler: ["gizli-paket-998877"], ekstra_gizli_998877: 1 }, d.ctx);

    const gunluk = gunlukMetni();
    for (const gizli of ["424242", "987654321", "gizli", "xyz", "998877", "111222", "musteri_", "CREATE TABLE", "IS", "oyun"]) expect(gunluk, gizli).not.toContain(`"${gizli}"`);
    for (const gizli of ["424242", "987654321", "gizli", "xyz", "998877", "111222", "musteri_", "CREATE TABLE"]) expect(gunluk, gizli).not.toContain(gizli);
    // araçların kendisi günlük yazmaz; satırlar yalnız federasyon katmanının işaretçi aramasına ait `parca` kayıtlarıdır (kova, kaynak, işlem, süre: girdi değil)
    const satirlar = gunluk.split("\n").filter(Boolean).map((s) => JSON.parse(s) as Record<string, unknown>);
    expect(satirlar.length).toBeGreaterThan(0);
    for (const satir of satirlar) {
      expect(Object.keys(satir).sort()).toEqual(["islem", "kaynak", "kova", "olay", "sure_ms", "zaman"]);
      expect(satir["olay"]).toBe("parca");
    }
    expect(fetchGozcusu).not.toHaveBeenCalled();
  });

  test("girdi_gunluge_yazilmaz: beklenmeyen hata yalnız {zaman, olay, islem} yazar", async () => {
    const d = yeniDuzen();
    const patlayan = { ...d.ctx };
    Object.defineProperty(patlayan, "saat", {
      get() {
        throw new Error("gizli-profil-degeri-424242 musteri_gizli_tablo");
      },
    });
    const sonuc = await uyumKontrol({ profil: { calisan_sayisi: 424242 } }, patlayan);
    const metin = hataMetni(sonuc);
    expect(metin).not.toMatch(/424242|gizli/);
    const sema = await semaTaraAraci({ sema: "CREATE TABLE musteri_gizli_tablo (tckn text)" }, patlayan);
    expect(hataMetni(sema)).not.toMatch(/gizli|musteri/);

    const satirlar = gunlukMetni().split("\n").filter(Boolean);
    expect(satirlar).toHaveLength(2);
    expect(JSON.parse(satirlar[0]!)).toEqual({ zaman: expect.any(String), olay: "arac_hatasi", islem: "uyum_kontrol" });
    expect(JSON.parse(satirlar[1]!)).toEqual({ zaman: expect.any(String), olay: "arac_hatasi", islem: "sema_tara" });
    expect(gunlukMetni()).not.toMatch(/424242|gizli|musteri|tckn/);
  });

  test("girdi_gunluge_yazilmaz: bozuk katalog istisnası araç düzeyinde değer yansıtmaz", async () => {
    const d = yeniDuzen();
    // motor bozuk bir kuralda fırlatır (zod geçerli; tetik tanınmayan bir şekil): zarf fonksiyonu fırlatır, araç sarmalayıcısı `guvenli` ile sarar
    const bozuk = kaynak([structuredClone(AKTARIM)]); // KOPYA: paylaşılan AKTARIM sabitini bozmak sonraki testleri (sıra bağımlı) çökertir
    (bozuk.katalog.kurallar[0] as unknown as { tetik: unknown }).tetik = { bilinmeyen_biçim: "gizli-tetik-5566" };
    await expect(uyumKontrolZarfi(d.ctx, { profil: { calisan_sayisi: 424242 } }, bozuk)).rejects.toThrow();
    expect(gunlukMetni()).toBe("");
  });
});

// ========================================================================================
// araç sözleşmesi
// ========================================================================================

describe("araç sözleşmesi", () => {
  test("arac_sayisi_kayittan_gelir", () => {
    const sozlesme = JSON.parse(readFileSync(join(KOK, "contract", "araclar.json"), "utf-8")) as { araclar: { name: string; inputSchema: Json }[] };
    // Beklenen sayı elle yazılmaz: kapının gerçekten kaydettiği araçlardır.
    const kayitli: string[] = [];
    araclariKaydet({ registerTool: (ad: string) => kayitli.push(ad), registerResource: () => undefined } as unknown as McpServer, { env: {} as Env, manifestler: gercekManifestler });
    expect(sozlesme.araclar.map((a) => a.name)).toEqual(kayitli.sort());
    expect(sozlesme.araclar).toHaveLength(24); // sayı bilerek değişir: README, `araclar/index.ts` ve yayın notları da güncellenir
    expect(sozlesme.araclar.map((a) => a.name)).toEqual(expect.arrayContaining(["uyum_kontrol", "sema_tara"]));
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const a = sozlesme.araclar.find((x) => x.name === ad)!;
      expect(a.inputSchema.type).toBe("object");
      expect(a.inputSchema.additionalProperties).toBe(false);
    }
    const kontrolSemasi = sozlesme.araclar.find((x) => x.name === "uyum_kontrol")!.inputSchema;
    expect(kontrolSemasi.required).toEqual(["profil"]);
    expect(Object.keys(kontrolSemasi.properties.profil.properties).sort()).toEqual([...PROFIL_ALANLARI].sort());
    expect(kontrolSemasi.properties.profil.additionalProperties).toBe(false);
    const semaSemasi = sozlesme.araclar.find((x) => x.name === "sema_tara")!.inputSchema;
    expect(Object.keys(semaSemasi.properties).sort()).toEqual(["isaretci", "paketler", "profil", "sema"]);
    expect(Object.keys(kontrolSemasi.properties).sort()).toEqual(["alanlar", "isaretci", "kimlikler", "profil", "sorular"]); // kimlikler: R2 I-1
    expect(semaSemasi.required ?? []).toEqual([]);

    // betik: sözleşme canlı kayıtla birebir
    const sonuc = spawnSync(process.execPath, [join(GATEWAY, "scripts", "araclar-sozlesme.mjs"), "--kontrol"], { cwd: GATEWAY, encoding: "utf-8", timeout: 100_000 });
    expect(sonuc.status, `${sonuc.stdout}\n${sonuc.stderr}`).toBe(0);
  }, 120_000);

  test("yayimlanan_sema_ya_da_paketler_ister (M-4): zod ile aynı kural JSON Şemada da ifade edilir; üst düzeyde anyOf/oneOf/allOf yok", () => {
    const sozlesme = JSON.parse(readFileSync(join(KOK, "contract", "araclar.json"), "utf-8")) as { araclar: { name: string; inputSchema: Json }[] };
    const sema = sozlesme.araclar.find((x) => x.name === "sema_tara")!.inputSchema;
    // Claude API araç şemalarının en üst düzeyinde anyOf/oneOf/allOf kabul etmez: kısıt `not` ile ifade edilir
    for (const anahtar of ["anyOf", "oneOf", "allOf"]) expect(sema, anahtar).not.toHaveProperty(anahtar);
    expect(sema.not).toBeDefined();
    const { $schema: _taslak, ...govde } = sema; // araç şemaları draft-07 bildirir; Ajv2020 kümesi onu tanımaz, kısıtlar aynıdır
    const dogrula = new Ajv2020({ strict: false, allErrors: true }).compile(govde);
    // yayımlanan şema ile zod aynı girdileri kabul/reddeder (en az biri: sema ya da paketler)
    const vakalar: Array<[string, unknown]> = [
      ["boş", {}],
      ["yalnız profil", { profil: { kisisel_veri: true } }],
      ["yalnız isaretci", { isaretci: false }],
      ["sema metni", { sema: "CREATE TABLE a (x int)" }],
      ["boş sema metni", { sema: "" }],
      ["tablo listesi", { sema: [{ tablo: "a", sutunlar: [{ ad: "x" }] }] }],
      ["paketler", { paketler: ["stripe"] }],
      ["boş paketler", { paketler: [] }],
      ["ikisi", { sema: "x", paketler: [] }],
      ["ikisi ve profil", { sema: "x", paketler: [], profil: { sektor: "saas" }, isaretci: true }],
    ];
    for (const [ad, girdi] of vakalar) {
      expect(dogrula(girdi), `${ad}: JSON Şema ${JSON.stringify(dogrula.errors)}`).toBe(SemaTaraGirdisi.safeParse(girdi).success);
    }
    expect(dogrula({})).toBe(false);
    expect(dogrula({ paketler: [] })).toBe(true);
  });

  test("yayimlanan_semada_buyuk_enum_yok (M-5): ülke kodu listesi pattern ile ifade edilir, sözleşme küçük kalır", () => {
    const sozlesme = JSON.parse(readFileSync(join(KOK, "contract", "araclar.json"), "utf-8")) as { araclar: { name: string; inputSchema: Json }[] };
    const enumlar: number[] = [];
    const gez = (d: unknown): void => {
      if (Array.isArray(d)) return void d.forEach(gez);
      if (d === null || typeof d !== "object") return;
      for (const [k, v] of Object.entries(d)) {
        if (k === "enum" && Array.isArray(v)) enumlar.push(v.length);
        gez(v);
      }
    };
    for (const a of sozlesme.araclar) gez(a.inputSchema);
    expect(Math.max(0, ...enumlar)).toBeLessThanOrEqual(BUYUK_ENUM_ESIGI); // 249'luk liste hiçbir araç şemasında satır içi değil
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const profil = sozlesme.araclar.find((x) => x.name === ad)!.inputSchema.properties.profil;
      for (const alan of ["kullanici_ulkeleri", "sunucu_ulkeleri"]) {
        const dal = profil.properties[alan].anyOf.find((x: Json) => x.type === "array");
        expect(dal.items, `${ad}.${alan}`).toEqual({ type: "string", pattern: "^[A-Z]{2}$" });
        expect(dal.maxItems).toBe(249);
        // Görev 9: biçimi yalnız kullanici_ulkeleri anlatır, sunucu_ulkeleri ona gönderir (bayt bütçesi)
        if (alan === "kullanici_ulkeleri") expect(profil.properties[alan].description).toMatch(/ISO 3166-1 alpha-2/);
        else expect(profil.properties[alan].description).toBe("Biçim kullanici_ulkeleri ile aynı.");
      }
      // Şema turu: yapı sınırı AÇIKLAMALAR HARİÇ ölçülür (alan açıklamaları hukuki çerçeveyi taşır ve bilerek uzundur; toplam tavan "şema turu" bloğunda ayrıca sınanır)
      const aciklamasiz = JSON.stringify(sozlesme.araclar.find((x) => x.name === ad)!.inputSchema, (anahtar, deger: unknown) => (anahtar === "description" && typeof deger === "string" ? undefined : deger));
      expect(baytSayisi(aciklamasiz), ad).toBeLessThan(5_500); // (S-M1: tel BAYTI, karakter değil; yapı sınırı yalnız burada sınanır) profil alanları (tur 2: +5, şema turu: +5) büyüdükçe esneyen üst sınır; satır içi 249'luk liste iki alanda ≈ +3 KB eklerdi (önce ≈ 6 KB)
    }
    // sunucu tarafı doğrulama aynen sürer: kayıtlı olmayan kod pattern'e uysa da reddedilir
    expect(ProfilGirdisi.safeParse({ sunucu_ulkeleri: ["ZZ"] }).success).toBe(false);
    expect(ProfilGirdisi.safeParse({ sunucu_ulkeleri: ["DE", "TR"] }).success).toBe(true);
  });

  test("araclar_kaydi: iki araç, salt okunur anotasyonlu, tanım şemalarıyla", () => {
    const kayitlar: Array<{ ad: string; yapilandirma: Json }> = [];
    const sahte = {
      registerTool: (ad: string, yapilandirma: Json) => {
        kayitlar.push({ ad, yapilandirma });
        return {};
      },
      tool: (ad: string, ...kalan: unknown[]) => {
        kayitlar.push({ ad, yapilandirma: kalan });
        return {};
      },
    };
    uyumAraclariniKaydet(sahte as never, { env: {} as never, manifestler: gercekManifestler });
    expect(kayitlar.map((k) => k.ad)).toEqual(["uyum_kontrol", "sema_tara"]);
    for (const k of kayitlar) expect(k.yapilandirma.annotations).toMatchObject({ readOnlyHint: true, idempotentHint: true }); // hiçbir şey yazmaz
    expect(kayitlar[0]!.yapilandirma.description).toBe(ARAC_ONEKI + UYUM_KONTROL_TANIMI.description);
    expect(kayitlar[1]!.yapilandirma.description).toBe(ARAC_ONEKI + SEMA_TARA_TANIMI.description);
    expect(UYUM_KONTROL_TANIMI.sema).toBeDefined();
    expect(UYUM_KONTROL_TANIMI.description).toMatch(/KARAR VERMEZ/);
    expect(UYUM_KONTROL_TANIMI.description).toMatch(/BOŞ LİSTE bir bulgu değildir/);
    expect(UYUM_KONTROL_TANIMI.description).toMatch(/ÇÖZÜLMEDİ/);
    expect(UYUM_KONTROL_TANIMI.description).toContain("'uygundur' ya da 'yükümlülük yok' demez"); // yalnız olumsuzlama
  });

  test("gecerli_uyum_fikstürü_json_semaya_uyar", () => {
    const fiks = JSON.parse(readFileSync(join(KOK, "contract", "fixtures", "zarf", "gecerli_uyum.json"), "utf-8")) as unknown;
    expect(Zarf.safeParse(fiks).success).toBe(true);
    expect(zarfDogrula(fiks), JSON.stringify(zarfDogrula.errors)).toBe(true);
  });

  test("zaman: sahte saat kullanılır (yanıt zamanı sahte saatten)", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: {} }, kaynak([]));
    expect(z.sorgu_yorumu).toBeDefined();
    expect(istanbulZamani(d.saat.now)).toBeTruthy();
    expect(JSON.stringify(z)).toContain(istanbulZamani(d.saat.now).slice(0, 10));
  });
});

// ========================================================================================
// dayanak bağlantısı (I-1): yalnız tertip ya da açık resmi_link'ten; numaradan tahmin yok
// ========================================================================================

describe("dayanak bağlantısı ve istisnalar", () => {
  const PROFIL = { kisisel_veri: true };
  const bag = (r: { dayanaklar: Array<{ tr_uri: string; resmi_link: string | null }> }): Array<string | null> => r.dayanaklar.map((x) => x.resmi_link);
  const kanun = (no: string, ek: Record<string, unknown> = {}) => ({ ...dayanak(`tr://kanun/${no}/m1`), tertip: undefined, ...ek });

  test("tertipsiz_kanun_dayanagi_numaradan_baglanti_uretmez_null_ve_not", async () => {
    const d = yeniDuzen();
    // eski sezgi 3000 üstünü tertip 5 sayıyordu: 3201, 4760, 5846 (FSEK), 6551 gibi numaralar yanlış kanuna bağlanırdı
    const k = kural({ kimlik: "kvkk.t.tertipsiz", tetik: { kisisel_veri: true }, dayanaklar: ["3201", "4760", "5846", "6551", "6698", "818"].map((no) => kanun(no)) });
    const z = await kontrol(d, { profil: PROFIL }, kaynak([k]));
    const r = uyumSonucu(z).yukumlulukler[0]!;
    expect(bag(r)).toEqual([null, null, null, null, null, null]);
    expect(notlar(z)).toMatch(/resmi_link: 6 dayanak için kaynak sitesi bağlantısı kurulamadı \(null; katalogda dayanak tertip ya da resmi_link taşımıyor, numaradan tahmin edilmez\); metin için mevzuat_getir\(tr_uri\) kullanın\./);
  });

  test("tertipli_dayanak_icin_baglanti_tertipten_kurulur_ayni_numara_farkli_tertip", async () => {
    const d = yeniDuzen();
    const k = kural({ kimlik: "kvkk.t.tertipli", tetik: { kisisel_veri: true }, dayanaklar: [kanun("3201", { tertip: "3" }), kanun("3201", { tertip: "5" }), kanun("6698", { tertip: "5" })] });
    const z = await kontrol(d, { profil: PROFIL }, kaynak([k]));
    expect(bag(uyumSonucu(z).yukumlulukler[0]!)).toEqual([
      "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=3201&MevzuatTur=1&MevzuatTertip=3",
      "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=3201&MevzuatTur=1&MevzuatTertip=5",
      "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5",
    ]);
    expect(notlar(z)).not.toMatch(/resmi_link:/); // hepsi kuruldu: not yok
  });

  test("acik_resmi_link_oncelikli_gecersizi_null_kanun_disi_tur_icin_tek_yol", async () => {
    const d = yeniDuzen();
    const acik = "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5";
    const yonetmelik = { ...dayanak("tr://yonetmelik/12345"), resmi_link: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=12345&MevzuatTur=7&MevzuatTertip=5" };
    const k = kural({
      kimlik: "kvkk.t.acik_link",
      tetik: { kisisel_veri: true },
      dayanaklar: [kanun("6698", { tertip: "3", resmi_link: acik }), yonetmelik, { ...dayanak("tr://yonetmelik/9"), tertip: "5" }],
    });
    const z = await kontrol(d, { profil: PROFIL }, kaynak([k]));
    expect(bag(uyumSonucu(z).yukumlulukler[0]!)).toEqual([acik, yonetmelik.resmi_link, null]); // tertip kanun dışı türde bağlantı üretmez
    expect(notlar(z)).toMatch(/resmi_link: 1 dayanak için/);
  });

  test("yanitta_tertip_ve_kuraldaki_resmi_link_alani_yok_yalniz_cozulmus_resmi_link", async () => {
    const d = yeniDuzen();
    const k = kural({ kimlik: "kvkk.t.alanlar", tetik: { kisisel_veri: true }, dayanaklar: [kanun("6698", { tertip: "5" })] });
    const z = await kontrol(d, { profil: PROFIL }, kaynak([k]));
    const dy = uyumSonucu(z).yukumlulukler[0]!.dayanaklar[0]!;
    expect(Object.keys(dy).sort()).toEqual(["alinti", "dogrulama_kaynagi", "dogrulama_tarihi", "metin_sha256", "resmi_link", "tr_uri"]);
    expect(JSON.stringify(z)).not.toMatch(/"tertip"\s*:/); // alan adı yanıtta yok (not metni "tertip" sözcüğünü içerebilir)
  });

  test("yabanci_sunucuya_resmi_link_yanita_gitmez_katalog_bellekte_yanlis_kurulsa_bile", async () => {
    const d = yeniDuzen();
    // `Kural.parse` bunu zaten reddeder; araç katmanı yine de savunur: katalog doğrulamasız (elle) kurulursa yabancı bağlantı null olur
    const kotu = { ...kural({ kimlik: "kvkk.t.kotu_link", tetik: { kisisel_veri: true } }) };
    kotu.dayanaklar = [{ ...dayanak("tr://kanun/6698/m1"), resmi_link: "https://mevzuat.gov.tr.evil.example/x" } as never];
    const z = await kontrol(d, { profil: PROFIL }, { ...kaynak([]), katalog: { katalog_surumu: "0123456789ab", kurallar: [kotu] } });
    expect(bag(uyumSonucu(z).yukumlulukler[0]!)).toEqual([null]);
    expect(JSON.stringify(z)).not.toContain("evil.example");
  });

  test("istisnalar_yanita_dayanaklari_ve_resmi_linkiyle_gelir_yoksa_bos_dizi", async () => {
    const d = yeniDuzen();
    const istisna = { dayanak: kanun("6698", { tertip: "5" }), ozet: "TEST istisna özeti" };
    const kosullu = kural({ kimlik: "kvkk.t.kosullu_istisnali", tetik: { odeme_alma: true }, istisnalar: [istisna] });
    const k = [kural({ kimlik: "kvkk.t.istisnali", tetik: { kisisel_veri: true }, istisnalar: [istisna, { dayanak: kanun("3201"), ozet: "bağlantısız" }] }), kural({ kimlik: "kvkk.t.istisnasiz", tetik: { kisisel_veri: true } }), kosullu];
    const z = await kontrol(d, { profil: PROFIL }, kaynak(k));
    const s = uyumSonucu(z);
    const [istisnali, istisnasiz] = s.yukumlulukler;
    expect(istisnali!.istisnalar).toHaveLength(2);
    expect(istisnali!.istisnalar[0]).toEqual({
      ozet: "TEST istisna özeti",
      dayanak: { ...dayanak("tr://kanun/6698/m1"), tertip: undefined, resmi_link: "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5" },
    });
    expect(istisnali!.istisnalar[1]!.dayanak.resmi_link).toBeNull(); // tertipsiz istisna dayanağı da tahmin edilmez
    expect(istisnasiz!.istisnalar).toEqual([]);
    expect(s.kosullu[0]!.istisnalar).toHaveLength(1);
    expect(s.kosullu[0]!.istisnalar[0]!.dayanak.resmi_link).toContain("MevzuatNo=6698");
    // bağlantısız sayısı istisna dayanaklarını da sayar: tertipsiz istisna dayanağı 1
    expect(notlar(z)).toMatch(/resmi_link: 1 dayanak için/);
    expect(JSON.stringify(z)).not.toMatch(/"tertip"\s*:/); // alan adı yanıtta yok (not metni "tertip" sözcüğünü içerebilir)
  });

  test("istisna_dayanagi_bayatsa_kural_bayat_uyarisi", async () => {
    const d = yeniDuzen();
    const eski = { dayanak: { ...kanun("6698", { tertip: "5" }), dogrulama_tarihi: "2026-01-01" }, ozet: "eski doğrulamalı istisna" };
    const z = await kontrol(d, { profil: PROFIL }, kaynak([kural({ kimlik: "kvkk.t.bayat_istisna", tetik: { kisisel_veri: true }, istisnalar: [eski] })]));
    expect(uyumSonucu(z).yukumlulukler[0]!.bayat).toBe(true);
    expect(z.uyari).toContain("bayat_kural:kvkk.t.bayat_istisna");
  });

  test("gomulu_katalogdaki_kvkk_dayanaklarinin_hepsi_tertipli_baglantisi_kurulur", async () => {
    const d = yeniDuzen();
    const g = gomuluUyumKaynagi();
    const z = await kontrol(d, { profil: { kisisel_veri: true, veri_isleme_rolu: "her_ikisi", yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme" }, isaretci: false }, g);
    const s = uyumSonucu(z);
    const dayanaklar = [...s.yukumlulukler, ...s.kosullu].flatMap((r) => r.dayanaklar);
    expect(dayanaklar.length).toBeGreaterThan(0);
    for (const dy of dayanaklar) expect(dy.resmi_link, dy.tr_uri).toBe("https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5");
  });
});

// ========================================================================================
// N-M4: kayıtlı profil değerinin katalogda kuralı yoksa yanıt bunu söyler ("kapsamda kural yok"); kapsama varsayılmaz
// ========================================================================================

describe("kapsamda_kural_yok: aktarım yolu, Kurul izni, internet hizmet rolü ve ticari ileti kanalı (düzeltme turu 2, N-M4)", () => {
  const KAPSAMSIZ = /kapsamda_kural_yok: ([^:\n]+): profilde bildirilen/;
  /** Notun adını verdiği `alan=değer` çiftleri (yoksa boş). */
  const kapsamsizlar = (z: Zarf): string[] => {
    const e = KAPSAMSIZ.exec(notlar(z));
    return e === null ? [] : e[1]!.split(", ");
  };
  const AKTARIM_YOLU = kural({ kimlik: "kvkk.t.yol_standart", tetik: { tum: [{ yurt_disi_aktarim: true }, { aktarim_dayanagi: "standart_sozlesme" }] } });
  const YOL_LISTESI = kural({ kimlik: "kvkk.t.yol_liste", tetik: { alan: "aktarim_dayanagi", icinde: ["acik_riza", "arizi"] } });
  const YOL_DEGIL = kural({ kimlik: "kvkk.t.yol_degil", tetik: { tum: [{ yurt_disi_aktarim: true }, { degil: { aktarim_dayanagi: "taahhutname" } }] } });
  const YOL_TASLAK = kural({ kimlik: "kvkk.t.yol_taslak", durum: "taslak", celiski_taramasi: "yapilmadi", tetik: { aktarim_dayanagi: "yeterlilik_karari" }, dayanaklar: [{ ...dayanak(), metin_sha256: null, dogrulama_tarihi: null, dogrulama_kaynagi: null }] });
  const KANAL = kural({ kimlik: "ticari_ileti.t.kanal", alan: "ticari_ileti", tetik: { alan: "ticari_ileti", icinde: ["sms", "eposta"] } });
  const ROL = kural({ kimlik: "internet.t.rol", alan: "internet", tetik: { alan: "internet_hizmet_rolleri", icinde: ["yer_saglayici"] } });
  const KURUL_IZNI = kural({ kimlik: "kvkk.t.kurul_izni", tetik: { tum: [{ yurt_disi_aktarim: true }, { aktarim_kurul_izni: true }] } });
  const YOL_CIFT_DEGIL = kural({ kimlik: "kvkk.t.yol_cift_degil", tetik: { degil: { degil: { aktarim_dayanagi: "baglayici_sirket_kurallari" } } } }); // çift olumsuzlama = olumlu
  const KATALOG = [AKTARIM_YOLU, YOL_LISTESI, YOL_DEGIL, YOL_TASLAK, KANAL, ROL, KURUL_IZNI, YOL_CIFT_DEGIL];

  test("kapsayan_kural_varsa_not_yok_yoksa_deger_adiyla_soylenir", async () => {
    const d = yeniDuzen();
    const k = kaynak(KATALOG);
    const tek = async (profil: Record<string, unknown>): Promise<string[]> => kapsamsizlar(await kontrol(d, { profil: { yurt_disi_aktarim: true, ...profil }, isaretci: false }, k));
    // eşitlik, icinde ve çift olumsuzlama (olumlu) altındaki değerler kapsanır
    for (const yol of ["standart_sozlesme", "acik_riza", "arizi", "baglayici_sirket_kurallari"]) expect(await tek({ aktarim_dayanagi: yol }), yol).toEqual([]);
    // hiçbir kuralın tetiğini SAĞLAYAN koşulda geçmeyenler adıyla söylenir: taslak kural kapsamaz (taslak hiçbir zaman dönmez); YALNIZ degil altında geçen değer de kapsanmış sayılmaz
    // (degil{taahhutname} taahhütname DIŞINDAKİ her yolda tetiklenir; taahhütname için yazılmış bir kural değildir; R3-M4)
    for (const yol of ["kamu_kurumlari_anlasmasi", "yeterlilik_karari", "taahhutname"]) expect(await tek({ aktarim_dayanagi: yol }), yol).toEqual([`aktarim_dayanagi=${yol}`]);
    expect(await tek({ aktarim_kurul_izni: true })).toEqual([]);
    expect(await tek({ ticari_ileti: ["sms", "push", "mesajlasma_uygulamasi"] })).toEqual(["ticari_ileti=push", "ticari_ileti=mesajlasma_uygulamasi"]);
    // R3-M4 eski beklentisi (aynı kanal/rol birden çok kez yazılsa da notta bir kez geçer) R2 M-7 ile DEĞİŞTİ: dizi alanlarında tekrar artık girdi hatasıdır (kabul edilen girdide tekrar zaten yoktur)
    for (const profil of [{ ticari_ileti: ["push", "push"] }, { internet_hizmet_rolleri: ["sosyal_ag_saglayici", "sosyal_ag_saglayici"] }]) {
      expect(hataMetni(await uyumKontrol({ profil: { yurt_disi_aktarim: true, ...profil }, isaretci: false }, d.ctx))).toContain("aynı değer birden çok kez yazılamaz");
    }
    expect(await tek({ internet_hizmet_rolleri: ["sosyal_ag_saglayici"] })).toEqual(["internet_hizmet_rolleri=sosyal_ag_saglayici"]);
    expect(await tek({ internet_hizmet_rolleri: ["yer_saglayici", "sosyal_ag_saglayici", "erisim_saglayici"] })).toEqual(["internet_hizmet_rolleri=sosyal_ag_saglayici", "internet_hizmet_rolleri=erisim_saglayici"]);
    // hepsi birlikte: tek not, profil alan sırasıyla
    expect(await tek({ aktarim_dayanagi: "kamu_kurumlari_anlasmasi", ticari_ileti: ["push"], internet_hizmet_rolleri: ["toplu_kullanim_saglayici"] })).toEqual([
      "aktarim_dayanagi=kamu_kurumlari_anlasmasi",
      "internet_hizmet_rolleri=toplu_kullanim_saglayici",
      "ticari_ileti=push",
    ]);
  });

  test("not_kapsama_varsaymaz: ne_yukumluluk_yok_ne_uygundur_denir_ve_sozlesme_degismez", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: true, aktarim_dayanagi: "kamu_kurumlari_anlasmasi" }, isaretci: false }, kaynak(KATALOG));
    const not = notlar(z);
    expect(kapsamsizlar(z)).toEqual(["aktarim_dayanagi=kamu_kurumlari_anlasmasi"]);
    expect(not).toContain("katalogda doğrulanmış (taslak olmayan) hiçbir kuralın tetiğinde geçmiyor");
    expect(not).toContain("ilgili yükümlülük bulunmadığı anlamına gelmez");
    expect(not).toContain("mevzuat_getir");
    expect(not).not.toMatch(/uygundur|compliant/i);
    expect(z.uyari).toContain("hukuki_gorus_degildir");
    // `degil: taahhutname` kuralı bu profilde tetiklenir ama kamu_kurumlari_anlasmasi'nı ayırt etmez: tetiklenmesi kapsama sayılmaz
    expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik)).toContain("kvkk.t.yol_degil");
  });

  test("aktarim_olmayan_ya_da_bilinmeyen_degerlerde_not_yok", async () => {
    const d = yeniDuzen();
    const k = kaynak(KATALOG);
    const tek = async (profil: Record<string, unknown>): Promise<string[]> => kapsamsizlar(await kontrol(d, { profil, isaretci: false }, k));
    expect(await tek({ yurt_disi_aktarim: false, aktarim_dayanagi: "kamu_kurumlari_anlasmasi", aktarim_kurul_izni: true })).toEqual([]); // aktarım yok: yol/izin sorusu doğmaz
    expect(await tek({ aktarim_dayanagi: "bilinmiyor", aktarim_kurul_izni: "bilinmiyor", ticari_ileti: "bilinmiyor", internet_hizmet_rolleri: "bilinmiyor" })).toEqual([]);
    expect(await tek({ yurt_disi_aktarim: true, aktarim_kurul_izni: false })).toEqual([]);
    expect(await tek({ ticari_ileti: [], internet_hizmet_rolleri: [] })).toEqual([]);
    expect(await tek({})).toEqual([]);
    // aktarım bilinmiyorsa (alan yok) yol sorusu hâlâ sorulur: açıkça false olmadıkça aktarım olabilir
    expect(await tek({ aktarim_dayanagi: "kamu_kurumlari_anlasmasi" })).toEqual(["aktarim_dayanagi=kamu_kurumlari_anlasmasi"]);
    expect(await tek({ yurt_disi_aktarim: "bilinmiyor", aktarim_kurul_izni: true, ticari_ileti: ["push"] })).toEqual(["ticari_ileti=push"]); // Kurul izni kapsanıyor (KURUL_IZNI kuralı)
  });

  test("gercek_katalog: not tam olarak katalogda (taslak olmayan kural tetiğinde) geçmeyen değerleri adlandırır", async () => {
    const d = yeniDuzen();
    // bağımsız hesap (motorun tetikDegerleri'nden ayrı): düğüm ağacında tek sayıda degil altındaki değerler sayılmaz
    const olumluDegerler = (t: unknown, olumlu: boolean, hedef: Set<string>): void => {
      if (t === null || typeof t !== "object") return;
      const o = t as Record<string, unknown>;
      if ("alan" in o) {
        if (olumlu && Array.isArray(o["icinde"])) for (const x of o["icinde"]) hedef.add(`${String(o["alan"])}=${String(x)}`);
        return;
      }
      for (const [anahtar, deger] of Object.entries(o)) {
        if (anahtar === "tum" || anahtar === "herhangi") for (const c of deger as unknown[]) olumluDegerler(c, olumlu, hedef);
        else if (anahtar === "degil") olumluDegerler(deger, !olumlu, hedef);
        else if (olumlu && anahtar !== "her_zaman") hedef.add(`${anahtar}=${String(deger)}`); // her_zaman bir alan değeri değildir (şema turu)
      }
    };
    const kapsananlar = new Set<string>();
    for (const k of gercek.katalog.kurallar) if (k.durum !== "taslak") olumluDegerler(k.tetik, true, kapsananlar);
    const kapsandi = (alan: string, deger: string): boolean => kapsananlar.has(`${alan}=${deger}`);
    const sorular: Array<[string, string, Record<string, unknown>]> = [
      ...AKTARIM_DAYANAKLARI.map((v): [string, string, Record<string, unknown>] => ["aktarim_dayanagi", v, { aktarim_dayanagi: v }]),
      ...INTERNET_HIZMET_ROLLERI.map((v): [string, string, Record<string, unknown>] => ["internet_hizmet_rolleri", v, { internet_hizmet_rolleri: [v] }]),
      ...TICARI_ILETI_KANALLARI.map((v): [string, string, Record<string, unknown>] => ["ticari_ileti", v, { ticari_ileti: [v] }]),
    ];
    let kapsamsizAdet = 0;
    for (const [alan, deger, profil] of sorular) {
      const z = await kontrol(d, { profil: { yurt_disi_aktarim: true, ...profil }, isaretci: false }, gercek);
      const beklenen = kapsandi(alan, deger) ? [] : [`${alan}=${deger}`];
      expect(kapsamsizlar(z), `${alan}=${deger}`).toEqual(beklenen);
      kapsamsizAdet += beklenen.length;
    }
    expect(kapsamsizAdet).toBeGreaterThan(0); // en az bir değerin kapsamı eksik (not mekanizması gerçek katalogla sınanıyor)
    const izin = await kontrol(d, { profil: { yurt_disi_aktarim: true, aktarim_kurul_izni: true }, isaretci: false }, gercek);
    const izinKapsandi = kapsananlar.has("aktarim_kurul_izni=true");
    expect(kapsamsizlar(izin)).toEqual(izinKapsandi ? [] : ["aktarim_kurul_izni=true"]);
  });

  test("R3-M5: kaldırılmış aktarim_dayanagi değeri (kurul_izni_ciddi_zarar) hata iletisinde KALDIRILDI der ve aktarim_kurul_izni'ni gösterir; diğer geçersiz değerler genel iletide kalır", async () => {
    const d = yeniDuzen();
    const beklenen = /profil\.aktarim_dayanagi: 'kurul_izni_ciddi_zarar' değeri KALDIRILDI: 6698 m\.9\/9 .*aktarim_kurul_izni: true/s;
    expect(hataMetni(await uyumKontrol({ profil: { aktarim_dayanagi: "kurul_izni_ciddi_zarar" } }, d.ctx))).toMatch(beklenen);
    expect(hataMetni(await semaTaraAraci({ paketler: ["stripe"], profil: { aktarim_dayanagi: "kurul_izni_ciddi_zarar" } }, d.ctx))).toMatch(beklenen);
    // yalnız o sabit dize: başka geçersiz değer genel iletiyi alır ve girilen değeri YANSITMAZ
    const baska = hataMetni(await uyumKontrol({ profil: { aktarim_dayanagi: "kurul_izni_baska" } }, d.ctx));
    expect(baska).toContain("profil.aktarim_dayanagi: geçersiz değer");
    expect(baska).not.toContain("KALDIRILDI");
    expect(baska).not.toContain("kurul_izni_baska");
    // yeni boolean alan kabul edilir
    expect(uyumSonucu(await kontrol(d, { profil: { yurt_disi_aktarim: true, aktarim_dayanagi: "standart_sozlesme", aktarim_kurul_izni: true }, isaretci: false })).profil).toMatchObject({ aktarim_kurul_izni: true });
  });

  test("not_yanit_butcesini_asmaz_ve_sema_tara_ayni_notu_verir", async () => {
    const d = yeniDuzen();
    const profil = { yurt_disi_aktarim: true, aktarim_dayanagi: "kamu_kurumlari_anlasmasi", aktarim_kurul_izni: true, ticari_ileti: [...TICARI_ILETI_KANALLARI], internet_hizmet_rolleri: [...INTERNET_HIZMET_ROLLERI] };
    const k = kaynak([]); // boş katalog: hiçbir değer kapsanmaz
    for (const z of [await kontrol(d, { profil, isaretci: false }, k), await tara(d, { sema: [{ tablo: "t", sutunlar: [{ ad: "email" }] }], profil, isaretci: false }, k)]) {
      expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(kapsamsizlar(z)).toHaveLength(12); // 1 + 1 + 5 + 5; hepsi adıyla (liste kısaltılmaz: profil sınırı onu zaten ≤ 12 yapar)
    }
  });
});

// ========================================================================================
// N-M5: rol kuralları (veri_isleme_rolu × kisisel_veri) GERÇEK katalogla sabitlenir (kurallar.json ↔ YAML tazeliği testi tek başına yetmez)
// Tur 3 (a78e916): iki rol kuralı (müşterek sorumluluk, rol ayrımı) YALNIZ kisisel_veri:true ile tetiklenir (rol ne olursa olsun); veri SORUMLUSUNA özgü kurallar
// (ilgili kişi hakları, işleme şartları, açık rıza …) tum[kisisel_veri:true, degil{veri_isleme_rolu:isleyen}] taşır: rol yok/bilinmiyor → koşullu, isleyen → hiçbiri.
// ========================================================================================

describe("gerçek katalog: veri işleme rolü kuralları, rol × kisisel_veri matrisi (düzeltme turu 3, N-M5)", () => {
  const MUSTEREK = "kvkk.veri_guvenligi.veri_isleyen_musterek_sorumluluk";
  const ROL_AYRIMI = "kvkk.veri_sorumlusu.rol_ayrimi";
  const ROL_KURALLARI = [MUSTEREK, ROL_AYRIMI];
  /**
   * Veri sorumlusuna özgü kurallar: kimlikleri AÇIKÇA listelenir (R4-M2). Tetik eşitliğiyle seçmek, tetiği bozulan (ör. rol koşulu kaybolan) bir kuralı matristen SESSİZCE düşürürdü;
   * burada böyle bir kural "tetik biçimi yanlış" diye açıkça başarısız olur. Katalog değişince (yeni/kalkan/taslağa dönen kural) liste de açıkça güncellenir; ilgili test bunu söyler.
   */
  const SORUMLUYA_OZGU = [
    "kvkk.ilgili_kisi.basvuru_sonuclandirma",
    "kvkk.ilgili_kisi.haklar",
    "kvkk.ilgili_kisi.kurula_sikayet",
    "kvkk.imha.sebeplerin_ortadan_kalkmasi",
    "kvkk.isleme.isleme_sartlari",
    "kvkk.isleme.mesru_menfaat_sarti",
    "kvkk.isleme.sozlesme_sarti",
    "kvkk.kurul_inceleme.bilgi_belge_gonderme",
    "kvkk.kurul_inceleme.karar_yerine_getirme",
    "kvkk.riza.acik_riza_nitelikleri",
    "kvkk.veri_ihlali.bildirim_en_kisa_surede",
  ];
  const SORUMLU_TETIGI = { tum: [{ kisisel_veri: true }, { degil: { veri_isleme_rolu: "isleyen" } }] };
  /**
   * SEÇMELİ işleme şartı kuralları (Ş13, task-9-kararlar.md): aynı rol/kisisel_veri kapısına ek olarak `isleme_sartlari` içinde ilgili şart aranır. Her projeye "yükümlülük" olarak dönmezler:
   * proje şartı seçtiğini bildirirse yükümlülük, alan bilinmiyorsa koşullu [isleme_sartlari], başka şart seçilmişse hiçbiri. Bu üç kimliğin tetiği AÇIKÇA (kasıtlı olarak) farklıdır.
   */
  const ISLEME_SARTI_KURALLARI: Record<string, string> = {
    "kvkk.isleme.mesru_menfaat_sarti": "mesru_menfaat",
    "kvkk.isleme.sozlesme_sarti": "sozlesme",
    "kvkk.riza.acik_riza_nitelikleri": "acik_riza",
  };
  const ISLEME_SARTLARI_TUMU = Object.values(ISLEME_SARTI_KURALLARI);
  const sorumluTetigi = (kimlik: string): unknown =>
    kimlik in ISLEME_SARTI_KURALLARI ? { tum: [...SORUMLU_TETIGI.tum, { alan: "isleme_sartlari", icinde: [ISLEME_SARTI_KURALLARI[kimlik]] }] } : SORUMLU_TETIGI;
  type Hucre = { yuk: string[]; kos: Record<string, string[]> };
  const degerlendir = (profil: Record<string, unknown>, kimlikler: readonly string[]): Hucre => {
    const e = uyumDegerlendir(gercek.katalog, ProjeProfili.parse(profil), { simdi: new Date("2026-12-21T09:00:00Z") });
    return {
      yuk: e.yukumlulukler.map((r) => r.kimlik).filter((k) => kimlikler.includes(k)).sort(),
      kos: Object.fromEntries(e.kosullu.filter((r) => kimlikler.includes(r.kimlik)).map((r) => [r.kimlik, [...r.netlestiren_alanlar].sort()])),
    };
  };
  const hepsi = (kimlikler: readonly string[], alanlar: string[]): Record<string, string[]> => Object.fromEntries(kimlikler.map((k) => [k, alanlar]));
  const YOK: Hucre = { yuk: [], kos: {} };

  test("rol_kurallari_matrisi: kisisel_veri:true ise rol ne olursa olsun iki kural da kesin; false → hiçbiri; bilinmiyor → koşullu [kisisel_veri]", () => {
    for (const kimlik of ROL_KURALLARI) {
      const k = gercek.katalog.kurallar.find((x) => x.kimlik === kimlik);
      expect(k?.durum, kimlik).not.toBe("taslak");
      expect(k?.tetik, kimlik).toEqual({ kisisel_veri: true }); // a78e916: rol artık tetikte değil
    }
    const SIRALI = [...ROL_KURALLARI].sort();
    const roller: Array<[string, Record<string, unknown>]> = [
      ["rol_yok", {}],
      ["rol_bilinmiyor", { veri_isleme_rolu: "bilinmiyor" }],
      ["sorumlu", { veri_isleme_rolu: "sorumlu" }],
      ["isleyen", { veri_isleme_rolu: "isleyen" }],
      ["her_ikisi", { veri_isleme_rolu: "her_ikisi" }],
    ];
    for (const [ad, rol] of roller) {
      expect({ ad: `${ad}_kv_true`, ...degerlendir({ kisisel_veri: true, ...rol }, ROL_KURALLARI) }, ad).toEqual({ ad: `${ad}_kv_true`, yuk: SIRALI, kos: {} });
      expect({ ad: `${ad}_kv_false`, ...degerlendir({ kisisel_veri: false, ...rol }, ROL_KURALLARI) }, ad).toEqual({ ad: `${ad}_kv_false`, ...YOK });
      expect({ ad: `${ad}_kv_bilinmiyor`, ...degerlendir({ kisisel_veri: "bilinmiyor", ...rol }, ROL_KURALLARI) }, ad).toEqual({ ad: `${ad}_kv_bilinmiyor`, yuk: [], kos: hepsi(ROL_KURALLARI, ["kisisel_veri"]) });
    }
  });

  test("R4-M2: sorumluya_ozgu_kimlikler_katalogda_taslak_degil_ve_tetikleri_tam_dogru; rolü anan her taslak olmayan kural listelenmiş (yeni rol kuralı matrissiz kalmaz)", () => {
    const katalogda = new Map(gercek.katalog.kurallar.map((k) => [k.kimlik, k] as const));
    for (const kimlik of SORUMLUYA_OZGU) {
      const k = katalogda.get(kimlik);
      expect(k, `${kimlik}: katalogda yok (liste güncellenmeli)`).toBeDefined();
      expect(k?.durum, `${kimlik}: taslak (matris taslak kuralı sınamaz; listeden çıkarın)`).not.toBe("taslak");
      expect(k?.tetik, `${kimlik}: tetik biçimi değişmiş (rol koşulu kaybolmuş olabilir)`).toEqual(sorumluTetigi(kimlik));
    }
    expect(new Set(SORUMLUYA_OZGU).size).toBe(SORUMLUYA_OZGU.length);
    expect(Object.keys(ISLEME_SARTI_KURALLARI).filter((k) => !SORUMLUYA_OZGU.includes(k))).toEqual([]); // işleme şartı kuralları da rol kapısını taşır
    // katalogda rol alanını tetiğinde anan, taslak olmayan HER kural bu matriste (liste dışı yeni bir rol kuralı sessizce atlanmaz)
    const rolAnanlar = gercek.katalog.kurallar.filter((k) => k.durum !== "taslak" && JSON.stringify(k.tetik).includes("veri_isleme_rolu")).map((k) => k.kimlik).sort();
    expect(rolAnanlar, "katalogda matriste olmayan bir rol kuralı var: SORUMLUYA_OZGU'ya ekleyin ve tetik biçimini sabitleyin").toEqual([...SORUMLUYA_OZGU].sort());
  });

  test("sorumluya_ozgu_kurallar_matrisi: degil{veri_isleme_rolu:isleyen}: rol yok/bilinmiyor → koşullu [rol]; sorumlu/her_ikisi → kesin; isleyen → hiçbiri", () => {
    expect(SORUMLUYA_OZGU.length, "katalogda veri sorumlusuna özgü kural yok: matris boş geçmesin").toBeGreaterThanOrEqual(7);
    expect(SORUMLUYA_OZGU).toEqual(expect.arrayContaining(["kvkk.ilgili_kisi.haklar", "kvkk.isleme.isleme_sartlari", "kvkk.riza.acik_riza_nitelikleri"]));
    const SIRALI = [...SORUMLUYA_OZGU].sort();
    const MATRIS: Array<[string, Record<string, unknown>, Hucre]> = [
      ["rol_yok_kv_true", { kisisel_veri: true }, { yuk: [], kos: hepsi(SORUMLUYA_OZGU, ["veri_isleme_rolu"]) }],
      ["rol_bilinmiyor_kv_true", { kisisel_veri: true, veri_isleme_rolu: "bilinmiyor" }, { yuk: [], kos: hepsi(SORUMLUYA_OZGU, ["veri_isleme_rolu"]) }],
      ["sorumlu_kv_true", { kisisel_veri: true, veri_isleme_rolu: "sorumlu" }, { yuk: SIRALI, kos: {} }],
      ["her_ikisi_kv_true", { kisisel_veri: true, veri_isleme_rolu: "her_ikisi" }, { yuk: SIRALI, kos: {} }],
      ["isleyen_kv_true", { kisisel_veri: true, veri_isleme_rolu: "isleyen" }, YOK],
      ["rol_yok_kv_false", { kisisel_veri: false }, YOK],
      ["rol_bilinmiyor_kv_false", { kisisel_veri: false, veri_isleme_rolu: "bilinmiyor" }, YOK],
      ["sorumlu_kv_false", { kisisel_veri: false, veri_isleme_rolu: "sorumlu" }, YOK],
      ["her_ikisi_kv_false", { kisisel_veri: false, veri_isleme_rolu: "her_ikisi" }, YOK],
      ["isleyen_kv_false", { kisisel_veri: false, veri_isleme_rolu: "isleyen" }, YOK],
      ["kv_bilinmiyor_rol_yok", { kisisel_veri: "bilinmiyor" }, { yuk: [], kos: hepsi(SORUMLUYA_OZGU, ["kisisel_veri", "veri_isleme_rolu"]) }],
      ["kv_bilinmiyor_rol_bilinmiyor", { kisisel_veri: "bilinmiyor", veri_isleme_rolu: "bilinmiyor" }, { yuk: [], kos: hepsi(SORUMLUYA_OZGU, ["kisisel_veri", "veri_isleme_rolu"]) }],
      ["kv_bilinmiyor_sorumlu", { kisisel_veri: "bilinmiyor", veri_isleme_rolu: "sorumlu" }, { yuk: [], kos: hepsi(SORUMLUYA_OZGU, ["kisisel_veri"]) }],
      ["kv_bilinmiyor_her_ikisi", { kisisel_veri: "bilinmiyor", veri_isleme_rolu: "her_ikisi" }, { yuk: [], kos: hepsi(SORUMLUYA_OZGU, ["kisisel_veri"]) }],
      ["kv_bilinmiyor_isleyen", { kisisel_veri: "bilinmiyor", veri_isleme_rolu: "isleyen" }, YOK],
    ];
    // Üç işleme şartı da seçilmiş (isleme_sartlari: acik_riza, sozlesme, mesru_menfaat): işleme şartı kuralları da diğerleri gibi yalnız rol/kisisel_veri kapısına bağlıdır.
    for (const [ad, profil, beklenen] of MATRIS) expect({ ad, ...degerlendir({ ...profil, isleme_sartlari: ISLEME_SARTLARI_TUMU }, SORUMLUYA_OZGU) }, ad).toEqual({ ad, ...beklenen });
  });

  test("isleme_sarti_kurallari_matrisi (Ş13): şart seçilmişse yükümlülük, alan bilinmiyorsa koşullu [isleme_sartlari], başka şart ya da boş dizi → hiçbiri; rol kapısı korunur", () => {
    const UC = Object.keys(ISLEME_SARTI_KURALLARI).sort();
    const DIGER = SORUMLUYA_OZGU.filter((k) => !UC.includes(k)).sort();
    const sorumlu = { kisisel_veri: true, veri_isleme_rolu: "sorumlu" };
    const SATIRLAR: Array<[string, Record<string, unknown>, Hucre]> = [
      // alan yok ya da bilinmiyor: üç kural koşullu, netleştiren yalnız isleme_sartlari
      ["alan_yok", sorumlu, { yuk: DIGER, kos: hepsi(UC, ["isleme_sartlari"]) }],
      ["alan_bilinmiyor", { ...sorumlu, isleme_sartlari: "bilinmiyor" }, { yuk: DIGER, kos: hepsi(UC, ["isleme_sartlari"]) }],
      // yalnız seçilen şartın kuralı doğar; diğer ikisi YOK (kendi şartı seçilmemiş)
      ["yalniz_acik_riza", { ...sorumlu, isleme_sartlari: ["acik_riza"] }, { yuk: [...DIGER, "kvkk.riza.acik_riza_nitelikleri"].sort(), kos: {} }],
      ["yalniz_sozlesme", { ...sorumlu, isleme_sartlari: ["sozlesme"] }, { yuk: [...DIGER, "kvkk.isleme.sozlesme_sarti"].sort(), kos: {} }],
      ["yalniz_mesru_menfaat", { ...sorumlu, isleme_sartlari: ["mesru_menfaat"] }, { yuk: [...DIGER, "kvkk.isleme.mesru_menfaat_sarti"].sort(), kos: {} }],
      ["iki_sart", { ...sorumlu, isleme_sartlari: ["sozlesme", "acik_riza"] }, { yuk: [...DIGER, "kvkk.isleme.sozlesme_sarti", "kvkk.riza.acik_riza_nitelikleri"].sort(), kos: {} }],
      ["baska_sartlar", { ...sorumlu, isleme_sartlari: ["kanun", "hukuki_yukumluluk"] }, { yuk: DIGER, kos: {} }],
      ["bos_dizi", { ...sorumlu, isleme_sartlari: [] }, { yuk: DIGER, kos: {} }],
      // rol kapısı: işleyen → hiçbiri (şart seçilmiş olsa da); rol bilinmiyorsa her iki alan netleştirir
      ["isleyen_sartli", { kisisel_veri: true, veri_isleme_rolu: "isleyen", isleme_sartlari: ["acik_riza"] }, YOK],
      ["isleyen_sart_yok", { kisisel_veri: true, veri_isleme_rolu: "isleyen" }, YOK],
      ["rol_yok_sart_yok", { kisisel_veri: true }, { yuk: [], kos: { ...hepsi(DIGER, ["veri_isleme_rolu"]), ...hepsi(UC, ["isleme_sartlari", "veri_isleme_rolu"]) } }],
      ["rol_yok_sart_secili", { kisisel_veri: true, isleme_sartlari: ["acik_riza"] }, { yuk: [], kos: { ...hepsi(DIGER, ["veri_isleme_rolu"]), "kvkk.riza.acik_riza_nitelikleri": ["veri_isleme_rolu"] } }],
      // kisisel_veri kapısı: false → hiçbiri
      ["kv_false_sartli", { kisisel_veri: false, veri_isleme_rolu: "sorumlu", isleme_sartlari: ["acik_riza"] }, YOK],
      ["kv_bilinmiyor_sart_yok", { kisisel_veri: "bilinmiyor", veri_isleme_rolu: "sorumlu" }, { yuk: [], kos: { ...hepsi(DIGER, ["kisisel_veri"]), ...hepsi(UC, ["isleme_sartlari", "kisisel_veri"]) } }],
    ];
    for (const [ad, profil, beklenen] of SATIRLAR) expect({ ad, ...degerlendir(profil, SORUMLUYA_OZGU) }, ad).toEqual({ ad, ...beklenen });
  });

  test("arac_yanitinda_rol_kurallari: rol kuralları kesin yükümlülükte, sorumluya özgü kurallar rol belirsizken koşullu (netlestiren veri_isleme_rolu); isleyen → hak kuralları yok", async () => {
    const d = yeniDuzen();
    const kimlikleri = (s: ReturnType<typeof uyumSonucu>, tur: "yuk" | "kos"): string[] =>
      tur === "yuk"
        ? [...s.yukumlulukler.map((r) => r.kimlik), ...s.yukumlulukler_ozeti.map((r) => r.kimlik), ...s.yukumlulukler_gruplari.flatMap((g) => g.kimlikler)]
        : [...s.kosullu.map((r) => r.kimlik), ...s.kosullu_ozeti.map((r) => r.kimlik), ...s.kosullu_gruplari.flatMap((g) => g.kimlikler)];
    const yukSayisi = (s: ReturnType<typeof uyumSonucu>): number => s.yukumlulukler.length + s.yukumlulukler_ozeti.length + s.yukumlulukler_gruplari.reduce((t, g) => t + g.sayi, 0);
    const belirsiz = uyumSonucu(await kontrol(d, { profil: { kisisel_veri: true }, alanlar: ["kvkk"], isaretci: false }, gercek));
    expect(kimlikleri(belirsiz, "yuk")).toEqual(expect.arrayContaining(ROL_KURALLARI));
    // koşullu sayısı yanıtta sayi'larla eksiksizdir (kimlik listeleri kırpılabilir); netleştiren alan rol
    const kosSayisi = belirsiz.kosullu.length + belirsiz.kosullu_ozeti.length + belirsiz.kosullu_gruplari.reduce((t, g) => t + g.sayi, 0);
    expect(kosSayisi).toBeGreaterThanOrEqual(SORUMLUYA_OZGU.length);
    const netlestirenler = [...belirsiz.kosullu.flatMap((r) => r.netlestiren_alanlar), ...belirsiz.kosullu_ozeti.flatMap((r) => r.netlestiren_alanlar), ...belirsiz.kosullu_gruplari.flatMap((g) => g.netlestiren_alanlar)];
    expect(netlestirenler).toContain("veri_isleme_rolu");
    const isleyen = uyumSonucu(await kontrol(d, { profil: { kisisel_veri: true, veri_isleme_rolu: "isleyen" }, alanlar: ["kvkk"], isaretci: false }, gercek));
    expect(kimlikleri(isleyen, "yuk")).toEqual(expect.arrayContaining(ROL_KURALLARI));
    expect(kimlikleri(isleyen, "yuk")).not.toContain("kvkk.ilgili_kisi.haklar"); // veri işleyen için veri sorumlusuna özgü hak kuralları tetiklenmez
    expect(kimlikleri(isleyen, "kos")).not.toContain("kvkk.ilgili_kisi.haklar");
    const sorumlu = uyumSonucu(await kontrol(d, { profil: { kisisel_veri: true, veri_isleme_rolu: "sorumlu" }, alanlar: ["kvkk"], isaretci: false }, gercek));
    expect(kimlikleri(sorumlu, "yuk")).toEqual(expect.arrayContaining(ROL_KURALLARI));
    // sorumluya özgü kurallar yükümlülüğe eklenir; işleme şartı kuralları (Ş13) şart bildirilmediği için burada koşulludur (netleştiren: isleme_sartlari)
    expect(yukSayisi(sorumlu)).toBeGreaterThanOrEqual(yukSayisi(isleyen) + SORUMLUYA_OZGU.length - Object.keys(ISLEME_SARTI_KURALLARI).length);
    const sartli = uyumSonucu(await kontrol(d, { profil: { kisisel_veri: true, veri_isleme_rolu: "sorumlu", isleme_sartlari: ISLEME_SARTLARI_TUMU }, alanlar: ["kvkk"], isaretci: false }, gercek));
    expect(yukSayisi(sartli)).toBeGreaterThanOrEqual(yukSayisi(isleyen) + SORUMLUYA_OZGU.length); // şartlar bildirilince hepsi yükümlülük
  });
});

// ========================================================================================
// Tur 3: celiski_taramasi "kismi" (yalnız ikincil kaynaklardan tarandı; canlı Kurul/içtihat taraması yok): yanıt HER yükümlülükte açıkça söyler
// ========================================================================================

describe("celiski_taramasi: kismi (düzeltme turu 3): yanıt tam taramaymış gibi görünmez", () => {
  const NOT = { not: "TEST notu", tr_uri: [] as string[] };
  const KISMI_YUK = kural({ kimlik: "kvkk.t.kismi_yuk", tetik: { kisisel_veri: true }, celiski_taramasi: "kismi", celiski_notu: NOT });
  const KISMI_KOS = kural({ kimlik: "kvkk.t.kismi_kos", tetik: { odeme_alma: true }, celiski_taramasi: "kismi" });
  const TAM_YUK = kural({ kimlik: "kvkk.t.tam_yuk", tetik: { kisisel_veri: true }, celiski_taramasi: "yapildi", celiski_notu: NOT });
  const HIC_YUK = kural({ kimlik: "kvkk.t.hic_yuk", tetik: { kisisel_veri: true }, durum: "kaynak_dogrulandi", celiski_taramasi: "yapilmadi" });
  const KISMI_VERI_YERI = kural({ kimlik: "kamu.t.kismi_veri_yeri", alan: "kamu", tetik: { kamu_kurumu_musterisi: true }, veri_yeri_etkisi: "yurt_ici_zorunlu", celiski_taramasi: "kismi" });
  const KISMI_NOTU = /celiski_taramasi_kismi: (\d+) kuralın çelişki taraması KISMİ \(yalnız ikincil kaynaklardan; canlı Kurul kararı ve içtihat taraması yapılmadı\): (.+?)\. Bu kurallar için/;
  const kismiKimlikler = (z: Zarf): string[] => {
    const e = KISMI_NOTU.exec(notlar(z));
    return e === null ? [] : e[2]!.replace(/ \(\+\d+ daha\)$/, "").split(", ");
  };

  test("incelemeNotu: durum ve tarama düz cümlede; kismi 'canlı Kurul/içtihat taraması yapılmadı' der; yapildi bile çelişki yok demez", () => {
    expect(incelemeNotu("ajan_incelemeli", "kismi")).toBe("ajan incelemeli; hukukçu onaylı değil; çelişki taraması kısmi — canlı Kurul/içtihat taraması yapılmadı");
    // hukukcu_onayli hiçbir yerde iddia edilmez (R2 I-5): motora yine de gelirse "doğrulanamaz; ajan incelemeli gibi ele alın"
    expect(incelemeNotu("hukukcu_onayli", "kismi")).toBe("durum hukukcu_onayli olarak kayıtlı ama gerçek hukukçu onayı bu sistemde doğrulanamaz; ajan incelemeli gibi ele alın; çelişki taraması kısmi — canlı Kurul/içtihat taraması yapılmadı");
    expect(incelemeNotu("kaynak_dogrulandi", "yapilmadi")).toBe("yalnız kaynak doğrulandı; bağımsız hukuki inceleme yok; çelişki taraması yapılmadı");
    expect(incelemeNotu("ajan_incelemeli", "yapildi")).toContain("çelişki bulunmaması kuralın doğruluğu demek değildir");
    for (const durum of ["kaynak_dogrulandi", "ajan_incelemeli", "hukukcu_onayli"]) {
      for (const tarama of ["yapilmadi", "kismi", "yapildi"]) {
        const metin = incelemeNotu(durum, tarama);
        expect(metin, `${durum}/${tarama}`).not.toMatch(/uygundur|compliant|çelişki yok\b/i);
        if (tarama !== "kismi") expect(metin, `${durum}/${tarama}`).not.toContain("kısmi");
      }
    }
  });

  test("tam_kayitlar: her yükümlülük/koşullu/veri yeri kaydı celiski_taramasi ve inceleme_notu taşır; uyarı ve not YALNIZ kısmi kuralları adlandırır", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kisisel_veri: true, odeme_alma: "bilinmiyor" }, alanlar: ["kvkk"], sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([KISMI_YUK, KISMI_KOS, TAM_YUK, HIC_YUK, KISMI_VERI_YERI]));
    const s = uyumSonucu(z);
    const kayit = (kimlik: string) => [...s.yukumlulukler, ...s.kosullu].find((r) => r.kimlik === kimlik)!;
    expect(kayit("kvkk.t.kismi_yuk")).toMatchObject({ durum: "ajan_incelemeli", celiski_taramasi: "kismi", inceleme_notu: "ajan incelemeli; hukukçu onaylı değil; çelişki taraması kısmi — canlı Kurul/içtihat taraması yapılmadı" });
    expect(kayit("kvkk.t.kismi_kos")).toMatchObject({ celiski_taramasi: "kismi", inceleme_notu: expect.stringContaining("çelişki taraması kısmi — canlı Kurul/içtihat taraması yapılmadı") });
    expect(kayit("kvkk.t.tam_yuk").inceleme_notu).toContain("çelişki taraması yapıldı");
    expect(kayit("kvkk.t.tam_yuk").inceleme_notu).not.toContain("kısmi");
    expect(kayit("kvkk.t.hic_yuk")).toMatchObject({ durum: "kaynak_dogrulandi", celiski_taramasi: "yapilmadi", inceleme_notu: "yalnız kaynak doğrulandı; bağımsız hukuki inceleme yok; çelişki taraması yapılmadı" });
    // süzgeç dışı veri yeri gerekçe kuralı: kaydında da (alanlar: ["kvkk"] yüzünden gerekce_kurallari'nda)
    const gerekce = s.veri_yeri!.gerekce_kurallari.find((r) => r.kimlik === "kamu.t.kismi_veri_yeri")!;
    expect(gerekce).toMatchObject({ celiski_taramasi: "kismi", inceleme_notu: expect.stringContaining("çelişki taraması kısmi — canlı Kurul/içtihat taraması yapılmadı") });
    // uyarı + not: üç kısmi kural (yükümlülük, koşullu, veri yeri gerekçesi) adıyla; kismi olmayanlar yok
    expect(z.uyari).toContain("celiski_taramasi_kismi");
    expect(kismiKimlikler(z)).toEqual(["kamu.t.kismi_veri_yeri", "kvkk.t.kismi_kos", "kvkk.t.kismi_yuk"]);
    expect(KISMI_NOTU.exec(notlar(z))![1]).toBe("3");
    expect(notlar(z)).toContain("aleyhte ya da çelişen bir Kurul kararı/içtihat bulunmadığı söylenemez");
  });

  test("kimlikler_verilince_yalniz_istenen_ad_yazilir: istenmeyen kısmi kurallar sayıyla söylenir; istenen kuralın taranmış olduğu sezdirilmez", async () => {
    const d = yeniDuzen();
    const not = async (kimlikler?: string[]): Promise<[string, string]> => {
      const z = await kontrol(d, { profil: { kisisel_veri: true, odeme_alma: "bilinmiyor", kamu_kurumu_musterisi: true }, isaretci: false, ...(kimlikler === undefined ? {} : { kimlikler }) }, kaynak([KISMI_YUK, KISMI_KOS, TAM_YUK, HIC_YUK, KISMI_VERI_YERI]));
      expect(z.uyari, String(kimlikler)).toContain("celiski_taramasi_kismi");
      const [, sayi, adlar] = KISMI_NOTU.exec(notlar(z))!;
      return [sayi!, adlar!];
    };
    const HEPSI = "kamu.t.kismi_veri_yeri, kvkk.t.kismi_kos, kvkk.t.kismi_yuk";
    expect(await not()).toEqual(["3", HEPSI]);
    expect(await not(["kvkk.t.kismi_yuk"])).toEqual(["3", "kvkk.t.kismi_yuk ve istenmeyen 2 kural"]);
    expect(await not(["kvkk.t.tam_yuk", "kvkk.t.kismi_yuk", "kvkk.t.kismi_kos"])).toEqual(["3", "kvkk.t.kismi_kos, kvkk.t.kismi_yuk ve istenmeyen 1 kural"]); // taraması yapılmış kural kısmi sayılmaz
    expect(await not(["kvkk.t.kismi_yuk", "kvkk.t.kismi_kos", "kamu.t.kismi_veri_yeri"])).toEqual(["3", HEPSI]);
    for (const kimlik of ["kvkk.t.tam_yuk", "kvkk.t.katalogda_yok"]) expect(await not([kimlik]), kimlik).toEqual(["3", "istenmeyen 3 kural"]);
  });

  test("hemen_hepsi_kismiyse_ayrik_olan_yazilir: on ad ve «+N daha» yerine", async () => {
    const kismiler = buyukKatalog(54, { kisisel_veri: true }).map((r) => ({ ...r, celiski_taramasi: "kismi" as const }));
    const not = async (kurallar: Kural[]): Promise<string> => (await kontrol(yeniDuzen(), { profil: { kisisel_veri: true }, isaretci: false }, kaynak(kurallar))).sorgu_yorumu.notlar.find((n) => n.startsWith("celiski_taramasi_kismi: "))!;
    expect(KISMI_NOTU.exec(await not(kismiler))!.slice(1)).toEqual(["54", "yanıttaki kuralların hepsi"]);
    expect(KISMI_NOTU.exec(await not([...kismiler, TAM_YUK]))!.slice(1)).toEqual(["54", "kvkk.t.tam_yuk dışında yanıttaki kuralların hepsi"]);
  });

  test("kismi_yoksa_uyari_ve_not_yok", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([TAM_YUK, HIC_YUK]));
    expect(z.uyari).not.toContain("celiski_taramasi_kismi");
    expect(notlar(z)).not.toContain("celiski_taramasi_kismi");
    const bos = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([]));
    expect(bos.uyari).not.toContain("celiski_taramasi_kismi");
  });

  test("ozet_ve_gruplarda: bütçe yüzünden özete/gruba inen kısmi kurallar da özetlerde celiski_taramasi taşır ve notta SAYILIR; hedef aşılmaz (50 kural, her ikinci kural kısmi)", async () => {
    const d = yeniDuzen();
    // 50 kural: özet/grup sınırının (≈ 54–70 kural; notlar ve özetler uzadıkça düşer) güvenle altında ama tam kayda sığmayacak kadar çok. Şema turu inceleme notları (≈ +0,25 KB) 60'ı sınırın üstüne itti.
    const kurallar = buyukKatalog(50, { kisisel_veri: true }).map((r, i) => (i % 2 === 0 ? { ...r, celiski_taramasi: "kismi" as const } : r));
    const toplamKismi = kurallar.filter((r) => r.celiski_taramasi === "kismi").length;
    for (const z of [await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(kurallar)), await tara(d, { sema: [{ tablo: "t", sutunlar: [{ ad: "email" }] }], profil: { kisisel_veri: true }, isaretci: false }, kaynak(kurallar))]) {
      const s = uyumSonucu(z);
      expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(s.yukumlulukler_ozeti.length + s.yukumlulukler_gruplari.length, "bütçe yükümlülükleri özetlemeli").toBeGreaterThan(0);
      for (const o of s.yukumlulukler_ozeti) expect(o.celiski_taramasi, o.kimlik).toBe(kurallar.find((r) => r.kimlik === o.kimlik)!.celiski_taramasi);
      for (const r of s.yukumlulukler) expect(r.inceleme_notu, r.kimlik).toContain(kurallar.find((x) => x.kimlik === r.kimlik)!.celiski_taramasi === "kismi" ? "kısmi" : "yapıldı");
      // not: TÜM kısmi kuralların sayısı (özet/grup/tam fark etmez) ve en çok 10 kimlik + "(+N daha)"
      expect(z.uyari).toContain("celiski_taramasi_kismi");
      expect(Number(KISMI_NOTU.exec(notlar(z))![1])).toBe(toplamKismi);
      expect(notlar(z)).toMatch(new RegExp(`\\(\\+${toplamKismi - 10} daha\\)`));
      // özet/tam kayıt varken ek cümle yok: grup yok (50 kural özetlenir)
      expect(s.yukumlulukler_gruplari.length + s.kosullu_gruplari.length).toBe(0);
      expect(notlar(z)).not.toMatch(/Bunlardan \d+'i alan gruplarında/);
    }
  });

  test("R4-M4: gruba inen kısmi kurallar için nota ek cümle (kural başına alan yok; adı geçmeyenin taraması tam sayılamaz) ve sayı doğru; eski 'her kuralın alanı yazar' cümlesi yok", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(120, { kisisel_veri: true }).map((r, i) => (i % 2 === 0 ? { ...r, celiski_taramasi: "kismi" as const } : r));
    const toplamKismi = kurallar.filter((r) => r.celiski_taramasi === "kismi").length;
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(topla(s.yukumlulukler_gruplari), "bu katalogda yükümlülükler gruplanır").toBeGreaterThan(0);
    // gruptaki kısmi sayısı = toplam kısmi − (tam kayıtta ve özette görünenler)
    const gorunenKismi = [...s.yukumlulukler, ...s.yukumlulukler_ozeti].filter((r) => r.celiski_taramasi === "kismi").length;
    const gruptaKismi = toplamKismi - gorunenKismi;
    expect(gruptaKismi).toBeGreaterThan(0);
    const n = notlar(z);
    expect(Number(KISMI_NOTU.exec(n)![1])).toBe(toplamKismi);
    expect(n).toMatch(new RegExp(`Bunlardan ${gruptaKismi}'i alan gruplarında`));
    expect(n).toContain("gruplar kural başına celiski_taramasi taşımaz");
    expect(n).toContain("adı geçmeyen gruplu bir kuralın çelişki taramasının tam olduğu söylenemez");
    // durumun hangi alanda yazdığı genel nottadır; kısmi notu yinelemez (yinelediği 97 bayt bir kuralın tam metnini düşürüyordu)
    expect(z.sorgu_yorumu.notlar.filter((x) => x.includes("tam kayıtta celiski_taramasi ve inceleme_notu, özette celiski_taramasi alanına bakın"))).toEqual([z.sorgu_yorumu.notlar[0]]);
    expect(n).not.toContain("alanı durumu yazar");
    expect(n).not.toContain("her kuralın celiski_taramasi ve inceleme_notu alanları durumu yazar");
  });
});

// ========================================================================================
// Minör turu: R3-M1 (kademeli gruplama), R3-M2 (3. taban ve kırpma döngüsü), N-M2 (not metni)
// ========================================================================================

describe("R3-M2: tabanSec ve terfiEt (3. taban ve terfi sonrası kırpma döngüsü) birim testleri", () => {
  const HEDEF = YANIT_BAYT_HEDEFI;

  test("tabanSec: ilk sığan taban seçilir; sıkı tabanlar yalnız öncekiler sığmayınca ölçülür", () => {
    const boyutlar: Record<string, number> = { a: HEDEF + 10, b: HEDEF + 1, c: HEDEF - 1 };
    const denenen: string[] = [];
    const s = tabanSec(["a", "b", "c"], (t) => (denenen.push(t), t), (t) => boyutlar[t]!, HEDEF);
    expect(s).toEqual({ secim: "c", cikti: "c", boyut: HEDEF - 1, sigdi: true });
    expect(denenen).toEqual(["a", "b", "c"]); // 3. (en sıkı) taban yalnız ilk ikisi aşınca denenir
    // ilk taban sığarsa ötekiler hiç kurulmaz
    const yalniz: string[] = [];
    expect(tabanSec(["a", "b", "c"], (t) => (yalniz.push(t), t), () => HEDEF, HEDEF)).toMatchObject({ secim: "a", boyut: HEDEF, sigdi: true }); // tam hedefe eşit sığar
    expect(yalniz).toEqual(["a"]);
    // ikinci taban sığıyor
    expect(tabanSec(["a", "b", "c"], (t) => t, (t) => (t === "a" ? HEDEF + 1 : 100), HEDEF)).toMatchObject({ secim: "b", boyut: 100, sigdi: true });
  });

  test("tabanSec: hiçbiri sığmazsa en sıkı taban ve sigdi=false (çağıran yanit_hedefi_asildi söyler)", () => {
    const s = tabanSec(["a", "b", "c"], (t) => t, (t) => ({ a: HEDEF + 900, b: HEDEF + 500, c: HEDEF + 1 })[t]!, HEDEF);
    expect(s).toEqual({ secim: "c", cikti: "c", boyut: HEDEF + 1, sigdi: false });
    expect(() => tabanSec([], (t: string) => t, () => 0, HEDEF)).toThrow(RangeError);
  });

  test("terfiEt: tahmin (fark) marjı aşılınca gerçek ölçüm terfileri GERİ ALIR; öncelik sırası bozulmaz (son terfi ilk çıkar)", () => {
    // 40 aday, tahmini ek bayt 400; gerçekte her terfi 1000 bayt (tahmin 600 düşük: BUTCE_MARJI'ni aşar)
    const adaylar = Array.from({ length: 40 }, (_, i) => ({ kimlik: `k${String(i).padStart(2, "0")}`, fark: 400 }));
    const gercek = (tam: ReadonlySet<string>): number => 10_000 + tam.size * 1000;
    const s = terfiEt(adaylar, 10_000, HEDEF, 512, gercek);
    expect(s.boyut).toBeLessThanOrEqual(HEDEF);
    expect(s.boyut).toBe(gercek(s.tam));
    // tahminle önce 34 aday eklenir (10000 + 400k + 912 ≤ 24576), ölçüm 44000 görür ve 14 tanesi (sondakiler) geri alınır
    expect([...s.tam]).toEqual(adaylar.slice(0, 14).map((a) => a.kimlik));
    expect(s.tam.size).toBe(14);
  });

  test("terfiEt: tahmin doğruysa kırpma yok; sığmayan ilk adayda durulur (daha küçük sonraki aday öne geçmez); hiç yer yoksa hiçbiri", () => {
    const adaylar = [{ kimlik: "a", fark: 3000 }, { kimlik: "b", fark: 12_000 }, { kimlik: "c", fark: 100 }];
    const tahminOlcer = (tam: ReadonlySet<string>): number => 10_000 + adaylar.filter((a) => tam.has(a.kimlik)).reduce((t, a) => t + a.fark, 0);
    const s = terfiEt(adaylar, 10_000, HEDEF, 512, tahminOlcer);
    expect([...s.tam]).toEqual(["a"]); // a: 10000+3000+512 ≤ hedef; b: 13000+12000+512 > 24576 → durulur; c (100) b'yi atlayıp öne geçmez
    expect(s.boyut).toBe(13_000);
    // ölçüm adayların gerçek baytını saymalıdır: durulan aday artık gerçek yanıtla denenir (B9), sabit dönen bir ölçüm "sığıyor" derdi
    const dar = terfiEt(adaylar, HEDEF - 100, HEDEF, 512, (tam) => tahminOlcer(tam) - 10_000 + HEDEF - 100);
    expect(dar.tam.size).toBe(0);
    expect(dar.boyut).toBe(HEDEF - 100);
  });

  test("terfiEt: tahmin sınırında eşitlik (kullanilan + fark + marj === hedef) tahminle, bir bayt fazlası ölçülerek alınır (B9); gerçek sınır hedeftir: eşitlik sığar, bir bayt fazlası sığmaz", () => {
    const dene = (fark: number): { tam: string[]; tahminle: string[]; boyut: number; olcum: number } => {
      let olcum = 0;
      const s = terfiEt([{ kimlik: "a", fark }], 10_000, HEDEF, 512, (t) => (olcum++, 10_000 + (t.has("a") ? fark : 0)));
      return { tam: [...s.tam], tahminle: [...s.tahminle], boyut: s.boyut, olcum };
    };
    const tahminSiniri = HEDEF - 10_000 - 512;
    expect(dene(tahminSiniri)).toEqual({ tam: ["a"], tahminle: ["a"], boyut: HEDEF - 512, olcum: 1 });
    expect(dene(tahminSiniri + 1)).toEqual({ tam: ["a"], tahminle: [], boyut: HEDEF - 511, olcum: 2 });
    expect(dene(HEDEF - 10_000)).toEqual({ tam: ["a"], tahminle: [], boyut: HEDEF, olcum: 2 });
    expect(dene(HEDEF - 10_000 + 1)).toEqual({ tam: [], tahminle: [], boyut: 10_000, olcum: 2 });
  });
});

describe("R3-M2: 3. taban entegrasyonu (künyeler sıfırlanır)", () => {
  test("gerekçe kuralları büyüdükçe 2. taban (konu başına 1 künye) sığmaz, 3. taban (künye 0) sığar: yanit_hedefi_asildi yok; daha da büyüyünce açıkça söylenir; hiçbir kural düşmez", async () => {
    let ucuncuTaban = 0;
    let asilan = 0;
    for (let n = 36; n <= 66; n++) { // R2 I-1: özetler büyüdü (+≈65 bayt), pencere aşağı kaydı (eski aralık 50..66)
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", arama(Array.from({ length: 3 }, (_, i) => bedestenMevzuat(String(i), String(5651 + i), "A".repeat(300)))));
      const kurallar = buyukKatalog(n, { kisisel_veri: true }, { veri_yeri_etkisi: "serbest" });
      const z = await kontrol(d, { profil: { kisisel_veri: true, log_tutma: true, odeme_alma: true, ticari_ileti: ["sms"] }, sorular: ["veri_nerede_durabilir"], isaretci: true }, kaynak(kurallar));
      const s = uyumSonucu(z);
      expect(s.veri_yeri!.gerekce, `n=${n}`).toHaveLength(n); // hiçbir kural düşmez
      if (z.uyari.includes("yanit_hedefi_asildi")) {
        asilan++;
        expect(baytSayisi(z), `n=${n}`).toBeGreaterThan(YANIT_BAYT_HEDEFI);
      } else {
        expect(baytSayisi(z), `n=${n}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
        if (s.isaretciler.length === 0) ucuncuTaban++; // künye 0: yalnız 3. tabanda olur (2. tabanda konu başına 1 künye kalır)
      }
    }
    expect(ucuncuTaban, "3. taban hiç seçilmedi: pencere kaydı").toBeGreaterThan(0);
    expect(asilan, "taban hiç aşılmadı: pencere kaydı").toBeGreaterThan(0);
  }, 120_000);
});

describe("R3-M1: kademeli gruplama — özetler hepsi-ya-hiçbiri değildir, bütçe boşta kalmaz", () => {
  test("60..140 kural: yanıt ≤ hedef, hiçbir kural düşmez, gruba inilince baştaki kuralların özeti korunur ve bütçenin ≥ %75'i kullanılır", async () => {
    const d = yeniDuzen();
    let gruplanan = 0;
    for (const n of [60, 70, 75, 80, 90, 100, 110, 120, 140]) {
      const kurallar = buyukKatalog(n, { kisisel_veri: true });
      const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(kurallar));
      const s = uyumSonucu(z);
      const ad = `n=${n}`;
      expect(baytSayisi(z), ad).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(z.uyari, ad).not.toContain("yanit_hedefi_asildi");
      expect(yukSayisi(s), `${ad}: hiçbir kural düşmez`).toBe(n);
      expect(baytSayisi(z), `${ad}: bütçe boşta kalmaz`).toBeGreaterThan(YANIT_BAYT_HEDEFI * 0.75);
      if (s.yukumlulukler_gruplari.length > 0) {
        gruplanan++;
        // gruba inilince de baştaki kuralların özeti/tam kaydı korunur (eskiden hepsi birden gruba düşerdi)
        const gorunen = [...s.yukumlulukler.map((r) => r.kimlik), ...s.yukumlulukler_ozeti.map((r) => r.kimlik)].sort();
        expect(gorunen.length, `${ad}: gruba inen yanıtta özet kalır`).toBeGreaterThan(20);
        // öncelik: eşit özgüllükte kimlik sırası; görünenler kimlik sırasının KESİN ön eki
        expect(gorunen, ad).toEqual(kurallar.map((r) => r.kimlik).sort().slice(0, gorunen.length));
        expect(topla(s.yukumlulukler_gruplari) + gorunen.length, ad).toBe(n);
      }
    }
    expect(gruplanan, "test gruplama bölgesine girmeli (boş geçmesin)").toBeGreaterThanOrEqual(3);
  });

  test("uçurum yok: kural sayısı arttıkça yanıt boyutu hedefe yakın kalır (komşu n değerleri arasında büyük düşüş yok)", async () => {
    const d = yeniDuzen();
    let onceki = 0;
    for (let n = 40; n <= 110; n += 2) {
      const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(buyukKatalog(n, { kisisel_veri: true })));
      const bayt = baytSayisi(z);
      if (n > 40) expect(bayt, `n=${n}: önceki ${onceki}`).toBeGreaterThan(onceki - 6000); // eski davranışta 24 KB → 6 KB uçurumu (≈ -18 KB) vardı
      onceki = bayt;
    }
  }, 120_000);
});

// ========================================================================================
// Şema turu: yeni profil alanları (Ş1, Ş2, Ş4, Ş6, Ş7), Sektor açıklaması (Ş5), araç şemasında açıklamalar, kapsam hesabı ve gerçek katalogla yanıt bütçesi
// ========================================================================================

const YENI_BOOL_ALANLAR = [
  "odeme_hizmeti_sunma",
  "elektronik_para_ihraci",
  "banka_hizmet_saglayicisi",
  "kritik_altyapi",
  "siber_guvenlik_urun_hizmeti_sunma",
  "abonelik_modeli", // Ş12
  "yurt_ici_aktarim", // Ş14
] as const;

describe("şema turu: profil alanları araç girdisinde ve yayımlanan şemada", () => {
  const sozlesme = (): { araclar: { name: string; inputSchema: Json }[] } => JSON.parse(readFileSync(join(KOK, "contract", "araclar.json"), "utf-8"));

  test("yeni_alanlar_kabul_edilir_bilinmiyor_dahil_ve_metin_sayi_null_reddedilir", () => {
    for (const alan of YENI_BOOL_ALANLAR) {
      for (const deger of [true, false, "bilinmiyor"]) expect(ProfilGirdisi.safeParse({ [alan]: deger }).success, `${alan}=${String(deger)}`).toBe(true);
      for (const deger of ["evet", "true", 1, 0, null, [], {}]) expect(ProfilGirdisi.safeParse({ [alan]: deger }).success, `${alan}=${JSON.stringify(deger)}`).toBe(false);
    }
    // Ş13 isleme_sartlari: dizi (kapalı küme, en çok 9 öğe) ya da "bilinmiyor"; ticari_ileti gibi
    for (const deger of [[], ["acik_riza"], ["sozlesme", "kanun"], [...ISLEME_SARTLARI], "bilinmiyor"]) expect(ProfilGirdisi.safeParse({ isleme_sartlari: deger }).success, JSON.stringify(deger)).toBe(true);
    for (const deger of ["acik_riza", true, 1, null, {}, ["riza"], ["Acik_Riza"], ["bilinmiyor"], [1], [...ISLEME_SARTLARI, "acik_riza"]]) expect(ProfilGirdisi.safeParse({ isleme_sartlari: deger }).success, JSON.stringify(deger)).toBe(false);
  });

  test("sektor_enumu_degismedi_bankacilik_aciklamasi_projenin_kendisi_banka_der", () => {
    expect([...SEKTORLER]).toEqual(["e_ticaret", "fintech_odeme", "bankacilik", "saglik", "kamu", "egitim", "oyun", "saas", "diger"]);
    expect(SEKTOR_ACIKLAMASI).toContain("5411");
    expect(SEKTOR_ACIKLAMASI).toMatch(/projenin KENDİSİ bir banka/);
    expect(SEKTOR_ACIKLAMASI).toContain("banka_hizmet_saglayicisi");
    expect(SEKTOR_ACIKLAMASI).toMatch(/sektor: bankacilik DEĞİL/);
  });

  test("alan_aciklamalari_hukuki_cerceveyi_soyler: m.12/2 istisnaları, Banka = TCMB, Başkanlık/Kurul belirlemesi, müşteri türü koşulu yok", () => {
    const odeme = PROFIL_ACIKLAMALARI.odeme_hizmeti_sunma;
    for (const parca of ["6493", "m.12/1", "m.12/2", "(b) ticari temsilci", "(ğ)", "(h)", "(ı)", "m.12/5", "Türkiye Cumhuriyet Merkez Bankası", "m.3/1-b", "5411"]) expect(odeme, parca).toContain(parca);
    expect(odeme).toMatch(/lisanslı/);
    expect(odeme).toMatch(/bilinmiyor/);
    const eMetin = PROFIL_ACIKLAMALARI.elektronik_para_ihraci;
    for (const parca of ["6493", "m.3/ç", "m.18/5", "kapalı devre", "m.18/1-2", "Merkez Bankası"]) expect(eMetin, parca).toContain(parca);
    const banka = PROFIL_ACIKLAMALARI.banka_hizmet_saglayicisi;
    for (const parca of ["5411", "m.3", "destek hizmeti", "bulut", "yazılım", "sektor: bankacilik"]) expect(banka, parca).toContain(parca);
    const kritik = PROFIL_ACIKLAMALARI.kritik_altyapi;
    for (const parca of ["7545", "m.3/d", "Siber Güvenlik Başkanlığı", "Siber Güvenlik Kurulu", "m.5/1-c", "m.9/4-ç", "müşterinin bildirimi", "bilinmiyor"]) expect(kritik, parca).toContain(parca);
    expect(kritik).toMatch(/kendiliğinden kritik sayılmaz/);
    const siber = PROFIL_ACIKLAMALARI.siber_guvenlik_urun_hizmeti_sunma;
    for (const parca of ["7545", "müşteri türüne bağlı değildir"]) expect(siber, parca).toContain(parca);
    // Ş12/Ş13/Ş14
    const abonelik = PROFIL_ACIKLAMALARI.abonelik_modeli;
    for (const parca of ["6502", "m.52", "tüketici", "bilinmiyor"]) expect(abonelik, parca).toContain(parca);
    const sartlar = PROFIL_ACIKLAMALARI.isleme_sartlari;
    for (const parca of ["6698", "m.5/1", "m.5/2", "m.6", "acik_riza", "sozlesme", "kanun", "hukuki_yukumluluk", "alenilestirme", "hak_tesisi", "mesru_menfaat", "hayati_menfaat", "fiili_imkansizlik", "bilinmiyor"]) expect(sartlar, parca).toContain(parca);
    const yurtIci = PROFIL_ACIKLAMALARI.yurt_ici_aktarim;
    for (const parca of ["6698", "m.8", "yurt içinde", "üçüncü kişi", "yurt_disi_aktarim", "bilinmiyor"]) expect(yurtIci, parca).toContain(parca);
    // hiçbir açıklama uygunluk/uygundur hükmü kurmaz
    for (const m of [...Object.values(PROFIL_ACIKLAMALARI), SEKTOR_ACIKLAMASI]) expect(m).not.toMatch(/uygundur|compliant/i);
  });

  test("alan_tanimlari_kanunla_ayni: yanlış doldurulunca kuralları sessizce düşüren alanlar tanımını ve maddesini taşır; iki aracın şemasında da görünür", () => {
    const PARCALAR: Partial<Record<keyof typeof PROFIL_ACIKLAMALARI, readonly string[]>> = {
      b2c_satis: ["kendisi ya da üzerindeki satıcılar", "gerçek ya da tüzel kişi; 6502 m.3/1-k", "6502 m.48 ve 52 kuralları dönmez"], // müşterisi dernek ya da vakıf olan proje de tüketiciye satar
      aracilik_hizmeti: ["başkalarının e-ticaretine ortam", "pazaryeri, ilan platformu; 6563 m.2/1-d", "6502 m.48 kuralları ayrıca b2c_satis true ister"],
      kisisel_veri: ["Kimliği belirli ya da belirlenebilir gerçek kişiye ilişkin her bilgi (6698 m.3/1-d)", "saklamak ve aktarmak da işlemedir"],
      ozel_nitelikli_veri: [
        "6698 m.6/1: ırk, etnik köken, siyasi düşünce, felsefi inanç, din, mezhep veya diğer inançlar, kılık ve kıyafet, dernek, vakıf ya da sendika üyeliği, sağlık, cinsel hayat, " +
          "ceza mahkûmiyeti ve güvenlik tedbirleri, biyometrik ve genetik veri.",
      ],
      veri_isleme_rolu: ["sorumlu = amacı ve vasıtayı belirler", "isleyen = yalnız başkası adına işler", "kendi üye ya da çalışan verisi de vardır (6698 m.3/1-ğ, ı)"],
      elektronik_ticaret: ["Çevrim içi iktisadi ve ticari her türlü faaliyet (6563 m.2/1-a)", "pazaryeri ve ilan platformu işletmek de girer"],
      internet_hizmet_rolleri: ["Birden çok rol yazılabilir", "sosyal ağ yer_saglayici'yı da yazar (5651 ek m.4/17)"], // yalnız sosyal_ag_saglayici yazan proje hiçbir internet kuralını görmez
      yurt_disi_aktarim: ["Kişisel veriyi yurt dışındaki alıcıya iletmek ya da erişimine açmak."], // yönetmelik 40863 m.4/1-e: Türkiye'deki veriye yurt dışından erişim veren proje de true yazar
    };
    // araç girdisi: `extend` ile yeniden yazılan dizi alanı açıklamayı kendisi taşımalıdır (canlı `tools/list` bundan üretilir)
    for (const alan of Object.keys(PARCALAR) as (keyof typeof PROFIL_ACIKLAMALARI)[]) expect(ProfilGirdisi.shape[alan].description, `araç girdisi: ${alan}`).toBe(PROFIL_ACIKLAMALARI[alan]);
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const alanlar = sozlesme().araclar.find((x) => x.name === ad)!.inputSchema.properties.profil.properties;
      for (const [alan, parcalar] of Object.entries(PARCALAR)) {
        const aciklama = alanlar[alan].description;
        expect(aciklama, `${ad}.${alan}`).toBe(PROFIL_ACIKLAMALARI[alan as keyof typeof PROFIL_ACIKLAMALARI]);
        for (const parca of parcalar) expect(aciklama, `${ad}.${alan}`).toContain(parca);
      }
    }
    expect(PROFIL_ACIKLAMALARI.b2c_satis).not.toContain("gerçek kişilere"); // 6502 m.3/1-k tüzel kişiyi de sayar
  });

  test("fonsuz_odeme_hizmetinde_fon_kosulu_aranmaz: açıklama ödeme emri, hesap bilgisi (6493 m.12/1-f, g) ve dijital cüzdanı (39080 m.4/A) sorunun hemen ardından söyler; iki aracın şemasında da görünür", () => {
    // Düzeltme 3, B10: açıklamanın sorusu fonların alınıp tutulmasını ya da aktarılmasını arar. Bu iki hizmet fon tutmadan sunulur ve yine ödeme hizmetidir (m.12/1-f, g; m.14/A (g)'yi sunanı da
    // "ödeme kuruluşu" sayar). Cümle olmazsa açık bankacılık projesi `false` yazar ve hiçbir ödeme kuralı dönmez (sonucu: `kural-gecisleri.test.ts`, "açık bankacılık").
    // Başka sağlayıcının kartını ya da hesabını tanımlatan dijital cüzdan da fon tutmadan sunulabilir ve yalnız ödeme hizmeti sağlayıcısınındır (39080 m.4/A-1–2); ayrıkları aynı maddededir.
    const adres = "tr://yonetmelik/39080/m4-a";
    const beklenen =
      "(ör. pazaryerinin satıcılar adına tahsilatı)? Ödeme emri başlatma ve hesap bilgisi hizmetinde fon tutulması aranmaz (m.12/1-f, g). " +
      `Başka sağlayıcının kartını ya da hesabını tanımlatan dijital cüzdanda da aranmaz (Yönetmelik m.4/A; ayrıkları 1, 6 ve 7. fıkrada: ${adres}). true = sunuyor.`;
    expect(uret(ayristir(adres)!), "adres açılır ve kanoniktir").toBe(adres);
    expect(PROFIL_ACIKLAMALARI.odeme_hizmeti_sunma, "tipler.ts sabiti").toContain(beklenen);
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const profil = sozlesme().araclar.find((x) => x.name === ad)!.inputSchema.properties.profil;
      expect(profil.properties.odeme_hizmeti_sunma.description, `${ad} araç şeması`).toContain(beklenen);
    }
  });

  test("teknik_hizmet_istisnasi_destek_olcutunu_tasir: (ğ) yalnız fonun sahibi olmamayı değil, hizmetin teknik destekten ibaret olmasını da arar (6493 m.12/2-ğ); iki aracın şemasında da görünür", () => {
    // Son inceleme S4b-M1: istisna, ödeme hizmetlerini DESTEKLEYEN teknik hizmet içindir. Yalnız "fonun sahibi olmayan" diyen özet, fon tutmadan ödeme hizmeti sunan projeye (açık bankacılık, m.12/1-f, g) de uyar:
    // proje istisnayı kendine yorup `false` yazar ve hiçbir ödeme kuralı dönmez.
    const beklenen = "(b) ticari temsilci, (ğ) yalnız teknik destek veren, fonun hiçbir anda sahibi olmayan sağlayıcı, (h) sınırlı ağ";
    expect(PROFIL_ACIKLAMALARI.odeme_hizmeti_sunma, "tipler.ts sabiti").toContain(beklenen);
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const profil = sozlesme().araclar.find((x) => x.name === ad)!.inputSchema.properties.profil;
      expect(profil.properties.odeme_hizmeti_sunma.description, `${ad} araç şeması`).toContain(beklenen);
    }
  });

  test("yayimlanan_semada_aciklamalar_sabit_metinle_ayni_iki_aracta_da: boolean | 'bilinmiyor', sektor enumu aynen, bankacilik açıklaması sektor altında", () => {
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const profil = sozlesme().araclar.find((x) => x.name === ad)!.inputSchema.properties.profil;
      for (const alan of YENI_BOOL_ALANLAR) {
        const p = profil.properties[alan];
        expect(p.description, `${ad}.${alan}`).toBe(PROFIL_ACIKLAMALARI[alan]);
        expect(p.anyOf.map((x: Json) => x.const ?? x.type).sort(), `${ad}.${alan}`).toEqual(["bilinmiyor", "boolean"]);
      }
      // Ş13: dizi alanı: kapalı küme (9 öğe, tekrar yok) ya da "bilinmiyor"; açıklama sabit metinle aynı
      const sartlar = profil.properties.isleme_sartlari;
      expect(sartlar.description, `${ad}.isleme_sartlari`).toBe(PROFIL_ACIKLAMALARI.isleme_sartlari);
      const dizi = sartlar.anyOf.find((x: Json) => x.type === "array");
      expect(dizi.items.enum, `${ad}.isleme_sartlari`).toEqual([...ISLEME_SARTLARI]);
      expect(dizi.maxItems).toBe(ISLEME_SARTLARI.length);
      expect(sartlar.anyOf.some((x: Json) => x.const === "bilinmiyor")).toBe(true);
      const sektorDali = profil.properties.sektor.anyOf.find((x: Json) => Array.isArray(x.enum));
      expect(sektorDali.enum, ad).toEqual([...SEKTORLER]);
      expect(sektorDali.description, ad).toBe(SEKTOR_ACIKLAMASI);
    }
  });

  test("arac_sema_boyutu: toplam TEL BAYTI (UTF-8) tavanı ve açıklama başına tavan (S-M1); yapı sınırı ayrı (araclar_kaydi: açıklamasız < 5 500)", () => {
    // Ölçüm birimi BAYT: Türkçe harfler JSON'da 2 bayt, `.length` karakter sayar (önceki sürüm karakter ölçüp "B" yazıyordu: sema_tara 11 135 karakter = 11 662 bayt).
    // Geçmiş: 42620cc'de TEK sınır vardı (toplam, açıklamalar dâhil, < 5 500; ölçülen 4 822 / 5 340 B). Şema turunda alan açıklamaları (hukuki ölçüt) bilerek uzun yazıldı (≈ +6,3 KB/araç; iki araçta kopya):
    // yapı sınırı AÇIKLAMASIZ ölçülerek 5 500'de korundu (3 956 / 4 248 B), toplam için ayrı tavan: ölçülen 11 247 / 11 765 B (uyum_kontrol / sema_tara; ilk ölçüm 11 144 / 11 662, S-M2 cümleleri +103), tavan 12 288 B (12 KiB; ≈ %4 pay).
    // İniş incelemesi: b2c_satis ve aracilik_hizmeti alanlarına açıklama yazıldı (aracılık sistemi kuralının neden dönmediği anlaşılsın; +≈ 650 B/alan) ve elektronik_para_ihraci kapalı devre darlığı eklendi (+≈ 120 B):
    // ölçülen 12 781 / 13 299 B (uyum_kontrol / sema_tara), tavan 13 824 B (13,5 KiB; ≈ %4 pay). Açıklama başına tavan değişmedi (en uzunu hâlâ odeme_hizmeti_sunma).
    // Düzeltme 3, B10: odeme_hizmeti_sunma'ya açık bankacılık cümlesi eklendi (+88 B; bu testin ölçüsüyle, yani JSON metni olarak, tam sınır: 1 400 / 1 400 B). Son inceleme S4b-M1: (ğ) istisnasının özeti destek
    // ölçütüyle yazıldı (−13 B): ölçülen 13 373 / 13 443 B, bu açıklama 1 387 / 1 400 B. Yeni cümle eklemeden önce bir cümle kısaltılmalıdır.
    // Kuralların bütünlük denetimi (kit planı, Görev 3d): yanlış doldurulunca kuralları sessizce düşüren beş alana tek cümlelik tanım yazıldı (+891 B); yer, b2c_satis ve aracilik_hizmeti
    // açıklamalarındaki yinelenen sözler çıkarılarak açıldı (−684 B): ölçülen 13 580 / 13 650 B.
    // Yönetmelik denetimi (kit planı, Görev 3g): yurt_disi_aktarim'a 76 baytlık tanım (JSON anahtarıyla +93 B): ölçülen 13 673 / 13 743 B.
    // Kart sözlüğünün okunması (kit planı, Görev 2): odeme_hizmeti_sunma'ya dijital cüzdan cümlesi girdi (+174 B), yer aynı açıklamada yinelenen sözlerden açıldı (−161 B): ölçülen 13 686 / 13 756 B;
    // bu açıklama tam sınırda (1 400 / 1 400 B).
    // Kit Görev 5: iki araçta ortak olan isaretci açıklaması kısaldı (−262 B/araç): ölçülen 13 424 / 13 494 B. Açılan pay `isler` girdisi içindir (kit planı Görev 7).
    // Tavan tek başına koruma değil alarmdır (bir sonraki alanı sığdırmaz): ASIL koruma açıklama başına tavan (en uzunu odeme_hizmeti_sunma ≈ 1,4 KB) ve araç şemasının açıklamalı hâlinin bilinçli artışıdır.
    const SEMA_TOPLAM_BAYT_TAVANI = 13_824;
    const ACIKLAMA_BASINA_BAYT_TAVANI = 1_400;
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const sema = sozlesme().araclar.find((x) => x.name === ad)!.inputSchema;
      const metin = JSON.stringify(sema);
      expect(baytSayisi(sema), `${ad} (açıklamalı, tel baytı)`).toBeLessThanOrEqual(SEMA_TOPLAM_BAYT_TAVANI);
      expect(baytSayisi(sema), "ölçü bayttır, karakter değil").toBe(Buffer.byteLength(metin, "utf8"));
      expect(baytSayisi(sema), `${ad}: Türkçe harfler 2 bayt`).toBeGreaterThan(metin.length);
    }
    for (const [alan, metin] of Object.entries(PROFIL_ACIKLAMALARI)) expect(baytSayisi(metin), `açıklama: ${alan}`).toBeLessThanOrEqual(ACIKLAMA_BASINA_BAYT_TAVANI);
    expect(baytSayisi(SEKTOR_ACIKLAMASI), "sektor açıklaması").toBeLessThanOrEqual(400);
  });

  // İkinci tur, Karar 3 ve 4: soru eklenirken iki açıklama ve araç cümlesi kısaldı, girdi şemasına net bayt eklenmedi (13 424 → 13 371). Sayı bilerek tamdır: şemaya giren her bayt burada görünür.
  // Görev 9: isletme_turu alanı +291 bayt; sunucu_ulkeleri açıklaması kullanici_ulkeleri'ninkini yinelemeyince −235: iki araçta net +56.
  test("sema_bayti_butcede: uyum_kontrol 13 427, sema_tara 13 543", () => {
    const bayt = (ad: string): number => baytSayisi(sozlesme().araclar.find((x) => x.name === ad)!.inputSchema);
    expect({ uyum_kontrol: bayt("uyum_kontrol"), sema_tara: bayt("sema_tara") }).toEqual({ uyum_kontrol: 13_427, sema_tara: 13_543 });
  });

  test("isletme_turu_iki_aracin_semasinda: dört değer ya da bilinmiyor, açıklaması sabit metin; geçersiz değerin iletisi geçerli olanları sayar", async () => {
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const p = sozlesme().araclar.find((x) => x.name === ad)!.inputSchema.properties.profil.properties.isletme_turu;
      expect(p.description, ad).toBe(PROFIL_ACIKLAMALARI.isletme_turu);
      expect(p.anyOf.find((x: Json) => Array.isArray(x.enum)).enum, ad).toEqual(["sirket", "tacir_sahis", "esnaf_serbest_meslek", "yok"]);
      expect(p.anyOf.some((x: Json) => x.const === "bilinmiyor"), ad).toBe(true);
    }
    const ileti = hataMetni(await uyumKontrol({ profil: { isletme_turu: "SIZINTI" } }, yeniDuzen().ctx));
    expect(ileti).toContain("profil.isletme_turu: geçersiz değer");
    for (const deger of ["sirket", "tacir_sahis", "esnaf_serbest_meslek", "yok"]) expect(ileti).toContain(`"${deger}"`);
    expect(ileti).not.toContain("SIZINTI");
  });

  test("aciklama_1296_karakter: araç açıklaması iki soruyu da söyler", () => {
    expect(UYUM_KONTROL_TANIMI.description).toContain("sorular: veri_yeri, saklama; belirlenemedi ÇÖZÜLMEDİ. ");
    expect(UYUM_KONTROL_TANIMI.description).toHaveLength(1_335); // 28. tur: kanun listesine 5549 (MASAK) girdi; 33. tur: yurt içi zorunluluğun da insan incelemesi istediği eklendi
  });

  test("S-M8: KAPSAM_DEGERI_ALANLARI ile YALNIZ_TRUE_KAPSAM_ALANLARI paralel listeleri tutarlı: tek boolean profil alanı unutulamaz (false sorulurdu)", () => {
    const profilAlani = ProfilGirdisi.shape as Record<string, { safeParse: (v: unknown) => { success: boolean } }>;
    for (const alan of KAPSAM_DEGERI_ALANLARI) {
      const mantiksal = profilAlani[alan]!.safeParse(true).success; // yalnız mantiksal alanlar `true` kabul eder (listeler/enum'lar etmez)
      expect(YALNIZ_TRUE_KAPSAM_ALANLARI.has(alan), `${alan}: mantıksal=${String(mantiksal)}`).toBe(mantiksal);
    }
    for (const alan of YALNIZ_TRUE_KAPSAM_ALANLARI) expect(KAPSAM_DEGERI_ALANLARI as readonly string[], alan).toContain(alan);
  });

  test("S-M2 açıklama: dayandığınız TÜM şartları yazın; listede olmayan şarta bağlı kural dönmez; boş dizi hiçbirine dayanılmıyor ('bilmiyorum' değil)", () => {
    const m = PROFIL_ACIKLAMALARI.isleme_sartlari;
    for (const parca of ["Dayandığınız TÜM", "listede olmayan bir şarta bağlı kural dönmez", "boş dizi hiçbir şarta dayanılmadığı anlamına gelir", "bilmiyorum"]) expect(m, parca).toContain(parca);
    expect(UYUM_KONTROL_TANIMI.description).toContain("yazılmayan değere bağlı kural dönmez");
  });

  test("S-M2 sonuç: yazılmayan ya da boş şart kümesi o şarta bağlı kuralı SESSİZCE düşürür (ne yükümlülük ne koşullu); bilinmiyor/eksik koşullu döner; kapsam notu yazılmayan şartı adlandırır", async () => {
    const d = yeniDuzen();
    const MESRU = kural({ kimlik: "kvkk.t.mesru", tetik: { tum: [{ kisisel_veri: true }, { alan: "isleme_sartlari", icinde: ["mesru_menfaat"] }] } as Tetik });
    const sonuc = async (profil: Record<string, unknown>): Promise<{ yuk: string[]; kos: string[]; netlestiren: string[]; kapsamsiz: string[] }> => {
      const z = await kontrol(d, { profil: { kisisel_veri: true, ...profil }, isaretci: false }, kaynak([MESRU]));
      const s = uyumSonucu(z);
      const e = /kapsamda_kural_yok: ([^:\n]+): profilde bildirilen/.exec(notlar(z));
      return { yuk: s.yukumlulukler.map((r) => r.kimlik), kos: s.kosullu.map((r) => r.kimlik), netlestiren: s.kosullu.flatMap((r) => r.netlestiren_alanlar), kapsamsiz: e === null ? [] : e[1]!.split(", ") };
    };
    expect(await sonuc({ isleme_sartlari: ["mesru_menfaat"] })).toEqual({ yuk: ["kvkk.t.mesru"], kos: [], netlestiren: [], kapsamsiz: [] });
    expect(await sonuc({ isleme_sartlari: ["acik_riza", "mesru_menfaat"] })).toEqual({ yuk: ["kvkk.t.mesru"], kos: [], netlestiren: [], kapsamsiz: ["isleme_sartlari=acik_riza"] });
    // yazılmayan şart: kural düşer; not yalnız yazılan ama kapsanmayan şartı söyler
    expect(await sonuc({ isleme_sartlari: ["acik_riza"] })).toEqual({ yuk: [], kos: [], netlestiren: [], kapsamsiz: ["isleme_sartlari=acik_riza"] });
    // boş dizi: "hiçbir şarta dayanılmıyor" (bilmiyorum değil) → kural düşer, not yok
    expect(await sonuc({ isleme_sartlari: [] })).toEqual({ yuk: [], kos: [], netlestiren: [], kapsamsiz: [] });
    // bilmiyorum = "bilinmiyor" ya da hiç yazmamak → koşullu + netleştiren alan
    expect(await sonuc({ isleme_sartlari: "bilinmiyor" })).toEqual({ yuk: [], kos: ["kvkk.t.mesru"], netlestiren: ["isleme_sartlari"], kapsamsiz: [] });
    expect(await sonuc({})).toEqual({ yuk: [], kos: ["kvkk.t.mesru"], netlestiren: ["isleme_sartlari"], kapsamsiz: [] });
  });

  test("S-M3 not metni: kapsamda_kural_yok 'katalogda kural yok' DEMEZ (konuyla ilgili kural tetiği başka alana bağlıysa var olabilir); kesin ifade: değer hiçbir kuralın tetiğinde geçmiyor", async () => {
    const d = yeniDuzen();
    // konuyla ilgili kural katalogda VAR (tetiği yalnız kisisel_veri) ama isleme_sartlari'na bağlı değil
    const ILGILI = kural({ kimlik: "kvkk.t.mesru_menfaat_sarti", tetik: { kisisel_veri: true } });
    const z = await kontrol(d, { profil: { kisisel_veri: true, isleme_sartlari: ["mesru_menfaat"] }, isaretci: false }, kaynak([ILGILI]));
    const n = notlar(z);
    expect(n).toContain("kapsamda_kural_yok: isleme_sartlari=mesru_menfaat: profilde bildirilen bu değerler katalogda doğrulanmış (taslak olmayan) hiçbir kuralın tetiğinde geçmiyor");
    expect(n).toContain("Konuyla ilgili bir kural katalogda olsa bile tetiği bu değere bağlı değilse bu profilde seçilmemiştir");
    expect(n).not.toContain("bu değerler için katalogda doğrulanmış (taslak olmayan) kural YOK"); // eski, yanıltıcı ifade
    expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik)).toEqual(["kvkk.t.mesru_menfaat_sarti"]); // ilgili kural yine de döner (yalnız değer kapsanmıyor)
    expect(n).not.toMatch(/uygundur|compliant/i);
    expect(UYUM_KONTROL_TANIMI.description).toContain("hiçbir kuralın tetiğinde geçmiyorsa");
  });

  test("S-M5 metinler: genelNot tarama alanlarını doğru söyler (özette yalnız celiski_taramasi, gruplarda hiçbiri); gruplanan kurallar için mevzuat_getir çaresi söylenmez", () => {
    const genel = genelNot(["ajan_incelemeli"]);
    expect(genel).toContain("tam kayıtta celiski_taramasi ve inceleme_notu, özette celiski_taramasi alanına bakın; alan gruplarında kural başına tarama bilgisi yoktur");
    expect(genel).not.toContain("her kuralın celiski_taramasi ve inceleme_notu alanına bakın");
  });
});

describe("şema turu: kapsamda_kural_yok yeni alanlar için de çalışır (yalnız alan=true sorulur)", () => {
  const KAPSAMSIZ = /kapsamda_kural_yok: ([^:\n]+): profilde bildirilen/;
  const kapsamsizlar = (z: Zarf): string[] => {
    const e = KAPSAMSIZ.exec(notlar(z));
    return e === null ? [] : e[1]!.split(", ");
  };
  const ODEME = kural({ kimlik: "odeme.t.odeme_hizmeti", alan: "odeme", tetik: { odeme_hizmeti_sunma: true } });
  const DEGIL_KRITIK = kural({ kimlik: "kamu.t.degil_kritik", alan: "kamu", tetik: { tum: [{ kisisel_veri: true }, { degil: { kritik_altyapi: true } }] } });
  const HER_ZAMAN = kural({ kimlik: "kamu.t.her_zaman", alan: "kamu", tetik: { her_zaman: true } });
  const TASLAK_BANKA = kural({ kimlik: "bankacilik.t.taslak", alan: "bankacilik", durum: "taslak", celiski_taramasi: "yapilmadi", tetik: { banka_hizmet_saglayicisi: true }, dayanaklar: [{ ...dayanak(), metin_sha256: null, dogrulama_tarihi: null, dogrulama_kaynagi: null }] });
  const KATALOG = [ODEME, DEGIL_KRITIK, HER_ZAMAN, TASLAK_BANKA];
  const TUMU_TRUE = { odeme_hizmeti_sunma: true, elektronik_para_ihraci: true, banka_hizmet_saglayicisi: true, kritik_altyapi: true, siber_guvenlik_urun_hizmeti_sunma: true, abonelik_modeli: true, yurt_ici_aktarim: true };

  test("true_degerler_icin_kapsayan_kural_yoksa_adiyla_soylenir: eşitlik kapsar; degil altı, taslak ve her_zaman kapsamaz; sıra sabit", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { yurt_disi_aktarim: false, ...TUMU_TRUE }, isaretci: false }, kaynak(KATALOG));
    expect(kapsamsizlar(z)).toEqual(["elektronik_para_ihraci=true", "banka_hizmet_saglayicisi=true", "kritik_altyapi=true", "siber_guvenlik_urun_hizmeti_sunma=true", "abonelik_modeli=true", "yurt_ici_aktarim=true"]);
    expect(notlar(z)).not.toMatch(/uygundur|compliant/i);
    // her_zaman kuralı yükümlülük olarak döner ama hiçbir alan değerini kapsamaz (kapsam varsayılmaz)
    expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik)).toContain("kamu.t.her_zaman");
  });

  test("false_bilinmiyor_ve_eksik_deger_sorulmaz; aktarım olmaması bu alanları etkilemez", async () => {
    const d = yeniDuzen();
    const tek = async (profil: Record<string, unknown>): Promise<string[]> => kapsamsizlar(await kontrol(d, { profil, isaretci: false }, kaynak(KATALOG)));
    expect(await tek({ elektronik_para_ihraci: false, banka_hizmet_saglayicisi: false, kritik_altyapi: false, siber_guvenlik_urun_hizmeti_sunma: false, abonelik_modeli: false, yurt_ici_aktarim: false })).toEqual([]);
    expect(await tek({ elektronik_para_ihraci: "bilinmiyor", kritik_altyapi: "bilinmiyor", abonelik_modeli: "bilinmiyor", yurt_ici_aktarim: "bilinmiyor" })).toEqual([]);
    expect(await tek({ abonelik_modeli: false })).toEqual([]); // tek başına false de sorulmaz
    expect(await tek({ yurt_ici_aktarim: false })).toEqual([]);
    expect(await tek({})).toEqual([]);
    expect(await tek({ odeme_hizmeti_sunma: true })).toEqual([]); // ODEME kuralı kapsar
    expect(await tek({ yurt_disi_aktarim: false, kritik_altyapi: true })).toEqual(["kritik_altyapi=true"]); // yurt_disi_aktarim: false yalnız aktarım alanlarını susturur
    expect(await tek({ yurt_disi_aktarim: true, kritik_altyapi: true })).toEqual(["kritik_altyapi=true"]);
  });

  test("Ş13 isleme_sartlari: her şart ayrı alan=değer olarak sorulur; kapsayan kural icinde ile kapsar; degil altı, taslak ve her_zaman kapsamaz", async () => {
    const d = yeniDuzen();
    const RIZA = kural({ kimlik: "kvkk.t.sart_riza", tetik: { alan: "isleme_sartlari", icinde: ["acik_riza", "sozlesme"] } as Tetik });
    const DEGIL_KANUN = kural({ kimlik: "kvkk.t.sart_degil", tetik: { degil: { alan: "isleme_sartlari", icinde: ["kanun"] } } as Tetik });
    const tek = async (profil: Record<string, unknown>, kurallar = [RIZA, DEGIL_KANUN, HER_ZAMAN]): Promise<string[]> => kapsamsizlar(await kontrol(d, { profil, isaretci: false }, kaynak(kurallar)));
    expect(await tek({ isleme_sartlari: ["acik_riza", "sozlesme"] })).toEqual([]); // ikisi de kapsanır
    expect(await tek({ isleme_sartlari: ["acik_riza", "kanun", "mesru_menfaat"] })).toEqual(["isleme_sartlari=kanun", "isleme_sartlari=mesru_menfaat"]); // degil altı kapsamaz (tekrar girdi hatasıdır: R2 M-7)
    expect(await tek({ isleme_sartlari: [] })).toEqual([]);
    expect(await tek({ isleme_sartlari: "bilinmiyor" })).toEqual([]);
    expect(await tek({ isleme_sartlari: ["hayati_menfaat"] }, [])).toEqual(["isleme_sartlari=hayati_menfaat"]);
    // bilinmiyor → koşullu + netleştiren alan
    const z = await kontrol(d, { profil: {}, isaretci: false }, kaynak([RIZA]));
    expect(uyumSonucu(z).kosullu.map((r) => r.netlestiren_alanlar)).toEqual([["isleme_sartlari"]]);
  });

  test("isletme_turu: ona bakan kural dönebilir değilken yazılan değer adıyla söylenir; dönebilir kural varken yalnız kapsanmayan değer", async () => {
    const d = yeniDuzen();
    const SAKLAMA = kural({ kimlik: "e_ticaret.t.saklama", alan: "e_ticaret", tetik: { alan: "isletme_turu", icinde: ["sirket", "tacir_sahis"] } as Tetik });
    const TASLAK: typeof SAKLAMA = { ...TASLAK_BANKA, kimlik: "e_ticaret.t.saklama_taslak", alan: "e_ticaret", tetik: SAKLAMA.tetik };
    const tek = async (profil: Record<string, unknown>, kurallar = [SAKLAMA]): Promise<string[]> => kapsamsizlar(await kontrol(d, { profil, isaretci: false }, kaynak(kurallar)));
    for (const isletme_turu of ["sirket", "tacir_sahis", "esnaf_serbest_meslek", "yok"]) expect(await tek({ isletme_turu }, [TASLAK]), isletme_turu).toEqual([`isletme_turu=${isletme_turu}`]);
    expect(await tek({ isletme_turu: "sirket" })).toEqual([]);
    expect(await tek({ isletme_turu: "esnaf_serbest_meslek" })).toEqual(["isletme_turu=esnaf_serbest_meslek"]);
    expect(await tek({ isletme_turu: "yok" })).toEqual(["isletme_turu=yok"]);
    for (const profil of [{ isletme_turu: "bilinmiyor" }, {}]) expect(await tek(profil), JSON.stringify(profil)).toEqual([]);
    expect(await tek({ isletme_turu: "yok", yurt_ici_aktarim: true })).toEqual(["yurt_ici_aktarim=true", "isletme_turu=yok"]); // liste sırası: yeni alan sonda
  });

  test("bos_katalogta_hepsi_sorulur_ve_diger_kapsam_alanlariyla_birlikte_tek_notta_sirali", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { ...TUMU_TRUE, aktarim_dayanagi: "arizi", ticari_ileti: ["push"] }, isaretci: false }, kaynak([]));
    expect(kapsamsizlar(z)).toEqual([
      "aktarim_dayanagi=arizi",
      "ticari_ileti=push",
      "odeme_hizmeti_sunma=true",
      "elektronik_para_ihraci=true",
      "banka_hizmet_saglayicisi=true",
      "kritik_altyapi=true",
      "siber_guvenlik_urun_hizmeti_sunma=true",
      "abonelik_modeli=true",
      "yurt_ici_aktarim=true",
    ]);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    // sema_tara aynı notu verir
    const t = await tara(d, { sema: [{ tablo: "t", sutunlar: [{ ad: "email" }] }], profil: TUMU_TRUE, isaretci: false }, kaynak([]));
    expect(kapsamsizlar(t)).toEqual(YENI_BOOL_ALANLAR.map((a) => `${a}=true`));
  });

  test("gercek_katalog: yeni alan değeri için not tam olarak katalogda (taslak olmayan kural tetiğinde) geçmeyen değerleri adlandırır", async () => {
    const d = yeniDuzen();
    // bağımsız hesap (motorun tetikDegerleri'nden ayrı): tek sayıda degil altındaki değer ve her_zaman sayılmaz
    const olumlu = (t: unknown, ok: boolean, hedef: Set<string>): void => {
      if (t === null || typeof t !== "object") return;
      const o = t as Record<string, unknown>;
      if ("alan" in o) return;
      for (const [anahtar, deger] of Object.entries(o)) {
        if (anahtar === "tum" || anahtar === "herhangi") for (const c of deger as unknown[]) olumlu(c, ok, hedef);
        else if (anahtar === "degil") olumlu(deger, !ok, hedef);
        else if (ok && anahtar !== "her_zaman") hedef.add(`${anahtar}=${String(deger)}`);
      }
    };
    const kapsananlar = new Set<string>();
    for (const k of gercek.katalog.kurallar) if (k.durum !== "taslak") olumlu(k.tetik, true, kapsananlar);
    for (const alan of YENI_BOOL_ALANLAR) {
      const z = await kontrol(d, { profil: { [alan]: true }, isaretci: false }, gercek);
      expect(kapsamsizlar(z), alan).toEqual(kapsananlar.has(`${alan}=true`) ? [] : [`${alan}=true`]);
    }
  });
});

describe("şema turu: gerçek katalog ve geniş 7545 kuralıyla yanıt bütçesi (sektor + kisisel_veri + log_tutma)", () => {
  const SEKTORLER_TUMU = ["bankacilik", "e_ticaret", "fintech_odeme", "saglik", "kamu", "egitim", "oyun", "saas", "diger"] as const;
  const TARAMA = { sema: [{ tablo: "musteri", sutunlar: [{ ad: "email" }, { ad: "tckn" }, { ad: "telefon" }, { ad: "adres" }, { ad: "saglik_raporu" }] }], paketler: ["stripe", "iyzipay", "@sentry/node"] };
  const GENIS_7545 = "kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi";

  test.each(SEKTORLER_TUMU)("%s: uyum_kontrol ve sema_tara ≤ 24 KiB, yanit_hedefi_asildi yok, geniş 7545 kuralı yükümlülük olarak döner", async (sektor) => {
    const d = yeniDuzen();
    const profil = { sektor, kisisel_veri: true, log_tutma: true };
    const e = uyumDegerlendir(gercek.katalog, ProjeProfili.parse(profil), { simdi: new Date(d.saat.now) });
    expect(e.yukumlulukler.map((r) => r.kimlik), "geniş 7545 kuralı bu profil için tetiklenir (bütçe testi onu da taşımalı)").toContain(GENIS_7545);
    const kz = await kontrol(d, { profil, isaretci: false }, gercek);
    expect(baytSayisi(kz), `uyum_kontrol ${sektor}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(kz.uyari, `uyum_kontrol ${sektor}`).not.toContain("yanit_hedefi_asildi");
    const tz = await tara(d, { ...TARAMA, profil, isaretci: false }, gercek);
    expect(baytSayisi(tz), `sema_tara ${sektor}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(tz.uyari, `sema_tara ${sektor}`).not.toContain("yanit_hedefi_asildi");
    // hiçbir kural düşmez: yükümlülük sayısı motorunkiyle aynı (tam kayıt + özet + grup)
    const yuk = (s: UyumSonucuTipi): number => s.yukumlulukler.length + s.yukumlulukler_ozeti.length + s.yukumlulukler_gruplari.reduce((t, g) => t + g.sayi, 0);
    expect(yuk(uyumSonucu(kz)), sektor).toBe(e.yukumlulukler.length);
  });

  test("yeni_alanlar_dolu_profil_de_butceyi_asmaz: bütün yeni alanlar true + sektor bankacilik + log_tutma", async () => {
    const d = yeniDuzen();
    const profil = { sektor: "bankacilik", kisisel_veri: true, log_tutma: true, odeme_hizmeti_sunma: true, elektronik_para_ihraci: true, banka_hizmet_saglayicisi: true, kritik_altyapi: true, siber_guvenlik_urun_hizmeti_sunma: true };
    for (const z of [await kontrol(d, { profil, isaretci: false }, gercek), await tara(d, { ...TARAMA, profil, isaretci: false }, gercek)]) {
      expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(z.uyari).not.toContain("yanit_hedefi_asildi");
    }
  });
});

// ========================================================================================
// Son inceleme düzeltme dalgası, şerit B (R2 I-1…I-3, I-5…I-7, M-6, M-10)
// ========================================================================================

/** Sözleşme fikstüründeki profil (gerçek katalog, gerçek profiller). */
const FIKSTUR_PROFILLERI = (JSON.parse(readFileSync(join(KOK, "contract", "fixtures", "uyum-profilleri.json"), "utf-8")) as { profiller: { kimlik: string; profil: Record<string, unknown> }[] }).profiller;
const fiksturProfili = (onek: string): Record<string, unknown> => FIKSTUR_PROFILLERI.find((p) => p.kimlik.startsWith(`${onek}-`))!.profil;

// Üçüncü kart ölçümü (24 Aralık 2026, `25c6967d`): yalnız kimliği yazılan kuralın maddesini ajan kullanıcıya göstermedi, numarası yazılanı gösterdi; 6698 m.10'u yanıtta olduğu hâlde atladı;
// çelişki notunu «kurma» diye okuyup kanunun istediği adımı koddan çıkardı.
describe("üçüncü kart ölçümünün araca düşen üç bulgusu", () => {
  const PROFILLER: Record<string, unknown>[] = [
    { kisisel_veri: true },
    { kisisel_veri: true, elektronik_ticaret: true, internet_hizmet_rolleri: ["yer_saglayici"] },
    { kisisel_veri: true, odeme_hizmeti_sunma: true, yurt_disi_aktarim: true },
    { elektronik_ticaret: true },
  ];
  const sor = async (girdi: unknown) => kontrol(yeniDuzen(), girdi, gercek);

  test("özet, kuralın kimliğinin yanında maddesini de yazar", async () => {
    const maddeler = new Map<string, string>();
    for (const { profil } of FIKSTUR_PROFILLERI) {
      const s = uyumSonucu(await sor({ profil }));
      for (const o of [...s.yukumlulukler_ozeti, ...s.kosullu_ozeti]) maddeler.set(o.kimlik, o.madde!);
    }
    expect(maddeler.size).toBeGreaterThan(30);
    // ilk madde kuralın ilk dayanağıdır; aynı kanunun numarası yinelenmez, üçten sonrası sayıyla söylenir
    for (const [kimlik, madde] of maddeler) {
      const [, no, sayi] = /^tr:\/\/kanun\/(\d+)\/m(\d+)/.exec(gercek.katalog.kurallar.find((k) => k.kimlik === kimlik)!.dayanaklar[0]!.tr_uri)!;
      expect(madde, kimlik).toMatch(new RegExp(`^${no} m\\.${sayi}(?:[,/ ]|$)`));
      expect(madde.length, kimlik).toBeLessThanOrEqual(40);
    }
    expect(maddeler.get("kvkk.ilgili_kisi.haklar")).toBe("6698 m.11");
    expect(maddeler.get("kvkk.isleme.isleme_sartlari")).toBe("6698 m.5, m.6");
    expect(maddeler.get("kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi")).toBe("7545 m.2, m.7, m.16 (+1)");
    // iki kanuna dayanan kuralda ikincinin de numarası yazılır
    const [ozet] = uyumSonucu(await kontrol(yeniDuzen(), { profil: { kisisel_veri: true } }, kaynak(buyukKatalog(46, { kisisel_veri: true })))).yukumlulukler_ozeti;
    expect(ozet!.madde).toBe("6698 m.9, 6563 m.6");
  });

  test("aydınlatma yükümlülüğü doğuyorsa maddesiyle ikinci nottur; doğmuyorsa yazılmaz", async () => {
    const aydinlatma = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("aydınlatma"));
    for (const profil of PROFILLER.slice(0, 3)) {
      const { notlar: n } = (await sor({ profil })).sorgu_yorumu;
      expect(n[1]).toMatch(/^6698 m\.10: (?:veri sorumlusuysanız )?aydınlatma .*kvkk\.aydinlatma\.zorunlu_unsurlar.*maddesiyle/u);
    }
    for (const girdi of [{ profil: { elektronik_ticaret: true } }, { profil: { kisisel_veri: "bilinmiyor" } }, { profil: { kisisel_veri: false } }, { profil: { kisisel_veri: true }, alanlar: ["odeme"] }]) expect(aydinlatma(await sor(girdi)), JSON.stringify(girdi)).toEqual([]);
    // Yükümlü «veri sorumlusu veya yetkilendirdiği kişi»dir (6698 m.10/1): not, işleyene ya da rolünü bilmeyene kesin söz söylemez
    const rolle = async (veri_isleme_rolu?: string): Promise<string> => (await sor({ profil: { kisisel_veri: true, ...(veri_isleme_rolu !== undefined && { veri_isleme_rolu }) } })).sorgu_yorumu.notlar[1]!;
    for (const rol of ["sorumlu", "her_ikisi"]) expect(await rolle(rol), rol).toMatch(/^6698 m\.10: aydınlatma yükümlülüğü doğuyor/u);
    for (const rol of [undefined, "bilinmiyor"]) expect(await rolle(rol), rol).toMatch(/^6698 m\.10: veri sorumlusuysanız aydınlatma yükümlülüğü doğuyor/u);
    expect(await rolle("isleyen")).not.toContain("doğuyor");
    expect(await rolle("isleyen")).toMatch(/^6698 m\.10: aydınlatmanın yükümlüsü veri sorumlusudur .*yalnız onun yetkilendirdiği/u);
    // istenen metinler için yapılan ikinci çağrıda yer onlarındır
    expect(aydinlatma(await sor({ profil: { kisisel_veri: true }, kimlikler: ["kvkk.isleme.genel_ilkeler"] }))).toEqual([]);
  });

  test("çelişki notu yükümlülüğü listeden çıkartmaz, iptal edilen hükmü de dayanak yaptırmaz", async () => {
    const celiski = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("celiski_notu:"));
    const YER_SAGLAYICI = { kisisel_veri: true, internet_hizmet_rolleri: ["yer_saglayici"] };
    const [not, ...fazla] = celiski(await sor({ profil: YER_SAGLAYICI }));
    expect(fazla).toEqual([]);
    expect(not).toContain("internet.yer_saglayici.hukuka_aykiri_icerik (5651 m.5, m.9 (iptal); iptalin yürürlüğü ≈10/10/2024)"); // alıntısı «(İptal:Anayasa Mahkemesinin …)»
    expect(not).toContain("«yapmayın» demek değildir");
    expect(not).toMatch(/yalnız bu not yüzünden çıkarmayın/u);
    expect(not).toMatch(/notu kullanıcıya bildirin/u);
    // iki e-ticaret kuralında iptal ileride yürürlüğe girer (2/3/2027; gün resmî metinden, «≈» yok): hüküm o güne kadar uygulanır, sonra dayanak olmaz
    const [pazaryeri] = celiski(await sor({ profil: { elektronik_ticaret: true, b2c_satis: true, aracilik_hizmeti: true } }));
    expect(pazaryeri).toContain("e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet (6563 m.2, m.9; iptalin yürürlüğü 2/3/2027)");
    expect(pazaryeri).toMatch(/e_ticaret\.mesafeli_sozlesme\.aracilik_sistemi_ve_sorumluluk \([^()]*; iptalin yürürlüğü 2\/3\/2027\)/u);
    for (const n of [not, pazaryeri]) {
      expect(n).toContain("İptal edilen hükme, iptalin yürürlük gününden sonra dayanmayın");
      expect(n).not.toMatch(/gerektirdiğini kurun/u);
    }
    // iptalden söz etmeyen notta (72 saat) iptal cümlesi yoktur
    const [ihlal] = celiski(await sor({ profil: { kisisel_veri: true, veri_isleme_rolu: "sorumlu" } }));
    expect(ihlal).toContain("kvkk.veri_ihlali.bildirim_en_kisa_surede");
    expect(ihlal).not.toMatch(/iptal/iu);
    // notlu kural yoksa ya da yalnız koşulluysa söylenmez: koşullu kural henüz yükümlülük değildir
    expect(celiski(await sor({ profil: { kisisel_veri: false, internet_hizmet_rolleri: [] } }))).toEqual([]);
    expect(celiski(await sor({ profil: { kisisel_veri: true } }))).toEqual([]);
    // notun metni istenince de söylenir; istenmeyen kural için söylenmez
    expect(celiski(await sor({ profil: YER_SAGLAYICI, kimlikler: ["internet.yer_saglayici.hukuka_aykiri_icerik"] }))).toHaveLength(1);
    expect(celiski(await sor({ profil: YER_SAGLAYICI, kimlikler: ["kvkk.isleme.genel_ilkeler"] }))).toEqual([]);
  });

  test("iptalden söz eden her çelişki notu yürürlük gününü bir kez ve okunan biçimde yazar", () => {
    // gün nottan okunur (`iptalGunu`): başka biçimde yazılırsa özet satırda sessizce eksik kalırdı
    const iptalli = gercek.katalog.kurallar.filter((r) => r.durum !== "taslak" && r.celiski_notu?.not.includes("iptal"));
    expect(iptalli).toHaveLength(3);
    // «yürürlük » sözünden sonra: notta karar ve Resmî Gazete tarihi de geçer, özet satıra onlar girmemeli
    for (const r of iptalli) expect(r.celiski_notu!.not.match(/yürürlük ≈?\d{1,2}\/\d{1,2}\/\d{4}/gu), r.kimlik).toHaveLength(1);
  });

  test("VERBİS kaydının değerlendirilmediği KVKK kuralı dönen her yanıtta tek satırla söylenir; yalnız işleyene söylenmez", async () => {
    const SATIR = "6698 m.16 (VERBİS kaydı) değerlendirilmedi; istisnaları Kurul kararlarındadır.";
    const verbis = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("VERBİS"));
    for (const veri_isleme_rolu of [undefined, "bilinmiyor", "sorumlu", "her_ikisi"]) expect(verbis(await sor({ profil: { kisisel_veri: true, ...(veri_isleme_rolu !== undefined && { veri_isleme_rolu }) } })), String(veri_isleme_rolu)).toEqual([SATIR]);
    expect(verbis(await sor({ profil: { kisisel_veri: true }, kimlikler: ["kvkk.isleme.genel_ilkeler"] }))).toEqual([SATIR]);
    for (const girdi of [{ profil: { kisisel_veri: true, veri_isleme_rolu: "isleyen" } }, { profil: { kisisel_veri: false, ozel_nitelikli_veri: false } }, { profil: { kisisel_veri: true }, alanlar: ["e_ticaret"] }]) expect(verbis(await sor(girdi)), JSON.stringify(girdi)).toEqual([]);
    // m.16'ya dayanan bir kural yayımlanırsa satır yanlış olur: kaldırılmalı
    expect(gercek.katalog.kurallar.filter((r) => r.durum !== "taslak" && [...r.dayanaklar, ...(r.istisnalar ?? []).map((i) => i.dayanak)].some((d) => d.tr_uri.startsWith("tr://kanun/6698/m16"))).map((r) => r.kimlik)).toEqual([]);
  });

  // Canlı ölçüm (27 Aralık 2026): dört işin dördünde ajan yükümlülüğe baktı, hiçbirinde programı abone etmedi.
  test("bildirim Worker'ı bağlıysa abonelik notu yazılır; ipucunu, uyarıları ve bütçeyi değiştirmez", async () => {
    const bagsiz = yeniDuzen();
    const bagli = yeniDuzen();
    (bagli.ctx.env as { BILDIRIM?: unknown }).BILDIRIM = { cagir: () => Promise.reject(new Error("çağrılmamalı")) };
    const profil = { kisisel_veri: true, b2c_satis: true };
    const isler: [string, (ctx: FederasyonBaglami) => Promise<Zarf>][] = [
      ["uyum_kontrol", (ctx) => uyumKontrolZarfi(ctx, { profil, isaretci: false }, gomuluUyumKaynagi())],
      ["saklama", (ctx) => uyumKontrolZarfi(ctx, { profil, sorular: ["ne_kadar_saklanir"], isaretci: false }, gomuluUyumKaynagi())],
      ["sema_tara", (ctx) => semaTaraZarfi(ctx, { sema: "CREATE TABLE uye (tckn text, telefon text)", isaretci: false }, gomuluUyumKaynagi())],
    ];
    for (const [ad, is] of isler) {
      const [yok, var_] = [await is(bagsiz.ctx), await is(bagli.ctx)];
      expect(yok.sorgu_yorumu.notlar, ad).not.toContain(ABONELIK_NOTU);
      expect(var_.sorgu_yorumu.notlar.filter((n) => n === ABONELIK_NOTU), ad).toHaveLength(1);
      expect(var_.sorgu_yorumu.notlar.indexOf(ABONELIK_NOTU), ad).toBe(1); // uzun yanıtın sonunda kaybolmasın
      expect([var_.agent_action_hint, var_.uyari], ad).toEqual([yok.agent_action_hint, yok.uyari]);
      expect(baytSayisi(var_), ad).toBeLessThanOrEqual(ad === "saklama" ? SAKLAMA_YANIT_BAYT_HEDEFI : YANIT_BAYT_HEDEFI);
    }
    const tek = await uyumKontrolZarfi(bagli.ctx, { profil, kimlikler: ["kvkk.aydinlatma.zorunlu_unsurlar"], isaretci: false }, gomuluUyumKaynagi());
    expect(tek.sorgu_yorumu.notlar).not.toContain(ABONELIK_NOTU);
    expect(ABONELIK_NOTU.length).toBeLessThanOrEqual(200);
  });

  // Canlı deneme (27 Aralık 2026): ajan metnin kapıdan okunduğunu bilmediği için GDPR'ı ezberden yazdı.
  test("AB'de kullanıcı olabilirse GDPR'ın nereden okunacağı yazılır", async () => {
    const gdpr = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("GDPR"));
    for (const kullanici_ulkeleri of [undefined, "bilinmiyor", ["TR", "DE"], ["NO"]]) {
      const [not, ...fazla] = gdpr(await sor({ profil: { kisisel_veri: true, ...(kullanici_ulkeleri !== undefined && { kullanici_ulkeleri }) } }));
      expect(fazla).toEqual([]);
      expect(ResmiVeriGirdisi.parse(JSON.parse(/resmi_veri (\{[^}]*\})/u.exec(not!)![1]!))).toEqual({ kaynak: AB_HUKUKU, kimlik: "cellar:32016R0679", sorgu: "Article 17" });
      expect(not).toContain("Türkiye'de kendiliğinden bağlayıcı değildir");
      expect(not).toContain("mal ya da hizmet sunuyorsanız uygulanıp uygulanmadığını Article 3'ten okuyun"); // yalnız önceki cümle, AB'de kullanıcısı olana «uygulanmaz» diye okunur
    }
    for (const girdi of [{ profil: { kisisel_veri: true, kullanici_ulkeleri: ["TR"] } }, { profil: { elektronik_ticaret: true } }, { profil: { kisisel_veri: true }, alanlar: ["e_ticaret"] }, { profil: { kisisel_veri: true }, kimlikler: ["kvkk.isleme.genel_ilkeler"] }])
      expect(gdpr(await sor(girdi)), JSON.stringify(girdi)).toEqual([]);
  });

  test("hedef boyut yine aşılmaz", async () => {
    for (const { kimlik, profil } of FIKSTUR_PROFILLERI) for (const ek of [{}, { alanlar: ["kvkk"] }]) expect(baytSayisi(await sor({ profil, ...ek })), kimlik).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });
});

describe("R2 I-1: kimlikler (tam kayıt seçimi), özet alanları ve öncelik sırası", () => {
  const CELISKI = { not: "TEST çelişki notu: kaynak ikincil.", tr_uri: [] as string[] };
  const ISTISNA = { ozet: "TEST istisna özeti", dayanak: dayanak("tr://kanun/6698/m28") };

  test("ozet_uc_alani_tasir: celiski_notu_var, istisna_sayisi, parametre_sayisi gerçek kural kaydından (varlık/sayı; metin özette yok)", async () => {
    const d = yeniDuzen();
    const notlu = kural({ kimlik: "kvkk.t.zz_notlu", tetik: { kisisel_veri: true }, celiski_taramasi: "kismi", celiski_notu: CELISKI, istisnalar: [ISTISNA, { ...ISTISNA, ozet: "TEST ikinci" }], parametreler: [{ ad: "a", deger: 1, birim: null, olcum_baslangici: null }] });
    const normal = buyukKatalog(45, { kisisel_veri: true });
    // notsuz bir kuralın tam kaydı istenir: notlu kural özet kalır (özet metin taşımaz, yalnız varlık/sayı)
    const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: [normal[0]!.kimlik], isaretci: false }, kaynak([...normal, notlu]));
    const s = uyumSonucu(z);
    const ozetler = s.yukumlulukler_ozeti;
    expect(ozetler.length).toBe(45);
    for (const o of ozetler) {
      expect(Object.keys(o).sort(), o.kimlik).toEqual(OZET_ANAHTARLARI);
      if (o.kimlik === "kvkk.t.zz_notlu") expect(o).toMatchObject({ celiski_notu_var: true, istisna_sayisi: 2, parametre_sayisi: 1 });
      else expect(o).toMatchObject({ celiski_notu_var: false, istisna_sayisi: 0, parametre_sayisi: 1 }); // sentetik kural: bir parametre; not/istisna yok
    }
    expect(JSON.stringify(ozetler)).not.toContain("TEST çelişki notu"); // metin özette YOK
    expect(JSON.stringify(ozetler)).not.toContain("TEST istisna özeti");
    // kimlikler verilmeden, bütçe elverişliyken notlu kural öncelikle TAM kayıt olur
    const z2 = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([...normal, notlu]));
    const tamNotlu = uyumSonucu(z2).yukumlulukler.find((r) => r.kimlik === "kvkk.t.zz_notlu");
    expect(tamNotlu, "çelişki notu/istisnası olan kural tam kayıt aldı").toBeDefined();
    expect(tamNotlu).toMatchObject({ celiski_notu: CELISKI, istisnalar: [expect.anything(), expect.anything()] });
  });

  test("tam_kayit_onceligi: celiski_notu/istisnasi olanlar kimlik sırasında SONDA olsa da tam kayıt alır; kesin yükümlülük bekleyenden önce; profile özgüllük bunların ardından", async () => {
    const d = yeniDuzen();
    // 49 dolgu kuralı: bütçe izli iki kurala yeter, üçüncü bir tam kayda yetmez (nöbet bölümü yanıtta yer tutar)
    const normal = buyukKatalog(49, { kisisel_veri: true }, { alan: "kvkk" }).map((r, i) => ({ ...r, kimlik: `kvkk.t.a_${String(i).padStart(2, "0")}` }));
    const notlu = kural({ kimlik: "kvkk.t.zz_notlu", tetik: { kisisel_veri: true }, celiski_taramasi: "kismi", celiski_notu: CELISKI });
    const istisnali = kural({ kimlik: "kvkk.t.zz_istisnali", tetik: { kisisel_veri: true }, istisnalar: [ISTISNA] });
    const bekleyenNotlu = kural({ kimlik: "kvkk.t.zz_bekleyen_notlu", tetik: { tum: [{ kisisel_veri: true }, { yurt_disi_aktarim: true }] }, celiski_taramasi: "kismi", celiski_notu: CELISKI });
    const z = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: "bilinmiyor" }, isaretci: false }, kaynak([...normal, notlu, istisnali, bekleyenNotlu]));
    const s = uyumSonucu(z);
    const tam = s.yukumlulukler.map((r) => r.kimlik);
    expect([...tam].sort()).toEqual(["kvkk.t.zz_istisnali", "kvkk.t.zz_notlu"]);
    // notlu/istisnalı iki kural tam kayıtların İLKİ (yükümlülükler kimliğe göre sıralı yazılır; tam kümede bulunmaları öncelikle olur)
    expect(s.yukumlulukler_ozeti.length).toBeGreaterThan(10);
    expect(s.yukumlulukler_ozeti.some((o) => o.kimlik === "kvkk.t.a_00")).toBe(true); // alfabetik ilk, notsuz kural özet
    // bekleyen (tetiği bilinmeyen) notlu kural kesin yükümlülüklerden SONRA gelir; bu bütçede koşullu kural tam kayıt almaz
    expect(s.kosullu.map((r) => r.kimlik)).not.toContain("kvkk.t.zz_bekleyen_notlu");
  });

  test("kimlikler_yalniz_istenenler_tam: tam kayıt YALNIZ istenenlerdir, diğerleri özet; hiçbir kural düşmez; ≤ 24 KiB; sorgu kimlikleri yansıtır", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(50, { kisisel_veri: true });
    const istenen = [kurallar[49]!.kimlik, kurallar[7]!.kimlik]; // kimlik sırasında sonda ve ortada
    const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: istenen, isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    expect(s.yukumlulukler.map((r) => r.kimlik).sort()).toEqual([...istenen].sort());
    expect(yukSayisi(s)).toBe(50);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(z.uyari).not.toContain("yanit_hedefi_asildi");
    expect(z.uyari).toContain("yanit_kirpildi");
    expect(notlar(z)).toContain("Tam kayıtlar kimlikler ile istenen kurallarla sınırlandı");
    expect(notlar(z)).toContain("kimlikler: [kimlik, …]");
    expect(z.sorgu).toEqual({ kimlikler: istenen, isaretci: false });
    // profil sorguda yinelenmez (R2 M-10)
    expect(JSON.stringify(z.sorgu)).not.toContain("kisisel_veri");
    expect(s.profil).toEqual({ kisisel_veri: true });
  });

  test("kimlikler_butceye_sigmayan: 12 istenen kuralın hepsi sığmazsa sığdığı kadarı (öncelik sırasıyla) tam, kalanı notta; yanıt ≤ 24 KiB", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(44, { kisisel_veri: true });
    const istenen = kurallar.slice(0, 12).map((r) => r.kimlik);
    const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: [...istenen].reverse(), isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    const tam = s.yukumlulukler.map((r) => r.kimlik);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(z.uyari).not.toContain("yanit_hedefi_asildi");
    expect(tam.length).toBeGreaterThan(0);
    expect(tam.length).toBeLessThan(12);
    for (const k of tam) expect(istenen, k).toContain(k);
    expect(yukSayisi(s)).toBe(44);
    const sigmayan = istenen.filter((k) => !tam.includes(k));
    expect(notlar(z)).toContain(`${istenen.length} istenen kuraldan ${sigmayan.length}'inin tam kaydı yanıt boyut bütçesine`);
    // öncelik sırası belirlenimli: eşit özgüllükte kimlik sırası (istek sırası değil)
    expect([...tam].sort()).toEqual([...istenen].sort().slice(0, tam.length));
  });

  test("kimlikler_olmayan_kimlik: katalogda olmayan, tetiklenmeyen ve TASLAK kimlik AYNI biçimde yok sayılır (filtre_yok_sayildi); taslak içeriği ve varlığı sızmaz", async () => {
    const d = yeniDuzen();
    const TASLAK = kural({ kimlik: "kvkk.t.taslak_gizli", tetik: { kisisel_veri: true }, durum: "taslak", baslik: "GIZLI TASLAK BASLIGI", yukumluluk: "GIZLI TASLAK YUKUMLULUGU" });
    const TETIKLENMEZ = kural({ kimlik: "kvkk.t.tetiklenmez", tetik: { odeme_alma: true } });
    const k = kaynak([AKTARIM, TASLAK, TETIKLENMEZ]);
    const profil = { kisisel_veri: true, yurt_disi_aktarim: true, odeme_alma: false };
    const cagir = async (kimlikler: string[]): Promise<Zarf> => kontrol(d, { profil, kimlikler, isaretci: false }, k);
    const taslakIstegi = await cagir(["kvkk.t.taslak_gizli"]);
    const olmayan = await cagir(["kvkk.t.hic_yok"]);
    const tetiklenmeyen = await cagir(["kvkk.t.tetiklenmez"]);
    for (const z of [taslakIstegi, olmayan, tetiklenmeyen]) {
      expect(z.uyari).toContain("filtre_yok_sayildi");
      expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik)).toEqual([]); // hiçbiri tam kayıt değil
      expect(JSON.stringify(z)).not.toMatch(/GIZLI TASLAK/);
    }
    // not aynı kalıptır; yalnız kimlik değişir
    const kalip = (z: Zarf): string => notlar(z).split("\n").find((n) => n.startsWith("kimlikler: "))!.replace(/\(kvkk\.t\.[a-z_]+\)/, "(X)");
    expect(kalip(taslakIstegi)).toBe(kalip(olmayan));
    expect(kalip(olmayan)).toBe(kalip(tetiklenmeyen));
    expect(kalip(olmayan)).toContain("kimlikler: 1 kimlik bu yanıttaki kurallar arasında yok, yok sayıldı");
    // bir geçerli + bir geçersiz: geçerli tam kayıt olur, geçersiz yok sayılır
    const karisik = await cagir(["kvkk.t.aktarim_bildirimi", "kvkk.t.taslak_gizli"]);
    expect(uyumSonucu(karisik).yukumlulukler.map((r) => r.kimlik)).toEqual(["kvkk.t.aktarim_bildirimi"]);
    expect(karisik.uyari).toContain("filtre_yok_sayildi");
    // kimlikler verilmediyse uyarı yok
    const duz = await kontrol(d, { profil, isaretci: false }, k);
    expect(duz.uyari).not.toContain("filtre_yok_sayildi");
  });

  test("kimlikler_girdi_dogrulamasi: boş, 12'den çok, tekrar, bozuk biçim, tür, uzunluk; hata girilen değeri yansıtmaz", async () => {
    const d = yeniDuzen();
    const hata = async (kimlikler: unknown): Promise<string> => hataMetni(await uyumKontrol({ profil: {}, kimlikler }, d.ctx));
    expect(await hata([])).toContain("kimlikler: en az 1 öğe olmalı");
    expect(await hata(Array.from({ length: 13 }, (_, i) => `kvkk.t.k${i}`))).toContain("kimlikler: en çok 12 öğe olabilir");
    expect(await hata(["kvkk.t.a", "kvkk.t.a"])).toContain("aynı değer birden çok kez verilemez");
    const bozuk = await hata(["SIZINTI-DEGERI.harf"]);
    expect(bozuk).toContain("kimlikler.0: geçersiz biçim (beklenen: küçük harf, rakam ve _ ile yazılmış, noktayla ayrılmış kural kimliği");
    expect(bozuk).not.toContain("SIZINTI");
    expect(await hata(42)).toContain("kimlikler: dizi olarak yazılmalı");
    expect(await hata([42])).toContain("kimlikler.0: beklenen tür metin");
    expect(await hata([`kvkk.${"a".repeat(200)}`])).toContain("kimlikler.0: en çok 200 karakter olabilir");
    // 12 geçerli kimlik kabul edilir (kimlik katalogda olmasa da: yok sayılır)
    const on_iki = Array.from({ length: 12 }, (_, i) => `kvkk.t.k${i}`);
    zarfOku(await uyumKontrol({ profil: {}, kimlikler: on_iki }, d.ctx));
    // sema_tara kimlikler almaz
    expect(hataMetni(await semaTaraAraci({ sema: "CREATE TABLE a (x int)", kimlikler: ["kvkk.t.a"] }, d.ctx))).toContain("bilinmeyen alan: kimlikler");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("gercek_katalog_72_saat: bildirim_en_kisa_surede kuralı özette celiski_notu_var=true taşır; kimlikler ile tam kayıt çelişki notunu getirir (p01/p07/p16)", async () => {
    const KIMLIK = "kvkk.veri_ihlali.bildirim_en_kisa_surede";
    for (const onek of ["p01", "p07", "p16"]) {
      const d = yeniDuzen();
      const profil = fiksturProfili(onek);
      const varsayilan = await kontrol(d, { profil, isaretci: false }, gercek);
      const sv = uyumSonucu(varsayilan);
      const ozet = sv.yukumlulukler_ozeti.find((o) => o.kimlik === KIMLIK);
      const tamVarsayilan = sv.yukumlulukler.find((r) => r.kimlik === KIMLIK);
      expect(ozet !== undefined || tamVarsayilan !== undefined, `${onek}: kural yükümlülük olarak dönmeli`).toBe(true);
      if (ozet !== undefined) expect(ozet.celiski_notu_var, onek).toBe(true);
      const z = await kontrol(d, { profil, kimlikler: [KIMLIK], isaretci: false }, gercek);
      const s = uyumSonucu(z);
      expect(baytSayisi(z), onek).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      const tam = s.yukumlulukler.find((r) => r.kimlik === KIMLIK);
      expect(tam, `${onek}: istenen kural tam kayıt`).toBeDefined();
      expect(tam!.celiski_notu?.not, onek).toContain("72 saat");
      expect(s.yukumlulukler, onek).toHaveLength(1); // yalnız istenen tam
      expect(yukSayisi(s) + kosSayisi(s), `${onek}: hiçbir kural düşmedi`).toBe(yukSayisi(sv) + kosSayisi(sv));
    }
  });

  test("ayrintiya_inme_notu_kimlikler_soyler: yanit_kirpildi notu ve araç açıklaması kimlikler'i anar; eski 'tek ek yol' cümlesi yok", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak(buyukKatalog(60, { kisisel_veri: true })));
    expect(notlar(z)).toContain("kimlikler: [kimlik, …] (en çok 12; özet ya da grup listesindeki kimlikler) ile yeniden çağırın");
    expect(notlar(z)).not.toContain("tek ek yol");
    expect(UYUM_KONTROL_TANIMI.description).toContain("kimlikler");
    expect(UYUM_KONTROL_TANIMI.description).toContain("en çok 12");
  });
});

// --- düzeltme dalgası 2 (N-M1, N-M3, N-M5): kimlikler önek kesmesi, iki kademeli iz önceliği, istenen sırası ------------------------------------

describe("N-M1: kimlikler ile istenen kuralda 'sığanı al, sığmayanı atla' (büyük kural küçüğü engellemez)", () => {
  const CELISKI = { not: "TEST çelişki notu: kaynak ikincil.", tr_uri: [] as string[] };
  /** Tam kaydı ~`kb` KB olan sentetik kural. */
  const dev = (kimlik: string, kb: number, ek: Partial<Kural> = {}): Kural => kural({ kimlik, tetik: { kisisel_veri: true }, yukumluluk: "Uzun sentetik yükümlülük metni. ".repeat(Math.ceil((kb * 1024) / 33)), ...ek });

  test("terfiEt_atla: sığmayan aday atlanır, sonraki küçük aday alınır; atla=false eski davranış (ilk sığmayanda durur)", () => {
    const HEDEF = 24_576;
    const adaylar = [{ kimlik: "buyuk", fark: 8_100 }, { kimlik: "kucuk", fark: 2_443 }];
    const olc = (tam: ReadonlySet<string>): number => 20_000 + (tam.has("buyuk") ? 8_100 : 0) + (tam.has("kucuk") ? 2_443 : 0);
    const atla = terfiEt(adaylar, 20_000, HEDEF, 512, olc, true);
    expect([...atla.tam]).toEqual(["kucuk"]);
    expect(atla.boyut).toBe(22_443);
    const durur = terfiEt(adaylar, 20_000, HEDEF, 512, olc);
    expect([...durur.tam]).toEqual([]); // ön ek: `kimlikler` verilmeyen yolun ilk adımı
    // ölçüm hedefi aşarsa atlamalı kipte de son terfi geri alınır
    const asan = terfiEt([{ kimlik: "a", fark: 100 }, { kimlik: "b", fark: 100 }], 24_000, HEDEF, 0, (tam) => 24_000 + (tam.has("b") ? 2_000 : 0), true);
    expect([...asan.tam]).toEqual(["a"]);
  });

  // S2-M5 önkoşulu değiştirdi: istenen kural artık alan gruplu tabanda da denenir, ≈ 9 KB'lik kural orada sığar (son iddia bloğu). Büyük kural bu yüzden gruplu tabana da sığmayacak boydadır (≈ 18 KB).
  test("entegrasyon: [büyük çelişki notlu (≈ 18 KB), küçük (≈ 1 KB)] istenir → küçük TAM gelir, büyük özette kalır ve notta adıyla sığmadı denir; yanıt ≤ 24 KiB, hiçbir kural düşmez", async () => {
    const d = yeniDuzen();
    const dolgu = buyukKatalog(40, { kisisel_veri: true });
    const buyuk = dev("kvkk.t.aaa_buyuk_notlu", 18, { celiski_taramasi: "kismi", celiski_notu: CELISKI });
    const kucuk = dev("kvkk.t.zzz_kucuk", 1);
    const k = kaynak([...dolgu, buyuk, kucuk]);
    const profil = { kisisel_veri: true };
    // büyük kural TEK BAŞINA istenince de sığmıyorsa (önkoşul): tam kayıt 0
    const tekBuyuk = await kontrol(d, { profil, kimlikler: [buyuk.kimlik], isaretci: false }, k);
    const tekKucuk = await kontrol(d, { profil, kimlikler: [kucuk.kimlik], isaretci: false }, k);
    expect(uyumSonucu(tekBuyuk).yukumlulukler.map((r) => r.kimlik), "önkoşul: büyük kural tek başına sığmıyor").toEqual([]);
    expect(uyumSonucu(tekKucuk).yukumlulukler.map((r) => r.kimlik), "önkoşul: küçük kural tek başına sığıyor").toEqual([kucuk.kimlik]);
    // ikisi birlikte: önceki davranışta büyük kural (öncelik sırasında ilk) küçüğü de engelliyordu
    const z = await kontrol(d, { profil, kimlikler: [buyuk.kimlik, kucuk.kimlik], isaretci: false }, k);
    const s = uyumSonucu(z);
    expect(s.yukumlulukler.map((r) => r.kimlik)).toEqual([kucuk.kimlik]);
    expect(s.yukumlulukler_ozeti.map((o) => o.kimlik)).toContain(buyuk.kimlik); // büyük kural özet olarak yanıtta
    expect(yukSayisi(s)).toBe(42); // hiçbir kural düşmedi
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(z.uyari).not.toContain("yanit_hedefi_asildi");
    expect(notlar(z)).toContain(`2 istenen kuraldan 1'inin tam kaydı yanıt boyut bütçesine`);
    expect(notlar(z)).toContain(buyuk.kimlik);
    expect(notlar(z)).not.toMatch(new RegExp(`sığmadı[^\\n]*${kucuk.kimlik}`)); // küçük kural sığmayanlar arasında anılmaz
    // büyük kural gruplu tabana da sığmıyor, yani ilk seçimde olmayan bir kural gelmiyor: ilk seçim korunur, öbür kurallar özet kalır, gruba inmez (S2-M5)
    expect(s.yukumlulukler_ozeti).toHaveLength(41);
    expect(s.yukumlulukler_gruplari).toEqual([]);
    // ≈ 9 KB'lik kural (bu testin eski boyu) artık küçükle birlikte tam gelir; gruplu tabanda da önce gelen ≈ 18 KB'lik kural atlanır, onu engellemez
    const orta = dev("kvkk.t.bbb_orta", 9);
    const k3 = kaynak([...dolgu, buyuk, orta, kucuk]);
    for (const istenen of [[orta, kucuk], [buyuk, orta], [buyuk, orta, kucuk]]) {
      const y = await kontrol(d, { profil, kimlikler: istenen.map((r) => r.kimlik), isaretci: false }, k3);
      expect(uyumSonucu(y).yukumlulukler.map((r) => r.kimlik)).toEqual(istenen.filter((r) => r !== buyuk).map((r) => r.kimlik));
      expect(yukSayisi(uyumSonucu(y))).toBe(43);
      expect(baytSayisi(y)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    }
  });

  test("istenenlerin hepsi sığıyorsa hepsi tam (atlama yalnız sığmayanı etkiler); sıra belirlenimli", async () => {
    const d = yeniDuzen();
    const k = kaynak([...buyukKatalog(10, { kisisel_veri: true }), dev("kvkk.t.k1", 1), dev("kvkk.t.k2", 1)]);
    const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: ["kvkk.t.k2", "kvkk.t.k1"], isaretci: false }, k);
    expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik).sort()).toEqual(["kvkk.t.k1", "kvkk.t.k2"]);
    expect(notlar(z)).not.toContain("tam kaydı yanıt boyut bütçesine");
    expect(JSON.stringify(await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: ["kvkk.t.k1", "kvkk.t.k2"], isaretci: false }, k))).toBe(JSON.stringify(z) /* istek sırası sonucu değiştirmez; sorgu yansıması hariç aşağıda */.replace('"kimlikler":["kvkk.t.k2","kvkk.t.k1"]', '"kimlikler":["kvkk.t.k1","kvkk.t.k2"]'));
  });
});

describe("N-M3/N-M5: yükseltme sırası — çelişki notu, sonra istisna; istenen her şeyden önce", () => {
  const CELISKI = { not: "TEST çelişki notu: kaynak ikincil.", tr_uri: [] as string[] };
  const ISTISNA = { ozet: "TEST istisna özeti", dayanak: dayanak("tr://kanun/6698/m28") };
  const aday = (kimlik: string, ek: Partial<{ istenen: boolean; iz: number; bekliyor: boolean; ozgul: number; gerekce: boolean }> = {}) => ({ kimlik, istenen: false, iz: 0, bekliyor: false, ozgul: 0, gerekce: false, fark: 100, ...ek });
  const sirala = (adaylar: ReturnType<typeof aday>[]): string[] => [...adaylar].sort((a, b) => adayKarsilastir(a as never, b as never)).map((a) => a.kimlik);

  test("adayKarsilastir: istenen EN ÖNCE (bekleyen, izsiz, kimlik sonda olsa da); sonra kesin yükümlülük; sonra iz derecesi (not > istisna > yok); sonra özgüllük; sonra gerekçe; sonra kimlik", () => {
    // N-M5: istenen satırı silinirse bu sıralama bozulur (kimlik "z" ve bekliyor olan istenen, iz=2 olan istenmeyenin önüne geçmeli)
    expect(sirala([aday("a_notlu", { iz: 2 }), aday("z_istenen_bekleyen", { istenen: true, bekliyor: true })])).toEqual(["z_istenen_bekleyen", "a_notlu"]);
    expect(sirala([aday("a", { bekliyor: true, iz: 2 }), aday("b", { iz: 0 })])).toEqual(["b", "a"]); // kesin, bekleyenden önce (iz bunu aşmaz)
    // N-M3: iki kademe
    expect(sirala([aday("a_istisnali", { iz: 1 }), aday("b_notlu", { iz: 2 }), aday("c_duz", { iz: 0 })])).toEqual(["b_notlu", "a_istisnali", "c_duz"]);
    expect(sirala([aday("a", { ozgul: 1 }), aday("b", { ozgul: 3 })])).toEqual(["b", "a"]);
    expect(sirala([aday("a", { iz: 1, ozgul: 0 }), aday("b", { iz: 1, ozgul: 2 })])).toEqual(["b", "a"]); // aynı iz derecesinde özgüllük
    expect(sirala([aday("a"), aday("b", { gerekce: true })])).toEqual(["b", "a"]);
    expect(sirala([aday("b"), aday("a")])).toEqual(["a", "b"]);
  });

  test("entegrasyon: bütçe tek izli kurala yetiyorsa çelişki NOTLU kural istisnalıdan önce tam kayıt alır (kimlik sırasında sonda olsa da)", async () => {
    const d = yeniDuzen();
    const dolgu = buyukKatalog(35, { kisisel_veri: true });
    const uzun = "Uzun sentetik yükümlülük metni. ".repeat(160); // ≈ 5 KB
    const istisnali = kural({ kimlik: "kvkk.t.aaa_istisnali", tetik: { kisisel_veri: true }, istisnalar: [ISTISNA], yukumluluk: uzun });
    const notlu = kural({ kimlik: "kvkk.t.zzz_notlu", tetik: { kisisel_veri: true }, celiski_taramasi: "kismi", celiski_notu: CELISKI, yukumluluk: uzun });
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([...dolgu, istisnali, notlu]));
    const s = uyumSonucu(z);
    const tam = s.yukumlulukler.map((r) => r.kimlik);
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(tam, "önkoşul: iki izli kuraldan yalnız biri sığar").toHaveLength(1);
    expect(tam).toEqual(["kvkk.t.zzz_notlu"]);
    expect(s.yukumlulukler_ozeti.map((o) => o.kimlik)).toContain("kvkk.t.aaa_istisnali");
    expect(yukSayisi(s)).toBe(37);
  });

  test("gercek_katalog: fikstür profillerinde çelişki notlu kesin yükümlülük tam kayıt olarak yanıta ulaşır (önceden özette kalıyordu)", async () => {
    for (const onek of ["p01", "p02", "p05", "p07", "p16"]) {
      const d = yeniDuzen();
      const z = await kontrol(d, { profil: fiksturProfili(onek), isaretci: false }, gercek);
      const s = uyumSonucu(z);
      expect(baytSayisi(z), onek).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(s.yukumlulukler.some((r) => r.celiski_notu !== null && r.celiski_notu !== undefined), `${onek}: çelişki notlu kural tam kayıt`).toBe(true);
    }
  });
});

describe("R2 I-2: kapsam_disi süzgeçten bağımsız (araç düzeyi)", () => {
  test("alanlar_kvkk_suzgeci_kapsam_disi_gurultusu_uretmez: katalogda kuralı olan konular (e-ticaret, ticari ileti, internet rolleri) kapsam dışı değildir; bunlar için arama başlamaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("1", "5651", "Örnek Kanun")]));
    const profil = fiksturProfili("p01");
    const z = await kontrol(d, { profil, alanlar: ["kvkk"], isaretci: true }, gercek);
    const s = uyumSonucu(z);
    for (const konu of ["elektronik_ticaret", "b2c_satis", "ticari_ileti", "internet_hizmet_rolleri"]) expect(s.kapsam_disi, konu).not.toContain(konu);
    // aranan konular yalnız gerçekten kapsam dışı olanlardır
    const aranan = d.bekci.kaynaga("bedesten", "mevzuat_ara").map((i) => String((i.govde as Json).ad));
    for (const ifade of aranan) expect(ifade, "süzgeç yüzünden yanlış arama").not.toMatch(/elektronik ticaret|ticari elektronik ileti|internet ortamında/i);
    // süzgeçsiz çağrıyla aynı kapsam_disi
    const suzgecsiz = await kontrol(d, { profil, isaretci: false }, gercek);
    expect(s.kapsam_disi).toEqual(uyumSonucu(suzgecsiz).kapsam_disi);
  });
});

describe("R2 I-3: banka veri yeri (taslak, daha kısıtlayıcı) — araç düzeyi", () => {
  test("p16_p17_belirlenemedi_ve_insan_incelemesi: değer çözülmedi + require_human_review; taslak kimliği/başlığı/metni yanıtta yok", async () => {
    for (const onek of ["p16", "p17"]) {
      const d = yeniDuzen();
      const z = await kontrol(d, { profil: fiksturProfili(onek), sorular: ["veri_nerede_durabilir"], isaretci: false }, gercek);
      const s = uyumSonucu(z);
      expect(s.veri_yeri!.deger, onek).toBe("belirlenemedi");
      expect(z.agent_action_hint, onek).toBe("require_human_review");
      expect(z.uyari, onek).toContain("veri_yeri_cozulmedi");
      expect(s.veri_yeri!.aciklama, onek).toContain("kaynağı henüz doğrulanmamış");
      expect(s.veri_yeri!.aciklama, onek).toContain("içeriği yanıtta gösterilmez");
      expect(notlar(z), onek).toContain("bir hukukçuya danışın");
      const metin = JSON.stringify(z);
      for (const gizli of ["yonetmelik_yurt_ici_saklama", "banka_usul_esaslari", "genelge_2019_12_kamu_verisi", "TASLAK", "DOĞRULANMADI"]) expect(metin, `${onek}: ${gizli}`).not.toContain(gizli);
      expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    }
    // bankacılık dışı profil (p01): doğrulanmamış kısıt notu YOK
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: fiksturProfili("p01"), sorular: ["veri_nerede_durabilir"], isaretci: false }, gercek);
    expect(uyumSonucu(z).veri_yeri!.aciklama).not.toContain("kaynağı henüz doğrulanmamış");
  });
});

describe("R2 I-5: genel not durum karışımından; hukukcu_onayli hiçbir yerde iddia edilmez", () => {
  test("genelNot_durum_karisimi: ajan_incelemeli sayısı, yalnız kaynak doğrulandı sayısı; hukukçu onayı iddia edilmez", () => {
    const karisik = genelNot(["ajan_incelemeli", "ajan_incelemeli", "kaynak_dogrulandi"]);
    expect(karisik).toContain("2 kural ajan incelemelidir (hukukçu onaylı DEĞİL)");
    expect(karisik).toContain("1 kural yalnız kaynak doğrulandı (bağımsız hukuki inceleme yok)");
    const yalnizKaynak = genelNot(["kaynak_dogrulandi"]);
    expect(yalnizKaynak).not.toContain("ajan incelemelidir");
    expect(yalnizKaynak).toContain("1 kural yalnız kaynak doğrulandı");
    expect(genelNot([])).toContain("hukukçu onaylı DEĞİL");
    const onayli = genelNot(["hukukcu_onayli"]);
    expect(onayli).toContain("gerçek hukukçu onayı doğrulanamaz");
    expect(onayli).toContain("ajan incelemeli gibi ele alın");
    for (const n of [karisik, yalnizKaynak, genelNot([]), onayli]) {
      expect(n).not.toMatch(/uygundur|compliant/i);
      expect(n).toContain("hukuki görüş ya da uygunluk değerlendirmesi değildir");
    }
  });

  test("yanit_notu_gercek_karisimi_soyler: yalnız kaynak doğrulandı kuralı varsa not ajan incelemeli demez; durum karışımı yanıttaki kurallara göre", async () => {
    const d = yeniDuzen();
    const KAYNAK = kural({ kimlik: "kvkk.t.yalniz_kaynak", tetik: { kisisel_veri: true }, durum: "kaynak_dogrulandi" });
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([KAYNAK]));
    expect(notlar(z)).toContain("yanıttaki kuralların durumu: 1 kural yalnız kaynak doğrulandı (bağımsız hukuki inceleme yok)");
    expect(notlar(z)).not.toContain("ajan incelemelidir");
    expect(uyumSonucu(z).yukumlulukler[0]!.inceleme_notu).toBe("yalnız kaynak doğrulandı; bağımsız hukuki inceleme yok; çelişki taraması yapıldı (bulgular varsa celiski_notu'nda; çelişki bulunmaması kuralın doğruluğu demek değildir)");
    const karisik = await kontrol(d, { profil: { kisisel_veri: true, yurt_disi_aktarim: false }, isaretci: false }, kaynak([KAYNAK, AKTARIM, kural({ kimlik: "kvkk.t.ajan", tetik: { kisisel_veri: true } })]));
    expect(notlar(karisik)).toContain("1 kural ajan incelemelidir (hukukçu onaylı DEĞİL); 1 kural yalnız kaynak doğrulandı");
  });

  test("gercek_katalog_hukukcu_onayli_yok: 20 fikstür profili + sema yanıtlarında 'hukukcu_onayli' ya da 'hukukçu onaylı' (DEĞİL/değil dışında) geçmez", async () => {
    const d = yeniDuzen();
    for (const p of FIKSTUR_PROFILLERI) {
      const z = await kontrol(d, { profil: p.profil, sorular: ["veri_nerede_durabilir"], isaretci: false }, gercek);
      const metin = JSON.stringify(z);
      expect(metin, p.kimlik).not.toContain("hukukcu_onayli");
      expect(metin.replace(/hukukçu onaylı (DEĞİL|değil)/g, ""), p.kimlik).not.toMatch(/hukukçu onaylı/i);
      expect(metin, p.kimlik).not.toMatch(/uygundur|compliant/i);
    }
    expect(gercek.katalog.kurallar.filter((k) => k.durum === "hukukcu_onayli")).toEqual([]);
  });
});

describe("R2 I-6: profil çelişkisi uyarısı (araç düzeyi)", () => {
  // Uyarıyı susturmak için satış alanını `false` yapan ajan 6563 ve 6502 kurallarını düşürürdü: uyarının önlediğinden büyük kayıp.
  test("isletme_turu_cifti: not, satış alanını değil isletme_turu'nu düzelttirir; başka çiftlerin notu aynı kalır", async () => {
    const d = yeniDuzen();
    const celiskiNotu = async (profil: Record<string, unknown>): Promise<string | undefined> =>
      (await kontrol(d, { profil, isaretci: false }, kaynak([OZEL_NITELIKLI, AKTARIM]))).sorgu_yorumu.notlar.find((n) => n.startsWith("profil_celiskisi:"));
    const GENEL =
      ": profilde açıkça bildirilen bu değer çiftleri birbiriyle bağdaşmıyor; profil OLDUĞU GİBİ değerlendirildi (sonuç değişmedi) ama bu çelişki kuralların beklenenden azını ya da çoğunu getirmiş olabilir. " +
      "Hangisinin doğru olduğunu belirleyip profili düzelterek yeniden sorun.";
    const EK = " isletme_turu çiftinde emin değilseniz isletme_turu'nu \"bilinmiyor\" yazın; satış alanını uyarı kalksın diye false yapmayın.";
    const OZEL = { kisisel_veri: false, ozel_nitelikli_veri: true };
    expect(await celiskiNotu(OZEL)).toBe(`profil_celiskisi:kisisel_veri+ozel_nitelikli_veri${GENEL}`);
    expect(await celiskiNotu({ elektronik_ticaret: false, aracilik_hizmeti: true })).toBe(`profil_celiskisi:elektronik_ticaret+aracilik_hizmeti${GENEL}`); // satış alanı var, isletme_turu yok
    for (const alan of ["elektronik_ticaret", "aracilik_hizmeti", "b2c_satis"]) expect(await celiskiNotu({ isletme_turu: "yok", [alan]: true }), alan).toBe(`profil_celiskisi:isletme_turu+${alan}${GENEL}${EK}`);
    // Ek yalnız isletme_turu çifti varken ve bir kez yazılır; çelişmeyen isletme_turu onu getirmez.
    expect(await celiskiNotu({ ...OZEL, isletme_turu: "yok", elektronik_ticaret: true, b2c_satis: true })).toBe(
      `profil_celiskisi:isletme_turu+b2c_satis, profil_celiskisi:isletme_turu+elektronik_ticaret, profil_celiskisi:kisisel_veri+ozel_nitelikli_veri${GENEL}${EK}`,
    );
    expect(await celiskiNotu({ ...OZEL, isletme_turu: "yok" })).toBe(`profil_celiskisi:kisisel_veri+ozel_nitelikli_veri${GENEL}`);
    expect(await celiskiNotu({ isletme_turu: "sirket", elektronik_ticaret: true })).toBeUndefined();
  });

  test("profil_celiskisi_uyari_ve_not: uyarı kayıtlı, not iki alanı söyler, profil/sonuç değişmez; çelişkisiz profilde yok", async () => {
    const d = yeniDuzen();
    const celisen = { kisisel_veri: false, ozel_nitelikli_veri: true };
    const z = await kontrol(d, { profil: celisen, isaretci: false }, kaynak([OZEL_NITELIKLI, AKTARIM]));
    expect(z.uyari).toContain("profil_celiskisi:kisisel_veri+ozel_nitelikli_veri");
    expect(notlar(z)).toContain("profil_celiskisi:kisisel_veri+ozel_nitelikli_veri: profilde açıkça bildirilen bu değer çiftleri birbiriyle bağdaşmıyor");
    expect(notlar(z)).toContain("profil OLDUĞU GİBİ değerlendirildi (sonuç değişmedi)");
    expect(uyumSonucu(z).profil).toEqual(celisen); // profil yansıması değişmedi
    const temiz = await kontrol(d, { profil: { kisisel_veri: true, ozel_nitelikli_veri: true }, isaretci: false }, kaynak([OZEL_NITELIKLI, AKTARIM]));
    expect(temiz.uyari.some((u) => u.startsWith("profil_celiskisi:"))).toBe(false);
    expect(notlar(temiz)).not.toContain("profil_celiskisi");
    // sonuç: çelişen profil, aynı kuralları ÇELİŞKİSİZ eşdeğeriyle karşılaştırılabilir değil; yalnız uyarı eklenir (yükümlülük kümesi motorun kendi çıktısıdır)
    const saf = uyumDegerlendir(katalog(OZEL_NITELIKLI, AKTARIM), celisen, { simdi: new Date(d.saat.now) });
    expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik)).toEqual(saf.yukumlulukler.map((r) => r.kimlik));
  });
});

describe("R2 I-7: isaretci varsayılanı false (ağ yok, ölçülmemiş gecikme)", () => {
  test("isaretci_verilmezse_ag_yok: uyum_kontrol ve sema_tara; not açmanın yolunu söyler; açıkça false 'verildi' der", async () => {
    const profil = { kisisel_veri: true, log_tutma: true, odeme_alma: true };
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("1", "5651", "Örnek Kanun")]));
    const z = await kontrol(d, { profil }, kaynak([]));
    expect(d.bekci.cagrilar).toHaveLength(0);
    expect(fetchGozcusu).not.toHaveBeenCalled();
    expect(uyumSonucu(z).isaretciler).toEqual([]);
    expect(notlar(z)).toContain("işaretçi araması varsayılan olarak kapalı (isaretci=false); yapılmadı");
    expect(notlar(z)).toContain("Aramak için isaretci=true verin (canlıda ölçülmedi");
    expect(z.sorgu).toEqual({}); // isaretci verilmedi: sorguda yok
    const acikFalse = await kontrol(d, { profil, isaretci: false }, kaynak([]));
    expect(notlar(acikFalse)).toContain("isaretci=false verildi; işaretçi araması yapılmadı");
    expect(notlar(acikFalse)).not.toContain("varsayılan olarak kapalı");
    expect(d.bekci.cagrilar).toHaveLength(0);
    // açıkça true: arama yapılır
    const acik = await kontrol(d, { profil, isaretci: true }, kaynak([]));
    expect(d.bekci.cagrilar.length).toBeGreaterThan(0);
    expect(uyumSonucu(acik).isaretciler.length).toBeGreaterThan(0);
    // yükümlülükler her iki durumda aynı
    expect(uyumSonucu(acik).yukumlulukler).toEqual(uyumSonucu(z).yukumlulukler);
    // sema_tara: varsayılan ağsız
    const d2 = yeniDuzen();
    await tara(d2, { sema: "CREATE TABLE a (email text)", profil });
    expect(d2.bekci.cagrilar).toHaveLength(0);
  });

  test("isaretci_aciklamasi_ve_arac_tanimi: varsayılan false, canlıda ölçülmedi, isteğe bağlı; eski 'varsayılan true' yok", () => {
    const sozlesme = JSON.parse(readFileSync(join(KOK, "contract", "araclar.json"), "utf-8")) as { araclar: { name: string; inputSchema: Json }[] };
    for (const ad of ["uyum_kontrol", "sema_tara"]) {
      const aciklama = sozlesme.araclar.find((x) => x.name === ad)!.inputSchema.properties.isaretci.description as string;
      expect(aciklama, ad).toContain("VARSAYILAN false");
      expect(aciklama, ad).toContain("ÖLÇÜLMEDİ");
      expect(aciklama, ad).toContain("isteğe bağlı");
    }
    expect(UYUM_KONTROL_TANIMI.description).toContain("isaretci VARSAYILAN false");
    expect(UYUM_KONTROL_TANIMI.description).not.toMatch(/isaretci=true \(varsayılan\)/);
    expect(SEMA_TARA_TANIMI.description).toContain("isaretci VARSAYILAN false");
  });
});

describe("R2 M-6: hata iletisi geçerli değerleri söyler", () => {
  test("alanlar_sorular_gecersiz_deger_listesi: 'bilinmiyor' önerilmez; kapalı sözlük değerleri listelenir; girilen değer yansıtılmaz", async () => {
    const d = yeniDuzen();
    const a = hataMetni(await uyumKontrol({ profil: {}, alanlar: ["SIZINTI_ALAN"] }, d.ctx));
    expect(a).toContain('alanlar.0: geçersiz değer (beklenen: "kvkk" | ');
    for (const alan of KURAL_ALANLARI) expect(a).toContain(`"${alan}"`);
    expect(a).not.toContain("SIZINTI");
    expect(a).not.toContain("bilinmiyor");
    const s = hataMetni(await uyumKontrol({ profil: {}, sorular: ["SIZINTI_SORU"] }, d.ctx));
    expect(s).toContain('sorular.0: geçersiz değer (beklenen: "veri_nerede_durabilir" | "ne_kadar_saklanir")');
    expect(s).not.toContain("SIZINTI");
    // tekrar: ileti bir kez, yol önekinden sonra
    const t = hataMetni(await uyumKontrol({ profil: {}, alanlar: ["kvkk", "kvkk"] }, d.ctx));
    expect(t).toContain("alanlar: aynı değer birden çok kez verilemez");
    expect(t).not.toContain("alanlar: alanlar:");
  });

  test("profil_alani_gecersiz_deger: birleşim alanında geçerli değerler ve 'bilinmiyor' söylenir; tür uyuşmazlığı beklenen türü söyler; dizi tekrarı özel ileti", async () => {
    const d = yeniDuzen();
    const sektor = hataMetni(await uyumKontrol({ profil: { sektor: "SIZINTI_SEKTOR" } }, d.ctx));
    expect(sektor).toContain("profil.sektor: geçersiz değer (beklenen: ");
    expect(sektor).toContain('"e_ticaret"');
    expect(sektor).not.toContain("SIZINTI");
    const sayi = hataMetni(await uyumKontrol({ profil: { calisan_sayisi: "cok" } }, d.ctx));
    expect(sayi).toContain("profil.calisan_sayisi: geçersiz değer (beklenen: sayı");
    expect(sayi).not.toContain("cok");
    const tekrar = hataMetni(await uyumKontrol({ profil: { isleme_sartlari: ["acik_riza", "acik_riza"] } }, d.ctx));
    expect(tekrar).toContain("profil.isleme_sartlari: aynı değer birden çok kez yazılamaz");
    const tam = hataMetni(await uyumKontrol({ profil: { calisan_sayisi: 2.5 } }, d.ctx));
    expect(tam).toContain("profil.calisan_sayisi");
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

describe("R2 M-8/M-9: kapsam_disi notu false değerli alanları açıklar; araç açıklamasının zorunlu cümleleri", () => {
  test("kapsam_disi_notu_false_degerli_alan_gurultusu_degildir: false beyan listede görünebilir ama eksiklik/yükümlülük bulgusu sayılmaz (not söyler); ağ aramasını başlatmaz", async () => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil: { kisisel_veri: true, log_tutma: false, odeme_alma: false }, isaretci: true }, kaynak([]));
    expect(uyumSonucu(z).kapsam_disi).toEqual(expect.arrayContaining(["log_tutma", "odeme_alma"])); // süzgeçten bağımsız ve dürüst: kural olmayan her dolu alan
    expect(notlar(z)).toContain("Değeri false olan bir alanın listede görünmesi (örn. odeme_alma: false) yalnız o beyanın katalogda bir kuralın tetiğinde kullanılmadığını söyler");
    expect(notlar(z)).toContain("bir eksiklik ya da yükümlülük bulgusu değildir");
    expect(d.bekci.cagrilar).toHaveLength(0); // false değerli alan arama başlatmaz
  });

  // Uzunluk sınırı bütün araçlar için karakterle sınanır: araclar-listesi.test.ts `arac_aciklamasi_karakter_siniri`.
  test("arac_aciklamasi_zorunlu_cumleler: uyum_kontrol açıklaması kısalsa da zorunlu cümleler korunur", () => {
    for (const parca of ["KARAR VERMEZ", "BOŞ LİSTE bir bulgu değildir", "ÇÖZÜLMEDİ", "'uygundur' ya da 'yükümlülük yok' demez", "hukukçu onaylı DEĞİLDİR", "profil_celiskisi:", "kimlikler", "isaretci VARSAYILAN false"]) {
      expect(UYUM_KONTROL_TANIMI.description, parca).toContain(parca);
    }
  });
});

describe("N-M6 / N-M8 / N-M10: sektör kapsam notu, tür adı, veri yeri ifadesi", () => {
  test("N-M6 sektöre özgü kural yoksa tek cümleyle söylenir; tetiği o sektöre bağlı kural varsa (kamu, bankacilik) ya da sektör bilinmiyorsa söylenmez", async () => {
    for (const sektor of ["saglik", "egitim", "oyun", "saas", "fintech_odeme", "diger", "e_ticaret"]) {
      const z = await kontrol(yeniDuzen(), { profil: { sektor, kisisel_veri: true }, isaretci: false }, gercek);
      const satirlar = z.sorgu_yorumu.notlar.filter((n) => n.includes(`sektor=${sektor}`));
      expect(satirlar, sektor).toHaveLength(1);
      expect(satirlar[0], sektor).toContain("katalogda tetiği bu sektöre bağlı (sektöre özgü) kural yok");
      expect(satirlar[0], sektor).toContain("profilin diğer alanlarından");
      expect(satirlar[0], sektor).not.toMatch(/uygundur|taslak/i);
      expect(baytSayisi(z), sektor).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    }
    for (const profil of [{ sektor: "kamu" }, { sektor: "bankacilik" }, { sektor: "bilinmiyor" }, {}]) {
      const z = await kontrol(yeniDuzen(), { profil: { ...profil, kisisel_veri: true }, isaretci: false }, gercek);
      expect(notlar(z), JSON.stringify(profil)).not.toContain("sektöre özgü");
    }
  });

  test("N-M6 taslak kural sektörü kapsamış SAYILMAZ ve varlığı sızmaz: not taslaksız katalogla birebir aynı", async () => {
    const taslak = kural({ kimlik: "saglik.t.taslak", durum: "taslak", tetik: { sektor: "saglik" } as Tetik });
    const acik = kural({ kimlik: "kvkk.t.a", tetik: { kisisel_veri: true } });
    const girdi = { profil: { sektor: "saglik", kisisel_veri: true }, isaretci: false };
    const var_ = notlar(await kontrol(yeniDuzen(), girdi, kaynak([acik, taslak])));
    expect(var_).toContain("sektor=saglik");
    expect(var_).toBe(notlar(await kontrol(yeniDuzen(), girdi, kaynak([acik]))));
  });

  test("N-M8 tamsayı beklenen alanda ileti Türkçe tür adı söyler", async () => {
    const m = hataMetni(await uyumKontrol({ profil: { calisan_sayisi: 12.5 } }, yeniDuzen().ctx));
    expect(m).toContain('(beklenen: tamsayı | "bilinmiyor")');
    expect(m).not.toMatch(/\bint\b/);
  });

  test("N-M10 veri_yeri açıklaması doğrulanmamış hükmün YÖNÜNÜ söylemez: taslak kosullu da olsa yurt_ici_zorunlu da olsa aynı metin", async () => {
    const aciklama = async (etki: "kosullu" | "yurt_ici_zorunlu"): Promise<string> => {
      const taslak = kural({ kimlik: "kamu.t.taslak", durum: "taslak", tetik: { kisisel_veri: true }, veri_yeri_etkisi: etki });
      const z = await kontrol(yeniDuzen(), { profil: { kisisel_veri: true }, sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak([kural({ kimlik: "kvkk.t.a", tetik: { kisisel_veri: true } }), taslak]));
      const y = uyumSonucu(z).veri_yeri!;
      expect(y.deger).toBe("belirlenemedi");
      return JSON.stringify(y) + notlar(z);
    };
    const kosullu = await aciklama("kosullu");
    expect(kosullu).toContain("daha kısıtlı olabilir");
    expect(kosullu).not.toMatch(/yurt içi/i);
    expect(await aciklama("yurt_ici_zorunlu")).toBe(kosullu);
  });

  test("N-M1 / S2-M5 gerçek katalog (p03): büyük AYM notlu kural ile birlikte istenen küçük kuralın ikisi de tam gelir", async () => {
    const buyuk = "e_ticaret.aracilik.hukuka_aykiri_icerik_ve_sikayet";
    const kucuk = "kvkk.veri_ihlali.bildirim_en_kisa_surede";
    const z = await kontrol(yeniDuzen(), { profil: fiksturProfili("p03"), kimlikler: [buyuk, kucuk], isaretci: false }, gercek);
    expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik).sort()).toEqual([buyuk, kucuk].sort());
    expect(baytSayisi(z)).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
  });
});

// ========================================================================================
// Son inceleme, düzeltme 3 (S2-M3, S2-M5)
// ========================================================================================

type UyumAraci = "uyum_kontrol" | "sema_tara";
/** Aracın YAYIMLANAN girdi adları (`inputSchema`; sözleşme dosyası canlı `tools/list` çıktısına eşittir: `araclar-listesi.test.ts`). */
const yayimlananGirdiler = (arac: UyumAraci): string[] => {
  const sozlesme = JSON.parse(readFileSync(join(KOK, "contract", "araclar.json"), "utf-8")) as { araclar: { name: string; inputSchema: Json }[] };
  return Object.keys(sozlesme.araclar.find((a) => a.name === arac)!.inputSchema.properties);
};
/**
 * Nottaki her «… çağırın» cümlesi: önerilen araç («çağırın»dan önce adı geçen son uyum aracı; ad yoksa öneri yanıtı veren aracın kendisinedir) ve cümlede geçen girdi adları
 * (iki araçtan birinin girdisi olan her sözcük; ekli biçimler, ör. "kimlikle", girdi adı değildir).
 */
function cagriOnerileri(z: Zarf, yanitVeren: UyumAraci): { arac: UyumAraci; girdiler: string[]; cumle: string }[] {
  const adlar = new Set([...yayimlananGirdiler("uyum_kontrol"), ...yayimlananGirdiler("sema_tara")]);
  return z.sorgu_yorumu.notlar
    .flatMap((not) => not.split(/(?<=\.) (?=[A-ZÇĞİÖŞÜ])/u))
    .filter((cumle) => cumle.includes("çağırın"))
    .map((cumle) => {
      const once = cumle.slice(0, cumle.indexOf("çağırın"));
      const arac = ([...once.matchAll(/uyum_kontrol|sema_tara/g)].at(-1)?.[0] ?? yanitVeren) as UyumAraci;
      return { arac, girdiler: [...new Set(cumle.match(/[\p{L}\p{N}_]+/gu)!.filter((s) => adlar.has(s)))], cumle };
    });
}

describe("S2-M3: notlardaki «çağırın» önerileri önerilen aracın gerçekten aldığı girdileri söyler", () => {
  const DDL =
    "CREATE TABLE uye (id int, tc_kimlik_no text, email text, telefon text, dogum_tarihi date, kan_grubu text, adres text);\n" +
    "CREATE TABLE siparis (id int, uye_id int, kart_no text, tutar numeric, teslimat_adresi text);";
  const SEMA_GIRDISI = { sema: DDL, paketler: ["openai", "stripe", "@sentry/node"], isaretci: false };
  /** `dogrulanmadi` işaretli kapsam kaydı: paket başına bir uyarı yazılır; 600 paket yanıt hedefini (24 KiB) tek başına aşar. */
  const uyariliSozluk: UyumKaynagi = { ...gercek, siniflandirma: { ...gercek.siniflandirma, paketler: [...gercek.siniflandirma.paketler, { ad: "@ornek/*", hizmet: "sms", yurt_disi: false, dogrulanmadi: true }] } };
  const ILK_12 = async (profil: Record<string, unknown>): Promise<string[]> =>
    uyumSonucu(await kontrol(yeniDuzen(), { profil, isaretci: false }, gercek)).yukumlulukler_ozeti.slice(0, 12).map((o) => o.kimlik);

  const DURUMLAR: [ad: string, arac: UyumAraci, uyari: string, beklenenGirdi: string, yanit: () => Promise<Zarf>][] = [
    ["uyum_kontrol: kırpılmış yanıt (gerçek katalog, p03)", "uyum_kontrol", "yanit_kirpildi", "kimlikler", () => kontrol(yeniDuzen(), { profil: fiksturProfili("p03"), isaretci: false }, gercek)],
    [
      "uyum_kontrol: istenen 12 kuralın bir kısmı sığmadı (gerçek katalog, p03)",
      "uyum_kontrol",
      "yanit_kirpildi",
      "alanlar",
      async () => kontrol(yeniDuzen(), { profil: fiksturProfili("p03"), kimlikler: await ILK_12(fiksturProfili("p03")), isaretci: false }, gercek),
    ],
    [
      "uyum_kontrol: istenen tek kural sığmadı",
      "uyum_kontrol",
      "yanit_kirpildi",
      "alanlar",
      () =>
        kontrol(
          yeniDuzen(),
          { profil: { kisisel_veri: true }, kimlikler: ["kvkk.t.dev"], isaretci: false },
          kaynak([SERBEST, OZEL_NITELIKLI, LISANS, kural({ kimlik: "kvkk.t.dev", tetik: { kisisel_veri: true }, yukumluluk: "Uzun sentetik yükümlülük metni. ".repeat(700) })]),
        ),
    ],
    [
      "uyum_kontrol: yanıt hedefi tutturulamadı",
      "uyum_kontrol",
      "yanit_hedefi_asildi",
      "alanlar",
      () => kontrol(yeniDuzen(), { profil: { kisisel_veri: true }, sorular: ["veri_nerede_durabilir"], isaretci: false }, kaynak(buyukKatalog(150, { kisisel_veri: true }, { veri_yeri_etkisi: "serbest" }))),
    ],
    ["sema_tara: kırpılmış yanıt (gerçek katalog, p03 + şema + paketler)", "sema_tara", "yanit_kirpildi", "kimlikler", () => tara(yeniDuzen(), { ...SEMA_GIRDISI, profil: fiksturProfili("p03") }, gercek)],
    ["sema_tara: kırpılmış yanıt (profil verilmedi)", "sema_tara", "yanit_kirpildi", "kimlikler", () => tara(yeniDuzen(), SEMA_GIRDISI, gercek)],
    ["sema_tara: yanıt hedefi tutturulamadı", "sema_tara", "yanit_hedefi_asildi", "alanlar", () => tara(yeniDuzen(), { paketler: Array.from({ length: 600 }, (_, i) => `@ornek/paket-${i}`), isaretci: false }, uyariliSozluk)],
  ];

  test.each(DURUMLAR)("onerilen_girdi_onerilen_aracin_semasinda_var: %s", async (_ad, arac, uyari, beklenenGirdi, yanit) => {
    const z = await yanit();
    expect(z.uyari, "önkoşul: sınanan not bu yanıtta yazılır").toContain(uyari);
    const oneriler = cagriOnerileri(z, arac);
    expect(oneriler.flatMap((o) => o.girdiler), "önkoşul: öneri en az bu girdiyi anar").toContain(beklenenGirdi);
    for (const o of oneriler) for (const girdi of o.girdiler) expect(yayimlananGirdiler(o.arac), `${o.arac} "${girdi}" girdisini almaz: «${o.cumle}»`).toContain(girdi);
  });

  test("sema_tara_notu_uyum_kontrolu_adiyla_onerir: kimlikler ve alanlar yalnız uyum_kontrol'ün girdisi olarak anılır; uyum_kontrol'ün kendi notu değişmedi", async () => {
    const kirpmaNotu = (z: Zarf): string => z.sorgu_yorumu.notlar.find((n) => n.startsWith("yanit_kirpildi: yanıt boyut hedefi"))!;
    const st = kirpmaNotu(await tara(yeniDuzen(), { ...SEMA_GIRDISI, profil: fiksturProfili("p03") }, gercek));
    expect(st).toContain("bir kuralın tam kaydı için uyum_kontrol'ü bu yanıttaki profil (sonuclar[0].profil) ve kimlikler: [kimlik, …] (en çok 12; özet ya da grup listesindeki kimlikler) ile çağırın");
    expect(st).toContain("sema_tara kimlikler ve alanlar almaz");
    // süzgeç önerisi de aracın adıyla: yalnız "alanlar süzgeci/daraltması" diyen bir cümle ajanı sema_tara'ya alanlar vermeye iter
    expect(st.match(/alanlar (süzgeci|daraltması)/g)!.length).toBeGreaterThanOrEqual(2);
    expect(st).not.toMatch(/(?<!uyum_kontrol'ün )alanlar (süzgeci|daraltması)/);
    const uk = kirpmaNotu(await kontrol(yeniDuzen(), { profil: fiksturProfili("p03"), isaretci: false }, gercek));
    expect(uk).toContain("bir kuralın tam kaydı için kimlikler: [kimlik, …] (en çok 12; özet ya da grup listesindeki kimlikler) ile yeniden çağırın, kaynak metin için mevzuat_getir(tr_uri) kullanın.");
    expect(uk).toContain("alanlar süzgeci YALNIZ kurallar birden çok alana dağılmışsa daraltır");
    expect(uk).toContain("kimliği yazılmayan kurallar için netlestiren_alanlar/alanlar daraltması gerekir");
    expect(uk).not.toContain("uyum_kontrol'ü");
  });

  test("sema_tara_onerisi_calisir: yanıttaki profil ve kimlikler olduğu gibi uyum_kontrol'e verilince tam kayıt gelir (özetten ve koşullu gruptan birer kural)", async () => {
    const d = yeniDuzen();
    const s = uyumSonucu(zarfOku(await semaTaraAraci(SEMA_GIRDISI, d.ctx)));
    const istenen = [s.yukumlulukler_ozeti[0]!.kimlik, s.kosullu_gruplari[0]!.kimlikler[0]!];
    // öneri olduğu gibi uygulanır: profil yanıttan, kimlikler özet ve grup listesinden
    const u = uyumSonucu(zarfOku(await uyumKontrol({ profil: s.profil, kimlikler: istenen }, d.ctx)));
    expect([...u.yukumlulukler, ...u.kosullu].map((r) => r.kimlik).sort()).toEqual([...istenen].sort());
    expect(yukSayisi(u) + kosSayisi(u), "aynı profil, aynı kural kümesi").toBe(yukSayisi(s) + kosSayisi(s));
    // aynı girdileri sema_tara'ya vermek hatadır (notun eski önerisi)
    expect(hataMetni(await semaTaraAraci({ ...SEMA_GIRDISI, kimlikler: istenen }, d.ctx))).toContain("bilinmeyen alan: kimlikler");
    expect(hataMetni(await semaTaraAraci({ ...SEMA_GIRDISI, alanlar: ["kvkk"] }, d.ctx))).toContain("bilinmeyen alan: alanlar");
  });
});

describe("S2-M5: kimlikler ile istenen kural özetli tabana sığmıyorsa alan gruplu tabanda denenir", () => {
  const SIMDI = new Date(Date.UTC(2026, 11, 19, 9)); // `SahteSaat` ile aynı an
  const TASLAK_KIMLIKLERI = gercek.katalog.kurallar.filter((r) => r.durum === "taslak").map((r) => r.kimlik);
  const tamKimlikler = (s: UyumSonucuTipi): string[] => [...s.yukumlulukler, ...s.kosullu].map((r) => r.kimlik).sort();
  /** Her `kimlikler` yanıtında geçerli değişmezler: boyut sınırı, hiçbir kural düşmez, taslak sızmaz, tam kayıt yalnız istenenlerdendir. */
  function degismezler(z: Zarf, istenen: readonly string[], e: { yukumlulukler: readonly unknown[]; kosullu: readonly unknown[] }, ad: string): void {
    const s = uyumSonucu(z);
    expect(baytSayisi(z), ad).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    expect(z.uyari, ad).not.toContain("yanit_hedefi_asildi");
    expect([yukSayisi(s), kosSayisi(s)], `${ad}: tam + özet + grup = motorun bulduğu kurallar`).toEqual([e.yukumlulukler.length, e.kosullu.length]);
    expect(tamKimlikler(s).filter((k) => !istenen.includes(k)), ad).toEqual([]);
    const metin = JSON.stringify(z);
    expect(TASLAK_KIMLIKLERI.filter((k) => metin.includes(k)), `${ad}: taslak sızmaz`).toEqual([]);
  }

  // 20 örnek profil × o profilde dönen her kural. Profil başına ayrı test: her biri tek başına da koşabilir.
  test.each(FIKSTUR_PROFILLERI)("tek_basina_istenen_her_kural_tam_gelir: $kimlik", async ({ profil }) => {
    const d = yeniDuzen();
    const e = uyumDegerlendir(gercek.katalog, profil as never, { simdi: SIMDI });
    const donen = [...e.yukumlulukler, ...e.kosullu].map((r) => r.kimlik);
    expect(donen.length, "önkoşul: profilde kural döner").toBeGreaterThan(0);
    const gelmeyen: string[] = [];
    for (const kimlik of donen) {
      const z = await uyumKontrolZarfi(d.ctx, { profil, kimlikler: [kimlik], isaretci: false }, gercek);
      degismezler(z, [kimlik], e, kimlik);
      if (!tamKimlikler(uyumSonucu(z)).includes(kimlik)) gelmeyen.push(kimlik);
      else expect(notlar(z), kimlik).not.toContain("tam kaydı yanıt boyut bütçesine");
    }
    expect(gelmeyen, `${donen.length} kuralın ${gelmeyen.length}'inde tek başına istenen tam kayıt gelmedi`).toEqual([]);
  });

  test("sema_tara_yanitindaki_her_kimlik_tek_basina_tam_gelir (S2-M3 önerisi, p03): özet ve grup listesindeki her kimlik", async () => {
    const d = yeniDuzen();
    const s = uyumSonucu(await tara(d, { sema: "CREATE TABLE uye (id int, email text, telefon text, adres text);", paketler: ["openai", "stripe"], profil: fiksturProfili("p03"), isaretci: false }, gercek));
    const listelenen = [...s.yukumlulukler_ozeti.map((o) => o.kimlik), ...s.kosullu_gruplari.flatMap((g) => g.kimlikler)];
    expect(listelenen.length).toBeGreaterThan(25);
    const gelmeyen: string[] = [];
    for (const kimlik of listelenen) {
      const u = uyumSonucu(await uyumKontrolZarfi(d.ctx, { profil: s.profil, kimlikler: [kimlik], isaretci: false }, gercek));
      if (!tamKimlikler(u).includes(kimlik)) gelmeyen.push(kimlik);
    }
    expect(gelmeyen).toEqual([]);
  });

  test("cok_kimlikte_daha_cogu_gelen_taban_secilir: özetli tabanda 12 kuralın yalnız biri ikisi sığarken gruplu tabanda çoğu tam gelir; kalanlar özet ve grup", async () => {
    const d = yeniDuzen();
    const kurallar = buyukKatalog(44, { kisisel_veri: true });
    const istenen = kurallar.slice(0, 12).map((r) => r.kimlik);
    const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: istenen, isaretci: false }, kaynak(kurallar));
    const s = uyumSonucu(z);
    degismezler(z, istenen, { yukumlulukler: kurallar, kosullu: [] }, "44 kural, 12 istenen");
    expect(s.yukumlulukler.length).toBeGreaterThanOrEqual(6); // özetli tabanda (44 özet ≈ 19 KB) en çok 2
    expect(topla(s.yukumlulukler_gruplari), "gruplu taban kullanıldı").toBeGreaterThan(0);
    // hepsi yine sığmadı: sığmayanlar adıyla, öneri «Daha az kimlikle»
    const sigmayan = istenen.filter((k) => !tamKimlikler(s).includes(k));
    expect(sigmayan.length).toBeGreaterThan(0);
    expect(notlar(z)).toContain(`12 istenen kuraldan ${sigmayan.length}'inin tam kaydı yanıt boyut bütçesine (24 KiB) sığmadı`);
    expect(notlar(z)).toContain("Daha az kimlikle (ya da alanlar/profil daraltılarak) yeniden çağırın.");
  });

  test("esit_sayida_ilk_secim_korunur: tahminle sığan küçük kural gruplu tabanda da yerini korur; öncelikli büyük kural onun yanına sığmıyorsa özetli seçim aynen kalır, öbür kurallar gruba inmez", async () => {
    const d = yeniDuzen();
    const dolgu = buyukKatalog(36, { kisisel_veri: true });
    const uzun = (kb: number): string => "Uzun sentetik yükümlülük metni. ".repeat(Math.ceil((kb * 1024) / 33));
    // öncelikli (çelişki notlu) büyük kural yalnız gruplu tabana, küçüğü ikisine de sığar; ikisi birlikte hiçbirine sığmaz
    const buyuk = kural({ kimlik: "kvkk.t.aaa_buyuk_notlu", tetik: { kisisel_veri: true }, yukumluluk: uzun(14), celiski_taramasi: "kismi", celiski_notu: { not: "TEST çelişki notu: kaynak ikincil.", tr_uri: [] } });
    const kucuk = kural({ kimlik: "kvkk.t.zzz_kucuk", tetik: { kisisel_veri: true }, yukumluluk: uzun(4) });
    const bekleyen = kural({ kimlik: "kvkk.t.zzz_bekleyen", tetik: { tum: [{ kisisel_veri: true }, { odeme_alma: true }] }, yukumluluk: uzun(3.25) }); // 42 özet `surum` taşıyınca ≈ 460 bayt büyüdü: 4 KB özetli tabana sığmıyor
    const k = kaynak([...dolgu, buyuk, kucuk, bekleyen]);
    const cagir = async (kimlikler: string[]): Promise<UyumSonucuTipi> => {
      const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler, isaretci: false }, k);
      degismezler(z, kimlikler, { yukumlulukler: [...dolgu, buyuk, kucuk], kosullu: [bekleyen] }, kimlikler.join("+"));
      return uyumSonucu(z);
    };
    const tekBuyuk = await cagir([buyuk.kimlik]);
    expect(tamKimlikler(tekBuyuk), "önkoşul: büyük kural gruplu tabanda sığıyor").toEqual([buyuk.kimlik]);
    expect(topla(tekBuyuk.yukumlulukler_gruplari), "önkoşul: özetli tabanda sığmıyor").toBeGreaterThan(0);
    const ikisi = await cagir([buyuk.kimlik, kucuk.kimlik]);
    expect(tamKimlikler(ikisi)).toEqual([kucuk.kimlik]);
    expect([ikisi.yukumlulukler_ozeti.length, topla(ikisi.yukumlulukler_gruplari)]).toEqual([37, 0]);
    // sığan kural koşulluysa da: 38 yükümlülüğün hepsi özet kalır
    const bekleyenle = await cagir([buyuk.kimlik, bekleyen.kimlik]);
    expect(tamKimlikler(bekleyenle)).toEqual([bekleyen.kimlik]);
    expect([bekleyenle.yukumlulukler_ozeti.length, topla(bekleyenle.yukumlulukler_gruplari)]).toEqual([38, 0]);
  });

  test("ozetli_tabanda_sigan_istenen_kural_kaybolmaz: gruplu tabana geçilince öncelikli iki büyük kural, zaten tam gelen küçüğün yerini almaz; küçük kalır, üstüne sığan eklenir", async () => {
    const d = yeniDuzen();
    const dolgu = buyukKatalog(37, { kisisel_veri: true });
    const boy = (kimlik: string, kb: number): Kural => kural({ kimlik, tetik: { kisisel_veri: true }, yukumluluk: "Uzun sentetik yükümlülük metni. ".repeat(Math.ceil((kb * 1024) / 33)) });
    // kimlik sırası = öncelik sırası; büyükler özetli tabana sığmaz. Gruplu tabanda ikisi birlikte sığar ama o zaman küçüğe yer kalmaz.
    const [a, b, kucuk] = [boy("kvkk.t.aaa_buyuk", 8), boy("kvkk.t.bbb_buyuk", 7), boy("kvkk.t.zzz_kucuk", 4)] as const;
    const kurallar = [...dolgu, a, b, kucuk];
    const cagir = async (...istenen: Kural[]): Promise<string[]> => {
      const kimlikler = istenen.map((r) => r.kimlik);
      const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler, isaretci: false }, kaynak(kurallar));
      degismezler(z, kimlikler, { yukumlulukler: kurallar, kosullu: [] }, kimlikler.join("+"));
      return tamKimlikler(uyumSonucu(z));
    };
    expect(await cagir(a, b), "önkoşul: iki büyük kural gruplu tabanda birlikte sığıyor").toEqual([a.kimlik, b.kimlik]);
    expect(await cagir(a, b, kucuk)).toEqual([a.kimlik, kucuk.kimlik]);
  });

  /** Sekiz alanda birer bekleyen kural: grupları on profil alanı sayar, yanıtın yaklaşık 2 KB'si alan süzgeciyle kalkar. */
  const BEKLEYENLER = KURAL_ALANLARI.map((alan) =>
    kural({
      kimlik: `${alan}.t.bekleyen`,
      alan,
      tetik: { tum: ["ozel_nitelikli_veri", "cocuk_kullanici", "odeme_alma", "elektronik_ticaret", "log_tutma", "b2c_satis", "aracilik_hizmeti", "abonelik_modeli", "dijital_icerik", "kritik_altyapi"].map((a) => ({ [a]: true })) } as Tetik,
    }),
  );
  /** Tam kaydı yaklaşık `kb` KB olan sentetik KVKK kuralı. */
  const devKural = (kb: number): Kural => kural({ kimlik: "kvkk.t.dev", tetik: { kisisel_veri: true }, yukumluluk: "Uzun sentetik yükümlülük metni. ".repeat(Math.ceil((kb * 1024) / 33)) });
  const sigmadiNotu = (z: Zarf): string => z.sorgu_yorumu.notlar.find((n) => n.includes("tam kaydı yanıt boyut bütçesine"))!;

  test("tek_kimlikte_sigmayan_kural_alan_suzgecini_onerir: «daha az kimlikle» denmez; önerilen çağrı olduğu gibi yapılınca tam kayıt gelir", async () => {
    const d = yeniDuzen();
    const k = kaynak([...BEKLEYENLER, devKural(17.5)]);
    const girdi = { profil: { kisisel_veri: true }, kimlikler: ["kvkk.t.dev"], isaretci: false };
    const z = await kontrol(d, girdi, k);
    expect(tamKimlikler(uyumSonucu(z)), "önkoşul: gruplu tabanda da sığmıyor").toEqual([]);
    degismezler(z, ["kvkk.t.dev"], { yukumlulukler: [1], kosullu: BEKLEYENLER }, "tek kimlik");
    expect(sigmadiNotu(z)).toContain("1 istenen kuraldan 1'inin tam kaydı yanıt boyut bütçesine (24 KiB) sığmadı, özet/grup olarak yanıtta: kvkk.t.dev.");
    expect(sigmadiNotu(z)).toContain('Aynı kimlikle ve alanlar: ["kvkk"] ile yeniden çağırın.');
    expect(sigmadiNotu(z)).not.toContain("Daha az kimlikle");
    // öneri uygulanır: tam kayıt gelir ve bu not kalkar
    const oneriyle = await kontrol(d, { ...girdi, alanlar: ["kvkk"] }, k);
    expect(tamKimlikler(uyumSonucu(oneriyle))).toEqual(["kvkk.t.dev"]);
    expect(sigmadiNotu(oneriyle)).toBeUndefined();
    // yanıtta olmayan kimlikler sayıyı azaltılabilir yapmaz: bu yanıtta istenebilir tek kural var, öneri aynı
    const yabanciyla = await kontrol(d, { ...girdi, kimlikler: ["kvkk.t.hic_yok", "kvkk.t.dev"] }, k);
    expect(sigmadiNotu(yabanciyla)).toContain('Aynı kimlikle ve alanlar: ["kvkk"] ile yeniden çağırın.');
    expect(sigmadiNotu(yabanciyla)).not.toContain("Daha az kimlikle");
    // iki kural istenince kimlik sayısı azaltılabilir: önceki öneri aynen
    const ikisi = await kontrol(d, { ...girdi, kimlikler: ["kvkk.t.bekleyen", "kvkk.t.dev"] }, k);
    expect(sigmadiNotu(ikisi)).toContain("Daha az kimlikle (ya da alanlar/profil daraltılarak) yeniden çağırın.");
  });

  test("tek_alanda_da_sigmayan_kural_kaynagina_yonlendirir: süzgeç zaten o alansa (ya da bütün kurallar o alandaysa) alanlar önerilmez; dayanak adresleri yazılır", async () => {
    const d = yeniDuzen();
    const dev = devKural(19);
    const suzgecli = await kontrol(d, { profil: { kisisel_veri: true }, alanlar: ["kvkk"], kimlikler: ["kvkk.t.dev"], isaretci: false }, kaynak([...BEKLEYENLER, dev]));
    const tekAlan = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: ["kvkk.t.dev"], isaretci: false }, kaynak([dev, AKTARIM]));
    for (const [ad, z] of [["süzgeçli", suzgecli], ["tek alanlı katalog", tekAlan]] as const) {
      expect(tamKimlikler(uyumSonucu(z)), `${ad}: önkoşul, sığmıyor`).toEqual([]);
      expect(sigmadiNotu(z), ad).toContain("Yanıttaki bütün kurallar zaten bu alanda; kuralın kaynağını mevzuat_getir(tr_uri) ile okuyun: tr://kanun/6698/m9/f4.");
      expect(sigmadiNotu(z), ad).not.toMatch(/Daha az kimlikle|alanlar:/);
    }
  });

  test.each([
    ["yükümlülük", { kisisel_veri: true }],
    ["koşullu", { tum: [{ kisisel_veri: true }, { odeme_alma: true }] }],
  ] as [string, Tetik][])("ozetli_bicim_sigdigi_surece_hicbir_kural_gruba_inmez: istenen %s kural bütçeye bayt bayt yaklaşırken", async (_ad, tetik) => {
    const d = yeniDuzen();
    const dolgu = buyukKatalog(38, { kisisel_veri: true });
    const cagir = (uzunluk: number): Promise<Zarf> =>
      uyumKontrolZarfi(d.ctx, { profil: { kisisel_veri: true }, kimlikler: ["kvkk.t.istenen"], isaretci: false }, kaynak([...dolgu, kural({ kimlik: "kvkk.t.istenen", tetik, yukumluluk: "x".repeat(uzunluk) })]));
    const ILK = 500;
    const ilk = await cagir(ILK);
    expect(uyumSonucu(ilk).yukumlulukler_ozeti, "önkoşul: kalan 38 kural özet").toHaveLength(38);
    // metin ASCII'dir ve başka hiçbir şey değişmez: her harf yanıtı tam bir bayt uzatır
    const enCok = ILK + (YANIT_BAYT_HEDEFI - baytSayisi(ilk));
    for (const pay of [900, 600, 512, 511, 300, 100, 1, 0]) {
      const z = await cagir(enCok - pay);
      const s = uyumSonucu(z);
      expect(baytSayisi(z), `pay ${pay}`).toBe(YANIT_BAYT_HEDEFI - pay);
      expect(tamKimlikler(s), `pay ${pay}`).toEqual(["kvkk.t.istenen"]);
      expect([s.yukumlulukler_ozeti.length, topla(s.yukumlulukler_gruplari)], `pay ${pay}`).toEqual([38, 0]);
    }
    // bir bayt fazlası: istenen kural yine tam gelir, yer açmak için kurallar gruba iner
    for (const fazla of [1, 200, 2_000]) {
      const z = await cagir(enCok + fazla);
      const s = uyumSonucu(z);
      expect(baytSayisi(z), `fazla ${fazla}`).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
      expect(tamKimlikler(s), `fazla ${fazla}`).toEqual(["kvkk.t.istenen"]);
      expect(topla(s.yukumlulukler_gruplari), `fazla ${fazla}`).toBeGreaterThan(0);
      expect(s.yukumlulukler_ozeti.length + topla(s.yukumlulukler_gruplari), `fazla ${fazla}`).toBe(38);
    }
  });
});

describe("tam kayda yükseltmede tahmin payı, gerçekte sığan kaydı dışarıda bırakmaz (düzeltme 3, B9)", () => {
  const HEDEF = YANIT_BAYT_HEDEFI;
  const MARJ = 512;
  const ATLANDI = /Önce gelen (\d+) kuralın tam metni sığmadığı için atlandı: adı özet ya da grup listesindedir, metnini kimliğiyle isteyin\./;
  type TerfiAdayi = { kimlik: string; fark: number };
  /** B9 öncesi `terfiEt`: yalnız tahmin ve geri alma (başvuru; karşılaştırma için burada durur). */
  function yalnizTahminle(sirali: readonly TerfiAdayi[], kullanilan: number, boyutla: (tam: ReadonlySet<string>) => number, atla: boolean): Set<string> {
    const terfi: string[] = [];
    let tahmin = kullanilan;
    for (const a of sirali) {
      if (tahmin + a.fark + MARJ > HEDEF) {
        if (atla) continue;
        break;
      }
      terfi.push(a.kimlik);
      tahmin += a.fark;
    }
    while (terfi.length > 0 && boyutla(new Set(terfi)) > HEDEF) terfi.pop();
    return new Set(terfi);
  }
  /** Toplamsal sahte ölçüm: `gercek[kimlik]` o kaydın yanıta eklediği gerçek bayt. Çağrı sayısını da sayar. */
  function olcum(taban: number, gercek: Record<string, number>): { boyutla: (tam: ReadonlySet<string>) => number; cagri: () => number } {
    let n = 0;
    return { boyutla: (tam) => (n++, [...tam].reduce((t, k) => t + gercek[k]!, taban)), cagri: () => n };
  }

  test("terfiEt_tahmin_payi_yuzunden_durulan_aday_olculerek_alinir: sığan alınır ve sürdürülür, sığmayan ilk adayda durulur; sıra bozulmaz; ek ölçüm alınan + 1", () => {
    const adaylar = [{ kimlik: "a", fark: 3_000 }, { kimlik: "b", fark: 11_300 }, { kimlik: "c", fark: 100 }, { kimlik: "d", fark: 500 }, { kimlik: "e", fark: 10 }];
    const o = olcum(10_000, Object.fromEntries(adaylar.map((a) => [a.kimlik, a.fark])));
    const s = terfiEt(adaylar, 10_000, HEDEF, MARJ, o.boyutla);
    // tahmin b'de durur (13.000 + 11.300 + 512 > 24.576) ama gerçek yanıt 24.300 bayttır; c de sığar (24.400). d sığmaz (24.900): e (10) onun önüne geçmez.
    expect([...s.tam]).toEqual(["a", "b", "c"]);
    expect(s.boyut).toBe(24_400); // dönen kümenin ölçümü; sığmayan denemenin değil
    expect(o.cagri()).toBe(1 + 3); // tahmin kümesinin ölçümü + alınan iki aday + durduran aday
  });

  test("terfiEt_atla_olcumde_de_atlar: sığmayan atlanır, sonraki denenir; ek ölçüm en çok kalan aday sayısı", () => {
    const adaylar = [{ kimlik: "dev", fark: 20_000 }, { kimlik: "orta", fark: 9_200 }, { kimlik: "buyuk", fark: 9_100 }, { kimlik: "kucuk", fark: 300 }];
    const o = olcum(15_000, Object.fromEntries(adaylar.map((a) => [a.kimlik, a.fark])));
    const s = terfiEt(adaylar, 15_000, HEDEF, MARJ, o.boyutla, true);
    // tahmin yalnız kucuk'ü alır (dev, orta ve buyuk pay yüzünden atlanır); ölçümde dev yine sığmaz, orta sığar (24.500), buyuk artık sığmaz
    expect([...s.tam].sort()).toEqual(["kucuk", "orta"]);
    expect(s.boyut).toBe(24_500);
    expect(o.cagri()).toBeLessThanOrEqual(1 + 3);
  });

  test("terfiEt_kume_hicbir_zaman_kuculmez: 4.000 rastgele aday listesinde B9 öncesi küme sonrakinin alt kümesidir; sonuç hedefi aşmaz, sıradaki aday sığmaz, ek ölçüm sınırlıdır", () => {
    let tohum = 20261222;
    const rnd = (): number => ((tohum = (Math.imul(tohum, 1_103_515_245) + 12_345) & 0x7fffffff), tohum / 0x7fffffff);
    let buyuyen = 0;
    for (let i = 0; i < 4_000; i++) {
      const atla = i % 2 === 1;
      const n = 1 + Math.floor(rnd() * 12);
      const taban = 8_000 + Math.floor(rnd() * 16_000);
      const adaylar = Array.from({ length: n }, (_, j) => ({ kimlik: `k${j}`, fark: 100 + Math.floor(rnd() ** 2 * 11_000) }));
      const gercek = Object.fromEntries(adaylar.map((a) => [a.kimlik, Math.max(1, a.fark - 150 + Math.floor(rnd() * 500))])); // tahmin iki yöne de şaşar
      const once = yalnizTahminle(adaylar, taban, olcum(taban, gercek).boyutla, atla);
      const o = olcum(taban, gercek);
      const s = terfiEt(adaylar, taban, HEDEF, MARJ, o.boyutla, atla);
      const ad = `durum ${i} (${atla ? "atla" : "dur"}): ${JSON.stringify({ taban, adaylar, gercek })}`;
      const sayilan = o.cagri();
      expect([...once].filter((k) => !s.tam.has(k)), ad).toEqual([]);
      expect(s.boyut, ad).toBe(o.boyutla(s.tam));
      expect(s.boyut, ad).toBeLessThanOrEqual(HEDEF);
      const kalan = adaylar.filter((a) => !s.tam.has(a.kimlik));
      const sigar = (k: string): boolean => o.boyutla(new Set([...s.tam, k])) <= HEDEF;
      if (atla) expect(kalan.filter((a) => sigar(a.kimlik)), ad).toEqual([]);
      else {
        expect([...s.tam], `${ad}: öncelik sırasının ön eki`).toEqual(adaylar.slice(0, s.tam.size).map((a) => a.kimlik));
        if (kalan.length > 0) expect(sigar(kalan[0]!.kimlik), ad).toBe(false);
      }
      const onceki = olcum(taban, gercek);
      yalnizTahminle(adaylar, taban, onceki.boyutla, atla);
      expect(sayilan - Math.max(1, onceki.cagri()), `${ad}: ek ölçüm`).toBeLessThanOrEqual(atla ? n - once.size : s.tam.size - once.size + 1);
      if (s.tam.size > once.size) buyuyen++;
    }
    expect(buyuyen, "örneklem B9'un devreye girdiği durumları içerir").toBeGreaterThan(200);
  });

  // Varsayılan yolda tam metin öncelik sırasıyla, sığdığı kadar yazılır; sığmayan uzun kural atlanır. Öncelik tersine dönmez: önce gelen kural hiç görünmezken sonra gelen TAM görünmez.
  test.each(FIKSTUR_PROFILLERI)("oncelik_tersine_donmez: tam yazılandan önce gelen her kural tamdır ya da adıyla görünür, atlandığı söylenir; yazılmayan hiçbir kural sığmaz: $kimlik", async ({ profil }) => {
    const d = yeniDuzen();
    const z = await kontrol(d, { profil, isaretci: false }, gercek);
    const s = uyumSonucu(z);
    const e = uyumDegerlendir(gercek.katalog, profil as never, { simdi: new Date(d.saat.now) });
    const tetikler = new Map(gercek.katalog.kurallar.map((r) => [r.kimlik, r.tetik]));
    const aday = (r: { kimlik: string; celiski_notu?: unknown; istisnalar: readonly unknown[] }, bekliyor: boolean) => ({
      kimlik: r.kimlik,
      istenen: false,
      iz: (r.celiski_notu !== null && r.celiski_notu !== undefined ? 2 : r.istisnalar.length > 0 ? 1 : 0) as 0 | 1 | 2,
      bekliyor,
      ozgul: tetikAlanlari(tetikler.get(r.kimlik)!).filter((a) => a !== "kisisel_veri" && bilinenDeger(profil as never, a) !== undefined).length,
      gerekce: false,
      fark: 0,
    });
    const sira = [...e.yukumlulukler.map((r) => aday(r, false)), ...e.kosullu.map((r) => aday(r, true))].sort(adayKarsilastir).map((a) => a.kimlik);
    const tam = new Set([...s.yukumlulukler, ...s.kosullu].map((r) => r.kimlik));
    expect(baytSayisi(z)).toBeLessThanOrEqual(HEDEF);
    const kalan = sira.filter((k) => !tam.has(k));
    if (kalan.length === 0) return; // hepsi tam

    const sonTam = sira.findLastIndex((k) => tam.has(k));
    const atlanan = kalan.filter((k) => sira.indexOf(k) < sonTam);
    const gorunen = new Set([...s.yukumlulukler_ozeti.map((r) => r.kimlik), ...[...s.yukumlulukler_gruplari, ...s.kosullu_gruplari].flatMap((g) => g.kimlikler)]);
    expect(atlanan.filter((k) => !gorunen.has(k)), "atlanan kuralın adı düşmez").toEqual([]);
    expect(ATLANDI.exec(notlar(z))?.[1] ?? "0").toBe(String(atlanan.length));
    // özet ve ad listeleri motorun sırasındadır: atlanan kural yerini korur
    const motorSirasi = (kimlikler: readonly string[]): number[] => kimlikler.map((k) => [...e.yukumlulukler, ...e.kosullu].findIndex((r) => r.kimlik === k));
    for (const liste of [s.yukumlulukler_ozeti.map((r) => r.kimlik), ...[...s.yukumlulukler_gruplari, ...s.kosullu_gruplari].map((g) => g.kimlikler)]) {
      expect(motorSirasi(liste)).toEqual(motorSirasi(liste).sort((a, b) => a - b));
    }

    // yazılmayan bir kural da tam yazılsaydı: özeti çıkar, tam kaydı girer (kayıt `kimlikler` ile alınır). Not, atlama cümlesiyle uzayabilir (≤ 160 bayt); özeti olmayan (gruptaki) kuralda grup satırı da kısalır.
    for (const kimlik of kalan) {
      const u = uyumSonucu(await kontrol(d, { profil, kimlikler: [kimlik], isaretci: false }, gercek));
      const kayit = [...u.yukumlulukler, ...u.kosullu].find((r) => r.kimlik === kimlik)!;
      const ozet = s.yukumlulukler_ozeti.find((r) => r.kimlik === kimlik);
      const olurdu = baytSayisi(z) + baytSayisi(kayit) - (ozet === undefined ? 0 : baytSayisi(ozet));
      expect(olurdu, `${kimlik}: ${tam.size} tam kayıtla yanıt ${baytSayisi(z)} B`).toBeGreaterThan(HEDEF - (ozet === undefined ? 460 : 176));
    }
  });

  test("atlanan_kuralin_adi_dusmez: grubun on iki adlık listesinden sonra gelen uzun kural atlanınca adı yine yazılır, listenin sırası bozulmaz", async () => {
    const d = yeniDuzen();
    // hepsi koşullu ve tek alanda; uzun kural katalog sırasında sonda, öncelikte başta (çelişki notu)
    const kisalar = Array.from({ length: 40 }, (_, i) => kural({ kimlik: `kvkk.t.k${String(i).padStart(2, "0")}`, tetik: { log_tutma: true }, yukumluluk: "x".repeat(600) }));
    const uzun = kural({ kimlik: "kvkk.t.zz_uzun", tetik: { log_tutma: true }, yukumluluk: "x".repeat(30_000), celiski_taramasi: "kismi", celiski_notu: { not: "TEST çelişki notu.", tr_uri: [] } });
    const z = await kontrol(d, { profil: { kisisel_veri: true }, isaretci: false }, kaynak([...kisalar, uzun]));
    const s = uyumSonucu(z);
    const tam = s.kosullu.map((r) => r.kimlik);
    expect(tam.length, "kısa kurallar tam gelir").toBeGreaterThan(0);
    expect(tam).not.toContain(uzun.kimlik);
    expect(kosSayisi(s)).toBe(41);
    const gruptakiler = kisalar.map((r) => r.kimlik).filter((k) => !tam.includes(k));
    expect(gruptakiler.length, "önkoşul: liste kısalır").toBeGreaterThan(12);
    expect(s.kosullu_gruplari.map((g) => g.kimlikler)).toEqual([[...gruptakiler.slice(0, 12), uzun.kimlik]]);
    expect(notlar(z)).toContain("grup başına en çok 13 kimlik listelenir, kalanı sayi içindedir");
    expect(ATLANDI.exec(notlar(z))?.[1]).toBe("1");
  });

  test("olculerek_giren_kucuk_kural_oncelikli_kuralin_yerini_almaz (kimlikler): özetli tabanın son boşluğuna sığan küçük kural, gruplu tabanda tam gelen büyük kuralı düşürmez", async () => {
    const d = yeniDuzen();
    const dolgu = buyukKatalog(37, { kisisel_veri: true });
    const buyuk = kural({ kimlik: "kvkk.t.aaa_buyuk_notlu", tetik: { kisisel_veri: true }, yukumluluk: "x".repeat(14 * 1024), celiski_taramasi: "kismi", celiski_notu: { not: "TEST çelişki notu.", tr_uri: [] } });
    const cagir = async (uzunluk: number, ...istenen: string[]): Promise<{ tam: string[]; ozet: number; bayt: number }> => {
      const kucuk = kural({ kimlik: "kvkk.t.zzz_kucuk", tetik: { kisisel_veri: true }, yukumluluk: "x".repeat(uzunluk) });
      const z = await kontrol(d, { profil: { kisisel_veri: true }, kimlikler: istenen, isaretci: false }, kaynak([...dolgu, buyuk, kucuk]));
      const s = uyumSonucu(z);
      expect(baytSayisi(z)).toBeLessThanOrEqual(HEDEF);
      expect(yukSayisi(s)).toBe(39);
      return { tam: s.yukumlulukler.map((r) => r.kimlik), ozet: s.yukumlulukler_ozeti.length, bayt: baytSayisi(z) };
    };
    // küçük kural tek başına istenince 400 bayt boşluk kalacak boya getirilir. İkisi istenince büyük kural için yazılan not (≈ 250 bayt) da eklenir: küçük kural tahmin payına (512) takılır ama ölçümle sığar.
    const kisa = await cagir(3_000, "kvkk.t.zzz_kucuk");
    const uzun = 3_000 + (HEDEF - kisa.bayt) - 400;
    expect(await cagir(uzun, "kvkk.t.zzz_kucuk"), "önkoşul: özetli tabanda sığıyor").toEqual({ tam: ["kvkk.t.zzz_kucuk"], ozet: 38, bayt: HEDEF - 400 });
    expect((await cagir(uzun, buyuk.kimlik)).tam, "önkoşul: büyük kural tek başına gruplu tabanda sığıyor").toEqual([buyuk.kimlik]);
    // ikisi istenince öncelikli büyük kural tam gelir (B9 öncesinde de gelirdi)
    expect((await cagir(uzun, buyuk.kimlik, "kvkk.t.zzz_kucuk")).tam).toEqual([buyuk.kimlik]);
  });

  test("varsayilan_yolda_oncelikli_kural_butceye_bayt_bayt_yaklasirken_tam_kalir: tahmin payı onu atlatmaz; bir bayt fazlasında özete iner, sonraki kısa kurallar tam gelir ve yanıt bunu söyler", async () => {
    const d = yeniDuzen();
    const dolgu = buyukKatalog(38, { kisisel_veri: true });
    const cagir = (uzunluk: number): Promise<Zarf> =>
      uyumKontrolZarfi(
        d.ctx,
        { profil: { kisisel_veri: true }, isaretci: false },
        kaynak([...dolgu, kural({ kimlik: "kvkk.t.oncelikli", tetik: { kisisel_veri: true }, celiski_taramasi: "kismi", celiski_notu: { not: "TEST çelişki notu.", tr_uri: [] }, yukumluluk: "x".repeat(uzunluk) })]),
      );
    // öncelikli kural, yanında ikinci bir tam kayda yer kalmayana dek uzatılır; oradan sonra her harf (ASCII) yanıtı tam bir bayt uzatır
    let uzunluk = 4_500;
    let ilk = await cagir(uzunluk);
    for (let i = 0; i < 20 && uyumSonucu(ilk).yukumlulukler.length > 1; i++) ilk = await cagir((uzunluk += 300));
    expect(uyumSonucu(ilk).yukumlulukler.map((r) => r.kimlik), "önkoşul: yalnız öncelikli kural tam").toEqual(["kvkk.t.oncelikli"]);
    const enCok = uzunluk + (HEDEF - baytSayisi(ilk));
    for (const pay of [600, 512, 511, 300, 1, 0]) {
      const z = await cagir(enCok - pay);
      expect(uyumSonucu(z).yukumlulukler.map((r) => r.kimlik), `pay ${pay}`).toEqual(["kvkk.t.oncelikli"]);
      expect(baytSayisi(z), `pay ${pay}`).toBe(HEDEF - pay);
      expect(notlar(z), `pay ${pay}`).not.toMatch(ATLANDI);
    }
    const z = await cagir(enCok + 1);
    const s = uyumSonucu(z);
    expect(baytSayisi(z)).toBeLessThanOrEqual(HEDEF);
    expect(s.yukumlulukler.length).toBeGreaterThan(0);
    expect(s.yukumlulukler_ozeti.map((r) => r.kimlik)).toContain("kvkk.t.oncelikli");
    expect(yukSayisi(s)).toBe(39);
    expect(ATLANDI.exec(notlar(z))?.[1]).toBe("1");
  });
});

describe("katalogun dayandığı kanunlar adıyla söylenir (düzeltme 3, B8)", () => {
  /** Döndürülebilir kuralların dayanak ve istisna adresleri; aracın kendi hesabından bağımsız, adres metninden okunur. */
  const adresler = (kurallar: readonly Kural[]): string[] =>
    kurallar.filter((r) => r.durum !== "taslak").flatMap((r) => [...r.dayanaklar, ...(r.istisnalar ?? []).map((i) => i.dayanak)].map((dy) => dy.tr_uri));
  const kanunlar = (kurallar: readonly Kural[]): string[] =>
    [...new Set(adresler(kurallar).flatMap((u) => /^tr:\/\/kanun\/(\d+)/.exec(u)?.[1] ?? []))].sort((a, b) => Number(a) - Number(b));
  const kapsamNotu = (z: Zarf): string => z.sorgu_yorumu.notlar.find((n) => n.startsWith("katalog kapsamı: "))!;
  const SON = "; bu listede olmayan hiçbir düzenleme değerlendirilmedi.";

  test("not_iki_aracta_da_kanunlari_sayar: liste katalogdan hesaplanır, sayısal sıralıdır; profilden bağımsızdır (tetiklenmeyen kural da değerlendirilmiştir)", async () => {
    const d = yeniDuzen();
    const beklenen = `Dayanılan kanunlar: ${kanunlar(gercek.katalog.kurallar).join(", ")}${SON}`;
    expect(kanunlar(gercek.katalog.kurallar).length).toBeGreaterThanOrEqual(7);
    for (const [ad, z] of [
      ["uyum_kontrol, p03", await kontrol(d, { profil: fiksturProfili("p03"), isaretci: false }, gercek)],
      ["uyum_kontrol, boş profil", await kontrol(d, { profil: {}, isaretci: false }, gercek)],
      ["uyum_kontrol, kimlikler", await kontrol(d, { profil: fiksturProfili("p03"), kimlikler: ["kvkk.ilgili_kisi.haklar"], isaretci: false }, gercek)],
      ["sema_tara", await tara(d, { sema: "CREATE TABLE uye (id int, email text);", isaretci: false }, gercek)],
    ] as const) {
      expect(kapsamNotu(z), ad).toContain(beklenen);
      expect(baytSayisi(z), ad).toBeLessThanOrEqual(YANIT_BAYT_HEDEFI);
    }
  });

  test("suzgecli_cagrida_yalniz_suzgecten_gecen_kurallarin_kanunlari: her alan için; hiçbir kural değerlendirilmediyse katalog_kapsami_yok notu değişmez, liste yazılmaz", async () => {
    const d = yeniDuzen();
    let daralan = 0;
    for (const alan of KURAL_ALANLARI) {
      const secilen = gercek.katalog.kurallar.filter((r) => r.alan === alan);
      const z = await kontrol(d, { profil: { kisisel_veri: true }, alanlar: [alan], isaretci: false }, gercek);
      if (adresler(secilen).length === 0) {
        expect(z.uyari, alan).toContain("katalog_kapsami_yok");
        expect(notlar(z), alan).toContain("katalog kapsamı yok: alanlar süzgeci hiçbir kuralı seçmedi; yükümlülük listesi için 0 kural değerlendirildi");
        expect(notlar(z), alan).not.toContain("Dayanılan");
        continue;
      }
      expect(kapsamNotu(z), alan).toContain(`Dayanılan kanunlar: ${kanunlar(secilen).join(", ")}${SON}`);
      if (kanunlar(secilen).length < kanunlar(gercek.katalog.kurallar).length) daralan++;
    }
    expect(daralan, "süzgeç listeyi gerçekten daraltıyor").toBeGreaterThanOrEqual(5);
  });

  test("suzgec_ve_veri_yeri: veri_yeri bütün kurallarla hesaplandığından cümle yükümlülük listesiyle sınırlanır", async () => {
    const d = yeniDuzen();
    const girdi = { profil: { kisisel_veri: true }, alanlar: ["kvkk"], isaretci: false };
    const veriYeriyle = kapsamNotu(await kontrol(d, { ...girdi, sorular: ["veri_nerede_durabilir"] }, gercek));
    expect(veriYeriyle).toContain("Dayanılan kanunlar: 6698; yükümlülük listesi için bu listede olmayan hiçbir düzenleme değerlendirilmedi. veri_yeri süzgeçten bağımsızdır:");
    expect(kapsamNotu(await kontrol(d, girdi, gercek))).toContain(`Dayanılan kanunlar: 6698${SON}`);
    // süzgeç yoksa veri_yeri sorusu cümleyi değiştirmez: aynı kurallar değerlendirilmiştir
    expect(kapsamNotu(await kontrol(d, { ...girdi, alanlar: undefined, sorular: ["veri_nerede_durabilir"] }, gercek))).toContain(SON);
  });

  test("taslak_kuralin_dayandigi_duzenleme_listeye_girmez (varlığı da sızmaz)", async () => {
    const d = yeniDuzen();
    const acik = kural({ kimlik: "kvkk.t.acik", tetik: { kisisel_veri: true } });
    const taslak = kural({ kimlik: "odeme.t.taslak", alan: "odeme", durum: "taslak", tetik: { kisisel_veri: true }, dayanaklar: [dayanak("tr://kanun/5549/m3")] });
    const girdi = { profil: { kisisel_veri: true }, isaretci: false };
    const z = await kontrol(d, girdi, kaynak([acik, taslak]));
    expect(kapsamNotu(z)).toContain(`Dayanılan kanunlar: 6698${SON}`);
    expect(JSON.stringify(z)).not.toContain("5549");
    expect(kapsamNotu(z)).toBe(kapsamNotu(await kontrol(d, girdi, kaynak([acik]))));
  });

  test("istisna_dayanagi_ve_kanun_disi_tur: istisnanın kanunu da sayılır; kanun dışındaki düzenleme türüyle yazılır; numaralar tekil ve sayısal sıralı", async () => {
    const d = yeniDuzen();
    const girdi = { profil: { kisisel_veri: true }, isaretci: false };
    const karisik = kural({
      kimlik: "kvkk.t.karisik",
      tetik: { kisisel_veri: true },
      dayanaklar: [dayanak("tr://kanun/10123/m2"), dayanak("tr://yonetmelik/24062/m5"), dayanak("tr://kanun/6698/m9/f4"), dayanak("tr://kurul/kvkk/2019-10"), dayanak("tr://yonetmelik/9207"), dayanak("tr://kanun/6698/m5")],
      istisnalar: [{ ozet: "TEST istisna", dayanak: dayanak("tr://kanun/213/m242") }],
    });
    expect(kapsamNotu(await kontrol(d, girdi, kaynak([karisik])))).toContain(
      `Dayanılan kanunlar: 213, 6698, 10123; diğer dayanaklar: yönetmelik 9207, yönetmelik 24062, Kurul kararı kvkk/2019-10${SON}`,
    );
    const onekli = kural({ kimlik: "kvkk.t.onekli", tetik: { kisisel_veri: true }, dayanaklar: [dayanak("tr://kanun/213/mukerrer-m257"), dayanak("tr://yonetmelik/9207/gecici-m1")] });
    expect(kapsamNotu(await kontrol(d, girdi, kaynak([onekli])))).toContain(`Dayanılan kanunlar: 213; diğer dayanaklar: yönetmelik 9207${SON}`); // madde öneki düzenlemenin adı değildir (Tur 5 H1)
    const kanunsuz = kural({ kimlik: "kvkk.t.kanunsuz", tetik: { kisisel_veri: true }, dayanaklar: [dayanak("tr://teblig/123/m1")] });
    expect(kapsamNotu(await kontrol(d, girdi, kaynak([kanunsuz])))).toContain(`Dayanılan düzenlemeler: tebliğ 123${SON}`);
  });

  test("aciklamadaki_kanunlar_katalogla_ayni: katalog büyürse (yeni kanun ya da kanun dışı dayanak) bu test kırılır, açıklama güncellenir", () => {
    const cumle = /katalog sınırlıdır.*?Katalog yalnız şu kanunlara dayanır: ([^;]+); başka kanun, kuralın anmadığı yönetmelik ve tebliğ DEĞERLENDİRİLMEZ\./.exec(UYUM_KONTROL_TANIMI.description);
    expect(cumle, "cümle «katalog sınırlıdır» ibaresinden sonra yazılı").not.toBeNull();
    const yazilan = [...cumle![1]!.matchAll(/(\d+) \([^()]+\)/g)].map((m) => m[1]!);
    expect(yazilan).toEqual(kanunlar(gercek.katalog.kurallar));
    expect(cumle![1]!.split(", "), "her kanun numara (konu) biçiminde").toHaveLength(yazilan.length);
    expect(adresler(gercek.katalog.kurallar).filter((u) => !u.startsWith("tr://kanun/")), "kanun dışı dayanak yok (varsa cümle yanlış olur)").toEqual([]);
  });
});

describe("uzaktan satış notu (tur 44)", () => {
  const sor = async (profil: Record<string, unknown>, ek: Record<string, unknown> = {}) => kontrol(yeniDuzen(), { profil, ...ek, isaretci: false }, gomuluUyumKaynagi());
  const uzaktan = (z: Zarf) => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("uzaktan_satis:"));
  const MAGAZA = { b2c_satis: true, elektronik_ticaret: false, aracilik_hizmeti: false };

  test("cevrim_ici_olmayan_tuketici_satisinda_m48_soylenir_yukumluluk_uretilmez", async () => {
    const z = await sor(MAGAZA);
    const [not] = uzaktan(z);
    expect(not).toContain("6502 m.48");
    expect(not).toContain("telefon");
    expect(not).not.toContain("elektronik_ticaret: true");
    expect(not).toContain("mevzuat_getir(mevzuat_no: \"6502\", madde: \"48\")");
    expect(JSON.stringify(z.sonuclar)).not.toContain("mesafeli_sozlesme.cayma_hakki");
  });

  test.each<[string, Record<string, unknown>, Record<string, unknown>]>([
    ["elektronik ticaret bilinmiyor", { ...MAGAZA, elektronik_ticaret: "bilinmiyor" }, {}],
    ["elektronik ticaret yazılmadı", { b2c_satis: true, aracilik_hizmeti: false }, {}],
    ["aracılık var", { ...MAGAZA, aracilik_hizmeti: true }, {}],
    ["aracılık yazılmadı (kural koşullu döner)", { b2c_satis: true, elektronik_ticaret: false }, {}],
    ["tüketiciye satış yok", { ...MAGAZA, b2c_satis: false }, {}],
    ["yalnız başka alan soruldu", MAGAZA, { alanlar: ["kvkk"] }],
  ])("not yok: %s", async (_ad, profil, ek) => {
    expect(uzaktan(await sor(profil, ek))).toEqual([]);
  });
});
