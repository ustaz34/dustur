// Madde ayıklayıcının kapıya özgü yüzü (src/araclar/madde-ayikla.ts): sonuç alanları, madde dizini, yürütme maddesi ve boyut sınırları. Saf mantık: Node ortamında koşar.
//
// Dönen METNİN kuralları (hangi satır başlıktır, madde nerede biter) Python ikiziyle ortaktır ve iki dilde aynı örneklerle sınanır: `test/kaynak/adaptorler/mevzuat-gov.test.ts` ↔
// `adapters-tr/tests/test_mevzuat_gov.py`. Örnekler gerçek mevzuatın biçimlerinden kısaltılmıştır.

import { describe, expect, test } from "vitest";

import {
  MADDE_AZAMI_ADAY,
  MADDE_AZAMI_BASLIK,
  MADDE_GIRDI_KALIBI,
  maddeAyikla,
  maddeAyiklaDetay,
  maddeBasliklari,
  maddeDizini,
  maddeNoAyni,
  maddeNoCoz,
  maddeNoTam,
  maddeNoYaz,
  sorgudakiMaddeler,
  yurutmeSonu,
  type MaddeBasligi,
  type MaddeNo,
} from "../../src/araclar/madde-ayikla";

const oneksiz = (no: MaddeNo): string => maddeNoYaz({ ...no, onek: "" });
/** `6-11`, `Ek 2`, `Geçici`; sıra dışı olanın sonunda `*`. */
const ad = (b: MaddeBasligi): string =>
  `${b.onek} ${b.araliklar.map((a) => (oneksiz(a.ilk) === oneksiz(a.son) ? oneksiz(a.ilk) : `${oneksiz(a.ilk)}-${oneksiz(a.son)}`)).join("+")}${b.siraDisi ? "*" : ""}`.trim();
const adlar = (metin: string, ciplakSatir = false): string[] => maddeDizini(metin, ciplakSatir).basliklar.map(ad);

function bulunan(metin: string, no: string): Extract<ReturnType<typeof maddeAyiklaDetay>, { tur: "bulundu" }> {
  const s = maddeAyiklaDetay(metin, no);
  if (s.tur !== "bulundu") throw new Error(`m.${no}: ${s.tur}`);
  return s;
}

const YURUTME = "MADDE 3- (1) Bu Kanun hükümlerini Bakanlar Kurulu yürütür.";

