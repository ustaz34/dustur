// Arşiv metninden sonrası (`hesap/izleme.ts`): nöbet satırı ve gece takibinde bekleyen kalemler. D1 sahtedir; kalemlerin biçimi `arsiv/takip.ts` `Aday`dır, başlıklar uydurmadır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ArsivBaglami } from "../../src/arsiv/baglam";
import { baslikAnahtari } from "../../src/arsiv/takip";
import { DAYANAK_KANUN_ADLARI, izlemeOku } from "../../src/hesap/izleme";
import surelerJson from "../../src/uretilen/sureler.json";
import { dayanilanKanunlar, NOBET_ADI } from "../../src/uyum/nobet";
import { ornekArsiv, ornekKatalog, ornekKurallar } from "./ornek-katalog";

const HMK = "tr://kanun/6100/m127/f1";
const IS = "tr://kanun/4857/m20/f1";
const oku = (ab: ArsivBaglami | null, adresler = [HMK, IS]) =>
  izlemeOku(
    ab,
    adresler.map((tr_uri) => ({ tr_uri, metin_sha256: null })),
    { kurallar: ornekKurallar(), katalog: ornekKatalog() },
  );
const BOS = { degisen: [], okumalar: [null, null], okunamadi: false, bekleyen: [] };

let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  vi.spyOn(console, "log").mockImplementation((s: unknown) => void gunluk.push(String(s)));
});
afterEach(() => void vi.restoreAllMocks());

const kalem = (hedefler: unknown[], ek: object = {}) => ({ id: "rg:20261222-1", gun: "2026-12-22", grup: "kanun", durum: "bekliyor", turler: ["KANUN"], hedefler, tekrar: [], bulundu: false, bul: 0, ...ek });
const metin = (baslik: string) => ({ t: "metin", kalem: { tip: "rg", baslik } });
const bekleyen = async (liste: unknown, adresler?: string[]) => (await oku(ornekArsiv(undefined, { satirlar: { "takip:bekleyen": { liste } } }), adresler)).bekleyen;

describe("bekleyen kalem", () => {
  test.each<[string, unknown, string[]]>([
    ["numarasıyla", { t: "no", no: "6100" }, ["6100"]],
    ["başka türün aynı numarası", { t: "no", no: "6100", g: "khk" }, []],
    ["değiştirilen kanunun adı ve numarası", { t: "ad", r: "temel", ad: "Hukuk Muhakemeleri Kanunu", no: "6100" }, ["6100"]],
    ["değiştirilen kanunun yalnız adı", { t: "ad", r: "temel", ad: "İş Kanunu" }, ["4857"]],
    ["adı aynı, numarası başka", { t: "ad", r: "temel", ad: "İş Kanunu", no: "1475" }, []],
    ["kalemin kendi adı", { t: "ad", ad: "İş Kanununda Değişiklik Yapılmasına Dair Kanun", no: "7999" }, []],
    ["torbanın başlığı", metin("Hukuk Muhakemeleri Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"), ["6100"]],
    ["torbanın başlığı, ikinci sırada ve büyük harfle", metin("VERGİ USUL KANUNU İLE İŞ KANUNUNDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN"), ["4857"]],
    ["torbanın başlığı, virgüllü", metin("Gelir Vergisi Kanunu, İş Kanunu ve Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"), ["4857"]],
    ["torbanın başlığı, numarasıyla", metin("4857 sayılı Kanunda ve 6100 sayılı Kanunda Değişiklik Yapılmasına Dair Kanun"), ["6100", "4857"]],
    ["adı bu adla biten başka kanun", metin("Deniz İş Kanununda Değişiklik Yapılmasına Dair Kanun"), []],
    ["kanun adı söylemeyen torba", metin("Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun"), []],
    ["tanınmayan hedef", { t: "yeni" }, []],
    ["bozuk hedef", null, []],
  ])("%s", async (_ad, hedef, beklenen) => {
    expect(await bekleyen([kalem([hedef])])).toEqual(beklenen.map((kanun_no) => ({ kanun_no, gun: "2026-12-22" })));
  });

  test("yeniden denenecek hedef de sayilir, en yeni kalemin günü yazilir, dayanak olmayan kanun yazilmaz", async () => {
    const liste = [kalem([], { gun: "2026-12-20", tekrar: [{ t: "no", no: "6100" }] }), kalem([{ t: "no", no: "6100" }], { gun: "2026-12-23" }), kalem([{ t: "no", no: "6100" }], { gun: "2026-12-21" }), kalem([{ t: "no", no: "5237" }])];
    expect(await bekleyen(liste)).toEqual([{ kanun_no: "6100", gun: "2026-12-23" }]);
    expect(await bekleyen(liste, [IS])).toEqual([]);
  });

  test("yonetmelik ve tebliğ başlığındaki kanun adı değişiklik değildir", async () => {
    for (const grup of ["yonetmelik", "teblig"]) expect(await bekleyen([kalem([{ t: "no", no: "6100" }], { grup })]), grup).toEqual([]);
    for (const grup of ["khk", "cbk"]) expect(await bekleyen([kalem([{ t: "no", no: "6100" }], { grup })]), grup).toHaveLength(1);
  });

  test("bozuk liste ve kalem atlanir", async () => {
    for (const liste of [undefined, "x", [null, 3, { gun: "dün", grup: "kanun", hedefler: [{ t: "no", no: "6100" }] }]]) expect(await bekleyen(liste)).toEqual([]);
  });
});

