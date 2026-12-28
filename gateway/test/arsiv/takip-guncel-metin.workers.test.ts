// Gece takibi yönetmelik ve tebliği mevzuat.gov.tr'den yeniler (`guncel-metin.ts`): kaynak seçimi, işlenmemiş değişiklik, istek sınırları ve tazeleme.
//
// D1 ve R2 gerçek yerel sürümleridir; bekçi sahtedir, hiçbir sınama ağa çıkmaz. Adlar ve metinler sentetiktir. Kuyruk kayıtları canlıdaki biçimdedir: `{id, gun, grup, durum, turler, hedefler, tekrar, bulundu, bul}`.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { belgeYaz, sicakBelgeGetir } from "../../src/arsiv/sicak-depo";
import {
  baslikAnahtari,
  GOV_METIN_AZAMI,
  gunEkle,
  gunlukTakip,
  TAKIP_BEKLEYEN_ADI,
  TAKIP_HATALAR_ADI,
  TAKIP_ISTEK_AZAMI,
  TAKIP_SON_GUN_ADI,
  TAKIP_SON_OZET_ADI,
  TAKIP_TURLER_ADI,
  type TakipDikisi,
} from "../../src/arsiv/takip";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { Env } from "../../src/env";
import type { BekciUcu } from "../../src/federasyon";
import { HEDEF_TUR_KODLARI } from "../../src/mevzuat-turleri";
import { sha256Hex } from "../../src/ozet";
import { MevzuatKunye, RGKalemi, type Belge, type CagriSonucu } from "../../src/tipler";
import { rgUri } from "../../src/tr-uri";
import aktifJson from "../manifestler/aktif.json";
import { DB, sahteBaglam, temizle, type SahteBaglam } from "./sicak-ortak";

type Govde = Record<string, any>;
type Manifestler = NonNullable<TakipDikisi["manifestler"]>;
const AKTIF = aktifJson as unknown as Manifestler;

// --- sahte bekçi ve veri kurucuları --------------------------------------------------------------------------

type Isleyici = (govde: Govde) => CagriSonucu;
class SahteBekci {
  readonly cagrilar: { kaynak: string; islem: string; govde: Govde }[] = [];
  readonly #isleyiciler = new Map<string, Isleyici>();
  ayarla(anahtar: string, yanit: Isleyici | CagriSonucu): this {
    this.#isleyiciler.set(anahtar, typeof yanit === "function" ? yanit : () => yanit);
    return this;
  }
  ucu = (): BekciUcu => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      const govde = structuredClone(istek.govde) as Govde;
      this.cagrilar.push({ kaynak: istek.kaynak, islem: istek.islem, govde });
      return this.#isleyiciler.get(`${istek.kaynak}/${istek.islem}`)?.(govde) ?? { tamam: false, sebep: "ayristirma", ayrinti: "sahte_yanit_yok" };
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali" }) as BekciDurumu,
  });
  sayi = (anahtar: string): number => this.cagrilar.filter((c) => `${c.kaynak}/${c.islem}` === anahtar).length;
  govNolari = (): string[] => this.cagrilar.flatMap((c) => (c.kaynak === "mevzuat_gov" ? [String(c.govde.no)] : []));
  arananlar = (): string[] => this.cagrilar.flatMap((c) => (c.islem === "mevzuat_ara" ? [String(c.govde.phrase ?? c.govde.mevzuat_no)] : []));
}

const hata = (sebep: string): CagriSonucu => ({ tamam: false, sebep }) as CagriSonucu;

function kunyeKur(no: string, ad: string, o: { tur?: string; tertip?: string | null; rg?: string | null } = {}): MevzuatKunye {
  const tur = o.tur ?? "KKY";
  return MevzuatKunye.parse({
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:b${no}`,
    mevzuat_no: no,
    ad,
    tur,
    tertip: o.tertip === undefined ? "5" : o.tertip,
    rg_tarihi: o.rg ?? null,
    rg_sayisi: null,
    gerekce_id: null,
    resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/b${no}`,
    tr_uri: tur === "KANUN" ? `tr://kanun/${no}` : null,
  });
}

/** Yönetmelik metni; `son`: metne işlenmiş son değişikliğin notu (`10/12/2026-33455`). */
const metinKur = (ad: string, son?: string, ek = ""): string => `${ad}\nMADDE 1- (1) Sentetik hüküm.${son === undefined ? "" : ` (Değişik ibare:RG-${son})`}\nMADDE 2- (1) Sentetik ikinci hüküm.${ek}`;

async function belgeKur(metin: string, kunye: Belge["kunye"] = null, html = `<p>${metin}</p>`): Promise<Belge> {
  const bayt = new TextEncoder().encode(html);
  let ikili = "";
  for (const b of bayt) ikili += String.fromCharCode(b);
  return { kunye, mime: "text/html", metin, ham_sha256: await sha256Hex(bayt), ham_b64: btoa(ikili), uyarilar: [] };
}

async function arsiveKoy(kunye: MevzuatKunye, metin: string, o: { kaynak?: string; alinma?: string } = {}): Promise<void> {
  await belgeYaz(ab, { belge: await belgeKur(metin, kunye), kaynak: o.kaynak ?? "bedesten", kaynak_kolu: "canli", tamlik: "tam", alinma_zamani: o.alinma ?? TAZE, vektorle: false });
}

/** Değişiklik belgesi adayı: değiştirilen (eski) belge `ad`dır. */
const aday = (id: string, ad: string, o: Record<string, unknown> = {}) => ({
  id: `rg:${id}`,
  gun: `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}`,
  grup: "yonetmelik",
  durum: "hazir",
  turler: [...HEDEF_TUR_KODLARI.yonetmelik],
  hedefler: [{ t: "ad", ad, r: "temel" }],
  tekrar: [],
  bulundu: false,
  bul: 0,
  ...o,
});

function kalem(gun: string, sira: number, baslik: string): RGKalemi {
  const g8 = gun.replaceAll("-", "");
  const url = `https://www.resmigazete.gov.tr/eskiler/${gun.slice(0, 4)}/${gun.slice(5, 7)}/${g8}-${sira}.htm`;
  return RGKalemi.parse({ tip: "rg", kaynak: "resmi_gazete", kimlik: `rg:${g8}-${sira}`, tarih: gun, mukerrer: null, sira, baslik, url, bicim: "htm", resmi_link: url, tr_uri: rgUri(gun, null, sira) });
}

// --- ortam ---------------------------------------------------------------------------------------------------

/** 21 Aralık 2026 03.30 (İstanbul). */
const BUGUN = "2026-12-21";
const an = (gun: string): Date => new Date(`${gun}T00:30:00.000Z`);
/** Tazelemeye girmeyen kayıt: bu gece okunmuş sayılır. */
const TAZE = an(BUGUN).toISOString();

