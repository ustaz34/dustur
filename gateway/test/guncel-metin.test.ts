// Yönetmelik ve tebliğde iki metinden hangisi okunur (`src/guncel-metin.ts`).

import { describe, expect, it } from "vitest";

import { ayniMevzuatMi, govMetinGovdesi, guncelTutulmuyorMu, imsizAd, kaldirilmaSozu, metinSec } from "../src/guncel-metin";

const AD = "ÖRNEK SATIŞLAR YÖNETMELİĞİ";
const BUGUN = "2026-12-28";
const metin = (ad: string, notlar: string[], maddeler = 6): string =>
  [ad, "", "BİRİNCİ BÖLÜM", "Amaç", ...Array.from({ length: maddeler }, (_, i) => `MADDE ${i + 1} – (1) Bu maddenin hükmü burada yazar. ${notlar[i] ?? ""}`)].join("\n");
const ESKI = "(Değişik:RG-10/8/2024-32628)";
const YENI = "(Değişik:RG-24/5/2025-32909)";

describe("govMetinGovdesi", () => {
  it("Bedesten künyesinin tür, tertip ve numarasını taşır", () => {
    expect(govMetinGovdesi({ tur: "KKY", tertip: "5", mevzuat_no: "20237" })).toEqual({ tur: 7, no: "20237", tertip: "5" });
    expect(govMetinGovdesi({ tur: "TEBLIGLER", tertip: "5", mevzuat_no: "0123" })).toEqual({ tur: 9, no: "123", tertip: "5" });
  });

  it.each([
    ["tür tanınmıyor", { tur: "", tertip: "5", mevzuat_no: "20237" }],
    ["tertip yok", { tur: "KKY", tertip: null, mevzuat_no: "20237" }],
    ["numara sığmıyor", { tur: "KKY", tertip: "5", mevzuat_no: "1234567890" }],
  ])("%s: koordinat uydurulmaz", (_ad, kunye) => {
    expect(govMetinGovdesi(kunye as Parameters<typeof govMetinGovdesi>[0])).toBeNull();
  });
});

it("yalnız yönetmelik ve tebliğde ikinci metin istenir", () => {
  expect(["KKY", "UY", "CB_YONETMELIK", "YONETMELIK", "TEBLIGLER"].every((tur) => guncelTutulmuyorMu({ tur }))).toBe(true);
  expect(["KANUN", "KHK", "CB_KARARNAME", "MULGA", ""].some((tur) => guncelTutulmuyorMu({ tur }))).toBe(false);
});

// Kaynak dipnotun numarasını ada ayraçsız da yapıştırıyor: `… YÖNETMELİĞİ1`.
describe("imsizAd: ada ayraçsız yapışan dipnot numarası", () => {
  it.each([
    ["SENTETİK USULLER YÖNETMELİĞİ1", "SENTETİK USULLER YÖNETMELİĞİ"],
    ["Sentetik Usuller Yönetmeliği12", "Sentetik Usuller Yönetmeliği"],
    ["SENTETİK YÖNETMELİK2 HÜKÜMLERİNE İLİŞKİN TEBLİĞ3", "SENTETİK YÖNETMELİK HÜKÜMLERİNE İLİŞKİN TEBLİĞ"],
    ["SENTETİK GENEL TEBLİĞİ1 (SERİ NO: 5)", "SENTETİK GENEL TEBLİĞİ (SERİ NO: 5)"],
    ["Sentetik Tebliğ¹", "Sentetik Tebliğ"],
    ["SENTETİK HAKKINDA KARARNAME7", "SENTETİK HAKKINDA KARARNAME"],
  ])("%s → %s", (ad, beklenen) => {
    expect(imsizAd(ad)).toBe(beklenen);
  });

  it("adın kendi numarası kalır", () => {
    const adlar = ["İTHALATTA GÖZETİM TEBLİĞİ (TEBLİĞ NO: 2026/1)", "İthalat Tebliği 2026/1", "Sentetik Tebliğ No: 5", "TEBLİĞ2026/1", "TEBLİĞ5/1", "TEBLİĞ2026", "TEBLİĞ 12", "MİLLİ EMLAK GENEL TEBLİĞİ (4)", "TEBLİĞ1.2", "TEBLİĞ2-3", "PAY TEBLİĞİ (VII-128.1)", "COVID19 YÖNETMELİĞİ", "E12 YÖNETMELİK", "KATEGORİ3 TEBLİĞİ", "SAYILI1 YÖNETMELİK", "TEBLİĞ1A"];
    for (const ad of adlar) expect(imsizAd(ad), ad).toBe(ad);
  });

  it("uzun girdide süre doğrusaldır", () => {
    const bas = performance.now();
    for (const oge of ["YÖNETMELİĞİ", "YÖNETMELİĞİ1", "YÖNETMELİĞİ1 ", "1", "TEBLİĞ1/"]) imsizAd(oge.repeat(200_000 / oge.length));
    expect(performance.now() - bas).toBeLessThan(1_000);
  });
});

