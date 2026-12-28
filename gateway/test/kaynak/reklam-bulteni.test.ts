// Reklam Kurulu bülteni (Tur 13, Görev 4; kapalı sözlük: Tur 20): kararlara bölme, verilen ve verilmeyen bölümler, numara doğrulama. Bülten, adlar ve şirketler UYDURMADIR; düzen gerçek bültenin düzenidir.
// Gerekçenin süzgeci ayrı dosyadadır: `reklam-gerekce.test.ts`.

import { describe, expect, test } from "vitest";

import { derinlikUygula } from "../../src/derinlik";
import { bultenBolumleri } from "../../src/kaynak/bulten";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { NUMARA_DOGRULANMADI, reklamBulteni } from "../../src/kaynak/reklam-bulteni";
import type { Belge } from "../../src/tipler";

const VERILMEDI = "metni verilmedi, bültene bakın";
const SONUC = "hakkında, 6502 sayılı Kanun’un 63 üncü ve 77/12 nci maddeleri uyarınca 550.059 TL idari para cezası verilmesine karar verilmiştir.";
const GEREKCE = `Buna göre, reklam veren […] ${SONUC}`;

type Karar = { no?: string; taraf?: string | null; konu?: string; tarih?: string | null; tespit?: string; gerekce?: string | null; sektor?: string };

const basi = (sayi: string | null) => `T.C.\nTİCARET BAKANLIĞI\nReklam Kurulu Başkanlığı\nBASIN BÜLTENİ\nToplantı Tarihi : 10.12.2026\n${sayi === null ? "" : `Toplantı Sayısı : ${sayi}\n`}`;

function bulten(kararlar: Karar[], secim: { sayi?: string | null; sirasiz?: boolean } = {}): string {
  const govdeler = kararlar.map((k, i) => {
    const satirlar = [
      ...(k.sektor === undefined ? [] : [k.sektor]),
      ...(secim.sirasiz ? [] : [`${i + 1})`]),
      `Dosya No: ${k.no ?? `2026/${1001 + i}`}`,
      ...(k.taraf === null ? [] : [`Şikayet Edilen: ${k.taraf ?? "Örnek Gıda A.Ş."}`]),
      `Şikayet Edilen Reklam: ${k.konu ?? "İnternet sitesindeki tanıtımlar"}`,
      ...(k.tarih === null ? [] : [k.tarih ?? "Reklam Yayın Tarihi: 01.10.2026"]),
      "Yayınlandığı Mecra: İnternet",
      `Tespitler: ${k.tespit ?? "Yapılan incelemede ürünün tanıtıldığı görülmüştür."}`,
      ...(k.gerekce === null ? [] : [`Değerlendirme/Karar: ${k.gerekce ?? `Buna göre, reklam veren ${k.taraf ?? "Örnek Gıda A.Ş."} ${SONUC}`}`]),
    ];
    return satirlar.join("\n");
  });
  return `${basi(secim.sayi === undefined ? "374" : secim.sayi)}${govdeler.join("\n")}`;
}

const oku = (kararlar: Karar[], secim: Parameters<typeof bulten>[1] = {}) => bultenBolumleri(reklamBulteni(bulten(kararlar, secim), { sayi: "374", eksik: false }));
const hata = (f: () => unknown): AdaptorHatasi => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(AdaptorHatasi);
    return e as AdaptorHatasi;
  }
  throw new Error("hata beklenirdi");
};

