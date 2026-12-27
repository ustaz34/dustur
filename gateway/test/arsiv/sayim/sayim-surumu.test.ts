// Kayıt kurallarının değiştiğini haber veren test (tam sayım planı, Görev 1). Metinler sentetiktir.
//
// Sürümlü sayım, eski sürüme yalnız yeni kararları ekleyebilir (`taban`). Eski ve yeni kararlar başka kurallarla okunduysa toplam sessizce yanlış olur. Kuralı belirleyen kod birkaç dosyadadır (`sayim/`, `hukum-ozeti`,
// `sonuc-turu`, `atif-ayikla`, `daire-normal`, kabul yılı ve yürürlük tabloları). Özete tabloların ve sınırların kendisi, sentetik kararların kaydı, hüküm sözlerinin türü ve daire adlarının anahtarı girer.
//
// Bilinen sınır: `atif-ayikla` ile `hukum-ozeti`nin kalıpları yalnız bu metinlerin değdiği yerde izlenir. O dosyalarda kaydı değiştiren bir düzeltme burada görünmeyebilir; sürüm yine de artırılır.
import { expect, test } from "vitest";

import { ALINTI_AZAMI, ATIF_METIN_AZAMI, AYIKLANAN_ATIF_AZAMI } from "../../../src/atif-ayikla";
import { ARALIK_AZAMI } from "../../../src/arsiv/sayim/aralik";
import { ESKI_AD_YILI, kararKaydi, KISALTILAN_AZAMI, YAZIM_AZAMI } from "../../../src/arsiv/sayim/karar-kaydi";
import { SAYIM_SURUMU } from "../../../src/arsiv/sayim/surum";
import { ARDI_AZAMI, GENEL_HUKUM_SONU, MADDESIZ_DEGISTIREN, SOZCUK_AZAMI, USUL_KANUNLARI, USUL_MADDELERI } from "../../../src/arsiv/sayim/usul-maddeleri";
import type { SogukKunye } from "../../../src/arsiv/tipler";
import { arsivDaireAnahtari, yargitayAlani } from "../../../src/daire-normal";
import { KANUN_KABUL_YILI } from "../../../src/dayanak/kanun-kabul-yili";
import { YURURLUK_GUNU } from "../../../src/dayanak/yururluk-gunu";
import { KANUN_ADLARI } from "../../../src/kanun-adlari";
import { sha256Hex } from "../../../src/ozet";
import { SONUC_TURLERI } from "../../../src/tipler";

/** Kural değişince ikisi birlikte yenilenir. */
const DURAN = { surum: 2, ozet: "164d043350c21b51eaf2d950d0770ca76a7d036d45938bed3e5173be9c3e312c" };

const kunye = (source: string, daire: string, karar_tarihi: string | null): SogukKunye => ({
  corpus_id: `${source}:1`,
  source,
  daire,
  esas_no: "2024/1",
  karar_no: "2024/2",
  karar_tarihi,
  metin_uzunlugu: 1,
  maskeli_sayisi: 0,
  paket: "p",
  ofset: 0,
  uzunluk: 1,
  raw_sha256: "",
});
const metin = (govde: string, hukum: string, { ustbilgi = "MAHKEMESİ : Örnek Mahkemesi", oy = "oybirliğiyle", ardi = "" } = {}): string =>
  `${ustbilgi}\n\nDosya incelendi, gereği düşünüldü:\n${govde}\n\nSONUÇ: Yukarıda açıklanan nedenlerle; ${hukum}, ${oy} karar verildi.${ardi}`;

