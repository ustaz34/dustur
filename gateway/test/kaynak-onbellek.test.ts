// Kaynak yanıtı önbelleği (Tur 5 Ö): aynı gün okunmuş mevzuat Bedesten'den yeniden istenmez; yokluk hiçbir zaman önbellekten söylenmez. Düz Node; kaynak, saat, KV ve R2 sahtedir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { mevzuatAraZarfi, mevzuatGetirZarfi } from "../src/araclar/mevzuat";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { parcalariCalistir, tekCagri, yeniButce, type FederasyonBaglami, type FederasyonManifestleri, type TekSonuc } from "../src/federasyon";
import "../src/kaynak/adaptorler/index";
import { gerekceGetir, maddeAgaci, maddeGetir, mevzuatAra, mevzuatMetni } from "../src/kaynak/adaptorler/bedesten-mevzuat";
import { htmlMetne } from "../src/kaynak/html";
import { karariSuz } from "../src/kaynak/karar-suzgeci";
import { adaptorBul } from "../src/kaynak/kayit";
import { tihekSuz } from "../src/kaynak/tihek-karari";
import type { ListeKurumu } from "../src/kurumlar";
import { YANIT_AZAMI_KARAKTER, YANIT_OMRU_SN, YANIT_SURUMU, yanitOnbellegi, type YanitOnbellegi } from "../src/kaynak-onbellek";
import { kunyeDogrula } from "../src/kunye-dogrula";
import { sha256Hex } from "../src/ozet";
import { istanbulZamani, type Belge, type CagriSonucu, type DogrulamaSonucu, type MevzuatKunye, type Sonuc } from "../src/tipler";
import { Zarf } from "../src/zarf";
import { govdesiResimPdf, pdfKur } from "./kaynak/pdf-kur";
import { bayt, fixtureYolu, html, istemciYap, jsonYanit } from "./kaynak/yardimci";
import aktifJson from "./manifestler/aktif.json";
import { docxYap } from "./yardimci/docx-yap";
import "./yardimci/reklam-metni";
import { spkMetni } from "./yardimci/spk-metni";

// --- sahte altyapı ---------------------------------------------------------------------------------------------------------

const SAAT0 = Date.UTC(2026, 11, 23, 2, 41, 7); // 23.12.2026 05:41 İstanbul
const ALINDI = "(önbellek: 23.12.2026 05:41 tarihinde alındı)";
const SAAT = 3_600_000;

class SahteSaat implements Saat {
  now = SAAT0;
  /** İstenen beklemeler (ms). */
  beklemeler: number[] = [];
  simdi(): number {
    return this.now;
  }
  private butceler: (() => void)[] = [];
  /** Araç bütçesi şu anda, süren isteğin ortasında dolar. */
  butceyiDoldur(): void {
    this.now += 50_000;
    for (const coz of this.butceler) coz();
  }
  /** Bir saniyelik beklemeler (KV okuma sınırı) kısa bir gerçek süre sonra dolar; araç bütçesi iptalle ya da `butceyiDoldur` ile çözülür, doluşu `now` ile de denenir. */
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    this.beklemeler.push(ms);
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      if (ms > 1_000) this.butceler.push(coz);
      const zamanlayici = ms > 1_000 ? undefined : setTimeout(() => ((this.now += ms), coz()), 20);
      iptal?.addEventListener("abort", () => (clearTimeout(zamanlayici), coz()), { once: true });
    });
  }
}

type Saklanan = { deger: string; metadata: unknown; ttl: number | undefined };

class SahteKV {
  depo = new Map<string, Saklanan>();
  okuma: "olagan" | "hata" | "askida" = "olagan";
  yazma: "olagan" | "hata" | "askida" = "olagan";
  okunan: string[] = [];
  /** Bir okumanın süresi (gerçek ms) ve aynı anda açık duran okumaların en çoğu. */
  okumaSuresi = 0;
  enCokAcik = 0;
  private acik = 0;
  async get(anahtar: string): Promise<string | null> {
    return this.depo.get(anahtar)?.deger ?? null;
  }
  async getWithMetadata(anahtar: string): Promise<{ value: string | null; metadata: unknown }> {
    this.okunan.push(anahtar);
    if (this.okuma === "askida") return new Promise(() => undefined);
    if (this.okuma === "hata") throw new Error("kv okuma hatası");
    this.enCokAcik = Math.max(this.enCokAcik, ++this.acik);
    if (this.okumaSuresi > 0) await new Promise((coz) => setTimeout(coz, this.okumaSuresi));
    this.acik--;
    const k = this.depo.get(anahtar);
    return { value: k?.deger ?? null, metadata: k?.metadata ?? null };
  }
  async put(anahtar: string, deger: string, secenek?: { metadata?: unknown; expirationTtl?: number }): Promise<void> {
    if (this.yazma === "askida") return new Promise(() => undefined);
    if (this.yazma === "hata") throw new Error("kv yazma hatası");
    this.depo.set(anahtar, { deger, metadata: secenek?.metadata ?? null, ttl: secenek?.expirationTtl });
  }
  /** Yanıt önbelleğinin kayıtları (`y…`); künye önbelleğininkiler (`k:`, `u:`) sayılmaz. */
  get yanitlar(): string[] {
    return [...this.depo.keys()].filter((k) => k.startsWith("y"));
  }
  get yanitOkumalari(): string[] {
    return this.okunan.filter((k) => k.startsWith("y"));
  }
}

/** `maddeler`: tam metindeki maddeler. `agac`: madde ağacındakiler; verilmezse metindekiler. */
type SahteKanun = { id: string; no: string; ad: string; maddeler: string[]; agac?: string[]; kunye?: Partial<MevzuatKunye> };
const sirali = (n: number): string[] => Array.from({ length: n }, (_, i) => String(i + 1));
const TBK: SahteKanun = { id: "1", no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: sirali(12) };

const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;
const kunyesi = (k: SahteKanun): MevzuatKunye => ({
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: `bedesten_mevzuat:${k.id}`,
  mevzuat_no: k.no,
  ad: k.ad,
  tur: "KANUN",
  tertip: "5",
  rg_tarihi: "2011-02-04",
  rg_sayisi: "27836",
  gerekce_id: `G${k.id}`,
  resmi_link: `https://mevzuat.invalid/${k.id}`,
  tr_uri: `tr://kanun/${k.no}`,
  ...AYRILMIS,
  ...k.kunye,
});
const dugumu = (k: SahteKanun, madde: string | null): Sonuc => ({ tip: "madde_dugumu", madde_id: `${k.id}-${madde ?? "bolum"}`, madde_no: madde, baslik: madde === null ? "Diğer Bilgiler" : `Madde ${madde}`, cocuklar: [], ...AYRILMIS });
const maddeMetni = (madde: string): string => `MADDE ${madde} – (1) ${madde} numaralı maddenin hükmü.`;
const metni = (k: SahteKanun): string => k.maddeler.map(maddeMetni).join("\n");
const buyukMetin = (karakter: number): string => maddeMetni("1").padEnd(karakter, "a");

const liste = (ogeler: Sonuc[], o: { toplam?: number; uyarilar?: string[] } = {}): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: o.toplam ?? ogeler.length, uyarilar: o.uyarilar ?? [] } });
/** Adaptör gibi: 2 MiB'tan büyük ham bayt taşınmaz. */
async function belge(metin: string, o: Partial<Belge> = {}): Promise<CagriSonucu> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  return { tamam: true, veri: { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: ham.length > 2 ** 21 ? null : Buffer.from(ham).toString("base64"), uyarilar: [], ...o } };
}
const YANITSIZ: CagriSonucu = { tamam: false, sebep: "http_500" };
/** 6098'in kaldırılmış hükümlerinin kaydı. Yanıtta yalnız o varsa kanun kaldırılmış görünür. */
const TBK_MULGA: SahteKanun = { ...TBK, id: "2", kunye: { tur: "MULGA", tr_uri: "tr://mulga/6098" } };
const engelli = (saniyeOnce: number) => (): BekciDurumu => ({ devre: "kapali", son_engel_zamani: istanbulZamani(SAAT0 - saniyeOnce * 1_000), son_kanarya: {} });
/** Kaynak az önce engelledi: dolu yanıt da eksik olabilir. */
const yakinEngel = engelli(30);
const KALKIK = "MADDE 5 – (Mülga: 1/2/2024-7500/3 md.)";
const BK: SahteKanun = { ...TBK, id: "3", no: "818", ad: "BORÇLAR KANUNU", kunye: { tur: "MULGA", tr_uri: "tr://mulga/818" } };

const GECICI = (n: number): string => `GEÇİCİ MADDE ${n} – (1) Geçici ${n} hükmü.`;
/** 6098'in metni, ardında verilen geçici maddeler. */
const gecicili = (...n: number[]) => (): Promise<CagriSonucu> => belge([metni(TBK), ...n.map(GECICI)].join("\n"));

type Govde = { mevzuat_no?: string; mevzuat_id?: string; madde_id?: string; gerekce_id?: string; turler?: string[] };
type Yanit = (govde: Govde) => CagriSonucu | Promise<CagriSonucu>;

/** Bedesten'in mevzuat işlemleri `kanunlar`dan yanıtlanır; `yanit` bir işlemin yanıtını değiştirir. Her istek sayılır ve sanal saati `istekSuresi` kadar ilerletir. */
class SahteKaynak {
  kanunlar: SahteKanun[] = [TBK];
  istekler: string[] = [];
  istekSuresi = 0;
  durum: () => BekciDurumu = () => ({ devre: "kapali", son_kanarya: {} });
  private ozel = new Map<string, Yanit>();
  constructor(private readonly saat: SahteSaat) {}

  yanit(islem: string, y: Yanit | CagriSonucu): this {
    this.ozel.set(islem, typeof y === "function" ? y : () => y);
    return this;
  }
  olagan(...islemler: string[]): this {
    for (const islem of islemler) this.ozel.delete(islem);
    return this;
  }
  private yanitla({ kaynak, islem, govde }: CagriIstegi): CagriSonucu | Promise<CagriSonucu> {
    const g = govde as Govde;
    const ozel = this.ozel.get(islem) ?? this.ozel.get(`${kaynak}/${islem}`);
    if (ozel !== undefined) return ozel(g);
    if (kaynak !== "bedesten") return liste([]);
    const kanun = this.kanunlar.find((k) => k.id === (g.mevzuat_id ?? g.madde_id?.split("-")[0] ?? g.gerekce_id?.slice(1)));
    switch (islem) {
      case "mevzuat_ara":
        return liste(this.kanunlar.map(kunyesi).filter((k) => (g.mevzuat_no === undefined || k.mevzuat_no === g.mevzuat_no) && (g.turler === undefined || g.turler.includes(k.tur))));
      case "madde_agaci":
        return liste((kanun!.agac ?? kanun!.maddeler).map((m) => dugumu(kanun!, m)));
      case "madde_getir":
        return belge(maddeMetni(g.madde_id!.split("-")[1]!));
      case "mevzuat_metni":
        return belge(metni(kanun!));
      case "gerekce_getir":
        return belge(`${kanun!.ad} genel gerekçesi`);
      default:
        return liste([]);
    }
  }
  ucu = () => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      const g = istek.govde as Govde;
      this.istekler.push(`${istek.kaynak === "bedesten" ? "" : `${istek.kaynak}/`}${istek.islem} ${g.mevzuat_no ?? g.mevzuat_id ?? g.madde_id ?? g.gerekce_id ?? ""}`.trim());
      this.saat.now += this.istekSuresi;
      return this.yanitla(istek);
    },
    durum: async (): Promise<BekciDurumu> => this.durum(),
  });
}

class SahteR2 {
  dokunuslar: string[] = [];
  async head(anahtar: string): Promise<null> {
    this.dokunuslar.push(`head ${anahtar}`);
    return null;
  }
  async put(anahtar: string): Promise<object> {
    this.dokunuslar.push(`put ${anahtar}`);
    return {};
  }
}

function duzen(kanunlar: SahteKanun[] = [TBK]) {
  const saat = new SahteSaat();
  const kaynak = new SahteKaynak(saat);
  kaynak.kanunlar = kanunlar;
  const kv = new SahteKV();
  const r2 = new SahteR2();
  const kuyruk: unknown[] = [];
  let arkaPlan: Promise<unknown>[] = [];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: kv as unknown as KVNamespace, HAM: r2 as unknown as R2Bucket, ARSIV_KUYRUK: { send: async (ileti: unknown) => void kuyruk.push(ileti) } as unknown as Queue<unknown> as never },
    manifestler: structuredClone(aktifJson) as unknown as FederasyonManifestleri,
    bekci: kaynak.ucu,
    saat,
    arkaPlan: (soz) => void arkaPlan.push(soz),
    arsiv: null,
  };
  return {
    ctx,
    saat,
    kaynak,
    kv,
    r2,
    kuyruk,
    /** Arka plandaki yazmaları bekler. */
    async bitir(): Promise<void> {
      await Promise.all(arkaPlan);
      arkaPlan = [];
    },
    /** Bundan sonra gelen istekler sayılsın. */
    sifirla(): void {
      kaynak.istekler = [];
      r2.dokunuslar = [];
      kuyruk.length = 0;
      kv.okunan = [];
    },
  };
}
type Duzen = ReturnType<typeof duzen>;
/** 6098'in 5. maddesinin yerinde yalnız kaldırma notu durur; 818'in yalnız kaldırılmış hükümleri vardır. */
function kalkmislar(): Duzen {
  const d = duzen([TBK, BK]);
  d.kaynak.yanit("mevzuat_metni", ({ mevzuat_id }) => belge(mevzuat_id === BK.id ? metni(BK) : metni(TBK).replace(maddeMetni("5"), KALKIK)));
  return d;
}
/** Kaynak 30 sn önce engelledi: devre açıktır, bekçi hiçbir isteği kaynağa bırakmaz. */
function devreAc(d: Duzen): void {
  const an = d.saat.now;
  d.kaynak.durum = () => ({ devre: "acik", acan_sebep: "hiz_siniri", acik_kadar: istanbulZamani(an + 90_000), son_engel_zamani: istanbulZamani(an - 30_000), son_kanarya: {} });
  for (const islem of ["mevzuat_ara", "mevzuat_metni", "madde_agaci"]) d.kaynak.yanit(islem, { tamam: false, sebep: "hiz_siniri" });
}
/** 12 saatin sonu: kanunun kaydının ve metninin süresi az önce doldu, onlardan birkaç saniye sonra alınmış madde ağacı hâlâ önbellekte. `sor` üçünü de aldırır. */
async function yalnizAgacKalsin(d: Duzen, sor: () => Promise<unknown>): Promise<void> {
  d.kaynak.istekSuresi = 5_000;
  await sor();
  await d.bitir();
  expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1"]);
  d.kaynak.istekSuresi = 0;
  d.saat.now = SAAT0 + 12 * SAAT + 12_000;
  d.sifirla();
}
const kanaryaBoz = (d: Duzen): void =>
  void (d.kaynak.durum = () => ({ devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(SAAT0), durum: "bozuk", toplam: null } } }));

