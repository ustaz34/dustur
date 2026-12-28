// `kunyeDogrulaDetay`: tutmayan atıfta aday aranabilir mi (`adayAranir`, `esasDenetlenemedi`), hangi atıf yarım kaldı (`yarimKalan`), kaynak hangi kararı içermeyebilir (`kapsamEksik`), hükmü hangi not açıklıyor
// (`hukumNotu`), temiz görünen hangi hüküm notu okunmadan kullanılamaz (`ihtiyat`), hangi kanuna bakıldı (`bakilanKanunlar`).
//
// Düz Node, ağ yok: bekçi, saat, KV ve arşivin iki D1'i sahtedir; künyeler ve kanun metinleri sentetiktir. İşaret OLUMLU listedir: yanlış konursa ajana gerçek kararın yerine başka karar önerilir. Bu yüzden
// testlerin çoğu işaretin KONMADIĞI yolları sayar.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { arsivdenKararNoylaKunye } from "../../src/arsiv/kunye-kolu";
import { daireNormal } from "../../src/arsiv/soguk";
import type { SogukKunye } from "../../src/arsiv/tipler";
import type { Atif, KararAtfi } from "../../src/atif-ayikla";
import type { BekciDurumu, CagriIstegi, Saat } from "../../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../../src/federasyon";
import { kunyeDogrula, kunyeDogrulaDetay } from "../../src/kunye-dogrula";
import { sha256Hex } from "../../src/ozet";
import type { CagriSonucu, DogrulamaSonucu, Kunye, MevzuatKunye, Sebep, Sonuc } from "../../src/tipler";
import { slug } from "../../src/tr-uri";
import { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";

// --- sahteler ----------------------------------------------------------------------------------------------------------------

/** 2026-12-19 12:00 İstanbul. Zaman yalnız test ilerletince geçer. */
class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 19, 9, 0, 0);
  private bekleyenler: { hedef: number; coz: () => void }[] = [];
  simdi(): number {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      const kayit = { hedef: this.now + ms, coz };
      this.bekleyenler.push(kayit);
      iptal?.addEventListener("abort", () => ((this.bekleyenler = this.bekleyenler.filter((b) => b !== kayit)), coz()), { once: true });
    });
  }
  ilerle(ms: number): void {
    this.now += ms;
    const hazir = this.bekleyenler.filter((b) => b.hedef <= this.now);
    this.bekleyenler = this.bekleyenler.filter((b) => b.hedef > this.now);
    for (const b of hazir) b.coz();
  }
}

type Yanitlayici = (istek: CagriIstegi) => CagriSonucu | Promise<CagriSonucu>;

class SahteBekci {
  durumu: BekciDurumu = { devre: "kapali", son_kanarya: {} };
  private yanitlar = new Map<string, Yanitlayici>();
  yanit(ne: string, y: Yanitlayici | CagriSonucu): this {
    this.yanitlar.set(ne, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = () => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => (this.yanitlar.get(`${istek.kaynak}/${istek.islem}`) ?? (() => arama([])))(istek),
    durum: async (): Promise<BekciDurumu> => this.durumu,
  });
}

class SahteKV {
  private depo = new Map<string, { deger: string; metadata: unknown }>();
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

type Duzen = { ctx: FederasyonBaglami; bekci: SahteBekci; saat: SahteSaat };

/** Yargıtay REST kapalıdır (canlıdaki durum): kararı yalnız Bedesten taşır. */
function duzen(): Duzen {
  const manifestler = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { durum: string }> };
  manifestler.kaynaklar["yargitay"]!.durum = "kapali";
  const [bekci, saat] = [new SahteBekci(), new SahteSaat()];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: new SahteKV() as unknown as KVNamespace, HAM: { head: async () => null, put: async () => ({}) } as unknown as R2Bucket },
    manifestler: manifestler as unknown as FederasyonManifestleri,
    bekci: bekci.ucu,
    saat,
    arkaPlan: () => undefined,
    arsiv: null,
  };
  return { ctx, bekci, saat };
}

const arama = (ogeler: Sonuc[], uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
async function belge(metin: string): Promise<CagriSonucu> {
  const ham = new TextEncoder().encode(metin);
  return { tamam: true, veri: { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] } };
}
const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;

// --- kararlar ----------------------------------------------------------------------------------------------------------------

type Kayit = { mahkeme: KararAtfi["mahkeme"]; daire: string; esas: string; karar: string; tarih: string | null };
/** 9. HD, E. 2024/6327, K. 2025/700: kaynağın tam içerdiği döneme ait. */
const KAYIT: Kayit = { mahkeme: "Yargıtay", daire: "9. Hukuk Dairesi", esas: "2024/6327", karar: "2025/700", tarih: "2025-06-03" };

const linki = (k: Kayit): string => `https://bedesten.invalid/ictihat/${slug(k.daire)}-${k.esas}-${k.karar}`;
const kunyesi = (k: Kayit): Kunye => ({
  tip: "karar",
  kaynak: "bedesten",
  kimlik: `bedesten:${slug(k.daire)}_${k.esas.replace("/", "_")}_${k.karar.replace("/", "_")}_${k.tarih ?? ""}`,
  tur: k.mahkeme === "Yargıtay" ? "YARGITAYKARARI" : "DANISTAYKARAR",
  mahkeme: k.mahkeme,
  daire: k.daire,
  esas_no: k.esas,
  karar_no: k.karar,
  karar_tarihi: k.tarih,
  resmi_link: linki(k),
  tr_uri: null,
  ilk_derece_kaynagi: null,
  alt_mahkeme: null,
  es_kimlikler: [],
  ...AYRILMIS,
});
const atifi = (k: Kayit, o: Partial<KararAtfi> = {}): KararAtfi => ({ tur: "karar", mahkeme: k.mahkeme, daire: k.daire, esas_no: k.esas, karar_no: k.karar, ...o });
/** Kaynakta hiç karşılığı olmayan atıf. */
const UYDURMA = atifi(KAYIT, { esas_no: "2023/7741", karar_no: "2024/9155" });

/** Bedesten yalnız bu kararları taşır; esas ve karar numarasını sunucuda süzer. */
function kararlar(d: Duzen, ...kayitlar: Kayit[]): Duzen {
  const uyar = (no: string, yil?: number, sira?: number): boolean => yil === undefined || no === `${yil}/${sira}`;
  d.bekci.yanit("bedesten/ara", ({ govde }) => {
    const g = govde as { esas_yil?: number; esas_sira?: number; karar_yil?: number; karar_sira?: number; turler?: string[] };
    const hit = kayitlar.map(kunyesi).filter((k) => g.turler?.includes(k.tur) !== false && uyar(k.esas_no, g.esas_yil, g.esas_sira) && uyar(k.karar_no!, g.karar_yil, g.karar_sira));
    return arama(hit);
  });
  return d;
}

// --- arşiv -------------------------------------------------------------------------------------------------------------------

type ArsivAyari = {
  /** Sıcak katmanda tam künye aranırken. */
  kunyeSorulunca?: () => void;
  /** Karar numarasının sahibini soran sorgu (`kunye_daire_karar`) çalışırken; fırlatırsa D1 hatasıdır. */
  sahipSorulunca?: () => void | Promise<never>;
  /** Arşivin sınır günü; `null`: arşivde Yargıtay kararı yok, `"hata"`: okunamıyor. */
  sonGun?: string | null;
  /** Kaçıncı büyük okumadan sonra aylık kota dolar. */
  kotaBiter?: number;
  /** Kaçıncı büyük okumadan sonra çağrının okuma payı biter. */
  payBiter?: number;
};
/** Sıcak katmanı boş, soğuk dizininde yalnız `kayitlar` olan arşiv. */
function arsivle(d: Duzen, kayitlar: readonly Kayit[], o: ArsivAyari = {}): Duzen {
  const satirlar = kayitlar.map((k, i): SogukKunye & { normal: string } => ({
    corpus_id: `yargitay:${9000 + i}`,
    source: k.mahkeme === "Yargıtay" ? "yargitay" : "danistay",
    daire: k.daire,
    esas_no: k.esas,
    karar_no: k.karar,
    karar_tarihi: k.tarih,
    metin_uzunlugu: 100,
    maskeli_sayisi: 0,
    paket: "yok",
    ofset: 0,
    uzunluk: 10,
    raw_sha256: "a".repeat(64),
    normal: daireNormal(k.daire),
  }));
  let [kota, pay] = [0, 0];
  const deyim = (all: (bag: unknown[]) => Promise<unknown>) => {
    let bag: unknown[] = [];
    const s = { bind: (...b: unknown[]) => ((bag = b), s), all: () => all(bag), run: async () => ({}) };
    return s;
  };
  const sicak = {
    prepare: (sql: string) =>
      deyim(async () => {
        if (sql.includes("FROM belge")) o.kunyeSorulunca?.();
        return { results: [] };
      }),
    batch: async () => [{}, {}, { meta: { changes: o.kotaBiter !== undefined && kota++ >= o.kotaBiter ? 0 : 1 } }],
  };
  const soguk = {
    prepare: (sql: string) =>
      deyim(async (bag) => {
        if (sql.startsWith("SELECT karar_tarihi FROM kunye ")) {
          const { sonGun = "2021-11-02" } = o;
          if (sonGun === "hata") throw new Error("D1");
          return { results: sonGun === null ? [] : [{ karar_tarihi: sonGun }], meta: { rows_read: 1 } };
        }
        const sahip = sql.includes("INDEXED BY kunye_daire_karar");
        if (sahip) await o.sahipSorulunca?.();
        const results = satirlar.filter((k) => bag.includes(k.normal) && bag.includes(k.source) && bag.includes(k.karar_no) && (sahip || bag.includes(k.esas_no)));
        return { results, meta: { rows_read: results.length } };
      }),
  };
  const okumaPayi = o.payBiter === undefined ? {} : { okumaPayi: { ayir: () => pay++ < o.payBiter!, uzlastir: () => undefined } };
  return { ...d, ctx: { ...d.ctx, arsiv: { env: { ARSIV_SICAK: sicak, ARSIV_SOGUK: soguk }, saat: () => new Date(d.saat.now), ...okumaPayi } as unknown as ArsivBaglami } };
}

// --- kanunlar ----------------------------------------------------------------------------------------------------------------

