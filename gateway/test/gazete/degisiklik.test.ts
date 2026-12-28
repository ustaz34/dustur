// Değiştiren kanunun metninden etkilenen kanun ve maddeler. Metinler uydurmadır, kalıpları Resmî Gazete'ninkidir: gerçek bir kanunun içeriği burada aranmaz.
import { describe, expect, it } from "vitest";

import { degisiklikleriBul } from "../../src/gazete/degisiklik";
import { ALINTI_AZAMI } from "../../src/gazete/tipler";

type Ozet = [string | null, string[] | null, string];
const ozet = (metin: string): Ozet[] => degisiklikleriBul(metin).map((e) => [e.adres ?? e.ad, e.maddeler, e.islem]);
const k = (no: number): string => `tr://kanun/${no}`;

describe("planın örneği", () => {
  const M =
    "MADDE 3 – 10/5/2005 tarihli ve 5346 sayılı Yenilenebilir Enerji Kaynaklarının Kullanımına İlişkin Kanunun 7599 sayılı Kanunla değişik 6 ncı maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) Yeni metin.”\nMADDE 4 – 5346 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 12 – (1) …”\nMADDE 5 – 6446 sayılı Kanunun 14 üncü maddesinin üçüncü fıkrası yürürlükten kaldırılmıştır.\nMADDE 6 – 6502 sayılı Kanunun 5 inci maddesi uyarınca …";

  it("değişen, eklenen ve fıkrası kalkan madde bulunur; geçmişe atıf ve yalnız anılan kanun çıkmaz", () => {
    expect(ozet(M)).toEqual([
      [k(5346), ["6"], "degisti"],
      [k(5346), ["geçici 12"], "eklendi"],
      [k(6446), ["14"], "degisti"],
    ]);
  });

  it("alanlar: ad, yeni metin, ilişki", () => {
    const [ilk, ikinci, ucuncu] = degisiklikleriBul(M);
    expect(ilk).toEqual({ adres: k(5346), ad: "Yenilenebilir Enerji Kaynaklarının Kullanımına İlişkin Kanun", maddeler: ["6"], islem: "degisti", butunuyle: false, iliski: "degisen", simdi: "(1) Yeni metin." });
    expect(ikinci).toMatchObject({ ad: "Yenilenebilir Enerji Kaynaklarının Kullanımına İlişkin Kanun", simdi: "GEÇİCİ MADDE 12 – (1) …" });
    expect(ucuncu).toMatchObject({ ad: null, simdi: "6446 sayılı Kanunun 14 üncü maddesinin üçüncü fıkrası yürürlükten kaldırılmıştır" });
  });
});

