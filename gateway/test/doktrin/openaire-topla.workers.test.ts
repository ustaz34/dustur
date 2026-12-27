// OpenAIRE diliminin toplanması (Tur 18, Görev 9). R2 ve kota (D1) Miniflare'de gerçektir; `getir` ve saat sahtedir, ağ yoktur. Kayıtlar, adlar ve özet sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { KOTA_TAVANLARI } from "../../src/arsiv/kota";
import { KOKLEYICI_SURUMU, kokMetin, normalMetin } from "../../src/arsiv/normal";
import { DEPO_ONEKI, DOKTRIN_ONEKI, type DepoKaydi, type EkDepo } from "../../src/doktrin/depo-tipi";
import { ekDepoAnahtari, ekDepoOku, type OpenaireDilimi } from "../../src/doktrin/openaire";
import { DILIM_SURESI_MS, ISTEK_AZAMI, openaireDiliminiTazele } from "../../src/doktrin/openaire-topla";
import type { DoktrinOrtami } from "../../src/doktrin/topla";

const R2 = env.ARSIV_PAKET;
const DILIMLER: readonly OpenaireDilimi[] = [{ ad: "2021-2099", bas: 2021, bit: 2099 }, { ad: "2011-2020", bas: 2011, bit: 2020 }, { ad: "1900-2010", bas: 1900, bit: 2010 }];
const [YENI, ORTA, ESKI] = DILIMLER.map(ekDepoAnahtari) as [string, string, string];
const ANA = `${DEPO_ONEKI}2026-12.json.gz`;
const OZET = "SENTETIK OZET METNI";
const GUN_2 = Date.parse("2026-12-02T02:50:00Z"); // sırası `ORTA`dan başlar

const kayit = (i: number, ek: Record<string, unknown> = {}) => ({
  id: `deneme________::${i}`,
  mainTitle: `Tahliye Taahhüdü Üzerine ${i}. İnceleme`,
  authors: [{ fullName: "Gizliyazar, Deneme", name: "Deneme", surname: "Gizliyazar" }],
  descriptions: [OZET],
  publicationDate: `${2011 + (i % 10)}-01-01`,
  container: { name: "Deneme Hukuk Dergisi" },
  pids: [{ scheme: "doi", value: `10.1234/m${i}` }],
  instances: [{ type: "Article", urls: [`https://doi.org/10.1234/m${i}`] }],
  ...ek,
});
type Kayit = ReturnType<typeof kayit>;
const json = (veri: unknown): Response => new Response(JSON.stringify(veri), { headers: { "content-type": "application/json" } });
const hata = (kod: number, basliklar: Record<string, string> = {}): Response => new Response("<html>hata</html>", { status: kod, headers: basliklar });
/** Kodlanmadan giderse bozulan imleç. Son sayfada da yeni imleç verir; ondan sonrası boştur. */
const imlecYaz = (sira: number): string => `${sira}/+=&#`;
const sunucu = (kayitlar: readonly Kayit[], boy = 100) => (a: URL): Response => {
  const imlec = a.searchParams.get("cursor")!;
  const sira = imlec === "*" ? 0 : Number.parseInt(imlec, 10);
  if (imlec !== "*" && imlec !== imlecYaz(sira)) return hata(400);
  return json({ header: { numFound: kayitlar.length, pageSize: boy, nextCursor: imlecYaz(sira + 1) }, results: kayitlar.slice(sira * boy, (sira + 1) * boy) });
};
const uret = (n: number): Kayit[] => Array.from({ length: n }, (_, i) => kayit(i));

