// `metin-tarihi.ts`: mevzuat metni ne zamana dek güncel (F7). Biçimler Bedesten'in yönetmelik ve tebliğ metinlerinde ölçüldü; örneklerin sözü sentetiktir.

import { describe, expect, test } from "vitest";

import { arsivTarihiNotu, guncelMetinNotu, gunYaz, kanunSonDegisikligi, metinTarihiNotu, sayilmayanSozu, sonDegisiklik } from "../../src/araclar/metin-tarihi";

const BUGUN = "2026-12-22";
const listeli = (...satirlar: string[]): string =>
  ["MADDE 15 – (1) Bu Yönetmelik hükümlerini Başkan yürütür.", "Yönetmeliğin Yayımlandığı Resmî Gazete’nin", "Tarihi", "Sayısı", "28/10/2017", "30224"]
    .concat("Yönetmelikte Değişiklik Yapan Yönetmeliklerin Yayımlandığı Resmî Gazetelerin", "Tarihi", "Sayısı", satirlar)
    .join("\n");

describe("sonDegisiklik: metne işlenmiş son değişiklik", () => {
  test.each<[string, string, string]>([
    ["notların en yenisi, metindeki sıraları ne olursa olsun", "(1) (Değişik:RG-28/4/2019-30758) Bir.\n(2) (Değişik ibare:RG-10/8/2024-32628) İki.\n(3) (Ek:RG-6/7/2018-30470) Üç.", "2024-08-10 32628"],
    ["Cumhurbaşkanı yönetmeliği: notta karar numarası da yazar", "a) (Değişik:RG-18/8/2022-31927-C.K.-5975/1 md.) Bent.", "2022-08-18 31927"],
    ["sondaki liste: metinde notu olmayan değişiklik", listeli("1.", "28/4/2019", "30758", "2.", "10/8/2024", "32628", "3."), "2024-08-10 32628"],
    ["liste tablo satırı olarak da gelebilir", listeli("1. 28/4/2019 30758 (Mükerrer)", "2. 10/8/2024 32628"), "2024-08-10 32628"],
    ["tebliğ listesi, şapkasız yazım", "Tebliğde Değişiklik Yapan Tebliğlerin Yayımlandığı Resmi Gazetelerin\nTarihi\nSayısı\n1.\n31/12/2024\n32769", "2024-12-31 32769"],
    ["listeden sonraki ek listeye girmez", listeli("1.", "31/12/2024", "32769", "EK", "ÖRNEK FORM", "1/6/2026", "33300"), "2024-12-31 32769"],
    ["not ile liste birlikte: hangisi yeniyse", `(Değişik:RG-24/5/2025-32909) Fıkra.\n${listeli("1.", "10/8/2024", "32628")}`, "2025-05-24 32909"],
    ["bugün yayımlanan sayılır", "(Ek:RG-22/12/2026-33467) Fıkra.", "2026-12-22 33467"],
    ["bugünden sonrası sayılmaz (yazım hatası)", "(Ek:RG-10/8/2204-32628) Bir.\n(Ek:RG-23/12/2026-33468) İki.\n(Ek:RG-6/7/2018-30470) Üç.", "2018-07-06 30470"],
    ["takvimde olmayan gün sayılmaz", "(Ek:RG-31/6/2024-32600) Bir.\n(Ek:RG-6/7/2018-30470) İki.", "2018-07-06 30470"],
  ])("%s", (_ad, metin, beklenen) => {
    const s = sonDegisiklik(metin, BUGUN);
    expect(`${s?.tarih} ${s?.sayi}`).toBe(beklenen);
  });

  test.each<[string, string]>([
    ["hiç değişmemiş metin: ilk yayım tarihi değişiklik değildir", listeli("1.", "2.")],
    ["başka bir düzenlemenin yayım tarihi", "25/4/2014 tarihli ve 28982 sayılı Resmî Gazete’de yayımlanan Yönetmelik yürürlükten kaldırılmıştır."],
    ["kanun değişikliği notu", "(Değişik: 24/6/2024-7518/3 md.) Fıkra."],
    ["boş metin", ""],
  ])("bilinmiyor: %s", (_ad, metin) => {
    expect(sonDegisiklik(metin, BUGUN)).toBeNull();
  });
});

