// Bedesten'de olmayan değişiklik kanununun Resmî Gazete'den açılması, maddesi ve değişen maddedeki geçiş hükmü notu. Yerel D1 ve KV; ağ yok. Kanun metinleri kurgudur.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { topluSorguZarfi } from "../../src/araclar/toplu-sorgu";
import { kendiMaddeleri } from "../../src/dayanak/degisiklik-kanunu";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { FederasyonBaglami } from "../../src/federasyon";
import { MevzuatKunye, type CagriSonucu, type RGKalemi } from "../../src/tipler";
import { Zarf } from "../../src/zarf";
import { kanun, sahteBaglam, sha256Hex, temizle, yazBelge } from "../arsiv/sicak-ortak";
import aktifJson from "../manifestler/aktif.json";

const ab = sahteBaglam();
const bekleyenler: Promise<unknown>[] = [];
let cagrilar: CagriIstegi[];

/** Değişiklik kanununun kurgusu: kendi maddeleri 1–4 ve geçici 1; tırnak içinde başka kanunlara eklenen maddeler, biri kendi sırasındaki numarayla. */
const METIN = [
  "31 Temmuz 2026 CUMA",
  "ÖRNEK KANUNLARDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN",
  "Kanun No. 7589",
  "Kabul Tarihi: 16/7/2026",
  "MADDE 1- 2004 sayılı Kanunun 1 inci maddesi aşağıdaki şekilde değiştirilmiştir.",
  "“MADDE 2- Alıntıdaki birinci kurgu hüküm. “Bir” ibaresi.",
  "MADDE 3- Alıntının süren kurgu hükmü.”",
  "MADDE 2- 2659 sayılı Kanunun mülga 3 üncü maddesi yeniden düzenlenmiştir.",
  "“Atama ve görev süresi:",
  "MADDE 3- Alıntılanan kenar başlıklı kurgu hüküm.",
  "GEÇİCİ MADDE 27- Alıntılanan geçici kurgu hüküm.”",
  "MADDE 3- 6098 sayılı Kanunun 55 inci maddesine aşağıdaki fıkra eklenmiştir.",
  "“Kurgu faiz fıkrası zarardan indirilmez.”",
  "GEÇİCİ MADDE 1- (1) Kanunun 55 inci maddesinde yapılan kurgu değişiklik, sonraki olaylara uygulanır.",
  "(2) İkinci kurgu geçiş fıkrası.",
  "MADDE 4- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
  "30/7/2026",
].join("\n");

const rg = (sira: number, baslik: string, ek: Partial<RGKalemi> = {}) => ({
  tip: "rg",
  kaynak: "resmi_gazete",
  kimlik: `rg:20260731-${sira}`,
  tarih: "2026-07-31",
  mukerrer: null,
  sira,
  baslik,
  url: `https://www.resmigazete.gov.tr/eskiler/2026/07/20260731-${sira}.htm`,
  bicim: "htm",
  resmi_link: `https://www.resmigazete.gov.tr/eskiler/2026/07/20260731-${sira}.htm`,
  tr_uri: `tr://rg/2026-07-31/${sira}`,
  ...ek,
}) as RGKalemi;
const KALEM = rg(1, "7589 Örnek Kanunlarda Değişiklik Yapılmasına Dair Kanun");
const TUZAK = [rg(2, "17589 Örnek Kanun"), rg(3, "7589 sayılı Örnek Karar (Karar Sayısı: 7589)"), rg(4, "75890 Örnek Kanun")];

