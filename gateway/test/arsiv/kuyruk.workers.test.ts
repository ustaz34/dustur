// Read-through kuyruğu ve gece yeniden kuyruklama (Görev 10) — Workers çalışma zamanında (Miniflare).
//
// D1 ve R2 gerçek yerel sürümleridir; gömme, Vectorize ve KUYRUK sahtedir (Vectorize/AI testte yok; kuyruk gerçek olsaydı yerel tüketici testin dışında çalışırdı).
// Tüketici (`arsivKuyruguIsle`) sahte `MessageBatch` ile çağrılır: `ack`/`retry` çağrıları denetlenir. Üretici tarafı (federasyon `kararGetir`, `mevzuat_getir`) sahte bekçiyle sürülür.
// Metinler sentetiktir; ağa gidilmez.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { GECE_ATLANAN_AZAMI, GECE_HATALARI_ADI, GECE_MEVZUAT_SQL, GECE_SAYAC_AZAMI, GECE_TARAMA_SQL, arsivKuyruguIsle, geceHatalariniSifirla, geceYenidenKuyrukla, hamYazVeKuyrukla } from "../../src/arsiv/kuyruk";
import { belgeKimligi, sicakBelgeGetir } from "../../src/arsiv/sicak-depo";
import { donemBasi } from "../../src/arsiv/kota";
import { OLU_ILETILER_ADI } from "../../src/arsiv/olu-ileti-izi";
import { D1_YAZMA_TAVANI_AYLIK, GOMME_PARCA_TAVANI_AYLIK, R2_BAYT_TAVANI, type ArsivMesaji } from "../../src/arsiv/tipler";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { Env } from "../../src/env";
import { kararGetir, type BekciUcu, type FederasyonBaglami } from "../../src/federasyon";
import { hamAnahtari, hamYaz } from "../../src/ham-depo";
import { icerikMetni } from "../../src/kaynak/adaptorler/aym";
import { baytlariCoz } from "../../src/kaynak/kodlama";
import { mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import worker from "../../src/index";
import { kunyeKaydet } from "../../src/kunye-onbellek";
import { sha256Hex } from "../../src/ozet";
import { HAM_B64_AZAMI_BAYT, istanbulZamani, type Belge, type CagriSonucu, type Kunye, type MevzuatKunye, type Sonuc } from "../../src/tipler";
import kurallarJson from "../../src/uretilen/kurallar.json";
import surelerJson from "../../src/uretilen/sureler.json";
import { dayanilanKanunlar } from "../../src/uyum/nobet";
import { zamanlanmisKur } from "../../src/zamanlanmis";
import { PDF_ORNEKLERI } from "../kaynak/altin/pdf-ornek";
import { govdesiResimPdf } from "../kaynak/pdf-kur";
import aktifJson from "../manifestler/aktif.json";
import { DB, SAAT, adressizKarar, baglamEnv, hataliDb, izlenenDb, karar, kanun, sahteBaglam, temizle, yazBelge, type SahteBaglam } from "./sicak-ortak";

// --- sahte kuyruk ------------------------------------------------------------------------------------------

class SahteKuyruk {
  readonly gonderilen: ArsivMesaji[] = [];
  /** Her `sendBatch` çağrısındaki ileti sayısı. */
  readonly topluBoyutlari: number[] = [];
  sendHatasi = false;
  /** Gece işi yalnız kuyruk boşken atar. */
  metrics = async (): Promise<{ backlogCount: number }> => ({ backlogCount: 0 });
  /** n verilirse n. `sendBatch` çağrısından itibaren hata verir (1 tabanlı). */
  sendBatchHatasiSirasi: number | null = null;
  #sendBatchSayisi = 0;
  send = async (govde: ArsivMesaji): Promise<void> => {
    if (this.sendHatasi) throw new Error("sahte_kuyruk_hatasi");
    this.gonderilen.push(structuredClone(govde));
  };
  sendBatch = async (iletiler: Iterable<{ body: ArsivMesaji }>): Promise<void> => {
    if (this.sendHatasi) throw new Error("sahte_kuyruk_hatasi");
    this.#sendBatchSayisi++;
    if (this.sendBatchHatasiSirasi !== null && this.#sendBatchSayisi >= this.sendBatchHatasiSirasi) throw new Error("sahte_kuyruk_hatasi");
    const liste = [...iletiler];
    this.topluBoyutlari.push(liste.length);
    for (const i of liste) this.gonderilen.push(structuredClone(i.body));
  };
}

const kuyrukOrtami = (kuyruk: SahteKuyruk, ek: Partial<Env> = {}): Env => Object.create(env, { ARSIV_KUYRUK: { value: kuyruk, enumerable: true }, ...Object.fromEntries(Object.entries(ek).map(([a, v]) => [a, { value: v, enumerable: true }])) }) as Env;

// --- sahte ileti / toplu ------------------------------------------------------------------------------------

const ILETI_ZAMANI = new Date("2026-12-20T09:15:00.000Z");

type SahteIleti = Message<ArsivMesaji> & { ackSayisi: number; retryler: Array<QueueRetryOptions | undefined> };

function ileti(govde: unknown, o: { attempts?: number; timestamp?: Date } = {}): SahteIleti {
  const m = {
    id: crypto.randomUUID(),
    timestamp: o.timestamp ?? ILETI_ZAMANI,
    body: govde,
    attempts: o.attempts ?? 1,
    ackSayisi: 0,
    retryler: [] as Array<QueueRetryOptions | undefined>,
    ack(): void {
      m.ackSayisi++;
    },
    retry(secenek?: QueueRetryOptions): void {
      m.retryler.push(secenek);
    },
  };
  return m as unknown as SahteIleti;
}

const toplu = (...iletiler: SahteIleti[]): MessageBatch<ArsivMesaji> =>
  ({ queue: "ustaz-arsiv-ici", messages: iletiler, retryAll: () => undefined, ackAll: () => undefined }) as unknown as MessageBatch<ArsivMesaji>;

// --- ham belge kurucuları ----------------------------------------------------------------------------------

function b64(bayt: Uint8Array): string {
  let s = "";
  for (const b of bayt) s += String.fromCharCode(b);
  return btoa(s);
}

/** `html` baytlarını (ve `mime`'ı) taşıyan bir adaptör `Belge`si. `metin` bilerek yanlış: tüketici metni baytlardan çıkarmalı. */
async function hamBelge(html: string, mime = "text/html", kunye: Sonuc | null = null): Promise<Belge> {
  const bayt = new TextEncoder().encode(html);
  return { kunye, mime, metin: "ADAPTÖRÜN-METNİ-KULLANILMAMALI", ham_sha256: await sha256Hex(bayt), ham_b64: b64(bayt), uyarilar: [] };
}

const KARAR_HTML = "<p>Sentetik kira bedelinin tespiti davası. Davacı kiralayan, davalı kiracıdır. Mahkeme yeniden değerlendirme yaptı.</p>";
const MADDE_HTML = "<p>MADDE 5- (1) Sentetik beşinci madde, birinci fıkra metni.</p>";
const KANUN_HTML = "<p>SENTETİK KANUN</p><p>MADDE 1- (1) Birinci madde metni.</p><p>MADDE 2- (1) İkinci madde metni.</p>";

/** Yürürlükten kaldırılmış mevzuat künyesi (818'in ölçülen alanları: tertip 3, RG tarihi yok; ad sentetik). */
const mulgaKunye = (tur: string): MevzuatKunye =>
  ({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: "bedesten_mevzuat:335335",
    mevzuat_no: "818",
    ad: "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ",
    tur,
    tertip: "3",
    rg_tarihi: null,
    rg_sayisi: null,
    gerekce_id: null,
    resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/335335",
    tr_uri: "tr://mulga/818",
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
  }) as MevzuatKunye;

/** HAM'a yazar; mesaj gövdesini (künye dahil) ve R2 anahtarını döner. */
async function hamKoy(kaynak: string, kimlik: string, html: string, kunye: Sonuc, o: { mime?: string; tamlik?: "tam" | "kismi" } = {}) {
  const b = await hamBelge(html, o.mime ?? "text/html");
  const yazim = await hamYaz(env, kaynak, kimlik, b);
  expect(yazim).not.toBeNull();
  const govde: ArsivMesaji = { kaynak, kimlik, ham_sha256: b.ham_sha256, kunye, ...(o.tamlik === undefined ? {} : { tamlik: o.tamlik }) };
  return { govde, anahtar: yazim!.anahtar, sha: b.ham_sha256 };
}

async function belgeSatiri(kimlik: string) {
  return DB.prepare("SELECT kaynak, kaynak_kolu, tamlik, alinma_zamani, indeks_durumu, ham_sha256, vektor_sayisi FROM belge WHERE kimlik = ?1").bind(kimlik).first<{
    kaynak: string;
    kaynak_kolu: string;
    tamlik: string;
    alinma_zamani: string;
    indeks_durumu: string;
    ham_sha256: string | null;
    vektor_sayisi: number;
  }>();
}

let ab: SahteBaglam;
let logSpy: MockInstance<typeof console.log>;
let errSpy: MockInstance<typeof console.error>;
let uyariSpy: MockInstance<typeof console.warn>;
let bilgiSpy: MockInstance<typeof console.info>;

beforeEach(async () => {
  await temizle();
  ab = sahteBaglam();
  logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  uyariSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  bilgiSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  agaCikan = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (girdi) => {
    agaCikan.push(new URL(girdi instanceof Request ? girdi.url : String(girdi)).host);
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(agaCikan).toEqual([]);
});
let agaCikan: string[] = [];

const tumGunluk = (): string[] => [logSpy, errSpy, uyariSpy, bilgiSpy].flatMap((s) => s.mock.calls.map((c) => c.map((x) => String(x)).join(" ")));

// =============================================================================================================
// tüketici
// =============================================================================================================

describe("arsivKuyruguIsle: canlıdan okunan belge", () => {
  test("mesaj_hamdan_okur_ve_yazar", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    // Metin mesajda GELMEZ: gövde yalnız kimlikler, özet ve künyedir.
    expect(JSON.stringify(govde)).not.toContain("kira bedelinin tespiti");
    expect(Object.keys(govde).sort()).toEqual(["ham_sha256", "kaynak", "kimlik", "kunye"]);

    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);

    expect(m.ackSayisi).toBe(1);
    expect(m.retryler).toEqual([]);
    const kimlik = belgeKimligi(k);
    const satir = await belgeSatiri(kimlik);
    expect(satir).toMatchObject({
      kaynak: "bedesten",
      kaynak_kolu: "canli",
      tamlik: "tam",
      alinma_zamani: "2026-12-20T09:15:00.000Z", // mesaj zamanı (Message.timestamp), işlem zamanı (ab.saat) değil
      ham_sha256: govde.ham_sha256,
      indeks_durumu: "tamam", // vektör hattı da çalıştı
    });
    expect(satir!.vektor_sayisi).toBeGreaterThan(0);
    expect(ab.depo.kayitlar.size).toBe(satir!.vektor_sayisi);
    // Metin ADAPTÖRÜN değil R2'deki ham baytlardan çıktı.
    const sicak = await sicakBelgeGetir(ab, kimlik);
    expect(sicak?.metin).toContain("Sentetik kira bedelinin tespiti davası");
    expect(sicak?.metin).not.toContain("ADAPTÖRÜN-METNİ-KULLANILMAMALI");
    expect(sicak?.kaynak_kolu).toBe("canli");
  });

  test("mevzuat_tek_madde_kismi", async () => {
    const kn = kanun("6098", { kimlik: "bedesten_mevzuat:104383", kaynak: "bedesten" });
    const { govde } = await hamKoy("bedesten", kn.kimlik, MADDE_HTML, kn, { tamlik: "kismi" });
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(await belgeSatiri(belgeKimligi(kn))).toMatchObject({ tamlik: "kismi", kaynak_kolu: "canli" });
    expect((await sicakBelgeGetir(ab, belgeKimligi(kn)))?.tamlik).toBe("kismi");
  });

  test("tam_belge_kismi_madde_okumasiyla_ezilmez_ve_kismi_tamla_tamamlanir", async () => {
    const kn = kanun("6098", { kimlik: "bedesten_mevzuat:104383", kaynak: "bedesten" });
    const madde = await hamKoy("bedesten", kn.kimlik, MADDE_HTML, kn, { tamlik: "kismi" });
    await arsivKuyruguIsle(toplu(ileti(madde.govde)), env, ab);
    const tam = await hamKoy("bedesten", kn.kimlik, KANUN_HTML, kn, { tamlik: "tam" });
    await arsivKuyruguIsle(toplu(ileti(tam.govde, { timestamp: new Date("2026-12-20T09:20:00.000Z") })), env, ab);
    expect(await belgeSatiri(belgeKimligi(kn))).toMatchObject({ tamlik: "tam", ham_sha256: tam.sha });
    // Şimdi bir madde okuması daha: tam kayıt kısmiyle ezilmez; ileti yine de işlenmiş (ack) sayılır.
    const yine = ileti(madde.govde, { timestamp: new Date("2026-12-20T09:30:00.000Z") });
    await arsivKuyruguIsle(toplu(yine), env, ab);
    expect(yine.ackSayisi).toBe(1);
    expect(await belgeSatiri(belgeKimligi(kn))).toMatchObject({ tamlik: "tam", ham_sha256: tam.sha });
  });

  test("ayni_ileti_ikinci_kez_gelirse_atlanir_ve_vektor_yeniden_yazilmaz", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    await arsivKuyruguIsle(toplu(ileti(govde)), env, ab);
    const gomulen = ab.gomulenler.length;
    const ikinci = ileti(govde, { attempts: 2 });
    await arsivKuyruguIsle(toplu(ikinci), env, ab);
    expect(ikinci.ackSayisi).toBe(1);
    expect(ab.gomulenler.length).toBe(gomulen); // yeniden gömme yok
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>())!.n).toBe(1);
  });

  test("bir_iletinin_hatasi_digerlerini_etkilemez", async () => {
    const a = karar({ kimlik: "yargitay:A", esas_no: "2020/1", karar_no: "2021/1" });
    const c = karar({ kimlik: "yargitay:C", esas_no: "2020/3", karar_no: "2021/3" });
    const iyi1 = ileti((await hamKoy("bedesten", a.kimlik, KARAR_HTML, a)).govde);
    const bozuk = ileti({ kaynak: "bedesten", kimlik: "yargitay:YOK", ham_sha256: "a".repeat(64), kunye: karar({ kimlik: "yargitay:YOK" }) }); // R2'de yok
    const iyi2 = ileti((await hamKoy("bedesten", c.kimlik, KARAR_HTML + "<p>ikinci</p>", c)).govde);
    await arsivKuyruguIsle(toplu(iyi1, bozuk, iyi2), env, ab);
    expect([iyi1.ackSayisi, bozuk.ackSayisi, iyi2.ackSayisi]).toEqual([1, 0, 1]);
    expect(bozuk.retryler).toHaveLength(1);
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>())!.n).toBe(2);
  });
});

