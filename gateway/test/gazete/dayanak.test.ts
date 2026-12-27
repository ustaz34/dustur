// Yönetmelik ve tebliğin dayandığı kanunlar (`gazete/dayanak.ts`). Metinler gerçek kalıpta, uydurma içeriklidir.

import { describe, expect, test } from "vitest";

import { anmalariBul, dayanakKanunlari, dayanakOku } from "../../src/gazete/dayanak";

const yonetmelik = (dayanak: string, baslik = "Dayanak"): string =>
  [
    "Resmî Gazete",
    "Ticaret Bakanlığından:",
    "SENTETİK SATIŞ YÖNETMELİĞİ",
    "Amaç ve kapsam",
    "MADDE 1 – (1) Bu Yönetmeliğin amacı, 6585 sayılı Perakende Ticaretin Düzenlenmesi Hakkında Kanun kapsamındaki işletmelerin yükümlülüklerini düzenlemektir.",
    baslik,
    `MADDE 2 – (1) ${dayanak}`,
    "Tanımlar",
    "MADDE 3 – (1) Bu Yönetmelikte geçen;",
    "a) Bakanlık: Ticaret Bakanlığını,",
    "b) Kanun: 7/11/2013 tarihli ve 6502 sayılı Tüketicinin Korunması Hakkında Kanunu,",
    "ifade eder.",
    "MADDE 4 – (1) Bildirim, 5651 sayılı Kanun uyarınca yapılır.",
  ].join("\n");