const TBK = MevzuatKunye.parse({ tip: "mevzuat", kaynak: "bedesten", kimlik: "bedesten_mevzuat:102000", mevzuat_no: "6098", ad: "TÜRK BORÇLAR KANUNU", tur: "KANUN", tertip: "5", rg_tarihi: null, rg_sayisi: null, gerekce_id: null, resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/102000", tr_uri: "tr://kanun/6098" });
const TBK_METNI = [
  "TÜRK BORÇLAR KANUNU",
  "MADDE 49 – (Değişik: 1/2/2010-6000/1 md.) Kusurlu ve hukuka aykırı bir fiille başkasına zarar veren kurgu hüküm.",
  "MADDE 55 – (Ek fıkra: 16/7/2026-7589/3 md.) (Değişik cümle: 1/3/2024-7499/2 md.) (Ek: 5/4/2025-7550/1 md.) Destekten yoksun kalma kurgu hükmü.",
  "MADDE 56 – (İptal: Anayasa Mahkemesinin 5/7/2026 tarihli ve E.: 2025/1, K.: 2026/2 sayılı Kararı ile.)",
].join("\n");

let fihrist: RGKalemi[] | null;
let mukerrer: RGKalemi[];
let rgMetni: string;
let kalemHatasi: boolean;

async function belge(metin: string): Promise<CagriSonucu> {
  return { tamam: true, veri: { kunye: null, mime: "text/plain", metin, ham_sha256: await sha256Hex(metin), ham_b64: null, uyarilar: [] } };
}

function baglam(arsiv: FederasyonBaglami["arsiv"] = ab): FederasyonBaglami {
  const cagir = async (istek: CagriIstegi): Promise<CagriSonucu> => {
    cagrilar.push(istek);
    const g = istek.govde as Record<string, unknown>;
    if (istek.kaynak === "bedesten" && istek.islem === "mevzuat_ara") {
      const ogeler = g["mevzuat_no"] === "6098" ? [TBK] : [];
      return { tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: [] } };
    }
    if (istek.kaynak === "bedesten" && istek.islem === "mevzuat_metni") return belge(TBK_METNI);
    if (istek.kaynak === "resmi_gazete" && istek.islem === "fihrist") {
      if (fihrist === null) return { tamam: false, sebep: "http_503" };
      const ogeler = g["mukerrer"] === undefined ? fihrist : mukerrer;
      return { tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar: g["mukerrer"] === undefined && mukerrer.length > 0 ? ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2"] : [] } };
    }
    if (istek.kaynak === "resmi_gazete" && istek.islem === "kalem_getir") return kalemHatasi ? { tamam: false, sebep: "http_503" } : belge(rgMetni);
    return { tamam: false, sebep: "http_404" };
  };
  return {
    env,
    manifestler: aktifJson,
    bekci: () => ({ cagir, durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }) }),
    saat: { simdi: () => Date.parse("2026-12-29T09:00:00Z"), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: (soz) => void bekleyenler.push(soz),
    arsiv,
  } as FederasyonBaglami;
}

async function getir(girdi: Record<string, unknown>, ctx = baglam()): Promise<Zarf> {
  const zarf = await mevzuatGetirZarfi(ctx, girdi);
  await Promise.all(bekleyenler.splice(0));
  expect(Zarf.parse(zarf)).toEqual(zarf);
  return zarf;
}
const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
const metin = (z: Zarf): string => z.belgeler[0]!.metin;
const rgCagrilari = (): string[] => cagrilar.filter((c) => c.kaynak === "resmi_gazete").map((c) => c.islem);

beforeEach(async () => {
  await temizle();
  for (const { name } of (await env.KUNYE_KV.list()).keys) await env.KUNYE_KV.delete(name);
  cagrilar = [];
  fihrist = [...TUZAK, KALEM];
  mukerrer = [];
  rgMetni = METIN;
  kalemHatasi = false;
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  // Arşivdeki kanun: numarayı notunda anar, sonundaki çizelge yayım gününü yazar.
  await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), [TBK_METNI, "6098 SAYILI KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE", "7589", "55", "31/7/2026"].join("\n"), { vektorle: false });
});
afterEach(() => vi.restoreAllMocks());