describe("arsivKuyruguIsle: yönetmelik ve tebliğin eski metni yenisini ezmez", () => {
  // Bedesten bu türleri güncel tutmuyor: `mevzuat_getir` mevzuat.gov.tr'ye ulaşamayınca arşive onun eski metnini yollar.
  const YON = kanun("20237", { kaynak: "bedesten", kimlik: "bedesten_mevzuat:b20237", ad: "Sentetik Mesafeli Satış Yönetmeliği", tur: "KKY", rg_tarihi: null });
  const KIMLIK = "bedesten_mevzuat:b20237";
  const [ESKI, YENI] = ["10/8/2024-32628", "24/5/2025-32909"];
  const ILK = new Date("2026-12-19T09:00:00.000Z");
  const html = (not: string | null, ek = ""): string => `<p>SENTETİK YÖNETMELİK</p><p>MADDE 1- (1) Birinci madde metni.${not === null ? "" : ` (Değişik ibare:RG-${not})`}</p><p>MADDE 2- (1) İkinci madde metni.${ek}</p>`;
  const isle = async (kaynak: string, metin: string, o: { kunye?: MevzuatKunye; zaman?: Date; baglam?: SahteBaglam } = {}) => {
    const k = o.kunye ?? YON;
    const { govde } = await hamKoy(kaynak, kaynak === "mevzuat_gov" ? `mevzuat_gov:7.5.${k.mevzuat_no}` : k.kimlik, metin, k);
    const m = ileti(govde, { timestamp: o.zaman ?? ILETI_ZAMANI });
    await arsivKuyruguIsle(toplu(m), (o.baglam ?? ab).env, o.baglam ?? ab);
    expect([m.ackSayisi, m.retryler]).toEqual([1, []]);
    return govde;
  };

  test.each<[string, string, string | null, string, string | null]>([
    ["gelen daha eski", "bedesten", YENI, "bedesten", ESKI],
    ["gelende not yok, arşivdekinde var", "bedesten", ESKI, "bedesten", null],
    ["arşivdeki mevzuat.gov.tr'den, Bedesten'inki daha eski", "mevzuat_gov", YENI, "bedesten", ESKI],
    ["arşivdeki mevzuat.gov.tr'den, Bedesten'inki aynı günlü", "mevzuat_gov", YENI, "bedesten", YENI],
    ["arşivdeki mevzuat.gov.tr'den, ikisinde de not yok", "mevzuat_gov", null, "bedesten", null],
    ["mevzuat.gov.tr'den gelen de daha eskiyse", "bedesten", YENI, "mevzuat_gov", ESKI],
  ])("%s: yazılmaz, alınma zamanı ilerlemez, ileti biter", async (_ad, kaynak, not, gelenKaynak, gelenNot) => {
    await isle(kaynak, html(not), { zaman: ILK });
    const once = [await belgeSatiri(KIMLIK), (await sicakBelgeGetir(ab, KIMLIK))?.metin, ab.gomulenler.length];
    expect(once[0]).toMatchObject({ kaynak, alinma_zamani: ILK.toISOString() });
    logSpy.mockClear();
    await isle(gelenKaynak, html(gelenNot, " Başka söz."));
    expect([await belgeSatiri(KIMLIK), (await sicakBelgeGetir(ab, KIMLIK))?.metin, ab.gomulenler.length]).toEqual(once);
    expect(tumGunluk().map((s) => JSON.parse(s) as Record<string, unknown>)).toEqual([{ zaman: expect.any(String), olay: "arsiv_kuyruk_eski_metin", kimlik: KIMLIK }]);
  });

  test.each<[string, string, string | null, string, string | null]>([
    ["gelen daha yeni", "bedesten", ESKI, "bedesten", YENI],
    ["arşivdeki mevzuat.gov.tr'den ama Bedesten'inki daha yeni", "mevzuat_gov", ESKI, "bedesten", YENI],
    ["aynı gün", "bedesten", ESKI, "bedesten", ESKI],
    ["ikisinde de not yok", "bedesten", null, "bedesten", null],
    ["aynı günlü metin mevzuat.gov.tr'den geliyor", "bedesten", ESKI, "mevzuat_gov", ESKI],
    ["ikisi de mevzuat.gov.tr'den, aynı gün", "mevzuat_gov", ESKI, "mevzuat_gov", ESKI],
  ])("%s: bugünkü gibi yazılır", async (_ad, kaynak, not, gelenKaynak, gelenNot) => {
    await isle(kaynak, html(not), { zaman: ILK });
    const { ham_sha256 } = await isle(gelenKaynak, html(gelenNot, " Başka söz.")) as { ham_sha256: string };
    expect(await belgeSatiri(KIMLIK)).toMatchObject({ kaynak: gelenKaynak, ham_sha256, alinma_zamani: ILETI_ZAMANI.toISOString(), indeks_durumu: "tamam" });
    expect((await sicakBelgeGetir(ab, KIMLIK))?.metin).toContain("Başka söz.");
  });

  test("arşive yalnız bu türlerde ve kayıt varsa bakılır; sorgular birincil anahtarı ve parça dizinini kullanır", async () => {
    const sorgular: string[] = [];
    const db = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (sorgular.push(sql), hedef.prepare(sql));
        const d = (hedef as unknown as Record<string | symbol, unknown>)[ad];
        return typeof d === "function" ? (d as (...a: unknown[]) => unknown).bind(hedef) : d;
      },
    });
    const baglam = { ...ab, env: baglamEnv(db) };
    /** `belgeYaz` ve `vektorle`nin sorguları değil, eski metin denetiminin okudukları. */
    const okunan = async (kaynak: string, metin: string, o: { kunye?: MevzuatKunye; zaman?: Date } = {}): Promise<string[]> => {
      sorgular.length = 0;
      await isle(kaynak, metin, { ...o, baglam });
      const yazim = sorgular.findIndex((s) => s.includes("is_durumu"));
      return sorgular.slice(0, yazim < 0 ? undefined : yazim);
    };
    const kayitSorgusu = expect.stringMatching(/^SELECT kaynak, ham_sha256 FROM belge WHERE kimlik = \?1$/);
    expect(await okunan("bedesten", html(YENI), { zaman: ILK })).toEqual([kayitSorgusu]); // kayıt yok: metin okunmaz
    const kayitli = await okunan("bedesten", html(ESKI));
    expect(kayitli).toEqual([kayitSorgusu, expect.stringContaining("FROM belge WHERE kimlik = ?1"), expect.stringContaining("FROM parca WHERE belge_kimlik = ?1")]);
    for (const s of kayitli) {
      const plan = (await DB.prepare(`EXPLAIN QUERY PLAN ${s}`).bind("a").all<{ detail: string }>()).results.map((r) => r.detail).join("\n");
      expect(plan).toMatch(/^SEARCH (belge|parca) USING /);
    }
    // Kanun, KHK ve CBK: arşive bakılmaz, daha eski görünen metin de bugünkü gibi yazılır.
    for (const [no, tur] of [["6098", "KANUN"], ["375", "KHK"], ["1", "CB_KARARNAME"]] as const) {
      const kunye = kanun(no, { kaynak: "bedesten", kimlik: `bedesten_mevzuat:k${no}`, tur });
      expect(await okunan("bedesten", html(YENI), { kunye, zaman: ILK })).toEqual([]);
      expect(await okunan("bedesten", html(ESKI), { kunye })).toEqual([]);
      expect((await sicakBelgeGetir(ab, belgeKimligi(kunye)))?.metin).toContain(ESKI);
    }
  });

  test("arşive bakılamazsa ileti yeniden denenir, hiçbir şey yazılmaz", async () => {
    await isle("bedesten", html(YENI), { zaman: ILK });
    const once = await belgeSatiri(KIMLIK);
    const db = new Proxy(DB, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => { if (sql.startsWith("SELECT kaynak, ham_sha256 FROM belge")) throw new Error("d1_patladi"); return hedef.prepare(sql); };
        const d = (hedef as unknown as Record<string | symbol, unknown>)[ad];
        return typeof d === "function" ? (d as (...a: unknown[]) => unknown).bind(hedef) : d;
      },
    });
    const baglam = { ...ab, env: baglamEnv(db) };
    const { govde } = await hamKoy("bedesten", YON.kimlik, html(ESKI), YON);
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), baglam.env, baglam);
    expect([m.ackSayisi, m.retryler.length]).toEqual([0, 1]);
    expect(await belgeSatiri(KIMLIK)).toEqual(once);
  });
});

describe("arsivKuyruguIsle: hata ve yeniden deneme (DLQ'ya giden yol)", () => {
  test("uc_denemeden_sonra_dlq: kalici hatada ack yok, her teslimatta retry (kuyruk 3 yeniden denemeden sonra DLQ'ya alir)", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    ab.gomme.hata = true; // gömme her seferinde düşer: kalıcı hata
    const gecikmeler: Array<number | undefined> = [];
    for (let deneme = 1; deneme <= 4; deneme++) {
      const m = ileti(govde, { attempts: deneme });
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi, `deneme ${deneme}`).toBe(0);
      expect(m.retryler, `deneme ${deneme}`).toHaveLength(1);
      gecikmeler.push(m.retryler[0]?.delaySeconds);
    }
    // Geri çekilme: gecikme saniye cinsinden, artan ve sınırlı.
    expect(gecikmeler.every((g) => typeof g === "number" && g > 0 && g <= 3600)).toBe(true);
    expect(gecikmeler[1]!).toBeGreaterThan(gecikmeler[0]!);
    // Belge FTS için D1'de kaldı (yarım kalan: vektör bekliyor); gece Cron'u onu yeniden kuyruğa atar.
    expect((await belgeSatiri(belgeKimligi(k)))?.indeks_durumu).toBe("vektor_bekliyor");
  });

  test("gecersiz_ileti_govdesi_fırlatmaz_retry_edilir_ve_D1ye_dokunmaz", async () => {
    const kotur = [
      ileti(null),
      ileti("metin"),
      ileti({}),
      ileti({ kaynak: "yargitay", kimlik: "", ham_sha256: "a".repeat(64), kunye: karar() }),
      ileti({ kaynak: "yargitay", kimlik: "yargitay:1", ham_sha256: "XYZ", kunye: karar() }),
      ileti({ kaynak: "yargitay", kimlik: "yargitay:1", ham_sha256: "a".repeat(64), kunye: { tip: "madde_dugumu" } }),
      // Geçerli bir `Sonuc` ama arşivlenemeyen tür (madde düğümü): `belgeYaz` künyesiz/desteklenmeyen belgeyi reddederdi.
      ileti({
        kaynak: "bedesten",
        kimlik: "yargitay:1",
        ham_sha256: "a".repeat(64),
        kunye: { tip: "madde_dugumu", madde_id: "m1", madde_no: "5", baslik: "Madde 5", cocuklar: [], validity_signal: null, bayatlik: null, consensus_signal: null },
      }),
      ileti({ kaynak: "yargitay", kimlik: "yargitay:1", ham_sha256: "a".repeat(64) }), // künye yok
      ileti({ kaynak: "yargitay", kimlik: "yargitay:1", ham_sha256: "a".repeat(64), kunye: karar(), tamlik: "belki" }),
      ileti({ islem: "vektorle", kimlik: 5 }),
      ileti({ islem: "bilinmeyen", kimlik: "x" }),
    ];
    await arsivKuyruguIsle(toplu(...kotur), env, ab);
    for (const m of kotur) {
      expect(m.ackSayisi).toBe(0);
      expect(m.retryler).toHaveLength(1);
    }
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>())!.n).toBe(0);
  });

  test("arsivlenemeyen_kunye_turu_ham_okunmadan_reddedilir", async () => {
    // Geçerli künye ama arşivlenemeyen tür (madde düğümü): R2 okunmaz, işlenmez, DLQ yoluna girer. (`belgeYaz` da reddederdi; erken ret R2 okumasını ve metin çıkarmayı boşa harcamaz.)
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    const madde = { tip: "madde_dugumu", madde_id: "m1", madde_no: "5", baslik: "Madde 5", cocuklar: [], validity_signal: null, bayatlik: null, consensus_signal: null };
    let okunan = 0;
    const sayanHam = new Proxy(env.HAM, {
      get: (hedef, ad) => (ad === "get" ? async (...a: [string]) => (okunan++, hedef.get(...a)) : Reflect.get(hedef, ad, hedef) instanceof Function ? (Reflect.get(hedef, ad, hedef) as (...x: unknown[]) => unknown).bind(hedef) : Reflect.get(hedef, ad, hedef)),
    });
    const sayanAb = sahteBaglam({ env: Object.create(env, { HAM: { value: sayanHam, enumerable: true } }) as Env });
    // Mülga mevzuat da arşive alınmaz (F5): üretici göndermez; yine de gelirse yazılmaz, DLQ'da görünür.
    for (const kunye of [madde, mulgaKunye("MULGA"), mulgaKunye("MULGA_KHK")]) {
      const m = ileti({ ...govde, kunye });
      await arsivKuyruguIsle(toplu(m), env, sayanAb);
      expect(okunan).toBe(0);
      expect(m.ackSayisi).toBe(0);
      expect(m.retryler).toHaveLength(1);
    }
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>())!.n).toBe(0);
  });

  test("ham_nesnesi_yoksa_retry", async () => {
    const k = karar();
    const m = ileti({ kaynak: "bedesten", kimlik: k.kimlik, ham_sha256: "b".repeat(64), kunye: k });
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(0);
    expect(m.retryler).toHaveLength(1);
  });

  test("desteklenmeyen_mime_retry", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, "\u0000\u0001ikili", k, { mime: "application/octet-stream" });
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.retryler).toHaveLength(1);
    expect(m.ackSayisi).toBe(0);
  });

  // Son inceleme R1 M-5 (denetçi kararı): kota/`sicak_tavan` durumunda ileti `ack + günlük`: yeniden denemek faydasız (kalıcı bayrak ya da dönem sonuna dek dolu sayaç; 3 yeniden deneme DLQ'ya düşer ve
  // DLQ'nun tüketicisi yoktur). Ham kopya R2'de yerinde kalır; belge bir sonraki canlı okumada yeniden kuyruğa girer.
  test("sicak_tavan_kotasi_dolunca_ack_gunluk_ve_hicbir_sey_yazilmaz_DLQya_dusmez", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES ('sicak_tavan', '{}', '2026-12-20T00:00:00.000Z')").run();
    logSpy.mockClear();
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(m.retryler).toHaveLength(0);
    expect(await belgeSatiri(belgeKimligi(k))).toBeNull();
    expect(olaylar("arsiv_kuyruk_kota")).toEqual([expect.objectContaining({ olay: "arsiv_kuyruk_kota", uyari: "sicak_tavan", deneme: 1 })]);
    expect(olaylar("arsiv_kuyruk_olu_mektup")).toEqual([]);
  });

  test("d1_yazma_kotasi_dolunca_da_ack_gunluk_son_teslimatta_bile_olu_mektup_olayi_yok", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)").bind(donemBasi("d1_yazilan_satir", SAAT), D1_YAZMA_TAVANI_AYLIK).run();
    for (const deneme of [1, 4]) {
      logSpy.mockClear();
      const m = ileti(govde, { attempts: deneme });
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi, `deneme ${deneme}`).toBe(1);
      expect(m.retryler, `deneme ${deneme}`).toHaveLength(0);
      expect(olaylar("arsiv_kuyruk_kota").map((o) => [o.uyari, o.deneme]), `deneme ${deneme}`).toEqual([["d1_yazma_kotasi", deneme]]);
      expect(olaylar("arsiv_kuyruk_olu_mektup"), `deneme ${deneme}`).toEqual([]);
    }
    expect(await belgeSatiri(belgeKimligi(k))).toBeNull();
  });

  test("toplu_yukleme_alt_tavaninda_dururken_okunan_karar_yine_arsive_yazilir", async () => {
    // Sayaç `korpus-aktar` ile ortaktır: o 45 milyonda uyur, okunan belge 47 milyona dek yazılır.
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', ?1, ?2)").bind(donemBasi("d1_yazilan_satir", SAAT), 45_000_000).run();
    logSpy.mockClear();
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(olaylar("arsiv_kuyruk_kota")).toEqual([]);
    expect(await belgeSatiri(belgeKimligi(k))).not.toBeNull();
  });

  test("vektor_tavani_dolarsa_belge_yalniz_fts_olur_ve_ileti_ack_edilir", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    await DB.prepare("INSERT INTO kota (kalem, donem_bas, kullanilan) VALUES ('vektor_saklanan', '1970-01-01T00:00:00.000Z', 290000)").run();
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1); // yeniden denemek faydasız: belge FTS'te bulunur
    expect((await belgeSatiri(belgeKimligi(k)))?.indeks_durumu).toBe("yalniz_fts");
  });
});

describe("arsivKuyruguIsle: gömme kotası (son inceleme R1 M-1)", () => {
  /** `gomme_parca_aylik` sayacını `ab.saat()`in (SAAT) dönemiyle tavana doldurur. */
  const gommeDoldur = (): Promise<unknown> =>
    DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('gomme_parca_aylik', ?1, ?2)").bind(donemBasi("gomme_parca_aylik", SAAT), GOMME_PARCA_TAVANI_AYLIK).run();

  test("okuma_iletisi_gomme_kotasi_doluysa_belge_yazilir_gomme_yok_ack_retry_yok_belge_vektor_bekliyor_kalir", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    await gommeDoldur();
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1); // yeniden denemek dönem sonuna dek faydasız: DLQ'ya düşmez
    expect(m.retryler).toEqual([]);
    const satir = await belgeSatiri(belgeKimligi(k));
    expect(satir).toMatchObject({ kaynak: "bedesten", indeks_durumu: "vektor_bekliyor" }); // FTS'te bulunur; `yalniz_fts` DEĞİL
    expect(ab.gomulenler).toEqual([]); // Workers AI çağrısı yapılmadı
    expect(ab.depo.kayitlar.size).toBe(0);
    expect(tumGunluk().some((l) => l.includes('"olay":"arsiv_kuyruk_isledi"') && l.includes('"vektor":"gomme_kotasi"'))).toBe(true);
    expect(tumGunluk().some((l) => l.includes('"olay":"arsiv_kuyruk_hata"'))).toBe(false);
  });

  test("vektor_iletisi_gomme_kotasi_doluysa_ack_edilir_belge_bekliyor_kalir_gece_taramasi_yeni_donemde_yeniden_dener", async () => {
    const k = karar();
    await yazBelge(ab, k, "Sentetik karar metni: kira alacağı.\n\nİkinci paragraf.", { vektorle: true });
    await gommeDoldur();
    const m = ileti({ islem: "vektorle", kimlik: belgeKimligi(k) });
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(m.retryler).toEqual([]);
    expect((await belgeSatiri(belgeKimligi(k)))?.indeks_durumu).toBe("vektor_bekliyor");
    expect(ab.gomulenler).toEqual([]);
    // Fatura günü: sayaç sıfırlanır, aynı ileti belgeyi tamamlar.
    const yeniDonem = sahteBaglam({ saat: () => new Date("2027-02-18T00:00:00.000Z") });
    const m2 = ileti({ islem: "vektorle", kimlik: belgeKimligi(k) });
    await arsivKuyruguIsle(toplu(m2), env, yeniDonem);
    expect(m2.ackSayisi).toBe(1);
    expect((await belgeSatiri(belgeKimligi(k)))?.indeks_durumu).toBe("tamam");
  });
});