describe("işlem", () => {
  it.each<[string, string, Ozet[]]>([
    ["ibare", "MADDE 1 – 6102 sayılı Türk Ticaret Kanununun 18 inci maddesinin ikinci fıkrasında yer alan “tacir” ibaresi “işletme sahibi” şeklinde değiştirilmiştir.", [[k(6102), ["18"], "degisti"]]],
    ["ibare madde metninden çıkar", "MADDE 1 – 6102 sayılı Kanunun 18 inci maddesinin ikinci fıkrasında yer alan “ve basiretli” ibaresi madde metninden çıkarılmıştır.", [[k(6102), ["18"], "degisti"]]],
    ["cümle eklenir", "MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesinin birinci fıkrasına aşağıdaki cümle eklenmiştir.\n“Ek cümle.”", [[k(5510), ["4"], "degisti"]]],
    ["maddeye fıkra eklenir", "MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesine aşağıdaki fıkra eklenmiştir.\n“(9) Ek fıkra.”", [[k(5510), ["4"], "degisti"]]],
    ["numarası cümlede yazan yeni madde", "MADDE 1 – 5510 sayılı Kanunun 5 inci maddesinden sonra gelmek üzere aşağıdaki 5/A maddesi eklenmiştir.\n“Başlık\nMADDE 5/A – (1) Metin.”", [[k(5510), ["5/A"], "eklendi"]]],
    ["numarası yalnız yeni metinde olan madde", "MADDE 1 – 5510 sayılı Kanuna 5 inci maddesinden sonra gelmek üzere aşağıdaki madde eklenmiştir.\n“Başlık\nMADDE 5/B- (1) Metin.”", [[k(5510), ["5/B"], "eklendi"]]],
    ["birden çok yeni madde", "MADDE 1 – 5510 sayılı Kanuna aşağıdaki geçici maddeler eklenmiştir.\n“GEÇİCİ MADDE 90 – (1) Bir.\nGEÇİCİ MADDE 91 – (1) İki.”", [[k(5510), ["geçici 90", "geçici 91"], "eklendi"]]],
    ["ayrı tırnaklarda yeni maddeler", "MADDE 1 – 5510 sayılı Kanuna aşağıdaki ek maddeler eklenmiştir.\n“EK MADDE 20 – (1) Bir.”\n“EK MADDE 21 – (1) İki.”", [[k(5510), ["ek 20", "ek 21"], "eklendi"]]],
    ["yeni maddenin numarası okunamıyor", "MADDE 1 – 5510 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“Numarasız metin.”", [[k(5510), null, "eklendi"]]],
    ["yeni bölüm", "MADDE 1 – 5510 sayılı Kanunun 40 ıncı maddesinden sonra gelmek üzere aşağıdaki bölüm eklenmiştir.\n“DÖRDÜNCÜ BÖLÜM\nDenetim\nMADDE 40/A – (1) Bir.\nMADDE 40/B – (1) İki.”", [[k(5510), ["40/A", "40/B"], "eklendi"]]],
    ["bölüm yeniden yazılır", "MADDE 1 – 5510 sayılı Kanunun Üçüncü Bölümü başlığıyla birlikte aşağıdaki şekilde değiştirilmiştir.\n“ÜÇÜNCÜ BÖLÜM\nMADDE 30 – (1) Bir.\nMADDE 31 – (1) İki.”", [[k(5510), ["30", "31"], "degisti"]]],
    ["madde kalkar", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi yürürlükten kaldırılmıştır.", [[k(5510), ["7"], "kaldirildi"]]],
    ["madde başlığıyla birlikte kalkar", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi başlığıyla birlikte yürürlükten kaldırılmıştır.", [[k(5510), ["7"], "kaldirildi"]]],
    ["fıkra kalkar, madde durur", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinin son fıkrası yürürlükten kaldırılmıştır.", [[k(5510), ["7"], "degisti"]]],
    ["madde metninden çıkarılan fıkra", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinin son fıkrası madde metninden çıkarılmıştır.", [[k(5510), ["7"], "degisti"]]],
    ["biri bütün, öbürü parça", "MADDE 1 – 5510 sayılı Kanunun 3, 4 ve 5 inci maddeleri, geçici 7 nci maddesi ve ek 1 inci maddesinin ikinci fıkrası yürürlükten kaldırılmıştır.", [
      [k(5510), ["3", "4", "5", "geçici 7"], "kaldirildi"],
      [k(5510), ["ek 1"], "degisti"],
    ]],
    ["başlık", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinin başlığı “Yeni başlık” şeklinde değiştirilmiştir.", [[k(5510), ["7"], "degisti"]]],
    ["madde başlığı kalkar", "MADDE 1 – 5510 sayılı Kanunun 7 nci madde başlığı yürürlükten kaldırılmıştır.", [[k(5510), ["7"], "degisti"]]],
    ["teselsül", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinin üçüncü fıkrası yürürlükten kaldırılmış ve diğer fıkralar buna göre teselsül ettirilmiştir.", [[k(5510), ["7"], "degisti"]]],
    ["katına çıkarma kaldırma değildir", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinde yazılı cezalar iki katına çıkarılmıştır.", [[k(5510), ["7"], "degisti"]]],
    ["okunamayan işlem sözü, ardında yeni metin", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi aşağıdaki şekilde ikame olunmuştur.\n“MADDE 7 – (1) a”", [[k(5510), ["7"], "degisti"]]],
    ["öbür maddelerin numarası kayar", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi yürürlükten kaldırılmış ve diğer maddeler buna göre teselsül ettirilmiştir.", [
      [k(5510), ["7"], "kaldirildi"],
      [k(5510), null, "degisti"],
    ]],
    ["yeniden düzenleme", "MADDE 1 – 5510 sayılı Kanunun mülga 7 nci maddesi başlığıyla birlikte aşağıdaki şekilde yeniden düzenlenmiştir.\n“Başlık\nMADDE 7 – (1) Metin.”", [[k(5510), ["7"], "degisti"]]],
    ["tek cümlede üç işlem", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiş, ikinci fıkrası yürürlükten kaldırılmış ve maddeye aşağıdaki fıkra eklenmiştir.\n“(1) Bir.”\n“(5) Beş.”", [[k(5510), ["7"], "degisti"]]],
    ["bir cümlede değişen madde ve yeni madde", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi aşağıdaki şekilde değiştirilmiş ve Kanuna aşağıdaki geçici madde eklenmiştir.\n“MADDE 7 – (1) Metin.”\n“GEÇİCİ MADDE 95 – (1) Metin.”", [
      [k(5510), ["7"], "degisti"],
      [k(5510), ["geçici 95"], "eklendi"],
    ]],
    ["düz yeni madde, değişen madde numarasına karışmaz", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi aşağıdaki şekilde değiştirilmiş ve maddeden sonra gelmek üzere aşağıdaki madde eklenmiştir.\n“MADDE 7 – (1) Metin.\nMADDE 7/A – (1) Metin.”", [
      [k(5510), ["7"], "degisti"],
      [k(5510), ["7/A"], "eklendi"],
    ]],
    ["-erek ile bağlanan işlem", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi yürürlükten kaldırılarak 8 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) Metin.”", [
      [k(5510), ["7"], "kaldirildi"],
      [k(5510), ["8"], "degisti"],
    ]],
    ["oran yükseltilir", "MADDE 1 – 5510 sayılı Kanunun 81 inci maddesinin birinci fıkrasının (a) bendinde yer alan “%20” oranı “%21” olarak yükseltilmiştir.", [[k(5510), ["81"], "degisti"]]],
    ["yürürlükten kalkar", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi bu maddenin yayımı tarihinde yürürlükten kalkar.", [[k(5510), ["7"], "kaldirildi"]]],
  ])("%s", (_, metin, beklenen) => expect(ozet(metin)).toEqual(beklenen));
});

describe("madde numarası", () => {
  it.each<[string, string, string[] | null]>([
    ["üç madde bir arada", "5510 sayılı Kanunun 6 ncı, 7 nci ve 9 uncu maddelerinde yer alan “a” ibareleri “b” şeklinde değiştirilmiştir.", ["6", "7", "9"]],
    ["ekler yalnız sonda", "5510 sayılı Kanunun 6, 7 ve 9 uncu maddelerinde yer alan “a” ibareleri “b” şeklinde değiştirilmiştir.", ["6", "7", "9"]],
    ["düz ve geçici karışık", "5510 sayılı Kanunun 5 inci, 6 ncı ve geçici 7 nci maddeleri aşağıdaki şekilde değiştirilmiştir.\n“…”", ["5", "6", "geçici 7"]],
    ["önek yalnız ilk sayıda, ek sonda", "5510 sayılı Kanunun geçici 1, 2 ve 3 üncü maddelerinde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.", ["geçici 1", "geçici 2", "geçici 3"]],
    ["önek kendi sayısında biter", "5510 sayılı Kanunun geçici 3 üncü, 35 inci ve 36 ncı maddelerinde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.", ["geçici 3", "35", "36"]],
    ["dağınık maddeler", "5510 sayılı Kanunun 5 inci maddesinin birinci fıkrasında, 8 inci maddesinin ikinci fıkrasında ve geçici 3 üncü maddesinde yer alan “a” ibareleri “b” şeklinde değiştirilmiştir.", ["5", "8", "geçici 3"]],
    ["harfli", "5510 sayılı Kanunun 6/A maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["6/A"]],
    ["harfli, küçük harf ve boşluk", "5510 sayılı Kanunun 6 / ç maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["6/Ç"]],
    ["ek madde", "5510 sayılı Kanunun ek 1 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["ek 1"]],
    ["Ek-2", "5510 sayılı Kanunun Ek-2 nci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["ek 2"]],
    ["mükerrer", "213 sayılı Vergi Usul Kanununun mükerrer 298 inci maddesinin (A) fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["mükerrer 298"]],
    ["nokta ile sıra sayısı", "5510 sayılı Kanunun 25. maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["25"]],
    ["kesme imli", "5510 sayılı Kanun’un 25’inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["25"]],
    ["bitişik ek", "5510 sayılı Kanunun 25inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["25"]],
    ["ters sıra", "5510 sayılı Kanunun Geçici Madde 5’inin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["geçici 5"]],
    ["yazıyla", "5510 sayılı Kanunun on ikinci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“…”", ["12"]],
    ["aralık", "5510 sayılı Kanunun 11 ila 14 üncü maddeleri aşağıdaki şekilde değiştirilmiştir.\n“…”", ["11", "12", "13", "14"]],
    ["tireli aralık", "5510 sayılı Kanunun 11 - 13 üncü maddeleri aşağıdaki şekilde değiştirilmiştir.\n“…”", ["11", "12", "13"]],
    ["makul olmayan aralık okunmuş sayılmaz", "5510 sayılı Kanunun 1 ila 99999 uncu maddeleri aşağıdaki şekilde değiştirilmiştir.\n“…”", null],
    ["rakamla yazılmış fıkra madde değildir", "5510 sayılı Kanunun 9 uncu maddesinin 2 nci ve 3 üncü fıkraları aşağıdaki şekilde değiştirilmiştir.\n“…”", ["9"]],
    ["numaralı bent madde değildir", "5510 sayılı Kanunun 9 uncu maddesinin 7 ve 8 numaralı bentleri ile 6 ncı maddesinin 2 numaralı bendi aşağıdaki şekilde değiştirilmiştir.\n“…”", ["9", "6"]],
    ["kanunun adı", "5510 sayılı Kanunun adı “Yeni Ad Kanunu” şeklinde değiştirilmiştir.", null],
    ["ekli cetvel", "5018 sayılı Kanuna ekli (I) sayılı cetvelde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.", ["ek cetvel"]],
    ["eki cetvel", "5018 sayılı Kanunun eki (1) sayılı cetvelin (B) bölümüne aşağıdaki satır eklenmiştir.\n“…”", ["ek cetvel"]],
    ["bağlı tarife", "492 sayılı Harçlar Kanununa bağlı (8) sayılı tarifenin “VI” numaralı bölümü aşağıdaki şekilde değiştirilmiştir.\n“…”", ["ek cetvel"]],
    ["çeşitli maddeler", "5510 sayılı Kanunun muhtelif maddelerinde geçen “a” ibareleri “b” şeklinde değiştirilmiştir.", null],
    ["bölüm başlığı", "5510 sayılı Kanunun İkinci Kısmının Üçüncü Bölümünün başlığı “b” şeklinde değiştirilmiştir.", null],
  ])("%s", (_, cumle, maddeler) => {
    const bulunan = degisiklikleriBul(`MADDE 1 – ${cumle}`);
    expect(bulunan).toHaveLength(1);
    expect(bulunan[0]!.maddeler).toEqual(maddeler);
    expect(bulunan[0]!.islem).toBe("degisti");
  });
});

describe("hangi kanun", () => {
  it("önceki maddede anılan kanun: aynı, mezkûr, anılan, söz konusu", () => {
    const M = ["MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesine aşağıdaki fıkra eklenmiştir.\n“(9) a”", "MADDE 2 – Aynı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", "MADDE 3 – Mezkûr Kanunun 6 ncı maddesi yürürlükten kaldırılmıştır.", "MADDE 4 – Anılan Kanuna aşağıdaki ek madde eklenmiştir.\n“EK MADDE 30 – (1) a”", "MADDE 5 – Söz konusu Kanunun ek 2 nci maddesinin başlığı “b” şeklinde değiştirilmiştir."].join("\n");
    expect(ozet(M)).toEqual([
      [k(5510), ["4"], "degisti"],
      [k(5510), ["5"], "kaldirildi"],
      [k(5510), ["6"], "kaldirildi"],
      [k(5510), ["ek 30"], "eklendi"],
      [k(5510), ["ek 2"], "degisti"],
    ]);
  });

  it("«aynı Kanun» geçmişe atıfta geçen kanun değildir", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun 1/7/2020 tarihli ve 7250 sayılı Kanunun 12 nci maddesiyle değişik 4 üncü maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) a”\nMADDE 2 – Aynı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(5510), ["4"], "degisti"],
      [k(5510), ["5"], "kaldirildi"],
    ]);
  });

  it("«aynı Kanun Hükmünde Kararname» araya giren kanuna bağlanmaz", () => {
    const M = "MADDE 1 – 375 sayılı Kanun Hükmünde Kararnamenin ek 10 uncu maddesinin ikinci fıkrası yürürlükten kaldırılmıştır.\nMADDE 2 – 5510 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 3 – Aynı Kanun Hükmünde Kararnamenin ek 11 inci maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      ["tr://khk/375", ["ek 10"], "degisti"],
      [k(5510), ["5"], "kaldirildi"],
      ["tr://khk/375", ["ek 11"], "kaldirildi"],
    ]);
  });

  it("bentli madde: kanun bir kez, maddeler bentlerde", () => {
    const M = "MADDE 7 – 5510 sayılı Kanunun;\na) 4 üncü maddesinin birinci fıkrasında yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.\nb) 80 inci maddesinin ikinci fıkrasına aşağıdaki cümle eklenmiştir.\n“Cümle.”\nc) Geçici 14 üncü maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(5510), ["4"], "degisti"],
      [k(5510), ["80"], "degisti"],
      [k(5510), ["geçici 14"], "kaldirildi"],
    ]);
  });

  it("bentli madde: her bentte başka kanun, işlem en sonda", () => {
    const M = "MADDE 40 – (1) a) 27/6/1989 tarihli ve 375 sayılı Kanun Hükmünde Kararnamenin ek 3 üncü maddesi,\nb) 8/6/1949 tarihli ve 5434 sayılı Türkiye Cumhuriyeti Emekli Sandığı Kanununun 2 nci maddesinin birinci fıkrasının (a) bendi,\nc) 13/7/1965 tarihli ve 647 sayılı Cezaların İnfazı Hakkında Kanun,\nyürürlükten kaldırılmıştır.";
    expect(degisiklikleriBul(M).map((e) => [e.adres, e.maddeler, e.islem, e.butunuyle])).toEqual([
      ["tr://khk/375", ["ek 3"], "kaldirildi", false],
      [k(5434), ["2"], "degisti", false],
      [k(647), null, "kaldirildi", true],
    ]);
  });

  it("işlem başta, liste sonda", () => {
    const M = "MADDE 40 – (1) Aşağıdaki hükümler yürürlükten kaldırılmıştır:\na) 5434 sayılı Kanunun 2 nci maddesi.\nb) 5510 sayılı Kanunun 7 nci maddesinin son fıkrası.\nMADDE 41 – Bu Kanun yayımı tarihinde yürürlüğe girer.";
    expect(ozet(M)).toEqual([
      [k(5434), ["2"], "kaldirildi"],
      [k(5510), ["7"], "degisti"],
    ]);
  });

  it("numaralı bentler ve birden çok fıkra", () => {
    const M = "MADDE 40 – (1) 5434 sayılı Kanunun 2 nci maddesinin başlığı “a” şeklinde değiştirilmiştir.\n(2) 5510 sayılı Kanunun;\n1- 7 nci maddesinin birinci fıkrası yürürlükten kaldırılmıştır.\n2- 9 uncu maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(5434), ["2"], "degisti"],
      [k(5510), ["7"], "degisti"],
      [k(5510), ["9"], "kaldirildi"],
    ]);
  });

  it("«maddeleri» sözü yalnız son kanunda yazılı", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun 6 ncı ve 7 nci, 6446 sayılı Kanunun 14 üncü ve 4628 sayılı Kanunun 5 inci maddelerinde yer alan “a” ibareleri “b” şeklinde değiştirilmiştir.";
    expect(ozet(M)).toEqual([
      [k(5510), ["6", "7"], "degisti"],
      [k(6446), ["14"], "degisti"],
      [k(4628), ["5"], "degisti"],
    ]);
  });

  it("tek «sayılı» sözüyle iki kanun", () => {
    expect(ozet("MADDE 1 – 5510 ve 6446 sayılı Kanunların 5 inci maddeleri yürürlükten kaldırılmıştır.")).toEqual([
      [k(5510), ["5"], "kaldirildi"],
      [k(6446), ["5"], "kaldirildi"],
    ]);
  });

  it.each<[string, string, string, string]>([
    ["adında başka kanun geçen kanun", "5252 sayılı Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanunun 9 uncu maddesi", k(5252), "Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanun"],
    ["adında KHK geçen kanun", "5179 sayılı Gıdaların Üretimi Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabulü Hakkında Kanunun 9 uncu maddesi", k(5179), "Gıdaların Üretimi Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabulü Hakkında Kanun"],
    ["adında numaralı KHK geçen kanun", "2809 sayılı Yükseköğretim Kurumları Teşkilatı Hakkında 41 Sayılı Kanun Hükmünde Kararnamenin Değiştirilerek Kabulüne Dair Kanunun 9 uncu maddesi", k(2809), "Yükseköğretim Kurumları Teşkilatı Hakkında 41 Sayılı Kanun Hükmünde Kararnamenin Değiştirilerek Kabulüne Dair Kanun"],
    ["değiştiren kanunun kendisi değişir", "7033 sayılı Sanayi Kanunu ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanunun 9 uncu maddesi", k(7033), "Sanayi Kanunu ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanun"],
    ["adında ayraç ve virgül", "5307 sayılı Sıvılaştırılmış, Karışık Petrol Gazları (LPG) Piyasası Kanununun 9 uncu maddesi", k(5307), "Sıvılaştırılmış, Karışık Petrol Gazları (LPG) Piyasası Kanunu"],
    ["Anayasa", "7/11/1982 tarihli ve 2709 sayılı Türkiye Cumhuriyeti Anayasasının 9 uncu maddesi", k(2709), "Türkiye Cumhuriyeti Anayasası"],
    ["uzun adlı KHK", "663 sayılı Sağlık Alanında Bazı Düzenlemeler Hakkında Kanun Hükmünde Kararnamenin 9 uncu maddesi", "tr://khk/663", "Sağlık Alanında Bazı Düzenlemeler Hakkında Kanun Hükmünde Kararname"],
    ["KHK kısaltması", "663 sayılı Deneme Hakkında KHK’nin 9 uncu maddesi", "tr://khk/663", "Deneme Hakkında KHK"],
    ["Cumhurbaşkanlığı Kararnamesi", "1 sayılı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinin 9 uncu maddesi", "tr://cbk/1", "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi"],
    ["küçük harfle yazılmış eski ad", "6772 sayılı Devlet ve ona bağlı müesseselerde çalışan işçilere ilave tediye yapılması hakkında kanunun 9 uncu maddesi", k(6772), "Devlet ve ona bağlı müesseselerde çalışan işçilere ilave tediye yapılması hakkında Kanun"],
  ])("%s", (_, oznesi, adres, ad) => {
    expect(degisiklikleriBul(`MADDE 1 – ${oznesi} yürürlükten kaldırılmıştır.`)).toMatchObject([{ adres, ad, maddeler: ["9"], islem: "kaldirildi", butunuyle: false }]);
  });

  it("adı tırnak içinde yazılmış kanun", () => {
    expect(ozet("MADDE 1 – 2809 sayılı “Yükseköğretim Kurumları Teşkilatı Hakkında Kanunun” adı “Yükseköğretim Kurumları Kanunu” şeklinde değiştirilmiştir.")).toEqual([[k(2809), null, "degisti"]]);
  });

  it("numarasız anılan ad, metinde numarasıyla geçtiyse ona bağlanır; geçmediyse adıyla kalır", () => {
    const M = "MADDE 1 – 5237 sayılı Türk Ceza Kanununun 5 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 2 – 5510 sayılı Kanunun 8 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 3 – Türk Ceza Kanununun 6 ncı maddesi yürürlükten kaldırılmıştır.\nMADDE 4 – Deneme Usulü Kanununun 7 nci maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(5237), ["5"], "kaldirildi"],
      [k(5510), ["8"], "kaldirildi"],
      [k(5237), ["6"], "kaldirildi"],
      ["Deneme Usulü Kanunu", ["7"], "kaldirildi"],
    ]);
  });

  it("yönetmelik adıyla bulunur, Resmî Gazete'nin sayısı kanun numarası sanılmaz", () => {
    const M = "MADDE 1 – 31/12/2024 tarihli ve 32769 sayılı Resmî Gazete’de yayımlanan Sentetik Taşıma ve Depolama Yönetmeliğinin 5 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) a”\nMADDE 2 – Aynı Yönetmeliğin ek 1’i yürürlükten kaldırılmıştır.\nMADDE 3 – Aynı Yönetmeliğe aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 2 – (1) a”";
    expect(degisiklikleriBul(M).map((e) => [e.adres, e.ad, e.maddeler, e.islem])).toEqual([
      [null, "Sentetik Taşıma ve Depolama Yönetmeliği", ["5"], "degisti"],
      [null, "Sentetik Taşıma ve Depolama Yönetmeliği", null, "degisti"], // eki kalktı, yönetmelik duruyor
      [null, "Sentetik Taşıma ve Depolama Yönetmeliği", ["geçici 2"], "eklendi"],
    ]);
  });

  it.each<[string, string, string | null, string]>([
    ["adı kanunla başlayan tebliğ, seri numarasıyla", "1/2/2020 tarihli ve 31026 sayılı Resmî Gazete’de yayımlanan Vergi Usul Kanunu Genel Tebliği (Sıra No: 901)’nin 5 inci maddesi", null, "Vergi Usul Kanunu Genel Tebliği (Sıra No: 901)"],
    ["adı kanunla başlayan yönetmelik", "Deneme Kanununun Uygulanmasına Dair Yönetmeliğin 5 inci maddesi", null, "Deneme Kanununun Uygulanmasına Dair Yönetmelik"],
    ["adında büyük harfli «Kapsamında»", "667 sayılı Olağanüstü Hal Kapsamında Alınan Tedbirlere İlişkin Kanun Hükmünde Kararnamenin 5 inci maddesi", "tr://khk/667", "Olağanüstü Hal Kapsamında Alınan Tedbirlere İlişkin Kanun Hükmünde Kararname"],
    ["adı numarayla başlayan kanun", "277 sayılı 5237 sayılı Belediye Gelirleri Kanunu ile Diğer Kanunlarla Verilen Payların Vergi Olduğuna Dair Kanunun 5 inci maddesi", k(277), "5237 sayılı Belediye Gelirleri Kanunu ile Diğer Kanunlarla Verilen Payların Vergi Olduğuna Dair Kanun"],
    ["adı değiştirdiği kanunları sayan kanun", "4502 sayılı Telgraf Kanunu, Telsiz Kanunu ve Posta Hakkında Kanun ile Kadro Usulü Hakkında Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanunun 5 inci maddesi", k(4502), "Telgraf Kanunu, Telsiz Kanunu ve Posta Hakkında Kanun ile Kadro Usulü Hakkında Kanun Hükmünde Kararnamede Değişiklik Yapılmasına Dair Kanun"],
    ["adı ayrı tırnaklarda", "5590 sayılı “Ticaret Odaları”, “Sanayi Odaları” ve “Ticaret Borsaları” Kanununun 5 inci maddesi", k(5590), "“Ticaret Odaları”, “Sanayi Odaları” ve “Ticaret Borsaları” Kanunu"],
    ["çoğul sözle başlayan ad", "1322 sayılı Kanunların Neşir ve İlanı Hakkında Kanunun 5 inci maddesi", k(1322), "Kanunların Neşir ve İlanı Hakkında Kanun"],
    ["yasa", "2108 sayılı Muhtar Ödenek Yasasının 5 inci maddesi", k(2108), "Muhtar Ödenek Yasası"],
    ["kaynakta yazım hatası", "190 sayılı Genel Kadro Hakkında Kanun Hükmünde Kararnemenin 5 inci maddesi", "tr://khk/190", "Genel Kadro Hakkında Kanun Hükmünde Kararname"],
  ])("%s", (_, oznesi, adres, ad) => {
    expect(degisiklikleriBul(`MADDE 1 – ${oznesi} yürürlükten kaldırılmıştır.`)).toMatchObject([{ adres, ad, maddeler: ["5"], islem: "kaldirildi" }]);
  });

  it("numarasız adların listesi", () => {
    expect(ozet("MADDE 1 – Pamuk Islahı Kanununun 7 nci, Kimyevi Maddelere Mahsus Kanunun 21 inci ve Posta Kanununun ek 2 nci maddelerinde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.")).toEqual([
      ["Pamuk Islahı Kanunu", ["7"], "degisti"],
      ["Kimyevi Maddelere Mahsus Kanun", ["21"], "degisti"],
      ["Posta Kanunu", ["ek 2"], "degisti"],
    ]);
  });

  it("«N sayılı» zinciri: araya giren tarihler", () => {
    const M = "MADDE 1 – 1615 sayılı Gümrük Kanunu ile bu Kanunda değişiklik yapan 25.2.1981 tarihli ve 2419 sayılı, 18.4.1983 tarihli ve 2817 sayılı, 3.4.1997 tarihli ve 4236 sayılı Kanunlar yürürlükten kaldırılmıştır.";
    expect(degisiklikleriBul(M).map((e) => [e.adres, e.butunuyle])).toEqual([[k(1615), true], [k(2419), true], [k(2817), true], [k(4236), true]]);
  });

  it("numaralı bentlerde yalnız sonuncuda yazan «maddeleri» sözü; bent numarası madde sanılmaz", () => {
    const M = "MADDE 62 – 1- 17/7/1964 tarihli ve 506 sayılı Sosyal Sigortalar Kanununun; 97 nci, Ek 20 ve Ek 35 inci, 2 - 17/10/1983 tarihli ve 2925 sayılı Kanunun; 9, 11 ve 37 nci, 3 - 9/3/1988 tarihli ve 3417 sayılı Kanunun 2 ve 3 üncü Maddeleri yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(506), ["97", "ek 20", "ek 35"], "kaldirildi"],
      [k(2925), ["9", "11", "37"], "kaldirildi"],
      [k(3417), ["2", "3"], "kaldirildi"],
    ]);
  });

  it("işlemi en sonda olan uzun liste: tireli bent numarası aralık değildir, arada kalan nokta cümleyi bitirmez", () => {
    const M = "MADDE 56 – A) 506 sayılı Sosyal Sigortalar Kanununun; 1- 60 ıncı maddesindeki \"25\" ibaresi \"30\", 2- 63 üncü maddesindeki \"a\" ibaresi \"b\", 3- 64 üncü maddesindeki \"c\" ibaresi \"d\". 4- 106 ncı maddesindeki \"e\" ibaresi \"f\", B) 2925 sayılı Kanunun; 1- 5 inci maddesindeki \"g\" ibaresi \"h\" şeklinde değiştirilmiştir.";
    expect(ozet(M)).toEqual([
      [k(506), ["60", "63", "64", "106"], "degisti"],
      [k(2925), ["5"], "degisti"],
    ]);
  });

  it("Cumhurbaşkanı Kararı numarasıyla adlanır", () => {
    expect(degisiklikleriBul("MADDE 1 – 14/1/2019 tarihli ve 603 sayılı Cumhurbaşkanı Kararının 3 üncü maddesi yürürlükten kaldırılmıştır.")).toMatchObject([{ adres: null, ad: "603 sayılı Cumhurbaşkanı Kararı", maddeler: ["3"], islem: "kaldirildi" }]);
    expect(degisiklikleriBul("14/1/2009 tarihli ve 2009/14592 sayılı Bakanlar Kurulu Kararının yürürlükten kaldırılmasına, 6446 sayılı Kanunun 5 inci maddesi gereğince karar verilmiştir.")).toMatchObject([
      { adres: null, ad: "2009/14592 sayılı Bakanlar Kurulu Kararı", maddeler: null, islem: "kaldirildi", butunuyle: true },
    ]);
  });
});

