// Federasyon, birleştirme ve `karar_getir` zinciri testleri (Task 14) — düz Node, sahte bekçi.
//
// Bekçi (`KovaBekcisi`), saat, KV ve R2 sahtedir: `FederasyonBaglami` dikişleri (`bekci`, `saat`, `arkaPlan`) bunun içindir.
// Gerçek bekçi + gerçek KV/R2 yolu `federasyon.workers.test.ts`'te sınanır.
//
// Test adları brief'teki 21 adla birebir aynıdır (`test_…`); ek kenar durumlar ayrı `describe` bloklarında.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from "vitest";

import type { AracBaglami } from "../src/araclar/baglam";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { bekciReddiNotu } from "../src/bekci-reddi";
import {
  ARAC_BUTCESI_MS,
  BOYUT_AZAMI,
  bedestenTurleri,
  eslesenKunyeler,
  federasyonAra,
  GirdiHatasi,
  kararGetir,
  KararAraGirdisi,
  kunyeAramaPlani,
  parcalariCalistir,
  uriyeUyar,
  yeniButce,
  yonlendir,
  yonlendirmeDetayi,
  type FederasyonBaglami,
  type FederasyonManifestleri,
  type KapsamKaydi,
} from "../src/federasyon";
import { kararAraZarfi } from "../src/araclar/karar";
import { kunyeBul, kunyeKaydet } from "../src/kunye-onbellek";
import { manifestler as gercekManifestler } from "../src/manifestler";
import { sha256Hex } from "../src/ozet";
import {
  BILINEN_UYARI_ONEKLERI,
  BILINEN_UYARILAR,
  istanbulZamani,
  type Belge,
  type CagriSonucu,
  type KaynakSonucu,
  type Kunye,
  type Sebep,
  type Sonuc,
} from "../src/tipler";
import {
  ajanIpucu,
  CAVEAT_UYARI_ONEKLERI,
  CAVEAT_UYARILARI,
  INSAN_INCELEMESI_UYARILARI,
  ENGEL_PENCERESI_MS,
  kapsamNotu,
  kunyeleriTekillestir,
  tekillestirmeAnahtari,
  zarflariBirlestir,
  Zarf,
} from "../src/zarf";
import { ayristir, kunyedenUri } from "../src/tr-uri";
import { AymAraGirdisi } from "../src/araclar/v1-takma-adlar";
import { daireCoz } from "../src/daire-normal";
import aktifJson from "./manifestler/aktif.json";

// --- yardımcılar -------------------------------------------------------------------------------------------------------

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const gercekBekle = (ms = 5) => new Promise<void>((coz) => setTimeout(coz, ms));

type Degistirilebilir<T> = { -readonly [K in keyof T]: T[K] };
type TestKaynagi = {
  durum: string;
  kova: string;
  kapsam: Degistirilebilir<KapsamKaydi>[];
  kisisel_veri: string;
  ham_saklama?: boolean;
  [k: string]: unknown;
};
type TestManifestleri = { kaynaklar: Record<string, TestKaynagi> };

/** `aktif.json`'un (hepsi `aktif`) değiştirilebilir kopyası. */
function manifestler(degistir?: (m: TestManifestleri) => void): FederasyonManifestleri {
  const kopya = structuredClone(aktifJson) as unknown as TestManifestleri;
  degistir?.(kopya);
  return kopya;
}

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 19, 9, 0, 0);
  /** Şimdiye dek kurulan zamanlayıcı sayısı (iptal edilenler dahil). */
  kurulan = 0;
  private bekleyenler: { hedef: number; coz: () => void }[] = [];
  /** Hâlâ bekleyen (ne vadesi gelmiş ne iptal edilmiş) zamanlayıcı sayısı. */
  get bekleyen(): number {
    return this.bekleyenler.length;
  }
  simdi(): number {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    this.kurulan++;
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      const kayit = { hedef: this.now + ms, coz };
      this.bekleyenler.push(kayit);
      iptal?.addEventListener(
        "abort",
        () => {
          this.bekleyenler = this.bekleyenler.filter((b) => b !== kayit);
          coz();
        },
        { once: true },
      );
    });
  }
  /**
   * Bekleyen zamanlayıcıları (`enAz` ms'den kısaları dışında) SAATİ İLERLETMEDEN ateşler: gerçek zamanlayıcının `Date.now()` bitiş anına ulaşmadan (~1 ms önce) çalması durumunu taklit eder.
   */
  async tetikle(enAz = 0): Promise<void> {
    const hazir = this.bekleyenler.filter((b) => b.hedef - this.now >= enAz);
    this.bekleyenler = this.bekleyenler.filter((b) => b.hedef - this.now < enAz);
    for (const b of hazir) b.coz();
    await gercekBekle(2);
  }
  /** Sanal zamanı ilerletir; vadesi gelen zamanlayıcıları çözer ve sözlerin yayılması için kısa süre bekler. */
  async ilerle(ms: number): Promise<void> {
    this.now += ms;
    const hazir = this.bekleyenler.filter((b) => b.hedef <= this.now);
    this.bekleyenler = this.bekleyenler.filter((b) => b.hedef > this.now);
    for (const b of hazir) b.coz();
    await gercekBekle(5);
  }
}

type Yanitlayici = (istek: CagriIstegi, kova: string) => CagriSonucu | Promise<CagriSonucu>;

class SahteBekci {
  cagrilar: { kova: string; istek: CagriIstegi }[] = [];
  durumCagrilari: string[] = [];
  /** `kaynak/islem` → yanıt. Tanımsızsa boş arama sonucu. */
  yanitlar = new Map<string, Yanitlayici>();
  durumlar: Record<string, BekciDurumu | "hata" | "bozuk_govde"> = {};
  cagirHatasi = false;

  yanit(kaynak: string, islem: string, y: Yanitlayici | CagriSonucu): this {
    this.yanitlar.set(`${kaynak}/${islem}`, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kova, istek });
      if (this.cagirHatasi) throw new Error("rpc reddedildi");
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`);
      return y === undefined ? arama([]) : y(istek, kova);
    },
    durum: async (): Promise<BekciDurumu> => {
      this.durumCagrilari.push(kova);
      const d = this.durumlar[kova];
      if (d === "hata") throw new Error("rpc reddedildi");
      if (d === "bozuk_govde") return "yok" as unknown as BekciDurumu;
      return d ?? { devre: "kapali", son_kanarya: {} };
    },
  });
  /** Bir kaynağa yapılan çağrılar. */
  kaynaga(kaynak: string, islem?: string): CagriIstegi[] {
    return this.cagrilar.map((c) => c.istek).filter((i) => i.kaynak === kaynak && (islem === undefined || i.islem === islem));
  }
}

class SahteKV {
  depo = new Map<string, { deger: string; metadata: unknown }>();
  putHatasi = false;
  async get(anahtar: string): Promise<string | null> {
    return this.depo.get(anahtar)?.deger ?? null;
  }
  async getWithMetadata(anahtar: string): Promise<{ value: string | null; metadata: unknown }> {
    const k = this.depo.get(anahtar);
    return { value: k?.deger ?? null, metadata: k?.metadata ?? null };
  }
  async put(anahtar: string, deger: string, secenek?: { metadata?: unknown }): Promise<void> {
    if (this.putHatasi) throw new Error("kv yazma hatası");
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
  /** `arkaPlan` dikişine verilen sözler. */
  arkaPlan: Promise<unknown>[];
  /** Arka plan işlerinin bitmesini bekler. */
  arkaPlanBitti(): Promise<void>;
};

/** KV'nin her okuması `ms` sürer (sanal saatle); `Infinity`: hiç yanıtlamaz. */
function yavasKv(d: Duzen, ms: number): void {
  const kv = d.kv as unknown as Record<"get" | "getWithMetadata", ((...a: unknown[]) => Promise<unknown>) | undefined>;
  for (const ad of ["get", "getWithMetadata"] as const) {
    const asil = kv[ad]?.bind(d.kv);
    if (asil === undefined) continue;
    kv[ad] = ms === Infinity ? () => new Promise(() => undefined) : (...a) => new Promise((coz) => setTimeout(coz, 0)).then(() => d.saat.now).then(async (bas) => {
      while (d.saat.now - bas < ms) await gercekBekle(1);
      return asil(...a);
    });
  }
}
/** KV'nin ilk `kez` okuması hata verir. */
function patlayanKv(d: Duzen, kez = Infinity): void {
  const asil = d.kv.get.bind(d.kv);
  d.kv.get = async (anahtar) => {
    if (kez-- > 0) throw new Error("kv okuma");
    return asil(anahtar);
  };
}
/** Sanal saati yarımşar saniye ilerleterek `is`in bitmesini bekler (en çok 60 sn). */
async function saatle<T>(d: Duzen, is: Promise<T>): Promise<T> {
  let bitti = false;
  void is.finally(() => (bitti = true)).catch(() => undefined);
  for (let i = 0; i < 120 && !bitti; i++) {
    await gercekBekle(3);
    if (!bitti) await d.saat.ilerle(500);
  }
  return is;
}
function duzen(ozel: { manifestler?: FederasyonManifestleri; bekci?: SahteBekci; arkaPlanDikisi?: boolean } = {}): Duzen {
  const bekci = ozel.bekci ?? new SahteBekci();
  const saat = new SahteSaat();
  const kv = new SahteKV();
  const r2 = new SahteR2();
  const arkaPlan: Promise<unknown>[] = [];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: kv as unknown as KVNamespace, HAM: r2 as unknown as R2Bucket },
    manifestler: ozel.manifestler ?? manifestler(),
    bekci: bekci.ucu,
    saat,
    arsiv: null, // Görev 12a: bu dosya CANLI zinciri sınar (sahte `env`de arşiv bağlamaları zaten yoktur; açıkça kapalı)
    ...(ozel.arkaPlanDikisi === false ? {} : { arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz) }),
  };
  return { ctx, bekci, saat, kv, r2, arkaPlan, arkaPlanBitti: async () => void (await Promise.all(arkaPlan)) };
}

// --- veri üreticileri ----------------------------------------------------------------------------------------------------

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

function bedestenKunye(id: string, o: Partial<Kunye> = {}): Kunye {
  return {
    ...yargitayKunye("x"),
    kaynak: "bedesten",
    kimlik: `bedesten:${id}`,
    tur: "YARGITAYKARARI",
    resmi_link: `https://mevzuat.adalet.gov.tr/ictihat/${id}`,
    ...o,
  };
}

function yerelKunye(id: string, o: Partial<Kunye> = {}): Kunye {
  return bedestenKunye(id, {
    tur: "YERELHUKUK",
    mahkeme: "İstanbul 23. Asliye Ticaret Mahkemesi",
    daire: null,
    esas_no: "2024/100",
    karar_no: "2025/200",
    tr_uri: "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-100/2025-200",
    ilk_derece_kaynagi: "dogrudan_metin",
    ...o,
  });
}

const arama = (ogeler: Sonuc[], toplam: number = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({
  tamam: true,
  veri: { ogeler, toplam, uyarilar },
});
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
const askida = (): Promise<CagriSonucu> => new Promise(() => undefined);

async function belgeUret(metin = "Mahkeme gerekçeli kararı: kira bedelinin tespiti."): Promise<Belge> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  return { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] };
}
const belgeYaniti = (b: Belge): CagriSonucu => ({ tamam: true, veri: b });

const parca = (kaynak: string, ogeler: Sonuc[], toplam = ogeler.length, uyarilar: string[] = []): KaynakSonucu => ({ kaynak, tamam: true, ogeler, toplam, uyarilar });
const hataParca = (kaynak: string, sebep: Sebep, ayrinti?: string): KaynakSonucu => ({ kaynak, tamam: false, sebep, ...(ayrinti === undefined ? {} : { ayrinti }) });

const SIMDI = Date.UTC(2026, 11, 19, 9, 0, 0);

/** Zarf her zaman şemaya uymalı. */
function gecerli(z: Zarf): Zarf {
  const s = Zarf.safeParse(z);
  expect(s.success, s.success ? "" : JSON.stringify(s.error.issues)).toBe(true);
  return z;
}

let logSpy: ReturnType<typeof vi.spyOn>;
let errSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Üç düzeyi açıkça ister (varsayılan yalnız yüksek yargıdır): Bedesten tek, Yargıtay REST iki parçadır (kaynağın tamamı ve ilk derece mahkeme türleri). */
const KARISIK = { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] } satisfies KararAraGirdisi;

// --- birleştirme ----------------------------------------------------------------------------------------------------------

describe("birleştirme", () => {
  test("test_biri_erisilemez_digeri_sonuclu_sonuc_var_ve_durumlar_ayri", () => {
    const z = gecerli(
      zarflariBirlestir(
        [parca("bedesten", [bedestenKunye("b1")], 7), hataParca("yargitay", "tr_isci_cevrimdisi", "ag")],
        {},
        new Set(),
        { simdi: SIMDI },
      ),
    );
    expect(z.durum).toBe("sonuc_var");
    expect(z.sebep).toBeNull();
    expect(z.sonuclar).toHaveLength(1);
    expect(z.toplam).toBe(7);
    expect(z.kaynak).toBe("bedesten,yargitay");
    expect(z.kaynaklar_durumu).toEqual([
      { kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 7 },
      { kaynak: "yargitay", durum: "erisilemedi", sebep: "tr_isci_cevrimdisi", toplam: null },
    ]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: ag");
  });

  test("test_hepsi_saglikli_bos_sonuc_yok", async () => {
    const d = duzen();
    const z = gecerli(await federasyonAra(d.ctx, KARISIK));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sebep).toBeNull();
    expect(z.sonuclar).toEqual([]);
    expect(z.toplam).toBe(0);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.durum, k.toplam])).toEqual([
      ["bedesten", "tamam", 0],
      ["yargitay", "tamam", 0],
      ["yargitay", "tamam", 0],
    ]);
    expect(z.sorgu_yorumu.notlar[0]).toMatch(/^bos_arama: 0 sonuç böyle bir karar olmadığını göstermez/);
    expect(z.sorgu_yorumu.notlar).not.toContain("kaynaklar arası tekrar olabilir"); // tekrar edecek sonuç yok
    expect(z.kaynak).toBe("bedesten,yargitay");
  });

  test("test_biri_erisilemez_digeri_bos_kaynak_erisilemedi", async () => {
    // Kritik kural: bir kaynak erişilemezken diğerinin boş dönmesi "sonuç yok" DEMEK DEĞİLDİR.
    const z = gecerli(zarflariBirlestir([parca("bedesten", []), hataParca("yargitay", "hiz_siniri")], {}, new Set(), { simdi: SIMDI }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("hiz_siniri");
    expect(z.sonuclar).toEqual([]);
    expect(z.belgeler).toEqual([]);
    expect(z.toplam).toBeNull();
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.durum, k.sebep, k.toplam])).toEqual([
      ["bedesten", "tamam", null, 0],
      ["yargitay", "erisilemedi", "hiz_siniri", null],
    ]);

    // `sebep` PLAN SIRASINDAKİ ilk hatalı parçanındır (belirlenimci).
    const ilk = zarflariBirlestir([hataParca("yargitay", "zaman_asimi"), hataParca("bedesten", "http_500")], {}, new Set(), { simdi: SIMDI });
    expect(ilk.sebep).toBe("zaman_asimi");
    const ters = zarflariBirlestir([hataParca("bedesten", "http_500"), hataParca("yargitay", "zaman_asimi")], {}, new Set(), { simdi: SIMDI });
    expect(ters.sebep).toBe("http_500");

    // Uçtan uca: işçi bir kaynakta 429, diğerinde boş sonuç.
    const d = duzen();
    d.bekci.yanit("yargitay", "ara", hata("hiz_siniri"));
    const e2e = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect(e2e.durum).toBe("kaynak_erisilemedi");
    expect(e2e.sebep).toBe("hiz_siniri");
  });

  test("test_engel_sonrasi_120sn_icinde_bos_sonuc_yok_degil", async () => {
    const bos = [parca("bedesten", [])];
    const engel = (oncesiMs: number) => ({ bedesten: istanbulZamani(SIMDI - oncesiMs) });

    const yakin = gecerli(zarflariBirlestir(bos, engel(60_000), new Set(), { simdi: SIMDI }));
    expect(yakin.durum).toBe("kaynak_erisilemedi");
    expect(yakin.sebep).toBe("hiz_siniri");
    expect(yakin.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "erisilemedi", sebep: "hiz_siniri", toplam: null }]);
    expect(yakin.sorgu_yorumu.notlar).toContain("ayrinti.bedesten: engel_sonrasi_bos");

    // Sınır: tam 120 sn içeridir; 121 sn dışarıdadır.
    expect(zarflariBirlestir(bos, engel(ENGEL_PENCERESI_MS), new Set(), { simdi: SIMDI }).durum).toBe("kaynak_erisilemedi");
    expect(zarflariBirlestir(bos, engel(ENGEL_PENCERESI_MS + 1000), new Set(), { simdi: SIMDI }).durum).toBe("sonuc_yok");
    // Engel yok / okunamayan zaman: yeni engel varsayılmaz.
    expect(zarflariBirlestir(bos, {}, new Set(), { simdi: SIMDI }).durum).toBe("sonuc_yok");
    expect(zarflariBirlestir(bos, { bedesten: "dün" }, new Set(), { simdi: SIMDI }).durum).toBe("sonuc_yok");
    // Sonucu olan parça etkilenmez.
    expect(zarflariBirlestir([parca("bedesten", [bedestenKunye("b1")])], engel(10_000), new Set(), { simdi: SIMDI }).durum).toBe("sonuc_var");
    // Başka kaynağın engeli bu kaynağın boş sonucunu etkilemez.
    expect(zarflariBirlestir(bos, { yargitay: istanbulZamani(SIMDI - 1000) }, new Set(), { simdi: SIMDI }).durum).toBe("sonuc_yok");

    // Uçtan uca: bekçi `durum()` kovada yakın engel bildiriyor.
    const d = duzen();
    d.bekci.durumlar["yargitay"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 30_000), son_kanarya: {} };
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("hiz_siniri");
    expect(z.kaynaklar_durumu.find((k) => k.kaynak === "bedesten")?.durum).toBe("tamam");
    expect(z.kaynaklar_durumu.filter((k) => k.kaynak === "yargitay").every((k) => k.durum === "erisilemedi" && k.sebep === "hiz_siniri")).toBe(true);
    // Eski engel: sonuç yok.
    d.bekci.durumlar["yargitay"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 600_000), son_kanarya: {} };
    expect((await federasyonAra(d.ctx, { metin: "kira" })).durum).toBe("sonuc_yok");
  });

  test("test_bozuk_kanarya_ayristirma_kaymasi", async () => {
    const bozuk = new Set(["yargitay"]);
    const z = gecerli(
      zarflariBirlestir([hataParca("yargitay", "ayristirma", "isci_sonuc_semasi"), hataParca("bedesten", "ayristirma")], {}, bozuk, { simdi: SIMDI }),
    );
    // Yalnız bozuk kanaryalı kaynağın `ayristirma` hatası kayma sayılır.
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.sebep])).toEqual([
      ["yargitay", "ayristirma_kaymasi"],
      ["bedesten", "ayristirma"],
    ]);
    expect(z.sebep).toBe("ayristirma_kaymasi");
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");

    // Başarılı parçaya da uyarı eklenir (veri eksik/kaymış olabilir).
    const tamam = zarflariBirlestir([parca("yargitay", [yargitayKunye("u1")])], {}, bozuk, { simdi: SIMDI });
    expect(tamam.durum).toBe("sonuc_var");
    expect(tamam.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(tamam.agent_action_hint).toBe("proceed_with_caveat");
    // Bozuk kaynak yoksa uyarı da yok.
    expect(zarflariBirlestir([parca("yargitay", [yargitayKunye("u1")])], {}, new Set(), { simdi: SIMDI }).uyari).not.toContain("ayristirma_kaymasi_olasi");

    // Uçtan uca: kanarya `bozuk`, işçi şemaya uymayan gövde verdi (kayma).
    const d = duzen();
    d.bekci.durumlar["yargitay"] = {
      devre: "kapali",
      son_kanarya: { yargitay: { kaynak: "yargitay", zaman: istanbulZamani(SIMDI), durum: "bozuk", toplam: 0 } },
    };
    d.bekci.yanit("yargitay", "ara", { tamam: true, veri: { ogeler: "bozuk", toplam: "x" } });
    const e2e = gecerli(await federasyonAra(d.ctx, KARISIK));
    expect(e2e.kaynaklar_durumu.filter((k) => k.kaynak === "yargitay").map((k) => k.sebep)).toEqual(["ayristirma_kaymasi", "ayristirma_kaymasi"]);
    expect(e2e.uyari).toContain("ayristirma_kaymasi_olasi");
  });
});

// --- yönlendirme ve zarf ---------------------------------------------------------------------------------------------------

const YARGITAY_ILK_DERECE_HUKUK = ["İş", "Aile", "Tüketici", "Asliye Hukuk", "Asliye Ticaret", "Sulh Hukuk", "İcra"];
const YARGITAY_ILK_DERECE_CEZA = ["Ağır Ceza", "Asliye Ceza", "Sulh Ceza", "Çocuk", "İnfaz Hakimliği"];