describe("değişiklik notunun yazımları", () => {
  test.each(["RG-24/5/2025-32909", "RG- 24/5/2025-32909", "RG-24/5/2025 - 32909", "RG-24.5.2025-32909", "RG–24/05/2025–32909", "RG - 24.05.2025 – 32909", "RG-24/5/2025-32909 Mükerrer"])("%s okunur", (not) => {
    expect(sonDegisiklik(`MADDE 1 – (1) Metin. (Değişik:${not})`, "2026-12-28")).toEqual({ tarih: "2025-05-24", sayi: "32909" });
  });

  test.each([
    "(Danıştay Onuncu Dairesinin 24/5/2025 tarihli ve E.:2024/1; K.:2025/2 sayılı kararı ile iptal)",
    "24/5/2025 tarihli ve 32909 sayılı Resmî Gazete",
    "24/5/2025-32909",
    "RG-24/5/2025",
    "RG-24/5/2025\n\n\n32909",
  ])("%s değişiklik notu değildir", (soz) => {
    expect(sonDegisiklik(`MADDE 1 – (1) Metin. ${soz}`, "2026-12-28")).toBeNull();
  });

  // Gazete sayısı günle birlikte artar: 32628 sayılı gazete 10/8/2024 günlüdür.
  test.each<[string, string, string | null]>([
    ["yıl ileri yazılmış, başka not yok", "(Değişik:RG-10/8/2026-32628) Bir.", null],
    ["yıl ileri yazılmış, doğru not var", "(Değişik:RG-10/8/2026-32628) Bir.\n(Ek:RG-24/5/2025-32909) İki.", "2025-05-24"],
    ["yıl geri yazılmış", "(Değişik:RG-10/8/2014-32628) Bir.\n(Ek:RG-6/7/2012-28345) İki.", "2012-07-06"],
    ["sondaki listede yıl ileri yazılmış", listeli("1.", "28/4/2019", "30758", "2.", "10/8/2026", "32628"), "2019-04-28"],
    ["gazete sayısı olamayacak numara günü düşürmez", "(Değişik:RG-16/10/2020-7254) Bir.", "2020-10-16"],
    ["ölçülen en eski ve en yeni çiftler tutar", "(Ek:RG-10/6/1975-15261) Bir.", "1975-06-10"],
    ["ölçülen en eski ve en yeni çiftler tutar", "(Ek:RG-4/6/1980-17007) Bir.", "1980-06-04"],
    ["ölçülen en eski ve en yeni çiftler tutar", "(Ek:RG-6/9/1997-23102) Bir.", "1997-09-06"],
    ["ölçülen en eski ve en yeni çiftler tutar", "(Ek:RG-31/10/2026-33416) Bir.", "2026-10-31"],
  ])("sayısı gününü tutmayan not sayılmaz: %s (%s)", (_ad, metin, beklenen) => {
    expect(sonDegisiklik(metin, "2026-12-28")?.tarih ?? null).toBe(beklenen);
  });

  test("uzun ve nota benzeyen girdide süre patlamaz", () => {
    const once = performance.now();
    for (const s of ["RG- ", "RG  ", "RG-24/5/2025 ", "RG-24/5/2025  -  ", "RG-1", "RG-24.5.", " "]) sonDegisiklik(s.repeat(Math.ceil(1_000_000 / s.length)), "2026-12-28");
    expect(performance.now() - once).toBeLessThan(1_500);
  });
});

