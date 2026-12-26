// Genel emrin metninde yazan geçerlilik süresi (`src/kaynak/genel-emir.ts`). İki kalıp (`… tarihi itibariyle yürürlükten kalkar`, `Bu Emir 2025 yılı için geçerli olup`) 25 Aralık 2026'da kaydedilen emirlerdendir,
// gerisi uydurmadır.

import { describe, expect, test } from "vitest";

import { sureNotu } from "../../src/kaynak/genel-emir";

const OKUYUN = "geçerlilik süresini metinden okuyun";
const govde = (cumle: string): string => `GENEL EMİR\n2026-4\n1. Örnek hüküm 15 Mart tarihine kadar uygulanır.\n${cumle}\n3. Örnek son hüküm.\nVali`;

describe("yazılı bitiş", () => {
  test.each([
    ["Bu Genel Emir 08 Ağustos 2026 tarihinde yürürlüğe girer ve 31 Ekim 2026 tarihi itibariyle yürürlükten kalkar.", "31.10.2026 tarihine kadar"],
    ["12. Bu Emir 2025 yılı için geçerli olup, kontroller sırasında ihlalin tespiti hâlinde işlem yapılır.", "2025 yılı için"],
    ["BU GENEL EMİR 31.10.2026 TARİHİNE KADAR GEÇERLİDİR.", "31.10.2026 tarihine kadar"],
    ["İşbu Genel Emir, yayımı tarihinde yürürlüğe girer ve 1/11/2026 tarihine kadar yürürlükte kalır.", "01.11.2026 tarihine kadar"],
    ["Bu Genel Emir 01.08.2026 tarihinden itibaren 31.10.2026 tarihine kadar geçerlidir.", "31.10.2026 tarihine kadar"],
    ["Bu Genel Emir 1 Ağustos 2026 - 31 Ekim 2026 tarihleri arasında geçerlidir.", "31.10.2026 tarihine kadar"],
    ["Bu Emir 01 Ağustos ile 31 Ekim 2026 tarihleri arasında geçerli olmak üzere yayımlanmıştır.", "31.10.2026 tarihine kadar"],
    ["Bu Genel Emir yalnızca 2026 yılı boyunca geçerlidir.", "2026 yılı boyunca"],
    ["Bu Genel Emir 2026 yılı sonuna kadar geçerlidir.", "2026 yılı sonuna kadar"],
    // Sayfanın yazımı: bölünmez boşluk, yumuşak tire, satır sonu.
    ["Bu\u00a0Genel Emir\n31 Ekim\u00a02026 tari\u00adhi itibarıyla  yürürlükten kalkacaktır.", "31.10.2026 tarihine kadar"],
    // Aynı bitişin iki kez yazılması belirsizlik değildir.
    ["Bu Emir 31.10.2026 tarihine kadar geçerlidir. Bu Genel Emir 31 Ekim 2026 tarihinde yürürlükten kalkar.", "31.10.2026 tarihine kadar"],
    ["Bu Genel Emir 31.10.2026 tarihi itibariyle yürürlükten kaldırılmıştır.", "31.10.2026 tarihine kadar"],
    ["MADDE 9 – (1) Bu Genel Emir 31.10.2026 tarihine kadar geçerli olmak üzere yayımlanmıştır.", "31.10.2026 tarihine kadar"],
    // Başka emri kaldıran ayrı cümle bu emrin süresini belirsizleştirmez.
    ["Bu Genel Emir 31.10.2026 tarihine kadar geçerlidir. 2025/3 sayılı Genel Emir yürürlükten kaldırılmıştır.", "31.10.2026 tarihine kadar"],
    // Tırnaktaki yeni metin tırnakla biter, ardındaki süre bu emrindir.
    ["2025/4 sayılı Genel Emrin 9. maddesi aşağıdaki şekilde değiştirilmiştir.\n“Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir.”\nBu Genel Emir 31.10.2026 tarihine kadar geçerlidir.", "31.10.2026 tarihine kadar"],
    ["Sürücüler aşağıdaki şekilde hareket eder.\nBu Genel Emir 31.10.2026 tarihine kadar geçerlidir.", "31.10.2026 tarihine kadar"],
    // Kapanmamış ya da kapanmış önceki alıntı (kayıtlı emirlerden birinde tırnak dengesizdir).
    ["“Örnek hüküm. Kapanmayan alıntı.\nBu Emir 2025 yılı için geçerli olup, işlem yapılır.\n“Sonraki” alıntı.", "2025 yılı için"],
    ['"Örnek" alıntı.\nBu Emir 2025 yılı için geçerli olup, "Emre aykırı davranış" işlemi yapılır.', "2025 yılı için"],
  ])("%s", (cumle, sure) => {
    expect(sureNotu(govde(cumle))).toBe(`emir ${sure} geçerli yazıyor; bugün geçmiş olabilir`);
  });
});