describe("maddeAyiklaDetay: bulunan maddenin künyesi", () => {
  test("birebir: yalnız I/İ yazımı ayrılan madde bulunur ama harfi harfine değildir; bulunan başlık verilir", () => {
    // 5395: kanunda yalnız 41/İ var, 41/I istenince o döner.
    const metin = "MADDE 41/H- h\nMADDE 41/İ- i\nMADDE 42- x";
    expect(bulunan(metin, "41/I")).toMatchObject({ metin: "MADDE 41/İ- i", birebir: false, ortak: false, siraDisi: false, ayrilan: 0, baslik: { onek: "", araliklar: [{ ilk: { sayi: "41", harf: "İ" } }] } });
    expect(bulunan(metin, "41/İ").birebir).toBe(true);
    expect(bulunan(metin, "041/i").birebir).toBe(true); // yazım farkı (baştaki sıfır, küçük harf) numarayı değiştirmez
    // 2004 m.150/ı: İ eşi yok, kanundaki yazım da ı/I'dır.
    expect(bulunan("MADDE 150/ı- a\nMADDE 151- b", "150/I").birebir).toBe(true);
  });

  test("ortak: birden çok maddenin ortak başlığı; içindeki numara birebirdir, aralık başlıktan okunur", () => {
    const metin = "Madde 5- a\nMadde 6 ilâ 11 – (Mülga: x)\nMadde 12- b";
    expect(bulunan(metin, "8")).toMatchObject({ ortak: true, birebir: true, baslik: { araliklar: [{ ilk: { sayi: "6", harf: "" }, son: { sayi: "11", harf: "" } }] } });
    expect(bulunan(metin, "5").ortak).toBe(false);
    // Ortak başlığın hemen ardındaki açık başlık maddenin kendisidir.
    expect(bulunan("Madde 1 ilâ 13 - (x)\nMadde 13- a", "13")).toMatchObject({ metin: "Madde 13- a", ortak: false });
  });

  test("siraDisi: metnin içindeki ya da sonundaki yabancı madde; kanunun kendi maddeleri değil", () => {
    // İçeride alıntı: 24'ten sonra gelen 69, kanunun kendi 25 ve 26'sını sıra dışı yapmaz.
    const alinti = `${Array.from({ length: 24 }, (_, i) => `MADDE ${i + 1}- a`).join("\n")}\nMADDE 69- alıntı\nMADDE 25- b\nMADDE 26- c`;
    expect(bulunan(alinti, "69").siraDisi).toBe(true);
    for (const no of ["1", "24", "25", "26"]) expect(bulunan(alinti, no).siraDisi, no).toBe(false);
    // Giriş cümlesinin ardından gelen m.9, m.8'i olmayan kanunun kendi maddesidir (Y6).
    const atlayan = "MADDE 7- 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 9- c\nMADDE 10- d";
    expect(adlar(atlayan)).toEqual(["7", "9", "10"]);
    // Çok maddeli alıntı: kanunun sırası yürütme maddesiyle biter; ondan büyük ya da onunla aynı numaralı alıntı yerini alamaz (Z2).
    const eklenen = "MADDE 7- Aynı Kanuna aşağıdaki maddeler eklenmiştir.\nMADDE 20- x";
    expect(adlar(`${eklenen}\nMADDE 21- y\nMADDE 22- z\n${YURUTME.replace("3", "8")}`)).toEqual(["7", "21*", "22*", "8"]);
    expect(adlar(`${eklenen}\nMADDE 8- y\n${YURUTME.replace("3", "8")}`)).toEqual(["7", "8*", "8"]);
    // Sona eklenen başka düzenlemenin maddesi: yürütme maddesinden sonra kanunu yalnız HEMEN sonraki numara sürdürür; işlenemeyen hükmün numarası yakın da olabilir (893: Tüzük 48807'nin sonu).
    const baslik = "4875 SAYILI KANUNUN HÜKMÜDÜR:";
    for (const no of ["5", "13", "893"]) {
      const ekli = `MADDE 1- a\nMADDE 2- b\n${YURUTME}\n${baslik}\nMADDE ${no}- c`;
      expect(bulunan(ekli, no).siraDisi, no).toBe(true);
      expect(bulunan(ekli, "3"), no).toMatchObject({ metin: YURUTME, siraDisi: false, ayrilan: baslik.length });
    }
  });

  test("ayrilan: yürütme maddesinden sonra gelen cetvelin karakter sayısı; öbür maddelerde 0", () => {
    const cetvel = "(1) SAYILI LİSTE\nKadro   Adet";
    const metin = `MADDE 2- b\n${YURUTME}\n\n${cetvel}\n\n`;
    expect(bulunan(metin, "3")).toMatchObject({ metin: YURUTME, ayrilan: cetvel.length, siraDisi: false });
    expect(bulunan(metin, "2").ayrilan).toBe(0);
    expect(bulunan(`MADDE 2- b\n${YURUTME}\n \n`, "3").ayrilan).toBe(0); // yalnız boşluk
    // Cetvelden sonra gelen «işlenemeyen» geçici madde ayrı başlıktır, sayıya girmez.
    expect(bulunan(`${metin}Geçici Madde 1 – uzun metin`, "3").ayrilan).toBe(cetvel.length);
  });
});