describe("yönlendirme ve zarf", () => {
  test("test_yonlendirme_manifest_kapsamindan_gelir", () => {
    // Düzey verilmezse yalnız yüksek yargı: ilk derece adları taşıyan Yargıtay parçası ve Bedesten'in alt düzey türleri plana girmez. Alan verilmezse üç alan da sorulur, istek sayısı artmaz.
    expect(yonlendir({ metin: "kira" }, manifestler())).toEqual([
      { kaynak: "bedesten", islem: "ara", parametreler: { turler: ["YARGITAYKARARI", "KYB", "DANISTAYKARAR"], phrase: "+kira", sayfa: 1, boyut: 10 } },
      { kaynak: "yargitay", islem: "ara", parametreler: { metin: "kira", sayfa: 0, boyut: 10 } },
    ]);
    const alansiz = yonlendir(KARISIK, manifestler());
    expect(alansiz.map((p) => p.kaynak)).toEqual(["bedesten", "yargitay", "yargitay"]);
    expect(alansiz[0]!.parametreler["turler"]).toEqual(["YARGITAYKARARI", "KYB", "DANISTAYKARAR", "ISTINAFHUKUK", "YERELHUKUK"]);
    expect(alansiz[2]!.parametreler["mahkeme_turu_adlari"]).toEqual([...YARGITAY_ILK_DERECE_CEZA, ...YARGITAY_ILK_DERECE_HUKUK, "İdare", "Vergi"]);

    const HUKUK = { ...KARISIK, alan: ["hukuk"] } satisfies KararAraGirdisi;
    const karisik = yonlendir(HUKUK, manifestler());
    expect(karisik).toEqual([
      {
        kaynak: "bedesten",
        islem: "ara",
        parametreler: { turler: ["YARGITAYKARARI", "KYB", "ISTINAFHUKUK", "YERELHUKUK"], phrase: "+kira", sayfa: 1, boyut: 10 },
      },
      { kaynak: "yargitay", islem: "ara", parametreler: { metin: "kira", sayfa: 0, boyut: 10 } },
      {
        kaynak: "yargitay",
        islem: "ara",
        parametreler: { metin: "kira", mahkeme_turu_adlari: YARGITAY_ILK_DERECE_HUKUK, sayfa: 0, boyut: 10 },
      },
    ]);

    // Test manifesti değişince yönlendirme de değişir: koddaki hiçbir tabloya bağlı değildir.
    const istinafsiz = manifestler((m) => {
      m.kaynaklar["bedesten"]!.kapsam = m.kaynaklar["bedesten"]!.kapsam.filter((k) => k.mahkeme_duzeyi !== "istinaf");
    });
    expect(yonlendir(HUKUK, istinafsiz)[0]!.parametreler["turler"]).toEqual(["YARGITAYKARARI", "KYB", "YERELHUKUK"]);

    const baskaListe = manifestler((m) => {
      const k = m.kaynaklar["yargitay"]!.kapsam.find((x) => x.mahkeme_duzeyi === "ilk_derece" && x.alan === "hukuk")!;
      k.mahkeme_turu_adlari = ["Test Mahkemesi"];
    });
    expect(yonlendir(HUKUK, baskaListe)[2]!.parametreler["mahkeme_turu_adlari"]).toEqual(["Test Mahkemesi"]);

    const bedestensiz = manifestler((m) => {
      delete m.kaynaklar["bedesten"];
    });
    expect(yonlendir(HUKUK, bedestensiz).map((p) => p.kaynak)).toEqual(["yargitay", "yargitay"]);

    // Yeni kapsam kaydı (idare / yüksek yargı Yargıtay'a eklendi): aynı istek artık oraya da gider.
    expect(yonlendir({ metin: "kira", alan: ["idare"], mahkeme_duzeyi: ["yuksek_yargi"] }, manifestler()).map((p) => p.kaynak)).toEqual(["bedesten"]);
    const idareli = manifestler((m) => {
      m.kaynaklar["yargitay"]!.kapsam.push({ alan: "idare", mahkeme_duzeyi: "yuksek_yargi" });
    });
    expect(yonlendir({ metin: "kira", alan: ["idare"], mahkeme_duzeyi: ["yuksek_yargi"] }, idareli).map((p) => p.kaynak)).toEqual(["bedesten", "yargitay"]);

    // Mevzuat ve RG kaynakları karar aramasına katılmaz.
    expect(new Set(karisik.map((p) => p.kaynak))).toEqual(new Set(["bedesten", "yargitay"]));
  });

  test("test_aktif_olmayan_kaynak_plana_alinmaz_tek_kapsam_disi_notu (R3 M-4)", async () => {
    const d = duzen({
      manifestler: manifestler((m) => {
        m.kaynaklar["bedesten"]!.durum = "olculecek";
      }),
    });
    d.bekci.yanit("yargitay", "ara", (i) => arama(i.govde && (i.govde as { mahkeme_turu_adlari?: unknown }).mahkeme_turu_adlari === undefined ? [yargitayKunye("u1")] : []));
    const z = gecerli(await federasyonAra(d.ctx, KARISIK));
    // Aktif olmayan kaynak plana HİÇ girmez: çağrı yok, kovası için durum sorulmaz, kalıcı `kaynak_aktif_degil` satırı ve `ayrinti.*` notu yok.
    expect(d.bekci.kaynaga("bedesten")).toEqual([]);
    expect(d.bekci.durumCagrilari).toEqual(["yargitay"]);
    expect(new Set(z.kaynaklar_durumu.map((k) => k.kaynak))).toEqual(new Set(["yargitay"])); // yargitay'ın iki planlı parçası vardır (aşağıdaki M-3 notu)
    expect(z.kaynaklar_durumu.some((k) => k.sebep === "kaynak_aktif_degil")).toBe(false);
    expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("ayrinti.bedesten"))).toBe(false);
    expect(z.durum).toBe("sonuc_var");
    // TEK "kapsam dışı" notu: hangi kaynak ve neden.
    const kapsamDisi = z.sorgu_yorumu.notlar.filter((n) => n.startsWith("kapsam_disi:"));
    expect(kapsamDisi).toEqual(["kapsam_disi: bedesten (olculecek): kaynak aktif olmadığı için sorgulanmadı"]);

    // Birden çok pasif kaynak yine TEK not: manifest sırasıyla.
    const iki = duzen({
      manifestler: manifestler((m) => {
        m.kaynaklar["bedesten"]!.durum = "olculecek";
        m.kaynaklar["yargitay"]!.durum = "kapali";
        m.kaynaklar["aym"]!.durum = "izin_bekliyor";
      }),
    });
    const zi = gecerli(await federasyonAra(iki.ctx, { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] }));
    expect(iki.bekci.cagrilar).toEqual([]);
    expect(zi.sorgu_yorumu.notlar.filter((n) => n.startsWith("kapsam_disi:"))).toHaveLength(1);
    const not = zi.sorgu_yorumu.notlar.find((n) => n.startsWith("kapsam_disi:"))!;
    for (const parca of ["bedesten (olculecek)", "yargitay (kapali)", "aym (izin_bekliyor)"]) expect(not, parca).toContain(parca);

    // Hepsi aktif değilse (gerçek manifestlerin bugünkü hali): kaynak_erisilemedi(kaynak_aktif_degil), çağrı yok.
    const hepsiKapali = duzen({
      manifestler: manifestler((m) => {
        for (const k of Object.values(m.kaynaklar)) k.durum = "olculecek";
      }),
    });
    const z2 = gecerli(await federasyonAra(hepsiKapali.ctx, { metin: "kira" }));
    expect(z2.durum).toBe("kaynak_erisilemedi");
    expect(z2.sebep).toBe("kaynak_aktif_degil");
    expect(z2.kapsam_notu).toBe("kamuya_acik_kaynak_yok");
    expect(hepsiKapali.bekci.cagrilar).toEqual([]);
    expect(hepsiKapali.bekci.durumCagrilari).toEqual([]);
  });

  test("R3 M-4: kapalı Yargıtay + sağlıklı Bedesten: kalıcı kaynak_aktif_degil satırı ve caveat gürültüsü yok (gerçek manifestlerin bugünkü hali)", async () => {
    const d = duzen({ manifestler: manifestler((m) => void (m.kaynaklar["yargitay"]!.durum = "kapali")) });
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: expect.any(Number) }]);
    expect(z.agent_action_hint).toBe("auto_proceed");
    // Yargıtay kararları Bedesten'de arandı: «sorgulanmadı» denseydi ajan Yargıtay'ın hiç aranmadığını sanırdı.
    expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("kapsam_disi:"))).toEqual(["kapsam_disi: yargitay (kapali): Yargıtay'ın kendi sitesi sorulmadı; Yargıtay kararları Bedesten'de arandı"]);
    expect(d.bekci.kaynaga("yargitay")).toEqual([]);
  });

  test.each<[string, KararAraGirdisi, string[]]>([
    ["yalnız Danıştay", { metin: "kira", alan: ["idare"] }, []],
    ["yalnız istinaf", { metin: "kira", mahkeme_duzeyi: ["istinaf"], alan: ["hukuk"] }, []],
    ["Yargıtay'ın sitesindeki ilk derece kararları da istendi", KARISIK, ["kapsam_disi: yargitay (kapali): kaynak aktif olmadığı için sorgulanmadı"]],
  ])("kapalı Yargıtay, %s: Yargıtay kararlarının Bedesten'de arandığı yazılmaz", (_ad, girdi, beklenen) => {
    const kapali = manifestler((x) => void (x.kaynaklar["yargitay"]!.durum = "kapali"));
    expect(yonlendirmeDetayi(girdi, kapali).notlar.filter((n) => n.startsWith("kapsam_disi:"))).toEqual(beklenen);
  });

  test("kapalı Yargıtay ile birlikte başka pasif kaynak da varsa genel söz yalnız onun için yazılır", () => {
    const kapali = manifestler((x) => {
      x.kaynaklar["yargitay"]!.durum = "kapali";
      x.kaynaklar["aym"]!.durum = "izin_bekliyor";
    });
    expect(yonlendirmeDetayi({ metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] }, kapali).notlar.filter((n) => n.startsWith("kapsam_disi:"))).toEqual([
      "kapsam_disi: aym (izin_bekliyor): kaynak aktif olmadığı için sorgulanmadı",
      "kapsam_disi: yargitay (kapali): Yargıtay'ın kendi sitesi sorulmadı; Yargıtay kararları Bedesten'de arandı",
    ]);
  });

  test("R3 M-4: pasif kaynağın kapsamı olmayan istekte kapsam dışı notu yazılmaz; kapsam boşluğu aktif kaynaklara göre hesaplanır", () => {
    // `kaynak: yargitay` kapalı; `alan: idare` isteği yalnız yargitay kapsamındaysa (test manifestinde) aktif kaynaklarla kapsanmaz → kamuya_acik_kaynak_yok.
    const m = manifestler((x) => {
      x.kaynaklar["yargitay"]!.durum = "kapali";
      x.kaynaklar["yargitay"]!.kapsam.push({ alan: "idare", mahkeme_duzeyi: "yuksek_yargi" });
    });
    const ayrinti = yonlendirmeDetayi({ metin: "kira", alan: ["idare"], mahkeme_duzeyi: ["yuksek_yargi"] }, m);
    expect(ayrinti.plan.map((p) => p.kaynak)).not.toContain("yargitay");
    expect(ayrinti.notlar.filter((n) => n.startsWith("kapsam_disi:"))).toEqual(["kapsam_disi: yargitay (kapali): kaynak aktif olmadığı için sorgulanmadı"]);
    // Eşleşmeyen pasif kaynak (isteğin düzey/alanıyla kesişmiyor) not üretmez.
    const kapsamsiz = yonlendirmeDetayi({ metin: "kira", mahkeme_duzeyi: ["istinaf"], alan: ["hukuk"] }, manifestler((x) => { x.kaynaklar["yargitay"]!.durum = "kapali"; }));
    expect(kapsamsiz.notlar.some((n) => n.startsWith("kapsam_disi:"))).toBe(false);
  });

  test("R3 M-3: aynı kaynağın birden çok planlı parçası (aym: NormDenetimi + BireyselBasvuru) kaynaklar_durumu'nda ayırt edilir (tek not, plan sırası)", async () => {
    const d = duzen();
    d.bekci.yanit("aym", "ara", () => arama([], 0));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira", mahkeme_duzeyi: ["anayasa"] }));
    expect(z.kaynaklar_durumu.filter((k) => k.kaynak === "aym")).toHaveLength(2);
    const not = z.sorgu_yorumu.notlar.filter((n) => n.startsWith("kaynaklar_durumu:"));
    expect(not).toEqual(["kaynaklar_durumu: aym 2 girdi taşır (plan sırasıyla: NormDenetimi, BireyselBasvuru)"]);
    // Tek parçalı kaynaklar için not yazılmaz.
    // Yargıtay'ın iki planlı parçası (kaynağın tamamı + mahkeme türü listeli) etiketsizdir: `parca<n>`; Bedesten tek parçalıdır, not almaz.
    const dy = duzen();
    dy.bekci.yanit("yargitay", "ara", () => arama([], 0));
    const y = gecerli(await federasyonAra(dy.ctx, KARISIK));
    const yNotlari = y.sorgu_yorumu.notlar.filter((n) => n.startsWith("kaynaklar_durumu:"));
    expect(yNotlari).toEqual(["kaynaklar_durumu: yargitay 2 girdi taşır (plan sırasıyla: parca1, parca2)"]);
    expect(yNotlari.join()).not.toContain("bedesten");
  });

  test("test_bos_plan_sonuc_yok_degil", async () => {
    const girdi = { metin: "kira", mahkeme_duzeyi: ["istinaf" as const], alan: ["ceza" as const] };
    expect(yonlendir(girdi, manifestler())).toEqual([]);
    const d = duzen();
    const z = gecerli(await federasyonAra(d.ctx, girdi));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("kaynak_aktif_degil");
    expect(z.kapsam_notu).toBe("kamuya_acik_kaynak_yok");
    expect(z.kaynaklar_durumu).toEqual([]);
    expect(z.sonuclar).toEqual([]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(d.bekci.cagrilar).toEqual([]);

    // Birleştirici de parçasız girdide asla `sonuc_yok` dönmez.
    const bos = zarflariBirlestir([], {}, new Set(), { simdi: SIMDI });
    expect(bos.durum).toBe("kaynak_erisilemedi");
    expect(bos.sebep).toBe("kaynak_aktif_degil");

    // Hiç kaynağı olmayan manifest de boş plandır.
    const kaynaksiz = duzen({ manifestler: { kaynaklar: {} } });
    expect((await federasyonAra(kaynaksiz.ctx, { metin: "kira" })).durum).toBe("kaynak_erisilemedi");
  });

  test("test_anayasa_alan_suzgecsiz", () => {
    const norm = { tip: "NormDenetimi", sorgu: "+xyz", sayfa: 1, boyut: 10 };
    const bireysel = { tip: "BireyselBasvuru", sorgu: "+xyz", sayfa: 1, boyut: 10 };
    for (const alan of [undefined, ["ceza" as const], ["idare" as const], ["hukuk" as const, "ceza" as const]]) {
      const plan = yonlendir({ metin: "xyz", mahkeme_duzeyi: ["anayasa"], ...(alan === undefined ? {} : { alan }) }, manifestler());
      expect(plan).toEqual([
        { kaynak: "aym", islem: "ara", parametreler: norm },
        { kaynak: "aym", islem: "ara", parametreler: bireysel },
      ]);
    }
    // Anayasa yalnız açıkça istenirse sorgulanır.
    expect(yonlendir({ metin: "xyz" }, manifestler()).some((p) => p.kaynak === "aym")).toBe(false);
    expect(yonlendir({ metin: "xyz", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"] }, manifestler()).some((p) => p.kaynak === "aym")).toBe(false);
    // Başka düzeylerle birlikte istenirse alan süzgeci yalnız diğerlerine uygulanır.
    const karisik = yonlendir({ metin: "xyz", mahkeme_duzeyi: ["anayasa", "istinaf"], alan: ["ceza"] }, manifestler());
    expect(karisik.map((p) => p.kaynak)).toEqual(["aym", "aym"]);
    // Anayasa ve ceza için kapsam eksiği yok: not da yok.
    expect(yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["anayasa"], alan: ["ceza"] }, manifestler()).kapsamNotu).toBeNull();
  });

  test("test_bedesten_turler_yalniz_bedesten", async () => {
    const plan = yonlendir({ metin: "xyz", bedesten_turler: ["KYB"] }, manifestler());
    expect(plan).toEqual([{ kaynak: "bedesten", islem: "ara", parametreler: { turler: ["KYB"], phrase: "+xyz", sayfa: 1, boyut: 10 } }]);

    // Diğer yönlendirme süzgeçleri yok sayılır ve bu SESSİZ olmaz.
    const detay = yonlendirmeDetayi(
      { metin: "xyz", bedesten_turler: ["KYB", "DANISTAYKARAR"], mahkeme_duzeyi: ["anayasa"], alan: ["ceza"], daire: "9. Hukuk Dairesi" },
      manifestler(),
    );
    expect(detay.plan).toEqual([
      { kaynak: "bedesten", islem: "ara", parametreler: { turler: ["KYB", "DANISTAYKARAR"], phrase: "+xyz", birim_adi: "9. Hukuk Dairesi", sayfa: 1, boyut: 10 } },
    ]);
    expect(detay.uyarilar).toEqual(["filtre_yok_sayildi"]);
    expect(detay.notlar.join(" ")).toContain("mahkeme_duzeyi, alan");
    expect(detay.kapsamNotu).toBeNull();

    const d = duzen();
    const z = gecerli(await federasyonAra(d.ctx, { metin: "xyz", bedesten_turler: ["KYB"], alan: ["idare"] }));
    expect(d.bekci.cagrilar.map((c) => c.istek.kaynak)).toEqual(["bedesten"]);
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.kaynak).toBe("bedesten");
    // Yok sayılan süzgeç yoksa uyarı da yok.
    const temiz = gecerli(await federasyonAra(d.ctx, { metin: "xyz", bedesten_turler: ["KYB"] }));
    expect(temiz.uyari).toEqual([]);
    expect(temiz.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("test_agir_ceza_ilk_derece_yalniz_yargitay_ve_kapsam_notu", async () => {
    const girdi = { metin: "xyz", mahkeme_duzeyi: ["ilk_derece" as const], alan: ["ceza" as const] };
    expect(yonlendir(girdi, manifestler())).toEqual([
      { kaynak: "yargitay", islem: "ara", parametreler: { metin: "xyz", mahkeme_turu_adlari: YARGITAY_ILK_DERECE_CEZA, sayfa: 0, boyut: 10 } },
    ]);
    expect(yonlendirmeDetayi(girdi, manifestler()).kapsamNotu).toBe("kamuya_acik_kaynak_yok");
    // İdare ilk derece de aynı.
    const idare = yonlendirmeDetayi({ ...girdi, alan: ["idare"] }, manifestler());
    expect(idare.plan.map((p) => p.parametreler["mahkeme_turu_adlari"])).toEqual([["İdare", "Vergi"]]);
    expect(idare.kapsamNotu).toBe("kamuya_acik_kaynak_yok");
    // `mahkeme_turu` yalnız eşleşen adlara daraltır (manifestteki yazımla).
    const dar = yonlendir({ ...girdi, mahkeme_turu: ["ağır ceza"] }, manifestler());
    expect(dar[0]!.parametreler["mahkeme_turu_adlari"]).toEqual(["Ağır Ceza"]);
    // Hukuk ilk derece: kapsam notu yok.
    expect(yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["ilk_derece"] }, manifestler()).kapsamNotu).toBeNull();
    // İstenen (düzey × alan) çiftlerinden biri hiçbir manifestte yoksa (istinaf + idare) kısmi plan da not taşır; sorgulanabilenler yine sorgulanır.
    const kismi = yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"], alan: ["idare"] }, manifestler());
    expect(kismi.plan.map((p) => p.kaynak)).toEqual(["bedesten"]);
    expect(kismi.plan[0]!.parametreler["turler"]).toEqual(["DANISTAYKARAR"]);
    expect(kismi.kapsamNotu).toBe("kamuya_acik_kaynak_yok");
    // `mahkeme_turu` süzgeci uygulanabildiği kaynaklarla sınırlıdır ve bu notla bildirilir; listesiz kaynaklar (Bedesten, AYM) sorgulanmaz.
    const turlu = yonlendirmeDetayi({ metin: "xyz", mahkeme_turu: ["Aile"] }, manifestler());
    expect(turlu.plan.map((p) => [p.kaynak, p.parametreler["mahkeme_turu_adlari"]])).toEqual([["yargitay", ["Aile"]]]);
    expect(turlu.notlar.join(" ")).toContain("mahkeme_turu süzgeci");
    expect(yonlendir({ metin: "xyz", mahkeme_turu: ["Olmayan Mahkeme"] }, manifestler())).toEqual([]);

    const d = duzen();
    d.bekci.yanit("yargitay", "ara", arama([yargitayKunye("u1")]));
    const z = gecerli(await federasyonAra(d.ctx, girdi));
    expect(d.bekci.cagrilar.map((c) => c.istek.kaynak)).toEqual(["yargitay"]);
    expect(z.kapsam_notu).toBe("kamuya_acik_kaynak_yok");
    expect(z.durum).toBe("sonuc_var");
  });

  test("test_yerel_sonuc_secki_notu", async () => {
    const yerel = zarflariBirlestir([parca("bedesten", [yerelKunye("y1")])], {}, new Set(), { simdi: SIMDI });
    expect(yerel.kapsam_notu).toBe("secki");
    const istinaf = zarflariBirlestir([parca("bedesten", [bedestenKunye("i1", { tur: "ISTINAFHUKUK" })])], {}, new Set(), { simdi: SIMDI });
    expect(istinaf.kapsam_notu).toBe("secki");
    const yargitay = zarflariBirlestir([parca("bedesten", [bedestenKunye("b1")]), parca("yargitay", [yargitayKunye("u9", { esas_no: "2020/1" })])], {}, new Set(), { simdi: SIMDI });
    expect(yargitay.kapsam_notu).toBeNull();
    // Yüksek öncelikli not seçkiyi bastırır.
    const oncelik = zarflariBirlestir([parca("bedesten", [yerelKunye("y1")])], {}, new Set(), { simdi: SIMDI, kapsamNotu: "kamuya_acik_kaynak_yok" });
    expect(oncelik.kapsam_notu).toBe("kamuya_acik_kaynak_yok");
    expect(kapsamNotu(["secki", "kaynak_kapali"])).toBe("kaynak_kapali");
    expect(kapsamNotu(["secki", "kaynak_kapali", "kamuya_acik_kaynak_yok"])).toBe("kamuya_acik_kaynak_yok");
    expect(kapsamNotu([null, undefined])).toBeNull();

    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([yerelKunye("y1")]));
    expect(gecerli(await federasyonAra(d.ctx, KARISIK)).kapsam_notu).toBe("secki");
  });

  test("test_dedupe_yargitay_tercih_es_kimlik", () => {
    const b = bedestenKunye("B1");
    const y = yargitayKunye("U1");
    const z = gecerli(zarflariBirlestir([parca("bedesten", [b], 40), parca("yargitay", [y], 25)], {}, new Set(), { simdi: SIMDI }));
    // Sonuç Yargıtay kaynaklı kayıttır; Bedesten'in kimliği `es_kimlikler`e düşer.
    expect(z.sonuclar).toHaveLength(1);
    const kayit = z.sonuclar[0] as Kunye;
    expect(kayit.kimlik).toBe("yargitay:U1");
    expect(kayit.es_kimlikler).toEqual(["bedesten:B1"]);
    // Toplam parçaların toplamıdır (tekilleştirme öncesi); her parça `kaynaklar_durumu`nda kalır.
    expect(z.toplam).toBe(65);
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.toplam])).toEqual([["bedesten", 40], ["yargitay", 25]]);
    // Sıra ters olsa da Yargıtay kazanır.
    const ters = zarflariBirlestir([parca("yargitay", [y]), parca("bedesten", [b])], {}, new Set(), { simdi: SIMDI });
    expect((ters.sonuclar[0] as Kunye).kimlik).toBe("yargitay:U1");
    expect((ters.sonuclar[0] as Kunye).es_kimlikler).toEqual(["bedesten:B1"]);

    // Yargıtay kaydı yoksa ilk gelen kalır; ek kimlikler tekrarsız.
    const iki = kunyeleriTekillestir([bedestenKunye("B1"), bedestenKunye("B2"), bedestenKunye("B1")]) as Kunye[];
    expect(iki).toHaveLength(1);
    expect(iki[0]!.kimlik).toBe("bedesten:B1");
    expect(iki[0]!.es_kimlikler).toEqual(["bedesten:B2"]);
    // Mevcut `es_kimlikler` korunur ve kazananın kendi kimliği kendi listesine girmez.
    const mevcut = kunyeleriTekillestir([yargitayKunye("U1", { es_kimlikler: ["bedesten:Z"] }), bedestenKunye("B1"), bedestenKunye("Z")]) as Kunye[];
    expect(mevcut[0]!.es_kimlikler).toEqual(["bedesten:Z", "bedesten:B1"]);

    // Anahtar: (mahkeme, slug(daire), esas, karar). Farklı daire / numara birleşmez; yazım farkı (büyük harf, boşluk, sıfır) birleşir.
    const farkli = kunyeleriTekillestir([
      yargitayKunye("A", { daire: "9. Hukuk Dairesi" }),
      yargitayKunye("B", { daire: "10. Hukuk Dairesi" }),
      yargitayKunye("C", { esas_no: "2024/513" }),
      yargitayKunye("D", { karar_no: "2025/881" }),
    ]);
    expect(farkli).toHaveLength(4);
    const ayni = kunyeleriTekillestir([yargitayKunye("A"), bedestenKunye("B", { daire: "9. HUKUK DAİRESİ", esas_no: "2024 / 0512", karar_no: "2025-880" })]);
    expect(ayni).toHaveLength(1);

    // Esas ya da karar numarası olmayan kayıtlar birleştirilmez (bilinmeyenler eşit sayılmaz).
    const eksik = kunyeleriTekillestir([yargitayKunye("A", { karar_no: null }), bedestenKunye("B", { karar_no: null })]);
    expect(eksik).toHaveLength(2);
    // Karar olmayan öğeler dokunulmadan geçer.
    const mevzuat: Sonuc = {
      tip: "mevzuat",
      kaynak: "bedesten",
      kimlik: "bedesten_mevzuat:1",
      mevzuat_no: "6098",
      ad: "TBK",
      tur: "Kanun",
      tertip: null,
      rg_tarihi: null,
      rg_sayisi: null,
      gerekce_id: null,
      resmi_link: "https://x.test/1",
      tr_uri: null,
      ...AYRILMIS,
    };
    expect(kunyeleriTekillestir([mevzuat, mevzuat])).toHaveLength(2);
  });

  test("test_arac_butcesi_asan_parca_zaman_asimi", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    d.bekci.yanit("yargitay", "ara", () => askida());
    let sonuc: Zarf | undefined;
    const bekleyen = federasyonAra(d.ctx, KARISIK).then((z) => (sonuc = z));
    await gercekBekle(15);
    expect(sonuc).toBeUndefined(); // Yargıtay parçaları bitmedi
    await d.saat.ilerle(ARAC_BUTCESI_MS - 1);
    expect(sonuc).toBeUndefined(); // bütçe henüz dolmadı
    await d.saat.ilerle(1);
    await bekleyen;
    const z = gecerli(sonuc!);
    expect(z.durum).toBe("sonuc_var");
    expect(z.kaynaklar_durumu.map((k) => [k.kaynak, k.durum, k.sebep])).toEqual([
      ["bedesten", "tamam", null],
      ["yargitay", "erisilemedi", "zaman_asimi"],
      ["yargitay", "erisilemedi", "zaman_asimi"],
    ]);
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: arac_butcesi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");

    // Hiçbir parça yetişmezse: kaynak_erisilemedi(zaman_asimi), asla sonuc_yok.
    const hepsiAskida = duzen();
    hepsiAskida.bekci.yanit("bedesten", "ara", () => askida()).yanit("yargitay", "ara", () => askida());
    const tum = federasyonAra(hepsiAskida.ctx, { metin: "kira" });
    await gercekBekle(15);
    await hepsiAskida.saat.ilerle(ARAC_BUTCESI_MS);
    const zt = gecerli(await tum);
    expect(zt.durum).toBe("kaynak_erisilemedi");
    expect(zt.sebep).toBe("zaman_asimi");
  });
});

// --- karar_getir zinciri ---------------------------------------------------------------------------------------------------------

