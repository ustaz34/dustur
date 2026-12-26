// Mülga belgeden bir maddenin bütün eski metinleri (src/araclar/mulga-metin.ts, F5). Saf mantık: Node ortamında koşar.
//
// Metinler sentetiktir; bölüm başlıklarının ve madde başlıklarının BİÇİMİ kaynağın gerçek belgelerindendir (818, 765, 743, 1475, 1479, 2004, 2709, 506, 657, 1086, 1412).

import { describe, expect, test } from "vitest";

import { MADDE_METIN_AZAMI_KARAKTER } from "../../src/araclar/madde-ayikla";
import { mulgaKuskusu, mulgaMaddesi, yalnizMulga, type MulgaMaddesi } from "../../src/araclar/mulga-metin";

type Bulunan = Extract<MulgaMaddesi, { tur: "bulundu" }>;
function bulunan(metin: string, no: string): Bulunan {
  const s = mulgaMaddesi(metin, no);
  if (s.tur !== "bulundu") throw new Error(`m.${no}: ${s.tur}`);
  return s;
}
const metinler = (metin: string, no: string): string[] => bulunan(metin, no).metinler.map((m) => m.metin);
const bolumler = (metin: string, no: string): string[] => bulunan(metin, no).metinler.map((m) => m.bolum);

/** Bölüm başlığının madde listesinden önceki kısmı; metnin önüne bu yazılır. */
const bolum = (etiket: string, tarih: string, no: number | string): string => `${etiket} – ${tarih} tarih ve ${no} sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri`;
const kaynak = (tarih: string, no: number): string => `(${tarih} tarih ve ${no} sayılı Kanunun hükmüdür.)`;
/** Tam metnin düz maddeleri: `Madde 5 – 5. maddenin son metni.` */
const maddeler = (ilk: number, son: number): string[] => Array.from({ length: son - ilk + 1 }, (_, i) => `Madde ${ilk + i} – ${ilk + i}. maddenin son metni.`);
const sonMetin = (no: number): string => maddeler(no, no)[0]!;

const ESKI = kaynak("22/4/1926", 818);
const B1 = bolum("1", "29/6/1956", 6763);
const B2 = bolum("2", "4/5/1988", 3444);
const TAM = "5-11/1/2011 tarihli ve 6098 sayılı Kanun ile yürürlükten kaldırılan Sentetik Borçlar Kanununun tam metni";
const DUSUK_71 = "Madde – Kaynakta numarası düşmüş 71. maddenin metni.";
const BOZUK_171 = "Madde 1 – Kaynakta numarası bozuk 171. maddenin metni.";
/** 818 sayılı Kanunun belgesi gibi: iki değişiklik bölümü, sonda tam metin; 71 ve 171'in numarası kaynakta bozuk. */
const M818 = [
  "109",
  "SENTETİK BORÇLAR KANUNUNUN YÜRÜRLÜKTEN",
  "KALDIRILMIŞ HÜKÜMLERİ",
  "Kanun Numarası : 818",
  `${B1}: (Madde numaraları: 103, 126, 179)`,
  `Madde 103 fıkra üç – ${ESKI}`,
  "103'ün eski üçüncü fıkrası.",
  `Madde 126 bent (3) – ${ESKI}`,
  "3 – 126'nın eski üçüncü bendi.",
  `Madde 179 – ${ESKI}`,
  "179'un eski metni.",
  "179'un eski ikinci fıkrası.",
  `${B2} (Madde numaraları: 49)`,
  `Madde 49 – ${ESKI}`,
  "49'un eski metni.",
  TAM,
  "BİRİNCİ KISIM",
  ...maddeler(1, 70),
  DUSUK_71,
  ...maddeler(72, 170),
  BOZUK_171,
  ...maddeler(172, 180),
].join("\n");