let gunluk: MockInstance<typeof console.log>;
let hataGunlugu: MockInstance<typeof console.error>;
beforeEach(() => {
  gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
  hataGunlugu = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});
const gunlukSatirlari = (): Record<string, unknown>[] => gunluk.mock.calls.map(([satir]) => JSON.parse(String(satir)) as Record<string, unknown>);

/** Önbelleği açık tek çağrı. */
async function cagir(d: Duzen, islem: string, govde: Record<string, unknown>, onbellek: YanitOnbellegi | undefined = yanitOnbellegi(), kaynak = "bedesten"): Promise<TekSonuc> {
  const ctx = { ...d.ctx, yanitOnbellegi: onbellek };
  const butce = yeniButce(ctx);
  try {
    return await tekCagri(ctx, butce, kaynak, islem, govde);
  } finally {
    butce.birak();
  }
}
const METIN = ["mevzuat_metni", { mevzuat_id: "1" }] as const;
const NUMARA = ["mevzuat_ara", { mevzuat_no: "6098", sayfa: 1, boyut: 20 }] as const;

async function getir(d: Duzen, girdi: Record<string, unknown>): Promise<Zarf> {
  const z = await mevzuatGetirZarfi(d.ctx, { depth: "full", ...girdi });
  expect(Zarf.safeParse(z).success).toBe(true);
  return z;
}
const adimlar = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("adim: "));
const metinler = (z: Zarf): string[] => z.belgeler.map((b) => b.metin ?? "");

// --- tek çağrı katmanı ------------------------------------------------------------------------------------------------------

describe("tekCagri: hangi istekler önbellekten yanıtlanır", () => {
  test.each([
    ["mevzuat_metni", { mevzuat_id: "1" }],
    ["madde_agaci", { mevzuat_id: "1" }],
    ["madde_getir", { madde_id: "1-2" }],
    ["gerekce_getir", { gerekce_id: "G1" }],
    ["mevzuat_ara", { mevzuat_no: "6098", sayfa: 1, boyut: 20 }],
    ["mevzuat_ara", { mevzuat_no: "6098", turler: ["KANUN"], sayfa: 1, boyut: 20 }],
  ])("%s %j: ikinci kez kaynağa gitmez, yanıt aynıdır ve alınma anını taşır", async (islem, govde) => {
    const d = duzen();
    const ilk = await cagir(d, islem, govde);
    await d.bitir();
    d.saat.now += 3 * SAAT;
    const ikinci = await cagir(d, islem, govde);
    expect(d.kaynak.istekler).toHaveLength(1);
    expect(ilk).toMatchObject({ tamam: true });
    expect(ilk).not.toHaveProperty("alinma");
    const veri = (ilk as Extract<TekSonuc, { tamam: true }>).veri;
    expect(ikinci).toEqual({ ...ilk, veri: "ham_b64" in veri ? { ...veri, ham_b64: null } : veri, alinma: Math.floor(SAAT0 / 1000) * 1000 });
  });

  test.each([
    ["bedesten", "mevzuat_ara", { ad: "TÜRK BORÇLAR KANUNU", sayfa: 1, boyut: 20 }],
    ["bedesten", "mevzuat_ara", { mevzuat_no: "6098", ad: "TÜRK BORÇLAR KANUNU", sayfa: 1, boyut: 20 }],
    ["bedesten", "mevzuat_ara", { mevzuat_no: "6098", phrase: "kira", sayfa: 1, boyut: 20 }],
    ["bedesten", "mevzuat_ara", { turler: ["KANUN"], sayfa: 1, boyut: 20 }],
    ["bedesten", "ara", { esas_yil: 2024, esas_sira: 1 }],
    ["bedesten", "getir", { document_id: "1" }],
    ["yargitay", "getir", { uuid: "u" }],
    ["mevzuat_gov", "metin", { tur: 1, no: "6098", tertip: "5" }],
    ["mevzuat_gov", "mevzuat_metni", { mevzuat_id: "1" }],
    ["resmi_gazete", "kalem_getir", { url: "https://rg.invalid/1" }],
  ])("%s/%s %j önbelleğe girmez", async (kaynak, islem, govde) => {
    const d = duzen();
    // Yanıt sağlıklıdır (metinde madde başlığı da var): saklanmamasının tek nedeni istektir.
    if (islem !== "mevzuat_ara" && islem !== "ara") d.kaynak.yanit(islem, await belge(maddeMetni("1")));
    else d.kaynak.yanit(islem, liste([kunyesi(TBK)]));
    for (let i = 0; i < 2; i++) {
      expect(await cagir(d, islem, govde, undefined, kaynak)).toMatchObject({ tamam: true });
      await d.bitir();
    }
    expect(d.kaynak.istekler).toHaveLength(2);
    expect(d.kv.yanitlar).toEqual([]);
  });

  test("önbelleği açmayan bağlamda ne okunur ne yazılır: alınma anını söyleyemeyen araç eski yanıt vermez", async () => {
    const d = duzen();
    const butce = yeniButce(d.ctx);
    for (let i = 0; i < 2; i++) {
      await tekCagri(d.ctx, butce, "bedesten", ...METIN);
      await d.bitir();
    }
    butce.birak();
    expect(d.kaynak.istekler).toHaveLength(2);
    expect(d.kv.yanitlar).toEqual([]);
    expect(d.kv.yanitOkumalari).toEqual([]);
  });

  test("`mevzuat_ara` aracının numarayla araması canlıdır", async () => {
    const d = duzen();
    for (let i = 0; i < 2; i++) {
      expect((await mevzuatAraZarfi(d.ctx, { mevzuat_no: "6098", boyut: 20 })).durum).toBe("sonuc_var");
      await d.bitir();
    }
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_ara 6098"]);
  });

  test("kapatılan kaynağın saklı yanıtı da verilmez", async () => {
    const d = duzen();
    await cagir(d, ...METIN);
    await d.bitir();
    (d.ctx.manifestler.kaynaklar["bedesten"] as { durum: string }).durum = "kapali";
    expect(await cagir(d, ...METIN)).toEqual({ tamam: false, sebep: "kaynak_aktif_degil", ayrinti: "durum_kapali" });
  });
});

describe("saklanan kayıt", () => {
  test("anahtar yalnız sürüm ve özettir; ham bayt yazılmaz, ham özeti kalır; ömür 12 saattir", async () => {
    const d = duzen();
    await cagir(d, ...METIN);
    await cagir(d, ...NUMARA);
    await d.bitir();
    expect(d.kv.yanitlar).toHaveLength(2);
    for (const anahtar of d.kv.yanitlar) {
      expect(anahtar).toMatch(new RegExp(`^y${YANIT_SURUMU}:[0-9a-f]{64}$`));
      expect(d.kv.depo.get(anahtar)).toMatchObject({ ttl: 12 * 3600, metadata: { y: Math.floor(SAAT0 / 1000) } });
    }
    const saklanan = JSON.parse(d.kv.depo.get(d.kv.yanitlar[0]!)!.deger) as Belge;
    expect(saklanan.metin).toBe(metni(TBK));
    expect(saklanan.ham_b64).toBeNull();
    expect(saklanan.ham_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test("isabet günlükte görünür; sorgu ve anahtar yazılmaz", async () => {
    const d = duzen();
    for (let i = 0; i < 2; i++) {
      await cagir(d, ...NUMARA);
      await d.bitir();
    }
    const parcalar = gunlukSatirlari().filter((s) => s["olay"] === "parca");
    expect(parcalar.map((s) => s["onbellek"])).toEqual([undefined, true]);
    expect(parcalar[1]).toMatchObject({ kova: "bedesten", kaynak: "bedesten", islem: "mevzuat_ara", sure_ms: 0 });
    const yazilan = JSON.stringify([...gunluk.mock.calls, ...hataGunlugu.mock.calls]);
    expect(yazilan).not.toContain("6098");
    expect(yazilan).not.toMatch(/[0-9a-f]{64}/);
  });
});

describe("yazılmayan yanıtlar", () => {
  const dugum = (m: string | null) => dugumu(TBK, m);
  const bozukKanarya = (): BekciDurumu => ({ devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(SAAT0), durum: "bozuk", toplam: 0 } } }) as unknown as BekciDurumu;
  const satirlar: [string, string, Record<string, unknown>, (d: Duzen) => void | Promise<void>][] = [
    ["hata", ...METIN, (d) => void d.kaynak.yanit("mevzuat_metni", YANITSIZ)],
    ["boş metin", ...METIN, async (d) => void d.kaynak.yanit("mevzuat_metni", await belge("  "))],
    ["boş sonuç", ...NUMARA, (d) => void d.kaynak.yanit("mevzuat_ara", liste([]))],
    ["boş ağaç", "madde_agaci", { mevzuat_id: "1" }, (d) => void d.kaynak.yanit("madde_agaci", liste([]))],
    ["numaralı düğümü olmayan ağaç", "madde_agaci", { mevzuat_id: "1" }, (d) => void d.kaynak.yanit("madde_agaci", liste([dugum(null)]))],
    ["kesik liste", ...NUMARA, (d) => void d.kaynak.yanit("mevzuat_ara", liste([kunyesi(TBK)], { toplam: 2 }))],
    ["toplamı tutmayan liste", ...NUMARA, (d) => void d.kaynak.yanit("mevzuat_ara", liste([kunyesi(TBK)], { toplam: 0 }))],
    ["tavanda kesilen ağaç", "madde_agaci", { mevzuat_id: "1" }, (d) => void d.kaynak.yanit("madde_agaci", liste([dugum("1")], { uyarilar: ["sonuc_tavani_kesildi"] }))],
    ["biçimi kaymış liste", ...NUMARA, (d) => void d.kaynak.yanit("mevzuat_ara", liste([kunyesi(TBK)], { uyarilar: ["ayristirma_kaymasi_olasi"] }))],
    ["biçimi kaymış belge", ...METIN, async (d) => void d.kaynak.yanit("mevzuat_metni", await belge(metni(TBK), { uyarilar: ["ayristirma_kaymasi_olasi"] }))],
    ["anlamı bilinmeyen uyarı taşıyan belge", ...METIN, async (d) => void d.kaynak.yanit("mevzuat_metni", await belge(metni(TBK), { uyarilar: ["yeni_uyari"] }))],
    ["kaynağın kanaryası bozukken gelen", ...METIN, (d) => void (d.kaynak.durum = bozukKanarya)],
    [
      "kanaryanın durumu okunamazken gelen",
      ...METIN,
      (d) =>
        void (d.kaynak.durum = () => {
          throw new Error("rpc");
        }),
    ],
    ["kaynağın yakın engelinde gelen", ...NUMARA, (d) => void (d.kaynak.durum = yakinEngel)],
    ["çok büyük", ...METIN, async (d) => void d.kaynak.yanit("mevzuat_metni", await belge(buyukMetin(YANIT_AZAMI_KARAKTER)))],
  ];
  test.each(satirlar)("%s yanıt yazılmaz, sonraki istek canlıdır", async (_ad, islem, govde, hazirla) => {
    const d = duzen();
    await hazirla(d);
    await cagir(d, islem, govde);
    await d.bitir();
    expect(d.kv.yanitlar).toEqual([]);
    await cagir(d, islem, govde);
    expect(d.kaynak.istekler).toHaveLength(2);
  });

  test("madde başlığı olmayan kanun metni saklanmaz: bozuk gelen metin 12 saat sunulmaz; gerekçe ve madde metninde başlık aranmaz", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", await belge("Sayfa şu anda görüntülenemiyor. Madde 5 için daha sonra yeniden deneyin."));
    await getir(d, { mevzuat_no: "6098" });
    await d.bitir();
    d.kaynak.olagan("mevzuat_metni");
    d.sifirla();
    expect(metinler(await getir(d, { mevzuat_no: "6098" }))).toEqual([metni(TBK)]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_metni 1"]);

    for (const [islem, govde] of [["gerekce_getir", { gerekce_id: "G1" }], ["madde_getir", { madde_id: "1-3" }]] as const) {
      d.kaynak.yanit(islem, await belge("Başlıksız metin."));
      await cagir(d, islem, govde);
      await d.bitir();
      expect(await cagir(d, islem, govde)).toMatchObject({ tamam: true, alinma: SAAT0 });
    }
  });

  test("yanıtın içeriğini anlatan uyarı saklamayı önlemez, yanıtla birlikte durur", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_ara", liste([kunyesi(TBK)], { uyarilar: ["tertip_bilinmiyor", "tr_uri_uretilemedi"] }));
    await cagir(d, ...NUMARA);
    await d.bitir();
    expect(await cagir(d, ...NUMARA)).toMatchObject({ tamam: true, veri: { uyarilar: ["tertip_bilinmiyor", "tr_uri_uretilemedi"] }, alinma: expect.any(Number) as number });
  });

  test("geçmişte kalan engel saklamayı önlemez", async () => {
    const d = duzen();
    d.kaynak.durum = engelli(121);
    await cagir(d, ...NUMARA);
    await d.bitir();
    expect(d.kv.yanitlar).toHaveLength(1);
  });

  test("sınırın altındaki büyük metin saklanır", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", await belge(buyukMetin(YANIT_AZAMI_KARAKTER - 1_000)));
    await cagir(d, ...METIN);
    await d.bitir();
    expect(d.kv.yanitlar).toHaveLength(1);
  });
});