describe("kararlar_bolunur", () => {
  const UC: Karar[] = [{ sektor: "GIDA" }, { taraf: "Deneme Otelcilik Turizm Ltd. Şti.", tarih: null }, { sektor: "ÖRTÜLÜ REKLAM", taraf: "Örnekad UYDURMASOY" }];

  test("üç karar → üç bölüm: başlık dosya numarası ve yayın tarihi, gövde yalnız gerekçe", () => {
    expect(oku(UC)).toEqual([
      { baslik: "2026/1001 · yayın tarihi 01.10.2026", govde: GEREKCE },
      { baslik: "2026/1002", govde: GEREKCE },
      { baslik: "2026/1003 · yayın tarihi 01.10.2026", govde: GEREKCE },
    ]);
  });

  test("sıra numarası yoksa (DOCX) ve satır sonu CRLF ise de bölünür", () => {
    expect(bultenBolumleri(reklamBulteni(bulten(UC, { sirasiz: true }).replaceAll("\n", "\r\n"), { sayi: "374", eksik: false }))).toEqual(oku(UC));
  });

  test("satır ayıran öbür karakterler, ayrık im, görünmeyen karakter ve çift kesme de okunur", () => {
    const metin = bulten([{ gerekce: "Buna göre, ürünün ''kampanya indirim'' sözüyle tanıtılmasına ilişkin reklamların durdurul\u00ADmasına karar veril\u200Bmiştir." }, {}]);
    const beklenen = bultenBolumleri(reklamBulteni(metin.replace(/[\u00AD\u200B]/g, "").replaceAll("''", '"'), { sayi: "374", eksik: false }));
    expect(beklenen[0]!.govde).toContain("ürünün [alıntı]");
    expect(beklenen[0]!.govde).toContain("reklamların durdurulmasına karar verilmiştir.");
    for (const yazim of [metin, metin.normalize("NFD"), metin.replaceAll("\n", "\f"), metin.replaceAll("\n", "\u0085"), metin.replaceAll("\n", "\r"), metin.replaceAll("\n", "\u2028")])
      expect(bultenBolumleri(reklamBulteni(yazim, { sayi: "374", eksik: false }))).toEqual(beklenen);
  });

  test("cümle içindeki dosya numarası bölüm açmaz", () => {
    expect(oku([{ gerekce: `Daha önce incelenen Dosya No: 2025/7 kapsamında ${GEREKCE}` }, {}])).toHaveLength(2);
  });

  test("büyük harfli son satır ancak biten cümlenin ardındaysa sektör başlığıdır, gerekçeden düşer", () => {
    const son = (gerekce: string) => oku([{ gerekce }, {}])[0]!.govde;
    expect(son("Buna göre reklamın durdurulmasına karar verilmiştir.\nSAĞLIK")).toBe("Buna göre reklamın durdurulmasına karar verilmiştir.");
    expect(son("Buna göre reklamın aykırı olduğuna ilişkin\nSAĞLIK")).toBe("Buna göre reklamın aykırı olduğuna ilişkin\n[…]");
  });

  test.each([
    ["Değerlendirme/Karar: "], ["Değerlendirme / Karar : "], ["DEĞERLENDİRME/KARAR: "], ["Değerlendirme ve Karar: "], ["Değerlendirme: "], ["Değerlendirme/Karar:\n"],
  ])("gerekçe etiketinin yazımı: %j", (etiket) => {
    const metin = bulten([{}]).replace("Değerlendirme/Karar: ", etiket);
    expect(bultenBolumleri(reklamBulteni(metin, { sayi: "374", eksik: false }))[0]!.govde).toBe(GEREKCE);
  });
});