describe("get zinciri", () => {
  /** Bir künyeyi önbelleğe (sahte KV) yazar. */
  async function onbellegeKoy(d: Duzen, ...kunyeler: Sonuc[]): Promise<void> {
    await kunyeKaydet(d.ctx.env, kunyeler);
  }

  test("saklı künye 1 saniyede okunamazsa Yargıtay yedeği yine denenir; hiç okunamazsa sebep süredir", async () => {
    const kur = async (ms: number): Promise<Duzen> => {
      const d = duzen();
      await onbellegeKoy(d, bedestenKunye("B1"));
      yavasKv(d, ms);
      d.bekci
        .yanit("bedesten", "getir", hata("http_404", "belge_servisi"))
        .yanit("yargitay", "ara", arama([yargitayKunye("U1")]))
        .yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
      return d;
    };
    const d = await kur(1_500);
    const { zarf } = await saatle(d, kararGetir(d.ctx, { kimlik: "bedesten:B1" }));
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.uyari).toContain("bedesten_metin_servisi_yok");

    const e = await kur(Infinity);
    const r = await saatle(e, kararGetir(e.ctx, { kimlik: "bedesten:B1" }));
    gecerli(r.zarf);
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
    expect(r.zarf.uyari).not.toContain("eslesme_belirsiz");
    expect(JSON.stringify(r.zarf)).toContain("saklı künye okunamadı");
    expect(JSON.stringify(r.zarf)).not.toContain("önbellekte yok");
    expect(e.bekci.cagrilar.map((c) => c.istek.kaynak)).toEqual(["bedesten"]);
    expect(e.saat.bekleyen).toBe(0);
  });

  test("test_bedesten_yargitay_karari_404te_kunyeden_yargitaya_duser", async () => {
    const d = duzen();
    await onbellegeKoy(d, bedestenKunye("B1"));
    const belge = await belgeUret();
    d.bekci
      .yanit("bedesten", "getir", hata("http_404", "belge_servisi"))
      .yanit("yargitay", "ara", arama([yargitayKunye("U2", { esas_no: "2024/513" }), yargitayKunye("U1")]))
      .yanit("yargitay", "getir", belgeYaniti(belge));

    const { zarf, belge: donen } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    gecerli(zarf);
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.uyari).toContain("bedesten_metin_servisi_yok");
    expect(zarf.belgeler).toHaveLength(1);
    expect(zarf.belgeler[0]!.metin).toBe(belge.metin);
    expect(zarf.belgeler[0]!.rol).toBe("ana");
    const kunye = zarf.belgeler[0]!.kunye as Kunye;
    expect(kunye.kimlik).toBe("yargitay:U1");
    expect(kunye.es_kimlikler).toEqual(["bedesten:B1"]);
    expect(zarf.kaynaklar_durumu).toEqual([
      { kaynak: "bedesten", durum: "erisilemedi", sebep: "http_404", toplam: null },
      { kaynak: "yargitay", durum: "tamam", sebep: null, toplam: null },
    ]);
    expect(zarf.kaynak).toBe("bedesten,yargitay");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(donen?.metin).toBe(belge.metin);
    expect(donen?.ham_b64).toBeNull(); // ham bayt çağırana taşınmaz
    expect((donen?.kunye as Kunye).kimlik).toBe("yargitay:U1");

    // Çağrı sırası ve gövdeler.
    expect(d.bekci.cagrilar.map((c) => `${c.istek.kaynak}/${c.istek.islem}`)).toEqual(["bedesten/getir", "yargitay/ara", "yargitay/getir"]);
    expect(d.bekci.cagrilar[0]!.istek.govde).toEqual({ document_id: "B1" });
    expect(d.bekci.cagrilar[1]!.istek.govde).toEqual({
      esas_yil: 2024,
      esas_sira: 512,
      karar_yil: 2025,
      karar_sira: 880,
      daire_adlari: ["9. Hukuk Dairesi"],
      sayfa: 0,
      boyut: 100,
    });
    expect(d.bekci.cagrilar[2]!.istek.govde).toEqual({ uuid: "U1" });
    // Ham belge Yargıtay kimliğiyle arşive yazıldı.
    await d.arkaPlanBitti();
    expect([...d.r2.yazilanlar.keys()]).toEqual([`ham/yargitay/yargitay%3AU1/${belge.ham_sha256}`]);
  });

  test("esası dairesiyle yazılı genel kurul künyesi 404te Yargıtay'da düz numarayla eşleşir", async () => {
    const d = duzen();
    const kurul = { daire: "Hukuk Genel Kurulu", tr_uri: null };
    await onbellegeKoy(d, bedestenKunye("B1", { ...kurul, esas_no: "2017/(7)22-2122" }));
    const belge = await belgeUret();
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi")).yanit("yargitay", "ara", arama([yargitayKunye("U1", { ...kurul, esas_no: "2017/2122" })])).yanit("yargitay", "getir", belgeYaniti(belge));
    const { zarf } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    expect(zarf.belgeler[0]?.metin).toBe(belge.metin);
    expect(d.bekci.kaynaga("yargitay", "ara")[0]!.govde).toMatchObject({ esas_yil: 2017, esas_sira: 2122 });
    await d.arkaPlanBitti();
  });

  test("daireli esaslı canlı kayıt, künyesinden üretilen adresle aynı kararı açar", async () => {
    const d = duzen();
    const k = bedestenKunye("B7", { daire: "Hukuk Genel Kurulu", esas_no: "2017/(7)22-2122", tr_uri: null });
    const uri = kunyedenUri(k)!;
    expect(uri).toBe("tr://yargitay/hukuk-genel-kurulu/2017-2122/2025-880");
    const belge = await belgeUret();
    d.bekci.yanit("yargitay", "ara", arama([])).yanit("bedesten", "ara", arama([k])).yanit("bedesten", "getir", belgeYaniti(belge));
    const { zarf } = await kararGetir(d.ctx, { tr_uri: uri });
    expect(zarf.belgeler[0]?.metin).toBe(belge.metin);
    expect(d.bekci.kaynaga("bedesten", "getir")[0]!.govde).toEqual({ document_id: "B7" });
    await d.arkaPlanBitti();
  });

  test("karar_ara genel kurulun daireli esas yazımını kabul eder, kaynağa düz numara gider", async () => {
    for (const daire of ["Hukuk Genel Kurulu", undefined]) {
      const d = duzen();
      d.bekci.yanit("bedesten", "ara", arama([])).yanit("yargitay", "ara", arama([]));
      const z = await federasyonAra(d.ctx, { esas_no: "2017/(7)22-2122", ...(daire === undefined ? {} : { daire }) });
      expect(d.bekci.kaynaga("bedesten", "ara")[0]!.govde).toMatchObject({ esas_yil: 2017, esas_sira: 2122 });
      expect(z.sorgu_yorumu.notlar.join(" ")).toContain("2017/2122 arandı");
      await d.arkaPlanBitti();
    }
    for (const g of [{ esas_no: "2017/(7)22-2122", daire: "9. Hukuk Dairesi" }, { esas_no: "2017/(7)22-0" }, { esas_no: "2017/(7)-2122x" }, { karar_no: "2017/(7)22-2122", metin: "kira" }])
      await expect(federasyonAra(duzen().ctx, g), JSON.stringify(g)).rejects.toThrow(/esas_no|karar_no/);
    const uzun = `2017/(7)${" ".repeat(50_000)}x`;
    const bas = performance.now();
    await expect(federasyonAra(duzen().ctx, { esas_no: uzun })).rejects.toThrow(/esas_no/);
    expect(performance.now() - bas).toBeLessThan(500);
  });

  test("daireli esas yalnız Yargıtay genel kurul aramasıdır: daire yoksa Yargıtay'la sınırlanır, başka düzey reddedilir", async () => {
    const no = "2017/(7)22-2122";
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([])).yanit("yargitay", "ara", arama([]));
    const z = await federasyonAra(d.ctx, { esas_no: no });
    expect(d.bekci.kaynaga("bedesten", "ara")[0]!.govde).toMatchObject({ turler: ["YARGITAYKARARI", "KYB"] });
    expect(z.sorgu_yorumu.notlar.join(" ")).toContain("yalnız Yargıtay");
    expect(z.sorgu_yorumu.notlar.join(" ")).toContain("daire: \"Hukuk Genel Kurulu\" ya da \"Ceza Genel Kurulu\" ile sorun"); // canlıda aynı numaralı 10 karar geldi, kurulunki aralarında yoktu
    await d.arkaPlanBitti();
    for (const g of [{ mahkeme_duzeyi: ["anayasa"] }, { mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, { mahkeme_duzeyi: ["ilk_derece"] }, { alan: ["idare"] }, { mahkeme_turu: ["Asliye Ticaret"] }, { bedesten_turler: ["DANISTAYKARAR"] }, { daire: "Danıştay HGK" }] as Partial<KararAraGirdisi>[])
      await expect(federasyonAra(duzen().ctx, { esas_no: no, ...g }), JSON.stringify(g)).rejects.toThrow(/Genel Kurulu/);
    expect(AymAraGirdisi.safeParse({ esas_no: no }).success).toBe(false);
    expect(AymAraGirdisi.safeParse({ esas_no: "2017/2122" }).success).toBe(true);
    for (const daire of ["Yargıtay HGK", "Yargıtay Hukuk Genel Kurulu", "YCGK", "CGK"]) expect(KararAraGirdisi.safeParse({ esas_no: no, daire }).success, daire).toBe(daireCoz(daire) !== null);
    expect(KararAraGirdisi.safeParse({ esas_no: no, daire: "Yargıtay HGK" }).success).toBe(true);
  });

  test("test_kunye_cozumu_birden_fazla_eslesme_belirsiz", async () => {
    const d = duzen();
    await onbellegeKoy(d, bedestenKunye("B1"));
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi")).yanit("yargitay", "ara", arama([yargitayKunye("U1"), yargitayKunye("U2")]));
    const { zarf, belge } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    gecerli(zarf);
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_404");
    expect(zarf.uyari).toContain("eslesme_belirsiz");
    expect(zarf.belgeler).toEqual([]);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(belge).toBeUndefined();
    expect(d.bekci.kaynaga("yargitay", "getir")).toEqual([]); // belirsizse hiçbir metin seçilmez

    // Hiç eşleşme yoksa da aynı (esas numarası ya da daire farklı).
    const yok = duzen();
    await onbellegeKoy(yok, bedestenKunye("B1"));
    yok.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi")).yanit("yargitay", "ara", arama([yargitayKunye("U1", { esas_no: "2024/999" }), yargitayKunye("U3", { daire: "3. Hukuk Dairesi" })]));
    const sifir = await kararGetir(yok.ctx, { kimlik: "bedesten:B1" });
    expect(sifir.zarf.durum).toBe("kaynak_erisilemedi");
    expect(sifir.zarf.sebep).toBe("http_404");
    expect(sifir.zarf.uyari).toContain("eslesme_belirsiz");
    expect(yok.bekci.kaynaga("yargitay", "getir")).toEqual([]);

    // Yargıtay'a ulaşılamıyorsa: sebep onunki (sağlıksız kaynak "eşleşme yok" demek değildir).
    const kapali = duzen();
    await onbellegeKoy(kapali, bedestenKunye("B1"));
    kapali.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi")).yanit("yargitay", "ara", hata("tr_isci_cevrimdisi", "ag"));
    const z3 = (await kararGetir(kapali.ctx, { kimlik: "bedesten:B1" })).zarf;
    expect(z3.sebep).toBe("tr_isci_cevrimdisi");
    expect(z3.uyari).not.toContain("eslesme_belirsiz");
  });

  test("test_onbellekte_kunye_yoksa_eslesme_belirsiz", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
    const { zarf, belge } = await kararGetir(d.ctx, { kimlik: "bedesten:B9" });
    gecerli(zarf);
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_404");
    expect(zarf.uyari).toContain("eslesme_belirsiz");
    expect(zarf.belgeler).toEqual([]);
    expect(belge).toBeUndefined();
    expect(d.bekci.cagrilar.map((c) => `${c.istek.kaynak}/${c.istek.islem}`)).toEqual(["bedesten/getir"]);
  });

  test("test_tr_uri_kunye_aramasiyla_cozulur", async () => {
    const uri = "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880";
    const belge = await belgeUret();
    const d = duzen();
    d.bekci
      .yanit("yargitay", "ara", arama([yargitayKunye("U2", { esas_no: "2024/513" }), yargitayKunye("U1")]))
      .yanit("bedesten", "ara", arama([bedestenKunye("B1"), bedestenKunye("B7", { daire: "3. Hukuk Dairesi" })]))
      .yanit("yargitay", "getir", belgeYaniti(belge));
    const { zarf, belge: donen } = await kararGetir(d.ctx, { tr_uri: uri });
    gecerli(zarf);
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.belgeler[0]!.metin).toBe(belge.metin);
    // Aynı karar iki kaynaktan geldi: Yargıtay kaydı seçilir; metin Yargıtay'dan.
    expect((zarf.belgeler[0]!.kunye as Kunye).kimlik).toBe("yargitay:U1");
    expect((zarf.belgeler[0]!.kunye as Kunye).es_kimlikler).toEqual(["bedesten:B1"]);
    expect(donen?.metin).toBe(belge.metin);
    expect(d.bekci.kaynaga("yargitay", "ara")[0]!.govde).toEqual({ esas_yil: 2024, esas_sira: 512, karar_yil: 2025, karar_sira: 880, sayfa: 0, boyut: 100 });
    expect(d.bekci.kaynaga("bedesten", "ara")[0]!.govde).toEqual({
      turler: ["YARGITAYKARARI", "KYB"],
      esas_yil: 2024,
      esas_sira: 512,
      karar_yil: 2025,
      karar_sira: 880,
      sayfa: 1,
      boyut: 100,
    });
    expect(d.bekci.kaynaga("yargitay", "getir")[0]!.govde).toEqual({ uuid: "U1" });
    expect(d.bekci.kaynaga("bedesten", "getir")).toEqual([]);
    expect(zarf.kaynaklar_durumu.map((k) => [k.kaynak, k.durum])).toEqual([
      ["yargitay", "tamam"],
      ["bedesten", "tamam"],
    ]);

    // Aranan künyeler (tekilleştirme öncesi) önbelleğe girdi: ikinci çağrıda arama yok, doğrudan metin.
    await d.arkaPlanBitti();
    expect((await kunyeBul(d.ctx.env, uri))?.kimlik).toBe("yargitay:U1");
    expect((await kunyeBul(d.ctx.env, "bedesten:B1"))?.kimlik).toBe("bedesten:B1");
    d.bekci.cagrilar.length = 0;
    const ikinci = await kararGetir(d.ctx, { tr_uri: uri });
    expect(ikinci.zarf.durum).toBe("sonuc_var");
    expect(d.bekci.cagrilar.map((c) => `${c.istek.kaynak}/${c.istek.islem}`)).toEqual(["yargitay/getir"]);

    // Yerel mahkeme adresi: yalnız Bedesten (YERELHUKUK), slug(mahkeme) ile eşleşir; Yargıtay REST'e gidilmez.
    const yerel = duzen();
    yerel.bekci.yanit("bedesten", "ara", arama([yerelKunye("Y1"), yerelKunye("Y2", { mahkeme: "Ankara 3. Asliye Ticaret Mahkemesi" })])).yanit("bedesten", "getir", belgeYaniti(belge));
    const yz = (await kararGetir(yerel.ctx, { tr_uri: "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-100/2025-200" })).zarf;
    expect(yz.durum).toBe("sonuc_var");
    expect((yz.belgeler[0]!.kunye as Kunye).kimlik).toBe("bedesten:Y1");
    expect(yerel.bekci.kaynaga("yargitay")).toEqual([]);
    expect((yerel.bekci.kaynaga("bedesten", "ara")[0]!.govde as { turler: string[] }).turler).toEqual(["YERELHUKUK"]);
    expect(yerel.bekci.kaynaga("bedesten", "getir")[0]!.govde).toEqual({ document_id: "Y1" });

    // Eşleşme yoksa ya da birden fazlaysa: http_404 + eslesme_belirsiz (uydurma yok).
    const yok = duzen();
    yok.bekci.yanit("yargitay", "ara", arama([yargitayKunye("U2", { esas_no: "2024/513" })]));
    const yokZ = (await kararGetir(yok.ctx, { tr_uri: uri })).zarf;
    expect([yokZ.durum, yokZ.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
    expect(yokZ.uyari).toContain("eslesme_belirsiz");
    const cok = duzen();
    cok.bekci.yanit("yargitay", "ara", arama([yargitayKunye("U1"), yargitayKunye("U3", { karar_tarihi: "2025-07-10" })]));
    const cokZ = (await kararGetir(cok.ctx, { tr_uri: uri })).zarf;
    expect([cokZ.durum, cokZ.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
    expect(cokZ.uyari).toContain("eslesme_belirsiz");
    expect(cok.bekci.kaynaga("yargitay", "getir")).toEqual([]);
    // Belirsiz sonuç önbelleğe yazılmaz: ikinci çağrı da belirsizdir, kayıtlardan biri rastgele açılmaz.
    await cok.arkaPlanBitti();
    expect(await kunyeBul(cok.ctx.env, uri)).toBeNull();
    expect(await kunyeBul(cok.ctx.env, "yargitay:U1")).toBeNull();
    expect((await kararGetir(cok.ctx, { tr_uri: uri })).zarf.uyari).toContain("eslesme_belirsiz");
  });

  test("tr_uri: kaynak aynı kararı iki kez taşıyorsa (aynı künye, aynı dolu tarih) karar açılır; ikinci çağrı önbellekten çözülür (8. CD 2020/9103 – 2022/12579)", async () => {
    const uri = "tr://yargitay/8-ceza-dairesi/2020-9103/2022-12579";
    const cift = { daire: "8. Ceza Dairesi", esas_no: "2020/9103", karar_no: "2022/12579", karar_tarihi: "2022-09-22", tr_uri: uri };
    const belge = await belgeUret();
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1", cift), bedestenKunye("B2", cift)])).yanit("bedesten", "getir", belgeYaniti(belge));
    const ilk = gecerli((await kararGetir(d.ctx, { tr_uri: uri })).zarf);
    expect([ilk.durum, ilk.belgeler[0]!.metin]).toEqual(["sonuc_var", belge.metin]);
    expect((ilk.belgeler[0]!.kunye as Kunye).es_kimlikler).toEqual(["bedesten:B2"]);
    expect(ilk.uyari).not.toContain("eslesme_belirsiz");
    await d.arkaPlanBitti();
    d.bekci.cagrilar.length = 0;
    const ikinci = gecerli((await kararGetir(d.ctx, { tr_uri: uri })).zarf);
    expect(ikinci.durum).toBe("sonuc_var");
    const { kimlik, es_kimlikler } = ikinci.belgeler[0]!.kunye as Kunye; // önbellekten gelen künye de öbür kaydı söyler
    expect([kimlik, ...es_kimlikler].sort()).toEqual(["bedesten:B1", "bedesten:B2"]);
    expect(d.bekci.cagrilar.map((c) => `${c.istek.kaynak}/${c.istek.islem}`)).toEqual(["bedesten/getir"]);
  });

  test("test_yerel_get_404_kaynak_erisilemedi_bos_metin_yok", async () => {
    const d = duzen();
    await onbellegeKoy(d, yerelKunye("Y1"));
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
    const { zarf, belge } = await kararGetir(d.ctx, { kimlik: "bedesten:Y1" });
    gecerli(zarf);
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("http_404");
    expect(zarf.belgeler).toEqual([]);
    expect(zarf.sonuclar).toEqual([]);
    expect(belge).toBeUndefined();
    expect(d.bekci.kaynaga("yargitay")).toEqual([]); // Yargıtay'a düşülmez: yerel kararın başka metin kaynağı yok

    // Boş (ya da yalnız boşluk) metin ASLA metin olarak dönmez.
    for (const metin of ["", "  \n\t "]) {
      const bos = duzen();
      const b = await belgeUret();
      bos.bekci.yanit("yargitay", "getir", belgeYaniti({ ...b, metin }));
      const r = await kararGetir(bos.ctx, { kimlik: "yargitay:U1" });
      expect(r.zarf.durum).toBe("kaynak_erisilemedi");
      expect(r.zarf.sebep).toBe("ayristirma");
      expect(r.zarf.belgeler).toEqual([]);
      expect(r.belge).toBeUndefined();
      expect(r.zarf.sorgu_yorumu.notlar).toEqual([]); // ayrıntı yalnız günlükte değil; zarfta kaynak durumu var
    }
  });

  test("test_ham_yazma_kisisel_veri_yuksekte_yapilmaz", async () => {
    const belge = await belgeUret();
    const kos = async (degistir?: (m: TestManifestleri) => void) => {
      const d = duzen({ manifestler: manifestler(degistir) });
      d.bekci.yanit("yargitay", "getir", belgeYaniti(belge));
      const r = await kararGetir(d.ctx, { kimlik: "yargitay:U1" });
      await d.arkaPlanBitti();
      return { d, r };
    };
    // Varsayılan: yazılır.
    const normal = await kos();
    expect(normal.r.zarf.durum).toBe("sonuc_var");
    expect(normal.d.r2.yazilanlar.size).toBe(1);
    // Kişisel veri yüksek: metin döner ama ham arşive YAZILMAZ.
    const yuksek = await kos((m) => {
      m.kaynaklar["yargitay"]!.kisisel_veri = "yuksek";
    });
    expect(yuksek.r.zarf.durum).toBe("sonuc_var");
    expect(yuksek.r.zarf.belgeler[0]!.metin).toBe(belge.metin);
    expect(yuksek.d.r2.yazilanlar.size).toBe(0);
    // ham_saklama kapalı: yazılmaz.
    const kapali = await kos((m) => {
      m.kaynaklar["yargitay"]!.ham_saklama = false;
    });
    expect(kapali.r.zarf.durum).toBe("sonuc_var");
    expect(kapali.d.r2.yazilanlar.size).toBe(0);
    // `dusuk` ve `yok` yazılır.
    const yok = await kos((m) => {
      m.kaynaklar["yargitay"]!.kisisel_veri = "yok";
    });
    expect(yok.d.r2.yazilanlar.size).toBe(1);
  });
});

// --- ajan ipucu ---------------------------------------------------------------------------------------------------------------

describe("ajan ipucu", () => {
  const temel = (o: Partial<Zarf> = {}): Zarf =>
    ({
      durum: "sonuc_var",
      sebep: null,
      uyari: [],
      kaynak: "bedesten",
      kaynaklar_durumu: [{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: 1 }],
      sorgu: {},
      sorgu_yorumu: { terimler: null, maddeler: null, notlar: [] },
      toplam: 1,
      kapsam_notu: null,
      sonuclar: [],
      belgeler: [],
      agent_action_hint: "auto_proceed",
      olcum_zamani: istanbulZamani(SIMDI),
      ...AYRILMIS,
      ...o,
    }) as Zarf;

  test("test_ipucu_caveat_ve_insan_incelemesi_kurallari", () => {
    expect(ajanIpucu(temel())).toBe("auto_proceed");
    expect(ajanIpucu(temel({ durum: "sonuc_yok", toplam: 0 }))).toBe("proceed_with_caveat"); // boş arama yokluk kanıtı değildir
    expect(ajanIpucu(temel({ durum: "sonuc_yok", toplam: 0 }), { durumBilgisi: true })).toBe("auto_proceed"); // «sorunlu kaynak yok» bir arama sonucu değildir
    for (const u of ["takip_geride:2026-12-20", "arsiv_is_dustu:takip", "arsiv_olu_ileti:261", "kota_dolu:d1_yazilan_satir"]) expect(ajanIpucu(temel({ uyari: [u] })), u).toBe("proceed_with_caveat");
    // Bilgilendirici uyarılar ipucunu değiştirmez.
    expect(ajanIpucu(temel({ uyari: ["extract_eslesme_yok"] }))).toBe("auto_proceed");
    expect(ajanIpucu(temel({ uyari: ["extract_kesildi"] }))).toBe("auto_proceed"); // özüt doğası gereği kısadır: not yeter
    expect(ajanIpucu(temel({ uyari: ["ucuncu_kisi_adi_kalabilir"] }))).toBe("auto_proceed");

    // Global Constraints'in dört uyarısı + işçinin kısmi veri uyarıları.
    const caveat = [
      "eslesme_belirsiz",
      "filtre_yok_sayildi",
      "ayristirma_kaymasi_olasi",
      "ust_karar_kunyesi_secim_yanliligi",
      "istemci_tarafi_suzme",
      "tr_uri_uretilemedi",
      "tertip_bilinmiyor",
      "eksik_esas_no",
      "esas_no_bicimi",
      "sonuc_tavani_kesildi",
      "boyut_kirpildi",
      "kunye_metin_tarih_uyusmaz",
      "bedesten_metin_servisi_yok",
      "fikra_yok", // istenen fıkra numaralı maddede yok
      // Task 17 (`kaynak_saglik`): sağlık kanıtsız (kanarya yok / 36 saatten eski).
      "kanarya_yok",
      "kanarya_eski",
      "ayiklanamayan_atif_olasi", // kunye_dogrula (Task 16): metinde tanınmayan atıf biçimi olabilir
      "olumsuz_bulgu_var", // kunye_dogrula (Task 16): kesin olumsuz bulgu otomatik devam ettirmez
      "hukuki_gorus_degildir", // uyum_kontrol/sema_tara (uyum katmanı): yanıt hukuki görüş değildir, otomatik devam ettirmez
      "bayat_veri", // arşiv katmanı (Görev 12a): belge arşivden döndü, güncel olmayabilir
      "mulga_mevzuat", // mevzuat_getir (F5): belge yürürlükten kaldırılmış mevzuattır
      "bekleyen_degisiklik", // mevzuat_getir, kunye_dogrula: ileride yürürlüğe girecek değişiklik metne işlenmemiş
      "metin_eski_olabilir", // mevzuat_getir (F7): kaynak bu türün metnini güncel tutmuyor olabilir
      "govde_resim_olabilir", // PDF'in gövdesi resim: dönen satırlar belgenin tamamı değil
      "sorgu_dar_olabilir", // karar_ara (A2): sözcükleri biz zorunlu kıldık, canlı 0 döndü: "karar yok" kanıtı değildir
      "underlying_norm_amended", // karar_getir, karsi_tez_tara: kararın andığı madde karardan sonra değişmiş olabilir
      "metin_karsilastirilamadi", // hesapla: maddeler arşivdeki güncel metinle karşılaştırılamadı
      "toplu_eksik", // toplu_sorgu: en az bir iş yapılamadı ya da yarım kaldı
      "kimlik_dogrulanamadi", // kurum belgesi: açılan belgenin istenen belge olduğu doğrulanamadı
      "sorgu_genisletildi", // kurum_karari_ara (Rekabet): tam ifade yok, tırnaksız arandı: ilk kararlar konuyu taşımayabilir
      "karsi_oy_paragrafi", // karar_getir, kunye_dogrula: verilen söz çoğunluğun değil
      "konu_aranmadi", // mevzuat_ara: konu kanun maddelerinde aranamadı
      "arsiv_bos", // kaynak_saglik: arşivde belge yok
      "arsiv_yukleme_durdu", // kaynak_saglik: yükleme durdu
    ];
    expect([...CAVEAT_UYARILARI].sort()).toEqual([...caveat].sort());
    for (const u of caveat) expect(ajanIpucu(temel({ uyari: [u] })), u).toBe("proceed_with_caveat");
    // Önek biçimli uyarı.
    expect(ajanIpucu(temel({ uyari: ["mukerrer_sayi_var:2"] }))).toBe("proceed_with_caveat");
    expect(ajanIpucu(temel({ uyari: ["mukerrer_sayi_var:"] }))).toBe("proceed_with_caveat");
    expect(ajanIpucu(temel({ uyari: ["x_mukerrer_sayi_var:2"] }))).toBe("auto_proceed");
    // Tanınmayan Bedesten türü (`bilinmeyen_tur:<TUR>`): künye eksik kurulmuş olabilir → caveat (Task 14 inceleme, Minor 6).
    // Arşiv katmanı (Görev 12a): `arsiv_kolu_hata/*` ve `arsiv_kolu_kesildi/*` caveattır (`arsiv_kolu_atlandi/*` bilgi amaçlıdır).
    expect([...CAVEAT_UYARI_ONEKLERI].sort()).toEqual(["arsiv_is_dustu:", "arsiv_kolu_hata/", "arsiv_kolu_kesildi/", "arsiv_olu_ileti:", "bilinmeyen_tur:", "kota_dolu:", "mukerrer_sayi_var:", "takip_geride:"]);
    expect(ajanIpucu(temel({ uyari: ["bilinmeyen_tur:YENITUR"] }))).toBe("proceed_with_caveat");
    expect(ajanIpucu(temel({ uyari: ["extract_eslesme_yok", "bilinmeyen_tur:YENITUR"] }))).toBe("proceed_with_caveat");
    expect(ajanIpucu(temel({ uyari: ["x_bilinmeyen_tur:YENITUR"] }))).toBe("auto_proceed");
    // Kapsam tam değil (spec §5.7.1(4)): sonuç olsa da en az caveat (Minor 7).
    expect(ajanIpucu(temel({ kapsam_notu: "kamuya_acik_kaynak_yok" }))).toBe("proceed_with_caveat");
    expect(ajanIpucu(temel({ durum: "sonuc_yok", toplam: 0, kapsam_notu: "kamuya_acik_kaynak_yok" }))).toBe("proceed_with_caveat");
    expect(ajanIpucu(temel({ kapsam_notu: "secki" }))).toBe("auto_proceed");
    expect(ajanIpucu(temel({ kapsam_notu: null }))).toBe("auto_proceed");
    // İnsan incelemesi yine her şeyi bastırır.
    expect(ajanIpucu(temel({ kapsam_notu: "kamuya_acik_kaynak_yok", uyari: ["kaynaklar_celisiyor"] }))).toBe("require_human_review");
    // `kapsam_notu` yoksa (yalnız `durum`/`uyari`/`kaynaklar_durumu` verilirse) eskisi gibi.
    expect(ajanIpucu({ durum: "sonuc_var", uyari: [], kaynaklar_durumu: [] })).toBe("auto_proceed");
    // Erişilemeyen parça.
    expect(
      ajanIpucu(temel({ kaynaklar_durumu: [{ kaynak: "a", durum: "tamam", sebep: null, toplam: 1 }, { kaynak: "b", durum: "erisilemedi", sebep: "hiz_siniri", toplam: null }] })),
    ).toBe("proceed_with_caveat");
    // Boş plan: parçası yok ama kaynak_erisilemedi: asla auto_proceed.
    expect(ajanIpucu(temel({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kaynaklar_durumu: [], toplam: null }))).toBe("proceed_with_caveat");

    // P7: çelişen kaynaklar insan incelemesi ister; başka her şeyi bastırır.
    expect(ajanIpucu(temel({ uyari: ["kaynaklar_celisiyor"] }))).toBe("require_human_review");
    expect(
      ajanIpucu(temel({ uyari: ["filtre_yok_sayildi", "kaynaklar_celisiyor"], kaynaklar_durumu: [{ kaynak: "b", durum: "erisilemedi", sebep: "tls", toplam: null }] })),
    ).toBe("require_human_review");

    // hesapla: iki tarihten birini seçmek ya da tarih yokken günü saymak insana bırakılır.
    expect([...INSAN_INCELEMESI_UYARILARI].sort()).toEqual(["hesaplanamadi", "iki_tarih", "kaynaklar_celisiyor"]);
    for (const u of ["iki_tarih", "hesaplanamadi"]) expect(ajanIpucu(temel({ uyari: ["hukuki_gorus_degildir", u, "metin_karsilastirilamadi"] })), u).toBe("require_human_review");

    // Küme, bilinen uyarı kayıtlarıyla uyumludur (yalnız kayıtlı kodlar).
    for (const u of [...CAVEAT_UYARILARI, ...INSAN_INCELEMESI_UYARILARI]) expect(BILINEN_UYARILAR as readonly string[]).toContain(u);
    for (const onek of CAVEAT_UYARI_ONEKLERI) expect(BILINEN_UYARI_ONEKLERI as readonly string[]).toContain(onek);
  });
});

// --- kenar durumlar: bekçi sertleştirmesi, doğrulama ve birleştirme ------------------------------------------------------------

describe("bekçi çağrılarının sertleştirilmesi", () => {
  test("reddedilen RPC parçayı tr_isci_cevrimdisi/bekci_rpc yapar; çökmez", async () => {
    const d = duzen();
    d.bekci.cagirHatasi = true;
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("tr_isci_cevrimdisi");
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.bedesten: bekci_rpc");

    // Bekçi stub'ı hiç oluşturulamasa (bağlama yok) da aynı.
    const yok = duzen();
    const ctx: FederasyonBaglami = { ...yok.ctx, bekci: () => { throw new Error("stub yok"); } };
    expect((await federasyonAra(ctx, { metin: "kira" })).sebep).toBe("tr_isci_cevrimdisi");
  });

  test("durum() reddi ya da bozuk gövdesi çökertmez; engel bilinmiyor sayılır (yeni engel varsayılmaz)", async () => {
    for (const bozuk of ["hata", "bozuk_govde"] as const) {
      const d = duzen();
      d.bekci.durumlar["bedesten"] = bozuk;
      d.bekci.durumlar["yargitay"] = bozuk;
      const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
      expect(z.durum, bozuk).toBe("sonuc_yok");
    }
    // Kısmi: yalnız bir kova okunamadı; öbürünün engeli yine uygulanır.
    const d = duzen();
    d.bekci.durumlar["bedesten"] = "hata";
    d.bekci.durumlar["yargitay"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 1000), son_kanarya: {} };
    expect((await federasyonAra(d.ctx, { metin: "kira" })).durum).toBe("kaynak_erisilemedi");
  });

  test("bekçi biçimsiz yanıt verirse parça ayristirma/bekci_cevap_semasi olur", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", () => "bozuk" as unknown as CagriSonucu).yanit("yargitay", "ara", () => ({ tamam: false, sebep: "uydurma" }) as unknown as CagriSonucu);
    const z = gecerli(await federasyonAra(d.ctx, KARISIK));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("tr_isci_cevrimdisi"); // nesne olmayan yanıt = RPC hatası
    expect(z.kaynaklar_durumu.filter((k) => k.kaynak === "yargitay").map((k) => k.sebep)).toEqual(["ayristirma", "ayristirma"]);
  });

  test("tek uçuş anahtarı gövdeye bağlıdır ve bekçiye kaynak/işlem/gövde iletilir", async () => {
    const d = duzen();
    await federasyonAra(d.ctx, KARISIK);
    // Paralel parçaların bekçiye varış sırası (anahtar özetleri eşzamansız hesaplanır) belirsizdir: kaynağa göre ayrıştırılır.
    const ilk = [...d.bekci.cagrilar];
    const b = ilk.find((c) => c.istek.kaynak === "bedesten")!;
    const y = ilk.filter((c) => c.istek.kaynak === "yargitay");
    expect(ilk).toHaveLength(3);
    expect(b.kova).toBe("bedesten");
    expect(y.map((c) => c.kova)).toEqual(["yargitay", "yargitay"]);
    for (const c of ilk) expect(c.istek.anahtar).toMatch(/^[0-9a-f]{64}$/);
    expect(y[0]!.istek.anahtar).not.toBe(y[1]!.istek.anahtar); // farklı gövde
    await federasyonAra(d.ctx, KARISIK);
    const ikinci = d.bekci.cagrilar.slice(3);
    expect(ikinci).toHaveLength(3);
    expect(new Set(ikinci.map((c) => c.istek.anahtar))).toEqual(new Set(ilk.map((c) => c.istek.anahtar))); // aynı gövde, aynı anahtar
    expect(ikinci.find((c) => c.istek.kaynak === "bedesten")!.istek.anahtar).toBe(b.istek.anahtar);
  });

  test("parcalariCalistir: engeller kaynak anahtarlıdır, bozuk kanaryalar toplanır, kova başına bir durum() çağrısı", async () => {
    const d = duzen();
    d.bekci.durumlar["yargitay"] = {
      devre: "kapali",
      acan_sebep: "hiz_siniri",
      son_engel_zamani: istanbulZamani(d.saat.now - 5000),
      son_kanarya: { yargitay: { kaynak: "yargitay", zaman: istanbulZamani(SIMDI), durum: "bozuk", toplam: 0 } },
    };
    const plan = yonlendir(KARISIK, d.ctx.manifestler);
    const r = await parcalariCalistir(d.ctx, plan);
    expect(r.parcalar.map((p) => p.kaynak)).toEqual(["bedesten", "yargitay", "yargitay"]);
    expect(r.engeller).toEqual({ yargitay: istanbulZamani(d.saat.now - 5000) });
    expect([...r.bozukKanaryalar]).toEqual(["yargitay"]);
    expect(d.bekci.durumCagrilari.sort()).toEqual(["bedesten", "yargitay"]);
  });

  test("parcalariCalistir: kaynağın metni son yazdığı gün (guncelleme_tarihi) parçada durur, kaynak vermediyse alan yoktur (F7)", async () => {
    const agac = async (veri: Record<string, unknown>) => {
      const d = duzen();
      d.bekci.yanit("bedesten", "madde_agaci", { tamam: true, veri });
      return (await parcalariCalistir(d.ctx, [{ kaynak: "bedesten", islem: "madde_agaci", parametreler: { mevzuat_id: "1" } }])).parcalar[0];
    };
    const bos = { ogeler: [], toplam: 0, uyarilar: [] };
    expect(await agac({ ...bos, guncelleme_tarihi: "2025-05-13" })).toEqual({ kaynak: "bedesten", tamam: true, ...bos, guncelleme_tarihi: "2025-05-13" });
    for (const veri of [bos, { ...bos, guncelleme_tarihi: null }]) expect(await agac(veri)).toStrictEqual({ kaynak: "bedesten", tamam: true, ...bos });
  });
});

