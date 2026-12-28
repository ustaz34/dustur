// Fıkra ve bent ayırma (src/araclar/fikra.ts). Saf mantık: Node ortamında koşar. Örnekler gerçek mevzuatın biçimlerinden kısaltılmıştır.

import { describe, expect, test } from "vitest";

import { bentBul, fikraBul, fikraDizini, fikraNotu } from "../../src/araclar/fikra";

/** Kesin ayrılan fıkraların metinleri; kesin değilse nedeni. */
const fikralar = (madde: string): string[] | string => {
  const d = fikraDizini(madde);
  return d.tur === "numarali" ? d.fikralar.map((f) => f.metin) : d.neden;
};

describe("fikraDizini: numaralı madde", () => {
  test("ilk fıkra başlık satırındadır; bentler ve alt satırlar sonraki fıkraya dek onundur", () => {
    expect(fikralar("MADDE 9 – (1) Birinci.\n(2) Aşağıdakiler:\na) Bir,\nb) İki,\nyoksun bırakılır.\n(3) Üçüncü.")).toEqual(["(1) Birinci.", "(2) Aşağıdakiler:\na) Bir,\nb) İki,\nyoksun bırakılır.", "(3) Üçüncü."]);
    expect(fikralar("Kenar başlığı\nMADDE 5/A- (1) Tek fıkra.")).toEqual(["(1) Tek fıkra."]);
  });

  test("değişiklik notu ve dipnot imi numarayı bozmaz: başlıkta, numaranın önünde ve ardında", () => {
    expect(fikralar("MADDE 9- (Değişik:2/3/2024-7499/34 md.)\n(1) Bir.[3]\n(Ek fıkra: 1/1/2020-7000/1 md.) (2) İki.\n[4](3) (Ek: 1/1/2020-7000/1 md.) Üç.")).toEqual([
      "(1) Bir.[3]",
      "(Ek fıkra: 1/1/2020-7000/1 md.) (2) İki.",
      "[4](3) (Ek: 1/1/2020-7000/1 md.) Üç.",
    ]);
    expect(fikralar("Madde 7[10] – (Mülga: 1/1/2010-5000/1 md.; Yeniden düzenleme: 1/1/2020-7000/1 md.) (1) Bir.\n(2) İki.")).toEqual(["(1) Bir.", "(2) İki."]);
  });

  test("mülga fıkra numarasını korur, sonrakiler kaymaz; yerinde yalnız not kaldığı söylenir", () => {
    const madde = "MADDE 4 – (1) Bir.\n(2) (Mülga: 2/7/2018-KHK-703/92 md.)[7]\n(3) (İptal: Anayasa Mahkemesi’nin 12/9/2013 tarihli ve E.:2013/19, K.:2013/100 sayılı Kararı ile.)\n(4) Dört.";
    const d = fikraDizini(madde);
    expect(d.tur === "numarali" && d.fikralar.map((f) => [f.no, f.hukumsuz])).toEqual([[1, false], [2, true], [3, true], [4, false]]);
    expect(fikraBul(madde, 4)).toEqual({ tur: "var", metin: "(4) Dört.", hukumsuz: false });
  });

  test("ayraçsız yazılmış iptal notu da nottur (5402 m. 2)", () => {
    expect(fikraBul("MADDE 2 – (1) Bir.\n(2) İptal: (Anayasa Mahkemesinin 11/6/2009 tarihli ve E.:2006/42, K.: 2009/73 sayılı Kararı ile.)", 2)).toMatchObject({ tur: "var", hukumsuz: true });
    expect(fikraBul("MADDE 2 – (1) Bir.\n(2) İptal: (a) bendi uyarınca verilen karar kaldırılır.", 2)).toMatchObject({ tur: "var", hukumsuz: false });
  });

  test("geçici ve ek madde aynı kuralla ayrılır", () => {
    expect(fikralar("GEÇİCİ MADDE 3- (Ek: 1/1/2020-7000/1 md.) (1) Bir.\n(2) İki.")).toEqual(["(1) Bir.", "(2) İki."]);
    expect(fikralar("Ek Madde 1 – (1) Bir.")).toEqual(["(1) Bir."]);
    expect(fikralar("Madde 1 – (Değişik birinci fıkra: 1/1/2020-7000/1 md.) (1) Bir.")).toEqual(["(Değişik birinci fıkra: 1/1/2020-7000/1 md.) (1) Bir."]);
  });

  test("numarası notun ardında yinelenen fıkra tektir (5237 m. 285)", () => {
    expect(fikralar("Madde 285- (1) (Değişik: 2/7/2012-6352/92 md.)\n(1) Gizliliği ihlal eden.\n(2) İki.")).toEqual(["(1) (Değişik: 2/7/2012-6352/92 md.)\n(1) Gizliliği ihlal eden.", "(2) İki."]);
  });

  test.each([
    ["Bankalar Kanununun 22 nci maddesinin (2) ve (3) numaralı fıkralarında tanımlanan suç."],
    ["Ekli (1), (2) ve (3) sayılı listeler."],
    ["Eki (1) ve (2) SAYILI cetveller."],
    ["Aşağıdakiler:\na) (a) Bendinin (2) Numaralı Alt Bendi."],
    ["Bu bendin (2)\nnumaralı alt bendi uygulanır."],
    ["Başvuru iki (2) ay içinde, (2)’nci sırada yapılır."],
    ["Oran (2), tutar (1) ile (2) arasındadır."],
  ])("satır içindeki gönderme kesinliği düşürmez: %s", (soz) => {
    expect(fikralar(`MADDE 8 – (1) ${soz}\n(2) İki.`)).toEqual([`(1) ${soz}`, "(2) İki."]);
  });

  test("tırnakla alınan numarasız yeni metin fıkranındır, sonraki fıkra kesin kalır", () => {
    expect(fikralar("MADDE 27 – (1) 6 ncı maddeye aşağıdaki cümle eklenmiştir.\n“Birinci fıkra hükmü uygulanır.”\n(2) İki.")).toEqual(["(1) 6 ncı maddeye aşağıdaki cümle eklenmiştir.\n“Birinci fıkra hükmü uygulanır.”", "(2) İki."]);
    expect(fikralar("MADDE 27 – (1) 6 ncı maddeye aşağıdaki geçici madde eklenmiştir.")).toHaveLength(1);
    expect(fikralar("MADDE 27 – (1) “Kurul” ibaresi “Kurum” şeklinde değiştirilmiştir.\n(2) İki.")).toHaveLength(2);
  });

  test("maddeye ekli cetvelin notu numarasız fıkra sanılmaz (663 KHK m. 60)", () => {
    expect(fikralar("MADDE 60- (1) Bu Kanun Hükmünde Kararnameyi Bakanlar Kurulu yürütür.\n(II) SAYILI CETVEL\n(Değişik: 15/8/2017-KHK-694/194 md.)\nSÖZLEŞMELİ PERSONEL POZİSYON UNVAN VE SAYILARI")).toHaveLength(1);
  });

  test("bent içindeki numaralı gönderme fıkra açmaz", () => {
    expect(fikralar("MADDE 8 – (1) Bir.\n(2) (1) numaralı bent saklıdır.\n(3) – Üç.")).toHaveLength(3);
    expect(fikralar("MADDE 8 – (1) (a) bendinin (1) ve (2) numaralı alt bentleri saklıdır.\n(2) a) Bir.\nb) İki.")).toHaveLength(2);
  });
});

