// Araçlar (Task 15) — düz Node, sahte bekçi.
//
// `karar_ara`, `karar_getir`, `mevzuat_ara`, `mevzuat_getir`, `resmi_gazete_ara`, v1 takma adları ve `tr://{+yol}` kaynak şablonu.
// Bekçi (`KovaBekcisi`), saat, KV ve R2 sahtedir (`FederasyonBaglami` dikişleri). Sahte bekçi her istek gövdesini
// `isci.schema.json`'a karşı doğrular (`govdeHatalari` her testten sonra boş olmalı) ve kovadaki eşzamanlı çağrıları sayar.
// MCP protokolü katmanı (tools/list, resources/read, isError eşlemesi) `araclar.workers.test.ts`'tedir.
//
// Brief'teki 13 test adı birebir kullanılır (`test_…`); ek kenar durumlar ayrı bloklardadır.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { ATIF_METIN_AZAMI, atiflariAyiklaDetay, AYIKLANAN_ATIF_AZAMI } from "../src/atif-ayikla";
import type { CagriIstegi, Saat } from "../src/bekci";
import { ATIF_AZAMI, DerinlikHatasi, imlecShasi } from "../src/derinlik";
import { GirdiHatasi, yonlendir, type FederasyonBaglami, type FederasyonManifestleri, type KapsamKaydi } from "../src/federasyon";
import { KaynakHatasi, trKaynaginiOku } from "../src/araclar/kaynak";
import { KARAR_GETIR_TANIMI, kararAra, kararGetirAraci } from "../src/araclar/karar";
import {
  MADDE_AZAMI_BASLIK,
  MADDE_METIN_AZAMI_KARAKTER,
  MADDE_NO_AZAMI_KARAKTER,
  maddeAyikla,
  maddeAyiklaDetay,
  maddeNoCoz,
  pyKirp,
} from "../src/araclar/madde-ayikla";
import { govYedekKoordinati, hedefCoz, MEVZUAT_ARA_TANIMI, MEVZUAT_GETIR_TANIMI, mevzuatAra, MevzuatAraGirdisi, mevzuatGetir, mevzuatTekillestir } from "../src/araclar/mevzuat";
import { bedestenAdaptoru } from "../src/kaynak/adaptorler/bedesten";
import { maddeAgaci } from "../src/kaynak/adaptorler/bedesten-mevzuat";
import { resmiGazeteAdaptoru } from "../src/kaynak/adaptorler/resmi-gazete";
import type { AdaptorHatasi } from "../src/kaynak/hata";
import { hataSonucu } from "../src/araclar/ortak";
import { kunyeDogrulaAraci } from "../src/araclar/kunye-dogrula";
import { resmiGazeteAra, rgBolumBaslari } from "../src/araclar/resmi-gazete";
import { kanunHedefi } from "../src/araclar/tarihce";
import { aymAra, aymGetir, ictihatAra, ictihatGetir } from "../src/araclar/v1-takma-adlar";
import { GOVDE_RESIM_NOTU, GOVDE_RESIM_UYARISI } from "../src/govde-resim";
import { kunyeKaydet } from "../src/kunye-onbellek";
import { KAYNAKTA_OLMAYAN_ADAS } from "../src/ortak-numarali-kanunlar";
import { sha256Hex } from "../src/ozet";
import type { BekciDurumu } from "../src/bekci";
import { ayristir } from "../src/tr-uri";
import { istanbulZamani, type Belge, type CagriSonucu, type Kunye, type MevzuatKunye, type RGKalemi, type Sebep, type Sonuc } from "../src/tipler";
import { Zarf } from "../src/zarf";
import { govdesiResimPdf, JBIG2_RESMI, pdfKur, resimliKarar, satirlar } from "./kaynak/pdf-kur";
import { bayt, istemciYap, jsonYanit } from "./kaynak/yardimci";
import aktifJson from "./manifestler/aktif.json";

// `atiflariAyiklaDetay` gerçek işlevi sarar (davranış aynı); testler kaç kez çağrıldığını sayar ve gerekirse tek çağrıda istisna attırır
// ("karar_getir skeleton atıfları": ayıklama yalnız çıktıya girecekse çalışır; ayıklayıcı istisnası karar_getir'i düşürmez).
vi.mock("../src/atif-ayikla", async (orijinal) => {
  const gercek = await orijinal<typeof import("../src/atif-ayikla")>();
  return { ...gercek, atiflariAyiklaDetay: vi.fn(gercek.atiflariAyiklaDetay) };
});

// --- sahte altyapı ------------------------------------------------------------------------------------------------------------

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const isci = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "isci.schema.json"), "utf-8")) as { $id: string };
const zarfSemasi = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "zarf.schema.json"), "utf-8")) as { $id: string };
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema(zarfSemasi);
ajv.addSchema(isci);
const zarfDogrula = ajv.compile({ $ref: zarfSemasi.$id });

type Degistirilebilir<T> = { -readonly [K in keyof T]: T[K] };
type TestKaynagi = { durum: string; kova: string; kapsam: Degistirilebilir<KapsamKaydi>[]; kisisel_veri: string; ham_saklama?: boolean; [k: string]: unknown };
type TestManifestleri = { kaynaklar: Record<string, TestKaynagi> };

function manifestler(degistir?: (m: TestManifestleri) => void): FederasyonManifestleri {
  const kopya = structuredClone(aktifJson) as unknown as TestManifestleri;
  degistir?.(kopya);
  return kopya;
}

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 19, 9, 0, 0); // 2026-12-19 12:00 İstanbul
  simdi(): number {
    return this.now;
  }
  /** Süre dolumu testlerde saat karşılaştırmasıyla (`now`) denenir; zamanlayıcı yalnız iptalle çözülür. */
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      iptal?.addEventListener("abort", () => coz(), { once: true });
    });
  }
}

type Yanitlayici = (istek: CagriIstegi, kova: string) => CagriSonucu | Promise<CagriSonucu>;
/** Sentetik yanıtı gerçek uyarlayıcıdan geçirir. */
const adaptorden = (adaptor: typeof bedestenAdaptoru, yanit: () => Response): Yanitlayici => async (istek) => ({
  tamam: true,
  veri: (await adaptor.islemler[istek.islem]!(istemciYap(adaptor.kimlik as "bedesten", yanit).istemci, istek.govde as Record<string, unknown>)) as Belge,
});

class SahteBekci {
  cagrilar: { kova: string; istek: CagriIstegi }[] = [];
  yanitlar = new Map<string, Yanitlayici>();
  /** Şemaya uymayan istek gövdeleri (her testten sonra boş olmalı). */
  govdeHatalari: string[] = [];
  /** Kova başına aynı anda uçuşta bulunan en çok çağrı. */
  enFazlaEszamanli = new Map<string, number>();
  private uctaki = new Map<string, number>();
  /** Kova başına her çağrının sahte saati ilerleteceği süre (ms): bekçinin hız sınırını taklit eder. */
  kovaSuresi: Record<string, number> = {};
  saat: SahteSaat | null = null;
  /** Kova başına `durum()` yanıtına eklenecek alanlar (engel ve bozuk kanarya senaryoları). */
  kovaDurumlari: Record<string, Partial<BekciDurumu>> = {};

  yanit(kaynak: string, islem: string, y: Yanitlayici | CagriSonucu): this {
    this.yanitlar.set(`${kaynak}/${islem}`, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kova, istek });
      const dogrula = ajv.compile({ $ref: `${isci.$id}#/islemler/${istek.kaynak}/${istek.islem}` });
      if (!dogrula(JSON.parse(JSON.stringify(istek.govde)))) this.govdeHatalari.push(`${istek.kaynak}/${istek.islem} ${JSON.stringify(istek.govde)} ${JSON.stringify(dogrula.errors)}`);
      const n = (this.uctaki.get(kova) ?? 0) + 1;
      this.uctaki.set(kova, n);
      this.enFazlaEszamanli.set(kova, Math.max(this.enFazlaEszamanli.get(kova) ?? 0, n));
      await new Promise<void>((coz) => setTimeout(coz, 1));
      if (this.saat !== null) this.saat.now += this.kovaSuresi[kova] ?? 0;
      this.uctaki.set(kova, (this.uctaki.get(kova) ?? 1) - 1);
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`);
      return y === undefined ? arama([]) : y(istek, kova);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {}, ...(this.kovaDurumlari[kova] ?? {}) }),
  });
  kaynaga(kaynak: string, islem?: string): CagriIstegi[] {
    return this.cagrilar.map((c) => c.istek).filter((i) => i.kaynak === kaynak && (islem === undefined || i.islem === islem));
  }
  /** Çağrı sırası: `kaynak/islem`. */
  get sira(): string[] {
    return this.cagrilar.map((c) => `${c.istek.kaynak}/${c.istek.islem}`);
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
  putHatasi = false;
  async head(anahtar: string): Promise<object | null> {
    return this.yazilanlar.has(anahtar) ? {} : null;
  }
  async put(anahtar: string, bayt: Uint8Array): Promise<object> {
    if (this.putHatasi) throw new Error("r2 yazma hatası");
    this.yazilanlar.set(anahtar, bayt);
    return {};
  }
}

type Duzen = {
  ctx: FederasyonBaglami;
  bekci: SahteBekci;
  saat: SahteSaat;
  kv: SahteKV;
  r2: SahteR2;
  arkaPlan: Promise<unknown>[];
  arkaPlanBitti(): Promise<void>;
};

function duzen(ozel: { manifestler?: FederasyonManifestleri } = {}): Duzen {
  const bekci = new SahteBekci();
  const saat = new SahteSaat();
  bekci.saat = saat;
  const kv = new SahteKV();
  const r2 = new SahteR2();
  const arkaPlan: Promise<unknown>[] = [];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: kv as unknown as KVNamespace, HAM: r2 as unknown as R2Bucket },
    manifestler: ozel.manifestler ?? manifestler(),
    bekci: bekci.ucu,
    saat,
    arkaPlan: (soz) => void arkaPlan.push(soz),
  };
  return { ctx, bekci, saat, kv, r2, arkaPlan, arkaPlanBitti: async () => void (await Promise.all(arkaPlan)) };
}

// --- veri üreticileri ---------------------------------------------------------------------------------------------------------

const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;

function yargitayKunye(uuid: string, o: Partial<Kunye> = {}): Kunye {
  return {
    tip: "karar",
    kaynak: "yargitay",
    kimlik: `yargitay:${uuid}`,
    tur: "YARGITAY",
    mahkeme: "Yargıtay",
    daire: "9. Hukuk Dairesi",
    esas_no: "2024/512",
    karar_no: "2025/880",
    karar_tarihi: "2025-06-03",
    resmi_link: `https://karararama.yargitay.gov.tr/${uuid}`,
    tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880",
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    ...AYRILMIS,
    ...o,
  };
}

/** Adaptörün, gövdesi resim olan PDF'ten döndürdüğü belge. */
const govdesizBelge = async (metin: string): Promise<Belge> => ({ ...(await belgeUret(metin)), mime: "application/pdf", uyarilar: [GOVDE_RESIM_UYARISI] });

/** Arşiv kuyruğuna giden iletiler. */
function kuyrukTut(d: Duzen): Record<string, unknown>[] {
  const iletiler: Record<string, unknown>[] = [];
  (d.ctx.env as { ARSIV_KUYRUK?: unknown }).ARSIV_KUYRUK = { send: async (m: Record<string, unknown>) => void iletiler.push(m) };
  return iletiler;
}

function bedestenKunye(id: string, o: Partial<Kunye> = {}): Kunye {
  return { ...yargitayKunye("x"), kaynak: "bedesten", kimlik: `bedesten:${id}`, tur: "YARGITAYKARARI", resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${id}`, ...o };
}

function bedestenMevzuat(id: string, no: string, ad: string, o: Partial<MevzuatKunye> = {}): MevzuatKunye {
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
    ...o,
  };
}

function govMevzuat(tertip: string, no: string, ad: string, o: Partial<MevzuatKunye> = {}): MevzuatKunye {
  return {
    tip: "mevzuat",
    kaynak: "mevzuat_gov",
    kimlik: `mevzuat_gov:1.${tertip}.${no}`,
    mevzuat_no: no,
    ad,
    tur: "1",
    tertip,
    rg_tarihi: "2016-04-07",
    rg_sayisi: "29677",
    gerekce_id: null,
    resmi_link: `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=${no}&MevzuatTur=1&MevzuatTertip=${tertip}`,
    tr_uri: `tr://kanun/${no}`,
    ...AYRILMIS,
    ...o,
  };
}

function rgKalemi(gun: string, sira: number, o: Partial<RGKalemi> = {}): RGKalemi {
  const kompakt = gun.replaceAll("-", "");
  const url = `https://www.resmigazete.gov.tr/eskiler/${gun.slice(0, 4)}/${gun.slice(5, 7)}/${kompakt}-${sira}.htm`;
  return { tip: "rg", kaynak: "resmi_gazete", kimlik: `rg:${kompakt}-${sira}`, tarih: gun, mukerrer: null, sira, baslik: `Kalem ${sira}`, url, bicim: "htm", resmi_link: url, tr_uri: `tr://rg/${gun}/${sira}`, ...AYRILMIS, ...o };
}

function maddeDugumu(madde_id: string, madde_no: string | null, baslik: string, cocuklar: Sonuc[] = []): Sonuc {
  return { tip: "madde_dugumu", madde_id, madde_no, baslik, cocuklar: cocuklar as never, ...AYRILMIS };
}

const arama = (ogeler: Sonuc[], toplam: number = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });

async function belgeUret(metin: string, kunye: Sonuc | null = null, mime = "text/html"): Promise<Belge> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  return { kunye, mime, metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] };
}
const belgeYaniti = (b: Belge): CagriSonucu => ({ tamam: true, veri: b });

const UZUN_KARAR = [
  "T.C. YARGITAY 9. HUKUK DAİRESİ",
  "ESAS NO: 2024/512 KARAR NO: 2025/880",
  "GEREKÇE",
  ...Array.from({ length: 80 }, (_, i) => `${i + 1}. paragraf: davacı ile davalı arasındaki kira bedelinin tespiti uyuşmazlığına ilişkin sentetik gerekçe metni, ayrıntılı değerlendirme.`),
  "HÜKÜM",
  "Temyiz isteminin reddine, kararın onanmasına karar verildi.",
].join("\n\n");

const KANUN_METNI = [
  "SENTETİK KİŞİSEL VERİLER KANUNU",
  "BİRİNCİ BÖLÜM",
  "MADDE 4- (1) Sentetik dördüncü madde.",
  "MADDE 5- (1) Sentetik beşinci madde, birinci fıkra.\n(2) Sentetik beşinci madde, ikinci fıkra.",
  "MADDE 6- (1) Sentetik altıncı madde.",
].join("\n");

const BUGUN = "2026-12-19";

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

let errSpy: MockInstance<typeof console.error>;
let acikDuzenler: Duzen[] = [];
const yeniDuzen = (ozel: Parameters<typeof duzen>[0] = {}): Duzen => {
  const d = duzen(ozel);
  acikDuzenler.push(d);
  return d;
};
/** Eşzamanlı (Promise.all) çağrıların sırası belirsizdir: çağrılar ve plan sıra gözetmeden, anahtar sırasından bağımsız karşılaştırılır. */
const kararli = (d: unknown): string =>
  JSON.stringify(d, (_ad, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  );
const cagriKumesi = (d: Duzen): string[] => d.bekci.cagrilar.map((c) => kararli([c.istek.kaynak, c.istek.islem, c.istek.govde])).sort();
const planKumesi = (plan: readonly { kaynak: string; islem: string; parametreler: unknown }[]): string[] => plan.map((p) => kararli([p.kaynak, p.islem, p.parametreler])).sort();

/** Kovanın devresi 30 sn önce açılmış (engel penceresi 120 sn): boş sonuç yokluğun kanıtı değildir. */
const engelle = (d: Duzen, kova: string): void => void (d.bekci.kovaDurumlari[kova] = { devre: "kapali", son_engel_zamani: istanbulZamani(d.saat.now - 30_000), son_kanarya: {} });
/** Kaynağın kanaryası `bozuk`: biçim kayması şüphesi. */
const bozdur = (d: Duzen, kova: string, kaynak: string): void =>
  void (d.bekci.kovaDurumlari[kova] = { devre: "kapali", son_kanarya: { [kaynak]: { kaynak, zaman: istanbulZamani(d.saat.now), durum: "bozuk", toplam: 0 } } });

beforeEach(() => {
  acikDuzenler = [];
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  // Hiçbir test bekçiye şemaya aykırı gövde göndermiş olmamalı.
  for (const d of acikDuzenler) expect(d.bekci.govdeHatalari).toEqual([]);
  vi.restoreAllMocks();
});

// ===========================================================================================================================
// karar_ara / karar_getir
// ===========================================================================================================================

describe("karar_ara", () => {
  test("federasyon zarfı döner; sorgu girdi olduğu gibi", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1", { esas_no: "2023/1", karar_no: "2023/2" })])).yanit("yargitay", "ara", arama([yargitayKunye("U1")]));
    const z = zarfOku(await kararAra({ metin: "kira" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.sonuclar).toHaveLength(2);
    expect(z.sorgu).toEqual({ metin: "kira" });
    expect(z.kaynak).toBe("bedesten,yargitay");
  });

  test("geçersiz girdi isError olur, bekçiye hiç gidilmez ve değer yansıtılmaz", async () => {
    const d = yeniDuzen();
    const gecersizler: unknown[] = [undefined, null, "kira", [], {}, { metin: "kira", tarih_bas: "2024-01-01" }, { metin: "x".repeat(251) }, { metin: "kira", bilinmeyen_alan: 1 }, { metin: 5 }, { metin: "kira", sayfa: 0 }];
    for (const girdi of gecersizler) {
      const metin = hataMetni(await kararAra(girdi, d.ctx));
      expect(metin, JSON.stringify(girdi)).toMatch(/^Geçersiz girdi: /);
    }
    expect(hataMetni(await kararAra({ metin: "gizli-sorgu-değeri", tarih_bas: "2024-01-01" }, d.ctx))).not.toContain("gizli-sorgu-değeri");
    expect(hataMetni(await kararAra({ metin: "kira", bilinmeyen_alan: 1 }, d.ctx))).toContain("bilinmeyen_alan");
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

describe("karar_getir", () => {
  test("gövdesi resim olan karar PDF'i: her derinlikte kısmi ve uyarılı döner, arşive kısmi gider", async () => {
    for (const depth of ["full", "skeleton"] as const) {
      const d = yeniDuzen();
      const iletiler = kuyrukTut(d);
      d.bekci.yanit("bedesten", "getir", belgeYaniti({ ...(await govdesizBelge("T.C. SENTETİK MAHKEME\nKarar No: 2025/880")), kunye: bedestenKunye("11") }));
      const z = zarfOku(await kararGetirAraci({ kimlik: "bedesten:11", depth }, d.ctx));
      expect([z.durum, z.agent_action_hint], depth).toEqual(["sonuc_var", "proceed_with_caveat"]);
      expect(z.uyari, depth).toContain(GOVDE_RESIM_UYARISI);
      expect(z.belgeler[0]!.kunye, depth).toMatchObject({ kimlik: "bedesten:11", tamlik: "kismi", resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/11" });
      expect(z.sorgu_yorumu.notlar, depth).toContain(GOVDE_RESIM_NOTU);
      await d.arkaPlanBitti();
      expect(iletiler, depth).toMatchObject([{ kimlik: "bedesten:11", tamlik: "kismi" }]);
      expect(JSON.stringify([...d.kv.depo.values()]), depth).not.toContain("tamlik"); // künye önbelleğine sunum bilgisi yazılmaz
    }
  });

  test("açıklama, hüküm özetinin otomatik çıkarıldığını ve metinle doğrulanması gerektiğini baştan söyler", () => {
    const a = KARAR_GETIR_TANIMI.description;
    expect(a.length).toBeLessThanOrEqual(2_048);
    const bas = a.slice(0, 500); // istemci uzun açıklamanın sonunu kesebilir
    expect(bas).toContain("Hüküm özeti metinden otomatik çıkarılır");
    expect(bas).toContain('"; …"');
    expect(bas).toContain("atıf yapmadan ya da sonuca dayanmadan önce extract ya da full ile doğrulanır");
  });

  test("test_karar_getir_varsayilan_skeleton", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))));
    const z = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler).toHaveLength(1);
    const b = z.belgeler[0]!;
    expect(b.rol).toBe("ana");
    expect(b.metin.startsWith("Künye: ")).toBe(true);
    expect(b.metin).not.toBe(UZUN_KARAR);
    expect(b.metin.length).toBeLessThan(UZUN_KARAR.length / 5);
    expect(b.token_tahmini).toBeGreaterThan(0);
    expect(b.token_tahmini).toBeLessThanOrEqual(200);
    expect(b.devam_imleci).toBeNull();
    expect(b.kunye).toMatchObject({ tip: "karar", kimlik: "yargitay:U1" });
    expect(z.sorgu).toEqual({ kimlik: "yargitay:U1", depth: "skeleton" });
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain('depth="full"'); // ipucu: tam metin için
    expect(b.metin.length).toBeGreaterThan(0);
  });

  test("full + max_tokens sayfalar; devam_imleci aynı belgeyi kaldığı yerden sürdürür", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))));
    let imlec: string | null | undefined;
    let birlesik = "";
    for (let tur = 0; tur < 20; tur++) {
      const girdi: Record<string, unknown> = { kimlik: "yargitay:U1", depth: "full", max_tokens: 1000, ...(imlec ? { devam_imleci: imlec } : {}) };
      const z = zarfOku(await kararGetirAraci(girdi, d.ctx));
      const b = z.belgeler[0]!;
      expect(b.metin).not.toBe("");
      expect(b.token_tahmini).toBeLessThanOrEqual(1000);
      birlesik += b.metin;
      imlec = b.devam_imleci;
      if (tur === 0) expect(imlec).not.toBeNull();
      if (imlec === null) break;
    }
    expect(imlec).toBeNull();
    expect(birlesik).toBe(UZUN_KARAR);
  });

  test("devam_imleci farklı depth ile ya da başka belgeyle kullanılırsa Türkçe isError; imleç yansıtılmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", async (istek) => belgeYaniti(await belgeUret(istek.govde && (istek.govde as { uuid: string }).uuid === "U1" ? UZUN_KARAR : `${UZUN_KARAR} başka`, yargitayKunye("U1"))));
    const ilk = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "full", max_tokens: 500 }, d.ctx));
    const imlec = ilk.belgeler[0]!.devam_imleci!;
    expect(imlec).toBeTruthy();

    const baskaIstek = hataMetni(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "skeleton", devam_imleci: imlec }, d.ctx));
    expect(baskaIstek).toMatch(/devam_imleci/);
    expect(baskaIstek).toMatch(/depth/);
    expect(baskaIstek).not.toContain(imlec);
    const baskaBelge = hataMetni(await kararGetirAraci({ kimlik: "yargitay:U2", depth: "full", max_tokens: 500, devam_imleci: imlec }, d.ctx));
    expect(baskaBelge).toMatch(/devam_imleci/);
    expect(baskaBelge).not.toContain(imlec);
    const bozuk = hataMetni(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "full", devam_imleci: "bozuk!" }, d.ctx));
    expect(bozuk).toMatch(/devam_imleci/);
  });

  test("extract sorgu terimlerini içeren paragrafları döner", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))));
    const z = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "extract", sorgu: "kararın onanmasına" }, d.ctx));
    expect(z.belgeler[0]!.metin).toContain("kararın onanmasına");
    expect(z.belgeler[0]!.metin.length).toBeLessThanOrEqual(2100);
    expect(z.uyari).toEqual([]);
  });

  test("extract karşı oyun paragrafını adıyla verir ve yanıt bunu söyler", async () => {
    const d = yeniDuzen();
    const karar = [
      "GEREKÇE",
      "Depozitonun iadesi istemi yerinde görülmemiştir.",
      "SONUÇ: Hükmün ONANMASINA, 10.02.2025 tarihinde oyçokluğuyla karar verildi.",
      "KARŞI OY",
      "Depozitonun iadesi gerektiği görüşündeyim; çoğunluğa katılmıyorum.",
    ].join("\n");
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(karar, yargitayKunye("U1"))));
    const z = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "extract", sorgu: "depozitonun iadesi" }, d.ctx));
    const metin = z.belgeler[0]!.metin;
    expect(metin).toMatch(/^Depozitonun iadesi istemi/); // çoğunluğun paragrafı etiketsiz
    expect(metin).toContain("[karşı oy] Depozitonun iadesi gerektiği görüşündeyim");
    expect(z.uyari).toContain("karsi_oy_paragrafi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar.join(" ")).toContain("mahkemenin görüşü değildir");
  });

  test("full: karşı oyun ortasından başlayan devam sayfası bunu söyler", async () => {
    const d = yeniDuzen();
    const karar = [
      "GEREKÇE",
      "Depozitonun iadesi istemi yerinde görülmemiştir.",
      "SONUÇ: Hükmün ONANMASINA, 10.02.2025 tarihinde oyçokluğuyla karar verildi.",
      "KARŞI OY",
      ...Array.from({ length: 20 }, () => "Depozitonun iadesi gerektiği görüşündeyim; çoğunluğa katılmıyorum."),
    ].join("\n");
    const oku = async (ek: Record<string, unknown>) => {
      d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(karar, yargitayKunye("U1"))));
      return zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "full", max_tokens: 150, ...ek }, d.ctx));
    };
    const ilk = await oku({});
    expect(ilk.belgeler[0]!.metin).toContain("KARŞI OY");
    expect(ilk.uyari).not.toContain("karsi_oy_paragrafi");
    const devam = await oku({ devam_imleci: ilk.belgeler[0]!.devam_imleci });
    expect(devam.belgeler[0]!.metin).not.toContain("KARŞI OY");
    expect(devam.uyari).toContain("karsi_oy_paragrafi");
    expect(devam.sorgu_yorumu.notlar.join(" ")).toContain("bu sayfa kararın «karşı oy» bölümünün ortasından başlıyor");
  });

  test("extract'a sığmayan eşleşmeyi yanıt sayısıyla söyler", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))));
    const z = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "extract", sorgu: "kira bedelinin" }, d.ctx));
    expect(z.belgeler[0]!.metin.length).toBeLessThanOrEqual(2100);
    expect(z.uyari).toContain("extract_kesildi");
    expect(z.agent_action_hint).toBe("auto_proceed"); // özüt doğası gereği kısadır: not söyler, ipucu değişmez
    expect(z.sorgu_yorumu.notlar).toContainEqual(expect.stringMatching(/^sorgudaki sözlerden en az biri geçen 80 paragraftan \d+ tanesi verildi; tamamı için depth: full$/));
  });

  test("kaynak sorunu zarf olur (isError değil): kaynak_erisilemedi", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", hata("baglanti_kesildi"));
    const z = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("baglanti_kesildi");
    expect(z.belgeler).toEqual([]);
    expect(z.sorgu).toEqual({ kimlik: "yargitay:U1", depth: "skeleton" });
  });

  test("kanun ve rg adresleri isError: mevzuat_getir / resmi_gazete_ara yönlendirmesi", async () => {
    const d = yeniDuzen();
    const kanun = hataMetni(await kararGetirAraci({ tr_uri: "tr://kanun/6698" }, d.ctx));
    expect(kanun).toContain("mevzuat_getir");
    const rg = hataMetni(await kararGetirAraci({ tr_uri: "tr://rg/2026-12-19/3" }, d.ctx));
    expect(rg).toContain("resmi_gazete_ara");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("geçersiz girdiler isError: kimlik/tr_uri yok, max_tokens, depth, bilinmeyen alan, biçimsiz kimlik", async () => {
    const d = yeniDuzen();
    const gecersizler: unknown[] = [
      {},
      { kimlik: "yargitay:U1", max_tokens: 0 },
      { kimlik: "yargitay:U1", max_tokens: 20001 },
      { kimlik: "yargitay:U1", max_tokens: 1.5 },
      { kimlik: "yargitay:U1", depth: "hepsi" },
      { kimlik: "yargitay:U1", sorgu: "s".repeat(251) },
      { kimlik: "yargitay:U1", devam_imleci: "d".repeat(513) },
      { kimlik: "yargitay:U1", bilinmeyen: true },
      { kimlik: "uydurma-kimlik" },
      { tr_uri: "yanlis" },
    ];
    for (const girdi of gecersizler) {
      expect(hataMetni(await kararGetirAraci(girdi, d.ctx)), JSON.stringify(girdi)).toMatch(/^Geçersiz girdi: /);
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("ham arşiv arka planda yazılır ve araç çıktısında ham_b64 olmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))));
    const sonuc = await kararGetirAraci({ kimlik: "yargitay:U1", depth: "full" }, d.ctx);
    await d.arkaPlanBitti();
    expect(d.r2.yazilanlar.size).toBe(1);
    expect(JSON.stringify(sonuc)).not.toContain("ham_b64");
  });
});

// ===========================================================================================================================
// karar_getir: skeleton atıfları (birleştirme B — Task 16 brief'i: `atiflariAyikla` → `derinlikUygula(…, { atiflar })`)
// ===========================================================================================================================

describe("karar_getir skeleton atıfları", () => {
  /** Kısa gövde: künye + hüküm özeti + içindekiler + atıflar 700 karakterlik skeleton tavanına sığar (atıflar tavanda ilk kırpılan bölümdür). */
  const ATIFLI_KARAR = [
    "T.C. YARGITAY 9. HUKUK DAİRESİ",
    "ESAS NO: 2024/512 KARAR NO: 2025/880",
    "GEREKÇE",
    "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı bu kararda kira bedelinin tespiti incelenmiştir.",
    "Dairemizin 12. HD 2020/100 E., 2021/200 K. sayılı kararı ve 6098 sayılı Kanun'un 347. maddesi gözetilmiştir.",
    "HÜKÜM",
    "Temyiz isteminin reddine karar verildi.",
  ].join("\n\n");

  const atifSatiri = (metin: string): string | undefined => metin.split("\n").find((s) => s.startsWith("Atıflar: "));

  test("skeleton: metindeki atıflar 'Atıflar:' satırında; belgenin kendi künyesi yok", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(ATIFLI_KARAR, yargitayKunye("U1"))));
    const z = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1" }, d.ctx));
    const metin = z.belgeler[0]!.metin;
    const satir = atifSatiri(metin);
    expect(satir, metin).toBeDefined();
    expect(satir).toContain("Yargıtay 12. Hukuk Dairesi, 2020/100 E., 2021/200 K.");
    expect(satir).toContain("6098 sayılı Kanun m. 347");
    expect(satir).not.toContain("2024/512"); // belgenin kendi künyesi (9. Hukuk Dairesi 2024/512 E., 2025/880 K.) atıf sayılmaz
    expect(satir).not.toContain("2025/880");
    expect(z.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(200);
    expect(z.belgeler[0]!.devam_imleci).toBeNull();
  });

  test("yalnız belgenin kendi künyesi anılıyorsa 'Atıflar:' satırı hiç yoktur", async () => {
    const d = yeniDuzen();
    const kendi = ["T.C. YARGITAY 9. HUKUK DAİRESİ", "GEREKÇE", "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı karar.", "HÜKÜM", "Onandı."].join("\n\n");
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(kendi, yargitayKunye("U1"))));
    const z = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1" }, d.ctx));
    expect(atifSatiri(z.belgeler[0]!.metin)).toBeUndefined();
  });

  test("Danıştay belgesi: kendi künyesi (daire adı yazım farkına rağmen) süzülür, başka daire kalır", async () => {
    const d = yeniDuzen();
    const metin = [
      "T.C. DANIŞTAY 6. DAİRE",
      "GEREKÇE",
      "Danıştay 6. Dairesi 2023/10 E., 2024/20 K. sayılı bu karar; Danıştay 3. Daire 2022/5 E., 2023/6 K. sayılı karara atıfla verilmiştir.",
      "HÜKÜM",
      "Red.",
    ].join("\n\n");
    const kunye = yargitayKunye("D1", { mahkeme: "Danıştay", daire: "6. Daire", esas_no: "2023/10", karar_no: "2024/20", tr_uri: "tr://danistay/6-daire/2023-10/2024-20" });
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(metin, kunye)));
    const satir = atifSatiri(zarfOku(await kararGetirAraci({ kimlik: "yargitay:D1" }, d.ctx)).belgeler[0]!.metin);
    expect(satir).toContain("Danıştay 3. Daire, 2022/5 E., 2023/6 K.");
    expect(satir).not.toContain("2023/10");
  });

  test("full ve eşleşen extract atıf eklemez; extract→skeleton düşüşü (eşleşme yok) atıfları taşır", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(ATIFLI_KARAR, yargitayKunye("U1"))));
    const tam = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "full" }, d.ctx)).belgeler[0]!;
    expect(tam.metin).toBe(ATIFLI_KARAR); // metin olduğu gibi: skeleton özeti (Künye:/Atıflar:) eklenmez
    const eslesen = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "extract", sorgu: "kira bedelinin" }, d.ctx)).belgeler[0]!;
    expect(eslesen.metin).toContain("kira bedelinin");
    expect(atifSatiri(eslesen.metin)).toBeUndefined();
    expect(eslesen.metin).not.toMatch(/^Künye: /);
    // extract eşleşme bulamazsa skeleton'a düşer ve skeleton'ın atıflarını taşır
    const dusen = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", depth: "extract", sorgu: "bulunmayan-terim" }, d.ctx));
    expect(dusen.uyari).toContain("extract_eslesme_yok");
    expect(atifSatiri(dusen.belgeler[0]!.metin)).toContain("2020/100 E., 2021/200 K.");
  });

  test("devam imleci atıflarla kararlı: aynı istek aynı imleci kabul eder ve parçalar skeleton'ı eksiksiz birleştirir", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(ATIFLI_KARAR, yargitayKunye("U1"))));
    const tam = zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1" }, d.ctx)).belgeler[0]!.metin;
    expect(atifSatiri(tam)).toBeDefined();
    let imlec: string | null | undefined;
    let birlesik = "";
    for (let tur = 0; tur < 40; tur++) {
      const girdi: Record<string, unknown> = { kimlik: "yargitay:U1", max_tokens: 20, ...(imlec ? { devam_imleci: imlec } : {}) };
      const b = zarfOku(await kararGetirAraci(girdi, d.ctx)).belgeler[0]!;
      birlesik += b.metin;
      imlec = b.devam_imleci;
      if (tur === 0) expect(imlec, "ilk parça kesilmeli").not.toBeNull();
      if (imlec === null) break;
    }
    expect(imlec).toBeNull();
    expect(birlesik).toBe(tam);
  });

  describe("düzeltme turu 1 (Minor 1, 2, 4)", () => {
    const ayiklaSpy = vi.mocked(atiflariAyiklaDetay);
    // mockReset: sayacı sıfırlar ve "bir kez" / kalıcı istisna gerçeklemelerini atıp gerçek işleve döner (testler birbirine sızmaz)
    beforeEach(() => void ayiklaSpy.mockReset());
    afterEach(() => void ayiklaSpy.mockReset());

    const getir = async (metin: string, girdi: Record<string, unknown>, kunye: Kunye = yargitayKunye("U1")) => {
      const d = yeniDuzen();
      d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(metin, kunye)));
      return zarfOku(await kararGetirAraci({ kimlik: "yargitay:U1", ...girdi }, d.ctx));
    };
    const atifNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("atıflar"));

    test("Minor 1: atıf ayıklama yalnız çıktıya girecekse çalışır (full ve eşleşen extract: 0; skeleton ve düşen extract: 1)", async () => {
      await getir(ATIFLI_KARAR, { depth: "full" });
      expect(ayiklaSpy).toHaveBeenCalledTimes(0);
      await getir(ATIFLI_KARAR, { depth: "extract", sorgu: "kira bedelinin" });
      expect(ayiklaSpy).toHaveBeenCalledTimes(0);
      await getir(ATIFLI_KARAR, {});
      expect(ayiklaSpy).toHaveBeenCalledTimes(1);
      ayiklaSpy.mockClear();
      const dusen = await getir(ATIFLI_KARAR, { depth: "extract", sorgu: "bulunmayan-terim" });
      expect(dusen.uyari).toContain("extract_eslesme_yok");
      expect(ayiklaSpy).toHaveBeenCalledTimes(1);
      ayiklaSpy.mockClear();
      await getir(ATIFLI_KARAR, { depth: "extract" }); // sorgusuz extract da skeleton'a düşer
      expect(ayiklaSpy).toHaveBeenCalledTimes(1);
    });

    test("Minor 2: ayıklayıcı istisnası karar_getir'i düşürmez; atıflar boş, sabit not, uyarı yok, istisna ayrıntısı sızmaz", async () => {
      ayiklaSpy.mockImplementationOnce(() => {
        throw new Error("OZEL-SIZINTI-IZI kira bedelinin");
      });
      const z = await getir(ATIFLI_KARAR, {});
      expect(z.durum).toBe("sonuc_var");
      const metin = z.belgeler[0]!.metin;
      expect(metin).toMatch(/^Künye: /);
      expect(atifSatiri(metin)).toBeUndefined();
      expect(atifNotlari(z)).toEqual(["atıflar çıkarılamadı"]);
      expect(z.uyari).toEqual([]); // not, uyarı değildir
      expect(JSON.stringify(z)).not.toContain("OZEL-SIZINTI-IZI");
      for (const spy of [errSpy, vi.mocked(console.log)]) expect(JSON.stringify(spy.mock.calls)).not.toContain("OZEL-SIZINTI-IZI");
      // aynı belge ayıklayıcı çalışınca atıflarıyla döner (kalıcı bir bozulma yok) ve not görünmez
      const iyi = await getir(ATIFLI_KARAR, {});
      expect(atifSatiri(iyi.belgeler[0]!.metin)).toBeDefined();
      expect(atifNotlari(iyi)).toEqual([]);
    });

    test("Minor 2: ayıklayıcı hep düşse de full ve eşleşen extract etkilenmez (ayıklayıcı çağrılmaz, not da yok); skeleton'da not görünür", async () => {
      ayiklaSpy.mockImplementation(() => {
        throw new Error("OZEL-SIZINTI-IZI");
      });
      const tam = await getir(ATIFLI_KARAR, { depth: "full" });
      expect(atifNotlari(tam)).toEqual([]);
      const eslesen = await getir(ATIFLI_KARAR, { depth: "extract", sorgu: "kira bedelinin" });
      expect(atifNotlari(eslesen)).toEqual([]);
      const iskelet = await getir(ATIFLI_KARAR, {});
      expect(atifNotlari(iskelet)).toEqual(["atıflar çıkarılamadı"]);
      const dusen = await getir(ATIFLI_KARAR, { depth: "extract", sorgu: "bulunmayan-terim" });
      expect(dusen.uyari).toContain("extract_eslesme_yok");
      expect(atifNotlari(dusen)).toEqual(["atıflar çıkarılamadı"]);
    });

    test("Minor 4a: künyede daire yoksa kendi karar süzülür (mahkeme + esas + karar); daire varsa başka dairenin aynı numaralı kararı süzülmez", async () => {
      const dairesiz = await getir(ATIFLI_KARAR, {}, yargitayKunye("U1", { daire: null }));
      const satir = atifSatiri(dairesiz.belgeler[0]!.metin);
      expect(satir, dairesiz.belgeler[0]!.metin).toBeDefined();
      expect(satir).toContain("2020/100 E., 2021/200 K."); // başka karar kalır
      expect(satir).not.toContain("2024/512"); // kendi kararı (daire adı bilinmese de) atıf sayılmaz
      expect(satir).not.toContain("2025/880");
      // yalnız kendisi anılıyorsa satır hiç yok
      const kendi = ["T.C. YARGITAY", "GEREKÇE", "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı karar.", "HÜKÜM", "Onandı."].join("\n\n");
      expect(atifSatiri((await getir(kendi, {}, yargitayKunye("U1", { daire: null }))).belgeler[0]!.metin)).toBeUndefined();
      // daire biliniyorsa daire kimliğe girer: aynı numaralı ama başka dairenin kararı hâlâ atıf olarak görünür
      const baska = ["T.C. YARGITAY 9. HUKUK DAİRESİ", "GEREKÇE", "Yargıtay 12. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı karar gözetilmiştir.", "HÜKÜM", "Onandı."].join("\n\n");
      expect(atifSatiri((await getir(baska, {})).belgeler[0]!.metin)).toContain("12. Hukuk Dairesi, 2024/512 E., 2025/880 K.");
      // Danıştay: dairesiz künyede de Danıştay atfı süzülür, Yargıtay atfı (aynı numara, başka mahkeme) süzülmez
      const dan = ["T.C. DANIŞTAY", "GEREKÇE", "Danıştay 6. Dairesi 2023/10 E., 2024/20 K. sayılı karar; Yargıtay 9. Hukuk Dairesi 2023/10 E., 2024/20 K. sayılı karar.", "HÜKÜM", "Red."].join("\n\n");
      const danKunye = yargitayKunye("U1", { mahkeme: "Danıştay", daire: null, esas_no: "2023/10", karar_no: "2024/20", tr_uri: null });
      const danSatir = atifSatiri((await getir(dan, {}, danKunye)).belgeler[0]!.metin);
      expect(danSatir).toContain("Yargıtay 9. Hukuk Dairesi, 2023/10 E., 2024/20 K.");
      expect(danSatir).not.toContain("Danıştay");
    });

    test("Minor 4b: 200 000 karakter tarama sınırı, 5 atıf sınırı ve 100 atıf ayıklama tavanı notla bildirilir (yeni uyarı kodu yok)", async () => {
      // yalnız ilk 200 000 karakter taranır: sonrasındaki atıf listede yoktur ve bu söylenir
      const kesik = `${ATIFLI_KARAR}\n\n${"dolgu sözcüğü ".repeat(Math.ceil(ATIF_METIN_AZAMI / 14))}\n\nYargıtay 3. Hukuk Dairesi 2019/1 E., 2020/2 K. sayılı karar.`;
      expect(kesik.length).toBeGreaterThan(ATIF_METIN_AZAMI);
      const zk = await getir(kesik, {});
      expect(atifSatiri(zk.belgeler[0]!.metin)).not.toContain("3. Hukuk Dairesi");
      expect(atifNotlari(zk).join("\n")).toContain(String(ATIF_METIN_AZAMI));
      // sınır altındaki metinde bu not yoktur
      expect(atifNotlari(await getir(ATIFLI_KARAR, {}))).toEqual([]);

      // en çok ATIF_AZAMI (5) atıf gösterilir: fazlası olduğu söylenir; tam 5 atıfta söylenmez
      const satirlar = (n: number) => Array.from({ length: n }, (_, i) => `Yargıtay 12. Hukuk Dairesi 2020/${i + 1} E., 2021/${i + 1} K. sayılı karar.`);
      const metinN = (n: number) => ["T.C. YARGITAY 9. HUKUK DAİRESİ", "GEREKÇE", ...satirlar(n), "HÜKÜM", "Onandı."].join("\n\n");
      const bes = await getir(metinN(ATIF_AZAMI), {});
      expect(atifNotlari(bes)).toEqual([]);
      const alti = await getir(metinN(ATIF_AZAMI + 1), {});
      expect(atifNotlari(alti).join("\n")).toContain(`${ATIF_AZAMI}`);
      expect(atifNotlari(alti)).toHaveLength(1);

      // 100 farklı atıftan sonrası ayıklanmaz
      const cok = await getir(metinN(AYIKLANAN_ATIF_AZAMI + 5), {});
      const notlar = atifNotlari(cok).join("\n");
      expect(notlar).toContain(String(AYIKLANAN_ATIF_AZAMI));
      expect(notlar).toContain(`${ATIF_AZAMI}`);
      expect(cok.uyari).toEqual([]); // not uyarı değildir; yeni uyarı kodu eklenmedi
    });
  });
});

// ===========================================================================================================================
// mevzuat_ara
// ===========================================================================================================================

describe("mevzuat_ara", () => {
  // İki kaynağın kaydını birleştiren kural (araçta mevzuat.gov.tr yalnız Bedesten boşken sorulduğundan iki kaynak aynı yanıtta buluşmaz).
  test("test_mevzuat_kunye_celiskisi_iki_kayit_ve_uyari", () => {
    const s = mevzuatTekillestir([bedestenMevzuat("6098", "6098", "Türk Borçlar Kanunu", { rg_tarihi: "2011-02-04", rg_sayisi: "27836" }), govMevzuat("5", "6098", "TÜRK BORÇLAR KANUNU", { rg_tarihi: "2011-02-05", rg_sayisi: "27836" })]);
    expect(s.ogeler.map((k) => (k as MevzuatKunye).kaynak)).toEqual(["bedesten", "mevzuat_gov"]); // iki kayıt da döner
    expect(s.uyarilar).toContain("kaynaklar_celisiyor");
    expect(s.notlar.join("\n")).toMatch(/2011-02-04[^]*2011-02-05/);
  });

  test("aynı (mevzuat_no, tur) ve aynı RG tarihi tek kayıt olur; eksik alanlar diğer kayıttan tamamlanır", () => {
    const s = mevzuatTekillestir([bedestenMevzuat("6098", "6098", "Türk Borçlar Kanunu", { rg_tarihi: "2011-02-04", tertip: null, gerekce_id: "G9" }), govMevzuat("5", "6098", "TÜRK BORÇLAR KANUNU", { rg_tarihi: "2011-02-04" })]);
    expect(s.ogeler).toHaveLength(1);
    expect(s.ogeler[0]).toMatchObject({ kimlik: "bedesten_mevzuat:6098", gerekce_id: "G9", tertip: "5" }); // ilk kayıt kalır, boş alan öbüründen tamamlanır
    expect(s.uyarilar).toEqual([]);
    expect(s.notlar.join("\n")).toContain("mevzuat_gov:1.5.6098");
  });

  test("tür adı farklı sözlükte ise (Kanun olmayan) iki kaynağın kaydı birleştirilmez", () => {
    const s = mevzuatTekillestir([bedestenMevzuat("Y1", "7", "Örnek Yönetmelik", { tur: "Yönetmelik", tr_uri: null }), govMevzuat("5", "7", "ÖRNEK KANUN")]);
    expect(s.ogeler).toHaveLength(2);
    expect(s.uyarilar).toEqual([]);
  });

  // Kova Resmî Gazete ile ortaktır ve 3 saniyede bir istek alır: hızlı bir sonuç varken beklenmez. Arşiv dolu/boş hâlleri: `arsiv/mevzuat-araclari.workers.test.ts`.
  describe("mevzuat.gov.tr yalnız yedektir (Tur 7 O)", () => {
    const TBK = bedestenMevzuat("6098", "6098", "Türk Borçlar Kanunu");
    const GOV_TBK = arama([govMevzuat("5", "6098", "TÜRK BORÇLAR KANUNU")]);
    const kapali = () => yeniDuzen({ manifestler: manifestler((m) => void (m.kaynaklar["mevzuat_gov"]!["durum"] = "olculecek")) });
    /** Yanıtın notlar ve saat dışındaki her şeyi. */
    const ozu = (z: Zarf) => ({ ...z, sorgu_yorumu: null, erisim_zamani: null });
    const notlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => !n.startsWith("kapsam_disi: mevzuat_gov") && !n.startsWith("yedek:"));

    test("Bedesten sonuç verdiyse sorulmaz: 0 istek, not yok", async () => {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", arama([TBK]));
      const z = zarfOku(await mevzuatAra({ ifade: "Türk Borçlar Kanunu" }, d.ctx));
      expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
      expect([z.durum, z.agent_action_hint, z.kaynaklar_durumu.map((k) => k.kaynak)]).toEqual(["sonuc_var", "auto_proceed", ["bedesten"]]);
      expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("mevzuat.gov.tr");
    });

    test.each<[string, CagriSonucu]>([["boş", arama([])], ["hata", hata("http_500")], ["zaman aşımı", hata("zaman_asimi")]])("Bedesten %s: tek istek, sonucu döner", async (_ad, bedesten) => {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", bedesten).yanit("mevzuat_gov", "ara", GOV_TBK);
      const z = zarfOku(await mevzuatAra({ ifade: "Türk Borçlar Kanunu" }, d.ctx));
      expect(d.bekci.kaynaga("mevzuat_gov").map((c) => c.islem)).toEqual(["ara"]);
      expect([z.durum, z.sonuclar.map((k) => (k as MevzuatKunye).kimlik)]).toEqual(["sonuc_var", ["mevzuat_gov:1.5.6098"]]);
      expect(d.bekci.sira.at(-1)).toBe("mevzuat_gov/ara"); // Bedesten'in bütün denemelerinden sonra
    });

    test.each<[string, CagriSonucu]>([["boş", arama([])], ["hata", hata("http_500")]])("Bedesten %s, mevzuat.gov.tr de düşük: yanıt kaynak kapalıykenkiyle aynı, yalnız not düşer", async (_ad, bedesten) => {
      const bugun = kapali();
      bugun.bekci.yanit("bedesten", "mevzuat_ara", bedesten);
      const beklenen = zarfOku(await mevzuatAra({ ifade: "olmayan kanun" }, bugun.ctx));
      for (const sebep of ["baglanti_kesildi", "http_403", "hiz_siniri", "zaman_asimi"] as const) {
        const d = yeniDuzen();
        d.bekci.yanit("bedesten", "mevzuat_ara", bedesten).yanit("mevzuat_gov", "ara", hata(sebep));
        const z = zarfOku(await mevzuatAra({ ifade: "olmayan kanun" }, d.ctx));
        expect(d.bekci.kaynaga("mevzuat_gov"), sebep).toHaveLength(1);
        expect(ozu(z), sebep).toEqual(ozu(beklenen));
        expect(notlari(z), sebep).toEqual(notlari(beklenen));
        expect(z.sorgu_yorumu.notlar, sebep).toContain(`yedek: mevzuat.gov.tr'den yanıt alınamadı (${sebep})`);
      }
    });

    test("yanıt gelmiyorsa 10 sn sonra beklenmez; yanıt kaynak kapalıykenkiyle aynıdır", async () => {
      const beklenen = zarfOku(await mevzuatAra({ ifade: "olmayan kanun" }, kapali().ctx));
      const d = yeniDuzen();
      const sureler: number[] = [];
      const bekle = d.saat.bekle.bind(d.saat);
      d.saat.bekle = (ms, iptal) => (sureler.push(ms), ms === 10_000 ? Promise.resolve() : bekle(ms, iptal));
      d.bekci.yanit("mevzuat_gov", "ara", () => new Promise<CagriSonucu>(() => undefined));
      const z = zarfOku(await mevzuatAra({ ifade: "olmayan kanun" }, d.ctx));
      expect(ozu(z)).toEqual(ozu(beklenen));
      expect(z.sorgu_yorumu.notlar).toContain("yedek: mevzuat.gov.tr'den yanıt alınamadı (zaman_asimi)");
      expect(sureler.filter((ms) => ms === 50_000)).toHaveLength(1); // tek 50 sn bütçesi: yedek yenisini kurmaz
    });

    test("çağrının 50 sn bütçesi Bedesten'de dolduysa istek gitmez", async () => {
      const d = yeniDuzen();
      d.bekci.kovaSuresi["bedesten"] = 50_000;
      d.bekci.yanit("bedesten", "mevzuat_ara", hata("zaman_asimi"));
      const z = zarfOku(await mevzuatAra({ ifade: "Türk Borçlar Kanunu" }, d.ctx));
      expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
      expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
      const yedekNotu = z.sorgu_yorumu.notlar.filter((n) => n.startsWith("yedek:"));
      expect(yedekNotu).toEqual(["yedek: mevzuat.gov.tr'den yanıt alınamadı (zaman_asimi)"]); // istek gitmedi: «sorgulandı» denmez (düzeltme 1, M-4)
    });
  });

  test("tur verilmediyse mevzuat.gov.tr tur=1 ile çağrılır ve sorgu_yorumu'na not düşer", async () => {
    const d = yeniDuzen();
    await mevzuatAra({ ifade: "borçlar" }, d.ctx).then(zarfOku);
    const gov = d.bekci.kaynaga("mevzuat_gov", "ara");
    expect(gov).toHaveLength(1);
    expect(gov[0]!.govde).toMatchObject({ ifade: "borçlar", tur: 1 });
    const bedesten = d.bekci.kaynaga("bedesten", "mevzuat_ara");
    expect(bedesten[0]!.govde).toMatchObject({ ad: "borçlar" });
    expect(bedesten[0]!.govde).not.toHaveProperty("turler");
    const z = zarfOku(await mevzuatAra({ ifade: "borçlar" }, d.ctx));
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/tur=1/);
  });

  // Bedesten'de önce adlar, 0 sonuçta belge metinleri aranır (`mevzuat-arama-yolu.test.ts`; şapkasız üçüncü istek `mevzuat-sapka.test.ts`). İkisi de boşsa mevzuat.gov.tr metin aramasının ifadesini bir kez alır.
  describe("A6: ifade kaynağa noktalamasız gider", () => {
    const govdeler = (d: Duzen, kaynak: string) => d.bekci.kaynaga(kaynak).map((c) => c.govde as Record<string, unknown>);
    const giden = (d: Duzen) => ({
      bedesten: govdeler(d, "bedesten").slice(0, 2).map(({ sayfa: _, boyut: __, ...alanlar }) => alanlar),
      gov: govdeler(d, "mevzuat_gov").map((g) => g["ifade"]),
    });
    const dilNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("sorgu_dili:"));

    test.each([
      ["Türk Borçlar Kanunu'nun", "Türk Borçlar Kanunu", "Türk Borçlar Kanunu"],
      ["Tahsilat Genel Tebliği (Seri: B Sıra No: 16)", "Tahsilat Genel Tebliği Seri B Sıra No 16", "Tahsilat Genel Tebliği Seri Sıra No 16"], // kaynak metinde tek harfi dizinlemez
      ["e-ticaret", "e ticaret", "e ticaret"],
      ["Hâkimler ve Savcılar Kanunu", "Hâkimler ve Savcılar Kanunu", "Hakimler ve Savcılar Kanunu"], // ad araması şapkayı taşır, metin araması ve mevzuat.gov.tr taşımaz
    ])("%s → ada ve metne temiz ifade; `+` eklenmez, tek not düşer", async (ifade, ad, temiz) => {
      const d = yeniDuzen();
      const z = zarfOku(await mevzuatAra({ ifade }, d.ctx));
      expect(giden(d)).toEqual({ bedesten: [{ ad }, { phrase: temiz }], gov: [temiz] });
      expect(dilNotlari(z)).toEqual([`sorgu_dili: kaynağa giden ifade: ${temiz}`]);
      expect(z.sorgu).toEqual({ ifade }); // aracın girdisi olduğu gibi kalır
    });

    test("noktalamasız ad aynen gider, not düşmez", async () => {
      const d = yeniDuzen();
      const ad = "Milletlerarası Özel Hukuk ve Usul Hukuku";
      const z = zarfOku(await mevzuatAra({ ifade: ` ${ad} ` }, d.ctx));
      expect(giden(d)).toEqual({ bedesten: [{ ad }, { phrase: ad }], gov: [ad] });
      expect(dilNotlari(z)).toEqual([]);
    });

    test("ifade açıklaması dışlamayı söyler; örneği kaynağa yazıldığı gibi gider", async () => {
      const aciklama = MevzuatAraGirdisi.shape.ifade.description!;
      expect(aciklama).toContain("-sözcük dışlar");
      const ornek = /-sözcük dışlar \(örn\. ([^)]+)\)/u.exec(aciklama)![1]!;
      expect(ornek).toMatch(/ -\p{L}/u);
      const d = yeniDuzen();
      const z = zarfOku(await mevzuatAra({ ifade: ornek }, d.ctx));
      expect(giden(d)).toEqual({ bedesten: [{ phrase: ornek }], gov: [ornek] });
      expect(dilNotlari(z)).toEqual([]);
    });

    test("harf ya da rakam yoksa girdi hatasıdır; kaynağa gidilmez", async () => {
      const d = yeniDuzen();
      expect(hataMetni(await mevzuatAra({ ifade: "(...)" }, d.ctx))).toContain("ifade: harf ya da rakam içermeli");
      expect(d.bekci.cagrilar).toEqual([]);
    });

    test("okunamayan dışlama girdi hatasıdır (dışlanan sözcük aranmaz); kaynağa gidilmez", async () => {
      const d = yeniDuzen();
      for (const ifade of ["kira –tahliye", "kira,-tahliye", "kira NOT tahliye", "kira -(tahliye, dava)"]) expect(hataMetni(await mevzuatAra({ ifade }, d.ctx)), ifade).toContain("ifade: dışlama (-) okunamadı");
      expect(d.bekci.cagrilar).toEqual([]);
    });

    test("temizlenen metin kaynağın 250 karakter sınırını aşarsa sondan terim düşer ve söylenir", async () => {
      const uzun = "a".repeat(240);
      const d = yeniDuzen();
      const z = zarfOku(await mevzuatAra({ ifade: `${uzun} 2021/6946` }, d.ctx)); // 250 karakter; numara tırnak alınca 252
      expect(giden(d)).toEqual({ bedesten: [{ ad: `${uzun} 2021 6946` }, { phrase: uzun }], gov: [uzun] });
      expect(dilNotlari(z)).toEqual([`sorgu_dili: mevzuat adı araması karakter sınırı: sondan 1 terim gönderilmedi; kaynağa giden ifade: ${uzun}`]);
    });
  });

  test("R3 M-4: mevzuat_gov aktif değilse (olculecek) plana alınmaz: kalıcı kaynak_aktif_degil satırı yok, tek kapsam_disi notu, Bedesten sonucu temiz", async () => {
    const d = yeniDuzen({ manifestler: manifestler((m) => void (m.kaynaklar["mevzuat_gov"]!["durum"] = "olculecek")) });
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("6098", "6098", "Türk Borçlar Kanunu")]));
    const z = zarfOku(await mevzuatAra({ ifade: "Türk Borçlar Kanunu" }, d.ctx));
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect(z.durum).toBe("sonuc_var");
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.durum])).toEqual([["bedesten", "tamam"]]);
    expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("ayrinti.mevzuat_gov"))).toBe(false);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("kapsam_disi:"))).toEqual(["kapsam_disi: mevzuat_gov (olculecek): kaynak aktif olmadığı için sorgulanmadı"]);
    expect(z.agent_action_hint).toBe("auto_proceed");
    // yalnız mevzuat_no (zaten yalnız Bedesten) için not yazılmaz
    const n = yeniDuzen({ manifestler: manifestler((m) => void (m.kaynaklar["mevzuat_gov"]!["durum"] = "olculecek")) });
    n.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("104383", "6698", "Kişisel Verilerin Korunması Kanunu")]));
    const zn = zarfOku(await mevzuatAra({ mevzuat_no: "6698" }, n.ctx));
    expect(zn.sorgu_yorumu.notlar.some((x) => x.startsWith("kapsam_disi:"))).toBe(false);
  });

  test("Kanun dışı tür: tur_esleme yoksa mevzuat.gov.tr çağrılmaz, Bedesten tür süzgeciyle çağrılır", async () => {
    const d = yeniDuzen();
    const z = zarfOku(await mevzuatAra({ ifade: "kira", tur: "Yönetmelik" }, d.ctx));
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ ad: "kira", turler: ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"] }); // ölçülen sözlük (Task 6)
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/tur_esleme/);
  });

  test("tur_esleme varsa mevzuat.gov.tr kodu manifestten okunur", async () => {
    const d = yeniDuzen({ manifestler: manifestler((m) => void (m.kaynaklar["mevzuat_gov"]!["tur_esleme"] = { yonetmelik: 7 })) });
    zarfOku(await mevzuatAra({ ifade: "kira", tur: "Yönetmelik" }, d.ctx));
    expect(d.bekci.kaynaga("mevzuat_gov", "ara")[0]!.govde).toMatchObject({ tur: 7 });
  });

  test("yalnız mevzuat_no: yalnız Bedesten sorgulanır", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("104383", "6698", "Kişisel Verilerin Korunması Kanunu")]));
    const z = zarfOku(await mevzuatAra({ mevzuat_no: "6698" }, d.ctx));
    expect(z.sonuclar).toHaveLength(1);
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ mevzuat_no: "6698" });
  });

  test("ifade ve mevzuat_no birlikte: mevzuat.gov.tr sonuçları numarayla istemcide süzülür", async () => {
    const d = yeniDuzen();
    d.bekci
      .yanit("bedesten", "mevzuat_ara", hata("http_500"))
      .yanit("mevzuat_gov", "ara", arama([govMevzuat("5", "6098", "TÜRK BORÇLAR KANUNU"), govMevzuat("5", "818", "BORÇLAR KANUNU (ESKİ)")], 2));
    const z = zarfOku(await mevzuatAra({ ifade: "borçlar", mevzuat_no: "6098" }, d.ctx));
    expect(z.sonuclar).toHaveLength(1);
    expect(z.uyari).toContain("istemci_tarafi_suzme");
  });

  test("ikisi de boş dönerse sonuc_yok; ikisi de erişilemezse kaynak_erisilemedi", async () => {
    const d = yeniDuzen();
    expect(zarfOku(await mevzuatAra({ ifade: "olmayan kanun" }, d.ctx)).durum).toBe("sonuc_yok");
    d.bekci.yanit("bedesten", "mevzuat_ara", hata("http_500")).yanit("mevzuat_gov", "ara", hata("zaman_asimi"));
    const z = zarfOku(await mevzuatAra({ ifade: "olmayan kanun" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("http_500");
  });

  test("sayfa ve boyut: Bedesten 1 tabanlı, mevzuat.gov.tr 0 tabanlı", async () => {
    const d = yeniDuzen();
    zarfOku(await mevzuatAra({ ifade: "kanun", sayfa: 3, boyut: 7 }, d.ctx));
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ sayfa: 3, boyut: 7 });
    expect(d.bekci.kaynaga("mevzuat_gov", "ara")[0]!.govde).toMatchObject({ sayfa: 2, boyut: 7 });
  });

  test("geçersiz girdi isError: ifade/mevzuat_no yok, kısa ifade, rakam olmayan numara, sınırlar", async () => {
    const d = yeniDuzen();
    const gecersizler: unknown[] = [{}, { tur: "Kanun" }, { ifade: "a" }, { ifade: "  a " }, { ifade: "x".repeat(251) }, { mevzuat_no: "abc" }, { mevzuat_no: "1".repeat(13) }, { ifade: "kanun", tur: "t".repeat(41) }, { ifade: "kanun", boyut: 21 }, { ifade: "kanun", sayfa: 0 }, { ifade: "kanun", bilinmeyen: 1 }];
    for (const girdi of gecersizler) expect(hataMetni(await mevzuatAra(girdi, d.ctx)), JSON.stringify(girdi)).toMatch(/^Geçersiz girdi: /);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("sonuçlar künye önbelleğine arka planda yazılır", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("6098", "6098", "Türk Borçlar Kanunu")]));
    zarfOku(await mevzuatAra({ ifade: "borçlar" }, d.ctx));
    await d.arkaPlanBitti();
    expect([...d.kv.depo.keys()].some((k) => k.includes("bedesten_mevzuat:6098"))).toBe(true);
  });
});

// ===========================================================================================================================
// mevzuat_getir
// ===========================================================================================================================

const KUNYE_6698 = bedestenMevzuat("104383", "6698", "Sentetik Kişisel Veriler Kanunu");

/** Bedesten araması ve madde ağacı sağlıklı; metin servisi (tek madde ve tam metin) 404 (2026-12-19'da ölçülen durum; 2026-12-22'de ikisi de 200 döndü). */
function mevzuatDuzeni(d: Duzen, o: { kunye?: MevzuatKunye; maddeGetir?: CagriSonucu | "yok" } = {}): void {
  d.bekci
    .yanit("bedesten", "mevzuat_ara", arama([o.kunye ?? KUNYE_6698]))
    .yanit(
      "bedesten",
      "madde_agaci",
      arama([maddeDugumu("B1", null, "Birinci Bölüm", [maddeDugumu("m4", "4", "Madde 4"), maddeDugumu("m5", "5", "Madde 5"), maddeDugumu("m5a", "5/A", "Madde 5/A"), maddeDugumu("m6", "6", "Madde 6")])]),
    )
    .yanit("bedesten", "madde_getir", o.maddeGetir === "yok" || o.maddeGetir === undefined ? hata("http_404", "belge_servisi") : o.maddeGetir)
    .yanit("bedesten", "mevzuat_metni", hata("http_404", "belge_servisi"))
    .yanit("mevzuat_gov", "ara", arama([govMevzuat("5", "6698", "SENTETİK KİŞİSEL VERİLER KANUNU")]));
}

describe("mevzuat_getir", () => {
  test("gövdesi resim olan tam metin: belge kısmi döner ve arşive kısmi gider; metinde bulunamayan maddeye «yok» denmez", async () => {
    const METIN = "SENTETİK KANUN\nMADDE 1- (1) Birinci madde.\nMADDE 2- (1) Bu Kanun yayımı tarihinde yürürlüğe girer.\nMADDE 3- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    const kur = async (belge: Belge): Promise<Duzen> => {
      const d = yeniDuzen();
      mevzuatDuzeni(d);
      d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(belge)).yanit("bedesten", "madde_agaci", arama([1, 2, 3].map((n) => maddeDugumu(`m${n}`, String(n), `Madde ${n}`))));
      return d;
    };
    const d = await kur(await govdesizBelge(METIN));
    const iletiler = kuyrukTut(d);
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full" }, d.ctx));
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", [GOVDE_RESIM_UYARISI], "proceed_with_caveat"]);
    expect(z.belgeler[0]!.kunye).toMatchObject({ tip: "mevzuat", tamlik: "kismi" });
    expect(z.sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);
    await d.arkaPlanBitti();
    expect(iletiler).toMatchObject([{ tamlik: "kismi" }]);

    const madde = { mevzuat_no: "6698", madde: "9", depth: "full" };
    const eksik = zarfOku(await mevzuatGetir(madde, (await kur(await govdesizBelge(METIN))).ctx));
    expect([eksik.durum, eksik.agent_action_hint]).toEqual(["kaynak_erisilemedi", "proceed_with_caveat"]);
    expect(eksik.uyari).toContain(GOVDE_RESIM_UYARISI);
    expect(eksik.sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);
    // karşı sınama: aynı metin tam okunduysa yokluk kanıtlıdır
    expect(zarfOku(await mevzuatGetir(madde, (await kur(await belgeUret(METIN))).ctx)).durum).toBe("sonuc_yok");
  });

  test("test_mevzuat_getir_bedesten_404te_mevzuat_gov_madde_ayiklar", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler).toHaveLength(1);
    const b = z.belgeler[0]!;
    expect(b.metin).toBe("MADDE 5- (1) Sentetik beşinci madde, birinci fıkra.\n(2) Sentetik beşinci madde, ikinci fıkra.");
    expect(b.rol).toBe("ana");
    expect(b.kunye).toMatchObject({ tip: "mevzuat", kimlik: "bedesten_mevzuat:104383" });
    expect(z.uyari).toContain("bedesten_metin_servisi_yok");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    // zincir: ara → tam metin (404) → ağaç → madde_getir (404) → mevzuat.gov.tr ara → metin
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci", "bedesten/madde_getir", "mevzuat_gov/ara", "mevzuat_gov/metin"]);
    expect(d.bekci.kaynaga("bedesten", "madde_getir")[0]!.govde).toEqual({ madde_id: "m5" });
    expect(d.bekci.kaynaga("mevzuat_gov", "ara")[0]!.govde).toMatchObject({ ifade: "Sentetik Kişisel Veriler Kanunu", tur: 1 });
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")[0]!.govde).toEqual({ tur: 1, no: "6698", tertip: "5" });
    // her adım kaynaklar_durumu'nda
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.durum, k.sebep])).toEqual([
      ["bedesten", "tamam", null],
      ["bedesten", "erisilemedi", "http_404"],
      ["bedesten", "tamam", null],
      ["bedesten", "erisilemedi", "http_404"],
      ["mevzuat_gov", "tamam", null],
      ["mevzuat_gov", "tamam", null],
    ]);
  });

  test("Bedesten madde_getir çalışırsa mevzuat.gov.tr'ye gidilmez ve yedek uyarısı yoktur", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Bedesten'den gelen beşinci madde.")) });
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://kanun/6698/m5", depth: "full" }, d.ctx));
    expect(z.belgeler[0]!.metin).toContain("Bedesten'den gelen");
    expect(z.uyari).toEqual(["metin_eski_olabilir"]); // tam metin alınamadı, metin madde listesinden
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu).toEqual({ tr_uri: "tr://kanun/6698/m5", depth: "full" });
  });

  test("test_mevzuat_getir_ikisi_de_hatali_kaynak_erisilemedi", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "ara", hata("baglanti_kesildi"));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("baglanti_kesildi");
    expect(z.belgeler).toEqual([]);
    expect(z.sonuclar).toEqual([]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    // kaynaklar_durumu iki kaynağı da gösterir
    const erisilemeyenler = z.kaynaklar_durumu.filter((k) => k.durum === "erisilemedi").map((k) => [k.kaynak, k.sebep]);
    expect(erisilemeyenler).toEqual([["bedesten", "http_404"], ["bedesten", "http_404"], ["mevzuat_gov", "baglanti_kesildi"]]); // mevzuat_metni, madde_getir
    expect(z.kaynak).toBe("bedesten,mevzuat_gov");
  });

  test("Bedesten araması da başarısızsa kaynak_erisilemedi; mevzuat.gov.tr kanun adı bilinmediğinden denenmez (not düşer)", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", hata("tr_isci_cevrimdisi"));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("tr_isci_cevrimdisi");
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/kanun adı/);
  });

  const fikraSor = async (metin: string, girdi: Record<string, unknown>): Promise<Zarf> => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(metin)));
    return zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full", ...girdi }, d.ctx));
  };
  const FIKRALI = "MADDE 5- (1) Birinci fıkra.[1]\n(2) Şunlar:\na) Bir,\nb) İki.\nMADDE 6- (1) Altıncı madde.\n[1] Bu fıkranın eski dipnotu.\n(3) Dipnotun içindeki satır.";

  test("test_mevzuat_getir_fikra_uyarisi: numaralı maddede fıkranın metni notta, maddenin tamamı belgede döner; uyarı yoktur", async () => {
    const z = await fikraSor(FIKRALI, { madde: "5", fikra: 2 });
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toContain("(1) Birinci fıkra.");
    expect(z.belgeler[0]!.metin).toContain("b) İki.");
    expect(z.uyari).toEqual([]);
    expect(z.sorgu_yorumu.notlar).toContain("fıkra 2: «(2) Şunlar: a) Bir, b) İki.»");
    expect(z.agent_action_hint).toBe("auto_proceed");
    const bent = await fikraSor(FIKRALI, { mevzuat_no: undefined, tr_uri: "tr://kanun/6698/m5/f2/b-b" });
    expect(bent.uyari).toEqual([]);
    expect(bent.sorgu_yorumu.notlar).toContain("fıkra 2, bent b: «b) İki.»");
  });

  test("mevzuat_getir: numaralı maddede olmayan fıkra ve bent fikra_yok alır, not sonuncuyu söyler; maddenin tamamı yine döner", async () => {
    const z = await fikraSor(FIKRALI, { madde: "5", fikra: 3 }); // sondaki dipnot tanımları fıkra sayılmaz
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", ["fikra_yok"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain("madde 5 metninde fıkra 3 yok: maddenin son fıkrası 2");
    expect(z.belgeler[0]!.metin).toContain("(1) Birinci fıkra.");
    const bent = await fikraSor(FIKRALI, { mevzuat_no: undefined, tr_uri: "tr://kanun/6698/m5/f2/b-d" });
    expect([bent.uyari, bent.agent_action_hint]).toEqual([["fikra_yok"], "proceed_with_caveat"]);
    expect(bent.sorgu_yorumu.notlar.join("\n")).toContain("madde 5, fıkra 2 içinde (d) bendi yok: son bent (b)");
  });

  test("mevzuat_getir: satır sonunu yitirmiş kanun maddesinde fıkralar ayrılır (6100 m. 133, 164); kararnamede sayı dipnot imi de olabilir, ayrılmaz", async () => {
    const MADDE = "MADDE 5- (1) Karşı dava, cevap dilekçesiyle açılır.(2) Süresinden sonra açılırsa mahkeme davaları ayırır. Asıl davanın sona ermesi";
    const z = await fikraSor(MADDE, { madde: "5", fikra: 2 });
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "auto_proceed"]);
    expect(z.sorgu_yorumu.notlar).toContain("fıkra 2: «(2) Süresinden sonra açılırsa mahkeme davaları ayırır.»; ardında duran «Asıl davanın sona ermesi» fıkranın metnine alınmadı");
    expect(z.belgeler[0]!.metin).toContain("Asıl davanın sona ermesi"); // belge olduğu gibi döner
    expect((await fikraSor(MADDE, { madde: "5", fikra: 3 })).uyari).toEqual(["fikra_yok"]);
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("CB_KARARNAME"), { maddeGetir: belgeYaniti(await belgeUret(MADDE.replace("MADDE 5", "MADDE 3"))) });
    const kararname = zarfOku(await mevzuatGetir({ tr_uri: "tr://cbk/1/m3", fikra: 2, depth: "full" }, d.ctx));
    expect(kararname.uyari).toContain("fikra_duzeyi_desteklenmiyor");
    expect(kararname.sorgu_yorumu.notlar.join("\n")).toContain("fıkra 2 kesin gösterilemiyor ((2) numarası satır içinde geçiyor)");
  });

  test("mevzuat_getir: adreste bendin Türkçe harfi yazılabilir (…/b-ç); katlanmış harf iki bende uyuyorsa ikisi de notta yazar", async () => {
    const MADDE = "MADDE 5- (1) Şunlar:\na) Bir,\nb) İki,\nc) Üç,\nç) Dört,\nd) Beş.";
    const sor = (bent: string): Promise<Zarf> => fikraSor(MADDE, { mevzuat_no: undefined, tr_uri: `tr://kanun/6698/m5/f1/b-${bent}` });
    const turkce = await sor("ç");
    expect([turkce.durum, turkce.uyari]).toEqual(["sonuc_var", []]);
    expect(turkce.sorgu_yorumu.notlar).toContain("fıkra 1, bent ç: «ç) Dört,»");
    const katli = await sor("c");
    expect(katli.uyari).toEqual(["fikra_duzeyi_desteklenmiyor"]);
    expect(katli.sorgu_yorumu.notlar.join("\n")).toContain("o olabilecek bentler: «c) Üç,», «ç) Dört,»");
    const yok = await sor("ğ");
    expect(yok.uyari).toEqual(["fikra_yok"]);
    expect(yok.sorgu_yorumu.notlar.join("\n")).toContain("fıkra 1 içinde (ğ) bendi yok: son bent (d)");
    const d = yeniDuzen();
    for (const adres of ["tr://kanun/6698/m5/f1/b-Ç", "tr://kanun/6698/m5/f1/b-çç-", "tr://kanun/6698/m5/b-ç", "tr://kanun/6698/m5-ç"]) expect(hataMetni(await mevzuatGetir({ tr_uri: adres }, d.ctx)), adres).toMatch(/geçerli bir tr:\/\/ adresi değil/);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("mevzuat_getir: gövdesi resim olabilen metinde fıkra «yok» denmez, kesin de sayılmaz", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await govdesizBelge(FIKRALI)));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", fikra: 3, depth: "full" }, d.ctx));
    expect(z.uyari).toEqual(expect.arrayContaining([GOVDE_RESIM_UYARISI, "fikra_duzeyi_desteklenmiyor"]));
    expect(z.uyari).not.toContain("fikra_yok");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("fıkra 3 kesin gösterilemiyor (metnin bir bölümü okunamamış olabilir)");
  });

  test("mevzuat_getir: fıkraları numarasız maddede uyarı kalır, not nedeni ve sıradaki paragrafı «sayım kesin değil» diyerek verir", async () => {
    const z = await fikraSor("Kira bedeli\nMADDE 5- Birinci paragraf.\nİkinci paragraf.\nMADDE 6- Altı.", { madde: "5", fikra: 2 });
    expect([z.uyari, z.agent_action_hint]).toEqual([["fikra_duzeyi_desteklenmiyor"], "auto_proceed"]);
    expect(z.sorgu_yorumu.notlar).toContain("fıkra 2 kesin gösterilemiyor (maddenin fıkraları numaralı değil): madde 5 metninin tamamı döndü; sayım kesin değil, maddede 2 paragraf var, 2. paragraf: «İkinci paragraf.»");
  });

  test("fikra madde olmadan isError", async () => {
    const d = yeniDuzen();
    expect(hataMetni(await mevzuatGetir({ mevzuat_no: "6698", fikra: 2 }, d.ctx))).toMatch(/madde/);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("test_mevzuat_getir_gerekce_bos_ise_not", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) }); // gerekce_id: null
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", gerekce: true, depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler).toHaveLength(1);
    expect(z.sorgu_yorumu.notlar).toContain("gerekçe kaydı yok");
    expect(d.bekci.kaynaga("bedesten", "gerekce_getir")).toEqual([]);
  });

  test("gerekce=true ve gerekce_id doluysa gerekçe ayrı Belge (rol gerekce) olarak eklenir", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { kunye: { ...KUNYE_6698, gerekce_id: "G77" }, maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    d.bekci.yanit("bedesten", "gerekce_getir", belgeYaniti(await belgeUret("Sentetik gerekçe metni: madde 5 için açıklama.")));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", gerekce: true, depth: "full" }, d.ctx));
    expect(z.belgeler.map((b) => b.rol)).toEqual(["ana", "gerekce"]);
    expect(z.belgeler[1]!.metin).toContain("Sentetik gerekçe");
    expect(z.belgeler[1]!.kunye).toMatchObject({ tip: "mevzuat" });
    expect(d.bekci.kaynaga("bedesten", "gerekce_getir")[0]!.govde).toEqual({ gerekce_id: "G77" });
    expect(z.sorgu_yorumu.notlar).not.toContain("gerekçe kaydı yok");
  });

  test("gerekçe alınamazsa ana belge kalır; hata kaynaklar_durumu'nda görünür (caveat)", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { kunye: { ...KUNYE_6698, gerekce_id: "G77" }, maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    d.bekci.yanit("bedesten", "gerekce_getir", hata("http_404", "belge_servisi"));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", gerekce: true, depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler.map((b) => b.rol)).toEqual(["ana"]);
    expect(z.kaynaklar_durumu.some((k) => k.durum === "erisilemedi" && k.sebep === "http_404")).toBe(true);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("gerekce=true ile devam_imleci: imleç gerekçeye uygulanır, ana belge getirilmez", async () => {
    const d = yeniDuzen();
    const uzunGerekce = Array.from({ length: 60 }, (_, i) => `Gerekçe paragrafı ${i + 1}: sentetik açıklama metni burada yer alır.`).join("\n\n");
    mevzuatDuzeni(d, { kunye: { ...KUNYE_6698, gerekce_id: "G77" }, maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    d.bekci.yanit("bedesten", "gerekce_getir", async () => belgeYaniti(await belgeUret(uzunGerekce)));
    const ilk = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", gerekce: true, depth: "full", max_tokens: 200 }, d.ctx));
    const gerekce = ilk.belgeler.find((b) => b.rol === "gerekce")!;
    expect(gerekce.devam_imleci).not.toBeNull();
    const oncekiMadde = d.bekci.kaynaga("bedesten", "madde_getir").length;
    const ikinci = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", gerekce: true, depth: "full", max_tokens: 200, devam_imleci: gerekce.devam_imleci }, d.ctx));
    expect(ikinci.belgeler.map((b) => b.rol)).toEqual(["gerekce"]);
    expect(ikinci.belgeler[0]!.metin.length).toBeGreaterThan(0);
    expect(d.bekci.kaynaga("bedesten", "madde_getir").length).toBe(oncekiMadde); // ana belge yeniden istenmedi
  });

  test("madde yoksa tam metin: Bedesten mevzuat_metni, olmazsa mevzuat.gov.tr metin", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://kanun/6698", depth: "full" }, d.ctx));
    expect(z.belgeler[0]!.metin).toBe(KANUN_METNI);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);

    const d2 = yeniDuzen();
    mevzuatDuzeni(d2);
    d2.bekci.yanit("bedesten", "mevzuat_metni", hata("http_404", "belge_servisi")).yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z2 = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full" }, d2.ctx));
    expect(z2.belgeler[0]!.metin).toBe(KANUN_METNI);
    expect(z2.uyari).toContain("bedesten_metin_servisi_yok");
    expect(d2.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/ara", "mevzuat_gov/metin"]);
  });

  test.each(["ara", "metin"])("mevzuat.gov.tr yedeğinin %s adımı asılı kalırsa yedek toplam 10 sn beklenir", async (asili) => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    // Süre, asılı istek gidince dolar: sınama makinenin hızına bağlı değildir.
    let gitti!: () => void;
    const istekGitti = new Promise<void>((coz) => (gitti = coz));
    d.bekci.yanit("bedesten", "mevzuat_metni", hata("http_404", "belge_servisi")).yanit("mevzuat_gov", asili, () => (gitti(), new Promise<CagriSonucu>(() => undefined)));
    const sureler: number[] = [];
    const bekle = d.saat.bekle.bind(d.saat);
    d.saat.bekle = (ms, iptal) => (sureler.push(ms), ms === 10_000 ? istekGitti : bekle(ms, iptal));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full" }, d.ctx));
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
    expect(z.sorgu_yorumu.notlar).toContain("mevzuat.gov.tr yedeği 10 saniyede yanıt vermedi");
    expect(d.bekci.kaynaga("mevzuat_gov", asili)).toHaveLength(1);
    expect(sureler.filter((ms) => ms >= 10_000)).toEqual([50_000, 10_000]);
  });

  test("varsayılan depth skeleton: künye satırı döner, tam metin için ipucu notu düşer", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698" }, d.ctx));
    expect(z.belgeler[0]!.metin.startsWith("Künye: ")).toBe(true);
    expect(z.belgeler[0]!.metin).toContain("tr://kanun/6698");
    expect(z.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(200);
    expect(z.sorgu).toEqual({ mevzuat_no: "6698", depth: "skeleton" });
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain('depth="full"');
  });

  test("madde numarası biçimleri: 5/A ağaçtaki 5/A düğümüne gider; fallback metinden de ayıklanır", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5/A- (1) Harfli madde.")) });
    zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5-a", depth: "full" }, d.ctx));
    expect(d.bekci.kaynaga("bedesten", "madde_getir")[0]!.govde).toEqual({ madde_id: "m5a" });
  });

  test("madde hiçbir yerde yoksa sonuc_yok (eslesme_belirsiz ile); kaynak hatası yoksa", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.belgeler).toEqual([]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/madde/);
  });

  test("Bedesten'de o numaralı kanun yoksa sonuc_yok", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([]));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "9999" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sebep).toBeNull();
  });

  test("Kanun olmayan ya da başka numaralı Bedesten kayıtları seçilmez", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("Y1", "6698", "Yönetmelik", { tur: "Yönetmelik", tr_uri: null }), bedestenMevzuat("K2", "6699", "Başka Kanun")]));
    expect(zarfOku(await mevzuatGetir({ mevzuat_no: "6698" }, d.ctx)).durum).toBe("sonuc_yok");
  });

  test("ham arşiv arka planda yazılır; yazma hatası yanıtı etkilemez ve yalnız sabit satır günlüğe düşer", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", depth: "full" }, d.ctx));
    await d.arkaPlanBitti();
    expect(d.r2.yazilanlar.size).toBe(1);

    const d2 = yeniDuzen();
    mevzuatDuzeni(d2, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    d2.r2.putHatasi = true;
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", depth: "full" }, d2.ctx));
    await d2.arkaPlanBitti();
    expect(z.durum).toBe("sonuc_var");
    expect(errSpy.mock.calls.map((c) => String(c[0]))).toContain(JSON.stringify({ olay: "ham_yazma_hatasi" }));
  });

  // B5: 53/C ile 53/Ç, 8/I ile 8/İ ayrı maddelerdir; tr:// adresi harfi katladığı için ikisini ayırt etmez.
  const HARFLI = { m3i: "3/I", m8i: "8/I", m8ii: "8/İ", m30: "30", m53: "53", m53c: "53/C", m53cc: "53/Ç" };
  const HARFLI_AGAC = arama([maddeDugumu("B1", null, "Birinci Bölüm", Object.entries(HARFLI).map(([id, no]) => maddeDugumu(id, no, `Madde ${no}`)))]);
  const harfliMetin: Yanitlayici = async ({ govde }) => belgeYaniti(await belgeUret(`MADDE ${HARFLI[(govde as { madde_id: keyof typeof HARFLI }).madde_id]}- sentetik harfli madde.`));

  test.each([
    ["53/C", "m53c", "madde_tr_uri: tr://kanun/6698/m53-c"],
    ["53-c", "m53c", "madde_tr_uri: tr://kanun/6698/m53-c"],
    ["53/Ç", "m53cc", "madde 53/Ç için tr:// adresi yazılmadı"],
    ["53-ç", "m53cc", "madde 53/Ç için tr:// adresi yazılmadı"],
    ["8/ı", "m8i", "madde 8/I için tr:// adresi yazılmadı"],
    ["8/I", "m8i", "madde 8/I için tr:// adresi yazılmadı"],
    ["8/i", "m8ii", "madde_tr_uri: tr://kanun/6698/m8-i"],
    ["3/i", "m3i", "madde_tr_uri: tr://kanun/6698/m3-i"],
    ["3/ı", "m3i", "madde_tr_uri: tr://kanun/6698/m3-i"],
  ])("Türkçe harfli madde %s kendi düğümünü (%s) seçer; adres yalnız aynı düğümü açıyorsa yazılır: %s", async (madde, dugum, not) => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("bedesten", "madde_agaci", HARFLI_AGAC).yanit("bedesten", "madde_getir", harfliMetin);
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde, depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(d.bekci.kaynaga("bedesten", "madde_getir")[0]!.govde).toEqual({ madde_id: dugum });
    const adresNotlari = z.sorgu_yorumu.notlar.filter((n) => /madde_tr_uri:|tr:\/\/ adresi yazılmadı/.test(n));
    expect(adresNotlari).toHaveLength(1);
    expect(adresNotlari[0]!.startsWith(not), adresNotlari[0]).toBe(true);
  });

  test("tr:// adresi harfi katlar: m53-c tek başına 53/C'dir, madde alanı 53/Ç derse o geçerlidir; başka harf çelişkidir", async () => {
    const kur = async () => {
      const d = yeniDuzen();
      mevzuatDuzeni(d);
      d.bekci.yanit("bedesten", "madde_agaci", HARFLI_AGAC).yanit("bedesten", "madde_getir", harfliMetin);
      return d;
    };
    for (const [girdi, dugum] of [[{ tr_uri: "tr://kanun/6698/m53-c" }, "m53c"], [{ tr_uri: "tr://kanun/6698/m53-c", madde: "53/Ç" }, "m53cc"], [{ tr_uri: "tr://kanun/6698/m8-i", madde: "8/ı" }, "m8i"]] as const) {
      const d = await kur();
      zarfOku(await mevzuatGetir(girdi, d.ctx));
      expect(d.bekci.kaynaga("bedesten", "madde_getir")[0]!.govde, JSON.stringify(girdi)).toEqual({ madde_id: dugum });
    }
    expect(hataMetni(await mevzuatGetir({ tr_uri: "tr://kanun/6698/m53-c", madde: "53/D" }, (await kur()).ctx))).toMatch(/madde ile tr_uri çelişiyor/);
  });

  test("dilbilgisine uyan ama madde numarası olamayacak adres girdi hatasıdır: kaynağa istek gitmez", async () => {
    for (const adres of ["kanun/6698/m0", "kanun/6698/m1234567", "kanun/6698/m0/f2", "kanun/6698/gecici-m0", "kanun/6698/ek-m1234567", "kanun/6698/ek-m4-abcd", "mulga/765/m0", "yonetmelik/46293/m0"]) {
      const d = yeniDuzen();
      expect(hataMetni(await mevzuatGetir({ tr_uri: `tr://${adres}` }, d.ctx)), adres).toContain('tr_uri: madde numarası geçersiz ("…/m5", "…/m53-c", "…/gecici-m3" biçiminde olmalı)');
      expect(d.bekci.sira, adres).toEqual([]);
    }
  });

  test("mevzuat.gov.tr yedeğinde tek madde isteği komşu maddenin metnini vermez (53/C → 53/Ç, 60 → noktalı 61, 58 → aralık)", async () => {
    const metin = ["MADDE 53- a", "MADDE 53/C- c", "MADDE 53/Ç- ç", "MADDE 58- d", "Madde 59 ilâ 59/A – (Mülga: x)", "MADDE 60- e", "MADDE 61. - (1) f", "Geçici Madde – g"].join("\n");
    for (const [madde, beklenen] of [["53/C", "MADDE 53/C- c"], ["53/Ç", "MADDE 53/Ç- ç"], ["58", "MADDE 58- d"], ["59", "Madde 59 ilâ 59/A – (Mülga: x)"], ["60", "MADDE 60- e"], ["61", "MADDE 61. - (1) f"]] as const) {
      const d = yeniDuzen();
      mevzuatDuzeni(d);
      d.bekci.yanit("bedesten", "madde_agaci", hata("http_404")).yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(metin)));
      const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde, depth: "full" }, d.ctx));
      expect(z.belgeler[0]?.metin, madde).toBe(beklenen);
    }
  });

  test("ayıklanan madde için devam_imleci başka maddeyle kullanılamaz", async () => {
    const d = yeniDuzen();
    const uzun = `MADDE 5- ${"Uzun beşinci madde metni. ".repeat(30)}`;
    const metin = ["MADDE 4- (1) Dördüncü.", uzun, "MADDE 6- (1) Altıncı madde, başka bir metin."].join("\n");
    mevzuatDuzeni(d);
    d.bekci.yanit("bedesten", "madde_agaci", hata("http_404")).yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(metin)));
    const ilk = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", depth: "full", max_tokens: 40 }, d.ctx));
    const imlec = ilk.belgeler[0]!.devam_imleci;
    expect(imlec).not.toBeNull();
    const sonuc = await mevzuatGetir({ mevzuat_no: "6698", madde: "6", depth: "full", max_tokens: 40, devam_imleci: imlec }, d.ctx);
    expect(hataMetni(sonuc)).toMatch(/devam_imleci/);
  });

  test("gerekce=true + devam_imleci verildi ama künyede gerekçe kaydı yok: sonuc_yok değil, kaynak_erisilemedi(indeks_yok) + eslesme_belirsiz", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d); // künyede gerekce_id: null
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", gerekce: true, depth: "full", max_tokens: 200, devam_imleci: "onceki-yanittaki-imlec" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.belgeler).toEqual([]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/gerekçe/);
    expect(z.kaynaklar_durumu[0]).toMatchObject({ kaynak: "bedesten", durum: "erisilemedi", sebep: "indeks_yok" });
    expect(d.bekci.kaynaga("bedesten", "gerekce_getir")).toEqual([]);
  });

  test("mevzuat_no kanunun kısaltması ya da adıysa numarasıyla okunur; not söyler, çağıranın yazdığı sorguda kalır", async () => {
    const oku = async (girdi: Record<string, unknown>) => {
      const d = yeniDuzen();
      mevzuatDuzeni(d);
      const z = zarfOku(await mevzuatGetir({ madde: "5", depth: "full", ...girdi }, d.ctx));
      return { z, istekler: d.bekci.cagrilar };
    };
    const numarayla = await oku({ mevzuat_no: "6698" });
    expect(numarayla.istekler.length).toBeGreaterThan(0);
    for (const yazilan of ["KVKK", "kvkk", "K.V.K.K.", "Kişisel Verilerin Korunması Kanunu"]) {
      const { z, istekler } = await oku({ mevzuat_no: yazilan });
      expect(istekler, yazilan).toEqual(numarayla.istekler);
      expect(z.belgeler, yazilan).toEqual(numarayla.z.belgeler);
      expect(z.sorgu, yazilan).toEqual({ ...numarayla.z.sorgu, mevzuat_no: yazilan });
      expect(z.sorgu_yorumu.notlar, yazilan).toEqual([...numarayla.z.sorgu_yorumu.notlar, `mevzuat_no: ${yazilan} = 6698 (Kişisel Verilerin Korunması Kanunu)`]);
    }
    expect((await oku({ mevzuat_no: "KVKK", tr_uri: "tr://kanun/6698" })).istekler).toEqual(numarayla.istekler); // çelişmez
    // Kısaltma yürürlükteki başka bir kanunun da olabilir: açılan kanunla birlikte öbürü de numarasıyla söylenir. Adı yazılmışsa belirsizlik yoktur.
    const notu = async (mevzuat_no: string) => (await oku({ mevzuat_no })).z.sorgu_yorumu.notlar.at(-1);
    expect(await notu("TMK")).toBe("TMK burada 4721 sayılı Türk Medeni Kanunu olarak açıldı; 3713 sayılı Terörle Mücadele Kanunu'nu istiyorsanız numarasını yazın");
    expect(await notu("ktk")).toBe("ktk burada 2918 sayılı Karayolları Trafik Kanunu olarak açıldı; 4925 sayılı Karayolu Taşıma Kanunu'nu istiyorsanız numarasını yazın");
    expect(await notu("Türk Medeni Kanunu")).toBe("mevzuat_no: Türk Medeni Kanunu = 4721 (Türk Medeni Kanunu)");
    expect(await notu("TCK")).toBe("mevzuat_no: TCK = 5237 (Türk Ceza Kanunu)"); // 765 yürürlükte değildir
  });

  test("geçersiz girdi isError: hedef yok, çelişen numara/madde, rg ve karar adresleri, sınırlar", async () => {
    const d = yeniDuzen();
    const gecersizler: [unknown, RegExp][] = [
      [{}, /mevzuat_no ya da tr_uri/],
      [{ mevzuat_no: "6698", tr_uri: "tr://kanun/6699" }, /çelişiyor/],
      [{ tr_uri: "tr://kanun/6698/m5", madde: "6" }, /çelişiyor/],
      [{ tr_uri: "tr://rg/2026-12-19/3", madde: "5" }, /madde/], // `rg` adresi geçerlidir, madde alanı değil
      [{ tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-1/2025-2" }, /karar_getir/],
      [{ tr_uri: "kanun/6698" }, /tr_uri/],
      [{ mevzuat_no: "0" }, /mevzuat_no/],
      [{ mevzuat_no: "abc" }, /mevzuat_no/],
      [{ mevzuat_no: "KVKK", tr_uri: "tr://kanun/6699" }, /çelişiyor/],
      // Tek kanunu göstermeyen ad numara yerine geçmez: hangileri olabileceği söylenir.
      [{ mevzuat_no: "BK" }, /mevzuat_no.*örn\. 6698, TBK.*birden çok kanunun kısaltması: BK \(818, 6098\); numarasını yazın/],
      [{ mevzuat_no: "SPK" }, /kanunun da kurumun da kısaltması: SPK \(6362 /],
      [{ mevzuat_no: "KVKK m. 5" }, /mevzuat_no/],
      [{ mevzuat_no: "K".repeat(251) }, /mevzuat_no/],
      [{ mevzuat_no: "6698", madde: "Ek 1/2" }, /madde/],
      [{ mevzuat_no: "6698", madde: "5", fikra: 0 }, /fikra/],
      [{ mevzuat_no: "6698", max_tokens: 20001 }, /max_tokens/],
      [{ mevzuat_no: "6698", depth: "yarım" }, /depth/],
      [{ mevzuat_no: "6698", gerekce: "evet" }, /gerekce/],
      [{ mevzuat_no: "6698", bilinmeyen: 1 }, /bilinmeyen/],
    ];
    for (const [girdi, beklenen] of gecersizler) expect(hataMetni(await mevzuatGetir(girdi, d.ctx)), JSON.stringify(girdi)).toMatch(beklenen);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("Aşama 2 türleri (kurul) kaynak_erisilemedi(kaynak_aktif_degil) zarfı olur, isError değil (kurul_hala_asama2)", async () => {
    const d = yeniDuzen();
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://kurul/kvkk/2024-1" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("kaynak_aktif_degil");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("manifestler aktif değilse zincir kaynak_aktif_degil ile biter (bekçiye gidilmez)", async () => {
    const d = yeniDuzen({ manifestler: manifestler((m) => void (m.kaynaklar["bedesten"]!.durum = "olculecek")) });
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("kaynak_aktif_degil");
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

// ===========================================================================================================================
// resmi_gazete_ara
// ===========================================================================================================================

describe("resmi_gazete_ara: art arda iki kaynak hatasında durur (Tur 7 O, I-2)", () => {
  const ARALIK = { tarih_bas: "2026-12-01", tarih_bit: "2026-12-10" };
  const gunleri = (d: ReturnType<typeof yeniDuzen>) => d.bekci.kaynaga("resmi_gazete").map((i) => (i.govde as { gun: string }).gun.slice(-2));

  test.each(["ayristirma_kaymasi", "http_503", "zaman_asimi", "insan_dogrulamasi"] as const)("%s: iki istekten sonra kalan günler sorulmaz ve yanıtta yazar", async (sebep) => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", hata(sebep));
    const z = zarfOku(await resmiGazeteAra(ARALIK, d.ctx));
    expect(gunleri(d)).toEqual(["01", "02"]);
    expect(z.durum).toBe("kaynak_erisilemedi");
    const notlar = z.sorgu_yorumu.notlar.join("\n");
    expect(notlar).toContain(`2026-12-03 (${sebep}/sorulmadi)`);
    expect(notlar).toContain("sorulmayan_gunler: 2026-12-03 – 2026-12-10: kaynak art arda 2 gün yanıt vermedi");
  });

  test("sayfalar açılıp kalemleri okunamadıysa «yanıt vermedi, yeniden deneyin» denmez; site yine zorlanmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", hata("ayristirma_kaymasi", "fihrist_kalemi_yok"));
    const z = zarfOku(await resmiGazeteAra({ tarih_bas: "2001-06-01", tarih_bit: "2001-06-05" }, d.ctx));
    expect(gunleri(d)).toEqual(["01", "02"]);
    expect(z.sorgu_yorumu.notlar).toContain("sorulmayan_gunler: 2001-06-03 – 2001-06-05: art arda 2 günün kalemleri okunamadı, kalan günler için istek atılmadı; gerekirse tek tek sorun");
    expect(z.sorgu_yorumu.notlar).toContain("sayfa açıldı ama kalemleri bu biçimde okunamadı: 2001-06-01, 2001-06-02; resmî sayfaya bakın: https://www.resmigazete.gov.tr/eskiler/2001/06/20010601.htm");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("yeniden deneyin");
  });

  test("«yalnız mükerrer» günü kaynağın yanıtıdır: kalan günler sorulur (düzeltme 2, Y-2)", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (i: CagriIstegi) => {
      const { gun, mukerrer } = i.govde as { gun: string; mukerrer?: number };
      return mukerrer === undefined ? hata("ayristirma", "yalniz_mukerrer_fihristi:1") : arama([rgKalemi(gun, 1, { mukerrer })]);
    });
    const z = zarfOku(await resmiGazeteAra(ARALIK, d.ctx));
    expect(gunleri(d)).toHaveLength(16); // 10 gün + aralığın mükerrer sınırı (Tur 31)
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("2026-12-04 (ayristirma/yalniz_mukerrer_fihristi:1)"); // sınır yüzünden okunmadı
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("2026-12-05 (ayristirma");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("sorulmayan_gunler");
  });

  test("404 kaynak hatası değildir; araya giren sağlıklı gün sayacı sıfırlar", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", hata("http_404"));
    await resmiGazeteAra(ARALIK, d.ctx);
    expect(gunleri(d)).toHaveLength(10);

    const e = yeniDuzen();
    e.bekci.yanit("resmi_gazete", "fihrist", (i: CagriIstegi) => (Number((i.govde as { gun: string }).gun.slice(-1)) % 2 === 1 ? hata("http_503") : arama([])));
    const z = zarfOku(await resmiGazeteAra(ARALIK, e.ctx));
    expect(gunleri(e)).toHaveLength(10);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("sorulmayan_gunler");
  });
});

describe("resmi_gazete_ara", () => {
  test("test_resmi_gazete_14_gunu_asan_aralik_arac_hatasi", async () => {
    const d = yeniDuzen();
    // 15 gün (uç dahil)
    const metin = hataMetni(await resmiGazeteAra({ tarih_bas: "2026-12-01", tarih_bit: "2026-12-15" }, d.ctx));
    expect(metin).toMatch(/14/);
    expect(d.bekci.cagrilar).toEqual([]);
    // 14 gün (uç dahil) kabul edilir
    expect((await resmiGazeteAra({ tarih_bas: "2026-12-01", tarih_bit: "2026-12-14" }, d.ctx)).isError ?? false).toBe(false);
  });

  test("tek gün: fihrist bir kez çağrılır; sonuçlar RG kalemleridir", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-10", 1), rgKalemi("2026-12-10", 2)]));
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.sonuclar.map((s) => (s as RGKalemi).sira)).toEqual([1, 2]);
    expect(d.bekci.kaynaga("resmi_gazete", "fihrist").map((i) => i.govde)).toEqual([{ gun: "2026-12-10" }]);
    expect(z.sorgu).toEqual({ tarih: "2026-12-10" });
    expect(z.toplam).toBe(2);
  });

  test("aralık: gün başına bir fihrist, SIRAYLA (kovada aynı anda en çok 1 çağrı), gün sırasıyla", async () => {
    const d = yeniDuzen();
    d.bekci.kovaSuresi["cumhurbaskanligi"] = 3000;
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => arama([rgKalemi((istek.govde as { gun: string }).gun, 1)]));
    const z = zarfOku(await resmiGazeteAra({ tarih_bas: "2026-12-01", tarih_bit: "2026-12-14" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    const gunler = d.bekci.kaynaga("resmi_gazete", "fihrist").map((i) => (i.govde as { gun: string }).gun);
    expect(gunler).toHaveLength(14);
    expect(gunler[0]).toBe("2026-12-01");
    expect(gunler[13]).toBe("2026-12-14");
    expect(d.bekci.enFazlaEszamanli.get("cumhurbaskanligi")).toBe(1);
    expect(z.sonuclar.map((s) => (s as RGKalemi).tarih)).toEqual(gunler);
    expect(z.kaynaklar_durumu).toHaveLength(14);
  });

  test("50 sn bütçe dolunca kalan günler çağrılmaz; zaman_asimi/arac_butcesi olur ve eksik günler notlanır", async () => {
    const d = yeniDuzen();
    d.bekci.kovaSuresi["cumhurbaskanligi"] = 10_000; // her çağrı 10 sn sürer: 5 çağrıdan sonra bütçe biter
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => arama([rgKalemi((istek.govde as { gun: string }).gun, 1)]));
    const z = zarfOku(await resmiGazeteAra({ tarih_bas: "2026-12-01", tarih_bit: "2026-12-14" }, d.ctx));
    const yapilan = d.bekci.kaynaga("resmi_gazete", "fihrist").length;
    expect(yapilan).toBeGreaterThanOrEqual(5);
    expect(yapilan).toBeLessThan(14);
    expect(z.durum).toBe("sonuc_var"); // gelen günler döner
    expect(z.sonuclar).toHaveLength(yapilan);
    const eksik = z.kaynaklar_durumu.filter((k) => k.durum === "erisilemedi");
    expect(eksik).toHaveLength(14 - yapilan);
    expect(eksik.every((k) => k.sebep === "zaman_asimi")).toBe(true);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/eksik_gunler: .*2026-12-14/);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("arac_butcesi");
  });

  test("tüm günler hatalıysa kaynak_erisilemedi; boş gün sonuc_yok sayılmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", hata("http_404"));
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("http_404");
  });

  describe("bulunamayan günün (404) notu", () => {
    const notlar = async (girdi: Record<string, unknown>, yanit: (gun: string) => CagriSonucu = () => hata("http_404")): Promise<string[]> => {
      const d = yeniDuzen();
      d.bekci.yanit("resmi_gazete", "fihrist", (istek) => yanit((istek.govde as { gun: string }).gun));
      return zarfOku(await resmiGazeteAra(girdi, d.ctx)).sorgu_yorumu.notlar;
    };
    const YAYIMLANMAMIS = "sayfası bulunamayan günde (404) gazete çıkmamış ya da henüz yayımlanmamış olabilir";
    const ESKI_DONEM = "27 Haziran 2000 öncesi: bu dönemin fihristi bu adreste bulunmuyor; sayıyı resmigazete.gov.tr'den arayın";

    test("gazete çıkmamış ya da henüz yayımlanmamış olabilir; not bir kez yazılır", async () => {
      expect((await notlar({ tarih: "2026-12-10" })).filter((n) => /yayımlanmamış|öncesi/.test(n))).toEqual([YAYIMLANMAMIS]);
      const karisik = await notlar({ tarih_bas: "2026-12-08", tarih_bit: "2026-12-11" }, (gun) => (gun === "2026-12-09" ? arama([rgKalemi(gun, 1)]) : hata("http_404")));
      expect(karisik.filter((n) => n === YAYIMLANMAMIS)).toHaveLength(1);
    });

    test("mükerrer sorulduysa günün gazetesi için bir şey söylenmez", async () => {
      expect((await notlar({ tarih: "2026-12-10", mukerrer: 3 })).filter((n) => /yayımlanmamış/.test(n))).toEqual(["o gün 3. mükerrer sayı çıkmamış ya da henüz yayımlanmamış olabilir"]);
    });

    test("eski dönemde (yalnız 404) fihristin bu adreste bulunmadığı söylenir; sınır günü 2000-06-27", async () => {
      expect((await notlar({ tarih: "1995-05-15" })).filter((n) => /yayımlanmamış|öncesi/.test(n))).toEqual([ESKI_DONEM]);
      expect((await notlar({ tarih: "2000-06-27" })).filter((n) => /yayımlanmamış|öncesi/.test(n))).toEqual([YAYIMLANMAMIS]);
      expect((await notlar({ tarih_bas: "2000-06-26", tarih_bit: "2000-06-27" })).filter((n) => /yayımlanmamış|öncesi/.test(n))).toEqual([ESKI_DONEM, YAYIMLANMAMIS]);
    });

    test("sayfa açılıp kalemi okunamadıysa yıldan bağımsız bu söylenir, resmî sayfa verilir; dönem için bir şey söylenmez", async () => {
      for (const [tarih, ayrinti] of [["1995-05-15", "fihrist_kalemi_yok"], ["2001-06-01", "fihrist_kalemi_yok"], ["2026-12-10", "fihrist_kalemi_yok:20261210-1.html"]] as const) {
        const n = (await notlar({ tarih }, () => hata("ayristirma_kaymasi", ayrinti))).join("\n");
        const [y, a, g] = tarih.split("-");
        expect(n).toContain(`sayfa açıldı ama kalemleri bu biçimde okunamadı: ${tarih}; resmî sayfaya bakın: https://www.resmigazete.gov.tr/eskiler/${y}/${a}/${y}${a}${g}.htm`);
        expect(n).toContain(`${tarih} (ayristirma_kaymasi/${ayrinti})`); // tanınmayan dosyanın adı burada görünür
        expect(n).not.toMatch(/yayımlanmamış|öncesi/);
      }
      expect((await notlar({ tarih: "2026-12-10", mukerrer: 2 }, () => hata("ayristirma_kaymasi", "fihrist_kalemi_yok"))).join("\n")).toContain("/20261210M2.htm");
    });

    test("başka hatada ve günü bulunan yanıtta not yok", async () => {
      expect((await notlar({ tarih: "2026-12-10" }, () => hata("baglanti_kesildi"))).join("\n")).not.toMatch(/yayımlanmamış|öncesi|sayfa açıldı/);
      expect((await notlar({ tarih: "2026-12-10" }, (gun) => arama([rgKalemi(gun, 1)]))).join("\n")).not.toMatch(/yayımlanmamış|okunamayan/);
    });
  });

  test("okunamayan bağlantı: gün, sayısı, en çok beş dosya adı ve resmî sayfa tek notta; ipucu ihtiyatlı", async () => {
    const d = yeniDuzen();
    const eksik: Record<string, string[]> = { "2026-12-08": ["20261208-2-1.htm"], "2026-12-10": ["a", "b", "c", "d", "e"] };
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => {
      const { gun } = istek.govde as { gun: string };
      return eksik[gun] === undefined ? arama([rgKalemi(gun, 1)]) : { tamam: true, veri: { ogeler: [rgKalemi(gun, 1)], toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"], okunamayan_satir: gun === "2026-12-08" ? 1 : 7, okunamayan_adlar: eksik[gun] } };
    });
    const z = zarfOku(await resmiGazeteAra({ tarih_bas: "2026-12-08", tarih_bit: "2026-12-10" }, d.ctx));
    expect([z.durum, z.toplam, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", 3, ["ayristirma_kaymasi_olasi"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain(
      "listede eksik kalem olabilir, okunamayan bağlantı var: 2026-12-08 (1: 20261208-2-1.htm), 2026-12-10 (7: a, b, c, d …); resmî fihriste bakın: https://www.resmigazete.gov.tr/eskiler/2026/12/20261208.htm",
    );
    d.bekci.yanit("resmi_gazete", "fihrist", { tamam: true, veri: { ogeler: [rgKalemi("2026-12-08", 1, { mukerrer: 1 })], toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"], okunamayan_satir: 1 } });
    const m = zarfOku(await resmiGazeteAra({ tarih: "2026-12-08", mukerrer: 1 }, d.ctx));
    expect(m.sorgu_yorumu.notlar.join("\n")).toContain("okunamayan bağlantı var: 2026-12-08 (1); ");
    expect(m.sorgu_yorumu.notlar.join("\n")).toContain("/eskiler/2026/12/20261208M1.htm");
  });

  test("sayfanın yazdığı ad notta bağlantı kuramaz (gerçek uyarlayıcıdan nota kadar)", async () => {
    const d = yeniDuzen();
    const baglanti = (ad: string): string => `<a href="${ad}">Başlık</a>`;
    const sayfaYaniti = (...adlar: string[]): Yanitlayici => async (istek, kova) => {
      const html = new TextEncoder().encode(`<html><body>${adlar.map(baglanti).join("")}</body></html>`);
      try {
        return await adaptorden(resmiGazeteAdaptoru, () => bayt(html, 200, { "content-type": "text/html" }))(istek, kova);
      } catch (e) {
        return hata((e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti!); // bekçinin yaptığı çeviri
      }
    };
    const KOTU = "20261218-1](http://kotu.example)<b>.htm";
    const TEMIZ = "20261218-1__http_/kotu.example__b_.htm";
    const notu = (z: Zarf, parca: string): string => z.sorgu_yorumu.notlar.find((n) => n.includes(parca))!;
    d.bekci.yanit("resmi_gazete", "fihrist", sayfaYaniti("20261218-7.htm", KOTU));
    expect(notu(zarfOku(await resmiGazeteAra({ tarih: "2026-12-18" }, d.ctx)), "okunamayan bağlantı var")).toBe(`listede eksik kalem olabilir, okunamayan bağlantı var: 2026-12-18 (1: ${TEMIZ}); resmî fihriste bakın: https://www.resmigazete.gov.tr/eskiler/2026/12/20261218.htm`);
    expect(notu(await trKaynaginiOku("tr://rg/2026-12-18/1", d.ctx), "okunamamış olabilir")).toContain(`bağlantı okunamadı (${TEMIZ}); `);
    d.bekci.yanit("resmi_gazete", "fihrist", sayfaYaniti(KOTU));
    const kalemsiz = zarfOku(await resmiGazeteAra({ tarih: "2026-12-18" }, d.ctx)).sorgu_yorumu.notlar.join("\n");
    expect(kalemsiz).toContain(`fihrist_kalemi_yok:${TEMIZ}`);
    expect(kalemsiz).not.toMatch(/\]\(|<b>|http:\/\//);
  });

  test("kalem yok, mükerrer fihristi ve okunamayan bağlantı var: «sonuç yok» denmez, mükerrer sayıları ve adlar söylenir, kalan günler sorulur", async () => {
    const d = yeniDuzen();
    const bos: CagriSonucu = { tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "ayristirma_kaymasi_olasi"], okunamayan_satir: 1, okunamayan_adlar: ["20261208M2-1-1.pdf"] } };
    d.bekci.yanit("resmi_gazete", "fihrist", bos);
    const z = zarfOku(await resmiGazeteAra({ tarih_bas: "2026-12-08", tarih_bit: "2026-12-11" }, d.ctx));
    expect([z.durum, z.sebep, z.toplam, z.uyari]).toEqual(["kaynak_erisilemedi", "ayristirma_kaymasi", null, ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "ayristirma_kaymasi_olasi"]]);
    expect(d.bekci.kaynaga("resmi_gazete")).toHaveLength(10); // 4 gün + 6 mükerrer (Tur 31): sayfa yanıt verdi, art arda hata sayılmaz
    const notlar = z.sorgu_yorumu.notlar.join("\n");
    expect(notlar).toContain("okunamayan bağlantı var: 2026-12-08 (1: 20261208M2-1-1.pdf)");
    expect(notlar).toContain("eksik_gunler: 2026-12-08 (ayristirma_kaymasi/okunamayan_baglanti)");
    expect(notlar).not.toContain("sayfa açıldı ama");

    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => ((istek.govde as { gun: string }).gun === "2026-12-08" ? bos : arama([rgKalemi("2026-12-09", 1)])));
    const karisik = zarfOku(await resmiGazeteAra({ tarih_bas: "2026-12-08", tarih_bit: "2026-12-09" }, d.ctx));
    expect([karisik.durum, karisik.toplam, karisik.uyari]).toEqual(["sonuc_var", 1, expect.arrayContaining(["mukerrer_sayi_var:1", "ayristirma_kaymasi_olasi"])]);
    expect(karisik.kaynaklar_durumu.map((k) => k.durum)).toEqual(["erisilemedi", "tamam"]);
  });

  test("okunamayan mükerrerin uyarısı kalır (caveat); mukerrer yazılınca yalnız o sayı okunur, yalnız tek günle", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => {
      const g = istek.govde as { gun: string; mukerrer?: number };
      if (g.mukerrer !== undefined && d.bekci.cagrilar.length <= 2) return hata("http_404"); // kendiliğinden okuma düşer
      return g.mukerrer === undefined ? arama([rgKalemi(g.gun, 1)], 1, ["mukerrer_sayi_var:2"]) : arama([rgKalemi(g.gun, 1, { mukerrer: g.mukerrer, kimlik: `rg:20261210M${g.mukerrer}-1`, tr_uri: `tr://rg/${g.gun}/M${g.mukerrer}/1` })]);
    });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(z.uyari).toContain("mukerrer_sayi_var:2");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    const m = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10", mukerrer: 2 }, d.ctx));
    expect(d.bekci.kaynaga("resmi_gazete", "fihrist").at(-1)!.govde).toEqual({ gun: "2026-12-10", mukerrer: 2 });
    expect((m.sonuclar[0] as RGKalemi).mukerrer).toBe(2);
    expect(hataMetni(await resmiGazeteAra({ tarih_bas: "2026-12-01", tarih_bit: "2026-12-02", mukerrer: 1 }, d.ctx))).toMatch(/mukerrer/);
  });

  test("geçersiz girdi isError: ikisi birden ya da hiçbiri, biçim, takvim, ters aralık, gelecek, 1920 öncesi", async () => {
    const d = yeniDuzen();
    const gecersizler: unknown[] = [
      {},
      { tarih: "2026-12-10", tarih_bas: "2026-12-01", tarih_bit: "2026-12-02" },
      { tarih_bas: "2026-12-01" },
      { tarih_bit: "2026-12-01" },
      { tarih: "10.12.2026" },
      { tarih: "2026-02-30" },
      { tarih: "2026-13-01" },
      { tarih_bas: "2026-12-05", tarih_bit: "2026-12-01" },
      { tarih: "2026-12-20" }, // yarın (İstanbul)
      { tarih_bas: "2026-12-18", tarih_bit: "2026-12-25" },
      { tarih: "1919-12-31" },
      { tarih: "2026-12-10", mukerrer: 0 },
      { tarih: "2026-12-10", bilinmeyen: 1 },
    ];
    for (const girdi of gecersizler) expect(hataMetni(await resmiGazeteAra(girdi, d.ctx)), JSON.stringify(girdi)).toMatch(/^Geçersiz girdi: /);
    expect(d.bekci.cagrilar).toEqual([]);
    // bugün (İstanbul) geçerlidir
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi(BUGUN, 1)]));
    expect(zarfOku(await resmiGazeteAra({ tarih: BUGUN }, d.ctx)).durum).toBe("sonuc_var");
  });
});

// Tur 31: yıl sonu rakamları çoğunlukla mükerrer sayılarda yayımlanır; `mukerrer` yazılmadıysa fihristin andığı sayılar aynı çağrıda okunur.
describe("resmi_gazete_ara: mükerrer sayılar kendiliğinden okunur", () => {
  type Govde = { gun: string; mukerrer?: number };
  const mk = (gun: string, n: number, sira = 1): RGKalemi => rgKalemi(gun, sira, { mukerrer: n, kimlik: `rg:${gun.replaceAll("-", "")}M${n}-${sira}`, tr_uri: `tr://rg/${gun}/M${n}/${sira}` });
  const sayilar = (...n: number[]): string[] => n.map((i) => `mukerrer_sayi_var:${i}`);
  /** `gunler`: günün andığı mükerrer sayıları; `bozuk`: `<gün>M<n>` → o mükerrerin yanıtı. */
  const duzen = (gunlerin: Record<string, number[]>, bozuk: Record<string, CagriSonucu> = {}) => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => {
      const { gun, mukerrer } = istek.govde as Govde;
      if (mukerrer !== undefined) return bozuk[`${gun}M${mukerrer}`] ?? arama([mk(gun, mukerrer)]);
      return arama([rgKalemi(gun, 1)], 1, sayilar(...(gunlerin[gun] ?? [])));
    });
    return d;
  };
  const istekler = (d: ReturnType<typeof yeniDuzen>): string[] => d.bekci.kaynaga("resmi_gazete", "fihrist").map((i) => {
    const { gun, mukerrer } = i.govde as Govde;
    return `${gun.slice(-2)}${mukerrer === undefined ? "" : `M${mukerrer}`}`;
  });
  const okunanlar = (z: Zarf): string[] => z.sonuclar.map((s) => `${(s as RGKalemi).tarih.slice(-2)}${(s as RGKalemi).mukerrer === null ? "" : `M${(s as RGKalemi).mukerrer}`}`);

  test("tek gün: andığı sayılar okunur, kalemleri sonuca girer, uyarı düşer", async () => {
    const d = duzen({ "2026-12-10": [1, 2] });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(istekler(d)).toEqual(["10", "10M1", "10M2"]);
    expect(okunanlar(z)).toEqual(["10", "10M1", "10M2"]);
    expect([z.durum, z.toplam, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", 3, [], "auto_proceed"]);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "resmi_gazete", durum: "tamam", sebep: null, toplam: 3 }]);
    expect(z.sorgu_yorumu.notlar).toContain("mukerrer_okundu: 2026-12-10 M1, M2");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("okunmayan_mukerrer");
  });

  test("«yalnız mükerrer» günü eksik sayılmaz: mükerrerleri okunur", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => {
      const { gun, mukerrer } = istek.govde as Govde;
      return mukerrer === undefined ? hata("ayristirma", "yalniz_mukerrer_fihristi:1,2") : arama([mk(gun, mukerrer)]);
    });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(okunanlar(z)).toEqual(["10M1", "10M2"]);
    expect([z.durum, z.sebep, z.uyari]).toEqual(["sonuc_var", null, []]);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "resmi_gazete", durum: "tamam", sebep: null, toplam: 2 }]);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/eksik_gunler|yalniz_mukerrer/);
  });

  test("tek günde en çok 5 ek okuma; kalanlar notta ve uyarıda", async () => {
    const d = duzen({ "2026-12-10": [1, 2, 3, 4, 5, 6, 7] });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(istekler(d)).toEqual(["10", "10M1", "10M2", "10M3", "10M4", "10M5"]);
    expect(z.uyari).toEqual(sayilar(6, 7));
    expect(z.sorgu_yorumu.notlar).toContain("okunmayan_mukerrer: 2026-12-10 M6 (cagri_siniri), 2026-12-10 M7 (cagri_siniri); tarih ve mukerrer=<n> ile tek tek sorun");
  });

  test("aralık: önce bütün günler, sonra yeni günden eskiye en çok 6 ek okuma", async () => {
    const d = duzen({ "2026-12-08": [1, 2, 3], "2026-12-09": [1, 2], "2026-12-10": [1, 2, 3] });
    const z = zarfOku(await resmiGazeteAra({ tarih_bas: "2026-12-08", tarih_bit: "2026-12-10" }, d.ctx));
    expect(istekler(d)).toEqual(["08", "09", "10", "10M1", "10M2", "10M3", "09M1", "09M2", "08M1"]);
    expect(okunanlar(z)).toEqual(["08", "08M1", "09", "09M1", "09M2", "10", "10M1", "10M2", "10M3"]);
    expect(z.uyari).toEqual(sayilar(2, 3));
    expect(z.sorgu_yorumu.notlar).toContain("okunmayan_mukerrer: 2026-12-08 M2 (cagri_siniri), 2026-12-08 M3 (cagri_siniri); tarih ve mukerrer=<n> ile tek tek sorun");
    expect(d.bekci.enFazlaEszamanli.get("cumhurbaskanligi")).toBe(1);
  });

  test("okunamayan mükerrer günü ve sayısıyla yazılır; uyarı yalnız onun için kalır", async () => {
    const d = duzen({ "2026-12-10": [1, 2, 3] }, { "2026-12-10M2": hata("http_503") });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(okunanlar(z)).toEqual(["10", "10M1", "10M3"]);
    expect(z.uyari).toEqual(sayilar(2));
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar).toContain("okunmayan_mukerrer: 2026-12-10 M2 (http_503); tarih ve mukerrer=<n> ile tek tek sorun");
  });

  test("art arda iki kaynak hatasında kalan mükerrerler sorulmaz", async () => {
    const d = duzen({ "2026-12-10": [1, 2, 3, 4] }, { "2026-12-10M1": hata("http_503"), "2026-12-10M2": hata("http_503") });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(istekler(d)).toEqual(["10", "10M1", "10M2"]);
    expect(z.uyari).toEqual(sayilar(1, 2, 3, 4));
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("2026-12-10 M3 (http_503/sorulmadi), 2026-12-10 M4 (http_503/sorulmadi)");
  });

  test("günler art arda hata verip durduysa mükerrer de sorulmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => ((istek.govde as Govde).gun === "2026-12-08" ? arama([rgKalemi("2026-12-08", 1)], 1, sayilar(1)) : hata("http_503")));
    const z = zarfOku(await resmiGazeteAra({ tarih_bas: "2026-12-08", tarih_bit: "2026-12-11" }, d.ctx));
    expect(istekler(d)).toEqual(["08", "09", "10"]);
    expect(z.uyari).toContain("mukerrer_sayi_var:1");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("2026-12-08 M1 (http_503/sorulmadi)");
  });

  test("50 sn bütçe dolunca okunamayan mükerrer sayılır", async () => {
    const d = duzen({ "2026-12-10": [1, 2, 3, 4, 5] });
    d.bekci.kovaSuresi["cumhurbaskanligi"] = 20_000;
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("mukerrer_sayi_var:5");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("2026-12-10 M5 (zaman_asimi/");
  });

  test("«yalnız mükerrer» gününde hiçbiri okunamazsa gün eksik kalır ve uyarı taşır", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => ((istek.govde as Govde).mukerrer === undefined ? hata("ayristirma", "yalniz_mukerrer_fihristi:1") : hata("http_503")));
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "ayristirma", sayilar(1)]);
    const notlar = z.sorgu_yorumu.notlar.join("\n");
    expect(notlar).toContain("eksik_gunler: 2026-12-10 (ayristirma/yalniz_mukerrer_fihristi:1)");
    expect(notlar).toContain("okunmayan_mukerrer: 2026-12-10 M1 (http_503)");
  });

  // Adaptör ana sayfadaki mükerrer kalem bağlantısını da kalem sayar: aynı kalem iki sayfadan gelir.
  test("ana sayfanın da listelediği mükerrer kalemi bir kez döner; sıra ana sayı, M1, M2", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (istek) => {
      const { gun, mukerrer } = istek.govde as Govde;
      if (mukerrer === undefined) return arama([rgKalemi(gun, 1), mk(gun, 1), mk(gun, 2)], 3, sayilar(1, 2));
      return mukerrer === 1 ? arama([mk(gun, 1), mk(gun, 1, 2)]) : arama([mk(gun, 2)]);
    });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(z.sonuclar.map((s) => (s as RGKalemi).tr_uri)).toEqual(["tr://rg/2026-12-10/1", "tr://rg/2026-12-10/M1/1", "tr://rg/2026-12-10/M1/2", "tr://rg/2026-12-10/M2/1"]);
    expect([z.toplam, z.kaynaklar_durumu[0]!.toplam]).toEqual([4, 4]);
  });

  test("ana sayfası «yalnız mükerrer» diyen ya da okunamayan günde ana sayının okunamadığı yazılır", async () => {
    const NOT = "ana_sayi_okunamadi: 2026-12-10 (ana sayı yok ya da okunamadı; kalemler yalnız mükerrer sayılardan)";
    const gunSayfalari: CagriSonucu[] = [
      hata("ayristirma", "yalniz_mukerrer_fihristi:1"),
      { tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [...sayilar(1), "ayristirma_kaymasi_olasi"], okunamayan_satir: 1 } },
    ];
    for (const gunSayfasi of gunSayfalari) {
      const d = yeniDuzen();
      d.bekci.yanit("resmi_gazete", "fihrist", (istek) => {
        const { gun, mukerrer } = istek.govde as Govde;
        return mukerrer === undefined ? gunSayfasi : arama([mk(gun, mukerrer)]);
      });
      const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
      expect(z.sorgu_yorumu.notlar).toContain(NOT);
      expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("eksik_gunler");
    }
    const saglam = duzen({ "2026-12-10": [1] });
    expect(zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, saglam.ctx)).sorgu_yorumu.notlar.join("\n")).not.toContain("ana_sayi_okunamadi");
  });

  test("mükerrer fihristindeki okunamayan bağlantı kendi adresiyle yazılır", async () => {
    const d = duzen({ "2026-12-10": [2] }, { "2026-12-10M2": { tamam: true, veri: { ogeler: [mk("2026-12-10", 2)], toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"], okunamayan_satir: 1, okunamayan_adlar: ["a.htm"] } } });
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(z.uyari).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(z.sorgu_yorumu.notlar).toContain("listede eksik kalem olabilir, okunamayan bağlantı var: 2026-12-10 (1: a.htm); resmî fihriste bakın: https://www.resmigazete.gov.tr/eskiler/2026/12/20261210M2.htm");
  });
});

// ===========================================================================================================================
// v1 takma adları
// ===========================================================================================================================

describe("v1 takma adları", () => {
  test("test_ictihat_ara_yerel_ilk_dereceye_esler", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1", { tur: "YERELHUKUK", mahkeme: "İstanbul 23. Asliye Ticaret Mahkemesi", daire: null, esas_no: "2024/100", karar_no: "2025/200", tr_uri: "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-100/2025-200", ilk_derece_kaynagi: "dogrudan_metin" })]));
    const z = zarfOku(await ictihatAra({ mahkeme: "yerel", metin: "kira" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.kapsam_notu).toBe("secki");
    // doğrudan karar_ara({mahkeme_duzeyi: ["ilk_derece"]}) ile aynı plan
    const plan = yonlendir({ metin: "kira", mahkeme_duzeyi: ["ilk_derece"] }, d.ctx.manifestler);
    expect(cagriKumesi(d)).toEqual(planKumesi(plan));
    expect(d.bekci.kaynaga("bedesten", "ara")[0]!.govde).toMatchObject({ turler: ["YERELHUKUK"] });
    // sorgu: takma adın girdisi olduğu gibi; eşleme notu
    expect(z.sorgu).toEqual({ mahkeme: "yerel", metin: "kira" });
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("ilk_derece");
  });

  test("test_ictihat_ara_uyusmazlik_kaynak_aktif_degil", async () => {
    const d = yeniDuzen();
    const z = zarfOku(await ictihatAra({ mahkeme: "uyusmazlik", metin: "görev uyuşmazlığı" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("kaynak_aktif_degil");
    expect(z.sonuclar).toEqual([]);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "uyusmazlik", durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }]);
    expect(z.sorgu).toEqual({ mahkeme: "uyusmazlik", metin: "görev uyuşmazlığı" });
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("test_aym_ara_anayasa_duzeyine_esler", async () => {
    const d = yeniDuzen();
    const metin = '"ifade özgürlüğü"'; // tırnaklı: parça başına tek istek
    const z = zarfOku(await aymAra({ metin }, d.ctx));
    const plan = yonlendir({ metin, mahkeme_duzeyi: ["anayasa"] }, d.ctx.manifestler);
    expect(cagriKumesi(d)).toEqual(planKumesi(plan));
    expect(new Set(d.bekci.cagrilar.map((c) => c.istek.kaynak))).toEqual(new Set(["aym"]));
    expect(z.sorgu).toEqual({ metin });
  });

  test("test_ictihat_getir_karar_getire_esler", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))));
    const girdi = { kimlik: "yargitay:U1", depth: "full", max_tokens: 800 };
    const dogrudan = zarfOku(await kararGetirAraci(girdi, d.ctx));
    const takma = zarfOku(await ictihatGetir(girdi, d.ctx));
    const aym = zarfOku(await aymGetir(girdi, d.ctx));
    expect({ ...takma, olcum_zamani: "" }).toEqual({ ...dogrudan, olcum_zamani: "" });
    expect({ ...aym, olcum_zamani: "" }).toEqual({ ...dogrudan, olcum_zamani: "" });
    // girdi doğrulaması aynı: ictihat_getir de kanun adresini reddeder
    expect(hataMetni(await ictihatGetir({ tr_uri: "tr://kanun/6698" }, d.ctx))).toContain("mevzuat_getir");
    expect(hataMetni(await aymGetir({}, d.ctx))).toMatch(/^Geçersiz girdi: /);
  });

  test("yargitay → yüksek yargı + hukuk,ceza; danistay → yüksek yargı + idare", async () => {
    const d = yeniDuzen();
    zarfOku(await ictihatAra({ mahkeme: "yargitay", metin: "kira" }, d.ctx));
    const yargitayPlan = yonlendir({ metin: "kira", mahkeme_duzeyi: ["yuksek_yargi"], alan: ["hukuk", "ceza"] }, d.ctx.manifestler);
    expect(cagriKumesi(d)).toEqual(planKumesi(yargitayPlan));

    const d2 = yeniDuzen();
    zarfOku(await ictihatAra({ mahkeme: "danistay", metin: "kira" }, d2.ctx));
    const danistayPlan = yonlendir({ metin: "kira", mahkeme_duzeyi: ["yuksek_yargi"], alan: ["idare"] }, d2.ctx.manifestler);
    expect(cagriKumesi(d2)).toEqual(planKumesi(danistayPlan));
    expect(d2.bekci.kaynaga("bedesten", "ara")[0]!.govde).toMatchObject({ turler: ["DANISTAYKARAR"] });
    expect(d2.bekci.kaynaga("yargitay")).toEqual([]);
  });

  // Kök neden (Task 15 flake'i): çok parçalı planda her parça `tekCagri` içinde önce `crypto.subtle.digest` (çağrı anahtarı) bekler; özet işletim sistemi
  // iş parçacığı havuzunda biter ve bitiş sırası belirsizdir, yani bekçiye VARIŞ sırası plan sırası olmayabilir (aynı ya da farklı kova fark etmez).
  // Üstteki üç test bu yüzden kümeleri karşılaştırır (`cagriKumesi`/`planKumesi`). Bu test varış sırasını ters çevirmeye ZORLAYARAK (ilk parçanın özeti en geç
  // biter) karşılaştırmanın sıra bağımsızlığını belirli kılar: sıra duyarlı bir karşılaştırma buraya düşer, olasılıksız (yük altında ara sıra) değil her seferinde.
  test("eşzamanlı parçaların bekçiye varış sırası plan sırasının tersi olsa da çağrı kümesi plana eşittir", async () => {
    type Girdi = Parameters<typeof yonlendir>[0];
    const senaryolar: { ad: string; cagir: (ctx: FederasyonBaglami) => Promise<CallToolResult>; plan: Girdi; kaynaklarPlanSirasi: string[] }[] = [
      { ad: "yerel", cagir: (c) => ictihatAra({ mahkeme: "yerel", metin: "kira" }, c), plan: { metin: "kira", mahkeme_duzeyi: ["ilk_derece"] }, kaynaklarPlanSirasi: ["bedesten", "yargitay"] },
      { ad: "aym", cagir: (c) => aymAra({ metin: '"ifade özgürlüğü"' }, c), plan: { metin: '"ifade özgürlüğü"', mahkeme_duzeyi: ["anayasa"] }, kaynaklarPlanSirasi: ["aym", "aym"] },
      { ad: "yargitay", cagir: (c) => ictihatAra({ mahkeme: "yargitay", metin: "kira" }, c), plan: { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi"], alan: ["hukuk", "ceza"] }, kaynaklarPlanSirasi: ["bedesten", "yargitay"] },
    ];
    for (const s of senaryolar) {
      const d = yeniDuzen();
      const gercekOzet = crypto.subtle.digest.bind(crypto.subtle);
      let n = 0;
      const plan = yonlendir(s.plan, d.ctx.manifestler);
      // n. özet (plan sırasındaki n. parça) kendinden sonraki parçaların hepsi bekçiye varana dek tutulur: son parça ilk, ilk parça en son varır.
      const ozetSpy = vi.spyOn(crypto.subtle, "digest").mockImplementation((async (...a: Parameters<typeof gercekOzet>) => {
        const sira = n++;
        while (d.bekci.cagrilar.length < plan.length - 1 - sira) await new Promise<void>((coz) => setTimeout(coz, 1));
        return gercekOzet(...a);
      }) as never);
      zarfOku(await s.cagir(d.ctx));
      ozetSpy.mockRestore();

      expect(plan.map((p) => p.kaynak), s.ad).toEqual(s.kaynaklarPlanSirasi);
      const varis = d.bekci.cagrilar.map((c) => kararli([c.istek.kaynak, c.istek.islem, c.istek.govde]));
      const planSirasi = plan.map((p) => kararli([p.kaynak, p.islem, p.parametreler]));
      expect(varis, `${s.ad}: varış sırası ters çevrilemedi, test hiçbir şey kanıtlamaz`).toEqual([...planSirasi].reverse());
      expect(varis, `${s.ad}: sıra duyarlı karşılaştırma bu sırada kırılır`).not.toEqual(planSirasi);
      expect(cagriKumesi(d), s.ad).toEqual(planKumesi(plan));
    }
  });

  test("istinaf → istinaf; kyb → yalnız Bedesten KYB; emsal → Bedesten'in bütün türleri", async () => {
    const d = yeniDuzen();
    zarfOku(await ictihatAra({ mahkeme: "istinaf", metin: "kira" }, d.ctx));
    expect(d.bekci.kaynaga("bedesten", "ara")[0]!.govde).toMatchObject({ turler: ["ISTINAFHUKUK"] });

    const d2 = yeniDuzen();
    zarfOku(await ictihatAra({ mahkeme: "kyb", metin: "kira" }, d2.ctx));
    expect(d2.bekci.cagrilar.map((c) => [c.istek.kaynak, (c.istek.govde as { turler: string[] }).turler])).toEqual([["bedesten", ["KYB"]]]);

    const d3 = yeniDuzen();
    zarfOku(await ictihatAra({ mahkeme: "emsal", metin: "kira" }, d3.ctx));
    expect(d3.bekci.cagrilar).toHaveLength(1);
    expect((d3.bekci.cagrilar[0]!.istek.govde as { turler: string[] }).turler.slice().sort()).toEqual(["DANISTAYKARAR", "ISTINAFHUKUK", "KYB", "YERELHUKUK", "YARGITAYKARARI"].sort());
  });

  test("ictihat_ara diğer girdiler (esas_no, daire, tarih, sayfa, boyut) karar_ara'ya geçer", async () => {
    const d = yeniDuzen();
    zarfOku(await ictihatAra({ mahkeme: "yargitay", esas_no: "2024/512", daire: "9. Hukuk Dairesi", tarih_bas: "2020-01-01", tarih_bit: "2021-01-01", sayfa: 2, boyut: 5 }, d.ctx));
    expect(d.bekci.kaynaga("yargitay", "ara")[0]!.govde).toMatchObject({ esas_yil: 2024, esas_sira: 512, daire_adlari: ["9. Hukuk Dairesi"], tarih_min: "2020-01-01", tarih_max: "2021-01-01", sayfa: 1, boyut: 5 });
  });

  test("kyb/emsal manifestte yoksa kaynak_aktif_degil zarfı", async () => {
    const d = yeniDuzen({ manifestler: manifestler((m) => void (m.kaynaklar["bedesten"]!.kapsam = [])) });
    for (const mahkeme of ["kyb", "emsal"]) {
      const z = zarfOku(await ictihatAra({ mahkeme, metin: "kira" }, d.ctx));
      expect(z.durum).toBe("kaynak_erisilemedi");
      expect(z.sebep).toBe("kaynak_aktif_degil");
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("aym_ara tarih verilince AYM'nin tarih süzgeci olmadığı filtre_yok_sayildi ile bildirilir", async () => {
    const d = yeniDuzen();
    const z = zarfOku(await aymAra({ esas_no: "2019/12", tarih_bas: "2020-01-01", tarih_bit: "2020-12-31" }, d.ctx));
    expect(z.uyari).toContain("filtre_yok_sayildi");
  });

  test("geçersiz girdi isError: bilinmeyen mahkeme, metin/esas_no yok, aym_ara'da fazla alan", async () => {
    const d = yeniDuzen();
    const gecersizler: [typeof ictihatAra, unknown][] = [
      [ictihatAra, {}],
      [ictihatAra, { mahkeme: "sayistay", metin: "x" }],
      [ictihatAra, { mahkeme: "yerel" }],
      [ictihatAra, { mahkeme: "yerel", metin: "kira", tarih_bas: "2024-01-01" }],
      [ictihatAra, { mahkeme: "uyusmazlik" }],
      [ictihatAra, { mahkeme: "yerel", metin: "kira", bilinmeyen: 1 }],
      [aymAra, {}],
      [aymAra, { metin: "x", daire: "Birinci Bölüm" }],
      [aymAra, { metin: "x", karar_no: "2020/1" }],
    ];
    for (const [islev, girdi] of gecersizler) expect(hataMetni(await islev(girdi, d.ctx)), JSON.stringify(girdi)).toMatch(/^Geçersiz girdi: /);
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

// ===========================================================================================================================
// tr:// kaynak şablonu
// ===========================================================================================================================

describe("tr://{+yol} kaynak şablonu", () => {
  test("test_resource_tr_rg_kalem_getirir", async () => {
    const d = yeniDuzen();
    const kalem2 = rgKalemi("2026-12-19", 2);
    d.bekci
      .yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 1), kalem2]))
      .yanit("resmi_gazete", "kalem_getir", belgeYaniti(await belgeUret("T.C. RESMÎ GAZETE — sentetik kalem metni.\n\nKARAR: sentetik karar.")));
    const z = await trKaynaginiOku("tr://rg/2026-12-19/2", d.ctx);
    expect(Zarf.safeParse(z).success).toBe(true);
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler).toHaveLength(1);
    expect(z.belgeler[0]!.metin).toContain("sentetik kalem metni"); // depth=full
    expect(z.belgeler[0]!.kunye).toMatchObject({ tip: "rg", kimlik: "rg:20261219-2", sira: 2 });
    // önce o günün fihristi, sonra sira ile kalem_getir
    expect(d.bekci.sira).toEqual(["resmi_gazete/fihrist", "resmi_gazete/kalem_getir"]);
    expect(d.bekci.kaynaga("resmi_gazete", "fihrist")[0]!.govde).toEqual({ gun: "2026-12-19" });
    expect(d.bekci.kaynaga("resmi_gazete", "kalem_getir")[0]!.govde).toEqual({ url: kalem2.url });
    expect(z.sorgu).toEqual({ tr_uri: "tr://rg/2026-12-19/2", depth: "full", max_tokens: 8000 });
    await d.arkaPlanBitti();
    expect(d.r2.yazilanlar.size).toBe(1);
  });

  test("gövdesi resim olan PDF kalemi (Karar 12142): satırlar kısmi diye döner, not resmî bağlantıya yönlendirir; arşive kısmi gider", async () => {
    const d = yeniDuzen();
    const iletiler = kuyrukTut(d);
    const url = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219-2.pdf";
    d.bekci
      .yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 2, { url, resmi_link: url, bicim: "pdf" })]))
      .yanit("resmi_gazete", "kalem_getir", belgeYaniti(await govdesizBelge("CUMHURBAŞKANI KARARI\nKarar Sayısı: 99999")));
    const z = await trKaynaginiOku("tr://rg/2026-12-19/2", d.ctx);
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", [GOVDE_RESIM_UYARISI], "proceed_with_caveat"]);
    expect(z.belgeler[0]).toMatchObject({ metin: "CUMHURBAŞKANI KARARI\nKarar Sayısı: 99999", kunye: { tip: "rg", tamlik: "kismi", resmi_link: url } });
    expect(z.sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);
    expect(GOVDE_RESIM_NOTU).toContain("resmi_link");
    await d.arkaPlanBitti();
    expect(iletiler).toMatchObject([{ kimlik: "rg:20261219-2", tamlik: "kismi" }]);
    expect(iletiler[0]).not.toHaveProperty("kunye.tamlik"); // künye olduğu gibi: tamlık iletinin kendi alanındadır
  });

  test("metni tam okunan kısa kalemde uyarı, not ve tamlik alanı yoktur; arşive tam gider", async () => {
    const d = yeniDuzen();
    const iletiler = kuyrukTut(d);
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 2)])).yanit("resmi_gazete", "kalem_getir", belgeYaniti(await belgeUret("Kısa kalem.")));
    const z = await trKaynaginiOku("tr://rg/2026-12-19/2", d.ctx);
    expect([z.uyari, z.agent_action_hint, z.sorgu_yorumu.notlar]).toEqual([[], "auto_proceed", []]);
    expect(z.belgeler[0]!.kunye).not.toHaveProperty("tamlik");
    await d.arkaPlanBitti();
    expect(iletiler).toMatchObject([{ tamlik: "tam" }]);
  });

  test("mükerrer adres: fihrist mukerrer ile istenir, kalem mukerrer+sira ile bulunur", async () => {
    const d = yeniDuzen();
    const kalem = rgKalemi("2026-12-19", 3, { mukerrer: 1, kimlik: "rg:20261219M1-3", tr_uri: "tr://rg/2026-12-19/M1/3" });
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 3), kalem])).yanit("resmi_gazete", "kalem_getir", belgeYaniti(await belgeUret("Mükerrer kalem metni.")));
    const z = await trKaynaginiOku("tr://rg/2026-12-19/M1/3", d.ctx);
    expect(d.bekci.kaynaga("resmi_gazete", "fihrist")[0]!.govde).toEqual({ gun: "2026-12-19", mukerrer: 1 });
    expect(d.bekci.kaynaga("resmi_gazete", "kalem_getir")[0]!.govde).toEqual({ url: kalem.url });
    expect(z.belgeler[0]!.kunye).toMatchObject({ mukerrer: 1, sira: 3 });
  });

  test("fihristte sıra yoksa sonuc_yok (kalem_getir çağrılmaz); fihrist hatası zarfa geçer", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 1)]));
    const z = await trKaynaginiOku("tr://rg/2026-12-19/9", d.ctx);
    expect(z.durum).toBe("sonuc_yok");
    expect(d.bekci.kaynaga("resmi_gazete", "kalem_getir")).toEqual([]);
    d.bekci.yanit("resmi_gazete", "fihrist", hata("baglanti_kesildi"));
    const h = await trKaynaginiOku("tr://rg/2026-12-19/1", d.ctx);
    expect(h.durum).toBe("kaynak_erisilemedi");
    expect(h.sebep).toBe("baglanti_kesildi");
  });

  test("kanun adresi mevzuat_getir'e gider (depth=full, max_tokens=8000)", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    const z = await trKaynaginiOku("tr://kanun/6698/m5", d.ctx);
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toBe("MADDE 5- (1) Beşinci madde.");
    expect(z.sorgu).toMatchObject({ tr_uri: "tr://kanun/6698/m5", depth: "full", max_tokens: 8000 });
  });

  test("karar adresleri kararGetir zincirine gider; içerik depth=full", async () => {
    const d = yeniDuzen();
    d.bekci
      .yanit("yargitay", "ara", arama([yargitayKunye("U1")]))
      .yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))));
    const z = await trKaynaginiOku("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880", d.ctx);
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(8000);
    expect(z.belgeler[0]!.metin.startsWith("T.C. YARGITAY")).toBe(true);
  });

  test("8000 token'dan uzun belge kesilir ve devam_imleci taşır", async () => {
    const d = yeniDuzen();
    const cokUzun = Array.from({ length: 800 }, (_, i) => `${i + 1}. paragraf ${"sentetik metin ".repeat(12)}`).join("\n\n");
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret(cokUzun, yargitayKunye("U1"))));
    d.bekci.yanit("yargitay", "ara", arama([yargitayKunye("U1")]));
    const z = await trKaynaginiOku("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880", d.ctx);
    expect(z.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(8000);
    expect(z.belgeler[0]!.devam_imleci).not.toBeNull();
  });

  test("Aşama 2 türleri (kurul) kaynak_erisilemedi(kaynak_aktif_degil) zarfı döner", async () => {
    const d = yeniDuzen();
    for (const uri of ["tr://kurul/kvkk/2024-1", "tr://kurul/rekabet-kurulu/24-12-10"]) {
      const z = await trKaynaginiOku(uri, d.ctx);
      expect(Zarf.safeParse(z).success, uri).toBe(true);
      expect(z.durum, uri).toBe("kaynak_erisilemedi");
      expect(z.sebep, uri).toBe("kaynak_aktif_degil");
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("ayrıştırılamayan adres KaynakHatasi (Türkçe, değer yansıtılmaz)", async () => {
    const d = yeniDuzen();
    for (const uri of ["tr://", "tr://bilinmeyen/x", "tr://kanun/ALTI", "http://kanun/6698", "tr://rg/2026-13-40/1", "tr://kanun/6698/"]) {
      await expect(trKaynaginiOku(uri, d.ctx), uri).rejects.toBeInstanceOf(KaynakHatasi);
      await trKaynaginiOku(uri, d.ctx).catch((e: Error) => {
        expect(e.message).toMatch(/tr:\/\//);
        expect(e.message).not.toContain("ALTI");
      });
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

// ===========================================================================================================================
// kanıtsız sonuc_yok yasağı (Task 15 inceleme I1) ve RG kalem metni kesilmesi (I2)
// ===========================================================================================================================

describe("kanıtsız sonuc_yok yasağı: mevzuat_getir", () => {
  const GOV_BASKA = govMevzuat("9", "1234", "BAŞKA BİR KANUN");

  test("madde ağaçta yok, mevzuat.gov.tr başlık aramasında kayıt yok: kaynak_erisilemedi(indeks_yok) + eslesme_belirsiz (sonuc_yok değil)", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "ara", arama([GOV_BASKA]));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.belgeler).toEqual([]);
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")).toEqual([]);
    expect(z.kaynaklar_durumu[z.kaynaklar_durumu.length - 1]).toEqual({ kaynak: "mevzuat_gov", durum: "erisilemedi", sebep: "indeks_yok", toplam: null });
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("mevzuat.gov.tr başlık araması sayfası kesik (toplam > satır) ve kayıt o sayfada yok: indeks_yok", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "ara", arama([GOV_BASKA], 25));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/sayfa/);
  });

  test("Bedesten ağacı boş döndü: yokluk kanıtı sayılmaz (mevzuat.gov.tr metni taransa bile); sebep son hatalı adımındır (mevzuat_metni)", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("bedesten", "madde_agaci", arama([])).yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")).toHaveLength(1); // metin tarandı
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("http_404");
    expect(z.uyari).toContain("eslesme_belirsiz");
  });

  test("kanıt tam (ağaç tamam + düğüm yok + mevzuat.gov.tr metni tarandı + engel/bozuk yok): sonuc_yok ve eslesme_belirsiz kalır", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.kaynaklar_durumu.map((k) => `${k.kaynak}:${k.sebep ?? k.durum}`)).toEqual(["bedesten:tamam", "bedesten:http_404", "bedesten:tamam", "mevzuat_gov:tamam", "mevzuat_gov:tamam"]); // mevzuat_metni: yedeğe gidiş nedeni
  });

  test.each([
    ["mevzuat.gov.tr kanaryası bozuk", (d: Duzen) => bozdur(d, "cumhurbaskanligi", "mevzuat_gov")],
    ["Bedesten kanaryası bozuk", (d: Duzen) => bozdur(d, "bedesten", "bedesten")],
  ])("%s: kanıt sayılmaz, sonuc_yok olmaz", async (_ad, kur) => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN_METNI)));
    kur(d);
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(z.uyari).toContain("eslesme_belirsiz");
  });

  test("mevzuat.gov.tr başlık araması boş ve kovada yakın engel var: hiz_siniri (indeks_yok değil)", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "ara", arama([]));
    engelle(d, "cumhurbaskanligi");
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("hiz_siniri");
  });

  test.each([
    ["toplam > 0 ama öğe yok", "ayristirma", () => arama([], 3), null],
    ["sonuç tavanı kesildi", "http_400", () => arama([], 0, ["sonuc_tavani_kesildi"]), null],
    ["boş ve yakın engel", "hiz_siniri", () => arama([]), (d: Duzen) => engelle(d, "bedesten")],
    ["boş ve kanarya bozuk", "ayristirma_kaymasi", () => arama([]), (d: Duzen) => bozdur(d, "bedesten", "bedesten")],
    ["sayfa kesik (toplam 40) ve Kanun kaydı yok", "indeks_yok", () => arama([bedestenMevzuat("Y1", "6698", "Yönetmelik", { tur: "Yönetmelik", tr_uri: null })], 40), null],
    ["öğe var ama Kanun kaydı yok ve kanarya bozuk", "indeks_yok", () => arama([bedestenMevzuat("Y1", "6698", "Yönetmelik", { tur: "Yönetmelik", tr_uri: null })]), (d: Duzen) => bozdur(d, "bedesten", "bedesten")],
  ] as const)("Bedesten künye araması: %s → kaynak_erisilemedi(%s), sonuc_yok değil", async (_ad, sebep, yanit, kur) => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", yanit());
    kur?.(d);
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe(sebep);
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect(z.kaynaklar_durumu[0]).toMatchObject({ kaynak: "bedesten", durum: "erisilemedi", sebep });
    if (sebep === "indeks_yok") expect(z.uyari).toContain("eslesme_belirsiz"); // yokluk söylenemez: belirsizlik açıkça işaretlenir
  });

  test("Bedesten öğe verdi, Kanun yok, kanarya bozuk: kanarya_bozuk notu ve ayristirma_kaymasi_olasi uyarısı", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("Y1", "6698", "Yönetmelik", { tur: "Yönetmelik", tr_uri: null })]));
    bozdur(d, "bedesten", "bedesten");
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("kanarya_bozuk");
  });
});

describe("kanıtsız sonuc_yok yasağı: tr://rg kalem okuması", () => {
  const URI = "tr://rg/2026-12-19/2";

  test("fihrist 0 öğe ve yakın engel: hiz_siniri; kalem_getir çağrılmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([]));
    engelle(d, "cumhurbaskanligi");
    const z = await trKaynaginiOku(URI, d.ctx);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("hiz_siniri");
    expect(d.bekci.kaynaga("resmi_gazete", "kalem_getir")).toEqual([]);
  });

  test("fihrist 0 öğe ve sonuç tavanı kesildi: http_400/sonuc_tavani_kesildi", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([], 0, ["sonuc_tavani_kesildi"]));
    const z = await trKaynaginiOku(URI, d.ctx);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("http_400");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("sonuc_tavani_kesildi");
  });

  test("fihrist 0 öğe ve kanarya bozuk: ayristirma_kaymasi", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([]));
    bozdur(d, "cumhurbaskanligi", "resmi_gazete");
    const z = await trKaynaginiOku(URI, d.ctx);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("ayristirma_kaymasi");
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
  });

  test("fihrist yalniz_mukerrer_fihristi hatası: kaynak_erisilemedi(ayristirma), ayrıntı notta", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", hata("ayristirma", "yalniz_mukerrer_fihristi:1"));
    const z = await trKaynaginiOku(URI, d.ctx);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("ayristirma");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("yalniz_mukerrer_fihristi:1");
  });

  test.each([
    ["sonuç tavanı kesildi", () => arama([rgKalemi(BUGUN, 1)], 1, ["sonuc_tavani_kesildi"]), null],
    ["toplam öğe sayısından büyük", () => arama([rgKalemi(BUGUN, 1)], 5), null],
    ["kanarya bozuk", () => arama([rgKalemi(BUGUN, 1)]), (d: Duzen) => bozdur(d, "cumhurbaskanligi", "resmi_gazete")],
  ] as const)("fihrist eksik olabilir (%s) ve sıra yok: sonuc_yok DEĞİL, indeks_yok + eslesme_belirsiz", async (_ad, yanit, kur) => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", yanit());
    kur?.(d);
    const z = await trKaynaginiOku(URI, d.ctx);
    expect(Zarf.safeParse(z).success).toBe(true);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(d.bekci.kaynaga("resmi_gazete", "kalem_getir")).toEqual([]);
    expect(z.kaynaklar_durumu[0]).toMatchObject({ kaynak: "resmi_gazete", durum: "erisilemedi", sebep: "indeks_yok" });
  });

  test("fihristte okunamayan bağlantı var ve sıra yok: «yok» denmez, okunamamış olabileceği resmî sayfayla söylenir", async () => {
    const d = yeniDuzen();
    const eksikli: CagriSonucu = { tamam: true, veri: { ogeler: [rgKalemi(BUGUN, 1)], toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"], okunamayan_satir: 2, okunamayan_adlar: ["20261219-2.html", "20261219-3.html"] } };
    d.bekci.yanit("resmi_gazete", "fihrist", eksikli).yanit("resmi_gazete", "kalem_getir", belgeYaniti(await belgeUret("Kısa kalem.")));
    const z = await trKaynaginiOku(URI, d.ctx);
    expect([z.durum, z.sebep, z.toplam]).toEqual(["kaynak_erisilemedi", "indeks_yok", null]);
    expect(z.uyari).toEqual(expect.arrayContaining(["ayristirma_kaymasi_olasi", "eslesme_belirsiz"]));
    expect(z.sorgu_yorumu.notlar).toContain("sıra 2 okunamamış olabilir: günün fihristindeki 2 bağlantı okunamadı (20261219-2.html, 20261219-3.html); resmî fihriste bakın: https://www.resmigazete.gov.tr/eskiler/2026/12/20261219.htm");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("bulunamadı");

    // Aynı günün okunan kalemi bundan etkilenmez; kanarya bozuksa uyarı kalır.
    const okunan = await trKaynaginiOku("tr://rg/2026-12-19/1", d.ctx);
    expect([okunan.durum, okunan.uyari, okunan.agent_action_hint]).toEqual(["sonuc_var", [], "auto_proceed"]);
    bozdur(d, "cumhurbaskanligi", "resmi_gazete");
    expect((await trKaynaginiOku("tr://rg/2026-12-19/1", d.ctx)).uyari).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("okunamayan bağlantı varken mükerrer yönlendirmesi düşmez (kalemli ve kalemsiz gün)", async () => {
    for (const ogeler of [[rgKalemi(BUGUN, 1)], []]) {
      const d = yeniDuzen();
      d.bekci.yanit("resmi_gazete", "fihrist", { tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: ["mukerrer_sayi_var:1", "ayristirma_kaymasi_olasi"], okunamayan_satir: 1, okunamayan_adlar: ["20261219-7.html"] } });
      const z = await trKaynaginiOku("tr://rg/2026-12-19/999", d.ctx);
      expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
      expect(z.uyari.filter((u) => u === "eslesme_belirsiz")).toHaveLength(1);
      expect(z.sorgu_yorumu.notlar).toEqual([
        "sıra 999 okunamamış olabilir: günün fihristindeki 1 bağlantı okunamadı (20261219-7.html); resmî fihriste bakın: https://www.resmigazete.gov.tr/eskiler/2026/12/20261219.htm",
        "gün mükerrer sayı(lar) içeriyor (1): sıra 999 bir mükerrer sayıda olabilir; tr://rg/2026-12-19/M1/<sıra> adreslerini deneyin",
      ]);
    }
  });

  test("fihrist 404: günün neden bulunamadığı söylenir; eski dönemde dönem, kalemi okunamayan sayfada o söylenir", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", hata("http_404"));
    const z = await trKaynaginiOku(URI, d.ctx);
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
    expect(z.sorgu_yorumu.notlar).toContain("sayfası bulunamayan günde (404) gazete çıkmamış ya da henüz yayımlanmamış olabilir");
    expect((await trKaynaginiOku("tr://rg/1995-05-15/1", d.ctx)).sorgu_yorumu.notlar.join("\n")).toContain("27 Haziran 2000 öncesi: bu dönemin fihristi bu adreste bulunmuyor");
    d.bekci.yanit("resmi_gazete", "fihrist", hata("ayristirma_kaymasi", "fihrist_kalemi_yok"));
    expect((await trKaynaginiOku("tr://rg/2001-06-01/1", d.ctx)).sorgu_yorumu.notlar).toContain("sayfa açıldı ama kalemleri bu biçimde okunamadı: 2001-06-01; resmî sayfaya bakın: https://www.resmigazete.gov.tr/eskiler/2001/06/20010601.htm");
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi(BUGUN, 2)])).yanit("resmi_gazete", "kalem_getir", hata("http_404"));
    expect((await trKaynaginiOku(URI, d.ctx)).sorgu_yorumu.notlar.join("\n")).not.toContain("yayımlanmamış"); // gün var, kalemin sayfası yok
  });

  test("fihrist sağlıklı ve tam, sıra yok: sonuc_yok (eslesme_belirsiz yok)", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi(BUGUN, 1)]));
    const z = await trKaynaginiOku(URI, d.ctx);
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).not.toContain("eslesme_belirsiz");
  });

  test("mukerrer_sayi_var uyarısı var, adreste mükerrer yok, sıra yok: sonuc_yok + eslesme_belirsiz + mükerrer notu", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi(BUGUN, 1)], 1, ["mukerrer_sayi_var:1"]));
    const z = await trKaynaginiOku(URI, d.ctx);
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.uyari).toContain("mukerrer_sayi_var:1");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/mükerrer/);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("tr://rg/2026-12-19/M1/<sıra>");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("adreste mükerrer varsa mukerrer_sayi_var uyarısı eslesme_belirsiz üretmez", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi(BUGUN, 1, { mukerrer: 1, kimlik: "rg:20261219M1-1", tr_uri: "tr://rg/2026-12-19/M1/1" })], 1, ["mukerrer_sayi_var:2"]));
    const z = await trKaynaginiOku("tr://rg/2026-12-19/M1/7", d.ctx);
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).not.toContain("eslesme_belirsiz");
  });
});

describe("uzun Resmî Gazete kalemi bölüm bölüm okunur (tr://rg/…/b<k>)", () => {
  const KANONIK = "tr://rg/2026-12-19/2";
  const PARAGRAFLAR = Array.from({ length: 1100 }, (_, i) => `MADDE ${i + 1}- ${"sentetik torba kanun metni ".repeat(3)}`);
  const UZUN = PARAGRAFLAR.join("\n"); // kalem metninde paragraflar tek satır sonuyla ayrılır (`rg-kalem-20261218-1.htm`)
  const uzunDuzen = async (metin = UZUN, kalem = rgKalemi(BUGUN, 2)): Promise<Duzen> => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([kalem])).yanit("resmi_gazete", "kalem_getir", belgeYaniti(await belgeUret(metin)));
    return d;
  };
  const oku = async (uri: string, d: Duzen): Promise<Zarf> => {
    const z = await trKaynaginiOku(uri, d.ctx);
    expect(Zarf.safeParse(z).success).toBe(true);
    expect(zarfDogrula(z), JSON.stringify(zarfDogrula.errors)).toBe(true);
    return z;
  };

  test("adresler izlenince metnin tamamı eksiksiz ve yinelemesiz gelir; her bölüm paragraf başında başlar", async () => {
    const d = await uzunDuzen();
    const adresler: string[] = [];
    const metinler: string[] = [];
    for (let uri: string | null | undefined = KANONIK; uri != null; ) {
      const z: Zarf = await oku(uri, d);
      const b = z.belgeler[0]!;
      const k = b.kunye as RGKalemi;
      expect(z.sorgu).toEqual({ tr_uri: uri, depth: "full", max_tokens: 8000 });
      expect([k.kimlik, k.tr_uri, b.devam_imleci]).toEqual(["rg:20261219-2", KANONIK, null]); // kanonik adres değişmez
      expect(b.token_tahmini).toBeLessThanOrEqual(8000);
      expect(b.metin).toMatch(/^MADDE \d+- /);
      adresler.push(uri);
      metinler.push(b.metin);
      if (k.sonraki_bolum == null) {
        expect(z.uyari).toEqual([]);
        const bas = UZUN.length - b.metin.length + 1;
        expect(z.sorgu_yorumu.notlar).toEqual([`metin ${adresler.length} bölüm, bu son bölüm (${UZUN.length} karakterlik metnin ${bas}–${UZUN.length}. karakterleri); başı: ${KANONIK}`]);
      } else {
        expect([z.uyari, z.agent_action_hint]).toEqual([["boyut_kirpildi"], "proceed_with_caveat"]);
        const son = metinler.join("").length;
        expect(z.sorgu_yorumu.notlar).toEqual([`metin 4 bölüm, bu ${adresler.length}. bölüm (${UZUN.length} karakterlik metnin ${son - b.metin.length + 1}–${son}. karakterleri); devamı: ${k.sonraki_bolum}; yalnız bir konu gerekiyorsa mevzuat_getir aracına bu tr_uri ile sorgu yazın`]);
      }
      uri = k.sonraki_bolum;
    }
    expect(adresler).toEqual([KANONIK, `${KANONIK}/b2`, `${KANONIK}/b3`, `${KANONIK}/b4`]);
    expect(metinler.join("")).toBe(UZUN);
  });

  test("bütçeye sığan metin tek parçadır: not, uyarı ve künyede yeni alan yok", async () => {
    for (const metin of ["Kısa kalem metni.", "a".repeat(28_000), `${"b".repeat(28_000)}\n`]) {
      const z = await oku(KANONIK, await uzunDuzen(metin));
      expect([z.uyari, z.sorgu_yorumu.notlar, z.agent_action_hint, z.belgeler[0]!.metin.trimEnd().length]).toEqual([[], [], "auto_proceed", metin.trimEnd().length]);
      expect(z.belgeler[0]!.kunye).not.toHaveProperty("sonraki_bolum");
    }
  });

  test.each([
    ["düz metin", UZUN.repeat(2)],
    ["tırnağı ve satır sonu çok metin", `"a"\n\\\n`.repeat(30_000)],
  ])("en büyük max_tokens ile de her bölümün yanıtı 48.000 karakteri aşmaz, bölümler birleşince metin tamdır (%s)", async (_ad, metin) => {
    const d = await uzunDuzen(metin);
    const metinler: string[] = [];
    for (let uri: string | null | undefined = KANONIK; uri != null; ) {
      const s = await mevzuatGetir({ tr_uri: uri, max_tokens: 20_000 }, d.ctx);
      expect((s.content[0] as { text: string }).text.length).toBeLessThanOrEqual(48_000);
      const z = zarfOku(s);
      expect(z.uyari).not.toContain("yanit_hedefi_asildi");
      metinler.push(z.belgeler[0]!.metin);
      uri = (z.belgeler[0]!.kunye as RGKalemi).sonraki_bolum;
    }
    expect(metinler.join("").trimEnd()).toBe(metin.trimEnd());
  });

  test("mükerrer sayının kalemi: bölüm adresi mükerreri taşır", async () => {
    const d = await uzunDuzen(UZUN, rgKalemi(BUGUN, 3, { mukerrer: 1, kimlik: "rg:20261219M1-3", tr_uri: "tr://rg/2026-12-19/M1/3" }));
    expect((await oku("tr://rg/2026-12-19/M1/3/b2", d)).belgeler[0]!.kunye).toMatchObject({ tr_uri: "tr://rg/2026-12-19/M1/3", sonraki_bolum: "tr://rg/2026-12-19/M1/3/b3" });
    expect(d.bekci.kaynaga("resmi_gazete", "fihrist")[0]!.govde).toEqual({ gun: BUGUN, mukerrer: 1 });
  });

  test("aralık dışı bölüm «yok» demez: kaç bölüm olduğunu ve son adresi söyler", async () => {
    const d = await uzunDuzen();
    for (const k of ["5", "9999999999999999999999"]) {
      const h = await trKaynaginiOku(`${KANONIK}/b${k}`, d.ctx).catch((e: unknown) => e);
      expect(h).toBeInstanceOf(GirdiHatasi);
      expect((h as GirdiHatasi).sorunlar).toEqual([`tr_uri: bu kalemin metni 4 bölüm; son bölümün adresi ${KANONIK}/b4`]);
    }
    const kisa = await trKaynaginiOku(`${KANONIK}/b2`, (await uzunDuzen("Kısa kalem.")).ctx).catch((e: unknown) => e);
    expect((kisa as GirdiHatasi).sorunlar).toEqual([`tr_uri: bu kalemin metni tek bölüm; adresi ${KANONIK}`]);
  });

  test("ilk bölümün ikinci adresi yoktur (b1, b0, b02): geçersiz adres, istek atılmaz", async () => {
    const d = yeniDuzen();
    for (const ek of ["b1", "b0", "b02", "B2", "b", "b2/b3", "b2/"]) await expect(trKaynaginiOku(`${KANONIK}/${ek}`, d.ctx), ek).rejects.toBeInstanceOf(KaynakHatasi);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("arşive yalnız kanonik okuma gider: bölüm adresi ne ham yazar ne ileti atar; iletinin künyesi kanonik kalemdir", async () => {
    const d = await uzunDuzen();
    const iletiler = kuyrukTut(d);
    await oku(`${KANONIK}/b2`, d);
    await d.arkaPlanBitti();
    expect([iletiler, d.r2.yazilanlar.size]).toEqual([[], 0]);
    await oku(KANONIK, d);
    await d.arkaPlanBitti();
    expect(iletiler).toEqual([expect.objectContaining({ kaynak: "resmi_gazete", kimlik: "rg:20261219-2", kunye: rgKalemi(BUGUN, 2), tamlik: "tam" })]);
  });
});

describe("rgBolumBaslari", () => {
  const bolumler = (metin: string, butce: number): string[] => rgBolumBaslari(metin, butce).map((bas, i, hepsi) => metin.slice(bas, hepsi[i + 1]));

  test("sınır, bütçeye sığan son satırın başıdır; aynı metin hep aynı yerden bölünür", () => {
    const metin = ["birinci satır", "ikinci satır", "üçüncü satır", "dördüncü satır"].join("\n");
    expect(bolumler(metin, 30)).toEqual(["birinci satır\nikinci satır\n", "üçüncü satır\ndördüncü satır"]);
    expect(rgBolumBaslari(metin, 30)).toEqual(rgBolumBaslari(metin, 30));
  });

  test("bütçenin yarısını aşan paragraf boşluktan, boşluk da yoksa sert bölünür; vekil çifti bölünmez, metin eksilmez", () => {
    expect(bolumler(`a\n${"kelime ".repeat(6)}`, 20)).toEqual(["a\nkelime kelime ", "kelime kelime ", "kelime kelime "]);
    expect(bolumler("x".repeat(25), 10)).toEqual(["x".repeat(10), "x".repeat(10), "x".repeat(5)]);
    const emojili = `${"y".repeat(9)}${"😀".repeat(8)}`;
    const parcalar = bolumler(emojili, 10);
    expect(parcalar.join("")).toBe(emojili);
    for (const p of parcalar) expect(p).not.toMatch(/^[\udc00-\udfff]|[\ud800-\udbff]$/);
  });

  test("sondaki boşluktan ibaret bölüm açılmaz; bütçesiz metin tek bölümdür", () => {
    expect(rgBolumBaslari(`${"z".repeat(10)}\n\n`, 10)).toEqual([0]);
    expect(rgBolumBaslari(UZUN_KARAR, Number.POSITIVE_INFINITY)).toEqual([0]);
  });
});

describe("tr://rg adres denetimi (resmi_gazete_ara ile aynı sınırlar)", () => {
  test.each([
    ["1920'den önce", "tr://rg/1919-12-31/1"],
    ["bugünden sonra (İstanbul)", "tr://rg/2026-12-20/1"],
    ["mükerrer sınırı", "tr://rg/2026-12-19/M1000000/1"],
    ["sıra sınırı", "tr://rg/2026-12-19/10000"],
  ])("%s → KaynakHatasi (sabit Türkçe ileti, değer yok), bekçi çağrılmaz", async (_ad, uri) => {
    const d = yeniDuzen();
    await expect(trKaynaginiOku(uri, d.ctx)).rejects.toBeInstanceOf(KaynakHatasi);
    await trKaynaginiOku(uri, d.ctx).catch((e: Error) => {
      expect(e.message).toMatch(/tr:\/\/rg/);
      expect(e.message).not.toMatch(/1919|1000000|10000|2026-12-20/);
    });
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test.each(["tr://rg/1920-01-01/1", "tr://rg/2026-12-19/0", "tr://rg/2026-12-19/M999999/9999"])("sınırdaki geçerli adres %s okunur (bekçiye gidilir)", async (uri) => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([]));
    const z = await trKaynaginiOku(uri, d.ctx);
    expect(Zarf.safeParse(z).success).toBe(true);
    expect(d.bekci.kaynaga("resmi_gazete", "fihrist")).toHaveLength(1);
  });
});

describe("mevzuat_ara küçük düzeltmeler (inceleme)", () => {
  test("istemcide süzme notu yalnız mevzuat.gov.tr sorgulandıysa ve parçası başarılıysa düşer", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("mevzuat_gov", "ara", arama([govMevzuat("5", "6698", "SENTETİK KANUN"), govMevzuat("6", "1111", "BAŞKA")]));
    const z = zarfOku(await mevzuatAra({ ifade: "sentetik", mevzuat_no: "6698" }, d.ctx));
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/istemcide süzüldü/);

    const d2 = yeniDuzen();
    d2.bekci.yanit("mevzuat_gov", "ara", hata("baglanti_kesildi"));
    const z2 = zarfOku(await mevzuatAra({ ifade: "sentetik", mevzuat_no: "6698" }, d2.ctx));
    expect(z2.sorgu_yorumu.notlar.join("\n")).not.toMatch(/istemcide süzüldü/);

    const d3 = yeniDuzen();
    d3.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("104383", "6698", "Sentetik Kanun")]));
    const z3 = zarfOku(await mevzuatAra({ ifade: "sentetik", mevzuat_no: "6698", tur: "Yönetmelik" }, d3.ctx)); // tur eşlemesi yok: mevzuat.gov.tr sorgulanmaz
    expect(d3.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect(z3.sorgu_yorumu.notlar.join("\n")).not.toMatch(/istemcide süzüldü/);
  });

  test("mevzuat_getir açıklaması madde yokluğunun yalnız tam kanıtla sonuc_yok olduğunu söyler", () => {
    expect(MEVZUAT_GETIR_TANIMI.description).toMatch(/sonuc_yok.*(kanıt|kanit)/);
    expect(MEVZUAT_GETIR_TANIMI.description).toContain("indeks_yok");
    expect(MEVZUAT_GETIR_TANIMI.description).toContain("eslesme_belirsiz");
  });

  test("mevzuat_getir açıklaması madde yolunun sırasını söyler (tam metin → madde listesi → mevzuat.gov.tr) ve 2.048 karakteri aşmaz", () => {
    const aciklama = MEVZUAT_GETIR_TANIMI.description;
    expect(aciklama).toMatch(/tam metninden ayıklanır; orada bulunamazsa.*madde listesinden alınır \(eski olabilir: uyari=metin_eski_olabilir\).*mevzuat\.gov\.tr kullanılır \(bedesten_metin_servisi_yok/);
    expect(aciklama).toMatch(/ağaç ve tam metin taranmış, numara son maddeden büyük\); harfli, ek ya da geçici maddede, aradaki numarada .*sebep=indeks_yok/);
    expect([...aciklama].length).toBeLessThanOrEqual(2048);
  });

  test("H1: önekli maddenin nasıl isteneceği açıklamanın ilk 500 karakterindedir; arama açıklaması önekli maddenin adresini söyler; alan açıklaması yönetmelik türlerini taşır", () => {
    expect([...MEVZUAT_GETIR_TANIMI.description].slice(0, 500).join("")).toContain(`Ek, geçici ve mükerrer madde adıyla istenir: madde="geçici 3" ya da …/gecici-m3 ("3" Madde 3'tür).`);
    expect(MEVZUAT_ARA_TANIMI.description).toContain("madde tr_uri'si …/m<n>, …/gecici-m<n> [53/Ç gibi Türkçe harfli maddelerde null]");
    expect(MEVZUAT_GETIR_TANIMI.sema.shape.tr_uri.description).toContain("yönetmelik Bakanlar Kurulu, Cumhurbaşkanlığı, kurum ve üniversiteninkileri kapsar");
  });

  test("tur verilince Bedesten tür kodlarına çevrildiği notlanır (yeni uyarı kodu yok); tanınmayan ad olduğu gibi iletilir ve notlanır; tur yoksa not yok", async () => {
    const d = yeniDuzen();
    const z = zarfOku(await mevzuatAra({ ifade: "kiracı", tur: "Yönetmelik" }, d.ctx));
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/Bedesten tür kodlarına çevrildi \(YONETMELIK, CB_YONETMELIK, KKY, UY\)/);
    expect(z.uyari).toEqual(["konu_aranmadi"]); // tür çevrisi uyarı değildir; arşiv burada kapalı
    const d2 = yeniDuzen();
    const z2 = zarfOku(await mevzuatAra({ ifade: "kiracı", tur: "Bilinmeyen Tür" }, d2.ctx));
    expect(d2.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ turler: ["Bilinmeyen Tür"] });
    expect(z2.sorgu_yorumu.notlar.join("\n")).toMatch(/tanınmadı/);
    expect(z2.uyari).toEqual(["konu_aranmadi"]);
    const z3 = zarfOku(await mevzuatAra({ ifade: "kiracı" }, yeniDuzen().ctx));
    expect(z3.sorgu_yorumu.notlar.join("\n")).not.toMatch(/tür kodlarına|tanınmadı/);
  });

  test.each([
    ["Kanun", ["KANUN"]],
    ["kanun", ["KANUN"]],
    ["Tebliğ", ["TEBLIGLER"]],
    ["cbk", ["CB_KARARNAME"]],
    ["Cumhurbaşkanlığı Kararnamesi", ["CB_KARARNAME"]],
    ["KHK", ["KHK"]],
    ["KKY", ["KKY"]],
    ["UY", ["UY"]],
    ["CB_YONETMELIK", ["CB_YONETMELIK"]],
    ["Yönetmelik", ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"]],
  ])("mevzuat_ara tur=%j Bedesten'e ölçülen kodlarla gider", async (tur, kodlar) => {
    const d = yeniDuzen();
    zarfOku(await mevzuatAra({ ifade: "kira", tur }, d.ctx));
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ turler: kodlar });
  });
});

describe("girdi hatası iletisi sınırlı kalır", () => {
  test("çok sayıda uzun bilinmeyen alan adı: ilk 3, her biri en çok 40 karakter, geri kalanı sayı olarak", async () => {
    const d = yeniDuzen();
    const anahtarlar = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${"a".repeat(200)}${i}`, 1]));
    const metin = hataMetni(await kararAra({ metin: "kira", ...anahtarlar }, d.ctx));
    expect(metin).toMatch(/^Geçersiz girdi: bilinmeyen alan: /);
    expect(metin).toContain("a".repeat(40));
    expect(metin).not.toContain("a".repeat(41));
    expect(metin).toMatch(/\(\+9 daha\)/);
    expect(metin.length).toBeLessThan(250);
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

// ===========================================================================================================================
// zarf şeması, hata eşlemesi, madde ayıklama
// ===========================================================================================================================

describe("şema ve hata eşlemesi", () => {
  test("test_her_cikti_zarf_semasini_gecer", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    d.bekci
      .yanit("bedesten", "ara", arama([bedestenKunye("B1")]))
      .yanit("yargitay", "ara", arama([yargitayKunye("U1")]))
      .yanit("yargitay", "getir", belgeYaniti(await belgeUret(UZUN_KARAR, yargitayKunye("U1"))))
      .yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-10", 1)]));
    const senaryolar: [string, () => Promise<CallToolResult>][] = [
      ["karar_ara", () => kararAra({ metin: "kira" }, d.ctx)],
      ["karar_getir skeleton", () => kararGetirAraci({ kimlik: "yargitay:U1" }, d.ctx)],
      ["karar_getir extract", () => kararGetirAraci({ kimlik: "yargitay:U1", depth: "extract", sorgu: "paragraf" }, d.ctx)],
      ["karar_getir full", () => kararGetirAraci({ kimlik: "yargitay:U1", depth: "full", max_tokens: 500 }, d.ctx)],
      ["karar_getir hata", () => kararGetirAraci({ kimlik: "yargitay:YOK" }, yeniDuzen().ctx)],
      ["mevzuat_ara", () => mevzuatAra({ ifade: "kanun" }, d.ctx)],
      ["mevzuat_ara boş", () => mevzuatAra({ ifade: "kanun" }, yeniDuzen().ctx)],
      ["mevzuat_getir madde", () => mevzuatGetir({ mevzuat_no: "6698", madde: "5" }, d.ctx)],
      ["mevzuat_getir tam", () => mevzuatGetir({ mevzuat_no: "6698" }, d.ctx)],
      ["mevzuat_getir yok", () => mevzuatGetir({ mevzuat_no: "6698" }, yeniDuzen().ctx)],
      ["resmi_gazete_ara", () => resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx)],
      ["resmi_gazete_ara aralık", () => resmiGazeteAra({ tarih_bas: "2026-12-08", tarih_bit: "2026-12-10" }, d.ctx)],
      ...(["yargitay", "danistay", "yerel", "istinaf", "kyb", "emsal", "uyusmazlik"] as const).map((mahkeme): [string, () => Promise<CallToolResult>] => [`ictihat_ara ${mahkeme}`, () => ictihatAra({ mahkeme, metin: "kira" }, d.ctx)]),
      ["aym_ara", () => aymAra({ metin: "kira" }, d.ctx)],
      ["ictihat_getir", () => ictihatGetir({ kimlik: "yargitay:U1" }, d.ctx)],
      ["aym_getir", () => aymGetir({ kimlik: "yargitay:U1" }, d.ctx)],
    ];
    for (const [ad, calistir] of senaryolar) {
      const sonuc = await calistir();
      const z = zarfOku(sonuc); // zod + JSON Schema + content/structuredContent eşitliği
      expect(z.agent_action_hint, ad).toMatch(/^(auto_proceed|proceed_with_caveat|require_human_review)$/);
      for (const b of z.belgeler) expect(b.metin.trim(), ad).not.toBe(""); // boş metin asla dönmez
    }
  });

  test("hataSonucu: GirdiHatasi, DerinlikHatasi (4 kod) ve bilinmeyen hata — kısa Türkçe, yığın/değer yok", () => {
    const girdi = hataSonucu(new GirdiHatasi(["metin: boş olamaz"]), "karar_ara");
    expect(hataMetni(girdi)).toBe("Geçersiz girdi: metin: boş olamaz");
    for (const kod of ["max_tokens_gecersiz", "devam_imleci_gecersiz", "devam_imleci_baska_belge", "devam_imleci_baska_istek"] as const) {
      const metin = hataMetni(hataSonucu(new DerinlikHatasi(kod, "ayrıntı: gizli-değer"), "karar_getir"));
      expect(metin, kod).toMatch(/^Geçersiz girdi: /);
      expect(metin, kod).not.toContain("gizli-değer");
      expect(metin, kod).not.toContain(kod);
    }
    const eski = hataMetni(hataSonucu(new DerinlikHatasi("devam_imleci_baska_istek", "x"), "karar_getir")); // özet kuralı değişince eski imleç de bu koda düşer
    expect(eski).toContain("ya da eski sürümle");
    expect(eski).toContain("imleçsiz yeniden istenmeli");
    const bilinmeyen = hataMetni(hataSonucu(new TypeError("gizli yığın ve değer"), "karar_ara"));
    expect(bilinmeyen).not.toContain("gizli");
    expect(bilinmeyen).toMatch(/hata/i);
    expect(errSpy.mock.calls.map((c) => String(c[0])).some((s) => s.includes("gizli"))).toBe(false);
  });
});

describe("madde ayıklama (adaptörün madde_ayikla'sının TS karşılığı)", () => {
  const METIN = `BİRİNCİ BÖLÜM
MADDE 343- (1) Üç yüz kırk üçüncü madde.
MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.
(2) İkinci fıkra.
Ek Madde 344- (1) Ek madde metni.
GEÇİCİ MADDE 344- (1) Geçici madde metni.
MADDE 345- (1) Üç yüz kırk beşinci madde.
Madde 346 – (1) Üç yüz kırk altıncı madde.
EK MADDE 1- (1) Birinci ek madde.
Geçici Madde 1 — (1) Birinci geçici madde.
MADDE 5/A- (1) Harfli madde.
MADDE 5- (1) Beşinci madde.
MADDE 6- (1) Altıncı madde.`;

  test.each([
    ["344", "MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra."],
    ["343", "MADDE 343- (1) Üç yüz kırk üçüncü madde."],
    ["346", "Madde 346 – (1) Üç yüz kırk altıncı madde."],
    ["5/A", "MADDE 5/A- (1) Harfli madde."],
    ["5-A", "MADDE 5/A- (1) Harfli madde."],
    ["5-a", "MADDE 5/A- (1) Harfli madde."],
    [" 5 / A ", "MADDE 5/A- (1) Harfli madde."],
    ["5", "MADDE 5- (1) Beşinci madde."],
    ["0344", "MADDE 344- (1) Üç yüz kırk dördüncü madde, birinci fıkra.\n(2) İkinci fıkra."],
    ["6", "MADDE 6- (1) Altıncı madde."],
  ])("madde %s", (no, beklenen) => {
    expect(maddeAyikla(METIN, no)).toBe(beklenen);
  });

  test("bulunamayan ya da geçersiz madde numarası/metin null; Ek ve Geçici maddeler düz madde sanılmaz", () => {
    for (const no of ["1", "34", "3440", "7", "5/B", "5/AB", "344/A", "99999"]) expect(maddeAyikla(METIN, no), no).toBeNull();
    for (const no of ["", " ", "x", "A", "5/", "/A", "5//A", "5-", "5/1", "-5", "5/é", "5/ABCD", "1234567", "0", "00", "5\n/A", "5/A/2", "Madde 5"]) expect(maddeAyikla(METIN, no), JSON.stringify(no)).toBeNull();
    for (const metin of ["Ek Madde 344- x", "GEÇİCİ MADDE 344- x", "MADDE 344 (1) tire yok", "madde 344- küçük", "Bu MADDE 344- ortada", "MADDE 1344- x"]) expect(maddeAyikla(metin, "344"), metin).toBeNull();
    expect(maddeAyikla("", "1")).toBeNull();
    expect(maddeAyikla("MADDE sayısı yok", "1")).toBeNull();
    expect(maddeAyikla("Ek Madde 344- yalnız ek.\nMADDE 345- x", "344")).toBeNull();
    expect(maddeAyikla("MADDE 344- a\nb\nEk Madde 1- c", "344")).toBe("MADDE 344- a\nb");
    expect(maddeAyikla("MADDE 7- ilk\nMADDE 8- x\nMADDE 7- ikinci", "7")).toBe("MADDE 7- ilk");
    expect(maddeAyikla("MADDE 9- a\nsatır\n\nson satır\n\n", "9")).toBe("MADDE 9- a\nsatır\n\nson satır");
  });

  test("başlık biçimleri: tire türleri, boşluk, CRLF", () => {
    for (const metin of ["MADDE 344 -(1) a", "MADDE 344–(1) a", "MADDE 344—(1) a", "Madde   344\t-\t(1) a", "   MADDE 344- (1) a", "önceki\r\nMADDE 344- (1) a\r\nMADDE 345- x"]) {
      const s = maddeAyikla(metin, "344");
      expect(s, metin).not.toBeNull();
      expect(s, metin).not.toContain("345");
    }
  });

  // Python `\s`/`str.strip()` kümesi: U+001C–U+001F ve U+0085 BOŞLUKTUR, U+FEFF DEĞİLDİR (JS `\s`/`trim()` tam tersi). Beklenenler Python adaptörünün davranışıdır.
  test("Python boşluk kümesi: U+0085 ve U+001C–U+001F boşluk, U+FEFF değil (başlık, ayırıcı, kırpma, madde numarası)", () => {
    expect(maddeAyikla("\u0085MADDE 5- (1) x", "5")).toBe("MADDE 5- (1) x"); // satır başı boşluğu, sonuç Python strip ile kırpılır
    expect(maddeAyikla("\u001cMADDE 5- (1) x", "5")).toBe("MADDE 5- (1) x");
    expect(maddeAyikla("MADDE\u00855- (1) x", "5")).toBe("MADDE\u00855- (1) x"); // MADDE ile numara arası
    expect(maddeAyikla("MADDE 5\u001f- (1) x", "5")).toBe("MADDE 5\u001f- (1) x"); // numara ile tire arası
    expect(maddeAyikla("MADDE 5- x\u0085", "5")).toBe("MADDE 5- x"); // sondaki U+0085 kırpılır
    expect(maddeAyikla("\ufeffMADDE 5- x", "5")).toBeNull(); // BOM boşluk değildir: başlık satır başında değil
    expect(maddeAyikla("MADDE 5- x\ufeff", "5")).toBe("MADDE 5- x\ufeff"); // sondaki U+FEFF kırpılmaz
    expect(maddeAyikla("MADDE\ufeff5- x", "5")).toBeNull();
    expect(maddeNoCoz(" 5\u0085")).toEqual({ onek: "", sayi: "5", harf: "" });
    expect(maddeNoCoz("\ufeff5")).toBeNull();
    expect(maddeAyikla("MADDE 5- (1) x", "5\u0085")).toBe("MADDE 5- (1) x");
    expect(maddeAyikla("MADDE 5- (1) x", "\ufeff5")).toBeNull();
  });

  test("pyKirp ve maddeAyikla uzun İÇ boşluk dizisinde doğrusaldır (200 bin boşluk; iki uçlu tarama, `[ws]+$` regex'i değil)", () => {
    const bosluk = " ".repeat(200_000);
    const metin = `MADDE 1- x${bosluk}y`;
    const baslangic = performance.now();
    expect(maddeAyikla(metin, "1")).toBe(metin); // uçlar boşluk değil: kırpılacak bir şey yok
    expect(pyKirp(`${bosluk}a${bosluk}b${bosluk}`)).toBe(`a${bosluk}b`);
    expect(pyKirp(`\u0085\u001f\u00a0\u3000a${bosluk}\ufeff${bosluk}b\u2028\u0085`)).toBe(`a${bosluk}\ufeff${bosluk}b`); // U+FEFF boşluk değil, ortada kalır
    expect(pyKirp(" \ufeff ")).toBe("\ufeff"); // uçta kalan U+FEFF kırpılmaz, ama ardındaki/öncesindeki boşluklar kırpılır
    expect(pyKirp(bosluk)).toBe("");
    expect(maddeNoCoz(`${bosluk}5${bosluk}`)).toBeNull(); // MADDE_NO_AZAMI_KARAKTER (32, Python ile aynı): uzun girdi taranmadan reddedilir
    expect(maddeNoCoz(`${" ".repeat(14)}5${" ".repeat(14)}`)).toEqual({ onek: "", sayi: "5", harf: "" }); // sınırın içinde kırpma çalışır
    expect(performance.now() - baslangic).toBeLessThan(1000);
  });

  test("büyük girdide doğrusal çalışır (1 MB, saniyenin çok altında)", () => {
    const buyuk = Array.from({ length: 20_000 }, (_, i) => `MADDE ${i + 1}- (1) ${"sentetik madde metni ".repeat(2)}`).join("\n");
    const baslangic = performance.now();
    expect(maddeAyikla(buyuk, "19999")).toMatch(/^MADDE 19999-/);
    expect(maddeAyikla(`${" ".repeat(200_000)}x`, "1")).toBeNull();
    expect(performance.now() - baslangic).toBeLessThan(2000);
  });

  test("maddeNoCoz: ağaç düğümü numaraları", () => {
    expect(maddeNoCoz("5")).toEqual({ onek: "", sayi: "5", harf: "" });
    expect(maddeNoCoz("5/A")).toEqual({ onek: "", sayi: "5", harf: "A" });
    expect(maddeNoCoz(" 05-a ")).toEqual({ onek: "", sayi: "5", harf: "A" });
    expect(maddeNoCoz("Madde 5")).toBeNull();
    expect(maddeNoCoz("")).toBeNull();
    expect(maddeNoCoz(null)).toBeNull();
  });

  // ---- TS–Python boyut sınırı hizalaması (düzeltme turu 1, P3): adapters-tr `mevzuat_gov.py` ile aynı sabitler ve aynı anlam ----

  const cokMaddeli = (adet: number): string => Array.from({ length: adet }, (_, i) => `MADDE ${i + 1}- x${i + 1}\n`).join("");

  test("sınırlar Python adaptörüyle aynı değerlerde", () => {
    expect([MADDE_METIN_AZAMI_KARAKTER, MADDE_AZAMI_BASLIK, MADDE_NO_AZAMI_KARAKTER]).toEqual([8_000_000, 100_000, 32]);
  });

  test("aşırı uzun metin: maddeAyikla null (Python), maddeAyiklaDetay bulunamadı DEĞİL sinir_asildi; tam sınırdaki metin işlenir", () => {
    const ust = "MADDE 1- a\nMADDE 2- b\n";
    const tam = ust + "z".repeat(MADDE_METIN_AZAMI_KARAKTER - ust.length);
    expect(tam.length).toBe(MADDE_METIN_AZAMI_KARAKTER);
    expect(maddeAyikla(tam, "1")).toBe("MADDE 1- a"); // tam sınırda işlenir
    expect(maddeAyiklaDetay(tam, "1")).toMatchObject({ tur: "bulundu", metin: "MADDE 1- a" });
    const asan = `${tam}z`;
    expect(maddeAyikla(asan, "1")).toBeNull();
    expect(maddeAyiklaDetay(asan, "1")).toEqual({ tur: "sinir_asildi", sinir: "metin" });
    expect(maddeAyiklaDetay(asan, "99")).toEqual({ tur: "sinir_asildi", sinir: "metin" }); // numara bulunamayacak olsa da "yok" denmez
    // sınırın içinde olmayan madde "bulunamadı"dır (sınır aşımı değil)
    expect(maddeAyiklaDetay(tam, "99")).toEqual({ tur: "bulunamadi" });
  });

  test("aşırı uzun madde_no: maddeNoCoz ve maddeAyikla null, maddeAyiklaDetay gecersiz; kısa boşluk kırpılır", () => {
    expect(maddeNoCoz(" ".repeat(MADDE_NO_AZAMI_KARAKTER + 1) + "344")).toBeNull();
    expect(maddeNoCoz("344" + " ".repeat(1_000_000))).toBeNull();
    expect(maddeNoCoz("344" + " ".repeat(MADDE_NO_AZAMI_KARAKTER - 3))).toEqual({ onek: "", sayi: "344", harf: "" }); // tam 32 karakter
    expect(maddeNoCoz("344" + " ".repeat(MADDE_NO_AZAMI_KARAKTER - 2))).toBeNull(); // 33 karakter
    expect(maddeAyikla(METIN, " ".repeat(33) + "344")).toBeNull();
    expect(maddeAyiklaDetay(METIN, " ".repeat(33) + "344")).toEqual({ tur: "gecersiz" });
    expect(maddeAyiklaDetay(METIN, "344" + " ".repeat(20))).toEqual(maddeAyiklaDetay(METIN, "344"));
  });

  test("en çok MADDE_AZAMI_BASLIK başlık taranır: hedef sınırdan sonraysa sinir_asildi (bulunamadı değil); bulunmuş maddeyi sonraki başlık sınırın ötesinde de bitirir", () => {
    const metin = cokMaddeli(MADDE_AZAMI_BASLIK + 10);
    expect(maddeAyikla(metin, "10")).toBe("MADDE 10- x10");
    expect(maddeAyikla(metin, String(MADDE_AZAMI_BASLIK))).toBe(`MADDE ${MADDE_AZAMI_BASLIK}- x${MADDE_AZAMI_BASLIK}`); // son taranan: sonraki başlık bitirir
    expect(maddeAyiklaDetay(metin, String(MADDE_AZAMI_BASLIK))).toMatchObject({ tur: "bulundu", metin: `MADDE ${MADDE_AZAMI_BASLIK}- x${MADDE_AZAMI_BASLIK}` });
    expect(maddeAyikla(metin, String(MADDE_AZAMI_BASLIK + 1))).toBeNull(); // sınırın ötesi taranmaz (Python: None)
    expect(maddeAyiklaDetay(metin, String(MADDE_AZAMI_BASLIK + 1))).toEqual({ tur: "sinir_asildi", sinir: "baslik" });
    expect(maddeAyiklaDetay(metin, String(MADDE_AZAMI_BASLIK + 10))).toEqual({ tur: "sinir_asildi", sinir: "baslik" });
    expect(maddeAyiklaDetay(metin, "5/A")).toEqual({ tur: "sinir_asildi", sinir: "baslik" }); // hiç olmayan madde de: sınıra gelindi, yokluk söylenemez
  });

  test("tam sınırdaki (MADDE_AZAMI_BASLIK) metin: son madde metnin sonuna kadar; olmayan madde tamamı taranıp bulunamadı olur", () => {
    const metin = cokMaddeli(MADDE_AZAMI_BASLIK);
    expect(maddeAyiklaDetay(metin, String(MADDE_AZAMI_BASLIK))).toMatchObject({ tur: "bulundu", metin: `MADDE ${MADDE_AZAMI_BASLIK}- x${MADDE_AZAMI_BASLIK}` });
    expect(maddeAyikla(metin, "1")).toBe("MADDE 1- x1");
    expect(maddeAyiklaDetay(metin, String(MADDE_AZAMI_BASLIK + 1))).toEqual({ tur: "bulunamadi" }); // bütün başlıklar tarandı: gerçek yokluk
  });

  test("başlık dolu en büyük metin sınırlı sürede biter (MADDE 1- satırlarıyla dolu 8 milyon karakter)", () => {
    const satir = "MADDE 1-\n";
    const metin = satir.repeat(Math.floor(MADDE_METIN_AZAMI_KARAKTER / satir.length));
    expect(metin.length).toBeLessThanOrEqual(MADDE_METIN_AZAMI_KARAKTER);
    const baslangic = performance.now();
    expect(maddeAyiklaDetay(metin, "2")).toEqual({ tur: "sinir_asildi", sinir: "baslik" }); // 100 bin başlıkta durur
    expect(maddeAyikla(metin, "1")).toBe("MADDE 1-");
    expect(performance.now() - baslangic).toBeLessThan(5000);
  });

  test("maddeAyiklaDetay: geçersiz metin ve madde_no gecersiz, bulunamayan madde bulunamadi (maddeAyikla ile uyumlu)", () => {
    for (const metin of [null, 5, undefined, ["MADDE 1- x"]]) expect(maddeAyiklaDetay(metin, "1"), String(metin)).toEqual({ tur: "gecersiz" });
    for (const no of ["", "x", "0", "Madde 5", 5, null]) expect(maddeAyiklaDetay(METIN, no), JSON.stringify(no)).toEqual({ tur: "gecersiz" });
    expect(maddeAyiklaDetay(METIN, "7")).toEqual({ tur: "bulunamadi" });
    expect(maddeAyiklaDetay(METIN, "344")).toMatchObject({ tur: "bulundu", metin: maddeAyikla(METIN, "344")! });
  });
});

// ===========================================================================================================================
// TS–Python boyut sınırı hizalaması (düzeltme turu 1, P3): mevzuat_getir
// ===========================================================================================================================

describe("mevzuat_getir: madde ayıklayıcı sınırları ve 9 haneli kanun numarası (adaptörle aynı sınırlar)", () => {
  const cokMaddeli = (adet: number): string => Array.from({ length: adet }, (_, i) => `MADDE ${i + 1}- x${i + 1}\n`).join("");

  test("mevzuat.gov.tr metni 8 000 000 karakteri aşarsa madde 'bulunamadı' DEĞİL kaynak_erisilemedi(ayristirma); sonuc_yok yok", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    const buyuk = `${KANUN_METNI}\n${"z".repeat(MADDE_METIN_AZAMI_KARAKTER)}`;
    expect(buyuk.length).toBeGreaterThan(MADDE_METIN_AZAMI_KARAKTER);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti({ ...(await belgeUret(buyuk)), ham_b64: null })); // 2 MiB'tan büyük ham bayt: ham_b64 null (Belge sözleşmesi)
    // 5. madde metinde var; 99. yok: ikisinde de aynı sonuç (sınır aşıldığı için ne "var" ne "yok" denebilir)
    for (const madde of ["5", "99"]) {
      const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde, depth: "full" }, d.ctx));
      expect(z.durum, madde).toBe("kaynak_erisilemedi");
      expect(z.sebep, madde).toBe("ayristirma");
      expect(z.belgeler, madde).toEqual([]);
      expect(z.agent_action_hint, madde).not.toBe("auto_proceed");
      expect(z.kaynaklar_durumu[z.kaynaklar_durumu.length - 1], madde).toEqual({ kaynak: "mevzuat_gov", durum: "erisilemedi", sebep: "ayristirma", toplam: null });
      expect(z.sorgu_yorumu.notlar.join("\n"), madde).toContain("madde_metin_siniri");
      expect(z.sorgu_yorumu.notlar.join("\n"), madde).not.toContain("hiçbir kaynakta bulunamadı");
    }
  });

  test("100 000 başlıktan sonraki madde: kaynak_erisilemedi(ayristirma), sonuc_yok değil; sınırın içindeki madde bulunur", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(cokMaddeli(MADDE_AZAMI_BASLIK + 10))));
    const ileride = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: String(MADDE_AZAMI_BASLIK + 5), depth: "full" }, d.ctx));
    expect(ileride.durum).toBe("kaynak_erisilemedi");
    expect(ileride.sebep).toBe("ayristirma");
    expect(ileride.sorgu_yorumu.notlar.join("\n")).toContain("madde_baslik_siniri");
    // `mevzuatDuzeni` ağacında 99. madde yok: gov metninden ayıklanır
    const sinirIci = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(sinirIci.durum).toBe("sonuc_var"); // 99. madde sınırın içinde ve metinde var (MADDE 99- x99)
    expect(sinirIci.belgeler[0]!.metin).toBe("MADDE 99- x99");
    const icerde = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: String(MADDE_AZAMI_BASLIK), depth: "full" }, d.ctx));
    expect(icerde.durum).toBe("sonuc_var");
    expect(icerde.belgeler[0]!.metin).toBe(`MADDE ${MADDE_AZAMI_BASLIK}- x${MADDE_AZAMI_BASLIK}`);
  });

  test("sınırın içindeki tam tarama: olmayan madde yine kanıtlı sonuc_yok olabilir (sınır yalnız aşıldığında devreye girer)", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN_METNI)));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "99", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("siniri");
  });

  test("mevzuat_no ve tr_uri: baştaki sıfırlar atıldıktan sonra 9 haneden uzun kanun numarası Türkçe girdi hatasıdır; kaynağa gidilmez", async () => {
    for (const girdi of [
      { mevzuat_no: "1234567890" },
      { mevzuat_no: "999999999999" },
      { tr_uri: "tr://kanun/1234567890" },
      { tr_uri: "tr://kanun/1234567890/m5" },
      { tr_uri: `tr://kanun/${"9".repeat(40)}` },
      { mevzuat_no: "6698", tr_uri: "tr://kanun/1234567890" },
    ]) {
      const d = yeniDuzen();
      const metin = hataMetni(await mevzuatGetir(girdi, d.ctx));
      expect(metin, JSON.stringify(girdi)).toMatch(/^Geçersiz girdi: .*9 hane/);
      expect(d.bekci.cagrilar, JSON.stringify(girdi)).toEqual([]);
    }
  });

  test("9 haneli (ve sıfır dolgulu) kanun numarası kabul edilir: Bedesten'e normalleşmiş numarayla sorulur", async () => {
    for (const girdi of ["123456789", "0123456789", "000123456789"]) {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", arama([]));
      zarfOku(await mevzuatGetir({ mevzuat_no: girdi }, d.ctx));
      const cagrilar = d.bekci.kaynaga("bedesten", "mevzuat_ara");
      expect(cagrilar, girdi).toHaveLength(1);
      expect(cagrilar[0]!.govde, girdi).toMatchObject({ mevzuat_no: "123456789" });
    }
  });
});

// --- Task 6: yönetmelik, tebliğ, CBK ve KHK çözücüsü ---------------------------------------------------------------------------------

type OlculenArama = { arama: Record<string, { data: { mevzuatList: Record<string, any>[] } }> };
const OLCULEN = JSON.parse(readFileSync(join(KOK, "gateway", "test", "kaynak", "olculen", "bedesten-mevzuat-turleri.json"), "utf-8")) as OlculenArama;

/** Ölçülen Bedesten yanıtının (docs/olcum/2026-12-mevzuat-turleri.json) ilk kaydından adaptörün üreteceği künye. */
function olculenKunye(kod: string, o: Partial<MevzuatKunye> = {}): MevzuatKunye {
  const ham = OLCULEN.arama[kod]!.data.mevzuatList[0]!;
  const rg = ham["resmiGazeteTarihi"] as string | null;
  return bedestenMevzuat(String(ham["mevzuatId"]), String(ham["mevzuatNo"]), ham["mevzuatAdi"] as string, {
    tur: (ham["mevzuatTur"] as { name: string }).name,
    tertip: String(ham["mevzuatTertip"]),
    rg_tarihi: rg === null ? null : rg.slice(0, 10),
    rg_sayisi: ham["resmiGazeteSayisi"] as string,
    tr_uri: null, // Kanun dışı türlerde künye adresi yok
    ...o,
  });
}

const YONETMELIK_METNI = [
  "SENTETİK YÖNETMELİK",
  "BİRİNCİ BÖLÜM",
  "MADDE 1 – (1) Birinci madde.",
  "MADDE 2 – (1) İkinci madde.",
  "MADDE 3 – (1) Üçüncü madde, birinci fıkra.\n(2) Üçüncü madde, ikinci fıkra.",
  "MADDE 4 – (1) Dördüncü madde.",
].join("\n");

/** Bedesten araması ve madde ağacı (1–4) sağlıklı; madde metni servisi `maddeGetir` (varsayılan 404), tam metin 404. */
function yonetmelikDuzeni(d: Duzen, kunye: MevzuatKunye, o: { maddeGetir?: CagriSonucu } = {}): void {
  d.bekci
    .yanit("bedesten", "mevzuat_ara", arama([kunye]))
    .yanit("bedesten", "madde_agaci", arama([maddeDugumu("B1", null, "Birinci Bölüm", [1, 2, 3, 4].map((n) => maddeDugumu(`y${n}`, String(n), `Madde ${n}`)))]))
    .yanit("bedesten", "madde_getir", o.maddeGetir ?? hata("http_404", "belge_servisi"))
    .yanit("bedesten", "mevzuat_metni", hata("http_404", "belge_servisi"));
}

describe("mevzuat_getir: yönetmelik, tebliğ, CBK, KHK (Task 6)", () => {
  test("mevzuat_getir_yonetmelik_cozer: ölçülen KKY künyesi, tür kodlarıyla arama, madde ağacı ve madde_getir", async () => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("KKY"), { maddeGetir: belgeYaniti(await belgeUret("MADDE 3 – (1) Üçüncü madde, Bedesten'den.")) });
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293/m3", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler).toHaveLength(1);
    expect(z.belgeler[0]!.metin).toContain("Bedesten'den");
    expect(z.belgeler[0]!.kunye).toMatchObject({ tip: "mevzuat", kimlik: "bedesten_mevzuat:353345", mevzuat_no: "46293", tur: "KKY", tr_uri: null });
    expect(z.uyari).toEqual(["metin_eski_olabilir"]); // kaynak kurum yönetmeliklerini güncel tutmuyor (F7); metin de listeden
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://yonetmelik/46293/m3");
    // numara tür kodlarıyla birlikte sorulur (aynı numara başka türlerde de bulunabilir)
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toEqual({ mevzuat_no: "46293", turler: ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"], sayfa: 1, boyut: 20 });
    expect(birlikte(d.bekci.sira)).toEqual(govlaBirlikte(DUGUM_YOLU));
    expect(d.bekci.kaynaga("bedesten", "madde_getir")[0]!.govde).toEqual({ madde_id: "y3" });
  });

  test.each([
    ["tr://yonetmelik/46293/m3", "KKY", ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"], "46293"],
    ["tr://yonetmelik/46278/m3", "UY", ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"], "46278"],
    ["tr://yonetmelik/1134/m3", "CB_YONETMELIK", ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"], "1134"],
    ["tr://yonetmelik/20112226/m3", "YONETMELIK", ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"], "20112226"],
    ["tr://teblig/46269/m3", "TEBLIGLER", ["TEBLIGLER"], "46269"],
    ["tr://cbk/1/m3", "CB_KARARNAME", ["CB_KARARNAME", "MULGA"], "1"], // mülga kaydı aynı aramada görünür (F5)
    ["tr://khk/375/m3", "KHK", ["KHK", "MULGA"], "375"],
  ])("%s: ölçülen %s künyesi çözülür, arama tür kodlarıyla %j yapılır", async (uri, kod, kodlar, no) => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye(kod), { maddeGetir: belgeYaniti(await belgeUret("MADDE 3 – (1) Sentetik üçüncü madde.")) });
    const z = zarfOku(await mevzuatGetir({ tr_uri: uri, depth: "full" }, d.ctx));
    expect(z.durum, uri).toBe("sonuc_var");
    expect(z.belgeler[0]!.kunye).toMatchObject({ mevzuat_no: no, tur: kod });
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toEqual({ mevzuat_no: no, turler: kodlar, sayfa: 1, boyut: 20 });
    expect(z.sorgu_yorumu.notlar).toContain(`madde_tr_uri: ${uri}`);
  });

  describe("adresin fıkra ve bent eki (…/m3/f1/b-ç)", () => {
    const BENTLI = "MADDE 3 – (1) Şunlar:\na) Bir,\nb) İki,\nc) Üç,\nç) Dört.\n(2) İkinci fıkra.";
    test.each([
      ["tr://yonetmelik/46293/m3", "KKY"],
      ["tr://teblig/46269/m3", "TEBLIGLER"],
      ["tr://cbk/1/m3", "CB_KARARNAME"],
      ["tr://khk/375/m3", "KHK"],
    ])("%s: ek kanundaki gibi işlenir, yanıttaki adres madde düzeyinde kalır", async (taban, kod) => {
      const sor = async (ek: string): Promise<Zarf> => {
        const d = yeniDuzen();
        yonetmelikDuzeni(d, olculenKunye(kod), { maddeGetir: belgeYaniti(await belgeUret(BENTLI)) });
        return zarfOku(await mevzuatGetir({ tr_uri: taban + ek, depth: "full" }, d.ctx));
      };
      const [duz, fikra, bent, katli, yok] = [await sor(""), await sor("/f2"), await sor("/f1/b-ç"), await sor("/f1/b-c"), await sor("/f3")];
      expect([fikra.durum, fikra.uyari]).toEqual(["sonuc_var", duz.uyari]);
      expect(fikra.sorgu_yorumu.notlar).toContain("fıkra 2: «(2) İkinci fıkra.»");
      expect(bent.uyari).toEqual(duz.uyari);
      expect(bent.sorgu_yorumu.notlar).toContain("fıkra 1, bent ç: «ç) Dört.»");
      expect(katli.uyari).toEqual([...duz.uyari, "fikra_duzeyi_desteklenmiyor"]);
      expect(yok.uyari).toContain("fikra_yok");
      for (const z of [fikra, bent, katli, yok]) {
        expect(z.belgeler).toEqual(duz.belgeler);
        expect(z.sorgu_yorumu.notlar).toContain(`madde_tr_uri: ${taban}`);
      }
    });

    test("ek, fikra alanıyla aynı hedefi verir; çelişirse girdi hatasıdır", () => {
      for (const tur of ["yonetmelik", "teblig", "cbk", "khk", "mulga"]) for (const madde of ["m6", "gecici-m2", "m5-a"]) expect(hedefCoz({ tr_uri: `tr://${tur}/20480/${madde}/f2` } as never)).toEqual(hedefCoz({ tr_uri: `tr://${tur}/20480/${madde}`, fikra: 2 } as never));
      expect(hedefCoz({ tr_uri: "tr://yonetmelik/20480/m4/f1/b-ç" } as never)).toEqual({ tur: "yonetmelik", no: "20480", madde: "4", fikra: 1, bent: "ç" });
      expect(() => hedefCoz({ tr_uri: "tr://yonetmelik/20480/m6/f2", fikra: 3 } as never)).toThrow("fikra ile tr_uri çelişiyor");
      expect(() => hedefCoz({ tr_uri: "tr://yonetmelik/20480/m6/f2", madde: "7" } as never)).toThrow("madde ile tr_uri çelişiyor");
    });

    test.each(["yonetmelik/20480/f2", "yonetmelik/20480/m6/b-c", "yonetmelik/20480/m6/f2/", "yonetmelik/20480/m6/f2/b-", "yonetmelik/20480/m6/f2/b-Ç", "yonetmelik/20480/M6/f2", "yonetmelik/20480/m6/f2?x=1", "yonetmelik//m6/f2", "uydurma/20480/m6/f2", "kurul/kvkk/2020-1/f2", "rg/2025-05-24/5/f1"])(
      "tr://%s yine geçerli bir adres değildir",
      (adres) => {
        expect(() => hedefCoz({ tr_uri: `tr://${adres}` } as never)).toThrow("geçerli bir tr:// adresi değil");
      },
    );

    test("tur30: bozuk rg adresinde hata rg biçimini de gösterir; rg adresi metni açan araca gönderilir", () => {
      for (const adres of ["tr://rg/2026-12-19", "tr://rg/2026-12-19/2/", "tr://rg/2026-12-19/m1/2"]) expect(() => hedefCoz({ tr_uri: adres } as never), adres).toThrow("tr://rg/<gün>/<sıra> (mükerrerde tr://rg/<gün>/M1/<sıra>)");
      expect(() => hedefCoz({ tr_uri: "tr://rg/2026-12-19/2" } as never)).toThrow("metnini mevzuat_getir(tr_uri) açar");
    });

    test("ek yalnız mevzuat_getir girdisindedir: dilbilgisi tanımaz, mevzuat_tarihce yine reddeder", () => {
      expect(ayristir("tr://yonetmelik/20480/m6/f2")).toBeNull();
      expect(() => kanunHedefi({ tr_uri: "tr://yonetmelik/20480/m6/f2" })).toThrow("yalnız kanunlar");
    });
  });

  test("madde olmadan bütün metin: mevzuat_metni; adres tr://<tur>/<no> ve mevzuat_no ile birlikte verilebilir", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([olculenKunye("TEBLIGLER")])).yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("SENTETİK TEBLİĞ\nMADDE 1 – Amaç.")));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://teblig/46269", mevzuat_no: "46269", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toContain("SENTETİK TEBLİĞ");
    expect(birlikte(d.bekci.sira)).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/metin"]);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_metni")[0]!.govde).toEqual({ mevzuat_id: "353343" });
  });

  test("ada ayraçsız yapışan dipnot numarası gösterilmez: aramada, belgenin künyesinde, içindekiler satırında", async () => {
    const [d, ad] = [yeniDuzen(), "SENTETİK USULLER YÖNETMELİĞİ"];
    yonetmelikDuzeni(d, olculenKunye("KKY", { ad: `${ad}1` }));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(`${ad}1\nMADDE 1 – (1) Bir.\nMADDE 2 – (1) İki.`)));
    const arananlar = zarfOku(await mevzuatAra({ ifade: "sentetik usuller yönetmeliği" }, d.ctx));
    expect(arananlar.sonuclar.map((s) => (s as MevzuatKunye).ad)).toEqual([ad]);
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293", depth: "skeleton" }, d.ctx));
    expect((z.belgeler[0]!.kunye as MevzuatKunye).ad).toBe(ad);
    expect(z.belgeler[0]!.metin).toContain(`Künye: ${ad} (`);
  });

  test("harfli madde: yönetmelikte madde \"5/A\" ağaçtaki 5/A düğümünü seçer (5 değil), madde_tr_uri m5-a olur", async () => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("KKY"), { maddeGetir: belgeYaniti(await belgeUret("MADDE 5/A – (1) Sentetik harfli madde.")) });
    d.bekci.yanit(
      "bedesten",
      "madde_agaci",
      arama([maddeDugumu("B1", null, "Birinci Bölüm", [maddeDugumu("y5", "5", "Madde 5"), maddeDugumu("y5a", "5/A", "Madde 5/A"), maddeDugumu("y6", "6", "Madde 6")])]),
    );
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293", madde: "5/A", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toContain("harfli madde");
    expect(d.bekci.kaynaga("bedesten", "madde_getir")[0]!.govde).toEqual({ madde_id: "y5a" });
    expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://yonetmelik/46293/m5-a");
    expect(z.sorgu_yorumu.maddeler).toEqual(["5/A"]);
  });

  test("fıkra istenirse madde metninin tamamı döner, fıkranın metni notta yazar; olmayan fıkrada metnin eski olabildiği de söylenir (kanunla aynı)", async () => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("CB_KARARNAME"), { maddeGetir: belgeYaniti(await belgeUret("MADDE 3 – (1) Birinci fıkra.\n(2) İkinci fıkra.")) });
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://cbk/1/m3", fikra: 2, depth: "full" }, d.ctx));
    expect(z.uyari).not.toContain("fikra_duzeyi_desteklenmiyor");
    expect(z.sorgu_yorumu.notlar).toContain("fıkra 2: «(2) İkinci fıkra.»");
    expect(z.belgeler[0]!.metin).toContain("(1) Birinci fıkra.");
    // Madde listesinden gelen metin eski olabilir: orada olmayan fıkra sonradan eklenmiş olabilir.
    const yok = zarfOku(await mevzuatGetir({ tr_uri: "tr://cbk/1/m3", fikra: 3, depth: "full" }, d.ctx));
    expect(yok.uyari).toEqual(expect.arrayContaining(["metin_eski_olabilir", "fikra_yok"]));
    expect(yok.sorgu_yorumu.notlar).toContain("madde 3 metninde fıkra 3 yok: maddenin son fıkrası 2; dönen metin güncel olmayabilir, sonradan eklenmiş olabilir");
  });

  test("numara başka türde bulunursa o kayıt seçilmez: yanıtta yalnız Kanun 375 varsa tr://khk/375 sonuc_yok", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("K375", "375", "Sentetik Kanun 375")])); // süzgeç yok sayılsa bile Kanun KHK sayılmaz
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://khk/375/m5" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/375 numaralı kanun hükmünde kararname bulunamadı \(KHK, MULGA türlerinde arandı\)/);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
  });

  test("KHK 375 ile Kanun 375 aynı yanıtta: tr://khk/375 KHK'yı, tr://kanun/375 Kanun'u seçer", async () => {
    const khk = olculenKunye("KHK");
    const kanun = bedestenMevzuat("K375", "375", "Sentetik Kanun 375");
    for (const [uri, beklenen] of [
      ["tr://khk/375", khk.kimlik],
      ["tr://kanun/375", kanun.kimlik],
    ] as const) {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", arama([kanun, khk])).yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("Sentetik metin.")));
      const z = zarfOku(await mevzuatGetir({ tr_uri: uri, depth: "full" }, d.ctx));
      expect(z.durum, uri).toBe("sonuc_var");
      expect((z.belgeler[0]!.kunye as { kimlik: string }).kimlik, uri).toBe(beklenen);
      expect(z.uyari, uri).toEqual([]);
    }
  });

  test("birden çok yönetmelik türü aynı numarayı taşırsa ilki kullanılır, eslesme_belirsiz uyarısı ve not verilir", async () => {
    const d = yeniDuzen();
    const kky = olculenKunye("KKY");
    const cb = olculenKunye("CB_YONETMELIK", { mevzuat_no: kky.mevzuat_no });
    d.bekci
      .yanit("bedesten", "mevzuat_ara", arama([kky, cb]))
      .yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("SENTETİK YÖNETMELİK METNİ.")));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect((z.belgeler[0]!.kunye as { kimlik: string }).kimlik).toBe(kky.kimlik);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/46293 numarasını 2 yönetmelik taşıyor: «[^»]+» \(KKY; dönen metin\); «[^»]+» \(CB_YONETMELIK; bakılmadı; https:[^)]+\)/);
  });

  test("Bedesten'de kayıt yoksa sonuc_yok (sağlıklı, tam sayfa); not tür adını ve aranan kodları söyler", async () => {
    const d = yeniDuzen();
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://teblig/99999999" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/99999999 numaralı tebliğ bulunamadı \(TEBLIGLER türlerinde arandı\)/);
  });

  test.each([["kky"], ["Kky"], ["7"]])("künye türü %j (küçük harf ya da sayısal kod) KKY sayılır: kayıt seçilir, mevzuat.gov.tr yedeği sayısal kodla çağrılır", async (tur) => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("KKY", { tur }));
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(YONETMELIK_METNI)));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293/m3", depth: "full" }, d.ctx));
    expect(z.durum, tur).toBe("sonuc_var");
    expect((z.belgeler[0]!.kunye as { kimlik: string }).kimlik, tur).toBe("bedesten_mevzuat:353345");
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")[0]!.govde, tur).toEqual({ tur: 7, no: "46293", tertip: "5" });
  });

  test("numarası eşleşen kaydın türü okunamadıysa (tur boş) sonuc_yok DEĞİL: kaynak_erisilemedi/indeks_yok + eslesme_belirsiz + not; sonraki adım çağrılmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([olculenKunye("KKY", { tur: "" })]));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293/m3" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/46293 numaralı 1 kayıt var ama türleri okunamadı \(bedesten_mevzuat:353345\): yönetmelik olup olmadıkları söylenemez/);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
  });

  test("türü okunamayan kaydın numarası farklıysa hedefle ilgisi yoktur: Kanun 375 ve numarası 999 olan okunamayan kayıt varken tr://khk/375 yine sonuc_yok", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("K375", "375", "Sentetik Kanun 375"), olculenKunye("KKY", { tur: "", mevzuat_no: "999" })]));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://khk/375/m5" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok"); // okunamayan kaydın numarası farklı: hedefle ilgisi yok
    expect(z.uyari).not.toContain("eslesme_belirsiz");
  });

  test("Bedesten madde_getir 404 ise mevzuat.gov.tr yedeği künye koordinatlarıyla denenir (başlık araması YOK), madde ayıklanır", async () => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("KKY"));
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(YONETMELIK_METNI)));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293/m3", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toBe("MADDE 3 – (1) Üçüncü madde, birinci fıkra.\n(2) Üçüncü madde, ikinci fıkra.");
    expect(z.uyari).toContain("bedesten_metin_servisi_yok");
    expect(z.uyari).toContain("eslesme_belirsiz"); // sayfada yönetmeliğin adı yok
    expect(birlikte(d.bekci.sira)).toEqual(govlaBirlikte(DUGUM_YOLU)); // Bedesten'in metniyle birlikte istendi, ikinci kez istenmez
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")[0]!.govde).toEqual({ tur: 7, no: "46293", tertip: "5" }); // KKY = 7 (ölçülen sözlük), tertip künyeden
    expect(d.bekci.kaynaga("mevzuat_gov", "ara")).toEqual([]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/künye koordinatlarıyla denendi \(mevzuat_gov:7\.5\.46293\)/);
  });

  test.each([
    ["tr://teblig/46269/m3", "TEBLIGLER", { tur: 9, no: "46269", tertip: "5" }],
    ["tr://cbk/1/m3", "CB_KARARNAME", { tur: 19, no: "1", tertip: "5" }],
    ["tr://khk/375/m3", "KHK", { tur: 4, no: "375", tertip: "5" }],
    ["tr://yonetmelik/46278/m3", "UY", { tur: 8, no: "46278", tertip: "5" }],
    ["tr://yonetmelik/1134/m3", "CB_YONETMELIK", { tur: 21, no: "1134", tertip: "5" }],
  ])("%s: mevzuat.gov.tr yedeği %s türünün sayısal koduyla çağrılır", async (uri, kod, govde) => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye(kod));
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(YONETMELIK_METNI)));
    const z = zarfOku(await mevzuatGetir({ tr_uri: uri, depth: "full" }, d.ctx));
    expect(z.durum, uri).toBe("sonuc_var");
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")[0]!.govde).toEqual(govde);
  });

  test("madde Bedesten ağacında ve mevzuat.gov.tr metninde yoksa kanıtlı sonuc_yok (iki kaynak); eslesme_belirsiz eklenir", async () => {
    const d = yeniDuzen();
    const kunye = olculenKunye("KKY");
    yonetmelikDuzeni(d, kunye);
    // Sayfanın başlığı künyenin adıdır; altında ikinci bir yönetmelik adı dursaydı sayfa başka belge sayılırdı (`ayniMevzuatMi`).
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(YONETMELIK_METNI.replace("SENTETİK YÖNETMELİK", () => kunye.ad))));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293/m9" }, d.ctx));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(d.bekci.kaynaga("bedesten", "madde_getir")).toEqual([]); // ağaçta yok: madde_getir çağrılmaz
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")).toHaveLength(1);
  });

  // mevzuat.gov.tr `metin` numara sınırı (9 hane) BU PROJENİN istek sözleşmesinin sınırıdır (isci.schema.json `metin.no`), kaynağın ölçülmüş sınırı değil; ölçülen en uzun yönetmelik numarası 9 haneli.
  test.each([
    ["6 haneli (sınırın içinde)", "123456", "YONETMELIK", 3],
    ["7 haneli", "1234567", "KKY", 7],
    ["8 haneli (ölçülen Bakanlar Kurulu yönetmeliği)", "20112226", "YONETMELIK", 3],
    ["9 haneli (Bedesten'de görülen, sınır)", "200915478", "YONETMELIK", 3],
  ])("%s numara %s: mevzuat.gov.tr yedeği künye koordinatlarıyla denenir (sözleşme 9 haneye kadar kabul eder)", async (_ad, no, kod, turId) => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye(kod, { mevzuat_no: no }));
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(YONETMELIK_METNI)));
    const z = zarfOku(await mevzuatGetir({ tr_uri: `tr://yonetmelik/${no}/m3`, depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("bedesten_metin_servisi_yok");
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")[0]!.govde).toEqual({ tur: turId, no, tertip: "5" });
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(new RegExp(`künye koordinatlarıyla denendi \\(mevzuat_gov:${turId}\\.5\\.${no}\\)`));
  });

  test("baştaki sıfırlı 9 haneli numara normalleşir: yedek normalleşmiş numarayla denenir", async () => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("YONETMELIK", { mevzuat_no: "20112226" }));
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(YONETMELIK_METNI)));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/020112226/m3", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")[0]!.govde).toEqual({ tur: 3, no: "20112226", tertip: "5" });
  });

  describe("govYedekKoordinati: kanun dışı türlerin mevzuat.gov.tr yedeği için künye koordinatı", () => {
    test.each([
      ["YONETMELIK", "5", "20112226", "mevzuat_gov:3.5.20112226"],
      ["KKY", "5", "46293", "mevzuat_gov:7.5.46293"],
      ["kky", "5", "46293", "mevzuat_gov:7.5.46293"], // küçük harf
      ["7", "5", "46293", "mevzuat_gov:7.5.46293"], // sayısal kod
      ["UY", "05", "46278", "mevzuat_gov:8.05.46278"],
      ["TEBLIGLER", "5", "200915478", "mevzuat_gov:9.5.200915478"], // 9 hane: sınır
      ["CB_KARARNAME", "5", "1", "mevzuat_gov:19.5.1"],
    ])("tür %j, tertip %j, numara %j → %s", (tur, tertip, no, kimlik) => {
      expect(govYedekKoordinati(tur, tertip, no)).toEqual({ kimlik });
    });

    test("10 haneli numara denenmez: engel notu sınırın bu projenin sözleşmesinden geldiğini söyler (mevzuat.gov.tr'nin değil)", () => {
      const k = govYedekKoordinati("YONETMELIK", "5", "1234567890");
      expect(k).toEqual({ engeller: [expect.stringMatching(/^numara 9 haneyi aşıyor \(bu sınır mevzuat\.gov\.tr'nin değil, bu projenin metin istek sözleşmesinindir: isci\.schema\.json metin\.no\)$/)] });
    });

    test.each([
      [["YOK", "5", "46293"], ["künyede tanınan bir tür kodu yok"]],
      [["", "5", "46293"], ["künyede tanınan bir tür kodu yok"]],
      [["KKY", null, "46293"], ["künyede geçerli tertip yok"]],
      [["KKY", "123", "46293"], ["künyede geçerli tertip yok"]],
      [["KKY", "x", "46293"], ["künyede geçerli tertip yok"]],
    ] as const)("%j → engel %j", ([tur, tertip, no], engeller) => {
      expect(govYedekKoordinati(tur, tertip, no)).toEqual({ engeller });
    });

    test("engeller birikir: tür, tertip ve numara birlikte kusurluysa üçü de söylenir", () => {
      const k = govYedekKoordinati("YOK", null, "1234567890");
      expect("engeller" in k && k.engeller).toHaveLength(3);
    });
  });

  test("Bedesten tam metni alınamadı ve künyede tertip yok: mevzuat.gov.tr yedeği denenmez; ağaçta olmayan madde için yokluk söylenmez (hiçbir metin taranmadı)", async () => {
    const d = yeniDuzen();
    yonetmelikDuzeni(d, olculenKunye("TEBLIGLER", { tertip: null }));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://teblig/46269/m9" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("http_404"); // mevzuat_metni
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
  });

  test("Bedesten araması hatalıysa kaynak_erisilemedi; not koordinatların Bedesten'den geldiğini söyler", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", hata("tr_isci_cevrimdisi"));
    const z = zarfOku(await mevzuatGetir({ tr_uri: "tr://khk/375" }, d.ctx));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("tr_isci_cevrimdisi");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/kanun hükmünde kararname koordinatları/);
  });

  test("geriye uyum: Kanun isteği tür süzgeci taşımaz (eski gövde aynen); tr://kanun ve mevzuat_no yolları değişmez", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", depth: "full" }, d.ctx));
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toEqual({ mevzuat_no: "6698", sayfa: 1, boyut: 20 });
  });

  test("mevzuat_no tek başına Kanun numarasıdır; tr_uri yönetmelik numarasıyla çelişen mevzuat_no girdi hatasıdır, aynısı kabul edilir", async () => {
    const d = yeniDuzen();
    expect(hataMetni(await mevzuatGetir({ mevzuat_no: "1", tr_uri: "tr://yonetmelik/46293" }, d.ctx))).toMatch(/çelişiyor/);
    expect(hataMetni(await mevzuatGetir({ tr_uri: "tr://yonetmelik/46293/m3", madde: "4" }, d.ctx))).toMatch(/madde ile tr_uri çelişiyor/);
    expect(d.bekci.cagrilar).toEqual([]);
    yonetmelikDuzeni(d, olculenKunye("KKY"), { maddeGetir: belgeYaniti(await belgeUret("MADDE 3 – Sentetik.")) });
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "46293", tr_uri: "tr://yonetmelik/46293/m3", madde: "3", depth: "full" }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
  });

  test("baştaki sıfırlı numara normalleştirilir; 9 haneden uzun numara Türkçe girdi hatasıdır (kanunla aynı sınır)", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([]));
    zarfOku(await mevzuatGetir({ tr_uri: "tr://yonetmelik/0046293" }, d.ctx));
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ mevzuat_no: "46293" });
    const d2 = yeniDuzen();
    expect(hataMetni(await mevzuatGetir({ tr_uri: "tr://khk/1234567890" }, d2.ctx))).toMatch(/9 hane/);
    expect(d2.bekci.cagrilar).toEqual([]);
  });

  test("tr://{+yol} kaynağı: yonetmelik/teblig/cbk/khk adresleri mevzuat_getir zincirine gider (kaynak_aktif_degil değil)", async () => {
    for (const [uri, kod] of [
      ["tr://yonetmelik/46293/m3", "KKY"],
      ["tr://teblig/46269", "TEBLIGLER"],
      ["tr://cbk/1/m3", "CB_KARARNAME"],
      ["tr://khk/375", "KHK"],
    ] as const) {
      const d = yeniDuzen();
      yonetmelikDuzeni(d, olculenKunye(kod), { maddeGetir: belgeYaniti(await belgeUret("MADDE 3 – Sentetik metin.")) });
      d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("Sentetik metin.")));
      const z = await trKaynaginiOku(uri, d.ctx);
      expect(Zarf.safeParse(z).success, uri).toBe(true);
      expect(z.durum, uri).toBe("sonuc_var");
      expect(d.bekci.kaynaga("bedesten", "mevzuat_ara"), uri).toHaveLength(1);
    }
  });
});

// ===========================================================================================================================
// madde ağaçtan alınamıyorsa kanunun tam metninden ayıklanır (F2, F3; docs/olcum/2026-12-22-bedesten-madde-agaci.md)
// ===========================================================================================================================

/** Ölçülen yapı: kenar başlığı `MADDE N` satırının üstündedir; harfli, mükerrer, ek ve geçici maddeler yalnız metinde vardır. */
const TAM_METIN = [
  "SENTETİK KANUN",
  "Erişimin engellenmesi",
  "MADDE 8- (1) Sekizinci madde.",
  "Gecikmesinde sakınca bulunan hâller",
  "MADDE 8/A- (Ek: 27/3/2015-6639/29 md.) (1) Harfli madde, birinci fıkra.\n(2) Harfli madde, ikinci fıkra.",
  "İdari yaptırımlar",
  "MADDE 9- (1) Dokuzuncu madde.",
  "Mükerrer Madde 9- (1) Mükerrer madde.",
  "Son hükümler[4]",
  "MADDE 10- (1) Onuncu madde.",
  "EK MADDE 1- (1) Ek madde.",
].join("\n");
const M8A = "Gecikmesinde sakınca bulunan hâller\nMADDE 8/A- (Ek: 27/3/2015-6639/29 md.) (1) Harfli madde, birinci fıkra.\n(2) Harfli madde, ikinci fıkra.";
const M9 = "İdari yaptırımlar\nMADDE 9- (1) Dokuzuncu madde.";
const AYIKLAMA_NOTU = "madde, kanunun tam metninden ayıklandı";

/** Ağacın ölçülen hâli: yalnız düz numaralı maddeler (`Madde No: <no>[ - <kenar başlığı>]`) ve boş «Diğer Bilgiler» bölümü. */
const DUZ_AGAC = arama([
  maddeDugumu("k8", "8", "Madde No: 8 - Erişimin engellenmesi"),
  maddeDugumu("k9", "9", "Madde No: 9 - İdari yaptırımlar"),
  maddeDugumu("k10", "10", "Madde No: 10 - Son hükümler"),
  maddeDugumu("kd", null, "Diğer Bilgiler"),
]);

/** Bedesten araması ve ağacı sağlıklı, tek madde servisi 404; tam metin `metin` (`null`: o da 404). mevzuat.gov.tr'de aynı kanun vardır. */
async function tamMetinDuzeni(metin: string | null = TAM_METIN, agac: CagriSonucu = DUZ_AGAC): Promise<Duzen> {
  const d = yeniDuzen();
  mevzuatDuzeni(d);
  d.bekci.yanit("bedesten", "madde_agaci", agac).yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(TAM_METIN.replaceAll("madde", "gov maddesi"))));
  if (metin !== null) d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti({ ...(await belgeUret(metin)), ham_b64: null }));
  return d;
}
const maddeIste = async (d: Duzen, madde: string, o: Record<string, unknown> = {}): Promise<Zarf> => zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde, depth: "full", ...o }, d.ctx));
const adimlar = (z: Zarf): string[] => z.kaynaklar_durumu.map((k) => `${k.kaynak}:${k.sebep ?? k.durum}`);

test("mevzuat_getir: maddenin son satırı çok uzunsa kenar başlığı aranırken süre karesel artmaz", async () => {
  const uzun = `X${"[1]".repeat(25_000)};`;
  const d = await tamMetinDuzeni(`MADDE 1 – (1) Bir.\n${uzun}\nMADDE 2 – (1) İki.\nMADDE 3 – (1) Üç.`);
  const bas = performance.now();
  expect((await maddeIste(d, "1")).belgeler[0]!.metin).toContain("[1][1]");
  expect(performance.now() - bas).toBeLessThan(1_500);
});

describe("mevzuat_getir: ağaçta eski baskıları da olan madde (F1; ölçülen 213 ağacı)", () => {
  test("m.344 ve m.116 için adaptörün verdiği ağaçta yürürlükteki düğüm istenir, belgede ilk sıradaki eski baskı değil", async () => {
    const olculen = JSON.parse(readFileSync(join(KOK, "gateway", "test", "kaynak", "olculen", "bedesten-madde-agaci.json"), "utf-8")) as { guncel: Record<string, string>; yanit: unknown };
    const agac = await maddeAgaci(istemciYap("bedesten", [jsonYanit(olculen.yanit)]).istemci, { mevzuat_id: "103006" });
    for (const [madde, dugum] of Object.entries(olculen.guncel)) {
      const d = yeniDuzen();
      mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret(`Madde ${madde} – Sentetik.`)) });
      d.bekci.yanit("bedesten", "madde_agaci", { tamam: true, veri: agac });
      const z = await maddeIste(d, madde);
      expect(d.bekci.kaynaga("bedesten", "madde_getir").map((c) => c.govde), madde).toEqual([{ madde_id: dugum }]);
      expect([z.durum, z.uyari, z.agent_action_hint], madde).toEqual(["sonuc_var", ["metin_eski_olabilir"], "proceed_with_caveat"]); // düğüm: tam metin alınamadı
    }
  });
});

/** Ölçülen iki ikiz biçimi: metnin sonuna eklenmiş değişiklik kanununun maddesi (Anayasa m.35) ve harfsiz numarayla gelen harfli madde (HMK 183/A). */
const IKIZLI_METIN = [
  "SENTETİK KANUN",
  "Mülkiyet hakkı",
  "Madde 35 – Herkes, mülkiyet ve miras haklarına sahiptir.",
  "Maddi hataların düzeltilmesi",
  "MADDE 183- (1) Açık yazı hataları düzeltilebilir.",
  "Toplu mahkemelerde tahkikat",
  "MADDE 183/A- (Ek:22/7/2020-7251/19 md.) (1) Tahkikat heyetçe yürütülür.",
  "Madde 184 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
  "1- 23/7/1995 tarihli ve 4121 sayılı Kanunun hükmüdür.",
  "Madde 35- Bu Kanun yayımı tarihinde yürürlüğe girer ve halkoylamasına sunulması hâlinde tümüyle oylanır.",
].join("\n");
const IKIZLI_AGAC = arama([
  maddeDugumu("d35", "35", "Madde No: 35 - Mülkiyet hakkı"),
  maddeDugumu("d183", "183", "Madde No: 183 - Maddi hataların düzeltilmesi"),
  maddeDugumu("d183a", "183", "Madde No: 183 - Toplu mahkemelerde tahkikat"),
  maddeDugumu("d184", "184", "Madde No: 184"),
  maddeDugumu("kd", null, "Diğer Bilgiler", [maddeDugumu("d35ek", "35", "Madde No: 35")]),
]);

describe("mevzuat_getir: aynı baskıda aynı numarayı taşıyan iki düğüm (ölçülen: Anayasa m.35, HMK m.183)", () => {
  test.each([
    ["35", "Mülkiyet hakkı\nMadde 35 – Herkes, mülkiyet ve miras haklarına sahiptir.", "madde ağacında 35 numarasını 2 düğüm taşıyor: hangisinin istenen madde olduğu ağaçtan anlaşılmaz, düğüm kullanılmadı"],
    ["183", "Maddi hataların düzeltilmesi\nMADDE 183- (1) Açık yazı hataları düzeltilebilir.", "madde ağacında 183 numarasını 2 düğüm taşıyor: hangisinin istenen madde olduğu ağaçtan anlaşılmaz, düğüm kullanılmadı"],
    ["183/A", "Toplu mahkemelerde tahkikat\nMADDE 183/A- (Ek:22/7/2020-7251/19 md.) (1) Tahkikat heyetçe yürütülür.", "madde ağacında bu madde bulunamadı"],
  ])("m.%s tam metinden gelir, listeye bakılmaz; tam metin alınamadıysa düğümlerden biri seçilmez, mevzuat.gov.tr'ye gidilir", async (madde, metin, not) => {
    const d = await tamMetinDuzeni(IKIZLI_METIN, IKIZLI_AGAC);
    const z = await maddeIste(d, madde);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    expect([z.belgeler[0]!.metin, z.uyari, z.agent_action_hint]).toEqual([metin, [], "auto_proceed"]);

    const y = await tamMetinDuzeni(null, IKIZLI_AGAC);
    y.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(IKIZLI_METIN)));
    const g = await maddeIste(y, madde);
    expect(y.bekci.kaynaga("bedesten", "madde_getir")).toEqual([]);
    expect([g.belgeler[0]!.metin, g.uyari]).toEqual([metin, ["bedesten_metin_servisi_yok"]]);
    expect(g.sorgu_yorumu.notlar).toContain(not);
  });

  test("yalnız I/İ yazımıyla eşleşen numarayı iki düğüm taşıyorsa da düğüm seçilmez (41/I istendi, ağaçta iki 41/İ var)", async () => {
    const d = await tamMetinDuzeni(null, arama([maddeDugumu("d1", "41/İ", "Madde No: 41/İ"), maddeDugumu("d2", "41/İ", "Madde No: 41/İ")]));
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret("MADDE 41- a\nMADDE 41/İ- b\nMADDE 42- c")));
    const z = await maddeIste(d, "41/I");
    expect(d.bekci.kaynaga("bedesten", "madde_getir")).toEqual([]);
    expect(z.belgeler[0]!.metin).toBe("MADDE 41/İ- b");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("madde ağacında 41/I numarasını 2 düğüm taşıyor");
  });

  test("tarihi okunamayan yinelenen numara da belirsizdir: adaptörün verdiği ağaçla en eski düğüm istenmez, mevzuat.gov.tr'ye gidilir", async () => {
    const dugum = (id: string, tarih: string | null) => ({ children: [], maddeId: id, maddeNo: 9, maddeBaslik: "Madde No: 9 - İdari yaptırımlar", guncellemeTarihi: tarih });
    const kok = { children: [dugum("eski", "2008-01-01T00:00:00.000+00:00"), dugum("tarihsiz", null)], maddeId: "kok", guncellemeTarihi: "2026-07-01T06:30:31.000+00:00" };
    const agac = await maddeAgaci(istemciYap("bedesten", [jsonYanit({ data: kok, metadata: { FMTY: "SUCCESS", FMTE: "" } })]).istemci, { mevzuat_id: "104383" });
    const d = await tamMetinDuzeni(null, { tamam: true, veri: agac });
    const z = await maddeIste(d, "9");
    expect(d.bekci.kaynaga("bedesten", "madde_getir")).toEqual([]);
    expect(z.belgeler[0]!.metin).toBe("İdari yaptırımlar\nMADDE 9- (1) Dokuzuncu gov maddesi.");
  });

  // ÖLÇÜLDÜ (50 kanun): 21'inde düğümler madde sırasıyla gelmiyor. Sıra, düğümün yabancı olduğunu göstermez.
  test.each([
    ["6563", ["2", "4", "6", "1", "3"], "3"],
    ["213", ["28", "36", "44", "29", "35", "45"], "29"],
    ["5237", ["82", "83", "85", "84", "87"], "84"],
    ["1475", ["1", "14", "15", "111"], "111"], // toplu kaldırılmış maddelerin düğümü yok
  ])("ağaç sırasız ya da atlamalı gelse de tek düğümü olan madde düğümden gelir (%s)", async (_no, nolar, madde) => {
    const d = await tamMetinDuzeni(null, arama(nolar.map((n) => maddeDugumu(`k${n}`, n, `Madde No: ${n}`))));
    d.bekci.yanit("bedesten", "madde_getir", belgeYaniti(await belgeUret(`Madde ${madde} – Düğümün metni.`)));
    const z = await maddeIste(d, madde);
    expect(d.bekci.kaynaga("bedesten", "madde_getir").map((c) => c.govde)).toEqual([{ madde_id: `k${madde}` }]);
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
    expect([z.belgeler[0]!.metin, z.uyari, z.agent_action_hint]).toEqual([`Madde ${madde} – Düğümün metni.`, ["metin_eski_olabilir"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("başka bir düzenleme");
  });

  // 2 sayılı CBK'nın metnine 71 başka kararname maddesi eklenmiştir; ağacında yalnız kendi 17 maddesi vardır (ölçüldü; 3160 m.50 de böyle). Ağaçta bulunmayan maddeyi tam metin yargılar (`siraDisi`).
  test("metne eklenmiş başka düzenlemenin maddesi ağaçta yoktur: tam metinden, eslesme_belirsiz ile gelir (2 sayılı CBK m.18)", async () => {
    const metin = ["SENTETİK KARARNAME", ...Array.from({ length: 16 }, (_, i) => `MADDE ${i + 1} – (1) Madde ${i + 1}.`), "MADDE 17 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", "MADDE 5- Ekli 5.", "MADDE 18- Ekli listede yer alan kadrolar ihdas edilmiştir."].join("\n");
    const d = await tamMetinDuzeni(metin, arama(Array.from({ length: 17 }, (_, i) => maddeDugumu(`s${i + 1}`, String(i + 1), `Madde No: ${i + 1}`))));
    const z = await maddeIste(d, "18");
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci"]);
    expect(z.belgeler[0]!.metin).toBe("MADDE 18- Ekli listede yer alan kadrolar ihdas edilmiştir.");
    expect([z.uyari, z.agent_action_hint]).toEqual([["eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/madde ağacında bu madde bulunamadı[\s\S]*kendi madde sırasına oturmuyor/);
  });

  test("ikiz numarada tam metin de alınamıyorsa düğüme dönülmez: kaynak_erisilemedi", async () => {
    const d = await tamMetinDuzeni(null, IKIZLI_AGAC);
    d.bekci.yanit("mevzuat_gov", "ara", hata("baglanti_kesildi")).yanit("bedesten", "madde_getir", belgeYaniti(await belgeUret("Madde 35- Bu Kanun yayımı tarihinde yürürlüğe girer.")));
    const z = await maddeIste(d, "35");
    expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "baglanti_kesildi", []]);
    expect(d.bekci.kaynaga("bedesten", "madde_getir")).toEqual([]);
  });
});

/** Düğümden dönen metnin yolu ve damgası: liste ancak tam metin maddeyi veremediyse sorulur. */
const DUGUM_YOLU = ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci", "bedesten/madde_getir"];
/** Yönetmelik ve tebliğde Bedesten'in metniyle birlikte mevzuat.gov.tr'ninki de istenir (Tur 26; seçimi `guncel-metin-getir.test.ts` sınar). */
const govlaBirlikte = (yol: readonly string[]): string[] => yol.flatMap((adim) => (adim === "bedesten/mevzuat_metni" ? [adim, "mevzuat_gov/metin"] : [adim]));
/**
 * Birlikte giden iki isteğin kayıt SIRASI söz değildir: her istek önce anahtar özetini (`crypto.subtle.digest`) bekler, özetlerin bitiş sırası belirsizdir. mevzuat.gov.tr isteği, sayısı korunarak Bedesten metninin hemen
 * ardına alınır; fazlası sona kalır ve beklentiyi düşürür.
 */
function birlikte(sira: readonly string[]): string[] {
  const gov = sira.filter((adim) => adim === "mevzuat_gov/metin");
  const yol = sira.filter((adim) => adim !== "mevzuat_gov/metin").flatMap((adim) => (adim === "bedesten/mevzuat_metni" ? [adim, ...gov.splice(0, 1)] : [adim]));
  return [...yol, ...gov];
}
const DUGUM_DAMGASI = [["metin_eski_olabilir"], "proceed_with_caveat"];

describe("mevzuat_getir: madde_getir metni denetlenir ve maddenin bittiği yerde kesilir", () => {
  const dugumDuzeni = async (dugumMetni: string): Promise<Duzen> => {
    const d = await tamMetinDuzeni(null);
    d.bekci.yanit("bedesten", "madde_getir", belgeYaniti(await belgeUret(dugumMetni)));
    return d;
  };
  const KENDI = "Erişimin engellenmesi\nMADDE 8- (1) Sekizinci madde.";

  // ÖLÇÜLDÜ: 5651 m.8'in düğümünde (11.611 karakter) `MADDE 8/A-` ve metni de var. Düğümü olmayan her komşu böyle eklenir.
  test.each([
    ["8/A", "Gecikmesinde sakınca bulunan hâller\nMADDE 8/A- (Ek: 27/3/2015-6639/29 md.) (1) Harfli madde.", "\nGecikmesinde sakınca bulunan hâller", "madde 8/A"],
    ["mükerrer", "Mükerrer Madde 8- (1) Mükerrer madde.", "", "Mükerrer madde 8"],
    ["ek ve geçici", "EK MADDE 1- (1) Ek madde.\nGEÇİCİ MADDE 1- (1) Geçici madde.", "", "Ek madde 1, Geçici madde 1"],
    ["toplu kaldırılmış", "Madde 9 ilâ 12 – (Mülga: 5/11/2008-5809/66 md.)", "", "madde 9–12"],
    ["eklenmiş düzenlemenin küçük numaralı maddesi", "MADDE 1- (1) Ekli listedeki kadrolar ihdas edilmiştir.", "", "madde 1"],
  ])("ardından gelen komşu madde ayrılır (%s): baştaki kenar başlığı durur, not neyin ayrıldığını söyler", async (_ad, komsu, kalan, adlar) => {
    const d = await dugumDuzeni(`${KENDI}\n${komsu}`);
    const z = await maddeIste(d, "8");
    expect(z.belgeler[0]!.metin).toBe(`${KENDI}${kalan}`);
    expect(d.bekci.sira).toEqual(DUGUM_YOLU);
    expect([z.uyari, z.agent_action_hint]).toEqual(DUGUM_DAMGASI);
    expect(z.sorgu_yorumu.notlar.find((n) => n.includes("metne alınmadı"))).toContain(`(${adlar}; ${komsu.length - (kalan === "" ? 0 : kalan.length)} karakter)`);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("madde sırasına oturmuyor"); // düğümün içindeki sıra kanunun sırası değildir
  });

  test("üçten çok komşu kısaltılır; yürütme maddesinden sonraki cetvel komşu sayılmaz, kendi notunda söylenir", async () => {
    const cetvel = "(I) SAYILI CETVEL\nUnvan Adet";
    const komsular = [...Array.from({ length: 4 }, (_, i) => `EK MADDE ${i + 1}- (1) Ek madde.`), "GEÇİCİ MADDE 1- (1) Geçici madde."].join("\n");
    const kendi = "MADDE 8- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    const d = await dugumDuzeni([kendi, cetvel, komsular].join("\n"));
    const z = await maddeIste(d, "8");
    expect(z.belgeler[0]!.metin).toBe(kendi);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("metne alınmadı"))).toEqual([
      expect.stringContaining(`yürütme maddesinden sonra gelen ${cetvel.length} karakterlik bölüm`),
      expect.stringContaining(`(Ek madde 1, Ek madde 2, Ek madde 3 ve 2 başlık daha; ${komsular.length} karakter)`),
    ]);
  });

  test("komşusu olmayan düğümde metin olduğu gibi döner, kesme notu yoktur", async () => {
    const d = await dugumDuzeni(`${KENDI}\n(2) Fıkra; 9 uncu madde saklıdır.`);
    const z = await maddeIste(d, "8");
    expect(z.belgeler[0]!.metin).toBe(`${KENDI}\n(2) Fıkra; 9 uncu madde saklıdır.`);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("metne alınmadı");
  });

  test("kesilen metin sayfalanır: sayfaların toplamı kesilmiş maddedir, komşu madde hiçbir sayfada yoktur", async () => {
    const uzun = `MADDE 8- ${Array.from({ length: 60 }, (_, i) => `(${i + 1}) Sentetik fıkra metni, uzunca bir cümle.`).join("\n")}`;
    const d = await dugumDuzeni(`${uzun}\nMADDE 8/A- (1) Harfli madde.`);
    let toplam = "";
    let imlec: string | undefined;
    for (let i = 0; i < 20; i++) {
      const b = (await maddeIste(d, "8", { max_tokens: 300, ...(imlec === undefined ? {} : { devam_imleci: imlec }) })).belgeler[0]!;
      toplam += b.metin;
      if (b.devam_imleci === null) break;
      imlec = b.devam_imleci;
    }
    expect(imlec).toBeDefined();
    expect(toplam).not.toContain("8/A");
    expect(toplam.replace(/\s+/g, "")).toBe(uzun.replace(/\s+/g, ""));
  });

  // Düğümün numarası maddeyi kanıtlamaz: HMK 183/A'nın düğümü de 183 numarasını taşır.
  test.each([
    ["harfli maddenin metni", "Gecikmesinde sakınca bulunan hâller\nMADDE 8/A- (1) Harfli madde."],
    ["başka maddenin metni", "MADDE 44- (1) Kırk dördüncü madde."],
    ["istenen başlık başka maddeden sonra", "MADDE 7- (1) Yedinci madde.\nMADDE 8- (1) Alıntı."],
    ["istenen başlık ek maddeden sonra", "EK MADDE 1- (1) Ek madde.\nMADDE 8- (1) Alıntı."],
    ["başlıksız metin", "."],
  ])("ilk başlığı istenen maddenin değilse düğüm kullanılmaz (%s): madde mevzuat.gov.tr'den gelir", async (_ad, dugumMetni) => {
    const d = await dugumDuzeni(dugumMetni);
    const z = await maddeIste(d, "8");
    expect(d.bekci.sira).toEqual([...DUGUM_YOLU, "mevzuat_gov/ara", "mevzuat_gov/metin"]);
    expect(z.belgeler[0]!.metin).toBe("Erişimin engellenmesi\nMADDE 8- (1) Sekizinci gov maddesi.");
    expect([z.uyari, z.agent_action_hint]).toEqual([["bedesten_metin_servisi_yok"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain("madde_getir metni madde 8 başlığıyla başlamıyor: düğüm kullanılmadı");
  });

  test("düğüm kullanılamadı ve hiçbir tam metin alınamadıysa düğümün metni sunulmaz", async () => {
    const d = await tamMetinDuzeni(null);
    d.bekci.yanit("bedesten", "madde_getir", belgeYaniti(await belgeUret("MADDE 8/A- (1) Harfli madde."))).yanit("mevzuat_gov", "ara", hata("baglanti_kesildi"));
    const z = await maddeIste(d, "8");
    expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "baglanti_kesildi", []]);
  });
});

// Tur 2, Y2. Biçim ölçülen düğümlerden ve tam metinlerdendir (HMK, VUK, 5651); metinler sentetiktir.
const AYM_DIPNOTU = "Anayasa Mahkemesinin 15/11/2022 tarihli ve E.: 2021/34; K.: 2022/139 sayılı Kararı ile bu fıkra manevi tazminat davaları yönünden iptal edilmiştir.";
const DIPNOT: Readonly<Record<number, string>> = {
  1: "1/1/2020 tarihli ve 7000 sayılı Kanunla bu fıkra değiştirilmiştir.",
  25: "Bu maddenin başlığı metne işlendiği şekilde değiştirilmiştir.",
  39: AYM_DIPNOTU,
  40: `${AYM_DIPNOTU} Karar 1/3/2023 tarihli Resmî Gazete'de yayımlanmıştır.`,
  44: "Bu maddenin başlığı “Kararlar” iken metne işlendiği şekilde değiştirilmiştir.",
  45: "22/7/2020 tarihli ve 7251 sayılı Kanunun 34 üncü maddesiyle “bin” ibaresi değiştirilmiştir.",
};
const tanimlar = (...nolar: number[]): string => nolar.map((n) => `[${n}] ${DIPNOT[n]}`).join("\n");
const D8 = "Yargılama giderlerinden sorumluluk\nMADDE 8- (1) Giderler aleyhine hüküm verilen taraftan alınır.\n(2) Mahkeme giderleri haklılık oranına göre paylaştırır.[39][40]\n(3) Müteselsil sorumluluğa karar verilebilir.";
const D9 = "MADDE 9- (1) Bin lirayı geçen kararlara karşı istinaf yoluna başvurulabilir.[45]";
const DIPNOTLU_KANUN = ["SENTETİK KANUN", "MADDE 1- (1) Amaç.[1]", D8, "İstinaf yoluna başvurulabilen kararlar[44]", D9, "MADDE 10- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", "(I) SAYILI CETVEL", tanimlar(1, 39, 40, 44, 45)].join("\n");
const IPTAL_NOTU = "maddenin [39], [40] numaralı dipnotları Anayasa Mahkemesi iptal kararlarını anıyor: iptal edilen bu bölümler ya da onları değiştiren hükümler olabilir, dipnotları okuyun";
const TEK_IPTAL_NOTU = (no: number): string => `maddenin [${no}] numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun`;

describe("mevzuat_getir: dönen maddenin dipnotları (tur 2, Y2)", () => {
  /** Tam metin `metin`tir (`null`: alınamıyor); maddenin listedeki metni `dugum`dür. */
  const dugumle = async (dugum: string, metin: string | null = null): Promise<Duzen> => {
    const d = await tamMetinDuzeni(metin);
    d.bekci.yanit("bedesten", "madde_getir", belgeYaniti(await belgeUret(dugum)));
    return d;
  };
  const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

  test("listeden dönen maddede tanımların hepsi düğümün kuyruğundaysa oradan alınır: kuyruk iki kez yazılmaz (HMK m.341)", async () => {
    const d = await dugumle(`${D9}\n${tanimlar(45)}`);
    const z = await maddeIste(d, "9");
    expect(z.belgeler[0]!.metin).toBe(`${D9}\n\nDipnotlar:\n${tanimlar(45)}`);
    expect(d.bekci.sira).toEqual(DUGUM_YOLU);
    expect([z.uyari, z.agent_action_hint]).toEqual(DUGUM_DAMGASI);
    expect(notlar(z)).not.toMatch(/dipnot/);
  });

  test("iptal bildirmeyen dipnot ihtiyat gerektirmez (HMK m.341)", async () => {
    const z = await maddeIste(await tamMetinDuzeni(DIPNOTLU_KANUN), "9");
    expect(z.belgeler[0]!.metin).toBe(`İstinaf yoluna başvurulabilen kararlar[44]\n${D9}\n\nDipnotlar:\n${tanimlar(44, 45)}`);
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "auto_proceed"]);
    expect(notlar(z)).not.toMatch(/dipnot/);
  });

  // Tur 3, Z2. Başlıklar, ilk satırlar ve tanımlar gerçek; gövde kısaltıldı.
  test.each<{ ad: string; onceki: string[]; madde: string[]; sonraki: string[]; tanimlar: string[] }>([
    {
      ad: "cezanın bugünkü tutarı (5015 m.19)",
      onceki: ["Ulusal marker", "Madde 18- Akaryakıta Kurumun belirleyeceği şartlarda ulusal marker eklenir."],
      madde: ["İdari para cezaları[11]", "Madde 19- (Değişik:14/2/2019-7164/32 md.)", "a) Aşağıdaki hallerde iki milyon Türk Lirasından az olmamak ve on milyon Türk Lirasını geçmemek üzere ceza verilir.[12]"],
      sonraki: ["İdarî yaptırımlar", "Madde 20- İdari yaptırımlar; tedbirler, lisans iptalleri ve idari para cezalarından oluşur."],
      tanimlar: [
        "[11] Bu maddede yer alan para cezası miktarlarının 1/1/2026 tarihinden itibaren uygulanması ile ilgili olarak Kanunun sonundaki tabloya bakınız.",
        "[12] 29/4/2021 tarihli ve 7318 sayılı Kanunun 9 uncu maddesiyle, fıkraya (ğ) bendinden sonra gelmek üzere (h) bendi eklenmiştir.",
      ],
    },
    {
      ad: "başlıkta iki im, gövdede hiç yok (VUK m.232)",
      onceki: ["Fatura nizamı:", "Madde 231 – Faturanın düzenlenmesinde aşağıdaki kaidelere uyulur."],
      madde: ["Fatura kullanma mecburiyeti:[61][62]", "Madde 232 – Birinci ve ikinci sınıf tüccarlar fatura vermek mecburiyetindedir."],
      sonraki: ["Perakende satış vesikaları:", "Madde 233 – Perakende satış fişi verilir."],
      tanimlar: [
        "[61] 22/7/1998 tarih ve 4369 sayılı Kanunun 81 inci maddesiyle bu maddenin 1 inci fıkrası değiştirilmiştir.",
        "[62] Bu maddeye kanunla getirilen miktarlar aynen korunmuş olup, 588 Sıra No.’lu Tebliğ ile 1/1/2026 tarihinden geçerli olmak üzere tespit edilen miktarlar metne parantez içinde işlenmiştir.",
      ],
    },
    {
      ad: "geçiş hükmü (HMK m.361)",
      onceki: ["Uygulanacak diğer hükümler", "MADDE 360- (1) İlk derece mahkemesinde uygulanan yargılama usulü, bölge adliye mahkemesinde de uygulanır."],
      madde: ["Temyiz edilebilen kararlar[54]", "MADDE 361- (1) Temyizi kabil nihai kararlara karşı iki hafta içinde temyiz yoluna başvurulabilir.[55]"],
      sonraki: ["Bozma sebepleri", "MADDE 371- (1) Yargıtay, hukukun yanlış uygulanmasından dolayı kararı bozar."],
      tanimlar: [
        "[54] Bu maddenin uygulanması ile ilgili olarak Kanunun sonundaki “İşlemeyen hükümler” bölümünde yer alan 20/7/2017 tarihli ve 7035 sayılı Kanunun Geçici 1 inci maddesine bakınız.",
        "[55] 20/7/2017 tarihli ve 7035 sayılı Kanunun 31 inci maddesiyle, bu maddenin birinci fıkrasında yer alan “bir ay” ibaresi “iki hafta” şeklinde değiştirilmiştir.",
      ],
    },
    {
      ad: "tek dipnotu başlığında (5651 m.9)",
      onceki: ["Erişimin engellenmesi", "MADDE 8- (1) İçeriğin çıkarılmasına karar verilir."],
      madde: ["İçeriğin yayından çıkarılması ve erişimin engellenmesi[40]", "MADDE 9- (Değişik: 6/2/2014-6518/93 md.) (İptal:Anayasa Mahkemesinin 11/10/2023 tarihli ve E.: 2020/76; K.: 2023/172 sayılı Kararı ile)"],
      sonraki: ["Yürürlük", "MADDE 14- (1) Bu Kanun yayımı tarihinde yürürlüğe girer."],
      tanimlar: ["[40] Bu maddenin başlığı “İçeriğin yayından çıkarılması ve cevap hakkı” iken 6518 sayılı Kanunun 93 üncü maddesiyle metne işlendiği şekilde değiştirilmiştir."],
    },
  ])("kenar başlığının dipnotu maddenindir: $ad; önceki madde onu almaz, başlığı imsiz madde değişmez", async ({ onceki, madde, sonraki, tanimlar: hepsi }) => {
    const metin = [...onceki, ...madde, ...sonraki, ...hepsi].join("\n");
    const oku = async (satirlar: string[]): Promise<string> => (await maddeIste(await tamMetinDuzeni(metin), /[0-9]+/.exec(satirlar[1]!)![0])).belgeler[0]!.metin;
    expect(await oku(madde)).toBe(`${madde.join("\n")}\n\nDipnotlar:\n${hepsi.join("\n")}`);
    expect(await oku(onceki)).toBe(onceki.join("\n"));
    expect(await oku(sonraki)).toBe(sonraki.join("\n"));
  });

  // Kaynak, TBK'nın sekiz başlığına dipnot numarasını ayraçsız yazar: [2] m.323'ün başlığında, «2» m.325, 331, 340, 342, 343, 344, 346 ve 354'ünkinde. Başlıklar ve tanımlar gerçek; gövdeler ve [2] kısaltıldı.
  const TBK = [
    ...["III. Kira ilişkisinin devri [2]", "MADDE 323- Kiracı, kiraya verenin yazılı rızasını almadıkça, kira ilişkisini başkasına devredemez."],
    ...["D. Kiracının güvence vermesi2", "MADDE 342- Bu güvence üç aylık kira bedelini aşamaz."],
    ...["E. Kira bedeli", "I. Genel olarak2", "MADDE 343- Kira sözleşmelerinde kira bedelinin belirlenmesi dışında, kiracı aleyhine değişiklik yapılamaz."],
    ...["II. Belirlenmesi2[3][4]", "MADDE 344 - Tarafların yenilenen kira dönemlerinde uygulanacak kira bedeline ilişkin anlaşmaları geçerlidir."],
    ...["III. Dava açma süresi ve kararın etkisi", "MADDE 345- Kira bedelinin belirlenmesine ilişkin dava her zaman açılabilir."],
  ];
  const TBK_TANIMLARI = [
    "[2] Bu madde 1/7/2012 tarihinden itibaren 8 yıl süreyle uygulanmaz.",
    "[3] 17/1/2019 tarihli ve 7161 sayılı Kanunun 56 ncı maddesiyle, bu maddenin birinci ve ikinci fıkrasında yer alan ibareler değiştirilmiştir.",
    "[4] 17/1/2019 tarihli ve 7161 sayılı Kanunun 56 ncı maddesiyle, bu maddenin üçüncü fıkrasında yer alan ibare değiştirilmiştir.",
  ];
  test("başlığa ayraçsız yazılan dipnot numarası da maddenindir (TBK m.342–345)", async () => {
    const oku = async (madde: string): Promise<string> => (await maddeIste(await tamMetinDuzeni([...TBK, ...TBK_TANIMLARI].join("\n")), madde)).belgeler[0]!.metin;
    const dipnotlu = (satirlar: string[], tanimlari: string[]): string => `${satirlar.join("\n")}\n\nDipnotlar:\n${tanimlari.join("\n")}`;
    expect(await oku("342")).toBe(dipnotlu(TBK.slice(2, 4), TBK_TANIMLARI.slice(0, 1)));
    expect(await oku("343")).toBe(dipnotlu(TBK.slice(4, 7), TBK_TANIMLARI.slice(0, 1)));
    expect(await oku("344")).toBe(dipnotlu(TBK.slice(7, 9), TBK_TANIMLARI));
    expect(await oku("345")).toBe(TBK.slice(9, 11).join("\n"));
  });

  test("ayraçsız rakamın belgede açıklaması yoksa im sayılmaz: metin olduğu gibi kalır, not düşmez", async () => {
    const z = await maddeIste(await tamMetinDuzeni([...TBK, ...TBK_TANIMLARI.slice(1)].join("\n")), "343");
    expect(z.belgeler[0]!.metin).toBe(TBK.slice(4, 7).join("\n"));
    expect([notlar(z).includes("dipnot"), z.uyari, z.agent_action_hint]).toEqual([false, [], "auto_proceed"]);
  });

  test("numara ile tire arasındaki görünmez yumuşak tire başlığı gizlemez: komşunun metni maddeye karışmaz (TBK m.463, m.464)", async () => {
    const satirlar = [
      ...["1. İşin yapılması", "MADDE 463- İşçi, işe zamanında başlamak ve çalışmanın sonucunu işverene teslim etmekle yükümlüdür."],
      ...["2. Malzeme ve iş araçları", "MADDE 464\u00ad- Malzeme ve iş araçları işveren tarafından sağlanmışsa, işçi bunları gereken özeni göstererek kullanır."],
      ...["1. Ürünün kabulü", "MADDE 465- İşveren, işçinin üreterek teslim ettiği ürünü inceler."],
    ];
    const oku = async (madde: string): Promise<Zarf> => maddeIste(await tamMetinDuzeni(satirlar.join("\n")), madde);
    expect((await oku("463")).belgeler[0]!.metin).toBe(satirlar.slice(0, 2).join("\n"));
    const z = await oku("464");
    expect([z.belgeler[0]?.metin, z.uyari, z.agent_action_hint]).toEqual([satirlar.slice(2, 4).join("\n"), [], "auto_proceed"]);
  });

  test("iki noktadan sonraki ayraçsız numara da başlığın dipnotudur: [25] m.46'da ayraçlı, m.47'de ayraçsız yazılmış (FSEK)", async () => {
    const satirlar = ["7. Haller:", "MADDE 46- Yararlanma serbesttir.[25]", "8. Kamuya maletme:25[27]", "MADDE 47- Yararlanma hakkı kamuya mal edilebilir."];
    const oku = async (madde: string): Promise<string> => (await maddeIste(await tamMetinDuzeni([...satirlar, "[25] Kırk altının dipnotudur.", "[27] Kırk yedinin dipnotudur."].join("\n")), madde)).belgeler[0]!.metin;
    expect(await oku("46")).toBe(`${satirlar.slice(0, 2).join("\n")}\n\nDipnotlar:\n[25] Kırk altının dipnotudur.`);
    expect(await oku("47")).toBe(`${satirlar.slice(2).join("\n")}\n\nDipnotlar:\n[25] Kırk altının dipnotudur.\n[27] Kırk yedinin dipnotudur.`);
  });

  // 1136: [13] m.28'de ayraçlı, m.29–31'de ayraçsızdır ve bu mülga hükümlerin iptal edildiğini yalnız o söyler. Satırlar ve tanım gerçek.
  const IPTAL_13 = "[13] 28/11/2006 tarihli ve 5558 sayılı Kanunun 1 inci maddesiyle düzenlenen bu hüküm, Anayasa Mahkemesi’nin 15/10/2009 tarihli ve E.: 2007/16, K.: 2009/147 sayılı Kararı ile iptal edilmiştir.";
  test("önceki maddede ayraçlı geçen dipnot satır sonuna ayraçsız yazılmışsa bu maddenindir de: iptal notta söylenir (1136 m.29–31)", async () => {
    const satirlar = [
      ...["Avukatlık Sınavı", "Madde 28 – (Yeniden düzenleme : 2/5/2001 - 4667/17 md.; Mülga: 28/11/2006-5558/1 md.)[13]"],
      ...["Sınava gireceklerin tespiti", "Madde 29 – (Yeniden düzenleme : 2/5/2001 - 4667/18 md.; Mülga: 28/11/2006-5558/1 md.)13"],
      ...["Sınavın şekli ve konuları", "Madde 30 – (Yeniden düzenleme: 2/5/2001 - 4667/19 md.¸ Mülga: 28/11/2006-5558/1 md.)13"],
      ...["Sınav sonuçları", "Madde 31 – (Yeniden düzenleme : 2/5/2001 - 4667/20 md.; Mülga: 28/11/2006-5558/1 md.)13"],
    ];
    for (const [i, madde] of ["28", "29", "30", "31"].entries()) {
      const z = await maddeIste(await tamMetinDuzeni([...satirlar, IPTAL_13].join("\n")), madde);
      expect(z.belgeler[0]!.metin, madde).toBe(`${satirlar.slice(2 * i, 2 * i + 2).join("\n")}\n\nDipnotlar:\n${IPTAL_13}`);
      expect(z.sorgu_yorumu.notlar, madde).toContain(TEK_IPTAL_NOTU(13));
      expect([z.uyari, z.agent_action_hint], madde).toEqual([[], "proceed_with_caveat"]);
    }
  });

  test.each([
    ["iki noktadan sonra: cetvel hücresi (492 geçici m.1)", "Seri No:13"],
    ["harften sonra: madde adı (500 m.5)", "1, Geçici Madde 1, Geçici Madde13"],
    ["ondalık sayı", "Katsayı en çok 1.13"],
    ["tarih", "Yürürlük: 1/1/13"],
  ])("maddenin gövdesinde satır sonundaki sayı, ayraçlısı önceki maddede olsa da im değildir: %s", async (_ad, satir) => {
    const madde = ["Oranlar", "MADDE 8- Uygulanacak değerler:", satir, "Bu değerler artırılamaz."];
    const z = await maddeIste(await tamMetinDuzeni(["Kapsam", "MADDE 7- (1) Yedi.[13]", ...madde, "Yürürlük", "MADDE 9- (1) Dokuz.", IPTAL_13].join("\n")), "8");
    expect([z.belgeler[0]!.metin, notlar(z).includes("dipnot"), z.uyari, z.agent_action_hint]).toEqual([madde.join("\n"), false, [], "auto_proceed"]);
  });

  test("ayraçlısı metinde daha sonra geçen düz sayı im değildir", async () => {
    const satirlar = ["Kapsam", "MADDE 7- (Mülga: 28/11/2006-5558/1 md.)13", "Tanımlar", "MADDE 8- (1) Sekiz.[13]"];
    const oku = async (madde: string): Promise<string> => (await maddeIste(await tamMetinDuzeni([...satirlar, IPTAL_13].join("\n")), madde)).belgeler[0]!.metin;
    expect(await oku("7")).toBe(satirlar.slice(0, 2).join("\n"));
    expect(await oku("8")).toBe(`${satirlar.slice(2).join("\n")}\n\nDipnotlar:\n${IPTAL_13}`);
  });

  test("maddenin kendi satırının sonundaki rakam im sayılmaz", async () => {
    const satirlar = ["Yayın yasağı", "MADDE 7- (1) Yedi.[2]", "Sınırlar", "MADDE 8- Kat başına en çok 100 m2", "Cezalar", "MADDE 9- (1) Dokuz."];
    const z = await maddeIste(await tamMetinDuzeni([...satirlar, "[2] Yedinin dipnotudur."].join("\n")), "8");
    expect(z.belgeler[0]!.metin).toBe(satirlar.slice(2, 4).join("\n"));
  });

  test("tam metin BİR kez istenir, madde ve bütün dipnotları ondandır; iptal bildiren dipnotlar notta söylenir, ipucu proceed_with_caveat olur (HMK m.326)", async () => {
    const d = await dugumle(`${D8}\n${tanimlar(39)}`, DIPNOTLU_KANUN); // düğümün kuyruğunda [40] yok
    const z = await maddeIste(d, "8");
    expect(z.belgeler[0]!.metin).toBe(`${D8}\n\nDipnotlar:\n${tanimlar(39, 40)}`);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([IPTAL_NOTU, AYIKLAMA_NOTU, "madde_tr_uri: tr://kanun/6698/m8"]));
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "proceed_with_caveat"]); // yeni uyarı adı yok
  });

  // ÖLÇÜLDÜ: 213 m.353'ün düğümündeki 122–125, tam metinde 123–126'dır; [122] orada m.352'nin dipnotudur. Düğüm metni tam metnin tanımlarıyla eşlenirse yanlış dipnot görünür.
  test("dipnot numaraları düğümde ve tam metinde farklıysa iki belge karıştırılmaz: metin de tanımlar da tam metindendir (213 m.353)", async () => {
    const madde = (ilk: number): string => `MADDE 8- (1) Özel usulsüzlük cezası kesilir.[${ilk}]\n(2) Ceza kesilmez.[${ilk + 1}]`;
    const kanun = ["MADDE 7- (1) Yedi.[122]", madde(123), "MADDE 9- (1) Dokuz.", "[122] m.7'nin dipnotudur.", "[123] m.8/1'in dipnotudur.", `[124] ${AYM_DIPNOTU}`].join("\n");
    const z = await maddeIste(await dugumle(madde(122), kanun), "8");
    expect(z.belgeler[0]!.metin).toBe(`${madde(123)}\n\nDipnotlar:\n[123] m.8/1'in dipnotudur.\n[124] ${AYM_DIPNOTU}`);
    expect(z.sorgu_yorumu.notlar).toContain(TEK_IPTAL_NOTU(124));
  });

  test.each<[string, string]>([
    ["bulunamazsa", "MADDE 9- (1) Dokuz.[40]\n[40] Başka maddenin dipnotu."],
    ["kanunun sırasına oturmuyorsa (eklenmiş başka düzenlemenin maddesi olabilir)", "MADDE 1- (1) Bir.\nMADDE 2- (1) İki.\nMADDE 8- (1) Alıntı.[40]\nMADDE 3- (1) Üç.\nMADDE 4- (1) Dört.\n[40] Başka maddenin dipnotu."],
  ])("madde tam metinde %s düğümün metni kendi tanımlarıyla döner; tam metnin tanımları ona yazılmaz", async (_ad, tam) => {
    const d = await dugumle(`${D8}\n${tanimlar(39)}`, tam);
    const z = await maddeIste(d, "8");
    expect(z.belgeler[0]!.metin).toBe(`${D8}\n\nDipnotlar:\n${tanimlar(39)}`);
    expect(notlar(z)).toContain("dipnot açıklamaları alınamadı ([40])");
    expect([z.uyari, z.agent_action_hint, d.bekci.sira]).toEqual([...DUGUM_DAMGASI, DUGUM_YOLU]); // eksik dipnot için ikinci istek yok
  });

  test.each<[string, Sebep]>([
    ["istek düşerse", "http_503"],
    ["süresi dolarsa", "zaman_asimi"],
  ])("tam metin alınamazsa (%s) madde listeden yine döner: not hangi dipnotların eksik olduğunu ve iptal olabileceğini söyler", async (_ad, sebep) => {
    const d = await dugumle(`${D8}\n${tanimlar(39)}`);
    d.bekci.yanit("bedesten", "mevzuat_metni", hata(sebep));
    const z = await maddeIste(d, "8");
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toBe(`${D8}\n\nDipnotlar:\n${tanimlar(39)}`);
    expect(z.sorgu_yorumu.notlar).toContain("dipnot açıklamaları alınamadı ([40]): bir bölümün iptal edildiğini yalnız dipnot söylüyor olabilir; resmi_link ile doğrulayın");
    expect(z.sorgu_yorumu.notlar).toContain(TEK_IPTAL_NOTU(39));
    expect([z.uyari, z.agent_action_hint, adimlar(z)]).toEqual([...DUGUM_DAMGASI, ["bedesten:tamam", `bedesten:${sebep}`, "bedesten:tamam", "bedesten:tamam"]]);
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]); // madde elde: yedeğe gidilmez
  });

  test.each<[string, string[]]>([
    ["tanımı yok", []],
    ["birbirinden farklı iki tanımı var", ["MADDE 9- (1) Dokuz.", "[7] Bir tanım.", "[7] Başka bir tanım."]],
  ])("dipnotun açıklaması tam metinde de belirlenemiyorsa tahmin edilmez: ayrı neden söylenir, ipucu yine proceed_with_caveat (%s)", async (_ad, devami) => {
    const madde = "MADDE 8- (1) Tanımsız.[7]";
    const z = await maddeIste(await dugumle(madde, [madde, ...devami].join("\n")), "8");
    expect(z.belgeler[0]!.metin).toBe(madde);
    expect(z.sorgu_yorumu.notlar).toContain("dipnot açıklamaları kaynağın metninde belirlenemedi ([7]): bir bölümün iptal edildiğini yalnız dipnot söylüyor olabilir; resmi_link ile doğrulayın");
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "proceed_with_caveat"]);
  });

  test("çok sayıda eksik tanım kısaltılır (657 m.36: 80 dipnot)", async () => {
    const madde = `MADDE 8- (1) Sınıflar.${Array.from({ length: 80 }, (_, i) => `[${i + 100}]`).join("")}`;
    const z = await maddeIste(await dugumle(madde), "8");
    expect(notlar(z)).toContain("([100], [101], [102], [103], [104], [105], [106], [107], [108], [109] ve 70 dipnot daha)");
  });

  // Kaynak kenar başlığını önceki maddenin düğümüne yazar; `[44]` m.9'un, `[37]` 8/A'nın dipnotudur.
  test("sonraki maddenin imli kenar başlığı düğümden atılır, dipnotu bu maddeye yazılmaz: ağaç ardında madde olduğunu söylüyor (HMK m.340)", async () => {
    const d = await dugumle(`MADDE 8- (1) Son fıkra.\nİKİNCİ BÖLÜM[25]\nİstinaf yoluna başvurulabilen kararlar [44]\n${tanimlar(25, 44)}`);
    const z = await maddeIste(d, "8");
    expect(z.belgeler[0]!.metin).toBe("MADDE 8- (1) Son fıkra.");
    expect(d.bekci.sira).toEqual(DUGUM_YOLU);
    expect(notlar(z)).not.toMatch(/dipnot/);
  });

  test("ardından madde gelmeyen son maddede imli son satır maddenin kendisidir", async () => {
    const madde = "MADDE 10- (1) Şunlar ihdas edilmiştir:\nBaşkan kadrosu[45]";
    const z = await maddeIste(await dugumle(`${madde}\n${tanimlar(45)}`), "10");
    expect(z.belgeler[0]!.metin).toBe(`${madde}\n\nDipnotlar:\n${tanimlar(45)}`);
  });

  test("düğüm maddenin kendi bölüm ve kenar başlığıyla başlıyorsa kısa madde kaybolmaz", async () => {
    const dugum = "İKİNCİ KISIM\nVergi Cezaları\nVergi ziyaı cezası[25]\nMADDE 8- (1) Tek satırlık madde[45]";
    const z = await maddeIste(await dugumle(`${dugum}\n${tanimlar(25, 45)}`), "8");
    expect(z.belgeler[0]!.metin).toBe(`${dugum}\n\nDipnotlar:\n${tanimlar(25, 45)}`);
  });

  test("komşusu kesilen düğüm (5651 m.8): komşunun başlığı ve dipnotları görünmez, kesme notu dipnot bloğunu saymaz", async () => {
    const kendi = "MADDE 8- (1) Erişim engellenir.\n(2) Ceza verilir.[45]";
    const komsu = "MADDE 8/A- (1) Harfli madde.[40]\nİçeriğin yayından çıkarılması[44]";
    const d = await dugumle(`${kendi}\nGecikmesinde sakınca bulunan hâller[39]\n${komsu}\n${tanimlar(25, 39, 40, 44, 45)}`);
    const z = await maddeIste(d, "8");
    expect(z.belgeler[0]!.metin).toBe(`${kendi}\n\nDipnotlar:\n${tanimlar(45)}`);
    expect(d.bekci.sira).toEqual(DUGUM_YOLU);
    expect(notlar(z)).toContain(`(madde 8/A; ${komsu.length} karakter) metne alınmadı`);
    expect(notlar(z)).not.toContain("iptal"); // iptal 8/A'nın dipnotunda
  });

  test.each<[string, string]>([
    ["numaraları artmıyor", `MADDE 8- (1) a[45]\n[45] (2) satır başına düşmüş im\n[1] x\n[45] ${DIPNOT[45]}`],
    ["hiçbir imi açıklamıyor", "MADDE 8- (1) a\n[12] (2) satır başına düşmüş im"],
  ])("dipnot bloğu olduğu kesin değilse düğümün satırı atılmaz (%s)", async (_ad, dugum) => {
    const z = await maddeIste(await dugumle(dugum), "8");
    expect(z.belgeler[0]!.metin).toContain(dugum.split("\n")[1]);
  });

  test("satır başına düşmüş im dipnot bloğu sayılıp ardındaki maddeler atılmaz", async () => {
    const metin = ["MADDE 8- (1) a[1]", "[1] (2) Satır başına düşmüş im.", "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On."].join("\n");
    const z = await maddeIste(await tamMetinDuzeni(metin, arama([maddeDugumu("k8", "8", "Madde No: 8"), maddeDugumu("k10", "10", "Madde No: 10")])), "9");
    expect([z.durum, z.belgeler[0]?.metin]).toEqual(["sonuc_var", "MADDE 9- (1) Dokuz."]);
  });

  test("tam metin yolu: dipnotlar metnin sonundan gelir, sonraki maddenin imli başlığı atılır; mevzuat.gov.tr yedeği de aynı", async () => {
    const beklenen = `${D8}\n\nDipnotlar:\n${tanimlar(39, 40)}`;
    const agac = arama([maddeDugumu("k9", "9", "Madde No: 9"), maddeDugumu("k10", "10", "Madde No: 10")]); // m.8'in düğümü yok
    const z = await maddeIste(await tamMetinDuzeni(DIPNOTLU_KANUN, agac), "8");
    expect([z.belgeler[0]!.metin, z.agent_action_hint]).toEqual([beklenen, "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain(IPTAL_NOTU);
    const g = await tamMetinDuzeni(null, agac);
    g.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(DIPNOTLU_KANUN)));
    const y = await maddeIste(g, "8");
    expect([y.belgeler[0]!.metin, y.uyari]).toEqual([beklenen, ["bedesten_metin_servisi_yok"]]);
    expect(y.sorgu_yorumu.notlar).toContain(IPTAL_NOTU);
  });

  // Yürürlükteki 15 kanunun ve 1.140 tohum metninin biçimleri.
  test.each<[string, string[]]>([
    ["imli kenar başlığı", ["Başlık[44]"]],
    ["art arda iki imli başlık (1136 m.162)", ["Avukatlık Sözleşmesi[44]", "Avukatlık sözleşmesinin kapsamı[45]"]],
    ["iki noktayla biten başlığın üstünde imli başlık (213 m.376)", ["Uzlaşma[44]", "Dokuzun başlığı:"]],
    ["bölüm satırından sonrası (1136 m.78)", ["DÖRDÜNCÜ KISIM", "Baroların Organları[44]", "Organlar:"]],
    ["bölüm satırının kendisi imli (657 m.108)", ["BÖLÜM: 6[44]", "Özlük Dosyası"]],
    ["iki bölüm satırı: yukarıdakinden kesilir (6100 m.303)", ["ÜÇÜNCÜ KISIM", "Hüküm", "İKİNCİ AYIRIM", "Hükmün Tashihi[44]", "Hükmün tashihi"]],
    ["sıra numarası başta (mülga belgeler)", ["VII. BÖLÜM", "Çeşitli Hükümler[44]", "Tanımlar:"]],
    ["fasıl satırı (7201 m.7/a)", ["İKİNCİ FASIL", "Tebligat Esasları"]],
  ])("sonraki maddenin başlıkları maddenin sonundan atılır, dipnotları bu maddeye yazılmaz: %s", async (_ad, basliklar) => {
    const metin = ["MADDE 8- (1) Sekiz.", "(2) Son fıkra.[1]", ...basliklar, "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On.", tanimlar(1, 44, 45)].join("\n");
    const z = await maddeIste(await tamMetinDuzeni(metin, arama([maddeDugumu("k9", "9", "Madde No: 9 - Dokuzun başlığı"), maddeDugumu("k10", "10", "Madde No: 10")])), "8");
    expect(z.belgeler[0]!.metin).toBe(`MADDE 8- (1) Sekiz.\n(2) Son fıkra.[1]\n\nDipnotlar:\n${tanimlar(1)}`);
  });

  test.each<[string, string[]]>([
    ["son cümle eski düz dipnot numarası ve imle bitiyor (213 m.74, 5258 m.8, 2893 m.3)", ["MADDE 8- (1) Sekiz.", "Komisyon kararları kesindir. (Ek: 3/4/2002) İtiraz edilemez.17[44]"]],
    ["tek satırlık madde (7126 m.35)", ["MADDE 8- Değiştirilen hükümler yerine işlenmiştir[44]"]],
    ["bölüm satırı sondan sekiz satırdan uzakta", ["MADDE 8- (1) Teşkilat:", "BİRİNCİ KISIM", ...Array.from({ length: 8 }, (_, i) => `${i + 1}) Birim;`), "9) Son birim[44];"]],
    ["içinde bölüm sözcüğü geçen satır tek başına bölüm satırı değildir", ["MADDE 8- (1) Şunlar uygulanır:", "c) ÜÇÜNCÜ KISIM'daki; hükümler;", "Bu BÖLÜM hükümleri[44] saklıdır."]],
    ["bölüm sözüyle başlayan cümle de değildir", ["MADDE 8- (1) Şunlar saklıdır:", "BİRİNCİ KISIM hükümleri[44];", "(2) Son fıkra."]],
  ])("maddenin kendi satırı atılmaz: %s", async (_ad, madde) => {
    const metin = [...madde, "MADDE 9- (1) Dokuz.", "MADDE 10- (1) On.", tanimlar(44)].join("\n");
    const z = await maddeIste(await tamMetinDuzeni(metin, arama([maddeDugumu("k9", "9", "Madde No: 9"), maddeDugumu("k10", "10", "Madde No: 10")])), "8");
    expect(z.belgeler[0]!.metin).toBe(`${madde.join("\n")}\n\nDipnotlar:\n${tanimlar(44)}`);
    expect(notlar(z)).not.toContain("kenar başlığı"); // kendi satırı sonraki maddenin başlığı sanılmaz
  });

  test("yürütme maddesinden sonra ayrılan bölümün sayısına dipnotlar girmez; yalnız dipnot varsa not düşmez", async () => {
    const agacsiz = arama([maddeDugumu("k9", "9", "Madde No: 9")]);
    const yurutme = "MADDE 10- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    expect(notlar(await maddeIste(await tamMetinDuzeni(DIPNOTLU_KANUN, agacsiz), "10"))).toContain(`sonra gelen ${"(I) SAYILI CETVEL".length} karakterlik bölüm (cetvel, liste, işlenemeyen hüküm)`);
    const z = await maddeIste(await tamMetinDuzeni([D9, yurutme, tanimlar(45)].join("\n"), agacsiz), "10");
    expect([z.belgeler[0]!.metin, notlar(z).includes("metne alınmadı")]).toEqual([yurutme, false]);
  });

  test("bütün kanun isteğinde metin değişmez: dipnotlar zaten sondadır", async () => {
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full" }, (await tamMetinDuzeni(DIPNOTLU_KANUN)).ctx));
    expect([z.belgeler[0]!.metin, z.agent_action_hint]).toEqual([DIPNOTLU_KANUN, "auto_proceed"]);
  });

  test("çok dipnotlu madde sayfalanır; dipnot listesi sayfalar arasında değişirse imleç uygulanmaz, metin sessizce kaymaz (657 m.36)", async () => {
    const nolar = Array.from({ length: 80 }, (_, i) => i + 100);
    const govde = `MADDE 8- (1) Tesis edilen sınıflar:\n${nolar.map((n) => `${n}. sınıfın hükmü.[${n}]`).join("\n")}`;
    const hepsi = nolar.map((n) => `[${n}] ${n - 99} sayılı Kanunla “ibaresi” metinden çıkarılmıştır; ${"değişiklik kaydı ".repeat(8).trim()}.`);
    const dugum = `${govde}\n${hepsi.slice(0, 40).join("\n")}`;
    const kanun = [govde, "MADDE 9- (1) Dokuz.", ...hepsi].join("\n");
    let toplam = "";
    let imlec: string | null = null;
    const imlecler: string[] = [];
    for (let i = 0; i < 40; i++) {
      const b: Zarf["belgeler"][number] = (await maddeIste(await dugumle(dugum, kanun), "8", { max_tokens: 1000, ...(imlec === null ? {} : { devam_imleci: imlec }) })).belgeler[0]!;
      toplam += b.metin;
      imlec = b.devam_imleci;
      if (imlec === null) break;
      imlecler.push(imlec);
    }
    expect(imlecler.length).toBeGreaterThan(3);
    expect(toplam).toBe(`${govde}\n\nDipnotlar:\n${hepsi.join("\n")}`);
    const yarim = await dugumle(dugum);
    expect(hataMetni(await mevzuatGetir({ mevzuat_no: "6698", madde: "8", depth: "full", max_tokens: 1000, devam_imleci: imlecler.at(-1)! }, yarim.ctx))).toMatch(/devam_imleci/);
  });
});

describe("mevzuat_getir: madde kanunun tam metninden ayıklanır", () => {
  test("harfli madde (ağaçta düğümü yok) Bedesten tam metninden gelir: uyarısız, notlu; listeye de mevzuat.gov.tr'ye de gidilmez", async () => {
    const d = await tamMetinDuzeni();
    const z = await maddeIste(d, "8/A");
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler).toHaveLength(1);
    expect(z.belgeler[0]).toMatchObject({ metin: M8A, rol: "ana", kunye: { kimlik: "bedesten_mevzuat:104383" }, devam_imleci: null });
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_metni")[0]!.govde).toEqual({ mevzuat_id: "104383" });
    expect(adimlar(z)).toEqual(["bedesten:tamam", "bedesten:tamam"]);
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "auto_proceed"]);
    expect(z.sorgu_yorumu.notlar).toContain(AYIKLAMA_NOTU);
    expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://kanun/6698/m8-a");
  });

  test.each<[string, CagriSonucu]>([
    ["madde_getir hatalı", DUZ_AGAC],
    ["ağaç hatalı", hata("http_503")],
    ["ağaç boş", arama([])],
    ["düğüm eski baskı diye elenmiş", arama([maddeDugumu("k8", "8", "Madde No: 8")])],
  ])("%s: düz numaralı madde de tam metinden gelir, ağacın hâli önemsizdir; mükerrer maddede durur, bedesten_metin_servisi_yok düşmez", async (_ad, agac) => {
    const d = await tamMetinDuzeni(TAM_METIN, agac);
    const z = await maddeIste(d, "9");
    expect(z.belgeler[0]!.metin).toBe(M9);
    expect(adimlar(z)).toEqual(["bedesten:tamam", "bedesten:tamam"]);
    expect(z.uyari).toEqual([]);
    expect(z.sorgu_yorumu.notlar).toContain(AYIKLAMA_NOTU);
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
  });

  test("harfli istek + ağaç hatası: metinde varsa döner, yoksa yokluk söylenmez (ağacın sebebi + eslesme_belirsiz)", async () => {
    const d = await tamMetinDuzeni(TAM_METIN, hata("http_503"));
    expect((await maddeIste(d, "8/A")).belgeler[0]!.metin).toContain("Harfli madde, ikinci fıkra.");
    const z = await maddeIste(d, "8/B");
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "http_503", ["eslesme_belirsiz"]]);
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]); // Bedesten metni alındı ve tarandı: yedek kaynağa gidilmez
  });

  test("ağaçtaki ve metindeki son maddeden büyük numara: kanıtlı sonuc_yok (eslesme_belirsiz; not son maddeyi ve taranan metni söyler)", async () => {
    for (const madde of ["11", "99"]) {
      const d = await tamMetinDuzeni();
      const z = await maddeIste(d, madde);
      expect([z.durum, z.uyari, z.agent_action_hint], madde).toEqual(["sonuc_yok", ["eslesme_belirsiz"], "proceed_with_caveat"]);
      expect(adimlar(z), madde).toEqual(["bedesten:tamam", "bedesten:tamam", "bedesten:tamam"]);
      expect(z.sorgu_yorumu.notlar, madde).toContain(`madde ${madde} hiçbir kaynakta bulunamadı (Bedesten madde ağacı ve Bedesten metni tarandı): kanunun son maddesi 10`);
      expect(d.bekci.kaynaga("mevzuat_gov"), madde).toEqual([]);
    }
  });

  // Ayıklayıcı başlığı biçiminden tanır ve ağaçta her maddenin düğümü yoktur (ÖLÇÜLDÜ: 4447'de 39, 5838'de 9, 5015'te 4 madde metinde bulunamıyor): iki yerde de olmayan numara yalnız
  // kanunun sonundan sonraysa yoktur.
  test.each<[string, string, CagriSonucu, string, string]>([
    ["aradaki numara", "7", DUZ_AGAC, TAM_METIN, "kanunun son maddesi 10"],
    ["harfli madde", "8/B", DUZ_AGAC, TAM_METIN, "harfli maddenin olmadığı söylenemez"],
    ["son numaradan büyük harfli madde", "11/A", DUZ_AGAC, TAM_METIN, "harfli maddenin olmadığı söylenemez"],
    ["metnin sonundan büyük ama ağacın içinde", "11", arama([maddeDugumu("k8", "8", "Madde No: 8"), maddeDugumu("k12", "12", "Madde No: 12")]), TAM_METIN, "kanunun son maddesi 12"],
    ["ağacın sonundan büyük ama metnin içinde", "11", DUZ_AGAC, `${TAM_METIN}\nMADDE 12- (1) On ikinci madde.`, "kanunun son maddesi 12"],
    ["metindeki en büyük numara ortak başlıkta", "17", DUZ_AGAC, `${TAM_METIN}\nMadde 18 ilâ 20 – (Mülga: 5/11/2008-5809/66 md.)`, "kanunun son maddesi 20"],
  ])("iki yerde de bulunamayan numara kanunun içindeyse ya da harfliyse yokluk söylenmez (%s): kaynak_erisilemedi(indeks_yok) + eslesme_belirsiz", async (_ad, madde, agac, metin, not) => {
    const d = await tamMetinDuzeni(metin, agac);
    const z = await maddeIste(d, madde);
    expect([z.durum, z.sebep, z.uyari, z.belgeler]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"], []]);
    expect(z.agent_action_hint).not.toBe("auto_proceed");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain(not);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("hiçbir kaynakta bulunamadı");
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci"]);
  });

  test("ağaçta önekli düğüm bulunsa da düz madde sayılmaz: Geçici Madde 40 düğümü 40'ı vermez, kanunun son maddesini büyütmez", async () => {
    const agac = arama([maddeDugumu("k9", "9", "Madde No: 9"), maddeDugumu("kg", "Geçici Madde 40", "Geçici Madde No: 40"), maddeDugumu("k10", "10", "Madde No: 10")]);
    const z = await maddeIste(await tamMetinDuzeni(TAM_METIN, agac), "40");
    expect([z.durum, z.belgeler]).toEqual(["sonuc_yok", []]);
    expect(z.sorgu_yorumu.notlar).toContain("madde 40 hiçbir kaynakta bulunamadı (Bedesten madde ağacı ve Bedesten metni tarandı): kanunun son maddesi 10");
  });

  test("önekli başlığın numarası kanunun son maddesi sayılmaz: Ek Madde 40 varken 11 yine kanıtlı yoktur", async () => {
    const z = await maddeIste(await tamMetinDuzeni(`${TAM_METIN}\nEK MADDE 40- (1) Ek madde.`), "11");
    expect([z.durum, z.uyari]).toEqual(["sonuc_yok", ["eslesme_belirsiz"]]);
  });

  test("metinde hiç madde başlığı tanınmadıysa hiçbir madde için yokluk söylenmez: kaynak_erisilemedi(ayristirma)", async () => {
    for (const madde of ["8", "8/A", "99"]) {
      const d = await tamMetinDuzeni("SENTETİK KANUN\nBirinci bölümün başlıksız metni.", arama([maddeDugumu("k9", "9", "Madde No: 9")]));
      const z = await maddeIste(d, madde);
      expect([z.durum, z.sebep, z.belgeler], madde).toEqual(["kaynak_erisilemedi", "ayristirma", []]);
      expect(adimlar(z), madde).toEqual(["bedesten:tamam", "bedesten:ayristirma", "bedesten:tamam"]);
      expect(z.sorgu_yorumu.notlar.join("\n"), madde).toContain("Bedesten metninde hiç madde başlığı tanınmadı");
    }
  });

  test("metinde yalnız önekli başlık varsa kanunun son maddesi bilinmiyordur: yokluk söylenmez", async () => {
    const z = await maddeIste(await tamMetinDuzeni("SENTETİK KANUN\nGEÇİCİ MADDE 1- (1) Geçici madde."), "99");
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
  });

  test.each<[string, (d: Duzen) => void, string]>([
    ["ağaç boş", (d) => d.bekci.yanit("bedesten", "madde_agaci", arama([])), "indeks_yok"],
    ["ağaçta numaralı düğüm yok", (d) => d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("kd", null, "Diğer Bilgiler")])), "indeks_yok"],
    ["ağaç biçim kayması bildirdi", (d) => d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("k8", "8", "")], 1, ["ayristirma_kaymasi_olasi"])), "indeks_yok"],
    ["ağaç tavanda kesildi", (d) => d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("k8", "8", "")], 1, ["sonuc_tavani_kesildi"])), "indeks_yok"],
    ["Bedesten kanaryası bozuk", (d) => bozdur(d, "bedesten", "bedesten"), "indeks_yok"],
    ["ağaçta düğüm var, madde_getir hatalı", (d) => d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("k11", "11", "Madde No: 11")])), "http_404"],
  ])("tam metinde yok ama %s: yokluk söylenmez", async (ad, kur, sebep) => {
    const d = await tamMetinDuzeni();
    kur(d);
    const z = await maddeIste(d, "11");
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", sebep]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(d.bekci.kaynaga("bedesten", "mevzuat_metni")).toHaveLength(1);
    // Ağaç kanıt olamadıysa nedeni söylenir; ağaç sağlıklıysa (düğüm var) bu not düşmez.
    expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("Bedesten madde ağacı bu yokluğu doğrulamadı"))).toBe(!ad.startsWith("ağaçta düğüm var"));
  });

  test("mevzuat_metni de hatalıysa bugünkü mevzuat.gov.tr yedeği: bedesten_metin_servisi_yok yalnız burada düşer; bulunamayan madde yine kanıtlı sonuc_yok", async () => {
    const d = await tamMetinDuzeni(null);
    const z = await maddeIste(d, "8/A");
    expect(z.belgeler[0]!.metin).toContain("Harfli gov maddesi, ikinci fıkra.");
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci", "mevzuat_gov/ara", "mevzuat_gov/metin"]);
    expect(adimlar(z)).toEqual(["bedesten:tamam", "bedesten:http_404", "bedesten:tamam", "mevzuat_gov:tamam", "mevzuat_gov:tamam"]);
    expect([z.uyari, z.agent_action_hint]).toEqual([["bedesten_metin_servisi_yok"], "proceed_with_caveat"]);
    const yok = await maddeIste(d, "11");
    expect([yok.durum, yok.uyari]).toEqual(["sonuc_yok", ["bedesten_metin_servisi_yok", "eslesme_belirsiz"]]);
    expect(yok.sorgu_yorumu.notlar).toContain("madde 11 hiçbir kaynakta bulunamadı (Bedesten madde ağacı ve mevzuat.gov.tr metni tarandı): kanunun son maddesi 10");
  });

  test("iki metin de alınamazsa kaynak_erisilemedi; metin gelmediği için yedek uyarısı da yok", async () => {
    const d = await tamMetinDuzeni(null);
    d.bekci.yanit("mevzuat_gov", "metin", hata("baglanti_kesildi"));
    const z = await maddeIste(d, "8/A");
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "baglanti_kesildi", []]);
  });

  test.each<[string, string, () => string]>([
    ["karakter", "madde_metin_siniri", () => `${TAM_METIN}\n${"z".repeat(MADDE_METIN_AZAMI_KARAKTER)}`],
    ["başlık", "madde_baslik_siniri", () => "MADDE 1- x\n".repeat(MADDE_AZAMI_BASLIK + 1) + TAM_METIN],
  ])("tam metin ayıklayıcının %s sınırını aşarsa ne var ne yok denir: kaynak_erisilemedi(ayristirma); yedeğe gidilmez", async (_ad, ayrinti, metin) => {
    const d = await tamMetinDuzeni(metin());
    for (const madde of ["8/A", "8/B"]) {
      const z = await maddeIste(d, madde);
      expect([z.durum, z.sebep, z.uyari], madde).toEqual(["kaynak_erisilemedi", "ayristirma", []]);
      expect(adimlar(z), madde).toEqual(["bedesten:tamam", "bedesten:ayristirma", "bedesten:tamam"]);
      expect(z.sorgu_yorumu.notlar.join("\n"), madde).toContain(ayrinti);
    }
    expect(d.bekci.kaynaga("mevzuat_gov")).toEqual([]);
  });

  test.each<[string, number, string[]]>([
    ["tam metin", 50_000, ["bedesten/mevzuat_ara"]],
    ["madde listesi", 25_000, ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]],
  ])("bütçe %s adımında biterse yokluk söylenmez, istek gönderilmez", async (_ad, sure, sira) => {
    const d = await tamMetinDuzeni();
    d.bekci.kovaSuresi["bedesten"] = sure; // bütçe 50 sn
    const z = await maddeIste(d, "99");
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
    expect(d.bekci.sira).toEqual(sira);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("bedesten.madde_agaci erisilemedi (zaman_asimi/arac_butcesi)");
  });

  test.each([
    ["tr://khk/375", "KHK", "sonuc_yok", "mevzuatın son maddesi 10", 0],
    ["tr://yonetmelik/46293", "KKY", "kaynak_erisilemedi", "okunan metin güncel olmayabilir: madde 11 sonradan eklenmiş olabilir, olmadığı söylenemez", 1], // 12 saat saklanır: üç okumada tek istek
  ])("%s: harfli ve düz madde tam metinden ayıklanır; olmayan maddeye ancak kaynağın güncel tuttuğu türde «yok» denir", async (uri, kod, durum, not, govIstegi) => {
    const d = await tamMetinDuzeni();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([olculenKunye(kod)]));
    const iste = async (madde: string): Promise<Zarf> => zarfOku(await mevzuatGetir({ tr_uri: uri, madde, depth: "full" }, d.ctx));
    const harfli = await iste("8/A");
    expect(harfli.belgeler[0]!.metin).toBe(M8A);
    expect(harfli.belgeler[0]!.kunye).toMatchObject({ tur: kod });
    expect(harfli.sorgu_yorumu.notlar).toContain("madde, mevzuatın tam metninden ayıklandı"); // yönetmelik ve KHK "kanun" değildir
    expect((await iste("9")).belgeler[0]!.metin).toBe(M9);
    expect(d.bekci.kaynaga("mevzuat_gov")).toHaveLength(govIstegi);
    const yok = await iste("11");
    expect(yok.durum).toBe(durum);
    expect(yok.sorgu_yorumu.notlar.join("\n")).toContain(not);
  });

  test("okunamayan madde yazımı girdi hatasıdır, kaynağa gidilmez; ileti doğru biçimleri bir kez örnekler", async () => {
    const d = await tamMetinDuzeni();
    for (const madde of ["Ek", "geçici", "Madde 5", "geçici 3/2", "ek 4-6", "ek 1, 2", "3 geçici", "asıl 5"]) {
      const ileti = hataMetni(await mevzuatGetir({ mevzuat_no: "6698", madde }, d.ctx));
      expect(ileti.split('"53/Ç", "ek 4", "geçici 3" ya da "mükerrer 257" biçiminde olmalı').length, `${madde}: ${ileti}`).toBe(2);
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("devam_imleci: aynı yolda maddeyi sürdürür; madde yolu, madde ya da kaynak değişince sessizce uygulanmaz", async () => {
    const uzun = `MADDE 8- (1) ${"Uzun sekizinci madde metni. ".repeat(30)}\n(2) Son fıkra.`;
    const tam = `SENTETİK KANUN\n${uzun}\nMADDE 9- (1) ${"Dokuzuncu madde metni. ".repeat(30)}`;
    const kur = async (yol: "dugum" | "tam_metin" | "gov"): Promise<Duzen> => {
      const d = await tamMetinDuzeni(yol === "tam_metin" ? tam : null);
      if (yol === "dugum") d.bekci.yanit("bedesten", "madde_getir", belgeYaniti(await belgeUret(`Kenar başlığı\n${uzun}`))); // listedeki metin başka bir baskının olabilir
      if (yol === "gov") d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(tam.replaceAll("Uzun", "Upuzun"))));
      return d;
    };
    const iste = async (yol: "dugum" | "tam_metin" | "gov", imlec?: string | null, madde = "8") => mevzuatGetir({ mevzuat_no: "6698", madde, depth: "full", max_tokens: 60, ...(imlec ? { devam_imleci: imlec } : {}) }, (await kur(yol)).ctx);

    let birlesik = "";
    let imlec: string | null = null;
    for (let i = 0; i < 30; i++) {
      const b: Zarf["belgeler"][number] = zarfOku(await iste("tam_metin", imlec)).belgeler[0]!;
      birlesik += b.metin;
      imlec = b.devam_imleci;
      if (imlec === null) break;
    }
    expect(birlesik).toBe(uzun);

    const ilk = { dugum: zarfOku(await iste("dugum")).belgeler[0]!.devam_imleci, tam_metin: zarfOku(await iste("tam_metin")).belgeler[0]!.devam_imleci };
    for (const [eski, yeni, madde] of [["dugum", "tam_metin", "8"], ["tam_metin", "dugum", "8"], ["tam_metin", "gov", "8"], ["tam_metin", "tam_metin", "9"]] as const) {
      expect(ilk[eski], eski).not.toBeNull();
      expect(hataMetni(await iste(yeni, ilk[eski], madde)), `${eski} → ${yeni} m.${madde}`).toMatch(/devam_imleci/);
    }
  });

  test("ham arşive kanunun TAM metni gider, ayıklanan madde değil", async () => {
    const d = await tamMetinDuzeni();
    const tam = await belgeUret(TAM_METIN);
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(tam));
    await maddeIste(d, "8/A");
    await d.arkaPlanBitti();
    expect([...d.r2.yazilanlar.values()].map((b) => Buffer.from(b).toString("base64"))).toEqual([tam.ham_b64]);
  });
});

describe("mevzuat_getir: bulunan madde istenenden ya da kanundakinden farklıysa söylenir (B5 incelemesi M4, M5, M8, M9)", () => {
  const YURUTME = "MADDE 10- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
  /** `satirlar` kanunun tam metnidir. */
  const oku = async (madde: string, ...satirlar: string[]): Promise<Zarf> => maddeIste(await tamMetinDuzeni(satirlar.join("\n")), madde);
  const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
  const adresle = async (adres: string, ...satirlar: string[]): Promise<Zarf> => zarfOku(await mevzuatGetir({ tr_uri: `tr://kanun/6698/${adres}`, depth: "full" }, (await tamMetinDuzeni(satirlar.join("\n"))).ctx));

  test("yalnız I/İ yazımı ayrılan madde: kanundaki yazımı söylenir; adres o maddeyi açtığı için yazılır (5395 m.41/I)", async () => {
    const kanun = ["MADDE 41- a", "MADDE 41/İ- b", "MADDE 42- c"];
    const z = await oku("41/I", ...kanun);
    expect([z.belgeler[0]!.metin, z.uyari]).toEqual(["MADDE 41/İ- b", []]);
    expect(z.sorgu_yorumu.notlar).toContain("madde 41/I kanunda 41/İ olarak yazılı");
    expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://kanun/6698/m41-i");
    expect(notlar(await oku("41/İ", ...kanun))).not.toContain("olarak yazılı");
    // Ağaçtaki düğüm için de geçerlidir.
    const d = yeniDuzen();
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret("MADDE 41/İ- b")) });
    d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("k30", "30", "Madde No: 30"), maddeDugumu("k41i", "41/İ", "Madde No: 41/İ")]));
    expect((await maddeIste(d, "41/I")).sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["madde 41/I kanunda 41/İ olarak yazılı", "madde_tr_uri: tr://kanun/6698/m41-i"]));
  });

  test("adres notu adresin gerçekte açtığı maddeye bakar: 150/ı'nın noktalı eşi yoksa adres yazılır, 53/Ç'nin adresi onu açmıyorsa yazılmaz", async () => {
    const z = await oku("150/ı", "MADDE 150- a", "Madde 150/ı – b", "MADDE 151- c");
    expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://kanun/6698/m150-i");
    expect(notlar(z)).not.toContain("yazılmadı");
    const ikisi = ["MADDE 53- a", "MADDE 53/C- c", "MADDE 53/Ç- ç", "MADDE 54- d"];
    const yalnizC = ikisi.filter((x) => !x.includes("53/C-"));
    for (const [kanun, acilan] of [[ikisi, "MADDE 53/C- c"], [yalnizC, undefined]] as const) {
      const n = notlar(await oku("53/Ç", ...kanun));
      expect(n).toContain("madde 53/Ç için tr:// adresi yazılmadı: adres harfi katlar (m53-c bu maddeyi açmaz); madde alanını kullanın");
      expect(n).not.toContain("madde_tr_uri");
      expect((await adresle("m53-c", ...kanun)).belgeler[0]?.metin).toBe(acilan); // notun dediği doğru
    }
  });

  test("ortak başlık: metnin hangi maddeler için aynı olduğu söylenir", async () => {
    const kanun = ["MADDE 379- a", "Madde 380 – 412 – (Mülga: 22/7/1998-4369/82 md.)", "MADDE 413- b", "Madde 414, 415, 420 – (Mülga: 22/7/1998-4369/82 md.)", "MADDE 421- c"];
    const z = await oku("390", ...kanun);
    expect(z.belgeler[0]!.metin).toBe(kanun[1]);
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "auto_proceed"]);
    expect(z.sorgu_yorumu.notlar).toContain("ortak başlık (madde 380–412): metin bu maddelerin hepsi için aynıdır");
    expect(notlar(await oku("415", ...kanun))).toContain("ortak başlık (madde 414, 415, 420)");
    expect(notlar(await oku("413", ...kanun))).not.toContain("ortak başlık");
  });

  test("yürütme maddesinden sonraki cetvel metne alınmaz ve kaç karakter olduğu söylenir; ağaçtan gelen maddede de", async () => {
    const yalniz = "(1) SAYILI CETVEL\nUnvan Derece\nMemur 5[1]";
    const cetvel = `${yalniz}\n[1] Dipnot.`; // sondaki dipnot bloğu ayrılan bölümden sayılmaz
    const not = `yürütme maddesinden sonra gelen ${yalniz.length} karakterlik bölüm (cetvel, liste, işlenemeyen hüküm) metne alınmadı; tamamı için madde vermeden isteyin`;
    const z = await oku("10", "MADDE 9- a", YURUTME, cetvel);
    expect(z.belgeler[0]!.metin).toBe(YURUTME);
    expect(z.sorgu_yorumu.notlar).toContain(not);
    expect(notlar(await oku("9", "MADDE 9- a", YURUTME, cetvel))).not.toContain("metne alınmadı");
    expect(notlar(await oku("10", "MADDE 9- a", YURUTME))).not.toContain("metne alınmadı");

    const d = yeniDuzen(); // ağaçtaki düğümün metni kendi kenar başlığıyla başlar
    mevzuatDuzeni(d, { maddeGetir: belgeYaniti(await belgeUret(`Yürütme:\n${YURUTME}\n${cetvel}`)) });
    d.bekci.yanit("bedesten", "madde_agaci", DUZ_AGAC);
    const dugum = await maddeIste(d, "10");
    expect(dugum.belgeler[0]!.metin).toBe(`Yürütme:\n${YURUTME}`);
    expect(dugum.sorgu_yorumu.notlar).toContain(not);
    // Bütün metin istenince cetvel yerindedir.
    expect(zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full" }, (await tamMetinDuzeni(["MADDE 9- a", YURUTME, cetvel].join("\n"))).ctx)).belgeler[0]!.metin).toContain("SAYILI CETVEL");
  });

  test("kanunun kendi madde sırasına oturmayan madde: verilir ama eslesme_belirsiz ve notla (metne eklenmiş başka düzenleme)", async () => {
    const kanun = ["MADDE 1- a", "MADDE 2- b", "MADDE 57- başka kanunun maddesi", "MADDE 3- c", YURUTME.replace("10", "4")];
    const z = await oku("57", ...kanun);
    expect(z.belgeler[0]!.metin).toBe(kanun[2]);
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", ["eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain("madde kanunun kendi madde sırasına oturmuyor: metne eklenmiş başka bir düzenlemeye ait olabilir");
    for (const madde of ["1", "2", "3", "4"]) expect((await oku(madde, ...kanun)).uyari, madde).toEqual([]);
  });

  test("ayrık yazılmış (NFD) madde harfi kabul edilir", async () => {
    for (const [madde, metin] of [["53/Ç", "MADDE 53/Ç- ç"], ["41/İ", "MADDE 41/İ- b"]] as const) {
      const ayrik = madde.normalize("NFD");
      expect(ayrik).not.toBe(madde);
      expect((await oku(ayrik, "MADDE 41- a", "MADDE 41/İ- b", "MADDE 53- c", "MADDE 53/Ç- ç")).belgeler[0]!.metin).toBe(metin);
    }
  });
});

// Kural `madde-ayikla.ts` dosya başında; yerel tohum (915 kanun): 6.010 önekli başlık, 53 kanunda aynı ad birden çok kez geçiyor.
describe("mevzuat_getir: ek, geçici ve mükerrer madde (Tur 5 H1)", () => {
  const ONEKLI = {
    "mükerrer 20": "Mükerrer Madde 20 – (Ek: 10/1/2025-7500/1 md.) Mükerrer yirmi.",
    "mükerrer 20/B": "Mükerrer Madde 20/B – Yirmi B.",
    "ek 4": "Ek Madde 4 – (Değişik: 4/6/2025-7550/4 md.) Ek dört.",
    "ek geçici 1": "Ek Geçici Madde 1 – Ek geçici bir.",
    "geçici 1": "Geçici Madde 1 – Kanunun kendi geçici birinci maddesi.",
    "geçici 3": "Geçiş hükmü\nGeçici Madde 3 – Geçici üç, birinci fıkra.\nGeçici üç, ikinci fıkra.[1]",
  } as const;
  const YURUTME = "MADDE 21- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
  const EKLENEN = ["7000 SAYILI KANUNUN İŞLENEMEYEN HÜKÜMLERİ", "Geçici Madde 1 – Başka kanunun geçici birinci maddesi.", "Geçici Madde 9 – Başka kanunun geçici dokuzuncu maddesi."];
  const TANIM = "[1] 1/2/2026 tarihli ve 7600 sayılı Kanunun 2 nci maddesiyle değiştirilmiştir.";
  const KANUN = ["SENTETİK KANUN", "MADDE 3- Üç.", "MADDE 4- Dört.", "MADDE 20- Yirmi.", ...Object.values(ONEKLI), YURUTME, ...EKLENEN, TANIM];
  const kanundan = async (satirlar: readonly string[] = KANUN): Promise<Duzen> => tamMetinDuzeni(satirlar.join("\n"));
  const adresle = async (d: Duzen, parca: string, o: Record<string, unknown> = {}): Promise<Zarf> => zarfOku(await mevzuatGetir({ tr_uri: `tr://kanun/6698/${parca}`, depth: "full", ...o }, d.ctx));
  const metni = (z: Zarf): string | undefined => z.belgeler[0]?.metin;

  test.each<[string, keyof typeof ONEKLI, string]>([
    ["mükerrer 20", "mükerrer 20", "mukerrer-m20"],
    ["20 mükerrer", "mükerrer 20", "mukerrer-m20"],
    ["Mükerrer Madde 20/B", "mükerrer 20/B", "mukerrer-m20-b"],
    ["Ek Madde 4", "ek 4", "ek-m4"],
    ["EK GEÇİCİ 1", "ek geçici 1", "ek-gecici-m1"],
    ["gecici 3", "geçici 3", "gecici-m3"],
    ["geçici m. 3", "geçici 3", "gecici-m3"],
    ["geç. 3", "geçici 3", "gecici-m3"],
  ])("%s: madde kendi metniyle, dipnotu ve kenar başlığıyla gelir; ağaca ve öbür kaynağa istek gitmez, yanıtta kanonik adı ve adresi durur", async (girdi, ad, parca) => {
    const [d, dAdres] = [await kanundan(), await kanundan()];
    for (const [z, duzen] of [[await maddeIste(d, girdi), d], [await adresle(dAdres, parca), dAdres]] as const) {
      expect(metni(z)).toBe(ad === "geçici 3" ? `${ONEKLI[ad]}\n\nDipnotlar:\n${TANIM}` : ONEKLI[ad]);
      expect([z.durum, z.uyari, z.agent_action_hint, z.sorgu_yorumu.maddeler]).toEqual(["sonuc_var", [], "auto_proceed", [ad]]);
      expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([AYIKLAMA_NOTU, `madde_tr_uri: tr://kanun/6698/${parca}`, "kanunun tam metnine işlenmiş son değişiklik 1/2/2026"]));
      expect(duzen.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    }
  });

  test("düz numara önekli maddeyi, önekli numara düz maddeyi ya da başka önektekini getirmez", async () => {
    expect([metni(await maddeIste(await kanundan(), "3")), metni(await maddeIste(await kanundan(), "4")), metni(await maddeIste(await kanundan(), "20"))]).toEqual(["MADDE 3- Üç.", "MADDE 4- Dört.", "MADDE 20- Yirmi."]);
    for (const madde of ["1", "9", "geçici 4", "geçici 20", "ek 3", "ek 1", "mükerrer 4", "ek geçici 3", "geçici 1/A"]) {
      const z = await maddeIste(await kanundan(), madde);
      expect([z.durum, z.belgeler], madde).toEqual(["kaynak_erisilemedi", []]);
    }
  });

  test.each<[string, string]>([
    ["geçici 99", "kanunun metninde son geçici madde 3"],
    ["ek 5", "kanunun metninde son ek madde 4"],
    ["ek geçici 2", "kanunun metninde son ek geçici madde 1"],
    ["mükerrer 15", "kanunun metninde son mükerrer madde 20/B"],
    ["mükerrer 99/A", "kanunun metninde son mükerrer madde 20/B"],
  ])("%s metinde yoksa «yok» denmez: not o önekli son maddeyi ve metne işlenen son değişikliği söyler; ağaca istek gitmez", async (madde, son) => {
    const d = await kanundan();
    const z = await maddeIste(d, madde);
    expect([z.durum, z.sebep, z.uyari, z.agent_action_hint, z.sorgu_yorumu.maddeler]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"], "proceed_with_caveat", [madde]]);
    expect(notu(z)).toContain(`${son}; metin 1/2/2026 değişikliğini içeriyor: madde ${madde} sonradan eklenmiş, kaldırılıp metinden çıkarılmış ya da başlığı tanınmamış olabilir, olmadığı söylenemez`);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
  });

  test("kanunda o önekte hiç madde yoksa ve metin değişiklik günü taşımıyorsa not bunu söyler; yürütme maddesinden sonra eklenenler kanunun son maddesi sayılmaz", async () => {
    const yalin = ["MADDE 1- Bir.", "MADDE 2- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür."];
    for (const satirlar of [yalin, [...yalin, "Geçici Madde 7 – Başka kanunun maddesi."]])
      expect(notu(await maddeIste(await kanundan(satirlar), "geçici 8"))).toContain("kanunun metninde kendi geçici maddesi görülmedi: madde geçici 8 sonradan eklenmiş, kaldırılıp metinden çıkarılmış");
  });

  // Tohumda sekiz kanun: yalnız numarasızı olanlar 3621, 4793, 3620, 3346, 2349 (muvakkat) ve 2918 (ek geçici); numaralısı da olanlar 657 ve 3269.
  test("bulunmayan önekli maddenin notu kanunun numarasız başlığını ve metnin sonunun görülmediğini de söyler", async () => {
    const SON = "MADDE 2- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    const kalan = (ad: string): string => `: madde ${ad} sonradan eklenmiş, kaldırılıp metinden çıkarılmış ya da başlığı tanınmamış olabilir, olmadığı söylenemez`;
    const VAR = "numarası yazılmamış geçici madde var, aranan o olabilir";
    for (const [satirlar, ad, basi] of [
      [["MADDE 1- Bir.", "Geçici Madde – Numarasız.", SON], "geçici 1", VAR], // 3621
      [["MADDE 1- Bir.", "Geçici Madde – Numarasız.", SON], "muvakkat 1", VAR],
      [["MADDE 1- Bir.", "Geçici Madde – Numarasız.", "Geçici Madde 6 – Altı.", SON], "geçici 9", `son geçici madde 6; ${VAR}`], // 3269
      [["MADDE 1- Bir.", "Geçici Madde – Numarasız.", SON], "ek 1", "kendi ek maddesi görülmedi"],
      [["MADDE 1- Bir.", SON, "Geçici Madde – Başka kanunun maddesi."], "geçici 1", "kendi geçici maddesi görülmedi"],
      [["MADDE 1- Bir.", "Ek Madde 1 – Ek.", "MADDE 2- Metin burada kesik."], "ek 9", "son ek madde 1; metnin sonu görülmedi (yürütme maddesi tanınmadı), eksik olabilir"],
    ] as const)
      expect((await maddeIste(await kanundan([...satirlar]), ad)).sorgu_yorumu.notlar, `${ad}: ${basi}`).toContain(`kanunun metninde ${basi}${kalan(ad)}`);
  });

  test("tek ayrık: mükerrer N kanıtlanmış son maddeden büyükse düz maddenin kuralı geçer, kanıt için ağaca bakılır", async () => {
    const d = await kanundan();
    const z = await maddeIste(d, "mükerrer 99");
    expect([z.durum, z.uyari]).toEqual(["sonuc_yok", ["eslesme_belirsiz"]]);
    expect(notu(z)).toContain("madde mükerrer 99 hiçbir kaynakta bulunamadı (Bedesten madde ağacı ve Bedesten metni tarandı): kanunun son maddesi 21");
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci"]);
    const agacsiz = await maddeIste(await tamMetinDuzeni(KANUN.join("\n"), hata("http_503")), "mükerrer 99");
    expect([agacsiz.durum, agacsiz.sebep]).toEqual(["kaynak_erisilemedi", "http_503"]);
  });

  test("aynı ad iki kez geçiyorsa yürütme maddesinden önceki kanunundur, öbürü notta söylenir; yalnız sonradaki varsa eslesme_belirsiz ile döner", async () => {
    const kendi = await maddeIste(await kanundan(), "geçici 1");
    expect([metni(kendi), kendi.uyari]).toEqual([ONEKLI["geçici 1"], []]);
    expect(notu(kendi)).toContain("geçici 1 adını taşıyan 1 başlık daha var, kanunun yürütme maddesinden sonra (eklenmiş başka düzenlemenin olabilir): kanunun kendi maddesi alındı");
    const eklenen = await maddeIste(await kanundan(), "geçici 9");
    expect([metni(eklenen), eklenen.durum, eklenen.uyari, eklenen.agent_action_hint]).toEqual([EKLENEN[2], "sonuc_var", ["eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(notu(eklenen)).toContain("madde geçici 9 kanunun yürütme maddesinden sonra duruyor: metne eklenmiş başka bir düzenlemeye ait olabilir");
  });

  test("hangisinin kanunun kendi maddesi olduğu yerinden anlaşılmıyorsa ilki döner: eslesme_belirsiz, not öbürlerinin sayısını söyler", async () => {
    const z = await maddeIste(await kanundan(["MADDE 1- Bir.", "Ek Madde 2 – İlk ek iki.", "Ek Madde 2 – İkinci ek iki.", "Ek Madde 2 – Üçüncü ek iki.", YURUTME]), "ek 2");
    expect([metni(z), z.uyari, z.agent_action_hint]).toEqual(["Ek Madde 2 – İlk ek iki.", ["eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(notu(z)).toContain("ek 2 adını taşıyan 2 başlık daha var, hangisinin kanunun kendi maddesi olduğu anlaşılmıyor: ilki alındı; öbürleri için madde vermeden bütün metni isteyin");
  });

  test("dönen madde istenen madde olmayabiliyorsa fıkrası için «yok» denmez; kanunun kendi maddesi belliyse denir", async () => {
    const IKI = ["MADDE 1- Bir.", "Geçici Madde 2 – (1) İlk geçici iki.", "Geçici Madde 2 – (1) İkinci geçici iki.", "(2) Onun ikinci fıkrası.", YURUTME];
    const z = await maddeIste(await kanundan(IKI), "geçici 2", { fikra: 2 });
    expect(z.uyari).toEqual(["eslesme_belirsiz", "fikra_duzeyi_desteklenmiyor"]);
    expect(notu(z)).toContain("dönen madde geçici 2 metninde fıkra 2 yok (son fıkrası 1), ama istenen madde dönen madde olmayabilir: fıkranın olmadığı söylenemez");
    const kendi = await maddeIste(await kanundan(["MADDE 1- Bir.", "Geçici Madde 1 – (1) Kanunun geçici biri.", YURUTME, ...EKLENEN]), "geçici 1", { fikra: 2 });
    expect(kendi.uyari).toEqual(["fikra_yok"]);
  });

  test("muvakkat, geçicinin eski yazımıdır: kanunda yalnız biri varsa iki ad da onu bulur; madde geçici adıyla ve adresiyle döner, kanundaki yazımı notta durur", async () => {
    const [MUVAKKAT, GECICI] = ["Muvakkat Madde 1 – Eski yazım.", "Geçici Madde 2 – Yeni yazım."];
    const satirlar = ["MADDE 1- Bir.", MUVAKKAT, GECICI, YURUTME];
    for (const z of [
      await maddeIste(await kanundan(satirlar), "muvakkat 1"),
      await maddeIste(await kanundan(satirlar), "geçici 1"),
      await adresle(await kanundan(satirlar), "gecici-m1"),
      await adresle(await kanundan(satirlar), "muvakkat-m1"),
      await adresle(await kanundan(satirlar), "gecici-m1", { madde: "muvakkat 1" }),
    ]) {
      expect([metni(z), z.uyari, z.sorgu_yorumu.maddeler]).toEqual([MUVAKKAT, [], ["geçici 1"]]);
      expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["madde geçici 1 kanunda muvakkat 1 olarak yazılı", "madde_tr_uri: tr://kanun/6698/gecici-m1"]));
    }
    const iki = await maddeIste(await kanundan(satirlar), "muvakkat 2");
    expect([metni(iki), iki.sorgu_yorumu.maddeler]).toEqual([GECICI, ["geçici 2"]]);
    expect(iki.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["madde muvakkat 2 kanunda geçici 2 olarak yazılı", "madde_tr_uri: tr://kanun/6698/gecici-m2"]));
  });

  test("aynı numarada ikisi de varsa istenen yazım döner, not öbürünü söyler (6831 m.1–5)", async () => {
    const satirlar = ["MADDE 1- Bir.", "Muvakkat Madde 1 – Kanunun kendi maddesi.", YURUTME, "Geçici Madde 1 – Eklenmiş madde."];
    const eski = await maddeIste(await kanundan(satirlar), "muvakkat 1");
    expect([metni(eski), eski.uyari, eski.sorgu_yorumu.maddeler]).toEqual([satirlar[1], [], ["muvakkat 1"]]);
    expect(eski.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["kanunda geçici 1 de var: ayrı maddedir, o adla isteyin", "madde_tr_uri: tr://kanun/6698/muvakkat-m1"]));
    const yeni = await maddeIste(await kanundan(satirlar), "geçici 1");
    expect([metni(yeni), yeni.uyari, yeni.sorgu_yorumu.maddeler]).toEqual([satirlar[3], ["eslesme_belirsiz"], ["geçici 1"]]);
    expect(yeni.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["kanunda muvakkat 1 de var: ayrı maddedir, o adla isteyin", "madde_tr_uri: tr://kanun/6698/gecici-m1"]));
  });

  test("adres ile madde alanı: aynı madde kabul edilir, öneki ayrılan çelişir", async () => {
    for (const madde of ["geçici 3", "Geçici Madde 3", "muvakkat 3"]) expect(metni(await adresle(await kanundan(), "gecici-m3", { madde })), madde).toContain(ONEKLI["geçici 3"]);
    for (const [parca, madde] of [["gecici-m3", "3"], ["m3", "geçici 3"], ["ek-m4", "geçici 4"], ["mukerrer-m20-b", "mükerrer 20"]] as const) {
      const d = await kanundan();
      expect(hataMetni(await mevzuatGetir({ tr_uri: `tr://kanun/6698/${parca}`, madde }, d.ctx)), `${parca} ${madde}`).toContain("madde ile tr_uri çelişiyor");
      expect(d.bekci.cagrilar).toEqual([]);
    }
  });

  test("Bedesten metni alınamazsa ağaç sorulmadan mevzuat.gov.tr metnine geçilir; başlıksız metinde de ağaca bakılmaz", async () => {
    const d = await tamMetinDuzeni(null);
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(KANUN.join("\n"))));
    const z = await maddeIste(d, "ek 4");
    expect([metni(z), z.uyari]).toEqual([ONEKLI["ek 4"], ["bedesten_metin_servisi_yok"]]);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/ara", "mevzuat_gov/metin"]);
    const basliksiz = await tamMetinDuzeni("SENTETİK KANUN\nBaşlıksız metin.");
    const y = await maddeIste(basliksiz, "geçici 1");
    expect([y.durum, y.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
    expect(basliksiz.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
  });

  test("mülga belgedeki önekli madde kendi adresiyle gelir; yürürlükteki kanunda yalnız kaldırıldığı yazan önekli madde oraya yollar (506 geçici m.20)", async () => {
    const kaldirilmis = "Geçici Madde 20 – Sandıklar hakkında eski hüküm.";
    const metin = ["Madde 12 ilâ 25 – (Mülga: 17/4/2008-5754/90 md.)", kaldirilmis, "Madde 26 – Yirmi altı."].join("\n");
    const z = await mulgaOku(await mulgaDuzeni([M506], { metin }), { tr_uri: "tr://mulga/506/gecici-m20" });
    expect([metni(z), z.uyari, z.sorgu_yorumu.maddeler]).toEqual([kaldirilmis, ["mulga_mevzuat"], ["geçici 20"]]);
    expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://mulga/506/gecici-m20");
    const yururlukte = ["Madde 1 – Bir.", "Geçici Madde 20 – (Mülga: 17/4/2008-5754/90 md.)"].join("\n");
    const k = await mulgaOku(await mulgaDuzeni([K506, M506], { metin: yururlukte }), { mevzuat_no: "506", madde: "geçici 20" });
    expect(notu(k)).toContain("madde yürürlükten kaldırılmış; kaldırılmış metni: tr://mulga/506/gecici-m20");
  });
});

describe("mevzuat_getir: ayıklanan maddenin sonunda kalan sonraki kenar başlığı", () => {
  /** m.8'in sonuna `son` satırı kalmış metin; m.10'un kenar başlığı `onuncu` (`null`: kanunda kenar başlığı yok). Kural `kenar-basligi.ts`tedir, biçimleri orada sınanır. */
  const oku = async (son: string, onuncu: string | null = "Yürürlük", agac?: CagriSonucu): Promise<Zarf> => {
    const metin = [`MADDE 8- (1) Sekizinci madde.\n(2) İkinci fıkra.${son}`, "MADDE 9- (1) Dokuzuncu madde.", ...(onuncu === null ? [] : [onuncu]), "MADDE 10- (1) Onuncu madde."].join("\n");
    const d = await tamMetinDuzeni(metin, agac);
    const z = await maddeIste(d, "8");
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    return z;
  };
  const metni = async (...o: Parameters<typeof oku>): Promise<string> => (await oku(...o)).belgeler[0]!.metin;
  const MADDE = "MADDE 8- (1) Sekizinci madde.\n(2) İkinci fıkra.";
  const KALAN_NOTU = (satir: string): string => `ardından gelen maddenin kenar başlığı olabilir: «${satir}»`;

  test("notta anılan başlığa ayraçsız yapışan dipnot numarası gösterilmez", async () => {
    const z = await oku("\nİdari yaptırımlar7", null);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain(KALAN_NOTU("İdari yaptırımlar"));
  });

  test("sonraki maddenin başlığı atılır (boşluk farkı önemsiz); yalnız o satır atılır", async () => {
    expect(await metni("\nİdari yaptırımlar:")).toBe(MADDE);
    expect(await metni("\n \u00a0İdari  yaptırımlar ")).toBe(MADDE);
    expect(await metni("\n(3) Üçüncü fıkra\nİdari yaptırımlar")).toBe(`${MADDE}\n(3) Üçüncü fıkra`);
    expect((await oku("\nİdari yaptırımlar:")).sorgu_yorumu.notlar.join("\n")).not.toContain("kenar başlığı olabilir");
  });

  test("atılan başlık kendi maddesinin üstündedir: metin onunla başlar (madde listesinin düğümleri gibi)", async () => {
    const metin = ["Erişimin engellenmesi", "MADDE 8- (1) Sekizinci madde.", "İdari  yaptırımlar:", "MADDE 9- (1) Dokuzuncu madde.", "MADDE 10- (1) Onuncu madde."].join("\n");
    const oku = async (madde: string): Promise<string> => (await maddeIste(await tamMetinDuzeni(metin), madde)).belgeler[0]!.metin;
    expect(await oku("8")).toBe("Erişimin engellenmesi\nMADDE 8- (1) Sekizinci madde.");
    expect(await oku("9")).toBe("İdari  yaptırımlar:\nMADDE 9- (1) Dokuzuncu madde.");
    expect(await oku("10")).toBe("MADDE 10- (1) Onuncu madde.");
  });

  test.each<[string, string, string | null]>([
    ["kanunda kenar başlığı yok", "\nİdari yaptırımlar", null],
    ["başlık satırın yalnız bir parçası", "\n(3) Üçüncü fıkra: İdari yaptırımlar", "Yürürlük"],
    ["cümle", "\nBu madde hükümleri saklıdır.", "Yürürlük"],
  ])("emin değilse metne dokunulmaz: %s", async (_ad, son, onuncu) => {
    expect(await metni(son, onuncu)).toBe(`${MADDE}${son}`);
  });

  // Başlıklar 6102 sayılı Kanunun, gövdeler kısaltıldı.
  test("çok düzeyli başlığın bütün satırları kendi maddesindedir, dipnotu da (TTK m.144, m.145)", async () => {
    const basliklari = ["4. Birleşme sözleşmesi ve birleşme raporu[26]", "a) Birleşme sözleşmesi", "aa) Birleşme sözleşmesinin yapılması"];
    const metin = ["c) Ara bilanço", "MADDE 144- (1) Ara bilanço çıkarılır.", ...basliklari, "MADDE 145- (1) Yazılı şekilde yapılır.", "bb) Birleşme sözleşmesinin içeriği", "MADDE 146- (1) Adları.", "[26] Bu başlık değiştirilmiştir."].join("\n");
    const oku = async (madde: string): Promise<Zarf> => maddeIste(await tamMetinDuzeni(metin), madde);
    const onceki = await oku("144");
    expect(onceki.belgeler[0]!.metin).toBe("c) Ara bilanço\nMADDE 144- (1) Ara bilanço çıkarılır.");
    expect(onceki.sorgu_yorumu.notlar.join("\n")).not.toMatch(/kenar başlığı|dipnot/);
    expect((await oku("145")).belgeler[0]!.metin).toBe(`${basliklari.join("\n")}\nMADDE 145- (1) Yazılı şekilde yapılır.\n\nDipnotlar:\n[26] Bu başlık değiştirilmiştir.`);
  });

  test("yerinde bırakılan satır başlık olabiliyorsa not söyler: numarasız üst düzey başlık, kenar başlığı yazmayan kanunun son satırı", async () => {
    const ust = "Ortak hükümler";
    const z = await oku(`\n${ust}\n1. Genel olarak`);
    expect([z.belgeler[0]!.metin, z.uyari, z.agent_action_hint]).toEqual([`${MADDE}\n${ust}`, [], "auto_proceed"]);
    expect(z.sorgu_yorumu.notlar).toContain(KALAN_NOTU(ust));
    expect((await oku("\nİdari yaptırımlar", null)).sorgu_yorumu.notlar).toContain(KALAN_NOTU("İdari yaptırımlar"));
  });

  test.each<[string, CagriSonucu]>([
    ["alınamıyor", hata("http_503")],
    ["m.9'un düğümü başlıksız", arama([maddeDugumu("k9", "9", "Madde No: 9")])],
    ["9 numarasını iki düğüm taşıyor", arama([maddeDugumu("k9", "9", "Madde No: 9 - İdari yaptırımlar"), maddeDugumu("k9ek", "9", "Madde No: 9 - Eklenmiş düzenleme")])],
  ])("başlığı ağaç değil metin söyler, ağacın hâli önemsizdir (%s)", async (_ad, agac) => {
    expect(await metni("\nİdari yaptırımlar", "Yürürlük", agac)).toBe(MADDE);
  });

  test("kenar başlığı yazmayan kanunda noktasız listenin son kalemi başlık sanılmaz", async () => {
    const LISTE = "MADDE 8- (1) İstenecek belgeler şunlardır:\nRuhsat\nİzin belgesi";
    for (const araya of ["MADDE 8/A- (1) Harfli madde.", "Mükerrer Madde 8- (1) Mükerrer madde."]) {
      const d = await tamMetinDuzeni(`${LISTE}\n${araya}\nMADDE 9- (1) Dokuzuncu madde.`);
      expect((await maddeIste(d, "8")).belgeler[0]!.metin, araya).toBe(LISTE);
    }
  });

  test("ardından madde gelmeyen son maddenin son satırı kendisinindir; yürütme maddesi kendi cümlesinde biter", async () => {
    const son = "MADDE 10- (1) Şunlar ihdas edilmiştir:\nBaşkan kadrosu";
    const oku = async (madde: string, ...satirlar: string[]): Promise<Zarf> => maddeIste(await tamMetinDuzeni(["Dokuzun başlığı", "MADDE 9- (1) Dokuzuncu madde.", ...satirlar].join("\n")), madde);
    const z = await oku("10", "Onun başlığı", son);
    expect(z.belgeler[0]!.metin).toBe(`Onun başlığı\n${son}`);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("kenar başlığı olabilir");
    const yurutme = "MADDE 11- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
    const y = await oku("11", "Onun başlığı", son, "Yürütme", yurutme, "Ekli liste:", "EK MADDE 1- (1) Ek madde.");
    expect(y.belgeler[0]!.metin).toBe(`Yürütme\n${yurutme}`);
    expect(y.sorgu_yorumu.notlar.join("\n")).not.toContain("kenar başlığı olabilir");
  });

  test("mevzuat.gov.tr metninde de atılır", async () => {
    const d = await tamMetinDuzeni(null);
    const z = await maddeIste(d, "8/A");
    expect(z.uyari).toEqual(["bedesten_metin_servisi_yok"]);
    expect(z.belgeler[0]!.metin.endsWith("ikinci fıkra.")).toBe(true); // ardından gelen «İdari yaptırımlar» 9'un başlığıdır
  });

  test("tek satırlık madde boşaltılmaz", async () => {
    const d = await tamMetinDuzeni("MADDE 8-\nMADDE 9- (1) Dokuzuncu madde.", arama([maddeDugumu("k9", "9", "Madde No: 9 - MADDE 8-")]));
    expect((await maddeIste(d, "8")).belgeler[0]!.metin).toBe("MADDE 8-");
  });
});

// ===========================================================================================================================
// yürürlükten kaldırılmış mevzuat (F5; docs/olcum/2026-12-22-bedesten-madde-agaci.md «Mülga mevzuat kaynakta ayrı türle duruyor»)
// ===========================================================================================================================

/** Ölçülen mülga künyeler (Bedesten, 2026-12-22): kimlik, tür, tertip ve ad kaynaktaki gibi. */
const mulgaKunye = (id: string, no: string, ad: string, tur = "MULGA", tertip = "3"): MevzuatKunye => bedestenMevzuat(id, no, ad, { tur, tertip, rg_tarihi: null, rg_sayisi: null, tr_uri: `tr://mulga/${no}` });
const M818 = mulgaKunye("335335", "818", "BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
const M506 = mulgaKunye("335562", "506", "SOSYAL SİGORTALAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "MULGA", "5");
const M551 = mulgaKunye("336283", "551", "PATENT HAKLARININ KORUNMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "MULGA_KHK", "5");
const M34 = mulgaKunye("340696", "34", "TÜRKİYE ADALET AKADEMİSİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 34)", "MULGA", "5");
/** 34'ün kaynakta yürürlükteki kaydı da var (canlı, 2026-12-22). */
const C34 = bedestenMevzuat("119034", "34", "TÜRKİYE ADALET AKADEMİSİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ", { tur: "CB_KARARNAME", tertip: "5", tr_uri: null });
/** Yalnız mülga kaydı olan CBK: numara uydurmadır. */
const M9034 = mulgaKunye("999034", "9034", "SENTETİK CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 9034)", "MULGA_CBK", "5");
const K506 = bedestenMevzuat("104496", "506", "SOSYAL SİGORTALAR KANUNU", { tur: "KANUN", tertip: "5" });
/** Aynı numarayı taşıyan Cumhurbaşkanı kararı: 818 araması onu da getirir, Kanun değildir. */
const cbKarar = (no: string): MevzuatKunye => bedestenMevzuat("119496", no, "SENTETİK CUMHURBAŞKANI KARARI", { tur: "CB_KARAR", tertip: "5", tr_uri: null });
/** «Dayanak gösterilemez» DENMEZ: HMK geçici m.3 1086'nın 427–444., 5320 m.8 1412'nin 305–326. maddelerini bugün de uygulatıyor. */
const MULGA_NOTU = "yürürlükten kaldırılmış mevzuat: metin yürürlükte değildir; geçiş hükümleri bazı maddelerini uygulatmayı sürdürebilir (ör. HMK geçici m.3, 5320 m.8), bu denetlenmedi";
const MULGA_METNI = "818 SAYILI SENTETİK KANUN\nMadde 1 – Birinci madde.\nMadde 2 – İkinci madde.";

async function mulgaDuzeni(ogeler: Sonuc[], o: { toplam?: number; metin?: string | null } = {}): Promise<Duzen> {
  const d = yeniDuzen();
  d.bekci.yanit("bedesten", "mevzuat_ara", arama(ogeler, o.toplam ?? ogeler.length));
  d.bekci.yanit("bedesten", "mevzuat_metni", o.metin === null ? hata("http_404", "belge_servisi") : belgeYaniti(await belgeUret(o.metin ?? MULGA_METNI)));
  return d;
}
const mulgaOku = async (d: Duzen, girdi: Record<string, unknown>): Promise<Zarf> => zarfOku(await mevzuatGetir({ depth: "full", ...girdi }, d.ctx));
const kimligi = (z: Zarf): string => (z.belgeler[0]!.kunye as MevzuatKunye).kimlik;

describe("mevzuat_getir: yürürlükten kaldırılmış mevzuat (F5)", () => {
  test("mülga belgede fıkra kesin sayılmaz: belge maddenin yalnız değişen parçasını taşıyabilir", async () => {
    const z = await mulgaOku(await mulgaDuzeni([M818], { metin: "818 SAYILI SENTETİK KANUN\nMadde 1 – (1) Bir.\n(2) İki.\nMadde 2 – İkinci madde." }), { mevzuat_no: "818", madde: "1", fikra: 3 });
    expect(z.uyari).toEqual(expect.arrayContaining(["mulga_mevzuat", "fikra_duzeyi_desteklenmiyor"]));
    expect(z.uyari).not.toContain("fikra_yok");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("fıkra 3 kesin gösterilemiyor (kaldırılmış mevzuatın belgesi maddenin yalnız değişen parçasını ya da birden çok eski metnini taşıyabilir): madde 1 metninin tamamı döndü");
  });

  test.each([
    ["mevzuat_no", { mevzuat_no: "818" }],
    ["tr://kanun/818", { tr_uri: "tr://kanun/818" }],
  ])("Kanun kaydı yok, aynı yanıtta MULGA kaydı var (%s): kaldırılmış metin damgalı döner, ek arama yapılmaz", async (_ad, girdi) => {
    const d = await mulgaDuzeni([cbKarar("818"), M818]);
    const z = await mulgaOku(d, girdi);
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler).toHaveLength(1);
    expect(z.belgeler[0]).toMatchObject({ metin: MULGA_METNI, rol: "ana", kunye: { kimlik: "bedesten_mevzuat:335335", tur: "MULGA", tr_uri: "tr://mulga/818" } });
    expect([z.uyari, z.agent_action_hint]).toEqual([["mulga_mevzuat"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain(MULGA_NOTU);
    expect(z.sorgu_yorumu.notlar).toContain("Bedesten'de yürürlükte 818 numaralı kanun kaydı yok: yürürlükten kaldırılmış kaydı döndü (tr://mulga/818)");
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toEqual({ mevzuat_no: "818", sayfa: 1, boyut: 20 }); // Kanun isteği süzgeçsizdir
    expect(d.bekci.kaynaga("bedesten", "mevzuat_metni")[0]!.govde).toEqual({ mevzuat_id: "335335" });
  });

  test("tr://mulga/<no> yalnız mülga türü arar ve aynı damgayı taşır; istenen zaten o olduğu için «yürürlükte kaydı yok» denmez", async () => {
    const d = await mulgaDuzeni([M818]);
    const z = await mulgaOku(d, { tr_uri: "tr://mulga/818" });
    expect([z.belgeler[0]!.metin, z.uyari, z.agent_action_hint]).toEqual([MULGA_METNI, ["mulga_mevzuat"], "proceed_with_caveat"]);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toEqual({ mevzuat_no: "818", turler: ["MULGA"], sayfa: 1, boyut: 20 });
    expect(z.sorgu_yorumu.notlar).toContain(MULGA_NOTU);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("yürürlükte 818");
    // Kaynak okuması (tr://{+yol}) aynı zincirden geçer.
    expect((await trKaynaginiOku("tr://mulga/818", d.ctx)).uyari).toEqual(["mulga_mevzuat"]);
  });

  test("yürürlükteki kaydı da olan kanunda (506) yürürlükteki döner, kayıtların sırası önemsizdir; kaldırılmış hükümler tr://mulga/506'dadır", async () => {
    for (const ogeler of [[K506, M506], [M506, K506]]) {
      const d = await mulgaDuzeni(ogeler);
      const z = await mulgaOku(d, { mevzuat_no: "506" });
      expect([kimligi(z), z.uyari, z.agent_action_hint]).toEqual([K506.kimlik, [], "auto_proceed"]);
      expect(z.sorgu_yorumu.notlar).not.toContain(MULGA_NOTU);
      const m = await mulgaOku(d, { tr_uri: "tr://mulga/506" });
      expect([kimligi(m), m.uyari]).toEqual([M506.kimlik, ["mulga_mevzuat"]]);
    }
  });

  test("bütün metin sayfalanır: her sayfa damgalıdır, sayfaların toplamı belgenin tamamıdır", async () => {
    const uzun = `818 SAYILI SENTETİK KANUN\n${Array.from({ length: 80 }, (_, i) => `Madde ${i + 1} – Sentetik madde metni, uzunca bir cümle.`).join("\n")}`;
    const d = await mulgaDuzeni([M818], { metin: uzun });
    let toplam = "";
    let imlec: string | undefined;
    let sayfa = 0;
    do {
      const z = await mulgaOku(d, { mevzuat_no: "818", max_tokens: 300, ...(imlec === undefined ? {} : { devam_imleci: imlec }) });
      expect(z.uyari).toContain("mulga_mevzuat");
      toplam += z.belgeler[0]!.metin;
      imlec = z.belgeler[0]!.devam_imleci ?? undefined;
      sayfa++;
    } while (imlec !== undefined && sayfa < 40);
    expect(sayfa).toBeGreaterThan(2);
    expect(toplam.replace(/\s+/g, "")).toBe(uzun.replace(/\s+/g, ""));
  });

  // 3182, 4389 ve 5680 gerçek kanunlardır, kaynakta hiç kayıtları yok (canlı, 2026-12-22); 99999 diye bir kanun yoktur. Kapı ikisini ayıramaz, bu yüzden «yok» kesin sayılmaz. `kunye_dogrula` da onlara «yok» demez.
  const KAYITSIZ_NOTU = "kaynakta bu numaralı kanunun ne yürürlükteki ne mülga kaydı var; kaynak bazı kaldırılmış kanunları taşımıyor, kanunun hiç olmadığı anlamına gelmez";
  test.each<[string, Sonuc[]]>([
    ["3182", [cbKarar("3182")]], // aynı numaralı Cumhurbaşkanı kararı Kanun sanılmaz
    ["4389", []],
    ["5680", []],
    ["99999", []],
  ])("kaynakta hiç kaydı olmayan kanun (%s): sonuc_yok, ama eslesme_belirsiz ve ihtiyatlı ipucuyla; not bunun kanunun olmadığı anlamına gelmediğini söyler", async (no, ogeler) => {
    for (const girdi of [{ mevzuat_no: no }, { tr_uri: `tr://kanun/${no}/m1` }]) {
      const d = await mulgaDuzeni(ogeler);
      const z = await mulgaOku(d, girdi);
      expect([z.durum, z.toplam, z.uyari, z.agent_action_hint]).toEqual(["sonuc_yok", 0, ["eslesme_belirsiz"], "proceed_with_caveat"]);
      expect(z.sorgu_yorumu.notlar).toContain(KAYITSIZ_NOTU);
      expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("tr://mulga");
      expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
    }
  });

  // Canlıda (28 Aralık 2026): ajan `mevzuat_ara`nın bulduğu tebliğin numarasını `mevzuat_no` ile istedi, «38566 numaralı kanun bulunamadı» yanıtını aldı. Kanun araması süzgeçsizdir: tebliğin kaydı o yanıtın içindedir.
  const YALNIZ_KANUN = (no: string): string =>
    `${no} numarası yalnız kanunlarda (yürürlükteki ve mülga) arandı; aradığınız başka bir mevzuatsa türünün adresiyle isteyin: tebliğse tr://teblig/${no}, yönetmelikse tr://yonetmelik/${no}, KHK ise tr://khk/${no}, Cumhurbaşkanlığı kararnamesiyse tr://cbk/${no}`;

  test("numarayı kanun olmayan bir mevzuat taşıyorsa not onun adresini verir: ek istek yok, belge onun yerine sunulmaz", async () => {
    const teblig = bedestenMevzuat("38566", "38566", "SENTETİK KURUL GENEL TEBLİĞİ (SIRA NO: 19)", { tur: "TEBLIGLER", tertip: "5", tr_uri: null });
    const d = await mulgaDuzeni([teblig, cbKarar("38566")]);
    const z = await mulgaOku(d, { mevzuat_no: "38566" });
    expect([z.durum, z.belgeler, z.uyari]).toEqual(["sonuc_yok", [], ["eslesme_belirsiz"]]);
    const { notlar } = z.sorgu_yorumu;
    expect(notlar).toContain("38566 numarası yalnız kanunlarda (yürürlükteki ve mülga) arandı; kaynakta bu numarayı taşıyan başka mevzuat var, adresiyle isteyin: tr://teblig/38566 (SENTETİK KURUL GENEL TEBLİĞİ (SIRA NO: 19))");
    expect(notlar).toContain(`38566 numaralı, tr:// adresi olmayan mevzuat da var, mevzuat_getir ile açılamaz; metni resmî bağlantısında: SENTETİK CUMHURBAŞKANI KARARI (${cbKarar("38566").resmi_link})`);
    expect(notlar).not.toContain(YALNIZ_KANUN("38566"));
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
  });

  test("aynı adresi taşıyan iki yönetmeliğin ikisi de adıyla yazılır; aynı ad yinelenmez", async () => {
    const yonetmelik = (kimlik: string, ad: string, tur: string) => bedestenMevzuat(kimlik, "24038", ad, { tur, tertip: "5", tr_uri: null });
    for (const [adlar, yazilan] of [
      [["SENTETİK A YÖNETMELİĞİ", "SENTETİK B YÖNETMELİĞİ"], "SENTETİK A YÖNETMELİĞİ; SENTETİK B YÖNETMELİĞİ"],
      [["SENTETİK A YÖNETMELİĞİ", "SENTETİK A YÖNETMELİĞİ"], "SENTETİK A YÖNETMELİĞİ"],
    ] as const) {
      const d = await mulgaDuzeni([yonetmelik("1", adlar[0], "KKY"), yonetmelik("2", adlar[1], "UY")]);
      const { notlar } = (await mulgaOku(d, { mevzuat_no: "24038" })).sorgu_yorumu;
      expect(notlar).toContain(`24038 numarası yalnız kanunlarda (yürürlükteki ve mülga) arandı; kaynakta bu numarayı taşıyan başka mevzuat var, adresiyle isteyin: tr://yonetmelik/24038 (${yazilan})`);
    }
  });

  test("numarayı taşıyan hiçbir kayıt yoksa yanıt aramanın kapsamını ve öbür türlerin adres biçimini söyler; kapının tablosundaki kanunda söylemez", async () => {
    for (const girdi of [{ mevzuat_no: "99999" }, { tr_uri: "tr://kanun/99999" }]) {
      const d = await mulgaDuzeni([]);
      const z = await mulgaOku(d, girdi);
      expect(z.sorgu_yorumu.notlar).toContain(YALNIZ_KANUN("99999"));
      expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
    }
    for (const tur of ["teblig", "yonetmelik", "khk", "cbk"]) expect(hedefCoz({ tr_uri: `tr://${tur}/99999` } as never)).toMatchObject({ tur, no: "99999" });
    expect((await mulgaOku(await mulgaDuzeni([]), { mevzuat_no: "4857" })).sorgu_yorumu.notlar.join("\n")).not.toContain("tr://teblig");
    expect((await mulgaOku(await mulgaDuzeni([]), { tr_uri: "tr://teblig/99999" })).sorgu_yorumu.notlar.join("\n")).not.toContain("yalnız kanunlarda");
  });

  test("kapının tablosundaki kanun boş gelirse «kaynak taşımıyor» denmez: kanun var, kaynak döndürmedi", async () => {
    const z = await mulgaOku(await mulgaDuzeni([]), { mevzuat_no: "4857" });
    expect([z.durum, z.uyari]).toEqual(["sonuc_yok", ["eslesme_belirsiz"]]);
    expect(z.sorgu_yorumu.notlar).toContain("4857 sayılı İş Kanunu var, kaynak bu aramada döndürmedi: biraz sonra yeniden deneyin");
    expect(z.sorgu_yorumu.notlar).not.toContain(KAYITSIZ_NOTU);
  });

  test.each(["tr://khk/818", "tr://cbk/9034", "tr://yonetmelik/818", "tr://teblig/818", "tr://mulga/99999"])("kanun dışındaki türün «bulunamadı» yanıtı değişmez (%s): uyarı da kayıtsız kanun notu da düşmez", async (tr_uri) => {
    const z = await mulgaOku(await mulgaDuzeni([]), { tr_uri });
    expect([z.durum, z.toplam, z.uyari, z.agent_action_hint]).toEqual(["sonuc_yok", 0, [], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).not.toContain(KAYITSIZ_NOTU);
  });

  test("kaynak bütün yanıtını vermediyse kayıtsız kanun notu düşmez: yokluk hiç söylenmez", async () => {
    const kesik = await mulgaOku(await mulgaDuzeni([cbKarar("4389")], { toplam: 40 }), { mevzuat_no: "4389" });
    expect([kesik.durum, kesik.sorgu_yorumu.notlar.includes(KAYITSIZ_NOTU)]).toEqual(["kaynak_erisilemedi", false]);
  });

  // Mülga KHK ya da CBK, Kanun isteğinin cevabı değildir; kaynağın `MULGA` koduyla taşıdığı 34 sayılı CBK da.
  test.each<[string, MevzuatKunye[], string]>([
    ["551", [M551], "551 sayılı mülga KHK var: tr://mulga/551"],
    ["34", [C34, M34], "34 sayılı mülga CBK var: tr://mulga/34"],
  ])("Kanun isteğinde aynı numaralı başka türün mülga kaydı (%s) dönmez: sonuc_yok, not adresini verir", async (no, ogeler, not) => {
    const d = await mulgaDuzeni(ogeler);
    const z = await mulgaOku(d, { mevzuat_no: no });
    expect([z.durum, z.uyari, z.belgeler]).toEqual(["sonuc_yok", ["eslesme_belirsiz"], []]);
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([KAYITSIZ_NOTU, not]));
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
  });

  test.each<[string, MevzuatKunye, string[], string]>([
    ["tr://khk/551", M551, ["KHK", "MULGA"], "551 numaralı kanun hükmünde kararname"],
    ["tr://cbk/9034", M9034, ["CB_KARARNAME", "MULGA"], "9034 numaralı Cumhurbaşkanlığı kararnamesi"],
  ])("%s: yürürlükte kaydı yoksa kendi türünün mülga kaydı döner; ikisi tek aramada istenir", async (uri, kunye, turler, ad) => {
    const d = await mulgaDuzeni([kunye]);
    const z = await mulgaOku(d, { tr_uri: uri });
    expect([kimligi(z), z.uyari]).toEqual([kunye.kimlik, ["mulga_mevzuat"]]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain(`yürürlükte ${ad} kaydı yok`);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara").map((c) => (c.govde as { turler: string[] }).turler)).toEqual([turler]);
  });

  test("tr://cbk/34: kaynakta hem yürürlükteki hem mülga kaydı var; sırası ne olursa olsun yürürlükteki döner, damga taşımaz", async () => {
    for (const ogeler of [[C34, M34], [M34, C34]]) {
      const z = await mulgaOku(await mulgaDuzeni(ogeler), { tr_uri: "tr://cbk/34" });
      expect([kimligi(z), z.uyari, z.agent_action_hint]).toEqual([C34.kimlik, [], "auto_proceed"]);
      const m = await mulgaOku(await mulgaDuzeni([M34]), { tr_uri: "tr://mulga/34" });
      expect([kimligi(m), m.uyari]).toEqual([M34.kimlik, ["mulga_mevzuat"]]);
    }
  });

  test("KHK isteğinde mülga KANUN cevap değildir (tr://khk/818): sonuc_yok, not adresini verir; yönetmelik isteğine mülga tür karışmaz", async () => {
    const z = await mulgaOku(await mulgaDuzeni([M818]), { tr_uri: "tr://khk/818" });
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sorgu_yorumu.notlar).toContain("818 sayılı mülga kanun var: tr://mulga/818");
    const d = await mulgaDuzeni([]);
    await mulgaOku(d, { tr_uri: "tr://yonetmelik/818" });
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[0]!.govde).toMatchObject({ turler: ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"] });
  });

  // Yürürlükteki kayıt bu yanıtta görünmüyor olabilir: kaldırılmış metin onun yerine sunulmaz, adresi söylenir.
  test.each<[string, Record<string, unknown>, Sonuc[], number, ((d: Duzen) => void) | null]>([
    ["sayfa kesik", { mevzuat_no: "818" }, [M818], 40, null],
    ["kanarya bozuk", { mevzuat_no: "818" }, [M818], 1, (d) => bozdur(d, "bedesten", "bedesten")],
    ["türü okunamayan kayıt var", { tr_uri: "tr://khk/818" }, [olculenKunye("KHK", { tur: "", mevzuat_no: "818" }), M818], 2, null],
  ])("yürürlükteki kaydın olmadığı söylenemiyorsa (%s) mülga metin dönmez: kaynak_erisilemedi(indeks_yok) + adres notu", async (_ad, girdi, ogeler, toplam, kur) => {
    const d = await mulgaDuzeni(ogeler, { toplam });
    kur?.(d);
    const z = await mulgaOku(d, girdi);
    expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "indeks_yok", []]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.sorgu_yorumu.notlar).toContain("818 sayılı mülga kanun var: tr://mulga/818");
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
  });

  // Yakın engel: dolu yanıt da eksik olabilir (`kunye_dogrula` ile aynı kural). Yalnız yokluğa ve kaldırılmış olmaya dayanan söz değişir.
  const ENGEL_NOTU = "Bedesten az önce engelledi, yanıtı eksik olabilir: bu sayfada kanun bulunmaması yokluğun kanıtı sayılmadı; iki dakika sonra yeniden deneyin";
  test.each<[string, Sonuc[], string[]]>([
    ["yalnız mülga kaydı", [M506], [ENGEL_NOTU, "506 sayılı mülga kanun var: tr://mulga/506"]],
    ["yalnız aynı numaralı yönetmelik", [bedestenMevzuat("Y1", "506", "SENTETİK YÖNETMELİK", { tur: "KKY", tr_uri: null })], [ENGEL_NOTU]],
    ["boş liste", [], []],
  ])("kaynak az önce engellediyse kanunun olmadığı ya da kaldırıldığı söylenmez (%s): kaynak_erisilemedi(hiz_siniri)", async (_ad, ogeler, notlar) => {
    const d = await mulgaDuzeni(ogeler);
    engelle(d, "bedesten");
    const z = await mulgaOku(d, { mevzuat_no: "506" });
    expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "hiz_siniri", []]);
    expect(z.uyari).toEqual(ogeler.length === 0 ? [] : ["eslesme_belirsiz"]);
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(notlar));
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
  });

  test.each<[string, Sonuc[], Record<string, unknown>, MevzuatKunye]>([
    ["yürürlükteki kanun", [M506, K506], { mevzuat_no: "506" }, K506],
    ["yürürlükteki kanunun maddesi", [M506, K506], { mevzuat_no: "506", madde: "2" }, K506],
    ["tr://mulga ile istenen metin", [M506], { tr_uri: "tr://mulga/506" }, M506],
  ])("yakın engelde listede duran kayıt yine verilir (%s): yanıt engelsizdekiyle aynıdır", async (_ad, ogeler, girdi, beklenen) => {
    const d = await mulgaDuzeni(ogeler);
    engelle(d, "bedesten");
    const z = await mulgaOku(d, girdi);
    expect([z.durum, kimligi(z)]).toEqual(["sonuc_var", beklenen.kimlik]);
    expect(z).toEqual(await mulgaOku(await mulgaDuzeni(ogeler), girdi));
  });

  test("liste yakın engelde geldiyse madde için de «yok» denmez (ağaç engel penceresi kapandıktan sonra gelse de): numarayı taşıyan başka kayıt görülmemiş olabilir", async () => {
    const sor = async (engeldenSonra: number): Promise<Zarf> => {
      const d = await mulgaDuzeni([K506]);
      const metin = belgeYaniti(await belgeUret(MULGA_METNI));
      d.bekci.kovaDurumlari["bedesten"] = { devre: "kapali", son_engel_zamani: istanbulZamani(d.saat.now - engeldenSonra), son_kanarya: {} };
      d.bekci.yanit("bedesten", "mevzuat_metni", () => ((d.saat.now += 5_000), metin));
      d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("a1", "1", "Madde 1"), maddeDugumu("a2", "2", "Madde 2")]));
      return mulgaOku(d, { mevzuat_no: "506", madde: "99" });
    };
    expect((await sor(121_000)).durum).toBe("sonuc_yok");
    const z = await sor(118_000);
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
    expect(z.sorgu_yorumu.notlar).toContain("Bedesten arama yanıtı eksik (kaynak az önce engelledi): numarayı taşıyan başka kayıt olabilir, madde 99 onun olabilir");
  });

  test("liste ve metin engelden önce gelmiş olsa da yakın engelde gelen ağaç yokluğa kanıt sayılmaz", async () => {
    const sor = async (engel: boolean): Promise<Zarf> => {
      const d = await mulgaDuzeni([K506]);
      const metin = belgeYaniti(await belgeUret(MULGA_METNI));
      d.bekci.yanit("bedesten", "mevzuat_metni", () => (engel && engelle(d, "bedesten"), metin));
      d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("a1", "1", "Madde 1"), maddeDugumu("a2", "2", "Madde 2")]));
      return mulgaOku(d, { mevzuat_no: "506", madde: "99" });
    };
    expect((await sor(false)).durum).toBe("sonuc_yok");
    const z = await sor(true);
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
  });

  test("tr://mulga/<olmayan numara>: sağlıklı ve tam yanıtta sonuc_yok; kesik sayfada yokluk söylenmez", async () => {
    const yok = await mulgaOku(await mulgaDuzeni([]), { tr_uri: "tr://mulga/99999" });
    expect([yok.durum, yok.uyari]).toEqual(["sonuc_yok", []]);
    expect(yok.sorgu_yorumu.notlar.join("\n")).toContain("99999 numaralı mülga mevzuat bulunamadı (MULGA türlerinde arandı)");
    const kesik = await mulgaOku(await mulgaDuzeni([M818], { toplam: 40 }), { tr_uri: "tr://mulga/99999" });
    expect([kesik.durum, kesik.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
  });

  test("mevzuat_ara mülga künyeyi kendi adresiyle verir; aynı numaralı yürürlükteki kanunla birleşmez", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([K506, M506]));
    const z = zarfOku(await mevzuatAra({ mevzuat_no: "506" }, d.ctx));
    expect(z.sonuclar.map((o) => [(o as MevzuatKunye).kimlik, (o as MevzuatKunye).tr_uri])).toEqual([[K506.kimlik, "tr://kanun/506"], [M506.kimlik, "tr://mulga/506"]]);
    await mevzuatAra({ ifade: "borçlar", tur: "Mülga" }, d.ctx);
    expect(d.bekci.kaynaga("bedesten", "mevzuat_ara")[1]!.govde).toMatchObject({ turler: ["MULGA"] });
  });

  test("araç ve alan açıklamaları mülga adresini ve damgasını söyler, 2.048 karakteri aşmaz", () => {
    const { description: getir, sema } = MEVZUAT_GETIR_TANIMI;
    expect(getir).toMatch(/Yürürlükten kaldırılmış mevzuat: tr:\/\/mulga\/<no>\[\/m<madde>\].*en yenisi önce.*uyari=mulga_mevzuat taşır: geçiş hükümleri bazı maddelerini uygulatabilir/);
    expect(getir).not.toContain("dayanak");
    expect(getir).toMatch(/Kanun dışı türler önceden okunduysa arşivdedir; mülgada denenmez/);
    expect(MEVZUAT_ARA_TANIMI.description).toMatch(/tr:\/\/mulga\/<no>.*tur=Mülga/);
    for (const { description } of [MEVZUAT_GETIR_TANIMI, MEVZUAT_ARA_TANIMI]) expect([...description].length).toBeLessThanOrEqual(2048);
    expect(sema.shape.tr_uri.description).toMatch(/tr:\/\/mulga\/<mevzuat_no>\[\/m<madde>\], örn\. tr:\/\/mulga\/818\/m125/);
    expect(sema.shape.mevzuat_no.description).toContain("yürürlükten kaldırılmış");
  });

  test("mülga belgenin metni alınamazsa kaynak_erisilemedi; damga ve adres yine söylenir", async () => {
    const d = await mulgaDuzeni([M818], { metin: null });
    d.bekci.yanit("mevzuat_gov", "metin", hata("baglanti_kesildi"));
    const z = await mulgaOku(d, { mevzuat_no: "818" });
    expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "baglanti_kesildi", []]);
    expect(z.uyari).toContain("mulga_mevzuat");
    expect(d.bekci.kaynaga("mevzuat_gov", "ara")).toEqual([]); // başlık araması yürürlükteki kanunlar içindir
    expect(d.bekci.kaynaga("mevzuat_gov", "metin")[0]!.govde).toEqual({ tur: 5, no: "818", tertip: "3" });
  });
});

const ESKI_818 = "(22/4/1926 tarih ve 818 sayılı Kanunun hükmüdür.)";
const ESKI_6763 = "(29/6/1956 tarih ve 6763 sayılı Kanunun hükmüdür.)";
const BOLUM_1956 = "1 – 29/6/1956 tarih ve 6763 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri";
const BOLUM_1988 = "2 – 4/5/1988 tarih ve 3444 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri";
const BOLUM_2011 = "5-11/1/2011 tarihli ve 6098 sayılı Kanun ile yürürlükten kaldırılan Sentetik Borçlar Kanununun tam metni";
const sonHali = (ilk: number, son: number): string[] => Array.from({ length: son - ilk + 1 }, (_, i) => `Madde ${ilk + i} – ${ilk + i}. maddenin son metni.`);
/** 818'in belgesi gibi: eski metinleri taşıyan iki bölüm, sonda tam metin; 71 ve 171'in numarası kaynakta bozuk. Metinler sentetiktir. */
const SURUMLU_MULGA = [
  "SENTETİK BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ",
  `${BOLUM_1956}: (Madde numaraları: 13, 126, 171)`,
  ...[`Madde 13 – ${ESKI_818}`, "13'ün 1926 metni.", `Madde 126 bent (3) – ${ESKI_818}`, "3 – 126'nın eski üçüncü bendi.", `Madde 171 – ${ESKI_818}`, "171'in 1926 metni."],
  `${BOLUM_1988} (Madde numaraları: 13)`,
  ...[`Madde 13 – ${ESKI_6763}`, "13'ün 1956 metni.", `Madde 13/A – ${ESKI_6763}`, "13/A'nın metni."],
  BOLUM_2011,
  ...sonHali(1, 70),
  "Madde – Kaynakta numarası düşmüş 71. maddenin metni.",
  ...sonHali(72, 124),
  "Madde 125 – Her dava on senelik müruru zamana tabidir.",
  "2 – Beş senelik müruru zaman",
  ...sonHali(126, 170),
  "Madde 1 – (Değişik: 29/6/1956 - 6763/41 md.)",
  "171. maddenin son metni.",
  ...sonHali(172, 180),
].join("\n");
const notu = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

describe("mevzuat_getir: mülga belgede tek madde (F5)", () => {
  test.each<[string, Record<string, unknown>]>([
    ["mevzuat_no", { mevzuat_no: "818", madde: "125" }],
    ["tr://mulga/818/m125", { tr_uri: "tr://mulga/818/m125" }],
    ["tr://kanun/818/m125", { tr_uri: "tr://kanun/818/m125" }],
  ])("tek metni olan madde sade döner (%s); madde ağacı sorulmaz: düğümü komşusunun numarasını taşıyabilir, 1086'da hiç yoktur", async (_ad, girdi) => {
    const d = await mulgaDuzeni([M818], { metin: SURUMLU_MULGA });
    const z = await mulgaOku(d, girdi);
    const metin = "Madde 125 – Her dava on senelik müruru zamana tabidir.\n2 – Beş senelik müruru zaman";
    expect(z.belgeler.map((b) => b.metin)).toEqual([metin]);
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: M818.kimlik, tr_uri: "tr://mulga/818" });
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", ["mulga_mevzuat"], "proceed_with_caveat"]);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([MULGA_NOTU, "madde_tr_uri: tr://mulga/818/m125"]));
    expect(notu(z)).toContain(`tek metin var: «${BOLUM_2011}»`);
    expect(notu(z)).toContain("ardından gelen maddenin kenar başlığı olabilir: «2 – Beş senelik müruru zaman»");
    expect(notu(z)).not.toContain("maddenin bütünü değil");
    expect(notu(z)).not.toContain("son değişiklik"); // yürürlükte olmayan metnin güncelliği sorulmaz
  });

  test("mülga belgenin metni alınamazsa da madde listesine sorulmaz", async () => {
    const d = await mulgaDuzeni([M818], { metin: SURUMLU_MULGA });
    d.bekci.yanit("bedesten", "mevzuat_metni", hata("http_503")).yanit("mevzuat_gov", "metin", hata("http_503"));
    const z = await mulgaOku(d, { tr_uri: "tr://mulga/818/m125" });
    expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "http_503", []]);
    expect(d.bekci.kaynaga("bedesten").map((i) => i.islem)).toEqual(["mevzuat_ara", "mevzuat_metni"]);
  });

  test("birden çok metin: en yenisi önce, her birinin önünde bölümünün başlığı, içinde kaynağın kendi parantezi; not sayıyı söyler (818 m.126, 765 m.448)", async () => {
    const d = await mulgaDuzeni([M818], { metin: SURUMLU_MULGA });
    const iki = await mulgaOku(d, { mevzuat_no: "818", madde: "126" });
    expect(iki.belgeler[0]!.metin).toBe([BOLUM_2011, sonHali(126, 126)[0], "", BOLUM_1956, `Madde 126 bent (3) – ${ESKI_818}`, "3 – 126'nın eski üçüncü bendi."].join("\n"));
    expect(notu(iki)).toMatch(/madde 126 için 2 ayrı metin var: en yenisi önce.*1 tanesi maddenin bütünü değil/);
    expect(notu(iki)).not.toContain("kenar başlığı olabilir");
    expect([iki.durum, iki.uyari, iki.agent_action_hint, iki.belgeler.length]).toEqual(["sonuc_var", ["mulga_mevzuat"], "proceed_with_caveat", 1]);

    const uc = await mulgaOku(d, { tr_uri: "tr://mulga/818/m13" });
    expect(uc.belgeler[0]!.metin).toBe([BOLUM_2011, sonHali(13, 13)[0], "", BOLUM_1988, `Madde 13 – ${ESKI_6763}`, "13'ün 1956 metni.", "", BOLUM_1956, `Madde 13 – ${ESKI_818}`, "13'ün 1926 metni."].join("\n"));
    expect(notu(uc)).toContain("madde 13 için 3 ayrı metin var");
    expect(notu(uc)).not.toContain("maddenin bütünü değil");
  });

  test("bulunan tek metin yalnız bir fıkranınsa bütün madde sanılmasın diye söylenir (2709 m.127, 657 m.202)", async () => {
    const metin = [`${BOLUM_1988} (Madde numaraları: 127)`, `Madde 127- üçüncü fıkra – ${ESKI_6763}`, "Eski üçüncü fıkra."].join("\n");
    const z = await mulgaOku(await mulgaDuzeni([M818], { metin }), { mevzuat_no: "818", madde: "127" });
    expect(z.belgeler[0]!.metin).toBe(`Madde 127- üçüncü fıkra – ${ESKI_6763}\nEski üçüncü fıkra.`);
    expect(notu(z)).toMatch(/madde 127 için tek metin var.*maddenin bütünü değil/);
  });

  test("harfli madde kendi metniyle gelir, düz maddeye karışmaz (1475 m.13 ve 13/A)", async () => {
    const d = await mulgaDuzeni([M818], { metin: SURUMLU_MULGA });
    for (const girdi of [{ mevzuat_no: "818", madde: "13/A" }, { tr_uri: "tr://mulga/818/m13-a" }]) {
      const z = await mulgaOku(d, girdi);
      expect(z.belgeler[0]!.metin).toBe(`Madde 13/A – ${ESKI_6763}\n13/A'nın metni.`);
      expect(notu(z)).toContain(`tek metin var: «${BOLUM_1988}»`);
      expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://mulga/818/m13-a");
    }
  });

  test("bulunamayan madde yok sayılmaz: numarası bozuk (818 m.71), harfli ya da son maddeden büyük olsa da kaynak_erisilemedi(indeks_yok) + eslesme_belirsiz", async () => {
    const d = await mulgaDuzeni([M818], { metin: SURUMLU_MULGA });
    for (const madde of ["71", "125/A", "181", "99999"]) {
      const z = await mulgaOku(d, { mevzuat_no: "818", madde });
      expect([z.durum, z.sebep, z.uyari, z.agent_action_hint, z.belgeler], madde).toEqual(["kaynak_erisilemedi", "indeks_yok", ["mulga_mevzuat", "eslesme_belirsiz"], "proceed_with_caveat", []]);
      expect(notu(z), madde).toContain("maddenin olmadığı söylenemez");
      expect(notu(z).includes("«Madde – Kaynakta numarası düşmüş 71. maddenin metni.»"), madde).toBe(madde === "71");
    }
  });

  test("son hâlinin numarası kaynakta bozuk madde (765 m.171): eski metni verilir, son hâlinin eksik olabileceği söylenir", async () => {
    const z = await mulgaOku(await mulgaDuzeni([M818], { metin: SURUMLU_MULGA }), { mevzuat_no: "818", madde: "171" });
    expect(z.belgeler[0]!.metin).toBe(`Madde 171 – ${ESKI_818}\n171'in 1926 metni.`);
    expect(z.uyari).toEqual(["mulga_mevzuat", "eslesme_belirsiz"]);
    expect(notu(z)).toMatch(/numarası kaynakta bozuk bir başlık duruyor \(«Madde 1 – \(Değişik: 29\/6\/1956 - 6763\/41 md\.\)»\): son hâli onun altında olabilir/);
  });

  test("aynı numarayı taşıyan şüpheli başlık verilmez, söylenir; yalnız o varsa eslesme_belirsiz ile verilir (765: 5435 sayılı Kanunun maddeleri)", async () => {
    const d = await mulgaDuzeni([M818], { metin: SURUMLU_MULGA });
    const bir = await mulgaOku(d, { mevzuat_no: "818", madde: "1" });
    expect([bir.belgeler[0]!.metin, bir.uyari]).toEqual([sonHali(1, 1)[0], ["mulga_mevzuat"]]);
    expect(notu(bir)).toMatch(/1 başlık daha madde 1 diyor.*«Madde 1 – \(Değişik: 29\/6\/1956 - 6763\/41 md\.\)»/);

    const mustakil = [`${BOLUM_1956}: (Madde numaraları: 1)`, `Madde 1 – ${ESKI_818}`, "Bir.", "10/6/1949 TARİHLİ VE 5435 SAYILI KANUNUN MÜSTAKİL HÜKÜMLERİ:", "Madde 2 – (21/1/1983 tarihli ve 2790 sayılı Kanunun hükmüdür.)", "Başka kanunun ikinci maddesi."].join("\n");
    const iki = await mulgaOku(await mulgaDuzeni([M818], { metin: mustakil }), { mevzuat_no: "818", madde: "2" });
    expect([iki.durum, iki.uyari]).toEqual(["sonuc_var", ["mulga_mevzuat", "eslesme_belirsiz"]]);
    expect(notu(iki)).toContain("istenen madde olmayabilir");

    const dort = [...sonHali(1, 5), ...Array.from({ length: 4 }, (_, i) => `Madde 2 – ${i}. alıntı.\nMadde ${6 + i} – x.`)].join("\n");
    const kisa = await mulgaOku(await mulgaDuzeni([M818], { metin: dort }), { mevzuat_no: "818", madde: "2" });
    expect(notu(kisa)).toMatch(/4 başlık daha madde 2 diyor.*: «Madde 2 – 0\. alıntı\.»; «Madde 2 – 1\. alıntı\.»; «Madde 2 – 2\. alıntı\.» ve 1 satır daha/);
  });

  // Tur 3, Z4: kaynak, kanuna işlenemeyen KHK'lerin eski maddelerini de aynı belgeye koyar. Metin atılmaz, kimin olabileceği söylenir.
  test("başka bir düzenlemenin maddesi olabilecek metin yine verilir, hangisi olduğu söylenir; kanunun kendi numarası başka düzenleme değildir (657 m.6)", async () => {
    const KHK_1988 = "51– 26/6/1988 tarih ve 333 sayılı KHK ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri";
    const metin = [
      `${BOLUM_1956}: (Madde numaraları: 818 sayılı Kanunun 6 ncı maddesi)`,
      `Madde 6 – ${ESKI_818}`,
      "818'in altıncı maddesi.",
      `${KHK_1988}. (Madde numaraları: 818 sayılı Kanuna işlenemeyen 18/5/1987 tarih ve 281 sayılı KHK hükümleri.)`,
      "Madde 6 fıkra iki – (18/5/1987 tarihli ve 281 sayılı KHK'nin hükmüdür.)",
      "281'in altıncı maddesi.",
    ].join("\n");
    const z = await mulgaOku(await mulgaDuzeni([M818], { metin }), { mevzuat_no: "818", madde: "6" });
    expect(z.belgeler[0]!.metin.split("\n").filter((s) => s.endsWith("altıncı maddesi."))).toEqual(["281'in altıncı maddesi.", "818'in altıncı maddesi."]);
    expect([z.uyari, z.agent_action_hint]).toEqual([["mulga_mevzuat", "eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toContain("1 metin bu mevzuatın değil, ona işlenemeyen başka bir düzenlemenin aynı numaralı maddesi olabilir: «51– 26/6/1988 tarih ve 333 sayılı KHK»");
  });

  test("kaynağın tarihleri çelişiyorsa sıranın yanlış olabileceği yalnız notla söylenir (657 m.178)", async () => {
    const BOLUM_1998 = "79–3/4/1988 tarih ve 4359 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri"; // 4359 sayılı Kanun 1998 tarihlidir
    const satirlari = [`${BOLUM_1988} (Madde numaraları: 178)`, `Madde 178 – ${ESKI_6763}`, "Eski.", `${BOLUM_1998}. (Madde numaraları: 178)`, "Madde 178–(B) bendi–(18/5/1994 tarih ve 527 sayılı KHK nin hükmüdür.)", "Yeni."];
    const celiski = async (metin: string) => {
      const z = await mulgaOku(await mulgaDuzeni([M818], { metin }), { mevzuat_no: "818", madde: "178" });
      expect(z.uyari).toEqual(["mulga_mevzuat"]);
      return z.sorgu_yorumu.notlar.filter((n: string) => n.includes("çelişiyor"));
    };
    const yeni = "metnin parantezindeki tarih, onu kaldıran düzenlemeninkinden yeni («79–3/4/1988 tarih ve 4359 sayılı Kanun»)";
    expect(await celiski(satirlari.join("\n"))).toEqual([`kaynağın tarihleri çelişiyor, metinlerin sırası yanlış olabilir: ${yeni}`]);
    expect(await celiski(satirlari.slice(3).join("\n"))).toEqual([`kaynağın tarihleri çelişiyor: ${yeni}`]); // tek metnin sırası yoktur
    expect(await celiski(satirlari.slice(0, 3).join("\n"))).toEqual([]);
  });

  test("kaynağın saydığı ama başlığı bulunamayan metin eksik olarak söylenir; hiç metni bulunmayan maddede de (657 m.108)", async () => {
    const metin = [
      `${BOLUM_1988}.(Madde Numaraları: 107, 108, 152)`,
      "108 inci maddesinin (C) fıkrasının birinci cümlesi – (13/2/2011 tarihli ve 6111 sayılı Kanunun hükmüdür.) Son cümle.",
      `Madde 152 – ${ESKI_6763}`,
      "Yüz elli iki.",
      `${BOLUM_1956}: (Madde numaraları: 108)`,
      `Madde 108 – ${ESKI_818}`,
      "Yüz sekiz.",
    ].join("\n");
    const d = await mulgaDuzeni([M818], { metin });
    const eksik = `kaynak bu maddeyi şu bölümde sayıyor ama başlığı orada bulunamadı, bir eski metni eksik olabilir: «${BOLUM_1988.split(" ile ")[0]}»`;
    const sekiz = await mulgaOku(d, { mevzuat_no: "818", madde: "108" });
    expect([sekiz.belgeler[0]!.metin, sekiz.uyari]).toEqual([`Madde 108 – ${ESKI_818}\nYüz sekiz.`, ["mulga_mevzuat", "eslesme_belirsiz"]]);
    expect(sekiz.sorgu_yorumu.notlar).toContain(eksik);
    const yedi = await mulgaOku(d, { mevzuat_no: "818", madde: "107" });
    expect([yedi.durum, yedi.sebep, yedi.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["mulga_mevzuat", "eslesme_belirsiz"]]);
    expect(yedi.sorgu_yorumu.notlar).toContain(eksik);
    const elliiki = await mulgaOku(d, { mevzuat_no: "818", madde: "152" });
    expect([elliiki.uyari, notu(elliiki).includes("sayıyor")]).toEqual([["mulga_mevzuat"], false]);
  });

  test("ortak başlık, I/İ yazımı ve yürütme maddesinden sonra ayrılan bölüm yürürlükteki kanundaki gibi söylenir", async () => {
    const metin = [...sonHali(1, 5), "Madde 6 – 9 – (Mülga: 20/5/1982 - 2675/46 md.)", ...sonHali(10, 11), "Madde 11/İ – İ harfli madde.", "Madde 12 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "(1) SAYILI CETVEL", "Kadro unvanı"].join("\n");
    const d = await mulgaDuzeni([M818], { metin });
    const oku = async (madde: string) => mulgaOku(d, { mevzuat_no: "818", madde });
    expect(notu(await oku("8"))).toContain("ortak başlık (madde 6–9): metin bu maddelerin hepsi için aynıdır");
    const i = await oku("11/I");
    expect(notu(i)).toContain("madde 11/I mevzuatta 11/İ olarak yazılı");
    expect(i.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://mulga/818/m11-i"); // adres yine bu maddeyi açar
    const oniki = await oku("12");
    expect(oniki.belgeler[0]!.metin).toBe("Madde 12 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.");
    expect(notu(oniki)).toContain("30 karakterlik bölüm");
  });

  test("adres harfi katlayıp başka maddeyi açacaksa yazılmaz (53/Ç → m53-c)", async () => {
    const d = await mulgaDuzeni([M818], { metin: ["Madde 53 – Elli üç.", "Madde 53/C – C harfli.", "Madde 53/Ç – Ç harfli."].join("\n") });
    const z = await mulgaOku(d, { mevzuat_no: "818", madde: "53/Ç" });
    expect(z.belgeler[0]!.metin).toBe("Madde 53/Ç – Ç harfli.");
    expect(notu(z)).toContain("madde 53/Ç için tr:// adresi yazılmadı");
    expect(notu(z)).not.toContain("madde_tr_uri");
  });

  test("sayfalanan maddede imleç aynı metne bağlıdır: sayfaların toplamı bütün metinlerdir, başka maddenin imleci uymaz", async () => {
    const uzun = [`${BOLUM_1956}: (Madde numaraları: 5, 6)`, ...[5, 6].flatMap((n) => [`Madde ${n} – ${ESKI_818}`, `${n}. maddenin eski metni, uzunca bir cümle. `.repeat(40).trim()]), BOLUM_2011, ...sonHali(1, 10)].join("\n");
    const d = await mulgaDuzeni([M818], { metin: uzun });
    const ilk = await mulgaOku(d, { mevzuat_no: "818", madde: "5", max_tokens: 300 });
    let toplam = ilk.belgeler[0]!.metin;
    let imlec = ilk.belgeler[0]!.devam_imleci;
    expect(imlec).not.toBeNull();
    for (let i = 0; imlec !== null && imlec !== undefined && i < 20; i++) {
      const z = await mulgaOku(d, { mevzuat_no: "818", madde: "5", max_tokens: 300, devam_imleci: imlec });
      expect(z.uyari).toContain("mulga_mevzuat");
      toplam += z.belgeler[0]!.metin;
      imlec = z.belgeler[0]!.devam_imleci;
    }
    const tamami = (await mulgaOku(d, { mevzuat_no: "818", madde: "5" })).belgeler[0]!;
    expect(tamami.metin.startsWith(`${BOLUM_2011}\n${sonHali(5, 5)[0]}\n\n${BOLUM_1956}\nMadde 5 – ${ESKI_818}`)).toBe(true);
    expect(imlecShasi(ilk.belgeler[0]!.devam_imleci!)).toBe(await sha256Hex(tamami.metin));
    expect(toplam.replace(/\s+/g, "")).toBe(tamami.metin.replace(/\s+/g, ""));
    const baska = await mevzuatGetir({ mevzuat_no: "818", madde: "6", depth: "full", max_tokens: 300, devam_imleci: ilk.belgeler[0]!.devam_imleci! }, d.ctx);
    expect(baska.isError).toBe(true);
  });

  test("Bedesten metni alınamazsa aynı ayırma mevzuat.gov.tr metninde yapılır", async () => {
    const d = await mulgaDuzeni([M818], { metin: null });
    d.bekci.yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(SURUMLU_MULGA)));
    const z = await mulgaOku(d, { mevzuat_no: "818", madde: "126" });
    expect(z.belgeler[0]!.metin.startsWith(BOLUM_2011)).toBe(true);
    expect(z.uyari).toEqual(["mulga_mevzuat", "bedesten_metin_servisi_yok"]);
    expect(notu(z)).toContain("madde 126 için 2 ayrı metin var");
  });

  test("madde başlığı tanınmayan metin ve ayıklayıcı sınırı: kaynak_erisilemedi(ayristirma), yokluk söylenmez", async () => {
    const bos = await mulgaOku(await mulgaDuzeni([M818], { metin: "Taranmış sayfa." }), { mevzuat_no: "818", madde: "5" });
    expect([bos.durum, bos.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
    expect(notu(bos)).toContain("hiç madde başlığı tanınmadı");
    const cok = await mulgaOku(await mulgaDuzeni([M818], { metin: "Madde 1 –\n".repeat(MADDE_AZAMI_BASLIK + 1) }), { mevzuat_no: "818", madde: "5" });
    expect([cok.durum, cok.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
    expect(notu(cok)).toContain("madde başlığı sayısı ayıklayıcının sınırını aştı");
  });

  test("KHK de aynı yoldan (tr://khk/551/m2)", async () => {
    const d = await mulgaDuzeni([M551], { metin: ["*** Bu KHK 22/12/2016 tarihli ve 6769 sayılı Kanunun 191 inci maddesiyle yürürlükten kaldırılmıştır.", ...sonHali(1, 3)].join("\n") });
    const z = await mulgaOku(d, { tr_uri: "tr://khk/551/m2" });
    expect(z.belgeler[0]!.metin).toBe(sonHali(2, 2)[0]);
    expect(notu(z)).toContain("tek metin var: «*** Bu KHK 22/12/2016 tarihli ve 6769 sayılı Kanunun 191 inci maddesiyle yürürlükten kaldırılmıştır.»");
    expect(z.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://mulga/551/m2");
  });
});

describe("mevzuat_getir: yürürlükteki kanunda kaldırılmış madde (F5 karar 5)", () => {
  // 506'nın yürürlükteki metni gibi: m.26 kendi başına değil, toplu satırdadır.
  const YURURLUKTEKI_506 = ["SOSYAL SİGORTALAR KANUNU", "Kanun Numarası : 506", "Madde 1 ilâ 96 – (Mülga: 31/5/2006-5510/106 md.)", "Madde 97 – (Mülga: 25/8/1999 - 4447/62 md.)", "Yürürlük tarihi:", "Madde 98 – Bu Kanun yayımı tarihinde yürürlüğe girer.", "Madde 98/Ç – (Mülga: 25/8/1999 - 4447/62 md.)"].join("\n");
  const duzeni = async (ogeler: Sonuc[], agac: CagriSonucu = arama([maddeDugumu("k98", "98", "Madde No: 98")])): Promise<Duzen> => {
    const d = await mulgaDuzeni(ogeler, { metin: YURURLUKTEKI_506 });
    d.bekci.yanit("bedesten", "madde_agaci", agac);
    return d;
  };
  const ADRES_NOTU = /kaldırılmış metni: tr:\/\/mulga/;

  test("506 m.26: yürürlükteki metin değişmeden döner, not kaldırılmış metnin adresini verir; kayıtların sırası önemsizdir", async () => {
    for (const ogeler of [[K506, M506], [M506, K506]]) {
      const z = await mulgaOku(await duzeni(ogeler), { mevzuat_no: "506", madde: "26" });
      expect([kimligi(z), z.belgeler[0]!.metin]).toEqual([K506.kimlik, "Madde 1 ilâ 96 – (Mülga: 31/5/2006-5510/106 md.)"]);
      expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", [], "auto_proceed"]);
      expect(notu(z)).toContain("kaldırılmış metni: tr://mulga/506/m26");
      expect(z.sorgu_yorumu.notlar).not.toContain(MULGA_NOTU);
    }
  });

  test("madde düğümden gelse de not düşer", async () => {
    const d = await duzeni([K506, M506], arama([maddeDugumu("k26", "26", "Madde No: 26 - İşverenin sorumluluğu")]));
    d.bekci.yanit("bedesten", "mevzuat_metni", hata("http_404")).yanit("bedesten", "madde_getir", belgeYaniti(await belgeUret("İşverenin sorumluluğu\nMadde 26 – (Mülga: 31/5/2006-5510/106 md.)")));
    const z = await mulgaOku(d, { mevzuat_no: "506", madde: "26" });
    expect(d.bekci.sira).toEqual(DUGUM_YOLU);
    expect(notu(z)).toContain("kaldırılmış metni: tr://mulga/506/m26");
  });

  test("kaldırma notu dipnotluysa da not düşer: dipnotun metni maddenin hükmü sanılmaz", async () => {
    const dipnot = "[1] Bu maddenin kaldırılmasından önceki sigortalılar için 4447 sayılı Kanunun geçici maddelerine bakınız.";
    const d = await mulgaDuzeni([K506, M506], { metin: `Madde 97 – (Mülga: 25/8/1999 - 4447/62 md.)[1]\nMadde 98 – Bu Kanun yayımı tarihinde yürürlüğe girer.\n${dipnot}` });
    d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("k98", "98", "Madde No: 98")]));
    const z = await mulgaOku(d, { mevzuat_no: "506", madde: "97" });
    expect(z.belgeler[0]!.metin).toBe(`Madde 97 – (Mülga: 25/8/1999 - 4447/62 md.)[1]\n\nDipnotlar:\n${dipnot}`);
    expect(notu(z)).toContain("kaldırılmış metni: tr://mulga/506/m97");
  });

  test("adresin katlayacağı harfli maddede madde alanı söylenir", async () => {
    for (const madde of ["98/Ç", "98-ç"]) {
      const z = await mulgaOku(await duzeni([K506, M506]), { mevzuat_no: "506", madde });
      expect(notu(z), madde).toContain("kaldırılmış metni: tr://mulga/506 (madde: 98/Ç)");
    }
  });

  test.each<[string, Sonuc[], string]>([
    ["madde yürürlükteyse", [K506, M506], "98"],
    ["mülga kaydı yoksa", [K506], "26"],
    ["mülga kayıt başka türünse", [K506, { ...M551, mevzuat_no: "506" }], "26"],
  ])("%s not düşmez", async (_ad, ogeler, madde) => {
    const z = await mulgaOku(await duzeni(ogeler), { mevzuat_no: "506", madde });
    expect(z.durum).toBe("sonuc_var");
    expect(notu(z)).not.toMatch(ADRES_NOTU);
  });

  test("bütün metin isteğinde not düşmez; yürürlükteki CBK'da da aynı kural", async () => {
    expect(notu(await mulgaOku(await duzeni([K506, M506]), { mevzuat_no: "506" }))).not.toMatch(ADRES_NOTU);
    const d = await duzeni([C34, M34], arama([]));
    expect(notu(await mulgaOku(d, { tr_uri: "tr://cbk/34/m97" }))).toContain("kaldırılmış metni: tr://mulga/34/m97");
  });
});

// ÖLÇÜLDÜ (yerel tohum, 2026-12-22): 14 numarayı iki ayrı Kanun taşıyor (657, 3201, 4483 …) ve kaynağın hangisini önce verdiği bilinmiyor; 14 numarada da aynı numaralı ikinci kanun kaynakta hiç yok
// (`KAYNAKTA_OLMAYAN_ADAS`). Adlar, tertipler ve son madde numaraları gerçektir; metinler sentetiktir.
describe("mevzuat_getir: numarası ortak kanunlar (F6)", () => {
  const kanunKaydi = (id: string, no: string, ad: string, tertip = "5", o: Partial<MevzuatKunye> = {}): MevzuatKunye =>
    bedestenMevzuat(id, no, ad, { tur: "KANUN", tertip, tr_uri: tertip === "5" ? `tr://kanun/${no}` : null, ...o });
  const DMK = kanunKaydi("102924", "657", "DEVLET MEMURLARI KANUNU");
  const HARITA = kanunKaydi("105418", "657", "HARİTA GENEL MÜDÜRLÜĞÜ İLE İLGİLİ BAZI DÜZENLEMELER HAKKINDA KANUN", "3");
  const YURTDISI = kanunKaydi("104484", "3201", "YURT DIŞINDA BULUNAN TÜRK VATANDAŞLARININ YURT DIŞINDA GEÇEN SÜRELERİNİN SOSYAL GÜVENLİKLERİ BAKIMINDAN DEĞERLENDİRİLMESİ HAKKINDA KANUN");
  const EMNIYET = kanunKaydi("103124", "3201", "EMNİYET TEŞKİLAT KANUNU", "3");
  /** Ölçülen: 3201'in kaldırılmış hükümleri 1937 tarihli kanunundur; 1985 tarihli kanunun da yalnız kaldırıldığı yazan maddeleri var (m.7, m.11). */
  const EMNIYET_MULGA = mulgaKunye("335504", "3201", "EMNİYET TEŞKİLAT KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
  const TAHKIM = kanunKaydi("104391", "6570", "İSTANBUL TAHKİM MERKEZİ KANUNU");
  const KIRA = mulgaKunye("335478", "6570", "GAYRİMENKUL KİRALARI HAKKINDA KANUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ");

  /** Kaynaktaki bir kayıt: 1'den `son`a maddeleri olan metin ve ağaç. `ek`: metnin sonundaki satırlar; `bozuk`: ağaç da metin de 404; `agacsiz`: yalnız ağaç 503; `agac`: ağacın verilen yanıtı. */
  type Kayit = { kunye: MevzuatKunye; son: number; ek?: string; bozuk?: boolean; agacsiz?: boolean; agac?: CagriSonucu };
  const idsi = (k: MevzuatKunye): string => k.kimlik.slice("bedesten_mevzuat:".length);
  const satiri = (k: MevzuatKunye, no: number | string): string => `Madde ${no} – ${k.ad}, ${no}. madde.`;
  const nolar = (son: number): number[] => Array.from({ length: son }, (_, i) => i + 1);

  /** Kaynak kayıtları verilen sırayla döndürür; düğümün kimliği `<mevzuat>-<madde>`dir. */
  function dunya(...kayitlar: Kayit[]): Duzen {
    const d = yeniDuzen();
    /** İsteğin kaydı ve (düğüm istenmişse) maddesi. */
    const coz = ({ govde }: CagriIstegi): [Kayit, string] => {
      const [id, madde = ""] = Object.values(govde as Record<string, string>)[0]!.split("-");
      return [kayitlar.find((k) => idsi(k.kunye) === id)!, madde];
    };
    const belge = async (k: Kayit, ...satirlar: string[]): Promise<CagriSonucu> => (k.bozuk ? hata("http_404") : belgeYaniti(await belgeUret(satirlar.join("\n"))));
    d.bekci
      .yanit("bedesten", "mevzuat_ara", arama(kayitlar.map((k) => k.kunye)))
      .yanit("bedesten", "madde_agaci", (i) => {
        const [k] = coz(i);
        if (k.agacsiz) return hata("http_503");
        if (k.agac !== undefined) return k.agac;
        const ogeler = nolar(k.son).map((n) => maddeDugumu(`${idsi(k.kunye)}-${n}`, String(n), `Madde No: ${n}`));
        return k.bozuk ? hata("http_404") : arama(ogeler);
      })
      .yanit("bedesten", "madde_getir", (i) => belge(coz(i)[0], satiri(coz(i)[0].kunye, coz(i)[1])))
      .yanit("bedesten", "mevzuat_metni", (i) => {
        const [k] = coz(i);
        return belge(k, k.kunye.ad, ...nolar(k.son).map((n) => satiri(k.kunye, n)), ...(k.ek === undefined ? [] : [k.ek]));
      });
    return d;
  }
  const oku = async (d: Duzen, girdi: Record<string, unknown>): Promise<Zarf> => zarfOku(await mevzuatGetir({ depth: "full", ...girdi }, d.ctx));
  const DONEN = "dönen metin";
  /** Beklenen not: her kaydın adı ve durumu; dönmeyenin yanında ona ulaşılacak adres. */
  const ortakNot = (no: string, ...kayitlar: [MevzuatKunye, string][]): string =>
    `${no} numarasını ${kayitlar.length} kanun taşıyor: ${kayitlar
      .map(([k, durum]) => `«${k.ad.length > 80 ? `${k.ad.slice(0, 79)}…` : k.ad}» (${durum}${durum === DONEN ? "" : `; ${k.tur === "MULGA" ? k.tr_uri : k.resmi_link}`})`)
      .join("; ")}`;

  test("657 m.125: kaynak hangi kanunu önce verirse versin tr:// adresi olan okunur; öbürüne istek atılmaz, notta adı ve bağlantısı durur", async () => {
    const kayitlar: Kayit[] = [{ kunye: HARITA, son: 11 }, { kunye: DMK, son: 239 }];
    for (const sirali of [kayitlar, kayitlar.toReversed()]) {
      for (const [girdi, uyari, ipucu] of [
        [{ tr_uri: "tr://kanun/657/m125" }, [], "auto_proceed"],
        [{ mevzuat_no: "657", madde: "125" }, ["eslesme_belirsiz"], "proceed_with_caveat"],
      ] as const) {
        const d = dunya(...sirali);
        const z = await oku(d, girdi);
        expect([kimligi(z), z.belgeler[0]!.metin]).toEqual([DMK.kimlik, satiri(DMK, 125)]);
        expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", uyari, ipucu]);
        expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([ortakNot("657", [DMK, DONEN], [HARITA, "bakılmadı"]), "madde_tr_uri: tr://kanun/657/m125"]));
        expect(d.bekci.cagrilar.map((c) => c.istek.govde)).toEqual([{ mevzuat_no: "657", sayfa: 1, boyut: 20 }, { mevzuat_id: "102924" }]);
      }
    }
  });

  // Tur 2 eki, 1: `tr://kanun/<no>` iki kanundan yalnız birini gösterir. Adresi doğru yazan ajana her seferinde ihtiyat demek uyarının değerini düşürür.
  test.each<[string, Kayit[], Record<string, unknown>, MevzuatKunye]>([
    ["madde ayrı alanda", [{ kunye: HARITA, son: 11 }, { kunye: DMK, son: 239 }], { tr_uri: "tr://kanun/657", madde: "125" }, DMK],
    ["numara da verilmiş", [{ kunye: HARITA, son: 11 }, { kunye: DMK, son: 239 }], { tr_uri: "tr://kanun/657/m125", mevzuat_no: "657" }, DMK],
    ["bütün metin", [{ kunye: HARITA, son: 11 }, { kunye: DMK, son: 12 }], { tr_uri: "tr://kanun/657" }, DMK],
    ["adaşı kaldırılmış hükümlerin belgesi (6570)", [{ kunye: KIRA, son: 16 }, { kunye: TAHKIM, son: 18 }], { tr_uri: "tr://kanun/6570/m7" }, TAHKIM],
  ])("adresle istenip adresin gösterdiği kanunda bulunan metin belirsiz değildir: uyarı düşmez, adaşı söyleyen not kalır (%s)", async (_ad, kayitlar, girdi, beklenen) => {
    const z = await oku(dunya(...kayitlar), girdi);
    expect([kimligi(z), z.uyari, z.agent_action_hint]).toEqual([beklenen.kimlik, [], "auto_proceed"]);
    expect(notu(z)).toMatch(new RegExp(`${beklenen.mevzuat_no} numarasını 2 kanun taşıyor: «${beklenen.ad}» \\(dönen metin\\); «[^»]+» \\(bakılmadı; `));
  });

  const ADRESLI_IKIZ = [kanunKaydi("990001", "7", "SENTETİK BİRİNCİ KANUN", "4", { tr_uri: "tr://kanun/7" }), kanunKaydi("990002", "7", "ÖBÜR SENTETİK KANUN")] as const;
  test.each<[string, Kayit[], string, string[]]>([
    ["dönen kanun adressiz (3201 m.50)", [{ kunye: YURTDISI, son: 15 }, { kunye: EMNIYET, son: 98 }], "tr://kanun/3201/m50", ["eslesme_belirsiz"]],
    ["dönen belge kaldırılmış hükümler (6570 m.16/A)", [{ kunye: TAHKIM, son: 18 }, { kunye: KIRA, son: 16, ek: satiri(KIRA, "16/A") }], "tr://kanun/6570/m16-a", ["mulga_mevzuat", "eslesme_belirsiz"]],
    ["adresi iki kanun da taşıyor (tertip 4 ve 5)", [{ kunye: ADRESLI_IKIZ[0], son: 3 }, { kunye: ADRESLI_IKIZ[1], son: 5 }], "tr://kanun/7/m2", ["eslesme_belirsiz"]],
    ["adaşı kaynakta yok, dönen kanun adresli (5602)", [{ kunye: kanunKaydi("103830", "5602", "ŞANS OYUNLARI KANUNU"), son: 13 }], "tr://kanun/5602/m3", ["eslesme_belirsiz"]],
    ["adaşı kaynakta yok, dönen kanun adressiz (7338)", [{ kunye: kanunKaydi("103036", "7338", "VERASET VE İNTİKAL VERGİSİ KANUNU", "3"), son: 26 }], "tr://kanun/7338/m1", ["eslesme_belirsiz"]],
  ])("adres dönen kanunu tek başına göstermiyorsa uyarı kalır: %s", async (_ad, kayitlar, tr_uri, uyari) => {
    const z = await oku(dunya(...kayitlar), { tr_uri });
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", uyari, "proceed_with_caveat"]);
  });

  test("adresle istense de madde bulunamadıysa ya da metin okunamadıysa uyarı kalır", async () => {
    const kayitlar = (bozuk: boolean): Kayit[] => [{ kunye: DMK, son: 239, bozuk }, { kunye: HARITA, son: 11 }];
    const yok = await oku(dunya(...kayitlar(false)), { tr_uri: "tr://kanun/657/m300" });
    expect([yok.durum, yok.uyari]).toEqual(["sonuc_yok", ["eslesme_belirsiz"]]);
    const d = dunya(...kayitlar(true));
    d.bekci.yanit("mevzuat_gov", "ara", hata("http_503"));
    const okunamadi = await oku(d, { tr_uri: "tr://kanun/657/m5" });
    expect([okunamadi.durum, okunamadi.uyari]).toEqual(["kaynak_erisilemedi", ["eslesme_belirsiz"]]);
  });

  test("gerekçenin devam sayfası ilk sayfayla aynı uyarıyı taşır: hangi kanunun döndüğünü imleç söyler", async () => {
    const d = dunya({ kunye: { ...YURTDISI, gerekce_id: "G1985" }, son: 15 }, { kunye: { ...EMNIYET, gerekce_id: "G1937" }, son: 98 });
    const gerekceler = new Map(await Promise.all(["G1985", "G1937"].map(async (id) => [id, await belgeUret(`${id} gerekçesinin sentetik paragrafı.\n\n`.repeat(60))] as const)));
    d.bekci.yanit("bedesten", "gerekce_getir", ({ govde }) => belgeYaniti(gerekceler.get((govde as { gerekce_id: string }).gerekce_id)!));
    for (const [tr_uri, kunye, uyari] of [["tr://kanun/3201/m5", YURTDISI, []], ["tr://kanun/3201/m50", EMNIYET, ["eslesme_belirsiz"]]] as const) {
      const girdi = { tr_uri, gerekce: true, max_tokens: 200 };
      const ilk = await oku(d, girdi);
      const devami = await oku(d, { ...girdi, devam_imleci: ilk.belgeler[1]!.devam_imleci });
      expect([ilk, devami].map((z) => [kimligi(z), z.uyari]), tr_uri).toEqual([[kunye.kimlik, uyari], [kunye.kimlik, uyari]]);
    }
  });

  test("bütün metin isteğinde de tr:// adresi olan kanun döner", async () => {
    const d = dunya({ kunye: HARITA, son: 11 }, { kunye: DMK, son: 12 });
    const z = await oku(d, { mevzuat_no: "657" });
    expect([kimligi(z), z.uyari]).toEqual([DMK.kimlik, ["eslesme_belirsiz"]]);
    expect(z.belgeler[0]!.metin).toContain(satiri(DMK, 12));
    expect(z.sorgu_yorumu.notlar).toContain(ortakNot("657", [DMK, DONEN], [HARITA, "bakılmadı"]));
  });

  test("madde ilk kanunda yoksa öbürüne bakılır (3201 m.50); ilk kanunun notları, tarihi ve onu gösteren tr:// adresi dönen metne yazılmaz", async () => {
    const degisti = (gun: string): string => `Ek Madde 1 – (Ek: ${gun}-7000/1 md.) Ek madde.`;
    const d = dunya({ kunye: YURTDISI, son: 15, ek: degisti("16/7/2026") }, { kunye: EMNIYET, son: 98, ek: degisti("10/1/2025") });
    const z = await oku(d, { tr_uri: "tr://kanun/3201/m50" });
    expect([kimligi(z), z.belgeler[0]!.metin]).toEqual([EMNIYET.kimlik, satiri(EMNIYET, 50)]);
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", ["eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci", "bedesten/mevzuat_metni"]);
    expect(z.kaynaklar_durumu).toHaveLength(4);
    expect(z.sorgu_yorumu.notlar).toEqual([
      "adim: bedesten.mevzuat_ara tamam",
      ortakNot("3201", [YURTDISI, "madde 50 yok"], [EMNIYET, DONEN]),
      "adim: bedesten.mevzuat_metni tamam",
      "adim: bedesten.madde_agaci tamam",
      AYIKLAMA_NOTU,
      "kanunun tam metnine işlenmiş son değişiklik 10/1/2025",
      "karar_dagilimi yok: 3201 numarasını iki kanun taşıyor, sayım hangisi olduğunu ayırmaz; karar yok demek değildir",
    ]);
  });

  test("ilk kanunun «yok»u kanıtsızsa da öbürüne bakılır, not bunu söyler (657 m.48/A)", async () => {
    const z = await oku(dunya({ kunye: DMK, son: 239 }, { kunye: HARITA, son: 11, ek: satiri(HARITA, "48/A") }), { mevzuat_no: "657", madde: "48/A" });
    expect([kimligi(z), z.belgeler[0]!.metin]).toEqual([HARITA.kimlik, satiri(HARITA, "48/A")]);
    expect(z.sorgu_yorumu.notlar).toContain(ortakNot("657", [DMK, "madde 48/A bulunamadı, olmadığı söylenemez"], [HARITA, DONEN]));
    expect(notu(z)).not.toContain("harfli maddenin olmadığı söylenemez");
  });

  test("«yok» ancak iki kanuna da bakılınca denir; not her birinin son maddesini adıyla söyler (657 m.300)", async () => {
    const z = await oku(dunya({ kunye: HARITA, son: 11 }, { kunye: DMK, son: 239 }), { mevzuat_no: "657", madde: "300" });
    expect([z.durum, z.uyari, z.toplam, z.belgeler]).toEqual(["sonuc_yok", ["eslesme_belirsiz"], 0, []]);
    const yok = (k: MevzuatKunye, son: number): string => `«${k.ad}»: madde 300 hiçbir kaynakta bulunamadı (Bedesten madde ağacı ve Bedesten metni tarandı): kanunun son maddesi ${son}`;
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([ortakNot("657", [DMK, "madde 300 yok"], [HARITA, "madde 300 yok"]), yok(DMK, 239), yok(HARITA, 11)]));
  });

  test("K4 (tur 4): madde ağacı boş dönen kanunda (Harita) yürütme maddesiyle biten tam metin yeter: iki kanunda da kanıtlı «yok» (657 m.300); öbür belirsizlikler yine «yok» dedirtmez", async () => {
    const YURUTME = "Madde 12 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.";
    const sor = (agac: CagriSonucu, madde = "300", ek = YURUTME) => oku(dunya({ kunye: DMK, son: 239 }, { kunye: HARITA, son: 11, ek, agac }), { mevzuat_no: "657", madde });
    for (const bos of [arama([]), arama([maddeDugumu("b1", null, "Diğer Bilgiler")])]) {
      const z = await sor(bos);
      expect([z.durum, z.uyari, z.toplam, z.belgeler]).toEqual(["sonuc_yok", ["eslesme_belirsiz"], 0, []]);
      expect(z.sorgu_yorumu.notlar).toEqual(
        expect.arrayContaining([
          ortakNot("657", [DMK, "madde 300 yok"], [HARITA, "madde 300 yok"]),
          `«${DMK.ad}»: madde 300 hiçbir kaynakta bulunamadı (Bedesten madde ağacı ve Bedesten metni tarandı): kanunun son maddesi 239`,
          `«${HARITA.ad}»: madde 300 hiçbir kaynakta bulunamadı (Bedesten metni tarandı; madde ağacı boş, metin kanunun yürütme maddesiyle bitiyor): kanunun son maddesi 12`,
        ]),
      );
      expect(notu(z)).not.toContain("bu yokluğu doğrulamadı");
      // Harfli madde; yürütme maddesi olmayan metin; yürütme maddesinden sonra daha büyük numarayla süren metin.
      for (const y of [await sor(bos, "300/A"), await sor(bos, "300", "Ek Madde 1 – Yürütme maddesi olmayan metin."), await sor(bos, "300", `${YURUTME}\nMadde 14 – (Ek: 1/1/2020-1234/1 md.) Sentetik hüküm.`)])
        expect([y.durum, y.sebep, y.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
      expect((await sor(bos, "300", `${YURUTME}\nMadde 3 – Başka düzenlemenin hükmü.`)).durum).toBe("sonuc_yok"); // sonra gelen küçük numara son maddeyi değiştirmez
    }
    const NUMARASIZ_DUGUM = maddeDugumu("b1", null, "Diğer Bilgiler");
    for (const agac of [hata("http_503"), arama([], 0, ["ayristirma_kaymasi_olasi"]), arama([], 3), arama([NUMARASIZ_DUGUM], 3), arama([], 0, ["sonuc_tavani_kesildi"])]) expect((await sor(agac)).durum).toBe("kaynak_erisilemedi");
    // Yakın engel: ağaç öğe verse de eksik olabilir (`kunye_dogrula` ile aynı kural); numaralı düğümü olan ağaç da kanıt değildir ve not nedeni söyler.
    for (const kayitlar of [[{ kunye: DMK, son: 239 }, { kunye: HARITA, son: 11, ek: YURUTME, agac: arama([NUMARASIZ_DUGUM]) }], [{ kunye: DMK, son: 239 }]] satisfies Kayit[][]) {
      const engelli = dunya(...kayitlar);
      engelle(engelli, "bedesten");
      const z = await oku(engelli, { mevzuat_no: "657", madde: "300" });
      expect([z.durum, notu(z)]).toEqual(["kaynak_erisilemedi", expect.stringContaining("bu yokluğu doğrulamadı (alınamadı, boş, kesik, bozuk ya da yakın engel var)")]);
    }
  });

  test("ilk kanunun metni okunamazsa öbürünün aynı numaralı maddesi onun yerine verilmez, öbürüne bakılmaz", async () => {
    for (const girdi of [{ madde: "5" }, {}]) {
      const d = dunya({ kunye: HARITA, son: 11 }, { kunye: DMK, son: 239, bozuk: true });
      d.bekci.yanit("mevzuat_gov", "ara", hata("http_503"));
      const z = await oku(d, { mevzuat_no: "657", ...girdi });
      expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "http_503", []]);
      expect(z.sorgu_yorumu.notlar).toContain(ortakNot("657", [DMK, "metni okunamadı"], [HARITA, "bakılmadı"]));
      expect(d.bekci.kaynaga("bedesten", "mevzuat_metni").map((i) => i.govde)).toEqual([{ mevzuat_id: "102924" }]);
    }
  });

  test("ilk kanunda yok, öbürünün metni okunamadı: «yok» denmez", async () => {
    const d = dunya({ kunye: YURTDISI, son: 15 }, { kunye: EMNIYET, son: 98, bozuk: true });
    d.bekci.yanit("mevzuat_gov", "ara", hata("http_503"));
    const z = await oku(d, { mevzuat_no: "3201", madde: "50" });
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "http_503", ["eslesme_belirsiz"]]);
    expect(z.sorgu_yorumu.notlar).toContain(ortakNot("3201", [YURTDISI, "madde 50 yok"], [EMNIYET, "metni okunamadı"]));
  });

  test("ilk kanun kanıtsız, öbürü kanıtlı «yok»: kaynak_erisilemedi(indeks_yok)", async () => {
    const z = await oku(dunya({ kunye: DMK, son: 239, ek: "Madde 300 – Son madde." }, { kunye: HARITA, son: 11 }), { mevzuat_no: "657", madde: "250" });
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
    expect(z.sorgu_yorumu.notlar).toContain(ortakNot("657", [DMK, "madde 250 bulunamadı, olmadığı söylenemez"], [HARITA, "madde 250 yok"]));
  });

  test("sebep hatalı adımındır, hangi kanunda düşmüş olursa olsun: sağlıklı okunan öbür kanun onu silmez", async () => {
    const z = await oku(dunya({ kunye: DMK, son: 239, agacsiz: true }, { kunye: HARITA, son: 11 }), { mevzuat_no: "657", madde: "300" });
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "http_503"]);
    expect(z.sorgu_yorumu.notlar).toContain(ortakNot("657", [DMK, "madde 300 bulunamadı, olmadığı söylenemez"], [HARITA, "madde 300 yok"]));
  });

  test("aynı kayıt iki kez dönerse tek kanundur", async () => {
    const z = await oku(dunya({ kunye: DMK, son: 239 }, { kunye: DMK, son: 239 }), { mevzuat_no: "657", madde: "125" });
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", [], "auto_proceed"]);
    expect(notu(z)).not.toContain("numarasını");
  });

  test("gerekçe de bulunan kanunundur; devam sayfasında hangi kanunun gerekçesi olduğunu imleç söyler", async () => {
    const YURTDISI_G = { ...YURTDISI, gerekce_id: "G1985" };
    const d = dunya({ kunye: YURTDISI_G, son: 15 }, { kunye: { ...EMNIYET, gerekce_id: "G1937" }, son: 98 });
    const gerekceler = new Map(await Promise.all(["G1985", "G1937"].map(async (id) => [id, await belgeUret(`${id} gerekçesinin sentetik paragrafı.\n\n`.repeat(60))] as const)));
    d.bekci.yanit("bedesten", "gerekce_getir", ({ govde }) => belgeYaniti(gerekceler.get((govde as { gerekce_id: string }).gerekce_id)!));
    const girdi = { mevzuat_no: "3201", madde: "50", gerekce: true, max_tokens: 200 };
    const ilk = await oku(d, girdi);
    expect(ilk.belgeler.map((b) => [b.rol, (b.kunye as MevzuatKunye).kimlik])).toEqual([["ana", EMNIYET.kimlik], ["gerekce", EMNIYET.kimlik]]);
    expect(d.bekci.kaynaga("bedesten", "gerekce_getir").map((i) => i.govde)).toEqual([{ gerekce_id: "G1937" }]);
    const devami = await oku(d, { ...girdi, devam_imleci: ilk.belgeler[1]!.devam_imleci });
    expect(devami.belgeler.map((b) => [b.rol, (b.kunye as MevzuatKunye).kimlik])).toEqual([["gerekce", EMNIYET.kimlik]]);
    expect(devami.belgeler[0]!.metin).toContain("G1937");
    // Madde aranmadı: not yalnız adları ve bağlantıları verir.
    expect(notu(devami)).toMatch(/3201 numarasını 2 kanun taşıyor: «YURT DIŞINDA [^»]+» \(https:[^;)]+\); «EMNİYET TEŞKİLAT KANUNU» \(https:[^;)]+\)/);
    const besinci = { ...girdi, madde: "5" };
    const oburu = await oku(d, { ...besinci, devam_imleci: (await oku(d, besinci)).belgeler[1]!.devam_imleci });
    expect([(oburu.belgeler[0]!.kunye as MevzuatKunye).kimlik, oburu.belgeler[0]!.metin.includes("G1985")]).toEqual([YURTDISI.kimlik, true]);
    // Gerekçelerden biri okunamadıysa imlecin kimin olduğu bilinmez: girdi hatası değil, kaynak hatası.
    for (const okunamayan of ["G1985", "G1937"]) {
      d.kv.depo.clear(); // yukarıda okunan gerekçeler yanıt önbelleğinden gelmesin
      d.bekci.yanit("bedesten", "gerekce_getir", ({ govde }) => ((govde as { gerekce_id: string }).gerekce_id === okunamayan ? hata("http_503") : belgeYaniti(gerekceler.get("G1985")!)));
      const z = await oku(d, { ...girdi, devam_imleci: ilk.belgeler[1]!.devam_imleci });
      expect([z.durum, z.sebep], okunamayan).toEqual(["kaynak_erisilemedi", "http_503"]);
    }
    // İlk kanunun gerekçe kaydı olmaması gerekçenin olmadığını göstermez: kaydı olan öbürününki okunamadı.
    const tekinde = dunya({ kunye: YURTDISI, son: 15 }, { kunye: { ...EMNIYET, gerekce_id: "G1937" }, son: 98 });
    tekinde.bekci.yanit("bedesten", "gerekce_getir", hata("http_503"));
    const z = await oku(tekinde, { ...girdi, devam_imleci: ilk.belgeler[1]!.devam_imleci });
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "http_503"]);
    expect(notu(z)).not.toContain("gerekçe kaydı yok");
  });

  test("bakılan her kanunun tam metni arşive gider, madde öbüründe bulunsa da", async () => {
    const d = dunya({ kunye: DMK, son: 239 }, { kunye: HARITA, son: 11, ek: satiri(HARITA, "48/A") });
    const iletiler: unknown[] = [];
    (d.ctx.env as { ARSIV_KUYRUK?: unknown }).ARSIV_KUYRUK = { send: async (m: { kimlik: string; tamlik: string }) => void iletiler.push([m.kimlik, m.tamlik]) };
    for (const madde of ["48/A", "48/B"]) {
      iletiler.length = 0;
      expect((await oku(d, { mevzuat_no: "657", madde })).belgeler, madde).toHaveLength(madde === "48/A" ? 1 : 0);
      await d.arkaPlanBitti();
      expect(iletiler.toSorted(), madde).toEqual([[DMK.kimlik, "tam"], [HARITA.kimlik, "tam"]]);
    }
  });

  const ADASI_YOK = [...KAYNAKTA_OLMAYAN_ADAS].filter(([no]) => no !== "6763" && no !== "7163");
  test.each(ADASI_YOK)("%s: %s tarihli adaşı kaynakta yok: bulunmayan maddeye «yok» denmez, bulunan madde de uyarılı döner", async (no, tarih) => {
    const d = dunya({ kunye: kanunKaydi("103308", no, "KAYNAKTAKİ KANUN"), son: 3 });
    const yok = await oku(d, { mevzuat_no: no, madde: "27" });
    expect([yok.durum, yok.sebep, yok.uyari, yok.agent_action_hint, yok.belgeler]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"], "proceed_with_caveat", []]);
    expect(yok.sorgu_yorumu.notlar).toContain(`${tarih} tarihli başka bir kanun da ${no} numarasını taşıyor ama kaynakta yok: madde 27 onun olabilir, olmadığı söylenemez`);
    for (const girdi of [{ madde: "3" }, {}]) {
      const z = await oku(d, { mevzuat_no: no, ...girdi });
      expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", ["eslesme_belirsiz"], "proceed_with_caveat"]);
      expect(z.sorgu_yorumu.notlar).toContain(`${tarih} tarihli başka bir kanun da ${no} numarasını taşıyor ama kaynakta yok: aranan oysa dönen metin onun değildir`);
    }
    d.kv.depo.clear(); // yukarıda okunan metin yanıt önbelleğinden gelmesin
    d.bekci.yanit("bedesten", "mevzuat_metni", hata("http_503")).yanit("mevzuat_gov", "ara", hata("http_503"));
    expect((await oku(d, { mevzuat_no: no })).sorgu_yorumu.notlar).toContain(`${tarih} tarihli başka bir kanun da ${no} numarasını taşıyor ama kaynakta yok`); // metin dönmedi
  });

  // Tur 3, Z6: sözleşmede `tr://kanun/7338` 2021 tarihli kanunundur; notta onun kaynakta olmadığını söyleyip adresini 1959 tarihlinin maddesine yazmak iki kanunu karıştırır.
  test.each<[string, string, string, string[]]>([
    ["adres adaşınsa yazılmaz (7338, 1959)", "7338", "3", []],
    ["adres dönen kanununsa yazılır (5602, 2007)", "5602", "5", ["madde_tr_uri: tr://kanun/5602/m3"]],
  ])("adaşı kaynakta olmayan kanunun maddesinde %s", async (_ad, no, tertip, adres) => {
    const z = await oku(dunya({ kunye: kanunKaydi("103308", no, "KAYNAKTAKİ KANUN", tertip), son: 5 }), { mevzuat_no: no, madde: "3" });
    expect([z.durum, z.uyari]).toEqual(["sonuc_var", ["eslesme_belirsiz"]]);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("madde_tr_uri"))).toEqual(adres);
  });

  test("tablodaki numarada sebep yolda düşen adımınki değildir: Bedesten metni alınamadı, madde mevzuat.gov.tr metninde de yok (5602 m.27)", async () => {
    const SANS = kanunKaydi("103830", "5602", "ŞANS OYUNLARI HASILATINDAN ALINAN VERGİ, FON VE PAYLARIN DÜZENLENMESİ HAKKINDA KANUN");
    const d = dunya({ kunye: SANS, son: 13 });
    d.bekci
      .yanit("bedesten", "mevzuat_metni", hata("http_503"))
      .yanit("mevzuat_gov", "ara", arama([govMevzuat("5", "5602", SANS.ad)]))
      .yanit("mevzuat_gov", "metin", belgeYaniti(await belgeUret(nolar(13).map((n) => satiri(SANS, n)).join("\n"))));
    const z = await oku(d, { mevzuat_no: "5602", madde: "27" });
    expect([z.durum, z.sebep, z.belgeler]).toEqual(["kaynak_erisilemedi", "indeks_yok", []]);
    expect(notu(z)).toContain("16/3/1950 tarihli başka bir kanun da 5602 numarasını taşıyor ama kaynakta yok: madde 27 onun olabilir");
  });

  test("tablodaki numarada gerekçenin devam sayfası da dönen metnin öbür kanunun olmadığını söyler, maddeden söz etmez", async () => {
    const d = dunya({ kunye: kanunKaydi("103036", "7338", "VERASET VE İNTİKAL VERGİSİ KANUNU", "3", { gerekce_id: "G1959" }), son: 26 });
    d.bekci.yanit("bedesten", "gerekce_getir", belgeYaniti(await belgeUret("Sentetik gerekçe paragrafı.\n\n".repeat(80))));
    const girdi = { mevzuat_no: "7338", madde: "3", gerekce: true, max_tokens: 200 };
    const devami = await oku(d, { ...girdi, devam_imleci: (await oku(d, girdi)).belgeler[1]!.devam_imleci });
    expect(devami.belgeler.map((b) => b.rol)).toEqual(["gerekce"]);
    expect(devami.sorgu_yorumu.notlar).toContain("14/10/2021 tarihli başka bir kanun da 7338 numarasını taşıyor ama kaynakta yok: aranan oysa dönen metin onun değildir");
  });

  test("adaş kaynağa gelmişse kurallar olağandır: iki kanuna da bakılınca «yok» denir (7338)", async () => {
    const VERASET = kanunKaydi("103036", "7338", "VERASET VE İNTİKAL VERGİSİ KANUNU", "3");
    const YENI = kanunKaydi("999338", "7338", "VERGİ USUL KANUNU İLE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN");
    const z = await oku(dunya({ kunye: VERASET, son: 26 }, { kunye: YENI, son: 63 }), { mevzuat_no: "7338", madde: "70" });
    expect([z.durum, z.uyari]).toEqual(["sonuc_yok", ["eslesme_belirsiz"]]);
    expect(notu(z)).not.toContain("kaynakta yok");
  });

  test.each([
    ["6763", "24/11/2016", "TÜRK TİCARET KANUNUNUN MER'İYET VE TATBİK ŞEKLİ HAKKINDA KANUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ"],
    ["7163", "18/1/2019", "TÜRKİYE VE ORTA-DOĞU AMME İDARESİ ENSTİTÜSÜ TEŞKİLAT KANUNU"],
  ])("%s: kaynakta yalnız eski kanunun kaldırılmış hükümleri var; %s tarihli kanunmuş gibi dönmez, notta adresi durur", async (no, tarih, ad) => {
    const ESKI = mulgaKunye("335472", no, ad);
    for (const girdi of [{ tr_uri: `tr://kanun/${no}/m1` }, { mevzuat_no: no, madde: "45" }, { mevzuat_no: no }]) {
      const d = dunya({ kunye: ESKI, son: 30 });
      const z = await oku(d, girdi);
      expect([z.durum, z.sebep, z.uyari, z.agent_action_hint, z.belgeler]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"], "proceed_with_caveat", []]);
      expect(notu(z)).toMatch(new RegExp(`${tarih} tarihli ${no} sayılı kanun kaynakta yok.*başka bir kanunun kaldırılmış hükümleri.*tr://mulga/${no} \\(«${ad.slice(0, 60)}`));
      expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara"]);
    }
    const eski = await oku(dunya({ kunye: ESKI, son: 30 }), { tr_uri: `tr://mulga/${no}/m1` });
    expect([kimligi(eski), eski.uyari]).toEqual([ESKI.kimlik, ["mulga_mevzuat"]]);
  });

  test("tablo yalnız kanun içindir; numarasını paylaşmayan eski kanunun maddesine adres yazılır", async () => {
    const khk = await oku(dunya({ kunye: bedestenMevzuat("103210", "210", "SENTETİK KANUN HÜKMÜNDE KARARNAME", { tur: "KHK", tr_uri: null }), son: 3 }), { tr_uri: "tr://khk/210/m9" });
    expect(khk.durum).toBe("sonuc_yok");
    expect(notu(khk)).not.toContain("kaynakta yok");
    const iik = await oku(dunya({ kunye: kanunKaydi("102034", "2004", "İCRA VE İFLAS KANUNU", "3"), son: 370 }), { mevzuat_no: "2004", madde: "82" });
    expect([iik.uyari, iik.agent_action_hint]).toEqual([[], "auto_proceed"]);
    expect(iik.sorgu_yorumu.notlar).toContain("madde_tr_uri: tr://kanun/2004/m82");
  });

  test("tablodaki numarada kaynak hiçbir kayıt vermezse de «yok» denmez", async () => {
    const z = await oku(dunya(), { mevzuat_no: "5602" });
    expect([z.durum, z.sebep, z.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
    expect(notu(z)).toContain("16/3/1950 tarihli 5602 sayılı kanun kaynakta yok");
  });

  test("kaldırılmış hükümler başka bir kanununsa o da adaştır (6570: bugün İstanbul Tahkim Merkezi, eskiden Gayrimenkul Kiraları Kanunu)", async () => {
    const kayitlar: Kayit[] = [{ kunye: KIRA, son: 16, ek: satiri(KIRA, "16/A") }, { kunye: TAHKIM, son: 18 }];
    const yedi = await oku(dunya(...kayitlar), { mevzuat_no: "6570", madde: "7" });
    expect([kimligi(yedi), yedi.uyari, yedi.agent_action_hint]).toEqual([TAHKIM.kimlik, ["eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(yedi.sorgu_yorumu.notlar).toContain(ortakNot("6570", [TAHKIM, DONEN], [KIRA, "bakılmadı"]));

    const harfli = await oku(dunya(...kayitlar), { mevzuat_no: "6570", madde: "16/A" });
    expect([kimligi(harfli), harfli.belgeler[0]!.metin, harfli.uyari]).toEqual([KIRA.kimlik, satiri(KIRA, "16/A"), ["mulga_mevzuat", "eslesme_belirsiz"]]);
    expect(harfli.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([MULGA_NOTU, "madde_tr_uri: tr://mulga/6570/m16-a", ortakNot("6570", [TAHKIM, "madde 16/A bulunamadı, olmadığı söylenemez"], [KIRA, DONEN])]));

    const hicbiri = await oku(dunya(...kayitlar), { mevzuat_no: "6570", madde: "99" });
    expect([hicbiri.durum, hicbiri.sebep, hicbiri.uyari]).toEqual(["kaynak_erisilemedi", "indeks_yok", ["eslesme_belirsiz"]]);
  });

  test("kaldırılmış hükümler aynı kanununsa adaş sayılmaz; başka kanununsa maddenin kaldırılmış metni orada aranmaz", async () => {
    const DMK_MULGA = mulgaKunye("335559", "657", "DEVLET MEMURLARI KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "MULGA", "5");
    const z = await oku(dunya({ kunye: DMK_MULGA, son: 5 }, { kunye: DMK, son: 239 }), { mevzuat_no: "657", madde: "125" });
    expect([kimligi(z), z.uyari]).toEqual([DMK.kimlik, []]);
    const kaldirilmis = await oku(dunya({ kunye: TAHKIM, son: 18, ek: "Madde 19/A – (Mülga: 1/1/2020-7000/1 md.)" }, { kunye: KIRA, son: 16 }), { mevzuat_no: "6570", madde: "19/A" });
    expect(kimligi(kaldirilmis)).toBe(TAHKIM.kimlik);
    expect(notu(kaldirilmis)).not.toContain("kaldırılmış metni");
  });

  test("kaldırılmış metnin adresi yalnız belgesi olan kanunun maddesinde söylenir (3201 m.7 öbür kanunundur)", async () => {
    const kaldirildi = (no: number): string => `Madde ${no} – (Mülga: 17/4/2008-5754/90 md.)`;
    const kayitlar: Kayit[] = [{ kunye: YURTDISI, son: 6, ek: kaldirildi(7) }, { kunye: EMNIYET, son: 49, ek: kaldirildi(50) }, { kunye: EMNIYET_MULGA, son: 98 }];
    const yedi = await oku(dunya(...kayitlar), { mevzuat_no: "3201", madde: "7" });
    expect([kimligi(yedi), yedi.belgeler[0]!.metin]).toEqual([YURTDISI.kimlik, kaldirildi(7)]);
    expect(notu(yedi)).not.toContain("tr://mulga");
    const elli = await oku(dunya(...kayitlar), { mevzuat_no: "3201", madde: "50" });
    expect([kimligi(elli), elli.belgeler[0]!.metin]).toEqual([EMNIYET.kimlik, kaldirildi(50)]);
    expect(notu(elli)).toContain("kaldırılmış metni: tr://mulga/3201/m50");
  });

  // Tur 2 eki, 2: 2004'te dokuz harfli madde yalnız kaldırılmış hükümlerin belgesinde.
  const IIK = kanunKaydi("102034", "2004", "İCRA VE İFLAS KANUNU", "3");
  const IIK_MULGA = mulgaKunye("335307", "2004", "İCRA VE İFLAS KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
  const BELGE_NOTU = /kaldırılmış hükümleri ayrı belgede/;

  test.each([
    ["179/B", "tr://mulga/2004/m179-b", "kaynak_erisilemedi", "indeks_yok"],
    ["98/Ç", "tr://mulga/2004 (madde: 98/Ç)", "kaynak_erisilemedi", "indeks_yok"], // adres harfi katlar: m98-c başka maddedir
    ["371", "tr://mulga/2004/m371", "sonuc_yok", null],
  ])("yürürlükteki metinde bulunamayan maddede aynı kanunun kaldırılmış hükümlerinin adresi söylenir; ek istek yok, hüküm değişmez (2004 m.%s)", async (madde, adres, durum, sebep) => {
    const d = dunya({ kunye: IIK_MULGA, son: 5 }, { kunye: IIK, son: 370 });
    const z = await oku(d, { mevzuat_no: "2004", madde });
    expect([z.durum, z.sebep, z.uyari, z.belgeler]).toEqual([durum, sebep, ["eslesme_belirsiz"], []]);
    expect(z.sorgu_yorumu.notlar).toContain(`bu kanunun kaldırılmış hükümleri ayrı belgede: ${adres}`);
    expect(d.bekci.sira).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "bedesten/madde_agaci"]);
  });

  test("iki kanundan yalnız belgesi olanın notudur (3201 m.120: belge Emniyet Teşkilat Kanunu'nun)", async () => {
    const z = await oku(dunya({ kunye: YURTDISI, son: 15 }, { kunye: EMNIYET, son: 98 }, { kunye: EMNIYET_MULGA, son: 98 }), { mevzuat_no: "3201", madde: "120" });
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sorgu_yorumu.notlar.filter((n) => BELGE_NOTU.test(n))).toEqual([`«${EMNIYET.ad}»: bu kanunun kaldırılmış hükümleri ayrı belgede: tr://mulga/3201/m120`]);
  });

  test.each<[string, Kayit[], Record<string, unknown>]>([
    ["madde bulunduysa", [{ kunye: IIK, son: 370 }, { kunye: IIK_MULGA, son: 5 }], { mevzuat_no: "2004", madde: "82" }],
    ["kaynakta mülga kaydı yoksa", [{ kunye: IIK, son: 370 }], { mevzuat_no: "2004", madde: "371" }],
    ["metin okunamadıysa", [{ kunye: IIK, son: 370, bozuk: true }, { kunye: IIK_MULGA, son: 5 }], { mevzuat_no: "2004", madde: "371" }],
    ["belge başka kanununsa (o zaten taranır)", [{ kunye: TAHKIM, son: 18 }, { kunye: KIRA, son: 16 }], { mevzuat_no: "6570", madde: "99" }],
    ["istenen zaten mülga belgeyse", [{ kunye: IIK_MULGA, son: 5 }], { tr_uri: "tr://mulga/2004/m371" }],
    ["yürürlükte kaydı kalmamış kanunda", [{ kunye: M818, son: 5 }], { mevzuat_no: "818", madde: "371" }],
  ])("%s kaldırılmış hükümlerin adresi yazılmaz", async (_ad, kayitlar, girdi) => {
    const d = dunya(...kayitlar);
    d.bekci.yanit("mevzuat_gov", "ara", hata("http_503"));
    expect(notu(await oku(d, girdi))).not.toMatch(BELGE_NOTU);
  });

  test("CBK'da da söylenir (tr://cbk/34/m99)", async () => {
    const z = await oku(dunya({ kunye: C34, son: 20 }, { kunye: M34, son: 20 }), { tr_uri: "tr://cbk/34/m99" });
    expect(z.sorgu_yorumu.notlar).toContain("bu mevzuatın kaldırılmış hükümleri ayrı belgede: tr://mulga/34/m99");
  });

  test("arama sayfası numarayı taşıyan bütün kayıtları göstermiyorsa «yok» denmez", async () => {
    const KANUN = kanunKaydi("102918", "2918", "KARAYOLLARI TRAFİK KANUNU");
    for (const [toplam, uyarilar] of [[21, []], [1, ["ayristirma_kaymasi_olasi"]]] as const) {
      const d = dunya({ kunye: KANUN, son: 137 });
      d.bekci.yanit("bedesten", "mevzuat_ara", arama([KANUN], toplam, [...uyarilar]));
      const z = await oku(d, { mevzuat_no: "2918", madde: "200" });
      expect([z.durum, z.sebep], String(toplam)).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
      expect(z.uyari).toContain("eslesme_belirsiz");
      expect(notu(z)).toContain("numarayı taşıyan başka kayıt olabilir, madde 200 onun olabilir");
    }
  });

  test("araç açıklaması söyler", () => {
    expect(MEVZUAT_GETIR_TANIMI.description).toMatch(/Aynı numarayı iki kanun \(ör\. 657\).*taşıyabilir: eslesme_belirsiz notuna bakın; 1960 sonrası kanunu tr:\/\/ adresiyle isteyin/);
  });

  test("kural kanuna özgü değildir: aynı numaralı iki yönetmelikte de madde ikisinde aranır, not türlerini yazar", async () => {
    const KKY = olculenKunye("KKY");
    const CB = olculenKunye("CB_YONETMELIK", { mevzuat_no: KKY.mevzuat_no });
    const z = await oku(dunya({ kunye: KKY, son: 5 }, { kunye: CB, son: 20 }), { tr_uri: `tr://yonetmelik/${KKY.mevzuat_no}/m12` });
    expect([kimligi(z), z.uyari]).toEqual([CB.kimlik, ["eslesme_belirsiz", "metin_eski_olabilir"]]);
    expect(notu(z)).toMatch(/2 yönetmelik taşıyor: «[^»]+» \(KKY; madde 12 bulunamadı, olmadığı söylenemez; https:[^)]+\); «[^»]+» \(CB_YONETMELIK; dönen metin\)/);
    expect(z.sorgu_yorumu.notlar).toContain(`madde_tr_uri: tr://yonetmelik/${KKY.mevzuat_no}/m12`); // adres ikisini de arar: yine bu maddeyi açar
  });
});

/** Ağaçta `nolar` ve kök tarihi `gun` (`null`: kaynak tarih vermemiş); verilmeyen metin servisi 404'tür. */
async function tarihDuzeni(kunye: MevzuatKunye, gun: string | null, nolar: readonly number[], o: { dugum?: string; tam?: string; gov?: string } = {}): Promise<Duzen> {
  const d = yeniDuzen();
  const belge = async (metin: string | undefined): Promise<CagriSonucu> => (metin === undefined ? hata("http_404", "belge_servisi") : belgeYaniti(await belgeUret(metin)));
  const ogeler = nolar.map((n) => maddeDugumu(`d${n}`, String(n), `Madde No: ${n}`));
  d.bekci
    .yanit("bedesten", "mevzuat_ara", arama([kunye]))
    .yanit("bedesten", "madde_agaci", { tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [], ...(gun === null ? {} : { guncelleme_tarihi: gun }) } })
    .yanit("bedesten", "madde_getir", await belge(o.dugum))
    .yanit("bedesten", "mevzuat_metni", await belge(o.tam))
    .yanit("mevzuat_gov", "ara", arama([govMevzuat("5", kunye.mevzuat_no, kunye.ad)]))
    .yanit("mevzuat_gov", "metin", await belge(o.gov));
  return d;
}
const tarihliOku = async (d: Duzen, tr_uri: string, o: Record<string, unknown> = {}): Promise<Zarf> => zarfOku(await mevzuatGetir({ tr_uri, depth: "full", ...o }, d.ctx));
const kunyesi = (kod: string, no: string): MevzuatKunye => (kod === "KANUN" ? bedestenMevzuat("103103", no, "SENTETİK KANUN", { tur: kod }) : olculenKunye(kod, { mevzuat_no: no }));

// Tur 3, Z1. ÖLÇÜLDÜ (canlı kapı, 2026-12-22): 1512'nin madde listesi 10/5/2023'te kalmış; m.157 orada 2008 metniyle duruyor, tam metinde 4/6/2025'te kaldırılmış. Satırlar kaynaktandır, cümleler kısaltıldı.
describe("mevzuat_getir: önce kaynağın tam metni, madde listesi (ağaç) yalnız yedek (tur 3, Z1)", () => {
  const LISTEDEKI_157 =
    "Yasaklara aykırı harekette bulunmak:\nMadde 157 – (Değişik: 23/1/2008-5728/353 md.)\n50 nci maddenin üçüncü fıkrası hükümlerine aykırı hareket eden noterlere idarî para cezası verilir.";
  const NOTERLIK = [
    "NOTERLİK KANUNU",
    "Madde 156 – (Değişik: 23/1/2008-5728/352 md.)\nSuçüstü halinde soruşturma genel hükümlere göre yapılır.",
    "Madde 157 – (Mülga:4/6/2025-7550/5 md.)",
    "Madde 158 – (Değişik: 23/1/2008-5728/354 md.)\nEski tarihle evrak düzenleyen noter görevlileri cezalandırılır.",
  ].join("\n");
  const TAM_YOLU = ["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"];
  const YEDEK_YOLU = [...TAM_YOLU, "bedesten/madde_agaci", "bedesten/madde_getir"];
  const LISTE_NOTU = "madde kaynağın madde listesinden alındı; liste tam metinden eski olabilir (baskı tarihi 10/5/2023)";

  test("kaldırılmış madde listedeki eski metniyle dönmez: cevap tam metindendir, iki istekle; metindeki son değişikliğin günü söylenir (1512 m.157)", async () => {
    const d = await tarihDuzeni(kunyesi("KANUN", "1512"), "2023-05-10", [156, 157, 158], { dugum: LISTEDEKI_157, tam: NOTERLIK });
    const z = await tarihliOku(d, "tr://kanun/1512/m157");
    expect(z.belgeler[0]!.metin).toBe("Madde 157 – (Mülga:4/6/2025-7550/5 md.)");
    expect(d.bekci.sira).toEqual(TAM_YOLU);
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "auto_proceed"]);
    expect(z.sorgu_yorumu.notlar).toEqual(["adim: bedesten.mevzuat_ara tamam", "adim: bedesten.mevzuat_metni tamam", AYIKLAMA_NOTU, "madde_tr_uri: tr://kanun/1512/m157", "kanunun tam metnine işlenmiş son değişiklik 4/6/2025", "karar_dagilimi yok: arşiv kapalı; karar yok demek değildir", expect.stringContaining("tr://kanun/7550, sorgu: ")]);
  });

  test.each([
    ["tr://kanun/1512/m157", "KANUN", []],
    ["tr://khk/664/m157", "KHK", []],
    ["tr://cbk/177/m157", "CB_KARARNAME", []],
    ["tr://yonetmelik/46293/m157", "KKY", ["metin_eski_olabilir"]],
    ["tr://yonetmelik/2837/m157", "CB_YONETMELIK", ["metin_eski_olabilir"]],
    ["tr://teblig/24454/m157", "TEBLIGLER", ["metin_eski_olabilir"]],
  ])("%s (%s): tam metin yolunda uyarılar %j; listeden dönen metin her türde metin_eski_olabilir taşır, not baskı tarihini söyler", async (uri, kod, uyarilar) => {
    const kunye = kunyesi(kod, /[0-9]+/.exec(uri)![0]);
    const tam = await tarihDuzeni(kunye, "2023-05-10", [156, 157, 158], { dugum: LISTEDEKI_157, tam: NOTERLIK });
    const t = await tarihliOku(tam, uri);
    const yolu = (yol: readonly string[]): readonly string[] => (uyarilar.length === 0 ? yol : govlaBirlikte(yol));
    expect([t.belgeler[0]!.metin, t.uyari, birlikte(tam.bekci.sira)]).toEqual(["Madde 157 – (Mülga:4/6/2025-7550/5 md.)", uyarilar, yolu(TAM_YOLU)]);
    expect(t.sorgu_yorumu.notlar.join("\n")).not.toContain("madde listesinden");

    const yedek = await tarihDuzeni(kunye, "2023-05-10", [156, 157, 158], { dugum: LISTEDEKI_157 });
    const y = await tarihliOku(yedek, uri);
    expect([y.belgeler[0]!.metin, y.uyari, y.agent_action_hint, birlikte(yedek.bekci.sira)]).toEqual([LISTEDEKI_157, ["metin_eski_olabilir"], "proceed_with_caveat", yolu(YEDEK_YOLU)]);
    expect(y.sorgu_yorumu.notlar).toContain(LISTE_NOTU);
    expect(y.sorgu_yorumu.notlar.join("\n")).not.toContain("tam metninden ayıklandı");
  });

  test("liste tarih vermediyse notun ayracı düşer", async () => {
    const z = await tarihliOku(await tarihDuzeni(kunyesi("KANUN", "1512"), null, [157], { dugum: LISTEDEKI_157 }), "tr://kanun/1512/m157");
    expect(z.uyari).toEqual(["metin_eski_olabilir"]);
    expect(z.sorgu_yorumu.notlar).toContain("madde kaynağın madde listesinden alındı; liste tam metinden eski olabilir");
  });

  test.each<[string, string, string, string]>([
    ["tam metinde bulunamadı", NOTERLIK.replace("Madde 157 –", "Mdde 157 –"), "tamam", "madde Bedesten metninde bulunamadı"],
    [
      "tam metinde kanunun madde sırasına oturmuyor",
      ["Madde 1 – Bir.", "Madde 2 – İki.", "Madde 157 – Alıntı.", "Madde 3 – Üç.", "Madde 4 – Dört."].join("\n"),
      "tamam",
      "tam metindeki madde 157 verilmedi: kanunun kendi madde sırasına oturmuyor: metne eklenmiş başka bir düzenlemeye ait olabilir",
    ],
    ["tam metinde hiç madde başlığı tanınmadı", "NOTERLİK KANUNU\nBaşlıksız metin.", "ayristirma", "Bedesten metninde hiç madde başlığı tanınmadı: maddenin olup olmadığı söylenemez"],
    [
      "tam metin ayıklayıcının sınırını aştı",
      "Madde 1 - x\n".repeat(MADDE_AZAMI_BASLIK + 1) + NOTERLIK,
      "ayristirma",
      "Bedesten metninde madde başlığı sayısı ayıklayıcının sınırını aştı: madde bu sınırdan önce bulunamadı, olup olmadığı söylenemez",
    ],
  ])("madde %s: madde listesine bakılır, nedeni nottadır; tam metin ikinci kez istenmez", async (_ad, tam, adim, neden) => {
    const d = await tarihDuzeni(kunyesi("KANUN", "1512"), "2023-05-10", [156, 157, 158], { dugum: LISTEDEKI_157, tam });
    const z = await tarihliOku(d, "tr://kanun/1512/m157");
    expect([z.belgeler[0]?.metin, z.uyari, z.agent_action_hint]).toEqual([LISTEDEKI_157, ["metin_eski_olabilir"], "proceed_with_caveat"]);
    expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining([neden, LISTE_NOTU]));
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/tam metninden ayıklandı|tam metnine işlenmiş son değişiklik/); // dönen metin o değil
    expect(d.bekci.sira).toEqual(YEDEK_YOLU);
    expect(adimlar(z)).toEqual(["bedesten:tamam", `bedesten:${adim}`, "bedesten:tamam", "bedesten:tamam"]);
  });

  test.each<[string, number[] | "ikiz"]>([
    ["listede yok", [1, 2, 3, 4]],
    ["listede iki düğümde", "ikiz"],
  ])("madde sırasına oturmayan madde %s ise tam metindeki döner, eslesme_belirsiz ile", async (_ad, nolar) => {
    const tam = ["Madde 1 – Bir.", "Madde 2 – İki.", "Madde 157 – Alıntı.", "Madde 3 – Üç.", "Madde 4 – Dört."].join("\n");
    const d = await tarihDuzeni(kunyesi("KANUN", "1512"), "2023-05-10", nolar === "ikiz" ? [157, 157] : nolar, { dugum: LISTEDEKI_157, tam });
    const z = await tarihliOku(d, "tr://kanun/1512/m157");
    expect([z.belgeler[0]!.metin, z.uyari, z.agent_action_hint]).toEqual(["Madde 157 – Alıntı.", ["eslesme_belirsiz"], "proceed_with_caveat"]);
    expect(d.bekci.sira).toEqual([...TAM_YOLU, "bedesten/madde_agaci"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/madde listesinden|verilmedi/);
  });

  // Listenin maddesi kayıt olsaydı arşivden bugünün tarihiyle ve `metin_eski_olabilir` olmadan dönerdi.
  test("arşive ne gider: tam metin geldiyse kanunun tamamı, bir kez; listenin maddesi hiçbir zaman, onun yalnız hamı saklanır", async () => {
    const calistir = async (tam: string | undefined): Promise<[number, string[]]> => {
      const d = await tarihDuzeni(kunyesi("KANUN", "1512"), "2023-05-10", [156, 157, 158], { dugum: LISTEDEKI_157, ...(tam === undefined ? {} : { tam }) });
      const iletiler: string[] = [];
      (d.ctx.env as { ARSIV_KUYRUK?: unknown }).ARSIV_KUYRUK = { send: async (m: { tamlik: string }) => void iletiler.push(m.tamlik) };
      await tarihliOku(d, "tr://kanun/1512/m157");
      await d.arkaPlanBitti();
      return [d.r2.yazilanlar.size, iletiler];
    };
    expect(await calistir(NOTERLIK)).toEqual([1, ["tam"]]);
    expect(await calistir(undefined)).toEqual([1, []]);
    expect(await calistir(NOTERLIK.replace("Madde 157 –", "Mdde 157 –"))).toEqual([2, ["tam"]]);
  });
});

// ÖLÇÜLDÜ (2026-12-22): kaynak kurum yönetmeliklerini ve tebliğleri güncel tutmuyor. 20237 en son 13/5/2025'te yazılmış, 24/5/2025-32909 değişikliği metinde yok; 200713012'de de 7/10/2026-33393 yok.
// Kök tarihleri ölçülen değerlerdir.
describe("mevzuat_getir: metnin tarihi (F7)", () => {
  const SONRASI = "sonraki değişiklikler metinde yok. Güncel hâli için o günden sonrasını Resmî Gazete'de arayın";
  const tarihNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => /kaynak bu metni en son|tam metnine işlenmiş son değişiklik|ne zaman yazdığı bilinmiyor/.test(n));

  test.each([
    ["tr://yonetmelik/20237/m15", "KKY", "2025-05-13", "13/5/2025"],
    ["tr://yonetmelik/200713012/m5", "CB_YONETMELIK", "2026-05-07", "7/5/2026"],
    ["tr://yonetmelik/46278/m3", "UY", "2025-05-13", "13/5/2025"],
    ["tr://yonetmelik/20112226/m3", "YONETMELIK", "2025-05-13", "13/5/2025"],
    ["tr://teblig/24454/m5", "TEBLIGLER", "2023-03-02", "2/3/2023"],
  ])("%s (%s): metin_eski_olabilir; metin madde listesinden döndüyse notta kaynağın onu yazdığı gün", async (uri, kod, kok, gun) => {
    const [, no, madde] = /([0-9]+)\/m([0-9]+)$/.exec(uri)!;
    const metin = `MADDE ${madde} – (1) Sentetik madde.`;
    const d = await tarihDuzeni(kunyesi(kod, no!), kok, [1, Number(madde), 99], { dugum: metin });
    const z = await tarihliOku(d, uri);
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", ["metin_eski_olabilir"], "proceed_with_caveat"]);
    expect(tarihNotlari(z)).toEqual([`kaynak bu metni en son ${gun} günü yazmış: ${SONRASI}`]);
    expect(z.belgeler[0]!.metin).toBe(metin);
    expect(birlikte(d.bekci.sira)).toEqual(govlaBirlikte(DUGUM_YOLU));
  });

  // Değişiklik notlarının biçimi türe göredir; metindeki en yeni not başka maddede olabilir.
  test.each([
    ["tr://kanun/6100/m326", "KANUN", "(Değişik: 24/7/2026-7590/4 md.)", "24/7/2026"],
    ["tr://cbk/2/m3", "CB_KARARNAME", "(Değişik:RG-18/9/2026-33374-CK-201/1 md.)", "18/9/2026"],
    ["tr://khk/664/m3", "KHK", "(Mülga: 2/7/2018-KHK-703/84 md.)", "2/7/2018"],
  ])("%s (%s): kaynak güncel tutuyor, uyarı düşmez; metne işlenmiş son değişikliğin günü söylenir, bütün metin isteğinde de. Metin listedense listenin günü", async (uri, kod, degisiklik, gun) => {
    const [, no, madde] = /([0-9]+)\/m([0-9]+)$/.exec(uri)!;
    const tam = `MADDE 1 – ${degisiklik} (1) Birinci madde.\nMADDE ${madde} – (1) Sentetik madde.\nMADDE 999 – (1) Son madde.`;
    const kur = async (o: { dugum?: string; tam?: string }): Promise<Duzen> => tarihDuzeni(kunyesi(kod, no!), "2025-06-04", [1, Number(madde), 999], o);
    for (const adres of [uri, uri.replace(/\/m[0-9]+$/, "")]) {
      const z = await tarihliOku(await kur({ tam }), adres);
      expect([z.durum, z.uyari, z.agent_action_hint, tarihNotlari(z)], adres).toEqual(["sonuc_var", [], "auto_proceed", [`${kod === "KANUN" ? "kanunun" : "mevzuatın"} tam metnine işlenmiş son değişiklik ${gun}`]]);
    }
    const y = await tarihliOku(await kur({ dugum: `MADDE ${madde} – ${degisiklik} (1) Sentetik madde.` }), uri);
    expect([y.uyari, y.agent_action_hint, tarihNotlari(y)]).toEqual([["metin_eski_olabilir"], "proceed_with_caveat", []]); // düğümdeki not kanunun günü değildir
    expect(y.sorgu_yorumu.notlar).toContain("madde kaynağın madde listesinden alındı; liste tam metinden eski olabilir (baskı tarihi 4/6/2025)");
  });

  test("metinde değişiklik notu yoksa kanunda gün söylenmez", async () => {
    const z = await tarihliOku(await tarihDuzeni(kunyesi("KANUN", "6698"), "2025-06-04", [1, 2], { tam: "MADDE 1 – (1) Bir.\nMADDE 2 – (1) İki." }), "tr://kanun/6698/m1");
    expect([z.durum, z.uyari, tarihNotlari(z)]).toEqual(["sonuc_var", [], []]);
  });

  /** 24038'in ölçülen biçimi: ağaç boş, kökte tarih yok; değişikliği maddedeki not ve sondaki liste söyler. */
  const LISTELI_YONETMELIK = [
    "MADDE 7 – (1) Sentetik yedinci madde.",
    "MADDE 11 – (1) (Değişik:RG-28/4/2019-30758) Sentetik on birinci madde.",
    "MADDE 15 – (1) Bu Yönetmelik hükümlerini Başkan yürütür.",
    ...["Yönetmeliğin Yayımlandığı Resmî Gazete’nin", "Tarihi", "Sayısı", "28/10/2017", "30224"],
    ...["Yönetmelikte Değişiklik Yapan Yönetmeliklerin Yayımlandığı Resmî Gazetelerin", "Tarihi", "Sayısı", "1.", "28/4/2019", "30758", "2."],
  ].join("\n");

  test("24038: tarih tam metinden okunur, istenen maddede not olmasa da; bütün metin isteğinde de", async () => {
    for (const uri of ["tr://yonetmelik/24038/m7", "tr://yonetmelik/24038"]) {
      const d = await tarihDuzeni(kunyesi("KKY", "24038"), null, [], { tam: LISTELI_YONETMELIK });
      const z = await tarihliOku(d, uri);
      expect([z.durum, z.uyari, z.agent_action_hint], uri).toEqual(["sonuc_var", ["metin_eski_olabilir"], "proceed_with_caveat"]);
      expect(tarihNotlari(z), uri).toEqual([`mevzuatın tam metnine işlenmiş son değişiklik 28/4/2019 (RG 30758): ${SONRASI}`]);
      expect(birlikte(d.bekci.sira), uri).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni", "mevzuat_gov/metin"]);
    }
  });

  test.each<[string, number[]]>([
    ["harfli madde", [5, 6]],
    ["ağaç boş", []],
  ])("madde tam metinden ayıklandıysa gün de ondan okunur, listenin günü söylenmez (%s)", async (_ad, nolar) => {
    const tam = "MADDE 5 – (1) Beşinci madde.\nMADDE 5/A – (Ek:RG-10/8/2024-32628) (1) Eklenmiş madde.\nMADDE 6 – (1) Altıncı madde.";
    const z = await tarihliOku(await tarihDuzeni(kunyesi("KKY", "20237"), "2025-05-13", nolar, { tam }), "tr://yonetmelik/20237/m5-a");
    expect(z.belgeler[0]!.metin).toContain("Eklenmiş madde");
    expect(tarihNotlari(z)).toEqual([`mevzuatın tam metnine işlenmiş son değişiklik 10/8/2024 (RG 32628): ${SONRASI}`]);
  });

  test("metin mevzuat.gov.tr'den geldiyse Bedesten ağacının tarihi onun tarihi sayılmaz", async () => {
    const gov = "MADDE 3 – (1) (Değişik:RG-10/8/2024-32628) Üçüncü madde.\nMADDE 4 – (1) Dördüncü madde.";
    const kky = kunyesi("KKY", "20237");
    const y = await tarihliOku(await tarihDuzeni(kky, "2025-05-13", [3, 4], { gov: `${kky.ad}\n${gov}` }), "tr://yonetmelik/20237/m3");
    expect(y.uyari).toEqual(["bedesten_metin_servisi_yok", "metin_eski_olabilir"]);
    expect(tarihNotlari(y)).toEqual([`mevzuatın tam metnine işlenmiş son değişiklik 10/8/2024 (RG 32628): ${SONRASI}`]);
    const k = await tarihliOku(await tarihDuzeni(kunyesi("KANUN", "6100"), "2026-07-31", [3, 4], { gov }), "tr://kanun/6100/m3");
    expect([k.durum, k.uyari, tarihNotlari(k)]).toEqual(["sonuc_var", ["bedesten_metin_servisi_yok"], ["kanunun tam metnine işlenmiş son değişiklik 10/8/2024"]]);
  });

  test("ağaçta tarih yoksa düğümdeki not mevzuatın tarihi sayılmaz: bilinmiyor denir", async () => {
    const z = await tarihliOku(await tarihDuzeni(kunyesi("KKY", "20237"), null, [3, 4], { dugum: "MADDE 3 – (1) (Değişik:RG-10/8/2024-32628) Üçüncü madde." }), "tr://yonetmelik/20237/m3");
    expect(z.uyari).toEqual(["metin_eski_olabilir"]);
    expect(tarihNotlari(z)).toEqual(["kaynağın bu metni ne zaman yazdığı bilinmiyor: güncel hâlini Resmî Gazete'de arayın"]);
  });

  test("bugünden sonraki tarih yazım hatasıdır; bugün İstanbul günüdür", async () => {
    const tam = "MADDE 1 – (1) (Ek:RG-19/12/2026-33464) Bir.\n(2) (Ek:RG-20/12/2026-33465) İki.\n(3) (Ek:RG-21/12/2026-33466) Üç.";
    for (const [saat, son] of [
      [Date.UTC(2026, 11, 19, 20, 59), "19/12/2026 (RG 33464)"],
      [Date.UTC(2026, 11, 19, 21, 0), "20/12/2026 (RG 33465)"],
    ] as const) {
      const d = await tarihDuzeni(kunyesi("KKY", "20237"), null, [], { tam });
      d.saat.now = saat;
      expect(tarihNotlari(await tarihliOku(d, "tr://yonetmelik/20237"))).toEqual([`mevzuatın tam metnine işlenmiş son değişiklik ${son}: ${SONRASI}`]);
    }
  });

  test("türü sayısal ya da küçük harfli kodla gelen kayıtta da düşer; türü okunamayan kayıtta metin dönmez, uyarı da düşmez", async () => {
    const dugum = "MADDE 3 – (1) Sentetik madde.";
    for (const tur of ["7", "kky"]) {
      const z = await tarihliOku(await tarihDuzeni({ ...kunyesi("KKY", "20237"), tur }, "2025-05-13", [3, 4], { dugum }), "tr://yonetmelik/20237/m3");
      expect([z.durum, z.uyari], tur).toEqual(["sonuc_var", ["metin_eski_olabilir"]]);
    }
    const z = await tarihliOku(await tarihDuzeni({ ...kunyesi("KKY", "20237"), tur: "" }, "2025-05-13", [3, 4], { dugum }), "tr://yonetmelik/20237/m3");
    expect([z.durum, z.uyari, tarihNotlari(z)]).toEqual(["kaynak_erisilemedi", ["eslesme_belirsiz"], []]);
  });

  test("metin alınamadıysa tarihi de söylenmez", async () => {
    for (const [uri, kod] of [["tr://yonetmelik/20237/m3", "KKY"], ["tr://kanun/6100/m3", "KANUN"]] as const) {
      const z = await tarihliOku(await tarihDuzeni(kunyesi(kod, /[0-9]+/.exec(uri)![0]), "2025-05-13", [3, 4]), uri);
      expect([z.durum, tarihNotlari(z)], uri).toEqual(["kaynak_erisilemedi", []]);
      expect(z.uyari, uri).not.toContain("metin_eski_olabilir");
    }
  });

  test("yalnız gerekçe dönen devam sayfası mevzuat metni taşımaz: uyarı düşmez", async () => {
    const d = await tarihDuzeni({ ...kunyesi("KKY", "20237"), gerekce_id: "G1" }, "2025-05-13", [3, 4], { dugum: "MADDE 3 – (1) Sentetik madde." });
    const gerekceMetni = Array.from({ length: 60 }, (_, i) => `${i + 1}. gerekçe paragrafı: sentetik açıklama metni.`).join("\n\n");
    d.bekci.yanit("bedesten", "gerekce_getir", belgeYaniti(await belgeUret(gerekceMetni)));
    const ilk = await tarihliOku(d, "tr://yonetmelik/20237/m3", { gerekce: true, max_tokens: 200 });
    expect(ilk.uyari).toEqual(["metin_eski_olabilir"]);
    const imlec = ilk.belgeler.find((b) => b.rol === "gerekce")!.devam_imleci;
    const devami = await tarihliOku(d, "tr://yonetmelik/20237/m3", { gerekce: true, max_tokens: 200, devam_imleci: imlec });
    expect([devami.durum, devami.belgeler.map((b) => b.rol), devami.uyari, tarihNotlari(devami)]).toEqual(["sonuc_var", ["gerekce"], [], []]);
  });

  test("araç açıklaması söyler", () => {
    expect(MEVZUAT_GETIR_TANIMI.description).toMatch(/Yönetmelik ve tebliğ mevzuat\.gov\.tr'den, olmazsa Bedesten'den okunur: notta yazan günden sonrasını Resmî Gazete'de arayın.*uyari=metin_eski_olabilir/);
  });
});

// ===========================================================================================================================
// Gövdesi resim olan PDF, uçtan uca: PDF'i gerçek adaptör okur, zarfı gerçek araç kurar (yalnız ağ sahtedir). KVKK'nınki kurum-karari-kvkk.test.ts'tedir.
// ===========================================================================================================================

describe("gövdesi resim olan PDF, kaynaktan yanıta", () => {
  const RG_PDF = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219-2.pdf";
  /** Kaynağın yanıtını gerçek adaptör işlemine okutan bekçi. */
  const bedestenPdf = (pdf: Uint8Array) => adaptorden(bedestenAdaptoru, () => jsonYanit({ data: { content: Buffer.from(pdf).toString("base64"), mimeType: "application/pdf" }, metadata: { FMTY: "SUCCESS", FMTE: "" } }));

  const YOLLAR: readonly (readonly [string, (d: Duzen, pdf: Uint8Array) => Promise<Zarf>])[] = [
    [
      "Resmî Gazete kalemi",
      async (d, pdf) => {
        d.bekci
          .yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 2, { url: RG_PDF, resmi_link: RG_PDF, bicim: "pdf" })]))
          .yanit("resmi_gazete", "kalem_getir", adaptorden(resmiGazeteAdaptoru, () => bayt(pdf, 200, { "content-type": "application/pdf" })));
        return trKaynaginiOku("tr://rg/2026-12-19/2", d.ctx);
      },
    ],
    [
      "Bedesten kararı",
      async (d, pdf) => {
        await kunyeKaydet(d.ctx.env, [bedestenKunye("11")]);
        d.bekci.yanit("bedesten", "getir", bedestenPdf(pdf));
        return zarfOku(await kararGetirAraci({ kimlik: "bedesten:11", depth: "full" }, d.ctx));
      },
    ],
    [
      "Bedesten mevzuat metni",
      async (d, pdf) => {
        mevzuatDuzeni(d);
        d.bekci.yanit("bedesten", "mevzuat_metni", bedestenPdf(pdf));
        return zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full" }, d.ctx));
      },
    ],
  ];

  test.each(YOLLAR)("%s: satırlar kısmi ve uyarılı döner, resmî bağlantı durur, arşive kısmi gider", async (_ad, sor) => {
    const d = yeniDuzen();
    const iletiler = kuyrukTut(d);
    const z = await sor(d, govdesiResimPdf());
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain(GOVDE_RESIM_UYARISI);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.belgeler[0]!.metin).toContain("Karar Sayisi: 99999");
    expect(z.belgeler[0]!.kunye).toMatchObject({ tamlik: "kismi", resmi_link: expect.stringMatching(/^https:/) });
    expect(z.sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);
    await d.arkaPlanBitti();
    expect(iletiler.map((i) => i["tamlik"])).toEqual(["kismi"]);
  });

  test.each(YOLLAR)("%s: metni olan PDF'te hiçbiri yoktur, arşive tam gider", async (_ad, sor) => {
    const d = yeniDuzen();
    const iletiler = kuyrukTut(d);
    const z = await sor(d, pdfKur([{ metin: satirlar(4), resimler: [["Logo", 50, 790, 60, 40]] }], { Logo: { en: 300, boy: 200 } }));
    expect([z.durum, z.uyari, z.agent_action_hint]).toEqual(["sonuc_var", [], "auto_proceed"]);
    expect(z.belgeler[0]!.kunye).not.toHaveProperty("tamlik");
    expect(z.sorgu_yorumu.notlar).not.toContain(GOVDE_RESIM_NOTU);
    await d.arkaPlanBitti();
    expect(iletiler.map((i) => i["tamlik"])).toEqual(["tam"]);
  });

  test("gerekçe PDF'i: ana belge tamdır, gerekçe kısmi ve uyarılıdır", async () => {
    const d = yeniDuzen();
    mevzuatDuzeni(d, { kunye: { ...KUNYE_6698, gerekce_id: "G77" }, maddeGetir: belgeYaniti(await belgeUret("MADDE 5- (1) Beşinci madde.")) });
    d.bekci.yanit("bedesten", "gerekce_getir", bedestenPdf(govdesiResimPdf()));
    const z = zarfOku(await mevzuatGetir({ mevzuat_no: "6698", madde: "5", gerekce: true, depth: "full" }, d.ctx));
    expect(z.belgeler.map((b) => [b.rol, (b.kunye as { tamlik?: string }).tamlik])).toEqual([["ana", undefined], ["gerekce", "kismi"]]);
    expect(z.uyari).toContain(GOVDE_RESIM_UYARISI); // tek madde `metin_eski_olabilir` da taşır
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);
  });
});

// Ajan Resmî Gazete metnini araçla okur: MCP kaynağını (resource) alt ajanlar bilmiyor (28 Aralık 2026, canlı).
describe("mevzuat_getir: Resmî Gazete kalemi (tr://rg/…)", () => {
  const URI = "tr://rg/2026-12-19/2";
  const UZUN = Array.from({ length: 40 }, (_, i) => `MADDE ${i + 1} – Sentetik tebliğ hükmü ${"ayrıntı ".repeat(20)}`).join("\n");
  const kur = async (metin = "Sentetik tebliğ metni: yeniden değerleme oranı.") => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 1), rgKalemi("2026-12-19", 2)])).yanit("resmi_gazete", "kalem_getir", belgeYaniti(await belgeUret(metin)));
    return d;
  };

  test("metin gelir: kaynak yolu ile aynı zarf, aynı iki istek", async () => {
    const d = await kur();
    const z = zarfOku(await mevzuatGetir({ tr_uri: URI }, d.ctx));
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.metin).toContain("yeniden değerleme oranı");
    expect(z.belgeler[0]!.kunye).toMatchObject({ tip: "rg", kimlik: "rg:20261219-2" });
    expect(z.sorgu).toEqual({ tr_uri: URI, depth: "full", max_tokens: 8000 });
    expect(d.bekci.sira).toEqual(["resmi_gazete/fihrist", "resmi_gazete/kalem_getir"]);
    const kaynak = await kur();
    expect((await trKaynaginiOku(URI, kaynak.ctx)).belgeler).toEqual(z.belgeler);
  });

  test("mükerrer adres ve bölüm sürdürme kaynak yolunun kurallarıyla", async () => {
    const d = await kur(UZUN);
    const bir = zarfOku(await mevzuatGetir({ tr_uri: URI, max_tokens: 500 }, d.ctx));
    expect(bir.uyari).toContain("boyut_kirpildi");
    expect(bir.belgeler[0]!.kunye).toMatchObject({ sonraki_bolum: `${URI}/b2` });
    const iki = zarfOku(await mevzuatGetir({ tr_uri: `${URI}/b2`, max_tokens: 500 }, d.ctx));
    expect(iki.belgeler[0]!.metin).not.toBe(bir.belgeler[0]!.metin);
    expect(hataMetni(await mevzuatGetir({ tr_uri: `${URI}/b999`, max_tokens: 500 }, d.ctx))).toMatch(/son bölümün adresi/);
    const m = yeniDuzen();
    m.bekci
      .yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 3, { mukerrer: 1, kimlik: "rg:20261219M1-3", tr_uri: "tr://rg/2026-12-19/M1/3" })]))
      .yanit("resmi_gazete", "kalem_getir", belgeYaniti(await belgeUret("Mükerrer kalem metni.")));
    zarfOku(await mevzuatGetir({ tr_uri: "tr://rg/2026-12-19/M1/3" }, m.ctx));
    expect(m.bekci.kaynaga("resmi_gazete", "fihrist")[0]!.govde).toEqual({ gun: "2026-12-19", mukerrer: 1 });
  });

  test("sorgu özüt ister; uzun kalemde yalnız okunan bölüme bakıldığı söylenir", async () => {
    const d = await kur(UZUN);
    const z = zarfOku(await mevzuatGetir({ tr_uri: URI, sorgu: "tebliğ hükmü", max_tokens: 500 }, d.ctx));
    expect(z.sorgu).toMatchObject({ depth: "extract", sorgu: "tebliğ hükmü" });
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/yalnız bu bölüme/);
  });

  test.each([
    ["madde", { madde: "5" }],
    ["fikra", { fikra: 2 }],
    ["mevzuat_no", { mevzuat_no: "213" }],
    ["gerekce", { gerekce: true }],
    ["devam_imleci", { devam_imleci: "abc" }],
    ["nereden", { nereden: "arsiv" }],
  ])("anlamı olmayan alan sessizce yutulmaz: %s", async (alan, ek) => {
    const d = await kur();
    expect(hataMetni(await mevzuatGetir({ tr_uri: URI, ...ek }, d.ctx))).toContain(alan);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("nereden: canli zaten olandır; gelecekteki gün girdi hatasıdır", async () => {
    const d = await kur();
    expect(zarfOku(await mevzuatGetir({ tr_uri: URI, nereden: "canli" }, d.ctx)).durum).toBe("sonuc_var");
    const g = await kur();
    expect(hataMetni(await mevzuatGetir({ tr_uri: "tr://rg/2026-12-20/1" }, g.ctx))).toContain("tr_uri");
    expect(g.bekci.cagrilar).toEqual([]);
  });

  test("karar_getir rg adresinde mevzuat_getir'i gösterir", async () => {
    const d = yeniDuzen();
    expect(hataMetni(await kararGetirAraci({ tr_uri: URI }, d.ctx))).toContain("mevzuat_getir");
  });
});

describe("resmi_gazete_ara: metnin nasıl okunacağı", () => {
  test("kalem dönen sonuç bir notla mevzuat_getir'i gösterir", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-10", 1)]));
    const z = zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, d.ctx));
    expect(z.sorgu_yorumu.notlar).toContain("metin: mevzuat_getir(tr_uri) — sonuçtaki tr_uri aynen yazılır (ör. tr://rg/2026-12-10/1)");
    const bos = yeniDuzen();
    bos.bekci.yanit("resmi_gazete", "fihrist", hata("http_404"));
    expect(zarfOku(await resmiGazeteAra({ tarih: "2026-12-10" }, bos.ctx)).sorgu_yorumu.notlar.join("\n")).not.toContain("mevzuat_getir");
  });
});

// ===========================================================================================================================
// yanıt boyu: liste ve rapor araçları (Tur 33)
// ===========================================================================================================================

describe("hiçbir liste yanıtı 48.000 karakteri aşmaz; sığmayan sayılır", () => {
  const boyOlc = (s: CallToolResult): number => (s.content[0] as { text: string }).text.length;
  const UZUN_AD = "Sentetik ve çok uzun bir başlık sözü ".repeat(30);
  const notlari = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

  test("karar_ara, ictihat_ara: boyut 100 ile dev künyeler", async () => {
    const kunyeler = Array.from({ length: 100 }, (_, i) => yargitayKunye(`U${i}`, { daire: `9. Hukuk Dairesi ${UZUN_AD}`, esas_no: `2024/${i + 1}`, tr_uri: null }));
    for (const arac of [(d: Duzen) => kararAra({ metin: "kira", boyut: 100 }, d.ctx), (d: Duzen) => ictihatAra({ metin: "kira", mahkeme: "yargitay", boyut: 100 }, d.ctx)]) {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "ara", arama(kunyeler));
      const s = await arac(d);
      expect(boyOlc(s)).toBeLessThanOrEqual(48_000);
      const z = zarfOku(s);
      expect(z.uyari).toContain("yanit_kirpildi");
      expect(z.uyari).not.toContain("yanit_hedefi_asildi");
      expect(z.sonuclar.length).toBeGreaterThan(5);
      expect(notlari(z)).toContain(`ilk ${z.sonuclar.length} tanesi verildi, ${100 - z.sonuclar.length} öge verilmedi`);
    }
  });

  test("mevzuat_ara: dev adlar", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama(Array.from({ length: 20 }, (_, i) => bedestenMevzuat(`B${i}`, `${7000 + i}`, UZUN_AD.repeat(4)))));
    const s = await mevzuatAra({ ifade: "sentetik", boyut: 20 }, d.ctx);
    expect(boyOlc(s)).toBeLessThanOrEqual(48_000);
    const z = zarfOku(s);
    expect(notlari(z)).toContain("öge verilmedi");
  });

  test("resmi_gazete_ara: 14 günlük dev fihrist sayfa sayfa eksiksiz gelir", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", (i: CagriIstegi) => {
      const { gun } = i.govde as { gun: string };
      return arama(Array.from({ length: 30 }, (_, k) => rgKalemi(gun, k + 1, { baslik: `Kalem ${gun} ${k + 1} ${UZUN_AD.slice(0, 200)}` })));
    });
    const girdi = { tarih_bas: "2026-12-01", tarih_bit: "2026-12-14" };
    const gorulen = new Set<string>();
    let sayfa = 1;
    for (; sayfa <= 20; sayfa++) {
      const s = await resmiGazeteAra(sayfa === 1 ? girdi : { ...girdi, sayfa }, d.ctx);
      expect(boyOlc(s)).toBeLessThanOrEqual(48_000);
      const z = zarfOku(s);
      expect(z.uyari).not.toContain("yanit_hedefi_asildi");
      for (const o of z.sonuclar) gorulen.add((o as RGKalemi).kimlik);
      if (notlari(z).includes("(son sayfa)")) break;
      expect(notlari(z)).toContain(`sayfa=${sayfa + 1}`);
    }
    expect(sayfa).toBeGreaterThan(2);
    expect(gorulen.size).toBe(14 * 30);
    expect(hataMetni(await resmiGazeteAra({ ...girdi, sayfa: sayfa + 1 }, d.ctx))).toContain("sayfa:");
  });

  test("kunye_dogrula: 100 madde atfı", async () => {
    const d = yeniDuzen();
    const metin = Array.from({ length: 100 }, (_, i) => `MADDE ${i + 1}- (1) ${"Sentetik hüküm sözü uzun uzun sürer. ".repeat(40)}`).join("\n");
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("B1", "6098", "SENTETİK KANUN")])).yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(metin)));
    const atiflar = Array.from({ length: 100 }, (_, i) => ({ tur: "kanun" as const, no: "6098", madde: String(i + 1) }));
    const s = await kunyeDogrulaAraci({ atiflar }, d.ctx);
    expect(boyOlc(s)).toBeLessThanOrEqual(48_000);
    const z = zarfOku(s);
    expect(z.sonuclar.length).toBeLessThan(100);
    expect(notlari(z)).toContain(`atif_${z.sonuclar.length + 1} ve sonrasının sonucu yazılmadı`);
    expect(z.uyari).not.toContain("yanit_hedefi_asildi");
  });

  test("kunye_dogrula: metinden ayıklanıp düşen atıfların hepsi notta adıyla; uzayınca kısa künyeyle", async () => {
    const d = yeniDuzen();
    const kanun = Array.from({ length: 100 }, (_, i) => `MADDE ${i + 1}- (1) ${"Sentetik hüküm sözü uzun uzun sürer. ".repeat(40)}`).join("\n");
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("B1", "6098", "SENTETİK KANUN")])).yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(kanun)));
    const metin = Array.from({ length: 100 }, (_, i) => `6098 sayılı Türk Borçlar Kanunu'nun ${i + 1}. maddesi uygulanır.`).join("\n");
    const s = await kunyeDogrulaAraci({ metin }, d.ctx);
    expect(boyOlc(s)).toBeLessThanOrEqual(48_000);
    const z = zarfOku(s);
    const verilen = z.sonuclar.length;
    expect(verilen).toBeLessThan(100);
    const not = z.sorgu_yorumu.notlar.find((n) => n.startsWith("yanit_kirpildi"))!;
    expect(not).toContain(`atif_${verilen + 1} ve sonrasının sonucu yazılmadı`);
    const sayilan = [...not.matchAll(/«([^»]*)»/g)].map((m) => m[1]!);
    expect(sayilan[0]).toContain(`${verilen + 1}`);
    expect(sayilan.length).toBeGreaterThan(5);
    // Düşen hiçbir atıf adsız kalmaz (tur 42): sözü sığmayan kısa künyesiyle sayılır.
    const kisa = [...not.matchAll(/6098 m\.(\d+)/g)].map((m) => Number(m[1]));
    expect(sayilan.length + kisa.length).toBe(100 - verilen);
    expect(kisa.at(-1)).toBe(100);
    expect(not).not.toContain("atıf daha");
    expect(not).toContain("metnin kalan bölümünü ayrı bir çağrıda gönderin");
  });
});

describe("karar_ara: kurum ipucu (tur 36)", () => {
  const ilkNot = (z: Zarf): string => z.sorgu_yorumu.notlar[0] ?? "";
  const kur = (): Duzen => {
    const d = yeniDuzen({ manifestler: manifestler((m) => void ((m.kaynaklar as Record<string, unknown>)["tbb"] = { durum: "aktif" })) });
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")])).yanit("yargitay", "ara", arama([]));
    return d;
  };

  test("kurul konusunda notların başındadır", async () => {
    const z = zarfOku(await kararAra({ metin: "avukatın dosyayı takip etmemesi disiplin" }, kur().ctx));
    expect(ilkNot(z)).toContain('kurum_karari_ara(kurum:"tbb"');
  });

  test("olağan yargı konusunda, numarayla aramada ve 2. sayfada yazılmaz", async () => {
    for (const g of [{ metin: "kira tespit davası" }, { esas_no: "2024/1", metin: "avukat disiplin" }, { metin: "avukat disiplin", sayfa: 2 }]) {
      const z = zarfOku(await kararAra(g, kur().ctx));
      expect(z.sorgu_yorumu.notlar.join(" "), JSON.stringify(g)).not.toContain("kurum_karari_ara");
    }
  });
});

// ===========================================================================================================================
// Resmî Gazete'nin taranmış sayfaları resim olarak (Tur 36)
// ===========================================================================================================================

describe("mevzuat_getir: gövdesi resim olan Resmî Gazete kalemi", () => {
  const URI = "tr://rg/2026-12-19/2";
  const url = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219-2.pdf";
  const resimli = async (pdf: Uint8Array): Promise<Belge> => ({ ...(await govdesizBelge("Karar Sayisi: 99999")), ham_b64: Buffer.from(pdf).toString("base64"), ham_sha256: await sha256Hex(pdf) });
  const kur = (belge: Belge): Duzen => {
    const d = yeniDuzen();
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 2, { url, resmi_link: url, bicim: "pdf" })])).yanit("resmi_gazete", "kalem_getir", belgeYaniti(belge));
    return d;
  };
  const resimleri = (s: CallToolResult) => s.content.slice(1).map((c) => (c.type === "image" ? c.mimeType : c.type));

  test("yanıta en çok üç resim eklenir; zarf değişmez, base64 ona girmez; not kalanı nasıl isteyeceğini söyler", async () => {
    const s = await mevzuatGetir({ tr_uri: URI }, kur(await resimli(resimliKarar(Array(5).fill(JBIG2_RESMI)))).ctx);
    const z = zarfOku(s);
    expect(resimleri(s)).toEqual(["image/png", "image/png", "image/png"]);
    expect(JSON.stringify(s.structuredContent)).not.toContain((s.content[1] as { data: string }).data.slice(0, 40));
    expect([z.durum, z.uyari]).toEqual(["sonuc_var", [GOVDE_RESIM_UYARISI]]);
    expect(z.sorgu_yorumu.notlar).not.toContain(GOVDE_RESIM_NOTU);
    const not = z.sorgu_yorumu.notlar.join("\n");
    expect(not).toContain("3 resim (sayfa 1, 2, 3)");
    expect(not).toContain("resimden okuduğunuzu söyleyin");
    expect(not).toContain("resim=4");
  });

  test("resim alanı kalanını getirir", async () => {
    const s = await mevzuatGetir({ tr_uri: URI, resim: 4 }, kur(await resimli(resimliKarar(Array(5).fill(JBIG2_RESMI)))).ctx);
    expect(resimleri(s)).toEqual(["image/png", "image/png"]);
    expect(zarfOku(s).sorgu_yorumu.notlar.join("\n")).not.toContain("resim=");
  });

  test("resim alanı yalnız Resmî Gazete kaleminde geçerlidir", async () => {
    const d = yeniDuzen();
    expect(hataMetni(await mevzuatGetir({ mevzuat_no: "6698", resim: 2 }, d.ctx))).toContain("resim: yalnız Resmî Gazete");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("tr:// kaynağı ve skeleton resim eklemez; bugünkü not kalır", async () => {
    const belge = await resimli(resimliKarar([JBIG2_RESMI]));
    expect((await trKaynaginiOku(URI, kur(belge).ctx)).sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);
    const s = await mevzuatGetir({ tr_uri: URI, depth: "skeleton" }, kur(belge).ctx);
    expect(resimleri(s)).toEqual([]);
    expect(zarfOku(s).sorgu_yorumu.notlar).toContain(GOVDE_RESIM_NOTU);
  });

  test("resim çıkarılamazsa metin yanıtı düşmez, neden söylenir ve günlüğe yalnız sabit kod yazılır", async () => {
    for (const [belge, neden] of [[await govdesizBelge("Karar Sayisi: 99999"), "resim çıkarılamadı (resim_hatasi)"], [{ ...(await govdesizBelge("Karar Sayisi: 99999")), ham_b64: null }, "2 MB'tan büyük"]] as const) {
      errSpy.mockClear();
      const s = await mevzuatGetir({ tr_uri: URI }, kur(belge).ctx);
      expect(resimleri(s)).toEqual([]);
      const notlar = zarfOku(s).sorgu_yorumu.notlar;
      expect(notlar).toContain(GOVDE_RESIM_NOTU);
      expect(notlar.join()).toContain(neden);
      const gunluk = errSpy.mock.calls.map((c) => String(c[0])).filter((c) => c.includes("resim_hatasi"));
      expect(gunluk.length).toBe(belge.ham_b64 === null ? 0 : 1);
      for (const satir of gunluk) expect(Object.keys(JSON.parse(satir)).sort()).toEqual(["olay", "zaman"]);
    }
  });

  test("araç bütçesi bittiyse resme girişilmez ve söylenir", async () => {
    const d = kur(await resimli(resimliKarar([JBIG2_RESMI])));
    d.ctx.sonAn = d.saat.now + 1_000;
    const s = await mevzuatGetir({ tr_uri: URI }, d.ctx);
    expect(resimleri(s)).toEqual([]);
    expect(zarfOku(s).sorgu_yorumu.notlar.join()).toContain("süre yetmedi");
  });

  test("metin katmanı olmayan kalem resimle gelir, yer tutucu metin arşive yazılmaz", async () => {
    const d = kur(await resimli(resimliKarar([JBIG2_RESMI])).then((b) => ({ ...b, metin: "[Metin katmanı yok: sayfalar resimdir]" })));
    const s = await mevzuatGetir({ tr_uri: URI }, d.ctx);
    expect(resimleri(s)).toEqual(["image/png"]);
    await d.arkaPlanBitti();
    expect(d.r2.yazilanlar.size).toBe(0);
  });

  test("başka kaynağın resimli belgesi resim vermez (ad gizlenemez): resim yalnız Resmî Gazete okuyucusundadır", async () => {
    const d = yeniDuzen();
    const belge = await resimli(resimliKarar([JBIG2_RESMI]));
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("1")])).yanit("bedesten", "getir", belgeYaniti(belge));
    const s = await kararGetirAraci({ kimlik: "bedesten:1", depth: "full" }, d.ctx);
    expect(s.content.map((c) => c.type)).toEqual(["text"]);
    const kok = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
    const kullanan = (readdirSync(kok, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && readFileSync(join(kok, f), "utf-8").includes("resimModulu"));
    expect(kullanan.map((f) => f.replaceAll("\\", "/")).sort()).toEqual(["araclar/resmi-gazete.ts", "resim-yukle.ts"]);
  });
});

describe("Resmî Gazete kaleminin ekleri", () => {
  const URI = "tr://rg/2026-12-19/2";
  const HTM = "https://www.resmigazete.gov.tr/eskiler/2026/12/20261219-2.htm";
  const SAYFA =
    '<link rel="File-List" href="20261219-2_dosyalar/filelist.xml"><link href="Sablon_dosyalar/themedata.thmx"><p>T.C. RESMÎ GAZETE sentetik tebliğ</p><p><a href="20261219-2-1.pdf">Eki için tıklayınız.</a></p>' +
    '<a href="20261219-3-1.pdf">başka kalemin eki</a><a href="https://kotu.example/eskiler/2026/12/20261219-2-2.pdf">dış</a><a href="../11/20261219-2-3.pdf">başka klasör</a>';
  const sayfaBelgesi = async (html: string): Promise<Belge> => ({ ...(await belgeUret("T.C. RESMÎ GAZETE sentetik tebliğ. Eki için tıklayınız.")), ham_b64: Buffer.from(html, "latin1").toString("base64") });
  const fihristli = (d: Duzen, getir: (url: string) => CagriSonucu): Duzen => {
    d.bekci.yanit("resmi_gazete", "fihrist", arama([rgKalemi("2026-12-19", 2)])).yanit("resmi_gazete", "kalem_getir", ((istek: CagriIstegi) => getir((istek.govde as { url: string }).url)) as never);
    return d;
  };
  const adresler = (d: Duzen): string[] => d.bekci.kaynaga("resmi_gazete", "kalem_getir").map((c) => (c.govde as { url: string }).url);

  test("not ekin adresini söyler; Word artığı, başka kalem, dış site ve başka klasör ek sayılmaz", async () => {
    const belge = await sayfaBelgesi(SAYFA);
    const d = fihristli(yeniDuzen(), () => belgeYaniti(belge));
    const z = zarfOku(await mevzuatGetir({ tr_uri: URI }, d.ctx));
    expect(z.sorgu_yorumu.notlar).toContain(`ekler: ${URI}/ek1 (PDF); mevzuat_getir(tr_uri) ile açılır`);
  });

  test("ek önbellekteki künyeyle tek istekte açılır; künyesi kalemindir ve ek olduğunu söyler; arşive ayrı yazılmaz", async () => {
    const d = yeniDuzen();
    await kunyeKaydet(d.ctx.env, [rgKalemi("2026-12-19", 2)]);
    const ek = { ...(await belgeUret("Sentetik ücret çizelgesi.")), mime: "application/pdf" };
    fihristli(d, () => belgeYaniti(ek));
    const z = zarfOku(await mevzuatGetir({ tr_uri: `${URI}/ek1` }, d.ctx));
    expect([z.durum, z.belgeler[0]!.metin]).toEqual(["sonuc_var", "Sentetik ücret çizelgesi."]);
    expect(d.bekci.sira).toEqual(["resmi_gazete/kalem_getir"]);
    expect(adresler(d)).toEqual([HTM.replace(".htm", "-1.pdf")]);
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: "rg:20261219-2", baslik: "Kalem 2 (ek 1: bu kalemin eki)", resmi_link: HTM.replace(".htm", "-1.pdf"), tr_uri: `${URI}/ek1` });
    await d.arkaPlanBitti();
    expect(d.r2.yazilanlar.size).toBe(0);
  });

  test("PDF yoksa (404) aynı adın HTM'i açılır; ikisi de yoksa sonuç yok", async () => {
    const ek = await belgeUret("Sentetik HTM ek.");
    const d = fihristli(yeniDuzen(), (url) => (url.endsWith(".pdf") ? hata("http_404") : belgeYaniti(ek)));
    const z = await trKaynaginiOku(`${URI}/ek2`, d.ctx);
    expect([z.durum, z.belgeler[0]!.metin]).toEqual(["sonuc_var", "Sentetik HTM ek."]);
    expect(adresler(d)).toEqual([HTM.replace(".htm", "-2.pdf"), HTM.replace(".htm", "-2.htm")]);
    expect(z.belgeler[0]!.kunye).toMatchObject({ resmi_link: HTM.replace(".htm", "-2.htm") });

    const yok = await trKaynaginiOku(`${URI}/ek3`, fihristli(yeniDuzen(), () => hata("http_404")).ctx);
    expect([yok.durum, yok.belgeler]).toEqual(["sonuc_yok", []]);
    expect(yok.sorgu_yorumu.notlar).toContain("bu kalemde ek 3 bulunamadı (PDF ve HTM 404); eklerin adresleri kalem metninin notundadır");
  });

  test("uzun ek bölüm bölüm okunur ve bölüm adresi eki taşır", async () => {
    const uzun = await belgeUret(Array.from({ length: 2000 }, (_, i) => `${i}. satır sentetik çizelge`).join("\n"));
    const d = fihristli(yeniDuzen(), () => belgeYaniti(uzun));
    const z = zarfOku(await mevzuatGetir({ tr_uri: `${URI}/ek1`, max_tokens: 2000 }, d.ctx));
    expect((z.belgeler[0]!.kunye as RGKalemi).sonraki_bolum).toBe(`${URI}/ek1/b2`);
    expect(zarfOku(await mevzuatGetir({ tr_uri: `${URI}/ek1/b2`, max_tokens: 2000 }, d.ctx)).durum).toBe("sonuc_var");
  });

  test("taranmış ekin sayfaları resim olarak gelir", async () => {
    const belge: Belge = { ...(await govdesizBelge("[Metin katmanı yok: sayfalar resimdir]")), ham_b64: Buffer.from(resimliKarar([JBIG2_RESMI])).toString("base64") };
    const s = await mevzuatGetir({ tr_uri: `${URI}/ek1` }, fihristli(yeniDuzen(), () => belgeYaniti(belge)).ctx);
    expect(s.content.map((c) => c.type)).toEqual(["text", "image"]);
  });

  test("Bedesten kopyası «Eki için tıklayınız» ile bitiyorsa not Resmî Gazete'ye yönlendirir", async () => {
    const getir = async (metin: string, rg_tarihi: string | null): Promise<string[]> => {
      const d = yeniDuzen();
      mevzuatDuzeni(d, { kunye: { ...KUNYE_6698, rg_tarihi } });
      d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(metin)));
      return zarfOku(await mevzuatGetir({ mevzuat_no: "6698", depth: "full" }, d.ctx)).sorgu_yorumu.notlar;
    };
    const not = 'ek bu kopyada yok; resmi_gazete_ara(tarih:"2016-04-07") ile Resmî Gazete kalemini açın';
    expect(await getir("MADDE 1- (1) Ücretler ektedir.\n\nEki için tıklayınız.\n", "2016-04-07")).toContain(not);
    expect(await getir("Eki için tıklayınız.\nMADDE 1- (1) Sonra metin sürüyor.", "2016-04-07")).not.toContain(not);
    expect((await getir("Eki için tıklayınız", null)).join()).not.toContain("ek bu kopyada yok");
  });
});