describe("önekli madde numarası: tek kanonik yazım", () => {
  test.each([
    ["ek 4", "ek 4"],
    ["Ek Madde 4", "ek 4"],
    ["EK MADDE 4", "ek 4"],
    ["ek md. 4", "ek 4"],
    ["geçici 3", "geçici 3"],
    ["Geçici Madde 3", "geçici 3"],
    ["GEÇİCİ MADDE 3", "geçici 3"],
    ["GEÇICI MADDE 3", "geçici 3"],
    ["geçici m. 3", "geçici 3"],
    ["geçici m.3", "geçici 3"],
    ["gecici 3", "geçici 3"],
    ["geç. 3", "geçici 3"],
    [" Geçici  03/a ", "geçici 3/A"],
    ["mük. 257", "mükerrer 257"],
    ["mük. m. 257", "mükerrer 257"],
    ["Mükerrer Madde 20/B", "mükerrer 20/B"],
    ["257 mükerrer", "mükerrer 257"],
    ["20/b mük.", "mükerrer 20/B"],
    ["Muvakkat Madde 1", "muvakkat 1"],
    ["Ek Geçici Madde 1", "ek geçici 1"],
    ["ek geç. 1", "ek geçici 1"],
    ["5", "5"],
    [" 05-a ", "5/A"],
    ["53/Ç", "53/Ç"],
  ])("«%s» → «%s»", (girdi, kanonik) => {
    const no = maddeNoCoz(girdi);
    expect(no === null ? null : maddeNoYaz(no)).toBe(kanonik);
    expect(maddeNoCoz(kanonik)).toEqual(no); // kanonik yazım da kendisini verir
    expect(MADDE_GIRDI_KALIBI.test(girdi.trim())).toBe(true); // araç şemasındaki kalıp kabul edilen her yazımı geçirir
  });

  test("aralık, liste, fıkra eki, sırası ters ya da tanınmayan önek kabul edilmez", () => {
    const red = ["ek 4/2", "geçici 3-5", "geçici 3, 4", "geçici 3 ve 4", "geçici", "ek", "geçici 0", "3 geçici", "4 ek", "geçici3", "ek4", "geçici ek 1", "geçici geçici 1", "mükerrer 257 mükerrer", "ek mükerrer 1"];
    red.push("Madde 5", "m. 5", "geçici 3.", "ek 4 1", "fıkra 3", "geçici fıkra 3", "ek-m4", "tek 5", "peki 5", "5 mükerrer madde", "madde ek 4");
    expect(red.filter((s) => maddeNoCoz(s) !== null)).toEqual([]);
  });

  test("düz madde ile önekli madde hiçbir karşılaştırmada aynı değildir; muvakkat eski yazımdır, geçici ile gevşek eştir", () => {
    const [duz, ek, gecici, muvakkat, mukerrer] = ["3", "ek 3", "geçici 3", "muvakkat 3", "mükerrer 3"].map((s) => maddeNoCoz(s)!) as [MaddeNo, MaddeNo, MaddeNo, MaddeNo, MaddeNo];
    const hepsi = [duz, ek, gecici, muvakkat, mukerrer];
    for (const [i, a] of hepsi.entries()) for (const [j, b] of hepsi.entries()) expect(maddeNoTam(a, b), `${i}/${j}`).toBe(i === j);
    for (const b of [ek, gecici, muvakkat, mukerrer]) expect([maddeNoAyni(duz, b), maddeNoAyni(b, duz)]).toEqual([false, false]);
    expect([maddeNoAyni(gecici, muvakkat), maddeNoAyni(muvakkat, gecici), maddeNoAyni(ek, gecici), maddeNoAyni(gecici, maddeNoCoz("muvakkat 4")!)]).toEqual([true, true, false, false]);
  });
});