// Yönetmeliklerde dipnot imi köşeli değil, nota bitişik ayraçlı sayıdır: `(Ek:RG-1/2/2020-31000)(2)`.
describe("nota bitişik dipnot imi", () => {
  const EK = "(Ek:RG-1/2/2020-31000)";
  const MULGA = "(Mülga:RG-3/4/2021-31500)";

  test("başlığın, fıkranın ve bendin notundaki im fıkra numarası sanılmaz", () => {
    expect(fikralar(`MADDE 5 – ${EK}(2)\n(1) Bir.\n(2) İki.`)).toEqual(["(1) Bir.", "(2) İki."]);
    expect(fikralar(`MADDE 5/A- ${EK}(1)\n(1) Bir.\n(2) İki.`)).toEqual(["(1) Bir.", "(2) İki."]);
    expect(fikralar(`MADDE 5 – ${EK}(3) (1) Bir.\n(2) İki.`)).toEqual(["(1) Bir.", "(2) İki."]);
    expect(fikralar(`MADDE 5 – (1) ${EK}(2) Bir (Değişik ibare:RG-1/2/2020-31000)(2) Kurum:\na) ${EK}(2) Bent,(2)\nb) Bent.(2)\n(Ek cümle:RG-1/2/2020-31000)(2) Son cümle.(2)\n(2) İki.(3)`)).toHaveLength(2);
  });

  test("notları imli olan mülga fıkra ve bent hükümsüzdür", () => {
    expect(fikraBul(`MADDE 5 – (1) Bir.\n(2) ${EK}(1) ${MULGA}(3)`, 2)).toEqual({ tur: "var", metin: `(2) ${EK}(1) ${MULGA}(3)`, hukumsuz: true });
    expect(bentBul(`(1) a) Bir,\nb) ${EK}(2) ${MULGA}(4)\nuygulanır.`, "b")).toEqual({ tur: "var", metin: `b) ${EK}(2) ${MULGA}(4)`, hukumsuz: true });
    expect(bentBul(`(2) ${EK}(1) a) Bir,\nb) İki.`, "a")).toMatchObject({ tur: "var", hukumsuz: false });
  });

  test("ardında söz varsa numara mı im mi kesin değildir: tek numara oysa madde numarasızdır (197 m. 6, 5369 m. 6)", () => {
    expect(fikralar(`MADDE 5 – ${EK}(1) Kurum karar verir.\nBakanlık denetler.`)).toBe("maddenin fıkraları numaralı değil");
    expect(fikralar("MADDE 6- Birinci.\n(Ek fıkra: 21/3/2018-7103/19 md.)(1) İkinci.")).toBe("maddenin fıkraları numaralı değil");
    expect(fikralar(`MADDE 5 – (1) Bir.\n${EK}(2) Kurum karar verir.`)).toBe("(2) numarası dipnot imi de olabilir");
    expect(fikralar(`MADDE 5 – ${EK}(1) Bir.\n(2) İki.`)).toEqual([`(1) Bir.`, "(2) İki."]);
  });

  test("satır içinde kalmış fıkranın kuşkusu im yüzünden kalkmaz", () => {
    for (const soz of ["yapılır.(2) Kurum karar verir.", "yapılır.(2)\nKurum karar verir.", `yapılır. ${EK} (2) Kurum karar verir.`]) expect(fikralar(`MADDE 5 – (1) Başvuru ${soz}`)).toBe("(2) numarası satır içinde geçiyor");
  });
});

