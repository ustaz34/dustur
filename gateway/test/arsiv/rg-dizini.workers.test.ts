// Resmî Gazete yönetmelik/tebliğ dizini (`src/arsiv/rg-dizini.ts`): yazım, «değişiklik yok» sorgusu, `mevzuat_getir` notu, gece takibinin doldurması ve geriye doldurma. Workers çalışma zamanında, tamamen yerel.
// En ağır hata, metin değişmişken «değişiklik yok» demektir: sınamaların çoğu onu üretebilecek bir durumdur. Başlıklar ve metinler sentetiktir.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { mevzuatGetirZarfi } from "../../src/araclar/mevzuat";
import { resmiGazeteAraZarfi } from "../../src/araclar/resmi-gazete";
import { rgGeceligi, RG_GERI_DOLDURMA_ILK_GUN, RG_GERI_DOLDURMA_PARTI, rgAdiAniyorMu, rgBaslikSaklanirMi, rgDoldurmaSaatiMi, rgDurumu, rgDuz, rgSinifla, rgGeriDoldur, rgGeriDoldurmaUyanisi, rgSayfasiYaz } from "../../src/arsiv/rg-dizini";
import { DOLDURMA_CRONU, GECE_CRONU, zamanlanmisKur } from "../../src/zamanlanmis";
import { gunlukTakip, TAKIP_SON_GUN_ADI, type TakipDikisi } from "../../src/arsiv/takip";
import type { BekciDurumu, CagriIstegi } from "../../src/bekci";
import type { FederasyonBaglami } from "../../src/federasyon";
import { sha256Hex } from "../../src/ozet";
import { Belge, MevzuatKunye, RGKalemi, type CagriSonucu, type KaynakSonucu } from "../../src/tipler";
import { rgUri } from "../../src/tr-uri";
import { Zarf } from "../../src/zarf";
import aktifJson from "../manifestler/aktif.json";
import { DB, sahteBaglam, temizle } from "./sicak-ortak";

/** 2026-12-28 12:00 İstanbul: bugün 28, dün 27. */
const SIMDI = new Date("2026-12-28T09:00:00.000Z");
const BUGUN = "2026-12-28";
const AD = "ÖRNEK SATIŞLAR YÖNETMELİĞİ";

const AKTIF = aktifJson as unknown as NonNullable<TakipDikisi["manifestler"]>;

function kalem(gun: string, sira: number, baslik: string, mukerrer: number | null = null): RGKalemi {
  const g8 = gun.replaceAll("-", "");
  const ek = mukerrer === null ? "" : `M${mukerrer}`;
  const url = `https://www.resmigazete.gov.tr/eskiler/${gun.slice(0, 4)}/${gun.slice(5, 7)}/${g8}${ek}-${sira}.htm`;
  return RGKalemi.parse({ tip: "rg", kaynak: "resmi_gazete", kimlik: `rg:${g8}${ek}-${sira}`, tarih: gun, mukerrer, sira, baslik, url, bicim: "htm", resmi_link: url, tr_uri: rgUri(gun, mukerrer, sira) });
}

const tamam = (ogeler: RGKalemi[] = [], uyarilar: string[] = [], okunamayan?: number): KaynakSonucu => ({
  kaynak: "resmi_gazete",
  tamam: true,
  ogeler,
  toplam: ogeler.length,
  uyarilar,
  ...(okunamayan === undefined ? {} : { okunamayan_satir: okunamayan }),
});
const hata = (sebep: string, ayrinti?: string): KaynakSonucu => ({ kaynak: "resmi_gazete", tamam: false, sebep: sebep as never, ...(ayrinti === undefined ? {} : { ayrinti }) });

/** Günün kendisinden sonra okunmuş sayılan yazım anı. */
const okumaAni = (gun: string): Date => new Date(Date.parse(`${gun}T00:30:00.000Z`) + 86_400_000);
const yaz = (gun: string, ogeler: RGKalemi[] = [], o: { mukerrer?: number; uyarilar?: string[]; okunamayan?: number; simdi?: Date } = {}) =>
  rgSayfasiYaz(DB, gun, o.mukerrer ?? null, tamam(ogeler, o.uyarilar, o.okunamayan), o.simdi ?? okumaAni(gun));

const gunler = (bas: string, bit: string): string[] => {
  const l: string[] = [];
  for (let t = Date.parse(`${bas}T00:00:00Z`); t <= Date.parse(`${bit}T00:00:00Z`); t += 86_400_000) l.push(new Date(t).toISOString().slice(0, 10));
  return l;
};
/** X (20 Aralık) ve sonrasındaki bütün günler okunmuş, kalemsiz. */
const donemiDoldur = async (atla: readonly string[] = []) => {
  for (const gun of gunler("2026-12-20", "2026-12-27")) if (!atla.includes(gun)) await yaz(gun);
};
const durum = (ad = AD, x = "2026-12-20", tur: "yonetmelik" | "teblig" = "yonetmelik") => rgDurumu(DB, { ad, tur, x, bugun: BUGUN });

const DEGISIKLIK = "Örnek Satışlar Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik";

beforeEach(async () => {
  await temizle();
  await DB.batch([DB.prepare("DELETE FROM rg_sayfa"), DB.prepare("DELETE FROM rg_baslik")]);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const sayfalar = async () => (await DB.prepare("SELECT gun, mukerrer, durum, kalem FROM rg_sayfa ORDER BY gun, mukerrer").all()).results;
const basliklar = async () => (await DB.prepare("SELECT gun, mukerrer, sira, baslik, duz FROM rg_baslik ORDER BY gun, mukerrer, sira").all()).results;

describe("saklanan başlıklar", () => {
  test("yalnız yönetmelik, tebliğ ve onları değiştiren/kaldıran başlıklar; kişi adı taşıyan kalem yazılmaz", () => {
    expect(rgBaslikSaklanirMi(DEGISIKLIK)).toBe(true);
    expect(rgBaslikSaklanirMi("Gelir Vergisi Genel Tebliği (Seri No: 331)")).toBe(true);
    expect(rgBaslikSaklanirMi("Örnek Satışlar Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Karar (Karar Sayısı: 12000)")).toBe(true);
    expect(rgBaslikSaklanirMi("Deneme ÖRNEK’in Büyükelçiliğe Atanması Hakkında Karar")).toBe(false);
    expect(rgBaslikSaklanirMi("Atama Kararları")).toBe(false);
    expect(rgBaslikSaklanirMi("Yargı İlanları")).toBe(false);
    expect(rgBaslikSaklanirMi("7599 Sayılı Kanun")).toBe(false);
    expect(rgBaslikSaklanirMi("Merkez Bankası Döviz Kurları")).toBe(false);
  });
});

describe("ad eşlemesi: kuşkuda anıyor sayılır", () => {
  test.each([
    [AD, DEGISIKLIK],
    [AD, "Örnek Satışlar Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik"],
    ["İş Sağlığı Hizmetleri Yönetmeliği", "İŞ SAĞLIĞI HİZMETLERİ YÖNETMELİĞİNDE DEĞİŞİKLİK YAPILMASINA DAİR YÖNETMELİK"],
    ["Elektrik Piyasası Lisans Yönetmeliği", "Elektrik Piyasasi Lisans Yönetmeliginde Degisiklik Yapilmasina Dair Yönetmelik"],
    ["Kamu İhale Genel Tebliği", "Kamu İhale Genel Tebliğinde Değişiklik Yapılmasına Dair Tebliğ"],
    // yanlış yazılmış ve kısaltılmış ad
    ["Elektrik Piyasası Bağlantı ve Sistem Kullanım Yönetmeliği", "Elektrik Piyasası Baglantı ve Sistem Kulanım Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["Karayolu Taşıma Mesleki Yeterlilik Eğitimi ve Sınavı Yönetmeliği", "Karayolu Taşıma Mesleki Yeterlilik Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 509)", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 509)'nde Değişiklik Yapılmasına Dair Tebliğ (Sıra No: 535)"],
    // yalnız kendi numarasını yazan değişiklik tebliği: hangisini değiştirdiği belli değil
    ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 509)", "Vergi Usul Kanunu Genel Tebliğinde Değişiklik Yapılmasına Dair Tebliğ (Sıra No: 535)"],
  ])("«%s» anılır: %s", (ad, baslik) => expect(rgAdiAniyorMu(ad, baslik)).toBe(true));

  test.each([
    [AD, "Gümrük Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["Gümrük Yönetmeliği", "Gümrük Genel Tebliği (Yolcu) (Seri No: 1)"],
    ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 509)", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 510)"],
    ["Vergi Usul Kanunu Genel Tebliği (Sıra No: 509)", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 510)'nde Değişiklik Yapılmasına Dair Tebliğ (Sıra No: 536)"],
  ])("«%s» anılmaz: %s", (ad, baslik) => expect(rgAdiAniyorMu(ad, baslik)).toBe(false));
});