describe("dayanakKanunlari", () => {
  test("planın örneği: tek satırda «Dayanak MADDE 3»", () => {
    expect(
      dayanakKanunlari("Dayanak MADDE 3 – (1) Bu Yönetmelik, 7/11/2013 tarihli ve 6502 sayılı Tüketicinin Korunması Hakkında Kanunun 48 inci ve 84 üncü maddelerine dayanılarak hazırlanmıştır."),
    ).toEqual(["6502"]);
  });

  test("başka maddelerde anılan kanunlar dayanak değildir", () => {
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, 23/10/2014 tarihli ve 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanunun 11 inci maddesine dayanılarak hazırlanmıştır."))).toEqual(["6563"]);
  });

  test("bentli dayanak: hepsi, sırayla ve bir kez", () => {
    const d = "Bu Yönetmelik;\na) 13/1/2011 tarihli ve 6102 sayılı Türk Ticaret Kanununun 210 uncu maddesine,\nb) 18/5/2004 tarihli ve 5174 sayılı Türkiye Odalar ve Borsalar Birliği ile Odalar ve Borsalar Kanununun 5 inci maddesine,\nc) 6102 sayılı Kanunun 1524 üncü maddesine,\ndayanılarak hazırlanmıştır.";
    expect(dayanakKanunlari(yonetmelik(d))).toEqual(["6102", "5174"]);
  });

  test("liste fiilden sonra geliyorsa da okunur", () => {
    const d = "Bu Yönetmelik aşağıdaki mevzuata dayanılarak hazırlanmıştır:\na) 6102 sayılı Türk Ticaret Kanunu,\nb) 5174 sayılı Türkiye Odalar ve Borsalar Birliği ile Odalar ve Borsalar Kanunu.";
    expect(dayanakKanunlari(yonetmelik(d))).toEqual(["6102", "5174"]);
  });

  test("Cumhurbaşkanlığı kararnamesi, KHK ve gazete sayısı kanun sanılmaz", () => {
    const d =
      "Bu Yönetmelik, 10/7/2018 tarihli ve 30474 sayılı Resmî Gazete’de yayımlanan 1 sayılı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinin 441 inci maddesi, 26/9/2011 tarihli ve 660 sayılı Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurumunun Teşkilat ve Görevleri Hakkında Kanun Hükmünde Kararnamenin 9 uncu maddesi ile 2872 sayılı Çevre Kanununun 8 inci maddesine dayanılarak hazırlanmıştır.";
    expect(dayanakKanunlari(yonetmelik(d))).toEqual(["2872"]);
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, 375 sayılı Kanun Hükmünde Kararnamenin ek 26 ncı maddesine dayanılarak hazırlanmıştır."))).toEqual([]);
  });

  test("dayanak maddesini değiştiren kanun dayanak değildir; «ile» bağlanan ikinci kanun dayanaktır", () => {
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, 6502 sayılı Kanunun 7392 sayılı Kanunun 14 üncü maddesiyle değişik 48 inci maddesine dayanılarak hazırlanmıştır."))).toEqual(["6502"]);
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, 6502 sayılı Kanunun 7392 sayılı Kanunla değişik 48 inci maddesine dayanılarak hazırlanmıştır."))).toEqual(["6502"]);
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, 6502 sayılı Kanun ile 6563 sayılı Kanuna dayanılarak hazırlanmıştır."))).toEqual(["6502", "6563"]);
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, 6502 sayılı Kanunun 48 inci maddesi ile 84 üncü maddesine ve 6563 sayılı Kanunun 11 inci maddesine dayanılarak hazırlanmıştır."))).toEqual(["6502", "6563"]);
  });

  test.each(["Hukuki dayanak", "Yasal dayanak", "Dayanak ve tanımlar", "DAYANAK", "Dayanak:"])("başlık «%s»", (baslik) => {
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, 2872 sayılı Çevre Kanununun 8 inci maddesine dayanılarak hazırlanmıştır.", baslik))).toEqual(["2872"]);
  });

  test("«Amaç, kapsam ve dayanak»: yalnız dayanak fıkrasındaki kanun", () => {
    const m =
      "Amaç, kapsam ve dayanak\nMADDE 1 – (1) Bu Tebliğin amacı, 5362 sayılı Esnaf ve Sanatkârlar Meslek Kuruluşları Kanunu kapsamındaki işletmelerin kayıtlarını düzenlemektir.\n(2) Bu Tebliğ, 6585 sayılı Perakende Ticaretin Düzenlenmesi Hakkında Kanunun 16 ncı maddesine dayanılarak hazırlanmıştır.\n(3) Bu Tebliğ 5957 sayılı Kanuna tabi malları kapsamaz.\nYürürlük\nMADDE 2 – (1) Bu Tebliğ yayımı tarihinde yürürlüğe girer.";
    expect(dayanakKanunlari(m)).toEqual(["6585"]);
  });

  test("fiilsiz dayanak maddesi: maddede anılan kanun", () => {
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmeliğin dayanağı 5996 sayılı Veteriner Hizmetleri, Bitki Sağlığı, Gıda ve Yem Kanununun 21 inci maddesidir."))).toEqual(["5996"]);
  });

  test("dayanak başlığı olmayan tebliğ: «verdiği yetkiye istinaden»", () => {
    const m =
      "VERGİ USUL KANUNU GENEL TEBLİĞİ\n1. Giriş\n3065 sayılı Katma Değer Vergisi Kanunu uygulanmasında tereddütler oluşmuştur.\n4/1/1961 tarihli ve 213 sayılı Vergi Usul Kanununun mükerrer 257 nci maddesinin Bakanlığımıza verdiği yetkiye istinaden aşağıdaki düzenlemelerin yapılması uygun görülmüştür.\n2. Kapsam\n5520 sayılı Kanun mükellefleri de kapsamdadır.";
    expect(dayanakKanunlari(m)).toEqual(["213"]);
  });

  test("dayanak başlığı yok ve «dayanılarak çıkarılan» başka düzenlemeyi anlatıyor: dayanak yok", () => {
    expect(dayanakKanunlari("MADDE 5 – (1) İşletmeci, 5651 sayılı Kanuna dayanılarak çıkarılan yönetmeliklere uyar.\nMADDE 6 – (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.")).toEqual([]);
    expect(dayanakKanunlari("")).toEqual([]);
  });

  test("numarasız «Kanunun»: tanım maddesindeki numara", () => {
    expect(dayanakKanunlari(yonetmelik("Bu Yönetmelik, Kanunun 48 inci ve 84 üncü maddelerine dayanılarak hazırlanmıştır."))).toEqual(["6502"]);
  });

  test("PDF satır kırılmaları ve kesme işaretli yazım", () => {
    expect(dayanakKanunlari("Dayanak\nMADDE 2 – (1) Bu Yönetmelik, 6502\nsayılı Tüketicinin Korunması Hak-\nkında Kanun’un 84\nüncü maddesine dayanılarak\nhazırlanmıştır.\nMADDE 3 – (1) 5237 sayılı Kanun")).toEqual(["6502"]);
  });
});

const DUZENLER: Record<string, (m: string) => string> = {
  paragraf: (m) => m,
  "tek satır": (m) => m.replace(/\n/g, " "),
  pdf: (m) => m.split(" ").map((s, i) => (i % 9 === 8 ? `\n${s}` : ` ${s}`)).join("").trim(),
  "büyük başlık": (m) => m.replace("Dayanak", "DAYANAK"),
};