let ab: SahteBaglam;
/** Arşiv kuyruğuna giden kaynak kimlikleri. */
let gonderilen: string[];
let logSpy: MockInstance<typeof console.log>;
beforeEach(async () => {
  await temizle();
  gonderilen = [];
  const kuyruk = { metrics: async () => ({ backlogCount: 0 }), send: async (g: { kimlik: string }) => void gonderilen.push(g.kimlik), sendBatch: async () => undefined };
  ab = sahteBaglam({ env: Object.create(env, { ARSIV_KUYRUK: { value: kuyruk, enumerable: true } }) as Env, saat: () => an(BUGUN) });
  logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function durumYaz(ad: string, deger: unknown): Promise<void> {
  await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2026-12-01T00:00:00.000+03:00') ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json").bind(ad, JSON.stringify(deger)).run();
}
async function durumOku(ad: string): Promise<any> {
  const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(ad).first<{ deger_json: string }>();
  return s === null ? null : JSON.parse(s.deger_json);
}
const kuyrukta = async (): Promise<Govde[]> => ((await durumOku(TAKIP_BEKLEYEN_ADI))?.liste ?? []) as Govde[];
const kuyrugaKoy = (...liste: unknown[]): Promise<void> => durumYaz(TAKIP_BEKLEYEN_ADI, { liste });
const kayit = (no: string) => DB.prepare("SELECT kaynak, alinma_zamani FROM belge WHERE kimlik = ?1").bind(`bedesten_mevzuat:b${no}`).first<{ kaynak: string; alinma_zamani: string }>();
const arsivMetni = async (no: string): Promise<string | undefined> => (await sicakBelgeGetir(ab, `bedesten_mevzuat:b${no}`))?.metin;
const olaylar = (olay: string): Govde[] => logSpy.mock.calls.flatMap((c) => (String(c[0]).startsWith("{") ? [JSON.parse(String(c[0])) as Govde] : [])).filter((o) => o.olay === olay);

/** Kaynakta bulunan belgeler; `gov`: numara → mevzuat.gov.tr yanıtı, `bedesten`: numara → Bedesten metni. */
type Kaynaklar = { kunyeler: MevzuatKunye[]; gov?: Record<string, string | CagriSonucu>; bedesten?: Record<string, string | CagriSonucu> };
async function bekciKur({ kunyeler, gov = {}, bedesten = {} }: Kaynaklar): Promise<SahteBekci> {
  const coz = async (t: Record<string, string | CagriSonucu>) => new Map(await Promise.all(Object.entries(t).map(async ([no, y]) => [no, typeof y === "string" ? ({ tamam: true, veri: await belgeKur(y) } as CagriSonucu) : y] as const)));
  const [g, b] = [await coz(gov), await coz(bedesten)];
  return new SahteBekci()
    .ayarla("bedesten/mevzuat_ara", (x) => {
      const yalin = (ad: string): string => baslikAnahtari(ad.replace(/[():.]/g, " ")); // aranan ifade noktalamasız gelir
      const ogeler = kunyeler.filter((k) => (x.mevzuat_no === undefined ? yalin(k.ad) === yalin(x.phrase) : k.mevzuat_no === x.mevzuat_no));
      return { tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } };
    })
    .ayarla("mevzuat_gov/metin", (x) => g.get(x.no) ?? hata("ayristirma"))
    .ayarla("bedesten/mevzuat_metni", (x) => b.get(String(x.mevzuat_id).slice(1)) ?? hata("ayristirma"));
}

/** Bir gece; Resmî Gazete günleri okunmuş sayılır. */
async function gece(bekci: SahteBekci, o: { gun?: string; manifestler?: Manifestler; sonGun?: string } = {}) {
  const gun = o.gun ?? BUGUN;
  await durumYaz(TAKIP_SON_GUN_ADI, { gun: o.sonGun ?? gunEkle(gun, -1) });
  await durumYaz(TAKIP_TURLER_ADI, { turler: { KKY: { count: 1, tarih: null } } });
  if ((await durumOku(TAKIP_SON_OZET_ADI)) === null) await durumYaz(TAKIP_SON_OZET_ADI, { kural: 2, eski_gunler: [] });
  const sonuc = await gunlukTakip(ab.env, ab, an(gun), { manifestler: o.manifestler ?? AKTIF, bekci: bekci.ucu });
  expect(sonuc.istek).toBe(bekci.cagrilar.length);
  expect(sonuc.istek).toBeLessThanOrEqual(TAKIP_ISTEK_AZAMI);
  expect(bekci.sayi("mevzuat_gov/metin")).toBeLessThanOrEqual(GOV_METIN_AZAMI);
  expect(sonuc.uyarilar).not.toContain("takip_beklenmeyen_hata");
  return sonuc;
}

const AD = "Sentetik Mesafeli Satış Yönetmeliği";
const NO = "20237";
const KUNYE = kunyeKur(NO, AD);
/** 10 Aralık'ta yayımlanan değişiklik; metne işlenince notu budur. */
const ADAY = () => aday("20261210-1", AD);
const YENI_NOT = "10/12/2026-33455";
const ESKI_NOT = "10/8/2024-32628";

// =============================================================================================================

describe("yönetmelik ve tebliğ metni mevzuat.gov.tr'den yenilenir", () => {
  test("yeni metin yazılır: kaynak mevzuat_gov, kayıt arşivdeki kayıt; ham da o kaynakla saklanır, Bedesten'in metni istenmez, aday kapanır", async () => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(ADAY());
    const b = await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: metinKur(AD, YENI_NOT) } });
    const sonuc = await gece(b);
    expect(b.cagrilar.find((c) => c.kaynak === "mevzuat_gov")).toEqual({ kaynak: "mevzuat_gov", islem: "metin", govde: { tur: 7, no: NO, tertip: "5" } });
    expect(b.sayi("bedesten/mevzuat_metni")).toBe(0);
    expect(sonuc.guncellenen).toBe(1);
    expect(await kayit(NO)).toEqual({ kaynak: "mevzuat_gov", alinma_zamani: an(BUGUN).toISOString() });
    expect(await arsivMetni(NO)).toContain(YENI_NOT);
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM belge WHERE tur = 'mevzuat'").first<{ n: number }>())?.n).toBe(1);
    expect((await env.HAM.list({ prefix: "ham/mevzuat_gov/" })).objects).toHaveLength(1);
    expect(await kuyrukta()).toEqual([]);
  });

  test("tebliğ de aynı yoldan yenilenir; adındaki sıra numarası doğrulamaya girer", async () => {
    const ad = "Sentetik Genel Tebliği (Sıra No: 334)";
    const k = kunyeKur("5334", ad, { tur: "TEBLIGLER" });
    await arsiveKoy(k, metinKur(ad));
    await kuyrugaKoy(aday("20261210-1", ad, { grup: "teblig", turler: ["TEBLIGLER"] }));
    const b = await bekciKur({ kunyeler: [k], gov: { "5334": metinKur(ad, YENI_NOT) } });
    expect((await gece(b)).guncellenen).toBe(1);
    expect(b.cagrilar.find((c) => c.kaynak === "mevzuat_gov")?.govde).toEqual({ tur: 9, no: "5334", tertip: "5" });
    expect((await kayit("5334"))?.kaynak).toBe("mevzuat_gov");
  });

  test.each<[string, string | CagriSonucu]>([
    ["http_500", hata("http_500")],
    ["zaman_asimi", hata("zaman_asimi")],
    ["http_404", hata("http_404")],
    ["okunamayan sayfa", hata("ayristirma")],
    ["başka belge", metinKur("Sentetik Başka Yönetmelik", "15/12/2026-33460")],
    ["arşivdekinden eski metin", metinKur(AD, "1/2/2020-31000")],
    ["yarım sayfa", `${AD}\nMADDE 1- (1) x (Değişik:RG-${YENI_NOT})`],
    ["boş metin", "  "],
  ])("%s: Bedesten'in metni okunur ve yazılır, aday suçlanmaz", async (_ad, yanit) => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT, " Uzun hüküm.".repeat(20)));
    await kuyrugaKoy(ADAY());
    const b = await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: yanit }, bedesten: { [NO]: metinKur(AD, "11/12/2026-33456") } });
    const sonuc = await gece(b);
    expect([b.sayi("mevzuat_gov/metin"), b.sayi("bedesten/mevzuat_metni"), sonuc.guncellenen]).toEqual([1, 1, 1]);
    expect((await kayit(NO))?.kaynak).toBe("bedesten");
    expect(await kuyrukta()).toEqual([]);
    expect(Object.keys((await durumOku(TAKIP_HATALAR_ADI))?.sayac ?? {})).toEqual([]);
  });

  test("koordinat kurulamıyorsa ya da mevzuat.gov.tr aktif değilse oraya istek gitmez, Bedesten yolu sürer", async () => {
    const tertipsiz = kunyeKur(NO, AD, { tertip: null });
    const kapali = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { durum: string }> };
    kapali.kaynaklar.mevzuat_gov!.durum = "kapali";
    for (const [k, manifestler] of [[tertipsiz, AKTIF], [KUNYE, kapali as unknown as Manifestler]] as const) {
      await temizle();
      await arsiveKoy(k, metinKur(AD, ESKI_NOT));
      await kuyrugaKoy(ADAY());
      const b = await bekciKur({ kunyeler: [k], gov: { [NO]: metinKur(AD, YENI_NOT) }, bedesten: { [NO]: metinKur(AD, YENI_NOT) } });
      expect((await gece(b, { manifestler })).guncellenen).toBe(1);
      expect(b.sayi("mevzuat_gov/metin")).toBe(0);
    }
  });

  test("kanunun metni mevzuat.gov.tr'den istenmez", async () => {
    const k = kunyeKur("7601", "Sentetik Usul Kanunu", { tur: "KANUN", rg: "2026-12-20" });
    await kuyrugaKoy(aday("20261220-1", k.ad, { grup: "kanun", turler: ["KANUN"], hedefler: [{ t: "ad", ad: k.ad }] }));
    const b = await bekciKur({ kunyeler: [k], bedesten: { "7601": "MADDE 1- (1) Sentetik." } });
    expect((await gece(b)).guncellenen).toBe(1);
    expect(b.sayi("mevzuat_gov/metin")).toBe(0);
  });

  test("arşivde mevzuat.gov.tr metni varken orası yanıt vermezse Bedesten'in daha yeni olmayan metni onu ezmez", async () => {
    const guncel = metinKur(AD, "24/5/2025-32909");
    await arsiveKoy(KUNYE, guncel, { kaynak: "mevzuat_gov" });
    await kuyrugaKoy(ADAY());
    const b = await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: hata("http_503") }, bedesten: { [NO]: metinKur(AD, ESKI_NOT) } });
    expect((await gece(b)).guncellenen).toBe(0);
    expect((await kayit(NO))?.kaynak).toBe("mevzuat_gov");
    expect(await arsivMetni(NO)).toContain("24/5/2025-32909");
    expect((await kuyrukta())[0]?.hedefler[0].yeniden).toBe("2026-12-24"); // değişiklik arşivdeki metinde de yok

    await kuyrugaKoy(ADAY());
    const yeni = await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: hata("http_503") }, bedesten: { [NO]: metinKur(AD, YENI_NOT) } });
    expect((await gece(yeni)).guncellenen).toBe(1); // Bedesten daha yeniyse yazılır
    expect(await arsivMetni(NO)).toContain(YENI_NOT);
  });
});