describe("okunan kayıt", () => {
  /** Metni saklar ve kaydı `degis` ile bozar; sonra yeniden sorar. */
  async function bozupSor(degis: (k: Saklanan) => Saklanan, istek: readonly [string, Record<string, unknown>] = METIN) {
    const d = duzen();
    await cagir(d, ...istek);
    await d.bitir();
    const [anahtar] = d.kv.yanitlar;
    d.kv.depo.set(anahtar!, degis(d.kv.depo.get(anahtar!)!));
    d.sifirla();
    const sonuc = await cagir(d, ...istek);
    return { sonuc, canliIstek: d.kaynak.istekler.length };
  }
  const yasli = (ms: number) => (k: Saklanan) => ({ ...k, metadata: { y: Math.floor((SAAT0 - ms) / 1000) } });

  test("değişmeyen kayıt okunur", async () => {
    expect(await bozupSor((k) => k)).toMatchObject({ sonuc: { tamam: true, alinma: expect.any(Number) as number }, canliIstek: 0 });
  });
  test("12 saat dolmadan okunur", async () => {
    expect((await bozupSor(yasli(YANIT_OMRU_SN * 1000 - 60_000))).canliIstek).toBe(0);
  });
  test.each<[string, (k: Saklanan) => Saklanan]>([
    ["12 saatten eski", yasli(YANIT_OMRU_SN * 1000 + 1_000)],
    ["gelecekte yazılmış", yasli(-2_000)],
    ["yazım zamanı olmayan", (k) => ({ ...k, metadata: null })],
    ["yazım zamanı sayı olmayan", (k) => ({ ...k, metadata: { y: String((k.metadata as { y: number }).y) } })],
    ["JSON olmayan", (k) => ({ ...k, deger: k.deger.slice(1) })],
    ["şemaya uymayan", (k) => ({ ...k, deger: JSON.stringify({ metin: maddeMetni("1") }) })],
    ["metni boş", (k) => ({ ...k, deger: JSON.stringify({ ...(JSON.parse(k.deger) as object), metin: " " }) })],
  ])("%s kayıt ıskadır", async (_ad, degis) => {
    const { sonuc, canliIstek } = await bozupSor(degis);
    expect(canliIstek).toBe(1);
    expect(sonuc).toMatchObject({ tamam: true });
    expect(sonuc).not.toHaveProperty("alinma");
  });
  test("boş sonuç önbellekten gelmez", async () => {
    const { sonuc, canliIstek } = await bozupSor((k) => ({ ...k, deger: JSON.stringify({ ogeler: [], toplam: 0, uyarilar: [] }) }), NUMARA);
    expect(canliIstek).toBe(1);
    expect(sonuc).toMatchObject({ veri: { toplam: 1 } });
  });
});

describe("Reklam Kurulu, Rekabet Kurumu ve SPK yanıtları", () => {
  const ADRES = "https://kurum.invalid/data/belge.pdf";
  const satir = (kimlik: string): Sonuc => ({ tip: "kurum_belgesi", kaynak: "x", kimlik, kurum: "Örnek Kurul", tur: "BULTEN", sayi: null, tarih: null, baslik: "Örnek", metin_durumu: "acilabilir", resmi_link: ADRES, tr_uri: null, ...AYRILMIS });
  /** `ara` listenin bir sayfasını (92 kayıttan 2'si), `getir` bir bülteni verir. */
  async function kurumDuzeni(o: { liste?: CagriSonucu; belge?: Partial<Belge> } = {}): Promise<Duzen> {
    const d = duzen();
    const kaynaklar = d.ctx.manifestler.kaynaklar as Record<string, FederasyonManifestleri["kaynaklar"][string]>;
    for (const kurum of ["reklam", "spk", "rekabet"]) {
      kaynaklar[kurum] = { ...kaynaklar["bedesten"]!, kova: kurum };
      d.kaynak.yanit(`${kurum}/ara`, o.liste ?? liste([satir("a"), satir("b")], { toplam: 92, uyarilar: ["sonuc_tavani_kesildi"] }));
      d.kaynak.yanit(`${kurum}/getir`, await belge("## Örnek\nMetin.", o.belge));
    }
    return d;
  }
  /** İki kez sorar; ikincisi canlı mı? */
  async function ikinciCanliMi(d: Duzen, kaynak: string, islem: string, govde: Record<string, unknown>, sonra = 60_000): Promise<boolean> {
    await cagir(d, islem, govde, undefined, kaynak);
    await d.bitir();
    d.sifirla();
    d.saat.now += sonra;
    const { tamam } = await cagir(d, islem, govde, undefined, kaynak);
    expect(tamam).toBe(true);
    return d.kaynak.istekler.length === 1;
  }
  const BELGE = ["reklam", "getir", { adres: ADRES, sayi: "374" }] as const;

  test.each<[string, string, Record<string, unknown>]>([
    [...BELGE],
    ["spk", "getir", { adres: ADRES, sayi: "2026/92" }],
    ["rekabet", "getir", { adres: ADRES }],
    ["reklam", "ara", {}],
    ["spk", "ara", { yil: 2026 }],
    ["spk", "ara", { yil: 2026, sayfa: 2 }],
    ["rekabet", "ara", { sayfa: 2 }],
  ])("%s/%s %j saklanır: kesik sayfa da listenin o sayfasıdır", async (kaynak, islem, govde) => {
    expect(await ikinciCanliMi(await kurumDuzeni(), kaynak, islem, govde)).toBe(false);
  });

  test("metin sonradan kapatılırsa (`metin: yok`) saklanan metin okunmaz, kaynağa da gidilmez; liste sürer", async () => {
    const d = await kurumDuzeni();
    await cagir(d, "getir", BELGE[2], undefined, "reklam");
    await d.bitir();
    d.sifirla();
    Object.assign(d.ctx.manifestler.kaynaklar["reklam"]!, { metin: "yok" });
    for (const onbellek of [yanitOnbellegi(), undefined]) {
      const ctx = { ...d.ctx, yanitOnbellegi: onbellek };
      const butce = yeniButce(ctx);
      expect(await tekCagri(ctx, butce, "reklam", "getir", BELGE[2])).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
      butce.birak();
    }
    expect([d.kaynak.istekler, d.kv.okunan]).toEqual([[], []]);
    expect((await cagir(d, "ara", {}, undefined, "reklam")).tamam).toBe(true);
  });

  test.each<[string, Record<string, unknown>]>([
    ["ara", { sayi: "26-32/939-397" }],
    ["ara", { metin: "örnek", sayfa: 1 }],
    ["ara", { baslik: "örnek" }],
    ["ara", { sayfa: 1, yeni_alan: "örnek" }],
    ["mevzuat_metni", { adres: ADRES }],
  ])("rekabet_aramasi_saklanmaz: %s %j", async (islem, govde) => {
    const d = await kurumDuzeni();
    await cagir(d, islem, govde, undefined, "rekabet");
    await d.bitir();
    expect(d.kv.yanitlar).toEqual([]);
  });

  test("aynı numarayla iki satır taşıyan liste saklanır: iki satır da ordadır, liste eksik değildir", async () => {
    const ikili = liste([satir("a"), { ...satir("a"), resmi_link: `${ADRES}?2` } as Sonuc], { uyarilar: ["eslesme_belirsiz", "sonuc_tavani_kesildi"] });
    expect(await ikinciCanliMi(await kurumDuzeni({ liste: ikili }), "reklam", "ara", {})).toBe(false);
  });

  test("uyarili_yanit_saklanmaz", async () => {
    // Bedesten'de saklamayı önlemeyen içerik uyarıları burada önler; listenin eksik olmadığını söyleyen ikisi ile belgenin resim sayfası ayrıktır.
    for (const uyari of ["ayristirma_kaymasi_olasi", "tr_uri_uretilemedi", "yeni_uyari"]) {
      expect(await ikinciCanliMi(await kurumDuzeni({ liste: liste([satir("a")], { uyarilar: ["sonuc_tavani_kesildi", "eslesme_belirsiz", uyari] }) }), "reklam", "ara", {}), uyari).toBe(true);
    }
    for (const uyari of ["sonuc_tavani_kesildi", "eslesme_belirsiz", "tr_uri_uretilemedi", "yeni_uyari"]) expect(await ikinciCanliMi(await kurumDuzeni({ belge: { uyarilar: [uyari] } }), ...BELGE), uyari).toBe(true);
    expect(await ikinciCanliMi(await kurumDuzeni({ belge: { uyarilar: ["govde_resim_olabilir", "yeni_uyari"] } }), ...BELGE)).toBe(true);
    expect(await ikinciCanliMi(await kurumDuzeni({ liste: liste([]) }), "reklam", "ara", {})).toBe(true);
  });

  test("resim_sayfali_belge_uyarisiyla_saklanir", async () => {
    const d = await kurumDuzeni({ belge: { uyarilar: ["govde_resim_olabilir"] } });
    expect(await ikinciCanliMi(d, ...BELGE)).toBe(false);
    expect(await cagir(d, "getir", BELGE[2], undefined, "reklam")).toMatchObject({ tamam: true, veri: { uyarilar: ["govde_resim_olabilir"] }, alinma: expect.any(Number) as number });
    expect(await ikinciCanliMi(await kurumDuzeni({ liste: liste([satir("a")], { uyarilar: ["govde_resim_olabilir"] }) }), "reklam", "ara", {})).toBe(true); // uyarı belgenindir, listenin değil
  });

  test("numarası doğrulanamayan belge de uyarısıyla saklanır; listede aynı uyarı saklamayı önler", async () => {
    const uyarilar = ["govde_resim_olabilir", "kimlik_dogrulanamadi"];
    const d = await kurumDuzeni({ belge: { uyarilar } });
    expect(await ikinciCanliMi(d, ...BELGE)).toBe(false);
    expect(await cagir(d, "getir", BELGE[2], undefined, "reklam")).toMatchObject({ tamam: true, veri: { uyarilar }, alinma: expect.any(Number) as number });
    expect(await ikinciCanliMi(await kurumDuzeni({ belge: { uyarilar: ["kimlik_dogrulanamadi", "yeni_uyari"] } }), ...BELGE)).toBe(true);
    expect(await ikinciCanliMi(await kurumDuzeni({ liste: liste([satir("a")], { uyarilar: ["kimlik_dogrulanamadi"] }) }), "reklam", "ara", {})).toBe(true);
  });

  test("metin 12 saat durur; ham belge kayda girmez", async () => {
    expect(await ikinciCanliMi(await kurumDuzeni(), ...BELGE, YANIT_OMRU_SN * 1000 - 7_000)).toBe(false); // alınma anı tam saniyeye iner
    expect(await ikinciCanliMi(await kurumDuzeni(), ...BELGE, (YANIT_OMRU_SN + 1) * 1000)).toBe(true);
    const d = await kurumDuzeni();
    await cagir(d, "getir", BELGE[2], undefined, "reklam");
    await d.bitir();
    const [kayit] = d.kv.yanitlar.map((k) => d.kv.depo.get(k)!);
    expect(kayit!.ttl).toBe(YANIT_OMRU_SN);
    expect(JSON.parse(kayit!.deger)).toMatchObject({ metin: "## Örnek\nMetin.", ham_b64: null });
  });

  test("kanaryası bozuk kurumun listesi saklanmaz", async () => {
    const d = await kurumDuzeni();
    d.kaynak.durum = () => ({ devre: "kapali", son_kanarya: { reklam: { kaynak: "reklam", zaman: istanbulZamani(SAAT0), durum: "bozuk", toplam: null } } });
    expect(await ikinciCanliMi(d, "reklam", "ara", {})).toBe(true);
  });
});