describe("ayraçlı sayı cümlenin içindeyse fıkra başı değildir", () => {
  const CBK = "(1) numaralı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinin 441 inci maddesi";
  test.each<[string, string, string[]]>([
    ["kanun, sonra (1) numaralı kararname", `Bu Yönetmelik, 2872 sayılı Çevre Kanununun 8 inci maddesi ile ${CBK}ne dayanılarak hazırlanmıştır.`, ["2872"]],
    ["(1) numaralı kararname, sonra kanun", `Bu Yönetmelik, ${CBK} ile 2872 sayılı Çevre Kanununun 8 inci maddesine dayanılarak hazırlanmıştır.`, ["2872"]],
    ["(4) sayılı yazım", "Bu Yönetmelik, 3201 sayılı Kanun ve 5502 sayılı Kanun ile (4) sayılı Cumhurbaşkanlığı Kararnamesinin 410 uncu maddesine dayanılarak hazırlanmıştır.", ["3201", "5502"]],
    ["maddenin (1) numaralı fıkrası", "Bu Yönetmelik, 6362 sayılı Kanunun 5 inci maddesinin (1) numaralı fıkrası ile 6102 sayılı Kanunun 210 uncu maddesine dayanılarak hazırlanmıştır.", ["6362", "6102"]],
    ["(1) ve (3) numaralı", "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesinin (1) ve (3) numaralı fıkralarına dayanılarak hazırlanmıştır.", ["6331"]],
    ["(3) bentleri", "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesinin birinci fıkrasının (b) ve (3) bentlerine dayanılarak hazırlanmıştır.", ["6331"]],
    ["(2) fıkrası", "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesinin (2) fıkrasına dayanılarak hazırlanmıştır.", ["6331"]],
  ])("%s", (_, cumle, beklenen) => {
    for (const [ad, duzen] of Object.entries(DUZENLER)) expect(dayanakOku(duzen(yonetmelik(cumle))), ad).toEqual({ kanunlar: beklenen, anlasildi: true });
  });

  test("gerçek fıkra başı ayırmayı sürdürür", () => {
    const m = (ikinci: string): string => `Amaç, kapsam ve dayanak\nMADDE 1 – (1) Bu Tebliğin amacı, 5362 sayılı Kanun kapsamındaki kayıtları düzenlemektir. ${ikinci}\nMADDE 2 – (1) Yürürlük`;
    expect(dayanakKanunlari(m("(2) Bu Tebliğ, 6585 sayılı Kanunun 16 ncı maddesine dayanılarak hazırlanmıştır."))).toEqual(["6585"]);
    expect(dayanakKanunlari(m("(2) 6585 sayılı Kanunun 16 ncı maddesine dayanılarak hazırlanmıştır."))).toEqual(["6585"]);
  });

  test("başlıksız tebliğ", () => {
    expect(dayanakOku(`MADDE 1 – (1) Bu Tebliğ, 4760 sayılı Kanunun 12 nci maddesi ile ${CBK}ne dayanılarak hazırlanmıştır.`)).toEqual({ kanunlar: ["4760"], anlasildi: true });
    expect(dayanakOku("1. Giriş\nBu Tebliğ, 4760 sayılı Kanunun 12 nci maddesinin (2) numaralı fıkrasına istinaden hazırlanmıştır.")).toEqual({ kanunlar: ["4760"], anlasildi: true });
  });
});