describe("Bedesten'de olmayan değişiklik kanunu", () => {
  test("adresi Resmî Gazete'den açar; eşleme saklanır, fihrist bir daha okunmaz", async () => {
    const z = await getir({ tr_uri: "tr://kanun/7589" });
    expect(z.durum).toBe("sonuc_var");
    expect(z.belgeler[0]!.kunye).toMatchObject({ tip: "rg", tr_uri: "tr://rg/2026-07-31/1", tarih: "2026-07-31" });
    expect(metin(z)).toContain("Kanun No. 7589");
    expect(notlar(z)).toContain("Resmî Gazete'den (31/7/2026)");
    expect(notlar(z)).toContain("değişmiş olabilir");
    expect(rgCagrilari()).toEqual(["fihrist", "kalem_getir"]);
    cagrilar = [];
    expect((await getir({ mevzuat_no: "7589" })).durum).toBe("sonuc_var");
    expect(rgCagrilari()).toEqual(["kalem_getir"]);
  });

  test("kanunun kendi maddesi: tırnaktaki madde sanılmaz", async () => {
    const z = await getir({ tr_uri: "tr://kanun/7589/m3" });
    expect(metin(z)).toBe("MADDE 3- 6098 sayılı Kanunun 55 inci maddesine aşağıdaki fıkra eklenmiştir.\n“Kurgu faiz fıkrası zarardan indirilmez.”");
    expect(z.sorgu_yorumu.maddeler).toEqual(["3"]);
    expect(metin(await getir({ mevzuat_no: "7589", madde: "geçici 1" }))).toMatch(/^GEÇİCİ MADDE 1-[^]*İkinci kurgu geçiş fıkrası\.$/);
    expect(metin(await getir({ tr_uri: "tr://kanun/7589/gecici-m1" }))).toContain("sonraki olaylara uygulanır");
    expect(metin(await getir({ tr_uri: "tr://kanun/7589/m4" }))).toBe("MADDE 4- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.");
  });

  test("olmayan madde: tırnaktaki numara sonuç vermez", async () => {
    const z = await getir({ tr_uri: "tr://kanun/7589/m27" });
    expect(z.durum).toBe("sonuc_yok");
    expect(notlar(z)).toContain("1–4");
  });

  test("sorgu bütün metne bakar", async () => {
    const z = await getir({ tr_uri: "tr://kanun/7589", sorgu: "geçici madde" });
    expect(metin(z)).toMatch(/^GEÇİCİ MADDE 1-/);
    expect(metin(z)).not.toContain("GEÇİCİ MADDE 27");
    expect(metin(await getir({ tr_uri: "tr://kanun/7589", sorgu: "atama süresi" }))).toMatch(/^MADDE 2-/);
    expect((await getir({ tr_uri: "tr://kanun/7589", sorgu: "olmayansözcük" })).durum).toBe("sonuc_yok");
  });

  test("yalnız «<no> » ile başlayan kanun başlığı kabul edilir", async () => {
    fihrist = TUZAK;
    const z = await getir({ tr_uri: "tr://kanun/7589" });
    expect(z.durum).not.toBe("sonuc_var");
    expect(rgCagrilari()).toEqual(["fihrist"]);
    expect(notlar(z)).toContain("resmi_gazete_ara");
    expect((await env.KUNYE_KV.list({ prefix: "d" })).keys).toEqual([]);
  });

  test("asıl sayıda yoksa en çok BİR mükerrer fihristi daha okunur", async () => {
    fihrist = TUZAK;
    mukerrer = [rg(1, KALEM.baslik, { mukerrer: 1, kimlik: "rg:20260731M1-1", tr_uri: "tr://rg/2026-07-31/M1/1" })];
    expect((await getir({ tr_uri: "tr://kanun/7589" })).durum).toBe("sonuc_var");
    expect(rgCagrilari()).toEqual(["fihrist", "fihrist", "kalem_getir"]);
  });

  test("bakılamadı ile yok ayrı söylenir", async () => {
    fihrist = null;
    const z = await getir({ tr_uri: "tr://kanun/7589" });
    expect(notlar(z)).toContain("bakılamadı");
  });

  test("arşivde anılmayan numarada Resmî Gazete'ye gidilmez", async () => {
    const z = await getir({ tr_uri: "tr://kanun/7001" });
    expect(z.durum).toBe("sonuc_yok");
    expect(rgCagrilari()).toEqual([]);
  });
});

describe("geçiş hükmü notu", () => {
  const not = (z: Zarf) => z.sorgu_yorumu.notlar.filter((n) => n.includes("geçici maddesinde"));

  test("değişen maddede tek satır, en yeni iki kanun; yazdığı çağrı çalışır", async () => {
    const z = await getir({ tr_uri: "tr://kanun/6098/m55" });
    const [satir, ...fazla] = not(z);
    expect(fazla).toEqual([]);
    expect(satir).toContain("7589 (16/7/2026)");
    expect(satir).toContain("7550 (5/4/2025)");
    expect(satir).not.toContain("7499");
    expect(rgCagrilari()).toEqual([]); // ek istek yok
    // Nottaki çağrı olduğu gibi araca verilir.
    const cagri = /mevzuat_getir\(tr_uri: (\S+?), sorgu: "([^"]+)"\)/.exec(satir!)!;
    const acilan = await getir({ tr_uri: cagri[1]!, sorgu: cagri[2]! });
    expect(acilan.durum).toBe("sonuc_var");
    expect(metin(acilan)).toMatch(/^GEÇİCİ MADDE 1-/);
  });

  test("eski değişiklikte, iptalde ve bütün kanunda yazılmaz", async () => {
    expect(not(await getir({ tr_uri: "tr://kanun/6098/m49" }))).toEqual([]);
    expect(not(await getir({ tr_uri: "tr://kanun/6098/m56" }))).toEqual([]);
    expect(not(await getir({ tr_uri: "tr://kanun/6098", depth: "full" }))).toEqual([]);
  });
});

test("kapanmayan tırnak: sonrası güvenilmez", () => {
  const s = kendiMaddeleri("MADDE 1- A.\nMADDE 2- B.\n“kapanmayan\nMADDE 3- C.");
  expect([s.dengeli, s.maddeler.map((m) => m.ad)]).toEqual([false, ["1"]]);
});

/** Metninde verilen sorgu hata veren D1. */
const bozukArsiv = (sql: string) =>
  sahteBaglam({ env: Object.create(env, { ARSIV_SICAK: { value: { prepare: (q: string) => { if (q.includes(sql)) throw new Error("d1"); return env.ARSIV_SICAK.prepare(q); }, batch: (d: D1PreparedStatement[]) => env.ARSIV_SICAK.batch(d) } } }) as never });