describe("işlem başına veri doğrulaması", () => {
  test("şemaya uymayan arama gövdesi ayristirma/isci_sonuc_semasi olur", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", { tamam: true, veri: { ogeler: [{ tip: "karar" }], toplam: 1, uyarilar: [] } });
    d.bekci.yanit("yargitay", "ara", { tamam: true, veri: { kunye: null } });
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("ayristirma");
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.bedesten: isci_sonuc_semasi");
    expect(z.sonuclar).toEqual([]);
  });

  test("şemaya uymayan getir gövdesi ayristirma olur ve metin dönmez", async () => {
    const d = duzen();
    d.bekci.yanit("yargitay", "getir", { tamam: true, veri: { metin: "var" } });
    const r = await kararGetir(d.ctx, { kimlik: "yargitay:U1" });
    expect(r.zarf.sebep).toBe("ayristirma");
    expect(r.zarf.belgeler).toEqual([]);
    expect(r.belge).toBeUndefined();
  });

  test("bir parçada sonuç varsa diğerinin şema hatası sonucu bozmaz", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    d.bekci.yanit("yargitay", "ara", { tamam: true, veri: "bozuk" });
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect(z.durum).toBe("sonuc_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });
});

describe("toplam var ama öğe yok", () => {
  const bos = (toplam: number, uyarilar: string[] = []) => parca("yargitay", [], toplam, uyarilar);

  test("tek başına: kaynak_erisilemedi(ayristirma), asla sonuc_yok", () => {
    const z = gecerli(zarflariBirlestir([bos(5)], {}, new Set(), { simdi: SIMDI }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("ayristirma");
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: oge_yok_toplam_var");
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "yargitay", durum: "erisilemedi", sebep: "ayristirma", toplam: null }]);
    expect(z.toplam).toBeNull();
  });

  test("sonuç tavanı: kaynak sayfayı reddetti → http_400/sonuc_tavani_kesildi (ayristirma değil), uyarı korunur (C1)", () => {
    const z = gecerli(zarflariBirlestir([bos(1000, ["sonuc_tavani_kesildi"])], {}, new Set(), { simdi: SIMDI }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("http_400");
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "yargitay", durum: "erisilemedi", sebep: "http_400", toplam: null }]);
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: sonuc_tavani_kesildi");
    expect(z.uyari).toContain("sonuc_tavani_kesildi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("0 sonuçlu sağlıklı parçayla birlikte de sonuc_yok olmaz; sonuçlu parçayla sonuc_var olur; bozuk kanarya kaymaya çevirir", () => {
    expect(zarflariBirlestir([parca("bedesten", []), bos(5)], {}, new Set(), { simdi: SIMDI }).durum).toBe("kaynak_erisilemedi");
    const var_ = zarflariBirlestir([parca("bedesten", [bedestenKunye("B1")]), bos(5)], {}, new Set(), { simdi: SIMDI });
    expect(var_.durum).toBe("sonuc_var");
    expect(var_.toplam).toBe(1); // tutarsız parçanın toplamı sayıya katılmaz
    expect(zarflariBirlestir([bos(5)], {}, new Set(["yargitay"]), { simdi: SIMDI }).sebep).toBe("ayristirma_kaymasi");
  });
});

describe("zarf bütünlüğü", () => {
  test("kaynaklar_durumu her parça için bir giriş içerir (tekilleştirilse de); zarf şemaya uyar; null yazılan alan yok", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    d.bekci.yanit("yargitay", "ara", (istek) => ((istek.govde as { mahkeme_turu_adlari?: unknown }).mahkeme_turu_adlari === undefined ? arama([yargitayKunye("U1")]) : arama([yargitayKunye("U1")])));
    const z = gecerli(await federasyonAra(d.ctx, { ...KARISIK, sayfa: 2 }));
    expect(z.sonuclar).toHaveLength(1);
    expect(z.kaynaklar_durumu).toHaveLength(3);
    expect(z.kaynak).toBe("bedesten,yargitay");
    expect(z.toplam).toBe(3);
    expect(z.sorgu).toEqual({ ...KARISIK, sayfa: 2 });
    expect(z.olcum_zamani).toBe(istanbulZamani(d.saat.now));
    expect(z.validity_signal).toBeNull();
    expect(z.bayatlik).toBeNull();
    expect(z.consensus_signal).toBeNull();
    // Yargıtay'a 0 tabanlı sayfa, Bedesten'e 1 tabanlı sayfa gider.
    expect(d.bekci.kaynaga("yargitay", "ara").map((i) => (i.govde as { sayfa: number }).sayfa)).toEqual([1, 1]);
    expect((d.bekci.kaynaga("bedesten", "ara")[0]!.govde as { sayfa: number }).sayfa).toBe(2);
  });

  test("parça uyarıları tekrarsız ve plan sırasıyla zarfa girer", () => {
    const z = zarflariBirlestir(
      [parca("bedesten", [bedestenKunye("B1")], 1, ["boyut_kirpildi", "esas_no_bicimi"]), parca("yargitay", [], 0, ["boyut_kirpildi", "istemci_tarafi_suzme"])],
      {},
      new Set(),
      { simdi: SIMDI, uyarilar: ["filtre_yok_sayildi"] },
    );
    expect(z.uyari).toEqual(["boyut_kirpildi", "esas_no_bicimi", "istemci_tarafi_suzme", "filtre_yok_sayildi"]);
  });

  test("istemci_tarafi_suzme uyarısıyla 0 sonuç yokluğun kanıtı değildir: kaynak_erisilemedi(indeks_yok), asla sonuc_yok (I1)", () => {
    const z = gecerli(zarflariBirlestir([parca("yargitay", [], 0, ["istemci_tarafi_suzme"])], {}, new Set(), { simdi: SIMDI }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("indeks_yok");
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: istemci_tarafi_suzme_bos");
    expect(z.sorgu_yorumu.notlar.some((n) => n.includes("yalnız bir sayfa"))).toBe(true); // neden: yalnız tek sayfa istemcide süzüldü
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "yargitay", durum: "erisilemedi", sebep: "indeks_yok", toplam: null }]);
    expect(z.uyari).toContain("istemci_tarafi_suzme");
    expect(z.toplam).toBeNull();
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("AracBaglami FederasyonBaglami'ya atanabilir (Task 15 doğrudan geçirir)", () => {
    expectTypeOf<AracBaglami>().toExtend<FederasyonBaglami>();
  });
});

// --- işçi gövdeleri şemaya uyar ------------------------------------------------------------------------------------------------

describe("işçi istek gövdeleri", () => {
  const isci = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "isci.schema.json"), "utf-8")) as { $id: string };
  const zarfSemasi = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "zarf.schema.json"), "utf-8"));
  const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
  ajv.addSchema(zarfSemasi);
  ajv.addSchema(isci);

  function bosDegerVarMi(deger: unknown): boolean {
    if (deger === null || deger === undefined) return true;
    if (Array.isArray(deger)) return deger.some(bosDegerVarMi);
    if (typeof deger === "object") return Object.values(deger).some(bosDegerVarMi);
    return false;
  }

  const girdiler: KararAraGirdisi[] = [
    { metin: "kira" },
    { esas_no: "2024/512" },
    { esas_no: "2024/512", karar_no: "2025/880" },
    { metin: "xyz", esas_no: "2024/1", karar_no: "2025/2", daire: "9. Hukuk Dairesi", tarih_bas: "2020-01-01", tarih_bit: "2021-01-01", sayfa: 3, boyut: 50 },
    { metin: "xyz", mahkeme_duzeyi: ["anayasa"], esas_no: "2019/12", karar_no: "2020/5", daire: "Birinci Bölüm", tarih_bas: "2020-01-01", tarih_bit: "2021-01-01" },
    { esas_no: "2019/12", mahkeme_duzeyi: ["anayasa"] },
    { metin: "xyz", mahkeme_duzeyi: ["ilk_derece"], alan: ["ceza", "idare"], mahkeme_turu: ["Ağır Ceza", "Vergi"] },
    { metin: "xyz", bedesten_turler: ["KYB", "YERELHUKUK"], esas_no: "2024/1", tarih_bas: "2020-01-01", tarih_bit: "2020-12-31" },
    { metin: "xyz", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece", "anayasa"], alan: ["hukuk", "ceza", "idare"], sayfa: 100, boyut: 100 },
  ];

  test("planlanan her gövde isci.schema.json'a uyar ve hiçbirinde null/undefined yok", () => {
    let kontrol = 0;
    for (const g of girdiler) {
      const plan = yonlendir(g, manifestler());
      expect(plan.length, JSON.stringify(g)).toBeGreaterThan(0);
      for (const p of plan) {
        const dogrula = ajv.compile({ $ref: `${isci.$id}#/islemler/${p.kaynak}/${p.islem}` });
        const govde = JSON.parse(JSON.stringify(p.parametreler)) as unknown;
        expect(dogrula(govde), `${p.kaynak}/${p.islem} ${JSON.stringify(govde)} ${JSON.stringify(dogrula.errors)}`).toBe(true);
        expect(bosDegerVarMi(p.parametreler)).toBe(false);
        kontrol++;
      }
    }
    expect(kontrol).toBeGreaterThan(15);
  });

  test("tr_uri ve getir gövdeleri de şemaya uyar", async () => {
    const d = duzen();
    d.bekci
      .yanit("bedesten", "getir", hata("http_404", "belge_servisi"))
      .yanit("yargitay", "ara", arama([yargitayKunye("U1")]))
      .yanit("yargitay", "getir", belgeYaniti(await belgeUret()))
      .yanit("aym", "getir", belgeYaniti(await belgeUret()))
      .yanit("aym", "ara", arama([]))
      .yanit("bedesten", "ara", arama([]));
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    await kararGetir(d.ctx, { kimlik: "aym:NormDenetimi:abc-123" });
    await kararGetir(d.ctx, { tr_uri: "tr://aym/norm/2019-12" });
    await kararGetir(d.ctx, { tr_uri: "tr://istinaf/istanbul-bam-1-hukuk-dairesi/2024-1/2025-2" });
    expect(d.bekci.cagrilar.length).toBeGreaterThan(5);
    for (const c of d.bekci.cagrilar) {
      const dogrula = ajv.compile({ $ref: `${isci.$id}#/islemler/${c.istek.kaynak}/${c.istek.islem}` });
      expect(dogrula(c.istek.govde), `${c.istek.kaynak}/${c.istek.islem} ${JSON.stringify(c.istek.govde)} ${JSON.stringify(dogrula.errors)}`).toBe(true);
    }
  });
});

// --- girdi doğrulama ---------------------------------------------------------------------------------------------------------------