describe("cikarim_yapilmaz: süre açıkça yazmıyorsa metne gönderilir", () => {
  test.each([
    ["süre hiç yazmıyor", "2. Bu Genel Emir yayımı tarihinde yürürlüğe girer."],
    ["yıl yalnız konuda", "7. İl sınırlarında 2025 yılı hasat sezonunda aşağıdaki hususlara uyulur."],
    ["gün bir yükümlülüğün", "b) Ürünlerin tamamının 15 Mart 2026 tarihine kadar işlenmesi zorunludur."],
    ["süre başka bir belgenin", "Bu Genel Emir kapsamında verilen izinler 31.10.2026 tarihine kadar geçerlidir."],
    ["kaldırılan başka emir", "Bu Genel Emir ile 2023/18 sayılı Genel Emir 31.10.2026 tarihi itibariyle yürürlükten kalkar."],
    ["yıl yazmıyor", "Bu Genel Emir 31 Ekim tarihine kadar geçerlidir."],
    ["koşula bağlı", "Bu Genel Emir yeni bir karar alınmadıkça 31.10.2026 tarihinde yürürlükten kalkar."],
    ["olumsuz", "Bu Genel Emir 2025 yılı için geçerli değildir."],
    ["olumsuz fiil", "Bu Genel Emir 31.10.2026 tarihinde yürürlükten kalkmaz."],
    ["dönem", "Bu Genel Emir 2025-2026 yılı için geçerlidir."],
    ["takvimde olmayan gün", "Bu Genel Emir 31.02.2026 tarihine kadar geçerlidir."],
    ["iki ayrı bitiş", "Bu Emir 2025 yılı için geçerlidir. Bu Emir 31.10.2026 tarihine kadar geçerlidir."],
    ["boş metin", ""],
  ])("%s", (_ad, cumle) => {
    expect(sureNotu(govde(cumle))).toBe(OKUYUN);
  });

  // İnceleme I2: tarih bu emre değil, anılan başka bir emre ya da alıntıya bağlıdır.
  test.each([
    "Bu Genel Emir 31.10.2025 tarihine kadar geçerli olan 2025/3 sayılı Genel Emri yürürlükten kaldırır.",
    "Bu Genel Emir 31.10.2025 tarihine kadar yürürlükte olan 2025/3 sayılı Genel Emrin yerine geçer.",
    "Bu Genel Emir 31.10.2025 tarihine kadar yürürlükte bulunan emri kaldırır.",
    "Bu Genel Emir 2025 yılı için geçerli olan 2025/3 sayılı Genel Emri değiştirir.",
    "Bu Genel Emir 01.08.2025 - 31.10.2025 tarihleri arasında geçerli olan emrin yerine geçer.",
    "Bu Genel Emir 08.08.2026 tarihinden itibaren yürürlükten kaldırılan 2025/2 sayılı Genel Emrin yerine geçer.",
    "Bu Genel Emir 08.08.2026 tarihinde yürürlükten kalkan emrin devamıdır.",
    "Bu Genel Emir 08.08.2026 tarihinde yürürlükten kalkmış olan emrin devamıdır.",
    "Bu Genel Emir 08.08.2026 tarihinde değiştirilen 2025/2 sayılı Genel Emrin yerine geçer.",
    "Bu Genel Emir 01.08.2025 tarihinde yürürlüğe giren ve 31.10.2025 tarihine kadar geçerli olan emrin yerine geçer.",
    "Bu Genel Emir 31.10.2025 tarihine kadar geçerli olup süresi dolan 2025/3 sayılı Genel Emrin yerine geçer.",
    '2025/4 sayılı Genel Emirde yer alan "Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir" ibaresi kaldırılmıştır.',
    "2025/4 sayılı Genel Emrin son maddesi: “Süre.\nBu Genel Emir 31.12.2025 tarihine kadar geçerlidir.” olarak uygulanır.",
    '"Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir" ibaresi kaldırılmıştır.',
    "«Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir.» cümlesi eklenmiştir.",
    "2025/4 sayılı Genel Emrin 9. maddesi şöyledir:\nBu Genel Emir 31.12.2025 tarihine kadar geçerlidir.",
    // Tırnaksız yeni metnin nerede bittiği bilinmez: ardındaki süre de bu emrin sayılmaz.
    "2025/4 sayılı Genel Emrin 9. maddesi aşağıdaki şekilde değiştirilmiştir.\nBu Genel Emir 31.12.2025 tarihine kadar geçerlidir.",
    "2025/4 sayılı Genel Emre aşağıdaki madde eklenmiştir.\nMADDE 10 – Örnek hüküm.\nMADDE 11 – Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir.",
    "2025/4 sayılı Genel Emre eklenen cümle: Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir.",
    "Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir şeklindeki hüküm kaldırılmıştır.",
    "Bu Genel Emir 31.12.2025 tarihine kadar geçerlidir ibaresi çıkarılmıştır.",
    "2025/3 sayılı emirde, bu Genel Emir 31.12.2025 tarihine kadar geçerlidir denilmiştir.",
  ])("baska_emrin_suresi: %s", (cumle) => {
    expect(sureNotu(govde(cumle))).toBe(OKUYUN);
  });
});

test("uzun metinde süre aramak doğrusaldır", () => {
  for (const parca of ["Bu Genel Emir ", "Bu Emir 31 Ekim 2026 tarihinde yürürlüğe girer ve ", "Bu Emir aa bb tarihinde ", "Bu Emir 1 Ağustos 2026 - ", " \u00a0\u00ad", "Bu Emir 2025 yılı için geçerli olan. ", '"', "“Bu. ", "1. ", "\n"]) {
    const t = performance.now();
    expect(sureNotu(parca.repeat(100_000)), parca).toBe(OKUYUN);
    expect(performance.now() - t, parca).toBeLessThan(1_500);
  }
});
