// SPK bülteni (Tur 22): bölümlere ayırma, verilen ve verilmeyen tablolar, kapalı sözlük, numara doğrulama. Bülten, kişiler, şirketler, fonlar ve numaralar UYDURMADIR; düzen gerçek bültenin PDF'ten çıkan düzenidir
// (satırlar sütun sütun kırılır, her sayfanın başında adres satırları yinelenir).

import { describe, expect, test } from "vitest";

import { bultenBolumleri, type BultenBolumu } from "../../src/kaynak/bulten";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { NUMARA_DOGRULANMADI } from "../../src/kaynak/reklam-bulteni";
import { spkBulteni, spkMetniniSuz } from "../../src/kaynak/spk-bulteni";

const altlik = (sayfa: number): string[] => ["_".repeat(168), "ANKARA Örnekşehir Yolu 8.Km No:156 06530 ANKARA Tel: (312) 555 90 90 Faks:(312) 555 90 00 www.spk.gov.tr", "İSTANBUL TEMSİLCİLİĞİ Örnek Mah. Uydurma Cad. No:15 34000 İSTANBUL Tel: (212) 555 55 00 Faks: (212) 555 56 00", String(sayfa)];
const BASI = [...altlik(1), "SERMAYE PİYASASI KURULU", "BÜLTENİ", "2026/77 05/11/2026"];

const IHRAC = [
  "A. İZAHNAME / İHRAÇ BELGESİ ONAYLANAN SERMAYE PİYASASI ARAÇLARI",
  "1. Borçlanma Araçları",
  "İhraççı Türü Nominal",
  "İhraç Tavanı Satış Türü",
  "Örnekad Finans Faktoring AŞ Tahvil/Finansman Bonosu 1.052.500.000 Nitelikli Yatırımcı",
  "Uydurmasoy Yatırım Menkul Değerler AŞ Tahvil/Finansman Bonosu 300.000.000 Tahsisli/Nitelikli Yatırımcı",
  ...altlik(2),
  "İhraççı Türü Nominal",
  "İhraç Tavanı Satış Türü",
  "Örnekad Kalıp Sanayi ve",
  "Ticaret AŞ Tahvil/Finansman Bonosu 500.000.000",
  "ABD Doları Yurt Dışı",
  "NOT : Aksi belirtilmedikçe tüm parasal tutarlar TL cinsindendir.",
];

const SIRKET_CEZASI = [
  "C. SUÇ DUYURUSU, İDARİ PARA CEZASI İLE DİĞER YAPTIRIM VE TEDBİRLER",
  "1. İdari Para Cezaları",
  "a) Örnekad Enerji Yatırımları AŞ’nin (Şirket) yapmış olduğu başvuruların incelenmesi sonucunda aşağıdaki tabloda yer alan",
  "idari para cezasının uygulanmasına karar verilmiştir.",
  "İPC Uygulanan",
  "Şirket",
  "Vergi",
  "Kimlik No",
  "İPC Uygulanmasına",
  "Neden Olan Fiil",
  "Verilen",
  "İPC Tutarı",
  "Örnekad Enerji",
  "Yatırımları AŞ (*) 36******37",
  "Şirket’in başvurularının kamuya",
  "açıklanmamış olması",
  "II-15.1 sayılı Özel",
  "Durumlar Tebliği’nin 23/2",
  "nci maddesi",
  "13.650.887,33",
  "(*) Şirket’in yapılacak ilk genel kurul toplantısında, Şirket hakkında idari para cezasının uygulanmasını gerektiren fiillerde",
  "sorumluluğu bulunan yönetim kurulu üyelerine rücu edilip edilmeyeceği hususunda karar alınması gerekmektedir.",
];

const KISI_CEZASI = [
  "b) Deneme Tekstil AŞ payları üzerinde gerçekleştirilen işlemlerin incelenmesi sonucunda aşağıdaki tabloda yer alan gerçek kişilere",
  "idari para cezası uygulanmasına karar verilmiştir.",
  "İPC Uygulanan Kişi",
  "T.C. Kimlik No",
  "Eylemin Aykırılık Teşkil",
  "Ettiği Düzenleme",
  "Verilen",
  "İPC Tutarı",
  "Örnekad UYDURMASOY",
  "12*******34",
  "VI-104.1 sayılı Piyasa",
  "Bozucu Eylemler Tebliği’nin 5/1",
  "inci maddesi",
  "1.234.567",
  "Deniz GÜNEŞ",
  "56*******78",
  "VI-104.1 sayılı Piyasa",
  "Bozucu Eylemler Tebliği’nin 5/1",
  "inci maddesi",
  "765.432",
];

const SUC_DUYURUSU = [
  "2. Suç Duyuruları",
  "6362 sayılı Sermaye Piyasası Kanunu’nun 107 nci maddesi kapsamında haklarında Cumhuriyet Başsavcılığı’na suç duyurusunda",
  "bulunulmasına karar verilen kişiler aşağıda yer almaktadır.",
  "1. Örnekad UYDURMASOY",
  "2. Deniz GÜNEŞ",
  "3. Uzun KAYA",
  "3. İşlem Yasakları",
  "Kurul Karar Organı’nın 13.10.2026 tarihli kararı ile 6362 sayılı Sermaye Piyasası Kanunu’nun 101 inci maddesinin birinci fıkrası",
  "uyarınca Örnekad UYDURMASOY’un ve Deniz Kaya GÜNEŞ’in borsa ve teşkilatlanmış diğer piyasalarda 2 yıl işlem yapma yasağı",
  "uygulanmasına karar verilmiştir.",
];