describe("sayfa yazımı", () => {
  test("tam sayfa: sayfa satırı ve yalnız mevzuat başlıkları; duz katlanmıştır", async () => {
    await yaz("2026-12-21", [kalem("2026-12-21", 1, DEGISIKLIK), kalem("2026-12-21", 2, "Atama Kararları")]);
    expect(await sayfalar()).toEqual([{ gun: "2026-12-21", mukerrer: 0, durum: "tam", kalem: 2 }]);
    expect(await basliklar()).toEqual([expect.objectContaining({ sira: 1, duz: "ornek satislar yonetmeliginde degisiklik yapilmasina dair yonetmelik" })]);
  });

  test.each<[string, Parameters<typeof yaz>[2]]>([
    ["tanınmayan bağlantı", { okunamayan: 1 }],
    ["sonuç tavanı", { uyarilar: ["sonuc_tavani_kesildi"] }],
    ["ayrıştırma kayması", { uyarilar: ["ayristirma_kaymasi_olasi"] }],
  ])("%s: eksik", async (_ad, o) => {
    await yaz("2026-12-21", [], o);
    expect(await sayfalar()).toEqual([{ gun: "2026-12-21", mukerrer: 0, durum: "eksik", kalem: 0 }]);
  });

  test("adı okunamamış kalem («… sayfa 3»): eksik", async () => {
    await yaz("2026-12-21", [kalem("2026-12-21", 3, "Resmî Gazete 2026-12-21 sayfa 3")]);
    expect(await sayfalar()).toEqual([expect.objectContaining({ durum: "eksik" })]);
  });

  test("bilinen mükerrer okunmadan gün tam sayılmaz; okununca yer tutucu dolar; ana sayfanın yeniden yazımı onu silmez", async () => {
    await yaz("2026-12-21", [], { uyarilar: ["mukerrer_sayi_var:1"] });
    expect(await sayfalar()).toEqual([
      { gun: "2026-12-21", mukerrer: 0, durum: "tam", kalem: 0 },
      { gun: "2026-12-21", mukerrer: 1, durum: "eksik", kalem: null },
    ]);
    await yaz("2026-12-21", [kalem("2026-12-21", 1, DEGISIKLIK, 1)], { mukerrer: 1 });
    await yaz("2026-12-21", [], { uyarilar: ["mukerrer_sayi_var:1"] });
    expect(await sayfalar()).toEqual([
      { gun: "2026-12-21", mukerrer: 0, durum: "tam", kalem: 0 },
      { gun: "2026-12-21", mukerrer: 1, durum: "tam", kalem: 1 },
    ]);
  });

  test("yalnız mükerrer sayısı olan gün: ana satır tam, mükerrerler yer tutucu", async () => {
    await rgSayfasiYaz(DB, "2026-12-21", null, hata("ayristirma", "yalniz_mukerrer_fihristi:1,2"), okumaAni("2026-12-21"));
    expect(await sayfalar()).toEqual([
      { gun: "2026-12-21", mukerrer: 0, durum: "tam", kalem: 0 },
      { gun: "2026-12-21", mukerrer: 1, durum: "eksik", kalem: null },
      { gun: "2026-12-21", mukerrer: 2, durum: "eksik", kalem: null },
    ]);
  });

  test("404: en az üç gün sonra yok; erken 404, mükerrerin 404'ü ve başka hata yazılmaz; tam sayfayı ezmez", async () => {
    await rgSayfasiYaz(DB, "2026-12-27", null, hata("http_404"), SIMDI);
    await rgSayfasiYaz(DB, "2026-12-21", 1, hata("http_404"), SIMDI);
    await rgSayfasiYaz(DB, "2026-12-21", null, hata("zaman_asimi"), SIMDI);
    expect(await sayfalar()).toEqual([]);
    await rgSayfasiYaz(DB, "2026-12-22", null, hata("http_404"), SIMDI);
    await yaz("2026-12-21", [], { simdi: SIMDI });
    await rgSayfasiYaz(DB, "2026-12-21", null, hata("http_404"), SIMDI);
    expect(await sayfalar()).toEqual([
      { gun: "2026-12-21", mukerrer: 0, durum: "tam", kalem: 0 },
      { gun: "2026-12-22", mukerrer: 0, durum: "yok", kalem: 0 },
    ]);
  });

  test("D1 yazma kotası dolduysa yazılmaz", async () => {
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', '2026-12-18T00:00:00.000Z', 99000000000)").run();
    expect(await yaz("2026-12-21")).toBe(false);
    expect(await sayfalar()).toEqual([]);
  });
});