describe("fikraDizini: kuşkuda hiçbir fıkra kesin değildir", () => {
  test.each([
    ["numarasız madde (6098, 213)", "MADDE 344 - Birinci paragraf.\nİkinci paragraf.", "maddenin fıkraları numaralı değil"],
    ["(1)'siz ilk fıkra", "MADDE 5 – Aşağıdakiler yapılır:\n(1) Bir.\n(2) İki.", "ilk fıkra (1) ile başlamıyor"],
    ["ilk numara (2)", "MADDE 5 – (2) İki.\n(3) Üç.", "ilk fıkra (1) ile başlamıyor"],
    ["bent içinde satır başında (1)", "MADDE 5 – (1) Bir:\na) Şunlar:\n(1) Alt bir.\n(2) Alt iki.\n(2) İki.", "fıkra numaraları sırayla gitmiyor"],
    ["bentle aynı satırda başlayan liste", "MADDE 5 – (1) Bir:\na) (1) Alt bir.\n(2) Alt iki.", "fıkranın içinde (1) diye başlayan bir liste var"],
    ["iki noktadan sonra başlayan liste", "MADDE 5 – (1) Şunlar: (1) Alt bir.\n(2) Alt iki.", "fıkranın içinde (1) diye başlayan bir liste var"],
    ["alıntının içinde satır başı", "MADDE 5 – (1) Aşağıdaki şekilde değiştirilmiştir.\n“MADDE 7 – (1) Yeni bir.\n(2) Yeni iki.”", "numaralı bir satır tırnak içinde"],
    ["düz tırnaklı alıntı", 'MADDE 5 – (1) Eklenmiştir.\n"(5) Yeni beş.\n(2) Yeni iki."', "numaralı bir satır tırnak içinde"],
    ["atlanan numara", "MADDE 5 – (1) Bir.\n(3) Üç.", "fıkra numaraları sırayla gitmiyor: (1) numaradan sonra (3) geliyor"],
    ["numarasız eklenmiş fıkra", "MADDE 5 – (1) Bir.\n(2) İki.\n(Ek fıkra: 1/1/2020-7000/1 md.) Numarasız.", "numarasız eklenmiş ya da kaldırılmış bir fıkra var"],
    ["numarası silinmiş mülga fıkra", "MADDE 5 – (1) Bir.\n(Mülga ikinci fıkra: 1/1/2020-7000/1 md.)", "numarasız eklenmiş ya da kaldırılmış bir fıkra var"],
    ["satır sonunda bölünmüş gönderme", "MADDE 5 – (1) Bu Kanunun 7 nci maddesinin\n(2) numaralı fıkrası uygulanır.", "(2) numarası bir göndermenin ya da ekli listenin olabilir"],
    ["ekli liste", "MADDE 14- (1) Bu Kanunu Cumhurbaşkanı yürütür.\n(2) SAYILI LİSTE\nKadro", "(2) numarası bir göndermenin ya da ekli listenin olabilir"],
    ["tarifeyi anan ilk söz (492 m. 28)", "Madde 28 – (1) sayılı tarifede yazılı harçlar ödenir.", "(1) numarası bir göndermenin ya da ekli listenin olabilir"],
    ["fıkra aralığı (6698 m. 30)", "MADDE 30- (1) Bir.\n(2) ila (5) - (5237 sayılı Kanun ile ilgili olup yerine işlenmiştir.)", "(2) numarası bir göndermenin ya da ekli listenin olabilir"],
    ["virgülle süren liste (5668 m. 12)", "MADDE 12 – (1) Bir sayılı Kanun,\n(2) İki sayılı Kanun,", "(2) numarasından önceki satır virgülle bitiyor"],
    ["satır içinde kalmış fıkra (6100 m. 133)", "MADDE 133- (1) Dilekçeyle açılır.(2) Süresinden sonra ayrılır.", "(2) numarası satır içinde geçiyor"],
    ["ayracı eksik numara (4207 m. 5)", "MADDE 5 – (1) Bir.\n2) İki.", "(2) numarası başka biçimde yazılmış olabilir"],
    ...[
      ["ardında rakam", "yapılır. (2) 30 gün içinde sonuçlandırılır."],
      ["ardında tırnak", "yapılır. (2) “Kurum” ibaresi Bakanlığı anlatır."],
      ["önünde değişiklik notu", "yapılır. (Ek ibare: 1/2/2020-7000/1 md.) (2) Kurum karar verir."],
      ["önünde nokta yok", "yapılır (2) Kurum karar verir."],
      ["önünde dipnot sayısı", "yapılır.(1) (2) Kurum karar verir."],
      ["küçük harfle başlayan söz", "yapılır. (2) e-Devlet üzerinden sonuçlandırılır."],
      ["harfli bent", "yapılır. (2) a) Kurum karar verir."],
      ["Madde diye başlayan söz", "yapılır. (2) Madde kapsamındakiler sayılır."],
      ["Sayısal diye başlayan söz", "yapılır. (2) Sayısal veriler saklanır."],
      ["fıkranın sonunda", "yapılır. (2)"],
      ["alt satırda", "yapılır:\na) Bir.\nb) İki. (2) 30 gün içinde sonuçlandırılır."],
    ].map(([ad, soz]) => [`satır içinde kalmış fıkra, ${ad}`, `MADDE 5 – (1) Başvuru ${soz}`, "(2) numarası satır içinde geçiyor"]),
    ...["(2) – (4)", "(2)-(4)", "(2) — (4)", "(2)/(3)/(4)", "(2) … (4)", "(2) ilâ (4)", "(2), (3) ve (4)"].map((aralik) => [`toplu mülga satırı ${aralik}`, `MADDE 5 – (1) Bir.\n${aralik} (Mülga: 1/2/2020-7000/1 md.)`, /il|ve/u.test(aralik) ? "(2) numarası bir göndermenin" : "(2) ile başlayan satır birden çok fıkranın"]),
    ["başlık satırında toplu mülga", "MADDE 5 – (1) – (3) (Mülga: 1/2/2020-7000/1 md.)\n(4) Dört.", "(1) ile başlayan satır birden çok fıkranın"],
    ["tek satırda toplanmış mülga fıkralar", "MADDE 5 – (1) Bir.\n(2) (3) (4) (Mülga: 1/2/2020-7000/1 md.)", "(3) numarası satır içinde geçiyor"],
    ["«fıkra» demeyen numarasız ek", "MADDE 5 – (1) Bir.\n(Ek: 1/2/2020-7000/1 md.) Kurum ayrıca karar verir.", "numarasız eklenmiş ya da kaldırılmış bir fıkra var"],
    ["numarasız ek, notu ayrı satırda", "MADDE 5 – (1) Bir.\n(Ek: 1/2/2020-7000/1 md.)\nKurum ayrıca karar verir.", "numarasız eklenmiş ya da kaldırılmış bir fıkra var"],
    ["bent göndermesiyle başlayan numarasız ek fıkra", "MADDE 5 – (1) Bir.\n(Ek fıkra: 1/2/2020-7000/1 md.) (a) ve (b) bentleri saklıdır.", "numarasız eklenmiş ya da kaldırılmış bir fıkra var"],
    ...[
      ["iki kesme imi", "değiştirilmiştir.\n''Madde 7 – (1) Yeni bir.\n(2) Yeni iki.''"],
      ["iki eğri kesme", "değiştirilmiştir:\n‘‘Madde 7 – (1) Yeni bir.\n(2) Yeni iki.’’"],
      ["tek eğri kesme", "değiştirilmiştir.[2]\n‘(2) Yeni iki.’"],
      ["kapayanla açılan", "değiştirilmiştir.\n”Yeni bir.\n(2) Yeni iki.”"],
      ["tırnaksız", "değiştirilmiştir.\n(2) Yeni iki."],
      ["tırnaksız, numarasız başlayan", "değiştirilmiştir.\nYeni bir.\n(2) Yeni iki."],
      ["düzgün tırnaklı (6358 m. 20)", "değiştirilmiştir.\n“(3) Yeni üç.”"],
      ["aynı satırda", "değiştirilmiştir: ''(5) Yeni beş.''\n(2) Yeni iki."],
      ["süren cümlede", "değiştirilmiş ve diğer fıkralar buna göre teselsül ettirilmiştir.\n''(2) Yeni iki.''"],
      ["bendin içinde", "değiştirilmiştir;\na) 7 nci maddeye aşağıdaki fıkra eklenmiştir.\n''(2) Yeni iki.''"],
    ].map(([ad, soz]) => [`haber verilen yeni metin, ${ad}`, `MADDE 5 – (1) 213 sayılı Kanunun 7 nci maddesi aşağıdaki şekilde ${soz}`, "fıkra yeni bir madde ya da fıkra metni haber veriyor"]),
    ["yeniden düzenlenen madde", "MADDE 5 – (1) 7 nci madde başlığıyla birlikte aşağıdaki şekilde yeniden düzenlenmiştir.\nYeni.\n(2) Yeni iki.", "fıkra yeni bir madde ya da fıkra metni haber veriyor"],
    ["ortak başlık", "Madde 6 ilâ 11 – (Mülga: 1/1/2020-7000/1 md.)", "metin birden çok maddenin ortak başlığını taşıyor"],
    ["ikinci başlık", "MADDE 5 – (1) Bir.\nMADDE 6 – (1) Altı.", "metinde birden çok madde başlığı var"],
    ["başlıksız metin", "(1) Bir.\n(2) İki.", "maddenin başlığı metinde bulunamadı"],
  ])("%s", (_ad, madde, neden) => {
    const s = fikralar(madde);
    expect(typeof s === "string" ? s : `KESİN SAYILDI: ${s.join(" | ")}`).toContain(neden);
  });

  test("alt bentler numaralıysa (`1)`, `2)`) sıradaki fıkranın bozuk yazımı sanılmaz", () => {
    expect(fikralar("MADDE 5 – (1) Bir:\na) Şunlar:\n1) Alt bir,\n2) Alt iki.\n(2) İki.")).toHaveLength(2);
  });

  // `l` hem 1'in yerine (`4l7`) hem harf eki olarak okunursa her numara iki türlü eşleşir: süre yineleme başına ikiye katlanır (2026-12-28, güvenlik taraması).
  test.each([
    ["tire", "5l-"],
    ["virgül", "5l, "],
    ["ve", "5l ve "],
    ["ilâ", "5l ilâ "],
    ["eğik çizgili harf", "5l/l-"],
    ["dipnot imi", "5l[1][2]-"],
    ["dipnot imi, boşluklu", "5l [1] [2] - "],
    ["yalnız l", "l-"],
  ])("süre: ortak başlığa benzeyen numara dizisi üstel sürmez (%s)", (_ad, oge) => {
    const bas = performance.now();
    for (const n of [24, 40, 50_000]) for (const son of ["x", "(", " ("]) fikraBul(`MADDE ${oge.repeat(n)}${son}`, 1);
    expect(performance.now() - bas).toBeLessThan(1_000);
  });

  test("ortak başlık: ölçülen en uzun dizi (11 numara) ve l ile yazılmış numara tanınır", () => {
    expect(fikralar("MADDE 36-37-38-39-40-41-42-43-44-45-46- (5237 sayılı Kanun ile ilgili olup yerine işlenmiştir.)")).toBe("metin birden çok maddenin ortak başlığını taşıyor");
    expect(fikralar("Madde 4l6, 4l7 – (Mülga: 1/1/2020-7000/1 md.)")).toBe("metin birden çok maddenin ortak başlığını taşıyor");
    expect(fikralar("MADDE l/A- (1) Bir.\n(2) İki.")).toEqual(["(1) Bir.", "(2) İki."]);
    expect(fikralar("MADDE 464\u00ad- (1) Bir.")).toEqual(["(1) Bir."]); // canlı TBK: yumuşak tire
    expect(fikralar("MADDE 5 – (1) Bir.\nMadde listesi ektedir.")).toEqual(["(1) Bir.\nMadde listesi ektedir."]);
  });

  test("süre: uzun ve düşmanca girdide iş doğrusaldır", () => {
    const n = 200_000;
    const girdiler = [
      `MADDE 5 – (1) ${" ".repeat(n)}x`,
      `MADDE 5-6${" ".repeat(n)}x`,
      `MADDE${" ".repeat(n)}5 -${" ".repeat(n)}(1) x`,
      `${"Ek ".repeat(n / 3)}MADDE 5 – (1) x`,
      `MADDE 5 – (1) ${`.(2)${" ".repeat(50)}`.repeat(n / 50)}x`,
      `MADDE 5 – (1) a\n${"MADDE ".repeat(n / 6)}`,
      "MADDE 5 – (1) a.\n".concat("(1) b.\n".repeat(n / 7)),
      `MADDE 5 – (1) a.\n${"(Ek ".repeat(n / 4)}`,
      `MADDE 5 – (1) a.\n${"(…)".repeat(n / 3)}x`,
      `MADDE 5 – (1) ${". ".repeat(n / 2)}(2`,
      `MADDE 5 – ${Array.from({ length: 99 }, (_, i) => `(${i + 1}) Söz ${"“".repeat(500)}`).join("\n")}`,
      `MADDE 5 – (1) Bir:\n${"a) x\n".repeat(n / 5)}`,
      `MADDE 5 – (1) z) x\n${"aa) x\n".repeat(n / 6)}`,
      `MADDE 5 – (1) ${"a".repeat(n)})`,
      `MADDE 5 – (1) x\n(2) ${"–".repeat(n)}(4)`,
      `MADDE 5 – (1) ${"iki (2) yıl ".repeat(n / 12)}`,
      `MADDE 5 – (1) ${"(2), ".repeat(n / 5)}`,
      `MADDE 5 – (1) x${" ".repeat(n)}(2)${" ".repeat(n)}numaralı`,
      `MADDE 5 – (1) ${"aşağıdaki ".repeat(n / 10)}`,
      `MADDE 5 – (1) ${"aşağıdaki fıkra eklenmiştir. ".repeat(n / 29)}`,
      `MADDE 5 – (1) ${"aşağıdaki fıkra eklenmiştir.\n“Yeni.”\n".repeat(n / 37)}`,
      `MADDE 5 – (1) aşağıdaki fıkra eklenmiştir.${" ".repeat(n)}x`,
      `MADDE 5 – (1) aşağıdaki fıkra eklenmiştir.\n${"'".repeat(n)}`,
      `MADDE 5 – (1) Bir:\na) x${",[1]".repeat(n / 4)}\nolur.`,
      `MADDE 5 – (1) Bir:\na) x,${"(1)".repeat(n / 3)}\nolur.`,
      `MADDE 5 – (1) Bir:\na) ${"(Mülga: 1) ".repeat(n / 11)}\nolur.`,
      `MADDE 5 – (1) Bir:\na) ${"(Mülga ".repeat(n / 7)}\nolur.`,
      `MADDE 5 – (1) ${"(a), ".repeat(n / 5)}`,
      `MADDE 5 – (1) ${"(Ek: 1)(2)".repeat(n / 10)}x`,
      `MADDE 5 – ${"(Ek: 1)(2)".repeat(n / 10)}x`,
      `MADDE 5 – (1) x${"(Ek: 1) (2)".repeat(n / 11)}`,
      `MADDE 5 – (1) ${"(Ek ibare:".repeat(n / 10)}`,
      `MADDE 5 – (1) ${"İptal: (".repeat(n / 8)}`,
      `MADDE 5 – (1) ${"İptal: (x) ".repeat(n / 11)}`,
    ];
    const bas = performance.now();
    for (const g of girdiler) {
      fikraBul(g, 2);
      bentBul(g, "b");
      bentBul(g, "aa");
      bentBul(g.replace("MADDE 5 – ", ""), "a");
    }
    expect(performance.now() - bas).toBeLessThan(4_000);
  });
});