describe("dayanakOku: liste eksik olabilirse söyler", () => {
  test.each<[string, string, string[]]>([
    ["yalnız KHK", "Bu Yönetmelik, 375 sayılı Kanun Hükmünde Kararnamenin ek 26 ncı maddesine dayanılarak hazırlanmıştır.", []],
    ["yalnız Cumhurbaşkanlığı kararnamesi", "Bu Yönetmelik, (1) numaralı Cumhurbaşkanlığı Kararnamesinin 441 inci maddesine dayanılarak hazırlanmıştır.", []],
    ["değiştiren kanun: maddesiyle", "Bu Yönetmelik, 6502 sayılı Kanunun 7392 sayılı Kanunun 14 üncü maddesiyle değişik 48 inci maddesine dayanılarak hazırlanmıştır.", ["6502"]],
    ["değiştiren kanun: Kanunla", "Bu Yönetmelik, 6502 sayılı Kanunun 7392 sayılı Kanunla değişik 48 inci maddesine dayanılarak hazırlanmıştır.", ["6502"]],
    ["mülga kanun listede kalır", "Bu Yönetmelik, mülga 1475 sayılı İş Kanununun yürürlükteki 14 üncü maddesine dayanılarak hazırlanmıştır.", ["1475"]],
    ["aynı Kanunun", "Bu Yönetmelik, 6331 sayılı Kanunun 5 inci maddesi ile aynı Kanunun 7 nci maddesine dayanılarak hazırlanmıştır.", ["6331"]],
    ["anılan Kanunun", "Bu Yönetmelik, 6331 sayılı Kanunun 5 inci maddesine ve anılan Kanunun 7 nci maddesine dayanılarak hazırlanmıştır.", ["6331"]],
    ["numarasız ad: numara başka maddede", "Bu Yönetmelik, Perakende Ticaretin Düzenlenmesi Hakkında Kanunun 16 ncı maddesine dayanılarak hazırlanmıştır.", ["6585"]],
    ["maddesi ile düzenlenen yetki", "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesi ile düzenlenen yetkiye ve 4857 sayılı Kanunun 77 nci maddesine dayanılarak hazırlanmıştır.", ["6331", "4857"]],
    ["maddesiyle verilen yetki", "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesiyle verilen yetkiye dayanılarak hazırlanmıştır.", ["6331"]],
    ["Kanunla düzenlenen görev", "Bu Yönetmelik, 5502 sayılı Kanunla düzenlenen görevlere ilişkin olarak 5510 sayılı Kanunun 107 nci maddesine dayanılarak hazırlanmıştır.", ["5502", "5510"]],
    ["değiştiren: yeniden düzenlenen", "Bu Yönetmelik, 6502 sayılı Kanunun 7392 sayılı Kanunun 14 üncü maddesiyle yeniden düzenlenen 48 inci maddesine dayanılarak hazırlanmıştır.", ["6502"]],
    ["değiştiren: maddesi ile eklenen", "Bu Yönetmelik, 6502 sayılı Kanunun 7392 sayılı Kanunun 14 üncü maddesi ile eklenen 48 inci maddesine dayanılarak hazırlanmıştır.", ["6502"]],
    ["fıkra numaralı liste, virgül", "Bu Yönetmelik;\n(1) 6331 sayılı Kanunun 30 uncu maddesine,\n(2) 4857 sayılı Kanunun 77 nci maddesine,\ndayanılarak hazırlanmıştır.", ["6331", "4857"]],
    ["fıkra numaralı liste, noktalı virgül", "Bu Yönetmelik; (1) 6331 sayılı Kanunun 30 uncu maddesine; (2) 4857 sayılı Kanunun 77 nci maddesine; dayanılarak hazırlanmıştır.", ["6331", "4857"]],
    ["(1) Numaralı", "Bu Yönetmelik, 2918 sayılı Kanunun 131 inci maddesi ile (1) Numaralı Cumhurbaşkanlığı Kararnamesinin 474 üncü maddesine dayanılarak hazırlanmıştır.", ["2918"]],
    ["(2) Fıkrası", "Bu Yönetmelik, 5411 sayılı Kanunun 93 üncü maddesinin (2) Fıkrası ve 5464 sayılı Kanunun 26 ncı maddesine dayanılarak hazırlanmıştır.", ["5411", "5464"]],
    ["fiil uzakta", "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesine dayanılarak ve Avrupa Birliğinin ilgili direktiflerine paralel olarak hazırlanmıştır.", ["6331"]],
    ["fiil uzakta, istinaden", "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesine istinaden ve ilgili kurumların görüşleri de alınmak suretiyle hazırlanmıştır.", ["6331"]],
  ])("anlaşıldı: %s", (_, cumle, beklenen) => expect(dayanakOku(yonetmelik(cumle))).toEqual({ kanunlar: beklenen, anlasildi: true }));

  test.each<[string, string, string[]]>([
    ["kanun yok", "Bu Yönetmelik, ilgili mevzuata dayanılarak hazırlanmıştır.", []],
    ["yönetmeliğe dayanan tebliğ", "Bu Tebliğ, 10/2/2022 tarihli ve 31746 sayılı Resmî Gazete’de yayımlanan Sentetik Ürünler Yönetmeliğinin 5 inci maddesine dayanılarak hazırlanmıştır.", []],
    ["Bakanlar Kurulu kararı", "Bu Yönetmelik, 5/3/1990 tarihli ve 90/250 sayılı Bakanlar Kurulu Kararına dayanılarak hazırlanmıştır.", []],
    ["adıyla anılan kanunun numarası hiçbir yerde yok", "Bu Yönetmelik, Elektronik Haberleşme Kanununun 4 üncü maddesine dayanılarak hazırlanmıştır.", []],
    ["biri numaralı, biri numarasız", "Bu Yönetmelik, Türk Ticaret Kanununun 5 inci maddesi ile 6331 sayılı Kanuna dayanılarak hazırlanmıştır.", ["6331"]],
    ["dayanılarak'tan sonra başka kanun", "Bu Yönetmelik, 5018 sayılı Kanunun 9 uncu maddesine dayanılarak ve 6085 sayılı Kanuna uygun olarak hazırlanmıştır.", ["5018"]],
    ["kısaltmanın noktası cümleyi böler", "Bu Yönetmelik, 6331 sayılı Kanun mad. 5 ve 5174 sayılı Kanunun 4 üncü maddesine dayanılarak hazırlanmıştır.", ["5174"]],
  ])("anlaşılmadı: %s", (_, cumle, beklenen) => expect(dayanakOku(yonetmelik(cumle))).toEqual({ kanunlar: beklenen, anlasildi: false }));

  test("dayanak maddesi sonuna kadar okunur", () => {
    const ilk = "Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesine dayanılarak hazırlanmıştır.";
    const m = (son: string, ayrac = "\n(2) "): ReturnType<typeof dayanakOku> => dayanakOku(yonetmelik(`${ilk}${ayrac}${son}`));
    for (const son of [
      "4857 sayılı İş Kanununun 77 nci maddesi de bu Yönetmeliğin dayanağıdır.",
      "4857 sayılı İş Kanununun 77 nci maddesi bu Yönetmeliğin dayanağını oluşturur.",
      "Bu Yönetmeliğin hazırlanmasında 4857 sayılı İş Kanununun 77 nci maddesi esas alınmıştır.",
      "Bu Yönetmeliğin dördüncü bölümü 4857 sayılı İş Kanununun 77 nci maddesi çerçevesinde hazırlanmıştır.",
      "Dördüncü bölüm 4857 sayılı İş Kanununun 77 nci maddesi uyarınca düzenlenmiştir.",
    ])
      for (const ayrac of ["\n(2) ", " "]) expect(m(son, ayrac), son).toEqual({ kanunlar: ["6331", "4857"], anlasildi: true });
    // Dayanak mı olduğu okunamayan kanun listeye girmez ama söylenir.
    for (const son of ["Bu Yönetmelik 5018 sayılı Kanun hükümlerine uygundur.", "Dördüncü bölümün dayanağı 4857 sayılı Kanundur.", "Bu Yönetmelik 6331 ve 4857 sayılı Kanunların uygulanmasını gösterir."])
      for (const ayrac of ["\n(2) ", " "]) expect(m(son, ayrac), son).toEqual({ kanunlar: ["6331"], anlasildi: false });
  });

  test("«saklıdır» cümlesindeki kanun dayanak değildir", () => {
    const m = (son: string): ReturnType<typeof dayanakOku> => dayanakOku(yonetmelik(`Bu Yönetmelik, 6331 sayılı Kanunun 30 uncu maddesine dayanılarak hazırlanmıştır.${son}`));
    for (const son of ["\n(2) 5237 sayılı Türk Ceza Kanunu hükümleri saklıdır.", " Uygulamada 5237 sayılı Türk Ceza Kanunu ile 5271 sayılı Kanun hükümleri saklıdır.", "\n(2) 5237 sayılı Kanundan doğan haklar saklı tutulmuştur.", "\n(2) 5237 sayılı Kanunun ilgili hükümleri saklı kalır."])
      expect(m(son), son).toEqual({ kanunlar: ["6331"], anlasildi: true });
    // Yalnız o cümledeki: önceki ve sonraki cümlenin kanunu söylenir.
    expect(m("\n(2) 5018 sayılı Kanuna uyulur. 5237 sayılı Kanun hükümleri saklıdır.")).toEqual({ kanunlar: ["6331"], anlasildi: false });
    expect(m("\n(2) 5237 sayılı Kanun hükümleri saklıdır.\n(3) 5018 sayılı Kanuna uyulur.")).toEqual({ kanunlar: ["6331"], anlasildi: false });
    expect(m("\n(2) 5018 sayılı Kanuna da uyulmuş olup 5237 sayılı Kanun hükümleri saklıdır.")).toEqual({ kanunlar: ["6331"], anlasildi: false });
    // Numarası yazılmamış kanun da dışarıdadır.
    for (const son of ["Türk Ceza Kanunu hükümleri saklıdır.", "Kanunun 5 inci maddesi hükümleri saklıdır."]) expect(dayanakOku(yonetmelik(`Bu Yönetmeliğin dayanağı 5996 sayılı Kanunun 21 inci maddesidir. ${son}`)), son).toEqual({ kanunlar: ["5996"], anlasildi: true });
    // Fiilsiz dayanak maddesinde de.
    expect(dayanakOku(yonetmelik("Bu Yönetmeliğin dayanağı 5996 sayılı Kanunun 21 inci maddesidir. 5237 sayılı Kanun hükümleri saklıdır."))).toEqual({ kanunlar: ["5996"], anlasildi: true });
  });

  test("dayanak cümlesinde numarası okunan ama kanun olarak okunamayan söz", () => {
    for (const cumle of ["Bu Yönetmelik, 6331 ve 4857 sayılı Kanunlara dayanılarak hazırlanmıştır.", "Bu Yönetmelik, 5018 sayılı Kanun ile 6331 ve 4857 sayılı Kanunlara dayanılarak hazırlanmıştır.", "Bu Yönetmelik, 5018 sayılı Kanuna dayanılarak ve 4857 sayılı Yasaların uygulanması için hazırlanmıştır.", "Bu Yönetmeliğin dayanağı 5996 sayılı Kanundur."]) expect(dayanakOku(yonetmelik(cumle)).anlasildi, cumle).toBe(false);
  });

  test("adında başka kanunun numarası geçen düzenleme okunmuş sayılır", () => {
    for (const ad of ["657 Sayılı Devlet Memurları Kanunu, 926 Sayılı Türk Silahlı Kuvvetleri Personel Kanunu ile Diğer Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararnamenin", "657 Sayılı Devlet Memurları Kanununda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararnamenin"])
      expect(dayanakOku(yonetmelik(`Bu Yönetmelik, 27/6/1989 tarihli ve 375 sayılı ${ad} ek 26 ncı maddesine dayanılarak hazırlanmıştır.`)), ad).toEqual({ kanunlar: [], anlasildi: true });
  });

  test("okuma sınırını aşan dayanak maddesi", () => {
    for (const fiil of ["dayanılarak", "istinaden"]) {
      const r = dayanakOku(yonetmelik(`Bu Yönetmelik, ${Array.from({ length: 200 }, (_, i) => `${1000 + i} sayılı Örnek ve Uzun Adlı Düzenlemeler Kanununun ${i + 1} inci maddesi`).join(", ")} hükümlerine ${fiil} hazırlanmıştır.`));
      expect(r.kanunlar.length).toBeGreaterThan(50);
      expect(r.kanunlar.length).toBeLessThan(200);
      expect(r.anlasildi).toBe(false);
    }
  });

  test("sonuç, kendinden önce okunan metne bağlı değildir", () => {
    const once = "Kapsam ve dayanak\nMADDE 2 – (1) Bu Yönetmelik, 5018 sayılı Kanuna dayanılarak ve ilgili kurumların görüşleri de alınmak suretiyle hazırlanmıştır. Ek\nMADDE 3 – a";
    for (const m of [yonetmelik("Bu Yönetmelik, 6331 sayılı Kanun mad. 5 ve 5174 sayılı Kanuna dayanılarak hazırlanmıştır."), "Dayanak\nMADDE 2 – (1) Bu Tebliğ, 6331 sayılı Kanunun devamıdır. Bu Tebliğ 5174 sayılı Kanuna dayanılarak hazırlanmıştır."]) {
      const tek = dayanakOku(m);
      expect(tek).toEqual({ kanunlar: ["5174"], anlasildi: false });
      for (const o of [once, once.replace("Kapsam ve dayanak", "Dayanak"), once.replace("ilgili kurumların", "ilgili bütün kamu kurumlarının ve meslek kuruluşlarının")]) {
        dayanakOku(o);
        expect(dayanakOku(m)).toEqual(tek);
      }
    }
  });

  test("dayanak hiç yok", () => {
    for (const m of ["", "MADDE 1 – (1) Bu Yönetmelik yayımı tarihinde yürürlüğe girer.", "MADDE 5 – (1) İşletmeci, 5651 sayılı Kanuna dayanılarak çıkarılan yönetmeliklere uyar."]) expect(dayanakOku(m), m).toEqual({ kanunlar: [], anlasildi: false });
  });

  test("birleşik başlıkta öbür fıkranın kanunu bilinen nedendir", () => {
    const m = (baslik: string, bir: string, iki: string): string => `${baslik}\nMADDE 1 – (1) ${bir}\n(2) ${iki}\nMADDE 2 – (1) Yürürlük`;
    const dayanak = "Bu Tebliğ, 6585 sayılı Kanunun 16 ncı maddesine dayanılarak hazırlanmıştır.";
    expect(dayanakOku(m("Amaç, kapsam ve dayanak", "Bu Tebliğin amacı 5362 sayılı Kanun kapsamındaki kayıtlardır.", dayanak))).toEqual({ kanunlar: ["6585"], anlasildi: true });
    expect(dayanakOku(m("Dayanak ve tanımlar", dayanak, "Esnaf: 5362 sayılı Kanundaki esnafı ifade eder."))).toEqual({ kanunlar: ["6585"], anlasildi: true });
    expect(dayanakOku(m("Kapsam ve dayanak", "Kapsam 5362 sayılı Kanundur.", dayanak.replace("dayanılarak", "dayanılarak ve 5018 sayılı Kanuna uygun olarak")))).toEqual({ kanunlar: ["6585"], anlasildi: false });
  });

  test("başlıksız tebliğde fiilden sonraki kanun", () => {
    expect(dayanakOku("Bu Tebliğ, 213 sayılı Kanunun mükerrer 257 nci maddesinin verdiği yetkiye istinaden ve 5018 sayılı Kanun gözetilerek yayımlanmıştır.")).toEqual({ kanunlar: ["213"], anlasildi: false });
    expect(dayanakOku("Bu Tebliğ, 213 sayılı Kanunun mükerrer 257 nci maddesinin verdiği yetkiye istinaden yayımlanmıştır. 5018 sayılı Kanun saklıdır.")).toEqual({ kanunlar: ["213"], anlasildi: true });
  });
});