describe("mulgaMaddesi: bölümler", () => {
  test("maddenin bütün metinleri döner, en yenisi önce; her biri bölümünün başlığını taşır (818 m.126: tam metin + eski bent)", () => {
    expect(bulunan(M818, "126").metinler).toMatchObject([
      { bolum: TAM, metin: sonMetin(126), kismi: false },
      { bolum: B1, metin: `Madde 126 bent (3) – ${ESKI}\n3 – 126'nın eski üçüncü bendi.`, kismi: true },
    ]);
    expect(bulunan(M818, "49").metinler).toMatchObject([
      { bolum: TAM, metin: sonMetin(49) },
      { bolum: B2, metin: `Madde 49 – ${ESKI}\n49'un eski metni.` },
    ]);
  });

  test("tek metni olan madde (818 m.125)", () => {
    expect(bulunan(M818, "125")).toMatchObject({ metinler: [{ bolum: TAM, metin: sonMetin(125) }], yazim: { sayi: "125", harf: "" }, supheli: false, verilmeyen: [], yerindeki: null });
  });

  test("bölümün son maddesi bir sonraki bölüm başlığında biter", () => {
    expect(metinler(M818, "179")[1]).toBe(`Madde 179 – ${ESKI}\n179'un eski metni.\n179'un eski ikinci fıkrası.`);
  });

  test("sıra belgedeki sıra değil kaldırılma tarihidir (765 m.448; Anayasa Mahkemesi kararları belgede yerinde durmaz)", () => {
    const iptal = "3 – 28/1/1950 tarih ve E. 1949/49 ve K.1950/11 sayılı Anayasa Mahkemesi Kararı ile iptal edilmiş olan hükümlerin metinleri";
    const tam = "60 – 4/11/2004 tarihli ve 5252 sayılı Kanun ile yürürlükten kaldırılan Kanunun tüm metni";
    const belge = [
      `${bolum("1", "8/6/1933", 2275)}: (Madde numaraları: 448)`,
      `Madde 448 – ${kaynak("1/3/1926", 765)}`,
      "1926 metni.",
      `${bolum("2", "9/7/1953", 6123)}: (Madde numaraları: 448)`,
      `Madde 448 – ${kaynak("11/6/1936", 3038)}`,
      "1936 metni.",
      `${iptal}: (Madde numaraları: 448)`,
      `Madde 448 son fıkra – ${kaynak("8/6/1933", 2275)}`,
      "İptal edilen fıkra.",
      `${tam}.`,
      ...maddeler(446, 447),
      "Madde 448 – (Değişik: 9/7/1953 - 6123/1 md.)",
      "1953 metni.",
      ...maddeler(449, 450),
    ].join("\n");
    expect(metinler(belge, "448").map((m) => m.split("\n")[1])).toEqual(["1953 metni.", "1936 metni.", "İptal edilen fıkra.", "1926 metni."]);
    expect(bolumler(belge, "448")).toEqual([tam, bolum("2", "9/7/1953", 6123), iptal, bolum("1", "8/6/1933", 2275)]);
  });

  test("aynı bölümdeki metinler belgedeki sırasında kalır, her biri ayrı metindir (2709 m.114)", () => {
    const b = "13 – 21/1/2017 tarihli ve 6771 sayılı Kanun ile değiştirilen yada iptal edilen hükümlerin metinleri";
    const belge = [`${b}.`, `Madde 114- dördüncü fıkra – (7/11/1982 tarihli ve 2709 sayılı Kanunun hükmüdür.) Dört.`, `Madde 114- beşinci fıkra – (7/11/1982 tarihli ve 2709 sayılı Kanunun hükmüdür.) Beş.`].join("\n");
    expect(metinler(belge, "114").map((m) => m.slice(-5))).toEqual(["Dört.", " Beş."]);
    expect(bolumler(belge, "114")).toEqual([b, b]);
  });

  test("aynı tarihte kaldırılanlarda belgede sonra gelen bölüm öncedir (765: 9/7/1953 tarihli iki bölüm)", () => {
    const belge = [bolum("14", "9/7/1953", 6123), `Madde 4 – ${ESKI}`, "On dört.", bolum("15", "9/7/1953", 6124), `Madde 4 – ${ESKI}`, "On beş."].join("\n");
    expect(metinler(belge, "4").map((m) => m.split("\n")[1])).toEqual(["On beş.", "On dört."]);
  });

  // Tur 3, Z5: 820 çok metinli maddenin dördü. 657 m.178'de bölümün yılı yanlış (1998 yerine 1988), 765 m.405'te metnin parantezi (1933 yerine 1991): hangisi olduğu bilinmez.
  test.each<[string, string, string, boolean]>([
    ["bölüm 1988, metin 1994 (657 m.178)", bolum("79", "3/4/1988", 4359), kaynak("18/5/1994", 527), true],
    ["bölüm 6/6/1991, metin 8/6/1991 (765 m.405)", bolum("44", "6/6/1991", 3756), kaynak("8/6/1991", 2275), true],
    ["aynı gün", bolum("44", "6/6/1991", 3756), kaynak("6/6/1991", 2275), false],
    ["metin eski", bolum("44", "6/6/1991", 3756), kaynak("8/6/1933", 2275), false],
    ["bölümün tarihi okunamıyor", "6 – TBMM,nin 143 üncü birleşiminde geri gönderilmesi kararlaştırılmış olan 1 sayılı KHK ile getirilen hükümlerin metinleri", kaynak("8/6/1999", 1), false],
    ["metnin kaynağı yazmıyor", bolum("44", "6/6/1991", 3756), "(Değişik: 9/7/1999 - 6123/1 md.)", false],
  ])("metnin yazdığı tarih onu kaldıranınkinden yeniyse tarihler çelişir: %s", (_ad, baslik, parantez, celiskili) => {
    const belge = [B1, `Madde 9 – ${ESKI}`, "Eski.", baslik, `Madde 9 – ${parantez}`, "Yeni."].join("\n");
    expect(bulunan(belge, "9").metinler.map((m) => [m.metin.split("\n")[1], m.celiskili])).toEqual([["Yeni.", celiskili], ["Eski.", false]]);
  });

  test("tarihi okunamayan bölüm belgedeki yerinde kalır (657: TBMM'nin geri gönderdiği KHK)", () => {
    const tbmm = "6 – TBMM,nin 143 üncü birleşiminde Hükümete geri gönderilmesi kararlaştırılmış olan 1 sayılı KHK ile getirilen hükümlerin metinleri";
    const belge = [bolum("5", "30/12/1971", 1508), `Madde 4 – ${kaynak("14/7/1965", 657)}`, "Beş.", `${tbmm} (Madde numaraları: 4)`, `Madde 4 – ${kaynak("31/7/1970", 1327)}`, "Altı.", bolum("7", "23/12/1972", 2), `Madde 4 – ${kaynak("30/12/1971", 1508)}`, "Yedi."].join("\n");
    expect(metinler(belge, "4").map((m) => m.split("\n")[1])).toEqual(["Yedi.", "Altı.", "Beş."]);
  });

  // Kaynaktaki başlık biçimleri (22 belge, 330'dan fazla bölüm). Metnin önüne madde listesi yazılmaz: 765'in bir bölümünde 600 karakterdir.
  test.each([
    ["37/A – 15/4/1987 tarih ve 3352 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri", ".(Madde numaraları: 42,525.)"],
    ["9 – (24/8/2000 tarih ve 617 sayılı KHK ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri", ". (Madde numarası: 85)"],
    ["17 – Anayasa Mahkemesinin 26/10/2000 tarihli ve E.:2000/61, K.:2000/64 sayılı Kararı ile iptal edilen hükümlerin metinleri", ". (Madde numaraları: 1, 3)"],
    ["2 – Anayasa Mahkemesi’nin 30/6/2011 tarihli ve E.: 2010/52, K.: 2011/113 sayılı Kararı ile iptal edilen hükmün metinleri", "."],
    ["107 – Anayasa Mahkemesi’nin 18/7/2012 tarihli ve E.: 2011/113 K.: 2012/108 sayılı Kararı ile iptal edilen maddelerin hükümleri", ".( Madde Numarası:28.)"],
    ["49 – 23/6/1998 tarih ve E.1998/3, K. 1998/28 sayılı Anayasa Mahkemesi Kararı ile iptal edilen hükümler", ". (Madde 440)"],
    ["55- 26/5/1998 tarihli ve E.1997/32, K.1998/25 sayılı Anayasa Mahkemesi Kararı ile iptal edilen hüküm", ":. (Madde numarası: 258)"],
    ["5- 26/9/2004 tarihli ve 5236 sayılı Kanun ile yürürlükten kaldırılan veya değiştirilen hükümler", ": (Madde numaraları 45/ son fıkra, 427 ilâ 454.)"],
    ["23 – 16/10/2007 tarihli ve 5698 sayılı Kanun ile yürürlükten kaldırılmış hüküm metni", ": (Madde numarası: 38.)"],
    ["11 – 31/5/2005 tarihli ve 5358 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerinmetinleri", ".(Madde numaraları: 331)"],
    ["32- 30/5/1997 tarih ve 572 sayılı KHK ile yürürlükten kaldırlmış veya değiştirilmiş olan hükümlerin metinleri", ". (Madde numaraları: 32)"],
    ["7 8 – 30/5/1997 Tarih ve 572 sayılı KHK ile yürürlükten kaldırılmış veya değiştirilmiş hükümlerin metinleri", ": Madde numarası: 50.)"],
    ["16 – 26/6/2001 tarih ve 4692 sayılı Kanun ile değişen hükümlerin metinleri", ". (Madde numarası: 53)"],
    ["14 – 22/11/2001 tarih ve 4721 sayılı Kanun ile bütün ek ve değişiklikleri yürürlükten kaldırılan 17/2/1926 tarihli ve 743 sayılı “Sentetik Medeni Kanun”un tam metni", ""],
  ])("bölüm başlığı tanınır, madde listesi atılır: %s", (baslik, liste) => {
    const belge = [`${bolum("1", "1/1/1930", 1)} (Madde numaraları: 5)`, `Madde 5 – ${kaynak("1/3/1926", 765)}`, "Birinci.", `${baslik}${liste}`, `Madde 5 – ${kaynak("8/6/1933", 2275)}`, "İkinci."].join("\n");
    expect(bolumler(belge, "5")).toEqual([baslik, bolum("1", "1/1/1930", 1)]);
  });

  test("bölüm başlığına benzeyen madde satırı bölüm açmaz: bent, dipnot, tarihle başlayan cümle", () => {
    const satirlar = [
      "1. (Değişik: 26/2/1985 - 3156/1 md.) İkimilyar liraya kadar para cezalarına dair olan hükümler.",
      "2 – (Değişik: 16/7/1981 - 2494/23 md.) Yürürlükten kaldırılan hükümler: aşağıda gösterilmiştir.",
      "17.10.1983 tarihli ve 2926 sayılı Kanunun yürürlükten kaldırılan 60 ıncı maddesine göre 79 uncu madde hükümleri uygulanır.",
      "(3) 1/7/1994 tarih ve 3995 sayılı Kanunla değiştirilmiş hükümler dipnotta gösterilmiştir.",
    ];
    const belge = ["Madde 1 – Bir.", ...satirlar, "Madde 2 – İki."].join("\n");
    expect(metinler(belge, "1")).toEqual([["Madde 1 – Bir.", ...satirlar].join("\n")]);
  });
});

