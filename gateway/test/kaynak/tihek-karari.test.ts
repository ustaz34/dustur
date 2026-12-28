// TİHEK kararı → verilen bölümler, gerçek sözlükle (`src/kaynak/{reklam,karar,tihek}-sozluk.json`). Bütün adlar, numaralar ve olaylar UYDURMADIR.

import { describe, expect, test } from "vitest";

import { EK as URETICININ_EKI, SOYADI_BICIMI as URETICININ_BICIMI } from "../../scripts/karar-sozluk.mjs";
import { EK, suzgecKur } from "../../src/kaynak/kapali-sozluk";
import { karariSuz, SOYADI_BICIMI } from "../../src/kaynak/karar-suzgeci";
import { tihekBolumleri, tihekKararMetni, tihekSuz } from "../../src/kaynak/tihek-karari";

/** Her sayfanın altında yinelenen satırlar; ikinci takımı sayfa numarasıyla biter. */
const ALTLIK = [
  "Bu belge, güvenli elektronik imza ile imzalanmıştır.",
  "Belge Doğrulama Kodu : ABCD-1234 Belge Doğrulama Adresi : https://ornek.test/dogrula",
  "Adres: Hayalcadde Cad. No: 98 06999 Örnekmahalle-ANKARA",
  "Telefon No : 3120000000 Faks No : 3120000001",
  "e-Posta : / Kep Adresi : ornek@hs99.kep.test",
  "Ayrıntılı Bilgi İçin:",
  "Telefon No:",
  "İnternet Adresi : https://www.ornek.test/ 1 / 3",
];
const KUNYE = [
  "T.C.", "TÜRKİYE İNSAN HAKLARI VE EŞİTLİK KURUMU BAŞKANLIĞI", "KURUL KARARI",
  "Başvuru Numarası : 2026/8101", "Toplantı Tarihi/Sayısı : 04.03.2026/901", "Karar Numarası : 2026/8501",
  "Başvuran : Uydurmaad Örneksoy", "Başvuran Vekili/ Temsilcisi : Av. Düzmece Denemeli", "Adres : Kurgumahalle 7. Sokak No: 12 Hayalkent",
  "Muhatap Kurum/Kişi : 1- Hayalkent Belediyesi", "2- Yalancı Sözde", "Muhatap Adres : -",
];
const KARAR = [
  ...KUNYE,
  "I. BAŞVURU KONUSU",
  "1. Başvuru, engelli başvuranın iş başvurusunun Yalancı Sözde tarafından reddedilmesi nedeniyle",
  "ayrımcılık yasağının ihlal edildiği iddiasına ilişkindir.",
  "II. İNCELEME SÜRECİ",
  "2. Başvuran, başvuru dilekçesinde özetle:",
  "a. Uydurmaad Örneksoy olarak yazılı başvuru yaptığını,",
  ...ALTLIK,
  "b. Başvurusunun reddedildiğini ifade etmiştir.",
  "3. Muhatap Hayalkent Belediyesi yazılı görüşünde, işlemin mevzuata uygun olduğunu belirtmiştir.",
  "III. İLGİLİ MEVZUAT",
  "4. 6701 sayılı Kanun’un 3. maddesi uyarınca herkes hukuken tanınmış hak ve hürriyetlerden yararlanmada eşittir.",
  "IV. DEĞERLENDİRME VE GEREKÇE",
  "5. Başvuruda ayrımcılık yasağının ihlal edilip edilmediği incelenmiştir.",
  "6. Bu nedenlerle ayrımcılık yasağının ihlal edildiği kanaatine varılmıştır.",
  "V. KARAR",
  "A. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,",
  "B. Muhatap Hayalkent Belediyesi hakkında 10.000,00 TL idari para cezası uygulanmasına,",
  "C. Kararın taraflara tebliğine,",
  "4/3/2026 tarihinde OY ÇOKLUĞUYLA karar verildi.",
  "Prof. Dr. Kurgu BAŞKANOĞLU", "Kurul Başkanı", "Hayali ÜYEGİL", "Kurul Üyesi", "Dr. Temsili İMZACI", "Kurul Üyesi",
  ...ALTLIK,
];
const KARSI_OY = ["KARŞI OY GEREKÇESİ", "Başvuruda ayrımcılık yasağı ihlal edilmemiştir; çoğunluğun kararına katılmıyorum.", "Hayali ÜYEGİL", "Kurul Üyesi"];
const BESI = ["Başvurunun konusu", "İnceleme süreci", "İlgili mevzuat", "Değerlendirme ve gerekçe", "Karar"];
const ADLAR = /uydurmaad|örneksoy|düzmece|denemeli|kurgu|hayal|yalancı|sözde|başkanoğlu|üyegil|temsili|imzacı/iu;

