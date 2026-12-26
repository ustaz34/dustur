// Uyuşmazlık Mahkemesi kararı → verilen bölümler, gerçek sözlükle (`src/kaynak/karar-sozluk.json`). Bütün adlar, numaralar ve olaylar UYDURMADIR.

import { describe, expect, test } from "vitest";

import { karariSuz } from "../../src/kaynak/karar-suzgeci";
import { uyusmazlikBolumleri, uyusmazlikMetni } from "../../src/kaynak/uyusmazlik-karari";

/** 2020 sonrası kararların düzeni; sayfa başlığı ikinci sayfada yinelenir. */
const YENI = [
  "T.C.", "UYUŞMAZLIK MAHKEMESİ", "HUKUK BÖLÜMÜ", "ESAS NO : 2026/8510", "KARAR NO : 2026/8478", "KARAR TR : 03/02/2026",
  "ÖZET : Trafik kazasından doğan tazminat davasının", "ADLİ YARGI YERİNDE çözümlenmesi gerektiği hk.",
  "K A R A R",
  "Davacı : Uydurmaad Örneksoy", "Vekili : Av. Düzmece Denemeli", "Davalı : Hayalkent Belediye Başkanlığı",
  "I. DAVA KONUSU OLAY",
  "1. Davacı Uydurmaad ÖRNEKSOY vekili, kaza nedeniyle manevi tazminat istemiyle dava açmıştır.",
  "1", "ESAS NO : 2026/8510", "KARAR NO : 2026/8478",
  "2. Hayalkent 3. Asliye Hukuk Mahkemesi, davanın görev yönünden reddine karar vermiştir.",
  "II. İNCELEME VE GEREKÇE", "A. İlk İnceleme",
  "3. Uyuşmazlık Mahkemesinin Kurgu BAŞKANOĞLU’nun Başkanlığında, Üyeler Hayali ÜYEGİL, Yalancı",
  "SÖZDE’nin katılımlarıyla yapılan 03/02/2026 tarihli toplantısında; başvurunun yönteme uygun olduğu anlaşılmıştır.",
  "B. Esasın İncelenmesi",
  "4. Raportör-Hâkim Temsili RAPORCU’nun raporu ile dosyadaki belgeler okunduktan, ilgili savcıların",
  "açıklamaları dinlendikten sonra GEREĞİ GÖRÜŞÜLÜP DÜŞÜNÜLDÜ:",
  "5. 2918 sayılı Kanun’un 110. maddesi uyarınca davanın çözümünde adli yargı görevlidir.",
  "III. HÜKÜM", "Açıklanan nedenlerle;", "Davanın çözümünde ADLİ YARGININ GÖREVLİ OLDUĞUNA,",
  "03/02/2026 tarihinde, Üye Yalancı SÖZDE’nin KARŞI OYU ve OY ÇOKLUĞU İLE KESİN OLARAK karar verildi.",
  "Başkan Üye Üye", "Kurgu BAŞKANOĞLU Hayali ÜYEGİL Yalancı SÖZDE",
  "KARŞI OY", "Davanın çözümünde idari yargı görevlidir. SONUÇ: karara katılmıyorum.", "Üye", "Yalancı SÖZDE",
];
/** 2020 öncesi düzen: harfleri aralıklı başlıklar, heyet «Başkan»la başlar. */
const ESKI = [
  "ÖZET : Örnek özet.", "K A R A R", "Davacı : U. Ö.",
  "O L A Y : Davacı, emekli aylığının kesilmesi işleminin iptali istemiyle dava açmıştır.",
  "İNCELEME VE GEREKÇE :",
  "Uyuşmazlık Mahkemesi’nin, Başkan Kurgu BAŞKANOĞLU, Üyeler: Hayali ÜYEGİL’in Katılımlarıyla yapılan 04.03.2002 günlü toplantısında;",
  "I-İLK İNCELEME : Görev uyuşmazlığının esasının incelenmesine karar verildi.",
  "II-ESASIN İNCELENMESİ : İşlem idari niteliktedir.",
  "S O N U Ç : İdari yargının görevli olduğuna, 04.03.2002 gününde OYBİRLİĞİ İLE KESİN OLARAK karar verildi.",
  "Başkan", "Kurgu", "BAŞKANOĞLU", "Üye", "Hayali ÜYEGİL",
];
const ADLAR = /uydurmaad|örneksoy|düzmece|denemeli|hayalkent|kurgu|başkanoğlu|hayali|üyegil|yalancı|sözde|temsili|raporcu/iu;
const bol = (s: readonly string[]): Record<string, string> => Object.fromEntries(uyusmazlikBolumleri(s.join("\n")));