describe("yayın tarihi: satırdan yalnız tarih alınır", () => {
  test.each([
    ["Reklam Yayın Tarihi: 01.10.2026", "01.10.2026"],
    ["Reklam Yayın/Erişim Tarihi: 1.10.2026, 03/10/2026", "1.10.2026, 03/10/2026"],
    ["Reklam/TU Yayın/Erişim Tarihi: Ekim 2026", "Ekim 2026"],
    ["Ticari Uygulama Erişim/Yayın Tarihi: 5 Ekim 2026 (Örnekad UYDURMASOY hesabı)", "5 Ekim 2026"],
    ["Reklam Yayın Tarihi: 01.10.2026,\n02.10.2026 ve 01.10.2026", "01.10.2026, 02.10.2026"],
    ["Reklam Yayın Tarihi: 01.10.2026, 02.10.2026, 03.10.2026, 04.10.2026, 05.10.2026, 06.10.2026", "01.10.2026, 02.10.2026, 03.10.2026, 04.10.2026, 05.10.2026 …"],
  ])("%j → %j", (tarih, beklenen) => {
    expect(oku([{ tarih }])[0]!.baslik).toBe(`2026/1001 · yayın tarihi ${beklenen}`);
  });

  test("tarih okunmuyorsa başlıkta yalnız dosya numarası vardır", () => {
    for (const tarih of ["Reklam Yayın Tarihi: Örnekad UYDURMASOY", "Reklam Yayın Tarihi: 0532 111 22 33", "Reklam Yayın Tarihi:"]) expect(oku([{ tarih }])[0]!.baslik, tarih).toBe("2026/1001");
  });

  test("mecra satırındaki ve tespitlerdeki tarih alınmaz", () => {
    expect(oku([{ tarih: null, tespit: "Reklamın 03.10.2026 tarihinde yayımlandığı görülmüştür." }])[0]!.baslik).toBe("2026/1001");
  });
});

test("taraf, konu, mecra ve tespitler hiçbir biçimde verilmez", () => {
  const metin = bulten([{ taraf: "Zirtapoz Gıda A.Ş.", konu: "güzellik salonu hizmetleri", tespit: "reklamda kozmetik ürünlerin tedavi amaçlı tanıtıldığı" }]).replace("Mecra: İnternet", "Mecra: televizyon");
  const cikan = reklamBulteni(metin, { sayi: "374", eksik: false });
  expect(cikan).toBe(`## 2026/1001 · yayın tarihi 01.10.2026\n${GEREKCE}`); // sözlükte olan sözcükler de (`güzellik`, `tedavi`, `televizyon`) o satırlardan gelmez
});

test("sinir_yoksa_metin_donmez", () => {
  for (const metin of ["", basi("374"), `${basi("374")}Kurul bu toplantıda karar almamıştır.`]) {
    const e = hata(() => reklamBulteni(metin, { sayi: "374", eksik: false }));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma_kaymasi", "karar_siniri_yok"]);
  }
});