describe("değişikliği Bedesten'in göstergesi belirlemez", () => {
  test("yedek yolda Bedesten'in arşivdekinden eski metni yazılmaz (arşivdeki metin de Bedesten'den gelmiş olsa bile)", async () => {
    await arsiveKoy(KUNYE, metinKur(AD, "24/5/2025-32909"));
    await kuyrugaKoy(ADAY());
    const b = await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: hata("http_503") }, bedesten: { [NO]: metinKur(AD, ESKI_NOT) } });
    expect((await gece(b)).guncellenen).toBe(0);
    expect(await arsivMetni(NO)).toContain("24/5/2025-32909");
  });

  /** Tür göstergeleri kayıtlı bazla aynıdır: Bedesten'e göre hiçbir tür değişmemiştir. */
  const degismeyen = (b: SahteBekci): SahteBekci => b.ayarla("bedesten/mevzuat_turleri", { tamam: true, veri: { turler: [{ kod: "KKY", count: 1, last_operation_date: null }], uyarilar: [] } });

  test("değişiklik adayı tür kapısını beklemez: yayımlandığının ertesi gecesi bakılır, tür listesi onun için istenmez", async () => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
    const b = degismeyen(await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: metinKur(AD, "20/12/2026-33464") } }));
    b.ayarla("resmi_gazete/fihrist", { tamam: true, veri: { ogeler: [kalem("2026-12-20", 1, "Sentetik Mesafeli Satış Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")], toplam: 1, uyarilar: [] } });
    expect((await gece(b, { sonGun: "2026-12-19" })).guncellenen).toBe(1);
    expect(b.sayi("bedesten/mevzuat_turleri")).toBe(0);
    expect(await kuyrukta()).toEqual([]);
  });

  test("canlı kuyrukta kapısı kapalı ya da yalnız değişen türle açılmış değişiklik adayı bütün yönetmelik türlerinde aranır; yeni yayımlanan yönetmelik kapıyı bekler", async () => {
    const yeni = kunyeKur("20240", "Sentetik Yeni Yönetmelik");
    for (const k of [KUNYE, yeni]) await arsiveKoy(k, metinKur(k.ad, ESKI_NOT));
    for (const eski of [{ durum: "bekliyor" }, { durum: "hazir", turler: ["UY"] }]) {
      await kuyrugaKoy(aday("20261219-1", AD, eski), aday("20261219-2", yeni.ad, { durum: "bekliyor", hedefler: [{ t: "ad", ad: yeni.ad }] }));
      const b = degismeyen(await bekciKur({ kunyeler: [KUNYE, yeni], gov: { [NO]: metinKur(AD, "19/12/2026-33463") } }));
      await gece(b);
      expect(b.cagrilar.filter((c) => c.islem === "mevzuat_ara").map((c) => [c.govde.phrase, c.govde.turler])).toEqual([[AD, [...HEDEF_TUR_KODLARI.yonetmelik]]]);
      expect((await kuyrukta()).map((a) => [a.id, a.durum])).toEqual([["rg:20261219-2", "bekliyor"]]);
    }
  });
});

