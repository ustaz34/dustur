// Yürürlük günü yalnız metinden okunur; hesap yapılmaz, tek ve kesin değilse madde alıntılanır.
import { describe, expect, it } from "vitest";

import { ALINTI_AZAMI } from "../../src/gazete/tipler";
import { yururluguOku } from "../../src/gazete/yururluk";

const GUN = "2026-12-10";

describe("tek ve kesin gün", () => {
  it.each([
    ["yayımı tarihinde", "MADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.", GUN],
    ["başlıkla ve yürütme maddesiyle", "Yürürlük\nMADDE 9 – Bu Kanun yayımı tarihinde yürürlüğe girer.\nYürütme\nMADDE 10 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", GUN],
    ["yayımlandığı tarihte", "MADDE 9 – (1) Bu Yönetmelik yayımlandığı tarihte yürürlüğe girer.", GUN],
    ["Resmî Gazete’de yayımı", "MADDE 9 – (1) Bu Cumhurbaşkanlığı Kararnamesi Resmî Gazete’de yayımı tarihinde yürürlüğe girer.", GUN],
    ["rakamla gün", "MADDE 9 – (1) Bu Kanun 1/1/2027 tarihinde yürürlüğe girer.", "2027-01-01"],
    ["noktalı gün", "MADDE 9 – (1) Bu Tebliğ 15.03.2027 tarihinde yürürlüğe girer.", "2027-03-15"],
    ["ay adıyla", "MADDE 9 – (1) Bu Karar 1 Ocak 2027 tarihinde yürürlüğe girer.", "2027-01-01"],
    ["yürütmesi aynı maddede", "MADDE 9 – Bu Karar yayımı tarihinde yürürlüğe girer. Bu Karar hükümlerini Ticaret Bakanı yürütür.", GUN],
    ["bölünmüş sözcük ve satır sonu", "MADDE 9 – (1) Bu Kanun yayımı tari hinde yürür-\nlüğe girer.", GUN],
  ])("%s", (_, metin, gun) => expect(yururluguOku(metin, GUN)).toEqual({ gun, alinti: null }));
});

