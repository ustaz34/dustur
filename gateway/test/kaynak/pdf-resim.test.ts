// Gövdesi resim olan PDF (`src/kaynak/pdf-resim.ts`): metin katmanında yalnız üst bilgi ve imza varken belge «tam» sanılmasın; gerçekten kısa belge ve logolu, mühürlü olağan PDF de işaretlenmesin.
// PDF'ler sentetiktir (`pdf-kur.ts`); ağ ve gerçek belge yoktur.

import { getDocumentProxy, definePDFJSModule } from "unpdf";
import * as pdfjs from "unpdf/pdfjs";
import { afterEach, describe, expect, test, vi } from "vitest";

import { GOVDE_RESIM_NOTU, GOVDE_RESIM_UYARISI } from "../../src/govde-resim";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { pdfMetne } from "../../src/kaynak/pdf";
import { resimNesnesiVarMi, type IsciKapisi } from "../../src/kaynak/pdf-resim";
import { govdesiResimPdf, KARAR_RESIMLERI, kararSayfasi, pdfKur, satirlar, type Form, type Resim, type Sayfa } from "./pdf-kur";

const A4: Resim = { en: 2480, boy: 3508 };
const LOGO: Resim = { en: 400, boy: 300 };

async function uyarilar(sayfalar: readonly Sayfa[], resimler: Readonly<Record<string, Resim>> = {}, formlar: Readonly<Record<string, Form>> = {}, desenler: Readonly<Record<string, string>> = {}): Promise<string[]> {
  const liste: string[] = [];
  await pdfMetne(pdfKur(sayfalar, resimler, formlar, desenler), liste);
  return liste;
}