describe("fikraBul", () => {
  test("numaralı maddede olmayan fıkra «yok»tur, son fıkra söylenir; numarasızda sıradaki paragraf yalnız adaydır", () => {
    expect(fikraBul("MADDE 5 – (1) Bir.\n(2) İki.", 3)).toEqual({ tur: "yok", son: 2 });
    expect(fikraBul("MADDE 344 - Birinci:\na) bent\ndevamı.\n(Ek fıkra: 1/1/2020-7000/1 md.) İkinci.", 2)).toEqual({
      tur: "belirsiz",
      neden: "maddenin fıkraları numaralı değil",
      aday: "(Ek fıkra: 1/1/2020-7000/1 md.) İkinci.",
      paragraf: 2,
    });
    expect(fikraBul("MADDE 344 - Tek.", 2)).toMatchObject({ tur: "belirsiz", aday: null, paragraf: 1 });
  });

  test("sıra bozuksa o numarayla başlayan tek bölüm adaydır; numara yineleniyorsa aday yoktur", () => {
    expect(fikraBul("MADDE 5 – (1) Bir.\n(3) Üç.", 3)).toMatchObject({ tur: "belirsiz", aday: "(3) Üç.", paragraf: null });
    expect(fikraBul("MADDE 5 – (1) Bir:\na) Şunlar:\n(1) Alt.\n(2) Alt iki.\n(2) İki.", 2)).toMatchObject({ tur: "belirsiz", aday: null });
  });
});