describe("ayniMevzuatMi", () => {
  it("ada ya da sayfanın başlığına ayraçsız yapışan dipnot numarası mevzuatı değiştirmez; iki numara ayrıysa kanıt yoktur", () => {
    const [ad, govde] = ["SENTETİK USULLER YÖNETMELİĞİ", "\nBİRİNCİ BÖLÜM\nMADDE 1 – (1) Bir."];
    expect(ayniMevzuatMi(ad, `${ad}1${govde}`)).toBe(true);
    expect(ayniMevzuatMi(`${ad}1`, ad + govde)).toBe(true);
    expect(ayniMevzuatMi(`${ad}1`, `${ad}1${govde}`)).toBe(true);
    expect(ayniMevzuatMi(`${ad}1`, `${ad}2${govde}`)).toBe(false);
    expect(ayniMevzuatMi("SENTETİK TEBLİĞ (TEBLİĞ NO: 2026/1)", `SENTETİK TEBLİĞ (TEBLİĞ NO: 2026/2)${govde}`)).toBe(false);
    expect(ayniMevzuatMi(ad, `${ad}1/2${govde}`)).toBe(false);
  });

  it("şapka, büyük harf ve satır sonu ayırmaz", () => {
    expect(ayniMevzuatMi("RESMÎ İLÂN YÖNETMELİĞİ", "\nResmi\nİlan   Yönetmeliği\nMadde 1 – …")).toBe(true);
  });

  it("serinin başka üyesi aynı mevzuat değildir", () => {
    const ad = "MİLLİ EMLAK GENEL TEBLİĞİ (SIRA NO: 334)";
    expect(ayniMevzuatMi(ad, "MİLLİ EMLAK GENEL TEBLİĞİ (SIRA NO: 334)\nMadde 1 – …")).toBe(true);
    expect(ayniMevzuatMi(ad, "MİLLİ EMLAK GENEL TEBLİĞİ (SIRA NO: 335)\nMadde 1 – …")).toBe(false);
  });

  it("ad yalnız maddede geçiyorsa belge o değildir", () => {
    expect(ayniMevzuatMi(AD, `BAŞKA YÖNETMELİK\nMADDE 1 – (1) ${AD} yürürlükten kaldırılmıştır.`)).toBe(false);
  });

  // İki kural birbirini çeker: doğru sayfanın başlığı başka dizilmiş olabilir, yanlış belge de aranan adı içerebilir. İkisi aynı tabloda sınanır.
  const GOVDE = "\nBİRİNCİ BÖLÜM\nAmaç\nMADDE 1 – (1) Metin.\nMADDE 2 – (1) Metin.";
  const SPK = "BİLGİ SUİSTİMALİ VE PİYASA DOLANDIRICILIĞI İNCELEMELERİNDE UYGULANACAK TEDBİRLER TEBLİĞİ (V-101.1)";
  const VUK = "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 509)";
  const TRANSIT = "GÜMRÜK GENEL TEBLİĞİ (TRANSİT REJİMİ) (SERİ NO: 4)";
  const EKIPMAN = "İŞ EKİPMANLARI HAKKINDA YÖNETMELİK";
  const OZEL_DURUM = "ÖZEL DURUMLAR TEBLİĞİ (II-15.1)";
  const MESAFELI = "MESAFELİ SÖZLEŞMELER YÖNETMELİĞİ";
  const SILME = "KİŞİSEL VERİLERİN SİLİNMESİ, YOK EDİLMESİ VEYA ANONİM HALE GETİRİLMESİ HAKKINDA YÖNETMELİK";

  const ADLAR = [
    ...["I", "II", "III", "IV"].map((n) => `ÖZEL TÜKETİM VERGİSİ (${n}) SAYILI LİSTE UYGULAMA GENEL TEBLİĞİ`),
    "TÜRKİYE FİNANSAL RAPORLAMA STANDARDI (TFRS 9) HAKKINDA TEBLİĞ",
    TRANSIT,
    VUK,
    OZEL_DURUM,
    "GAYRİMENKUL YATIRIM ORTAKLIKLARINA İLİŞKİN ESASLAR TEBLİĞİ (III-48.1)",
    SPK,
    "TÜRK OPTİSYEN-GÖZLÜKÇÜLER BİRLİĞİ YÖNETMELİĞİ",
    SILME,
    MESAFELI,
    "FİNANSAL HİZMETLERE İLİŞKİN MESAFELİ SÖZLEŞMELER YÖNETMELİĞİ",
    "MAKİNA EMNİYETİ YÖNETMELİĞİ (2006/42/AT)",
    "ULUSAL MESLEK STANDARTLARINA DAİR TEBLİĞ (TEBLİĞ NO: 2026/10)",
    "5651 SAYILI KANUN KAPSAMINDA VERİLECEK İDARİ PARA CEZALARI HAKKINDA YÖNETMELİK",
    "DEVLET MEMURLARINA VERİLECEK HASTALIK RAPORLARI iLE HASTALIK VE REFAKAT İZNİNE İLİŞKİN USUL VE ESASLAR HAKKINDA YÖNETMELİK",
  ];

  it.each(ADLAR)("sayfa adın kendisiyle başlıyorsa belge odur: %s", (ad) => {
    expect(ayniMevzuatMi(ad, ad + GOVDE)).toBe(true);
    expect(ayniMevzuatMi(ad, `Resmî Gazete Tarihi: 19.10.2019 Resmî Gazete Sayısı: 30923\n${ad}${GOVDE}`), "künye satırı").toBe(true);
    expect(ayniMevzuatMi(ad, `Ticaret Bakanlığından:\n\n${ad}(1)${GOVDE}`), "çıkaran kurum ve sondaki dipnot").toBe(true);
    const araliklar = [...ad.matchAll(/ /g)].map((m) => m.index);
    for (const i of araliklar) expect(ayniMevzuatMi(ad, `${ad.slice(0, i)}\n${ad.slice(i + 1)}${GOVDE}`), `${i}. harfte satır sonu`).toBe(true);
    expect(ayniMevzuatMi(ad, ad.replaceAll(" ", "\n") + GOVDE), "her sözcük ayrı satırda").toBe(true);
  });

  it("adların hiçbiri ötekinin sayfasını doğrulamaz", () => {
    for (const ad of ADLAR) for (const oteki of ADLAR) if (ad !== oteki) expect(ayniMevzuatMi(ad, oteki + GOVDE), `${ad} ↔ ${oteki}`).toBe(false);
  });

  it.each([
    ["ortadaki dipnot", EKIPMAN, "İŞ EKİPMANLARI(1) HAKKINDA YÖNETMELİK"],
    ["köşeli dipnot", EKIPMAN, "İŞ EKİPMANLARI[1] HAKKINDA YÖNETMELİK [2]"],
    ["üst simge dipnot", EKIPMAN, "İŞ EKİPMANLARI¹ HAKKINDA YÖNETMELİK*"],
    ["dipnot künyedeki adda", "İŞ EKİPMANLARI(1) HAKKINDA YÖNETMELİK(2)", EKIPMAN],
    ["parantezin arkasında dipnot", TRANSIT, "GÜMRÜK GENEL TEBLİĞİ (TRANSİT REJİMİ)(1)\n(SERİ NO: 4)(2)"],
    ["numara parantezsiz", OZEL_DURUM, "ÖZEL DURUMLAR TEBLİĞİ\nII - 15.1"],
    ["şapkalı yazım", SILME, SILME.replace("HALE", "HÂLE")],
    ["küçük harf", SILME, "Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hâle Getirilmesi Hakkında Yönetmelik"],
    ["bitişmiş sözcük", MESAFELI, "MESAFELİSÖZLEŞMELER YÖNETMELİĞİ"],
    ["künye aynı satırda", VUK, `Resmî Gazete Tarihi: 19.10.2019 Resmî Gazete Sayısı: 30923 ${VUK}`],
    ["künye satırlara bölünmüş", VUK, `Resmî Gazete Tarihi:\n19.10.2019\nResmî Gazete Sayısı:\n30923 (Mükerrer)\nTEBLİĞ\n${VUK}`],
    ["künyede «Sayı»", MESAFELI, `Resmî Gazete\nTarih: 27/11/2014\nSayı : 29188\n${MESAFELI}`],
    ["gazete sayfasının tepesi", MESAFELI, `27 Kasım 2014 PERŞEMBE\nResmî Gazete\nSayı : 29188\nYÖNETMELİK\n${MESAFELI}`],
    ["karar sayısı", MESAFELI, `Karar Sayısı : 5975\n${MESAFELI}`],
    ["künye adın arkasında", MESAFELI, `${MESAFELI}\n(27/11/2014 tarihli ve 29188 sayılı Resmî Gazete'de yayımlanmıştır.)`],
    ["karar künyesi adın önünde", MESAFELI, `Cumhurbaşkanı Kararının Tarihi: 17/8/2022 No: 5975\nDayandığı Kanunun Tarihi: 7/11/2013 No: 6502\nYayımlandığı R. Gazetenin Tarihi: 18/8/2022 Sayısı: 31927\n${MESAFELI}`],
    ["karar künyesi adın arkasında", MESAFELI, `${MESAFELI}\nBakanlar Kurulu Kararının Tarihi: 2/7/2012 No: 2012/3345\nDayandığı Kanunun Tarihi: 7/11/2013 No: 6502\nYayımlandığı Düsturun Tertibi: 5 Cilt: 52`],
    ["bölüm adı «Uygulama» diye başlıyor", VUK, `${VUK}\nUygulama Esasları\n1.1. Bu Tebliğin konusu`],
    ["giriş cümlesi", VUK, `${VUK}\nBu Tebliğ\n1. Giriş`],
    ["bölüm başlığı aynı satırda", MESAFELI, `${MESAFELI} BİRİNCİ BÖLÜM Amaç`],
    ["mülga imi sayfada", MESAFELI, `${MESAFELI} (MÜLGA)`],
    ["mülga imi künyede", `${MESAFELI} (MÜLGA)`, MESAFELI],
    ["künyede olmayan yönerge numarası", "MAKİNA EMNİYETİ YÖNETMELİĞİ", "MAKİNA EMNİYETİ YÖNETMELİĞİ (2006/42/AT)"],
    ["künyede olmayan SPK numarası", "ÖZEL DURUMLAR TEBLİĞİ", OZEL_DURUM],
  ])("%s belgeyi başka belge yapmaz", (_ne, ad, bas) => {
    expect(ayniMevzuatMi(ad, bas + GOVDE)).toBe(true);
  });

  it.each([
    ["numara uzuyor", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 33)", "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 334)"],
    ["değişiklik yönetmeliği", MESAFELI, `${MESAFELI}NDE DEĞİŞİKLİK YAPILMASINA DAİR YÖNETMELİK`],
    ["kaldıran yönetmelik", MESAFELI, `${MESAFELI}NİN YÜRÜRLÜKTEN KALDIRILMASINA DAİR YÖNETMELİK`],
    ["ek kesme imiyle", MESAFELI, `${MESAFELI}'NDE DEĞİŞİKLİK YAPILMASINA DAİR YÖNETMELİK`],
    ["SPK değişiklik tebliği", OZEL_DURUM, "ÖZEL DURUMLAR TEBLİĞİ (II-15.1)’NDE DEĞİŞİKLİK YAPILMASINA DAİR TEBLİĞ (II-15.1.a)"],
    ["SPK değişiklik numarası", OZEL_DURUM, "ÖZEL DURUMLAR TEBLİĞİ (II-15.1.a)"],
    ["SPK numarası ayrı satırda ek almış", OZEL_DURUM, "ÖZEL DURUMLAR TEBLİĞİ\n(II-15.1)\n'NDE DEĞİŞİKLİK YAPILMASINA DAİR TEBLİĞ"],
    ["noktası düşmüş numara", OZEL_DURUM, "ÖZEL DURUMLAR TEBLİĞİ (II-151)"],
    ["numara sayfada yok", OZEL_DURUM, "ÖZEL DURUMLAR TEBLİĞİ"],
    ["seri numarası sayfada yok", VUK, "VERGİ USUL KANUNU GENEL TEBLİĞİ"],
    ["seri numarası künyede yok", "VERGİ USUL KANUNU GENEL TEBLİĞİ", "VERGİ USUL KANUNU GENEL TEBLİĞİ\n(SIRA NO: 510)"],
    ["dipnota benzeyen seri numarası", "VERGİ USUL KANUNU GENEL TEBLİĞİ (4)", "VERGİ USUL KANUNU GENEL TEBLİĞİ (5)"],
    ["önünde sözcük", "HASTANELER YÖNETMELİĞİ", "ÖZEL HASTANELER YÖNETMELİĞİ"],
    ["önünde sözcük, satır sonuyla", MESAFELI, `FİNANSAL HİZMETLERE İLİŞKİN\n${MESAFELI}`],
    ["önünde sözcük, çıkaran kurumdan sonra", MESAFELI, `Ticaret Bakanlığından: FİNANSAL HİZMETLERE İLİŞKİN\n${MESAFELI}`],
    ["başlık sürüyor", MESAFELI, `${MESAFELI} UYGULAMA TEBLİĞİ`],
    ["başlık alt satırda bağlaçsız sürüyor", MESAFELI, `${MESAFELI}\nUYGULAMA TEBLİĞİ (SERİ NO: 2)`],
    ["başlık alt satırda sürüyor", MESAFELI, `${MESAFELI}\nİLE ABONELİK SÖZLEŞMELERİ YÖNETMELİĞİNDE DEĞİŞİKLİK YAPILMASINA DAİR YÖNETMELİK`],
    ["girişte anılan seri", VUK, "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 510)\n1. Giriş\nBu Tebliğ ile Vergi Usul Kanunu Genel Tebliği (Sıra No: 509) kapsamında"],
    ["girişte satır başında anılan seri", VUK, "VERGİ USUL KANUNU GENEL TEBLİĞİ (SIRA NO: 510)\n1. Giriş\nVergi Usul Kanunu Genel Tebliği (Sıra No: 509)\nyürürlüktedir"],
  ])("adı içeren başka belge o belge değildir: %s", (_ne, ad, bas) => {
    expect(ayniMevzuatMi(ad, bas + GOVDE)).toBe(false);
  });

  it("uzun ve başlığa benzeyen girdide süre patlamaz", () => {
    const ad = Array.from({ length: 80 }, () => "A").join(" ") + " YÖNETMELİĞİ";
    const once = performance.now();
    for (const sayfa of ["A ".repeat(200_000), "(".repeat(400_000), "A(1)".repeat(100_000), `${"A ".repeat(80)}YÖNETMELİĞİ ${"(x)".repeat(100_000)}`, "a:\n".repeat(100_000)]) ayniMevzuatMi(ad, sayfa);
    expect(performance.now() - once).toBeLessThan(500);
  });

  it("ayırt etmeyen kısa ad kanıt sayılmaz", () => {
    expect(ayniMevzuatMi("TEBLİĞ", "TEBLİĞ\nMadde 1 – …")).toBe(false);
  });
});