const KARARLAR: [ad: string, kunye: SogukKunye, metin: string][] = [
  ["hukuk, madde aralığı", kunye("yargitay", "3. Hukuk Dairesi", "2024-11-12"), metin("TBK'nın 49 ila 58. maddeleri ile TBK'nın 341-351. maddeleri ve TMK'nın geçici 1. maddesi birlikte değerlendirilmiştir.", "hükmün ONANMASINA")],
  [
    "hukuk, değiştiren kanun",
    kunye("yargitay", "6. Hukuk Dairesi", "2024-03-05"),
    metin("6763 sayılı Kanun'un 42. maddesiyle değişik TBK'nın 344. maddesi ile 7499 sayılı Kanunla değişik TBK'nın 315. maddesi uygulanmıştır. 2872 sayılı Çevre Kanunu'nun 8. maddesi de anılmıştır.", "temyiz olunan hükmün davacı yararına BOZULMASINA"),
  ],
  [
    "hukuk, karşı oy",
    kunye("yargitay", "Hukuk Genel Kurulu", "2022-06-15"),
    metin("TBK'nın 49. maddesi uyarınca tazminat istenmiştir.", "direnme kararının BOZULMASINA", { oy: "oyçokluğuyla", ardi: "\n\nKARŞI OY\nTBK'nın 49. maddesi değil, TBK'nın 71. maddesi ve HMK'nın 266. maddesi uygulanmalıydı." }),
  ],
  ["hukuk, eski kanun", kunye("yargitay", "11. Hukuk Dairesi", "2012-03-05"), metin("TTK'nın 336. maddesi ile 818 sayılı Borçlar Kanunu'nun 41. maddesi uyarınca sorumluluk istenmiş, HMK'nın 353. maddesi tartışılmıştır.", "hükmün DÜZELTİLEREK ONANMASINA")],
  [
    "ceza, künyede suç maddesi",
    kunye("yargitay", "15. Ceza Dairesi", "2019-02-20"),
    metin("Sanığın eylemi TCK'nın 158. maddesine de uyar.", "hükmün ONANMASINA, birleşen davaya ilişkin hükmün BOZULMASINA", {
      ustbilgi: "MAHKEMESİ : Örnek Asliye Ceza Mahkemesi\nSUÇ : Dolandırıcılık\nHÜKÜM : TCK'nın 157/1, 62 ve 53. maddeleri ile CMK'nın 231. maddesi uyarınca mahkûmiyet",
    }),
  ],
  ["Danıştay", kunye("danistay", "Danıştay 6. Daire Başkanlığı", "2020-10-01"), metin("3194 sayılı İmar Kanunu'nun 32. ve 42. maddeleri ile 2577 sayılı Kanun'un 49. maddesi uyarınca", "davacının temyiz isteminin reddine, İdare Mahkemesi kararının ONANMASINA")],
  ["AYM bireysel başvuru", kunye("aym_bb", "Birinci Bölüm", "2021-04-07"), metin("6216 sayılı Kanun'un 50. maddesi ile TMK'nın 683. maddesi incelenmiştir.", "Anayasa'nın 35. maddesinde güvence altına alınan mülkiyet hakkının İHLAL EDİLDİĞİNE")],
  ["AYM norm denetimi", kunye("aym_norm", "", "2016-05-26"), metin("5237 sayılı Türk Ceza Kanunu'nun 103. maddesinin (2) numaralı fıkrası incelenmiştir.", "Kanun'un 103. maddesinin (2) numaralı fıkrasının Anayasa'ya aykırı olduğuna ve İPTALİNE")],
  ["istinaf", kunye("emsal", "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi", "2023-09-14"), metin("TBK'nın 352. maddesi uyarınca tahliye istenmiştir.", "davacının istinaf başvurusunun HMK'nın 353/1-b-1 maddesi uyarınca ESASTAN REDDİNE")],
  ["ilk derece, yüzden çok atıf", kunye("emsal", "Örnek 1. Asliye Ticaret Mahkemesi", "2022-01-11"), metin(Array.from({ length: 101 }, (_, i) => `6102 sayılı Kanun'un ${i + 1}. maddesi`).join("\n"), "Davanın REDDİNE")],
  ["usul maddesi", kunye("yargitay", "12. Hukuk Dairesi", "2018-05-08"), metin("İİK'nın 366. ve 82. maddeleri ile HUMK'nın 440. maddesi ve TBK'nın **344**. maddesi incelenmiştir.", "yerinde olmayan karar düzeltme isteğinin REDDİNE")],
  ["hükmü ve tarihi okunamayan", kunye("yargitay", "4. Hukuk Dairesi", null), "Bu belgede hüküm yoktur. KVKK'nın 5. maddesindeki şartlar yoksa 6. maddesi uygulanır."],
  ["icra, kanun yolu maddeleri", kunye("yargitay", "12. Hukuk Dairesi", "2021-10-19"), metin("İİK'nın 362. maddesi, İİK'nın 363. maddesi, İİK'nın 364. maddesi, İİK'nın 365. maddesi ve İİK'nın 367. maddesi incelenmiştir.", "hükmün ONANMASINA")],
  [
    "hukuk, uzak ve yakın değişiklik sözü",
    kunye("yargitay", "3. Hukuk Dairesi", "2023-02-07"),
    // Söz bağlaçtan sonraki on ikinci sözcükse değişikliktir, on üçüncüyse değildir. Kalanı: fiilin öbür biçimleri, araya giren virgül ve ikinci bağlaç, «farklı» anlamındaki «değişik».
    metin(
      [
        `6545 sayılı Kanun'un 11. maddesi ile ${"örnek ".repeat(11)}eklenen hüküm uygulanmıştır.`,
        `6545 sayılı Kanun'un 12. maddesi ile ${"örnek ".repeat(12)}eklenen hüküm uygulanmıştır.`,
        "6552 sayılı Kanun'un 100. maddesi hükmüyle değiştirilen hüküm uygulanmıştır.",
        "7343 sayılı Kanun'un 12. maddesinin 2. fıkrası ile yeniden düzenlenen hüküm uygulanmıştır.",
        "7445 sayılı Kanun'un 20. maddesiyle yürürlükten kaldırılan hüküm uygulanmıştır.",
        "7188 sayılı Kanun'un 24. maddesiyle, sonradan değişik hüküm uygulanmıştır.",
        "7188 sayılı Kanun'un 25. maddesi ile kurulan hüküm, sonradan değiştirilen kural uygulanmıştır.",
        "7165 sayılı Kanun'un 8. maddesi ile 7343 sayılı Kanunla değişik hüküm uygulanmıştır.",
        "7165 sayılı Kanun'un 9. maddesi ile 7343 sayılı Kanunla değiştirilen hüküm uygulanmıştır.",
        "7242 sayılı Kanun'un 5. maddesi ile değişik zamanlarda yapılan işlemler incelenmiştir.",
      ].join("\n"),
      "hükmün BOZULMASINA",
    ),
  ],
  [
    "vergi, açılmayan aralıklar",
    kunye("danistay", "4. Daire", "2020-02-18"),
    metin(["TBK'nın geçici 1-3. maddeleri", "VUK'un mükerrer 298 ila 300. maddeleri", "TBK m. 344/A-347", "TBK 50-52-53", "3713 sayılı Kanun'un 3-5/1. maddesi", "GVK'nın 20 ile 23. maddeleri arasında"].map((x) => `${x} incelenmiştir.`).join("\n"), "davanın REDDİNE"),
  ],
  [
    "ceza, 2008'den eski",
    kunye("yargitay", "1. Ceza Dairesi", "2005-12-14"),
    metin("765 sayılı Kanun'un 448. maddesi ile TCK'nın 81. maddesi, CMK'nın 223. maddesi, TMK'nın 2. maddesi ve HMK'nın 353. maddesi karşılaştırılmıştır. İş Kanunu'nun 17. maddesi anılmıştır.", "hükmün BOZULMASINA", {
      ustbilgi: "MAHKEMESİ : Örnek Ağır Ceza Mahkemesi\nSUÇ : Kasten öldürme\nHÜKÜM : 765 sayılı Kanun'un 124, 125 ve 448. maddeleri ile TCK'nın 75, 76 ve 81. maddeleri uyarınca mahkûmiyet",
    }),
  ],
  // 2004 (İİK) yıla benzer, 3713'ün kısaltması tabloda ortaktır: atıf sözü kendi başınaysa ikisi de kanun numarasıdır.
  ["icra, «sayılı»sız kanun numarası", kunye("yargitay", "12. Hukuk Dairesi", "2022-03-22"), metin("İtirazın kaldırılması istenmiştir (2004 m. 68). Terör suçu iddiası tartışılmıştır (3713 m. 7).", "hükmün BOZULMASINA")],
  // Başka bir adın hemen ardındaki 2004 kanun değil, yayının ya da metnin yılıdır.
  ["hukuk, kanun numarasına benzeyen yıl", kunye("yargitay", "3. Hukuk Dairesi", "2022-03-22"), metin("Öğretide de bu görüş savunulmuştur (Adana 2004 m. 5). Eski metin farklıdır (TBK 2004 m. 49).", "hükmün ONANMASINA")],
  [
    "AYM bireysel başvuru, bölümlü",
    kunye("aym_bb", "İkinci Bölüm", "2019-06-26"),
    [
      "TÜRKİYE CUMHURİYETİ\nANAYASA MAHKEMESİ\nİKİNCİ BÖLÜM\nKARAR\nÖRNEK BAŞVURUSU\n(Başvuru Numarası: 2016/1)\nKarar Tarihi: 26/6/2019",
      "I. BAŞVURUNUN KONUSU\n1. Başvuru, mülkiyet hakkının ve makul sürede yargılanma hakkının ihlal edildiği iddialarına ilişkindir.",
      "V. İNCELEME VE GEREKÇE\n20. Anayasa'nın 35. maddesi ile 2942 sayılı Kamulaştırma Kanunu'nun 10. maddesi ve 6216 sayılı Kanun'un 48. maddesi birlikte değerlendirilmiştir.",
      "VI. HÜKÜM\nAçıklanan gerekçelerle;\nA. 1. Makul sürede yargılanma hakkının ihlal edildiğine ilişkin iddianın başvuru yollarının tüketilmemiş olması nedeniyle KABUL EDİLEMEZ OLDUĞUNA,\n2. Mülkiyet hakkının ihlal edildiğine ilişkin iddianın KABUL EDİLEBİLİR OLDUĞUNA,",
      "B. Anayasa'nın 35. maddesinde güvence altına alınan mülkiyet hakkının İHLAL EDİLMEDİĞİNE,\nC. Yargılama giderlerinin başvurucu üzerinde BIRAKILMASINA 26/6/2019 tarihinde OYBİRLİĞİYLE karar verildi.",
    ].join("\n\n"),
  ],
  [
    "AYM norm denetimi, bölümlü",
    kunye("aym_norm", "", "2007-05-10"),
    [
      "ANAYASA MAHKEMESİ KARARI\nEsas Sayısı : 2004/1\nKarar Sayısı : 2007/1\nKarar Günü : 10.5.2007",
      "I- İTİRAZIN KONUSU\n4857 sayılı İş Kanunu'nun 18. maddesinin birinci fıkrasının iptali istemidir.",
      "IV- ESASIN İNCELENMESİ\nKural, Anayasa'nın 2. ve 10. maddelerine aykırı görülmemiştir.",
      "V- SONUÇ\n22.5.2003 günlü, 4857 sayılı İş Kanunu'nun 18. maddesinin birinci fıkrasının;\nA- “… otuz veya daha fazla işçi …” ibaresinin Anayasa'ya aykırı olmadığına ve itirazın REDDİNE, OYBİRLİĞİYLE,\nB- Son tümcesinin Anayasa'ya aykırı olduğuna ve İPTALİNE, OYÇOKLUĞUYLA,\n10.5.2007 gününde karar verildi.",
    ].join("\n\n"),
  ],
];
const kayitlar = KARARLAR.map(([, k, m]) => kararKaydi(k, m));