describe("kanunSonDegisikligi: kanun, KHK ve CBK metnine işlenmiş son değişikliğin günü", () => {
  test.each<[string, string, string]>([
    ["kanun notu; en yenisi, metindeki sıraları ne olursa olsun (1512)", "Madde 55 – (Değişik:16/7/2026-7589/2 md.)\nMadde 125 – (Değişik:4/6/2025-7550/2 md.)\nMadde 126 – (Mülga: 23/1/2008 - 5728/353 md.)", "2026-07-16"],
    ["KHK numarası, noktalı tarih ve uzun tire", "(Mülga: 2/7/2018-KHK-700/84 md.)\n(Değişik: 11.10.2011 – KHK/666/1 md.)", "2018-07-02"],
    ["KHK numarası eğik çizgiyle de yazılır (KHK 664)", "(Değişik: 18/6/2014-6546/11 md.)\n(Mülga: 2/7/2018 - KHK/703/140 md.)", "2018-07-02"],
    ["madde numarası yerine başka söz (5838, 7081)", "(Ek cümle: 23/7/2010-6009/ Geçici Madde 5)\n(Mülga: 13/2/2018-7098/EK MADDE 1)", "2018-02-13"],
    ["Cumhurbaşkanlığı kararnamesi: Resmî Gazete günü (CBK 177)", "ç) (Ek:RG-25/12/2025-33118-CK-192/3 md.) Bent.\ne) (Ek:RG-31/10/2026-33416-CK-203/2 md.) Bent.", "2026-10-31"],
    ["Anayasa Mahkemesinin iptali kanun değişikliğinden yeni (6102)", "(Değişik: 4/7/2024-7519/3 md.)\n(İptal ikinci cümle: Anayasa Mahkemesinin 10/9/2025 tarihli ve E.: 2025/31, K.: 2025/183 sayılı Kararı ile.)", "2025-09-10"],
    ["iptal kararının günü büyük harfle «Tarihli» de yazılır (KHK 664)", "(Mülga: 2/7/2018-KHK/703/84 md.)\n(İptal: Anayasa Mahkemesinin 7/12/2023 Tarihli ve E: 2018/119, K: 2023/213 sayılı Kararı ile.)", "2023-12-07"],
    ["yalnız dipnotta yazan değişiklik (4447)", "MADDE 1- (1) (Ek: 24/7/2026-7590/4 md.) Bir.[1]\n[1] 3/12/2026 tarihli ve 7599 sayılı Kanunun 3 üncü maddesi ile bu fıkrada yer alan “2025” ibaresi değiştirilmiştir.", "2026-12-03"],
    ["yalnız dipnotta yazan değişiklik, Cumhurbaşkanlığı kararnamesinde (CBK 177 m.5)", "MADDE 5- (1) Başkanlık şirket kurabilir.[4]\n[4] 31/10/2026 tarihli ve 33416 sayılı Resmî Gazete’de yayımlanan 203 sayılı Cumhurbaşkanlığı Kararnamesinin 1 inci maddesiyle bu fıkraya ibare eklenmiştir.", "2026-10-31"],
    ["bugün yapılan sayılır, sonrası yazım hatasıdır; takvimde olmayan gün sayılmaz (4072)", "(Ek: 22/12/2026-7600/1 md.)\n(Ek: 23/12/2026-7601/1 md.)\n(Ek: 39/6/2026-7587/1 md.)", "2026-12-22"],
  ])("%s", (_ad, metin, beklenen) => {
    expect(kanunSonDegisikligi(metin, BUGUN)).toBe(beklenen);
  });

  test.each<[string, string]>([
    ["hiç değişmemiş kanun", "Kabul Tarihi : 24/3/2016\nMADDE 1- (1) Amaç."],
    ["maddede anılan başka kanun", "MADDE 1- (1) 4/11/1981 tarihli ve 2547 sayılı Kanun hükümleri uygulanır.[1]\n[1] Bu fıkranın uygulanmasında ek 3 üncü maddeye bakınız."],
    ["tarih aralığı", "MADDE 1- (1) 1/1/2020-31/12/2020 tarihleri arasında uygulanır."],
    ["dipnotta anılan tebliğin Resmî Gazetesi (213)", "MADDE 1- (1) Bir.[1]\n[1] Bu tutar 24/11/2026 tarihli ve 33440 sayılı Resmî Gazete’de yayımlanan Tebliğ ile belirlenmiştir."],
  ])("bilinmiyor: %s", (_ad, metin) => {
    expect(kanunSonDegisikligi(metin, BUGUN)).toBeNull();
  });
});

describe("metinTarihiNotu: bilinen en güçlü bilgi, tek cümle", () => {
  const TAM = "(Değişik:RG-10/8/2024-32628) Fıkra.";
  const SONRASI = ": sonraki değişiklikler metinde yok. Güncel hâli için o günden sonrasını Resmî Gazete'de arayın";
  test.each<[string, string | null, string | undefined, string]>([
    ["metin madde listesinden: kaynağın listeyi yazdığı gün", "2025-05-13", undefined, `kaynak bu metni en son 13/5/2025 günü yazmış${SONRASI}`],
    ["tam metin: işlenmiş son değişiklik", null, TAM, `mevzuatın tam metnine işlenmiş son değişiklik 10/8/2024 (RG 32628)${SONRASI}`],
    ["tam metnin söylediği listenin gününden önce gelir, liste yeni olsa da (1512'de liste tam metinden eski)", "2025-05-13", TAM, `mevzuatın tam metnine işlenmiş son değişiklik 10/8/2024 (RG 32628)${SONRASI}`],
    ["listenin günü tam metnin günü değildir", "2025-05-13", "MADDE 1 – (1) Metin.", "kaynağın bu metni ne zaman yazdığı bilinmiyor: güncel hâlini Resmî Gazete'de arayın"],
    ["tam metin değişiklik yazmıyor", null, "MADDE 1 – (1) Metin.", "kaynağın bu metni ne zaman yazdığı bilinmiyor: güncel hâlini Resmî Gazete'de arayın"],
    ["liste gününü vermemiş", null, undefined, "kaynağın bu metni ne zaman yazdığı bilinmiyor: güncel hâlini Resmî Gazete'de arayın"],
  ])("%s", (_ad, kok, tam, beklenen) => {
    expect(metinTarihiNotu(kok, tam, BUGUN)).toBe(beklenen);
  });
});

