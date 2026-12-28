// Anayasa Mahkemesi kararından iptal edilen kurallar (`gazete/aym.ts`). Metinler gerçek kalıpta, uydurma içeriklidir; üye adları uydurmadır.

import { describe, expect, test } from "vitest";

import { iptalleriBul } from "../../src/gazete/aym";
import type { Etkilenen } from "../../src/gazete/tipler";

const KAPANIS = "16/7/2026 tarihinde karar verildi.";
const KONU = "İTİRAZIN KONUSU: 4/12/2004 tarihli ve 5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin (3) numaralı fıkrasının Anayasa’nın 2. ve 36. maddelerine aykırılığı ileri sürülerek iptaline karar verilmesi talebidir.";

/** Bütün karar: künye, başvuru gerekçesi, inceleme, HÜKÜM, imza, karşı oy. */
const karar = (hukum: string | string[], { konu = KONU, kapanis = KAPANIS, ardi = "", baslik = "VI. HÜKÜM" }: { konu?: string; kapanis?: string; ardi?: string; baslik?: string } = {}): string =>
  [
    "Anayasa Mahkemesi Başkanlığından:",
    "ANAYASA MAHKEMESİ KARARI",
    "Esas Sayısı : 2025/254",
    "Karar Sayısı : 2026/178",
    "Karar Tarihi : 16/7/2026",
    konu,
    "OLAY: Sanık hakkında açılan davada itiraz konusu kuralın Anayasa’ya aykırı olduğu kanısına varan Mahkeme, iptali için başvurmuştur.",
    "I. İPTALİ İSTENEN VE İLGİLİ GÖRÜLEN KANUN HÜKÜMLERİ",
    "II. İLK İNCELEME",
    "1. Anayasa Mahkemesi İçtüzüğü hükümleri uyarınca yapılan ilk inceleme toplantısında dosyada eksiklik bulunmadığından işin esasının incelenmesine OYBİRLİĞİYLE karar verilmiştir.",
    "III. ESASIN İNCELENMESİ",
    "2. Başvuru kararında özetle 6100 sayılı Kanun’un 5. maddesinin Anayasa’ya aykırı olduğu ve İPTALİNE karar verilmesi gerektiği ileri sürülmüştür.",
    "3. Anayasa Mahkemesi 12/1/2023 tarihli ve E.2022/10, K.2023/4 sayılı kararıyla 5237 sayılı Kanun’un 299. maddesinin Anayasa’ya aykırı olduğuna ve iptaline karar vermiştir.",
    baslik,
    ...(typeof hukum === "string" ? [hukum] : hukum),
    kapanis,
    "Başkan",
    "Ayşe ÖRNEK",
    "Üye",
    "Can DENEME",
    ardi,
  ].join("\n");

const kisa = (e: Etkilenen): unknown[] => [e.adres, e.maddeler, ...(e.butunuyle ? ["bütün"] : [])];
const oku = (metin: string): unknown[][] => iptalleriBul(metin).iptaller.map(kisa);
const hukum = (...satirlar: string[]): unknown[][] => oku(karar(satirlar));
const BILINMEYEN = [[null, null]];

describe("temel", () => {
  test("planın örnekleri", () => {
    expect(
      iptalleriBul("… 5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin … Anayasa’ya aykırı olduğuna ve İPTALİNE … dokuz ay sonra yürürlüğe girmesine …").iptaller[0],
    ).toMatchObject({ adres: "tr://kanun/5271", maddeler: ["250"], islem: "iptal" });
    expect(iptalleriBul("… Anayasa’ya aykırı olmadığına ve itirazın REDDİNE …").iptaller).toEqual([]);
  });

  test("bütün karar: künye, etkilenen kaydın bütün alanları, erteleme yok", () => {
    const m = karar("4/12/2004 tarihli ve 5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin (3) numaralı fıkrasının Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE");
    expect(iptalleriBul(m)).toEqual({
      esasKarar: "E: 2025/254, K: 2026/178",
      iptaller: [{ adres: "tr://kanun/5271", ad: "Ceza Muhakemesi Kanunu", maddeler: ["250"], islem: "iptal", butunuyle: false, iliski: "degisen", simdi: null }],
      erteleme: null,
      ertelemeKismi: false,
    });
  });

  test("esas ve karar sayısı yoksa null; metindeki başka kararın sayısı alınmaz", () => {
    expect(iptalleriBul("VI. HÜKÜM\n5271 sayılı Kanun’un 5. maddesinin İPTALİNE karar verildi. E.2022/10, K.2023/4").esasKarar).toBeNull();
  });

  test("ret kararı olay değildir", () => {
    const giris = "4/12/2004 tarihli ve 5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesinin (3) numaralı fıkrasının";
    for (const son of [
      "Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE",
      "Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE Can DENEME’nin karşıoyu ve OYÇOKLUĞUYLA",
      "iptaline karar verilmesi talebinin esasının incelenmesine yer olmadığına",
      "yürürlüğünün durdurulması talebinin REDDİNE",
      "iptaline ilişkin talep hakkında KARAR VERİLMESİNE YER OLMADIĞINA",
      "İPTALİNE yönelik talebin başvuran Mahkemenin yetkisizliği nedeniyle REDDİNE",
      "iptaline ve yürürlüğünün durdurulmasına karar verilmesi talebinin REDDİNE",
      "Anayasa’ya aykırı olmadığına ve itirazın REDDİNE, Can DENEME’nin kuralın İPTALİNE karar verilmesi gerektiği yönündeki karşıoyu ve OYÇOKLUĞUYLA",
    ])
      expect(hukum(`${giris} ${son}`), son).toEqual([]);
  });

  test("bireysel başvuru kararı: iptal yok", () => {
    expect(hukum("Açıklanan gerekçelerle;", "A. Mülkiyet hakkının ihlal edildiğine ilişkin iddianın KABUL EDİLEBİLİR OLDUĞUNA,", "B. Anayasa’nın 35. maddesinde güvence altına alınan mülkiyet hakkının İHLAL EDİLDİĞİNE,")).toEqual([]);
  });
});

describe("çok bentli hüküm", () => {
  test("bir kural iptal, öbürü ret", () => {
    expect(
      hukum(
        "5271 sayılı Ceza Muhakemesi Kanunu’nun;",
        "A. 250. maddesinin (3) numaralı fıkrasının Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE,",
        "B. 251. maddesinin (1) numaralı fıkrasının Anayasa’ya aykırı olduğuna ve İPTALİNE Ayşe ÖRNEK ile M. Can DENEME’nin karşıoyları ve OYÇOKLUĞUYLA,",
        "C. 252. maddesinin ikinci cümlesinin iptaline ilişkin talep hakkında karar verilmesine yer olmadığına,",
      ),
    ).toEqual([["tr://kanun/5271", ["251"]]]);
  });

  test("iç içe bentler: alt bent üstündeki maddeyi, kardeş bent kök kanunu alır", () => {
    expect(
      hukum(
        "9/6/2021 tarihli ve 7326 sayılı Bazı Alacakların Yeniden Yapılandırılması ile Bazı Kanunlarda Değişiklik Yapılmasına İlişkin Kanun’un;",
        "A. 3. maddesinin (5) numaralı fıkrasının;",
        "1. Birinci cümlesinde yer alan “…kesin olarak…” ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE, OYBİRLİĞİYLE,",
        "2. Kalan kısmının Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE, OYBİRLİĞİYLE,",
        "B. 10. maddesiyle 31/5/2006 tarihli ve 5510 sayılı Sosyal Sigortalar ve Genel Sağlık Sigortası Kanunu’na eklenen geçici 82. maddenin;",
        "1. Birinci fıkrasının;",
        "a. İkinci cümlesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,",
        "b. Üçüncü cümlesinin Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE,",
        "2. İkinci fıkrasının Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE,",
        "C. 12. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,",
        "Ç. Geçici 1. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,",
        "D. 14. maddesinin Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE,",
      ),
    ).toEqual([
      ["tr://kanun/7326", ["3", "12", "geçici 1"]],
      ["tr://kanun/5510", ["geçici 82"]],
    ]);
  });

  test("«1. … İPTALİNE, 2. iptal hükmünün …»: alt bentte madde yazmaz", () => {
    const r = iptalleriBul(
      karar([
        "A. 6100 sayılı Hukuk Muhakemeleri Kanunu’nun 341. maddesinin (2) numaralı fıkrasında yer alan “…bin beş yüz…” ibaresinin;",
        "1. Anayasa’ya aykırı olduğuna ve İPTALİNE,",
        "2. İptal hükmünün, Anayasa’nın 153. maddesinin üçüncü fıkrası ile 6216 sayılı Kanun’un 66. maddesinin (3) numaralı fıkrası gereğince KARARIN RESMÎ GAZETE’DE YAYIMLANMASINDAN BAŞLAYARAK DOKUZ AY SONRA YÜRÜRLÜĞE GİRMESİNE,",
        "OYBİRLİĞİYLE",
      ]),
    );
    expect(r.iptaller.map(kisa)).toEqual([["tr://kanun/6100", ["341"]]]);
    expect(r.erteleme).toMatch(/^İptal hükmünün, .* DOKUZ AY SONRA YÜRÜRLÜĞE GİRMESİNE$/);
  });

  test("satır sonu olmayan metin: «A. … B. …» aynı satırda", () => {
    expect(
      hukum(
        "5237 sayılı Türk Ceza Kanunu’nun; A. 5. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE, B. 6. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE, C. 7. maddesinin; 1. (1) numaralı fıkrasının Anayasa’ya aykırı olduğuna ve İPTALİNE, 2. (2) numaralı fıkrasının REDDİNE,",
      ),
    ).toEqual([["tr://kanun/5237", ["6", "7"]]]);
    expect(oku(karar("5237 sayılı Türk Ceza Kanunu’nun; A. 5. maddesinin itirazın REDDİNE, B. 6. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,").replace(/\n/g, " "))).toEqual([["tr://kanun/5237", ["6"]]]);
  });

  test("tek cümlede iki sonuç: ikincisi öncekinin maddesini sürdürür", () => {
    expect(hukum("5237 sayılı Kanun’un 8. maddesinin birinci cümlesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE, ikinci cümlesinin ise Anayasa’ya aykırı olduğuna ve İPTALİNE")).toEqual([["tr://kanun/5237", ["8"]]]);
  });

  test("eski yazım: «V- SONUÇ», tireli bentler, «günlü» ve «Yasa»", () => {
    expect(
      oku(
        karar(["2.7.1964 günlü, 492 sayılı Harçlar Yasası’nın;", "A- 28. maddesinin birinci fıkrasının Anayasa’ya aykırı olduğuna ve İPTALİNE,", "B- 32. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE,"], {
          baslik: "V- SONUÇ",
        }),
      ),
    ).toEqual([["tr://kanun/492", ["28"]]]);
  });

  test("atlanan bent harfi (kaynakta düşmüş «C.») sonraki bendi yutmaz", () => {
    expect(hukum("7326 sayılı Kanun’un;", "A. 1. maddesinin REDDİNE,", "B. 2. maddesiyle 5510 sayılı Kanun’un 8. maddesine eklenen fıkranın REDDİNE,", "D. 7. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,")).toEqual([["tr://kanun/7326", ["7"]]]);
  });
});

describe("kuralın içinde durduğu kanun ile onu değiştiren kanun", () => {
  test.each<[string, string, unknown[][]]>([
    [
      "madde önce, değiştiren sonra",
      "5271 sayılı Ceza Muhakemesi Kanunu’nun 341. maddesinin 20/7/2017 tarihli ve 7035 sayılı Kanun’un 41. maddesiyle değiştirilen (2) numaralı fıkrasının",
      [["tr://kanun/5271", ["341"]]],
    ],
    ["değiştiren önce, madde sonra", "5237 sayılı Türk Ceza Kanunu’nun 18/6/2014 tarihli ve 6545 sayılı Kanun’un 59. maddesiyle değiştirilen 103. maddesinin (1) numaralı fıkrasının", [["tr://kanun/5237", ["103"]]]],
    ["eklenen geçici madde, ekleyen başta", "7326 sayılı Kanun’un 10. maddesiyle 5510 sayılı Kanun’a eklenen geçici 82. maddenin ikinci fıkrasının", [["tr://kanun/5510", ["geçici 82"]]]],
    ["eklenen geçici madde, ekleyen ortada", "2942 sayılı Kamulaştırma Kanunu’na 4/7/2019 tarihli ve 7181 sayılı Kanun’un 6. maddesiyle eklenen geçici 15. maddenin birinci fıkrasının", [["tr://kanun/2942", ["geçici 15"]]]],
    ["maddeye eklenen fıkra", "5510 sayılı Kanun’un 8. maddesine 7326 sayılı Kanun’un 10. maddesiyle eklenen (5) numaralı fıkranın", [["tr://kanun/5510", ["8"]]]],
    ["maddesinden sonra gelmek üzere", "5510 sayılı Kanun’un 8. maddesinden sonra gelmek üzere 7326 sayılı Kanun’un 10. maddesiyle eklenen 8/A maddesinin", [["tr://kanun/5510", ["8/A"]]]],
    ["«maddesi ile» ayrı yazılmış", "5510 sayılı Kanun’un 7326 sayılı Kanun’un 10. maddesi ile değiştirilen 8. maddesinin", [["tr://kanun/5510", ["8"]]]],
    ["değiştiren madde bendiyle", "7326 sayılı Kanun’un 10. maddesinin (a) bendiyle 5510 sayılı Kanun’un 8. maddesine eklenen beşinci fıkranın", [["tr://kanun/5510", ["8"]]]],
    ["yalnız kanun adıyla", "5510 sayılı Kanun’un 7326 sayılı Kanun’la değiştirilen 8. maddesinin", [["tr://kanun/5510", ["8"]]]],
    ["«Kanun ile değişik»", "5510 sayılı Kanun’un 8. maddesinin 7326 sayılı Kanun ile değiştirilen (b) bendinin", [["tr://kanun/5510", ["8"]]]],
    ["değiştirenin (2) numaralı fıkrasına eklediği cümle", "5271 sayılı Kanun’un 341. maddesinin 7035 sayılı Kanun’un 41. maddesiyle (2) numaralı fıkrasına eklenen ikinci cümlenin", [["tr://kanun/5271", ["341"]]]],
    ["değiştiren kanunun kendi maddesi", "7326 sayılı Kanun’un 10. maddesinin (2) numaralı fıkrasının", [["tr://kanun/7326", ["10"]]]],
  ])("%s", (_, kural, beklenen) => {
    expect(hukum(`${kural} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE`)).toEqual(beklenen);
    expect(hukum(`${kural};`, "1. “…bir yıl…” ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE,", "2. Kalan kısmının REDDİNE,")).toEqual(beklenen);
  });

  test("kök kanun torba, alt bentte başka kanun", () => {
    expect(hukum("7326 sayılı Kanun’un;", "A. 37. maddesiyle 2547 sayılı Yükseköğretim Kanunu’nun 53. maddesinin (b) fıkrasının değiştirilen (6) numaralı bendinin Anayasa’ya aykırı olduğuna ve İPTALİNE,", "B. 38. maddesinin REDDİNE,")).toEqual([["tr://kanun/2547", ["53"]]]);
  });
});

describe("dayanak ve sınır olarak anılan maddeler sayılmaz", () => {
  test.each<[string, string]>([
    ["6216 gereğince", "6100 sayılı Kanun’un 5. maddesinin uygulanma olanağı kalmayan (3) numaralı fıkrasının da 30/3/2011 tarihli ve 6216 sayılı Anayasa Mahkemesinin Kuruluşu ve Yargılama Usulleri Hakkında Kanun’un 43. maddesinin (4) numaralı fıkrası gereğince İPTALİNE"],
    ["iki dayanak «ile» bağlı", "6100 sayılı Kanun’un 5. maddesinin 6216 sayılı Kanun’un 43. maddesinin (4) numaralı fıkrası ile 66. maddesi uyarınca İPTALİNE"],
    ["Anayasa maddeleri", "6100 sayılı Kanun’un 5. maddesinin Anayasa’nın 2., 10. ve 36. maddelerine aykırı olduğuna ve İPTALİNE"],
    ["«yönünden» sınırlı iptal", "6100 sayılı Kanun’un 5. maddesinin birinci fıkrasında yer alan “…her türlü…” ibaresinin 5237 sayılı Kanun’un 86. maddesinin üçüncü fıkrasının (a) bendi yönünden Anayasa’ya aykırı olduğuna ve İPTALİNE"],
    ["«belirtilen suçlar yönünden»", "6100 sayılı Kanun’un 5. maddesinin birinci fıkrasının 5237 sayılı Kanun’un 102. maddesinde belirtilen suçlar yönünden Anayasa’ya aykırı olduğuna ve İPTALİNE"],
    ["şekil yönünden", "6100 sayılı Kanun’un 5. maddesinin şekil yönünden Anayasa’ya aykırı olduğuna ve İPTALİNE"],
    ["tırnak içindeki madde ve kanun", "6100 sayılı Kanun’un 5. maddesinde yer alan “…5237 sayılı Kanun’un 86. maddesinin iptaline, 9. maddesinin…” ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE"],
    ["iç içe tırnak", "6100 sayılı Kanun’un 5. maddesinde yer alan “…7. maddesinin “kesin” hükmü ve 8. maddesinin…” ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE"],
    ["ters biçimli tırnaklar", "6100 sayılı Kanun’un 5. maddesinde yer alan ”7. maddesinin“ ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE"],
    ["bitişik tırnak", "6100 sayılı Kanun’un 5. maddesinde yer alan“...7. maddesinin...”ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE"],
    ["düz tırnak", 'Kanun’un 6100 sayılı Kanun’un 5. maddesinde yer alan "7. maddesinin" ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE'],
  ])("%s", (_, kalem) => expect(hukum(`${kalem} OYBİRLİĞİYLE`)).toEqual([["tr://kanun/6100", ["5"]]]));
});