describe("bölümler", () => {
  test("yeni düzen: özet, olay, gerekçe ve sonuç; hiçbir ad, taraf satırı, heyet ya da imza yok", () => {
    const metin = uyusmazlikMetni(YENI.join("\n"));
    expect([...metin.matchAll(/^## (.*)$/gm)].map((m) => m[1])).toEqual(["Özet", "Olay", "İnceleme ve gerekçe", "Sonuç"]);
    expect(metin).not.toMatch(ADLAR);
    expect(metin).toContain("manevi tazminat istemiyle dava açmıştır.");
    expect(metin).toContain("2918 sayılı Kanun’un 110. maddesi uyarınca davanın çözümünde adli yargı görevlidir.");
    expect(metin).toContain("Davanın çözümünde ADLİ YARGININ GÖREVLİ OLDUĞUNA,");
    expect(metin).toContain("## İnceleme ve gerekçe\nİlk İnceleme\n");
    expect(metin.endsWith("OY ÇOKLUĞU İLE KESİN OLARAK karar verildi.")).toBe(true); // karşı oy verilmez
  });

  test("eski düzen de bölünür", () => {
    const b = bol(ESKI);
    expect(Object.keys(b)).toEqual(["Özet", "Olay", "İnceleme ve gerekçe", "Sonuç"]);
    expect(b["Olay"]).toContain("emekli aylığının kesilmesi");
    expect(uyusmazlikMetni(ESKI.join("\n"))).not.toMatch(ADLAR);
    expect(b["Sonuç"]!.trim()).toMatch(/^İdari yargının.*karar verildi\.$/u);
  });

  test("süzgeçten önce de taraf, heyet, raportör, imza ve sayfa başlığı bölümlerde yoktur", () => {
    const hepsi = Object.values(bol(YENI)).join("\n");
    for (const s of ["Vekili :", "Davalı :", "BAŞKANOĞLU", "ÜYEGİL", "RAPORCU", "ESAS NO", "katılmıyorum"]) expect(hepsi, s).not.toContain(s);
    expect(hepsi).toContain("[…]  yapılan 03/02/2026 tarihli toplantısında; başvurunun yönteme uygun olduğu anlaşılmıştır."); // silinen heyetin yeri bellidir
    expect(Object.values(bol(ESKI)).join("\n")).not.toMatch(/BAŞKANOĞLU|ÜYEGİL/u);
  });

  test("satır başındaki tek «Üye … karşı oyu» sonucu kesmez; «karar verildi» yazmayan sonuç imzada biter", () => {
    const bolunmus = YENI.flatMap((s) => (s.includes("KARŞI OYU") ? ["03/02/2026 tarihinde,", "Üye Yalancı SÖZDE’nin KARŞI OYU ve OY ÇOKLUĞU İLE", "KESİN OLARAK karar verildi."] : [s]));
    expect(bol(bolunmus)["Sonuç"]).toMatch(/KESİN OLARAK karar verildi\.$/u);
    const sozsuz = bol(YENI.map((s) => s.replace("KESİN OLARAK karar verildi.", "KESİN OLARAK"))) ["Sonuç"]!;
    expect(sozsuz).toContain("KESİN OLARAK");
    expect(sozsuz).not.toMatch(/BAŞKANOĞLU|katılmıyorum/u);
  });

  test.each(["KARŞI OY", "KARŞI OY :", "K A R Ş I O Y", "Karşı Oy Gerekçesi", "KARŞI OY YAZISI", "AZLIK OYU", "MUHALEFET ŞERHİ"])("karşı oy sonuç diye verilmez: «%s»", (baslik) => {
    const s = ESKI.flatMap((x) => (x.startsWith("S O N U Ç") ? ["S O N U Ç : İdari yargının görevli olduğuna karar verilmesi gerekmiştir.", baslik, "Davanın çözümünde adli yargı görevlidir."] : [x]));
    expect(bol(s)["Sonuç"]!.trim()).toBe("İdari yargının görevli olduğuna karar verilmesi gerekmiştir.");
  });

  test("satır başına düşen «KARŞI OYU ve …» sonucu kesmez", () => {
    const s = YENI.flatMap((x) => (x.includes("KARŞI OYU") ? ["03/02/2026 tarihinde, Üye Yalancı SÖZDE’nin", "KARŞI OYU ve OY ÇOKLUĞU İLE KESİN OLARAK karar verildi."] : [x]));
    expect(bol(s)["Sonuç"]).toMatch(/KESİN OLARAK karar verildi\.$/u);
  });

  test("heyet sözü olayı yutmaz: «Başkan»dan uzak düşen «katılımlarıyla» heyet değildir", () => {
    const olay = "Davacının babası belediyede Başkan olarak çalışmıştır. " + "Belediye, davacının evini yıkmıştır. ".repeat(12);
    const b = bol(ESKI.filter((x) => x !== "İNCELEME VE GEREKÇE :").map((x) => (x.startsWith("O L A Y") ? `O L A Y : ${olay}` : x)));
    expect(b["Olay ve gerekçe"]).toContain(olay.trim());
    expect(b["Olay ve gerekçe"]).not.toMatch(/BAŞKANOĞLU|ÜYEGİL/u);
  });

  test("alıntılanan mahkeme kararının «SONUÇ» satırı kararın sonucu sayılmaz", () => {
    const alintili = YENI.flatMap((s) => (s.startsWith("5. ") ? ["SONUÇ : Davanın reddine.", s] : [s]));
    expect(bol(alintili)["Sonuç"]).toContain("ADLİ YARGININ GÖREVLİ OLDUĞUNA");
    expect(bol(alintili)["İnceleme ve gerekçe"]).toContain("110. maddesi");
  });

  test("sıralı paragraf numarası cümle başıdır; satır başına düşmüş «3. Asliye …» ve sırası tutmayan sayı durur", () => {
    const metin = uyusmazlikMetni(YENI.map((s) => s.replace("1. Davacı Uydurmaad", "1. Dava, tazminat istemine ilişkindir.\n2. Dilekçede").replace("2. Hayalkent", "3. Mahkeme, davayı\n3. Asliye Hukuk Mahkemesine göndermiştir. Hayalkent")).join("\n"));
    expect(metin).toContain("- Dava, tazminat istemine ilişkindir.");
    expect(metin).toContain("- Mahkeme, davayı\n3. Asliye Hukuk Mahkemesine […].");
    expect(metin).toContain("5. 2918 sayılı"); // ardından büyük harf gelmez
  });

  test.each<[string, string, string]>([
    ["İNCELEME VE GEREKÇE :", "GEREKÇE :", "O L A Y :"],
    ["İNCELEME VE GEREKÇE :", "İNCELEME GEREKÇE", "OLAYLAR:"],
    ["S O N U Ç :", "SONUÇ VE KARAR :", "Olay :"],
    ["S O N U Ç :", "SONUÇ ", "O L A Y"],
    ["S O N U Ç :", "Sonuç:", "OLAY-"],
  ])("başlığın başka yazımı: «%s» yerine «%s», olay «%s»", (eski, yeni, olay) => {
    const b = bol(ESKI.map((s) => s.replace(eski, yeni).replace("O L A Y :", olay)));
    expect(Object.keys(b)).toEqual(["Özet", "Olay", "İnceleme ve gerekçe", "Sonuç"]);
    expect(b["Sonuç"]).toMatch(/İdari yargının.*karar verildi\.$/su);
  });

  test("olay başlığı yoksa olay verilmez, gerekçe ve sonuç verilir; gerekçe başlığı yoksa olayla birliktedir", () => {
    expect(Object.keys(bol(YENI.filter((s) => s !== "I. DAVA KONUSU OLAY")))).toEqual(["Özet", "İnceleme ve gerekçe", "Sonuç"]);
    expect(Object.keys(bol(ESKI.filter((s) => s !== "İNCELEME VE GEREKÇE :")))).toEqual(["Özet", "Olay ve gerekçe", "Sonuç"]);
  });

  test.each<[string, string[]]>([
    ["sonuç başlığı yok", YENI.filter((s) => s !== "III. HÜKÜM" && !s.includes("SONUÇ"))],
    ["olay da gerekçe de yok", ["ÖZET : Örnek.", "K A R A R", "Davacı : Uydurmaad Örneksoy", "SONUÇ : KESİN OLARAK karar verildi."]],
    ["yalnız künye", YENI.slice(0, 6)],
  ])("%s: metin verilmez", (_ad, satirlar) => {
    expect(() => uyusmazlikMetni(satirlar.join("\n"))).toThrow(expect.objectContaining({ sebep: "ayristirma_kaymasi", ayrinti: "bolumler_okunamadi" }));
  });
});

describe("sözlük", () => {
  test("yargı yeri, kanun ve sonucun sözleri her yazımda görünür", () => {
    for (const s of ["GÖREVSİZLİK KARARININ KALDIRILMASINA", "Uyuşmazlık Mahkemesi’nin", "ASLİYE HUKUK MAHKEMESİNİN", "2577 sayılı İdari Yargılama Usulü Kanunu’nun 2. maddesi", "başvurunun reddine", "İDARİ YARGI YERİNİN GÖREVLİ OLDUĞUNA"]) expect(karariSuz(s), s).toBe(s);
  });

  test("bilinmeyen her sözcük gizlenir: büyük, küçük, bitişik ya da baş harfli yazılmış ad, yer, plaka", () => {
    expect(karariSuz("davacı Uydurmaad Örneksoy hakkında")).toBe("davacı […] hakkında");
    expect(karariSuz("davacı uydurmaad örneksoy hakkında")).toBe("davacı […] hakkında");
    expect(karariSuz("davacı UYDURMAAD ÖRNEKSOY hakkında")).toBe("davacı […] hakkında");
    expect(karariSuz("davacı U. Ö. hakkında")).toMatch(/^davacı \[…\]\.? hakkında$/u);
    expect(karariSuz("34 ABC 123 plakalı araç")).toBe("[…] plakalı araç");
  });

  test("soyadı da olan olağan sözcük büyük harfle ya da kişi sözünün yanında görünmez, cümlede görünür", () => {
    for (const s of ["davacı TAŞKIN hakkında", "davacı Uydurmaad Taşkın hakkında", "davacı Uydurmaad taşkın hakkında", "sanık taşkın hakkında", "Taşkın […] hakkında"]) expect(karariSuz(s), s).not.toMatch(/taşkın/iu);
    expect(karariSuz("bu nedenle taşkın yapının kaldırılmasına")).toContain("taşkın");
  });

  test("tırnak içindeki kanun metni okunur, içindeki ad yine gizlenir", () => {
    expect(karariSuz("“İdari dava türleri şunlardır: iptal davaları” hükmü")).toContain("iptal davaları” hükmü");
    expect(karariSuz("“davacı Uydurmaad Örneksoy” hakkında")).toBe("“davacı […]” hakkında");
  });
});

// Reklam süzgecinin bağımsız incelemesinde açık çıkan kümeler, bu kurumların sözlüğüyle.
describe("incelemede açık çıkan yazımlar", () => {
  test.each<[string, string, RegExp]>([
    ["yaygın soyadı, unvanla", "dr. ilgi ileri tarafından", /ilgi|ileri/u],
    ["yaygın soyadı, sayın ile", "sayın ilgi ileri hakkında", /ilgi|ileri/u],
    ["yaygın soyadı, maskeyle", "davacı uydurmaad gün hakkında", /gün/u],
    ["yaygın soyadı, isimli ile", "faiz bağış isimli kişi", /faiz|bağış/u],
    ["kısa yalın sözcük, kişi sözüyle", "davacı kart hakkında, sanık kapı ile", /kart|kapı/u],
    ["kesmeli ek", "işlem deniz’in başvurusu üzerine", /deniz/u],
    ["adı … olan", "adı deniz olan kişi", /deniz/u],
    ["tarafından", "yıldız tarafından açılan", /yıldız/u],
    ["cümle başında kesmeli", "Dava reddedilmiştir. İleri’nin başvurusu üzerine", /ileri/iu],
    ["cümle başında isimli", "Dava reddedilmiştir. İlgi isimli kişinin", /ilgi/iu],
    ["büyük harfli unvan", "Av. İleri GÜN ile Üye Bağış ÇÖZÜM", /ileri|gün|bağış|çözüm/iu],
    ["öbekle açılan soyadı", "Üye A Tabip tarafından, Üye B Şahıs tarafından, Üye C Karşı tarafından", /tabip|şahıs|karşı/iu],
    ["ve ile sıralanan soyadı", "Üye A ESAS ve Üye B GÜN ve Üye C DAVA ve Üye D", /esas|gün|dava/iu],
    ["uzun çizgili telefon", "telefon 0532—123—45—67 numaralı", /[0-9]{2}/u],
    ["yıldızlı telefon", "telefon 0532*123*45*67 numaralı", /[0-9]{2}/u],
    ["bölünmez tireli telefon", "telefon 532\u2011123\u201145\u201167 numaralı", /[0-9]{2}/u],
    ["kimlik no, tireli", "kimlik 123\u2011456\u2011789\u201101 numaralı", /[0-9]{2}/u],
    ["tam genişlikli hesap", "＠deniz hesabı", /deniz/u],
    ["(at) ile adres", "ilgi (at) ileri (nokta) com", /ilgi|ileri/u],
  ])("%s", (_ad, girdi, acik) => {
    expect(karariSuz(girdi)).not.toMatch(acik);
  });

  test("silinen im rakamları birleştirmez", () => {
    expect(karariSuz("3\u20115 gün")).toBe("3-5 gün");
    expect(karariSuz("7\u22151 maddesi")).toBe("7/1 maddesi");
  });
});
