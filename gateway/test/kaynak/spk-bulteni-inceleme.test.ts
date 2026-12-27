// SPK bülteni: bağımsız incelemenin bulguları (Tur 22). Bütün ad, unvan ve tutarlar uydurmadır; soyadları bilerek sözlükte açık olan sözlerdir.
//
// Ölçü: ad–soyadı olarak yazılan hiçbir söz görünmez, kişinin cezası şirketin görünmez, maske kararın yönünü değiştirmez.

import { describe, expect, test } from "vitest";

import { bultenBolumleri, type BultenBolumu } from "../../src/kaynak/bulten";
import { spkBulteni, spkMetniniSuz } from "../../src/kaynak/spk-bulteni";

const YAPTIRIM = "C. SUÇ DUYURUSU, İDARİ PARA CEZASI İLE DİĞER YAPTIRIM VE TEDBİRLER";
const ONAY = "A. İZAHNAME / İHRAÇ BELGESİ ONAYLANAN SERMAYE PİYASASI ARAÇLARI";
const kur = (...satirlar: string[]): string => ["SERMAYE PİYASASI KURULU", "BÜLTENİ", "2026/77 05/11/2026", ...satirlar].join("\n");
const oku = (...satirlar: string[]): BultenBolumu[] => bultenBolumleri(spkBulteni(kur(...satirlar), { sayi: "2026/77", eksik: false }));
const metni = (...satirlar: string[]): string => oku(...satirlar).map((b) => `${b.baslik}\n${b.govde}`).join("\n");
const buyuk = (w: string): string => w.toLocaleUpperCase("tr");
const gorunur = (metin: string, soz: string): boolean => new RegExp(`(?<!\\p{L})(?:${soz}|${buyuk(soz)})(?!\\p{L})`, "u").test(metin);

/** Sözlükte olağan anlamıyla açık olan soyadları. */
const SOYADLARI = "Demirbaş Uygun Birinci Üçüncü Dokuz Yedi Tutar Yetkili Danışman Haziran Dayanak Önce Karar Kurulu Fon Şirket Tahvil İlgili".split(" ");

describe("soyadı satır başına düşünce görünmez", () => {
  const GIRIS = ["1. Suç Duyuruları", "Kurulumuzca yapılan inceleme ve denetim çalışmaları sonucunda aşağıdaki hususların kamuya duyurulmasına karar verilmiştir."];
  const YOLLAR: readonly (readonly [string, (ad: string) => string[]])[] = [
    ["adı çok satır tabloya düşer, ardı yeni paragraf olur", (ad) => ["Şirket payları üzerinde Umut Can Yılmaz, Hediye Kaya ve Hasan", `${ad} tarafından gerçekleştirilen işlemlerin incelenmesi sonucunda aynı maddenin ikinci fıkrası uyarınca`, "işlem yapılmasına karar verilmiştir."]],
    ["satır baş harfle biter, noktası cümle sonu sanılır", (ad) => ["Kurulumuzca yapılan inceleme sonucunda ortaklığın yönetim kurulu üyesi olan H.", `${ad} hakkında suç duyurusunda bulunulmasına karar verilmiştir.`]],
    ["baş harf Roma rakamı sanılır: V.", (ad) => [`V. ${ad} hakkında suç duyurusunda bulunulmasına karar verilmiştir.`]],
    ["baş harf Roma rakamı sanılır: I.", (ad) => [`I. ${ad} hakkında suç duyurusunda bulunulmasına karar verilmiştir.`]],
    ["cümle içinde", (ad) => [`Kurulumuzca Hasan ${ad} ve H. ${ad} hakkında suç duyurusunda bulunulmasına karar verilmiştir.`]],
    ["satır sonunda bölünmüş", (ad) => ["Kurulumuzca yapılan inceleme sonucunda ortaklığın yönetim kurulu üyesi olan Hasan", `${ad} hakkında suç duyurusunda bulunulmasına karar verilmiştir.`]],
    ["baş harf önceki söze bitişik", (ad) => [`Kurulumuzca 12.03.2026M. ${ad} hakkında ve Örnekad Fonu/veHasan ${ad} hakkında inceleme yapılmasına karar verilmiştir.`]],
    ["satır söze bitişik baş harfle biter", (ad) => ["Kurulumuzca yapılan inceleme sonucunda karar verilen Hasan SekizinciM.", `${ad} hakkında suç duyurusunda bulunulmasına karar verilmiştir.`]],
    ["satır tırnağa bitişik baş harfle biter", (ad) => ["Kurulumuzca yapılan inceleme sonucunda kullanılan “örnekad” hesabı ile”V.", `${ad} hakkında suç duyurusunda bulunulmasına karar verilmiştir.`]],
    ["bölünmüş kısa satırlar", (ad) => ["Kurulumuzca yapılan inceleme sonucunda,", "yönetim kurulu üyesi H.", `${ad} hakkında`, "işlem yapılmasına karar verilmiştir."]],
  ];
  test.each(YOLLAR)("%s", (_, satirlar) => {
    for (const soyadi of SOYADLARI)
      for (const yazim of [soyadi, buyuk(soyadi)])
        for (const bas of [[YAPTIRIM, ...GIRIS], ["D. DİĞER ÖZEL DURUMLAR", "1. Diğer Kararlar", GIRIS[1]!]]) {
          const m = metni(...bas, ...satirlar(yazim)).replace(/^.*·.*$/gm, "");
          expect(gorunur(m, soyadi), `${yazim}: ${m}`).toBe(false);
        }
  });

  test("Roma rakamı sanılan baş harf de yazılmaz; gerçek Roma rakamlı başlık durur", () => {
    expect(metni(YAPTIRIM, ...GIRIS, "V. Demirbaş hakkında suç duyurusunda bulunulmasına karar verilmiştir.")).toMatch(/\n\[…\] hakkında suç duyurusunda bulunulmasına karar verilmiştir\.$/);
    expect(metni(YAPTIRIM, ...GIRIS, "II. İdari para cezası uygulanması ile ilgili karar verilmiştir.")).toMatch(/\nII\. İdari para cezası uygulanması ile ilgili karar verilmiştir\.$/);
  });

  test("ad da olan söz büyük harfle yalnız bilinen öbeğin içinde görünür, cümle başı yetmez", () => {
    for (const soyadi of ["Uygun", "Tutar", "Birinci", "Demirbaş", "Haziran", "Önce"]) expect(gorunur(spkMetniniSuz(`İşlem yapılmıştır. ${soyadi} hakkında karar verilmiştir.`), soyadi), soyadi).toBe(false);
    for (const metin of ["Uygun görüş verilmiştir.", "karar verilmiştir. Olumlu görüş verilmiştir.", "uygun tutar birinci fıkra ve haziran ayı", "15 Haziran 2026 tarihinde ve Haziran 2026 döneminde"]) expect(spkMetniniSuz(metin)).toBe(metin);
  });

  test("bitmemiş satırın ardındaki kapı sözü (Kurulumuzca, Şirket) önünde ad yoksa görünür kalır", () => {
    expect(metni(YAPTIRIM, "1. Suç Duyuruları", "Kurulumuzca yapılan inceleme sonucunda işlem yapılmasına karar verilmiştir.")).toMatch(/\nKurulumuzca yapılan inceleme/);
    expect(metni(YAPTIRIM, "1. İdari Para Cezaları", "Şirket hakkında yapılan inceleme sonucunda işlem yapılmasına karar verilmiştir.")).toMatch(/\nŞirket hakkında yapılan inceleme/);
  });
});

describe("unvanın önünde sayılan kişinin soyadı unvan sözü sanılmaz", () => {
  test.each([
    ["Hasan Maden, Ayşe Kaya ve Örnekad Enerji AŞ hakkında", "[…] ve […] Enerji AŞ hakkında"],
    ["Hasan Maden ve Örnekad Enerji AŞ hakkında", "[…] ve […] Enerji AŞ hakkında"],
    ["Hasan Maden ve Enerji Yatırım Holding AŞ hakkında", "[…] ve Enerji Yatırım Holding AŞ hakkında"],
    ["Hasan Maden, Enerji Yatırım Holding AŞ hakkında", "[…], Enerji Yatırım Holding AŞ hakkında"],
    ["H. Maden ile Enerji Yatırım Holding AŞ hakkında", "[…] ile Enerji Yatırım Holding AŞ hakkında"],
    ["Hasan Maden (Örnekad Enerji AŞ yönetim kurulu üyesi) hakkında", "[…] Enerji AŞ yönetim kurulu üyesi) hakkında"],
    ["Hasan Maden (Enerji Yatırım Holding AŞ yönetim kurulu üyesi) hakkında", "[…] (Enerji Yatırım Holding AŞ yönetim kurulu üyesi) hakkında"],
    ["Hasan BİRİNCİ ve Örnekad Portföy Serbest Fon hakkında", "[…] ve […] Portföy Serbest Fon hakkında"],
    ["Hasan Birinci Serbest Fon hakkında", "[…] Serbest Fon hakkında"],
    ["Hasan Portföy ve Örnekad Portföy Birinci Serbest Fon hakkında", "[…] ve […] Portföy Birinci Serbest Fon hakkında"],
    ["Hasan Fon ve Örnekad Holding AŞ hakkında", "[…] ve […] Holding AŞ hakkında"],
    ["H. Maden Enerji Yatırım Holding AŞ hakkında", "[…] Enerji Yatırım Holding AŞ hakkında"],
    ["Hasan MADEN Enerji Yatırım Holding AŞ hakkında", "[…] Yatırım Holding AŞ hakkında"],
    ["Hasan Maden Enerji Yatırım Holding AŞ hakkında", "[…] Enerji Yatırım Holding AŞ hakkında"],
    ["Hasan Karton Serbest (Döviz) Fon hakkında", "[…] Serbest (Döviz) Fon hakkında"],
    ["Hasan Maden’in Serbest (Döviz) Fon hakkında", "[…] Serbest (Döviz) Fon hakkında"],
    ["yönetim kurulu üyesiHasan Kurulu ve maddesiH. Karar hakkında", "yönetim kurulu […] ve […]. […] hakkında"],
    ["Hasan Bağlı-M. Tebliğin ve Hasan Kaya’nınI. Kurulu hakkında", "[…] ve […]. […] hakkında"],
    ["Halka ArzI. Fıkrasında ve Hasan KAYAM. Kurulu hakkında", "[…]. […] ve […]. […] hakkında"],
  ])("%s", (metin, beklenen) => {
    expect(spkMetniniSuz(metin)).toBe(beklenen);
  });

  test("unvanın her sözü soyadı olarak denenir", () => {
    const SOZLER = "Maden Sağlık Tarım Karton Savunma Petrol Turizm Enerji Ticaret Sanayi İnşaat Yatırım Grup Hisse Aracı Birinci Onuncu Portföy Holding Menkul Fon".split(" ");
    for (const w of SOZLER)
      for (const ad of [`Hasan ${w}`, `H. ${w}`, `Hasan ${buyuk(w)}`])
        for (const kalip of [`Kurulumuzca ${ad}, Ayşe Kaya ve Örnekad Kalıp AŞ hakkında`, `Kurulumuzca ${ad} ile Örnekad Kalıp AŞ hakkında`, `${ad} (Örnekad Kalıp AŞ üyesi) hakkında`, `Üye ${ad}, Örnekad Kalıp Fonu hakkında`, `${ad}/Örnekad Kalıp AŞ`, `${ad} - Örnekad Kalıp AŞ`])
          expect(gorunur(spkMetniniSuz(kalip), w), `${kalip} → ${spkMetniniSuz(kalip)}`).toBe(false);
  });

  test.each([
    ["Uydurma Gıda Sanayi ve Ticaret AŞ hakkında", "[…] Gıda Sanayi ve Ticaret AŞ hakkında"],
    ["Uydurma Yatırım Menkul Değerler AŞ hakkında", "[…] Yatırım Menkul Değerler AŞ hakkında"],
    ["Uydurma Gayrimenkul Yatırım Ortaklığı AŞ hakkında", "[…] Gayrimenkul Yatırım Ortaklığı AŞ hakkında"],
    ["Uydurma Enerji Holding AŞ hakkında", "[…] Enerji Holding AŞ hakkında"],
    ["Örnekad Portföy Hisse Senedi (Döviz) Fonu (Hisse Senedi Yoğun Fon) hakkında", "[…] Portföy Hisse Senedi (Döviz) Fonu (Hisse Senedi Yoğun Fon) hakkında"],
    ["Örnekad Portföy Birinci Para Piyasası (TL) Fonu hakkında", "[…] Portföy Birinci Para Piyasası (TL) Fonu hakkında"],
    ["Örnekad Portföy Yönetimi AŞ Birinci Uydurma Gayrimenkul Yatırım Fonu hakkında", "[…] Portföy Yönetimi AŞ Birinci […] Gayrimenkul Yatırım Fonu hakkında"],
    ["Örnekad Portföy Üçüncü Serbest (Döviz-Avro) Fon hakkında", "[…] Portföy Üçüncü Serbest (Döviz-Avro) Fon hakkında"],
    ["Örnekad Portföy Uydurma Katılım (TL) Borsa Yatırım Fonu hakkında", "[…] Portföy […] Katılım (TL) Borsa Yatırım Fonu hakkında"],
    ["Türkiye’de yerleşik kişiler ve Diğer Sermaye Piyasası Araçları", "Türkiye’de yerleşik kişiler ve Diğer Sermaye Piyasası Araçları"],
    ["Kurulumuzca Enerji ve Maden Holding AŞ hakkında", "Kurulumuzca Enerji ve Maden Holding AŞ hakkında"],
    ["V-101.1 sayılı Piyasa Bozucu Eylemler Tebliği Hasan Kanun hakkında", "V-101.1 sayılı Piyasa Bozucu Eylemler Tebliği […] hakkında"],
    ["III-35.1 sayılı Örnekad Uydurma Kalıp Tebliği’nin 5 inci maddesi", "III-35.1 sayılı […] Tebliği’nin 5 inci maddesi"],
  ])("unvanın ve mevzuatın kendi sözleri durur: %s", (metin, beklenen) => {
    expect(spkMetniniSuz(metin)).toBe(beklenen);
  });
});