describe("arsivKuyruguIsle: vektör iletisi (gece yeniden kuyruklama)", () => {
  test("vektorle_iletisi_bekleyen_belgeyi_tamamlar", async () => {
    const k = karar();
    await yazBelge(ab, k, "Sentetik karar metni: kira alacağı.\n\nİkinci paragraf.", { vektorle: true });
    expect((await belgeSatiri(belgeKimligi(k)))?.indeks_durumu).toBe("vektor_bekliyor");
    const m = ileti({ islem: "vektorle", kimlik: belgeKimligi(k) });
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect((await belgeSatiri(belgeKimligi(k)))?.indeks_durumu).toBe("tamam");
  });

  test("vektorle_hatasi_retry", async () => {
    const k = karar();
    await yazBelge(ab, k, "Sentetik karar metni.", { vektorle: true });
    ab.gomme.hata = true;
    const m = ileti({ islem: "vektorle", kimlik: belgeKimligi(k) });
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(0);
    expect(m.retryler).toHaveLength(1);
  });

  test("Vectorize yazma sınırı: geçici sınır kuyruk denemesi harcamaz; sürerse 5 belgelik parti en çok 6,25 dakika bekler ve hepsi retry edilir", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999999); // en uzun beklemeler
    const kimlikler: string[] = [];
    for (let i = 1; i <= 5; i++) kimlikler.push((await yazBelge(ab, karar({ kimlik: `yargitay:${i}`, esas_no: `2020/${i}`, karar_no: `2021/${i}` }), `Sentetik karar metni ${i}.`)).kimlik);
    const iletiler = () => kimlikler.map((kimlik) => ileti({ islem: "vektorle", kimlik }));

    ab.depo.upsertHatasi = true;
    const dusen = iletiler();
    await arsivKuyruguIsle(toplu(...dusen), env, ab);
    expect(dusen.map((m) => [m.ackSayisi, m.retryler.length])).toEqual(dusen.map(() => [0, 1]));
    expect(ab.beklemeler).toHaveLength(15);
    const bekleme = ab.beklemeler.reduce((t, ms) => t + ms, 0);
    expect(bekleme).toBeGreaterThan(5 * 60_000);
    expect(bekleme).toBeLessThanOrEqual(6.25 * 60_000); // tüketicinin duvar saati sınırı 15 dakikadır

    // Sınır ilk beklemede kalkar: beş belge de ilk teslimatta tamamlanır.
    ab.beklemeler.length = 0;
    ab.bekle = async () => void (ab.depo.upsertHatasi = false);
    const gecen = iletiler();
    await arsivKuyruguIsle(toplu(...gecen), env, ab);
    expect(gecen.map((m) => [m.ackSayisi, m.retryler.length])).toEqual(gecen.map(() => [1, 0]));
  });

  test("var_olmayan_belge_icin_vektorle_retry", async () => {
    const m = ileti({ islem: "vektorle", kimlik: "tr://kanun/9999999" });
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(0);
    expect(m.retryler).toHaveLength(1);
  });
});

// =============================================================================================================
// gece yeniden kuyruklama
// =============================================================================================================

describe("geceYenidenKuyrukla", () => {
  test("gece_vektor_bekleyenleri_kuyruklar", async () => {
    const a = karar({ kimlik: "yargitay:A", esas_no: "2020/1", karar_no: "2021/1" });
    const b = karar({ kimlik: "yargitay:B", esas_no: "2020/2", karar_no: "2021/2" });
    const c = karar({ kimlik: "yargitay:C", esas_no: "2020/3", karar_no: "2021/3" });
    const d = karar({ kimlik: "yargitay:D", esas_no: "2020/4", karar_no: "2021/4" });
    await yazBelge(ab, a, "Birinci sentetik karar metni.", { vektorle: true });
    await yazBelge(ab, b, "İkinci sentetik karar metni.", { vektorle: true });
    await yazBelge(ab, c, "Üçüncü sentetik karar metni.", { vektorle: false }); // yalniz_fts: kuyruğa girmez
    await yazBelge(ab, d, "Dördüncü sentetik karar metni.", { vektorle: true });
    await DB.prepare("UPDATE belge SET indeks_durumu = 'tamam' WHERE kimlik = ?1").bind(belgeKimligi(d)).run(); // tamam: kuyruğa girmez

    const kuyruk = new SahteKuyruk();
    const sayi = await geceYenidenKuyrukla(kuyrukOrtami(kuyruk), ab);

    expect(sayi).toBe(2);
    expect(kuyruk.gonderilen).toEqual([
      { islem: "vektorle", kimlik: belgeKimligi(a) },
      { islem: "vektorle", kimlik: belgeKimligi(b) },
    ]);
    // Kuyruktaki iletiler aynı tüketiciyle işlenince belgeler tamamlanır.
    await arsivKuyruguIsle(toplu(...kuyruk.gonderilen.map((g) => ileti(g))), env, ab);
    expect((await belgeSatiri(belgeKimligi(a)))?.indeks_durumu).toBe("tamam");
    expect((await belgeSatiri(belgeKimligi(b)))?.indeks_durumu).toBe("tamam");
    expect(await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab)).toBe(0);
  });

  test("bekleyen_yoksa_kuyruga_hic_dokunulmaz", async () => {
    const kuyruk = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(kuyruk), ab)).toBe(0);
    expect(kuyruk.topluBoyutlari).toEqual([]);
    // İmleç değişmediyse (boş tarama, imleç zaten 0/yok) D1'e hiçbir şey yazılmaz: her gece boş yere satır yazımı (ve `rows_written`) yok.
    expect(await imlecOku()).toBeNull();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(kuyruk), ab)).toBe(0);
    expect(await imlecOku()).toBeNull();
  });

  test("cok_sayida_bekleyen_100luk_topluluklarla_gonderilir", async () => {
    const stmts = Array.from({ length: 230 }, (_, i) =>
      DB.prepare(
        "INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, indeks_durumu, kokleyici) VALUES (?1, 'karar', 'yargitay', 'canli', '{}', 'tam', '2026-12-20T00:00:00.000Z', 'vektor_bekliyor', 'x')",
      ).bind(`k:${String(i).padStart(3, "0")}`),
    );
    await DB.batch(stmts);
    const kuyruk = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(kuyruk), ab)).toBe(230);
    expect(kuyruk.topluBoyutlari).toEqual([100, 100, 30]);
    expect(kuyruk.gonderilen[0]).toEqual({ islem: "vektorle", kimlik: "k:000" }); // en eski önce
    expect(kuyruk.gonderilen[229]).toEqual({ islem: "vektorle", kimlik: "k:229" });
  });

  test("kuyruk_gonderimi_dusarsa_hata_yayilir_ve_sayi_donmez", async () => {
    await yazBelge(ab, karar(), "Sentetik karar metni.", { vektorle: true });
    const kuyruk = new SahteKuyruk();
    kuyruk.sendHatasi = true;
    await expect(geceYenidenKuyrukla(kuyrukOrtami(kuyruk), ab)).rejects.toThrow();
  });

  // --- I-1: kalıcı başarısız belgeler taramayı tıkamaz (rowid imleci) ---------------------------------------------------------------------------------------------------

  const IMLEC = "gece_vektor_imleci";
  const imlecOku = async (): Promise<number | null> => {
    const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(IMLEC).first<{ deger_json: string }>();
    return s === null ? null : (JSON.parse(s.deger_json) as { rowid: number }).rowid;
  };
  /** Parçası olmayan (vektörleme HER ZAMAN `hata` dönen) `vektor_bekliyor` belgeler: kalıcı başarısızlık benzetimi. */
  async function basarisizBekleyenler(adet: number, tur: "karar" | "mevzuat" = "karar", onek = "bozuk"): Promise<void> {
    for (let bas = 0; bas < adet; bas += 250) {
      await DB.batch(
        Array.from({ length: Math.min(250, adet - bas) }, (_, i) =>
          DB.prepare(
            "INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, indeks_durumu, kokleyici) VALUES (?1, ?2, 'yargitay', 'canli', '{}', 'tam', '2026-12-20T00:00:00.000Z', 'vektor_bekliyor', 'x')",
          ).bind(`${onek}:${String(bas + i).padStart(4, "0")}`, tur),
        ),
      );
    }
  }

  test("gece_tarama_basarisiz_belgelerde_tikanmaz: 1000 kalıcı başarısız belgenin ardındaki sağlam belge ikinci gece kuyruğa girer", async () => {
    await basarisizBekleyenler(1000);
    const saglam = karar({ kimlik: "yargitay:SAGLAM", esas_no: "2020/9", karar_no: "2021/9" });
    await yazBelge(ab, saglam, "Sağlam sentetik karar metni: kira alacağı.", { vektorle: true });
    const saglamKimlik = belgeKimligi(saglam);

    // 1. gece: en eski 1000 (hepsi başarısız); sağlam belge 1001. sırada kaldı. İmleç 1000. satırın rowid'i.
    const k1 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(k1), ab)).toBe(1000);
    expect(k1.gonderilen[0]).toEqual({ islem: "vektorle", kimlik: "bozuk:0000" });
    expect(k1.gonderilen[999]).toEqual({ islem: "vektorle", kimlik: "bozuk:0999" });
    expect(k1.gonderilen.some((g) => g.islem === "vektorle" && g.kimlik === saglamKimlik)).toBe(false);
    const sonSatir = await DB.prepare("SELECT rowid AS r FROM belge WHERE kimlik = 'bozuk:0999'").first<{ r: number }>();
    expect(await imlecOku()).toBe(sonSatir!.r);

    // Başarısız belgeler tüketicide `hata` → retry (belge `vektor_bekliyor` KALIR); bir örnek.
    const bozukIleti = ileti(k1.gonderilen[0]);
    await arsivKuyruguIsle(toplu(bozukIleti), env, ab);
    expect(bozukIleti.retryler).toHaveLength(1);
    expect((await belgeSatiri("bozuk:0000"))?.indeks_durumu).toBe("vektor_bekliyor");

    // 2. gece: imlecin ardı = yalnız sağlam belge; <1000 satır → imleç başa sarar.
    const k2 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(k2), ab)).toBe(1);
    expect(k2.gonderilen).toEqual([{ islem: "vektorle", kimlik: saglamKimlik }]);
    expect(await imlecOku()).toBe(0);
    const m = ileti(k2.gonderilen[0]);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect((await belgeSatiri(saglamKimlik))?.indeks_durumu).toBe("tamam");

    // 3. gece: başa sarıldı → başarısız belgeler yeniden denenir (kalıcı hata yine de ilerlemeyi engellemez).
    const k3 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(k3), ab)).toBe(1000);
    expect(k3.gonderilen[0]).toEqual({ islem: "vektorle", kimlik: "bozuk:0000" });
  }, 60_000);

  test("gece_imleci_yalniz_tum_gonderimler_basardiktan_sonra_yazilir", async () => {
    await basarisizBekleyenler(1000);
    await yazBelge(ab, karar(), "Sentetik karar metni.", { vektorle: true }); // 1001. bekleyen: imleç anlamlı

    const dusen = new SahteKuyruk();
    dusen.sendHatasi = true;
    await expect(geceYenidenKuyrukla(kuyrukOrtami(dusen), ab)).rejects.toThrow();
    expect(await imlecOku()).toBeNull(); // hiç yazılmadı

    // Ortadaki toplu (3.) düşerse de imleç yazılmaz.
    const yarim = new SahteKuyruk();
    yarim.sendBatchHatasiSirasi = 3;
    await expect(geceYenidenKuyrukla(kuyrukOrtami(yarim), ab)).rejects.toThrow();
    expect(yarim.topluBoyutlari).toEqual([100, 100]);
    expect(await imlecOku()).toBeNull();

    // Düzelince aynı yerden (başından) gönderilir.
    const iyi = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(iyi), ab)).toBe(1000);
    expect(iyi.gonderilen[0]).toEqual({ islem: "vektorle", kimlik: "bozuk:0000" });
    expect(await imlecOku()).not.toBeNull();
  }, 60_000);

  test("gece_imleci_bozuksa_ya_da_eksikse_bastan_baslar", async () => {
    await yazBelge(ab, karar(), "Sentetik karar metni.", { vektorle: true });
    for (const bozuk of ["bozuk json", "{}", '{"rowid":"x"}', '{"rowid":-5}', '{"rowid":1.5}', "null"]) {
      await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2026-12-20T00:00:00.000Z') ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json").bind(IMLEC, bozuk).run();
      await DB.prepare("DELETE FROM is_durumu WHERE ad = 'gece_vektor_hatalari'").run(); // ek 7: aynı belge 3 geceden fazla denenmesin; bu test imleci sınar, sayacı değil
      const k = new SahteKuyruk();
      expect(await geceYenidenKuyrukla(kuyrukOrtami(k), ab), bozuk).toBe(1); // bozuk imleç yok sayılır: baştan taranır (satır, sonraki dolu sayfa yazımına kadar olduğu gibi kalır)
      expect(k.gonderilen, bozuk).toHaveLength(1);
    }
  });

  test("imlec_son_satirin_otesindeyse_bos_gece_gecer_ve_imlec_basa_sarar", async () => {
    await yazBelge(ab, karar(), "Sentetik karar metni.", { vektorle: true });
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, '{\"rowid\":999999}', '2026-12-20T00:00:00.000Z')").bind(IMLEC).run();
    const bos = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(bos), ab)).toBe(0);
    expect(bos.topluBoyutlari).toEqual([]); // kuyruğa hiç dokunulmadı
    expect(await imlecOku()).toBe(0);
    const ertesi = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(ertesi), ab)).toBe(1); // sarıldı: belge artık görülür
  });

  test("gece_imleci_guncelleme_zamani_istanbul_biciminde_yazilir_is_durumu_kuralina_uyar", async () => {
    // N-2: `is_durumu.guncelleme` öbür yazıcılarda (mevzuat tohumu, korpus, sıcak depo) `istanbulZamani` (+03:00); imleç satırı UTC (`Z`) yazıyordu.
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, '{\"rowid\":5}', '2026-12-20T00:00:00.000Z')").bind(IMLEC).run();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab)).toBe(0); // bekleyen yok → imleç 5 → 0 (değişti: yazılır)
    expect(await imlecOku()).toBe(0);
    const s = await DB.prepare("SELECT guncelleme FROM is_durumu WHERE ad = ?1").bind(IMLEC).first<{ guncelleme: string }>();
    expect(s?.guncelleme).toBe(istanbulZamani(SAAT));
    expect(s?.guncelleme).toBe("2027-01-20T15:00:00.000+03:00");
  });

  test("gece_tarama_sorgusu_kismi_dizinde_kalir_imlecin_gerisini_okumaz", async () => {
    // Çok sayıda `tamam` belge + imleçten sonra az bekleyen: sorgu kısmi dizinde aranır (tam tablo taraması / imlecin gerisini okuma yok).
    await DB.batch(
      Array.from({ length: 400 }, (_, i) =>
        DB.prepare("INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, indeks_durumu, kokleyici) VALUES (?1, 'karar', 'yargitay', 'canli', '{}', 'tam', '2026-12-20T00:00:00.000Z', 'tamam', 'x')").bind(`t:${i}`),
      ),
    );
    await basarisizBekleyenler(30);
    const ilk = await DB.prepare("SELECT rowid AS r FROM belge WHERE kimlik = 'bozuk:0010'").first<{ r: number }>();
    const plan = await DB.prepare(`EXPLAIN QUERY PLAN ${GECE_TARAMA_SQL}`).bind(ilk!.r, 1000).all<{ detail: string }>();
    const ayrinti = plan.results.map((r) => r.detail).join(" | ");
    expect(ayrinti).toMatch(/SEARCH belge USING (COVERING )?INDEX belge_vektor_bekliyor/);
    expect(ayrinti).toMatch(/rowid>\?/); // imleç koşulu dizin aramasının parçası (süzgeç değil)
    expect(ayrinti).not.toMatch(/SCAN belge/);
    const sonuc = await DB.prepare(GECE_TARAMA_SQL).bind(ilk!.r, 1000).all<{ r: number; kimlik: string }>();
    expect(sonuc.results.map((s) => s.kimlik)[0]).toBe("bozuk:0011"); // imleçten SONRAKİ ilk satır
    expect(sonuc.results).toHaveLength(19);
    expect(sonuc.meta.rows_read).toBeLessThan(45); // 430 satırlık tablo taranmadı
  });

  // --- Tur 6 B6: gecenin payında önce kanun metinleri -----------------------------------------------------------------------------------------------------------------------

  /** Bir gecede kuyruğa giren belge kimlikleri. */
  const gece = async (): Promise<string[]> => {
    const k = new SahteKuyruk();
    const adet = await geceYenidenKuyrukla(kuyrukOrtami(k), ab);
    const kimlikler = k.gonderilen.map((g) => (g as { kimlik: string }).kimlik);
    expect(kimlikler.length).toBe(adet);
    return kimlikler;
  };
  const rowid = async (kimlik: string): Promise<number> => (await DB.prepare("SELECT rowid AS r FROM belge WHERE kimlik = ?1").bind(kimlik).first<{ r: number }>())!.r;

  test("gece_payi_once_bekleyen_mevzuata_kalani_imlecli_taramaya_gider_tavan_degismez", async () => {
    await basarisizBekleyenler(1000);
    await basarisizBekleyenler(3, "mevzuat", "kanun"); // en son yüklendi: rowid sırasında bütün kararların arkasında
    const birinci = await gece();
    expect(birinci).toHaveLength(1000); // gecelik tavan aynı
    expect(birinci.slice(0, 4)).toEqual(["kanun:0000", "kanun:0001", "kanun:0002", "bozuk:0000"]);
    expect(birinci.at(-1)).toBe("bozuk:0996");
    expect(await imlecOku()).toBe(await rowid("bozuk:0996")); // imleci yalnız imleçli tarama ilerletir; dolu sayfa kalan paya (997) göre

    // Kanunlar hâlâ bekliyor: ikinci gece de öndeler, taramada ikinci kez gelmezler; eksik sayfa imleci başa sarar.
    expect(await gece()).toEqual(["kanun:0000", "kanun:0001", "kanun:0002", "bozuk:0997", "bozuk:0998", "bozuk:0999"]);
    expect(await imlecOku()).toBe(0);
  }, 60_000);

  test("mevzuat_payin_tamamini_doldurursa_imlec_yerinde_durur_basa_sarmaz", async () => {
    await basarisizBekleyenler(5);
    await basarisizBekleyenler(1001, "mevzuat", "kanun");
    const imlec = await rowid("bozuk:0002");
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2026-12-20T00:00:00.000Z')").bind(IMLEC, JSON.stringify({ rowid: imlec })).run();
    const kimlikler = await gece();
    expect([kimlikler.length, kimlikler[0], kimlikler.at(-1)]).toEqual([1000, "kanun:0000", "kanun:0999"]);
    expect(await imlecOku()).toBe(imlec);
  }, 60_000);

  test("surekli_basarisiz_mevzuat_payi_yemez_uc_geceden_sonra_atlanir", async () => {
    await basarisizBekleyenler(1000, "mevzuat", "bozuk-kanun");
    await basarisizBekleyenler(1, "mevzuat", "saglam-kanun");
    await basarisizBekleyenler(1);
    for (let i = 1; i <= 3; i++) expect((await gece()).at(-1), `gece ${i}`).toBe("bozuk-kanun:0999"); // pay dolu: ardındaki kanun ve karar bekler
    expect(await gece()).toEqual(["bozuk:0000"]); // 4. gece: bin kanunun hakkı bitti, atlanana geçtiler; pay taramaya kaldı
    expect(await gece()).toEqual(["saglam-kanun:0000", "bozuk:0000"]); // 5. gece: atlananlar mevzuat sayfasına hiç girmez, ardındaki kanun sıra bulur
  }, 120_000);

  test("gece_mevzuat_sorgusu_kismi_dizinde_kalir", async () => {
    await DB.batch(
      Array.from({ length: 400 }, (_, i) =>
        DB.prepare("INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, indeks_durumu, kokleyici) VALUES (?1, 'mevzuat', 'x', 'canli', '{}', 'tam', '2026-12-20T00:00:00.000Z', 'tamam', 'x')").bind(`t:${i}`),
      ),
    );
    await basarisizBekleyenler(30);
    await basarisizBekleyenler(3, "mevzuat", "kanun");
    const plan = await DB.prepare(`EXPLAIN QUERY PLAN ${GECE_MEVZUAT_SQL}`).bind("[]", 1000).all<{ detail: string }>();
    expect(plan.results.map((r) => r.detail).join(" | ")).toMatch(/SEARCH belge USING INDEX belge_vektor_bekliyor/);
    const sonuc = await DB.prepare(GECE_MEVZUAT_SQL).bind(JSON.stringify(["kanun:0001"]), 1000).all<{ kimlik: string }>();
    expect(sonuc.results.map((s) => s.kimlik)).toEqual(["kanun:0000", "kanun:0002"]);
    expect(sonuc.meta.rows_read).toBeLessThan(2 * 33); // yalnız 33 bekleyen; 400 `tamam` belge okunmaz
  });

  // --- Görev 12a ek 7 (Görev 10 N-4): belge başına başarısızlık sayacı ---------------------------------------------------------------------------------------------------

  const HATA_SATIRI = "gece_vektor_hatalari";
  const hataKaydi = async (): Promise<{ sayac: Record<string, number>; atlanan: string[] } | null> => {
    const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(HATA_SATIRI).first<{ deger_json: string }>();
    return s === null ? null : (JSON.parse(s.deger_json) as { sayac: Record<string, number>; atlanan: string[] });
  };
  const olaylar = (log: MockInstance, olay: string): Array<Record<string, unknown>> =>
    log.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>).filter((o) => o.olay === olay);

  test("kalici_basarisiz_belge_uc_gece_denenir_dorduncu_gece_atlanir_uyari_ve_kalici_kayit", async () => {
    await basarisizBekleyenler(1); // parçası yok: vektörleme HER ZAMAN hata (kalıcı başarısız)
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const saglam = karar({ kimlik: "yargitay:SAGLAM12", esas_no: "2020/12", karar_no: "2021/12" });
    await yazBelge(ab, saglam, "Sağlam sentetik karar metni: kira alacağı.", { vektorle: true });

    // Geceler 1-3: ikisi de kuyruğa girer (bozuk belge hâlâ bekliyor: sayaç 1, 2, 3). Sağlam belge ilk gece tamamlanır.
    const gece1 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(gece1), ab)).toBe(2);
    await arsivKuyruguIsle(toplu(...gece1.gonderilen.map((g) => ileti(g))), env, ab);
    expect((await belgeSatiri(belgeKimligi(saglam)))?.indeks_durumu).toBe("tamam");
    expect((await hataKaydi())?.sayac).toEqual({ "bozuk:0000": 1, [belgeKimligi(saglam)]: 1 });

    for (const beklenenSayac of [2, 3]) {
      const k = new SahteKuyruk();
      expect(await geceYenidenKuyrukla(kuyrukOrtami(k), ab), `sayaç ${beklenenSayac}`).toBe(1);
      expect(k.gonderilen).toEqual([{ islem: "vektorle", kimlik: "bozuk:0000" }]);
      // Tamamlanan belgenin sayacı temizlenir; yalnız hâlâ bekleyenin sayacı kalır.
      expect((await hataKaydi())?.sayac).toEqual({ "bozuk:0000": beklenenSayac });
    }

    // 4. gece: eşik (3 deneme) doldu: kuyruğa GİRMEZ, atlanır; uyarı yazılır, kimlik kalıcı kayda geçer.
    const gece4 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(gece4), ab)).toBe(0);
    expect(gece4.topluBoyutlari).toEqual([]); // kuyruğa hiç dokunulmadı
    expect(olaylar(log, "gece_vektor_belge_atlandi")).toEqual([expect.objectContaining({ olay: "gece_vektor_belge_atlandi", kimlik: "bozuk:0000", deneme: 3 })]);
    expect(await hataKaydi()).toEqual({ sayac: {}, atlanan: ["bozuk:0000"] });

    // 5. ve sonraki geceler: atlanan belge yeniden teslim EDİLMEZ; kayıt değişmediğinden D1'e yazım da yok.
    const IZ = "2000-01-01T00:00:00.000+03:00"; // yazım izleyici: satır yeniden yazılırsa `guncelleme` değişir (SAAT sabit olduğundan)
    await DB.prepare("UPDATE is_durumu SET guncelleme = ?2 WHERE ad = ?1").bind(HATA_SATIRI, IZ).run();
    for (let gece = 5; gece <= 8; gece++) {
      const k = new SahteKuyruk();
      expect(await geceYenidenKuyrukla(kuyrukOrtami(k), ab), `gece ${gece}`).toBe(0);
      expect(k.gonderilen).toEqual([]);
    }
    expect((await DB.prepare("SELECT guncelleme FROM is_durumu WHERE ad = ?1").bind(HATA_SATIRI).first<{ guncelleme: string }>())!.guncelleme).toBe(IZ);
    expect(olaylar(log, "gece_vektor_belge_atlandi")).toHaveLength(1); // uyarı yalnız atlandığı gece (kayıt zaten kalıcı)
    log.mockRestore();
  });

  test("sayac_yalniz_tum_gonderimler_basardiktan_sonra_artar", async () => {
    await basarisizBekleyenler(1);
    const dusen = new SahteKuyruk();
    dusen.sendHatasi = true;
    for (let i = 0; i < 5; i++) await expect(geceYenidenKuyrukla(kuyrukOrtami(dusen), ab)).rejects.toThrow();
    expect(await hataKaydi()).toBeNull(); // gönderim düşen geceler deneme sayılmaz
    const iyi = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(iyi), ab)).toBe(1);
    expect((await hataKaydi())?.sayac).toEqual({ "bozuk:0000": 1 });
  });

  test("atlanan_belge_cozulunce_kalici_kayittan_duser_sayac_ve_atlanan_sinirlidir", async () => {
    await basarisizBekleyenler(1);
    for (let i = 0; i < 3; i++) await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab);
    await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab);
    expect((await hataKaydi())?.atlanan).toEqual(["bozuk:0000"]);
    // Operatör belgeyi düzeltti (vektörsüz bırakıldı): artık bekleyen değil → kayıttan düşer.
    await DB.prepare("UPDATE belge SET indeks_durumu = 'yalniz_fts' WHERE kimlik = 'bozuk:0000'").run();
    await basarisizBekleyenler(0);
    await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab);
    expect(await hataKaydi()).toEqual({ sayac: {}, atlanan: [] });
  });

  test("hata_kaydi_bozuksa_sifirdan_baslar_ve_belgeler_kuyruga_girer", async () => {
    await basarisizBekleyenler(2);
    for (const bozuk of ["bozuk json", "null", "[]", '{"sayac":5}', '{"sayac":{"bozuk:0000":"x"},"atlanan":[1]}', '{"sayac":{"bozuk:0000":-3},"atlanan":"x"}']) {
      await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2026-12-20T00:00:00.000Z') ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json").bind(HATA_SATIRI, bozuk).run();
      await DB.prepare("DELETE FROM is_durumu WHERE ad = ?1").bind(IMLEC).run();
      const k = new SahteKuyruk();
      expect(await geceYenidenKuyrukla(kuyrukOrtami(k), ab), bozuk).toBe(2); // bozuk kayıt yok sayılır (atlama yalnız geçerli kayıtla olur)
    }
  });

  test("atlanan_listesi_sinirlidir_en_eskiler_duser_en_yeniler_kalir", async () => {
    await basarisizBekleyenler(1100); // sayfa 1: 1000, sayfa 2: 100 (<1000: imleç başa sarar) → her belge iki geceden birinde görülür
    for (let gece = 1; gece <= 8; gece++) await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab);
    const k = await hataKaydi();
    expect(k!.atlanan).toHaveLength(GECE_ATLANAN_AZAMI);
    expect(k!.atlanan).not.toContain("bozuk:0000"); // en eski düştü (sınır)
    expect(k!.atlanan).toContain("bozuk:1099"); // en yenisi kayıtlı
    expect(k!.atlanan.every((x) => /^bozuk:\d{4}$/.test(x))).toBe(true);
  }, 60_000);

  test("sayac_sinirlidir_bu_gece_dokunulmayanlar_once_duser", async () => {
    await basarisizBekleyenler(2100); // hepsi bekliyor
    // Kayıtlı sayaç: hepsi 1. Gece 1 yalnız ilk 1000'e dokunur (+1); sayaç 2100 > sınır → dokunulmayan 1100'ün en eskileri düşer.
    const sayac = Object.fromEntries(Array.from({ length: 2100 }, (_, i) => [`bozuk:${String(i).padStart(4, "0")}`, 1]));
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2026-12-20T00:00:00.000+03:00')").bind(HATA_SATIRI, JSON.stringify({ sayac, atlanan: [] })).run();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab)).toBe(1000);
    const k = (await hataKaydi())!;
    expect(Object.keys(k.sayac)).toHaveLength(GECE_SAYAC_AZAMI);
    for (let i = 0; i < 1000; i++) expect(k.sayac[`bozuk:${String(i).padStart(4, "0")}`]).toBe(2); // bu gece dokunulanlar (+1) KORUNDU
    expect(k.sayac["bozuk:2099"]).toBe(1); // dokunulmayanların en yenisi kaldı
    expect(k.sayac["bozuk:1000"]).toBeUndefined(); // dokunulmayanların en eskisi düştü
  }, 60_000);

  // --- R1 M-1: gömme kotası doluyken gece taraması belgeleri kuyruğa atmaz ve deneme hakkı yakmaz ---------------------------------------------------------------------------------------------------

  const gommeKur = (kullanilan: number): Promise<unknown> =>
    DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('gomme_parca_aylik', ?1, ?2)").bind(donemBasi("gomme_parca_aylik", SAAT), kullanilan).run();

  test("gomme_kotasi_doluysa_gece_hicbir_belgeyi_kuyruga_atmaz_sayac_ve_imlec_degismez_sabit_olay_yazilir", async () => {
    const a = karar({ kimlik: "yargitay:GOMME1", esas_no: "2020/1", karar_no: "2021/1" });
    await yazBelge(ab, a, "Birinci sentetik karar metni.", { vektorle: true });
    await gommeKur(GOMME_PARCA_TAVANI_AYLIK);
    const kuyruk = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(kuyruk), ab)).toBe("kota:gomme_parca_aylik");
    expect(kuyruk.gonderilen).toEqual([]);
    expect(kuyruk.topluBoyutlari).toEqual([]);
    expect(await hataKaydi()).toBeNull(); // deneme sayacı artmadı: belge `GECE_DENEME_ESIGI` sonunda kalıcı atlanmaz
    expect(await imlecOku()).toBeNull();
    expect(olaylar(logSpy, "gece_yeniden_kuyruk_atlandi")).toEqual([expect.objectContaining({ neden: "gomme_kotasi", kullanilan: GOMME_PARCA_TAVANI_AYLIK, tavan: GOMME_PARCA_TAVANI_AYLIK })]);
    expect(olaylar(logSpy, "gece_yeniden_kuyruk")).toEqual([]); // tarama hiç çalışmadı
    // Kota gevşeyince (bir yer var) aynı belge normal kuyruğa girer ve sayaç şimdi 1 olur.
    await gommeKur(GOMME_PARCA_TAVANI_AYLIK - 1);
    const kuyruk2 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(kuyruk2), ab)).toBe(1);
    expect((await hataKaydi())?.sayac).toEqual({ [belgeKimligi(a)]: 1 });
  });

  test("yeni_donemde_gece_taramasi_yeniden_calisir", async () => {
    const a = karar({ kimlik: "yargitay:GOMME2", esas_no: "2020/2", karar_no: "2021/2" });
    await yazBelge(ab, a, "İkinci sentetik karar metni.", { vektorle: true });
    await gommeKur(GOMME_PARCA_TAVANI_AYLIK);
    const yeniDonem = sahteBaglam({ saat: () => new Date("2027-02-18T03:30:00.000Z") });
    const kuyruk = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(kuyruk), yeniDonem)).toBe(1); // dönem geçti: sayaç sıfır görünür
    expect(kuyruk.gonderilen).toEqual([{ islem: "vektorle", kimlik: belgeKimligi(a) }]);
  });

  test("gomme_sayaci_okunamazsa_gece_taramasi_durmaz_asil_koruma_vektorle_nin_ayirmasidir", async () => {
    const a = karar({ kimlik: "yargitay:GOMME3", esas_no: "2020/3", karar_no: "2021/3" });
    await yazBelge(ab, a, "Üçüncü sentetik karar metni.", { vektorle: true });
    const { db } = hataliDb(env.ARSIV_SICAK, /SELECT kalem, donem_bas, kullanilan FROM kota/);
    const bozuk = sahteBaglam({ env: Object.create(env, { ARSIV_SICAK: { value: db, enumerable: true } }) as Env });
    const kuyruk = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(kuyruk, { ARSIV_SICAK: db }), bozuk)).toBe(1);
  });
});