describe("bentBul", () => {
  const FIKRA = "(1) Kişi;\na) Bir,\nb) (Mülga: 1/1/2020-7000/1 md.)\nc) Üç:\n1) alt,\n2) alt iki,\nç) Dört,\nyoksun bırakılır.";

  test("bent, alt bentleriyle döner; bentlerin ardından süren cümle son bendin değildir", () => {
    expect(bentBul(FIKRA, "a")).toEqual({ tur: "var", metin: "a) Bir,", hukumsuz: false });
    expect(bentBul(FIKRA, "b")).toMatchObject({ tur: "var", hukumsuz: true });
    expect(bentBul("(4) (Değişik: 27/3/2015-6638/11 md.) a) Bir,\nb) İki.", "b")).toMatchObject({ tur: "var", metin: "b) İki." });
  });

  test("mülga ya da iptal edilmiş son bende fıkranın kapanış cümlesi eklenmez (5237 m. 142/1-f, 5549 m. 25/2-e, 5651 m. 6/1-d, 6102 m. 562/13-b)", () => {
    for (const not of ["(Mülga: 2/7/2012-6352/82 md.)", "(Ek: 6/2/2014-6518/89 md.) (İptal: Anayasa Mahkemesinin 8/12/2015 tarihli ve E.: 2014/87, K.: 2015/112 sayılı Kararı ile.)", "(İptal bent: Anayasa Mahkemesinin 18/1/2024 Tarihli Kararı ile.)", "(Mülga:RG-19/6/2019-30806-CK-39/1 md.)[7]"])
      for (const kapanis of ["İşlenmesi hâlinde, üç yıldan yedi yıla kadar hapis cezasına hükmolunur.", "yükümlüdür."])
        expect(bentBul(`(1) Suçun;\na) Bir,\nb) ${not}\n${kapanis}\nSon söz.`, "b")).toEqual({ tur: "var", metin: `b) ${not}`, hukumsuz: true });
    expect(bentBul("(1) a) (Mülga: 1/1/2020-7000/1 md.)\nb) İki.", "a")).toMatchObject({ tur: "var", hukumsuz: true });
  });

  test("virgülle biten son bendin ardından gelen cümle fıkranındır: büyük harfle de, dipnot iminin ardında da (5271 m. 170/3, 5275 m. 107/3)", () => {
    expect(bentBul("(3) Şunlar:\na) Bir,\nb) Tutuklama tarihleri ile bunların süreleri,\nGösterilir.\nEk cümle.", "b")).toEqual({ tur: "var", metin: "b) Tutuklama tarihleri ile bunların süreleri,", hukumsuz: false });
    expect(bentBul("(3) Şunlar:\na) Bir,\nb) İki,[49]\ngerekir.", "b")).toEqual({ tur: "var", metin: "b) İki,[49]", hukumsuz: false });
    expect(bentBul("(3) Şunlar:\na) Bir,\nb) İki,(3)\ngerekir.", "b")).toEqual({ tur: "var", metin: "b) İki,(3)", hukumsuz: false });
  });

  test("ardındaki sözün bendin mi fıkranın mı olduğu kesin değilse söz ayrılmaz, kesin olmadığı söylenir", () => {
    for (const [son, ardi] of [
      ["b) Üst sınır içinde olması.", "Bu fıkraya aykırı hareket edenler cezalandırılır."], // 5564 m. 5/4: fıkranın
      ["b) Oran %100 olarak uygulanır.", "Bu indirim beyannamenin verilmesi hâlinde uygulanır."], // 5520 m. 10/1-j: bendin
      ["b) İki;\n1) alt,\n2) alt iki,", "olur."],
      ["b) (Değişik: 1/1/2020-7000/1 md.)", "Kurumca belirlenenler."],
      ["b) Resmî yazıların alınmasından", "sonra kaydedilir."],
      ["b) İki.", "(Değişik son cümle: 1/1/2020-7000/1 md.) (a) ve (b) bentleri saklıdır."], // 5490 m. 7/1
    ] as const)
      expect(bentBul(`(2) a) Bir.\n${son}\n${ardi}`, "b")).toEqual({ tur: "var", metin: `${son}\n${ardi}`, hukumsuz: false, sonuKesinDegil: true });
  });

  test("arada kalan bendin alt satırları bendindir", () => {
    expect(bentBul("(2) a) Şunlar:\n1) alt,\n2) alt iki,\nolur.\nb) İki.", "a")).toEqual({ tur: "var", metin: "(2) a) Şunlar:\n1) alt,\n2) alt iki,\nolur.", hukumsuz: false });
  });

  test.each([
    ["6102 m. 245/2", "(2) (a), (b) ve (c) bentleri gereğince ortağın dava hakkı yoktur."],
    ["5543 m. 38/2", "(2) (a), (b), (c) ve (d) bentlerinde belirtilen arsalar tahsis edildikten sonra; (ç), (e), (f) bentlerinde belirtilenler kullanılır."],
    ["7464 m. 4/3", "(3) (e) bendi hariç olmak üzere yaptırımlar uygulanır."],
    ["ve", "(2) (a) ve (b) bentleri saklıdır."],
    ["ilâ", "(2) (a) ilâ (c) bentleri saklıdır."],
    ["alt bent", "(2) (a) alt bendi saklıdır."],
    ["başka söz", "(2) (a) grubu belgeler verilir."],
    ["ayracı tek", "(2) a) ve b) bentleri saklıdır."],
    ["notun ardında", "(2) (Değişik: 1/1/2020-7000/1 md.) (a) ve (b) bentleri saklıdır."],
  ])("göndermeyle başlayan fıkranın harfli bendi yoktur (%s)", (_ad, fikra) => {
    expect(bentBul(fikra, "a")).toEqual({ tur: "yok", son: null });
  });

  test("göndermeyle başlayan fıkranın gerçek bentleri ayrılır", () => {
    expect(bentBul("(2) (a) bendindeki hâller şunlardır:\na) Bir,\nb) İki.", "a")).toMatchObject({ tur: "var", metin: "a) Bir," });
    expect(bentBul("(2) (a) Bir,\n(b) İki.", "a")).toMatchObject({ tur: "var", metin: "(2) (a) Bir," });
    expect(bentBul("(2) a) kamu idareleri,\nb) Bent kapakları.", "b")).toMatchObject({ tur: "var" });
    expect(bentBul("(1) a) Emre,\nb) Nama,\nc) Veya hamile", "c")).toMatchObject({ tur: "var" }); // 6102 m. 785
  });

  // Tohumda 11 tanım maddesi böyle sürüyor (6446 m. 3: `z`, `aa` … `zz`, `aaa` … `fff`); 12 fıkrada ise `aa)` bir bendin alt ögesi (7020 m. 3/3).
  describe("z bendinden sonra gelen iki ve üç harfli bentler", () => {
    const HARFLER = [..."abcçdefgğhıijklmnoöprsştuüvyz"];
    const TANIM = (...katlar: number[]): string => `(1) Bu Kanunda geçen;\n${katlar.flatMap((kat) => HARFLER.map((h) => `${h.repeat(kat)}) Tanım ${h.repeat(kat)},`)).join("\n")}\nifade eder.`;

    test("her biri ayrı benttir; z yalnız kendi metnini verir, kapanış cümlesi sonuncusuna eklenmez", () => {
      const fikra = TANIM(1, 2, 3);
      for (const bent of ["b", "z", "aa", "bb", "hh", "zz", "aaa", "eee"]) expect(bentBul(fikra, bent)).toEqual({ tur: "var", metin: `${bent}) Tanım ${bent},`, hukumsuz: false });
      expect(bentBul(TANIM(1, 2, 3), "zzz")).toEqual({ tur: "var", metin: "zzz) Tanım zzz,", hukumsuz: false });
      expect(bentBul("(1) Bir:\n" + TANIM(1).split("\n").slice(1, -1).join("\n") + "\naa) (Mülga: 1/1/2020-7000/1 md.)\nifade eder.", "aa")).toMatchObject({ tur: "var", hukumsuz: true });
    });

    test("adres çç ile cc'yi ayırmaz; olmayan bent «yok»tur, son bent söylenir", () => {
      expect(bentBul(TANIM(1, 2), "cc")).toMatchObject({ tur: "belirsiz", neden: "adres (cc) ile (çç) bentlerini ayırmaz" });
      expect(bentBul(TANIM(1, 2), "aaa")).toEqual({ tur: "yok", son: "zz" });
      expect(bentBul(TANIM(1), "aa")).toEqual({ tur: "yok", son: "z" });
      expect(bentBul("(1) a) Bir,\nb) İki.", "aa")).toEqual({ tur: "yok", son: "b" });
    });

    test("tanınmayan düzende hiçbir bent kesin değildir", () => {
      const z = TANIM(1).split("\n").slice(0, -1).join("\n");
      for (const [kuyruk, neden] of [
        ["aa) Bir,\nab) İki,\nac) Üç.", "bent harfleri sırayla gitmiyor"],
        ["bb) Bir,\ncc) İki.", "bent harfleri sırayla gitmiyor"],
        ["aa) Bir,\nbb) İki,\ndd) Dört,\nff) Altı.", "bent harfleri sırayla gitmiyor"],
        ["aa) Bir,\naaa) İki.", "bent harfleri sırayla gitmiyor"],
        ["a) Bir,\nb) İki.", "bent harfleri sırayla gitmiyor"],
      ])
        for (const bent of ["z", "aa", "ab"]) expect(bentBul(`${z}\n${kuyruk}`, bent), kuyruk).toMatchObject({ tur: "belirsiz", neden });
      expect(bentBul(`${z.slice(0, -1)}:\naa) Bir,\nbb) İki.`, "z")).toMatchObject({ tur: "belirsiz", neden: "(aa) z bendinin alt bendi de olabilir" });
    });

    test("z'den önce aa) bir bendin alt ögesidir: bendin metninde kalır, adresine «yok» denmez (7020 m. 3/3, 7256 m. 1/1)", () => {
      const fikra = "(3) a) Şunlar:\naa) alt bir,\nbb) alt iki,\nolan alacaklar.\nb) İki.";
      expect(bentBul(fikra, "a")).toEqual({ tur: "var", metin: "(3) a) Şunlar:\naa) alt bir,\nbb) alt iki,\nolan alacaklar.", hukumsuz: false });
      expect(bentBul(fikra, "aa")).toEqual({ tur: "belirsiz", neden: "(aa) başka bir bendin alt bendi, alt bentler ayrılmaz", aday: null, paragraf: null });
      expect(bentBul(fikra, "cc")).toEqual({ tur: "yok", son: "b" });
    });

    test("çok harfli gönderme bent değildir", () => {
      expect(bentBul(`${TANIM(1, 2)}\n(aa) ve (bb) bentleri saklıdır.`, "aa")).toMatchObject({ tur: "var", metin: "aa) Tanım aa," });
      expect(bentBul("(2) (aa) ve (bb) bentleri saklıdır.", "aa")).toEqual({ tur: "yok", son: null });
    });

    test("nottaki bent, maddenin öbür bentlerini taşımaz (6446 m. 3/1-z)", () => {
      const madde = `MADDE 3 – ${TANIM(1, 2)}\n(2) İki.`;
      expect(fikraNotu(madde, { madde: "3", fikra: 1, bent: "z" })).toEqual({ uyari: null, not: "fıkra 1, bent z: «z) Tanım z,»" });
      expect(fikraNotu(madde, { madde: "3", fikra: 1, bent: "aa" })).toEqual({ uyari: null, not: "fıkra 1, bent aa: «aa) Tanım aa,»" });
    });
  });

  test("adres ç ile c'yi ayırmaz: ikisi de varsa kesin değildir, ikisinin de metni verilir; alt bent ayrılmaz, üst bendi adaydır", () => {
    expect(bentBul(FIKRA, "c")).toEqual({ tur: "belirsiz", neden: "adres (c) ile (ç) bentlerini ayırmaz", aday: null, adaylar: ["c) Üç:\n1) alt,\n2) alt iki,", "ç) Dört,"], paragraf: null });
    expect(bentBul("(1) a) Bir,\nb) İki,\nc) Üç.", "c")).toMatchObject({ tur: "var", metin: "c) Üç." });
    expect(bentBul(FIKRA, "a-1")).toMatchObject({ tur: "belirsiz", neden: "alt bentler ayrılmaz", aday: "a) Bir," });
  });

  test("Türkçe harfle istenen bent kesindir: ç, c değildir; ı, i değildir", () => {
    expect(bentBul(FIKRA, "ç")).toEqual({ tur: "var", metin: "ç) Dört,", hukumsuz: false });
    const uzun = `(1) Şunlar:\n${[..."abcçdefgğhıi"].map((h) => `${h}) Tanım ${h},`).join("\n")}\nsayılır.`;
    for (const h of "çğı") expect(bentBul(uzun, h)).toEqual({ tur: "var", metin: `${h}) Tanım ${h},`, hukumsuz: false });
    expect(bentBul(uzun, "i")).toMatchObject({ tur: "belirsiz", adaylar: ["ı) Tanım ı,", "i) Tanım i,"] });
    expect(bentBul("(1) a) Bir,\nb) İki,\nc) Üç,\nd) Dört.", "ç")).toEqual({ tur: "yok", son: "d" }); // eski kanunlar ç'yi atlar
  });

  // 5275 m. 25, 39, 44, 46, 51 ve 5271 m. 286: son bent (ı). `b-i` onun katlanmış adresi de olabilir.
  test("adresteki i tek başına (ı) bendine uyuyorsa bendin harfi söylenir; harf aynıysa ya da Türkçe harfle sorulmuşsa söylenmez", () => {
    const fikra = `(1) Şunlar:\n${[..."abcçdefgğhı"].map((h) => `${h}) Tanım ${h},`).join("\n")}`;
    expect(bentBul(fikra, "i")).toEqual({ tur: "var", metin: "ı) Tanım ı,", hukumsuz: false, harf: "ı" });
    expect(bentBul(fikra, "ı")).toEqual({ tur: "var", metin: "ı) Tanım ı,", hukumsuz: false });
    expect(bentBul(fikra, "h")).toEqual({ tur: "var", metin: "h) Tanım h,", hukumsuz: false });
    expect(bentBul(`(1) Şunlar:\n${[..."abcdefghi"].map((h) => `${h}) Tanım ${h},`).join("\n")}`, "i")).toEqual({ tur: "var", metin: "i) Tanım i,", hukumsuz: false });
  });

  // CBK 1 m. 37: bentler tek satırda, aralarında noktalama yok.
  test.each([
    ["noktalamasız (CBK 1 m. 37)", "(1) Kurumlar şunlardır.[29]\na) Devlet Arşivleri Başkanlığı b) Devlet Denetleme Kurulu c) Diyanet İşleri Başkanlığı ç) (Mülga: RG-15/7/2018-30479 - CK-4/799 md.) d) İletişim Başkanlığı"],
    ["tek ayraçlı, fıkranın satırında", "(1) a) Arşiv Başkanlığı b) Denetleme Kurulu"],
    ["çift ayraçlı", "(1) Kurul; (a) karar verir, (b) denetler."],
    ["çift ayraçlı, büyük harfle", "(1) Kurul: (a) Karar verir. (b) Denetler."],
    ["son bendin içinde", "(1) Şunlar:\na) Karar verir, (b) denetler."],
  ])("satır içinde yazılmış bende «yok» denmez: %s", (_ad, fikra) => {
    for (const bent of ["a", "b", "ç", "f"]) expect(bentBul(fikra, bent), bent).toMatchObject({ tur: "belirsiz", neden: "bentler satır içinde yazılmış" });
  });

  test("satır içindeki bent göndermesi kesinliği düşürmez", () => {
    for (const soz of ["5 inci maddenin (a) bendi", "birinci fıkranın (a), (b) ve (c) bentleri", "aynı fıkranın; (a) ve (b) bentleri", "(ek a) Kurumu", "1 inci maddenin (a) fıkrası"]) expect(bentBul(`(2) Kurum ${soz} uyarınca karar verir.`, "a"), soz).toEqual({ tur: "yok", son: null });
    expect(bentBul("(2) Şunlar:\na) Bir, (b) bendi hariç,\nb) İki (c) grubu.", "b")).toMatchObject({ tur: "var", metin: "b) İki (c) grubu." });
    expect(bentBul("(2) Şunlar:\na) Bir, (b) hariç,\nb) İki.", "a")).toMatchObject({ tur: "var", metin: "a) Bir, (b) hariç," }); // b) satır başında duruyor: önceki söz göndermedir
  });

  test("bir cümlesi kaldırılan son bendin kalan cümlesi kesilmez", () => {
    for (const not of ["(Mülga birinci cümle: 1/1/2020-7000/1 md.)", "(İptal ikinci cümle: Anayasa Mahkemesinin 11/6/2009 tarihli Kararı ile.)", "(Mülga ibare: 1/1/2020-7000/1 md.)"])
      expect(bentBul(`(1) a) Bir,\nb) ${not}\nİkinci cümle hükmü sürer.`, "b")).toEqual({ tur: "var", metin: `b) ${not}\nİkinci cümle hükmü sürer.`, hukumsuz: false, sonuKesinDegil: true });
    expect(bentBul("(1) a) Bir,\nb) (Mülga bent: 1/1/2020-7000/1 md.)\nuygulanır.", "b")).toEqual({ tur: "var", metin: "b) (Mülga bent: 1/1/2020-7000/1 md.)", hukumsuz: true });
  });

  test("«fıkra», «bent» sözcüğüyle başlayan bent gönderme sanılmaz", () => {
    const fikra = "(1) Taslakta;\na) madde metni,\nb) fıkra metni,\nc) bent metni,\nd) bendin gerekçesi\nbulunur.";
    for (const [harf, soz] of [["b", "b) fıkra metni,"], ["c", "c) bent metni,"], ["d", "d) bendin gerekçesi"]] as const) expect(bentBul(fikra, harf)).toMatchObject({ tur: "var", metin: expect.stringContaining(soz) });
    expect(bentBul("(2) a) bendi ile b) fıkrası saklıdır.", "a")).toEqual({ tur: "yok", son: null });
  });

  test("olmayan bent «yok»tur; harfler sırayla gitmiyorsa, bentler satır içindeyse ya da büyük harfliyse söylenmez", () => {
    expect(bentBul(FIKRA, "f")).toEqual({ tur: "yok", son: "ç" });
    expect(bentBul("(1) Bentsiz fıkra.", "a")).toEqual({ tur: "yok", son: null });
    expect(bentBul("(1) Bir:\nb) İki,\nc) Üç.", "a")).toMatchObject({ tur: "belirsiz", neden: "bent harfleri sırayla gitmiyor" });
    expect(bentBul("(1) Bir:\na) x\nb) y\nd) z", "d")).toMatchObject({ tur: "belirsiz", neden: "bent harfleri sırayla gitmiyor" });
    expect(bentBul("(1) Bir:\na) x\nb) y\nc) z\nd) t", "d")).toMatchObject({ tur: "var" }); // eski kanunlar ç'yi atlar
    expect(bentBul("(1) Karşı dava için;a) Bir,b) İki.", "b")).toMatchObject({ tur: "belirsiz", neden: "bentler satır içinde yazılmış" });
    expect(bentBul("(1) Bir:\nA) x\nB) y", "a")).toMatchObject({ tur: "belirsiz", neden: "fıkranın ögeleri küçük harfli bent değil" });
  });
});