const gzip = async (veri: unknown): Promise<ArrayBuffer> => new Response(new Blob([JSON.stringify(veri)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
const depoKaydi = (baslik: string, doi: string | null, yil: number): DepoKaydi => ({ baslik, yazarlar: [], dergi: "Deneme Hukuk Dergisi", yil, cilt: null, sayi: null, doi, link: `https://doi.org/${doi ?? "x"}`, lisans: null, kaynak: "crossref", kok: kokMetin(normalMetin(baslik)) });
const depo = (ay: string, kayitlar: DepoKaydi[] = []) => ({ surum: 1, ay, toplanma_tarihi: `${ay}-01`, kokleyici_surumu: KOKLEYICI_SURUMU, eksik_dergiler: [], kayitlar });
const oku = async (anahtar: string): Promise<EkDepo> => ekDepoOku((await R2.get(anahtar))!);

function kur(yanitla: (a: URL, sira: number) => Response | Promise<Response>, simdi = GUN_2, sureMs = 1_000) {
  let an = simdi;
  const istekler: { adres: URL; secenek: RequestInit; bas: number; bit: number }[] = [];
  const getir = async function (this: unknown, girdi: string, secenek: RequestInit): Promise<Response> {
    expect(this).toBeUndefined(); // `fetch` başka bir `this` ile çağrılmaz
    const istek = { adres: new URL(girdi), secenek, bas: an, bit: 0 };
    istekler.push(istek);
    istek.bit = an += sureMs;
    return yanitla(istek.adres, istekler.length);
  };
  const ortam: DoktrinOrtami = {
    env: { ARSIV_PAKET: R2, ARSIV_SICAK: env.ARSIV_SICAK, UA_ILETISIM: "https://hukuk.example/hakkinda" },
    getir: getir as unknown as typeof fetch,
    saat: { simdi: () => an, bekle: async (ms) => void (an += ms) },
    bekle: async (ms) => void (an += ms),
  };
  return { ortam, istekler, gecen: () => an - simdi, kos: () => openaireDiliminiTazele(ortam, DILIMLER) };
}

const kullanilan = async (): Promise<number> => (await env.ARSIV_SICAK.prepare("SELECT kullanilan FROM kota WHERE kalem = 'r2_bayt'").first<number>("kullanilan")) ?? 0;
const kotayiAyarla = (n: number) => env.ARSIV_SICAK.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('r2_bayt', '1970-01-01T00:00:00.000Z', ?1)").bind(n).run();
const anahtarlar = async (): Promise<string[]> => (await R2.list({ prefix: DOKTRIN_ONEKI })).objects.map((o) => o.key);

let gunluk: string[];
const satirlar = (): Record<string, unknown>[] => gunluk.map((s) => JSON.parse(s) as Record<string, unknown>);
beforeEach(async () => {
  gunluk = [];
  for (const y of ["log", "error", "warn", "info"] as const) vi.spyOn(console, y).mockImplementation((...a: unknown[]) => void gunluk.push(a.map(String).join(" ")));
  await kotayiAyarla(0);
  await R2.put(ANA, await gzip(depo("2026-12", [depoKaydi("Kira Sözleşmesinin Devri", "10.1234/ana", 2015)])));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await R2.delete(await anahtarlar());
});

/** Yazılmayan koşu: eski nesne durur, sayaç oynamaz, neden günlüktedir. */
async function yazilmaz(k: ReturnType<typeof kur>, neden: string, ek: Record<string, unknown> = {}): Promise<void> {
  const eski = await gzip(depo("2026-11", [depoKaydi("Eski Makale", "10.1234/eski", 2012)]));
  await R2.put(ORTA, eski);
  await kotayiAyarla(0);
  gunluk = [];
  expect(await k.kos(), neden).toBe("yetersiz");
  expect(new Uint8Array(await (await R2.get(ORTA))!.arrayBuffer())).toEqual(new Uint8Array(eski));
  expect(await kullanilan()).toBe(0);
  expect(satirlar()).toEqual([expect.objectContaining({ olay: "openaire_yetersiz", dilim: "2011-2020", neden, istek: k.istekler.length, ...ek })]);
}

describe("istekler ve yazım", () => {
  test("dilim_sayfalanir_ve_yazilir", async () => {
    const k = kur(sunucu(uret(250)));
    expect(await k.kos()).toBe("yazildi");
    expect(k.istekler.map((i) => [i.adres.origin + i.adres.pathname, Object.fromEntries(i.adres.searchParams)])).toEqual(
      ["*", imlecYaz(1), imlecYaz(2)].map((cursor) => [
        "https://api.openaire.eu/graph/v2/researchProducts",
        { search: "hukuk", type: "publication", countryCode: "TR", fromPublicationDate: "2011-01-01", toPublicationDate: "2020-12-31", pageSize: "100", cursor },
      ]),
    );
    for (const { secenek } of k.istekler) expect([secenek.redirect, new Headers(secenek.headers).get("user-agent")]).toEqual(["manual", "loop-hukuk-altyapi/0.1.0 (+https://hukuk.example/hakkinda)"]);
    for (let i = 1; i < 3; i++) expect(k.istekler[i]!.bas - k.istekler[i - 1]!.bit).toBeGreaterThanOrEqual(1_000);

    const d = await oku(ORTA);
    expect(d).toMatchObject({ surum: 1, ay: "2026-12", toplanma_tarihi: "2026-12-02", kokleyici_surumu: KOKLEYICI_SURUMU });
    expect(d.kayitlar).toHaveLength(250);
    expect(d.kayitlar[0]).toMatchObject({ yazarlar: ["Deneme Gizliyazar"], kaynak: "openaire", kok: kokMetin(normalMetin(d.kayitlar[0]!.baslik)) });
    const yillar = d.kayitlar.map((r) => r.yil!);
    expect(yillar).toEqual([...yillar].sort((a, b) => b - a)); // yeniden eskiye
    const { size } = (await R2.head(ORTA))!;
    expect(await kullanilan()).toBe(size);
    expect(satirlar()).toEqual([{ olay: "openaire_yazildi", dilim: "2011-2020", kayit: 250, yinelenen: 0, yili_depoda: 0, bayt: size, toplam: 250, gelen: 250, makale_degil: 0, dergisiz: 0, hukuk_disi: 0, basliksiz: 0, linksiz: 0, istek: 3, sure_ms: k.gecen() }]);
    expect(JSON.stringify([d, gunluk])).not.toContain(OZET);
    expect(gunluk.join()).not.toMatch(/Gizliyazar|Tahliye|10\.1234/);
  });

  test("suzulenler_ozette_sayilir", async () => {
    const doisiz = (i: number, dergi: string, yil: number) => kayit(i, { container: { name: dergi }, publicationDate: `${yil}-01-01`, pids: [{ scheme: "handle", value: `1/${i}` }] });
    const kayitlar = [
      kayit(1),
      kayit(2, { container: { name: "Deneme Sağlık Dergisi" } }),
      kayit(3, { container: { name: "Deneme İlahiyat Dergisi" } }),
      doisiz(4, "Deneme Hukuk Dergisi", 2016), // ana depoda bu derginin 2015'i var
      doisiz(5, "Deneme Hukuk Dergisi", 2012),
      doisiz(6, "Başka Hukuk Dergisi", 2015),
      kayit(7, { pids: null, instances: [{ type: "Article", urls: ["http://arsiv.example/7"] }] }),
    ];
    expect(await kur(sunucu(kayitlar)).kos()).toBe("yazildi");
    expect((await oku(ORTA)).kayitlar.map((r) => r.link).sort()).toEqual(["https://doi.org/10.1234/m1", "https://hdl.handle.net/1/5", "https://hdl.handle.net/1/6"]);
    expect(satirlar()[0]).toMatchObject({ olay: "openaire_yazildi", kayit: 3, gelen: 7, hukuk_disi: 2, linksiz: 1, yili_depoda: 1, yinelenen: 0 });
  });

  // 25 Aralık 2026'da ölçüldü: 2024 yılı 1.758 kayıt, 100'lük sayfa 1.009 ms.
  test("olculen_hizda_bir_dakikada_biter", async () => {
    const k = kur(sunucu(uret(1_758)), GUN_2, 1_009);
    expect(await k.kos()).toBe("yazildi");
    expect(k.istekler).toHaveLength(18);
    expect(k.gecen()).toBeLessThan(60_000);
    expect((await oku(ORTA)).kayitlar).toHaveLength(1_758);
  });

  test("ana_depodaki_makale_yinelenmez", async () => {
    const kayitlar = [
      kayit(1, { pids: [{ scheme: "doi", value: "10.1234/ANA" }] }),
      kayit(2, { mainTitle: "KİRA SÖZLEŞMESİNİN DEVRİ.", publicationDate: "2015-05-05", pids: null }),
      kayit(3),
      kayit(4, { mainTitle: kayit(3).mainTitle, publicationDate: kayit(3).publicationDate, pids: null }), // aynı makalenin arşivdeki eşi
    ];
    // Ana depo başka kökleyiciyle yazılmışsa da başlık tanınır.
    await R2.put(ANA, await gzip({ ...depo("2026-12", [{ ...depoKaydi("Kira Sözleşmesinin Devri", "10.1234/ana", 2015), kok: "eskikok" }]), kokleyici_surumu: "eski@0" }));
    expect(await kur(sunucu(kayitlar)).kos()).toBe("yazildi");
    expect((await oku(ORTA)).kayitlar.map((r) => r.doi)).toEqual(["10.1234/m3"]);
    expect(satirlar()[0]).toMatchObject({ kayit: 1, yinelenen: 3 });
    // Hepsi ana depoda olan dilim de tazelenmiştir: boş yazılır, ertesi gece yeniden sorulmaz.
    await R2.delete(ORTA);
    expect(await kur(sunucu(kayitlar.slice(0, 2))).kos()).toBe("yazildi");
    expect(await oku(ORTA)).toMatchObject({ ay: "2026-12", kayitlar: [] });
  });

  test("ustune_yazilan_dilimin_yeri_iade_edilir", async () => {
    const eski = await gzip(depo("2026-11", Array.from({ length: 50 }, (_, i) => depoKaydi(`Eski ${i}`, `10.1234/e${i}`, 2012))));
    await R2.put(ORTA, eski);
    await kotayiAyarla(eski.byteLength + 7);
    expect(await kur(sunucu(uret(25))).kos()).toBe("yazildi"); // tam yarısı: küçülme sayılmaz
    expect(await kullanilan()).toBe((await R2.head(ORTA))!.size + 7);
  });

  test("yarisindan_aza_dusen_dilim_eskisinin_ustune_yazilmaz", async () => {
    const eskiKayitlar = Array.from({ length: 50 }, (_, i) => depoKaydi(`Eski Makale ${i}`, `10.1234/e${i}`, 2012));
    await R2.put(ORTA, await gzip(depo("2026-11", eskiKayitlar)));
    expect(await kur(sunucu(uret(24))).kos()).toBe("yetersiz");
    expect(await oku(ORTA)).toMatchObject({ ay: "2026-11", kayitlar: { length: 50 } });
    expect(await kullanilan()).toBe(0);
    expect(satirlar()).toEqual([expect.objectContaining({ olay: "openaire_yetersiz", dilim: "2011-2020", neden: "kuculdu", eski: 50, kayit: 24, gelen: 24 })]);

    // Eski künyelerin çoğu artık ana depodaysa azalma kayıp değildir: dilim hep eski kalmasın.
    await R2.put(ANA, await gzip(depo("2026-12", eskiKayitlar.slice(0, 40))));
    expect(await kur(sunucu(uret(5))).kos()).toBe("yazildi");
    expect((await oku(ORTA)).kayitlar).toHaveLength(5);
    // Eski dilim boşsa ya da açılamıyorsa karşılaştırılacak bir şey yoktur.
    for (const eski of [await gzip(depo("2026-11")), "gzip değil"]) {
      await R2.put(ORTA, eski);
      expect(await kur(sunucu(uret(1))).kos()).toBe("yazildi");
    }
  });

  test("ayni_anda_yazan_kosu_ezilmez", async () => {
    const baskasi = await gzip(depo("2026-12"));
    for (const eskiVar of [false, true]) {
      await R2.delete(ORTA);
      if (eskiVar) await R2.put(ORTA, await gzip(depo("2026-11")));
      const k = kur(async (a) => {
        await R2.put(ORTA, baskasi);
        return sunucu(uret(5))(a);
      });
      expect(await k.kos()).toBe("guncel");
      expect((await oku(ORTA)).kayitlar).toEqual([]);
      expect(await kullanilan()).toBe(0);
    }
  });
});

test("yazim_duserse_ayrilan_yer_yalniz_nesne_degismediyse_iade_edilir", async () => {
  const eski = await gzip(depo("2026-11"));
  for (const [eskiVar, yazildi] of [[false, false], [false, true], [true, false], [true, true]] as const) {
    await R2.delete(ORTA);
    if (eskiVar) await R2.put(ORTA, eski);
    await kotayiAyarla(1_000);
    const k = kur(sunucu(uret(5)));
    const kova = {
      get: (a: string) => R2.get(a),
      head: (a: string) => R2.head(a),
      put: async (a: string, b: ArrayBuffer) => {
        if (yazildi) await R2.put(a, b);
        throw new Error("yanıt kayboldu");
      },
    };
    await expect(openaireDiliminiTazele({ ...k.ortam, env: { ...k.ortam.env, ARSIV_PAKET: kova as unknown as R2Bucket } }, DILIMLER)).rejects.toThrow("yanıt kayboldu");
    expect((await kullanilan()) > 1_000, JSON.stringify([eskiVar, yazildi])).toBe(yazildi); // belirsizse iade yok: sayaç gerçeğin altına inmez
  }
});

describe("sıra", () => {
  test("her_gece_tazelenmemis_bir_dilim", async () => {
    const yazilanlar: string[][] = [];
    for (let gun = 2; gun <= 5; gun++) {
      const k = kur(sunucu(uret(3)), Date.parse(`2026-12-0${gun}T02:50:00Z`));
      const sonuc = await k.kos();
      yazilanlar.push([sonuc, ...(await anahtarlar()).filter((a) => a !== ANA)]);
      expect(k.istekler).toHaveLength(sonuc === "yazildi" ? 1 : 0);
    }
    expect(yazilanlar).toEqual([["yazildi", ORTA], ["yazildi", ESKI, ORTA], ["yazildi", ESKI, ORTA, YENI], ["guncel", ESKI, ORTA, YENI]]);
  });

  test("dusen_dilim_oburlerini_bekletmez", async () => {
    const dusen = (a: URL): Response => (a.searchParams.get("fromPublicationDate") === "2011-01-01" ? hata(400) : sunucu(uret(3))(a));
    const sonuclar: string[] = [];
    for (let gun = 2; gun <= 5; gun++) sonuclar.push(await kur(dusen, Date.parse(`2026-12-0${gun}T02:50:00Z`)).kos());
    expect(sonuclar).toEqual(["yetersiz", "yazildi", "yazildi", "yetersiz"]);
  });

  test("okunamayan_nesne_yeniden_toplanir", async () => {
    await R2.put(ORTA, "gzip değil");
    expect(await kur(sunucu(uret(3))).kos()).toBe("yazildi");
    expect((await oku(ORTA)).kayitlar).toHaveLength(3);
  });

  test("dilim_yoksa_hicbir_sey_kosmaz", async () => {
    const k = kur(() => hata(500));
    const dokunulmaz = new Proxy({}, { get: () => { throw new Error("dokunulmamalı"); } });
    expect(await openaireDiliminiTazele({ ...k.ortam, env: dokunulmaz as never }, [])).toBe("guncel");
    expect(k.istekler).toEqual([]);
  });
});

describe("yazılmayan durumlar", () => {
  test("yarim_dilim_yazilmaz", async () => {
    const tam = sunucu(uret(250));
    await yazilmaz(kur((a, sira) => (sira >= 2 ? hata(503) : tam(a))), "http_503", { istek: 4, gelen: 100, toplam: 250 }); // ikinci sayfa iki kez yinelenir
    await yazilmaz(kur((a, sira) => (sira === 2 ? hata(403) : tam(a))), "http_403", { istek: 2 }); // kalıcı hata yinelenmez
    await yazilmaz(kur((a, sira) => (sira === 2 ? hata(302, { location: "https://baska.example/" }) : tam(a))), "http_302", { istek: 2 });
    await yazilmaz(kur((a, sira) => (sira === 2 ? new Response('{"header":') : tam(a))), "bozuk_yanit");
    await yazilmaz(kur((a, sira) => (sira === 2 ? json({ results: [] }) : tam(a))), "bozuk_yanit");
    await yazilmaz(kur(() => Promise.reject(new Error("ağ: gizli adres"))), "ag_hatasi", { istek: 3 });
    // Liste bildirilen toplamı doldurmadan bitti.
    const eksik = (sonraki: string | null) => () => json({ header: { numFound: 250, nextCursor: sonraki }, results: uret(100) });
    await yazilmaz(kur(eksik(null)), "eksik_sayfa", { istek: 1 });
    await yazilmaz(kur((a, sira) => (sira === 1 ? tam(a) : json({ header: { numFound: 250, nextCursor: "x" }, results: [] }))), "eksik_sayfa", { istek: 2 });
  });

  test("imlec_ilerlemezse_durur", async () => {
    await yazilmaz(kur(() => json({ header: { numFound: 250, nextCursor: "*" }, results: uret(100) })), "imlec_ilerlemiyor", { istek: 1 });
    let n = 0; // imleç değişiyor, kayıtlar aynı
    await yazilmaz(kur(() => json({ header: { numFound: 250, nextCursor: `x${n++}` }, results: uret(100) })), "imlec_ilerlemiyor", { istek: 2 });
  });

  test("yuzde_birlik_eksik_kabul_edilir", async () => {
    const sayfa = (toplam: number) => (_a: URL, sira: number) => json({ header: { numFound: toplam, nextCursor: null }, results: sira === 1 ? uret(100) : [] });
    expect(await kur(sayfa(101)).kos()).toBe("yazildi");
    expect(satirlar()[0]).toMatchObject({ toplam: 101, gelen: 100 });
    await yazilmaz(kur(sayfa(102)), "eksik_sayfa");
  });

  test("bos_ya_da_kunyesiz_yanit_eskiyi_silmez", async () => {
    await yazilmaz(kur(sunucu([])), "kayit_yok");
    await yazilmaz(kur(sunucu([kayit(1, { container: null })])), "kayit_yok", { dergisiz: 1 }); // alanların adı değişirse eski künyeler silinmesin
  });

  test("buyuk_dilim_gunluge_yazilir", async () => {
    // Toplam ilk sayfada belli: kalan istekler atılmaz.
    await yazilmaz(kur(() => json({ header: { numFound: ISTEK_AZAMI * 100 + 1, nextCursor: "x" }, results: uret(100) })), "buyuk_dilim", { istek: 1, toplam: ISTEK_AZAMI * 100 + 1 });
    // Kaynak istenenden küçük sayfa verirse sınıra istek sayısı gelir.
    await yazilmaz(kur(sunucu(uret(1_000), 20), GUN_2, 10), "buyuk_dilim", { istek: ISTEK_AZAMI, toplam: 1_000 });
  });

  test("sure_dolunca_durur", async () => {
    const k = kur(sunucu(uret(3_000)), GUN_2, 20_000);
    await yazilmaz(k, "sure");
    expect(k.istekler.at(-1)!.bas - GUN_2).toBeLessThan(DILIM_SURESI_MS);
    expect(k.istekler.length).toBeGreaterThan(5);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort());
    await yazilmaz(kur(() => Promise.reject(new Error("kesildi"))), "zaman_asimi", { istek: 3 });
  });

  test("retry_after_beklenir_sigmiyorsa_birakilir", async () => {
    const k = kur((a, sira) => (sira === 1 ? hata(429, { "retry-after": "60" }) : sunucu(uret(3))(a)));
    expect(await k.kos()).toBe("yazildi");
    expect(k.istekler[1]!.bas - k.istekler[0]!.bit).toBe(60_000);
    await yazilmaz(kur(() => hata(429, { "retry-after": "3600" })), "http_429", { istek: 1 });
  });

  test("cok_buyuk_govde_okunmaz", async () => {
    const parca = new Uint8Array(1024 * 1024);
    let verilen = 0;
    const akis = () => new ReadableStream<Uint8Array>({ pull: (d) => (verilen++, d.enqueue(parca)) });
    await yazilmaz(kur(() => new Response(akis())), "govde_cok_buyuk", { istek: 1 });
    expect(verilen).toBeLessThan(30);
  });

  test("kota_dolu_atlanir", async () => {
    const k = kur(sunucu(uret(3)));
    await kotayiAyarla(KOTA_TAVANLARI.r2_bayt);
    expect(await k.kos()).toBe("atlandi");
    expect(k.istekler).toEqual([]);
    expect(satirlar()).toEqual([{ olay: "openaire_kota_dolu" }]);
    expect(await R2.head(ORTA)).toBeNull();
  });

  test("iletisim_adresi_olmadan_istek_gitmez", async () => {
    for (const UA_ILETISIM of [undefined, "", "kisi@ornek.test", "mailto:x"]) {
      const k = kur(sunucu(uret(3)));
      expect(await openaireDiliminiTazele({ ...k.ortam, env: { ...k.ortam.env, UA_ILETISIM } as never }, DILIMLER)).toBe("ayar:UA_ILETISIM");
      expect(k.istekler).toEqual([]);
    }
  });

  test("ana_depo_okunamiyorsa_istek_gitmez", async () => {
    await R2.put(ANA, "gzip değil");
    const k = kur(sunucu(uret(3)));
    await expect(k.kos()).rejects.toThrow();
    expect(k.istekler).toEqual([]);
  });
});