/** Sonuç türünün sözleri: her tür, her mahkemenin kuralı ve `SON_FIIL`in her satırı en az bir kez (onama ile bozmayı o tablo değil `ONAMA_BOZMA` belirler). */
const HUKUMLER: [source: string, daire: string, hukumler: string[]][] = [
  [
    "yargitay",
    "3. Hukuk Dairesi",
    [
      "hükmün ONANMASINA",
      "hükmün BOZULMASINA",
      "hükmün BOZULMASINA, ancak bu husus yeniden yargılamayı gerektirmediğinden hüküm fıkrasının 2. bendinin çıkarılması suretiyle DÜZELTİLEREK ONANMASINA",
      "hükmün BOZULMASINA, sanık hakkındaki kamu davasının gerçekleşen zamanaşımı nedeniyle DÜŞMESİNE",
      "sanık hakkındaki kamu davasının DÜŞMESİNE",
      "temyiz isteminin süre yönünden REDDİNE",
      "temyiz isteminin CMK'nın 302/1. maddesi uyarınca ESASTAN REDDİNE",
      "yerinde olmayan karar düzeltme isteğinin REDDİNE",
      "dava dosyasının Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE",
      "Dairemizin GÖREVSİZLİĞİNE, dosyanın görevli Yargıtay 11. Hukuk Dairesine GÖNDERİLMESİNE",
      "eksikliğin tamamlanması için dosyanın mahkemesine GERİ ÇEVRİLMESİNE",
      "Örnek Asliye Hukuk Mahkemesinin yargı yeri olarak BELİRLENMESİNE",
      "sanığın BERAATİNE",
      "hükmün BOZULMASINA, sanığın BERAATİNE",
      "hükmün BOZULMASINA, davanın KABULÜNE",
      "hükmün BOZULMASINA, davalının temyiz isteminin ESASTAN REDDİNE",
      "Dairemizin GÖREVSİZLİĞİNE",
      "ceza verilmesine YER OLMADIĞINA",
      "dosyanın Örnek Mahkemesine DEVRİNE",
      "dosyanın mahkemesine İADESİNE",
      "kamu davasının ORTADAN KALDIRILMASINA",
      "davacının İŞE İADESİNE",
      "ek kararın KALDIRILMASINA",
    ],
  ],
  [
    "danistay",
    "6. Daire",
    [
      "davacının temyiz isteminin REDDİNE",
      "kararın BOZULMASINA, davalının temyiz isteminin REDDİNE",
      "kararın BOZULMASINA, davalının temyiz isteminin süre aşımı yönünden REDDİNE",
      "dava konusu işlemin İPTALİNE",
      "davanın REDDİNE",
      "dava dilekçesinin REDDİNE",
      "kararın iptale ilişkin kısmının ONANMASINA, tazminata ilişkin kısmının BOZULMASINA",
      "konusu kalmayan istem hakkında KARAR VERİLMESİNE YER OLMADIĞINA",
      "davanın GÖREV YÖNÜNDEN REDDİNE, dosyanın görevli idare mahkemesine GÖNDERİLMESİNE",
    ],
  ],
  [
    "emsal",
    "Örnek Bölge Adliye Mahkemesi 3. Hukuk Dairesi",
    [
      "davacının istinaf başvurusunun ESASTAN REDDİNE",
      "istinaf başvurusunun USULDEN REDDİNE",
      "istinaf başvurusunun KABULÜNE, ilk derece mahkemesi kararının KALDIRILMASINA, davanın REDDİNE",
      "davanın AÇILMAMIŞ SAYILMASINA",
    ],
  ],
  ["emsal", "Örnek Bölge İdare Mahkemesi 2. İdari Dava Dairesi", ["istinaf başvurusunun KABULÜNE, İdare Mahkemesi kararının KALDIRILMASINA, dava konusu işlemin İPTALİNE"]],
  ["emsal", "Örnek 1. Asliye Ticaret Mahkemesi", ["Davanın REDDİNE", "Davanın KABULÜNE", "Mahkememizin GÖREVSİZLİĞİNE", "Davanın AÇILMAMIŞ SAYILMASINA"]],
  [
    "aym_bb",
    "Birinci Bölüm",
    [
      "mülkiyet hakkının İHLAL EDİLDİĞİNE",
      "mülkiyet hakkının İHLAL EDİLMEDİĞİNE",
      "mülkiyet hakkının İHLAL EDİLDİĞİNE, ifade özgürlüğünün İHLAL EDİLMEDİĞİNE",
      "başvurunun açıkça dayanaktan yoksun olması nedeniyle KABUL EDİLEMEZ OLDUĞUNA",
      "başvurunun DÜŞMESİNE",
      "başvurunun REDDİNE",
      "başvurunun İŞLEMDEN KALDIRILMASINA",
    ],
  ],
  ["aym_norm", "", ["Kanun'un 5. maddesinin Anayasa'ya aykırı olduğuna ve İPTALİNE", "Kanun'un 5. maddesinin Anayasa'ya aykırı olmadığına ve itirazın REDDİNE", "Kanun'un 5. maddesinin Anayasa'ya AYKIRI OLMADIĞINA", "başvuran Mahkemenin yetkisizliği nedeniyle itirazın REDDİNE"]],
];
const turler = HUKUMLER.flatMap(([source, daire, l]) => l.map((hukum) => [source, hukum, kararKaydi(kunye(source, daire, "2024-11-12"), metin("Dosya incelenmiştir.", hukum)).tur] as const));