const BASVURU = [
  "D. DİĞER BAŞVURU SONUÇLARI",
  "1. Örnekad Kalıp Sanayi ve Ticaret AŞ (Şirket) tarafından, 120.000.000 TL olan çıkarılmış sermayesinin 124.800.000 TL artırılması",
  "talebinin;",
  "a) Pay satış fiyatının Borsa’nın Toptan Satış Prosedürü çerçevesinde belirlenecek baz fiyattan düşük olmamak üzere",
  "belirlenmesi,",
  "b) Belirlenen pay satış fiyatı esas alınarak, ihraç belgesinin fiyat bilgisini içerecek şekilde düzeltilmesi",
  "suretiyle olumlu karşılanmasına karar verilmiştir.",
  "2. Örnekad Tekstil AŞ’nin Deneme Ambalaj Sanayi AŞ’yi devralması suretiyle gerçekleştireceği birleşme işlemine ilişkin duyuru",
  "metnine onay verilmesi talebinin olumlu karşılanmasına karar verilmiştir.",
  "3. Aşağıda ünvanına yer verilen fonların tasfiye edilmelerine izin verilmesi talepleri olumlu karşılanmıştır.",
  "Fonun Ünvanı",
  "Örnekad Portföy Yönetimi AŞ Birinci Gayrimenkul Yatırım Fonu",
  "Uydurmasoy Portföy Değişken Özel Fon",
];

const DUYURU = [
  "E. DUYURU VE İLKE KARARLARI",
  "1. Kurul Karar Organı’nın 05/11/2026 tarih ve 80/1846 sayılı Kararı Uyarınca Yapılan Duyuru:",
  "a) Hakkında işlem yapma yasağı uygulanan Örnekad UYDURMASOY’un Örnekad Girişim Sermayesi Yatırım Ortaklığı AŞ yönetim kurulu",
  "üyeliğinin sona erdiğinin kamuya duyurulmasına karar verilmiştir.",
  "b) Hakkında işlem yapma yasağı uygulanan Deniz GÜNEŞ’in Uydurmasoy Gayrimenkul Yatırım Ortaklığı AŞ yönetim kurulu",
  "üyeliğinin sona erdiğinin kamuya duyurulmasına karar verilmiştir.",
];

const kur = (...parcalar: string[][]): string => [...BASI, ...parcalar.flat()].join("\n");
const TAM = kur(IHRAC, SIRKET_CEZASI, KISI_CEZASI, SUC_DUYURUSU, BASVURU, DUYURU);
const oku = (metin: string, b: Partial<{ sayi: string | null; eksik: boolean }> = {}): BultenBolumu[] => bultenBolumleri(spkBulteni(metin, { sayi: "2026/77", eksik: false, ...b }));
const govde = (bolumler: BultenBolumu[], bas: string): string => {
  const b = bolumler.filter((x) => x.baslik.startsWith(`${bas} `));
  expect(b.map((x) => x.baslik), bas).toHaveLength(1);
  return b[0]!.govde;
};
const hata = (f: () => unknown): [string, string | null] => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(AdaptorHatasi);
    return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
  }
  throw new Error("hata beklenirdi");
};
/** Uydurma bültenin bütün ad sözcükleri: kişiler ve unvanların içindeki adlar. */
const ADLAR = /örnekad|uydurmasoy|deneme|deniz|güneş|uzun|kaya/iu;

describe("bölümler", () => {
  test("her karar ayrı bölümdür; başlık kapınındır ve kararın türünü söyler", () => {
    expect(oku(TAM).map((b) => b.baslik)).toEqual([
      "A.1 · İzahname ve ihraç belgesi onayları: borçlanma aracı",
      "C.1.a · Yaptırımlar: idari para cezası",
      "C.1.b · Yaptırımlar: idari para cezası",
      "C.2 · Yaptırımlar: suç duyurusu",
      "C.3 · Yaptırımlar: işlem yasağı",
      "D.1 · Diğer başvuru sonuçları: sermaye artırımı, ihraç belgesi",
      "D.2 · Diğer başvuru sonuçları: birleşme",
      "D.3 · Diğer başvuru sonuçları: fon, tasfiye",
      "E.1.a · Duyuru ve ilke kararları: işlem yasağı, yönetim kurulu üyeliği",
      "E.1.b · Duyuru ve ilke kararları: işlem yasağı, yönetim kurulu üyeliği",
    ]);
  });

  test("hiçbir ad, sayfa altlığı ve kimlik numarası görünmez", () => {
    const metin = spkBulteni(TAM, { sayi: "2026/77", eksik: false });
    expect(metin).not.toMatch(ADLAR);
    expect(metin).not.toMatch(/Tel|Faks|555|06530|TEMSİLCİLİĞİ|____/);
    expect(metin).not.toMatch(/36\*|\*{2}|12\*|(?<![0-9])(?:36|37|56|78|34)(?![0-9])/);
  });

  test("tek kararın koşulları olan a) b) ayrı bölüm olmaz", () => {
    const d1 = govde(oku(TAM), "D.1");
    expect(d1).toContain("120.000.000 TL olan çıkarılmış sermayesinin 124.800.000 TL artırılması");
    expect(d1).toMatch(/\na\) .*Toptan Satış Prosedürü.*baz fiyattan.*\nb\) .*suretiyle olumlu karşılanmasına karar verilmiştir\.$/);
  });

  test("a) b) ile sayılan ayrı kararlar, üst satırlarının tarihini ve karar numarasını taşır", () => {
    for (const harf of ["a", "b"]) expect(govde(oku(TAM), `E.1.${harf}`)).toMatch(/^Kurul Karar Organı’nın 05\/11\/2026 tarih ve 80\/1846 sayılı Kararı Uyarınca .*Duyuru:\n/);
  });

  test("içteki numaralı ad listesi yeni karar açmaz, ardındaki karar yine bulunur", () => {
    expect(oku(TAM).filter((b) => b.baslik.startsWith("C.")).map((b) => b.baslik.split(" ")[0])).toEqual(["C.1.a", "C.1.b", "C.2", "C.3"]);
  });

  test("iki satıra bölünmüş bölüm başlığı ve başlığı tanınmayan bölüm", () => {
    const bolunmus = TAM.replace("DİĞER YAPTIRIM VE TEDBİRLER", "DİĞER YAPTIRIM VE\nTEDBİRLER");
    expect(oku(bolunmus)).toEqual(oku(TAM));
    const yeni = kur(IHRAC, ["B. YEPYENİ ÖRNEKAD KARARLARI", "1. Kurulumuzca yapılan başvurunun incelenmesi sonucunda talebin olumlu karşılanmasına karar verilmiştir."]);
    expect(oku(yeni).at(-1)).toEqual({ baslik: "B.1 · Başlığı tanınmayan bölüm", govde: "Kurulumuzca yapılan başvurunun incelenmesi sonucunda talebin olumlu karşılanmasına karar verilmiştir." });
  });

  test("harfli bölümü olmayan bülten tek bölüm olarak süzülür", () => {
    const b = oku([...BASI, ...SUC_DUYURUSU.slice(-3)].join("\n"));
    expect(b.map((x) => x.baslik)).toEqual(["Bülten metni: işlem yasağı"]);
    expect(b[0]!.govde).not.toMatch(ADLAR);
    expect(b[0]!.govde).toContain("2 yıl işlem yapma yasağı uygulanmasına karar verilmiştir.");
  });
});