const YURUTME = "MADDE 3- (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.";
const gecicisiz = ["MADDE 1- Birinci kurgu madde.", "MADDE 2- Bu Kanun yayımı tarihinde yürürlüğe girer.", YURUTME].join("\n");

describe("düzeltme turu 1", () => {
  const ADRES = "tr://kanun/7589";

  test.each([
    ["fihrist yanıtsız", () => { fihrist = null; return baglam(); }, "http_503"],
    ["arşiv sorgusu hatalı", () => baglam(bozukArsiv("parca_fts MATCH")), "ayristirma"],
    ["kanun metni okunamıyor", () => { kalemHatasi = true; return baglam(); }, "http_503"],
    ["fihristte yok", () => { fihrist = TUZAK; return baglam(); }, "indeks_yok"],
  ])("I-1 %s: «yok» denmez", async (_ad, kur, sebep) => {
    const z = await getir({ tr_uri: ADRES }, kur());
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", sebep]);
    expect(z.kaynaklar_durumu.map((k) => k.kaynak)).toContain("bedesten");
    expect(notlar(z)).not.toContain("metin Resmî Gazete'den");
  });

  test("I-1 toplu_sorgu okunamayan işi kalanlar'a koyar", async () => {
    fihrist = null;
    const z = await topluSorguZarfi(baglam() as never, { belgeler: [{ ad: "a", tr_uri: ADRES }] });
    expect(z.dokum!.yapilamayan).toBe(1);
    expect(z.kalanlar?.belgeler).toHaveLength(1);
  });

  test("I-2 tırnak dengesizken geçici madde sorgusu yarım sonuç vermez", async () => {
    rgMetni = ["MADDE 1- A.", "MADDE 2- B.", "“kapanmayan kurgu alıntı", "GEÇİCİ MADDE 1- G."].join("\n");
    const z = await getir({ tr_uri: ADRES, sorgu: "geçici madde" });
    expect([z.durum, z.belgeler]).toEqual(["kaynak_erisilemedi", []]);
    expect(notlar(z)).toContain("bölüm bölüm");
    const soz = await getir({ tr_uri: ADRES, sorgu: "kurgu B." + " madde" });
    expect([notlar(soz).includes("eksik olabilir"), soz.uyari.includes("eslesme_belirsiz")]).toEqual([true, true]);
  });

  test.each([
    ["aynı satırda", "MADDE 2- Bir. MADDE 3- İki."],
    ["kapanan tırnağın ardında", "“alıntı.” MADDE 2- Bir.\nMADDE 3- İki."],
    ["U+2010 tiresi", "MADDE 2\u2010 Bir.\nMADDE 3\u2011 İki."],
  ])("I-3 %s başlık tanınır", (_ad, orta) => {
    const s = kendiMaddeleri(`MADDE 1- A.\n${orta}\nMADDE 4- D.`);
    expect([s.dengeli, s.maddeler.map((m) => m.ad)]).toEqual([true, ["1", "2", "3", "4"]]);
  });

  test("I-3 sıra atlarsa bulunan verilir, bulunamayana «yok» denmez", async () => {
    rgMetni = "MADDE 1- A.\nMADDE 2- B.\nMADDE 4- D.";
    expect(metin(await getir({ tr_uri: `${ADRES}/m4` }))).toBe("MADDE 4- D.");
    expect((await getir({ tr_uri: `${ADRES}/m3` })).durum).toBe("kaynak_erisilemedi");
  });

  test("I-4 geçici maddesi olmayan kanun: söylenir, yürürlük maddesi verilir", async () => {
    rgMetni = gecicisiz;
    const z = await getir({ tr_uri: ADRES, sorgu: "geçici madde" });
    expect(metin(z)).toBe("MADDE 2- Bu Kanun yayımı tarihinde yürürlüğe girer.");
    expect(notlar(z)).toContain("bu kanunun geçici maddesi yok; yürürlük maddesi: m.2");
  });

  test("I-5 kesilen metin söylenir; toplu_sorguda uzun madde komşusunu düşürmez", async () => {
    rgMetni = `MADDE 1- ${"Uzun kurgu cümle. ".repeat(6000)}\nMADDE 2- B.`;
    expect((await getir({ tr_uri: `${ADRES}/m1` })).sorgu_yorumu.notlar[0]).toMatch(/^metin bitmedi/);
    expect(notlar(await getir({ tr_uri: ADRES }))).toContain("devamı: tr://rg/2026-07-31/1/b2");
    const t = await topluSorguZarfi(baglam() as never, { belgeler: [{ ad: "a", tr_uri: `${ADRES}/m1` }, { ad: "b", tr_uri: "tr://kanun/6098/m55" }] });
    expect(t.dokum!.yapilamayan).toBe(0);
    expect(JSON.stringify(t).length).toBeLessThan(48_000);
  });

  test("I-6 bakılan kanunların en küçük günü okunur", async () => {
    await temizle();
    for (const [no, gun] of [["2004", "1/8/2026"], ["6098", "31/7/2026"]] as const) {
      await yazBelge(ab, kanun(no), [TBK_METNI, "KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE", "7589", "55", gun].join("\n"), { vektorle: false });
    }
    await getir({ tr_uri: ADRES });
    expect(cagrilar.find((c) => c.islem === "fihrist")!.govde).toMatchObject({ gun: "2026-07-31" });
  });

  test.each([{ nereden: "canli" }, { gerekce: true }])("M-1 %j iken de Resmî Gazete'den açılır", async (ek) => {
    expect((await getir({ tr_uri: ADRES, ...ek })).durum).toBe("sonuc_var");
  });

  test.each(["{bozuk", "{}", "null", '{"tip":"rg"}'])("M-4 bozuk KV kaydı yok sayılır: %s", async (deger) => {
    await env.KUNYE_KV.put("d:v1:7589", deger);
    expect((await getir({ tr_uri: ADRES })).durum).toBe("sonuc_var");
  });

  test("M-2 «» alıntısındaki madde sayılmaz", () => {
    const s = kendiMaddeleri("MADDE 1- A.\n«MADDE 7- x\nMADDE 2- yabancı.»\nMADDE 2- gerçek.");
    expect(s.maddeler[1]!.metin).toBe("MADDE 2- gerçek.");
  });

  test.each(["7589 Örnek Kanun (1)", "7589 Örnek Kanun."])("M-5 başlık %s kabul edilir", async (baslik) => {
    fihrist = [rg(1, baslik)];
    expect((await getir({ tr_uri: ADRES })).durum).toBe("sonuc_var");
  });
});