describe("girdi doğrulama (GirdiHatasi)", () => {
  const uzun = (n: number) => "a".repeat(n);
  const gecersiz: [string, unknown, string][] = [
    ["metin ve esas_no yok", {}, "metin ya da esas_no"],
    ["yalnız karar_no", { karar_no: "2025/1" }, "metin ya da esas_no"],
    ["boş metin", { metin: "" }, "metin"],
    ["boşluk metin", { metin: "   " }, "boş olamaz"],
    ["metin > 250", { metin: uzun(251) }, "250"],
    ["metin sayı", { metin: 5 }, "metin"],
    ["bilinmeyen alan", { metin: "xyz", foo: 1 }, "bilinmeyen alan: foo"],
    ["tek taraflı tarih_bas", { metin: "xyz", tarih_bas: "2020-01-01" }, "birlikte"],
    ["tek taraflı tarih_bit", { metin: "xyz", tarih_bit: "2020-01-01" }, "birlikte"],
    ["bas > bit", { metin: "xyz", tarih_bas: "2021-01-01", tarih_bit: "2020-01-01" }, "sonra olamaz"],
    ["tarih biçimi", { metin: "xyz", tarih_bas: "2020-1-1", tarih_bit: "2020-12-31" }, "tarih_bas"],
    ["olmayan gün", { metin: "xyz", tarih_bas: "2021-02-30", tarih_bit: "2021-03-31" }, "takvimde olmayan"],
    ["esas_no tire", { esas_no: "2024-512" }, "YYYY/N"],
    ["esas_no kısa yıl", { esas_no: "24/5" }, "YYYY/N"],
    ["esas_no sıra 0", { esas_no: "2024/0" }, "1 ya da daha büyük"],
    ["esas_no çok uzun", { esas_no: "2024/1234567890" }, "YYYY/N"],
    ["karar_no bozuk", { metin: "xyz", karar_no: "x/y" }, "karar_no"],
    ["sayfa 0", { metin: "xyz", sayfa: 0 }, "sayfa"],
    ["sayfa 101", { metin: "xyz", sayfa: 101 }, "100"],
    ["sayfa ondalık", { metin: "xyz", sayfa: 1.5 }, "sayfa"],
    ["boyut 0", { metin: "xyz", boyut: 0 }, "boyut"],
    ["boyut 101", { metin: "xyz", boyut: 101 }, "100"],
    ["boş liste", { metin: "xyz", alan: [] }, "alan"],
    ["21 öğeli liste", { metin: "xyz", mahkeme_turu: Array.from({ length: 21 }, (_, i) => `Tür ${i}`) }, "20"],
    ["yinelenen değer", { metin: "xyz", alan: ["hukuk", "hukuk"] }, "aynı değer"],
    ["bilinmeyen düzey", { metin: "xyz", mahkeme_duzeyi: ["ilk"] }, "mahkeme_duzeyi"],
    ["bilinmeyen alan değeri", { metin: "xyz", alan: ["mevzuat"] }, "alan"],
    ["bedesten_turler bozuk", { metin: "xyz", bedesten_turler: ["KYB; DROP"] }, "bedesten_turler"],
    ["daire uzun", { metin: "xyz", daire: uzun(101) }, "100"],
  ];

  test.each(gecersiz)("%s → GirdiHatasi", async (_ad, girdi, parca_) => {
    const d = duzen();
    const hatasi = await federasyonAra(d.ctx, girdi as KararAraGirdisi).then(
      () => null,
      (e: unknown) => e,
    );
    expect(hatasi).toBeInstanceOf(GirdiHatasi);
    expect((hatasi as GirdiHatasi).message).toContain(parca_);
    expect((hatasi as GirdiHatasi).sorunlar.length).toBeGreaterThan(0);
    expect(d.bekci.cagrilar).toEqual([]); // geçersiz girdi hiçbir kaynağa gitmez
  });

  test("sınır değerleri geçerlidir", () => {
    const gec = (g: unknown) => KararAraGirdisi.safeParse(g).success;
    expect(gec({ metin: uzun(250) })).toBe(true);
    expect(gec({ metin: "xyz", sayfa: 100, boyut: 100 })).toBe(true);
    expect(gec({ metin: "xyz", sayfa: 1, boyut: 1 })).toBe(true);
    expect(gec({ metin: "xyz", mahkeme_turu: Array.from({ length: 20 }, (_, i) => `Tür ${i}`) })).toBe(true);
    expect(gec({ esas_no: "2024/512" })).toBe(true);
    expect(gec({ esas_no: "2024/123456789" })).toBe(true);
    expect(gec({ metin: "xyz", tarih_bas: "2020-02-29", tarih_bit: "2020-02-29" })).toBe(true);
    expect(gec({ metin: "xyz", mahkeme_duzeyi: ["ilk_derece", "istinaf", "yuksek_yargi", "anayasa"], alan: ["hukuk", "ceza", "idare"] })).toBe(true);
  });

  test("kararGetir girdisi: kimlik ya da tr_uri zorunlu; geçersiz kimlik ve adres GirdiHatasi", async () => {
    const d = duzen();
    const bekle = (g: unknown) => kararGetir(d.ctx, g as { kimlik?: string }).then(() => null, (e: unknown) => e);
    for (const [girdi, parca_] of [
      [{}, "kimlik ya da tr_uri"],
      [{ kimlik: "" }, "boş olamaz"],
      [{ kimlik: "mevzuat_gov:1.5.6098" }, "biçim tanınmadı"],
      [{ kimlik: "bedesten_mevzuat:12" }, "biçim tanınmadı"],
      [{ kimlik: "yargitay:../etc" }, "biçim tanınmadı"],
      [{ kimlik: "aym:Baska:abc" }, "biçim tanınmadı"],
      [{ kimlik: uzun(300) }, "256"],
      [{ tr_uri: "yargitay/9/2024-1/2025-2" }, "tr:// adresi"],
      [{ tr_uri: "tr://Yargitay/9-hukuk-dairesi/2024-1/2025-2" }, "tr:// adresi"],
      [{ tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-1/2025-2/" }, "tr:// adresi"],
      [{ tr_uri: "tr://kanun/6098" }, "karar değildir"],
      [{ tr_uri: "tr://rg/2026-12-18/1" }, "karar değildir"],
      [{ kimlik: "yargitay:U1", tr_uri: "çöp" }, "tr:// adresi"],
      [{ kimlik: "yargitay:U1", extra: 1 }, "bilinmeyen alan"],
    ] as [unknown, string][]) {
      const e = await bekle(girdi);
      expect(e, JSON.stringify(girdi)).toBeInstanceOf(GirdiHatasi);
      expect((e as GirdiHatasi).message).toContain(parca_);
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("resmi_veri_kimligi: karar_getir onu açmaz, ileti resmi_veri aracını gösterir", async () => {
    const d = duzen();
    const ileti = async (kimlik: string, durum: string): Promise<string> => {
      const m = structuredClone(gercekManifestler) as unknown as TestManifestleri;
      for (const ad of ["hcch", "ab_baskanligi"]) Object.assign(m.kaynaklar[ad]!, { durum });
      const e = await kararGetir({ ...d.ctx, manifestler: m as unknown as FederasyonManifestleri }, { kimlik }).then(() => null, (h: unknown) => h);
      expect(e).toBeInstanceOf(GirdiHatasi);
      return (e as GirdiHatasi).message;
    };
    for (const [kimlik, kaynak] of [["hcch:24", "hcch"], ["ab_baskanligi:1980-1-80-okk-tr", "ab_baskanligi"]] as const) {
      expect(await ileti(kimlik, "aktif")).toBe(`kimlik: karar değil, resmî veri kimliğidir; resmi_veri aracıyla isteyin, kaynak: "${kaynak}"`);
      expect(await ileti(kimlik, "olculecek")).toContain("biçim tanınmadı");
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("tanınmayan kimliğin iletisi kurum kimliğini de sayar, kapalı kaynağı önermez", async () => {
    for (const [durum, metin, soz] of [
      ["aktif", null, ", uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>]"],
      ["aktif", "yok", ", uyusmazlik:<esas yılı>-<esas no>[:<karar yılı>-<karar no>] (yalnız künye)"],
      ["olculecek", "yok", ""],
    ] as const) {
      const d = duzen();
      const m = structuredClone(gercekManifestler) as unknown as TestManifestleri;
      Object.assign(m.kaynaklar["uyusmazlik"]!, { durum, metin });
      const e = await kararGetir({ ...d.ctx, manifestler: m as unknown as FederasyonManifestleri }, { kimlik: "baska:1" }).then(() => null, (h: unknown) => h);
      expect((e as GirdiHatasi).message, durum).toBe(
        `kimlik: biçim tanınmadı; yargitay:<uuid>, bedesten:<id>, danistay:<no>, aym:<NormDenetimi|BireyselBasvuru>:<uuid>, kvkk:<yıl>-<karar_no>${soz}, kurum_karari_ara'nın verdiği kimlik (cigm:5-2, tbb:2026-907 …) ya da korpus:<kaynak>:<belge_kimligi> olmalı`,
      );
    }
  });

  test("kimlik ve tr_uri birlikte verilirse kimlik önceliklidir; tr_uri'ye başvurulmaz", async () => {
    const d = duzen();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    const r = await kararGetir(d.ctx, { kimlik: "yargitay:U1", tr_uri: "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-100/2025-200" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(d.bekci.cagrilar.map((c) => `${c.istek.kaynak}/${c.istek.islem}`)).toEqual(["yargitay/getir"]);
  });

  test("Aşama 2 tr:// türleri (kurul) kaynak_aktif_degil döner; kaynaklara gidilmez", async () => {
    // `kvkk` Görev 7'de bağlandı (aşağıdaki "KVKK Kurul kararları" bloğu); kurul adresi manifestte kaynağı olmadığında yine `kaynak_aktif_degil`dir (kaynak: `kvkk`).
    for (const [uri, kaynak] of [
      ["tr://kurul/kvkk/2020-1", "kvkk"],
      ["tr://kurul/rekabet-kurulu/24-12-10", "kurul"],
    ] as const) {
      const d = duzen();
      const r = await kararGetir(d.ctx, { tr_uri: uri });
      gecerli(r.zarf);
      expect([r.zarf.durum, r.zarf.sebep], uri).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil"]);
      expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak, durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }]);
      expect(r.zarf.agent_action_hint).toBe("proceed_with_caveat");
      expect(d.bekci.cagrilar).toEqual([]);
    }
  });

  test("kanun dışı mevzuat adresleri (yonetmelik, teblig, cbk, khk) bir karar değildir: GirdiHatasi, kaynaklara gidilmez (Task 6)", async () => {
    for (const uri of ["tr://khk/375", "tr://cbk/1/m3", "tr://yonetmelik/12345/m5", "tr://teblig/46269"]) {
      const d = duzen();
      await expect(kararGetir(d.ctx, { tr_uri: uri }), uri).rejects.toThrow(/bir karar değildir/);
      expect(d.bekci.cagrilar, uri).toEqual([]);
    }
  });
});

// --- diğer get kolları --------------------------------------------------------------------------------------------------------------

describe("get zinciri: doğrudan kollar ve hata yolları", () => {
  test("(a) yargitay: kimlik doğrudan metne gider; künye önbellekten dolar", async () => {
    const d = duzen();
    const belge = await belgeUret();
    d.bekci.yanit("yargitay", "getir", belgeYaniti(belge));
    await kunyeKaydet(d.ctx.env, [yargitayKunye("U1")]);
    const { zarf, belge: donen } = await kararGetir(d.ctx, { kimlik: "yargitay:U1" });
    gecerli(zarf);
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.toplam).toBe(1);
    expect((zarf.belgeler[0]!.kunye as Kunye).kimlik).toBe("yargitay:U1");
    expect(zarf.belgeler[0]!.token_tahmini).toBe(Math.ceil(belge.metin.length / 3.5));
    expect(zarf.belgeler[0]!.devam_imleci).toBeNull();
    expect(zarf.sonuclar).toEqual([]);
    expect(zarf.agent_action_hint).toBe("auto_proceed");
    expect(donen?.ham_sha256).toBe(belge.ham_sha256);
    // Künye önbellekte yoksa künyesiz belge (zarfta `kunye: null`) dönmeye devam eder.
    const bos = duzen();
    bos.bekci.yanit("yargitay", "getir", belgeYaniti(belge));
    const r = await kararGetir(bos.ctx, { kimlik: "yargitay:U1" });
    expect(r.zarf.belgeler[0]!.kunye).toBeNull();
  });

  test("(b) bedesten: 404 olmayan hatalar yedek zinciri başlatmaz", async () => {
    const d = duzen();
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    d.bekci.yanit("bedesten", "getir", hata("hiz_siniri", "kuyruk_dolu"));
    const r = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "hiz_siniri"]);
    expect(d.bekci.kaynaga("yargitay")).toEqual([]);
    expect(r.zarf.uyari).not.toContain("eslesme_belirsiz");
  });

  test("(b) bedesten getir başarılıysa Yargıtay'a gidilmez ve künye önbellekten dolar", async () => {
    const d = duzen();
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    d.bekci.yanit("bedesten", "getir", belgeYaniti(await belgeUret()));
    const r = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect((r.zarf.belgeler[0]!.kunye as Kunye).kimlik).toBe("bedesten:B1");
    expect(r.zarf.uyari).toEqual([]);
    expect(d.bekci.cagrilar).toHaveLength(1);
  });

  test("(b) Yargıtay REST kapalıyken metin 404'ü kaynak_aktif_degil diye bildirilmez: sebep http_404, not yedek yolun kapalı olduğunu söyler", async () => {
    // 27 Aralık 2026 canlı denemesi: sorulan kaynağın 404'ü yerine hiç sorulmayan yedeğin hali yanıtın ana sebebi oluyordu, notlar boştu. Aynı kararlar yarım saat sonra açıldı: arıza servisindi.
    const danistay = bedestenKunye("B1", { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "3. Daire", tr_uri: null });
    for (const kunyeler of [[bedestenKunye("B1")], [danistay], []]) {
      const d = duzen({ manifestler: manifestler((m) => void (m.kaynaklar["yargitay"]!.durum = "aktif_degil")) });
      await kunyeKaydet(d.ctx.env, kunyeler);
      d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
      const { zarf } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
      gecerli(zarf);
      expect([zarf.durum, zarf.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
      expect(zarf.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "erisilemedi", sebep: "http_404", toplam: null }]);
      expect(zarf.sorgu_yorumu.notlar).toEqual([expect.stringMatching(/metin servisi 404 verdi.*yalnız Yargıtay kararları için.*kapalı.*karar yok demek değildir.*geçici olabilir, birkaç dakika sonra yeniden deneyin/)]);
      expect(zarf.uyari).toEqual([]);
      expect(d.bekci.kaynaga("yargitay")).toEqual([]);
    }
  });

  test("(b) künyede karar no / daire yoksa Yargıtay'da eşleştirme denenmez (eslesme_belirsiz)", async () => {
    for (const eksik of [{ karar_no: null }, { daire: null }] as Partial<Kunye>[]) {
      const d = duzen();
      await kunyeKaydet(d.ctx.env, [bedestenKunye("B1", eksik)]);
      d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
      const r = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
      expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
      expect(r.zarf.uyari).toContain("eslesme_belirsiz");
      expect(d.bekci.kaynaga("yargitay")).toEqual([]);
    }
  });

  test("(d) aym kimliği AYM getir'e tip ve uuid ile gider", async () => {
    const d = duzen();
    d.bekci.yanit("aym", "getir", belgeYaniti(await belgeUret()));
    const r = await kararGetir(d.ctx, { kimlik: "aym:BireyselBasvuru:abc-123" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(d.bekci.cagrilar[0]!.kova).toBe("aym");
    expect(d.bekci.cagrilar[0]!.istek).toMatchObject({ kaynak: "aym", islem: "getir", govde: { tip: "BireyselBasvuru", uuid: "abc-123" } });
  });

  test("(c) tr_uri aym: önbellek yoksa AYM'de numara ile aranır", async () => {
    const aymKunye: Kunye = {
      ...yargitayKunye("x"),
      kaynak: "aym",
      kimlik: "aym:NormDenetimi:n1",
      tur: "AYM_NORM",
      mahkeme: "Anayasa Mahkemesi",
      daire: "Genel Kurul",
      esas_no: "2019/12",
      karar_no: "2020/5",
      tr_uri: "tr://aym/norm/2019-12",
    };
    const d = duzen();
    d.bekci.yanit("aym", "ara", arama([aymKunye, { ...aymKunye, kimlik: "aym:NormDenetimi:n2", esas_no: "2019/13" }])).yanit("aym", "getir", belgeYaniti(await belgeUret()));
    const r = await kararGetir(d.ctx, { tr_uri: "tr://aym/norm/2019-12" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(d.bekci.kaynaga("aym", "ara")[0]!.govde).toEqual({ tip: "NormDenetimi", esas_no: "2019/12", sayfa: 1, boyut: 20 });
    expect(d.bekci.kaynaga("aym", "getir")[0]!.govde).toEqual({ tip: "NormDenetimi", uuid: "n1" });
  });

  test("(c) kaynağın daire etiketi farklı yazılmışsa da adres çözülür («Danıştay 15. Daire Başkanlığı»); aynı numaraları taşıyan başka dairenin kararı alınmaz", async () => {
    const danistay = (id: string, daire: string): Kunye => bedestenKunye(id, { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire, tr_uri: null });
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([danistay("D5", "Danıştay 5. Daire Başkanlığı"), danistay("D15", "Danıştay 15. Daire Başkanlığı")])).yanit("bedesten", "getir", belgeYaniti(await belgeUret()));
    const r = await kararGetir(d.ctx, { tr_uri: "tr://danistay/15-daire/2024-512/2025-880" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(d.bekci.kaynaga("bedesten", "getir").map((i) => i.govde)).toEqual([{ document_id: "D15" }]);
    const baska = duzen();
    baska.bekci.yanit("bedesten", "ara", arama([danistay("D5", "Danıştay 5. Daire Başkanlığı")]));
    expect((await kararGetir(baska.ctx, { tr_uri: "tr://danistay/15-daire/2024-512/2025-880" })).zarf.sebep).toBe("http_404");
  });

  test("(c) künye araması önbelleğe yalnız adresle aynı esas VE dairedeki kayıtları yazar; AYM'de esas numarası ve dava tipi", async () => {
    const yazilan = async (d: Duzen, tr_uri: string): Promise<string[]> => {
      await kararGetir(d.ctx, { tr_uri });
      await d.arkaPlanBitti();
      return [...d.kv.depo.keys()].filter((a) => a.startsWith("k:")).sort();
    };
    const d = duzen();
    const baskaDaire = yargitayKunye("U2", { daire: "12. Hukuk Dairesi", tr_uri: "tr://yargitay/12-hukuk-dairesi/2024-512/2025-880" });
    const baskaKarar = yargitayKunye("U3", { karar_no: "2025/900", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-900" });
    const baskaEsas = yargitayKunye("U4", { esas_no: "2024/513", tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-513/2025-880" });
    d.bekci.yanit("yargitay", "ara", arama([yargitayKunye("U1"), baskaDaire, baskaKarar, baskaEsas])).yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    expect(await yazilan(d, "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880")).toEqual(["k:yargitay:U1", "k:yargitay:U3"]);
    const a = duzen();
    const aym = (id: string, esas_no: string, tur = "AYM_NORM"): Kunye => ({ ...yargitayKunye("x"), kaynak: "aym", kimlik: `aym:NormDenetimi:${id}`, tur, mahkeme: "Anayasa Mahkemesi", daire: "Genel Kurul", esas_no, tr_uri: null });
    a.bekci.yanit("aym", "ara", arama([aym("n1", "2019/12"), aym("n2", "2019/13"), aym("n3", "2019/12", "AYM_BIREYSEL")])).yanit("aym", "getir", belgeYaniti(await belgeUret()));
    expect(await yazilan(a, "tr://aym/norm/2019-12")).toEqual(["k:aym:NormDenetimi:n1"]);
  });

  test("(c) künye araması başarısız kaynaktan geliyorsa sebep onunki; eşleşme yok denmez", async () => {
    const d = duzen();
    d.bekci.yanit("yargitay", "ara", hata("tr_isci_cevrimdisi", "ag")).yanit("bedesten", "ara", arama([]));
    const r = await kararGetir(d.ctx, { tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" });
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "tr_isci_cevrimdisi"]);
    expect(r.zarf.uyari).not.toContain("eslesme_belirsiz");
    expect(r.zarf.kaynaklar_durumu.map((k) => [k.kaynak, k.durum])).toEqual([
      ["yargitay", "erisilemedi"],
      ["bedesten", "tamam"],
    ]);
  });

  test("(c) Yargıtay REST kapalıyken var olmayan adres http_404 + eslesme_belirsiz der, kaynak_aktif_degil demez (şerit E: E1)", async () => {
    const d = duzen({ manifestler: manifestler((m) => void (m.kaynaklar["yargitay"]!.durum = "kapali")) });
    d.bekci.yanit("bedesten", "ara", arama([]));
    const r = await kararGetir(d.ctx, { tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" });
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
    expect(r.zarf.uyari).toContain("eslesme_belirsiz");
    expect(r.zarf.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["bedesten"]);
    expect(d.bekci.kaynaga("yargitay", "ara")).toEqual([]);
  });

  test("(c) aktif olmayan kaynaklarla künye araması kaynak_aktif_degil döner", async () => {
    const d = duzen({
      manifestler: manifestler((m) => {
        for (const k of Object.values(m.kaynaklar)) k.durum = "olculecek";
      }),
    });
    const r = await kararGetir(d.ctx, { tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" });
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil"]);
    expect(d.bekci.cagrilar).toEqual([]);
    // Manifestte Bedesten ve Yargıtay yoksa arama planı boştur: yine kaynak_aktif_degil.
    const bos = duzen({ manifestler: { kaynaklar: {} } });
    const r2 = await kararGetir(bos.ctx, { tr_uri: "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-100/2025-200" });
    expect(r2.zarf.sebep).toBe("kaynak_aktif_degil");
    expect(r2.zarf.kaynaklar_durumu).toHaveLength(1);
  });

  test("zincir tek 50 sn bütçesi paylaşır: yedek aramada takılan çağrı zaman_asimi olur", async () => {
    const d = duzen();
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi")).yanit("yargitay", "ara", () => askida());
    let r: Awaited<ReturnType<typeof kararGetir>> | undefined;
    const bekleyen = kararGetir(d.ctx, { kimlik: "bedesten:B1" }).then((x) => (r = x));
    await gercekBekle(15);
    expect(r).toBeUndefined();
    await d.saat.ilerle(ARAC_BUTCESI_MS);
    await bekleyen;
    expect([r!.zarf.durum, r!.zarf.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
    expect(r!.belge).toBeUndefined();
  });
});

// --- arka plan yazmaları ve günlük ----------------------------------------------------------------------------------------------------

describe("arka plan yazmaları ve günlük", () => {
  test("künye önbelleği tekilleştirme ÖNCESİ bütün sonuçları yazar (deduped Bedesten künyesi de)", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")])).yanit("yargitay", "ara", arama([yargitayKunye("U1")]));
    const z = await federasyonAra(d.ctx, { metin: "kira" });
    expect(z.sonuclar).toHaveLength(1);
    await d.arkaPlanBitti();
    expect((await kunyeBul(d.ctx.env, "bedesten:B1"))?.kimlik).toBe("bedesten:B1");
    expect((await kunyeBul(d.ctx.env, "yargitay:U1"))?.kimlik).toBe("yargitay:U1");
    expect(d.arkaPlan).toHaveLength(1);
  });

  test("arkaPlan dikişi yoksa sözler beklenir (yanıt döndüğünde önbellek yazılmıştır)", async () => {
    const d = duzen({ arkaPlanDikisi: false });
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    await federasyonAra(d.ctx, { metin: "kira" });
    expect((await kunyeBul(d.ctx.env, "bedesten:B1"))?.kimlik).toBe("bedesten:B1");
  });

  test("KV yazma hatası yanıtı etkilemez; günlüğe yalnız sabit satır düşer", async () => {
    const d = duzen();
    d.kv.putHatasi = true;
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "gizli-sorgu" }));
    expect(z.durum).toBe("sonuc_var");
    await d.arkaPlanBitti(); // reddedilmez
    expect(errSpy.mock.calls.map((c: unknown[]) => String(c[0]))).toEqual([JSON.stringify({ olay: "onbellek_hatasi" })]);

    // Dikişsiz de: hata yutulur.
    const dikissiz = duzen({ arkaPlanDikisi: false });
    dikissiz.kv.putHatasi = true;
    dikissiz.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    expect((await federasyonAra(dikissiz.ctx, { metin: "kira" })).durum).toBe("sonuc_var");
  });

  test("R2 yazma hatası getir yanıtını etkilemez", async () => {
    const d = duzen();
    d.r2.putHatasi = true;
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    const r = await kararGetir(d.ctx, { kimlik: "yargitay:U1" });
    expect(r.zarf.durum).toBe("sonuc_var");
    await d.arkaPlanBitti();
    expect(errSpy.mock.calls.map((c: unknown[]) => String(c[0]))).toContain(JSON.stringify({ olay: "ham_yazma_hatasi" }));
  });

  test("KV okuma hatası «önbellekte yok» diye söylenmez: künye okunamadı, yanıt düşmez", async () => {
    const d = duzen();
    patlayanKv(d);
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
    const { zarf } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    expect([zarf.durum, zarf.sebep]).toEqual(["kaynak_erisilemedi", "baglanti_kesildi"]);
    expect(zarf.uyari).not.toContain("eslesme_belirsiz");
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("saklı künye okunamadı; yeniden deneyin");
    expect(JSON.stringify(zarf)).not.toContain("önbellekte yok");
  });

  test("KV bir kez hata verirse künye okuması yinelenir", async () => {
    const d = duzen();
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    patlayanKv(d, 1);
    d.bekci
      .yanit("bedesten", "getir", hata("http_404", "belge_servisi"))
      .yanit("yargitay", "ara", arama([yargitayKunye("U1")]))
      .yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    expect((await kararGetir(d.ctx, { kimlik: "bedesten:B1" })).zarf.durum).toBe("sonuc_var");
  });

  test("KV yanıt vermezse künye 1 saniye beklenir, belge yine verilir", async () => {
    const d = duzen();
    (d.kv as unknown as { get: () => Promise<never> }).get = () => new Promise(() => undefined);
    d.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    const soz = kararGetir(d.ctx, { kimlik: "yargitay:U1" });
    for (let i = 0; i < 5; i++) await d.saat.ilerle(500);
    const r = await Promise.race([soz, gercekBekle(200).then(() => null)]);
    expect(r?.zarf.durum).toBe("sonuc_var");
    expect(errSpy.mock.calls.map((c: unknown[]) => String(c[0]))).toContain(JSON.stringify({ olay: "onbellek_hatasi" }));
    expect(d.saat.bekleyen).toBe(0);
  });

  test("günlük satırları yalnız izinli alanları taşır; sorgu metni ve kimlik hiçbir çıktıya girmez", async () => {
    const d = duzen();
    d.bekci.yanit("yargitay", "ara", hata("hiz_siniri", "gizli-ayrinti"));
    await federasyonAra(d.ctx, { metin: "GIZLI-SORGU-METNI", daire: "GIZLI-DAIRE" });
    await d.arkaPlanBitti();
    const satirlar: Record<string, unknown>[] = logSpy.mock.calls.map((c: unknown[]) => JSON.parse(String(c[0])) as Record<string, unknown>);
    expect(satirlar.length).toBe(3);
    for (const s of satirlar) {
      expect(Object.keys(s).every((k) => ["zaman", "kova", "kaynak", "islem", "olay", "sure_ms", "sebep"].includes(k))).toBe(true);
      expect(s["olay"]).toBe("parca");
      expect(s["islem"]).toBe("ara");
      expect(typeof s["sure_ms"]).toBe("number");
    }
    expect(satirlar.filter((s) => s["sebep"] === "hiz_siniri")).toHaveLength(2);
    const hepsi = JSON.stringify([...logSpy.mock.calls, ...errSpy.mock.calls]);
    expect(hepsi).not.toMatch(/GIZLI/);
  });
});

// --- Task 14 inceleme düzeltmeleri (26b246e sonrası) ----------------------------------------------------------------------------
//
// I1, I2, I3, C1 ve Minor 1–9: her biri önce kırmızı koşuldu (uygulama eskiyken), sonra uygulandı.

/** Sayfalama bilgisi taşıyan birleştirme: tek parça, tek zarf. */
function tekParcaZarfi(p: KaynakSonucu, o: { sayfalama?: { sayfa: number; boyut: number }; bozuk?: string[] } = {}): Zarf {
  return gecerli(
    zarflariBirlestir([p], {}, new Set(o.bozuk ?? []), { simdi: SIMDI, ...(o.sayfalama === undefined ? {} : { sayfalama: [o.sayfalama] }) }),
  );
}

describe("I1: istemci tarafı süzme", () => {
  const suzme = (): KaynakSonucu => parca("yargitay", [], 0, ["istemci_tarafi_suzme"]);

  test("sonuçlu parçayla sonuc_var; sağlıklı boş parçayla kaynak_erisilemedi(indeks_yok); süzme uyarısı olmayan 0 sonuç sonuc_yok kalır", () => {
    const var_ = gecerli(zarflariBirlestir([parca("bedesten", [bedestenKunye("B1")]), suzme()], {}, new Set(), { simdi: SIMDI }));
    expect(var_.durum).toBe("sonuc_var");
    expect(var_.kaynaklar_durumu.map((k) => [k.kaynak, k.durum, k.sebep])).toEqual([
      ["bedesten", "tamam", null],
      ["yargitay", "erisilemedi", "indeks_yok"],
    ]);
    const bos = gecerli(zarflariBirlestir([parca("bedesten", []), suzme()], {}, new Set(), { simdi: SIMDI }));
    expect(bos.durum).toBe("kaynak_erisilemedi");
    expect(bos.sebep).toBe("indeks_yok");
    expect(zarflariBirlestir([parca("yargitay", [], 0)], {}, new Set(), { simdi: SIMDI }).durum).toBe("sonuc_yok");
  });

  test("esas_no ya da karar_no verilip boyut verilmezse Yargıtay parçaları boyut 100 ile gider; istemci boyutu ve diğer kaynaklar etkilenmez", () => {
    const yargitayBoyutlari = (g: KararAraGirdisi) => yonlendir({ mahkeme_duzeyi: KARISIK.mahkeme_duzeyi, ...g }, manifestler()).filter((p) => p.kaynak === "yargitay").map((p) => p.parametreler["boyut"]);
    expect(yargitayBoyutlari({ esas_no: "2024/512" })).toEqual([BOYUT_AZAMI, BOYUT_AZAMI]);
    expect(yargitayBoyutlari({ metin: "kira", karar_no: "2025/880" })).toEqual([BOYUT_AZAMI, BOYUT_AZAMI]);
    expect(yargitayBoyutlari({ metin: "kira", esas_no: "2024/512", boyut: 20 })).toEqual([20, 20]);
    expect(yargitayBoyutlari({ metin: "kira" })).toEqual([10, 10]);
    const digerleri = yonlendir({ esas_no: "2024/512", mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] }, manifestler()).filter((p) => p.kaynak !== "yargitay");
    expect(digerleri.map((p) => [p.kaynak, p.parametreler["boyut"]])).toEqual([
      ["aym", 10],
      ["aym", 10],
      ["bedesten", 10],
    ]);
  });
});

describe("I2: bozuk kanarya + 0 sonuç", () => {
  test("öğe vermeyen parça kanıt sayılmaz: kaynak_erisilemedi(ayristirma_kaymasi/kanarya_bozuk); sonuçlu parça sonuc_var + uyarı kalır", () => {
    const z = tekParcaZarfi(parca("yargitay", [], 0), { bozuk: ["yargitay"] });
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("ayristirma_kaymasi");
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: kanarya_bozuk");
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "yargitay", durum: "erisilemedi", sebep: "ayristirma_kaymasi", toplam: null }]);

    // Sonuçlu parça: etiketlenmez, yalnız uyarı.
    const sonuclu = gecerli(zarflariBirlestir([parca("yargitay", [yargitayKunye("U1")])], {}, new Set(["yargitay"]), { simdi: SIMDI }));
    expect(sonuclu.durum).toBe("sonuc_var");
    expect(sonuclu.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(sonuclu.kaynaklar_durumu).toEqual([{ kaynak: "yargitay", durum: "tamam", sebep: null, toplam: 1 }]);

    // Yalnız bozuk kaynağın parçası etkilenir; sağlıklı kaynağın boş sonucu sonuc_yok olarak kalır.
    expect(zarflariBirlestir([parca("bedesten", [])], {}, new Set(["yargitay"]), { simdi: SIMDI }).durum).toBe("sonuc_yok");
    const karisik = zarflariBirlestir([parca("bedesten", []), parca("yargitay", [], 0)], {}, new Set(["yargitay"]), { simdi: SIMDI });
    expect(karisik.durum).toBe("kaynak_erisilemedi");
    expect(karisik.sebep).toBe("ayristirma_kaymasi");
    expect(zarflariBirlestir([parca("bedesten", []), parca("yargitay", [], 0)], {}, new Set(), { simdi: SIMDI }).durum).toBe("sonuc_yok");
  });

  test("uçtan uca: bekçi kanaryayı bozuk bildirirse iki kaynağın boş sonucu da sonuc_yok olmaz", async () => {
    const d = duzen();
    d.bekci.durumlar["yargitay"] = { devre: "kapali", son_kanarya: { yargitay: { kaynak: "yargitay", zaman: istanbulZamani(SIMDI), durum: "bozuk", toplam: 0 } } };
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("ayristirma_kaymasi");
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
  });
});

describe("C1: sonuç tavanı ve sayfa toplamın ötesinde", () => {
  const bos = (toplam: number, uyarilar: string[] = []) => parca("yargitay", [], toplam, uyarilar);

  test("sonuc_tavani_kesildi + 0 öğe: http_400/sonuc_tavani_kesildi; bozuk kanarya etiketi uygulanmaz; toplam 0 olsa da", () => {
    for (const toplam of [1000, 0]) {
      const z = tekParcaZarfi(bos(toplam, ["sonuc_tavani_kesildi"]), { bozuk: ["yargitay"] });
      expect(z.sebep, String(toplam)).toBe("http_400");
      expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: sonuc_tavani_kesildi");
      expect(z.uyari).toContain("sonuc_tavani_kesildi");
    }
  });

  test("sayfa toplamın ötesinde: http_400/sayfa_toplamin_otesinde + 'toplam.<kaynak>: N' notu; sınırda da; ötesi değilse eskisi gibi ayristirma", () => {
    const otesi = tekParcaZarfi(bos(25), { sayfalama: { sayfa: 4, boyut: 10 } });
    expect(otesi.durum).toBe("kaynak_erisilemedi");
    expect(otesi.sebep).toBe("http_400");
    expect(otesi.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: sayfa_toplamin_otesinde");
    expect(otesi.sorgu_yorumu.notlar).toContain("toplam.yargitay: 25");
    expect(otesi.kaynaklar_durumu).toEqual([{ kaynak: "yargitay", durum: "erisilemedi", sebep: "http_400", toplam: null }]);

    // Sınır: sayfa 3 (başlangıç 20) toplam 20'de ötesidir; toplam 25'te değildir.
    expect(tekParcaZarfi(bos(20), { sayfalama: { sayfa: 3, boyut: 10 } }).sebep).toBe("http_400");
    const icinde = tekParcaZarfi(bos(25), { sayfalama: { sayfa: 3, boyut: 10 } });
    expect(icinde.sebep).toBe("ayristirma");
    expect(icinde.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: oge_yok_toplam_var");
    expect(tekParcaZarfi(bos(100), { sayfalama: { sayfa: 2, boyut: 100 } }).sebep).toBe("http_400");

    // Sayfa bilgisi yoksa ötesi sayılamaz: eskisi gibi.
    expect(tekParcaZarfi(bos(25)).sebep).toBe("ayristirma");
    // Bozuk kanarya yalnız ayristirma'yı kaymaya çevirir; sayfa hatası http_400 kalır.
    expect(tekParcaZarfi(bos(25), { sayfalama: { sayfa: 4, boyut: 10 }, bozuk: ["yargitay"] }).sebep).toBe("http_400");
    expect(tekParcaZarfi(bos(25), { sayfalama: { sayfa: 3, boyut: 10 }, bozuk: ["yargitay"] }).sebep).toBe("ayristirma_kaymasi");
  });

  test("uçtan uca: Yargıtay'a 0 tabanlı gider, birleştiriciye 1 tabanlı sayfa ve gerçek boyut geçer (esas_no'da boyut 100)", async () => {
    const d = duzen();
    d.bekci.yanit("yargitay", "ara", arama([], 25));
    const z = gecerli(await federasyonAra(d.ctx, { ...KARISIK, sayfa: 4 }));
    expect(d.bekci.kaynaga("yargitay", "ara").map((i) => (i.govde as { sayfa: number }).sayfa)).toEqual([3, 3]);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(z.sebep).toBe("http_400");
    expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: sayfa_toplamin_otesinde");
    expect(z.sorgu_yorumu.notlar).toContain("toplam.yargitay: 25");

    // Üçüncü sayfa (başlangıç 20 < 25) öğe vermiyorsa kaynak tutarsızdır, sayfa hatası değil.
    const icinde = duzen();
    icinde.bekci.yanit("yargitay", "ara", arama([], 25));
    const zi = gecerli(await federasyonAra(icinde.ctx, { metin: "kira", sayfa: 3 }));
    expect(zi.sebep).toBe("ayristirma");
    expect(zi.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: oge_yok_toplam_var");

    const esas = duzen();
    esas.bekci.yanit("yargitay", "ara", arama([], 100));
    const ze = gecerli(await federasyonAra(esas.ctx, { esas_no: "2024/512", sayfa: 2 }));
    expect(esas.bekci.kaynaga("yargitay", "ara").every((i) => (i.govde as { boyut: number }).boyut === 100)).toBe(true);
    expect(ze.sebep).toBe("http_400"); // (2-1)*100 >= 100: boyut 100 hesaba girdi

    // Bedesten (1 tabanlı) de aynı.
    const b = duzen();
    b.bekci.yanit("bedesten", "ara", arama([], 25));
    const zb = gecerli(await federasyonAra(b.ctx, { metin: "kira", bedesten_turler: ["KYB"], sayfa: 4 }));
    expect(zb.sebep).toBe("http_400");
    expect(zb.sorgu_yorumu.notlar).toContain("toplam.bedesten: 25");
  });
});

describe("I3: alan süzgeci uygulanamayan kaynak (GERÇEK manifestler; Yargıtay planlama mantığı için `aktif` kılınmış kopya)", () => {
  // Gerçek `yargitay` manifesti `kapali`dır ve aktif olmayan kaynak plana girmez (R3 M-4); bu blok Yargıtay'ın alan/süzgeç mantığını sınadığından kopyada aktif sayılır.
  const GERCEK = structuredClone(gercekManifestler) as unknown as TestManifestleri;
  GERCEK.kaynaklar["yargitay"]!.durum = "aktif";
  const yokSayilan = (d: ReturnType<typeof yonlendirmeDetayi>) => d.notlar.filter((n) => n.startsWith("yok_sayilan_filtre:"));

  test("Yargıtay yüksek yargı: hukuk ve ceza aynı gövdeye düşer → alan açıkça verildiyse filtre_yok_sayildi + kaynak adlı not", () => {
    for (const alan of [["ceza" as const], ["hukuk" as const]]) {
      const d = yonlendirmeDetayi({ metin: "xyz", alan, mahkeme_duzeyi: ["yuksek_yargi"] }, GERCEK);
      expect(d.uyarilar, alan.join()).toEqual(["filtre_yok_sayildi"]);
      const notlar = yokSayilan(d);
      expect(notlar).toHaveLength(1);
      expect(notlar[0]).toContain("yargitay");
      expect(notlar[0]).toContain("alan");
    }
  });

  test("Bedesten: hukuk ile idare farklı bedesten_tur taşır → süzgeç uygulanır, uyarı yok", () => {
    const bedestenli = structuredClone(gercekManifestler) as unknown as TestManifestleri;
    delete bedestenli.kaynaklar["yargitay"];
    for (const alan of [["hukuk" as const], ["idare" as const], ["hukuk" as const, "idare" as const]]) {
      const d = yonlendirmeDetayi({ metin: "xyz", alan, mahkeme_duzeyi: ["yuksek_yargi"] }, bedestenli);
      expect(d.plan.map((p) => p.kaynak), alan.join()).toEqual(["bedesten"]);
      expect(d.uyarilar, alan.join()).toEqual([]);
    }
    // Yargıtay'la birlikte olduğunda uyarı yalnız Yargıtay'ı adlandırır.
    const birlikte = yonlendirmeDetayi({ metin: "xyz", alan: ["hukuk"], mahkeme_duzeyi: ["yuksek_yargi"] }, GERCEK);
    expect(birlikte.plan.map((p) => p.kaynak)).toEqual(["bedesten", "yargitay"]);
    expect(yokSayilan(birlikte)).toHaveLength(1);
    expect(yokSayilan(birlikte)[0]).not.toContain("bedesten");
  });

  test("alan verilmediyse (süzgeç yok) uyarı yok; tüm alanlar istenirse ya da farklı mahkeme türü listesi olan düzeylerde uyarı yok; anayasa alan'dan bağımsız", () => {
    expect(yonlendirmeDetayi({ metin: "xyz" }, GERCEK).uyarilar).toEqual([]);
    expect(yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["yuksek_yargi"] }, GERCEK).uyarilar).toEqual([]);
    // hukuk + ceza ikisi de istendi: ayrılacak bir şey yok.
    expect(yonlendirmeDetayi({ metin: "xyz", alan: ["hukuk", "ceza"], mahkeme_duzeyi: ["yuksek_yargi"] }, GERCEK).uyarilar).toEqual([]);
    // Yargıtay ilk derece: alanlar farklı mahkeme_turu_adlari listeleriyle ayrışır.
    expect(yonlendirmeDetayi({ metin: "xyz", alan: ["hukuk"], mahkeme_duzeyi: ["ilk_derece"] }, GERCEK).uyarilar).toEqual([]);
    expect(yonlendirmeDetayi({ metin: "xyz", alan: ["ceza"], mahkeme_duzeyi: ["ilk_derece"] }, GERCEK).uyarilar).toEqual([]);
    expect(yonlendirmeDetayi({ metin: "xyz", alan: ["ceza"], mahkeme_duzeyi: ["anayasa"] }, GERCEK).uyarilar).toEqual([]);
    // `bedesten_turler` yolu kendi bildirimini yapar; ikinci kez eklenmez.
    expect(yokSayilan(yonlendirmeDetayi({ metin: "xyz", bedesten_turler: ["KYB"], alan: ["ceza"] }, GERCEK))).toHaveLength(1);
  });

  test("uçtan uca: zarf uyarısı ve ipucu", async () => {
    const d = duzen();
    d.bekci.yanit("yargitay", "ara", arama([yargitayKunye("U1")]));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira", alan: ["ceza"], mahkeme_duzeyi: ["yuksek_yargi"] }));
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar.some((n) => n.startsWith("yok_sayilan_filtre:") && n.includes("yargitay"))).toBe(true);
    // Alan yazılmadı: süzgeç de uyarı da yok.
    const temiz = gecerli(await federasyonAra(duzen().ctx, { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi"] }));
    expect(temiz.uyari).not.toContain("filtre_yok_sayildi");
  });
});

describe("Minor 1: bütçe dolduktan sonra RPC gönderilmez", () => {
  test("Bedesten 404'ü bütçeyi bitirdiyse Yargıtay yedek araması çağrılmaz: zaman_asimi", async () => {
    const d = duzen();
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    d.bekci.yanit("bedesten", "getir", () => {
      d.saat.now += ARAC_BUTCESI_MS;
      return hata("http_404", "belge_servisi");
    });
    const { zarf, belge } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    gecerli(zarf);
    expect(d.bekci.kaynaga("yargitay")).toEqual([]);
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("zaman_asimi");
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "yargitay")).toEqual({ kaynak: "yargitay", durum: "erisilemedi", sebep: "zaman_asimi", toplam: null });
    expect(belge).toBeUndefined();
  });

  test("bütçe dolduysa durum() de sorulmaz; elde edilen sonuç yine de döner", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", () => {
      d.saat.now += ARAC_BUTCESI_MS;
      return arama([bedestenKunye("B1")]);
    });
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira", bedesten_turler: ["KYB"] }));
    expect(z.durum).toBe("sonuc_var");
    expect(d.bekci.durumCagrilari).toEqual([]);
    // Bütçe dolmadıysa durum() sorulur.
    const normal = duzen();
    await federasyonAra(normal.ctx, { metin: "kira", bedesten_turler: ["KYB"] });
    expect(normal.bekci.durumCagrilari).toEqual(["bedesten"]);
  });
});

describe("Minor 2: bütçe zamanlayıcısı", () => {
  test("çağrı bitince zamanlayıcı iptal edilir (federasyonAra, kararGetir, tr_uri yolu); boş planda hiç kurulmaz", async () => {
    const d = duzen();
    await federasyonAra(d.ctx, { metin: "kira" });
    expect([d.saat.kurulan, d.saat.bekleyen]).toEqual([1, 0]);

    const k = duzen();
    k.bekci.yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    await kararGetir(k.ctx, { kimlik: "yargitay:U1" });
    expect([k.saat.kurulan, k.saat.bekleyen]).toEqual([2, 0]); // bütçe ve saklı künyenin okuma sınırı

    const u = duzen();
    u.bekci.yanit("yargitay", "ara", arama([yargitayKunye("U1")])).yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    await kararGetir(u.ctx, { tr_uri: "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880" });
    expect([u.saat.kurulan, u.saat.bekleyen]).toEqual([2, 0]);

    const bos = duzen();
    await federasyonAra(bos.ctx, { metin: "xyz", mahkeme_duzeyi: ["istinaf"], alan: ["ceza"] });
    await parcalariCalistir(bos.ctx, []);
    expect(bos.saat.kurulan).toBe(0);
  });

  test("bütçe dolarsa zamanlayıcı zaten tüketilmiştir: bekleyen kalmaz", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", () => askida()).yanit("yargitay", "ara", () => askida());
    const bekleyen = federasyonAra(d.ctx, { metin: "kira" });
    await gercekBekle(15);
    expect(d.saat.bekleyen).toBe(1);
    await d.saat.ilerle(ARAC_BUTCESI_MS);
    const z = gecerli(await bekleyen);
    expect(z.sebep).toBe("zaman_asimi");
    expect(d.saat.bekleyen).toBe(0);
  });
});

describe("Minor 3: Yargıtay'dan gelen bozuk kimlik", () => {
  test("Bedesten→Yargıtay yedeğinde bozuk kimlik GirdiHatasi değil ayristirma olur; metne gidilmez", async () => {
    const d = duzen();
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi")).yanit("yargitay", "ara", arama([yargitayKunye("U1", { kimlik: "yargitay:bozuk kimlik!" })]));
    const { zarf, belge } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    gecerli(zarf);
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("ayristirma");
    expect(belge).toBeUndefined();
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "yargitay")).toEqual({ kaynak: "yargitay", durum: "erisilemedi", sebep: "ayristirma", toplam: null });
    expect(d.bekci.kaynaga("yargitay", "getir")).toEqual([]);
  });
});

describe("Minor 4: daire yok + genel mahkeme", () => {
  test("tekilleştirme anahtarı yok: aynı numaralı farklı daire kararları birleşmez; belirli mahkeme adı (yerel) hâlâ birleşir", () => {
    const genel = (id: string, mahkeme: string) => bedestenKunye(id, { daire: null, mahkeme });
    // Bedesten `birimAdi` yokken künyenin mahkemesi türün kendisidir; ya da yalnız kurum adıdır.
    for (const mahkeme of ["YARGITAYKARARI", "Yargıtay", "Danıştay", "Anayasa Mahkemesi"]) {
      expect(tekillestirmeAnahtari(genel("B1", mahkeme) as Extract<Sonuc, { tip: "karar" }>), mahkeme).toBeNull();
      expect(kunyeleriTekillestir([genel("B1", mahkeme), genel("B2", mahkeme)]), mahkeme).toHaveLength(2);
    }
    // Daire biliniyorsa anahtar vardır ve birleşir.
    expect(tekillestirmeAnahtari(bedestenKunye("B1") as Extract<Sonuc, { tip: "karar" }>)).not.toBeNull();
    expect(kunyeleriTekillestir([bedestenKunye("B1"), yargitayKunye("U1")])).toHaveLength(1);
    // Genel kurul esasının ortasına daireyi de yazan kaynak aynı kararı söyler; başka dairede yazım değiştirilmez.
    const kurul = (esas_no: string, daire: string) => [bedestenKunye("B1", { daire, esas_no, tr_uri: null }), yargitayKunye("U1", { daire, esas_no: "2017/2122", tr_uri: null })];
    for (const daire of ["Hukuk Genel Kurulu", "Ceza Genel Kurulu"]) for (const no of ["2017/(7)22-2122", "2017/22-2122", "2017/16.HD-2122"]) expect(kunyeleriTekillestir(kurul(no, daire)), `${daire} ${no}`).toHaveLength(1);
    expect(kunyeleriTekillestir(kurul("2017/22-2122", "9. Hukuk Dairesi"))).toHaveLength(2);
    // Belirli mahkeme adı daire olmadan da ayırt edicidir.
    expect(kunyeleriTekillestir([yerelKunye("Y1"), yerelKunye("Y2")])).toHaveLength(1);
    expect(kunyeleriTekillestir([yerelKunye("Y1"), yerelKunye("Y2", { mahkeme: "Ankara 3. Asliye Ticaret Mahkemesi" })])).toHaveLength(2);
  });
});

describe("Minor 5: Yargıtay metin sınırları geçitte denetlenir", () => {
  const sozcuk = (n: number) => Array.from({ length: n }, () => "ab").join(" ");

  test.each([
    ["iki karakter", "ab"],
    ["yıldız", "kira*"],
    ["31 sözcük", sozcuk(31)],
    ["denetim karakterleri boşluğa döner: geriye 2 karakter", "ab\u0001\u0002"],
    ["U+0085 Python'da boşluktur: geriye 2 karakter", "ab\u0085"],
    ["BMP dışı iki harf = 2 kod noktası (UTF-16'da 4 birim)", "\u{1D41A}\u{1D41A}"],
    ["251 kod noktası (BMP dışı harf)", "\u{1D41A}".repeat(251)],
    ["31 sözcük U+0085 ile ayrılmış", Array.from({ length: 31 }, () => "ab").join("\u0085")],
    ["31 sözcük U+3000 ile ayrılmış", Array.from({ length: 31 }, () => "ab").join("\u3000")],
  ])("%s: Yargıtay parçaları plandan düşer, Bedesten kalır; filtre_yok_sayildi + not", (_ad, metin) => {
    const d = yonlendirmeDetayi({ metin }, manifestler());
    expect(d.plan.map((p) => p.kaynak)).toEqual(["bedesten"]);
    expect(d.uyarilar).toEqual(["filtre_yok_sayildi"]);
    expect(d.notlar.some((n) => n.includes("metin yargitay sınırlarını aşıyor"))).toBe(true);
  });

  test.each([
    ["üç karakter", "abc"],
    ["30 sözcük", sozcuk(30)],
    ["250 karakter", "a".repeat(250)],
    ["denetim karakteri boşluk olur: 'a b'", "a\u0001b"],
    ["3 kod noktası (biri emoji; UTF-16'da 4 birim)", "ab\u{1F600}"],
    ["250 kod noktası (BMP dışı harf; UTF-16'da 500 birim)", "\u{1D41A}".repeat(250)],
    ["30 sözcük U+0085 ile ayrılmış", Array.from({ length: 30 }, () => "ab").join("\u0085")],
    ["U+FEFF Python'da boşluk değil: 31 'sözcük' tek sözcüktür", Array.from({ length: 31 }, () => "ab").join("\ufeff")],
  ])("%s: sınır içinde, hiçbir parça düşmez", (_ad, metin) => {
    const d = yonlendirmeDetayi({ ...KARISIK, metin }, manifestler());
    expect(d.plan.map((p) => p.kaynak)).toEqual(["bedesten", "yargitay", "yargitay"]);
    expect(d.uyarilar).toEqual([]);
  });

  test("tüm planlanan parçalar reddederse GirdiHatasi; plan zaten boşsa (kapsam yok) değil; metin yoksa denetim yok; AYM sınır tanımaz", async () => {
    expect(() => yonlendirmeDetayi({ metin: "ab", mahkeme_turu: ["Aile"] }, manifestler())).toThrow(GirdiHatasi);
    const d = duzen();
    const hata_ = await federasyonAra(d.ctx, { metin: "ab", mahkeme_turu: ["Aile"] }).catch((e: unknown) => e);
    expect(hata_).toBeInstanceOf(GirdiHatasi);
    expect((hata_ as GirdiHatasi).sorunlar.join(" ")).toContain("metin");
    expect(d.bekci.cagrilar).toEqual([]);

    expect(yonlendir({ metin: "ab", mahkeme_duzeyi: ["istinaf"], alan: ["ceza"] }, manifestler())).toEqual([]);
    expect(yonlendir({ esas_no: "2024/512", mahkeme_duzeyi: KARISIK.mahkeme_duzeyi }, manifestler()).map((p) => p.kaynak)).toEqual(["bedesten", "yargitay", "yargitay"]);
    expect(yonlendir({ metin: "a*", mahkeme_duzeyi: ["anayasa"] }, manifestler()).map((p) => p.kaynak)).toEqual(["aym", "aym"]);
  });

  test("uçtan uca: reddeden Yargıtay'a çağrı gitmez; zarf caveat taşır", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("B1")]));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira*" }));
    expect(d.bekci.cagrilar.map((c) => c.istek.kaynak)).toEqual(["bedesten"]);
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });
});

describe("Minor 7: kapsam notu ipucuyu yükseltir (uçtan uca)", () => {
  test("kamuya_acik_kaynak_yok notlu sonuçlu zarf en az proceed_with_caveat; not yoksa auto_proceed", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", arama([bedestenKunye("D1", { tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "3. Daire" })]));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira", mahkeme_duzeyi: ["yuksek_yargi", "istinaf"], alan: ["idare"] }));
    expect(z.durum).toBe("sonuc_var");
    expect(z.kapsam_notu).toBe("kamuya_acik_kaynak_yok");
    expect(z.uyari).toEqual([]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");

    const dogrudan = zarflariBirlestir([parca("bedesten", [bedestenKunye("B1")])], {}, new Set(), { simdi: SIMDI, kapsamNotu: "kamuya_acik_kaynak_yok" });
    expect(dogrudan.agent_action_hint).toBe("proceed_with_caveat");
    expect(zarflariBirlestir([parca("bedesten", [bedestenKunye("B1")])], {}, new Set(), { simdi: SIMDI }).agent_action_hint).toBe("auto_proceed");
  });
});