describe("bütünüyle kalkan", () => {
  it.each<[string, string, [string, boolean][]]>([
    ["tek kanun", "5253 sayılı Dernekler Kanunu yürürlükten kaldırılmıştır.", [[k(5253), true]]],
    ["iki kanun, ek ve değişiklikleriyle", "6785 sayılı İmar Kanunu ve 1605 sayılı Kanun ile ek ve değişiklikleri yürürlükten kaldırılmıştır.", [[k(6785), true], [k(1605), true]]],
    ["istisnalı", "1475 sayılı İş Kanununun 14 üncü maddesi hariç diğer maddeleri yürürlükten kaldırılmıştır.", [[k(1475), false]]],
    ["istisnası önde", "Geçici 11 inci maddesi hariç, 832 sayılı Sayıştay Kanunu yürürlükten kaldırılmıştır.", [[k(832), false]]],
    ["istisnası ayraçta", "6802 sayılı Gider Vergileri Kanunu (banka muamelelerine ilişkin hükümleri hariç) yürürlükten kaldırılmıştır.", [[k(6802), false]]],
    ["ek ve değişiklikleri «aynı Kanun» diye yazılmış", "3030 sayılı Büyük Şehir Kanunu ile aynı Kanunun ek ve değişiklikleri yürürlükten kaldırılmıştır.", [[k(3030), true]]],
    ["işlem önde, liste arkada", "Aşağıdaki kanunlar yürürlükten kaldırılmıştır. a) 915 sayılı Leyli Talebe Hakkında Kanun. b) 1484 sayılı ve 25/5/1938 tarih ve 3400 sayılı kanunlar.", [[k(915), true], [k(1484), true], [k(3400), true]]],
    ["işlem önde, listenin hepsi istisnalı", "Aşağıdaki kanunlar, kadrolara ilişkin hükümleri hariç yürürlükten kaldırılmıştır. a) 4619 sayılı Üniversite Kanunu ile ek ve değişiklikleri, b) 6594 sayılı Kuruluş Kanunu.", [[k(4619), false], [k(6594), false]]],
    ["bir bölüm hükmü", "6326 sayılı Petrol Kanununun bu Kanuna aykırı hükümleri yürürlükten kaldırılmıştır.", [[k(6326), false]]],
  ])("%s", (_, cumle, beklenen) => {
    const b = degisiklikleriBul(`MADDE 1 – ${cumle}`);
    expect(b.map((e) => [e.adres, e.butunuyle])).toEqual(beklenen);
    expect(b.every((e) => e.maddeler === null && e.islem === "kaldirildi" && e.simdi === null)).toBe(true);
  });

  it("istisna tutulan madde kalkmış sayılmaz; istisna fıkradaysa madde değişmiştir", () => {
    expect(ozet("MADDE 1 – 5510 sayılı Kanunun 142 ve 143 üncü, ek 36 ncı ve geçici 20 nci maddeleri hariç diğer maddeleri yürürlükten kaldırılmıştır.")).toEqual([[k(5510), null, "kaldirildi"]]);
    expect(ozet("MADDE 1 – 5510 sayılı Kanunun 14 üncü maddesinin birinci fıkrası hariç diğer fıkraları yürürlükten kaldırılmıştır.")).toEqual([[k(5510), ["14"], "degisti"]]);
  });
});

describe("değişen sayılmayanlar", () => {
  it.each<[string, string]>([
    ["uyarınca", "MADDE 1 – (1) 6502 sayılı Kanunun 5 inci maddesi uyarınca işlem yapılır."],
    ["kapsamında", "MADDE 1 – (1) 5510 sayılı Kanunun 4 üncü maddesinin birinci fıkrasının (a) bendi kapsamında sigortalı olanlar desteklenir."],
    ["hükümlerine göre", "MADDE 1 – (1) Alacak, 6183 sayılı Amme Alacaklarının Tahsil Usulü Hakkında Kanun hükümlerine göre tahsil edilir."],
    ["uygulanmaz", "MADDE 1 – (1) Bu madde kapsamındaki alımlarda 4734 sayılı Kanun hükümleri uygulanmaz."],
    ["bu Kanunla kaldırılan", "GEÇİCİ MADDE 1 – (1) Bu Kanunla yürürlükten kaldırılan 5253 sayılı Kanunun 5 inci maddesine göre verilen izinler geçerlidir."],
    ["atıflar", "MADDE 1 – (1) Mevzuatta 5253 sayılı Kanuna yapılan atıflar bu Kanuna yapılmış sayılır."],
    ["tırnaktaki yeni metin tek başına", "MADDE 1 – “5253 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.”"],
    ["kurul kaldırılır, kanun değil", "MADDE 1 – (1) 2960 sayılı Kanunun 6 ncı maddesine göre kurulan organlar kaldırılmıştır."],
    ["işlem sözü bir şarttır", "MADDE 1 – (1) Projesi değiştirilmiş ve 5346 sayılı Kanunun 3 üncü maddesine göre onaylanmış tesisler bu hükümden yararlanır."],
    ["düzenlenmiştir: anlatım", "MADDE 1 – (1) Usul, 5346 sayılı Kanunun 3 üncü maddesinde düzenlenmiştir."],
    ["onbirinci fıkrası uyarınca", "MADDE 1 – (1) 5346 sayılı Kanunun 3 üncü maddesinin onbirinci fıkrası uyarınca oluşturulan hesap kaldırılmıştır."],
    ["ile ilgili", "MADDE 1 – (1) 5346 sayılı Kanun ile ilgili iş ve işlemler kaldırılmıştır."],
    ["listelenen kanunların yalnız sonuncusu ek alır", "MADDE 1 – (1) 1050 sayılı Muhasebe Kanunu, 6245 sayılı Harcırah Kanunu ve 832 sayılı Sayıştay Kanununa tabi kadrolar kaldırılmıştır."],
    ["yürürlük maddesi", "MADDE 1 – (1) Bu Kanunun 3 üncü maddesi yayımı tarihinde yürürlüğe girer."],
  ])("%s", (_, metin) => expect(degisiklikleriBul(metin)).toEqual([]));

  it("yeni metinde anılan kanun, değişen kanunun yanına yazılmaz", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesine aşağıdaki fıkra eklenmiştir.\n“(9) 6502 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır; 4857 sayılı Kanunun “kıdem” ibaresi değiştirilmiştir.”";
    expect(ozet(M)).toEqual([[k(5510), ["4"], "degisti"]]);
  });

  it.each<[string, string]>([
    ["Kanunla değişik", "5510 sayılı Kanunun 7250 sayılı Kanunla değişik 6 ncı maddesi"],
    ["Kanun ile değişik", "5510 sayılı Kanunun, 1/7/2020 tarihli ve 7250 sayılı Deneme Kanunu ile değişik 6 ncı maddesi"],
    ["Kanunun maddesiyle eklenen", "5510 sayılı Kanunun 7250 sayılı Kanunun 3 üncü maddesiyle eklenen 6 ncı maddesi"],
    ["Kanunun maddesi ile başlığıyla birlikte değiştirilen", "5510 sayılı Kanunun 7250 sayılı Kanunun 3 üncü maddesi ile başlığıyla birlikte değiştirilen 6 ncı maddesi"],
    ["önce değiştiren, sonra değişen", "7250 sayılı Kanunun 3 üncü maddesiyle 5510 sayılı Kanuna eklenen 6 ncı maddesi"],
    ["bu Kanunla değiştirilen", "5510 sayılı Kanunun bu Kanunun 2 nci maddesiyle değiştirilen 6 ncı maddesi"],
    ["ayraçta", "5510 sayılı Kanunun (7250 sayılı Kanunla değişik) 6 ncı maddesi"],
  ])("geçmişe atıf: %s", (_, ozne) => expect(ozet(`MADDE 1 – ${ozne} yürürlükten kaldırılmıştır.`)).toEqual([[k(5510), ["6"], "kaldirildi"]]));
});

describe("tırnak ve satır", () => {
  it.each([
    ["kıvrık", "“", "”"],
    ["düz", '"', '"'],
    ["köşeli", "«", "»"],
    ["kapanışı da açılış imi", "“", "“"],
    ["iki kesme imi", "''", "''"],
  ])("%s tırnak: iç içe ibare ve anılan kanun gizli kalır", (_, a, z) => {
    const M = `MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesinde yer alan ${a}6502 sayılı Kanunun 5 inci maddesi${z} ibaresi ${a}a${z} şeklinde değiştirilmiş ve maddeye aşağıdaki fıkra eklenmiştir.\n${a}(9) Metindeki ${a}kira${z} sözü 4857 sayılı Kanunun 8 inci maddesinden çıkarılmıştır.${z}\nMADDE 2 – 6446 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n${a}GEÇİCİ MADDE 3 – (1) a${z}`;
    expect(ozet(M)).toEqual([
      [k(5510), ["4"], "degisti"],
      [k(6446), ["geçici 3"], "eklendi"],
    ]);
  });

  it("kapanmayan tırnak sonraki maddeyi ve bendi yutmaz", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun;\na) 4 üncü maddesinde yer alan “kira ibaresi “bedel” şeklinde değiştirilmiştir.\nb) 5 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 2 – 6446 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 3 – (1) a\nMADDE 3 – 4857 sayılı Kanunun 8 inci maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(5510), ["4"], "degisti"],
      [k(5510), ["5"], "kaldirildi"],
      [k(6446), ["geçici 3"], "eklendi"],
      [k(4857), ["8"], "kaldirildi"],
    ]);
  });

  it("biri kapanmayan, biri açılmayan iki tırnak arasındaki kanunlar yutulmaz", () => {
    const M = "MADDE 1 – 5510 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 3 – (1) a\nMADDE 2 – 4857 sayılı Kanunun 8 inci maddesi yürürlükten kaldırılmıştır.\nMADDE 3 – 6446 sayılı Kanunun 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\nMADDE 5 – (1) b”";
    expect(ozet(M)).toEqual([
      [k(5510), ["geçici 3"], "eklendi"],
      [k(4857), ["8"], "kaldirildi"],
      [k(6446), ["5"], "degisti"],
    ]);
  });

  it("tırnaktaki maddeler kendi maddesi sanılmaz", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun 2 nci ve 3 üncü maddeleri aşağıdaki şekilde değiştirilmiştir.\n“MADDE 2 – (1) a\nMADDE 3 – (1) b”\nMADDE 2 – Aynı Kanunun 9 uncu maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(5510), ["2", "3"], "degisti"],
      [k(5510), ["9"], "kaldirildi"],
    ]);
  });

  it("yeni metin tırnaksız yazılmışsa da numarası okunur", () => {
    const M = "MADDE 1 – 5510 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\nGEÇİCİ MADDE 3 – (1) a\nMADDE 2 – 4857 sayılı Kanunun 8 inci maddesi yürürlükten kaldırılmıştır.";
    expect(ozet(M)).toEqual([
      [k(5510), ["geçici 3"], "eklendi"],
      [k(4857), ["8"], "kaldirildi"],
    ]);
  });

  it("satır ortasında bölünmüş sözcükler ve satır sonları", () => {
    const M = "MADDE 1 – 5510 sayı lı Sosyal Sigortalar\nKanunu nun 4 ün cü mad- desinin birinci fık rası aşağı daki şekilde değiştiril miştir.\n“(1) a”\nMADDE 2 – 54 34 sayılı Kanu\nna aşağıdaki geçi ci mad de ek lenmiştir.\n“GEÇİCİ MADDE 3 – (1) a”";
    expect(ozet(M)).toEqual([
      [k(5510), ["4"], "degisti"],
      [k(5434), ["geçici 3"], "eklendi"],
    ]);
  });

  it("boşluk ve biçim: bölünmez boşluk, yumuşak tire, ayrışık harf, büyük harf", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun 4 üncü mad­desinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“a”\nMADDE 2 – 5434 SAYILI KANUNUN 5 İNCİ MADDESİ YÜRÜRLÜKTEN KALDIRILMIŞTIR.";
    const beklenen = [
      [k(5510), ["4"], "degisti"],
      [k(5434), ["5"], "kaldirildi"],
    ];
    expect(ozet(M)).toEqual(beklenen);
    expect(ozet(M.normalize("NFD"))).toEqual(beklenen);
  });

  it("maddesiz metin de okunur", () => {
    expect(ozet("5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.")).toEqual([[k(5510), ["4"], "kaldirildi"]]);
  });
});

describe("uzun ve karışık cümleler", () => {
  it.each<[string, string, Ozet[]]>([
    ["harfli maddeler", "5510 sayılı Kanunun 4/A, 4/B ve 4/C maddeleri yürürlükten kaldırılmıştır.", [[k(5510), ["4/A", "4/B", "4/C"], "kaldirildi"]]],
    ["küçük harfli madde", "2004 sayılı Kanunun 8/a maddesinin ikinci fıkrası, 88 inci maddesinin dördüncü fıkrası ve 106 ncı maddesi yürürlükten kaldırılmıştır.", [
      [k(2004), ["8/A", "88"], "degisti"],
      [k(2004), ["106"], "kaldirildi"],
    ]],
    ["numaralı yeni madde ile geçici madde", "6362 sayılı Kanunun 35/B maddesinden sonra gelmek üzere aşağıdaki 35/C maddesi ile geçici 9 uncu madde eklenmiştir.\n“MADDE 35/C – (1) a”\n“GEÇİCİ MADDE 9 – (1) b”", [[k(6362), ["35/C", "geçici 9"], "eklendi"]]],
    ["başka kanunun eklediği madde", "7524 sayılı Kanunun 35 inci maddesi ile 5520 sayılı Kanuna eklenen 32/C maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) a”", [[k(5520), ["32/C"], "degisti"]]],
    ["üç işlem, noktalı virgülle", "5510 sayılı Kanunun 4 üncü maddesinin birinci fıkrasında yer alan “a” ibaresi “b” şeklinde değiştirilmiş; aynı maddenin ikinci fıkrası ile 7 nci maddesinin üçüncü fıkrası yürürlükten kaldırılmış; 9 uncu maddesine aşağıdaki fıkra eklenmiştir.\n“(2) a”", [
      [k(5510), ["4"], "degisti"],
      [k(5510), ["4", "7"], "degisti"],
      [k(5510), ["9"], "degisti"],
    ]],
    ["aynı madde başka maddeyle birlikte", "5510 sayılı Kanunun 4 üncü maddesinin birinci fıkrası ile aynı maddenin üçüncü fıkrası ve 7 nci maddesi yürürlükten kaldırılmıştır.", [
      [k(5510), ["4"], "degisti"],
      [k(5510), ["7"], "kaldirildi"],
    ]],
    ["aynı madde, sonraki maddede", "5510 sayılı Kanunun 4 üncü maddesinin birinci fıkrası yürürlükten kaldırılmıştır.\nMADDE 2 – Aynı Kanunun aynı maddesine aşağıdaki fıkra eklenmiştir.\n“(9) a”", [[k(5510), ["4"], "degisti"]]],
    ["aynı maddeler", "5510 sayılı Kanunun 4 ve 5 inci maddelerinin birinci fıkraları değiştirilmiş, aynı maddelerin ikinci fıkraları ile 9 uncu maddesinin son fıkrası yürürlükten kaldırılmıştır.", [
      [k(5510), ["4", "5"], "degisti"],
      [k(5510), ["4", "5", "9"], "degisti"],
    ]],
    ["arada anılan madde varsa «aynı madde» ona bağlanmaz", "5510 sayılı Kanunun 4 üncü maddesinin birinci fıkrası, 6 ncı maddesi uyarınca belirlenen usule göre aynı maddenin ikinci fıkrası ile birlikte değiştirilmiştir.", [[k(5510), ["4"], "degisti"]]],
    ["iptal edilen madde yeniden düzenlenir", "6100 sayılı Kanunun Anayasa Mahkemesince iptal edilen 20 nci maddesinin birinci fıkrası aşağıdaki şekilde yeniden düzenlenmiştir.\n“a”", [[k(6100), ["20"], "degisti"]]],
    ["yeni metinde başka kanun", "5271 sayılı Kanunun 100 üncü maddesinin üçüncü fıkrasının (a) bendine (13) numaralı alt bendinden sonra gelmek üzere aşağıdaki alt bent eklenmiştir.\n“14. 5237 sayılı Kanunun 158 inci maddesi”", [[k(5271), ["100"], "degisti"]]],
    ["değişiklik kanununun kendisi değişir", "7420 sayılı Gelir Vergisi Kanunu ile Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılmasına Dair Kanunun geçici 1 inci maddesinin birinci fıkrasında yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.", [[k(7420), ["geçici 1"], "degisti"]]],
    ["geçerlilik günü olan kaldırma", "5393 sayılı Kanunun 73 üncü maddesinin onüçüncü fıkrası 1/1/2027 tarihinden geçerli olmak üzere yürürlükten kaldırılmıştır.", [[k(5393), ["73"], "degisti"]]],
    ["yürürlükten kaldırılma yalnız gerekçe", "6183 sayılı Kanunun 48 inci maddesinde yer alan “x” ibaresinin yürürlükten kaldırılması nedeniyle 5 inci maddesi uygulanmaz.", []],
  ])("%s", (_, cumle, beklenen) => expect(ozet(`MADDE 1 – ${cumle}`)).toEqual(beklenen));

  it("adında kararname geçen kanun, numarası son KHK’den büyükse kanundur", () => {
    expect(ozet("MADDE 1 – 3146 sayılı Deneme Bakanlığının Teşkilat ve Görevleri Hakkında Kanun Hükmünde Kararnamenin 5 inci maddesi yürürlükten kaldırılmıştır.")).toEqual([[k(3146), ["5"], "kaldirildi"]]);
    expect(ozet("MADDE 1 – 703 sayılı Kanun Hükmünde Kararnamenin 5 inci maddesi yürürlükten kaldırılmıştır.")).toEqual([["tr://khk/703", ["5"], "kaldirildi"]]);
  });
});