/** Kısaltma tablosunun her satırı, Danıştay biriminin iki etiketi, AYM bölümleri, kapatılan daire. */
const DAIRELER = [
  ...["İBBGK", "İBHGK", "İBCGK", "HDBK", "CDBK", "İDDK", "VDDK", "HGK", "CGK", "İBK", "3. HD", "15. C.D.", "5. D."],
  ...["Hukuk Genel Kurulu", "Ceza Genel Kurulu", "(Kapatılan) 15. Ceza Dairesi", "Danıştay 15. Daire Başkanlığı", "DANIŞTAY İDARİ DAVA DAİRELERİ KURULU", "Vergi Dava Daireleri Kurulu", "1. Bölüm", "İkinci Bölüm", "Örnek 2. Ağır Ceza Mahkemesi", ""],
];
const daireler = DAIRELER.map((ad) => [ad, arsivDaireAnahtari(ad), yargitayAlani(ad)]);

/** Yer değiştirmesi kuralı değiştirmeyen tablo sıralanır. */
const sirali = (l: Iterable<unknown>): string[] => [...l].map((x) => JSON.stringify(x)).sort();
const TABLOLAR = {
  yururluk_gunu: sirali(YURURLUK_GUNU),
  kabul_yili: sirali(KANUN_KABUL_YILI),
  usul_kanunlari: sirali(USUL_KANUNLARI),
  usul_maddeleri: sirali(USUL_MADDELERI),
  genel_hukum_sonu: sirali(GENEL_HUKUM_SONU),
  kanun_adlari: KANUN_ADLARI,
  maddesiz_degistiren: String(MADDESIZ_DEGISTIREN),
  sinirlar: { ARALIK_AZAMI, ESKI_AD_YILI, KISALTILAN_AZAMI, YAZIM_AZAMI, ARDI_AZAMI, SOZCUK_AZAMI, ATIF_METIN_AZAMI, AYIKLANAN_ATIF_AZAMI, ALINTI_AZAMI },
};