describe("Minor 8: mahkeme_turu eşleşmezse geçerli adlar bildirilir", () => {
  test("eşleşmeyen ad için not geçerli adları listeler; eşleşen ad için not yok", () => {
    const yok = yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["ilk_derece"], mahkeme_turu: ["Olmayan Mahkeme"] }, manifestler());
    expect(yok.plan).toEqual([]);
    const not = yok.notlar.find((n) => n.includes("mahkeme_turu eşleşmedi"));
    expect(not).toBeDefined();
    for (const ad of YARGITAY_ILK_DERECE_HUKUK) expect(not, ad).toContain(ad);
    // Kullanıcının girdisi hiçbir notta geri yansıtılmaz (yalnız geçerli adlar listelenir).
    expect(yok.notlar.join("\n")).not.toContain("Olmayan Mahkeme");

    // Kısmi eşleşme: yalnız eşleşmeyen ad bildirilir.
    const kismi = yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["ilk_derece"], mahkeme_turu: ["Aile", "Yok Mahkeme"] }, manifestler());
    expect(kismi.plan[0]!.parametreler["mahkeme_turu_adlari"]).toEqual(["Aile"]);
    expect(kismi.notlar.filter((n) => n.includes("mahkeme_turu eşleşmedi"))).toHaveLength(1);
    expect(kismi.notlar.some((n) => n.includes("mahkeme_turu eşleşmedi") && n.includes("Asliye Ticaret"))).toBe(true);
    expect(kismi.notlar.join("\n")).not.toContain("Yok Mahkeme");
    // Birden çok eşleşmeyen ad tek not üretir.
    const cok = yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["ilk_derece"], mahkeme_turu: ["Yok Bir", "Yok Iki"] }, manifestler());
    expect(cok.notlar.filter((n) => n.includes("mahkeme_turu eşleşmedi"))).toHaveLength(1);
    expect(cok.notlar.join("\n")).not.toMatch(/Yok (Bir|Iki)/);

    // Slug eşitliği: büyük/küçük harf ve aksan farkı eşleşmedir.
    expect(yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["ilk_derece"], mahkeme_turu: ["agir ceza"], alan: ["ceza"] }, manifestler()).notlar.some((n) => n.includes("eşleşmedi"))).toBe(false);
  });

  test("eşleşen kayıtların hiç adı yoksa (yüksek yargı) tüm kaynakların adları listelenir", () => {
    const d = yonlendirmeDetayi({ metin: "xyz", mahkeme_duzeyi: ["yuksek_yargi"], mahkeme_turu: ["Aile"] }, manifestler());
    expect(d.plan).toEqual([]);
    const not = d.notlar.find((n) => n.includes("mahkeme_turu eşleşmedi"));
    expect(not).toBeDefined();
    expect(not).toContain("Ağır Ceza");
    expect(not).toContain("Vergi");
  });
});