describe("düzeltme turu 2", () => {
  const sar = (satir: string): string => ["MADDE 1- A.", "MADDE 2- B.", satir, "MADDE 3- Bu Kanun yayımı tarihinde yürürlüğe girer."].join("\n");

  test.each([
    "GEÇİCİ MADDE- (1) Kurgu geçiş.",
    "GEÇİCİ MADDE 1: (1) Kurgu geçiş.",
    "GEÇİCİ MADDE 1. (1) Kurgu geçiş.",
    "Kurgu. Geçici Madde 1- Kurgu geçiş.",
    "Geçiş hükmü GEÇİCİ MADDE 1- Kurgu geçiş.",
    "MUVAKKAT MADDE 1- Kurgu geçiş.",
  ])("R-I-1 tanınmayan geçici başlık varken «yok» denmez: %s", async (satir) => {
    rgMetni = sar(satir);
    const z = await getir({ tr_uri: "tr://kanun/7589", sorgu: "geçici madde" });
    expect(notlar(z)).not.toContain("geçici maddesi yok");
    expect([z.durum, z.uyari.includes("eslesme_belirsiz")]).toEqual(["kaynak_erisilemedi", true]);
    expect((await getir({ tr_uri: "tr://kanun/7589/gecici-m1" })).durum).toBe("kaynak_erisilemedi");
  });

  test("R-I-1 tanınan geçicinin yanında tanınmayan varsa eksik olabilir", async () => {
    rgMetni = sar("GEÇİCİ MADDE 1- (1) Bir.\nGEÇİCİ MADDE 2: (1) İki.");
    const z = await getir({ tr_uri: "tr://kanun/7589", sorgu: "geçici madde" });
    expect(metin(z)).toMatch(/^GEÇİCİ MADDE 1-/);
    expect([notlar(z).includes("eksik olabilir"), z.uyari.includes("eslesme_belirsiz")]).toEqual([true, true]);
  });

  test("R-I-1 cümle içindeki küçük harfli «geçici madde» ve alıntıdaki başlık kuşku doğurmaz", async () => {
    rgMetni = sar("2577 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 9- Alıntı.”");
    const z = await getir({ tr_uri: "tr://kanun/7589", sorgu: "geçici madde" });
    expect(notlar(z)).toContain("bu kanunun geçici maddesi yok; yürürlük maddesi: m.3");
    expect(z.uyari).not.toContain("eslesme_belirsiz");
  });

  test("R-I-2 atlayan başlık, beklenen numara ileride geçiyorsa yabancıdır", () => {
    const s = kendiMaddeleri("MADDE 1- A.\nMADDE 2- B.\nMADDE 4- yabancı.\nMADDE 3- gerçek üç.\nMADDE 4- gerçek dört.");
    expect(s.maddeler.map((m) => m.ad)).toEqual(["1", "2", "3", "4"]);
    expect([s.maddeler[2]!.metin, s.maddeler[3]!.metin, s.dengeli]).toEqual(["MADDE 3- gerçek üç.", "MADDE 4- gerçek dört.", false]);
    const t = kendiMaddeleri("MADDE 1- Şu madde: MADDE 3- diye anılan.\nMADDE 2- B.\nMADDE 3- C.");
    expect(t.maddeler.map((m) => m.ad)).toEqual(["1", "2", "3"]);
  });

  test("uzun girintili satır başı maddedir; tanınmadığı için «yok» denmez", () => {
    const s = kendiMaddeleri(`MADDE 1- A.\n${" ".repeat(60)}MADDE 2- B.\n${"\t".repeat(45)}Geçici Madde 1- G.`);
    expect([s.dengeli, s.maddeler.map((m) => m.ad)]).toEqual([true, ["1", "2", "geçici 1"]]);
  });

  test("R-I-2 uzun tek satırda ve çok adayda süre doğrusaldır", () => {
    const kotu = "MADDE 1- A. " + "MADDE 3- B. ".repeat(40_000) + " ".repeat(100_000) + "MADDE 2- C.";
    const bas = Date.now();
    kendiMaddeleri(kotu);
    expect(Date.now() - bas).toBeLessThan(1500);
  });
});