// =============================================================================================================
// zamanlanmış işleyici: cron ayrımı
// =============================================================================================================

describe("geceHatalariniSifirla (12a M7: atlananlar kalıcıdır, elle sıfırlanır)", () => {
  const satirSayisi = async (): Promise<number> => (await DB.prepare("SELECT COUNT(*) AS n FROM is_durumu WHERE ad = ?1").bind(GECE_HATALARI_ADI).first<{ n: number }>())!.n;

  test("kayıt yoksa 0; varsa atlanan sayısını döner ve kaydı siler; sıfırlanan belge yeniden kuyruğa alınır", async () => {
    expect(await geceHatalariniSifirla(ab)).toBe(0);
    const a = karar({ kimlik: "yargitay:SIF1", esas_no: "2020/11", karar_no: "2021/11" });
    await yazBelge(ab, a, "Sıfırlama sınaması için sentetik karar metni.", { vektorle: true });
    const kimlik = belgeKimligi(a);
    // Eşiği aşmış (atlanan) belge: kuyruğa alınmaz.
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3)").bind(GECE_HATALARI_ADI, JSON.stringify({ sayac: {}, atlanan: [kimlik] }), "2026-12-20T09:00:00.000+03:00").run();
    const k1 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(k1), ab)).toBe(0);
    expect(k1.gonderilen).toEqual([]);

    expect(await geceHatalariniSifirla(ab)).toBe(1);
    expect(await satirSayisi()).toBe(0);
    expect(olaylar("gece_vektor_hatalari_sifirlandi")).toEqual([expect.objectContaining({ atlanan: 1, sayac: 0 })]);
    expect(await geceHatalariniSifirla(ab)).toBe(0); // ikinci çağrı: kayıt yok

    await DB.prepare("DELETE FROM is_durumu WHERE ad = 'gece_vektor_imleci'").run();
    const k2 = new SahteKuyruk();
    expect(await geceYenidenKuyrukla(kuyrukOrtami(k2), ab)).toBe(1); // sıfırlandı: belge yeniden denenir
    expect(k2.gonderilen).toEqual([{ islem: "vektorle", kimlik }]);
  });
});