describe("maddenin bütünü mü, bölümü mü", () => {
  it.each<[string, string, Ozet[]]>([
    ["bağlaçtan sonraki bölüm maddenin parçası değildir", "MADDE 10 – 2860 sayılı Yardım Toplama Kanununun Beşinci Bölümünde yer alan 21, 22 ve 23 üncü maddeleri ve Altıncı Bölümde yer alan 29 uncu maddenin ikinci fıkrası yürürlükten kaldırılmıştır.", [
      [k(2860), ["21", "22", "23"], "kaldirildi"],
      [k(2860), ["29"], "degisti"],
    ]],
    ["başlığı yazılan madde", "MADDE 1 – 5510 sayılı Kanunun 7 nci madde başlığı “a” şeklinde değiştirilmiştir.", [[k(5510), ["7"], "degisti"]]],
    ["«hükümleri hariç» sayılan maddeleri dışarıda bırakır", "MADDE 9 – 506 sayılı Sosyal Sigortalar Kanununun 33 üncü maddesinin (C) bendi ile 123 üncü maddesinin ikinci fıkrası ve Kurumun hizmet satın almasına ilişkin hükümleri hariç, diğer kuruluşların mevzuatındaki hükümler yürürlükten kaldırılmıştır.", [[k(506), null, "kaldirildi"]]],
    ["numarası atlayan madde başlığı atıf değildir", "MADDE 47 – Ekli (1) sayılı listede yer alan kadrolar ihdas edilerek 190 sayılı Kanun Hükmünde Kararnamenin eki (I) sayılı cetvelin ilgili bölümüne eklenmiştir.\nMADDE 50- a) 506 sayılı Kanunun ek 37 nci maddesi,\nb) 6762 sayılı Kanunun 668 inci maddesinin üçüncü fıkrası,\nyürürlükten kaldırılmıştır.\nMADDE 51- Bu Kanun yayımı tarihinde yürürlüğe girer.", [
      ["tr://khk/190", ["ek cetvel"], "degisti"],
      [k(506), ["ek 37"], "kaldirildi"],
      [k(6762), ["668"], "degisti"],
    ]],
  ])("%s", (_, metin, beklenen) => expect(ozet(metin)).toEqual(beklenen));
});

describe("bütünüyle kaldırma yalnız açıkça yazıyorsa", () => {
  const tam = (metin: string): [string | null, string[] | null, string, boolean][] => degisiklikleriBul(metin).map((e) => [e.adres ?? e.ad, e.maddeler, e.islem, e.butunuyle]);
  it.each<[string, string, [string | null, string[] | null, string, boolean][]]>([
    ["kanunla kurulan kurum kalkar", "MADDE 1 – 29/4/1999 tarihli ve 4321 sayılı Deneme Ofisi Kanunu ile kurulan Deneme Ofisi Genel Müdürlüğü, teşkilatı ile birlikte kaldırılmıştır.", [[k(4321), null, "degisti", false]]],
    ["eki listeden çıkarma", "MADDE 2 – (1) Ekli (5) sayılı listede yer alan görevliler 15/8/2016 tarihli ve 672 sayılı Deneme Tedbirlerine Dair Kanun Hükmünde Kararname ile 3/10/2016 tarihli ve 675 sayılı Bazı Deneme Tedbirleri Hakkında Kanun Hükmünde Kararnamenin eki listelerin ilgili sıralarından çıkarılmıştır.", [
      ["tr://khk/672", null, "degisti", false],
      ["tr://khk/675", ["ek cetvel"], "degisti", false],
    ]],
    ["«ile» bağlı kanun, çıkarılan ibare", "MADDE 1 – 5018 sayılı Kanun ile 6085 sayılı Kanunun 5 inci maddesinde yer alan “x” ibaresi madde metninden çıkarılmıştır.", [
      [k(5018), null, "degisti", false],
      [k(6085), ["5"], "degisti", false],
    ]],
    ["kanuna bağlı kadrolar kalkar", "MADDE 14 – 4862 sayılı Kanun ile bu Kanunun eklerine bağlı kadro cetvellerindeki kadrolar kaldırılmış ve onların yerine bu Kanuna bağlı (1) sayılı cetvel eklenmiştir.", [[k(4862), null, "degisti", false]]],
    ["kararla kurulan kurum kalkar", "MADDE 3 – 26/1/1998 tarihli ve 98/6477 sayılı Bakanlar Kurulu Kararı ile kurulan Deneme Müdürlüğü kaldırılmıştır.", [["98/6477 sayılı Bakanlar Kurulu Kararı", null, "degisti", false]]],
    ["yürürlükten kaldırılmıştır", "MADDE 1 – 5253 sayılı Dernekler Kanunu ile 2908 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", [
      [k(5253), null, "kaldirildi", true],
      [k(2908), ["5"], "kaldirildi", false],
    ]],
    ["ek ve değişiklikleriyle", "MADDE 1 – 5253 sayılı Dernekler Kanunu, bütün ek ve değişiklikleriyle birlikte yürürlükten kaldırılmıştır.", [[k(5253), null, "kaldirildi", true]]],
    ["ek ve tadilleri ile birlikte kaldırılmıştır", "MADDE 18 – 15/5/1940 tarihli ve 3827 sayılı Deneme Vasıtaları Hakkında Kanun ek ve tadilleri ile birlikte kaldırılmıştır.", [[k(3827), null, "kaldirildi", true]]],
    ["kanun ile ona dayananlar", "MADDE 6 – 2/1/1961 tarihli ve 197 sayılı Kanun ile buna dayanılarak yürürlüğe konulan Bakanlar Kurulu kararları yürürlükten kaldırılmıştır.", [[k(197), null, "kaldirildi", true]]],
    ["virgülle ayrılan kanun ve başka kanundaki ibare", "MADDE 47 – (1) 11/2/1964 tarihli ve 403 sayılı Türk Vatandaşlığı Kanunu, 5490 sayılı Nüfus Hizmetleri Kanununun 22 nci maddesinin ikinci fıkrasında geçen “il ve ilçe” ibaresi yürürlükten kaldırılmıştır.", [
      [k(403), null, "kaldirildi", true],
      [k(5490), ["22"], "degisti", false],
    ]],
    ["fıkrayla birlikte kaldırılmıştır", "MADDE 14 – 2654 sayılı Kanun ve 6968 sayılı Kanunun 29 uncu maddesinin son fıkrası kaldırılmıştır.", [
      [k(2654), null, "kaldirildi", true],
      [k(6968), ["29"], "degisti", false],
    ]],
    ["«Kanunuyla ekleri»", "MADDE 39 – 5654 sayılı Kanun hariç, 3519 sayılı Pasaport Kanunuyla ekleri yürürlükten kaldırılmıştır.", [[k(3519), null, "kaldirildi", true]]],
    ["hemen ardında kaldırılmıştır", "MADDE 1 – 4871 sayılı Deneme Kanunu kaldırılmıştır.", [[k(4871), null, "kaldirildi", true]]],
    ["ilga", "MADDE 1 – 4871 sayılı Deneme Kanunu ilga edilmiştir.", [[k(4871), null, "kaldirildi", true]]],
    ["başka kanunla kalkmamış olan hükümler", "MADDE 38 – 2525 sayılı Deneme Kanununun 4721 sayılı Deneme Kanunu ile yürürlükten kaldırılmamış olan hükümleri kaldırılmıştır.", [[k(2525), null, "degisti", false]]],
    ["değiştirilmiş olan madde", "MADDE 1 – 5510 sayılı Kanunun 7318 sayılı Kanun ile değiştirilmiş olan 5 inci maddesi yürürlükten kaldırılmıştır.", [[k(5510), ["5"], "kaldirildi", false]]],
    ["liste", "MADDE 1 – Aşağıdaki kanunlar yürürlükten kaldırılmıştır:\na) 5253 sayılı Dernekler Kanunu,\nb) 2908 sayılı Deneme Kanunu.", [
      [k(5253), null, "kaldirildi", true],
      [k(2908), null, "kaldirildi", true],
    ]],
  ])("%s", (_, metin, beklenen) => expect(tam(metin)).toEqual(beklenen));

  it("söz tamlayanla sürüyorsa kalkan o kanun değildir", () => {
    const M = "MADDE 38 – 30 Ocak 1926 tarihli Kanunun Kanunu Medeni ile Kanunu Medeninin tatbikına ait kanun ve Borçlar Kanunu ile ortadan kalkmamış olan hükümleriyle başka kanunların bu Kanuna uygun olmayan hükümleri kaldırılmıştır.";
    expect(tam(M).filter((e) => e[3])).toEqual([]);
    expect(tam(M).map((e) => e[0])).not.toContain("Borçlar Kanunu");
  });

  it("istisna tutulan kanun etkilenmez", () => {
    const M = "MADDE 4 – (1) Kanunlarda gösterilen para cezaları;\na) 2918 sayılı Karayolları Trafik Kanunu istisna olmak üzere, 1980 yılından önce yürürlüğe girmiş kanunlardaki para cezaları yirmidokuz katına,\nb) Diğer kanunlardaki para cezaları iki katına,\nÇıkarılmıştır.";
    expect(ozet(M).map((e) => e[0])).not.toContain(k(2918));
    expect(ozet(M)).toEqual([[null, null, "degisti"]]);
  });
});

describe("ek cetvel, liste, tarife", () => {
  it.each<[string, string, Ozet[]]>([
    ["ayrı bentte", "MADDE 5 – 4760 sayılı Özel Tüketim Vergisi Kanununun;\na) 7 nci maddesi yürürlükten kaldırılmıştır.\nb) Eki (II) sayılı listenin 87.03 G.T.İ.P. numaralı sırası yürürlükten kaldırılmıştır.", [
      [k(4760), ["7"], "kaldirildi"],
      [k(4760), ["ek cetvel"], "degisti"],
    ]],
    ["aynı cümlede", "MADDE 1 – 657 sayılı Devlet Memurları Kanununun 36 ncı maddesinin birinci fıkrasında, 152 nci maddesinin (A) bendinde ve eki (I) sayılı Ek Gösterge Cetvelinin “I-Genel” bölümünde yer alan “a” ibareleri “b” şeklinde değiştirilmiştir.", [
      [k(657), ["36", "152"], "degisti"],
      [k(657), ["ek cetvel"], "degisti"],
    ]],
    ["bağlı tarife", "MADDE 1 – 492 sayılı Harçlar Kanununun 123 üncü maddesinin son fıkrası yürürlükten kaldırılmış, Kanuna bağlı (1) sayılı tarifenin (A) bölümü aşağıdaki şekilde değiştirilmiştir.\n“a”", [
      [k(492), ["123"], "degisti"],
      [k(492), ["ek cetvel"], "degisti"],
    ]],
    ["önce cetvel, sonra madde", "MADDE 1 – 5018 sayılı Kanuna ekli (I) sayılı cetvele aşağıdaki sıra eklenmiş ve 5 inci maddesi yürürlükten kaldırılmıştır.\n“a”", [
      [k(5018), ["ek cetvel"], "degisti"],
      [k(5018), ["5"], "kaldirildi"],
    ]],
    ["numarasız cetvel", "MADDE 1 – 5018 sayılı Kanunun Deneme Kurumlarına ait cetvelinde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.", [[k(5018), ["ek cetvel"], "degisti"]]],
    ["ekindeki kuruluşlar listesinden çıkarma", "MADDE 1 – Deneme Genel Müdürlüğü, 233 sayılı Kanun Hükmünde Kararnamenin ekindeki “B – Kuruluşlar” bölümünde yer alan kuruluşlar listesinden çıkarılmıştır.", [["tr://khk/233", ["ek cetvel"], "degisti"]]],
    ["yeni cetvel", "MADDE 1 – 4760 sayılı Kanuna aşağıdaki (V) sayılı liste eklenmiştir.\n“(V) SAYILI LİSTE”", [[k(4760), ["ek cetvel"], "eklendi"]]],
    ["yeni cetvel, numarasız", "MADDE 1 – 5018 sayılı Kanuna aşağıdaki cetvel eklenmiştir.\n“CETVEL”", [[k(5018), ["ek cetvel"], "eklendi"]]],
    ["yeni cetvel, öncekinden sonra", "MADDE 1 – 5018 sayılı Kanuna ekli (IV) sayılı cetvelden sonra gelmek üzere ekteki (V) sayılı cetvel eklenmiştir.", [[k(5018), ["ek cetvel"], "eklendi"]]],
    ["yeni cetvel, «olarak»", "MADDE 1 – 5018 sayılı Kanuna ekteki liste (VI) sayılı cetvel olarak eklenmiştir.", [[k(5018), ["ek cetvel"], "eklendi"]]],
    ["yeni cetvel, değiştirenin eki", "MADDE 1 – 5018 sayılı Kanuna bu Kanuna ekli (1) sayılı cetvel eklenmiştir.", [[k(5018), ["ek cetvel"], "eklendi"]]],
    ["var olan cetvele bölüm ve tablo eklemek yeni cetvel değildir", "MADDE 1 – 190 sayılı Kanun Hükmünde Kararnamenin eki (I) sayılı cetvele Deneme Başkanlığı bölümü olarak eklenmiştir.\nMADDE 2 – 5018 sayılı Kanuna ekli (I) sayılı cetvelin sonuna aşağıdaki tablo eklenmiştir.\n“a”", [
      ["tr://khk/190", ["ek cetvel"], "degisti"],
      [k(5018), ["ek cetvel"], "degisti"],
    ]],
    ["yeni madde ve yeni cetvel", "MADDE 1 – 5018 sayılı Kanuna aşağıdaki geçici madde ve (VI) sayılı cetvel eklenmiştir.\n“GEÇİCİ MADDE 9 – (1) a”\n“(VI) SAYILI CETVEL”", [
      [k(5018), ["ek cetvel"], "eklendi"],
      [k(5018), ["geçici 9"], "eklendi"],
    ]],
    ["yeni cetvel ve yeni madde", "MADDE 1 – 5018 sayılı Kanuna (VI) sayılı cetvel ve aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 9 – (1) a”", [
      [k(5018), ["ek cetvel"], "eklendi"],
      [k(5018), ["geçici 9"], "eklendi"],
    ]],
    ["cetvele sıra ve yeni madde", "MADDE 1 – 5018 sayılı Kanuna ekli (I) sayılı cetvele “a” sırası ve Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 9 – (1) a”", [
      [k(5018), ["ek cetvel"], "degisti"],
      [k(5018), ["geçici 9"], "eklendi"],
    ]],
    ["cetvelin bütünü kalkar", "MADDE 1 – 492 sayılı Harçlar Kanununa bağlı (9) sayılı tarife yürürlükten kaldırılmıştır.", [[k(492), ["ek cetvel"], "kaldirildi"]]],
    ["tarifenin bölümü kalkar", "MADDE 1 – 492 sayılı Harçlar Kanununa bağlı (9) sayılı tarifenin (B) bölümü yürürlükten kaldırılmıştır.", [[k(492), ["ek cetvel"], "degisti"]]],
    ["cetveldeki kadrolar kalkar", "MADDE 1 – 4862 sayılı Kanuna bağlı (1) sayılı cetvel kadroları kaldırılmıştır.", [[k(4862), ["ek cetvel"], "degisti"]]],
    ["tanınmayan yüklem", "MADDE 1 – 5018 sayılı Kanuna ekli (I) sayılı cetvel (II) sayılı cetvelle kaynaştırılmıştır.", [[k(5018), ["ek cetvel"], "degisti"]]],
    ["maddeleri sayan tablo ek değildir", "MADDE 1 – 5510 sayılı Kanunun aşağıdaki tabloda gösterilen maddelerindeki “a” ibareleri “b” şeklinde değiştirilmiştir.", [[k(5510), null, "degisti"]]],
    ["cetvel olmayan ek", "MADDE 1 – 5510 sayılı Kanunun ekinde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.", [[k(5510), null, "degisti"]]],
    ["değiştiren kanunun kendi eki sayılmaz", "MADDE 1 – 5018 sayılı Kanunun 5 inci maddesinde yer alan “a” ibaresi “b” şeklinde değiştirilmiş ve bu Kanuna ekli (1) sayılı cetvelde gösterilen kadrolar ihdas edilmiştir.", [[k(5018), ["5"], "degisti"]]],
    ["maddenin içindeki tablo ek değildir", "MADDE 1 – 5018 sayılı Kanunun 5 inci maddesinde yer alan tablo aşağıdaki şekilde değiştirilmiştir.\n“a”", [[k(5018), ["5"], "degisti"]]],
  ])("%s", (_, metin, beklenen) => expect(ozet(metin)).toEqual(beklenen));

  it("cetvel kaydı kendi yeni metnini taşır", () => {
    const [, cetvel] = degisiklikleriBul("MADDE 5 – 4760 sayılı Kanunun;\na) 7 nci maddesi yürürlükten kaldırılmıştır.\nb) Eki (II) sayılı liste aşağıdaki şekilde değiştirilmiştir.\n“Yeni liste”");
    expect(cetvel).toMatchObject({ maddeler: ["ek cetvel"], simdi: "Yeni liste", butunuyle: false });
  });
});