describe("«değişiklik yok» sorgusu", () => {
  test("X'ten düne her gün bakılmış, anan kalem yok: temiz", async () => {
    await donemiDoldur();
    const s = await durum();
    expect(s?.temiz).toBe(true);
    expect(s?.metin).toContain("20/12/2026");
    expect(s?.metin).toContain("27/12/2026");
    expect(s?.metin).toContain("adı bu mevzuatı anan değişiklik yok");
    expect(s?.metin).toContain("başka adlı"); // başlıktan görülmeyen değişiklik söylenir
  });

  test.each([
    ["X'in ertesi günü", "2026-12-21"],
    ["aradaki bir gün", "2026-12-24"],
    ["dün", "2026-12-27"],
    ["X gününün kendisi", "2026-12-20"],
  ])("bakılmamış gün (%s): temiz değil, aralık yazılır", async (_ad, eksik) => {
    await donemiDoldur([eksik]);
    const s = await durum();
    expect(s?.temiz).toBe(false);
    expect(s?.metin).toMatch(/bakılmamış/);
  });

  test("kesintisiz bakılan bölümün başı ve eksik aralık tek cümlede", async () => {
    await donemiDoldur(["2026-12-22"]);
    expect((await durum())?.metin).toContain("23/12/2026");
    expect((await durum())?.metin).toContain("22/12/2026");
  });

  test("hiçbir gün bakılmamış: bugünkü not (null)", async () => {
    expect(await durum()).toBeNull();
  });

  test("X bugün ya da ileri: bir şey söylenmez", async () => {
    await donemiDoldur();
    expect(await durum(AD, BUGUN)).toBeNull();
  });

  test.each([
    ["eksik sayfa", () => yaz("2026-12-24", [], { okunamayan: 1 })],
    ["okunmamış mükerrer", () => yaz("2026-12-24", [], { uyarilar: ["mukerrer_sayi_var:1"] })],
    ["gün bitmeden okunan sayfa", () => yaz("2026-12-24", [], { simdi: new Date("2026-12-24T20:00:00.000Z") })],
  ])("%s günü bakılmış saymaz", async (_ad, boz) => {
    await donemiDoldur(["2026-12-24"]);
    await boz();
    expect((await durum())?.temiz).toBe(false);
  });

  test("gazete olmayan gün (404) bakılmış sayılır", async () => {
    await donemiDoldur(["2026-12-21"]);
    await rgSayfasiYaz(DB, "2026-12-21", null, hata("http_404"), SIMDI);
    expect((await durum())?.temiz).toBe(true);
  });

  test("anan kalem: adresi ve başlığıyla yazılır, temiz değil; en çok beş", async () => {
    await donemiDoldur(["2026-12-23"]);
    await yaz("2026-12-23", [1, 2, 3, 4, 5, 6, 7].map((n) => kalem("2026-12-23", n, DEGISIKLIK)));
    const s = await durum();
    expect(s?.temiz).toBe(false);
    expect(s?.metin).toContain("tr://rg/2026-12-23/1");
    expect(s?.metin).toContain("tr://rg/2026-12-23/5");
    expect(s?.metin).not.toContain("tr://rg/2026-12-23/6");
    expect(s?.metin).toContain("2 kalem daha");
    expect(s?.metin).toContain("metne işlenmemiş olabilir; kalemi okuyun");
  });

  test("mükerrerdeki anan kalem M'li adresle", async () => {
    await donemiDoldur(["2026-12-23"]);
    await yaz("2026-12-23", [], { uyarilar: ["mukerrer_sayi_var:2"] });
    await yaz("2026-12-23", [kalem("2026-12-23", 4, DEGISIKLIK, 2)], { mukerrer: 2 });
    expect((await durum())?.metin).toContain("tr://rg/2026-12-23/M2/4");
  });

  test("eksik dönemde bulunan anan kalem yine yazılır", async () => {
    await yaz("2026-12-23", [kalem("2026-12-23", 1, DEGISIKLIK)]);
    const s = await durum();
    expect(s?.temiz).toBe(false);
    expect(s?.metin).toContain("tr://rg/2026-12-23/1");
    expect(s?.metin).toMatch(/bakılmamış/);
  });

  test("X gününde tek anan kalem işlenen sayılır; ikinci kalem (mükerrer dahil) ikisini de yazdırır", async () => {
    await donemiDoldur(["2026-12-20"]);
    await yaz("2026-12-20", [kalem("2026-12-20", 1, DEGISIKLIK)]);
    expect((await durum())?.temiz).toBe(true);
    await yaz("2026-12-20", [kalem("2026-12-20", 1, DEGISIKLIK), kalem("2026-12-20", 2, DEGISIKLIK)]);
    const s = await durum();
    expect(s?.temiz).toBe(false);
    expect(s?.metin).toContain("tr://rg/2026-12-20/2");
  });

  test("X günündeki tek kalem yürürlükten kaldırmaysa işlenen sayılmaz", async () => {
    await donemiDoldur(["2026-12-20"]);
    await yaz("2026-12-20", [kalem("2026-12-20", 1, "Örnek Satışlar Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik")]);
    expect((await durum())?.temiz).toBe(false);
  });

  test.each([
    "Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Gümrük Yönetmeliği ile Diğer Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Çeşitli Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Sağlık Bakanlığına Bağlı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Gümrük Yönetmeliğinin Adının Değiştirilmesine ve Bu Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik",
  ])("adı mevzuat söylemeyen toplu değişiklik uyarıyı tutar: %s", async (baslik) => {
    await donemiDoldur(["2026-12-23"]);
    await yaz("2026-12-23", [kalem("2026-12-23", 1, baslik)]);
    const s = await durum();
    expect(s?.temiz).toBe(false);
    expect(s?.metin).toContain("tr://rg/2026-12-23/1");
    expect(s?.metin).toContain(baslik);
  });

  test("tebliğ sorusunda yalnız yönetmelikleri sayan toplu başlık uyarmaz", async () => {
    await donemiDoldur(["2026-12-23"]);
    await yaz("2026-12-23", [kalem("2026-12-23", 1, "Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik")]);
    expect((await durum("Örnek İthalat Tebliği", "2026-12-20", "teblig"))?.temiz).toBe(true);
  });

  test("toplu olmayan, başka adlı yönetmeliğin değiştirmesi başlıktan görülmez: not bunu söyler", async () => {
    await donemiDoldur(["2026-12-23"]);
    await yaz("2026-12-23", [kalem("2026-12-23", 1, "Gümrük Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")]);
    const s = await durum();
    expect(s?.temiz).toBe(true);
    expect(s?.metin).toContain("başka adlı");
  });
});

// --- mevzuat_getir ---------------------------------------------------------------------------------------------------------

/** 20/12/2026 gününün gazete sayısı `33464` civarıdır (`metin-tarihi.ts`: sayı günü tutmayan not sayılmaz). */
const METIN = [AD, "BİRİNCİ BÖLÜM", "MADDE 1 – (1) Sentetik birinci madde. (Değişik:RG-20/12/2026-33464)", "MADDE 2 – (1) Sentetik ikinci madde."].join("\n");

const kunye = MevzuatKunye.parse({
  tip: "mevzuat",
  kaynak: "bedesten",
  kimlik: "bedesten_mevzuat:920237",
  mevzuat_no: "20237",
  ad: AD,
  tur: "KKY",
  tertip: "5",
  rg_tarihi: "2022-08-23",
  rg_sayisi: "31932",
  gerekce_id: null,
  resmi_link: "https://mevzuat.adalet.gov.tr/mevzuat/1",
  tr_uri: null,
});

async function getir(o: { db?: D1Database; metin?: string; rgTarihi?: string } = {}): Promise<Zarf> {
  const metin = o.metin ?? METIN;
  const ham = new TextEncoder().encode(metin);
  const belge: Belge = { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] };
  const yanit: Record<string, CagriSonucu> = {
    "bedesten/mevzuat_ara": { tamam: true, veri: { ogeler: [{ ...kunye, ...(o.rgTarihi === undefined ? {} : { rg_tarihi: o.rgTarihi }) }], toplam: 1, uyarilar: [] } },
    "bedesten/mevzuat_metni": { tamam: true, veri: belge },
    "mevzuat_gov/metin": { tamam: true, veri: belge },
  };
  const ab = sahteBaglam();
  const ctx: FederasyonBaglami = {
    env,
    manifestler: aktifJson,
    bekci: () => ({ cagir: async (i: CagriIstegi) => yanit[`${i.kaynak}/${i.islem}`] ?? { tamam: false, sebep: "http_404" }, durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }) }),
    saat: { simdi: () => SIMDI.getTime(), bekle: () => new Promise<void>(() => undefined) },
    arkaPlan: () => undefined,
    arsiv: o.db === undefined ? ab : { ...ab, env: { ...ab.env, ARSIV_SICAK: o.db } },
  };
  return Zarf.parse(await mevzuatGetirZarfi(ctx, { tr_uri: "tr://yonetmelik/20237", depth: "full" }));
}
const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