describe("Minor 9: tek GERCEK_SAAT", () => {
  test("src/saat.ts'te yaşar ve iptal edilebilir; bekci.ts/federasyon.ts kendi kopyasını tanımlamaz", async () => {
    const { GERCEK_SAAT } = await import("../src/saat");
    expect(Math.abs(GERCEK_SAAT.simdi() - Date.now())).toBeLessThan(1000);
    const iptal = new AbortController();
    const uzun = GERCEK_SAAT.bekle(60_000, iptal.signal);
    iptal.abort();
    await uzun; // zamanlayıcı temizlendi ve söz çözüldü
    const onceden = new AbortController();
    onceden.abort();
    await GERCEK_SAAT.bekle(60_000, onceden.signal);
    for (const dosya of ["bekci.ts", "federasyon.ts"]) {
      expect(readFileSync(join(KOK, "gateway", "src", dosya), "utf-8"), dosya).not.toMatch(/const GERCEK_SAAT/);
    }
  });
});

// --- Son inceleme (277e3da sonrası): M-A … M-G -------------------------------------------------------------------------------------

describe("M-A: bütçe zamanlayıcısı saatten önce ateşlerse de bitmiş sayılır", () => {
  test("zamanlayıcı Date.now bitişe ulaşmadan çalarsa sonraki RPC yine gönderilmez", async () => {
    const d = duzen();
    await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
    d.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
    // Künye okunurken zamanlayıcı ateşlenir; sanal saat İLERLEMEZ (bitiş anının ~1 ms öncesi).
    const gercekGet = d.kv.get.bind(d.kv);
    d.kv.get = async (anahtar: string) => {
      await d.saat.tetikle(ARAC_BUTCESI_MS);
      return gercekGet(anahtar);
    };
    const baslangic = d.saat.now;
    const { zarf } = await kararGetir(d.ctx, { kimlik: "bedesten:B1" });
    gecerli(zarf);
    await gercekBekle(30); // özet hesabı bitse bile geç bir gönderim olmamalı
    expect(d.saat.now).toBe(baslangic);
    expect(d.bekci.kaynaga("yargitay")).toEqual([]);
    expect(zarf.sebep).toBe("zaman_asimi");
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "yargitay")).toEqual({ kaynak: "yargitay", durum: "erisilemedi", sebep: "zaman_asimi", toplam: null });
  });
});

describe("M-B: istemci_tarafi_suzme sonuc_tavani_kesildi'den önce gelir", () => {
  test("ikisi birden varsa 0 öğeli parça indeks_yok/istemci_tarafi_suzme_bos olur", () => {
    for (const uyarilar of [["sonuc_tavani_kesildi", "istemci_tarafi_suzme"], ["istemci_tarafi_suzme", "sonuc_tavani_kesildi"]]) {
      const z = tekParcaZarfi(parca("yargitay", [], 1000, uyarilar));
      expect(z.sebep, uyarilar.join()).toBe("indeks_yok");
      expect(z.sorgu_yorumu.notlar).toContain("ayrinti.yargitay: istemci_tarafi_suzme_bos");
      expect(z.sorgu_yorumu.notlar).not.toContain("ayrinti.yargitay: sonuc_tavani_kesildi");
    }
    // Yalnız tavan: eskisi gibi.
    expect(tekParcaZarfi(parca("yargitay", [], 1000, ["sonuc_tavani_kesildi"])).sebep).toBe("http_400");
  });
});

describe("M-E: Yargıtay boyut 100 varsayılanı zarfta bildirilir", () => {
  const not = (g: KararAraGirdisi) => yonlendirmeDetayi(g, manifestler()).notlar.filter((n) => n.includes("Yargıtay sayfa boyutu"));

  test("esas/karar numaralı aramada boyut verilmediyse tek not; boyut verildiyse, numarasız aramada ya da Yargıtay düştüyse yok", async () => {
    expect(not({ esas_no: "2024/512", mahkeme_duzeyi: KARISIK.mahkeme_duzeyi })).toHaveLength(1); // iki Yargıtay parçası, tek not
    expect(not({ esas_no: "2024/512" })[0]).toContain("100");
    expect(not({ metin: "kira", karar_no: "2025/880" })).toHaveLength(1);
    expect(not({ metin: "kira", esas_no: "2024/512", boyut: 20 })).toEqual([]);
    expect(not({ metin: "kira" })).toEqual([]);
    expect(not({ metin: "ab", esas_no: "2024/512" })).toEqual([]); // metin sınırı: Yargıtay sorgulanmadı
    expect(not({ esas_no: "2019/12", mahkeme_duzeyi: ["anayasa"] })).toEqual([]); // Yargıtay planda yok

    const d = duzen();
    const z = gecerli(await federasyonAra(d.ctx, { esas_no: "2024/512" }));
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("Yargıtay sayfa boyutu"))).toHaveLength(1);
  });
});

describe("M-G: tr_uri künye aramasında istemci süzmeli boş sayfa", () => {
  const uri = "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880";

  test("eşleşme yok + istemci_tarafi_suzme → indeks_yok (eslesme_belirsiz korunur); süzme uyarısı yoksa eskisi gibi http_404", async () => {
    const d = duzen();
    d.bekci.yanit("yargitay", "ara", arama([], 0, ["istemci_tarafi_suzme"]));
    const { zarf, belge } = await kararGetir(d.ctx, { tr_uri: uri });
    gecerli(zarf);
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sebep).toBe("indeks_yok");
    expect(zarf.uyari).toContain("eslesme_belirsiz");
    expect(zarf.kaynaklar_durumu.find((k) => k.kaynak === "yargitay")).toEqual({ kaynak: "yargitay", durum: "erisilemedi", sebep: "indeks_yok", toplam: null });
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("yalnız bir sayfa"))).toBe(true);
    expect(belge).toBeUndefined();
    expect(d.bekci.kaynaga("yargitay", "getir")).toEqual([]);

    // Süzme uyarısı yok: yokluk kanıtlanmış sayılır (eskisi gibi).
    const duz = duzen();
    const dz = (await kararGetir(duz.ctx, { tr_uri: uri })).zarf;
    expect(dz.sebep).toBe("http_404");
    expect(dz.uyari).toContain("eslesme_belirsiz");

    // Kaynak sağlıksızsa onun sebebi önceliklidir (değişmedi).
    const kapali = duzen();
    kapali.bekci.yanit("yargitay", "ara", arama([], 0, ["istemci_tarafi_suzme"])).yanit("bedesten", "ara", hata("tr_isci_cevrimdisi", "ag"));
    expect((await kararGetir(kapali.ctx, { tr_uri: uri })).zarf.sebep).toBe("tr_isci_cevrimdisi");

    // Bir eşleşme varsa süzme uyarısı sonucu bozmaz.
    const var_ = duzen();
    var_.bekci.yanit("yargitay", "ara", arama([yargitayKunye("U1")], 1, ["istemci_tarafi_suzme"])).yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
    expect((await kararGetir(var_.ctx, { tr_uri: uri })).zarf).toMatchObject({ durum: "sonuc_var", uyari: [] }); // aranan karar bulundu: listenin eksikliği onu ilgilendirmez
  });

  describe("adresle aranırken eksik yanıt «eşleşme yok» diye okunmaz: sebep karar_ara'nınkiyle aynıdır", () => {
    const danistay = "tr://danistay/6-daire/2024-512/2025-880";
    const engelli = (d: Duzen) => void (d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 30_000), son_kanarya: {} });
    const bozuk = (d: Duzen) => void (d.bekci.durumlar["bedesten"] = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(SIMDI), durum: "bozuk", toplam: 0 } } });
    test.each<[string, (d: Duzen) => void, Sebep, string]>([
      ["kayıt var ama okunamadı", (d) => void d.bekci.yanit("bedesten", "ara", arama([], 1, ["ayristirma_kaymasi_olasi"])), "ayristirma", "oge_yok_toplam_var"],
      ["30 saniye önce engel, boş yanıt", engelli, "hiz_siniri", "engel_sonrasi_bos"],
      ["kanarya bozuk, boş yanıt", bozuk, "ayristirma_kaymasi", "kanarya_bozuk"],
    ])("%s", async (_ad, kur, sebep, ayrinti) => {
      const [aranan, istenen] = [duzen(), duzen()];
      kur(aranan);
      kur(istenen);
      const ara = gecerli(await federasyonAra(aranan.ctx, { daire: "Danıştay 6. Daire", esas_no: "2024/512" }));
      const { zarf } = await kararGetir(istenen.ctx, { tr_uri: danistay });
      gecerli(zarf);
      expect([ara.sebep, zarf.sebep]).toEqual([sebep, sebep]);
      expect(zarf.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "erisilemedi", sebep, toplam: null }]);
      expect(zarf.sorgu_yorumu.notlar).toContain(`ayrinti.bedesten: ${ayrinti}`);
      expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain("yanıtı eksik olabilir, biraz sonra yeniden deneyin");
      expect(zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("eşleşme bulamadı");
      expect(zarf.uyari).toEqual(expect.arrayContaining(ara.uyari.filter((u) => u.startsWith("ayristirma"))));
    });

    const baskaDaire = (n: number): Kunye[] =>
      Array.from({ length: n }, (_, i) => yargitayKunye(`D${i}`, { kaynak: "bedesten", kimlik: `bedesten:D${i}`, tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "10. Daire", karar_tarihi: `2025-06-${String(i + 1).padStart(2, "0")}`, tr_uri: "tr://danistay/10-daire/2024-512/2025-880" }));
    test.each<[string, CagriSonucu, ((d: Duzen) => void) | null, Sebep, string]>([
      ["2 kayıttan biri okunamadı, öbürü başka dairenin", arama(baskaDaire(1), 2, ["ayristirma_kaymasi_olasi"]), null, "indeks_yok", "2 kayıttan 1 tanesini verdi"],
      ["40 kayıttan 20'si geldi, uyan yok", arama(baskaDaire(20), 40), null, "indeks_yok", "40 kayıttan 20 tanesini verdi"],
      ["istemcide süzülen sayfada başka dairenin kaydı", arama(baskaDaire(1), 1, ["istemci_tarafi_suzme"]), null, "indeks_yok", "yalnız bir sayfa"],
      ["başka dairenin kaydı, kanarya bozuk", arama(baskaDaire(1)), bozuk, "ayristirma_kaymasi", "yanıtı eksik olabilir"],
      ["başka dairenin kaydı, 30 saniye önce engel", arama(baskaDaire(1)), engelli, "hiz_siniri", "yanıtı eksik olabilir"],
    ])("uyan kayıt taşımayan eksik yanıt: %s", async (_ad, yanit, kur, sebep, soz) => {
      const d = duzen();
      d.bekci.yanit("bedesten", "ara", yanit);
      kur?.(d);
      const { zarf } = await kararGetir(d.ctx, { tr_uri: danistay });
      gecerli(zarf);
      expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep, kaynaklar_durumu: [{ kaynak: "bedesten", durum: "erisilemedi", sebep }], agent_action_hint: "proceed_with_caveat" });
      expect(zarf.sorgu_yorumu.notlar.join("\n")).toContain(soz);
      expect(zarf.sorgu_yorumu.notlar.join("\n")).not.toContain("eşleşme bulamadı");
      expect(zarf.uyari.includes("eslesme_belirsiz")).toBe(sebep === "indeks_yok"); // yeniden denemek değiştirmez
    });

    test("listenin tamamı geldi, hepsi başka dairenin: kanıt eksiksizdir, http_404", async () => {
      const d = duzen();
      d.bekci.yanit("bedesten", "ara", arama(baskaDaire(3)));
      expect((await kararGetir(d.ctx, { tr_uri: danistay })).zarf).toMatchObject({ sebep: "http_404", uyari: ["eslesme_belirsiz"], kaynaklar_durumu: [{ kaynak: "bedesten", durum: "tamam" }] });
    });

    test("sağlıklı boş yanıtta eskisi gibi http_404 ve «eşleşme bulamadı»", async () => {
      const { zarf } = await kararGetir(duzen().ctx, { tr_uri: danistay });
      expect(zarf).toMatchObject({ sebep: "http_404", uyari: ["eslesme_belirsiz"], kaynaklar_durumu: [{ kaynak: "bedesten", durum: "tamam" }] });
      expect(zarf.sorgu_yorumu.notlar).toEqual(["tr_uri ile künye araması eşleşme bulamadı"]);
    });

    test("bir kaynak eksik yanıt verdi, öbürü kararı buldu: karar döner, eksik kaynağın uyarısı zarfa geçer", async () => {
      const d = duzen();
      d.bekci.yanit("bedesten", "ara", arama([], 1, ["ayristirma_kaymasi_olasi"])).yanit("yargitay", "ara", arama([yargitayKunye("U1")])).yanit("yargitay", "getir", belgeYaniti(await belgeUret()));
      const { zarf } = await kararGetir(d.ctx, { tr_uri: uri });
      expect(zarf.durum).toBe("sonuc_var");
      expect(zarf.uyari).toContain("ayristirma_kaymasi_olasi");
    });
  });
});

// ===========================================================================================================================
// birleştirme D2: `kunye_dogrula` ile paylaşılan künye yardımcıları (federasyon.ts tek kaynak; kunye-dogrula.ts'teki kopyalar kaldırıldı)
// ===========================================================================================================================

describe("D2: paylaşılan künye yardımcıları", () => {
  const maddeDugumu = (): Sonuc => ({ tip: "madde_dugumu", madde_id: "m1", madde_no: "1", baslik: "Madde 1", cocuklar: [], ...AYRILMIS });

  test("bedestenTurleri: tr:// türüne göre Bedesten itemType'ları, manifestin bedesten_tur kümesiyle kesişir", () => {
    const d = duzen();
    expect(bedestenTurleri(d.ctx, "yargitay")).toEqual(["YARGITAYKARARI", "KYB"]);
    expect(bedestenTurleri(d.ctx, "danistay")).toEqual(["DANISTAYKARAR"]);
    expect(bedestenTurleri(d.ctx, "yerel")).toEqual(["YERELHUKUK"]);
    expect(bedestenTurleri(d.ctx, "istinaf")).toEqual(["ISTINAFHUKUK"]);
    expect(bedestenTurleri(d.ctx, "aym")).toEqual([]);
    // manifest bir türü kapsamıyorsa o tür dışarıda kalır (manifestte KYB yok → yalnız YARGITAYKARARI)
    const kybsiz = duzen({
      manifestler: manifestler((m) => {
        for (const k of m.kaynaklar["bedesten"]!.kapsam) if (k.bedesten_tur) k.bedesten_tur = k.bedesten_tur.filter((t) => t !== "KYB");
      }),
    });
    expect(bedestenTurleri(kybsiz.ctx, "yargitay")).toEqual(["YARGITAYKARARI"]);
    // bedesten manifesti hiç yoksa boş
    const bedestensiz = duzen({ manifestler: manifestler((m) => void delete m.kaynaklar["bedesten"]) });
    expect(bedestenTurleri(bedestensiz.ctx, "yargitay")).toEqual([]);
  });

  test("uriyeUyar: esas, karar ve daire (daire yoksa mahkeme) slug'ı birlikte tutmalı; karar olmayan öğe uymaz", () => {
    const ayr = ayristir("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880")!;
    expect(uriyeUyar(yargitayKunye("U1"), ayr)).toBe(true);
    expect(uriyeUyar(yargitayKunye("U1", { karar_no: "2025/881" }), ayr)).toBe(false);
    expect(uriyeUyar(yargitayKunye("U1", { esas_no: "2024/513" }), ayr)).toBe(false);
    expect(uriyeUyar(yargitayKunye("U1", { daire: "12. Hukuk Dairesi" }), ayr)).toBe(false);
    expect(uriyeUyar(yargitayKunye("U1", { daire: null, mahkeme: "9. Hukuk Dairesi" }), ayr)).toBe(true);
    expect(uriyeUyar(yargitayKunye("U1", { karar_no: null }), ayr)).toBe(false);
    expect(uriyeUyar(maddeDugumu(), ayr)).toBe(false);
    // AYM adresi: esas numarası ve dava tipi
    const aym = ayristir("tr://aym/norm/2019-12")!;
    expect(uriyeUyar(yargitayKunye("U1", { tur: "AYM_NORM", esas_no: "2019/12" }), aym)).toBe(true);
    expect(uriyeUyar(yargitayKunye("U1", { tur: "AYM_BIREYSEL", esas_no: "2019/12" }), aym)).toBe(false);
  });

  test("uriyeUyar: daire adının yazım farkı eşitlenir («Danıştay 15. Daire Başkanlığı» = 15-daire); aynı numaralı başka daire uymaz; ilk derecede ad olduğu gibi aranır", () => {
    const uyar = (mahkeme: string, daire: string, birim: string): boolean =>
      uriyeUyar(bedestenKunye("B1", { mahkeme, daire }), ayristir(`tr://${mahkeme === "Danıştay" ? "danistay" : "yargitay"}/${birim}/2024-512/2025-880`)!);
    for (const daire of ["15. Daire", "Danıştay 15. Daire Başkanlığı", "DANIŞTAY 15. DAİRE BAŞKANLIĞI", "On Beşinci Daire"]) expect(uyar("Danıştay", daire, "15-daire"), daire).toBe(true);
    for (const daire of ["Danıştay 5. Daire Başkanlığı", "5. Daire", "15. Hukuk Dairesi", "İdare Dava Daireleri Kurulu"]) expect(uyar("Danıştay", daire, "15-daire"), daire).toBe(false);
    expect(uyar("Danıştay", "Danıştay 15. Daire Başkanlığı", "danistay-15-daire-baskanligi")).toBe(true); // kaydın kendi adresi
    expect(uyar("Danıştay", "İdari Dava Daireleri Kurulu", "idare-dava-daireleri-kurulu")).toBe(true);
    expect(uyar("Yargıtay", "Yargıtay 9. Hukuk Dairesi Başkanlığı", "9-hukuk-dairesi")).toBe(true);
    expect(uyar("Yargıtay", "9. Ceza Dairesi", "9-hukuk-dairesi")).toBe(false); // Yargıtay'da hukuk ve ceza daireleri aynı numarayı taşır
    const yerel = ayristir("tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-100/2025-200")!;
    expect(uriyeUyar(yerelKunye("Y1"), yerel)).toBe(true);
    expect(uriyeUyar(yerelKunye("Y1", { mahkeme: "İstanbul 23. Asliye Ticaret Mahkemesi Başkanlığı" }), yerel)).toBe(false);
  });

  test("kunyeAramaPlani: yargitay → Yargıtay REST + Bedesten; danistay → yalnız Bedesten; aym → AYM; manifestte olmayan kaynak plana girmez (boş plan olabilir)", () => {
    const d = duzen();
    const numaralar = { esas_yil: 2024, esas_sira: 512, karar_yil: 2025, karar_sira: 880 };
    expect(kunyeAramaPlani(d.ctx, ayristir("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880")!)).toEqual([
      { kaynak: "yargitay", islem: "ara", parametreler: { ...numaralar, sayfa: 0, boyut: BOYUT_AZAMI } },
      { kaynak: "bedesten", islem: "ara", parametreler: { turler: ["YARGITAYKARARI", "KYB"], ...numaralar, sayfa: 1, boyut: BOYUT_AZAMI } },
    ]);
    expect(kunyeAramaPlani(d.ctx, ayristir("tr://danistay/6-daire/2024-512/2025-880")!)).toEqual([
      { kaynak: "bedesten", islem: "ara", parametreler: { turler: ["DANISTAYKARAR"], ...numaralar, sayfa: 1, boyut: BOYUT_AZAMI } },
    ]);
    expect(kunyeAramaPlani(d.ctx, ayristir("tr://aym/norm/2019-12")!)).toEqual([
      { kaynak: "aym", islem: "ara", parametreler: { tip: "NormDenetimi", esas_no: "2019/12", sayfa: 1, boyut: 20 } },
    ]);
    expect(kunyeAramaPlani(d.ctx, ayristir("tr://aym/bireysel/2019-12")!)).toEqual([
      { kaynak: "aym", islem: "ara", parametreler: { tip: "BireyselBasvuru", basvuru_no: "2019/12", sayfa: 1, boyut: 20 } },
    ]);
    // `karar_ara`nın varsayılan düzeyi bu planı daraltmaz: istinaf ve ilk derece adresi kendi türüyle aranır
    for (const [uri, tur] of [
      ["tr://istinaf/istanbul-bolge-adliye-mahkemesi-9-hukuk-dairesi/2024-512/2025-880", "ISTINAFHUKUK"],
      ["tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-512/2025-880", "YERELHUKUK"],
    ] as const) {
      expect(kunyeAramaPlani(d.ctx, ayristir(uri)!), uri).toEqual([{ kaynak: "bedesten", islem: "ara", parametreler: { turler: [tur], ...numaralar, sayfa: 1, boyut: BOYUT_AZAMI } }]);
    }
    // Bedesten manifesti yoksa Danıştay için plan boştur (Yargıtay REST yine vardır)
    const bedestensiz = duzen({ manifestler: manifestler((m) => void delete m.kaynaklar["bedesten"]) });
    expect(kunyeAramaPlani(bedestensiz.ctx, ayristir("tr://danistay/6-daire/2024-512/2025-880")!)).toEqual([]);
    expect(kunyeAramaPlani(bedestensiz.ctx, ayristir("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880")!).map((p) => p.kaynak)).toEqual(["yargitay"]);
  });

  test("kunyeAramaPlani: yalnız `durum: aktif` kaynak plana girer; yalnizEsas karar numarası olmadan aynı planı kurar (şerit E: E1, E2)", () => {
    const uri = ayristir("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880")!;
    const durumla = (durumlar: Record<string, string>) => duzen({ manifestler: manifestler((m) => { for (const [k, durum] of Object.entries(durumlar)) m.kaynaklar[k]!.durum = durum; }) }).ctx;
    for (const durum of ["kapali", "olculecek"]) {
      expect(kunyeAramaPlani(durumla({ yargitay: durum }), uri).map((p) => p.kaynak), durum).toEqual(["bedesten"]);
      expect(kunyeAramaPlani(durumla({ bedesten: durum }), uri).map((p) => p.kaynak), durum).toEqual(["yargitay"]);
      expect(kunyeAramaPlani(durumla({ yargitay: durum, bedesten: durum }), uri), durum).toEqual([]);
      expect(kunyeAramaPlani(durumla({ aym: durum }), ayristir("tr://aym/norm/2019-12")!), durum).toEqual([]);
    }
    expect(kunyeAramaPlani(duzen().ctx, uri, { yalnizEsas: true })).toEqual([
      { kaynak: "yargitay", islem: "ara", parametreler: { esas_yil: 2024, esas_sira: 512, sayfa: 0, boyut: BOYUT_AZAMI } },
      { kaynak: "bedesten", islem: "ara", parametreler: { turler: ["YARGITAYKARARI", "KYB"], esas_yil: 2024, esas_sira: 512, sayfa: 1, boyut: BOYUT_AZAMI } },
    ]);
  });

  test("eslesenKunyeler: kaynaklar arası aynı karar tek karardır; aynı kaynaktan ≥ 2 kayıt yalnız künyesi ve dolu tarihi aynıysa tek karardır, yoksa belirsizdir; uymayanlar yok sayılır", () => {
    const ayr = ayristir("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880")!;
    const ikiKaynak = eslesenKunyeler([yargitayKunye("U1"), bedestenKunye("B1"), yargitayKunye("U9", { esas_no: "2024/999" }), maddeDugumu()], ayr);
    expect(ikiKaynak.eslesen.map((k) => k.kimlik)).toEqual(["yargitay:U1", "bedesten:B1"]);
    expect(ikiKaynak.tekil).toHaveLength(1); // Yargıtay REST + Bedesten aynı karar: birleşir
    expect(ikiKaynak.belirsiz).toBe(false);
    // Daire adı iki kaynakta farklı yazılmışsa künyeler birleşmez: hangisinin seçileceği bilinmez, "kayıt yok" da denmez.
    const birlesmeyen = eslesenKunyeler([yargitayKunye("U1"), bedestenKunye("B1", { daire: "9. Hukuk Dairesi Başkanlığı" })], ayr);
    expect([birlesmeyen.eslesen.length, birlesmeyen.tekil.length, birlesmeyen.belirsiz]).toEqual([2, 2, true]);

    const cift = eslesenKunyeler([bedestenKunye("B1"), bedestenKunye("B2")], ayr); // kaynakta iki kez kayıtlı tek karar
    expect(cift.belirsiz).toBe(false);
    expect(cift.tekil.map((k) => [k.kimlik, k.es_kimlikler])).toEqual([["bedesten:B1", ["bedesten:B2"]]]);
    for (const [bir, iki] of [["2025-06-03", "2025-07-10"], ["2025-06-03", null], [null, null]] as const) {
      const ayri = eslesenKunyeler([bedestenKunye("B1", { karar_tarihi: bir }), bedestenKunye("B2", { karar_tarihi: iki })], ayr);
      expect([ayri.eslesen.length, ayri.belirsiz], `${bir} / ${iki}`).toEqual([2, true]);
    }
    const ayniKimlik = eslesenKunyeler([bedestenKunye("B1", { karar_tarihi: null }), bedestenKunye("B1", { karar_tarihi: null })], ayr); // geniş ve dar aramada aynı kayıt
    expect([ayniKimlik.tekil.length, ayniKimlik.belirsiz]).toEqual([1, false]);
    // AYM adresi karar numarası taşımaz: aynı başvurunun aynı gün verilmiş iki kararı tek karar sayılmaz.
    const aymKunye = (id: string, karar_no: string) => bedestenKunye(id, { kaynak: "aym", kimlik: `aym:${id}`, tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", daire: null, esas_no: "2019/12", karar_no });
    expect(eslesenKunyeler([aymKunye("A1", "2020/1"), aymKunye("A2", "2020/2")], ayristir("tr://aym/norm/2019-12")!).belirsiz).toBe(true);

    const hicbiri = eslesenKunyeler([yargitayKunye("U9", { esas_no: "2024/999" })], ayr);
    expect(hicbiri).toEqual({ eslesen: [], tekil: [], belirsiz: false });
  });
});

// ===========================================================================================================================
// Bekçinin kendi reddi (C5): `jeton_yok` ve `kuyruk_dolu` zarfta ayrıntı koduyla ve ne yapılacağını söyleyen tek cümleyle görünür
// ===========================================================================================================================

describe("bekçinin kendi reddi: karar_ara ve karar_getir aynı notu yazar", () => {
  const ret = (kod: string): CagriSonucu => hata("hiz_siniri", kod);
  /** Zarfta beklenen iki satır: makinenin okuduğu kod ve ajanın okuduğu cümle. */
  const beklenen = (kaynak: string, kod: string) => [`ayrinti.${kaynak}: ${kod}`, bekciReddiNotu(kaynak, ret(kod))];
  /** Zarftaki bütün ayrıntı kodları ve «yeniden deneyin» cümleleri (yineleneni de sayar). */
  const retNotlari = (z: Zarf) => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("ayrinti.") || n.endsWith("yeniden deneyin"));
  const kvkkli = () => manifestler((m) => void (m.kaynaklar["kvkk"] = structuredClone(gercekManifestler.kaynaklar.kvkk) as unknown as TestKaynagi));

  test("karar_ara: öbür kaynak boş dönse de sonuç yok denmez; not ne zaman yeniden denenebileceğini söyler", async () => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", ret("jeton_yok"));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "kira" }));
    expect([z.durum, z.sebep, z.agent_action_hint]).toEqual(["kaynak_erisilemedi", "hiz_siniri", "proceed_with_caveat"]);
    expect(retNotlari(z)).toEqual(beklenen("bedesten", "jeton_yok"));
  });

  test("karar_ara: aynı kaynağın iki parçası da reddedilirse not tektir", async () => {
    const d = duzen();
    d.bekci.yanit("aym", "ara", ret("kuyruk_dolu"));
    const z = gecerli(await federasyonAra(d.ctx, { metin: "ifade özgürlüğü", mahkeme_duzeyi: ["anayasa"] }));
    expect(z.kaynaklar_durumu).toHaveLength(2);
    expect(retNotlari(z)).toEqual(beklenen("aym", "kuyruk_dolu"));
  });

  test("karar_getir: zincirin hangi adımı reddedilirse reddedilsin aynı iki satır, birer kez", async () => {
    const adimlar: [string, Parameters<typeof kararGetir>[1], (d: Duzen) => void, string[]][] = [
      ["kimlikle metin", { kimlik: "bedesten:B1" }, (d) => void d.bekci.yanit("bedesten", "getir", ret("jeton_yok")), ["bedesten", "jeton_yok"]],
      ["tr_uri ile künye araması", { tr_uri: "tr://danistay/6-daire/2024-512/2025-880" }, (d) => void d.bekci.yanit("bedesten", "ara", ret("jeton_yok")), ["bedesten", "jeton_yok"]],
      [
        "Bedesten 404'ünden sonra Yargıtay araması",
        { kimlik: "bedesten:B1" },
        (d) => void d.bekci.yanit("bedesten", "getir", hata("http_404")).yanit("yargitay", "ara", ret("kuyruk_dolu")),
        ["yargitay", "kuyruk_dolu"],
      ],
      ["KVKK metni", { kimlik: "kvkk:2024-2196" }, (d) => void d.bekci.yanit("kvkk", "getir", ret("kuyruk_dolu")), ["kvkk", "kuyruk_dolu"]],
    ];
    for (const [ad, istek, kur, [kaynak, kod]] of adimlar) {
      const d = duzen({ manifestler: kvkkli() });
      await kunyeKaydet(d.ctx.env, [bedestenKunye("B1")]);
      kur(d);
      const { zarf } = await kararGetir(d.ctx, istek);
      gecerli(zarf);
      expect([zarf.durum, zarf.sebep, zarf.agent_action_hint], ad).toEqual(["kaynak_erisilemedi", "hiz_siniri", "proceed_with_caveat"]);
      expect(retNotlari(zarf), ad).toEqual(beklenen(kaynak!, kod!));
    }
  });

  test.each([undefined, "HTTP 429"])("açık devre ve kaynağın kendi 429'u bekçinin reddi değildir: cümle yazılmaz (%s)", async (ayrinti) => {
    const d = duzen();
    d.bekci.yanit("bedesten", "ara", hata("hiz_siniri", ayrinti)).yanit("bedesten", "getir", hata("hiz_siniri", ayrinti));
    expect(retNotlari(await federasyonAra(d.ctx, { metin: "kira" }))).toEqual(ayrinti === undefined ? [] : [`ayrinti.bedesten: ${ayrinti}`]);
    expect(retNotlari((await kararGetir(d.ctx, { kimlik: "bedesten:B1" })).zarf)).toEqual([]);
  });
});