describe("önekli maddeyi ayıklama", () => {
  const KANUN = `MADDE 1- a\nMükerrer Madde 1- mük\nMADDE 2- b\nEk Madde 1- ek bir\nEk Madde 2- (Ek: 1/1/2020-1/1 md.) ek iki\nGeçici Madde 1- g bir\nGEÇİCİ MADDE 3 – (Mülga: x)\n${YURUTME}`;

  test("her madde kendi adıyla gelir; düz istenince önekli, önekli istenince düz madde dönmez", () => {
    expect(["1", "mükerrer 1", "ek 1", "ek 2", "geçici 1", "geçici 3"].map((no) => maddeAyikla(KANUN, no))).toEqual([
      "MADDE 1- a",
      "Mükerrer Madde 1- mük",
      "Ek Madde 1- ek bir",
      "Ek Madde 2- (Ek: 1/1/2020-1/1 md.) ek iki",
      "Geçici Madde 1- g bir",
      "GEÇİCİ MADDE 3 – (Mülga: x)",
    ]);
    expect(maddeAyikla(KANUN, "3")).toBe(YURUTME);
    for (const no of ["ek 3", "mükerrer 2", "geçici 2", "muvakkat 2", "ek geçici 1"]) expect(maddeAyiklaDetay(KANUN, no), no).toEqual({ tur: "bulunamadi" });
    expect(maddeAyiklaDetay("Ek Madde 7- x\nGeçici Madde 8- y", "7")).toEqual({ tur: "bulunamadi" });
    expect(bulunan(KANUN, "geçici 1")).toMatchObject({ birebir: true, siraDisi: false, oburleri: 0, belirsiz: false, oburYazim: null, baslik: { onek: "Geçici", araliklar: [{ ilk: { onek: "geçici", sayi: "1", harf: "" } }] } });
  });

  test("ortak başlık önekli maddede de içindeki her maddeyi verir; hemen ardındaki açık başlık maddenin kendisidir", () => {
    const metin = "MADDE 1- a\nGeçici Madde 1 ilâ 5 – (Mülga: x)\nGeçici Madde 5- kendi\nGeçici Madde 6- z";
    expect(bulunan(metin, "geçici 3")).toMatchObject({ metin: "Geçici Madde 1 ilâ 5 – (Mülga: x)", ortak: true, oburleri: 0 });
    expect(bulunan(metin, "geçici 5")).toMatchObject({ metin: "Geçici Madde 5- kendi", ortak: false, oburleri: 0, belirsiz: false });
    expect(maddeAyiklaDetay(metin, "3")).toEqual({ tur: "bulunamadi" }); // aralık düz maddeyi kapsamaz
  });

  test("başka kanuna eklenen, alıntılanmış önekli madde kanunun maddesi değildir; ardından gelen kendi maddesi bulunur", () => {
    // Numara iki düz maddenin arasına düşer (3 < 4 < 5): kanunun atladığı bir madde sanılabilirdi.
    const metin = (giris: string, alinti: string): string => `MADDE 1- a\nMADDE 3- 2547 sayılı Kanuna aşağıdaki ${giris}\n${alinti}\nGeçici Madde 1- kendi\nMADDE 5- Bu Kanunu Bakanlar Kurulu yürütür.`;
    for (const [giris, alinti, no] of [
      ["geçici madde eklenmiştir.", "GEÇİCİ MADDE 4- alıntı", "geçici 4"],
      ["ek madde eklenmiştir.", "EK MADDE 4- alıntı", "ek 4"],
      ["ek madde eklenmiştir.", "“Ek Madde 4- alıntı”", "ek 4"],
    ] as const) {
      expect(maddeAyiklaDetay(metin(giris, alinti), no), no).toEqual({ tur: "bulunamadi" });
      expect(maddeAyikla(metin(giris, alinti), "geçici 1"), no).toBe("Geçici Madde 1- kendi");
    }
  });

  test("muvakkat: kanunda yalnız biri varsa iki yazım da onu bulur; ikisi de varsa yazımı birebir tutan, öbürü söylenir", () => {
    const eski = `MADDE 1- a\nMuvakkat Madde 1- m\n${YURUTME}`;
    expect(bulunan(eski, "geçici 1")).toMatchObject({ metin: "Muvakkat Madde 1- m", birebir: false, oburYazim: null, belirsiz: false });
    expect(bulunan(eski, "muvakkat 1")).toMatchObject({ metin: "Muvakkat Madde 1- m", birebir: true, oburYazim: null });
    expect(bulunan(`MADDE 1- a\nGeçici Madde 1- g\n${YURUTME}`, "muvakkat 1")).toMatchObject({ metin: "Geçici Madde 1- g", birebir: false });
    const ikisi = `MADDE 1- a\nMuvakkat Madde 1- m\nGeçici Madde 1- g\n${YURUTME}`;
    expect(bulunan(ikisi, "geçici 1")).toMatchObject({ metin: "Geçici Madde 1- g", birebir: true, oburYazim: { onek: "muvakkat", sayi: "1", harf: "" }, oburleri: 0, belirsiz: false });
    expect(bulunan(ikisi, "muvakkat 1")).toMatchObject({ metin: "Muvakkat Madde 1- m", birebir: true, oburYazim: { onek: "geçici", sayi: "1", harf: "" }, oburleri: 0, belirsiz: false });
  });

  test("yinelenen önekli numara: kanunun yürütme maddesinden önceki tek başlık onundur, öbürleri sayılır", () => {
    const ekli = `MADDE 1- a\nGeçici Madde 1- kendi\n${YURUTME}\nİŞLENEMEYEN HÜKÜMLER\nGeçici Madde 1- başka kanunun\nGeçici Madde 1- bir başkasının`;
    expect(bulunan(ekli, "geçici 1")).toMatchObject({ metin: "Geçici Madde 1- kendi", oburleri: 2, belirsiz: false, siraDisi: false });
  });

  test("yeri ayırt etmiyorsa ilk başlık döner ve belirsizdir: kendi bölümünde iki tane, yürütme maddesi yok, hepsi sonra", () => {
    expect(bulunan(`MADDE 1- a\nGeçici Madde 1- ilk\nGeçici Madde 1- ikinci\n${YURUTME}`, "geçici 1")).toMatchObject({ metin: "Geçici Madde 1- ilk", oburleri: 1, belirsiz: true, siraDisi: false });
    expect(bulunan("MADDE 1- a\nGeçici Madde 1- ilk\nGeçici Madde 1- ikinci", "geçici 1")).toMatchObject({ metin: "Geçici Madde 1- ilk", oburleri: 1, belirsiz: true, siraDisi: false });
    expect(bulunan(`MADDE 1- a\n${YURUTME}\nGeçici Madde 1- ilk\nGeçici Madde 1- ikinci`, "geçici 1")).toMatchObject({ metin: "Geçici Madde 1- ilk", oburleri: 1, belirsiz: true, siraDisi: true });
  });

  test("yürütme maddesinden sonra gelen tek önekli madde sıra dışıdır: başka bir düzenlemenin olabilir", () => {
    expect(bulunan(`MADDE 1- a\n${YURUTME}\nGeçici Madde 4- x`, "geçici 4")).toMatchObject({ metin: "Geçici Madde 4- x", siraDisi: true, oburleri: 0, belirsiz: false });
  });
});