describe("mevzuat_getir", () => {
  beforeEach(async () => {
    for (const { name } of (await env.KUNYE_KV.list({ prefix: "y" })).keys) await env.KUNYE_KV.delete(name);
  });

  test("dönem temizse metin_eski_olabilir kalkar, «arayın» yönlendirmesi yerine bakıldığı yazılır", async () => {
    await donemiDoldur();
    const z = await getir();
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).not.toContain("metin_eski_olabilir");
    expect(notlar(z)).toContain("işlenmiş son değişiklik 20/12/2026");
    expect(notlar(z)).toContain("adı bu mevzuatı anan değişiklik yok");
    expect(notlar(z)).not.toContain("Resmî Gazete'de arayın");
  });

  test("anan kalem varsa uyarı kalır, kalem yazılır", async () => {
    await donemiDoldur(["2026-12-23"]);
    await yaz("2026-12-23", [kalem("2026-12-23", 1, DEGISIKLIK)]);
    const z = await getir();
    expect(z.uyari).toContain("metin_eski_olabilir");
    expect(notlar(z)).toContain("tr://rg/2026-12-23/1");
  });

  test("dönemin bir bölümü bakılmışsa uyarı ve yönlendirme kalır", async () => {
    await donemiDoldur(["2026-12-21"]);
    const z = await getir();
    expect(z.uyari).toContain("metin_eski_olabilir");
    expect(notlar(z)).toContain("Resmî Gazete'de arayın");
    expect(notlar(z)).toContain("bakılmamış");
  });

  test("dizin boşsa bugünkü not aynen", async () => {
    const z = await getir();
    expect(z.uyari).toContain("metin_eski_olabilir");
    expect(notlar(z)).toContain("Güncel hâli için 20/12/2026 gününden sonrasını Resmî Gazete'de arayın");
  });

  test("dizin okunamazsa (D1 hatası) yanıt bozulmaz, bugünkü not", async () => {
    await donemiDoldur();
    const bozuk = { prepare: () => ({ bind: () => ({ all: () => Promise.reject(new Error("sentetik")) }) }) } as unknown as D1Database;
    const z = await getir({ db: bozuk });
    expect(z.durum).toBe("sonuc_var");
    expect(z.uyari).toContain("metin_eski_olabilir");
    expect(notlar(z)).toContain("Resmî Gazete'de arayın");
  });

  test("değişiklik notu olmayan metinde ilk yayım gününden aranır", async () => {
    await donemiDoldur();
    const z = await getir({ metin: METIN.replace(" (Değişik:RG-20/12/2026-33464)", "") });
    // yayım 23/8/2022: arada bakılmayan yıllar var
    expect(z.uyari).toContain("metin_eski_olabilir");
    expect(notlar(z)).toContain("23/8/2022");
  });
});

// --- gece takibi ve geriye doldurma ----------------------------------------------------------------------------------------

class Bekci {
  readonly cagrilar: { kaynak: string; islem: string; govde: any }[] = [];
  constructor(private readonly yanit: (kaynak: string, islem: string, govde: any) => CagriSonucu) {}
  ucu = () => ({
    cagir: async (i: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kaynak: i.kaynak, islem: i.islem, govde: structuredClone(i.govde) });
      return this.yanit(i.kaynak, i.islem, i.govde);
    },
    durum: async (): Promise<BekciDurumu> => ({ devre: "kapali" }) as BekciDurumu,
  });
}
const fihrist = (ogeler: RGKalemi[], uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar } });

test("gece takibinin okuduğu fihrist dizine yazılır (mükerreriyle)", async () => {
  await DB.prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, '2026-12-27T00:00:00Z')").bind(TAKIP_SON_GUN_ADI, JSON.stringify({ gun: "2026-12-26" })).run();
  const bekci = new Bekci((kaynak, islem, govde) => {
    if (kaynak !== "resmi_gazete" || islem !== "fihrist") return { tamam: false, sebep: "ayristirma" };
    return govde.mukerrer === undefined ? fihrist([kalem("2026-12-27", 1, DEGISIKLIK)], ["mukerrer_sayi_var:1"]) : fihrist([kalem("2026-12-27", 1, DEGISIKLIK, 1)]);
  });
  await gunlukTakip(env, sahteBaglam(), new Date("2026-12-28T00:30:00.000Z"), { manifestler: AKTIF, bekci: bekci.ucu });
  expect(await sayfalar()).toEqual([
    { gun: "2026-12-27", mukerrer: 0, durum: "tam", kalem: 1 },
    { gun: "2026-12-27", mukerrer: 1, durum: "tam", kalem: 1 },
  ]);
  expect((await basliklar()).length).toBe(2);
});

describe("geriye doldurma", () => {
  const ortak = (bekci: Bekci, o: Partial<Parameters<typeof rgGeriDoldur>[1]> = {}) => ({ manifestler: AKTIF, bekci: bekci.ucu, simdi: () => SIMDI.getTime(), ...o });

  test.each([[undefined, 0], ["", 0], ["0", 0], ["250", 250], ["40", 40], ["9999", 250], ["-5", 0], ["2.5", 0], ["1e3", 0], ["hepsi", 0]])("RG_GERI_DOLDURMA_GECELIK %j → %d", (deger, sayfa) => {
    expect(rgGeceligi(deger)).toBe(sayfa);
  });

  test("değişken yoksa iş kapalıdır, hiç istek gitmez", async () => {
    expect(RG_GERI_DOLDURMA_ILK_GUN).toBe("2019-01-01");
    const bekci = new Bekci(() => fihrist([]));
    await rgGeriDoldur(env, ortak(bekci));
    expect(bekci.cagrilar).toEqual([]);
  });

  test("dizinde olmayan en yeni günden geriye, gecede N sayfa; bakılmış gün atlanır", async () => {
    await yaz("2026-12-26");
    const bekci = new Bekci(() => fihrist([]));
    await rgGeriDoldur(env, ortak(bekci, { gecelik: 3 }));
    expect(bekci.cagrilar.map((c) => c.govde)).toEqual([{ gun: "2026-12-27" }, { gun: "2026-12-25" }, { gun: "2026-12-24" }]);
    expect((await sayfalar()).length).toBe(4);
  });

  test("mükerrer aynı gecede okunur ve sayıya dahildir", async () => {
    const bekci = new Bekci((_k, _i, govde) => (govde.mukerrer === undefined ? fihrist([], ["mukerrer_sayi_var:1"]) : fihrist([])));
    await rgGeriDoldur(env, ortak(bekci, { gecelik: 2 }));
    expect(bekci.cagrilar.map((c) => c.govde)).toEqual([{ gun: "2026-12-27" }, { gun: "2026-12-27", mukerrer: 1 }]);
  });

  test("engel işaretinde hemen, art arda iki kaynak hatasında durur", async () => {
    const engel = new Bekci(() => ({ tamam: false, sebep: "http_403" }));
    await rgGeriDoldur(env, ortak(engel, { gecelik: 9 }));
    expect(engel.cagrilar.length).toBe(1);
    const dusuk = new Bekci(() => ({ tamam: false, sebep: "zaman_asimi" }));
    await rgGeriDoldur(env, ortak(dusuk, { gecelik: 9 }));
    expect(dusuk.cagrilar.length).toBe(2);
    expect(await sayfalar()).toEqual([]);
  });

  test("süre bitince ve D1 kotasında durur", async () => {
    const bekci = new Bekci(() => fihrist([]));
    await rgGeriDoldur(env, ortak(bekci, { gecelik: 9, bitis: SIMDI.getTime() }));
    expect(bekci.cagrilar).toEqual([]);
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', '2026-12-18T00:00:00.000Z', 99000000000)").run();
    await rgGeriDoldur(env, ortak(bekci, { gecelik: 9 }));
    expect(bekci.cagrilar.length).toBe(1);
  });

  test("ilk günden geriye gitmez", async () => {
    const bekci = new Bekci(() => fihrist([]));
    await rgGeriDoldur(env, ortak(bekci, { gecelik: 9, simdi: () => Date.parse("2019-01-03T09:00:00Z") }));
    expect(bekci.cagrilar.map((c) => c.govde.gun)).toEqual(["2019-01-02", "2019-01-01"]);
  });
});