describe("tur 42", () => {
  const govde = (satir: string): string => `MADDE 1- A.\nMADDE 2- B.\n${satir}\nMADDE 3- Bu Kanun yayımı tarihinde yürürlüğe girer.`;

  test.each([
    "Geçici madde 1- Kurgu geçiş.",
    "GEÇİCİ madde 1- Kurgu geçiş.",
    "GEÇİCİMADDE 1- Kurgu geçiş.",
    "GEÇİCİ\u2003MADDE\u20091 ― Kurgu geçiş.",
    "GEÇİCİ MADDE 1 ⸺ Kurgu geçiş.",
  ])("geçici başlık okunur: %s", (satir) => {
    const s = kendiMaddeleri(govde(satir));
    expect([s.dengeli, s.geciciKusku, s.maddeler.map((m) => m.ad)]).toEqual([true, false, ["1", "2", "geçici 1", "3"]]);
  });

  test("küçük harfli «madde» yalnız satır başındaki «Geçici» ile başlıktır", () => {
    const s = kendiMaddeleri("MADDE 1- A, bkz. Geçici madde 1- diye anılan.\nmadde 2- süren cümle.\nMADDE 2- B.");
    expect([s.geciciKusku, s.maddeler.map((m) => m.ad)]).toEqual([false, ["1", "2"]]);
  });

  /** Numarayı `7589 liradır` diye anan kanunlar ile gerçekten değiştiren bir kanun; arşive yazılış sırası sonucu değiştirmez. */
  const liste = (gunler: readonly string[]): string => ["KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE", ...gunler.flatMap((g) => ["7589", "55", g])].join("\n");

  test("aday kanunlar sırasız değil, en yeniden okunur", async () => {
    await temizle();
    for (let i = 0; i < 7; i++) await yazBelge(ab, kanun(String(1001 + i), { rg_tarihi: "1970-01-01" }), "MADDE 1 – Kurgu ceza 7589 liradır.", { vektorle: false });
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU", rg_tarihi: "2011-02-04" }), [TBK_METNI, liste(["31/7/2026"])].join("\n"), { vektorle: false });
    expect((await getir({ tr_uri: "tr://kanun/7589" })).durum).toBe("sonuc_var");
  });

  test("geriye yürürlük günü yayım günü sanılmaz: öbür aday günün fihristi de okunur", async () => {
    await temizle();
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), [TBK_METNI, liste(["23/7/2026", "31/7/2026"])].join("\n"), { vektorle: false });
    const gunler: unknown[] = [];
    const ctx = baglam();
    const asil = ctx.bekci!;
    ctx.bekci = ((ad: never) => {
      const b = asil(ad);
      return {
        ...b,
        cagir: async (istek: CagriIstegi) => {
          const g = istek.govde as Record<string, unknown>;
          if (istek.islem !== "fihrist") return b.cagir(istek);
          gunler.push(g["gun"]);
          return g["gun"] === "2026-07-23" ? { tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [] } } : b.cagir(istek);
        },
      };
    }) as FederasyonBaglami["bekci"];
    const z = await getir({ tr_uri: "tr://kanun/7589" }, ctx);
    expect([z.durum, gunler]).toEqual(["sonuc_var", ["2026-07-23", "2026-07-31"]]);
    expect(notlar(z)).toContain("Resmî Gazete'den (31/7/2026)");
  });

  test("hiçbir aday günde yoksa bakılan günlerin hepsi yazılır", async () => {
    await temizle();
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), [TBK_METNI, liste(["23/7/2026", "31/7/2026"])].join("\n"), { vektorle: false });
    fihrist = TUZAK;
    const z = await getir({ tr_uri: "tr://kanun/7589" });
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
    expect(notlar(z)).toContain("23/7/2026, 31/7/2026 Resmî Gazete");
  });
});