describe("mulgaMaddesi: madde başlıkları", () => {
  // Kısmî başlıklar (`true`): değişen yalnız bir fıkra, bent ya da cümledir. Her satır 2. maddenin metnini bitirmeli, kendisi 13. maddenin metni olmalıdır.
  test.each<[string, boolean]>([
    ["Madde 13 fıkra (A) bent iki – (29/7/1983 tarih ve 2869 sayılı Kanunun hükmüdür.)", true],
    ["Madde 13, fıkra iki – ( 18/10/1982 tarih ve 2709 sayılı Kanunun hükmüdür.)", true],
    ["Madde 13 son fıkra-(1/3/1926 tarihli ve 765 sayılı Kanunun hükmüdür.)", true],
    ["Madde 13- fıkra dört - (7/11/1982 tarihli ve 2709 sayılı Kanunun hükmüdür.)", true],
    ["Madde 13 bent (II) alt bent (b) (14/3/1985 tarih ve 3165 sayılı Kanunun hükmüdür.)", true], // tire yok
    ["Madde 13 bent (b – (19/4/1979 tarih ve 2229 sayılı Kanunun hükmüdür.)", true], // parantez kapanmamış
    ["Madde 13 bent (C) – 11/7/1964 tarih ve 506 sayılı Kanunun hükmüdür.)", true], // parantez açılmamış
    ["Madde 13 (A) bendinin (6) numaralı alt bendinden sonra gelen son paragraf ile (B) ve (C) bentleri – (29/7/1983 tarih ve 2869 sayılı Kanunun hükmüdür.)", true],
    ["Madde 13 başlığı ve (III) numaralı bendi- (25/8/1971 tarihli ve 1475 sayılı Kanunun hükmüdür.)", true],
    ["Madde 13 basamak göstergeleri – (6/3/1981 tarih ve 2423 sayılı Kanunun hükmüdür.)", true],
    ["Madde 13 Genel İdare Hizmetleri Sınıfından bent (c) – (31/7/1970 tarih ve1327 sayılı Kanunun hükmüdür.)", true],
    ['Madde 13,"Ortak Hükümler" bölümü,bent (A),fıkra 12-d- (9/4/1990 tarih ve 418 sayılı KHK´nin hükmüdür.)', true],
    ["Madde 13 fıkra bir – (11/6/1936 - 3038 sayılı Kanunun hükmüdür.)", true], // `tarih ve` yok
    ["Madde 13 fıkra bir– (24/8/2000 tarihli ve 619 sayılı Kanun Hükmünde Kararnamenin hükmüdür.)", true],
    ["Madde 13 (14/7/1965 tarih ve 657 sayılı Kanunun hükmüdür.)", false], // bütün madde, tire yok
    ["Madde – 13 – (14/7/1965 tarih ve 657 sayılı Kanunun hükmüdür.)", false], // numara tireden sonra
    ["Madde 13 fıkra bir (c) bendi- c) Yazılı istekte bulunmak.", true], // kaynak parantezi yok
    ["Madde 13 fıkra iki- (Ek : 24/8/2000 -KHK- 619/11 md.) Kira bedelleri artırılır.", true],
    ["Made 13 – (14/7/1965 tarih ve 657 sayılı Kanunun hükmüdür.)", false], // kaynağın yazım hatası (657 m.57)
    ["Made 13 bent (D) – (13/7/1967 tarih ve 899 sayılı Kanunun hükmüdür.)", true], // 506 m.73
    ["Made 13 – On üçün metni.", false],
  ])("%s", (baslik, kismi) => {
    const belge = [bolum("1", "8/6/1999", 4447), `Madde 2 – ${ESKI}`, "İki.", baslik, "On üç.", `Madde 20 – ${ESKI}`, "Yirmi."].join("\n");
    expect(bulunan(belge, "13").metinler).toMatchObject([{ metin: `${baslik}\nOn üç.`, kismi }]);
    expect(metinler(belge, "2")).toEqual([`Madde 2 – ${ESKI}\nİki.`]);
  });

  test("metni parça adıyla başlayan ya da başka maddeleri de kapsayan bütün madde kısmî sayılmaz", () => {
    const satirlar = ["Madde 13 – Birinci derece kara sınırları Bakanlıkça belirlenir.", "Madde 13 – Birinci fıkra mülga: 26/6/1997 - 4277/8 md.)", // 2821 m.39: parantez açılmamış
      "Madde 13 – (Değişik: 9/7/1953 - 6123/1 md.) Son fıkra hükmü saklıdır.", `Madde 12 ve 13 – ${ESKI}`, `Madde 13/A – ${ESKI}`];
    for (const satir of satirlar) expect(bulunan([B1, "Madde 11 – x.", satir, "Metin."].join("\n"), satir.includes("/A") ? "13/A" : "13").metinler, satir).toMatchObject([{ kismi: false }]);
  });

  test("maddeye atıfla başlayan cümle başlık değildir", () => {
    const satirlar = ["Madde 13 fıkra bir hükmü saklıdır.", "Madde 13 uyarınca 14/7/1965 tarihli ve 657 sayılı Kanuna tabi olanlar ayrıdır.", "Geçici iş göremezlik ödenekleri ayrıdır.", "Made 13 uyarınca işlem yapılır."];
    const belge = [bolum("1", "8/6/1999", 4447), `Madde 2 – ${ESKI}`, ...satirlar, `Madde 20 – ${ESKI}`, "Yirmi."].join("\n");
    expect(metinler(belge, "2")).toEqual([[`Madde 2 – ${ESKI}`, ...satirlar].join("\n")]);
    expect(mulgaMaddesi(belge, "13").tur).toBe("bulunamadi");
  });

  test("harfli, ek, geçici ve mükerrer madde aynı numaralı maddeye karışmaz, onu bitirir (1475 m.13 ve 13/A; 1412 m.394 ve 394/a)", () => {
    const belge = [
      bolum("10", "9/8/2002", 4773),
      `Madde 13– ${ESKI}`,
      "On üç.",
      `Madde 13/A- ${ESKI}`,
      "On üç A.",
      `Madde 13/a fıkra iki – ${ESKI}`,
      "On üç A'nın ikinci fıkrası.",
      `Ek Madde 13 fıkra (B) – ${ESKI}`,
      "Ek on üç.",
      `Geçici Madde 13 – ${ESKI}`,
      "Geçici on üç.",
      `Ek Geçici Madde 13 fıkra bir – ${ESKI}`,
      "Ek geçici on üç.",
      `Madde Ek 13, fıkra (A) bent iki - ${ESKI}`,
      "Ek on üç bir daha.",
      `Mükerrer Madde 13 – ${ESKI}`,
      "Mükerrer on üç.",
      `Ek Madde (Zam ve tazminatlar başlıklı) – ${ESKI}`,
      "Numarasız ek.",
    ].join("\n");
    expect(metinler(belge, "13")).toEqual([`Madde 13– ${ESKI}\nOn üç.`]);
    expect(metinler(belge, "13/A")).toEqual([`Madde 13/A- ${ESKI}\nOn üç A.`, `Madde 13/a fıkra iki – ${ESKI}\nOn üç A'nın ikinci fıkrası.`]);
    expect(mulgaMaddesi(belge, "13/B").tur).toBe("bulunamadi");
    // Önekli madde kendi adıyla gelir; numaranın önündeki önek de onundur (`Madde Ek 13`).
    expect(metinler(belge, "ek 13")).toEqual([`Ek Madde 13 fıkra (B) – ${ESKI}\nEk on üç.`, `Madde Ek 13, fıkra (A) bent iki - ${ESKI}\nEk on üç bir daha.`]);
    expect(metinler(belge, "geçici 13")).toEqual([`Geçici Madde 13 – ${ESKI}\nGeçici on üç.`]);
    expect(metinler(belge, "ek geçici 13")).toEqual([`Ek Geçici Madde 13 fıkra bir – ${ESKI}\nEk geçici on üç.`]);
    expect(metinler(belge, "mükerrer 13")).toEqual([`Mükerrer Madde 13 – ${ESKI}\nMükerrer on üç.`]);
  });

  test("düz maddelerin ortak başlığı aynı numaralı önekli maddenin değildir; muvakkat ile geçiciden yalnız biri varsa iki ad da onu bulur", () => {
    const belge = [bolum("1", "8/6/1999", 4447), `Madde 12 ilâ 25 – ${ESKI}`, "Ortak.", `Muvakkat Madde 20 – ${ESKI}`, "Muvakkat yirmi.", `Geçici Madde 21 – ${ESKI}`, "Geçici yirmi bir."].join("\n");
    for (const no of ["ek 20", "geçici 13", "mükerrer 20"]) expect(mulgaMaddesi(belge, no).tur, no).toBe("bulunamadi");
    for (const no of ["geçici 20", "muvakkat 20"]) expect(metinler(belge, no), no).toEqual([`Muvakkat Madde 20 – ${ESKI}\nMuvakkat yirmi.`]);
    expect([bulunan(belge, "geçici 20").yazim, bulunan(belge, "muvakkat 21").yazim]).toEqual([{ onek: "muvakkat", sayi: "20", harf: "" }, { onek: "geçici", sayi: "21", harf: "" }]);
    // İkisi de varsa ayrı maddelerdir: yazımı tutan verilir, öbürü söylenir.
    expect([bulunan(belge, "geçici 20").oburYazim, metinler(`${belge}\nGeçici Madde 20 – ${ESKI}\nGeçici yirmi.`, "geçici 20")]).toEqual([null, [`Geçici Madde 20 – ${ESKI}\nGeçici yirmi.`]]);
    for (const [no, obur] of [["geçici 20", "muvakkat"], ["muvakkat 20", "geçici"]] as const) expect(bulunan(`${belge}\nGeçici Madde 20 – ${ESKI}\nGeçici yirmi.`, no).oburYazim, no).toEqual({ onek: obur, sayi: "20", harf: "" });
  });

  test("bölüm parantezindeki önekli numara bir düzenlemenin numarasıysa madde sayılmaz: «ek 3 sayılı cetvel» ek 3'ü eksik saydırmaz", () => {
    const eksik = (liste: string): string[] => {
      const s = mulgaMaddesi([`${bolum("4", "8/6/1999", 4447)} (Madde numaraları: ${liste})`, `Madde 5 – ${ESKI}`, "Beş."].join("\n"), "ek 3");
      return s.tur === "bulunamadi" ? s.eksik : [s.tur];
    };
    expect([eksik("5, ek 3 sayılı cetvel"), eksik("5, ek 3 numaralı cetvel"), eksik("5, ek 3").length]).toEqual([[], [], 1]);
  });

  test("bölüm başlığının parantezinde sayılan önekli madde bu kanunundur: başka düzenleme anılsa da öyle denmez (657)", () => {
    const belge = [`${bolum("52", "18/5/1987", 281)} (Madde numaraları: 36, 77 ek geçici 4, 657 sayılı Kanuna işlenemeyen, 281 sayılı KHK hükümleri.)`, `Ek Geçici Madde 4 – ${ESKI}`, "Dört.", `Ek Geçici Madde 5 – ${ESKI}`, "Beş."].join("\n");
    expect(["ek geçici 4", "ek geçici 5"].map((no) => bulunan(belge, no).metinler[0]!.baskasinin)).toEqual([false, true]);
  });

  test.each([
    ['"Zam ve Tazminatlar" başlıklı Ek Madde II Tazminatlar bölümü', "657 m.208"],
    ["213 numaralı Maddeden sonra gelen Ek Madde, fıkra (a, b, c)", "657 m.77"],
    ["Zam ve Tazminatlar başlıklı ek madde (B) bendi (20/3/1997 tarih ve 570 sayılı KHK nin hükmüdür)", "657 m.178"],
  ])("numarasız ek maddenin adıyla yazılan başlığı önceki maddeyi bitirir: %s (%s)", (baslik) => {
    const belge = [B1, `Madde 208 fıkra bir – ${ESKI}`, "Ölüm yardımı ödeneği verilir.", baslik, "Tazminat oranları.", `Madde 209 – ${ESKI}`, "Tedavi."].join("\n");
    expect(metinler(belge, "208")).toEqual([`Madde 208 fıkra bir – ${ESKI}\nÖlüm yardımı ödeneği verilir.`]);
  });

  test("ek maddeyi anan cümle önceki maddeyi bitirmez", () => {
    const cumle = "Bu tazminatların ödenmesinde, 213 üncü maddeden sonra gelen ek madde hükümleri uygulanır.";
    expect(metinler([B1, `Madde 208 – ${ESKI}`, cumle, `Madde 209 – ${ESKI}`].join("\n"), "208")).toEqual([`Madde 208 – ${ESKI}\n${cumle}`]);
  });

  test("kaynak başlığı iki kez yazdıysa tek metindir: önce kaynağı, sonra kenar başlığı ve metin (743 m.73)", () => {
    const belge = [bolum("5", "13/7/1967", 903), `Madde 73– ${ESKI}`, "(A) TESİS:", "Madde 73 – Tesis, bir malın bir maksada tahsisidir.", `Madde 74 – ${ESKI}`, "II. Şekli:", "Madde 74 – Resmi senetle vücut bulur."].join("\n");
    expect(metinler(belge, "73")).toEqual([`Madde 73– ${ESKI}\n(A) TESİS:\nMadde 73 – Tesis, bir malın bir maksada tahsisidir.`]);
    expect(metinler(belge, "74")).toEqual([`Madde 74 – ${ESKI}\nII. Şekli:\nMadde 74 – Resmi senetle vücut bulur.`]);
  });

  test("numarası tireden sonra gelen başlık kaynak parantezi olmadan da başlıktır (6762 m.635)", () => {
    const belge = [TAM, "Madde 634 – Önceki madde.", "Madde – 635 : Hamil, protesto gününü ihbar eder.", "Madde 636 – Sonraki madde."].join("\n");
    expect(metinler(belge, "635")).toEqual(["Madde – 635 : Hamil, protesto gününü ihbar eder."]);
    expect(metinler(belge, "634")).toEqual(["Madde 634 – Önceki madde."]);
  });

  test("art arda aynı numara: kaynağı yazılı ikinci başlık da, parantezsiz ikinci parça da ayrı metindir (1479 m.15)", () => {
    const parcali = [B1, `Madde 15 bend (a), (c)– ${ESKI}`, "Bentler.", "Madde 15 fıkra iki- (Ek : 24/8/2000 -KHK- 619/11 md.) Kira bedelleri artırılır.", `Madde 16 – ${ESKI}`].join("\n");
    expect(metinler(parcali, "15")).toEqual([`Madde 15 bend (a), (c)– ${ESKI}\nBentler.`, "Madde 15 fıkra iki- (Ek : 24/8/2000 -KHK- 619/11 md.) Kira bedelleri artırılır."]);
    const butun = [B1, `Madde 4 – ${kaynak("14/7/1965", 657)}`, "İlk.", `Madde 4 – ${kaynak("31/7/1970", 1327)}`, "İkinci."].join("\n");
    expect(metinler(butun, "4").map((m) => m.split("\n")[1])).toEqual(["İlk.", "İkinci."]);
  });

  test("ortak başlık içindeki her maddenin metnidir; ardından maddenin kendi başlığı geliyorsa o alınır", () => {
    const belge = [TAM, ...maddeler(1, 5), "Madde 6 – 9 – (Mülga: 20/5/1982 - 2675/46 md.)", ...maddeler(10, 11), "Madde 12 ilâ 14 – (Mülga: x)", "Madde 14 – On dördün kendi metni.", ...maddeler(15, 16)].join("\n");
    expect(bulunan(belge, "8")).toMatchObject({ metinler: [{ metin: "Madde 6 – 9 – (Mülga: 20/5/1982 - 2675/46 md.)", ortak: [{ ilk: { sayi: "6" }, son: { sayi: "9" } }] }] });
    expect(bulunan(belge, "13").metinler).toHaveLength(1);
    expect(bulunan(belge, "14").metinler).toMatchObject([{ metin: "Madde 14 – On dördün kendi metni.", ortak: null }]);
  });

  test("I ile İ: harfi harfine olan alınır; yoksa öbür yazım, `yazim` bunu söyler", () => {
    const ikisi = [TAM, "Madde 41 – a", "Madde 41/I – ı.", "Madde 41/İ – i.", "Madde 42 – b"].join("\n");
    expect(metinler(ikisi, "41/I")).toEqual(["Madde 41/I – ı."]);
    const biri = [`${B1} (Madde numaraları: 41/i)`, `Madde 41/i son fıkra – ${ESKI}`, "Eski.", TAM, "Madde 41 – a", "Madde 41/İ – i.", "Madde 42 – b"].join("\n");
    expect(bulunan(biri, "41/I")).toMatchObject({ yazim: { sayi: "41", harf: "İ" }, metinler: [{ metin: "Madde 41/İ – i." }, { metin: `Madde 41/i son fıkra – ${ESKI}\nEski.` }] });
    expect(bulunan(biri, "041/i").yazim).toEqual({ onek: "", sayi: "41", harf: "İ" });
  });
});