test("ana sayfanın doğrudan bağlandığı mükerrer kalemi kaybolmaz, kendi sayısıyla yazılır", async () => {
  await donemiDoldur(["2026-12-23"]);
  await yaz("2026-12-23", [kalem("2026-12-23", 4, DEGISIKLIK, 1)]);
  expect((await durum())?.metin).toContain("tr://rg/2026-12-23/M1/4");
});

describe("geriye doldurma geceye yayılır (on dakikalık cron)", () => {
  /** 2026-12-28 19:03 UTC. */
  const AKSAM = Date.parse("2026-12-28T19:03:00Z");
  const uyan = (bekci: Bekci, an: number, gecelik = 250) => rgGeriDoldurmaUyanisi(env, { manifestler: AKTIF, bekci: bekci.ucu, simdi: () => an, gecelik });
  const bos = () => new Bekci(() => fihrist([]));
  const kayit = async () => {
    const s = await DB.prepare("SELECT deger_json FROM is_durumu WHERE ad = 'rg:geri_doldurma'").first<{ deger_json: string }>();
    return s === null ? null : (JSON.parse(s.deger_json) as { gece: string; istek: number; durdu: string | null });
  };

  test.each([
    ["19:03", true],
    ["23:53", true],
    ["02:03", true],
    ["03:53", true],
    ["04:03", false], // bildirim Worker'ı 04:10 ve 20:10'da gazeteyi aynı kovadan okur
    ["04:13", false],
    ["04:33", true],
    ["20:13", false],
    ["20:33", true],
    ["00:33", false], // gece takibi ve nöbet
    ["01:53", false],
    ["05:03", false],
    ["06:13", false], // kanarya
    ["18:53", false],
    ["12:03", false],
  ])("UTC %s: çalışır mı %s", (saat, beklenen) => expect(rgDoldurmaSaatiMi(Date.parse(`2026-12-28T${saat}:00Z`))).toBe(beklenen));

  test("saat dışında ne istek ne D1 yazımı", async () => {
    const bekci = bos();
    await uyan(bekci, Date.parse("2026-12-28T12:03:00Z"));
    expect(bekci.cagrilar).toEqual([]);
    expect(await kayit()).toBeNull();
  });

  test("uyanış başına en çok parti kadar sayfa; sayaç D1'de birikir, gecelik toplamda durur", async () => {
    expect(RG_GERI_DOLDURMA_PARTI).toBe(10);
    const bekci = bos();
    await uyan(bekci, AKSAM, 25);
    expect(bekci.cagrilar.length).toBe(10);
    expect(await kayit()).toMatchObject({ gece: "2026-12-28", istek: 10, durdu: null });
    await uyan(bekci, AKSAM + 600_000, 25);
    await uyan(bekci, AKSAM + 1_200_000, 25);
    await uyan(bekci, AKSAM + 1_800_000, 25);
    expect(bekci.cagrilar.length).toBe(25);
    expect(new Set(bekci.cagrilar.map((c) => c.govde.gun)).size).toBe(25);
    // Gece yarısından sonrası aynı gecedir.
    await uyan(bekci, Date.parse("2026-12-29T02:03:00Z"), 25);
    expect(bekci.cagrilar.length).toBe(25);
    // Ertesi akşam sıfırlanır.
    await uyan(bekci, AKSAM + 86_400_000, 25);
    expect(bekci.cagrilar.length).toBe(35);
    expect(await kayit()).toMatchObject({ gece: "2026-12-29", istek: 10 });
  });

  test.each([
    ["engel", "http_403", 1],
    ["art arda iki kaynak hatası", "zaman_asimi", 2],
  ])("%s bütün geceyi durdurur, ertesi gece yeniden denenir", async (_ad, sebep, istek) => {
    const bekci = new Bekci(() => ({ tamam: false, sebep: sebep as never }));
    await uyan(bekci, AKSAM);
    await uyan(bekci, AKSAM + 600_000);
    await uyan(bekci, Date.parse("2026-12-29T02:03:00Z"));
    expect(bekci.cagrilar.length).toBe(istek);
    expect((await kayit())?.durdu).not.toBeNull();
    await uyan(bekci, AKSAM + 86_400_000);
    expect(bekci.cagrilar.length).toBe(istek * 2);
  });

  test("iki uyanışa bölünen art arda iki hata da geceyi durdurur", async () => {
    let n = 0;
    const bekci = new Bekci(() => (++n >= 10 ? { tamam: false, sebep: "zaman_asimi" } : fihrist([])));
    for (let i = 0; i < 3; i++) await uyan(bekci, AKSAM + i * 600_000);
    expect(bekci.cagrilar.length).toBe(11);
    expect((await kayit())?.durdu).toBe("kaynak_hatasi");
  });

  test("yazılamayan sayfa aynı gece yeniden istenmez", async () => {
    const bekci = new Bekci((_k, _i, govde) => (govde.gun === "2026-12-27" ? { tamam: false, sebep: "zaman_asimi" } : fihrist([])));
    await uyan(bekci, AKSAM);
    await uyan(bekci, AKSAM + 600_000);
    expect(bekci.cagrilar.filter((c) => c.govde.gun === "2026-12-27").length).toBe(1);
  });

  test("D1 kotası bütün geceyi durdurur", async () => {
    await DB.prepare("INSERT OR REPLACE INTO kota (kalem, donem_bas, kullanilan) VALUES ('d1_yazilan_satir', '2026-12-18T00:00:00.000Z', 99000000000)").run();
    const bekci = bos();
    await uyan(bekci, AKSAM);
    await uyan(bekci, AKSAM + 600_000);
    expect(bekci.cagrilar.length).toBe(1);
    expect((await kayit())?.durdu).toBe("kota");
  });

  test("üretimde sayı ortam değişkeninden okunur", async () => {
    const bekci = bos();
    const ortam = Object.create(env, { RG_GERI_DOLDURMA_GECELIK: { value: "7" } }) as typeof env;
    await rgGeriDoldurmaUyanisi(ortam, { manifestler: AKTIF, bekci: bekci.ucu, simdi: () => AKSAM });
    await rgGeriDoldurmaUyanisi(ortam, { manifestler: AKTIF, bekci: bekci.ucu, simdi: () => AKSAM + 600_000 });
    expect(bekci.cagrilar.filter((c) => c.islem === "fihrist").length).toBe(7);
  });

  test("değişken yokken siteye istek yok ve D1'e hiç dokunulmaz", async () => {
    const dokunma = vi.fn(() => {
      throw new Error("dokunulmamalıydı");
    });
    const kapali = { ARSIV_SICAK: { prepare: dokunma, batch: dokunma } } as unknown as typeof env;
    await rgGeriDoldurmaUyanisi(kapali, { manifestler: AKTIF, bekci: dokunma as never, simdi: () => AKSAM });
    expect(dokunma).not.toHaveBeenCalled();
  });

  async function cron(ifade: string, gecelik: number, ortam = env): Promise<Bekci> {
    const bekci = bos();
    const bekleyenler: Promise<unknown>[] = [];
    const ctx = { waitUntil: (s: Promise<unknown>) => void bekleyenler.push(s), passThroughOnException: () => undefined } as unknown as ExecutionContext;
    const dikis = { manifestler: AKTIF as never, bekci: bekci.ucu, saat: { simdi: () => AKSAM, bekle: () => Promise.resolve() }, arsiv: sahteBaglam(), rgGecelik: gecelik };
    await zamanlanmisKur(dikis)({ cron: ifade, scheduledTime: AKSAM, noRetry: () => undefined } as unknown as ScheduledController, ortam, ctx);
    await Promise.all(bekleyenler);
    return bekci;
  }
  const fihristSayisi = (b: Bekci) => b.cagrilar.filter((c) => c.islem === "fihrist").length;

  test("on dakikalık cron doldurur, gece cron'u doldurmaz", async () => {
    expect(fihristSayisi(await cron(DOLDURMA_CRONU, 250))).toBe(10);
    await DB.batch([DB.prepare("DELETE FROM rg_sayfa"), DB.prepare("DELETE FROM is_durumu")]);
    // Gece takibinin kendi fihrist istekleri `TAKIP_RG_AZAMI`yi (5) aşmaz.
    expect(fihristSayisi(await cron(GECE_CRONU, 250))).toBeLessThanOrEqual(5);
    expect(await kayit()).toBeNull();
  });

  test("doldurmanın hatası cron'u düşürmez", async () => {
    const hatali = Object.create(env, { ARSIV_SICAK: { value: { prepare: () => { throw new Error("sentetik"); } } } }) as typeof env;
    const gunluk = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(cron(DOLDURMA_CRONU, 250, hatali)).resolves.toBeDefined();
    expect(gunluk).toHaveBeenCalledWith(JSON.stringify({ olay: "rg_dizini_hatasi" }));
  });
});