describe("resmî veri kaynağının yanıtları (`veri` bloğu, Tur 18)", () => {
  const VERI = { tur: "istatistik", tanim: "örnek", kimlik: "^ornek_veri:[a-z0-9]+$", ornek: "ornek_veri:a1", sorgu: "istege_bagli", atif: null };
  const oge = (kimlik: string): Sonuc => ({ tip: "resmi_veri", kaynak: "ornek_veri", kimlik: `ornek_veri:${kimlik}`, kurum: "Örnek Kurum", veri_turu: "istatistik", tarih: null, baslik: `Örnek ${kimlik}`, metin_durumu: "acilabilir", resmi_link: `https://ornek.invalid/${kimlik}.pdf`, bilgi: {} });
  async function veriDuzeni(o: { ara?: CagriSonucu; getir?: CagriSonucu; belge?: Partial<Belge> } = {}): Promise<Duzen> {
    const d = duzen();
    const kaynaklar = d.ctx.manifestler.kaynaklar as Record<string, unknown>;
    kaynaklar["ornek_veri"] = { ...d.ctx.manifestler.kaynaklar["bedesten"]!, kova: "ornek", veri: VERI, genel_adaptor: { tur: "liste_belge", adres: "https://ornek.invalid/" } };
    d.kaynak.yanit("ornek_veri/ara", o.ara ?? liste([oge("a1"), oge("a2")]));
    d.kaynak.yanit("ornek_veri/getir", o.getir ?? (await belge("Örnek metin.", o.belge)));
    return d;
  }
  const ikinciCanliMi = async (d: Duzen, islem: string, govde: Record<string, unknown>, sonra = 60_000): Promise<boolean> => {
    expect((await cagir(d, islem, govde, undefined, "ornek_veri")).tamam).toBe(true);
    await d.bitir();
    d.sifirla();
    d.saat.now += sonra;
    expect((await cagir(d, islem, govde, undefined, "ornek_veri")).tamam).toBe(true);
    return d.kaynak.istekler.length === 1;
  };
  const GETIR = { kimlik: "ornek_veri:a1", adres: "https://ornek.invalid/a1.pdf" };

  test.each<[string, Record<string, unknown>]>([["ara", {}], ["ara", { sayfa: 2 }], ["ara", { kimlik: "ornek_veri:a1" }], ["getir", GETIR], ["getir", { kimlik: "ornek_veri:a1" }]])("%s %j saklanır, 12 saat durur", async (islem, govde) => {
    expect(await ikinciCanliMi(await veriDuzeni(), islem, govde, YANIT_OMRU_SN * 1000 - 7_000)).toBe(false);
    expect(await ikinciCanliMi(await veriDuzeni(), islem, govde, (YANIT_OMRU_SN + 1) * 1000)).toBe(true);
  });

  test("metin araması saklanmaz", async () => {
    for (const govde of [{ metin: "örnek" }, { metin: "örnek", sayfa: 2 }]) expect(await ikinciCanliMi(await veriDuzeni(), "ara", govde)).toBe(true);
  });

  test("eksik ya da boş liste saklanmaz; kesik sayfa ve resimli belge uyarısıyla saklanır", async () => {
    for (const ara of [liste([]), liste([oge("a1")], { uyarilar: ["ayristirma_kaymasi_olasi"] })]) expect(await ikinciCanliMi(await veriDuzeni({ ara }), "ara", {})).toBe(true);
    expect(await ikinciCanliMi(await veriDuzeni({ ara: liste([oge("a1")], { uyarilar: ["sonuc_tavani_kesildi"] }) }), "ara", {})).toBe(false);
    expect(await ikinciCanliMi(await veriDuzeni({ belge: { uyarilar: ["govde_resim_olabilir"] } }), "getir", GETIR)).toBe(false);
    expect(await ikinciCanliMi(await veriDuzeni({ belge: { uyarilar: ["yeni_uyari"] } }), "getir", GETIR)).toBe(true);
  });

  test("ayar ya da veri bloğu değişince eski yanıt okunmaz", async () => {
    for (const ek of [{ veri: { ...VERI, tur: "acik_veri" } }, { genel_adaptor: { tur: "liste_belge", adres: "https://ornek.invalid/yeni" } }]) {
      const d = await veriDuzeni();
      await cagir(d, "ara", {}, undefined, "ornek_veri");
      await d.bitir();
      d.sifirla();
      const kaynaklar = d.ctx.manifestler.kaynaklar as Record<string, object>;
      kaynaklar["ornek_veri"] = { ...kaynaklar["ornek_veri"], ...ek };
      await cagir(d, "ara", {}, undefined, "ornek_veri");
      expect(d.kaynak.istekler, JSON.stringify(ek)).toHaveLength(1);
    }
  });

  test("getir tek künye de verebilir (metni olmayan öge): tek ögeli liste olarak döner ve saklanır", async () => {
    const tek = liste([oge("a1")]);
    const d = await veriDuzeni({ getir: tek });
    expect(await cagir(d, "getir", { kimlik: "ornek_veri:a1" }, undefined, "ornek_veri")).toMatchObject({ tamam: true, islem: "ara", veri: { ogeler: [{ kimlik: "ornek_veri:a1" }] } });
    expect(await ikinciCanliMi(await veriDuzeni({ getir: tek }), "getir", { kimlik: "ornek_veri:a1" })).toBe(false);
  });

  test.each<[string, CagriSonucu]>([
    ["iki öge", liste([oge("a1"), oge("a2")])],
    ["ögesiz", liste([])],
    ["başka türden öge", liste([kunyesi(TBK)])],
  ])("getir %s verirse belge sayılmaz", async (_ad, getir) => {
    expect(await cagir(await veriDuzeni({ getir }), "getir", { kimlik: "ornek_veri:a1" }, undefined, "ornek_veri")).toEqual({ tamam: false, sebep: "ayristirma", ayrinti: "isci_sonuc_semasi" });
  });

  test("okunamayan satır sayısı parçada durur; eksik liste saklanmaz", async () => {
    const eksik: CagriSonucu = { tamam: true, veri: { ogeler: [oge("a1")], toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"], okunamayan_satir: 3, okunamayan_adlar: ["x-1.pdf"] } };
    const d = await veriDuzeni({ ara: eksik });
    const plan = [{ kaynak: "ornek_veri", islem: "ara", parametreler: {} }];
    const { parcalar } = await parcalariCalistir({ ...d.ctx, yanitOnbellegi: yanitOnbellegi() }, plan);
    expect(parcalar).toEqual([{ kaynak: "ornek_veri", tamam: true, ogeler: [oge("a1")], toplam: 1, uyarilar: ["ayristirma_kaymasi_olasi"], okunamayan_satir: 3, okunamayan_adlar: ["x-1.pdf"] }]);
    await d.bitir();
    expect(d.kv.yanitlar).toEqual([]);
    const tam = await veriDuzeni();
    expect((await parcalariCalistir(tam.ctx, plan)).parcalar[0]).not.toHaveProperty("okunamayan_satir");
    expect((await parcalariCalistir(tam.ctx, plan)).parcalar[0]).not.toHaveProperty("okunamayan_adlar");
  });
});

describe("KV sorunu canlı yolu bozmaz", () => {
  test.each(["hata", "askida"] as const)("okuma: %s → canlıya gidilir, bu istekte KV'ye bir daha sorulmaz", async (okuma) => {
    const d = duzen();
    d.kv.okuma = okuma;
    const onbellek = yanitOnbellegi();
    expect(await cagir(d, ...METIN, onbellek)).toMatchObject({ tamam: true });
    expect(await cagir(d, ...NUMARA, onbellek)).toMatchObject({ tamam: true });
    expect(d.kaynak.istekler).toHaveLength(2);
    expect(d.kv.yanitOkumalari).toHaveLength(1);
    expect(hataGunlugu.mock.calls).toEqual([[JSON.stringify({ olay: "onbellek_hatasi" })]]);
    if (okuma === "askida") expect(d.saat.beklemeler.filter((ms) => ms < 50_000)).toEqual([1_000]);
  });
  test("yazma hatası yanıtı etkilemez, günlüğe yalnız sabit satır düşer", async () => {
    const d = duzen();
    d.kv.yazma = "hata";
    expect(await cagir(d, ...METIN)).toMatchObject({ tamam: true });
    await d.bitir();
    expect(hataGunlugu.mock.calls).toEqual([[JSON.stringify({ olay: "onbellek_hatasi" })]]);
  });
  test("yanıt yazmayı beklemez", async () => {
    const d = duzen();
    d.kv.yazma = "askida";
    expect(await cagir(d, ...METIN)).toMatchObject({ tamam: true });
  });
  test("araç süresi dolmuşsa önbelleğe de bakılmaz", async () => {
    const d = duzen();
    await cagir(d, ...METIN);
    await d.bitir();
    const ctx = { ...d.ctx, yanitOnbellegi: yanitOnbellegi() };
    const butce = yeniButce(ctx);
    d.saat.now += 50_000;
    expect(await tekCagri(ctx, butce, "bedesten", ...METIN)).toMatchObject({ tamam: false, sebep: "zaman_asimi" });
    butce.birak();
  });
});

describe("parcalariCalistir", () => {
  test("isabette kaynağa istek gitmez; alınma anı döner, kanarya ve engel kuralları sürer", async () => {
    const d = duzen();
    const plan = [{ kaynak: "bedesten", islem: NUMARA[0], parametreler: NUMARA[1] }];
    const ctx = { ...d.ctx, yanitOnbellegi: yanitOnbellegi() };
    expect(await parcalariCalistir(ctx, plan)).not.toHaveProperty("onbellekten");
    await d.bitir();
    d.sifirla();
    d.kaynak.durum = () => ({ devre: "kapali", son_engel_zamani: istanbulZamani(SAAT0), son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(SAAT0), durum: "bozuk", toplam: 0 } } }) as unknown as BekciDurumu;
    const s = await parcalariCalistir(ctx, plan);
    expect(d.kaynak.istekler).toEqual([]);
    expect(s).toMatchObject({ onbellekten: { bedesten: Math.floor(SAAT0 / 1000) * 1000 }, engeller: { bedesten: istanbulZamani(SAAT0) } });
    expect([...s.bozukKanaryalar]).toEqual(["bedesten"]);
  });
});

// Saklanan yanıt ayrıştırıcının ÇIKTISIDIR: ayrıştırıcı değişince eski kayıt okunmamalıdır.
test("YANIT_SURUMU beş işlemin çıktısına kilitlidir: özet değiştiyse sürümü artırın ve iki değeri birlikte güncelleyin", async () => {
  const oku = (...yol: string[]): unknown => JSON.parse(readFileSync(join(...yol), "utf-8"));
  const fixture = (ad: string) => istemciYap("bedesten", jsonYanit(oku(fixtureYolu("bedesten", ad)))).istemci;
  const KAYNAK_TESTLERI = join(dirname(fileURLToPath(import.meta.url)), "kaynak");
  const olculenAgac = (oku(KAYNAK_TESTLERI, "olculen", "bedesten-madde-agaci.json") as { yanit: unknown }).yanit;
  const altinHtml = oku(KAYNAK_TESTLERI, "altin", "html.json") as { girdi: string }[];
  const ciktilar = [
    await mevzuatAra(fixture("sentetik_mevzuat_arama.json"), { mevzuat_no: "6698" }),
    await maddeAgaci(fixture("sentetik_mevzuat_agaci.json"), { mevzuat_id: "1" }),
    await maddeAgaci(istemciYap("bedesten", jsonYanit(olculenAgac)).istemci, { mevzuat_id: "1" }),
    await maddeGetir(fixture("sentetik_mevzuat_madde.json"), { madde_id: "1" }),
    await mevzuatMetni(fixture("sentetik_mevzuat_metin.json"), { mevzuat_id: "1" }),
    await gerekceGetir(fixture("sentetik_mevzuat_gerekce.json"), { gerekce_id: "1" }),
    await mevzuatMetni(istemciYap("bedesten", jsonYanit({ data: { content: Buffer.from(govdesiResimPdf()).toString("base64"), mimeType: "application/pdf" }, metadata: { FMTY: "SUCCESS", FMTE: "" } })).istemci, { mevzuat_id: "1" }),
    altinHtml.map((v) => htmlMetne(v.girdi)),
  ];
  expect({ surum: YANIT_SURUMU, ozet: await sha256Hex(JSON.stringify(ciktilar)) }).toEqual({ surum: 8, ozet: "4d8e51aac264edd7846712bc3b7401ce0df3d6b49ff3e8194738eec56af452c5" });
});