describe("mevzuat.gov.tr'nin engeli", () => {
  const IKINCI = kunyeKur("20238", "Sentetik İkinci Yönetmelik");
  const KANUN = kunyeKur("7601", "Sentetik Usul Kanunu", { tur: "KANUN", rg: "2026-12-20" });

  test.each(["http_403", "http_429", "hiz_siniri", "insan_dogrulamasi", "tls"])("%s: o gece oraya başka istek gitmez; öbür yönetmelik Bedesten'den okunur, kanun işlenir, kimse suçlanmaz", async (sebep) => {
    for (const k of [KUNYE, IKINCI]) await arsiveKoy(k, metinKur(k.ad, ESKI_NOT));
    // Hata almış kanun yönetmelikten sonra gelir: engelden sonra da işlendiği görülür.
    await kuyrugaKoy(ADAY(), aday("20261210-2", IKINCI.ad), aday("20261220-1", KANUN.ad, { grup: "kanun", turler: ["KANUN"], hedefler: [{ t: "ad", ad: KANUN.ad }] }));
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "rg:20261220-1": { n: 1, gece: "2026-12-20" } } });
    const b = await bekciKur({ kunyeler: [KUNYE, IKINCI, KANUN], gov: { [NO]: hata(sebep) }, bedesten: { [NO]: metinKur(AD, YENI_NOT), "20238": metinKur(IKINCI.ad, YENI_NOT), "7601": "MADDE 1- (1) Sentetik." } });
    const sonuc = await gece(b);
    expect(b.sayi("mevzuat_gov/metin")).toBe(1);
    expect(b.cagrilar.at(-1)).toMatchObject({ islem: "mevzuat_metni", govde: { mevzuat_id: "b7601" } });
    expect(sonuc.guncellenen).toBe(3);
    expect(sonuc.uyarilar).toContain(`takip_gov_istek_hatasi:${sebep}`);
    expect(await kuyrukta()).toEqual([]);
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac).toEqual({});
  });

  /** 20 Aralık'ın fihristinde, metni Aşama C'de okunacak bir kanun vardır. */
  const gazeteli = (b: SahteBekci, fihrist: CagriSonucu, metin: CagriSonucu): SahteBekci => b.ayarla("resmi_gazete/fihrist", fihrist).ayarla("resmi_gazete/kalem_getir", metin).ayarla("bedesten/mevzuat_turleri", { tamam: true, veri: { turler: [{ kod: "KKY", count: 1, last_operation_date: null }], uyarilar: [] } });

  const fihristi = (...kalemler: RGKalemi[]): CagriSonucu => ({ tamam: true, veri: { ogeler: kalemler, toplam: kalemler.length, uyarilar: [] } });
  const sira = (b: SahteBekci): string[] => b.cagrilar.map((c) => `${c.kaynak}/${c.islem}`);

  test("günün kanun metni yönetmelikten önce okunur: mevzuat.gov.tr'nin engeli onu etkilemez, istek sayısı değişmez", async () => {
    const rgMetni: CagriSonucu = { tamam: true, veri: await belgeKur("MADDE 1- (1) Sentetik.") };
    for (const yanit of [metinKur(AD, YENI_NOT), hata("http_403")]) {
      await temizle();
      gonderilen.length = 0;
      await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
      await kuyrugaKoy(ADAY());
      const b = gazeteli(await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: yanit }, bedesten: { [NO]: metinKur(AD, YENI_NOT) } }), fihristi(kalem("2026-12-20", 1, "Sentetik Usul Kanunu")), rgMetni);
      await gece(b, { sonGun: "2026-12-19" });
      expect(sira(b).slice(0, 6)).toEqual(["resmi_gazete/fihrist", "bedesten/mevzuat_turleri", "bedesten/mevzuat_ara", "resmi_gazete/kalem_getir", "bedesten/mevzuat_ara", "mevzuat_gov/metin"]);
      expect([b.sayi("mevzuat_gov/metin"), b.sayi("resmi_gazete/kalem_getir")]).toEqual([1, 1]);
      expect(gonderilen).toEqual(["rg:20261220-1"]);
    }
  });

  test("engelden sonra o gece Resmî Gazete'ye istek gitmez: metnini bekleyen kanun suçlanmaz, sonraki gece okunur", async () => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
    const torba = kalem("2026-12-18", 1, "Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun");
    await kuyrugaKoy(ADAY(), aday("20261218-1", torba.baslik, { grup: "kanun", turler: ["KANUN"], hedefler: [{ t: "metin", kalem: torba }] }));
    await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "rg:20261218-1": { n: 1, gece: "2026-12-20" } } }); // hata almış kanun yönetmelikten sonra gelir
    const kaynaklar = { kunyeler: [KUNYE], gov: { [NO]: hata("http_403") }, bedesten: { [NO]: metinKur(AD, YENI_NOT) } };
    const rgMetni: CagriSonucu = { tamam: true, veri: await belgeKur("MADDE 1- 5346 sayılı Kanunun 2 nci maddesi değiştirilmiştir.") };
    const bir = gazeteli(await bekciKur(kaynaklar), fihristi(), rgMetni);
    await gece(bir);
    expect(bir.sayi("resmi_gazete/kalem_getir")).toBe(0);
    expect((await kuyrukta()).map((a) => [a.id, a.hedefler[0].t])).toEqual([["rg:20261218-1", "metin"]]);
    expect(Object.keys((await durumOku(TAKIP_HATALAR_ADI)).sayac)).toEqual(["rg:20261218-1"]);
    const iki = gazeteli(await bekciKur(kaynaklar), fihristi(), rgMetni);
    await gece(iki, { gun: "2026-12-22" });
    expect(iki.sayi("resmi_gazete/kalem_getir")).toBe(1);
    expect(iki.arananlar()).toContain("5346");
  });

  test("yönetmeliğe ayrılan iki istek kanun metnine gitmez", async () => {
    const nolar = Array.from({ length: 12 }, (_, i) => String(1001 + i));
    const kanunlar = nolar.map((no) => kunyeKur(no, `Sentetik ${no} Kanunu`, { tur: "KANUN", rg: "2001-01-01" }));
    const torba = aday("20261210-9", "Sentetik Torba Kanun", { grup: "kanun", turler: ["KANUN"], kanun_no: "7603", hedefler: nolar.map((no) => ({ t: "no", no, yeniden: BUGUN })) });
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(torba, ADAY());
    const b = gazeteli(await bekciKur({ kunyeler: [KUNYE, ...kanunlar], gov: { [NO]: metinKur(AD, YENI_NOT) }, bedesten: Object.fromEntries(nolar.map((no) => [no, "MADDE 1- (1) Eski hüküm."])) }), fihristi(kalem("2026-12-20", 1, "Sentetik Usul Kanunu")), { tamam: true, veri: await belgeKur("MADDE 1- (1) Sentetik.") });
    await gece(b, { sonGun: "2026-12-19" });
    expect(sira(b).slice(-2)).toEqual(["bedesten/mevzuat_ara", "mevzuat_gov/metin"]);
    expect((await kayit(NO))?.kaynak).toBe("mevzuat_gov");
  });

  describe("engel yüzünden okunamayan kanun metni sonraki gece yeniden seçilir", () => {
    const KANUNLAR = (gun: string): RGKalemi[] => [1, 2].map((n) => kalem(gun, n, `Sentetik ${gun.slice(-2)}. Günün ${n}. Kanunu`));
    const gunluk = async (gun: string, metin: CagriSonucu | ((g: Govde) => CagriSonucu), k: Kaynaklar = { kunyeler: [] }): Promise<SahteBekci> => {
      const b = (await bekciKur(k)).ayarla("resmi_gazete/fihrist", (g) => fihristi(...KANUNLAR(g.gun))).ayarla("resmi_gazete/kalem_getir", metin).ayarla("bedesten/mevzuat_turleri", { tamam: true, veri: { turler: [{ kod: "KANUN", count: 1, last_operation_date: null }], uyarilar: [] } });
      await kuyrugaKoy(); // bulunamayan kanunların yinelenen aramaları gecenin payını yer; burada ölçülen yalnız metinlerdir
      await gece(b, { gun, sonGun: gunEkle(gun, -2) });
      return b;
    };
    const okunur = async (metin = "MADDE 1- (1) Sentetik."): Promise<CagriSonucu> => ({ tamam: true, veri: await belgeKur(metin) });
    const bekleyenMetinler = async (): Promise<string[]> => ((await durumOku(TAKIP_HATALAR_ADI))?.metin_bekler ?? []).map((k: RGKalemi) => k.kimlik);

    test.each(["http_403", "hiz_siniri", "zaman_asimi"])("%s: iki kalem de bekler; ertesi gece günün yeni kalemlerinden sonra okunur ve listeden düşer", async (sebep) => {
      await gunluk("2026-12-21", hata(sebep));
      expect(await bekleyenMetinler()).toEqual(["rg:20261220-1", "rg:20261220-2"]);
      expect(gonderilen).toEqual([]);
      const b = await gunluk("2026-12-22", await okunur());
      expect(gonderilen).toEqual(["rg:20261221-1", "rg:20261221-2", "rg:20261220-1", "rg:20261220-2"]);
      expect(b.cagrilar.filter((c) => c.kaynak === "resmi_gazete")).toHaveLength(5);
      expect(await bekleyenMetinler()).toEqual([]);
      expect(Object.keys((await durumOku(TAKIP_HATALAR_ADI)).sayac).filter((a) => a.startsWith("kaynak:"))).toEqual([]);
    });

    test("hep düşen sayfa beş geceden sonra haftada bir istenir, öbürlerini bekletmez", async () => {
      const metin = await okunur();
      await gunluk("2026-12-21", metin);
      const denenen: string[] = [];
      for (let gun = "2026-12-22"; gun <= "2027-01-05"; gun = gunEkle(gun, 1)) {
        const b = await gunluk(gun, (g) => (String(g.url).includes("20261221-1") ? hata("http_503") : metin));
        if (b.cagrilar.some((c) => String(c.govde.url).includes("20261221-1"))) denenen.push(gun);
        expect(gonderilen).toContain(`rg:${gunEkle(gun, -1).replaceAll("-", "")}-2`);
      }
      expect(denenen).toEqual(["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2027-01-02"]);
      expect(await bekleyenMetinler()).toEqual(["rg:20261221-1"]);
    });

    test("geç okunan metnin değiştirdikleri kuyruktaki kanunun hedefi olur; kaynakta okunup kapanmış kanunun numaraları «yenilenmedi» diye yazılmaz", async () => {
      const metin = "MADDE 1- 5346 sayılı Kanunun 2 nci maddesi değiştirilmiştir.";
      await durumYaz(TAKIP_HATALAR_ADI, { metin_bekler: KANUNLAR("2026-12-19") });
      const [acik] = KANUNLAR("2026-12-19");
      await kuyrugaKoy(aday("20261219-1", acik!.baslik, { grup: "kanun", turler: ["KANUN"], hedefler: [{ t: "ad", ad: acik!.baslik, yeniden: "2027-01-10" }] }));
      const b = (await bekciKur({ kunyeler: [] })).ayarla("resmi_gazete/kalem_getir", await okunur(metin));
      await gece(b);
      expect(gonderilen).toEqual(["rg:20261219-1", "rg:20261219-2"]);
      expect((await kuyrukta()).map((a) => [a.id, a.hedefler.map((h: Govde) => h.no ?? h.t)])).toEqual([["rg:20261219-1", ["ad", "5346"]]]);
      expect((await durumOku(TAKIP_HATALAR_ADI)).disarida).toEqual([]);
    });

    // Gün bir daha okunmaz: istek payı yetmediği için istenmeyen metin de kaynak hatası almış gibi kaybolurdu.
    describe("istek payı yetmediği için istenmeyen metin kaybolmaz", () => {
      const gunleri = async (kanunlar: Record<string, number>, o: { gun: string; sonGun: string; metin?: CagriSonucu }): Promise<SahteBekci> => {
        const b = (await bekciKur({ kunyeler: [] }))
          .ayarla("resmi_gazete/fihrist", (g) => fihristi(...Array.from({ length: kanunlar[String(g.gun)] ?? 0 }, (_, i) => kalem(g.gun, i + 1, `Sentetik ${String(g.gun).slice(-2)}. Günün ${i + 1}. Kanunu`))))
          .ayarla("resmi_gazete/kalem_getir", o.metin ?? (await okunur()))
          .ayarla("bedesten/mevzuat_turleri", { tamam: true, veri: { turler: [{ kod: "KANUN", count: 1, last_operation_date: null }], uyarilar: [] } });
        await kuyrugaKoy();
        await gece(b, { gun: o.gun, sonGun: o.sonGun });
        return b;
      };

      test("Resmî Gazete payını günlerin fihristi bitirdiyse kanunların metni sonraki gece okunur", async () => {
        const bir = await gunleri({ "2026-12-17": 1, "2026-12-20": 2 }, { gun: "2026-12-21", sonGun: "2026-12-15" });
        expect([bir.sayi("resmi_gazete/fihrist"), bir.sayi("resmi_gazete/kalem_getir")]).toEqual([5, 0]);
        expect((await bekleyenMetinler()).sort()).toEqual(["rg:20261217-1", "rg:20261220-1", "rg:20261220-2"]);
        expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_kalem_metni_bekliyor).toBe(3);
        await gunleri({}, { gun: "2026-12-22", sonGun: "2026-12-20" });
        expect([...gonderilen].sort()).toEqual(["rg:20261217-1", "rg:20261220-1", "rg:20261220-2"]);
        expect(await bekleyenMetinler()).toEqual([]);
      });

      test("günün ikiden çok kanunu ve aynı gece okunan önceki günün kanunu sonraki geceye kalır; o gece fazladan istek gitmez", async () => {
        const bir = await gunleri({ "2026-12-19": 1, "2026-12-20": 3 }, { gun: "2026-12-21", sonGun: "2026-12-18" });
        expect(gonderilen).toEqual(["rg:20261220-1", "rg:20261220-2"]);
        expect(bir.sayi("resmi_gazete/kalem_getir")).toBe(2);
        expect((await bekleyenMetinler()).sort()).toEqual(["rg:20261219-1", "rg:20261220-3"]);
        await gunleri({}, { gun: "2026-12-22", sonGun: "2026-12-20" });
        expect([...gonderilen].sort()).toEqual(["rg:20261219-1", "rg:20261220-1", "rg:20261220-2", "rg:20261220-3"]);
      });

      test("aynı gece 404 veren gün, önce okunan günün kanunlarını düşürmez", async () => {
        await durumYaz(TAKIP_HATALAR_ADI, { sayac: { "gun:2026-12-20": { n: 2, gece: "2026-12-20" } } });
        const b = (await bekciKur({ kunyeler: [] })).ayarla("resmi_gazete/fihrist", (g) => (g.gun === "2026-12-20" ? hata("http_404") : fihristi(kalem(g.gun, 1, "Sentetik Usul Kanunu")))).ayarla("resmi_gazete/kalem_getir", await okunur());
        await gece(b, { sonGun: "2026-12-18" });
        expect((await durumOku(TAKIP_HATALAR_ADI)).gunler_yok).toEqual(["2026-12-20"]);
        expect(gonderilen).toEqual(["rg:20261219-1"]);
      });

      test("onlarca uygun bulma kanunu öbür kanunların metnini ne bekletir ne listeden düşürür", async () => {
        const uygun = Array.from({ length: 30 }, (_, i) => kalem("2026-12-20", i + 1, `Sentetik ${i + 1}. Anlaşmanın Onaylanmasının Uygun Bulunduğuna Dair Kanun`));
        const kanunlar = [31, 32, 33].map((n) => kalem("2026-12-20", n, `Sentetik ${n}. Kanun`));
        const kur = async (...k: RGKalemi[]): Promise<SahteBekci> => (await bekciKur({ kunyeler: [] })).ayarla("resmi_gazete/fihrist", fihristi(...k)).ayarla("resmi_gazete/kalem_getir", await okunur());
        await gece(await kur(...uygun, ...kanunlar), { sonGun: "2026-12-19" });
        expect(gonderilen).toEqual(["rg:20261220-31", "rg:20261220-32"]);
        const liste = await bekleyenMetinler();
        expect(liste).toHaveLength(20);
        expect(liste).toContain("rg:20261220-33");
        expect((await durumOku(TAKIP_SON_OZET_ADI)).uyarilar.takip_kalem_metni_birakildi).toBe(11);
        // bırakılanların kimliği durur; başka kanunu değiştirmedikleri için «neyi değiştirdiği bilinmeyen» sayılmazlar
        const { metin_birakilan, bulunamayan } = await durumOku(TAKIP_HATALAR_ADI);
        expect([...metin_birakilan, ...liste.filter((id) => id !== "rg:20261220-33")].sort()).toEqual(uygun.map((k) => k.kimlik).sort());
        expect(bulunamayan).toEqual([]);
        await kuyrugaKoy();
        await gece(await kur(), { gun: "2026-12-22", sonGun: "2026-12-20" });
        expect(gonderilen[2]).toBe("rg:20261220-33");
      });

      test("ham saklanmıyorsa metin istenmez, bekletilmez de", async () => {
        const kapali = structuredClone(AKTIF) as unknown as { kaynaklar: Record<string, { ham_saklama?: boolean }> };
        kapali.kaynaklar.resmi_gazete!.ham_saklama = false;
        const b = (await bekciKur({ kunyeler: [] })).ayarla("resmi_gazete/fihrist", fihristi(kalem("2026-12-20", 1, "Sentetik Usul Kanunu")));
        await gece(b, { sonGun: "2026-12-19", manifestler: kapali as unknown as Manifestler });
        expect(await bekleyenMetinler()).toEqual([]);
      });
    });

    test("liste sınırlıdır ve bozuk kayıt atılır", async () => {
      const eski = Array.from({ length: 30 }, (_, i) => kalem("2026-12-01", i + 1, `Sentetik ${i + 1}. Kanun`));
      await durumYaz(TAKIP_HATALAR_ADI, { metin_bekler: [{ kimlik: "rg:bozuk" }, null, ...eski] });
      await gunluk("2026-12-21", hata("http_403"));
      const liste = await bekleyenMetinler();
      expect(liste).toHaveLength(20);
      expect(liste.slice(-2)).toEqual(["rg:20261220-1", "rg:20261220-2"]);
      const birakilan = eski.slice(0, 12).map((k) => k.kimlik); // en eskiler
      expect((await durumOku(TAKIP_HATALAR_ADI)).metin_birakilan).toEqual(birakilan);
      // sonraki gecelerde de durur; liste sınırlıdır, tanınmayan kayıt atılır
      await durumYaz(TAKIP_HATALAR_ADI, { metin_birakilan: [5, ...Array.from({ length: 105 }, (_, i) => `rg:20261101-${i + 1}`)], metin_bekler: eski });
      await gunluk("2026-12-22", hata("http_403"));
      const son = (await durumOku(TAKIP_HATALAR_ADI)).metin_birakilan as string[];
      expect(son).toHaveLength(100);
      expect(son.at(-1)).toMatch(/^rg:20261201-/);
    });
  });

  test("Resmî Gazete o gece bizi durdurduysa mevzuat.gov.tr'ye de gidilmez; sayfa hatası durdurmaz", async () => {
    for (const [sebep, gov] of [["http_403", 0], ["http_503", 1]] as const) {
      await temizle();
      await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
      await kuyrugaKoy(ADAY());
      const b = gazeteli(await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: metinKur(AD, YENI_NOT) }, bedesten: { [NO]: metinKur(AD, YENI_NOT) } }), hata(sebep), hata(sebep));
      expect((await gece(b, { sonGun: "2026-12-19" })).guncellenen).toBe(1);
      expect(b.sayi("mevzuat_gov/metin")).toBe(gov);
    }
  });
});