describe("düzenleme ve madde türleri", () => {
  const iptal = (kural: string): unknown[][] => hukum(`${kural} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE`);

  test.each<[string, unknown[][]]>([
    ["375 sayılı Kanun Hükmünde Kararname’nin ek 30. maddesinin", [["tr://khk/375", ["ek 30"]]]],
    ["27/6/1989 tarihli ve 375 sayılı 657 Sayılı Devlet Memurları Kanunu, 926 Sayılı Türk Silahlı Kuvvetleri Personel Kanunu ile Diğer Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname’ye eklenen geçici 35. maddenin", [["tr://khk/375", ["geçici 35"]]]],
    ["10/7/2018 tarihli ve (1) numaralı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi’nin 37. maddesinin (2) numaralı fıkrasının", [["tr://cbk/1", ["37"]]]],
    ["213 sayılı Vergi Usul Kanunu’nun mükerrer 257. maddesinin", [["tr://kanun/213", ["mükerrer 257"]]]],
    ["5651 sayılı Kanun’un ek 3. maddesinin", [["tr://kanun/5651", ["ek 3"]]]],
    ["5651 sayılı Kanun’un 8/A maddesinin", [["tr://kanun/5651", ["8/A"]]]],
    ["5651 sayılı Kanun’un 3., 4. ve geçici 5. maddelerinin", [["tr://kanun/5651", ["3", "4", "geçici 5"]]]],
    ["5651 sayılı Kanun’un 3 ilâ 6. maddelerinin", [["tr://kanun/5651", ["3", "4", "5", "6"]]]],
    ["5651 sayılı Kanun’un 5. maddesi ile 6. maddesinin", [["tr://kanun/5651", ["5", "6"]]]],
    ["5651 sayılı Kanun’un 5. maddesinin (1) numaralı fıkrası ile 7. maddesine eklenen (3) numaralı fıkranın", [["tr://kanun/5651", ["5", "7"]]]],
    ["5651 sayılı Kanun’un 5. maddesinin birinci cümlesinin ve 6563 sayılı Kanun’un 9. maddesinin", [["tr://kanun/5651", ["5"]], ["tr://kanun/6563", ["9"]]]],
    ["5651 sayılı Kanununun 250 nci maddesinin", [["tr://kanun/5651", ["250"]]]],
    ["7326 sayılı Kanun’un tümünün", [["tr://kanun/7326", null, "bütün"]]],
    ["7326 sayılı Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanun’un şekil bakımından", [["tr://kanun/7326", null, "bütün"]]],
    ["(76) numaralı Sentetik Kurumun Kurulması Hakkında Cumhurbaşkanlığı Kararnamesi’nin tamamının konu bakımından yetki yönünden", [["tr://cbk/76", null, "bütün"]]],
    ["5018 sayılı Kanun’a ekli (I) sayılı Cetvel’in 45. sırasının", [["tr://kanun/5018", null]]],
    ["8. maddesiyle değiştirilen 5018 sayılı Kanun’a ekli (I) sayılı Cetvel’e eklenen “…Kurum…” ibaresinin", [["tr://kanun/5018", null]]],
    ["5651 sayılı Kanun’un 6. maddesinin tümünün", [["tr://kanun/5651", ["6"]]]],
  ])("%s", (kural, beklenen) => expect(iptal(kural)).toEqual(beklenen));

  test("TBMM İçtüzüğü: adresi yok, adı var", () => {
    expect(iptalleriBul(karar("Türkiye Büyük Millet Meclisi İçtüzüğü’nün 57. maddesinin ikinci fıkrasının Anayasa’ya aykırı olduğuna ve İPTALİNE")).iptaller).toMatchObject([
      { adres: null, ad: "Türkiye Büyük Millet Meclisi İçtüzüğü", maddeler: ["57"], butunuyle: false },
    ]);
  });

  test("numarasız ad: numara kararın başka yerinden", () => {
    expect(iptal("Ceza Muhakemesi Kanunu’nun 251. maddesinin")).toEqual([["tr://kanun/5271", ["251"]]]);
  });
});

describe("gerçek kalıplar, beş sayfa düzeninde", () => {
  const IPTAL = "Anayasa’ya aykırı olduğuna ve İPTALİNE";
  const RET = "Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE";
  /** PDF metni: satır ~70 karakterde kırılır, altı satırda bir sayfa numarası ve künye araya girer. */
  const pdf = (m: string): string => {
    let uzunluk = 0;
    let satir = 0;
    return m
      .split(" ")
      .map((s, i) => {
        uzunluk = s.includes("\n") ? 0 : uzunluk + s.length + 1;
        if (uzunluk <= 60 + ((i * 7) % 23)) return `${i > 0 ? " " : ""}${s}`;
        uzunluk = 0;
        return `\n${++satir % 6 === 0 ? `${satir / 6 + 1}\nEsas Sayısı : 2025/254\nKarar Sayısı : 2026/178\n` : ""}${s}`;
      })
      .join("");
  };
  const DUZENLER: Record<string, (m: string) => string> = {
    paragraf: (m) => m,
    "tek satır": (m) => m.replace(/\n/g, " "),
    pdf,
    "düz kesme ve tırnak": (m) => m.replace(/’/g, "'").replace(/[“”]/g, '"'),
    kesmesiz: (m) => m.replace(/(Kanunu?|Kararname(?:si)?|Cetvel)’/g, "$1"),
  };
  const ozet = (m: string): string => iptalleriBul(m).iptaller.map((e) => `${(e.adres ?? e.ad ?? "?").replace("tr://", "")}:${e.butunuyle ? "bütün" : (e.maddeler?.join(",") ?? "?")}`).join(" | ");
  const KARSIOY = "KARŞIOY GEREKÇESİ\n6100 sayılı Kanun’un 1. maddesinin iptaline ve İPTALİNE karar verilmesi gerekir.";

  test.each<[string, string, string[]]>([
    ["sonuç bentlerin ortak sözü", "kanun/7326:3,5,geçici 1", ["7326 sayılı Kanun’un;", "A. 3. maddesinin (1) numaralı fıkrasının,", "B. 5. maddesinin,", "C. Geçici 1. maddesinin,", "Anayasa’ya aykırı olduklarına ve İPTALLERİNE OYBİRLİĞİYLE"]],
    ["ortak ret, sonra iptal", "kanun/7326:6", ["7326 sayılı Kanun’un;", "A. 1. 3. maddesinin,", "2. 5. maddesinin,", `${RET},`, `B. 6. maddesinin ${IPTAL},`]],
    ["bent imleri düşmüş liste kök kanuna döner", "kanun/7326:3,12", ["7326 sayılı Kanun’un;", `3. maddesinin ${IPTAL},`, `10. maddesiyle 5510 sayılı Kanun’a eklenen geçici 82. maddenin ${RET},`, `12. maddesinin ${IPTAL},`]],
    ["imli bentte önceki parçanın kanunu sürer", "kanun/5510:9", ["7326 sayılı Kanun’un;", `A. 5510 sayılı Kanun’un 8. maddesinin ${RET}, 9. maddesinin ${IPTAL},`]],
    ["«ile» bağlı iki madde, ikincisini başka madde değiştirmiş", "kanun/5510:5,6", ["7326 sayılı Kanun’un;", `A. 5510 sayılı Kanun’un 5. maddesi ile 10. maddesiyle değiştirilen 6. maddesinin ${IPTAL},`]],
    ["yalın yazılmış kök", "kanun/7326:3", ["7326 sayılı Kanun;", `A. 3. maddesinin ${IPTAL},`]],
    ["satır başına düşen büyük harfli KARŞIOYU başlık değildir", "kanun/7326:4", ["7326 sayılı Kanun’un;", `A. 3. maddesinin ${RET}, Can DENEME’nin`, "KARŞIOYU VE OYÇOKLUĞUYLA,", `B. 4. maddesinin ${IPTAL},`]],
    ["satır başına düşen «Üye» imza değildir", "kanun/7326:4", ["7326 sayılı Kanun’un;", `A. 3. maddesinin ${RET},`, "Üye Can DENEME’nin karşıoyu ve OYÇOKLUĞUYLA,", `B. 4. maddesinin ${IPTAL},`]],
    ["değiştiren kanunun kaldırdığı madde", "kanun/5271:12", [`5271 sayılı Kanun’un 7035 sayılı Kanun’un 41. maddesiyle yürürlükten kaldırılan 12. maddesinin ${IPTAL}`]],
    ["değiştirilen fıkra kanundan önce yazılı", "kanun/5271:341", [`7035 sayılı Kanun’un 41. maddesiyle (2) numaralı fıkrası değiştirilen 5271 sayılı Kanun’un 341. maddesinin ${IPTAL}`]],
    ["değişiklikten önceki hâl", "kanun/5271:341", [`5271 sayılı Kanun’un 341. maddesinin 7035 sayılı Kanun’un 41. maddesiyle yapılan değişiklikten önceki hâlinin ${IPTAL}`]],
    ["aynı maddenin fıkrası yönünden", "kanun/5271:5", [`5271 sayılı Kanun’un 5. maddesinin “…bir…” ibaresinin aynı maddenin üçüncü fıkrası yönünden ${IPTAL}`]],
    ["yalnız «yönünden» diye yazılmış yer kaybolmaz", "kanun/5271:5", [`5271 sayılı Kanun’un 5. maddesinin birinci cümlesinin (2) numaralı fıkrası yönünden ${IPTAL}`]],
    ["«geçici madde 3’ün»", "kanun/5271:geçici 3", [`5271 sayılı Kanun’un geçici madde 3’ün ${IPTAL}`]],
    ["tek paragrafta üç sonuç", "kanun/5271:5,6", [`5271 sayılı Kanun’un 5. maddesinin birinci cümlesinin ${IPTAL}, Can DENEME’nin karşıoyu ve OYÇOKLUĞUYLA, ikinci cümlesinin ${RET}, 6. maddesinin ${IPTAL} OYBİRLİĞİYLE`]],
    ["iptalden sonra «yer olmadığına»", "kanun/5271:5", [`A. 5271 sayılı Kanun’un 5. maddesinin ${IPTAL}, 6. maddesine ilişkin talep hakkında karar verilmesine yer olmadığına,`]],
    ["iptal ve yürürlüğün durdurulması", "kanun/5271:5", [`A. 5271 sayılı Kanun’un 5. maddesinin ${IPTAL} ve YÜRÜRLÜĞÜNÜN DURDURULMASINA,`, `B. 6. maddesinin ${RET},`]],
    ["iptalsiz bentler", "", ["5271 sayılı Kanun’un;", "A. 5. maddesine ilişkin başvurunun SÜRE YÖNÜNDEN REDDİNE,", "B. 6. maddesinin esasının İNCELENMESİNE,", "C. 7. maddesinin iptaline ilişkin talebin REDDİNE,"]],
    ["numaralı satır kararname sanılmaz", "cbk/1:5", [`(1) numaralı Cumhurbaşkanlığı Kararnamesi’nin 5. maddesinin (2) numaralı satırının ${IPTAL}, (3) numaralı Cumhurbaşkanlığı Kararnamesi’nin 7. maddesinin ${RET}`]],
    ["kararnameyi değiştiren kararname, cetvel", "cbk/1:121/A | cbk/2:? | cbk/149:7", ["(149) numaralı Bazı Cumhurbaşkanlığı Kararnamelerinde Değişiklik Yapılmasına Dair Cumhurbaşkanlığı Kararnamesi’nin;", `A. 3. maddesiyle (1) numaralı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi’ne eklenen 121/A maddesinin (2) numaralı fıkrasının konu bakımından yetki yönünden ${IPTAL},`, "B. 7. maddesinin;", `1. (a) fıkrasıyla (2) numaralı Cumhurbaşkanlığı Kararnamesi’ne ekli (I) sayılı Cetvel’in “SENTETİK BAKANLIK” bölümüne eklenen ibarelerin ${IPTAL},`, `2. (b) fıkrasının ${IPTAL},`]],
    ["KHK'yi kabul eden kanunun değiştirdiği kanun", "kanun/2559:ek 7", [`7079 sayılı Olağanüstü Hal Kapsamında Bazı Düzenlemeler Yapılması Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun’un 48. maddesiyle 2559 sayılı Polis Vazife ve Salâhiyet Kanunu’nun ek 7. maddesine eklenen altıncı fıkranın ${IPTAL}`]],
    ["iki değiştiren kanun", "kanun/5237:103", [`5237 sayılı Türk Ceza Kanunu’nun 6545 sayılı Kanun’un 59. maddesiyle değiştirilen ve 6763 sayılı Kanun’un 13. maddesiyle yeniden düzenlenen 103. maddesinin ${IPTAL}`]],
    ["Romen rakamlı üst bent", "kanun/7326:3,4", ["7326 sayılı Kanun’un;", "I. 3. maddesinin;", `A. (1) numaralı fıkrasının ${RET},`, `B. (2) numaralı fıkrasının ${IPTAL},`, "II. 4. maddesinin;", `A. (1) numaralı fıkrasının ${IPTAL},`, `B. (2) numaralı fıkrasının ${RET},`, `III. 5. maddesinin ${RET},`]],
    ["ayraçlı bent", "kanun/7326:3,5", ["7326 sayılı Kanun’un;", `a) 3. maddesinin ${IPTAL},`, `b) 4. maddesinin ${RET},`, `c) 5. maddesinin ${IPTAL},`]],
    ["maddeler listesi ve eklenen madde", "kanun/7326:1,4,12 | kanun/213:mükerrer 414/A", ["7326 sayılı Kanun’un;", "A. 1., 4. ve 12. maddeleri ile 14. maddesiyle 213 sayılı Kanun’a eklenen mükerrer 414/A maddesinin Anayasa’ya aykırı olduklarına ve İPTALLERİNE,", `B. 20. maddesinin ${RET},`]],
    ["iptali nedeniyle uygulanma olanağı kalmayan kısım", "kanun/6326:9", ["7599 sayılı Kanun’un;", "A. 5. maddesiyle 6326 sayılı Kanun’un 9. maddesinin değiştirilen;", `1. (1) numaralı fıkrasının ${IPTAL} OYBİRLİĞİYLE,`, "2. (1) numaralı fıkrasının iptali nedeniyle uygulanma imkânı kalmayan ikinci cümlesinin 6216 sayılı Kanun’un 43. maddesinin (4) numaralı fıkrası gereğince İPTALİNE OYBİRLİĞİYLE,"]],
    ["6216 sayılı Kanun'un kendisi", "kanun/6216:50", [`6216 sayılı Kanun’un 50. maddesinin (2) numaralı fıkrasının ${IPTAL}`]],
    ["düzenlemesi okunamayan karar", "?:?", [`Türkiye Büyük Millet Meclisinin 5/3/2024 tarihli ve 1412 sayılı Kararı’nın ${IPTAL}`]],
  ])("%s", (_, beklenen, satirlar) => {
    const m = karar(satirlar, { konu: "", ardi: KARSIOY });
    for (const [ad, duzen] of Object.entries(DUZENLER)) expect(ozet(duzen(m)), ad).toBe(beklenen);
  });

  test.each(["HÜKÜM", "HÜKÜM:", "VI- HÜKÜM", "VI – HÜKÜM", "VI.HÜKÜM", "6. HÜKÜM", "V. SONUÇ", "SONUÇ VE HÜKÜM", "VII. H Ü K Ü M"])("başlık «%s»", (baslik) => {
    expect(ozet(karar(`213 sayılı Kanun’un 9. maddesinin ${IPTAL}`, { baslik, ardi: KARSIOY }))).toBe("kanun/213:9");
    expect(ozet(karar(`213 sayılı Kanun’un 9. maddesinin ${RET}`, { baslik, ardi: KARSIOY }))).toBe("");
  });

  test("satır sonu olmayan PDF'te künye ve sayfa numarası araya girer", () => {
    const kunye = "Esas Sayısı : 2025/254 Karar Sayısı : 2026/178";
    expect(ozet(karar(`213 sayılı Kanun’un 9. 12 ${kunye} maddesinin ${IPTAL}`).replace(/\n/g, " "))).toBe("kanun/213:9");
    expect(ozet(karar(`4/1/1961 tarihli ve 213 ${kunye} sayılı Vergi Usul Kanunu’nun 9. maddesinin ${IPTAL}`).replace(/\n/g, " "))).toBe("kanun/213:9");
  });
});