// Yerel tohumda dokuz maddede kadro cetveli, listesi ya da tarifesi son fıkranın ardında duruyor (CBK 1 geçici m. 1: 10.418 karakter).
describe("son fıkranın ardındaki cetvel", () => {
  test.each([
    "(I) SAYILI CETVEL\n(Ek:RG-21/11/2025-33084-CK-190/2 md.)\nSIRA NO\nBÖLGE MÜDÜRLÜĞÜ",
    "(I) Sayılı Liste\n(Değişik: RG-15/7/2018-30479 - CK-4/799 md.)\nA) Merkez Enstitüleri\n1. Ankara\n(II) SAYILI LİSTE\n1. Adana",
    "EK LİSTE\nBölge Birimleri\nTR1 : İstanbul",
    "(Ι) SAYILI TARİFE CETVELİ\n(Mülga:RG-15/6/2022-31867-C.K-105/2 md.)", // Yunan harfi
    "(I) SAYILI CETVEL BAŞKANLIĞA BAĞLI MÜDÜRLÜKLER\nİL ADI",
    "(I) SAYILI CETVEL",
  ])("fıkranın metni sayılmaz, ardında durduğu söylenir: %s", (cetvel) => {
    const baslik = cetvel.split("\n", 1)[0]!;
    expect(fikraBul(`MADDE 5- (1) Bir.\n(2) Atıflar Genel Müdürlüğe yapılmış sayılır.\n${cetvel}`, 2)).toEqual({ tur: "var", metin: "(2) Atıflar Genel Müdürlüğe yapılmış sayılır.", hukumsuz: false, ardinda: baslik });
    expect(fikraBul(`MADDE 5- (1) Bir.\n(2) İki.\n${cetvel}`, 1)).toEqual({ tur: "var", metin: "(1) Bir.", hukumsuz: false });
    expect(fikraNotu(`MADDE 5- (1) Bir.\n${cetvel}`, { madde: "5", fikra: 1 })).toEqual({ uyari: null, not: `fıkra 1: «(1) Bir.»; ardında duran «${baslik}» fıkranın metnine alınmadı` });
  });

  test("cetveli anan söz cetvel başlığı değildir; mülga fıkranın ardındaki cetvel onu yürürlükte göstermez", () => {
    for (const soz of ["Ekli (I) sayılı cetvelde yer alan", "(I) Sayılı Cetvelde yer alan kadrolar", "Ek listede yer alan kadrolar", "(I) SAYILI CETVEL’de yer alan kadrolar"]) expect(fikraBul(`MADDE 5- (1) Bir.\n(2) İki.\n${soz} iptal edilmiştir.`, 2)).toMatchObject({ metin: `(2) İki.\n${soz} iptal edilmiştir.` });
    expect(fikraBul("MADDE 5- (1) Bir.\n(2) (Mülga: 1/1/2020-7000/1 md.)\n(I) SAYILI CETVEL\nKadro", 2)).toMatchObject({ metin: "(2) (Mülga: 1/1/2020-7000/1 md.)", hukumsuz: true });
  });
});