describe("yürürlük maddesi", () => {
  it.each([
    ["bölüm bölüm yürürlük", "MADDE 52 – (1) Bu Kanunun;\na) 21 inci maddesinin 193 sayılı Kanunun geçici 72 nci maddesinde yer alan “2019” ibaresini “2023” şeklinde değiştiren hükmü 1/1/2027 tarihinde,\nb) 23 üncü, 25 inci, 27 nci ve 28 inci maddeleri yayımını izleyen ay başında,\nc) 39 uncu maddesiyle 1319 sayılı Kanunun aşağıdaki şekilde değiştirilen 44 üncü maddesi ile 40 ıncı maddesi yayımı tarihinde,\nyürürlüğe girer."],
    ["tek cümle", "MADDE 9 – (1) Bu Kanunun 5 inci maddesiyle 5510 sayılı Kanunun 4 üncü maddesine eklenen “x” ibaresi 1/1/2027 tarihinde, diğer maddeleri yayımı tarihinde yürürlüğe girer."],
  ])("%s", (_, metin) => expect(ozet(metin)).toEqual([]));

  it("yürürlüğü de yazan değişiklik maddesi okunur", () => {
    expect(ozet("MADDE 5 – 6331 sayılı Kanunun 38 inci maddesinin birinci fıkrası yürürlükten kaldırılmıştır. Bu madde yayımı tarihinde yürürlüğe girer.")).toEqual([[k(6331), ["38"], "degisti"]]);
    expect(ozet("MADDE 5 – Bu Kanunun yürürlüğe girdiği tarihte 6331 sayılı Kanunun 38 inci maddesi yürürlükten kaldırılmıştır. Bu Kanun yayımı tarihinde yürürlüğe girer.")).toEqual([[k(6331), ["38"], "kaldirildi"]]);
  });
});

describe("düzenlemenin adı", () => {
  it.each<[string, string, Ozet[]]>([
    ["içinde küçük harfli «N sayılı», KHK", "MADDE 191 – (1) 22/9/1995 tarihli ve 566 sayılı Patent Haklarının Korunması Hakkında 551 sayılı Kanun Hükmünde Kararnamede Değişiklik Yapılmasına İlişkin Kanun Hükmünde Kararname yürürlükten kaldırılmıştır.", [["tr://khk/566", null, "kaldirildi"]]],
    ["içinde küçük harfli «N sayılı», kanun", "MADDE 1 – 7331 sayılı Yargı Hizmetleri ile 5271 sayılı Ceza Muhakemesi Kanununda Değişiklik Yapılmasına Dair Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", [[k(7331), ["5"], "kaldirildi"]]],
    ["içinde tarih ve numara", "MADDE 1 – 7331 sayılı Yargı Hizmetleri ile 4/12/2004 tarihli ve 5271 sayılı Ceza Muhakemesi Kanununda Değişiklik Yapılmasına Dair Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", [[k(7331), ["5"], "kaldirildi"]]],
    ["içinde kısaltma", "MADDE 1 – 7331 sayılı Yargı Hizmetleri ile 5271 sayılı CMK’da Değişiklik Yapılmasına Dair Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", [[k(7331), ["5"], "kaldirildi"]]],
    ["başka KHK’nin maddelerini kaldıran KHK", "MADDE 7 – 22/1/1990 tarihli ve 399 sayılı Kamu İktisadi Teşebbüsleri Personel Rejiminin Düzenlenmesi ve 233 sayılı Kanun Hükmünde Kararnamenin Bazı Maddelerinin Yürürlükten Kaldırılmasına Dair Kanun Hükmünde Kararnamenin 5 inci maddesi yürürlükten kaldırılmıştır.", [["tr://khk/399", ["5"], "kaldirildi"]]],
    ["başka kanunun maddesini kaldıran kanun", "MADDE 1 – 3717 sayılı Adli Personele Yol Gideri Verilmesi ile 492 sayılı Harçlar Kanununun Bir Maddesinin Yürürlükten Kaldırılması Hakkında Kanunun 2 nci maddesinin altıncı fıkrası yürürlükten kaldırılmıştır.", [[k(3717), ["2"], "degisti"]]],
    ["başka kanuna bent ekleyen kanun", "MADDE 11 – 3230 sayılı Tanıtma Fonu Teşkili ile 11/7/1939 tarihli ve 3670 sayılı Milli Piyango Teşkiline Dair Kanunun 4 üncü Maddesine Bir Bent Eklenmesi Hakkında Kanunun 3 üncü maddesinin (a) bendi yürürlükten kaldırılmıştır.", [[k(3230), ["3"], "degisti"]]],
    ["ek kanun", "MADDE 12 – 6126 sayılı Memur Meskenleri İnşası Hakkında 4626 sayılı Kanuna Ek Kanun yürürlükten kaldırılmıştır.", [[k(6126), null, "kaldirildi"]]],
    ["«7 sayılı fıkraları» kanun numarası değildir", "MADDE 7 – 1324 sayılı Damga Resmi Kanununun 44 üncü maddesinin 5 ve 7 sayılı fıkraları ve 30/6/1934 tarih ve 2549 sayılı Kanun ile 3356 sayılı Kanunun ikinci maddesi yürürlükten kaldırılmıştır.", [
      [k(1324), ["44"], "degisti"],
      [k(2549), null, "kaldirildi"],
      [k(3356), ["2"], "kaldirildi"],
    ]],
    ["numaraları tarihleriyle sayılan kanunlar", "MADDE 69 – 12/2/1937 tarihli, 3133 sayılı, 12/6/1943 tarihli, 4431 sayılı, 4/2/1948 tarihli, 5167 sayılı kanunlar ile 7129 sayılı Bankalar Kanununun 33 üncü maddesi yürürlükten kaldırılmıştır.", [
      [k(3133), null, "kaldirildi"],
      [k(4431), null, "kaldirildi"],
      [k(5167), null, "kaldirildi"],
      [k(7129), ["33"], "kaldirildi"],
    ]],
    ["tarihi numarasından sonra", "MADDE 44 – İspirto inhisarı hakkındaki 790 sayılı ve 22/3/1926 tarihli Kanun ile 1918 sayılı Kanunun 63 üncü maddesi yürürlükten kaldırılmıştır.", [
      [k(790), null, "kaldirildi"],
      [k(1918), ["63"], "kaldirildi"],
    ]],
    ["yazıyla tarihli liste", "MADDE 5 – 2 Ağustos 1944 tarihli ve 4637 sayılı ve 15 Haziran 1942 tarihli ve 4260 sayılı Kanunun 8 inci maddesi yürürlükten kaldırılmıştır.", [
      [k(4637), null, "degisti"],
      [k(4260), ["8"], "kaldirildi"],
    ]],
    ["adı virgülle birkaç kanun sayan kanun", "MADDE 1 – 16/8/1997 tarihli ve 4306 sayılı Deneme Eğitimi Kanunu, Örnek Temel Kanunu, Örnek Bakanlığının Teşkilat ve Görevleri Hakkında Kanun ile 24/3/1988 tarihli ve 3418 sayılı Kanunda Değişiklik Yapılması ve Bazı İşlemlerden Katkı Payı Alınması Hakkında Kanunun geçici 1 inci maddesinin (A) fıkrası yürürlükten kaldırılmıştır.", [[k(4306), ["geçici 1"], "degisti"]]],
    ["virgülle sayılan numaralı kanunlar ayrı kalır", "MADDE 1 – 5253 sayılı Dernekler Kanunu, 2908 sayılı Deneme Kanunu ile 3418 sayılı Kanunda Değişiklik Yapılması Hakkında Kanunun 1 inci maddesi yürürlükten kaldırılmıştır.", [
      [k(5253), null, "kaldirildi"],
      [k(2908), null, "kaldirildi"],
      [k(3418), ["1"], "kaldirildi"],
    ]],
    ["dipnot rakamı alt satırdaki numaraya eklenmez", "MADDE 16 – Kadrolar ihdas edilmiş sayılır.2\n190 sayılı Kanun Hükmünde Kararnamenin 5 inci maddesi yürürlükten kaldırılmıştır.", [["tr://khk/190", ["5"], "kaldirildi"]]],
    ["bölünmüş numara aynı satırdaysa birleşir", "MADDE 16 – 54 34 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", [[k(5434), ["5"], "kaldirildi"]]],
    ["küçük harfle anlatılan değişiklik kanunu", "MADDE 1 – 5510 sayılı Kanunda değişiklik yapılmasına dair 7318 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", [[k(7318), ["5"], "kaldirildi"]]],
    ["küçük harfle anlatılan, tarihi de yazılı değişiklik kanunu", "MADDE 1 – 5510 sayılı Kanunda değişiklik yapılmasına dair 25/5/2021 tarihli ve 7318 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.", [[k(7318), ["5"], "kaldirildi"]]],
    ["ardından numara gelmeyen «değişiklik yapılması hakkında Kanun»: madde bir önceki kanuna yapışmaz", "MADDE 1 – 1846 sayılı Kanuna bağlı cetvel ile 3135 sayılı Kanunda değişiklik yapılması hakkında Kanunun 1 inci maddesi yürürlükten kaldırılmıştır.", [
      [k(1846), ["ek cetvel"], "kaldirildi"],
      [k(3135), ["1"], "kaldirildi"],
    ]],
    ["bazı kanunları kaldıran kanun", "MADDE 1 – 7333 sayılı Deneme Kanunu ile Bazı Kanunların Yürürlükten Kaldırılması Hakkında Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.", [[k(7333), ["4"], "kaldirildi"]]],
    ["«Kanun» sözü sondaki kanunda ortak: ilki düşmez", "MADDE 1 – 2886 sayılı Devlet İhale ve 1050 sayılı Muhasebei Umumiye Kanununun 5 inci maddesi yürürlükten kaldırılmıştır.", [
      [k(2886), null, "degisti"],
      [k(1050), ["5"], "kaldirildi"],
    ]],
    ["KHK’yi değiştirerek kabul eden kanun", "MADDE 1 – 6749 sayılı Olağanüstü Hal Kapsamında Alınan Tedbirlere İlişkin Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanunun 4 üncü maddesinin ikinci fıkrası yürürlükten kaldırılmıştır.", [[k(6749), ["4"], "degisti"]]],
    ["«Hakkında» ile", "MADDE 1 – 6755 sayılı Deneme Tedbirlerine Dair Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesi Hakkında Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.", [[k(6755), ["4"], "kaldirildi"]]],
    ["kararnameyi kabul eden kanun", "MADDE 1 – 7145 sayılı Deneme Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinin Kabul Edilmesine Dair Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.", [[k(7145), ["4"], "kaldirildi"]]],
    ["adın içindeki ayraç adı bitirmez", "MADDE 1 – 7079 sayılı Olağanüstü Hal Kapsamında Bazı Düzenlemeler Yapılması Hakkında Kanun Hükmünde Kararnamenin (KHK/694) Değiştirilerek Kabul Edilmesine Dair Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.", [[k(7079), ["4"], "kaldirildi"]]],
    ["ayraç adın başında", "MADDE 1 – 7333 sayılı Deneme (Örnek) Usulleri Hakkında Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.", [[k(7333), ["4"], "kaldirildi"]]],
    ["addan sonraki ayraç ada girmez", "MADDE 1 – 703 sayılı Kanun Hükmünde Kararnamenin (mülga) 5 inci maddesi yürürlükten kaldırılmıştır.", [["tr://khk/703", ["5"], "kaldirildi"]]],
  ])("%s", (_, metin, beklenen) => expect(ozet(metin)).toEqual(beklenen));
});

describe("az görülen işlem sözleri", () => {
  it.each<[string, string, Ozet[]]>([
    ["yerine konulmuştur", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinde yer alan “x” ibaresi yerine “y” ibaresi konulmuştur.", [[k(5510), ["7"], "degisti"]]],
    ["kaldırılmış ve yerine konulmuştur", "MADDE 23 – 4926 sayılı Kanuna bağlı (1) sayılı cetvelin Deneme Müdürlüğü başlığı altındaki kadroları kaldırılmış ve yerine, bağlı (2) sayılı cetvelde yazılı kadrolar konulmuştur.", [[k(4926), ["ek cetvel"], "degisti"]]],
    ["değiştirenleri sayılan cetvel", "MADDE 26 – 11/2/1946 tarih ve 4862 sayılı Kanunun, 16/6/1947 tarih ve 5087, 19/4/1948 tarih ve 5194, 1/8/1951 tarih ve 5825 sayılı kanunlarla muaddel (1) sayılı cetvelinden Deneme Müdürlüğü kadroları kaldırılmış, bunların yerine bu Kanuna bağlı cetvelde gösterilen kadrolar konulmuştur.", [[k(4862), ["ek cetvel"], "degisti"]]],
    ["çıkarılmış ve ihdas edilmiştir", "MADDE 2 – Ekli (1) sayılı listede yer alan kadrolar iptal edilerek 2 sayılı Genel Kadro ve Usulü Hakkında Cumhurbaşkanlığı Kararnamesinin eki (I) sayılı cetvelin Deneme Bakanlığı bölümünden çıkarılmış ve ekli (2) sayılı listede yer alan kadrolar ihdas edilmiştir.", [["tr://cbk/2", ["ek cetvel"], "degisti"]]],
    ["lağvedilmiştir", "MADDE 1 – 1702 sayılı Kanunun 6 ncı maddesi lağvedilmiştir.", [[k(1702), ["6"], "kaldirildi"]]],
    ["düzeltilmiştir", "MADDE 1 – 5237 sayılı Kanunun 5 inci maddesindeki “x” ibaresi “y” olarak düzeltilmiştir.", [[k(5237), ["5"], "degisti"]]],
    ["yeniden belirlenmiştir", "MADDE 1 – 2464 sayılı Kanunun 96 ncı maddesindeki tutarlar iki katı olarak yeniden belirlenmiştir.", [[k(2464), ["96"], "degisti"]]],
    ["belirlenmiştir: anlatım", "MADDE 1 – Başvuru süresi 2464 sayılı Kanunun 96 ncı maddesinde belirlenmiştir.", []],
    ["uygulanması ertelenmiştir", "MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesinin uygulanması 31/12/2027 tarihine kadar ertelenmiştir.", [[k(5510), ["4"], "degisti"]]],
    ["uygulanması durdurulmuştur", "MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesinin ikinci fıkrasının uygulanması durdurulmuştur.", [[k(5510), ["4"], "degisti"]]],
    ["uygulanmasına ilişkin usul: anma", "MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesinin uygulanmasına ilişkin toplantı ertelenmiştir.", []],
    ["kanunu önceki bentte yazılı, yüklemi tanınmayan", "MADDE 1 – 2521 sayılı Kanunun;\na) 8 inci maddesi yürürlükten kaldırılmıştır.\nb) 9 uncu maddesinin birinci fıkrası kaynaştırılmıştır.", [
      [k(2521), ["8"], "kaldirildi"],
      [k(2521), null, "degisti"],
    ]],
    ["kanunu önceki cümlede yazılı, yüklemi tanınmayan", "MADDE 1 – 2521 sayılı Kanunun 8 inci maddesinde yer alan “a” ibaresi madde metninden çıkarılmıştır. 9 uncu maddesinin birinci fıkrasında yer alan “b” yerine “c” ibaresi getirilmiştir.", [
      [k(2521), ["8"], "degisti"],
      [k(2521), null, "degisti"],
    ]],
    ["yeniden yürürlüğe konulmuştur", "MADDE 6 – 1614 sayılı Kanunun 7 nci maddesinin 6/7/1960 tarihli ve 13 sayılı Kanunla değiştirilmeden önceki metni yeniden yürürlüğe konulmuştur.", [[k(1614), ["7"], "degisti"]]],
    ["değişiklik yapılmıştır", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinin ikinci fıkrasında değişiklik yapılmıştır.", [[k(5510), ["7"], "degisti"]]],
    ["aşağıdaki değişiklikler yapılmıştır, bentlerle", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinde aşağıdaki değişiklikler yapılmıştır.\na) Birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) a”\nb) İkinci fıkrası yürürlükten kaldırılmıştır.", [[k(5510), ["7"], "degisti"]]],
    ["maddedeki kadrolar iptal edilmiştir", "MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinde yer alan müfettiş yardımcısı kadroları iptal edilmiştir.", [[k(5510), ["7"], "degisti"]]],
    ["süre uzatılmıştır", "MADDE 1 – 4046 sayılı Kanunun geçici 16 ncı maddesinde öngörülen iki yıllık süre, bitiminden itibaren iki yıl uzatılmıştır.", [[k(4046), ["geçici 16"], "degisti"]]],
  ])("%s", (_, metin, beklenen) => expect(ozet(metin)).toEqual(beklenen));

  it("tanınmayan yüklem: kanun düşmez, maddesi bilinmeyen olur", () => {
    expect(ozet("MADDE 1 – 5510 sayılı Kanunun 7 nci maddesinin ikinci fıkrası birinci fıkrasıyla kaynaştırılmıştır.")).toEqual([[k(5510), null, "degisti"]]);
    expect(ozet("MADDE 1 – 5510 sayılı Kanunun 7 nci maddesi kaynaştırılmıştır.\nMADDE 2 – 6331 sayılı Kanunun 3 üncü maddesi yürürlükten kaldırılmıştır.")).toEqual([
      [k(5510), null, "degisti"],
      [k(6331), ["3"], "kaldirildi"],
    ]);
  });

  it("anlatan yüklem değişiklik değildir", () => {
    expect(ozet("MADDE 1 – (1) İzin verilecek hâller 5510 sayılı Kanunun 7 nci maddesinde gösterilmiştir.")).toEqual([]);
    expect(ozet("MADDE 1 – (1) Başvuru usulü 5510 sayılı Kanunun 7 nci maddesinde düzenlenmiştir.")).toEqual([]);
  });
});