describe("zamanlanmis: cron ifadesine göre ayrılır", () => {
  const denetleyici = (cron: string): ScheduledController => ({ cron, scheduledTime: Date.UTC(2026, 11, 20, 0, 30), type: "scheduled", noRetry: () => undefined }) as unknown as ScheduledController;
  const baglam = () => {
    const bekleyenler: Promise<unknown>[] = [];
    return { ctx: { waitUntil: (s: Promise<unknown>) => void bekleyenler.push(s), passThroughOnException: () => undefined } as unknown as ExecutionContext, bekleyenler };
  };

  test("gece_cron_30_0_vektor_bekleyenleri_kuyruklar_kanaryaya_gitmez", async () => {
    const k = karar();
    await yazBelge(ab, k, "Sentetik karar metni.", { vektorle: true });
    const kuyruk = new SahteKuyruk();
    const geceEnv = kuyrukOrtami(kuyruk);
    const bekci = sahteBekci({ "resmi_gazete/fihrist": hata("baglanti_kesildi") });
    const { ctx, bekleyenler } = baglam();
    await zamanlanmisKur({ manifestler: aktifJson as never, bekci: bekci.ucu, arsiv: sahteBaglam({ env: geceEnv }) })(denetleyici("30 0 * * *"), geceEnv, ctx);
    expect(bekleyenler).toHaveLength(1);
    await bekleyenler[0];
    // Gece takibi, sonra kaynak nöbeti (yanıtsız kalan her kanun için tek künye araması); hiçbir kaynağın kanaryası koşmaz.
    const kanunSayisi = dayanilanKanunlar(kurallarJson as never, surelerJson as never).size;
    expect(kanunSayisi).toBeGreaterThan(0);
    expect(bekci.cagrilar).toEqual(["resmi_gazete/fihrist", ...Array<string>(kanunSayisi).fill("bedesten/mevzuat_ara")]);
    expect(kuyruk.gonderilen).toEqual([{ islem: "vektorle", kimlik: belgeKimligi(k) }]);
    // Günlük: kimlik/sayı; belge metni yok.
    expect(tumGunluk().join("\n")).not.toContain("Sentetik karar metni");
  });

  test("gece_adimi_hata_verirse_zamanlanmis_dusmez_ve_sabit_satir_yazar", async () => {
    await yazBelge(ab, karar(), "Sentetik karar metni.", { vektorle: true });
    const kuyruk = new SahteKuyruk();
    kuyruk.sendHatasi = true;
    const geceEnv = kuyrukOrtami(kuyruk);
    const { ctx, bekleyenler } = baglam();
    // Bekçi dikişi şart: kaynaklar açıkken gece adımı takibi de çalıştırır, dikişsiz çağrı gerçek bekçiye giderdi.
    await zamanlanmisKur({ manifestler: aktifJson as never, bekci: sahteBekci({ "resmi_gazete/fihrist": hata("baglanti_kesildi") }).ucu, arsiv: sahteBaglam({ env: geceEnv }) })(denetleyici("30 0 * * *"), geceEnv, ctx);
    await expect(bekleyenler[0]).resolves.toBeUndefined();
    expect(tumGunluk().some((s) => s.includes("gece_yeniden_kuyruk_hatasi"))).toBe(true);
  });

  test("taninmayan_cron_kanaryaya_duser_gece_adimini_calistirmaz", async () => {
    // Eski tek-cron davranışı (`wrangler dev --test-scheduled`, elle tetikleme): tanınmayan ifade kanaryayı çalıştırır; sessizce hiçbir şey yapmaz, gece adımına da GİRMEZ (M-7 D).
    await yazBelge(ab, karar(), "Sentetik karar metni.", { vektorle: true });
    for (const cron of ["0 12 * * *", "*/5 * * * *", "30 0 * * 1", ""]) {
      const kuyruk = new SahteKuyruk();
      const geceEnv = kuyrukOrtami(kuyruk);
      const bekci = sahteBekci({});
      const { ctx, bekleyenler } = baglam();
      await zamanlanmisKur({ manifestler: aktifJson as never, bekci: bekci.ucu, arsiv: sahteBaglam({ env: geceEnv }) })(denetleyici(cron), geceEnv, ctx);
      expect(bekleyenler, cron).toHaveLength(1);
      await bekleyenler[0];
      expect(bekci.cagrilar.length, cron).toBeGreaterThan(0); // kanarya her aktif kaynağı yokladı
      expect(bekci.cagrilar.every((c) => c.endsWith("/kanarya")), cron).toBe(true);
      expect(kuyruk.gonderilen, cron).toEqual([]); // gece adımı çalışmadı
    }
  });

  test("kanarya_cronu_gece_adimini_calistirmaz", async () => {
    const kuyruk = new SahteKuyruk();
    const geceEnv = kuyrukOrtami(kuyruk);
    await yazBelge(ab, karar(), "Sentetik karar metni.", { vektorle: true });
    const { ctx, bekleyenler } = baglam();
    await zamanlanmisKur({ manifestler: { kaynaklar: {} }, arsiv: sahteBaglam({ env: geceEnv }) })(denetleyici("17 6 * * *"), geceEnv, ctx);
    await bekleyenler[0];
    expect(kuyruk.gonderilen).toEqual([]);
  });
});

// =============================================================================================================
// kaynağa göre metin çıkarma (I-2) ve kalan boşluklar (M-7)
// =============================================================================================================

/** Bu ham bayt kaynak/kimlik/özet anahtarıyla R2'ye yazılır; metin ve künye iletide yoktur. */
async function hamKoyBayt(kaynak: string, kimlik: string, bayt: Uint8Array, kunye: Sonuc, mime: string, tamlik?: "tam" | "kismi") {
  const sha = await sha256Hex(bayt);
  const b: Belge = { kunye: null, mime, metin: "ADAPTÖRÜN-METNİ-KULLANILMAMALI", ham_sha256: sha, ham_b64: b64(bayt), uyarilar: [] };
  expect(await hamYaz(env, kaynak, kimlik, b)).not.toBeNull();
  const govde: ArsivMesaji = { kaynak, kimlik, ham_sha256: sha, kunye, ...(tamlik === undefined ? {} : { tamlik }) };
  return { govde, sha };
}

/** `HAM.get` çağrılarını sayan arşiv bağlamı (erken ret: R2'ye hiç gidilmediğini göstermek için). */
function sayanBaglam(): { ab: SahteBaglam; okunan: () => number } {
  let okunan = 0;
  const sayanHam = new Proxy(env.HAM, {
    get: (hedef, ad) => (ad === "get" ? async (...a: [string]) => (okunan++, hedef.get(...a)) : Reflect.get(hedef, ad, hedef) instanceof Function ? (Reflect.get(hedef, ad, hedef) as (...x: unknown[]) => unknown).bind(hedef) : Reflect.get(hedef, ad, hedef)),
  });
  return { ab: sahteBaglam({ env: Object.create(env, { HAM: { value: sayanHam, enumerable: true } }) as Env }), okunan: () => okunan };
}

/** Günlükteki (JSON) satırlardan `olay` adı eşleşenler. */
const olaylar = (ad: string): Array<Record<string, unknown>> =>
  [logSpy, errSpy].flatMap((s) => s.mock.calls.map((c) => String(c[0]))).flatMap((satir) => {
    try {
      const j = JSON.parse(satir) as Record<string, unknown>;
      return j.olay === ad ? [j] : [];
    } catch {
      return [];
    }
  });

describe("arsivKuyruguIsle: metin kaynağa göre çıkarılır (I-2)", () => {
  test("aym_hamdan_metin_canli_yolla_ayni_cikar_ve_mojibake_denetimi_uygulanmaz", async () => {
    // Canlı AYM yolu `icerik` dizgisini bayt çözmeden `htmlMetne`'ye verir (`baytlariCoz`/mojibake yok). ≥ 200 harfte %0,5'ten çok `Ã` içeren bir karar canlıda geçer; `baytlariCoz`'dan geçseydi
    // tüketicide kalıcı `kodlama` hatası (DLQ) olurdu.
    const icerik = `<p>${"Ã".repeat(8)} ${"sentetik gerekçe metni ".repeat(30)}</p>`;
    const bayt = new TextEncoder().encode(icerik);
    expect(() => baytlariCoz(bayt, null)).toThrow(); // ön koşul: MIME'a bakan tek bir çıkarım bunu reddederdi
    const k = karar({ kimlik: "aym:BB/2019/777", esas_no: "2019/777", karar_no: "2022/1" });
    const { govde } = await hamKoyBayt("aym", k.kimlik, bayt, k, "text/html");
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(m.retryler).toEqual([]);
    const sicak = await sicakBelgeGetir(ab, belgeKimligi(k));
    expect(sicak?.metin).toContain("ÃÃÃÃÃÃÃÃ");
    expect(sicak?.metin).toContain("sentetik gerekçe metni");
    expect(sicak?.metin).toBe(icerikMetni(icerik)); // adaptörün kendi işlevi
  });

  test("aym_ve_mevzuat_gov_yalniz_text_html_kabul_eder_baska_tur_retry", async () => {
    for (const kaynak of ["aym", "mevzuat_gov"]) {
      const k = karar({ kimlik: `${kaynak}:1`, esas_no: "2020/1", karar_no: "2021/1" });
      const { govde } = await hamKoyBayt(kaynak, k.kimlik, new TextEncoder().encode("Düz metin gövdesi: sentetik gerekçe."), k, "text/plain");
      const m = ileti(govde);
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi, kaynak).toBe(0);
      expect(m.retryler, kaynak).toHaveLength(1);
      expect(await belgeSatiri(belgeKimligi(k)), kaynak).toBeNull();
    }
    expect(olaylar("arsiv_kuyruk_hata").map((o) => o.sebep)).toEqual(["adaptor:ayristirma", "adaptor:ayristirma"]);
  });

  test("cikaricisi_olmayan_kaynak_metin_uydurmadan_ack_edilir_ve_hicbir_sey_yazilmaz", async () => {
    // `yargitay`: kapalı kaynak (TS adaptörü yok). `kvkk`: `ham_saklama: false`, ham yazılmaz. Diğerleri: bilinmeyen/yapay adlar (Object.prototype anahtarları dahil).
    for (const kaynak of ["yargitay", "kvkk", "bilinmeyen_kaynak", "constructor", "toString", "BÜYÜK/ad"]) {
      const sayan = sayanBaglam();
      const k = karar({ kimlik: "x:1", esas_no: "2020/1", karar_no: "2021/1" });
      const m = ileti({ kaynak, kimlik: k.kimlik, ham_sha256: "d".repeat(64), kunye: k });
      await arsivKuyruguIsle(toplu(m), env, sayan.ab);
      expect(m.ackSayisi, kaynak).toBe(1); // yeniden denemek faydasız
      expect(m.retryler, kaynak).toEqual([]);
      expect(sayan.okunan(), kaynak).toBe(0); // R2'ye bile gidilmedi
      expect(await belgeSatiri(belgeKimligi(k)), kaynak).toBeNull();
    }
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge").first<{ n: number }>())!.n).toBe(0);
    // Olay: kimlik + (güvenli biçimdeyse) kaynak adı; metin/künye yok.
    expect(olaylar("arsiv_kuyruk_kaynak_desteklenmiyor").map((o) => [o.kaynak, o.kimlik, o.deneme])).toEqual([
      ["yargitay", "x:1", 1],
      ["kvkk", "x:1", 1],
      ["bilinmeyen_kaynak", "x:1", 1],
      ["constructor", "x:1", 1],
      [null, "x:1", 1], // "toString" / "BÜYÜK/ad": büyük harf içeren ad güvenli biçimde değil, günlüğe yazılmaz
      [null, "x:1", 1],
    ]);
  });

  test("bedesten_windows_1254_html_dogru_cozulur", async () => {
    // M-7 C: UTF-8 geçersiz → windows-1254 geri dönüşü (`baytlariCoz`). ı=0xFD ğ=0xF0 ü=0xFC ş=0xFE ö=0xF6 ç=0xE7
    const govdeBayti = Uint8Array.from([...new TextEncoder().encode("<p>Sentetik karar "), 0xfd, 0xf0, 0xfc, 0xfe, 0xf6, 0xe7, ...new TextEncoder().encode(" gerekçesi ve hükmü metni.</p>")]);
    const k = karar();
    const { govde } = await hamKoyBayt("bedesten", k.kimlik, govdeBayti, k, "text/html");
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect((await sicakBelgeGetir(ab, belgeKimligi(k)))?.metin).toContain("ığüşöç");
  });

  test("bedesten_pdf_ham_metin_katmanindan_okunur", async () => {
    // M-7 A: PDF dalı atlanırsa belge sessizce `bos` sayılıp ack edilirdi (arşivde kayıp). Üretimde Bedesten PDF kararları buradan geçer.
    const ornek = PDF_ORNEKLERI.find((o) => o.ad === "metin_katmanli")!;
    expect(ornek.sonuc).toEqual({ tur: "metin", metin: "Madde 1 Kanun metni" });
    const bayt = Uint8Array.from(atob(ornek.base64), (c) => c.charCodeAt(0));
    const k = karar();
    const { govde } = await hamKoyBayt("bedesten", k.kimlik, bayt, k, "application/pdf");
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    const sicak = await sicakBelgeGetir(ab, belgeKimligi(k));
    expect(sicak).not.toBeNull();
    expect(sicak!.metin.replace(/\s+/g, " ").trim()).toBe("Madde 1 Kanun metni");
  });

  test("govdesi_resim_olan_pdf_ileti_tam_dese_de_kismi_yazilir", async () => {
    // Düzeltmeden önce kuyruğa girmiş ileti `tam` der (ya da tamlık taşımaz): tüketici ham PDF'i kendisi okur, son söz onundur.
    for (const tamlik of ["tam", undefined] as const) {
      const k = karar();
      const { govde } = await hamKoyBayt("bedesten", k.kimlik, govdesiResimPdf(), k, "application/pdf", tamlik);
      const m = ileti(govde);
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi).toBe(1);
      expect((await belgeSatiri(belgeKimligi(k)))?.["tamlik"]).toBe("kismi");
      expect((await sicakBelgeGetir(ab, belgeKimligi(k)))!.metin).toContain("Karar Sayisi: 99999");
      // Saptamadan önce `tam` yazılmış aynı kayıt, belge yeniden okununca düzelir.
      await DB.prepare("UPDATE belge SET tamlik = 'tam' WHERE kimlik = ?1").bind(belgeKimligi(k)).run();
      await arsivKuyruguIsle(toplu(ileti(govde)), env, ab);
      expect((await belgeSatiri(belgeKimligi(k)))?.["tamlik"]).toBe("kismi");
      await temizle();
    }
  });

  test("ham_nesnesi_azami_boyutu_asarsa_okunmadan_reddedilir", async () => {
    // M-7 B: bellek koruması. `hamYaz` bu anahtara ≤ 2 MiB yazar; büyük nesne bir şeyin yanlış gittiğini gösterir.
    const k = karar();
    const sha = "e".repeat(64);
    const anahtar = hamAnahtari("bedesten", k.kimlik, sha)!;
    await env.HAM.put(anahtar, new Uint8Array(HAM_B64_AZAMI_BAYT + 1).fill(0x61), { httpMetadata: { contentType: "text/html" } });
    try {
      const m = ileti({ kaynak: "bedesten", kimlik: k.kimlik, ham_sha256: sha, kunye: k });
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi).toBe(0);
      expect(m.retryler).toHaveLength(1);
      expect(await belgeSatiri(belgeKimligi(k))).toBeNull();
      expect(olaylar("arsiv_kuyruk_hata").map((o) => o.sebep)).toEqual(["ham_cok_buyuk"]);
    } finally {
      await env.HAM.delete(anahtar);
    }
  });
});

describe("arsivKuyruguIsle: günlükte deneme ve ölü mektup (M-3)", () => {
  test("her_satir_deneme_tasir_son_teslimatta_olu_mektup_olayi_yazilir", async () => {
    const k = karar();
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    ab.gomme.hata = true; // vektör hattı her seferinde düşer: `isledi` satırı + retry
    for (let deneme = 1; deneme <= 4; deneme++) await arsivKuyruguIsle(toplu(ileti(govde, { attempts: deneme })), env, ab);
    expect(olaylar("arsiv_kuyruk_isledi").map((o) => [o.deneme, o.vektor])).toEqual([[1, "hata"], [2, "hata"], [3, "hata"], [4, "hata"]]);
    // Yalnız 4. (son) teslimatta: kuyruk bu retry'dan sonra iletiyi DLQ'ya alır.
    expect(olaylar("arsiv_kuyruk_olu_mektup")).toEqual([expect.objectContaining({ olay: "arsiv_kuyruk_olu_mektup", kimlik: k.kimlik, deneme: 4 })]);
    expect(Object.keys(olaylar("arsiv_kuyruk_olu_mektup")[0]!).sort()).toEqual(["deneme", "kimlik", "olay", "zaman"]);
  });

  test("vektor_iletisi_deneme_tasir_ve_son_teslimatta_olu_mektup_yazar", async () => {
    const k = karar();
    await yazBelge(ab, k, "Sentetik karar metni.", { vektorle: true });
    ab.gomme.hata = true;
    for (const deneme of [1, 4]) await arsivKuyruguIsle(toplu(ileti({ islem: "vektorle", kimlik: belgeKimligi(k) }, { attempts: deneme })), env, ab);
    expect(olaylar("arsiv_kuyruk_vektor").map((o) => o.deneme)).toEqual([1, 4]);
    expect(olaylar("arsiv_kuyruk_olu_mektup")).toEqual([expect.objectContaining({ kimlik: belgeKimligi(k), deneme: 4 })]);
  });

  test("istisna_ve_gecersiz_ileti_de_son_teslimatta_olu_mektup_yazar_basari_yazmaz", async () => {
    const k = karar();
    const yok = ileti({ kaynak: "bedesten", kimlik: k.kimlik, ham_sha256: "f".repeat(64), kunye: k }, { attempts: 4 }); // R2'de yok → istisna
    const bozuk = ileti({ yanlis: true }, { attempts: 4 });
    await arsivKuyruguIsle(toplu(yok, bozuk), env, ab);
    expect(olaylar("arsiv_kuyruk_olu_mektup").map((o) => [o.kimlik, o.deneme])).toEqual([[k.kimlik, 4], [null, 4]]);
    // Başarı: 4. teslimatta bile ack edilen ileti ölü mektup DEĞİLDİR.
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    const iyi = ileti(govde, { attempts: 4 });
    logSpy.mockClear();
    errSpy.mockClear();
    await arsivKuyruguIsle(toplu(iyi), env, ab);
    expect(iyi.ackSayisi).toBe(1);
    expect(olaylar("arsiv_kuyruk_olu_mektup")).toEqual([]);
  });
});