// --- bağımsız inceleme (Düzeltme 1) ------------------------------------------------------------------------------------------

/** X'ten sonrası okunmuş, 23 Aralık'ta yalnız verilen başlıklar. */
async function tekGun(basliklar_: readonly string[], gun = "2026-12-23"): Promise<void> {
  await DB.batch([DB.prepare("DELETE FROM rg_sayfa"), DB.prepare("DELETE FROM rg_baslik"), DB.prepare("DELETE FROM kota")]);
  await donemiDoldur([gun]);
  await yaz(gun, basliklar_.map((b, i) => kalem(gun, i + 1, b)));
}
const sor = async (ad: string, baslik: string, tur: "yonetmelik" | "teblig" = "yonetmelik") => {
  await tekGun([baslik]);
  return (await durum(ad, "2026-12-20", tur))!;
};

describe("C1: tebliğ dizisi", () => {
  const VUK = "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 397)";
  const dizi = (n: number) => `Vergi Usul Kanunu Genel Tebliği (Sıra No: ${n})`;

  test("aynı adlı, başka numaralı sonraki tebliğ uyarıyı tutar ve ayrı sözle yazılır", async () => {
    const s = await sor(VUK, dizi(416), "teblig");
    expect(s.temiz).toBe(false);
    expect(s.metin).toContain("aynı dizide sonradan 1 tebliğ yayımlandı, bu tebliği de değiştirmiş olabilir");
    expect(s.metin).toContain("tr://rg/2026-12-23/1");
    expect(s.metin).not.toContain("adı bu mevzuatı anan");
  });

  test("en yeni beşi adresiyle, gerisi sayıyla", async () => {
    await donemiDoldur(["2026-12-21", "2026-12-22"]);
    await yaz("2026-12-21", [1, 2, 3].map((n) => kalem("2026-12-21", n, dizi(400 + n))));
    await yaz("2026-12-22", [1, 2, 3, 4].map((n) => kalem("2026-12-22", n, dizi(410 + n))));
    const s = (await durum(VUK, "2026-12-20", "teblig"))!;
    expect(s.metin).toContain("sonradan 7 tebliğ");
    for (const a of ["2026-12-22/1", "2026-12-22/4", "2026-12-21/3"]) expect(s.metin).toContain(`tr://rg/${a}`);
    expect(s.metin).not.toContain("tr://rg/2026-12-21/2");
    expect(s.metin).toContain("2 tebliğ daha");
  });

  test.each([
    ["İTHALATTA ÖRNEK TEBLİĞ (TEBLİĞ NO: 2007/01)", "İthalatta Örnek Tebliğ (Tebliğ No: 2007/1)'de Değişiklik Yapılmasına Dair Tebliğ (Tebliğ No: 2026/3)"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 0397)", "Vergi Usul Kanunu Genel Tebliği (Sıra No: 397)'nde Değişiklik Yapılmasına Dair Tebliğ (Sıra No: 535)"],
  ])("baştaki sıfır numarayı ayırmaz: %s", (ad, baslik) => expect(rgAdiAniyorMu(ad, baslik)).toBe(true));

  test.each(["Vergi Usul Kanunu Genel Tebliği Seri No: 303", "Vergi Usul Kanunu Genel Tebliği Sıra No 303"])("adda ayraçsız numara gövdeye girmez: %s", async (ad) => {
    expect(rgAdiAniyorMu(ad, "Vergi Usul Kanunu Genel Tebliğinde Değişiklik Yapılmasına Dair Tebliğ")).toBe(true);
    expect((await sor(ad, dizi(416), "teblig")).temiz).toBe(false);
  });
});