test("unvanın başındaki söz baş harfin ardındaysa soyadıdır", () => {
  expect(spkMetniniSuz("Kurulumuzca H. Maden Enerji AŞ hakkında karar verilmiştir.")).toContain("[…] Enerji AŞ hakkında");
  expect(spkMetniniSuz("Kurulumuzca Maden Enerji AŞ hakkında karar verilmiştir.")).toContain("Maden Enerji AŞ hakkında");
});

/** Kapının yaptırım tablosunun yerine yazdığı tek satır. */
const OZET = /\[(?:Yaptırım tablosu|Tablo verilmedi)(?:\. Tabloda geçen farklı tutarlar: [0-9., ]+(?: TL)?)?(?:\. Kimi tutar okunamadı)?(?:\. Tabloda geçen farklı süreler: [^.\]]+)?(?:\. (?:Süre|Kimi süre) okunamadı)?(?:\. Anılan maddeler: [^\]]+?)?(?:\. Geçen konu: [^.\]]+)?\. Satırlar (?:verilmedi: kişi mi şirket mi oldukları gösterilmez|kişi ya da şirket olabilir), resmî bağlantıdan açın\]/gu;

describe("yaptırım tablosunun hiçbir satırı verilmez, yerine sahibini söylemeyen özet yazar", () => {
  const GIRIS = [YAPTIRIM, "1. İdari Para Cezaları", "Kurulumuzca yapılan inceleme sonucunda aşağıdaki tabloda yer alan işlemlerin uygulanmasına karar verilmiştir."];
  const ARDI = "Kurulumuzca Şirket hakkında ayrıca inceleme yapılmasına karar verilmiştir.";
  const ALTLAR = ["a) Kurulumuzca Şirket hakkında inceleme yapılmasına karar verilmiştir.", "b) Kurulumuzca Şirket hakkında işlem yapılmasına karar verilmiştir."];
  const KISI_SIRKET = [
    "Hasan Yılmaz (Örnekad Enerji AŞ yönetim kurulu üyesi)", "Hasan Yılmaz, Örnekad Enerji AŞ", "Hasan Yılmaz - Örnekad Enerji AŞ", "Hasan Yılmaz – Örnekad Enerji AŞ", "Hasan Yılmaz / Örnekad Enerji AŞ", "Hasan Yılmaz ve Örnekad Enerji AŞ",
    "Hasan Yılmaz Örnekad Enerji AŞ Genel Müdürü", "Örnekad Enerji AŞ Yönetim Kurulu Başkanı Hediye Karar", "Hediye Karar Genel Müdür Yardımcısı Örnekad Enerji AŞ", "H. Karar Örnekad Enerji AŞ", "Hasan Fon; Örnekad Enerji AŞ", "Hasan Fon-Örnekad Enerji AŞ",
    "Örnekad Enerji AŞ Hediye Karar", "Hediye Akaryakıt ve Enerji Yatırım Holding AŞ", "Hasan Demirbaş Maden Enerji AŞ", "Hasan YILMAZ Örnekad Enerji AŞ", "Hediye Karar", "Örnekad Enerji AŞ", "Uydurma Tarım ve Sanayi AŞ", "Şirket’in yönetim kurulu üyesi Hediye Karar",
  ];
  const BASLIKLAR = [["İPC Uygulanan", "Kişi/Şirket"], ["İPC Uygulanan", "Şirket"], ["İPC Uygulanan"], ["İPC Uygulanan", "İlgili Ortaklık"], ["İlgili"], ["Ortaklık/Kişi Unvanı"], ["Adı Soyadı/Unvanı"], ["Portföy Yöneticisi", "Fonun Unvanı"], []];
  /** Kişinin satırı: [adı, satırları, çıktıda beklenen ölçü]. */
  const YAZIM: readonly (readonly [string, (kisi: string) => string[], RegExp])[] = [
    ["tutar sonda", (k) => [`${k} 500.000`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["numaralı", (k) => [`${k} 36******37 bilgi verilmemesi 500.000`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["kimlik numaralı", (k) => [`${k} 12*******34 bilgi verilmemesi 500.000`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["para sözüyle", (k) => [`${k} 500.000 TL`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["tutar ortada", (k) => [`${k} 500.000 bilgi verilmemesi`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["noktayla biten geniş satır", (k) => [`${k} hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle 500.000.`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["virgülle biten geniş satır", (k) => [`${k} özel durum açıklamasının geç yapılması ve bilgi verilmemesi, 500.000,`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["hücre hücre", (k) => [k, "bilgi", "verilmemesi", "500.000"], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["yüklemi ölçüden önce", (k) => [`${k} hakkında özel durum açıklamasının geç yapıldığı tespit edilmiştir ve ceza 500.000.`], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["ölçüsü sonraki hücrede yazan geniş satır", (k) => [`${k} hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle`, "500.000"], /Tabloda geçen farklı tutarlar: (?:400\.000, )?500\.000 TL/],
    ["süre", (k) => [`${k} 6 ay`], /Tabloda geçen farklı süreler: 6 ay/],
    ["süre satır kırığında", (k) => [`${k} 6`, "ay süreyle"], /Tabloda geçen farklı süreler: 6 ay/],
  ];
  test.each(YAZIM)("%s", (_, yaz, olcu) => {
    const gorunen: string[] = [];
    for (const kisi of KISI_SIRKET)
      for (const baslik of BASLIKLAR)
        for (const onceki of [[], ["Uydurma Gıda AŞ 46******37 bilgi verilmemesi 400.000"]])
          for (const ardi of [[], [ARDI], ALTLAR]) {
            const m = metni(...GIRIS, ...baslik, ...onceki, ...yaz(kisi), ...ardi);
            const kalan = m.replace(OZET, "");
            if (!olcu.test(m) || /[45]00\.000|(?<![0-9])6 ay|AŞ|Enerji|Fon(?!u)|Sütunlar|bilgi verilmemesi|görev|üyesi|Müdür|\*/u.test(kalan) || (m.match(OZET)?.length ?? 0) !== 1) gorunen.push([...baslik, ...onceki, ...yaz(kisi), "=>", kalan].join(" | "));
          }
    expect(gorunen.slice(0, 5)).toEqual([]);
  });

  test("özet: tutarlar ve süreler küçükten büyüğe ve bir kez, anılan maddeler", () => {
    const m = metni(...GIRIS, "İPC Uygulanan", "Kişi/Şirket", "Vergi Kimlik No", "Neden Olan Eylem", "Verilen İPC Tutarı", "Hasan YILMAZ 12*******34 6362 sayılı Kanun’un 103 üncü maddesinin ikinci fıkrası 1.500.000", "Örnekad Enerji AŞ 36******37 6362 sayılı Kanun’un 103 üncü maddesinin ikinci fıkrası 250.000,50", "Uydurma Gıda AŞ 46******37 bilgi verilmemesi 1.500.000");
    expect(m.split("\n").at(-1)).toBe("[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 250.000,50, 1.500.000 TL. Anılan maddeler: 6362 sayılı Kanun m. 103/2. Satırlar verilmedi: kişi mi şirket mi oldukları gösterilmez, resmî bağlantıdan açın]");
    const sure = metni(...GIRIS, "İşlem Yasağı Uygulanan Kişi", "Süre", "Hasan Yılmaz 2 yıl", "Ayşe Kaya 6 (altı) ay süreyle", "Hediye Karar 2 yıl");
    expect(sure.split("\n").at(-1)).toBe("[Yaptırım tablosu. Tabloda geçen farklı süreler: 6 ay, 2 yıl. Satırlar verilmedi: kişi mi şirket mi oldukları gösterilmez, resmî bağlantıdan açın]");
  });

  test("özette kimlik, vergi ve sıra numarası, tarih, internet adresi ve pay adedi yazmaz; başka para birimi geçiyorsa TL denmez", () => {
    const m = metni(...GIRIS, "İPC Uygulanan", "Kişi/Şirket", "Verilen İPC Tutarı", "1 Hasan Yılmaz 12345678901 12.03.2026 185.125.190.201 bilgi verilmemesi 500.000", "2 Örnekad Enerji AŞ 1234567890 1.250.000 adet pay 700.000 ABD Doları");
    expect(m.split("\n").at(-1)).toBe("[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 500.000, 700.000. Satırlar verilmedi: kişi mi şirket mi oldukları gösterilmez, resmî bağlantıdan açın]");
  });

  test("bölümü yaptırım olmayan kararda da yaptırım başlıklı tablo kapalıdır; öbür tablolar durur", () => {
    const m = metni("D. DİĞER ÖZEL DURUMLAR", "1. Diğer Kararlar", "İPC Uygulanan Şirket", "Verilen İPC Tutarı", "Örnekad Enerji AŞ 500.000");
    expect(m).toMatch(OZET);
    expect(m.replace(OZET, "")).not.toMatch(/AŞ|500\.000/);
    const ihrac = metni(ONAY, "1. Borçlanma Araçları", "İhraççı", "Türü", "Nominal", "Satış Türü", "Örnekad Enerji AŞ Tahvil 1.500.000 Nitelikli Yatırımcı");
    expect(ihrac).toContain("- […] Enerji AŞ Tahvil 1.500.000 Nitelikli Yatırımcı");
  });

  test("yüklemi olan cümlede tutar görünür; adın ardındaki unvan görünmez", () => {
    const m = metni(YAPTIRIM, "1. İdari Para Cezaları", "Kurulumuzca Hasan Demirbaş Maden Enerji AŞ hakkında 6362 sayılı Kanun’un 103 üncü maddesi uyarınca 500.000 TL idari para cezası", "uygulanmasına karar verilmiştir.");
    expect(m).toContain("Kurulumuzca […] hakkında 6362 sayılı Kanun’un 103 üncü maddesi uyarınca 500.000 TL idari para cezası uygulanmasına karar verilmiştir.");
    expect(metni(YAPTIRIM, "1. İdari Para Cezaları", "Kurulumuzca Örnekad (Enerji Holding AŞ) hakkında 500.000 TL idari para cezası uygulanmasına karar verilmiştir.")).toContain("[…] (Enerji Holding AŞ) hakkında 500.000 TL");
    const sure = metni(...GIRIS.slice(0, 2), "Aşağıdaki tabloda yer alan şahıslar hakkında, 6362 sayılı Kanun’un 101 inci maddesi uyarınca Borsa ve", "teşkilatlanmış diğer piyasalarda 2 yıl işlem yapma yasağı getirilmesine,", "İşlem Yasağı Uygulanan Kişi", "1. Hasan Yılmaz", "2. Ayşe Uydurmaz");
    expect(sure).toContain("2 yıl işlem yapma yasağı getirilmesine,");
    expect(sure).toContain("[Yaptırım tablosu. Satırlar verilmedi");
  });

  test("tablonun başlıksız ve ölçüsüz ilk satırı paragraf sanılmaz; tablodan önceki giriş durur", () => {
    const m = metni(...GIRIS, "V. YURT Uydurma Gıda Sanayi ve Ticaret AŞ yönetim kurulu üyesi", "Yönetim kurulu kararının açıklanmaması", "500.000");
    expect(m.replace(OZET, "")).not.toMatch(/AŞ|üyesi|açıklanmaması/);
    const giris = metni(...GIRIS.slice(0, 2), "Pay piyasasında gerçekleştirilen işlemler nedeniyle yapılan inceleme sonucunda aşağıdaki kişiler hakkında;", "Hasan Yılmaz 500.000");
    expect(giris).toContain("yapılan inceleme sonucunda aşağıdaki kişiler hakkında;");
  });

  test.each([
    ["kısa bültende paragrafa eklenebilecek geniş satır", ["Hediye Demirbaş (Uydurmasoy Tekstil A.Ş.) 1.928.596 Yönetim kurulu kararının açıklanmaması", ARDI]],
    ["tablonun ardından noktalı virgülle biten geniş satır", ["Uydurma Gıda AŞ 46******37 400.000", "Hasan Yılmaz (Örnekad Enerji AŞ yönetim kurulu üyesi) hakkında özel durum açıklamasının geç yapılması;", ARDI]],
    ["yalnız adlar", ["Hasan Yılmaz", "Ayşe Uydurmaz", ARDI]],
    ["yalnız adlar, ardında a) b)", ["Hasan Yılmaz", "Ayşe Uydurmaz", ...ALTLAR]],
  ])("tek özet: %s", (_, satirlar) => {
    const b = oku(YAPTIRIM, "1. İdari Para Cezaları", ...satirlar);
    expect(b).toHaveLength(1);
    expect(b[0]!.govde.match(OZET)).toHaveLength(1);
    expect(b[0]!.govde.replace(OZET, "")).not.toMatch(/1\.928\.596|400\.000|A\.?Ş|üyesi|açıklan|yapılması;/);
  });

  test("kararın başlığına düşen adın ardındaki unvan da gizlidir", () => {
    const m = metni(YAPTIRIM, "1. Hasan Demirbaş Maden Enerji AŞ", "bilgi verilmemesi", "500.000");
    expect(m).toContain("Tabloda geçen farklı tutarlar: 500.000 TL");
    expect(m.replace(OZET, "")).not.toMatch(/AŞ|Enerji|500\.000|verilmemesi/);
  });

  test("ölçüsü ve adı olmayan başlıksız düz yazı ancak yaptırım kararında tablo sayılır", () => {
    const DUZ = ["Denetim dönemi itibarıyla", "işlem yapılan varlıkların listesi."];
    const m = metni("F. DUYURU VE İLKE KARARLARI", "1. Kararlar", "Kurulumuzca alınması yasak varlıklara ilişkin aşağıdaki karar verilmiştir.", ...DUZ);
    expect(m).toContain("dönemi itibarıyla işlem yapılan varlıkların listesi.");
    expect(m).not.toMatch(OZET);
    expect(metni(...GIRIS, ...DUZ)).toMatch(OZET);
    // Belirsiz kararda ölçü ya da unvan yazan satır yine verilmez; ölçüsüz, yüklemsiz paragraf durur.
    const belirsiz = (...x: string[]): string => metni("F. DUYURU VE İLKE KARARLARI", "1. Kararlar", "Kurulumuzca alınması yasak varlıklara ilişkin aşağıdaki karar verilmiştir.", ...x);
    for (const x of [["Denetim dönemi itibarıyla 6 ay süreyle", "işlem yapılan varlıkların listesi."], ["Denetim dönemi itibarıyla", "Uydurma Gıda AŞ’nin işlem yaptığı varlıkların listesi."], ["Hasan Yılmaz hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle 6 ay süreyle"], ["Uydurma Gıda AŞ hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle.", "Hasan Yılmaz 6 ay"]]) {
      expect(belirsiz(...x).match(OZET), x[0]).toHaveLength(1);
      expect(belirsiz(...x).replace(OZET, ""), x[0]).not.toMatch(/6 ay|AŞ|verilmemesi/);
    }
    expect(belirsiz("Uydurma Gıda AŞ’nin başvurusunun değerlendirilmesinde esas alınacak hususlar ve bu hususlara ilişkin olarak yapılacak açıklamalar.")).toMatch(/değerlendirilmesinde esas alınacak hususlar .* açıklamalar\.$/);
    expect(metni(...GIRIS, "1 M. Araştırması çalışanı Şirket’in açıklama yapmaması").replace(OZET, "")).not.toMatch(/çalışanı/);
  });

  test("numaralı satır kararın başlığı sanılmaz: tutarı ve süresi yalnız özette yazar", () => {
    for (const satir of ["1. Hasan Yılmaz 500.000 TL", "1. Hasan Yılmaz 6 ay"]) expect(metni(YAPTIRIM, satir, "bilgi verilmemesi").replace(OZET, ""), satir).not.toMatch(/500\.000|6 ay/);
    const m = metni(YAPTIRIM, "1. Hasan Yılmaz 500.000 TL", "bilgi verilmemesi", "2. Hediye Karar 6 ay", "bilgi verilmemesi");
    expect(m.replace(OZET, "")).not.toMatch(/500\.000|6 ay/);
  });

  test("üstünde yalnız tarih ve başlık varsa karar altlarına bölünür", () => {
    const m = oku(YAPTIRIM, "1. İdari Para Cezaları", "Kurulumuzun 12.03.2026 tarih ve 15/456 sayılı kararı ile;", ...ALTLAR);
    expect(m.map((b) => b.baslik.split(" ")[0])).toEqual(["C.1.a", "C.1.b"]);
    for (const b of m) expect(b.govde).toContain("12.03.2026");
  });

  test("yaptırım dışında ardı ardına tablolar ayrı okunur: birinin başlığı öbürünü açmaz, kapatmaz", () => {
    const IHRAC = ["İhraççı", "Türü", "Nominal", "Satış Türü", "Örnekad Enerji AŞ Tahvil 1.500.000 Nitelikli Yatırımcı"];
    const FON = (kisi: string): string[] => ["Portföy Yöneticisi", "Fonun Unvanı", `${kisi} Örnekad Portföy Serbest Fon`];
    for (const tablolar of [[...IHRAC, ...FON("Hediye Karar")], [...FON("Hediye Karar"), ...IHRAC, ...FON("Hasan Maden")]]) {
      const m = metni(ONAY, "1. Borçlanma Araçları", ...tablolar);
      expect(m).toContain("- […] Enerji AŞ Tahvil 1.500.000 Nitelikli Yatırımcı");
      expect(m).not.toMatch(/Karar|Maden|Serbest/);
    }
  });

  test("yaptırım dışı tabloda kişi sütunu varsa tablo kapalıdır", () => {
    const fon = metni(ONAY, "1. Yatırım Fonu Payları", "Portföy Yöneticisi", "Fonun Unvanı", "Hasan BİRİNCİ Örnekad Portföy Serbest Fon", "Ayşe Maden Enerji Portföy Serbest Fon");
    expect(fon).toMatch(/verilmedi/);
    expect(fon).not.toMatch(/BİRİNCİ|Maden|Serbest/);
    const ozel = metni("D. DİĞER ÖZEL DURUMLAR", "Portföy Yöneticisi", "Fonun Unvanı", "Hasan SANAYİ Serbest (Döviz) Fon", "Ayşe Grup Örnekad Portföy Birinci Serbest Fon");
    expect(ozel).toMatch(/verilmedi/);
    expect(ozel).not.toMatch(/SANAYİ|Grup|Serbest/);
  });
});

describe("maske kararın yönünü değiştirmez", () => {
  /** Kararın yönünü taşıyan eylemler: olumlu ve olumsuz çekimleri birlikte görünür ya da birlikte gizlenir; hepsi görünür. */
  const EYLEMLER = "karşılan onaylan uygulan veril kaldırıl reddedil iptal_edil kabul_edil durdurul sonlandırıl uzatıl ertelen artırıl azaltıl devredil değiştiril açıklan kısıtlan engellen dağıtıl bulunul yapıl alın başlatıl düzeltil sunul bildiril tamamlan gerçekleştiril yenilen kapatıl yayımlan ödenil işlet".split(" ");
  const incemi = (kok: string): boolean => /[eiöü][^aeıioöuü]*$/.test(kok);
  const cek = (kok: string, ekler: string): string[] => ekler.split(" ").map((ek) => kok.replace("_", " ") + (incemi(kok) ? ek.replaceAll("a", "e").replaceAll("ı", "i") : ek));
  const OLUMSUZ = "maması mamasına mamasının mamasından mamasında mamış mamıştır mayan madığı madığından mamaktadır mayacağı mayacaktır maksızın madan";
  const OLUMLU = "ması masına masının masından masında maktadır";

  test("olumlu ve olumsuz bütün çekimler okunur", () => {
    const gizli = EYLEMLER.flatMap((kok) => [...cek(kok, OLUMSUZ), ...cek(kok, OLUMLU)]).filter((w) => spkMetniniSuz(`Başvurunun ${w} ve karar`) !== `Başvurunun ${w} ve karar`);
    expect(gizli).toEqual([]);
  });

  test.each([
    "Başvurunun olumlu karşılanmamasına karar verilmiştir.",
    "Başvuru olumlu karşılanmamıştır.",
    "Başvurunun olumlu karşılanmaması nedeniyle karar verilmiştir.",
    "Başvurusu olumlu karşılanmayan şirket hakkında karar verilmiştir.",
    "Talebin uygun bulunmamasına ve uygun görülmemesine karar verilmiştir.",
    "Başvurunun reddine, reddedilmemesine ve reddi kararının kaldırılmasına karar verilmiştir.",
    "Kurulumuzca kararın iptaline, iptali talebinin kabul edilmemesine karar verilmiştir.",
    "Kurulumuzca yasağın kaldırılmasına ve kaldırılmamasına karar verilmiştir.",
    "Kurulumuzca işlem yapılması uygun değildir ve izin verilmemiştir.",
  ])("%s", (metin) => {
    expect(spkMetniniSuz(metin)).toBe(metin);
  });

  test("yön söyleyen sözün ardı gizliyse o da gizlenir", () => {
    for (const w of ["olumlu", "olumsuz", "uygun", "kabul", "ret"]) {
      expect(spkMetniniSuz(`Başvurunun ${w} zqxwvlanmamasına karar verilmiştir.`), w).toBe("Başvurunun […] karar verilmiştir.");
      expect(spkMetniniSuz(`Başvurunun zqxw ${w} zqxwvlanmamasına karar verilmiştir.`), w).toBe("Başvurunun […] karar verilmiştir.");
    }
    expect(spkMetniniSuz("Kabul zqxwvlanmamasına karar verilmiştir.")).toBe("[…] karar verilmiştir.");
  });
});

describe("bölüm başlığı tanınmayınca karar kaybolmaz, yanlış bölüme bağlanmaz", () => {
  const KARAR = "1. Kurulumuzca yapılan başvurunun incelenmesi sonucunda talebin olumlu karşılanmasına karar verilmiştir.";
  const SUC = "1. Kurulumuzca yapılan inceleme sonucunda suç duyurusunda bulunulmasına karar verilmiştir.";
  const yerler = (...x: string[]): string[] => oku(...x).map((b) => b.baslik);

  test("küçük harfli ve tireli başlık, sıradaki harfle başlıyorsa bölüm açar", () => {
    expect(yerler("A. İzahname / İhraç Belgesi Onaylanan Sermaye Piyasası Araçları", KARAR, YAPTIRIM, SUC)).toEqual(["A.1 · İzahname ve ihraç belgesi onayları", "C.1 · Yaptırımlar: suç duyurusu"]);
    expect(yerler("A- DUYURULAR", KARAR, "B- YAPTIRIM VE TEDBİRLER", SUC)).toEqual(["A.1 · Duyuru ve ilke kararları", "B.1 · Yaptırımlar: suç duyurusu"]);
    expect(yerler(ONAY, KARAR, "B. Suç Duyurusu, İdari Para Cezası ile Diğer Yaptırım ve", "Tedbirler", SUC)).toEqual(["A.1 · İzahname ve ihraç belgesi onayları", "B.1 · Yaptırımlar: suç duyurusu"]);
    expect(yerler(ONAY, KARAR, "B. Yepyeni Örnekad Kararları", SUC).at(-1)).toBe("B.1 · Başlığı tanınmayan bölüm: suç duyurusu");
  });

  test("ilk tanınan başlıktan önceki satırlar süzülüp «Başlığı tanınmayan bölüm» olarak yazılır", () => {
    const b = oku("Yepyeni örnekad başlık", SUC, YAPTIRIM, SUC);
    expect(b.map((x) => x.baslik)).toEqual(["Başlığı tanınmayan bölüm", "Başlığı tanınmayan bölüm: suç duyurusu", "C.1 · Yaptırımlar: suç duyurusu"]);
    expect(b[1]!.govde).toContain("suç duyurusunda bulunulmasına karar verilmiştir.");
    expect(b.map((x) => x.govde).join("\n")).not.toMatch(/örnekad/i);
    expect(yerler(YAPTIRIM, SUC)).toEqual(["C.1 · Yaptırımlar: suç duyurusu"]);
  });

  test("satır başına düşen şirket eki ve baş harfli ad harfsiz bültende bölüm açmaz", () => {
    const CEZA = ["1. İdari Para Cezaları", "Kurulumuzca idari para cezası uygulanmasına karar verilmiştir.", "Hasan YILMAZ 200.000"];
    for (const satirlar of [["Uydurma Tekstil", "A.Ş. 46******37 BİLGİ VERİLMEMESİ 300.000"], ["A.B. YURT / UYDURMA HOLDİNG", "bilgi verilmemesi", "300.000"]]) {
      const b = oku(...CEZA, ...satirlar);
      expect(b, satirlar[0]).toHaveLength(1);
      expect(b[0]!.govde, satirlar[0]).toContain("tutarlar: 200.000, 300.000 TL");
    }
  });

  test("bölüm harfiyle başlayan ad bölüm açmaz", () => {
    const b = yerler(ONAY, "1. Kurulumuzca aşağıdaki kişiler hakkında karar verilmiştir.", "B. Demirbaş", "2. Kurulumuzca yapılan başvurunun olumlu karşılanmasına karar verilmiştir.");
    expect(b).toEqual(["A.1 · İzahname ve ihraç belgesi onayları", "A.2 · İzahname ve ihraç belgesi onayları"]);
  });
});

test("kişi listesindeki `-ler`, `-sı` ile biten soyadı kararı bölmez", () => {
  const LISTE = ["1. Hasan Yılmaz", "2. Ahmet Güler", "3. Ayşe Kaya", "4. Zeynep Taşçı", "5. Umut Arısı", "6. Deniz Akımı"];
  const b = oku(YAPTIRIM, "1. İşlem Yasakları", "Aşağıda yer alan kişiler hakkında işlem yasağı uygulanmasına karar verilmiştir.", ...LISTE, "2. Suç Duyuruları", "Kurulumuzca suç duyurusunda bulunulmasına karar verilmiştir.");
  expect(b.map((x) => x.baslik)).toEqual(["C.1 · Yaptırımlar: işlem yasağı", "C.2 · Yaptırımlar: suç duyurusu"]);
  expect(oku("D. DİĞER ÖZEL DURUMLAR", "1. Kararlar", "Aşağıda yer alan kişiler hakkında karar verilmiştir.", ...LISTE, "2. Diğer Kararlar", "Kurulumuzca karar verilmiştir.").map((x) => x.baslik.split(" ")[0])).toEqual(["D.1", "D.2"]);
  for (const baslik of ["İdari Para Cezaları", "Borçlanma Araçları", "Yatırım Fonu Payları", "Kira Sertifikaları"]) expect(oku(YAPTIRIM, "1. İşlem Yasakları", "Aşağıda yer alan kişiler hakkında karar verilmiştir.", ...LISTE, `2. ${baslik}`, "Kurulumuzca karar verilmiştir.").map((x) => x.baslik.split(" ")[0]), baslik).toEqual(["C.1", "C.2"]);
});

describe("kişiye götüren izler", () => {
  test.each([
    ["noktayla örtülmüş kimlik", "12.......34 kimlik numaralı", /[0-9]/],
    ["üç noktayla örtülmüş kimlik", "kimlik no 12…34 olan", /[0-9]/],
    ["harfle örtülmüş kimlik", "kimlik no 12xxxxxxx34 olan", /[0-9]/],
    ["sonu örtülmüş kimlik", "kimlik no 123456..... olan", /[0-9]/],
    ["doğum tarihi", "12/03/1975 doğumlu kişi hakkında", /[0-9]/],
    ["ayı yazılı doğum tarihi", "12 Mart 1975 doğumlu kişi hakkında", /[0-9]|Mart/],
    ["doğum yılı", "Ankara 1975 doğumlu kişi hakkında", /[0-9]/],
    ["önünde yazan doğum tarihi", "doğum tarihi: 12.03.1975 olan kişi hakkında", /[0-9]/],
    ["tırnaksız kanal adı", "Telegram üzerinden borsa hisse kanalı ile", /borsa|hisse/],
    ["platformun eki", "Telegram’da faaliyet gösteren yatırım kararı grubunda", /yatırım|kararı/],
    ["hesap adı", "Twitter isimli platformda pay piyasası hesabı üzerinden", /pay |piyasası/],
  ])("%s", (_, metin, iz) => {
    expect(spkMetniniSuz(metin)).not.toMatch(iz);
  });

  test("platformla kanal arasındaki olağan sözler ve öbür tarihler durur", () => {
    for (const metin of ["Telegram üzerinden açılan bir kanal ile", "sosyal medya hesapları üzerinden", "12.03.2026 tarihinde ve 1.500.000 TL tutarında", "5, 6, 7 ve 8 inci maddeleri"]) expect(spkMetniniSuz(metin)).toBe(metin.replace("Telegram", spkMetniniSuz("Telegram")));
  });

  test("noktayla örtülmüş kimlik tabloda da kişi işaretidir", () => {
    const m = metni(YAPTIRIM, "1. İdari Para Cezaları", "Kurulumuzca aşağıdaki tabloda yer alan cezaların uygulanmasına karar verilmiştir.", "İPC Uygulanan", "Kişi/Şirket", "Kimlik No", "İPC Tutarı", "Hasan Yılmaz 12.......34 bilgi verilmemesi 350.000", "Ayşe Kaya 56…78 bilgi verilmemesi 250.000");
    expect(m).toContain("[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 250.000, 350.000 TL.");
    expect(m.replace(OZET, "")).not.toMatch(/[23]50\.000|12|56/);
  });

  test("aynı maske yinelenince sayı «en az» diye yazılır: iki ayrı kişi olabilir", () => {
    const m = metni("D. DİĞER ÖZEL DURUMLAR", "1. Diğer Kararlar", "Kurulumuzca aşağıdaki tabloda yer alan işlemlere karar verilmiştir.", "Ad Soyad", "Kimlik No", "Hasan YILMAZ 12*******34", "Ayşe KAYA 12*******34", "Umut CAN 56*******78");
    expect(m).toContain("[Kişi listesi verilmedi: kimlik numarası yazan en az 2 kişi]");
    const eksik = metni("D. DİĞER ÖZEL DURUMLAR", "1. Diğer Kararlar", "Kurulumuzca aşağıdaki tabloda yer alan işlemlere karar verilmiştir.", "Ad Soyad", "Kimlik No", "Hasan YILMAZ 12*******34", "Ayşe KAYA");
    expect(eksik).toMatch(/\[Kişi listesi verilmedi\]$/);
  });

  test("kişi listesinin sayısı: satır başına düşen `2 nci` sıra numarası değildir", () => {
    const m = metni("D. DİĞER ÖZEL DURUMLAR", "1. Diğer Kararlar", "Kurulumuzca aşağıdaki tabloda yer alan işlemlere karar verilmiştir.", "Ad Soyad", "1 Hasan YILMAZ", "2 nci derece imza yetkisi");
    expect(m).toMatch(/\[Kişi listesi verilmedi: 1 kişi\]$/);
  });
});

describe("ikinci inceleme: özet yalnız bildiğini söyler", () => {
  const GIRIS = [YAPTIRIM, "1. İdari Para Cezaları", "Kurulumuzca yapılan inceleme sonucunda aşağıdaki tabloda yer alan işlemlerin uygulanmasına karar verilmiştir."];
  const YASAK = ["İşlem Yasağı Uygulanan Kişi", "Süre"];
  const ozeti = (...satirlar: string[]): string => metni(...GIRIS, ...satirlar).split("\n").at(-1)!;

  test("kayıt sayısı yazılmaz: sıra numaralı da olsa, her kayıt tek numara ve tutar taşısa da", () => {
    for (const satirlar of [
      ["1 Hasan YILMAZ 500.000", "2 Ayşe KAYA 300.000"],
      [...YASAK, "1. Hasan YILMAZ 6 ay", "2. Ayşe KAYA 1 yıl"],
      ["Hasan YILMAZ 12*******34 500.000 TL", "Uydurma Gıda AŞ 36******37 300.000 TL"],
      ["Hasan Yılmaz 12*******34 500.000 bilgi verilmemesi", "Ayşe Kaya 300.000"],
      ["Ayşe Yatırım", "Hasan Yılmaz 12*******34 100.000"],
    ]) expect(ozeti(...satirlar), satirlar.join("|")).toMatch(/^\[Yaptırım tablosu\. (?!.*(?:kayıt|[0-9] kişi))/);
  });

  const SERMAYE = ["Ortaklık", "Mevcut Sermaye", "Yeni Sermaye", "Örnekad Enerji AŞ 150.000.000 120.000.000", "Uydurma Gıda AŞ 80.000.000 60.000.000"];
  test.each([
    ["pay iptali", "E. DİĞER BAŞVURU SONUÇLARI", "Geri aldıkları payların iptali suretiyle sermaye azaltımına ilişkin başvuruların olumlu karşılanmasına karar verilmiştir."],
    ["ihraç belgesi iptali", ONAY, "Aşağıdaki şirketlerin ihraç belgelerinin iptaline karar verilmiştir."],
    ["yasak varlık", "B. FAALİYET İZNİ KARARLARI", "Alınması yasak olan varlıklara ilişkin başvuruların olumlu karşılanmasına karar verilmiştir."],
  ])("yaptırım olmayan bölümde satır durur: %s", (_, bolum, giris) => {
    const m = metni(bolum, "1. Sermaye", giris, ...SERMAYE);
    expect(m).toContain("- […] Enerji AŞ 150.000.000 120.000.000");
    expect(m).not.toMatch(/verilmedi/);
  });

  describe("yetki iptali ve tedbir, bölümü ne olursa olsun kapalıdır", () => {
    const BOLUM = [ONAY, "B. FAALİYET İZİNLERİ", "C. ORTAKLIK YAPISI DEĞİŞİKLİKLERİ", "D. DİĞER ÖZEL DURUMLAR", "E. DİĞER BAŞVURU SONUÇLARI", "F. DUYURU VE İLKE KARARLARI", "G. YEPYENİ ÖRNEKAD KONULAR"];
    const SATIRLAR = [["Şirket", "Hasan Yılmaz Uydurma Gıda AŞ 80.000.000", "Örnekad Enerji AŞ 60.000.000"], ["Ortaklık", "Süre", "Örnekad Enerji AŞ 6 ay", "Uydurma Gıda AŞ yöneticisi Hediye Karar 9 ay"], ["Kuruluş", "Örnekad Enerji AŞ", "Uydurma Gıda AŞ"]];
    test.each([
      "yetki belgelerinin iptaline", "faaliyet yetkilerinin iptal edilmesine", "türev araçlara ilişkin yetki belgesinin ve diğer belgelerinin iptaline", "portföy yöneticiliği faaliyet izinlerinin iptaline", "lisanslarının iptaline", "faaliyet izninin geri alınmasına",
      "faaliyetlerinin geçici olarak durdurulmasına", "faaliyetlerinin altı ay süreyle durdurulmasına", "faaliyetlerinin askıya alınmasına", "paylarının işlem sırasının durdurulmasına", "satışının durdurulmasına", "imza yetkilerinin kaldırılmasına", "yetkilerinin sınırlandırılmasına",
      "bağımsız denetim kuruluşları listesinden çıkarılmasına", "sicilden silinmesine", "tedbir uygulanmasına", "aşağıdaki tedbirlerin alınmasına", "ihtiyati tedbir kararı alınmasına", "işlem yapmalarının yasaklanmasına", "idari yaptırım uygulanmasına", "suç ihbarında bulunulmasına", "uyarılmasına", "görevden alınmasına", "internet sitelerine erişimin engellenmesine",
      // Araya sayı, madde, uzun gerekçe ya da sermaye işleminin sözü girer.
      "yetki belgelerinin, SPKn’nun 96 ncı maddesinin 1. fıkrası ile III-37.1 sayılı Tebliğ’in 33 üncü maddesinin birinci fıkrasının (a) bendi uyarınca iptaline", "yetki belgelerinin 1. fıkra uyarınca iptaline", "yetki belgelerinin III-37.1 sayılı Tebliğ uyarınca iptaline", "yetki belgelerinin ornekadsitesi.com adresindeki yayın nedeniyle iptaline", "yetki belgesinin ihraç ve halka arz işlemleri nedeniyle iptaline", "faaliyet izninin, paylarının izinsiz devredilmesi nedeniyle iptaline",
      "borsalarda işlem yapmalarının 6 (altı) ay süreyle yasaklanmasına", "görev yapmalarının yasaklanmasına", "faaliyetten men edilmesine", "listeden 2 yıl süreyle çıkarılmasına", "erişimin SPKn’nun 99 uncu maddesi uyarınca engellenmesine",
      // Sıfat olarak öne geçen söz.
      "iptal edilen yetki belgelerinin ilanına", "geçici olarak durdurulan faaliyetlerinin ilanına", "geri alınan faaliyet izinlerinin ilanına",
      "faaliyet izinlerinin kaldırılmasına", "yetki belgelerinin kapsamının daraltılmasına", "gerekli görülen tedbirlerin uygulanmasına", "disiplin cezası verilmesine", "cezalandırılmasına", "Cumhuriyet Başsavcılığına bildirilmesine", "malvarlıklarının dondurulmasına", "teminatlarının irat kaydedilmesine", "teminatlarının gelir kaydedilmesine", "tedrici tasfiyesine", "kayyım atanmasına", "kınanmasına", "işlem sırasının kapatılmasına", "faaliyetlerine son verilmesine", "yaptırıma tabi tutulmasına",
      // Üçüncü inceleme (M1).
      "yetki belgelerinin yürürlükten kaldırılmasına", "SPKn’nun 103 üncü maddesi uyarınca ceza verilmesine", "ceza kesilmesine", "cezaların uygulanmasına", "cezai işlem yapılmasına", "internet sitelerinin erişime kapatılmasına", "izinsiz sermaye piyasası faaliyetinde bulunduklarının tespit edildiğinin duyurulmasına",
      "yetki belgelerinin Kurul Kararıyla yürürlükten kaldırılmasına", "yetki belgelerinin Kurul kararı ile yürürlükten kaldırılmasına", "yetki belgelerinin ilke kararlarıyla yürürlükten kaldırılmasına", "yetki belgelerinin anılan Tebliğ’le yürürlükten kaldırılmasına", "yetki belgelerinin Kurul kararınca yürürlükten kaldırılmasına",
      "uyarı yazısı gönderilmesine", "haksız kazançlarının iadesinin istenmesine", "haksız kazancın iadesine", "yetki belgelerinin ip-\ntaline", "sermaye piyasası faaliyetlerine ilişkin yetki belge-\nlerinin iptaline",
    ])("%s", (soz) => {
      for (const bolum of BOLUM)
        for (const satirlar of SATIRLAR) {
          const m = metni(bolum, "1. Diğer Kararlar", ...`Kurulumuzca aşağıdaki tabloda yer alanların ${soz} karar verilmiştir.`.split("\n"), ...satirlar);
          const kalan = m.replace(OZET, "");
          expect(m.match(OZET), `${bolum} | ${satirlar[1]}\n${m}`).toHaveLength(1);
          expect(kalan, bolum).not.toMatch(/AŞ|[86]0\.000\.000|[69] ay(?! süreyle)|yöneticisi/);
          if (bolum[0] !== "F" && bolum[0] !== "G") expect(m, bolum).toContain("[Tablo verilmedi");
        }
    });

    test("başlığının sözü tanınmayan kararda da tablonun numaralı satırı yeni karar açmaz", () => {
      const NEDEN = "SPKn’nun 103 üncü maddesinin birinci fıkrası uyarınca";
      for (const bolum of [...BOLUM.slice(1), YAPTIRIM])
        for (const satirlar of [
          [`1. Uydurma Gıda AŞ (genel müdürü H. Karar) ${NEDEN} 17 ay süreyle`, `2. Örnekad Turizm ve Sanayi Ltd. Şti. ${NEDEN} süresiz süreyle`, `3. Örnekad Enerji AŞ ${NEDEN} 9 ay süreyle`],
          [`Uydurma Gıda AŞ (genel müdürü H. Karar) ${NEDEN} 17 ay süreyle`, `2. Örnekad Turizm ve Sanayi Ltd. Şti. ${NEDEN} süresiz süreyle`, `3. Örnekad Enerji AŞ ${NEDEN} 9 ay süreyle`],
          [`1. Uydurma Gıda AŞ (genel müdürü H. Karar) ${NEDEN} 17 ay süreyle.`, `2. Örnekad Turizm ve Sanayi Ltd. Şti. ${NEDEN} süresiz süreyle.`, `3. Örnekad Enerji AŞ ${NEDEN} 9 ay süreyle.`],
        ]) {
          const GIRISI = "Kurulumuzca aşağıdaki tabloda yer alanların faaliyetlerinin geçici olarak durdurulmasına karar verilmiştir.";
          for (const giris of [["1. Yatırım Örnekadları", GIRISI], [`1. ${GIRISI}`]]) {
            const m = metni(bolum, ...giris, "Kişi/Kuruluş", "Süre", ...satirlar);
            expect(m.replaceAll(OZET, "").replaceAll(/\[Tablo verilmedi[^\]]*\]/g, ""), `${bolum} | ${giris[0]} | ${satirlar[0]}`).not.toMatch(/AŞ|Şti|müdürü|süreyle/);
          }
        }
      // Cümleyle biten karardan sonraki numara yeni karardır; öncekinin türünü almaz.
      const b = oku("D. DİĞER ÖZEL DURUMLAR", "1. Kurulumuzca Uydurma Gıda AŞ’nin faaliyetlerinin geçici olarak durdurulmasına karar verilmiştir.", "2. Örnekad Enerji AŞ’nin aşağıdaki sermaye artırımı başvurusunun olumlu karşılanmasına karar verilmiştir.", ...SERMAYE);
      expect(b.map((x) => x.baslik.split(" ")[0])).toEqual(["D.1", "D.2"]);
      expect(b[1]!.govde).toContain("- […] Enerji AŞ 150.000.000 120.000.000");
    });

    test("soyadı başlık sözüyle aynı olan numaralı satır da öncekinin türünü alır", () => {
      for (const bolum of ["B. FAALİYET İZİNLERİ", "D. DİĞER ÖZEL DURUMLAR", "F. DUYURU VE İLKE KARARLARI"])
        for (const [ilk, ikinci] of [["1. ", "2. Hasan Payları"], ["1. ", "2. yetkilisi Hasan Payları"], ["", "2. yetkilisi Hasan Payları"]]) {
          const m = metni(bolum, "1. Diğer Kararlar", "Kurulumuzca aşağıdaki tabloda yer alanların faaliyet izinlerinin iptaline karar verilmiştir.", "Kişi/Kuruluş Unvanı Süre", `${ilk}V. UYGUN – Uydurma Gıda AŞ`, "12*******34 süresiz", ikinci!, "Uydurma Gıda AŞ", "12*******34 14 ay", "3. Örnekad Enerji AŞ", "46******37 9 ay");
          expect(m.replaceAll(/\[(?:Tablo|Yaptırım tablosu|Kişi listesi)[^\]]*\]/g, ""), `${bolum} | ${ilk}${ikinci}`).not.toMatch(/AŞ|14 ay|9 ay|yetkilisi/);
        }
      // Tablodan sonra gelen gerçek başlık kendi kararını açar.
      const b = oku("D. DİĞER ÖZEL DURUMLAR", "1. Yetki Belgesi İptalleri", "Uydurma Gıda AŞ 6 ay", "2. Halka Arz Edilecek Paylar", "Aşağıdaki başvuruların olumlu karşılanmasına karar verilmiştir.", ...SERMAYE);
      expect(b.at(-1)!.govde).toContain("- […] Enerji AŞ 150.000.000 120.000.000");
    });

    // Adet basamak basamak artar: üstel bir kalıp geniş eşiği küçük adette aşar, sınama takılıp kalmaz.
    describe("tutar, kısaltma ve tarih dizisi kalıpları kilitlemez", () => {
      const DIZI = ["1,000,", "1 000 ", "1000 ", "2,5 milyon ", "05.11.2026-", "Aa Bb ", "H. ", "1.000 ", "250.000 ", "1.250.000,50 TL ", "1.000.000.000.", "A.Ş. ", "T.C. ", "1.1.2026 ", "md. 1.a. ", "III-37.1 ", "a.b.c.", "1. ", "Uydurma A.Ş. 1.000 "];
      test.each(["sermaye", "yetki", "faaliyet", "işlem", "belge", "pay", "listeden", "ceza", "izinsiz", "erişime", "Aa", "1", "1,", "1.", "milyon"])("boşluksuz: %s", (soz) => {
        for (const adet of [200, 400, 800, 1600]) {
          const t = performance.now();
          spkBulteni(["2026/77 05/11/2026", "D. DİĞER ÖZEL DURUMLAR", "1. Diğer Kararlar", `Kurulumuzca ${soz.repeat(adet)} ${soz.repeat(adet)}`].join("\n"), { sayi: "2026/77", eksik: false });
          expect(performance.now() - t, `${soz} × ${adet}`).toBeLessThan(2000);
        }
      });
      test.each(["izinsiz", "izinsiz faaliyet", "erişime", "ceza", "verilen", "haksız", "yetki belgesinin yürürlükten", "faaliyet", "işlem", "satış", "hizmet", "görev", "yetki", "lisans", "izin", "izni", "listeden", "sicilden", "erişim", "teminat", "görevden", "iptal edilen", "durdurulan", "sermaye", "belge", "pay sahibi", "[…]"])("%s", (soz) => {
        for (const bas of [["D. DİĞER ÖZEL DURUMLAR"], ["F. DUYURU VE İLKE KARARLARI"], []])
          for (const dizi of DIZI)
            for (const adet of [16, 20, 24, 28, 64, 400]) {
              const metin = ["2026/77 05/11/2026", ...bas, "1. Diğer Kararlar", `Kurulumuzca ${soz} ${dizi.repeat(adet)}`].join("\n");
              const t = performance.now();
              spkBulteni(metin, { sayi: "2026/77", eksik: false });
              expect(performance.now() - t, `${bas[0] ?? "harfsiz"} | ${soz} | ${dizi} × ${adet}`).toBeLessThan(2000);
            }
      });
    });

    test("başlıkta söylenen tedbir de kapatır", () => {
      for (const sutun of [["Şirket", "Uygulanan Tedbir"], ["Tedbir Uygulanan", "Şirket"], ["Şirket", "Verilen Ceza"], ["Şirket", "Ceza Tutarı"], ["Kesilen Ceza", "Şirket"], ["Şirket", "Uygulanan Ceza"]]) {
        const m = metni("B. FAALİYET İZİNLERİ", "1. Diğer Kararlar", ...sutun, "Uydurma Gıda AŞ 80.000.000");
        expect(m, sutun.join("|")).toContain("[Tablo verilmedi. Tabloda geçen farklı tutarlar: 80.000.000 TL.");
        expect(m, sutun.join("|")).not.toMatch(/AŞ|Yaptırım/);
      }
    });

    test.each([
      ["payların iptali, yetkilendirilen yönetim kurulu", "Yönetim kurulunun yetkilendirilmesi ve geri alınan payların iptali suretiyle sermaye azaltımına ilişkin başvuruların olumlu karşılanmasına karar verilmiştir."],
      ["izin verilen geri alım", "Payların geri alınması için izin verilen başvuruların ve geri alınan payların iptalinin olumlu karşılanmasına karar verilmiştir."],
      ["ihraç belgesi", "İhraç belgelerinin iptaline ve yeni ihraç belgesi verilmesine karar verilmiştir."],
      ["gerekli tedbirler", "Yatırımcıların korunması için gerekli her türlü tedbirin alınması kaydıyla başvuruların olumlu karşılanmasına karar verilmiştir."],
      ["Kurul kaydından çıkarma", "Aşağıdaki şirketlerin kendi başvuruları üzerine Kurul kaydından çıkarılmasına karar verilmiştir."],
      ["rüçhan hakkı", "Yönetim kurulunun yetkilendirilmesine ve yeni pay alma haklarının kısmen veya tamamen kısıtlanmasına ilişkin başvuruların olumlu karşılanmasına karar verilmiştir."],
      ["satışta rüçhan hakkı", "Payların halka arz yoluyla satışına ve mevcut ortakların yeni pay alma haklarının tamamen kısıtlanmasına ilişkin başvuruların olumlu karşılanmasına karar verilmiştir."],
      ["imtiyaz", "Yetki verilmesine ve imtiyazların kaldırılmasına ilişkin esas sözleşme değişikliklerinin olumlu karşılanmasına karar verilmiştir."],
      ["yürürlükten kaldırma", "Yetkili kuruluşlara ilişkin ilke kararının yürürlükten kaldırılmasına karar verilmiştir."],
      ["tebliğin yürürlükten kaldırılması", "Yetkili kuruluşlara ilişkin Tebliğ’in yürürlükten kaldırılmasına karar verilmiştir."],
      ["ilke kararı yürürlükten kaldırıldı", "Yetkili kuruluşlara ilişkin ilke kararı yürürlükten kaldırılmıştır."],
      ["yönetmeliğin yürürlükten kaldırılması", "Yetkili kuruluşlara ilişkin yönetmeliğin yürürlükten kaldırılmasına karar verilmiştir."],
      ["izinsiz olmayan faaliyet", "Portföy yöneticiliği faaliyetinde bulunmak üzere izin verilmesine karar verilmiştir."],
      ["cezai şart uygulanması", "Sözleşmede cezai şart uygulanmasına ilişkin değişikliğin olumlu karşılanmasına karar verilmiştir."],
      ["payların iptaline izin", "Geri alınan payların iptaline izin verilmesine karar verilmiştir."],
      ["izin ve geri alma", "Faaliyet izni verilmesine ve kendi paylarının geri alınmasına ilişkin başvuruların olumlu karşılanmasına karar verilmiştir."],
      ["iptal edilen paylar", "İptal edilen payların yerine izin verilen payların ihracına ilişkin başvuruların olumlu karşılanmasına karar verilmiştir."],
      ["iptal başka cümlede", "Ortaklıklara faaliyet izni verilmiştir. Önceki kararın iptaline karar verilmiştir."],
      ["çıkarılmış sermaye", "Listeden seçilen şirketlerin çıkarılmış sermayesinin artırılmasına karar verilmiştir."],
      ["cezai şart", "Sözleşmedeki cezai şart hükümlerinin değiştirilmesine karar verilmiştir."],
      ["olumsuz başvuru", "Başvurularının olumsuz karşılanmasına ve işlemden kaldırılmasına karar verilmiştir."],
    ])("yaptırım dışı söz tabloyu kapatmaz: %s", (_, giris) => {
      for (const bolum of [ONAY, "B. FAALİYET İZİNLERİ", "D. DİĞER ÖZEL DURUMLAR", "E. DİĞER BAŞVURU SONUÇLARI"]) expect(metni(bolum, "1. Sermaye", giris, ...SERMAYE), bolum).toContain("- […] Enerji AŞ 150.000.000 120.000.000");
    });
  });

  test("duyuruda ve harfsiz bültende yaptırım sözü dardır; kararsız kalınan tablonun satırı yine verilmez, adı «Tablo verilmedi»dir", () => {
    for (const bas of [["F. DUYURU VE İLKE KARARLARI"], []]) {
      const kararsiz = metni(...bas, "1. Sermaye", "Alınması yasak olan varlıklara ilişkin aşağıdaki işlemlere karar verilmiştir.", ...SERMAYE);
      expect(kararsiz).toContain("[Tablo verilmedi. Tabloda geçen farklı tutarlar: 60.000.000, 80.000.000, 120.000.000, 150.000.000 TL. Satırlar kişi ya da şirket olabilir, resmî bağlantıdan açın]");
      expect(kararsiz).not.toMatch(/Yaptırım tablosu|AŞ/);
      for (const soz of ["idari para cezası uygulanmasına", "işlem yapma yasağı getirilmesine", "suç duyurusunda bulunulmasına", "yetki belgelerinin iptaline"]) {
        const kesin = metni(...bas, "1. Kararlar", `Kurulumuzca aşağıdakiler hakkında ${soz} karar verilmiştir.`, "Uydurma Gıda AŞ 80.000.000");
        expect(kesin, soz).toContain("[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 80.000.000 TL.");
      }
    }
    const obur = metni("D. DİĞER ÖZEL DURUMLAR", "1. İdari Para Cezaları", "Uydurma Gıda AŞ 80.000.000");
    expect(obur).toContain("[Tablo verilmedi. Tabloda geçen farklı tutarlar: 80.000.000 TL.");
    expect(obur).not.toMatch(/Yaptırım tablosu|AŞ/);
  });

  test.each([
    ["6 Ay", "6 ay"], ["6 AY", "6 ay"], ["2 Yıl", "2 yıl"], ["2 YIL", "2 yıl"], ["6 (Altı) Ay", "6 ay"], ["6 (altı) aylık", "6 ay"], ["altı ay", "6 ay"], ["Altı (6) ay süreyle", "6 ay"], ["on sekiz ay", "18 ay"], ["3 aylık", "3 ay"], ["2 yıla kadar", "2 yıl"],
    ["süresiz", "süresiz"], ["Süresiz", "süresiz"], ["1 yıl 6 ay", "1 yıl 6 ay"], ["1 Yıl 6 Ay", "1 yıl 6 ay"], ["1 yıl ve 6 ay", "1 yıl 6 ay"], ["bir yıl altı ay", "1 yıl 6 ay"], ["15 gün", "15 gün"],
  ])("süre: %s", (yazi, beklenen) => {
    expect(ozeti(...YASAK, `Hasan YILMAZ ${yazi}`)).toContain(`[Yaptırım tablosu. Tabloda geçen farklı süreler: ${beklenen}. Satırlar`);
    const iki = ozeti(...YASAK, `Hasan YILMAZ ${yazi}`, "Ayşe KAYA 9 ay");
    for (const s of [beklenen, "9 ay"]) expect(iki).toMatch(new RegExp(`süreler: (?:[^.]*, )?${s}(?:,|\\. Satırlar)`));
  });

  test("satır kırığı süreyi bölmez", () => {
    expect(ozeti(...YASAK, "Hasan YILMAZ 18 (on", "sekiz) ay", "Ayşe KAYA 1", "yıl 6", "ay")).toContain("farklı süreler: 18 ay, 1 yıl 6 ay. Satırlar");
  });

  test.each(["2,5 milyon TL", "750 bin TL", "5 milyon Türk Lirası", "1,2 milyar lira", "yüzbin TL", "950,00", "1,250,000.00", "1 250 000"])("okunamayan tutar söylenir: %s", (tutar) => {
    const [tek, iki] = [ozeti("Hasan YILMAZ bilgi verilmemesi " + tutar), ozeti("Hasan YILMAZ bilgi verilmemesi " + tutar, "Ayşe KAYA bilgi verilmemesi 100.000 TL")];
    expect(tek).toMatch(/^\[Yaptırım tablosu\. Kimi tutar okunamadı\. Satırlar/);
    expect(iki).toMatch(/^\[Yaptırım tablosu\. Tabloda geçen farklı tutarlar: 100\.000 TL\. Kimi tutar okunamadı\. Satırlar/);
  });

  test("ayraçsız düz sayı, tablo tutar yazıyorsa okunmayan tutardır; yazmıyorsa numara olabilir", () => {
    expect(ozeti("İPC Uygulanan", "Verilen İPC Tutarı", "Hasan YILMAZ 1250000")).toMatch(/^\[Yaptırım tablosu\. Kimi tutar okunamadı\./);
    expect(ozeti("Hasan YILMAZ 1250000", "Ayşe KAYA 100.000 TL")).toContain("tutarlar: 100.000 TL. Kimi tutar okunamadı.");
    expect(ozeti(...YASAK, "Hasan YILMAZ 12*******34 12345678", "Ayşe KAYA 6 ay")).not.toContain("okunamadı");
  });

  test("tutar olmayan sayı «okunamadı» dedirtmez", () => {
    for (const satir of ["Hasan YILMAZ bilgi verilmemesi 05.11.2026", "Hasan YILMAZ 12*******34", "Hasan YILMAZ sicil no 123456", "Hasan YILMAZ SPKn m. 103/1", "Hasan YILMAZ yıl 2026", "Hasan YILMAZ pay oranı %25,50", "Hasan YILMAZ karar 2026/1234"]) expect(ozeti(satir, "Ayşe KAYA 100.000 TL"), satir).not.toContain("okunamadı");
  });

  test("süre sütunundaki tarih aralığı okunmaz, söylenir", () => {
    for (const aralik of [["05.11.2026-05.05.2027"], ["05.11.2026 – 05.05.2027"], ["05/11/2026 ile 05/05/2027"], ["05.11.2026 -", "05.05.2027"], ["05.11.2026", "- 05.05.2027"]]) {
      expect(ozeti(...YASAK, `Hasan YILMAZ ${aralik[0]}`, ...aralik.slice(1), "Ayşe KAYA 6 ay"), aralik[0]).toContain("Tabloda geçen farklı süreler: 6 ay. Kimi süre okunamadı. Satırlar");
    }
    for (const bas of [[], ["Yaptırım Muhatabı Listesi", "Vergi Kimlik No", "Süre"]]) expect(ozeti(...bas, "Ayşe KAYA 12*******34 6 ay", "Hasan YILMAZ 12*******34 05.11.2026-05.05.2027"), bas[0]).toContain("Kimi süre okunamadı");
    expect(ozeti("Hasan YILMAZ 05.11.2026-05.05.2027 bilgi verilmemesi 8 gün 500.000")).not.toContain("okunamadı");
  });

  test("aynı değerin iki yazımı tek tutardır, ayraçlı yazım seçilir", () => {
    for (const satirlar of [["Hasan YILMAZ 1.250.000 TL", "Ayşe KAYA 1250000 TL"], ["Ayşe KAYA 1250000 TL", "Hasan YILMAZ 1.250.000 TL"], ["Hasan YILMAZ 1.250.000", "Ayşe KAYA 1 250 000 TL"], ["Hasan YILMAZ 1.250.000 TL", "Ayşe KAYA 1.250.000,00 TL"]]) expect(ozeti(...satirlar), satirlar[0]).toContain("Tabloda geçen farklı tutarlar: 1.250.000 TL. Satırlar");
    expect(ozeti("Hasan YILMAZ 1.250.000 TL", "Ayşe KAYA 1.250.000,50 TL")).toContain("tutarlar: 1.250.000, 1.250.000,50 TL.");
  });

  test("baş harfle biten satır cümleyi bitirmez", () => {
    for (const harf of ["H.", "A. H."]) {
      const m = metni(YAPTIRIM, "1. Suç Duyuruları", `Kurulumuzca yapılan inceleme sonucunda Uydurma Gıda AŞ’nin yönetim kurulu üyesi olan ${harf}`, "Demirbaş hakkında suç duyurusunda bulunulmasına karar verilmiştir.");
      expect(m, harf).not.toMatch(OZET);
      expect(m, harf).not.toMatch(/Demirbaş/);
      expect(m, harf).toMatch(/yönetim kurulu üyesi olan .*hakkında suç duyurusunda bulunulmasına karar verilmiştir\.$/);
    }
    // Yaptırım sözü geçen kararda da, bölümü ne olursa olsun.
    const onlem = metni("E. DİĞER BAŞVURU SONUÇLARI", "1. Diğer Kararlar", "Kurulumuzca yapılan inceleme sonucunda Uydurma Gıda AŞ’nin yönetim kurulu üyesi olan H.", "Demirbaş hakkında tedbir uygulanmasına karar verilmiştir.");
    expect(onlem).toMatch(/yönetim kurulu üyesi olan .*hakkında tedbir uygulanmasına karar verilmiştir\.$/);
    expect(onlem).not.toMatch(/Demirbaş/);
    // Unvanla ve birden çok harfli kısaltmayla biten satır biter.
    for (const ek of ["A.Ş.", "A. Ş.", "T.A.O."]) expect(metni(ONAY, "1. Diğer Kararlar", `Kurulumuzca yapılan değerlendirme sonucunda izahnamesi onaylanan ortaklığın unvanı Uydurma Gıda ${ek}`, "Şirket hakkında inceleme yapılmasına ve sonucun kamuya duyurulmasına karar verilmiştir.")).toMatch(new RegExp(`${ek.replaceAll(".", "\\.")}\\nŞirket hakkında`));
    expect(metni(...GIRIS, "Kurulumuzca yapılan inceleme sonucunda hakkında işlem yapılmasına karar verilen şirket: Uydurma Gıda A.Ş.", "Hasan YILMAZ 100.000 TL").match(OZET)).toHaveLength(1);
    for (const ek of ["S.A.", "N.V.", "B.V.", "A. Ş."]) expect(metni(YAPTIRIM, "1. İdari Para Cezaları", `Kurulumuzca işlemlerin uygulanmasına karar verilmiştir. Aracılık eden kuruluşun unvanı: Uydurma Finance ${ek}`, "Hasan YILMAZ 100.000 TL"), ek).toMatch(/uygulanmasına karar verilmiştir\. .*\n\[Yaptırım tablosu\. Tabloda geçen farklı tutarlar: 100\.000 TL/);
  });

  test("yaptırım olmayan kararda tek harfle ya da kısaltmayla biten cümle tablonun ilk satırını yutmaz", () => {
    for (const bolum of ["E. DİĞER BAŞVURU SONUÇLARI", "F. DUYURU VE İLKE KARARLARI"])
      for (const son of ["Uydurma Finance S.A.", "Uydurma Finance B.V.", "Uydurma Finance N.V.", "Uydurma Finance A.B.", "Uydurma Bakanlığı T.C.", "Ek B.", "Hasan Y."]) {
        const m = metni(bolum, "1. Diğer Kararlar", `Kurulumuzca değerlendirilen başvuruya ilişkin payların satışına aracılık eden kuruluş ${son}`, "Hasan YILMAZ Örnekad Enerji AŞ 100.000", "Ayşe KAYA Uydurma Gıda AŞ 200.000");
        expect(m, `${bolum} | ${son}`).toMatch(/aracılık eden kuruluş [^\n]*\n\[(?:Kişi listesi|Tablo) verilmedi/);
        expect(m, `${bolum} | ${son}`).not.toMatch(/00\.000|AŞ/);
      }
  });

  test("süre okunamadıysa söylenir; süre aranmayan tabloda söylenmez", () => {
    for (const satir of ["Hasan YILMAZ bir buçuk yıl", "Hasan YILMAZ 1,5 yıl", "Hasan YILMAZ"]) expect(ozeti(...YASAK, satir, "Ayşe KAYA"), satir).toBe("[Yaptırım tablosu. Süre okunamadı. Satırlar verilmedi: kişi mi şirket mi oldukları gösterilmez, resmî bağlantıdan açın]");
    expect(ozeti(...YASAK, "Hasan YILMAZ bir buçuk yıl", "Ayşe KAYA 9 ay")).toContain("Tabloda geçen farklı süreler: 9 ay. Kimi süre okunamadı. Satırlar");
    expect(ozeti("Hasan YILMAZ işlem yapma yasağı", "Ayşe KAYA")).toContain("Süre okunamadı");
    expect(ozeti("Kişi/Şirket", "Süre", "Hasan YILMAZ bilgi verilmemesi 500.000")).toContain("Süre okunamadı");
    expect(ozeti("Hasan YILMAZ bildirimin süresinde yapılmaması 500.000")).not.toContain("okunamadı");
    expect(ozeti("Hasan YILMAZ işlem yapma yasağına aykırılık 500.000")).not.toContain("okunamadı");
    expect(ozeti("Hasan YILMAZ onay verilmemesi 500.000")).not.toContain("süre");
  });

  test.each([
    ["a) Hasan YILMAZ yönetim kurulu üyesi olarak yaptığı işlemler nedeniyle altı aylığına", "b) Uydurma Gıda AŞ internet sitesi üzerinden yaptığı işlemler nedeniyle"],
    ["Hasan YILMAZ internet sitesi üzerinden izinsiz sermaye piyasası faaliyetinde bulunulması ve kazanç elde edilmesi", "Uydurma Gıda AŞ internet sitesi üzerinden izinsiz sermaye piyasası faaliyetinde bulunulması ve yayın yapılması"],
    ["1 Hasan YILMAZ internet sitesi üzerinden izinsiz sermaye piyasası faaliyetinde bulunulması ve kazanç elde edilmesi", "2 Uydurma Gıda AŞ internet sitesi üzerinden izinsiz sermaye piyasası faaliyetinde bulunulması ve yayın yapılması"],
    ["Uydurma Gıda AŞ internet sitesi üzerinden izinsiz sermaye piyasası faaliyetinde bulunulması ve yayın yapılması,", "Hasan YILMAZ internet sitesi üzerinden izinsiz sermaye piyasası faaliyetinde bulunulması ve kazanç elde edilmesi."],
  ])("ölçüsüz ve yüklemsiz geniş satır da tablodur: %s", (...satirlar) => {
    const m = metni(...GIRIS, ...satirlar);
    expect(m.match(OZET)).toHaveLength(1);
    expect(m.replace(OZET, "")).not.toMatch(/AŞ|internet|üyesi|yaptığı/);
  });

  test("tablonun ardından gelen ölçüsüz geniş satır, ardındaki cümleye eklenmez", () => {
    for (const [satir, ardi] of [["Uydurma Gıda AŞ hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle", "Kurulumuzca Şirket hakkında ayrıca inceleme yapılmasına karar verilmiştir."], ["Uydurma Gıda AŞ özel durum açıklamasının geç yapılması nedeniyle", "Ayrıca Şirket hakkında inceleme yapılmasına karar verilmiştir."]] as const) {
      for (const onu of [["Hasan YILMAZ", "bilgi verilmemesi"], ["Hasan YILMAZ 400.000", "geç yapılmıştır"], ["a) Hasan YILMAZ özel durum açıklamasının geç yapılması nedeniyle"]]) {
        const m = metni(...GIRIS, ...onu, `${onu.length === 1 ? "b) " : ""}${satir}`, ardi);
        expect(m.replace(OZET, ""), ardi).not.toMatch(/AŞ|geç yapılması/);
        expect(m, ardi).toContain("karar verilmiştir.");
      }
    }
  });

  test("numaralı tek satır, önünde sütun başlığı olmasa da ardındaki cümleye eklenmez", () => {
    for (const no of ["1. ", "1) ", "1 "])
      for (const satir of [["Uydurma Gıda A.Ş. HEDİYE KARAR hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle"], ["Uydurma Gıda A.Ş. HEDİYE KARAR hakkında özel durum açıklamasının geç", "yapılması ve ilgililere bilgi verilmemesi nedeniyle"]])
        for (const ardi of ["Kurulumuzca Şirket hakkında ayrıca inceleme yapılmasına karar verilmiştir.", "Ayrıca Şirket hakkında inceleme yapılmasına karar verilmiştir."])
          for (const [bolum, soz] of [["B. FAALİYET İZİNLERİ", "faaliyet izinlerinin iptaline"], ["D. DİĞER ÖZEL DURUMLAR", "tedbir uygulanmasına"], [YAPTIRIM, "idari para cezası uygulanmasına"]] as const) {
            const m = metni(bolum, "1. Diğer Kararlar", `Kurulumuzca aşağıdaki tabloda yer alanların ${soz} karar verilmiştir.`, no + satir[0], ...satir.slice(1), ardi);
            expect(m.replace(OZET, ""), `${bolum} | ${no} | ${ardi}`).not.toMatch(/A\.Ş|geç yapılması|nedeniyle/);
            expect(m).toContain("inceleme yapılmasına karar verilmiştir.");
          }
    // Tarihle başlayan satır sıra numarası taşımaz: cümle sürer.
    expect(metni(YAPTIRIM, "1. Diğer Kararlar", "15 Ocak 2026 tarihinde yapılan incelemede tespit edilen işlemler ve açıklanan gerekçeler nedeniyle", "Kurulumuzca Şirket hakkında inceleme yapılmasına karar verilmiştir.")).toContain("15 Ocak 2026 tarihinde");
  });

  test("nedenle kalan tek satır, ardındaki cümleye eklenmez", () => {
    for (const no of ["1) ", ""]) {
      const m = metni(...GIRIS, `${no}Uydurma Gıda AŞ’nin genel müdürü Hasan YILMAZ hakkında özel durum bilgisi verilmemesi`, "Kurulumuzca Şirket hakkında ayrıca inceleme yapılmasına karar verilmiştir.");
      expect(m.replace(OZET, ""), no).not.toMatch(/AŞ|müdürü/);
    }
  });

  test("tablonun numaralı satırı yeni karar açmaz", () => {
    const [A, B] = ["Hasan YILMAZ", "Uydurma Gıda AŞ’nin genel müdürü Ayşe KAYA"];
    for (const satirlar of [
      [`1. ${A} 500.000`, `2. ${B} 300.000`],
      [`1. ${A} bilgi verilmemesi`, `2. ${B} bilgi verilmemesi`],
      [`1. ${A} 6 ay`, `2. ${B} 1 yıl`],
      [`1. ${A} hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle`, `2. ${B} hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi nedeniyle`],
      [`${A} 500.000`, `2. ${B} 300.000`],
      [`${A} bilgi verilmemesi`, `2. ${B} 12*******34 bilgi verilmemesi`],
      [`${A} 500.000`, `2. ${B} 300.000 hakkında bilgi verilmemesi nedeniyle.`],
    ]) {
      const b = oku(...GIRIS, ...satirlar, "2. Suç Duyuruları", "Kurulumuzca suç duyurusunda bulunulmasına karar verilmiştir.");
      expect(b.map((x) => x.baslik.split(" ")[0]), satirlar.join("|")).toEqual(["C.1", "C.2"]);
      expect(b[1]!.govde, satirlar.join("|")).toMatch(/suç duyurusunda bulunulmasına karar verilmiştir\.$/);
      expect(b[1]!.govde, satirlar.join("|")).not.toMatch(OZET);
      expect(b[0]!.govde.match(OZET), satirlar.join("|")).toHaveLength(1);
      expect(b[0]!.govde.replace(OZET, ""), satirlar.join("|")).not.toMatch(/AŞ|müdürü|bilgi/);
    }
    expect(metni(...GIRIS, "Hasan YILMAZ 500.000", "2. Uydurma Gıda AŞ (Yönetim Kurulu Üyesi Ayşe KAYA)", "bilgi verilmemesi", "300.000").replace(OZET, "")).not.toMatch(/AŞ|Üyesi/);
    // Bölümü yaptırım olmayan kararda da öyle: satır, önceki karar gibi kapalıdır.
    const [A2, B2, C2] = ["Hasan YILMAZ 12*******34 500.000 bilgi verilmemesi;", "2. Ayşe KAYA çalışanı 400.000 bilgi verilmemesi;", "3. Hasan Yararı/Uydurma Gıda AŞ 300.000 Şirket’in açıklama yapmaması;"];
    for (const bolum of [YAPTIRIM, "D. DİĞER ÖZEL DURUMLAR", "F. DUYURU VE İLKE KARARLARI"]) expect(metni(bolum, "1. İdari Para Cezaları", "Unvanı", A2, B2, C2).replaceAll(OZET, ""), bolum).not.toMatch(/AŞ|00\.000|çalışanı|yapmaması/);
    // Tutarı satır sonuna düşen gerçek karar bölünür.
    const gercek = oku(YAPTIRIM, "1. İdari Para Cezaları", "Kurulumuzca karar verilmiştir.", "2. Uydurma Gıda AŞ hakkında bilgi verilmemesi nedeniyle 500.000", "TL idari para cezası uygulanmasına karar verilmiştir.");
    expect(gercek.map((x) => x.baslik.split(" ")[0])).toEqual(["C.1", "C.2"]);
  });

  test("yükleme benzeyen büyük harfli söz cümle yapmaz", () => {
    const m = metni(...GIRIS, "Hasan Uygulanmasına; Uydurma Gıda AŞ hakkında özel durum açıklamasının geç yapılması ve bilgi verilmemesi");
    expect(m.replace(OZET, "")).not.toMatch(/AŞ|geç yapılması/);
  });

  test("a), b) altlarının önündeki ölçüsüz tablo da altlarda yinelenmez", () => {
    const ALTLAR = ["a) Kurulumuzca Şirket hakkında inceleme yapılmasına karar verilmiştir.", "b) Kurulumuzca Şirket hakkında işlem yapılmasına karar verilmiştir."];
    for (const satirlar of [["Hasan YILMAZ bilgi verilmemesi", "Uydurma Gıda AŞ bilgi verilmemesi"], ["Enerji Yatırım Holding AŞ bilgi verilmemesi", "Gıda Sanayi ve Ticaret AŞ bilgi verilmemesi"]]) {
      const b = oku(YAPTIRIM, "1. İdari Para Cezaları", ...satirlar, ...ALTLAR);
      expect(b, satirlar[0]).toHaveLength(1);
      expect(b[0]!.govde.replace(OZET, ""), satirlar[0]).not.toMatch(/AŞ|bilgi/);
    }
    expect(oku("D. DİĞER ÖZEL DURUMLAR", "1. Diğer Kararlar", "Hasan Yılmaz", "Ayşe Uydurmaz", ...ALTLAR)).toHaveLength(1);
  });

  test("dipnot ve iki noktayla ya da noktalı virgülle biten giriş yüklemsiz de olsa durur", () => {
    for (const satir of ["(*) Tabloda yer alan bütün tutarlar için ilgili dönemde geçerli olan yeniden değerleme oranları.", "NOT: Tabloda yer alan bütün tutarlar için ilgili dönemde geçerli olan yeniden değerleme oranları.", "Kurulumuzca yapılan inceleme sonucunda mevzuata aykırı işlemleri belirlenen aşağıdaki kişiler hakkında:", "Kurulumuzca yapılan inceleme sonucunda mevzuata aykırı işlemleri belirlenen aşağıdaki kişiler hakkında;"]) {
      const m = metni(...GIRIS, satir);
      expect(m, satir).toMatch(satir.startsWith("K") ? /aşağıdaki kişiler hakkında[:;]$/ : /yeniden değerleme oranları\.$/);
    }
  });

  test("TL ancak metinde ve başlıkta yabancı para ya da pay adedi yoksa yazar", () => {
    for (const para of ["(EURO)", "(AVRO)", "(DOLAR)", "(Euro)", "(USD)", "(ABD Doları)", "Pay Adedi"]) expect(ozeti("İPC Uygulanan", `Verilen İPC Tutarı ${para}`, "Hasan YILMAZ 500.000"), para).toMatch(/tutarlar: 500\.000\. /);
    expect(ozeti("İPC Uygulanan", "Verilen İPC Tutarı", "Hasan YILMAZ 500.000 EURO", "Ayşe KAYA 300.000")).toMatch(/tutarlar: 300\.000, 500\.000\. /);
    expect(ozeti("İPC Uygulanan", "Verilen İPC Tutarı", "Hasan YILMAZ 100 adet pay için bilgi verilmemesi 500.000", "Abdurrahman YENİCE bilgi verilmemesi 500.000")).toMatch(/tutarlar: 500\.000 TL\. /);
  });

  test.each([
    ["SPKn’nun 17 nci maddesinin ikinci ve üçüncü fıkraları ile 18 inci maddesinin birinci fıkrası", "17/2, 17/3, 18/1"],
    ["SPKn’nun 17 nci maddesinin ikinci fıkrası ile 18 inci maddesi", "17/2, 18"],
    ["SPKn’nun 17 nci maddesinin birinci, ikinci ve üçüncü fıkraları", "17/1, 17/2, 17/3"],
    ["SPKn md. 21/1-ç ve 23", "21/1, 23"],
    ["SPKn m. 103 ve 5237 sayılı Kanun", "103; 5237 sayılı Kanun"],
    ["SPKn md. 21/1 ve 23 kişi", "21/1"],
    ["SPKn’nun 5/2 ve 6/2", "5/2, 6/2"],
    ["SPKn’nun 7 ve 25 inci maddeleri", "7, 25"],
    ["SPKn’nun 103 üncü maddesinin ikinci fıkrasının (a) bendi ve 104 üncü maddesi", "103/2, 104"],
  ])("anılan maddeler: %s", (metin, beklenen) => {
    expect(ozeti(`Hasan YILMAZ ${metin} 500.000`)).toContain(`Anılan maddeler: 6362 sayılı Kanun m. ${beklenen}. Satırlar`);
  });

  test("on ve on bir haneli kuruşsuz tutar, boşlukla ayrılmış tutar ve hesap sözünün yanındaki tutar özette yazar; numara yazmaz", () => {
    expect(ozeti("Hasan YILMAZ bilgi verilmemesi 21.584.394.026", "Ayşe KAYA bilgi verilmemesi 3.584.394.026")).toContain("tutarlar: 3.584.394.026, 21.584.394.026 TL. Satırlar");
    expect(ozeti("Hasan YILMAZ bilgi verilmemesi 500.000", "Ayşe KAYA hesap no 3.584.394.026")).toContain("tutarlar: 500.000 TL. Kimi tutar okunamadı. Satırlar");
    expect(ozeti("Hasan YILMAZ bilgi verilmemesi 1.200.245.100")).toContain("[Yaptırım tablosu. Kimi tutar okunamadı. Satırlar"); // internet adresi de olabilir
    expect(ozeti("Hasan YILMAZ bilgi verilmemesi 400.000", "pay sahibi Ayşe KAYA bilgi verilmemesi 500.000")).toContain("tutarlar: 400.000, 500.000 TL.");
    expect(ozeti("Hasan YILMAZ 36******37 1 250 000 TL")).toContain("tutarlar: 1.250.000 TL.");
    expect(ozeti("Hasan YILMAZ 36******37 250 000 TL")).toContain("tutarlar: 250.000 TL.");
    expect(ozeti("Hasan YILMAZ SPKn m. 23 250 000 TL")).toContain("tutarlar: 250.000 TL.");
    expect(ozeti("Hasan YILMAZ hesabını kullandırması 500.000")).toContain("tutarlar: 500.000 TL.");
    expect(ozeti("Hasan YILMAZ kimlik no 12.345.678.901", "bilgi verilmemesi 500.000")).toContain("tutarlar: 500.000 TL.");
    expect(ozeti("Hasan YILMAZ 0 532 555 12 34 500.000 TL")).toContain("tutarlar: 500.000 TL.");
  });

  test("cezadan vazgeçildiğini, sorumlu tutulmadığını ve uyarıyı söyleyen sözler olumlusuyla olumsuzuyla okunur", () => {
    for (const metin of [
      "Kurulumuzca idari para cezası verilmesinden vazgeçilmesine karar verilmiştir.",
      "Kurulumuzca idari para cezası verilmesinden vazgeçilmemesine karar verilmiştir.",
      "Şirket’in idari para cezasından sorumlu tutulmamasına karar verilmiştir.",
      "Şirket’in idari para cezasından sorumlu tutulmasına karar verilmiştir.",
      "Kurulumuzca Şirket’in uyarılmasına karar verilmiştir.",
      "Kurulumuzca Şirket’in uyarılmamasına karar verilmiştir.",
    ])
      expect(spkMetniniSuz(metin)).toBe(metin);
  });

  test("ayrı ayrı ceza alan iki özne tek `[…]` olmaz", () => {
    const ceza = (ozne: string): string => metni(YAPTIRIM, "1. İdari Para Cezaları", `Kurulumuzca ${ozne} hakkında ayrı ayrı 100.000 TL idari para cezası uygulanmasına karar verilmiştir.`).split("\n").at(-1)!;
    expect(ceza("Hasan YILMAZ ve Enerji Yatırım Holding AŞ")).toMatch(/Kurulumuzca \[…\] ve \[…\] hakkında .* 100\.000 TL/);
    expect(ceza("Örnekad Enerji AŞ ve Enerji Yatırım Holding AŞ")).toMatch(/Kurulumuzca \[…\] ve \[…\] hakkında .* 100\.000 TL/);
    for (const unvan of ["Örnekad ve Ticaret AŞ", "Örnekad Uydurmasoy ve Ticaret AŞ"]) expect(ceza(unvan), unvan).toMatch(/Kurulumuzca \[…\] hakkında /);
    expect(ceza("Örnekad Sanayi ve Ticaret AŞ")).toMatch(/Kurulumuzca \[…\] hakkında .* 100\.000 TL/);
  });

  test("`Ortak` sütunu kişinin de olabilir: satır verilmez", () => {
    for (const sutun of ["Ortak", "Ortağı", "Ortaklar", "Pay Sahibi", "Hissedar"])
      for (const duzen of [["Ortaklık", sutun, "Pay Oranı"], [`Ortaklık ${sutun} Pay Oranı`]]) {
        const m = metni("D. ORTAKLIK YAPISI DEĞİŞİKLİKLERİ", "1. Pay Devri", "Aşağıdaki devirlere izin verilmesine karar verilmiştir.", ...duzen, "Uydurma Gıda San. ve Tic. AŞ Hediye Karar %25");
        expect(m, duzen.join("|")).toMatch(/verilmedi/);
        expect(m, duzen.join("|")).not.toMatch(/AŞ|Karar|%25/);
      }
    // Başlıkta söylenmese de unvanın ardındaki baş harfli ad tabloyu kapatır; unvanın kendi baş harfi kapatmaz.
    const tablo = (satir: string): string => metni("D. ORTAKLIK YAPISI DEĞİŞİKLİKLERİ", "1. Pay Devri", "Ortaklık", "Pay Oranı", satir);
    expect(tablo("Uydurma Gıda AŞ H. MADEN %25")).toMatch(/verilmedi/);
    expect(tablo("T. Uydurma Bankası A.Ş. %25")).toMatch(/\n- .*A\.Ş\. %25$/);
  });

  test("`adlı`, `isimli` sözünün önündeki grup, kanal, hesap adı platform yazmasa da gizlenir", () => {
    for (const [metin, iz] of [
      ["Hasan YILMAZ ile yeni fon adlı grup üzerinden işlem yapılması", /yeni|fon/],
      ["yatırım kararı isimli kapalı grupta işlem yapılması", /yatırım|kararı/],
      ["borsa ve hisse adlı kanalda işlem yapılması", /borsa|hisse/],
      ["pay piyasası adlı sosyal medya hesabı üzerinden", /pay|piyasası/],
    ] as const)
      expect(spkMetniniSuz(metin), metin).not.toMatch(iz);
    expect(spkMetniniSuz("Hasan YILMAZ ile yeni fon adlı grup üzerinden işlem yapılması")).toMatch(/ ile \[…\] üzerinden işlem yapılması$/);
    expect(spkMetniniSuz("yeni fon adlı ortaklık hakkında karar verilmiştir.")).toBe("yeni fon adlı ortaklık hakkında karar verilmiştir.");
  });
});