// 28/11/2026'nın gazetesi 33444'tür; 33944 yazım hatasıdır.
describe("günü gazete sayısını tutmadığı için sayılmayan not söylenir", () => {
  const TUTMAYAN = "(Ek:RG-28/11/2026-33944) Bir.";
  const TUTAN = "(Değişik:RG-15/3/2025-32842) İki.";
  const SOZ = "; günü gazete sayısını tutmayan bir not sayılmadı: 28/11/2026 (RG 33944)";

  test.each<[string, string, string]>([
    ["sayılan son günden yeni", `${TUTAN}\n${TUTMAYAN}`, SOZ],
    ["sayılan not yok", TUTMAYAN, SOZ],
    ["birden çoksa en yenisi", `(Ek:RG-1/2/2025-33900) Sıfır.\n${TUTMAYAN}\n(Ek:RG-1/2/2026-33900) Üç.`, SOZ],
    ["sondaki listede", listeli("1.", "15/3/2025", "32842", "2.", "28/11/2026", "33944"), SOZ],
    ["yılı ileri yazılmış, bugünden sonrası", "(Ek:RG-10/8/2028-32628) Bir.", "; günü gazete sayısını tutmayan bir not sayılmadı: 10/8/2028 (RG 32628)"],
    ["yılı geri yazılmış: günü eski, sayısı yeni", `${TUTAN}\n(Ek:RG-28/11/2016-33444) Bir.`, "; günü gazete sayısını tutmayan bir not sayılmadı: 28/11/2016 (RG 33444)"],
    ["günü de sayısı da sayılandan eski", `${TUTAN}\n(Ek:RG-10/8/2014-32628) Bir.`, ""],
    ["bütün notlar tutuyor", TUTAN, ""],
    ["takvimde olmayan gün", "(Ek:RG-31/6/2026-32600) Bir.", ""],
    ["not yok", "MADDE 1 – (1) Metin.", ""],
  ])("%s", (_ad, metin, beklenen) => {
    expect(sayilmayanSozu(metin, "2026-12-28")).toBe(beklenen);
  });

  test("uzun girdide süre patlamaz", () => {
    const once = performance.now();
    for (const s of ["RG- ", "RG-24/5/2025 ", "RG-28/11/2026-33944 ", "RG-24/5/2025-32909 ", " "]) sayilmayanSozu(s.repeat(Math.ceil(400_000 / s.length)), "2026-12-28");
    sayilmayanSozu(listeli(...Array.from({ length: 20_000 }, (_, i) => `${(i % 999) + 1}. 28/11/2026 33944`)), "2026-12-28");
    expect(performance.now() - once).toBeLessThan(1_500);
  });

  test("tam metnin notu: «sonraki değişiklikler metinde yok» denmez", () => {
    expect(metinTarihiNotu(null, `${TUTAN}\n${TUTMAYAN}`, "2026-12-28")).toBe(
      `mevzuatın tam metnine işlenmiş son değişiklik 15/3/2025 (RG 32842)${SOZ}. Sonraki değişikliklerin hepsi metinde olmayabilir. Güncel hâli için o günden sonrasını Resmî Gazete'de arayın`,
    );
    expect(metinTarihiNotu(null, TUTMAYAN, "2026-12-28")).toBe(`kaynağın bu metni ne zaman yazdığı bilinmiyor${SOZ}. Güncel hâlini Resmî Gazete'de arayın`);
  });

  test("mevzuat.gov.tr metninin notu: canlıda ve arşivde", () => {
    const secim = { neden: "ayni", gov: { tarih: "2025-03-15", sayi: "32842" }, bedesten: null } as const;
    expect(guncelMetinNotu("mevzuat_gov:7.5.39927", secim, SOZ)).toBe(
      `metin mevzuat.gov.tr'den alındı (mevzuat_gov:7.5.39927): işlenmiş son değişiklik 15/3/2025 (RG 32842)${SOZ}. Güncel hâli için 15/3/2025 gününden sonrasını Resmî Gazete'de arayın`,
    );
    expect(guncelMetinNotu("mevzuat_gov:7.5.39927", { ...secim, gov: null }, SOZ)).toBe(`metin mevzuat.gov.tr'den alındı (mevzuat_gov:7.5.39927): metindeki son değişikliğin günü bilinmiyor${SOZ}. Güncel hâlini Resmî Gazete'de arayın`);
    expect(arsivTarihiNotu("mevzuat_gov", TUTMAYAN, "2026-12-28")).toContain(`metindeki son değişikliğin günü bilinmiyor${SOZ}`);
    expect(arsivTarihiNotu("bedesten", `${TUTAN}\n${TUTMAYAN}`, "2026-12-28")).toContain("hepsi metinde olmayabilir");
  });
});

test("gunYaz: gün ve zaman aynı yazılır", () => {
  expect([gunYaz("2026-12-05"), gunYaz("2026-12-20T09:00:00.000+03:00")]).toEqual(["5/12/2026", "20/12/2026"]);
});