test("dayanak olan her kanunun adi yazili", () => {
  // yeni bir kanun dayanak olursa adı buraya da girmeli, yoksa bekleyen torbası sessizce görülmez
  const nolar = new Set([...dayanilanKanunlar({ katalog_surumu: "", kurallar: [] }, surelerJson as never).keys(), ...ornekKurallar().kurallar.flatMap((k) => k.dayanaklar.map((d) => d.tr_uri.split("/")[3]!))]);
  expect(Object.keys(DAYANAK_KANUN_ADLARI).sort()).toEqual([...nolar].sort());
  for (const ad of Object.values(DAYANAK_KANUN_ADLARI)) expect(baslikAnahtari(ad)).toBe(ad);
});

describe("okuma", () => {
  test("arsiv kapaliysa ya da satir yoksa bos", async () => {
    expect(await oku(null)).toEqual(BOS);
    expect(await oku(ornekArsiv())).toEqual(BOS);
    expect(gunluk).toEqual([]);
  });

  test("okunamazsa okunamadigini soyler ve gunluge yazar", async () => {
    const dusen = (all: () => Promise<unknown>) => ({ env: { ARSIV_SICAK: { prepare: () => ({ bind: () => ({ all }) }) } }, saat: () => new Date("2026-12-24T09:00:00Z") }) as unknown as ArsivBaglami;
    expect(await oku(dusen(() => Promise.reject(new Error("D1 yok"))))).toEqual({ ...BOS, okunamadi: true });
    expect(JSON.parse(gunluk[0]!)).toMatchObject({ olay: "hesap_izleme_uyari", neden: "okunamadi" });
    vi.useFakeTimers();
    try {
      const suren = oku(dusen(() => new Promise(() => undefined)));
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await suren).toEqual({ ...BOS, okunamadi: true });
    } finally {
      vi.useRealTimers();
    }
    expect(JSON.parse(gunluk[1]!)).toMatchObject({ neden: "zaman_asimi" });
  });

  test("bozuk nöbet satiri bekleyen kalemi, bozuk bekleyen satiri nöbeti düsürmez", async () => {
    const isaret = { surum: 1, kanunlar: {}, degisenler: { "sure:hukuk_cevap_dilekcesi": { maddeler: { "6100 m.127": { neden: "metin_degisti" } }, ilk_gorulme: "2026-12-23" } } };
    expect(await oku(ornekArsiv(undefined, { satirlar: { [NOBET_ADI]: "{", "takip:bekleyen": { liste: [kalem([{ t: "no", no: "6100" }])] } } }))).toEqual({ ...BOS, okunamadi: true, bekleyen: [{ kanun_no: "6100", gun: "2026-12-22" }] });
    expect(await oku(ornekArsiv(undefined, { satirlar: { [NOBET_ADI]: isaret, "takip:bekleyen": "{" } }))).toEqual({ ...BOS, degisen: [{ ad: "6100 m.127", okuma: null, gorulme: null }] });
  });
});