describe("gerçek dayanak cümleleri, dört sayfa düzeninde", () => {
  test.each<[string, string[]]>([
    ["Bu Yönetmelik, 5/11/2008 tarihli ve 5809 sayılı Elektronik Haberleşme Kanununun 4 üncü, 6 ncı, 12 nci ve 51 inci maddelerine dayanılarak hazırlanmıştır.", ["5809"]],
    ["Bu Tebliğ, 5/3/2020 tarihli ve 7223 sayılı Ürün Güvenliği ve Teknik Düzenlemeler Kanunu ile 10/2/2022 tarihli ve 31746 sayılı Resmî Gazete’de yayımlanan Sentetik Ürünler Yönetmeliğinin 5 inci maddesine dayanılarak hazırlanmıştır.", ["7223"]],
    ["Bu Yönetmelik, 14/3/2013 tarihli ve 6446 sayılı Elektrik Piyasası Kanunu ile 20/2/2001 tarihli ve 4628 sayılı Enerji Piyasası Düzenleme Kurumunun Teşkilat ve Görevleri Hakkında Kanuna dayanılarak hazırlanmıştır.", ["6446", "4628"]],
    ["Bu Yönetmelik, 20/6/2012 tarihli ve 6331 sayılı İş Sağlığı ve Güvenliği Kanununun 30 uncu maddesine dayanılarak ve 12/6/1989 tarihli ve 89/391/EEC sayılı Konsey Direktifine paralel olarak hazırlanmıştır.", ["6331"]],
    ["Bu Yönetmelik, 25/10/1984 tarihli ve 3065 sayılı Katma Değer Vergisi Kanununun 9 uncu maddesi, 4/1/1961 tarihli ve 213 sayılı Vergi Usul Kanununun mükerrer 257 nci maddesi, 31/12/1960 tarihli ve 193 sayılı Gelir Vergisi Kanununun geçici 67 nci maddesi uyarınca hazırlanmıştır.", ["3065", "213", "193"]],
    ["Bu Yönetmelik, 5/12/2024 tarihli ve 7533 sayılı Kanunun 3 üncü maddesiyle 6563 sayılı Kanuna eklenen ek 2 nci maddeye dayanılarak hazırlanmıştır.", ["6563"]],
    ["Bu Yönetmelik, 1 sayılı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesinin 166 ncı maddesi ile Kanunun 5 inci maddesine dayanılarak hazırlanmıştır.", ["6502"]],
  ])("%s", (cumle, beklenen) => {
    for (const [ad, duzen] of Object.entries(DUZENLER)) expect(dayanakKanunlari(duzen(yonetmelik(cumle))), ad).toEqual(beklenen);
  });
});

