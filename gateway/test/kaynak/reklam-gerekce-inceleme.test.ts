// Bağımsız incelemenin (26 Aralık 2026) açık bulduğu yazımlar: ad ya da soyadı da olan olağan sözcük, alışılmadık ayırıcılı numara ve hesap, silinen imin bozduğu sayı, karesel süre. Adlar ve numaralar UYDURMADIR.

import { describe, expect, test } from "vitest";

import { gerekceyiSuz, reklamBulteni } from "../../src/kaynak/reklam-bulteni";
import sozlukJson from "../../src/kaynak/reklam-sozluk.json";

const suz = (s: string): string => gerekceyiSuz(s).replace(/\s+/g, " ");
/** Bütün yol: bölme, süzgeç ve ortak maske. */
const yol = (gerekce: string): string => reklamBulteni(`Dosya No: 2026/1\nŞikayet Edilen: Örnek A.Ş.\nDeğerlendirme/Karar: ${gerekce}`, { sayi: null, eksik: false }).split("\n").slice(1).join(" ");

describe("ad ya da soyadı da olan sözcük, yanında kişiyi gösteren iz varken görünmez", () => {
  test.each([
    "dr. ilgi ileri tarafından", "sayın ilgi ileri hakkında", "faiz bağış adlı kullanıcı", "doktor ilgi gün", "örnekad gün hakkında", "deniz ileri hanım", "uzman yeni çözüm", "sayın amir gerek", "göz medya isimli", "dürüst katip bey",
    "deniz’in paylaşımında", "deniz’e ait hesap", "yıldız’ın hesabı", "adı deniz olan kişi", "ismi deniz", "deniz adıyla açılan hesap", "deniz adına açılan", "veteriner deniz", "kimyager yıldız", "mühendisi deniz", "yönetici deniz",
    "temsilcisi deniz", "kullanıcı deniz", "kişi deniz", "şahıs yıldız", "hekim olan deniz", "firma sahibi olan yıldız tarafından", "reklam veren deniz hakkında", "deniz tarafından", "deniz tarafınca",
    "İleri’nin paylaşımlarında", "ilgili olduğu.\n- Bağış’a ait hesapta", "İlgi isimli kişinin", "İlgi, Uydurmasoy hakkında", "Gün uydurmasoy hakkında", "Firma isimli", "Firma hanım", "Firma’nın",
    "örnekad hak hakkında", "iş uydurmasoy", "örnekad basit tarafından", "doktor teslim ulusal", "tütün bayraklı uydurmasoy",
  ])("%j", (metin) => {
    expect(suz(metin)).not.toMatch(/(?<!\p{L})(?:ilgi|ileri|gün|faiz|bağış|deniz|yıldız|yeni|çözüm|amir|gerek|göz|medya|dürüst|katip|hak|iş|basit|teslim|ulusal|tütün|bayraklı|firma(?! sahibi))(?!\p{L})/iu);
  });

  test("cümle başındaki olağan sözcük kişi sözünün önünde görünmez", () => {
    expect(suz("Firma doktor hakkında")).toBe("[…] doktor hakkında");
  });

  test("alıntının yanındaki belirsiz sözcük görünmez", () => {
    for (const m of ["“Örnekad” ilgi hakkında", "ilgi “Örnekad” hakkında", "ilgi ve “Örnekad” hakkında"]) expect(suz(m), m).not.toContain("ilgi");
  });

  test("güçlü işaretin yanındaki sözcük sözlükte olağan sayılsa da görünmez", () => {
    for (const m of ["sayın reklam hakkında", "dr. ürün indirim hakkında", "ürün indirim isimli", "ürün indirim adlı", "ürün indirim hanım"]) expect(suz(m), m).not.toMatch(/ürün|indirim|reklam/);
  });

  test("incelemelerin saydığı sözcüklerin hepsi belirsizdir", () => {
    const olagan = new Set(sozlukJson.olagan.split(" "));
    for (const w of "ileri gün bağış birinci ikinci yeni ilgi faiz amir gerek kart göz geç çözüm medya dürüst elverişli aşan açan erer yapı zincir dokuz sekiz katip çevre halka kırk yan yoğun istem seçim renk engel ciddi güvenli güvenilir ulusal bayraklı tütün teslim eden elden basit hak iş".split(" "))
      expect(olagan.has(w), w).toBe(false);
  });

  test("iz yoksa küçük harflisi görünür", () => {
    for (const m of ["ürünün gerçek kişi ve tüzel kişi tarafından", "ürünlerin güvenli olduğu", "alan adının kullanımı", "yeni ürün", "çevre ve sağlık"]) expect(suz(m)).toBe(m);
  });
});