describe("mulgaMaddesi: başka maddenin ve başka kanunun metni karışmaz", () => {
  test("numarası kaynakta bozuk madde (818 m.71 ve 171) başka maddenin metni sayılmaz, öncekine de yapışmaz", () => {
    expect(bulunan(M818, "1")).toMatchObject({ metinler: [{ metin: sonMetin(1) }], supheli: false, verilmeyen: [BOZUK_171] });
    expect(metinler(M818, "70")).toEqual([sonMetin(70)]);
    expect(metinler(M818, "170")).toEqual([sonMetin(170)]);
  });

  test("bulunamayan maddenin yerinde numarası bozuk bir başlık varsa o başlık söylenir, metni verilmez", () => {
    expect(mulgaMaddesi(M818, "71")).toEqual({ tur: "bulunamadi", baslikVar: true, yerindeki: DUSUK_71, eksik: [] });
    expect(mulgaMaddesi(M818, "171")).toEqual({ tur: "bulunamadi", baslikVar: true, yerindeki: BOZUK_171, eksik: [] });
    // Önekli maddenin yeri düz sırada değildir: 71. maddenin bozuk başlığı «ek 71»in yerinde sayılmaz (Tur 5 H1).
    for (const no of ["181", "71/A", "999", "ek 71", "geçici 171"]) expect(mulgaMaddesi(M818, no), no).toEqual({ tur: "bulunamadi", baslikVar: true, yerindeki: null, eksik: [] });
  });

  test("son hâlinin numarası kaynakta bozuk madde (765 m.171): eski metinleri verilir, yerindeki bozuk başlık ayrıca söylenir", () => {
    const bozuk = "Madde 1 – (Değişik: 11/6/1936 - 3038/1 md.)";
    const belge = [`${B1} (Madde numaraları: 171)`, `Madde 171 – ${ESKI}`, "171'in eski metni.", TAM, ...maddeler(1, 170), bozuk, "171'in son metni.", ...maddeler(172, 175)].join("\n");
    expect(bulunan(belge, "171")).toMatchObject({ metinler: [{ bolum: B1, metin: `Madde 171 – ${ESKI}\n171'in eski metni.` }], supheli: false, yerindeki: bozuk });
    expect(bulunan(belge, "170").yerindeki).toBeNull();
    // Kendi başlığı hemen ardından geliyorsa bozuk başlık onun yerinde değildir.
    expect(bulunan([TAM, ...maddeler(1, 70), DUSUK_71, ...maddeler(71, 72)].join("\n"), "71").yerindeki).toBeNull();
  });

  // 765: bir bölümün sonunda 5435 sayılı Kanunun kendi maddeleri de «… hükmüdür» parantezi taşır.
  const MUSTAKIL = [
    `${bolum("40", "7/12/1988", 3506)}. (Madde numaraları: 1, 549 ve işlenemeyen 10/6/1949 tarih ve 5435 sayılı Kanunun hükümleri)`,
    `Madde 1 – ${kaynak("1/3/1926", 765)}`,
    "765'in birinci maddesi.",
    `Madde 549 – ${kaynak("10/6/1949", 5435)}`,
    "Beş yüz kırk dokuz.",
    "10/6/1949 TARİHLİ VE 5435 SAYILI KANUNUN MÜSTAKİL HÜKÜMLERİ:",
    `Madde 1 – ${kaynak("21/1/1983", 2790)}`,
    "5435'in birinci maddesi.",
    `Madde 2 – ${kaynak("21/1/1983", 2790)}`,
    "5435'in ikinci maddesi.",
    `${bolum("41", "6/6/1990", 3653)}. (Madde numaraları: 13)`,
    `Madde 13 – ${kaynak("31/5/1957", 6988)}`,
    "On üç.",
  ].join("\n");
  test("«müstakil hükümler» başlığından sonrası başka kanunundur: kanunun kendi maddesi varsa verilmez, yoksa şüpheli verilir; sonraki bölüm yine kanunundur", () => {
    expect(bulunan(MUSTAKIL, "1")).toMatchObject({ supheli: false, metinler: [{ metin: `Madde 1 – ${kaynak("1/3/1926", 765)}\n765'in birinci maddesi.` }], verilmeyen: [`Madde 1 – ${kaynak("21/1/1983", 2790)}`] });
    expect(bulunan(MUSTAKIL, "2")).toMatchObject({ supheli: true, metinler: [{ metin: `Madde 2 – ${kaynak("21/1/1983", 2790)}\n5435'in ikinci maddesi.` }], verilmeyen: [] });
    expect(bulunan(MUSTAKIL, "13").supheli).toBe(false);
  });

  // Gerçek 22 belgede yürütme maddesinden sonra 37 önekli başlık durur, 37'si de başka kanunundur; önlerindeki bölge başlığı başka belgede yazılmamış olabilir.
  test("yürütme maddesinden sonra gelen önekli madde, önünde bölge başlığı olmasa da şüphelidir; parantezinde kaynağı yazan başlık kesindir", () => {
    const belge = [TAM, ...maddeler(1, 3), "Geçici Madde 1 – Kendi hükmü.", "Madde 4 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "Geçici Madde 1 – Başkasının.", "Geçici Madde 2 – Başkasının.", `Ek Madde 5 – ${ESKI}`, "Eski ek."].join("\n");
    expect(bulunan(belge, "geçici 1")).toMatchObject({ supheli: false, metinler: [{ metin: "Geçici Madde 1 – Kendi hükmü." }], verilmeyen: ["Geçici Madde 1 – Başkasının."] });
    expect(["geçici 2", "ek 5"].map((no) => bulunan(belge, no).supheli)).toEqual([true, false]);
  });

  /** Belgenin gerçek künyesi, kısaltılmadan. Geçiş döneminde hangi sürümün uygulandığını yalnız numaralı satırları söyler. */
  const KUNYE_1086 = [
    "(*) BU KANUN 12/1/2011 TARİHLİ VE 6100 SAYILI HUKUK MUHAKEMELERİ KANUNUNUN 450 NCİ MADDESİYLE YÜRÜRLÜKTEN KALDIRILMIŞ OLMAKLA BİRLİKTE AYNI KANUNUN GEÇİCİ 3 ÜNCÜ MADDESİNE GÖRE:",
    "(1) Bölge adliye mahkemelerinin, 26/9/2004 tarihli ve 5235 sayılı Adli Yargı İlk Derece Mahkemeleri ile Bölge Adliye Mahkemelerinin Kuruluş, Görev ve Yetkileri Hakkında Kanunun geçici 2 nci maddesi uyarınca Resmî Gazete’de ilan edilecek göreve başlama tarihine kadar, 1086 sayılı Kanunun temyize ilişkin yürürlükteki hükümlerinin uygulanmasına devam olunur.",
    "(2) Bölge adliye mahkemelerinin göreve başlama tarihinden önce aleyhine temyiz yoluna başvurulmuş olan kararlar hakkında, kesinleşinceye kadar 1086 sayılı Kanunun 26/9/2004 tarihli ve 5236 sayılı Kanunla yapılan değişiklikten önceki 427 ilâ 454 üncü madde hükümlerinin uygulanmasına devam olunur.",
    "(3) Bu Kanunda bölge adliye mahkemelerine görev verilen hallerde bu mahkemelerin göreve başlama tarihine kadar 1086 sayılı Kanunun bu Kanuna aykırı olmayan hükümleri uygulanır.",
    "HUKUK USULÜ MUHAKEMELERİ KANUNU (1)",
    "Kanun Numarası : 1086",
    "Kabul Tarihi : 18/6/1927",
    "Yayımlandığı R.Gazete : Tarih : 2, 3, 4/7/1927 Sayı : 622, 623, 624",
    "Yayımlandığı Düstur : Tertip : 3 Cilt : 8 Sayfa : 760",
  ];
  // 1086: ana metin yürütme maddesiyle biter; sonunda işlenemeyen geçici maddeler, değişiklikten önceki maddeler ve başka kanunların maddeleri durur.
  const M1086 = [
    ...KUNYE_1086,
    ...maddeler(1, 60),
    "Madde 61 – Bu kanunun icrasına Adliye Vekili memurdur.",
    "18/6/1927 TARİHLİ VE 1086 SAYILI ANA KANUNA İŞLENEMEYEN",
    "GEÇİCİ MADDELER:",
    "1. 30/4/1973 tarihli ve 1711 sayılı Kanunun geçici maddesi:",
    "Geçici Madde – Derdest davalar.",
    "5- 26/9/2004 tarihli ve 5236 sayılı Kanun ile yürürlükten kaldırılan veya değiştirilen hükümler: (Madde numaraları 45/ son fıkra, 42 ilâ 43.)",
    "Madde 42 – (Değişik: 16/7/1981 - 2494/23 md.)",
    "Değişiklikten önceki kırk iki.",
    "Madde 43 – Değişiklikten önceki kırk üç.",
    "7- 31/3/2011 tarihli ve 6217 sayılı Kanunun 29 uncu maddesi:",
    "Madde 29 – 6217 sayılı Kanunun kendi maddesi.",
    "1086 SAYILI KANUNDA EK VE DEĞİŞİKLİK YAPAN MEVZUATIN",
    "YÜRÜRLÜKTEN KALDIRDIĞI KANUN VE HÜKÜMLERİ",
  ].join("\n");
  test("bölümü sonda olan belge (1086 m.427): ana metin önce, eski hüküm sonra; ana metnin başlığı künyedeki kaldırma cümlesidir, altındaki numaralı satırlarıyla", () => {
    expect(bulunan(M1086, "42").metinler).toMatchObject([
      { bolum: KUNYE_1086.slice(0, 4).join(" "), metin: sonMetin(42) },
      { bolum: "5- 26/9/2004 tarihli ve 5236 sayılı Kanun ile yürürlükten kaldırılan veya değiştirilen hükümler", metin: "Madde 42 – (Değişik: 16/7/1981 - 2494/23 md.)\nDeğişiklikten önceki kırk iki." },
    ]);
    expect(bulunan(M1086, "29")).toMatchObject({ metinler: [{ metin: sonMetin(29) }], verilmeyen: ["Madde 29 – 6217 sayılı Kanunun kendi maddesi."] });
    // Yürütme maddesinden sonrası onun metni değildir; kaç karakterin ayrıldığı söylenir.
    const ek = "18/6/1927 TARİHLİ VE 1086 SAYILI ANA KANUNA İŞLENEMEYEN\nGEÇİCİ MADDELER:\n1. 30/4/1973 tarihli ve 1711 sayılı Kanunun geçici maddesi:";
    expect(bulunan(M1086, "61").metinler).toMatchObject([{ metin: "Madde 61 – Bu kanunun icrasına Adliye Vekili memurdur.", ayrilan: ek.length, sondaki: [] }]);
    expect(bulunan(M1086, "60").metinler[0]!.ayrilan).toBe(0);
  });

  test("bölümsüz belge (6762, 1412): maddenin tek metni; kaldırma cümlesi yoksa bölümü «belgenin ana metni»dir", () => {
    const belge = ["2751", "SENTETİK TİCARET KANUNU (1) (2)", "Kanun Numarası : 6762", ...maddeler(1, 5)].join("\n");
    expect(bulunan(belge, "3").metinler).toMatchObject([{ bolum: "belgenin ana metni", metin: sonMetin(3) }]);
  });

  test.each<[string, string[], string]>([
    [
      "satır cümlenin ortasıysa üstündeki de alınır (4077, gerçek künye)",
      [
        "7/11/2013 tarihli ve 6502 sayılı Kanunun 86 ncı maddesiyle",
        "yürürlükten kaldırılan kanunun tam metni",
        "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN",
        "Kanun Numarası : 4077",
        "Kabul Tarihi : 23/2/1995",
        "Yayımlandığı R.Gazete : Tarih : 8/3/1995 Sayı : 22221",
        "Yayımlandığı Düstür : Tertip : 5 Cilt : 34 Sayfa :",
      ],
      "7/11/2013 tarihli ve 6502 sayılı Kanunun 86 ncı maddesiyle yürürlükten kaldırılan kanunun tam metni",
    ],
    [
      "cümle üç satıra bölünmüşse hepsi alınır",
      ["SENTETİK KURUM", "7/11/2013 tarihli ve 6502 sayılı Kanunun", "geçici maddesiyle ve seksen altıncı maddesinin birinci fıkrasıyla", "yürürlükten kaldırılan kanunun tam metni"],
      "7/11/2013 tarihli ve 6502 sayılı Kanunun geçici maddesiyle ve seksen altıncı maddesinin birinci fıkrasıyla yürürlükten kaldırılan kanunun tam metni",
    ],
    ["cümlenin başındaki satırın üstü alınmaz (551)", ["725", "*** Bu KHK 22/12/2016 tarihli ve 6769 sayılı Kanunun 191 inci maddesiyle yürürlükten kaldırılmıştır.", "SENTETİK KARARNAME"], "*** Bu KHK 22/12/2016 tarihli ve 6769 sayılı Kanunun 191 inci maddesiyle yürürlükten kaldırılmıştır."],
    ["iki noktadan sonra numaralı satır yoksa yalnız cümle (2499)", ["6/12/2012 tarihli ve 6362 sayılı Kanunun 139 uncu maddesiyle yürürlükten kaldırılan 2499 sayılı Kanunun tam metni:", "SENTETİK KANUN (1)", "(1) Kanunun adına düşülen not."], "6/12/2012 tarihli ve 6362 sayılı Kanunun 139 uncu maddesiyle yürürlükten kaldırılan 2499 sayılı Kanunun tam metni:"],
    ["cümle noktayla bitiyorsa numaralı satır onun değildir", ["Bu Kararname Anayasa’nın 119 uncu maddesi uyarınca kendiliğinden yürürlükten kalkmıştır.", "(1) Sentetik not."], "Bu Kararname Anayasa’nın 119 uncu maddesi uyarınca kendiliğinden yürürlükten kalkmıştır."],
  ])("ana metnin adı künyedeki kaldırma cümlesinin bütünüdür: %s", (_ad, kunye, ad) => {
    expect(bolumler([...kunye, ...maddeler(1, 5)].join("\n"), "3")).toEqual([ad]);
  });

  test("uzun kaldırma cümlesi ve uzun bozuk başlık kısaltılır (818 m.71'in başlığı bütün maddedir)", () => {
    const uzun = "u".repeat(1400);
    const belge = [`Bu KHK 6769 sayılı Kanunla yürürlükten kaldırılmıştır ${uzun}`, ...maddeler(1, 4), `Madde – ${uzun}`, ...maddeler(6, 7)].join("\n");
    expect(bolumler(belge, "3")).toEqual([`Bu KHK 6769 sayılı Kanunla yürürlükten kaldırılmıştır ${"u".repeat(1146)}…`]); // 1.200 karakter
    expect(mulgaMaddesi(belge, "5")).toMatchObject({ yerindeki: `Madde – ${"u".repeat(152)}…` }); // 160 karakter
  });
});

// Tur 3, Z4. Kaynak, bölüm başlığının parantezinde o bölümdeki maddeleri sayar. Bölüm ve madde başlıkları 657, 506, 2004 ve 2709 sayılı kanunların belgelerindendir; metinler sentetiktir.
describe("mulgaMaddesi: bölüm başlığının parantezi", () => {
  const khk = (tarih: string, no: number): string => `(${tarih} tarih ve ${no} sayılı KHK'nin hükmüdür.)`;
  const khkBolumu = (etiket: string, tarih: string, no: number): string => `${etiket} – ${tarih} tarih ve ${no} sayılı KHK ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri`;
  const B41 = khkBolumu("41", "29/11/1984", 243);
  const B43 = khkBolumu("43", "23/1/1987", 269);
  const B47 = khkBolumu("47", "30/12/1987", 306);
  const B50 = bolum("50", "23/6/1988", 328);
  const B51 = khkBolumu("51", "26/6/1988", 333);
  const B52 = khkBolumu("52", "23/12/1988", 351);
  const ASIL = kaynak("14/7/1965", 657);
  /** 657: kanuna işlenemeyen KHK'lerin eski maddeleri de aynı belgede, aynı biçimde durur; metnin kendi parantezi ayırt ettirmez (657'nin kendi m.108'i de bir KHK'nin hükmüdür). */
  const M657 = [
    `${bolum("26", "12/5/1982", 2670)}: (Madde numaraları: 6, 48)`,
    `Madde 6 – ${ASIL}`,
    "657'nin altıncı maddesi.",
    `Madde 48 – ${ASIL}`,
    "Kırk sekiz.",
    `${khkBolumu("36", "4/3/1987", 272)}: (Madde numaraları:`,
    "Ek Geçici 12)",
    "37 – 28/1/1971 tarih ve E. 1970/49 ve K.1971/11 sayılı Anayasa Mahkemesi Kararı ile iptal edilmiş olan hükümlerin metinleri: (Madde numaraları: Ek Madde13)",
    "Ek Madde 13 Bent (C) – (31/7/1970 tarih ve 1327 sayılı Kanunun 93 üncü madde hükmü olup numarası teselsül ettirilmiştir.)",
    "14/7/1965 tarih ve 657 sayılı Devlet Memurları Kanununa İşlenemeyen Kanun ve Kanun Hükmünde Kararnamelerin Yürürlükten Kaldırılmış Hükümleri.",
    `${B41}: (Madde numaraları: 38 ve 39)`,
    `Madde 38 – ${khk("26/6/1984", 241)}`,
    "241'in otuz sekizinci maddesi.",
    `Madde 39 – ${khk("26/6/1984", 241)}`,
    "Makam tazminatı (1984).",
    `${B43}: (Madde numaraları: 39)`,
    `Madde 39 – ${khk("24/12/1986", 265)}`,
    "Makam tazminatı (1986).",
    `${khkBolumu("46", "11/9/1987", 276)}: (Madde numarası: 48, 59.)`,
    `Madde 48 bend (A) alt bend (5) – ${khk("29/11/1984", 243)}`,
    "Kırk sekizin beşinci alt bendi.",
    `${B47}: (Madde numaraları: 213 numaralı maddeden sonra gelen Ek madde, Ek Geçici Madde 8, 281 sayılı KHK'nin 6. md.si)`,
    "Madde 6 fıkra bir – (18/5/1987 – 281 sayılı KHK'nin hükmüdür.)",
    "281'in altıncı maddesi.",
    `${B50}. (Madde numaraları: 39)`,
    "Madde 39, fıkra (a) – (23/1/1987 tarihli ve 269 sayılı KHK'nin hükmüdür.)",
    "Makam tazminatı (1987).",
    `${B51}. (Madde numaraları: 657 sayılı Kanuna işlenemeyen 18/5/1987 tarih ve 281 sayılı KHK hükümleri.)`,
    "Madde 6 fıkra iki – (18/5/1987 tarihli ve 281 sayılı KHK'nin hükmüdür.)",
    "281'in altıncı maddesinin ikinci fıkrası.",
    `${B52}. (Madde numaraları: 36, 77 ek geçici 4, 657 sayılı Kanuna işlenemeyen, 18/5/1987 tarih ve 281 sayılı KHK hükümleri.)`,
    "Madde 36 bölüm (B) bent 3 – (15/5/1975 tarihli ve 1897 sayılı Kanunun hükmüdür.)",
    "Otuz altı.",
    `Madde 77 fıkra bir – ${khk("29/11/1984", 243)}`,
    "Yetmiş yedi.",
    `${bolum("101", "13/2/2011", 6111)}.(Madde Numaraları: 38, 48)`,
    `Madde 38 – ${ASIL}`,
    "657'nin otuz sekizinci maddesi.",
    `Madde 48 – ${khk("29/11/1984", 243)}`,
    "Kırk sekizin son metni.",
  ].join("\n");
  test("mulgaKuskusu: bulunan metinlerin hiçbiri kesin olarak kanunun değilse nedeni söyler; biri kanununsa ya da madde hiç yoksa söylemez", () => {
    const kusku = (metin: string, no: string): string | null => mulgaKuskusu(mulgaMaddesi(metin, no, "657"));
    expect(kusku([TAM, ...maddeler(1, 3), "10/6/1949 TARİHLİ VE 5435 SAYILI KANUNUN MÜSTAKİL HÜKÜMLERİ:", "Ek Madde 2 – Başkasının."].join("\n"), "ek 2")).toBe("madde sırasına oturmuyor ya da başka bir kanunun maddeleri arasında duruyor: istenen madde olmayabilir");
    expect(kusku(M657, "39")).toBe(`yalnız kanuna işlenemeyen başka bir düzenlemenin bölümünde duruyor (${[B50, B43, B41].map((b) => `«${b.split(" ile ")[0]}»`).join("; ")}): istenen madde olmayabilir`);
    expect(kusku(M657, "ek geçici 12")).toBe("bir bölümün listesinde sayılıyor ama başlığı orada bulunamadı («36 – 4/3/1987 tarih ve 272 sayılı KHK»)");
    for (const no of ["38", "6", "99"]) expect(kusku(M657, no), no).toBeNull(); // 38: bir metni 241 sayılı KHK'nin, öbürü 657'nin
  });

  const kimin = (metin: string, no: string, belgeNo?: string): [string, boolean][] => {
    const s = mulgaMaddesi(metin, no, belgeNo);
    return s.tur === "bulundu" ? s.metinler.map((m) => [m.bolum, m.baskasinin]) : [];
  };

  test("«işlenemeyen» hükümlerin bölümlerindeki madde başka düzenlemenindir, metni yine verilir; belgenin tarih sırası kaldığı yeri geçince kanunun maddeleri sürer (657 m.38, m.48)", () => {
    expect(kimin(M657, "38")).toEqual([[bolum("101", "13/2/2011", 6111), false], [B41, true]]);
    expect(kimin(M657, "48").map(([, baska]) => baska)).toEqual([false, false, false]);
  });

  test("onun yerine gelen metin de başka düzenlemenindir (657 m.39: 1988'de kaldırılan metin, bölgedekinin yerine geçen 269 sayılı KHK'nindir)", () => {
    expect(kimin(M657, "39")).toEqual([[B50, true], [B43, true], [B41, true]]);
  });

  test("parantez başka bir düzenlemeyi anıyorsa kanunun sayılmayan maddesi onundur, sayılanlar kanunundur (657 m.6; m.36 ve m.77)", () => {
    expect(kimin(M657, "6")).toEqual([[B51, true], [B47, true], [bolum("26", "12/5/1982", 2670), false]]);
    expect([kimin(M657, "36"), kimin(M657, "77")]).toEqual([[[B52, false]], [[B52, false]]]);
  });

  test("«işlenemeyen» satırının ardından bölüm gelmiyorsa altındaki maddeler başka düzenlemenindir", () => {
    const satir = "14/7/1965 tarih ve 657 sayılı Devlet Memurları Kanununa İşlenemeyen Kanunların Yürürlükten Kaldırılmış Hükümleri.";
    const belge = [`${B1}: (Madde numaraları: 5)`, `Madde 5 – ${ESKI}`, "Beş.", satir, `Madde 6 – ${ESKI}`, "Altı."].join("\n");
    expect([bulunan(belge, "5").supheli, bulunan(belge, "6").supheli]).toEqual([false, true]);
  });

  test("kanunun kendi numarası başka düzenleme değildir; parantezi olmayan bölümde hüküm verilmez", () => {
    const belge = (liste: string): string => [`${B1}${liste}`, `Madde 12 – ${ESKI}`, "On iki."].join("\n");
    expect(kimin(belge(" (Madde numaraları: 5434 sayılı Kanunun 12 nci maddesi)"), "12", "5434")).toEqual([[B1, false]]);
    expect(kimin(belge(" (Madde numaraları: 5434 sayılı Kanunun 12 nci maddesi)"), "12", "657")).toEqual([[B1, true]]);
    expect(kimin(belge(""), "12", "657")).toEqual([[B1, false]]);
  });

  /** Bölümde yalnız 5. maddenin ve `Geçici Madde 19`un başlığı var. */
  const sayan = (liste: string): string => [`${B1}${liste}`, `Madde 5 – ${ESKI}`, "Beş.", `Geçici Madde 19 – ${ESKI}`, "On dokuz.", B2, ...maddeler(1, 60).map((m) => m.replace(" – ", ` – ${ESKI} `))].join("\n");
  test.each<[string, string[], string[]]>([
    [": (Madde numaraları: 5, 7,9 ve 11.)", ["7", "9", "11"], ["5", "8"]],
    [" (Madde numaraları: 5,\n7)", ["7"], ["5"]], // liste alt satırda sürüyor (765)
    [". (5 ila 8 inci maddeler)", ["6", "8"], ["5", "9"]],
    [".(Madde numaraları: 5-8, 10/a)", ["6", "10/A"], ["5", "10"]],
    [": Madde numarası: 7.)", ["7"], []], // açan parantez yazılmamış (657)
    [": (Madde numaraları: 0, 7)", ["7"], []],
    [": (Madde numaraları: 5, 7 Ek 9,11, Geçici 13)", ["7"], ["9", "11", "13"]],
    [": (Madde numaraları: 13 numaralı maddeden sonra gelen Ek Madde)", [], ["13"]],
    [". ((1) sayılı Ek Gösterge Cetveli)", [], ["1"]],
    [".(Madde Numaraları: Sentetik Kanunun 7 ve 8 inci, geçici 20 nci maddeleri hariç diğer tüm maddeleri.)", [], ["7", "8"]], // 506
    [": (Madde numarası: 19.)", [], ["19"]], // kaynak «Geçici» sözünü yazmamış (2709)
    [".\nBu bölümde (7, 9) numaralı bentler değişmiştir.", [], ["7", "9"]], // liste yok
  ])("parantezin saydığı ama bölümde başlığı bulunmayan madde söylenir: %j", (liste, sayilan, sayilmayan) => {
    const eksik = (no: string): unknown => ({ eksik: null, ...mulgaMaddesi(sayan(liste), no) }).eksik;
    for (const no of sayilan) expect(eksik(no), no).toEqual([B1]);
    for (const no of sayilmayan) expect(eksik(no), no).toEqual([]);
  });

  test("hiçbir bölümde metni bulunmayan maddede de onu sayan bölüm söylenir", () => {
    const belge = [`${B1}: (Madde numaraları: 5, 7)`, `Madde 5 – ${ESKI}`, "Beş."].join("\n");
    expect(mulgaMaddesi(belge, "7")).toEqual({ tur: "bulunamadi", baslikVar: true, yerindeki: null, eksik: [B1] });
  });
});

describe("mulgaMaddesi: metnin sonundaki kenar başlığı", () => {
  // 22 belgedeki 7.578 metnin 4.602'si sonraki maddenin kenar başlığıyla bitiyor (818 m.125: «2 – Beş senelik müruru zaman»). Kesin ayırt edilemediği için metinden atılmaz, söylenir.
  const belge = (...son: string[]): string => [TAM, "Madde 1 – Her dava on senelik müruru zamana tabidir.", ...son, "Madde 2 – İki."].join("\n");
  test("noktalanmamış son satırlar sonraki maddenin kenar başlığı olabilir: metinde kalır, ayrıca verilir; sayfa numarası atlanır", () => {
    const s = bulunan(belge("İKİNCİ FASIL", "112-21", "2 – Beş senelik müruru zaman"), "1").metinler[0]!;
    expect(s.sondaki).toEqual(["İKİNCİ FASIL", "2 – Beş senelik müruru zaman"]);
    expect(s.metin.endsWith("2 – Beş senelik müruru zaman")).toBe(true);
    expect(bulunan(belge("Akdin feshinde bildirim:"), "1").metinler[0]!.sondaki).toEqual(["Akdin feshinde bildirim:"]);
  });

  test("noktalanmış son satır, tek satırlık madde ve ardından başlık gelmeyen metin için söylenmez", () => {
    for (const son of ["Son cümle biter.", "b) Son bent;", "c) (Mülga: 1/1/2000-1/1 md.)"]) expect(bulunan(belge("Kenar başlığı gibi satır", son), "1").metinler[0]!.sondaki).toEqual([]);
    expect(bulunan([TAM, "Madde 1 – (Mülga: x)", "Madde 2 – tek satır noktasız", "Madde 3 – x"].join("\n"), "2").metinler[0]!.sondaki).toEqual([]);
    expect(bulunan([TAM, "Madde 1 – Bir.", "Kadro cetveli"].join("\n"), "1").metinler[0]!.sondaki).toEqual([]);
  });

  test("sekizden çok noktasız satır kenar başlığı değil cetveldir", () => {
    const satirlar = (n: number): string[] => Array.from({ length: n }, (_, i) => `Unvan ${i}`);
    expect(bulunan(belge(...satirlar(8)), "1").metinler[0]!.sondaki).toEqual(satirlar(8));
    expect(bulunan(belge(...satirlar(9)), "1").metinler[0]!.sondaki).toEqual([]);
  });

  test("dipnot işareti noktalama sayılmaz (1479 m.24: «… bitiş tarihi(1)»)", () => {
    for (const baslik of ["Sigortalılığın başlangıç ve bitiş tarihi(1)", "Malûllük aylığının hesaplanması: (1)(2)", "İlk tahkikat (*)"]) expect(bulunan(belge(baslik), "1").metinler[0]!.sondaki).toEqual([baslik]);
    for (const cumle of ["Son cümle biter. (1)", "(Mülga: 26/9/2004 – 5236/20 md.) (1)"]) expect(bulunan(belge(cumle), "1").metinler[0]!.sondaki).toEqual([]);
  });

  // Ölçülen kenar başlıkları 120 karakteri geçmiyor; bundan uzun 14 noktasız satırın hepsi maddenin cümlesi (6762 m.619).
  test("uzun satır maddenin cümlesidir", () => {
    const cumle = "Poliçedeki bir kayıt veya poliçenin diğer münderecatından maksadın başka olduğu anlaşılırsa bu madde hükümleri tatbik olunmaz ve poliçe sayılmaz";
    expect(bulunan(belge(cumle), "1").metinler[0]!.sondaki).toEqual([]);
    expect(bulunan(belge(cumle, "2 – Beş senelik müruru zaman"), "1").metinler[0]!.sondaki).toEqual(["2 – Beş senelik müruru zaman"]);
  });

  test("başlık satırında yalnız kaynağı yazan maddenin ilk satırı kendi metnidir (1479 m.24 bend II alt bend b); mülga maddenin metni yoktur", () => {
    const kuyruk = (baslik: string, ...son: string[]): string[] => bulunan([B1, baslik, ...son, `Madde 3 – ${ESKI}`, "Üç."].join("\n"), "2").metinler[0]!.sondaki;
    for (const baslik of [`Madde 2 – ${ESKI}`, `Madde 2 fıkra bir bend II – ${ESKI}`, "Madde 2 – (Değişik: 9/7/1953 - 6123/1 md.) (1)"]) {
      expect(kuyruk(baslik, "Türk asıllı yabancılar hariç, yabancı uyruklular"), baslik).toEqual([]);
      expect(kuyruk(baslik, "Yabancı uyruklular", "Sigortalılığın sonu"), baslik).toEqual(["Sigortalılığın sonu"]);
    }
    for (const baslik of ["Madde 2 – (Mülga: 12/4/1991 - 33/23 md.)", "Madde 2 – (Değişik: 3/12/1951-5844/1 md.; Mülga: 12/4/1991 - 33/23 md.)", "Madde 2 – (İptal: Anayasa Mahkemesinin 28/1/1950 tarihli kararı ile)"]) {
      expect(kuyruk(baslik, "BEŞİNCİ FASIL", "Mehiller"), baslik).toEqual(["BEŞİNCİ FASIL", "Mehiller"]);
    }
  });
});

// Yürürlükteki metinde kaldırılmış madde. Biçimler yerel 1.140 mevzuatın 35.775 düz maddesinde ölçüldü: 2.899'unun başlık satırı yalnız mülga diyen parantezlerden oluşuyor.
describe("yalnizMulga", () => {
  test.each([
    "Madde 26 – (Mülga: 31/5/2006-5510/106 md.)",
    "Madde 1 ilâ 96 – (Mülga: 31/5/2006-5510/106 md.)", // 506 m.26 yürürlükteki metinde bu satırdadır
    "Madde 1-13/E- (Mülga: 22/5/2003/4857/120 md.)\nKıdem tazminatı:", // 1475 m.13
    "Kadro cetvelleri:\nMadde 34 – (Mülga: 2/7/2018 - KHK-703/182 md.)\nTesis edilen sınıflar:[24][25]", // düğüm metni kenar başlığıyla başlar
    "Madde 123 – (Mülga: 13/2/2011 - 6111/117 md.)\nBÖLÜM: 7\nDisiplin\nDisiplin amiri ve disiplin cezaları:",
    "Madde 32 – (Mülga: 30/5/1974 - KHK-12/7 md.; Aynen kabul: 15/5/1975 - 1897/7 md.)",
    "Madde 141 – (Değişik: 3/12/1951-5844/1 md.; Mülga: 12/4/1991 - 33/23 md.)",
    "MADDE 5- (Ek:RG-10/1/2019-30651-CK-27/19 md.) (Mülga:RG-10/6/2020-31151-CK-63/18 md.)",
    "Madde 9 – ( Mülga : 1/1/2000 - 1/1 md.)(1) [12]",
    "Madde 7 – (Yeniden düzenleme: 2/1/2017-KHK-680/1 md.; Mülga: 2/7/2018-KHK-703/5 md.)", // son olay kaldırma
    "MADDE 23- (1) (Mülga: 2/7/2018-KHK-703/25 md.)\n(2) (Mülga: 2/7/2018-KHK-703/25 md.)\n(3) (Mülga: 2/7/2018-KHK-703/25 md.)",
  ])("hükmü kalmamış madde: %s", (madde) => {
    expect(yalnizMulga(madde)).toBe(true);
  });

  test.each([
    "Madde 26 – İşveren kusurluysa Kurumca yapılan giderler ödettirilir.",
    "Madde 22 – (Mülga: 23/12/1972 - KHK-2/5 md.; Yeniden düzenleme: 12/6/1997 4275/1 md.)\nDevlet memurları sendika kurabilir.",
    "Madde 22 – (Mülga: 1/1/2000-1/1 md.) (Başlığı ile Birlikte Yeniden Düzenleme:RG-10/6/2020-31151-CK-63/18 md.)\nYeni kural", // noktasız gövde
    "Madde 119 – (Mülga birinci fıkra: 12/7/2013-6495/24 md.)\nGeçici olarak geri alınmasına da karar verilebilir.",
    "Madde 119 – (Birinci fıkra mülga: 12/7/2013-6495/24 md.)\nİkinci fıkra",
    "MADDE 5- (1) (Mülga: 2/7/2018-KHK-703/87 md.)\n(2) PTT, bu Kanun hükümlerine tabidir.",
    "Madde 8 – (Mülga: 1/1/2000-1/1 md.) Bu hüküm saklıdır.",
    "Madde 8 – Yürürlükten kaldırılan hükümler (Mülga: 1/1/2000-1/1 md.)",
    "Madde 8 – (Değişik: 1/1/2000-1/1 md.)",
    "Madde 8 – (İptal: Anayasa Mahkemesinin 21/7/1994 tarihli kararı ile.)",
    "(Mülga: 1/1/2000-1/1 md.)",
    "",
  ])("hükmü duran madde: %s", (madde) => {
    expect(yalnizMulga(madde)).toBe(false);
  });

  test("1 MB parantezli satır doğrusal sürede işlenir", () => {
    const bas = performance.now();
    for (const satir of ["(Mülga: a) ".repeat(90_000), "(".repeat(1_000_000), `(Mülga: ${"( a) ".repeat(200_000)}`, "(Mülga: a)\n".repeat(90_000)]) yalnizMulga(`Madde 5 – ${satir}`);
    expect(performance.now() - bas).toBeLessThan(5_000);
  });
});

describe("mulgaMaddesi: sınırlar", () => {
  test("geçersiz numara, başlıksız metin ve boyut sınırı ayırt edilir", () => {
    for (const no of ["", "Ek 5/2", "5/ABCD", 5, null]) expect(mulgaMaddesi(M818, no), String(no)).toEqual({ tur: "gecersiz" });
    expect(mulgaMaddesi(null, "5")).toEqual({ tur: "gecersiz" });
    expect(mulgaMaddesi("Yalnız düz yazı.", "5")).toEqual({ tur: "bulunamadi", baslikVar: false, yerindeki: null, eksik: [] });
    expect(mulgaMaddesi("x".repeat(MADDE_METIN_AZAMI_KARAKTER + 1), "5")).toEqual({ tur: "sinir_asildi", sinir: "metin" });
  });

  test.each([
    ["bölüm başlığına benzeyen satırlar", `1 – 1/1/2000 tarih ve ${"iptal değiş ".repeat(40)}\n`, ""],
    ["kısmî başlığa benzeyen satırlar", `Madde 1 fıkra ${"bent ".repeat(60)}\n`, ""],
    ["«müstakil» sözüne benzeyen satırlar", `1 – 1/1/2000 tarihli ve 5 sayılı Kanunun ${"madde ".repeat(40)}\n`, ""],
    ["yinelenen başlıklar", "Madde 1 –\n", ""],
    ["bölüm başlıkları", "1 – 1/1/2000 tarih ve 5 sayılı Kanun ile değişen hükümlerin metinleri\nMadde 1 – a.\n", ""],
    ["uzun künyeden sonra yinelenen kısmî başlıklar", "Madde 1 bent a –\n", "künye\n".repeat(80_000)],
    ["noktasız satırlar", "Madde 1 – (Değişik: 1/1/2000)\n" + "a\n".repeat(200), ""],
  ])("1 MB %s doğrusal sürede işlenir", (_ad, satir, once) => {
    const metin = once + satir.repeat(Math.ceil((1_000_000 - once.length) / satir.length));
    const bas = performance.now();
    for (const no of ["7", "1"]) mulgaMaddesi(metin, no);
    expect(performance.now() - bas).toBeLessThan(5_000);
  });
});