describe("maddeDizini", () => {
  test("başlıklar metin sırasıyla; kanunSonu yürütme cümlesinin bittiği yer", () => {
    const metin = `Geçici\nMADDE 1- a\nEk Madde 1- b\nMadde 2 ilâ 2/C – (x)\n${YURUTME}[5]\nCETVEL\nGeçici Madde – c`;
    const d = maddeDizini(metin);
    expect(d.basliklar.map(ad)).toEqual(["1", "Ek 1", "2-2/C", "3", "Geçici"]);
    expect(metin.slice(0, d.kanunSonu!).endsWith("yürütür.[5]")).toBe(true); // dipnot imi cümlenindir
    expect(d.taramaSonu).toBeNull();
    expect(maddeDizini("MADDE 1- a\nMADDE 2- b").kanunSonu).toBeNull();
    expect(maddeBasliklari(metin)!.map(ad)).toEqual(d.basliklar.map(ad));
  });

  test("yürütme maddesinden sonra kanunun sırası sürüyorsa kanun bitmemiştir (66 sayılı Kanun m.11 → m.12)", () => {
    const metin = "Madde 11 – İşbu kanunun icrayı ahkamına Büyük Millet Meclisi memurdur.\nYürürlük\nMadde 12 – İşbu kanun tarihi neşrinden itibaren mer'idir.";
    expect(maddeDizini(metin).kanunSonu).toBeNull();
    expect(adlar(metin)).toEqual(["11", "12"]);
  });

  test("kanun bittikten sonra tiresiz satır başlık değildir: değişiklik cetvelinin hücresi", () => {
    // 506, 1219, 3520: `Madde 4` satırı sırası gelen numaradır ve ardından metin gelir; cetvel hücresi denetimi tek başına yetmez.
    const metin = `MADDE 1- a\nMADDE 2- b\n${YURUTME}\nMadde 4\n1/1/1985\nGeçici Madde 3\n11/9/2014\nEk Madde 1 – işlenemeyen hüküm`;
    expect(adlar(metin)).toEqual(["1", "2", "3", "Ek 1"]);
    expect(adlar(metin, true)).toEqual(["1", "2", "3", "Ek 1"]);
    expect(maddeAyiklaDetay(metin, "4").tur).toBe("bulunamadi");
  });

  test("içindekiler listesi dizinde yoktur; tiresiz kanunun alıntıladığı «Madde 1 –» sıra dışıdır (M6, Y1)", () => {
    const metin = "İÇİNDEKİLER\nMadde 1 Amaç\nMadde 2 Kapsam\nMadde 3 Yürütme\nMADDE 1- a\nMADDE 2- b\nMADDE 3- c";
    expect(adlar(metin)).toEqual(["1", "2", "3"]);
    expect(bulunan(metin, "2")).toMatchObject({ metin: "MADDE 2- b", siraDisi: false });
    const alintili = "Madde 1\na.\nMadde 2\nb.\nMadde 3\nŞu hüküm uygulanır:\nMadde 1 – yabancı\nMadde 4\nd.";
    expect(adlar(alintili)).toEqual(["1", "2", "3", "1*", "4"]);
    // Kanun bittikten sonra gelen de yabancıdır.
    const ekli = "Madde 1\na\nMadde 2\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.\nMADDE 1- yabancı";
    expect(bulunan(ekli, "1")).toMatchObject({ metin: "Madde 1\na", siraDisi: false });
    expect(adlar(ekli)).toEqual(["1", "2", "1*"]);
    // Yürütme maddesi olmayan tiresiz metne eklenmiş bütün bir kanun, metnin gövdesi sayılmaz (Z1).
    expect(adlar("Madde 1\na.\nMadde 2\nb.\nMadde 3\nc.\nMadde 1 – x\nMadde 2 – y\nMadde 3 – z")).toEqual(["1", "2", "3", "1*", "2*", "3*"]);
  });

  test("başlık sınırı: sınıra kadarki maddeler verilir, taramanın bittiği yer bildirilir", () => {
    const metin = "MADDE 7- x\n".repeat(MADDE_AZAMI_BASLIK + 5);
    const d = maddeDizini(metin);
    expect(d.basliklar).toHaveLength(MADDE_AZAMI_BASLIK);
    expect(d.taramaSonu).toBe(MADDE_AZAMI_BASLIK * "MADDE 7- x\n".length);
    expect(maddeBasliklari(metin)).toBeNull(); // eksik liste «bütün maddeler» diye sunulmaz
  });
});