describe("gövdesi resim olan sayfa işaretlenir", () => {
  test("Karar 12142 düzeni: okunan satırlar yine döner, uyarı eklenir", async () => {
    const liste: string[] = [];
    const metin = await pdfMetne(govdesiResimPdf(), liste);
    expect(liste).toEqual([GOVDE_RESIM_UYARISI]);
    expect(metin).toContain("CUMHURBASKANI KARARI");
    expect(metin).toContain("Karar Sayisi: 99999");
  });

  test("gövde tek, dört satırlık bir resim olsa da", async () => {
    expect(await uyarilar([kararSayfasi([["Govde1", 44.6, 647, 348.6, 53.5]])], KARAR_RESIMLERI)).toEqual([GOVDE_RESIM_UYARISI]);
  });

  const TARAMA: Sayfa = { metin: [[290, 20, "- 1 -"]], resimler: [["T", 0, 0, 595, 842]] };
  test.each<[string, Sayfa[], Record<string, Resim>, Record<string, Form>?]>([
    ["taranmış sayfa, metin katmanında yalnız sayfa numarası", [TARAMA], { T: A4 }],
    ["taramanın parçalara bölünmüş hâli (hiçbiri tek başına geniş değil)", [{ metin: [[290, 20, "- 1 -"]], resimler: Array.from({ length: 12 }, (_, i) => ["P", 200 * (i % 3), 200 * Math.floor(i / 3), 190, 190] as const) }], { P: { en: 800, boy: 800 } }],
    ["metinli sayfanın ardından metinsiz, taranmış ek", [{ metin: satirlar(45) }, { resimler: [["T", 0, 0, 595, 842]] }], { T: A4 }],
    ["resim bir formun içinde, formdan önce ölçeklenmiş", [{ metin: [[50, 800, "Baslik"]], ham: "q 0.5 0 0 0.5 0 0 cm /F Do Q" }], { T: A4 }, { F: "q 1000 0 0 900 100 300 cm /T Do Q" }],
    ["resmi yerine taşıyan formun kendi matrisidir", [{ metin: [[50, 800, "Baslik"]], ham: "/F Do" }], { T: A4 }, { F: { matris: "500 0 0 400 40 200", islemler: "/T Do" } }],
    ["resimden sonra `Q` yerine ters `cm`", [{ ham: "595 0 0 842 0 0 cm /T Do 0.00168067 0 0 0.00118765 0 0 cm BT /F1 10 Tf 50 800 Td (Baslik) Tj ET" }], { T: A4 }],
    ["taramanın yanında ölçüsü sayı olmayan bir `cm` var", [{ metin: [[290, 20, "- 1 -"]], ham: `q ${"9".repeat(200)} 0 0 ${"9".repeat(200)} 0 0 cm ${"9".repeat(200)} 0 0 ${"9".repeat(200)} 0 0 cm 0 0 0 0 0 0 cm /P Do Q`, resimler: Array.from({ length: 12 }, (_, i) => ["P", 200 * (i % 3), 200 * Math.floor(i / 3), 190, 190] as const) }], { P: { en: 800, boy: 800 } }],
    ["yan çevrilmiş sayfa", [{ donus: 90, metin: [[20, 100, "Baslik"]], resimler: [["G", 300, 60, 80, 700]] }], { G: { en: 300, boy: 2400 } }],
    ["`cm` ile resim arasında `q` var", [{ metin: [[50, 800, "Baslik"]], ham: "q 500 0 0 200 50 300 cm q /T Do Q Q" }], { T: A4 }],
    ["`cm` ile resim arasında kırpma yolu var", [{ metin: [[50, 800, "Baslik"]], ham: "q 500 0 0 200 50 300 cm 0 0 1 1 re W n /T Do Q" }], { T: A4 }],
  ])("%s", async (_ad, sayfalar, resimler, formlar) => {
    expect(await uyarilar(sayfalar, resimler, formlar)).toEqual([GOVDE_RESIM_UYARISI]);
  });

  test("resim çözülmez: açılmış hâli belleğe sığmayacak resim de ölçülür", async () => {
    expect(await uyarilar([{ metin: [[50, 800, "Baslik"]], resimler: [["T", 0, 0, 595, 842]] }], { T: { en: 60_000, boy: 60_000, sozluk: "/ColorSpace /DeviceRGB /BitsPerComponent 8" } })).toEqual([GOVDE_RESIM_UYARISI]);
  });

  test("metin katmanı hiç yoksa eskisi gibi hata", async () => {
    const liste: string[] = [];
    await expect(pdfMetne(pdfKur([{ resimler: [["T", 0, 0, 595, 842]] }], { T: A4 }), liste)).rejects.toMatchObject({ sebep: "pdf_donusturulemedi", ayrinti: "metin_katmani_yok" });
    expect(liste).toEqual([GOVDE_RESIM_UYARISI]); // hatayı söyleyen çağıran, belgenin taranmış mı boş mu olduğunu buradan bilir
    const bos: string[] = [];
    await expect(pdfMetne(pdfKur([{}]), bos)).rejects.toMatchObject({ ayrinti: "metin_katmani_yok" });
    expect(bos).toEqual([]);
    await expect(pdfMetne(pdfKur([{}]), [])).rejects.toBeInstanceOf(AdaptorHatasi);
  });
});

// Reklam Kurulu bülteni: resimde kalan taraf adı başka sayfada maskesiz geçerdi (`reklam-bulteni.ts` RESİM SAYFA). Öbür kaynaklarda ölçüt değişmez.
describe("her sayfaya bakılırken yazısı bol sayfadaki büyük resim de işaretlenir", () => {
  const herSayfada = async (sayfalar: readonly Sayfa[], resimler: Readonly<Record<string, Resim>>): Promise<string[]> => {
    const liste: string[] = [];
    await pdfMetne(pdfKur(sayfalar, resimler), liste, true);
    return liste;
  };
  /** 16 satır: boşluksuz 1.000 harften çok. */
  const KARMA: Sayfa = { metin: satirlar(16), resimler: [["T", 40, 60, 515, 400]] };
  const LOGOLU: Sayfa = { metin: satirlar(45), resimler: [["L", 480, 795, 60, 40]] };

  test("karma sayfa", async () => {
    expect(await uyarilar([{ metin: satirlar(45) }, KARMA], { T: A4 })).toEqual([]);
    expect(await herSayfada([{ metin: satirlar(45) }, KARMA], { T: A4 })).toEqual([GOVDE_RESIM_UYARISI]);
    expect(await herSayfada([LOGOLU, { metin: satirlar(3) }], { L: LOGO })).toEqual([]);
  });

  // Ölçülen bülten 147 sayfa ve 180.771 işlemdir: öbür kaynakların 100.000 işlemlik sınırı her sayfadaki küçük bir logo yüzünden dolardı.
  test("her sayfasında küçük logo olan uzun belge işaretlenmez", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.now()); // Workers'taki gibi donuk saat
    const uzun = Array.from({ length: 150 }, () => ({ ...LOGOLU, ham: "0 g\n".repeat(1_100) }));
    expect(await herSayfada(uzun, { L: LOGO })).toEqual([]);
    vi.restoreAllMocks();
  }, 30_000);

  test("orada da sınır vardır: aşan belge «bakılamadı» sayılır", async () => {
    const bas = performance.now();
    expect(await herSayfada([{ ...LOGOLU, ham: "0 0 m 9 9 l S\n".repeat(1_000_000) }], { L: LOGO })).toEqual([GOVDE_RESIM_UYARISI]);
    expect(performance.now() - bas).toBeLessThan(10_000);
  }, 30_000);
});