describe("liste ve yeni madde numaraları", () => {
  it("«aşağıdaki hükümleri» diyen kanun, maddeleri listede okununca ayrıca yazılmaz", () => {
    const M = "MADDE 37 – 4857 sayılı Kanunun aşağıdaki hükümleri yürürlükten kaldırılmıştır:\na) 2 nci maddesinin dördüncü fıkrası.\nb) 77, 78 ve geçici 2 nci maddeler.";
    expect(ozet(M)).toEqual([
      [k(4857), ["2"], "degisti"],
      [k(4857), ["77", "78", "geçici 2"], "kaldirildi"],
    ]);
    expect(ozet("MADDE 37 – 4857 sayılı Kanunun aşağıdaki hükümleri yürürlükten kaldırılmıştır:\na) Ekli çizelge.")).toEqual([[k(4857), null, "kaldirildi"]]);
  });

  it("sonda verilen yeni metinlerden değişen madde ayrılır", () => {
    const M = "MADDE 1 – 5510 sayılı Kanuna 5 inci maddesinden sonra gelmek üzere aşağıdaki maddeler eklenmiş, 12 nci maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 5/A – (1) a\nMADDE 5/B – (1) b\nMADDE 12 – (1) c”";
    expect(ozet(M)).toEqual([
      [k(5510), ["5/A", "5/B"], "eklendi"],
      [k(5510), ["12"], "degisti"],
    ]);
  });

  it("ay adı «Ekim» kanunun eki değildir", () => {
    expect(ozet("MADDE 1 – 5510 sayılı Kanuna 1 Ekim 2026 tarihinden geçerli olmak üzere aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 98 – (1) a”")).toEqual([[k(5510), ["geçici 98"], "eklendi"]]);
  });

  it("sıra ekine bitişik yazılan madde", () => {
    expect(ozet("MADDE 1 – 2004 sayılı Kanunun 12 nci ve 116 ncımaddeleri ile 5490 sayılı Kanunun 36 ncımaddesinin birinci fıkrası yürürlükten kaldırılmıştır.")).toEqual([
      [k(2004), ["12", "116"], "kaldirildi"],
      [k(5490), ["36"], "degisti"],
    ]);
  });
});

describe("sessiz düşme yok", () => {
  it("işlem var, düzenleme okunamıyor: kimliksiz kayıt kalır", () => {
    expect(degisiklikleriBul("MADDE 1 – Ekli çizelgenin üçüncü sütununda yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.")).toMatchObject([{ adres: null, ad: null, maddeler: null, islem: "degisti" }]);
  });

  it("değiştirmeden farklı uygulatan cümle de haberdir", () => {
    expect(ozet("MADDE 1 – (1) İlk seçimde 2839 sayılı Kanunun 26 ncı maddesinin ikinci fıkrasının (b) bendi aşağıdaki şekilde uygulanır.\nb) Yeni kural.")).toEqual([[k(2839), ["26"], "degisti"]]);
    expect(ozet("MADDE 1 – (1) 2027 yılında 193 sayılı Kanunun 80, 81 ve geçici 46 ncı maddeleri yerine aşağıdaki hükümler uygulanır.")).toEqual([[k(193), ["80", "81", "geçici 46"], "degisti"]]);
    expect(ozet("MADDE 1 – (1) 5434 sayılı Kanunun 12 nci maddesinde sayılanlar hakkında aşağıdaki hükümler uygulanır.")).toEqual([]);
    expect(ozet("MADDE 1 – (1) Denetçiler için geçerli olmak üzere 3160 sayılı Deneme Tazminat Kanununun 6 ncı maddesinin birinci cümlesindeki “%5’i” ibaresi “%7’si” şeklinde uygulanır.")).toEqual([[k(3160), ["6"], "degisti"]]);
  });

  it("işlemin nesnesi okunamıyorsa anılan kanun maddesi belirsiz yazılır", () => {
    expect(ozet("MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesi kapsamında, sigortalılar bölümünde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.")).toEqual([[k(5510), null, "degisti"]]);
  });
});

describe("yanlış alarm yok", () => {
  it.each([
    ["koşullu sonuç", "MADDE 1 – (1) Hâkim kararını kırksekiz saat içinde açıklar; aksi hâlde bu idari karar kendiliğinden yürürlükten kalkar."],
    ["tutar artırma", "MADDE 1 – (1) Bu ceza, 213 sayılı Kanun hükümlerine göre belirlenen oranda, takvim yılı başından geçerli olmak üzere artırılarak uygulanır."],
    ["yetki cümlesi", "MADDE 1 – (1) Kurulca, 6415 sayılı Kanunun 7 nci maddesinde yer alan tedbirin aşağıdaki hâllerde kaldırılmasına karar verilir."],
    ["kendi maddesinin süresi", "MADDE 1 – (1) Bu Kanun yayımı tarihinde yürürlüğe girer ve 4 üncü maddenin son fıkrası altı ay sonra yürürlükten kalkar."],
    ["kişiler görevden çıkarılır", "MADDE 1 – (1) Terör örgütlerine irtibatı olan ve ekli (1) sayılı listede yer alan kişiler kamu görevinden başka hiçbir işleme gerek kalmaksızın çıkarılmıştır."],
    ["kişiler teşkilattan çıkarılır", "MADDE 1 – (1) İrtibatı olan;\na) Ekli (1) sayılı listede yer alan kişiler Deneme Kuvvetlerinden çıkarılmıştır.\nb) Ekli (2) sayılı listede yer alan kuruluşlar kapatılmıştır."],
    ["maddeye dayanarak kurum kurulması", "MADDE 1 – Anayasanın 121 inci maddesi ile Olağanüstü Hal Kanununun 3 üncü maddesinin (b) bendinde belirtilen hususlarla sınırlı olarak Deneme Valiliği ihdas edilmiştir."],
    ["kanunun günü anılan konulma", "MADDE 16 – (1) Türk Ticaret Kanununun yürürlüğe girdiği tarihten önce bazı taşınmazlar şirkete sermaye olarak konulmuş, ancak tescil yapılmamıştır."],
    ["kanun çıkıncaya kadar kadro", "GEÇİCİ MADDE 3 – Genel Kadro Kanunu çıkıncaya kadar Kurum hizmetlerinde kullanılmak üzere, ekli (II) sayılı cetveldeki kadrolar ihdas edilmiştir."],
    ["madalya", "MADDE 1 – Üzerinde “Deneme Geçilmez” yazılı altın bir madalya ihdas edilmiştir."],
    ["maddeyle kurulan fonun devri", "MADDE 16 – 213 sayılı Kanunun mükerrer 415 inci maddesi ile kurulan Deneme Fonu, bütün varlığıyla birlikte Hazineye devredilmiştir."],
    ["yer adı", "MADDE 1 – (1) Deneme iline bağlı Eski ilçesinin adı “Yeni” olarak değiştirilmiştir."],
    ["unvan", "MADDE 1 – (1) Görevde bulunan kalem şeflerinin unvanı “müdür yardımcısı” olarak değiştirilmiştir."],
    ["yemin metni", "MADDE 1 – (1) Üyeler, 2709 sayılı Kanunun 81 inci maddesindeki usule göre aşağıdaki şekilde ant içer: “Görevimi dürüstlükle yapacağıma ant içerim.”"],
    ["uzaktaki tırnak yeni metin değildir", `MADDE 1 – (1) 5237 sayılı Kanunun 53 üncü maddesinde aşağıdaki haklar sayılır. ${"Kurul üyeleri seçimle belirlenir ve görev süreleri iki yıldır. ".repeat(6)}Bu hususlar “Seçim Yönergesi”nde gösterilir.`],
  ])("%s", (_, metin) => expect(ozet(metin)).toEqual([]));
});

describe("yeni metin (simdi)", () => {
  it("sınırı aşan metin kesilir", () => {
    const [e] = degisiklikleriBul(`MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“${"Uzun metin. ".repeat(400)}”`);
    expect(e!.simdi!.length).toBeLessThanOrEqual(ALINTI_AZAMI);
    expect(e!.simdi!.startsWith("Uzun metin.")).toBe(true);
  });

  it("her işlem kendi metnini taşır", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun;\na) 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 4 – (1) dört”\nb) 5 inci maddesinde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.\nc) 6 ncı maddesi yürürlükten kaldırılmıştır.";
    expect(degisiklikleriBul(M).map((e) => e.simdi)).toEqual(["MADDE 4 – (1) dört", "b) 5 inci maddesinde yer alan “a” ibaresi “b” şeklinde değiştirilmiştir", null]);
  });

  it("aynı maddenin iki değişikliği tek kayıtta birleşir", () => {
    const M = "MADDE 1 – 5510 sayılı Kanunun 4 üncü maddesinin ikinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(2) iki”\nMADDE 2 – Aynı Kanunun 4 üncü maddesine aşağıdaki fıkra eklenmiştir.\n“(8) sekiz”";
    expect(degisiklikleriBul(M)).toMatchObject([{ maddeler: ["4"], islem: "degisti", simdi: "(2) iki\n(8) sekiz" }]);
  });
});

describe("yeni madde ile ona bağlı cetvel", () => {
  const oku = (m: string) => degisiklikleriBul(m).map((e) => [e.adres, e.maddeler, e.islem]);
  it.each([
    ["ve bu maddeye bağlı ekli liste", "2809 sayılı Kanuna aşağıdaki ek madde ve bu maddeye bağlı ekli (2) sayılı liste eklenmiştir.\n“EK MADDE 210- Ekli (2) sayılı listede yer alan kadrolar ihdas edilmiştir.”", "2809", ["ek 210"]],
    ["ile bu maddeye ekli cetvel", "2809 sayılı Kanuna aşağıdaki madde ile bu maddeye ekli (1) sayılı cetvel eklenmiştir.\n“MADDE 7/A- (1) a”", "2809", ["7/A"]],
    ["ve bu maddelere bağlı tablolar", "2809 sayılı Kanuna aşağıdaki geçici maddeler ve bu maddelere bağlı tablolar eklenmiştir.\n“GEÇİCİ MADDE 4- (1) a”\n“GEÇİCİ MADDE 5- (1) b”", "2809", ["geçici 4", "geçici 5"]],
    ["ve anılan maddeye ilişkin (I) sayılı çizelge", "2809 sayılı Kanuna aşağıdaki ek madde ve anılan maddeye ilişkin (I) sayılı çizelge eklenmiştir.\n“EK MADDE 3- a”", "2809", ["ek 3"]],
  ])("%s", (_, m, no, maddeler) => {
    expect(oku(`MADDE 20- ${m}`)).toEqual([[`tr://kanun/${no}`, ["ek cetvel"], "eklendi"], [`tr://kanun/${no}`, maddeler, "eklendi"]]);
  });
  it("adı uzun çizelge", () => {
    const m = "MADDE 4- 1219 sayılı Kanuna ekli 3 sayılı Örnek Uzmanlık Yan Dalları, Bağlı Ana Dalları ve Eğitim Sürelerine Dair Çizelgeye 38 inci satırından sonra gelmek üzere aşağıdaki satır eklenmiş ve sonraki satırlar buna göre teselsül ettirilmiştir.\n“39- Örnek”";
    expect(oku(m)).toEqual([["tr://kanun/1219", ["ek cetvel"], "degisti"]]);
  });
});