describe("telefon ve kimlik numarası hangi imle ayrılırsa ayrılsın görünmez", () => {
  test.each([
    "0532—123—45—67", "0532–123–45–67", "0532*123*45*67", "0532•123•45•67", "0532·123·45·67", "0532,123,45,67", "0532, 123, 45, 67", "532, 123, 45, 67", "0532:123:45:67", "0532=123=45=67", "0532;123;45;67", "0532|123|45|67",
    "532\u2011123\u201145\u201167", "532\u2010123\u201045\u201067", "532\u2212123\u221245\u221267", "444\u20111\u2011234", "444, 1, 234", "123\u2011456\u2011789\u201101", "0 (532) 123\u201145\u201167", "532 12/34 56/7", "0532 12/34 56/7", "0532 - 123 - 45 - 67", "444/2012/3456", "7/1, 532, 123, 45", "0532 -- 123 -- 45 -- 67", "0532 ... 123 ... 45 ... 67", "532 (*) 123 (*) 45 67",
    "0532\u00B7123\u2219452267", "０５３２ １２３ ４５ ６７", "0532’123’45’67",
  ])("%j", (no) => {
    for (const cikan of [suz(`ürünün ${no} üzerinden`), yol(`ürünün ${no} üzerinden`)]) expect(cikan.replace(/[^0-9]/g, "")).toBe("");
  });

  test.each([
    "61, 62, 63 ve 77/12 nci maddeleri", "7/1, 7/2, 7/3, 26/2, 28/1 ve 32 nci maddeleri", "61, 62, 63, 64 ve 65 inci maddeleri", "61,62,63,64 ve 65 inci maddeleri", "6502, 6563 ve 5651 sayılı", "01.10.2026, 02.10.2026, 03.10.2026 tarihlerinde", "2026/1001, 2026/1002, 2026/1003",
    "%10, %20, %30, %40 indirim", "01.10.2026–31.10.2026", "2026 1.100.118 TL", "₺1.234.567 tutarında", "1.234.567.- TL", "1.100.118 Türk lirası", "1.100.118 lirası", "01.10.2026, 12, 5", "7/1, 28, 26, 12, 15 inci maddeleri",
  ])("sayı listesi ve tutar kalır: %j", (metin) => {
    expect(suz(`toplam ${metin}`)).toBe(`toplam ${metin}`);
  });
});

describe("hesap ve adres benzer imle ya da sözle yazılsa da görünmez", () => {
  test.each([
    "＠deniz", "﹫ilgi", "＃ileri", "＠ürün", "ürün＠indirim．com", "ürün (at) indirim (nokta) com", "ürün [at] indirim [dot] com", "ürün(at)indirim.com", "ürün (nokta) com", "ürün (dot) com", "ürün.XYZ", "ürün . com", "ürün .com", "ürün。com", "24.com", "indirim＿ürün", "ürün／indirim／hediye",
  ])("%j", (yazim) => {
    expect(suz(`tanıtımın ${yazim} hesabı`)).toBe("tanıtımın […] hesabı");
  });
});

test("silinen im iki yanını birleştirmez: sayı ve sözcük değişmez", () => {
  for (const [girdi, cikti] of [
    ["3\u20115 gün", "3-5 gün"], ["7\u22151 maddesi", "7/1 maddesi"], ["2024\u20112025 yılı", "2024-2025 yılı"], ["10×15 cm", "10×15 cm"], ["%10→%20", "%10→%20"], ["3☆5 gün", "3 5 gün"], ["ürün☆indirim", "ürün indirim"], ["3\u200B5 gün", "35 gün"],
  ] as const) expect(suz(`ürünün ${girdi}`), girdi).toBe(`ürünün ${cikti}`);
});