describe("kaldirilmaSozu", () => {
  const SOZ = "Bu Yönetmelik 1/3/2026 tarihli ve 33180 sayılı Resmî Gazete'de yayımlanan Yönetmelik ile yürürlükten kaldırılmıştır.";

  it("sayfanın başındaki sözü olduğu gibi verir", () => {
    expect(kaldirilmaSozu(`${AD}\n  ${SOZ}  `)).toBe(SOZ);
    expect(kaldirilmaSozu(`${AD}\nBU YÖNETMELİK YÜRÜRLÜKTEN KALDIRILMIŞTIR\nMADDE 1 – (1) Metin.`)).toBe("BU YÖNETMELİK YÜRÜRLÜKTEN KALDIRILMIŞTIR");
  });

  it("uzun satırın sonu kalır", () => {
    const soz = kaldirilmaSozu(`${AD}\n${"Uzun giriş. ".repeat(60)}${SOZ}`)!;
    expect(soz.startsWith("… ")).toBe(true);
    expect(soz.endsWith(SOZ)).toBe(true);
    expect(soz.length).toBeLessThanOrEqual(260);
  });

  it("maddede geçen söz başka mevzuat içindir", () => {
    expect(kaldirilmaSozu(`${AD}\nMADDE 1 – (1) Eski Yönetmelik yürürlükten kaldırılmıştır.`)).toBeNull();
    expect(kaldirilmaSozu(metin(AD, [ESKI]))).toBeNull();
  });
});