// Günlük satırını kimse okumayabilir, ileti de kuyruğun saklama süresi dolunca düşer: iz D1'de kalır ve `kaynak_saglik`te görünür.
describe("arsivKuyruguIsle: dört denemede bitmeyen iletinin izi", () => {
  type Kayit = { sifirlandi?: string; sebepler: Record<string, number>; son: { kimlik: string | null; tur: string | null; sebep: string; zaman: string }[] };
  const kayit = async (): Promise<Kayit | null> => {
    const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(OLU_ILETILER_ADI).first<{ deger_json: string }>();
    return s === null ? null : (JSON.parse(s.deger_json) as Kayit);
  };
  const hamsiz = (i: number, attempts = 4) => ileti({ kaynak: "bedesten", kimlik: `yargitay:${i}`, ham_sha256: "f".repeat(64), kunye: karar({ kimlik: `yargitay:${i}` }) }, { attempts });

  test("yalniz_son_denemede_kimlik_tur_sebep_ve_zaman_yazilir", async () => {
    const k = karar();
    await yazBelge(ab, k, "Sentetik karar metni.", { vektorle: true });
    ab.gomme.hata = true;
    const vektor = (attempts: number) => ileti({ islem: "vektorle", kimlik: belgeKimligi(k) }, { attempts });
    for (const deneme of [1, 2, 3]) await arsivKuyruguIsle(toplu(vektor(deneme), hamsiz(9, deneme)), env, ab);
    expect(await kayit()).toBeNull();

    await arsivKuyruguIsle(toplu(vektor(4), hamsiz(9), ileti({ GIZLI: "metin" }, { attempts: 4 })), env, ab);
    const zaman = istanbulZamani(ab.saat());
    expect(await kayit()).toEqual({
      sebepler: { "vektor_hatasi:gomme": 1, ham_yok: 1, ileti_gecersiz: 1 },
      son: [
        { kimlik: belgeKimligi(k), tur: "vektor", sebep: "vektor_hatasi:gomme", zaman },
        { kimlik: "yargitay:9", tur: "okuma", sebep: "ham_yok", zaman },
        { kimlik: null, tur: null, sebep: "ileti_gecersiz", zaman },
      ],
    });
  });

  // R2 ve D1 hatalarının adı yalnız «Error»dır: neden, hatanın çıktığı adımdan yazılır, iletisi hiçbir yere yazılmaz.
  test("adsiz_hatanin_nedeni_ciktigi_adimdir", async () => {
    const SIR = "R2: gizli-anahtar=9f3a";
    const k = karar({ kimlik: "bedesten:77" });
    const { govde } = await hamKoy("bedesten", k.kimlik, KARAR_HTML, k);
    const kos = async (m: unknown, b: SahteBaglam): Promise<string | undefined> => {
      await arsivKuyruguIsle(toplu(ileti(m, { attempts: 4 })), env, b);
      return (await kayit())?.son.at(-1)?.sebep;
    };
    const r2 = (HAM: unknown) => sahteBaglam({ env: Object.create(env, { HAM: { value: HAM, enumerable: true } }) as Env });
    expect(await kos(govde, r2({ get: () => Promise.reject(new Error(SIR)) }))).toBe("ham_okunamadi");
    expect(await kos(govde, r2({ get: async () => ({ size: 1, arrayBuffer: () => Promise.reject(new Error(SIR)) }) }))).toBe("ham_okunamadi");
    expect(await kos(govde, sahteBaglam({ env: baglamEnv(hataliDb(DB, /INSERT INTO belge/).db) }))).toBe("arsive_yazilamadi");

    const bozuk = sahteBaglam();
    bozuk.depo.upsert = () => Promise.reject(new Error(SIR));
    bozuk.bekle = async () => undefined;
    expect(await kos(govde, bozuk)).toBe("vektor_hatasi:yazma");
    const vektorle = { islem: "vektorle", kimlik: belgeKimligi(k) };
    expect(await kos(vektorle, sahteBaglam({ env: baglamEnv(hataliDb(DB, /SELECT sira, ham FROM parca/).db) }))).toBe("vektor_hatasi:hazirlik");
    expect(await kos(vektorle, sahteBaglam({ env: baglamEnv(hataliDb(DB, /WHERE kimlik = \?1 AND vektor_sayisi = \?5/).db) }))).toBe("vektor_hatasi:kayit");
    expect(JSON.stringify([await kayit(), logSpy.mock.calls, errSpy.mock.calls])).not.toContain("gizli-anahtar");
  });

  test("liste_50_ile_sinirli_sayilar_eksilmez", async () => {
    for (let i = 0; i < 6; i++) await arsivKuyruguIsle(toplu(...Array.from({ length: 10 }, (_, j) => hamsiz(i * 10 + j))), env, ab);
    const k = (await kayit())!;
    expect(k.sebepler).toEqual({ ham_yok: 60 });
    expect(k.son).toHaveLength(50);
    expect([k.son[0]!.kimlik, k.son.at(-1)!.kimlik]).toEqual(["yargitay:10", "yargitay:59"]); // en eskiler düşer
  });

  // Bozuk satır onarılmasaydı her ekleme düşer, sonraki ölü iletilerin izi yalnız günlükte kalırdı. Toplam yitti: kayıt bunu söyler.
  test("bozuk_satir_kendini_onarir_sayimin_yeniden_basladigi_kayitta_yazar", async () => {
    const zaman = istanbulZamani(ab.saat());
    for (const bozuk of ["bozuk{", "null", "[]", '{"sebepler":{"ham_yok":5}}']) {
      await DB.prepare("INSERT OR REPLACE INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '')").bind(OLU_ILETILER_ADI, bozuk).run();
      await arsivKuyruguIsle(toplu(hamsiz(1), hamsiz(2)), env, ab);
      expect(await kayit(), bozuk).toMatchObject({ sifirlandi: zaman, sebepler: { ham_yok: 2 }, son: [{ kimlik: "yargitay:1" }, { kimlik: "yargitay:2" }] });
    }
    await arsivKuyruguIsle(toplu(hamsiz(3)), env, ab);
    expect(await kayit()).toMatchObject({ sifirlandi: zaman, sebepler: { ham_yok: 3 } }); // sağlam satır yeniden sıfırlanmaz
    expect(olaylar("olu_ileti_izi_yazilamadi")).toEqual([]);
  });

  test("ayni_anda_kosan_tuketiciler_birbirinin_kaydini_ezmez", async () => {
    await Promise.all(Array.from({ length: 5 }, (_, i) => arsivKuyruguIsle(toplu(hamsiz(i)), env, ab)));
    const k = (await kayit())!;
    expect(k.sebepler).toEqual({ ham_yok: 5 });
    expect(k.son.map((x) => x.kimlik).sort()).toEqual([0, 1, 2, 3, 4].map((i) => `yargitay:${i}`));
  });

  test("iz_yazilamazsa_ileti_yine_yeniden_denenir", async () => {
    const { db } = hataliDb(DB, /is_durumu/);
    const m = hamsiz(1);
    await arsivKuyruguIsle(toplu(m), env, sahteBaglam({ env: baglamEnv(db) }));
    expect(m.retryler).toHaveLength(1);
    expect(olaylar("olu_ileti_izi_yazilamadi")).toHaveLength(1);
  });
});

// =============================================================================================================
// günlük gizliliği
// =============================================================================================================

describe("günlük", () => {
  test("sorgu_ve_metin_gunluge_girmez", async () => {
    const GIZLI = "GIZLI-BELGE-METNI-9f3a";
    const k = karar({ daire: "GIZLI-DAIRE-ADI" });
    const { govde } = await hamKoy("bedesten", k.kimlik, `<p>${GIZLI} sentetik kira kararı gerekçesi ve TC kimlik 12345678901 numarası.</p>`, k);

    // 1) başarılı yol, 2) gömme hatası (hata iletisi METİN taşıyor), 3) çözülemeyen ham, 4) geçersiz gövde, 5) gece adımı
    await arsivKuyruguIsle(toplu(ileti(govde)), env, ab);
    ab.gomme.hata = true;
    const k2 = karar({ kimlik: "yargitay:2", esas_no: "2020/2", karar_no: "2021/2" });
    const ikinci = await hamKoy("bedesten", k2.kimlik, `<p>${GIZLI} ikinci</p>`, k2);
    const orijinalEmbed = ab.embed;
    ab.embed = async () => {
      throw new Error(`gömme düştü: ${GIZLI}`);
    };
    await arsivKuyruguIsle(toplu(ileti(ikinci.govde, { attempts: 3 })), env, ab);
    ab.embed = orijinalEmbed;
    await arsivKuyruguIsle(toplu(ileti({ kaynak: "bedesten", kimlik: k.kimlik, ham_sha256: "c".repeat(64), kunye: k }), ileti({ GIZLI })), env, ab);
    await geceYenidenKuyrukla(kuyrukOrtami(new SahteKuyruk()), ab);
    // 6) altyapı hatası: R2 okuması, iletisinde METİN taşıyan bir hata fırlatır (iletisi günlüğe girmemeli; yalnız hata türü/neden yazılır).
    const k3 = karar({ kimlik: "yargitay:3", esas_no: "2020/3", karar_no: "2021/3" });
    const ucuncu = await hamKoy("bedesten", k3.kimlik, "<p>üçüncü</p>", k3);
    const bozukHam = { get: async () => Promise.reject(new Error(`R2 okuma hatası: ${GIZLI}`)) } as unknown as R2Bucket;
    const hamHatali = sahteBaglam({ env: Object.create(env, { HAM: { value: bozukHam, enumerable: true } }) as Env });
    await arsivKuyruguIsle(toplu(ileti(ucuncu.govde)), env, hamHatali);

    const satirlar = tumGunluk();
    expect(satirlar.length).toBeGreaterThan(0);
    const hepsi = satirlar.join("\n");
    for (const yasak of [GIZLI, "GIZLI-DAIRE-ADI", "12345678901", "kira kararı gerekçesi", "gömme düştü", "R2 okuma hatası"]) expect(hepsi, yasak).not.toContain(yasak);
    // Her satır tek JSON nesnesi; değerler yalnız dizge (olay/kimlik/ad), sayı, mantıksal ya da null.
    for (const satir of satirlar) {
      const nesne = JSON.parse(satir) as Record<string, unknown>;
      expect(typeof nesne.olay, satir).toBe("string");
      for (const [anahtar, deger] of Object.entries(nesne)) {
        expect(["string", "number", "boolean"].includes(typeof deger) || deger === null, `${anahtar} in ${satir}`).toBe(true);
        expect(["metin", "sorgu", "ham", "ileti", "mesaj", "hata_iletisi"].includes(anahtar), anahtar).toBe(false);
      }
    }
  });
});

describe("günlük: ileti kimliği kaynak adıyla aynı süzgeçten geçer (N-6)", () => {
  // `kaynak` günlüğe yalnız `^[a-z0-9_]{1,40}$` ise yazılırdı; `kimlik` ise ham yazılıyordu (aynı güvensiz ileti gövdesinden gelir). Şimdi ikisi de süzülür.
  // Yalnız bu dosyanın (`kuyruk.ts`) `arsiv_kuyruk_*` olayları denetlenir: `vektorle_belge_yok`, `belge_yazildi`, `vektorlendi` gibi alt katmanların (vektor.ts, sicak-depo.ts) kendi satırları bu işin kapsamı dışındadır.
  const kuyrukSatirlari = (): string => tumGunluk().filter((satir) => satir.includes('"olay":"arsiv_kuyruk_')).join("\n");
  const GUVENSIZ = ["GIZLI belge metni TC 12345678901", 'bedesten:1\n{"olay":"sahte_olay"}', `uzun:${"a".repeat(300)}`, "bedesten:ğüş-ç", "bedesten:1 2"];

  test("guvensiz_kimlik_hicbir_olay_satirina_ham_yazilmaz", async () => {
    for (const h of GUVENSIZ) {
      const k = karar();
      await arsivKuyruguIsle(
        toplu(
          ileti({ kaynak: "yargitay", kimlik: h, ham_sha256: "d".repeat(64), kunye: k }, { attempts: 4 }), // çıkarıcısı yok → ack + `arsiv_kuyruk_kaynak_desteklenmiyor`
          ileti({ kaynak: "bedesten", kimlik: h, ham_sha256: "f".repeat(64), kunye: k }, { attempts: 4 }), // R2'de yok → `arsiv_kuyruk_hata` + retry (son teslimat: ölü mektup)
          ileti({ islem: "vektorle", kimlik: h }, { attempts: 4 }), // belge yok → `arsiv_kuyruk_vektor` + retry (son teslimat: ölü mektup)
        ),
        env,
        ab,
      );
    }
    const adetler = { desteklenmiyor: GUVENSIZ.length, hata: GUVENSIZ.length, vektor: GUVENSIZ.length, oluMektup: 2 * GUVENSIZ.length };
    expect(olaylar("arsiv_kuyruk_kaynak_desteklenmiyor")).toHaveLength(adetler.desteklenmiyor);
    expect(olaylar("arsiv_kuyruk_hata")).toHaveLength(adetler.hata);
    expect(olaylar("arsiv_kuyruk_vektor")).toHaveLength(adetler.vektor);
    expect(olaylar("arsiv_kuyruk_olu_mektup")).toHaveLength(adetler.oluMektup);
    for (const ad of ["arsiv_kuyruk_kaynak_desteklenmiyor", "arsiv_kuyruk_hata", "arsiv_kuyruk_vektor", "arsiv_kuyruk_olu_mektup"]) {
      for (const o of olaylar(ad)) expect(o.kimlik, ad).toBeNull();
    }
    const hepsi = kuyrukSatirlari();
    for (const yasak of ["GIZLI", "12345678901", "sahte_olay", "aaaaaaaaaaaaaaaaaaaa", "ğüş"]) expect(hepsi, yasak).not.toContain(yasak);
  });

  test("islenen_belgenin_kimligi_de_suzulur_gecerli_kimlikler_aynen_yazilir", async () => {
    // `arsiv_kuyruk_isledi`/`_kota` kimliği belge birincil anahtarıdır; adresi olmayan bir kararda künyenin kendi kimliğidir (iletiden gelir).
    const gizli = adressizKarar("bedesten:GIZLI KIMLIK 12345678901");
    const { govde } = await hamKoy("bedesten", gizli.kimlik, KARAR_HTML, gizli);
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(olaylar("arsiv_kuyruk_isledi").map((o) => o.kimlik)).toEqual([null]);
    expect(kuyrukSatirlari()).not.toContain("GIZLI KIMLIK");

    // Gerçek kimlik biçimleri (kaynak adaptörleri, belge adresleri) ve 200 karakterlik sınır aynen geçer; 201 karakter süzülür.
    const gecerli = ["bedesten:123", "tr://kanun/6698", "tr://kanun/6698/m5-a/f1", "aym:norm:2020-15", "rg:20261220M1-3", "mevzuat_gov:kanun.5.6698", "korpus:abc_12", "a".repeat(200)];
    logSpy.mockClear();
    errSpy.mockClear();
    await arsivKuyruguIsle(toplu(...[...gecerli, "a".repeat(201)].map((kimlik) => ileti({ islem: "vektorle", kimlik }))), env, ab);
    expect(olaylar("arsiv_kuyruk_vektor").map((o) => o.kimlik)).toEqual([...gecerli, null]);
  });

  test("kota_olayinin_kimligi_de_suzulur", async () => {
    const gizli = adressizKarar("bedesten:GIZLI KOTA 99999999999");
    const { govde } = await hamKoy("bedesten", gizli.kimlik, KARAR_HTML, gizli);
    await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES ('sicak_tavan', '{}', '2026-12-20T00:00:00.000Z')").run(); // sıcak tavan dolu: `belgeYaz` `kota` döner
    const m = ileti(govde);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1); // kota: ack + günlük (R1 M-5)
    expect(olaylar("arsiv_kuyruk_kota").map((o) => o.kimlik)).toEqual([null]);
    expect(kuyrukSatirlari()).not.toContain("GIZLI KOTA");
  });
});

// =============================================================================================================
// üretici: ham yazma + kuyruğa gönderme
// =============================================================================================================