describe("yönetmelik değişikliğinin metne işlendiği denetlenir", () => {
  test("işlenmemişse aday açık kalır, bakış gününe dek istek harcamaz, o gün yeniden bakılır ve kapanır", async () => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(ADAY());
    const eski = { kunyeler: [KUNYE], gov: { [NO]: metinKur(AD, "24/5/2025-32909") } };
    expect((await gece(await bekciKur(eski))).guncellenen).toBe(1); // eldekinden yenidir, yazılır
    const [bekleyen] = await kuyrukta();
    expect(bekleyen!.hedefler).toEqual([{ t: "ad", ad: AD, r: "temel", yeniden: "2026-12-24" }]); // yayımdan 14 gün sonra; numara yazılmaz: `mevzuat_takip` onu kanun numarası sayardı

    const arada = await bekciKur(eski);
    await gece(arada, { gun: "2026-12-23" });
    expect(arada.cagrilar).toEqual([]);

    const yine = await bekciKur(eski);
    expect((await gece(yine, { gun: "2026-12-24" })).guncellenen).toBe(0);
    expect(yine.sayi("mevzuat_gov/metin")).toBe(1);
    expect((await kuyrukta())[0]!.hedefler[0].yeniden).toBe("2026-12-31");

    expect((await gece(await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: metinKur(AD, YENI_NOT) } }), { gun: "2026-12-31" })).guncellenen).toBe(1);
    expect(await kuyrukta()).toEqual([]);
    expect((await durumOku(TAKIP_HATALAR_ADI))?.islenmeyen ?? []).toEqual([]);
  });

  test("Bedesten'den okunan metin de denetlenir", async () => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(ADAY());
    await gece(await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: hata("http_500") }, bedesten: { [NO]: metinKur(AD, ESKI_NOT) } }));
    expect((await kuyrukta())[0]!.hedefler[0].yeniden).toBe("2026-12-24");
  });

  test("son bakışta da yoksa islenmeyen'e türüyle yazılır ve aday kapanır; kayıt sonraki gecede türünü yitirmez", async () => {
    // Kurum yönetmeliklerinin numarası kanun numarasıyla aynı olabilir: tür yazılmasaydı `mevzuat_takip` kaydı 4721 sayılı kanununki sanırdı.
    const k = kunyeKur("4721", AD);
    await arsiveKoy(k, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(ADAY());
    const b = await bekciKur({ kunyeler: [k], gov: { "4721": metinKur(AD, ESKI_NOT) } });
    const sonuc = await gece(b, { gun: "2027-01-09" }); // yayımdan 30 gün sonra
    expect(sonuc.uyarilar).toContain("takip_islenmeyen");
    expect(await kuyrukta()).toEqual([]);
    const beklenen = [{ id: "rg:20261210-1", gun: "2026-12-10", no: "4721", sha: expect.any(String), g: "yonetmelik" }];
    expect((await durumOku(TAKIP_HATALAR_ADI)).islenmeyen).toEqual(beklenen);

    await durumYaz(TAKIP_HATALAR_ADI, { ...(await durumOku(TAKIP_HATALAR_ADI)), sayac: { "rg:20270108-1": { n: 1, gece: "2027-01-09" } } });
    await kuyrugaKoy(aday("20270108-1", AD));
    await gece(await bekciKur({ kunyeler: [k], gov: { "4721": metinKur(AD, "8/1/2027-33483") } }), { gun: "2027-01-10" });
    expect(await durumOku(TAKIP_HATALAR_ADI)).toMatchObject({ sayac: {}, islenmeyen: beklenen });
  });

  test.each<[string, string | CagriSonucu, "islenmeyen" | "bakilamayan"]>([
    ["sayfa bu belgenin, değişiklik onda yok", metinKur(AD, "24/5/2025-32909"), "islenmeyen"],
    ["sayfa bu belgenin ama arşivdekinden eski", metinKur(AD, "1/2/2020-31000"), "islenmeyen"],
    ["sayfa bu mevzuatın olduğunu göstermedi", metinKur("Sentetik Başka Yönetmelik", YENI_NOT), "bakilamayan"],
    ["sayfa eksik göründü", `${AD}\nMADDE 1- (1) x (Değişik:RG-${YENI_NOT})`, "bakilamayan"],
    ["sayfa boş", "  ", "bakilamayan"],
    ["istek düştü", hata("http_503"), "bakilamayan"],
    ["engel", hata("http_403"), "bakilamayan"],
  ])("son bakışta %s: «işlenmedi» yalnız güncel kaynağın sayfası okunduysa denir", async (_ad, yanit, liste) => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT, " Uzun hüküm.".repeat(20)));
    await kuyrugaKoy(ADAY());
    const uzun = typeof yanit === "string" && liste === "islenmeyen" ? yanit + " Uzun hüküm.".repeat(20) : yanit;
    const sonuc = await gece(await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: uzun }, bedesten: { [NO]: metinKur(AD, ESKI_NOT) } }), { gun: "2027-01-09" });
    expect(await kuyrukta()).toEqual([]);
    const h = await durumOku(TAKIP_HATALAR_ADI);
    const kayitlar = { islenmeyen: h.islenmeyen.map((x: Govde) => x.id), bakilamayan: h.bakilamayan };
    const uyarilar = sonuc.uyarilar.filter((u) => u === "takip_islenmeyen" || u === "takip_bakilamayan");
    if (liste === "islenmeyen") expect([kayitlar, uyarilar]).toEqual([{ islenmeyen: ["rg:20261210-1"], bakilamayan: [] }, ["takip_islenmeyen"]]);
    else expect([kayitlar, uyarilar]).toEqual([{ islenmeyen: [], bakilamayan: [{ id: "rg:20261210-1", gun: "2026-12-10", no: NO, g: "yonetmelik" }] }, ["takip_bakilamayan"]]);
  });

  test("koordinatı olmayan belgede de güncel kaynağa bakılamamıştır; kayıt sonraki gecede durur", async () => {
    const k = kunyeKur(NO, AD, { tertip: null });
    await arsiveKoy(k, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(ADAY());
    await gece(await bekciKur({ kunyeler: [k], bedesten: { [NO]: metinKur(AD, ESKI_NOT) } }), { gun: "2027-01-09" });
    const beklenen = [{ id: "rg:20261210-1", gun: "2026-12-10", no: NO, g: "yonetmelik" }];
    expect((await durumOku(TAKIP_HATALAR_ADI)).bakilamayan).toEqual(beklenen);
    await durumYaz(TAKIP_HATALAR_ADI, { ...(await durumOku(TAKIP_HATALAR_ADI)), sayac: { "rg:20270108-1": { n: 1, gece: "2027-01-09" } } });
    await kuyrugaKoy(aday("20270108-1", AD));
    await gece(await bekciKur({ kunyeler: [k], bedesten: { [NO]: metinKur(AD, "8/1/2027-33483") } }), { gun: "2027-01-10" });
    expect(await durumOku(TAKIP_HATALAR_ADI)).toMatchObject({ sayac: {}, bakilamayan: beklenen, islenmeyen: [] });
  });

  test("metin hiç not taşımıyorsa «işlenmedi» denmez, aday kapanır", async () => {
    await arsiveKoy(KUNYE, metinKur(AD));
    await kuyrugaKoy(ADAY());
    await gece(await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: metinKur(AD, undefined, " Yeni.") } }));
    expect(await kuyrukta()).toEqual([]);
  });

  test("yeni yayımlanan (değişiklik olmayan) yönetmelikte beklenmez", async () => {
    const k = kunyeKur(NO, AD, { rg: "2026-12-10" });
    await arsiveKoy(k, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(aday("20261210-1", AD, { hedefler: [{ t: "ad", ad: AD }] }));
    expect((await gece(await bekciKur({ kunyeler: [k], gov: { [NO]: metinKur(AD, "24/5/2025-32909") } }))).guncellenen).toBe(1);
    expect(await kuyrukta()).toEqual([]);
  });
});

