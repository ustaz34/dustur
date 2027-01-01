// Atıf ayıklayıcının yaygın yazımları (canlı bulgu Q12, E6). Eski kalıpların testleri `kunye-dogrula.test.ts`tedir; burada yeni yazımlar, metindeki tanımlar,
// çoklu madde ve düşmanca girdide doğrusal zaman sınanır. Bütün metinler sentetiktir (yapı gerçek kararlardan, kişi adı yok).

import { describe, expect, test } from "vitest";

import { maddeNoCoz } from "../src/araclar/madde-ayikla";
import { Atif, atifAnahtari, atiflariAyikla, duzenlemeAtiflari, atiflariAyiklaDetay, atifMetni, daireAnahtari, daireyiNormallestir, KanunAtfi } from "../src/atif-ayikla";
import { KANUN_ADLARI } from "../src/kanun-adlari";
import { katla } from "../src/tr-uri";
import kurallarJson from "../src/uretilen/kurallar.json";

/** Atfın kısa yazımı: kanun → `6098:347/1`, karar → `Y|9. Hukuk Dairesi|2024/1|2025/2[|tarih]`. */
function kisa(a: Atif): string {
  if (a.tur === "kanun") return `${a.no}:${a.madde}${a.fikra === undefined ? "" : `/${a.fikra}`}`;
  return `${a.mahkeme === "Yargıtay" ? "Y" : "D"}|${a.daire}|${a.esas_no}|${a.karar_no}${a.tarih === undefined ? "" : `|${a.tarih}`}`;
}
const ayikla = (metin: string): string[] => atiflariAyikla(metin).map(kisa);
/** Metindeki "geçersiz/çözülemeyen fıkra" işaretli atıfların kısa yazımı. */
const isaretli = (metin: string): string[] => {
  const r = atiflariAyiklaDetay(metin);
  return r.atiflar.filter((a) => r.gecersizFikra.has(atifAnahtari(a))).map(kisa);
};
/** Maddesi bir listenin ya da zincirin devamında yazılmış atıfların kısa yazımı. */
const zincirden = (metin: string): string[] => {
  const r = atiflariAyiklaDetay(metin);
  return r.atiflar.filter((a) => r.zincirdenGelen.has(atifAnahtari(a))).map(kisa);
};
/** Her atfın metindeki sözü vardır: en çok 120 karakterdir ve atfın numaralarını taşır. */
const sozleriDenetle = (metin: string): void => {
  const { atiflar, yerler } = atiflariAyiklaDetay(metin);
  expect([...yerler.keys()], metin).toEqual(atiflar.map(atifAnahtari));
  for (const a of atiflar) {
    const soz = yerler.get(atifAnahtari(a))!;
    expect(soz.length, `${metin} → ${soz}`).toBeLessThanOrEqual(120);
    for (const n of a.tur === "kanun" ? [/\d+/.exec(a.madde)![0]] : [a.esas_no.split("/")[1]!, a.karar_no.split("/")[1]!]) expect(soz, metin).toMatch(new RegExp(`(?<!\\d)0*${n}(?!\\d)`));
  }
};
const tablo = (satirlar: readonly (readonly [string, readonly string[]])[]): void => {
  for (const [metin, beklenen] of satirlar) {
    expect(ayikla(metin), metin).toEqual(beklenen);
    sozleriDenetle(metin);
    for (const a of atiflariAyikla(metin)) expect(Atif.safeParse(a).success, `${metin} → ${JSON.stringify(a)}`).toBe(true);
  }
};
/** `tablo` gibi; bağlanamayan maddelerin sayacıyla birlikte. */
const sayacli = (satirlar: readonly (readonly [string, readonly string[], number])[]): void => {
  for (const [metin, beklenen, sayi] of satirlar) {
    tablo([[metin, beklenen]]);
    expect(atiflariAyiklaDetay(metin).cozulemeyenKanunMaddesi, metin).toBe(sayi);
  }
};

describe("kanun atfı: yaygın yazımlar (E6)", () => {
  test("numara + ad, numara + kısaltma, tek başına ad ya da kısaltma", () => {
    tablo([
      ["6098 sayılı Türk Borçlar Kanunu m. 347", ["6098:347"]],
      ["6098 sayılı Türk Borçlar Kanunu'nun 347. maddesi", ["6098:347"]],
      ["6098 sayılı TBK m. 347/1", ["6098:347/1"]],
      ["6098 sayılı TBK'nın 347. maddesi", ["6098:347"]],
      ["TBK m. 347", ["6098:347"]],
      ["TBK m.347/1", ["6098:347/1"]],
      ["TBK md. 347", ["6098:347"]],
      ["TBK 347", ["6098:347"]],
      ["TBK'nın 347. maddesi", ["6098:347"]],
      ["TBK'nun 347/1. maddesi", ["6098:347/1"]],
      ["Türk Borçlar Kanunu m. 347", ["6098:347"]],
      ["Türk Borçlar Kanunu'nun 347. maddesi", ["6098:347"]],
      ["6098 sayılı Kanun m. 347", ["6098:347"]],
      ["6098 sayılı Kanun'un 347. maddesi", ["6098:347"]],
      ["6098 sayılı Kanunun 347 nci maddesi", ["6098:347"]],
      ["6098 s. TBK m. 347", ["6098:347"]],
      ["6098 S.K. m. 347", ["6098:347"]],
      ["6698 sayılı KVKK m. 5/2-f", ["6698:5/2"]],
      ["KVKK m. 5", ["6698:5"]],
      ["5237 sayılı TCK'nın 125/1. maddesi", ["5237:125/1"]],
      ["TCK 125", ["5237:125"]],
      ["TCK m.125", ["5237:125"]],
      ["HMK m. 114/1-h", ["6100:114/1"]],
      ["İİK m. 67", ["2004:67"]],
      ["İİK 67. madde", ["2004:67"]],
      ["4857 sayılı İş Kanunu'nun 18. maddesi", ["4857:18"]],
      ["İş Kanunu m. 18", ["4857:18"]],
      ["TTK m. 18/3", ["6102:18/3"]],
      ["Anayasa m. 36", ["2709:36"]],
      ["Anayasa'nın 36. maddesi", ["2709:36"]],
      ["CMK 231", ["5271:231"]],
      ["2004 sayılı İcra ve İflas Kanunu m. 67", ["2004:67"]],
      ["7036 sayılı Kanun md. 3", ["7036:3"]],
      ["madde 5, 6698 sayılı Kanun", ["6698:5"]],
      ["6698 sayılı Kanun madde 5", ["6698:5"]],
    ]);
    // "ikinci fıkrası" sözcükle yazılmış: madde çıkar, fıkra işaretlenir (bugünkü kural)
    expect(ayikla("KVKK'nın 5. maddesinin ikinci fıkrası")).toEqual(["6698:5"]);
    expect(isaretli("KVKK'nın 5. maddesinin ikinci fıkrası")).toEqual(["6698:5"]);
  });

  test("numarası yazılı kanun, adı tabloda olmasa ve alışılmadık yazılsa da numarasıyla okunur (M-6)", () => {
    tablo([
      ["743 sayılı Türk Kanunu Medenisi'nin 639. maddesi", ["743:639"]],
      ["743 sayılı Türk Kanuni Medenisinin 444. maddesi", ["743:444"]],
      ["6698 sayılı KVK Kanunu'nun 5. maddesi ile KVK Kanunu m. 6", ["6698:5", "6698:6"]],
      ["HMK Kanunu'nun 114. maddesi", ["6100:114"]],
      ["6216 sayılı Anayasa Mahkemesinin Kuruluşu ve Yargılama Usulleri Hakkında Kanun'un 45. maddesi", ["6216:45"]],
      ["6698 sy. Kanun m. 5; 6698 sy. Kanun'un 6. maddesi", ["6698:5", "6698:6"]],
      ["5464 sayılı BKKKK'nun 44/1. maddesi", ["5464:44/1"]], // kısaltmanın başı tablodaki başka bir kısaltma (BK)
      ["6100 sayılı Hukuk Muhakemeleri Kanunnun 310 uncu maddesi", ["6100:310"]],
      ["6750 sayılı Ticari İşlemlerde Taşınır Rehni Kanunu'nun 8. maddesi", ["6750:8"]],
      ["4904 sayılı Türkiye İş Kurumu ile İlgili Bazı Düzenlemeler Hakkında Kanunun 14/1. maddesi", ["4904:14/1"]],
      ["6749 sayılı Olağanüstü Hal Kapsamında Alınan Tedbirlere İlişkin Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun'un 3 üncü maddesi", ["6749:3"]],
      ["6428 sayılı Kamu Özel İş Birliği Modeli ile Tesis Yaptırılması ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılması Hakkında Kanun'un 4. maddesi", ["6428:4"]],
      ["7327 sy nın 18. maddesi", ["7327:18"]],
      ["6100 sayılı 114/1-i ve 115/2 maddeleri", ["6100:114/1", "6100:115/2"]], // "Kanun" sözü düşmüş, numara tabloda
      ["5320 sayılı Kanun uyarınca, 5320 sayılı 8/1. maddesi", ["5320:8/1"]], // ya da metinde kanun olarak anılmış
    ]);
    const coz = (m: string): [string[], number] => [ayikla(m), atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi];
    expect(coz("Türk Kanunu Medenisi'nin 639. maddesi")).toEqual([[], 1]);
    // kararname, karar ve bilinmeyen numara kanun sayılmaz
    for (const m of ["667 sayılı Olağanüstü Hal Kapsamında Alınan Tedbirlere İlişkin Kanun Hükmünde Kararname'nin 4. maddesi", "667 sayılı Olağanüstü Hal Tedbirlerine İlişkin Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun'un 3. maddesi",
      "7194 sayılı Dijital Hizmet Vergisi ile Bazı Kanunlarda ve 375 sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılması Hakkında Kanun'un 41. maddesi", "1970 sayılı 9. maddesi", "125 sayılı işlemin iptaline dair Kanun'a aykırı 5. maddesi"]) expect(ayikla(m), m).toEqual([]);
  });

  test("binlik ayraçlı kanun numarası ancak tablodaki bir kanunsa birleşir; sıra numarasına bitişik üç haneli numara birleşmez (M-4)", () => {
    tablo([
      ["5.237 sayılı Türk Ceza Kanunu'nun 81. maddesi", ["5237:81"]],
      ["6.698 sayılı KVKK m. 5 ve 6,098 sayılı Kanun'un 49. maddesi", ["6698:5", "6098:49"]],
      ["2.004 sayılı İİK'nın 67. maddesi ile 1.086 S.K.'nun 428. maddesi", ["2004:67", "1086:428"]],
      ["6 102 sayılı Türk Ticaret Kanunu'nun 18. maddesi", ["6102:18"]],
      // "3." ve "2." liste numarası: 492 sayılı Harçlar, 506 sayılı Sosyal Sigortalar Kanunu
      ["3.492 sayılı Harçlar Kanunu'nun 22. maddesi", ["492:22"]],
      ["2.506 sayılı Sosyal Sigortalar Kanunu'nun 9. maddesi", ["506:9"]],
      // birleşince tablodaki bir numara çıksa da ad başka kanunun: 237 sayılı Taşıt Kanunu
      ["5.237 sayılı Taşıt Kanunu'nun 3. maddesi", ["237:3"]],
      ["Madde 5 237 sayılı Kanun'un 3. maddesi", ["237:3"]],
    ]);
  });

  test("ekli, noktalı, büyük harfli ve ayrı yazılmış biçimler", () => {
    tablo([
      ["5271 S. CEZA MUHAKEMESİ KANUNU [ Madde 231 ]", ["5271:231"]], // kararların resmî "ilgili kanun" başlığı
      ["4857 S. İŞ KANUNU [ Madde 2 ]\n5521 S. İŞ MAHKEMELERİ KANUNU [ Madde 1 ]", ["4857:2", "5521:1"]],
      ["TCK [m. 53/1]", ["5237:53/1"]],
      ["TBK.nun 49. maddesi", ["6098:49"]],
      ["HUMK nun 427. maddesi", ["1086:427"]],
      ["T.C.K.'nın 53. maddesi", ["5237:53"]],
      ["İ.İ.K.nun 67. maddesi", ["2004:67"]],
      ["5237 SAYILI TCK NIN 53. MADDESİ", ["5237:53"]],
      ["5237 SAYILI TÜRK CEZA KANUNUNUN 53. MADDESİ", ["5237:53"]],
      ["6100 SAYILI HUKUK MUHAKEMELERİ KANUNU'NUN 353. MADDESİ", ["6100:353"]],
      ["5237 SK'nın 53. maddesi", ["5237:53"]],
      ["5237 sayılı Yasa'nın 53. maddesi", ["5237:53"]],
      ["5237 sayılı yasanın 53. maddesi", ["5237:53"]],
      ["2709 sayılı T.C. Anayasası'nın 36. maddesi", ["2709:36"]],
      ["Türkiye Cumhuriyeti Anayasası'nın 36. maddesi", ["2709:36"]],
      ["İcra İflas Kanunu m. 89", ["2004:89"]],
      ["İş K. m. 18", ["4857:18"]],
      ["İş K.'nun 18. maddesi", ["4857:18"]],
      ["tbk m. 49", ["6098:49"]],
      ["6098 sayılı türk borçlar kanunu m. 49", ["6098:49"]],
      ["6098 sayılı Türk Borçlar Kanunu (TBK) m. 49", ["6098:49"]],
      ["Türk Borçlar Kanunu (m. 49)", ["6098:49"]],
      ["7194 sayılı Dijital Hizmet Vergisi ile Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun'un 9. maddesi", ["7194:9"]],
      ["6103 sayılı Türk Ticaret Kanununun Yürürlüğü ve Uygulama Şekli Hakkında Kanunun 5. maddesi", ["6103:5"]],
      ["5510 sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu'nun 21. maddesi", ["5510:21"]],
      ["6698 no'lu Kanun'un 5. maddesi", ["6698:5"]],
      ["1.2577 sayılı Kanun'un 49. maddesi", ["2577:49"]], // sıra numarası kanun numarasına bitişik yazılmış
      ["2797 sayılı Yargıtay K.nun 14. maddesi", ["2797:14"]],
      ["Tebligat K. m. 21", ["7201:21"]],
      ["TMK.m.4", ["4721:4"]],
      ["ihtirazi kayıt konulmamıştır. T.B.K 104/1. maddesi", ["6098:104/1"]],
      ["6098 sayılı TBK. madde 49 (818 sayılı BK.'nun 41. maddesi)", ["6098:49", "818:41"]],
      ["TÜRK MEDENİ KANUNU (4721) Madde 124", ["4721:124"]],
      ["İCRA VE İFLAS KANUNU (İİK) (2004) Madde 32", ["2004:32"]],
      ["KARAYOLLARI TRAFİK KANUNU (2918) Madde 85", ["2918:85"]],
    ]);
  });

  test("sıra eki ve madde işareti yazımları", () => {
    for (const m of [
      "5 nci maddesi", "5 inci maddesi", "5'inci maddesi", "5’inci maddesi", "5inci maddesi", "5. madde", "5. maddesinde", "5. maddesine", "5. maddesindeki", "5.maddesi", "5 maddesi",
      "m. 5", "m.5", "m 5", "md. 5", "md.5", "Md. 5", "madde 5", "Madde: 5", "MADDE 5", "(m. 5)", "5. md.", "5. md.si", "5.nci maddesi", "5.md.sine göre",
    ]) {
      expect(ayikla(`6698 sayılı Kanun ${m}`), m).toEqual(["6698:5"]);
      expect(ayikla(`KVKK ${m}`), m).toEqual(["6698:5"]);
    }
    expect(ayikla("KVKK'nın 3 üncü maddesi")).toEqual(["6698:3"]);
    expect(ayikla("KVKK'nın 6 ncı maddesi")).toEqual(["6698:6"]);
    expect(ayikla("KVKK'nın 10 uncu maddesi")).toEqual(["6698:10"]);
    expect(ayikla("KVKK'nın 9 uncu maddesinin 2. fıkrası")).toEqual(["6698:9/2"]);
  });

  test("harfli madde: özgün metinde BÜYÜK harf maddeye aittir, küçük harf bent sayılır ve atılır", () => {
    tablo([
      ["5651 sayılı Kanun m. 8/A", ["5651:8/A"]],
      ["5651 sayılı Kanun'un 8/A maddesi", ["5651:8/A"]],
      ["5651 sayılı Kanun'un 8/A maddesinin 2. fıkrası", ["5651:8/A/2"]],
      ["5651 sayılı Kanun m. 8/A-2", ["5651:8/A/2"]],
      ["6698 sayılı Kanun m. 5/a", ["6698:5"]],
      ["6698 sayılı Kanun'un 5/a maddesi", ["6698:5"]],
      ["HMK m. 114/h", ["6100:114"]],
      ["5237 SAYILI TCK'NIN 53/1-A MADDESİ", ["5237:53/1"]], // fıkradan sonraki harf her yazımda benttir
    ]);
    // Madde harfi olmayan büyük harf (Â) başka bir maddeye çevrilmez: atıf üretilmez
    expect(ayikla("5651 sayılı Kanun m. 8/Â")).toEqual([]);
    // Roma rakamı ve "son" fıkradır ama sayıya çözülmez: madde kalır, işaretlenir
    for (const m of ["İİK m. 89/I", "İİK'nın 89/II. maddesi", "HMK m. 440/III-2", "HMK'nın 81/son maddesi", "TMK 166/I", "4857 sayılı Kanun'un 25/II-g maddesi"]) {
      expect(isaretli(m), m).toEqual(ayikla(m));
      expect(ayikla(m), m).toHaveLength(1);
    }
  });

  test("madde harfi Türkçe de olur (2547 m. 53/Ç, 5403 m. 8/İ), ayrık yazılmışı (NFD) da; büyük/küçük harf kuralı aynıdır: küçüğü benttir", () => {
    tablo([
      ["2547 sayılı Kanun'un 53/Ç maddesi", ["2547:53/Ç"]],
      ["2547 sayılı Kanun'un 53/C\u0327 maddesi", ["2547:53/Ç"]], // NFD: C + U+0327
      ["2547 sayılı Yükseköğretim Kanunu m. 53/Ç-2", ["2547:53/Ç/2"]],
      ["5403 sayılı Kanun'un 8/Ğ maddesinin 2. fıkrası", ["5403:8/Ğ/2"]],
      ["5403 sayılı Kanun'un 8/Ç, 8/Ğ ve 8/İ maddeleri", ["5403:8/Ç", "5403:8/Ğ", "5403:8/İ"]],
      ["5403 sayılı Kanun'un 8/I\u0307 maddesi", ["5403:8/İ"]], // NFD: I + U+0307
      ["2547 sayılı Kanun'un 53/C ve 53/Ç maddeleri", ["2547:53/C", "2547:53/Ç"]],
      ["2547 sayılı Kanun'un 53/ç maddesi", ["2547:53"]],
      ["İİK'nın 150/ı maddesi", ["2004:150"]],
    ]);
  });

  test("açık atfın madde harfi `maddeNoCoz`un kümesidir (NFC'den sonra); aynı maddenin yazımları tek kimliktir", () => {
    const oku = (madde: string) => KanunAtfi.safeParse({ tur: "kanun", no: "2547", madde });
    for (const [yazim, nfc] of [["53/Ç", "53/Ç"], ["53/ç", "53/ç"], ["53/C\u0327", "53/Ç"], ["150/ı", "150/ı"], ["8/İ", "8/İ"], ["8/I\u0307", "8/İ"], ["5/A", "5/A"], ["5 - a", "5 - a"]] as const) {
      expect(oku(yazim).data?.madde, yazim).toBe(nfc);
    }
    const kabul: string[] = [];
    for (let i = 0; i <= 0xffff; i++) {
      const harf = String.fromCharCode(i);
      if (!/\p{L}/u.test(harf)) continue;
      const gecerli = oku(`5/${harf}`).success;
      if (gecerli !== (maddeNoCoz(`5/${harf}`.normalize("NFC")) !== null)) kabul.push(harf); // iki küme ayrıştı
    }
    expect(kabul).toEqual([]);
    const kimlik = (madde: string): string => atifAnahtari({ tur: "kanun", no: "2547", madde });
    for (const [a, b] of [["53/Ç", "53/ç"], ["53/Ç", "053 - ç"], ["150/ı", "150/I"], ["8/i", "8/İ"], ["5/a", "5-A"]] as const) expect(kimlik(a), `${a} = ${b}`).toBe(kimlik(b));
    for (const [a, b] of [["53/Ç", "53/C"], ["8/Ğ", "8/G"], ["53/Ç", "53"]] as const) expect(kimlik(a), `${a} ≠ ${b}`).not.toBe(kimlik(b));
  });

  test("açık atıfta ek, geçici, muvakkat ve mükerrer madde kendi adıyla yazılır; aralık, liste ve fıkra eki reddedilir", () => {
    const oku = (madde: string) => KanunAtfi.safeParse({ tur: "kanun", no: "6100", madde });
    for (const madde of ["geçici 3", "Geçici Madde 3", "geç. m. 3", "ek 1", "Ek Madde 4", "muvakkat 2", "mükerrer 257", "mük. 20/B", "257 mükerrer", "ek geçici 1", "5", "53/Ç"]) expect(oku(madde).success, madde).toBe(true);
    for (const madde of ["ek 4-6", "geçici 3, 4", "geçici 3/2", "ek protokol 1", "fıkra 5", "Madde 5", ""]) {
      const r = oku(madde);
      expect(r.success, madde).toBe(false);
      expect(r.error?.issues, madde).toHaveLength(1);
      expect(r.error?.issues[0]?.message, madde).toContain('"geçici 3"');
    }
  });

  test("harften sonra yine harf geliyorsa ikisi de benttir (657 m. 125/D-l); harfli maddenin fıkrası ayraçla da okunur", () => {
    tablo([
      ["657 sayılı Kanun'un 125/D-(l) maddesi", ["657:125"]],
      ["657 sayılı Devlet Memurları Kanunu'nun 125/C-ı maddesi uyarınca", ["657:125"]],
      ["657 sayılı Kanun m. 125/E-g", ["657:125"]],
      ["2918 sayılı Kanun'un 47/b-d ve 57/a maddeleri", ["2918:47", "2918:57"]],
      ["2886 sayılı Kanun'un 51/(g) maddesi", ["2886:51"]],
      ["5510 sayılı Kanun'un 63-l/f maddesi", ["5510:63"]],
      ["6325 sayılı Kanun'un 18/A(2) maddesi", ["6325:18/A/2"]],
      ["TTK'nın 5/A-(1) maddesi", ["6102:5/A/1"]],
      ["TTK m. 5/A (1)", ["6102:5/A/1"]],
      ["6325 sayılı Kanun'un 18/A-11-a maddesi", ["6325:18/A/11"]],
      ["TCK m. 123/A - E bendi", ["5237:123/A"]], // boşluklu tire cümlenindir
    ]);
    expect(isaretli("506 sayılı Yasa'nın 3/I-A-d maddesi")).toEqual(["506:3"]); // Roma rakamı yine fıkradır
  });

  test("fıkra yazımları: N/F, N/F-b, f. F, (F) ve işaretlenen çoklu fıkra", () => {
    tablo([
      ["KVKK m. 5/2-f", ["6698:5/2"]],
      ["KVKK m. 5 f. 2", ["6698:5/2"]],
      ["KVKK m. 5, f. 2", ["6698:5/2"]],
      ["KVKK m. 5/f.2", ["6698:5/2"]],
      ["KVKK m. 5(2)(f)", ["6698:5/2"]],
      ["HMK'nın 353/1-b-1. maddesi", ["6100:353/1"]],
      ["HMK'nın 353/(1)-b.1 maddesi", ["6100:353/1"]],
      ["HMK'nın 353(1)b-1 maddesi", ["6100:353/1"]],
      ["KVKK m. 5 fıkra 2", ["6698:5/2"]],
      ["TCK'nın 158/1-f-son maddesi", ["5237:158/1"]],
      ["TCK'nın 53/1-a, b, c maddesi", ["5237:53/1"]],
      ["TTK m. 1184 f. 1 3 gün içinde", ["6102:1184/1"]],
      ["HMK'nın 353/1-b/1'inci maddesi", ["6100:353/1"]],
      ["HMK'nın 353/1-b,1 maddesi", ["6100:353/1"]], // virgülden sonraki 1 alt benttir
      ["TCK'nın 220/6-2. cümle, 62/1, 53 ve 63. maddeleri", ["5237:220/6", "5237:62/1", "5237:53", "5237:63"]],
      ["TCK'nın 106/1-1.cümlesi", ["5237:106/1"]],
    ]);
    // "43/1-2" iki fıkradır: hangisi olduğu tek sayıya çözülemez
    for (const m of ["TCK'nın 43/1-2. maddesi", "TCK m. 231/5-14", "KVKK m. 5/100"]) {
      expect(ayikla(m), m).toHaveLength(1);
      expect(isaretli(m), m).toEqual(ayikla(m));
      expect(ayikla(m)[0], m).not.toContain("/");
    }
    // "N/F, M"de bitişik, tek haneli ya da ardışık M aynı maddenin fıkrasıdır; boşlukla ayrılmış büyük sayı ayrı maddedir
    for (const [m, beklenen] of [["TCK'nın 53/1,3. maddeleri", ["5237:53"]], ["SMK'nın 6/5,9 hükümleri", ["6769:6"]], ["TMK'nın 713/4 ve 5. maddeleri", ["4721:713"]], ["TCK'nın 86/2, 3-d maddeleri", ["5237:86"]]] as const) {
      expect(ayikla(m), m).toEqual(beklenen);
      expect(isaretli(m), m).toEqual(beklenen);
    }
    expect(ayikla("TCK'nın 157/1, 168/1, 52, 53. maddeleri")).toEqual(["5237:157/1", "5237:168/1", "5237:52", "5237:53"]);
    // Liste bir kez fıkra saymaya başladıysa artan tek haneli sayı da fıkradır: buradaki 5, m. 109/5'tir
    expect(ayikla("TCK'nın 109/2, 3-b-f, 5, 43/1, 31/2 maddeleri")).toEqual(["5237:109", "5237:43/1", "5237:31/2"]);
    expect(ayikla("TCK'nın 109/2, 3-b, 1. maddeleri")).toEqual(["5237:109", "5237:1"]);
    expect(ayikla("6325 sayılı Kanun'un 18/A-11-13. maddesi")).toEqual(["6325:18/A"]);
    // "53-1. maddesi": 1 madde değildir; madde 53 kalır ve işaretlenir
    expect(ayikla("TCK'nın 53-1. maddesi")).toEqual(["5237:53"]);
    expect(isaretli("TCK'nın 53-1. maddesi")).toEqual(["5237:53"]);
  });
});

describe("kanun atfı: fıkra ve cümle (E6, tur 2)", () => {
  test("okunamayan fıkra yazımı işaretlenir, «fk. 2» okunur (M-15)", () => {
    for (const m of ["TCK'nın 53. maddesinin (1), (2) ve (3). fıkraları", "TCK m. 53 f.II", "TCK m. 53 f. II", "TCK 53 fk. II", "TCK'nın 53. maddesinin II. fıkrası", "TCK'nın 53. maddesinin I. ve II. fıkraları"]) {
      expect(ayikla(m), m).toEqual(["5237:53"]);
      expect(isaretli(m), m).toEqual(["5237:53"]);
    }
    for (const m of ["TCK m. 53 fk. 2", "TCK m. 53 fk.2", "TCK 53 fk 2"]) {
      expect(ayikla(m), m).toEqual(["5237:53/2"]);
      expect(isaretli(m), m).toEqual([]);
    }
    // sonraki cümlenin fıkrası bu maddenin değildir
    expect(isaretli("TCK'nın 53. maddesi uygulanır. Fıkra 2 ise")).toEqual([]);
  });

  test("«fıkra 1 cümle 2» maddeyi düşürmez, zincir ondan sonra da sürer (M-7)", () => {
    tablo([
      ["TBK m. 49 fıkra 1 cümle 2", ["6098:49/1"]],
      ["HMK m. 107 f. 1 cümle 1 ve m. 109", ["6100:107/1", "6100:109"]],
      ["HMK m. 107/1 cümle 1 ve m. 109", ["6100:107/1", "6100:109"]],
      ["TBK m. 49 fıkra 2. cümle", ["6098:49/2"]],
      ["TBK m. 49 cümle 2, m. 50", ["6098:49", "6098:50"]],
      ["TBK'nın 49. maddesinin 1. fıkrası, cümle 2 ve 50. maddesi", ["6098:49/1", "6098:50"]],
      // "2. cümle" ve ardındaki madde: ne cümle numarası madde olur ne madde numarası cümle
      ["TBK'nın 49. maddesinin 2. cümle 5. maddesi", ["6098:49"]],
      ["TCK'nın 220/6-2. cümle 7, 53. maddeleri", ["5237:220/6"]],
      ["TBK m. 49 cümle 5. maddesi", []],
      ["Anayasa m. 2. cümle", []],
    ]);
    expect(atiflariAyiklaDetay("TCK'nın 220/6-2. cümle 7, 53. maddeleri").cozulemeyenKanunMaddesi).toBe(2); // 7 cümle numarası sanılıp yutulmaz
  });
});

describe("kanun atfı: ad ve kısaltma tablosu (E6)", () => {
  test("tablodaki her ad ve her kısaltma kendi numarasına çözülür; numaralar tekil", () => {
    const numaralar = KANUN_ADLARI.map((k) => k.no).filter((n) => n !== null);
    expect(new Set(numaralar).size).toBe(numaralar.length);
    for (const k of KANUN_ADLARI) {
      if (k.no === null) continue;
      for (const ad of [k.ad, ...(k.digerAdlar ?? []), ...k.kisaltmalar]) {
        expect(ayikla(`${ad} m. 5`), ad).toEqual([`${k.no}:5`]);
        expect(ayikla(`${ad} madde 5`), ad).toEqual([`${k.no}:5`]);
      }
    }
  });

  test("brifingdeki aday liste eksiksiz; çok anlamlı kısaltmalar tabloda numara taşımaz", () => {
    const harita = new Map(KANUN_ADLARI.flatMap((k) => k.kisaltmalar.map((x) => [x, k.no] as const)));
    for (const [kisaltma, no] of Object.entries({
      TBK: "6098", TMK: "4721", TTK: "6102", HMK: "6100", CMK: "5271", TCK: "5237", İİK: "2004", KVKK: "6698", TKHK: "6502", İYUK: "2577", VUK: "213", SMK: "6769",
      FSEK: "5846", KMK: "634", DMK: "657", AATUHK: "6183", HUMK: "1086", CMUK: "1412", AY: "2709",
    })) expect(harita.get(kisaltma), kisaltma).toBe(no);
    for (const k of ["BK", "MK", "İK", "KVK"]) {
      expect(harita.get(k) ?? null, k).toBeNull();
      expect(ayikla(`${k} m. 41`), k).toEqual([]);
      expect(ayikla(`${k}'nın 41. maddesi`), k).toEqual([]);
      expect(ayikla(`${k} 41`), k).toEqual([]);
    }
    const adlar = new Map(KANUN_ADLARI.map((k) => [k.ad, k.no]));
    for (const [ad, no] of [["Kabahatler Kanunu", "5326"], ["Avukatlık Kanunu", "1136"], ["Tebligat Kanunu", "7201"], ["Kamulaştırma Kanunu", "2942"], ["İş Kanunu", "4857"]] as const) expect(adlar.get(ad), ad).toBe(no);
  });

  test("tablodaki numara ve ad mevzuat tohumundaki kanun kaydıyla aynıdır", () => {
    // Tohumun (`maddeler-2dc6169aeac1`) kanun kayıtlarından olduğu gibi alındı; tohum dosyası depoda durmadığından liste buradadır.
    const TOHUM_ADLARI: Record<string, string> = {
      "193": "GELİR VERGİSİ KANUNU", // tohumda «GELİR VERGİSİ KANUNU (GVK)»
      "213": "VERGİ USUL KANUNU",
      "634": "KAT MÜLKİYETİ KANUNU",
      "657": "DEVLET MEMURLARI KANUNU",
      "1136": "AVUKATLIK KANUNU",
      "2004": "İCRA VE İFLAS KANUNU",
      "2559": "POLİS VAZİFE VE SALAHİYET KANUNU",
      "2577": "İDARİ YARGILAMA USULÜ KANUNU",
      "2709": "TÜRKİYE CUMHURİYETİ ANAYASASI",
      "2918": "KARAYOLLARI TRAFİK KANUNU",
      "2942": "KAMULAŞTIRMA KANUNU",
      "3065": "KATMA DEĞER VERGİSİ KANUNU",
      "4721": "TÜRK MEDENİ KANUNU",
      "4760": "ÖZEL TÜKETİM VERGİSİ KANUNU",
      "4857": "İŞ KANUNU",
      "5237": "TÜRK CEZA KANUNU",
      "5253": "DERNEKLER KANUNU",
      "5271": "CEZA MUHAKEMESİ KANUNU",
      "5326": "KABAHATLER KANUNU",
      "5411": "BANKACILIK KANUNU",
      "5510": "SOSYAL SİGORTALAR VE GENEL SAĞLIK SİGORTASI KANUNU",
      "5549": "SUÇ GELİRLERİNİN AKLANMASININ ÖNLENMESİ HAKKINDA KANUN",
      "5651": "İNTERNET ORTAMINDA YAPILAN YAYINLARIN DÜZENLENMESİ VE BU YAYINLAR YOLUYLA İŞLENEN SUÇLARLA MÜCADELE EDİLMESİ HAKKINDA KANUN",
      "5718": "MİLLETLERARASI ÖZEL HUKUK VE USUL HUKUKU HAKKINDA KANUN",
      "5846": "FİKİR VE SANAT ESERLERİ KANUNU",
      "6098": "TÜRK BORÇLAR KANUNU",
      "6100": "HUKUK MUHAKEMELERİ KANUNU",
      "6102": "TÜRK TİCARET KANUNU",
      "6183": "AMME ALACAKLARININ TAHSİL USULÜ HAKKINDA KANUN",
      "6493": "ÖDEME VE MENKUL KIYMET MUTABAKAT SİSTEMLERİ, ÖDEME HİZMETLERİ VE ELEKTRONİK PARA KURULUŞLARI HAKKINDA KANUN",
      "6502": "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN",
      "6563": "ELEKTRONİK TİCARETİN DÜZENLENMESİ HAKKINDA KANUN",
      "6698": "KİŞİSEL VERİLERİN KORUNMASI KANUNU",
      "6769": "SINAİ MÜLKİYET KANUNU",
      "7201": "TEBLİGAT KANUNU",
      "7545": "SİBER GÜVENLİK KANUNU",
    };
    const MULGA = ["1086", "1412"]; // tohumda kendi kayıtları yok (kanun-adlari.ts)
    const tablodaki = Object.fromEntries(KANUN_ADLARI.filter((k) => k.no !== null && !MULGA.includes(k.no)).map((k) => [k.no, katla(k.ad)]));
    expect(tablodaki).toEqual(Object.fromEntries(Object.entries(TOHUM_ADLARI).map(([no, ad]) => [no, katla(ad)])));
  });

  test("uyum kataloğunun dayandığı her kanun tabloda: uyum_kontrol yanıtını okuyan ajan kanunu adıyla yazar", () => {
    const anilan = new Set([...JSON.stringify(kurallarJson).matchAll(/tr:\/\/kanun\/(\d+)/g)].map((m) => m[1]!));
    expect(anilan.size).toBeGreaterThan(5);
    const tablodaki = new Set(KANUN_ADLARI.map((k) => k.no));
    expect([...anilan].filter((no) => !tablodaki.has(no))).toEqual([]);
  });

  test("uyum kanunları açık ve kısa adıyla çözülür; adı eski bir kanunla ortak olan çözülmez", () => {
    tablo([
      ["5651 sayılı İnternet Ortamında Yapılan Yayınların Düzenlenmesi ve Bu Yayınlar Yoluyla İşlenen Suçlarla Mücadele Edilmesi Hakkında Kanun'un 8. maddesi", ["5651:8"]],
      ["İnternet Ortamında Yapılan Yayınların Düzenlenmesi ve Bu Yayınlar Yoluyla İşlenen Suçlarla Mücadele Edilmesi Hakkında Kanun m. 8/A", ["5651:8/A"]],
      ["İnternet Kanunu'nun 5. maddesi", ["5651:5"]],
      ["Ödeme ve Menkul Kıymet Mutabakat Sistemleri, Ödeme Hizmetleri ve Elektronik Para Kuruluşları Hakkında Kanun'un 12. maddesinin 1. fıkrası", ["6493:12/1"]],
      ["Elektronik Ticaretin Düzenlenmesi Hakkında Kanun m. 6/1 ve 9", ["6563:6/1", "6563:9"]],
      ["Elektronik Ticaret Kanunu'nun 6 ncı maddesi", ["6563:6"]],
      ["E-Ticaret Kanunu m. 6", ["6563:6"]],
      ["Bankacılık Kanunu m. 73/3 ile Siber Güvenlik Kanunu'nun 7. maddesi", ["5411:73/3", "7545:7"]],
      // 3182 ve 4389 sayılı eski kanunların adı: numara metinden gelir, tablodan gelmez.
      ["4389 sayılı Bankalar Kanunu'nun 14. maddesi", ["4389:14"]],
      ["Bankalar Kanunu'nun 14. maddesi", []],
      ["Elektronik Ticaretin Düzenlenmesi Hakkında Kanunda Değişiklik Yapılmasına Dair Kanun'un 3. maddesi", []],
      ["İnternet m. 5", []],
    ]);
  });

  test("5253 ve 5510: aynı adlı eski kanun ve kısa adlı 506 kendi numarasında kalır, numarasız kısa ad çözülmez", () => {
    tablo([
      ["Dernekler Kanunu m. 11", ["5253:11"]],
      ["5253 sayılı Dernekler Kanunu'nun 11. maddesi", ["5253:11"]],
      ["Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu m. 86/2", ["5510:86/2"]],
      // 5253 m. 34 iki eski Dernekler Kanunu'nu sayar: 1630 ve 2908.
      ["2908 sayılı Dernekler Kanunu m. 4", ["2908:4"]],
      ["2908 Dernekler Kanunu m. 4", ["2908:4"]],
      ["1630 sayılı Dernekler Kanunu'nun 4. maddesi", ["1630:4"]],
      ["1630 Dernekler Kanunu m. 4", ["1630:4"]], // "sayılı" yazılmamış: numarayı yalnız tablodaki öbür numaralar tanıtır
      ["506 sayılı Sosyal Sigortalar Kanunu m. 26", ["506:26"]],
      ["506 sayılı Sosyal Sigortalar Kanunu'nun 26. maddesi ile Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu'nun 21. maddesi", ["506:26", "5510:21"]],
    ]);
    expect(ayikla("Sosyal Sigortalar Kanunu m. 26")).toEqual([]);
    expect(atiflariAyiklaDetay("Sosyal Sigortalar Kanunu m. 26").cozulemeyenKanunMaddesi).toBe(1);
  });

  test("adı 5510'u ya da 5253'ü içeren uzun başlık içindeki kanuna bağlanmaz: kendi numarasına çözülür ya da çözülemeyen sayılır", () => {
    const UZUN = "Bazı Alacakların Yeniden Yapılandırılması ile Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu ve Diğer Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılması Hakkında Kanun";
    tablo([
      ["6385 sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun'un 3. maddesi", ["6385:3"]],
      ["6111 sayılı Kanun'un 5. maddesi", ["6111:5"]],
    ]);
    // 6111'in tam başlığı numarasıyla yazılsa da çözülmez (5510 tabloya girmeden önce de böyleydi): atıf sessizce düşmez, sayılır.
    for (const m of [`6111 sayılı ${UZUN} m. 5`, `6111 sayılı ${UZUN}'un 5. maddesi`, `${UZUN} m. 5`, "Dernekler Kanununda Değişiklik Yapılmasına Dair Kanun'un 3. maddesi"]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi, m).toBe(1);
    }
  });

  test("yaygın ama resmî olmayan ad da kanununa çözülür (6698, 6502); metin ya da bitişik numara mülga 4077'yi söylüyorsa 4077'dir", () => {
    tablo([
      ["Kişisel Verileri Koruma Kanunu'nun 5. maddesi", ["6698:5"]],
      ["Tüketiciyi Koruma Kanunu m. 4", ["6502:4"]],
      ["Tüketicinin Korunması Kanunu'nun 4/2. maddesi", ["6502:4/2"]],
      ["tüketici kanunu 3/1-k maddesi", ["6502:3/1"]],
      // 4077 aynı resmî adı taşıyan mülga kanundur (6502 m. 86): TTK, TCK ve İş Kanunu gibi, tanım tablodan önce gelir.
      ["4077 sayılı Tüketicinin Korunması Hakkında Kanun yürürlükteydi. Tüketici Kanunu'nun 10. maddesi", ["4077:10"]],
      ["4077 Tüketici Kanunu'nun 4. maddesi", ["4077:4"]],
      ["4077 TKHK'nın 10/A maddesi", ["4077:10/A"]],
      ["mülga Tüketici Kanunu'nun 4. maddesi", []],
    ]);
  });

  test("«sayılı»sız numara (uyum kataloğunun yazımı: 6563 m.9/1): bilinen dört haneli numara ve hemen ardında madde işareti", () => {
    tablo([
      ["6563 m.9/1", ["6563:9/1"]],
      ["6563 m.9/1 ile 6502 m.48/5–6 birlikte uygulanır", ["6563:9/1", "6502:48/5"]],
      ["6502 m.3/1-h uyarınca", ["6502:3/1"]],
      ["sistem işleticiliği (6493 m.4-5)", ["6493:4", "6493:5"]],
      ["5651 md. 2 ve 5651 madde 8/A", ["5651:2", "5651:8/A"]],
      ["7545'in m. 5", ["7545:5"]],
      // Tabloda olmayan numara, metinde "sayılı" ile kanun olarak anılmışsa bilinir.
      ["5434 sayılı Kanun'a tabi iştirakçinin aylığı 5434 md.53 uyarınca", ["5434:53"]],
      ["2004 sayılı Kanun'a göre itiraz (2004 m. 62)", ["2004:62"]],
      ["KVKK m. 5 ve 1136 madde 36", ["6698:5", "1136:36"]], // 1136 önceki listenin maddesi değildir
      ["6563 m. 9 fıkra 1", ["6563:9/1"]],
      // Ardından fıkra gelen sayı fıkranındır: önündeki dört haneli sayı maddedir.
      ["TTK 1530 madde 2. fıkrası 3. cümlesi", ["6102:1530/2"]],
      ["TTK'nın 1530 md. 2. fıkrası", ["6102:1530/2"]],
      ["İİK 307 md. 1. fıkrası", ["2004:307/1"]],
      ["TBK m. 2010", ["6098:2010"]], // kanunda olmayan madde numarası düşürülmez: doğrulama yakalar
    ]);
    expect(isaretli("TTK'nın 1530 md. 2 nci fıkrası")).toEqual(["6102:1530"]);
    // Bilinmeyen numara ve yıl da olabilen 2004 atfa çevrilmez, ama sessiz de kalmaz.
    for (const m of ["5434 md.53 uyarınca", "2004 m. 62 uyarınca"]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi, m).toBe(1);
    }
  });

  // Tablodaki numaralardan yalnız 2004 yıla benzer. Atıf sözü orada bitiyorsa kanundur (ajan denemesi, 24 Aralık 2026: `{"atif": "2004 m. 68"}` geçersiz sayılmıştı).
  test("yıla benzeyen kanun numarası: atıf sözü tek başınaysa kanun, önünde tarih sözü varsa yıl", () => {
    sayacli([
      ["2004 m. 68", ["2004:68"], 0],
      ["2004 m.68/1", ["2004:68/1"], 0],
      ["2004 md. 68/b", ["2004:68"], 0],
      ["2004 madde 68", ["2004:68"], 0],
      ["2004 m. 68, 69 ve 70", ["2004:68", "2004:69", "2004:70"], 0],
      ["2004 m. 68 ve 69", ["2004:68", "2004:69"], 0],
      ["2004 m. 68/1 ile 68/A", ["2004:68/1", "2004:68/A"], 0],
      ["2004 m. 68 f. 1", ["2004:68/1"], 0],
      ["İtirazın kaldırılması (2004 m. 68) istendi.", ["2004:68"], 0],
      ["Dayanak: 2004 m. 68; itirazın kaldırılması", ["2004:68"], 0],
      ["İtirazın kaldırılması 2004 m. 68'e göre istenir.", ["2004:68"], 0],
      ["6100 m. 317; 2004 m. 68; 6102 m. 5/A", ["6100:317", "2004:68", "6102:5/A"], 0],
      ["2004 m. 68 ve 6100 m. 317", ["2004:68", "6100:317"], 0],
      ["İİK m. 67 ile 2004 m. 68", ["2004:67", "2004:68"], 0],
    ]);
    for (const once of ["Mart", "12 Mart", "1 Ocak", "yılı", "yılında", "Yıl:", "tarihli", "Tarih:", "Karar tarihi (", "2003 ve", "2003,", "İstanbul", "3. Baskı,"]) {
      const m = `${once} 2004 m. 68`;
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi, m).toBe(1);
    }
    for (const m of ["2004 yılı m. 68", "12.03.2004 m. 68", "2004/68 m. 5", "2003-2004 m. 68", "2004 m. 68 dm2", "2004 m2 68"]) expect(ayikla(m), m).toEqual([]);
  });

  test("«aynı Kanun»: yalnız `ayniKanun` istenince son anılan kanundur; varsayılan okuma (karar sayımı) değişmez", () => {
    const metin = "TBK'nın 49. maddesi ile aynı Kanun'un 53. maddesi ve aynı Yasanın 56/2. maddesi";
    const oku = (ayniKanun?: boolean): string[] => atiflariAyiklaDetay(metin, false, ayniKanun).atiflar.map((a) => (a.tur === "kanun" ? `${a.no}/${a.madde}` : a.tur));
    expect(oku()).toEqual(["6098/49"]);
    expect(oku(true)).toEqual(["6098/49", "6098/53", "6098/56"]);
  });

  test("«aynı Kanun»: son anılan kanun son madde atfının kanunu değilse ya da kuşku varsa çözülmez", () => {
    const oku = (metin: string): string[] => atiflariAyiklaDetay(metin, false, true).atiflar.map((a) => (a.tur === "kanun" ? `${a.no}/${a.madde}` : a.tur));
    expect(oku("TBK'nın 49. maddesi uygulanır. Anayasa'nın 36. maddesi gözetilir. Aynı Kanun'un 53. maddesi de uygulanır.")).toEqual(["6098/49", "2709/36"]); // Anayasa kanun diye anılmaz
    expect(oku("TBK'nın 49. maddesi (818 sayılı Borçlar Kanunu m. 41) uygulanır; aynı Kanun'un 53. maddesi de uygulanır.")).toEqual(["6098/49", "818/41"]); // ayraç içi
    expect(oku("TBK'nın 49. maddesine dayanılmış, HMK uyarınca bilirkişi raporu alınmıştır. Aynı Kanun'un 53. maddesi de uygulanır.")).toEqual(["6098/49"]); // HMK'nın maddesi yazılmamış
    expect(oku("5237 sayılı TCK'nın 157. maddesi ve 5271 sayılı CMK'nın 231. maddesi uyarınca, aynı Kanun'un 53. maddesi uygulanır.")).toEqual(["5237/157", "5271/231"]); // iki anlamlı
    // çözülemeyene dayanan zincir de çözülmez; araya giren çözülebilir atıf zinciri yeniden başlatır
    expect(oku("HMK uyarınca karar verilmiştir. Aynı Kanun'un 53. maddesi ve aynı Kanun'un 54. maddesi uygulanır.")).toEqual([]);
    expect(oku("HMK uyarınca karar verilmiştir. TBK'nın 49. maddesi ile aynı Kanun'un 53. maddesi uygulanır.")).toEqual(["6098/49", "6098/53"]);
  });

  test("yıla benzeyen kanun numarası: `surenCumle` ile atfı kanuna bağlayan sözden önce de kanundur, yıl olduğu belliyse yine değildir", () => {
    const suren = (m: string): [string[], number] => {
      const a = atiflariAyiklaDetay(m, true);
      return [a.atiflar.map(kisa), a.cozulemeyenKanunMaddesi];
    };
    for (const m of ["2004 m. 62 uyarınca", "2004 m. 62 gereğince itiraz edilmiştir", "Borçlu, 2004 md. 62 hükmüne göre itiraz etmiştir.", "takip 2004 madde 62 kapsamında durur"]) {
      expect(suren(m), m).toEqual([["2004:62"], 0]);
      expect(ayikla(m), m).toEqual([]); // kararların tam sayımı eski kuralla okur (`SAYIM_SURUMU`)
    }
    for (const m of ["Mart 2004 m. 62 uyarınca", "TBK 2004 m. 5 uyarınca", "Yönetmelik 2004 m. 5 hükmü", "2004 m. 62 tarihinde", "5434 md.53 uyarınca"]) expect(suren(m), m).toEqual([[], 1]);
  });

  // Hemen önündeki ad başka bir metnin, yerin ya da yayınevininse sayı onun yılıdır (r5-M1). Kanunun kendi adından, işaretten ve satır başından sonra numaradır.
  test("yıla benzeyen kanun numarası: başka bir kanunun, metnin ya da özel adın hemen ardındaysa yıl sayılır", () => {
    for (const once of [
      "Anayasa", "Anayasa değişikliği", "TBK", "tbk", "HMK.", "T.B.K.", "Borçlar Kanunu", "Türk Medeni Kanunu", "türk medeni kanunu", "Yönetmelik", "yönetmelik", "AB Tüzüğü", "Adana", "Adana'da", "Çorum", "Seçkin", "K.T.", "Eyl", "Yargıtay 12. HD",
    ]) {
      const m = `${once} 2004 m. 5`;
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi, m).toBe(1);
    }
    sayacli([
      ...["İİK", "İ.İ.K.", "İİK'nın", "İcra ve İflas Kanunu", "icra iflas kanunu", "Kanun", "Kanun No", "Kanun No:", "Bkz.", "bkz", "Dayanak:", "-", "a)", "(", "Adana,", "Adana\n", "HMK ve", "itirazın kaldırılması"].map((once): [string, string[], number] => [`${once} 2004 m. 68`, ["2004:68"], 0]),
      ["TBK m. 5, 2004 m. 68", ["6098:5", "2004:68"], 0],
      ["6100 m. 317;\n2004 m. 68", ["6100:317", "2004:68"], 0],
      ["- 6100 m. 317\n- 2004 m. 68", ["6100:317", "2004:68"], 0],
      ["Adana 3713 m. 7", ["3713:7"], 0], // yıla benzemeyen numara
    ]);
  });

  // 3713, 4925 gibi numaralar tabloda bir kısaltmanın öbür anlamıdır; numaranın kendisi tek kanundur.
  test("tabloda kısaltması ortak olan kanunun numarası da «sayılı»sız okunur", () => {
    sayacli([["3713 m. 7", ["3713:7"], 0], ["5607 md. 3", ["5607:3"], 0], ["4925 madde 5", ["4925:5"], 0], ["Sicil No 3713 m. 7", [], 1]]);
  });

  test("«sayılı»sız numara kuralı ölçüyü, tarihi, karar numarasını ve üç haneli madde numarasını kanun sanmaz", () => {
    for (const m of [
      "parselin 6098 m. 16 dm2 bölümü", "6098 m. 50 cm", "6098 m2 16 parça", "6098 metre 5 santim", "30.06.6098 m. 5", "2024/6098 m. 5", "12-6098 m. 5", "1.6098 m. 5",
      "298 m. 16", "657 m. 5", "6098 5. sıra", "160980 m. 5", "6098 mera 5",
    ]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi, m).toBe(0);
    }
  });

  test("ad başka bir kanunun adının parçasıysa ya da ülke/kurum adıysa çözülmez", () => {
    for (const m of [
      "Deniz İş Kanunu'nun 14. maddesi", // 854 sayılı ayrı kanun
      "Borçlar Kanunu'nun 41. maddesi", // 818 de olabilir 6098 de
      "Türk Medeni Kanununun Yürürlüğü ve Uygulama Şekli Hakkında Kanun'un 10. maddesi", // 4722
      "1961 Anayasası'nın 114. maddesi",
      "Anayasa Mahkemesi'nin 36. maddesi",
      "mülga Türk Ticaret Kanunu'nun 20. maddesi", // eski kanun: tablodaki numara değil
    ]) expect(ayikla(m), m).toEqual([]);
  });

  test("yabancı ülkenin kanunu Türk kanununa yazılmaz, sayılır (M-5)", () => {
    const coz = (m: string): [string[], number] => [ayikla(m), atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi];
    for (const m of [
      "Rusya Federasyonu İş Kanunu'nun 131. maddesi", "Rusya Federasyonu'nun İş Kanunu'nun 131. maddesi", "Irak İş Kanunu'nun 36. maddesi", "Irak'ın 37 sayılı İş Kanunu'nun 36. maddesi", "Libya İş Kanunu m. 12", "Suudi Arabistan Krallığı İş Kanunu m. 80",
      "Kazakistan Cumhuriyeti İş Kanunu m. 52", "Türkmenistan İş Kanunu m. 9", "Azerbaycan Medeni Kanunu'nun 5. maddesi", "ABD Anayasası m. 5", "Almanya Medeni Kanunu m. 242", "Katar Devleti Ceza Kanunu m. 5", "Alman İş Kanunu m. 1", "Kuzey Kıbrıs Türk Cumhuriyeti Anayasası m. 5",
      "Kazakistan Cumhuriyeti Devletinin 41 sayılı İş Kanunu m. 5",
    ]) expect(coz(m), m).toEqual([[], 1]);
    // Türkiye'nin kendi kanunu, ülke adı hemen önünde değilse de
    tablo([
      ["Türkiye Cumhuriyeti Anayasası'nın 36. maddesi ile Türkiye Cumhuriyeti İş Kanunu'nun 17. maddesi", ["2709:36", "4857:17"]],
      ["T.C. Anayasası m. 36", ["2709:36"]],
      ["2709 ... ... Cumhuriyeti Anayasası'nın 53. maddesi", ["2709:53"]], // adı silinmiş (anonimleştirilmiş) karar metni
      ["Irak'ta çalışan işçiye İş Kanunu'nun 17. maddesi uygulanır", ["4857:17"]],
      ["Libya'da geçen olayda Türk Borçlar Kanunu'nun 49. maddesi", ["6098:49"]],
    ]);
  });

  test("ayraçtaki 2004 yalnız İcra ve İflas Kanunu'nun numarasıdır, öbür kanunların yılıdır (M-14)", () => {
    tablo([
      ["Türk Ceza Kanunu (2004) m. 5", ["5237:5"]],
      ["Ceza Muhakemesi Kanunu (2004) 231. maddesi", ["5271:231"]],
      ["İcra ve İflas Kanunu (2004) m. 67; İcra İflas Kanunu (İİK) (2004) 68. maddesi", ["2004:67", "2004:68"]],
      ["Harçlar Kanunu (492) m. 28", ["492:28"]],
      ["Basın Kanunu (2004) m. 5", []],
    ]);
    expect(atiflariAyiklaDetay("Basın Kanunu (2004) m. 5").cozulemeyenKanunMaddesi).toBe(1);
  });

  test("tablodaki kanunun ayracındaki üç haneli sayı ancak kendi numarasıysa numaradır, değilse maddesidir", () => {
    tablo([
      ["DEVLET MEMURLARI KANUNU (657) Madde 13", ["657:13"]],
      ["Türk Ceza Kanunu (765) m. 5", ["765:5"]],
      ["1982 ANAYASASI (2709) Madde 22", ["2709:22"]],
      ["Anayasa (2709 sayılı) m. 22", ["2709:22"]],
      ["HMK (353), 355. maddesi uyarınca", ["6100:353"]], // 353 sayılı kanun değil, HMK'nın 353. maddesi
    ]);
    expect(atiflariAyiklaDetay("HMK (353), 355. maddesi uyarınca").cozulemeyenKanunMaddesi).toBe(1);
  });

  test("AY yalnız büyük harfle ve madde işaretiyle Anayasa'dır (süre olan 'ay' değil)", () => {
    expect(ayikla("AY m. 36")).toEqual(["2709:36"]);
    expect(ayikla("AY'nin 36. maddesi")).toEqual(["2709:36"]);
    for (const m of ["3 AY 18 GÜN HAPİS", "6 ay 5 gün", "altı ay m. 5", "AY 36"]) expect(ayikla(m), m).toEqual([]);
  });
});

describe("kanun atfı: metindeki tanım tablodan önce gelir (E6)", () => {
  test("TMK iki anlam: 3713 sayılı TMK terörle mücadele, tanımsızsa 4721", () => {
    expect(ayikla("TMK'nın 2. maddesi")).toEqual(["4721:2"]);
    expect(ayikla("3713 sayılı TMK'nın 5. maddesi; ayrıca TMK'nın 7/2. maddesi")).toEqual(["3713:5", "3713:7/2"]);
    // tanım sonra geliyorsa da tek anlam odur
    expect(ayikla("TMK m. 7/2 uyarınca, 3713 sayılı TMK'nın 5. maddesi gözetilerek")).toEqual(["3713:7/2", "3713:5"]);
  });

  test("kısaltma, tabloda olmayan bir kanun adının ayracındaysa o kanundur; numarası yazmıyorsa çözülmez (I-7)", () => {
    const coz = (m: string): [string[], number] => [ayikla(m), atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi];
    expect(coz("Terörle Mücadele Kanunu (TMK) m. 7 ve m. 17")).toEqual([[], 2]);
    expect(coz("Terörle Mücadele Kanunu’nun (kısaca “TMK”) 7. maddesi. TMK m. 17")).toEqual([[], 2]);
    expect(coz("Turizmi Teşvik Kanunu (TTK) m. 8")).toEqual([[], 1]);
    expect(coz("Kaçakçılıkla Mücadele Kanunu (KMK) m. 3. Kat Mülkiyeti Kanunu m. 20")).toEqual([["634:20"], 1]);
    expect(coz("2634 sayılı Turizmi Teşvik Kanunu (TTK) m. 8. TTK m. 9")).toEqual([["2634:8", "2634:9"], 0]);
    // Tanımdan sonra tablodaki kanun kendi adıyla tanımlanırsa yakın olan geçerlidir; ad hiçbir zaman öbür kanuna gitmez
    expect(coz("Turizmi Teşvik Kanunu (TTK) m. 8. 6102 sayılı Türk Ticaret Kanunu (TTK) m. 18. TTK m. 20")).toEqual([["6102:18", "6102:20"], 1]);
    expect(coz("Turizmi Teşvik Kanunu (TTK) m. 8. Türk Ticaret Kanunu m. 18")).toEqual([["6102:18"], 1]);
    // Baş harfleri tutmayan ya da tablodaki adla ortak sözcük taşıyan ad yazım hatasıdır; tablonun kendi adı ve kısa yazımı da tanım değildir
    for (const [m, beklenen] of [["Hukuk Mahkemeleri Kanunu (HMK) m. 353", "6100:353"], ["Kişisel Veri Koruma Kanunu (KVKK) m. 5", "6698:5"], ["Türk Medeni Kanunu (TMK) m. 2", "4721:2"], ["Medeni Kanun (TMK) m. 2", "4721:2"], ["Borçlar Kanunu'nun (TBK) 49. maddesi", "6098:49"], ["Yeni Türk Ticaret Kanunu (TTK) m. 18", "6102:18"], ["Ceza ve Güvenlik Tedbirlerinin İnfazı Hakkında Kanun (CMK) m. 231", "5271:231"]] as const) expect(coz(m), m).toEqual([[beklenen], 0]);
  });

  test("metin yalnız kısaltmanın öbür kanununu anıyorsa tablo karar vermez (I-7)", () => {
    const coz = (m: string): [string[], number] => [ayikla(m), atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi];
    expect(coz("3713 sayılı Terörle Mücadele Kanunu'nun 5. maddesi ve TMK'nın 7/2. maddesi")).toEqual([["3713:5"], 1]);
    expect(coz("3713 sayılı Kanun'un 5. maddesi. TMK m. 7/2")).toEqual([["3713:5"], 1]);
    expect(coz("5607 sayılı Kaçakçılıkla Mücadele Kanunu'nun 3. maddesi ve KMK'nın 5. maddesi")).toEqual([["5607:3"], 1]);
    expect(coz("4925 sayılı Kanun'un 5. maddesi. KTK m. 9")).toEqual([["4925:5"], 1]); // KTK: 2918 ve 4925
    expect(coz("4925 sayılı Karayolu Taşıma Kanunu (KTK) m. 5. KTK m. 9")).toEqual([["4925:5", "4925:9"], 0]);
    expect(coz("Karayolu Taşıma Kanunu'na göre KTK m. 9")).toEqual([[], 1]);
    expect(coz("4925 sayılı Kanun'un 5. maddesi. 2918 sayılı Kanun'un 85. maddesi. KTK m. 97")).toEqual([["4925:5", "2918:85", "2918:97"], 0]);
    // Tablodaki kanun da anılıyorsa (numarasıyla ya da adıyla) tablo geçerlidir
    expect(coz("3713 sayılı Kanun'un 5. maddesi. TMK m. 2. 4721 sayılı Kanun'un 6. maddesi")).toEqual([["3713:5", "4721:2", "4721:6"], 0]);
    expect(coz("3713 sayılı Kanun'un 5. maddesi. Türk Medeni Kanunu'nun 6. maddesi. TMK m. 2")).toEqual([["3713:5", "4721:6", "4721:2"], 0]);
    // Kural yalnız kısaltması ortak olanlarda işler. Adı da ortak eski kanunu numarasıyla anan metin "TMK", "TCK", "İş Kanunu" derken yürürlüktekini kasteder (2. HD 2009/2851, 1475 m. 14)
    expect(coz("743 sayılı Türk Kanunu Medenisi hükümleri uygulanır. TMK m. 166/1")).toEqual([["4721:166/1"], 0]);
    expect(coz("765 sayılı Kanun'un 102. maddesi. TCK m. 66")).toEqual([["765:102", "5237:66"], 0]);
    expect(coz("1475 sayılı Kanun'un 14. maddesi ve İş Kanunu'nun 17. maddesi")).toEqual([["1475:14", "4857:17"], 0]);
  });

  test("öbür kanun numarasıyla değil adıyla anılınca da tablo karar vermez (I-7)", () => {
    const satirlar: [string, string[], number][] = [
      ["Kaçakçılıkla Mücadele Kanunu'na muhalefet suçunda KMK m. 5 uyarınca etkin pişmanlık", [], 1],
      ["Terörle Mücadele Kanunu'nun 7. maddesinin ikinci fıkrası (TMK m. 7/2)", [], 2],
      ["Terörle Mücadele Kanunu – TMK m. 7/2", [], 1],
      ["Terörle Mücadele Kanunu [TMK] m. 7/2", [], 1],
      ["Terörle Mücadele Kanunu (bundan sonra “TMK” olarak anılacaktır) uygulanır. TMK m. 5", [], 1],
      ["TMK (Terörle Mücadele Kanunu) m. 7/2", [], 1],
      ["Kaçakçılıkla Mücadele Kanunu (5607) ve KMK m. 5", [], 1],
      ["TMK m. 5 uygulanır. Terörle\nMücadele Yasası böyle der.", [], 1],
      ["TERÖR İLE MÜCADELE KANUNU gereği TMK m. 5; Kaçakçılık ile Mücadele K. gereği KMK m. 3", [], 2],
      // İki kanun da anılıyorsa tablo geçerlidir; tam ad her zaman kendi kanunudur
      ["Terörle Mücadele Kanunu ile Türk Medeni Kanunu ayrı kanunlardır. TMK m. 2", ["4721:2"], 0],
      ["Terörle Mücadele Kanunu uygulanmaz. 4721 sayılı Kanun'un 6. maddesi. TMK m. 2", ["4721:6", "4721:2"], 0],
      ["Kaçakçılıkla Mücadele Kanunu uygulanmaz. 634 sayılı Kanun'un 20. maddesi. KMK m. 5", ["634:20", "634:5"], 0],
      ["Terörle Mücadele Kanunu uygulanmaz; Türk Medeni Kanunu m. 2", ["4721:2"], 0],
      // Kanun değil, birim adı
      ["Terörle Mücadele Şube Müdürlüğü tutanağı; TMK m. 24", ["4721:24"], 0],
      ["Kaçakçılıkla Mücadele Daire Başkanlığı yazısı; KMK m. 20", ["634:20"], 0],
    ];
    for (const [metin, beklenen, sayi] of satirlar) {
      expect.soft(ayikla(metin), metin).toEqual(beklenen);
      expect.soft(atiflariAyiklaDetay(metin).cozulemeyenKanunMaddesi, metin).toBe(sayi);
    }
  });

  test("ortak olan yalnız kısaltmaysa tanım tam ada geçmez: 3713 sayılı TMK, Türk Medeni Kanunu'nu 3713 yapmaz (I-7)", () => {
    tablo([
      ["3713 sayılı TMK'nın 5. maddesi ile Türk Medeni Kanunu'nun 2. maddesi", ["3713:5", "4721:2"]],
      ["3713 sayılı Terörle Mücadele Kanunu (TMK) m. 5 ve Türk Medeni Kanunu m. 2 ve TMK m. 7", ["3713:5", "4721:2", "3713:7"]],
      ["5607 sayılı KMK'nın 3. maddesi. Kat Mülkiyeti Kanunu'nun 20. maddesi. KMK m. 5", ["5607:3", "634:20", "5607:5"]],
      ["5607 KMK 3/5", ["5607:3/5"]],
      ["743 sayılı TMK'nın 2. maddesi. Türk Medeni Kanunu'nun 6. maddesi", ["743:2", "743:6"]], // adı da ortak
    ]);
  });

  test("kısaltmaya bitişik, tablonun bilmediği numara başka bir kanunu gösterir: madde çözülmez (I-7)", () => {
    const coz = (m: string): [string[], number] => [ayikla(m), atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi];
    expect(coz("2634 TTK m. 8")).toEqual([["2634:8"], 0]);
    expect(coz("5275 CMK 231")).toEqual([[], 1]);
    // Maddesi de yılı da olabilen sayı kanun numarası sanılmaz
    expect(coz("CMK 231 TCK 53")).toEqual([["5271:231", "5237:53"], 0]);
    expect(coz("TTK 1530 TBK 117")).toEqual([["6102:1530", "6098:117"], 0]);
    expect(coz("2004 TCK m. 5")).toEqual([["5237:5"], 0]);
  });

  test("birden çok tanımda en yakın önceki geçerlidir", () => {
    expect(ayikla("6762 sayılı TTK'nın 20. maddesi ve TTK m. 21. Bugün 6102 sayılı TTK'nın 18. maddesi ve TTK m. 19 uygulanır.")).toEqual(["6762:20", "6762:21", "6102:18", "6102:19"]);
  });

  test("765 tanımı yalnız kendi cümlesinde geçerlidir: başka cümledeki «TCK» yürürlükteki 5237'dir", () => {
    tablo([
      ["765 sayılı TCK'nın 102. md. ile TCK'nın 104. maddesi lehedir. TCK'nın 53. maddesi ayrıca gözetilir.", ["765:102", "765:104", "5237:53"]],
      ["Suç tarihinde 765 sayılı Türk Ceza Kanunu yürürlükteydi. Türk Ceza Kanunu'nun 66. maddesi ve TCK 67", ["5237:66", "5237:67"]],
      ["5237 sayılı TCK'nın 53. maddesi. 765 sayılı TCK'nın 102. maddesi lehe değildir. TCK'nın 62. maddesi", ["5237:53", "765:102", "5237:62"]],
      // Aynı cümlede ikisi de yazıyorsa en yakın önceki geçerlidir.
      ["765 sayılı TCK'nın 102. maddesi ile 5237 sayılı TCK'nın 66. maddesi ve TCK'nın 67. maddesi", ["765:102", "5237:66", "5237:67"]],
      ["5237 sayılı TCK'nın 66. maddesi ile 765 sayılı TCK'nın 102. maddesi ve TCK'nın 104. maddesi", ["5237:66", "765:102", "765:104"]],
      // Tanım sonradan geliyorsa öndeki ada geçmez.
      ["TCK'nın 53. maddesi uygulanır; suç tarihinde 765 sayılı TCK yürürlükteydi", ["5237:53"]],
      ["TCK'nın 53. maddesi ile 765 sayılı TCK'nın 102. maddesi", ["5237:53", "765:102"]],
      // "Eski" nitelemesi cümleye bağlı değildir: hangi kanun olduğu metnin herhangi bir yerinde yazabilir.
      ["765 sayılı TCK yürürlükten kalktı. Eski TCK'nın 102. maddesi lehedir.", ["765:102"]],
      // Öbür eski kanunların tanımı metnin tamamında geçerlidir: dönemin kararları kanunu bir kez numarasıyla yazar.
      ["6762 sayılı TTK'nın 20. maddesi. TTK'nın 21. maddesi", ["6762:20", "6762:21"]],
      ["743 sayılı TMK'nın 134. maddesi. TMK m. 135", ["743:134", "743:135"]],
    ]);
  });

  test("tablonun o ad için bilmediği numara yazım hatasıdır: metnin kalanına yayılmaz", () => {
    tablo([
      ["5275 sayılı CMK'nın 231. maddesi uygulandı. CMK'nın 223. maddesi ve CMK 232", ["5275:231", "5271:223", "5271:232"]],
      ["5275 sayılı Ceza Muhakemesi Kanunu'nun (CMK) 231. maddesi; CMK m. 223", ["5275:231", "5271:223"]],
      ["1086 sayılı HMK'nın 100. maddesi ile HMK'nın 114. maddesi", ["1086:100", "6100:114"]],
      ["5818 sayılı BK'nın 41. maddesi. BK m. 49", ["5818:41"]], // çok anlamlı ad tanımsız kalır
      ["5275 sayılı TCK yürürlükteydi. Eski TCK'nın 102. maddesi", []],
      ["2918 sayılı KTK'nın 85. maddesi. KTK m. 86", ["2918:85", "2918:86"]], // tabloda olmayan kısaltmanın tek kaynağı metindir
    ]);
  });

  test("numarası başka cümledeki tanımdan gelen atıf işaretlenir: tablo o ada başka bir kanun veriyor", () => {
    const isaretliler = (metin: string): string[] => {
      const a = atiflariAyiklaDetay(metin);
      return a.atiflar.flatMap((x) => {
        const tablodaki = a.tanimdanGelen.get(atifAnahtari(x));
        return tablodaki === undefined ? [] : [`${kisa(x)} / ${tablodaki.no} ${tablodaki.ad}`];
      });
    };
    for (const [metin, beklenen] of [
      ["6762 sayılı TTK yürürlükteydi. TTK'nın 1500. maddesi ve Türk Ticaret Kanunu m. 20/2", ["6762:1500 / 6102 Türk Ticaret Kanunu", "6762:20/2 / 6102 Türk Ticaret Kanunu"]],
      ["Tüketici Kanunu'nun 73. maddesi uygulanır. 4077 sayılı TKHK yürürlükten kalktı.", ["4077:73 / 6502 Tüketicinin Korunması Hakkında Kanun"]], // tanım sonradan da gelebilir
      ["765 sayılı TCK yürürlükten kalktı. Eski TCK'nın 900. maddesi", ["765:900 / 5237 Türk Ceza Kanunu"]],
      // Numara aynı cümlede ya da adın yanında yazıyor.
      ["6762 sayılı TTK'nın 20. maddesi ile TTK'nın 1500. maddesi", []],
      ["6762 sayılı TTK yürürlükteydi. 6762 sayılı TTK'nın 1500. maddesi, Türk Ticaret Kanunu (6762) m. 1501", []],
      // Aynı madde bir kez bile kendi numarasıyla anıldıysa kuşku yoktur.
      ["6762 sayılı TTK'nın 1500. maddesi. TTK m. 1500", []],
      ["6762 sayılı TTK yürürlükteydi. TTK m. 1500 uygulanır. 6762 sayılı TTK m. 1500", []],
      // Tanım tablonun kendi numarasıdır ya da tablo o ada numara vermez.
      ["6102 sayılı TTK yürürlüktedir. TTK m. 1600", []],
      ["818 sayılı BK yürürlükteydi. BK m. 600", []],
      ["2918 sayılı KTK yürürlüktedir. KTK m. 500", []],
    ] as const) expect(isaretliler(metin), metin).toEqual(beklenen);
  });

  test("tanım açık adla ya da parantezle de yapılabilir", () => {
    expect(ayikla("6762 sayılı Türk Ticaret Kanunu yürürlükteyken TTK m. 20/2")).toEqual(["6762:20/2"]);
    expect(ayikla("765 sayılı Türk Ceza Kanunu'nun 102. maddesi ve Türk Ceza Kanunu'nun 104. maddesi")).toEqual(["765:102", "765:104"]);
    expect(ayikla("6325 sayılı Hukuk Uyuşmazlıklarında Arabuluculuk Kanunu (HUAK) uyarınca, HUAK m. 18/A")).toEqual(["6325:18/A"]);
    expect(ayikla("2918 sayılı Karayolları Trafik Kanunu (“KTK”) ve KTK'nın 85. maddesi")).toEqual(["2918:85"]);
  });

  test("tabloda olmayan kısaltma yalnız metinde tanımlıysa çözülür: 818 sayılı BK → BK m. 41", () => {
    expect(ayikla("818 sayılı BK yürürlükteyken BK m. 41")).toEqual(["818:41"]);
    expect(ayikla("818 sayılı BK'nun 41. maddesi ve BK.nun 49. maddesi")).toEqual(["818:41", "818:49"]);
    expect(ayikla("BK m. 41")).toEqual([]);
    expect(ayikla("5520 sayılı KVK'nın 32. maddesi; KVK m. 32/A")).toEqual(["5520:32", "5520:32/A"]);
  });

  test("ada bitişik numara da tanımdır («5237 TCK'nın 312», «765 TCK 102/4»): ne uzaktaki tanım ne tablo onu ezer", () => {
    expect(ayikla("765 sayılı TCK'nın 146. maddesi (5237 TCK'nın 312, 313 maddeleri)")).toEqual(["765:146", "5237:312", "5237:313"]);
    expect(ayikla("6762 sayılı TTK'nın 20. maddesi. Öte yandan 6102 TTK'nın 447. maddesi; TTK m. 448")).toEqual(["6762:20", "6102:447", "6102:448"]);
    expect(ayikla("765 TCK 102/4")).toEqual(["765:102/4"]);
    expect(ayikla("765 Türk Ceza Kanunu'nun 102. maddesi")).toEqual(["765:102"]);
    expect(ayikla("6762 TTK m. 20; 743 TMK m. 2; 1475 İş Kanunu m. 14")).toEqual(["6762:20", "743:2", "1475:14"]);
    expect(ayikla("3713 TMK'nın 7/2. maddesi, 818 BK'nın 41. maddesi ve 2709 Anayasa m. 36")).toEqual(["3713:7/2", "818:41", "2709:36"]);
    // Adın kanunlarından olmayan sayı madde, sayfa ya da yıldır.
    expect(ayikla("CMK 231 TCK 53")).toEqual(["5271:231", "5237:53"]);
    expect(ayikla("1 Haziran 2005 TCK m. 53; s. 214 TCK 62; madde 765 TCK 81")).toEqual(["5237:53", "5237:62", "5237:81"]);
  });

  test("mülga/eski nitelemesi: numara metindeyse o, değilse çözülmez; 'yeni' tablodakidir", () => {
    expect(ayikla("6762 sayılı eski TTK'nın 20. maddesi")).toEqual(["6762:20"]);
    expect(ayikla("818 sayılı (mülga) BK'nun 41. maddesi")).toEqual(["818:41"]);
    expect(ayikla("6762 sayılı TTK yürürlükteyken 6102 sayılı TTK çıktı; eski TTK m. 20 ile yeni TTK m. 18")).toEqual(["6762:20", "6102:18"]);
    expect(ayikla("6762 sayılı TTK yürürlükten kalktı. Yeni TTK m. 18")).toEqual(["6102:18"]); // metinde yalnız eski tanım olsa da
    expect(ayikla("eski TTK m. 20")).toEqual([]);
    expect(atiflariAyiklaDetay("eski TTK m. 20").cozulemeyenKanunMaddesi).toBe(1);
  });

  test("ön ekli kısaltma: eTTK, e-TTK, e.TCK, mBK eski kanundur; yTBK, YTTK yenisidir (M-3)", () => {
    const coz = (m: string): [string[], number] => [ayikla(m), atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi];
    // eskisinin numarası metinde yoksa yenisine yazılmaz, sayılır
    for (const m of ["e-TTK m. 20", "eTTK m. 20", "eTTK 20", "e.TCK m. 102", "E.TCK m. 102", "eBK m. 41", "mBK m. 41", "E.BK m. 41", "ETTK m. 20", "mTCK'nın 102. maddesi"]) expect(coz(m), m).toEqual([[], 1]);
    tablo([
      ["6762 sayılı TTK'nın 20. maddesi. Olaya eTTK m. 21 uygulanır", ["6762:20", "6762:21"]],
      ["818 sayılı Borçlar Kanunu'nun 41. maddesi; eBK m. 49, e-BK m. 50, mBK'nın 51. maddesi", ["818:41", "818:49", "818:50", "818:51"]],
      ["6762 sayılı eTTK'nın 20. maddesi ile TTK'nın 18. maddesi", ["6762:20", "6102:18"]],
      ["yTTK m. 18, y-TBK m. 49, yTMK'nın 2. maddesi, YTCK m. 53", ["6102:18", "6098:49", "4721:2", "5237:53"]],
      ["6762 sayılı TTK'nın 20. maddesi ve yTTK'nın 18. maddesi", ["6762:20", "6102:18"]],
      ["yeni BK m. 49 ve yeni Medeni Kanun'un 2. maddesi", ["6098:49", "4721:2"]],
      // esas işareti, madde işareti, yönelme eki ve liste imi ön ek değildir
      ["2019/1 E.TCK'nın 53. maddesi; 2019/2 E. TCK m. 54", ["5237:53", "5237:54"]],
      ["İİK m. 298 (m.İİK m. 305)", ["2004:298", "2004:305"]],
      ["mağdur ...'e CMK'nın 35. maddesi uyarınca okundu. e- TCK'nın 53. maddesi", ["5271:35", "5237:53"]],
    ]);
    expect(coz("6098 sayılı BK'nın 49. maddesi ve eBK m. 41")).toEqual([["6098:49"], 1]);
  });

  test("eski kanunun kendi kısaltması varsa ya da aynı cümlede «mülga» deniyorsa yalın ad yürürlüktekidir (M-3)", () => {
    tablo([
      ["6762 sayılı mülga Türk Ticaret Kanunu (eTTK) m. 20 ile TTK m. 18", ["6762:20", "6102:18"]],
      ["6762 sayılı Türk Ticaret Kanunu (ETTK) m. 20 ile TTK m. 18; ETTK m. 21", ["6762:20", "6102:18", "6762:21"]],
      ["6762 sayılı Türk Ticaret Kanunu (eTTK) m. 20. Türk Ticaret Kanunu'nun 18. maddesi ve TTK m. 19; eTTK m. 21", ["6762:20", "6102:18", "6102:19", "6762:21"]],
      ["mülga 6762 sayılı TTK'nın 20. maddesi ile TTK'nın 18. maddesi ve eski TTK'nın 21. maddesi", ["6762:20", "6102:18", "6762:21"]],
      ["765 sayılı mülga TCK'nın 102. maddesi ile TCK'nın 66. maddesi", ["765:102", "5237:66"]],
      // çok anlamlı adın tek ipucu tanımdır: yayılır
      ["818 sayılı mülga Borçlar Kanunu'nun 41. maddesi ile BK m. 49", ["818:41", "818:49"]],
      // nitelemesiz tanım da yayılır (metin eski kanunu anlatıyor)
      ["6762 sayılı Türk Ticaret Kanunu m. 20. TTK m. 21", ["6762:20", "6762:21"]],
      ["6762 sayılı Türk Ticaret Kanunu (mehaz) m. 20. TTK m. 21", ["6762:20", "6762:21"]],
    ]);
    // Başka cümledeki yalın ad hangisidir belli değildir: kararlar eskisini de böyle anar. Tanım geçerlidir ama atıf işaretlenir
    const r = atiflariAyiklaDetay("Davacı, TTK'nın 1301. maddesine dayanmıştır. Mahkeme mülga 6762 sayılı TTK'nın 1268. maddesini uygulamıştır.");
    expect(r.atiflar.map(kisa)).toEqual(["6762:1301", "6762:1268"]);
    expect([...r.tanimdanGelen]).toEqual([["kanun|6762|1301|", { no: "6102", ad: "Türk Ticaret Kanunu" }]]);
  });

  test("tebliğ numarası kanun numarası değildir: 385 sayılı Vergi Usul Kanunu Genel Tebliği", () => {
    expect(ayikla("385 sayılı Vergi Usul Kanunu Genel Tebliği'nin 3. maddesi ve VUK m. 229")).toEqual(["213:229"]);
  });

  test("yürürlük kanunu tanım sayılmaz: 6103 sayılı TTK'nın Yürürlüğü … Kanun, TTK'yı 6103 yapmaz", () => {
    expect(ayikla("6103 sayılı TTK'nın Yürürlüğü ve Uygulama Şekli Hakkında Kanun'un 5. maddesi ile TTK'nın 18. maddesi")).toEqual(["6103:5", "6102:18"]);
  });
});

describe("kanun atfı: çoklu madde, aralık, zincir (E6)", () => {
  test("liste ayrı atıflar olur; aralık iki ucu verir", () => {
    tablo([
      ["4857 sayılı İş Kanunu'nun 17, 18 ve 21. maddeleri", ["4857:17", "4857:18", "4857:21"]],
      ["4857 sayılı İş Kanunu'nun 17., 18. ve 21. maddeleri", ["4857:17", "4857:18", "4857:21"]],
      ["TBK m. 347 ve 350", ["6098:347", "6098:350"]],
      ["TBK m. 347, 350", ["6098:347", "6098:350"]],
      ["İş Kanunu m. 18-21", ["4857:18", "4857:21"]],
      ["İş Kanunu'nun 18-21. maddeleri", ["4857:18", "4857:21"]],
      ["İş Kanunu'nun 18 ila 21. maddeleri", ["4857:18", "4857:21"]],
      ["6698 sayılı Kanun'un 5. ve 99. maddeleri", ["6698:5", "6698:99"]],
      ["TCK'nın 142/1-b, 143, 35/2 ve 62. maddeleri", ["5237:142/1", "5237:143", "5237:35/2", "5237:62"]],
      ["TBK'nın 49 ve devamı maddeleri", ["6098:49"]],
      ["TBK'nın 49 vd. maddeleri", ["6098:49"]],
      ["TCK'nın 53. maddesi ve 58. maddesi", ["5237:53", "5237:58"]],
      ["İİK'nın 366. ve HUMK'nun 438. maddeleri", ["2004:366", "1086:438"]],
    ]);
  });

  test("madde işaretli listede ikinci sayı ancak madde gibi duruyorsa alınır (süre, tarih, başka kanun numarası değil)", () => {
    tablo([
      ["TBK m. 347, 6100 sayılı HMK m. 4", ["6098:347", "6100:4"]],
      ["TBK m. 347, 12.03.2024 tarihli ihtar", ["6098:347"]],
      ["TBK m. 347 ve 10 yıllık uzama süresi", ["6098:347"]],
      ["TBK m. 347, 3. HD kararı", ["6098:347"]],
      ["TBK m. 347, 2. fıkra", ["6098:347/2"]], // sayı fıkranındır, ikinci bir madde değil
    ]);
  });

  test("iki kanunun paylaştığı «maddeleri» ve «maddesi» sözü ikisine de aittir (I-2)", () => {
    tablo([
      ["4721 sayılı Türk Medeni Kanunu'nun 6. ve 6100 sayılı Hukuk Muhakemeleri Kanunu'nun 190. maddeleri", ["4721:6", "6100:190"]],
      ["6102 sayılı Türk Ticaret Kanunu'nun 5/A ve 6325 sayılı Kanun'un 18/A maddesi", ["6102:5/A", "6325:18/A"]],
      ["5237 sayılı Kanun'un 53 ve 5271 sayılı Kanun'un 231. maddeleri", ["5237:53", "5271:231"]],
      ["TMK'nın 6. ve HMK'nın 190. maddesi", ["4721:6", "6100:190"]],
      ["TMK'nın 6, 7 ve HMK'nın 190. maddeleri", ["4721:6", "4721:7", "6100:190"]],
      ["TMK'nın 6, 6098 sayılı Kanun'un 49/1 ve HMK'nın 190. maddeleri", ["4721:6", "6098:49/1", "6100:190"]],
      ["TMK'nın 6. ve aynı Kanun'un 7. maddeleri", ["4721:6"]],
      ["Türk Medeni Kanunu 6 ve Hukuk Muhakemeleri Kanunu 190. maddeleri", ["4721:6", "6100:190"]],
    ]);
    // Ortak sözün uzağındaki sayı, yıl ve süre madde değildir
    tablo([
      ["Kanun'un 2016 ve 6698 sayılı Kanun'un 5. maddesi", ["6698:5"]],
      ["KVKK'nın 2016 ve TCK'nın 135. maddesi", ["5237:135"]],
      ["KVKK'nın 10 yıllık ve TCK'nın 135. maddesi", ["5237:135"]],
      ["KVKK'nın 5 temel ilkesi ve TCK'nın 135. maddesi", ["5237:135"]],
    ]);
  });

  test("zincir fıkradan, bentten ve cümleden sonra da sürer (I-1)", () => {
    tablo([
      ["KVKK'nın 5. maddesinin 2. fıkrası ve 6. maddesinin 3. fıkrası", ["6698:5/2", "6698:6/3"]],
      ["TCK'nın 142. maddesinin 2. fıkrasının (h) bendi ve 143. maddesinin 1. fıkrası", ["5237:142/2", "5237:143/1"]],
      ["KVKK'nın 5. maddesinin ikinci fıkrası ve 60. maddesi", ["6698:5", "6698:60"]],
      [
        "5237 sayılı Kanun'un 188 inci maddesinin üçüncü fıkrası, 62 nci maddesi, 52 nci maddesinin ikinci ve dördüncü fıkraları, 53 üncü maddesinin birinci, ikinci fıkraları ile üçüncü fıkrasının ilk cümlesi ve 58 inci maddesi uyarınca",
        ["5237:188", "5237:62", "5237:52", "5237:53", "5237:58"],
      ],
      ["KVKK'nın 6. maddesinin (a), (b) ve (c) bentleri ile 7. maddesi", ["6698:6", "6698:7"]],
      ["KVKK'nın 9. maddesinin (1) numaralı fıkrasının (c) bendinin (2) numaralı alt bendi, 12. maddesi", ["6698:9", "6698:12"]],
      ["TBK'nın 49. maddesinin 1. fıkrasının a/1 bendi ile m. 50", ["6098:49/1", "6098:50"]],
      ["TBK m. 49 f. 1 b. a ve m. 50", ["6098:49/1", "6098:50"]],
      ["TCK'nın 142/2 fıkrasının h bendi ve 143. maddesi", ["5237:142/2", "5237:143"]],
      ["KVKK'nın 5. maddesi hükmü ile 6. maddesi hükümleri", ["6698:5", "6698:6"]],
      ["TCK'nın 116. maddesinin 1. fıkrası delaletiyle 119. maddesi", ["5237:116/1", "5237:119"]],
      ["TCK'nın 37. maddesi yollaması ile 157. maddesi", ["5237:37", "5237:157"]],
      ["1086 sayılı HUMK'nun 438. maddesinin yedi, sekiz ve dokuzuncu fıkraları ile 440. maddesi", ["1086:438", "1086:440"]],
    ]);
    // Kuyruk ayraçtaki öbür kanunu yutmaz
    expect(ayikla("818 sayılı BK m. 41 ve TBK m. 50 (BK m. 42) hükmünde")).toEqual(["818:41", "6098:50", "818:42"]);
    expect(ayikla("KVKK m. 5, m. 6 (a) bendi")).toEqual(["6698:5", "6698:6"]);
    // "1/b fıkrası" 49. maddenin fıkrasıdır, madde 1 değil; "53/1 fıkrası" ise yeni bir maddedir
    expect(ayikla("2577 sayılı Kanun'un 49. maddesi, 1/b fıkrası uyarınca")).toEqual(["2577:49"]);
    expect(ayikla("TCK'nın 62. maddesi, 53/1 fıkrası uyarınca")).toEqual(["5237:62", "5237:53/1"]);
  });

  test("kanunla yönetmeliğin paylaştığı «maddeleri» sözü kanunun maddesini de bağlar; yönetmeliğinki alınmaz (tur 2, sayacın gösterdiği)", () => {
    const coz = (m: string): [string[], number] => [ayikla(m), atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi];
    for (const [m, beklenen] of [
      ["2797 sayılı Yargıtay Kanunu'nun 40. ve Yargıtay İç Yönetmeliği'nin 18. maddeleri uyarınca", ["2797:40"]],
      ["5684 sayılı Sigortacılık Kanunu'nun 30/17 nci, Sigortacılıkta Tahkime İlişkin Yönetmelik'in 16/13 üncü maddesi", ["5684:30/17"]],
      ["4857 sayılı Kanun'un 77. ve İşçi Sağlığı ve İş Güvenliği Tüzüğünün 2. maddeleri", ["4857:77"]],
      ["5510 sayılı Yasanın 21., 4857 sayılı Yasanın 77. ve Tüzüğün 2. maddeleri", ["5510:21", "4857:77"]],
    ] as const) expect(coz(m), m).toEqual([beklenen, 0]);
    // araya yeni bir cümle giriyorsa ya da yönetmeliğin maddesi yoksa sayı bağlanmaz, sayılır
    for (const m of ["2797 sayılı Yargıtay Kanunu'nun 40 ve Yargıtay İç Yönetmeliği uyarınca", "2797 sayılı Yargıtay Kanunu'nun 40; Yargıtay İç Yönetmeliği'nin 18. maddesi"]) expect(coz(m), m).toEqual([[], 1]);
  });

  test("fıkradan sonra başka bir metnin maddesi ya da yeni bir cümle geliyorsa zincir sürmez", () => {
    expect(ayikla("KVKK'nın 5. maddesinin 2. fıkrası ve Yönetmeliğin 6. maddesi")).toEqual(["6698:5/2"]);
    expect(ayikla("TBK'nın 49. maddesinin 1. fıkrası ile sözleşmenin 5. maddesi")).toEqual(["6098:49/1"]);
    expect(ayikla("KVKK'nın 5. maddesinin 2. fıkrası uygulanır. 6. maddesi de incelenmiştir.")).toEqual(["6698:5/2"]);
    expect(ayikla("KVKK'nın 5. maddesinin 2. fıkrası ve TBK'nın 49. maddesi")).toEqual(["6698:5/2", "6098:49"]);
  });

  test("zincirdenGelen: listenin ve zincirin devamı işaretlenir; ilk madde ve doğrudan kanunuyla anılan madde işaretlenmez", () => {
    // Ceza kararı kalıbı: 62 ve 53, adı yazılmayan TCK'nındır
    const ceza = "6136 sayılı Kanun'un 13. maddesinin 1. fıkrası, 62. maddesi, 53. maddesi uyarınca";
    expect(ayikla(ceza)).toEqual(["6136:13/1", "6136:62", "6136:53"]);
    expect(zincirden(ceza)).toEqual(["6136:62", "6136:53"]);
    expect(zincirden("3713 sayılı Kanunun 3, 5/1, 53, 58/9, 63 maddeleri")).toEqual(["3713:5/1", "3713:53", "3713:58/9", "3713:63"]);
    expect(zincirden("KVKK m. 5 ve 6 uyarınca")).toEqual(["6698:6"]);
    expect(zincirden("CMK 231, 232")).toEqual(["5271:232"]);
    expect(zincirden("m. 5 ve 6, 6698 sayılı Kanun")).toEqual(["6698:6"]);
    expect(zincirden("TMK'nın 6, 7 ve HMK'nın 190. maddeleri")).toEqual(["4721:7"]);
    expect(zincirden("KVKK'nın 5. maddesi; TBK m. 49")).toEqual([]);
    // Fıkra farkı kimliği değiştirmez: 6. madde bir kez doğrudan anılmış
    expect(zincirden("KVKK'nın 5. ve 6. maddeleri; KVKK m. 6/3")).toEqual([]);
    expect(zincirden("KVKK m. 6/3 uygulanır. KVKK'nın 5. ve 6. maddeleri")).toEqual([]);
    expect(zincirden("Yargıtay 9. HD, 2020/1 E., 2020/2 K.")).toEqual([]);
  });

  test("noktalı virgül, eğik çizgi ve kısa çizgi de zincir ayracıdır (M-8)", () => {
    tablo([
      ["HMK m. 114/1-c; 115/2", ["6100:114/1", "6100:115/2"]],
      ["KVKK m. 5/2; m. 6/3", ["6698:5/2", "6698:6/3"]],
      ["TBK'nın 49. maddesi; 50. maddesi", ["6098:49", "6098:50"]],
      ["TBK m. 49 / m. 50", ["6098:49", "6098:50"]],
      ["TBK m.49-m.50 ve TTK m.18/m.19", ["6098:49", "6098:50", "6102:18", "6102:19"]],
      ["TBK m. 49 – m. 52", ["6098:49", "6098:52"]],
      // ayraçtan sonra başka bir şey başlıyorsa madde değildir
      ["TBK m. 49; 5 gün içinde", ["6098:49"]],
      ["TMK m. 166; 2. HD uygulaması", ["4721:166"]],
      ["KVKK m. 5; Yönetmelik m. 7", ["6698:5"]],
    ]);
    expect(zincirden("HMK m. 114/1-c; 115/2")).toEqual(["6100:115/2"]);
    expect(zincirden("KVKK m. 5/2; m. 6/3")).toEqual(["6698:6/3"]);
  });

  test("ayraç içindeki söz kanunu maddesinden, zinciri de öncesinden ayırmaz (M-8)", () => {
    tablo([
      ["KVKK (6698 sayılı) m. 5; TTK (6762 sayılı Kanun) m. 20", ["6698:5", "6762:20"]],
      ["KVKK'nın (7499 sayılı Kanun ile değişik) 6. maddesi", ["6698:6"]],
      ["KVKK'nın (7499 sayılı Kanun'un 33. maddesiyle değişik) 6. maddesi", ["7499:33", "6698:6"]],
      ["2577 sayılı İdari Yargılama Usulü Kanunu'nun (Geçici 8. maddesi uyarınca uygulanmasına devam edilen) 54. maddesi", ["2577:geçici 8", "2577:54"]],
      ["KVKK m. 5 (işleme şartları), m. 6 (özel nitelikli veriler) ve m. 12 (veri güvenliği)", ["6698:5", "6698:6", "6698:12"]],
      ["TBK'nın 49. maddesi (haksız fiil) ile 50. maddesi", ["6098:49", "6098:50"]],
      ["TBK'nın 49. maddesi (TTK m. 18) ve 50. maddesi", ["6098:49", "6102:18", "6098:50"]],
      // ayraçtaki kanun maddenin hemen önündeyse madde onundur
      ["TTK'nın (6762 sayılı Kanun) 20. maddesi", ["6762:20"]],
      ["TBK'nın 49. maddesi (Sözleşme) 5. maddesi", ["6098:49"]],
    ]);
    expect(zincirden("2577 sayılı Kanun'un (Geçici 8. maddesi uyarınca uygulanmasına devam edilen) 54. maddesi")).toEqual([]); // kanunun yanında yazılı
    expect(zincirden("KVKK m. 5 (işleme şartları), m. 6 (özel nitelikli veriler)")).toEqual(["6698:6"]);
    expect(ayikla("KVKK m. 5 fıkra 2 bent f ve m. 6")).toEqual(["6698:5/2", "6698:6"]);
    expect(ayikla("KVKK m. 5/2 bent (f), m. 6")).toEqual(["6698:5/2", "6698:6"]);
  });

  test("«m. 49 TBK»: kısaltılmış madde işaretinin hemen ardındaki kanun, kendi maddesi yoksa sahibidir (M-8)", () => {
    tablo([
      ["m. 49 TBK", ["6098:49"]],
      ["(md. 231 CMK ve m. 53/1 TCK)", ["5271:231", "5237:53/1"]],
      ["m. 5 KVKK'nın 6. maddesi", ["6698:6"]],
      ["MADDE 5 KVKK KAPSAMINDA AYDINLATMA", []], // sözleşme başlığı
      ["Sözleşme m. 5 TBK hükümlerine tabidir", []],
      ["m. 49, 50 TBK uyarınca", ["6098:49", "6098:50"]],
      ["m. 49 ve 50 (TBK)", ["6098:49", "6098:50"]],
      ["m. 5 fıkra 2 bent f KVKK", ["6698:5/2"]],
      ["m. 49, 765 TCK", ["765:49"]], // 765 madde değil, kanunun numarasıdır
      ["m. 49 TBK 2 yıllık süreye tabidir", ["6098:49"]],
      ["m. 5 KVKK 6698 sayılı Kanun", ["6698:5"]],
    ]);
    expect(zincirden("m. 49, 50 TBK uyarınca")).toEqual(["6098:50"]);
  });

  test("ters yazılmış listede madde, iki yanındaki kanundan ayracı zayıf olanınındır (M-8)", () => {
    tablo([
      ["m. 5 KVKK, m. 49 TBK", ["6698:5", "6098:49"]],
      ["m. 5 KVKK, m. 6 KVKK, m. 49 TBK", ["6698:5", "6698:6", "6098:49"]],
      ["m. 5 KVKK; m. 49 TBK", ["6698:5", "6098:49"]],
      ["m. 5 KVKK / m. 49 TBK", ["6698:5", "6098:49"]],
      ["(m. 49 TBK) (m. 5 KVKK)", ["6098:49", "6698:5"]],
      ["m. 5 (KVKK), m. 49 (TBK)", ["6698:5", "6098:49"]],
      ["madde 5, 6698 sayılı Kanun; madde 49, 6098 sayılı Kanun", ["6698:5", "6098:49"]],
      ["TBK m. 49, m. 5 KVKK", ["6098:49", "6698:5"]],
      ["TBK'nın 49. maddesi ve m. 5 KVKK", ["6098:49", "6698:5"]],
      ["TBK (m. 49/1-a) m. 5 KVKK", ["6098:49/1", "6698:5"]],
      ["m. 5 KVKK, m. 6 uyarınca", ["6698:5", "6698:6"]],
      ["| Madde | Kanun |\n|---|---|\n| m. 5 | KVKK |\n| Madde 49 | TBK |", ["6698:5", "6098:49"]],
      ["m. 49 TBK (m. 50 ile birlikte)", ["6098:49", "6098:50"]],
      ["Yönetmelik m. 5 KVKK, m. 49 TBK", ["6098:49"]],
      // Düz yazım değişmez: madde ile önündeki kanunun arasında ayraç yok
      ["TBK m. 19 ve m. 27, TTK m. 408/2-f", ["6098:19", "6098:27", "6102:408/2"]],
      ["m. 23, KVKK m. 5, TBK m. 49", ["6698:5", "6098:49"]],
      ["KVKK m. 5, m. 6 (TBK 49)", ["6698:5", "6698:6", "6098:49"]],
      ["KVKK m. 5, m. 6 (TBK. m. 49)", ["6698:5", "6698:6", "6098:49"]],
      ["Anayasa m. 36, m. 40 (AİHS m. 6, m. 13)", ["2709:36", "2709:40"]],
      ["| Kanun | Madde |\n|---|---|\n| KVKK | m. 5 |\n| TBK | m. 49 |", ["6698:5", "6098:49"]],
      ["5510 sayılı Kanun'un m. 4 (1479 sayılı Kanun) kapsamı", ["5510:4"]],
      ["TCK\n- m. 136 – KVKK'ya aykırı paylaşım", ["5237:136"]],
      ["TBK m. 49, m. 50 / TTK hükümleri", ["6098:49", "6098:50"]],
      ["TBK'nın haksız fiile ilişkin m. 49 (KVKK ihlali) hükmü", ["6098:49"]],
      ["KVKK'nın 5. maddesi, 6. maddesi GDPR ile uyumludur", ["6698:5", "6698:6"]],
      ["TBK'nın 49. maddesi, 50. maddesi (TTK ile ilişkisi)", ["6098:49", "6098:50"]],
      ["madde 5, 6698 sayılı Kanun gereği ve m. 49 TBK", ["6698:5", "6098:49"]],
      ["(m. 49 TBK), 50/1 uyarınca", ["6098:49"]],
      ["| Madde | Konu |\n|---|---|\n| m. 12 | TCK ile ilişkisi |", []],
      ["Madde 5 – KVKK Kapsamında Yükümlülükler", []],
    ]);
    expect(atiflariAyiklaDetay("Madde 5 – KVKK Kapsamında Yükümlülükler").cozulemeyenKanunMaddesi).toBe(0); // sözleşme başlığı
    expect(zincirden("m. 5 KVKK, m. 49 TBK")).toEqual([]);
    expect(zincirden("m. 5 KVKK, m. 6 uyarınca")).toEqual(["6698:6"]); // ters yazılmış maddenin devamı
    for (const m of ["TBK m. 49, m. 50 TBK", "m. 5, KVKK, m. 6", "TBK m. 49 KVKK, m. 5"]) expect(zincirden(m), m).toEqual([]); // kanununun yanında
  });

  test("ters yazımda kanunun kendi maddesi varsa, cümle bittiyse ya da iki okuma eşitse madde bağlanmaz, sayılır (M-8)", () => {
    const sayac = (m: string): number => atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi;
    const satirlar: [string, string[], number][] = [
      ["BGB m. 23, m. 24 (TBK 49)", ["6098:49"], 1],
      ["Yönetmelik m. 23, m. 24. TBK 49/1 uyarınca", ["6098:49/1"], 1],
      ["Ayrıca m. 24. TBK uyarınca", [], 1],
      ["m. 5 KVKK. m. 49 TBK", [], 2], // "TBK. m. 49" da bir yazımdır
      ["m. 5 KVKK. m. 49 (TBK)", [], 2],
      ["m. 5 6698 sayılı Kanun\nm. 49 TBK", [], 2],
      ["madde 5, 6698 sayılı Kanun, madde 49, 6098 sayılı Kanun", [], 2],
      ["madde 5, 6698 sayılı Kanun, madde 6, 6698 sayılı Kanun", ["6698:6"], 1], // iki okumada da aynı kanun
      ["m. 49, 50 TBK m. 51", ["6098:51"], 2],
      ["madde 5 KVKK, madde 49 TBK", [], 2], // "Madde 5 KVKK kapsamında …" sözleşme başlığı da olabilir
      ["md. 5 – KVKK, md. 49 – TBK", [], 2], // tire açıklama da başlatır
      ["md. 5 – KVKK; md. 49 – TBK", [], 2],
      ["m. 5/KVKK, m. 49/TBK", [], 2],
      ["5. maddesi (KVKK), 49. maddesi (TBK)", [], 2],
      ["KVKK m. 5, m. 6 TBK'nın genel hükümleri", ["6698:5"], 1],
      // Kanun tablosunda yeri olmayan metnin maddesi önündeki kanuna yazılmaz
      ["KVKK m. 5, Art. 6 GDPR", ["6698:5"], 1],
      ["m. 5 KVKK, m. 88 GDPR", ["6698:5"], 1],
      ["TBK; § 823 BGB", [], 1],
      ["TBK m. 49, m. 41 OR", ["6098:49"], 1],
    ];
    for (const [metin, beklenen, sayi] of satirlar) {
      expect(ayikla(metin), metin).toEqual(beklenen);
      expect(sayac(metin), metin).toBe(sayi);
    }
  });

  test("önündeki ve ardındaki kanuna eşit yakınlıkta yazılmış işaretli madde bağlanmaz, sayılır (M-8)", () => {
    const satirlar: [string, string[], number][] = [
      ["m. 5: KVKK, m. 49: TBK", [], 2],
      ["m. 5: KVKK, m. 49: TBK hükümleri uygulanır", [], 2],
      ["madde 5: KVKK, madde 49: TBK", [], 2],
      ["madde 5 – KVKK, madde 49 – TBK", [], 2],
      ["HMK m. 190; m. 5 KVKK\nm. 49 TBK", ["6100:190"], 2],
      ["HMK m. 190, m. 5: KVKK, m. 49: TBK", ["6100:190"], 2],
      ["HMK m. 190; m. 5 KVKK m. 49 (TBK)", ["6100:190"], 2],
      ["KVKK m. 5 ve m. 49 – TBK", ["6698:5"], 1],
      ["KVKK madde 5 ve madde 49 – TBK", ["6698:5"], 1],
      ["KVKK m. 5; m. 49 – TBK hükümleri uygulanır", ["6698:5"], 1],
      ["m. 5: KVKK\nm. 49: TBK\nm. 6: TMK", [], 3],
      ["- m. 5: KVKK\n- m. 49: TBK\n- m. 6: TMK", [], 3],
      ["TCK\n- m. 136 – KVKK", [], 1],
      ["KVKK m. 5, m. 49/TBK", ["6698:5"], 1],
      // Ardındaki kanun başka bir maddeyi açıyor, daha uzak ya da aynı kanun
      ["KVKK m. 5, TBK m. 49", ["6698:5", "6098:49"], 0],
      ["TBK m. 49, KVKK m. 5", ["6098:49", "6698:5"], 0],
      ["KVKK m. 5: TBK m. 49 ile birlikte", ["6698:5", "6098:49"], 0],
      ["HMK m. 190; m. 5 KVKK m. 49 TBK m. 6", ["6100:190", "6100:5", "6698:49", "6098:6"], 0],
      ["TBK m. 49 or TMK m. 2", ["6098:49", "4721:2"], 0], // İngilizce "or" İsviçre OR'u değildir
      ["TBK m. 49, TTK hükümleri saklıdır", ["6098:49"], 0],
      ["HMK m. 107: TBK uyarınca belirsiz alacak", ["6100:107"], 0],
      ["6698 sayılı Kanun m. 5 (KVKK)", ["6698:5"], 0],
      ["5510 sayılı Kanun m. 4 (1479 sayılı Kanun)", ["5510:4"], 0],
      ["TBK m. 49 / TTK", ["6098:49"], 0],
      // Kanunun ardından söz geliyor: ayraçtaki ve başlık altındaki açıklama
      ["KVKK m. 12 (TCK ile ilişkisi)", ["6698:12"], 0],
      ["KVKK m. 5, m. 12 (TCK ile ilişkisi)", ["6698:5", "6698:12"], 0],
      ["m. 12 (TCK ile ilişkisi)", [], 1],
      ["Dilekçenin 5. maddesi (TBK hükümleri saklıdır)", [], 0],
      ["Dilekçenin 5. maddesi, TBK hükümleri", [], 0],
      ["HMK\n- m. 107: TBK uyarınca belirsiz alacak\n- m. 109 kısmi dava", ["6100:107"], 1],
    ];
    for (const [metin, beklenen, sayi] of satirlar) {
      expect.soft(ayikla(metin), metin).toEqual(beklenen);
      expect.soft(atiflariAyiklaDetay(metin).cozulemeyenKanunMaddesi, metin).toBe(sayi);
    }
  });

  test("çoğul maddelerin ardındaki fıkra hiçbir maddeye yazılmaz, işaretlenir", () => {
    const m = "6698 sayılı Kanun'un 5 ve 6. maddelerinin 2. fıkraları";
    expect(ayikla(m)).toEqual(["6698:5", "6698:6"]);
    expect(isaretli(m)).toEqual(["6698:5", "6698:6"]);
  });

  test("değiştiren kanun araya girer ama madde asıl kanunundur", () => {
    tablo([
      ["5271 sayılı CMK'nın 5560 sayılı Kanunla değişik 231. maddesi", ["5271:231"]],
      ["5271 sayılı CMK'nın 5560 sayılı Kanun'un 23. maddesi ile değişik 231. maddesi", ["5560:23", "5271:231"]],
      ["4949 sayılı Kanunla değişik 2004 sayılı İİK'nın 363. maddesi", ["2004:363"]],
      // Değiştiren kanunun önüne tarih ve yürürlük sözü girebilir (M-1)
      ["KVKK'nın 01.06.2024 tarihinde yürürlüğe giren 7499 sayılı Kanun ile değişik 6. maddesi", ["6698:6"]],
      ["1086 sayılı HUMK'nun, 5236 sayılı Kanunla yapılan değişiklikten önceki 427. maddesi", ["1086:427"]],
      ["2797 sayılı Yargıtay Kanunu'nun 02.12.2016 tarihinde Resmî Gazete'de yayımlanarak yürürlüğe giren 6763 sayılı Kanun'la değişik 60/3. maddesi", ["2797:60/3"]],
      ["5237 sayılı Türk Ceza Kanunu'nun (5237 sayılı Kanun) 5560 sayılı Kanun'la değişik 191. maddesi", ["5237:191"]],
      ["5237 sayılı Kanun'un 6545 sayılı Kanun ile değişiklik öncesi 103. maddesinin 2. fıkrası, 43. maddesi", ["5237:103/2", "5237:43"]],
      // "Kanun'a eklenen" madde o kanunundur, ekleyenin değil
      ["6325 sayılı Kanun'a eklenen 18/A maddesi", ["6325:18/A"]],
      ["7155 sayılı Kanun ile 6325 sayılı Kanun'a eklenen 18/A maddesi", ["6325:18/A"]],
      ["6099 sayılı Kanun'un 16. maddesi ile 3402 sayılı Kadastro Kanunu'na eklenen 36/A maddesi", ["6099:16", "3402:36/A"]],
      ["7101 sayılı Kanunla TTK'ya eklenen 1530/A maddesi", ["6102:1530/A"]],
      // Önceki kanunun kendi maddesi varsa, araya başka bir metin ya da cümle girdiyse bağlanmaz
      ["KVKK'nın 5. maddesi ve 7499 sayılı Kanun ile değişik 6. maddesi", ["6698:5"]],
      ["KVKK uyarınca çıkarılan Yönetmelik'in 7499 sayılı Kanun ile değişik 6. maddesi", []],
      ["KVKK'nın amacı budur. 7499 sayılı Kanun ile değişik 6. maddesi", []],
      ["Karar Anayasa'ya aykırıdır; 696 sayılı KHK'nın 127. maddesi ile 375 sayılı KHK'ye eklenen 24. maddesi", []],
      ["6102 sayılı TTK'da, 6762 sayılı TTK'da değinilen hükmün yerine getirilen 55. maddenin", []],
      ["7499 sayılı Kanun ile KVKK'da yapılan değişiklikten sonraki 6. maddesi", ["6698:6"]],
      ["5236 sayılı Kanunla HUMK'da yapılan değişiklikten önceki 427. maddesi", ["1086:427"]],
      ["5560 sayılı Kanunla değişik 231. maddesi", []], // hangi kanunun maddesi olduğu yazmıyor
      ["TMK'nın “Dürüst davranma” başlıklı 2. maddesi", ["4721:2"]],
      [`KVKK'nın “${"kişisel verilerin aktarılması ".repeat(6)}” başlıklı 8. maddesi`, ["6698:8"]],
      [`KVKK'nın “${"kişisel verilerin aktarılması ".repeat(7)}” başlıklı 8. maddesi`, []], // 220 karakterden uzağa bakılmaz
      ["TBK'nın haksız fiile ilişkin 49. maddesi", ["6098:49"]],
      ["6217 sayılı Kanunla değişik “İtiraz” başlıklı 353. maddesi", []],
      ["CMK Gereğince Müdafi Görevlendirilmesine İlişkin Yönetmelik'in “Tarife” başlıklı 9. maddesi", []],
      ["6749 sayılı Kanun ve 667 sayılı KHK'nın “Tedbirler” başlıklı 3. maddesi", []],
      ["HMK Gider Avansı Tarifesinin 5. maddesi", []],
    ]);
  });
});

describe("kanun atfı: ayıklanmaması gerekenler (E6)", () => {
  test("çıplak sayı yalnız tablodaki kısaltmadan sonra ve yıl/tarih/sayılı/YYYY değilse maddedir", () => {
    tablo([
      ["CMK 231/5 uyarınca", ["5271:231/5"]],
      ["TCK 125 hakaret suçunu düzenler", ["5237:125"]],
      ["TCK 142/1-b, 143 ve 62 uyarınca", ["5237:142/1", "5237:143", "5237:62"]],
    ]);
    for (const m of [
      "CMK 2005 yılında yürürlüğe girdi", "TBK 2012", "TCK 5237 sayılı kanundur", "KVKK 2023/1234 sayılı kararı", "CMK 12.03.2024 tarihinde", "CMK 12/03/2024 tarihinde", "CMK 12-03-2024 tarihinde",
      "CMK 231/2010", "TCK 6352 sayılı Kanun", "Türk Borçlar Kanunu 2012 baskısı", "Türk Borçlar Kanunu 347", "Kanun 5",
    ]) expect(ayikla(m), m).toEqual([]);
  });

  test("kısaltmadan sonraki sıra, miktar, tutar ve telefon madde değildir (I-6)", () => {
    for (const m of [
      "VUK 509 Sıra No.lu Genel Tebliğ uyarınca", "VUK 509 seri no'lu tebliğ", "VUK 509 No.lu Tebliğ", "VUK 509 Genel Tebliği", "VUK 509 Tebliği", "KVKK 500 bin TL idari para cezası verdi", "KVKK 2 milyon TL ceza verdi", "KVKK 2,5 milyon TL ceza verdi", "KVKK 1 milyar",
      "KVKK 0312 216 50 00", "KVKK 312 216 50 00", "KVKK 444 0 123", "KVKK 198 hattı", "KVKK 198 hattını", "SMK 35. sınıf", "SMK 35. sınıftaki", "TCK 17. Bölge Müdürlüğü", "TBK 5. bası", "KVKK 50 çalışan", "KVKK 50'den az çalışan", "KVKK 10-15 çalışan", "KVKK 10 soruda", "KVKK 7 adımda uyum",
      "KVKK 6 temel ilke", "KVKK 6 ilke", "KVKK 100 euro", "KVKK 50 USD", "KVKK 50 ₺", "KVKK 50 $", "TMK 18 yaşındaki",
    ]) expect(ayikla(m), m).toEqual([]);
    // Aynı sözler maddenin konusu da olabilir
    tablo([
      ["CMK 250 seri muhakeme usulü", ["5271:250"]],
      ["İİK 206 sıra cetveli", ["2004:206"]],
      ["VUK 93 tebliğ esasları", ["213:93"]],
      ["TCK 30 hata", ["5237:30"]],
      ["TCK 109 kişiyi hürriyetinden yoksun kılma", ["5237:109"]],
      ["CMK 160 soruşturma", ["5271:160"]],
      ["TCK 125'ten yargılandı", ["5237:125"]],
      ["TCK 142 2. fıkra", ["5237:142/2"]],
      ["KVKK m. 4 temel ilkeler", ["6698:4"]],
      ["DMK 36 sınıflar", ["657:36"]],
      ["TCK 53, 58 ve 62 uyarınca", ["5237:53", "5237:58", "5237:62"]],
    ]);
  });

  test("daire, sayfa, cilt, Resmî Gazete, sözleşme ve yönetmelik maddesi kanun maddesi sanılmaz", () => {
    for (const m of [
      "6098 sayılı Türk Borçlar Kanunu, 9. Hukuk Dairesi", "TBK, s. 125", "TBK C. 2", "TBK Şerhi C. 2, s. 125", "6100 sayılı HMK (RG 4.2.2011)", "TBK, RG 28.2.2009",
      "TBK ve sözleşmenin 5. maddesi", "6098 sayılı TBK ile Yönetmeliğin 5. maddesi", "TCK ve Yönetmelik m. 5", "Sözleşmenin 5. maddesi", "5. madde", "madde 5",
      "delil olarak kullanılamaz (m. 38/6). CMK uyarınca", "1234 Sk. No: 5", "125 sayılı kararında Türk Parasının Kıymetini Koruma Kanunu",
    ]) expect(ayikla(m), m).toEqual([]);
  });

  test("kanunla madde arasına başka bir metin girerse madde onundur; metin yalnız konuysa kanunundur (M-10)", () => {
    for (const m of [
      "KVKK'nın karşılığı olan GDPR'ın 6. maddesi", "Anayasa'nın güvence altına aldığı AİHS'in 6. maddesi", "Anayasa'nın güvence altına aldığı AİHS 6. maddesi", "TTK'nın ilgili hükümleri ile Karayolları Trafik Sigortası Genel Şartlarının 3. maddesi",
      "TTK'nın öngördüğü kapsamdaki poliçenin 5. maddesi", "İş Kanunu'nun tanıdığı yetkiyle bağıtlanan TİS'in 12. maddesi",
    ]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi, m).toBe(0);
    }
    tablo([
      ["TBK'nın haksız fiile ilişkin 49. maddesi", ["6098:49"]],
      ["TBK'nın kira sözleşmesine ilişkin 299. maddesi", ["6098:299"]],
      ["HMK'nın yetki sözleşmesini düzenleyen 17. maddesi", ["6100:17"]],
      ["TTK'nın poliçeye ilişkin 671. maddesi", ["6102:671"]],
      ["TBK'nın rekabet yasağına ilişkin 444. maddesi", ["6098:444"]],
      ["Anayasa'nın üçüncü bölümünün 41. maddesi", ["2709:41"]], // kanunun kendi bölümü
      ["TTK'nın tacirler için 18. maddesi", ["6102:18"]],
      // başlıktan önceki tamlayan başlığındır, maddenin değil
      ["Türk Medeni Kanunu'nun mirasçılıktan çıkarmanın “Hükümleri” başlıklı 511. maddesi", ["4721:511"]],
      ["KVKK'nın karşılığı olan GDPR'ın “İşlemenin hukuka uygunluğu” başlıklı 6. maddesi", []],
    ]);
  });

  test("KHK, yönetmelik ve tüzük korumaları yeni yazımlarda ve önekli maddede de işler", () => {
    for (const m of [
      "375 sayılı KHK m. 5", "375 sayılı KHK'nın ek 5. maddesi", "375 sayılı Kanun Hükmünde Kararname ile Devlet Memurları Tüzüğü m. 5", "Yönetmeliğin geçici 1. maddesi", "Tüzük mükerrer m. 5",
    ]) expect(ayikla(m), m).toEqual([]);
  });

  test("numara uydurulmaz: 'aynı Kanun'un 350. maddesi' önceki kanuna bağlanmaz", () => {
    expect(ayikla("6098 sayılı TBK'nın 347. maddesi ve aynı Kanun'un 350. maddesi")).toEqual(["6098:347"]);
    expect(ayikla("TBK'ya göre, anılan Kanun m. 12")).toEqual([]);
    expect(ayikla("Kanun'un 5. maddesi")).toEqual([]);
  });

  test("karar numarası kanun numarası sanılmaz", () => {
    for (const m of ["2024/512 sayılı Kanun m. 5", "2024 / 512 sayılı Kanunun 5. maddesi", "1-5237 sayılı Kanun m. 5", "28.2.2009 sayılı Kanun m. 5"]) expect(ayikla(m), m).toEqual([]);
  });
});

describe("çözülemeyen kanun maddesi sayacı (E6 eki)", () => {
  const sayac = (m: string): number => atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi;

  test("kanuna bağlı ama numarası çözülemeyen madde anışları sayılır (farklı kanun adı + madde)", () => {
    expect(sayac("aynı Kanun'un 350. maddesi")).toBe(1);
    expect(sayac("anılan Kanun m. 12")).toBe(1);
    expect(sayac("Kanun'un 5. maddesi")).toBe(1);
    expect(sayac("BK m. 41")).toBe(1);
    expect(sayac("Tapu Kanunu'nun 26. maddesi")).toBe(1);
    expect(sayac("Bazı Alacakların Yapılandırılması Hakkında Kanun'un 7. maddesi")).toBe(1);
    expect(sayac("aynı Kanun'un 5, 6 ve 7. maddeleri")).toBe(3);
    expect(sayac("Kanun'un 5. maddesi … Kanun'un 5. maddesi")).toBe(1); // aynı anış bir kez
    expect(sayac("6098 sayılı TBK'nın 347. maddesi ve aynı Kanun'un 350. maddesi")).toBe(1);
  });

  test("kanunu belli ama ayıklanmayan yazımlar (madde harfi olmayan harf, bilinmeyen önek ikilisi) da sayılır", () => {
    expect(sayac("6098 sayılı TBK'nın mükerrer ek 1. maddesi")).toBe(1);
    expect(sayac("5651 sayılı Kanun m. 8/Â")).toBe(1);
    expect(sayac("5651 sayılı Kanun m. 8/Ç")).toBe(0);
  });

  test("sözleşme/yönetmelik/şartname maddesi, çıplak madde ve çözülen atıflar sayılmaz", () => {
    for (const m of [
      "sözleşmenin 5. maddesi", "Yönetmelik m. 5", "Teknik Şartname'nin 5. maddesi", "5. madde", "madde 5", "TBK m. 347", "6698 sayılı Kanun'un 5. ve 99. maddeleri", "375 sayılı KHK'nın 5. maddesi",
      "kanun koyucu 5. maddede", "AİHS m. 6", "", "Yargıtay 9. HD 2024/1 E., 2025/2 K.",
    ]) expect(sayac(m), m).toBe(0);
  });

  test("kanunu tanındığı hâlde bağlanamayan madde de sayılır: aynı cümlede ondan önce bir kanun anılıyor", () => {
    for (const m of [
      "KVKK'nın 5. maddesinde sayılan şartlar oluşmadığından 6. maddesi de uygulanmaz", // araya serbest söz girmiş
      "KVKK uyarınca açık rıza aranır ve 11. maddesi de gözetilir",
      "KVKK'nın kişisel verilerin yurt dışına aktarılmasında uygulanan ve istisnaları dar yorumlanan hükümleri arasındaki 9. maddesi", // niteleme çok uzun
      "BK'nın haksız fiile ilişkin 41. maddesi", // kanunu da tanınmıyor
      "aynı Kanun'un “Zamanaşımı” başlıklı 72. maddesi",
    ]) expect(sayac(m), m).toBe(1);
    expect(sayac("KVKK'nın 5. maddesinde sayılan şartlar yoksa 6. ve 7. maddeleri")).toBe(2);
    // Kanun maddeden hemen sonra yazılmış, ama kendi maddesi de var.
    expect(sayac("m. 5 KVKK'nın 6. maddesi")).toBe(1);
  });

  test("açık adın ardında «madde» sözü olmadan yazılan sayı: «N/M hükmü» bağlanır, öbürleri sayılır (M-9)", () => {
    const coz = (m: string): [string[], number] => [ayikla(m), sayac(m)];
    for (const [m, beklenen] of [
      ["Anayasa'nın 90/5 hükmü", ["2709:90/5"]],
      ["Türk Borçlar Kanunu'nun 49/1 hükmü uyarınca", ["6098:49/1"]],
      ["6098 sayılı Kanun'un 49/1 ve 50/2 hükümleri", ["6098:49/1", "6098:50/2"]],
    ] as const) expect(coz(m), m).toEqual([beklenen, 0]);
    for (const [m, n] of [["Anayasa 36/1", 1], ["Türk Borçlar Kanunu 49", 1], ["Türk Borçlar Kanunu'nun 49/1 ve 50/2 uyarınca", 2], ["İş Kanunu 17/2, 18/1", 2], ["Anayasa'nın 90 hükmü", 1]] as const) expect(coz(m), m).toEqual([[], n]);
    // süre, yıl, tarih, sıra ve miktar madde değildir; çıkmış madde yeniden sayılmaz
    for (const m of ["İş Kanunu 2003 yılında yürürlüğe girdi", "Türk Ceza Kanunu'nun 3 temel ilkesi", "Anayasa'nın 10/11/1982 tarihli metni", "Türk Borçlar Kanunu 2 kitaptan oluşur", "İş Kanunu'nun 5 yıllık süresi"]) expect(coz(m), m).toEqual([[], 0]);
    expect(coz("Anayasa'nın 36. maddesi. Anayasa 36/1")).toEqual([["2709:36"], 0]);
  });

  test("maddenin ardındaki kanun yalnız işaretli maddeyi sayar; yönetmeliğin maddesi sayılmaz", () => {
    expect(sayac("Yönetmelik'in 25. maddesi, 3201 sayılı Kanun'un rütbe hükümlerine dayanır")).toBe(0);
    expect(sayac("Yönetmelik m. 25, KVKK'nın 5. maddesi")).toBe(0);
    expect(sayac("Sözleşmenin 5. maddesinde, TTK hükümlerinin geçerli olduğu")).toBe(0);
  });

  test("bağlanamayan madde şu durumda sayılmaz: araya giren başka metin, zaten çıkmış aynı madde", () => {
    for (const m of [
      "KVKK uyarınca çıkarılan Yönetmelik'in 5. maddesi", "TBK uyarınca kira sözleşmesinin 4. maddesi", "TTK ve ana sözleşmenin 7. maddesi", "Anayasa ile AİHS'in 6. maddesi",
      "TTK uyarınca Genel Şartların 3. maddesi", "İş Kanunu ile TİS'in 12. maddesi", "TBK uyarınca poliçenin 5. maddesi",
      "KVKK'nın 5. maddesi uyarınca işlenen verilerde yine 5. maddesi gözetilir",
    ]) expect(sayac(m), m).toBe(0);
  });

  test("ayiklanamayanNumara'nın anlamı değişmez: kanun maddesi anışları ona eklenmez", () => {
    const r = atiflariAyiklaDetay("aynı Kanun'un 350. maddesi ve 2024/512 sayılı dosya");
    expect(r.ayiklanamayanNumara).toBe(1);
    expect(r.cozulemeyenKanunMaddesi).toBe(1);
  });
});

describe("araya giren söz maddeyi kanundan ayırır (tur 6)", () => {
  test("Anayasa'ya aykırı ya da uygun bulunan düz madde Anayasa'nın değildir", () => {
    sayacli([
      ["Anayasa'nın eşitlik ilkesine aykırı olan 4. madde", [], 1],
      ["Anayasa'nın eşitlik ilkesine aykırı olan 4. maddenin iptali", [], 1],
      ["Anayasa'nın eşitlik ilkesine aykırı olduğu ileri sürülen 4. maddenin iptali", [], 1],
      ["Anayasa'nın eşitlik ilkesine aykırılığı iddia edilen 4. maddesi", [], 1],
      ["Anayasa'nın temel ilkelerine uygun bulunan 4. maddenin iptali", [], 1],
      ["Anayasa'ya aykırı olduğuna ve İPTALİNE, b- 5020 sayılı Yasa'nın 27. maddesiyle eklenen 5. maddesinde", ["5020:27"], 1],
      // söz maddenin konusu da olabilir
      ["TBK'nın dürüstlük kuralına aykırı davranışı yasaklayan 2. maddesi", ["6098:2"], 0],
      ["HMK'nın usulüne uygun tebligatı düzenleyen 27. madde", ["6100:27"], 0],
    ]);
  });

  test("«No» sözünden önce başka bir metin ya da kayıt anılıyorsa sayı kanun değildir", () => {
    sayacli([
      ["Tebliğ No 5411 m. 3", [], 1],
      ["Tebliğ No: 5411 madde 3", [], 1],
      ["Karar No: 6098 m. 2", [], 1],
      ["Sicil No: 6098 m. 2", [], 1],
      ["Seri No: 6183 m. 5", [], 1],
      ["Genelge Sayı: 6183 m. 3", [], 1],
      ["6098 sayılı TBK uygulanır. Karar No: 6098 m. 2", [], 1], // kanun metinde anılsa da
      ["Kanun No: 6098 m. 49", ["6098:49"], 0],
      ["Kanun Numarası: 6098 Madde 49", ["6098:49"], 0],
      ["Mevzuat No: 6098 m. 49", ["6098:49"], 0],
      ["TBK No 6098 m. 49", ["6098:49"], 0],
      ["Türk Borçlar Kanunu (No. 6098) m. 49", ["6098:49"], 0],
      ["No: 6098 m. 49", ["6098:49"], 0],
      ["Sözleşme 6098 m. 27 uyarınca hükümsüzdür", ["6098:27"], 0],
    ]);
  });

  test("değiştiren kanunun araç maddesinden sonraki düz madde değiştirilenindir", () => {
    sayacli([
      ["7445 sayılı Kanun'un birinci maddesi ile değiştirilen 5. maddesi", ["7445:1"], 1],
      ["7445 sayılı Kanun'un birinci maddesiyle değişik 5. maddesi", ["7445:1"], 1],
      ["6325 sayılı Kanun'un 7445 sayılı Kanun'un birinci maddesi ile değiştirilen 5. maddesi", ["7445:1", "6325:5"], 0],
      ["TBK'nın 6763 sayılı Kanun'un 3. maddesi ile değiştirilen 49. maddesi", ["6763:3", "6098:49"], 0],
      // araç maddenin numarası yazmıyor
      ["7445 sayılı Kanun'un ilgili maddesi ile değiştirilen 5. maddesi", [], 1],
      ["6100 sayılı Kanun'un, 7445 sayılı Kanun'un ilgili maddesi ile değiştirilen 5. maddesi", ["6100:5"], 0],
      // araçta madde yoksa eskisi gibi
      ["7445 sayılı Kanun'un değişik 5. maddesi", ["7445:5"], 0],
    ]);
  });
});

describe("madde olmayan sayılar (tur 6)", () => {
  test("ölçü, oran, direktif numarası madde olmaz; ardı boş kalan sayı sessiz düşmez", () => {
    sayacli([
      ["KVKK m. 5 ve 12 m uzunluk", ["6698:5"], 1],
      ["KVKK m. 5 ve 12 m uyarınca", ["6698:5", "6698:12"], 0],
      ["TBK 49 m gereği", ["6098:49"], 0],
      ["6100 sayılı yasanın 107.m göre açılan dava", ["6100:107"], 0],
      ["6100 sayılı yasanın 107 m göre açılan dava", ["6100:107"], 0],
      ["TBK'nın 49.m açısından", ["6098:49"], 0],
      ["TBK'nın 49 ve 50 m belirtilen haller", ["6098:49", "6098:50"], 0],
      ["TBK'nın 49.m ve 50.m hükümleri", ["6098:49", "6098:50"], 0],
      ["TBK'nın 49. maddesi ile 50.m belirtilen haller", ["6098:49", "6098:50"], 0], // metrenin sıra noktası olmaz
      ["6100 sayılı Kanun'un 107 m belirtilen", ["6100:107"], 0],
      // ölçü sözü bütün sözcüktür
      ["CMK'nın 201 m çapraz sorguyu düzenler", ["5271:201"], 0],
      ["TKHK'nın 48 m mesafeli sözleşme", ["6502:48"], 0],
      ["TCK'nın 2 m geniş yorumlanamaz", ["5237:2"], 0],
      ["HMK'nın 107 m böylece uygulanır", ["6100:107"], 0],
      ["TBK'nın 12 m genişliğinde yol", [], 0],
      ["TBK'nın 12 m'lik cephe", [], 0],
      ["TBK'nın 49. maddesi ile 50.m koşulları", ["6098:49", "6098:50"], 0], // sıra noktası
      ["6100 sayılı Kanun'un 107 m koşulları", ["6100:107"], 0],
      ["İİK.nun 89 m koşulları", ["2004:89"], 0],
      ["HMK'nın yetkiye ilişkin 17 m belirtilen", ["6100:17"], 0],
      ["HMK'da düzenlenen 107 m kapsamında", ["6100:107"], 0],
      ["TBK'nın 5 ve 12 m uzunluğunda", ["6098:5"], 1],
      ["TBK'nın 5 ve 12 m duvar", ["6098:5"], 1],
      ["3194 sayılı Kanun'un 32. maddesi uyarınca 12 m duvar", ["3194:32"], 1], // ölçü sözü yok: belirsiz
      ["3194 sayılı Kanun'un 32. maddesi uyarınca 12 m yüksekliğindeki duvar", ["3194:32"], 0],
      ["3194 sayılı Kanun'un 32. maddesi; 12 m'lik çekme", ["3194:32"], 0],
      ["KVKK 95/46/EC", [], 0],
      ["KVKK m. 5, 95/46/AT Direktifi", ["6698:5"], 0],
      ["KVKK (95/46/EC) m. 5", ["6698:5"], 0],
      ["KVKK, 2016/679/AB", [], 0],
      ["KVKK 5. KVKK 6.", ["6698:5"], 1],
      ["KVKK 5. KVKK 6. TBK 49.", ["6698:5", "6098:49"], 1],
      ["KDVK 67, 68 %20", ["3065:67"], 1],
      ["KDVK m. 67 ve 50 % oranında", ["3065:67"], 0],
      ["1. KVKK 2. TBK 3. TCK", [], 0], // liste numarası
    ]);
  });
});

describe("yönü ve öneki belirsiz kalan madde (tur 6)", () => {
  test("önekli kendi maddesi olan kanun, satır sonundaki maddeyi ardındaki kanuna bırakmaz", () => {
    sayacli([
      ["m. 298 VUK muk. m. 257, m. 6\nTBK hükümleri", ["213:mükerrer 257"], 2],
      ["m. 5 KVKK (geçici m. 1), m. 6\nTBK hükümleri", ["6698:5", "6698:geçici 1"], 1],
      ["m. 298 VUK mükerrer 257, m. 6\nTBK hükümleri", ["213:mükerrer 257"], 2],
      ["m. 5 KVKK geçici 1. madde, m. 6\nTBK uyarınca", ["6698:geçici 1"], 2],
    ]);
  });

  test("eki okunamayan öğeye listenin öneki yayılmaz", () => {
    sayacli([["HMK geçici 5, 6/Â maddeleri ile HMK m. 6/Â", ["6100:geçici 5"], 1]]);
  });
});

describe("yazıyla sıra sayısı (tur 6)", () => {
  test("«beşinci maddesi» rakamla yazılmış gibi bağlanır", () => {
    sayacli([
      ["HMK'nın beşinci maddesi", ["6100:5"], 0],
      ["HMK'nın geçici birinci maddesi", ["6100:geçici 1"], 0],
      ["5521 sayılı Kanun'un Birinci maddesinde", ["5521:1"], 0],
      ["ANAYASA'NIN ONUNCU MADDESİ", ["2709:10"], 0],
      ["HMK'nın Üçüncü ve geçici 3. maddeleri", ["6100:3", "6100:geçici 3"], 0],
      ["HMK'nın birinci, ikinci ve on birinci maddeleri", ["6100:1", "6100:2", "6100:11"], 0],
      ["TBK'nın kırk dokuzuncu maddesi", ["6098:49"], 0],
      ["TBK'nın yüz kırk dördüncü maddesi", ["6098:144"], 0],
      ["7445 sayılı Kanun'un birinci maddesi ile değiştirilen 5. maddesi", ["7445:1"], 1],
    ]);
  });

  test("fıkranın sırası, kanunu yazmayan ve sözleşmenin maddesi bağlanmaz", () => {
    sayacli([
      ["Anayasa'nın 5. maddesinin ikinci ve 6. maddeleri", ["2709:5"], 1], // "ikinci" 5. maddenin fıkrasıdır
      ["HMK'nın 5. maddesinin birinci ve ikinci fıkraları", ["6100:5"], 0],
      ["HMK'nın 5. maddesinin birinci ve 6. maddesinin ikinci fıkrası", ["6100:5"], 1],
      ["Beşinci maddesi uyarınca", [], 0],
      ["Sözleşmenin beşinci maddesi, KVKK uygulanır", [], 0],
      ["aynı Kanun'un beşinci maddesi", [], 1],
      ["Uygulanacak hukuk: TBK\nONUNCU MADDE – YETKİ", [], 1],
      ["DOKUZUNCU MADDE – UYGULANACAK HUKUK: TBK\nONUNCU MADDE – YETKİ", [], 0],
      ["Dokuzuncu Madde: Uygulanacak hukuk TBK\nOnuncu Madde: Yetki", [], 0],
      ["KVKK'nın ikinci bölümü", [], 0],
    ]);
  });
});

describe("satır içi listenin numarası madde değildir: «9- 9. maddesiyle …, 10- 13. maddesiyle …» (tur 6)", () => {
  test("komşu numarası olan «N-» atlanır, ardındaki madde bağlanır", () => {
    sayacli([
      ["2911 sayılı Kanun'un 9- 9. maddesiyle, 10- 13. maddesiyle", ["2911:9", "2911:13"], 0],
      ["6698 sayılı Kanun'un; 1- 5. maddesinin, 2- 3. maddesinin, 3- 12. maddesinin iptali", ["6698:5", "6698:3", "6698:12"], 0],
      ["6698 sayılı Kanun'un; 1- 5. ve 6. maddelerinin, 2- 12. maddesinin iptali", ["6698:5", "6698:6", "6698:12"], 0],
      ["HMK'nın; 1- geçici 3. maddesinin, 2- 17. maddesinin iptali", ["6100:geçici 3", "6100:17"], 0],
      ["HMK'nın; 2- 1. maddesinin, 3- 2. maddesinin iptali", ["6100:1", "6100:2"], 0],
    ]);
  });

  test("yeni kalemin maddesi, önceki kalemde anılan kanunun değildir", () => {
    sayacli([
      ["6638 sayılı Kanun'un; 1- 1. maddesiyle değiştirilen 2559 sayılı Kanun'un 4/A maddesinin, 2- 2. maddesiyle eklenen 13. maddesinin iptali", ["6638:1", "2559:4/A"], 2],
      ["6638 sayılı Kanun'un; 1- 1. maddesinin, 2- 2559 sayılı Kanun'un 13. maddesinin, 3- 4. maddesinin iptali", ["6638:1", "2559:13"], 1],
      ["6698 sayılı Kanun'un; 1- 5. maddesinin ve 6. maddesinin, 2- 9. maddesinin iptali", ["6698:5", "6698:6", "6698:9"], 0],
    ]);
  });

  test("komşusu yoksa çoğul yazım aralıktır; tekilde ilk sayı sayılır", () => {
    sayacli([
      ["6698 sayılı Kanun'un 10- 13. maddeleri", ["6698:10", "6698:13"], 0],
      ["6100 sayılı Kanun'un 4- 5. maddeleri ve 5- 7. maddeleri", ["6100:5", "6100:7"], 1],
      ["6698 sayılı Kanun'un 10- 13. maddesi", ["6698:13"], 1],
      ["6698 sayılı Kanun'un 10-13. maddeleri", ["6698:10", "6698:13"], 0],
      ["6698 sayılı Kanun'un 10 - 13. maddeleri", ["6698:10", "6698:13"], 0],
    ]);
  });
});

describe("iki kanunun ortak madde listesi (tur 6)", () => {
  test("«GVK ve KDVK'nın 94 ve 29. maddeleri»nde hangi maddenin hangi kanunun olduğu yazmaz: bağlanmaz, sayılır", () => {
    sayacli([
      ["GVK ve KDVK'nın 94 ve 29. maddeleri", [], 2],
      ["TCK ve CMK'nın 5 ve 6. maddeleri", [], 2],
      ["6098 sayılı TBK ve 6102 sayılı TTK'nın 5, 6 ve 7. maddeleri", [], 3],
      ["TBK ile HMK'nın 5 ve 6. maddeleri", [], 2],
      ["TBK'nın ve TMK'nın 5 ve 6. maddeleri", [], 2],
      ["Türk Ceza Kanunu ve Ceza Muhakemesi Kanunu'nun 5 ve 6. maddeleri", [], 2],
      ["TCK, CMK ve HMK'nın 5, 6 ve 7. maddeleri", [], 3],
      ["TCK ve CMK'nın 5 ve 6. maddeleri ile 10. maddesi", [], 3],
      ["193 sayılı Gelir Vergisi Kanunu ile 3065 sayılı Katma Değer Vergisi Kanunu'nun 94 ve 29. maddeleri", [], 2],
      ["Türk Ceza Kanunu ile Ceza Muhakemesi Kanunu'nun 5 ve 6. maddeleri", [], 2],
      ["GVK ya da KDVK'nın 94 ve 29. maddeleri", [], 2],
      ["GVK / KDVK'nın 94 ve 29. maddeleri", [], 2],
      ["GVK/KDVK'nın 94 ve 29. maddeleri", [], 2],
      ["hem GVK hem KDVK'nın 94 ve 29. maddeleri", [], 2],
      ["hem GVK'nın hem de KDVK'nın 94 ve 29. maddeleri", [], 2],
      ["GVK ve KDVK'nın sırasıyla 94, 29 ve 30. maddeleri", [], 3],
    ]);
  });

  test("«sırasıyla» yazıyorsa ve sayılar eşitse maddeler sırayla bağlanır", () => {
    sayacli([
      ["GVK ve KDVK'nın sırasıyla 94 ve 29. maddeleri", ["193:94", "3065:29"], 0],
      ["193 sayılı Gelir Vergisi Kanunu ile 3065 sayılı Katma Değer Vergisi Kanunu'nun sırasıyla 94 ve 29. maddeleri", ["193:94", "3065:29"], 0],
      ["TCK, CMK ve HMK'nın sırasıyla 5, 6 ve 7. maddeleri", ["5237:5", "5271:6", "6100:7"], 0],
      ["KDVK'nın sırasıyla 94 ve 29. maddeleri", ["3065:94", "3065:29"], 0],
    ]);
  });

  test("liste tek kanununsa bağlanır", () => {
    sayacli([
      ["TBK ve TMK'nın 49. maddesi", ["4721:49"], 0], // tek madde: iki okumada da TMK m. 49 vardır
      ["TCK'nın 5. maddesi ve CMK'nın 6 ve 7. maddeleri", ["5237:5", "5271:6", "5271:7"], 0],
      ["Anayasa'nın 141 ve 5271 sayılı CMK'nın 34 ve 230. maddeleri", ["2709:141", "5271:34", "5271:230"], 0],
      ["1424 sayılı Kanun ile 926 sayılı Kanun'un 5 ve 6. maddeleri değiştirilmiştir", ["926:5", "926:6"], 0],
      ["KVKK m. 5 ve TBK'nın 49 ve 50. maddeleri", ["6698:5", "6098:49", "6098:50"], 0],
      ["m. 5 KVKK ve TBK'nın 49 ve 50. maddeleri", ["6698:5", "6098:49", "6098:50"], 0],
      ["KVKK ve TBK m. 49, 50", ["6098:49", "6098:50"], 0],
      ["Bu Kanun ve 3713 sayılı Kanun'un 5 ve 7. maddeleri", ["3713:5", "3713:7"], 0],
      ["TCK ve 5237 sayılı Kanun'un 5 ve 6. maddeleri", ["5237:5", "5237:6"], 0], // aynı kanun
      ["193 sayılı GVK / 3065 sayılı KDVK'nın 94 ve 29. maddeleri", [], 2],
      ["5510 sayılı Kanunda gerekse İİK'nun 82 ve 83.maddesinde", ["2004:82", "2004:83"], 0], // gerçek karar
      ["5510 sayılı Kanunda ve İİK'nun 82 ve 83. maddelerinde", ["2004:82", "2004:83"], 0], // ilk kanunun sözü bitmiş
      ["KVKK uygulanır ve TBK'nın 49 ve 50. maddeleri", ["6098:49", "6098:50"], 0],
      ["mülga 6830 sayılı Kanun ve 2942 sayılı Kanun'un mülga 16 ncı ve 17 nci maddeleri", ["2942:16", "2942:17"], 0], // gerçek karar
    ]);
  });
});

describe("önek sayıdan sonra ya da listede geldiğinde (tur 6)", () => {
  test("«Anayasa m. 10 ile geçici 5. madde»de Anayasa ölçüdür: önekli madde ancak iyelik ekiyle onundur", () => {
    sayacli([
      ["Anayasa m. 10 ile geçici 5. madde birlikte değerlendirildiğinde", ["2709:10"], 1],
      ["Anayasa geçici m. 15 ile geçici 5. madde", ["2709:geçici 15", "2709:geçici 5"], 0],
      ["Anayasa m. 10 ile geçici 5 ve geçici 6. madde", ["2709:10"], 2],
      ["Anayasa m. 10 ve geçici 5. madde", ["2709:10"], 1],
      ["Anayasa m. 10, 36 ve geçici 5. maddenin iptali", ["2709:10", "2709:36"], 1],
      ["Anayasa'nın 10. maddesi ile geçici 5. madde", ["2709:10"], 1],
      ["Anayasa m. 148 ve geçici 18. maddesi uyarınca", ["2709:148", "2709:geçici 18"], 0],
      ["Anayasa m. 148 ve geçici m. 18", ["2709:148", "2709:geçici 18"], 0],
      ["HMK m. 10 ile geçici 3. madde birlikte", ["6100:10", "6100:geçici 3"], 0], // öbür kanunlarda liste sürer
    ]);
  });

  test("ayraçtaki «geçici» ardındaki adınsa madde düz kalır", () => {
    sayacli([
      ["HMK m. 389 (geçici) hukuki koruma", ["6100:389"], 0],
      ["İİK m. 257 (geçici) ihtiyati haciz", ["2004:257"], 0],
      ["HMK m. 389 (geçici)", ["6100:389"], 0], // hiçbir kanunda bu kadar geçici madde yok
      ["HMK m. 3 (geçici) uyarınca", ["6100:geçici 3"], 0],
      ["VUK m. 398 (mük.)", ["213:mükerrer 398"], 0],
      ["4857 sayılı Kanun m. 7 (geçici) iş ilişkisi", ["4857:7"], 0],
      ["İİK m. 288 (geçici) mühlet", ["2004:288"], 0],
      ["TTK m. 1467 (mükerrer) sigorta", ["6102:1467"], 0],
      ["TCK m. 53 (ek) fıkra", ["5237:53"], 0],
      ["HMK m. 3 (geçici) nedeniyle", ["6100:geçici 3"], 0],
      ["HMK m. 3 (geçici) uygulanır", ["6100:geçici 3"], 0],
      // önek maddenin mi, ardındaki sözün mü, belli değil
      ["VUK m. 298 (mükerrer) enflasyon düzeltmesi", [], 1],
      ["HMK m. 3 (geçici) bölge adliye mahkemeleri", [], 1],
    ]);
  });

  test("önek sayıdan sonra yazılmışsa madde düz maddeye dönüşmez", () => {
    sayacli([
      ["HMK m. 3 (geçici)", ["6100:geçici 3"], 0],
      ["HMK madde 3 (geçici madde)", ["6100:geçici 3"], 0],
      ["HMK 3 (geçici)", [], 1], // «m.» yok: sayı madde olmayabilir
      ["HMK m. 3 (geçici) uyarınca HUMK m. 427 uygulanır", ["6100:geçici 3", "1086:427"], 0],
      ["HMK'nın 3. (geçici) maddesi", ["6100:geçici 3"], 0],
      ["HMK'nın 3. maddesi (geçici)", ["6100:geçici 3"], 0],
      ["HMK'nın 3. geçici maddesi", ["6100:geçici 3"], 0],
      ["HMK'nın 7 nci geçici maddesi", ["6100:geçici 7"], 0],
      ["5651 sayılı Kanun'un 4. ek maddesi", ["5651:ek 4"], 0],
      ["VUK m. 298 (mükerrer)", ["213:mükerrer 298"], 0],
      ["VUK m. 298 (mük.)", ["213:mükerrer 298"], 0],
      // önek hangi sayıların, belli değil
      ["HMK m. 3, 5 (geçici)", [], 2],
      ["HMK'nın 3 ve 4. geçici maddeleri", [], 2],
      // "ek" eklenmiş madde demek de olabilir
      ["KVKK m. 5 (ek)", [], 1],
      ["KVKK m. 5 (mülga)", ["6698:5"], 0],
      // sayı maddelerin adedi
      ["HMK'ya 2 geçici madde eklendi", [], 0],
      ["HMK'nın 3 geçici maddesi vardır", [], 0],
    ]);
  });
});

describe("sözleşmenin kendi maddesi kanuna bağlanmaz (tur 6)", () => {
  test("başlık gibi duran «Madde N» satırı, üstündeki satırda anılan kanunun değildir", () => {
    sayacli([
      ["Madde 9. Uygulanacak hukuk: TBK\nMadde 10. Yetki", [], 0],
      ["Madde 9. Uygulanacak hukuk: TBK\nMadde 10. Yetki: İstanbul mahkemeleri yetkilidir.", [], 0],
      ["**Madde 9. Uygulanacak hukuk:** TBK\n**Madde 10. Yetki**", [], 0],
      ["- Madde 9. Uygulanacak hukuk: TBK\n- Madde 10. Yetki", [], 0],
      ["### Madde 9. Uygulanacak hukuk: TBK\n### Madde 10. Yetki", [], 0],
      ["MADDE 9 - UYGULANACAK HUKUK\nUygulanacak hüküm 6098 sayılı Türk Borçlar Kanunu\nMADDE 10 - YETKİ", [], 0],
      ["MADDE 9- UYGULANACAK HUKUK: TBK\nMADDE 10- YETKİ", [], 0],
      ["Madde 9: Uygulanacak hukuk TBK\nMadde 10: Yetki", [], 0],
      ["Madde 9) Uygulanacak hukuk TBK\nMadde 10) Yetki", [], 0],
      ["Madde 9 Uygulanacak hukuk TBK\nMadde 10 Yetki", [], 0],
      ["Madde 9\nUygulanacak hukuk: TBK\nMadde 10\nYetki", [], 0],
      ["m. 9 Uygulanacak hukuk: TBK\nm. 10 Yetki", [], 0],
      ["Madde 9 – (1) Uygulanacak hukuk TBK\nMadde 10 – (1) Yetkili mahkeme İstanbul'dur.", [], 0],
      ["Madde 9. Uyuşmazlıkta TTK,\nMadde 10. Yetki", [], 0],
      ["MADDE 1 – (1) Bu Yönetmeliğin amacı, 6698 sayılı Kanun uyarınca usul ve esasları belirlemektir.\nMADDE 2 – (1) Bu Yönetmelik, 6698 sayılı Kanun\nMADDE 3 – (1) Tanımlar", [], 0],
      // numaralar art arda değil: madde sözleşmenin de kanunun da olabilir
      ["Uygulanacak hukuk: TBK\nMadde 10. Yetki", [], 1],
    ]);
  });

  test("kanunun adı tek başına bir satırda ya da başlık aynı satırda sürüyor: sıradaki madde yine sözleşmenindir, belirsiz olduğu için sayılır", () => {
    sayacli([
      ["Madde 2. Taraflar\nTBK\nMadde 3. Konu", [], 1],
      ["Madde 2. Taraflar\n\nTürk Borçlar Kanunu\n\nMadde 3. Konu", [], 1],
      ["Madde 9. Uygulanacak hukuk: TBK Madde 10. Yetki", [], 1],
      ["MADDE 23 - GARANTİ\nTBK\nMADDE 24 - GİZLİLİK", [], 1], // büyük harfli başlık kanun kısaltması sanılmaz
      ["MADDE 7 - ORTAKLIK: TBK MADDE 8 - GİZLİLİK MADDE 9 - SÜRE", [], 1],
      ["Madde 9 – Uygulanacak hukuk: TBK Madde 10 – Yetki Madde 11 – Yürürlük", [], 1],
    ]);
  });

  test("başlığın öbür yazımları: «10. Madde Yetki», «Geçici Madde 2.», «Madde 10 (Yetki)», küçük harfli başlık", () => {
    sayacli([
      ["9. Madde Uygulanacak hukuk: TBK\n10. Madde Yetki", [], 0],
      ["9. MADDE – UYGULANACAK HUKUK: TBK\n10. MADDE – YETKİ", [], 0],
      ["9.Madde: Uygulanacak hukuk: TBK\n10.Madde: Yetki", [], 0],
      ["Geçici Madde 1. Uygulanacak hukuk: TBK\nGeçici Madde 2. Yetki", [], 0],
      ["EK MADDE 1 – UYGULANACAK HUKUK: TBK\nEK MADDE 2 – YETKİ", [], 0],
      ["Madde 9 (Uygulanacak hukuk): TBK\nMadde 10 (Yetki)", [], 0],
      ["Madde 9. uygulanacak hukuk: TBK\nMadde 10. yetki", [], 0],
      ["Madde 9 - uygulanacak hukuk: TBK\nMadde 10 - yetki", [], 0],
      ["Uygulanacak hukuk: TBK\n10. Madde – Yetki", [], 1],
      ["9. Madde Uygulanacak hukuk: TBK 10. Madde Yetki", [], 1],
      ["9.Madde: Uygulanacak hukuk: TBK 10.Madde: Yetki", [], 1],
      // başlık değil, sürer
      ["Madde 48. Cezai şart: TBK\nMadde 49. uyarınca istenir.", ["6098:49"], 0],
      ["Madde 48. Cezai şart: TBK\n49. maddesi uyarınca istenir.", ["6098:49"], 0],
      ["TBK\n49. madde – Haksız fiil", ["6098:49"], 0],
      ["HMK\nGeçici Madde 3 – (1) Bölge adliye mahkemeleri", ["6100:geçici 3"], 0],
      ["Madde 2. Taraflar\nHMK\nGeçici Madde 3 – (1) Bölge adliye mahkemeleri", ["6100:geçici 3"], 0], // önekli madde ayrı sıradadır
    ]);
  });

  test("sözleşmenin içindeki gerçek atıf bağlanır", () => {
    sayacli([
      ["Madde 9. Genel işlem koşulları: TBK m. 27 saklıdır.\nMadde 10. HMK m. 17 uyarınca yetki", ["6098:27", "6100:17"], 0],
      ["Madde 9. Cezai şart: TBK\nMadde 182 uyarınca istenir.\nMadde 10. Yetki", ["6098:182"], 0], // bölünmüş satır
      ["KVKK m. 18,\nm. 19. Davanın reddine", ["6698:18", "6698:19"], 0], // virgülle ya da bağlaçla biten satır sürüyor
      ["KVKK madde 18,\nmadde 19. Davanın reddine", ["6698:18", "6698:19"], 0],
      ["KVKK (madde 18 ve\nmadde 19). Davanın reddine", ["6698:18", "6698:19"], 0],
      ["Madde 9. Ceza koşulu TBK'nın 182. maddesine tabidir.\nMadde 10. Yetki", ["6098:182"], 0],
      ["Madde 26. Hükümsüzlük: TBK madde 27 uygulanır.\nMadde 27. Yetki", ["6098:27"], 0],
      ["Madde 1 – Amaç\n5521 sayılı Kanun'un Geçici Madde 2 – Süre hükmü saklıdır.", ["5521:geçici 2"], 0], // önekli maddeler ayrı sıradadır
    ]);
  });

  test("kanun maddesinin numarası sözleşmenin sıradaki maddesine denk gelse de madde kanuna bağlanır", () => {
    sayacli([
      ["Madde 4 – Kişisel Veriler\nDayanak: KVKK m. 5\nMadde 5 – Gizlilik", ["6698:5"], 0],
      ["MADDE 16 – YETKİ\nİstanbul mahkemeleri yetkilidir (HMK m. 17)\nMADDE 17 – TEBLİGAT", ["6100:17"], 0],
      ["Madde 26. Hükümsüzlük\nTBK m. 27. Kanuna aykırı sözleşmeler hükümsüzdür.", ["6098:27"], 0],
      ["Madde 26. Hükümsüzlük\nTBK Madde 27. Kanuna aykırı sözleşmeler hükümsüzdür.\nMadde 27. Yetki", ["6098:27"], 0],
      ["Madde 26. Hükümsüzlük\nTaraflar anlaşmıştır.\n6098 sayılı Kanun Madde 27. Kanuna aykırı sözleşmeler hükümsüzdür.", ["6098:27"], 0],
      ["Madde 4 – Kişisel Veriler: KVKK m. 5\nMadde 5 – Gizlilik", ["6698:5"], 0],
      // satır sonu kalmamış metinde işaret sözü ("m."/"Madde") ayırt eder; ardından yeni madde gelen söz de başlık değildir
      ["Madde 4 – Kişisel Veriler. Dayanak: KVKK m. 5. Madde 5 – Gizlilik", ["6698:5"], 0],
      ["Madde 4 – Kişisel Veriler (KVKK Madde 5) Madde 5 – Gizlilik", ["6698:5"], 0],
      ["KVKK m. 5, TBK\nm. 49. Davanın reddine", ["6698:5", "6098:49"], 0],
      // aynı numaralı gerçek başlık sonradan geliyor; kanun, başlığın değil önündeki maddenin; "Geçici" yeni maddenin öneki
      ["Madde 15. Bildirimler: TBK Madde 16. Kanuna aykırı sözleşmeler hükümsüzdür.\nMadde 16. Uygulanacak Hukuk", ["6098:16"], 0],
      ["Madde 5. Ödeme. Dayanak: m. 6 TBK. Madde 6. Teslim", ["6098:6"], 0],
      ["Geçici Madde 5. Ödeme. Dayanak: KVKK m. 5. Geçici Madde 6. Teslim", ["6698:5"], 0],
      // belgenin maddesi, üstündeki satır virgülle bitse de belgenindir
      ["Madde 2. Taraflar\nUyuşmazlıkta TTK,\nMadde 3. Konu", [], 0],
      ["Taraflar 6098 sayılı Türk Borçlar Kanunu,\nMadde 10 – Yetki", [], 1],
      ["Uygulanacak hukuk: TBK –\nMadde 10 – Yetki", [], 1],
      ["Madde 48. Cezai şart: TBK\nMadde 49. gereği istenir.", ["6098:49"], 0],
      ["Bu Yönetmelik Madde 4. İlkeler; KVKK Madde 5. Şartlar", ["6698:5"], 0],
      // işaret sözü başlığınkinden farklı
      ["Madde 4 – Kişisel veriler\nKVKK\nm. 5 – İşlenme şartları saklıdır.", ["6698:5"], 0],
      ["Madde 4 – Kişisel veriler: KVKK m. 5 – İşlenme şartları saklıdır.", ["6698:5"], 0],
      // satır sonları yarım kalmış; önceki cümlede başka kanun
      ["Madde 9\nUygulanacak hukuk: TBK Madde 10 Yetki", [], 1],
      ["Olayda TBK uygulanır.\nMadde 9. Konu: KVKK Madde 10. Süre", [], 2],
    ]);
  });

  test("kısa işaretli başlık listesinde madde üst satırdaki kanuna bağlanmaz", () => {
    sayacli([
      ["m. 5. Veri işleme (KVKK)\nm. 49. Tazminat (TBK)", [], 2],
      ["m. 49 Haksız fiil (TBK)\nm. 107 Belirsiz alacak (HMK)", [], 2],
      ["m.5 Veri işleme (KVKK)\nm.49 Haksız fiil (TBK)", [], 2],
      ["md. 5 Veri işleme (KVKK)\nmd. 49 Haksız fiil (TBK)", [], 2],
      ["m. 5 Veri işleme, KVKK\nm. 49 Haksız fiil, TBK", [], 2],
      ["m. 5 Veri işleme – KVKK\nm. 49 Haksız fiil – TBK", [], 2],
      ["m. 5 Veri işleme KVKK\nm. 49 Haksız fiil TBK", [], 2],
      ["m. 5. Veri işleme\nşartları (KVKK)\nm. 49. Tazminat (TBK)", [], 2], // başlık iki satır
      // satır bölünmüş
      ["KVKK m. 5, TBK\nm. 49. Davanın reddine", ["6698:5", "6098:49"], 0],
      ["m. 5 KVKK, TBK\nm. 49. Davanın reddine", ["6698:5", "6098:49"], 0],
      ["6098 sayılı Türk Borçlar Kanunu\nm. 49. Haksız fiil (TBK)", ["6098:49"], 0],
    ]);
  });

  test("kanunun altında art arda yazılan yalın maddelerin hepsi onundur", () => {
    sayacli([
      ["TBK\nMadde 49\nMadde 50", ["6098:49", "6098:50"], 0],
      ["KVKK\nMadde 5\nMadde 6", ["6698:5", "6698:6"], 0],
      ["KVKK\nMadde 5\nMadde 6\nMadde 7", ["6698:5", "6698:6", "6698:7"], 0],
      ["6698 sayılı Kanun\nMadde 5\nMadde 12", ["6698:5", "6698:12"], 0],
      ["TBK\nMadde 49\nMadde 50\n\nDavanın reddine", ["6098:49", "6098:50"], 0],
      ["HMK\nGeçici Madde 3\nGeçici Madde 4", ["6100:geçici 3", "6100:geçici 4"], 0],
      // sözleşmenin olabilir
      ["Uygulanacak hukuk: TBK\nMadde 10\nMadde 11", [], 2],
      ["Madde 1. Amaç\nTBK\nMadde 2\nMadde 3", [], 2],
      ["Madde 9\nUygulanacak hukuk: TBK\nMadde 10\nYetki", [], 0],
      // aynı numaralı başlık sonradan geliyor: yalın satır atıftır
      ["Madde 4 – Kişisel Veriler\nDayanak: KVKK,\nMadde 5\nMadde 5 – Gizlilik", [], 1],
      ["Madde 4 – Kişisel Veriler\nKVKK\nMadde 5\nMadde 5 – Gizlilik", ["6698:5"], 0],
      // satır bölünmüş
      ["Davacı, TBK\nMadde 49\nuyarınca tazminat istedi", ["6098:49"], 0],
      ["TBK m. 48 ve\nMadde 49\nuyarınca", ["6098:48", "6098:49"], 0],
    ]);
  });

  test("kanuna bağlanan madde satırı belgenin sırasını kesmez", () => {
    sayacli([
      ["Madde 3 – Süre\nMadde 4 – Dayanak\nTBK\nMadde 49\nMadde 5 – Gizlilik\nMadde 6 – Fesih", ["6098:49"], 1],
      ["Madde 4 – Dayanak\nTBK\nMadde 49\nMadde 50\nMadde 5 – Gizlilik\nMadde 6 – Fesih", ["6098:49", "6098:50"], 1],
      ["Madde 4 – Dayanak\nTBK\nMadde 49\nTMK\nMadde 2\nMadde 5 – Gizlilik", ["6098:49", "4721:2"], 1],
      ["Madde 4 – Dayanak\nKVKK\nMadde 12\nMadde 5\nMadde 5 – Gizlilik", ["6698:12", "6698:5"], 0],
      // hiçbir kanuna bağlanmayan yalın satır da sıraya girer ve sayılır
      ["TBK hükümleri\nMadde 49\nMadde 52. Zarar", [], 2],
      // satır yalın değil: madde belgenin de olabilir
      ["Madde 4 – Kişisel veriler\nKVKK\nMadde 5 – Gizlilik\nEK-1\nMadde 5 – Bedel", [], 1],
      ["Madde 4. Kişisel veriler\nKVKK\nMadde 5 – Madde 12", ["6698:5", "6698:12"], 0],
      // sıra ikinci belgede baştan başlar
      ["Madde 9 – Uygulanacak hukuk: TBK\nMadde 10 – Yetki\n\nEK PROTOKOL\n\nMadde 9 – Süre\nMadde 10 – Bedel", [], 0],
    ]);
    // kanunun maddesinin başlığı da var
    for (const im of [" –", ".", "", ":"]) {
      sayacli([
        [`Madde 3 – Süre\nMadde 4 – Dayanak\nTBK\nMadde 49${im} Haksız fiil\nMadde 5 – Gizlilik\nMadde 6 – Fesih`, ["6098:49"], 1],
        [`Madde 4${im} Dayanak\nTBK\nMadde 49${im} Haksız fiil\nMadde 5${im} Gizlilik\nMadde 6${im} Fesih`, ["6098:49"], 1],
      ]);
    }
  });

  test("yalın maddelerin ardından 1'den başlayan belge kanunun listesini sürdürmez", () => {
    for (const im of [" –", ".", "", ":"]) {
      sayacli([
        [`Dayanak\nTBK\nMadde 49\nMadde 1${im} Taraflar\nMadde 2${im} Konu`, ["6098:49"], 2],
        [`TBK\nMadde 49\nMadde 50\nMadde 1${im} Taraflar\nMadde 2${im} Konu`, ["6098:49", "6098:50"], 2],
      ]);
    }
    sayacli([
      // başlıksız 1 listenin maddesidir; aynı satırdaki de
      ["TMK\nMadde 2\nMadde 1", ["4721:2", "4721:1"], 0],
      ["TMK\nMadde 2\nMadde 1\nMadde 3", ["4721:2", "4721:1", "4721:3"], 0],
      ["TMK m. 2, m. 1. Hukukun uygulanması", ["4721:2", "4721:1"], 0],
      // kanunun hemen altındaki 1 onundur
      ["TMK\nMadde 1 – Hukukun uygulanması\nMadde 2 – Dürüst davranma", ["4721:1", "4721:2"], 0],
      ["HMK\nGeçici Madde 3\nGeçici Madde 1 – Uygulama", ["6100:geçici 3", "6100:geçici 1"], 0],
    ]);
  });

  test("aynı satırda yan yana yazılan ikinci madde birincinin başlığı değildir", () => {
    sayacli([
      ["KVKK\nMadde 5 Madde 6", ["6698:5"], 0],
      ["KVKK\nMADDE 5 MADDE 6", ["6698:5"], 0],
      ["KVKK\nMadde 5 Madde 6 Madde 7", ["6698:5"], 1],
      ["KVKK\nMadde 5 Madde 6\nMadde 7", ["6698:5"], 1],
      // ikinci söz numarasızsa ya da alt satırdaysa kural değişmez
      ["KVKK\nMadde 5 Madde Metni", [], 1],
      // imden sonra başlık başlar: cümle başka bir maddeyi anıyor
      ["Uygulanacak hukuk: TBK\nMadde 10 – Madde 9'daki bedel ödenir.", [], 2],
      ["Uygulanacak hukuk: TBK\nMadde 10. Madde 9'daki bedel ödenir.", [], 1],
      ["Uygulanacak hukuk: TBK\nMadde 10: Madde 9'daki bedel ödenir.", [], 2],
      ["KVKK\nMadde 5\nMadde 6", ["6698:5", "6698:6"], 0],
    ]);
  });

  test("başlığında kanun adı geçen belgenin kendi maddeleri sayılmaz", () => {
    const maddeler = (n: number): string => Array.from({ length: n }, (_, i) => `Madde ${i + 1} – ${["Taraflar", "Konu", "Süre", "Bedel"][i % 4]!}`).join("\n");
    sayacli([
      [`KVKK Kapsamında Veri İşleme Sözleşmesi\n${maddeler(2)}`, [], 0],
      [`KVKK Kapsamında Veri İşleme Sözleşmesi\n${maddeler(12)}`, [], 0],
      [`6502 sayılı Kanun kapsamında Mesafeli Satış Sözleşmesi\n${maddeler(2)}`, [], 0],
      [`TBK Kapsamında Kira Sözleşmesi\n${maddeler(2)}`, [], 0],
      [`İş Kanunu Kapsamında Belirsiz Süreli İş Sözleşmesi\n${maddeler(2)}`, [], 0],
      ["4857 sayılı İş Kanunu'na tabi İş Sözleşmesi\nMADDE 1- TARAFLAR\nMADDE 2- İŞİN KONUSU", [], 0],
      [`KVKK AYDINLATMA METNİ\n${maddeler(12)}`, [], 0],
      ["KVKK AYDINLATMA METNİ\n\nMadde 1. Amaç\n\nMadde 2. Kapsam", [], 0],
      [`KVKK POLİTİKASI\n${maddeler(2)}`, [], 0],
      [`KVKK Taahhütnamesi\n${maddeler(2)}`, [], 0],
      [`6698 sayılı Kişisel Verilerin Korunması Kanunu Uyarınca Gizlilik Esasları\n${maddeler(2)}`, [], 0],
      [`KVKK Veri İşleme Sözleşmesi Genel Hükümleri\n${maddeler(2)}`, [], 0],
      [`KİRA SÖZLEŞMESİ\nDayanak: TBK\n${maddeler(12)}`, [], 1],
      // alıntıyı tanıtan satır
      ["TBK hükümleri\nMadde 49 – Haksız fiil\nMadde 50 – Zarar", [], 2],
      ["TBK'nın ilgili hükümleri:\nMadde 49 – Haksız fiil\nMadde 50 – Zarar", [], 2],
      ["TBK uyarınca:\nMadde 49. Haksız fiil\nMadde 50. Zarar", [], 2],
      ["Taraflar arasında sözleşme ilişkisi bulunmaktadır\nTBK hükümleri\nMadde 49 – Haksız fiil\nMadde 50 – Zarar", [], 2],
      ["Taraflar arasındaki sözleşme feshedildi. TBK hükümleri\nMadde 125 – Seçimlik haklar\nMadde 126 – Fesih", [], 2],
      ["TBK uyarınca\nMadde 49 – Haksız fiil\nMadde 50 – Zarar", [], 2],
      ["KVKK kapsamında\nMadde 5 – İşleme\nMadde 6 – Özel", [], 2],
      ["TBK'nın kira sözleşmesine ilişkin hükümleri:\nMadde 299. Tanımı\nMadde 300. Süresi", [], 2],
      ["TBK ilgili madde metni\nMadde 49. Haksız fiil\nMadde 50. Zarar", [], 2],
      ["TMK uyarınca:\nMadde 1 – Hukukun uygulanması\nMadde 2 – Dürüst davranma", [], 2],
      ["İlgili mevzuat: TBK\nMadde 49 – Haksız fiil\nMadde 50 – Zarar", [], 2],
      ["Dayanak, TBK'nın ilgili hükümleri:\nMadde 49 – Haksız fiil\nMadde 50 – Zarar", [], 2],
      ["Olayda TBK uygulanır.\nm. 27 – Haksız fiil\nm. 28 – Zararın ispatı", [], 2],
    ]);
  });

  test("1 numaralı maddeyle başlayan alıntı sessiz düşmez", () => {
    const maddeler = "Madde 1 – Taraflar\nMadde 2 – Konu";
    sayacli([
      ["7036 sayılı Kanun uyarınca\nGeçici Madde 1 – Uygulama\nGeçici Madde 2 – Yürürlük", [], 2],
      ["7036 sayılı Kanun uyarınca\nEk Madde 1 – Uygulama\nEk Madde 2 – Yürürlük", [], 2],
      ["TBK'nın kira sözleşmesine ilişkin hükümleri:\nGeçici Madde 1 – Uygulama\nGeçici Madde 2 – Yürürlük", [], 2],
      ["TMK uyarınca\nMadde 1 – Hukukun uygulanması\nMadde 2 – Dürüst davranma", [], 2],
      ["TMK uyarınca\nMadde 1 – Hukukun uygulanması", [], 1],
      ["KVKK kapsamında\nMadde 1 – Amaç", [], 1],
      ["KVKK'ya uygun olarak\nMadde 1 – Amaç", [], 1],
      // iki satırlık belge başlığı
      [`KVKK Kapsamında\nVERİ İŞLEME SÖZLEŞMESİ\n${maddeler}`, [], 0],
      [`KVKK Kapsamında\n\nVERİ İŞLEME SÖZLEŞMESİ\n\n${maddeler}`, [], 0],
      [`KVKK Uyarınca\nAYDINLATMA METNİ\n${maddeler}`, [], 0],
      [`KVKK Uyarınca\nGizlilik Esasları\n${maddeler}`, [], 0],
      [`KİRA SÖZLEŞMESİ\nTBK Kapsamında\n${maddeler}`, [], 0],
    ]);
  });

  test("başlık başlık alıntılanan kanun maddeleri sessiz düşmez", () => {
    sayacli([
      ["m. 49 – Haksız fiil (TBK)\nm. 50 – Zararın ispatı (TBK)", [], 2],
      ["TBK hükümleri\nMadde 49. Haksız fiil\nMadde 50. Zararın ispatı", [], 2],
      ["TBK'nın ilgili hükümleri:\nMadde 49. Haksız fiil\nMadde 50. Zararın ispatı", [], 2],
      ["TBK'nın ilgili hükümleri\n\nMadde 49. Haksız fiil\n\nMadde 50. Zararın ispatı", [], 2],
      ["İlgili mevzuat: TBK\nMadde 49. Haksız fiil\nMadde 50. Zararın ispatı", [], 2],
      ["Madde 5: İşleme şartları – KVKK\nMadde 6: Özel nitelikli veri – KVKK", [], 2],
      ["Madde 5: İşleme şartları, KVKK\nMadde 6: Özel nitelikli veri, KVKK", [], 2],
      ["Türk Borçlar Kanunu haksız fiili düzenler:\nMadde 49 – Haksız fiil\nMadde 50 – Zarar", [], 2],
      // sırası atlayan
      ["TBK hükümleri\nMadde 49. Haksız fiil\nMadde 52. İndirim", [], 2],
      ["Madde 5. Şartlar (KVKK)\nMadde 7. Silme (KVKK)", ["6698:7"], 1],
      // başlığındaki "sözleşme" başka bir metin değil
      ["Madde 26. Sözleşme özgürlüğü (TBK)\nMadde 27. Kesin hükümsüzlük (TBK)", ["6098:27"], 1],
      ["Madde 26: Sözleşme özgürlüğü – TBK\nMadde 27: Kesin hükümsüzlük – TBK", [], 2],
      [`## KVKK\n${"Kişisel verilerin korunmasına ilişkin açıklama. ".repeat(6)}\nMadde 5 – İşleme şartları\nMadde 6 – Özel nitelikli veriler`, [], 2],
      ["Olayda TBK uygulanır.\nMadde 49. Haksız fiil\nMadde 50. Zararın ispatı", [], 2],
      // dizinin içinde anılan kanun belgenin sözüdür
      ["Madde 9 – Taraflar 6098 sayılı Türk Borçlar Kanunu hükümlerini kabul eder.\nMadde 10 – Yetkili mahkeme İstanbul mahkemeleridir.", [], 0],
    ]);
  });

  test("satırın sonundaki kanun önceki satırdakiyle aynıysa madde onundur", () => {
    sayacli([
      ["TBK\nMadde 49. Haksız fiil (TBK)\nMadde 50. Zararın ispatı (TBK)", ["6098:49", "6098:50"], 0],
      ["İlgili mevzuat: TBK\nMadde 49. Haksız fiil (TBK)\nMadde 50. Zararın ispatı (TBK)", ["6098:49", "6098:50"], 0],
      ["Madde 9. Uygulanacak hukuk (TBK)\nMadde 10. Yetki (HMK)", [], 2],
    ]);
  });

  test("yapıştırılan kanun metninde madde, adı tek başına yazılmış kanunundur", () => {
    sayacli([
      ["6698 sayılı Kanun\nMadde 5 – (1) Kişisel veriler açık rıza olmaksızın işlenemez.\nMadde 6 – (1) Özel nitelikli veriler", ["6698:5", "6698:6"], 0],
      ["TBK\nMadde 49. Haksız fiil\nMadde 50. Zararın ispatı", ["6098:49", "6098:50"], 0],
      ["1. KVKK\nMadde 5 – İşleme şartları\n2. TBK\nMadde 6 – Muvazaa", ["6698:5", "6098:6"], 0], // sıra, iki ayrı kanunda rastlantıyla sürüyor
      ["Türk Borçlar Kanunu (TBK)\nMadde 49 – Haksız fiil", ["6098:49"], 0],
      ["- KVKK\nMadde 5 – İşleme şartları", ["6698:5"], 0],
      ["KVKK'nın\nMadde 5 – İşleme şartları", ["6698:5"], 0],
      ["Yapılacaklar\nKVKK\nMadde 5 – İşleme şartları", ["6698:5"], 0],
      ["Madde 5 – (1) Kişisel veriler ancak bu Kanunda öngörülen usul ve esaslara uygun olarak işlenebilir.", [], 0],
    ]);
  });
});

describe("karar atfı: yaygın yazımlar (E6)", () => {
  const CD12 = "Y|12. Ceza Dairesi|2021/6946|2025/8666";

  test("önek ve sonek numara işaretleri", () => {
    for (const no of [
      "E. 2021/6946, K. 2025/8666", "E: 2021/6946, K: 2025/8666", "E:2021/6946, K:2025/8666", "E.2021/6946 K.2025/8666", "E. 2021/6946 K. 2025/8666", "E.2021/6946,K.2025/8666", "E:2021/6946 K:2025/8666 sayılı kararı",
      "Esas No: 2021/6946 Karar No: 2025/8666", "Esas No: 2021/6946, Karar No: 2025/8666", "Esas: 2021/6946, Karar: 2025/8666", "esas 2021/6946, karar 2025/8666 sayılı kararı",
      "2021/6946 E., 2025/8666 K.", "2021/6946 E. ve 2025/8666 K. sayılı kararı", "2021/6946 E - 2025/8666 K", "2021/6946E.-2025/8666K.", "2021/6946 E. 2025/8666 K.", "2021/6946 Esas, 2025/8666 Karar", "2021/6946 Esas 2025/8666 Karar sayılı ilamı",
      "E:2021/6946; K:2025/8666 sayılı kararı", "2021/6946 E.; 2025/8666 K.", "2021/6946 Es. 2025/8666 Kar. Sayılı ilamı", "E:2021/6946 E., 2025/8666 K.", "2021/6946 Esas, 2025/8666 numaralı kararı",
      "2021/6946 Esas ve 2025/8666 sayılı kararı", "2021/6946 E., 2025/8666 sayılı ilamı", "2021/6946 Esas nolu 2025/8666 Karar nolu kararı", "2021/6946-2025/8666 E.K. sayılı ilamı", "2021/6946-2025/8666 E-K",
    ]) {
      for (const d of ["Yargıtay 12. CD, ", "Yargıtay 12. Ceza Dairesi'nin ", "Yargıtay 12. CD. ", "Yargıtay 12. Ceza Dairesi ("]) expect(ayikla(`${d}${no}`), `${d}${no}`).toEqual([CD12]);
    }
  });

  test("bir atıfta önek ve sonek karışmaz; eksik ya da bozuk numara atıf üretmez", () => {
    for (const m of [
      "Yargıtay 12. CD 2021/6946 E., K. 2025/8666", "Yargıtay 12. CD E. 2021/6946, 2025/8666 K.", "Yargıtay 12. CD E. 2021/6946-2025/8666 E.K.", "Yargıtay 12. CD, K. 2025/8666", "Yargıtay 12. CD 2021/6946 E. sayılı dosyası", "Yargıtay 12. CD 20216/6946 E., 2025/8666 K.",
      "Yargıtay 12. CD, 2021 6946 E. ve 2025/8666 K.", "Yargıtay 12. CD'nin YD İtiraz No:2014/1151 sayılı kararı",
    ]) expect(ayikla(m), m).toEqual([]);
    // ardışık atıflar birbirinin işaretini almaz
    expect(ayikla("Yargıtay 9. HD 2009/1 E. 2010/2 K. Yargıtay 22. HD E. 2011/3 K. 2012/4")).toEqual(["Y|9. Hukuk Dairesi|2009/1|2010/2", "Y|22. Hukuk Dairesi|2011/3|2012/4"]);
  });

  test("daire adı: Yarg./Y., HD/H.D., noktasız, ekli, sözcükle sıra (ayrı ve bitişik), kapatılan/birleşen", () => {
    const no = "2019/2471 E., 2020/9094 K.";
    const beklenen = (ad: string): string[] => [`Y|${ad}|2019/2471|2020/9094`];
    for (const [d, ad] of [
      ["Yarg. 17. HD", "17. Hukuk Dairesi"], ["Y. 17. HD", "17. Hukuk Dairesi"], ["Y.17 HD'nin", "17. Hukuk Dairesi"], ["Yargıtay 17 HD", "17. Hukuk Dairesi"], ["Yargıtay 17 HD nin", "17. Hukuk Dairesi"], ["Yargıtay 17.H.D.", "17. Hukuk Dairesi"],
      ["Yargıtay 17. H.D.'nin", "17. Hukuk Dairesi"], ["Yargıtay 17. H.D.sinin", "17. Hukuk Dairesi"], ["17. HD", "17. Hukuk Dairesi"], ["17 HD", "17. Hukuk Dairesi"], ["Yargıtay 17. Hukuk D.", "17. Hukuk Dairesi"], ["Yargıtay 17.Hukuk Dairesince verilen", "17. Hukuk Dairesi"],
      ["Yargıtay Yüksek 18. Ceza Dairesi'nin", "18. Ceza Dairesi"], ["Yargıtay (Kapatılan) Yüksek 23. Hukuk Dairesi'nin", "23. Hukuk Dairesi"], ["Y11H.D'nin", "11. Hukuk Dairesi"], ["Yargıtay (Kapatılan) 17. Hukuk Dairesinin", "17. Hukuk Dairesi"], ["Yargıtay kapatılan 14. Ceza Dairesinin", "14. Ceza Dairesi"], ["Yargıtay (Birleşen) 7. Hukuk Dairesi'nin", "7. Hukuk Dairesi"],
      ["Yargıtay On İkinci Hukuk Dairesi", "12. Hukuk Dairesi"], ["Yargıtay Onikinci Hukuk Dairesinin", "12. Hukuk Dairesi"], ["Yargıtay Yirmi Birinci Hukuk Dairesi", "21. Hukuk Dairesi"], ["Yargıtay Yirmibirinci Hukuk Dairesi", "21. Hukuk Dairesi"],
      ["Yargıtay Onuncu Ceza Dairesi", "10. Ceza Dairesi"], ["Yargıtay Onüçüncü Ceza Dairesi", "13. Ceza Dairesi"], ["Yargıtay 12'nci Ceza Dairesinin", "12. Ceza Dairesi"], ["YARGITAY 9. HUKUK DAİRESİ", "9. Hukuk Dairesi"],
      ["YHGK", "Hukuk Genel Kurulu"], ["YHGK'nın", "Hukuk Genel Kurulu"], ["Y.H.G.K.'nun", "Hukuk Genel Kurulu"], ["Y.HGK.nun", "Hukuk Genel Kurulu"], ["HGK.", "Hukuk Genel Kurulu"], ["Yargıtay Hukuk Genel Kurulunun", "Hukuk Genel Kurulu"], ["Yargıtay HGK'nun", "Hukuk Genel Kurulu"],
      ["YCGK", "Ceza Genel Kurulu"], ["Yargıtay Ceza Genel Kurulu'nun", "Ceza Genel Kurulu"], ["CGK'nın", "Ceza Genel Kurulu"], ["Yarg. CGK", "Ceza Genel Kurulu"],
    ] as const) expect(ayikla(`${d} ${no}`), d).toEqual(beklenen(ad));
  });

  test("Danıştay: daireler, İDDK/VDDK ve açık adları kaynaktaki kanonik ada çevrilir", () => {
    for (const [d, ad] of [
      ["Danıştay 6. D.,", "6. Daire"], ["Danıştay 6. Daire", "6. Daire"], ["Danıştay 6. Dairesinin", "6. Daire"], ["Danıştay Onuncu Dairesi'nin", "10. Daire"], ["Danıştay Onuncu Dairesince verilen", "10. Daire"], ["Danıştay (Kapatılan) Onyedinci Dairesinin", "17. Daire"],
      ["Danıştay Onüçüncü Dairesinin", "13. Daire"], ["Danıştay 6. Daire Başkanlığı", "6. Daire"],
      ["İDDK", "İdare Dava Daireleri Kurulu"], ["Danıştay İDDK'nın", "İdare Dava Daireleri Kurulu"], ["DİDDK", "İdare Dava Daireleri Kurulu"], ["Danıştay İdari Dava Daireleri Kurulunun", "İdare Dava Daireleri Kurulu"], ["Danıştay İdari Dava Daireleri Genel Kurulunun", "İdare Dava Daireleri Kurulu"],
      ["Danıştay İdare Dava Daireleri Kurulu", "İdare Dava Daireleri Kurulu"], ["VDDK", "Vergi Dava Daireleri Kurulu"], ["Danıştay VDDK", "Vergi Dava Daireleri Kurulu"], ["DVDDK", "Vergi Dava Daireleri Kurulu"], ["Danıştay Vergi Dava Daireleri Kurulu'nun", "Vergi Dava Daireleri Kurulu"],
    ] as const) {
      expect(ayikla(`${d} E:2016/21654, K:2018/13653`), d).toEqual([`D|${ad}|2016/21654|2018/13653`]);
      expect(ayikla(`${d} 2016/21654 E., 2018/13653 K.`), d).toEqual([`D|${ad}|2016/21654|2018/13653`]);
    }
  });

  test("kurul kısaltması G ile de yazılır (İDDGK, VDDGK), «(Kapatılan)» sıradan sonra da gelir (M-12)", () => {
    for (const m of ["Danıştay İDDGK 2019/1 E., 2020/2 K.", "İDDGK'nın 2019/1 E., 2020/2 K. sayılı kararı", "DİDDGK, E. 2019/1, K. 2020/2"]) expect(ayikla(m), m).toEqual(["D|İdare Dava Daireleri Kurulu|2019/1|2020/2"]);
    expect(ayikla("VDDGK 2019/3 E., 2020/4 K.")).toEqual(["D|Vergi Dava Daireleri Kurulu|2019/3|2020/4"]);
    for (const m of ["Yargıtay 17. (Kapatılan) Hukuk Dairesi 2019/1 E., 2020/2 K.", "Yargıtay 17. (Kapatılan) HD 2019/1 E., 2020/2 K."]) expect(ayikla(m), m).toEqual(["Y|17. Hukuk Dairesi|2019/1|2020/2"]);
    expect(atiflariAyiklaDetay("İDDGK m. 5").cozulemeyenKanunMaddesi).toBe(0); // kurul adı kanun kısaltması değildir
  });

  test("açık daire alanı metinde okunan yazımları da okur; adres karşılaştırması aynı normalleştirmeyi kullanır (M-13)", () => {
    for (const [mahkeme, girdi, beklenen] of [
      ["Danıştay", "10. Daire Başkanlığı", "10. Daire"],
      ["Yargıtay", "9. Hukuk Dairesi Başkanlığı", "9. Hukuk Dairesi"],
      ["Yargıtay", "T.C. Yargıtay 9. Hukuk Dairesi", "9. Hukuk Dairesi"],
      ["Yargıtay", "TC YARGITAY 9. HUKUK DAİRESİ BAŞKANLIĞI", "9. Hukuk Dairesi"],
      ["Yargıtay", "17. Hukuk Dairesi (Kapatılan)", "17. Hukuk Dairesi"],
      ["Yargıtay", "17. (Kapatılan) Hukuk Dairesi Başkanlığı'nın", "17. Hukuk Dairesi"],
      ["Danıştay", "İdari Dava Daireleri Kurulu Başkanlığı", "İdare Dava Daireleri Kurulu"],
      ["Danıştay", "İDDGK", "İdare Dava Daireleri Kurulu"],
    ] as const) {
      expect(daireyiNormallestir(mahkeme, girdi), girdi).toBe(beklenen);
      expect(daireAnahtari(mahkeme, girdi), girdi).toBe(daireAnahtari(mahkeme, beklenen));
    }
    expect(daireAnahtari("Danıştay", "T.C. Başkanlar Kurulu Başkanlığı")).toBe("baskanlar-kurulu"); // tanınmayan adın anahtarı da "T.C." ve "Başkanlığı"sızdır
    // tanınmayan ad olduğu gibi döner
    for (const ad of ["Birinci Başkanlık Kurulu", "Ankara BAM 5. Hukuk Dairesi Başkanlığı", "T.C. Ankara 5. İş Mahkemesi"]) expect(daireyiNormallestir("Yargıtay", ad), ad).toBe(ad);
  });

  test("tireli ve iki haneli yılla yazılan esas ve karar numarası okunmaz ama sayaca girer (M-12)", () => {
    for (const m of ["Yargıtay 3. HD 2025-6564 E., 2026-4478 K.", "Yargıtay 3. HD 25/6564 E., 26/4478 K. sayılı kararı", "Yargıtay 3. HD, E. 25/6564, K. 26/4478", "Yargıtay 3. HD E:2025-6564 K:2026-4478", "Yargıtay 3. HD 25/6564 Esas, 26/4478 Karar"]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(2);
    }
    for (const m of ["TCK'nın 53/1 e bendi ve 62/1 k bendi", "TCK'nın 37/1, 283/1 ve 53/1. maddeleri", "Yargıtay 3. HD 12-03-2025 tarihli kararı"]) expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(0);
    // okunan numaranın parçası yeniden sayılmaz
    for (const m of ["Yargıtay 3. HD 2025/6564 E., 2026/4478 K.", "HGK 2020/(19)11-445 Esas ve 2022/1077 Karar", "CGK 2008/ 11-250 Esas ve 2009/13 Karar"]) expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(0);
  });

  test("daire adıyla «ESAS NO» arasındaki boş satır künyeyi bölmez (M-12)", () => {
    expect(ayikla("T.C.\nYARGITAY\n9. HUKUK DAİRESİ\n\nESAS NO : 2019/1234\nKARAR NO : 2020/567")).toEqual(["Y|9. Hukuk Dairesi|2019/1234|2020/567"]);
    // boş satırdan sonraki işaretsiz ya da sonradan işaretli numara başka bir dosyanın olabilir
    expect(ayikla("Yargıtay 9. Hukuk Dairesi\n\n2019/1234 E., 2020/567 K. sayılı dosyada yerel mahkeme")).toEqual([]);
    expect(ayikla("Yargıtay 9. Hukuk Dairesi\n\nYerel mahkeme ESAS NO : 2019/1234 KARAR NO : 2020/567")).toEqual([]);
  });

  test("Genel Kurul esas numarasının ortasındaki daire atılır (kaynağın künyesi YYYY/N yazar); yalnız Genel Kurulda", () => {
    for (const no of ["2017/11-10", "2017/(11)11-10", "2017/(11) 11-10", "2017/11 - 10", "2017 / 11-10", "2017/11.MD-10", "2017/11MD-10", "2017/11.H.D-10"]) {
      expect(ayikla(`Yargıtay HGK ${no} E., 2019/331 K.`), no).toEqual(["Y|Hukuk Genel Kurulu|2017/10|2019/331"]);
      expect(ayikla(`YCGK, E. ${no}, K. 2019/331`), no).toEqual(["Y|Ceza Genel Kurulu|2017/10|2019/331"]);
      expect(ayikla(`Yargıtay 11. Hukuk Dairesi ${no} E., 2019/331 K.`), no).toEqual([]); // dairede bu yazım yoktur: numara tahmin edilmez
    }
    expect(ayikla("YHGK 2008/8-819 E., 2008/800 K.")).toEqual(["Y|Hukuk Genel Kurulu|2008/819|2008/800"]);
    expect(ayikla("Yargıtay Hukuk Genel Kurulunun 04.03.1992 gün 1991/14-610-1992/151 sayılı kararı")).toEqual(["Y|Hukuk Genel Kurulu|1991/610|1992/151|1992-03-04"]);
    // tireyle bitişik iki numara Genel Kurul yazımı değildir: 2007/83 esas, 2008/149 karar
    expect(ayikla("Yargıtay HGK 2007/83-2008/149 E.K.")).toEqual(["Y|Hukuk Genel Kurulu|2007/83|2008/149"]);
    // yılı yazılmamış karar numarası uydurulmaz ("1997/20-830/1034", "2004/11-257-212", "2010/8-231 E. 255 K.")
    for (const m of ["YHGK 1997/20-830/1034", "YHGK 2004/11-257-212 sayılı", "HGK 2010/8-231 E. 255 K. sayılı ilamı", "Yargıtay 9. HD 2008/168-7562 sayılı ilamı"]) expect(ayikla(m), m).toEqual([]);
  });

  test("tarih: önce/sonra, T. işaretli, eğik çizgili; olay tarihi alınmaz", () => {
    const y = (t: string): string[] => [`${CD12}|${t}`];
    for (const m of [
      "Yargıtay 12. CD'nin 04.12.2025 tarihli ve 2021/6946 E., 2025/8666 K. sayılı kararı", "Yargıtay 12. CD'nin 04.12.2025 tarih, 2021/6946 E., 2025/8666 K.", "Yargıtay 12. CD 04.12.2025 gün ve 2021/6946 E., 2025/8666 K.",
      "Yargıtay 12. CD'nin 04.12.2025 günlü, E:2021/6946, K:2025/8666", "Yargıtay 12. CD'nin 04/12/2025 tarih ve E:2021/6946, K:2025/8666 sayılı kararı", "Yargıtay 12. CD 4.12.2025 T. 2021/6946 E., 2025/8666 K.", "Yargıtay 12. CD T. 04.12.2025, E. 2021/6946, K. 2025/8666",
      "Yargıtay 12. CD, E. 2021/6946, K. 2025/8666, T. 04.12.2025", "Yargıtay 12. CD, 2021/6946 E., 2025/8666 K., 04.12.2025 T.", "Yargıtay 12. CD, 2021/6946 E., 2025/8666 K. 04/12/2025", "Yargıtay 12. CD Esas No: 2021/6946 Karar No: 2025/8666 Karar Tarihi: 04.12.2025",
      "Yargıtay 12. CD 2021/6946 E., 2025/8666 K. sayılı ve 04/12/2025 tarihli ilamı", "Yargıtay 12. CD 2021/6946 E., 2025/8666 K. (04.12.2025)", "Yargıtay 12. CD Esas 2021/6946 Karar 2025/8666 tarih 04.12.2025",
    ]) expect(ayikla(m), m).toEqual(y("2025-12-04"));
    for (const m of ["Yargıtay 12. CD 2021/6946 E., 2025/8666 K., 04.12.2025 tarihinde tebliğ edildi", "Yargıtay 12. CD 2021/6946 E., 2025/8666 K. sayılı kararı 04.12.2025 tarihinde kesinleşti", "Yargıtay 12. CD 2021/6946 E., 2025/8666 K. 04.13.2025"]) expect(ayikla(m), m).toEqual([CD12]);
  });

  test("tarih: ay adıyla, tireyle, «K.T.» işaretiyle ve dairenin önünde de okunur (M-2)", () => {
    for (const m of [
      "Yargıtay 12. CD'nin 4 Aralık 2025 tarihli ve 2021/6946 E., 2025/8666 K. sayılı kararı", "Yargıtay 12. CD 2021/6946 E., 2025/8666 K., 4 Aralık 2025", "Yargıtay 12. CD'nin 04-12-2025 tarihli, 2021/6946 E., 2025/8666 K. sayılı kararı", "Yargıtay 12. CD, 2021/6946 E., 2025/8666 K., 04-12-2025",
      "Yargıtay 12. CD, 2021/6946 E., 2025/8666 K., K.T. 04.12.2025", "Yargıtay 12. CD, E. 2021/6946, K. 2025/8666, K. T.: 04.12.2025", "Yargıtay 12. CD, K.T. 04.12.2025, E. 2021/6946, K. 2025/8666", "Yargıtay 12. CD E:2021/6946-K:2025/8666-T:04/12/2025",
      "Yargıtay 12. CD.04/12/2025, 2021/6946 E., 2025/8666 K.", "Yargıtay 12. CD'nin 04.12.2025 tarihili ve 2021/6946 E., 2025/8666 K. sayılı kararı", "Yargıtay 12. CD, 04.12.2025-2021/6946 E., 2025/8666 K.", "Yargıtay 12. Ceza Dairesinin 2021/6946 Esas, 2025/8666 karar sayılı, 04.12.2025 tarihli ilamı",
      "04.12.2025 tarihli Yargıtay 12. CD kararı (2021/6946 E., 2025/8666 K.)", "4 Aralık 2025 günlü Yargıtay 12. CD 2021/6946 E., 2025/8666 K.", "Yargıtay 12. CD 2021/6946 E., 2025/8666 K. sayılı ve 04.12.2025 tarihli kararı, Yargıtay 9. HD'nin uygulaması",
    ]) expect(ayikla(m), m).toEqual([`${CD12}|2025-12-04`]);
    // dairenin önündeki tarih önceki atfınsa ya da başka bir belgeninse alınmaz
    for (const m of ["Yargıtay 9. HD 2019/1 E., 2020/2 K., 12.03.2020, Yargıtay 12. CD 2018/3 E., 2020/4 K.", "Yargıtay 9. HD 2019/1 E., 2020/2 K. sayılı ve 12.03.2020 tarihli, Yargıtay 12. CD 2018/3 E., 2020/4 K. sayılı kararları"])
      expect(ayikla(m), m).toEqual(["Y|9. Hukuk Dairesi|2019/1|2020/2|2020-03-12", "Y|12. Ceza Dairesi|2018/3|2020/4"]);
    for (const m of ["04.12.2025 tarihli dilekçede Yargıtay 12. CD 2021/6946 E., 2025/8666 K.", "Yargıtay 12. CD 2021/6946 E., 2025/8666 K., 31 Şubat 2025"]) expect(ayikla(m), m).toEqual([CD12]);
  });

  test("numaradan sonra gelen ve yılı karar yılını tutmayan tarih başka bir belgenindir; künyenin önündeki tarih atfın kendi iddiasıdır (M-2)", () => {
    for (const m of ["Yargıtay 12. CD 2021/6946 E., 2025/8666 K. ve 12.03.2026 tarihli bilirkişi raporu", "Yargıtay 12. CD 2021/6946 E., 2025/8666 K. sayılı, 12.03.2024 tarihli ihtarname", "2021/6946 E., 2025/8666 K. sayılı ve 12.03.2024 tarihli Yargıtay 12. CD kararı"]) expect(ayikla(m), m).toEqual([CD12]);
    // yanlış yazılmış tarih atılmaz: doğrulama uyuşmazlığı göstersin
    for (const m of ["Yargıtay 12. CD'nin 04.12.2015 tarihli ve 2021/6946 E., 2025/8666 K. sayılı kararı", "04.12.2015 tarihli Yargıtay 12. CD kararı (2021/6946 E., 2025/8666 K.)"]) expect(ayikla(m), m).toEqual([`${CD12}|2015-12-04`]);
  });

  test("numaradan sonra gelen tarih, yılı tutsa da başka bir belgeyi niteliyorsa ya da belirsizse atfa yazılmaz (tur 5, E incelemesi)", () => {
    const k = "Yargıtay 12. CD 2021/6946 E., 2025/8666 K.";
    for (const m of [
      "ve 12.03.2025 tarihli bilirkişi raporu", "ve 12.03.2025 tarihli dilekçe", "ve 12.03.2025 günlü ihtarname", "ve 12.03.2025 tarihli duruşma tutanağı", "ve 12.03.2025 tarihli sözleşme", "sayılı ve 12.03.2025 tarihli bilirkişi raporu", ", 12.03.2025 tarihli bilirkişi raporu",
      "ve 12 Mart 2025 tarihli ek rapor", "ve 12.03.2025 tarihli yerel mahkeme kararı", "ve 12.03.2025 tarihli ara karar", "ve 12.03.2025 tarihli “Bilirkişi Raporu”", "ve 12.03.2025 tarihli ve 2025/14 sayılı rapor", "ve 12.03.2025 T. bilirkişi raporu", ", 12.03.2025 bilirkişi raporu", ", 12.03.2025'te tebliğ edildi", "ve 12.03.2025/1234 sayılı rapor", ", 12.03.2025 “Bilirkişi Raporu”",
    ]) expect(ayikla(`${k} ${m}`), m).toEqual([CD12]);
    // Kararın kendi tarihi
    for (const m of [
      ", 12.03.2025 T.", ", 12.03.2025", "ve 12.03.2025 tarihli kararı", "ve 12.03.2025 tarihli ilamı ile", "sayılı ve 12.03.2025 tarihli bozma ilamı", "12.03.2025 tarihli", "(12.03.2025 tarihli)", "12.03.2025 tarihli emsal kararında", "12.03.2025 T. sayılı kararı", "ve 12.03.2025 tarihli ve 2025/8666 sayılı kararı",
      ", 12.03.2025 T. ve Yargıtay 9. HD'nin uygulaması", ", T. 12.03.2025 uyarınca", ", Karar Tarihi: 12.03.2025 bozma sonrası", ", 12.03.2025 uyarınca", "sayılı, 12.03.2025 tarihli yerleşik içtihadı", ", 12.03.2025 [lexpera]", ", 12.03.2025 / Lexpera", ", 12.03.2025 → kusur oranı",
    ]) expect(ayikla(`${k} ${m}`), m).toEqual([`${CD12}|2025-03-12`]);
  });

  test("başka belgenin tarihi, adı «karar» ya da «ilam» ile başlasa da kararın tarihi sayılmaz (tur 6, Y-1)", () => {
    const k = "Yargıtay 12. CD 2021/6946 E., 2025/8666 K.";
    for (const m of [
      "; 12.03.2025 tarihli ilamsız icra takibi", "ve 12.03.2025 tarihli ilamsız takip talebi", "ve 12.03.2025 tarihli ilamlı icra emri", "ve 12.03.2025 tarihli karar düzeltme dilekçemiz", "ve 12.03.2025 tarihli karar tutanağı", "ve 12.03.2025 tarihli karar taslağı",
      "ve 12.03.2025 tarihli kararname uyarınca", "ve 12.03.2025 tarihli içtihat bülteni", "ve 12.03.2025 tarihli içtihatlar bülteni",
      // iki tarih de sonraki adındır
      "ve 12.03.2025 ve 15.04.2025 tarihli bilirkişi raporları", ", 12.03.2025 ile 15.04.2025 günlü ihtarnameler", "ve 12.03.2025, 15.04.2025 tarihli dilekçelerimiz", "; 12.03.2025 ve 15 Nisan 2025 tarihli tutanaklar",
      // numarası başka olan karar
      "ve 12.03.2025 tarihli ve 2025/14 sayılı kararı", "ve 12.03.2025 tarihli 9 sayılı kararı",
    ]) expect(ayikla(`${k} ${m}`), m).toEqual([CD12]);
    for (const m of ["ve 12.03.2025 tarihli ilamına", "ve 12.03.2025 tarihli ilamdaki gerekçe", "ve 12.03.2025 tarihli içtihadı", "ve 12.03.2025 tarihli içtihatlarında", "ve 12.03.2025 tarihli karar uyarınca", ", 12.03.2025 ve kusur oranı", "ve 12.03.2025 tarihli ve 8666 sayılı kararı", "ve 12.03.2025 tarihli 2025/8666 karar sayılı ilamı"]) expect(ayikla(`${k} ${m}`), m).toEqual([`${CD12}|2025-03-12`]);
  });

  test("iki kararın arasındaki tarih, ardındaki numaranınsa ona yazılır (tur 6, Y-1)", () => {
    const [bir, iki] = [CD12, "Y|12. Ceza Dairesi|2023/4|2025/9"];
    tablo([
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. ve 12.03.2025 tarihli 2023/4 E., 2025/9 K. sayılı kararları", [bir, `${iki}|2025-03-12`]],
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. ile 12.03.2025 tarihli ve 2023/4 E., 2025/9 K. sayılı kararları", [bir, `${iki}|2025-03-12`]],
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. sayılı kararı ile 12.03.2025 T., 2023/4 E., 2025/9 K. sayılı kararı", [bir, `${iki}|2025-03-12`]],
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. sayılı ve 12.03.2025 gün 2023/4 E., 2025/9 K. sayılı kararları", [bir, `${iki}|2025-03-12`]],
      // virgül ya da işaret öbeği kapatıyorsa tarih önceki numaranındır
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. sayılı ve 12.03.2025 gün, 2023/4 E., 2025/9 K. sayılı kararları", [`${bir}|2025-03-12`, iki]],
      ["Yargıtay 12. CD 2021/6946 E., 2025/8666 K., 12.03.2025 T., 2023/4 E., 2025/9 K.", [`${bir}|2025-03-12`, iki]],
      ["Yargıtay 12. CD 2021/6946 E., 2025/8666 K., 12.03.2025; 2023/4 E., 2025/9 K.", [`${bir}|2025-03-12`, iki]],
      // zincir kopunca aradaki tarih yerinde kalır
      ["Yargıtay 12. CD 2021/6946 E., 2025/8666 K., 12.03.2025 tarihli ve 2023/4 E., 2025/9 K.; 2024/5 E., 2025/77 K., 14.05.2025 tarihli kararları", [bir, `${iki}|2025-03-12`, "Y|12. Ceza Dairesi|2024/5|2025/77|2025-05-14"]],
      // tarihle "kararı" arasındaki numara: başka karar; kendi esas numarası
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. ve 12.03.2025 tarihli ve 2024/8666 sayılı kararı", [bir]],
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. ve 12.03.2025 tarihli ve 2021/6946 sayılı kararı", [`${bir}|2025-03-12`]],
      // sonraki kararın tarihi ardında yazıyorsa aradaki tarih öncekinindir
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K., 12.03.2025 tarihli ve 2023/4 E., 2025/9 K., 13.04.2025 tarihli kararları", [`${bir}|2025-03-12`, `${iki}|2025-04-13`]],
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. ve 12.03.2025 tarihli, 2023/4 E., 2025/9 K. ve 13.04.2025 tarihli kararları", [`${bir}|2025-03-12`, `${iki}|2025-04-13`]],
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K., 12.03.2025 tarihli, 2023/4 E., 2025/9 K., 13.04.2025 tarihli ve 2024/5 E., 2025/10 K., 14.05.2025 tarihli kararları", [`${bir}|2025-03-12`, `${iki}|2025-04-13`, "Y|12. Ceza Dairesi|2024/5|2025/10|2025-05-14"]],
      ["Yargıtay 12. CD'nin 2021/6946 E., 2025/8666 K. ve 12.03.2025 tarihli 2023/4 E., 2025/9 K. ve 13.04.2025 tarihli 2024/5 E., 2025/10 K. sayılı kararları", [bir, `${iki}|2025-03-12`, "Y|12. Ceza Dairesi|2024/5|2025/10|2025-04-13"]],
    ]);
  });

  test("aynı dairenin art arda numaraları ayrı atıflardır; aradaki tarih doğru atfa yazılır", () => {
    expect(ayikla("Yargıtay 4. Hukuk Dairesinin 2022/6135 E. ve 2022/10604 K., 2021/16078 E. ve 2022/10550 K. sayılı kararları")).toEqual(["Y|4. Hukuk Dairesi|2022/6135|2022/10604", "Y|4. Hukuk Dairesi|2021/16078|2022/10550"]);
    expect(ayikla("HGK 07.02.2001 t., 2001/21-20 E., 2001/110 K., 23.10.2013 t. 2013/10-176 E., 2013/1477 K.")).toEqual(["Y|Hukuk Genel Kurulu|2001/20|2001/110|2001-02-07", "Y|Hukuk Genel Kurulu|2013/176|2013/1477|2013-10-23"]);
    expect(ayikla("Yargıtay 9. HD 2009/1 E., 2010/2 K., 12.03.2010 T.; 2011/3 E., 2012/4 K., 14.05.2012 T.")).toEqual(["Y|9. Hukuk Dairesi|2009/1|2010/2|2010-03-12", "Y|9. Hukuk Dairesi|2011/3|2012/4|2012-05-14"]);
    // araya başka söz girerse ikinci numara bu daireye yazılmaz
    expect(ayikla("Yargıtay 9. HD 2009/1 E., 2010/2 K. sayılı kararına uyularak verilen 2011/3 E., 2012/4 K. sayılı karar")).toEqual(["Y|9. Hukuk Dairesi|2009/1|2010/2"]);
    // sonraki atfın tarihi öncekine yazılmaz
    expect(ayikla("Yargıtay 9. HD 2009/1 E., 2010/2 K.; 14.05.2012 tarihli Yargıtay 22. HD 2011/3 E., 2012/4 K.")[0]).toBe("Y|9. Hukuk Dairesi|2009/1|2010/2");
    expect(ayikla("Yargıtay 9. HD 2011/1 E., 2012/2 K.; 14.05.2012 tarihli Yargıtay 22. HD 2011/3 E., 2012/4 K.")).toEqual(["Y|9. Hukuk Dairesi|2011/1|2012/2", "Y|22. Hukuk Dairesi|2011/3|2012/4|2012-05-14"]); // yıl tutsa da "tarihli <daire>" sonrakinin
    expect(ayikla("Yargıtay 9. HD 2009/1 E., 2010/2 K., 12.03.2011 T., 2010/3 E., 2011/4 K.")).toEqual(["Y|9. Hukuk Dairesi|2009/1|2010/2", "Y|9. Hukuk Dairesi|2010/3|2011/4|2011-03-12"]); // aradaki tarih yılı tuttuğu kararındır
    expect(ayikla("Yargıtay 9. HD 112.05.2012 T., 2011/1 E., 2012/2 K.")).toEqual(["Y|9. Hukuk Dairesi|2011/1|2012/2"]); // "12.05.2012" okunmaz
  });

  test("işaretsiz çift yalnız daire adının (ve tarihin) hemen ardındaysa", () => {
    tablo([
      ["Yargıtay 3. HD, 2026/6564, 2026/4478", ["Y|3. Hukuk Dairesi|2026/6564|2026/4478"]],
      ["Yargıtay 3. HD, 2025/6564-2026/4478", ["Y|3. Hukuk Dairesi|2025/6564|2026/4478"]],
      ["Yargıtay 12. H.D'nin 2022/10367- 2023/2973 sayılı kararı", ["Y|12. Hukuk Dairesi|2022/10367|2023/2973"]],
      ["Danıştay 1. Dairesinin 10.2.1989 tarih 1988/326-1989/19 sayılı kararı", ["D|1. Daire|1988/326|1989/19|1989-02-10"]],
      ["Yargıtay 20. Hukuk Dairesinin 16.03.2006 tarihli ve 2005/15158-2006/349 Karar sayılı ilamı", ["Y|20. Hukuk Dairesi|2005/15158|2006/349|2006-03-16"]],
    ]);
    for (const m of [
      "Yargıtay 3. HD uygulaması ve emsal dosyalar 2025/6564, 2026/4478", "Yargıtay 3. HD, 2025/6564, 2026/4478 sayılı kararları", "Yargıtay 3. HD, 2025/6564 ve 2026/4478 sayılı ilamlar", "Yargıtay 3. HD, 2026/6564-2025/4478", "Yargıtay 3. HD, 2025/6564, 2026/4478 E.",
      "Yargıtay 3. HD Dergisi 2025/1", "2025/6564-2026/4478 sayılı", "Yargıtay 6. Hukuk Dairesince 2024/3028, 2024/4108, 2024/1173, 2024/144 Esas sayılı dosyalarda", "Yargıtay 3. HD, 2025/6564, 2026/4478 ve 2026/5000 sayılı",
    ]) expect(ayikla(m), m).toEqual([]);
  });

  test("işaretsiz iki numaranın ardında çoğul söz ya da «vb.» varsa ikisi ayrı kararlardır: atıf çıkmaz, ikisi de sayılır (M-11)", () => {
    for (const m of [
      "Yargıtay 3. HD, 2025/6564, 2026/4478 sayılı içtihatları", "Yargıtay 3. HD, 2025/6564, 2026/4478 no'lu kararları", "(Yargıtay 3. HD, 2025/6564, 2026/4478) kararları", "Yargıtay 3. HD, 2025/6564, 2026/4478 kararları",
      "Yargıtay 3. HD, 2025/6564, 2026/4478 vb. kararlar", "Yargıtay 3. HD, 2025/6564, 2026/4478 sayılı dosyalarda", "Yargıtay 3. HD, 2025/6564, 2026/4478 gibi emsal kararlar", "Yargıtay 3. HD, 2025/6564, 2026/4478 sayılı emsal ilamları",
    ]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(2);
    }
    // tekil söz çifti bozmaz
    for (const m of ["Yargıtay 3. HD, 2025/6564, 2026/4478 sayılı içtihadı", "Yargıtay 3. HD, 2025/6564-2026/4478 sayılı dosyası", "(Yargıtay 3. HD, 2025/6564, 2026/4478) kararı"]) expect(ayikla(m), m).toEqual(["Y|3. Hukuk Dairesi|2025/6564|2026/4478"]);
  });

  test("alt mahkeme, BAM, BİM, 'Dairemizin' ve öbür kurulların numarası Yargıtay/Danıştay'a yazılmaz", () => {
    const no = "2019/12 E., 2020/34 K.";
    for (const m of [
      `Yargıtay 9. HD'nin bozma ilamı üzerine Ankara 5. İş Mahkemesinin ${no}`, `Yargıtay 9. Hukuk Dairesinin bozma kararına uyularak Mahkemece verilen ${no}`, `Yargıtay 9. HD bozmasından sonra İstanbul Bölge Adliye Mahkemesi 25. Hukuk Dairesi ${no}`,
      `İstanbul BAM 9. HD ${no}`, `İstanbul BAM 9 HD'nin ${no}`, `Ankara 23. HD ${no}`, `İstinaf 9. HD ${no}`, `Ankara Bölge İdare Mahkemesi 8. İdari Dava Dairesinin ${no}`, `Ankara BİM 8. İDD ${no}`, `Yargıtay 1. Hukuk Dairesine ait olduğundan bahisle Dairemizin ${no}`,
      `Dairemizin ${no}`, `Kurulumuzun ${no}`, `Danıştay 13. Dairesince, Dairemizin 28/01/2015 tarih ve E:2010/1792, K:2015/220 sayılı kararı`, `Yargıtay İçtihadı Birleştirme Hukuk Genel Kurulunun ${no}`, `HGK kararı yanında YİBK'nın ${no}`,
      `Askeri Yargıtay 1. Dairesinin ${no}`, `Danıştay Onuncu ve Onbeşinci Dairelerinden oluşan Müşterek Heyetin ${no}`, `Yargıtay 9. Dairesinin ${no}`, `Yargıtay 9. HD ile 21. Hukuk Dairesi ${no}`, `Yargıtay 9. HD'ye gönderilen ${no}`, `Yargıtay 9. Hukuk Dairesine gelen ${no}`,
      `Yargıtay 9. HD görüşü böyledir. Dosya ${no}`, `Yargıtay 9. HD\n\n${no}`,
    ]) expect(ayikla(m), m).toEqual([]);
    // engel sayılmayan sözler: ilk derece mahkemesi sıfatı, "Dairemizce de benimsenen"
    expect(ayikla(`Yargıtay (Kapatılan) 16. Ceza Dairesinin İlk Derece Mahkemesi sıfatıyla verdiği 24.04.2017 tarihli ve 2015/3 Esas, 2017/3 sayılı kararı`)).toEqual(["Y|16. Ceza Dairesi|2015/3|2017/3|2017-04-24"]);
    expect(ayikla(`Ceza Genel Kurulunun Dairemizce de benimsenen 03.06.2008 gün ve 2008/5-56 Esas, 2008/156 sayılı kararı`)).toEqual(["Y|Ceza Genel Kurulu|2008/56|2008/156|2008-06-03"]);
  });

  test("daireyle numara arasında başka mahkemeyi gösteren söz varsa numara o daireye yazılmaz, sayaca girer (I-4)", () => {
    const no = "2019/1234 E., 2020/567 K.";
    for (const m of [
      `Yargıtay 11. HD'nin bozması üzerine yerel mahkeme ${no} sayılı kararıyla direnmiştir`,
      `Yargıtay 11. HD'nin bozması üzerine ${no} sayılı kararla direnilmiştir`,
      `Yargıtay 3. HD tarafından onanan ilk derece kararını (${no}) incelediğimizde`,
      `Yargıtay 3. HD tarafından onanan ${no} sayılı karar`,
      `Yargıtay 3. HD'nin onadığı, kira alacağına ilişkin ${no} sayılı karar`,
      `Yargıtay 3. HD kararına uyularak verilen ${no} sayılı karar`,
      `Danıştay 6. Dairesi'nin itirazı üzerine AYM'nin 2019/12 E., 2020/34 K. sayılı kararı`,
      `Yargıtay HGK kararından sonra Kurul'un ${no} sayılı kararı`,
      ...["5. ATM'nin", "5. ACM'nin", "5. ASCM", "5. AHM'nin", "5. SHM", "5. VM", "5. Ağır Ceza'nın", "5. Asliye Ticaret'in", "BAM'ın", "B.A.M. 13. HD'nin"].map((k) => `Yargıtay 11. HD'nin bozması üzerine İstanbul ${k} ${no}`),
      ...["ATM", "UYM", "AYM", "AİHM"].map((k) => `Yargıtay 11. HD ve ${k} ${no}`),
    ]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(2);
    }
  });

  test("mahkeme adı yazılmamış daire: 23'ten büyük sıra Yargıtay, 17'den büyük sıra Danıştay değildir; aynı cümledeki BAM istinaf dairesi demektir (I-4)", () => {
    for (const m of [
      "Aynı yönde: 43. HD, 2019/1234 E., 2020/567 K.", "Aynı yönde: 24. CD, 2019/1234 E., 2020/567 K.", "Aynı yönde: 18. D., 2019/1234 E., 2020/567 K.",
      "İstanbul BAM'ın yerleşik uygulaması da bu yöndedir (13. HD, 2019/1234 E., 2020/567 K.)", "İstinaf uygulaması da istikrarlı biçimde aynı yönde gelişmiştir (13. HD, 2019/1234 E., 2020/567 K.)",
      "İst. 13. HD, 2019/1234 E., 2020/567 K.", "İstanbul Anadolu 3. HD, 2019/1234 E., 2020/567 K.", "İBAM 13. HD, 2019/1234 E., 2020/567 K.", "İstanbul B.A.M. 13. HD, 2019/1234 E., 2020/567 K.", "İstanbul (13. HD, 2019/1234 E., 2020/567 K.)",
      "İstanbul BAM.13 HD.2019/1234 E. 2020/567 K.", "İstanbul BAM. 13. HD, 2019/1234 E., 2020/567 K.",
    ]) expect(ayikla(m), m).toEqual([]);
    expect(ayikla("Aynı yönde: 23. HD, 2019/1234 E., 2020/567 K.")).toEqual(["Y|23. Hukuk Dairesi|2019/1234|2020/567"]);
    expect(ayikla("Aynı yönde: 17. D., 2019/1234 E., 2020/567 K.")).toEqual(["D|17. Daire|2019/1234|2020/567"]);
    // Önceki cümledeki BAM sonraki daireyi istinaf dairesi yapmaz
    expect(ayikla("İstanbul BAM kararı kaldırıldı. 13. HD, 2019/1234 E., 2020/567 K. aynı yöndedir")).toEqual(["Y|13. Hukuk Dairesi|2019/1234|2020/567"]);
  });

  test("«5. D.»nin hemen önünde başka bir mahkeme yazıyorsa daire Danıştay'ın değildir: AYİM, bölge idare mahkemesi, Sayıştay (I-4)", () => {
    const no = "2019/1234 E., 2020/567 K.";
    for (const m of ["AYİM 1. D.", "AYİM'in 1. D.", "AYİM (1. D.)", "Askerî Yüksek İdare Mahkemesi 1. D.", "Ankara Bölge İdare Mahkemesi 5. D.", "Ankara BİM 5. D.", "Sayıştay 5. D.", "Sayıştay'ın 5. D.", "As. Yrg. 3. D."]) {
      const r = atiflariAyiklaDetay(`${m} ${no}`);
      expect.soft(r.atiflar, m).toEqual([]);
      expect.soft(r.ayiklanamayanNumara, m).toBe(2);
    }
    for (const m of ["Danıştay 5. D.", "5. D.", "Sayıştay raporu üzerine Danıştay 5. D.", "AYİM kapatıldı. 5. D.", "Ankara 3. İdare Mahkemesi kararını bozan 5. D."]) expect.soft(ayikla(`${m} ${no}`), m).toEqual(["D|5. Daire|2019/1234|2020/567"]);
  });

  test("istinaf kararları listesinde ikinci ve sonraki kararlar da Yargıtay'a yazılmaz: daireye en yakın BAM sözü belirler (tur 3)", () => {
    for (const [m, sayi] of [
      ["İstanbul BAM 13. HD 2019/100 E., 2020/200 K.; İzmir BAM 11. HD 2019/101 E., 2020/201 K.", 4],
      ["- İstanbul BAM 13. HD 2019/100 E., 2020/200 K.\n- İzmir BAM 11. HD 2019/101 E., 2020/201 K.\n- Ankara BAM 20. HD 2019/102 E., 2020/202 K.", 6],
      ["İstanbul BAM 13. HD'nin 2019/100 E., 2020/200 K. sayılı kararı; İzmir BAM 11. HD'nin 2019/101 E., 2020/201 K. sayılı kararı", 4],
      ["Kararı veren İstanbul BAM'dır. İstanbul BAM 13. HD 2019/101 E., 2020/201 K.", 2],
      ["İstinaf incelemesi tamamlanmıştır; İzmir BAM 11. HD, 2019/101 E., 2020/201 K. sayılı kararıyla başvuruyu reddetmiştir.", 2],
      ["Bölge adliye mahkemesi kararını kaldırmıştır; İzmir BAM 11. CD, 2019/101 E., 2020/201 K.", 2],
    ] as const) {
      const r = atiflariAyiklaDetay(m);
      expect.soft(r.atiflar, m).toEqual([]);
      expect.soft(r.ayiklanamayanNumara, m).toBe(sayi);
    }
    expect.soft(ayikla("İstanbul BAM 13. HD 2019/100 E., 2020/200 K.; Yargıtay 11. HD 2019/101 E., 2020/201 K.")).toEqual(["Y|11. Hukuk Dairesi|2019/101|2020/201"]);
    expect.soft(ayikla("Yargıtay 11. HD 2019/101 E., 2020/201 K.; İstanbul BAM 13. HD 2019/100 E., 2020/200 K.")).toEqual(["Y|11. Hukuk Dairesi|2019/101|2020/201"]);
  });

  test("numarası daireden önce yazılan karar o daireye bağlanır; listede daireler kaymaz (I-5)", () => {
    const uc = ["Y|9. Hukuk Dairesi|2019/1234|2020/567", "Y|22. Hukuk Dairesi|2018/11|2019/22", "Y|7. Hukuk Dairesi|2017/33|2018/44"];
    for (const m of [
      "1. 2019/1234 E., 2020/567 K. (Yargıtay 9. HD)\n2. 2018/11 E., 2019/22 K. (Yargıtay 22. HD)\n3. 2017/33 E., 2018/44 K. (Yargıtay 7. HD)",
      "2019/1234 E., 2020/567 K. (Yargıtay 9. HD), 2018/11 E., 2019/22 K. (Yargıtay 22. HD) ve 2017/33 E., 2018/44 K. (Yargıtay 7. HD)",
      "2019/1234 E., 2020/567 K. sayılı Yargıtay 9. HD kararı ile 2018/11 E., 2019/22 K. sayılı Yargıtay 22. HD kararı ve 2017/33 E., 2018/44 K. sayılı Yargıtay 7. HD ilamı",
      "- E. 2019/1234, K. 2020/567 — Yargıtay 9. HD\n- E. 2018/11, K. 2019/22 — Yargıtay 22. HD\n- E. 2017/33, K. 2018/44 — Yargıtay 7. HD",
      "E. 2019/1234, K. 2020/567, Yargıtay 9. HD; E. 2018/11, K. 2019/22, Yargıtay 22. HD; E. 2017/33, K. 2018/44, Yargıtay 7. HD.",
    ]) {
      expect(ayikla(m), m).toEqual(uc);
      expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(0);
    }
    expect(ayikla("Yargıtay 9. HD kararı ile 2018/11 E., 2019/22 K. sayılı Yargıtay 22. HD kararı")).toEqual([uc[1]]);
    expect(ayikla("Mahkemece 2018/11 E., 2019/22 K. sayılı Yargıtay 22. HD kararına uyulmuştur")).toEqual([uc[1]]);
    expect(ayikla("2019/1234 E., 2020/567 K. ve 2018/11 E., 2019/22 K. sayılı Yargıtay 9. HD kararları")).toEqual([uc[0], "Y|9. Hukuk Dairesi|2018/11|2019/22"]);
    expect(ayikla("2019/12 E., 2020/34 K. sayılı Danıştay 6. Daire kararı")).toEqual(["D|6. Daire|2019/12|2020/34"]);
    expect(ayikla("12.03.2020 tarihli ve 2019/1234 E., 2020/567 K. sayılı Yargıtay 9. HD kararı")).toEqual([`${uc[0]!}|2020-03-12`]);
    expect(ayikla("2019/1234 E., 2020/567 K. sayılı ve 12.03.2020 tarihli Yargıtay 9. HD kararı")).toEqual([`${uc[0]!}|2020-03-12`]);
    expect(ayikla("2019/1234 E., 2020/567 K. (Yargıtay 9. HD, 12.03.2020)")).toEqual([`${uc[0]!}|2020-03-12`]);
  });

  test("numaradan sonra gelen daire, sahibi belli numarayı çalmaz (I-5)", () => {
    tablo([
      ["Yargıtay 9. HD 2019/12 E., 2020/34 K., Yargıtay 22. HD 2018/11 E., 2019/22 K.", ["Y|9. Hukuk Dairesi|2019/12|2020/34", "Y|22. Hukuk Dairesi|2018/11|2019/22"]],
      ["Yargıtay 9. HD 2019/12 E., 2020/34 K. (Yargıtay 22. HD 2018/11 E., 2019/22 K. aynı yönde)", ["Y|9. Hukuk Dairesi|2019/12|2020/34", "Y|22. Hukuk Dairesi|2018/11|2019/22"]],
      ["Yargıtay 9. HD'nin 2019/12 E., 2020/34 K. sayılı Yargıtay 22. HD'nin 2018/11 E., 2019/22 K. sayılı kararları", ["Y|9. Hukuk Dairesi|2019/12|2020/34", "Y|22. Hukuk Dairesi|2018/11|2019/22"]],
      // Önündeki sahipsiz numara, ardına kendi numarası bitişik yazılmış dairenin değildir
      ["Dosya 2017/1587 E., 2019/3925 K. , Yargıtay 6. Hukuk Dairesinin 16.10.2024 tarih ve 2024/2828 E., 2024/3457 K. sayılı kararı", ["Y|6. Hukuk Dairesi|2024/2828|2024/3457|2024-10-16"]],
      ["Dosya 2017/1587 E., 2019/3925 K., Yargıtay 6. HD 2024/2828 E., 2024/3457 K.", ["Y|6. Hukuk Dairesi|2024/2828|2024/3457"]],
      ["Yargıtay 11. HD'nin 2023/5228 Esas, 2023/6468 Karar sayılı BAM Daire kararları arasındaki uyuşmazlığa ilişkin kararı", ["Y|11. Hukuk Dairesi|2023/5228|2023/6468"]],
    ]);
    // Hangi numaranın hangi daireye ait olduğu anlaşılmıyorsa hiçbiri yazılmaz
    expect(ayikla("E. 2019/1234, K. 2020/567, Yargıtay 9. HD, E. 2018/11, K. 2019/22, Yargıtay 22. HD kararları")).toEqual([]);
    for (const m of [
      "Ankara 5. ATM 2019/1234 E., 2020/567 K. (Yargıtay 11. HD)", "Ankara 5. Asliye Ticaret Mahkemesi, 2019/1234 E., 2020/567 K. (Yargıtay 11. HD kararıyla bozulmuştur)", "Dayanak: 2019/1234 E., 2020/567 K. (Yargıtay 9. HD kararıyla bozulan)",
      "Yargıtay 3. HD kararı ve 2019/1234 E., 2020/567 K. sayılı yerel mahkeme kararı", "Yargıtay 3. HD'nin emsal kararı ile 2019/1234 E., 2020/567 K. sayılı ATM kararı", "Yargıtay HGK 14.2.1951 tarihli kararı ile 1990/4 E., 1991/13 K. sayılı Yargıtay İçtihadı Birleştirme Kararı",
    ]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(2);
    }
  });

  test("daireyle numara arasında kararın kendisini niteleyen söz bulunabilir (I-4)", () => {
    const y = ["Y|9. Hukuk Dairesi|2019/12|2020/34"];
    for (const ara of [
      "'nin", " Başkanlığı", " Başkanlığı'nın emsal nitelikteki", " tarafından verilen", "'nin benzer bir uyuşmazlıkta vermiş olduğu", "'nin konuya ilişkin", "'nin kıdem tazminatının hesabına ilişkin", "'nin İş Kanunu'nun 18. maddesine ilişkin", "'nin TBK m. 49'a dair",
      "'nin istikrar kazanmış uygulamasına göre", "'nin yerleşik içtihatları da bu yöndedir (örn.", ", fazla mesainin tanıkla ispatlanabileceğini kabul etmektedir (", " bu konuda", "'nin son kararı olan", "'nin bozma ilamında (", "'nin bozmaya ilişkin", "'nin oybirliğiyle verdiği",
      "'nin ilk derece mahkemesi sıfatıyla verdiği", "'nin, Dairemizce de benimsenen", " da aynı görüştedir:", "'nin temyiz incelemesi sonucunda verdiği", "'nin emsal kararlarına (örn.",
    ]) expect(ayikla(`Yargıtay 9. HD${ara} 2019/12 E., 2020/34 K. sayılı`).filter((x) => x.startsWith("Y")), ara).toEqual(y);
    expect(ayikla("Yargıtay 9. HD'nin benzer bir uyuşmazlığa ait 11.01.2020 tarihli ve 2019/12 E., 2020/34 K. sayılı ilâmı")).toEqual([`${y[0]}|2020-01-11`]);
    expect(ayikla("Danıştay 13. Dairesinin dava konusu Kurul kararının iptaline ilişkin 13/11/2013 günlü, E:2012/2492, K:2013/3002 sayılı kararı")).toEqual(["D|13. Daire|2012/2492|2013/3002|2013-11-13"]);
    expect(ayikla("Danıştay 10. Dairesinin temyize konu 12.03.2020 tarih ve E:2019/12, K:2020/34 sayılı kararı")).toEqual(["D|10. Daire|2019/12|2020/34|2020-03-12"]);
  });

  test("karışık sıralı listede dairesi sonradan ayraçla ya da çizgiyle yazılan karar öndeki daireye gitmez (tur 3)", () => {
    const iki = ["Y|4. Ceza Dairesi|2015/100|2016/200", "Y|9. Hukuk Dairesi|2015/101|2016/201"];
    tablo([
      ["Yargıtay 4. CD 2015/100 E., 2016/200 K.; 2015/101 E., 2016/201 K. (Yargıtay 9. HD)", iki],
      ["Yargıtay 4. CD 2015/100 E., 2016/200 K., 2015/101 E., 2016/201 K. (Yargıtay 9. HD)", iki],
      ["Yargıtay 4. CD 2015/100 E., 2016/200 K.; 2015/101 E., 2016/201 K. – Yargıtay 9. HD", iki],
      ["Yargıtay 4. CD 2015/100 E., 2016/200 K.; 2015/101 E., 2016/201 K. sayılı Yargıtay 9. HD kararı", iki],
      // Kendi numarası olan daire öncekini almaz; ayraçtaki daire de, hemen önündeki kararın kendi dairesi varken almaz
      ["Yargıtay 4. CD 2015/100 E., 2016/200 K.; 2015/101 E., 2016/201 K. – Yargıtay 9. HD, 2017/1 E., 2018/2 K.", [iki[0]!, "Y|4. Ceza Dairesi|2015/101|2016/201", "Y|9. Hukuk Dairesi|2017/1|2018/2"]],
      ["Yargıtay 4. CD 2015/100 E., 2016/200 K. (Yargıtay 9. HD)", [iki[0]!]],
      ["Yargıtay 4. CD 2015/100 E., 2016/200 K.; 2015/101 E., 2016/201 K.", [iki[0]!, "Y|4. Ceza Dairesi|2015/101|2016/201"]],
    ]);
  });

  test("kısaltma noktası cümle sonu sanılmaz: E., K., T., HD., HGK., örn.", () => {
    tablo([
      ["(HGK. 14.07.2010 gün ve 2010/19-376 E, 2010/397 K)", ["Y|Hukuk Genel Kurulu|2010/376|2010/397|2010-07-14"]],
      ["Yargıtay 3. H.D nin emsal kararlarına (örn. 2016/11060 E-2017/967 K) göre", ["Y|3. Hukuk Dairesi|2016/11060|2017/967"]],
      ["Y.HGK.nun 06.10.2004 T. 2004/7-411 E. 2004/477 K.", ["Y|Hukuk Genel Kurulu|2004/411|2004/477|2004-10-06"]],
    ]);
  });

  test("satır satır künye (içtihat bankası kopyası) okunur", () => {
    expect(ayikla("T.C.\nYARGITAY\n9. HUKUK DAİRESİ\nE. 2020/1\nK. 2021/2\nT. 12.3.2021")).toEqual(["Y|9. Hukuk Dairesi|2020/1|2021/2|2021-03-12"]);
    expect(ayikla("Yargıtay 12. Ceza Dairesi\r\nEsas No: 2021/6946\r\nKarar No: 2025/8666")).toEqual([CD12]);
  });

  test("ayıklanan her karar atfı şemaya uyar; tüketilen numaralar olası atıf sayılmaz", () => {
    const m = "Yargıtay HGK 2017/11-10 E., 2019/331 K.; aynı 2017/11-10 sayılı dosya; YHGK E. 2008/8-819, K. 2008/800 ve Yargıtay 3. HD, 2025/6564-2026/4478 sayılı kararı";
    const r = atiflariAyiklaDetay(m);
    expect(r.atiflar).toHaveLength(3);
    for (const a of r.atiflar) expect(Atif.safeParse(a).success, JSON.stringify(a)).toBe(true);
    expect(r.ayiklanamayanNumara).toBe(0);
    // AYM başvuru numarası ve tanınmayan biçimler sayılmaya devam eder
    expect(atiflariAyiklaDetay("AYM, B. No: 2018/1234").ayiklanamayanNumara).toBe(1);
    expect(atiflariAyiklaDetay("YHGK 2004/11-257-212 sayılı kararı").ayiklanamayanNumara).toBe(1);
  });
});

describe("satır sonu (E6)", () => {
  test("cümle içindeki tek satır sonu atfı bölmez; boş satır, liste imi ve cümle sonu böler", () => {
    expect(ayikla("6098 sayılı Türk Borçlar\nKanunu'nun 347.\nmaddesi")).toEqual(["6098:347"]);
    expect(ayikla("TBK\nm. 347")).toEqual(["6098:347"]);
    expect(ayikla("6098 sayılı TBK'nın\r\n347. maddesi")).toEqual(["6098:347"]);
    for (const m of ["6098 sayılı Türk Borçlar Kanunu\n\n5. madde", "- 6098 sayılı Türk Borçlar Kanunu\n- madde 5", "Karar TBK uyarınca verildi.\nMadde 5 incelendi"]) expect(ayikla(m), m).toEqual([]);
  });
});

describe("inceleme bozmalarının gösterdiği, testi olmayan korumalar (E6, M-17)", () => {
  test("yanlış atfı önleyenler: karar", () => {
    // BAM ve BİM numaranın sahibidir: ayraçla kapanan yüksek mahkeme dairesi onu almaz
    for (const m of ["İstanbul BAM 2019/12 E., 2020/34 K. (Yargıtay 11. HD)", "Ankara BİM 2019/12 E., 2020/34 K. (Danıştay 6. Daire)", "Yargıtay 11. HD'nin bozması üzerine İstanbul BAM'ın 2019/12 E., 2020/34 K."]) {
      expect(ayikla(m), m).toEqual([]);
      expect(atiflariAyiklaDetay(m).ayiklanamayanNumara, m).toBe(2);
    }
    // uzaklık sınırları: daireyle esas arası 80, esasla karar arası 40 karakter
    const soz = "'nin yerleşik ve istikrar kazanmış içtihatları ile benzer nitelikteki";
    expect(ayikla(`Yargıtay 9. HD${soz} 2019/1 E., 2020/2 K.`)).toEqual(["Y|9. Hukuk Dairesi|2019/1|2020/2"]);
    expect(ayikla(`Yargıtay 9. HD${soz} emsal kararları uyarınca verilen 2019/1 E., 2020/2 K.`)).toEqual([]);
    expect(ayikla("Yargıtay 9. HD 2019/1 E. sayılı dosyayla birleşen dosyada verilen 2020/2 K. sayılı karar")).toEqual([]);
    for (const m of [
      "Askerî Yargıtay 3. Ceza Dairesi 2010/12 E., 2010/34 K.",
      "Yargıtay 9. HD kararı. 2019/1 E., 2020/2 K. sayılı dosya", // cümle bitti
      "Yargıtay 9. HD'nin ilamı ve 2019/1 E., 2020/2 K. sayılı karar", // "ve"den sonrası başka bir dosya
      "2017/11-10 E., 2019/5 K. sayılı Yargıtay 9. HD kararı", // ortadaki daire yalnız Genel Kurul numarasında olur
      "Yargıtay 9. HD 2019/1-2020/123-4 sayılı dosya",
    ]) expect(ayikla(m), m).toEqual([]);
  });

  test("yanlış atfı önleyenler: kanun", () => {
    tablo([
      ["TBK'nın 5 önemli yeniliği", []],
      ["TMK uyarınca 7155 sayılı Kanun ile eklenen 5/A maddesi", []], // eklenen madde TTK'nındır; TMK yalnız anılıyor
      ["Türk Medeni Kanunu'nun Yürürlüğü ve Uygulama Şekli Hakkında Kanun ile getirilen 10. maddesi", []], // 4722
      ["Yönetmelik madde 5, 6698 sayılı Kanun", []],
      ["TOPLAM 18 AY M. 5", []],
      ["Türk Borçlar Kanunu (2011) m. 5", ["6098:5"]],
      ["4734 sayılı Kanun'un idari şartnamenin 5. maddesi", []],
      ["4734 sayılı Kanun'un idari şartnamede yer alan 5. maddesi", []],
      ["743 sayılı MK uygulanır. EMK m. 5", []], // iki harfli kısaltmanın önündeki büyük E "eski" değildir
      ["6762 sayılı eTTK m. 20 uygulanır. TTK m. 18 de öyledir.", ["6762:20", "6102:18"]], // "eTTK" tanımı yalın "TTK"ye geçmez
      ["15.237 sayılı Türk Ceza Kanunu m. 5", ["237:5"]], // binlik ayraç tek rakamdan sonra gelir ("5.237"); burada 15 liste numarasıdır
      ["375 sayılı Kanun Hükmünde Kararnamenin Kabulüne Dair Kanun m. 5", []], // 375 kararnamenindir
      ["125 sayılı işlem uyarınca Türk Borçlar Kanunu m. 5", ["6098:5"]],
      ["TMK'nın mehazı olan ZGB'nin 2. maddesi", []],
      ["KVKK'nın Uygulama Yönetmeliğinin 7499 sayılı Kanun ile değişik 6. maddesi", []],
    ]);
    expect(ayikla("TCK'nın 86/1 ve 3-e maddeleri")).toEqual(["5237:86"]);
    expect(isaretli("TCK'nın 86/1 ve 3-e maddeleri")).toEqual(["5237:86"]);
    expect(ayikla("KVKK m. 5/1 2. fıkra")).toEqual(["6698:5/2"]);
    expect(atiflariAyiklaDetay("Anayasa Mahkemesi kararının 5. maddesi").cozulemeyenKanunMaddesi).toBe(0); // mahkemenin adı Anayasa'yı anmaz
  });

  test("harften sonra noktayla yazılmış cümle ve fıkra okunur; eğik çizgiyle ayrılmış maddeler sayılır", () => {
    tablo([
      ["HMK m. 266/c.2 ve m. 279/f.4 hükmü", ["6100:266", "6100:279/4"]],
      ["6100 sayılı HMK'nın 266/c.2 hükmü uyarınca", ["6100:266"]],
      ["6325 sayılı Kanunun m. 18/A.2 maddesi gereğince", ["6325:18/A/2"]],
      ["HMK 266/278/281 maddeleri uyarınca", []], // hangisinin madde, hangisinin fıkra olduğu yazımdan anlaşılmıyor
      ["HMK'nın 266/278/281. maddeleri", []],
    ]);
    expect(atiflariAyiklaDetay("HMK 266/278/281 maddeleri uyarınca").cozulemeyenKanunMaddesi).toBe(1);
    expect(atiflariAyiklaDetay("HMK'nın 266/278/281. maddeleri").cozulemeyenKanunMaddesi).toBe(1);
  });

  test("yüzüncü atıftan sonrakinin işareti dönmez", () => {
    const r = atiflariAyiklaDetay(`${Array.from({ length: 100 }, (_, i) => `TBK m. ${i + 1}.`).join("\n")}\nTBK'nın 101. maddesinin ikinci fıkrası`);
    expect([r.atiflar.length, r.atifTavaniAsildi, r.gecersizFikra.size, r.zincirdenGelen.size]).toEqual([100, true, 0, 0]);
  });

  test("doğru atfı, tarihi ve sayacı koruyanlar", () => {
    tablo([
      ["6099 sayılı Tebligat Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun m. 5", ["6099:5"]], // "Tebligat" tebliğ değildir
      ["TMK'nın kanuni mirasçılara ilişkin 495. maddesi", ["4721:495"]],
      ["HMK'nın değişik 353. maddesi", ["6100:353"]],
      ["CMK 694 sayılı KHK ile değişik 100. maddesi", ["5271:100"]],
      ["Türk Borçlar Kanunu 49 ve TMK'nın 2. maddesi", ["6098:49", "4721:2"]],
    ]);
    expect(atiflariAyiklaDetay("KVKK gereği “Sözleşmenin feshi” başlıklı 5. maddesi").cozulemeyenKanunMaddesi).toBe(1); // tırnaktaki "sözleşme" maddenin sahibi değil, konusudur
    expect(ayikla("6100 sayılı HMK'nın “Kanunun zaman bakımından uygulanması” başlıklı 448. maddesi")).toEqual(["6100:448"]);
    expect(ayikla("Yargıtay 9. HD 2019/12 E., 2020/34 K. ve Yargıtay 9. HD, 05.02.2020 T., 2019/12 E., 2020/34 K.")).toEqual(["Y|9. Hukuk Dairesi|2019/12|2020/34|2020-02-05"]);
    expect(ayikla("Ankara 5. ATM'nin kararı kaldırıldı. 2019/1 E., 2020/2 K. (Yargıtay 11. HD)")).toEqual(["Y|11. Hukuk Dairesi|2019/1|2020/2"]); // ATM önceki cümlede
    expect(ayikla("2017/11-10 E., 2019/5 K. sayılı Yargıtay HGK kararı")).toEqual(["Y|Hukuk Genel Kurulu|2017/10|2019/5"]);
    expect(atiflariAyiklaDetay("Yargıtay HGK 2017/11-10 E., 2019/5 K. ve 2017/10 sayılı dosya").ayiklanamayanNumara).toBe(0);
  });
});

describe("ajan yazımları: görülmeyen atıf sayaca girer, yanlış kanuna ya da daireye yazılmaz (E6, tur 2)", () => {
  const sayilar = (m: string): [number, number] => {
    const r = atiflariAyiklaDetay(m);
    return [r.ayiklanamayanNumara, r.cozulemeyenKanunMaddesi];
  };

  test("kısaltmayla madde arasında noktalama, § ya da art.", () => {
    tablo([
      ["(HMK-140/3) ve (HMK/222)", ["6100:140/3", "6100:222"]],
      ["HMK-331/3 fıkrası, HMK-74. madde uyarınca", ["6100:331/3", "6100:74"]],
      ["İİK'nun (305/1-e), teminat şartı", ["2004:305/1"]],
      ["TBK: 49, 50", ["6098:49", "6098:50"]],
      ["TBK (49), TBK - 50", ["6098:49", "6098:50"]],
      ["KVKK § 5 ve TBK art. 49/1", ["6698:5", "6098:49/1"]],
      ["Türk Borçlar Kanunu § 49", ["6098:49"]],
      ["TBK/TMK 2", ["4721:2"]],
      // sayı madde değil
      ["KVKK-5.pdf ve TCK 5.docx", []],
      ["KVKK: 5 temel ilke, KVKK (5 kişi), KVKK-2024, TBK/6098, KVKK: 3 yıl", []],
      ["KVKK 12:30'da, KVKK 7/24 destek", []],
    ]);
    // Bağlanmaz, sayılır: açık adın ardındaki sayı; ayraçtan sonraki tek haneli sayı (sıra numarası da olabilir)
    for (const [m, n] of [["Türk Borçlar Kanunu: 49, 50", 2], ["TMK (2)", 1], ["KVKK (1) açık rıza, (2) sözleşme", 1]] as const) {
      expect(ayikla(m), m).toEqual([]);
      expect(sayilar(m), m).toEqual([0, n]);
    }
    expect(sayilar("KVKK: 1) açık rıza 2) sözleşme")).toEqual([0, 0]);
  });

  test("tablo satırları", () => {
    tablo([
      ["| TBK | m. 49, 50 |", ["6098:49", "6098:50"]],
      ["<table><tr><th>Kanun</th>\n<th>Madde</th></tr>\n<tr><td>TBK</td>\n<td>49</td></tr>\n<tr><td>TMK</td>\n  <td>m. 2</td></tr></table>", ["6098:49", "4721:2"]],
      ["| Kanun | Madde |\n|---|---|\n| TBK | 49 |\n| 4721 sayılı Türk Medeni Kanunu | 166/1, 174 |\n| Kişisel Verilerin Korunması Kanunu | 5 | açık rıza |", ["6098:49", "4721:166/1", "4721:174", "6698:5"]],
      ["| Kanun | Atıf sayısı |\n|---|---|\n| TBK | 49 |", []],
      ["Aşağıda madde sayıları vardır.\n\n| Kanun | Adet |\n|---|---|\n| TBK | 49 |", []],
      ["| Kanun | Madde |\n|---|---|\n| TBK | 49 haksız fiil |", ["6098:49"]],
      ["<tr><th>Kanun</th><th>Madde</th></tr><tr><td>TBK</td>\n<td align=\"left\">49</td></tr>", ["6098:49"]],
      ["<tr><td>m. 5</td><td>KVKK</td></tr><tr><td>m. 49</td><td>TBK</td></tr>", ["6698:5", "6098:49"]],
      ["| Yargıtay 9. HD | 2015/1234 | 2016/5678 | 12.03.2016 |", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678|2016-03-12"]],
      ["| Yargıtay 9. HD | 12.03.2016 | 2015/1234 | 2016/5678 |", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678|2016-03-12"]],
      ["| Yargıtay 9. HD | 2015/1234 E. | 2016/5678 K. |", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678"]],
      ["| Danıştay 6. Daire | E. 2015/1234 | K. 2016/5678 |", ["D|6. Daire|2015/1234|2016/5678"]],
      ["| Yargıtay 9. HD | 2015/1 | 2016/2 | 2017/3 |", []], // hangisinin esas, hangisinin karar olduğu belli değil
      ["| Yargıtay 9. HD | kıdem tazminatı | 2015/1234 | 2016/5678 |", []],
    ]);
    expect(sayilar("| Kanun | Atıf sayısı |\n|---|---|\n| TBK | 49 |")).toEqual([0, 1]);
    expect(sayilar("| Yargıtay 9. HD | kıdem tazminatı | 2015/1234 | 2016/5678 |")).toEqual([2, 0]);
  });

  test("kanunu bilinmeyen kısaltmanın çıplak maddesi ve yılı yazılmamış karar numarası sayılır", () => {
    for (const [m, beklenen] of [
      ["BK 41 ve MK 2'ye aykırı", [0, 2]],
      ["(HUAK 18/1. md.) ve HUAK 15/1", [0, 2]],
      ["Yargıtay 9. HD. 12.3.1996, 22567/5678", [1, 0]],
      ["CGK'nın 06.03.2007 gün ve 31/56 sayılı kararı", [1, 0]],
      ["HGK'nın 23.6.2004 tarih ve 13/291-370 sayılı kararı", [1, 0]],
      // numara değil
      ["Yargıtay 9. HD 12.03.2016 tarihinde 3/2 oyla karar verdi", [0, 0]],
      ["Yargıtay 9. HD, 12.03.1996, 31/12/1996", [0, 0]],
      ["Yargıtay 9. HD, 12.3.1996, 1996/567", [1, 0]], // yıllı numara bir kez sayılır
      ["Ankara 5. İş Mahkemesi'nin 12.3.1996 tarih ve 567/890 sayılı kararı", [0, 0]],
      ["ATK 2. İhtisas Kurulu, HSK 1. Dairesi, UŞAK 1. Ağır Ceza", [0, 0]],
      ["Tebliğin EK-3/C-2 ve EK 3/C listesi, YARGITAY 5/1, DANIŞTAY 6/1", [0, 0]],
      ["TBK uyarınca A-5. maddesi geçersizdir", [0, 0]],
    ] as const) {
      expect(ayikla(m), m).toEqual([]);
      expect(sayilar(m), m).toEqual(beklenen);
    }
    // Metin kısaltmayı tanımlıyorsa çıplak madde de okunur
    tablo([
      ["818 sayılı BK uygulanır. BK 41 ve BK 49/1", ["818:41", "818:49/1"]],
      ["2918 sayılı KTK uygulanır (KTK 85/1)", ["2918:85/1"]],
      ["2918 sayılı KTK 85/1 ve 91", ["2918:85/1", "2918:91"]],
    ]);
  });

  test("iki dairenin ortak «kararları»ndaki numara ikisine de yazılmaz", () => {
    for (const m of ["Yargıtay 9. HD ve 22. HD kararları: 2015/1 E., 2016/2 K.; 2017/3 E., 2018/4 K.", "Yargıtay 9. HD'nin ve 22. HD'nin 2015/1 E., 2016/2 K.; 2017/3 E., 2018/4 K. sayılı kararları", "HGK ile Yargıtay 9. HD'nin 2015/1 E., 2016/2 K.; 2017/3 E., 2018/4 K."]) {
      expect(ayikla(m), m).toEqual([]);
      expect(sayilar(m), m).toEqual([4, 0]);
    }
    expect(ayikla("Yargıtay 9. HD 2015/1 E., 2016/2 K. ve 22. HD 2017/3 E., 2018/4 K.")).toEqual(["Y|9. Hukuk Dairesi|2015/1|2016/2", "Y|22. Hukuk Dairesi|2017/3|2018/4"]);
    expect(ayikla("Ankara 5. İş Mahkemesi ve Yargıtay 9. HD 2015/1 E., 2016/2 K.")).toEqual(["Y|9. Hukuk Dairesi|2015/1|2016/2"]);
  });

  test("sonradan yapılan tanımdan gelen numara işaretlenir; numaralı yabancı kanun Türk kanunu değildir", () => {
    const isaretliler = (m: string): string[] => {
      const r = atiflariAyiklaDetay(m);
      return r.atiflar.flatMap((a) => (r.tanimdanGelen.has(atifAnahtari(a)) ? [kisa(a)] : []));
    };
    expect(ayikla("TMK m. 5 ve 3713 sayılı TMK m. 7")).toEqual(["3713:5", "3713:7"]);
    expect(isaretliler("TMK m. 5 ve 3713 sayılı TMK m. 7")).toEqual(["3713:5"]); // 4721 de olabilir: çağıran "yok" demez
    expect(isaretliler("3713 sayılı TMK m. 7 ve TMK m. 5")).toEqual([]);
    tablo([
      ["Rusya Federasyonu'nun 197 sayılı İş Kanunu'nun 81. maddesi", []],
      ["197 sayılı Rusya Federasyonu İş Kanunu'nun 81. maddesi", []],
      ["Kazakistan Cumhuriyeti'nin 414 sayılı İş Kanunu m. 5", []],
      ["Türkiye Cumhuriyeti ile Azerbaycan Cumhuriyeti Arasında 5000 sayılı Kanun m. 5", ["5000:5"]],
    ]);
    expect(sayilar("Rusya Federasyonu'nun 197 sayılı İş Kanunu'nun 81. maddesi")).toEqual([0, 1]);
  });
});

describe("yazım taraması: her yazım ya atıf olur ya sayaca girer (E6, tur 2)", () => {
  const sayac = (m: string): number => atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi;

  test("uzun çizgi, bölünmez tire, ok ve görünmez karakter atfı bölmez", () => {
    tablo([
      ["TBK — m. 49, 50 — haksız fiil", ["6098:49", "6098:50"]],
      ["TBK m. 49\u201151, TMK \u2192 m. 2, KVKK\u200B m. 5", ["6098:49", "6098:51", "4721:2", "6698:5"]],
      ["**Yargıtay 9. HD** — E. 2015/1234, K. 2016/5678, T. 12.03.2016", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678|2016-03-12"]],
      ["Yargıtay 9. HD, 12.03.2016 — 2015/1234 — 2016/5678", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678|2016-03-12"]],
      ["Yargıtay 9. HD [2015/1234 E., 2016/5678 K.]", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678"]],
      ["Yargıtay 9. HD (12.03.2016) E. 2015/1234, K. 2016/5678", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678|2016-03-12"]],
    ]);
  });

  test("iki atfı ayıran boşluklu eğik çizgi, sonraki kanunun numarasını maddenin fıkrası yapmaz", () => {
    const m = "6098 sayılı Kanun m. 49 / 4721 sayılı Kanun m. 23 / 6698 s. K. m. 5";
    tablo([
      [m, ["6098:49", "4721:23", "6698:5"]],
      ["TBK 49 / 6698 sayılı KVKK 5", ["6098:49", "6698:5"]],
    ]);
    expect(isaretli(m)).toEqual([]);
    expect(atiflariAyiklaDetay("9. HD'nin 2019 / 4721 sayılı kararı").ayiklanamayanNumara).toBe(1); // yıldan sonraki sıra numarasıdır
  });

  test("§ ve art. kanunun yanında madde işaretidir; AİHM ve AYM kararının paragraf numarası değildir", () => {
    tablo([
      ["TBK (§ 49), KVKK, § 5 ve TMK – art. 2/1, HMK art 190", ["6098:49", "6698:5", "4721:2/1", "6100:190"]],
      ["TBK § 49, § 50 ve §§ 56, 58; TMK (4721) § 2", ["6098:49", "6098:50", "6098:56", "6098:58", "4721:2"]],
      ["Anayasa m. 36 (B. No: 2013/1115, 05/12/2013, § 43) ve Anayasa'nın 36. maddesi (No: 21794/93, 07/08/1996, §§ 25, 26)", ["2709:36"]],
      ["Anayasa m. 36 § 1", ["2709:36"]],
    ]);
    expect(sayac("Anayasa'nın 36. maddesi kapsamında (B. No: 2013/1115, 05/12/2013, § 43)")).toBe(0);
  });

  test("rakamdan sonra gelen «§»ün hemen ardında kanun yazıyorsa hiçbir kanuna bağlanmaz ama sayılır; sonraki madde de o kanuna yazılmaz (I-3)", () => {
    const satirlar: [string, string[], number][] = [
      ["HMK m. 190; § 5 KVKK\n§ 49 (TBK) uyarınca", ["6100:190"], 2], // "§ 5" görülmezse KVKK, "§ 49"un önündeki kanun sanılır
      ["HMK m. 190, § 5 KVKK. m. 49 TBK", ["6100:190"], 2],
      ["HMK 190 § 5 KVKK\n§ 49 (TBK)", ["6100:190"], 2],
      ["KVKK m. 5, § 49 TBK", ["6698:5"], 1],
      ["KVKK m. 5; § 49 (6098 sayılı Kanun)", ["6698:5"], 1],
      ["B. No: 2013/1115, 5/12/2013, § 43 Anayasa ihlali iddiası", [], 1], // karar paragrafı da olabilir: bağlanmaz
      // ardında kanun yok ya da kanun kendi maddesine tamlayan
      ["Anayasa m. 36, § 1", ["2709:36"], 0],
      ["(B. No: 2013/1115, 5/12/2013, § 43) Anayasa m. 13", ["2709:13"], 0],
      ["B. No: 2013/1115, 5/12/2013, § 43 Anayasa'nın 13. maddesi", ["2709:13"], 0],
      ["Anayasa m. 36, § 1 ile TBK m. 49", ["2709:36", "6098:49"], 0],
      ["B. No: 2013/1115, 5/12/2013, § 43 kanun koyucunun takdiri", [], 0],
    ];
    for (const [metin, beklenen, sayi] of satirlar) {
      expect.soft(ayikla(metin), metin).toEqual(beklenen);
      expect.soft(sayac(metin), metin).toBe(sayi);
    }
  });

  test("«6098 sayılı K.nun», «6098 sy. K.», «Kanun No: 6098»", () => {
    tablo([
      ["6098 sayılı K.nun 49. maddesi", ["6098:49"]],
      ["6098 sayılı K. m. 49 ve 5187 sy. K. m. 11", ["6098:49", "5187:11"]],
      ["Kanun No: 6098, Madde: 49; Kanun No. 6100 m. 190; (Kanun Numarası: 5187) m. 11", ["6098:49", "6100:190", "5187:11"]],
      ["2918 sayılı K.T.K.nun 85. maddesi; 6100 sayılı K.M.K M.190/1; 5187 sayılı K.m.11", ["2918:85", "6100:190/1", "5187:11"]],
      ["mad. 49 TBK", ["6098:49"]],
      // karar numarası kanun değildir
      ["E. 2019/1, 125 sayılı K. m. 5", []],
      ["E. 2019/1, 2020 sayılı k. m. 5", []],
      ["Kanun No: 2019/45 m. 5", []],
    ]);
  });

  test("maddenin konusu birim sözüyle aynı kökten gelebilir: «KVKK m. 5 kişisel verilerin …», «HMK 313 sulh»", () => {
    tablo([
      ["KVKK m. 5 kişisel verilerin işlenme şartlarını düzenler", ["6698:5"]],
      ["HMK m. 109 kısmi dava; HMK m. 50 taraf ehliyeti; HMK m. 2 asliye hukuk mahkemelerinin görevi", ["6100:109", "6100:50", "6100:2"]],
      ["İş Kanunu m. 53 yıllık ücretli izin ve İş Kanunu m. 46 hafta tatili", ["4857:53", "4857:46"]],
      ["TCK m. 47 ağırlaştırılmış müebbet hapis ve CMK m. 34 kararların gerekçeli olması", ["5237:47", "5271:34"]],
      ["KVKK 5 kişisel verilerin işlenme şartları", ["6698:5"]],
      ["TMK 24 kişilik hakkına saldırı; TMK 28 Kişiliğin kazanılması", ["4721:24", "4721:28"]],
      ["HMK 109 kısmi dava; HMK 313 sulh; TTK 413 gündem; CMK 34 kararların gerekçeli olması", ["6100:109", "6100:313", "6102:413", "5271:34"]],
      ["HMK 50 taraf ehliyeti; TCK 47 ağırlaştırılmış müebbet hapis; HMK 1 hukuk davaları", ["6100:50", "5237:47", "6100:1"]],
      ["TMK 118 nişanlılık; TMK m. 118 nişanlılık; TTK 339 esas sözleşme; HMK 331 esastan sonuçlanmayan dava", ["4721:118", "6102:339", "6100:331"]],
      ["TBK 417 işçinin kişiliğinin korunması; TCK 31 yaş küçüklüğü; CMK 280 bölge adliye mahkemesinde inceleme; İYUK 54 kararın düzeltilmesi", ["6098:417", "5237:31", "5271:280", "2577:54"]],
      ["DMK 102 yıllık izin; TBK 421 hafta tatili; TCK 37 kişilerin iştiraki; DMK 187 yaşlılık aylığı; TMK 28 yaşayan kişi", ["657:102", "6098:421", "5237:37", "657:187", "4721:28"]],
      ["2575 sayılı Kanun m. 13 Dairelerin görevleri", ["2575:13"]],
      // sıra, birim ve numara yine madde değildir
      ["TBK 551 esas, TBK 315 s., TBK 45 e., TBK 67 k., TBK 12 tarih, TBK 25 %, TBK 3 ay içinde, TBK 6 aylık süre", []],
      ["KVKK 5 kişilik heyet, KVKK 5 kişinin başvurusu, İYUK 30 gün, TMK 2 taraflı", []],
      ["KVKK 50 işçi, TMK 18 yaş, TCK 17 bölge, KVKK 12 karar yayımladı, KVKK 5 kararını açıkladı, KVKK 5 Nisan'da toplandı", []],
      ["HMK 2. Asliye Hukuk Mahkemesi, HMK 1. Sulh Hukuk Mahkemesi, CMK 3. Ağır Ceza Mahkemesi", []],
      ["TMK 3. kısmı, TTK 6. kitabı, TCK 4. bölümü, TBK 5. baskı", []],
      ["HMK M.417 nolu düzenleme sahası, HMK M271 sayılı", []],
    ]);
    tablo([["KVKK m. 5, 6 kişisel verilerin işlenmesi", ["6698:5", "6698:6"]]]); // tur 4: sayı öncekini izliyor, ardındaki söz birim değil
  });

  test("işaretli maddenin ardındaki «fıkra 1 bent a» ve başlık maddeyi düşürmez", () => {
    tablo([
      ["6098 sayılı Türk Borçlar Kanunu\nMadde: 49\nFıkra: 1", ["6098:49/1"]],
      ["TBK madde 49 fıkra 1 bent a", ["6098:49/1"]],
      ["TCK m. 82/a kişiyi tasarlayarak, TBK m. 49-son cümle, İİK m. 257/son cümlesi", ["5237:82", "6098:49", "2004:257"]],
      ["TCK m. 82/a cümlesi, TBK m. 49-son fıkrası, TMK m. 28 f. 0 bent a", ["5237:82", "6098:49", "4721:28"]],
      ["KVKK m. 5/2 / m. 6/3 / md. 8", ["6698:5/2", "6698:6/3", "6698:8"]], // "/ m." yeni maddedir, m bendi değil
      ["TCK'nın 289/1, 1-son cümle, 50/1-a, 52. maddeleri uyarınca", ["5237:289", "5237:50/1", "5237:52"]], // "1-son cümle" 289'un fıkrasıdır
      ["İİK.nun m.308.fıkra 1 gereğince", ["2004:308/1"]],
      ["İş Kanunu m. 53 Yıllık ücretli izin; TMK madde 28 Kişiliğin kazanılması; TBK m. 1 Tarafların iradesi", ["4857:53", "4721:28", "6098:1"]],
      ["TMK m. 2. fıkrası", []],
      ["TMK madde 2 HD", []],
    ]);
    for (const [m, n] of [["İYUK 30 Gün içinde", 1], ["HMK md. 2. Asliye Hukuk Mahkemesi", 1], ["TBK md. 5 Mayıs 2020 tarihli", 1], ["TMK 3 kişi, 1 YIL 3 AY 15 GÜN, TMK 2 Fıkra", 0], ["Ay sonunda 5. madde uygulanır; Kanun No: 2019/45 teklifi", 0]] as const) {
      expect(ayikla(m), m).toEqual([]);
      expect(sayac(m), m).toBe(n);
    }
  });

  test("uzun listenin kalanı sessizce düşmez: 50 maddenin 50'si çıkar, 150 maddelik liste tavan uyarısı verir (tur 3)", () => {
    const dizi = (n: number): string => Array.from({ length: n }, (_, i) => i + 1).join(", ");
    for (const yaz of [(d: string) => `TBK m. ${d}`, (d: string) => `TBK ${d}`, (d: string) => `TBK'nın ${d}. maddeleri`, (d: string) => `m. ${d} TBK`, (d: string) => `HMK'nın ${d} ve TBK'nın 5. maddeleri`]) {
      const [elli, cok] = [50, 150].map((n) => atiflariAyiklaDetay(yaz(dizi(n))));
      expect.soft(elli!.atiflar.filter((a) => a.tur === "kanun" && (a.no === "6098" || a.no === "6100")).length, yaz("…")).toBeGreaterThanOrEqual(50);
      expect.soft([elli!.cozulemeyenKanunMaddesi, elli!.atifTavaniAsildi], yaz("…")).toEqual([0, false]);
      expect.soft([cok!.atiflar.length, cok!.atifTavaniAsildi], yaz("…")).toEqual([100, true]);
    }
    // hangi kanunun olduğu belli değilse hepsi sayılır
    expect.soft(atiflariAyiklaDetay(`KVKK sisteminde m. ${dizi(50)}, TBK hükümleri`).cozulemeyenKanunMaddesi).toBe(50);
  });

  test("listenin son sayısı sessizce düşmez", () => {
    tablo([
      ["TBK m. 117-126 arası; TBK m. 49 ila 51 haksız fiil", ["6098:117", "6098:126", "6098:49", "6098:51"]],
      ["TBK m. 146 - 161 arası, TBK m. 49-51 haksız fiili düzenler", ["6098:146", "6098:161", "6098:49", "6098:51"]],
      ["TBK m. 49, 50! TMK m. 2, 3? HMK m. 190, 191… devamı", ["6098:49", "6098:50", "4721:2", "4721:3", "6100:190", "6100:191"]],
      ["TBK m. 49 ve 12. HD kararı, TBK m. 50 ve 3 yıl", ["6098:49", "6098:50"]],
    ]);
    for (const [m, atif, n] of [["TBK 49, 50 düzenlemesi ve TBK m. 50", ["6098:49", "6098:50"], 0], ["TCK'nın 62, 51. TCK'nın 106. maddesi", ["5237:62", "5237:106"], 1], ["TCK m. 62, 765 TCK 102/4", ["5237:62", "765:102/4"], 0]] as const) {
      expect(ayikla(m), m).toEqual(atif);
      expect(sayac(m), m).toBe(n);
    }
  });

  test("noktalı virgül ve virgül kanunla maddesini ayırmaz; «m. 56» sonraki cümlede de sayılır", () => {
    tablo([
      ["1086 sayılı Hukuk Usulü Muhakemeleri Kanununun; 288 inci maddesinde", ["1086:288"]],
      ["TBK; 49/1 ve TMK [2/1]", ["6098:49/1", "4721:2/1"]],
      ["Türk Borçlar Kanunu (TBK)/49. md. ve 6098 S.K./50. maddesi", ["6098:49", "6098:50"]],
      ["Haksız fiil (bkz. TBK, 49) ve (TBK: 50)", ["6098:49", "6098:50"]],
      ["(TBK, 475/1) ve HMK, 25, 27, 190/1; SMK'nın, 29 ve 149/1-a hükümleri", ["6098:475/1", "6100:25", "6100:27", "6100:190/1", "6769:29", "6769:149/1"]],
      ["yargılama sonunda (Ay. m.141) ve Ay m. 36", ["2709:141", "2709:36"]],
      // numaralı listenin sıra numarası, başka kanunun numarası, süre
      ["1) 6361 sayılı Finansal Kiralama Kanunu, 2) 5464 sayılı Banka Kartları Kanunu, 3) TBK, 4) TMK", []],
      ["6183 sayılı Kanun, 506 ve 5510 sayılı Kanunlar", []],
      ["3 Ay. Madde 5", []],
    ]);
    for (const [m, atif, n] of [
      ["TBK m. 49 – haksız fiil; m. 56 – manevi tazminat", ["6098:49"], 1],
      ["6100 sayılı Kanun'un 307. maddesinde feragat tanımlanmış; feragat beyanı ise 309. maddesinde düzenlenmiştir", ["6100:307"], 1],
      ["Delil ispat aracıdır (CMK m. 217/2). Hukuka aykırı delil reddolunur (m. 206/2-a).", ["5271:217/2"], 1],
      ["KVKK uygulanır; 5. madde ayrıca gözetilir", [], 1],
      ["KTK'nın 48. maddesinde (Değişik: 24/5/2013 - 6487/19 md.) ceza düzenlenmiştir", ["2918:48"], 0], // 6487 değiştiren kanunun numarasıdır
      ["TBK:\n1. m. 49\n2. m. 56", ["6098:49", "6098:56"], 0],
      ["TBK Madde 49 – Haksız fiil\n- Madde 56 – Manevi tazminat\n- 58. madde", ["6098:49"], 2],
      ["TBK:\n- m. 49: haksız fiil\n- kişilik hakkı için m. 58", ["6098:49"], 1],
      ["Zarar TBK m. 49 uyarınca giderilir.\n\nMadde 6 – Süre", ["6098:49"], 0],
      ["Türk Borçlar Kanunu 49, 50 ve 51 düzenlemesi", [], 3],
      ["CMK m. 217 uygulanır. Sözleşmenin 5. maddesi de açıktır. Bu durumda 7. madde uygulanmaz.", ["5271:217"], 0], // kısaltılmış işaret yoksa cümle sınırı geçilmez
      ["1) 6361 sayılı Finansal Kiralama Kanunu, 2) 5464 sayılı Banka Kartları Kanunu, 3) TBK, 4) TMK", [], 0],
      ["6183 sayılı Kanun, 506 ve 5510 sayılı Kanunlar", [], 0],
    ] as const) {
      expect(ayikla(m), m).toEqual(atif);
      expect(sayac(m), m).toBe(n);
    }
  });

  test("kanun adı başlıkta, maddeleri altındaki listede", () => {
    const zincir = (m: string): string[] => [...atiflariAyiklaDetay(m).zincirdenGelen].map((k) => k.split("|").slice(1, 3).join(":"));
    const liste = "**6098 sayılı Türk Borçlar Kanunu**\n\n- m. 49: haksız fiil\n- m. 56: manevi tazminat\n* Madde 58 – kişilik hakkı\n\n### TMK:\n- m. 24\n- 25. madde";
    expect(ayikla(liste)).toEqual(["6098:49", "6098:56", "6098:58", "4721:24", "4721:25"]);
    expect(zincir(liste)).toEqual(["6098:56", "6098:58", "4721:25"]);
    tablo([
      ["TÜRK BORÇLAR KANUNU\n\nMadde 49 - Kusurlu ve hukuka aykırı bir fiille", ["6098:49"]],
      ["## 6098 sayılı TBK\n\nMadde 49 – Haksız fiil", ["6098:49"]],
      [`TBK:\n- m. 49: ${"uzun açıklama ".repeat(30)}\n- m. 56`, ["6098:49"]],
      ["2918 sayılı Karayolları Trafik Kanunu'nun;\n91/1. maddesinde", ["2918:91/1"]],
      ["Dayanak: TBK\n- m. 49\n- m. 56", ["6098:49", "6098:56"]],
      ["Olaya uygulanacak TBK:\n\nMadde 49 – Haksız fiil", ["6098:49"]],
      ["- TBK:\n  - m. 49\n  - m. 56\n- TMK\n  - m. 2", ["6098:49", "6098:56", "4721:2"]],
      ["<h3>6098 sayılı TBK</h3>\n<ul>\n<li>m. 49</li>\n<li>m. 56</li>\n</ul>", ["6098:49", "6098:56"]],
      // aynı düzeydeki liste maddesi, sözleşmenin kendi maddeleri
      ["- TBK\n- madde 5", []],
      ["Dayanak: 6098 sayılı Türk Borçlar Kanunu\n\nMADDE 5 – ÜCRET\nMADDE 6 – SÜRE", []],
      ["Uyuşmazlığa 6098 sayılı Türk Borçlar Kanunu uygulanır.\n\nMADDE 5 – ÜCRET\nMADDE 6 – SÜRE", []],
      ["Zarar TBK m. 49 uyarınca giderilir.\n\nMadde 6 – Süre", ["6098:49"]],
      ["MADDE 5 – TBK m. 49 uygulanır.\nMADDE 6 – Süre", ["6098:49"]],
    ]);
  });

  test("metrekare madde değildir", () => {
    expect(sayac("6831 sayılı Kanun'un 2/B maddesi uyarınca 500 m2 ve 1.250,40 m2 yüzölçümündeki taşınmaz, 30 m3 su")).toBe(0);
    expect(ayikla("TBK m2 ve TMK m 3")).toEqual(["6098:2", "4721:3"]);
  });
});

describe("satır sonunda ya da görünmez tireyle bölünmüş sözcük (E6, M-16)", () => {
  test("harf + tire + satır sonu + küçük harf ve sözcük içindeki «¬» birleşir", () => {
    tablo([
      ["Türk Borçlar Kanunu'nun 49. mad-\ndesi", ["6098:49"]],
      ["Türk Borçlar Ka-\r\n  nunu'nun 49. maddesi", ["6098:49"]],
      ["647 sayılı Yasa¬nın 4. mad¬desi ve 5237 sayılı Ka\u00ADnun'un 53. maddesi", ["647:4", "5237:53"]],
      ["Yargıtay 9. Hukuk Dai-\nresinin 2019/1 E., 2020/2 K. sayılı kararı", ["Y|9. Hukuk Dairesi|2019/1|2020/2"]],
      // liste imi ve büyük harfle başlayan satır birleşmez
      ["TBK m. 49 uygulanır\n- KVKK m. 5", ["6098:49", "6698:5"]],
    ]);
  });
});

describe("anonimleştirilmiş karar metni (E6, tur 2)", () => {
  test("kişi adı sanılıp silinmiş «inci» eki sıra eki olarak okunur", () => {
    tablo([
      ["5271 sayılı Kanun'un 298 ... maddesinin birinci fıkrası", ["5271:298"]],
      ["6100 sayılı Kanun'un 369 uncu maddesinin birinci fıkrası ile 370 ... ve 371 ... maddeleri", ["6100:369", "6100:370", "6100:371"]],
      ["5237 sayılı Kanun'un 58 ... maddesi ve 62 nci maddesi", ["5237:58", "5237:62"]],
      // öbür sayıların eki "nci", "üncü", "uncu", "ıncı"dır: orada silinen başka bir sözdür
      ["5237 sayılı Kanun'un 53 ... maddesi", []],
    ]);
  });
});

describe("biçim işaretleri: Markdown ve HTML (E6, I-3)", () => {
  test("vurgu, uzun çizgi, eğik çizgi ve tablo çizgisi kanunla maddeyi ayırmaz", () => {
    for (const m of [
      "**TBK** m. 49", "*TBK* m. 49", "***TBK*** m. 49", "__TBK__ m. 49", "_TBK_ m. 49", "`TBK` m. 49", "TBK **m. 49**", "**TBK m. 49**", "**6098 sayılı TBK**'nın 49. maddesi", "**6098** sayılı **Türk Borçlar Kanunu** **madde 49**",
      "TBK — m. 49", "TBK – Madde 49", "TBK / m. 49", "| TBK | m. 49 |", "| Kanun | Madde |\n|---|---|\n| TBK              | m. 49 |", "* **TBK** m. 49", "TBK’nın **49.** maddesi", "TBK'nın 49._maddesi",
    ]) expect(ayikla(m), m).toEqual(["6098:49"]);
    expect(ayikla("**Yargıtay 9. HD**, **2019/12 E.**, **2020/34 K.**")).toEqual(["Y|9. Hukuk Dairesi|2019/12|2020/34"]);
    expect(ayikla("**4857 sayılı İş Kanunu** m. 500 ve **TBK** m. 49 uyarınca")).toEqual(["4857:500", "6098:49"]);
    // Yıldızlı liste imi satır sınırı olarak kalır; vurgulu cümlenin sonu da cümle sonudur
    for (const m of ["* 6098 sayılı Türk Borçlar Kanunu\n* madde 5", "**Karar TBK uyarınca verildi.**\nMadde 5 incelendi"]) expect(ayikla(m), m).toEqual([]);
  });

  test("köprünün adresi ve dipnot imi atılır, adı kalır", () => {
    for (const m of [
      "[TBK](https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6098&MevzuatTur=1) m. 49", "[**TBK**](https://ornek.invalid/a_(b)) m. 49", "[TBK m. 49](tr://mevzuat/6098#m49)", '[TBK](https://ornek.invalid "Borçlar Kanunu") m. 49',
      "[TBK][1] m. 49", "TBK[^2] m. 49", "TBK [3] m. 49", "TBK'nın ([49. maddesi](https://ornek.invalid/49))",
    ]) expect(ayikla(m), m).toEqual(["6098:49"]);
    expect(ayikla("[Yargıtay 9. HD](https://ornek.invalid/x) 2019/12 E., 2020/34 K.")).toEqual(["Y|9. Hukuk Dairesi|2019/12|2020/34"]);
    // Adres değilse ayraç içeriği korunur
    for (const m of ["[TBK] (madde 49)", "[TBK](m.49)", "[TBK](md. 49)"]) expect(ayikla(m), m).toEqual(["6098:49"]);
    expect(ayikla("[TBK](49/1. maddesi)")).toEqual(["6098:49/1"]);
  });

  test("basit HTML okunur: satır içi etiket ve varlık atfı bölmez, blok etiketi böler, dipnot rakamı maddeye karışmaz", () => {
    for (const m of [
      "<b>TBK</b> m. 49", "<strong>TBK</strong>&nbsp;m.&nbsp;49", '<a href="https://ornek.invalid/6098">TBK</a> m. 49', "TBK&#39;nın 49. maddesi", "TBK&rsquo;nın 49. maddesi", "TBK&#10;m. 49", "T&uuml;rk Bor&ccedil;lar Kanunu m. 49", "T&#252;rk Bor&#231;lar Kanunu m. 49",
      "TBK'nın 49<sup>1</sup>. maddesi", "<tr><td>TBK</td><td>m. 49</td></tr>", "6098 sayılı Türk Borçlar<br>Kanunu m. 49", "<i>TBK</i> &mdash; m. 49",
    ]) expect(ayikla(m), m).toEqual(["6098:49"]);
    for (const m of ["<p>Dayanak TBK</p><p>Madde 5</p>", "<li>TBK</li><li>m. 5</li>", "TBK < 5 > m. 6", "&#0; &#55296; &#99999; TBK &yok; m. 5"]) expect(ayikla(m), m).toEqual([]);
  });
});

describe("sayaç: kanunu yanında yazmayan madde sessiz kalmaz (tur 3)", () => {
  const sayac = (m: string): number => atiflariAyiklaDetay(m).cozulemeyenKanunMaddesi;
  /** Atıf çıkmaz; sayaç verilen sayıdır. */
  const sayilir = (sayi: number, girdiler: readonly string[]): void => sayacli(girdiler.map((metin) => [metin, [], sayi]));

  test("kanun aynı cümlede maddeden sonra yazıyor", () => {
    sayilir(1, [
      "Madde 5 – KVKK", "5. madde, 6698 sayılı KVKK", "5. maddesi, KVKK", "5. maddeye göre KVKK açık rıza arar", "49. madde TBK", "m. 49 / 6098 sayılı Kanun", "Bu durumda 5. madde uygulanır (KVKK).",
      "KVKK ayrı konudur.\nOlayda m. 49\nTBK uyarınca uygulanır",
    ]);
    sayilir(2, ["Madde 5 – KVKK\nMadde 49 – TBK", "5. madde, 6698 sayılı Kanun\n49. madde, 6098 sayılı Kanun", "1. Madde 5 – 6698 sayılı Kanun\n2. Madde 49 – 6098 sayılı Kanun"]);
    sayilir(0, [
      "Madde 5 – KVKK Kapsamında Yükümlülükler", "Sözleşmenin 5. maddesi KVKK'ya aykırıdır", "Sözleşmenin feshe ilişkin 5. maddesi, TBK'ya aykırıdır", "Derneğin 5. maddesi TMK'ya aykırıdır", "Yönetmelik madde 5, 6698 sayılı Kanun", "5. madde uygulanır. KVKK ayrı konudur.",
      "5. madde ücretin ödenme zamanını, yerini ve gecikme hâlinde uygulanacak faizi belirler, TBK saklıdır",
    ]);
    // aynı numara başka bir kanunla çıkmışsa yeni bir anış değildir
    expect(sayac("506 sayılı Kanun'un 26. maddesi; 26. maddedeki kuralı Anayasa Mahkemesi iptal etti")).toBe(0);
  });

  test("kanun başlıkta ya da tablonun üstünde yazıyor", () => {
    sayilir(1, [
      "# Türk Borçlar Kanunu\n\n## Madde 49\n\nKusurlu davranan…", "## KVKK\n\nAçık rıza esastır.\n\n5. madde bunu düzenler.", "6698 sayılı Kanun\n\n| Madde | Konu |\n|---|---|\n| 5 | Şartlar |", "| Madde | Kanun |\n|---|---|\n| 5 | KVKK |",
      "KVKK'nın ilgili maddeleri:\n\n| Madde No | Konu |\n|---|---|\n| 5/1 | Şartlar |", "<h2>KVKK</h2><p>Genel açıklama.</p><h3>Madde 5</h3><p>Açık rıza</p>",
    ]);
    sayilir(2, ["## KVKK\n\n### Madde 5\nAçık rıza aranır.\n\n### Madde 10\nAydınlatma yapılır.", "### KVKK\n\n| Madde | Konu |\n|---|---|\n| 5 | Şartlar |\n| 10 | Aydınlatma |"]);
    sayilir(0, [
      "## KVKK\n\nVeri işlenir.\n\n## Sözleşme\n\nMadde 5 ücreti düzenler.", "## KVKK\n\n### Sözleşme\n\nMadde 5 ücreti düzenler.", "## KVKK\n\nSözleşmenin 5. maddesi ücreti düzenler.", "## KVKK\n\n| Sıra | Konu |\n|---|---|\n| 5 | Şartlar |",
      "## Sözleşme\n\n| Madde | Konu |\n|---|---|\n| 5 | Ücret |", "Dayanak: TBK\n\nMadde 5 – Ücret\nMadde 6 – Süre", "## KVKK\n\n5 yıl saklanır.",
    ]);
    // alt başlık bölümü sürdürür, aynı düzeydeki başlık bitirir
    const uzun = "Veri işlenir. ".repeat(25);
    sayilir(1, [`## KVKK\n\n${uzun}\n\n### Genel\n\nMadde 5 uygulanır.`]);
    sayilir(0, [`## KVKK\n\n${uzun}\n\n## Genel\n\nMadde 5 uygulanır.`]);
  });

  test("kanun önceki cümlede yazıyor", () => {
    sayilir(1, ["KVKK açık rızayı arar. Madde 5 bunu düzenler.", "KVKK uygulanır. 5. madde açık rızayı düzenler.", "KVKK uygulanır.\n\nMadde 5 açık rızayı düzenler."]);
    sayilir(2, ["KVKK'nın ilgili hükümleri\n\n1. Madde 5: işleme şartları\n2. Madde 10: aydınlatma", "KVKK:\n1. İşleme şartları: Madde 5\n2. Aydınlatma: Madde 10"]);
    sayilir(0, ["KVKK uygulanır. Sözleşmenin 5. maddesi ayrıdır.", "KVKK uyarınca Yönetmelik çıkarıldı. 5. madde bunu düzenler.", "TBK uygulanır.\n\nMadde 5 – Ücret\n\nMadde 6 – Süre", "KVKK uygulanır. 2/b bendi saklıdır."]);
    // numara başka bir kanunun ya da sözleşmenin maddesi olarak geçmiş: "49. madde", "3. madde" onu anar
    expect(sayac("TBK m. 49 uygulanır. HMK ayrı konudur. 49. madde kusuru arar.")).toBe(0);
    expect(sayac("Hükmün 3. maddesi çıkarıldı. HMK uygulanır. 3. madde olarak yeni hüküm yazıldı.")).toBe(0);
  });

  test("cümlenin, satırın ve bölümün sınırı: başka bir metnin maddesi ve sözleşmenin kendi başlığı sayılmaz", () => {
    const satirlar = "| Madde | Konu |\n|---|---|\n| 5 | Şartlar |";
    sayilir(1, [
      "Sözleşme imzalandı. 5. maddeye göre KVKK açık rıza arar", "“Sözleşmenin feshi” başlıklı 5. maddeye göre TBK uygulanır", // sözleşme önceki cümlede, ya da yalnız başlıkta
      "Olayda madde 5 – KVKK kapsamındaki şartlar aranır", "KVKK uygulanır.\n\nBuna göre madde 5 – açık rıza – aranır", // cümle içindeki madde sözleşme başlığı değildir
      "KVKK'nın ilgili hükümleri:\n\nMadde 5 – İşleme şartları", "3. KVKK\n\nAçık rıza aranır.\n\nMadde 5 – Şartlar",
      `### KVKK\n\nAçıklama metni.\n\n${satirlar}`, `| Sıra | Konu |\n|---|---|\n| 1 | Ücret |\n\nKVKK maddeleri:\n\n${satirlar}`,
    ]);
    sayilir(0, [
      "Sözleşmenin 3. maddesi ücreti; 5. maddesi süreyi düzenler, KVKK saklıdır", "5. maddeye göre kanun koyucu açık rıza arar", "5. maddeye göre Yönetmelik, KVKK'ya dayanır", "Olayda madde 5. Ayrıca KVKK uygulanır",
      "KVKK uygulanır.\n\n### Madde 5 – Ücret", `KVKK\n\n${"Veri işlenir. ".repeat(35)}\n\nMadde 5 uygulanır.`, // yalnız addan oluşan satırın etkisi sınırlıdır
      `KVKK uygulanır.\n\nAşağıdaki liste ücretleri gösterir.\n\n${satirlar}`, `KVKK'ya dayanan Yönetmelik maddeleri:\n\n${satirlar}`, "| Madde | Kaynak |\n|---|---|\n| 5 | KVKK Yönetmeliği |",
    ]);
    sayacli([
      ["5. maddeye göre KVKK m. 6 uygulanır", ["6698:6"], 0], // kanunun kendi maddesi var
      // aynı numara başka kanunla çıkmışsa yalnız kanun yanındaysa yeni bir anıştır
      ["TBK m. 49 uygulanır. 49. maddedeki kurala göre KVKK ayrıdır", ["6098:49"], 0],
      ["TBK m. 5 uygulanır. Madde 5 – KVKK", ["6098:5"], 1],
    ]);
  });

  test("noktalı fıkra ve üst simgeli dipnot: kanunun hemen ardındaysa sayılır", () => {
    sayilir(1, [
      "KVKK m. 5¹ uyarınca", "KVKK m.5.2", "KVKK md. 5.2.f", "KVKK'nın 5.2. maddesi",
    ]);
    // yazıyla sıra bağlanır (tur 6)
    for (const [m, a] of [["KVKK'nın beşinci maddesi", "6698:5"], ["Anayasa'nın otuz altıncı maddesi", "2709:36"], ["TMK'nın üçüncü maddesi", "4721:3"], ["TCK'nın yirminci maddesi", "5237:20"], ["TBK'nın üç yüz kırk yedinci maddesi", "6098:347"]] as const) expect(ayikla(m), m).toEqual([a]);
    sayilir(0, ["Sözleşmenin 5.2. maddesi", "KVKK gereği sözleşmenin 5.2. maddesi", "KVKK m. 12.03.2024", "KVKK 2.5.1 sürümü", "Sözleşmenin beşinci maddesi", "KVKK'nın ikinci bölümü"]);
    // rakamla da yazılmışsa yeni bir anış değildir
    expect(sayac("KVKK m. 5 uyarınca. KVKK'nın beşinci maddesi")).toBe(0);
    expect(sayac("TBK m. 144 ve TBK'nın yüz kırk dördüncü maddesi")).toBe(0);
    expect(sayac("TBK m. 347 ve TBK'nın üç yüz kırk yedinci maddesi")).toBe(0);
  });
});

describe("kısaltmadan sonraki sayı madde değildir: sayfa, süre, dosya adı (tur 3, M-1, M-2, M-3)", () => {
  test("miktar ve sürüm: «KVKK 8 sayfa», «KVKK 5 iş günü», «KVKK 10 maddelik rehber»", () => {
    sayacli([
      ["KVKK 8 sayfa", "KVKK 8 sayfalık özet", "TBK 3 kat fazla", "KVKK 2 sürümü", "KVKK 3 aşamalı uyum", "KVKK 5 iş günü", "KVKK 5 işgünü", "KVKK'nın 10 maddelik özeti", "KVKK'nın on maddelik özeti", "KVKK 10 maddelik rehber"].map((metin) => [metin, [], 0] as const),
    ].flat());
    tablo([
      ["KMK 18 kat maliklerinin borçları", ["634:18"]],
      ["CMK 237 katılma talebi", ["5271:237"]],
      ["KVKK 5 işleme şartları", ["6698:5"]],
      ["KVKK 10. maddesi", ["6698:10"]],
    ]);
  });

  test("dosya adı: «KVKK 12.csv», «KVKK 5.md dosyası»; «İİK 257.md uyarınca» maddedir", () => {
    sayacli(["KVKK 12.csv", "KVKK 3.zip", "KVKK 7.json", "KVKK 5.md dosyası", "KVKK 5.md belgesi"].map((metin) => [metin, [], 0]));
    sayacli([["KVKK 5.md", [], 1], ["KVKK 5.md\n\nAçıklama", [], 1], ["Ekte “KVKK 5.md” var", [], 1]]); // dosya adı da olabilir, madde de: sayılır
    tablo([
      ["KVKK 5. md.", ["6698:5"]],
      ["KVKK 5.md. uyarınca", ["6698:5"]],
      ["KVKK 5 md.", ["6698:5"]],
      ["İİK 257.md uyarınca", ["2004:257"]],
      ["(İİK 257.md)", ["2004:257"]],
      ["TBK 49.md, HMK 190.md gereği", ["6098:49", "6100:190"]],
    ]);
  });
});

describe("kanunla madde arasına giren söz (tur 3, I-B)", () => {
  test("«KVKK yönünden m. 5, TBK yönünden m. 49»: madde önündeki kanunundur", () => {
    tablo([
      ["KVKK yönünden m. 5/2-f, TBK yönünden m. 49, TCK yönünden m. 136 değerlendirilmelidir.", ["6698:5/2", "6098:49", "5237:136"]],
      ["KVKK'ya göre m. 11, HMK'ya göre m. 119 uygulanır.", ["6698:11", "6100:119"]],
      ["**KVKK yönünden:** m. 5\n**TBK yönünden:** m. 49", ["6698:5", "6098:49"]],
      ["KVKK yönünden (m. 5), TBK yönünden (m. 49)", ["6698:5", "6098:49"]],
      ["KVKK bakımından ise m. 5, TBK bakımından ise m. 49", ["6698:5", "6098:49"]],
      ["6698 sayılı Kanun kapsamında m. 5, 6098 sayılı Kanun kapsamında m. 49", ["6698:5", "6098:49"]],
      ["KVKK hükümleri uyarınca m. 5 ve m. 6, TBK hükümleri uyarınca m. 49", ["6698:5", "6698:6", "6098:49"]],
      ["KVKK hükümlerine göre m. 5, TBK hükmü uyarınca m. 49, HMK düzenlemesi gereği m. 119", ["6698:5", "6098:49", "6100:119"]],
      ["KVKK uyarınca madde 5 ve TBK uyarınca madde 49", ["6698:5", "6098:49"]],
      ["KVKK yönünden m. 5, TBK hükümleri", ["6698:5"]],
      ["KVKK uyarınca m. 5, TBK'nın 49. maddesi", ["6698:5", "6098:49"]],
      ["KVKK yönünden m. 49 (TBK) uygulanır", ["6098:49"]], // ayraç, bağlayan sözden güçlüdür
      ["KVKK sisteminde m. 49 (TBK) aranır", ["6098:49"]],
    ]);
    for (const soz of ["yönünden", "bakımından", "açısından", "kapsamında", "çerçevesinde", "uyarınca", "gereğince", "gereği", "için", "hükmünce", "mucibince", "anlamında", "bağlamında", "doğrultusunda", "ışığında"]) {
      tablo([[`KVKK ${soz} m. 5, TBK ${soz} m. 49`, ["6698:5", "6098:49"]]]);
    }
  });

  test("hangisinin olduğu belli olmayan madde bağlanmaz, sayılır", () => {
    sayacli([
      ["KVKK sisteminde m. 5, TBK sisteminde m. 49", [], 2],
      ["KVKK ve TBK yönünden m. 5 ve m. 49", [], 2],
      ["KVKK, TBK yönünden m. 49", [], 1],
      ["KVKK, ve TBK yönünden m. 49", [], 1],
      ["KVKK yönünden madde 9. Hukuk Dairesi", [], 1], // sayı dairenin de olabilir
      ["KVKK kapsamında madde 49, 6098 sayılı Kanun", [], 1],
      ["İş Kanunu'na göre 3. maddede kararlaştırılan deneme süresi", [], 1], // sözleşmenin maddesi olabilir
      ["Yönetmeliğin KVKK uyarınca m. 7 hükmü", [], 1],
      ["Tebliğ, KVKK uyarınca m. 7'de sayılan usulü düzenler", [], 1],
      ["KVKK kapsamında Yönetmelik m. 7 uygulanır", [], 0],
      ["aynı Kanun uyarınca m. 5", [], 1],
      ["KVKK:\n- m. 5, TBK hükümleri saklıdır", [], 1],
      ["KVKK m. 5; m. 6, TBK hükümleri", ["6698:5"], 1],
      ["KVKK m. 5; madde 49, 6098 sayılı Kanun", ["6698:5"], 1],
      ["KVKK m. 5 yönünden m. 12, TBK yönünden m. 49", ["6698:5", "6098:49"], 1],
    ]);
  });

  test("bağlayan sözle kendi maddesi yazılmış kanun, kanunu yazılmamış önceki maddeyi almaz", () => {
    sayacli([
      ["Olayda m. 6, TBK yönünden m. 49 uygulanır", ["6098:49"], 1],
      ["m. 6, TBK'ya göre m. 49, TMK'ya göre m. 2", ["6098:49", "4721:2"], 1],
      ["m. 6\nTBK yönünden m. 49", ["6098:49"], 1],
      ["Olayda m. 6, TBK'ya göre 49. madde uygulanır", [], 2],
      ["Olayda m. 6, TBK hükümlerine göre m. 49 uygulanır", ["6098:49"], 1],
    ]);
    // Ardındaki maddenin kendi kanunu da ardındaysa yazım baştan sona terstir
    tablo([
      ["m. 5 KVKK uyarınca m. 49 TBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5 KVKK uyarınca m. 49, TBK uyarınca", ["6698:5", "6098:49"]],
    ]);
  });

  test("önceki maddenin kanunu ve önceki cümlenin kanunu, ardındaki kanunla yarışmaz", () => {
    tablo([
      ["m. 5 KVKK, m. 49 TBK", ["6698:5", "6098:49"]],
      ["m. 5 KVKK kapsamında, m. 49 TBK kapsamında", ["6698:5", "6098:49"]],
      ["madde 5, 6698 sayılı Kanun; madde 49, 6098 sayılı Kanun", ["6698:5", "6098:49"]],
      ["KVKK ayrı konudur. Olayda m. 49, TBK uygulanır", ["6098:49"]],
      [`KVKK ${"ve ilgili öbür düzenlemeler ".repeat(11)}bir arada değerlendirildiğinde m. 49, TBK uyarınca`, ["6098:49"]], // çok uzakta
    ]);
  });

  test("kısaltmasız kanun adından sonraki nokta cümleyi bitirir", () => {
    tablo([
      ["Madde 5, 6698 sayılı Kanun. Madde 49, 6098 sayılı Kanun.", ["6698:5", "6098:49"]],
      ["Madde 5, 6698 sayılı Kişisel Verilerin Korunması Kanunu. Madde 49, 6098 sayılı Türk Borçlar Kanunu.", ["6698:5", "6098:49"]],
      ["TBK. m. 49", ["6098:49"]],
      ["KVKK. m. 5, TBK. m. 49 uyarınca", ["6698:5", "6098:49"]],
      ["6098 S.K. m. 49", ["6098:49"]],
    ]);
    sayacli([["Uygulanacak hukuk 6098 sayılı Kanun. Madde 5 – Ücret", [], 1]]);
  });
});

describe("listenin son maddesi düz sözden önce de bağlanır (tur 4)", () => {
  test("artan listenin son sayısı, ardında düz söz ya da açılan ayraç varken maddedir", () => {
    tablo([
      ["KVKK m. 5 ve 6 işleme şartlarını düzenler", ["6698:5", "6698:6"]],
      ["TBK m. 49 ve 50 uygulanır", ["6098:49", "6098:50"]],
      ["İYUK m. 29, 30 ve 31 iptal davasında", ["2577:29", "2577:30", "2577:31"]],
      ["TBK m. 49, 50 düzenlemesi", ["6098:49", "6098:50"]],
      ["TBK m. 49 ve 50 haksız fiili düzenler", ["6098:49", "6098:50"]],
      ["KVKK 5 ve 6 işleme şartlarını düzenler", ["6698:5", "6698:6"]],
      ["TBK m. 27 ve 49 uygulanır", ["6098:27", "6098:49"]],
      ["KVKK m. 5/2 ve 9 birlikte okunur", ["6698:5/2", "6698:9"]],
      ["KVKK m. 5 ve 6 (açık rıza dışındaki hâller) değişti", ["6698:5", "6698:6"]],
      ["6563 sayılı Kanun m. 2, 7 (kanal adları için)", ["6563:2", "6563:7"]],
      ["KVKK m. 5 ve 6 Kişisel Verilerin İşlenmesi", ["6698:5", "6698:6"]],
    ]);
    // Birime benzeyen söz birim değildir
    tablo([
      ["KVKK m. 10 ve 11 aydınlatma yükümlülüğünü düzenler", ["6698:10", "6698:11"]],
      ["TMK m. 174 ve 175 aynı davada istenir", ["4721:174", "4721:175"]],
      ["TBK m. 344 ve 345 yasal sınırı koyar", ["6098:344", "6098:345"]],
      ["KVKK m. 5 ve 6 kişisel verilerin işlenmesini düzenler", ["6698:5", "6698:6"]],
      ["TBK m. 27 ve 28 bozma nedenidir", ["6098:27", "6098:28"]],
    ]);
    // Sayılabilir ad: öncekini izleyen, küçük olmayan sayı maddedir; çoğul ad miktar değildir
    tablo([
      ["İş Kanunu m. 24 ve 25 işçinin feshini düzenler", ["4857:24", "4857:25"]],
      ["TBK m. 339 ve 340 konut kirasına uygulanır", ["6098:339", "6098:340"]],
      ["KVKK m. 5 ve 6 şartları", ["6698:5", "6698:6"]],
      ["KVKK m. 5 ve 6 istisnası", ["6698:5", "6698:6"]],
      ["KVKK m. 5 ve 6 konusunda", ["6698:5", "6698:6"]],
      ["HMK m. 2 ve 3 asliye hukuk mahkemelerinin görevini düzenler", ["6100:2", "6100:3"]],
      ["KVKK m. 5 ve 6 güncel metni", ["6698:5", "6698:6"]], // "gün" birimi değil
    ]);
  });

  test("miktar olabilecek sayı bağlanmaz, sayılır", () => {
    sayacli([
      ["İş Kanunu m. 18 ve 30 işçi koşulu", ["4857:18"], 1],
      ["KVKK m. 4, 5 temel ilke öngörür", ["6698:4"], 1],
      ["KVKK m. 5 ve 6 ilke", ["6698:5"], 1],
      ["KVKK m. 5 ve 6 ayrı dayanak", ["6698:5"], 1],
      ["KVKK m. 5, 8 işleme şartı sayar", ["6698:5"], 1], // yalnız virgül ve atlayan sayı: "8 işleme şartı" miktardır
      ["TBK m. 49 ve 3 ayrı karar", ["6098:49"], 1],
      ["TCK m. 53 ve 3 sanık", ["5237:53"], 1],
      ["KVKK m. 12; 15 işleme faaliyeti", ["6698:12"], 1],
      ["Madde 5 KVKK m. 12 – 15 soruluk form", ["6698:12"], 2],
      ["KVKK m. 5 ve 60 bin TL", ["6698:5"], 1],
      ["KMK m. 5 ve 12 metre", ["634:5"], 1],
      ["4734 sayılı Kanun m. 3 ve 9 no.lu bentleri", ["4734:3"], 1],
      ["Anayasa m. 129 ve 657 SY uyarınca", ["2709:129"], 1],
      ["İİK m. 68 ve 100 (yüz) örnek", ["2004:68"], 1],
      ["KVKK 4,6 sn", ["6698:4"], 1],
      ["KVKK m. 9 ve 478de5b özeti", ["6698:9"], 1],
      ["HMK m. 2 ve 3 üncü Asliye Hukuk Mahkemesi", ["6100:2"], 1],
      ["TMK m. 4 ve 5 inci Noterlik", ["4721:4"], 1],
      ["HMK m. 2 ve 3 Asliye Hukuk Mahkemesi", ["6100:2"], 1],
      ["TBK m. 11 ve 18 yaşından küçükler", ["6098:11"], 1],
      ["TBK m. 5 ve 8 oranında faiz", ["6098:5"], 1],
      ["TBK m. 5 ve 8 hissesinin devri", ["6098:5"], 1],
      ["506 sayılı Kanun m. 26, 551 Kanun isteğinde", ["506:26"], 1],
      ["TCK m. 53 ve 765 (mülga TCK)", ["5237:53"], 1],
    ]);
  });

  test("ardışık olmayan sayı düz sözden önce bağlanmaz, sayılır: sayılabilir adların hepsi bilinemez", () => {
    sayacli([
      ["TBK m. 18 ve 30 traktörün bedeli", ["6098:18"], 1],
      ["TBK m. 49 ve 60 zımbırtı teslim edildi", ["6098:49"], 1],
      ["TCK m. 142 ve 150 zımbırtı", ["5237:142"], 1],
      ["İş Kanunu m. 29 ve 150 işçi çalıştıran işveren", ["4857:29"], 1],
      ["TBK m. 49 ve 50 ve 60 zımbırtı", ["6098:49", "6098:50"], 1], // liste ilk "ve" ile kapandı
      ["TBK m. 5, 8, 30 zımbırtı", ["6098:5", "6098:8"], 1],
      ["KVKK m. 5, 8 ve 30 işçi", ["6698:5", "6698:8"], 1],
      ["TCK m. 4 ve 5 koyun", ["5237:4"], 1], // küçük ardışık sayı rastlantı olabilir
      ["KVKK m. 5 ve 8 istisnası", ["6698:5"], 1],
      ["TBK m. 88 ve 120 faiz oranını sınırlar", ["6098:88"], 1],
      ["KVKK m. 5 ve 20 gibi Kurul kararı", ["6698:5"], 1],
      ["İş Kanunu m. 18, 30 ise uygulanır", ["4857:18"], 1],
      ["İş Kanunu m. 18 ve 30 hariç işçi", ["4857:18"], 1],
      ["KVKK m. 5 ve 6 ise işleme şartlarını düzenler", ["6698:5", "6698:6"], 0],
    ]);
    // Virgüllü listeyi "ve" ile kapatması da sayıyı madde yapmaz
    sayacli([
      ["Rapor KVKK m. 5, 6 ve 20 Kurul kararına dayanıyor.", ["6698:5", "6698:6"], 1],
      ["Dayanak: TBK m. 49, 50 ve 60 Yargıtay kararı", ["6098:49", "6098:50"], 1],
      ["İş Kanunu m. 18, 19 ve 30 üzeri işçi çalıştıran işyeri", ["4857:18", "4857:19"], 1],
      ["193 sayılı Kanun m. 40, 68 ve 311 Seri No'lu Gelir Vergisi Genel Tebliği", ["193:40", "193:68"], 1],
      ["KVKK m. 5, 8 ve 15 aktarımı ve başvuruyu düzenler", ["6698:5", "6698:8"], 1],
      ["KVKK m. 5, 8 ve 15 uygulanır", ["6698:5", "6698:8", "6698:15"], 0],
      ["6698 sayılı Kanun m. 10, 12 ve 15 için yanlış kalır", ["6698:10", "6698:12", "6698:15"], 0],
      ["KVKK m. 5, 8 ve 9 aktarımı düzenler", ["6698:5", "6698:8", "6698:9"], 0],
    ]);
  });

  // M-1
  test("küçük ardışık sayıyla sayılan adın arasına sıfat girebilir", () => {
    sayacli([
      ["KVKK m. 4, 5 genel ilke sayar", ["6698:4"], 1],
      ["İYUK m. 2, 3 idari dava türü sayar", ["2577:2"], 1],
      ["KVKK m. 5 ve 6 ayrı hukuki sebep", ["6698:5"], 1],
      ["TMK m. 1, 2 çok önemli ilke", ["4721:1"], 1],
      ["Rapor KVKK m. 5, 6 ve 7 Kurul kararına dayanıyor.", ["6698:5", "6698:6"], 1],
      ["KVKK m. 5 ve 6 işleme şartlarını düzenler", ["6698:5", "6698:6"], 0], // çoğul ad miktar değildir
      ["TBK m. 49 ve 50 genel ilke koyar", ["6098:49", "6098:50"], 0], // küçük değil
      ["KVKK m. 5 ve 6 kişisel verilerin korunmasına dair ilke", ["6698:5", "6698:6"], 0], // ad uzakta
      ["KVKK m. 5 ve 6 uyumu ile birlikte", ["6698:5", "6698:6"], 0], // "ile", "il" adının ekli biçimi değil
      ["KVKK m. 5 ve 6 uygulanacak hukuki sebep", ["6698:5", "6698:6"], 0], // yüklem
    ]);
  });

  // M-2
  test("ayraçlı açıklamadan sonra gelen ad da sayılan ad olabilir", () => {
    sayacli([
      ["İş Kanunu m. 18 ve 30 (şube dâhil) işçi", ["4857:18"], 1],
      ["İş Kanunu m. 18 ve 30 (aynı işverenin bütün işyerlerindeki alt işveren çalışanları dâhil) işçi", ["4857:18"], 1],
      ["KVKK m. 5, 8 (açık rıza dâhil) işleme şartı sayar", ["6698:5"], 1],
      ["TBK m. 5 ve 8 (brüt) metre", ["6098:5"], 1],
      ["KVKK m. 5, 6 (açık rıza dâhil) genel ilke", ["6698:5"], 1],
      ["6563 sayılı Kanun m. 2, 7 (kanal adları için) uygulanır", ["6563:2", "6563:7"], 0],
      ["KVKK m. 5 ve 8 (açık rıza) uyarınca açılan dava", ["6698:5", "6698:8"], 0],
      ["İş Kanunu m. 24, 25 (haklı neden) işçinin feshini düzenler", ["4857:24", "4857:25"], 0], // ardışık ve küçük değil
      ["6762 sayılı TK 7 ve 321 (6102 sayılı Kanunun 7/1 ve 371/5. maddeleri) ile 818 sayılı BK 145", ["6762:7", "6762:321", "6102:7/1", "6102:371/5", "818:145"], 0],
    ]);
  });

  test("eşik sözü sayıyı kesin miktar yapar: ne bağlanır ne sayılır; sınır sözünde sayılır", () => {
    sayacli([
      ["İş Kanunu m. 18 ve 30'dan fazla işçi", ["4857:18"], 0],
      ["İş Kanunu m. 18 ve 30 dan fazla işçi", ["4857:18"], 0],
      ["İş Kanunu m. 18 ve 30 veya daha fazla işçi", ["4857:18"], 0],
      ["İş Kanunu m. 18, 30 ve üzeri işçi", ["4857:18"], 0],
      ["İş Kanunu m. 18 ve 30 işçiden az çalıştıran", ["4857:18"], 0],
      ["İş Kanunu m. 18 ve en az 30 işçi", ["4857:18"], 0],
      ["KVKK m. 5 ve 50’den az çalışan", ["6698:5"], 0],
      ["KVKK m. 5 ve 100'ü aşkın müşteri", ["6698:5"], 0],
      ["TBK m. 49 ve 60'a yakın dosya", ["6098:49"], 0],
      ["TBK m. 49 ve 60'lı yıllar", ["6098:49"], 0],
      ["TBK m. 49 ve 60'a kadar", ["6098:49"], 1],
      ["TBK m. 49 ve 60'tan itibaren", ["6098:49"], 1],
      ["İş Kanunu m. 18 ve 30'un altında işçi", ["4857:18"], 1],
      ["TBK m. 49 ve 50'den çok farklıdır", ["6098:49", "6098:50"], 0],
      ["TBK m. 49 ve 50'nin uygulanması, KVKK m. 5, 6'ya aykırılık", ["6098:49", "6098:50", "6698:5", "6698:6"], 0],
    ]);
  });

  test("eşik sözünün ardında sayılan ad yoksa cümle karşılaştırma da olabilir: sayı sessiz düşmez", () => {
    sayacli([
      ["818 sayılı Kanun m. 41 ve 42'den büyük ölçüde farklıdır", ["818:41"], 1],
      ["Olayda TBK m. 49 ve 50'den çok TBK m. 112 uygulanır.", ["6098:49", "6098:112"], 1],
      ["GDPR, KVKK m. 5 ve 6'dan yüksek koruma sağlar.", ["6698:5"], 1],
      ["818 sayılı Kanun m. 41 ve 42'ye yakın bir düzenleme", ["818:41"], 1],
      ["KVKK m. 5, 6 ve daha fazla madde", ["6698:5"], 1],
      ["KVKK m. 5, 6, 10, 11 ve üzeri", ["6698:5", "6698:6", "6698:10"], 1],
      ["KVKK m. 5 ve 6'dan fazla hak tanır", ["6698:5"], 1], // "hak" kavramdır: "daha çok hak" da olur
      ["KVKK m. 5 ve 100'ü aşkın şikâyet", ["6698:5"], 1], // listede olmayan ad
      ["İş Kanunu m. 18 ve 50 veya daha fazla çalışanı olan işveren", ["4857:18"], 0],
    ]);
  });
});

describe("listenin son maddesi cümle sonunda da bağlanır (tur 4)", () => {
  test("sıra noktası gibi duran nokta cümlenin noktasıysa sayı maddedir", () => {
    tablo([
      ["KVKK m. 4, 5, 6. Bunlar değişirse kural yenilenir", ["6698:4", "6698:5", "6698:6"]],
      ["5411 sayılı Kanun m.73, 98, 159. 2026-12-22'de kapıdan alınan metin", ["5411:73", "5411:98", "5411:159"]],
      ["TBK m. 49 ve 50. 22.12.2026 tarihinde bildirildi", ["6098:49", "6098:50"]],
      ["TCK'nın 62, 53, 58. Sanık hakkında", ["5237:62", "5237:53", "5237:58"]],
      ["TBK m. 49 ve 50. Davalının kusuru ağırdır", ["6098:49", "6098:50"]],
      ["KVKK m. 5 ve 6. Kişisel verilerin işlenmesi", ["6698:5", "6698:6"]],
      ["TBK 49, 50. Bu hükümler uygulanır", ["6098:49", "6098:50"]],
      ["TBK m. 49, 50. Hukuka aykırılık unsuru; TBK m. 51, 52. Türk hukukunda indirim", ["6098:49", "6098:50", "6098:51", "6098:52"]], // sıra sayılı adın kökü yetmez
      ["HUMK'un 388 ve 389. (6100 sayılı HMK m. 297 ve 298) maddelerine aykırı", ["1086:388", "1086:389", "6100:297", "6100:298"]],
    ]);
  });

  test("nokta sıra sayısının da olabiliyorsa sayı bağlanmaz, sayılır", () => {
    sayacli([
      ["TMK m. 2, 4. H.D. kararı", ["4721:2"], 1],
      ["TMK m. 2 ve 5. Noterlik", ["4721:2"], 1],
      ["TMK m. 2 ve 6. Hukuk Genel Kurulu", ["4721:2"], 1],
      ["KVKK m. 5, 6. II. Bölüm", ["6698:5"], 1],
      ["TMK m. 2 ve 3. (üçüncü) fıkra", ["4721:2"], 1],
      ["TCK m. 1, 2. Sanık beraat etmiştir", ["5237:1"], 1], // ikinci sanık
      ["TBK m. 49, 50. göz önüne alındığında", ["6098:49"], 1],
      ["TBK m. 49, 50. Karar bozulmalıdır", ["6098:49"], 1], // sessiz düşmez
      ["TCK'nın 62, 51. Sanık hakkında", ["5237:62"], 1], // azalan liste
      // tarih
      ["KVKK m. 5, 6. 12. 2026 tarihli karar", ["6698:5"], 1],
      // ardından başka kanun ya da kendi maddesini yazan atıf
      ["1. TMK m. 1, 2. TMK m. 5, 3. TBK m. 49", ["4721:1", "4721:5", "6098:49"], 2],
      ["TCK'nın 53, 58. TCK'nın 151. maddesi", ["5237:53", "5237:151"], 1],
      ["TCK'nın 53, 58. 6136 sayılı Kanunun 15. maddesi", ["5237:53", "6136:15"], 1],
      ["KVKK m. 5, 6. Anayasa m. 20", ["6698:5", "2709:20"], 1],
      ["TMK m. 1, 2. Zamanaşımı: TBK m. 72", ["4721:1", "6098:72"], 1],
      // satır içinde numaralı liste
      ["Dayanak: 1. TMK m. 1, 2. Zamanaşımı dolmuştur", ["4721:1"], 1],
      ["Dayanak: TMK m. 1, 2. Zamanaşımı, 3. Görev", ["4721:1"], 1],
      ["1. Dayanak: TMK m. 1, 2. Zamanaşımı", ["4721:1"], 1],
      // küçük harf, tırnak ya da rakamla başlayan kalem ("2. esas") zinciri koparsa da önceki numara (3) yazılıdır
      ["Dayanak: 1. Görev (HMK m. 2), 2. «Kusur» TBK 49, 3. TMK m. 2, 4. Zamanaşımı dolmuştur.", ["6100:2", "6098:49", "4721:2"], 2],
      ["Dayanak: 1. Görev (HMK m. 2), 2. esas TBK 49, 3. TMK m. 2, 4. Zamanaşımı dolmuştur.", ["6100:2", "6098:49", "4721:2"], 2],
      ["Dayanak: 1. Görev (HMK m. 2), 2. 30 günlük süre TBK 49, 3. TMK m. 2, 4. Zamanaşımı dolmuştur.", ["6100:2", "6098:49", "4721:2"], 2],
    ]);
    sayacli([
      ["TMK m. 2, 4. Hukuk Dairesi kararı", ["4721:2"], 0],
      ["HMK m. 2, 3. Asliye Hukuk Mahkemesi", ["6100:2"], 0],
      ["KVKK m. 5, 6. fıkra", ["6698:5/6"], 0],
      ["TMK m. 2 ve 3. kişi", ["4721:2"], 0],
    ]);
  });
});

describe("satır içi «1) … 2) …» listesinin numarası madde değildir (tur 4)", () => {
  test("ayracın eşi yoksa ve komşu numara yazılıysa sayı ne bağlanır ne sayılır", () => {
    sayacli([
      ["1) TMK m. 1, 2) TBK m. 49, 3) HMK m. 2", ["4721:1", "6098:49", "6100:2"], 0],
      ["1) TMK m. 1; 2) TBK m. 49; 3) HMK m. 2", ["4721:1", "6098:49", "6100:2"], 0],
      ["1) TBK m. 49 2) HMK m. 2", ["6098:49", "6100:2"], 0],
      ["1) TMK m. 1 ve 2) TBK m. 49", ["4721:1", "6098:49"], 0],
      ["1) TBK 49, 2) HMK 2", ["6098:49", "6100:2"], 0],
      ["1.) TMK m. 1, 2.) TBK m. 49", ["4721:1", "6098:49"], 0],
      ["Dayanak: 1) TMK m. 1, 2) Zamanaşımı dolmuştur", ["4721:1"], 0],
      ["İki dayanak var: 1) TBK m. 49; 2) TBK m. 58. Süre TBK m. 72.", ["6098:49", "6098:58", "6098:72"], 0],
      ["1) haksız fiil (bkz. TBK m. 49), 2) HMK m. 2", ["6098:49", "6100:2"], 0],
      ["1) KVKK m. 5/1, 2) TBK m. 49", ["6698:5/1", "6098:49"], 0], // "2" beşinci maddenin fıkrası da değildir
      ["1) KVKK m. 5/2, 3) TBK m. 49, 4) HMK m. 2", ["6698:5/2", "6098:49", "6100:2"], 0],
      ["1) TMK m. 1,\n2) TBK m. 49,\n3) HMK m. 2", ["4721:1", "6098:49", "6100:2"], 0],
      ["Dayanak 1) TMK m. 1, 2)\nTBK m. 49, 3) HMK m. 2", ["4721:1", "6098:49", "6100:2"], 0],
      ["a) TBK m. 49, b) HMK m. 2, c) KVKK m. 5", ["6098:49", "6100:2", "6698:5"], 0],
      ["1) Uygulanacak hukuk: TBK 2) Görevli mahkeme", [], 0],
    ]);
    // Noktalı numara kanunun maddesi de olabilir ("Tablo 1. Dayanak: TBK 2. …"): sayılır
    sayacli([
      ["Özet: 1. Uygulanacak hukuk: TBK 2. Görevli mahkeme", [], 1],
      ["1. Uygulanacak hukuk: TBK 2. Görevli mahkeme 3. Yürürlük", [], 1],
    ]);
  });

  test("atfın kendi ayracını kapatan sayı bağlı kalır; hangisi olduğu belli değilse sayılır", () => {
    sayacli([
      ["Haksız fiil (TBK m. 49, 50) vardır", ["6098:49", "6098:50"], 0],
      ["Haksız fiil (TBK m. 49,\n50) vardır", ["6098:49", "6098:50"], 0],
      ["TBK (m. 49, 50) uygulanır", ["6098:49", "6098:50"], 0],
      ["1) Haksız fiil (TBK m. 49, 50), 2) usul (HMK m. 114, 115)", ["6098:49", "6098:50", "6100:114", "6100:115"], 0],
      ["Rıza (KVKK m. 5, 6), aktarım (KVKK m. 6, 7)", ["6698:5", "6698:6", "6698:7"], 0], // öbür ayraçtaki "7)" komşu numara değildir
      ["Rıza (KVKK m. 5/1, 6/2) vardır", ["6698:5/1", "6698:6/2"], 0],
      ["TBK m. 49 ve 50) uyarınca", ["6098:49", "6098:50"], 0], // açılan ayracı kesilmiş alıntı
      ["Haksız fiil (TBK 49) vardır; zamanaşımı TBK 72) uyarınca", ["6098:49", "6098:72"], 0],
      ["Dayanak TMK m. 1, 2) Zamanaşımı", ["4721:1"], 1],
      // "İİK 3" değil; "m. 7"nin yönü belli olmadığı için o da sayılır
      ["1) TMK m. 1 2) m. 7 İİK 3) TBK m. 49", ["4721:1", "6098:49"], 1],
      ["1. TMK m. 1. 2. m. 7 İİK. 3. TBK m. 49", ["4721:1", "6098:49"], 2],
      ["1. Uygulanacak hukuk: TBK 2. Görevli mahkeme", [], 1],
      ["Uygulanacak hukuk: TBK 2. Görevli mahkeme 3. Yürürlük", [], 1],
      ["Dayanak TMK 2. Yargıtay 3. Hukuk Dairesi de bu görüştedir", ["4721:2"], 0], // "3." liste numarası değil
      ["Dayanak TMK 1, TBK 72) Zamanaşımı", ["4721:1"], 1],
      ["Dayanak: 1) hüküm (TMK m. 1, 2) uygulanır", ["4721:1"], 1], // iki ölçüt ayrışıyor: "1)" yazılı, ayraç da açık
      // Ayraçtan sonra cümle ya da metin bitiyor: liste maddesi olamaz
      ["Dayanak (bkz. 1) TMK m. 1, 2) HMK m. 2, 3).", ["4721:1", "6100:2"], 1],
      ["Dayanak (bkz. 1) TMK m. 1, 2) HMK m. 2, 3)", ["4721:1", "6100:2"], 1],
      ["Dayanak (bkz. 1) TMK m. 1, 2) HMK m. 2, 3)\n\nSonuç", ["4721:1", "6100:2"], 1],
    ]);
  });

  test("satır içi «1- … 2- …» listesinin numarası madde değildir (tur 5)", () => {
    const uc = ["4721:1", "6098:49", "6100:2"];
    sayacli([
      ["1- TMK m. 1, 2- TBK m. 49, 3- HMK m. 2", uc, 0],
      ["Dayanak: 1- TMK m. 1, 2- TBK m. 49, 3- HMK m. 2", uc, 0],
      ["Dayanak: 1 - TMK m. 1, 2 - TBK m. 49, 3 - HMK m. 2", uc, 0],
      ["Dayanak: 1-TMK m. 1, 2-TBK m. 49, 3-HMK m. 2", uc, 0],
      ["Dayanak: 1- TMK m. 1, 2- TBK\nm. 49, 3- HMK m. 2", uc, 0],
      ["Dayanak: 1- 4721 sayılı Kanun m. 1, 2- 6098 sayılı Kanun m. 49, 3- 6100 sayılı Kanun m. 2", uc, 0],
      ["Dayanak: 1- Görev (HMK m. 2), 2- Zamanaşımı TBK m. 72, 3- Kusur TBK 49", ["6100:2", "6098:72", "6098:49"], 0],
      ["Dayanak: 1- TBK 49, 2- \"Zamanaşımı\", 3- faiz", ["6098:49"], 0],
      ["Dayanak: 1- Görev: HMK 2- Zamanaşımı: TBK 3- Faiz", [], 0],
      ["Dayanak: 1- Usul TBK 49, 2- HMK m. 2, 3- TMK 1", ["6098:49", "6100:2", "4721:1"], 0], // ardındaki kanunla ortak liste değil
      ["1- TBK 49, 2- HMK m. 2", ["6098:49", "6100:2"], 0],
      ["Dayanak: 1- Usul (HMK m. 2), 2- 30 günlük süre TMK m. 1, 3- 2024 tarihli sözleşme TBK 49", ["6100:2", "4721:1", "6098:49"], 0],
    ]);
  });

  test("tire iki atfın arası ya da açıklama da olabilir: önceki numara yazılı değilse sayı susturulmaz (tur 5)", () => {
    sayacli([
      ["TMK m. 1, 2 - TBK m. 49", ["4721:1", "4721:2", "6098:49"], 0],
      ["TBK m. 49, 50 - Haksız fiil", ["6098:49", "6098:50"], 0],
      ["KVKK m. 5, 6 - işleme şartları", ["6698:5", "6698:6"], 0],
      ["TBK m. 49, 50- Zarar, 51- Tazminat", ["6098:49", "6098:50"], 0],
      ["1. TBK m. 5, 6 - Haksız fiil", ["6098:5", "6098:6"], 0],
      ["Liste 1- Görev.\n\nDayanak TMK m. 1, 2 - TBK m. 49", ["4721:1", "4721:2", "6098:49"], 0], // "1-" başka paragrafta
      [`Liste 1- Görev. ${"Uzun açıklama. ".repeat(80)}Dayanak TMK m. 1, 2 - TBK m. 49`, ["4721:1", "4721:2", "6098:49"], 0], // "1-" çok uzakta
      // Hangisi olduğu belli değil: bağlanmaz, sayılır
      ["KVKK m. 4, 5- İşleme şartları, 6- Özel nitelikli veriler", ["6698:4"], 1],
      ["1- TMK m. 1, 2- Zamanaşımı", ["4721:1"], 1],
      ["2- TMK m. 1, 3- TBK m. 49", ["4721:1", "6098:49"], 1],
      ["Dayanak: 1- Görev (HMK m. 1, 2 - asliye hukuk), 2- Süre", ["6100:1"], 1],
      ["Dayanak: 9- TMK m. 2, 10- TBK m. 49", ["4721:2", "6098:49"], 1],
    ]);
  });

  test("tırnakla başlayan kalemin numarası madde değildir; cümle sonundaki madde tırnaktan önce de bağlanır (tur 5)", () => {
    sayacli([
      ['TBK m. 49, 2. "Zarar" kavramı', ["6098:49"], 1],
      ['Dayanak: 1. TBK m. 1, 2. "Zarar", 3. Kusur', ["6098:1"], 1],
      ["Dayanak: 1. TBK m. 1, 2. “Zarar”, 3. Kusur", ["6098:1"], 1],
      ['1. TBK m. 1, 2. "Zarar"', ["6098:1"], 1],
      ['Dayanak: 1. Hukuk: TBK 2. "Görev": HMK 3. Süre', [], 2],
      ['TBK m. 49, 50. "Zarar" kavramı geniştir', ["6098:49", "6098:50"], 0],
      ['KVKK m. 5, 6. "Açık rıza" aranır', ["6698:5", "6698:6"], 0],
      ['Kararda "TBK m. 49, 50." denmiştir', ["6098:49", "6098:50"], 0],
      ['KVKK m. 5, 6 "işleme şartları"', ["6698:5", "6698:6"], 0],
      ['KVKK m. 6, 5 "işleme şartları"', ["6698:6", "6698:5"], 0],
      ['Dayanak TMK 2. "Dürüstlük kuralı"', ["4721:2"], 0],
    ]);
  });

  test("art arda çıplak atıflar birbirinin liste numarası değildir", () => {
    sayacli([
      ["KVKK 5. İşleme şartları; KVKK 6. Özel nitelikli veriler", ["6698:5", "6698:6"], 0],
      ["Davacı TMK 2. Davalı HMK 3. Sonuç: ret.", ["4721:2", "6100:3"], 0],
      ["KVKK 4. Genel ilkeler, KVKK 5. İşleme şartları, KVKK 6. Özel nitelikli veriler", ["6698:4", "6698:5", "6698:6"], 0],
      ["6698 sayılı KVKK 5. İşleme şartları; 6698 sayılı KVKK 6. Özel nitelikli veriler", ["6698:5", "6698:6"], 0],
      ["KVKK m. 4, 5. İşleme şartları; KVKK 6. Özel nitelikli veriler", ["6698:4", "6698:5", "6698:6"], 0],
      ["Özet: 1. Konu açıklandı.\nDayanak TMK 2. Dürüstlük kuralı; HMK 3. Görev", ["4721:2", "6100:3"], 0], // "1." başka satırda
      ["Şekil 1. Akış. Dayanak KVKK 5. İşleme şartları; KVKK 6. Özel nitelikli veriler", ["6698:5", "6698:6"], 0], // zincir birer birer gider: 1'den 5'e uzanmaz
      ["KVKK m. 4 ve 5. İşleme şartları; KVKK 6. Özel nitelikli veriler", ["6698:4", "6698:5", "6698:6"], 0],
    ]);
  });

  test("kanun adının ardındaki numara, zinciri kanunsuz bir numaraya uzanıyorsa liste numarası da olabilir: bağlanmaz, sessiz de düşmez", () => {
    const uzun = "davanın açıldığı yer, taraflar ve talep bakımından ayrıca incelenmesi gereken noktalar";
    sayacli([
      ["Özet: 1. Uygulanacak hukuk: TBK 2. Usul: HMK 3. Süre", [], 2],
      ["Tablo 4. Dayanaklar: KVKK 5. İşleme şartları; KVKK 6. Özel nitelikli veriler", [], 2], // aynı biçim, sayılar madde
      ["Özet: 1. Uygulanacak hukuk: TBK 2. Usul: HMK 3. Süre: TMK 4. Masraf", [], 3],
      [`Özet: 1. Konu, ${uzun}: TBK 2. Usul, ${uzun}: HMK 3. Süre, ${uzun}: TMK 4. Masraf`, [], 3],
      ["Özet: 1. Hukuk: TBK 2. Usul: HMK 3. Süre", [], 2],
      ["Hukuk: TBK 2. Usul: HMK 3. Süre 4. Masraf", [], 2], // ardındaki "4." kanunsuz: madde de olabilir, liste numarası da
      // Satır başındaki numaranın kaç olduğu bilinmez
      ["1. Hukuk: TBK 2. Usul: HMK 3. Süre", [], 2],
      ["4. Hukuk: TBK 5. Usul: HMK 6. Süre", [], 2],
      ["1. KVKK 5. İşleme şartları; KVKK 6. Özel nitelikli veriler", [], 2],
      ["Yargıtay 1. Hukuk Dairesine göre TMK 2. Dürüstlük kuralı; HMK 3. Görev", ["4721:2", "6100:3"], 0], // "1." dairenin
    ]);
  });

  test("uzaktaki numara komşu değildir; paragrafı aşan açık ayraç sayılmaz", () => {
    sayacli([
      [`Dava 1) Olay ${"ve ayrıntısı ".repeat(90)}TMK m. 1, 2) uyarınca`, ["4721:1", "4721:2"], 0],
      ["Kapanmamış (ayraç\n\n1) TMK m. 1, 2) TBK m. 49", ["4721:1", "6098:49"], 0],
    ]);
  });
});

describe("satır başındaki liste numarası madde numarası değildir (tur 3)", () => {
  test("«1. Madde 5» beşinci maddedir", () => {
    tablo([
      ["KVKK:\n1. Madde 5: işleme şartları", ["6698:5"]],
      ["**KVKK**\n1. **Madde 5** – İşleme şartları\n2. **Madde 10** – Aydınlatma", ["6698:5", "6698:10"]],
      ["6098 sayılı Türk Borçlar Kanunu\n1. Madde 49 uyarınca kusurlu davranan zararı giderir.\n2. Madde 72 uyarınca iki yıllık süre işler.", ["6098:49", "6098:72"]],
      ["Türk Ticaret Kanunu:\n2. Madde 18: basiret", ["6102:18"]],
      ["Türk Ticaret Kanunu\n2. Madde 18: basiret", ["6102:18"]],
      ["TBK:\n3. m. 49\n4. m. 56", ["6098:49", "6098:56"]],
      ["KVKK\n\n1. Madde 5/2\n2. Madde 6/3", ["6698:5/2", "6698:6/3"]],
      ["KVKK:\n1) Madde 5\n2) Madde 10", ["6698:5", "6698:10"]],
      ["KVKK:\n(1) Madde 5\n(2) Madde 10", ["6698:5", "6698:10"]],
      ["KVKK:\n1.Madde 5\n2.Madde 10", ["6698:5", "6698:10"]],
      ["KVKK:\n1- MADDE 5\n2- MADDE 10", ["6698:5", "6698:10"]],
      ["KVKK\n1. madde 5\n2. madde 10", ["6698:5", "6698:10"]],
      ["KVKK:\n1. m. 5\n2. md. 10", ["6698:5", "6698:10"]],
      ["KVKK:\n1. Maddeler 5 ve 6", ["6698:5", "6698:6"]],
      ["KVKK:\n1. Madde 5/2: şartlar\n2. Madde 6/3: özel nitelikli", ["6698:5/2", "6698:6/3"]],
      ["KVKK:\n1. 5. madde: işleme şartları\n2. 6. madde: özel nitelikli", ["6698:5", "6698:6"]],
      ["1. Madde 5 (6698 sayılı Kanun)\n2. Madde 49 (6098 sayılı Kanun)", ["6698:5", "6098:49"]],
      ["1. m. 5 KVKK\n2. m. 49 TBK\n3. m. 136 TCK", ["6698:5", "6098:49", "5237:136"]],
    ]);
  });

  test("«5. madde 2. fıkra»daki 5 liste numarası değil, maddedir; hangisi olduğu belli değilse bağlanmaz, sayılır", () => {
    tablo([
      ["KVKK:\n5. madde 2. fıkra\n6. madde 3. fıkra", ["6698:5/2"]],
      ["TCK:\n53. madde 1, 2 ve 3. fıkraları", ["5237:53"]],
      ["KVKK:\n5. madde 3 ve 4 üncü fıkraları", ["6698:5"]],
      ["KVKK'nın\n1. madde 2. fıkrası", ["6698:1/2"]],
      ["TBK'nın\n49. madde 2. fıkrası ile\n50. madde 1. fıkrası", ["6098:49/2", "6098:50/1"]],
      ["TCK:\n53. madde 2/a bendi", ["5237:53"]],
      ["TBK:\n72. madde 2 yıllık zamanaşımı öngörür", ["6098:72"]],
      ["6098 sayılı Türk Borçlar Kanunu'nun\n49. Madde 2. fıkrası uyarınca", ["6098:49/2"]],
      ["TÜRK BORÇLAR KANUNU'NUN\n49. MADDE 2. FIKRASI", ["6098:49/2"]],
      ["TBK'nın 49 ve\n50. m. 1 fıkra", ["6098:49", "6098:50/1"]],
    ]);
    sayacli([
      ["KVKK:\n1. Madde 5. fıkra", [], 1],
      ["KVKK:\n1. madde 2. fıkra\n2. madde 1. fıkra", [], 2],
      ["KVKK'nın anılan madde 2. fıkrası", [], 0], // maddenin numarası yazmıyor
    ]);
  });

  test("numaralı satırdaki kanun, sonraki satırın numarasını madde diye almaz", () => {
    sayacli([
      "Uygulanacak mevzuat:\n1. KVKK\n2. TBK\n3. TCK", "Uygulanacak mevzuat:\n1) 6698 sayılı KVKK\n2) 6098 sayılı TBK", "1- KVKK\n2- TBK\n3- TCK", "1. KVKK 2. TBK 3. TCK", "Mevzuat: 1) KVKK 2) TBK 3) TCK",
      "1. Uygulanacak hukuk: TBK\n2. Görevli mahkeme: iş mahkemesi", "1. Uygulanacak mevzuat: KVKK\n2. Hukuki değerlendirme\n3. Ceza sorumluluğu", "Dayanağımız TBK\n2. İdari para cezası", "1. KVKK\n2. Yönetmelik\n3. Tebliğ",
    ].map((metin) => [metin, [], 0]));
    tablo([
      ["1. KVKK m. 5\n2. TBK m. 49", ["6698:5", "6098:49"]],
      ["1. KVKK 5\n2. TBK 49", ["6698:5", "6098:49"]],
      ["1. TBK 49. madde\n2. TCK 53. madde", ["6098:49", "5237:53"]],
      ["1. KVKK 5. TBK 49", ["6698:5", "6098:49"]],
      ["1. KVKK 2 ve 3", ["6698:2", "6698:3"]],
    ]);
  });

  test("numaralı listede sıra atlayan numara madde değildir; bölünmüş atıf da olabileceği için sayılır (tur 4)", () => {
    sayacli([
      ["9. Uygulanacak hukuk: TBK\n11. Görevli mahkeme", [], 1],
      ["9. Uygulanacak hukuk: TBK\n11. Görevli mahkeme: iş mahkemesi", [], 1],
      ["9) Uygulanacak hukuk: TBK\n25) Görevli mahkeme", [], 1],
      ["1. Uygulanacak hukuk: TBK\n10. görevli mahkeme", [], 1],
      ["1. Uygulanacak hukuk: TBK\n\n10. görevli mahkeme", [], 0], // boş satırdan sonra bölünmüş atıf olmaz
      ["9. Uygulanacak hukuk\nSözleşmeye uygulanacak kanun TBK\n11. Görevli mahkeme", [], 1],
      ["9. m. 7 İİK, m. 5 KVKK\n11. Görevli mahkeme", ["2004:7", "6698:5"], 1],
      ["9- m. 7 İİK, m. 5 KVKK\n11- Görevli mahkeme", ["2004:7", "6698:5"], 1],
      ["9. Uygulanacak hukuk: TBK\n11. Görevli mahkeme\n12. Yürürlük: TMK\n13. Tebligat", [], 1], // sıra 11'den sürer
      ["9. Uygulanacak hukuk: TBK\n11. KVKK m. 5", ["6698:5"], 0], // kanunla başlayan satırın sayısı madde olamaz
      ["8. Süre\n9. Uygulanacak hüküm TBK\n49. Davanın kabulü gerekir", [], 1],
    ]);
    // Gerçekten bölünmüş atıf listenin içinde de bağlıdır
    tablo([
      ["8. Süre\n9. Uygulanacak hüküm 6098 md.\n49. Davanın kabulü gerekir", ["6098:49"]],
      ["8. Süre\n9. Uygulanacak hüküm TBK m.\n49. Davanın kabulü gerekir", ["6098:49"]],
      ["8. Süre\n9. Dayanak TBK\n49. maddesi", ["6098:49"]],
      ["8. Süre\n9. Dayanak TBK'nın\n49. hükmü", ["6098:49"]],
      ["8. Süre\n9. Dayanak TBK\n49. ve 50. maddeleri", ["6098:49", "6098:50"]],
      ["8. Süre\n9. Dayanak TBK\n49. uyarınca karar verilmelidir", ["6098:49"]],
      ["8. Süre\n9. Dayanak TBK\n49. hükmü haksız fiili düzenler", ["6098:49"]],
      ["Uygulanacak hüküm TBK\n49. Davanın kabulü gerekir", ["6098:49"]],
    ]);
  });

  test("alt başlığın («9.2.», «a)», «IX.») altındaki numara da liste numarası olabilir: bağlanmaz, sayılır (tur 5)", () => {
    sayacli([
      ["9.2. Uygulanacak hukuk: TBK\n10. YETKİ", [], 1],
      ["9.2 Uygulanacak hukuk: TBK\n10. YETKİ", [], 1],
      ["9.2.1) Uygulanacak hukuk: Türk Borçlar Kanunu\n10) Yetki", [], 1],
      ["a) Uygulanacak hukuk: TBK\n10. YETKİ", [], 1],
      ["IX. Uygulanacak hukuk: TBK\n10. YETKİ", [], 1],
      // Bölünmüş atıf bağlı kalır
      ["9.2. Dayanak TBK\n49. maddesi", ["6098:49"], 0],
      ["9.2. Dayanak TBK\n49. uyarınca karar verilmelidir", ["6098:49"], 0],
      ["a) Dayanak TBK m.\n49. Davanın kabulü gerekir", ["6098:49"], 0],
      ["Uygulanacak hüküm TBK\n49. Davanın kabulü gerekir", ["6098:49"], 0],
    ]);
  });

  test("numaralı satırın altındaki tireli liste onun kanunundandır; aynı düzeydeki numaralı satır değildir", () => {
    tablo([
      ["1. KVKK\n- Madde 5\n- Madde 6\n2. TBK\n- Madde 49", ["6698:5", "6698:6", "6098:49"]],
      ["1. KVKK\n- m. 5\n- m. 6\n\n2. TBK\n- m. 49", ["6698:5", "6698:6", "6098:49"]],
      ["1. **KVKK**\n   - **m. 5**: işleme şartları\n2. **TBK**\n   - **m. 49**: haksız fiil", ["6698:5", "6098:49"]],
      ["1. KVKK\nMadde 5 – İşleme şartları\n2. TBK\nMadde 49 – Haksız fiil", ["6698:5", "6098:49"]],
      ["- TBK\n  1. m. 49\n  2. m. 56", ["6098:49", "6098:56"]],
    ]);
    sayacli([["1. KVKK\n2. Madde 49", [], 1]]);
  });

  test("bölünmüş cümlenin satırı liste değildir", () => {
    tablo([
      ["6698 sayılı Kanunun\n5. maddesi uyarınca", ["6698:5"]],
      ["KVKK'nın\n5. Madde uyarınca", ["6698:5"]],
      ["KVKK:\n5. madde", ["6698:5"]],
      ["KVKK'nın\n5. madde 3 ve 4 üncü fıkraları", ["6698:5"]],
      ["6698 sayılı Kanunun 4. ve\n5. maddeleri", ["6698:4", "6698:5"]],
      ["TBK'nın\n49. vd. maddeleri", ["6098:49"]],
      ["KVKK'nın\n5-a maddesi", ["6698:5"]],
      ["Yargıtay\n1. Hukuk Dairesi 2015/1234 E., 2016/5678 K.", ["Y|1. Hukuk Dairesi|2015/1234|2016/5678"]],
      ["Emsal: Yargıtay\n9. HD, 2015/1234 E., 2016/5678 K.", ["Y|9. Hukuk Dairesi|2015/1234|2016/5678"]],
      ["Yargıtay 9. HD'nin\n12. 03. 2020 tarihli, 2019/1 E., 2020/2 K. sayılı kararı", ["Y|9. Hukuk Dairesi|2019/1|2020/2|2020-03-12"]],
    ]);
  });

  test("satır sonunda yarım kalan madde anışının numarası liste numarası değildir (tur 3 eki)", () => {
    tablo([
      ["Davacı, haksız fiil hükümlerine (TBK m.\n49) dayanmaktadır.", ["6098:49"]],
      ["Uygulanacak hüküm TBK m.\n49. Davanın kabulü gerekir.", ["6098:49"]],
      ["Davacı, haksız fiil hükümlerine (TBK m. 49 ve\n50) dayanmaktadır.", ["6098:49", "6098:50"]],
      ["Uygulanacak hüküm TBK m.\n1. Davanın kabulü gerekir.", ["6098:1"]],
      ["Uygulanacak hüküm TBK madde\n49. Davanın kabulü gerekir.", ["6098:49"]],
      ["Dava şartları (HMK md.\n119) yoktur. Usul (HMK md.\n19) tamamdır.", ["6100:119", "6100:19"]],
      ["Açık rıza (KVKK §\n5) yoktur. Haksız fiil (TBK art.\n49) vardır.", ["6698:5", "6098:49"]],
      ["Açık rıza şartı KVKK §\n5. Başvuru reddedilmiştir.", ["6698:5"]],
      ["Dürüstlük kuralı (TMK\n2) gereği", ["4721:2"]],
      ["TBK m. 49 ila\n52. Zarar hesaplanır.", ["6098:49", "6098:52"]],
      ["Haksız fiil (TBK m. 49,\n50) ve veri işleme (KVKK m. 5,\n6 ve\n7) ayrıdır.", ["6098:49", "6098:50", "6698:5", "6698:6", "6698:7"]],
      ["Haksız fiil (TBK\n49) vardır. Uygulanacak hüküm TBK\n50. Davanın kabulü gerekir.", ["6098:49", "6098:50"]],
      ["TBK m. 49 ve\n50) uyarınca", ["6098:49", "6098:50"]],
      ["TBK'nın 49 ve\n50. hükümleri", ["6098:49", "6098:50"]],
      ["TMK m. 2 ve\n1) uyarınca", ["4721:2", "4721:1"]],
      ["KVKK'nın\n5. hükmü uyarınca", ["6698:5"]],
      ["TBK'nın\n49. Hükmü uyarınca, TMK'nın\n1. hükmü uyarınca", ["6098:49", "4721:1"]],
      // Listenin sıradaki numarasına denk gelse de işareti listeninki değil
      ["5. Sonuç bölümü\nVeri işleme (KVKK m. 5,\n6) hukuka uygundur.", ["6698:5", "6698:6"]],
      ["5. Sonuç: veri işleme (KVKK m. 5,\n6) hukuka uygundur.", ["6698:5", "6698:6"]],
      ["Dayanak TBK 49. Olayda TBK m. 49 ila\n50. Zarar hesaplanır.", ["6098:49", "6098:50"]],
      // Bağlaçla ya da virgülle süren listenin son maddesi cümle sonunda da bağlanır (tur 4)
      ["KVKK m. 5 ve\n6. Bu nedenle başvuru reddedilmiştir.", ["6698:5", "6698:6"]],
      ...["ve", "veya", "ile"].map((bag) => [`TBK m. 49 ${bag}\n50. Zarar hesaplanır.`, ["6098:49", "6098:50"]] as [string, string[]]),
      ["TBK m. 49,\n50. Bu nedenle dava kabul edilmiştir.", ["6098:49", "6098:50"]],
    ]);
    // Tek satırda yazılınca da bağlanmayan madde sayılır
    sayacli([
      ["KVKK m. 5 ve\n6. Başvuru reddedilmiştir.", ["6698:5"], 1],
      ["KVKK\n18. 19. ve 20. maddeleri uyarınca", ["6698:18"], 2],
      ["TBK m. 49 –\n50. Zarar hesaplanır.", ["6098:49"], 1],
      ["6098 sayılı Kanunun\n49. 50. ve 51. maddeleri", [], 2],
      ["6098 sayılı Kanunun\n49. hükmü uyarınca", [], 1],
    ]);
  });

  test("numarası sonraki satırda kalan kanun, önceki kanunun maddesi sanılmaz (tur 3 eki)", () => {
    tablo([
      ["6698 m. 5, 6; 6098 md.\n49. Zarar giderilir.", ["6698:5", "6698:6", "6098:49"]],
      ["5651 m. 5, 8; 5326 m.\n17. Bildirim usulü ayrıdır.", ["5651:5", "5651:8", "5326:17"]],
      ["5326 m. 3, 8, 15, 17; 5237 m.\n20. Kural denetimi yapıldı.", ["5326:3", "5326:8", "5326:15", "5326:17", "5237:20"]],
    ]);
  });

  test("yalnız kanun adı olan satırın altındaki sırasız numara bağlanmaz ama sayılır (tur 3 eki)", () => {
    sayacli([
      ["TBK\n49. Haksız fiil", [], 1],
      ["## KVKK\n5. İşleme şartları\n6. Özel nitelikli veriler", [], 1],
      ["- 6698 sayılı KVKK\n5) İşleme şartları", [], 1],
      ["**KVKK (6698):**\n5. İşleme şartları", [], 1],
      ["Türk Borçlar Kanunu\n49. Haksız fiil", [], 1],
      // Gerçek liste: 1'den başlar ya da önceki numarayı sürdürür
      ["TBK\n1. Giriş\n2. Haksız fiil", [], 0],
      ["## TBK\n1. Haksız fiil\n## KVKK\n2. Aydınlatma", [], 0],
      ["KVKK\n2. TBK", [], 0],
      ["KVKK\n3. Madde 5\n4. Madde 10", ["6698:5", "6698:10"], 0],
      // Sayılan numara liste numarası yerine geçmez: ardındaki "50" yine maddenindir
      ["TBK\n49. Haksız fiil\nOlayda TBK m. 49 ila\n50. Zarar hesaplanır.", ["6098:49", "6098:50"], 1],
    ]);
  });

  test("bağlaçla ya da virgülle biten satırdan sonra sırası tutan numara yine liste numarasıdır (tur 3 eki)", () => {
    sayacli([
      ["1. KVKK m. 5,\n2. TBK m. 49 ve\n3. TCK m. 136 uygulanır.", ["6698:5", "6098:49", "5237:136"], 0],
      ["Dayanak: 1. KVKK m. 5,\n2. TBK m. 49", ["6698:5", "6098:49"], 0],
      ["1. KVKK m. 5 şartları arar\nve açık rızayı düzenler, m. 6 ve\n2. TBK m. 49", ["6698:5", "6098:49"], 1],
      ["Mevzuat (özetle:\n1) KVKK\n2) TBK\n3) TCK)", [], 0],
      ["KVKK ilgili madde:\n1. Açık rıza\n2. Aydınlatma", [], 0],
      ["10. Uygulanacak hukuk: TBK\n11. Görevli mahkeme", [], 0],
      ["1. KVKK'da uygulanacak madde\n2. Görevli mahkeme", [], 0],
      ["İlgili hükümler (KVKK:\n1) Açık rıza\n2) Aydınlatma)", [], 0],
      ["Veri işleme (KVKK\n(2) Aydınlatma yükümlülüğü)", [], 0],
      ["Veri işleme (KVKK\n\nDayanağımız TBK\n2) İdari para cezası", [], 0], // açık ayraç paragrafla biter
      ["1. KVKK m. 5 ve\n2. TBK m. 49", ["6698:5", "6098:49"], 0],
      ["Hükümler,\n1. KVKK m. 5\n2. TBK m. 49", ["6698:5", "6098:49"], 0],
      ["Hükümler,\n1. KVKK\n2. TBK", [], 0],
      // Virgülün önünde madde yok: "1" yeni listenin başıdır
      ["CMUK'nun 322. maddesi gereğince,\n1. Hükmün 6. fıkrasında \"50(1)-a bendi\" ibaresinin eklenmesine", ["1412:322"], 0],
      ["İstem yerinde görüldüğünden,\n1- Kararın CMK'nın 309. maddesi uyarınca bozulmasına,\n2- Anılan maddenin 4/d fıkrası gereğince işlem yapılmasına", ["5271:309"], 0],
      ["KVKK'nın\n1. Açık rıza\n2. Aydınlatma", [], 0],
      ["1. KVKK'nın\n2. TBK'nın\n3. TCK'nın hükümleri", [], 0],
      // "1. Madde 5"te sayı maddenin değildir; önceki satırın ne ile bittiği bunu değiştirmez
      ["İlgili hükümler (KVKK:\n1) Madde 5\n2) Madde 10)", ["6698:5", "6698:10"], 0],
      ["KVKK'nın\n1. Madde 5,\n2. Madde 10", ["6698:5", "6698:10"], 0],
      ["KVKK m. 5 ve\n2. Madde 10", ["6698:5"], 1],
    ]);
  });

  test("art arda iki satırın atfı birbirine karışmaz", () => {
    tablo([
      ["Madde 5, 6698 sayılı Kanun\nMadde 49, 6098 sayılı Kanun", ["6698:5", "6098:49"]],
      ["m. 5, KVKK\nm. 49, TBK\nm. 136, TCK", ["6698:5", "6098:49", "5237:136"]],
      ["KVKK m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["KVKK m. 5 ve m. 6\n6098 sayılı Kanun hükümleri", ["6698:5", "6698:6"]],
      ["KVKK m. 5 ve m. 6\nTürk Borçlar Kanunu hükümleri", ["6698:5", "6698:6"]],
      [`KVKK:\n- m. 5 – ${"işleme şartları ".repeat(18)}\n- m. 6\nTBK hükümleri saklıdır`, ["6698:5", "6698:6"]],
      ["**KVKK**\n- m. 5\n- m. 6\n**TBK**\n- m. 49\n- m. 50", ["6698:5", "6698:6", "6098:49", "6098:50"]],
      ["Olayda m. 49\nTBK uyarınca uygulanır", ["6098:49"]], // metinde başka kanun yok: satır sonu cümlenin içindedir
    ]);
  });

  test("kanunu ardında yazan madde satır sonuna gelince önceki kanuna bağlanmaz (tur 3 eki)", () => {
    tablo([
      ["m. 5 KVKK, m. 49\nTBK", ["6698:5", "6098:49"]],
      ["m. 114 HMK, m. 49\nTBK uyarınca", ["6100:114", "6098:49"]],
      ["m. 5 KVKK, m. 49 TBK, m. 136\nTCK uyarınca", ["6698:5", "6098:49", "5237:136"]],
      ["1. Haksız fiil: m. 5 KVKK, m. 49\nTBK", ["6698:5", "6098:49"]],
      ["- Haksız fiil: m. 5 KVKK, m. 49\nTBK", ["6698:5", "6098:49"]],
      ["m. 5 (KVKK), m. 49\nTBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5, KVKK; m. 49\nTBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5 KVKK ve m. 49\nTBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5 KVKK / m. 49\nTBK", ["6698:5", "6098:49"]],
      ["m. 5 KVKK - m. 49\nTBK", ["6698:5", "6098:49"]],
      ["m. 5 KVKK hükmü, m. 49\nTBK hükmü", ["6698:5", "6098:49"]],
      ["m. 5 6698 sayılı Kanun, m. 49\n6098 sayılı Kanun uyarınca", ["6698:5", "6098:49"]],
      ["m. 5 Kişisel Verilerin Korunması Kanunu, m. 49\nTürk Borçlar Kanunu uyarınca", ["6698:5", "6098:49"]],
      ["m. 5 Türk Borçlar Kanunu, m. 49\nTürk Ceza Kanunu uyarınca", ["6098:5", "5237:49"]],
      ["m. 5 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK), m. 49\nTBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5 KVKK,\nm. 49\nTBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5, 6 KVKK, m. 49\nTBK uyarınca", ["6698:5", "6698:6", "6098:49"]],
      ["m. 5 ve 6 KVKK, m. 49\nTBK uyarınca", ["6698:5", "6698:6", "6098:49"]],
      ["m. 5-7 KVKK, m. 49\nTBK uyarınca", ["6698:5", "6698:7", "6098:49"]],
      ["m. 5-a KVKK, m. 49\nTBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5'inci KVKK, m. 49\nTBK uyarınca", ["6698:5", "6098:49"]],
      ["m. 5 Türkiye Cumhuriyeti Anayasası, m. 49\nTBK uyarınca", ["2709:5", "6098:49"]],
      ["m. 5 2709 sayılı T.C. Anayasası, m. 49\nTBK uyarınca", ["2709:5", "6098:49"]],
      ["m. 5/2-f KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"]],
      ["m. 12/A-1 KVKK, m. 49\nTBK uyarınca", ["6698:12/A/1", "6098:49"]],
    ]);
    // Kanun kendinden sonraki maddenindir ya da önündeki maddenin sahibi başka: satır sonu sınırdır
    tablo([
      ["KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["TBK m. 49, KVKK, m. 5 ve m. 6\nTCK hükümleri", ["6098:49", "6698:5", "6698:6"]],
      ["TBK m. 49. KVKK, m. 5 ve m. 6\nTCK hükümleri", ["6098:49", "6698:5", "6698:6"]],
      ["m. 5 KVKK, TBK m. 49\nTCK hükümleri", ["6698:5", "6098:49"]],
      ["m. 5 KVKK. TBK m. 49\nTCK hükümleri", ["6698:5", "6098:49"]],
      ["KVKK uyarınca m. 5, TBK, m. 49\nTCK hükümleri", ["6698:5", "6098:49"]],
      ["Madde 5\n\nTBK, m. 49\nTCK hükümleri", ["6098:49"]],
      ["Olayda m. 49 uyarınca karar verilmiştir. KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["Olayda m. 49 f. 2. KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
    ]);
    // Kanunun numarası, adı ve kısaltması tek kanundur
    tablo([["m. 5 6698 sayılı K. (KVKK), m. 49\nTBK uyarınca", ["6698:5", "6098:49"]]]);
    sayacli([
      ["- m. 5 KVKK, işleme şartları\n- m. 6\nTBK hükümleri saklıdır", ["6698:5"], 1],
      // Ayraçsız zincir iki yöne de okunur; yönünü ilk halkası belirler. Tek satırda da sayılır
      ["m. 5 KVKK m. 49\nTBK", [], 2],
      ["5. madde (KVKK), m. 49\nTBK uyarınca", ["6098:49"], 1],
      ["Madde 5, Türk Borçlar Kanunu; madde 49\nTCK uyarınca", ["6098:5"], 1],
      ["Olayda m. 49. KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"], 1],
      ["m. 5 KVKK\nm. 49\nTBK", [], 2],
      ["m. 5 KVKK m. 49 TBK m. 136\nTCK", [], 3],
      ["m. 5 KVKK m. 49 TBK, m. 136\nTCK uyarınca", ["5237:136"], 2],
      ["m. 5 KVKK ve m. 49, m. 50\nTBK uyarınca", ["6698:5", "6098:50"], 1],
      ["m. 5 (KVKK) m. 49\nTBK", ["6698:5", "6098:49"], 0],
      ["KVKK m. 5 TBK m. 49\nTCK hükümleri", ["6698:5", "6098:49"], 0],
      ["m. 5, TBK m. 49\nTCK hükümleri", ["6098:49"], 1],
      ["5237 sayılı TCK'nın 53, 62 ve 63. maddeleri, 5271 sayılı CMK, m. 223\n6100 sayılı Kanun", ["5237:53", "5237:62", "5237:63", "5271:223"], 0],
    ]);
  });
});

describe("ilk kanunun önündeki ilgisiz madde düz zinciri ters çevirmez (tur 3 eki)", () => {
  test("madde kanuna bitişik değilse o kanunun değildir: satır sonu sınır kalır", () => {
    tablo([
      ["Yönetmeliğin 7. maddesinde KVKK m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["Sözleşmenin 9. maddesi gereği Kişisel Verilerin Korunması Kanunu (KVKK) m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["AİHS m. 8\nKVKK m. 5, m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      // Kanundan sonra ayraç var: öndeki maddenin başka bir metnin olduğu ekinden, ardındaki sözden ya da sahibinden bellidir
      ["Olayda 7. maddesinde KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["Olayda m. 9'daki KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["Olayda m. 8 ve KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["Olayda m. 9 uyarınca KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["AİHS m. 8 KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["Olayda 9. maddesinin 2. fıkrasında KVKK, m. 5 ve m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      // Kanunun ardında kendi maddesi yazıyor
      ["Madde 9 – KVKK (6698) m. 5, m. 6\nTBK hükümleri", ["6698:5", "6698:6"]],
      ["Madde 9 – Dayanak: KVKK m. 5, m. 6\nTBK genel hükümleri saklıdır.", ["6698:5", "6698:6"]],
      ["AİHS m. 8 ve KVKK m. 5, m. 6\nTBK", ["6698:5", "6698:6"]],
      ["TBK, m. 49, TCK, m. 5\nHMK hükümleri", ["6098:49", "5237:5"]],
      ["Sözleşmenin 9. maddesi ve Türk Borçlar Kanunu m. 5, m. 6\nTCK", ["6098:5", "6098:6"]],
      ["madde 9: KVKK m. 5, m. 6\nTBK", ["6698:5", "6698:6"]],
      ["TBK m. 5, m. 6\nFikir ve Sanat Eserleri Kanunu hükümleri", ["6098:5", "6098:6"]],
      ["TBK m. 49, m. 50, KVKK, m. 5 ve m. 6\nTCK hükümleri", ["6098:49", "6098:50", "6698:5", "6698:6"]],
      ["TBK m. 8/A, m. 9 TCK m. 49\nİYUK uyarınca", ["6098:8/A", "6098:9", "5237:49"]],
      ["TBK m. 5-a, m. 6 TCK m. 49\nİYUK uyarınca", ["6098:5", "6098:6", "5237:49"]],
      ["Olayda m. 5; TCK, m. 49\nİYUK uyarınca", ["5237:49"]],
      ["m. 5 uyarınca verildi. Kurul TCK, m. 49\nİYUK uyarınca", ["5237:49"]],
    ]);
    sayacli([
      ["Olayda m. 5. (TCK m. 49\nİYUK uyarınca", ["5237:49"], 1],
      ["m. 5, m. 6. Türk Ceza Kanunu, m. 49\n2004 sayılı Kanun", ["5237:49"], 1],
    ]);
  });

  test("«m. 9 KVKK'ya aykırı»: madde başka bir metnin de olabilir, sayılır (tur 4)", () => {
    sayacli([
      ["m. 9 KVKK'ya aykırı, m. 6\nTBK'ya aykırıdır", [], 2],
      ["m. 9 KVKK'ya aykırı, m. 6 TBK'ya uygundur", [], 2],
    ]);
    tablo([
      ["m. 5 KVKK'ya göre rıza aranmaz", ["6698:5"]],
      ["KVKK m. 5 hükmü TBK'ya aykırı değildir", ["6698:5"]],
      ["Sözleşme KVKK m. 5'e aykırı", ["6698:5"]],
    ]);
  });

  test("«m. 5 / 6698 sayılı Kanun, m. 49⏎TBK»: eğik çizgiyle ters yazımda satır sonundaki madde öndeki kanuna bağlanmaz (tur 4)", () => {
    sayacli([
      ["m. 5 / 6698 sayılı Kanun, m. 49\nTBK", [], 2],
      ["5. madde / 6698 sayılı Kişisel Verilerin Korunması Kanunu, m. 49\nTBK", [], 2],
      ["m. 5, 6 / 6698 s. Kanun, m. 49\nTBK", [], 3],
    ]);
    tablo([
      ["AİHS m. 8 / 6698 sayılı Kanun, m. 6\nTBK hükümleri", ["6698:6"]],
      ["m. 5 / 6698 sayılı Kanun m. 6\nTBK hükümleri", ["6698:6"]],
      ["TBK m. 49 / 6698 sayılı Kanun, m. 5\nHMK hükümleri", ["6098:49", "6698:5"]],
      ["TBK m. 49 / 4721 sayılı Kanun m. 23\nHMK hükümleri", ["6098:49", "4721:23"]],
      ["TBK m. 49; m. 50 / 6698 sayılı Kanun, m. 5\nHMK hükümleri", ["6098:49", "6098:50", "6698:5"]],
      ["Olayda 6698 sayılı Kanun, m. 5\nTBK hükümleri", ["6698:5"]],
    ]);
    // ters zincirin çizgiyle süren halkası: satır sonundaki m. 2, 6098'in değildir
    expect(ayikla("m. 5 KVKK, m. 49 / 6098 sayılı Kanun, m. 2\nTMK")).not.toContain("6098:2");
  });

  test("maddeyi ardındaki kanundan ayıran «gereği», «için», «ilişkin» sözü de tanınır (tur 4)", () => {
    for (const soz of ["uyarınca", "gereği", "için", "ilişkin", "kadar"]) tablo([[`m. 8 ${soz} KVKK, m. 6\nTBK hükümleri`, ["6698:6"]]]);
  });

  test("yönü belli olmayan satır sonunda madde iki kanuna da bağlanmaz, sayılır", () => {
    sayacli([
      // İlk madde ardındaki kanunun olabilir, sözleşmenin başlığı da
      ["Madde 5 – KVKK, madde 49\nTBK uyarınca", [], 2],
      ["Madde 5: KVKK, madde 49\nTBK uyarınca", [], 2],
      ["m. 5: KVKK, m. 49\nTBK uyarınca", [], 2],
      ["Madde 5 KVKK, m. 49\nTBK uyarınca", [], 2],
      ["5. madde KVKK, m. 49\nTBK uyarınca", [], 2],
      ["5. ve 6. maddeler KVKK, m. 49\nTBK uyarınca", [], 3],
      ["5. maddesinin 2. fıkrası KVKK, m. 49\nTBK uyarınca", [], 2],
      ["5. maddenin 2. fıkrası KVKK, m. 49\nTBK uyarınca", [], 2],
      // Maddeyle kanunun arasına im, söz ya da satır sonu girmiş
      ["m. 5 | KVKK, m. 49\nTBK uyarınca", [], 2],
      ["m. 5 bkz. KVKK, m. 49\nTBK uyarınca", [], 2],
      ["m. 5 bkz. KVKK; m. 49\nTBK uyarınca", [], 2],
      ["m. 5 hükmü (KVKK), m. 49\nTBK uyarınca", [], 2],
      ["m. 5, KVKK, m. 49\nTBK uyarınca", [], 2],
      ["m. 5\nKVKK, m. 49\nTBK uyarınca", ["6698:5"], 1],
      ["- m. 5 bkz. KVKK, m. 49\nTBK uyarınca", [], 2],
      // Kanunun iki yanında da madde yazıyor
      ["m. 9 KVKK m. 5 ve m. 6\nTBK hükümleri", ["6698:5"], 2],
      ["m. 9 KVKK uyarınca m. 5 ve m. 6\nTBK hükümleri", ["6698:5"], 2],
    ]);
  });

  test("numaralı kanun satırının altındaki sırasız kanun satırı madde değildir", () => {
    sayacli([["10. KVKK\n12. TBK", [], 0]]);
  });
});

describe("ters yazımda maddeyle kanunu arasına söz girince satır sonu sınır olmaz (tur 3 eki)", () => {
  const YAZIMLAR: [string, string[], number][] = [
    ["m. 5 f. 2 KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m. 5 fıkra 2 KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m. 5 f.2 KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m. 5, f. 2 KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m. 5/1, 2 KVKK, m. 49\nTBK uyarınca", ["6698:5", "6098:49"], 0],
    ["m. 5 (2) KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m. 5(2) KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m. 5 f. 2 b. f KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m. 5 f. 2 bent f KVKK, m. 49\nTBK uyarınca", ["6698:5/2", "6098:49"], 0],
    ["m.5 KVKK,m.49\nTBK uyarınca", ["6698:5", "6098:49"], 0],
    ["geçici m. 1 KVKK, m. 49\nTBK uyarınca", ["6698:geçici 1", "6098:49"], 0],
    ["ek m. 1 KVKK, m. 49\nTBK uyarınca", ["6698:ek 1", "6098:49"], 0],
    // İlk madde kanununa bağlanamıyor: sayılır
    ["m. 5 vd. KVKK, m. 49\nTBK uyarınca", ["6098:49"], 1],
    ["m. 5 ve devamı KVKK, m. 49\nTBK uyarınca", ["6098:49"], 1],
    ["m. 5 [KVKK], m. 49\nTBK uyarınca", ["6098:49"], 1],
    ["m. 5 «KVKK», m. 49\nTBK uyarınca", ["6098:49"], 1],
    ["m. 5 \"KVKK\", m. 49\nTBK uyarınca", ["6098:49"], 1],
  ];

  test("önceki kanuna bağlanmaz", () => {
    sayacli(YAZIMLAR);
  });

  test("aynı söz tek satırda nasıl okunuyorsa öyle okunur", () => {
    const oku = (metin: string) => {
      const { atiflar, cozulemeyenKanunMaddesi } = atiflariAyiklaDetay(metin);
      return { atiflar, cozulemeyenKanunMaddesi };
    };
    for (const metin of [...YAZIMLAR.map(([m]) => m), "m. 5 hükmü ile KVKK'nın amacı, m. 49\nTBK uyarınca"]) expect(oku(metin), metin).toEqual(oku(metin.replace("\n", " ")));
  });
});

describe("atfın metindeki sözü: ajan yanlış bağlamayı kendisi görsün (tur 3)", () => {
  /** Atfın kısa yazımı → metindeki sözü. */
  const sozler = (metin: string): Record<string, string> => {
    const { atiflar, yerler } = atiflariAyiklaDetay(metin);
    return Object.fromEntries(atiflar.map((a) => [kisa(a), yerler.get(atifAnahtari(a))!]));
  };

  test("söz kanunun anıldığı yerden maddenin sonuna kadardır; madde öndeyse ondan başlar", () => {
    for (const [metin, beklenen] of [
      ["Buna göre KVKK m. 5 uyarınca", { "6698:5": "KVKK m. 5" }],
      ["6698 sayılı Kişisel Verilerin Korunması Kanunu'nun 5. maddesinin 2. fıkrası uyarınca", { "6698:5/2": "6698 sayılı Kişisel Verilerin Korunması Kanunu'nun 5. maddesinin 2. fıkrası" }],
      ["TBK'nın haksız fiile ilişkin 49. maddesi", { "6098:49": "TBK'nın haksız fiile ilişkin 49. maddesi" }],
      ["Olayda m. 49 TBK uygulanır", { "6098:49": "m. 49 TBK" }],
      ["Olayda m. 49 (TBK) uygulanır", { "6098:49": "m. 49 (TBK)" }],
      ["Şartlar (KVKK (m. 5)) aranır", { "6698:5": "KVKK (m. 5)" }],
      ["CMK 231 gereğince", { "5271:231": "CMK 231" }],
      ["İİK'nın 366. ve HUMK'nun 438. maddeleri", { "2004:366": "İİK'nın 366.", "1086:438": "HUMK'nun 438. maddeleri" }],
    ] as [string, Record<string, string>][]) expect.soft(sozler(metin), metin).toEqual(beklenen);
  });

  test("söz sözcüğün ortasında bitmez", () => {
    expect.soft(sozler("6698 sayılı Kanun'un 5. maddesinin 100. fıkrası")).toEqual({ "6698:5": "6698 sayılı Kanun'un 5. maddesinin 100. fıkrası" });
    expect.soft(sozler("6698 sayılı Kişisel Verilerin Korunması Kanunu'nun veri işleme şartlarını düzenleyen ve açık rızayı esas alan 5. maddesinin 100. fıkrası")).toEqual({
      "6698:5": "6698 sayılı Kişisel Verilerin Korunması Kanunu'nun … 5. maddesinin 100. fıkrası",
    });
  });

  test("listede ve zincirde söz kanundan başlar, o maddeyle biter", () => {
    expect.soft(sozler("3713 sayılı Kanunun 3, 5/1, 53 maddeleri")).toEqual({ "3713:3": "3713 sayılı Kanunun 3", "3713:5/1": "3713 sayılı Kanunun 3, 5/1", "3713:53": "3713 sayılı Kanunun 3, 5/1, 53 maddeleri" });
    expect.soft(sozler("KVKK m. 5/2; m. 6/3")).toEqual({ "6698:5/2": "KVKK m. 5/2", "6698:6/3": "KVKK m. 5/2; m. 6/3" });
  });

  test("numarası tanımdan gelen atıfta da kanunun o yerdeki anılışı görünür", () => {
    expect(sozler("6762 sayılı TTK yürürlükteydi. TTK m. 20 uygulanır")).toEqual({ "6762:20": "TTK m. 20" });
  });

  test("söz okunabilir metindendir: büyük harf ve Türkçe karakter durur, satır sonu boşluk olur, Markdown imi atılır", () => {
    expect.soft(sozler("İYUK'un\n54.\nMADDESİ")).toEqual({ "2577:54": "İYUK'un 54. MADDESİ" });
    expect.soft(sozler("[KVKK](https://ornek.test/kvkk) **m. 5**")).toEqual({ "6698:5": "KVKK m. 5" });
  });

  test("başlığın altındaki listede kanunla madde arasındaki liste imi « … » olur", () => {
    expect.soft(sozler("**KVKK**\n1. **Madde 5**\n2. **Madde 10**")).toEqual({ "6698:5": "KVKK … Madde 5", "6698:10": "KVKK … Madde 5 … Madde 10" });
    expect.soft(sozler("TBK:\n- m. 49 – haksız fiil\n- m. 56")).toEqual({ "6098:49": "TBK: … m. 49", "6098:56": "TBK: … m. 49 – haksız fiil … m. 56" });
  });

  test("120 karakteri aşan sözde iki uç kalır", () => {
    const uzak = `TBK\n- m. 49 – ${"kusurlu ve hukuka aykırı bir fiille başkasına zarar verenin sorumluluğu; ".repeat(3)}\n- m. 56 – manevi tazminat`;
    expect.soft(sozler(uzak)).toMatchObject({ "6098:56": "TBK … m. 56" });
    const uzunAd = "5651 sayılı İnternet Ortamında Yapılan Yayınların Düzenlenmesi ve Bu Yayınlar Yoluyla İşlenen Suçlarla Mücadele Edilmesi Hakkında Kanun'un 8. maddesi";
    const soz = sozler(uzunAd)["5651:8"]!;
    expect.soft(soz.length).toBeLessThanOrEqual(120);
    expect.soft(soz).toMatch(/^5651 sayılı İnternet .* … .* Kanun'un 8\. maddesi$/);
  });

  test("uzun listede her maddenin sözünde kendi numarası ve kanunu vardır", () => {
    const liste = Array.from({ length: 40 }, (_, i) => i + 101).join(", ");
    for (const [metin, orta, son] of [
      [`TBK m. ${liste}`, "TBK … 125", "TBK … 140"],
      [`m. ${liste} TBK`, "125 … TBK", "140 TBK"],
      [`m. ${liste} (TBK)`, "125 … TBK", "140 (TBK)"],
    ] as const) {
      expect(ayikla(metin), metin).toHaveLength(40);
      sozleriDenetle(metin);
      expect.soft([sozler(metin)["6098:125"], sozler(metin)["6098:140"]], metin).toEqual([orta, son]);
    }
  });

  test("birkaç kez anılan atıfta kanununa en yakın yazılmış olanın sözü verilir", () => {
    expect.soft(sozler("6698 sayılı Kanun'un 4, 5 ve 6. maddeleri birlikte okunur. KVKK m. 6 özel nitelikli verileri düzenler")["6698:6"]).toBe("KVKK m. 6");
    expect.soft(sozler("KVKK m. 5 esastır. Kişisel Verilerin Korunması Kanunu'nun işleme şartlarını düzenleyen 5. maddesi")["6698:5"]).toBe("KVKK m. 5");
  });

  test("karar atfında söz mahkemeden son numaraya kadardır; numara öndeyse ondan başlar", () => {
    for (const [metin, beklenen] of [
      ["Bkz. Yargıtay 9. HD, 12.02.2020 T., 2019/1234 E., 2020/567 K. sayılı kararı", { "Y|9. Hukuk Dairesi|2019/1234|2020/567|2020-02-12": "Yargıtay 9. HD, 12.02.2020 T., 2019/1234 E., 2020/567 K." }],
      ["Bkz. 2019/1234 E., 2020/567 K. (Yargıtay 9. HD)", { "Y|9. Hukuk Dairesi|2019/1234|2020/567": "2019/1234 E., 2020/567 K. (Yargıtay 9. HD)" }],
      ["Danıştay 5. D. E. 2019/1, K. 2020/2; E. 2018/3, K. 2019/4", { "D|5. Daire|2019/1|2020/2": "Danıştay 5. D. E. 2019/1, K. 2020/2", "D|5. Daire|2018/3|2019/4": "Danıştay 5. D. E. 2019/1, K. 2020/2; E. 2018/3, K. 2019/4" }],
      ["HGK'nın 2017/11-10 E., 2018/5 K. sayılı kararı", { "Y|Hukuk Genel Kurulu|2017/10|2018/5": "HGK'nın 2017/11-10 E., 2018/5 K." }],
    ] as [string, Record<string, string>][]) expect.soft(sozler(metin), metin).toEqual(beklenen);
  });

  test("yalnız dönen atıfların sözü vardır; atıf yoksa harita boştur", () => {
    expect(atiflariAyiklaDetay("").yerler.size).toBe(0);
    expect(atiflariAyiklaDetay("Atıfsız metin, BK m. 41").yerler.size).toBe(0);
    const cok = Array.from({ length: 130 }, (_, i) => `TBK m. ${i + 1}.`).join(" ");
    const r = atiflariAyiklaDetay(cok);
    expect([...r.yerler.keys()]).toEqual(r.atiflar.map(atifAnahtari));
    expect(r.yerler.size).toBe(100);
  });
});

describe("doğrusal zaman (E6): düşmanca girdiler", () => {
  /** `n` karakterlik düşmanca girdiler. */
  const seller = (n: number): Record<string, string> => {
    const doldur = (s: string): string => s.repeat(Math.ceil(n / s.length)).slice(0, n);
    return {
      madde_listesi: `TBK m. ${doldur("1, ")}`.slice(0, n),
      madde_listesi_kapanissiz: `TBK'nın ${doldur("12 ve ")}`.slice(0, n),
      aralik: doldur("TBK m. 1-2-3-4-5-6-7-8-9 "),
      bent_zinciri: doldur("TCK 53/1-a-b-c-d-e-f-g-h "),
      bent_zinciri_uzun: `TCK 53/1${doldur("-a")}`.slice(0, n),
      virgul_harf: `TCK 53/1-a${doldur(",b")}`.slice(0, n),
      kanun_adi: doldur("5237 sayılı Türk Ceza "),
      kanun_adi_uzun: `5237 sayılı ${doldur("Türk Ceza ve ")}`.slice(0, n),
      sayili: doldur("5237 sayılı "),
      sayilisiz: doldur("6563 m. 2 nci "),
      sayilisiz_liste: doldur("5, 6563 m. 7 ve "),
      bitisik_numara: doldur("765 TCK "),
      bitisik_ad: doldur("765 Türk Ceza "),
      uzun_ad: doldur("Ödeme ve Menkul Kıymet Mutabakat Sistemleri, Ödeme Hizmetleri ve Elektronik Para "),
      kisaltma: doldur("TBK "),
      kisaltma_tanimi: doldur("818 sayılı BK BK m. "),
      noktali_kisaltma: doldur("T.B."),
      buyuk_harf: doldur("ABCDEFGK "),
      kanun_sozcugu: doldur("Kanun'un "),
      kanun_madde: doldur("Kanun'un 5. maddesi "),
      tirnakli_baslik: `TMK'nın “${doldur("a ")}`.slice(0, n),
      degisik: doldur("5237 sayılı TCK'nın 5560 sayılı Kanunla değişik "),
      madde_isareti: doldur("m. "),
      madde_sozcugu: doldur("madde "),
      parantez: doldur("TBK ("),
      kesme: doldur("TBK'"),
      satir_sonu: doldur("TBK\n"),
      bosluk: `TBK${" ".repeat(n - 1_000)}m. 5`,
      sira_eki: doldur("5'inci "),
      gecici: doldur("Kanun'un geçici "),
      dagitik: doldur("TCK'nın 5. ve "),
      zincir: `Yargıtay 9. HD ${doldur("2024/1 E., 2025/2 K., ")}`.slice(0, n),
      zincir_onek: `Yargıtay 9. HD ${doldur("E. 2024/1, K. 2025/2, ")}`.slice(0, n),
      gk_numara: doldur("HGK 2017/(11)11-10 "),
      gk_numara_kesik: doldur("2017/(11)11-"),
      genel_kurul: doldur("Yargıtay Hukuk Genel Kurulu "),
      noktali_kurul: doldur("Y.H.G.K. "),
      noktali_harf: doldur("Y. H. G. "),
      iddk: doldur("D.İ.D.D."),
      sozcuk_sira: doldur("Yargıtay On İkinci "),
      sozcuk_sira_bitisik: doldur("On On On "),
      engel: doldur("Mahkemesinin Dairemizin "),
      kapatilan: doldur("Yargıtay (Kapatılan) "),
      tarih_zinciri: doldur("Yargıtay 9. HD 12.03.2024 tarihli ve "),
      esas_isareti: doldur("Esas No: "),
      karar_bosluk: `Yargıtay 9. HD 2024/1 E.${" ".repeat(n - 1_000)}2025/2 K.`.slice(0, n),
      nokta_bosluk: `Yargıtay 9. HD ${doldur(". ")}`.slice(0, n),
      kuyruk: doldur("5. maddesinin 1. fıkrasının (a) bendi, "),
      kuyruk_birimsiz: doldur("m. 5 a b c d e f "),
      ortak_soz: doldur("TMK'nın 6, 7 ve HMK'nın 190. maddeleri "),
      baglanamayan: doldur("KVKK gereği 5. maddesi "),
      kose_ayrac: doldur("["),
      liste_numarasi: doldur("1. KVKK\n2. TBK\n"),
      bolum_basligi: doldur("## KVKK\n\n### Madde 5\n\n"),
      madde_tablosu: `KVKK\n\n| Madde | Konu |\n${doldur("| 5 | Şartlar |\n")}`.slice(0, n),
      onceki_cumle: doldur("KVKK uygulanır. Madde 5 bunu düzenler. "),
      ardindaki_kanun: doldur("5. maddeye göre KVKK "),
      baglayan_soz: doldur("KVKK yönünden m. 5, "),
      yarisan_kanun: `KVKK sisteminde ${doldur("m. 5, TBK ")}`.slice(0, n),
      sozlesme_maddesi: doldur("KVKK gereği sözleşmenin 5. maddesi "),
      sozle_madde: doldur("KVKK'nın yüz kırk dördüncü maddesi "),
      noktali_madde: doldur("KVKK m. 5.2 "),
      liste_numarali_madde: doldur("1. Madde 5 fıkra 2\n"),
      madde_satiri: doldur("Madde 5, 6698 sayılı Kanun\n"),
      maddeyle_biten_satir: doldur("Olayda m. 49\nTBK uygulanır "),
      bos_satir: doldur(" \n"),
      kopru: doldur("[a](a.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1"),
      etiket: doldur("<b>TBK</b> m. 1 "),
      etiket_kapanissiz: doldur("<sup <b "),
      varlik: doldur("&#39;&nbsp;&#"),
      vurgu: doldur("*_a__`"),
      markdown_tablo: doldur("| TBK | m. 5 |\n"),
      izinli_soz: doldur("Yargıtay 9. HD'nin benzer bir konuya ilişkin son 1111 11 2019/1 E. "),
      serbest_soz: doldur("Yargıtay 9. HD'nin kira bedelinin uyarlanması davasında verdiği 2019/1 E. "),
      istinaf_dairesi: doldur("BAM 9. HD "),
      mahkeme_kisaltmasi: doldur("ATM AYM "),
      once_yazilan_numara: doldur("2019/1 E., 2020/2 K. (Yargıtay 9. HD), "),
      once_yazilan_zincir: `${doldur("2019/1 E., 2020/2 K. ve ")}sayılı Yargıtay 9. HD kararları`.slice(-n),
      ayrac_zinciri: `TBK ${doldur("m. 5 (a), ")}`.slice(0, n),
      ayrac_kapanissiz: `TBK ${doldur("m. 5 (a ")}`.slice(0, n),
      degistiren_kanun: doldur("7155 sayılı Kanun ile 6325 sayılı Kanun'a eklenen 18/A maddesi, "),
      degistiren_ayracli: doldur("KVKK'nın (7499 sayılı Kanun ile değişik) 6. maddesi, "),
      kararname_kabulu: doldur("6749 sayılı Tedbirlere İlişkin Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine "),
      kararname_kesik: doldur("6428 sayılı Bazı Kanun ve Kanun Hükmünde Kararnamelerde "),
      paylasan_yonetmelik: doldur("TBK'nın 40. ve Yönetmeliğin 18. maddeleri "),
      paylasan_kesik: `TBK'nın 40. ve ${doldur("Yönetmeliğin ")}`.slice(0, n),
      okunmayan_numara: doldur("2025-6564 E., "),
      okunmayan_cift: doldur("E. 25/6564, K. 26/4478 "),
      tarihler: doldur("05.02.2020 T., "),
      yazili_tarih: doldur("5 Şubat 2020 tarihli Yargıtay 9. HD, "),
      baslikli_numara: doldur("9. HUKUK DAİRESİ\n\nESAS NO: 2019/1 "),
      silinen_inci: doldur("5 ... "),
      bolunmus_sozcuk: doldur("mad-\n"),
      gorunmez_tire: doldur("a¬"),
      ulke: doldur("Rusya Federasyonu'nun 37 sayılı "),
      binlik: doldur("5.237 sayılı Kanun "),
      adsiz_madde: doldur("6100 sayılı 114/1-i "),
      adli_sayi: doldur("Anayasa'nın 90/5 hükmü, Anayasa 36/1, "),
      eski_yeni: doldur("6762 sayılı mülga TTK, eTTK m. 5, yeni TTK m. 6, "),
      kanunu_medeni: doldur("743 sayılı Türk Kanunu Medenisi "),
      yinelenen_soz: doldur("KVK Kanunu "),
      ters_yazim: doldur("m. 49 TBK "),
      ters_liste: doldur("m. 5 KVKK, m. 49, 50 (TBK); "),
      ters_tire: doldur("md. 5 – KVKK, "),
      ters_tablo: doldur("| m. 5 | KVKK |\n"),
      ters_uzak: `${"m. 49, ".repeat(Math.floor(n / 7))}TBK`,
      yabanci_metin: doldur("KVKK; m. 6 GDPR "),
      egik_kanun: doldur("m. 49 / 4721 sayılı Kanun "),
      bolu_dizisi: `HMK ${doldur("266/")}`.slice(0, n),
      harfli_noktali: doldur("6325 m. 18/A.2 "),
      cumleli: doldur("TCK 43/1 cümle 2, "),
      ayractaki_numara: doldur("TMK (4721 sayılı) "),
      telefon: doldur("KVKK 312 216 50 00 "),
      niteleme: doldur("TBK'nın haksız fiile ilişkin genel hükümlerinin "),
      ortak_kisaltma: `3713 sayılı Kanun ${doldur("TMK ")}`.slice(0, n),
      ayracli_sayi: doldur("(HMK/222), TBK: 49, KVKK; 15, "),
      ayracli_kesik: doldur("TBK: "),
      tablo_kanun: `| Madde |\n${doldur("| TBK | 49, 50 |\n")}`.slice(0, n),
      tablo_karar: doldur("| Yargıtay 9. HD | 2015/1234 | 2016/5678 | 12.03.2016 |\n"),
      html_hucre: doldur("<td>TBK</td> <td>49</td>\n"),
      yilsiz_numara: doldur("Yargıtay 9. HD. 12.3.1996, 22567/5678 "),
      iki_daire: doldur("9. HD ve "),
      paragraf_imi: doldur("TBK § 49, "),
      okunmayan_im: doldur("190, § 5 KVKK 5 § 49 (TBK) "),
      okunmayan_im_kanunsuz: doldur("5 § 6, 7, 8 "),
      paragraf_dizisi: doldur("§ 49, "),
      liste_satiri: `TBK:\n${doldur("- m. 49: haksız fiil\n")}`.slice(0, n),
      baslik_satiri: doldur("TBK:\n- m. 49\n"),
      bos_baslik: doldur("TBK\n\n"),
      sira_numarasi: doldur("TBK, 4) "),
      kanun_no: doldur("Kanun No: 6098, Madde: 49, Fıkra: 1 "),
      sayili_k: doldur("6098 sayılı K.nun "),
      dusen_sayi: doldur("TBK m. 49, 50 düzenlemesi "),
      bolunmus_liste: doldur("TBK m. 49 ve\n50. Zarar, "),
      kanun_ve_sayi: doldur("## KVKK\n5. İşleme şartları\n"),
      bolunmus_ters_yazim: doldur("m. 5 KVKK, m. 49\nTBK, "),
      kisa_isaret: `CMK ${doldur("(m. 206/2-a). ")}`.slice(0, n),
      noktali_virgul: `HMK'nın 307. maddesinde feragat${doldur("; feragat 309. maddesinde")}`.slice(0, n),
      metrekare: `TBK ${doldur("500 m2 ")}`.slice(0, n),
      supheli_madde: doldur("TBK m. 5 yıl "),
      cizgi: doldur("TBK — "),
    };
  };
  const sure = (girdi: string): number => {
    const bas = performance.now();
    expect(atiflariAyiklaDetay(girdi).atiflar.length).toBeLessThanOrEqual(100);
    return performance.now() - bas;
  };
  const ortanca = (girdi: string, kosu: number): number => Array.from({ length: kosu }, () => sure(girdi)).sort((a, b) => a - b)[kosu >> 1]!;

  // Mutlak süre makinenin yüküne bağlıdır; asıl güvence orandır: ikinci dereceden bir kalıp girdi iki katına çıkınca 4 kat sürer.
  test("girdi iki katına çıkınca süre en çok 3 katına çıkar; 200.000 karakter 5 sn'yi geçmez", { timeout: 180_000 }, () => {
    for (const girdi of Object.values(seller(20_000))) sure(girdi); // ısınma
    const [yarim, tam] = [seller(100_000), seller(200_000)];
    for (const [ad, girdi] of Object.entries(tam)) {
      const tek = sure(girdi);
      expect(tek, `${ad}: ${tek.toFixed(0)} ms`).toBeLessThan(5_000);
      if (tek < 100) continue; // oranı ölçüm gürültüsü belirler
      let oran = tek / sure(yarim[ad]!);
      for (const kosu of [3, 9]) if (oran > 3) oran = ortanca(girdi, kosu) / ortanca(yarim[ad]!, kosu); // tek koşu gürültülü olabilir: karar ortancayla verilir
      expect(oran, `${ad}: 100.000 → 200.000 karakterde süre ${oran.toFixed(2)} katına çıktı`).toBeLessThanOrEqual(3);
    }
  });

  // Aynı karakteri kalıbın iki parçası da alabilirse kısa bir dizi bile milyonlarca biçimde bölünür. Önce üç satır ölçülür: patlayan kalıpta 50.000 karakter dakikalar sürerdi.
  test("dolaşık numara dizisi süreyi patlatmaz: 50.000 karakter 5 sn'yi geçmez (tur 3 eki)", { timeout: 180_000 }, () => {
    const son = "; KVKK, m. 49\nTBK uyarınca\n";
    const satirlar = {
      virgul: `m. ${"1111111,".repeat(14)}1${son}`,
      cizgi: `m. ${"1-".repeat(40)}1${son}`,
      cizgi_madde: `${"1-".repeat(60)}1 madde${son}`,
      bitisik_baglac: `m. ${"1ve".repeat(60)}1${son}`,
      bitisik_baglac_madde: `${"11ila".repeat(40)}1 madde${son}`,
      bent: `m. ${"1a-m".repeat(40)}1${son}`,
      cift_bosluk: `${"madde  111,".repeat(20)}1${son}`,
      // Maddeyle kanunu arasındaki söz
      fikra: `m. 5${" f. 2".repeat(40)} KVKK, m. 49\nTBK uyarınca\n`,
      ayrac: `m. 5 ${"(".repeat(200)} KVKK, m. 49\nTBK uyarınca\n`,
      tirnak: `m. 5 ${'"'.repeat(200)} KVKK, m. 49\nTBK uyarınca\n`,
      vd: `m. 5${" vd.".repeat(50)} KVKK, m. 49\nTBK uyarınca\n`,
      bosluk: `m. 5${" ".repeat(56)}KVKK, m. 49\nTBK uyarınca\n`,
      fikra_sigan: `m. 5${" f. 2".repeat(11)} KVKK, m. 49\nTBK uyarınca\n`, // 60 karakter sınırının içinde: söz sonuna kadar okunur
      fikrasi: `m. 5${", 2. fıkrası".repeat(4)} KVKK, m. 49\nTBK uyarınca\n`,
      kanun_adi: `KVKK m. 5\n${"Ab ve ".repeat(60)}\n`,
      madde_ve_soz: `${"m. 5 vd. (2), ".repeat(17)}KVKK, m. 49\nTBK uyarınca\n`,
      maddeler: `Olayda abc\n5. 111.${" 110.".repeat(15)} x\n`,
      bitisik_rakam: `Olayda abc\n5. ${"1".repeat(76)} x\n`,
    };
    for (const [ad, satir] of Object.entries(satirlar)) {
      const uc = sure(satir.repeat(3));
      expect(uc, `${ad}: üç satır ${uc.toFixed(0)} ms`).toBeLessThan(250);
      const dolu = sure(satir.repeat(Math.ceil(50_000 / satir.length)));
      expect(dolu, `${ad}: 50.000 karakter ${dolu.toFixed(0)} ms`).toBeLessThan(5_000);
    }
  });
});

describe("önekli madde kendi adıyla bağlanır: ek, geçici, muvakkat, mükerrer (tur 5)", () => {
  test("yazımlar", () => {
    tablo([
      ["6100 sayılı Kanun'un geçici 3. maddesi", ["6100:geçici 3"]],
      ["6100 sayılı Kanun'un geçici 3 üncü maddesi", ["6100:geçici 3"]],
      ["6100 sayılı Kanun geçici m. 3", ["6100:geçici 3"]],
      ["HMK Geçici Madde 3", ["6100:geçici 3"]],
      ["HMK geç. m. 3", ["6100:geçici 3"]],
      ["HMK'nın geç. 3. maddesi", ["6100:geçici 3"]],
      ["HMK (geçici m. 3)", ["6100:geçici 3"]],
      ["5510 sayılı Kanun geçici madde - 7", ["5510:geçici 7"]],
      ["6831 sayılı Kanun'un muvakkat 2. maddesi", ["6831:muvakkat 2"]],
      ["6831 muvakkat 2. madde", ["6831:muvakkat 2"]],
      ["6100 sayılı geçici 3. maddesi", ["6100:geçici 3"]], // "Kanun" sözü düşmüş
      ["5651 sayılı Kanun'un ek 4. maddesi", ["5651:ek 4"]],
      ["5651 sayılı Kanun'un ek 4 maddesi", ["5651:ek 4"]],
      ["5651 sayılı Kanun'un ek-4. maddesi", ["5651:ek 4"]],
      ["5651 sayılı Kanun Ek Madde 4", ["5651:ek 4"]],
      ["5651 ek m. 4", ["5651:ek 4"]],
      ["5651 sayılı Kanun ek md. 4", ["5651:ek 4"]],
      ["VUK'un mükerrer 257. maddesi", ["213:mükerrer 257"]],
      ["VUK'un 257 nci mükerrer maddesi", ["213:mükerrer 257"]],
      ["VUK mük. m. 257", ["213:mükerrer 257"]],
      ["VUK m. 257 mükerrer", ["213:mükerrer 257"]],
      ["193 sayılı Kanun mükerrer madde 20/B", ["193:mükerrer 20/B"]],
      ["506 sayılı Kanun'un ek geçici 1. maddesi", ["506:ek geçici 1"]],
    ]);
    // İşaretle sayı arasında çizgi, ardında yinelenen "maddesi": tek maddedir
    sayacli([
      ["2942 sayılı Kanun'un Ek Madde-1 inci maddesi", ["2942:ek 1"], 0],
      ["HMK'nın geçici madde - 3. maddesi", ["6100:geçici 3"], 0],
    ]);
    // Fıkra ve bent düz maddedeki gibi
    tablo([
      ["HMK'nın geçici 3/2. maddesi", ["6100:geçici 3/2"]],
      ["HMK'nın geçici 3. maddesinin 2. fıkrası", ["6100:geçici 3/2"]],
      ["5510 sayılı Kanun'un geçici 7/15 maddesi", ["5510:geçici 7/15"]],
      ["5651 sayılı Kanun ek m. 4/1-b", ["5651:ek 4/1"]],
    ]);
    // Kısaltmanın hemen ardında "madde" yazmadan
    tablo([
      ["VUK mükerrer 257", ["213:mükerrer 257"]],
      ["Dayanak: «VUK mükerrer 298», «HMK geçici 3» ve ‹VUK mükerrer 257›.", ["213:mükerrer 298", "6100:geçici 3", "213:mükerrer 257"]],
      ["VUK mük. 257 uyarınca", ["213:mükerrer 257"]],
      ["Temyizde HMK geçici 3 uygulanır.", ["6100:geçici 3"]],
      ["193 sayılı GVK geçici 67", ["193:geçici 67"]],
      ["(HMK geçici 3/2)", ["6100:geçici 3/2"]],
      ["HMK, geçici 3", ["6100:geçici 3"]],
      ["| Kanun | Madde |\n|---|---|\n| HMK | geçici 3 |", ["6100:geçici 3"]],
    ]);
  });

  test("bağ kuralları düz maddeyle aynıdır: yön, zincir, tanım, satır, başlık", () => {
    tablo([
      ["geçici m. 3 HMK, m. 49 TBK", ["6100:geçici 3", "6098:49"]],
      ["HMK m. 2; geçici m. 3", ["6100:2", "6100:geçici 3"]],
      ["HMK'nın 2. maddesi ile geçici 3. maddesi", ["6100:2", "6100:geçici 3"]],
      ["KVKK m. 5, HMK geçici m. 3", ["6698:5", "6100:geçici 3"]],
      ["KVKK m. 5, HMK geçici 3", ["6698:5", "6100:geçici 3"]],
      ["Geçici Madde 3, 6100 sayılı Kanun\nGeçici Madde 4, 5510 sayılı Kanun", ["6100:geçici 3", "5510:geçici 4"]],
      ["Dayanak:\n- HMK geçici m. 3\n- VUK mük. m. 257", ["6100:geçici 3", "213:mükerrer 257"]],
      ["## HMK\n- Geçici Madde 3\n- Madde 2", ["6100:geçici 3", "6100:2"]],
      ["6100 sayılı Kanun'un\ngeçici 3. maddesi", ["6100:geçici 3"]],
      ["HMK yönünden geçici m. 3", ["6100:geçici 3"]],
      ["TBK, geçici m. 3, KVKK, m. 5\nTCK", ["6098:geçici 3", "6698:5"]],
    ]);
    sayacli([
      ["m. 5, HMK geçici 3", ["6100:geçici 3"], 1], // HMK'nın kendi maddesi var: 5 onun değildir
      ["## HMK\n\n| Madde | Konu |\n|---|---|\n| geçici 3 | Temyiz |", [], 1],
    ]);
  });

  test("önekli ve düz madde ayrı atıftır; aynı maddenin yazımları birleşir", () => {
    tablo([
      ["HMK m. 3 ve HMK geçici m. 3", ["6100:3", "6100:geçici 3"]],
      ["HMK geçici m. 3 ve HMK'nın geçici 3. maddesi", ["6100:geçici 3"]],
      ["6831 sayılı Kanun'un geçici 2. maddesi ve 6831 sayılı Kanun'un muvakkat 2. maddesi", ["6831:geçici 2", "6831:muvakkat 2"]],
    ]);
    const kanun = (madde: string, fikra?: number): Atif => ({ tur: "kanun", no: "6100", madde, ...(fikra === undefined ? {} : { fikra }) });
    expect(atifAnahtari(kanun("Geçici Madde 3"))).toBe(atifAnahtari(kanun("geçici 3")));
    expect(atifAnahtari(kanun("geçici 3"))).not.toBe(atifAnahtari(kanun("3")));
    expect(atifMetni(kanun("geçici 3", 2))).toBe("6100 sayılı Kanun geçici m. 3/f. 2");
    expect(atifMetni(kanun("mükerrer 20/B"))).toBe("6100 sayılı Kanun mükerrer m. 20/B");
    expect(atifMetni(kanun("5"))).toBe("6100 sayılı Kanun m. 5");
    const { yerler, zincirdenGelen } = atiflariAyiklaDetay("HMK'nın 2. ve geçici 3. maddeleri");
    expect([...yerler.keys()]).toEqual([atifAnahtari(kanun("2")), atifAnahtari(kanun("geçici 3"))]);
    expect([...zincirdenGelen]).toEqual([atifAnahtari(kanun("geçici 3"))]);
    // Tanımdan gelen numara: yalnız kendi numarasıyla hiç anılmamış olan işaretlenir
    const { tanimdanGelen } = atiflariAyiklaDetay("6762 sayılı Türk Ticaret Kanunu eski kanundur. TTK'nın geçici 3. maddesi; 6762 sayılı Kanun'un 3. maddesi");
    expect([...tanimdanGelen.keys()]).toEqual(["kanun|6762|geçici 3|"]);
  });

  test("listede her sayı kendi önekini taşır; önek ancak nereye kadar sürdüğü belliyse yayılır", () => {
    sayacli([
      ["6100 sayılı Kanun'un geçici 3 ve 4. maddeleri", ["6100:geçici 3", "6100:geçici 4"], 0],
      ["5651 sayılı Kanun'un ek 1 ve 2. maddeleri", ["5651:ek 1", "5651:ek 2"], 0],
      ["5510 sayılı Kanun'un geçici 23 ve 24 üncü maddeleri", ["5510:geçici 23", "5510:geçici 24"], 0],
      ["5510 sayılı Kanun'un geçici 3 ve 4 üncü maddeleri ile 5. maddesi", ["5510:geçici 3", "5510:geçici 4", "5510:5"], 0],
      ["5510 sayılı Kanun'un geçici 1, 2 ve 3. maddeleri", ["5510:geçici 1", "5510:geçici 2", "5510:geçici 3"], 0],
      ["5510 sayılı Kanun'un geçici 3-5. maddeleri", ["5510:geçici 3", "5510:geçici 5"], 0],
      ["6100 sayılı Kanun'un 5 ve geçici 7. maddeleri", ["6100:5", "6100:geçici 7"], 0],
      ["5510 sayılı Kanun'un 4, geçici 7 ve ek 5. maddeleri", ["5510:4", "5510:geçici 7", "5510:ek 5"], 0],
      ["193 sayılı Kanun'un mükerrer 20/A ve 20/B maddeleri", ["193:mükerrer 20/A", "193:mükerrer 20/B"], 0],
      ["193 sayılı Kanun'un 5 ve mükerrer 20/B maddeleri", ["193:5", "193:mükerrer 20/B"], 0],
      ["6102 sayılı Kanun'un geçici 7. ve 547. maddeleri", ["6102:geçici 7", "6102:547"], 0], // hiçbir kanunun o kadar geçici maddesi yok
      // Belirsiz: öneksiz sayı ne önekli ne düz sayılır
      ["5510 sayılı Kanun'un geçici 3. ve 4. maddeleri", ["5510:geçici 3"], 1],
      ["193 sayılı Kanun'un geçici 71 ve 75 inci maddeleri", ["193:geçici 71"], 1],
      ["5651 sayılı Kanun'un ek 1, 2 ve 3. maddesi", ["5651:ek 1"], 2],
      ["5510 sayılı Kanun'un 4, geçici 7 ve 21. maddeleri", ["5510:4", "5510:geçici 7"], 1],
      ["5510 sayılı Kanun'un 4, geçici 7 ve 8. maddeleri", ["5510:4", "5510:geçici 7"], 1],
      ["6102 sayılı Kanun'un geçici 7, 547, ek 5 ve 6. maddeleri", ["6102:geçici 7", "6102:547", "6102:ek 5"], 1], // listede düz madde de var
      // Mükerrer madde düz maddelerin arasında durur: ardışığı ve aralığın sonu düz maddedir ya da değildir
      ["VUK'un mükerrer 257 ve 353. maddeleri", ["213:mükerrer 257"], 1],
      ["VUK'un mükerrer 257 ve 258. maddeleri", ["213:mükerrer 257"], 1],
      ["VUK'un mükerrer 257-260. maddeleri", ["213:mükerrer 257"], 1],
      ["VUK'un geçici 257 nci mükerrer maddesi", [], 1], // iki önek çelişiyor
      ["HMK geçici m. 3 ve 4", ["6100:geçici 3"], 1],
      ["HMK geçici m. 3, 4 ve 5 uyarınca", ["6100:geçici 3"], 2],
      ["VUK'un 257 ve 258 inci mükerrer maddeleri", [], 2],
      ["HMK mükerrer ek 3. madde", [], 1], // böyle bir önek yok
      // Açık listede
      ["HMK m. 5 ve geçici 3 uyarınca", ["6100:5", "6100:geçici 3"], 0],
      ["HMK m. 5 ve ek madde 1 uyarınca", ["6100:5", "6100:ek 1"], 0],
      ["HMK m. 5 ve geçici 3 davada", ["6100:5"], 1],
      ["HMK m. 2 ve geçici 3 zımbırtı", ["6100:2"], 1], // ardışık da olsa: geçici olan üç zımbırtı olabilir
      ["HMK'nın 3/2 ve geçici 3. maddeleri", ["6100:3/2", "6100:geçici 3"], 0], // üçüncü fıkra değil
    ]);
  });

  test("önekli maddeyle kanun arasına değişiklik dışında söz girerse madde ancak iyelik ekiyle bağlanır (AYM kararları)", () => {
    sayacli([
      ["Anayasa'nın sosyal devlet ve eşitlik ilkelerine aykırı olan geçici 4. maddenin iptali", [], 1],
      ["Anayasa'nın eşitlik ilkesine aykırılığı ileri sürülen geçici 4. maddenin iptali", [], 1],
      ["Anayasa'nın eşitlik ilkesine aykırı düzenleme getiren geçici 4. madde", [], 1],
      ["Anayasa'ya aykırı olduğuna ve İPTALİNE, b- 5020 sayılı Yasa'nın 27. maddesiyle eklenen ek 5. maddesinde", ["5020:27"], 1],
      ["AYM, düzenlemeyi Anayasa'ya aykırı bulmuş, 7188 sayılı Kanun'un 31. maddesiyle eklenen geçici 5. maddenin (d) bendini iptal etmiştir", ["7188:31"], 1],
      ["Anayasa'nın eşitlik ilkesini ihlal eden, 7188 sayılı Kanun'la eklenen geçici 5. madde", [], 1],
      ["Anayasa'nın eşitlik ilkesini ihlal eden geçici 5. madde", [], 1],
      ["5237 sayılı Kanun'da suç olarak düzenlenen fiil hakkında 7188 sayılı Kanun'la eklenen geçici 5. madde", [], 1],
      ["HMK'nın emredici hükümlerine aykırı olan geçici 3. madde", [], 1],
      ["CMK'ya göre, 7188 sayılı Kanun'la eklenen geçici 5. madde", [], 1],
      ["CMK'ya tabi olan ve 7188 sayılı Kanun'la eklenen geçici 5. madde", [], 1],
      ["KVKK'da yer alan veri aktarımı kurallarına 7499 sayılı Kanun'la eklenen geçici 3. madde", [], 1], // bedeli: doğru bağ da sayılır
      // Araya değiştiren kanun girmese de
      ["Anayasa'ya aykırı olduğu gerekçesiyle iptal edilen geçici 5. madde", [], 1],
      ["Anayasa'ya uygun olarak yeniden düzenlenen geçici 5. madde", [], 1],
      ["CMK'ya paralel olarak getirilen geçici 5. madde", [], 1],
      ["TCK'da suç olarak düzenlenen ek 5. madde", [], 1],
      ["Anayasa'nın eşitlik ilkesi gözetilerek düzenlenen geçici 5. madde", [], 1],
      ["TCK ve 7188 sayılı Kanun'la eklenen geçici 5. madde", [], 1],
      ["TCK ve 696 sayılı KHK ile eklenen geçici 5. madde", [], 0], // kararnamenin maddesi de olabilir: sayaç kanun olmayan metnin maddesini saymaz
      ["TCK'nın ve 7188 sayılı Kanun'la eklenen geçici 5. maddenin birlikte uygulanması", [], 1],
      ["TCK'nın ve yeniden düzenlenen geçici 5. maddenin birlikte uygulanması", [], 1],
      ["CMK, Anayasa'nın 10. maddesine aykırı bulunarak iptal edilen geçici 5. maddeyi yinelemiştir", ["2709:10"], 1],
      // İyelik eki başka bir kanunun da olabilir
      ["Anayasa'nın eşitlik ilkesine aykırı olan geçici 4. maddesi iptal edilmiştir", [], 1],
      ["7188 sayılı Kanun'un, Anayasa'nın eşitlik ilkesini ihlal eden geçici 5. maddesi", [], 1],
      ["7188 sayılı Kanun'un Anayasa'ya aykırı olduğu gerekçesiyle iptal edilen geçici 5. maddesi", [], 1],
      // Anayasa ölçüdür, iyelik eki olmayan önekli madde incelenen kanunundur
      ["Anayasa'nın 10. maddesi ile geçici 5. madde birlikte değerlendirildiğinde", ["2709:10"], 1],
      ["Anayasa'nın 2. ve 36. maddeleri ve geçici 5. maddenin iptali", ["2709:2", "2709:36"], 1],
      ["Anayasa'nın 148. maddesi ile geçici 18. maddesi, Anayasa m. 10 ve geçici m. 5", ["2709:148", "2709:geçici 18", "2709:10", "2709:geçici 5"], 0],
      ["CMK'nın 231. maddesi ve geçici 5. madde uyarınca", ["5271:231", "5271:geçici 5"], 0],
      ["Anayasa'nın 10. maddesi ve 36. madde uyarınca", ["2709:10", "2709:36"], 0], // düz maddede sorulmaz
      // Değişiklik sözü ve iyelikli niteleme bağlanır
      ["CMK'ya 24.10.2019 tarihli ve 30928 sayılı Resmî Gazete'de yayımlanarak yürürlüğe giren 7188 sayılı Kanun'la eklenen geçici 5. madde", ["5271:geçici 5"], 0],
      ["CMK'ya, 17/10/2019 tarihli ve 7188 sayılı Kanun'un 31. maddesiyle eklenen geçici 5. madde", ["7188:31", "5271:geçici 5"], 0],
      ["CMK'ya sonradan eklenen geçici 5. madde, CMK'ya 2019 yılında eklenen geçici 6. madde", ["5271:geçici 5", "5271:geçici 6"], 0],
      ["VUK'a 4369 ve 5035 sayılı Kanunlarla eklenen mükerrer 257. madde, VUK'a 540 sayılı KHK ile eklenen ek 5. madde", ["213:mükerrer 257", "213:ek 5"], 0],
      ["CMK'nın değişik geçici 5. madde hükmü", ["5271:geçici 5"], 0],
      ["5275 sayılı Kanun'un 105/A, 7242 sayılı Kanun ile eklenen geçici 6. maddesi", ["5275:geçici 6"], 1],
      ["Ceza Muhakemesi Kanunu'nun, yani CMK'nın itiraz konusu geçici 5. maddesi", ["5271:geçici 5"], 0], // iki ad da aynı kanun
      ["CMK'nın başlığı ile birlikte değiştirilen geçici 5. maddesi", ["5271:geçici 5"], 0],
      ["CMK'nın, Anayasa Mahkemesi'nce daha önce iptal edilen geçici 5. maddesi", ["5271:geçici 5"], 0],
      ["CMK'nın itiraz konusu geçici 5. maddesi", ["5271:geçici 5"], 0],
      ["HMK'nın temyize ilişkin geçici 3. maddesi", ["6100:geçici 3"], 0],
      // Düz maddeye dokunmaz
      ["TBK'nın dürüstlük kuralına aykırı davranışı yasaklayan 2. maddesi", ["6098:2"], 0],
      ["HMK'nın usulüne uygun tebligatı düzenleyen 27. madde", ["6100:27"], 0],
    ]);
  });

  test("değiştiren kanun, değiştirdiği maddeyi almaz", () => {
    sayacli([
      // "N. maddesi ile" araç da olabilir: ardında değişiklik sözü varsa sonraki madde değiştirilen kanunundur
      ["7251 sayılı Kanun'un 47. maddesi ile geçici 3. maddenin 2. fıkrasındaki “454” ibaresi değiştirilmiştir", ["7251:47"], 1],
      ["7421 sayılı Kanun'un 2 nci maddesi ile Ek Madde-1 inci maddesinin birinci fıkrasına eklenen cümle", ["7421:2"], 1],
      ["7036 sayılı Kanun'un 24. maddesi ile 18. maddeye eklenen 5. fıkra", ["7036:24"], 1],
      ["7423 sayılı Kanun'un 8. maddesi ile 3/23. madde ve fıkra olarak değiştirilen", ["7423:8"], 1],
      ["7036 sayılı Kanun'un 24. maddesi ile 18. maddenin birinci fıkrasında yer alan ibare değiştirilmiştir", ["7036:24"], 1], // söz uzakta da olabilir
      ["7036 sayılı Kanun'un 24. maddesi ile 18. maddeye ilave edilen fıkra", ["7036:24"], 1],
      ["7036 sayılı Kanun'un 24. maddesi ile 18. madde ihdas edilmiştir", ["7036:24"], 1],
      ["7036 sayılı Kanun'un 24. maddesi ile 18. madde yeniden düzenlenmiştir", ["7036:24"], 1],
      ["6446 sayılı Kanun'un 17. maddesi ile geçici 19. maddesi uyarınca", ["6446:17", "6446:geçici 19"], 0],
      ["6698 sayılı Kanun'un 5. maddesi ve 6. maddesine eklenen fıkra", ["6698:5", "6698:6"], 0], // "ve" araç değildir
      ["TTK'nın 764. maddesi ile 765. maddesi hükümleri hariç, çekin iptali", ["6102:764", "6102:765"], 0],
      // "yürürlükten kaldırılmıştır": iyelik ekli madde aynı kanunundur, eksiz madde değildir
      ["4250 sayılı Kanun'un 1 inci maddesinin 4 üncü fıkrası ile 12, 13 ve 34 üncü maddeleri yürürlükten kaldırılmıştır", ["4250:1", "4250:12", "4250:13", "4250:34"], 0],
      ["4634 sayılı Kanunun 9 uncu ve 10 uncu maddeleri ile 11 inci maddesinin sekizinci fıkrası yürürlükten kaldırılmıştır", ["4634:9", "4634:10", "4634:11"], 0],
      ["4634 sayılı Kanunun 10 uncu maddesi ile geçici 11 inci maddesi yürürlükten kaldırılmıştır", ["4634:10", "4634:geçici 11"], 0],
      ["HMK'nın 5. maddesi ile 20. maddesi yürürlükten kaldırılmıştır", ["6100:5", "6100:20"], 0],
      ["7251 sayılı Kanun'un 47. maddesi ile geçici 3. madde yürürlükten kaldırılmıştır", ["7251:47"], 1],
      ["7251 sayılı Kanun'un 47. maddesi ile geçici 3. maddedeki “454” ibaresi madde metninden çıkarılmıştır", ["7251:47"], 1],
      // "ibare" ve "değişik" değişikliği değil, maddenin sözünü anlatıyor olabilir
      ["CMK'nın 231. maddesi ile 223. maddesinde yer alan ibareler", ["5271:231", "5271:223"], 0],
      ["CMK'nın 231. maddesi ile 223. maddede yer alan ibareler", ["5271:231", "5271:223"], 0],
      ["CMK'nın 231. maddesi ile geçici 5. maddesinde yer alan ibareler", ["5271:231", "5271:geçici 5"], 0],
      ["CMK'nın 231. maddesi ile geçici 5. maddede yer alan ibareler", ["5271:231"], 1],
      ["CMK'nın 231. maddesi ile 223. maddesinin değişik hükmü", ["5271:231", "5271:223"], 0],
      // Değiştiren kanunun maddesi yazıyla ya da bitişik yazılmış olabilir
      ["213 sayılı Vergi Usul Kanununa 3418 sayılı Kanunun 32ncimaddesi ile eklenen ek 13 üncü madde", ["213:ek 13"], 0],
      ["213 sayılı Vergi Usul Kanununa 3418 sayılı Kanunun birinci maddesiyle eklenen ek 13 üncü madde", ["3418:1", "213:ek 13"], 0],
      // Ayraçtaki kısa ad değiştiren kanunun kendisidir
      ["3402 sayılı Kadastro Kanunu'nun (3402 sayılı Kanun) 5831 sayılı Kanun'la (5831 sayılı Kanun) değişik ek 4. maddesi", ["3402:ek 4"], 0],
      ["3402 sayılı Kadastro Kanunu'nun 5831 sayılı Kanun'la (5831 sayılı Kanun) değişik 4. maddesi", ["3402:4"], 0],
      ["5831 sayılı Kanun'la (5831 sayılı Kanun) değişik ek 4. maddesi", [], 1],
      ["3402 sayılı Kadastro Kanunu'na (3402 sayılı Kanun) eklenen ek 4. madde", ["3402:ek 4"], 0],
      ["3402 sayılı Kadastro Kanunu'nun (3402 sayılı Kanun) değişik ek 4. maddesi", ["3402:ek 4"], 0],
      // Değişiklik kanununun adındaki numara değiştirilen kanununsa bütünün numarası yazmıyor demektir
      ["3332 sayılı Sermaye Piyasasının Teşviki ile 5422 sayılı Kurumlar Vergisi Kanunu, 213 sayılı Vergi Usul Kanunu ve 3182 sayılı Bankalar Kanununda Değişiklik Yapılması Hakkında Kanun'a eklenen geçici 4. madde", [], 1],
      ["2004 sayılı İcra ve İflas Kanununda Değişiklik Yapılmasına Dair Kanun'un 5. maddesi", [], 1],
      ["5377 sayılı Türk Ceza Kanununda Değişiklik Yapılmasına Dair Kanun'un 5. maddesi", ["5377:5"], 0],
      ["818 sayılı Borçlar Kanununda Değişiklik Yapılmasına Dair Kanun'un 5. maddesi", [], 1],
      // Sonradan çıkan numara değiştiren kanunundur; küçük numara ancak başka bir kanunun hemen ardında sıralanmışsa belirsizdir
      ["2577 sayılı Kanun ve 6545 sayılı Türk Ceza Kanunu ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun'un 5. maddesi", ["6545:5"], 0],
      ["6698 sayılı Kanun m. 5; 2896 sayılı Orman Kanununda Değişiklik Yapılması Hakkında Kanun'un 2. maddesi", ["6698:5", "2896:2"], 0],
      ["6183 sayılı Kanun'un ve 2896 sayılı Orman Kanununda Değişiklik Yapılması Hakkında Kanun'un 2. maddesi", ["2896:2"], 0],
      // Ana kanuna işlenemeyen hüküm değiştiren kanunundur
      ["2942 sayılı Ana Kanun'a işlenemeyen, 24.4.2001 tarihli ve 4650 sayılı Kanun'un 21 inci maddesi ile eklenen geçici 1 inci maddesi", ["4650:21"], 1],
      ["2942 sayılı Ana Kanun'a işlenemeyen, 24.4.2001 tarihli ve 4650 sayılı Kanun'un 21 inci maddesi ile eklenen 5 inci maddesi", ["4650:21"], 1],
    ]);
  });

  test("az görülen yazımlar: sondaki «mük.», uzun çizgi, «ila», çoğul işaret, işaretten sonra gelen önek", () => {
    sayacli([
      ["193 sayılı Kanun'un ek 1 ila 6. maddeleri", ["193:ek 1", "193:ek 6"], 0],
      ["VUK'un 257 mük. maddesi", ["213:mükerrer 257"], 0],
      ["VUK Mükerrer Madde – 257, HMK Geçici Madde - 3", ["213:mükerrer 257", "6100:geçici 3"], 0],
      ["HMK geçici maddeler 3 ve 4", ["6100:geçici 3", "6100:geçici 4"], 0],
      ["HMK m. geçici 3, VUK madde mükerrer 257", ["6100:geçici 3", "213:mükerrer 257"], 0],
      ["HMK'ya geçici 3 madde eklendi", [], 1], // üç madde de olabilir
      ["VUK'a mükerrer 257 madde eklendi, HMK geçici 3/2 madde", ["213:mükerrer 257", "6100:geçici 3/2"], 0], // adet olamaz
      ["HMK uygulanır. (geçici m. 3)", [], 1],
      ["HMK m. 3 uygulanır (geçici m. 3).", ["6100:3"], 1], // sayaçta da ayrı maddedir
    ]);
  });

  test("«sayılı»sız numara kanunun olmayabilir: sicil, karar, tebliğ numarasından sonraki önekli madde bağlanmaz, sayılır", () => {
    sayacli([
      ["Tebliğ No 5411 geçici 3. madde", [], 1],
      ["Karar No: 4521 geçici 2. madde", [], 1],
      ["Sicil No 3045 ek 2. madde", [], 1],
      ["Sicil No: 6098 ek 2. madde", [], 1], // tablodaki numara da olsa
      ["Yönetmelik 6235 ek 4. maddesi", [], 1],
      ["Yönetmelik 6183 ek 4. maddesi", [], 1],
      ["Protokol 1450 geçici madde 2", [], 1],
      ["KHK 6360 geçici 2. maddesi", [], 1],
      ["Sözleşme 5510 geçici 2. madde", [], 1],
      ["dosya 4521 geçici 2. madde", [], 1], // tabloda olmayan numaradan önce ad var
      ["Ruhsat 3045 ek 2. madde", [], 1],
      ["Kanun No: 6111 geçici 2. madde", ["6111:geçici 2"], 0],
      ["Karar 6098 m. 49'a aykırıdır", ["6098:49"], 0], // düz maddede sorulmaz
      // "sayılır" sayı değildir, "kararda" ve "yönetmelikte" numaranın sahibi değildir
      ["atıflar Başkanlığa yapılmış sayılır (7545 geçici m.2/1)", ["7545:geçici 2/1"], 0],
      ["bu kararda 6183 geçici 2. madde, yönetmelikte 6183 ek 1. madde anılıyor", ["6183:geçici 2", "6183:ek 1"], 0],
      ["dayanak sayılan 6183 geçici 2. madde", ["6183:geçici 2"], 0],
      ["Ticaret Yönetmeliği 6183 ek 4. maddesi", [], 1],
      ["Dayanak: 5651 m.6/A, ek m.4; 6493 ek m.1 | 7545 geçici m.2 | **5846 ek m. 4**", ["5651:6/A", "5651:ek 4", "6493:ek 1", "7545:geçici 2", "5846:ek 4"], 0],
      ["Dayanak: 6111 geçici 2. madde", ["6111:geçici 2"], 0],
      ["Bağış (6831 muvakkat 2. madde) ve 4706 ek 5. madde", ["6831:muvakkat 2", "4706:ek 5"], 0],
      ["davada 5434 geçici 7. maddesi uygulanır", [], 1],
      ["6111 sayılı Kanun uyarınca; davada 6111 geçici 2. madde uygulanır", ["6111:geçici 2"], 0], // metin kanun olduğunu söylüyor
      ["davada 6183 geçici 2. madde uygulanır", ["6183:geçici 2"], 0], // tablo söylüyor
    ]);
  });

  test("«sayılı»sız numaradan önceki «mülga» ve «eski» kanunu anlatır (tur 6, Y-3)", () => {
    sayacli([
      ["mülga 1479 ek 19. madde", ["1479:ek 19"], 0],
      ["Davada mülga 1479 geçici 10. maddesi uygulanır.", ["1479:geçici 10"], 0],
      ["Eski 1479 ek 19. madde", ["1479:ek 19"], 0],
      ["mülga 1479 sayılı Kanun'un ek 19. maddesi", ["1479:ek 19"], 0],
      // yıl, sicil ve tebliğ numarası kanun olmaz
      ["mülga 2004 ek 19. madde", [], 1],
      ["Eski Sicil No 3045 ek 2. madde", [], 1],
      ["Eskişehir 3045 ek 2. madde", [], 1],
    ]);
  });

  test("tablodaki önekli madde, aynı numaralı düz madde bağlandı diye sessiz düşmez (tur 6, Y-4)", () => {
    sayacli([["HMK m. 3 uygulanır.\n\n| Kanun | Madde |\n|---|---|\n| HMK | ek 3 |\n| TBK | 49 |", ["6100:3", "6098:49"], 1]]);
  });

  test("mükerrer olan madde değil haciz ihbarnamesidir", () => {
    sayacli([
      ["İİK mükerrer 89/1 haciz ihbarnamesi", [], 1],
      ["İİK'nın mükerrer 89/1 haciz ihbarnamesi", [], 1],
      ["İİK mükerrer 89/1. madde haciz ihbarnamesi", [], 1],
      ["İİK'nın mükerrer 89. maddesi ihbarnamesi", [], 1],
      ["İİK mükerrer 89/1 ikinci haciz ihbarnamesi", [], 1],
      ["İİK mükerrer 89/2 tebligatı", [], 1], // "mükerrer"de bölümlü sayının ardındaki söz de sorulur
      ["CMK geçici 5/1-d nedeniyle", ["5271:geçici 5/1"], 0],
      ["VUK mükerrer 298/A uyarınca", ["213:mükerrer 298/A"], 0],
      ["VUK mükerrer 298/A bendi", ["213:mükerrer 298/A"], 0],
      ["HMK geçici 3/2, HMK geçici 3/2 uygulanır", ["6100:geçici 3/2"], 0],
    ]);
  });

  test("tek başına «ek», geçici iş ve mükerrer tahsilat madde değildir", () => {
    sayacli([
      ["TBK Ek 1", [], 0],
      ["KVKK EK-1", [], 0],
      ["KVKK ek 5 gün süre", [], 0],
      ["TBK m. 49, Ek 1", ["6098:49"], 1],
      ["KVKK m. 12 ve Ek-2'de", ["6698:12"], 0],
      ["5510 sayılı Kanun ve SUT eki Ek-3/C-5 maddesi", [], 1],
      ["5510 sayılı Kanun'un Ek-3/C-5 maddesi", [], 1],
      ["İş Kanunu geçici 6. işçi", [], 0],
      ["İş Kanunu geçici 3 ay", [], 0],
      ["VUK geçici 3 ay", [], 0],
      ["VUK geçici 6 işçi", [], 0],
      ["VUK geçici 6 dosya", [], 1],
      ["TBK mükerrer 1. satış", [], 1], // "madde" yazmıyorsa ardındaki söz sayılan şey de olabilir
      ["VUK geçici 6 zımbırtı", [], 1],
      // Listede kararı bütünü verir: ilk sayının ardındaki virgül ya da "ve" onu madde yapmaz
      ["VUK geçici 6 ve 7 işçi", [], 2],
      ["VUK geçici 6, 7 işçi", [], 2],
      ["VUK mükerrer 1, 2. satışlar", [], 2],
      ["VUK geçici 6 ve 10 işçi", [], 2],
      ["HMK geçici 3, 818 BK 41", ["6100:geçici 3", "818:41"], 0],
      ["İYUK geçici 8 ve 45 istinaf", ["2577:geçici 8"], 1],
      ["VUK mükerrer 298, 5 dosya", ["213:mükerrer 298"], 1],
      ["5510 sayılı Kanun geçici iş göremezlik m. 18", [], 1],
      ["İİK'nın 58. maddesi mükerrer tahsilat", [], 1],
      ["İİK m. 58 mükerrer tahsilat", [], 1],
      ["KVKK'ya ek 3 madde eklendi", [], 1], // üç madde
      ["5510 sayılı Kanun'a geçici 2 madde eklendi", [], 1],
      ["AİHS Ek 1 No'lu Protokol m. 1", [], 0],
      ["2010 geçici 2. maddesi uyarınca", [], 1], // yıl kanun numarası değildir
      ["AİHS'ye Ek 1 No'lu Protokol'ün 1. maddesi, KVKK m. 5", ["6698:5"], 0],
      ["375 sayılı KHK'nın ek 5. maddesi", [], 0],
      ["Yönetmelik ek m. 3, KVKK m. 5", ["6698:5"], 0],
      ["Ek madde ihdası KVKK ile yapıldı", [], 0],
      ["6098 sayılı Kanun hakkında 26940 mükerrer sayılı Resmî Gazete", [], 0],
    ]);
  });
});

describe("Tur 31 d2: fıkra yalnız farklı numaralı ikinci anışla düşer", () => {
  const coz = (x: string) => {
    const r = atiflariAyiklaDetay(x, true);
    return r.atiflar.map((a) => (a.tur === "kanun" ? `${a.madde}${a.fikra === undefined ? "" : `/${a.fikra}`}${r.gecersizFikra.has(atifAnahtari(a)) ? "!" : ""}` : "")).join(" ");
  };
  test.each([
    ["4857 sayılı İş Kanunu'nun 18. maddesinin 1. fıkrasında feshin sebebi aranmış, anılan fıkrada sayılan haller örnektir.", "18/1"],
    ["6100 sayılı HMK'nın 107. maddesinin 2. fıkrası uyarınca artırabilir; bu fıkra uyarınca ıslaha gerek yoktur.", "107/2"],
    ["2004 sayılı İİK'nın 67. maddesinin 2. fıkrasında tazminat düzenlenmiş olup fıkra hükmü açıktır.", "67/2"],
    ["6502 sayılı Kanun'un 11. maddesinin 1. fıkrası haklar tanır ve fıkranın (ç) bendi onarım hakkını düzenler.", "11/1"],
    ["6698 sayılı Kanun'un 5. maddesinin 2. fıkrasının (f) bendi uyarınca işlenebilir, ancak aynı fıkra hükmü dar yorumlanmalıdır.", "5/2"],
    ["7036 sayılı Kanun'un 3. maddesinin 1. fıkrası uyarınca başvuru dava şartıdır; fıkrada istisna yoktur.", "3/1"],
    ["5510 sayılı Kanun'un 13. maddesinin 2. fıkrası süreyi düzenler ve söz konusu fıkraya aykırılık yaptırıma bağlanır.", "13/2"],
    ["6563 sayılı Kanun'un 6. maddesinin 1. fıkrası gereğince onay alınır, bu fıkranın uygulanmasında tacirler hariçtir.", "6/1"],
    ["6563 sayılı Kanunun 12 nci maddesinin ikinci fıkrası uyarınca ceza verilir; fıkrada öngörülen tutar artırılır.", "12/2"],
    ["6563 sayılı Kanunun 12. maddesinin 9. fıkrası uyarınca istenir; bu fıkra emredicidir.", "12/9"],
    ["6563 sayılı Kanunun 12. maddesinin ikinci fıkrası; ikinci fıkra açıktır.", "12/2"],
    ["TBK m. 49/1 uyarınca sorumluluk doğar; ikinci fıkra ise ahlaka aykırı fiilleri düzenler.", "49/1"],
    ["4857 sayılı Kanun m. 53/1 uyarınca izin hakkı doğar. Aynı hüküm 4. fıkra ile okunur.", "53/1"],
    ["İş Kanunu m. 18/1 gereğince fesih geçersizdir ve 3. fıkra uyarınca ispat yükü işverendedir.", "18/1"],
    ["İİK m. 89/3 uyarınca dava açılabileceği gibi, birinci fıkra uyarınca itiraz da mümkündür.", "89/3"],
    ["TBK m. 117/1 uyarınca ihtar gerekir, ancak ikinci fıkrada sayılan hâllerde gerek yoktur.", "117/1"],
  ])("fıkra korunur: %s", (metin, beklenen) => {
    expect(coz(metin)).toBe(beklenen);
  });
  test.each([
    "6563 sayılı Kanunun 12. maddesinin ikinci fıkrası ile dördüncü ve beşinci fıkraları",
    "6563 sayılı Kanunun 12. maddesinin ikinci fıkrası ile dördüncü ve ikinci fıkraları",
    "6563 sayılı Kanunun 12. maddesinin ikinci fıkrası uyarınca; III. fıkrası ayrıdır",
    "6563 sayılı Kanunun 12. maddesinin ikinci fıkrası ile son fıkrası",
    "6098 sayılı Kanun'un 344/1. maddesi ile 3. fıkrası birlikte uygulanır.",
    "6563 sayılı Kanunun 12/2. maddesinin (b) bendi ve üçüncü fıkrası",
    "6563 sayılı Kanun m. 12/2'nin ve aynı maddenin 3. fıkrası",
  ])("farklı numaralı ikinci fıkra tek fıkra seçtirmez: %s", (metin) => {
    expect(coz(metin)).toMatch(/^\d+!$/);
  });
});

describe("Tur 31 d2: yönetmelik adının başı", () => {
  const ilk = (x: string) => duzenlemeAtiflari(x).atiflar[0]!;
  test.each([
    ["Satıcının yükümlülüğü Mesafeli Sözleşmeler Yönetmeliği m. 9'da düzenlenmiştir.", "Mesafeli Sözleşmeler Yönetmeliği"],
    ["Somut olayda Abonelik Sözleşmeleri Yönetmeliği m. 22 gözetilmelidir.", "Abonelik Sözleşmeleri Yönetmeliği"],
    ["Bu nedenle Ticari Reklam Yönetmeliği m. 14 ihlal edilmiştir.", "Ticari Reklam Yönetmeliği"],
    ["Davacı için Garanti Belgesi Yönetmeliği m. 6 esas alınır.", "Garanti Belgesi Yönetmeliği"],
    ["Sözleşmenin bütün Satış Sonrası Hizmetler Yönetmeliği m. 6", "Satış Sonrası Hizmetler Yönetmeliği"],
  ])("düz yazı sözünde durmak doğal sınırdır: %s", (metin, ad) => {
    expect([ilk(metin).ad, ilk(metin).adBelirsiz, ilk(metin).adGenel]).toEqual([ad, false, false]);
  });
  test.each([
    "Uydurma bankanın Kredi Kartları Yönetmeliği m. 3",
    "Uydurma üniversitenin Lisans Sınav Yönetmeliği m. 3",
    "Uydurma Bankası'nın Kredi Kartları Yönetmeliği m. 3",
    "finansal hizmetlere ilişkin Mesafeli Sözleşmeler Yönetmeliği m. 3",
    "personele dair Kılık Kıyafet Yönetmeliği m. 3",
    "satışlar hakkında Kapıdan Satış Yönetmeliği m. 3",
  ])("adın başı belirsizdir: %s", (metin) => {
    expect(ilk(metin).adBelirsiz).toBe(true);
  });
  test.each(["Disiplin Yönetmeliği m. 3", "uygulanan Sınav Yönetmeliği m. 3", "Uydurma Merkez Bankası'nın Disiplin Yönetmeliği m. 3"])("tek içerik sözü çok geneldir: %s", (metin) => {
    expect(ilk(metin).adGenel).toBe(true);
  });
});

describe("Tur 31 d3: kötü girdi ve nitelik sözü", () => {
  test.each([
    ["bent", "bent".repeat(40)],
    ["madde", "madde".repeat(32)],
    ["kesme eki", "'a".repeat(60)],
    ["ek", "ek ".repeat(50)],
    ["sayı", "1 ".repeat(70)],
    ["sıra sözcüğü", "bir iki üç ".repeat(20)],
  ])("fıkra ifadeleri geri izlemeye düşmez: %s", (_ad, dizi) => {
    const parca = `TBK m. 49/1, ${dizi} `;
    for (const metin of [parca, parca.repeat(Math.ceil(50_000 / parca.length)).slice(0, 50_000)]) {
      const t = Date.now();
      atiflariAyiklaDetay(metin, true);
      expect(Date.now() - t).toBeLessThan(200);
    }
  });

  const ADLAR = ["Mesafeli Sözleşmeler Yönetmeliği m. 5", "Katma Değer Vergisi Genel Tebliği m. 5"];
  const NITELIKLER = ["eski", "mülga", "önceki", "yeni", "değişik", "yürürlükten kaldırılan"];
  test.each(ADLAR.flatMap((ad) => NITELIKLER.map((n) => `davada ${n} ${ad}`)))("adın önündeki küçük harfli nitelik adı belirsiz yapar: %s", (metin) => {
    expect(duzenlemeAtiflari(metin).atiflar[0]!.adBelirsiz).toBe(true);
  });
  test.each([
    ["mülga 27.11.2014 tarihli Mesafeli Sözleşmeler Yönetmeliği m. 5", true],
    ["mülga 27/11/2014 tarihli ve 29188 sayılı Mesafeli Sözleşmeler Yönetmeliği m. 5", true],
    ["Danıştayca iptal edilen Fiyat Etiketi Yönetmeliği m. 5", true],
    ["Yürürlükten kaldırılmış bulunan Fiyat Etiketi Yönetmeliği m. 5", true],
    ["Eski tarihli Fiyat Etiketi Yönetmeliği m. 5", true],
    ["mülga 818 sayılı Kanun ile Mesafeli Sözleşmeler Yönetmeliği m. 5", false],
    ["Davacı eski çalışandır. Olayda Mesafeli Sözleşmeler Yönetmeliği m. 5 uygulanır", false],
    ["önceki malik, somut olayda Mesafeli Sözleşmeler Yönetmeliği m. 5", false],
  ])("aynı sözde adın uzağında duran «mülga/iptal edilen» de adı belirsiz yapar: %s", (metin, belirsiz) => {
    expect(duzenlemeAtiflari(metin).atiflar.at(-1)!.adBelirsiz).toBe(belirsiz);
  });
  test.each(ADLAR.flatMap((ad) => ["Eski", "Mülga", "Önceki", "Yeni", "Değişik", "Yürürlükten Kaldırılan", "Ayrıca Mülga"].map((n) => `${n} ${ad}`)))("cümle başındaki nitelik atılıp yeniden aranmaz: %s", (metin) => {
    const x = duzenlemeAtiflari(metin).atiflar[0]!;
    expect([x.ad === null, x.kisa]).toEqual([false, undefined]);
  });
});

describe("madde aralığı: uçlar ayıklanır, aralık bildirilir (tur 44)", () => {
  const araliklar = (metin: string): string[] => atiflariAyiklaDetay(metin).araliklar.map((a) => `${a.no}:${a.bas}..${a.son}`);
  test.each([
    ["4857 sayılı Kanunun 18 ila 21. maddeleri", "4857:18..21"],
    ["TBK m.344-347", "6098:344..347"],
    ["TCK 141–147", "5237:141..147"],
    ["TBK m. 344 ila m. 347", "6098:344..347"],
    ["TBK madde 344 - madde 347", "6098:344..347"],
    ["4857 sayılı Kanun'un 18 inci ila 21 inci maddeleri", "4857:18..21"],
    ["TBK geçici 1-4. maddeleri", "6098:geçici 1..geçici 4"],
  ])("%s", (metin, beklenen) => {
    expect(araliklar(metin)).toEqual([beklenen]);
  });

  test.each([
    "TBK m. 344 ve 347",
    "TBK m. 344, 347",
    "TBK m. 344-345",
    "HMK m. 5/2-8",
    "TBK m. 344/1-3",
    "TBK m. 344 uyarınca 12-15.03.2024 tarihleri arasında",
    "TBK m. 344 gereği 18-21 TL, sayfa 141-147",
    "TBK m. 344'ün 1-3. fıkraları",
    "TBK m. 344 - 2024 yılı kirası",
    "TBK m. 5 – 12 ay",
    "2004-2008 yılları arasında TBK m. 49",
  ])("aralık sanılmaz: %s", (metin) => {
    expect(araliklar(metin)).toEqual([]);
  });

  test("uzun_girdide_sure", () => {
    const t = Date.now();
    atiflariAyiklaDetay(`TBK m. ${"1-".repeat(20_000)}`);
    expect(Date.now() - t).toBeLessThan(3_000);
  });
});

describe("madde aralığı: ölçü sözü ve kesilen aralıklar (tur 44, düzeltme turu 1)", () => {
  test.each(["TBK m. 10-15 işçi", "TBK m. 10 ila 50 bin lira", "TBK m. 10-15 gün", "TBK m. 10 ila m. 50 kişi", "TBK m. 10-15 çalışan"])("aralık sayılmaz: %s", (metin) => {
    expect(atiflariAyiklaDetay(metin).araliklar).toEqual([]);
  });

  test("onu_asan_araliklar_sayilir", () => {
    const r = atiflariAyiklaDetay(`TBK m. ${Array.from({ length: 12 }, (_, i) => `${i * 10 + 1}-${i * 10 + 3}`).join(", ")}`);
    expect([r.araliklar.length, r.kesilenAralik]).toEqual([10, 2]);
  });
});