describe("yurutmeSonu", () => {
  const sonu = (metin: string): string | null => {
    const s = yurutmeSonu(metin);
    return s === null ? null : metin.slice(s);
  };

  test.each([
    "MADDE 14 - (1) Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", // 5651
    "Madde 239 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.",
    "Madde 210 – Bu Kanunun tüzüklere ait hükümlerini Bakanlar Kurulu, diğer hükümlerini Milli Savunma, İçişleri ve Maliye Bakanları yürütür.", // 926
    "Madde 33 – Bu kanunu Bakanlar Kurulu yürütür.", // 488
    "Madde 65 – Bu Kanun Hükmünde Kararnameyi Bakanlar Kurulu yürütür.", // KHK 233
    "MADDE 17 – (1) Bu Cumhurbaşkanlığı Kararnamesi hükümlerini Cumhurbaşkanı yürütür.",
    "MADDE 9 – Bu Cumhurbaşkanlığı Kararnamesini Cumhurbaşkanı yürütür.",
    "Madde 47 – Bu Tüzük'ün hükümlerini Maliye Bakanı yürütür.",
    "MADDE 30 – (1) Bu Yönetmelik hükümlerini Tarım ve Orman Bakanı yürütür.",
    "Madde 64 – Bu kanunun hükümlerini icraya İcra Vekilleri Heyeti memurdur.", // 7201
    "Madde 82 –Bu kanun hükümlerinin icrasına Sıhhiye ve Adliye Vekilleri memurdur.", // 1219
    "Madde 40 – Bu kanun hükümlerini Adliye, Dahiliye, Maliye Bakanları yerine getirir.", // 2644
    "Madde 41 – (Değişik: 19/4/1983 - KHK - 66/11 md.)\nBu Kanun hükümlerini Bakanlar Kurulu yürütür.", // 6235
    "Madde 30\nBu Kanun hükümlerini Bakanlar Kurulu yürütür", // tiresiz başlık, noktasız cümle
    "MADDE 28- (1) Bu Kanunun;\na) 26 ncı maddesini Türkiye Büyük Millet Meclisi Başkanı,\nb) Diğer hükümlerini Bakanlar Kurulu,\nyürütür.", // 7143
    "Madde 30 – Bu Kanun Hükmünde Kararname hükümlerini Bakanlar Kurulu yürütür.[5] [6]", // dipnot imi cümlenindir
    "Madde 110 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.4", // 2876: köşeli ayracı düşmüş dipnot
    "MADDE 32- (1) Bu Yönetmelik hükümlerini Cumhurbaşkanı yürütür.(1)", // 2014/6459: yönetmelikte dipnot imi yuvarlak ayraçlıdır
    "MADDE 28- (1) Bu Yönetmeliğin;\na) 26 ncı maddesini Bakan,\nb) Diğer hükümlerini Cumhurbaşkanı,\nyürütür. (3) (12)",
  ])("yürütme cümlesinin sonu [%s]", (madde) => {
    expect(sonu(madde)).toBe("");
    expect(sonu(`${madde}\n(1) SAYILI LİSTE\nx`)).toBe("\n(1) SAYILI LİSTE\nx");
  });

  test.each([
    "Madde 5 – Bu Kanun kapsamındaki görevleri Bakanlık yürütür.", // yürütülen, kanunun kendisi değil
    "Madde 5 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür. Ancak istisnalar saklıdır.",
    "Madde 5 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür. (2) İstisnalar saklıdır.", // im değil, ikinci fıkra
    "Madde 5 – Kurul, bu Kanun hükümlerini yürütür.",
    "MADDE 3- (1) Bu Karar hükümlerini Cumhurbaşkanı yürütür.", // kararın ekindeki yönetmelik bu maddeden SONRA başlar
    "Madde 5 – Bu Kanunun;\na) 1 inci maddesi yayımı tarihinde,\nyürürlüğe girer.",
    "Geçici Madde 1 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.",
    "Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", // başlık yok
    "MADDE 5- ",
    "",
  ])("yürütme maddesi değil [%s]", (madde) => {
    expect(yurutmeSonu(`${madde}\nCETVEL`)).toBeNull();
  });

  test("verilen aralıkta çalışır: ofset ve bitiş", () => {
    const metin = `MADDE 2- b\n${YURUTME}\nCETVEL\nGeçici Madde 1- c`;
    const bas = metin.indexOf("MADDE 3");
    expect(yurutmeSonu(metin, bas, metin.indexOf("Geçici"))).toBe(bas + YURUTME.length);
    expect(yurutmeSonu(metin)).toBeNull(); // ilk madde yürütme maddesi değil
  });
});

