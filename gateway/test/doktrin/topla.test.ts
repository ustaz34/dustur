// Aylık doktrin toplaması (Tur 8, Görev 3). Ağ yok: `getir` sahtedir. Saat ve bekleme sahtedir. Kota GERÇEK SQL ile koşar (node:sqlite, `kota` tablosu); R2 bellektedir.

import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { KOTA_TAVANLARI } from "../../src/arsiv/kota";
import { KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../../src/arsiv/normal";
import { DEPO_ONEKI, type DepoKaydi, type DoktrinDeposu } from "../../src/doktrin/depo-tipi";
import { dergiler, type Dergi } from "../../src/doktrin/dergiler";
import { doktrinDeposunuTazele, type DoktrinOrtami } from "../../src/doktrin/topla";

const DERGILER = dergiler();

const SIMDI = Date.parse("2026-12-24T02:50:00Z");
const BU_AY = `${DEPO_ONEKI}2026-12.json.gz`;
const GECEN_AY = `${DEPO_ONEKI}2026-11.json.gz`;
const UA_ILETISIM = "https://hukuk.example/hakkinda";

/** D1'in kullanılan yüzü, gerçek SQLite üstünde. */
function sahteD1(): { db: D1Database; kullanilan: () => number; ayarla: (n: number) => void } {
  const sql = new DatabaseSync(":memory:");
  sql.exec("CREATE TABLE kota (kalem TEXT PRIMARY KEY, donem_bas TEXT NOT NULL, kullanilan INTEGER NOT NULL)");
  const deyim = (metin: string, degerler: unknown[] = []) => ({
    bind: (...d: unknown[]) => deyim(metin, d),
    all: async () => ({ results: sql.prepare(metin).all() }),
    run: async () => ({ meta: { changes: Number(sql.prepare(metin).run(Object.fromEntries(degerler.map((d, i) => [`?${i + 1}`, d])) as never).changes) } }),
  });
  const db = { prepare: (metin: string) => deyim(metin), batch: async (l: { run: () => Promise<unknown> }[]) => Promise.all(l.map((d) => d.run())) };
  return {
    db: db as unknown as D1Database,
    kullanilan: () => (sql.prepare("SELECT kullanilan FROM kota WHERE kalem = 'r2_bayt'").get() as { kullanilan: number } | undefined)?.kullanilan ?? 0,
    ayarla: (n) => void sql.prepare("INSERT OR REPLACE INTO kota VALUES ('r2_bayt', '1970-01-01T00:00:00.000Z', $n)").run({ $n: n }),
  };
}

function sahteR2() {
  const nesneler = new Map<string, Uint8Array>();
  const kova = {
    head: vi.fn(async (key: string) => (nesneler.has(key) ? { key, size: nesneler.get(key)!.byteLength } : null)),
    get: vi.fn(async (key: string) => (nesneler.has(key) ? { key, arrayBuffer: async () => new Uint8Array(nesneler.get(key)!).buffer } : null)),
    put: vi.fn(async (key: string, bayt: Uint8Array, secenek?: { onlyIf?: { etagDoesNotMatch?: string }; customMetadata?: Record<string, string> }) => {
      if (secenek?.onlyIf?.etagDoesNotMatch === "*" && nesneler.has(key)) return null;
      nesneler.set(key, bayt);
      return { key, size: bayt.byteLength };
    }),
    list: vi.fn(async ({ prefix }: { prefix: string }) => ({ objects: [...nesneler].filter(([k]) => k.startsWith(prefix)).sort().map(([key, b]) => ({ key, size: b.byteLength })), truncated: false })),
    delete: vi.fn(async (key: string) => void nesneler.delete(key)),
  };
  return { kova, nesneler };
}

type Istek = { adres: URL; secenek: RequestInit; bas: number; bit: number };
type Yanitlayici = (adres: URL, issn: string, sira: number) => Response | undefined | Promise<Response | undefined>;

const json = (veri: unknown): Response => new Response(JSON.stringify(veri), { headers: { "content-type": "application/json" } });
const hata = (kod: number, basliklar: Record<string, string> = {}): Response => new Response("<html>hata</html>", { status: kod, headers: basliklar });
/** İstekte adı geçen ISSN'ler: Crossref'te süzgeçte hepsi birden, DOAJ'da yolda tek tek. */
const issnleriOku = (a: URL): string[] => `${decodeURIComponent(a.pathname)} ${a.searchParams.get("filter") ?? ""}`.match(/[0-9]{4}-[0-9]{3}[0-9X]/g) ?? [];
const issnOku = (a: URL): string => issnleriOku(a)[0]!;
const crossrefMakalesi = (doi: string, ek: Record<string, unknown> = {}) => ({ DOI: doi, title: [`Tahliye Taahhüdünün Geçerliliği ${doi}`], author: [{ given: "Deneme", family: "Gizliyazar" }], volume: "1", issue: "2", published: { "date-parts": [[2024]] }, ...ek });
/** Crossref `items-per-page`de İSTENEN boyu söyler ve son sayfada da imleç verir. */
const crossrefYaniti = (items: unknown[], imlec: string | null = "imlec", toplam = items.length) => json({ status: "ok", message: { "next-cursor": imlec, "items-per-page": 1000, "total-results": toplam, items } });
const doajMakalesi = (kimlik: string, bib: Record<string, unknown> = {}) => ({
  id: "0".repeat(32),
  bibjson: { title: `Cezai Şart ${kimlik}`, abstract: "SENTETIK OZET METNI", author: [{ name: "Deneme Gizliyazar" }], year: "2023", journal: { volume: "3", number: "1" }, link: [{ type: "fulltext", url: `https://dergi.example/${kimlik}` }], ...bib },
});
const doajYaniti = (results: unknown[], total = results.length) => json({ total, results });
/** Sayfa boyunu isteğe bakmadan KENDİSİ belirleyen kaynak (DOAJ: `pageSize=100` istense de 50 kayıt). */
const dilim = (toplam: number, boy: number, sira: number): number[] => Array.from({ length: toplam }, (_, i) => i).slice(sira * boy, (sira + 1) * boy);
const doajSunucusu = (toplam: number, boy: number, on = "m") => (a: URL) => doajYaniti(dilim(toplam, boy, Number(a.searchParams.get("page")) - 1).map((n) => doajMakalesi(`${on}${n}`)), toplam);
/** Crossref'teki kayıtlar: ISSN → o ISSN'i taşıyan makaleler. Yazılmayan ISSN'in bir makalesi vardır; boş dizi «bu ISSN'i taşıyan kayıt yok» demektir. Makale kendi `ISSN` alanını getirebilir. */
type Derlem = Record<string, unknown[]>;
/** Kodlanmadan giderse bozulan imleç; her sayfanınki ayrıdır. */
const imlecYaz = (sira: number): string => `${sira}/+=&#`;
/** Sorulan ISSN'lerin bütün makalelerini tek listede sayfalar. Tanımadığı imlece 400 verir. */
const crossrefSunucusu = (derlem: Derlem = {}, boy = 1000) => (a: URL): Response => {
  const imlec = a.searchParams.get("cursor");
  const sira = imlec === "*" ? 0 : Number.parseInt(imlec ?? "", 10);
  if (imlec !== "*" && imlec !== imlecYaz(sira)) return hata(400);
  const hepsi = issnleriOku(a).flatMap((issn) => (derlem[issn] ?? [crossrefMakalesi(`10.1234/${issn}`)]).map((m) => ({ ISSN: [issn], ...(m as object) })));
  return crossrefYaniti(hepsi.slice(sira * boy, (sira + 1) * boy), imlecYaz(sira + 1), hepsi.length);
};
type Ileti = { "total-results": number; "next-cursor": string | null; items: unknown[] };
/** Olağan Crossref yanıtı, bir yeri değiştirilmiş. */
async function iletisiDegisen(yanit: Response, degistir: (ileti: Ileti) => void): Promise<Response> {
  const veri = (await yanit.json()) as { message: Ileti };
  degistir(veri.message);
  return json(veri);
}
/** `n` Crossref makalesi; DOI'leri `oncekiler`inkilerle aynıdır. */
const makaleler = (n: number, on = "m"): unknown[] => Array.from({ length: n }, (_, i) => crossrefMakalesi(`10.1234/${on}${i}`));

/** `yanitla` Crossref isteğinde ISSN yerine boş dizge alır (sorgu bütün dergilerindir); `undefined` dönerse kaynağın olağan yanıtı gider. */
function kur(yanitla: Yanitlayici = () => undefined, sureMs: number | ((adres: URL, sira: number) => number) = 200, simdi = SIMDI, crossref: (a: URL) => Response = crossrefSunucusu()) {
  let an = simdi;
  let acik = 0;
  const istekler: Istek[] = [];
  const beklemeler: number[] = [];
  const { kova, nesneler } = sahteR2();
  const d1 = sahteD1();
  // `function`: workerd'de `fetch` başka bir `this` ile çağrılırsa «Illegal invocation» verir.
  const getir = async function (this: unknown, girdi: string, secenek: RequestInit): Promise<Response> {
    expect(this).toBeUndefined();
    expect(acik).toBe(0); // sıralı: aynı anda tek istek
    acik++;
    const adres = new URL(girdi);
    const istek: Istek = { adres, secenek, bas: an, bit: 0 };
    istekler.push(istek);
    try {
      await Promise.resolve();
      const sure = typeof sureMs === "number" ? sureMs : sureMs(adres, istekler.length);
      const sinyal = sinyaller.find((s) => s.denetleyici.signal === secenek.signal)!;
      an += Math.min(sure, sinyal.ms);
      if (sure > sinyal.ms) {
        sinyal.denetleyici.abort();
        throw new DOMException("süre doldu", "TimeoutError");
      }
      const issn = crossrefMi(adres) ? "" : issnOku(adres);
      return (await yanitla(adres, issn, istekler.length)) ?? (crossrefMi(adres) ? crossref(adres) : doajYaniti([doajMakalesi(issn)]));
    } finally {
      istek.bit = an;
      acik--;
    }
  };
  const ortam: DoktrinOrtami = {
    env: { ARSIV_PAKET: kova as unknown as R2Bucket, ARSIV_SICAK: d1.db, UA_ILETISIM },
    getir: getir as unknown as typeof fetch,
    saat: { simdi: () => an, bekle: async (ms) => void (an += ms) },
    bekle: async (ms) => {
      beklemeler.push(ms);
      an += ms;
    },
  };
  const depo = (anahtar = BU_AY): DoktrinDeposu => JSON.parse(gunzipSync(nesneler.get(anahtar)!).toString("utf8")) as DoktrinDeposu;
  return { ortam, istekler, beklemeler, kova, nesneler, d1, depo };
}

/** Crossref'in kayıtları verilen koşu. */
const derlemle = (derlem: Derlem, yanitla?: Yanitlayici, simdi?: number) => kur(yanitla, undefined, simdi, crossrefSunucusu(derlem));

const kayit = (ek: Partial<DepoKaydi>): DepoKaydi => ({ baslik: "Eski Makale", yazarlar: ["Deneme Eskiyazar"], dergi: DERGILER[0]!.ad, yil: 2020, cilt: null, sayi: null, doi: "10.1234/eski", link: "https://doi.org/10.1234/eski", lisans: null, kaynak: "crossref", kok: "eskimiş kök", ...ek });
const eskiDepo = (kayitlar: DepoKaydi[], eksik_dergiler: string[] = []): Uint8Array =>
  gzipSync(JSON.stringify({ surum: 1, ay: "2026-11", toplanma_tarihi: "2026-11-01", kokleyici_surumu: "eski@0", eksik_dergiler, kayitlar } satisfies DoktrinDeposu));

const CROSSREF_DERGILERI = DERGILER.filter((d) => d.kaynak === "crossref");
const ILK = CROSSREF_DERGILERI[0]!;
const DOAJ_DERGILERI = DERGILER.filter((d) => d.kaynak === "doaj");
const crossrefMi = (a: URL): boolean => a.hostname === "api.crossref.org";
/** Bu dergilerin Crossref'te hiç kaydı yok. */
const kayitsiz = (...dergiler: Dergi[]): Derlem => Object.fromEntries(dergiler.flatMap((d) => d.issn.map((i) => [i, []])));
const CROSSREF_ISSNLERI = CROSSREF_DERGILERI.flatMap((d) => d.issn);
/** Crossref'te üç sayfa: 2.500 + öbür ISSN'lerin birer makalesi. */
const UC_SAYFA: Derlem = { [ILK.issn[0]!]: makaleler(2500) };
const ayinGunu = (gun: number): number => Date.parse(`2026-12-${String(gun).padStart(2, "0")}T02:50:00Z`);
/** Derginin önceki aydaki `n` kaydı; DOI'leri `makaleler`inkilerle aynıdır. */
const oncekiler = (d: Dergi, n: number): DepoKaydi[] => Array.from({ length: n }, (_, i) => kayit({ dergi: d.ad, kaynak: d.kaynak, baslik: `Eski Makale ${i}`, doi: `10.1234/m${i}`, link: `https://doi.org/10.1234/m${i}` }));
/** Listedeki her girdinin bir kaydı olan önceki depo. */
const tamOnceki = (haric: (d: Dergi) => boolean = () => false): DepoKaydi[] =>
  DERGILER.filter((d) => !haric(d)).map((d, i) => kayit({ dergi: d.ad, kaynak: d.kaynak, baslik: `Eski Makale ${i}`, doi: `10.9999/${i}`, link: `https://doi.org/10.9999/${i}` }));
/** Art arda aylar: her ay 1'inde koşar, yazılan depo sonraki aya kalır. Her ay `yazildi` olmalıdır. */
async function aylarca(ilk: Uint8Array, kosular: readonly { derlem?: Derlem; yanitla?: Yanitlayici }[]): Promise<DoktrinDeposu[]> {
  let [anahtar, bayt] = [GECEN_AY, ilk];
  const depolar: DoktrinDeposu[] = [];
  for (const [i, { derlem = {}, yanitla }] of kosular.entries()) {
    const k = derlemle(derlem, yanitla, Date.UTC(2026, 11 + i, 1, 2, 50));
    k.nesneler.set(anahtar, bayt);
    expect(await doktrinDeposunuTazele(k.ortam), `${i + 1}. ay`).toBe("yazildi");
    expect(k.nesneler.size).toBe(1);
    [[anahtar, bayt]] = [...k.nesneler] as [[string, Uint8Array]];
    depolar.push(k.depo(anahtar));
  }
  return depolar;
}
const dergiSayisi = (depo: DoktrinDeposu, d: Dergi): number => depo.kayitlar.filter((r) => r.dergi === d.ad && r.kaynak === d.kaynak).length;
const satirlar = (): Record<string, unknown>[] => gunluk.map((s) => JSON.parse(s) as Record<string, unknown>);

/** Crossref sorgusunun düştüğü koşu: `yetersiz`; R2'ye yazılmaz, eski depo durur, DOAJ'a hiç gidilmez, günlükte neden, istek ve okunan sayfa sayısı ile süre kalır. */
async function crossrefDuser(k: ReturnType<typeof kur>, beklenen: { neden: string; istek: number; crossref_sayfa: number; sahipsiz?: number; doisiz?: number }): Promise<void> {
  const eski = eskiDepo([kayit({})]);
  k.nesneler.set(GECEN_AY, eski);
  expect(await doktrinDeposunuTazele(k.ortam), JSON.stringify(beklenen)).toBe("yetersiz");
  expect([...k.nesneler]).toEqual([[GECEN_AY, eski]]);
  for (const ad of ["put", "delete"] as const) expect(k.kova[ad]).not.toHaveBeenCalled();
  expect(k.d1.kullanilan()).toBe(0);
  expect(satirlar()).toEqual([{ olay: "doktrin_yetersiz", sahipsiz: 0, doisiz: 0, ...beklenen, dusen: CROSSREF_DERGILERI.length, sure_ms: k.ortam.saat.simdi() - SIMDI }]);
  expect(k.istekler.map((i) => crossrefMi(i.adres))).toEqual(Array(beklenen.istek).fill(true));
  gunluk = [];
}

/** İsteklerin zaman aşımı sinyalleri. Gerçek zamanlayıcı kurulmaz: `kur`un `getir`i, süresini aşan isteği sahte saatte o anda keser. */
let sinyaller: { ms: number; denetleyici: AbortController }[] = [];
let gunluk: string[] = [];
beforeEach(() => {
  gunluk = [];
  sinyaller = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const denetleyici = new AbortController();
    sinyaller.push({ ms, denetleyici });
    return denetleyici.signal;
  });
  for (const y of ["log", "error", "warn", "info", "debug"] as const) vi.spyOn(console, y).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(String).join(" ")));
});
afterEach(() => vi.restoreAllMocks());

