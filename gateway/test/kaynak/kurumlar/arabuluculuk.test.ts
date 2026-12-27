// Arabuluculuk Asgari Ücret Tarifesi uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Sayfanın öğe yapısı 24 Aralık 2026'da kaydedilen sayfanınkidir; içerik ve belgeler uydurmadır.

import { describe, expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { tarifeMetni } from "../../../src/kaynak/genelge";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { listeAyari } from "../../../src/kurumlar";
import { manifestler } from "../../../src/manifestler";
import type { AramaSonucu, Belge, KurumBelgesi } from "../../../src/tipler";
import { pdfKur, satirlar, type Sayfa } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("arabuluculuk", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("arabuluculuk", yanit);
  return { sonuc: adaptorBul("arabuluculuk")!.islemler[islem]!(istemci, govde), ag };
}
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
};

const satir = (dosya: string, ad: string): string =>
  `<div class="row"><div class="col-sm-12"><i class="fas fa-file-pdf"></i> <a href="/Resimler/SayfaDokuman/${dosya}"> ${ad}</a></div></div>\n`;
const SAYFA = html(
  `<!DOCTYPE html><html><body><div class="menu"><a href='https://adb.adalet.gov.tr/Resimler/SayfaDokuman/01012026100000%C3%96rnek%20K%C4%B1lavuz.pdf' class="ornek">2026 Yılı Örnek Kılavuzu</a></div><div class="panel-default">${[
    satir("010120261100012026 Y&#305;l&#305; Arabuluculuk Asgari &#220;cret Tarifesi.pdf", "2026 Y&#305;l&#305; Arabuluculuk Asgari &#220;cret Tarifesi"),
    satir("01012025110001.pdf", "2025 Yılı Arabuluculuk Asgari Ücret Tarifesi"),
  ].join("")}</div></body></html>`,
);

const METIN: Sayfa = { metin: [[50, 810, "31 Aralık 2025 Resmî Gazete Sayı : 00000".replace("î", "i")], [50, 796, "2026 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ"], ...satirlar(20)] };
const RESIM: Sayfa = { resimler: [["Cetvel", 40, 60, 515, 720]] };
/** Örnek belgenin düzeni: altı sayfanın üçü metin, üçü resim (ücret cetveli). */
const cetveliResim = (): Response => bayt(pdfKur([METIN, { metin: satirlar(20) }, { metin: satirlar(20) }, RESIM, RESIM, RESIM], { Cetvel: { en: 1654, boy: 2339 } }));
const resimsiz = (): Response => bayt(pdfKur([METIN, { metin: satirlar(20) }]));
const yilsiz = (...ek: Sayfa[]): Response => bayt(pdfKur([{ metin: [[50, 796, "ARABULUCULUK ASGARİ ÜCRET TARİFESİ"], ...satirlar(20)] }, ...ek], { Cetvel: { en: 1654, boy: 2339 } }));

test("arabuluculuk_listesi: yalnız tarifeler, kimlik yıldır", async () => {
  const s = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  expect(s.ogeler).toMatchObject([
    { tip: "kurum_belgesi", tur: "ARABULUCULUK_UCRET_TARIFESI", kimlik: "arabuluculuk:2026", sayi: "2026", tarih: null, baslik: "2026 Yılı Arabuluculuk Asgari Ücret Tarifesi", tr_uri: "tr://kurul/arabuluculuk/2026" },
    { kimlik: "arabuluculuk:2025", sayi: "2025", tarih: null },
  ]);
  expect([s.ogeler.length, s.uyarilar]).toEqual([2, []]);
});