describe("I1: bitişik ve ayrı yazım", () => {
  test.each([
    ["İŞYERİ BİLDİRME YÖNETMELİĞİ", "İş Yeri Bildirme Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["İş Yeri Bildirme Yönetmeliği", "İşyeri Bildirme Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["İşyeri Hekimliği Yönetmeliği", "İş Yeri Hekimliği Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["Önlisans ve Lisans Yönetmeliği", "Ön Lisans ve Lisans Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
    ["İşyeri Yönetmeliği", "İş Yeri Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
  ])("«%s»: %s", async (ad, baslik) => {
    expect(rgAdiAniyorMu(ad, baslik)).toBe(true);
    expect((await sor(ad, baslik)).temiz).toBe(false);
  });

  const BASLIKLAR = [
    DEGISIKLIK,
    "Örnek Satışlar Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik",
    "Örnek Satışlara İlişkin Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik",
    "İş Yeri Bildirme Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "İşyeri Bildirme Yönetmeliği",
    "İş Yeri Hekimliği Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Ön Lisans ve Lisans Eğitim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Çeşitli Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Diğer Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Çeşitli Mevzuatta Değişiklik Yapılmasına Dair Yönetmelik",
    "Muhtelif Tebliğlerde Değişiklik Yapılmasına Dair Tebliğ",
    "Gümrük Yönetmeliğinin Adının Değiştirilmesine Dair Yönetmelik",
    "Gümrük Yönetmeliğinde İsminin Değiştirilmesine Dair Yönetmelik",
    "Örnek Kurul Yönetmeliğinde Ad Değişikliği Yapılmasına Dair Yönetmelik",
    "Gümrük Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Ekskavatör ve Diğer Araçlar Muayene İstasyonları Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Vergi Usul Kanunu Genel Tebliği (Sıra No: 416)",
    "Vergi Usul Kanunu Genel Tebliği (Sıra No: 397)'nde Değişiklik Yapılmasına Dair Tebliğ (Sıra No: 535)",
    "Gelir Vergisi Genel Tebliği (Seri No: 331)",
    "Ankara Üniversitesi Lisansüstü Eğitim ve Öğretim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Hacettepe Üniversitesi Lisansüstü Eğitim ve Öğretim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Gazi Üniversitesi Lisansüstü Eğitim ve Öğretim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Elektrik Piyasasi Lisans Yönetmeliginde Degisiklik Yapilmasina Dair Yönetmelik",
    "Elektrik Piyasası Baglantı ve Sistem Kulanım Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Karayolu Taşıma Mesleki Yeterlilik Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Kamu İhale Genel Tebliğinde Değişiklik Yapılmasına Dair Tebliğ",
    "Elektrik Piyasası Lisans Yönetmeliği",
    "Sağlık Uygulama Tebliğinde Değişiklik Yapılmasına Dair Tebliğ",
    "Katma Değer Vergisi Genel Uygulama Tebliğinde Değişiklik Yapılmasına Dair Tebliğ (Seri No: 55)",
    "İthalatta Haksız Rekabetin Önlenmesine İlişkin Tebliğ (Tebliğ No: 2026/12)",
    "İthalatta Örnek Tebliğ (Tebliğ No: 2007/1)'de Değişiklik Yapılmasına Dair Tebliğ (Tebliğ No: 2026/3)",
    "Örnek Satışlar Yönetmeliğinin Uygulanmasına Dair Tebliğ",
    "Sosyal Sigorta İşlemleri Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Belediye Zabıta Yönetmeliği",
    "Orman Kadastro Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Tapu Sicili Tüzüğünde Değişiklik Yapılmasına Dair Yönetmelik",
    "Taşınmaz Ticareti Hakkında Yönetmelikte Değişiklik Yapılmasına Dair Yönetmelik",
    "Mesafeli Sözleşmeler Yönetmeliğinin Yürürlükten Kaldırılmasına Dair Yönetmelik",
    "Yapı Denetimi Uygulama Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Atık Yönetimi Yönetmeliğinde Değişiklik Yapılmasına İlişkin Yönetmelik",
    "Su Ürünleri Yetiştiriciliği Yönetmeliği",
  ];
  const ADLAR: [string, "yonetmelik" | "teblig"][] = [
    [AD, "yonetmelik"],
    ["İŞYERİ BİLDİRME YÖNETMELİĞİ", "yonetmelik"],
    ["İşyeri Hekimliği Yönetmeliği", "yonetmelik"],
    ["Önlisans ve Lisans Eğitim Yönetmeliği", "yonetmelik"],
    ["Elektrik Piyasası Bağlantı ve Sistem Kullanım Yönetmeliği", "yonetmelik"],
    ["VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 397)", "teblig"],
    ["Ankara Üniversitesi Lisansüstü Eğitim ve Öğretim Yönetmeliği", "yonetmelik"],
  ];

  test(`ön süzgeç hiçbir uyaran başlığı atmaz (${BASLIKLAR.length} başlık)`, async () => {
    expect(BASLIKLAR.length).toBeGreaterThan(40);
    const kacan: string[] = [];
    await donemiDoldur();
    for (const [ad, tur] of ADLAR) {
      for (const [i, baslik] of BASLIKLAR.entries()) {
        const sinif = rgSinifla(ad, tur, baslik);
        await DB.prepare("DELETE FROM rg_baslik").run();
        await DB.prepare("INSERT INTO rg_baslik (gun, mukerrer, sira, baslik, duz) VALUES ('2026-12-23', 0, ?1, ?2, ?3)").bind(i + 1, baslik, rgDuz(baslik)).run();
        const s = await rgDurumu(DB, { ad, tur, x: "2026-12-20", bugun: BUGUN });
        if (s!.temiz !== (sinif === null)) kacan.push(`${ad} | ${baslik} | ${sinif}`);
      }
    }
    expect(kacan).toEqual([]);
  }, 60_000);
});

describe("I2: üniversite yönetmelikleri", () => {
  const ANKARA = "ANKARA ÜNİVERSİTESİ LİSANSÜSTÜ EĞİTİM VE ÖĞRETİM YÖNETMELİĞİ";
  const lisansustu = (u: string) => `${u} Lisansüstü Eğitim ve Öğretim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik`;

  test.each(["Hacettepe Üniversitesi", "Ege Üniversitesi", "Gazi Üniversitesi", "Gaziantep Üniversitesi", "Hacı Bayram Veli Üniversitesi"])("başka üniversite anılmaz: %s", (u) =>
    expect(rgSinifla(ANKARA, "yonetmelik", lisansustu(u))).toBeNull(),
  );

  test.each([
    [ANKARA, lisansustu("Ankara Üniversitesi")],
    [ANKARA, lisansustu("Ankra Üniversitesi")], // yazım hatası
    [ANKARA, lisansustu("T.C. Ankara Üniversitesi")],
    ["Ankara Yıldırım Beyazıt Üniversitesi Lisansüstü Eğitim ve Öğretim Yönetmeliği", lisansustu("Yıldırım Beyazıt Üniversitesi")],
    ["Ankara Yıldırım Beyazıt Üniversitesi Lisansüstü Eğitim ve Öğretim Yönetmeliği", lisansustu("Ankara Yıldırımbeyazıt Üniversitesi")],
    // başlıkta «… Üniversitesi» yok: bugünkü kural
    [ANKARA, "Üniversitelerin Lisansüstü Eğitim ve Öğretim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik"],
  ])("kendi üniversitesi anılır: %s / %s", async (ad, baslik) => {
    expect(rgSinifla(ad, "yonetmelik", baslik)).not.toBeNull();
    expect((await sor(ad, baslik)).temiz).toBe(false);
  });

  test("başka üniversitenin toplu değişikliği yine uyarır", async () => {
    expect((await sor(ANKARA, "Ege Üniversitesi Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik")).temiz).toBe(false);
  });
});

describe("M1: toplu değişiklik sözü", () => {
  test.each([
    "Ekskavatör ve Diğer Araçlar Muayene İstasyonları Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
    "Çeşitli Tarım Ürünleri Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik",
  ])("adın parçası olan «diğer/çeşitli» toplu değildir: %s", async (baslik) => expect((await sor(AD, baslik)).temiz).toBe(true));

  test.each([
    "Çeşitli Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Diğer Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Muhtelif Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Gümrük Yönetmeliği ile Diğer Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik",
    "Çeşitli Mevzuatta Değişiklik Yapılmasına Dair Yönetmelik",
    "Gümrük Yönetmeliği ve Diğer Düzenlemelerde Değişiklik Yapılmasına Dair Yönetmelik",
  ])("toplu olan yine uyarır: %s", async (baslik) => expect((await sor(AD, baslik)).temiz).toBe(false));
});

describe("M2: temiz yanıtta yönlendirme yoktur", () => {
  beforeEach(async () => {
    for (const { name } of (await env.KUNYE_KV.list({ prefix: "y" })).keys) await env.KUNYE_KV.delete(name);
  });

  test("değişiklik notu olmayan metin (ilk yayım gününden beri bakılmış)", async () => {
    for (const gun of gunler("2026-12-20", "2026-12-27")) await yaz(gun);
    const z = await getir({ metin: METIN.replace(" (Değişik:RG-20/12/2026-33464)", ""), rgTarihi: "2026-12-20" });
    expect(z.uyari).not.toContain("metin_eski_olabilir");
    expect(notlar(z)).toContain("adı bu mevzuatı anan değişiklik yok");
    expect(notlar(z)).not.toContain("arayın");
  });
});

describe("M3: X günündeki tek uyaran kalem", () => {
  const x = async (ad: string, baslik: string, tur: "yonetmelik" | "teblig" = "yonetmelik") => {
    await donemiDoldur(["2026-12-20"]);
    await yaz("2026-12-20", [kalem("2026-12-20", 1, baslik)]);
    return (await durum(ad, "2026-12-20", tur))!.temiz;
  };
  test("adı tam taşıyorsa işlenen sayılır", async () => expect(await x(AD, DEGISIKLIK)).toBe(true));
  test("yalnız benzerlikle tutuyorsa düşmez", async () => expect(await x("Elektrik Piyasası Bağlantı ve Sistem Kullanım Yönetmeliği", "Elektrik Piyasası Baglantı ve Sistem Kulanım Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik")).toBe(false));
  test("toplu ise düşmez", async () => expect(await x(AD, "Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik")).toBe(false));
  test("adı anan ama toplu başlık da düşmez", async () => expect(await x(AD, "Örnek Satışlar Yönetmeliği ile Bazı Yönetmeliklerde Değişiklik Yapılmasına Dair Yönetmelik")).toBe(false));
  test("numarası tutmayan tebliğ düşmez", async () =>
    expect(await x("Vergi Usul Kanunu Genel Tebliği (Sıra No: 397)", "Vergi Usul Kanunu Genel Tebliğinde Değişiklik Yapılmasına Dair Tebliğ (Sıra No: 535)", "teblig")).toBe(false));
});

describe("I3: adı sonradan uzayan (ya da kısalan) üniversite", () => {
  const yon = (u: string) => `${u} Lisansüstü Eğitim ve Öğretim Yönetmeliği`;
  test.each([
    ["Nevşehir", "Nevşehir Hacı Bektaş Veli"],
    ["Muğla", "Muğla Sıtkı Koçman"],
    ["Erzincan", "Erzincan Binali Yıldırım"],
    ["Nevşehir Hacı Bektaş Veli", "Nevşehir"],
    ["Ankara", "Ankara Hacı Bayram Veli"], // bilinçli: fazla uyarmak yeğdir
    ["Muğla", "T.C. Mugla Sıtkı Koçman"],
  ])("«%s» ↔ «%s» uyarır", async (ad, baslik) => {
    const s = await sor(yon(`${ad.toLocaleUpperCase("tr")} ÜNİVERSİTESİ`), `${baslik} Üniversitesi Lisansüstü Eğitim ve Öğretim Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik`);
    expect(s.temiz).toBe(false);
  });
});

// --- `resmi_gazete_ara` bağlantısı ---------------------------------------------------------------------------------------------

describe("resmi_gazete_ara canlı okuduğu sayfayı dizine yazar", () => {
  const GUN = "2026-12-24";
  const ara = async (girdi: Record<string, unknown>, yanit: (govde: { gun: string; mukerrer?: number }) => CagriSonucu, o: { bozuk?: boolean; engel?: boolean; arsivsiz?: boolean; db?: D1Database } = {}) => {
    const soz: Promise<unknown>[] = [];
    const ctx: FederasyonBaglami = {
      env,
      manifestler: AKTIF,
      bekci: () => ({
        cagir: async (i: CagriIstegi) => yanit(i.govde as { gun: string; mukerrer?: number }),
        durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: o.bozuk === true ? { resmi_gazete: { zaman: SIMDI.toISOString(), durum: "bozuk" } } : {}, ...(o.engel === true ? { son_engel_zamani: new Date(SIMDI.getTime() - 60_000).toISOString() } : {}) }) as unknown as BekciDurumu,
      }),
      saat: { simdi: () => SIMDI.getTime(), bekle: () => new Promise<void>(() => undefined) },
      arkaPlan: (s) => void soz.push(s),
      arsiv: o.arsivsiz === true ? null : o.db === undefined ? sahteBaglam() : sahteBaglam({ env: { ...env, ARSIV_SICAK: o.db } as typeof env }),
    };
    const zarf = await resmiGazeteAraZarfi(ctx, girdi);
    await Promise.all(soz);
    return zarf;
  };
  const liste = (ogeler: RGKalemi[], uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam: ogeler.length, uyarilar } });

  test("ana sayı ve andığı mükerrer sayı kendi satırlarına, yalnız yönetmelik/tebliğ başlıkları yazılır", async () => {
    await ara({ tarih: GUN }, (g) => (g.mukerrer === undefined ? liste([kalem(GUN, 1, "Örnek Kanun"), kalem(GUN, 2, DEGISIKLIK)], ["mukerrer_sayi_var:1"]) : liste([kalem(GUN, 1, "Örnek Tebliğ", 1)])));
    expect(await sayfalar()).toEqual([
      { gun: GUN, mukerrer: 0, durum: "tam", kalem: 2 },
      { gun: GUN, mukerrer: 1, durum: "tam", kalem: 1 },
    ]);
    expect((await basliklar()).map((b) => [b.mukerrer, b.sira, b.baslik])).toEqual([
      [0, 2, DEGISIKLIK],
      [1, 1, "Örnek Tebliğ"],
    ]);
  });

  test("kalemi okunamayan sayfa `tam` sayılmaz (araç onu hata diye gösterse de dizine ham hâli gider)", async () => {
    await ara({ tarih: GUN }, () => ({ tamam: true, veri: { ogeler: [], toplam: 0, uyarilar: [], okunamayan_satir: 3, okunamayan_adlar: ["a.htm"] } }) as unknown as CagriSonucu);
    expect(await sayfalar()).toEqual([{ gun: GUN, mukerrer: 0, durum: "eksik", kalem: 0 }]);
  });

  test("kaynak hatasında, kanaryası bozukken, kaynak az önce engellediyse ve arşiv kapalıyken yazılmaz", async () => {
    await ara({ tarih: GUN }, () => ({ tamam: false, sebep: "http_503" }) as CagriSonucu);
    await ara({ tarih: GUN }, () => liste([kalem(GUN, 1, DEGISIKLIK)]), { bozuk: true });
    await ara({ tarih: GUN }, () => liste([kalem(GUN, 1, DEGISIKLIK)]), { engel: true });
    await ara({ tarih: GUN }, () => liste([kalem(GUN, 1, DEGISIKLIK)]), { arsivsiz: true });
    expect(await sayfalar()).toEqual([]);
  });

  test("dizin yazılamazsa yanıt değişmez", async () => {
    const bozukDb = new Proxy(DB, { get: (h, k) => (k === "batch" || k === "prepare" ? () => { throw new Error("sahte_d1"); } : Reflect.get(h, k)) }) as D1Database;
    const zarf = await ara({ tarih: GUN }, () => liste([kalem(GUN, 1, DEGISIKLIK)]), { db: bozukDb });
    expect([zarf.durum, zarf.uyari, zarf.toplam]).toEqual(["sonuc_var", [], 1]);
    expect(await sayfalar()).toEqual([]);
  });
});