// Çizim listesi metinden kat kat pahalıdır. PDF.js yalnız saat ilerleyince ara verir; Workers'ta saat CPU işi sürerken DURUR, akış tek solukta işlenir. Sınır bu yüzden donuk saatle sınanır: yerelde saat ilerler, kusur görünmez.
describe("çizim listesi sınırlıdır: metin yine döner, sayfa «bakılamadı» diye uyarı alır", () => {
  afterEach(() => void vi.restoreAllMocks());
  const saatiDondur = (): void => void vi.spyOn(Date, "now").mockReturnValue(Date.now());
  /** PDF.js'in işçi kapısı ve oradan geçen iletideki işlem parçasının boyu (parça değilse `null`). */
  const isciKapisi = async (): Promise<IsciKapisi> => {
    const isci = new pdfjs.PDFWorker({ verbosity: 0 });
    await isci.promise;
    return isci.port as unknown as IsciKapisi;
  };
  const parcaBoyu = (ileti: unknown): number | null => (ileti as { chunk?: { fnArray?: unknown[] } }).chunk?.fnArray?.length ?? null;
  const yelpaze = (en: number, boy: number): Record<string, Form> =>
    Object.fromEntries(Array.from({ length: boy }, (_, i) => [`A${i}`, i === boy - 1 ? "0 0 m 1 1 l S" : `/A${i + 1} Do `.repeat(en)]));
  const LOGOLU: Sayfa = { metin: [[50, 800, "EK: HARITA"]], resimler: [["L", 480, 760, 60, 60]] };

  test.each<[string, Sayfa[], Record<string, Form>?]>([
    ["çizimle dolu tek sayfa (1 milyon çizgi)", [{ ...LOGOLU, ham: "0 0 m 9 9 l S\n".repeat(1_000_000) }]],
    ["birbirini çağıran formlar (6 kat, her katta 10 çağrı)", [{ ...LOGOLU, ham: "/A0 Do" }], yelpaze(10, 6)],
    ["sayfalara bölünmüş çizim (4 × 30 bin)", Array.from({ length: 4 }, () => ({ ...LOGOLU, ham: "0 0 m 9 9 l S\n".repeat(30_000) }))],
  ])("%s", async (_ad, sayfalar, formlar) => {
    saatiDondur();
    const kapi = await isciKapisi();
    const gonderilen = vi.spyOn(Object.getPrototypeOf(kapi) as IsciKapisi, "postMessage");
    const liste: string[] = [];
    const pdf = pdfKur(sayfalar, { L: LOGO }, formlar);
    const bas = performance.now();
    expect(await pdfMetne(pdf, liste)).toContain("EK: HARITA");
    expect(performance.now() - bas).toBeLessThan(5_000);
    expect(liste).toEqual([GOVDE_RESIM_UYARISI]);
    expect(gonderilen.mock.calls.filter(([ileti]) => parcaBoyu(ileti) !== null).length).toBeLessThanOrEqual(110); // sınırda döngü de durur: 100 dolu parça ve sayfa sonlarındaki yarımlar geçer
  }, 90_000);

  // Kesilen listenin ucunda beklemede kalmış bir söz olsaydı belge kapanırken sahipsiz reddedilir, üretimde günlüğe hata düşerdi.
  test.each([
    ["50 bin küçük resim", "q 3 0 0 3 10 10 cm /T Do Q\n", 50_000],
    ["300 bin kalem ayarı", "1 w\n", 300_000],
    ["300 bin `q Q`", "q Q\n", 300_000],
    ["300 bin çizgi", "0 0 m 9 9 l S\n", 300_000],
  ])("sınırda kesilince yakalanmamış ret kalmaz: %s", async (_ad, islem, adet) => {
    const retler: unknown[] = [];
    const say = (neden: unknown): void => void retler.push(neden);
    process.on("unhandledRejection", say);
    try {
      for (const donuk of [true, false]) {
        if (donuk) saatiDondur();
        else vi.restoreAllMocks();
        expect(await uyarilar([{ ...LOGOLU, ham: islem.repeat(adet) }], { L: LOGO, T: A4 })).toEqual([GOVDE_RESIM_UYARISI]);
        await new Promise((coz) => setTimeout(coz, 30)); // Node sahipsiz reddi mikro görevler bitince bildirir
      }
    } finally {
      process.off("unhandledRejection", say);
    }
    expect(retler).toEqual([]);
  });

  test("sınırın altındaki çizim yanlış uyarı vermez", async () => {
    saatiDondur();
    expect(await uyarilar([{ ...LOGOLU, ham: "0 0 m 9 9 l S\n".repeat(30_000) }], { L: LOGO })).toEqual([]);
  });

  test("döşeme kapatılırken sayfadaki yazı değişmez", async () => {
    const yazi = "Ek: /PatternType 1 sayili desen";
    const metin = await pdfMetne(pdfKur([{ metin: [[50, 700, yazi]], resimler: [["Logo", 50, 780, 60, 40]] }], { Logo: LOGO }), []);
    expect(metin).toBe(yazi);
  });

  test("döşeme deseninin içi okunmaz: orada kurulan liste sayılamaz", async () => {
    saatiDondur();
    const bas = performance.now();
    expect(await uyarilar([{ ...LOGOLU, ham: "/Pattern cs /D scn 0 0 595 842 re f" }], { L: LOGO }, yelpaze(10, 7), { D: "/A0 Do" })).toEqual([]);
    expect(await uyarilar([{ ...LOGOLU, ham: "/Pattern cs /D scn 0 0 595 842 re f q 500 0 0 400 40 200 cm /T Do Q" }], { L: LOGO, T: A4 }, {}, { D: "0 0 m 9 9 l S" })).toEqual([GOVDE_RESIM_UYARISI]);
    expect(performance.now() - bas).toBeLessThan(5_000);
  }, 90_000);

  // PDF.js yükseltmesinde kırılırsa: `pdf-resim.ts` işlem parçalarını artık göremiyor demektir, sınır çalışmaz.
  test("PDF.js işlem listesini işçi kapısından `chunk.fnArray` parçalarıyla gönderir", async () => {
    await definePDFJSModule(async () => pdfjs);
    const isci = new pdfjs.PDFWorker({ verbosity: 0 });
    const belge = await getDocumentProxy(pdfKur([{ ...LOGOLU, ham: "0 0 m 9 9 l S\n".repeat(5_000) }], { L: LOGO }), { worker: isci, verbosity: 0 });
    const parcalar: number[] = [];
    const kapi = isci.port as unknown as IsciKapisi;
    const gonder = kapi.postMessage;
    kapi.postMessage = (ileti, aktarilan) => {
      const boy = parcaBoyu(ileti);
      if (boy !== null) parcalar.push(boy);
      gonder.call(kapi, ileti, aktarilan);
    };
    const liste = await (await belge.getPage(1)).getOperatorList();
    expect(liste.fnArray.length).toBeGreaterThan(5_000);
    expect(parcalar.reduce((t, n) => t + n, 0)).toBe(liste.fnArray.length);
    expect(Math.max(...parcalar)).toBeLessThanOrEqual(1_000);
    await belge.loadingTask.destroy();
    isci.destroy();
  });
});

