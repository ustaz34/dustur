// Arşiv kollarının süre sınırı (`karar-kolu.ts` `butceyle`): kolun kendi bütçesi ile çağrının bitişine kalanın (`ArsivBaglami.kalanMs`; yalnız toplu çağrıda vardır) küçüğü.
//
// Düz Node, ağ yok. D1 hiç yanıt vermez, zamanlayıcılar sahtedir: her kolun kurduğu süre doğrudan okunur.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { arsivdenKararGetir, arsivKararAra, bitisiDenetle, CagriBitti } from "../../src/arsiv/karar-kolu";
import { arsivdenKararKunyesi, arsivdenKararNoylaKunye } from "../../src/arsiv/kunye-kolu";
import { arsivMevzuatAra, arsivMevzuatGetir, arsivRgFihristi } from "../../src/arsiv/mevzuat-kolu";
import type { Kunye, MevzuatKunye } from "../../src/tipler";

const ASILI = new Promise<never>(() => undefined);
let sorgular: string[] = [];
/** Süren özetler. SHA-256 gerçek zamanda hesaplanır, sahte saat onu bilmez: `sur` özet bitmeden saati ilerletmez. */
const ozetler = new Set<Promise<unknown>>();
/** Yanıt vermeyen arşiv; kendisine gelen soruları kaydeder. */
function asiliArsiv(kalanMs?: () => number): ArsivBaglami {
  const deyim = { bind: () => deyim, all: () => ASILI, first: () => ASILI, run: () => ASILI };
  const d1 = { prepare: (sql: string) => (sorgular.push(sql), deyim), batch: () => (sorgular.push("batch"), ASILI) };
  const ab = { env: { ARSIV_SICAK: d1, ARSIV_SOGUK: d1 }, embed: () => (sorgular.push("embed"), ASILI), vektor: {}, saat: () => new Date(Date.UTC(2026, 11, 23)) } as unknown as ArsivBaglami;
  return kalanMs === undefined ? ab : { ...ab, kalanMs };
}

const KUNYE = { source: "yargitay", daire: "3. Hukuk Dairesi", karar_no: "2021/567" } as const;
const ADRES = "tr://yargitay/3-hukuk-dairesi/2020-1234/2021-567";
const ARAMA_ASIMI = { basarisiz: "zaman_asimi", uyarilar: ["arsiv_kolu_hata/zaman_asimi"] };
/** Aramada kolun 7 saniyesinden önce `arsivAra`nın alt sorgularının paylaştığı 5 saniye dolar. */
const ARAMA_BUGUN = { sureler: [5_000, 7_000], an: 5_000, sonuc: { basarisiz: "zaman_asimi", uyarilar: ["arsiv_kolu_hata/fts_zaman_asimi", "arsiv_kolu_hata/vektor_zaman_asimi"] } };
type Kol = {
  ad: string;
  kos: (ab: ArsivBaglami) => Promise<unknown>;
  /** Kolun süresi dolunca verdiği yanıt. */
  asim: object;
  /** Çağrının bitişi verilmeyince: kurulan zamanlayıcılar (sırasıyla), yanıtın anı ve kendisi. Sayıysa tek zamanlayıcıdır ve yanıt `asim`dır. */
  bugun: number | { sureler: number[]; an: number; sonuc: object };
  /** Çağrının bitişine 1.200 ms kala: arama bitişten 500 ms önce kesilir, kalanı bulunanın künyesi içindir. Yoksa kol tek zamanlayıcıyla 1.200 ms'de `asim` döner. */
  yakin?: { sureler: number[]; an: number; sonuc: object };
};
const ARAMA_YAKIN = { ...ARAMA_BUGUN, sureler: [700, 1_200], an: 700 };
const GETIR_ASIMI = { durum: "hata", sebep: "zaman_asimi", ayrinti: "arsiv_butcesi" };
const KOLLAR: Kol[] = [
  { ad: "arsivKararAra", kos: (ab) => arsivKararAra(ab, { metin: "kira bedeli" }), asim: ARAMA_ASIMI, bugun: ARAMA_BUGUN, yakin: ARAMA_YAKIN },
  { ad: "arsivMevzuatAra", kos: (ab) => arsivMevzuatAra(ab, { ifade: "kira bedeli", boyut: 5 }), asim: ARAMA_ASIMI, bugun: ARAMA_BUGUN, yakin: ARAMA_YAKIN },
  { ad: "arsivdenKararGetir", kos: (ab) => arsivdenKararGetir(ab, { kimlik: null, uri: ADRES, kunye: null }), asim: GETIR_ASIMI,
    // 1.000: soğuk künye sıcaktan önce en çok bu kadar beklenir (`SOGUK_KUNYE_BEKLEME_MS`); kolun süresini uzatmaz
    bugun: { sureler: [1_000, 10_000], an: 10_000, sonuc: GETIR_ASIMI }, yakin: { sureler: [1_000, 1_200], an: 1_200, sonuc: GETIR_ASIMI } },
  { ad: "arsivMevzuatGetir", kos: (ab) => arsivMevzuatGetir(ab, { no: "6098" }), asim: { tur: "hata", sebep: "zaman_asimi" }, bugun: 10_000 },
  { ad: "arsivRgFihristi", kos: (ab) => arsivRgFihristi(ab, "2026-12-01", null), asim: { basarisiz: "zaman_asimi" }, bugun: 5_000 },
  { ad: "arsivdenKararKunyesi", kos: (ab) => arsivdenKararKunyesi(ab, { ...KUNYE, uri: ADRES, esas_no: "2020/1234" }), asim: { durum: "hata", sebep: "zaman_asimi" }, bugun: 3_000 },
  { ad: "arsivdenKararNoylaKunye", kos: (ab) => arsivdenKararNoylaKunye(ab, KUNYE, 2_500), asim: { durum: "bakilamadi", neden: "sure" }, bugun: 2_500 },
];