describe("tablolar", () => {
  test("ihraç tablosu: her satır bir ihraç, tutar ve satış türü görünür; sayfa başındaki ikinci başlık yinelenmez", () => {
    expect(govde(oku(TAM), "A.1").split("\n")).toEqual([
      "Borçlanma Araçları",
      "Sütunlar: ihraççı türü nominal ihraç tavanı satış türü",
      "- […] Finans Faktoring AŞ Tahvil / Finansman Bonosu 1.052.500.000 Nitelikli Yatırımcı",
      "- […] Yatırım Menkul Değerler AŞ Tahvil / Finansman Bonosu 300.000.000 Tahsisli / Nitelikli Yatırımcı",
      "- […] Sanayi ve Ticaret AŞ Tahvil / Finansman Bonosu 500.000.000 ABD Doları Yurt Dışı",
      expect.stringMatching(/^NOT: Aksi belirtilmedikçe tüm parasal tutarlar TL /),
    ]);
  });

  const SON = "Satırlar verilmedi: kişi mi şirket mi oldukları gösterilmez, resmî bağlantıdan açın]";
  test("yaptırım tablosunun satırı verilmez: tutarları ve dayanağı yazar; şirketin de kişinin de", () => {
    const sirket = govde(oku(TAM), "C.1.a");
    expect(sirket).toContain(`[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 13.650.887,33 TL. Anılan maddeler: II-15.1 sayılı Tebliğ m. 23/2. ${SON}`);
    expect(sirket).toMatch(/\n\(\*\) Şirket’in yapılacak ilk genel kurul toplantısında, .*gerekmektedir\.$/);
    const kisi = govde(oku(TAM), "C.1.b");
    expect(kisi).toContain("idari para cezası uygulanmasına karar verilmiştir.");
    expect(kisi).toContain(`[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 765.432, 1.234.567 TL. Anılan maddeler: VI-104.1 sayılı Tebliğ m. 5/1. ${SON}`);
    for (const c of [sirket, kisi]) expect(c).not.toMatch(/İPC|Kimlik|Sütunlar|\n- /);
  });

  test("yaptırım kararındaki numaralı ad listesinin satırı da sayısı da yazmaz", () => {
    const c = govde(oku(TAM), "C.2");
    expect(c).toContain("6362 sayılı Sermaye Piyasası Kanunu’nun 107 nci maddesi");
    expect(c.endsWith(`\n[Yaptırım tablosu. ${SON}`)).toBe(true);
  });

  test("sayımlar birbirini tutmuyorsa sayı yazılmaz", () => {
    const eksikNo = TAM.replace("56*******78\n", "");
    expect(govde(oku(eksikNo), "C.1.b")).toContain("[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 765.432, 1.234.567 TL.");
  });

  test("bir sayfası resim olabilen bültende hiçbir tablo verilmez", () => {
    const metin = spkBulteni(TAM, { sayi: "2026/77", eksik: true });
    expect(metin).not.toMatch(/1\.052\.500\.000/);
    expect(metin).toContain("[Tablo verilmedi: kişi listesi olabilir");
    expect(metin).toContain("[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 13.650.887,33 TL.");
    expect(metin).toContain("suretiyle olumlu karşılanmasına karar verilmiştir.");
  });

  test("fon listesi: fon türü görünür, adı görünmez", () => {
    expect(govde(oku(TAM), "D.3").split("\n").slice(1)).toEqual(["Sütunlar: fonun ünvanı", "- […] Portföy Yönetimi AŞ Birinci Gayrimenkul Yatırım Fonu", "- […] Portföy Değişken Özel Fon"]);
  });

  test("internet adresi listesi verilmez, sayısı yazar", () => {
    const liste = kur(["C. SUÇ DUYURUSU, İDARİ PARA CEZASI İLE DİĞER YAPTIRIM VE TEDBİRLER", "1. Aşağıdaki internet sitelerine erişimin engellenmesi için gerekli işlemlerin yapılmasına karar verilmiştir.", "https://www.ornekad.com", "uydurmasoyyatirim.net", "3. denemefx.org"]);
    expect(govde(oku(liste), "C.1")).toMatch(/\n\[İnternet adresi listesi verilmedi: 3 adres\]$/);
  });
});