describe("tur 42 inceleme m3", () => {
  const liste = (gunler: readonly string[]): string => ["KANUNA EK VE DEĞİŞİKLİK GETİREN MEVZUATIN YÜRÜRLÜĞE GİRİŞ TARİHİNİ GÖSTERİR LİSTE", ...gunler.flatMap((g) => ["7589", "55", g])].join("\n");
  const ADRES = "tr://kanun/7589";
  const yaz = async (gunler: readonly string[]) => {
    await temizle();
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), [TBK_METNI, liste(gunler)].join("\n"), { vektorle: false });
  };
  /** `gun`e göre fihrist yanıtı; `undefined` ise olağan sahte kaynak. */
  const gunlu = (yanit: (gun: string) => CagriSonucu | undefined): FederasyonBaglami => {
    const ctx = baglam();
    const asil = ctx.bekci!;
    ctx.bekci = ((ad: never) => {
      const b = asil(ad);
      return {
        ...b,
        cagir: async (istek: CagriIstegi) => {
          const y = istek.islem === "fihrist" ? yanit((istek.govde as { gun: string }).gun) : undefined;
          if (y === undefined) return b.cagir(istek);
          cagrilar.push(istek);
          return y;
        },
      };
    }) as FederasyonBaglami["bekci"];
    return ctx;
  };
  const gunler = (): unknown[] => cagrilar.filter((c) => c.islem === "fihrist").map((c) => (c.govde as { gun: string }).gun);

  test("en çok iki aday günün fihristi okunur", async () => {
    await yaz(["21/7/2026", "23/7/2026", "31/7/2026"]);
    fihrist = TUZAK;
    const z = await getir({ tr_uri: ADRES });
    expect(gunler()).toEqual(["2026-07-21", "2026-07-23"]);
    expect(notlar(z)).toContain("öbür aday günler: 31/7/2026");
  });

  test("en çok hükmün yürürlüğe girdiği gün önce sorulur", async () => {
    await temizle();
    const satirlar = [["54", "21/7/2026"], ["55", "23/7/2026"], ["56", "31/7/2026"], ["57", "31/7/2026"]].flatMap(([madde, gun]) => ["7589", madde!, gun!]);
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU" }), [TBK_METNI, liste([]), ...satirlar].join("\n"), { vektorle: false });
    const z = await getir({ tr_uri: ADRES });
    expect([z.durum, gunler()]).toEqual(["sonuc_var", ["2026-07-31"]]);
  });

  test("404 veren gün varken «yok» saklanmaz", async () => {
    await yaz(["23/7/2026", "31/7/2026"]);
    fihrist = TUZAK;
    const z = await getir({ tr_uri: ADRES }, gunlu((g) => (g === "2026-07-23" ? { tamam: false, sebep: "http_404" } : undefined)));
    expect([z.durum, gunler()]).toEqual(["kaynak_erisilemedi", ["2026-07-23", "2026-07-31"]]);
    expect((await env.KUNYE_KV.list({ prefix: "yokd:" })).keys).toEqual([]);
  });

  test("bulunamadı sonucu saklanır ve söylenir; yeni fihrist isteği gitmez", async () => {
    await yaz(["23/7/2026", "31/7/2026"]);
    fihrist = TUZAK;
    await getir({ tr_uri: ADRES });
    cagrilar = [];
    const z = await getir({ tr_uri: ADRES });
    expect(rgCagrilari()).toEqual([]);
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
    expect(notlar(z)).toContain("saklanan sonucu");
    const [anahtar] = (await env.KUNYE_KV.list({ prefix: "yokd:" })).keys;
    expect(anahtar!.expiration! - Date.now() / 1000).toBeLessThanOrEqual(6 * 3600 + 5);
  });

  test("saklanan olumsuz sonuç bulunanı ve yeni aday günü gölgelemez", async () => {
    await yaz(["23/7/2026"]);
    fihrist = TUZAK;
    await getir({ tr_uri: ADRES });
    await yaz(["31/7/2026"]);
    fihrist = [KALEM];
    cagrilar = [];
    expect((await getir({ tr_uri: ADRES })).durum).toBe("sonuc_var");
    expect((await getir({ tr_uri: ADRES })).durum).toBe("sonuc_var");
  });

  test("kaynak hatası saklanmaz", async () => {
    await yaz(["31/7/2026"]);
    fihrist = null;
    await getir({ tr_uri: ADRES });
    expect((await env.KUNYE_KV.list({ prefix: "yokd:" })).keys).toEqual([]);
  });

  test("404 veren günde sıradakine geçilir", async () => {
    await yaz(["23/7/2026", "31/7/2026"]);
    const z = await getir({ tr_uri: ADRES }, gunlu((g) => (g === "2026-07-23" ? { tamam: false, sebep: "http_404" } : undefined)));
    expect([z.durum, gunler()]).toEqual(["sonuc_var", ["2026-07-23", "2026-07-31"]]);
  });

  test.each(["http_429", "zaman_asimi", "engellendi"])("%s gelince öbür gün sorulmaz", async (sebep) => {
    await yaz(["23/7/2026", "31/7/2026"]);
    await getir({ tr_uri: ADRES }, gunlu(() => ({ tamam: false, sebep }) as CagriSonucu));
    expect(gunler()).toEqual(["2026-07-23"]);
    expect((await env.KUNYE_KV.list({ prefix: "yokd:" })).keys).toEqual([]);
  });

  test("tarihsiz arşiv kaydı geriye düşmez; kanun olmayan numaralar aday sırasını doldurmaz", async () => {
    await temizle();
    for (let i = 0; i < 7; i++) await yazBelge(ab, kanun(String(1001 + i), { rg_tarihi: "2020-01-01" }), "MADDE 1 – Kurgu ceza 7589 liradır.", { vektorle: false });
    for (let i = 0; i < 21; i++) await yazBelge(ab, kanun(String(40_000 + i), { rg_tarihi: "2026-01-01" }), "MADDE 1 – Kurgu ücret 7589 liradır.", { vektorle: false });
    await yazBelge(ab, kanun("6098", { ad: "TÜRK BORÇLAR KANUNU", rg_tarihi: null }), [TBK_METNI, liste(["31/7/2026"])].join("\n"), { vektorle: false });
    expect((await getir({ tr_uri: ADRES })).durum).toBe("sonuc_var");
  });
});