describe("hamYazVeKuyrukla", () => {
  const orta = (kuyruk: SahteKuyruk | undefined, o: { ham?: R2Bucket } = {}) => ({ HAM: o.ham ?? env.HAM, ...(kuyruk === undefined ? {} : { ARSIV_KUYRUK: kuyruk as unknown as Queue<ArsivMesaji> }) });

  test("ham_yazilirsa_tek_ileti_gider_metin_ve_ham_gitmez", async () => {
    const k = karar();
    const b = await hamBelge(KARAR_HTML);
    const kuyruk = new SahteKuyruk();
    const anahtar = await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, { kunye: k, tamlik: "tam" });
    expect(anahtar).toBe(hamAnahtari("yargitay", k.kimlik, b.ham_sha256));
    expect(kuyruk.gonderilen).toEqual([{ kaynak: "yargitay", kimlik: k.kimlik, ham_sha256: b.ham_sha256, kunye: k, tamlik: "tam" }]);
    const gonderilen = JSON.stringify(kuyruk.gonderilen);
    expect(gonderilen).not.toContain("kira bedelinin"); // metin yok
    expect(gonderilen).not.toContain(b.ham_b64!); // ham bayt yok
    expect(gonderilen).not.toContain("ADAPTÖRÜN-METNİ");
  });

  test("ham_yazilamazsa_kuyruk_yok", async () => {
    const k = karar();
    const kuyruk = new SahteKuyruk();
    const sahteler: Belge[] = [
      { ...(await hamBelge(KARAR_HTML)), ham_b64: null }, // 2 MiB üstü belge: ham yok
      { ...(await hamBelge(KARAR_HTML)), ham_sha256: "0".repeat(64) }, // özet uyuşmuyor
      { ...(await hamBelge(KARAR_HTML)), ham_b64: "!!!bozuk!!!" },
    ];
    for (const b of sahteler) expect(await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, { kunye: k, tamlik: "tam" })).toBeNull();
    expect(await hamYazVeKuyrukla(orta(kuyruk), "", k.kimlik, await hamBelge(KARAR_HTML), { kunye: k, tamlik: "tam" })).toBeNull(); // geçersiz anahtar parçası
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test("r2_yazma_hatasi_yayilir_ve_kuyruk_yok", async () => {
    const k = karar();
    const kuyruk = new SahteKuyruk();
    const bozukR2 = { head: async () => null, put: async () => Promise.reject(new Error("r2 düştü")) } as unknown as R2Bucket;
    await expect(hamYazVeKuyrukla(orta(kuyruk, { ham: bozukR2 }), "yargitay", k.kimlik, await hamBelge(KARAR_HTML), { kunye: k, tamlik: "tam" })).rejects.toThrow("r2 düştü");
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test("kuyruk_yoksa_ya_kunye_yoksa_ya_da_arsiv_istenmezse_yalniz_ham_yazilir", async () => {
    const k = karar();
    const b = await hamBelge(KARAR_HTML);
    const kuyruk = new SahteKuyruk();
    expect(await hamYazVeKuyrukla(orta(undefined), "yargitay", k.kimlik, b, { kunye: k, tamlik: "tam" })).not.toBeNull(); // ARSIV_KUYRUK bağlaması yok (testlerde sahte env)
    expect(await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, { kunye: null, tamlik: "tam" })).not.toBeNull(); // künyesiz belge arşive alınamaz
    expect(await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, null)).not.toBeNull(); // arşive alınmayacak ham (gerekçe vb.)
    expect(await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, { kunye: { tip: "madde_dugumu" } as unknown as Sonuc, tamlik: "tam" })).not.toBeNull(); // arşivlenemeyen künye türü
    // Okunan belgenin kimliği isteğin kendisinden gelir: günlüğe yazılmaz (`toplu_sorgu` kabulü C).
    expect(logSpy.mock.calls.map(([satir]) => JSON.parse(satir as string)).filter((s) => s.olay === "arsiv_kuyruk_atlandi")).toEqual([
      { olay: "arsiv_kuyruk_atlandi", sebep: "kunye_yok", kaynak: "yargitay" },
      { olay: "arsiv_kuyruk_atlandi", sebep: "kunye_turu", kaynak: "yargitay" },
    ]);
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test.each(["MULGA", "MULGA_KHK", "MULGA_CBK"])("mulga_mevzuat_yalniz_ham_yazilir_arsive_girmez (F5): %s", async (tur) => {
    // Kaldırılmış metin arşive girseydi madde araması onu yürürlükteki mevzuat diye sunardı.
    const k = mulgaKunye(tur);
    const kuyruk = new SahteKuyruk();
    expect(await hamYazVeKuyrukla(orta(kuyruk), "bedesten", k.kimlik, await hamBelge(KANUN_HTML), { kunye: k, tamlik: "tam" })).not.toBeNull();
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test("kuyruk_gonderimi_dusarsa_ham_yazimi_basarili_sayilir_sabit_satir_yazilir", async () => {
    const k = karar();
    const kuyruk = new SahteKuyruk();
    kuyruk.sendHatasi = true;
    const anahtar = await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, await hamBelge(KARAR_HTML), { kunye: k, tamlik: "tam" });
    expect(anahtar).not.toBeNull();
    expect(errSpy.mock.calls.map((c) => String(c[0]))).toContain(JSON.stringify({ olay: "arsiv_kuyruk_hatasi" }));
  });
});

describe("hamYazVeKuyrukla: r2_bayt sayacı (son inceleme R1 M-3)", () => {
  const r2Bayt = async (): Promise<number | null> => (await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'r2_bayt'").first<{ kullanilan: number }>())?.kullanilan ?? null;
  const orta = (kuyruk: SahteKuyruk) => ({ HAM: env.HAM, ARSIV_SICAK: env.ARSIV_SICAK, ARSIV_KUYRUK: kuyruk as unknown as Queue<ArsivMesaji> });

  test("ham_yazimi_r2_bayt_sayacina_girer_tekrar_okuma_cift_sayilmaz_ileti_yine_gider", async () => {
    const k = karar();
    const b = await hamBelge("<p>Sayaç sınaması: sentetik karar metni.</p>");
    const boyut = atob(b.ham_b64!).length; // sayaca giren: R2'deki (çözülmüş) bayt boyutu
    expect(await env.HAM.head(hamAnahtari("yargitay", k.kimlik, b.ham_sha256)!)).toBeNull(); // yazmadan önce nesne yok
    const kuyruk = new SahteKuyruk();
    expect(await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, { kunye: k, tamlik: "tam" })).toBe(hamAnahtari("yargitay", k.kimlik, b.ham_sha256));
    expect(await r2Bayt()).toBe(boyut);
    // Aynı belgenin yeniden okunması: nesne zaten var → sayaç artmaz; ileti yine gider (özdeş belgeyi `belgeYaz` atlar).
    await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, { kunye: k, tamlik: "tam" });
    expect(await r2Bayt()).toBe(boyut);
    expect(kuyruk.gonderilen).toHaveLength(2);
  });

  test("r2_bayt_kotasi_doluysa_ham_yazilmaz_null_doner_ve_arsiv_iletisi_gitmez", async () => {
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('r2_bayt', '1970-01-01T00:00:00.000Z', ?1)").bind(R2_BAYT_TAVANI).run();
    const k = karar();
    const b = await hamBelge("<p>Kota dolu: yazılamayan sentetik karar.</p>");
    const kuyruk = new SahteKuyruk();
    expect(await hamYazVeKuyrukla(orta(kuyruk), "yargitay", k.kimlik, b, { kunye: k, tamlik: "tam" })).toBeNull();
    expect(kuyruk.gonderilen).toEqual([]);
    expect(tumGunluk()).toContain(JSON.stringify({ olay: "ham_r2_kotasi_dolu", bayt: atob(b.ham_b64!).length }));
    expect(await env.HAM.head(hamAnahtari("yargitay", k.kimlik, b.ham_sha256)!)).toBeNull(); // R2'ye hiçbir şey yazılmadı
    expect(await r2Bayt()).toBe(R2_BAYT_TAVANI);
  });
});

describe("hamAnahtari: ham-depo anahtar biçimi", () => {
  test("hamYaz_ile_ayni_anahtari_uretir", async () => {
    for (const [kaynak, kimlik] of [["yargitay", "yargitay:1"], ["bedesten", "bedesten_mevzuat:104383"], ["mevzuat_gov", "mevzuat_gov:1.5.6698"], ["aym", "aym:norm/2020/1 özel"]] as const) {
      const b = await hamBelge(`<p>${kimlik}</p>`);
      expect((await hamYaz(env, kaynak, kimlik, b))?.anahtar).toBe(hamAnahtari(kaynak, kimlik, b.ham_sha256));
    }
    expect(hamAnahtari("yargitay", "yargitay:1", "A".repeat(64))).toBeNull();
    expect(hamAnahtari("", "x", "a".repeat(64))).toBeNull();
    expect(hamAnahtari("yargitay", "..", "a".repeat(64))).toBeNull();
    expect(hamAnahtari("a", "b", "a".repeat(64))).toBe(`ham/a/b/${"a".repeat(64)}`);
  });
});

// =============================================================================================================
// üretici: federasyon ve mevzuat noktaları (sahte bekçi, gerçek HAM)
// =============================================================================================================

const ayrilmis = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;
const arama = (ogeler: Sonuc[]): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } });
const belgeYaniti = (b: Belge): CagriSonucu => ({ tamam: true, veri: b });
const hata = (sebep: "http_404" | "baglanti_kesildi", ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });

function sahteBekci(yanitlar: Record<string, CagriSonucu>): { ucu: (kova: string) => BekciUcu; cagrilar: string[] } {
  const cagrilar: string[] = [];
  return {
    cagrilar,
    ucu: () => ({
      cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
        cagrilar.push(`${istek.kaynak}/${istek.islem}`);
        return yanitlar[`${istek.kaynak}/${istek.islem}`] ?? arama([]);
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
  };
}

function baglam(kuyruk: SahteKuyruk, bekci: ReturnType<typeof sahteBekci>, o: { ham?: R2Bucket; manifest?: (m: typeof aktifJson) => void } = {}): { ctx: FederasyonBaglami; arkaPlan: Promise<unknown>[] } {
  const manifest = structuredClone(aktifJson);
  o.manifest?.(manifest);
  const arkaPlan: Promise<unknown>[] = [];
  return {
    arkaPlan,
    ctx: {
      env: { KUNYE_KV: env.KUNYE_KV, HAM: o.ham ?? env.HAM, ARSIV_KUYRUK: kuyruk as unknown as Queue<ArsivMesaji> },
      manifestler: manifest as never,
      bekci: bekci.ucu,
      arkaPlan: (s) => void arkaPlan.push(s),
    },
  };
}

const yargitayKunye = (uuid: string): Kunye =>
  ({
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
    ...ayrilmis,
  }) as Kunye;

const bedestenMevzuat = (id: string, no: string, ad: string): MevzuatKunye =>
  ({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${id}`,
    mevzuat_no: no,
    ad,
    tur: "Kanun",
    tertip: "5", // 6698 gerçekte tertip 5 (güncel seri): `tr://kanun/<no>` kimliğine yalnız tertibi 4/5 olan kanun yazılır (Görev 12b ek 1)
    rg_tarihi: "2016-04-07",
    rg_sayisi: "29677",
    gerekce_id: null,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${id}`,
    tr_uri: `tr://kanun/${no}`,
    ...ayrilmis,
  }) as MevzuatKunye;

const maddeDugumu = (madde_id: string, madde_no: string): Sonuc => ({ tip: "madde_dugumu", madde_id, madde_no, baslik: `Madde ${madde_no}`, cocuklar: [], ...ayrilmis }) as unknown as Sonuc;

describe("karar_getir: ham yazma noktası kuyruğa da gönderir", () => {
  test("canli_karar_okumasi_ham_yazilinca_kuyruga_gider", async () => {
    const uuid = `u-${crypto.randomUUID()}`;
    const kn = yargitayKunye(uuid);
    await kunyeKaydet(env, [kn]);
    const b = await hamBelge(KARAR_HTML);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "yargitay/getir": belgeYaniti({ ...b, metin: "Sentetik kira kararı metni." }) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const r = await kararGetir(ctx, { kimlik: kn.kimlik });
    expect(r.zarf.durum).toBe("sonuc_var");
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toHaveLength(1);
    expect(kuyruk.gonderilen[0]).toMatchObject({ kaynak: "yargitay", kimlik: kn.kimlik, ham_sha256: b.ham_sha256, tamlik: "tam" });
    expect((kuyruk.gonderilen[0] as { kunye: Kunye }).kunye.kimlik).toBe(kn.kimlik);
    expect(await env.HAM.head(hamAnahtari("yargitay", kn.kimlik, b.ham_sha256)!)).not.toBeNull();
    // `yargitay` kapalı bir kaynaktır (TS adaptörü yok; kararlar Bedesten'den gelir): tüketicinin çıkarıcısı yoktur → metin uydurulmaz, ileti ack edilir, D1'e hiçbir şey yazılmaz.
    const m = ileti(kuyruk.gonderilen[0]);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(m.retryler).toEqual([]);
    expect(await sicakBelgeGetir(ab, belgeKimligi(kn))).toBeNull();
    expect(olaylar("arsiv_kuyruk_kaynak_desteklenmiyor")).toHaveLength(1);
  });

  test("canli_bedesten_karar_okumasi_uctan_uca_arsive_alinir", async () => {
    const id = `b${crypto.randomUUID().slice(0, 8)}`;
    const kn = { ...yargitayKunye("x"), kaynak: "bedesten", kimlik: `bedesten:${id}`, tr_uri: `tr://yargitay/9-hukuk-dairesi/2024-512/2025-880` } as Kunye;
    await kunyeKaydet(env, [kn]);
    const b = await hamBelge(KARAR_HTML);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "bedesten/getir": belgeYaniti({ ...b, metin: "Sentetik kira kararı metni." }) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const r = await kararGetir(ctx, { kimlik: kn.kimlik });
    expect(r.zarf.durum).toBe("sonuc_var");
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toHaveLength(1);
    expect(kuyruk.gonderilen[0]).toMatchObject({ kaynak: "bedesten", kimlik: kn.kimlik, ham_sha256: b.ham_sha256, tamlik: "tam" });
    // Uçtan uca: aynı ileti tüketiciyle D1'e alınır (metin R2'deki ham baytlardan çıkar).
    const m = ileti(kuyruk.gonderilen[0]);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect((await sicakBelgeGetir(ab, belgeKimligi(kn)))?.metin).toContain("Sentetik kira bedelinin tespiti davası");
  });

  test("ham_saklama_kapaliysa_ne_ham_ne_ileti", async () => {
    const uuid = `u-${crypto.randomUUID()}`;
    const kn = yargitayKunye(uuid);
    await kunyeKaydet(env, [kn]);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "yargitay/getir": belgeYaniti(await hamBelge(KARAR_HTML)) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci, { manifest: (m) => void ((m.kaynaklar.yargitay as { ham_saklama?: boolean }).ham_saklama = false) });
    await kararGetir(ctx, { kimlik: kn.kimlik });
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test("kunyesi_bilinmeyen_karar_ham_yazilir_ama_kuyruga_girmez", async () => {
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "yargitay/getir": belgeYaniti(await hamBelge(KARAR_HTML)) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    await kararGetir(ctx, { kimlik: `yargitay:bilinmeyen-${crypto.randomUUID()}` });
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toEqual([]);
  });

  test("r2_yazma_hatasinda_kuyruk_yok_yanit_etkilenmez", async () => {
    const uuid = `u-${crypto.randomUUID()}`;
    const kn = yargitayKunye(uuid);
    await kunyeKaydet(env, [kn]);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "yargitay/getir": belgeYaniti(await hamBelge(KARAR_HTML)) });
    const bozukR2 = { head: async () => null, put: async () => Promise.reject(new Error("r2")) } as unknown as R2Bucket;
    const { ctx, arkaPlan } = baglam(kuyruk, bekci, { ham: bozukR2 });
    const r = await kararGetir(ctx, { kimlik: kn.kimlik });
    expect(r.zarf.durum).toBe("sonuc_var");
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toEqual([]);
    expect(errSpy.mock.calls.map((c) => String(c[0]))).toContain(JSON.stringify({ olay: "ham_yazma_hatasi" }));
  });

  test("12a M12: canlı kazanan karar arşive alınınca D1'e MASKELİ girer; sonraki karar_getir arşivden maskeli döner (ham TCKN D1'de ve sunumda yok)", async () => {
    const TCKN = "10000000146"; // sentetik, sağlama toplamı geçerli
    const id = `b${crypto.randomUUID().slice(0, 8)}`;
    const kn = { ...yargitayKunye("x"), kaynak: "bedesten", kimlik: `bedesten:${id}`, tr_uri: `tr://yargitay/9-hukuk-dairesi/2024-${Date.now() % 100000}/2025-880` } as Kunye;
    await kunyeKaydet(env, [kn]);
    const b = await hamBelge(`<p>Sentetik kira davası. Davalı T.C. kimlik no ${TCKN}. Mahkeme davayı kısmen kabul etmiştir.</p>`);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "bedesten/getir": belgeYaniti({ ...b, metin: `Sentetik kira davası. Davalı T.C. kimlik no ${TCKN}. Mahkeme davayı kısmen kabul etmiştir.` }) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const canli = await kararGetir(ctx, { kimlik: kn.kimlik }); // arşiv kapalı bağlam: canlıdan
    expect(canli.zarf.kaynak).toBe("bedesten");
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toHaveLength(1);

    // Kuyruk tüketicisi ham baytlardan metni çıkarıp arşive yazar: D1'deki hiçbir metin sütununda ham TCKN yok.
    const m = ileti(kuyruk.gonderilen[0]);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    const parcalar = await DB.prepare("SELECT ham, normal, kok FROM parca WHERE belge_kimlik = ?1").bind(belgeKimligi(kn)).all<{ ham: string; normal: string; kok: string }>();
    expect(parcalar.results.length).toBeGreaterThan(0);
    expect(JSON.stringify(parcalar.results)).not.toContain(TCKN);
    expect(JSON.stringify(parcalar.results)).toContain("[TCKN]");
    const satir = await DB.prepare("SELECT kunye_json FROM belge WHERE kimlik = ?1").bind(belgeKimligi(kn)).first<{ kunye_json: string }>();
    expect(satir?.kunye_json ?? "").not.toContain(TCKN);

    // Aynı karar bu kez ARŞİVDEN okunur: maskeli metin, canlıya gidilmez.
    const bekci2 = sahteBekci({});
    const ikinci = await kararGetir({ ...baglam(new SahteKuyruk(), bekci2).ctx, arsiv: ab }, { kimlik: kn.kimlik });
    expect(ikinci.zarf.kaynak).toBe("arsiv");
    expect(ikinci.belge!.metin).toContain("[TCKN]");
    expect(JSON.stringify(ikinci.zarf)).not.toContain(TCKN);
    expect(bekci2.cagrilar).toEqual([]);
  });

  test("kuyruk_gonderimi_dusarsa_yanit_etkilenmez", async () => {
    const uuid = `u-${crypto.randomUUID()}`;
    const kn = yargitayKunye(uuid);
    await kunyeKaydet(env, [kn]);
    const kuyruk = new SahteKuyruk();
    kuyruk.sendHatasi = true;
    const bekci = sahteBekci({ "yargitay/getir": belgeYaniti(await hamBelge(KARAR_HTML)) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const r = await kararGetir(ctx, { kimlik: kn.kimlik });
    expect(r.zarf.durum).toBe("sonuc_var");
    await Promise.all(arkaPlan);
    expect(errSpy.mock.calls.map((c) => String(c[0]))).toContain(JSON.stringify({ olay: "arsiv_kuyruk_hatasi" }));
  });
});

describe("mevzuat_getir: hamArsivle noktası kuyruğa da gönderir", () => {
  const KN = bedestenMevzuat("104383", "6698", "SENTETİK KİŞİSEL VERİLER KANUNU");
  /** KV testler arasında kalır: önceki testin okuduğu kanun yanıt önbelleğinden (`y…`) gelirse kaynağa gidilmez, kuyruğa ileti düşmez. */
  async function yanitOnbelleginiBosalt(): Promise<void> {
    for (const { name } of (await env.KUNYE_KV.list({ prefix: "y" })).keys) await env.KUNYE_KV.delete(name);
  }
  beforeEach(yanitOnbelleginiBosalt);

  test("tam_metin_alinamayinca_listeden_donen_maddenin_yalniz_hami_saklanir", async () => {
    // 1512 m.157 Haziran 2025'te kaldırıldı, listede 2008 metniyle duruyor: arşive yazılsaydı oradan bugünün tarihiyle, eski olabileceği söylenmeden dönerdi.
    const noterlik = bedestenMevzuat("101512", "1512", "SENTETİK NOTERLİK KANUNU");
    const madde = await hamBelge("<p>Madde 157 – (Değişik: 23/1/2008-5728/360 md.) Sentetik eski metin.</p>");
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({
      "bedesten/mevzuat_ara": arama([noterlik]),
      "bedesten/mevzuat_metni": hata("http_404", "belge_servisi"),
      "bedesten/madde_agaci": arama([maddeDugumu("m157", "157")]),
      "bedesten/madde_getir": belgeYaniti({ ...madde, metin: "Madde 157 – (Değişik: 23/1/2008-5728/360 md.) Sentetik eski metin." }),
    });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const z = await mevzuatGetirZarfi(ctx, { mevzuat_no: "1512", madde: "157", depth: "full" });
    expect([z.durum, z.uyari]).toEqual(["sonuc_var", ["metin_eski_olabilir"]]);
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toEqual([]);
    expect(await belgeSatiri(belgeKimligi(noterlik))).toBeNull();
    expect(await env.HAM.head(hamAnahtari("bedesten", noterlik.kimlik, madde.ham_sha256)!)).not.toBeNull();
  });

  test("kesilen_dugum_metninin_hami_kesilmeden_gider", async () => {
    // Kaynak, düğümü olmayan 5/A'yı 5'in metnine katıyor: ajana yalnız 5 döner, arşive kaynağın verdiği metin gider.
    const html = "<p>MADDE 5- (1) Beşinci madde metni.</p><p>MADDE 5/A- (1) Harfli madde metni.</p>";
    const madde = await hamBelge(html);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({
      "bedesten/mevzuat_ara": arama([KN]),
      "bedesten/mevzuat_metni": hata("http_404", "belge_servisi"),
      "bedesten/madde_agaci": arama([maddeDugumu("m5", "5")]),
      "bedesten/madde_getir": belgeYaniti({ ...madde, metin: "MADDE 5- (1) Beşinci madde metni.\nMADDE 5/A- (1) Harfli madde metni." }),
    });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const z = await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", madde: "5", depth: "full" });
    expect(z.belgeler[0]!.metin).toBe("MADDE 5- (1) Beşinci madde metni.");
    await Promise.all(arkaPlan);
    const ham = await env.HAM.get(hamAnahtari("bedesten", KN.kimlik, madde.ham_sha256)!);
    expect(await ham!.text()).toBe(html);
  });

  test("istenen_madde_olmayan_dugum_metninin_yalniz_hami_saklanir_kanunun_tamami_kuyruga_gider", async () => {
    // Tam metinde 2 yok; listede 2 numaralı düğümün metni 1/A (ölçülen örnek: 6100'de 183 numaralı ikinci düğüm 183/A'dır).
    const yanlis = await hamBelge("<p>MADDE 1/A- (1) Harfli madde metni.</p>");
    const tam = await hamBelge("<p>SENTETİK KANUN</p><p>MADDE 1- (1) Birinci madde metni.</p><p>MADDE 1/A- (1) Harfli madde metni.</p><p>MADDE 3- (1) Üçüncü madde metni.</p>");
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({
      "bedesten/mevzuat_ara": arama([KN]),
      "bedesten/madde_agaci": arama([maddeDugumu("m1", "1"), maddeDugumu("m2", "2"), maddeDugumu("m3", "3")]),
      "bedesten/madde_getir": belgeYaniti({ ...yanlis, metin: "MADDE 1/A- (1) Harfli madde metni." }),
      "bedesten/mevzuat_metni": belgeYaniti({ ...tam, metin: "SENTETİK KANUN\nMADDE 1- (1) Birinci madde metni.\nMADDE 1/A- (1) Harfli madde metni.\nMADDE 3- (1) Üçüncü madde metni." }),
    });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const z = await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", madde: "2", depth: "full" });
    expect([z.durum, z.belgeler]).toEqual(["kaynak_erisilemedi", []]);
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen.map((g) => { const { ham_sha256, tamlik } = g as { ham_sha256: string; tamlik: string }; return { ham_sha256, tamlik }; })).toEqual([{ ham_sha256: tam.ham_sha256, tamlik: "tam" }]);
    expect(await env.HAM.head(hamAnahtari("bedesten", KN.kimlik, yanlis.ham_sha256)!)).not.toBeNull();
  });

  test("tum_kanun_metni_tam_olarak_kuyruga_gider", async () => {
    const tam = await hamBelge(KANUN_HTML);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "bedesten/mevzuat_ara": arama([KN]), "bedesten/mevzuat_metni": belgeYaniti({ ...tam, metin: "SENTETİK KANUN\nMADDE 1- (1) Birinci madde metni." }) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const z = await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", depth: "full" });
    expect(z.durum).toBe("sonuc_var");
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toHaveLength(1);
    expect(kuyruk.gonderilen[0]).toMatchObject({ kaynak: "bedesten", kimlik: KN.kimlik, ham_sha256: tam.ham_sha256, tamlik: "tam" });
  });

  test.each(["1/A", "1"])("bedesten_tam_metninden_ayiklanan_maddede_tam_kanun_tam_olarak_gider: madde %s", async (istenen) => {
    const html = "<html><body><h1>SENTETİK KANUN</h1><p>MADDE 1- (1) Birinci madde metni.</p><p>MADDE 1/A- (1) Harfli madde metni.</p></body></html>";
    const tam = await hamBelge(html);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({
      "bedesten/mevzuat_ara": arama([KN]),
      "bedesten/mevzuat_metni": belgeYaniti({ ...tam, metin: "SENTETİK KANUN\nMADDE 1- (1) Birinci madde metni.\nMADDE 1/A- (1) Harfli madde metni." }),
    });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const z = await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", madde: istenen, depth: "full" });
    expect(z.belgeler[0]!.metin).toBe(`MADDE ${istenen}- (1) ${istenen === "1" ? "Birinci" : "Harfli"} madde metni.`);
    expect(bekci.cagrilar).toEqual(["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"]);
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toHaveLength(1);
    expect(kuyruk.gonderilen[0]).toMatchObject({ kaynak: "bedesten", kimlik: KN.kimlik, ham_sha256: tam.ham_sha256, tamlik: "tam" }); // ayıklanan madde değil, kaynaktan gelen kanun
    // Uçtan uca: tüketici bütün kanunu `tam` yazar.
    const m = ileti(kuyruk.gonderilen[0]);
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(await belgeSatiri(belgeKimligi(KN))).toMatchObject({ tamlik: "tam" });
  });

  test("ayni_kanundan_ikinci_madde_istegi_parca_yazmaz_ve_yeniden_gommez", async () => {
    // Kaynaktan her okunuşta kanunun tamamı kuyruğa gider: metin değişmediyse ikinci ileti belge satırındaki alınma zamanından başka bir şey yazmamalıdır (6102'nin tam yazımı yaklaşık 4.700 satır).
    const tam = await hamBelge(KANUN_HTML);
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "bedesten/mevzuat_ara": arama([KN]), "bedesten/mevzuat_metni": belgeYaniti({ ...tam, metin: "SENTETİK KANUN\nMADDE 1- (1) Birinci madde metni.\nMADDE 2- (1) İkinci madde metni." }) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const iste = async (madde: string): Promise<void> => {
      await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", madde });
      await Promise.all(arkaPlan);
    };
    await iste("1");
    await iste("2"); // metin yanıt önbelleğinden gelir: ne kaynağa gidilir ne kuyruğa ileti düşer
    expect([bekci.cagrilar, kuyruk.gonderilen.length]).toEqual([["bedesten/mevzuat_ara", "bedesten/mevzuat_metni"], 1]);
    await yanitOnbelleginiBosalt(); // önbelleğin süresi dolunca metin kaynaktan yeniden okunur
    await iste("2");
    expect(kuyruk.gonderilen.map((g) => (g as { ham_sha256: string }).ham_sha256)).toEqual([tam.ham_sha256, tam.ham_sha256]);

    const { db, kayit } = izlenenDb(DB);
    const izlenen = sahteBaglam({ env: baglamEnv(db) });
    const isle = async (sira: number, zaman: string) => {
      const m = ileti(kuyruk.gonderilen[sira], { timestamp: new Date(zaman) });
      await arsivKuyruguIsle(toplu(m), env, izlenen);
      expect(m.ackSayisi).toBe(1);
      const parcalar = await DB.prepare("SELECT rowid AS satir, ham FROM parca WHERE belge_kimlik = ?1 ORDER BY sira").bind(belgeKimligi(KN)).all();
      const sayac = await DB.prepare("SELECT kullanilan FROM kota WHERE kalem = 'd1_yazilan_satir'").first<{ kullanilan: number }>();
      return { parcalar: parcalar.results, topluYazim: kayit.satirlar.length, gomulen: izlenen.gomulenler.length, sayac: sayac!.kullanilan };
    };
    const ilk = await isle(0, "2026-12-20T09:15:00.000Z");
    expect(ilk.parcalar.length).toBeGreaterThanOrEqual(2);
    expect([ilk.topluYazim, ilk.gomulen]).toEqual([1, ilk.parcalar.length]);
    // Parçalar aynı satırlarda (silinip yeniden yazılmadı); toplu yazım ve gömme yok; yazılan tek satır belgenin alınma zamanıdır.
    expect(await isle(1, "2026-12-20T10:15:00.000Z")).toEqual({ ...ilk, sayac: ilk.sayac + 1 });
    expect(await belgeSatiri(belgeKimligi(KN))).toMatchObject({ tamlik: "tam", ham_sha256: tam.ham_sha256, alinma_zamani: "2026-12-20T10:15:00.000Z" });
  });

  test("eski_kismi_kayit_tam_metin_okununca_gider_daha_az_parcali_olsa_da", async () => {
    // Önceki sürüm düğüm metnini denetlemeden `kismi` saklıyordu: kayıtta başka maddelerin metni olabilir.
    const eski = await hamKoy("bedesten", KN.kimlik, [183, 184, 185].map((n) => `<p>MADDE ${n}- (1) Yanlış düğüm metni.</p>`).join(""), KN, { tamlik: "kismi" });
    await arsivKuyruguIsle(toplu(ileti(eski.govde)), env, ab);
    expect(await belgeSatiri(belgeKimligi(KN))).toMatchObject({ tamlik: "kismi", ham_sha256: eski.sha });

    const tam = await hamBelge("<p>SENTETİK KANUN</p><p>MADDE 1- (1) Birinci madde metni.</p><p>MADDE 1/A- (1) Harfli madde metni.</p>");
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({
      "bedesten/mevzuat_ara": arama([KN]),
      "bedesten/mevzuat_metni": belgeYaniti({ ...tam, metin: "SENTETİK KANUN\nMADDE 1- (1) Birinci madde metni.\nMADDE 1/A- (1) Harfli madde metni." }),
    });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", madde: "1/A" });
    await Promise.all(arkaPlan);
    await arsivKuyruguIsle(toplu(ileti(kuyruk.gonderilen[0])), env, ab);
    expect(await belgeSatiri(belgeKimligi(KN))).toMatchObject({ tamlik: "tam", ham_sha256: tam.ham_sha256 });
    const metin = (await sicakBelgeGetir(ab, belgeKimligi(KN)))!.metin;
    expect(metin).toContain("Harfli madde metni");
    expect(metin).not.toContain("Yanlış düğüm metni");
  });

  test("mevzuat_gov_yedeginde_madde_istense_de_tam_kanun_metni_tam_olarak_gider", async () => {
    const tam = await hamBelge(KANUN_HTML);
    const kuyruk = new SahteKuyruk();
    const govKunye = { ...KN, kaynak: "mevzuat_gov", kimlik: "mevzuat_gov:1.5.6698", tur: "1", tertip: "5" } as MevzuatKunye;
    const bekci = sahteBekci({
      "bedesten/mevzuat_ara": arama([KN]),
      "bedesten/madde_agaci": arama([maddeDugumu("m1", "1")]),
      "bedesten/madde_getir": hata("http_404", "belge_servisi"),
      "bedesten/mevzuat_metni": hata("http_404", "belge_servisi"),
      "mevzuat_gov/ara": arama([govKunye]),
      "mevzuat_gov/metin": belgeYaniti({ ...tam, metin: "SENTETİK KANUN\nMADDE 1- (1) Birinci madde metni.\nMADDE 2- (1) İkinci madde metni." }),
    });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", madde: "1", depth: "full" });
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toHaveLength(1);
    expect(kuyruk.gonderilen[0]).toMatchObject({ kaynak: "mevzuat_gov", kimlik: "mevzuat_gov:1.5.6698", ham_sha256: tam.ham_sha256, tamlik: "tam" });
    // Künye arşivin tanıdığı kanun künyesidir (tr://kanun/6698'e çözülür).
    expect(belgeKimligi((kuyruk.gonderilen[0] as { kunye: MevzuatKunye }).kunye)).toBe("tr://kanun/6698");
  });

  test("mulga_belgenin_yalniz_hami_yazilir_kuyruga_girmez", async () => {
    const tam = await hamBelge("<p>818 SAYILI SENTETİK KANUN</p><p>Madde 1 – Birinci madde.</p>");
    const mulga = mulgaKunye("MULGA");
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({ "bedesten/mevzuat_ara": arama([mulga]), "bedesten/mevzuat_metni": belgeYaniti({ ...tam, metin: "818 SAYILI SENTETİK KANUN\nMadde 1 – Birinci madde." }) });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    const z = await mevzuatGetirZarfi(ctx, { mevzuat_no: "818", depth: "full" });
    expect([z.durum, z.uyari]).toEqual(["sonuc_var", ["mulga_mevzuat"]]);
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen).toEqual([]);
    expect(await env.HAM.head(hamAnahtari("bedesten", mulga.kimlik, tam.ham_sha256)!)).not.toBeNull();
  });

  test("gerekce_ham_yazilir_ama_kuyruga_girmez_kanun_metnini_ezmesin", async () => {
    const tam = await hamBelge(KANUN_HTML);
    const gerekce = await hamBelge("<p>Sentetik gerekçe metni: neden bu kanun çıkarıldı.</p>");
    const kuyruk = new SahteKuyruk();
    const bekci = sahteBekci({
      "bedesten/mevzuat_ara": arama([{ ...KN, gerekce_id: "G77" } as MevzuatKunye]),
      "bedesten/mevzuat_metni": belgeYaniti({ ...tam, metin: "SENTETİK KANUN\nMADDE 1- (1) Birinci madde metni." }),
      "bedesten/gerekce_getir": belgeYaniti({ ...gerekce, metin: "Sentetik gerekçe metni: neden bu kanun çıkarıldı." }),
    });
    const { ctx, arkaPlan } = baglam(kuyruk, bekci);
    await mevzuatGetirZarfi(ctx, { mevzuat_no: "6698", gerekce: true, depth: "full" });
    await Promise.all(arkaPlan);
    expect(kuyruk.gonderilen.map((g) => (g as { ham_sha256: string }).ham_sha256)).toEqual([tam.ham_sha256]); // yalnız kanun metni
    expect(await env.HAM.head(hamAnahtari("bedesten", KN.kimlik, gerekce.ham_sha256)!)).not.toBeNull(); // gerekçenin ham'ı yine R2'de
  });
});

// =============================================================================================================
// Worker girişi
// =============================================================================================================

describe("Worker'ın varsayılan dışa aktarımı", () => {
  test("queue_isleyicisi_fetch_ve_scheduled_yaninda_baglidir", async () => {
    expect(typeof worker.queue).toBe("function");
    expect(typeof worker.fetch).toBe("function");
    expect(typeof worker.scheduled).toBe("function");
    // Geçersiz bir ileti gövdesi: işleyici fırlatmaz, ileti yeniden denenir (DLQ yolu); gerçek bağlamalara dokunulmaz.
    const m = ileti({ gecersiz: true });
    await worker.queue(toplu(m), env);
    expect(m.retryler).toHaveLength(1);
    expect(m.ackSayisi).toBe(0);
  });
});

void SAAT;