describe("anmalariBul: düzenlemenin adı nerede biter", () => {
  const oku = (m: string) => anmalariBul(m).map((a) => [a.duzenleme.tur, a.duzenleme.no, a.hal, a.duzenleme.ad]);

  test.each<[string, unknown[][]]>([
    ["5271 sayılı Ceza Muhakemesi Kanunu’nun 250. maddesi", [["kanun", "5271", "in", "Ceza Muhakemesi Kanunu"]]],
    ["5510 sayılı Kanun’a eklenen", [["kanun", "5510", "e", null]]],
    ["7035 sayılı Kanunla değişik", [["kanun", "7035", "le", null]]],
    ["2547 sayılı Yükseköğretim Kanununun 14 üncü maddesi", [["kanun", "2547", "in", "Yükseköğretim Kanunu"]]],
    // Adının içinde KHK geçen kanun ve adının içinde kanun geçen KHK.
    ["7079 sayılı Olağanüstü Hal Kapsamında Bazı Düzenlemeler Yapılması Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun’un 5. maddesi", [["kanun", "7079", "in", "Olağanüstü Hal Kapsamında Bazı Düzenlemeler Yapılması Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun"]]],
    ["7079 sayılı Bazı Düzenlemeler Yapılması Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanunun 5 inci maddesi", [["kanun", "7079", "in", "Bazı Düzenlemeler Yapılması Hakkında Kanun Hükmünde Kararnamenin Değiştirilerek Kabul Edilmesine Dair Kanun"]]],
    ["703 sayılı Anayasada Yapılan Değişikliklere Uyum Sağlanması Amacıyla Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname’nin 1. maddesi", [["khk", "703", "in", "Anayasada Yapılan Değişikliklere Uyum Sağlanması Amacıyla Bazı Kanun ve Kanun Hükmünde Kararnamelerde Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname"]]],
    ["375 sayılı 657 Sayılı Devlet Memurları Kanunu, 926 Sayılı Türk Silahlı Kuvvetleri Personel Kanunu ile Diğer Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname’ye eklenen", [["khk", "375", "e", "657 Sayılı Devlet Memurları Kanunu, 926 Sayılı Türk Silahlı Kuvvetleri Personel Kanunu ile Diğer Bazı Kanunlarda Değişiklik Yapılması Hakkında Kanun Hükmünde Kararname"]]],
    ["375 sayılı Kanun Hükmünde Kararname’nin ek 30. maddesi", [["khk", "375", "in", null]]],
    ["(1) numaralı Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi’nin 5. maddesi", [["cbk", "1", "in", "Cumhurbaşkanlığı Teşkilatı Hakkında Cumhurbaşkanlığı Kararnamesi"]]],
    ["5237 sayılı Türk Ceza Kanunu ile 5271 sayılı Ceza Muhakemesi Kanunu’nun", [["kanun", "5237", "yalin", "Türk Ceza Kanunu"], ["kanun", "5271", "in", "Ceza Muhakemesi Kanunu"]]],
    ["(2) numaralı fıkrası, (I) sayılı Cetvel, 5 sayılı Cetvel, 33100 sayılı Resmî Gazete ve E.2023/5, K.2024/60 sayılı karar", []],
  ])("%s", (metin, beklenen) => expect(oku(metin)).toEqual(beklenen));
});