describe("incelemenin küçük bulguları", () => {
  test("tek sözcüklü açılış sözü ve kurum sözü gizli adın ardında görünmez", () => {
    for (const w of ["Bir", "Kılavuz", "Tüm", "Sonuç’un", "Konu", "Her", "Öte"]) expect(suz(`Örnekad ${w} hakkında`), w).toBe("[…] hakkında");
    expect(suz("Dr. Bir hakkında")).toBe("[…] hakkında"); // kısaltmanın noktası cümle bitirmez
    expect(suz("ürün Örnekad. Bir reklam")).toBe("ürün […]. Bir reklam");
    expect(suz("6502 sayılı Kanun ve ilgili Yönetmelik ile Danıştay kararı")).toBe("6502 sayılı Kanun ve ilgili Yönetmelik ile Danıştay kararı");
  });

  test("ay adı gizli adın ardında yıl yanında da görünmez", () => {
    expect(suz("Örnekad Ekim 2024 yılında")).toBe("[…] 2024 yılında");
    expect(suz("tarihinde Ekim 2024 yılında")).toBe("tarihinde Ekim 2024 yılında");
  });

  test("harf harf yazılan ad bent sayılmaz", () => {
    for (const m of ["reklamın (d)(e)(n)(i)(z) hesabı", "reklamın 7/1-u, y, d, u, r, m, a hesabı"]) expect(suz(m), m).not.toMatch(/z|d, u|r, m/);
    expect(suz("7/3-a, b, c ve ç maddesi")).toBe("7/3-a, b, c ve ç maddesi");
  });

  test("`Değerlendirme ve Sonuç` da gerekçe etiketidir", () => {
    expect(reklamBulteni("Dosya No: 2026/1\nŞikayet Edilen: Örnek A.Ş.\nDeğerlendirme ve Sonuç: Karar verilmiştir.", { sayi: null, eksik: false })).toBe("## 2026/1\nKarar verilmiştir.");
    expect(yol("Karar verilmiştir.\nSıra 2\nŞ ikayet Edilen: ilgi ileri\nDeğerlendirme ve Sonuç: Karar verilmiştir.")).toBe("metni verilmedi, bültene bakın");
  });
});

test("tek sözcüklük düşmanca girdide de süre boyla orantılıdır: 300 bin karakter 1 sn'yi geçmez", () => {
  gerekceyiSuz("Karar"); // sözlük bir kez kurulur
  const N = 300_000;
  for (const [ad, girdi] of [
    ["ön-satış + noktalama + x", `ön-satış${".".repeat(N)}x`], ["ön-satış + ayraç + x", `ön-satış${")".repeat(N)}x`], ["parça parça", `ön-satış${".,;".repeat(20)}x `.repeat(N / 70)], ["ayraç + sözcük", `${"(".repeat(N)}ön-satış`],
    ["rakam ve im", "1*".repeat(N / 2)], ["rakam ve virgül", "1, ".repeat(N / 3)], ["artan liste", Array.from({ length: N / 5 }, (_, i) => (i % 900) + 1).join(", ")], ["im", "☆".repeat(N)], ["olan", "olan ".repeat(N / 5)], ["deniz olan", "deniz olan ".repeat(N / 11)],
    ["sayın", "sayın ürün ".repeat(N / 11)], ["nokta com", " . com".repeat(N / 6)], ["(at)", "(at)".repeat(N / 4)], ["tutar", "1.234.567 ".repeat(N / 10)], ["bent", "(a)".repeat(N / 3)], ["sayı ve harf", "1 a ".repeat(N / 4)], ["kapı", "ö: 1 ".repeat(N / 5)], ["sorgu", "ö=1&".repeat(N / 4)],
  ] as const) {
    const bas = performance.now();
    gerekceyiSuz(girdi);
    expect(performance.now() - bas, ad).toBeLessThan(1_000);
  }
}, 120_000);