describe("yeni metnin başlığındaki madde sessiz kalmaz", () => {
  const oku = (m: string) => degisiklikleriBul(m).map((e) => [e.adres, e.maddeler]);
  const K = "tr://kanun/5237";
  const DEGISIR = "MADDE 1- 5237 sayılı Kanunun 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n";

  it.each([
    ["aynı tırnakta, sözde geçmeyen madde", `${DEGISIR}“MADDE 5- (1) a\nMADDE 5/A- (1) b”`, [[K, ["5"]], [K, ["5/A"]]]],
    ["ayrı tırnakta geçici madde", `${DEGISIR}“MADDE 5- (1) a”\n“GEÇİCİ MADDE 9- (1) b”`, [[K, ["5"]], [K, ["geçici 9"]]]],
    ["kenar başlığıyla", `${DEGISIR}“MADDE 5- (1) a”\n“Örnek başlık\nEK MADDE 4- (1) b”`, [[K, ["5"]], [K, ["ek 4"]]]],
    ["kapanmayan tırnak", `${DEGISIR}“MADDE 5- (1) a”\n“EK MADDE 4- (1) b`, [[K, ["5"]], [K, ["ek 4"]]]],
    ["aynı numaranın geçici maddesi", `${DEGISIR}“MADDE 5- (1) a”\n“GEÇİCİ MADDE 5- (1) b”`, [[K, ["5"]], [K, ["geçici 5"]]]],
    ["tanınmayan yüklem", "MADDE 1- 5237 sayılı Kanuna aşağıdaki hükümler derç olunmuştur.\n“EK MADDE 3- a”", [[K, null], [K, ["ek 3"]]]],
    ["hangi kanunun olduğu belirsiz", "MADDE 1- 5237 sayılı Kanunun 5 inci maddesi ve 6100 sayılı Kanunun 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 5- a”\n“MADDE 3- b”\n“MADDE 8- c”", [[K, ["5"]], ["tr://kanun/6100", ["3"]], [K, null], ["tr://kanun/6100", null]]],
  ])("%s", (_, m, beklenen) => {
    expect(oku(m)).toEqual(beklenen);
  });

  it.each([
    ["alt başlıklar baştan başlar", `${DEGISIR}“MADDE 5- (1) Ekli örnek sözleşme uygulanır.\nMADDE 1- a\nMADDE 2- b\nMADDE 6- c”`],
    ["alt başlıklar iki noktadan sonra", `${DEGISIR}“MADDE 5- (1) Sözleşmede şu hükümler bulunur:\nMADDE 6- a\nMADDE 7- b”`],
    ["başka kanunun maddesi iç tırnakta", `${DEGISIR}“MADDE 5- (1) 6100 sayılı Kanunun şu hükmü uygulanır. “MADDE 9- a\nMADDE 10- b” (2) c”`],
    ["başka kanunun maddesi iç tırnakta, düz tırnak", `${DEGISIR}“MADDE 5- (1) 6100 sayılı Kanunun şu hükmü uygulanır.\n"MADDE 9- a\nMADDE 10- b"\n(2) c”`],
    ["satır içinde anılan başlık", `${DEGISIR}“MADDE 5- (1) Bu hüküm EK MADDE 9- olarak anılır.”`],
    ["fıkranın içindeki metin", "MADDE 1- 5237 sayılı Kanunun 5 inci maddesinin ikinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(2) Örnek sözleşme aşağıdadır.\nMADDE 9- a”"],
    ["ibare", "MADDE 1- 5237 sayılı Kanunun 5 inci maddesinde yer alan “MADDE 9- a” ibaresi “MADDE 10- a” şeklinde değiştirilmiştir."],
    ["yalnız anlatan cümlenin alıntısı", `${DEGISIR}“MADDE 5- (1) a”\nUygulamada şu örnek kullanılır.\n“MADDE 9- b”`],
  ])("yanlış alarm yok: %s", (_, m) => {
    expect(oku(m)).toEqual([[K, ["5"]]]);
  });

  const A = "MADDE 1- 5237 sayılı Kanun";
  it.each([
    ["ek satırıyla açılan blok", `${A}un Ek-2’si aşağıdaki şekilde değiştirilmiştir.\n“EK-2\nKİRA SÖZLEŞMESİ\nMADDE 1- (1) a\nMADDE 2- (1) b”`, [[K, ["ek cetvel"]]]],
    ["yeni ek", `${A}a aşağıdaki Ek-5 eklenmiştir.\n“Ek-5 – Başvuru Usulü\nMADDE 1- (1) a”`, [[K, ["ek cetvel"]]]],
    ["değişen madde ile yeni ek", `${A}un 5 inci maddesi aşağıdaki şekilde değiştirilmiş ve Kanuna aşağıdaki Ek-1 eklenmiştir.\n“MADDE 5- (1) a”\n“EK-1\nTİP SÖZLEŞME\nMADDE 1- (1) b\nMADDE 7- (1) c”`, [[K, ["5"]], [K, ["ek cetvel"]]]],
    ["sözü okunamayan ek", `${DEGISIR}“MADDE 5- (1) a”\n“EK-1\nMADDE 1- (1) b”`, [[K, ["5"]], [K, ["ek cetvel"]]]],
    ["ekli sözleşme, büyük harfli ad", `${A}a ekli (2) sayılı Tip Sözleşme aşağıdaki şekilde değiştirilmiştir.\n“TİP SÖZLEŞME\nMADDE 1- (1) a\nMADDE 2- (1) b”`, [[K, null]]],
    ["ekli sözleşme, başlıksız", `${A}a ekli (2) sayılı Tip Sözleşme aşağıdaki şekilde değiştirilmiştir.\n“MADDE 1- (1) a\nMADDE 2- (1) b”`, [[K, null]]],
    ["ekli usul ve esaslar", `${A}a ekli Usul ve Esaslar aşağıdaki şekilde değiştirilmiştir.\n“DAĞITIM USUL VE ESASLARI\nMADDE 1- (1) a”`, [[K, null]]],
    ["okunmuş maddenin ardında numarası büyüyen aktarma", `${DEGISIR}“MADDE 5- (1) 6100 sayılı Kanunun hükümleri kıyasen uygulanır.\nMADDE 12- (1) a\nMADDE 13- (1) b”`, [[K, ["5"]], [K, null]]],
    ["yeni maddenin ardında uzak numara", "MADDE 1- 5237 sayılı Kanuna aşağıdaki hüküm eklenmiştir.\n“MADDE 7/A- (1) Şu hükümler uygulanır.\nMADDE 12- (1) a”", [[K, null], [K, ["7/A"]]]],
    ["yeni maddenin ardında aktarılan metin", "MADDE 1- 5237 sayılı Kanuna aşağıdaki madde eklenmiştir.\n“MADDE 7/A- (1) 6100 sayılı Kanunun hükümleri kıyasen uygulanır.\nMADDE 12- (1) a\nMADDE 13- (1) b”", [[K, null], [K, ["7/A"]]]],
    ["yeni geçici maddenin içindeki sözleşme", "MADDE 1- 5237 sayılı Kanuna aşağıdaki geçici madde eklenmiştir.\n“GEÇİCİ MADDE 7- (1) Sözleşme şöyledir:\nMADDE 1- (1) a\nMADDE 2- (1) b”", [[K, ["geçici 7"]]]],
    ["yeni madde ile yeni ek", `${A}a aşağıdaki madde eklenmiştir.\n“MADDE 7/A- (1) a”\n“EK-1\nMADDE 1- (1) b”`, [[K, ["7/A"]], [K, ["ek cetvel"]]]],
    ["adı tanınmayan metin, baştan başlayan numaralar", `${DEGISIR}“MADDE 5- (1) a”\n“Taşıma Şartnamesi\nMADDE 1- (1) b\nMADDE 2- (1) c”`, [[K, ["5"]], [K, null]]],
    ["eklenen hükümler baştan başlıyor", `${A}a aşağıdaki hükümler eklenmiştir.\n“ŞARTNAME\nMADDE 1- (1) b\nMADDE 2- (1) c”`, [[K, null]]],
    ["ayraçlı ek satırı", `${DEGISIR}“MADDE 5- (1) a”\n“(EK-2)\nMADDE 1- (1) b”`, [[K, ["5"]], [K, ["ek cetvel"]]]],
    ["ekli sözleşmenin maddesi", `${A}a ekli Tip Sözleşmenin 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 3- (1) a”`, [[K, null]]],
    ["ekli usul ve esasların maddesi", `${A}a ekli Usul ve Esasların 3 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 3- (1) a”`, [[K, null]]],
    ["baştan yazılan kanun", `${A} aşağıdaki şekilde değiştirilmiştir.\n“MADDE 1- (1) a\nMADDE 2- (1) b”`, [[K, ["1", "2"]]]],
    ["yeni madde ile yeni sözleşme", `${A}a aşağıdaki ek madde ve ona mahsus ekli (2) sayılı Tip Sözleşme eklenmiştir.\n“EK MADDE 21- (1) a”\n“MADDE 1- (1) b\nMADDE 2- (1) c”`, [[K, null], [K, ["ek 21"]]]],
    ["yeni hüküm ile yeni liste", `${A}a aşağıdaki hüküm ile ekli (2) sayılı liste eklenmiştir.\n“EK MADDE 20- (1) a”`, [[K, ["ek cetvel"]], [K, ["ek 20"]]]],
    ["yeni liste, sözde geçmeyen ek madde", `${A}a ekli (2) sayılı liste eklenmiştir.\n“EK MADDE 20- (1) a”`, [[K, ["ek cetvel"]], [K, null]]],
    ["değişen cetvelin kendi maddeleri", `${A}a ekli (1) sayılı cetvel aşağıdaki şekilde değiştirilmiştir.\n“(1) SAYILI CETVEL\nMADDE 1- (1) a\nMADDE 2- (1) b”`, [[K, ["ek cetvel"]]]],
    ["yeni liste, büyük harfli kenar başlığı", `${A}a aşağıdaki hüküm ile ekli (2) sayılı liste eklenmiştir.\n“TARİFE\nEK MADDE 20- (1) a”`, [[K, ["ek cetvel"]], [K, null]]],
    ["fıkranın metninde kenar başlıklı madde", `${A}un 5 inci maddesine aşağıdaki fıkra eklenmiştir.\n“Kenar başlığı\nEK MADDE 20- (1) a”`, [[K, ["5"]], [K, null]]],
    ["birbirinden uzak iki yeni madde", "MADDE 1- 5237 sayılı Kanuna aşağıdaki maddeler eklenmiştir.\n“MADDE 7/A- (1) a\nMADDE 12/A- (1) b”", [[K, ["7/A", "12/A"]]]],
    ["biri değişen, biri yeni, tek tırnakta", `${A}un 5 inci maddesi aşağıdaki şekilde değiştirilmiş ve Kanuna aşağıdaki geçici madde eklenmiştir.\n“MADDE 5- (1) a\nMADDE 5/A- (1) b\nGEÇİCİ MADDE 9- (1) c”`, [[K, ["5"]], [K, ["5/A"]], [K, ["geçici 9"]]]],
    ["iki tırnak arasında «ve»", "MADDE 1- 5237 sayılı Kanuna aşağıdaki hükümler eklenmiştir.\n“EK MADDE 3- a” ve\n“EK MADDE 4- b”", [[K, ["ek 3"]], [K, ["ek 4"]]]],
    ["aynı numara başka kanunda okunmuş", "MADDE 1- (1) 6100 sayılı Kanuna aşağıdaki ek madde eklenmiştir.\n“EK MADDE 3- a”\n(2) 5237 sayılı Kanunun 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 5- b”\n“EK MADDE 3- c”", [["tr://kanun/6100", ["ek 3"]], [K, ["5"]], [K, ["ek 3"]]]],
  ])("numara uydurulmaz, ek ek olarak yazılır: %s", (_, m, beklenen) => {
    const bulunan = oku(m);
    const sirali = (x: unknown[]): string[] => x.map((e) => JSON.stringify(e)).sort();
    expect(sirali(bulunan)).toEqual(sirali(beklenen));
  });

  it.each([
    ["yüklemle biten girişten sonra", "MADDE 1- 5237 sayılı Kanunun 5 inci maddesine aşağıdaki fıkra eklenmiştir.\n“Sözleşme ekteki örneğe uygun olarak düzenlenir\nMADDE 1- (1) a\nMADDE 2- (1) b”"],
    ["kaldırma cümlesinin ardındaki alıntı", "MADDE 1- 5237 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.\n“MADDE 9- (1) a”"],
    ["ibareleri", "MADDE 1- 5237 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmış, “MADDE 9- a” ve “MADDE 10- b” ibareleri madde metinlerinden çıkarılmıştır."],
  ])("yanlış alarm yok, ikinci küme: %s", (_, m) => {
    expect(oku(m).filter(([, maddeler]) => maddeler !== null)).toEqual([[K, ["5"]]]);
  });

  it("kaldırılanın yerine metin geliyorsa yine bakılır", () => {
    expect(oku("MADDE 1- 5237 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmış, yerine aşağıdaki hüküm getirilmiştir.\n“MADDE 9- a”")).toContainEqual([K, ["9"]]);
  });

  it("değiştirmeyen maddenin alıntısı kayıt üretmez", () => {
    expect(oku("MADDE 3- 5237 sayılı Kanunun uygulanmasında aşağıdaki örnek metin kullanılır.\n“MADDE 1- a”")).toEqual([]);
    expect(oku("MADDE 3- (1) Bu Kanunun eki sözleşme şöyledir:\n“MADDE 1- a\nMADDE 2- b”")).toEqual([]);
  });

  it("okunan maddeler yinelenmez", () => {
    expect(oku("MADDE 1- 5237 sayılı Kanunun 5 inci ve 6 ncı maddeleri aşağıdaki şekilde değiştirilmiş ve aynı Kanuna aşağıdaki geçici madde eklenmiştir.\n“MADDE 5- a\nMADDE 6- b”\n“MADDE 12- c”")).toEqual([[K, ["5", "6"]], [K, ["geçici 12"]]]);
  });
});