test("not kesin konuşmaz: metin eksik OLABİLİR, belgenin tamamına dayanmadan önce resmî bağlantı açılır", () => {
  expect(GOVDE_RESIM_NOTU).toMatch(/en az bir sayfasında/);
  expect(GOVDE_RESIM_NOTU).toMatch(/eksik olabilir/);
  expect(GOVDE_RESIM_NOTU).toContain("resmi_link");
  expect(GOVDE_RESIM_NOTU).not.toContain("PDF"); // Word belgesinde de aynı not yazar
  expect(GOVDE_RESIM_NOTU).not.toMatch(/tamamı değildir|okunmuştur|hüküm çıkarmayın|kısa/); // sayfaların çoğu okunmuş olabilir
});

describe("işaretlenmeyenler", () => {
  const KISA = satirlar(2, 700);
  test.each<[string, Sayfa[], Record<string, Resim>?]>([
    ["gerçekten kısa belge", [{ metin: [[50, 700, "Karar yururlukten kaldirilmistir."]] }]],
    ["Karar düzeninde kısa ama metin olan gövde (resim yalnız bayrak)", [kararSayfasi([])], { ...KARAR_RESIMLERI }],
    ["kısa belgede logo", [{ metin: KISA, resimler: [["L", 260, 600, 80, 60]] }], { L: LOGO }],
    ["kısa belgede mühür ve imza", [{ metin: KISA, resimler: [["L", 80, 300, 120, 120], ["I", 300, 320, 200, 80]] }], { L: LOGO, I: { en: 900, boy: 360 } }],
    ["kısa belgede sayfa boyunca antet ve alt bilgi şeridi", [{ metin: KISA, resimler: [["U", 0, 742, 595, 100], ["A", 0, 0, 595, 60]] }], { U: { en: 2480, boy: 416 }, A: { en: 2480, boy: 250 } }],
    ["kısa belgede çizgi resmi", [{ metin: KISA, resimler: [["C", 50, 400, 495, 3]] }], { C: { en: 2000, boy: 12 } }],
    ["bir piksellik resimle boyanmış zemin", [{ metin: KISA, resimler: [["Z", 50, 300, 495, 200]] }], { Z: { en: 1, boy: 1, sozluk: "/ImageMask true /BitsPerComponent 1" } }],
    ["olağan metin sayfasında geniş şekil", [{ metin: satirlar(30), resimler: [["S", 50, 60, 495, 250]] }], { S: A4 }],
    ["metin katmanı olan taranmış sayfa", [{ metin: satirlar(45), resimler: [["T", 0, 0, 595, 842]] }], { T: A4 }],
    ["her sayfasında logo olan metin", Array.from({ length: 3 }, () => ({ metin: satirlar(45, 720), resimler: [["L", 260, 760, 70, 50]] as const })), { L: LOGO }],
    ["ölçeklenmiş alanda çizilen tablo ve metin", [{ metin: KISA, ham: "q 500 0 0 200 50 300 cm 0.01 w 0 0 m 1 1 l S Q q 400 0 0 400 50 100 cm BT /F1 0.03 Tf (kisa) Tj ET Q", resimler: [["L", 260, 760, 70, 50]] }], { L: LOGO }],
  ])("%s", async (_ad, sayfalar, resimler) => {
    expect(await uyarilar(sayfalar, resimler)).toEqual([]);
  });
});

test("resimNesnesiVarMi: resim nesnesi olmayan PDF'in sayfalarına bakılmaz; `ProcSet`teki `/ImageB` ve `/ImageMask` resim sayılmaz", () => {
  const bayt = (s: string): Uint8Array => new TextEncoder().encode(s);
  for (const s of ["/Subtype /Image /Width 5", "/Subtype/Image/Width 5", "<</Subtype /Image>>", "/Subtype /Image"]) expect(resimNesnesiVarMi(bayt(s)), s).toBe(true);
  for (const s of ["/ProcSet [/PDF /ImageB /ImageC]", "/ImageMask true", "Image", "", "/Imag"]) expect(resimNesnesiVarMi(bayt(s)), s).toBe(false);
  expect(resimNesnesiVarMi(pdfKur([{ metin: satirlar(3) }]))).toBe(false);
  expect(resimNesnesiVarMi(govdesiResimPdf())).toBe(true);
});