describe("askıda kalan okuma yanıtı askıda bırakmaz", () => {
  const asili = <T,>(): Promise<T> => new Promise<T>(() => undefined);
  const gercekSaat = {
    simdi: () => Date.parse("2026-12-29T09:00:00Z"),
    bekle: (ms: number, iptal?: AbortSignal) =>
      new Promise<void>((coz) => {
        const z = setTimeout(coz, ms);
        iptal?.addEventListener("abort", () => (clearTimeout(z), coz()));
      }),
  };
  const sureyle = async (girdi: Record<string, unknown>, ek: Partial<FederasyonBaglami>): Promise<[Zarf, number]> => {
    const basla = Date.now();
    const z = await mevzuatGetirZarfi({ ...baglam(), saat: gercekSaat, ...ek }, girdi);
    return [z, Date.now() - basla];
  };

  test("KV yanıt vermezse saklanan eşleme yok sayılır, kanun yine açılır", { timeout: 30_000 }, async () => {
    const askida = (anahtar: unknown): boolean => typeof anahtar === "string" && /^(d|yokd):v1:/.test(anahtar);
    const kv = {
      get: (a: string, ...r: unknown[]) => (askida(a) ? asili() : (env.KUNYE_KV.get as (...x: unknown[]) => unknown)(a, ...r)),
      getWithMetadata: (a: string, ...r: unknown[]) => (env.KUNYE_KV.getWithMetadata as (...x: unknown[]) => unknown).call(env.KUNYE_KV, a, ...r),
      put: (a: string, ...r: unknown[]) => (askida(a) ? asili() : (env.KUNYE_KV.put as (...x: unknown[]) => unknown).call(env.KUNYE_KV, a, ...r)),
      list: (...r: unknown[]) => (env.KUNYE_KV.list as (...x: unknown[]) => unknown).call(env.KUNYE_KV, ...r),
    } as unknown as KVNamespace;
    const [z, ms] = await sureyle({ tr_uri: "tr://kanun/7589" }, { env: { ...env, KUNYE_KV: kv } });
    expect(z.durum).toBe("sonuc_var");
    expect(ms).toBeLessThan(10_000);
  });

  test("yayım günü sorgusu yanıt vermezse araç bütçesinde «açılamadı» döner", { timeout: 30_000 }, async () => {
    const db = ab.env.ARSIV_SICAK;
    const asiliDeyim = { bind: () => asiliDeyim, all: asili, first: asili, run: asili };
    const sicak = { prepare: (sql: string) => (sql.includes("parca_fts MATCH ?1 AND b.tur = 'mevzuat'") ? asiliDeyim : db.prepare(sql)), batch: db.batch.bind(db) } as unknown as D1Database;
    const [z, ms] = await sureyle({ tr_uri: "tr://kanun/7589" }, { arsiv: { ...ab, env: { ...ab.env, ARSIV_SICAK: sicak } }, sonAn: gercekSaat.simdi() + 500 });
    expect(ms).toBeLessThan(2_500);
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlar(z)).toContain("açılamadı");
    expect(notlar(z)).toContain("resmi_gazete_ara");
    expect(z.kaynaklar_durumu).toContainEqual(expect.objectContaining({ kaynak: "arsiv", durum: "erisilemedi", sebep: "zaman_asimi" }));
  });
});