// Reklam metninin özeti ayrıdır: gerekçe süzgeci (`reklam-bulteni.ts`) öbürlerinden bağımsız değişir. Kaynağı manifestte hiç `aktif` olmamış kurumun saklanmış yanıtı da yoktur: o hâlde yalnız özet güncellenir, sürüm artmaz.
test("YANIT_SURUMU üç kurumun çıktısına da kilitlidir: özet değiştiyse ve kurum yayındaysa sürümü artırın", async () => {
  const D = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "kurullar");
  const cagirTek = async (kurum: ListeKurumu, islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown>) =>
    (await adaptorBul(kurum)!.islemler[islem]!(istemciYap(kurum, yanit).istemci, govde)) as { ogeler: Sonuc[]; toplam: number; uyarilar: string[]; metin: string };
  const liste = async (kurum: ListeKurumu) => {
    const { ogeler, toplam, uyarilar } = await cagirTek(kurum, "ara", html(readFileSync(join(D, `${kurum}-liste.html`), "utf-8").replaceAll("\r\n", "\n")), {});
    expect(ogeler.length, kurum).toBeGreaterThan(0);
    return { ogeler, toplam, uyarilar };
  };
  spkMetni("tam");
  const [reklam, rekabet, spk] = [await liste("reklam"), await liste("rekabet"), await liste("spk")];
  const spkBulteni = ["2026/92 22/12/2026", "C. SUÇ DUYURUSU, İDARİ PARA CEZASI İLE DİĞER YAPTIRIM VE TEDBİRLER", "1. Örnekad UYDURMASOY hakkında 6362 sayılı Kanun’un 101 inci maddesi uyarınca işlem yasağı uygulanmasına karar verilmiştir.", "2. Deneme Yatırım Menkul Değerler AŞ’nin talebinin olumlu karşılanmasına karar verilmiştir.", "3. Başvurunun (D’Uydurmasoy) olumlu karşılanmasına, 4/B’li (D’tan) talebin reddine karar verilmiştir."];
  const spkMetin = (await cagirTek("spk", "getir", bayt(docxYap(spkBulteni)), { adres: (spk.ogeler[0] as { resmi_link: string }).resmi_link, sayi: "2026/92" })).metin;
  const karar = ["REKABET KURULU KARARI", "Karar Sayısı : 26-32/939-397", "Karar Tarihi : 03.10.2026", "Başvuran: T.C. 10000000146, ornek@ornek.test", "26-32/939-397", "2/2", "J. SONUÇ"];
  const kararMetni = (await cagirTek("rekabet", "getir", bayt(docxYap(karar)), { adres: (rekabet.ogeler[0] as { resmi_link: string }).resmi_link, sayi: "26-32/939-397" })).metin;
  const kararlar = ["Örnek Gıda A.Ş.", "Örnekad UYDURMASOY"].flatMap((taraf, i) => [
    `${i + 1})`,
    `Dosya No: 2026/${1001 + i}`,
    `Şikayet Edilen: ${taraf}`,
    "Şikayet Edilen Reklam: Örnek tanıtımlar",
    "Tespitler: Ürün, Denemead Uydurmacık isimli kişi ile @uydurmahesap hesabında tanıtılmıştır.",
    "Değerlendirme/Karar: Reklamların (D’Uydurmasoy) 4/B’li (D’tan) durdurulmasına karar verilmiştir.",
  ]);
  const bulten = ["Reklam Kurulu Başkanlığı", "BASIN BÜLTENİ", "Toplantı Tarihi : 12.08.2025", "Toplantı Sayısı : 336", ...kararlar];
  const adres = reklam.ogeler.flatMap((o) => (o.tip === "kurum_belgesi" && o.sayi === "336" ? [o.resmi_link] : []))[0];
  const bultenMetni = (await cagirTek("reklam", "getir", bayt(docxYap(bulten)), { adres, sayi: "336" })).metin;
  // Resim uyarılı bülten de saklanır (`saklanabilirMi`): yalnız dosya numaralarını taşıyan biçimi de kilitlidir.
  const satirYaz = (satirlar: readonly string[]) => ({ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) });
  const resimliPdf = pdfKur([satirYaz(["Toplantı Sayısı : 336", ...kararlar]), { resimler: [["Govde", 40, 60, 515, 700]] }], { Govde: { en: 1937, boy: 2600 } });
  const resimli = await cagirTek("reklam", "getir", bayt(resimliPdf), { adres, sayi: "336" });
  expect(resimli.uyarilar).toEqual(["govde_resim_olabilir"]);
  expect(`${bultenMetni} ${spkMetin}`).not.toMatch(/uydurmasoy|d’tan/iu);
  for (const m of [bultenMetni, spkMetin]) expect(m).toContain("4/B’li ([…])");
  // TBB ile TİHEK aynı sürümden geçer: ayraç içindeki kesmeli soyadı sürüm 7'de açık kalıyordu; ekli bent numarası görünür kalır.
  for (const suz of [karariSuz, tihekSuz]) expect(suz("başvuran (D’Uydurmasoy) ve (D’tan) hakkında 4/B’li")).toBe("başvuran ([…]) ve ([…]) hakkında 4/B’li");
  expect({ surum: YANIT_SURUMU, kurumlar: await sha256Hex(JSON.stringify([reklam, rekabet, spk, kararMetni])), reklam_metni: await sha256Hex(bultenMetni), reklam_resimli: await sha256Hex(resimli.metin), spk_metni: await sha256Hex(spkMetin) }).toEqual({ surum: 8, kurumlar: "4974e03182f7e4ab9a3e248cc40cf4741dc58f66002ce179b4c3c985db8d4368", reklam_metni: "07eb47d78165f2e4a4cb211e46dd9a8d79329aef7ed5df6d103a934ceb60f103", reklam_resimli: "a0590423782b80f80a73720327d778dbe2b22f976f7faa01afdcd5b951e77ae1", spk_metni: "142ec9d378a77805783770324b2ef4b94b2465231527681c87e3a455c8506e6b" });
});

// --- mevzuat_getir ------------------------------------------------------------------------------------------------------------