describe("maskeden artan sayı da gizlenir (kör sınavın bulgusu)", () => {
  test.each([
    // adres sorgusu
    ["ürün indirim=61&indirim=224355&ürün sitesi", "ürün indirim=[…]&indirim=[…]&ürün sitesi"], ["tanıtımın örnekad=61&uydurma=224355&örnek sitesi", "tanıtımın […]=[…]&[…]=[…]&örnek sitesi"], ["örnekad 45&uydurma", "[…] […]&[…]"], ["örnekad 25?uydurma=61", "[…] […]?[…]=[…]"],
    ["örnekad=\n61 uydurma", "[…]=\n[…] […]"], ["örnekad=\n61&uydurma", "[…]=\n[…]&[…]"], ["örnekad=2243\n55&uydurma", "[…]=[…]\n[…]&[…]"], ["örnekad 25?\nuydurma=61", "[…] […]?\n[…]=[…]"], ["örnekad 61\n&uydurma", "[…] […]\n&[…]"],
    // kapı ve sokak numarası
    ["firmanın Örnekad Cad.:76/A Uydurma adresinde", "firmanın […]:[…] […] adresinde"], ["firmanın Örnekad:76A\nUydurma adresinde faaliyet gösteren", "firmanın […]:[…]\n[…] adresinde faaliyet gösteren"], ["firmanın Örnekad 325. Uydurma:11-A Örnekilçe faaliyet gösteren", "firmanın […] […]. […]:[…] […] faaliyet gösteren"],
    ["firmanın Örnekad: 50-54 Uydurma adresinde", "firmanın […]: […] […] adresinde"], ["firmanın Örnekad:100 Uydurma adresinde", "firmanın […]:[…] […] adresinde"], ["firmanın Örnekad:100/3 Uydurma 34100 Örnekilçe adresinde", "firmanın […]:[…] […] […] […] adresinde"], ["firmanın Örnekad No: 5 Uydurma ve Örnekilçe adresinde", "firmanın […]: […] […] ve […] adresinde"], ["firmanın Örnekad No 5 Uydurma adresinde", "firmanın […] […] […] adresinde"],
    ["firmanın Örnekad:12 Uydurma ürün satışı ile faaliyet gösteren", "firmanın […]:[…] […] ürün satışı ile faaliyet gösteren"], ["firmanın adresi Örnekad:76/A", "firmanın adresi […]:[…]"], ["firmanın Örnekad No 7/1 Uydurma adresinde", "firmanın […] […] […] adresinde"], ["ürün: 50-54 Örnekad adresinde", "ürün: […] […] adresinde"],
    ["%50 Örnekad:5 Uydurma adresinde", "%50 […]:[…] […] adresinde"], ["Kanun’un 7/1 Örnekad:5 Uydurma adresinde", "Kanun’un 7/1 […]:[…] […] adresinde"], ["firmanın adresi Örnekad:76/A ürün ve ürün ve ürün ve ürün adresinde", "firmanın adresi […]:[…] ürün ve ürün ve ürün ve ürün adresinde"],
    // yarım telefon
    ["firmanın 532******* numaralı", "firmanın […]******* numaralı"], ["firmanın 0532 *** ** 45 numaralı", "firmanın […] *** ** […] numaralı"], ["firmanın 53* *** ** 12 numaralı", "firmanın […]* *** ** […] numaralı"], ["firmanın 532 XXX XX XX numaralı", "firmanın […] […] numaralı"], ["firmanın 0212 XXX numaralı", "firmanın […] […] numaralı"],
    ["firmanın (212) XXX numaralı", "firmanın ([…]) […] numaralı"], ["firmanın 532 - XXX numaralı", "firmanın […] - […] numaralı"], ["firmanın 532* numaralı", "firmanın […]* numaralı"],
  ])("%j", (girdi, beklenen) => {
    expect(gerekceyiSuz(girdi)).toBe(beklenen);
  });

  test.each([
    "Kanun’un 77/12 nci maddesi, Örnekad adresinde", "6502 sayılı Kanun’un 61 inci maddesi Örnekad adresinde", "01.10.2026 Örnekad adresinde", "Örnekad: 01.10.2026 Uydurma adresinde", "Örnekad: 550.059 TL Uydurma adresinde", "(Örnekad: 2014/53) 7/1 maddesi, Örnekad adresinde",
    "Örnekad %50 Uydurma", "Örnekad: %50 Uydurma adresinde", "Örnekad: 20 GB Uydurma adresinde", "(5 adet Örnekad=9,90 TL)", "100 GB Örnekad", "250 Örnekad ürün", "ürünün 7/1-a Örnekad", "ürün satışı var mı? 61 inci madde", "ürün var mı?\n61 inci madde", "ürün adedi 61? Örnekad", "firmanın 12 Örnekad: 5 ürün satışı ve ürün satışı ve ürün satışı adresinde", "Örnekad: 5 ürün için indirim", "Örnekad 325. ürün",
    "Örnekad: 5.\n- Uydurma adresinde", "100* ürün", "550.059 TL* Örnekad", "saat 12:30 Örnekad adresinde",
  ])("karşı sınama: madde, tarih, tutar, yüzde ve ölçü değişmez: %j", (girdi) => {
    const sayilar = (s: string): string[] => s.match(/[0-9]+/g) ?? [];
    expect(sayilar(gerekceyiSuz(girdi))).toEqual(sayilar(girdi));
  });
});