// Bedesten 6100'ün dört maddesinde satır sonlarını yitirmiş (yerel tohumun 42.424 maddesinde başka örnek yok). Kanunda dipnot imi köşelidir; yönetmelikte `… yapılır.(2) Kurum …` dipnot imi de olabilir.
describe("yapışık yazılmış fıkralar (6100 m. 132, 133, 164, 165)", () => {
  const M132 =
    "Karşı dava açılabilmesinin şartları\nMADDE 132- (1) Karşı dava açılabilmesi için;a) Asıl davanın açılmış olması,b) Bağlantının mevcut olması,şarttır.(2) Belirtilen bu şartlar gerçekleşmeden karşı dava açılacak olursa ayrılmasına karar verir.(3) Karşı davaya karşı, dava açılamaz. Karşı davanın açılması ve süresi";
  const M133 = "MADDE 133- (1) Karşı dava, cevap dilekçesiyle açılır.(2) Süresinden sonra karşı dava açılması hâlinde, mahkeme davaların ayrılmasına karar verir. Asıl davanın sona ermesi";
  const M164 = "Ön sorunun incelenmesi\nMADDE 164- (1) Hâkim, ön sorunu diğer tarafa tefhim veya tebliğ eder. (2) Ön sorun hakkında uyuşmazlık varsa, hâkim kararını verir. (3) Hâkim, kararını taraflara tefhim veya tebliğ eder. Bekletici sorun";
  const M165 = "MADDE 165- (1) Bir davada yargılama bekletilebilir.(2) Bir davanın incelenmesi için uygun bir süre verir. Bu süre içinde başvurulmadığı takdirde karar verilir.";
  const kanunda = (madde: string): unknown => {
    const d = fikraDizini(madde, { kanun: true });
    return d.tur === "numarali" ? d.fikralar.map((f) => f.metin) : d.neden;
  };

  test("kanunda ayrılır; sondaki kenar başlığı fıkranın metni sayılmaz", () => {
    expect(kanunda(M132)).toEqual([
      "(1) Karşı dava açılabilmesi için;a) Asıl davanın açılmış olması,b) Bağlantının mevcut olması,şarttır.",
      "(2) Belirtilen bu şartlar gerçekleşmeden karşı dava açılacak olursa ayrılmasına karar verir.",
      "(3) Karşı davaya karşı, dava açılamaz.",
    ]);
    expect(kanunda(M133)).toEqual(["(1) Karşı dava, cevap dilekçesiyle açılır.", "(2) Süresinden sonra karşı dava açılması hâlinde, mahkeme davaların ayrılmasına karar verir."]);
    expect(kanunda(M164)).toHaveLength(3);
    expect(kanunda(M165)).toEqual(["(1) Bir davada yargılama bekletilebilir.", "(2) Bir davanın incelenmesi için uygun bir süre verir. Bu süre içinde başvurulmadığı takdirde karar verilir."]);
    expect(fikraBul(M132, 4, { kanun: true })).toEqual({ tur: "yok", son: 3 });
    expect(fikraNotu(M164, { madde: "164", fikra: 3 }, { kanun: true })).toEqual({ uyari: null, not: "fıkra 3: «(3) Hâkim, kararını taraflara tefhim veya tebliğ eder.»; ardında duran «Bekletici sorun» fıkranın metnine alınmadı" });
    expect(fikraNotu(M132, { madde: "132", fikra: 1, bent: "b" }, { kanun: true })).toMatchObject({ uyari: "fikra_duzeyi_desteklenmiyor", not: expect.stringContaining("bentler satır içinde yazılmış") });
  });

  test("kanun olduğu bilinmeyen metinde ayrılmaz: sayı dipnot imi de olabilir", () => {
    for (const madde of [M132, M133, M164, M165]) expect(fikralar(madde)).toBe("(2) numarası satır içinde geçiyor");
  });

  test.each([
    ["sırası gelmemiş numara", "(1) Bir yapılır.(3) Üç yapılır.", ["(1) Bir yapılır.(3) Üç yapılır."]],
    ["gönderme", "(1) Usul uygulanır. (2) Sayılı liste ektedir.", ["(1) Usul uygulanır. (2) Sayılı liste ektedir."]],
    ["ardı küçük harf", "(1) Başvuru yapılır. (2) e-Devlet üzerinden alınır.", "(2) numarası satır içinde geçiyor"],
    ["önü cümle sonu değil", "(1) Başvuru yapılır (2) Kurum karar verir.", "(2) numarası satır içinde geçiyor"],
    ["önü kısaltma", "(1) Bkz. md. (2) Kurum karar verir.", "(2) numarası satır içinde geçiyor"],
    ["sonradan satır başında yinelenen numara", "(1) Bir yapılır.(2) İki yapılır.\n(2) Yine iki.", "fıkra numaraları sırayla gitmiyor"],
    ["üçüncüsü ayrılamıyor", "(1) Bir yapılır.(2) İki yapılır.(3) 30 gün beklenir.", "(3) numarası satır içinde geçiyor"],
    ["açık tırnağın içinde", "(1) “(1) Bir yapılır.(2) İki yapılır.”", "numaralı bir satır tırnak içinde"],
    ["yeni metin haberi", "(1) 7 nci madde aşağıdaki şekilde değiştirilmiştir.(2) Yeni iki.", "fıkra yeni bir madde ya da fıkra metni haber veriyor"],
    ["ilk fıkra numarasız", "Bir yapılır.(2) İki yapılır.", "maddenin fıkraları numaralı değil"],
    ["nota bitişik dipnot imi kullanan madde", "(1) (Ek: 1/2/2020-7000/1 md.)(1) Bir yapılır.(2) Kurum karar verir.", "(2) numarası satır içinde geçiyor"],
    ["iki düz tırnakla alıntı", "(1) 7 nci maddesi ''(1) Kurum karar verir.(2) Karar tebliğ edilir.'' şeklinde değiştirilmiştir.", "(2) numarası satır içinde geçiyor"],
    ["iki eğri tırnakla alıntı", "(1) 7 nci maddesi ‘‘(1) Kurum karar verir.(2) Karar tebliğ edilir.’’ şeklinde değiştirilmiştir.", "(2) numarası satır içinde geçiyor"],
    ["tek tırnakla alıntı", "(1) 7 nci maddesi ‘(1) Kurum karar verir.(2) Karar tebliğ edilir.’ şeklinde değiştirilmiştir.", "(2) numarası satır içinde geçiyor"],
  ])("kuşkuda kanunda da ayrılmaz: %s", (_ad, govde, beklenen) => {
    const sonuc = kanunda(`MADDE 5- ${govde}`);
    if (typeof beklenen === "string") expect(sonuc).toEqual(expect.stringContaining(beklenen));
    else expect(sonuc).toEqual(beklenen);
  });

  test.each(["Bu karar kesindir", "Karara karşı itiraz edilir", "Karara itiraz edilemez", "Kurum ayrıca karar verecek", "Süre tebliğle başlar", "Mahkeme ilgilileri davet eder", "Kararlar kesindirler", "Bu karar kesindir[12]"])("noktası unutulmuş son cümle kenar başlığı sanılmaz: «%s»", (soz) => {
    const madde = `MADDE 5- (1) Kurum karar verir.(2) Karar tebliğ edilir. ${soz}`;
    expect(kanunda(madde)).toEqual(["(1) Kurum karar verir.", `(2) Karar tebliğ edilir. ${soz}`]);
    expect(fikraBul(madde, 2, { kanun: true })).not.toHaveProperty("ardinda");
  });

  test("sondaki uzun söz başlık olup olmadığına bakılmadan fıkrada kalır: süre karesel değildir", () => {
    const bas = performance.now();
    for (const [oge, son] of [["[1]", ""], ["[1]", ";"], ["[1] ", ";"], ["(1)", ";"], [" ", ";"]] as const) {
      const soz = `X${oge.repeat(100_000 / oge.length)}${son}`;
      expect(fikraBul(`MADDE 5- (1) Kurum karar verir.(2) Karar tebliğ edilir. ${soz}`, 2, { kanun: true })).not.toHaveProperty("ardinda");
    }
    expect(performance.now() - bas).toBeLessThan(1_000);
  });

  test("satır satır yazılmış maddede sonuç değişmez; uzun girdide süre doğrusaldır", () => {
    const duz = "MADDE 9 – (1) Birinci.\n(2) Aşağıdakiler:\na) Bir,\nb) İki.\n(3) Üçüncü.";
    expect(fikraDizini(duz, { kanun: true })).toEqual(fikraDizini(duz));
    const bas = performance.now();
    for (const oge of ["yapılır.(2) ", "yapılır.(2) Kurum ", ".(2)", "yapılır. ", "(2) Kurum", "yapılır.(1) Kurum ", "yapılır." + " ".repeat(50)]) fikraBul(`MADDE 5 – (1) ${oge.repeat(200_000 / oge.length)}x`, 2, { kanun: true });
    fikraBul(`MADDE 5 – ${Array.from({ length: 99 }, (_, i) => `(${i + 1}) ${"Söz yapılır. ".repeat(150)}`).join("")}`, 99, { kanun: true });
    for (const oge of ["b) Kurum ", ", (b) ", " b)", "(b", "a) x b) Y\n", "(I) SAYILI ", "(I) SAYILI CETVEL\n"]) for (const bent of ["b", "ç"]) bentBul(`(1) Şunlar:\na) ${oge.repeat(200_000 / oge.length)}`, bent);
    expect(performance.now() - bas).toBeLessThan(2_500);
  });
});