// ===========================================================================================================================
// KVKK Kurul kararları (Görev 7): `kvkk:<yıl>-<no>` kimliği ve `tr://kurul/kvkk/<yıl>-<no>` adresi `kvkk.getir`'e çözülür
// ===========================================================================================================================

describe("KVKK Kurul kararları", () => {
  /** `aktif.json` + gerçek `kvkk` manifesti (üretilmiş paketten; `durum` isteğe göre). */
  const kvkkManifestli = (durum = "aktif"): FederasyonManifestleri =>
    manifestler((m) => void (m.kaynaklar["kvkk"] = { ...structuredClone(gercekManifestler.kaynaklar.kvkk), durum } as unknown as TestKaynagi));

  const kvkkKunye = (yil: number, sira: number, sayfaNo = 8870): Kunye => ({
    tip: "karar",
    kaynak: "kvkk",
    kimlik: `kvkk:${yil}-${sira}`,
    tur: "KVKK_KURUL_KARARI",
    mahkeme: "Kişisel Verileri Koruma Kurulu",
    daire: "Bir veri ihlal bildirimine istinaden yürütülen inceleme",
    esas_no: "",
    karar_no: `${yil}/${sira}`,
    karar_tarihi: "2024-12-26",
    resmi_link: `https://www.kvkk.gov.tr/Icerik/${sayfaNo}/${yil}-${sira}`,
    tr_uri: `tr://kurul/kvkk/${yil}-${sira}`,
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    ...AYRILMIS,
  });
  const kvkkBelge = async (yil = 2024, sira = 2196): Promise<Belge> => ({ ...(await belgeUret("Kurul karar özeti metni.")), kunye: kvkkKunye(yil, sira) });
  const kvkkCagrilari = (d: Duzen, islem = "getir") => d.bekci.kaynaga("kvkk", islem).map((i) => i.govde);

  test("kurul_uri_cozulur", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    d.bekci.yanit("kvkk", "getir", belgeYaniti(await kvkkBelge()));
    const r = await kararGetir(d.ctx, { tr_uri: "tr://kurul/kvkk/2024-2196" });
    gecerli(r.zarf);
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["sonuc_var", null]);
    expect(r.zarf.kaynak).toBe("kvkk");
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "tamam", sebep: null, toplam: null }]);
    // Sayfa numarası karar numarasından türetilemez: önbellekte künye yokken karar numarası gider (adaptör sitenin aramasıyla bulur).
    expect(kvkkCagrilari(d)).toEqual([{ karar_no: "2024/2196" }]);
    expect(r.belge?.ham_b64).toBeNull();
    expect(r.zarf.belgeler[0]?.kunye).toMatchObject({ kimlik: "kvkk:2024-2196", tr_uri: "tr://kurul/kvkk/2024-2196" });
    expect(r.zarf.belgeler[0]?.metin).toBe("Kurul karar özeti metni.");
    // Ham belge arşive yazılmaz (`ham_saklama: false`); künye önbelleğe girer (kimlikle ve adresle bulunur).
    await d.arkaPlanBitti();
    expect(d.r2.yazilanlar.size).toBe(0);
    expect((await kunyeBul(d.ctx.env, "kvkk:2024-2196"))?.kimlik).toBe("kvkk:2024-2196");
    expect((await kunyeBul(d.ctx.env, "tr://kurul/kvkk/2024-2196"))?.kimlik).toBe("kvkk:2024-2196");
  });

  // 27 Aralık 2026 canlı denemesi: 2019/10 ve 2019/271 karar özetleri bölümünde yok, sitenin araması onları anan kararları veriyor.
  test("bolumde_cikmayan_numara_yok_sayilmaz_ne_yapilacagi_soylenir", async () => {
    for (const [ayrinti, sayi] of [["bolumde_cikmadi/7", "7 karar"], ["bolumde_cikmadi/10+", "en az 10 karar"], ["bolumde_cikmadi/0", null], ["karar_bulunamadi", null]] as const) {
      const d = duzen({ manifestler: kvkkManifestli() });
      d.bekci.yanit("kvkk", "getir", hata(ayrinti === "karar_bulunamadi" ? "http_404" : "indeks_yok", ayrinti));
      const notlar = (await kararGetir(d.ctx, { kimlik: "kvkk:2020-17" })).zarf.sorgu_yorumu.notlar.join("\n");
      expect(notlar, ayrinti).toMatch(/2020\/17 karar özetleri bölümünde çıkmadı, başka bölümde olabilir/);
      expect(notlar, ayrinti).toContain("karar_id alanına yazın");
      if (sayi === null) expect(notlar, ayrinti).not.toContain('sorgu: "2020/17"');
      else expect(notlar, ayrinti).toMatch(new RegExp(`aramasında bu numarayla ${sayi} çıktı.*sorgu: "2020/17"`));
    }
  });

  test("bolum_disi_kararin_sayfasi_okunamazsa_resmi_adresi_ve_yol_yazilir", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    d.bekci.yanit("kvkk", "getir", hata("ayristirma_kaymasi", "kimlik_dogrulanamadi"));
    const { zarf } = await kararGetir(d.ctx, { tr_uri: "tr://kurul/kvkk/2019-10" });
    expect(zarf.durum).toBe("kaynak_erisilemedi");
    expect(zarf.sorgu_yorumu.notlar.join("\n")).toMatch(/resmî adres: https:\/\/www\.kvkk\.gov\.tr\/Icerik\/5362\/Veri-Ihlali-Bildirimi.*sorgu: "2019\/10"/);
  });

  test("duyuru_sayfasi_kararin_kendisi_gibi_sunulmaz", async () => {
    // Söz sayfaya bağlıdır: aynı karar başka sayfadan açılırsa o sayfa duyuru değildir.
    for (const [sira, yol, duyuru] of [[10, "5362/Veri-Ihlali-Bildirimi", true], [10, "9999/2019-10", false], [271, "5547/2019-271", false]] as const) {
      const d = duzen({ manifestler: kvkkManifestli() });
      const belge = await kvkkBelge(2019, sira);
      d.bekci.yanit("kvkk", "getir", belgeYaniti({ ...belge, kunye: { ...belge.kunye!, resmi_link: `https://www.kvkk.gov.tr/Icerik/${yol}` } as Belge["kunye"] }));
      const { zarf } = await kararGetir(d.ctx, { kimlik: `kvkk:2019-${sira}` });
      expect(kvkkCagrilari(d)).toEqual([{ karar_no: `2019/${sira}` }]);
      expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("karara ilişkin duyurusudur")), yol).toBe(duyuru);
    }
  });

  test("kvkk_kimligiyle_getirilir_tr_uriyle_ayni_sonuc", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    d.bekci.yanit("kvkk", "getir", belgeYaniti(await kvkkBelge()));
    const r = await kararGetir(d.ctx, { kimlik: "kvkk:2024-2196" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(kvkkCagrilari(d)).toEqual([{ karar_no: "2024/2196" }]);
  });

  test("kunye_onbellekteyse_sayfa_yoluyla_getirilir_arama_istegi_yok", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    await kunyeKaydet(d.ctx.env, [kvkkKunye(2024, 2196)]);
    d.bekci.yanit("kvkk", "getir", belgeYaniti(await kvkkBelge()));
    const r = await kararGetir(d.ctx, { tr_uri: "tr://kurul/kvkk/2024-2196" });
    expect(r.zarf.durum).toBe("sonuc_var");
    expect(kvkkCagrilari(d)).toEqual([{ yol: "/Icerik/8870/2024-2196" }]);
  });

  test("numarasi_okunamayan_sayfa_kimligi_yalniz_onbellekten_cozulur", async () => {
    const onbellekte = { ...kvkkKunye(2024, 1, 777), kimlik: "kvkk:s777", karar_no: null, tr_uri: null, resmi_link: "https://www.kvkk.gov.tr/Icerik/777/karar-ozeti" };
    const d = duzen({ manifestler: kvkkManifestli() });
    await kunyeKaydet(d.ctx.env, [onbellekte]);
    d.bekci.yanit("kvkk", "getir", belgeYaniti(await kvkkBelge()));
    expect((await kararGetir(d.ctx, { kimlik: "kvkk:s777" })).zarf.durum).toBe("sonuc_var");
    expect(kvkkCagrilari(d)).toEqual([{ yol: "/Icerik/777/karar-ozeti" }]);

    // Önbellekte yoksa adres UYDURULMAZ: http_404 + eslesme_belirsiz, kaynağa gidilmez.
    const e = duzen({ manifestler: kvkkManifestli() });
    const r = await kararGetir(e.ctx, { kimlik: "kvkk:s999" });
    gecerli(r.zarf);
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "http_404"]);
    expect(r.zarf.uyari).toContain("eslesme_belirsiz");
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "erisilemedi", sebep: "http_404", toplam: null }]);
    expect(e.bekci.cagrilar).toEqual([]);
  });

  test("KV hata verirse numarası bilinen karar kaynağa sorulur; numarası okunamayanda «önbellekte yok» denmez", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    patlayanKv(d);
    d.bekci.yanit("kvkk", "getir", belgeYaniti(await kvkkBelge()));
    expect((await kararGetir(d.ctx, { kimlik: "kvkk:2024-2196" })).zarf.durum).toBe("sonuc_var");
    expect(kvkkCagrilari(d)).toEqual([{ karar_no: "2024/2196" }]);
    const { zarf } = await kararGetir(d.ctx, { kimlik: "kvkk:s777" });
    expect([zarf.durum, zarf.sebep]).toEqual(["kaynak_erisilemedi", "baglanti_kesildi"]);
    expect(zarf.sorgu_yorumu.notlar.join(" ")).toContain("saklı künye okunamadı; yeniden deneyin");
    expect(JSON.stringify(zarf)).not.toContain("önbellekte yok");
    expect(kvkkCagrilari(d)).toHaveLength(1);
  });

  test("numarası okunamayan kayıtta saklı künye 1 saniyeyi aşsa da beklenir; okunamazsa sebep süredir", async () => {
    const kur = async (ms: number): Promise<Duzen> => {
      const d = duzen({ manifestler: kvkkManifestli() });
      await kunyeKaydet(d.ctx.env, [{ ...kvkkKunye(2024, 1, 777), kimlik: "kvkk:s777", karar_no: null, tr_uri: null, resmi_link: "https://www.kvkk.gov.tr/Icerik/777/karar-ozeti" }]);
      yavasKv(d, ms);
      d.bekci.yanit("kvkk", "getir", belgeYaniti(await kvkkBelge()));
      return d;
    };
    const d = await kur(1_500);
    expect((await saatle(d, kararGetir(d.ctx, { kimlik: "kvkk:s777" }))).zarf.durum).toBe("sonuc_var");
    expect(kvkkCagrilari(d)).toEqual([{ yol: "/Icerik/777/karar-ozeti" }]);

    const e = await kur(Infinity);
    const r = await saatle(e, kararGetir(e.ctx, { kimlik: "kvkk:s777" }));
    gecerli(r.zarf);
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
    expect(r.zarf.uyari).not.toContain("eslesme_belirsiz");
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "erisilemedi", sebep: "zaman_asimi", toplam: null }]);
    expect(JSON.stringify(r.zarf)).toContain("saklı künye okunamadı");
    expect(e.bekci.cagrilar).toEqual([]);
    expect(e.saat.bekleyen).toBe(0);
  });

  test("kvkk_manifesti_aktif_degilse_bekciye_gidilmez", async () => {
    for (const durum of ["olculecek", "izin_bekliyor", "kapali"]) {
      const d = duzen({ manifestler: kvkkManifestli(durum) });
      const r = await kararGetir(d.ctx, { tr_uri: "tr://kurul/kvkk/2024-2196" });
      gecerli(r.zarf);
      expect([r.zarf.durum, r.zarf.sebep], durum).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil"]);
      expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }]);
      expect(d.bekci.cagrilar).toEqual([]);
    }
  });

  test("kaynak_hatalari_zarfa_yansir_tr_uri_ve_kimlik_ayni", async () => {
    for (const sebep of ["tls", "zaman_asimi", "ayristirma", "http_404"] as const) {
      const d = duzen({ manifestler: kvkkManifestli() });
      d.bekci.yanit("kvkk", "getir", hata(sebep, "kopru"));
      const r = await kararGetir(d.ctx, { tr_uri: "tr://kurul/kvkk/2024-2196" });
      gecerli(r.zarf);
      expect([r.zarf.durum, r.zarf.sebep], sebep).toEqual(["kaynak_erisilemedi", sebep]);
      expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "kvkk", durum: "erisilemedi", sebep, toplam: null }]);
      expect(r.zarf.sorgu_yorumu.notlar).toContain("ayrinti.kvkk: kopru"); // kaynağın ayrıntısı notla taşınır (arama zarfıyla aynı biçim)
    }
  });

  test("bos_metinli_yanit_ayristirma_bos_metin", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    d.bekci.yanit("kvkk", "getir", belgeYaniti({ ...(await kvkkBelge()), metin: "   " }));
    const r = await kararGetir(d.ctx, { tr_uri: "tr://kurul/kvkk/2024-2196" });
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
  });

  test("gecersiz_kvkk_adresi_ve_kimligi_GirdiHatasi_kaynaga_gidilmez", async () => {
    for (const girdi of [{ tr_uri: "tr://kurul/kvkk/abc" }, { tr_uri: "tr://kurul/kvkk/2024" }, { kimlik: "kvkk:abc" }, { kimlik: "kvkk:2024" }, { kimlik: "kvkk:/Icerik/1/2024-5" }, { kimlik: "kvkk:" }]) {
      const d = duzen({ manifestler: kvkkManifestli() });
      await expect(kararGetir(d.ctx, girdi), JSON.stringify(girdi)).rejects.toBeInstanceOf(GirdiHatasi);
      expect(d.bekci.cagrilar).toEqual([]);
    }
  });

  test("diger_kurullar_kaynak_aktif_degil_kalir_kvkk_baglanmasi_onlari_acmaz", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    const r = await kararGetir(d.ctx, { tr_uri: "tr://kurul/rekabet-kurulu/24-12-10" });
    expect([r.zarf.durum, r.zarf.sebep]).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil"]);
    expect(r.zarf.kaynaklar_durumu).toEqual([{ kaynak: "kurul", durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }]);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("karar_ara_kvkk_yi_yonlendirmez_mahkeme_duzeyi_yok", async () => {
    const d = duzen({ manifestler: kvkkManifestli() });
    await federasyonAra(d.ctx, { metin: "açık rıza", mahkeme_duzeyi: ["yuksek_yargi", "istinaf", "ilk_derece"], alan: ["hukuk", "ceza", "idare"] });
    expect(d.bekci.kaynaga("kvkk")).toEqual([]);
  });
});

// --- Toplu çağrının bitiş anı (`FederasyonBaglami.sonAn`) ------------------------------------------------------------------------------

describe("sonAn", () => {
  /** Kurulan zamanlayıcının süresi ve bütçenin bitişine kalan. */
  const butce = (sonAn?: number): { bekleme: number; kalan: number } => {
    const d = duzen();
    let bekleme = NaN;
    const asil = d.saat.bekle.bind(d.saat);
    d.saat.bekle = (ms, iptal) => ((bekleme = ms), asil(ms, iptal));
    const b = yeniButce(sonAn === undefined ? d.ctx : { ...d.ctx, sonAn: d.saat.now + sonAn });
    b.birak();
    return { bekleme, kalan: b.bitis - d.saat.now };
  };

  test("sonAn_yoksa_butce_elli_saniye", () => {
    expect(butce()).toEqual({ bekleme: ARAC_BUTCESI_MS, kalan: ARAC_BUTCESI_MS });
    expect(ARAC_BUTCESI_MS).toBe(50_000);
  });

  test("ikisinin küçüğü geçerlidir; geçmiş bir an bütçeyi hemen bitirir", () => {
    expect(butce(45_000)).toEqual({ bekleme: 45_000, kalan: 45_000 });
    expect(butce(50_000)).toEqual({ bekleme: 50_000, kalan: 50_000 });
    expect(butce(90_000)).toEqual({ bekleme: 50_000, kalan: 50_000 });
    expect(butce(-5_000)).toEqual({ bekleme: 0, kalan: -5_000 });
  });

  test("sonAn geçmişse bekçiye ne cagir ne durum gider; sonuç zaman_asimi'dir, sonuc_yok değil", async () => {
    const d = duzen();
    const z = gecerli(await federasyonAra({ ...d.ctx, sonAn: d.saat.now }, { metin: "kira" }));
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "zaman_asimi"]);
    expect([d.bekci.cagrilar, d.bekci.durumCagrilari]).toEqual([[], []]);
    expect(d.saat.bekleyen).toBe(0);
  });

  test("ABAD sorusunda not resmi_veri aracını ve kaynağını gösterir; kaynak kapalıysa göstermez", async () => {
    const NOT = 'ABAD kararları burada yok: resmi_veri, kaynak: "cellar"';
    const notlar = async (metin: string, durum = "aktif"): Promise<string[]> => {
      const m = structuredClone(gercekManifestler) as unknown as TestManifestleri;
      Object.assign(m.kaynaklar.cellar!, { durum });
      return gecerli(await federasyonAra(duzen({ manifestler: m as unknown as FederasyonManifestleri }).ctx, { metin })).sorgu_yorumu.notlar;
    };
    for (const metin of ["ABAD unutulma hakkı", "ABAD'ın veri aktarımı kararı", "AVRUPA BİRLİĞİ ADALET DİVANI marka", "Avrupa Adalet Divanı", "CJEU Schrems", "C-311/18"]) expect(await notlar(metin), metin).toContain(NOT);
    for (const metin of ["Uluslararası Adalet Divanı", "Avrupa İnsan Hakları Mahkemesi", "İslamabad mahkemesi", "TBK-311/18", "2020/311", "kira"]) expect(await notlar(metin), metin).not.toContain(NOT);
    expect(await notlar("ABAD unutulma hakkı", "olculecek")).not.toContain(NOT);
  });

  test("istek_payi reddi arama ve metin zarfına kendi cümlesiyle girer, ortak sınırdan söz edilmez", async () => {
    const CUMLE = "bedesten: bu toplu çağrının istek payı doldu; iş kalanlar alanında, hemen yeniden gönderilebilir";
    const d = duzen({ manifestler: gercekManifestler as unknown as FederasyonManifestleri });
    d.bekci.yanit("bedesten", "ara", hata("hiz_siniri", "istek_payi")).yanit("bedesten", "getir", hata("hiz_siniri", "istek_payi"));
    for (const z of [await federasyonAra(d.ctx, { metin: '"kira tespiti"' }), (await kararGetir(d.ctx, { kimlik: "bedesten:B1" })).zarf]) {
      gecerli(z);
      expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "hiz_siniri"]);
      expect(z.sorgu_yorumu.notlar).toEqual(expect.arrayContaining(["ayrinti.bedesten: istek_payi", CUMLE]));
      expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/bütün kullanıcılar|45 sn/);
    }
  });
});

describe("metin'e yazılan karar atfı (tur 44)", () => {
  const notlar = async (girdi: Parameters<typeof federasyonAra>[1]) => (await kararAraZarfi(duzen().ctx, girdi)).sorgu_yorumu.notlar;

  test("atif_notu_ilk_nottur", async () => {
    const n = await notlar({ metin: "Yargıtay 9. HD 2024/512 E. 2025/880 K." });
    expect(n[0]).toContain('karar_ara(daire:"9. Hukuk Dairesi",esas_no:"2024/512")');
    expect(n[0]).toContain("kunye_dogrula(metin:");
  });

  test("olagan_sorguda_ve_numara_alaniyla_not_cikmaz", async () => {
    for (const girdi of [{ metin: "kira tespiti 2024" }, { metin: "9. HD 2024/512 E.", esas_no: "2024/512" }]) expect((await notlar(girdi)).filter((s) => s.includes("karar_ara("))).toEqual([]);
  });
});