describe("metinSec", () => {
  it("mevzuat.gov.tr'de eldekinde olmayan değişiklik varsa o okunur", () => {
    expect(metinSec(AD, metin(AD, [ESKI]), metin(AD, [ESKI, YENI]), BUGUN)).toEqual({
      secilen: "mevzuat_gov",
      neden: "yeni",
      gov: { tarih: "2025-05-24", sayi: "32909" },
      bedesten: { tarih: "2024-08-10", sayi: "32628" },
    });
  });

  it("eldeki metnin notunda yıl ileri yazılmışsa sonraki doğru metin eski sayılmaz", () => {
    const ILERI = "(Değişik:RG-10/8/2026-32628)";
    expect(metinSec(AD, metin(AD, [ILERI]), metin(AD, [ESKI, YENI]), BUGUN)).toMatchObject({ secilen: "mevzuat_gov", neden: "yeni", gov: { tarih: "2025-05-24" }, bedesten: null });
    expect(metinSec(AD, metin(AD, [ILERI]), metin(AD, [ILERI, YENI]), BUGUN)).toMatchObject({ secilen: "mevzuat_gov", neden: "yeni" });
  });

  it("son değişiklik aynıysa ve hiç değişmemişse de mevzuat.gov.tr okunur", () => {
    expect(metinSec(AD, metin(AD, [ESKI]), metin(AD, [ESKI]), BUGUN)).toMatchObject({ secilen: "mevzuat_gov", neden: "ayni" });
    expect(metinSec(AD, metin(AD, []), metin(AD, []), BUGUN)).toMatchObject({ secilen: "mevzuat_gov", neden: "ayni", gov: null, bedesten: null });
  });

  it.each([
    ["daha eskiyse", metin(AD, [ESKI]), "eski"],
    ["değişiklik günü taşımıyorsa", metin(AD, []), "gunsuz"],
    ["başka belgeyse", metin("BAŞKA İŞLER YÖNETMELİĞİ", [YENI]), "dogrulanamadi"],
    ["yarısından kısaysa", metin(AD, [YENI], 1), "kisa"],
    ["yalnız kaldırıldığını söylüyorsa", `${AD}\nBu Yönetmelik yürürlükten kaldırılmıştır.`, "gunsuz"],
  ])("sayfa %s eldeki metin kalır", (_ad, gov, neden) => {
    expect(metinSec(AD, metin(AD, [ESKI, YENI]), gov, BUGUN)).toMatchObject({ secilen: "bedesten", neden });
  });
});