describe("gün yazılmaz, madde alıntılanır", () => {
  it.each([
    ["bölüm bölüm", "MADDE 9 – (1) Bu Kanunun;\na) 3 üncü maddesi 1/1/2027 tarihinde,\nb) diğer maddeleri yayımı tarihinde,\nyürürlüğe girer."],
    ["yayımdan sonra süre", "MADDE 9 – (1) Bu Kanun yayımı tarihinden itibaren altı ay sonra yürürlüğe girer."],
    ["ay başı", "MADDE 9 – (1) Bu Kanun yayımını izleyen ayın başında yürürlüğe girer."],
    ["bir bölümü yayımdan sonra", "MADDE 9 – (1) Bu Kanunun;\na) 3 üncü maddesi 1/1/2026 tarihinden itibaren geçerli olmak üzere yayımı tarihinde,\nb) 4 üncü maddesi yayımından üç ay sonra,\nc) Diğer maddeleri yayımı tarihinde,\nyürürlüğe girer."],
    ["bendin içinde ikinci gün", "MADDE 9 – (1) Bu Kanunun;\na) 3 üncü maddesi 1/1/2027 tarihinde, 4 üncü maddesi yayımı tarihinde,\nb) Diğer maddeleri yayımı tarihinde,\nyürürlüğe girer."],
    ["«üzere» olmadan ikinci gün", "MADDE 9 – (1) Bu Kanunun 4 üncü maddesinin birinci fıkrası 1/3/2028 tarihinden itibaren ve üçüncü fıkrası yayımı tarihinde yürürlüğe girer."],
    ["koşula bağlı bölüm", "MADDE 9 – (1) Bu Kanunun 4 üncü maddesinin birinci fıkrası altyapının tamamlanmasıyla ve öbür hükümleri yayımı tarihinde yürürlüğe girer."],
    ["dışındaki hükümler", "MADDE 9 – (1) Bu Kanunun 4 üncü maddesi dışındaki hükümleri yayımı tarihinde yürürlüğe girer. 4 üncü maddesi 1/3/2028 tarihinde yürürlüğe girer."],
    ["düz cümle, ardından «Ancak»", "MADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer. Ancak, 4 üncü maddesi 1/3/2028 tarihinde yürürlüğe girer."],
    ["ikinci fıkrada başka gün", "MADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.\n(2) Bu Kanunun 4 üncü maddesi 1/3/2028 tarihinde yürürlüğe girer."],
    ["şu kadar ki", "MADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer. Şu kadar ki 4 üncü madde Kurulun kararıyla uygulanmaya başlar."],
    ["ikinci cümlede uygulama günü", "MADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer. 4 üncü madde 1/3/2028 tarihinden itibaren uygulanır."],
    ["ileri tarihli düz gün ve istisna", "MADDE 9 – (1) Bu Kanun 1/3/2028 tarihinde yürürlüğe girer. Ancak 4 üncü maddesi yayımı tarihinde yürürlüğe girer."],
    ["bentlerden biri okunamıyor", "MADDE 9 – (1) Bu Kanunun;\na) 3 üncü maddesi Kurulun belirleyeceği günde,\nb) Diğer maddeleri yayımı tarihinde,\nyürürlüğe girer."],
    ["bir maddesi ayrık", "MADDE 9 – (1) Bu Kanunun 5 inci maddesi 1/7/2027 tarihinde, diğer maddeleri yayımı tarihinde yürürlüğe girer."],
    ["olmayan gün", "MADDE 9 – (1) Bu Kanun 31/2/2027 tarihinde yürürlüğe girer."],
  ])("%s", (_, metin) => {
    const y = yururluguOku(`${metin}\nMADDE 10 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`, GUN);
    expect(y.gun).toBeNull();
    expect(y.alinti).toBe(metin);
  });

  it("alıntı sınırı aşmaz", () => {
    const y = yururluguOku(`MADDE 9 – (1) Bu Kanunun; ${"a) 3 üncü maddesi 1/1/2027 tarihinde, ".repeat(200)} yürürlüğe girer.`, GUN);
    expect(y.alinti!.length).toBeLessThanOrEqual(ALINTI_AZAMI);
  });
});

describe("hepsi yayım günü yürürlüğe girer, bir bölümü başka günden uygulanır: gün de madde de yazılır", () => {
  it.each([
    ["geriye yürüyen", "MADDE 9 – (1) Bu Kanun 1/1/2026 tarihinden geçerli olmak üzere yayımı tarihinde yürürlüğe girer."],
    ["bentli, geçerli olmak üzere", "MADDE 15- Bu Kanunun;\na) 1 inci ve 3 üncü maddeleri 28/2/2026 tarihinden itibaren geçerli olmak üzere yayımı tarihinde,\nb) Diğer maddeleri yayımı tarihinde,\nyürürlüğe girer."],
    ["bentli, uygulanmak üzere", "MADDE 8- Bu Kanunun;\na) 2 nci, 3 üncü ve geçici 1 inci maddeleri 2026 yılı Ocak ayı ödeme döneminden itibaren uygulanmak üzere yayımı tarihinde,\nb) 4 üncü maddesinin birinci fıkrası 1/1/2026 tarihinden itibaren geçerli olmak üzere yayımı tarihinde,\nc) Diğer maddeleri yayımı tarihinde,\nyürürlüğe girer."],
    ["bentsiz", "MADDE 9 – (1) Bu Kanunun 5 inci maddesi 1/1/2026 tarihinden itibaren geçerli olmak üzere yayımı tarihinde, diğer maddeleri yayımı tarihinde yürürlüğe girer."],
  ])("%s", (_, metin) => {
    expect(yururluguOku(`${metin}\nMADDE 20 – (1) Bu Kanun hükümlerini Cumhurbaşkanı yürütür.`, GUN)).toEqual({ gun: GUN, alinti: metin });
  });
});