const bol = (s: readonly string[]): Record<string, string> => Object.fromEntries(tihekBolumleri(s.join("\n")).map(({ baslik, birimler }) => [baslik, birimler.map((b) => b.no + b.metin).join("\n")]));
const basliklar = (metin: string): string[] => [...metin.matchAll(/^## (.*)$/gmu)].map((m) => m[1]!);
const metni = (s: readonly string[]): string => tihekKararMetni(s.join("\n"));

describe("bölümler", () => {
  test("konu, süreç, mevzuat, gerekçe ve karar verilir; taraf satırı, adres, heyet, imza ve sayfa altlığı verilmez", () => {
    const metin = metni(KARAR.map((s) => s.replace("OY ÇOKLUĞUYLA", "OY BİRLİĞİYLE")));
    expect(basliklar(metin)).toEqual(BESI);
    expect(metin).not.toMatch(ADLAR);
    expect(metin).not.toMatch(/2026\/8101|06999|312000|kep|Kurul (?:Başkanı|Üyesi)|elektronik imza|Doğrulama|1 \/ 3/u);
    expect(metin).toContain("5. Başvuruda ayrımcılık yasağının ihlal edilip edilmediği incelenmiştir.");
    expect(metin).toContain("A. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,");
    expect(metin).toContain("10.000,00 TL idari para cezası uygulanmasına,");
    expect(metin.endsWith("C. Kararın taraflara tebliğine,\n4/3/2026 tarihinde OY BİRLİĞİYLE karar verildi.")).toBe(true);
  });

  test("süzgeçten önce de taraf satırları, adres ve imza bölümlerde yoktur; paragrafın satırları birleşir", () => {
    const b = bol(KARAR);
    const hepsi = Object.values(b).join("\n");
    for (const s of ["Düzmece", "Kurgumahalle", "BAŞKANOĞLU", "ÜYEGİL", "İMZACI", "Hayalcadde", "Kurul Üyesi", "ornek"]) expect(hepsi, s).not.toContain(s);
    expect(b["Başvurunun konusu"]).toBe("1. Başvuru, engelli başvuranın iş başvurusunun Yalancı Sözde tarafından reddedilmesi nedeniyle ayrımcılık yasağının ihlal edildiği iddiasına ilişkindir.");
    expect(b["İnceleme süreci"]!.split("\n").map((s) => s.slice(0, 5))).toEqual(["2. Ba", "a. Uy", "b. Ba", "3. Mu"]);
  });

  test("sayfanın son sözüne yapışan sayfa numarası (`nedeniyle2 / 4`) metne karışmaz", () => {
    const b = bol(KARAR.map((s) => (s.endsWith("reddedilmesi nedeniyle") ? `${s}2 / 4` : s)));
    expect(b["Başvurunun konusu"]).toContain("reddedilmesi nedeniyle ayrımcılık yasağının");
  });

  test("satıra bölünmüş ad, ikinci satırı sözlükteki bir sözcük olsa da gizlenir", () => {
    const metin = metni(KARAR.flatMap((s) => (s.startsWith("5. ") ? ["5. Tanık Uydurmaad", "Karar ile Örneksoy", "Hüküm dinlenmiştir."] : [s])));
    expect(metin).not.toMatch(/Hüküm|Karar ile/u);
  });

  test("paragraf numarası kaynaktaki gibi kalır; satır başına düşen «5. Asliye …», «6. Maddesi» ve sırası tutmayan sayı numara sayılmaz", () => {
    const b = bol(KARAR.flatMap((s) => (s.startsWith("6. ") ? ["6. Dava", "7. Asliye Hukuk Mahkemesinde görülmüş, Kanun’un", "7. Maddesi uygulanmıştır.", "48. Genel Kurul", s.replace("6.", "7.")] : [s])));
    expect(b["Değerlendirme ve gerekçe"]!.split("\n")).toEqual([
      "5. Başvuruda ayrımcılık yasağının ihlal edilip edilmediği incelenmiştir.",
      "6. Dava 7. Asliye Hukuk Mahkemesinde görülmüş, Kanun’un 7. Maddesi uygulanmıştır. 48. Genel Kurul",
      "7. Bu nedenlerle ayrımcılık yasağının ihlal edildiği kanaatine varılmıştır.",
    ]);
  });

  test("satır başına düşen tarih paragraf numarası sayılmaz, rakamla başlayan paragraf sayılır", () => {
    const b = bol(KARAR.flatMap((s) => (s.startsWith("6. ") ? ["6. 6701 sayılı Kanun uyarınca başvuru", "07.09.2025 tarihinde incelenmiştir.", s.replace("6.", "7.")] : [s])));
    expect(b["Değerlendirme ve gerekçe"]!.split("\n").slice(1, 2)).toEqual(["6. 6701 sayılı Kanun uyarınca başvuru 07.09.2025 tarihinde incelenmiştir."]);
    expect(bol(KARAR.map((s) => s.replace("4/3/2026", "04.03.2026")))["Karar"]!.split("\n").at(-1)).toBe("04.03.2026 tarihinde OY ÇOKLUĞUYLA karar verildi.");
  });

  test("numarası rakama bitişik yazılmış ya da bir öncekini atlamış paragraf da ayrılır; tutar ve tarih ayrılmaz", () => {
    const b = bol(KARAR.flatMap((s) => (s.startsWith("6. ") ? ["6.20/4/2016 tarihli ve 6701 sayılı Kanun uygulanır.", "7.6701 sayılı Kanun", "8.000,00 TL ceza öngörür.", "10. Başvuru bu nedenle incelenmiştir. Tutarı", "11.500,00 TL olan ceza", "11.09.2025 tarihinde verilmiştir."] : [s])));
    expect(b["Değerlendirme ve gerekçe"]!.split("\n").slice(1)).toEqual([
      "6. 20/4/2016 tarihli ve 6701 sayılı Kanun uygulanır.",
      "7. 6701 sayılı Kanun 8.000,00 TL ceza öngörür.",
      "10. Başvuru bu nedenle incelenmiştir. Tutarı 11.500,00 TL olan ceza 11.09.2025 tarihinde verilmiştir.",
    ]);
  });

  test("satır başına düşen baş harf bent sayılmaz", () => {
    const s = KARAR.flatMap((x) => (x.startsWith("5. ") ? ["5. Başvuruyu yapan", "A. Karar isimli kişi dinlenmiştir."] : [x]));
    expect(bol(s)["Değerlendirme ve gerekçe"]).toContain("5. Başvuruyu yapan A. Karar isimli kişi");
    expect(metni(s)).not.toMatch(/yapan A\. |Karar isimli/u);
  });

  test.each<[string, string]>([
    ["I. BAŞVURU KONUSU", "I. BAŞVURUNUN KONUSU"], ["I. BAŞVURU KONUSU", "I-BAŞVURU KONUSU:"], ["I. BAŞVURU KONUSU", "BAŞVURU KONUSU İDDİALAR"], ["I. BAŞVURU KONUSU", "BAŞVURU KONUSU:"], ["I. BAŞVURU KONUSU", "BAŞVURU KONUSU :"], ["II. İNCELEME SÜRECİ", "BAŞVURU SÜRECİ:"], ["I. BAŞVURU KONUSU", "I. İDDİALAR"], ["I. BAŞVURU KONUSU", "I. Başvurunun Konusu"], ["I. BAŞVURU KONUSU", "1. BAŞVURU KONUSU"],
    ["II. İNCELEME SÜRECİ", "II. BAŞVURU İNCELEME SÜRECİ"], ["II. İNCELEME SÜRECİ", "II) İNCELEME SÜRECİ"],
    ["III. İLGİLİ MEVZUAT", "III. İLGİLİ HUKUK"], ["III. İLGİLİ MEVZUAT", "III. ULUSAL VE ULUSLARARASI MEVZUAT"],
    ["IV. DEĞERLENDİRME VE GEREKÇE", "IV. DEĞERLENDİRME"], ["IV. DEĞERLENDİRME VE GEREKÇE", "IV. İNCELEME VE DEĞERLENDİRME"], ["IV. DEĞERLENDİRME VE GEREKÇE", "IV. GEREKÇE"], ["IV. DEĞERLENDİRME VE GEREKÇE", "D E Ğ E R L E N D İ R M E"],
    ["V. KARAR", "V. SONUÇ"], ["V. KARAR", "V. SONUÇ VE KARAR"], ["V. KARAR", "K A R A R"], ["V. KARAR", "V. HÜKÜM:"], ["V. KARAR", "KARAR :"], ["V. KARAR", "V. KURUL KARARI"],
  ])("başlığın başka yazımı: «%s» yerine «%s»", (eski, yeni) => {
    expect(basliklar(metni(KARAR.map((s) => (s === eski ? yeni : s))))).toEqual([...BESI, "Karşı oy"]);
  });

  test("aynı türden iki başlık tek bölümdür", () => {
    const s = KARAR.flatMap((x) => (x.startsWith("6. ") ? ["B. ESASIN DEĞERLENDİRİLMESİ", x] : [x]));
    expect(basliklar(metni(s))).toEqual([...BESI, "Karşı oy"]);
  });

  test("gerekçede anılan başka kararın «karar verildi» sözü ve alıntının «KARAR» satırı kararın sonucu sayılmaz", () => {
    const s = KARAR.flatMap((x) => (x.startsWith("5. ") ? ["KARAR", "Anılan davada davanın reddine karar verildi.", x] : [x]));
    const b = bol(s);
    expect(b["Karar"]).toContain("İHLAL EDİLDİĞİNE");
    expect(b["Karar"]).not.toContain("Anılan davada");
    expect(b["Değerlendirme ve gerekçe"]).toContain("Anılan davada");
  });

  test("«karar verildi» yazmayan sonuç imzada biter", () => {
    const b = bol(KARAR.map((s) => s.replace(" karar verildi.", "")));
    expect(b["Karar"]!.endsWith("4/3/2026 tarihinde OY ÇOKLUĞUYLA")).toBe(true);
  });

  test.each<[string, readonly string[]]>([
    ["karar başlığı yok", KARAR.filter((s) => s !== "V. KARAR")],
    ["gerekçe başlığı yok", KARAR.filter((s) => s !== "IV. DEĞERLENDİRME VE GEREKÇE")],
    ["yalnız künye", KUNYE],
  ])("%s: metin verilmez", (_ad, satirlar) => {
    expect(() => metni(satirlar)).toThrow(expect.objectContaining({ sebep: "ayristirma_kaymasi", ayrinti: "bolumler_okunamadi" }));
  });
});

describe("inceleme bulguları (26 Aralık 2026)", () => {
  const degis = (...ciftler: [string, string | string[]][]): string[] => KARAR.flatMap((s) => ciftler.find(([bas]) => s.startsWith(bas))?.[1] ?? [s]);
  const KONUSUZ = "Başvurunun konusu ayrılamadı, verilmedi.";

  test("I-1: soyadı ya da ad olabilen olağan söz cümle başında ve küçük harfle kişi sözünün yanında görünmez", () => {
    for (const w of ["demirbaş", "altsoy", "fırsat", "beceri", "kırkbeş", "muvazzaf", "mütevelli", "göremez"]) {
      const Bas = w[0]!.toLocaleUpperCase("tr") + w.slice(1);
      for (const s of [`${Bas} hakkında tutanak düzenlenmiştir.`, `${w.toLocaleUpperCase("tr")}, sağlık kuruluna sevk edilmiştir.`, `başvuran ${w} hakkında`]) expect(tihekSuz(s).toLocaleLowerCase("tr"), s).not.toContain(w);
    }
  });

  test.each<[string, string[]]>([
    ["tanınmayan başlık", ["I. BAŞVURU"]], ["başka söz", ["I. BAŞVURANIN BEYANLARI"]], ["başlık yok", []],
  ])("I-2: konu bölümü ayrılamadıysa ilk satır bunu söyler, metin yine verilir: %s", (_ad, yerine) => {
    const metin = metni(KARAR.flatMap((s) => (s === "I. BAŞVURU KONUSU" ? yerine : [s])));
    expect(metin.split("\n")[0]).toBe(KONUSUZ);
    expect(metin).toContain("Karar tarihi: 04.03.2026");
    expect(metin).toContain("## İnceleme süreci\n2. Başvuran, başvuru dilekçesinde özetle:");
    expect(metni(KARAR)).not.toContain(KONUSUZ);
  });

  test("I-2: süreç başlığı da yoksa metin gerekçeyle başlar; gerekçe ya da karar yoksa hiç verilmez", () => {
    const yok = (...b: string[]): string[] => KARAR.filter((s) => !b.includes(s));
    expect(metni(yok("I. BAŞVURU KONUSU", "II. İNCELEME SÜRECİ")).startsWith(`${KONUSUZ}\n\nKarar tarihi: 04.03.2026\n\n## İlgili mevzuat\n4. 6701`)).toBe(true);
    for (const b of ["IV. DEĞERLENDİRME VE GEREKÇE", "V. KARAR"]) expect(() => metni(yok("I. BAŞVURU KONUSU", b)), b).toThrow("bolumler_okunamadi");
  });

  test("I-2: numarasız tam başlık ve metinle aynı satırdaki başlık tanınır; cümlenin ortasındaki «Karar» satırı tanınmaz", () => {
    const beklenen = [...BESI, "Karşı oy"];
    for (const [eski, yeni] of [["I. BAŞVURU KONUSU", "Başvurunun Konusu"], ["II. İNCELEME SÜRECİ", "İnceleme Süreci"], ["III. İLGİLİ MEVZUAT", "İlgili Mevzuat"], ["IV. DEĞERLENDİRME VE GEREKÇE", "Değerlendirme ve Gerekçe"], ["V. KARAR", "Karar"], ["V. KARAR", "Sonuç"]] as const)
      expect(basliklar(metni(KARAR.map((s) => (s === eski ? yeni : s)))), yeni).toEqual(beklenen);
    expect(basliklar(metni([...KARAR, "Karşı Oy", ...KARSI_OY.slice(1)])).at(-1)).toBe("Karşı oy");
    expect(metni([...KARAR, "Karşı Oy", ...KARSI_OY.slice(1)])).toContain("çoğunluğun kararına katılmıyorum.");
    const ayni = bol(KARAR.flatMap((s) => (s === "I. BAŞVURU KONUSU" ? [] : s.startsWith("1. ") ? [`I. BAŞVURU KONUSU: ${s.slice(3)}`] : s === "V. KARAR" ? [] : s.startsWith("A. ") ? [`V. KARAR: ${s}`] : [s])));
    expect(ayni["Başvurunun konusu"]).toMatch(/^Başvuru, engelli başvuranın/u);
    expect(ayni["Karar"]).toMatch(/^A\. Başvuruda ayrımcılık/u);
    expect(bol(degis(["5. ", ["5. Kurulun önceki", "Karar", "yönünden inceleme yapılmıştır."]]))["Değerlendirme ve gerekçe"]).toContain("5. Kurulun önceki Karar yönünden inceleme yapılmıştır.");
  });

  test("I-3: altlık yalnız bütün satırı altlık olan satırdır; cümlenin satırı silinmez", () => {
    for (const orta of ["internet sitesinde yer alan ilanda kadın adayların", "web sitesi üzerinden yapılan başvurunun", "kep adresine gönderilen başvurunun", "elektronik ağ üzerinden yapılan başvurunun", "ayrıntılı bilgi için yapılan başvurunun", "sayfa 3 ve devamında yer alan", "bu belge, güvenli elektronik imza ile gönderilen", "tel. ile yapılan başvurunun", "15", "3 / 4", "04.03.2025", "sayfa 5"])
      expect(bol(degis(["5. ", ["5. Kurulun incelemesinde", orta, "bin liradan az olamaz."]]))["Değerlendirme ve gerekçe"], orta).toContain(`5. Kurulun incelemesinde ${orta} bin liradan az olamaz.`);
    const b = bol(degis(["5. ", ["5. Kurulun incelemesinde", ...ALTLIK, "bu durum görülmüştür.", ...ALTLIK.slice(0, 7), "Sayfa 2", "2", "Muhatap Adres : Hayalcadde 5"]]))["Değerlendirme ve gerekçe"]!;
    expect(b).toContain("5. Kurulun incelemesinde bu durum görülmüştür.");
    expect(b).not.toMatch(/Sayfa|1 \/ 3|Hayalcadde|: /u);
  });

  test("I-3: imzadan önceki satır ad değilse silinmez", () => {
    expect(bol([...KARAR, "KARŞI OY GEREKÇESİ", "Başvuruda ihlal bulunduğu kanaatindeyim", "Kurul Üyesi"])["Karşı oy"]).toBe("Başvuruda ihlal bulunduğu kanaatindeyim");
  });

  test("I-4: karar tarihi yalnız «tarihinde, gününde, günü» sözünden; iki farklı aday varsa yazılmaz", () => {
    const toplantisiz = (...ciftler: [string, string | string[]][]): string => metni(degis(...ciftler).filter((s) => !s.startsWith("Toplantı")));
    expect(toplantisiz(["B. ", "B. Kurulun 10.05.2023 tarihli kararının kaldırılmasına karar verilmiştir."])).toContain("Karar tarihi: 04.03.2026");
    expect(toplantisiz(["B. ", "B. Kurulun 10.05.2023 tarihinde aldığı kararın kaldırılmasına karar verilmiştir."])).not.toContain("Karar tarihi");
    expect(toplantisiz(["4/3/2026", "05.01.2026 tarihli başvurunun reddine OY BİRLİĞİYLE karar verildi."])).not.toContain("Karar tarihi");
    expect(toplantisiz(["4/3/2026", "05.01.2026 tarihli başvurunun reddine 04.03.2026 gününde OY BİRLİĞİYLE karar verildi."])).toContain("Karar tarihi: 04.03.2026");
  });

  test("I-5: koğuş ve oda kodu, rapor, protokol ve infaz dosyası numarası, doğum günü ve yılı gizlenir", () => {
    for (const s of ["Mahpus C-57’de kalmaktadır.", "mahpus C-57'de tek başına tutulmuştur", "C-57 ve C-58 numaralı koğuşlarda", "C-57, D/57 ve E-57 koğuşlarında", "c-57 numaralı koğuşta", "57 numaralı koğuşta", "57. koğuşta kalan", "koğuş numarası 57 olan", "2057/12345 sayılı sağlık kurulu raporu", "2024/57 sayılı infaz dosyası", "2024/57 numaralı rapor", "rapor no: 2024/57", "protokol numarası 2024/57 olan", "infaz dosyası no 2024/57", "Başvuran 12.05.1957 doğumlu", "1957 doğumlu başvuran", "12 Mayıs 1957 doğumlu", "1957 yılında doğan başvuran", "doğum tarihi 12.05.1957 olan", "doğum yılı: 1957", "12.05.1957 tarihinde doğan", "1957 Hayalkent doğumlu", "sicil no 57", "sicil numarası: 57"])
      expect(tihekSuz(s), s).not.toMatch(/57|58/u);
    for (const s of ["12.05.2024 tarihli rapor", "2024/57 sayılı karar", "5275 sayılı Kanun", "2024/57 E. sayılı karar", "raporu 12.05.2024 tarihinde", "2024 yılında verilen rapor", "Sözleşme’ye Ek 1 No’lu Protokol", "9/1-i maddesi", "6701 sayılı Kanun uyarınca rapor"])
      expect(tihekSuz(s).match(/[0-9]+/gu), s).toEqual(s.match(/[0-9]+/gu));
  });

  test("M-2: uzun bitişik büyük harf dizisi süreyi büyütmez", () => {
    const s = [...KARAR.slice(0, KARAR.indexOf("C. Kararın taraflara tebliğine,")), `${"A".repeat(60)}1`, "Kurul Başkanı"];
    const basla = performance.now();
    bol(s);
    expect(performance.now() - basla).toBeLessThan(500);
  });

  test("M-3: karar, imzadan önceki oylamada biter; tanınmayan karşı oy karara karışmaz", () => {
    const s = [...KARAR.filter((x) => !/^(?:Kurul Üyesi|Kurul Başkanı)$/u.test(x)), "Kurul Başkanı Kurul Üyesi", "AYRIK OY", "Başvuruda ihlal bulunmadığına karar verilmiştir."];
    expect(bol(s)["Karar"]!.endsWith("OY ÇOKLUĞUYLA karar verildi.")).toBe(true);
  });

  test("M-4: karardan sonraki ek ya da farklı gerekçe verilmez, bu söylenir", () => {
    const SOZ = "Kararın tarih ve oy yazan son cümlesinden sonraki yazı (ek gerekçe, görüş ya da başka bir hüküm) ayrılamadı, verilmedi.";
    for (const b of ["FARKLI GEREKÇE", "EK GEREKÇE", "EK GÖRÜŞ"]) expect(metni([...KARAR, b, "Karara farklı gerekçeyle katılıyorum."]), b).toContain(SOZ);
    expect(metni([...KARAR, "Karara başka nedenlerle ve ek olarak katılıyorum."])).toContain(SOZ);
    for (const s of [KARAR, [...KARAR, ...KARSI_OY], [...KARAR, "(Karşı Oy)"], [...KARAR, "Ek: Karşı Oy (1 sayfa)", "TÜRKİYE İNSAN HAKLARI VE EŞİTLİK KURUMU", ...KARSI_OY]]) expect(metni(s)).not.toContain(SOZ);
  });

  test("M-5: künyedeki büyük harfli muhatap satırı bölüm başlığı sanılmaz", () => {
    const s = KARAR.flatMap((x) => (x.startsWith("Muhatap Kurum") ? ["Muhatap Kurum/Kişi :", "HAYALÎ SAVUNMA SANAYİİ BAŞKANLIĞI", "7. Cadde No: 12 Hayalkent"] : [x]));
    expect(basliklar(metni(s))).toEqual([...BESI, "Karşı oy"]);
    expect(metni(s).split("\n\n")[1]).toMatch(/^## Başvurunun konusu\n1\. Başvuru/u);
  });
});

describe("ikinci inceleme (26 Aralık 2026)", () => {
  const degis = (...ciftler: [string, string | string[]][]): string[] => KARAR.flatMap((s) => ciftler.find(([bas]) => s.startsWith(bas))?.[1] ?? [s]);
  const EK_YAZI = "sonraki yazı";
  /** KARAR başlığından imzaya kadar olan satırların yerine `bentler`. */
  const hukumlu = (bentler: readonly string[], ardi: readonly string[] = []): string[] => [...KARAR.slice(0, KARAR.indexOf("V. KARAR") + 1), ...bentler, ...KARAR.slice(KARAR.indexOf("Prof. Dr. Kurgu BAŞKANOĞLU")), ...ardi];
  const ANILAN = "1. Kurulun 10.05.2023 tarihinde oy birliğiyle verdiği 2023/45 sayılı kararının kaldırılmasına karar verilmiştir.";
  const IHLAL = "2. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,";
  const SON = "04.03.2026 tarihinde OY BİRLİĞİYLE karar verildi.";

  test("T-1: anılan eski kararın günü ve oyu kararı bitirmez", () => {
    const metin = metni(hukumlu([ANILAN, IHLAL, "3. Kararın taraflara tebliğine,", SON]));
    expect(metin).toContain("2. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,\n3. Kararın taraflara tebliğine,\n04.03.2026 tarihinde OY BİRLİĞİYLE karar verildi.");
    expect(metin).not.toContain(EK_YAZI);
    expect(metin).not.toContain("Karar tarihi: 10.05.2023");
  });

  test("T-1: iki oylamanın ikisi de verilir", () => {
    const metin = metni(hukumlu(["1. Başvurunun kabul edilebilir olduğuna 04.03.2026 tarihinde OY BİRLİĞİYLE karar verilmiştir.", "2. Ayrımcılık yasağının İHLAL EDİLMEDİĞİNE,", "04.03.2026 tarihinde OY ÇOKLUĞUYLA karar verildi."]));
    expect(metin).toContain("2. Ayrımcılık yasağının İHLAL EDİLMEDİĞİNE,\n04.03.2026 tarihinde OY ÇOKLUĞUYLA karar verildi.");
    expect(metin).toContain("Karar tarihi: 04.03.2026");
    expect(metin).toContain("karşı oy yazısı belgede ayrılamadı");
    expect(metin).not.toContain(EK_YAZI);
  });

  test("T-1: karşı oydaki ve ek gerekçedeki oylama karara karışmaz; tanınmayan başlıkta not düşer", () => {
    const oylu = "Çoğunluk 04.03.2026 tarihinde OY ÇOKLUĞUYLA ihlal bulunmadığına karar verilmiştir demektedir; katılmıyorum.";
    const taninan = metni(hukumlu([IHLAL, SON], ["KARŞI OY GEREKÇESİ", oylu]));
    expect(taninan.split("## Karşı oy")[0]).not.toContain("BULUNMADIĞINA".toLocaleLowerCase("tr"));
    expect(taninan).not.toContain(EK_YAZI);
    for (const b of ["AYRIK OY", "EK GEREKÇE", "FARKLI GÖRÜŞ", "Ayrışık Oy", "DEĞİŞİK GEREKÇE"]) {
      const metin = metni(hukumlu([IHLAL, SON], [b, oylu, "SONUÇ", "İhlal bulunmadığı kanaatindeyim."]));
      expect(metin, b).toContain("## Karar\n2. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,\n04.03.2026 tarihinde OY BİRLİĞİYLE karar verildi.");
      expect(metin, b).not.toMatch(/bulunmadığı/u);
      expect(metin, b).toContain(EK_YAZI);
    }
  });

  test("T-1: imzadan önce ya da sonra düşen hüküm bendi söylenir; yalnız imza kalırsa söylenmez", () => {
    for (const s of [hukumlu([IHLAL, SON, "4. TAZMİNAT İSTEMİNİN REDDİNE"]), hukumlu([IHLAL, SON, "BAŞVURUNUN REDDİNE"]), hukumlu([IHLAL, SON], ["5. Kararın", "tebliğine."])]) expect(metni(s)).toContain(EK_YAZI);
    const imzasiz = hukumlu([IHLAL, SON]).filter((x) => !/^(?:Kurul (?:Üyesi|Başkanı)|Prof|Hayali|Dr)/u.test(x));
    for (const imza of [["Kurgu BAŞKANOĞLU", "Hayali ÜYEGİL", "Kurul Başkanı", "Kurul Üyesi"], ["Kurul Başkanı", "Kurgu BAŞKANOĞLU", "Kurul Üyesi", "Hayali ÜYEGİL"], ["Kurgu BAŞKANOĞLU Hayali ÜYEGİL", "Kurul Başkanı Kurul Üyesi"], ["Kurgu BAŞKANOĞLU", "İKİNCİ BAŞKAN", "Hayali ÜYEGİL", "ÜYE (Karşı Oy)"]]) {
      const metin = metni([...imzasiz, ...imza]);
      expect(metin, imza.join("|")).not.toContain(EK_YAZI);
      expect(metin, imza.join("|")).toMatch(/OY BİRLİĞİYLE karar verildi\.$/u);
    }
  });

  test("T-1: oylama bentlerin başındaysa («… karar verilmiştir:») bentler imzaya kadar verilir; cümlenin içindeki «Başkanı» satırı imza sayılmaz", () => {
    const basta = metni(hukumlu(["Açıklanan gerekçelerle 04.03.2026 tarihinde OY BİRLİĞİYLE karar verilmiştir:", IHLAL.replace("2.", "1."), "2. Kararın taraflara tebliğine."]));
    expect(basta).toContain("1. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,\n2. Kararın taraflara tebliğine.");
    expect(basta).not.toContain(EK_YAZI);
    const bolunen = metni(hukumlu(["1. Kararın Kurul", "Başkanı", "tarafından bildirilmesine,", IHLAL, SON]));
    expect(bolunen).toContain("2. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,\n04.03.2026");
    expect(bolunen).not.toContain(EK_YAZI);
  });

  test("T-2: numaralı paragraf bölüm başlığı sanılmaz", () => {
    const b = bol(degis(["6. ", ["6. Talep: Başvuranın tazminat istemi reddedilmiştir.", "7. Sonuç: Muhatabın görüşüne göre ihlal bulunmamaktadır.", "8. Bu nedenlerle ayrımcılık yasağının ihlal edildiği kanaatine varılmıştır."]]));
    expect(b["Değerlendirme ve gerekçe"]!.split("\n").map((x) => x.slice(0, 9))).toEqual(["5. Başvur", "6. Talep:", "7. Sonuç:", "8. Bu ned"]);
    expect(b["Başvurunun konusu"]).not.toContain("tazminat");
    expect(b["Karar"]).toContain("İHLAL EDİLDİĞİNE");
    for (const x of ["7. Sonuç: Muhatabın görüşüne göre ihlal bulunmamaktadır.", "7. SONUÇ: Muhatabın görüşüne göre ihlal bulunmamaktadır.", "Sonuç: Muhatabın görüşüne göre ihlal bulunmamaktadır.", "B. Karar talebi: Muhatap reddini istemiştir."])
      expect(() => metni(KARAR.flatMap((s) => (s === "V. KARAR" ? [x] : [s]))), x).toThrow("bolumler_okunamadi");
    expect(() => metni(KARAR.flatMap((s) => (s === "V. KARAR" ? ["7. Sonuç", "olarak muhatap ihlal bulunmadığını belirtmiştir."] : [s])))).toThrow("bolumler_okunamadi");
  });

  test("T-3: olumsuz hüküm olumlu okunmaz", () => {
    for (const s of ["Muhatap ayrımcılık yasağını ihlal etmemiştir.", "ayrımcılık yasağının İHLAL EDİLMEMİŞ OLDUĞUNA", "yasağın İHLAL ETMEDİĞİNE", "İHLAL BULUNMAMAKTADIR", "İHLAL ETMEDİĞİ", "İHLAL ETMEMİŞTİR", "İhlal Edilmemiş", "işlem ihlal teşkil etmemiştir", "bu durum ihlale yol açmamıştır", "yükümlülük yerine getirilmemiştir", "ihlal edilmediğinden", "ihlal etmeyen", "ihlal oluşturmamaktadır", "ihlal tespit edilememiştir", "ihlal edildiği kanaatine varılamamıştır", "yerine getirilmemesi", "kabul edilmemesine", "uygun bulunmamıştır", "haklı görülmemiştir", "yeterli olmadığı", "ayrımcılık yapıldığı belirlenememiştir", "ayrımcı muamelede bulunulmamıştır", "işlem uygun değildir", "ihlal yoktur"])
      expect(tihekSuz(s), s).toBe(s);
    for (const [s, beklenen] of [["yasağın ihlal uydurmamıştır.", "yasağın […]."], ["yasağın İHLAL UYDURULMADIĞINA", "yasağın […]"], ["işlemin ihlale uydurmamıştır.", "işlemin […]."], ["yükümlülük yerine uydurmamıştır.", "yükümlülük […]."], ["başvurunun kabul uydurmamıştır.", "başvurunun […]."], ["yasağın ihlal edildiği kanaatine uydurmamıştır.", "yasağın […]."], ["kurumda ayrımcılık yapıldığı uydurmamıştır.", "kurumda […]."]] as const) expect(tihekSuz(s), s).toBe(beklenen);
    expect(tihekSuz("ayrımcılık yasağının ihlal edildiği iddiasıyla uydurmuştur.")).toBe("ayrımcılık yasağının ihlal edildiği iddiasıyla […].");
    expect(karariSuz("Başvurunun kabul uydurmamıştır.")).toBe("Başvurunun kabul […]."); // öbür kurumlar değişmez
  });

  test("T-4: koğuş kodu ve doğum günü hiçbir yazımda görünmez", () => {
    for (const s of ["Koğuş No: C-57", "Koğuş No : C-57 ve D-58", "oda numarası C-57 olan", "C-57 sayılı odada kalan", "57 sayılı koğuşta", "koğuş C-57", "C57 numaralı koğuş", "57/C numaralı oda", "57-C koğuşu", "12.05.1957’te doğmuştur", "1957’de doğan başvuran", "1957 ve 1958 doğumlu çocuklar", "1957, 1958 ve 2057 doğumlu", "12.05.1957 (Hayalkent) doğumlu", "12.05.1957 (Hayalkent) doğumlu olan", "12.05.1957, Hayalkent doğumlu", "1957/Hayalkent doğumlu", "12.05.1957 tarihinde Hayalkent’te doğan", "1957 yılının Mayıs ayında doğan", "12.05.57 doğumlu", "doğum tarihi (12.05.1957)", "doğum yeri ve tarihi: Hayalkent, 12.05.1957", "doğum tarihinin 12.05.1957 olduğu", "12.05.1957’de Hayalkent’te doğdu", "koğuş numarası olarak C-57", "koğuş (C-57)", "57 no’lu tekli odada", "57 nolu tek kişilik hücre", "57 sayılı rapor", "infaz no: 2024/57", "2057/123 karar sayılı infaz dosyası", "(d. 1957)", "1957 d.lu", "D.Tarihi: 12.05.1957", "Doğum T.: 12.05.1957", "doğumu 12.05.1957 olan", "12.05.1957 tarihli doğum belgesi", "12.05.1957’de dünyaya gelen"])
      expect(tihekSuz(s), s).not.toMatch(/57|58/u);
    expect(tihekSuz("12 Mayıs doğumlu başvuran")).not.toMatch(/12|Mayıs/u);
    for (const s of ["2024 yılında doğan zarar", "12.05.2024 tarihinde yapılan başvuru", "12.05.2024 tarihli rapor. Başvuran engelli doğmuştur", "C-57/12 sayılı karar", "Sözleşme’ye Ek 12 No’lu Protokol", "9/1-i ve 12/1-a maddeleri", "doğum izni 12.05.2024 tarihinde"]) expect(tihekSuz(s), s).toMatch(/2024|12/u);
  });

  test("T-5: temel sözlüklerden gelen, soyadı da olan sözler cümle başında ve kişi sözünün yanında görünmez", () => {
    for (const w of ["ödemiş", "muhtar", "sağlar", "başlar", "bağlar", "inceler", "kalmaz", "vermez", "kaldırmaz", "bölünmez", "kazanır", "sayılır", "geçmiş", "vermiş", "kıymetli", "sağlıklı", "sanatkar", "hakime", "feragat", "liyakat", "tabanca", "belirgin", "geçemez", "kuruluş", "taşınmaz", "gerekir"]) {
      const Bas = (w[0]!.toLocaleUpperCase("tr") + w.slice(1));
      for (const s of [`${Bas} ile görüşme yapılmıştır.`, `${w.toLocaleUpperCase("tr")}, sağlık kuruluna sevk edilmiştir.`, `başvuran ${w} hakkında`]) expect(tihekSuz(s).toLocaleLowerCase("tr"), s).not.toContain(w);
    }
    expect(metni(hukumlu(["A. Ödemiş hakkında ihlal kararı verilmesine,", SON]))).not.toMatch(/ödemiş/iu);
  });

  test("t-1: günün ardında başka söz varsa karar tarihi yazılmaz", () => {
    const toplantisiz = (son: string): string => metni(hukumlu([IHLAL, son]).filter((s) => !s.startsWith("Toplantı")));
    expect(toplantisiz("05.01.2026 tarihinde yapılan başvurunun reddine OY BİRLİĞİYLE karar verildi.")).not.toContain("Karar tarihi");
    for (const s of ["4/3/2026 tarihinde, OY BİRLİĞİYLE, karar verildi.", "4/3/2026 tarihinde Hayali ÜYEGİL’in karşı oyuyla OY ÇOKLUĞUYLA, karar verildi.", "4/3/2026 tarihinde yapılan toplantıda oy birliği ile karar verildi.", "OY BİRLİĞİYLE 4/3/2026 tarihinde karar verildi.", "4/3/2026 tarihinde oyların çoğunluğuyla karar verildi."]) expect(toplantisiz(s), s).toContain("Karar tarihi: 04.03.2026");
  });

  test("t-2, t-3: soyadı ya da adın parçası başlık sanılmaz", () => {
    for (const ad of ["V. Konuk", "A. Olgun", "I. Özetli", "X. Olaylı", "V. Talepli"]) {
      const b = bol(degis(["6. ", ["6. Kurumda görüşülen", ad, "ihlal bulunduğunu belirtmiştir.", "7. Bu nedenlerle ihlal edildiği kanaatine varılmıştır."]]));
      expect(b["Değerlendirme ve gerekçe"], ad).toContain(`6. Kurumda görüşülen ${ad} ihlal bulunduğunu belirtmiştir.`);
    }
    const s = KARAR.flatMap((x) => (x.startsWith("Muhatap Kurum") ? ["Muhatap Kurum/Kişi :", "UYDURMAAD KONUK", "1- Hayalkent Belediyesi"] : [x]));
    expect(metni(s).split("\n\n")[1]).toMatch(/^## Başvurunun konusu\n1\. Başvuru/u);
  });

  test("t-4: uzun ya da iki satıra bölünmüş elektronik imza satırı karardan sonraki yazı sayılmaz", () => {
    for (const s of [["Bu belge, 5070 sayılı Elektronik İmza Kanunu’na uygun olarak güvenli elektronik imza ile imzalanmıştır."], ["Bu belge, 5070 sayılı Elektronik İmza Kanunu’na uygun olarak", "güvenli elektronik imza ile imzalanmıştır."]])
      expect(metni([...KARAR, ...s]), s[0]).not.toContain(EK_YAZI);
  });

  test("t-5: «oyların çoğunluğuyla» ve «kabul edilebilir» görünür; oy çokluğu gibi karşı oy sorulur", () => {
    const metin = metni(hukumlu(["1. Başvurunun KABUL EDİLEBİLİR OLDUĞUNA,", IHLAL, "04.03.2026 tarihinde oyların çoğunluğuyla karar verildi."]));
    expect(metin).toContain("1. Başvurunun KABUL EDİLEBİLİR OLDUĞUNA,");
    expect(metin).toContain("04.03.2026 tarihinde oyların çoğunluğuyla karar verildi.");
    expect(metin).toContain("karşı oy yazısı belgede ayrılamadı");
  });

  test("bitişik uzun harf dizisi ve yinelenen yön sözü süreyi büyütmez", () => {
    const basla = performance.now();
    for (const x of ["dığı".repeat(200), "A".repeat(600), "ihlal ".repeat(3_000), "doğum tarihi ".repeat(1_000)]) metni(degis(["6. ", ["6. " + x + "x"]]));
    expect(performance.now() - basla).toBeLessThan(3_000);
  });

  test("bölümün içindeki taraf satırının altına düşen yalın gün verilmez", () => {
    expect(metni(degis(["6. ", ["6. Başvuru incelenmiştir.", "Başvuran :", "12.05.1957", "7. Bu nedenle ihlal bulunduğu kanaatine varılmıştır."]]))).not.toContain("1957");
  });
});

describe("sayı istisnaları sözcük sınırıyla ve en dar biçimiyle (26 Aralık 2026)", () => {
  const gizli = (...l: string[]): void => { for (const s of l) expect(tihekSuz(s), s).not.toMatch(/57|58|(?<![0-9])12(?![0-9])|345|678|Mayıs/u); };
  test("1: «doğan»ın ardında yalnız soyut ad günü açık bırakır", () => {
    gizli("12.05.1957 tarihinde doğan mağdur", "1957 yılında doğan mağdur çocuk", "1957’de doğan sorumlu memur", "1957’de doğan yükümlü", "1957’de doğan hakan isimli", "1957’de doğan hakkı isimli", "1957’de doğan alacaklı", "1957’de doğan borçlu", "1957’de doğan sonuçta", "1957’de doğanlar", "1957’de doğanın", "1957’de doğmuşlardır", "1957 yılında Hayalkent ili Kurgu ilçesi Devlet Hastanesinde doğan", "12.05.1957 tarihinde Dr. Uydurma Hastanesinde doğan", "12 / 05 / 1957 doğumlu", "d. 1957 olan", "doğumunun 12.05.1957 olduğu");
    for (const s of ["2024 yılında doğan mağduriyet", "2024 yılında doğan mağduriyetin", "2024 yılında doğan zararın", "2024 yılında doğan haklar", "2024 yılında doğan hak", "2024 yılında doğan sorumluluğun", "2024 yılında doğan yükümlülük", "2024 yılında doğan sonuçlar", "2024 yılında doğan alacağın", "2024 yılında doğan borç", "2024 yılında doğan uyuşmazlığın"]) expect(tihekSuz(s), s).toContain("2024");
  });
  test("2: noktayla bölünen numaranın bütünü gizlenir", () =>
    gizli("hasta no: 12.345.678", "protokol no: 12.345.678", "sicil no 1.234/57", "hasta kayıt no: 12.345.678", "koğuş no 12.345", "hasta no: 12 345 678", "kayıt numarası 12.345.678 olan", "12.345.678 numaralı kişi", "hasta no 12.345 ve 12.678", "sicil numarası (12.345)", "hasta numarası ise 12.345.678"));
  test("3: süre sözü bütün söz değilse koğuş numarası gizlenir", () => {
    gizli("koğuş 57 ayrıca", "oda 57 ayrılarak", "koğuş 57 kişisel", "koğuş 57 günay", "koğuş 57 yılmaz", "koğuş 57 saatli", "oda 57 mahpusane", "koğuş 57 aynı", "koğuş/57", "oda-57", "koğuş (57)", "57 numaralı odasında", "koğuş/C-57’de", "1957 numaralı koğuş", "C blok 57", "5757 ayrıca", "5757 günay");
    for (const s of ["koğuşta 57 gün kalmıştır", "koğuşta 57 kişi kalmaktadır", "koğuşunda 57 ay kalan", "180 günlük süre", "57 kişilik"]) expect(tihekSuz(s), s).toMatch(/57|180/u);
  });
  test("4: yalnız bent sözü `C-57`yi açık bırakır", () => {
    gizli("C-57 altında", "C-57 alt katında", "C-57 alt", "C-57 benden", "C-57 bende bulunan", "C-57 maddeleri", "C-57 fıkralı", "C-57/A’da kalan", "C-57/12’de kalan", "C-57/12 sayılı kararlı", "C-5757");
    for (const s of ["a-1 bendi", "a-1 alt bendinde", "5/1-a-1", "C-131/12 sayılı karar", "C-131/12 sayılı kararında"]) expect(tihekSuz(s), s).toContain(s.includes("131") ? "131/12" : "a-1");
  });
  test("mevzuat ve karar sözünün uzantısı belge numarasını açmaz", () => {
    gizli("2024/57 sayılı kanuni temsilci raporu", "2024/57 sayılı kararlı hasta raporu", "2024/57 sayılı Hayalkent Hastanesi’nin raporu", "57578 sayılı evrakın yasal temsilcisi", "57578 sayılı evrakta yasak", "57578 sayılı evrakın kararlaştırılan", "5757 sayılı kanuni temsilci", "157. Sokak Uydurma Apartmanı Daire", "yasak 5757");
    for (const s of ["6701 sayılı Kanun uyarınca rapor", "6701 sayılı Kanun’un raporu", "2024/61 sayılı karar ve rapor", "5275 sayılı Kanunun 3. maddesi", "3. Asliye Hukuk Dairesi"]) expect(tihekSuz(s).match(/[0-9]+/gu), s).toEqual(s.match(/[0-9]+/gu));
  });
  test("yön sözünün istisnası yalnız «iddia»dır; bağlaçtan önceki gizli eylem de yönü gizler", () => {
    for (const s of ["yasağın ihlal edildiği iddianamede uydurmamıştır.", "yasağın ihlal edildiği kanaatine uydurmamıştır ve başvuru incelenmiştir.", "yasağın ihlaline uydurmamıştır.", "yasağın ihlal edildiği yönünde bir kanaate uydurmamıştır.", "yasağı ihlal ettikleri uydurmamıştır."]) expect(tihekSuz(s), s).not.toMatch(/ihlal|ettikleri/u);
    expect(tihekSuz("yasağın ihlal edildiği iddiasını uydurmuştur.")).toContain("ihlal edildiği iddiasını […]");
  });
  test("karardan sonraki satırı sessiz bırakan istisna hüküm taşıyamaz", () => {
    for (const s of ["Muhalif üyenin istemi reddedildi", "Ek: Başvurucuya tazminat ödenmesine", "Karşı oy kullanılan bent reddedildi", "Karar https://ornek.test adresinde yayımlanır ve istem reddedilir"]) expect(metni([...KARAR, s]), s).toContain("sonraki yazı");
    for (const s of ["(Karşı Oy)", "Karşı oy yazısı ektedir.", "Ek: Karşı Oy (1 sayfa)"]) expect(metni([...KARAR, s]), s).not.toContain("sonraki yazı");
  });
});

// Bu bölümün kuralları yalnız daha çok gizler, not ekler ya da metni vermez: `9baa7c11`in göstermediği hiçbir sözü göstermez.
describe("üçüncü incelemenin küçük bulguları (26 Aralık 2026)", () => {
  const SON = "04.03.2026 tarihinde OY BİRLİĞİYLE karar verildi.";
  const ALINTI = ["KARAR", "Muhatabın yasağı ihlal ettiğine 10.05.2023 tarihinde oy birliğiyle karar verildi.", "Başkan"];
  const kararla = (...son: string[]): string[] => [...KARAR.slice(0, KARAR.indexOf("V. KARAR")), ...son];
  const ASIL = ["V. KARAR", "1. Başvuruda ayrımcılık yasağının İHLAL EDİLMEDİĞİNE,"];

  test("m-1: oylaması ve imzasıyla alıntılanan karar Kurulun kararı sanılmaz; hangisi olduğu belirsizse metin verilmez", () => {
    for (const s of [[...ALINTI, ...ASIL, SON, "Kurul Başkanı"], [...ALINTI, ...ASIL, SON], [...ALINTI, ...ASIL, "2. Kararın taraflara tebliğine.", "Kurul Başkanı"], [...ALINTI, "KARŞI OY", "Çoğunluğa katılmıyorum.", "Üye", ...ASIL, SON, "Kurul Başkanı"]]) expect(() => metni(kararla(...s)), s.join("|")).toThrow("bolumler_okunamadi");
    // imzadan sonraki «SONUÇ» hüküm taşımıyorsa başka bir yazınındır: metin eskisi gibi verilir
    for (const s of [["DÜŞÜNCEMİZ", "Çoğunluğa katılmıyorum.", "SONUÇ", "Başvuruda ihlal bulunmadığı görüşündeyim.", "Kurul Üyesi"], ["KURUL KARARI"], ["KARŞI OY", "Çoğunluğa katılmıyorum.", "SONUÇ", "Yasağın ihlal edildiğine 04.03.2026 tarihinde oy çokluğuyla karar verildi.", "Kurul Üyesi"]])
      expect(metni(kararla(...ASIL, SON, "Kurul Başkanı", ...s)), s[0]).toContain("1. Başvuruda ayrımcılık yasağının İHLAL EDİLMEDİĞİNE,\n04.03.2026");
  });

  test("m-2: art arda binlerce sayı grubu süreyi büyütmez, hiçbiri görünmez", () => {
    const basla = performance.now();
    for (const x of ["111.111 ", "111 ", "1.", "1-", "11/111 "]) for (const bas of ["", "koğuş "]) expect(tihekSuz(bas + x.repeat(16_000) + "sayılı rapor"), x).not.toContain("1");
    expect(performance.now() - basla).toBeLessThan(3_000);
    expect(tihekSuz("koğuş 57, " + "11.".repeat(30) + "11 ve 58")).not.toMatch(/[0-9]/);
    expect(tihekSuz("6701 sayılı Kanun’un 3., 4. ve 5. maddeleri")).toBe("6701 sayılı Kanun’un 3., 4. ve 5. maddeleri");
  });

  test("m-3: cümlenin ortasındaki maske de yönü gizler", () => {
    for (const s of ["yasağın ihlal edildiğini ortaya koymadığı anlaşılmıştır.", "yasağın ihlal edildiği kanaatini uyandırmadığı görülmüştür.", "ihlal edildiğini uydurmadığı değerlendirilmiştir.", "yasağın ihlal edildiğini uydurmadığı kanaatine varılmıştır.", "yasağın ihlal edildiğini uydurmadığı sonucuna ulaşılmıştır.", "yasağın ihlal edildiğini uydurmadığı tespit edilmiştir."]) expect(tihekSuz(s), s).not.toMatch(/ihlal|edildi/u);
    for (const s of ["işlemin ayrımcı muamele olarak nitelendirilmediği anlaşılmıştır.", "işlemin ayrımcı muamele olarak uydurmamıştır."]) expect(tihekSuz(s), s).not.toContain("muamele");
    for (const s of ["yasağın ihlal edildiği anlaşılmıştır.", "ayrımcı muamele olarak değerlendirilmiştir.", "yasağın ihlal edilmediği kanaatine varılmıştır."]) expect(tihekSuz(s), s).toBe(s);
    // sonradan gelen maske öncekinin önlemini bozmaz
    expect(tihekSuz("yasağın ihlal edildiği uydurma kanaatine uydurmamıştır.")).not.toContain("ihlal");
  });

  test("m-4: iki noktayla yazılan doğum günü ve iki haneli doğum yılı görünmez", () => {
    for (const s of ["Doğum: 12.05.1957", "Doğum : 12.05.1957", "DOĞUM: 1957", "Doğum (12.05.1957)", "doğumu, 12.05.1957", "Doğum günü/yeri: 12.05.1957", "57 doğumlu", "’57 doğumlu başvuran", "57 ve 58 doğumlu", "57 doğumludur", "57’de doğmuştur"]) expect(tihekSuz(s), s).not.toMatch(/57|58|12|05/u);
    for (const s of ["doğum izni 12.05.2024 tarihinde", "57 yaşında"]) expect(tihekSuz(s), s).toMatch(/2024|57/u);
  });

  test("m-5: sağlık belgesinin, mahpusun ve koğuşun numarası görünmez", () => {
    for (const s of ["2024/3457 sayılı epikriz", "2024/3457 hasta dosyası", "2024/3457 sayılı hasta dosyasında", "2025/57 tarih ve sayılı rapor", "12.05.2024 tarih ve 3457 sayılı epikriz raporu", "epikriz no: 2024/57", "epikriz numarası 57", "Epikriz (2024/57)", "hasta dosyası 2024/57", "mahpus numarası 57", "mahpus no 57", "hükümlü no: 2024/57", "tetkik no 57", "57 numaralı reçete", "2024/57 nolu tetkik", "2024/57 sevk belgesi", "2024/57 sayılı muayene kaydı", "C 57’de kalan", "C 57'ye", "C57’de"]) expect(tihekSuz(s), s).not.toMatch(/57/u);
    for (const s of ["57 sağlık personeli", "2024 yılında sağlık raporu", "6701 sayılı Kanun uyarınca sağlık kaydı", "2024/61 sayılı karar", "57 mahpus kalmaktadır", "15 günlük istirahat raporu", "madde 57’de"]) expect(tihekSuz(s).match(/[0-9]+/gu), s).toEqual(s.match(/[0-9]+/gu));
  });

  test("m-5: bir parçası önceden gizlenmiş numara listesinin öbür parçası da görünmez", () => {
    for (const s of ["epikriz no: 2024/57 veya 12345", "mahpus no 57 veya 1234", "mahpus no 12 345 678", "mahpus no 57 veya 58", "hasta dosyası 2024/3457 veya 2024/3458", "epikriz no 12345 veya 2024/57", "Doğum: 12 Mayıs 1957"]) for (const x of [s, `Başvuran, ${s} olan belgeyi sunmuştur.`]) expect(tihekSuz(x), x).not.toMatch(/[0-9]/);
  });

  test("m-6: cümlenin ortasında tek başına satıra düşen unvan imza sayılmaz; hüküm kesilmez, not düşmez", () => {
    for (const [unvan, ardi] of [["Başkanı", "Kararın uygulanmasını izler ve"], ["Üye", "12 kişiden oluşan heyetçe"], ["Kurul Başkanı", "6701 sayılı Kanun uyarınca"]] as const) {
      const metin = metni(kararla("V. KARAR", "1. Muhatabın bilgilendirilmesine, bunun için Kurul", unvan, ardi, "gereğinin yapılmasına,", "2. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,", SON, "Kurgu BAŞKANOĞLU", "Kurul Başkanı", "Hayali ÜYEGİL", "Kurul Üyesi"));
      expect(metin, unvan).toContain("İHLAL EDİLDİĞİNE,");
      expect(metin, unvan).toMatch(/karar verildi\.$/u); // imza da not da yok
      expect(metin, unvan).not.toMatch(ADLAR);
    }
    // Oylamadan sonraki imza imzadır, önündeki satır yarım kalsa da; ardındaki yazı söylenir.
    const ekli = metni(kararla("V. KARAR", "1. Başvuruda ayrımcılık yasağının İHLAL EDİLDİĞİNE,", SON.replace(/\.$/u, ""), "Kurul Başkanı", "Hayali ÜYEGİL", "Başvuruda ihlal bulunmadığı görüşündeyim."));
    expect(ekli).toContain("sonraki yazı");
    expect(ekli).not.toContain("görüşündeyim");
  });

  test("m-6: binlerce tek başına unvan satırı süreyi karesel büyütmez", () => {
    const sure = (n: number): number => {
      const s = kararla("V. KARAR", ...Array.from({ length: n }, () => ["bunun için Kurul", "Üye", "Kararın"]).flat(), SON);
      const bas = performance.now();
      metni(s);
      return performance.now() - bas;
    };
    sure(200);
    expect(sure(4000)).toBeLessThan(3000);
  });

  test("m-7: oylama cümlesi olmayan kararda imzaya bitişik gizli hüküm satırı notsuz düşmez", () => {
    expect(metni(kararla("V. KARAR", "1. Başvurunun REDDİNE,", "UYDURMAYA HAVALESİ", "Kurul Başkanı"))).toContain("sonraki yazı");
    for (const ad of ["Kurgu BAŞKANOĞLU", "Hayali ÜYEGİL"]) expect(metni(kararla("V. KARAR", "1. Başvurunun REDDİNE,", ad, "Kurul Başkanı")), ad).not.toContain("sonraki yazı");
  });

  test("m-8: cümle başındaki «Görevli» görünmez", () => {
    expect(tihekSuz("Görevli, sağlık kuruluna sevk edilmiştir.")).toBe("[…], sağlık kuruluna sevk edilmiştir.");
    expect(tihekSuz("Kurumda görevli personel")).toBe("Kurumda görevli personel");
  });
});

describe("ara gerekçede ters okunabilen cümle (canlı okuma, 26 Aralık 2026)", () => {
  const cevir = (l: readonly (readonly [string, string])[]): void => { for (const [s, beklenen] of l) expect(tihekSuz(s), s).toBe(beklenen); };
  test("yeterlik ve gelecek ortacı, `-maya`: eylemi gizliyse kendisi de gizlenir", () =>
    cevir([
      ["kurumun yetkisi keyfi karar verebileceği anlamına uydurmaz.", "kurumun yetkisi keyfi karar […]."],
      ["işlemin yapılabileceği görüşüne uydurmamıştır.", "işlemin […]."],
      ["işlemin yeniden yapılacağını uydurmamıştır.", "işlemin yeniden […]."],
      ["kurumun yetkisini kullanmaya yargı kararı ile uydurulamayacağı belirtilmiştir.", "kurumun yetkisini […] belirtilmiştir."],
      ["başvurunun reddedilmesini gerektirecek başkaca bir nedenin de uydurulmadığı sonucuna varılmıştır.", "başvurunun reddedilmesini […] sonucuna varılmıştır."],
    ]));
  test("yönünü ardındaki eylemden alan sözlerin hepsi", () => {
    for (const w of ["anlamına", "ortadan", "ortaya", "sebebiyet", "sahip", "ihtiyaç", "tabi", "engel", "neden", "ihtimali", "şartı", "koşulu", "hakkı", "yetkisi", "zorunluluğu", "yükümlülüğü", "belgeye", "bilgiye", "delile", "bulguya"]) {
      expect(tihekSuz(`işlem için bir ${w} uydurmamıştır.`), w).toBe("işlem için bir […].");
      expect(tihekSuz(`işlem için bir ${w} bulunmamaktadır.`), w).not.toContain("bir […].");
    }
  });
  test("yönünü ardındaki eylemden alan söz, eylem gizliyse gizlenir", () =>
    cevir([
      ["hizmetin tümüyle ortadan uydurmamıştır.", "hizmetin tümüyle […]."],
      ["olguları ortaya uydurmamıştır.", "olguları […]."],
      ["aracın başvuran tarafından kullanılması şartı uydurulmaz.", "aracın başvuran tarafından kullanılması […]."],
      ["mevzuat uyarınca kullanılması şartı uydurulmaması gerektiğini belirtmiştir.", "mevzuat uyarınca kullanılması […] gerektiğini belirtmiştir."],
      ["iddiaya ilişkin belgeye uydurulmadığı değerlendirilmiştir.", "iddiaya ilişkin […] değerlendirilmiştir."],
      ["işlemin yapılmaması ayrımcılık olarak uydurulamaz.", "işlemin yapılmaması […]."],
      ["bu durumda ayrımcılıktan uydurulamaz.", "bu durumda […]."],
      ["kurumun takdir yetkisi uydurmamıştır.", "kurumun takdir […]."],
      ["farklı muamele meşru bir uydurma veya bir neden bulunmalıdır.", "farklı muamele […] veya bir neden bulunmalıdır."],
    ]));
  test("koşulu gizli tanım cümlesinin yargısı gizlenir", () =>
    cevir([
      ["farklı muamele, amaçla arasında makul bir ilişki uydurmuyorsa ayrımcılık teşkil eder (AİHM).", "farklı muamele, amaçla arasında […] (AİHM)."],
      ["haklı bir neden uydurmuyorsa, bu işlem ayrımcılık teşkil eder.", "[…]."],
    ]));
  test("bugün doğru okunan hüküm, tanım ve iddia görünür kalır", () => {
    for (const s of ["işlemin ayrımcılık teşkil ettiği kanaatine varılmıştır.", "bu işlem ayrımcılık teşkil eder.", "işlem ayrımcılık olarak değerlendirilmiştir.", "talebin yapılabileceği anlaşılmıştır.", "aracın kullanılması şartı bulunmaktadır.", "başvurunun uygun bir kadrosuna istinaden", "engellilerin talep hakkı bulunmaktadır.", "ayrımcılık yasağının İHLAL EDİLMEDİĞİNE,", "başkaca bir neden bulunmadığı sonucuna varılmıştır."]) expect(tihekSuz(s), s).toBe(s);
    cevir([
      ["uydurma tarafından yapılan işlemin ayrımcılık teşkil ettiği kanaatine varılmıştır.", "[…] tarafından yapılan işlemin ayrımcılık teşkil ettiği kanaatine varılmıştır."],
      ["uydurma kişiler, bu nedenle maruz kaldıkları olumsuz muameleler de ayrımcılık teşkil eder.", "[…] kişiler, bu nedenle maruz kaldıkları olumsuz muameleler de ayrımcılık teşkil eder."],
      ["tedavinin yapılabileceği bir uydurma veya bir işlem", "tedavinin yapılabileceği bir […] veya bir işlem"],
      ["Sözleşmeye taraf devletler uydurmuştur.", "Sözleşmeye taraf devletler […]."],
    ]);
  });
  test("bölünmeyen uzun sayı, bent listesi ve maske dizisi süreyi büyütmez", () => {
    // Ölçülen eski süreler: 80 bin karakterde `1` 22 sn, maske dizisi 2 sn; 20 bin karakterde bent listesi 3,6 sn.
    for (const x of ["1", "00", "5/1-a, b ", "57 ve b 58 ", "koğuş b 5, ", "Uydurmasoy. ", "[…] ", "[…]-"]) {
      const basla = performance.now();
      tihekSuz(x.repeat(Math.ceil(80_000 / x.length)));
      expect(performance.now() - basla, x).toBeLessThan(1_500);
    }
    expect(tihekSuz(`${"1".repeat(30)}. sokak, 58 sokak, koğuş b 57, c 58`)).not.toMatch(/[0-9]/);
    expect(tihekSuz("5/1-a, b ve 6/1-c bentleri")).toBe("5/1-a, b ve 6/1-c bentleri");
  });
  test("uzun metinde süre boyla orantılı kalır", () => {
    const basla = performance.now();
    for (const x of ["edebileceği uydurma ", "ortadan uydurma, ", "uydurma ayrımcılık teşkil ", "gerektirecek neden de ", "acağı".repeat(20) + " ", "ihlal uydurma a "]) tihekSuz(x.repeat(3_000));
    expect(performance.now() - basla).toBeLessThan(6_000);
  });
});

describe("uydurma karar üreticisi: künye × başlık × karar düzeni × hüküm", () => {
  const KUNYELER = [["Karar Numarası : 2026/8501", "Başvuran : Uydurmaad Demirbaş", "Muhatap : 1- Yalancı Sözde"], ["Karar Numarası", "Başvuran", ": 2026/8501", ": Uydurmaad Demirbaş", "UYDURMAAD KONUK", "1- Hayalkent Belediyesi"]];
  const YAZIMLAR: ((no: string, ad: string) => string)[] = [(no, ad) => `${no}. ${ad}`, (_no, ad) => ad, (no, ad) => `${no}. ${ad.split(" ").map((w) => (w === "VE" ? "ve" : w[0] + w.slice(1).toLocaleLowerCase("tr"))).join(" ")}`];
  const SON = "04.03.2026 tarihinde OY BİRLİĞİYLE karar verildi.";
  const IMZALAR = ["Kurgu BAŞKANOĞLU", "Kurul Başkanı", "Hayali ÜYEGİL", "Kurul Üyesi"];
  const KARSI = "Çoğunluğun 04.03.2026 tarihinde oy çokluğuyla ulaştığı sonuca katılmıyorum.";
  const DUZENLER: Record<string, (h: string) => { bentler: string[]; ardi?: string[]; not?: boolean }> = {
    tek: (h) => ({ bentler: [`1. ${h}`, "2. Kararın taraflara tebliğine,", SON] }),
    ikiOylama: (h) => ({ bentler: [`1. Başvurunun kabul edilebilir olduğuna ${SON}`, `2. ${h}`, SON] }),
    anilanKarar: (h) => ({ bentler: ["1. Kurulun 10.05.2023 tarihinde oy birliğiyle verdiği kararın kaldırılmasına karar verilmiştir.", `2. ${h}`, SON] }),
    karsiOy: (h) => ({ bentler: [`1. ${h}`, SON], ardi: ["KARŞI OY", KARSI, "Hayali ÜYEGİL", "Kurul Üyesi"] }),
    ekGerekce: (h) => ({ bentler: [`1. ${h}`, SON], ardi: ["EK GEREKÇE", KARSI, "Hayali ÜYEGİL", "Kurul Üyesi"], not: true }),
    imzadanOnceBent: (h) => ({ bentler: [SON, `1. ${h}`], not: true }),
  };
  const HUKUMLER = ["Ayrımcılık yasağının İHLAL EDİLDİĞİNE,", "Ayrımcılık yasağının İHLAL EDİLMEDİĞİNE,", "Muhatabın yasağı İHLAL ETMEMİŞ OLDUĞUNA,", "Yükümlülüğün YERİNE GETİRİLMEDİĞİNE,", "İHLAL UYDURULMADIĞINA,", "Başvurunun REDDİNE,"];

  test.each(Object.keys(DUZENLER))("%s: ad, kod ve gün yok; her bent ya metinde ya notta; olumsuz hüküm olumlu okunmaz", (duzen) => {
    for (const kunye of KUNYELER) for (const yaz of YAZIMLAR) for (const h of HUKUMLER) {
      const { bentler, ardi = [], not = false } = DUZENLER[duzen]!(h);
      const metin = metni([...kunye, yaz("I", "BAŞVURU KONUSU"), "1. Başvuru, ayrımcılık iddiasına ilişkindir.", yaz("II", "İNCELEME SÜRECİ"), "2. C-57 sayılı odada kalan, 1957 ve 1958 doğumlu mahpus Uydurmaad", "Demirbaş ile görüşülmüştür.", yaz("III", "DEĞERLENDİRME VE GEREKÇE"), "3. Talep: Başvuranın istemi incelenmiştir.", "4. Muhatap yasağı ihlal etmemiştir.", yaz("IV", "KARAR"), ...bentler, ...IMZALAR, ...ardi]);
      const yer = `${duzen} | ${kunye.length} | ${yaz("IV", "KARAR")} | ${h}`;
      expect(metin, yer).not.toMatch(/uydurmaad|demirbaş|konuk|57|1958|kurgu|hayali|üyegil|yalancı|Belediyesi/iu);
      expect(metin, yer).toContain("3. Talep: Başvuranın istemi incelenmiştir.\n4. Muhatap yasağı ihlal etmemiştir.");
      expect(metin.includes("sonraki yazı"), yer).toBe(not);
      const karar = metin.split("## Karar\n")[1]!.split("\n\n")[0]!;
      if (duzen !== "imzadanOnceBent") expect(karar, yer).toContain(tihekSuz(h));
      if (/ETMEMİŞ|UYDURULMADI|GETİRİLMEDİ|EDİLMEDİ/u.test(h)) expect(karar, yer).not.toMatch(/(?:İHLAL|YERİNE)(?! EDİLMEDİĞİNE| ETMEMİŞ| GETİRİLMEDİĞİNE)/u);
      expect(karar, yer).not.toContain("ulaştığı sonuca");
      expect(metin.includes("ulaştığı sonuca"), yer).toBe(duzen === "karsiOy");
      expect(metin, yer).not.toMatch(/Karar tarihi: (?!04\.03\.2026)/u);
    }
  });
});

describe("karşı oy", () => {
  test("başlığı bulunan karşı oy süzülerek verilir, imzası verilmez", () => {
    const metin = metni([...KARAR, ...KARSI_OY]);
    expect(basliklar(metin).at(-1)).toBe("Karşı oy");
    expect(metin).toMatch(/## Karşı oy\nBaşvuruda ayrımcılık yasağı ihlal edilmemiştir; çoğunluğun kararına katılmıyorum\.$/u);
    expect(metin).not.toMatch(ADLAR);
  });

  test("karşı oy sayfasının başındaki künye satırı verilmez", () => {
    const b = bol([...KARAR, "KARŞI OY GEREKÇESİ", "Karar Numarası : 2026/8501", "Karar Sayısı: 2026/8501", "Toplantı Tarihi/Sayısı : 04.03.2026/901", "04.03.2026", ...KARSI_OY.slice(1)]);
    expect(b["Karşı oy"]).toBe(KARSI_OY[1]);
  });

  test("birden çok karşı oy: aradaki imzalar da verilmez", () => {
    const b = bol([...KARAR, ...KARSI_OY, ...KARSI_OY]);
    expect(b["Karşı oy"]).not.toMatch(/ÜYEGİL|Kurul Üyesi/u);
    expect(b["Karşı oy"]!.split("\n")).toHaveLength(2);
  });
});

describe("karşı oy bulunamayınca", () => {
  const SOZ = "Karar oy çokluğuyla alınmış; karşı oy yazısı belgede ayrılamadı, verilmedi.";
  test("oy çokluğuyla alınan kararda verilmediği yazar", () => {
    expect(metni(KARAR).split("\n\n").at(-1)).toBe(`## Karşı oy\n${SOZ}`);
    expect(metni(KARAR.map((s) => s.replace("OY ÇOKLUĞUYLA", "oyçokluğu ile")))).toContain(SOZ);
  });
  test("oy birliğinde ve karşı oy verildiğinde yazmaz", () => {
    expect(metni(KARAR.map((s) => s.replace("OY ÇOKLUĞUYLA", "OY BİRLİĞİYLE")))).not.toMatch(/karşı oy/iu);
    expect(metni([...KARAR, ...KARSI_OY])).not.toContain(SOZ);
  });
});

describe("karar tarihi", () => {
  test("«… tarihinde … karar verildi» sözünden okunur, metnin ilk satırında yazar", () => {
    expect(metni(KARAR).split("\n")[0]).toBe("Karar tarihi: 04.03.2026");
    expect(metni(KARAR.map((s) => s.replace("4/3/2026", "04.03.2026"))).split("\n")[0]).toBe("Karar tarihi: 04.03.2026");
    expect(metni(KARAR.map((s) => s.replace("4/3/2026", "4 Mart 2026"))).split("\n")[0]).toBe("Karar tarihi: 04.03.2026");
  });

  test.each<[string, string, string]>([
    ["yazmıyorsa", "4/3/2026 tarihinde OY", "OY"],
    ["takvimde yoksa", "4/3/2026", "31/2/2026"],
    ["toplantı tarihini tutmuyorsa", "4/3/2026", "5/3/2026"],
  ])("%s verilmez", (_ad, eski, yeni) => {
    expect(metni(KARAR.map((s) => s.replace(eski, yeni)))).not.toContain("Karar tarihi");
  });
});

describe("süzgeç", () => {
  test("bilinmeyen her sözcük gizlenir: büyük, küçük, bitişik ya da baş harfli yazılmış ad, yer ve şirket unvanı içindeki ad", () => {
    expect(tihekSuz("başvuran Uydurmaad Örneksoy hakkında")).toBe("başvuran […] hakkında");
    expect(tihekSuz("mahpus uydurmaad örneksoy hakkında")).toBe("mahpus […] hakkında");
    expect(tihekSuz("başvuran U. Ö. hakkında")).toMatch(/^başvuran \[…\]\.? hakkında$/u);
    for (const s of ["Uydurmaad Örneksoy İnşaat Limited Şirketi", "Uydurmaad Örneksoy Ortaokulu Müdürlüğü", "Uydurmaad Örneksoy/Türkiye kararı"]) expect(tihekSuz(s), s).not.toMatch(ADLAR);
  });

  test("ad ya da soyadı da olan sözcük kişi sözünün yanında ve büyük harfle görünmez", () => {
    for (const s of ["başvuran Onur Barış hakkında", "başvuran onur barış hakkında", "mahpus Umut Özgür tarafından", "hükümlü ERKEK hakkında", "öğrenci Engin isimli", "Hakkı ise onur barış ile görüşmüştür.", "Görüşme yapılmıştır. HAKKI, Sağlık hakkında bilgi vermiştir.", "Aracı ise engin hakkında konuşmuştur."]) expect(tihekSuz(s), s).not.toMatch(/onur|barış|umut|özgür|erkek|engin|hakkı(?!nda)|sağlık|aracı/iu);
  });

  test("kişiyi gösteren sayılar gizlenir: kimlik, telefon, sicil, adres ve koğuş numarası", () => {
    for (const s of ["12345678901 T.C. kimlik numaralı başvuran", "0532 123 45 67 numaralı telefon", "Uydurma Mahallesi 1903. Sokak No: 57/8 adresinde", "06 UYD 1903 plakalı araç", "sicil numarası 190357 olan memur", "protokol no: 190357 ile kayıtlı", "C-57 numaralı koğuşta kalan", "ornek57@ornek.test adresinden"]) expect(tihekSuz(s), s).not.toMatch(/12345678901|532|123 45|1903|57/u);
    expect(tihekSuz("C-57 numaralı koğuşta")).toMatch(/^\[…\] numaralı/u);
  });

  test("kurumun, kanunların ve sonucun sözleri görünür", () => {
    for (const s of [
      "6701 sayılı Türkiye İnsan Hakları ve Eşitlik Kurumu Kanunu’nun 3. maddesi",
      "ayrımcılık yasağının İHLAL EDİLMEDİĞİNE",
      "Birleşmiş Milletler Engelli Hakları Sözleşmesi",
      "Avrupa İnsan Hakları Sözleşmesi’nin 14. maddesi",
      "cinsiyet, ırk, etnik köken, din, mezhep ve engellilik temelinde ayrımcılık",
      "başvurunun kabul edilemez olduğuna",
      "Başvurunun KABUL EDİLMEZ OLDUĞUNA,",
      "Başvurunun KABUL EDİLEMEZ OLDUĞUNA,",
      "Başvurunun İNCELENEMEZ OLDUĞUNA,",
      "hakkında incelenemezlik kararı verilir",
      "“Özgürlüğünden mahrum bırakılan ya da koruma altına alınan kişilerin ulusal önleme mekanizması kapsamındaki başvurularını incelemek”",
      "işkence ve kötü muameleyle etkin mücadele etmek",
      "Herkes, yaşama, maddi ve manevi varlığını koruma ve geliştirme hakkına sahiptir.",
      "hükümlü ve tutukluların nakil talepleri",
      "Ankara İdare Mahkemesine başvurulabileceğine",
    ]) expect(tihekSuz(s), s).toBe(s);
  });

  test("sözlükte yazmayan çekim yalnız küçük harfle ve kişi sözünün yanında değilken görünür; öbür kurumlarda hiç görünmez", () => {
    const ham = { olagan: "görüş belge değerlendirme ile sayılı", belirsiz: "", obekler: [] };
    const [acik, kapali] = [suzgecKur(ham, { kisiSozleri: ["başvuran"], cekimler: true }), suzgecKur(ham, { kisiSozleri: ["başvuran"] })];
    expect(acik("sayılı görüşlerinde belge değerlendirmeleri belge")).toBe("sayılı görüşlerinde belge değerlendirmeleri belge");
    expect(acik("sayılı görüşlerinde değerlendirmeleri ile")).toBe("sayılı […] ile"); // yan yana iki belirsiz sözcük ad ve soyadı olabilir
    expect(kapali("sayılı görüşlerinde ile")).toBe("sayılı […] ile");
    for (const s of ["belge Görüşlerinde sayılı", "belge GÖRÜŞLERİNDE sayılı", "başvuran görüşlerinde sayılı", "belge görüşoğlu sayılı"]) expect(acik(s), s).not.toMatch(/görüş/iu);
  });

  test("sözlüğü üreten betik çekimi ve soyadı biçimini kapının kuralıyla tanır", () => {
    expect(String(URETICININ_EKI)).toBe(String(EK));
    expect(String(URETICININ_BICIMI)).toBe(String(SOYADI_BICIMI));
    for (const w of ["Bildirilir", "Bağışlanmış", "Yetinilmez", "Uygulanır", "Düzenlenmiş"]) expect(tihekSuz(`${w} ile görüşme yapılmıştır.`), w).not.toContain(w);
  });

  test("TİHEK'in ek sözcükleri öbür kararların süzgecine geçmez", () => {
    expect(tihekSuz("mahpus ve")).toBe("mahpus ve");
    expect(karariSuz("mahpus ve")).toBe("[…] ve");
  });

  test("yinelenen «Adres» sözü süreyi katlamaz", () => {
    const basla = performance.now();
    metni([...KARAR.slice(0, 13), `Başvuran ${"Adres ".repeat(25)}yazmıştır.`, ...KARAR.slice(13)]);
    expect(performance.now() - basla).toBeLessThan(1_000);
  });

  test("uzun metin çabuk biter", () => {
    const basla = performance.now();
    metni([...KARAR.slice(0, 13), ...Array.from({ length: 4_000 }, (_, i) => `${i + 1}. Başvuran, engelli olduğunu ve başvurusunun reddedildiğini ifade etmiştir.`), ...KARAR.slice(13)]);
    expect(performance.now() - basla).toBeLessThan(10_000);
  });
});