describe("süre", () => {
  test.each<[string, string]>([
    ["dayanak başlığı yığını", "Dayanak MADDE 3 – (1) Bu Yönetmelik, "],
    ["biten fiil yığını", "dayanılarak a b c d e f "],
    ["numaralı kanun yığını", "6502 sayılı Bazı Kanun ve "],
    ["kapanmayan ad", "6502 sayılı Hakkında "],
    ["boşluk", "Dayanak   \n  "],
    ["tek sözcük", "dayanılarak"],
    ["birleşik işaret", "\u0301\u0323"],
    ["dayanak maddesi ve uzak fiil yığını", "Dayanak MADDE 3 – (1) 6502 sayılı Kanuna dayanılarak ve Kanunun "],
    ["numarasız kanun yığını", "Türk Ticaret Kanununun "],
    ["tanımlı numarasız kanun yığını", "Kanun: 6502 sayılı Kanunu, Kanunun "],
    ["saklıdır yığını", "5237 sayılı Kanun saklıdır "],
    ["okunamayan atıf yığını", "5237 sayılı Kanunların "],
    ["ayraçlı sayı yığını", "(1) numaralı (2) Bu "],
  ])("200.000 karakterlik düşmanca metin: %s", (_, parca) => {
    const metin = parca.repeat(Math.ceil(200_000 / parca.length)).slice(0, 200_000);
    const bas = performance.now();
    dayanakKanunlari(metin);
    dayanakKanunlari(`Dayanak MADDE 3 – ${metin}`);
    expect(performance.now() - bas).toBeLessThan(1_000);
  });
});