describe("yazım bozuklukları", () => {
  test.each<[string, string]>([
    ["küçük harf", "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve iptaline, oybirliğiyle"],
    ["«iptal edilmesine»", "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTAL EDİLMESİNE OYBİRLİĞİYLE"],
    ["bitişik oylama", "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNEOYBİRLİĞİYLE"],
    ["noktasız I", "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve IPTALINE OYBIRLIGIYLE"],
    ["satır sonu tiresi ve kırık satırlar", "5237\nsayılı Kanun’un 9.\nmaddesinin Anayasa’ya aykırı ol-\nduğuna ve İPTA-\nLİNE OYBİRLİĞİYLE"],
    ["harfleri aralıklı", "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İ P T A L İ N E, OYBİRLİĞİYLE"],
    ["okunamayan sonuç sözü: «aykırı olduğuna» iptaldir", "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPT@L1NE, OYBİRLİĞİYLE"],
    ["düz kesme", "5237 sayılı Kanun'un 9. maddesinin Anayasa'ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE"],
    ["kapanmayan tırnak sonucu yutmaz", "5237 sayılı Kanun’un 9. maddesinde yer alan “…kesin… ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE"],
  ])("%s", (_, kalem) => expect(hukum(kalem)).toEqual([["tr://kanun/5237", ["9"]]]));

  test("gerekçede kapanmayan tırnak HÜKÜM bölümünü yutmaz", () => {
    for (const t of ["“", '"'])
      expect(oku(karar("5237 sayılı Kanun’un 9. maddesinde yer alan “…kesin…” ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE", { konu: `4. Kuralda ${t}her türlü yargı kararı kesindir denilmiştir.` })), t).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(hukum("5237 sayılı Kanun’un;", "A. 8. maddesindeki “…her… sözünün itirazın reddine,", "B. 9. maddesinde yer alan “…kesin…” ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE,")).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  test("PDF sayfa başlığı hükmün ortasına girer", () => {
    expect(hukum("5237 sayılı Türk Ceza Kanunu’nun;", "A. 5. maddesinin REDDİNE,", "B. 9.", "12", "Esas Sayısı : 2025/254", "Karar Sayısı : 2026/178", "maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,")).toEqual([["tr://kanun/5237", ["9"]]]);
  });
});

describe("mahkemenin hükmü olmayan yerler", () => {
  const RET = "5271 sayılı Kanun’un 250. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE Can DENEME’nin karşıoyu ve OYÇOKLUĞUYLA";

  test("karşı oydaki «iptaline»", () => {
    const ardi = "KARŞIOY GEREKÇESİ\n1. Kuralın Anayasa’nın 36. maddesine aykırı olduğuna ve İPTALİNE, bu nedenle 5271 sayılı Kanun’un 250. maddesinin iptaline karar verilmesi gerekir.\nV. SONUÇ\nKuralın Anayasa’ya aykırı olduğuna ve İPTALİNE karar verilmesi gerektiğinden çoğunluk kararına katılmıyorum.\nÜye\nCan DENEME";
    // «İPTALİNE, bu nedenle»: karşı oy ayırt edilmeye çalışılmaz, boş listede kuşku «okunamadı» olur. Düzenleme uydurulmaz.
    expect(oku(karar(RET, { ardi }))).toEqual(BILINMEYEN);
    expect(oku(karar(RET, { ardi: ardi.replace("ve İPTALİNE, bu nedenle", "ve bu nedenle") }))).toEqual([]);
  });

  test("başvuran mahkemenin kendi HÜKÜM bölümü", () => {
    const konu = `${KONU}\nHÜKÜM: 6100 sayılı Kanun’un 7. maddesinin İPTALİNE, 1/2/2025 tarihinde karar verildi.\nKARŞI OY\nKatılmıyorum.`;
    expect(oku(karar(RET, { konu }))).toEqual(BILINMEYEN);
    expect(oku(karar(RET, { konu: konu.replace("İPTALİNE", "REDDİNE") }))).toEqual([]);
    expect(oku(karar("5271 sayılı Kanun’un 250. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE", { konu }))).toEqual([["tr://kanun/5271", ["250"]]]);
  });

  test("daha önce verilmiş iptal kararına atıf", () => {
    expect(
      hukum("5271 sayılı Kanun’un 250. maddesinde yer alan “…bir…” ibaresi 12/1/2023 tarihli ve E.2022/10, K.2023/4 sayılı kararla iptal edildiğinden bu ibarenin iptaline ilişkin talep hakkında KARAR VERİLMESİNE YER OLMADIĞINA,"),
    ).toEqual([]);
  });
});

describe("erteleme", () => {
  const kural = "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE,";
  const erteleme = (...s: string[]): string | null => iptalleriBul(karar(s)).erteleme;

  test("hüküm alıntılanır; oylama ve bent imi alıntıya girmez", () => {
    expect(erteleme(`A. ${kural}`, "B. İptal hükmünün kararın Resmî Gazete’de yayımlanmasından başlayarak altı ay sonra yürürlüğe girmesine,")).toBe("İptal hükmünün kararın Resmî Gazete’de yayımlanmasından başlayarak altı ay sonra yürürlüğe girmesine");
    expect(erteleme(`${kural} iptal hükmünün KARARIN RESMÎ GAZETE’DE YAYIMLANMASINDAN BAŞLAYARAK BİR YIL SONRA YÜRÜRLÜĞE GİRMESİNE`)).toBe("iptal hükmünün KARARIN RESMÎ GAZETE’DE YAYIMLANMASINDAN BAŞLAYARAK BİR YIL SONRA YÜRÜRLÜĞE GİRMESİNE");
  });

  test("birden çok erteleme hepsiyle verilir", () => {
    const e = erteleme(`A. ${kural}`, "B. 9. maddeye ilişkin iptal hükmünün altı ay sonra yürürlüğe girmesine,", "C. 10. maddeye ilişkin iptal hükmünün dokuz ay sonra yürürlüğe girmesine,")!;
    expect(e).toContain("altı ay sonra");
    expect(e).toContain("dokuz ay sonra");
  });

  test("erteleme talebinin reddi erteleme değildir; iptalsiz kararda erteleme yoktur", () => {
    expect(erteleme(kural, "iptal hükmünün altı ay sonra yürürlüğe girmesine yer olmadığına,")).toBeNull();
    expect(erteleme("5237 sayılı Kanun’un 9. maddesinin REDDİNE, iptal hükmünün altı ay sonra yürürlüğe girmesine,")).toBeNull();
  });

  test("çok uzun alıntı kısaltılır", () => {
    expect(erteleme(`A. ${kural}`, `B. ${"x ".repeat(2_000)} iptal hükmünün altı ay sonra yürürlüğe girmesine,`)!.length).toBeLessThanOrEqual(1_500);
  });
});

describe("bilinmeyen sessiz kalmaz", () => {
  test("iptal var, düzenleme okunamıyor", () => {
    expect(oku(karar("İtiraz konusu kuralların Anayasa’ya aykırı olduğuna ve İPTALİNE", { konu: "" }))).toEqual(BILINMEYEN);
  });

  test("iptal var, düzenleme belli, madde okunamıyor", () => {
    expect(hukum("5237 sayılı Kanun’un “…ağırlaştırılmış…” ibaresinin Anayasa’ya aykırı olduğuna ve İPTALİNE")).toEqual([["tr://kanun/5237", null]]);
  });

  test("hüküm kuralı yazmıyor: başvurunun konusu tekse oradan", () => {
    expect(hukum("İtiraz konusu kuralın Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE")).toEqual([["tr://kanun/5271", ["250"]]]);
    expect(oku(karar("İtiraz konusu kuralların Anayasa’ya aykırı olduğuna ve İPTALİNE", { konu: KONU.replace("250. maddesinin", "250. maddesinin ikinci cümlesinin ve 251. maddesinin") }))).toEqual([["tr://kanun/5271", null]]);
  });

  test("metin hükümden önce ya da hükmün ortasında bitiyor", () => {
    const tam = karar("5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE");
    expect(oku(tam.slice(0, tam.indexOf("VI. HÜKÜM")))).toEqual(BILINMEYEN);
    expect(oku(tam.slice(0, tam.indexOf("VI. HÜKÜM") + 40))).toEqual(BILINMEYEN);
    expect(oku("")).toEqual(BILINMEYEN);
    const iki = karar(["5237 sayılı Kanun’un;", "A. 9. maddesinin İPTALİNE,", "B. 10. maddesinin (1) numaralı"]);
    expect(oku(iki.slice(0, iki.indexOf("(1) numaralı")))).toEqual([["tr://kanun/5237", ["9"]], [null, null]]);
  });

  test("HÜKÜM başlığı düşmüş, hüküm duruyor", () => {
    expect(oku(karar("5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE", { baslik: "" }))).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(oku(karar("5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE", { baslik: "" }))).toEqual([]);
  });
});

describe("hüküm bölümünün seçimi", () => {
  const IPTAL = "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE";
  const RET = "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYÇOKLUĞUYLA";

  test.each([
    "8. Sonuç olarak kural Anayasa’ya aykırıdır.",
    "12. Hüküm, ölçülülük ilkesine aykırıdır.",
    "V. SONUÇ olarak kuralın iptaline karar verilmesi gerekir.",
    "4. HÜKÜM fıkrasının gerekçesine katılmıyorum.",
    "3. Sonuç: kural belirsizdir.",
    "SONUÇ itibarıyla çoğunluğa katılmıyorum.",
  ])("karşı oydaki «%s» başlık değildir", (cumle) => {
    const ardi = `KARŞIOY GEREKÇESİ\n1. Çoğunluğa katılmıyorum.\n${cumle}\nÜye\nCan DENEME`;
    expect(oku(karar(IPTAL, { ardi }))).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(oku(karar(RET, { ardi }))).toEqual([]);
  });

  test("gerekçedeki «Sonuç olarak …» hükümden önce de bölüm açmaz", () => {
    for (const konu of ["7. Sonuç olarak 5237 sayılı Kanun’un 1. maddesinin iptaline karar verilmesi istenmiştir.", "9. Hüküm 1/2/2020 tarihinde karar verildi denilerek kurulmuştur."]) expect(oku(karar(IPTAL, { konu })), konu).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  test("birden çok başlık: kararın kendi gününde kapanan bölüm", () => {
    const eski = "VI. HÜKÜM\n6100 sayılı Kanun’un 7. maddesinin İPTALİNE,\n1/2/2020 tarihinde OYBİRLİĞİYLE karar verildi.";
    expect(oku(karar(IPTAL, { konu: eski }))).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(oku(karar(IPTAL, { ardi: `EK\n${eski}` }))).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(oku(karar(IPTAL, { baslik: "V. SONUÇ", ardi: `EK\n${eski}`, kapanis: "16.7.2026 gününde karar verildi." }))).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  test("künyede gün yoksa tarihli kapanışı olan bölüm yeğlenir", () => {
    const m = (ardi: string): string => karar(IPTAL, { baslik: "SONUÇ:", ardi }).replace("Karar Tarihi : 16/7/2026\n", "");
    expect(oku(m("EK\nSONUÇ:\nKatılmıyorum, itirazın REDDİNE karar verildi."))).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(oku(m("EK\nHÜKÜM:\n6100 sayılı Kanun’un 7. maddesinin REDDİNE\nÜye\nCan DENEME"))).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  /** Künyesinde gün olmayan, kapanışı tarihsiz, başlığı numarasız karar: bölümü ayıran başka ipucu yok. */
  const ipucusuz = (govde: string | string[], ardi: string): string => karar(govde, { baslik: "HÜKÜM:", kapanis: "karar verildi.", ardi }).replace("Karar Tarihi : 16/7/2026\n", "");

  test("numaralı «Sonuç …» cümlesi büyük harfle sürse de başlık değildir", () => {
    for (const cumle of ["3. Sonuç Anayasa’ya aykırıdır; 6100 sayılı Kanun’un 7. maddesinin İPTALİNE karar verildi.", "4. Hüküm Mahkememizce 6100 sayılı Kanun’un 7. maddesinin İPTALİNE biçiminde kurulmalıydı, REDDİNE karar verildi."])
      expect(oku(ipucusuz(IPTAL, `Ek açıklama\n${cumle}`)), cumle).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  test("büyük harfli «V. SONUÇ olarak …», «4. HÜKÜM fıkrasının …» cümlesi başlık değildir", () => {
    for (const cumle of ["V. SONUÇ olarak 6100 sayılı Kanun’un 7. maddesinin İPTALİNE karar verildi.", "4. HÜKÜM fıkrasında 6100 sayılı Kanun’un 7. maddesinin REDDİNE karar verildi.", "V. SONUÇ: kuralın dayandığı 6100 sayılı Kanun’un 7. maddesinin İPTALİNE karar verildi.", "3. Sonuç: itirazın REDDİNE karar verildi."])
      expect(oku(ipucusuz(IPTAL, `Ek açıklama\n${cumle}`)), cumle).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  test("oylama satırının kırılması şerh başlığı sanılmaz", () => {
    for (const oylama of ["farklı gerekçesi\nve OYBİRLİĞİYLE,", "karşı oyu\nve OYÇOKLUĞUYLA,", "FARKLI GEREKÇESİ VE\nOYBİRLİĞİYLE,", "KARŞI OYU VE\nOYÇOKLUĞUYLA,"])
      expect(oku(ipucusuz(["5237 sayılı Kanun’un;", `A. 8. maddesinin itirazın REDDİNE Can DENEME’nin\n${oylama}`, "B. 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,"], "")), oylama).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  const SERHLER = [
    "KARŞIOY GEREKÇESİ",
    "KARŞI OY",
    "Karşı Oy",
    "Karşı Oy Gerekçesi",
    "FARKLI GEREKÇE VE KARŞIOY GEREKÇESİ",
    "KARŞIOY VE FARKLI GEREKÇE",
    "Farklı Gerekçe",
    "KARŞIOY GEREKÇESİ (9. madde yönünden)",
    "AZLIK OYU",
    "MUHALEFET ŞERHİ",
    "KISMİ KARŞIOY GEREKÇESİ",
    "FARKLI/EK GEREKÇE",
  ];
  test.each(SERHLER)("«%s» başlığından sonrası hüküm değildir", (baslik) => {
    const govde = "1. 6100 sayılı Kanun’un 107. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE karar verilmiştir.\nV. SONUÇ\n6100 sayılı Kanun’un 107. maddesinin İPTALİNE karar verildi.";
    const imzasiz = karar(RET).replace(/Başkan\n[\s\S]*$/, "");
    const sessiz = govde.replace(/karar verildi\.$/, "karar verilmelidir.");
    for (const m of [karar(RET, { ardi: `${baslik}\n${govde}` }), `${imzasiz}${baslik}\n${govde}`]) {
      expect(oku(m)).toEqual(BILINMEYEN);
      expect(oku(m.replace(govde, sessiz))).toEqual([]);
    }
    // Kapanış satırı düşmüş hükümde de şerh başlığı sınırdır.
    expect(oku(`${karar(RET, { kapanis: "" }).replace(/Başkan\n[\s\S]*$/, "")}${baslik}\n${sessiz}`)).toEqual([]);
  });

  test("tarihli kapanıştan sonra bölüm uzamaz", () => {
    for (const son of ["1. 6100 sayılı Kanun’un 107. maddesinin İPTALİNE karar verilmesi gerekir.\n17/7/2026 tarihinde karar verildi.", "Not: 6100 sayılı Kanun’un 107. maddesinin İPTALİNE,\n16/7/2026 tarihinde karar verildi."])
      expect(oku(`${karar(RET).replace(/Başkan\n[\s\S]*$/, "")}${son}`), son).toEqual(son.startsWith("Not") ? BILINMEYEN : []);
  });
});

describe("okuyucu kendi çıktısını denetler", () => {
  const RET10 = "B. 10. maddesindeki …her…” ibaresinin itirazın REDDİNE,";

  test.each(["İ P T A L İ N E", "İPTÂLİNE", "İ P T Â L İ N E"])("kapanmayan tırnağın yuttuğu «%s» sayımda çıkar", (soz) => {
    for (const ac of ["“", '"'])
      expect(hukum("5237 sayılı Kanun’un;", `A. 9. maddesinde yer alan ${ac}…kesin… ibaresinin Anayasa’ya aykırı olduğuna ve ${soz},`, ac === "“" ? RET10 : RET10.replace("”", '"'))).toEqual(BILINMEYEN);
  });

  test("hükümde sonuç sözü yoksa «iptal yok» denmez", () => {
    for (const h of ["5237 sayılı Kanun’un 9. maddesi hakkında", "5237 sayılı Kanun’un 9. maddesine ilişkin itirazın KABULÜNE OYBİRLİĞİYLE", "Gereği görüşülüp düşünüldü, dosyanın incelenmesi sonunda", ""]) expect(hukum(h), h).toEqual(BILINMEYEN);
  });

  test("ret ya da yer olmadığı okunduysa ve iptal sözü yoksa boş", () => {
    for (const h of ["itirazın REDDİNE", "KARAR VERİLMESİNE YER OLMADIĞINA", "A. İddianın KABUL EDİLEBİLİR OLDUĞUNA,", "Dosyanın İADESİNE, başvurunun DÜŞMESİNE"]) expect(hukum(`5237 sayılı Kanun’un 9. maddesine ilişkin ${h}`), h).toEqual([]);
  });

  test("künyeli metinde hükmün kapanışı görünmüyorsa kesiktir", () => {
    const ret = karar(["5237 sayılı Kanun’un;", "A. 9. maddesinin itirazın REDDİNE OYBİRLİĞİYLE,", "B. 10. maddesinin İPTALİNE OYBİRLİĞİYLE,"]);
    expect(oku(ret.slice(0, ret.indexOf("OYBİRLİĞİYLE,\nB.") + "OYBİRLİĞİYLE".length))).toEqual(BILINMEYEN);
    expect(oku(ret.slice(0, ret.indexOf(KAPANIS)))).toEqual([["tr://kanun/5237", ["10"]], [null, null]]);
    // Künyesi olmayan alıntı kesik sayılmaz.
    expect(oku("VI. HÜKÜM\n5237 sayılı Kanun’un 9. maddesinin itirazın REDDİNE OYBİRLİĞİYLE")).toEqual([]);
  });

  test("her kesim noktasında: iptal eden karar hiçbir uzunlukta «iptal yok» görünmez", () => {
    const m = karar(["5237 sayılı Kanun’un;", "A. 9. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE,", "B. 10. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE,"]);
    for (let n = 0; n <= m.length; n += 7) expect(oku(m.slice(0, n)).length, `${n}: …${m.slice(Math.max(0, n - 60), n)}`).toBeGreaterThan(0);
  });

  test("tam: false → okunanlara ek olarak okunamadı kaydı", () => {
    const kesik = (m: string): unknown[][] => iptalleriBul(m, { tam: false }).iptaller.map(kisa);
    expect(kesik(karar("5237 sayılı Kanun’un 9. maddesinin itirazın REDDİNE"))).toEqual(BILINMEYEN);
    expect(kesik("")).toEqual(BILINMEYEN);
    expect(kesik(karar("5237 sayılı Kanun’un 9. maddesinin İPTALİNE"))).toEqual([["tr://kanun/5237", ["9"]], [null, null]]);
    expect(iptalleriBul(karar("5237 sayılı Kanun’un 9. maddesinin İPTALİNE"), { tam: true }).iptaller).toHaveLength(1);
    expect(iptalleriBul(karar("5237 sayılı Kanun’un 9. maddesinin İPTALİNE"), {}).iptaller).toHaveLength(1);
  });
});

describe("girişte adı yazılan düzenleme", () => {
  const Y = "Anayasa’ya aykırı olduğuna ve İPTALİNE,";
  const R = "Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE,";

  test.each<[string, string, string]>([
    ["bendiyle … Kanun’a eklenen", "1. (a) bendiyle 3289 sayılı Gençlik ve Spor Hizmetleri Kanunu’na eklenen;", "tr://kanun/3289"],
    ["fıkrasıyla … Kanun’un", "1. (1) numaralı fıkrasıyla 3289 sayılı Kanun’un;", "tr://kanun/3289"],
    ["yalnız düzenlemenin adı", "1. 3289 sayılı Gençlik ve Spor Hizmetleri Kanunu’na eklenen;", "tr://kanun/3289"],
    ["kararname", "1. (a) bendiyle 375 sayılı Kanun Hükmünde Kararname’ye eklenen;", "tr://khk/375"],
    ["değiştiren sözü olmadan", "1. 3289 sayılı Gençlik ve Spor Hizmetleri Kanunu’nun;", "tr://kanun/3289"],
    ["değiştiren sözü olmadan, kararname", "1. 27/6/1989 tarihli ve 375 sayılı Kanun Hükmünde Kararname’nin;", "tr://khk/375"],
  ])("%s: üst bendin maddesi devralınmaz", (_, giris, adres) => {
    const bas = ["7326 sayılı Kanun’un;", "A. 12. maddesinin;", giris];
    expect(hukum(...bas, `a. Geçici 3. maddenin ${Y}`, `b. Geçici 4. maddenin ${R}`, `2. (b) bendinin ${R}`)).toEqual([[adres, ["geçici 3"]]]);
    // Altındaki bent madde yazmıyorsa da kural 12. madde değildir.
    expect(hukum(...bas, `a. Birinci cümlenin ${Y}`, `b. İkinci cümlenin ${R}`)).toEqual([[adres, null]]);
  });

  test("sonuçla biten bentte: değiştirildiği yazıyorsa kural oradadır, yazmıyorsa geçerken anılmıştır", () => {
    const m = (alt: string): unknown[][] => hukum("7326 sayılı Kanun’un;", "A. 12. maddesinin;", `1. ${alt} ${Y}`, `2. İkinci fıkrasının ${R}`);
    expect(m("(a) bendiyle 3289 sayılı Kanun’a eklenen “…spor…” ibaresinin")).toEqual([["tr://kanun/3289", null]]);
    expect(m("3289 sayılı Kanun’a eklenen “…spor…” ibaresinin")).toEqual([["tr://kanun/3289", null]]);
    expect(m("(a) bendiyle 3289 sayılı Kanun’un “…spor…” ibaresinin")).toEqual([["tr://kanun/3289", null]]);
    expect(m("Birinci fıkrasında yer alan 3289 sayılı Kanun’un uygulanmasına ilişkin ibarenin")).toEqual([["tr://kanun/7326", ["12"]]]);
  });

  test("dayanak olarak sonradan anılan kanun, önce yazılan düzenlemeyi silmez", () => {
    for (const dayanak of ["6216 sayılı Kanun’un 43. maddesinin (4) numaralı fıkrası gereğince", "30/3/2011 tarihli ve 6216 sayılı Kanun’un 43. maddesi uyarınca"])
      expect(hukum("(75) numaralı Cumhurbaşkanlığı Kararnamesi’nin;", "A. 4. maddesinin;", `1. (a) bendiyle (2) numaralı Cumhurbaşkanlığı Kararnamesi’ne ekli (I) sayılı Cetvel’e eklenen ibarelerin ${dayanak} İPTALİNE,`, `2. (b) bendinin ${R}`)).toEqual([["tr://cbk/2", null]]);
  });
});

describe("iptal edilen cetvel: etkilenen, cetvelin düzenlemesidir", () => {
  const govde = (no: number, son: string): string[] => ["(75) numaralı Bazı Cumhurbaşkanlığı Kararnamelerinde Değişiklik Yapılması Hakkında Cumhurbaşkanlığı Kararnamesi’nin;", `A. 4. maddesiyle (${no}) numaralı Cumhurbaşkanlığı Kararnamesi’ne ekli (I) sayılı Cetvel’e eklenen ibarelerin ${son} İPTALİNE,`, "B. 5. maddesinin REDDİNE,"];

  test("dayanak yazılsın yazılmasın aynı sonuç", () => {
    for (const no of [2, 3])
      for (const son of ["Anayasa’ya aykırı olduğuna ve", "6216 sayılı Kanun’un 43. maddesinin (4) numaralı fıkrası gereğince", "6216 sayılı Kanun’un 43. maddesi uyarınca", "konu bakımından yetki yönünden Anayasa’ya aykırı olduğuna ve"])
        expect(hukum(...govde(no, son)), `${no} ${son}`).toEqual([[`tr://cbk/${no}`, null]]);
  });

  test("maddenin alt bendinde anılan cetvel: madde değil, cetvelin düzenlemesi", () => {
    for (const cetvel of ["5018 sayılı Kanun’a ekli (II) sayılı Cetvel’in 45. sırasının", "5018 sayılı Kamu Malî Yönetimi ve Kontrol Kanunu’nun eki (II) sayılı listenin"])
      expect(hukum("7326 sayılı Kanun’un;", "A. 12. maddesinin;", `1. ${cetvel} Anayasa’ya aykırı olduğuna ve İPTALİNE,`, "2. İkinci fıkrasının REDDİNE,"), cetvel).toEqual([["tr://kanun/5018", null]]);
  });

  test("«24. maddesiyle;» girişinin altındaki cetvel; altında başka düzenleme yoksa maddenin kendisi", () => {
    const m = (alt: string): unknown[][] => hukum("7326 sayılı Kanun’un;", "A. 24. maddesiyle;", `1. ${alt} Anayasa’ya aykırı olduğuna ve İPTALİNE,`, "2. İkinci cümlesinin REDDİNE,");
    expect(m("5018 sayılı Kanun’a ekli (II) sayılı Cetvel’in 45. sırasının")).toEqual([["tr://kanun/5018", null]]);
    expect(m("5510 sayılı Kanun’a eklenen geçici 82. maddenin")).toEqual([["tr://kanun/5510", ["geçici 82"]]]);
    expect(m("5510 sayılı Kanun’un “…prim…” ibaresinin")).toEqual([["tr://kanun/5510", null]]);
    expect(m("Birinci cümlesinin")).toEqual([["tr://kanun/7326", ["24"]]]);
  });
});

describe("hem harf hem Romen rakamı olabilen bent imi", () => {
  const R = "Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE,";
  const Y = "Anayasa’ya aykırı olduğuna ve İPTALİNE,";
  const HARFLER = "abcçdefgğhıijklm";

  test.each(["f", "g", "ğ", "h", "ı"])("«%s.» bendinin altındaki «i. … ii. …» Romen listesidir", (harf) => {
    const n = HARFLER.indexOf(harf);
    for (const buyuk of [false, true]) {
      const im = (s: string): string => (buyuk ? s.toLocaleUpperCase("tr") : s);
      const romen = (i: number): string => (buyuk ? ["I", "II", "III"][i]! : ["i", "ii", "iii"][i]!);
      const bas = ["7326 sayılı Kanun’un;", buyuk ? "1) 12. maddesinin;" : "A. 12. maddesinin;", ...[...HARFLER.slice(0, n)].map((h, i) => `${im(h)}. (${i + 1}) numaralı fıkrasının ${R}`)];
      const son = [...HARFLER.slice(n + 1, n + 3)].filter((h) => h !== "i" && h !== "ı").map((h) => `${im(h)}. (40) numaralı fıkrasının ${R}`);
      expect(hukum(...bas, `${im(harf)}. (20) numaralı fıkrasıyla 5237 sayılı Kanun’un 53. maddesinin;`, `${romen(0)}. Birinci fıkrasının ${R}`, `${romen(1)}. İkinci fıkrasının ${Y}`, ...son), `${im(harf)} 53`).toEqual([["tr://kanun/5237", ["53"]]]);
      expect(hukum(...bas, `${im(harf)}. (20) numaralı fıkrasıyla 5237 sayılı Kanun’a eklenen;`, `${romen(0)}. Geçici 3. maddenin ${Y}`, `${romen(1)}. Geçici 4. maddenin ${R}`, ...son), `${im(harf)} geçici 3`).toEqual([["tr://kanun/5237", ["geçici 3"]]]);
    }
  });

  test("«ı. … i. … j. …» harf sırasıdır", () => {
    const liste = (iptal: string): string[] => ["7326 sayılı Kanun’un;", ...[...HARFLER.slice(0, 14)].map((h, i) => `${h}. ${i + 1}. maddesinin ${h === iptal ? Y : R}`)];
    expect(hukum(...liste("i"))).toEqual([["tr://kanun/7326", ["12"]]]);
    expect(hukum(...liste("j"))).toEqual([["tr://kanun/7326", ["13"]]]);
    // `ı.` ile başlayan alt liste yok: `i.` öncekinin maddesini almaz.
    expect(hukum("7326 sayılı Kanun’un;", ...[...HARFLER.slice(0, 11)].map((h, i) => `${h}. ${i + 1}. maddesinin ${R}`), `i. 12. maddesiyle 5510 sayılı Kanun’a eklenen 8/A maddesinin ${Y}`, `j. 13. maddesinin ${Y}`)).toEqual([
      ["tr://kanun/5510", ["8/A"]],
      ["tr://kanun/7326", ["13"]],
    ]);
  });

  test("«i.» harfse «ı.» bendinin düzenlemesini almaz", () => {
    const m = (...son: string[]): unknown[][] => hukum("7326 sayılı Kanun’un;", ...[...HARFLER.slice(0, 10)].map((h, i) => `${h}. ${i + 1}. maddesinin ${R}`), `ı. 11. maddesiyle 5510 sayılı Kanun’a eklenen 8/A maddesinin ${R}`, `i. 12. maddesinin ${Y}`, ...son);
    expect(m(`j. 13. maddesinin ${R}`)).toEqual([["tr://kanun/7326", ["12"]]]);
    expect(m("j. 13. maddesinin;", `i. Birinci cümlesinin ${R}`, `ii. İkinci cümlesinin ${R}`)).toEqual([["tr://kanun/7326", ["12"]]]);
    // `j.`nin altındaki listenin `i.` imi kaynakta düşmüş.
    expect(m("j. 13. maddesinin;", `Birinci cümlesinin ${R}`, `ii. İkinci cümlesinin ${R}`)).toEqual([["tr://kanun/7326", ["12"]]]);
  });

  test("«ii.» imi kaynakta düşmüşse de «i.» sırası gelmeden harf sayılmaz", () => {
    for (const n of [7, 8]) expect(hukum("7326 sayılı Kanun’un;", ...[...HARFLER.slice(0, n)].map((h, i) => `${h}. ${i + 1}. maddesinin ${R}`), `${HARFLER[n]}. 20. maddesinin;`, `i. Birinci cümlesinin ${Y}`, `iii. Üçüncü cümlesinin ${R}`), HARFLER[n]).toEqual([["tr://kanun/7326", ["20"]]]);
  });

  test("iki ayrı harf altında iki Romen listesi", () => {
    const m = [...HARFLER.slice(0, 7)].map((h, i) => `${h}. ${i + 1}. maddesinin ${R}`);
    expect(hukum("7326 sayılı Kanun’un;", ...m, "ğ. 8. maddesinin;", `i. Birinci cümlesinin ${R}`, `ii. İkinci cümlesinin ${Y}`, "h. 9. maddesinin;", `i. Birinci cümlesinin ${Y}`, `ii. İkinci cümlesinin ${R}`, `ı. 10. maddesinin ${R}`)).toEqual([["tr://kanun/7326", ["8", "9"]]]);
  });

  test("üç basamaklı bent numarası", () => {
    // Öncekinin düzenlemesi sürmez: `100.` bent imi olarak okunmuştur.
    const m = Array.from({ length: 102 }, (_, i) => (i % 2 === 0 ? `${i + 1}. ${i + 200}. maddesiyle 5510 sayılı Kanun’a eklenen 8/A maddesinin ${R}` : `${i + 1}. ${i + 200}. maddesinin ${i > 98 ? Y : R}`));
    expect(hukum("7326 sayılı Kanun’un;", ...m)).toEqual([["tr://kanun/7326", ["299", "301"]]]);
  });
});

describe("«…den sonra gelmek üzere»", () => {
  test.each<[string, string, string[]]>([
    ["fıkrasından sonra", "5510 sayılı Kanun’un 8. maddesinin ikinci fıkrasından sonra gelmek üzere eklenen üçüncü fıkranın", ["8"]],
    ["cümlesinden sonra", "5510 sayılı Kanun’un 8. maddesinin birinci fıkrasının ikinci cümlesinden sonra gelmek üzere eklenen üçüncü cümlenin", ["8"]],
    ["bendinden sonra, ekleyen kanunla", "5510 sayılı Kanun’un 8. maddesinin (b) bendinden sonra gelmek üzere 7326 sayılı Kanun’un 10. maddesiyle eklenen (c) bendinin", ["8"]],
    ["maddesinden sonra: yeni madde", "5510 sayılı Kanun’un 8. maddesinden sonra gelmek üzere eklenen 8/A maddesinin", ["8/A"]],
    ["maddelerinden sonra", "5510 sayılı Kanun’un 8. ve 9. maddelerinden sonra gelmek üzere eklenen 9/A maddesinin", ["9/A"]],
  ])("%s", (_, kural, maddeler) => expect(hukum(`${kural} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE`)).toEqual([["tr://kanun/5510", maddeler]]));
});

describe("erteleme iptallerin hepsini mi kapsıyor", () => {
  const Y = "Anayasa’ya aykırı olduğuna ve İPTALİNE,";
  const SONRA = "Resmî Gazete’de yayımlanmasından başlayarak dokuz ay sonra yürürlüğe girmesine,";
  const kismi = (...s: string[]): [boolean, boolean] => {
    const r = iptalleriBul(karar(["5237 sayılı Kanun’un;", ...s]));
    return [r.erteleme !== null, r.ertelemeKismi];
  };

  test("hepsi: tek iptal, bent bent erteleme, ortak cümle", () => {
    for (const s of [
      [`A. 9. maddesinin ${Y}`, `B. İptal hükmünün ${SONRA}`],
      [`A. 9. maddesinin ${Y} iptal hükmünün ${SONRA}`, `B. 10. maddesinin ${Y} iptal hükmünün ${SONRA}`],
      ["A. 9. maddesinin;", `1. ${Y}`, `2. İptal hükmünün ${SONRA}`, "B. 10. maddesinin;", `1. ${Y}`, `2. İptal hükmünün ${SONRA}`],
      [`A. 9. maddesinin ${Y}`, `B. 10. maddesinin ${Y}`, `C. İptal hükümlerinin ${SONRA}`],
      [`A. 9. maddesinin ${Y}`, `B. 10. maddesinin ${Y} iptal hükümlerinin ${SONRA}`],
      ["A. 9. maddesinin,", "B. 10. maddesinin,", `Anayasa’ya aykırı olduklarına ve İPTALLERİNE, iptal hükümlerinin ${SONRA}`],
      [`A. 9. maddesinin ${Y}`, `B. 10. maddesinin ${Y}`, `C. 9. ve 10. maddelere ilişkin iptal hükümlerinin ${SONRA}`],
      [`A. 9. maddesinin ${Y} iptal hükmünün ${SONRA}`, "B. 10. maddesinin REDDİNE,"],
    ])
      expect(kismi(...s), s.join(" ")).toEqual([true, false]);
  });

  test("yalnız bir bölümü", () => {
    for (const s of [
      [`A. 9. maddesinin ${Y} iptal hükmünün ${SONRA}`, `B. 10. maddesinin ${Y}`],
      [`A. 9. maddesinin ${Y}`, `B. 10. maddesinin ${Y} iptal hükmünün ${SONRA}`],
      [`A. 9. maddesinin ${Y}`, `B. 10. maddesinin ${Y}`, `C. 10. maddeye ilişkin iptal hükmünün ${SONRA}`],
      ["A. 9. maddesinin;", `1. ${Y}`, `2. İptal hükmünün ${SONRA}`, `B. 10. maddesinin ${Y}`],
      [`A. 9. maddesinin ${Y}`, "B. 10. maddesinin;", `1. Birinci cümlesinin ${Y}`, `2. İkinci cümlesinin ${Y}`, `3. İptal hükümlerinin ${SONRA}`],
    ])
      expect(kismi(...s), s.join(" ")).toEqual([true, true]);
  });

  test("hangileri için olduğu belli değil", () => {
    expect(kismi(`A. 9. maddesinin ${Y}`, `B. 10. maddesinin ${Y}`, `C. İptal hükmünün ${SONRA}`)).toEqual([true, true]);
    expect(kismi(`A. 9. maddesinin ${Y}`, `B. 11. maddeye ilişkin iptal hükmünün ${SONRA}`)).toEqual([true, true]);
    // İptallerin hepsi ertelenmiş, ama okunamamış bir iptalden daha söz ediliyor.
    expect(kismi(`A. 9. maddesinin ${Y} iptal hükmünün ${SONRA}`, `B. 11. maddeye ilişkin iptal hükmünün ${SONRA.replace("dokuz", "altı")}`)).toEqual([true, true]);
    const m = karar(`5237 sayılı Kanun’un 9. maddesinin ${Y} iptal hükmünün ${SONRA}`);
    expect(iptalleriBul(m).ertelemeKismi).toBe(false);
    expect(iptalleriBul(m, { tam: false }).ertelemeKismi).toBe(true);
  });

  test("tekil hüküm yalnız önündeki iptali kapsar", () => {
    const uc = [`A. 8. maddesinin ${Y} 9. maddesinin ${Y} 10. maddesinin ${Y} iptal hükmünün ${SONRA}`];
    expect(kismi(...uc)).toEqual([true, true]);
    expect(kismi(...uc, `B. İptal hükmünün ${SONRA.replace("dokuz", "altı")}`)).toEqual([true, true]);
    // 8 ve 9 hâlâ belirsiz; ikinci tekil hüküm 9'a bağlansaydı üçüncüsü hepsini kapsamış görünürdü.
    expect(kismi(`${uc[0]} iptal hükmünün ${SONRA.replace("dokuz", "altı")} iptal hükmünün ${SONRA.replace("dokuz", "beş")}`)).toEqual([true, true]);
  });

  test("aynı maddeyi iptal eden iki söz: adıyla erteleme ikisini de kapsar, tekilse belirsizdir", () => {
    const iki = ["A. 9. maddesinin;", `1. Birinci cümlesinin ${Y}`, `2. İkinci cümlesinin ${Y}`];
    expect(kismi(...iki, `B. 9. maddeye ilişkin iptal hükümlerinin ${SONRA}`)).toEqual([true, false]);
    expect(kismi(...iki, `B. 9. maddeye ilişkin iptal hükmünün ${SONRA}`)).toEqual([true, true]);
    expect(kismi(`A. 9. maddesinin ${Y}`, `B. 9. maddeye ilişkin iptal hükmünün ${SONRA}`, `C. 9. maddeye ilişkin iptal hükmünün ${SONRA.replace("dokuz", "altı")}`)).toEqual([true, false]);
  });

  test("erteleme yoksa false", () => {
    expect(kismi(`A. 9. maddesinin ${Y}`, `B. 10. maddesinin ${Y}`)).toEqual([false, false]);
    expect(kismi("A. 9. maddesinin REDDİNE,")).toEqual([false, false]);
    expect(iptalleriBul("", { tam: false }).ertelemeKismi).toBe(false);
  });
});

describe("boş liste yalnız bilinen bir sonuçla döner", () => {
  const RET = "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE";
  const YURURLUK = "V. YÜRÜRLÜĞÜN DURDURULMASI TALEBİ\nYürürlüğün durdurulması talebinin REDDİNE 16/7/2026 tarihinde OYBİRLİĞİYLE karar verildi.";
  const IPTAL = "5237 sayılı Kanun’un 9. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE";

  test("bölüm yanlış seçildiyse hükmün dışındaki «İPTALİNE» görülür", () => {
    // Yürürlük bölümü kararın gününde kapanıyor, HÜKÜM başlığı okunamıyor.
    for (const baslik of ["VI. HÜKM", "", "VI. KARAR", "VI. H0KÜM"]) expect(oku(karar(IPTAL, { baslik: `${YURURLUK}\n${baslik}` })), baslik).toEqual(BILINMEYEN);
    // Hükümden sonra ikinci bir HÜKÜM, aynı gün.
    for (const baslik of ["VII. HÜKÜM", "VII- HÜKÜM:"]) expect(oku(karar(IPTAL, { ardi: `${baslik}\nYürürlüğün durdurulması talebinin REDDİNE 16/7/2026 tarihinde karar verildi.` })), baslik).toEqual(BILINMEYEN);
    // Küçük harfli tespit de sayılır.
    expect(oku(karar(IPTAL.replace("İPTALİNE OYBİRLİĞİYLE", "iptaline oybirliğiyle"), { baslik: YURURLUK }))).toEqual(BILINMEYEN);
  });

  test("hükmün dışında anlatılan ya da istenen iptal kuşku değildir", () => {
    for (const soz of ["12. Kuralın İPTALİNE karar verilmiştir (E.2020/1, K.2021/2).", "12. Kuralın Anayasa’ya aykırı olduğuna ve iptaline oybirliğiyle karar verilmiştir.", "12. Kuralın İPTALİNE karar verilmesi istenmiştir.", "12. Kuralın iptaline ve yürürlüğünün durdurulmasına karar verilmesi talep edilmiştir."]) {
      expect(oku(karar(RET, { konu: soz })), soz).toEqual([]);
      expect(oku(karar(RET, { ardi: `KARŞIOY GEREKÇESİ\n${soz}` })), soz).toEqual([]);
    }
  });

  test("bentleri ayrı ayrı kapanan hüküm bir bütündür", () => {
    const m = (gun: string, ...son: string[]): unknown[][] => hukum(`A. 5237 sayılı Kanun’un 8. maddesinin itirazın REDDİNE ${gun} tarihinde OYBİRLİĞİYLE karar verildi.`, ...son);
    expect(m("16/7/2026", `B. ${IPTAL},`)).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(m("9/7/2026", `B. ${IPTAL},`)).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(m("9/7/2026", "B. 10. maddesinin REDDİNE 9/7/2026 tarihinde karar verildi.", `C. ${IPTAL},`)).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(hukum("1- 5237 sayılı Kanun’un 8. maddesinin itirazın REDDİNE 16/7/2026 gününde karar verildi.", `2- ${IPTAL},`)).toEqual([["tr://kanun/5237", ["9"]]]);
    // Sırası gelmeyen im hükmün devamı değildir; oradaki iptal yine de sessiz kalmaz.
    expect(m("16/7/2026", `F. ${IPTAL},`)).toEqual(BILINMEYEN);
    expect(oku(karar([`A. ${RET} 16/7/2026 tarihinde karar verildi.`, `F. ${IPTAL},`], { konu: "E. ESASIN İNCELENMESİ" }))).toEqual(BILINMEYEN);
    expect(oku(karar(RET, { ardi: `B. Not\n${IPTAL}, 16/7/2026 tarihinde karar verildi.` }))).toEqual(BILINMEYEN);
  });

  test("bentten sonra şerh ya da imza geliyorsa hüküm orada biter", () => {
    const m = `${karar(`A. ${RET}`).replace(/Başkan\n[\s\S]*$/, "")}B. sırasına kayıtlı dosya hakkında\nKARŞIOY GEREKÇESİ\n6100 sayılı Kanun’un 7. maddesinin REDDİNE, 8. maddesinin İPTALİNE,\n17/7/2026 tarihinde karar verildi.`;
    expect(oku(m)).toEqual(BILINMEYEN);
    expect(oku(m.replace("KARŞIOY GEREKÇESİ", "Üye"))).toEqual(BILINMEYEN);
  });

  test.each(["VI. HÜKÜM.", "VI. HÜKÜM -", "VI. HÜKÜM:", "VI- HÜKÜM –", "VI. HÜKÜM\nanılan nedenlerle", "VI. HÜKÜM.\naçıklanan nedenlerle"])("başlık «%s», önünde aynı gün kapanan yürürlük bölümü", (baslik) => {
    expect(oku(karar(IPTAL, { baslik: `${YURURLUK}\n${baslik}` }))).toEqual([["tr://kanun/5237", ["9"]]]);
    expect(oku(karar(RET, { baslik: `${YURURLUK}\n${baslik}` }))).toEqual([]);
  });

  test("satır ortasında kırılan «… HÜKÜM» başlık değildir", () => {
    const m = karar(IPTAL, { baslik: "HÜKÜM:", kapanis: "karar verildi.", ardi: "Ek açıklama, bkz. V. HÜKÜM\nfıkrası; 6100 sayılı Kanun’un 7. maddesinin REDDİNE karar verildi." }).replace("Karar Tarihi : 16/7/2026\n", "");
    expect(oku(m)).toEqual([["tr://kanun/5237", ["9"]]]);
  });

  test("tanınmayan sonuç sözü", () => {
    for (const son of ["YOK HÜKMÜNDE OLDUĞUNA OYBİRLİĞİYLE,", "yok hükmünde olduğuna OYBİRLİĞİYLE,", "YOK HÜKMÜNDE SAYILMASINA,", "KABULÜNE OYBİRLİĞİYLE,", "KABUL EDİLMESİNE Can DENEME’nin karşıoyu ve OYÇOKLUĞUYLA,", "YETKİSİZ OLDUĞUNA,", "yürürlüğünün DURDURULMASINA,"]) {
      const bent = `5237 sayılı Kanun’un 10. maddesine ilişkin talebin ${son}`;
      expect(hukum(bent), son).toEqual(BILINMEYEN);
      if (!son.includes("DURDURULMASINA")) expect(hukum(`A. ${RET},`, `B. ${bent}`), `ret + ${son}`).toEqual(BILINMEYEN);
    }
  });

  test("ret yanında durabilen sözler", () => {
    for (const son of [
      "yürürlüğünün DURDURULMASINA YER OLMADIĞINA,",
      "incelemenin ERTELENMESİNE OYBİRLİĞİYLE,",
      "dosyanın Mahkemesine GÖNDERİLMESİNE,",
      "kararın bir örneğinin TEBLİĞİNE,",
      "kararın Resmî Gazete’de YAYIMLANMASINA,",
      "iddianın KABUL EDİLEMEZ OLDUĞUNA,",
      "hakkının İHLAL EDİLMEDİĞİNE,",
      "maddelerinin Anayasa’ya aykırı OLMADIKLARINA,",
    ])
      expect(hukum(`A. ${RET},`, `B. 5237 sayılı Kanun’un 10. maddesinin ${son}`), son).toEqual([]);
  });

  test("oylaması olup sonucu okunamayan bent", () => {
    for (const bozuk of ["İPT@L1NE", "1PTAL1NE", "lPTALlNE"]) {
      expect(hukum(`A. ${RET},`, `B. 5237 sayılı Kanun’un 10. maddesinin ${bozuk} OYBİRLİĞİYLE,`), bozuk).toEqual(BILINMEYEN);
      expect(hukum(`A. ${RET},`, `B. 5237 sayılı Kanun’un 10. maddesinin ${bozuk} OYBİRLİĞİYLE,`, "C. 11. maddesinin REDDİNE,"), bozuk).toEqual(BILINMEYEN);
      expect(hukum(`A. ${IPTAL},`, `B. 5237 sayılı Kanun’un 10. maddesinin ${bozuk} OYBİRLİĞİYLE,`), bozuk).toEqual([["tr://kanun/5237", ["9"]], [null, null]]);
    }
    for (const kucuk of ["dosyanın ayrılmasına", "iddianın kabul edilebilir olduğuna"]) expect(hukum(`A. ${RET},`, `B. 10. maddesine ilişkin ${kucuk} OYBİRLİĞİYLE,`), kucuk).toEqual([]);
    // Sonucun iki kez oylanması ve ortak oylama bozukluk değildir.
    expect(hukum(`A. ${RET.replace(" OYBİRLİĞİYLE", "")} esasta OYBİRLİĞİYLE, gerekçede OYÇOKLUĞUYLA,`, "B. 10. maddesinin;", "1. Birinci fıkrasının REDDİNE,", "2. İkinci fıkrasının REDDİNE,", "OYBİRLİĞİYLE,")).toEqual([]);
  });

  test("tırnak içindeki «İPTALİNE» istenen metnin parçasıdır", () => {
    for (const ibare of ["“…İPTALİNE…” ibaresinin", "“İPTALİNE” sözcüğünün", '"...İPTALİNE..." ibaresinin']) {
      expect(hukum(`5237 sayılı Kanun’un 9. maddesinde yer alan ${ibare} Anayasa’ya aykırı olmadığına ve itirazın REDDİNE OYBİRLİĞİYLE,`), ibare).toEqual([]);
      expect(hukum(`5237 sayılı Kanun’un 9. maddesinde yer alan ${ibare} Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE,`), ibare).toEqual([["tr://kanun/5237", ["9"]]]);
    }
  });
});

describe("siyasi parti kararı norm denetimi değildir", () => {
  const MALI = ["Sentetik Partinin 2022 yılı kesin hesabının incelenmesi sonunda, gelir ve giderlerinin 2820 sayılı Siyasi Partiler Kanunu’na uygun OLDUĞUNA", "A. Giderlerin 2820 sayılı Kanun’a uygun olduğuna,\nB. 1.250,00 TL’nin 2820 sayılı Kanun’un 75. maddesi gereğince HAZİNEYE GELİR KAYDEDİLMESİNE,", "1.250,00 TL’nin Hazineye irat kaydedilmesine,"];
  const KAPATMA = ["Sentetik Partinin 2820 sayılı Kanun’un 101. maddesi gereğince KAPATILMASINA,", "Partinin eylemlerinin Anayasa’nın 68. maddesine aykırı olduğuna, Can DENEME’nin karşıoyu ve OYÇOKLUĞUYLA,"];
  /** Künyesinde ya da başlığında karar türü yazan, itiraz ve iptal davası satırı olmayan karar. */
  const parti = (hukum: string, { ek = "", baslik = "", konu = "" }: { ek?: string; baslik?: string; konu?: string }): string =>
    ["Anayasa Mahkemesi Başkanlığından:", baslik, `Esas Sayısı : 2024/12${ek}`, "Karar Sayısı : 2026/90", "Karar Tarihi : 16/7/2026", konu, "1. Sentetik Partinin hesapları incelenmiştir.", "V. HÜKÜM", hukum, KAPANIS, "Başkan", "Ayşe ÖRNEK"].join("\n");

  test.each<[string, { ek?: string; baslik?: string; konu?: string }, string[]]>([
    ["künyede (Siyasi Parti Mali Denetimi)", { ek: " (Siyasi Parti Mali Denetimi)" }, MALI],
    ["künyede (Siyasî Parti - Malî Denetim)", { ek: " (Siyasî Parti - Malî Denetim)" }, MALI],
    ["başlıkta mali denetim kararı", { baslik: "SİYASİ PARTİ MALİ DENETİMİ KARARI" }, MALI],
    ["başlıkta mali denetimin konusu", { konu: "I. MALİ DENETİMİN KONUSU" }, MALI],
    ["küçük harfli başlık", { konu: "I. Mali Denetimin Konusu" }, MALI],
    ["künyede (Siyasi Parti Kapatma)", { ek: " (Siyasi Parti Kapatma)" }, KAPATMA],
    ["başlıkta parti kapatma", { baslik: "SİYASİ PARTİ KAPATMA DAVASI" }, KAPATMA],
  ])("%s", (_, tur, hukumler) => {
    for (const h of hukumler) {
      const m = parti(h, tur);
      for (const [ad, x] of [["paragraf", m], ["tek satır", m.replace(/\n+/g, " ")]] as const) if (ad === "paragraf" || tur.konu !== "I. Mali Denetimin Konusu") expect(oku(x), `${ad}: ${h}`).toEqual([]);
      // Karar türü künyeden bellidir: kesik metin de norm denetimi değildir.
      expect(iptalleriBul(m.slice(0, m.indexOf("V. HÜKÜM")), { tam: false }).iptaller).toEqual([]);
      expect(iptalleriBul(m).esasKarar).toBe("E: 2024/12, K: 2026/90");
    }
  });

  test("türü künyede ya da başlıkta yazmıyorsa hükümdeki söz yetmez", () => {
    for (const h of [...MALI, KAPATMA[0]!]) {
      expect(oku(parti(h, {})), h).toEqual(BILINMEYEN);
      expect(oku(parti(h, { konu: "2. Siyasi partilerin mali denetimi Anayasa’nın 69. maddesinde düzenlenmiştir." })), h).toEqual(BILINMEYEN);
    }
  });

  test("gerçek norm denetimi düşmez", () => {
    const iptal = "2820 sayılı Siyasi Partiler Kanunu’nun 74. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE";
    const kural = [["tr://kanun/2820", ["74"]]];
    // Konusu siyasi partilerin mali denetimi ya da kapatılması olan itiraz.
    for (const konu of ["İTİRAZIN KONUSU: 2820 sayılı Siyasi Partiler Kanunu’nun mali denetime ilişkin 74. maddesinin iptaline karar verilmesi talebidir.", "I. İPTALİ İSTENEN KANUN HÜKMÜ\nMALİ DENETİM\nMADDE 74- Siyasi partilerin mali denetimi yapılır.", "İPTAL DAVASININ KONUSU: 2820 sayılı Kanun’un siyasi parti kapatma davalarına ilişkin 101. maddesi"]) {
      expect(oku(karar(iptal, { konu })), konu).toEqual(kural);
      // Sonucu okunamayan itiraz da «norm denetimi değil» sayılmaz.
      expect(oku(karar("2820 sayılı Kanun’un 74. maddesi hakkında", { konu: `İTİRAZ YOLUNA BAŞVURAN: Sentetik Mahkemesi\n${konu}` })), konu).toEqual(BILINMEYEN);
    }
    // İptali istenen maddenin başlığı ya da itirazın konusu karar türü sözüne benziyor.
    for (const konu of ["İTİRAZ YOLUNA BAŞVURAN: Sentetik Mahkemesi\nMali denetimin konusu\nMADDE 74- Denetim gelir ve giderleri kapsar.", "İTİRAZIN KONUSU: SİYASİ PARTİ KAPATMA DAVALARINA ilişkin 101. madde", "I. İPTALİ İSTENEN KANUN HÜKMÜ\nSİYASİ PARTİ MALİ DENETİMİ\nMADDE 74-"])
      expect(oku(karar("2820 sayılı Kanun’un 74. maddesi hakkında", { konu })), konu).toEqual(BILINMEYEN);
    // Gerekçede anılan parti kararı.
    expect(oku(karar("2820 sayılı Kanun’un 74. maddesi hakkında", { konu: `${KONU}\n5. AYM, E.2008/1 (Siyasi Parti Kapatma), K.2008/2 sayılı kararda belirtildiği üzere` }))).toEqual(BILINMEYEN);
    // Künyesi parti kararı olsa da mahkemenin «İPTALİNE» sözü varsa okunur.
    expect(oku(parti(iptal, { ek: " (Siyasi Parti Kapatma)" }))).toEqual(kural);
  });
});

describe("bağlaçla süren talep", () => {
  const kural = "5237 sayılı Kanun’un 9. maddesinin";

  test("ret", () => {
    for (const son of [
      "iptaline ve yürürlüğünün durdurulmasına ilişkin taleplerin REDDİNE",
      "İPTALİNE ve YÜRÜRLÜĞÜNÜN DURDURULMASINA ilişkin taleplerin REDDİNE",
      "iptaline ve yürürlüğünün durdurulmasına ilişkin talebin REDDİNE",
      "iptaline veya yürürlüğünün durdurulmasına yönelik istemin REDDİNE",
      "iptaline ile yürürlüğünün durdurulmasına dair istemlerin esastan REDDİNE",
      "iptaline ya da yeniden incelenmesine yönelik başvurunun REDDİNE",
      "İPTALİNE ve 10. maddesinin yürürlüğünün durdurulmasına karar verilmesi taleplerinin REDDİNE",
      "iptaline ve 10. maddesinin iptaline ilişkin taleplerin REDDİNE",
      "iptaline ve bu kural yönünden ileri sürülen iddialara ilişkin itirazların REDDİNE",
    ])
      expect(hukum(`${kural} ${son} OYBİRLİĞİYLE,`), son).toEqual([]);
  });

  test("büyük harfli «İPTALİNE» ve çoğul talep iki yoruma açıktır: okunamadı", () => {
    for (const son of ["İPTALİNE ve kalan kısmına ilişkin taleplerin REDDİNE", "İPTALİNE ve 10. maddesinin iptaline yönelik istemlerin REDDİNE"]) expect(hukum(`${kural} ${son} OYBİRLİĞİYLE,`), son).toEqual(BILINMEYEN);
  });

  test("iptal: bağlacın ardındaki talep başka bir şeyindir", () => {
    for (const son of [
      "Anayasa’ya aykırı olduğuna ve İPTALİNE ve yürürlüğünün durdurulmasına ilişkin talebin REDDİNE",
      "Anayasa’ya aykırı olduklarına ve İPTALLERİNE ve yürürlüklerinin durdurulmasına ilişkin taleplerin REDDİNE",
      "İPTALİNE ve 10. maddesinin yürürlüğünün durdurulmasına ilişkin talebin REDDİNE",
      "İPTALİNE ve yürürlüğünün DURDURULMASINA",
      "İPTALİNE, yürürlüğünün durdurulmasına ilişkin talebin REDDİNE",
    ])
      expect(hukum(`${kural} ${son} OYBİRLİĞİYLE,`), son).toEqual([["tr://kanun/5237", ["9"]]]);
  });
});

describe("girişte sınır olarak anılan düzenleme", () => {
  const Y = "Anayasa’ya aykırı olduğuna ve İPTALİNE,";
  const R = "Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE,";

  test.each([
    "657 sayılı Devlet Memurları Kanunu’na tabi personel yönünden;",
    "657 sayılı Kanun’a tabi olanlar bakımından;",
    "6183 sayılı Kanun’un uygulanmasına ilişkin;",
    "6183 sayılı Kanun’un uygulanmasına ilişkin olarak;",
    "5237 sayılı Türk Ceza Kanunu kapsamındaki suçlar bakımından;",
    "5237 sayılı Türk Ceza Kanunu’nda tanımlanan suçlar yönünden;",
    "375 sayılı Kanun Hükmünde Kararname’ye tabi personel açısından;",
    "657 sayılı Devlet Memurları Kanunu kapsamında;",
  ])("«%s»: üst bendin düzenlemesi ve maddesi sürer", (giris) => {
    expect(hukum("6100 sayılı Kanun’un 20. maddesinin;", `A. ${giris}`, `1. Birinci fıkrasının ${Y}`, `2. İkinci fıkrasının ${R}`)).toEqual([["tr://kanun/6100", ["20"]]]);
    expect(hukum("6100 sayılı Kanun’un;", `A. ${giris}`, `1. 20. maddesinin ${Y}`, `2. 21. maddesinin ${R}`)).toEqual([["tr://kanun/6100", ["20"]]]);
  });

  test("aynı söz sonuçla biten parçada, maddeden önce", () => {
    expect(hukum("6100 sayılı Kanun’un;", `A. 657 sayılı Kanun’a tabi personel yönünden 20. maddesinin ${Y}`, `B. 21. maddesinin ${R}`)).toEqual([["tr://kanun/6100", ["20"]]]);
    expect(hukum("6100 sayılı Kanun’un;", `A. 657 sayılı Kanun’a tabi personelle sınırlı olarak 20. maddesinin ${Y}`, `B. 21. maddesinin ${R}`)).toEqual([["tr://kanun/6100", ["20"]]]);
    expect(hukum("6100 sayılı Kanun’un;", `A. 5237 sayılı Kanun kapsamındaki suçlar bakımından 20. maddesinin ${Y}`, `B. 21. maddesinin ${R}`)).toEqual([["tr://kanun/6100", ["20"]]]);
  });

  test("sınır değil, kuralın düzenlemesi", () => {
    const m = (giris: string, alt = `1. 20. maddesinin ${Y}`): unknown[][] => hukum("7326 sayılı Kanun’un;", `A. ${giris}`, alt, `2. 21. maddesinin ${R}`);
    // Denetim ölçütü sınır değildir.
    expect(m("(4) numaralı Cumhurbaşkanlığı Kararnamesi’nin konu bakımından yetki yönünden;")).toEqual([["tr://cbk/4", ["20"]]]);
    expect(m("6100 sayılı Kanun’un şekil yönünden;")).toEqual([["tr://kanun/6100", ["20"]]]);
    // «İlişkin» maddeyi niteliyor; tamlama maddeye bağlı.
    expect(hukum("7326 sayılı Kanun’un;", `A. 6100 sayılı Kanun’un temyize ilişkin 20. maddesinin ${Y}`)).toEqual([["tr://kanun/6100", ["20"]]]);
    expect(hukum("7326 sayılı Kanun’un;", `A. 6100 sayılı Kanun’un tutuklular yönünden 20. maddesinin ${Y}`)).toEqual([["tr://kanun/6100", ["20"]]]);
    expect(hukum("7326 sayılı Kanun’un;", `A. 6100 sayılı Kanun’da yer alan temyize ilişkin 20. maddenin ${Y}`)).toEqual([["tr://kanun/6100", ["20"]]]);
    expect(hukum("7326 sayılı Kanun’un;", `A. 6100 sayılı Kanun’da düzenlenen istinafa dair 20. ve 21. maddelerin ${Y}`)).toEqual([["tr://kanun/6100", ["20", "21"]]]);
    // Üstte düzenleme yok.
    expect(hukum("6100 sayılı Kanun’un tutuklular yönünden;", `A. 20. maddesinin ${Y}`, `B. 21. maddesinin ${R}`)).toEqual([["tr://kanun/6100", ["20"]]]);
  });
});

describe("«… yönünden» iptalin sınırıdır, konusu değil", () => {
  const Y = "Anayasa’ya aykırı olduğuna ve İPTALİNE OYBİRLİĞİYLE,";
  const R = "Anayasa’ya aykırı olmadığına ve iptal talebinin REDDİNE OYBİRLİĞİYLE,";
  const KHK = "25/7/2016 tarihli ve 668 sayılı Sentetik Tedbirler Alınması Hakkında Kanun Hükmünde Kararname’nin";
  const M5 = [["tr://kanun/7082", ["5"]]];
  /** Konu üst bentte (7082 m. 5), sınır alt bentte. */
  const altta = (sinir: string, sonuc = Y, obur = R): unknown[][] =>
    hukum("7082 sayılı Kanun’un;", `1. 4. maddesinin ${R}`, "2. 5. maddesinin (1) numaralı fıkrasının,", `a. Birinci cümlesinin ${R}`, "b. İkinci cümlesinin;", `i. ${sinir} ${sonuc}`, `ii. 668 sayılı Kanun Hükmünde Kararname’nin 2. maddesinin (3) numaralı fıkrasının birinci cümlesinin kalan kısmı ile üçüncü cümlesi yönünden ${obur}`, `3. 7. maddesinin ${R}`);

  const SINIRLAR = [
    `${KHK} 2. maddesinin (3) numaralı fıkrasının birinci cümlesinde yer alan “…her türlü kısıtlama…” ibaresi ile ikinci cümlesi yönünden`,
    `${KHK} 2. maddesinin (3) numaralı fıkrasının birinci cümlesinin kalan kısmı ile üçüncü cümlesi yönünden`,
    `${KHK} 2. maddesinde yer alan “…her türlü…” ibaresi bakımından`,
    `${KHK} 2. maddesinin (3) numaralı fıkrası hükmü yönünden`,
    `${KHK} 2. ve 3. maddelerinin hükümleri açısından`,
    `${KHK} 2. maddesinin birinci cümlesi ile sınırlı olarak`,
    `${KHK} 2. maddesinin “…taşınmaz…” ibaresiyle sınırlı olmak üzere`,
    `${KHK} 6755 sayılı Kanun’un 4. maddesiyle değiştirilen 2. maddesinin (3) numaralı fıkrası yönünden`,
    `${KHK} 2. maddesinde sayılan taşınmazlar yönünden`,
    `${KHK} 2. maddesine tabi olan taşınmazlar açısından`,
    `${KHK} 2. maddesinin uygulanması yönünden`,
    `${KHK} 2. maddesinin (3) numaralı fıkrasının uygulandığı davalar bakımından`,
    `${KHK} 2. maddesinin “…her türlü…” ibaresi kapsamında`,
    `${KHK} 2. maddesinin birinci cümlesi bağlamında`,
    `${KHK} 2. maddesinin “…taşınmaz…” ibaresi için`,
    `${KHK} eki (I) sayılı listesi yönünden`,
    `${KHK} 2. maddesi, geçici 3. maddesi ve 5237 sayılı Kanun’un 86. maddesinin birinci fıkrası yönünden`,
    "5237 sayılı Türk Ceza Kanunu’nun 86. maddesinin üçüncü fıkrasının (a) bendinin (2) numaralı alt bendi ile 5271 sayılı Kanun’un 100. maddesi yönünden",
    "7082 sayılı Kanun’un 3. maddesinin (2) numaralı fıkrasında yer alan “…” ibaresi yönünden",
    "3. maddesinin (2) numaralı fıkrasında yer alan “…kurum…” ibaresi yönünden",
    "3. maddesi yönünden",
    "aynı Kanun’un 3. ve 4. maddeleri yönünden",
  ];
  test.each(SINIRLAR)("konu üst bentten: «%s»", (sinir) => {
    expect(altta(sinir)).toEqual(M5);
    // İki alt bendin birinde iptal, öbüründe ret; sıra değişse de aynı.
    expect(altta(sinir, R, Y)).toEqual(M5);
    expect(altta(sinir, R, R)).toEqual([]);
  });

  test.each(SINIRLAR)("konu aynı parçada: «%s»", (sinir) => {
    expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin (1) numaralı fıkrasının ikinci cümlesinin ${sinir} ${Y}`, `B. 7. maddesinin ${R}`)).toEqual(M5);
    expect(hukum(`7082 sayılı Kanun’un 5. maddesinde yer alan “…bedelsiz…” ibaresinin ${sinir} ${Y}`)).toEqual(M5);
  });

  test("aynı kanunun başka maddesiyle sınırlı iptal", () => {
    for (const kural of ["5. maddenin, 3. madde yönünden", "5. maddesinin 3. maddesi yönünden", "5. maddesinin (2) numaralı fıkrasının 3. maddesinin (2) numaralı fıkrası bakımından", "5. maddesinin, 3. maddesinin birinci cümlesi ile sınırlı olarak", "5. maddesinde öngörülen sürenin 3. maddesi yönünden"]) {
      expect(hukum(`7082 sayılı Kanun’un ${kural} ${Y}`), kural).toEqual(M5);
      expect(hukum("7082 sayılı Kanun’un;", `A. ${kural} ${Y}`, `B. 6. maddesinin ${R}`), kural).toEqual(M5);
    }
    expect(hukum(`7082 sayılı Kanun’un 5. ve 6. maddelerinin 3. maddesi ile 4. maddesinin birinci fıkrası yönünden ${Y}`)).toEqual([["tr://kanun/7082", ["5", "6"]]]);
    expect(hukum(`7082 sayılı Kanun’un 5. maddesi ile 6. maddesinin 3. maddesi yönünden ${Y}`)).toEqual([["tr://kanun/7082", ["5", "6"]]]);
  });

  test("aynı bentte önceki parçanın maddesi, kendi maddesini yazan parçanın yerine geçmez", () => {
    for (const kural of ["5. maddesinin yabancılar yönünden", "5. maddesinde öngörülen sürenin 3. maddesi yönünden", "5. maddesinin “…bir…” ibaresinin aynı maddenin üçüncü fıkrası yönünden", "5. maddesinin “…bir…” sözcüğünün (2) numaralı fıkrası bakımından", "5. maddesinin (2) numaralı fıkrasının tutuklularla sınırlı olarak"])
    {
      expect(hukum("7082 sayılı Kanun’un;", `A. 4. maddesinin ${R} ${kural} ${Y}`, `B. 6. maddesinin ${R}`), kural).toEqual(M5);
      expect(hukum(`A. 6100 sayılı Kanun’un 4. maddesinin ${R} 7082 sayılı Kanun’un ${kural} ${Y}`, `B. 6100 sayılı Kanun’un 6. maddesinin ${R}`), kural).toEqual(M5);
    }
    // Önceki parça sınırsızsa aynı kanunun yeni maddesi yeni konudur.
    for (const kural of ["5. maddesi yönünden", "5. maddesinin (2) numaralı fıkrası bakımından", "7082 sayılı Kanun’un 5. maddesinin “…her…” ibaresi yönünden", "5. maddesinde yer alan “…her…” ibaresi yönünden", "5. maddesinin “…her…” ibaresi için", "aynı Kanun’un 5. maddesinde yer alan “…her…” ibaresi bakımından"]) {
      expect(hukum("7082 sayılı Kanun’un;", `A. 4. maddesinin ${R} ${kural} ${Y}`, `B. 6. maddesinin ${R}`), kural).toEqual(M5);
      expect(hukum("7082 sayılı Kanun’un;", `A. 4. maddesinin ${R} ikinci fıkrasının ${R} ${kural} ${Y}`, `B. 6. maddesinin ${R}`), kural).toEqual(M5);
    }
    // Başka kanunla ya da önceki parça gibi sınırlıysa, konu yine önceki parçanın maddesidir; konu üst bentte yazılıysa önceki parça bunu değiştirmez.
    expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin birinci cümlesinin ${R} ${KHK} 2. maddesinde yer alan “…her…” ibaresi yönünden ${Y}`, `B. 6. maddesinin ${R}`)).toEqual(M5);
    expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin 3. maddesi yönünden ${R} 4. maddesinde yer alan “…her…” ibaresi yönünden ${Y}`, `B. 6. maddesinin ${R}`)).toEqual(M5);
    expect(hukum("7082 sayılı Kanun’un;", "A. 5. maddesinin;", `1. Birinci cümlesinin ${R} 4. maddesinde yer alan “…her…” ibaresi yönünden ${Y}`, `2. İkinci cümlesinin ${R}`)).toEqual(M5);
    expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin birinci cümlesinin ${R} ikinci cümlesinin;`, `1. 4. maddesinde yer alan “…her…” ibaresi yönünden ${Y}`, `2. Kalan kısmı yönünden ${R}`)).toEqual(M5);
    // Denetimin ölçütü sınır değildir: değiştirilen maddedir.
    for (const olcut of ["şekil bakımından", "konu bakımından yetki yönünden"])
      expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. 7082 sayılı Kanun’un 5. maddesinde yapılan değişikliğin ${olcut} ${Y}`, `2. Kalan kısmının ${R}`), olcut).toEqual(M5);
  });

  test("sınır konudan önce, aykırılıktan sonra ya da üst bentte de yazılabilir", () => {
    for (const kural of [`3. maddesi yönünden 5. maddesinin ${Y}`, `5. maddesinin Anayasa’ya aykırı olduğuna ve ${KHK} 2. maddesi yönünden İPTALİNE OYBİRLİĞİYLE,`, `5. maddesinin (${KHK} 2. maddesi yönünden) ${Y}`, `5. maddesinin Anayasa’nın 10. maddesi yönünden ${Y}`, `Anayasa’nın 10. maddesi yönünden 5. maddesinin ${Y}`])
      expect(hukum(`7082 sayılı Kanun’un ${kural}`), kural).toEqual(M5);
    expect(hukum("7082 sayılı Kanun’un;", `A. ${KHK} 2. maddesinin “…” ibaresi yönünden 5. maddesinin ${Y}`, `B. 6. maddesinin ${R}`)).toEqual(M5);
    expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin, ${KHK} 2. maddesi yönünden;`, `1. Birinci cümlesinin ${Y}`, `2. İkinci cümlesinin ${R}`)).toEqual(M5);
    expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin ${KHK} 2. maddesi yönünden ${Y} 6. maddesinin 3. maddesi yönünden ${Y}`)).toEqual([["tr://kanun/7082", ["5", "6"]]]);
  });

  test("sınır kuralın kendi parçasıysa ya da kural değilse madde kaybolmaz", () => {
    for (const kural of ["5. maddesinin (2) numaralı fıkrası yönünden", "5. maddesinin “…bir…” ibaresi ile sınırlı olarak", "5. maddesinin birinci fıkrasının tutuklular yönünden", "5. maddesinin “…her…” ibaresinin yabancılar açısından", "tutuklular yönünden 5. maddesinin", "5. maddesinin konu bakımından yetki yönünden", "5. maddesinin birinci cümlesinin tutuklularla sınırlı olarak", "5. maddesinin uygulanması yönünden", "5. maddesinin “…bir…” ibaresinin (2) numaralı fıkra yönünden", "5. maddesinin 657 sayılı Kanun’a tabi personelle sınırlı olarak"]) {
      expect(hukum(`7082 sayılı Kanun’un ${kural} ${Y}`), kural).toEqual(M5);
      expect(hukum("7082 sayılı Kanun’un;", `A. ${kural} ${Y}`, `B. 6. maddesinin ${R}`), kural).toEqual(M5);
    }
  });

  test("«eklenen hükümler yönünden» sınır değildir: üst maddenin değiştirdiği düzenlemedir", () => {
    for (const giris of ["(a) bendiyle 3289 sayılı Kanun’a eklenen hükümler yönünden;", "3289 sayılı Kanun’a eklenen düzenlemeler bakımından;", "(a) bendiyle değiştirilen 3289 sayılı Kanun’un ekli cetveli yönünden;"])
      expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. ${giris}`, `a. Ek 5. maddenin ${Y}`, `b. Ek 6. maddenin ${R}`), giris).toEqual([["tr://kanun/3289", ["ek 5"]]]);
    for (const yer of ["(a) bendiyle 3289 sayılı Kanun’un 5. maddesine eklenen fıkra yönünden", "(1) numaralı fıkrasıyla 3289 sayılı Kanun’un 5. maddesinin değiştirilen ikinci cümlesi bakımından"])
      expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. ${yer} ${Y}`, `2. (b) bendinin ${R}`), yer).toEqual([["tr://kanun/3289", ["5"]]]);
    // Önünde değiştirenin yeri yoksa sınırdır.
    expect(altta(`${KHK} 2. maddesine eklenen (4) numaralı fıkra yönünden`)).toEqual(M5);
  });

  test("konunun adı okunamazsa asıl madde sınıra yutulmaz", () => {
    // Adın bir harfi bozuk ya da ad listede yok; üst bent başka kanunun maddesidir.
    for (const ad of ["cbaresinin", "ibaresinin", "ibaresicin", "ibaresinib", "ibaresinrn", "ibaresinia", "ibaresinie", "ibaresindn", "satırının", "deyiminin", "ibzrelerinin", "tablosunun"])
      for (const sinir of ["Anayasa’nın mülga 91. maddesi yönünden", "668 sayılı Kanun Hükmünde Kararname’nin 2. maddesi yönünden", "3. maddesinin birinci fıkrası bakımından"]) {
        const m = hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. (c) bendiyle 7082 sayılı Kanun’un 5. maddesinin değiştirilen (1) numaralı fıkrasının (a) bendinde yer alan “…bir…” ${ad}, ${sinir} ${Y}`, `2. (d) bendinin ${R}`);
        expect(m, `${ad} | ${sinir}`).toEqual(M5);
        expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinde yer alan “…bir…” ${ad}, ${sinir} ${Y}`, `B. 6. maddesinin ${R}`), `${ad} | ${sinir}`).toEqual(M5);
        // Konudan önce bağlı bir yer daha var.
        expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. (c) bendiyle 7082 sayılı Kanun’un 5. maddesinin değiştirilen ikinci cümlesi ve “…bir…” ${ad}, ${sinir} ${Y}`, `2. (d) bendinin ${R}`), `${ad} | ${sinir}`).toEqual(M5);
      }
  });

  test("konunun eki bozuksa ad yalın sayılmaz", () => {
    for (const yer of ["(3) numaralı fıkrasıniş Anayasa’nın mülga 91. maddesi yönünden", "ikinci cümlesinim, 3. maddesi yönünden", "ikinci cümlesijin, 668 sayılı Kanun Hükmünde Kararname’nin 2. maddesi bakımından", "“…bir…” ibaresinib (2) numaralı fıkrası yönünden", "(3) numaralı fıkrası Anayasa’nın mülga 91. maddesi yönünden", "(3) numaralı fıkrası 668 sayılı Kanun Hükmünde Kararname’nin 2. maddesi yönünden"]) {
      expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. (a) bendiyle 7082 sayılı Kanun’un 5. maddesinin değiştirilen ${yer} ${Y}`, `2. (b) bendinin ${R}`), yer).toEqual(M5);
      expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. 7082 sayılı Kanun’un 5. maddesinin ${yer} ${Y}`, `2. (b) bendinin ${R}`), yer).toEqual(M5);
    }
  });

  test("sınır üst bendin maddelerinden biriyse iptal yalnız onundur", () => {
    const iki = (ust: string, ...alt: string[]): unknown[][] => hukum("7082 sayılı Kanun’un;", `A. ${ust}`, ...alt, `B. 9. maddesinin ${R}`);
    const M6 = [["tr://kanun/7082", ["6"]]];
    for (const ust of ["5. ve 6. maddelerinin;", "5. maddesi ile 6. maddesinin;", "5. ve 6. maddelerinin birinci fıkralarının;"])
      for (const soz of ["maddesi yönünden", "maddesinin (2) numaralı fıkrası bakımından", "maddesinde yer alan “…bir…” ibaresi yönünden"]) {
        expect(iki(ust, `1. 5. ${soz} ${Y}`, `2. 6. ${soz} ${R}`), `${ust} ${soz}`).toEqual(M5);
        expect(iki(ust, `1. 5. ${soz} ${R}`, `2. 6. ${soz} ${Y}`), `${ust} ${soz}`).toEqual(M6);
        // İki hüküm aynı bentte.
        expect(iki(ust, `1. 5. ${soz} ${R} 6. ${soz} ${Y}`), `${ust} ${soz}`).toEqual(M6);
        expect(iki(ust, `1. 5. ${soz} ${Y} 6. ${soz} ${Y}`), `${ust} ${soz}`).toEqual([["tr://kanun/7082", ["5", "6"]]]);
      }
    // Sınırda üst bendin dışından yer de varsa ya da madde başka kanununsa iptal üst bendin bütün maddelerinindir.
    for (const sinir of ["3. maddesi yönünden", "3. maddesi ile 5. maddesi yönünden", "668 sayılı Kanun Hükmünde Kararname’nin 5. maddesi yönünden", "Anayasa’nın 5. maddesi yönünden"])
      expect(iki("5. ve 6. maddelerinin;", `1. ${sinir} ${Y}`, `2. Kalan kısmı yönünden ${R}`), sinir).toEqual([["tr://kanun/7082", ["5", "6"]]]);
    // Üst bentte iki kanun.
    for (const [sinir, adres, no] of [["6100 sayılı Kanun’un 5. maddesi yönünden", "tr://kanun/6100", "5"], ["7082 sayılı Kanun’un 5. maddesi yönünden", "tr://kanun/7082", "5"]])
      expect(hukum("A. 6100 sayılı Kanun’un 5. maddesi ve 7082 sayılı Kanun’un 5. maddesinin;", `1. ${sinir} ${Y}`, `2. Kalan kısmı yönünden ${R}`), sinir).toEqual([[adres, [no]]]);
  });

  test("bağlı sınırın ilk yarısı konu değildir", () => {
    const T = "26/9/2004 tarihli ve 5237 sayılı Türk Ceza Kanunu’nun";
    for (const sinir of [
      `${T} 53. maddesinde sayılan suçlar ile 5271 sayılı Kanun’un 100. maddesinde sayılan suçlar yönünden`,
      `${T} 53. maddesinde düzenlenen suç, 5271 sayılı Kanun’un 100. maddesinde düzenlenen suç bakımından`,
      `${T} 53. maddesinde sayılan suçların failleri ve ${KHK} 2. maddesinde sayılanlar yönünden`,
      `${T} 53. maddesinde sayılan suçlarla 58. maddesinde sayılan suçlar açısından`,
      `${T} 53. maddesine tabi olanlar ile 58. maddesine tabi olanlar yönünden`,
      `${T} 53. maddesinin birinci fıkrası ve “…tekerrür…” başlıklı 58. maddesi yönünden`,
    ]) {
      expect(altta(sinir), sinir).toEqual(M5);
      expect(hukum(`7082 sayılı Kanun’un 5. maddesinin ${sinir} ${Y}`), sinir).toEqual(M5);
    }
    // Bağlaçtan sonra gelen ilgi hâli de konudur.
    for (const konu of ["birinci ve üçüncü sütunlarının", "“…bir…” ve “…iki…” deyimlerinin", "“…bir…” cbaresinib,"])
      for (const sinir of [`${T} 53. maddesi`, "3. maddesi", "3. ve geçici 4. maddeleri", `${T} 53., 58. ve 61. maddeleri`])
        expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. 7082 sayılı Kanun’un 5. maddesinde yer alan ${konu} ${sinir} yönünden ${Y}`, `2. (b) bendinin ${R}`), `${konu} | ${sinir}`).toEqual(M5);
  });

  test("daraltma iptal edilen maddeyi düşürmez", () => {
    const iki = (...alt: string[]): unknown[][] => hukum("7082 sayılı Kanun’un 5. ve 6. maddelerinin;", ...alt, `Z. 9. maddesinin ${R}`);
    const IKISI = [["tr://kanun/7082", ["5", "6"]]];
    // Yer yazmayan sonraki hüküm öbür maddeyi anlatabilir.
    for (const sonraki of ["diğer madde yönünden", "öteki bakımından", "kalan kısmının", "ikinci cümlelerinin"]) expect(iki(`A. 5. maddesi yönünden ${R} ${sonraki} ${Y}`), sonraki).toEqual(IKISI);
    expect(iki("A. 5. maddesi yönünden Anayasa’ya aykırı olduğuna OYBİRLİĞİYLE, diğer madde yönünden Anayasa’ya aykırı olduğuna ve İPTALLERİNE OYÇOKLUĞUYLA,")).toEqual(IKISI);
    // Aykırılık ve iptal tek hükmün iki sözü: madde aynı.
    expect(iki("A. 5. maddesi yönünden Anayasa’ya aykırı olduğuna, Ayşe ÖRNEK’in karşıoyu ve OYÇOKLUĞUYLA, İPTALİNE,", `B. 6. maddesi yönünden ${R}`)).toEqual(M5);
    const uzun = "Ayşe ÖRNEK, Can DENEME, Ece SINAMA, Ali ÖRNEK, Ada DENEME, Efe SINAMA, Su ÖRNEK, Naz DENEME ile Ege SINAMA’nın karşıoyları ve OYÇOKLUĞUYLA,";
    expect(iki(`A. 5. maddesi yönünden Anayasa’ya aykırı olduğuna, ${uzun} İPTALİNE,`, `B. 6. maddesi yönünden ${R}`)).toEqual(M5);
    expect(iki(`A. 5. maddesi yönünden Anayasa’ya aykırı olduğuna, ${uzun} diğer madde yönünden Anayasa’ya aykırı olduğuna ve İPTALİNE,`)).toEqual(IKISI);
    // Sınırın maddesi başka bir düzenlemenin.
    for (const sinir of ["Anayasa’nın 13. maddesinde belirtilen ölçülülük ilkesi ile 5. maddesi", "Anayasa’nın 13. maddesi ile “…hak…” başlıklı 5. maddesi", "Avrupa İnsan Hakları Sözleşmesi’nin 6. maddesi", "Sentetik Haklar Sözleşmesinin 6. maddesi", "Sentetik Konvansiyon’un 6. maddesi", "Türk Ceza Kanunu’nun 6. maddesi"]) {
      expect(iki(`A. ${sinir} yönünden ${Y}`, `B. Kalan kısımlarının ${R}`), sinir).toEqual(IKISI);
      expect(hukum(`A. 7082 sayılı Kanun’un 5. maddesinin birinci cümlesinin ${R} ${sinir} yönünden ${Y}`, `B. 9. maddesinin ${R}`), sinir).toEqual(M5);
    }
  });

  test("aynı bentte retten sonra: başka metnin adı geçen cümle yeni konunun maddesini düşürmez", () => {
    const K6 = [["tr://kanun/7082", ["6"]]];
    const ayniBentte = (soz: string): unknown[][] => hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin ${R} ${soz} yönünden ${Y}`, `B. 9. maddesinin ${R}`);
    const ibare = "6. maddesinde yer alan “…bir…” ibaresi";
    for (const soz of ["yönetmelik çıkarılmasını öngören", "tebliğ düzenlenmesine imkân veren", "sözleşme yapılmasını zorunlu kılan", "Cumhurbaşkanı’nın yetkisini düzenleyen", "Danıştay’ın görüşünün alınmasını öngören"]) expect(ayniBentte(`${soz} ${ibare}`), soz).toEqual(K6);
    // Metnin adı maddeye bitişik: madde onundur, önceki hükmün konusu sürer.
    for (const metin of ["Avrupa İnsan Hakları Sözleşmesi’nin", "Avrupa İnsan Hakları Sözleşmesi’nin “…adil…” başlıklı", "Sentetik İşler Yönetmeliği’nin", "Sentetik Konvansiyon’un"]) expect(ayniBentte(`${metin} 6. maddesi`), metin).toEqual(M5);
    // Bitişik değil: kimin maddesi olduğu belli olmaz, ne önceki madde yazılır ne sonraki.
    for (const soz of ["Avrupa İnsan Hakları Sözleşmesi’nin adil yargılanma hakkını düzenleyen", "Sentetik Konvansiyon’un sınırlarını gösteren", "Sözleşme’de düzenlenen adil yargılanma hakkı ile"]) expect(ayniBentte(`${soz} 6. maddesi`), soz).toEqual([["tr://kanun/7082", null]]);
    // Hiç konu yazılmamışsa yabancı metnin maddesi kanuna yakıştırılmaz.
    expect(hukum("7082 sayılı Kanun’un;", `A. Avrupa İnsan Hakları Sözleşmesi’nin 6. maddesi yönünden ${Y}`, `B. 9. maddesinin ${R}`)).toEqual([["tr://kanun/7082", null]]);
    expect(hukum(`6100 sayılı Kanun’un Avrupa İnsan Hakları Sözleşmesi’nin 6. maddesi yönünden ${Y}`)).toEqual([["tr://kanun/6100", null]]);
  });

  test("bağlı sınırın ilk yarısı «-ın» ile bitse de başka kanun yakıştırılmaz", () => {
    const T = "26/9/2004 tarihli ve 5237 sayılı Türk Ceza Kanunu’nun";
    const aynidaDa = (sinir: string): unknown[][] => hukum(`7082 sayılı Kanun’un 5. maddesinin ${sinir} yönünden ${Y}`);
    // Ortaç ve yalın ad ilgi hâli değildir.
    for (const sinir of [
      `${T} 53. maddesinde öngörülen yasaklılığı bulunan, 5275 sayılı Kanun’un 107. maddesinden yararlanan hükümlüler`,
      `${T} 53. maddesine göre hakkında tedbir alınan ile 58. maddesine tabi olanlar`,
      `${T} 53. maddesinde belirtilen kadın ve 58. maddesinde belirtilen çocuk hükümlüler`,
      `${T} 53. maddesi ya da 58. maddesi`,
    ]) {
      expect(altta(`${sinir} yönünden`), sinir).toEqual(M5);
      expect(aynidaDa(sinir), sinir).toEqual(M5);
    }
    // İlgi hâli iki yoruma açık. Üst bendin kanunundan başka kanun da anılıyorsa hangisi olduğu yazılmaz: kayıt haftalık listede herkese görünür.
    for (const sinir of [
      `${T} 53. maddesinde sayılan suçların, 5275 sayılı Kanun’un 107. maddesinde sayılan suçların işlenmesi`,
      `${T} 53. maddesinde sayılan suçların faillerinin, 58. maddesinde sayılan suçların faillerinin cezalandırılması`,
      `${T} 53. maddesinde sayılan suçların, 58. maddesinde sayılan suçların ve 61. maddesinde sayılan suçların işlenmesi`,
      "53. maddesinde sayılan suçların, 58. maddesinde sayılan suçların işlenmesi",
    ]) {
      expect(altta(`${sinir} yönünden`), sinir).toEqual(sinir.startsWith("53.") ? [["tr://kanun/7082", null]] : [[null, null]]);
      // Konu aynı parçada, önünde yazılı.
      expect(aynidaDa(sinir), sinir).toEqual(M5);
    }
    // Üstte madde yoksa ya da yer üst bendin maddesiyse konu odur.
    const surenin = "5. maddesinde öngörülen sürenin, 5271 sayılı Kanun’un 100. maddesi yönünden";
    expect(hukum("7082 sayılı Kanun’un;", `A. ${surenin} ${Y}`, `B. 6. maddesinin ${R}`)).toEqual(M5);
    expect(hukum("7082 sayılı Kanun’un;", `A. 4. maddesinin ${R} ${surenin} ${Y}`, `B. 6. maddesinin ${R}`)).toEqual(M5);
    expect(altta(surenin)).toEqual(M5);
    // «Yer alan» kuralın sözüdür: değişen kanunun maddesi konudur.
    expect(hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. 7082 sayılı Kanun’un 5. maddesinde yer alan sürelerin, 5271 sayılı Kanun’un 100. maddesi yönünden ${Y}`, `2. (b) bendinin ${R}`)).toEqual(M5);
  });

  describe("üst bentte ya da önceki hükümde başka kanun varken", () => {
    const T = "26/9/2004 tarihli ve 5237 sayılı Türk Ceza Kanunu’nun";
    const retten = (kural: string): unknown[][] => hukum(`A. 7600 sayılı Kanun’un 4. maddesinin ${R} ${kural} ${Y}`, `B. 9. maddesinin ${R}`);
    const ustte = (kural: string): unknown[][] => hukum("7600 sayılı Kanun’un;", "A. 8. maddesinin;", `1. ${kural} ${Y}`, `2. (b) bendinin ${R}`);
    const SURENIN = "7082 sayılı Kanun’un 5. maddesinde öngörülen sürenin";

    test("ardındaki sınırda ilgi hâlini yönetecek ad yoksa yer konudur", () => {
      for (const sinir of ["5271 sayılı Kanun’un 100. maddesi", "5271 sayılı Kanun’un 100. maddesinde sayılan suçlar", `${T} 53. maddesi ile 5271 sayılı Kanun’un 100. maddesi`])
        for (const oku of [retten, ustte]) expect(oku(`${SURENIN}, ${sinir} yönünden`), sinir).toEqual(M5);
      expect(ustte("(a) bendiyle 7082 sayılı Kanun’un 5. maddesine eklenen fıkrada öngörülen sürenin, 5271 sayılı Kanun’un 100. maddesi yönünden")).toEqual(M5);
      // Virgülle sıralanan iki kuralın ikisi de yazılır.
      expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin (1) numaralı fıkrasının, 6. maddesinde öngörülen sürenin, 5271 sayılı Kanun’un 100. maddesi yönünden ${Y}`)).toEqual([["tr://kanun/7082", ["5", "6"]]]);
      expect(hukum(`7082 sayılı Kanun’un 5. maddesinin, 7083 sayılı Kanun’un 6. maddesinde öngörülen sürenin, 5271 sayılı Kanun’un 100. maddesi yönünden ${Y}`)).toEqual([...M5, ["tr://kanun/7083", ["6"]]]);
      expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin, 6. maddesinde öngörülen sürenin, 7. maddesinde öngörülen sürenin aşılması yönünden ${Y}`)).toEqual([["tr://kanun/7082", ["5", "6"]]]);
    });

    test("virgülden sonra başka kanun: sayılan şey kuyruktakiyle aynıysa sınırdır, değilse konunun yanına okunamadı yazılır", () => {
      for (const konu of ["5. maddesinin", "5. maddesinde öngörülen sürenin"]) {
        for (const oku of [retten, ustte]) expect(oku(`7082 sayılı Kanun’un 5. maddesinin, ${T} 53. maddesinde sayılan suçların, 58. maddesinde sayılan suçların işlenmesi yönünden`)).toEqual(M5);
        const ikinci = (bag: string): unknown[][] => hukum("7082 sayılı Kanun’un;", `A. ${konu}${bag} 7083 sayılı Kanun’un 6. maddesinde öngörülen cezanın, 5271 sayılı Kanun’un 100. maddesinde sayılan suçların işlenmesi yönünden ${Y}`, `B. 9. maddesinin ${R}`);
        expect(ikinci(","), konu).toEqual([...M5, [null, null]]);
        expect(ikinci(" ve"), konu).toEqual([...M5, ["tr://kanun/7083", ["6"]]]);
        // Aynı kanunun maddesi konudur, ondan sonraki sınır konuya katılmaz.
        expect(hukum("7082 sayılı Kanun’un;", `A. ${konu}, 6. maddesinde öngörülen cezanın, ${T} 53. maddesinde sayılan suçların, 58. maddesinde sayılan suçların işlenmesi yönünden ${Y}`), konu).toEqual([["tr://kanun/7082", ["5", "6"]]]);
      }
    });

    test("iki yoruma açık yerde kanun yakıştırılmaz, sonraki hükme de geçmez", () => {
      const kuskulu = `${SURENIN}, 5271 sayılı Kanun’un 100. maddesinde öngörülen sürenin aşılması yönünden`;
      for (const oku of [retten, ustte]) expect(oku(kuskulu)).toEqual([[null, null]]);
      // Ardından kanunsuz yazılan madde iki kanunun da olabilir; kanunu yazılan okunur.
      expect(retten(`${kuskulu} ${Y} 6. maddesinin`)).toEqual([[null, null]]);
      expect(retten(`${kuskulu} ${Y} 7083 sayılı Kanun’un 6. maddesinin`)).toEqual([[null, null], ["tr://kanun/7083", ["6"]]]);
      // Başvurunun konusu da kanunu belirlemez.
      expect(iptalleriBul(karar([`A. 7600 sayılı Kanun’un 4. maddesinin ${R} ${kuskulu} ${Y}`], { konu: "İTİRAZIN KONUSU: 7600 sayılı Kanun’un 4. maddesinin iptali istemidir." })).iptaller.map((x) => x.adres)).toEqual([null]);
      // Sonucu listenin sonunda yazılan bent de sessiz kalmaz.
      expect(hukum("7600 sayılı Kanun’un 8. maddesinin;", `A. ${kuskulu}, B. 7083 sayılı Kanun’un 6. maddesinin, Anayasa’ya aykırı olduklarına ve İPTALLERİNE OYBİRLİĞİYLE,`)).toEqual([[null, null], ["tr://kanun/7083", ["6"]]]);
    });

    test("bağlaçsız konu önceki hükmün maddesine dönmez", () => {
      for (const kimler of ["iş sözleşmesi askıda bulunan işçiler", "tutuklular", "görevine son verilen kamu görevlileri"]) for (const oku of [retten, ustte]) expect(oku(`${SURENIN} ${kimler} yönünden`), kimler).toEqual([[null, null]]);
      // İlgi hâlini yöneten ad varsa sınırdır, konu üst bentte yazılıdır.
      for (const sinir of ["işlenmesi", "mağdurları ile failleri", "kasten ve birden çok kişi tarafından işlenmesi", "faillerinin cezalandırılması", "işlendiği hâller"]) expect(altta(`${T} 53. maddesinde sayılan suçların ${sinir} yönünden`), sinir).toEqual(M5);
    });

    test("suç ve kişi iptal edilemez: ardındaki iyelikli ad araya sıfat girse de sınırdır, konu üst bentteki maddedir", () => {
      const sinirlar = [
        ...["mükerrer failleri", "soruşturma ve kovuşturma evreleri", "kovuşturma evresi", "çocuk mağdurları", "yetişkin olmayan failleri"].map((x) => `suçların ${x}`),
        "suçun kovuşturma evresi", "suçların çocuk mağdurlarının yasal temsilcileri", "kişilerin yasal temsilcileri", "kişilerin eş ve çocukları", "görevlilerin sözleşmeli olanları",
      ];
      for (const sinir of sinirlar)
        for (const soz of ["yönünden", "bakımından"]) {
          const kural = `5271 sayılı Kanun’un 100. maddesinde sayılan ${sinir} ${soz} ${Y}`;
          expect(hukum("7082 sayılı Kanun’un;", "A. 5. maddesinin;", `1. ${kural}`, `2. (b) bendinin ${R}`), sinir).toEqual(M5);
          expect(hukum("7082 sayılı Kanun’un 5. maddesinin;", "A. (2) numaralı fıkrasının;", `1. ${kural}`, `2. İkinci cümlesinin ${R}`), sinir).toEqual(M5);
        }
      // Süre, ceza ve suçun cezası iptal edilebilir: hangi kanun olduğu belli değildir.
      for (const konu of ["öngörülen sürenin", "öngörülen cezanın", "sayılan suçların cezasının"]) expect(ustte(`7082 sayılı Kanun’un 5. maddesinde ${konu} sağlık çalışanları yönünden`), konu).toEqual([[null, null]]);
      // Sonda iyelikli ad yoksa suçu yöneten de yoktur.
      expect(ustte("7082 sayılı Kanun’un 5. maddesinde sayılan suçların tutuklular yönünden")).toEqual([[null, null]]);
    });

    test("konu yalnız bir dayanakla anlatılmışsa sınırın kanunu yazılmaz", () => {
      for (const dayanak of ["5. maddesine göre alınan harcın", "5. maddesine istinaden alınan harcın", "5. maddesine dayanılarak alınan kararın"]) {
        const kural = `${dayanak}, 5237 sayılı Kanun’un 53. maddesinde sayılan suçların mükerrer failleri yönünden`;
        expect(hukum("7082 sayılı Kanun’un;", `A. ${kural} ${Y}`, `B. 9. maddesinin ${R}`), dayanak).toEqual([["tr://kanun/7082", null]]);
        // Virgülsüz de: sınırın kendi sayımı konu sanılmaz.
        for (const sinir of ["103. maddesinde sayılan suçların ve 104. maddesinde sayılan suçun birlikte işlenmesi", "102. maddesinde sayılan suçların, 103. maddesinde sayılan suçların, 104. maddesinde sayılan suçların failleri"]) for (const bag of [" ", ", "])
          expect(hukum("7082 sayılı Kanun’un;", `A. ${dayanak}${bag}5237 sayılı Kanun’un ${sinir} yönünden ${Y}`, `B. 9. maddesinin ${R}`), `${dayanak}${bag}${sinir}`).toEqual([["tr://kanun/7082", null]]);
        // Üst bendin maddesi yazılır, önceki hükmün (reddedilen) maddesi yazılmaz.
        expect(ustte(`7082 sayılı Kanun’un ${kural}`), dayanak).toEqual([["tr://kanun/7600", ["8"]]]);
        expect(retten(`7082 sayılı Kanun’un ${kural}`), dayanak).toEqual([[null, null]]);
        // Tek cümlelik hükümde başvurunun konusuna bakılır, o da belli değilse kanun yazılmaz.
        expect(oku(karar(`7082 sayılı Kanun’un ${kural} ${Y}`, { konu: "İTİRAZIN KONUSU: Bir kuralın iptaline karar verilmesi talebidir." })), dayanak).toEqual(BILINMEYEN);
      }
    });

    test("dayanak ve Anayasa maddesi konu sayılmaz", () => {
      for (const sinir of ["5271 sayılı Kanun’un 100. maddesi", "5271 sayılı Kanun’un 100. maddesinde öngörülen sürenin aşılması"])
        for (const on of ["6216 sayılı Kanun’un 43. maddesi gereğince", "6216 sayılı Kanun’un 43. maddesinin (4) numaralı fıkrası uyarınca", "6216 sayılı Kanun’un 43. maddesi ile 66. maddesi gereğince", "Anayasa’nın 2. maddesine aykırı görülen", "Anayasa’nın 152. maddesi uyarınca"])
          expect(hukum(`${on} ${SURENIN}, ${sinir} yönünden ${Y}`), `${on} … ${sinir}`).toEqual(M5);
    });
  });

  test("konunun kendi içindeki bağlaç sınırı konuya bağlamaz", () => {
    const T = "26/9/2004 tarihli ve 5237 sayılı Türk Ceza Kanunu’nun";
    const konular = ["5. maddesinde yer alan “…bir…” ve “…iki…” ibarelerinin", "5. maddesinin “…bir…” ibaresi ile “…iki…” ibaresinin", "5. maddesinde öngörülen süre ve şartların", "5. maddesinin (1) ve (2) numaralı fıkralarının", "5. maddesinde öngörülen süre veya şartların"];
    for (const konu of konular)
      for (const sinir of [`${T} 53. maddesinde sayılan suçların, 58. maddesinde sayılan suçların işlenmesi yönünden`, `${T} 53. maddesinde sayılan suçların ve 5271 sayılı Kanun’un 100. maddesinde sayılan suçların işlenmesi hâli için`, "5271 sayılı Kanun’un 100. maddesi yönünden"]) {
        expect(hukum("7082 sayılı Kanun’un;", `A. ${konu} ${sinir} ${Y}`, `B. 9. maddesinin ${R}`), `${konu} ${sinir}`).toEqual(M5);
        expect(hukum(`A. 7600 sayılı Kanun’un 4. maddesinin ${R} 7082 sayılı Kanun’un ${konu} ${sinir} ${Y}`, `B. 9. maddesinin ${R}`), `retten sonra ${konu} ${sinir}`).toEqual(M5);
      }
    // Konunun yeri parçada, maddesi üst bentte yazılı.
    for (const konu of ["“…bir…” ve “…iki…” ibarelerinin", "İkinci cümlesinin", "(2) numaralı fıkrasının"])
      expect(hukum("7082 sayılı Kanun’un;", "A. 5. maddesinin;", `1. ${konu} ${T} 53. maddesinde sayılan suçların, 58. maddesinde sayılan suçların işlenmesi yönünden ${Y}`, `2. (3) numaralı fıkrasının ${R}`), konu).toEqual(M5);
    // Bağlaç kuşkulu yere bitişikse iki yer de konudur.
    for (const bag of ["(1) numaralı fıkrasının ve", "(1) numaralı fıkrası ile", "“…bir…” ve “…iki…” ibarelerinin ve"]) expect(hukum("7082 sayılı Kanun’un;", `A. 5. maddesinin ${bag} 6. maddesinde öngörülen sürenin, 5271 sayılı Kanun’un 100. maddesinde öngörülen sürenin aşılması yönünden ${Y}`), bag).toEqual([["tr://kanun/7082", ["5", "6"]]]);
  });

  test("hiç kanun yazılmamışsa sınırın kanunu iptal edilmiş sayılmaz", () => {
    for (const sinir of ["Avrupa İnsan Hakları Sözleşmesi’nin 6. maddesi ile 5271 sayılı Kanun’un 100. maddesi", "Sözleşme’nin adil yargılanma hakkını düzenleyen 6. maddesi ile 5271 sayılı Kanun’un 100. maddesi"]) {
      expect(oku(karar(`A. ${sinir} yönünden ${Y}`, { konu: "İTİRAZIN KONUSU: Bir kuralın iptaline karar verilmesi talebidir." })), sinir).toEqual(BILINMEYEN);
      // Başvurunun konusu tek kuralsa iptal edilen odur.
      expect(oku(karar(`A. ${sinir} yönünden ${Y}`)), sinir).toEqual([["tr://kanun/5271", ["250"]]]);
    }
  });

  test("cins adı yabancı metin sanılmaz", () => {
    for (const soz of ["iş sözleşmesinin feshini düzenleyen", "kıdem şartını düzenleyen", "anlaşmazlıkların çözümünü düzenleyen"]) expect(hukum("4857 sayılı Kanun’un;", `A. 17. maddesinin ${R} ${soz} 18. maddesinde yer alan “…altı ay…” ibaresi yönünden ${Y}`, `B. 9. maddesinin ${R}`), soz).toEqual([["tr://kanun/4857", ["18"]]]);
    // Metnin kendi adı büyük harfle yazılır.
    expect(hukum("4857 sayılı Kanun’un;", `A. 17. maddesinin ${R} Avrupa Sosyal Şartı’nın sınırlarını gösteren 18. maddesi yönünden ${Y}`)).toEqual([["tr://kanun/4857", null]]);
  });

  test("üst bent okunamadıysa sınırın maddesi yazılmaz", () => {
    for (const sinir of [SINIRLAR[0]!, SINIRLAR[2]!, SINIRLAR[7]!, "3. maddesinin (2) numaralı fıkrası yönünden", "3. maddesi yönünden"]) {
      // Kanun belli, madde okunamadı.
      expect(hukum("7082 sayılı Kanun’un;", `1. 4. maddesinin ${R}`, "2. 5. m@ddesinin (1) numaralı fıkrasının;", `a. ${sinir} ${Y}`, `b. Kalan kısmı yönünden ${R}`), sinir).toEqual([["tr://kanun/7082", null]]);
      expect(hukum("7082 sayılı Kanun’un;", "A. 5. m@ddesinin;", "1. İkinci cümlesinin;", `a. ${sinir} ${Y}`), sinir).toEqual([["tr://kanun/7082", null]]);
      // Yalnız düzenlemeyi yazan giriş okunmuştur: tek yer kuralın kendisidir.
      if (!sinir.includes("668")) expect(hukum("7600 sayılı Kanun’un;", "A. (a) bendiyle değiştirilen 7082 sayılı Kanun’un;", `1. ${sinir} ${Y}`), sinir).toEqual([["tr://kanun/7082", ["3"]]]);
      // Kanun da okunamadı: önceki bendin kanunu yakıştırılmaz.
      const m = karar(["A. 6100 sayılı Kanun’un 8. maddesinin itirazın REDDİNE,", "B. İtiraz konusu kuralların;", `1. ${sinir} ${Y}`], { konu: "" });
      if (sinir.includes("668")) expect(oku(m), sinir).toEqual(BILINMEYEN);
    }
  });

  test("konusu «kural» diye anılan iptal: sınır değil, başvurunun konusu", () => {
    for (const sinir of ["5237 sayılı Kanun’un 86. maddesinin üçüncü fıkrası yönünden", "5237 sayılı Kanun’un 86. maddesi bakımından", "5237 sayılı Kanun’un 86. maddesinde yer alan “…kasten…” ibaresiyle sınırlı olarak"]) expect(hukum(`İtiraz konusu kuralın ${sinir} ${Y}`), sinir).toEqual([["tr://kanun/5271", ["250"]]]);
  });
});

describe("süre", () => {
  test.each<[string, string]>([
    ["iptal yığını", "5271 sayılı Kanun’un 5. maddesinin İPTALİNE, "],
    ["maddesiz iptal yığını", "kuralın İPTALİNE, "],
    ["açılan tırnak yığını", "“ "],
    ["düz tırnak yığını", '" OYBİRLİĞİYLE '],
    ["tek tırnak yığını", " 'a’ ibaresinin"],
    ["sayı listesi", "1., 2. ve 3 "],
    ["madde ile yığını", "5. maddesi ile "],
    ["bent yığını", "\nA. 1. a. "],
    ["HÜKÜM yığını", "\nVI. HÜKÜM\n"],
    ["numaralı kanun yığını", "6502 sayılı Bazı Kanun ve "],
    ["fıkra yığını", "5. maddesinin fıkrasının bendinin "],
    ["boşluk", " \n \t"],
    ["konu yığını", "İTİRAZIN KONUSU: "],
    ["erteleme yığını", "altı ay sonra yürürlüğe girmesine, "],
    ["birleşik işaret", "\u0301\u0323"],
    ["karar verildi yığını", "karar verildi. "],
    ["aralık yığını", "1 ila 500. maddelerinin "],
    ["Romen im yığını", "\ni. a\nii. b"],
    ["şerh başlığı yığını", "\nKARŞIOY VE FARKLI GEREKÇE"],
    ["tarihli kapanış yığını", "\nVI. HÜKÜM\n16/7/2026 tarihinde karar verildi."],
    ["iptal ve erteleme yığını", "\nA. 5. maddesinin İPTALİNE, iptal hükümlerinin altı ay sonra yürürlüğe girmesine,"],
    ["ayrı kapanan bent yığını", "A. karar verildi. B. karar verildi. "],
    ["başlık ve sıradaki im yığını", "\nV. HÜKÜM\n1/6/2026 tarihinde karar verildi"],
    ["talep zinciri yığını", "İPTALİNE ve a b c d e f g h i "],
    ["sınır yığını", "657 sayılı Kanun’a tabi a b c d e f g h "],
    ["büyük harf yığını", "NANANANA"],
    ["yönünden yığını", "5. maddesinin fıkrası ile cümlesi yönünden "],
    ["iki yoruma açık sınır yığını", "5237 sayılı Kanun’un 53. maddesinde sayılan suçların, "],
    ["başka metnin maddesi yığını", "Sözleşme’nin hakkını düzenleyen 6. maddesi yönünden "],
    ["başlığı kapanmayan metin yığını", "sözleşme “a "],
    ["sınırı bitmeyen birim yığını", "5. maddesinin (1) numaralı fıkrası ile "],
    ["adıyla erteleme yığını", " 5. maddesinin İPTALİNE, 5. maddeye ilişkin iptal hükümlerinin altı ay sonra yürürlüğe girmesine,"],
    ["tekil erteleme yığını", "5. maddesinin İPTALİNE, 6. maddesinin İPTALİNE, iptal hükmünün altı ay sonra yürürlüğe girmesine, "],
  ])("200.000 karakterlik düşmanca metin: %s", (_, parca) => {
    const metin = parca.repeat(Math.ceil(200_000 / parca.length)).slice(0, 200_000);
    for (const m of [metin, `VI. HÜKÜM\n${metin}\nİPTALİNE karar verildi.`]) {
      const bas = performance.now();
      iptalleriBul(m);
      expect(performance.now() - bas).toBeLessThan(1_000);
    }
  });
});