describe("tarife_yili", () => {
  const ADRES = "https://adb.adalet.gov.tr/Resimler/SayfaDokuman/01012025110001.pdf";

  test("başka yılın tarifesi verilmez", async () => {
    expect(await hata(cagir("getir", resimsiz(), { adres: ADRES, sayi: "2025" }).sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    expect(((await cagir("getir", resimsiz(), { adres: ADRES, sayi: "2026" }).sonuc) as Belge).metin).toContain("2026 YILI ARABULUCULUK");
  });

  test("sayfası resim olan belgede de verilmez: hata numaranın resimde kalmış olabileceğini söyler", async () => {
    expect(await hata(cagir("getir", cetveliResim(), { adres: ADRES, sayi: "2025" }).sonuc)).toEqual(["pdf_donusturulemedi", "numara_resimde_olabilir"]);
  });

  test("yılı okunamayan tarifenin metni uyarıyla verilir; resim uyarısı da kalır", async () => {
    expect(((await cagir("getir", yilsiz(), { adres: ADRES, sayi: "2025" }).sonuc) as Belge).uyarilar).toEqual(["kimlik_dogrulanamadi"]);
    const resimli = (await cagir("getir", yilsiz(RESIM), { adres: ADRES, sayi: "2025" }).sonuc) as Belge;
    expect(resimli.metin).toContain("ARABULUCULUK ASGARİ ÜCRET TARİFESİ");
    expect([...resimli.uyarilar].sort()).toEqual(["govde_resim_olabilir", "kimlik_dogrulanamadi"]);
  });

  test.each([
    ["2026 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ"],
    ["2026 Yılı Arabuluculuk Asgari Ücret Tarifesi"],
    ["2026 yılı\narabuluculuk asgari ücret tarifesi"],
    ["2026 YILINDA UYGULANACAK ARABULUCULUK ASGARİ ÜCRET TARİFESİ"],
    ["2026 yılında uygulanacak arabuluculuk asgari ücret tarifesi"],
    ["2026 YILI İÇİN ARABULUCULUK ASGARİ ÜCRET TARİFESİ"],
    ["2026 Yılı için Arabuluculuk Asgari Ücret Tarifesi"],
    ["ARABULUCULUK ASGARİ ÜCRET TARİFESİ (2026)"],
    ["Arabuluculuk Asgari Ücret Tarifesi\n( 2026 )"],
  ])("başlık %j", (baslik) => {
    const metin = `Adalet Bakanlığından:\n${baslik}\nMADDE 1- Örnek; 2025 Yılı Arabuluculuk Asgari Ücret Tarifesi yürürlükten kaldırılmıştır.`;
    expect(tarifeMetni(metin, { sayi: "2026" })).toEqual({ metin, uyarilar: [] });
    expect(() => tarifeMetni(metin, { sayi: "2025" })).toThrow(expect.objectContaining({ sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi" }));
  });

  test.each([["2026 yılında uygulanır."], ["2026 yılında arabuluculuk faaliyeti yürütenler"], ["2026 yılı içinde arabuluculuk faaliyeti"]])("başlık olmayan söz yıl sayılmaz: %s", (cumle) => {
    expect(tarifeMetni(`ARABULUCULUK ASGARİ ÜCRET TARİFESİ\n${cumle}`, { sayi: "2025" }).uyarilar).toEqual(["kimlik_dogrulanamadi"]);
  });

  test("yalnız ilk 3.000 karaktere bakılır: ilerisi anılan tarifedir", () => {
    expect(tarifeMetni(`${"a".repeat(3100)}\n2026 YILI ARABULUCULUK ASGARİ ÜCRET TARİFESİ`, { sayi: "2025" }).uyarilar).toEqual(["kimlik_dogrulanamadi"]);
  });

  test("kişisel numara maskelenir; yıl istenmediyse uyarı yoktur", () => {
    expect(tarifeMetni("ARABULUCULUK ASGARİ ÜCRET TARİFESİ\nornek@ornek.test", { sayi: null })).toEqual({ metin: "ARABULUCULUK ASGARİ ÜCRET TARİFESİ\n[EPOSTA]", uyarilar: [] });
  });
});

// Yeni yılın tarifesi yılın son günlerinde Resmî Gazete'de çıkar, bu sayfaya sonra eklenir: eski tarife yürürlükteki sanılmasın.
describe("yılbaşında tarife", () => {
  const SOZ = "arabuluculuk: listedeki en yeni tarife 2026 yılınındır; 2027 tarifesi çıkmış olabilir, Resmî Gazete'ye bakın";
  const OCAK = Date.UTC(2027, 0, 8, 6);
  const duzen = (simdi: number) => aracDuzeni("arabuluculuk", () => SAYFA.clone(), {}, simdi);

  test.each([{}, { sorgu: "arabuluculuk ücret tarifesi" }, { sorgu: "2027" }, { sorgu: "2027 arabuluculuk asgari ücret tarifesi" }])("yeni yılın tarifesi listede yoksa söylenir, otomatik devam denmez: %j", async (g) => {
    const z = await duzen(OCAK).ara(g);
    expect(z.sorgu_yorumu.notlar).toContain(SOZ);
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  // Kurum satırı dosya yerine Resmî Gazete'ye bağlayabilir.
  test("yeni tarifenin satırı var ama bağlantısı kurumun belgesi değil: satır sayılır", async () => {
    const rg = satir("x", "2027 Yılı Arabuluculuk Asgari Ücret Tarifesi").replace("/Resimler/SayfaDokuman/x", "https://www.resmigazete.gov.tr/ornek/20261231-9.pdf");
    const site = async (): Promise<Response> => html((await SAYFA.clone().text()).replace('<div class="panel-default">', `<div class="panel-default">${rg}`));
    const z = await aracDuzeni("arabuluculuk", site, {}, OCAK).ara();
    expect(kimlikler(z)).toEqual(["arabuluculuk:2026", "arabuluculuk:2025"]);
    expect(z.uyari).toEqual(expect.arrayContaining(["ayristirma_kaymasi_olasi", "okunamayan_satir/1"]));
    expect(notlar(z)).toContain("arabuluculuk: listede 3 satır var, 1'i okunamadı; resmî sayfaya bakın:");
  });

  test("istenen eski yıl ve içinde bulunulan yılın tarifesi not almaz", async () => {
    const eski = await duzen(OCAK).ara({ sorgu: "2025" });
    expect([kimlikler(eski), notlar(eski).includes("en yeni tarife")]).toEqual([["arabuluculuk:2025"], false]);
    const aralik = await duzen(Date.UTC(2026, 11, 27, 6)).ara();
    expect([aralik.sonuclar.length, aralik.agent_action_hint, notlar(aralik).includes("en yeni tarife")]).toEqual([2, "auto_proceed", false]);
  });
});

test("tarife_notu_ve_resim_uyarisi", async () => {
  expect(listeAyari("arabuluculuk", manifestler)!.sabit_not).toBe(
    "arabuluculuk: saatlik ücretler ve yüzdeler belgede resim olarak durabilir ve metinde görünmez; metindeki tutarlar yalnız asgari ücrettir. Ücreti resmi_link'teki cetvelden okuyun",
  );
  const { ogeler } = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  const adres = ogeler[0]!.resmi_link!;
  const resimli = (await cagir("getir", cetveliResim(), { adres, sayi: "2026" }).sonuc) as Belge;
  expect(resimli.metin).toContain("2026 YILI ARABULUCULUK");
  expect(resimli.uyarilar).toEqual(["govde_resim_olabilir"]);
  const b = (await cagir("getir", resimsiz(), { adres, sayi: "2026" }).sonuc) as Belge;
  expect(b.metin).toContain("2026 YILI ARABULUCULUK");
  expect(b.uyarilar).toEqual([]);
});