describe("sorgudakiMaddeler", () => {
  test.each([
    ["madde 6", ["6"], ""],
    ["Madde 6 işçi", ["6"], "işçi"],
    ["işçi m.6", ["6"], "işçi"],
    ["md. 41", ["41"], ""],
    ["6. madde", ["6"], ""],
    ["6'ncı maddesi", ["6"], ""],
    ["7 NCİ MADDE", ["7"], ""],
    ["madde 6/A", ["6/A"], ""],
    ["madde 6, 7 ve 13", ["6", "7", "13"], ""],
    ["madde 6 ve 6", ["6"], ""],
    ["geçici madde 2", ["geçici 2"], ""],
    ["GEÇİCİ MADDE 2", ["geçici 2"], ""],
    ["ek 3. madde", ["ek 3"], ""],
    ["ek protokol madde 5", ["5"], "ek protokol"],
    ["madde 6/1", ["6"], ""], // fıkra
    ["1/80 sayılı karar madde 6", ["6"], "1/80 sayılı karar"],
    ["madde 6 ve 1/80 sayılı karar", ["6"], "ve 1/80 sayılı karar"],
    ["1/80 sayılı karar", [], "1/80 sayılı karar"],
    ["30 madde", [], "30 madde"],
    ["madde 1995", [], "madde 1995"],
    ["6 m genişlik", [], "6 m genişlik"],
    ["hammadde 6", [], "hammadde 6"],
    ["madde", [], "madde"],
  ] as const)("«%s»", (sorgu, maddeler, kalan) => {
    const s = sorgudakiMaddeler(sorgu);
    expect([s.maddeler.map(maddeNoYaz), s.kalan]).toEqual([maddeler, kalan]);
  });

  test("en çok beş madde; uzun sorguda süre kısadır", () => {
    expect(sorgudakiMaddeler("madde 1, 2, 3, 4, 5, 6, 7").maddeler).toHaveLength(5);
    const bas = performance.now();
    for (const birim of ["madde ", "1 ", "madde 1, ", "ek ", "1'"]) sorgudakiMaddeler(birim.repeat(5_000));
    expect(performance.now() - bas).toBeLessThan(2_000);
  });
});

describe("boyut sınırları", () => {
  test("aday sınırı: başlık olmayan «Madde» satırlarıyla dolu metinde yarım tarama «yok» sayılmaz", () => {
    const aday = "Madde kenar başlığı\n";
    const tam = `MADDE 1- a\n${aday.repeat(MADDE_AZAMI_ADAY - 1)}`;
    expect(maddeAyiklaDetay(tam, "2")).toEqual({ tur: "bulunamadi" }); // tam sınırda tarama tamamlanır
    expect(maddeAyiklaDetay(tam + aday, "2")).toEqual({ tur: "sinir_asildi", sinir: "baslik" });
    expect(maddeAyiklaDetay(tam + aday, "1")).toEqual({ tur: "sinir_asildi", sinir: "baslik" }); // maddenin nerede bittiği bilinmiyor
    expect(maddeBasliklari(tam + aday)).toBeNull();
  });
});