describe("istek sınırları", () => {
  const cok = (n: number): MevzuatKunye[] => Array.from({ length: n }, (_, i) => kunyeKur(String(30001 + i), `Sentetik ${i + 1}. Merkez Yönetmeliği`));
  const guncel = (kunyeler: MevzuatKunye[]): Record<string, string> => Object.fromEntries(kunyeler.map((k) => [k.mevzuat_no, metinKur(k.ad, YENI_NOT)]));

  test("gecede en çok üç mevzuat.gov.tr isteği: payı bitince kalan yönetmelik aranmadan ertesi geceyi bekler", async () => {
    expect([GOV_METIN_AZAMI, TAKIP_ISTEK_AZAMI]).toEqual([3, 10]);
    const kunyeler = cok(5);
    for (const k of kunyeler) await arsiveKoy(k, metinKur(k.ad, ESKI_NOT));
    await kuyrugaKoy(...kunyeler.map((k, i) => aday(`2026121${Math.floor(i / 2)}-${i + 1}`, k.ad, { gun: "2026-12-10" })));
    const bir = await bekciKur({ kunyeler, gov: guncel(kunyeler) });
    await gece(bir);
    expect(bir.govNolari()).toEqual(["30001", "30002", "30003"]);
    expect(bir.cagrilar).toHaveLength(6);
    expect((await kuyrukta()).map((a) => a.hedefler[0].ad)).toEqual(kunyeler.slice(3).map((k) => k.ad));
    const iki = await bekciKur({ kunyeler, gov: guncel(kunyeler) });
    await gece(iki, { gun: "2026-12-22" });
    expect(iki.govNolari()).toEqual(["30004", "30005"]);
    expect(await kuyrukta()).toEqual([]);
  });

  test("mevzuat.gov.tr düşer, Bedesten'e pay kalmazsa ertesi gece doğrudan Bedesten okunur: büyük torba yönetmeliği aç bırakmaz", async () => {
    const nolar = Array.from({ length: 12 }, (_, i) => String(1001 + i));
    const kanunlar = nolar.map((no) => kunyeKur(no, `Sentetik ${no} Kanunu`, { tur: "KANUN", rg: "2001-01-01" }));
    const torba = aday("20261210-9", "Sentetik Torba Kanun", { grup: "kanun", turler: ["KANUN"], kanun_no: "7603", hedefler: nolar.map((no) => ({ t: "no", no, yeniden: BUGUN })) });
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT));
    await kuyrugaKoy(torba, ADAY());
    const kaynaklar = { kunyeler: [KUNYE, ...kanunlar], gov: { [NO]: hata("http_500") }, bedesten: { [NO]: metinKur(AD, YENI_NOT), ...Object.fromEntries(nolar.map((no) => [no, "MADDE 1- (1) Eski hüküm."])) } };
    const bir = await bekciKur(kaynaklar);
    await gece(bir);
    expect(bir.cagrilar.slice(-2).map((c) => `${c.kaynak}/${c.islem}`)).toEqual(["bedesten/mevzuat_ara", "mevzuat_gov/metin"]);
    expect((await kuyrukta()).map((a) => a.id)).toContain("rg:20261210-1");
    const iki = await bekciKur(kaynaklar);
    await gece(iki, { gun: "2026-12-22" });
    expect([iki.sayi("mevzuat_gov/metin"), iki.cagrilar.at(-1)?.govde]).toEqual([0, { mevzuat_id: `b${NO}` }]);
    expect((await kuyrukta()).map((a) => a.id)).toEqual(["rg:20261210-9"]);
  });
});