describe("etiketleri_okunamayan_kararin_metni_verilmez", () => {
  const OKUNAMADI = { baslik: "2026/1001", govde: VERILMEDI };

  test("gerekçe ya da taraf etiketi yoksa, gerekçe iki tane ya da boşsa", () => {
    expect(oku([{ gerekce: null }, {}])[0]).toEqual(OKUNAMADI);
    expect(oku([{ taraf: null }, {}])[0]).toEqual(OKUNAMADI);
    expect(oku([{ gerekce: `${GEREKCE}\nDeğerlendirme/Karar: ${GEREKCE}` }])[0]).toEqual(OKUNAMADI);
    expect(oku([{ gerekce: "" }])[0]!.govde).toBe(VERILMEDI);
  });

  test("gerekçesinden görünür tek sözcük kalmıyorsa", () => {
    expect(oku([{ gerekce: "“kapak” Örnekad UYDURMASOY, 0532 111 22 33" }])[0]!.govde).toBe(VERILMEDI);
  });

  test("gerekçenin içinde başka bir etiket varsa", () => {
    for (const etiket of ["Şikayet Edilen Reklam", "Şikâyet Edilen", "Tespitler", "Yayınlandığı Mecra", "Reklam Yayın Tarihi", "Reklam/TU Yayın/Erişim Tarihi", "Reklamın Yayınlandığı Mecra", "Ticari Uygulama Yayın/Erişim Tarihi"])
      expect(oku([{ gerekce: `${GEREKCE}\n${etiket}: başka bir karar` }])[0], etiket).toEqual(OKUNAMADI);
  });

  test("etikete benzeyen cümle gerekçeyi düşürmez", () => {
    expect(oku([{ gerekce: "Reklam veren tarafından sunulan açıklama: uygun değildir." }])[0]!.govde).toBe("Reklam veren tarafından sunulan açıklama: uygun değildir.");
  });

  test.each([
    ["Dosya Nu. 2026/1002", "Şikayet Edilen"],
    ["DOSYA NO: 2026/1002", "Şikayet Olunan"],
    ["Dosya No 2026/1002", "Şikayet Olunan"],
    ["2- Dosya No: 2026/1002", "Şikayet Olunan"],
    ["Dosya\nNo: 2026/1002", "Şikayet Olunan"],
    ["Esas: 2026/1002", "Şikayet Olunan"], // yalnız sıra satırı (`2)`) kalmış
    ["Karar: 2026/1002", "Şikayet Edilen"], // yalnız ikinci taraf etiketi
  ])("birleşen iki kararın hiçbirinin metni verilmez: %s", (sinir, etiket) => {
    const metin = bulten([{}, { taraf: "Örnekad UYDURMASOY" }, {}], { sirasiz: !sinir.startsWith("Esas") }).replace("Dosya No: 2026/1002", sinir).replace("Şikayet Edilen: Örnekad", `${etiket}: Örnekad`);
    const bolumler = bultenBolumleri(reklamBulteni(metin, { sayi: null, eksik: false }));
    expect(bolumler.map((b) => b.baslik.slice(0, 9))).toEqual(["2026/1001", "2026/1003"]);
    expect(bolumler[0]).toEqual(OKUNAMADI);
  });

  test.each(["Dosya Nu. 2026/7", "DOSYA NO: 2026/7", "Dosya No 2026/7", "2- Dosya No 2026/7", "Dosya\nNo: 2026/7", "2)"])("birleşen kararın etiketlerinin hiçbiri tanınmıyorsa sınırının izi yeter: %j", (sinir) => {
    expect(oku([{ gerekce: `${GEREKCE}\n${sinir}\nİncelenen: Örnekad UYDURMASOY\nSonuç: reklamların durdurulmasına karar verilmiştir.` }])[0]).toEqual(OKUNAMADI);
  });

  test("dosya numarası okunamayan karar numarasız başlıkla verilir", () => {
    expect(oku([{ no: "—" }])[0]).toEqual({ baslik: "dosya numarası okunamadı · yayın tarihi 01.10.2026", govde: GEREKCE });
  });
});

describe("resim_sayfali_bultenden_yalniz_dosya_no_verilir", () => {
  const eksikOku = (metin: string) => bultenBolumleri(reklamBulteni(metin, { sayi: "374", eksik: true }));

  test("metin ve tarih verilmez, karar düzgün okunsa da", () => {
    expect(eksikOku(bulten([{}, { taraf: "Örnekad UYDURMASOY" }]))).toEqual([{ baslik: "2026/1001", govde: VERILMEDI }, { baslik: "2026/1002", govde: VERILMEDI }]);
  });

  test("numarası okunamayan karar da, doğrulanamayan bülten numarası da söylenir", () => {
    expect(eksikOku(bulten([{ no: "—" }], { sayi: null })).map((b) => b.baslik)).toEqual([NUMARA_DOGRULANMADI, "dosya numarası okunamadı"]);
  });
});