const YAPTIRIM = "C. SUÇ DUYURUSU, İDARİ PARA CEZASI İLE DİĞER YAPTIRIM VE TEDBİRLER";
const CEZA_BASLIGI = ["İPC Uygulanan", "Kişi/Şirket", "TC/Vergi", "Kimlik No", "İPC Uygulanmasına", "Neden Olan Eylem", "Eylemin Aykırılık Teşkil", "Ettiği Düzenleme", "Verilen", "İPC Tutarı"];
const CEZA_GIRISI = ["1. İdari Para Cezaları", "a) Örnekad Yatırım Menkul Değerler AŞ hakkında yapılan inceleme sonucunda aşağıdaki tabloda yer alan idari para cezalarının", "uygulanmasına karar verilmiştir."];

describe("kişi ile şirketin aynı tabloda olması", () => {
  const KARISIK = [
    ...CEZA_GIRISI,
    ...CEZA_BASLIGI,
    "Örnekad Yatırım",
    "Menkul Değerler",
    "AŞ",
    "36******37",
    "Kredi işlemleri kapsamında işlem sınırının",
    "aşılması.",
    "III-39.1 sayılı Tebliğ’in 56 ncı",
    "maddesinin birinci fıkrası.",
    "9.244.134,90",
    "Aracı Kurum’un müşterilerinin borç bakiyesi vermesi.",
    "III-39.1 sayılı Tebliğ’in 11 inci maddesi. 4.991.834,65",
    "Uydurmasoy",
    "GÜNEŞ 12*******34 Mesleki özen ilkesine uyulmaması.",
    "III-39.1 sayılı Tebliğ’in 21 inci",
    "maddesinin birinci fıkrası 1.234.567,89",
    "Kurula gerçeğe aykırı bilgi verilmesi.",
    "SPKn’nun 111 inci maddesi. 765.432,10",
  ];

  test("özet kimin olduğunu söylemez; tutarlar sıralıdır", () => {
    const satirlar = govde(oku(kur([YAPTIRIM], KARISIK)), "C.1").split("\n").slice(2);
    expect(satirlar).toEqual([
      "[Yaptırım tablosu. Tabloda geçen farklı tutarlar: 765.432,10, 1.234.567,89, 4.991.834,65, 9.244.134,90 TL. Anılan maddeler: III-39.1 sayılı Tebliğ m. 56/1, 11, 21/1; 6362 sayılı Kanun m. 111. Geçen konu: gerçeğe aykırı bilgi. Satırlar verilmedi: kişi mi şirket mi oldukları gösterilmez, resmî bağlantıdan açın]",
    ]);
  });

  test("yüklemi olmayan geniş satır düzyazı sayılmaz", () => {
    for (const satir of ["Deniz Güneş 12*******34 işlem sınırının aşılması nedeniyle mesleki özen ilkesine uyulmaması ve bilgi verilmemesi 1.234.567,89 tutarında ceza", "Deniz Güneş işlem sınırının aşılması nedeniyle mesleki özen ilkesine uyulmaması ve bilgi verilmemesi nedeniyle uygulanan 1.234.567,89."]) {
      const m = govde(oku(kur([YAPTIRIM], CEZA_GIRISI, CEZA_BASLIGI, ["Örnekad Yatırım Menkul Değerler AŞ 36******37 İşlem sınırının aşılması. 9.244.134,90", satir])), "C.1").split("\n").slice(2);
      expect(m, satir).toHaveLength(1);
      expect(m[0], satir).toMatch(/^\[Yaptırım tablosu.*Tabloda geçen farklı tutarlar: 1\.234\.567,89, 9\.244\.134,90 TL/);
    }
  });
});

describe("kişi listesinin yerine yazılan", () => {
  const LISTE = [
    YAPTIRIM,
    "1. Suç Duyuruları",
    "a) 6362 sayılı Sermaye Piyasası Kanunu (SPKn) ve ilgili mevzuat kapsamında yapılan incelemeler sonucunda, aşağıdaki tabloda",
    "belirtilen suç duyurularının yapılmasına karar verilmiştir.",
    "Suç Duyurusunda",
    "Bulunulan Kişi TC Kimlik No Suç Duyurusuna",
    "Neden Olan Eylem",
    "Örnekad UYDURMASOY 12*******34 İzinsiz sermaye piyasası faaliyetinde",
    "bulunulması.",
    "SPKn’nun 109 uncu maddesinin",
    "ikinci fıkrası ile 5237 sayılı Türk",
    "Ceza Kanunu’nun 37 nci maddesi.Deniz GÜNEŞ 56*******78",
    "Uzun KAYA 98*******76 Kendisine ait hesapların kullandırılması suretiyle",
    "suça iştirak edilmesi.",
    "SPKn’nun 107/2 ve 109/1 inci maddeleri",
    "Örnekad UYDURMASOY 12*******34",
  ];

  test("dayanak ve kanundaki adıyla konu", () => {
    const m = govde(oku(kur(LISTE)), "C.1");
    expect(m).toMatch(/\n\[Yaptırım tablosu\. Anılan maddeler: 6362 sayılı Kanun m\. 109\/2, 107\/2, 109\/1; 5237 sayılı Kanun m\. 37\. Geçen konu: izinsiz sermaye piyasası faaliyeti, suça iştirak\. Satırlar verilmedi/);
    expect(m).not.toMatch(ADLAR);
  });
});

describe("satırların tablo ile metin arasında bölüşülmesi", () => {
  const ILKE = "E. DUYURU VE İLKE KARARLARI";
  test("iki nokta ile biten başlık, büyük harfli sözlerle başlayan ilk satır ve kısa son satır metindir", () => {
    const b = oku(
      kur([
        ILKE,
        "1. Kurul Karar Organı’nın i-SPK.128.29.1 (05/11/2026 tarihli ve 80/1846 s.k.) sayılı İlke Kararı:",
        "Örnekad Uydurmasoy Yatırım Menkul Değerler AŞ Örnekad Deneme Gayrimenkul Yatırım Ortaklığı AŞ’nin Sermaye Piyasası Kurulu",
        "tarafından yapılan başvurusunun incelenmesi sonucunda ihraç belgesinin fiyat bilgisini içerecek şekilde düzeltilmesine",
        "karar verilmiştir.",
      ]),
    );
    expect(b[0]!.govde.split("\n")).toEqual([
      "Kurul Karar Organı’nın i-SPK.128.29.1 (05/11/2026 tarihli ve 80/1846 s.k.) sayılı İlke Kararı:",
      expect.stringMatching(/^\[…\] Yatırım Menkul Değerler AŞ \[…\] Gayrimenkul Yatırım Ortaklığı AŞ’nin .*içerecek şekilde düzeltilmesine( |\n)karar verilmiştir\.$/),
    ].slice(0, 2));
  });

  test("iki satırlık karar: geniş ilk satır, kısa yüklem satırı", () => {
    const m = govde(oku(kur(["B. YENİ FAALİYET İZİNLERİ", "1. Bağımsız Denetim Kuruluşları", "Örnekad Uydurmasoy Bağımsız Denetim Anonim A.Ş.’nin, “Sermaye Piyasasında Bağımsız Denetim Listesi”ne alınma talebi", "olumlu karşılanmıştır."])), "B.1");
    expect(m).toMatch(/Bağımsız Denetim .*A\.Ş\.’nin, .*alınma talebi olumlu karşılanmıştır\.$/);
    expect(m).not.toMatch(ADLAR);
  });

  test("tek satırlık karar: üç küçük harfli söz ve yüklem yeter, ama yalnız kararın ilk satırında", () => {
    const m = (...x: string[]): string => govde(oku(kur(["B. YENİ FAALİYET İZİNLERİ", ...x])), "B.1");
    expect(m("1. Örnekad Portföy Yönetimi AŞ’nin kuruluşuna izin verilmiştir.")).toBe("[…] Portföy Yönetimi AŞ’nin kuruluşuna izin verilmiştir.");
    expect(m("1. Adı Soyadı", "Deniz Güneş", "Örnekad Uydurmasoy adına izin verilmiştir.")).toBe("[…]\n[Kişi listesi verilmedi]");
  });

  test("tablodan önceki numaralı alt karar ve biten cümle metindir; tablonun tireyle başlayan hücresi tablodan ayrılmaz", () => {
    const m = govde(
      oku(
        kur([
          YAPTIRIM,
          "1. Suç Duyuruları",
          "Örnekad Tekstil Sanayi ve Ticaret AŞ (ORNEK) ve Deneme Elektrik Endüstri AŞ (DENEM) Pay Piyasaları Hakkında Kurul Kararı",
          "piyasalarında gerçekleştirilen işlemler ile ilgili olarak yapılan inceleme sonucunda;",
          "1) Aşağıdaki tabloda yer alan suç duyurularının yapılmasına,",
          "Suç Duyurusunda",
          "Bulunulan Kişi",
          "“Ornekad” uzantılı internet",
          "- İzinsiz sermaye piyasası faaliyetinde bulunulması.",
          "Örnekad UYDURMASOY 12*******34",
        ]),
      ),
      "C.1",
    );
    expect(m).toMatch(/piyasalarında gerçekleştirilen işlemler ile ilgili olarak yapılan inceleme sonucunda;\n1\) Aşağıdaki tabloda yer alan suç duyurularının yapılmasına,\n\[Yaptırım tablosu\. Geçen konu: izinsiz sermaye piyasası faaliyeti\. Satırlar verilmedi: [^\]]*\]$/);
    expect(m).not.toMatch(ADLAR);
  });

  test("kısa cümlelerden oluşan liste tablo sayılmaz; işaretsiz satırda tutar ya da ad geçiyorsa sayılır", () => {
    const metin = (ek: string[]): string => govde(oku(kur([ILKE, "1. Denetim raporunda aşağıdaki bilgilere yer verilmesi gerektiğine ilişkin ilke ve esaslar belirlenmiştir ve buna göre:", ...ek])), "E.1").split("\n").slice(1).join("\n");
    expect(metin(["a. Denetim dönemi itibarıyla işlem yapılan varlıkların listesi.", "b. Müşterilere ait varlıkların cari değeri."])).toBe("a. […] dönemi itibarıyla işlem yapılan varlıkların listesi.\nb. […] ait varlıkların cari değeri.");
    expect(metin(["Denetim dönemi itibarıyla", "işlem yapılan varlıkların listesi.", "Müşterilere ait varlıkların cari değeri."])).toBe("[…] dönemi itibarıyla işlem yapılan varlıkların listesi.\n[…] ait varlıkların cari değeri.");
    expect(metin(["a. Örnekad Uydurmasoy", "b. Deniz Güneş"])).toBe("[Tablo verilmedi: kişi listesi olabilir]");
    for (const ek of ["Örnekad UYDURMASOY tarafından verilen bilgi.", "Kişiye verilen 1.234.567 tutar ile ilgili bilgi."]) expect(metin([ek]), ek).toMatch(/\[(?:Kişi listesi|Tablo) verilmedi/);
  });
});

describe("fon ve kira sertifikası tabloları", () => {
  const ihrac = (...x: string[]): string => govde(oku(kur(["A. İZAHNAME / İHRAÇ BELGESİ ONAYLANAN SERMAYE PİYASASI ARAÇLARI", ...x])), "A.1");
  test("her kaydında şirket ya da fon eki olan tablo, başlığı tanınmasa da verilir; tek eksik kayıt kapatır", () => {
    const FON = ["1. Emeklilik Yatırım Fonu Payları", "Fon Türü Yepyeni Örnekad Sütun", "Örnekad Emeklilik", "AŞ Para Piyasası", "Emeklilik Yatırım Fonu", "8.000.000.000 800.000.000.000 2.000.000.000", "Örnekad Emeklilik AŞ", "Katılım Emeklilik Yatırım Fonu (1)", "10.000.000.000 1.000.000.000.000 - -"];
    const m = ihrac(...FON);
    expect(m).toContain("Emeklilik Yatırım Fonu 8.000.000.000 800.000.000.000 2.000.000.000\n- […] Emeklilik AŞ Katılım Emeklilik Yatırım Fonu (1) 10.000.000.000 1.000.000.000.000 - -");
    expect(m).not.toMatch(ADLAR);
    expect(ihrac(...FON, "Deniz Güneş", "1.000.000 2.000.000")).toMatch(/\n\[Tablo verilmedi: kişi listesi olabilir\]$/);
  });

  test.each([
    ["başlığı şirketi anmayan", ["Sıra Tutar", "Örnekad Holding AŞ 1.000.000", "Deneme Holding AŞ 2.000.000"]],
    ["başlığında kişi sütunu olan", ["Kurucu Yepyeni Kişi", "Örnekad Holding AŞ 1.000.000", "Deneme Holding AŞ 2.000.000"]],
    ["bir hücresinde ada benzeyen iki sözcük olan", ["İhraççı", "Örnekad Holding AŞ 1.000.000", "Deneme Holding AŞ 2.000.000 yetkilisi Deniz Güneş ile"]],
    ["maskeli numara taşıyan", ["İhraççı", "Örnekad Holding AŞ 1.000.000", "Deneme Holding AŞ 12***** 2.000.000"]],
  ])("şirket tablosu olduğu görülmeyen tablo kapalıdır: %s", (_, satirlar) => {
    expect(ihrac("1. Diğer Sermaye Piyasası Araçları", ...satirlar)).toMatch(/verilmedi/);
    expect(ihrac("1. Diğer Sermaye Piyasası Araçları", ...satirlar)).not.toMatch(/[12]\.000\.000/);
  });

  test("fon kullanıcısı sütunu satır sınırını belirsiz yapar: kayıtlara bölünmez ve bunu söyler", () => {
    const m = ihrac("1. Diğer Sermaye Piyasası Araçları", "İhraççı Sermaye Piyasası", "Aracı Türü", "Nominal", "İhraç Tavanı Satış Türü", "Kuruluş/Fon", "Kullanıcı", "Örnekad Varlık", "Kiralama AŞ", "Kira Sertifikası 6.000.000.000 Tahsisli/Nitelikli", "Yatırımcı", "Deneme Katılım", "Bankası AŞ");
    expect(m).toMatch(/\nSütunlar \(satır sınırları belirsiz\): ihraççı .*kullanıcı\n.*Kiralama AŞ Kira Sertifikası 6\.000\.000\.000 Tahsisli \/ Nitelikli Yatırımcı .*Bankası AŞ$/);
    expect(m).not.toMatch(/\n- /);
  });
});

test("ortaklık yapısı değişikliği bölümü tanınır, ortakların tablosu verilmez", () => {
  const b = oku(
    kur([
      "D. SERMAYE PİYASASI KURUMLARININ ORTAKLIK YAPISI DEĞİŞİKLİKLERİ",
      "1. Örnekad Yatırım Menkul Değerler AŞ’nin pay devri öncesi ve pay devri sonrası ortaklık yapısı aşağıdaki tabloda yer almaktadır.",
      "Ortağın Adı Soyadı/Ünvanı Grubu",
      "Pay Tutarı Pay Oranı (%)",
      "Örnekad UYDURMASOY A 5.157.000 3,2743",
      "Deneme Ecza Deposu AŞ - A 49.500.000 31,4286",
    ]),
  );
  expect(b).toEqual([{ baslik: "D.1 · Ortaklık yapısı değişiklikleri: pay devri", govde: expect.stringMatching(/\n\[Kişi listesi verilmedi\]$/) }]);
});

describe("düz metin", () => {
  test("kişi gizli, yaptırımın türü, dayanağı, tarihi ve süresi görünür", () => {
    const c = govde(oku(TAM), "C.3");
    expect(c).toBe(
      "İşlem Yasakları\nKurul Karar Organı’nın 13.10.2026 tarihli kararı ile 6362 sayılı Sermaye Piyasası Kanunu’nun 101 inci maddesinin birinci fıkrası uyarınca […] ve […] borsa ve teşkilatlanmış diğer piyasalarda 2 yıl işlem yapma yasağı uygulanmasına karar verilmiştir.",
    );
  });

  test.each([
    ["Deneme Yatırım Menkul Değerler A.Ş.’nin başvurusu", "[…] Yatırım Menkul Değerler A.Ş.’nin başvurusu"],
    ["Örnekad Uydurmasoy Holding AŞ hakkında karar verilmiştir.", "[…] Holding AŞ hakkında karar verilmiştir."],
    ["Uzun Kaya Gıda Sanayi ve Dış Ticaret Ltd. Şti. hakkında", "[…] Gıda Sanayi ve Dış Ticaret Ltd. Şti. hakkında"],
    ["Örnekad Yatırım ile Uydurmasoy Enerji hakkında", "[…] ile […] hakkında"], // eki olmayan unvan kişi de olabilir
    ["Örnekad Bankası AO ve Deneme Bankası T.A.O.’nun başvurusu", "[…] Bankası AO ve […] Bankası T.A.O.’nun başvurusu"],
    ["Örnekad Portföy Altın Katılım Fonu hakkında", "[…] Portföy […] Katılım Fonu hakkında"],
    ["Borsa İstanbul AŞ ile Merkezi Kayıt Kuruluşu A.Ş. ve İstanbul Takas ve Saklama Bankası AŞ’nin", "Borsa İstanbul AŞ ile Merkezi Kayıt Kuruluşu A.Ş. ve İstanbul Takas ve Saklama Bankası AŞ’nin"],
    ["Deniz Borsa İstanbul Uydurmasoy AŞ hakkında", "[…] AŞ hakkında"],
    ["Örnekad Birinci Gıda Sanayi AŞ ile Örnekad Portföy Birinci Serbest Fon", "[…] Gıda Sanayi AŞ ile […] Portföy Birinci Serbest Fon"], // sıra sözü soyadı da olur, yalnız fon adında görünür
    ["Örnekad Portföy Yönetimi AŞ Dördüncü Gayrimenkul Yatırım Fonu", "[…] Portföy Yönetimi AŞ Dördüncü Gayrimenkul Yatırım Fonu"],
  ])("unvan: %s", (metin, beklenen) => {
    expect(spkMetniniSuz(metin)).toBe(beklenen);
  });

  test.each([
    "III-48.1 sayılı Gayrimenkul Yatırım Ortaklıklarına İlişkin Esaslar Tebliği’nin 28 inci maddesinin birinci fıkrasının (b) bendi",
    "V-101.1 sayılı Bilgi Suistimali ve Piyasa Dolandırıcılığı İncelemelerinde Uygulanacak Tedbirler Tebliği’nin 5 inci maddesinin birinci fıkrası",
    "III-35/A.2 sayılı Kitle Fonlaması Tebliği’nin 6 ncı maddesi",
    "VII-128.8 sayılı Borçlanma Araçları Tebliği",
    "hakkında, 6362 sayılı SPKn’nun 101 inci maddesinin birinci fıkrası uyarınca",
    "Kurul Karar Organı’nın i-SPK.128.29.1 (05/11/2026 tarihli ve 80/1846 s.k.) sayılı İlke Kararı",
    "6102 sayılı Türk Ticaret Kanunu’nun 363 üncü maddesinin birinci fıkrası uyarınca",
    "11.04.2019 tarih ve 21/500 sayılı Kurul Kararı ile kabul edilen",
    "çıkarılmış sermayesinin %1,83’üne tekabül eden 14.512.000 adet B grubu payın",
    "3.000.000.000 TL kayıtlı sermaye tavanı içerisinde 445.243,49 TL idari para cezası",
  ])("dayanak ve tutar gizlenmez: %s", (metin) => {
    expect(spkMetniniSuz(metin)).toBe(metin);
  });

  test.each([
    ["ornekad@ornek.com adresinden", /ornek/],
    ["www.ornekad.com, ornekad.net ve t.me/ornekad üzerinden", /ornek|t\.me/],
    ["@ornekad kullanıcı adlı hesap", /ornek/],
    ["185.125.190.201 numaralı IP adresinden", /185|125|190|201/],
    ["2001:db8:85a3::8a2e:370:7334 adresinden", /2001|370|7334/],
    ["(0 532) 555 12 34 ve 0850 555 12 34 numaralı telefon", /532|555|850/],
    ["“borsa hocası” isimli Telegram kanalında", /hocası/],
    ["“yükselen fon” rumuzlu kullanıcının sosyal medya hesabında", /yükselen/],
    ["X platformundaki “kazandıran hisse” adlı hesap üzerinden", /kazandıran/],
    ["12345678901 kimlik numaralı ve 12*******34 numaralı", /[0-9]{2}/],
  ])("kişiye götüren iz gizlenir: %s", (metin, iz) => {
    expect(spkMetniniSuz(metin)).not.toMatch(iz);
  });

  test("tırnak içindeki mevzuat sözü okunur", () => {
    expect(spkMetniniSuz("6 ncı maddesinde yer alan “Kanun’un 101 inci maddesinin birinci fıkrası uyarınca işlem yasaklı olmaması” şartını")).toContain("“Kanun’un 101 inci maddesinin birinci fıkrası uyarınca işlem yasaklı olmaması” şartını");
    expect(spkMetniniSuz("esas sözleşmesinin ''Sermaye ve Paylar'' başlıklı 6 ncı maddesi")).toBe('esas sözleşmesinin "Sermaye ve Paylar" başlıklı 6 ncı maddesi');
  });

  // Tırnağın içindeki sözler sözlüktedir: gizlenmezse görünür.
  test.each([
    ["‘yükselen hisse’ isimli kanalda", "tek tırnak"],
    ["'yükselen hisse' rumuzlu kullanıcı", "düz tek tırnak"],
    ["`yükselen hisse´ adlı hesap", "aksan işareti"],
    ["'yükselen hisse'nin kullandığı hesap", "kapanışı ek almış"],
    ["“yükselen hisse adlı hesaptan yapılan paylaşım", "kapanmayan"],
    ["‘yükselen hisse adlı hesaptan yapılan paylaşım", "kapanmayan tek tırnak"],
    ["yükselen hisse” isimli kanalda", "açılışı kayıp"],
    ["yükselen hisse” sözüyle", "açılışı kayıp, kanal sözü yok"],
    ["yükselen hisse’ isimli kanalda", "açılışı kayıp tek tırnak"],
    ["'yükselen' hisse' isimli kanalda", "iki kapanış"],
    [`“yükselen hisse ${"karar ".repeat(300)}” başlıklı madde`, "çok uzun"],
    ["sosyal medya hesabında ‘yükselen hisse’ başlıklı yazı", "önünde hesap sözü"],
  ])("tırnak içi gizlenir: %s (%s)", (metin) => {
    expect(spkMetniniSuz(metin)).not.toMatch(/yükselen|hisse/);
  });

  test.each(["“", "‘"])("kapanmayan tırnağın ardındaki bilinen sözcükler de gizlenir: %s", (t) => {
    expect(spkMetniniSuz(`Karar uyarınca ${t}genel kurul kararı ile`)).toBe("Karar uyarınca […]");
  });

  test.each([
    "Kurul’un ve Şirket'in kararı ile Kurulumuz`un kararı",
    "'Kanun’un 101 inci maddesinin birinci fıkrası uyarınca' ibaresi",
  ])("kesme işareti tırnak değildir, mevzuat sözü tek tırnakta da okunur: %s", (metin) => {
    expect(spkMetniniSuz(metin)).toBe(metin);
  });

  test("ayrı düşmüş ek ardını gizletmez", () => {
    expect(spkMetniniSuz("120.000.000 TL ’ye artırılması talebi ile Şirket’ in kararı")).toMatch(/^120\.000\.000 TL .*artırılması talebi ile Şirket.*kararı$/);
  });

  test.each([
    "T.C. kimlik numarası 12.345.678.901 olan",
    "TCKN 12.345.678 olan",
    "vergi numarası 1.234.567.890 olan şirket",
    "sicil no: 123.456.789 ile kayıtlı",
    "pasaport no 12.345.678",
    "telefon 532.555.123",
    "12.345.678 numaralı hesap",
    "IBAN: 12.345.678.901",
    "hesap no 1.234.567",
    "1.234.567.890 ve 12.345.678.901 olarak belirlenmiştir",
  ])("tutara benzeyen numara korunmaz: %s", (metin) => {
    expect(spkMetniniSuz(metin)).not.toMatch(/[0-9]/);
  });

  test.each(["43.815.615.360,80 TL olan sermayesi", "10.000.000.000 adet pay", "1.234.567.890 Türk Lirası", "500.000.000 ABD Doları tutarında", "10.000.000.000 ABD Doları tutarında", "445.243,49 idari para cezası"])("tutar korunur: %s", (metin) => {
    expect(spkMetniniSuz(metin)).toBe(metin);
  });

  test.each(["Deniz", "DENİZ", "Uzun", "Yatırım", "Pay", "Kaya", "Kurul", "Altıncı", "Sanayi"])("olağan sözle aynı yazılan soyadı açılmaz: %s", (soyadi) => {
    for (const metin of [`Örnekad ${soyadi} hakkında idari para cezası`, `Örnekad ${soyadi}’ın pay satışı`, `ve Örnekad ${soyadi} ile Uydurmasoy tarafından`, `Sayın ${soyadi} hakkında karar`]) expect(spkMetniniSuz(metin)).not.toMatch(new RegExp(`(?<!\\p{L})${soyadi}(?!\\p{L})`, "u"));
  });
});

describe("belgenin doğruluğu", () => {
  test("başka bir bültenin belgesi verilmez", () => {
    expect(hata(() => oku(TAM, { sayi: "2026/78" }))).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    expect(oku(TAM.replace("2026/77 05/11/2026", "2026 / 077 05/11/2026"))).toEqual(oku(TAM));
    expect(oku(TAM, { sayi: null })).toEqual(oku(TAM));
  });

  test("numarası okunamayan bülten bunu söyler", () => {
    const [ilk, ...kalan] = oku(TAM.replace("2026/77 05/11/2026", ""));
    expect(ilk!.baslik).toBe(NUMARA_DOGRULANMADI);
    expect(ilk!.govde).toContain("2026/77");
    expect(kalan).toEqual(oku(TAM));
  });

  test("içinde yazı olmayan belge hatadır", () => {
    expect(hata(() => oku([...BASI].join("\n")))).toEqual(["ayristirma_kaymasi", "bolumler_okunamadi"]);
  });
});

test("boşluksuz tutar zinciri taşıyan satırın süresi boyla orantılıdır; tutarla biten satır yine kaydı bitirir", () => {
  // Eski süre 160 bin karakterlik tek satırda 7,6 sn (Tur 22, üçüncü inceleme).
  for (const son of ["x", ",", ""]) {
    const metin = `${BASI.join("\n")}\nA. İZAHNAME VE İHRAÇ BELGESİ ONAYLARI\n1. Borçlanma Araçları\nOrtaklık Tutar\n${"100.000.".repeat(20_000)}100.000${son}\nDeneme Gıda AŞ 100.000`;
    const bas = performance.now();
    spkBulteni(metin, { sayi: "2026/77", eksik: false });
    expect(performance.now() - bas, son).toBeLessThan(2_000);
  }
});

test("süre metnin boyuyla orantılıdır: düşmanca girdiler", () => {
  const N = 60_000;
  const yinele = (s: string): string => s.repeat(Math.ceil(N / s.length));
  const GIRDILER = ["Aa ", "AŞ ", "Aa\n", "1. Aa\n", "a) aa\n", "“", '"a" ', "1.000 ", "II-15.1 ", "Aa BB ", "12*", "_", "Yatırım ", "A. AAAAA\n", "Fon (", "www.a", "ve Aa ", "altı (6) ", "1 250 ", "a b c d e f adlı grup "].map((g) => ["C. SUÇ DUYURUSU\n1. ", yinele(g)] as const);
  // Türü sözlerinden okunan kararda sırası gelen her satır karar sayılabilir.
  const SATIRLAR = ["1. Aa\n2. Bb\n", "2. Aa bb 1.000\n"].map((g) => ["F. DUYURU VE İLKE KARARLARI\n1. alınması yasak\n", yinele(g).repeat(2)] as const);
  // Çok tutarlı uzun karar: bölümü tanınan ve tanınmayan kararda önlem sözleri bütün metinde aranır.
  const TUTARLI = ["satış 1.000 ", "izin A.Ş. ", "satış.", "yetki pay ", "sermaye 1.000 ", "listeden 1.1.2026 ", "Uydurma AŞ 1.000.000 "].flatMap((g) => ["D. DİĞER ÖZEL DURUMLAR\n1. ", "F. DUYURU VE İLKE KARARLARI\n1. "].map((ilk) => [ilk, yinele(g)] as const));
  const NUMARA = ["C. SUÇ DUYURUSU\n1. ", yinele("12*").repeat(3)] as const;
  for (const [ilk, g] of [...GIRDILER, ...SATIRLAR, ...TUTARLI, NUMARA]) {
    const metin = `${BASI.join("\n")}\n${ilk}${g}`;
    const bas = performance.now();
    spkBulteni(metin, { sayi: "2026/77", eksik: false });
    expect(performance.now() - bas, JSON.stringify(g.slice(0, 40))).toBeLessThan(4_000);
  }
});