/** Kolu yanıt verene dek koşar; kurduğu zamanlayıcıların süreleri ve yanıtın geldiği an (kaç ms sonra). */
async function kos(kol: Kol, ab: ArsivBaglami): Promise<{ sureler: unknown[]; an: number; sonuc: unknown }> {
  const zamanlayici = vi.spyOn(globalThis, "setTimeout");
  const bas = Date.now();
  let an = NaN;
  const is = kol.kos(ab).then((s) => ((an = Date.now() - bas), s));
  const sureler = zamanlayici.mock.calls.map(([, ms]) => ms);
  zamanlayici.mockRestore();
  await vi.advanceTimersByTimeAsync(12_000);
  return { sureler, an, sonuc: await is };
}
const icerir = (yanit: object): unknown => expect.objectContaining(yanit);

beforeEach(() => {
  sorgular = [];
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  const ozetle = crypto.subtle.digest.bind(crypto.subtle);
  vi.spyOn(crypto.subtle, "digest").mockImplementation((...girdi) => {
    const ozet = ozetle(...girdi);
    ozetler.add(ozet);
    return ozet.finally(() => ozetler.delete(ozet));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(KOLLAR)("$ad", (kol) => {
  const { bugun } = kol;
  const bugunku = typeof bugun === "number" ? { sureler: [bugun], an: bugun, sonuc: icerir(kol.asim) } : { ...bugun, sonuc: icerir(bugun.sonuc) };

  test("bitiş verilmezse süre ve zamanlayıcılar bugünküdür; uzak bitiş de bir şey değiştirmez", async () => {
    expect(await kos(kol, asiliArsiv())).toEqual(bugunku);
    const sorulan = sorgular;
    expect(sorulan.length).toBeGreaterThan(0);
    sorgular = [];
    expect(await kos(kol, asiliArsiv(() => 60_000))).toEqual(bugunku);
    expect(sorgular).toEqual(sorulan);
  });

  test("bitiş daha yakınsa kol orada durur ve zaman aşımı yanıtı verir", async () => {
    const yakin = kol.yakin ?? { sureler: [1_200], an: 1_200, sonuc: kol.asim };
    expect(await kos(kol, asiliArsiv(() => 1_200))).toEqual({ ...yakin, sonuc: icerir(yakin.sonuc) });
    expect(sorgular.length).toBeGreaterThan(0);
  });

  test.each([0, -3_000])("bitişe %i ms kala sorgu hiç başlamaz, zamanlayıcı kurulmaz", async (kalan) => {
    expect(await kos(kol, asiliArsiv(() => kalan))).toEqual({ sureler: [], an: 0, sonuc: icerir(kol.asim) });
    expect(sorgular).toEqual([]);
  });
});

// --- kolun adımları: yanıt veren arşiv -------------------------------------------------------------------------------------------------

const gercekNefes = setImmediate;
const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;
const KARAR: Kunye = {
  tip: "karar",
  kaynak: "bedesten",
  kimlik: "bedesten:1",
  tur: "YARGITAYKARARI",
  mahkeme: "Yargıtay",
  daire: "3. Hukuk Dairesi",
  esas_no: "2020/1234",
  karar_no: "2021/567",
  karar_tarihi: "2021-02-03",
  resmi_link: "https://mevzuat.adalet.gov.tr/ictihat/1",
  tr_uri: ADRES,
  ilk_derece_kaynagi: null,
  alt_mahkeme: null,
  es_kimlikler: [],
  ...AYRILMIS,
};
const kanun = (no: string, tertip: string, ek: Partial<MevzuatKunye> = {}): MevzuatKunye => ({
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: `bedesten_mevzuat:${no}`,
  mevzuat_no: no,
  ad: "SENTETİK KANUN",
  tur: "KANUN",
  tertip,
  rg_tarihi: tertip === "5" ? "2011-02-04" : "1950-02-04",
  rg_sayisi: "1",
  gerekce_id: null,
  resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/1",
  tr_uri: tertip === "5" ? `tr://kanun/${no}` : null,
  ...AYRILMIS,
  ...ek,
});
const satir = (kimlik: string, kunye: Kunye | MevzuatKunye, kaynak_kolu = "arsiv_sicak") => ({ kimlik, kunye_json: JSON.stringify(kunye), tamlik: "tam", kaynak_kolu, alinma_zamani: "2026-12-01T00:00:00.000Z", es_kimlikler_json: "[]", goruntu_tarihi: null });
const SOGUK = { corpus_id: "yargitay:1", source: "yargitay", daire: "3. Hukuk Dairesi", esas_no: "2020/1234", karar_no: "2021/567", karar_tarihi: "2021-02-03", metin_uzunlugu: 1, maskeli_sayisi: 0, paket: "p", ofset: 0, uzunluk: 1, raw_sha256: "0" };

type Cevap = { kalip: RegExp; satirlar?: readonly object[]; gecikme?: number };
/** Soruya ilk uyan cevabın satırlarını (yoksa boş küme) gecikmesiyle verir. Kota sayacının kendi soruları kaydedilmez. */
function yanitlayanArsiv(cevaplar: readonly Cevap[], kalanMs?: () => number): ArsivBaglami {
  const sor = async (sql: string): Promise<object[]> => {
    if (/\bkota\b/.test(sql)) return [];
    sorgular.push(sql);
    const c = cevaplar.find(({ kalip }) => kalip.test(sql));
    if (c?.gecikme !== undefined) await new Promise<void>((coz) => void setTimeout(coz, c.gecikme));
    return [...(c?.satirlar ?? [])];
  };
  const prepare = (sql: string) => {
    const deyim = { sql, bind: () => deyim, all: async () => ({ results: await sor(sql), meta: { rows_read: 1 } }), first: async () => (await sor(sql))[0] ?? null, run: async () => ({}) };
    return deyim;
  };
  const batch = async ([ilk, ...oburleri]: { sql: string }[]) => [{ results: await sor(ilk!.sql) }, ...oburleri.map(() => ({ results: [{ ham: "Sentetik metin." }], meta: { changes: 1 } }))];
  return { ...asiliArsiv(kalanMs), env: { ARSIV_SICAK: { prepare, batch }, ARSIV_SOGUK: { prepare, batch } } } as unknown as ArsivBaglami;
}
/** Sahte saati 8 saniye ilerletir; her adımda gerçek eşzamansız işlere yer açar ve süren özeti bekler. `an`: yanıtın geldiği an. */
async function sur<T>(is: Promise<T>): Promise<{ an: number; sonuc: T }> {
  const bas = Date.now();
  let an = NaN;
  const izlenen = is.then((s) => ((an = Date.now() - bas), s));
  for (let t = 0; t < 8_000; t += 100) {
    do {
      for (let i = 0; i < 3; i++) await new Promise<void>((coz) => void gercekNefes(coz));
    } while (ozetler.size > 0);
    vi.advanceTimersByTime(100);
  }
  return { an, sonuc: await izlenen };
}
const kalan = (ms: number): (() => number) => {
  const bitis = Date.now() + ms;
  return () => bitis - Date.now();
};

describe("arama bitişten önce toparlanır: anlam kolu takılsa da kelime aramasının bulduğu gelir", () => {
  const BULUNAN = (belge_kimlik: string) => ({ belge_kimlik, sira: 1, madde_no: "344", ham: "kira bedeli", kaynak_kolu: "arsiv_sicak", vektorlu: 0, puan: -1, kanunun: 0 });
  const TBK = kanun("6098", "5");
  test.each<[ad: string, belge: ReturnType<typeof satir>, kos: (ab: ArsivBaglami) => Promise<{ ogeler: readonly unknown[] }>]>([
    ["arsivKararAra", satir(ADRES, KARAR), (ab) => arsivKararAra(ab, { metin: "kira bedeli" })],
    ["arsivMevzuatAra", satir(TBK.tr_uri!, TBK), (ab) => arsivMevzuatAra(ab, { ifade: "kira bedeli", boyut: 5 })],
  ])("%s", async (_ad, belge, ara) => {
    // Kelime araması 200 ms, bulunanın künyesi 300 ms sürer; gömme hiç yanıt vermez.
    const cevaplar: Cevap[] = [{ kalip: /MATCH/, satirlar: [BULUNAN(belge.kimlik)], gecikme: 200 }, { kalip: /kunye_json/, satirlar: [belge], gecikme: 300 }];
    const tekli = await sur(ara(yanitlayanArsiv(cevaplar)));
    expect(tekli).toMatchObject({ an: 5_300, sonuc: { uyarilar: ["arsiv_kolu_hata/vektor_zaman_asimi"], basarisiz: null } });
    expect(tekli.sonuc.ogeler).toHaveLength(1);
    for (const [ms, an] of [[4_900, 4_700], [4_000, 3_800], [1_000, 800]] as const) expect(await sur(ara(yanitlayanArsiv(cevaplar, kalan(ms))))).toEqual({ an, sonuc: tekli.sonuc });
  });

  test.each(KOLLAR.filter((k) => k.asim === ARAMA_ASIMI))("$ad: künye payı kadar süre kaldıysa arama hiç başlamaz", async (kol) => {
    expect(await kos(kol, asiliArsiv(() => 500))).toMatchObject({ an: 0, sonuc: kol.asim });
    expect(sorgular).toEqual([]);
  });
});

describe("kesilen kol sıradaki soruyu sormaz", () => {
  test("bitiş anında ve sonrasında durur; süre varken ve tekli araçta sürer", () => {
    for (const ms of [0, -1]) expect(() => bitisiDenetle(asiliArsiv(() => ms))).toThrow(CagriBitti);
    for (const ab of [asiliArsiv(() => 1), asiliArsiv()]) expect(() => bitisiDenetle(ab)).not.toThrow();
  });

  const GEC = 2_500;
  const [SICAK_KIMLIK, SICAK_BELGE, SOGUK_KUNYE, KORPUS_KUNYE, TAVAN] = [/^SELECT kimlik FROM belge/, /es_kimlikler_json FROM belge/, /FROM kunye(?! WHERE corpus_id)/, /FROM kunye WHERE corpus_id/, /FROM is_durumu/];
  const [GUNCEL_NO, ESKI_NO] = [/kunye_json FROM belge WHERE kimlik IN \(SELECT value FROM json_each\(\?1\)\) AND tur = 'mevzuat'/, /'\$\.tertip'/];
  const kararGetir = (kimlik: string | null, uri: string | null) => (ab: ArsivBaglami) => arsivdenKararGetir(ab, { kimlik, uri, kunye: null });
  const [ESKI, TOHUM] = [kanun("1234", "3"), kanun("6098", "5")];
  /** `sure`: geciken yanıtın ve çağrının bitişinin anı. Korpus künyesi 1 sn'de gelmezse sıcağa bakılır: orada ikisi de o süreden kısadır. */
  test.each<[ad: string, kos: (ab: ArsivBaglami) => Promise<unknown>, cevaplar: Cevap[], geciken: RegExp, sure?: [gec: number, bitis: number]]>([
    ["karar_getir: korpus künyesinden sonra sıcak dizine bakılmaz", kararGetir("korpus:yargitay:1", null), [{ kalip: KORPUS_KUNYE, satirlar: [SOGUK] }], KORPUS_KUNYE, [800, 600]],
    ["karar_getir: bulunan sıcak kayıt okunmaz", kararGetir(null, ADRES), [{ kalip: SICAK_KIMLIK, satirlar: [{ kimlik: ADRES }] }], SICAK_KIMLIK],
    ["karar_getir: kimliğin kendi satırı okunmaz", kararGetir("bedesten:1", ADRES), [{ kalip: SICAK_KIMLIK, satirlar: [{ kimlik: ADRES }, { kimlik: "bedesten:1" }] }], SICAK_BELGE],
    ["karar_getir: sıcak kayıt okunamadıysa soğuk dizin aranmaz", kararGetir(null, ADRES), [{ kalip: SICAK_KIMLIK, satirlar: [{ kimlik: ADRES }] }], SICAK_BELGE],
    ["karar_getir: soğuk künyeden sonra tavana bakılmaz", kararGetir(null, ADRES), [{ kalip: SOGUK_KUNYE, satirlar: [SOGUK] }], SOGUK_KUNYE],
    ["karar_getir: tavandan sonra soğuk metin okunmaz", kararGetir(null, ADRES), [{ kalip: SOGUK_KUNYE, satirlar: [SOGUK] }], TAVAN],
    ["mevzuat_getir: güncel kayıt yoksa numara aranmaz", (ab) => arsivMevzuatGetir(ab, { no: "1234" }), [], SICAK_BELGE],
    ["mevzuat_getir: 1960 öncesi kaydın metni okunmaz", (ab) => arsivMevzuatGetir(ab, { no: "1234" }), [{ kalip: ESKI_NO, satirlar: [satir(ESKI.kimlik, ESKI)] }], ESKI_NO],
    ["mevzuat_getir: metnin görüntü günü okunmaz", (ab) => arsivMevzuatGetir(ab, { no: "6098" }), [{ kalip: SICAK_BELGE, satirlar: [satir(TOHUM.tr_uri!, TOHUM, "arsiv_tohum")] }], SICAK_BELGE],
    ["mevzuat_ara: kanunun numarasından sonra arama başlamaz", (ab) => arsivMevzuatAra(ab, { ifade: "kira bedeli", boyut: 5, kanun: { no: "1234" } }), [], ESKI_NO],
    ["kunye_dogrula: sıcakta yoksa soğuk dizin aranmaz", (ab) => arsivdenKararKunyesi(ab, { ...KUNYE, uri: ADRES, esas_no: "2020/1234" }), [], /^SELECT kimlik, kunye_json/],
  ])("%s", async (_ad, kosul, hazir, geciken, [gec, bitis] = [GEC, 2_000]) => {
    const gecikmeli = (gecikme: number): Cevap[] => [{ kalip: geciken, satirlar: hazir.find((c) => c.kalip.source === geciken.source)?.satirlar ?? [], gecikme }, ...hazir];
    const cevaplar = gecikmeli(gec);
    const asim = (sonuc: unknown): object => ("durum" in (sonuc as object) ? { durum: "hata", sebep: "zaman_asimi" } : "tur" in (sonuc as object) ? { tur: "hata", sebep: "zaman_asimi" } : { basarisiz: "zaman_asimi" });
    const gunlukler = vi.mocked(console.log).mock.calls;
    await sur(kosul(yanitlayanArsiv(cevaplar)));
    const sira = sorgular.findIndex((q) => geciken.test(q));
    expect(sira).toBeGreaterThanOrEqual(0);
    expect(sorgular.length).toBeGreaterThan(sira + 1); // tekli araçta kol sürer: sıradaki soru gerçekten vardır
    const kesilen = sorgular.slice(0, sira + 1);

    sorgular = [];
    gunlukler.length = 0;
    const r = await sur(kosul(yanitlayanArsiv(cevaplar, kalan(bitis))));
    expect(r.an).toBe(bitis);
    expect(r.sonuc).toMatchObject(asim(r.sonuc));
    expect(sorgular).toEqual(kesilen);
    expect(gunlukler.filter(([g]) => !String(g).includes("zaman_asimi"))).toEqual([]); // kesilen kol arkada ikinci bir uyarı yazmaz
    expect(gunlukler.length).toBeLessThanOrEqual(1);

    // Saat ileri alındı: bitiş, kolun zamanlayıcısından önce geldi. Kol beklemeden aynı zaman aşımı yanıtını verir.
    sorgular = [];
    gunlukler.length = 0;
    const bas = Date.now();
    const erken = await sur(kosul(yanitlayanArsiv(gecikmeli(500), () => (Date.now() - bas < 500 ? bitis : -30_000))));
    expect(erken.an).toBeLessThan(bitis);
    expect(erken.sonuc).toEqual(r.sonuc);
    expect(sorgular).toEqual(kesilen);
    expect(gunlukler.length).toBeLessThanOrEqual(1);
  });
});