describe("doktrinDeposunuTazele: istekler", () => {
  test("bu_ayin_deposu_varsa_istek_yok", async () => {
    const k = kur();
    k.nesneler.set(BU_AY, new Uint8Array(1));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("guncel");
    expect(k.istekler).toEqual([]);
    expect(k.kova.head.mock.calls).toEqual([[BU_AY]]);
    for (const ad of ["get", "put", "list", "delete"] as const) expect(k.kova[ad]).not.toHaveBeenCalled();
  });

  test("ay_istanbul_takvimine_gore_secilir", async () => {
    const k = kur();
    const ayBasi = Date.parse("2026-12-31T21:30:00Z"); // İstanbul'da 1 Ocak 2027
    k.ortam.saat = { ...k.ortam.saat, simdi: () => ayBasi };
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo(`${DEPO_ONEKI}2027-01.json.gz`)).toMatchObject({ ay: "2027-01", toplanma_tarihi: "2027-01-01" });
  });

  test("her_derginin_her_issni_sorulur_ve_depo_yazilir", async () => {
    const k = kur();
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.istekler.flatMap((i) => issnleriOku(i.adres))).toEqual(DERGILER.flatMap((d) => d.issn));
    expect(k.istekler.filter((i) => crossrefMi(i.adres))).toHaveLength(1); // Crossref'in bütün ISSN'leri tek sorguda
    const depo = k.depo();
    expect(depo).toMatchObject({ surum: 1, ay: "2026-12", toplanma_tarihi: "2026-12-24", kokleyici_surumu: KOKLEYICI_SURUMU, eksik_dergiler: [] });
    expect(k.kova.put.mock.calls.at(-1)![2]?.customMetadata).toEqual({ eksik_dergi: "0" }); // `kaynak_saglik` sayıyı depoyu açmadan okur
    expect(depo.kayitlar).toHaveLength(DERGILER.flatMap((d) => d.issn).length);
    for (const r of depo.kayitlar) expect(r.kok).toBe(kokMetin(normalMetin(r.baslik)));
    expect(k.d1.kullanilan()).toBe(k.nesneler.get(BU_AY)!.byteLength);
  });

  // 25 Aralık 2026'daki ilk canlı koşu dergi başına bir Crossref isteğiyle 10 dakikaya sığmadı. Sayılar o gün ölçüldü: Crossref 10.390 kayıt, sayfası 5–15 sn; DOAJ 1.864 kayıt, isteği 0,1–0,6 sn.
  test("olculen_hizda_bes_dakikada_biter", async () => {
    const pay = (toplam: number, kac: number, i: number): number => Math.floor((toplam * (i + 1)) / kac) - Math.floor((toplam * i) / kac);
    const derlem = Object.fromEntries(CROSSREF_ISSNLERI.map((issn, i) => [issn, makaleler(pay(10_390, CROSSREF_ISSNLERI.length, i), `${issn}.`)]));
    const doaj: Yanitlayici = (a, issn) => (crossrefMi(a) ? undefined : doajSunucusu(pay(1864, DOAJ_DERGILERI.length, DOAJ_DERGILERI.findIndex((d) => d.issn[0] === issn)), 50, `${issn}.`)(a));
    const k = kur(doaj, (a) => (crossrefMi(a) ? 15_000 : 500), SIMDI, crossrefSunucusu(derlem));
    expect(await doktrinDeposunuTazele(k.ortam), gunluk.join("\n")).toBe("yazildi");
    const sure = k.ortam.saat.simdi() - SIMDI;
    expect(sure).toBeLessThanOrEqual(300_000);
    expect(k.istekler.filter((i) => crossrefMi(i.adres)).length).toBeLessThanOrEqual(12);
    expect(k.depo().eksik_dergiler).toEqual([]);
    expect(k.depo().kayitlar).toHaveLength(10_390 + 1864);
    expect(satirlar()).toEqual([{ olay: "doktrin_yazildi", ay: "2026-12", dergi: DERGILER.length, dusen: 0, istek: k.istekler.length, crossref_sayfa: 11, sahipsiz: 0, doisiz: 0, kayit: 12_254, bayt: k.nesneler.get(BU_AY)!.byteLength, sure_ms: sure }]);
  });

  test("istekler_sirali_ve_arasi_en_az_bir_saniye", async () => {
    const k = derlemle(UC_SAYFA);
    await doktrinDeposunuTazele(k.ortam);
    expect(k.istekler).toHaveLength(3 + DOAJ_DERGILERI.length);
    for (let i = 1; i < k.istekler.length; i++) expect(k.istekler[i]!.bas - k.istekler[i - 1]!.bit).toBeGreaterThanOrEqual(1000);
  });

  test("yalniz_iki_konak_ve_yonlendirme_izlenmez", async () => {
    const d = DOAJ_DERGILERI[0]!;
    const yonlendir = () => hata(302, { location: "https://baska.example/x" });
    const k = kur((_a, i) => (i === d.issn[0] ? yonlendir() : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect([...new Set(k.istekler.map((i) => i.adres.origin))].sort()).toEqual(["https://api.crossref.org", "https://doaj.org"]);
    for (const i of k.istekler) expect(i.secenek.redirect).toBe("manual");
    expect(k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === d.issn[0])).toHaveLength(1); // yönlendirme yeniden denenmez
    expect(k.depo().eksik_dergiler).toEqual([d.ad]);
    expect(k.kova.put.mock.calls.at(-1)![2]?.customMetadata).toEqual({ eksik_dergi: "1" });

    gunluk = [];
    await crossrefDuser(kur((a) => (crossrefMi(a) ? yonlendir() : undefined)), { neden: "http_302", istek: 1, crossref_sayfa: 0 });
  });

  test("adresler_ozet_istemez_ve_kimlik_uadadir", async () => {
    const k = kur();
    await doktrinDeposunuTazele(k.ortam);
    const crossref = k.istekler.find((i) => i.adres.hostname === "api.crossref.org")!;
    const suzgec = CROSSREF_ISSNLERI.map((i) => `issn:${i}`).join(",");
    expect(crossref.adres.href).toBe(`https://api.crossref.org/works?filter=type:journal-article,${suzgec}&select=DOI,ISSN,title,author,container-title,published,volume,issue,license&rows=1000&cursor=*`);
    const doajDergisi = DERGILER.find((d) => d.kaynak === "doaj")!;
    const doaj = k.istekler.find((i) => i.adres.hostname === "doaj.org")!;
    expect(doaj.adres.href).toBe(`https://doaj.org/api/search/articles/issn:${doajDergisi.issn[0]}?pageSize=50&page=1`);
    for (const i of k.istekler) {
      expect(new Headers(i.secenek.headers).get("user-agent")).toBe(`loop-hukuk-altyapi/0.1.0 (+${UA_ILETISIM})`);
      expect(i.adres.href).not.toMatch(/mailto|abstract/);
      expect(i.secenek.method ?? "GET").toBe("GET");
    }
  });

  test("ua_iletisimsiz_ya_da_epostali_ise_istek_cikmaz", async () => {
    for (const iletisim of [undefined, "", "  ", "a(b)", "biri@ornek.test", "mailto:biri@ornek.test", "https://hukuk.example/?e=biri%40ornek.test"]) {
      const k = kur();
      k.ortam.env = { ...k.ortam.env, UA_ILETISIM: iletisim };
      expect(await doktrinDeposunuTazele(k.ortam), String(iletisim)).toBe("ayar:UA_ILETISIM");
      expect(k.istekler).toEqual([]);
      expect(k.nesneler.size).toBe(0);
    }
    expect(gunluk.join("\n")).not.toContain("ornek.test");
  });

  test("sonraki_sayfalar_istenir: imleç her yanıttan alınır ve kodlanır", async () => {
    const doaj = DERGILER.find((d) => d.kaynak === "doaj")!.issn[0]!;
    const k = derlemle(UC_SAYFA, (a, i) => (i === doaj ? doajYaniti([doajMakalesi(`sayfa${a.searchParams.get("page")}`)], 3) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.istekler.filter((i) => crossrefMi(i.adres)).map((i) => i.adres.searchParams.get("cursor"))).toEqual(["*", imlecYaz(1), imlecYaz(2)]);
    expect(k.istekler.filter((i) => issnOku(i.adres) === doaj && i.adres.hostname === "doaj.org").map((i) => i.adres.searchParams.get("page"))).toEqual(["1", "2", "3"]);
    const linkler = k.depo().kayitlar.map((r) => r.link);
    for (const l of ["https://doi.org/10.1234/m0", "https://doi.org/10.1234/m1500", "https://doi.org/10.1234/m2499", "https://dergi.example/sayfa1", "https://dergi.example/sayfa3"]) expect(linkler).toContain(l);
  });

  test("toplam_sayfalar_arasinda_artarsa_takilmaz: yeni makale gelse de gelmese de", async () => {
    const hepsi = 2500 + CROSSREF_ISSNLERI.length - 1;
    const yeni = crossrefMakalesi("10.1234/toplama-surerken", { ISSN: [ILK.issn[0]] });
    for (const gelir of [true, false]) {
      const k = derlemle(UC_SAYFA, (a) => {
        const imlec = a.searchParams.get("cursor");
        if (imlec === imlecYaz(3)) return crossrefYaniti(gelir ? [yeni] : [], imlecYaz(4), hepsi + 1);
        return imlec === imlecYaz(2) ? iletisiDegisen(crossrefSunucusu(UC_SAYFA)(a), (m) => void (m["total-results"] = hepsi + 1)) : undefined;
      });
      expect(await doktrinDeposunuTazele(k.ortam), String(gelir)).toBe("yazildi");
      expect(k.istekler.filter((i) => crossrefMi(i.adres))).toHaveLength(4);
      expect(k.depo().eksik_dergiler).toEqual([]);
      expect(k.depo().kayitlar.filter((r) => r.kaynak === "crossref")).toHaveLength(hepsi + (gelir ? 1 : 0));
    }
  });

  test("sunucu_istenenden_kucuk_sayfa_verirse_kayit_kaybolmaz", async () => {
    const doaj = DERGILER.find((d) => d.kaynak === "doaj")!;
    const oburleri = CROSSREF_ISSNLERI.length - 1; // Crossref'in toplamı bütün dergilerindir
    const crossrefte = (toplam: number, boy: number) => kur(undefined, 200, SIMDI, crossrefSunucusu({ [ILK.issn[0]!]: makaleler(toplam) }, boy));
    const doajda = (toplam: number, boy: number) => kur((a, i) => (i === doaj.issn[0] ? doajSunucusu(toplam, boy)(a) : undefined));
    for (const [dergi, k, toplam, sayfa] of [
      [doaj, doajda(300, 50), 300, 6],
      [doaj, doajda(130, 20), 130, 7],
      [ILK, crossrefte(2299, 1000), 2299, 3],
      [ILK, crossrefte(700, 300), 700, 3],
      [ILK, crossrefte(1000 - oburleri, 1000), 1000 - oburleri, 1],
    ] as const) {
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(k.depo().eksik_dergiler).toEqual([]);
      expect(k.depo().kayitlar.filter((r) => r.dergi === dergi.ad && r.kaynak === dergi.kaynak), `${dergi.kaynak} ${toplam}`).toHaveLength(toplam);
      expect(k.istekler.filter((i) => crossrefMi(i.adres) === (dergi === ILK) && issnOku(i.adres) === dergi.issn[0])).toHaveLength(sayfa); // dolunca fazladan istek yok
    }
  });

  test("ayristiricinin_atladigi_kayitlar_da_gelen_sayilir", async () => {
    const doaj = DERGILER.find((d) => d.kaynak === "doaj")!.issn[0]!;
    const kapak = doajMakalesi("kapak", { title: "Kapak" });
    const crossrefte = [crossrefMakalesi("10.1234/kapak", { title: ["İçindekiler"] }), crossrefMakalesi("10.1234/asil"), crossrefMakalesi("10.1234/listede-yok", { ISSN: ["1304-1045"] }), crossrefMakalesi("10.1234/issnsiz", { ISSN: undefined })];
    const k = derlemle({ [ILK.issn[0]!]: crossrefte }, (a, i) => (i === doaj ? (a.searchParams.get("page") === "1" ? doajYaniti([kapak, doajMakalesi("asil")], 3) : doajYaniti([kapak], 3)) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual([]);
    expect(k.istekler.filter((i) => i.adres.hostname === "doaj.org" && issnOku(i.adres) === doaj)).toHaveLength(2);
    expect(k.istekler.filter((i) => crossrefMi(i.adres))).toHaveLength(1);
    expect(k.depo().kayitlar.filter((r) => r.dergi === ILK.ad).map((r) => r.doi)).toEqual(["10.1234/asil"]);
    expect(JSON.stringify(k.depo())).not.toMatch(/listede-yok|issnsiz/);
    expect(satirlar().at(-1)).toMatchObject({ olay: "doktrin_yazildi", sahipsiz: 2, doisiz: 0 }); // atılanın sayısı görünür
  });

  test("dergisine_baglanamayan_kayit_sayisi_yazilir: ISSN alanı hiç gelmezse de", async () => {
    const k = kur((a) => (crossrefMi(a) ? iletisiDegisen(crossrefSunucusu()(a), (m) => void (m.items = m.items.map((x) => ({ ...(x as object), ISSN: undefined })))) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yetersiz");
    expect(satirlar().at(-1)).toMatchObject({ olay: "doktrin_yetersiz", neden: "cok_dergi_dustu", sahipsiz: CROSSREF_ISSNLERI.length });
  });

  test("iki_issnli_derginin_kaydi_hangi_issnle_gelirse_gelsin_bir_kez_sayilir", async () => {
    const d = CROSSREF_DERGILERI.find((x) => x.issn.length > 1)!;
    const [a, b] = d.issn as [string, string];
    const k = derlemle({ [a]: [crossrefMakalesi("10.1234/yalniz-a"), crossrefMakalesi("10.1234/ikisi", { ISSN: [b, a] })], [b]: [crossrefMakalesi("10.1234/yalniz-b")] });
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().kayitlar.filter((r) => r.dergi === d.ad && r.kaynak === "crossref").map((r) => r.doi)).toEqual(["10.1234/yalniz-a", "10.1234/ikisi", "10.1234/yalniz-b"]);
    expect(satirlar().map((s) => s.olay)).toEqual(["doktrin_yazildi"]);

    // Bütün kayıtlar iki ISSN'i birden taşıyorsa ikisi de tanınıyordur.
    gunluk = [];
    const birlikte = derlemle({ [a]: [crossrefMakalesi("10.1234/ikisi", { ISSN: [a, b] })], [b]: [] });
    expect(await doktrinDeposunuTazele(birlikte.ortam)).toBe("yazildi");
    expect(satirlar().map((s) => s.olay)).toEqual(["doktrin_yazildi"]);
  });

  test("429da_retry_after_beklenir_bir_kez_yenilenir", async () => {
    const d = DOAJ_DERGILERI[0]!;
    const doajdaki = (k: ReturnType<typeof kur>) => k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === d.issn[0]);
    let kez = 0;
    const k = kur((_a, i) => (i === d.issn[0] && kez++ === 0 ? hata(429, { "retry-after": "7" }) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.beklemeler.filter((ms) => ms !== 1000)).toEqual([7000]);
    expect(doajdaki(k)).toHaveLength(2);
    expect(k.depo().eksik_dergiler).toEqual([]);

    const hep = kur((_a, i) => (i === d.issn[0] ? hata(429, { "retry-after": "7" }) : undefined));
    expect(await doktrinDeposunuTazele(hep.ortam)).toBe("yazildi");
    expect(doajdaki(hep)).toHaveLength(2); // bir kez yenilenir, üçüncü istek yok
    expect(hep.depo().eksik_dergiler).toEqual([d.ad]);
  });

  describe("Crossref sayfasında geçici hata", () => {
    /** Ortadaki sayfa ilk `kez` istekte bu yanıtı verir. */
    const aksat = (kez: number, yanit: () => Response | Promise<Response>): Yanitlayici => {
      let n = 0;
      return (a) => (crossrefMi(a) && a.searchParams.get("cursor") === imlecYaz(1) && n++ < kez ? yanit() : undefined);
    };
    const uzunBeklemeler = (k: ReturnType<typeof kur>): number[] => k.beklemeler.filter((ms) => ms !== 1000);

    test.each([
      ["http_429", () => hata(429)],
      ["http_503", () => hata(503)],
      ["ag_hatasi", () => Promise.reject(new TypeError("https://api.crossref.org/gizli"))],
    ] as const)("crossref_sayfasi_en_cok_iki_kez_yinelenir: %s", async (neden, yanit) => {
      for (const kez of [1, 2]) {
        const k = derlemle(UC_SAYFA, aksat(kez, yanit));
        expect(await doktrinDeposunuTazele(k.ortam), String(kez)).toBe("yazildi");
        expect(uzunBeklemeler(k)).toEqual([5000, 15_000].slice(0, kez));
        expect(k.istekler.filter((i) => crossrefMi(i.adres)).map((i) => i.adres.searchParams.get("cursor"))).toEqual(["*", ...Array(kez + 1).fill(imlecYaz(1)), imlecYaz(2)]);
        expect(k.depo().eksik_dergiler).toEqual([]);
        expect(dergiSayisi(k.depo(), ILK)).toBe(2500);
        expect(satirlar().at(-1)).toMatchObject({ olay: "doktrin_yazildi", crossref_sayfa: 3, istek: 3 + kez + DOAJ_DERGILERI.length });
        gunluk = [];
      }
      await crossrefDuser(derlemle(UC_SAYFA, aksat(3, yanit)), { neden, istek: 4, crossref_sayfa: 1 });
    });

    test("yineleme_hakki_her_sayfanin_kendinindir", async () => {
      const kalan = new Map<string, number>();
      const k = derlemle(UC_SAYFA, (a) => {
        if (!crossrefMi(a)) return undefined;
        const imlec = a.searchParams.get("cursor")!;
        const n = kalan.get(imlec) ?? 2;
        kalan.set(imlec, n - 1);
        return n > 0 ? hata(503) : undefined;
      });
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(uzunBeklemeler(k)).toEqual([5000, 15_000, 5000, 15_000, 5000, 15_000]);
    });

    test("retry_after_ancak_beklememizden_uzunsa_uygulanir", async () => {
      for (const [bildirilen, beklenen] of [["0", [5000, 15_000]], ["7", [7000, 15_000]], ["40", [40_000, 40_000]]] as const) {
        const k = derlemle(UC_SAYFA, aksat(2, () => hata(429, { "retry-after": bildirilen })));
        expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
        expect(uzunBeklemeler(k), bildirilen).toEqual(beklenen);
      }
    });

    test("kalici_hata_yinelenmez", async () => {
      for (const kod of [400, 403, 404]) await crossrefDuser(derlemle(UC_SAYFA, aksat(1, () => hata(kod))), { neden: `http_${kod}`, istek: 2, crossref_sayfa: 1 });
    });
  });

  test("gecici_sunucu_ve_ag_hatasi_bir_kez_yenilenir_404_yenilenmez", async () => {
    const d = DOAJ_DERGILERI[0]!;
    for (const ilkYanit of [() => hata(503), () => Promise.reject(new TypeError("https://doaj.org/gizli"))]) {
      let kez = 0;
      const k = kur((_a, i) => (i === d.issn[0] && kez++ === 0 ? ilkYanit() : undefined));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(k.beklemeler.filter((ms) => ms !== 1000)).toEqual([5000]);
      expect(k.depo().eksik_dergiler).toEqual([]);
    }
    const k = kur((_a, i) => (i === d.issn[0] ? hata(404) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === d.issn[0])).toHaveLength(1);
    expect(k.depo().eksik_dergiler).toEqual([d.ad]);
    expect(satirlar()).toContainEqual({ olay: "doktrin_issn_yok", kaynak: "doaj", issn: d.issn[0] });
  });

  test("on_dakikayi_asarsa_yazmadan_biter", async () => {
    // Sayfa başı 39 sn: on beşinci yanıt sınırın hemen altında biter, sıradaki isteğe yer kalmaz. 40 ve 44 sn: son istek sınırda kesilir; neden sayfanın değil işin süresidir.
    for (const [sure, istek, crossref_sayfa] of [[39_000, 15, 15], [40_000, 15, 14], [44_000, 14, 13]] as const) {
      const yavas = kur(undefined, sure, SIMDI, crossrefSunucusu({}, 3)); // 62 kayıt, üçer: 21 sayfa
      await crossrefDuser(yavas, { neden: "sure", istek, crossref_sayfa });
      expect(yavas.istekler.at(-1)!.bit - SIMDI).toBeLessThanOrEqual(600_000);
    }

    // Kesme sinyali gecikir de son Crossref yanıtı sınırı aşarak gelirse yine yazılmaz.
    const gec = kur(async () => void (await gec.ortam.bekle(600_001)) as undefined);
    await crossrefDuser(gec, { neden: "sure", istek: 1, crossref_sayfa: 1 });
  });

  test("zamanlayici_erken_calisirsa_da_neden_suredir", async () => {
    // Son istek iş süresinin sonuna 1 ms kala kesilir: saat ile zamanlayıcı birebir uymayabilir.
    const k = kur((_a, _i, sira) => (sira === 15 ? Promise.reject(new DOMException("süre doldu", "TimeoutError")) : undefined), (_a, sira) => {
      if (sira < 15) return 40_000;
      const son = sinyaller.at(-1)!;
      son.denetleyici.abort();
      return son.ms - 1;
    }, SIMDI, crossrefSunucusu({}, 3));
    await crossrefDuser(k, { neden: "sure", istek: 15, crossref_sayfa: 14 });
  });

  test("sure_doaj_sirasinda_dolarsa_crossref_yazilir", async () => {
    const k = kur(() => undefined, 44_000, ayinGunu(1), crossrefSunucusu({}, 21)); // Crossref üç sayfa
    k.nesneler.set(GECEN_AY, eskiDepo(tamOnceki()));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    const sorulan = k.istekler.filter((i) => !crossrefMi(i.adres)).length;
    expect(sorulan).toBeGreaterThan(2);
    expect(sorulan).toBeLessThan(DOAJ_DERGILERI.length);
    expect(k.istekler.at(-1)!.bit - ayinGunu(1)).toBe(600_000);
    expect(k.depo().eksik_dergiler).toEqual(DOAJ_DERGILERI.slice(sorulan - 1).map((d) => d.ad)); // son istek sınırda kesildi
    for (const c of CROSSREF_DERGILERI) expect(dergiSayisi(k.depo(), c), c.ad).toBe(c.issn.length);
    expect(satirlar().map((s) => s.olay)).toEqual(["doktrin_sure_doldu", "doktrin_yazildi"]);
    expect(satirlar()[0]).toEqual({ olay: "doktrin_sure_doldu", kaynak: "doaj" });

    // Bütün dergiler yanıtladıysa son DOAJ yanıtının gecikmesi hiçbir şey eksiltmez.
    const son = 1 + DOAJ_DERGILERI.length;
    const gec = kur(() => undefined, (_a, sira) => (sira === son ? 45_000 : 200));
    expect(await doktrinDeposunuTazele(gec.ortam)).toBe("yazildi");
    expect(gec.depo().eksik_dergiler).toEqual([]);
  });

  test("sureye_sigmayan_retry_after_yalniz_o_dergiyi_dusurur", async () => {
    const uzun = () => hata(429, { "retry-after": "3600" });
    const d = DOAJ_DERGILERI.at(-1)!;
    const k = kur((_a, i) => (i === d.issn[0] ? uzun() : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual([d.ad]);
    expect(k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === d.issn[0])).toHaveLength(1); // beklenmez ve yinelenmez
    expect(Math.max(...k.beklemeler)).toBe(1000);

    // Crossref tek sorgudur: aynı durumda bütünü düşer, yine beklenmez.
    gunluk = [];
    const crossref = kur((a) => (crossrefMi(a) ? uzun() : undefined));
    await crossrefDuser(crossref, { neden: "http_429", istek: 1, crossref_sayfa: 0 });
    expect(crossref.beklemeler).toEqual([]);
  });

  test("retry_after_sifirsa_yine_bir_saniye_beklenir", async () => {
    const k = kur((_a, _i, sira) => (sira === 2 ? hata(429, { "retry-after": "0" }) : undefined)); // ilk DOAJ isteği
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.istekler[2]!.adres.href).toBe(k.istekler[1]!.adres.href);
    expect(k.istekler[2]!.bas - k.istekler[1]!.bit).toBe(1000); // yineleme de aralığa uyar
  });

  test("istek_kirk_bes_saniyede_kesilir_ve_yinelenir: yanıt da gövde de takılabilir", async () => {
    const d = DOAJ_DERGILERI[0]!;
    for (const tak of [
      (s: AbortController) => new Promise<Response>((_coz, reddet) => { s.signal.addEventListener("abort", () => reddet(s.signal.reason)); s.abort(); }),
      (s: AbortController) => { setTimeout(() => s.abort(), 0); return new Response(new ReadableStream({})); },
    ]) {
      sinyaller = [];
      const k = kur((_a, i) => (i === d.issn[0] ? tak(sinyaller.at(-1)!.denetleyici) : undefined));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(sinyaller[0]!.ms).toBe(45_000);
      expect(Math.max(...sinyaller.map((s) => s.ms))).toBe(45_000);
      expect(k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === d.issn[0])).toHaveLength(2);
      expect(k.depo().eksik_dergiler).toEqual([d.ad]);
      expect(satirlar()).toContainEqual({ olay: "doktrin_dergi_dustu", kaynak: "doaj", issn: d.issn[0], neden: "zaman_asimi" });
      gunluk = [];
      await crossrefDuser(kur((a) => (crossrefMi(a) ? tak(sinyaller.at(-1)!.denetleyici) : undefined)), { neden: "zaman_asimi", istek: 3, crossref_sayfa: 0 });
    }
  });

  test("bitmeyen_sayfalama_otuz_sayfada_kesilir", async () => {
    await crossrefDuser(kur((a, _i, sira) => (crossrefMi(a) ? crossrefYaniti([crossrefMakalesi(`10.1234/s${sira}`, { ISSN: ILK.issn })], "hep", 1000) : undefined)), { neden: "cok_sayfa", istek: 30, crossref_sayfa: 30 });

    const d = DOAJ_DERGILERI[0]!;
    const k = kur((_a, i, sira) => (i === d.issn[0] ? doajYaniti([doajMakalesi(`s${sira}`)], 1000) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === d.issn[0])).toHaveLength(30);
    expect(satirlar()).toContainEqual({ olay: "doktrin_dergi_dustu", kaynak: "doaj", issn: d.issn[0], neden: "cok_sayfa" });
  });

  test("yirmi_megabayti_asan_govde_okunmaz", async () => {
    const parca = new Uint8Array(1 << 20).fill(32);
    let verilen = 0;
    const koca = () => new Response(new ReadableStream({ pull: (c) => (++verilen > 40 ? c.close() : c.enqueue(parca)) }));
    await crossrefDuser(kur((a) => (crossrefMi(a) ? koca() : undefined)), { neden: "govde_cok_buyuk", istek: 1, crossref_sayfa: 0 });
    expect(verilen).toBeLessThan(25); // kalanı çekilmez

    verilen = 0;
    const d = DOAJ_DERGILERI[0]!;
    const k = kur((_a, i) => (i === d.issn[0] ? koca() : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(verilen).toBeLessThan(25);
    expect(k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === d.issn[0])).toHaveLength(1);
    expect(satirlar()).toContainEqual({ olay: "doktrin_dergi_dustu", kaynak: "doaj", issn: d.issn[0], neden: "govde_cok_buyuk" });
  });
});

describe("doktrinDeposunuTazele: eksik dergi", () => {
  test("dusen_derginin_kayitlari_onceki_depodan_tasinir", async () => {
    const baska = CROSSREF_DERGILERI[1]!.ad;
    const k = derlemle(kayitsiz(ILK));
    k.nesneler.set(GECEN_AY, eskiDepo([kayit({}), kayit({ dergi: baska, doi: "10.1234/baska", link: "https://doi.org/10.1234/baska" }), kayit({ kaynak: "doaj", doi: null, link: "https://dergi.example/doajdan" })]));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    const depo = k.depo();
    expect(depo.eksik_dergiler).toEqual([ILK.ad]);
    const tasinan = depo.kayitlar.filter((r) => r.baslik === "Eski Makale");
    // Yalnız düşen derginin, yalnız düşen kaynaktaki kaydı taşınır; kökü bugünkü kökleyiciyle yeniden hesaplanır.
    expect(tasinan).toEqual([kayit({ kok: kokMetin(normalMetin("Eski Makale")) })]);
  });

  test("yarida_dusen_derginin_yeni_kayitlari_da_kalir", async () => {
    const d = DOAJ_DERGILERI.find((x) => !CROSSREF_DERGILERI.some((c) => c.ad === x.ad))!;
    const yeni = doajMakalesi("yeni", { identifier: [{ type: "doi", id: "10.1234/yeni" }] });
    const k = kur((a, i) => (i !== d.issn[0] ? undefined : a.searchParams.get("page") === "1" ? doajYaniti([yeni], 2) : hata(500)));
    const eski = { dergi: d.ad, kaynak: "doaj" } as const;
    k.nesneler.set(GECEN_AY, eskiDepo([kayit(eski), kayit({ ...eski, baslik: "Eski Başlık", doi: "10.1234/YENI", link: "https://doi.org/10.1234/YENI" })]));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    const doilar = k.depo().kayitlar.filter((r) => r.dergi === d.ad).map((r) => r.doi);
    expect(doilar).toEqual(["10.1234/yeni", "10.1234/eski"]); // aynı DOI'de yeni kayıt kalır
    expect(k.depo().eksik_dergiler).toEqual([d.ad]);
  });

  test("kayit_donmeyen_ve_bozuk_yanit_veren_dergi_dusmus_sayilir", async () => {
    const d = DOAJ_DERGILERI[0]!;
    for (const yanit of [() => doajYaniti([]), () => json({ total: 1 }), () => new Response("{yarım")]) {
      const k = kur((_a, i) => (i === d.issn[0] ? yanit() : undefined));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(k.depo().eksik_dergiler).toEqual([d.ad]);
    }
    gunluk = [];
    const k = derlemle(kayitsiz(ILK));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual([ILK.ad]);
    expect(satirlar().slice(0, 2)).toEqual([{ olay: "doktrin_issn_yok", kaynak: "crossref", issn: ILK.issn[0] }, { olay: "doktrin_dergi_dustu", kaynak: "crossref", issn: ILK.issn[0], neden: "kayit_yok" }]);
  });

  test("bozuk_crossref_yaniti_butun_sorguyu_dusurur", async () => {
    for (const yanit of [() => json({ status: "ok" }), () => json({ status: "failed", message: {} }), () => new Response("{yarım")]) {
      await crossrefDuser(derlemle(UC_SAYFA, (a) => (a.searchParams.get("cursor") === imlecYaz(1) ? yanit() : undefined)), { neden: "bozuk_yanit", istek: 2, crossref_sayfa: 1 });
    }
  });

  test("toplam_dolmadan_biten_sayfalama_dusme_sayilir: eksik liste tam gibi yazılmaz", async () => {
    const doaj = DERGILER.find((d) => d.kaynak === "doaj")!;
    const k = kur((a, i) => (i === doaj.issn[0] ? (a.searchParams.get("page") === "1" ? doajYaniti([doajMakalesi("ilk")], 5) : doajYaniti([], 5)) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual([doaj.ad]);
    expect(k.depo().kayitlar.map((r) => r.link)).toContain("https://dergi.example/ilk"); // okunan kayıtlar kalır
    expect(k.istekler.filter((i) => !crossrefMi(i.adres) && issnOku(i.adres) === doaj.issn[0])).toHaveLength(2);
    expect(satirlar()).toContainEqual({ olay: "doktrin_dergi_dustu", kaynak: "doaj", issn: doaj.issn[0], neden: "eksik_sayfa" });
    gunluk = [];

    // Crossref'te her derginin kaydı gelmiş olsa bile toplam dolmadıysa hiçbir şey yazılmaz.
    const hepsi = CROSSREF_ISSNLERI.map((i) => crossrefMakalesi(`10.1234/${i}`, { ISSN: [i] }));
    const eksik = (ikinci: string | null) => kur((a) => (!crossrefMi(a) ? undefined : a.searchParams.get("cursor") === "*" ? crossrefYaniti(hepsi, ikinci, hepsi.length + 1) : crossrefYaniti([], "ucuncu", hepsi.length + 1)));
    await crossrefDuser(eksik("ikinci"), { neden: "eksik_sayfa", istek: 2, crossref_sayfa: 2 });
    await crossrefDuser(eksik(null), { neden: "eksik_sayfa", istek: 1, crossref_sayfa: 1 }); // imleç toplam dolmadan bitti
  });

  describe("Crossref listesinin bitişi", () => {
    const N = 10_390;
    /** Kaynaktaki bütün kayıtlar, dergilere karışık. */
    const kaynaktakiler = (n: number): unknown[] => Array.from({ length: n }, (_, i) => crossrefMakalesi(`10.1234/k${i}`, { ISSN: [CROSSREF_ISSNLERI[i % CROSSREF_ISSNLERI.length]] }));
    /** Verilen satırları biner biner sunar; satırlar bitince boş sayfa gelir. */
    const akis = (satirlari: unknown[], toplam: (sayfa: number) => number = () => N) =>
      kur(undefined, 200, SIMDI, (a) => {
        const sira = Number.parseInt(a.searchParams.get("cursor")!, 10) || 0;
        return crossrefYaniti(satirlari.slice(sira * 1000, (sira + 1) * 1000), imlecYaz(sira + 1), toplam(sira + 1));
      });
    const crossreftenGelen = (k: ReturnType<typeof kur>) => k.depo().kayitlar.filter((r) => r.kaynak === "crossref").length;
    const farklar = () => satirlar().filter((s) => s.olay === "doktrin_crossref_fark");

    test("yinelenen_satir_ilerleme_sayilmaz: kalan kayıtlar da okunur", async () => {
      const hepsi = kaynaktakiler(N);
      const satirlari = hepsi.slice(0, 1000);
      for (let i = 1000; i < N; i += 901) satirlari.push(...hepsi.slice(0, 99), ...hepsi.slice(i, i + 901)); // sayfa başına 99 tekrar
      const k = akis(satirlari);
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(crossreftenGelen(k)).toBe(N);
      expect(farklar()).toEqual([]);
    });

    test("gorulen_en_buyuk_toplama_dek_okunur", async () => {
      const k = akis(kaynaktakiler(N), (sayfa) => (sayfa >= 10 ? 9400 : N));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(crossreftenGelen(k)).toBe(N);
      expect(farklar()).toEqual([]);
      gunluk = [];
      await crossrefDuser(akis(kaynaktakiler(N).slice(0, 9400), (sayfa) => (sayfa === 1 ? 9399 : N)), { neden: "eksik_sayfa", istek: 11, crossref_sayfa: 11 });
    });

    test("binde_bire_dek_fark_kabul_edilir_ve_yazilir", async () => {
      for (const adet of [1, 10]) {
        const k = akis(kaynaktakiler(N - adet));
        expect(await doktrinDeposunuTazele(k.ortam), String(adet)).toBe("yazildi");
        expect(crossreftenGelen(k)).toBe(N - adet);
        expect(k.depo().eksik_dergiler).toEqual([]);
        expect(farklar()).toEqual([{ olay: "doktrin_crossref_fark", adet }]);
        gunluk = [];
      }
      await crossrefDuser(akis(kaynaktakiler(N - 11)), { neden: "eksik_sayfa", istek: 12, crossref_sayfa: 12 });
    });

    test("kucuk_son_sayfanin_tekrar_olmasi_listeyi_dusurmez", async () => {
      const hepsi = kaynaktakiler(10_000);
      const k = akis([...hepsi, hepsi[0], hepsi[1]], () => 10_002);
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(crossreftenGelen(k)).toBe(10_000);
      expect(farklar()).toEqual([{ olay: "doktrin_crossref_fark", adet: 2 }]);
    });

    test("doisiz_satir_toplami_doldurur_ama_yinelenirse_eksigi_saklamaz", async () => {
      const doisiz = (i: number) => crossrefMakalesi("", { DOI: undefined, title: [`DOI'siz ${i}`], ISSN: [ILK.issn[0]] });
      // Kaynakta 50 satırın DOI'si yok: liste her ay düşmez, sayısı yazılır.
      const k = akis([...kaynaktakiler(N - 50), ...Array.from({ length: 50 }, (_, i) => doisiz(i))]);
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      expect(crossreftenGelen(k)).toBe(N - 50);
      expect(farklar()).toEqual([]);
      expect(satirlar().at(-1)).toMatchObject({ olay: "doktrin_yazildi", doisiz: 50, sahipsiz: 0 });
      // Yalnız DOI'siz satırdan oluşan son sayfa «yinelenen» değildir.
      gunluk = [];
      const sonSayfa = akis([...kaynaktakiler(10_000), doisiz(1)], () => 10_001);
      expect(await doktrinDeposunuTazele(sonSayfa.ortam)).toBe("yazildi");
      expect(farklar()).toEqual([]);
      // Aynı DOI'siz satır 50 kez gelirse 49 makale eksiktir.
      gunluk = [];
      await crossrefDuser(akis([...kaynaktakiler(N - 50), ...Array.from({ length: 50 }, () => doisiz(1))]), { neden: "eksik_sayfa", istek: 12, crossref_sayfa: 12, doisiz: 50 });
    });
  });

  test("crossref_ilk_toplami_dusuk_bildirirse_eksik_liste_tam_sayilmaz", async () => {
    // İlk sayfa 2.000 der, sonraki gerçek toplamı (2.561) bildirir ama imleç orada biter.
    const k = derlemle(UC_SAYFA, (a) => {
      const imlec = a.searchParams.get("cursor");
      if (imlec === "*") return iletisiDegisen(crossrefSunucusu(UC_SAYFA)(a), (m) => void (m["total-results"] = 2000));
      return imlec === imlecYaz(1) ? iletisiDegisen(crossrefSunucusu(UC_SAYFA)(a), (m) => void (m["next-cursor"] = null)) : undefined;
    });
    await crossrefDuser(k, { neden: "eksik_sayfa", istek: 2, crossref_sayfa: 2 });
  });

  test("ayni_crossref_sayfasini_yineleyen_kaynak_tam_sayilmaz: on bir sayfadan biri bile", async () => {
    const derlem: Derlem = { [ILK.issn[0]!]: makaleler(10_390 - CROSSREF_ISSNLERI.length + 1) };
    /** Onuncu sayfanın ilk `kac` kaydı birinci sayfanınkilerdir. */
    const calistir = (kac: number) =>
      derlemle(derlem, (a) => (a.searchParams.get("cursor") === imlecYaz(9) ? iletisiDegisen(crossrefSunucusu(derlem)(a), (m) => void m.items.splice(0, kac, ...makaleler(kac).map((x) => ({ ISSN: ILK.issn, ...(x as object) })))) : undefined));
    await crossrefDuser(calistir(1000), { neden: "yinelenen_kayit", istek: 10, crossref_sayfa: 10 }); // hiç yeni kayıt yok: sürdürmek boşuna
    await crossrefDuser(calistir(999), { neden: "eksik_sayfa", istek: 12, crossref_sayfa: 12 });
    await crossrefDuser(calistir(100), { neden: "eksik_sayfa", istek: 12, crossref_sayfa: 12 }); // tekrarların yerindeki 100 makale hiç gelmedi
    await crossrefDuser(kur((a) => (crossrefMi(a) ? crossrefYaniti([crossrefMakalesi("10.1234/hep-ayni", { ISSN: ILK.issn })], "imlec", 3) : undefined)), { neden: "yinelenen_kayit", istek: 2, crossref_sayfa: 2 });
  });

  test("ikinci_issni_bulunmayan_dergi_dusmez", async () => {
    const d = CROSSREF_DERGILERI.find((x) => x.issn.length > 1)!;
    const k = derlemle({ [d.issn[1]!]: [] });
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual([]);
    expect(gunluk.map((s) => JSON.parse(s))).toContainEqual({ olay: "doktrin_issn_yok", kaynak: "crossref", issn: d.issn[1] });
  });

  test("dergilerin_onda_birinden_cogu_duserse_yazilmaz", async () => {
    const sinir = Math.floor(CROSSREF_DERGILERI.length / 10);
    const calistir = async (n: number) => {
      const k = derlemle(kayitsiz(...CROSSREF_DERGILERI.slice(0, n)));
      k.nesneler.set(GECEN_AY, eskiDepo([kayit({})]));
      return { sonuc: await doktrinDeposunuTazele(k.ortam), k };
    };
    const tam = await calistir(sinir);
    expect(tam.sonuc).toBe("yazildi");
    expect(tam.k.depo().eksik_dergiler).toHaveLength(sinir);
    const fazla = await calistir(sinir + 1);
    expect(fazla.sonuc).toBe("yetersiz");
    expect([...fazla.k.nesneler.keys()]).toEqual([GECEN_AY]);
    expect(fazla.k.kova.put).not.toHaveBeenCalled();
    expect(fazla.k.istekler).toHaveLength(1); // sonuç belli olunca DOAJ boşuna yorulmaz
    expect(satirlar()).toContainEqual({ olay: "doktrin_yetersiz", neden: "cok_dergi_dustu", dusen: sinir + 1, istek: 1, crossref_sayfa: 1, sahipsiz: 0, doisiz: 0, sure_ms: 200 });
  });

  test("onceki_aydan_belirgin_az_kayit_gelen_dergi_dusmus_sayilir", async () => {
    for (const [onceki, yeni, duser] of [
      [2282, 3, true],
      [100, 89, true],
      [100, 90, false],
      [10, 9, false],
      [9, 7, true],
      [9, 8, false], // küçük dergide tek kayıtlık azalma düşme değildir
      [2, 1, false],
    ] as const) {
      const k = derlemle({ [ILK.issn[0]!]: makaleler(yeni) });
      k.nesneler.set(GECEN_AY, eskiDepo(oncekiler(ILK, onceki)));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      const depo = k.depo();
      expect(depo.eksik_dergiler, `${onceki} → ${yeni}`).toEqual(duser ? [ILK.ad] : []);
      expect(depo.kayitlar.filter((r) => r.dergi === ILK.ad)).toHaveLength(duser ? onceki : yeni);
      expect(satirlar().some((s) => s.neden === "kayit_azaldi")).toBe(duser);
      gunluk = [];
    }
  });

  test("ana_issni_kaybolan_derginin_eski_kayitlari_korunur", async () => {
    const d = CROSSREF_DERGILERI.find((x) => x.ad === "İdare Hukuku ve İlimleri Dergisi")!;
    const k = derlemle({ [d.issn[0]!]: [] }); // ikinci ISSN 1 kayıt verir
    k.nesneler.set(GECEN_AY, eskiDepo(oncekiler(d, 43)));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual([d.ad]);
    expect(k.depo().kayitlar.filter((r) => r.dergi === d.ad && r.kaynak === "crossref")).toHaveLength(44);
  });

  test("kalici_kuculen_alti_dergi_yazimi_durdurmaz", async () => {
    const alti = CROSSREF_DERGILERI.filter((d) => d.issn.length === 1).slice(0, 6);
    expect(alti.length * 10).toBeGreaterThan(CROSSREF_DERGILERI.length); // gerçek düşme olsaydı eşik aşılırdı
    const doi = (d: Dergi, n: number) => `10.1234/${d.issn[0]}.${n}`;
    const eski = alti.flatMap((d) => Array.from({ length: 10 }, (_, n) => kayit({ dergi: d.ad, doi: doi(d, n), link: `https://doi.org/${doi(d, n)}` })));
    const derlem: Derlem = Object.fromEntries(alti.map((d) => [d.issn[0]!, Array.from({ length: 7 }, (_, n) => crossrefMakalesi(doi(d, n)))]));
    const aylar = await aylarca(eskiDepo(eski), [{ derlem }, { derlem }, { derlem }]);
    expect(aylar.map((x) => alti.map((d) => dergiSayisi(x, d)))).toEqual([Array(6).fill(10), Array(6).fill(7), Array(6).fill(7)]);
    expect(aylar.map((x) => x.eksik_dergiler)).toEqual([alti.map((d) => d.ad), [], []]);
  });

  test("kalici_kuculen_derginin_azalmasi_ertesi_ay_kabul_edilir", async () => {
    const derlem: Derlem = { [ILK.issn[0]!]: makaleler(80) };
    const aylar = await aylarca(eskiDepo(oncekiler(ILK, 100)), Array.from({ length: 6 }, () => ({ derlem })));
    expect(aylar.map((x) => dergiSayisi(x, ILK))).toEqual([100, 80, 80, 80, 80, 80]);
    expect(aylar.map((x) => x.eksik_dergiler)).toEqual([[ILK.ad], [], [], [], [], []]);
  });

  test("yazar_yazimi_degisen_doisiz_makaleler_ikiye_katlanmis_kalmaz", async () => {
    const d = DOAJ_DERGILERI.find((x) => !CROSSREF_DERGILERI.some((c) => c.ad === x.ad))!;
    const makaleler = Array.from({ length: 40 }, (_, n) => doajMakalesi(`m${n}`, { author: [{ name: `Deneme Yazar${n}` }] }));
    const eski = makaleler.map((_, n) => kayit({ dergi: d.ad, kaynak: "doaj", baslik: `Cezai Şart m${n}`, yazarlar: [`D. Yazar${n}`], cilt: "3", sayi: "1", doi: null, link: `https://dergi.example/m${n}` }));
    const yarim: Yanitlayici = (a, i) => (i === d.issn[0] ? doajYaniti(a.searchParams.get("page") === "1" ? makaleler : [], 41) : undefined);
    const tam: Yanitlayici = (_a, i) => (i === d.issn[0] ? doajYaniti(makaleler) : undefined);
    const aylar = await aylarca(eskiDepo(eski), [yarim, tam, tam].map((yanitla) => ({ yanitla })));
    expect(aylar.map((x) => dergiSayisi(x, d))).toEqual([80, 40, 40]); // düştüğü ay iki yazım da durur, tam yanıt gelince eskisi bırakılır
    expect(aylar.map((x) => x.eksik_dergiler)).toEqual([[d.ad], [], []]);
  });

  test("bir_issni_bulunmayan_yanit_tam_sayilmaz: eski kayıtlar sonraki ay da korunur", async () => {
    const d = CROSSREF_DERGILERI.find((x) => x.ad === "İdare Hukuku ve İlimleri Dergisi")!;
    const derlem: Derlem = { [d.issn[0]!]: [] };
    const aylar = await aylarca(eskiDepo(oncekiler(d, 43)), [{ derlem }, { derlem }, { derlem }]);
    expect(aylar.map((x) => dergiSayisi(x, d))).toEqual([44, 44, 44]);
    expect(aylar.map((x) => x.eksik_dergiler)).toEqual([[d.ad], [d.ad], [d.ad]]);
  });

  test("doaj_azalmasi_crossrefte_bulunanlar_dusulerek_olculur", async () => {
    const d = DOAJ_DERGILERI.find((x) => CROSSREF_DERGILERI.some((c) => c.ad === x.ad && c.issn.length === 1))!;
    const crossrefIssn = CROSSREF_DERGILERI.find((c) => c.ad === d.ad)!.issn[0]!;
    const doiler = (on: string, n: number) => Array.from({ length: n }, (_, i) => `10.1234/${on}${i}`);
    const eskiler = (kaynak: "crossref" | "doaj", l: string[]) => l.map((doi) => kayit({ dergi: d.ad, kaynak, doi, link: `https://doi.org/${doi}` }));
    const calistir = async (eski: DepoKaydi[], crossref: string[], doaj: string[]) => {
      const k = derlemle({ [crossrefIssn]: crossref.map((x) => crossrefMakalesi(x)) }, (_a, i) => (i === d.issn[0] ? doajYaniti(doaj.map((x) => doajMakalesi(x, { identifier: [{ type: "doi", id: x }] }))) : undefined));
      k.nesneler.set(GECEN_AY, eskiDepo(eski));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      return k.depo();
    };
    // DOAJ 100'den 30'a indi; kalan 30 Crossref'te zaten var, yalnız DOAJ'da olan 30 makale kayboldu.
    const ortaklar = doiler("ortak", 70);
    const yalnizDoaj = doiler("yalniz", 30);
    const inen = await calistir([...eskiler("crossref", ortaklar), ...eskiler("doaj", yalnizDoaj)], ortaklar, ortaklar.slice(0, 30));
    expect(inen.eksik_dergiler).toEqual([d.ad]);
    expect(inen.kayitlar.filter((r) => r.doi?.startsWith("10.1234/yalniz"))).toHaveLength(30);
    // Yalnız DOAJ'da olan makaleler Crossref'e girip DOAJ'dan çıktıysa bu azalma değildir.
    const giren = await calistir([...eskiler("crossref", ortaklar), ...eskiler("doaj", yalnizDoaj)], [...ortaklar, ...yalnizDoaj], ortaklar.slice(0, 3));
    expect(giren.eksik_dergiler).toEqual([]);
    // Crossref o ay düştüyse taşınacak eski Crossref kayıtlarına bakılır.
    const ikisi = await calistir([...eskiler("crossref", ortaklar), ...eskiler("doaj", yalnizDoaj)], [], ortaklar.slice(0, 30));
    expect(ikisi.kayitlar.filter((r) => r.dergi === d.ad).map((r) => r.doi).sort()).toEqual([...ortaklar, ...yalnizDoaj].sort());
  });

  test("ayni_sayfayi_yineleyen_kaynak_tam_sayilmaz", async () => {
    const d = DOAJ_DERGILERI[0]!;
    const sayfa = (nler: number[]) => doajYaniti(nler.map((n) => doajMakalesi(`m${n}`)), 100);
    const calistir = async (ikinci: number[]) => {
      const k = kur((a, i) => (!crossrefMi(a) && i === d.issn[0] ? sayfa(a.searchParams.get("page") === "1" ? dilim(100, 50, 0) : ikinci) : undefined));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      return k.depo();
    };
    expect((await calistir(dilim(100, 50, 0))).eksik_dergiler).toEqual([d.ad]);
    expect(satirlar()).toContainEqual({ olay: "doktrin_dergi_dustu", kaynak: "doaj", issn: d.issn[0], neden: "yinelenen_kayit" });
    expect((await calistir([49, ...dilim(100, 50, 1).slice(1)])).eksik_dergiler).toEqual([]); // kaynağın tek yinelenen kaydı düşme değildir
  });

  test("onceki_depoda_kaydi_olmayan_dergi_duserse_ilk_hafta_yazilmaz", async () => {
    const calistir = async (gun: number, onceki: DepoKaydi[] | null, dusen: Dergi = ILK) => {
      const k = dusen.kaynak === "crossref" ? derlemle(kayitsiz(dusen), undefined, ayinGunu(gun)) : kur((_a, i) => (dusen.issn.includes(i) ? hata(503) : undefined), 200, ayinGunu(gun));
      if (onceki !== null) k.nesneler.set(GECEN_AY, eskiDepo(onceki));
      const sonuc = await doktrinDeposunuTazele(k.ortam);
      if (sonuc !== "yazildi") expect(k.kova.put).not.toHaveBeenCalled();
      else expect(k.depo().eksik_dergiler).toEqual([dusen.ad]);
      return sonuc;
    };
    expect(await calistir(1, null)).toBe("yetersiz");
    expect(await calistir(7, null)).toBe("yetersiz");
    expect(satirlar()).toContainEqual(expect.objectContaining({ olay: "doktrin_yetersiz", neden: "ilk_hafta" }));
    expect(await calistir(8, null)).toBe("yazildi"); // kalıcı kapanan dergi yazımı hep engellemez
    expect(await calistir(1, tamOnceki())).toBe("yazildi"); // eski kayıtlar taşınır: beklemeye gerek yok
    expect(await calistir(1, tamOnceki((d) => d === ILK))).toBe("yetersiz");
    // Crossref ana kaynaktır: yalnız DOAJ kaydı olan derginin Crossref'i düşerse beklenir; tersi beklenmez (DOAJ kayıtları Crossref'inkilerle birleşmiş olabilir).
    const ikiKaynakli = CROSSREF_DERGILERI.find((c) => DOAJ_DERGILERI.some((x) => x.ad === c.ad))!;
    const doajdaki = DOAJ_DERGILERI.find((x) => x.ad === ikiKaynakli.ad)!;
    expect(await calistir(1, tamOnceki((d) => d === ikiKaynakli), ikiKaynakli)).toBe("yetersiz");
    expect(await calistir(1, tamOnceki((d) => d === doajdaki), doajdaki)).toBe("yazildi");
  });

  test("gecen_ay_da_eksik_olan_dergi_ertelemeyi_yeniden_baslatmaz", async () => {
    const calistir = async (eksik: string[]) => {
      const k = derlemle(kayitsiz(ILK), undefined, ayinGunu(1));
      k.nesneler.set(GECEN_AY, eskiDepo(tamOnceki((d) => d === ILK), eksik));
      return doktrinDeposunuTazele(k.ortam);
    };
    expect(await calistir([ILK.ad])).toBe("yazildi"); // geçen ay bir hafta zaten beklendi
    expect(await calistir([CROSSREF_DERGILERI[1]!.ad])).toBe("yetersiz");
  });

  test("doaj_kapaliyken_crossref_yazilir", async () => {
    const doajAdlari = DOAJ_DERGILERI.map((d) => d.ad);
    const kapali = (sure: number | ((a: URL) => number), gun: number, yanit: () => Response | Promise<Response>) => kur((a) => (crossrefMi(a) ? undefined : yanit()), sure, ayinGunu(gun));

    const k = kapali(200, 1, () => hata(403));
    k.nesneler.set(GECEN_AY, eskiDepo(tamOnceki()));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual(doajAdlari);
    expect(k.depo().kayitlar.filter((r) => r.kaynak === "doaj").map((r) => r.dergi)).toEqual(doajAdlari); // önceki aydan taşındı
    expect(k.depo().kayitlar.filter((r) => r.doi?.startsWith("10.1234/"))).toHaveLength(CROSSREF_ISSNLERI.length);
    expect(k.istekler.filter((i) => !crossrefMi(i.adres))).toHaveLength(2); // kapalı olduğu anlaşılınca kalan dergiler sorulmaz
    expect(satirlar()).toContainEqual({ olay: "doktrin_kaynak_kapali", kaynak: "doaj" });

    // Yanıt vermeden asılan DOAJ on dakikayı tüketmez.
    const asili = kapali((a) => (crossrefMi(a) ? 1500 : 45_000), 1, () => Promise.reject(new TypeError("asıldı")));
    asili.nesneler.set(GECEN_AY, eskiDepo(tamOnceki()));
    expect(await doktrinDeposunuTazele(asili.ortam)).toBe("yazildi");

    // İlk ayda DOAJ hiç yoksa hafta sonunda yine yazılır.
    expect(await doktrinDeposunuTazele(kapali(200, 7, () => hata(403)).ortam)).toBe("yetersiz");
    const sekizinci = kapali(200, 8, () => hata(403));
    expect(await doktrinDeposunuTazele(sekizinci.ortam)).toBe("yazildi");
    expect(sekizinci.depo().eksik_dergiler).toEqual(doajAdlari);
  });

  test("art_arda_olmayan_aksamalar_doaji_kapatmaz", async () => {
    const calistir = async (siralar: number[], bozuk: number[] = []) => {
      const icinde = (l: number[], i: string): boolean => l.some((s) => DOAJ_DERGILERI[s]!.issn.includes(i));
      const k = kur((a, i) => (crossrefMi(a) ? undefined : icinde(siralar, i) ? hata(403) : icinde(bozuk, i) ? doajYaniti([]) : undefined));
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      return { eksik: k.depo().eksik_dergiler, istek: k.istekler.filter((i) => !crossrefMi(i.adres)).length };
    };
    const adlar = (l: Dergi[]): string[] => l.map((d) => d.ad);
    expect(await calistir([0, 2, 5])).toEqual({ eksik: adlar([0, 2, 5].map((s) => DOAJ_DERGILERI[s]!)), istek: DOAJ_DERGILERI.length });
    expect(await calistir([2, 3])).toEqual({ eksik: adlar(DOAJ_DERGILERI.slice(2)), istek: 4 }); // art arda ikisi: kapalı
    expect(await calistir([2, 4], [3])).toEqual({ eksik: adlar(DOAJ_DERGILERI.slice(2, 5)), istek: DOAJ_DERGILERI.length }); // aradaki boş yanıt da kaynağın açık olduğunu gösterir
  });

  test("doajda_kaydi_bozulan_dergiler_kaynagi_kapatmaz", async () => {
    const bozuk = DOAJ_DERGILERI.slice(0, 3);
    const k = kur((a, i) => (!crossrefMi(a) && bozuk.some((d) => d.issn.includes(i)) ? doajYaniti([]) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual(bozuk.map((d) => d.ad));
    expect(k.istekler.filter((i) => !crossrefMi(i.adres))).toHaveLength(DOAJ_DERGILERI.length);
  });

  test("birden_cok_eski_depoda_en_yenisinden_tasinir", async () => {
    const k = derlemle(kayitsiz(ILK));
    k.nesneler.set(`${DEPO_ONEKI}2026-10.json.gz`, eskiDepo([kayit({ baslik: "Ekimdeki" })]));
    k.nesneler.set(GECEN_AY, eskiDepo([kayit({ baslik: "Kasımdaki" })]));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().kayitlar.filter((r) => r.dergi === ILK.ad).map((r) => r.baslik)).toEqual(["Kasımdaki"]);
    expect([...k.nesneler.keys()]).toEqual([BU_AY]);
  });

  test("onceki_depo_bozuksa_toplama_yine_yazilir", async () => {
    const k = derlemle(kayitsiz(ILK));
    k.nesneler.set(GECEN_AY, new TextEncoder().encode("gzip değil, en az yirmi bayt"));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().eksik_dergiler).toEqual([ILK.ad]);
    expect(gunluk.join("\n")).toContain("doktrin_onceki_depo_okunamadi");
  });
});

describe("doktrinDeposunuTazele: tekilleştirme", () => {
  const ortak = DERGILER.find((d) => d.kaynak === "doaj" && CROSSREF_DERGILERI.some((c) => c.ad === d.ad))!;
  const crossrefIssn = CROSSREF_DERGILERI.find((c) => c.ad === ortak.ad)!.issn[0]!;

  test("ayni_doi_iki_kaynakta_tek_kayit", async () => {
    const k = derlemle({ [crossrefIssn]: [crossrefMakalesi("10.1234/AYNI"), crossrefMakalesi("10.1234/lisansli", { license: [{ URL: "https://creativecommons.org/licenses/by/4.0/" }] })] }, (_a, i) => {
      if (i === ortak.issn[0]) {
        const doi = (id: string) => ({ identifier: [{ type: "doi", id }], journal: { license: [{ type: "CC BY-NC" }] } });
        return doajYaniti([doajMakalesi("1", doi("10.1234/ayni")), doajMakalesi("2", doi("10.1234/lisansli")), doajMakalesi("3", doi("10.1234/yalniz-doaj"))]);
      }
      return undefined;
    });
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    const bul = (doi: string) => k.depo().kayitlar.filter((r) => r.doi?.toLowerCase() === doi);
    expect(bul("10.1234/ayni")).toHaveLength(1);
    expect(bul("10.1234/ayni")[0]).toMatchObject({ kaynak: "crossref", baslik: "Tahliye Taahhüdünün Geçerliliği 10.1234/AYNI", lisans: "CC BY-NC" });
    expect(bul("10.1234/lisansli")).toEqual([expect.objectContaining({ kaynak: "crossref", lisans: "CC BY 4.0" })]);
    expect(bul("10.1234/yalniz-doaj")).toEqual([expect.objectContaining({ kaynak: "doaj" })]);
  });

  test("doisiz_doaj_kaydi_ayni_sayidaki_ayni_basliksa_tekrarlanmaz", async () => {
    const ayni = { title: "TAHLİYE TAAHHÜDÜNÜN GEÇERLİLİĞİ", journal: { volume: "1", number: "2" } };
    const crossrefte = ["10.1234/x", "10.1234/y"].map((doi) => crossrefMakalesi(doi, { title: ["Tahliye Taahhüdünün Geçerliliği"] }));
    const k = derlemle({ [crossrefIssn]: crossrefte }, (_a, i) => (i === ortak.issn[0] ? doajYaniti([doajMakalesi("ayni", ayni), doajMakalesi("baska-sayi", { ...ayni, journal: { volume: "1", number: "3" } })]) : undefined));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    // DOI'leri ayrı iki kayıt (aynı başlıkla) ayrı kalır; DOI'siz kayıt yalnız aynı cilt ve sayıdaysa aynı makale sayılır.
    expect(k.depo().kayitlar.filter((r) => r.dergi === ortak.ad && /tahliye/iu.test(r.baslik.toLocaleLowerCase("tr"))).map((r) => r.link)).toEqual(["https://doi.org/10.1234/x", "https://doi.org/10.1234/y", "https://dergi.example/baska-sayi"]);
  });
});

describe("doktrinDeposunuTazele: aynı başlıklı farklı makaleler ve lisans", () => {
  const ortak = DOAJ_DERGILERI.find((d) => CROSSREF_DERGILERI.some((c) => c.ad === d.ad))!;
  const crossrefIssn = CROSSREF_DERGILERI.find((c) => c.ad === ortak.ad)!.issn[0]!;
  const yalniz = (crossref: unknown[], doaj: unknown[]) => derlemle({ [crossrefIssn]: crossref }, (_a, i) => (i === ortak.issn[0] ? doajYaniti(doaj) : undefined));
  const linkler = (k: ReturnType<typeof kur>, desen: RegExp): string[] => k.depo().kayitlar.filter((r) => r.dergi === ortak.ad && desen.test(r.baslik)).map((r) => r.link);

  test("yazarlari_ortusmeyen_ayni_baslikli_makaleler_ayri_kalir", async () => {
    const title = "Karar İncelemesi";
    const cr = (doi: string, family: string) => crossrefMakalesi(doi, { title: [title], author: [{ given: "Deneme", family }] });
    const dj = (kimlik: string, ...adlar: string[]) => doajMakalesi(kimlik, { title, author: adlar.map((name) => ({ name })), journal: { volume: "1", number: "2" } });
    const k = yalniz([cr("10.1234/x", "Birinci"), cr("10.1234/y", "Şahinoğlu")], [dj("sahinoglu", "SAHINOGLU Deneme"), dj("ucuncu", "Deneme Üçüncü"), dj("dorduncu", "Deneme Dördüncü"), dj("yazarsiz")]);
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    // İkinci Crossref kaydının yazarıyla örtüşen ve yazarı bilinmeyen kayıt birleşir; öbür ikisi ayrı makaledir.
    expect(linkler(k, /Karar/)).toEqual(["https://doi.org/10.1234/x", "https://doi.org/10.1234/y", "https://dergi.example/ucuncu", "https://dergi.example/dorduncu"]);
  });

  test("ayni_linki_paylasan_farkli_makaleler_ayri_kalir: sayının ortak sayfası", async () => {
    const link = [{ type: "fulltext", url: "https://dergi.example/sayi-1" }];
    const k = yalniz([], [doajMakalesi("bir", { link }), doajMakalesi("iki", { link }), doajMakalesi("iki", { link })]);
    k.nesneler.set(GECEN_AY, eskiDepo([]));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.depo().kayitlar.filter((r) => r.link === link[0]!.url).map((r) => r.baslik)).toEqual(["Cezai Şart bir", "Cezai Şart iki"]);
  });

  test("doaj_dustugu_ay_lisans_onceki_depodan_tamamlanir", async () => {
    const eski = (): Uint8Array => eskiDepo([kayit({ dergi: ortak.ad, doi: `10.1234/${crossrefIssn}`.toUpperCase(), link: "https://doi.org/10.1234/x", lisans: "CC BY-NC" })]);
    const lisans = async (doajDuser: boolean) => {
      const k = kur((a, i) => (doajDuser && !crossrefMi(a) && i === ortak.issn[0] ? hata(403) : undefined));
      k.nesneler.set(GECEN_AY, eski());
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      return k.depo().kayitlar.find((r) => r.doi === `10.1234/${crossrefIssn}`)!.lisans;
    };
    expect(await lisans(true)).toBe("CC BY-NC");
    expect(await lisans(false)).toBeNull(); // DOAJ yanıt verdi ve lisans bildirmedi: eskisi sürdürülmez
  });

  test("doaj_dustugu_ay_cilt_ve_sayi_onceki_depodan_tamamlanir", async () => {
    const eski = (): Uint8Array => eskiDepo([kayit({ dergi: ortak.ad, doi: `10.1234/${crossrefIssn}`.toUpperCase(), link: "https://doi.org/10.1234/x", cilt: "99", sayi: "7" })]);
    const yeri = async (doajDuser: boolean) => {
      const k = derlemle({ [crossrefIssn]: [crossrefMakalesi(`10.1234/${crossrefIssn}`, { volume: undefined, issue: undefined })] }, (a, i) => (doajDuser && !crossrefMi(a) && i === ortak.issn[0] ? hata(403) : undefined));
      k.nesneler.set(GECEN_AY, eski());
      expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
      const r = k.depo().kayitlar.find((x) => x.doi === `10.1234/${crossrefIssn}`)!;
      return [r.cilt, r.sayi];
    };
    expect(await yeri(true)).toEqual(["99", "7"]);
    expect(await yeri(false)).toEqual([null, null]); // DOAJ yanıt verdi ve yer bildirmedi: eskisi sürdürülmez
  });
});

describe("doktrinDeposunuTazele: depo ve kota", () => {
  test("kota_dolunca_eski_depo_kalir", async () => {
    const k = kur();
    k.nesneler.set(GECEN_AY, eskiDepo([kayit({})]));
    k.d1.ayarla(KOTA_TAVANLARI.r2_bayt);
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("atlandi");
    expect([...k.nesneler.keys()]).toEqual([GECEN_AY]);
    expect(k.kova.put).not.toHaveBeenCalled();
    expect(k.d1.kullanilan()).toBe(KOTA_TAVANLARI.r2_bayt);
    expect(gunluk.join("\n")).toContain("doktrin_kota_dolu");
    expect(k.istekler).toEqual([]); // yer yoksa kaynaklar her gece boşuna sorulmaz
  });

  test("kota_toplama_surerken_dolarsa_yazilmaz", async () => {
    const k = kur((_a, _i, sira) => void (sira === 10 && k.d1.ayarla(KOTA_TAVANLARI.r2_bayt)) as undefined);
    k.nesneler.set(GECEN_AY, eskiDepo([kayit({})]));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("atlandi");
    expect(k.istekler).toHaveLength(1 + DOAJ_DERGILERI.length); // kota toplamanın ortasında doldu, toplama sürdü
    expect([...k.nesneler.keys()]).toEqual([GECEN_AY]);
    expect(gunluk.join("\n")).toContain("doktrin_kota_dolu");
  });

  test("gelecekteki_ayin_deposuna_dokunulmaz", async () => {
    const k = kur();
    const gelecek = `${DEPO_ONEKI}2027-01.json.gz`;
    k.nesneler.set(gelecek, new Uint8Array(3));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect([...k.nesneler.keys()].sort()).toEqual([BU_AY, gelecek]);
  });

  test("yeni_yazilinca_eskisi_silinir_ve_yeri_iade_edilir", async () => {
    const k = kur();
    const eski = eskiDepo([kayit({})]);
    k.nesneler.set(GECEN_AY, eski);
    k.nesneler.set("korpus/baska-nesne", new Uint8Array(5));
    k.d1.ayarla(10_000 + eski.byteLength);
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect([...k.nesneler.keys()].sort()).toEqual([BU_AY, "korpus/baska-nesne"].sort());
    expect(k.d1.kullanilan()).toBe(10_000 + k.nesneler.get(BU_AY)!.byteLength);
    expect(k.kova.put.mock.invocationCallOrder[0]!).toBeLessThan(k.kova.delete.mock.invocationCallOrder[0]!); // önce yeni yazılır
  });

  test("eski_silinemezse_yeri_iade_edilmez_yeni_depo_gecerlidir", async () => {
    const k = kur();
    const eski = eskiDepo([]);
    k.nesneler.set(GECEN_AY, eski);
    k.d1.ayarla(eski.byteLength);
    k.kova.delete.mockRejectedValueOnce(new Error("r2"));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(k.d1.kullanilan()).toBe(eski.byteLength + k.nesneler.get(BU_AY)!.byteLength);
    expect(gunluk.join("\n")).toContain("doktrin_eski_depo_silinemedi");
  });

  test("eszamanli_yazan_varsa_ezilmez", async () => {
    const k = kur();
    const oteki = new Uint8Array([1, 2, 3]);
    k.kova.head.mockImplementationOnce(async () => {
      k.nesneler.set(BU_AY, oteki); // yoklamadan hemen sonra öteki koşu yazdı
      return null;
    });
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("guncel");
    expect(k.nesneler.get(BU_AY)).toBe(oteki);
    expect(k.d1.kullanilan()).toBe(0);
  });

  test("depoda_ozet_yok", async () => {
    const k = kur();
    await doktrinDeposunuTazele(k.ortam);
    const metin = JSON.stringify(k.depo());
    expect(metin).not.toMatch(/OZET|abstract/);
    expect(Object.keys(k.depo().kayitlar[0]!).sort()).toEqual(["baslik", "cilt", "dergi", "doi", "kaynak", "kok", "link", "lisans", "sayi", "yazarlar", "yil"]);
  });

  test("gunlukte_baslik_ve_yazar_yok", async () => {
    const YASAK = /Tahliye|Cezai|Gizliyazar|Eskiyazar|Eski Makale|OZET|https?:/;
    const d = DOAJ_DERGILERI[0]!;
    const reddet = () => Promise.reject(new TypeError("Tahliye Gizliyazar https://api.crossref.org/x"));
    const k = kur((_a, i, sira) => (sira === 1 || i === d.issn[0] ? reddet() : sira === 7 ? hata(503) : undefined));
    k.nesneler.set(GECEN_AY, eskiDepo([kayit({})]));
    expect(await doktrinDeposunuTazele(k.ortam)).toBe("yazildi");
    expect(gunluk.join("\n")).not.toMatch(YASAK);
    expect(satirlar()).toContainEqual({ olay: "doktrin_dergi_dustu", kaynak: "doaj", issn: d.issn[0], neden: "ag_hatasi" });
    expect(satirlar().at(-1)).toEqual({ olay: "doktrin_yazildi", ay: "2026-12", dergi: DERGILER.length, dusen: 1, istek: k.istekler.length, crossref_sayfa: 1, sahipsiz: 0, doisiz: 0, kayit: k.depo().kayitlar.length, bayt: k.nesneler.get(BU_AY)!.byteLength, sure_ms: k.ortam.saat.simdi() - SIMDI });

    gunluk = [];
    const dusen = kur((a) => (crossrefMi(a) ? reddet() : undefined));
    expect(await doktrinDeposunuTazele(dusen.ortam)).toBe("yetersiz");
    expect(satirlar()).toHaveLength(1);
    expect(gunluk.join("\n")).not.toMatch(YASAK);
  });
});