describe("yeni metin veren ama işlemi okunamayan madde sessiz kalmaz", () => {
  const oku = (m: string) => degisiklikleriBul(m).map((e) => [e.adres, e.maddeler]);
  const K = "tr://kanun/5510";
  const TORBA = (m: string) => `MADDE 1- 6100 sayılı Kanunun 7 nci maddesi yürürlükten kaldırılmıştır.\n${m.replace("MADDE 1-", "MADDE 2-")}\nMADDE 3- Bu Kanun yayımı tarihinde yürürlüğe girer.`;
  it.each([
    ["eklenir, tırnaklı", "MADDE 1- 5510 sayılı Kanuna aşağıdaki ek madde eklenir.\n“EK MADDE 20- (1) a”"],
    ["eklenecektir, tırnaklı", "MADDE 1- 5510 sayılı Kanuna aşağıdaki ek madde eklenecektir.\n“EK MADDE 20- (1) a”"],
    ["ilave olunur, tırnaksız", "MADDE 1- 5510 sayılı Kanuna aşağıdaki ek madde ilave olunur.\nEK MADDE 20- (1) a"],
    ["aşağıdaki gibidir, tırnaklı", "MADDE 1- 5510 sayılı Kanunun ek 20 nci maddesi aşağıdaki gibidir.\n“EK MADDE 20- (1) a”"],
    ["aşağıdaki gibidir, tırnaksız", "MADDE 1- 5510 sayılı Kanunun ek 20 nci maddesi aşağıdaki gibidir.\nEK MADDE 20- (1) a"],
    ["şöyledir", "MADDE 1- 5510 sayılı Kanunun ek 20 nci maddesi şöyledir:\n“EK MADDE 20- (1) a”"],
    ["derç olunmuştur, tırnaksız", "MADDE 1- 5510 sayılı Kanuna aşağıdaki ek madde derç olunmuştur.\nEK MADDE 20- (1) a"],
    ["başlıksız fıkra", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesine aşağıdaki fıkra eklenir.\n“(5) a”"],
    ["başlıksız fıkra, tırnaksız", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesine aşağıda yazılı fıkralar eklenir.\n(5) a\n(6) b"],
    ["yalnız tırnaklı blok", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinin yeni hâli:\n“(1) a”"],
    ["yeni metinde başka kanun anılıyor", "MADDE 1- 5510 sayılı Kanuna aşağıdaki ek madde eklenir.\nEK MADDE 20- (1) 4857 sayılı Kanun hükümleri saklıdır."],
  ])("%s", (_, m) => {
    expect(oku(m)).toEqual([[K, null]]);
    expect(oku(TORBA(m))).toEqual([["tr://kanun/6100", ["7"]], [K, null]]);
  });

  const H = "tr://kanun/6100";
  const DUYURU = "5510 sayılı Kanuna aşağıdaki ek madde eklenir.\n“EK MADDE 20- (1) a”";
  it.each([
    ["önce okunan işlem", `MADDE 1- (1) 6100 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır. (2) ${DUYURU}`, [[H, ["5"]], [K, null]]],
    ["sonra okunan işlem", `MADDE 1- (1) ${DUYURU}\n(2) 6100 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.`, [[H, ["5"]], [K, null]]],
    ["iki okunamayan", `MADDE 1- (1) ${DUYURU}\n(2) 6100 sayılı Kanunun 5 inci maddesine aşağıdaki fıkra eklenir.\n“(3) b”`, [[H, null], [K, null]]],
    ["tırnaksız, tanınmayan yüklem", "MADDE 1- (1) 6100 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.\n(2) 5510 sayılı Kanuna aşağıdaki geçici madde derç olunmuştur.\nGEÇİCİ MADDE 90- (1) a", [[H, ["5"]], [K, null]]],
    ["düzenleme aynı fıkranın önceki cümlesinde", "MADDE 1- (1) 6100 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.\n(2) 5510 sayılı Kanunun 4 üncü maddesi yeniden ele alınır. Maddeye aşağıdaki fıkra eklenir.\n“(5) a”", [[H, ["5"]], [K, null]]],
    ["düzenlemenin başka cümleden kaydı var", `MADDE 1- (1) 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.\n(2) ${DUYURU}`, [[K, ["4"]], [K, null]]],
    ["aynı düzenlemeye tek null", `MADDE 1- (1) 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.\n(2) ${DUYURU}\n(3) 5510 sayılı Kanunun 6 ncı maddesine aşağıdaki fıkra eklenir.\n“(3) b”`, [[K, ["4"]], [K, null]]],
    ["aynı cümleden kaydı var", "MADDE 1- (1) 5510 sayılı Kanunun 4 üncü maddesine aşağıdaki fıkra eklenmiştir.\n“(5) a”\n(2) Aynı Kanunun 6 ncı maddesinin birinci fıkrasında yer alan “a” ibaresi “b” şeklinde değiştirilmiştir.", [[K, ["4"]], [K, ["6"]]]],
    ["satır içi ibare", "MADDE 1- (1) 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmıştır.\n(2) 5510 sayılı Kanunun 47 nci maddesinin üçüncü fıkrasında yer alan “a” ibaresinden sonra gelmek üzere “b” ibaresi eklenir.", [[K, ["4"]], [K, null]]],
    ["satır içi ibare, değiştirilir", "MADDE 1- 5510 sayılı Kanunun 47 nci maddesinde yer alan “a” ibaresi “b” şeklinde değiştirilir.", [[K, ["47"]]]], // düzeni tanınır
    ["satır içi cümle", "MADDE 1- 5510 sayılı Kanunun 47 nci maddesinin birinci fıkrasına “a.” cümlesi eklenir.", [[K, null]]],
    ["satır içi ibareler, metinden çıkar", "MADDE 1- 5510 sayılı Kanunun 47 nci maddesinde geçen “a” ve “b” ibareleri metinden çıkar.", [[K, null]]],
    ["cetvelin satırları", "MADDE 1- 375 sayılı Kanun Hükmünde Kararnamenin eki (VI) sayılı cetvelin 45 inci sırasından sonra gelmek üzere aşağıdaki satırlar eklenir.\n“46 a”", [["tr://khk/375", null]]],
    ["listenin satırları kalkar", "MADDE 1- 5510 sayılı Kanuna ekli (2) sayılı listenin aşağıdaki satırları yürürlükten kalkar.\n“3 a”", [[K, ["ek cetvel"]]]],
    ["önceki fıkranın kanunu sayılmaz", "MADDE 1- (1) 5510 sayılı Kanunun 4 üncü maddesi saklıdır.\n(2) 6100 sayılı Kanunun 5 inci maddesi yürürlükten kaldırılmıştır.\n(3) Aşağıdaki fıkra hükümleri uygulanır.", [[H, ["5"]]]],
    ["araya giren değiştiren kanun", "MADDE 1- 5510 sayılı Kanunun, 6100 sayılı Kanunun 5 inci maddesi ile değiştirilen 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 4- (1) a”", [[K, ["4"]]]],
    ["yeni metnin içinde duyuru", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 4- (1) 6100 sayılı Kanuna aşağıdaki fıkra eklenir.\n(2) 6100 sayılı Kanunun 5 inci maddesi aşağıdaki gibidir:\nMADDE 5- b”", [[K, ["4"]]]],
    ["yeni metnin içinde duyuru, iç tırnaklı", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 4- (1) 6100 sayılı Kanuna aşağıdaki fıkra eklenir.\n“(3) b”\n(2) c”", [[K, ["4"]]]],
    // tırnağın nerede bittiği bilinmiyor: 6100 yeni metnin içinde mi, değişen mi
    ["yeni metnin içinde duyuru, tırnak kapanmıyor", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 4- (1) 6100 sayılı Kanuna aşağıdaki fıkra eklenir.\n(2) c", [[K, ["4"]], [null, null]]],
    ["kapanmayan tırnakta yalnız anılan kanun", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 4- (1) 6100 sayılı Kanun hükümleri saklıdır.\n(2) c", [[K, ["4"]]]],
    ["kapanmayan tırnaktan sonra ikinci işlem", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesine aşağıdaki fıkra eklenmiştir.\n“(5) Yeni hüküm.\n6100 sayılı Kanunun 7 nci maddesine aşağıdaki fıkra eklenir.\n(3) b", [[K, ["4"]], [null, null]]],
    ["tek düz tırnak kaymış, kanun tırnakta kalmış", 'MADDE 1- A) 5510 sayılı Kanunun 4 üncü maddesinde yer alan "a" ibaresi b " şeklinde değiştirilmiştir.\nB) 6100 sayılı Kanunun 7 nci maddesinde yer alan " c" ibaresi "d" şeklinde değiştirilmiştir.', [[K, ["4"]], [null, null]]],
    ["tırnaklar düzgün, kanun yeni metinde", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi aşağıdaki şekilde değiştirilmiştir.\n“MADDE 4- (1) 6100 sayılı Kanunun 7 nci maddesinde yer alan ibaresi değiştirilmiştir.”", [[K, ["4"]]]],
    // aynı cümlede aynı kanunun okunan işlemi öbürünü örtmez
    ["aynı cümlede okunan işlem, sonra fıkra", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmış ve 7 nci maddesine aşağıdaki fıkra eklenir.\n“(5) a”", [[K, ["4"]], [K, null]]],
    ["aynı cümlede okunan işlem, aynı Kanunun", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmış, aynı Kanunun 7 nci maddesine aşağıdaki fıkra ilave olunur.\n“(5) a”", [[K, ["4"]], [K, null]]],
    ["aynı cümlede okunan işlem, tırnaksız ek madde", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmış ve aynı Kanuna aşağıdaki ek madde derç olunmuştur.\nEK MADDE 20- (1) a", [[K, ["4"]], [K, null]]],
    ["aynı cümlede okunan işlem, tırnaksız, eklenir", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmış ve aynı Kanuna aşağıdaki ek madde eklenir.\nEK MADDE 20- (1) a", [[K, ["4"]], [K, null]]],
    ["aynı cümlede okunan ibare, sonra ibare", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinde yer alan “a” ibaresi “b” şeklinde değiştirilmiş ve 7 nci maddesinde yer alan “c” ibaresi “d” olur.", [[K, ["4"]], [K, null]]],
    ["aynı cümlede iki okunan işlem", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinde yer alan “a” ibaresi “b” şeklinde değiştirilmiş ve 7 nci maddesine aşağıdaki fıkra eklenmiştir.\n“(5) a”", [[K, ["4"]], [K, ["7"]]]],
    ["aşağıdaki hüküm eklenir", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesine aşağıdaki hüküm eklenir.\n(5) a", [[K, null]]],
    ["yerine gelir", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinde yer alan “a” yerine “b” gelir.", [[K, null]]],
    ["başlığı olur", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı “Yeni başlık” olur.", [[K, null]]],
    ["başlığı olmuştur", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı “Yeni başlık” olmuştur.", [[K, null]]],
    ["başlığı hâline gelir", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı “Yeni başlık” hâline gelir.", [[K, null]]],
    ["madde başlığı olarak okunur", "MADDE 1- 5510 sayılı Kanunun 7 nci madde başlığı “Yeni başlık” olarak okunur.", [[K, null]]],
    ["başlıkları olur", "MADDE 1- 5510 sayılı Kanunun 7 nci ve 8 inci maddelerinin başlıkları “a” ve “b” olur.", [[K, null]]],
    ["aynı cümlede okunan işlem, sonra başlık", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi yürürlükten kaldırılmış ve 7 nci maddesinin başlığı “Yeni başlık” olur.", [[K, ["4"]], [K, null]]],
    ["başlığı, virgülle", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı, “Yeni başlık” olur.", [[K, null]]],
    ["başlığı, iki noktayla", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı: “Yeni başlık” olur.", [[K, null]]],
    ["başlığı tek tırnakta", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı ‘Türkiye’nin yeni başlığı’ olur.", [[K, null]]],
    ["başlığı şeklini alır", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı “Yeni başlık” şeklini alır.", [[K, null]]],
    ["başlığı hâlini almıştır", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı “Yeni başlık” hâlini almıştır.", [[K, null]]],
    ["başlığı değiştirilir", "MADDE 1- 5510 sayılı Kanunun 7 nci maddesinin başlığı “Yeni başlık” şeklinde değiştirilmiştir.", [[K, ["7"]]]],
  ])("duyuran cümle başına: %s", (_, m, beklenen) => {
    const sirali = (x: unknown[]): string[] => x.map((e) => JSON.stringify(e)).sort();
    expect(sirali(oku(m))).toEqual(sirali(beklenen));
  });

  it.each([
    ["uygulanır", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesi kapsamındaki sigortalılar hakkında aşağıdaki hükümler uygulanır:\na) Prim alınmaz.\nb) Süre işlemez."],
    ["bentlerde sayılanlar", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesine göre sigortalı sayılanlardan aşağıdaki bentlerde belirtilenler bu Kanunun kapsamı dışındadır:\na) Stajyerler."],
    ["fıkra hükümleri", "MADDE 1- 5510 sayılı Kanuna tabi olanlara aşağıdaki fıkra hükümleri uygulanır."],
    ["ibareyle tanım", "MADDE 1- Bu Kanunun uygulanmasında 5510 sayılı Kanuna göre belirlenen “prim” ibaresi sigorta primini ifade eder."],
    ["maddeye tabi olanlara hüküm uygulanır", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinin birinci fıkrasına aşağıdaki hüküm uygulanır:\na) b"],
    ["başlığı anılan madde", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinin başlığı “Sigortalı sayılanlar” olan hükmü saklıdır."],
    ["başlığı şeklinde anılan", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinin başlığı “Sigortalı sayılanlar” şeklinde anılan hükmü saklıdır."],
    ["başlığı olarak geçen", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinin başlığı “Sigortalı sayılanlar” olarak geçen hükmü saklıdır."],
    ["başlığına göre", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinin başlığı “Sigortalı sayılanlar” olmakla birlikte kapsamı bundan geniştir."],
    ["bendin harfi tırnaklı", "MADDE 1- 5510 sayılı Kanunun 4 üncü maddesinin “a” bendi kapsamındakiler ile “b” bendi sigortalıları bildirilir."],
    ["yemin", "MADDE 1- Üyeler, 5510 sayılı Kanunun 4 üncü maddesi uyarınca göreve başlarken şöyle yemin eder:\n“Görevimi tarafsızlıkla yapacağım.”"],
    ["kıyasen uygulama ve ardından gelen madde", "MADDE 1- Bu hâlde 5510 sayılı Kanunun 4 üncü maddesi hükümleri kıyasen uygulanır.\nMadde 1/A – Kurum denetler."],
    ["tanımlar", "MADDE 1- Bu Kanunda geçen;\n“Kurum” 5502 sayılı Kanunla kurulan Kurumu,\n“Sigortalı” 5510 sayılı Kanunda tanımlanan kişiyi ifade eder."],
  ])("ekleme değil: %s", (_, m) => {
    expect(oku(m)).toEqual([]);
  });
});

describe("süre: 200.000 karakterlik düşmanca metin", () => {
  const N = 200_000;
  const doldur = (parca: string): string => parca.repeat(Math.ceil(N / parca.length)).slice(0, N);
  it.each([
    ["boş metin yok", doldur("a")],
    ["boşluk", doldur(" ")],
    ["satır sonu", doldur("\n")],
    ["açılan tırnak", doldur("“")],
    ["düz tırnak", doldur('"')],
    ["ayraç", doldur("(")],
    ["rakam", doldur("5346")],
    ["sayılı dizisi", doldur("5346 sayılı ")],
    ["sayı listesi", doldur("5, ")],
    ["aralık dizisi", doldur("1 ila 400 üncü, ")],
    ["kanun dizisi", doldur("5346 sayılı Kanunun ")],
    ["ad biteviye", doldur("5346 sayılı Büyük Ad ve ")],
    ["geçmişe atıf dizisi", doldur("5346 sayılı Kanunla 6446 sayılı Kanunun 3 üncü maddesiyle ")],
    ["madde başlıkları", doldur("\nMADDE 1 – ")],
    ["açık tırnakta madde başlıkları", doldur("\n“MADDE 1 – 5346 sayılı Kanunun ")],
    ["işlem dizisi", doldur("değiştirilmiş, ")],
    ["gerçek cümle, noktasız", doldur("5346 sayılı Kanunun 5 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiş ve ")],
    ["gerçek madde", doldur("MADDE 1 – 5346 sayılı Kanunun 5 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) a”\n")],
    ["bölünmüş sözcük", doldur("ka nu nu nun ")],
    ["işlemsiz madde dizisi", doldur("5 inci maddesi, ")],
    ["yeni madde dizisi", doldur("5346 sayılı Kanunun 5 inci maddesinden sonra gelmek üzere aşağıdaki madde eklenmiştir. ")],
    ["aynı satırda madde ekleme", doldur("aşağıdaki madde eklenmiş ve ")],
    ["farklı kanunlar", Array.from({ length: 5000 }, (_, n) => `${n + 1000} sayılı Kanunun ${n} inci maddesi değiştirilmiştir. `).join("").slice(0, N)],
    ["tek cümlede farklı kanunlar", Array.from({ length: 9000 }, (_, n) => `${n + 1000} sayılı Kanunun ${n} inci maddesi, `).join("").slice(0, N - 40) + " yürürlükten kaldırılmıştır."],
    ["eki cetvel dizisi", doldur("eki (1) sayılı cetvel, 5 inci maddesi ")],
    ["başlık dizisi", `5237 sayılı Kanunun 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n“${doldur("MADDE 5- a\n")}”`],
    ["başlıklı tırnak dizisi", `5237 sayılı Kanunun 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n${doldur("“MADDE 9- a”\n")}`],
    ["başlıksız uzun blok", `5237 sayılı Kanunun 5 inci maddesi aşağıdaki şekilde değiştirilmiştir.\n“${doldur("a\n")}MADDE 9- b”`],
    ["adı bitmeyen numaralar", doldur("5346 sayılı Büyük 6446 sayılı Ad ")],
  ])("%s", (_, metin) => {
    const bas = performance.now();
    degisiklikleriBul(metin);
    expect(performance.now() - bas).toBeLessThan(1000);
  });

  // işlem sayısı ile ortak parçanın (tırnaklar, taşınan nesneler, sayılan kanunlar) boyu çarpılmaz
  const yarim = (parca: (n: number) => string, boy = N / 2): string => {
    let metin = "";
    for (let n = 1; metin.length < boy; n++) metin += parca(n);
    return metin;
  };
  const tirnaklar = yarim((n) => `“MADDE ${n} – x” `);
  const kanunlar = yarim((n) => `${n + 1} sayılı Kanunun ${n} inci maddesinin birinci fıkrası, `);
  it.each([
    ["çok işlem, ortak tırnaklar", `5237 sayılı Kanunun ${yarim((n) => `${n} inci maddesi aşağıdaki şekilde değiştirilmiş, `)}değiştirilmiştir. ${tirnaklar}`],
    ["çok kanuna yeni madde, ortak tırnaklar", `${yarim((n) => `${n + 1} sayılı Kanuna aşağıdaki madde eklenmiş, `)}eklenmiştir. ${tirnaklar}`],
    ["bir kanuna yeni maddeler, ortak tırnaklar", `5237 sayılı ${yarim(() => "Kanuna aşağıdaki madde eklenmiş, ")}eklenmiştir. ${tirnaklar}`],
    ["taşınan maddeler", `5237 sayılı Kanunun ${yarim((n) => `${n} inci maddesinin birinci fıkrası, `)}değiştirilmiş, ${yarim(() => "ikinci fıkrası değiştirilmiş, ")}değiştirilmiştir.`],
    ["taşınan kanunlar", `${kanunlar}değiştirilmiş, ${yarim(() => "ikinci fıkrası değiştirilmiş, ")}değiştirilmiştir.`],
    ["çok kanun, tanınmayan yüklem", `${yarim((n) => `${n + 1} sayılı Kanunun ${n} inci maddesi, `, N)}kaynaştırılmıştır.`],
  ])("çarpım: %s", (_, metin) => {
    let sure = Infinity;
    for (let n = 0; n < 3 && sure >= 1000; n++) {
      const bas = performance.now();
      degisiklikleriBul(metin);
      sure = Math.min(sure, performance.now() - bas);
    }
    expect(sure).toBeLessThan(1000);
  });

  it("sayılamayacak kadar çok madde çarpımında kanunlar düşmez: maddesi null yazılır", () => {
    const sonuc = degisiklikleriBul(`${yarim((n) => `${n + 1} sayılı Kanuna aşağıdaki madde eklenmiş, `)}eklenmiştir. ${tirnaklar}`);
    const adresler = new Set(sonuc.map((e) => e.adres));
    const beklenen = yarim((n) => `${n + 1} sayılı Kanuna aşağıdaki madde eklenmiş, `).match(/sayılı/g)!.length;
    expect(adresler.size).toBe(beklenen);
    expect(sonuc.some((e) => e.maddeler === null)).toBe(true);
  });

  it("kayıt sınırı aşılınca okunanlar durur, sayılamayanlar için kimliksiz kayıt yazılır", () => {
    const sonuc = degisiklikleriBul(`${kanunlar}değiştirilmiş, ${yarim(() => "ikinci fıkrası değiştirilmiş, ")}değiştirilmiştir.`);
    expect(new Set(sonuc.map((e) => e.adres)).size).toBe(kanunlar.match(/sayılı/g)!.length + 1);
    expect(sonuc.filter((e) => e.adres === null)).toEqual([{ adres: null, ad: null, maddeler: null, islem: "degisti", butunuyle: false, iliski: "degisen", simdi: null }]);
  });

  // büyüme doğrusal: dört kat metin iki saniyeyi aşmaz
  it.each([
    ["farklı kanunlar", (n: number) => `${n + 1} sayılı Kanunun ${n + 1} inci maddesi değiştirilmiştir. `],
    ["tek cümlede farklı kanunlar", (n: number) => `${n + 1} sayılı Kanunun ${n + 1} inci maddesi, `],
    ["tek cümlede farklı kanunlar, yeni madde", (n: number) => `${n + 1} sayılı Kanuna aşağıdaki madde ve `],
    ["açılan tırnak", () => "““““““““““"],
    ["çok kanuna tek duyuru", (n: number) => `${Array.from({ length: 38 }, (_, i) => 100 + ((n * 38 + i) % 99_000)).join(", ")} sayılı Kanunlara aşağıdaki madde “x” ibaresi eklenir. `],
    ["kapanmayan tırnakta kanunlar", (n: number) => `${n === 1 ? "\n“" : ""}${n + 1} sayılı ${n + 2} sayılı Kanunun 5 inci maddesi `],
    ["çözülmeyen kanunlar ve maddeler", (n: number) => `${n + 1} sayılı Kanuna ${n + 2} sayılı Kanunun 5 inci maddesi, eki (1) sayılı cetvel, `],
    ["hariç tutulan maddeler", (n: number) => `${n + 1} sayılı Kanunun ${n + 1} inci maddesi hariç diğer maddeleri, `],
    ["adında değişiklik geçen kanunlar", (n: number) => `${n + 1} sayılı Kanunda Değişiklik Yapılmasına ve `],
    ["gerçek madde", (n: number) => `MADDE ${n + 1} – ${n + 1} sayılı Kanunun 5 inci maddesinin birinci fıkrası aşağıdaki şekilde değiştirilmiştir.\n“(1) a”\n`],
  ])("800.000 karakter: %s", { timeout: 30_000 }, (_, parca) => {
    let metin = "";
    for (let n = 0; metin.length < 4 * N; n++) metin += parca(n);
    metin += " eklenmiştir ve yürürlükten kaldırılmıştır.";
    let sure = Infinity; // yüklü makine süreyi uzatır, kısaltmaz: sınırı aşan ölçüm yinelenir, en iyisi sayılır
    for (let n = 0; n < 3 && sure >= 2000; n++) {
      const bas = performance.now();
      degisiklikleriBul(metin);
      sure = Math.min(sure, performance.now() - bas);
    }
    expect(sure).toBeLessThan(2000);
  });
});