test("kayit_kurallari_degisirse_surum_artmali", async () => {
  expect({ surum: SAYIM_SURUMU, ozet: await sha256Hex(JSON.stringify({ kayitlar, turler, daireler, tablolar: TABLOLAR })) }, "Kayıt kuralı değişti: `SAYIM_SURUMU`nu artırın ve özeti yenileyin; eski sürüme ekleme yapılamaz, bütün arşiv yeniden sayılır.").toEqual(DURAN);
});

test("ornekler_kurallarin_hepsine_deger", () => {
  // Boş kalan bir alan kuralı izlemez: özet onun değişmesini göremezdi.
  expect([...new Set(kayitlar.map((k) => k.mahkeme))]).toEqual(["yargitay", "danistay", "aym_bireysel", "aym_norm", "bam", "diger"]);
  expect(SONUC_TURLERI.filter((t) => t !== "okunamadi" && turler.filter(([, , x]) => x === t).length === 0)).toEqual([]);
  expect(Object.values(TABLOLAR).filter((x) => Object.keys(x).length === 0)).toEqual([]);
  expect(new Set(kayitlar.map((k) => k.karsi_oy))).toEqual(new Set([true, false, null]));
  for (const alan of ["maddeler", "usul", "degistiren", "karsi_oy_maddeler", "suc", "eski_kanun_olabilir"] as const) expect.soft(kayitlar.some((k) => k[alan].length > 0), alan).toBe(true);
  for (const alan of ["eski_kanun_atildi", "kabul_yili_denetlenmedi", "baglanamayan_madde", "yeri_bulunamayan", "acilmayan_aralik"] as const) expect.soft(kayitlar.some((k) => k[alan] > 0), alan).toBe(true);
  expect(new Set(kayitlar.map((k) => k.atif_kesildi))).toEqual(new Set([true, false]));
});