describe("baska_bultenin_belgesi", () => {
  test("belge başka toplantıyı söylüyorsa hata", () => {
    const e = hata(() => reklamBulteni(bulten([{}], { sayi: "373" }), { sayi: "374", eksik: false }));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
  });

  const ust = (satir: string): string => bulten([{}], { sayi: null }).replace("BASIN BÜLTENİ\n", `BASIN BÜLTENİ\n${satir}\n`);
  const UYARI = {
    baslik: "Bülten numarası doğrulanmadı",
    govde: "Bu bültenin toplantı numarası metinde okunamadı; istenen numarayla (336) eşleştiği doğrulanmadı, resmî belgeden denetleyin.",
  };
  const BASKA = (okunan: string, istenen: string) => ({
    baslik: "Bülten numarası doğrulanmadı",
    govde: `Belgede okunan numara: ${okunan}, istenen: ${istenen}. Belge başka bir bülten olabilir (okunan, evrak sayısı ya da anılan başka bir toplantı da olabilir); resmî belgeden denetleyin.`,
  });

  test.each([
    "Toplantı Sayısı : 373", "TOPLANTI SAYISI : 373", "Toplantı Sayısı\t:\t373", "Toplantı Sayısı  :  373", "Toplantı No: 373", "Toplantı No.: 373", "Toplantı Numarası 373",
    "Toplantı\nSayısı : 373", "Toplantı Sayı : 373", "Toplantı Sayısı\t373", "Toplantı Sayısı - 373", "Toplantı Sayısı – 373", "Toplantı Sayısı\n: 373", "Toplantı Sayısı :\n373", "Toplantı Sayısı\n\n373", "Toplantı Sayısı : 373 - 10.12.2026",
    "373 sayılı Reklam Kurulu toplantısı", "10.12.2026 tarihli ve 373 sayılı toplantı", "373. Toplantı", "373. Reklam Kurulu Toplantısı",
  ])("%j: başka numara istenirse hata, aynısı istenirse uyarısız metin", (satir) => {
    const e = hata(() => reklamBulteni(ust(satir), { sayi: "336", eksik: false }));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    expect(bultenBolumleri(reklamBulteni(ust(satir), { sayi: "373", eksik: false }))).toHaveLength(1);
    expect(bultenBolumleri(reklamBulteni(ust(satir), { sayi: null, eksik: false }))).toHaveLength(1);
  });

  test.each([
    "", "6502 sayılı Kanun", "640 sayılı Kanun Hükmünde Kararname", "2024/12 sayılı Reklam Kurulu toplantısı", "2024 / 12 sayılı Reklam Kurulu toplantısı", "10.12.2024 tarihli toplantı", "Toplantı Sayısı\nToplantı Yeri : 12",
    "Toplantı Sayısı : 12.08.2025", "Toplantı Sayısı\n12.08.2025", "Toplantı Sayısı : 10 Aralık 2024", "Toplantı Sayısı\n10 Aralık 2024", "Toplantı Sayısı : 2024", "Toplantı Sayısı\n1) GIDA", "Toplantı Sayısı 1) GIDA", "Toplantı Sayısı\n14 karar alınmıştır",
    "1. Toplantı Tarihi", "Karar Sayısı : 12", "Karar Sayı : 12", "Aralık 2024. Toplantı", "10.12. Toplantı", "Sayı : 12/2024", "Sayı : E-123",
    "Sayı : 123/45", "Sayı : 123 / 45", "Sayı : 123.456", "Sayı : 123-45", "Sayı\n123/45", "Sayı :\n123.456", "Sayı : 123 sayfa", "Toplantı Sayısı : 14 karar", "Toplantı Sayısı : 114 karar alınmıştır",
    "12. toplantı döneminde", "24. Toplantı Yılı", "124. toplantı yılında",
  ])("%j toplantı numarası sayılmaz: bülten uyarı bölümüyle verilir", (satir) => {
    const bolumler = bultenBolumleri(reklamBulteni(ust(satir), { sayi: "336", eksik: false }));
    expect(bolumler).toEqual([UYARI, ...bultenBolumleri(reklamBulteni(ust(satir), { sayi: null, eksik: false }))]);
    expect(bolumler).toHaveLength(2);
  });

  test("aynı satırdaki karar sayısı toplantı numarasını örtmez", () => {
    const metin = ust("Toplantı Sayısı : 373 Karar Sayısı : 14");
    expect(bultenBolumleri(reklamBulteni(metin, { sayi: "373", eksik: false }))).toHaveLength(1);
    expect(hata(() => reklamBulteni(metin, { sayi: "336", eksik: false })).ayrinti).toBe("kimlik_uyusmazligi");
  });

  // Yazının evrak sayısı ile bültenin numarası aynı etiketi taşıyabilir: ayıran, komşu satırdır.
  const BASLIKSIZ = bulten([{}], { sayi: null }).replace("BASIN BÜLTENİ\n", "").replace("Toplantı Tarihi", "Tarih");
  const antetli = (...satirlar: string[]): string => BASLIKSIZ.replace("Reklam Kurulu Başkanlığı\n", `Reklam Kurulu Başkanlığı\n${satirlar.join("\n")}\n`);
  test.each([
    ["Sayı : 123"], ["Sayı\n123"], ["Sayı : 123", "Konu : Reklam Kurulu Basın Bülteni"], ["Sayı : 123", "", "Konu : Toplantı kararları"], ["İlgi : 10.12.2026 tarihli toplantı", "Sayı : 123"],
  ])("antetteki %j evrak sayısıdır: bülten reddedilmez, numarasının doğrulanmadığı yazar", (...satirlar) => {
    for (const evrak of ["123", "336"]) { // istenen numaraya denk gelen evrak sayısı da bülteni doğrulamaz
      const bolumler = bultenBolumleri(reklamBulteni(antetli(...satirlar).replace("123", evrak), { sayi: "336", eksik: false }));
      expect(bolumler).toHaveLength(2);
      expect(bolumler[0]).toEqual(UYARI);
    }
  });

  test.each([
    ["REKLAM KURULU BASIN BÜLTENİ", "Sayı : 373"], ["BASIN BÜLTENİ", "Sayı\n373"], ["Reklam Kurulu Toplantısı", "", "Sayı : 373"], ["Sayı : 373", "Toplantı Tarihi : 10.12.2026"], ["Sayı :", "373", "", "Toplantı Tarihi : 10.12.2026"],
  ])("%j, %j: komşusu toplantı ya da bülten diyen sayı bülteni doğrular ama tek başına reddettirmez", (...satirlar) => {
    expect(bultenBolumleri(reklamBulteni(antetli(...satirlar), { sayi: "373", eksik: false }))).toHaveLength(1);
    const baska = bultenBolumleri(reklamBulteni(antetli(...satirlar), { sayi: "336", eksik: false })); // 373 yazının evrak sayısı da olabilir
    expect(baska).toHaveLength(2);
    expect(baska[0]).toEqual(BASKA("373", "336"));
  });

  // Y1: yalın `Sayı` daha zayıf işarettir. Daha güçlü ve uyuşmayan bir numara varsa bülteni doğrulamaz; güçlü numara anılan başka toplantının da olabileceği için ret de yoktur.
  test.each([
    [["BASIN BÜLTENİ", "Sayı : 374", "373 sayılı Reklam Kurulu toplantısı"], "373"],
    [["Sayı : 374", "373. Toplantı"], "373"],
    [["BASIN BÜLTENİ", "Sayı : 374", "373 sayılı Reklam Kurulu toplantısı", "372 sayılı toplantı"], "373, 372"],
    [["BASIN BÜLTENİ", "Sayı : 374", "373 sayılı Reklam Kurulu toplantısı", "373. Toplantı"], "373"],
  ])("%j: 374 istenince numara doğrulanmaz, okunan numara yazılır", (satirlar, okunan) => {
    for (const eksik of [false, true]) {
      const bolumler = bultenBolumleri(reklamBulteni(antetli(...satirlar), { sayi: "374", eksik }));
      expect(bolumler).toHaveLength(2);
      expect(bolumler[0]).toEqual(BASKA(okunan, "374"));
    }
    expect(hata(() => reklamBulteni(antetli(...satirlar), { sayi: "336", eksik: false })).ayrinti).toBe("kimlik_uyusmazligi");
  });

  test.each([
    [["BASIN BÜLTENİ", "Sayı : 374", "374 sayılı Reklam Kurulu toplantısı"]],
    [["BASIN BÜLTENİ", "Sayı : 374", "374 sayılı Reklam Kurulu toplantısı", "373 sayılı toplantıda ertelenen dosyalar"]],
    [["374 sayılı Reklam Kurulu toplantısı", "373 sayılı toplantıda ertelenen dosyalar"]],
    [["BASIN BÜLTENİ", "Sayı : 123", "374 sayılı Reklam Kurulu toplantısı"]],
    [["BASIN BÜLTENİ", "Sayı : 123", "Toplantı Sayısı : 374", "373 sayılı toplantıda ertelenen dosyalar"]],
  ])("%j: istenen 374 güçlü biçimde yazıyor, not yoktur", (satirlar) => {
    expect(bultenBolumleri(reklamBulteni(antetli(...satirlar), { sayi: "374", eksik: false }))).toHaveLength(1);
  });

  test("yalın Sayı istenen numara olsa da etiketli başka toplantı sayısı reddettirir", () => {
    expect(hata(() => reklamBulteni(antetli("BASIN BÜLTENİ", "Sayı : 374", "Toplantı Sayısı : 373"), { sayi: "374", eksik: false })).ayrinti).toBe("kimlik_uyusmazligi");
  });

  test("uyuşmayan numara yalnız rakamıyla yazılır, bir kez", () => {
    const satirlar = ["BASIN BÜLTENİ", "Sayı : 073", "Toplantı Yeri : Uydurmaşehir", "Sayı : 12", "Toplantı Yeri : Uydurmaşehir", "Sayı\n73", "Toplantı Yeri : Uydurmaşehir"];
    expect(bultenBolumleri(reklamBulteni(antetli(...satirlar), { sayi: "336", eksik: false }))[0]).toEqual(BASKA("73, 12", "336"));
  });

  test.each([
    ["REKLAM KURULU BASIN BÜLTENİ", "Sayı : 123", "336 sayılı Reklam Kurulu toplantısı"],
    ["REKLAM KURULU BASIN BÜLTENİ", "Sayı : 123", "Toplantı Sayısı : 336"],
  ])("%j, %j, %j: gerçek numara varsa başka bülten reddedilir, istenen doğrulanır", (...satirlar) => {
    expect(bultenBolumleri(reklamBulteni(antetli(...satirlar), { sayi: "336", eksik: false }))).toHaveLength(1);
    expect(hata(() => reklamBulteni(antetli(...satirlar), { sayi: "374", eksik: false })).ayrinti).toBe("kimlik_uyusmazligi");
  });

  test("belge kendi numarasını etiketle yazıyorsa anılan başka toplantı isteneni karşılamaz", () => {
    for (const satir of ["Toplantı Sayısı : 373\n336 sayılı Reklam Kurulu toplantısında alınan karar", "336. Toplantı kararı\nSayı : 336\nToplantı No - 373"]) {
      expect(hata(() => reklamBulteni(ust(satir), { sayi: "336", eksik: false })).ayrinti, satir).toBe("kimlik_uyusmazligi");
      expect(bultenBolumleri(reklamBulteni(ust(satir), { sayi: "373", eksik: false })), satir).toHaveLength(1);
    }
  });

  test("birden çok aday varsa istenen numara içlerinde olmalı", () => {
    const metin = ust("373 sayılı Reklam Kurulu toplantısı\nSayı : 25");
    expect(bultenBolumleri(reklamBulteni(metin, { sayi: "373", eksik: false }))).toHaveLength(1);
    expect(bultenBolumleri(reklamBulteni(metin, { sayi: "25", eksik: false }))[0]).toEqual(BASKA("373", "25"));
    expect(hata(() => reklamBulteni(metin, { sayi: "336", eksik: false })).ayrinti).toBe("kimlik_uyusmazligi");
  });

  test("numara yalnız ilk karardan önce, ilk 3.000 karakterde aranır", () => {
    expect(bultenBolumleri(reklamBulteni(bulten([{ tespit: "373 sayılı Reklam Kurulu toplantısı" }], { sayi: null }), { sayi: "336", eksik: false }))[0]).toEqual(UYARI);
    expect(bultenBolumleri(reklamBulteni(ust(`${"x".repeat(3_000)}\nToplantı Sayısı : 373`), { sayi: "336", eksik: false }))[0]).toEqual(UYARI);
  });

  test("uyarı bölümü bültenin ilk bölümüdür: sayfalanınca ilk parçada durur, parçalar metnin aynısıdır", () => {
    expect(NUMARA_DOGRULANMADI).toBe(UYARI.baslik);
    const metin = reklamBulteni(bulten([{}, {}, {}, {}, {}], { sayi: null }), { sayi: "336", eksik: false });
    expect(metin.startsWith(`## ${UYARI.baslik}\n${UYARI.govde}\n\n## 2026/1001 · `)).toBe(true);
    const belge: Belge = { kunye: null, mime: "text/plain", metin, ham_sha256: "a".repeat(64), ham_b64: null, uyarilar: [] };
    const parcalar: string[] = [];
    for (let imlec: string | undefined; ; ) {
      const p = derinlikUygula(belge, "full", { max_tokens: 60, ...(imlec === undefined ? {} : { devam_imleci: imlec }) });
      parcalar.push(p.metin);
      if (p.devam_imleci == null) break;
      imlec = p.devam_imleci;
    }
    expect(parcalar.length).toBeGreaterThan(5);
    expect(parcalar.join("")).toBe(metin);
    expect(parcalar[0]).toContain(UYARI.govde);
  });
});
test("düşmanca girdide süre boyla orantılıdır", () => {
  const N = 300_000;
  const karar = (gerekce: string) => `Dosya No: 2026/1\nŞikayet Edilen: A\nReklam Yayın Tarihi: 01.10.2026\nTespitler: x\nDeğerlendirme/Karar: ${gerekce}`;
  const doldur = (s: string) => s.repeat(Math.ceil(N / s.length));
  const gerekceler = [
    " ", "\n", "a", "A", "1", "1 ", "1/", "1.", "a.", "a/", "a-", "a-\n", "-", "- \n", "@", "@a ", "# ", "www.", "x.com\n", "\"", "\"a", "“", "”", "“a ", "a” ", "‘a", " 'a", "'", "a’", "a’b", "’", "[", "(a)", "a) ", "a, ", "1-a, ", "ve ", "deniz ", "deniz ve ", "ve veya ile ",
    "Kanun ", "Türk ", "Tüketicinin Korunması ", "Ticari Reklam ve Haksız Ticari ", "Ek ", "Ekim ", "Deniz. ", "Buna göre, ", "\nBuna göre, “", "\n- 6502 sayılı \"", "Örnekad ", "UYDURMA-\n", "kanun-\n", "1.000.000 TL ", "01.10.2026 ", "2026/1 ", "0532 ", "\uD800", "e\u0301", "\u0301",
  ];
  const butunler = { sinir: doldur("Dosya No: 2026/1\n"), kararlar: doldur(`${karar("x")}\n`), taraf: `${karar("x")}\n${doldur("Şikayet Edilen: A\n")}`, etiket: `${karar("x")}\n${doldur("Değerlendirme/Karar: a\n")}`, tarih: karar("x").replace("01.10.2026", doldur("01.10.2026, ")), buyukSatir: `${karar("x.")}\n${doldur("AB\n")}` };
  reklamBulteni(karar("a"), { sayi: null, eksik: false }); // sözlük bir kez kurulur
  for (const [ad, girdi] of [...gerekceler.map((g) => [g, karar(doldur(g))] as const), ...Object.entries(butunler)]) {
    const bas = performance.now();
    reklamBulteni(girdi, { sayi: null, eksik: false });
    expect(performance.now() - bas, JSON.stringify(ad)).toBeLessThan(3_000); // karesel kalıp bu boyda onlarca saniye sürer
  }
  for (const s of ["Toplantı Sayısı ", "Toplantı Sayısı\n: ", "Sayı :\n", "12 ", "1/", "373. "]) {
    const bas = performance.now();
    reklamBulteni(`${doldur(s)}\n${karar("a")}`, { sayi: "336", eksik: false });
    expect(performance.now() - bas, s).toBeLessThan(1_000);
  }
}, 120_000);