describe("fikraNotu", () => {
  test("harfi adresten anlaşılmayan bentlerin ikisi de yazılır", () => {
    expect(fikraNotu("MADDE 9 – (1) Şunlar:\na) Bir,\nb) İki,\nc) Üç,\nç) Dört.", { madde: "9", fikra: 1, bent: "c" })).toEqual({
      uyari: "fikra_duzeyi_desteklenmiyor",
      not: "fıkra 1, bent c kesin gösterilemiyor (adres (c) ile (ç) bentlerini ayırmaz); o olabilecek bentler: «c) Üç,», «ç) Dört.»; fıkra 1: «(1) Şunlar: a) Bir, b) İki, c) Üç, ç) Dört.»",
    });
  });

  test("adresteki i, metinde (ı) bendiyse not söyler; uyarı düşmez, bent «yok» sayılmaz", () => {
    const madde = `MADDE 46 – (1) Şunlar:\n${[..."abcçdefgğhı"].map((h) => `${h}) Tanım ${h},`).join("\n")}`;
    const sor = (bent: string, secenek = {}) => fikraNotu(madde, { madde: "46", fikra: 1, bent }, secenek);
    expect(sor("i")).toEqual({ uyari: null, not: "fıkra 1, bent i (adresteki i, metinde (ı) bendi; (i) bendi yok): «ı) Tanım ı,»" });
    expect(sor("ı")).toEqual({ uyari: null, not: "fıkra 1, bent ı: «ı) Tanım ı,»" });
    expect(sor("i", { eski: true }).not).toBe("fıkra 1, bent i (adresteki i, metinde (ı) bendi; (i) bendi yok; dönen metin güncel olmayabilir, sonradan eklenmiş olabilir): «ı) Tanım ı,»");
    expect(sor("i", { baskasiOlabilir: true })).toEqual({ uyari: null, not: "fıkra 1, bent i (adresteki i, metinde (ı) bendi; dönen maddede (i) bendi yok): «ı) Tanım ı,»" });
  });

  test("dönen madde istenen madde olmayabiliyorsa fıkraya da bende de «yok» denmez", () => {
    const madde = "GEÇİCİ MADDE 1 – (1) Bir.\n(2) Şunlar:\na) Bir,\nb) İki.";
    expect(fikraNotu(madde, { madde: "geçici 1", fikra: 3 }, { baskasiOlabilir: true })).toEqual({
      uyari: "fikra_duzeyi_desteklenmiyor",
      not: "dönen madde geçici 1 metninde fıkra 3 yok (son fıkrası 2), ama istenen madde dönen madde olmayabilir: fıkranın olmadığı söylenemez",
    });
    expect(fikraNotu(madde, { madde: "geçici 1", fikra: 2, bent: "d" }, { baskasiOlabilir: true })).toMatchObject({ uyari: "fikra_duzeyi_desteklenmiyor", not: expect.stringMatching(/^dönen madde geçici 1, fıkra 2 içinde \(d\) bendi yok \(son bent \(b\)\), ama istenen madde dönen madde olmayabilir: bendin olmadığı söylenemez; fıkra 2: «/) });
    expect(fikraNotu(madde, { madde: "geçici 1", fikra: 1 }, { baskasiOlabilir: true })).toEqual({ uyari: null, not: "fıkra 1: «(1) Bir.»" });
  });

  const MADDE = "MADDE 9 – (1) Bir.\n(2) Aşağıdakiler:\na) Bent bir,\nb) Bent iki.\n(3) (Mülga: 1/1/2020-7000/1 md.)";

  test("kesin bulunan fıkranın uyarısı yoktur, not metnini verir; hükmü kalmamışsa söyler", () => {
    expect(fikraNotu(MADDE, { madde: "9", fikra: 2 })).toEqual({ uyari: null, not: "fıkra 2: «(2) Aşağıdakiler: a) Bent bir, b) Bent iki.»" });
    expect(fikraNotu(MADDE, { madde: "9", fikra: 3 })).toEqual({ uyari: null, not: "fıkra 3: «(3) (Mülga: 1/1/2020-7000/1 md.)»; yerinde yalnız değişiklik notu var: kaldırılmış ya da iptal edilmiş olabilir" });
  });

  test("uzun fıkra kısaltılır ve kısaltıldığı yazılır", () => {
    const { not } = fikraNotu(`MADDE 9 – (1) Bir ${"sözcük ".repeat(200)}son.`, { madde: "9", fikra: 1 });
    expect(not).toMatch(/^fıkra 1: «\(1\) Bir sözcük .* sözcük …» \(kısaltıldı: 1412 karakter, tamamı madde metnindedir\)$/);
    expect(not.length).toBeLessThan(700);
  });

  test("olmayan fıkra: fikra_yok ve son fıkra; güncel olmayabilen metinde sonradan eklenmiş olabileceği de söylenir", () => {
    expect(fikraNotu(MADDE, { madde: "9", fikra: 4 })).toEqual({ uyari: "fikra_yok", not: "madde 9 metninde fıkra 4 yok: maddenin son fıkrası 3" });
    expect(fikraNotu(MADDE, { madde: "9", fikra: 4 }, { eski: true }).not).toContain("sonradan eklenmiş olabilir");
  });

  test("kesin değilse neden ve sıradaki paragraf «sayım kesin değil» diye verilir", () => {
    expect(fikraNotu("MADDE 344 - Bir.\nİki.", { madde: "344", fikra: 2 })).toEqual({
      uyari: "fikra_duzeyi_desteklenmiyor",
      not: "fıkra 2 kesin gösterilemiyor (maddenin fıkraları numaralı değil): madde 344 metninin tamamı döndü; sayım kesin değil, maddede 2 paragraf var, 2. paragraf: «İki.»",
    });
    expect(fikraNotu("MADDE 344 - Bir.\nİki.", { madde: "344", fikra: 5 }).not).toMatch(/; sayım kesin değil, maddede 2 paragraf var$/);
    expect(fikraNotu(MADDE, { madde: "9", fikra: 1 }, { kusku: "eski metin" })).toEqual({ uyari: "fikra_duzeyi_desteklenmiyor", not: "fıkra 1 kesin gösterilemiyor (eski metin): madde 9 metninin tamamı döndü" });
  });

  test("bent: kapanış cümlesi, hükmü kalmamış bent ve kesin olmayan son söz", () => {
    const madde = (son: string): string => `MADDE 142 – (1) Suçun;\na) Bir,\nb) ${son}`;
    expect(fikraNotu(madde("(Mülga: 2/7/2012-6352/82 md.)\nİşlenmesi hâlinde cezaya hükmolunur."), { madde: "142", fikra: 1, bent: "b" })).toEqual({
      uyari: null,
      not: "fıkra 1, bent b: «b) (Mülga: 2/7/2012-6352/82 md.)»; yerinde yalnız değişiklik notu var: kaldırılmış ya da iptal edilmiş olabilir",
    });
    expect(fikraNotu(madde("İki.\nBu fıkraya uymayanlar cezalandırılır."), { madde: "142", fikra: 1, bent: "b" })).toEqual({
      uyari: null,
      not: "fıkra 1, bent b: «b) İki. Bu fıkraya uymayanlar cezalandırılır.»; bendin ardından gelen sözün bendin mi, fıkranın mı olduğu kesin değil",
    });
  });

  test("bent: bulunan, olmayan ve kesin ayrılamayan", () => {
    expect(fikraNotu(MADDE, { madde: "9", fikra: 2, bent: "b" })).toEqual({ uyari: null, not: "fıkra 2, bent b: «b) Bent iki.»" });
    expect(fikraNotu(MADDE, { madde: "9", fikra: 2, bent: "d" })).toEqual({
      uyari: "fikra_yok",
      not: "madde 9, fıkra 2 içinde (d) bendi yok: son bent (b); fıkra 2: «(2) Aşağıdakiler: a) Bent bir, b) Bent iki.»",
    });
    expect(fikraNotu(MADDE, { madde: "9", fikra: 2, bent: "a-1" })).toMatchObject({ uyari: "fikra_duzeyi_desteklenmiyor", not: expect.stringMatching(/^fıkra 2, bent a-1 kesin gösterilemiyor \(alt bentler ayrılmaz\); o olabilecek bent: «a\) Bent bir,»; fıkra 2: «/) });
  });
});