describe("tazeleme: adaylar bitince arşivdeki yönetmelik ve tebliğler yeniden okunur", () => {
  const gunOnce = (n: number): string => new Date(an(BUGUN).getTime() - n * 86_400_000).toISOString();
  const kur = async (yaslar: number[], son: string | undefined = ESKI_NOT): Promise<MevzuatKunye[]> => {
    const kunyeler = yaslar.map((_, i) => kunyeKur(String(40001 + i), `Sentetik ${i + 1}. Kurum Yönetmeliği`));
    for (const [i, k] of kunyeler.entries()) await arsiveKoy(k, metinKur(k.ad, son), { alinma: gunOnce(yaslar[i]!) });
    return kunyeler;
  };
  const govdeki = (kunyeler: MevzuatKunye[], son: string | undefined): Record<string, string> => Object.fromEntries(kunyeler.map((k) => [k.mevzuat_no, metinKur(k.ad, son)]));

  test("en uzun süredir okunmamış olan önce; yedi günden taze olan ve kanun dışı öbür türler okunmaz; gecede en çok üç", async () => {
    const kunyeler = await kur([8, 6, 40, 20, 12]);
    await arsiveKoy(kunyeKur("696", "Sentetik Kararname", { tur: "KHK" }), "MADDE 1- (1) Sentetik.", { alinma: gunOnce(90) });
    const bir = await bekciKur({ kunyeler, gov: govdeki(kunyeler, YENI_NOT) });
    expect((await gece(bir)).guncellenen).toBe(3);
    expect(bir.govNolari()).toEqual(["40003", "40004", "40005"]);
    expect(bir.cagrilar).toHaveLength(3); // künye arşivdedir, aranmaz
    expect(await kayit("40003")).toEqual({ kaynak: "mevzuat_gov", alinma_zamani: an(BUGUN).toISOString() });
    const iki = await bekciKur({ kunyeler, gov: govdeki(kunyeler, YENI_NOT) });
    await gece(iki, { gun: "2026-12-22" });
    expect(iki.govNolari()).toEqual(["40001"]);
  });

  test("metin değişmediyse güncellenen sayılmaz, alınma zamanı ilerler; günlük ve özet yalnız kimlik ve sayı taşır", async () => {
    const [k] = await kur([10]);
    const eskiParcalar = await arsivMetni("40001");
    const html = (n: number): string => `<html data-istek="${n}">${metinKur(k!.ad, ESKI_NOT)}</html>`; // sayfanın baytları her istekte değişir
    for (const [n, gun] of [[1, BUGUN], [2, "2026-12-29"]] as const) {
      const b = (await bekciKur({ kunyeler: [] })).ayarla("mevzuat_gov/metin", { tamam: true, veri: await belgeKur(metinKur(k!.ad, ESKI_NOT), null, html(n)) });
      expect((await gece(b, { gun })).guncellenen).toBe(0);
      expect((await kayit("40001"))?.alinma_zamani).toBe(an(gun).toISOString());
    }
    expect(await arsivMetni("40001")).toBe(eskiParcalar);
    expect(olaylar("takip_degisen_belge")).toEqual([]);
    expect(olaylar("takip_tazelendi").map(({ zaman: _z, ...o }) => o)).toEqual(Array(2).fill({ olay: "takip_tazelendi", kimlik: "bedesten_mevzuat:b40001", kaynak: "mevzuat_gov", degisti: false }));
    expect((await durumOku(TAKIP_SON_OZET_ADI)).tazelenen).toBe(1);
    expect(logSpy.mock.calls.flat().join("\n") + JSON.stringify(await durumOku(TAKIP_SON_OZET_ADI))).not.toContain("Kurum Yönetmeliği");
  });

  test("okunamayan belge bir hafta sırayı tutmaz; arşivdeki metin yerinde kalır", async () => {
    const kunyeler = await kur([40, 9, 8]);
    const kaynaklar = { kunyeler, gov: { ...govdeki(kunyeler, YENI_NOT), "40001": hata("http_404") }, bedesten: { "40001": hata("http_404") } };
    const bir = await bekciKur(kaynaklar);
    await gece(bir);
    expect(bir.govNolari()).toEqual(["40001", "40002", "40003"]);
    expect(await arsivMetni("40001")).toContain(ESKI_NOT);
    const arada = await bekciKur(kaynaklar);
    await gece(arada, { gun: "2026-12-27" });
    expect(arada.govNolari()).toEqual([]);
    const sonra = await bekciKur({ kunyeler, gov: govdeki(kunyeler, YENI_NOT) });
    await gece(sonra, { gun: "2026-12-28" });
    expect(sonra.govNolari()[0]).toBe("40001");
    expect((await durumOku(TAKIP_HATALAR_ADI)).sayac).toEqual({});
  });

  test("adaylar önce gelir: payı onlar bitirdiyse tazeleme yapılmaz, kalanı kadar yapılır; engelde durur", async () => {
    const kunyeler = await kur([40, 39, 38, 37]);
    const adaylar = [KUNYE, kunyeKur("20238", "Sentetik İkinci Yönetmelik")];
    for (const k of adaylar) await arsiveKoy(k, metinKur(k.ad, ESKI_NOT));
    await kuyrugaKoy(ADAY(), aday("20261210-2", adaylar[1]!.ad));
    const b = await bekciKur({ kunyeler: adaylar, gov: govdeki([...kunyeler, ...adaylar], YENI_NOT) });
    await gece(b);
    expect(b.govNolari()).toEqual([NO, "20238", "40001"]);

    const engelli = await bekciKur({ kunyeler, gov: { "40002": hata("http_403") }, bedesten: govdeki(kunyeler, ESKI_NOT) });
    await gece(engelli, { gun: "2026-12-22" });
    expect(engelli.govNolari()).toEqual(["40002"]);
  });

  test("bu gece aday olarak okunan belge yeniden okunmaz", async () => {
    await arsiveKoy(KUNYE, metinKur(AD, ESKI_NOT), { alinma: gunOnce(30) });
    await kuyrugaKoy(ADAY());
    const b = await bekciKur({ kunyeler: [KUNYE], gov: { [NO]: metinKur(AD, YENI_NOT) } });
    await gece(b);
    expect(b.govNolari()).toEqual([NO]);
  });

  test("sorgu birincil anahtarın dar aralığını okur, bütün tabloyu değil", async () => {
    await kur([10]);
    const sorgular: string[] = [];
    const db = new Proxy(ab.env.ARSIV_SICAK, {
      get(hedef, ad) {
        if (ad === "prepare") return (sql: string) => (sorgular.push(sql), hedef.prepare(sql));
        const d = (hedef as unknown as Record<string | symbol, unknown>)[ad];
        return typeof d === "function" ? (d as (...a: unknown[]) => unknown).bind(hedef) : d;
      },
    });
    ab = { ...ab, env: Object.create(ab.env, { ARSIV_SICAK: { value: db, enumerable: true } }) as Env };
    await gece(await bekciKur({ kunyeler: [] }));
    const sql = sorgular.filter((s) => s.includes("alinma_zamani <") && s.startsWith("SELECT"));
    expect(sql).toHaveLength(1);
    const plan = (await DB.prepare(`EXPLAIN QUERY PLAN ${sql[0]}`).bind("a", "b", "c").all<{ detail: string }>()).results.map((r) => r.detail).join("\n");
    expect(plan).toMatch(/SEARCH belge USING INDEX sqlite_autoindex_belge_1 \(kimlik>\? AND kimlik<\?\)/);
  });
});