type Kanun = { kunye: MevzuatKunye; agac: string[] | CagriSonucu; metin: string | CagriSonucu };
const mevzuat = (id: string, no: string, ad: string, o: Partial<MevzuatKunye> = {}): MevzuatKunye => ({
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
  resmi_link: `https://mevzuat.invalid/mevzuat/${id}`,
  tr_uri: `tr://kanun/${no}`,
  ...AYRILMIS,
  ...o,
});
const maddeler = (...nolar: string[]): string => nolar.map((no) => `MADDE ${no} – Sentetik hüküm.`).join("\n\n");
/** Son maddesi 6 olan yürürlükteki kanun. */
const KANUN: Kanun = { kunye: mevzuat("K1", "6698", "Sentetik Kanun"), agac: ["4", "5", "6"], metin: maddeler("4", "5", "6") };
const MULGA_KUNYE = { tur: "MULGA", rg_tarihi: null, tr_uri: null } as const;
/** Yürürlükten kaldırılmış kanun. */
const MULGA_KANUN: Kanun = { kunye: mevzuat("K2", "818", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", MULGA_KUNYE), agac: ["1", "2"], metin: "Madde 1 – Sentetik hüküm.\nMadde 2 – Sentetik hüküm." };
const madde = (no: string, kanun = "6698", o: { fikra?: number } = {}): Atif => ({ tur: "kanun", no: kanun, madde: no, ...o });

function kanunlar(d: Duzen, ...liste: Kanun[]): Duzen {
  const kanunu = ({ govde }: CagriIstegi): Kanun => liste.find((k) => k.kunye.kimlik === `bedesten_mevzuat:${(govde as { mevzuat_id: string }).mevzuat_id}`)!;
  d.bekci
    .yanit("bedesten/mevzuat_ara", ({ govde }) => arama(liste.map((k) => k.kunye).filter((k) => k.mevzuat_no === (govde as { mevzuat_no: string }).mevzuat_no)))
    .yanit("bedesten/madde_agaci", (istek) => {
      const { agac } = kanunu(istek);
      return Array.isArray(agac) ? arama(agac.map((no) => ({ tip: "madde_dugumu", madde_id: `m${no}`, madde_no: no, baslik: `Madde No: ${no}`, cocuklar: [], ...AYRILMIS }))) : agac;
    })
    .yanit("bedesten/mevzuat_metni", async (istek) => {
      const { metin } = kanunu(istek);
      return typeof metin === "string" ? belge(metin) : metin;
    });
  return d;
}

// --- soru --------------------------------------------------------------------------------------------------------------------

type Detay = Awaited<ReturnType<typeof kunyeDogrulaDetay>>;
type IcBilgi = Parameters<typeof kunyeDogrulaDetay>[2];
const sor = async (d: Duzen, ...atiflar: Atif[]): Promise<Detay> => {
  const detay = await kunyeDogrulaDetay(d.ctx, { atiflar });
  Zarf.parse(detay.zarf);
  return detay;
};
const sonucu = ({ zarf }: Detay, i = 0): DogrulamaSonucu => zarf.sonuclar[i] as DogrulamaSonucu;
const hukmu = (r: Detay, i = 0): unknown[] => [sonucu(r, i).var, sonucu(r, i).kunye_eslesir, sonucu(r, i).hata_kodu];
const isaretler = (r: Detay): number[] => [...r.adayAranir];
const notlari = ({ zarf }: Detay): string => zarf.sorgu_yorumu.notlar.join("\n");

const YOK = [false, "bilinmiyor", "bulunamadi"];
const UYUSMAZ = [true, false, "kunye_uyusmaz"];

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ağ erişimi yasak"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

// ===========================================================================================================================
// Aday aranır
// ===========================================================================================================================

describe("işaretlenen atıf", () => {
  test("son_maddeyi_asan_numara_isaretlenir", async () => {
    const r = await sor(kanunlar(duzen(), KANUN), madde("7"), madde("63"));
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([YOK, YOK]);
    expect(isaretler(r)).toEqual([0, 1]);
  });

  test("aralikta_olmayan_madde_isaretlenmez", async () => {
    // Numara son maddeden küçük: ek, harfli ya da numarası kaynakta bozuk bir madde olabilir. Var olan madde de işaretsizdir.
    const r = await sor(kanunlar(duzen(), KANUN), madde("3"), madde("5"), madde("5/A"), madde("ek 9"));
    expect([0, 1, 2, 3].map((i) => sonucu(r, i).var)).toEqual(["bilinmiyor", true, "bilinmiyor", "bilinmiyor"]);
    expect(isaretler(r)).toEqual([]);
  });

  test("kapsami_tam_yilda_olmayan_yargitay_karari_isaretlenir", async () => {
    for (const d of [kararlar(duzen()), arsivle(kararlar(duzen()), [])]) {
      const r = await sor(d, UYDURMA);
      expect(hukmu(r)).toEqual(YOK);
      expect(isaretler(r)).toEqual([0]);
    }
  });

  test("uzak_baska_karar_isaretlenir", async () => {
    for (const d of [kararlar(duzen(), KAYIT), arsivle(kararlar(duzen(), KAYIT), [])]) {
      const r = await sor(d, atifi(KAYIT, { karar_no: "2025/9155" }));
      expect(hukmu(r)).toEqual(UYUSMAZ);
      expect(isaretler(r)).toEqual([0]);
    }
  });

  test("karar numarasının arşivdeki sahibi uzak bir esassa işaret durur: uydurma numara da gerçek bir karara denk gelir", async () => {
    const sahibi = { ...KAYIT, esas: "2019/44", karar: "2024/9155" };
    const r = await sor(arsivle(kararlar(duzen(), KAYIT), [sahibi]), UYDURMA, atifi(KAYIT, { karar_no: "2024/9155" }));
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([YOK, UYUSMAZ]);
    expect(isaretler(r)).toEqual([0, 1]);
  });

  test("isaret_girdi_sirasina_gore", async () => {
    // İşleme sırası girdi sırası değildir: önce kararların arşivi, sonra kanunlar, en son canlı karar araması.
    const d = kanunlar(kararlar(duzen(), KAYIT), KANUN);
    const r = await sor(d, madde("5"), UYDURMA, madde("63"), atifi(KAYIT), atifi(KAYIT, { karar_no: "2025/9155" }), madde("3"));
    expect([0, 1, 2, 3, 4, 5].map((i) => sonucu(r, i).var)).toEqual([true, false, false, true, true, "bilinmiyor"]);
    expect(isaretler(r)).toEqual([1, 2, 4]);
  });

  test("isaret_girdi_sirasina_gore: bütün kümeler girdi sırasıyla gezilir", async () => {
    const danistay = atifi({ ...KAYIT, mahkeme: "Danıştay", daire: "6. Daire" });
    const r = await sor(kanunlar(arsivle(kararlar(duzen()), [], { payBiter: 4 }), KANUN, IPTALLI_818), { ...UYDURMA, alinti: "kira bedelinin tespiti" }, madde("5", "818"), danistay, madde("63"), UYDURMA, madde("5"), { ...danistay, esas_no: "2024/1" }, madde("5", "818"));
    for (const [ad, sira] of Object.entries({ aday: [...r.adayAranir], yarim: [...r.yarimKalan.keys()], kapsam: [...r.kapsamEksik], ihtiyat: [...r.ihtiyat], kanun: [...r.bakilanKanunlar.keys()] })) {
      expect(sira.length, ad).toBeGreaterThan(0);
      expect(sira, ad).toEqual(sira.toSorted((a, b) => a - b));
    }
    expect([...r.ihtiyat]).toEqual([1, 7]);
  });
});

// ===========================================================================================================================
// Aday aranmaz
// ===========================================================================================================================

describe("işaretlenmeyen atıf", () => {
  test("yakin_karar_no_isaretlenmez", async () => {
    for (const karar_no of ["2025/701", "2025/70", "2025/7000", "2025/070"]) {
      const r = await sor(kararlar(duzen(), KAYIT), atifi(KAYIT, { karar_no }));
      expect(isaretler(r), karar_no).toEqual([]);
      if (karar_no !== "2025/070") expect(notlari(r), karar_no).toContain("bir yazım hatası kadar yakın");
    }
    // Yakın kayıt aynı esasın ikinci kararı da olabilir.
    const r = await sor(kararlar(duzen(), KAYIT, { ...KAYIT, karar: "2025/9156" }), atifi(KAYIT, { karar_no: "2025/9155" }));
    expect([hukmu(r), isaretler(r)]).toEqual([UYUSMAZ, []]);
  });

  test("yakın karar numarasının tarihi atıfla çelişiyorsa not yakınlığı söylemez, ama aday da aranmaz", async () => {
    const r = await sor(kararlar(duzen(), KAYIT), atifi(KAYIT, { karar_no: "2025/701", tarih: "2025-01-15" }));
    expect(hukmu(r)).toEqual(UYUSMAZ);
    expect(notlari(r)).not.toContain("yazım hatası");
    expect(isaretler(r)).toEqual([]);
  });

  test("arsivde_yakin_esas_isaretlenmez", async () => {
    const sahibi = { ...KAYIT, esas: "2024/6372", karar: "2024/9155" };
    const yok = atifi(KAYIT, { esas_no: "2024/6373", karar_no: sahibi.karar });
    const uyusmaz = atifi(KAYIT, { karar_no: sahibi.karar });
    const r = await sor(arsivle(kararlar(duzen(), KAYIT), [sahibi]), yok, uyusmaz);
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([["bilinmiyor", false, "kunye_uyusmaz"], UYUSMAZ]);
    expect(notlari(r)).toContain("yakın bir esasla kayıtlı");
    expect(isaretler(r)).toEqual([]);

    // Tarihi atıfla çelişen yakın kaydı bugünkü not göstermez; yazım hatası olasılığı yine de sürer.
    const tarihli = await sor(arsivle(kararlar(duzen(), KAYIT), [sahibi]), { ...yok, tarih: "2024-01-15" }, { ...uyusmaz, tarih: "2024-01-15" });
    expect([hukmu(tarihli, 0), hukmu(tarihli, 1)]).toEqual([YOK, UYUSMAZ]);
    expect(isaretler(tarihli)).toEqual([]);
  });

  describe("canlının yanıtı atıftaki kararı gösteriyor ya da gizliyor olabilir", () => {
    const ATIF = atifi(KAYIT, { karar_no: "2025/9155", tarih: "2025-09-01" });
    const OBUR_DAIRE: Kayit = { ...KAYIT, daire: "3. Hukuk Dairesi", karar: "2025/9155", tarih: "2025-09-01" };
    const OBUR_DAIRE_SOZU = 'aynı esas ve karar numarası başka bir daire etiketiyle kayıtlı: daire adı farklı yazılmış olabilir: kayıttaki daire: "3. Hukuk Dairesi" (atıftaki daire: "9. Hukuk Dairesi")';

    test("dairesi_yanlis_atif_isaretlenmez: aynı esas ve karar numarası öbür dairede kayıtlı", async () => {
      for (const kur of [(d: Duzen) => d, (d: Duzen) => arsivle(d, [])]) {
        for (const obur of [OBUR_DAIRE, { ...OBUR_DAIRE, tarih: "2025-10-01" }, { ...OBUR_DAIRE, tarih: null }]) {
          const r = await sor(kur(kararlar(duzen(), KAYIT, obur)), ATIF);
          expect([hukmu(r), isaretler(r)]).toEqual([UYUSMAZ, []]);
          expect(r.hukumNotu).toEqual([{ soz: OBUR_DAIRE_SOZU, yer: null }]);
          expect(notlari(r)).not.toContain("3. Hukuk Dairesi"); // tekli yanıt değişmedi
        }
        // Öbür dairede yalnız esas numarası aynıysa o kayıt başka bir karardır.
        const baska = await sor(kur(kararlar(duzen(), KAYIT, { ...OBUR_DAIRE, karar: "2025/1" })), ATIF);
        expect([hukmu(baska), isaretler(baska), baska.hukumNotu[0]?.yer]).toEqual([UYUSMAZ, [0], 0]);
      }
    });

    test("dairesi_yanlis_atif_isaretlenmez: aynı dairedeki kayıt numarasızsa ya da arşive bakılamadıysa da not öbür daireyi söyler", async () => {
      const numarasiz = await sor(kararlar(duzen(), { ...KAYIT, karar: "-", tarih: null }, OBUR_DAIRE), ATIF);
      const kotasiz = await sor(arsivle(kararlar(duzen(), KAYIT, OBUR_DAIRE), [], { kotaBiter: 0 }), ATIF);
      for (const r of [numarasiz, kotasiz]) expect([sonucu(r).var, isaretler(r), r.hukumNotu]).toEqual(["bilinmiyor", [], [{ soz: OBUR_DAIRE_SOZU, yer: null }]]);
    });

    const saglikli = (d: Duzen): Duzen => kararlar(d, KAYIT);
    /** Kaynak esasta `toplam` kayıt sayıyor; adaptör okuyamadığını atlıyor. Dar arama (karar numarasıyla) da `dar` kayıt sayıp boş dönüyor. */
    const atlanan = (d: Duzen): Duzen => {
      d.bekci.yanit("bedesten/ara", ({ govde }) => ({ tamam: true, veri: (govde as { karar_yil?: number }).karar_yil === undefined ? { ogeler: [kunyesi(KAYIT)], toplam: 2, uyarilar: ["eksik_esas_no"] } : { ogeler: [], toplam: 1, uyarilar: ["eksik_esas_no"] } }));
      return d;
    };
    test.each<[string, (d: Duzen) => Duzen, unknown?]>([
      ["öğe atlandı", atlanan, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"]], // kaynak bu numarayla bir kayıt sayıyor: atıftaki karar o satır olabilir
      ["esas numarası okunamayan öğe", (d) => (d.bekci.yanit("bedesten/ara", arama([kunyesi(KAYIT), kunyesi({ ...KAYIT, esas: "2024/6327 Esas", karar: "2025/9155" })], ["esas_no_bicimi"])), d)],
      ["başka esasın öğesi", (d) => (d.bekci.yanit("bedesten/ara", arama([kunyesi(KAYIT), kunyesi({ ...KAYIT, esas: "2023/1" })])), d)],
      ["kanarya bozuk", (d) => ((d.bekci.durumu = { devre: "kapali", son_kanarya: { bedesten: { durum: "bozuk" } } } as unknown as BekciDurumu), saglikli(d))],
      ["devre 30 sn önce açıldı", (d) => ((d.bekci.durumu = { devre: "kapali", son_engel_zamani: new Date(d.saat.now - 30_000).toISOString(), son_kanarya: {} } as unknown as BekciDurumu), saglikli(d))],
      ["istemcide süzüldü", (d) => (d.bekci.yanit("bedesten/ara", arama([kunyesi(KAYIT)], ["istemci_tarafi_suzme"])), d)],
    ])("eksik_yanitta_uyusmaz_isaretlenmez: %s", async (_ad, kur, hukum = UYUSMAZ) => {
      for (const arsivli of [false, true]) {
        const d = kur(duzen());
        const r = await sor(arsivli ? arsivle(d, []) : d, ATIF);
        expect([hukmu(r), isaretler(r)]).toEqual([hukum, []]);
      }
      expect(isaretler(await sor(saglikli(duzen()), ATIF))).toEqual([0]);
    });

    test("gunu_ayni_kayit_baska_karar_sayilmaz", async () => {
      const d = (tarih: string | null): Duzen => kararlar(duzen(), { ...KAYIT, tarih });
      const isaret = async (tarih: string | null, atif: Partial<KararAtfi>): Promise<number[]> => {
        const r = await sor(d(tarih), atifi(KAYIT, { karar_no: "2025/9155", ...atif }));
        expect(hukmu(r)).toEqual(UYUSMAZ);
        return isaretler(r);
      };
      expect(await isaret("2025-06-03", { tarih: "2025-06-03" })).toEqual([]);
      expect(await isaret("2025-06-03", { tarih: "2025-06-03", karar_no: "2025/6327" })).toEqual([]); // karar numarasına esas numarası yazılmış
      expect(await isaret(null, { tarih: "2025-06-03" })).toEqual([]); // kaydın günü bilinmiyor: aynı olabilir
      expect(await isaret("2025-06-03", { tarih: "2025-06-04" })).toEqual([0]);
      expect(await isaret("2025-06-03", {})).toEqual([0]);
    });

    test("gunu_ayni_kayit_baska_karar_sayilmaz: karar numarasının arşivdeki sahibi de", async () => {
      const sahibi = { ...KAYIT, esas: "2019/44", karar: "2024/9155", tarih: "2024-10-01" };
      for (const [tarih, isaretli] of [["2024-10-01", []], ["2024-10-02", [0]], [undefined, [0]]] as const) {
        const r = await sor(arsivle(kararlar(duzen()), [sahibi]), { ...UYDURMA, ...(tarih === undefined ? {} : { tarih }) });
        expect([hukmu(r), isaretler(r)], tarih).toEqual([YOK, isaretli]);
      }
    });
  });

  describe("arşivin yanıtı kesin değilse işaret konmaz, hüküm değişmez", () => {
    const sahibi = (esas: string): Kayit => ({ ...KAYIT, esas, karar: "2024/9155" });
    const ATIFLAR = [UYDURMA, atifi(KAYIT, { karar_no: "2024/9155" })];
    /** Tam künye soruları (iki atıf, birer büyük okuma) yanıt alır, karar numarasının sahibi sorusu almaz. */
    test.each<[string, (d: Duzen) => Duzen]>([
      ["aylık okuma kotası dolu", (d) => arsivle(d, [], { kotaBiter: 2 })],
      ["çağrının okuma payı bitti", (d) => arsivle(d, [], { payBiter: 2 })],
      ["D1 hatası", (d) => arsivle(d, [], { sahipSorulunca: () => Promise.reject(new Error("sahte_d1_hatasi")) })],
      ["karar numarası iki ayrı esasta", (d) => arsivle(d, [sahibi("2019/44"), sahibi("2018/5")])],
      ["kaydın esası okunamıyor", (d) => arsivle(d, [sahibi("-")])],
    ])("%s", async (_ad, kur) => {
      const r = await sor(kur(kararlar(duzen(), KAYIT)), ...ATIFLAR);
      expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([YOK, UYUSMAZ]);
      expect(isaretler(r)).toEqual([]);
    });

    test("çağrının süresi soruya yetmedi", async () => {
      const d = kararlar(duzen(), KAYIT);
      // İlk soru arşivin süresini bitirir; öbür karar numarası sorulamaz.
      const r = await sor(arsivle(d, [], { sahipSorulunca: () => void (d.saat.now += 10_000) }), UYDURMA, atifi(KAYIT, { karar_no: "2025/9155" }));
      expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([YOK, UYUSMAZ]);
      expect(isaretler(r)).toEqual([0]);
    });

    test("arşiv sonraki atıfta yanıtsız kaldı: öncekinin sorusu da sorulmaz", async () => {
      const d = duzen();
      let istek = 0;
      const bitis = d.saat.now + 50_000;
      d.bekci.yanit("bedesten/ara", () => {
        if (++istek === 2) d.saat.now = bitis - 100; // ikinci atıfta arşive bakacak süre kalmaz
        return arama([]);
      });
      // Yavaş arşive yalnız ilk atıf önden sorulur; ikincisi canlıdan sonraya kalır.
      const r = await sor(arsivle(d, [], { kunyeSorulunca: () => void (d.saat.now += 10_000) }), UYDURMA, { ...UYDURMA, esas_no: "2023/7742" });
      expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([YOK, ["bilinmiyor", "bilinmiyor", "bulunamadi"]]);
      expect(isaretler(r)).toEqual([]);
    });

    test("esası aynı olan kayıt başka yazımla duruyor: atıf gerçek olabilir", async () => {
      const r = await sor(arsivle(kararlar(duzen()), [sahibi("2023/07741")]), UYDURMA);
      expect([hukmu(r), isaretler(r)]).toEqual([YOK, []]);
    });
  });

  test("arşivin kesin yanıtı işareti yalnız geri koyar: hükmün işaretlemediği atfa işaret koymaz", async () => {
    const yakin = atifi(KAYIT, { karar_no: "2025/701" });
    const eskiYil = { ...UYDURMA, esas_no: "2009/7741", karar_no: "2010/9155" };
    // Karar numaralarının arşivde hiç sahibi yok; sonra ikisinin de sahibi uzak bir esas.
    for (const sahipler of [[], [{ ...KAYIT, esas: "2019/44", karar: "2025/701" }, { ...KAYIT, esas: "2005/44", karar: "2010/9155" }]]) {
      const r = await sor(arsivle(kararlar(duzen(), KAYIT), sahipler), yakin, eskiYil);
      expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([UYUSMAZ, ["bilinmiyor", "bilinmiyor", "bulunamadi"]]);
      expect(isaretler(r)).toEqual([]);
    }
  });

  test("yalniz_tarih_farki_isaretlenmez", async () => {
    const r = await sor(kararlar(duzen(), KAYIT), atifi(KAYIT, { tarih: "2025-06-04" }));
    expect(hukmu(r)).toEqual(UYUSMAZ);
    expect(isaretler(r)).toEqual([]);
  });

  test("kalkmis_madde_isaretlenmez", async () => {
    const kalkmis: Kanun = { ...KANUN, metin: `${maddeler("4")}\n\nMADDE 5 – (Mülga: 2/7/2018-703/92 md.)\n\n${maddeler("6")}` };
    const r = await sor(kanunlar(duzen(), kalkmis, MULGA_KANUN), madde("5"), madde("1", "818"));
    expect([0, 1].map((i) => [sonucu(r, i).var, sonucu(r, i).yururlukte])).toEqual([[true, "mulga"], [true, "mulga"]]);
    expect(isaretler(r)).toEqual([]);
  });

  test("kapsam_eksiginde_aday_aranmaz", async () => {
    const danistay: Kayit = { ...KAYIT, mahkeme: "Danıştay", daire: "6. Daire" };
    const eski: Kayit = { ...KAYIT, esas: "2010/6327", karar: "2012/700", tarih: "2012-06-05" };
    const yeni: Kayit = { ...KAYIT, esas: "2025/6327", karar: "2026/700", tarih: "2026-09-10" }; // 100 günlük
    for (const [ad, k] of [["Danıştay", danistay], ["2012 Yargıtay", eski], ["100 günlük karar", yeni]] as const) {
      const karar_no = `${k.karar.slice(0, 4)}/9155`;
      const tarih = k.tarih!;
      const r = await sor(kararlar(duzen(), k), atifi(k, { karar_no, tarih }), atifi(k, { esas_no: "2009/77", karar_no, tarih }));
      expect([hukmu(r, 0), hukmu(r, 1)], ad).toEqual([UYUSMAZ, ["bilinmiyor", "bilinmiyor", "bulunamadi"]]);
      expect(isaretler(r), ad).toEqual([]);
      expect([...r.kapsamEksik], ad).toEqual([0, 1]);
    }
  });

  test("kaynağın kapsamı ölçülmemiş kurulda ve numarası okunamayan kaydı olan esasta «uyuşmuyor» işaretlenmez", async () => {
    const kurul: Kayit = { ...KAYIT, daire: "Ceza Daireleri Başkanlar Kurulu" };
    const r = await sor(kararlar(duzen(), kurul), atifi(kurul, { karar_no: "2025/9155" }));
    expect([hukmu(r), isaretler(r)]).toEqual([UYUSMAZ, []]);
    // Numarasız kaydın tarihi başka yıldan: yine de atıftaki karar olabilir (`numarasizlariAyir`, bilinen sınır).
    const numarasiz: Kayit = { ...KAYIT, karar: "-", tarih: "2024-11-05" };
    const s = await sor(kararlar(duzen(), KAYIT, numarasiz), atifi(KAYIT, { karar_no: "2025/9155" }));
    expect([hukmu(s), isaretler(s)]).toEqual([UYUSMAZ, []]);
  });

  test("bilinmiyor_hic_isaretlenmez", async () => {
    const karar = (y: Yanitlayici | CagriSonucu) => (d: Duzen) => (d.bekci.yanit("bedesten/ara", y), d);
    const kanun = (o: Partial<Kanun>) => (d: Duzen) => kanunlar(d, { ...KANUN, ...o });
    const DURUMLAR: [string, (d: Duzen) => Duzen, Atif, IcBilgi?][] = [
      ["kaynak kapalı", karar(hata("http_503")), UYDURMA],
      ["429", karar(hata("hiz_siniri")), UYDURMA],
      ["kovada yer yok", karar(hata("hiz_siniri", "jeton_yok")), UYDURMA],
      ["istek_payi", karar(hata("hiz_siniri", "istek_payi")), UYDURMA],
      ["tanınmayan daire", kararlar, atifi(KAYIT, { daire: "45. Hukuk Dairesi", karar_no: "2025/9155" })],
      ["okunamayan karar numarası", (d) => kararlar(d, { ...KAYIT, karar: "-" }), atifi(KAYIT, { karar_no: "2025/9155" })],
      ["okunamayan karar numarası, tarihi çelişiyor", (d) => kararlar(d, { ...KAYIT, karar: "-", tarih: "2024-11-05" }), atifi(KAYIT, { karar_no: "2025/9155" })],
      ["belirsiz kayıt", (d) => kararlar(d, KAYIT, { ...KAYIT, tarih: "2025-07-09" }), atifi(KAYIT)],
      ["başka daire etiketi", (d) => kararlar(d, KAYIT), atifi(KAYIT, { daire: "12. Hukuk Dairesi" })],
      ["arşive bakılamadı", (d) => arsivle(kararlar(d), [], { kotaBiter: 0 }), UYDURMA],
      ["arşive bakılamadı, canlıda başka karar", (d) => arsivle(kararlar(d, KAYIT), [], { payBiter: 0 }), atifi(KAYIT, { karar_no: "2025/9155" })],
      ["kanun araması istek_payi", (d) => (d.bekci.yanit("bedesten/mevzuat_ara", hata("hiz_siniri", "istek_payi")), d), madde("63")],
      ["kanun metni alınamadı", kanun({ metin: hata("http_503") }), madde("63")],
      ["madde ağacı alınamadı", kanun({ agac: hata("hiz_siniri", "istek_payi") }), madde("63")],
      ["kanun kaynakta yok", kanun({}), madde("5", "3182")],
      ["kanunun numarası başka cümledeki tanımdan", kanun({}), madde("63"), { tanimdanGelen: new Map([[0, { no: "6502", ad: "Tüketicinin Korunması Hakkında Kanun" }]]) }],
      ["maddesi listenin devamında", kanun({}), madde("63"), { zincirdenGelen: new Set([0]) }],
    ];
    for (const [ad, kur, atif, ic] of DURUMLAR) {
      const r = await kunyeDogrulaDetay(kur(duzen()).ctx, { atiflar: [atif] }, ic);
      expect(sonucu(r).var, ad).toBe("bilinmiyor");
      expect(isaretler(r), ad).toEqual([]);
    }
  });

  test("bilinmiyor_hic_isaretlenmez: süre bitince geç gelen «yok» yanıtı işaret bırakmaz", async () => {
    const d = duzen();
    let yanitla: (s: CagriSonucu) => void = () => undefined;
    d.bekci.yanit("bedesten/ara", () => {
      setTimeout(() => {
        d.saat.ilerle(50_000);
        yanitla(arama([]));
      }, 5);
      return new Promise<CagriSonucu>((coz) => (yanitla = coz));
    });
    const r = await sor(d, UYDURMA, { ...UYDURMA, esas_no: "2023/7742" });
    await new Promise((coz) => setTimeout(coz, 20));
    expect([0, 1].map((i) => hukmu(r, i))).toEqual(Array(2).fill(["bilinmiyor", "bilinmiyor", "butce_asildi"]));
    expect(isaretler(r)).toEqual([]);
  });
});

// ===========================================================================================================================
// Geçersiz fıkra
// ===========================================================================================================================

test("tanimdan_ve_zincirden_gelen_acik_atifta_da_kesinlesmez", async () => {
  const atif = madde("63");
  const kur = (): FederasyonBaglami => kanunlar(duzen(), KANUN).ctx;
  for (const [ic, soz] of [
    [{ tanimdanGelen: new Map([[0, { no: "6502", ad: "Tüketicinin Korunması Hakkında Kanun" }]]) }, "kanunun numarası atıfta yazmıyor"],
    [{ zincirdenGelen: new Set([0]) }, "bir listenin devamında yazılı"],
  ] as const) {
    const r = await kunyeDogrulaDetay(kur(), { atiflar: [atif, madde("64")] }, ic);
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([["bilinmiyor", "bilinmiyor", null], YOK]);
    expect([isaretler(r), r.hukumNotu[0]!.soz]).toEqual([[1], expect.stringContaining(soz)]);
  }
  // Metinden ayıklananın bilgisi de yerinde kalır.
  const metinli = await kunyeDogrulaDetay(kur(), { metin: "6698 sayılı Kanun'un 5. maddesinin 1. fıkrası, 62. maddesi", atiflar: [atif] }, { zincirdenGelen: new Set([0]) });
  expect(metinli.zarf.sonuclar.map((_, i) => sonucu(metinli, i).var)).toEqual(["bilinmiyor", true, "bilinmiyor"]);
});

test("gecersiz_fikra_acik_atifta_da_soylenir", async () => {
  const atif = madde("5");
  const ic = { gecersizFikra: new Set([0]) };
  const SOZ = "fıkra numarası geçersiz ya da tanınamadı";
  const isaretli = await kunyeDogrulaDetay(kanunlar(duzen(), KANUN).ctx, { atiflar: [atif, madde("6")] }, ic);
  expect([hukmu(isaretli, 0), hukmu(isaretli, 1)]).toEqual([[true, "bilinmiyor", null], [true, true, null]]);
  expect(isaretli.zarf.sorgu_yorumu.notlar.filter((n) => n.includes(SOZ))).toEqual([expect.stringMatching(/^atif_1: /)]);
  // Metinden ayıklananın işareti de yerinde kalır: ikisi birleşir.
  const metinli = await kunyeDogrulaDetay(kanunlar(duzen(), KANUN).ctx, { metin: "6698 sayılı Kanun'un 6. maddesinin ikinci fıkrası", atiflar: [atif] }, ic);
  expect([hukmu(metinli, 0), hukmu(metinli, 1)]).toEqual(Array(2).fill([true, "bilinmiyor", null]));
  // İşaretsiz açık atıf bugünkü gibidir.
  const isaretsiz = await sor(kanunlar(duzen(), KANUN), atif);
  expect([hukmu(isaretsiz), notlari(isaretsiz).includes(SOZ)]).toEqual([[true, true, null], false]);
});

// ===========================================================================================================================
// Hükmü açıklayan not ve ihtiyat
// ===========================================================================================================================

const IPTALLI: Kanun = {
  ...KANUN,
  metin: `${maddeler("4")}\n\nMADDE 5 – (İptal: Anayasa Mahkemesinin 11/10/2023 tarihli ve E.: 2020/76; K.: 2023/172 sayılı Kararı ile)\n\n${maddeler("6")}`,
};
const IPTALLI_818: Kanun = { ...IPTALLI, kunye: mevzuat("K8", "818", "İkinci Sentetik Kanun") };
const IKI_KANUN: Kanun[] = [
  { kunye: mevzuat("K3", "657", "Birinci Sentetik Kanun"), agac: ["1", "2"], metin: maddeler("1", "2") },
  { kunye: mevzuat("K4", "657", "İkinci Sentetik Kanun", { tr_uri: null }), agac: ["1"], metin: maddeler("1") },
];
/** Yürürlükteki metni okunamayan kanun; maddesi yalnız kaldırılmış ya da değiştirilmiş hükümler belgesinde. */
const DEGISMIS: Kanun[] = [
  { ...KANUN, metin: hata("http_503") },
  { kunye: mevzuat("K5", "6698", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", MULGA_KUNYE), agac: [], metin: "Madde 5/B – Sentetik eski hüküm." },
];

const AYM_DIPNOTU = "[7] Anayasa Mahkemesinin 1/2/2023 tarihli ve E.: 2022/1, K.: 2023/2 sayılı Kararı ile bu madde iptal edilmiştir.";
const DIPNOTLU: Kanun = { ...KANUN, metin: `${maddeler("4")}\n\nMADDE 5 – Sentetik hüküm.[7]\n\nMADDE 6 – Son hüküm.\n${AYM_DIPNOTU}` };
/** Maddeyi kaldıran hüküm iptal edilmiş olabilir: bunu yalnız dipnot söyler. */
const MULGA_DIPNOTLU: Kanun = { ...KANUN, metin: `${maddeler("4")}\n\nMADDE 5 – (Mülga: 2/7/2018-703/92 md.)[7]\n\nMADDE 6 – Son hüküm.\n${AYM_DIPNOTU}` };
/** Aynı adı taşıyan iki geçici madde: hangisinin kanunun kendi maddesi olduğu bilinmez. */
const ikiBaslikli = (ilki: string): Kanun => ({ ...KANUN, metin: `${maddeler("4")}\n\nGeçici Madde 4 – ${ilki}\n\nGeçici Madde 4 – İkincisi.\n\nMadde 5 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.` });
/** Maddenin düğümü ağaçta kalmış, tam metinde yok. */
const YALNIZ_AGACTA: Kanun = { ...KANUN, metin: maddeler("4", "6") };
const ESKI_HUKUMLER: Kanun = { kunye: mevzuat("K5", "6698", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", MULGA_KUNYE), agac: [], metin: "Madde 5 – Sentetik eski hüküm." };
const metinli = (d: Duzen): Duzen => (d.bekci.yanit("bedesten/getir", () => belge("Kira bedelinin tespiti istemine ilişkindir.")), kararlar(d, KAYIT));

/** `yanitta: false`: söz araç yanıtında yoktur, yalnız ayrıntıda döner. */
type Beklenen = { ad: string; kur: (d: Duzen) => Duzen; atif: Atif; not: string | null; ihtiyat?: true; yanitta?: false };
const HUKUMLER: Beklenen[] = [
  // Yazım notu öndedir, hükmü ikinci not açıklar.
  { ad: "daire adı düzeltilmiş, karar yok", kur: kararlar, atif: { ...UYDURMA, daire: "9. HD" }, not: "kaynağa bakıldı, bu daire ve esas/karar numarasıyla kayıt yok" },
  { ad: "Genel Kurul numarası düzeltilmiş, karar yok", kur: kararlar, atif: { ...UYDURMA, daire: "HGK", esas_no: "2023/9-41" }, not: "kaynağa bakıldı, bu daire ve esas/karar numarasıyla kayıt yok" },
  { ad: "daire adı düzeltilmiş, karar bulundu", kur: (d) => kararlar(d, KAYIT), atif: atifi(KAYIT, { daire: "9. HD" }), not: null },
  { ad: "başka karar", kur: (d) => kararlar(d, KAYIT), atif: atifi(KAYIT, { daire: "9. HD", karar_no: "2025/9155" }), not: "aynı esas no ve daire ile kayıt var ama künye uyuşmuyor" },
  { ad: "tarih farklı", kur: (d) => kararlar(d, KAYIT), atif: atifi(KAYIT, { tarih: "2025-06-04" }), not: "künye uyuşmuyor: tarih" },
  { ad: "tarih okunamadı", kur: (d) => kararlar(d, { ...KAYIT, tarih: null }), atif: atifi(KAYIT, { tarih: "2025-06-04" }), not: "künyenin bütün alanları" },
  { ad: "kaynak erişilemedi, arşivde de yok", kur: (d) => arsivle((d.bekci.yanit("bedesten/ara", hata("http_503")), d), []), atif: UYDURMA, not: "kaynak erişilemedi (http_503)" },
  { ad: "numarası okunamayan kayıt", kur: (d) => kararlar(d, { ...KAYIT, karar: "-" }), atif: atifi(KAYIT), not: "aynı esas no ve daireyle bulunan kaydın karar numarası okunamıyor" },
  { ad: "belirsiz", kur: (d) => kararlar(d, KAYIT, { ...KAYIT, tarih: "2025-07-09" }), atif: atifi(KAYIT), not: "birden fazla kayıt var" },
  { ad: "arşivde bulundu", kur: (d) => arsivle(kararlar(d), [KAYIT]), atif: atifi(KAYIT), not: "künye arşivde kayıtlı" },
  { ad: "arşivde tarihi farklı", kur: (d) => arsivle(kararlar(d), [KAYIT]), atif: atifi(KAYIT, { tarih: "2025-06-04" }), not: "arşivdeki künye atıfla tam uyuşmuyor" },
  { ad: "arşivde iki farklı künye", kur: (d) => arsivle(kararlar(d), [KAYIT, { ...KAYIT, tarih: "2025-07-09" }]), atif: atifi(KAYIT), not: "birbirinden farklı birden fazla künye var" },
  { ad: "arşivde yakın esas", kur: (d) => arsivle(kararlar(d), [KAYIT]), atif: atifi(KAYIT, { esas_no: "2024/6372" }), not: "karar numarası arşivde aynı dairede yakın bir esasla kayıtlı" },
  { ad: "arşivde yakın esas, canlıda başka karar", kur: (d) => arsivle(kararlar(d, KAYIT), [{ ...KAYIT, esas: "2024/6372", karar: "2025/9155" }]), atif: atifi(KAYIT, { karar_no: "2025/9155" }), not: "esas numarası yanlış yazılmış olabilir (arşivdeki karar: E. 2024/6372" },
  { ad: "adrese çevrilemedi", kur: kararlar, atif: { ...UYDURMA, daire: "…" }, not: "atıf tr:// adresine çevrilemedi" },
  { ad: "alıntı metinde yok", kur: metinli, atif: atifi(KAYIT, { alinti: "bambaşka bir cümle burada" }), not: "alıntı karar metninde bulunamadı" },
  { ad: "alıntı da tarih de yanlış", kur: metinli, atif: atifi(KAYIT, { alinti: "bambaşka bir cümle burada", tarih: "2025-06-04" }), not: "künye uyuşmuyor: tarih" },
  { ad: "alıntı metinde yok, kayıtta tarih yok", kur: (d) => kararlar(metinli(d), { ...KAYIT, tarih: null }), atif: atifi(KAYIT, { alinti: "bambaşka bir cümle burada", tarih: "2025-06-04" }), not: "alıntı karar metninde bulunamadı" },
  { ad: "metin alınamadı, kayıtta tarih yok", kur: (d) => (d.bekci.yanit("bedesten/getir", hata("http_503")), kararlar(d, { ...KAYIT, tarih: null })), atif: atifi(KAYIT, { alinti: "bambaşka bir cümle burada", tarih: "2025-06-04" }), not: "karar metni alınamadı" },
  { ad: "alıntı kesik, tarih de yanlış", kur: metinli, atif: atifi(KAYIT, { alinti: "kira bedelinin tespiti istemine …", tarih: "2025-06-04" }), not: "künye uyuşmuyor: tarih" },
  { ad: "alıntı kesik", kur: metinli, atif: atifi(KAYIT, { alinti: "kira bedelinin tespiti istemine …" }), not: 'alıntı "…" ile kesilmiş', ihtiyat: true },
  { ad: "madde var", kur: (d) => kanunlar(d, KANUN), atif: madde("5"), not: null },
  { ad: "madde yalnız ağaçta", kur: (d) => kanunlar(d, YALNIZ_AGACTA), atif: madde("5"), not: "madde 5 yalnız madde ağacında var, kanunun tam metninde yok", ihtiyat: true, yanitta: false },
  { ad: "madde yalnız ağaçta, fıkralı", kur: (d) => kanunlar(d, YALNIZ_AGACTA), atif: madde("5", "6698", { fikra: 2 }), not: "madde 5 yalnız madde ağacında var, kanunun tam metninde yok", ihtiyat: true, yanitta: false },
  { ad: "madde yalnız ağaçta, eski hâli kaldırılmış hükümlerde", kur: (d) => kanunlar(d, YALNIZ_AGACTA, ESKI_HUKUMLER), atif: madde("5"), not: "madde 5 yalnız madde ağacında var, kanunun tam metninde yok", ihtiyat: true, yanitta: false },
  { ad: "kaldırılmış kanunun maddesi yalnız ağaçta", kur: (d) => kanunlar(d, { ...MULGA_KANUN, metin: "Madde 1 – Sentetik hüküm." }), atif: madde("2", "818"), not: "kanun 818: yürürlükten kaldırılmış kanun", ihtiyat: true },
  { ad: "madde var, fıkra denetlenmedi", kur: (d) => kanunlar(d, KANUN), atif: madde("5", "6698", { fikra: 2 }), not: "fıkra düzeyi doğrulanamaz" },
  { ad: "madde yok", kur: (d) => kanunlar(d, KANUN), atif: madde("63"), not: "madde 63 yok: kanunun son maddesi 6" },
  { ad: "aralıkta bulunamayan madde", kur: (d) => kanunlar(d, KANUN), atif: madde("3"), not: "madde 3 ağaçta ve kanunun tam metninde bulunamadı" },
  { ad: "kanun kaynakta yok", kur: (d) => kanunlar(d, KANUN), atif: madde("5", "3182"), not: "3182 numaralı kanunun kaynakta" },
  { ad: "kanun kaldırılmış: hükmü kanunun notu açıklar", kur: (d) => kanunlar(d, MULGA_KANUN), atif: madde("1", "818", { fikra: 2 }), not: "kanun 818: yürürlükten kaldırılmış kanun" },
  { ad: "iptal edilmiş madde", kur: (d) => kanunlar(d, IPTALLI), atif: madde("5", "6698", { fikra: 1 }), not: "kanun metninde yerinde yalnız iptal notu var", ihtiyat: true },
  { ad: "iptali yalnız dipnot söylüyor", kur: (d) => kanunlar(d, DIPNOTLU), atif: madde("5", "6698", { fikra: 1 }), not: "maddenin [7] numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor", ihtiyat: true },
  { ad: "kaldırılmış madde", kur: (d) => kanunlar(d, { ...KANUN, metin: (MULGA_DIPNOTLU.metin as string).replaceAll("[7]", "") }), atif: madde("5"), not: "madde 5 yürürlükten kaldırılmış" },
  { ad: "kaldırılmış maddenin dipnotu iptal anıyor", kur: (d) => kanunlar(d, MULGA_DIPNOTLU), atif: madde("5"), not: "madde 5 yürürlükten kaldırılmış", ihtiyat: true },
  { ad: "aynı numaralı iki kanun", kur: (d) => kanunlar(d, ...IKI_KANUN), atif: madde("1", "657"), not: "kaynakta bu numarayı taşıyan 2 ayrı kanun var", ihtiyat: true },
  { ad: "metni okunamayan kanunda madde ağaçta", kur: (d) => kanunlar(d, { ...KANUN, metin: hata("http_503") }), atif: madde("5"), not: "maddenin kalkıp kalkmadığı ya da iptal edilip edilmediği görülemedi", ihtiyat: true },
  // Yazım notu öndedir, kuşkuyu ikinci not söyler.
  { ad: "aynı adlı iki geçici madde", kur: (d) => kanunlar(d, ikiBaslikli("İlki.")), atif: madde("muvakkat 4"), not: "geçici 4 adını taşıyan 1 başlık daha var, hangisinin kanunun kendi maddesi olduğu anlaşılmıyor", ihtiyat: true },
  { ad: "aynı adlı iki geçici maddenin ilki kaldırılmış", kur: (d) => kanunlar(d, ikiBaslikli("(Mülga: 1/2/2026-9998/3 md.)")), atif: madde("geçici 4"), not: "kanun metninde yerinde yalnız değişiklik notları var", ihtiyat: true },
  { ad: "değişmiş ya da kaldırılmış madde", kur: (d) => kanunlar(d, ...DEGISMIS), atif: madde("5/B"), not: "bugün yürürlükte olup olmadığı bilinmiyor", ihtiyat: true },
];

describe("hükmü açıklayan not", () => {
  test.each(HUKUMLER)("hukum_notu_hukmu_aciklar: $ad", async ({ kur, atif, not, ihtiyat, yanitta }) => {
    const r = await sor(kur(duzen()), atif);
    const hukumNotu = r.hukumNotu[0]!;
    if (not === null) expect(hukumNotu).toBeNull();
    else {
      expect(hukumNotu.soz).toContain(not);
      expect(hukumNotu.soz).not.toMatch(/^atif_/);
      if (yanitta === false) expect([hukumNotu.yer, notlari(r).includes(not)]).toEqual([null, false]);
      else expect([hukumNotu.soz, `atif_1: ${hukumNotu.soz}`]).toContain(r.zarf.sorgu_yorumu.notlar[hukumNotu.yer ?? -1]);
    }
    // İhtiyat yalnız değerlerden okunamayan ayrımdır: hükmün kendisi temiz görünür.
    expect(r.ihtiyat.has(0)).toBe(ihtiyat === true);
    if (ihtiyat === true) expect([sonucu(r).var, sonucu(r).hata_kodu]).toEqual([true, null]);
    // Temiz olmayan hiçbir hüküm açıklamasız kalmaz.
    const { var: v, kunye_eslesir, alinti_eslesir, yururlukte, hata_kodu } = sonucu(r);
    const temiz = v === true && kunye_eslesir === true && alinti_eslesir !== false && yururlukte === "bilinmiyor" && hata_kodu === null && sonucu(r).dogrulama_kaynagi === undefined;
    expect(hukumNotu === null).toBe(temiz && ihtiyat !== true);
  });

  test("hukum_notu_hukmu_aciklar: ortak not iki atfın da notudur, sırayı ve boyu sonuçlarla tutar", async () => {
    const r = await sor(kanunlar(kararlar(duzen()), KANUN), { ...UYDURMA, daire: "9. HD" }, madde("5"), { ...UYDURMA, esas_no: "2023/7742" }, madde("63"));
    expect(r.hukumNotu).toHaveLength(4);
    const [a, b, c, e] = r.hukumNotu;
    expect([b, c]).toEqual([null, a]);
    expect(a!.soz).toMatch(/^kaynağa bakıldı/);
    expect(r.zarf.sorgu_yorumu.notlar[a!.yer!]).toBe(`atif_1, atif_3: ${a!.soz}`);
    expect(r.zarf.sorgu_yorumu.notlar[e!.yer!]).toMatch(/^atif_4: madde 63 yok/);
  });

  test("hukum_notu_hukmu_aciklar: süresi yetmeyen atfı çağrının notu açıklar", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", () => ((d.saat.now += 50_000), hata("zaman_asimi")));
    const r = await sor(d, UYDURMA);
    expect(sonucu(r).hata_kodu).toBe("butce_asildi");
    expect(r.hukumNotu[0]!.soz).toMatch(/^yanıt alınamayan atıflar: atif_1 \(butce_asildi/);
    expect(r.zarf.sorgu_yorumu.notlar[r.hukumNotu[0]!.yer!]).toBe(r.hukumNotu[0]!.soz);
  });

  test("hukum_notu_hukmu_aciklar: önbellekten canlıya dönen kanunda ilk geçişin notu kalmaz", async () => {
    const d = duzen();
    // İlk çağrı kanunu maddesi kaldırılmışken önbelleğe yazar; sonra madde yeniden düzenlenir.
    await sor(kanunlar(d, { ...KANUN, metin: (MULGA_DIPNOTLU.metin as string).replaceAll("[7]", "") }), madde("5"));
    const r = await sor(kanunlar(d, KANUN), madde("5"));
    expect([hukmu(r), sonucu(r).yururlukte]).toEqual([[true, true, null], "bilinmiyor"]);
    expect([r.hukumNotu, r.ihtiyat.size]).toEqual([[null], 0]);
    // Yalnız ayrıntıda dönen söz de geçişindir: metin yenilenince madde yerindedir.
    const e = duzen();
    await sor(kanunlar(e, YALNIZ_AGACTA), madde("5"));
    const s = await sor(kanunlar(e, KANUN), madde("5"));
    expect([hukmu(s), s.hukumNotu, s.ihtiyat.size]).toEqual([[true, true, null], [null], 0]);
  });

  test("iki_gecis_karismaz: ilk geçişin ihtiyatı kalmaz", async () => {
    const d = duzen();
    const ilk = await sor(kanunlar(d, MULGA_DIPNOTLU), madde("5"));
    expect([ilk.zarf.agent_action_hint, ilk.ihtiyat.size]).toEqual(["proceed_with_caveat", 1]);
    const r = await sor(kanunlar(d, KANUN), madde("5"), madde("63"));
    expect([hukmu(r, 0), r.hukumNotu[0], r.ihtiyat.size]).toEqual([[true, true, null], null, 0]);
  });

  test("iki_gecis_karismaz: ilk geçişin yalnız ayrıntıda dönen sözü kalmaz", async () => {
    // Önbellekte yalnız kanunun kaydı var: metni ve ağacı alınamamıştı. Kaynak artık maddeyi metninde taşıyan yeni kaydı gösterir.
    const kur = async (): Promise<Duzen> => {
      const d = duzen();
      await sor(kanunlar(d, { ...KANUN, agac: hata("http_503"), metin: hata("http_503") }), madde("5"));
      const yeni: Kanun = { ...KANUN, kunye: mevzuat("K9", "6698", "Sentetik Kanun") };
      kanunlar(d, YALNIZ_AGACTA, yeni).bekci.yanit("bedesten/mevzuat_ara", () => arama([yeni.kunye]));
      return d;
    };
    const tek = await sor(await kur(), madde("5"));
    expect([tek.hukumNotu[0]?.soz, tek.ihtiyat.size]).toEqual([expect.stringMatching(/^madde 5 yalnız madde ağacında var/), 1]);
    // Olmayan madde kanunu canlıya döndürür, ilk atıf da yeni kayda sorulur.
    const r = await sor(await kur(), madde("5"), madde("63"));
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([[true, true, null], YOK]);
    expect([r.hukumNotu[0], r.ihtiyat.size]).toEqual([null, 0]);
  });

  test("atıf yoksa liste boştur", async () => {
    const r = await kunyeDogrulaDetay(duzen().ctx, { metin: "Atıf içermeyen metin." });
    expect([r.zarf.durum, r.hukumNotu, isaretler(r)]).toEqual(["sonuc_yok", [], []]);
    expect([r.ihtiyat, r.esasDenetlenemedi, r.yarimKalan, r.kapsamEksik, r.bakilanKanunlar].map((k) => k.size)).toEqual([0, 0, 0, 0, 0]);
  });
});

// ===========================================================================================================================
// Yarım kalan atıf
// ===========================================================================================================================

describe("arşive bakılamadığı için yarım kalan atıf", () => {
  const BASKA_KARAR = atifi(KAYIT, { karar_no: "2025/9155" });
  const D1_HATASI = { sahipSorulunca: () => Promise.reject(new Error("sahte_d1_hatasi")) };
  const bilinmiyor = [["bilinmiyor", "bilinmiyor", "bulunamadi"], ["bilinmiyor", "bilinmiyor", null]];
  const hataliArsiv = (d: Duzen): Duzen => arsivle(d, [], { kunyeSorulunca: () => { throw new Error("sahte_d1_hatasi"); } });
  /** Önden sorulan arşiv hata verir (yeniden sorulacaktır), canlının ilk yanıtından sonra ise arşive bakacak süre kalmaz. */
  const suresiz = (d: Duzen): Duzen => {
    const bitis = d.saat.now + 50_000;
    d.bekci.yanit("bedesten/ara", () => ((d.saat.now = bitis - 100), arama([])));
    return hataliArsiv(d);
  };

  test.each<[string, (d: Duzen) => Duzen, "cagri_payi" | "kota" | "hata", string]>([
    ["cagri_payi", (d) => arsivle(d, [], { payBiter: 0 }), "cagri_payi", "arşive bakılamadı (bu toplu çağrının arşiv okuma payı doldu), karar orada olabilir"],
    ["kota", (d) => arsivle(d, [], { kotaBiter: 0 }), "kota", "arşive bakılamadı (aylık okuma kotası dolu), karar orada olabilir"],
    ["hata", hataliArsiv, "hata", "arşive bakılamadı, karar orada olabilir (yeniden sorun)"],
  ])("yarim_kalan_nedeni: canlının bulgusu arşive bakılmadan kesinleşmedi (%s)", async (_ad, kur, neden, soz) => {
    const r = await sor(kur(kararlar(duzen(), KAYIT)), UYDURMA, BASKA_KARAR);
    // Hüküm kapsam eksiğindekiyle aynı görünür: farkı yalnız bu harita söyler.
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual(bilinmiyor);
    expect([[...r.yarimKalan], isaretler(r), r.kapsamEksik.size]).toEqual([[[0, neden], [1, neden]], [], 0]);
    for (const not of r.hukumNotu) expect(not!.soz).toContain(soz);
  });

  test("yarim_kalan_nedeni: canlının bulgusu arşive bakılmadan kesinleşmedi (sure)", async () => {
    const r = await sor(suresiz(duzen()), UYDURMA);
    expect([hukmu(r), [...r.yarimKalan]]).toEqual([bilinmiyor[0], [[0, "sure"]]]);
  });

  test.each<[string, (d: Duzen) => Duzen, "cagri_payi" | "kota" | "hata"]>([
    ["cagri_payi", (d) => arsivle(d, [], { payBiter: 2 }), "cagri_payi"],
    ["kota", (d) => arsivle(d, [], { kotaBiter: 2 }), "kota"],
    ["hata", (d) => arsivle(d, [], D1_HATASI), "hata"],
  ])("yarim_kalan_nedeni: karar numarasının sahibi sorulamadıysa «tutmadı» adaysız kalır (%s)", async (_ad, kur, neden) => {
    const r = await sor(kur(kararlar(duzen(), KAYIT)), UYDURMA, BASKA_KARAR);
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([YOK, UYUSMAZ]);
    expect([[...r.yarimKalan], isaretler(r)]).toEqual([[[0, neden], [1, neden]], []]);
  });

  test("yarim_kalan_nedeni: karar numarasının sahibine süre kalmadı", async () => {
    // İlk soru arşivin süresini bitirir; öbür karar numarası sorulamaz.
    const d = kararlar(duzen(), KAYIT);
    const r = await sor(arsivle(d, [], { sahipSorulunca: () => void (d.saat.now += 10_000) }), UYDURMA, BASKA_KARAR);
    expect([[...r.yarimKalan], isaretler(r)]).toEqual([[[1, "sure"]], [0]]);
    // Arşiv sonraki atıfta yanıtsız kaldı: öncekinin sorusu da sorulmaz.
    const e = duzen();
    let istek = 0;
    const bitis = e.saat.now + 50_000;
    e.bekci.yanit("bedesten/ara", () => (++istek === 2 && (e.saat.now = bitis - 100), arama([])));
    const s = await sor(arsivle(e, [], { kunyeSorulunca: () => void (e.saat.now += 10_000) }), UYDURMA, { ...UYDURMA, esas_no: "2023/7742" });
    expect([hukmu(s, 0), [...s.yarimKalan]]).toEqual([YOK, [[0, "sure"], [1, "sure"]]]);
  });

  test("canlıya da ulaşılamadıysa atfın hata kodu bunu söyler, arşivin nedeni yine döner", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten/ara", hata("http_503"));
    const r = await sor(arsivle(d, [], { payBiter: 0 }), UYDURMA);
    expect([hukmu(r)[2], [...r.yarimKalan]]).toEqual(["kaynak_erisilemedi", [[0, "cagri_payi"]]]);
  });

  test("yarım kalmayan atıf haritada yoktur", async () => {
    for (const [ad, kur, atif] of [
      ["arşive bakıldı", (d) => arsivle(kararlar(d), [], { payBiter: 99 }), UYDURMA],
      ["canlı buldu", (d) => arsivle(metinli(d), [], { payBiter: 0 }), atifi(KAYIT, { alinti: "kira bedelinin tespiti" })],
      ["arşiv yok", (d) => kararlar(d), UYDURMA],
      // Hüküm de aday da sahibine bağlı değildir: karar numarası canlıdakine yakındır.
      ["sahibi yalnız not ekleyecekti", (d) => arsivle(kararlar(d, KAYIT), [], D1_HATASI), atifi(KAYIT, { karar_no: "2025/701" })],
      ["karar numarası iki ayrı esasta", (d) => arsivle(kararlar(d), [{ ...KAYIT, esas: "2019/44", karar: "2024/9155" }, { ...KAYIT, esas: "2018/5", karar: "2024/9155" }]), UYDURMA],
    ] as [string, (d: Duzen) => Duzen, Atif][]) {
      expect([...(await sor(kur(duzen()), atif)).yarimKalan], ad).toEqual([]);
    }
  });

  test("dizini kullanamayan sorgu «kayıt yok» değildir", async () => {
    const ab = arsivle(duzen(), []).ctx.arsiv!;
    expect(await arsivdenKararNoylaKunye(ab, { source: "yargitay", daire: KAYIT.daire, karar_no: KAYIT.karar }, 1_000)).toEqual({ durum: "yok" });
    expect(await arsivdenKararNoylaKunye(ab, { source: "yargitay", daire: "", karar_no: KAYIT.karar }, 1_000)).toEqual({ durum: "bakilamadi", neden: "hata" });
  });
});

// ===========================================================================================================================
// Esas numarası denetlenemeyen aday
// ===========================================================================================================================

describe("arşiv kararın gününü kapsamıyor", () => {
  const eski = (karar_no: string, tarih?: string): KararAtfi => ({ ...UYDURMA, esas_no: `${Number(karar_no.slice(0, 4)) - 1}/7741`, karar_no, ...(tarih === undefined ? {} : { tarih }) });

  test("esas_denetlenemedi_adayla_doner: arşivin son gününden sonraki karar", async () => {
    for (const [atif, denetlenemedi] of [
      [eski("2020/9155"), false],
      [eski("2021/9155", "2021-11-02"), false],
      [eski("2021/9155", "2021-11-03"), true],
      [eski("2021/9155"), true], // günü bilinmiyor: yılın son günü sayılır
      [eski("2020/9155", "2021-12-01"), false], // tarih numaranın yılında değil: numara esas alınır
      [eski("2024/9155"), true],
    ] as const) {
      const r = await sor(arsivle(kararlar(duzen()), []), atif);
      expect([hukmu(r), isaretler(r), [...r.esasDenetlenemedi]], JSON.stringify(atif)).toEqual([YOK, [0], denetlenemedi ? [0] : []]);
    }
  });

  test("arşivin son günü arşivden okunur: yeni karar yüklenince ek kendiliğinden kalkar", async () => {
    const d = duzen();
    d.saat.now += 2 * 3_600_000; // okunan gün bir saat bellekte kalır: öbür testlerinki kullanılmasın
    const r = await sor(arsivle(kararlar(d), [], { sonGun: "2024-12-31" }), eski("2024/9155"), eski("2025/9155"));
    expect([isaretler(r), [...r.esasDenetlenemedi]]).toEqual([[0, 1], [1]]);
  });

  test.each<[string, string | null, number]>([
    ["okunamadı", "hata", 4],
    ["arşivde Yargıtay kararı yok", null, 6],
  ])("arşivin son günü bilinmiyorsa esas denetlenmemiş sayılır (%s)", async (_ad, sonGun, saat) => {
    const d = duzen();
    d.saat.now += saat * 3_600_000;
    const r = await sor(arsivle(kararlar(d), [], { sonGun }), eski("2020/9155"));
    expect([hukmu(r), isaretler(r), [...r.esasDenetlenemedi]]).toEqual([YOK, [0], [0]]);
  });

  test("esas_denetlenemedi_adayla_doner: arşiv kurulu değilse hiçbir karar adayının esası denetlenmemiştir", async () => {
    const r = await sor(kanunlar(kararlar(duzen(), KAYIT), KANUN), eski("2020/9155"), madde("63"), atifi(KAYIT, { karar_no: "2025/9155" }), atifi(KAYIT));
    expect([isaretler(r), [...r.esasDenetlenemedi]]).toEqual([[0, 1, 2], [0, 2]]);
  });

  test("esas_denetlenemedi_adayla_doner: adayı olmayan ya da sahibi bulunan atıf listede yoktur", async () => {
    const uzak = await sor(arsivle(kararlar(duzen()), [{ ...KAYIT, esas: "2019/44", karar: "2024/9155" }]), UYDURMA);
    expect([isaretler(uzak), uzak.esasDenetlenemedi.size]).toEqual([[0], 0]);
    const adaysiz = await sor(arsivle(kararlar(duzen(), KAYIT), []), atifi(KAYIT, { karar_no: "2025/701" }), atifi(KAYIT));
    expect([isaretler(adaysiz), adaysiz.esasDenetlenemedi.size]).toEqual([[], 0]);
  });
});

// ===========================================================================================================================
// Kapsam eksiği
// ===========================================================================================================================

describe("kaynak kararı içermeyebilir", () => {
  const DANISTAY: Kayit = { ...KAYIT, mahkeme: "Danıştay", daire: "6. Daire" };

  test("kapsam_eksigi_adayla_birlikte_olmaz", async () => {
    let [eksik, aday] = [0, 0];
    for (const kur of [(d: Duzen) => d, (d: Duzen) => arsivle(d, []), (d: Duzen) => arsivle(d, [], { payBiter: 5 }), (d: Duzen) => arsivle(d, [{ ...DANISTAY, esas: "2019/44", karar: "2025/9155" }])]) {
      for (const k of [KAYIT, DANISTAY, { ...KAYIT, esas: "2010/6327", karar: "2012/700", tarih: "2012-06-05" }, { ...KAYIT, esas: "2025/6327", karar: "2026/700", tarih: "2026-09-10" }]) {
        const karar_no = `${k.karar.slice(0, 4)}/9155`;
        const r = await sor(kur(kararlar(duzen(), k)), atifi(k, { karar_no }), atifi(k, { karar_no, esas_no: "2009/77" }), atifi(k), atifi(k, { karar_no, daire: "45. Hukuk Dairesi" }));
        for (const i of r.adayAranir) expect(r.kapsamEksik.has(i), `${k.karar} ${i}`).toBe(false);
        for (const i of r.kapsamEksik) expect(r.hukumNotu[i]!.soz, `${k.karar} ${i}`).toMatch(/kaynak (?:\d+ öncesi|Danıştay kararlarının yalnız|yeni kararları aylar sonra)/);
        expect([...r.kapsamEksik]).toEqual(k === KAYIT ? [] : [0, 1]);
        eksik += r.kapsamEksik.size;
        aday += r.adayAranir.size;
      }
    }
    expect([eksik, aday > 0]).toEqual([24, true]);
  });

  test("numarası okunamayan kayıtta da döner; karar arşivde bulunursa ya da kaynağa ulaşılamazsa dönmez", async () => {
    const numarasiz = await sor(kararlar(duzen(), { ...DANISTAY, karar: "-" }), atifi(DANISTAY));
    expect([sonucu(numarasiz).var, [...numarasiz.kapsamEksik]]).toEqual(["bilinmiyor", [0]]);
    const arsivde = await sor(arsivle(kararlar(duzen()), [DANISTAY]), atifi(DANISTAY, { alinti: "kira bedelinin tespiti" }));
    expect([sonucu(arsivde).var, arsivde.kapsamEksik.size]).toEqual([true, 0]);
    const d = duzen();
    d.bekci.yanit("bedesten/ara", hata("http_503"));
    expect((await sor(d, atifi(DANISTAY))).kapsamEksik.size).toBe(0);
  });

  test("hüküm başka bir nedenle de kesinleşmediyse yine döner", async () => {
    // Arşive de bakılamadı: «uyuşmuyor» denmez, kaynağın eksiği değişmez.
    const kotali = await sor(arsivle(kararlar(duzen(), DANISTAY), [], { kotaBiter: 0 }), atifi(DANISTAY, { karar_no: "2025/9155" }));
    expect([hukmu(kotali), [...kotali.yarimKalan], [...kotali.kapsamEksik]]).toEqual([["bilinmiyor", "bilinmiyor", null], [[0, "kota"]], [0]]);
    // Numarası okunamayan tek kaydın günü de atfınki değil.
    const celisik = await sor(kararlar(duzen(), { ...DANISTAY, karar: "-", tarih: "2025-02-10" }), atifi(DANISTAY, { tarih: "2025-06-03" }));
    expect([hukmu(celisik), [...celisik.kapsamEksik]]).toEqual([["bilinmiyor", "bilinmiyor", "bulunamadi"], [0]]);
  });

  test("arşiv karar numarasını yakın bir esasla gösterdiyse de döner", async () => {
    const eski: Kayit = { ...KAYIT, esas: "2010/6327", karar: "2012/700", tarih: "2012-06-05" };
    for (const [k, beklenen] of [[eski, [0]], [KAYIT, []]] as const) {
      const r = await sor(arsivle(kararlar(duzen()), [k]), atifi(k, { esas_no: k.esas.replace("6327", "6372") }));
      expect([hukmu(r), r.hukumNotu[0]!.soz, [...r.kapsamEksik]], k.esas).toEqual([["bilinmiyor", false, "kunye_uyusmaz"], expect.stringContaining("yakın bir esasla kayıtlı"), beklenen]);
    }
  });
});

// ===========================================================================================================================
// Bakılan kanun
// ===========================================================================================================================

describe("bakılan kanun", () => {
  const CEZA: Kanun = { ...KANUN, kunye: mevzuat("C1", "5237", "TÜRK CEZA KANUNU") };
  const YANLIS: Kanun = { ...KANUN, kunye: mevzuat("C2", "5327", "SENTETİK KİRALAMA KANUNU") };
  const sozle = (d: Duzen, ...liste: [Atif, string][]): Promise<Detay> => kunyeDogrulaDetay(d.ctx, { atiflar: liste.map(([a]) => a) }, { sozler: new Map(liste.map(([, soz], i) => [i, soz])) });

  const AD_NOTU =
    "atıfta yazan ad (Türk Ceza Kanunu) 5327 sayılı kanunun kaynaktaki adıyla uyuşmuyor (SENTETİK KİRALAMA KANUNU); bu ad 5237 sayılı kanunun: numara ya da ad yanlış yazılmış, ya da kanunun adı sonradan değişmiş olabilir; aynı numaralı eski bir kanun da olabilir; numarayı değiştirmeden önce kanunun adına ve tarihine bakın";

  test("bakilan_kanun_atifin_yaninda_doner", async () => {
    const r = await sor(kanunlar(kararlar(duzen()), CEZA, MULGA_KANUN, ...IKI_KANUN), UYDURMA, madde("5", "05237"), madde("63", "5237"), madde("1", "818"), madde("1", "657"), madde("9", "657"), madde("5", "3182"));
    expect([...r.bakilanKanunlar]).toEqual([
      [1, { no: "5237", ad: "TÜRK CEZA KANUNU" }],
      [2, { no: "5237", ad: "TÜRK CEZA KANUNU" }],
      [3, { no: "818", ad: MULGA_KANUN.kunye.ad }],
      [4, { no: "657", ad: "Birinci Sentetik Kanun" }], // madde bu kayıtta bulundu
      [5, { no: "657", ad: "Birinci Sentetik Kanun; İkinci Sentetik Kanun" }],
    ]);
  });

  test("yanlis_kanun_numarasi_sorunsuz_gorunmez: ad başka bir kanunun", async () => {
    const soz = '5327 sayılı Türk Ceza Kanunu m. 5';
    const kur = (): Duzen => kanunlar(duzen(), CEZA, YANLIS);
    const r = await sozle(kur(), [madde("5", "5327"), soz], [madde("5", "5237"), "5237 sayılı Türk Ceza Kanunu m. 5"]);
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual(Array(2).fill([true, true, null]));
    expect([[...r.ihtiyat], r.hukumNotu[1]]).toEqual([[0], null]);
    expect(r.hukumNotu[0]).toEqual({ soz: AD_NOTU, yer: null });
    // Söz verilmeden sorulan atıfta ve tekli araçta bir şey değişmez.
    const duz = await sor(kur(), madde("5", "5327"), madde("5", "5237"));
    expect([JSON.stringify(duz.zarf), duz.ihtiyat.size, duz.hukumNotu]).toEqual([JSON.stringify(r.zarf), 0, [null, null]]);
  });

  test("yanlis_kanun_numarasi_sorunsuz_gorunmez: metinden ayıklanan atıfta da; araç yanıtı değişmez", async () => {
    const metin = "Sanık hakkında 5327 sayılı Türk Ceza Kanunu'nun 5. maddesi uygulanmıştır.";
    const r = await kunyeDogrulaDetay(kanunlar(duzen(), YANLIS).ctx, { metin });
    expect([[...r.ihtiyat], r.hukumNotu[0]?.yer]).toEqual([[0], null]);
    expect(r.zarf.agent_action_hint).toBe("auto_proceed");
    expect(JSON.stringify(await kunyeDogrula(kanunlar(duzen(), YANLIS).ctx, { metin }))).toBe(JSON.stringify(r.zarf));
  });

  test("yanlis_kanun_numarasina_aday_aranmaz: atıf düzeltilecek, yerine başka madde konmayacak", async () => {
    const r = await sozle(kanunlar(duzen(), YANLIS), [madde("63", "5327"), "5327 sayılı Türk Ceza Kanunu m. 63"], [madde("64", "5327"), "5327 sayılı Kanun m. 64"]);
    expect([hukmu(r, 0), hukmu(r, 1)]).toEqual([YOK, YOK]);
    expect([isaretler(r), r.ihtiyat.size]).toEqual([[1], 0]); // ihtiyat yalnız temiz görünen hükümdedir
    expect(r.hukumNotu.map((n) => n!.soz)).toEqual([expect.stringMatching(/^atıfta yazan ad .*; madde 63 yok/), expect.stringMatching(/^madde 64 yok/)]);
  });

  test.each<[string, Kanun, string, RegExp]>([
    ["iptal", { ...IPTALLI, kunye: YANLIS.kunye }, "5", /^madde 5: kanun metninde yerinde yalnız iptal notu var/],
    ["kaldırılmış", { ...YANLIS, metin: `${maddeler("4")}\n\nMADDE 5 – (Mülga: 2/7/2018-703/92 md.)\n\n${maddeler("6")}` }, "5", /^madde 5 yürürlükten kaldırılmış/],
    ["metin okunamadı", { ...YANLIS, metin: hata("http_503") }, "5", /^kanun metni okunamadı/],
    ["madde yok", YANLIS, "63", /^madde 63 yok/],
    ["yalnız ağaçta", { ...YALNIZ_AGACTA, kunye: YANLIS.kunye }, "5", /^madde 5 yalnız madde ağacında var/],
  ])("ad_notu_asil_notun_onune_eklenir: %s", async (_ad, kanun, no, asil) => {
    const adsiz = (await sozle(kanunlar(duzen(), kanun), [madde(no, "5327"), `5327 sayılı Kanun m. ${no}`])).hukumNotu[0]!;
    expect(adsiz.soz).toMatch(asil);
    const adli = await sozle(kanunlar(duzen(), kanun), [madde(no, "5327"), `5327 sayılı Türk Ceza Kanunu m. ${no}`]);
    expect(adli.hukumNotu[0]).toEqual({ soz: `${AD_NOTU}; ${adsiz.soz}`, yer: adsiz.yer });
    if (adsiz.yer !== null) expect(adli.zarf.sorgu_yorumu.notlar[adsiz.yer]).toBe(`atif_1: ${adsiz.soz}`);
  });

  test.each([
    ["7478", true], // eski serinin son numarası
    ["7479", false],
  ])("ad notu numarayı eski bir kanunun da taşıyabileceğini söyler: %s → %s", async (no, eski) => {
    const kanun: Kanun = { ...KANUN, kunye: mevzuat("C3", no, "SENTETİK KİRALAMA KANUNU") };
    const r = await sozle(kanunlar(duzen(), kanun), [madde("5", no), `${no} sayılı Türk Ceza Kanunu m. 5`]);
    expect(r.hukumNotu[0]!.soz.includes("aynı numaralı eski bir kanun da olabilir; numarayı değiştirmeden önce kanunun adına ve tarihine bakın")).toBe(eski);
    expect([...r.ihtiyat]).toEqual([0]);
  });

  test.each([
    ["5237 sayılı TCK m. 5", "5237"],
    ["5237 sayılı Ceza Kanunu m. 5", "5237"],
    ["5237 SAYILI TÜRK CEZA YASASI MADDE 5", "5237"],
    ["5327 sayılı TCK m. 5", "5327"], // kısaltma hiç karşılaştırılmaz
    ["5327 sayılı Kanun m. 5", "5327"],
    ["m. 5", "5327"],
    ["5327 sayılı söz konusu Kanun'un 5. maddesi", "5327"],
    ["5327 sayılı mezkûr Kanun m. 5", "5327"],
  ])("ad uyuşmazlığı sayılmaz: %s", async (soz, no) => {
    const r = await sozle(kanunlar(duzen(), CEZA, YANLIS), [madde("5", no), soz]);
    expect([hukmu(r), r.hukumNotu, r.ihtiyat.size]).toEqual([[true, true, null], [null], 0]);
  });
});

// ===========================================================================================================================
// Tekli yanıt
// ===========================================================================================================================

test("tekli_yanit_degismez: yalnız ayrıntıda dönen söz ipucunu değiştirmez", async () => {
  // Ayrıntı bu maddeyi ihtiyata alır; araç yanıtı bugünkü gibi temizdir.
  const zarf = await kunyeDogrula(kanunlar(duzen(), YALNIZ_AGACTA).ctx, { atiflar: [madde("5")] });
  const temiz = await kunyeDogrula(kanunlar(duzen(), KANUN).ctx, { atiflar: [madde("5")] });
  // Tur 31: metni okunan maddede ayrıca tek `hukum` notu düşer; yalnız ağaçta bulunanda metin de not da yoktur.
  const notlar = temiz.sorgu_yorumu.notlar.filter((n) => !n.startsWith("hukum: "));
  expect([zarf.agent_action_hint, zarf.uyari, zarf.sorgu_yorumu]).toEqual(["auto_proceed", [], { ...temiz.sorgu_yorumu, notlar }]);
});

test("tekli_yanit_degismez", async () => {
  // `kunye-dogrula.test.ts` bütün hükümleri ayrıca sabitler; burada iki yüzün aynı zarfı verdiği sınanır.
  for (const { ad, kur, atif } of HUKUMLER) {
    const tekli = await kunyeDogrula(kur(duzen()).ctx, { atiflar: [atif] });
    expect(JSON.stringify(tekli), ad).toBe(JSON.stringify((await sor(kur(duzen()), atif)).zarf));
    expect(Object.keys(tekli).sort(), ad).toEqual(Object.keys(Zarf.parse(tekli)).sort());
    expect(JSON.stringify(tekli), ad).not.toMatch(/adayAranir|hukumNotu|ihtiyat|yarimKalan|kapsamEksik|esasDenetlenemedi|bakilanKanunlar/);
  }
});