describe("yürürlük maddesinin dışında yazan gün", () => {
  it("bir maddesi başka maddede ayrı güne bağlanmış: gün yok, ikisi de alıntıda", () => {
    const M = "MADDE 8 – (1) 4 üncü maddenin ikinci fıkrası 1/3/2028 tarihinde yürürlüğe girer.\nMADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.";
    const y = yururluguOku(M, GUN);
    expect(y.gun).toBeNull();
    expect(y.alinti).toContain("1/3/2028 tarihinde");
    expect(y.alinti).toContain("Bu Kanun yayımı tarihinde");
  });
  it("bir hükmün kalkacağı gün yürürlük gününü bozmaz, madde de alıntılanır", () => {
    const M = "MADDE 9 – Bu Kanun yayımı tarihinde yürürlüğe girer ve 1 inci madde yayımı tarihinden itibaren altı ay sonra yürürlükten kalkar.";
    expect(yururluguOku(M, GUN)).toEqual({ gun: GUN, alinti: M });
  });
  it("maddede öngörülen yönetmeliğin yürürlüğü kanunun günü değildir", () => {
    const M = "GEÇİCİ MADDE 2 – (1) 6 ncı maddede öngörülen yönetmelik altı ay içinde yürürlüğe konulur.\nMADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.";
    expect(yururluguOku(M, GUN)).toEqual({ gun: GUN, alinti: null });
  });
  it("yürütme cümlesi kuşku değildir", () => {
    expect(yururluguOku("MADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.\n(2) Bu Kanun hükümlerini 1/1/2027 tarihinden sonra da Cumhurbaşkanı yürütür.", GUN)).toEqual({ gun: GUN, alinti: null });
  });
});

describe("hangi madde", () => {
  it("tırnaktaki yeni metnin yürürlüğü kanunun yürürlüğü sanılmaz", () => {
    const M = "MADDE 8 – 5510 sayılı Kanuna aşağıdaki madde eklenmiştir.\n“MADDE 120 – (1) Bu Kanun 1/1/2020 tarihinde yürürlüğe girer.”\nMADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.";
    expect(yururluguOku(M, GUN)).toEqual({ gun: GUN, alinti: null });
  });

  it("yürürlükten söz eden geçici madde yürürlük maddesi değildir", () => {
    const M = "GEÇİCİ MADDE 1 – (1) Bu Kanunun yürürlüğe girdiği tarihten önceki işlemler geçerlidir. Yönetmelik altı ay içinde yürürlüğe girer.\nMADDE 9 – (1) Bu Kanun 1/1/2027 tarihinde yürürlüğe girer.";
    expect(yururluguOku(M, GUN)).toEqual({ gun: "2027-01-01", alinti: null });
  });

  it("birden çok yürürlük hükmünde gün seçilmez", () => {
    const M = "MADDE 8 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.\nMADDE 9 – (1) Bu Kanunun 3 üncü maddesi 1/1/2028 tarihinde yürürlüğe girer.";
    const y = yururluguOku(M, GUN);
    expect(y.gun).toBeNull();
    expect(y.alinti).toBe(M);
  });

  it("yürürlük maddesi yok", () => {
    expect(yururluguOku("MADDE 1 – (1) Bu Kanunun yürürlüğe girdiği tarihte işlem yapılır.", GUN)).toEqual({ gun: null, alinti: null });
    expect(yururluguOku("", GUN)).toEqual({ gun: null, alinti: null });
  });
});

it("200.000 karakterlik düşmanca metin 1 saniyenin altında okunur", () => {
  const N = 200_000;
  for (const p of [" ", "\n", "“", "a", "Bu Kanun ", "Bu Kanun yayımı tarihinde ", "\nMADDE 9 – Bu Kanunun ", "yürürlüğe girer. ", "\nMADDE 9 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer.", "1/1/2027 "]) {
    const metin = p.repeat(Math.ceil(N / p.length)).slice(0, N);
    const bas = performance.now();
    yururluguOku(metin, GUN);
    expect(performance.now() - bas, JSON.stringify(p)).toBeLessThan(1000);
  }
});