describe("mevzuat_getir", () => {
  const TBK3 = { mevzuat_no: "6098", madde: "3" };
  /** Kanunun bir maddesi canlıdan okunmuş; sayaçlar sıfır, aradan üç saat geçmiş. */
  async function okunmus(girdi: Record<string, unknown> = TBK3, d: Duzen = duzen()): Promise<Duzen> {
    await getir(d, girdi);
    await d.bitir();
    d.sifirla();
    d.saat.now += 3 * SAAT;
    return d;
  }
  const CANLI_ADIMLAR = ["adim: bedesten.mevzuat_ara tamam", "adim: bedesten.mevzuat_metni tamam"];

  test("aynı kanunun ikinci maddesi kaynağa hiç gitmez; adımlar alınma anını taşır, durum ve ipucu canlıdakiyle aynıdır", async () => {
    const d = duzen();
    const ilk = await getir(d, TBK3);
    await d.bitir();
    d.sifirla();
    d.saat.now += 3 * SAAT;
    const z = await getir(d, { mevzuat_no: "6098", madde: "7" });
    expect(d.kaynak.istekler).toEqual([]);
    expect(metinler(z)).toEqual([maddeMetni("7")]);
    expect(adimlar(ilk)).toEqual(CANLI_ADIMLAR);
    expect(adimlar(z)).toEqual(CANLI_ADIMLAR.map((a) => `${a} ${ALINDI}`));
    expect(ilk.agent_action_hint).toBe("auto_proceed");
    expect(z).toMatchObject({ durum: "sonuc_var", uyari: ilk.uyari, kaynaklar_durumu: ilk.kaynaklar_durumu, agent_action_hint: "auto_proceed", olcum_zamani: istanbulZamani(SAAT0 + 3 * SAAT) });
  });

  test("kanunun bütün metni ve gerekçesi de önbellekten gelir", async () => {
    const istek = { mevzuat_no: "6098", gerekce: true };
    const d = await okunmus(istek);
    const z = await getir(d, istek);
    expect(d.kaynak.istekler).toEqual([]);
    expect(metinler(z)).toEqual([metni(TBK), "TÜRK BORÇLAR KANUNU genel gerekçesi"]);
    expect(adimlar(z).at(-1)).toBe(`adim: bedesten.gerekce_getir tamam ${ALINDI}`);
  });

  test("önbellekten gelen belge ham arşive ve arşiv kuyruğuna yeniden gönderilmez", async () => {
    const d = duzen();
    await getir(d, TBK3);
    await d.bitir();
    expect([d.r2.dokunuslar.length, d.kuyruk.length]).toEqual([2, 1]);
    d.sifirla();
    expect((await getir(d, { ...TBK3, gerekce: true })).belgeler).toHaveLength(2);
    await d.bitir();
    expect(d.kaynak.istekler).toEqual(["gerekce_getir G1"]);
    expect(d.r2.dokunuslar).toHaveLength(2); // yalnız canlıdan gelen gerekçe
    expect(d.kuyruk).toEqual([]);
  });

  test("atılan geçiş belgeyi arşive göndermez: liste önbellekteyken canlıdan gelen metin kuyruğa bir kez girer", async () => {
    const d = await okunmus();
    for (const [anahtar, { deger }] of d.kv.depo) if (anahtar.startsWith("y") && "metin" in (JSON.parse(deger) as object)) d.kv.depo.delete(anahtar);
    expect((await getir(d, { mevzuat_no: "6098", madde: "99" })).durum).toBe("sonuc_yok");
    await d.bitir();
    expect(d.kaynak.istekler.filter((i) => i === "mevzuat_metni 1")).toHaveLength(1);
    expect(d.kuyruk).toHaveLength(1);
    expect(d.r2.dokunuslar.filter((x) => x.startsWith("put "))).toHaveLength(1);
  });

  test("istek girdi hatasıyla bitse de kaynaktan okunan metin arşive gider", async () => {
    const eski = await getir(duzen([{ ...TBK, maddeler: sirali(400) }]), { mevzuat_no: "6098", max_tokens: 1_000 });
    const d = duzen();
    await expect(mevzuatGetirZarfi(d.ctx, { mevzuat_no: "6098", depth: "full", devam_imleci: eski.belgeler[0]!.devam_imleci })).rejects.toThrow(/devam_imleci/);
    await d.bitir();
    expect(d.kuyruk).toHaveLength(1);
  });

  test("H1×Ö: önbellekteki metinde duran önekli madde kaynağa gitmeden verilir", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", gecicili(1));
    await okunmus(TBK3, d);
    const z = await getir(d, { mevzuat_no: "6098", madde: "geçici 1" });
    expect([z.durum, metinler(z), z.uyari]).toEqual(["sonuc_var", [GECICI(1)], []]);
    expect(d.kaynak.istekler).toEqual([]);
  });

  test("H1×Ö: önbellekteki metinde olmayan önekli madde canlı metinde aranır; canlıda da yoksa «yok» denmez, ağaç sorulmaz", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", gecicili(1));
    await okunmus(TBK3, d);
    d.kaynak.yanit("mevzuat_metni", gecicili(1, 2));
    const eklenmis = await getir(d, { mevzuat_no: "6098", madde: "geçici 2" });
    expect([eklenmis.durum, metinler(eklenmis), eklenmis.uyari]).toEqual(["sonuc_var", [GECICI(2)], []]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
    await d.bitir();
    d.sifirla();
    const olmayan = await getir(d, { mevzuat_no: "6098", madde: "geçici 3" });
    expect([olmayan.durum, olmayan.uyari]).toEqual(["kaynak_erisilemedi", ["eslesme_belirsiz"]]);
    expect(olmayan.sorgu_yorumu.notlar.filter((n) => n.includes("son geçici madde 2"))).toHaveLength(1);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("H1×Ö: kaynak düşükken önbellekteki metinde olmayan önekli maddeye «yok» denmez, duran verilir", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", gecicili(1));
    await okunmus(TBK3, d);
    for (const islem of ["mevzuat_ara", "mevzuat_metni"]) d.kaynak.yanit(islem, YANITSIZ);
    expect((await getir(d, { mevzuat_no: "6098", madde: "geçici 2" })).durum).toBe("kaynak_erisilemedi");
    expect(metinler(await getir(d, { mevzuat_no: "6098", madde: "geçici 1" }))).toEqual([GECICI(1)]);
  });

  test("önbellekteki metinde bulunmayan madde canlı metinde aranır: arada eklenmiş olabilir", async () => {
    const d = await okunmus();
    d.kaynak.kanunlar = [{ ...TBK, maddeler: [...TBK.maddeler, "13"] }];
    const z = await getir(d, { mevzuat_no: "6098", madde: "13" });
    expect(metinler(z)).toEqual([maddeMetni("13")]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]); // madde ağacına gerek kalmadı
    expect(adimlar(z)).toEqual(CANLI_ADIMLAR);
    await d.bitir();
    d.sifirla();
    expect(metinler(await getir(d, { mevzuat_no: "6098", madde: "13" }))).toEqual([maddeMetni("13")]);
    expect(d.kaynak.istekler).toEqual([]); // canlı kopya eskisinin yerine geçti
  });

  test("«yok» yalnız canlı kanıtla söylenir: liste, metin ve ağaç bir kez canlıdan alınır, ağaç da önbellekteyken", async () => {
    const d = await okunmus();
    for (let i = 0; i < 2; i++) {
      const z = await getir(d, { mevzuat_no: "6098", madde: "99" });
      expect(z.durum).toBe("sonuc_yok");
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1"]);
      expect(JSON.stringify(z.sorgu_yorumu.notlar)).not.toContain("önbellek");
      await d.bitir();
      d.sifirla();
    }
  });

  test("liste ve metin canlıdan gelse de «yok» önbellekteki ağaca dayanmaz: ağaç da canlıdan sorulur", async () => {
    const d = duzen();
    await yalnizAgacKalsin(d, () => getir(d, { mevzuat_no: "6098", madde: "99" }));
    d.kaynak.kanunlar = [{ ...TBK, agac: [...TBK.maddeler, "13"] }]; // 13. madde bugün eklendi; metindeki başlığı kaynakta bozuk
    expect(metinler(await getir(d, { mevzuat_no: "6098", madde: "13" }))).toEqual([maddeMetni("13")]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1", "madde_getir 1-13"]);
  });

  test("kaynak düşükken önbellekteki metne dayanıp «yok» denmez; metinde duran madde yine verilir", async () => {
    const d = await okunmus();
    for (const islem of ["mevzuat_ara", "mevzuat_metni", "madde_agaci"]) d.kaynak.yanit(islem, YANITSIZ);
    expect(await getir(d, { mevzuat_no: "6098", madde: "99" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_500" });
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098"]);
    expect(metinler(await getir(d, { mevzuat_no: "6098", madde: "5" }))).toEqual([maddeMetni("5")]);
  });

  test("numaranın önbellekteki kayıtlarında Kanun yoksa canlıya sorulur", async () => {
    const yonetmelik: SahteKanun = { ...TBK, id: "9", ad: "BİR YÖNETMELİK", kunye: { tur: "YONETMELIK", tr_uri: "tr://yonetmelik/6098" } };
    const d = await okunmus(TBK3, duzen([yonetmelik]));
    expect(d.kv.yanitlar).toHaveLength(1);
    d.kaynak.kanunlar = [yonetmelik, TBK];
    expect(metinler(await getir(d, TBK3))).toEqual([maddeMetni("3")]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("yakın engelde gelen eksik liste sonradan mülga metin verdirmez", async () => {
    const d = duzen([TBK_MULGA]);
    d.kaynak.durum = yakinEngel;
    await okunmus(TBK3, d);
    d.kaynak.durum = () => ({ devre: "kapali", son_kanarya: {} });
    d.kaynak.kanunlar = [TBK_MULGA, TBK];
    const z = await getir(d, TBK3);
    expect(z.belgeler).toMatchObject([{ kunye: { kimlik: "bedesten_mevzuat:1" } }]);
    expect(z.uyari).not.toContain("mulga_mevzuat");
  });

  test("yürürlükte kaydın olmadığı önbellekten söylenmez: numarayla istenen kanunun mülga metni canlı listeye dayanır", async () => {
    const d = await okunmus(TBK3, duzen([TBK_MULGA]));
    d.kaynak.kanunlar = [TBK_MULGA, TBK];
    const z = await getir(d, TBK3);
    expect(z.belgeler).toMatchObject([{ kunye: { kimlik: "bedesten_mevzuat:1" } }]);
    expect(z.uyari).not.toContain("mulga_mevzuat");
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  describe("kaldırılmış hüküm, engel açıkken ve kanarya bozukken", () => {
    const M5 = { mevzuat_no: "6098", madde: "5" };
    const BK5 = { mevzuat_no: "818", madde: "5" };
    const okunmusKalkmis = async (girdi: Record<string, unknown>): Promise<Duzen> => okunmus(girdi, kalkmislar());
    test("engel açıkken maddenin yerindeki «(Mülga: …)» notu olduğu gibi verilir: yanıt engelsizdekiyle aynıdır", async () => {
      const d = await okunmusKalkmis(M5);
      const engelsiz = await getir(d, M5);
      devreAc(d);
      const z = await getir(d, M5);
      expect(metinler(z)).toEqual([KALKIK]);
      expect(z).toEqual(engelsiz);
      expect(d.kaynak.istekler).toEqual([]);
    });
    test("kanarya bozukken madde uyarıyla verilir", async () => {
      const d = await okunmusKalkmis(M5);
      kanaryaBoz(d);
      const z = await getir(d, M5);
      expect([metinler(z), z.uyari, z.agent_action_hint]).toEqual([[KALKIK], ["ayristirma_kaymasi_olasi"], "proceed_with_caveat"]);
    });
    test.each([
      ["engel açıkken", devreAc, "hiz_siniri", []],
      ["kanarya bozukken", kanaryaBoz, "indeks_yok", ["ayristirma_kaymasi_olasi", "eslesme_belirsiz"]],
    ] as const)("%s numarayla istenen kanunun yerine mülga metni verilmez", async (_ad, boz, sebep, uyari) => {
      const d = await okunmusKalkmis(BK5);
      boz(d);
      const z = await getir(d, BK5);
      expect([z.durum, z.sebep, z.belgeler, z.agent_action_hint]).toEqual(["kaynak_erisilemedi", sebep, [], "proceed_with_caveat"]);
      expect(z.uyari.toSorted()).toEqual(uyari);
    });
    test.each([["engel açıkken", devreAc], ["kanarya bozukken", kanaryaBoz]] as const)("%s mülga adresiyle istenen metin damgasıyla gelir", async (_ad, boz) => {
      const d = await okunmusKalkmis({ tr_uri: "tr://mulga/818/m5" });
      boz(d);
      const z = await getir(d, { tr_uri: "tr://mulga/818/m5" });
      expect([metinler(z), z.agent_action_hint]).toEqual([[maddeMetni("5")], "proceed_with_caveat"]);
      expect(z.uyari).toContain("mulga_mevzuat");
    });
  });

  describe("numarayı iki kanun taşıyor", () => {
    const eski: SahteKanun = { ...TBK, id: "2", ad: "ESKİ BORÇLAR KANUNU", maddeler: sirali(60), kunye: { tr_uri: null } };
    const M50 = { mevzuat_no: "6098", madde: "50" };
    test("ilkinin önbellekteki metninde olmayan madde için öbürüne geçilmez: arada ilkine eklenmişse o verilir", async () => {
      const d = await okunmus(M50, duzen([TBK, eski]));
      d.kaynak.kanunlar = [{ ...TBK, maddeler: [...TBK.maddeler, "50"] }, eski];
      const z = await getir(d, M50);
      expect(z.belgeler).toMatchObject([{ kunye: { kimlik: "bedesten_mevzuat:1" } }]);
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
    });
    test("madde yalnız öbüründeyse yanıt ve notlar canlıdakiyle aynıdır", async () => {
      const d = duzen([TBK, eski]);
      const canli = await getir(d, M50);
      expect(canli.belgeler).toMatchObject([{ kunye: { kimlik: "bedesten_mevzuat:2" } }]);
      await d.bitir();
      d.saat.now += 3 * SAAT;
      const z = await getir(d, M50);
      expect({ ...z, olcum_zamani: null }).toEqual({ ...canli, olcum_zamani: null });
    });
  });

  test("canlı geçişte yalnız önbellekten gelen parça istenir: bu istekte canlıdan gelmiş metin ve ağaç yinelenmez", async () => {
    const d = await okunmus();
    for (const [anahtar, { deger }] of d.kv.depo) if (anahtar.startsWith("y") && "metin" in (JSON.parse(deger) as object)) d.kv.depo.delete(anahtar);
    expect((await getir(d, { mevzuat_no: "6098", madde: "99" })).durum).toBe("sonuc_yok");
    expect(d.kaynak.istekler.toSorted()).toEqual(["madde_agaci 1", "mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("önbellekteki künyede gerekçe kaydı yoksa canlı künyeye bakılır", async () => {
    const d = await okunmus(TBK3, duzen([{ ...TBK, kunye: { gerekce_id: null } }]));
    d.kaynak.kanunlar = [TBK];
    const z = await getir(d, { ...TBK3, gerekce: true });
    expect(metinler(z)).toEqual([maddeMetni("3"), "TÜRK BORÇLAR KANUNU genel gerekçesi"]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "gerekce_getir G1"]);
  });

  test("mülga metin de önbellekten gelir; maddesi orada yoksa canlıya bakılır", async () => {
    const mulga: SahteKanun = { ...TBK, id: "2", no: "818", ad: "BORÇLAR KANUNU", kunye: { tur: "MULGA", tr_uri: "tr://mulga/818" } };
    const d = await okunmus({ tr_uri: "tr://mulga/818/m3" }, duzen([mulga]));
    const z = await getir(d, { tr_uri: "tr://mulga/818/m4" });
    expect(d.kaynak.istekler).toEqual([]);
    expect(metinler(z)[0]).toContain("4 numaralı maddenin hükmü");
    expect(z.uyari).toContain("mulga_mevzuat");
    expect((await getir(d, { tr_uri: "tr://mulga/818/m99" })).durum).toBe("kaynak_erisilemedi");
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 818", "mevzuat_metni 2"]);
  });

  test("H1×Ö: kaldırılmış hükümlerin belgesindeki önekli madde önbellekten damgasıyla gelir; belgede olmayanı canlıya sorulur, «yok» denmez", async () => {
    const d = duzen([TBK_MULGA]);
    d.kaynak.yanit("mevzuat_metni", gecicili(1));
    await okunmus({ tr_uri: "tr://mulga/6098/m3" }, d);
    const z = await getir(d, { tr_uri: "tr://mulga/6098/gecici-m1" });
    expect(metinler(z)[0]).toContain("Geçici 1 hükmü");
    expect(z.uyari).toContain("mulga_mevzuat");
    expect(d.kaynak.istekler).toEqual([]);
    expect((await getir(d, { tr_uri: "tr://mulga/6098/gecici-m2" })).durum).toBe("kaynak_erisilemedi");
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 2"]);
  });

  test("devam_imleci yeni metne aitse önbellekteki eski kopya araç hatası üretmez: canlı metin kullanılır", async () => {
    const uzun = (ek: string): SahteKanun => ({ ...TBK, maddeler: [...sirali(400), ek] });
    const d = await okunmus({ mevzuat_no: "6098" }, duzen([uzun("401")]));
    const yeni = duzen([uzun("402")]);
    const sayfa1 = await getir(yeni, { mevzuat_no: "6098", max_tokens: 1_000 });
    const devam_imleci = sayfa1.belgeler[0]!.devam_imleci!;
    expect(devam_imleci).toEqual(expect.any(String));
    d.kaynak.kanunlar = [uzun("402")];
    const sayfa2 = await getir(d, { mevzuat_no: "6098", max_tokens: 1_000, devam_imleci });
    expect(sayfa2.durum).toBe("sonuc_var");
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("süre dolduktan sonra (12 saat) metin yeniden canlıdan okunur", async () => {
    const d = await okunmus();
    d.saat.now = SAAT0 + 12 * SAAT + 1_000;
    expect(adimlar(await getir(d, TBK3))).toEqual(CANLI_ADIMLAR);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });
});

// --- kunye_dogrula ------------------------------------------------------------------------------------------------------------

describe("kunye_dogrula", () => {
  const DOKUZ: SahteKanun[] = Array.from({ length: 9 }, (_, i) => ({ id: String(i + 1), no: String(6001 + i), ad: `${i + 1}. DENEME KANUNU`, maddeler: sirali(12) }));
  const atif = (no: string, madde = "5") => ({ tur: "kanun" as const, no, madde });
  async function dogrula(d: Duzen, ...atiflar: ReturnType<typeof atif>[]): Promise<Zarf> {
    const z = await kunyeDogrula(d.ctx, { atiflar });
    expect(Zarf.safeParse(z).success).toBe(true);
    await d.bitir();
    return z;
  }
  /** Atıf başına hata kodu, yoksa `var`. */
  const hukumler = (z: Zarf) => (z.sonuclar as DogrulamaSonucu[]).map((s) => s.hata_kodu ?? s.var);
  const notu = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
  /** Atıflar canlıdan doğrulanmış, sayaçlar sıfır, aradan üç saat geçmiş. */
  async function okunmus(d: Duzen, ...atiflar: ReturnType<typeof atif>[]): Promise<Zarf> {
    const z = await dogrula(d, ...atiflar);
    d.sifirla();
    d.saat.now += 3 * SAAT;
    return z;
  }

  test("dokuz ayrı kanun: ilk çağrı süreye sığmasa da ikinci çağrı yalnız eksik kalanı ister ve tamamlar", async () => {
    const d = duzen(DOKUZ);
    d.kaynak.istekSuresi = 3_500;
    const atiflar = DOKUZ.map((k) => atif(k.no));
    expect(hukumler(await okunmus(d, ...atiflar))).toEqual([true, true, true, true, true, true, true, "butce_asildi", "butce_asildi"]);
    const z = await dogrula(d, ...atiflar);
    expect(hukumler(z)).toEqual(DOKUZ.map(() => true));
    expect(d.kaynak.istekler).toEqual(["mevzuat_metni 8", "mevzuat_ara 6009", "mevzuat_metni 9"]);
    d.sifirla();
    const ucuncu = await dogrula(d, ...atiflar);
    expect(hukumler(ucuncu)).toEqual(DOKUZ.map(() => true));
    expect(d.kaynak.istekler).toEqual([]);
    // 6008'in kaydı ilk çağrıda, metni üç saat sonra alındı: not en eski parçanınkini söyler.
    expect(notu(ucuncu)).toContain("6008 (23.12.2026 05:41 tarihinde alındı), 6009 (23.12.2026 08:42 tarihinde alındı)");
  });

  test("önbellekteki kanunlar önce işlenir, süre yeni kanunlara kalır; sonuç sırası girdininkidir", async () => {
    const d = duzen(DOKUZ);
    await okunmus(d, atif("6008"), atif("6009"));
    d.kaynak.istekSuresi = 4_000;
    expect(hukumler(await dogrula(d, ...DOKUZ.map((k) => atif(k.no))))).toEqual([true, true, true, true, true, true, "butce_asildi", true, true]);
  });

  test("yalnız mülga kaydı saklı kanun öne alınmaz: hükmü canlı kanıt ister, hiç istek gerektirmeyenlerin süresini harcardı", async () => {
    const mulgalar = DOKUZ.slice(0, 8).map((k): SahteKanun => ({ ...k, kunye: { tur: "MULGA", tr_uri: `tr://mulga/${k.no}` } }));
    const yururlukte = [9, 10, 11].map((i): SahteKanun => ({ ...TBK, id: String(i), no: String(6000 + i), ad: `${i}. DENEME KANUNU` }));
    const d = duzen([...mulgalar, ...yururlukte]);
    for (const k of d.kaynak.kanunlar) await dogrula(d, atif(k.no));
    d.sifirla();
    d.saat.now += 3 * SAAT;
    d.kaynak.istekSuresi = 5_000;
    const z = await dogrula(d, ...d.kaynak.kanunlar.map((k) => atif(k.no)));
    expect(hukumler(z).slice(8)).toEqual([true, true, true]);
    expect(hukumler(z).slice(0, 8)).toEqual([...Array(5).fill(true), ...Array(3).fill("butce_asildi")]); // ikişer istek, 5 sn'den
    expect(d.kaynak.istekler).toHaveLength(10);
  });

  test("işleme sırası için kayıtlar KV'den altışar okunur: Worker'ın bağlantı sınırında bekleyen okuma süresini doldurup önbelleği kapatmasın", async () => {
    const d = duzen(DOKUZ);
    d.kv.okumaSuresi = 5;
    await dogrula(d, ...DOKUZ.map((k) => atif(k.no)));
    expect(d.kv.enCokAcik).toBe(6);
  });

  test("önbellekten okunan kanun ve alınma anı notta yazar; uyarı, ipucu ve kaynak durumu canlıdakiyle aynıdır", async () => {
    const d = duzen([TBK, ...DOKUZ]);
    const canli = await okunmus(d, atif("6098", "3"));
    expect(notu(canli)).not.toContain("önbellek");
    const z = await dogrula(d, atif("6002"), atif("6098", "7"));
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6002", "mevzuat_metni 2"]);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("önbellek"))).toEqual(["kaydı ya da metni önbellekten okunan kanunlar: 6098 (23.12.2026 05:41 tarihinde alındı)"]);
    expect(z).toMatchObject({ uyari: canli.uyari, agent_action_hint: canli.agent_action_hint, kaynaklar_durumu: canli.kaynaklar_durumu });
  });

  test("önbellekteki metinde duran fıkra kaynağa gitmeden doğrulanır; olmayanı canlı metin söyler", async () => {
    const metin = (n: number) => () => belge(`DENEME KANUNU\nMADDE 5 – ${Array.from({ length: n }, (_, i) => `(${i + 1}) Fıkra.`).join("\n")}\nMADDE 6 – (1) Son.`);
    const fikrali = (fikra: number) => ({ ...atif("6098"), fikra });
    const kunye = (z: Zarf) => (z.sonuclar as DogrulamaSonucu[]).map((s) => s.kunye_eslesir);
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", metin(2));
    await okunmus(d, atif("6098"));
    expect(kunye(await dogrula(d, fikrali(2)))).toEqual([true]);
    expect(d.kaynak.istekler).toEqual([]);
    d.kaynak.yanit("mevzuat_metni", metin(3));
    expect(kunye(await dogrula(d, fikrali(3), fikrali(4)))).toEqual([true, false]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("H1×Ö: önbellekteki metinde duran önekli madde kaynağa gitmeden doğrulanır; olmayanı canlı metin söyler, «yok» denmez, ağaç sorulmaz", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", gecicili(1));
    await okunmus(d, atif("6098"));
    expect(hukumler(await dogrula(d, atif("6098", "geçici 1")))).toEqual([true]);
    expect(d.kaynak.istekler).toEqual([]);
    d.kaynak.yanit("mevzuat_metni", gecicili(1, 2));
    const z = await dogrula(d, atif("6098", "geçici 2"), atif("6098", "geçici 3"), atif("6098", "geçici 1"));
    expect(z.sonuclar).toMatchObject([{ var: true }, { var: "bilinmiyor", hata_kodu: "bulunamadi" }, { var: true }]);
    expect(notu(z)).toContain("son geçici madde 2");
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("H1×Ö: kaynak düşükken önbellekteki metinde olmayan önekli madde «yok» olmaz; duran doğrulanır", async () => {
    const d = duzen();
    d.kaynak.yanit("mevzuat_metni", gecicili(1));
    await okunmus(d, atif("6098"));
    for (const islem of ["mevzuat_ara", "mevzuat_metni"]) d.kaynak.yanit(islem, YANITSIZ);
    const z = await dogrula(d, atif("6098", "geçici 2"), atif("6098", "geçici 1"));
    expect(z.sonuclar).toMatchObject([{ var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi" }, { var: true, hata_kodu: null }]);
  });

  test("H1×Ö: önbellekteki metinde kaldırılmış ya da yürütme maddesinden sonra duran önekli maddenin hükmü canlıdan verilir", async () => {
    const d = duzen();
    const ekler = ["GEÇİCİ MADDE 1 – (Mülga:1/2/2026-9998/3 md.)", "MADDE 13 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", GECICI(9)];
    d.kaynak.yanit("mevzuat_metni", () => belge([metni(TBK), ...ekler].join("\n")));
    await okunmus(d, atif("6098"));
    const z = await dogrula(d, atif("6098", "geçici 1"), atif("6098", "geçici 9"));
    expect(z.sonuclar).toMatchObject([{ var: true, yururlukte: "mulga" }, { var: "bilinmiyor", yururlukte: "bilinmiyor" }]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("önbellekteki metinde bulunmayan maddenin hükmü canlı metinden verilir: arada eklenen maddeye «yok» denmez", async () => {
    const d = duzen();
    await okunmus(d, atif("6098"));
    d.kaynak.kanunlar = [{ ...TBK, maddeler: [...TBK.maddeler, "13"] }];
    const z = await dogrula(d, atif("6098", "13"), atif("6098", "5"));
    expect(hukumler(z)).toEqual([true, true]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
    expect(notu(z)).not.toContain("önbellek"); // ikinci atıf da eldeki canlı metinden
  });

  test("«yok» yalnız canlı kanıtla söylenir: ağaç önbellekteyken de liste, metin ve ağaç bir kez canlıdan alınır", async () => {
    const d = duzen();
    await okunmus(d, atif("6098"));
    for (let i = 0; i < 2; i++) {
      const z = await dogrula(d, atif("6098", "99"), atif("6098", "98"));
      expect((z.sonuclar as DogrulamaSonucu[]).map((s) => s.var)).toEqual([false, false]);
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1"]);
      expect(notu(z)).not.toContain("önbellek");
      d.sifirla();
    }
  });

  describe("önbellekte yalnız madde ağacı kalmış", () => {
    test("«yok» ona dayanmaz: ağaç da canlıdan sorulur", async () => {
      const d = duzen();
      await yalnizAgacKalsin(d, () => dogrula(d, atif("6098", "99")));
      d.kaynak.kanunlar = [{ ...TBK, agac: [...TBK.maddeler, "13"] }]; // 13. madde bugün eklendi; metindeki başlığı kaynakta bozuk
      expect(hukumler(await dogrula(d, atif("6098", "13")))).toEqual([true]);
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1"]);
    });
    test("canlı metinde olmayan maddeyi eski ağaç «var» yapmaz: bugün kaldırılmış olabilir", async () => {
      const d = duzen([{ ...TBK, maddeler: sirali(13) }]);
      await yalnizAgacKalsin(d, () => dogrula(d, atif("6098", "99")));
      d.kaynak.kanunlar = [TBK];
      const z = await dogrula(d, atif("6098", "13"));
      expect(hukumler(z)).toEqual(["bulunamadi"]);
      expect(z.sonuclar[0]).toMatchObject({ var: false });
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1"]);
    });
    test("metin okunamıyorsa ağaçta duran madde yine vardır; not kaldırılıp kaldırılmadığının görülemediğini söyler", async () => {
      const d = duzen();
      await yalnizAgacKalsin(d, () => dogrula(d, atif("6098", "99")));
      d.kaynak.yanit("mevzuat_metni", YANITSIZ);
      const z = await dogrula(d, atif("6098", "12"));
      expect(hukumler(z)).toEqual([true]);
      expect(notu(z)).toContain("kanun metni okunamadı (http_500)");
      expect(z.agent_action_hint).toBe("proceed_with_caveat");
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
    });
  });

  test("kaynak düşükken önbellekteki metinde olmayan maddeye «yok» denmez; sonraki atfın maddesi metinde duruyorsa yine doğrulanır", async () => {
    const d = duzen();
    await okunmus(d, atif("6098"));
    for (const islem of ["mevzuat_ara", "mevzuat_metni", "madde_agaci"]) d.kaynak.yanit(islem, YANITSIZ);
    const z = await dogrula(d, atif("6098", "99"), atif("6098", "7"), atif("6098", "98"));
    expect(hukumler(z)).toEqual(["kaynak_erisilemedi", true, "kaynak_erisilemedi"]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098"]);
    expect(notu(z)).toContain("önbellekten okunan kanunlar: 6098 (");
  });

  test("canlı geçiş «yok» dedirtse de canlı dosya sonraki atıflara kalır: bugün kaldırılmış madde önbellekteki metinden doğrulanmaz", async () => {
    const d = duzen();
    await okunmus(d, atif("6098"));
    d.kaynak.yanit("mevzuat_metni", await belge(metni(TBK).replace(maddeMetni("5"), KALKIK)));
    const z = await dogrula(d, atif("6098", "99"), atif("6098", "5"));
    expect(z.sonuclar).toMatchObject([{ var: false }, { var: true, yururlukte: "mulga" }]);
    expect(notu(z)).not.toContain("önbellek");
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1"]);
  });

  describe("çağrının ortasında kanunun canlı dosyası alınırsa önbellekten hüküm almış önceki atıflar da ona sorulur", () => {
    const BUGUN = [...TBK.maddeler, "13"].map(maddeMetni).join("\n"); // 13. madde bugün eklendi
    const DIPNOTLU = `${metni(TBK).replace(maddeMetni("5"), `${maddeMetni("5")}[1]`)}\n[1] Bu maddede yer alan ibare, Anayasa Mahkemesinin 11/10/2023 tarihli ve E.: 2020/76; K.: 2023/172 sayılı Kararı ile iptal edilmiştir.`;
    /** Metin sabah okunmuş, bugün değişmiş. */
    async function degismis(bugun: string, sabah: string = metni(TBK)): Promise<Duzen> {
      const d = duzen();
      d.kaynak.yanit("mevzuat_metni", await belge(sabah));
      await okunmus(d, atif("6098"));
      d.kaynak.yanit("mevzuat_metni", await belge(bugun));
      return d;
    }
    test("atıfların sırası hükmü, notları ve ipucunu değiştirmez; ek istek yoktur", async () => {
      const bugun = BUGUN.replace(maddeMetni("5"), KALKIK);
      const [d, ters] = [await degismis(bugun), await degismis(bugun)];
      const z = await dogrula(d, atif("6098", "5"), atif("6098", "13"));
      const t = await dogrula(ters, atif("6098", "13"), atif("6098", "5"));
      expect(z.sonuclar).toMatchObject([{ var: true, yururlukte: "mulga" }, { var: true, yururlukte: "bilinmiyor" }]);
      expect(t.sonuclar.toReversed()).toEqual(z.sonuclar);
      const cevir = (not: string): string => not.replace(/^atif_([12]):/, (_, no: string) => `atif_${3 - Number(no)}:`);
      expect(t.sorgu_yorumu.notlar.map(cevir)).toEqual(z.sorgu_yorumu.notlar);
      expect([t.uyari, t.agent_action_hint]).toEqual([z.uyari, z.agent_action_hint]);
      expect(notu(z)).toContain("atif_1: madde 5 yürürlükten kaldırılmış");
      expect(notu(z)).not.toContain("önbellek");
      for (const { kaynak } of [d, ters]) expect(kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
    });
    test("eski hükmün notu, uyarısı ve ihtiyatı kalmaz", async () => {
      const d = await degismis(BUGUN, DIPNOTLU);
      const eski = await dogrula(d, atif("6098"));
      expect([notu(eski).includes("numaralı dipnotu"), eski.agent_action_hint]).toEqual([true, "proceed_with_caveat"]);
      const z = await dogrula(d, atif("6098"), atif("6098", "13"));
      expect(z.sonuclar).toMatchObject([{ var: true }, { var: true }]);
      expect([notu(z).includes("numaralı dipnotu"), z.uyari, z.agent_action_hint]).toEqual([false, [], "auto_proceed"]);
    });
    test("maddesi canlı metinden büsbütün silinmişse o atıf için ağaç da sorulur", async () => {
      const d = await degismis(BUGUN.replace(`${maddeMetni("5")}\n`, ""));
      d.kaynak.kanunlar = [{ ...TBK, agac: [...TBK.maddeler, "13"].filter((m) => m !== "5") }];
      const z = await dogrula(d, atif("6098", "5"), atif("6098", "13"));
      expect(z.sonuclar).toMatchObject([{ var: "bilinmiyor" }, { var: true }]);
      expect(z.uyari).toEqual(["eslesme_belirsiz"]);
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1", "madde_agaci 1"]);
    });
    test("ilk geçişte yanıtsız kalan atıf kesin hüküm alınca «yeniden sorun» notunda adı kalmaz", async () => {
      const d = duzen();
      await okunmus(d, atif("6098", "99")); // listesi, metni ve ağacı okunmuş
      for (const [anahtar, { deger }] of d.kv.depo) if (anahtar.startsWith("y") && "metin" in (JSON.parse(deger) as object)) d.kv.depo.delete(anahtar);
      // Kanun bugün kaldırılmış. Eski kaydın metni bekçinin dolu kuyruğundan geçemiyor: 5. madde önce önbellekteki ağaçla doğrulanır, sonraki atıf canlı listeyi aldırır.
      const kaldirilmis: SahteKanun = { ...TBK_MULGA, maddeler: [...TBK.maddeler, "13"] };
      d.kaynak.kanunlar = [kaldirilmis];
      d.kaynak.yanit("mevzuat_metni", ({ mevzuat_id }) => (mevzuat_id === "1" ? { tamam: false, sebep: "hiz_siniri", ayrinti: "kuyruk_dolu" } : belge(metni(kaldirilmis))));
      const z = await dogrula(d, atif("6098", "5"), atif("6098", "13"));
      expect(d.kaynak.istekler).toEqual(["mevzuat_metni 1", "mevzuat_ara 6098", "mevzuat_metni 2"]);
      expect(z.sonuclar).toMatchObject([{ var: true, yururlukte: "mulga" }, { var: true, yururlukte: "mulga" }]);
      expect(notu(z)).not.toContain("yanıt alınamayan atıflar");
    });
    const CANLI = ["mevzuat_ara 6098", "mevzuat_metni 1"];
    test.each<[string, number, (d: Duzen) => void, string[]]>([
      ["hiç başlayamadan", 25_000, () => undefined, CANLI],
      ["ağaç beklenirken", 1_000, (d) => void d.kaynak.yanit("madde_agaci", () => (d.saat.butceyiDoldur(), new Promise<never>(() => undefined))), [...CANLI, "madde_agaci 1"]],
      ["ağaç hata verirken", 20_000, (d) => void d.kaynak.yanit("madde_agaci", YANITSIZ), [...CANLI, "madde_agaci 1"]],
    ])("yeniden değerlendirme %s süre dolarsa eski hüküm de notu da kalmaz, atıf yeniden sorulacaklara girer", async (_ad, istekSuresi, hazirla, istekler) => {
      // Sabahki metinde 5. madde var ve dipnotu bir iptali anıyor; bugünkü metinde madde hiç yok.
      const d = await degismis(BUGUN.replace(`${maddeMetni("5")}\n`, ""), DIPNOTLU);
      hazirla(d);
      d.kaynak.istekSuresi = istekSuresi;
      const z = await dogrula(d, atif("6098", "5"), atif("6098", "13"));
      expect(d.kaynak.istekler).toEqual(istekler);
      expect(hukumler(z)).toEqual(["butce_asildi", true]);
      expect(notu(z)).not.toMatch(/numaralı dipnotu|önbellekten okunan/);
      expect(notu(z)).toMatch(/yanıt alınamayan atıflar: atif_1 \(/);
    });
    test("canlı dosya alınamadıysa önceki hüküm ve notu durur; başka kanunun önbellekli hükmüne dokunulmaz", async () => {
      const dusuk = await degismis(BUGUN);
      dusuk.kaynak.yanit("mevzuat_ara", YANITSIZ);
      const y = await dogrula(dusuk, atif("6098", "7"), atif("6098", "13"));
      expect(hukumler(y)).toEqual([true, "kaynak_erisilemedi"]);
      expect(notu(y)).toContain("önbellekten okunan kanunlar: 6098 (");

      const d = duzen([TBK, { ...TBK, id: "2", no: "4721", ad: "TÜRK MEDENİ KANUNU" }]);
      await okunmus(d, atif("6098"), atif("4721"));
      d.kaynak.kanunlar = [{ ...TBK, maddeler: [...TBK.maddeler, "13"] }];
      const z = await dogrula(d, atif("4721"), atif("6098"), atif("6098", "13"));
      expect(hukumler(z)).toEqual([true, true, true]);
      expect(notu(z)).toMatch(/önbellekten okunan kanunlar: 4721 \([^,]*\)$/m);
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
    });
  });

  test("«kaldırılmış hükümlerde bulundu» da yürürlükteki metinde yokluğa dayanır: canlı metne bakılır", async () => {
    const mulga: SahteKanun = { ...TBK, id: "2", maddeler: ["8/A"], agac: [], kunye: { tur: "MULGA", tr_uri: "tr://mulga/6098" } };
    const d = duzen([TBK, mulga]);
    const once = await okunmus(d, atif("6098", "8/A"));
    expect(once.sonuclar[0]).toMatchObject({ var: true, yururlukte: "mulga" });
    d.kaynak.kanunlar = [{ ...TBK, maddeler: TBK.maddeler.toSpliced(8, 0, "8/A") }, mulga];
    const z = await dogrula(d, atif("6098", "8/A"));
    expect(z.sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor" });
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  test("önbellek iki aracın ortağıdır: birinin okuduğu kanun öbüründe kaynağa gitmez", async () => {
    const d = duzen([TBK, { ...TBK, id: "2", no: "4721", ad: "TÜRK MEDENİ KANUNU" }]);
    await getir(d, { mevzuat_no: "6098", madde: "3" });
    await okunmus(d, atif("4721"));
    expect(hukumler(await dogrula(d, atif("6098", "7")))).toEqual([true]);
    expect(d.kv.yanitOkumalari).toHaveLength(2); // kayıt ve metin; tek kanunda işleme sırası için ayrıca sorulmaz
    expect(metinler(await getir(d, { mevzuat_no: "4721", madde: "7" }))).toEqual([maddeMetni("7")]);
    expect(d.kaynak.istekler).toEqual([]);
  });

  describe("«mulga» da bir yokluktur (yürürlükte kaydı ya da hükmü kalmamış): önbellekten söylenmez", () => {
    test("yakın engelde gelen eksik liste sonradan «mulga» dedirtmez", async () => {
      const d = duzen([TBK_MULGA]);
      d.kaynak.durum = yakinEngel;
      expect((await okunmus(d, atif("6098"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor" });
      d.kaynak.durum = () => ({ devre: "kapali", son_kanarya: {} });
      d.kaynak.kanunlar = [TBK_MULGA, TBK];
      expect((await dogrula(d, atif("6098"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor", resmi_link: "https://mevzuat.invalid/1" });
    });
    test("kanunun kaldırıldığı canlı listeye dayanır", async () => {
      const d = duzen([TBK_MULGA]);
      expect((await okunmus(d, atif("6098"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "mulga" });
      expect((await dogrula(d, atif("6098"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "mulga" });
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 2"]);
      await d.bitir();
      d.kaynak.kanunlar = [TBK_MULGA, TBK];
      expect((await dogrula(d, atif("6098"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor", resmi_link: "https://mevzuat.invalid/1" });
    });
    test("maddenin kaldırıldığı canlı metne ve listeye dayanır", async () => {
      const d = kalkmislar();
      expect((await okunmus(d, atif("6098"), atif("6098", "7"))).sonuclar).toMatchObject([{ var: true, yururlukte: "mulga" }, { var: true, yururlukte: "bilinmiyor" }]);
      d.kaynak.olagan("mevzuat_metni");
      expect((await dogrula(d, atif("6098", "7"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor" });
      expect(d.kaynak.istekler).toEqual([]);
      expect((await dogrula(d, atif("6098"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor" });
      expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
    });
    test("H1×Ö: yerinde yalnız kaldırma notu kalan önekli maddede de kanarya bozukken hüküm verilmez; not maddeyi kanundaki adıyla anar", async () => {
      const d = duzen();
      d.kaynak.yanit("mevzuat_metni", () => belge(`${metni(TBK)}
GEÇİCİ MADDE 1 – (Mülga:1/2/2026-9998/3 md.)`));
      await okunmus(d, atif("6098"));
      kanaryaBoz(d);
      const z = await dogrula(d, atif("6098", "muvakkat 1"));
      expect(z.sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor" });
      expect([z.uyari, z.agent_action_hint]).toEqual([["eslesme_belirsiz"], "proceed_with_caveat"]);
      expect(notu(z)).toContain('madde geçici 1: kanun metninde yerinde yalnız "(Mülga: …)" notu var; kanunun kayıt listesi eksik olabileceğinden hüküm verilmedi');
    });
    describe("H1×Ö: kaldırılmış hükümlerin belgesindeki önekli madde", () => {
      const GECICI1 = atif("6098", "geçici 1");
      /** Belgede geçici 1 durur, yürürlükteki metinde `guncel`deki geçici maddeler. */
      const belgeli = (...guncel: number[]) => ({ mevzuat_id }: Govde): Promise<CagriSonucu> => gecicili(...(mevzuat_id === TBK_MULGA.id ? [1] : guncel))();
      test("kanunun yalnız kaldırılmış kaydı görülmüşse «mulga» yine canlı kanıta dayanır: kanun yürürlükteyse madde onun metninden verilir", async () => {
        const d = duzen([TBK_MULGA]);
        d.kaynak.yanit("mevzuat_metni", belgeli(1));
        expect((await okunmus(d, GECICI1)).sonuclar[0]).toMatchObject({ var: true, yururlukte: "mulga" });
        expect((await dogrula(d, GECICI1)).sonuclar[0]).toMatchObject({ var: true, yururlukte: "mulga" });
        expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 2"]);
        d.kaynak.kanunlar = [TBK_MULGA, TBK];
        expect((await dogrula(d, GECICI1)).sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor", resmi_link: "https://mevzuat.invalid/1" });
      });
      test("engel açıkken «mulga» da uyarısız «var» da denmez; kanarya bozukken yürürlükte olup olmadığı bilinmez", async () => {
        const d = duzen([TBK_MULGA]);
        d.kaynak.yanit("mevzuat_metni", belgeli());
        await okunmus(d, GECICI1);
        kanaryaBoz(d);
        const bozuk = await dogrula(d, GECICI1);
        expect(bozuk.sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor" });
        expect([bozuk.uyari, bozuk.agent_action_hint]).toEqual([["eslesme_belirsiz"], "proceed_with_caveat"]);
        devreAc(d);
        const engelli = await dogrula(d, GECICI1);
        expect(engelli.sonuclar[0]).toMatchObject({ var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi", yururlukte: "bilinmiyor" });
        expect(notu(engelli)).toContain("yanıt alınamayan atıflar: atif_1 (kaynağın hız sınırı doldu)");
      });
      test("kanun yürürlükteyken «kaldırılmış olabilir» önbellekten söylenmez: metne sonradan giren madde doğrulanır, engel açıkken yalnız erişilemediği söylenir", async () => {
        const d = duzen([TBK, TBK_MULGA]);
        d.kaynak.yanit("mevzuat_metni", belgeli());
        const once = await okunmus(d, GECICI1);
        expect(once.sonuclar[0]).toMatchObject({ var: "bilinmiyor", yururlukte: "bilinmiyor", resmi_link: "https://mevzuat.invalid/2" });
        expect(notu(once)).toContain("kaldırılmış olabilir");
        const saat = d.saat.now;
        devreAc(d);
        const engelli = await dogrula(d, GECICI1);
        expect(engelli.sonuclar[0]).toMatchObject({ var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi" });
        expect(notu(engelli)).not.toContain("kaldırılmış olabilir");
        d.kaynak.durum = () => ({ devre: "kapali", son_kanarya: {} });
        d.kaynak.olagan("mevzuat_ara", "madde_agaci").yanit("mevzuat_metni", belgeli(1));
        d.saat.now = saat + SAAT;
        d.sifirla();
        const z = await dogrula(d, GECICI1);
        expect(z.sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor", resmi_link: "https://mevzuat.invalid/1" });
        expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
      });
    });
    describe.each([["maddenin", "6098"], ["kanunun", "818"]])("%s kaldırıldığı görülmüş, metin önbellekte", (_ad, no) => {
      test("engel açıkken canlı kanıt alınamaz: uyarısız «var» denmez; yürürlükteki maddenin yanıtı değişmez", async () => {
        const d = kalkmislar();
        expect((await okunmus(d, atif(no), atif("6098", "7"))).sonuclar[0]).toMatchObject({ var: true, yururlukte: "mulga" });
        const engelsiz = await dogrula(d, atif("6098", "7"));
        devreAc(d);
        const z = await dogrula(d, atif(no), atif("6098", "7"));
        expect(z.sonuclar[0]).toMatchObject({ var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi", yururlukte: "bilinmiyor" });
        expect(z.agent_action_hint).toBe("proceed_with_caveat");
        expect(notu(z)).toContain("yanıt alınamayan atıflar: atif_1 (kaynağın hız sınırı doldu)");
        expect(z.sonuclar[1]).toEqual(engelsiz.sonuclar[0]);
        expect(await dogrula(d, atif("6098", "7"))).toEqual(engelsiz);
      });
      test("kanarya bozukken hüküm verilmez ve bu söylenir; yürürlükteki maddenin yanıtı değişmez", async () => {
        const d = kalkmislar();
        await okunmus(d, atif(no), atif("6098", "7"));
        const saglam = await dogrula(d, atif("6098", "7"));
        kanaryaBoz(d);
        const z = await dogrula(d, atif(no));
        expect(z.sonuclar[0]).toMatchObject({ var: true, yururlukte: "bilinmiyor" });
        expect([z.uyari, z.agent_action_hint]).toEqual([["eslesme_belirsiz"], "proceed_with_caveat"]);
        expect(notu(z)).toContain(
          no === "818" ? "yalnız kaldırılmış hükümlerin kaydı görüldü (BORÇLAR KANUNU) ama kayıtların tamamı görülemedi" : 'yerinde yalnız "(Mülga: …)" notu var; kanunun kayıt listesi eksik olabileceğinden hüküm verilmedi',
        );
        expect(await dogrula(d, atif("6098", "7"))).toEqual(saglam);
        expect(d.kaynak.istekler).toEqual([]); // kanarya bozukken canlı liste de kesin sayılmaz: istek harcanmaz
      });
    });
  });

  test("numaranın önbellekteki kayıtlarında Kanun yoksa canlıya sorulur", async () => {
    const yonetmelik: SahteKanun = { ...TBK, id: "9", ad: "BİR YÖNETMELİK", kunye: { tur: "YONETMELIK", tr_uri: "tr://yonetmelik/6098" } };
    const d = duzen([yonetmelik]);
    expect(hukumler(await okunmus(d, atif("6098")))).toEqual(["bulunamadi"]);
    d.kaynak.kanunlar = [yonetmelik, TBK];
    expect(hukumler(await dogrula(d, atif("6098")))).toEqual([true]);
    expect(d.kaynak.istekler).toEqual(["mevzuat_ara 6098", "mevzuat_metni 1"]);
  });

  const adasi: SahteKanun = { ...TBK, id: "2", ad: "HARİTA KANUNU", maddeler: sirali(3), kunye: { tertip: "3", tr_uri: null } };
  test("yakın engelde eksik gelen liste, numarayı taşıyan ikinci kanunu sonradan gizlemez", async () => {
    const d = duzen();
    d.kaynak.durum = yakinEngel;
    await okunmus(d, atif("6098"));
    d.kaynak.durum = () => ({ devre: "kapali", son_kanarya: {} });
    d.kaynak.kanunlar = [TBK, adasi];
    expect((await dogrula(d, atif("6098"))).uyari).toEqual(["eslesme_belirsiz"]);
  });

  test("atılan geçişin notu ve uyarısı yanıtta kalmaz; tutulan geçişinki kaynak düşükken de durur", async () => {
    const d = duzen([TBK, adasi]);
    expect(notu(await okunmus(d, atif("6098")))).toContain("2 ayrı kanun var");
    d.kaynak.kanunlar = [{ ...TBK, maddeler: [...TBK.maddeler, "13"] }];
    const z = await dogrula(d, atif("6098", "13"));
    expect(notu(z)).not.toContain("ayrı kanun var");
    expect(z.uyari).toEqual([]);

    const dusuk = duzen([TBK, adasi]);
    await okunmus(dusuk, atif("6098"));
    dusuk.kaynak.yanit("mevzuat_ara", YANITSIZ);
    const y = await dogrula(dusuk, atif("6098", "99"), atif("6098", "7"));
    expect(hukumler(y)).toEqual(["kaynak_erisilemedi", true]);
    expect(notu(y)).toContain("2 ayrı kanun var");
    expect(y.uyari).toContain("eslesme_belirsiz");
  });

  test("KV yanıt vermiyorsa çağrı boyunca bir kez beklenir, atıflar canlıdan doğrulanır", async () => {
    const d = duzen(DOKUZ.slice(0, 3));
    d.kv.okuma = "askida";
    expect(hukumler(await kunyeDogrula(d.ctx, { atiflar: DOKUZ.slice(0, 3).map((k) => atif(k.no)) }))).toEqual([true, true, true]);
    expect(d.kv.yanitOkumalari).toHaveLength(3); // üç kanunun kaydı birlikte sorulur, sonra KV'ye dönülmez
    expect(d.kaynak.istekler).toHaveLength(6);
  });
});
