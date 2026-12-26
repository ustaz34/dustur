// Kararın KENDİ sonucu (şerit B, B1): iskeletteki "Hüküm özeti", "Karşı oy var", "İncelenen karar" ve "İçindekiler" satırları.
//
// Metinler sentetiktir: gerçek kararların YAPISINI taşır (künye satırları, aralıklı başlıklar, bölünmüş künye, alıntılanan alt mahkeme hükmü, karşı oy), içeriğini ve kişi
// adlarını taşımaz. Kalıpların gerçek metinlerdeki ölçümü `tools/ozet-olcum/`dedir (ağsız, yalnız sayı basar).

import { describe, expect, test } from "vitest";

import { derinlikUygula, HUKUM_OZETI_KARAKTER, ICINDEKILER_AZAMI, SKELETON_TAVAN_TOKEN } from "../src/derinlik";
import { hukumCoz } from "../src/hukum-ozeti";
import { Belge, Sonuc } from "../src/tipler";
import { trBuyuk } from "../src/turkce";

const BULUNAMADI = "Hüküm özeti: metinden çıkarılamadı; full ya da extract okuyun";

const YARGITAY = Sonuc.parse({
  tip: "karar",
  kaynak: "yargitay",
  kimlik: "yargitay:sentetik-1",
  tur: "YARGITAY",
  mahkeme: "Yargıtay",
  daire: "12. Ceza Dairesi",
  esas_no: "2024/6946",
  karar_no: "2026/8666",
  karar_tarihi: "2026-11-12",
  resmi_link: "https://ornek.invalid/karar",
  tr_uri: null,
});
const AYM = Sonuc.parse({ ...YARGITAY, kaynak: "aym", kimlik: "aym_norm:sentetik-1", tur: "AYM", mahkeme: "Anayasa Mahkemesi", daire: null, esas_no: "2015/9055", karar_no: "2016/9045", karar_tarihi: "2016-05-26" });

function iskelet(metin: string, kunye: Sonuc | null = YARGITAY, atiflar: string[] = []): { metin: string; satir: (onek: string) => string | undefined; hukum: string | undefined } {
  const s = derinlikUygula(Belge.parse({ kunye, mime: "text/plain", metin, ham_sha256: "a".repeat(64), ham_b64: null }), "skeleton", { atiflar });
  expect(s.token_tahmini).toBeLessThanOrEqual(SKELETON_TAVAN_TOKEN);
  expect(s.uyarilar).toEqual([]);
  const satirlar = s.metin.split("\n");
  const satir = (onek: string) => satirlar.find((l) => l.startsWith(onek))?.slice(onek.length);
  const hukum = satir("Hüküm özeti: ");
  if (hukum !== undefined) expect(hukum.length).toBeLessThanOrEqual(HUKUM_OZETI_KARAKTER);
  return { metin: s.metin, satir, hukum };
}

const DOLGU = "Dosya kapsamı, tarafların beyanları ve toplanan deliller birlikte değerlendirilmiştir. ".repeat(6);

/** Ceza dairesi biçimi: künyede alt mahkemenin hükmü, kararın kendi sonucu "GEREKÇE ve KARAR" bölümünün sonunda. */
const CEZA_KARARI = [
  "12. Ceza Dairesi         2024/6946 E.  ,  2026/8666 K.",
  '"İçtihat Metni"MAHKEMESİ :Asliye Ceza Mahkemesi',
  "SAYISI : 2023/100 E., 2024/20 K.",
  "SUÇ : Taksirle yaralama",
  "HÜKÜM : Mahkûmiyet, erteleme",
  "TEMYİZ EDEN : Sanık müdafii",
  "TEBLİĞNAMEDE İSTENEN DÜŞÜNCE : Onama",
  "",
  `İlk Derece Mahkemesince verilen hükmün temyiz edilmesi üzerine dava dosyası incelenerek gereği düşünüldü: ${DOLGU}`,
  "I. HUKUKÎ SÜREÇ",
  `Mahkemece sanığın cezalandırılmasına, hükmün açıklanmasının geri bırakılmasına yer olmadığına karar verilmiştir. ${DOLGU}`,
  "II. TEMYİZ SEBEPLERİ",
  "Sanık müdafiinin temyiz sebepleri; kusurun bulunmadığına, eksik inceleme yapıldığına ilişkindir.",
  "III. OLAY VE OLGULAR",
  DOLGU,
  "IV. GEREKÇE ve KARAR",
  `Bilirkişi raporu alınmadan hüküm kurulması hukuka aykırı bulunmuştur. ${DOLGU}`,
  "Açıklanan nedenlerle sanık müdafiinin temyiz istemi yerinde görüldüğünden hükmün, 1412 sayılı Kanun'un 321 inci maddesi gereği, Tebliğname'ye aykırı olarak, oy birliğiyle BOZULMASINA,",
  "Dava dosyasının, Mahkemesine gönderilmek üzere Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE,",
  "12.11.2026 tarihinde karar verildi.",
].join("\n");

describe("hüküm özeti kararın kendi sonucudur", () => {
  test("künyedeki HÜKÜM satırı alt mahkemenindir: özet değil, ayrı adla 'İncelenen karar'", () => {
    const s = iskelet(CEZA_KARARI);
    expect(s.hukum).toContain("BOZULMASINA");
    expect(s.hukum).not.toMatch(/Mahkûmiyet|erteleme|oy birliği/);
    expect(s.satir("İncelenen karar: ")).toBe("Mahkûmiyet, erteleme");
    expect(s.metin).not.toContain("Karşı oy var");
  });

  test.each([
    ["satıra bölünmüş 'KANUN YARARINA BOZMA⏎YOLUNA BAŞVURAN :'", ["HÜKÜM : Mahkûmiyet", "KANUN YARARINA BOZMA", "YOLUNA BAŞVURAN : Adalet Bakanlığı"], "Mahkûmiyet"],
    ["satıra bölünmüş 'KANUN YARARINA⏎BOZMA YOLUNA⏎BAŞVURAN :'", ["KARAR : İtirazın reddi", "KANUN YARARINA", "BOZMA YOLUNA", "BAŞVURAN : Adalet Bakanlığı"], "İtirazın reddi"],
    ["'TÜRK MİLLETİ ADINA' satırı", ["HÜKÜM : Mahkûmiyet", "TÜRK MİLLETİ ADINA"], "Mahkûmiyet"],
    ["altındaki inceleme başlığı", ["HÜKÜM : Mahkûmiyet", "I-Resmî belgede sahtecilik suçundan kurulan hükme yönelik temyiz incelemesinde;"], "Mahkûmiyet"],
    ["altındaki inceleme notu", ["HÜKÜM : Mahkûmiyet", "Temyiz incelemesi, müdafiin isteği üzerine duruşmalı olarak yapıldı."], "Mahkûmiyet"],
    ["iki satırlı değer bütün kalır", ["HÜKÜM : Sanığın beraatine,", "eşyanın müsaderesine yer olmadığına", "TEMYİZ EDEN : Katılan vekili"], "Sanığın beraatine, eşyanın müsaderesine yer olmadığına"],
    ["'ret' de hükümdür", ["KARAR : Esastan ret", "TEMYİZ EDEN : Davacı vekili"], "Esastan ret"],
    ["davanın durması", ["HÜKÜM : Kamu davasının durması", "TEMYİZ EDEN : Katılan vekili"], "Kamu davasının durması"],
    ["direnme", ["HÜKÜM : Direnme", "TEMYİZ EDEN : Sanık müdafii"], "Direnme"],
  ])("'İncelenen karar' yalnız alt mahkemenin hükmüdür: %s", (_ad, kunye, beklenen) => {
    const metin = [
      "MAHKEMESİ : Asliye Ceza Mahkemesi",
      ...kunye,
      `Dosya incelenerek gereği düşünüldü: ${DOLGU}`,
      "Açıklanan nedenlerle hükmün BOZULMASINA, 12.11.2026 tarihinde oy birliğiyle karar verildi.",
    ].join("\n");
    expect(iskelet(metin).satir("İncelenen karar: ")).toBe(beklenen);
  });

  test("künyedeki KARAR numarası incelenen karar değildir", () => {
    const metin = ["MAHKEMESİ : Asliye Hukuk Mahkemesi", "KARAR : 2024/12, ücret alacağı", `Dosya incelenerek gereği düşünüldü: ${DOLGU}`, "Hükmün BOZULMASINA, 12.11.2026 tarihinde oy birliğiyle karar verildi."].join("\n");
    expect(iskelet(metin).satir("İncelenen karar: ")).toBeUndefined();
  });

  test("düz KARAR başlığı anlatının başıdır, sonuç metnin sonundadır (aralıklı K A R A R dahil)", () => {
    for (const baslik of ["K A R A R", "KARAR", "- K A R A R -", "Y A R G I T A Y   K A R A R I"]) {
      const metin = [
        "13. Hukuk Dairesi 2024/6946 E. , 2026/8666 K.",
        "MAHKEMESİ : Tüketici Mahkemesi",
        "Taraflar arasındaki alacak davasının yapılan yargılaması sonunda davanın kabulüne yönelik olarak verilen hükmün süresi içinde davalı avukatınca temyiz edilmesi üzerine dosya incelendi gereği konuşulup düşünüldü.",
        baslik,
        `Davacı, sözleşmeden doğan alacağının tahsilini istemiştir. Mahkemece davanın kabulüne, alacağın davalıdan tahsiline karar verilmiş; hüküm, davalı tarafından temyiz edilmiştir. ${DOLGU}`,
        "Dosyadaki yazılara, kararın dayandığı delillerle gerektirici sebeplere göre yerinde olmayan bütün temyiz itirazlarının reddi ile usul ve yasaya uygun bulunan hükmün ONANMASINA, aşağıda dökümü yazılı temyiz ilam harcının temyiz edene iadesine, 12.11.2026 gününde oybirliğiyle karar verildi.",
      ].join("\n");
      const s = iskelet(metin);
      expect(s.hukum, baslik).toMatch(/hükmün ONANMASINA$/);
      expect(s.hukum, baslik).not.toMatch(/tahsiline|harc/);
    }
  });

  test("SONUÇ: basmakalıp giriş, harç ve oybirliği kırpılır; birden çok hükmün fiili korunur", () => {
    const metin = [
      "MAHKEMESİ : Asliye Hukuk Mahkemesi",
      `Taraflar arasındaki davadan dolayı verilen hükmün temyizen incelenmesi istenilmekle dosya okundu, gereği düşünüldü: ${DOLGU}`,
      "SONUÇ: Yukarıda (1) numaralı bentte açıklanan nedenlerle davacının diğer temyiz itirazlarının REDDİNE, (2) numaralı bentte açıklanan nedenlerle hükmün davalı yararına BOZULMASINA, peşin alınan harcın istek halinde iadesine, 12/11/2026 gününde oybirliğiyle karar verildi.",
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/temyiz itirazlarının REDDİNE; .*hükmün davalı yararına BOZULMASINA$/);
    expect(hukum).not.toMatch(/Yukarıda|harc|oybirliği/);
  });

  test("Danıştay: KARAR SONUCU altındaki numaralı kalemler", () => {
    const metin = [
      "T.C.",
      "D A N I Ş T A Y",
      "ONUNCU DAİRE",
      "Esas No : 2024/6946",
      "Karar No : 2026/8666",
      "TEMYİZ EDEN (DAVALI) : … Bakanlığı",
      "İSTEMİN KONUSU : … İdare Mahkemesinin … tarih ve E:…, K:… sayılı kararının temyizen incelenerek bozulması istenilmektedir.",
      "YARGILAMA SÜRECİ :",
      `Dava konusu istem: … işleminin iptali istenilmiştir. İlk derece mahkemesi kararının özeti: dava konusu işlemin iptaline karar verilmiştir. ${DOLGU}`,
      "TÜRK MİLLETİ ADINA",
      "Karar veren Danıştay Onuncu Dairesince dosyadaki belgeler incelendikten sonra gereği görüşüldü:",
      "HUKUKİ DEĞERLENDİRME :",
      DOLGU,
      "KARAR SONUCU :",
      "Açıklanan nedenlerle;",
      "1. Davalı idarenin temyiz isteminin REDDİNE,",
      "2. Dava konusu işlemin iptaline ilişkin temyize konu Mahkeme kararının ONANMASINA,",
      "3. Temyiz giderlerinin istemde bulunan üzerinde bırakılmasına,",
      "4. Bu kararın tebliğ tarihini izleyen günden itibaren on beş gün içinde karar düzeltme yolu açık olmak üzere, 12/11/2026 tarihinde oybirliğiyle karar verildi.",
    ].join("\n");
    const s = iskelet(metin);
    expect(s.hukum).toBe("Davalı idarenin temyiz isteminin REDDİNE; Dava konusu işlemin iptaline ilişkin temyize konu Mahkeme kararının ONANMASINA");
    expect(s.satir("İçindekiler: ")).toBe("YARGILAMA SÜRECİ; HUKUKİ DEĞERLENDİRME; KARAR SONUCU");
  });

  test("ilk derece (emsal): kabul, tahsil ve red kalemleri; harç, vekâlet ücreti ve kanun yolu bilgisi yok", () => {
    const metin = [
      "T.C. ... 5. ASLİYE TİCARET MAHKEMESİ",
      "DAVA : Alacak",
      `Mahkememizde görülen davanın yapılan yargılaması sonunda gereği düşünüldü. DAVA: Davacı vekili alacağın tahsilini istemiştir. ${DOLGU}`,
      "HÜKÜM: Gerekçesi yukarıda açıklandığı üzere;",
      "1-Davanın KISMEN KABULÜ ile 12.500,00 TL alacağın 01/02/2025 tarihinden itibaren işleyecek avans faizi ile birlikte davalıdan alınarak davacıya verilmesine,",
      "2-Fazlaya ilişkin istemin REDDİNE,",
      "3-Alınması gereken 853,87 TL harçtan peşin alınan harcın mahsubu ile bakiye harcın davalıdan tahsili ile hazineye irat kaydına,",
      "4-Davacı kendisini vekille temsil ettirdiğinden hesaplanan 9.200,00 TL vekâlet ücretinin davalıdan alınarak davacıya verilmesine,",
      "Dair, taraf vekillerinin yüzüne karşı, tebliğden itibaren iki hafta içinde istinaf yolu açık olmak üzere verilen karar açıkça okunup usulen anlatıldı. 12/11/2026",
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toContain("Davanın KISMEN KABULÜ ile 12.500,00 TL alacağın");
    expect(hukum).toMatch(/davacıya verilmesine; Fazlaya ilişkin istemin REDDİNE$/);
    expect(hukum).not.toMatch(/harc|harç|vekâlet|istinaf/);
  });

  test("küçük harfli 'Davanın kabulü ile' de hükümdür: uzun tahsil cümlesi onu itmez", () => {
    const metin = [
      `Mahkememizde görülen davanın yapılan yargılaması sonunda gereği düşünüldü. ${DOLGU}`,
      "HÜKÜM : Gerekçesi yukarıda açıklandığı üzere;",
      `1-Davanın kabulü ile 32.746,35 TL tazminatın (davalı şirketin sorumluluğu poliçe limitiyle sınırlı olmak kaydıyla) ${"28/12/2024 temerrüt tarihinden itibaren işleyecek yasal faizi ve ferileri ile birlikte ".repeat(3)}davalıdan alınarak davacıya verilmesine,`,
      "2-Artan gider avansının karar kesinleştiğinde yatırana iadesine,",
      "Dair, 12/11/2026 tarihinde oy birliğiyle karar verildi.",
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/^Davanın kabulü ile …/);
    expect(hukum).toMatch(/davacıya verilmesine$/);
    expect(hukum).not.toContain("avans");
  });
});

describe("künye nerede biter: Yargıtay hukuk daireleri", () => {
  /** Hukuk dairesi biçimi: ilk satır "5. Hukuk Dairesi … E. , … K."dır; künye satırları bitişik, anlatı boş satırdan sonradır. */
  const HUKUK = (kunye: string[], govde: string[] = []): string =>
    [
      "5. Hukuk Dairesi         2024/6946 E.  ,  2026/8666 K.",
      "",
      '"İçtihat Metni"',
      "MAHKEMESİ : Bölge Adliye Mahkemesi 3. Hukuk Dairesi",
      "SAYISI : 2023/100 E., 2024/20 K.",
      ...kunye,
      "",
      "Taraflar arasındaki alacak davasında davanın kabulüne ilişkin verilen önceki karar bozulmuştur.",
      "",
      ...govde,
      `Karar, davacı vekili tarafından temyiz edilmekle dosyadaki belgeler incelenip gereği düşünüldü: ${DOLGU}`,
      "KARAR",
      "Açıklanan sebeplerle; temyiz olunan kararın ONANMASINA, 12.11.2026 tarihinde oy birliğiyle karar verildi.",
    ].join("\n");
  const incelenen = (kunye: string[]): string | undefined => iskelet(HUKUK(kunye)).satir("İncelenen karar: ");

  test("daire adı ('5. Hukuk Dairesi') numaralı bölüm başlığı değildir: KARAR satırı okunur, ardındaki anlatı değere girmez", () => {
    expect(incelenen(["KARAR : Esastan ret", "İLK DERECE MAHKEMESİ : 1. Asliye Hukuk Mahkemesi", "SAYISI : 2021/10 E., 2022/11 K."])).toBe("Esastan ret");
    expect(incelenen(["KARAR : Davanın reddine"])).toBe("Davanın reddine");
    expect(incelenen(["HÜKÜM/KARAR : Davanın kısmen kabulü"])).toBe("Davanın kısmen kabulü");
    expect(incelenen(["KARAR : Düzeltilerek yeniden esas hakkında verilen karar"])).toBe("Düzeltilerek yeniden esas hakkında verilen karar");
  });

  test.each([
    ["satırı aşan değer bütün kalır", ["KARAR : Davalının itirazının kısmen kabulü ile kararın vekâlet ücreti", "yönünden düzeltilmesine"], "Davalının itirazının kısmen kabulü ile kararın vekâlet ücreti yönünden düzeltilmesine"],
    ["heyet adı", ["KARAR : İtirazın reddi", "SİGORTA TAHKİM KOMİSYONU UYUŞMAZLIK HAKEM HEYETİ", "SAYISI : K-2024/1"], "İtirazın reddi"],
    ["bitmemiş değerin altındaki heyet adı", ["KARAR : Hakem kararının kaldırılması", "SİGORTA TAHKİM KOMİSYONU", "SAYISI : K-2024/1"], "Hakem kararının kaldırılması"],
    ["boş satırdan sonraki künye notu", ["KARAR : Mahkûmiyet, erteleme", "", "Dosya üzerinden inceleme", "TEMYİZ EDEN : Davacı vekili"], "Mahkûmiyet, erteleme"],
    ["bölünmüş 'KARAR DÜZELTME⏎TALEP EDEN :'", ["KARAR : Davanın reddine", "KARAR DÜZELTME", "TALEP EDEN : Davacı vekili"], "Davanın reddine"],
    ["bölünmüş 'İLK DERECE⏎MAHKEMESİ :'", ["KARAR : Esastan ret", "İLK DERECE", "MAHKEMESİ : 1. Aile Mahkemesi"], "Esastan ret"],
    ["taraf satırı", ["KARAR : Esastan ret", "2. Davalı Kurum vekili"], "Esastan ret"],
    ["bütünü büyük harfli değerin devamı", ["KARAR : ASIL DAVANIN REDDİNE,", "BİRLEŞEN DAVANIN KABULÜNE"], "ASIL DAVANIN REDDİNE, BİRLEŞEN DAVANIN KABULÜNE"],
    ["bitmiş değerin altındaki ad", ["KARAR : Müdahilin davasının kabulüne", "A.B., C.D. ve arkadaşları"], "Müdahilin davasının kabulüne"],
    ["ayraçlı açıklama", ["KARAR : Karar verilmesine yer olmadığına", "(markanın hükümsüzlüğü yönünden)"], "Karar verilmesine yer olmadığına (markanın hükümsüzlüğü yönünden)"],
    ["numaralı ikinci kalem", ["KARAR : 1. Asıl davanın reddine", "2. 6100 sayılı Kanun uyarınca", "birleşen davanın usulden reddine"], "1. Asıl davanın reddine 2. 6100 sayılı Kanun uyarınca birleşen davanın usulden reddine"],
  ])("KARAR değerinin altındaki satır: %s", (_ad, kunye, beklenen) => {
    expect(incelenen(kunye)).toBe(beklenen);
  });

  test("boş satırla bölünmüş taraf künyesi künyeyi bitirmez: KARAR satırı yine okunur", () => {
    expect(incelenen(["", "vekili Avukat A.B.", "DAVALILAR : 1- C Ltd. Şti. 2- D A.Ş.", "vekili Avukat E.F.", "", "HÜKÜM : Esastan ret"])).toBe("Esastan ret");
  });

  test("ceza dairesinde de boş satırdan sonraki inceleme notu değere girmez", () => {
    const metin = CEZA_KARARI.replace("HÜKÜM : Mahkûmiyet, erteleme\nTEMYİZ EDEN : Sanık müdafii\nTEBLİĞNAMEDE İSTENEN DÜŞÜNCE : Onama\n", "HÜKÜM : Mahkûmiyet\n\nDosya kapsamına göre; mahkûmiyet kararlarına hasren yapılan incelemede;\n");
    expect(iskelet(metin).satir("İncelenen karar: ")).toBe("Mahkûmiyet");
  });

  test("künyenin hemen ardındaki ilk bölüm başlığı içindekilerden düşmez", () => {
    const govde = ["I. YARGI YERİ BELİRLENMESİNE KONU KARARLAR", "Mahkemece yetkisizlik kararı verilmiştir.", "II. GEREKÇE", "Uyuşmazlık, yetkili mahkemenin belirlenmesine ilişkindir."];
    expect(iskelet(HUKUK(["KARAR : Yetkisizlik"], govde)).satir("İçindekiler: ")).toBe("I. YARGI YERİ BELİRLENMESİNE KONU KARARLAR; II. GEREKÇE; KARAR");
    const basta = HUKUK(["KARAR : Yetkisizlik"], []).replace("Taraflar arasındaki alacak davasında davanın kabulüne ilişkin verilen önceki karar bozulmuştur.", govde.join("\n"));
    expect(iskelet(basta).satir("İçindekiler: ")).toBe("I. YARGI YERİ BELİRLENMESİNE KONU KARARLAR; II. GEREKÇE; KARAR");
  });

  test("anlatının hemen üstünde kendi satırında duran başlık künyede kalmaz", () => {
    const metin = [
      "ANAYASA MAHKEMESİ KARARI",
      "",
      "Esas Sayısı : 2015/9055",
      "",
      "Karar Sayısı : 2016/9045",
      "",
      "İLK İNCELEME KARARI",
      "",
      "Dosyada, alınması gereken görüşün bulunmadığı saptanmıştır.",
      "",
      "Eksikliğin giderilmesi için işin GERİ ÇEVRİLMESİNE, 26.5.2016 gününde OYBİRLİĞİYLE karar verildi.",
    ].join("\n");
    expect(iskelet(metin, AYM).satir("İçindekiler: ")).toBe("İLK İNCELEME KARARI");
  });

  test("değeri boş taraf anahtarı ve künye notu başlık değildir", () => {
    const metin = [
      "6. Daire Başkanlığı 2024/6946 E. , 2026/8666 K.",
      "Esas No : 2024/6946",
      "",
      "TEMYİZ EDEN (DAVACI) :",
      "",
      "KARŞI TARAF (DAVALI) :",
      "",
      "GİZLİLİK TALEBİ KABUL",
      "",
      "DAVANIN KONUSU :",
      "",
      "Dava, işlemin iptali istemine ilişkindir.",
      "",
      `Dosya incelendi, gereği görüşüldü: ${DOLGU}`,
      "Temyize konu kararın ONANMASINA, 12.11.2026 tarihinde oybirliğiyle karar verildi.",
    ].join("\n");
    expect(iskelet(metin).satir("İçindekiler: ")).toBe("DAVANIN KONUSU");
  });

  test("daire adının altındaki kavram satırları (eski biçim) içindekilerde kalır", () => {
    const metin = [
      "6. Hukuk Dairesi 2024/6946 E., 2026/8666 K.",
      "",
      "İCRA TAKİBİNE İTİRAZ",
      "",
      '"İçtihat Metni"',
      "",
      "İcra mahkemesince verilmiş karar davacı tarafından temyiz edilmiş olmakla gereği görüşülüp düşünüldü.",
      "",
      `Mahkemece istemin reddine karar verilmiştir. ${DOLGU}`,
      "Usul ve yasaya uygun kararın ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.",
    ].join("\n");
    expect(iskelet(metin).satir("İçindekiler: ")).toBe("İCRA TAKİBİNE İTİRAZ");
  });

  describe("künyesinde KARAR satırı yoksa alt mahkemenin hükmü anlatının iki kalıp cümlesinden okunur", () => {
    const anlatili = (govde: string, kunye: string[] = []): string | undefined =>
      iskelet(
        [
          "(Kapatılan)13. Hukuk Dairesi         2024/6946 E.  ,  2026/8666 K.",
          "",
          '"İçtihat Metni"MAHKEMESİ : Asliye Hukuk Mahkemesi',
          ...kunye,
          "",
          govde,
          `Dosyadaki yazılara, kararın dayandığı delillere göre yerinde olmayan temyiz itirazlarının reddi ile usul ve yasaya uygun hükmün ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`,
        ].join("\n"),
      ).satir("İncelenen karar: ");
    const GIRIS = (x: string): string => `Taraflar arasındaki alacak davasının yapılan yargılaması sonunda ilamda yazılı nedenlerden dolayı ${x} yönelik olarak verilen hükmün süresi içinde davalı avukatınca temyiz edilmesi üzerine dosya incelendi gereği konuşulup düşünüldü.`;
    const SUREC = (x: string): string => `Davacı vekili, davanın kabulünü istemiştir. Davalı, davanın reddini savunmuştur. Mahkemece, ${x} karar verilmiş; hüküm, davalı ... vekili tarafından temyiz edilmiştir. Dava, alacak istemine ilişkindir.`;

    test.each([
      ["giriş cümlesi", GIRIS("davanın kısmen kabulüne, kısmen reddine"), "davanın kısmen kabulüne, kısmen reddine"],
      ["süreç cümlesi", SUREC("davanın kabulüne"), "davanın kabulüne"],
      ["gerekçe değere girmez, istemin adı girer", SUREC("Kanun'un 6.maddesi uyarınca iddianın kanıtlandığı gerekçesiyle tapu iptali ve tescil isteğinin kabulüne"), "tapu iptali ve tescil isteğinin kabulüne"],
      ["bütün kalemler yazılır", SUREC("davalı A hakkındaki davanın husumet nedeniyle reddine, davalı B hakkındaki davanın kabulüne"), "davalı A hakkındaki davanın husumet nedeniyle reddine, davalı B hakkındaki davanın kabulüne"],
      ["ayrı cümledeki temyiz", "Mahkeme ilamında belirtildiği şekilde, isteğin kabulüne karar vermiştir. Hükmün, davalı vekili tarafından temyiz edilmesi üzerine işin gereği düşünüldü.", "isteğin kabulüne"],
      ["'Temyiz:' etiketi", "A) Davacı İsteminin Özeti: Davacı, alacaklarının tahsilini istemiştir. C) Yerel Mahkeme Kararının Özeti: Mahkemece, toplanan kanıtlara göre davanın kısmen kabulüne karar verilmiştir. D) Temyiz: Kararı davalı temyiz etmiştir.", "davanın kısmen kabulüne"],
      ["istinaf", "Mahkemece davanın kabulüne karar verilmiştir. Kararın istinaf edilmesi üzerine Bölge Adliye Mahkemesince başvurunun esastan reddine karar verilmiş, karar davalı vekilince temyiz edilmiştir.", "başvurunun esastan reddine"],
      ["bozma sonrası kurulan hüküm", "Mahkemece davanın kabulüne karar verilmiş, hükmün temyiz edilmesi üzerine Dairece karar bozulmuştur. Mahkemece bozmaya uyularak davanın reddine karar verilmiş, hüküm davacı vekilince temyiz edilmiştir.", "davanın reddine"],
      ["kısaltma ve ad noktaları cümle sonu değildir", SUREC("davalı A.. B.. yönünden davanın kabulüne, davalı C. D. Ltd. Şti. Yönünden davanın usulden reddine"), "davalı A.. B.. yönünden davanın kabulüne, davalı C. D. Ltd. Şti. Yönünden davanın usulden reddine"],
      ["virgülle bölünmüş 'davanın, reddine'", SUREC("davanın, reddine"), "davanın, reddine"],
      ["iki nokta ile biten giriş cümlesi", "Davacı vekili tarafından verilen dilekçe ile tapu iptali istenmesi üzerine yapılan duruşma sonunda; davanın kabulüne dair verilen 05.11.2024 günlü hükmün Yargıtayca incelenmesi davalı vekili tarafından istenilmekle dosya incelenerek gereği düşünüldü: Dava, tapu iptali istemine ilişkindir. Bilirkişi raporu düzeltilerek hüküm kurulmuştur.", "davanın kabulüne"],
      ["giriş cümlesinde iki derece: temyiz edilen sonuncusudur", "Taraflar arasındaki alacak davasında ilk derece mahkemesince davanın reddine dair verilen kararda bölge adliye mahkemesince yapılan istinaf incelemesi sonucunda; tarafların istinaf başvurusunun esastan reddine yönelik olarak verilen kararın süresi içinde davacı vekili tarafından temyiz edilmesi üzerine dosya incelendi.", "tarafların istinaf başvurusunun esastan reddine"],
      ["iki cümle aynı şeyi söylüyor", `${GIRIS("davanın reddine")} ${SUREC("davanın reddine")}`, "davanın reddine"],
      ["'karar verilmesi üzerine'", "Mahkemece, yetki yönünden davanın reddine karar verilmesi üzerine; hüküm, davacı vekilince temyiz edilmiştir. Dava, alacak istemine ilişkindir.", "yetki yönünden davanın reddine"],
      ["temyiz cümlesinin ardında numaralı bent", "Mahkemece davanın kısmen kabulüne dair verilen karar taraf vekillerince temyiz edilmiştir. 1-Dosyadaki yazılara, kararın dayandığı delillere göre öbür itirazlar yerinde değildir.", "davanın kısmen kabulüne"],
      ["süreç cümlesinin ardında bozmadan söz eden bent", "Mahkemece, davanın reddine karar verilmiş; hüküm, davacı vekilince temyiz edilmiştir. 1) Bozma ilamına uygun inceleme yapılmasına göre öbür itirazlar yerinde değildir.", "davanın reddine"],
    ])("%s", (_ad, govde, beklenen) => {
      expect(anlatili(govde)).toBe(beklenen);
    });

    test.each([
      ["hükmün ne olduğu söylenmiyor", "Taraflar arasındaki davanın yapılan muhakemesi sonunda mahalli mahkemece verilen hüküm temyiz edilmekle evrak okunup gereği görüşülüp düşünüldü."],
      ["iki cümle çelişiyor", `${GIRIS("davanın reddine")} ${SUREC("davanın kısmen kabulüne")}`],
      ["asıl davanın sonucu okunamıyor", SUREC("asıl dava hakkında karar verilmesine yer olmadığına, birleşen davanın reddine")],
      ["değerin başı virgülle bölünmüş bir addan kopuk", SUREC("tanık beyanlarına itibar edilmeyerek davacılar A, B ve C'nin davasının reddine")],
      ["değer 'hakkındaki' diye başlıyor", "Mahkemece davalı şirket Dr. Hakkındaki davanın reddine karar verilmiş, hüküm davacı vekilince temyiz edilmiştir."],
      ["okunan hükümden önce okunmayan bir kalem var", SUREC("itirazın 5.000 TL üzerinden iptaline, fazlaya ilişkin istemin reddine")],
      ["önceki hüküm bozulmuş, sonraki okunamıyor", "Mahkemece davanın kabulüne karar verilmiş, hükmün davalı vekilince temyiz edilmesi üzerine Yargıtay ilamı ile, eksik inceleme yapıldığı ve tanıkların dinlenmediği gerekçesiyle, davalının öbür itirazları incelenmeksizin, kararın bozulmasına karar verilmiştir."],
      ["bozmadan sonraki hüküm başka kalıpta", `${SUREC("davanın kabulüne")} Dairece bozulan karar üzerine mahkeme bozmaya uyarak yeni hüküm kurmuştur.`],
      ["karar düzeltme: incelenen Dairenin kendi kararıdır", `Taraflar arasındaki davada davanın kabulüne ilişkin verilen hükmün temyizi üzerine Dairece verilen onama kararının düzeltilmesi istenilmiştir.`],
      ["verilmesi gereken hüküm", SUREC("davanın kabulüne karar verilmesi gerekirken reddine")],
      ["temyiz edilmeyen ara karar", "Mahkemece davalının süresinde olmayan temyiz isteminin reddine dair verilen karar davalı vekiline usulünce tebliğ edilmiştir."],
      ["onanan hükmün düzeltilmesi isteniyor", "Mahkemece, davanın kabulüne karar verilmiş, hükmün davalı vekilince temyiz edilmesi üzerine Dairece onanmasına ilişkin ilama karşı düzeltme yoluna gidilmiştir."],
      ["okunan istemden önce okunmayan bir hüküm var", SUREC("tapu kaydının iptaline, tazminat isteminin reddine")],
      ["yalnız kalan kısmın reddi okunuyor", SUREC("alacağın 5.000 TL'lik kısmının tahsiline, davanın kalan kısmının reddine")],
      ["yalnız istek", "Davacı, davanın kabulüne karar verilmesini istemiş; mahkemece verilen karar, davalı tarafından temyiz edilmiştir."],
      ["temyiz edilmeksizin kesinleşen hüküm başka dosyanındır", "Dava, alacak istemine ilişkindir. Emsal davada mahkemece davanın kabulüne karar verilmiş; hüküm temyiz edilmeksizin kesinleşmiştir."],
      ["temyiz edilmeden kesinleşen de", "Dava, alacak istemine ilişkindir. Önceki davada mahkemece davanın kabulüne karar verilmiş; karar taraflarca temyiz edilmeden kesinleşmiştir."],
      ["hüküm temyiz edilmemiş", "Dava, alacak istemine ilişkindir. Mahkemece davanın kabulüne karar verilmiş; hüküm davalı tarafından temyiz edilmemiştir."],
      ["değer 'de' ile başlıyor", SUREC("asıl davanın kanıtlanamadığı gerekçesiyle de karşı davanın reddine, asıl davanın reddine")],
      ["istemin adı çok uzun", SUREC(`${"defalarca değiştirilen sözleşmeye dayalı ".repeat(3)}alacak davasının kabulüne`)],
      ["süreç cümlesinde hükmü verenin mahkeme olduğu söylenmiyor", "Dava, alacak istemine ilişkindir. Daha önce açılan davanın reddine karar verilmiş; hüküm davalı vekilince temyiz edilmiştir."],
      ["giriş cümlesi hükmün başı aranamayacak kadar uzun", GIRIS("davanın kabulüne").replace("alacak", "kira ve yapım işinden doğan alacak ".repeat(22))],
      ["süreçteki hükmün temyiz edildiği söylenmiyor", "Dava, alacak istemine ilişkindir. Mahkemece davanın kabulüne karar verilmiş; hüküm taraflara tebliğ edilmiştir."],
      ["iki cümle yalnız 'kısmen' ile ayrılıyor", `${GIRIS("davanın kabulüne")} ${SUREC("davanın kısmen kabulüne")}`],
    ])("emin olunamıyorsa satır yazılmaz: %s", (_ad, govde) => {
      expect(anlatili(govde)).toBeUndefined();
    });

    describe("iki cümle de okunmuşsa kesilmeden yazılabilen seçilir", () => {
      const TAHSIL = "6.350,00 TL'nin ödeme tarihinden itibaren işleyecek yasal faizi ile birlikte davalılardan müştereken ve müteselsilen tahsiline";
      const SIGAN = "davalı Örnek Sigorta Anonim Şirketi hakkındaki davanın husumet nedeniyle reddine, öbür davalı yönünden kısmen kabulüne"; // 118 karakter

      test.each([
        ["uzun süreç değeri kesilecekse giriş değeri", "davanın kısmen kabulüne", `davanın kısmen kabulü ile ${TAHSIL}, fazlaya dair talebin reddine`, "davanın kısmen kabulüne"],
        ["uzun giriş değeri kesilecekse süreç değeri", `davanın kısmen kabulü ile ${TAHSIL}, fazlaya dair talebin reddine`, "davanın kısmen kabulüne, kısmen reddine", "davanın kısmen kabulüne, kısmen reddine"],
        ["satıra ucu ucuna sığan", SIGAN, `davanın kısmen kabulü ile ${TAHSIL}, fazlaya dair talebin reddine`, SIGAN],
        ["ikisi de sığıyorsa uzunu", "davanın kısmen kabulüne", "davanın kısmen kabulüne, kısmen reddine", "davanın kısmen kabulüne, kısmen reddine"],
      ])("%s", (_ad, giris, surec, beklenen) => {
        expect(anlatili(`${GIRIS(giris)} ${SUREC(surec)}`)).toBe(beklenen);
      });

      test("ikisi de sığmıyorsa uzunu, kesildiği görünür", () => {
        const uzunu = `maddi tazminat davasının kısmen kabulü ile ${TAHSIL}, fazlaya dair talebin reddine`;
        expect(anlatili(`${GIRIS(`davanın kısmen kabulü ile ${TAHSIL}`)} ${SUREC(uzunu)}`)).toMatch(/^maddi tazminat davasının kısmen kabulü ile .*…$/u);
      });

      test.each([
        ["reddi", "davanın kabulüne", `davanın kabulü ile ${TAHSIL}, manevi tazminat talebinin reddine`],
        ["birleşen davayı", "davanın kabulüne", `asıl davanın kabulü ile ${TAHSIL}, birleştirilen davanın kabulüne`],
      ])("kısası %s gizliyorsa uzunu kalır, kesildiği görünür", (_ad, giris, surec) => {
        expect(anlatili(`${GIRIS(giris)} ${SUREC(surec)}`)).toMatch(new RegExp(`^${surec.slice(0, 60)}.*…$`, "u"));
      });
    });

    test("künyedeki KARAR değeri önce gelir; hukuk dairesi olmayan kararda anlatı okunmaz", () => {
      expect(anlatili(SUREC("davanın kabulüne"), ["KARAR : Davanın kısmen kabulü"])).toBe("Davanın kısmen kabulü");
      const emsal = ["T.C. ... 5. ASLİYE TİCARET MAHKEMESİ", SUREC("davanın kabulüne"), `Gereği düşünüldü. ${DOLGU}`, "HÜKÜM: 1-Davanın REDDİNE, 12/11/2026 tarihinde oy birliğiyle karar verildi."].join("\n");
      expect(iskelet(emsal).satir("İncelenen karar: ")).toBeUndefined();
    });
  });

  describe("Yargıtay yalnız bir ek kararı incelediyse esas hüküm 'İncelenen karar' diye yazılmaz", () => {
    const ekli = (govde: string, hukum: string, kunye: string[] = []): string | undefined =>
      iskelet(
        [
          "9. Hukuk Dairesi         2024/6946 E.  ,  2026/8666 K.",
          "",
          '"İçtihat Metni"MAHKEMESİ : ... Bölge Adliye Mahkemesi 5. Hukuk Dairesi',
          ...kunye,
          "",
          govde,
          DOLGU,
          "KARAR",
          "Açıklanan sebeple;",
          `${hukum} 12.11.2026 tarihinde oy birliğiyle karar verildi.`,
        ].join("\n"),
      ).satir("İncelenen karar: ");
    const ESAS = "başvurunun kabulü ile davanın kısmen kabulüne";
    const ANLATI = `Mahkemece davanın reddine karar verilmiştir. Kararın istinaf edilmesi üzerine Bölge Adliye Mahkemesince ${ESAS} karar verilmiştir. Bölge Adliye Mahkemesi kararı davalı vekili tarafından temyiz edilmiştir. Bölge Adliye Mahkemesince 10.12.2025 tarihli ek karar ile temyiz dilekçesinin miktardan reddine karar verilmiştir. Ek karar davalı vekili tarafından temyiz edilmekle dosya incelendi, gereği düşünüldü:`;
    const EK = "Bölge Adliye Mahkemesince verilen 10.12.2025 tarihli ek kararın";

    test.each([
      ["onama", `${EK} ONANMASINA, Dosyanın İlk Derece Mahkemesine gönderilmesine,`],
      ["bozma; esasa ilişkin itirazlar incelenmiyor", `${EK} BOZULMASINA, bozma nedenine göre esasa ilişkin temyiz itirazlarının şimdilik incelenmesine yer olmadığına,`],
      ["kaldırma, başka hüküm yok", `${EK} KALDIRILMASINA, Dosyanın Bölge Adliye Mahkemesine GÖNDERİLMESİNE,`],
      ["yanında disiplin para cezası", `${EK} ONANMASINA, davalı asılın 5.000,00 TL disiplin para cezası ile CEZALANDIRILMASINA,`],
      ["temyiz isteminin reddi ayrı kalemde", `Davalı vekilinin temyiz isteminin REDDİNE, ${EK} ONANMASINA,`],
      ["ek karara yönelik istemin reddi", "Davalı vekilinin 10.12.2025 tarihli ek karara yönelik temyiz isteminin REDDİNE,"],
      ["arada kanun hükmü", "10.12.2025 tarihli ret ek kararının 6100 sayılı Kanun'un 370/1 hükmü uyarınca ONANMASINA,"],
      ["bozma; esas hüküm incelenmiyor", `${EK} BOZULMASINA, bozma nedenine göre esas hükmün şimdilik incelenmesine yer olmadığına,`],
      ["kaldırma, yanında disiplin para cezası", `${EK} KALDIRILMASINA, davalı asılın 5.000,00 TL disiplin para cezası ile CEZALANDIRILMASINA,`],
      ["temyizi reddeden karar", "Temyiz isteminin reddi ile yasaya uygun bulunan red kararının ONANMASINA,"],
      ["temyizin reddine ilişkin karar", "Mahkemenin temyiz isteminin süre yönünden reddine ilişkin 10.12.2025 tarihli kararının ONANMASINA,"],
      ["tashih kararı", "Davalı vekilinin tashih kararına yönelik temyiz itirazlarının reddiyle usul ve kanuna uygun olan tashih kararının ONANMASINA,"],
      ["tavzih kararı", "10.12.2025 tarihli tavzih kararının BOZULMASINA,"],
      ["tavzih talebinin reddine dair karar", "Hükmün tavzihi talebinin reddine dair kararın KALDIRILMASINA,"],
    ])("yazılmaz: %s", (_ad, hukum) => {
      expect(ekli(ANLATI, hukum)).toBeUndefined();
    });

    test.each([
      ["ek karar kaldırılıp hüküm inceleniyor", `1. ${EK} ORTADAN KALDIRILMASINA,\n2. Temyiz olunan Bölge Adliye Mahkemesi kararının ONANMASINA,`],
      ["ek karar kaldırılıp hükme karşı dilekçe reddediliyor", `1. ${EK} ORTADAN KALDIRILMASINA,\n2. Davalı vekilinin temyiz dilekçesinin miktardan REDDİNE,`],
      ["ikisi ayrı ayrı onanıyor", "Usul ve kanuna uygun olan esasa ilişkin karar ile tashih talebinin reddine ilişkin ek kararın ayrı ayrı ONANMASINA,"],
      ["ikisi 've' ile bozuluyor", "Temyiz olunan Bölge Adliye Mahkemesi kararının ve 10.12.2025 tarihli ek kararın BOZULMASINA,"],
      ["birleşen dosyada ek karar, asıl davada hüküm", `1. Birleşen dava yönünden ${EK} ONANMASINA,\n2. Asıl davada usul ve kanuna uygun olan hükmün ONANMASINA,`],
      ["ek karar yalnız gerekçede", "Yerinde olmayan ek karar kaldırılarak yapılan incelemede usul ve kanuna uygun olan hükmün ONANMASINA,"],
      ["istinafın esastan ret kararı", "Bölge Adliye Mahkemesinin esastan ret kararının KALDIRILMASINA,"],
      ["istinaf başvurusunun reddine ilişkin karar", "İlk Derece Mahkemesi kararına karşı istinaf başvurusunun esastan reddine ilişkin Bölge Adliye Mahkemesi kararının KALDIRILMASINA,"],
      ["davanın reddine ilişkin karar", "Davacı vekilinin temyiz isteminin reddiyle davanın reddine ilişkin kararın ONANMASINA,"],
      ["hüküm tashih kararıyla birlikte onanıyor", "Usul ve kanuna uygun olan hükmün ve 10.12.2025 tarihli tashih kararının ONANMASINA,"],
      ["tashih kararına yönelik itiraz yalnız gerekçede", "Tashih kararına yönelik itirazların reddiyle usul ve kanuna uygun olan hükmün ONANMASINA,"],
    ])("esas hüküm de inceleniyorsa yazılır: %s", (_ad, hukum) => {
      expect(ekli(ANLATI, hukum)).toBe(ESAS);
    });

    test("okunan hüküm ek kararın kendisininse yazılır; cümlenin ek karardan söz etmesi yetmez", () => {
      const giris = (x: string): string => `Taraflar arasındaki alacak davasının yapılan yargılaması sonunda ilamda yazılı nedenlerden dolayı ${x} üzerine dosya incelendi, gereği düşünüldü.`;
      expect(ekli(giris("davanın açılmamış sayılmasına yönelik olarak verilen 10.12.2025 tarihli ek kararın süresi içinde davacı vekilince temyiz edilmesi"), "10.12.2025 tarihli ek kararın BOZULMASINA,")).toBe("davanın açılmamış sayılmasına");
      const esasin = giris("davanın kısmen kabulüne yönelik olarak verilen hükmün davalı vekilince temyiz edilmesi üzerine; mahkemece temyiz talebinin reddine dair ek karar verilmiş, bu kez ek kararın temyiz edilmesi");
      expect(ekli(esasin, "10.12.2025 tarihli ek kararın ONANMASINA,")).toBeUndefined();
      expect(ekli(esasin, "10.12.2025 tarihli ek kararın KALDIRILMASINA, hükmün ONANMASINA,")).toBe("davanın kısmen kabulüne");
    });

    describe("hüküm yalnız 'hükmün ONANMASINA' diyor, incelenen ise anlatıya göre temyizi reddeden karar", () => {
      const giris = (x: string): string => `Taraflar arasındaki alacak davasının yapılan yargılaması sonunda ilamda yazılı nedenlerden dolayı davanın kısmen kabulüne yönelik olarak verilen hükmün süresi içinde davalı vekilince temyiz ${x}`;
      const DUZ = "edilmesi üzerine dosya incelendi, gereği düşünüldü.";
      const ONAMA = "Usul ve kanuna uygun bulunan hükmün ONANMASINA,";

      test.each([
        ["temyiz edilen o karar", giris("edilmiş ise de temyiz isteğinin reddine yönelik olarak verilen kararın davalı vekilince temyiz edilmesi üzerine dosya incelendi, gereği düşünüldü.")],
        ["temyiz edilen o karar, süreçte", giris(`${DUZ} Hüküm davalı vekilinin temyizi üzerine mahkemece verilen temyiz isteminin süre ve kesinlik yönünden reddine dair karar davalı vekilince temyiz edilmiştir.`)],
        ["temyiz edilen o karar, arada önceki bozma", giris("edilmiş ise de temyiz isteğinin reddine yönelik olarak verilen kararın davalı vekilince temyiz edilmesi üzerine dosya incelendi, gereği düşünüldü. Bozulan karara uyularak hüküm kurulmuş, temyiz isteminin süre yönünden reddine dair karar davalı vekilince temyiz edilmiştir.")],
        ["yasaya uygun bulunan o karar", giris(`${DUZ} Mahkemenin, davalının temyiz dilekçesinin miktar yönünden reddine ilişkin 10.12.2025 gün ve 2024/64-232 sayılı kararı yasaya uygun olduğundan bu karara yönelik temyiz itirazlarının reddiyle kararın onanması gerekir.`)],
      ])("yazılmaz: %s", (_ad, govde) => {
        expect(ekli(govde, ONAMA)).toBeUndefined();
      });

      test.each([
        ["o karar kaldırılmış", `${DUZ} Temyiz isteminin reddine dair karar davalı vekilince temyiz edilmiştir. Temyiz süresinde olduğundan bu kararın kaldırılmasına karar verilerek esasın incelenmesine geçildi.`, ONAMA],
        ["o karar önceki evrede bozulmuş", `${DUZ} Temyiz isteminin reddine dair kararın davalı vekilince temyiz edilmesi üzerine bu karar bozulmuş, bozmadan sonra işin esası incelenmiştir.`, ONAMA],
        ["o karar hükümle birlikte temyiz edilmiş", `${DUZ} Temyiz isteminin reddine dair karar ile hüküm davalı vekilince temyiz edilmiştir.`, ONAMA],
        ["o karar yasaya uygun değil", `${DUZ} Mahkemenin temyiz isteminin reddine ilişkin kararı yasaya uygun olmadığından işin esası incelendi.`, ONAMA],
        ["hüküm bozuluyor", `${DUZ} Temyiz isteminin reddine dair karar davalı vekilince temyiz edilmiştir.`, "Temyiz olunan hükmün BOZULMASINA,"],
        ["hüküm düzeltilerek onanıyor", `${DUZ} Temyiz isteminin reddine dair karar davalı vekilince temyiz edilmiştir.`, "Temyiz olunan hükmün DÜZELTİLEREK ONANMASINA,"],
        ["hükme yönelik itiraz reddediliyor", `${DUZ} Temyiz isteminin reddine dair karar davalı vekilince temyiz edilmiştir.`, "Davalı vekilinin hükme yönelik temyiz itirazlarının REDDİNE,"],
        ["hüküm ek kararla birlikte onanıyor", `${DUZ} Temyiz isteminin reddine dair ek karar davalı vekilince temyiz edilmiştir.`, "Usul ve kanuna uygun olan hükmün ve 10.12.2025 tarihli ek kararın ONANMASINA,"],
        ["hüküm ile ek karar ayrı ayrı onanıyor", `${DUZ} Temyiz isteminin reddine dair ek karar davalı vekilince temyiz edilmiştir.`, "Usul ve kanuna uygun olan hüküm ile 10.12.2025 tarihli ek kararın ayrı ayrı ONANMASINA,"],
        ["hüküm ile ret kararı ayrı kalemlerde onanıyor", `${DUZ} Temyiz isteminin reddine dair karar davalı vekilince temyiz edilmiştir.`, "1. Yasaya uygun bulunan ret kararının ONANMASINA,\n2. Usul ve kanuna uygun olan hükmün ONANMASINA,"],
      ])("yazılır: %s", (_ad, govde, hukum) => {
        expect(ekli(giris(govde), hukum)).toBe("davanın kısmen kabulüne");
      });
    });

    test("künyedeki KARAR değeri de böyledir: esas hükümse yazılmaz, ek kararın kendi hükmüyse yazılır", () => {
      const yalnizEk = `${EK} ONANMASINA,`;
      expect(ekli(ANLATI, yalnizEk, ["KARAR : Davanın Kısmen Kabulü"])).toBeUndefined();
      expect(ekli(ANLATI, `1. ${EK} ORTADAN KALDIRILMASINA,\n2. Temyiz olunan kararın ONANMASINA,`, ["KARAR : Esastan ret"])).toBe("Esastan ret");
      expect(ekli(ANLATI, yalnizEk, ["KARAR : Temyiz talebinin reddi"])).toBe("Temyiz talebinin reddi");
      expect(ekli(ANLATI, yalnizEk, ["EK KARAR TARİHİ : 10.12.2025", "KARAR : Red"])).toBe("Red");
      expect(ekli(ANLATI, "Tavzih kararının ONANMASINA,", ["KARAR : Davanın Kısmen Kabulü"])).toBeUndefined();
      expect(ekli(ANLATI, "Tavzih kararının ONANMASINA,", ["KARAR : Tavzih talebinin kabulü"])).toBe("Tavzih talebinin kabulü");
    });

    test("ceza dairesinin künyesine uygulanmaz: 'İNCELEME KONUSU KARAR' incelenen ek kararın kendisidir", () => {
      const metin = [
        "2. Ceza Dairesi         2024/6946 E.  ,  2026/8666 K.",
        "",
        '"İçtihat Metni"',
        "MAHKEMESİ : Asliye Ceza Mahkemesi",
        "SAYISI : 2023/451 E., 2024/150 K.",
        "İNCELEME KONUSU KARAR : Yargılamanın yenilenmesi talebinin reddi",
        "TEBLİĞNAME GÖRÜŞÜ : İlgili kararın kanun yararına bozulması",
        "",
        DOLGU,
        "KARAR",
        "Kanun yararına bozma isteminin KABULÜNE, Örnek 1. Asliye Ceza Mahkemesinin 08.07.2025 tarihli ve 2023/451 Esas, 2024/150 Karar sayılı ek kararının 5271 sayılı Kanun'un 309/3. maddesi gereği KANUN YARARINA BOZULMASINA, 12.11.2026 tarihinde oy birliğiyle karar verildi.",
      ].join("\n");
      expect(iskelet(metin).satir("İncelenen karar: ")).toBe("Yargılamanın yenilenmesi talebinin reddi");
    });
  });

  test("künye satırları özetin kalemine karışmaz", () => {
    const metin = [
      "12. Hukuk Dairesi         2024/6946 E.  ,  2026/8666 K.",
      "",
      '"İçtihat Metni"',
      "MAHKEMESİ : 1. İcra Hukuk Mahkemesi",
      "TARİHİ : 14/05/2024",
      "NUMARASI : 2024/218-2024/702",
      "",
      "Takip dayanağı ihtarın tebliğ parçasıyla birlikte gönderilmesi için dosyanın mahalline GERİ ÇEVRİLMESİNE, 12.11.2026 gününde oybirliğiyle karar verildi.",
    ].join("\n");
    expect(iskelet(metin).hukum).toBe("Takip dayanağı ihtarın tebliğ parçasıyla birlikte gönderilmesi için dosyanın mahalline GERİ ÇEVRİLMESİNE");
  });
});

describe("başkasının hükmü özete giremez", () => {
  test("alıntılanan karardaki 'oy çokluğuyla' bu kararın oylaması değildir", () => {
    const metin = (alinti: string, oylama: string): string =>
      [
        `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
        `SONUÇ: Dairemiz kararının hüküm kısmındaki maddi hatanın DÜZELTİLMESİNE, yerine "${alinti}" ibarelerinin yazılmasına, 12.11.2026 gününde ${oylama} karar verildi.`,
      ].join("\n");
    const ALINTI = "temyiz isteminin REDDİNE, 26.02.2025 tarihinde oy çokluğuyla karar verildi.";
    expect(iskelet(metin(ALINTI, "oy birliğiyle")).metin).not.toContain("Karşı oy var");
    expect(iskelet(metin(ALINTI, "oy çokluğuyla")).metin).toContain("\nKarşı oy var");
    expect(iskelet(metin("temyiz isteminin REDDİNE", "Üye A.B.'nin karşı oyu ve oy çokluğuyla")).metin).toContain("\nKarşı oy var");
  });

  test("karşı oy: çoğunluğun sonucu yazılır, karşı oyun görüşü yazılmaz, 'Karşı oy var' imi düşer", () => {
    const metin = [
      "MAHKEMESİ : İş Mahkemesi",
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      "SONUÇ: Temyiz olunan kararın yukarıda yazılı sebepten ONANMASINA, 12.11.2026 gününde oyçokluğuyla karar verildi.",
      "K A R Ş I   O Y",
      `Çoğunluğun görüşüne katılmıyorum. ${DOLGU} Bu nedenlerle davanın reddine, hükmün BOZULMASINA karar verilmesi gerektiği düşüncesindeyim.`,
      "SONUÇ: Kararın BOZULMASINA karar verilmelidir.",
    ].join("\n");
    const s = iskelet(metin);
    expect(s.hukum).toBe("Temyiz olunan kararın yukarıda yazılı sebepten ONANMASINA");
    expect(s.metin).toContain("\nKarşı oy var");
    expect(s.metin).not.toContain("BOZULMASINA");
  });

  test("anlatıda aktarılan Özel Daire kararı ve direnme: yalnız Genel Kurulun sonucu", () => {
    const metin = [
      "Hukuk Genel Kurulu 2024/6946 E. , 2026/8666 K.",
      "MAHKEMESİ : Aile Mahkemesi",
      `Taraflar arasındaki davadan dolayı yapılan yargılama sonunda davanın kabulüne dair verilen kararın incelenmesi istenilmesi üzerine, Yargıtay Özel Dairesinin 03.02.2025 gün ve 2024/1 E., 2025/2 K. sayılı ilamı ile;`,
      '("... Mahkemece davanın reddi gerekirken yazılı şekilde kabulü usul ve yasaya aykırıdır. SONUÇ: Hükmün yukarıda açıklanan nedenle BOZULMASINA, 03.02.2025 gününde oybirliğiyle karar verildi. ...")',
      "gerekçesiyle bozularak dosya yerine geri çevrilmekle, yeniden yapılan yargılama sonunda, mahkemece önceki kararda direnilmiştir.",
      "HUKUK GENEL KURULU KARARI",
      `Hukuk Genel Kurulunca incelenerek gereği görüşüldü: ${DOLGU}`,
      "S O N U Ç : Davalı vekilinin temyiz itirazlarının reddi ile direnme kararının yukarıda açıklanan nedenlerle ONANMASINA, 12.11.2026 gününde oybirliği ile karar verildi.",
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/direnme kararının yukarıda açıklanan nedenlerle ONANMASINA$/);
    expect(hukum).not.toContain("BOZULMASINA");
  });

  test("metnin sonuna eklenmiş başka karar: künyedeki tarihi taşıyan kapanış seçilir", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      "SONUÇ: Karar düzeltme isteminin REDDİNE, 12.11.2026 gününde oybirliğiyle karar verildi.",
      "EK: Düzeltilmesi istenen ilam",
      `${DOLGU}SONUÇ: Hükmün BOZULMASINA, 05.01.2026 gününde oybirliğiyle karar verildi.`,
    ].join("\n");
    expect(iskelet(metin).hukum).toBe("Karar düzeltme isteminin REDDİNE");
  });

  test("temyiz sebepleri ve 'ilişkin' ile bağlanan niteleme hüküm değildir", () => {
    const metin = [
      "SUÇ : Hırsızlık",
      "HÜKÜM : Beraat",
      "Mahalli mahkemece verilen hüküm temyiz edilmekle dosya incelenerek gereği düşünüldü:",
      `${DOLGU}Cumhuriyet savcısının sanığın kastının bulunduğuna, suçun sabit olduğuna ve beraat kararının kanuna aykırı olduğuna ilişkin temyiz itirazları yerinde görülmemiş olduğundan reddiyle, hükmün istem gibi ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`,
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/reddiyle, hükmün istem gibi ONANMASINA$/);
    expect(hukum).not.toMatch(/^[^;]*olduğuna;/);
  });

  /** Danıştay biçimi: ikinci kalem alt mahkemenin hükmünü aktararak kararı onar ya da bozar. Özetin kalemlerini döndürür. */
  const danistayKalemleri = (kalem: string): string[] =>
    iskelet(
      [
        `Dosya incelendi, gereği görüşüldü: ${DOLGU}`,
        "KARAR SONUCU :",
        "Açıklanan nedenlerle;",
        `1. ${kalem},`,
        "2. Temyiz giderlerinin davalı idare üzerinde bırakılmasına, 12/11/2026 tarihinde oybirliğiyle karar verildi.",
      ].join("\n"),
    ).hukum!.split("; ");

  test.each([
    ["virgüllü dizi", "Davanın kısmen kabulüne, kısmen reddine ilişkin … İdare Mahkemesinin … tarih ve E:…, K:… sayılı kararının BOZULMASINA"],
    ["virgülsüz dizi", "Davanın kısmen kabulüne kısmen reddine ilişkin … İdare Mahkemesinin … tarih ve E:…, K:… sayılı kararının ONANMASINA"],
    ["'ve' ile bağlı istinaf hükmü", "Davalının istinaf başvurusunun kabulüne ve davanın reddine dair temyize konu … Bölge İdare Mahkemesi … Dairesinin kararının BOZULMASINA"],
    ["'iptale yönelik'", "Kısmen davanın reddine, kısmen iptale yönelik Danıştay Beşinci Dairesinin … tarih ve E:…, K:… sayılı kararının ONANMASINA"],
    ["'reddi yolundaki'", "Dava konusu işlemin iptaline, tazminat isteminin reddi yolundaki … İdare Mahkemesinin … tarih ve E:…, K:… sayılı kararının ONANMASINA"],
    ["iç içe niteleme", "Davanın ruhsat istemi yönünden reddine, yapı ruhsatı verilemeyeceğine ilişkin kısıtlamanın kaldırılması talebinin reddine ilişkin işlemin iptaline ilişkin … İdare Mahkemesi kararının BOZULMASINA"],
  ])("'ilişkin/yönelik/dair' bütün diziyi niteler, alt mahkemenin hükmü ayrı kalem olmaz: %s", (_ad, kalem) => {
    const kalemler = danistayKalemleri(kalem);
    expect(kalemler).toHaveLength(1);
    expect(kalemler[0]).toMatch(/(?:ONANMASINA|BOZULMASINA)$/);
  });

  test("'kabulü ile' bozulan kararın içindeyse kararın hükmü değildir; temyiz isteminin kabulü kararındır", () => {
    const uzun =
      "Mahkeme kararının davanın esasına yönelik kısmına karşı davacı tarafından yapılan istinaf başvurusunun kabulü ile anılan kararın kaldırılarak yukarıda özetlenen gerekçeyle dava konusu işlemin iptali yolundaki temyize konu … Bölge İdare Mahkemesi … İdari Dava Dairesinin … tarih ve E:…, K:… sayılı kararının BOZULMASINA";
    expect(uzun.length).toBeGreaterThan(300); // kısaltılan kalem: "istinaf başvurusunun kabulü ile … kararının BOZULMASINA" kabulü Danıştay'a yazardı
    const [kalem, ...baska] = danistayKalemleri(uzun);
    expect(baska).toEqual([]);
    expect(kalem).toMatch(/kararının BOZULMASINA$/);
    expect(kalem).not.toMatch(/kabulü ile …/);
    expect(danistayKalemleri("Davacının temyiz isteminin kabulü ile davanın reddi yolundaki … İdare Mahkemesi kararının BOZULMASINA")).toEqual(["Davacının temyiz isteminin kabulü ile davanın reddi yolundaki … İdare Mahkemesi kararının BOZULMASINA"]);
    expect(danistayKalemleri("Davalının istinaf başvurusunun kabulü ile davanın reddi yolundaki … İdare Mahkemesi kararının KALDIRILMASINA")).toEqual(["Davalının istinaf başvurusunun kabulü ile davanın reddi yolundaki … İdare Mahkemesi kararının KALDIRILMASINA"]);
  });

  test("aynı satırdaki kanun yolu istemi kararın kendi hükmüdür: niteleme dizisi onu yutmaz", () => {
    expect(danistayKalemleri("Davalının temyiz isteminin kabulüne, davanın kısmen kabulüne, kısmen reddine ilişkin … İdare Mahkemesinin kararının BOZULMASINA")).toEqual([
      "Davalının temyiz isteminin kabulüne",
      "davanın kısmen kabulüne, kısmen reddine ilişkin … İdare Mahkemesinin kararının BOZULMASINA",
    ]);
  });

  test.each([
    ["görüşü uzun", "Üye ...'ın yasak delil kullanıldığına ve iddianamede unsurları gösterilen fiil hakkında hüküm verilmesi zorunluluğuna aykırı davranılarak savunma hakkının önemli ölçüde kısıtlanmış bulunduğuna ilişkin karşı oyu ve oy çokluğuyla"],
    ["görüşü virgüllü", "Başkanvekili ...'ın mahkemenin yalnız koşulların oluştuğuna dair gerekçe yazmak zorunda olduğu, yeniden gerekçe yazmak zorunda olmadığına dair karşı oyu ile oy çokluğuyla"],
    ["unvansız", "... ve ...'ın vekâlet ücretine hükmedilmesi gerektiğine ilişkin karşı oyları ve oy çokluğuyla"],
  ])("kapanış cümlesinde aktarılan karşı oy özete girmez, yalnız im düşer: %s", (_ad, kayit) => {
    const s = iskelet(
      [
        "SUÇ : Silahlı terör örgütüne üye olma",
        `Mahalli mahkemece verilen hüküm temyiz edilmekle dosya incelenerek gereği düşünüldü: ${DOLGU}`,
        "KARAR",
        `Gerekçe bölümünde açıklanan nedenlerle, Tebliğname'ye uygun olarak, ${kayit} TEMYİZ İSTEMİNİN ESASTAN REDDİ İLE HÜKMÜN ONANMASINA, 12.11.2026 tarihinde karar verildi.`,
      ].join("\n"),
    );
    expect(s.hukum).toBe("Tebliğname'ye uygun olarak, TEMYİZ İSTEMİNİN ESASTAN REDDİ İLE HÜKMÜN ONANMASINA; …"); // atılan oyda hüküm fiili var
    expect(s.metin).toContain("\nKarşı oy var");
  });

  test("oylama kaydı atılırken hükmün konusu kalır", () => {
    expect(danistayKalemleri("Mahkeme kararının özel usulsüzlük cezalarına ilişkin kısmının …'in karşı oyu ile oyçokluğuyla ONANMASINA")).toEqual(["Mahkeme kararının özel usulsüzlük cezalarına ilişkin kısmının ONANMASINA"]);
    expect(danistayKalemleri("Davacının temyiz isteminin oybirliği ile REDDİNE")).toEqual(["Davacının temyiz isteminin REDDİNE"]);
  });

  test("iki ayrı oylama hükmün parçalarını ayırıyorsa kalır; özet o virgülden bölünmez", () => {
    const kalem = "Mahkeme kararının faizin başlangıcına ilişkin kısmının oyçokluğuyla, diğer kısımlarının ise oybirliğiyle ONANMASINA";
    expect(danistayKalemleri(kalem)).toEqual([kalem]);
    const uzun = "işten ayrılış bildirgelerinin yasal süresi içinde Kuruma verilmediği gerekçesiyle davacı şirket adına uygulanan idari para cezasının tahsiline ilişkin kısmının esasta oybirliğiyle, gerekçede oyçokluğuyla BOZULMASINA";
    expect(uzun.length).toBeGreaterThan(200); // tek hükmün hedef uzunluğu: soldan kırpılır
    expect(danistayKalemleri(uzun)[0]).toMatch(/^….*kısmının esasta oybirliğiyle, gerekçede oyçokluğuyla BOZULMASINA$/);
  });

  test("düzeltilerek onama: tırnak içindeki yeni hüküm fıkrası kararın sonucu sayılmaz", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      'SONUÇ: Hüküm fıkrasının üçüncü bendinin çıkarılarak yerine "davanın kısmen kabulüne, 500,00 TL\'nin davalıdan tahsiline" cümlesinin yazılmasına, hükmün düzeltilmiş bu şekli ile ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.',
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/düzeltilmiş bu şekli ile ONANMASINA; …$/); // im: cümlenin yazılmasına hükmü özette yok
    expect(hukum).not.toMatch(/tahsiline"?;|^davanın kısmen kabulüne/);
  });

  test("alt mahkeme hükmünün anlatımı ('… karar verilmiş') gövdeden sonuç diye alınmaz", () => {
    const metin = [
      "MAHKEMESİ : Kadastro Mahkemesi",
      "Taraflar arasındaki davanın yapılan duruşması sonunda kurulan hükmün Yargıtayca incelenmesi istenilmekle dosya incelendi, gereği düşünüldü:",
      `Mahkemece, davanın KABULÜNE ve dava konusu parselin davacı adına tapuya tesciline karar verilmiş, hüküm davalı tarafından temyiz edilmiştir. ${DOLGU}Yazılı gerekçeyle hüküm kurulması isabetsiz olup, temyiz itirazlarının kabulü ile hükmün BOZULMASINA 12/11/2026 günü oybirliği ile karar verildi.`,
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/hükmün BOZULMASINA$/);
    expect(hukum).not.toMatch(/KABULÜNE|tesciline/);
  });
});

describe("kapanış seçimi: hangi 'karar verildi' bu kararındır?", () => {
  /** İlk derece kararı: anlatıda aktarılan metin, kararın kendi hüküm bölümü ve "karar verildi" demeyen kendi kapanışı. */
  const ilkDerece = (aktarilan: string, hukum: string, kapanis: string, ...ardi: string[]): string =>
    [`Mahkememizde görülen davanın yapılan yargılaması sonunda gereği düşünüldü. ${DOLGU}`, aktarilan, DOLGU, "HÜKÜM: Yukarıda açıklanan nedenlerle;", hukum, kapanis, ...ardi].join("\n");
  const BAM_ILAMI =
    "Bölge Adliye Mahkemesinin ilamında “... HÜKÜM: 1-Davalının istinaf dilekçesinin kesinlik sınırı nedeniyle REDDİNE, dosya üzerinden yapılan inceleme sonunda kesin olmak üzere oybirliği ile karar verildi” denilmiştir.";
  const KENDI = "1-Davanın KABULÜ ile takibe yapılan itirazın İPTALİNE,";
  const ACIKCA = "Dair, davacı vekilinin yüzüne karşı kesin olmak üzere verilen karar açıkça okundu. 12/11/2026";

  test("künye tarihi hiçbir 'karar verildi' ile tutmuyorsa sonraki 'açıkça okundu' kapanışı seçilir", () => {
    expect(iskelet(ilkDerece(BAM_ILAMI, KENDI, ACIKCA)).hukum).toBe("Davanın KABULÜ ile takibe yapılan itirazın İPTALİNE");
    const onInceleme = "Ön inceleme aşamasında yapılacak işlem kalmadığından tahkikat aşamasına geçilmesine ve tahkikatın bu tutanak esas alınarak yürütülmesine oy birliği ile karar verildi. Duruşmaya devam olundu.";
    expect(iskelet(ilkDerece(onInceleme, "1-Davanın usulden REDDİNE,", "Dair, istinaf yolu açık olmak üzere verilen karar açıkça okunup usulen anlatıldı.")).hukum).toBe("Davanın usulden REDDİNE");
  });

  test("künye tarihi tutmuyor ve sonraki 'usulen anlatıldı' hüküm bölümüne bağlı değilse (duruşma tutanağı) tahmin yapılmaz", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      "SONUÇ: Hükmün BOZULMASINA, 11.11.2026 gününde oybirliğiyle karar verildi.",
      "Dosya incelenerek karar verilmek üzere duruşmanın 20.11.2026 günü saat 13:30'a bırakılmasına oybirliğiyle karar verilerek açıkça ve usulen anlatıldı.",
    ].join("\n");
    expect(iskelet(metin).hukum).toMatch(/birden çok karar var/);
  });

  test("kararın ardındaki TASHİH ŞERHİ kendi 'karar verildi'siyle kararın yerine geçmez", () => {
    const serh = ["TASHİH ŞERHİ", "Gerekçeli kararda miktarın sehven yanlış yazıldığı anlaşılmakla, hüküm kısmının düzeltilmesine ve işbu şerhin kararın eki sayılmasına karar verildi. 20/12/2026"];
    for (const tarih of ["12/11/2026", "21/11/2026"]) {
      // ikincisinde künye tarihi (12.11) hiçbir kapanışı göstermiyor
      expect(iskelet(ilkDerece("", KENDI, `Dair, istinaf yolu açık olmak üzere verilen karar açıkça okunup usulen anlatıldı. ${tarih}`, ...serh)).hukum, tarih).toBe("Davanın KABULÜ ile takibe yapılan itirazın İPTALİNE");
    }
  });

  /** Ardına başka bir dosyanın ilamı eklenmiş onama kararı. */
  const ekli = (tarih: string, ekFiil = "BOZULMASINA"): string =>
    [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, `SONUÇ: Hükmün ONANMASINA, ${tarih} oybirliğiyle karar verildi.`, "EK: Aynı yerin başka dosyasındaki ilam", DOLGU, `SONUÇ: Hükmün ${ekFiil}, 05.01.2026 gününde oybirliğiyle karar verildi.`].join("\n");
  const TARIHSIZ = Sonuc.parse({ ...YARGITAY, karar_tarihi: null });

  test.each(["12.11.2026 gününde", "12 Kasım 2026 gününde", "12 KASIM 2026 tarihinde", "12-11-2026 tarihinde"])("kapanış tarihi ay adıyla ya da tireyle de okunur: %s", (tarih) => {
    expect(iskelet(ekli(tarih)).hukum).toBe("Hükmün ONANMASINA");
  });

  test("tarih kapanışı ayırmıyor ve kapanışların sonuçları farklıysa susulur ve bu söylenir", () => {
    for (const s of [iskelet(ekli("12.11.2026 gününde"), TARIHSIZ), iskelet(ekli("11.11.2026 gününde")), iskelet(ekli("12.11.2026 gününde"), null)]) {
      expect(s.hukum).toBe("belgede sonuçları farklı birden çok karar var; full ya da extract okuyun");
      expect(s.metin).not.toMatch(/ONANMASINA|BOZULMASINA|Karşı oy var/);
    }
  });

  test("tarih kapanışı ayırmıyor ama sonuçlar aynı türdense özet yazılır, belgede birden çok karar olduğu söylenir", () => {
    for (const kunye of [TARIHSIZ, null]) {
      const s = iskelet(ekli("12.11.2026 gününde", "onanmasına"), kunye);
      expect(s.hukum).toBe("Hükmün onanmasına");
      expect(s.metin).toContain("\nBelgede birden çok karar var; özet sonuncusunundur");
    }
    expect(iskelet(ekli("12.11.2026 gününde", "onanmasına")).metin).not.toContain("birden çok karar"); // tarih ayırıyor
  });

  test("aynı kararın iki sözü tek kapanıştır: 'karar verildi. Açıkça okunup usulen anlatıldı', tefhim şerhi", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      "SONUÇ: Hükmün BOZULMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.",
      "12.11.2026 gününde verilen işbu karar Cumhuriyet savcısının huzurunda ve sanık müdafiinin yokluğunda açıkça ve usulen anlatıldı.",
    ].join("\n");
    for (const kunye of [YARGITAY, TARIHSIZ, null]) {
      expect(iskelet(metin, kunye).hukum).toBe("Hükmün BOZULMASINA");
      expect(iskelet(metin, kunye).metin).not.toContain("birden çok karar");
    }
  });

  test("künye tarihi yokken karşı oyun aktardığı 'karar verildi' çoğunluğun kapanışı değildir", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      "SONUÇ: Hükmün ONANMASINA, 12.11.2026 gününde oyçokluğuyla karar verildi.",
      "KARŞI OY",
      `${DOLGU}Nitekim Dairemizce aynı konuda hükmün BOZULMASINA, 05.01.2026 gününde oybirliğiyle karar verildi. Çoğunluğa katılmıyorum.`,
    ].join("\n");
    const s = iskelet(metin, TARIHSIZ);
    expect(s.hukum).toBe("Hükmün ONANMASINA");
    expect(s.metin).toContain("\nKarşı oy var");
    expect(s.metin).not.toContain("birden çok karar");
  });

  test("alıntıdan sonra kararın kendi hüküm bölümü başlıyor ama kapanışı yok (kesik metin): alıntılanan kapanışın sonucu yazılmaz", () => {
    const kesik = ilkDerece(BAM_ILAMI, KENDI, "2-Harcın davalıdan tahsiline,");
    for (const kunye of [YARGITAY, TARIHSIZ]) expect(iskelet(kesik, kunye).metin.split("\n")[1]).toBe(BULUNAMADI);
  });

  test("künye tarihini taşıyan 'açıkça okundu' kapanışı, aktarılan 'karar verildi'ye yeğlenir (hüküm başlığı olmasa da)", () => {
    const metin = [
      `Mahkememizde görülen davanın yapılan yargılaması sonunda gereği düşünüldü. ${DOLGU}`,
      "Bu davada daha önce verilen hükmün ONANMASINA, 05.01.2026 gününde oybirliğiyle karar verildi.",
      `${DOLGU}Yukarıda açıklanan nedenlerle davanın REDDİNE, istinaf yolu açık olmak üzere verilen karar açıkça okunup usulen anlatıldı. 12/11/2026`,
    ].join("\n");
    expect(iskelet(metin).hukum).toMatch(/davanın REDDİNE$/);
    expect(iskelet(metin, TARIHSIZ).hukum).toMatch(/birden çok karar var/);
  });

  test("metni 'oybirliğiyle' sözünde biten karar da kapanışlıdır; hükmünden önce kesilen değildir", () => {
    const kesik = `Dosya incelendi, gereği düşünüldü: ${DOLGU}\nSONUÇ: Hükmün BOZULMASINA, 12.11.2026 gününde oybirliğiyle`;
    for (const son of ["", " karar", " karar."]) expect(iskelet(kesik + son).hukum, son).toBe("Hükmün BOZULMASINA");
    expect(iskelet(kesik.slice(0, -"12.11.2026 gününde oybirliğiyle".length)).metin).toContain(BULUNAMADI);
  });

  test("ölçülenin çok üstünde 'karar verildi' taşıyan metinde seçim yapılmaz", () => {
    const metin = (n: number) => `Dosya incelendi, gereği düşünüldü: ${DOLGU}\nSONUÇ: Hükmün ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.\n${"Ara kararı ile bilirkişiye karar verildi.\n".repeat(n)}`;
    expect(iskelet(metin(300)).hukum).toBe("Hükmün ONANMASINA");
    expect(iskelet(metin(400)).metin).toContain(BULUNAMADI);
  });

  test("çok kapanışlı metinde iş sınırlıdır: karşılaştırılamayacak kadar çok kapanışta susulur", () => {
    const metin = `Dosya incelendi, gereği düşünüldü: ${DOLGU}\n${"SONUÇ: Hükmün ONANMASINA, 05.01.2026 gününde oybirliğiyle karar verildi.\n".repeat(40)}`;
    expect(iskelet(metin, TARIHSIZ).hukum).toMatch(/birden çok karar var/);
  });
});

describe("aktarılan metin kararın hükmü değildir", () => {
  const ONAMA = "yerinde görülmeyen temyiz itirazlarının reddi ile usul ve yasaya uygun olan hükmün ONANMASINA, aşağıda yazılı onama harcının temyiz edene yükletilmesine 12/11/2026 gününde oybirliği ile karar verildi.";
  const hukukKarari = (...govde: string[]): string => ["MAHKEMESİ : Asliye Hukuk Mahkemesi", "Taraflar arasındaki davada kurulan hükmün incelenmesi istenilmekle dosya incelendi, gereği düşünüldü:", "K A R A R", ...govde].join("\n");

  test("davacının talebi: '… TESCİLİNE İLİŞKİNDİR', '… İPTALİNE YÖNELİKTİR'", () => {
    for (const talep of ["TAŞINMAZIN TAPU KAYDININ İPTAL VE TESCİLİNE İLİŞKİNDİR", "ŞİKÂYETE KONU İŞLEMİN KALDIRILMASINA İLİŞKİNDİR", "İDARİ PARA CEZASININ KALDIRILMASINA YÖNELİKTİR"]) {
      const { hukum } = iskelet(hukukKarari(`Dava dilekçesindeki açıklamaya göre dava, ${talep}.`, `${DOLGU}İncelenen dosya kapsamına göre, ${ONAMA}`));
      expect(hukum, talep).toBe("İncelenen dosya kapsamına göre, yerinde görülmeyen temyiz itirazlarının reddi ile usul ve yasaya uygun olan hükmün ONANMASINA");
    }
  });

  test("gövdede büyük harfle aktarılan alt mahkeme hükmü: kanun yolu kararının sonucu yalnız onama/bozmadır", () => {
    for (const aktarilan of [
      "Mahkemece, davacının davasının REDDİNE; çekişmeli taşınmazın, tespit gibi tapuya tesciline karar verilmiş, hüküm davacı tarafından temyiz edilmiştir.",
      "Mahkemenin kararı şöyledir:\n1-Davanın KISMEN KABULÜNE,\n2-Taşınmazın davacı adına TESCİLİNE,\n3-Fazlaya ilişkin talebin REDDİNE,\nHükmü davalı temyiz etmiştir.",
    ]) {
      const { hukum } = iskelet(hukukKarari(aktarilan, `${DOLGU}İncelenen dosya kapsamına göre, ${ONAMA}`));
      expect(hukum).toBe("İncelenen dosya kapsamına göre, yerinde görülmeyen temyiz itirazlarının reddi ile usul ve yasaya uygun olan hükmün ONANMASINA");
    }
  });

  test("gövdedeki ara hükümler kararın kendisinindir: temyiz isteminin reddi, kamu davasının düşmesi, müsadere", () => {
    const metin = [
      "SUÇ : Kaçakçılık",
      "Yerel mahkemece verilen hükümler temyiz edilmekle dosya incelendi, gereği düşünüldü:",
      `1-Katılanın temyiz isteminin süre yönünden REDDİNE,\n2-${DOLGU}Sanık hakkındaki kamu davasının zamanaşımı nedeniyle DÜŞMESİNE, suça konu eşyanın MÜSADERESİNE,`,
      `3-${DOLGU}Diğer hükmün istem gibi BOZULMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`,
    ].join("\n");
    const { hukum } = iskelet(metin);
    for (const fiil of ["REDDİNE", "DÜŞMESİNE", "MÜSADERESİNE", "BOZULMASINA"]) expect(hukum).toContain(fiil);
  });

  test("ilk derecenin kendi esas hükmü aktarım sayılmaz: 'temyiz yolu açık olmak üzere' kanun yolu hükmü değildir", () => {
    const { hukum } = iskelet(
      hukukKarari(
        `${DOLGU}Açıklanan nedenlerle DAVANIN REDDİNE, yargılama giderlerinin davacı üzerinde bırakılmasına.`,
        "Bu kararın tebliğini izleyen otuz gün içinde temyiz yolu açık olmak üzere, artan posta ücretinin davacıya iadesine, 12/11/2026 tarihinde oybirliğiyle karar verildi.",
      ),
    );
    expect(hukum).toContain("DAVANIN REDDİNE");
  });

  test("istinaf: aktarılan ilk derece hükmü düşer, dairenin yeni esas hükmü kalır (kanun yolu hükmünden sonra gelir)", () => {
    const { hukum } = iskelet(
      hukukKarari(
        "Mahkemece alacağın zamanaşımına uğradığı gerekçesiyle;\n1-Davanın REDDİNE,\nkarar verilmiş olup davacı istinaf yoluna başvurmuştur.",
        `${DOLGU}1-Davacının istinaf başvurusunun KABULÜNE, mahkeme kararının KALDIRILMASINA.`,
        "2-Davanın KISMEN KABULÜNE.\n3-Artan avansın iadesine, 12/11/2026 tarihinde oybirliğiyle karar verildi.",
      ),
    );
    expect(hukum).toMatch(/istinaf başvurusunun KABULÜNE; mahkeme kararının KALDIRILMASINA; Davanın KISMEN KABULÜNE/);
    expect(hukum).not.toMatch(/Davanın REDDİNE/);
  });

  test("hukukî süreçte aktarılan önceki bozma: sonuç son 'GEREKÇE VE KARAR' başlığından sonra aranır", () => {
    const metin = [
      "SUÇ : Taksirle yaralama",
      "Kurulan hükmün temyizi üzerine dosya incelenerek gereği düşünüldü:",
      `I. HUKUKÎ SÜREÇ\n${DOLGU}\nDairemizin 02.03.2024 tarihli kararı ile kurulan hükmün isteme aykırı olarak BOZULMASINA,\nBozma üzerine yapılan yargılamada mahkûmiyet kararı verilmiştir.`,
      `II. TEMYİZ SEBEPLERİ\n${DOLGU}`,
      `III. GEREKÇE VE KARAR\n${DOLGU}`,
      "Temyiz sebepleri yerinde görülmediğinden, Tebliğname'ye uygun olarak, oy birliğiyle TEMYİZ İSTEMİNİN ESASTAN REDDİ İLE HÜKMÜN ONANMASINA,",
      "12.11.2026 tarihinde karar verildi.",
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/TEMYİZ İSTEMİNİN ESASTAN REDDİ İLE HÜKMÜN ONANMASINA$/);
    expect(hukum).not.toContain("BOZULMASINA");
  });

  test("gövdede tırnakla aktarılan önceki bozma ('… BOZULMASINA,\" gerekçesiyle') ve hatalı bulunan hüküm ('… MÜSADERESİNE,\" hükmedilmesi')", () => {
    for (const aktarilan of [
      'Dairemizin 02.03.2024 tarihli kararı ile "eksik inceleme ile karar verildiğinden HÜKMÜN BOZULMASINA," gerekçesiyle bozulması üzerine yeniden yargılama yapılmıştır.',
      "Eşyanın müsaderesine karar verilmesi gerekirken yazılı şekilde “...eşyanın katılan idare lehine MÜSADERESİNE,\" hükmedilmesi,",
    ]) {
      const { hukum } = iskelet(hukukKarari(aktarilan, `${DOLGU}İncelenen dosya kapsamına göre, ${ONAMA}`));
      expect(hukum).toBe("İncelenen dosya kapsamına göre, yerinde görülmeyen temyiz itirazlarının reddi ile usul ve yasaya uygun olan hükmün ONANMASINA");
    }
  });

  test.each([
    ["kısımlarının", 'hükümden "sanık hakkında açılan kamu davasının DAVANIN REDDİNE, istinaf başvurusunun ESASTAN KABULÜNE" kısımlarının çıkarılması suretiyle hükmün DÜZELTİLEREK ONANMASINA'],
    ["zincir: “A” ve “B” şeklindeki", 'kararın hüküm bölümündeki "Davacının istinaf başvurusunun ESASTAN REDDİNE," ve "davalının istinaf başvurusunun KABULÜNE;" şeklindeki ibarelerin çıkartılması suretiyle DÜZELTİLEREK ONANMASINA'],
    ["zincir: ''A'', üçüncü fıkrasına “B” ibaresinin", "hükmün ikinci fıkrasına ''sanığın 1 AY 15 GÜN HAPİS CEZASI İLE CEZALANDIRILMASINA'', üçüncü fıkrasına \"sanığın 27 GÜN HAPİS CEZASI İLE CEZALANDIRILMASINA\" ibaresinin yazılmasına, hükmün düzeltilmiş bu şekliyle ONANMASINA"],
  ])("hükümden çıkarılan ya da hükme yazılan tırnaklı metin: %s", (_ad, kalem) => {
    const { hukum } = iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nSONUÇ: Yukarıda açıklanan nedenlerle; ${kalem}, 12.11.2026 gününde oybirliğiyle karar verildi.`);
    expect(hukum).toMatch(/ONANMASINA(?:; …)?$/);
    expect(hukum!.split("; ").filter((x) => /(?:REDDİNE|KABULÜNE|CEZALANDIRILMASINA)["'”]*$/.test(x))).toEqual([]);
  });

  test("istinaf dairesinin tırnak içinde yazdığı YENİ hüküm alıntı değildir", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      'HÜKÜM: Yukarıda açıklanan nedenlerle; davalının istinaf başvurusunun kabulüne, Asliye Ticaret Mahkemesinin kararının KALDIRILMASINA, "Davanın reddine, harcın davacıdan tahsiline," 12.11.2026 tarihinde oy birliğiyle karar verildi.',
    ].join("\n");
    expect(iskelet(metin).hukum).toMatch(/KALDIRILMASINA; "?Davanın reddine$/);
  });
});

describe("kararın asıl hükmü sessizce düşmez", () => {
  const sonuc = (...kalem: string[]): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, "SONUÇ: Yukarıda açıklanan nedenlerle;", ...kalem].join("\n");
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";

  test("boşluğu düşmüş yazım: 'ONANMASINADavalı', 'OLDUĞUNAOYBİRLİĞİYLE'", () => {
    const { hukum } = iskelet(sonuc("Temyiz olunan kararın ONANMASINADavalı harçtan muaf olduğundan harç alınmasına yer olmadığına,", `dosyanın mahkemesine gönderilmesine,${KAPANIS}`));
    expect(hukum).toMatch(/^Temyiz olunan kararın ONANMASINA/);
    expect(iskelet(sonuc(`Mülkiyet hakkının İHLAL EDİLDİĞİNEOYBİRLİĞİYLE, ${KAPANIS}`)).hukum).toBe("Mülkiyet hakkının İHLAL EDİLDİĞİNE");
    expect(iskelet(sonuc(`temyiz isteminin reddine dair EK KARARINBOZULMASINA, ${KAPANIS}`)).hukum).toMatch(/EK KARARIN BOZULMASINA$/);
  });

  test("kaynakta eki eksik fiil: 'BOZULMASIN 12.11.2026 gününde'", () => {
    expect(iskelet(sonuc(`davalının temyiz itirazlarının kabulü ile hükmün BOZULMASIN ${KAPANIS}`)).hukum).toMatch(/kabulü ile hükmün BOZULMASIN$/);
  });

  test("duruşma isteminin reddi yan karardır; duruşmadaki savunmanın da anıldığı temyiz isteminin reddi asıl hükümdür", () => {
    const istem = iskelet(sonuc("Sanık müdafiinin duruşmalı inceleme isteminin yasal şartları oluşmadığından REDDİNE,", `hükmün BOZULMASINA, ${KAPANIS}`)).hukum;
    expect(istem).toBe("hükmün BOZULMASINA");
    const temyiz = iskelet(sonuc("sanık müdafiinin yerinde görülmeyen temyiz isteminin ve duruşmadaki sözlü savunmalarının 302/1. maddesi uyarınca ESASTAN REDDİNE,", `salıverilme talebinin reddine, ${KAPANIS}`)).hukum;
    expect(temyiz).toMatch(/temyiz isteminin ve duruşmadaki sözlü savunmalarının .*ESASTAN REDDİNE; salıverilme talebinin reddine$/);
  });

  test("'yer olmadığına': harç ve ücret yan karardır; idari para cezası ve tebliğnameye uygun karar asıl hükümdür", () => {
    expect(iskelet(sonuc("hükmün ONANMASINA,", `davacıdan harç alınmasına yer olmadığına, ${KAPANIS}`)).hukum).toBe("hükmün ONANMASINA");
    expect(iskelet(sonuc("karar düzeltme dilekçesinin REDDİNE,", `ret esasa ilişkin olmadığından para cezasının tayinine yer olmadığına, ${KAPANIS}`)).hukum).toBe("karar düzeltme dilekçesinin REDDİNE");
    expect(iskelet(sonuc("HÜKMÜN BOZULMASINA ve zamanaşımı nedeniyle", `İDARİ PARA CEZASI VERİLMESİNE YER OLMADIĞINA, ${KAPANIS}`)).hukum).toMatch(/BOZULMASINA ve zamanaşımı nedeniyle İDARİ PARA CEZASI VERİLMESİNE YER OLMADIĞINA$/);
    expect(iskelet(sonuc("temyiz isteği hakkında tebliğnameye aykırı olarak bir KARAR VERMEYE YER OLMADIĞINA, ve", `dosyanın mahkemesine GERİ GÖNDERİLMESİNE, ${KAPANIS}`)).hukum).toContain("KARAR VERMEYE YER OLMADIĞINA");
  });

  test("ihlal, hükümsüzlük, açılmamış sayılma: konusu harç, tebliğ ya da teminat sözü geçse de asıl hükümdür", () => {
    for (const kalem of [
      "Anayasa'nın 40. maddesinde teminat altına alınan etkili başvuru hakkının İHLAL EDİLDİĞİNE",
      "Savcının mütalaasının tebliğ edilmemesi nedeniyle Anayasa'nın 19. maddesinin İHLAL EDİLDİĞİNE",
      "Teminat mektubunun hükümsüzlüğünün TESPİTİNE",
      "Davanın Harçlar Kanunu'nun 30. maddesi gereğince AÇILMAMIŞ SAYILMASINA",
    ]) expect(iskelet(sonuc(`${kalem}, ${KAPANIS}`)).hukum, kalem).toBe(kalem);
    expect(iskelet(sonuc("Yargılama giderlerinin yeniden verilecek kararda karşılanması gerektiğine,", `hükmün BOZULMASINA, ${KAPANIS}`)).hukum).toBe("hükmün BOZULMASINA");
  });

  test("yan işlemler kalem değildir: gider bakiyesi, avukatlık parası, irat kaydı, arşiv; 'savunmalarına' ad, fiil değil", () => {
    const { hukum } = iskelet(
      sonuc(
        "1-Tarafların iddia ve savunmalarına, dayandıkları belgelere göre davanın KABULÜNE,",
        "2-Bakiyesinin davacı üzerinde bırakılmasına,",
        "3-550,00 TL duruşma avukatlık parasının davalıdan alınarak davacıya verilmesine,",
        "4-Eksik harcın davalıdan alınarak Hazineye irad kaydına,",
        `5-Dosyanın kontrolünden sonra istinaf incelemesine gönderilmesine veya arşive kaldırılmasına, ${KAPANIS}`,
      ),
    );
    expect(hukum).toMatch(/davanın KABULÜNE$/);
    expect(hukum).not.toMatch(/savunmalarına;|bırakılmasına|avukatlık|kaydına|arşiv/);
  });

  test("'bunun davacıdan tahsiline' neyin tahsil edildiğiyle birlikte okunur; vekâlet ücretiyse yazılmaz", () => {
    const ucret = "Davalı kendini vekille temsil ettirdiğinden lehine Asgari Ücret Tarifesi gereği 32.000,00-TL ücret takdirine, bunun davacıdan tahsili ile davalıya verilmesine";
    expect(iskelet(sonuc("1-Davacının davasının REDDİNE,", `2-${ucret}, ${KAPANIS}`)).hukum).toBe("Davacının davasının REDDİNE");
    expect(iskelet(sonuc("1-Davanın REDDİNE,", "2-Kötü niyet tazminatı talebinin reddine,", `3-Davalı vekille temsil edildiğinden 9.200,00 TL ücret takdiri ile bunun davacıdan tahsili ile davalıya verilmesine, ${KAPANIS}`)).hukum).toBe("Davanın REDDİNE; Kötü niyet tazminatı talebinin reddine");
    const tazminat = "5.000 TL manevi tazminatın takdirine, bunun davalıdan tahsili ile davacıya verilmesine";
    expect(iskelet(sonuc("1-Davanın KABULÜNE,", `2-${tazminat}, ${KAPANIS}`)).hukum).toBe(`Davanın KABULÜNE; ${tazminat}`);
  });

  test("'şimdilik yer olmadığına' tek başına kalem olmaz: neye yer olmadığı da okunur", () => {
    expect(iskelet(sonuc("hükmün BOZULMASINA,", `bozma nedenine göre öbür itirazların incelenmesine şimdilik yer olmadığına, ${KAPANIS}`)).hukum).toBe("hükmün BOZULMASINA; bozma nedenine göre öbür itirazların incelenmesine şimdilik yer olmadığına");
  });

  test("seyrek ya da yanlış yazılmış hüküm fiili de tanınır: 'EDİLDİGİNE', 'olmadına', 'NAKLİNE', 'REF'İNE', 'imhasına'; 'hüküm TESİSİNE' yalnız giriştir", () => {
    expect(iskelet(sonuc("Kişi hürriyeti ve güvenliği hakkının İHLAL EDİLDİGİNE,", `Başvurucuya net 12.000 TL manevi tazminat ÖDENMESİNE, ${KAPANIS}`), AYM).hukum).toBe("Kişi hürriyeti ve güvenliği hakkının İHLAL EDİLDİGİNE; Başvurucuya net 12.000 TL manevi tazminat ÖDENMESİNE");
    expect(iskelet(sonuc("hükmün BOZULMASINA,", `bozma sebebine göre öbür itirazların şimdilik incelenmesine yer olmadına, ${KAPANIS}`)).hukum).toBe("hükmün BOZULMASINA; bozma sebebine göre öbür itirazların şimdilik incelenmesine yer olmadına");
    expect(iskelet(sonuc("Başsavcılığın isteminin KABULÜNE,", `kamu davasının Örnek Ağır Ceza Mahkemesine NAKLİNE, ${KAPANIS}`)).hukum).toBe("Başsavcılığın isteminin KABULÜNE; kamu davasının Örnek Ağır Ceza Mahkemesine NAKLİNE");
    expect(iskelet(sonuc("Davanın KABULÜNE,", `davalının haksız rekabet eylemlerinin MEN'İNE ve REF'İNE, ${KAPANIS}`)).hukum).toBe("Davanın KABULÜNE; davalının haksız rekabet eylemlerinin MEN'İNE ve REF'İNE");
    expect(iskelet(sonuc("Davanın KABULÜNE,", `ihlal teşkil eden ambalajların el konularak imhasına, ${KAPANIS}`)).hukum).toBe("Davanın KABULÜNE; ihlal teşkil eden ambalajların el konularak imhasına");
    expect(iskelet(sonuc("Dosyanın Örnek Mahkemesinin dosyası ile BİRLEŞTİRİLMESNİNE,", `yargılamaya birleşen dosya üzerinden devamına, ${KAPANIS}`)).hukum).toBe("Dosyanın Örnek Mahkemesinin dosyası ile BİRLEŞTİRİLMESNİNE; yargılamaya birleşen dosya üzerinden devamına");
    expect(iskelet(sonuc("Mahkeme kararının KALDIRILMASINA,", `yeniden esas hakkında HÜKÜM TESİSİNE,2-a)Davanın KISMEN KABULÜNE, ${KAPANIS}`)).hukum).toBe("Mahkeme kararının KALDIRILMASINA; Davanın KISMEN KABULÜNE");
    expect(iskelet(sonuc("Davanın KABULÜNE,", `1 parsel yararına 2 parselden geçit hakkı TESİSİNE, ${KAPANIS}`)).hukum).toBe("Davanın KABULÜNE; 1 parsel yararına 2 parselden geçit hakkı TESİSİNE");
  });

  test("virgülü düşmüş kalem: 'REDDİNE karar kesinleştiğinde …' yeni kalemdir; 'REDDİNE karar verilmiş' anlatıdır", () => {
    for (const [kalem, beklenen] of [
      ["Davanın REDDİNE karar kesinleştiğinde teminatın davacıya iadesine, karşı davanın KABULÜNE", "Davanın REDDİNE; karşı davanın KABULÜNE"],
      ["Davanın KABULÜNE karar kesinleştikten sonra dosyanın arşive kaldırılmasına, karşı davanın REDDİNE", "Davanın KABULÜNE; karşı davanın REDDİNE"],
      ["hükmün BOZULMASINA karar düzeltme harcının istek hâlinde düzeltme isteyene iadesine", "hükmün BOZULMASINA"],
      ["alacağın davalıdan TAHSİLİNE karar tarihinden itibaren yasal faiz yürütülmesine", "alacağın davalıdan TAHSİLİNE; karar tarihinden itibaren yasal faiz yürütülmesine"],
    ] as const) {
      expect(iskelet(sonuc(`${kalem}, ${KAPANIS}`)).hukum, kalem).toBe(beklenen);
      const govdede = iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\n${kalem}, ${KAPANIS}`).hukum; // başlıksız kararda aradaki küçük harfli işlem kendi kalemi değildir
      for (const hukum of beklenen.split("; ")) expect(govdede, kalem).toContain(hukum);
    }
    const { hukum } = iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nAçıklanan nedenlerle asıl davanın reddine karar kesinleştiğinde teminatın iadesine, karşı davanın kabulüne ${KAPANIS}`);
    expect(hukum).toBe("asıl davanın reddine; karşı davanın kabulüne");
    expect(iskelet(sonuc(`Davanın REDDİNE karar verilmiş olup, hükmün ONANMASINA, ${KAPANIS}`)).hukum).not.toMatch(/^Davanın REDDİNE;/);
  });

  test("mahkemelerin '… karar verildi' derken kullandığı eski ve seyrek hüküm sözcükleri de kalemdir", () => {
    for (const kalem of [
      "Başvurunun KABUL EDİLEMEZLİĞİNE", "ipoteğin FEKKİNE", "yapının KAL'İNE", "müdahalenin men'i ile binanın KÂL’İNE", "adı geçenin GAİPLİĞİNE", "şirketin İNFİSAHINA", "senedin SAHTELİĞİNE",
      "itirazın HAKSIZLIĞINA", "sanığın HÜKÜMLÜLÜĞÜNE", "taşınmazın davacıya AİDİYETİNE", "tasarrufun TENKİSİNE", "tasfiyenin TATİLİNE", "takibin TALİKİNE", "icranın TEHİRİNE", "davanın REDİNE", "sanıkların BERAATLARINA",
      "zararın davalıdan TAZMİNİNE", "bedelin İSTİRDATINA", "karşı davanın TEFRİKİNE", "şirkete kayyım TAYİNİNE", "taşınmazın davacıya TAHSİSİNE", "kararın tapuya ŞERHİNE", "akdin aynen İFASINA", "yapının YIKIMINA",
    ]) expect(iskelet(sonuc("hükmün ORTADAN KALDIRILMASINA,", `${kalem}, ${KAPANIS}`)).hukum, kalem).toBe(`hükmün ORTADAN KALDIRILMASINA; ${kalem}`);
    // yan işlem ve ücret yazılmaz; anlatının parçasıysa önündeki hüküm de anlatıdır
    for (const yan of ["yargılama giderinin davalıya TAHMİLİNE", "sair işlemlerin mahallinde ifasına", "duruşma yapılmadığından vekâlet ücreti TAYİNİNE YER OLMADIĞINA"]) expect(iskelet(sonuc("Davanın KABULÜNE,", `${yan}, karşı davanın REDDİNE, ${KAPANIS}`)).hukum, yan).toBe("Davanın KABULÜNE; karşı davanın REDDİNE");
    expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nMahkemece davanın KABULÜNE ve ipoteğin FEKKİNE karar verilmiştir.\nTemyiz olunan hükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Temyiz olunan hükmün BOZULMASINA");
  });

  test("ara başlıkta aktarılan alt mahkeme hükmü ('… Yer Olmadığına, … Geçirilmesine Dair Hükme Yönelik İtiraz') kalem değildir", () => {
    const { hukum } = iskelet(sonuc("Katılanın Temyiz İstemleri ile Sanık Müdafiin İdari Para Cezası Verilmesine Yer Olmadığına, Mülkiyetin Kamuya Geçirilmesine Dair Hükme Yönelik İtiraz Talebi Yönünden;", `TEMYİZ İSTEMLERİNİN ESASTAN REDDİ İLE HÜKÜMLERİN ONANMASINA, ${KAPANIS}`));
    expect(hukum).toMatch(/ESASTAN REDDİ İLE HÜKÜMLERİN ONANMASINA$/);
    expect(hukum).not.toMatch(/Yer Olmadığına;|Geçirilmesine;/);
  });
});

describe("eksik özet bunu söyler: yazılmayan kendi hükmü varsa sona '; …' gelir", () => {
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";
  const sonuc = (...kalem: string[]): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, "SONUÇ: Yukarıda açıklanan nedenlerle;", ...kalem].join("\n");

  test("kalem süzgecinde düşen eda hükmü imlenir; harç, gider ve dosya işlemi imlenmez", () => {
    expect(iskelet(sonuc("hükmün BOZULMASINA,", `yeniden kurulacak hükümde sanığın kazanılmış hakkının gözetilmesine, ${KAPANIS}`)).hukum).toBe("hükmün BOZULMASINA; …");
    expect(iskelet(sonuc("hükmün ONANMASINA,", `peşin alınan harcın yatırana geri verilmesine, ${KAPANIS}`)).hukum).toBe("hükmün ONANMASINA");
    expect(iskelet(sonuc("hükmün ONANMASINA,", `dosyanın mahkemesine gönderilmesine, ${KAPANIS}`)).hukum).not.toContain("…");
  });

  test("dosyanın gönderildiği yer yazılır; avans, harç, posta ücreti iadesi ve kararın tebliğe gönderilmesi yazılmaz", () => {
    expect(iskelet(sonuc("hükmün ONANMASINA,", `dosyanın mahkemesine gönderilmesine, ${KAPANIS}`)).hukum).toBe("hükmün ONANMASINA; dosyanın mahkemesine gönderilmesine");
    for (const yan of [
      "artan posta ücretinin istemi hâlinde davacıya iadesine",
      "yatırılan gider avansı bakiyesi varsa karar kesin olmakla istinaf edene ilk derece mahkemesince iadesine",
      "peşin alınan harcın davalı Örnek İnş. San. ve Tic. Ltd. Şti.'ne iadesine",
      "kararın ilk derece mahkemesince taraflara tebliğe gönderilmesine",
      "kararın bir örneğinin Bölge Adliye Mahkemesine gönderilmesine",
    ]) expect(iskelet(sonuc("hükmün ONANMASINA,", `${yan}, ${KAPANIS}`)).hukum, yan).toBe("hükmün ONANMASINA");
    expect(iskelet(sonuc("davanın KABULÜNE,", `ayıplı aracın davalıya iadesine, ${KAPANIS}`)).hukum).toBe("davanın KABULÜNE; ayıplı aracın davalıya iadesine");
    expect(iskelet(sonuc(`tebligat eksikliğinin giderilmesi için mahkemesine GERİ ÇEVRİLMESİNE, ${KAPANIS}`)).hukum).toMatch(/GERİ ÇEVRİLMESİNE$/);
  });

  test("'KABULÜ ile' diye yarım kalan özet imlenir; ardındaki kalem yazılmışsa imlenmez", () => {
    expect(iskelet(sonuc("1-Davanın KISMEN KABULÜ ile 5.000,00 TL'nin davalıdan alınarak davacıya verilmesi,", `2-Karar harcının davalıdan tahsiline, ${KAPANIS}`)).hukum).toBe("Davanın KISMEN KABULÜ ile; …");
    expect(iskelet(sonuc(`1-Davanın KISMEN KABULÜ ile 5.000,00 TL'nin davalıdan alınarak davacıya verilmesine, ${KAPANIS}`)).hukum).toMatch(/KISMEN KABULÜ ile 5\.000,00 TL'nin davalıdan alınarak davacıya verilmesine$/);
  });

  test("sığmayan döküm: im bir kez konur ve 300 karakterin içindedir", () => {
    const fiiller = ["ONANMASINA", "BOZULMASINA", "KALDIRILMASINA", "DÜŞMESİNE", "İPTALİNE", "TESPİTİNE", "TESCİLİNE", "TERKİNİNE", "FESHİNE", "İFLASINA", "TAHLİYESİNE", "MÜSADERESİNE", "TENFİZİNE", "BUTLANINA"];
    const { hukum } = iskelet(sonuc(...fiiller.map((f, i) => `${i + 1}- ${"uzun bir konuya ilişkin ".repeat(3)}${i + 1}. istemin ${f},`), "15- kazanılmış hakkın gözetilmesine,", KAPANIS));
    expect(hukum).toMatch(/[^…]; …$/);
    expect(hukum!.length).toBeLessThanOrEqual(HUKUM_OZETI_KARAKTER);
  });

  test("tam 300 karaktere dayanan özette im için yer ayrılır", () => {
    for (let n = 90; n <= 130; n += 5) {
      const { hukum } = iskelet(sonuc(`1- ${"a".repeat(n)} itirazlarının REDDİNE,`, `2- ${"b".repeat(n)} hükmün BOZULMASINA,`, `kazanılmış hakkın gözetilmesine, ${KAPANIS}`));
      expect(hukum, String(n)).toMatch(/BOZULMASINA; …$/);
    }
  });

  test("sonuç bölümünden önce verilen kısmi hüküm imlenir", () => {
    const govde = (kismi: string): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, kismi, `2- Öbür temyize gelince; ${DOLGU}`, `SONUÇ: Yukarıda açıklanan nedenlerle hükmün BOZULMASINA, ${KAPANIS}`].join("\n");
    for (const kismi of [
      "1- Süresinden sonra verilen temyiz dilekçesinin REDDİNE,",
      "1- Bu parsele yönelik temyiz itirazlarının reddi ile hükmün ONANMASINA,",
      "1- İtirazın merciince incelenmesi için dosyanın incelenmeksizin mahalline İADESİNE,",
      "1- Davalıların bütün temyiz itirazlarının reddine,",
      "1- Vazgeçme nedeniyle temyiz isteminin incelenmesine yer olmadığına,",
      "İhbar olunanın hakkında hüküm kurulmadığından temyiz isteminin 432. madde uyarınca REDDİNE,\nDavalının Temyizi Yönünden:",
      // ara başlık uzun ve kısaltmalı olabilir
      "Vergi dairesinin talepleri yönünden dosyanın tebliğnameye uygun olarak İNCELENMEKSİZİN İADESİNE,\nKatılan ... vekilinin resmî belgede sahtecilik suçundan kurulan beraat hükmüne yönelik temyiz taleplerinin incelenmesinde;",
      // temyiz harcının iadesine ancak temyiz mercii karar verir: önündeki ret kararın kendisinindir
      "1- Davacı vekilinin temyiz talebinin feragat nedeniyle reddine; peşin alınan temyiz harcının istek hâlinde temyiz eden davacıya iadesine,\n2- Delillerin takdirinde bir isabetsizlik görülmemesine göre öbür itirazlar yerinde değildir.",
      "A- Miktar kesinlik sınırında kaldığından davalı vekilinin temyiz isteminin geçici 3. maddesi uyarınca REDDİNE, nispi temyiz harcının istek hâlinde ilgiliye geri verilmesine karar verilmiştir.\nB- Davacının temyizine gelince;",
      "1- Açıklanan nedenle birleşen davaya ilişkin hükmün davalı yararına bozulmasına, peşin alınan temyiz harcının istek hâlinde davalıya iadesine,\n2- Asıl davaya yönelik itirazlara gelince;",
    ]) expect(iskelet(govde(kismi)).hukum, kismi).toBe("hükmün BOZULMASINA; …");
  });

  test("başlıksız kararda kanun yolu hükmüyle aynı cümledeki esas hükmü imlenir; önceki cümlede aktarılan alt mahkeme hükmü imlenmez", () => {
    const govde = (hukum: string): string => `Dosya incelendi, gereği düşünüldü: ${DOLGU}\n${hukum}, ${KAPANIS}`;
    for (const hukum of ["Karşı davanın REDDİNE, asıl davaya ilişkin hükmün BOZULMASINA", "Davanın KABULÜNE ve birleşen davaya ilişkin kararın ONANMASINA", "Birleşen davanın KABULÜNE, kararın düzeltilerek ONANMASINA"])
      expect(iskelet(govde(hukum)).hukum, hukum).toMatch(/(?:BOZULMASINA|ONANMASINA); …$/);
    expect(iskelet(govde("Mahkemece davanın REDDİNE, karşı davanın KABULÜNE karar verilmiştir. Temyiz olunan hükmün BOZULMASINA")).hukum).toBe("Temyiz olunan hükmün BOZULMASINA");
    expect(iskelet(govde("Mahkemece:\nDavanın REDDİNE,\nkarar verilmiş, hüküm temyiz edilmiştir. Temyiz olunan hükmün BOZULMASINA")).hukum).toBe("Temyiz olunan hükmün BOZULMASINA");
  });

  test("esasa geçmeden kaldırılan ek karar, tavzih ya da önceki bozma imlenir; başka mahkemenin kaldırması ve duruşma kararı imlenmez", () => {
    const govdeli = (ara: string): string => `Dosya incelendi, gereği düşünüldü: ${DOLGU}\n${ara}\n${DOLGU}\nTemyiz itirazlarının reddiyle usul ve yasaya uygun olan hükmün ONANMASINA, ${KAPANIS}`;
    const bolumlu = (ara: string): string => `Dosya incelendi, gereği düşünüldü: ${DOLGU}\n${ara}\n${DOLGU}\nSONUÇ: Yukarıda açıklanan nedenlerle hükmün ONANMASINA, ${KAPANIS}`;
    for (const ara of [
      "Tavzihle hükme ekleme yapılamayacağından 10.04.2026 tarihli tavzih kararının ortadan kaldırılmasına karar verilip işin esasının incelenmesine geçildi.",
      "Temyiz süresinde olduğundan temyiz isteminin reddine dair 28.03.2026 tarihli ek kararın oy birliğiyle kaldırılmasına karar verildi. Temyiz incelemesine geçildi.",
      "Mahkemenin yetkisi olmaksızın verdiği adli yardım kararının kaldırılmasına, koşulları oluştuğundan davalının adli yardım talebinin kabulüne karar verilip, işin esasının incelenmesine geçildi.",
      "Dairemizin 13.06.2026 tarihli bozma kararının maddi hataya dayandığı anlaşıldığından ortadan kaldırılmasına karar verildi, dosya yeniden ele alınıp incelendi.",
      "Kararın düzeltilmesi isteminin kabulüne ve Dairemizin 26/03/2026 tarihli kararının kaldırılmasına karar verildikten sonra temyiz istemi yeniden incelenerek gereği görüşüldü.",
    ]) for (const metin of [govdeli(ara), bolumlu(ara)]) expect(iskelet(metin).hukum, ara).toMatch(/ONANMASINA; …$/);
    for (const ara of [
      "Bölge adliye mahkemesince ilk derece kararının kaldırılmasına karar verilerek işin esasına geçilmiş ve davanın reddine karar verilmiştir.",
      "Duruşma isteğinin değerden reddine karar verilip işin esasının incelenmesine geçildi.",
      "Mahkemece tedbirin kaldırılmasına karar verilmiştir. Dosya incelendi.",
    ]) for (const metin of [govdeli(ara), bolumlu(ara)]) expect(iskelet(metin).hukum, ara).toMatch(/ONANMASINA$/);
  });

  test("gövdede aktarılan hüküm imlenmez: anlatı, talep, alıntı, duruşma isteminin reddi, tutar", () => {
    const govde = (anlati: string): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, anlati, `2- Öbür temyize gelince; ${DOLGU}`, `SONUÇ: Yukarıda açıklanan nedenlerle hükmün BOZULMASINA, ${KAPANIS}`].join("\n");
    for (const anlati of [
      "1- Mahkemece davanın REDDİNE karar verilmiştir.",
      "1- İlk derece mahkemesince davanın kabulüne,",
      "1- Tebliğnamede \"yerinde görülmeyen temyiz itirazlarının reddiyle hükmün ONANMASI, \" yönünde görüş bildirilmiştir.",
      "1- Önceki kararda \"temyiz itirazlarının reddiyle hükmün ONANMASINA\", (karar verilmiştir).",
      "1- Temyiz incelemesinin duruşmalı yapılması isteminin 299. madde gereğince REDDİNE,",
      "1- Bölge adliye mahkemesince kurulan hükme yönelik istinaf başvurularının esastan reddine,",
      "1- Mahkemece itirazın iptaliyle fazlaya ilişkin talebin REDDİNE, 1.111.558,80 TL asıl alacağa faiz yürütülmüştür.",
      "1- Mahkemece davanın reddine, peşin alınan karar harcının istek hâlinde davacıya iadesine karar verilmiştir.\n2- Temyiz itirazlarına gelince;",
      "1- Önceki kararda temyiz isteminin reddine, temyiz harcının davacıya iadesine karar verilmiş, dosya mahkemesine gönderilmiştir.",
      "1- Eksiğin tamamlanması için dosyanın mahkemesine gönderilmesine, fazla yatırılan temyiz harcının istek hâlinde davacıya iadesine,\n2- Dosya tamamlandıktan sonra yapılan incelemede;",
    ]) expect(iskelet(govde(anlati)).hukum, anlati).toBe("hükmün BOZULMASINA");
  });

  test("Anayasa Mahkemesi: ilk incelemede verilen yetkisizlik nedeniyle ret imlenir", () => {
    const { hukum } = iskelet(
      [
        `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
        "III- İLK İNCELEME",
        "A- 5. maddeye ilişkin başvurunun Mahkemenin yetkisizliği nedeniyle REDDİNE,",
        "B- 6. maddenin esasının incelenmesine OYBİRLİĞİYLE karar verilmiştir.",
        DOLGU,
        "VI- SONUÇ",
        "Kanun’un 6. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE, 26.5.2016 gününde OYBİRLİĞİYLE karar verildi.",
      ].join("\n"),
      AYM,
    );
    expect(hukum).toMatch(/aykırı olmadığına ve itirazın REDDİNE; …$/);
  });

  test("Anayasa Mahkemesi: iptal hükmünün yürürlüğe gireceği tarih de asıl hükümdür", () => {
    const { hukum } = iskelet(
      sonuc(
        "A- 247. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,",
        "B- İPTAL HÜKMÜNÜN, KARARIN RESMÎ GAZETE’DE YAYIMLANMASINDAN BAŞLAYARAK DOKUZ AY SONRA YÜRÜRLÜĞE GİRMESİNE,",
        "C- 248. maddesinin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE,",
        KAPANIS,
      ),
      AYM,
    );
    expect(hukum).toMatch(/İPTALİNE; .*DOKUZ AY SONRA YÜRÜRLÜĞE GİRMESİNE; .*REDDİNE$/);
  });
});

describe("dosya işlemi sonucun parçasıysa sessizce düşmez", () => {
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";
  const GOVDE = `Dosya incelendi, gereği düşünüldü: ${DOLGU}`;
  const sonuc = (...kalem: string[]): string => [GOVDE, "SONUÇ: Yukarıda açıklanan nedenlerle;", ...kalem].join("\n");
  const UZUN = "bilirkişi raporunun ve tanık beyanlarının birlikte değerlendirilmesinde bir isabetsizlik bulunmadığından yerinde görülmeyen bütün temyiz itirazlarının reddi ile usul ve yasaya uygun hükmün ONANMASINA";

  test("dosyanın geri çevrilmesi kararın kendi sonucudur: ona bağlı 'incelenmesine yer olmadığına' tek başına kalmaz", () => {
    expect(iskelet(sonuc("1-Eksikliğin giderilmesi için HMK'nin 352. maddesi gereğince ve yukarıda ayrıntısıyla açıklandığı üzere tamamlama harcının yatırtılmasından sonra dosyanın mahkemesine GERİ ÇEVRİLMESİNE,", `2-Geri çevirme sebebine göre istinaf başvurusunun bu aşamada incelenmesine yer olmadığına, ${KAPANIS}`)).hukum).toMatch(/GERİ ÇEVRİLMESİNE; Geri çevirme sebebine göre istinaf başvurusunun bu aşamada incelenmesine yer olmadığına$/);
    expect(iskelet(sonuc("1. davacının temyiz itirazının kabulü ile mahkemenin 15.03.2026 tarihli EK KARARININ KALDIRILMASINA,", `2. (2) numaralı bentte açıklanan sebeplerle, belirtilen işlemlerin yerine getirilmesi için dosyanın mahkemesine GERİ ÇEVRİLMESİNE, ${KAPANIS}`)).hukum).toMatch(/EK KARARININ KALDIRILMASINA; .*GERİ ÇEVRİLMESİNE$/);
  });

  test("incelemenin kalanı başka daireye ya da kurula bırakılmışsa yazılır, yer yoksa imlenir; basmakalıp gönderme imlenmez", () => {
    expect(iskelet(sonuc("1- Davalının temyiz isteminin ısrar hükmü yönünden REDDİNE,", `2- Vergi Mahkemesinin kararının, dava konusu işlemlerin iptaline ilişkin hüküm fıkrası temyizen incelenmek üzere dosyanın Danıştay Dördüncü Dairesine GÖNDERİLMESİNE, ${KAPANIS}`)).hukum).toMatch(/ısrar hükmü yönünden REDDİNE; .*temyizen incelenmek üzere dosyanın Danıştay Dördüncü Dairesine GÖNDERİLMESİNE$/);
    for (const kalan of [
      "davalının öbür temyiz itirazlarının incelenmesi için dosyanın 3. Hukuk Dairesine GÖNDERİLMESİNE",
      "diğer temyiz itirazlarına ilişkin olarak inceleme yapılmak üzere dosyanın Yargıtay 11. Hukuk Dairesine GÖNDERİLMESİNE",
      "dosyanın, esasının incelenmesi için Yargıtay 9. Ceza Dairesine gönderilmek üzere Yargıtay Cumhuriyet Başsavcılığına TEVDİİNE",
      "bozma kararı ile ilgili itirazı incelemek üzere dosyanın Yargıtay Ceza Genel Kuruluna GÖNDERİLMESİNE",
      "itiraz konusunda karar verilmek üzere dosyanın Yargıtay Ceza Genel Kuruluna GÖNDERİLMESİNE",
      "öbür sanığın isteminin istinaf olarak kabulüyle, esası incelenmeyen dosyanın görevli Bölge Adliye Mahkemesine GÖNDERİLMESİNE",
      "öbür istemle ilgili olarak yukarıda 2. bentte gösterilen sebeple gereği yapılmak üzere dosyanın mahalline İADESİNE",
    ]) expect(iskelet(sonuc(`${UZUN},`, `${kalan}, ${KAPANIS}`)).hukum, kalan).toMatch(/ONANMASINA; …$/);
    for (const basmakalip of ["dosyanın kararı veren mahkemeye GÖNDERİLMESİNE", "yeniden incelenmek ve hüküm verilmek üzere dosyanın mahkemesine GÖNDERİLMESİNE", "dosyanın görevli daireye GÖNDERİLMESİNE"])
      expect(iskelet(sonuc(`1- ${UZUN},`, `2- ${basmakalip},`, `3- aşağıda yazılı harcın temyiz edenden alınmasına, ${KAPANIS}`)).hukum, basmakalip).toMatch(/ONANMASINA$/);
  });

  test("gövdede bölümün hükmü dosyanın gönderilmesiyse ('A) … merciine GÖNDERİLMESİNE,⏎B) …') yazılır ya da imlenir", () => {
    const govde = (kalem: string, son: string): string => `${GOVDE}\n${kalem}\n${son}`;
    const ilk = "A) Sanığın temyiz istemiyle ilgili olarak itirazın değerlendirilmiş olması karşısında, Dairemizce karar verilmesine yer olmadığına, dosyanın ilgili merciine GÖNDERİLMESİNE,";
    expect(iskelet(govde(ilk, `B) Katılanın temyiz isteminin süresinden sonra yapıldığından 317. madde uyarınca REDDİNE, ${KAPANIS}`)).hukum).toMatch(/karar verilmesine yer olmadığına, dosyanın ilgili merciine GÖNDERİLMESİNE; .*317\. madde uyarınca REDDİNE$/);
    expect(iskelet(govde(ilk, `B) Öbür hükme gelince; ${UZUN}, ${KAPANIS}`)).hukum).toMatch(/ONANMASINA; …$/);
    expect(iskelet(govde("1- Koşulları bulunmadığından duruşmalı inceleme isteminin 318. madde uyarınca REDDİNE,", `2- Öbür hükme gelince; ${UZUN}, ${KAPANIS}`)).hukum).toMatch(/ONANMASINA$/);
  });

  test("eşyanın ya da aracın iadesi edadır: müsaderenin yanında imlenir, asıl istemse yazılır; yatırılan paranın iadesi yandır", () => {
    const iade = "suçta kullanılan nakil aracının trafik kaydındaki şerh kaldırılmak suretiyle sahibine İADESİNE";
    const ceza = ["hükmün BOZULMASINA,", "kaçak eşyanın 5607 sayılı Kanun'un 13. maddesi delaletiyle 5237 sayılı Kanun'un 54. maddesinin dördüncü fıkrası uyarınca MÜSADERESİNE,"];
    expect(iskelet(sonuc(...ceza, `${iade}, ${KAPANIS}`)).hukum).toMatch(/^hükmün BOZULMASINA; .*MÜSADERESİNE; …$/);
    expect(iskelet(sonuc("hükmün BOZULMASINA,", `${iade}, ${KAPANIS}`)).hukum).toBe(`hükmün BOZULMASINA; ${iade}`);
    expect(iskelet(sonuc("1-Davanın KABULÜ ile dava konusu araca el atmanın önlenmesine,", "2-Aracın davalı tarafından davacı şirkete İADESİNE,", "3-Ecrimisil bedeli olan 2.503.122,00 TL'nin 29/08/2026 tarihinden itibaren işleyecek yasal faizi ile birlikte davalıdan alınarak davacıya VERİLMESİNE,", KAPANIS)).hukum).toContain("Aracın davalı tarafından davacı şirkete İADESİNE");
    for (const yan of ["Davacı tarafça verilen teminatın HMK'nun 392/2. maddesi gereğince hükmün kesinleşmesinden yahut ihtiyati tedbirin kaldırılmasından itibaren bir ay içinde dava açılmaması hâlinde davacı tarafa iadesine", "talep eden davacılar tarafından yatırılan 427,60 TL'nin talep hâlinde davacılara iadesine"])
      expect(iskelet(sonuc("Davanın KABULÜNE,", `${yan}, ${KAPANIS}`)).hukum, yan).toBe("Davanın KABULÜNE");
  });

  test("ihlal kararında yeniden yargılama ve tedbirin sonlandırılması yazılır; ihlalin konusu bunun için kısalmaz", () => {
    const ihlal = "Anayasa'nın 35. maddesinde güvence altına alınan mülkiyet hakkının İHLAL EDİLDİĞİNE";
    const yeniden = (yer: string): string => `Kararın bir örneğinin mülkiyet hakkının ihlalinin sonuçlarının ortadan kaldırılması için yeniden yargılama yapılmak üzere ${yer} GÖNDERİLMESİNE`;
    const kisa = "Kararın bir örneğinin yeniden yargılama yapılmak üzere Örnek 1. İş Mahkemesine GÖNDERİLMESİNE";
    const aym = (...kalem: string[]): string | undefined => iskelet(sonuc(...kalem, `Kararın bir örneğinin Adalet Bakanlığına GÖNDERİLMESİNE, ${KAPANIS}`), AYM).hukum;
    expect(aym(`${ihlal},`, `${kisa},`)).toBe(`${ihlal}; ${kisa}`);
    expect(aym(`${ihlal},`, `${yeniden("Örnek 14. İdare Mahkemesine (E.2026/2478, K.2026/1147)")},`)).toBe(`${ihlal}; ${yeniden("Örnek 14. İdare Mahkemesine (E.2026/2478, K.2026/1147)")}`);
    const kabul = "Mülkiyet hakkının ihlal edildiğine ilişkin iddianın KABUL EDİLEBİLİR OLDUĞUNA";
    expect(aym(`${kabul},`, `${ihlal},`, `${yeniden("Örnek 14. İdare Mahkemesine (E.2026/2478)")},`)).toBe(`${kabul}; ${ihlal}; …yeniden yargılama yapılmak üzere Örnek 14. İdare Mahkemesine (E.2026/2478) GÖNDERİLMESİNE`);
    const odeme = "Başvurucuya net 20.000 TL manevi tazminat ÖDENMESİNE";
    expect(aym(`${kabul},`, `${ihlal},`, `${yeniden("Örnek 14. İdare Mahkemesine (E.2026/2478, K.2026/1147)")},`, `${odeme},`)).toBe(
      `${ihlal}; …yeniden yargılama yapılmak üzere Örnek 14. İdare Mahkemesine (E.2026/2478, K.2026/1147) GÖNDERİLMESİNE; ${odeme}; …`,
    );
    expect(aym(`${kabul},`, "Başvurunun süre aşımı nedeniyle REDDİNE,", "Sınır dışı etme işlemine ilişkin tedbir kararının SONLANDIRILMASINA,")).toMatch(/REDDİNE; Sınır dışı etme işlemine ilişkin tedbir kararının SONLANDIRILMASINA$/);
  });

  describe("sığmıyorsa yeniden görülmek üzere gönderme için yer ayrılır: ihlalin giderimi '…'in ardında kalmaz", () => {
    const aym = (...kalem: string[]): string => iskelet(sonuc(...kalem, `Kararın bir örneğinin Adalet Bakanlığına GÖNDERİLMESİNE, ${KAPANIS}`), AYM).hukum!;
    const edilemez = (konu: string): string => `${konu} ihlal edildiğine ilişkin iddianın açıkça dayanaktan yoksun olması nedeniyle KABUL EDİLEMEZ OLDUĞUNA,`;
    const kabul = (konu: string): string => `${konu} ihlal edildiğine ilişkin iddianın KABUL EDİLEBİLİR OLDUĞUNA,`;
    const ihlal = (konu: string): string => `Anayasa'nın 36. maddesinde güvence altına alınan ${konu} İHLAL EDİLDİĞİNE,`;
    const yeniden = (yer: string, is = "yargılama"): string => `Kararın bir örneğinin ihlalin sonuçlarının ortadan kaldırılması için yeniden ${is} yapılmak üzere ${yer} GÖNDERİLMESİNE,`;
    const RED = "Başvurucunun tazminata ilişkin taleplerinin REDDİNE,";

    test("kabul edilebilirlik yazılmaz (ihlal onu içerir), öbür kalemler kısalır, eksik imi kalır", () => {
      const hukum = aym(edilemez("Makul sürede yargılanma hakkının"), kabul("Gerekçeli karar hakkının"), ihlal("gerekçeli karar hakkının"), yeniden("Örnek 2. İdare Mahkemesine"), RED);
      expect(hukum).toMatch(/KABUL EDİLEMEZ OLDUĞUNA; .*gerekçeli karar hakkının İHLAL EDİLDİĞİNE; …yeniden yargılama yapılmak üzere Örnek 2\. İdare Mahkemesine GÖNDERİLMESİNE; .*taleplerinin REDDİNE; …$/);
      expect(hukum).not.toContain("KABUL EDİLEBİLİR");
    });

    test("yeniden soruşturma da öyle", () => {
      expect(aym(edilemez("Kötü muamele yasağının"), kabul("Yaşam hakkının"), ihlal("yaşam hakkının usul boyutunun"), yeniden("Örnek Cumhuriyet Başsavcılığına", "soruşturma"), RED)).toContain("; …yeniden soruşturma yapılmak üzere Örnek Cumhuriyet Başsavcılığına GÖNDERİLMESİNE; ");
    });

    test("gönderilen yer uzunsa ortası atılır: amaç ve mercii kalır", () => {
      const yer = "ihlale konu kararı veren Örnek 4. Asliye Hukuk Mahkemesinin bulunduğu adliyenin Deneme Adliyesi ile birleştirilmiş olması nedeniyle Deneme 7. Asliye Hukuk Mahkemesine";
      expect(aym(kabul("Mahkemeye erişim hakkının"), ihlal("mahkemeye erişim hakkının"), yeniden(yer), RED)).toContain("; …yeniden yargılama yapılmak üzere … 7. Asliye Hukuk Mahkemesine GÖNDERİLMESİNE; ");
      // önce parantez içi dosya bilgisi atılır: mercii tam kalır, parça parantezin ortasından başlamaz
      const numarali = "Örnek 7. Asliye Hukuk Mahkemesine (E.2026/187, K.2026/382; E.2026/353, K.2026/157; bilgi: 2026/11 D. İş sayılı dosya)";
      expect(aym(kabul("Mahkemeye erişim hakkının"), ihlal("mahkemeye erişim hakkının"), yeniden(numarali), RED)).toContain("; …yeniden yargılama yapılmak üzere Örnek 7. Asliye Hukuk Mahkemesine (…) GÖNDERİLMESİNE; ");
    });

    describe("dosyayı yalnız ileten mahkeme ya da sıralanan mahkemelerin sonuncusu, yargılamayı yapacak yer gibi tek başına yazılmaz", () => {
      const DOSYA = "(E.2026/2478, K.2026/1147)";
      const hukum = (yer: string): string => aym(edilemez("Makul sürede yargılanma hakkının"), kabul("Mülkiyet hakkının"), ihlal("mülkiyet hakkının"), yeniden(yer), RED);

      test.each([
        ["iletilmek üzere", `Yargıtay 10. Hukuk Dairesine ${DOSYA} iletilmek üzere Örnek 12. İş Mahkemesine ${DOSYA}`, "Yargıtay 10. Hukuk Dairesine (…) iletilmek üzere"],
        ["iletilmesi için", `Örnek 3. Aile Mahkemesine ${DOSYA} iletilmesi için Örnek 2. Aile Mahkemesine ${DOSYA}`, "Örnek 3. Aile Mahkemesine (…) iletilmesi için"],
        ["gönderilmesini sağlamak amacıyla", `13. Ceza Dairesi dosyalarının devredildiği daireye gönderilmesini sağlamak amacıyla Örnek 36. Asliye Ceza Mahkemesine ${DOSYA}`, "13. Ceza Dairesi dosyalarının devredildiği daireye gönderilmesini sağlamak amacıyla"],
      ])("yargılamayı yapacak yer yazılır: %s", (_ad, yer, beklenen) => {
        expect(hukum(yer)).toContain(`; …yeniden yargılama yapılmak üzere ${beklenen} … GÖNDERİLMESİNE; `);
      });

      test.each([
        ["kesmeli ad", "yeniden görülmesi için dosyanın Örnek 2. Asliye Hukuk Mahkemesi’ne gönderilmek üzere", "Örnek 3. Asliye Ticaret Mahkemesi’ne iadesine", "iadesine"],
        ["tevzi bürosu", "yeniden görülmesi için dosyanın görevli Örnek Asliye Hukuk Mahkemesine tevzi edilmek üzere", "Örnek Hukuk Mahkemeleri Tevzi Bürosuna gönderilmesine", "gönderilmesine"],
      ])("istinafta görevli mahkeme yazılır: %s", (_ad, amac, araci, fiil) => {
        const kaldirma = `Davacının istinaf başvurusunun KABULÜNE, Örnek 3. Asliye Ticaret Mahkemesinin 27/06/2026 tarihli ve 2023/426 Esas, 2024/423 Karar sayılı kararının ${"6100 sayılı Kanun uyarınca ".repeat(3)}KALDIRILMASINA`;
        expect(iskelet(sonuc(`1-${kaldirma},`, `2-Davanın ${amac} ${araci}, ${KAPANIS}`)).hukum).toMatch(new RegExp(`KALDIRILMASINA; …${amac} … ${fiil}$`, "u"));
      });

      test.each([
        ["iki mahkeme", `Örnek 6. İdare Mahkemesine ${DOSYA} ve Örnek 13. İdare Mahkemesine ${DOSYA}`],
        ["iki mahkeme, kesmeli ad", `Örnek 6. İdare Mahkemesi’ne ${DOSYA} ve Örnek 13. İdare Mahkemesi’ne ${DOSYA}`],
        ["'ile' bağlı, ilki yalın hâlde", `Örnek 1. Asliye Hukuk Mahkemesi ${DOSYA} ile Örnek 2. Asliye Hukuk Mahkemesine ${DOSYA}`],
        ["yalnız numaraları sıralı", "ihlale konu kararları veren ve dosyaları elinde bulunduran Örnek 2. ve 3. Asliye Hukuk Mahkemelerine"],
        ["yalnız numaraları sıralı, kısa ad", "ihlale konu kararları veren ve dosyaları elinde bulunduran Örnek 2. ve 3. İdare Mahkemelerine"],
        ["birden çok ileten", `Örnek Bölge İdare Mahkemesi 1. Dairesine ${DOSYA} iletilmek üzere Örnek 13. İdare Mahkemesine ${DOSYA} ve 2. Dairesine ${DOSYA} iletilmek üzere Örnek 11. İdare Mahkemesine ${DOSYA}`],
        ["yargılamayı yapacak yer sığmıyor", `ihlale konu kararı ${"temyiz ve karar düzeltme yolunda ".repeat(3)}inceleyen Yargıtay 10. Hukuk Dairesine iletilmek üzere Örnek 12. İş Mahkemesine`],
      ])("hiçbir mahkeme yazılmaz, dosyanın yeniden yargılamaya gittiği söylenir: %s", (_ad, yer) => {
        expect(hukum(yer)).toContain("; …yeniden yargılama yapılmak üzere … GÖNDERİLMESİNE; ");
      });

      test("tek mahkemeye gönderme değişmez", () => {
        expect(hukum("(kapatılan) Örnek 19. Sulh Ceza Mahkemesinin dosyalarının devredildiği mahkemeye")).toContain("; …yeniden yargılama yapılmak üzere … Mahkemesinin dosyalarının devredildiği mahkemeye GÖNDERİLMESİNE; ");
        expect(hukum(`ihlale konu kararı veren ve adı değişen Örnek 7. Asliye Hukuk Mahkemesine ${DOSYA}`)).toContain("; …yeniden yargılama yapılmak üzere … Asliye Hukuk Mahkemesine (…) GÖNDERİLMESİNE; ");
      });
    });

    test("'(Sor. No: …)' cümleyi bölmez; 'yeniden yargılama yapacak olan … iletilmek üzere' de amaçtır; kısa gönderme kısaltılmaz", () => {
      const hukum = (kalem: string): string => aym(kabul("Kötü muamele yasağının"), ihlal("kötü muamele yasağının usul boyutunun"), kalem, RED);
      const sor = "yeniden soruşturma yapılmak üzere Örnek Cumhuriyet Başsavcılığına (Sor. No: 2026/219202) GÖNDERİLMESİNE";
      expect(hukum(`Kararın bir örneğinin ihlalin sonuçlarının ortadan kaldırılması için ${sor},`)).toContain(`İHLAL EDİLDİĞİNE; …${sor}; `);
      const iletilen = "yeniden yargılama yapacak olan Örnek 3. Ağır Ceza Mahkemesine (D. İş 2026/557) iletilmek üzere";
      expect(hukum(`Kararın bir örneğinin ihlalin sonuçlarının ortadan kaldırılması için ${iletilen} Örnek 1. İnfaz Hâkimliğine (E.2026/1197, K.2026/2438) GÖNDERİLMESİNE,`)).toMatch(
        /İHLAL EDİLDİĞİNE; …yeniden yargılama yapacak olan Örnek 3\. Ağır Ceza Mahkemesine \(D\. İş 2026\/557\) iletilmek üzere … .*GÖNDERİLMESİNE; /,
      );
      const butun = "Dosyanın esasa ilişkin istemleri inceleyip karara bağlamak üzere görevli bulunan ve kararı kaldırılan ilk derece mahkemesine GÖNDERİLMESİNE";
      const kaldirma = `Davacının istinaf başvurusunun KABULÜNE, Örnek 3. Asliye Ticaret Mahkemesinin 27/06/2026 tarihli ve 2023/426 Esas, 2024/423 Karar sayılı kararının ${"6100 sayılı Kanun uyarınca ".repeat(2)}KALDIRILMASINA`;
      expect(iskelet(sonuc(`1-${kaldirma},`, `2-${butun}, ${KAPANIS}`)).hukum).toMatch(new RegExp(`KALDIRILMASINA; ${butun}$`, "u"));
      const kisa = "Yargılamaya devam olunmak üzere dosyanın mahkemesine GÖNDERİLMESİNE";
      const uzun = `Davacının istinaf başvurusunun KABULÜNE, Örnek 3. Asliye Ticaret Mahkemesinin 27/06/2026 tarihli ve 2023/426 Esas, 2024/423 Karar sayılı kararının ${"6100 sayılı Kanun'un 353. maddesi ve kamu düzeni gözetilerek ".repeat(2)}KALDIRILMASINA`;
      expect(iskelet(sonuc(`1-${uzun},`, `2-${kisa}, ${KAPANIS}`)).hukum).toMatch(new RegExp(`KALDIRILMASINA; ${kisa}$`, "u"));
    });

    test("döküme düşen uzun hükümde gönderme dökümün ardına yazılır", () => {
      const konular = ["Mahkemeye erişim hakkının", "Silahların eşitliği ilkesinin", "Suçta ve cezada kanunilik ilkesinin", "Eşitlik ilkesinin", "Mülkiyet hakkının"];
      const hukum = aym(...konular.map(edilemez), kabul("Gerekçeli karar hakkının"), kabul("Makul sürede yargılanma hakkının"), ihlal("gerekçeli karar hakkının"), ihlal("makul sürede yargılanma hakkının"), yeniden("Örnek 2. İdare Mahkemesine"), RED);
      expect(hukum).toMatch(/KABUL EDİLEMEZ OLDUĞUNA \(5 kez\); .*İHLAL EDİLDİĞİNE.*; …yeniden yargılama yapılmak üzere Örnek 2\. İdare Mahkemesine GÖNDERİLMESİNE; …$/);
    });

    test("amacı kısaltılamayacak kadar uzun gönderme için yer ayrılmaz: ihlal yazılır, eksik imi kalır", () => {
      const uzun = `Kararın bir örneğinin yeniden ${"yargılama".repeat(20)} üzere Örnek 2. İdare Mahkemesine GÖNDERİLMESİNE,`;
      expect(aym(kabul("Mülkiyet hakkının"), ihlal("mülkiyet hakkının"), uzun, RED)).toMatch(/^Mülkiyet hakkının .*KABUL EDİLEBİLİR OLDUĞUNA; .*İHLAL EDİLDİĞİNE; .*REDDİNE; …$/);
    });

    test("yer dar ise gönderme ihlali de özeti de düşürmez: sığmıyorsa yalnız imlenir", () => {
      const metin = sonuc(edilemez("Makul sürede yargılanma hakkının"), kabul("Gerekçeli karar hakkının"), ihlal("gerekçeli karar hakkının"), yeniden("Örnek 2. İdare Mahkemesine"), RED, `Kararın bir örneğinin Adalet Bakanlığına GÖNDERİLMESİNE, ${KAPANIS}`);
      const { yaz } = hukumCoz(metin, { tarih: "2026-11-12" });
      for (let n = 40; n <= 300; n += 5) {
        const hukum = yaz(n);
        expect(hukum!.length, String(n)).toBeLessThanOrEqual(n);
        if (n >= 100) expect(hukum, String(n)).toContain("İHLAL EDİLDİĞİNE");
        expect(hukum, String(n)).toMatch(/…$/);
      }
      expect(yaz(300)).toContain("…yeniden yargılama yapılmak üzere Örnek 2. İdare Mahkemesine GÖNDERİLMESİNE");
      const istinaf = hukumCoz(sonuc("1-Davacının istinaf başvurusunun HMK'nın 353/1-a.6 maddesi uyarınca KABULÜNE,", "2-Örnek Mahkemesinin kararının KALDIRILMASINA,", `3-Davanın yeniden görülmesi için dosyanın kararı veren ilk derece mahkemesine GÖNDERİLMESİNE, ${KAPANIS}`), { tarih: "2026-11-12" });
      for (let n = 40; n <= 300; n += 5) expect(istinaf.yaz(n), String(n)).toMatch(/KABULÜNE; .*KALDIRILMASINA/);
    });

    test("yeniden yargılama yapılmayacaksa öyleymiş gibi yazılmaz", () => {
      const kalem = "Yeniden yargılama yapılmasında hukuki yarar bulunmadığından kararın bir örneğinin bilgi için ihlale konu kararı veren Örnek 2. İdare Mahkemesine GÖNDERİLMESİNE,";
      const hukum = aym(edilemez("Adil yargılanma hakkının"), kabul("Makul sürede yargılanma hakkının"), ihlal("makul sürede yargılanma hakkının"), kalem, RED);
      expect(hukum).toContain("İHLAL EDİLDİĞİNE");
      expect(hukum).not.toMatch(/yeniden yargılama(?! yapılmasında hukuki yarar bulunmadığından)/i);
      // ortası atılsa olumsuzluğu düşerdi: atılmaz, yalnız imlenir
      const MERCI = "ihlale konu kararı veren ve dosyayı elinde bulunduran Örnek 2. Asliye Hukuk Mahkemesine GÖNDERİLMESİNE,";
      for (const olumsuz of [
        `Yeniden yargılama yapılması için gerekli koşullar oluşmadığından kararın bir örneğinin bilgi amacıyla ${MERCI}`,
        `Kararın bir örneğinin yeniden yargılama yapılmak üzere değil yalnız bilgi edinilmesi için ${MERCI}`,
        `Kararın bir örneğinin yeniden yargılama yapılması için başvurucunun talebi bulunmadığından bilgi amacıyla ${MERCI}`,
        `Kararın bir örneğinin yeniden yargılama yapılması için yapılan talebin reddi nedeniyle yalnızca bilgi edinilmesi amacıyla ${MERCI}`,
      ]) {
        const ozet = aym(kabul("Makul sürede yargılanma hakkının"), ihlal("makul sürede yargılanma hakkının"), olumsuz, RED);
        expect(ozet, olumsuz).toMatch(/İHLAL EDİLDİĞİNE; .*…$/);
        expect(ozet, olumsuz).not.toMatch(/yeniden yargılama/i);
      }
    });

    test("göndermenin atılan parçasında koşul varsa kısaltılmaz, yalnız imlenir", () => {
      const kaldirma = `Davacının istinaf başvurusunun KABULÜNE, Örnek 3. Asliye Ticaret Mahkemesinin 27/06/2026 tarihli ve 2023/426 Esas, 2024/423 Karar sayılı kararının ${"6100 sayılı Kanun uyarınca ".repeat(3)}KALDIRILMASINA`;
      const hukum = (gonderme: string): string => iskelet(sonuc(`1-${kaldirma},`, `2-${gonderme}, ${KAPANIS}`)).hukum!;
      const MERCI = "Örnek Bölge Adliye Mahkemesine gönderilmesine";
      expect(hukum(`Taraflardan birinin süresinde başvurmuş olması nedeniyle dosyanın merci tayini için ${MERCI}`)).toMatch(new RegExp(`KALDIRILMASINA; …dosyanın merci tayini için ${MERCI}$`, "u"));
      for (const kosul of ["Kararın istinaf edilmeksizin kesinleşmesi halinde", "Karar kesinleştiğinde ve talep olduğunda", "Süresinde başvurulduğu takdirde", "Taraflardan birinin başvurması durumunda", "Harcın yatırılması şartıyla"])
        expect(hukum(`${kosul} dosyanın merci tayini için ${MERCI}`), kosul).toMatch(/KALDIRILMASINA; …$/);
      const HEYET = "Davaya heyet halinde bakılması ve talebin de heyet halinde değerlendirilip karar verilmek üzere 6100 sayılı Kanun'un 353/1-a maddesi gereğince";
      expect(hukum(`${HEYET} dosyanın ilk derece mahkemesine gönderilmesine`)).toMatch(/KALDIRILMASINA; …dosyanın ilk derece mahkemesine gönderilmesine$/);
      const ORTA = "davanın yeniden görülmesi için dosyanın, talep halinde ve gider avansı tamamlanarak, kararı veren Örnek 3. Asliye Ticaret Mahkemesine gönderilmesine";
      expect(hukum(ORTA)).toMatch(/KALDIRILMASINA; …$/);
    });

    test("ihlal yoksa ya da her kalem sığıyorsa kabul edilebilirlik yazılır", () => {
      expect(aym(kabul("Mülkiyet hakkının"), ihlal("mülkiyet hakkının"), "Kararın bir örneğinin yeniden yargılama yapılmak üzere Örnek 1. İş Mahkemesine GÖNDERİLMESİNE,")).toMatch(/^Mülkiyet hakkının .*KABUL EDİLEBİLİR OLDUĞUNA; .*Mahkemesine GÖNDERİLMESİNE$/);
      expect(aym(edilemez("Adil yargılanma hakkının"), kabul("Mülkiyet hakkının"), ihlal("mülkiyet hakkının").replace("EDİLDİĞİNE", "EDİLMEDİĞİNE"), RED)).toContain("KABUL EDİLEBİLİR OLDUĞUNA");
      expect(aym(edilemez("Adil yargılanma hakkının"), edilemez("Makul sürede yargılanma hakkının"), kabul("Mülkiyet hakkının"), "Esas hakkında yeniden değerlendirme yapılmak üzere dosyanın Genel Kurula GÖNDERİLMESİNE,", RED)).toMatch(/KABUL EDİLEBİLİR OLDUĞUNA; .*Genel Kurula GÖNDERİLMESİNE/);
    });

    test("istinaf: uzun kaldırma hükmünün yanında da gönderme yazılır", () => {
      const kaldirma = (taraf: string): string => `${taraf} istinaf başvurusunun KABULÜ ile Örnek 3. Asliye Ticaret Mahkemesinin 27/06/2026 tarihli ve 2023/426 Esas, 2024/423 Karar sayılı kararının 6100 sayılı HMK'nın 353/1-a.6 maddesi uyarınca KALDIRILMASINA,`;
      const hukum = iskelet(sonuc(`1-${kaldirma("Davacının")}`, `2-${kaldirma("Davalının")}`, `3-Dosyanın, Dairemiz kararında açıklanan eksiklikler tamamlandıktan sonra davanın yeniden görülmesi için mahkemesine GÖNDERİLMESİNE, ${KAPANIS}`)).hukum;
      expect(hukum).toMatch(/KALDIRILMASINA; .*KALDIRILMASINA; …yeniden görülmesi için mahkemesine GÖNDERİLMESİNE$/);
    });
  });

  test("istinaf: kaldırılan kararın dosyası yeniden görülmek üzere gönderilmişse bu da yazılır", () => {
    const kaldirma = "Davacının istinaf başvurusunun KABULÜ ile Örnek 3. Asliye Ticaret Mahkemesinin 2023/426 Esas, 2024/423 Karar sayılı ve 27/06/2026 tarihli kararının 6100 sayılı HMK'nın 353/1-a.6 maddesi uyarınca KALDIRILMASINA";
    for (const [gonderme, yazilan] of [
      ["Davanın yeniden görülmesi için dosyanın ilk derece mahkemesine GÖNDERİLMESİNE", "Davanın yeniden görülmesi için dosyanın ilk derece mahkemesine GÖNDERİLMESİNE"],
      ["Dosyanın, Dairemiz kararına uygun şekilde yeniden bir karar verilmek üzere mahkemesine GÖNDERİLMESİNE", "…yeniden bir karar verilmek üzere mahkemesine GÖNDERİLMESİNE"],
      ["Dosyanın mahkemesine İADESİNE", "Dosyanın mahkemesine İADESİNE"],
      ["HMK'nın 353/1-a maddesi gereğince dosyanın ilk derece mahkemesine GÖNDERİLMESİNE", "HMK'nın 353/1-a maddesi gereğince dosyanın ilk derece mahkemesine GÖNDERİLMESİNE"],
      ["Yargılamaya devam olunmak üzere dosyanın ilk derece mahkemesine GÖNDERİLMESİNE", "Yargılamaya devam olunmak üzere dosyanın ilk derece mahkemesine GÖNDERİLMESİNE"],
      ["Dosyanın açıklanan eksikliklerin giderilmesi için mahkemesine GÖNDERİLMESİNE", "Dosyanın açıklanan eksikliklerin giderilmesi için mahkemesine GÖNDERİLMESİNE"],
    ] as const) expect(iskelet(sonuc(`1-${kaldirma},`, `2-${gonderme}, ${KAPANIS}`)).hukum?.split("; ").at(-1), gonderme).toBe(yazilan);
    for (const yan of ["Harcanmayan gider avansının ilk derece mahkemesine İADESİNE", "Dosyanın kararı veren ilk derece mahkemesine GÖNDERİLMESİNE"])
      expect(iskelet(sonuc(`1-${kaldirma},`, `2-${yan}, ${KAPANIS}`)).hukum, yan).toMatch(/KALDIRILMASINA$/);
    expect(iskelet(sonuc(`1-${kaldirma.replace("KALDIRILMASINA", "BOZULMASINA")},`, `2-Yeniden bir karar verilmek üzere dosyanın mahkemesine GÖNDERİLMESİNE, ${KAPANIS}`)).hukum).toMatch(/BOZULMASINA$/);
  });
});

describe("düzeltilerek onama, kırpılınca düz onama gibi okunmaz", () => {
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";
  const hukum = (...kalem: string[]): string | undefined => iskelet([`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, "SONUÇ: Yukarıda açıklanan nedenlerle;", ...kalem].join("\n")).hukum;
  const IBARE = "hüküm fıkrasının mahsus bölümünde yer alan ibarenin çıkarılarak yerine doğru ibarenin eklenmesine karar verilmek suretiyle";
  const KALAN = "sanığın kasten yaralama suçu bakımından kurulan ve usul ve yasaya uygun bulunan öbür hükümlerin, tebliğnamedeki düşünceye kısmen uygun olarak ONANMASINA";

  test("düzeltme sözü kırpılan parçada kalıyorsa kalemin başına alınır", () => {
    expect(hukum(`${IBARE} DÜZELTİLEN, ${KALAN}, ${KAPANIS}`)).toMatch(/^…DÜZELTİLEN, …(?!.*DÜZELT).* ONANMASINA$/);
    expect(hukum(`${IBARE} bu bölümünün düzeltilmiş olarak, ${KALAN}, ${KAPANIS}`)).toMatch(/^…düzeltilmiş olarak, ….* ONANMASINA$/);
    expect(hukum(`${IBARE} bu bölümünün DÜZELTİLMİŞ OLARAK, ${KALAN}, ${KAPANIS}`)).toMatch(/^…DÜZELTİLMİŞ OLARAK, ….* ONANMASINA$/);
    expect(hukum(`hükmün BOZULMASINA, ${IBARE} öbür hükmün DÜZELTİLEREK, delilleri takdir edilerek ve gerekçesi gösterilerek kurulan ${KALAN}, tahliye isteminin REDDİNE, ${KAPANIS}`)).toMatch(/^hükmün BOZULMASINA; …DÜZELTİLEREK, ….* ONANMASINA; tahliye isteminin REDDİNE$/);
    expect(hukum(`${IBARE} ve ${IBARE} hukuka aykırılıkların DÜZELTİLEREK, Tebliğname'ye kısmen uygun ve kısmen aykırı olarak, TEMYİZ İSTEMLERİNİN ESASTAN REDDİ İLE HÜKMÜN ONANMASINA, ${KAPANIS}`)).toMatch(/^…DÜZELTİLEREK, ….*TEMYİZ İSTEMLERİNİN ESASTAN REDDİ İLE HÜKMÜN ONANMASINA$/);
  });

  test("fiiller sayılarıyla dökülüyorsa düzeltilen onama ötekilerle birleşmez", () => {
    const bent = (i: number) => `${i}- Gerekçe bölümünün ilgili bendinde ayrıntısıyla açıklanan nedenlerle öbür sanık hakkında kurulan`;
    const { hukum: h } = { hukum: hukum(`${bent(1)} hükmün ONANMASINA,`, `${bent(2)} hükmün ONANMASINA,`, `${bent(3)} hükmün ONANMASINA,`, `${bent(4)} hükmün hukuka aykırılığın DÜZELTİLEREK, Tebliğname'ye uygun olarak hükmün ONANMASINA,`, `${bent(5)} hükmün BOZULMASINA, ${KAPANIS}`) };
    expect(h).toBe("hükmün ONANMASINA (3 kez); DÜZELTİLEREK, …hükmün ONANMASINA; hükmün BOZULMASINA");
    // düzeltme sözü fiilin hemen önündeyse zaten okunur, yinelenmez
    expect(hukum(...[1, 2, 3, 4].map((i) => `${bent(i)} hükmün DÜZELTİLEREK, ONANMASINA,`), `${bent(5)} hükmün BOZULMASINA, ${KAPANIS}`)).toBe("hükmün DÜZELTİLEREK, ONANMASINA (4 kez); hükmün BOZULMASINA");
  });

  test("zaten görünen söz yinelenmez; başkasının düzeltmesi başa alınmaz", () => {
    expect(hukum(`${IBARE} ${KALAN.replace("ONANMASINA", "DÜZELTİLEREK ONANMASINA")}, ${KAPANIS}`)).toMatch(/^…(?!.*DÜZELTİLEREK,).*DÜZELTİLEREK ONANMASINA$/);
    expect(hukum(`hükmün hukuka aykırılıkların DÜZELTİLEREK, ONANMASINA, ${KAPANIS}`)).toBe("hükmün hukuka aykırılıkların DÜZELTİLEREK, ONANMASINA");
    expect(hukum(`${IBARE}, öbür sanıklar yönünden hukuka aykırılıkların DÜZELTİLEREK, usul ve yasaya uygun bulunan hükmün ONANMASINA, ${KAPANIS}`)).toBe("…öbür sanıklar yönünden hukuka aykırılıkların DÜZELTİLEREK, usul ve yasaya uygun bulunan hükmün ONANMASINA");
    for (const aktarim of ["istinaf başvurusunun düzeltilerek esastan reddine dair bölge adliye mahkemesi kararına yönelik istem yerinde görülmediğinden", "kısa kararla gerekçe arasındaki yazım hatasının mahallinde düzeltilmesi mümkün görülmüş, sair itirazlar yerinde bulunmamış olduğundan", "Özel Dairenin hükmün DÜZELTİLEREK ONANMASINA ilişkin ve kesinleşmiş bulunan önceki kararı gözetilerek"])
      expect(hukum(`${aktarim} ${KALAN}, ${KAPANIS}`), aktarim).toMatch(/^…(?!düzelt|DÜZELT).* ONANMASINA$/);
  });

  test("her uzunlukta: fiil, düzeltme sözü ve sınır korunur", () => {
    for (let n = 0; n <= 200; n += 7) {
      const h = hukum(`1- öbür hükmün ${"a".repeat(n)} BOZULMASINA,`, `2- ${IBARE} DÜZELTİLEN, ${"b".repeat(200 - n)} hükümlerin ONANMASINA,`, `3- ${"c".repeat(n)} tahliye isteminin REDDİNE, ${KAPANIS}`);
      expect(h, String(n)).toMatch(/BOZULMASINA; .*DÜZELTİLEN, .*ONANMASINA; .*REDDİNE$/);
    }
    // dar yerde (uzun künye) söz ile fiil birlikte sığmıyorsa hiçbiri kesilmez: döküme geçilir ya da özet yazılmaz
    const { yaz } = hukumCoz(`SONUÇ: ${IBARE} DÜZELTİLEN, ${KALAN}, ${KAPANIS}`);
    for (let n = 1; n <= 300; n++) {
      const s = yaz(n);
      expect(s === null || (s.length <= n && /DÜZELTİLEN, .*ONANMASINA(?:; …)?$/.test(s)), `${n}: ${s}`).toBe(true);
    }
    expect(yaz(22)).toBeNull();
    expect(yaz(30)).not.toBeNull();
  });
});

describe("hüküm bölümünde kararın kendi kalemi anlatı sanılmaz", () => {
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";
  const hukum = (...kalem: string[]): string | undefined => iskelet([`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, "HÜKÜM: Gerekçesi yukarıda açıklandığı üzere;", ...kalem].join("\n")).hukum;

  test("kapanışın 'istinaf yolu açık olduğuna dair … yüzüne karşı verilen karar' sözü önündeki kalemleri nitelemez", () => {
    expect(hukum("1-Çekin zayi nedeniyle İPTALİNE,", "2-Ödemeden men kararının hüküm kesinleşinceye kadar devamına, hüküm kesinleşince KALDIRILMASINA, Dair; gerekçeli kararın tebliğinden itibaren 2 hafta içerisinde istinaf yolu açık olduğuna dair davacı vekilinin yüzüne karşı verilen karar açıkça okunup usulen anlatıldı. 12/11/2026")).toBe(
      "Çekin zayi nedeniyle İPTALİNE; Ödemeden men kararının hüküm kesinleşinceye kadar devamına; hüküm kesinleşince KALDIRILMASINA",
    );
    expect(hukum("1-Davanın KABULÜNE,", `2-Taşınmazın davacı adına TESCİLİNE dair davalının yokluğunda verilen kararın KALDIRILMASINA, ${KAPANIS}`)).toBe("Davanın KABULÜNE; Taşınmazın davacı adına TESCİLİNE dair davalının yokluğunda verilen kararın KALDIRILMASINA");
    // "verilen karar" kapanışın kendisi değilse sözü edilen, incelenen karardır: bu kararın sonucu okunamadığı için susulur
    expect(hukum(`Davanın REDDİNE, istinaf yolu açık olduğuna dair davalının yüzüne karşı verilen karar usul ve yasaya uygun bulunmakla, ${KAPANIS}`)).toBe("metinden çıkarılamadı; full ya da extract okuyun");
  });

  test("aynı satırda sıralanan kalemler: '3-… kabulüne karar verilen miktar üzerinden …' önceki kalemleri anlatı yapmaz", () => {
    const son = "maddi tazminat davası yönünden kabulüne karar verilen miktar üzerinden 9.200,00 TL vekalet ücretinin davalıdan alınarak davacıya verilmesine";
    for (const no of ["3-M", "3-) M", "(3) M", "c) M", "c- M"])
      expect(hukum(`1-Maddi tazminat talebinin kısmen kabulüne, fazlaya ilişkin talebin reddine, 2- Öbür davalıya açılan davanın reddine, ${no}${son.slice(1)}, ${KAPANIS}`), no).toBe("Maddi tazminat talebinin kısmen kabulüne; fazlaya ilişkin talebin reddine; Öbür davalıya açılan davanın reddine");
    // mahkeme numarası kalem numarası değildir
    expect(hukum("1-Karşı davanın TEFRİKİNE,", `2-Örnek 1. Asliye Hukuk Mahkemesinin davanın reddine, 2. Asliye Hukuk Mahkemesinin davanın kabulüne karar verilen dosyalarının bu dosyayla BİRLEŞTİRİLMESİNE, ${KAPANIS}`)).toMatch(/^Karşı davanın TEFRİKİNE; Örnek 1\. Asliye [^;]*kabulüne karar verilen dosyalarının bu dosyayla BİRLEŞTİRİLMESİNE$/);
    // gövdede aynı satırda sıralanan hüküm alt mahkemenindir
    for (const ilk of ["Asıl davanın REDDİNE", "İtirazın KALDIRILMASINA"])
      expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nMahkemece, 1-${ilk}, 2-Karşı davanın kabulüne karar verilmiştir.\nTemyiz itirazlarının reddi ile hükmün ONANMASINA, ${KAPANIS}`).hukum, ilk).toBe("Temyiz itirazlarının reddi ile hükmün ONANMASINA");
  });

  test("dizi kararın kendi 'karar verilmesine'sine bağlıysa kararın hükmüdür", () => {
    expect(hukum("1-Davanın USULDEN REDDİNE,", `2-Mahkememizin görevsizliğine, süresinde başvurulmaması hâlinde davanın açılmamış sayılmasına karar verilmesine, ${KAPANIS}`)).toBe("Davanın USULDEN REDDİNE; Mahkememizin görevsizliğine; süresinde başvurulmaması hâlinde davanın açılmamış sayılmasına karar verilmesine");
    expect(hukum("1-Mahkememizin YETKİSİZLİĞİNE,", `2-Yetkili mahkemenin Örnek Mahkemesi olduğunun tespitine, aksi hâlde davanın açılmamış sayılacağına karar verileceğinin ihtarına, ${KAPANIS}`)).toBe("Mahkememizin YETKİSİZLİĞİNE; Yetkili mahkemenin Örnek Mahkemesi olduğunun tespitine");
    // Seçenekli hüküm bölünmez: "aksi hâlde …" neyin aksi olduğu okunmadan kalmaz.
    expect(hukum("1-Mahkememizin GÖREVSİZLİĞİNE,", `2-İstem hâlinde dosyanın Örnek Asliye Hukuk Mahkemesine gönderilmesine, aksi hâlde davanın açılmamış sayılmasına karar verilmesine, ${KAPANIS}`)).toBe("Mahkememizin GÖREVSİZLİĞİNE; İstem hâlinde dosyanın Örnek Asliye Hukuk Mahkemesine gönderilmesine, aksi hâlde davanın açılmamış sayılmasına karar verilmesine");
    expect(hukum("1-Mahkememizin GÖREVSİZLİĞİNE,", "2-İstem hâlinde dosyanın Örnek Asliye Hukuk Mahkemesine gönderilmesine,", `3-Süresinde başvurulmazsa davanın açılmamış sayılmasına karar verilmesine, ${KAPANIS}`)).toBe("Mahkememizin GÖREVSİZLİĞİNE; İstem hâlinde dosyanın Örnek Asliye Hukuk Mahkemesine gönderilmesine; Süresinde başvurulmazsa davanın açılmamış sayılmasına karar verilmesine");
    // gövdede aynı söz bir tarafın istemini de bitirebilir: önündeki fiil kararın sayılmaz
    expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nDavalı vekili; ihtiyati haczin KALDIRILMASINA, giderlerin davacıdan tahsiline karar verilmesine.\nTemyiz olunan hükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Temyiz olunan hükmün BOZULMASINA");
    // yöneten söz talebin parçasıysa dizi de talebindir
    expect(hukum("1-Asıl davanın KABULÜNE,", `2-Yapının yıkımının durdurulmasına, taşınmazın eski hâline getirilmesine karar verilmesine ilişkin istemin REDDİNE, ${KAPANIS}`)).toBe("Asıl davanın KABULÜNE; Yapının yıkımının durdurulmasına, taşınmazın eski hâline getirilmesine karar verilmesine ilişkin istemin REDDİNE");
    expect(hukum("1-Davacının haklarının iadesine, yoksun kaldığı parasal hakların ödenmesine karar verilmesi istemi yönünden DAVANIN REDDİNE,", `2-Kalan istemin KABULÜNE, ${KAPANIS}`)).toMatch(/^…?[^;]*ödenmesine karar verilmesi istemi yönünden DAVANIN REDDİNE; Kalan istemin KABULÜNE$/);
  });

  test("nesnesi olmayan ortaç ('…, kabulüne karar verilen asıl alacağa') yalnız kendisini niteler", () => {
    expect(hukum(`1-İtirazın iptali ile takibin 5.460,00 EURO asıl alacak üzerinden devamına, kabulüne karar verilen asıl alacağa takip tarihinden itibaren yıllık %9 faiz uygulanmasına, ${KAPANIS}`)).toBe("İtirazın iptali ile takibin 5.460,00 EURO asıl alacak üzerinden devamına; kabulüne karar verilen asıl alacağa takip tarihinden itibaren yıllık %9 faiz uygulanmasına");
    // gövdede ortaç, önündeki alt mahkeme hükmünün de sürdüğünü gösterir
    expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nMahkemece ihtiyati haczin KALDIRILMASINA, kabulüne karar verilen alacağa yasal faiz yürütülmüştür.\nTemyiz olunan hükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Temyiz olunan hükmün BOZULMASINA");
  });
});

describe("yan konu sözü asıl alacağı düşürmez", () => {
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";
  test("tedavi ve cenaze gideri, ihtarname masrafı, teminat limiti, tasfiye bedeli", () => {
    for (const kalem of [
      "6.247,03 TL tedavi gideri tazminatının davalıdan tahsili ile davacıya verilmesine",
      "1.000,00 TL cenaze giderinin davalıdan tahsil edilerek davacıya ödenmesine",
      "takibin 5.000,00 TL asıl alacak ve 64,25 TL ihtarname masrafı üzerinden devamına",
      "hasar tazminatının davalıdan (100.000,00 TL teminat limiti ile sınırlı olmak üzere) alınarak davacıya verilmesine",
      "suça konu eşyanın tasfiye bedelinin Hazineye irat kaydına",
    ]) expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nHÜKÜM:\nDavanın KABULÜNE,\n${kalem}, ${KAPANIS}`).hukum, kalem).toBe(`Davanın KABULÜNE; ${kalem}`);
    for (const kalem of ["bakiye 100,00 TL'nin hazineye irat kaydına", "teminatın yatırana iadesinin değerlendirilmesine", "yargılama giderinin davalıdan alınarak davacıya verilmesine", "taraflara ihtar yapılmasına"])
      expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nHÜKÜM:\n1-Davanın KABULÜNE,\n2-${kalem}, ${KAPANIS}`).hukum, kalem).toBe("Davanın KABULÜNE");
  });

  const HUKUM = (...kalem: string[]): string => `Dosya incelendi, gereği düşünüldü: ${DOLGU}\nHÜKÜM:\n${kalem.map((x, i) => `${i + 1}-${x},`).join("\n")} ${KAPANIS}`;
  const FAZLA = "Fazlaya ilişkin istemin REDDİNE";

  test.each([
    ["ortak gider alacağı", "25.000,00 TL ortak gider alacağının davalıdan TAHSİLİNE"],
    ["genel gider payı", "4.000,00 TL genel gider payının davalıdan alınarak davacıya verilmesine"],
    ["bankanın aldığı dosya masrafı", "1.250,00 TL dosya masrafının davalı bankadan tahsiline"],
    ["teminat mektubu bedeli", "50.000,00 TL teminat mektubu bedelinin davalıdan tahsiline"],
    ["faizin başladığı tebliğ tarihi", "10.000,00 TL'nin ihtarın tebliğ tarihinden itibaren işleyecek faiziyle davalıdan TAHSİLİNE"],
    ["'avansa faizi' yazımı", "8.250,00 TL'nin dava tarihinden itibaren işleyecek avansa faizi ile birlikte davalıdan alınarak davacıya verilmesine"],
  ])("asıl kalem yan konu sayılmaz: %s", (_ad, kalem) => {
    expect(iskelet(HUKUM(kalem, FAZLA)).hukum).toBe(`${kalem}; ${FAZLA}`);
  });

  test("yan konu sayılıp yazılmayan tutar varsa özet bunu söyler; harç ve gider imlenmez", () => {
    expect(iskelet(HUKUM("Davanın KABULÜNE", "50.000,00 TL bedelli teminat mektubunun davacıya geri verilmesine")).hukum).toBe("Davanın KABULÜNE; …");
    for (const yan of ["492,00 TL harcın davalıdan tahsiline", "9.200,00 TL vekâlet ücretinin davalılardan alınarak davacıya verilmesine, (davalı şirketin 3.000,00 TL'lik kısmından sorumlu tutulmasına)", "1.200,00 TL yargılama giderinin davalıdan alınarak davacıya verilmesine", "9.200,00 TL vekâlet ücretinin davalıdan alınarak davacıya verilmesine", "200,00 TL posta masrafının davalıdan tahsiline"])
      expect(iskelet(HUKUM("Davanın KABULÜNE", yan)).hukum, yan).toBe("Davanın KABULÜNE");
  });

  test("yalnız artık istemin reddi yazılabiliyorsa kabul edilen kısım okunamamıştır: im konur", () => {
    expect(iskelet(HUKUM("Kesin teminat mektubunun davacıya iadesine", FAZLA)).hukum).toBe(`${FAZLA}; …`);
    expect(iskelet(HUKUM("Davanın KISMEN KABULÜNE", FAZLA)).hukum).toBe(`Davanın KISMEN KABULÜNE; ${FAZLA}`);
  });
});

describe("tırnak eşleştirme: alıntı bitişiğindeki kalemi yutmaz", () => {
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";
  const sonuc = (...kalem: string[]): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, "SONUÇ: Yukarıda açıklanan nedenlerle;", ...kalem].join("\n");

  test("kapanışın önünde boşluk: \"… hâlinde '' ibaresinin\" açılış değildir, sonraki kalemler alıntı sayılmaz", () => {
    const { hukum } = iskelet(
      sonuc(
        "1- 9. maddesine eklenen '' ve belediyelerin talebi hâlinde '' ibaresinin Anayasa'ya aykırı olmadığına ve iptal isteminin REDDİNE, OYBİRLİĞİYLE,",
        "2- 10. maddesine eklenen;",
        "a- 'Başkanlık merkez teşkilatında uzman çalıştırılır.' biçimindeki cümlenin Anayasa'ya aykırı olmadığına ve iptal isteminin REDDİNE, OYBİRLİĞİYLE,",
        "b- 'Kayıt sistemi kullanılmaz.' biçimindeki cümlenin Anayasa'ya aykırı olduğuna ve İPTALİNE, OYBİRLİĞİYLE,",
        KAPANIS,
      ),
      AYM,
    );
    expect(hukum).toMatch(/aykırı olmadığına ve iptal isteminin REDDİNE \(2 kez\)/);
    expect(hukum).toMatch(/aykırı olduğuna ve İPTALİNE/);
  });

  test("tek tırnak kendi açılışıyla eşleşir: önceki kalemin İPTALİNE hükmü alıntı sayılmaz", () => {
    const { hukum } = iskelet(
      sonuc(
        "A- 713. maddesinin ikinci fıkrasında yer alan '...ölmüş...' sözcüğünün Anayasa'ya aykırı olduğuna ve İPTALİNE,",
        "B- Uygulanma olanağı kalmayan ', basın uzmanı, ...ya da...' sözcüğünün de 29. maddesi gereğince REDDİNE,",
        KAPANIS,
      ),
      AYM,
    );
    expect(hukum).toMatch(/aykırı olduğuna ve İPTALİNE;/);
    expect(hukum).toMatch(/REDDİNE$/);
  });

  test("kapanış tırnağının önünde boşluk varsa da alıntı kapanır", () => {
    const yeni = "Davanın KABULÜ ile, 500,00 TL'nin davalıdan TAHSİLİNE, fazlaya ilişkin istemin REDDİNE";
    const { hukum } = iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nSONUÇ: Hüküm fıkrasının ikinci bendinin silinerek yerine " ${yeni} " ibaresinin yazılmasına, hükmün düzeltilmiş bu şekliyle ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`);
    expect(hukum).toBe("hükmün düzeltilmiş bu şekliyle ONANMASINA; …");
  });

  test("açılışı bulunamayan kapanış geriye uzanırken oylama sözünü aşmaz", () => {
    const { hukum } = iskelet(sonuc("A- 5. maddesinin Anayasa'ya aykırı olduğuna ve İPTALİNE, OYBİRLİĞİYLE,", "B- Son fıkrada yer alan kayıt sistemi kullanılmaz.' cümlesinin Anayasa'ya aykırı olmadığına ve iptal isteminin REDDİNE,", KAPANIS), AYM);
    expect(hukum).toMatch(/aykırı olduğuna ve İPTALİNE;/);
  });

  test("bitişik yazım: 'yer alan“…”ibaresinin'", () => {
    const { hukum } = iskelet(
      sonuc("A- 36. maddesinin Anayasa'ya aykırı olduğuna ve İPTALİNE,", "B- 57. maddesinin ikinci cümlesinde yer alan“…ve vekaletname ibrazı…”ibaresinin Anayasa’ya aykırı olmadığına ve iptal isteminin REDDİNE,", KAPANIS),
      AYM,
    );
    expect(hukum).toMatch(/aykırı olduğuna ve İPTALİNE;/);
  });

  test('künyedeki "İçtihat Metni" açılış değildir: metnin tamamı alıntı sayılmaz', () => {
    const { hukum } = iskelet(
      [
        "5. Hukuk Dairesi         2024/6946 E.  ,  2026/8666 K.",
        '"İçtihat Metni"MAHKEMESİ : Bölge Adliye Mahkemesi 4. Hukuk Dairesi',
        "KARAR : Esastan ret",
        `Taraflar arasındaki davada dosya incelendi, gereği düşünüldü: ${DOLGU}`,
        "VI. KARAR",
        "Açıklanan sebeplerle;",
        "1. Davacı idare vekilinin yerinde görülmeyen tüm temyiz itirazlarının reddine,",
        "2. İlamın (3) üncü bendinin yerine ‘Davalılardan ...’dan alınan 80,70 TL harcın talep hâlinde iadesine’cümlesi yazılması suretiyle hükmün DÜZELTİLEREK ONANMASINA,",
        KAPANIS,
      ].join("\n"),
    );
    expect(hukum).toMatch(/temyiz itirazlarının reddine; /);
    expect(hukum).toMatch(/DÜZELTİLEREK ONANMASINA$/);
  });

  test("kaynakta iki ucu aynı ya da karışık işaretler: “ … “, ‘’ … ’’, ‘‘ … ”", () => {
    const duzelt = iskelet(sonuc("ilamın sonuç kısmındaki “ davacıdan alınarak davalıya ödenmesine “ sözlerinin çıkarılarak yerine “ davalıdan alınarak davacıya ödenmesine “ sözlerinin yazılmasına, maddi hatanın DÜZELTİLMESİNE,", KAPANIS)).hukum;
    expect(duzelt).toMatch(/maddi hatanın DÜZELTİLMESİNE$/);
    expect(duzelt).not.toMatch(/ödenmesine;/);
    for (const [ac, kapa] of [["‘’", "’’"], ["‘‘", "”"], ["''", "''"]]) {
      const { hukum } = iskelet(sonuc(`hükmün açıklanan nedenle tebliğnameye aykırı olarak BOZULMASINA, hüküm fıkrasından ${ac}53/1. maddesinin UYGULANMASINA${kapa} ilişkin bölüm çıkarılarak hükmün DÜZELTİLEREK ONANMASINA,`, KAPANIS));
      expect(hukum, ac).toMatch(/BOZULMASINA; /);
      expect(hukum, ac).not.toMatch(/UYGULANMASINA;/);
    }
  });
});

describe("üyenin oyu, tebliğname, savcı düşüncesi, alt mahkemenin fıkrası ve talep kalem değildir", () => {
  const KAPANIS = "12.11.2026 gününde karar verildi.";
  const GOVDE = `Dosya incelendi, gereği düşünüldü: ${DOLGU}`;
  const sonuc = (hukum: string): string => `${GOVDE}\nSONUÇ: ${hukum} ${KAPANIS}`;

  test.each([
    ["… dair karşı oyu", "Hükmün ONANMASINA, Üye A.B.'nin hükmün BOZULMASINA, dosyanın yerel mahkemesine gönderilmesine dair karşı oyu ve oyçokluğuyla,"],
    ["oy vermiştir", "Hükmün ONANMASINA, Üye A.B. hükmün BOZULMASINA oy vermiştir, oyçokluğuyla,"],
    ["iki üye", "Hükmün ONANMASINA, Başkan C.D. ile Üye A.B.'nin hükmün BOZULMASINA, dosyanın iadesine yönelen muhalefetleriyle, oyçokluğuyla,"],
    ["ayrı görüşlü iki üye", "Hükmün ONANMASINA, Üye C.D.'nin cezanın indirilmesine, Üye A.B.'nin hükmün BOZULMASINA yönelen karşı oyları ve oy çokluğuyla,"],
    ["ilkinin görüşü uzun iki üye", "Hükmün ONANMASINA, Üye C.D.'nin sanık hakkında hükmolunan hapis cezasının yarı oranında İNDİRİLMESİNE, Üye A.B.'nin hükmün BOZULMASINA yönelen karşı oyları ve oy çokluğuyla,"],
    ["parantez içinde görüş", "Hükmün ONANMASINA (Üye A.B. hükmün BOZULMASINA, dosyanın iadesine karar verilmesi görüşündedir), oyçokluğuyla,"],
    ["parantez içinde karşı oy", "Hükmün ONANMASINA, (Karşı oy: Üye A.B., hükmün BOZULMASINA), oyçokluğuyla,"],
    ["bu görüşe katılmayan", "Hükmün ONANMASINA, Üye A.B. (hükmün BOZULMASINA) bu görüşe katılmamıştır, oyçokluğuyla,"],
  ])("üyenin oyu: %s", (_ad, hukum) => {
    for (const metin of [sonuc(hukum), `${GOVDE} ${hukum} ${KAPANIS}`]) {
      const s = iskelet(metin);
      expect(s.hukum).toBe("Hükmün ONANMASINA; …");
      expect(s.metin).toContain("\nKarşı oy var");
    }
  });

  // Başkasının sözünü ayıran kural yanılırsa kararın kendi hükmü düşer ve özet ters okunabilir. Atılan parçada hüküm fiili varsa özet bunu sondaki "; …" ile söyler.
  describe("başkasının sözü diye atılan parçada hüküm fiili varsa özetin sonuna '; …' gelir", () => {
    const OY = "Üye C.D.'nin karşı oyuyla ve oyçokluğuyla,";

    test.each([
      ["üyenin adı kararın hükmünde", `Davanın REDDİNE, Üye A.B. yönünden davanın KABULÜNE, ${OY}`, "Davanın REDDİNE; …"],
      ["Başlık Yazımlı sıradan ad", `Davanın reddine, Başkan Yardımcılığı işleminin iptaline, ${OY}`, "Davanın reddine; …"],
      ["parantez", "Davanın reddine, (üye seçiminin iptaline), oybirliğiyle,", "Davanın reddine; …"],
      ["iki oyun ikincisinde", `Davanın REDDİNE, Üye E.F.'nin karşı oyuyla, birleşen davanın REDDİNE, Üye A.B. yönünden davanın KABULÜNE, ${OY}`, "Davanın REDDİNE; birleşen davanın REDDİNE; …"],
      ["kapanıştan önceki cümlede", "Davanın REDDİNE, Üye A.B. yönünden davanın KABULÜNE, Üye C.D.'nin karşı oyuyla.\nBirleşen davanın KABULÜNE, oybirliğiyle,", "Davanın REDDİNE; Birleşen davanın KABULÜNE; …"],
      ["kapanıştan önceki cümlede, küçük harfle", "Davanın reddine, Üye A.B. yönünden davanın kabulüne, Üye C.D.'nin karşı oyuyla.\nBirleşen davanın kabulüne, oybirliğiyle,", "Davanın reddine; Birleşen davanın kabulüne; …"],
      ["yazılmayan yan kalemin içinde", "Davanın KABULÜNE, ortaklıktan çıkarılmasına, payın tahsiline dair önceki kararın kesinleşme şerhinin tebliğine, oybirliğiyle,", "Davanın KABULÜNE; …"],
      ["üyenin gerçekten kendi oyu (gereksiz ama zararsız)", "Hükmün ONANMASINA, Üye A.B.'nin hükmün BOZULMASINA dair karşı oyuyla ve oyçokluğuyla,", "Hükmün ONANMASINA; …"],
    ])("%s", (_ad, hukum, beklenen) => {
      expect(iskelet(sonuc(hukum)).hukum).toBe(beklenen);
    });

    test.each([
      ["'muhalefet' suç adında", "Üye A.B.'nin raporu üzerine hükmün ONANMASINA, 2863 sayılı Kanuna muhalefet suçundan kurulan hükmün BOZULMASINA, oybirliğiyle,"],
      ["tebliğname", "Tebliğnamede onama istenmiş ise de hükmün BOZULMASINA, istenen teminatın iadesine, diğer temyiz isteminin REDDİNE, oybirliğiyle,"],
      ["özneli liste", "Davacı vekili; 1- eksik inceleme yapıldığını ileri sürmüş ise de davanın REDDİNE, ek karar verilmiş olduğundan fazlaya ilişkin istemin KABULÜNE, oybirliğiyle,"],
      ["unvansız muhalif", "A.B.'nin talebi yönünden davanın REDDİNE, şeklinde farklı gerekçeyle fazlaya ilişkin istemin KABULÜNE, oybirliğiyle,"],
    ])("kararın kendi hükmü yutulursa: %s", (_ad, hukum) => {
      expect(iskelet(sonuc(hukum)).hukum).toMatch(/; …$/);
    });

    test("başlıksız kararda önceki cümlede kalan büyük harfli asıl hüküm de söylenir", () => {
      const govde = (hukum: string): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, hukum, "Fazlaya ilişkin tazminat isteminin REDDİNE, 12.11.2026 gününde karar verildi."].join("\n");
      expect(iskelet(govde("Üye A.B.'nin ihraç kararının İPTALİNE, Üye C.D.'nin karşı oyuyla ve oyçokluğuyla.")).hukum).toMatch(/isteminin REDDİNE; …$/);
      const yalin = (hukum: string): string => govde(hukum).replace("Fazlaya ilişkin tazminat", "Tazminat"); // "fazlaya ilişkin … reddi" kendi başına da imlenir
      expect(iskelet(yalin("Üye A.B.'nin ihraç kararının İPTALİNE, Üye C.D.'nin karşı oyuyla ve oyçokluğuyla.")).hukum).toBe("Tazminat isteminin REDDİNE; …");
      expect(iskelet(yalin("Üye A.B.'nin ihraç kararı yerindedir, Üye C.D.'nin karşı oyuyla ve oyçokluğuyla.")).hukum).toBe("Tazminat isteminin REDDİNE");
    });

    test("atılan parçada hüküm yoksa ya da yalnız dosya işlemi varsa im de yoktur", () => {
      for (const gorus of ["", "gerekçeye ilişkin ", "dosyanın iadesine dair "]) expect(iskelet(sonuc(`Hükmün ONANMASINA, Üye A.B.'nin ${gorus}karşı oyuyla ve oyçokluğuyla,`)).hukum, gorus).toBe("Hükmün ONANMASINA");
    });
  });

  // Anayasa Mahkemesinin eski yazımı: muhalifler "Üye" sözü olmadan, adlarıyla sıralanır.
  test.each([
    ["görüşü parantezde", "Ayşe B. Örnek'in (eksiklikler giderilmeden karara yer olmadığı biçiminde bir karar verilmesine olanak bulunmadığı) yolundaki karşıoyuyla ve oyçokluğuyla,"],
    ["'… karar verilmesi gerektiği yolundaki'", "Ayşe B. Örnek'in kuralın iptaline karar verilmesi gerektiği yolundaki karşıoyuyla ve oyçokluğuyla,"],
    ["iki fiilli görüş", "Ayşe B. Örnek'in kuralın iptaline, yürürlüğün durdurulmasına ilişkin karşıoyu ve oyçokluğuyla,"],
    ["iki üye", "Ayşe B. Örnek ve Can D. Deneme'nin kuralın İPTALİNE dair karşı oylarıyla ve oyçokluğuyla,"],
    ["soyadı büyük harfli üç üye", "Emine ÖRNEK, Can DENEME ile Ece B. TASLAK'ın kuralın İPTALİNE karar verilmesi yönündeki karşıoyları ve OYÇOKLUĞUYLA,"],
    ["adı silinmiş üyeler", "... ve ...'ın kuralın iptaline, yürürlüğün durdurulmasına ilişkin karşı oyları ve oy çokluğuyla,"],
    ["adı silinmiş tek üye", "...'ın kuralın iptaline, yürürlüğün durdurulmasına ilişkin karşı oyu ve oyçokluğuyla,"],
    ["baş harfleriyle yazılmış üye", "A.B.'nin kuralın iptaline, yürürlüğün durdurulmasına ilişkin karşı oyu ve oyçokluğuyla,"],
    ["'… yönelen karşı oyu'", "Ayşe B. Örnek'in kuralın iptaline, yürürlüğün durdurulmasına yönelen karşı oyu ve oyçokluğuyla,"],
    ["'… şeklindeki karşı oyu'", "Ayşe B. Örnek'in kuralın iptaline, yürürlüğün durdurulmasına karar verilmesi gerektiği şeklindeki karşı oyu ve oyçokluğuyla,"],
    ["değişik gerekçe", "Ayşe B. Örnek'in kuralın iptaline, yürürlüğün durdurulmasına ilişkin değişik gerekçesi ve oyçokluğuyla,"],
    ["görüşü ile", "Ayşe B. Örnek'in kuralın iptaline, yürürlüğün durdurulmasına ilişkin görüşü ile ve oyçokluğu ile,"],
    ["kaynakta kesme işareti düşmüş ad", "Ayşe B. Örnek in kuralın iptaline, yürürlüğün durdurulmasına ilişkin karşıoyu ve oyçokluğuyla,"],
    ["görüşün içinde kurum adı", "Ayşe B. Örnek'in kuralın iptaline, Türkiye Büyük Millet Meclisi'nin bilgilendirilmesine ilişkin karşıoyu ile ve oyçokluğu ile,"],
  ])("üyenin oyu, 'Üye' sözü olmadan: %s", (_ad, oy) => {
    const HUKUM = "5. maddenin Anayasa’ya aykırı olmadığına ve itirazın REDDİNE";
    for (const ayrac of [", ", " "]) {
      const s = iskelet(sonuc(`${HUKUM}${ayrac}${oy}`), AYM);
      expect(s.hukum).toBe(`${HUKUM}; …`);
      expect(s.metin).toContain("\nKarşı oy var");
      expect(iskelet(sonuc(`${HUKUM}${ayrac}${oy} 6. maddenin iptal isteminin REDDİNE,`), AYM).hukum).toBe(`${HUKUM}; 6. maddenin iptal isteminin REDDİNE; …`);
    }
  });

  describe("sahibi yazılmamış karşı oyun istediği hüküm kararın hükmü değildir, önündekini de yutmaz", () => {
    test.each([
      ["davanın kabulü yönündeki karşı oy ve oyçokluğuyla"],
      ["davanın reddi gerektiği yolundaki karşı oy ve oyçokluğuyla"],
      ["davanın kabulü gerektiği görüşündeki azlık oyuyla ve oyçokluğuyla"],
      ["kararın onanması yönündeki muhalefet ve oyçokluğuyla"],
    ])("arada: %s", (oy) => {
      expect(iskelet(sonuc(`üye seçiminin iptaline, ${oy}, hükmün bozulmasına,`)).hukum).toBe("üye seçiminin iptaline; hükmün bozulmasına");
      expect(iskelet(sonuc(`Üye seçiminin İPTALİNE, ${oy}, hükmün BOZULMASINA,`)).hukum).toBe("Üye seçiminin İPTALİNE; hükmün BOZULMASINA");
    });

    test.each([
      ["davanın KABULÜNE dair karşı oy ve oyçokluğuyla"],
      ["davanın kabulüne ilişkin karşı oy ve oyçokluğuyla"],
      ["davanın kabulüne karar verilmesi gerektiği yönündeki karşı oy ve oyçokluğuyla"],
      ["davanın kabulüne yönelik azınlık oyu ve oyçokluğuyla"],
    ])("sonda: %s", (oy) => {
      expect(iskelet(sonuc(`Davanın REDDİNE, ${oy},`)).hukum).toBe("Davanın REDDİNE; …");
      expect(iskelet(sonuc(`Davanın reddine, ${oy},`)).hukum).toBe("Davanın reddine; …");
    });

    test("karşı oyun kaç kalemi istediği belli değilse özet yazılmaz", () => {
      for (const hukum of ["Davanın REDDİNE, davanın KABULÜNE, alacağın TAHSİLİNE dair karşı oy ve oyçokluğuyla,", "davanın kabulüne, alacağın tahsiline dair karşı oy ve oyçokluğuyla, hükmün bozulmasına,"]) expect(iskelet(sonuc(hukum)).hukum, hukum).toBe(BULUNAMADI.slice("Hüküm özeti: ".length));
      expect(iskelet(sonuc("1-Davanın REDDİNE,\n2-Birleşen davanın KABULÜNE, davanın REDDİNE dair karşı oy ve oyçokluğuyla,")).hukum).toBe("Davanın REDDİNE; Birleşen davanın KABULÜNE; …");
    });

    test("hüküm istemeyen karşı oy kaydı ve 'muhalefet' suçu kararın hükmünü düşürmez", () => {
      for (const oy of ["Üye Ayşe Örnek'in karşı oyuyla", "Ayşe Örnek'in gerekçeye ilişkin karşı oyuyla"]) expect(iskelet(sonuc(`Hükmün BOZULMASINA ${oy},`)).hukum, oy).toBe("Hükmün BOZULMASINA");
      expect(iskelet(sonuc("Hükmün BOZULMASINA, gerekçeye ilişkin karşı oyla ve oyçokluğuyla,")).hukum).toBe("Hükmün BOZULMASINA");
      const muhalefet = "Sanığın BERAATİNE, hükmün bu suça yönelik muhalefet hükmü yönünden ONANMASINA";
      expect(iskelet(sonuc(`${muhalefet},`)).hukum).toBe(muhalefet.replace(", ", "; "));
    });
  });

  test("karşı oyun sahibi en yakın kişi adıdır; tarafın adı ve içeriği yazılmamış karşı oy kararın hükmünü örtmez", () => {
    for (const oy of ["Ayşe B. ÖRNEK'in mahkûmiyet gerektiği yolundaki karşı oyuyla ve oyçokluğuyla,", "Ayşe B. ÖRNEK'in karşı oyuyla ve oyçokluğuyla,", "karşı oy ve oyçokluğuyla,", "Ayşe Örnek in mahkûmiyet gerektiği yolundaki karşı oyuyla ve oyçokluğuyla,", "Üye Ayşe Örnek in mahkûmiyete ilişkin karşı oyuyla ve oyçokluğuyla,"])
      for (const taraf of ["Sanık", "sanık", "davacı vekili Av."]) expect(iskelet(sonuc(`${taraf} Can DENEME'nin BERAATİNE, ${oy}`)).hukum, oy).toBe(`${taraf} Can DENEME'nin BERAATİNE`);
    // sahibi okunamayan karşı oy, daha önceki bir ada bağlanmaz
    const SAHIPSIZ = "ret gerektiği yolundaki karşı oyla ve oyçokluğuyla,";
    for (const [hukum, beklenen] of [
      [`Sanık Can DENEME'nin BERAATİNE, ${SAHIPSIZ}`, "Sanık Can DENEME'nin BERAATİNE"],
      [`Hazine'nin davasının KABULÜNE, ${SAHIPSIZ}`, "Hazine'nin davasının KABULÜNE"],
      [`1- Can DENEME'nin isteminin KABULÜNE,\n2- karşı davanın KABULÜNE, ${SAHIPSIZ}`, "Can DENEME'nin isteminin KABULÜNE; karşı davanın KABULÜNE"],
      [`Can DENEME'nin itirazı yerindedir. Davanın KABULÜNE, ${SAHIPSIZ}`, "Davanın KABULÜNE"],
      [`Davanın KABULÜNE, Ayşe B. ÖRNEK'in ret gerektiği yolundaki karşı oyuyla, birleşen davanın KABULÜNE, ${SAHIPSIZ}`, "Davanın KABULÜNE; birleşen davanın KABULÜNE"],
      ["Can DENEME'nin davasının KABULÜNE, Üye Ayşe ÖRNEK davanın reddine ilişkin karşı oyuyla, oyçokluğuyla,", "Can DENEME'nin davasının KABULÜNE; …"],
      ["Can DENEME'nin isteminin KABULÜNE, bilirkişinin zararın varlığına ilişkin görüşü ile bağlı kalınarak zararın TAZMİNİNE,", "Can DENEME'nin isteminin KABULÜNE; bilirkişinin zararın varlığına ilişkin görüşü ile bağlı kalınarak zararın TAZMİNİNE"],
    ] as const) expect(iskelet(sonuc(hukum)).hukum, hukum).toBe(beklenen);
  });

  test("üyenin oyundan sonraki kalem kararındır; üyenin oyu onun metnine de girmez", () => {
    expect(iskelet(sonuc("Davanın KABULÜNE, Üye A.B. davanın REDDİNE oy vermiştir, taşınmazın davacı adına TESCİLİNE, oyçokluğuyla,")).hukum).toBe("Davanın KABULÜNE; taşınmazın davacı adına TESCİLİNE; …");
    expect(iskelet(sonuc("Tebliğname'ye uygun olarak, Üye A.B.'nin suçun oluşmadığına ve hükmün bozulmasına ilişkin karşı oyu ve oy çokluğuyla, HÜKMÜN ONANMASINA,")).hukum).toBe("Tebliğname'ye uygun olarak, HÜKMÜN ONANMASINA; …");
    for (const uyeler of ["sayın Üye C.D., Üye A.B.'nin", "Üye C.D., Üye E.F., Üye A.B.'nin", "Üye E.F. ve Üye A.B.", "Üye C.D. ve G.H. ile Üye A.B.'nin"]) expect(iskelet(sonuc(`İtirazın ${uyeler} karşı oyları ve oy çokluğuyla REDDİNE,`)).hukum, uyeler).toBe("İtirazın REDDİNE");
    for (const uye of ["üye A.B.'nin", "sayın Üye Ayşe ÖRNEK'in", "Başkan vekili Ayşe ÖRNEK ile üye ...'ın", "sayın Başkan vekili Ayşe Nur ÖRNEK DENEME ile üye ...'ın"])
      expect(iskelet(sonuc(`Sanığın tahliye talebinin ${uye} sanığın tahliyesine karar verilmesi gerektiğine yönelen karşı oyu ve oy çokluğuyla, REDDİNE,`)).hukum, uye).toBe("Sanığın tahliye talebinin REDDİNE; …");
  });

  test("kararın kendi hükmü üyenin adına ya da 'üye' sözüne komşu diye düşmez", () => {
    expect(iskelet(`${GOVDE} Üye A.B. tarafından hazırlanan rapor okundu, yerinde görülmeyen itirazların reddiyle hükmün ONANMASINA, Üye C.D.'nin karşı oyuyla, oyçokluğuyla, ${KAPANIS}`).hukum).toMatch(/hükmün ONANMASINA$/);
    expect(iskelet(sonuc("Davacının kooperatife üye olduğunun TESPİTİNE, Üye C.D.'nin karşı oyu ve oyçokluğuyla,")).hukum).toBe("Davacının kooperatife üye olduğunun TESPİTİNE");
    expect(iskelet(sonuc("Davacının KOOPERATİFE ORTAK VE ÜYE OLDUĞUNUN TESPİTİNE, Üye C.D.'nin karşı oyu ve oyçokluğuyla,")).hukum).toBe("Davacının KOOPERATİFE ORTAK VE ÜYE OLDUĞUNUN TESPİTİNE");
    expect(iskelet(sonuc("Üye A.B. tarafından hazırlanan rapor okundu. Hükmün ONANMASINA, C.D.'nin karşı oyu ve oyçokluğuyla,")).hukum).toBe("Hükmün ONANMASINA");
    expect(iskelet(sonuc("Davanın KABULÜNE, Üye A.B.'nin karşı oyuyla, fazlaya ilişkin talebin REDDİNE, Üye C.D.'nin karşı oyuyla,")).hukum).toBe("Davanın KABULÜNE; fazlaya ilişkin talebin REDDİNE");
  });

  // Karşı oy sahibinin önündeki "üye …" sözü bir üye adı değil de kararın hükmüyse düşmemeli: iptal kararı "ret", karışık karar "onama" diye okunurdu.
  describe("sıradan 'üye' sözü karşı oy sahibinin önündeki üye sanılmaz", () => {
    const OY = "Üye A.B.'nin karşı oyuyla ve oyçokluğuyla,";
    const IPTAL = `Yönetim kurulu üye seçiminin iptaline, ${OY} fazlaya ilişkin istemin reddine,`;
    const BOZMA = `Sanık C.D. hakkındaki hükmün ONANMASINA, üyeler hakkındaki hükmün BOZULMASINA, ${OY}`;

    test.each([
      [IPTAL, "Yönetim kurulu üye seçiminin iptaline; fazlaya ilişkin istemin reddine"],
      [BOZMA, "Sanık C.D. hakkındaki hükmün ONANMASINA; üyeler hakkındaki hükmün BOZULMASINA"],
      [`Davanın reddine, başkan seçiminin iptaline ve Başkan C.D. ile ${OY} harcın iadesine,`, "Davanın reddine; başkan seçiminin iptaline"],
      [`Başkan seçiminin iptaline ve Başkan C.D., ${OY} fazlaya ilişkin istemin reddine,`, "Başkan seçiminin iptaline ve fazlaya ilişkin istemin reddine"],
      [`Davacının üye kaydının, ${OY} terkinine,`, "Davacının üye kaydının, terkinine"],
      [trBuyuk(IPTAL), "YÖNETİM KURULU ÜYE SEÇİMİNİN İPTALİNE; FAZLAYA İLİŞKİN İSTEMİN REDDİNE"],
    ])("%s", (hukum, beklenen) => {
      expect(iskelet(sonuc(hukum)).hukum).toBe(beklenen);
    });

    test.each([
      trBuyuk(BOZMA),
      `Davanın KABULÜNE, ${trBuyuk("üye seçiminin iptaline,")} ${OY}`,
      trBuyuk("Davanın kabulüne, üye seçiminin iptaline, oyçokluğuyla (karşı oy: başkan),"),
      trBuyuk("Hükmün onanmasına, Üye Ayşe Örnek hükmün bozulmasına oy vermiştir,"),
    ])("tümü büyük harfli metinde 'ÜYE' sözünün ad mı olduğu anlaşılmaz, ardında hüküm varsa susulur: %s", (hukum) => {
      expect(iskelet(sonuc(hukum)).metin).toContain(BULUNAMADI);
    });

    test("tümü büyük harfli karşı oyda hüküm fiili yoksa kuşku da yoktur", () => {
      expect(iskelet(sonuc(trBuyuk("Hükmün onanmasına, Üye Ayşe Örnek ve Üye C.D.'nin karşı oyuyla ve oyçokluğuyla,"))).hukum).toBe("HÜKMÜN ONANMASINA");
    });
  });

  test.each([
    ["tebliğnamedeki düşünceye katılınmamış", "Yargıtay Cumhuriyet Başsavcılığının tebliğnamesinde hükmün BOZULMASINA, sanığın tahliyesine ilişkin düşüncesine katılınmamıştır."],
    ["tebliğnamede istenmiş", "Tebliğnamede hükmün BOZULMASINA, dosyanın iadesine karar verilmesi istenmiştir."],
    ["savcının düşüncesi satırı", "Savcının düşüncesi: Kararın BOZULMASINA, dosyanın iadesine."],
    ["Danıştay savcısının düşüncesi, metni alt satırda", "DANIŞTAY SAVCISI A.B.'NİN DÜŞÜNCESİ :\nTemyiz isteminin KABULÜNE, kararın BOZULMASINA."],
  ])("başkasının görüşü: %s", (_ad, gorus) => {
    expect(iskelet(`${GOVDE}\n${gorus}\nYerinde görülmeyen itirazların reddiyle hükmün ONANMASINA, ${KAPANIS}`).hukum).toBe("Yerinde görülmeyen itirazların reddiyle hükmün ONANMASINA");
  });

  test("'Tetkik Hâkiminin açıklamaları dinlendikten sonra gereği görüşüldü:' mahkemenin sözünü açar, görüş etiketi değildir", () => {
    const giris = "Karar veren Danıştay Altıncı Dairesince, Tetkik Hâkiminin açıklamaları dinlendikten ve dosyadaki belgeler incelendikten sonra gereği görüşüldü:";
    for (const ara of [" ", "\n"]) expect(iskelet(`${GOVDE}\n${giris}${ara}Temyiz isteminin REDDİNE,\nkararın ONANMASINA, ${KAPANIS}`).hukum).toBe("Temyiz isteminin REDDİNE; kararın ONANMASINA");
  });

  test("sahibi savcı, hâkim ya da tebliğname olmayan 'görüşü:' satırı kararındır", () => {
    expect(iskelet(`${GOVDE}\nDairemizin görüşü: Yerinde görülmeyen temyiz isteminin REDDİNE,\nhükmün ONANMASINA, ${KAPANIS}`).hukum).toMatch(/Yerinde görülmeyen temyiz isteminin REDDİNE; hükmün ONANMASINA$/);
  });

  test("tebliğnameye uygun ya da aykırı verilen hüküm kararındır", () => {
    for (const hukum of [
      "Hükmün tebliğnamedeki isteme uygun olarak ONANMASINA; sanığın tahliye talebinin REDDİNE",
      "Hükmün tebliğnamede belirtildiği üzere BOZULMASINA; sanığın istenmesi hâlinde TAHLİYESİNE",
      "Tebliğnamedeki onama düşüncesine katılınmayarak hükmün BOZULMASINA",
      "Tebliğnamede bu suç hakkında görüş bildirilmediği anlaşılmakla dosyanın incelenmeksizin İADESİNE",
    ]) expect(iskelet(`${GOVDE}\n${hukum.replaceAll(";", ",")}, ${KAPANIS}`).hukum).toBe(hukum);
  });

  test("gövdede aktarılan numaralı alt mahkeme fıkrası yazılmaz; dairenin kendi kısmi hükmü yazılır", () => {
    const fikra = "1-Davanın KABULÜNE,\n2-Fazlaya ilişkin istemin REDDİNE,\n3-Taşınmazın davacı adına TESCİLİNE,\n";
    expect(iskelet(`${GOVDE} Mahkemece;\n${fikra}Temyiz incelemesi sonunda hükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Temyiz incelemesi sonunda hükmün BOZULMASINA");
    expect(iskelet(`${GOVDE} Temyize konu kararda;\n1-Davanın REDDİNE,\n2-Masrafın davacıdan alınmasına,\nTemyiz incelemesi sonunda hükmün ONANMASINA, ${KAPANIS}`).hukum).toBe("Temyiz incelemesi sonunda hükmün ONANMASINA"); // "; …" de yok: ret kararın değil
    expect(iskelet(`${GOVDE} Mahkemece;\n1-Davanın KABULÜNE,\n2-Davalının yerinde görülmeyen temyiz itirazlarının REDDİNE,\n3-hükmün ONANMASINA, ${KAPANIS}`).hukum).toBe("Davalının yerinde görülmeyen temyiz itirazlarının REDDİNE; hükmün ONANMASINA");
    expect(iskelet(`${GOVDE} Mahkemece;\n1-Davanın KABULÜNE,\n2-Davalının temyiz itirazlarına gelince;\nhükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Davalının temyiz itirazlarına gelince; hükmün BOZULMASINA");
    expect(iskelet(`${GOVDE} Yerel mahkemece;\n1-Sanığın BERAATİNE, eşyanın iadesine,\n2-Tahliyesine, müsadereye,\nTemyiz incelemesi sonunda hükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Temyiz incelemesi sonunda hükmün BOZULMASINA");
    expect(iskelet(`${GOVDE} Yerel mahkemece;\n1-Sanığın BERAATİNE,\nTemyiz incelemesi sonunda hükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Temyiz incelemesi sonunda hükmün BOZULMASINA");
    expect(iskelet(`${GOVDE}\n1- Başsavcılığın kanun yararına bozma isteminin KABULÜNE,\n2- Mahkeme kararının BOZULMASINA, ${KAPANIS}`).hukum).toBe("Başsavcılığın kanun yararına bozma isteminin KABULÜNE; Mahkeme kararının BOZULMASINA");
    expect(iskelet(`${GOVDE}\n1- Katılanın temyiz isteminin 317. maddesi uyarınca REDDİNE,\n2- Sanığın temyizine gelince; hükmün BOZULMASINA, ${KAPANIS}`).hukum).toMatch(/317\. maddesi uyarınca REDDİNE; .*hükmün BOZULMASINA$/);
  });

  test("talep dizisi tek kalemdir: 'tapu kaydının iptaline, taşınmazın adına tesciline ilişkin davasının REDDİNE'", () => {
    for (const talep of [
      "Davacının tapu kaydının iptaline, taşınmazın adına tesciline ilişkin davasının REDDİNE",
      "Davacının tapu kaydının İPTALİNE, taşınmazın adına TESCİLİNE ilişkin davasının REDDİNE",
      "Davacının işe iadesine, boşta geçen süre ücretinin tahsiline yönelik isteminin REDDİNE",
      "Tapu kaydının iptaline, taşınmazın davacı adına tesciline, bedelin tahsiline ilişkin davanın REDDİNE",
      "Davacı tarafından açılan ve kaydın iptaline, taşınmazın tesciline yönelik bulunan davanın REDDİNE",
      "Başvurucunun tahliyesine, tazminat ödenmesine ilişkin başvurusunun REDDİNE",
      "Borçlunun haczin kaldırılmasına, takibin iptaline ilişkin şikâyetinin REDDİNE",
      "Sanığın beraatine, eşyanın iadesine yönelik temyiz itirazlarının REDDİNE",
      "Sanığın beraatine, eşyanın iadesine yönelik temyizinin REDDİNE",
      "Sanığın beraatine, eşyanın iadesine yönelik istinafının REDDİNE",
      "Ruhsatın iptaline, işyerinin kapatılmasına ilişkin işlemin iptaline",
      "Ruhsatın İPTALİNE, işyerinin KAPATILMASINA ilişkin dava konusu işlemlerin İPTALİNE",
    ]) {
      expect(iskelet(sonuc(`${talep}, ${KAPANIS}`)).hukum, talep).toBe(talep);
      const kucuk = talep.replace(/ REDDİNE$/, " reddine");
      expect(iskelet(sonuc(`${kucuk}, ${KAPANIS}`)).hukum, kucuk).toBe(kucuk);
    }
    expect(iskelet(sonuc("İtirazın iptaline, davacının fazlanın tahsiline ilişkin talebinin reddine,")).hukum).toBe("İtirazın iptaline; davacının fazlanın tahsiline ilişkin talebinin reddine");
    expect(iskelet(sonuc("Görev itirazının reddine, alacağın tahsiline ilişkin davanın kabulüne,")).hukum).toBe("Görev itirazının reddine; alacağın tahsiline ilişkin davanın kabulüne");
    expect(iskelet(sonuc("Sanığın temyiz isteminin reddine, beraat hükmünün bozulmasına yönelik temyiz itirazlarının reddine, hükmün ONANMASINA,")).hukum).toBe(
      "Sanığın temyiz isteminin reddine; beraat hükmünün bozulmasına yönelik temyiz itirazlarının reddine; hükmün ONANMASINA",
    );
  });

  test("küçük harfli iki fiil, ardında büyük harfli hüküm: dizi, bağlandığı adın içeriğidir ('ruhsatının iptaline, işyerinin kapatılmasına ilişkin işlemin İPTALİNE')", () => {
    for (const hukum of [
      "Davacının ruhsatının iptaline, işyerinin kapatılmasına ilişkin işlemin İPTALİNE",
      "Ruhsatın iptaline, işyerinin mühürlenmesine ilişkin dava konusu işlemin İPTALİNE",
      "Kaydın iptaline, taşınmazın tesciline, bedelin tahsiline ilişkin sözleşmenin FESHİNE",
      "Haczin kaldırılmasına ve takibin iptaline ilişkin şikâyetin REDDİNE",
      "Haczin kaldırılması ile takibin iptaline yönelik itirazın REDDİNE",
      "Alacağın tahsiline, faizin işletilmesine dair icra emrinin İPTALİNE",
      "Davacının tapu kaydının iptaline, taşınmazın adına tesciline yönelik talebi yerinde görülmediğinden, davanın REDDİNE",
      "Tapu kaydının iptaline, taşınmazın tesciline yönelik talep yerinde görülmediğinden, davanın REDDİNE",
    ]) expect(iskelet(sonuc(`${hukum},`)).hukum, hukum).toBe(hukum);
    // Mahkemenin tipik fiili, araya giren talep sahibi ve büyük harfli ilk fiil: baştaki kararın kendi hükmüdür.
    for (const [ilk, ikinci] of [
      ["Davanın kabulüne", "ruhsatın iptaline ilişkin işlemin İPTALİNE"],
      ["İtirazın iptaline", "davacının fazlanın tahsiline ilişkin talebinin REDDİNE"],
      ["Yönetmeliğin 5. maddesinin İPTALİNE", "davacının başarısız sayılmasına ilişkin işlemin İPTALİNE"],
    ]) expect(iskelet(sonuc(`${ilk}, ${ikinci},`)).hukum, ilk).toBe(`${ilk}; ${ikinci}`);
    // Hüküm başka bir kalemdeyse dizi ona bağlı değildir: baştaki fiil sessizce düşmez.
    for (const ayrac of [";\n2- ", "; ", ",\n", "\n2- "]) expect(iskelet(sonuc(`Haczin kaldırılmasına, teminatın iadesine ilişkin olarak${ayrac}Şikâyetin REDDİNE,`)).hukum, ayrac).toMatch(/^Haczin kaldırılmasına; .*Şikâyetin REDDİNE$/);
    // Kalem etiketi, ardından gelen hükme bağlıdır.
    expect(iskelet(sonuc("Ruhsatın iptaline, işyerinin kapatılmasına ilişkin istem yönünden:\nDavanın REDDİNE,")).hukum).toBe("Ruhsatın iptaline, işyerinin kapatılmasına ilişkin istem yönünden: Davanın REDDİNE");
    expect(iskelet(sonuc("Ruhsatın iptaline, işyerinin kapatılmasına ilişkin istem yönünden:\nDavanın reddine,\nKaydın silinmesine, belgenin iadesine ilişkin işlemin İPTALİNE,")).metin).toContain(BULUNAMADI);
    // Satır sonu cümlenin ortasına da düşer: bağ sürer.
    expect(iskelet(sonuc("Ruhsatın iptaline, işyerinin kapatılmasına ilişkin\nişlemin İPTALİNE,")).hukum).toBe("Ruhsatın iptaline, işyerinin kapatılmasına ilişkin işlemin İPTALİNE");
    expect(iskelet(sonuc("Ruhsatın iptaline, işyerinin kapatılmasına ilişkin\nişlemin iptaline,")).hukum).toBe("Ruhsatın iptaline, işyerinin kapatılmasına ilişkin işlemin iptaline");
  });

  test("idareye yapılan başvurunun reddi dava konusu işlemin içeriğidir: 'başvurusunun reddine, kaydının silinmesine ilişkin işlemin İPTALİNE'", () => {
    for (const hukum of [
      "Davacının başvurusunun reddine, kaydının silinmesine ilişkin işlemin İPTALİNE",
      "Davacının atanma talebinin reddine ve görevine son verilmesine ilişkin dava konusu işlemin İPTALİNE",
      ...["ödeme emrinin", "ihbarnamenin", "tarhiyatın", "işlemlerin"].map((ad) => `Davacının itirazının kısmen kabulüne, verginin tahsiline ilişkin ${ad} İPTALİNE`),
      "Davacının itirazının kabülüne, kaydının silinmesine ilişkin işlemin İPTALİNE",
      ...["düzeltme ve şikâyet başvurusunun", "sosyal yardım talebinin", "disiplin kurulu kararına itirazının", "yürütme kuruluna yaptığı başvurunun"].map((istem) => `Davacının ${istem} reddine, kaydının silinmesine ilişkin işlemin İPTALİNE`),
      "Dava konusu başvurunun reddine, kaydın silinmesine ilişkin işlemin İPTALİNE",
      "İmar planının onanmasına, parselin kamulaştırılmasına ilişkin işlemin İPTALİNE", // mahkemenin öbür tipik fiilleri de idarenin olabilir
      "Parsellerin birleştirilmesine, bedelin tahsiline ilişkin işlemin iptaline",
      "Dosyasının disiplin kuruluna gönderilmesine, görevinden alınmasına ilişkin işlemin İPTALİNE",
      "Davacının mahkeme kararının uygulanması istemiyle yaptığı başvurunun reddine, kaydının silinmesine ilişkin işlemin İPTALİNE", // nesne fiilin hemen önündedir
      "Davacının davanın açılmasından sonra verdiği dilekçenin reddine, kaydının silinmesine ilişkin işlemin İPTALİNE",
      // Nesne, fiilden önceki son tamlayandır; yargı sözü onun niteleyeninde de geçer.
      ...[
        "Davacının mahkeme kararına dayanarak yaptığı başvurusunun reddine", "Davacının adli yardım bürosuna yaptığı başvurusunun reddine", "Davacının temyiz aşamasında yaptığı başvurusunun reddine",
        "Davacının mahkeme harcının iadesi talebinin reddine", "Davanın açılmasından sonra sözleşmesinin yenilenmesinin reddine", "Davacının mahkeme kararıyla iade edilen ruhsatının kaldırılmasına",
        "Mahkeme kararı üzerine alınan disiplin kurulu kararının kaldırılmasına", "Hükmün kesinleşmesi üzerine davacının kaydının kaldırılmasına", "Davacının istinaf mahkemesindeki görevinin kaldırılmasına",
        "Belediye Encümeninin 12.03.2019 tarih ve 45 sayılı kararının kaldırılmasına", "İmar Dairesi Başkanlığı kararının kaldırılmasına", "Ankara 3. Asliye Hukuk Mahkemesinin kaldırılmasına",
        "Davacının dava açmasından sonra dosyasının disiplin kuruluna gönderilmesine", "Davacının mahkemeye sunduğu raporun sağlık kuruluna gönderilmesine", "Disiplin kurulu kararının onanmasına",
        "Kurulca verilen kararın kaldırılmasına", "Davalının memuriyetinin düşmesine", "Davacının başvurusunun kısmen kabulüne, kısmen reddine", "Hükümlünün cezaevine kabulüne", "Davacının başvurusunun, davalının görüşü alınarak kabulüne",
        "Davacının üyeliğe kabulüne", "Davacının ruhsatının dava sonuna kadar kaldırılmasına", "İlgili daire kararının kaldırılmasına", "Davacının dosyasının ilgili daireye gönderilmesine", "Anılan kararın kaldırılmasına", "Şikâyetin reddine", "Davacının şikâyetinin kabulüne", "Mahkeme kararının uygulanmamasına",
        ...["Disiplin kurulunun", "Değerlendirme Komisyonunun", "Belediye Encümeninin", "Belediye Meclisinin", "Sağlık Heyetinin", "İl Müdürlüğünün", "Daire Başkanlığının", "Bakanlığın", "Valiliğin", "İdarenin"].map((organ) => `${organ} 12.03.2019 tarih ve 45 sayılı kararının onanmasına`),
      ].map((ilk) => `${ilk}, görevine son verilmesine ilişkin işlemin İPTALİNE`),
      // İşlemin içeriğindeki son söz fiil sözlüğünde olmayabilir; işlem bir organın kararı da olur.
      ...["davacının ihracına", "davacının emekliye sevkine", "maaşından kesime", "para cezasına"].flatMap((son) => ["ilişkin", "dair", "yönelik"].map((bag) => `Davacının başvurusunun reddine, ${son} ${bag} işlemin İPTALİNE`)),
      ...["Disiplin Kurulu", "Belediye Encümeni", "Değerlendirme Komisyonu", "Belediye Meclisi"].map((organ) => `Davacının başvurusunun reddine, davacının ihracına ilişkin ${organ} kararının iptaline`),
      "Davacının başvurusunun reddine, davacının ihracına ilişkin İstanbul Valiliği İl Sağlık Müdürlüğü Denetim Birimi işleminin iptaline",
      "Davacının başvurusunun reddine, kaydının silinmesine ilişkin İstanbul Valiliği İl Sağlık Müdürlüğü Denetim Birimi işleminin İPTALİNE",
      "Davacının atanma isteminin reddine, görevine son verilmesine ilişkin işlemin iptaline",
      "Davacının şikâyetinin REDDİNE, kaydının SİLİNMESİNE ilişkin Bakanlık işleminin İPTALİNE",
      "Ruhsatın iptaline, işyerinin kapatılmasına ilişkin İstanbul Valiliği İl Sağlık Müdürlüğü Denetim Birimi işleminin iptaline", // kurum adı uzun
    ]) expect(iskelet(sonuc(`${hukum},`)).hukum, hukum).toBe(hukum);
    // Yargısal istemin kabulü ya da reddi kararın kendi hükmüdür.
    const islem = "ruhsatın iptaline ilişkin işlemin İPTALİNE";
    for (const ilk of [
      "Davanın kabulüne", "Temyiz isteminin kabulüne", "Davacının istinaf başvurusunun kabulüne", "Karar düzeltme isteminin kabulüne", "Kararın düzeltilmesi isteminin kabulüne", "Yürütmenin durdurulması isteminin reddine",
      "Mahkeme kararına yönelik itirazın kabulüne", "Ankara 3. İdare Mahkemesi kararının kaldırılmasına", "Kararın BOZULMASINA", "Kararın bozulmasına", "Hükmün kaldırılmasına",
      "Feri müdahale talebinin kabulüne", "Davacının davasının kabulüne", "Davaların birleştirilmesine", "Davanın tazminata ilişkin kısmının reddine", "Davanın, 2577 sayılı Kanun'un 15. maddesi uyarınca reddine",
      "Dava dilekçesinin reddine", "Temyiz talep dilekçesinin reddine", "İstinaf kanun yolu başvurusunun kabulüne", "Davalının istinafının kabulüne", "Davalının temyizinin kabulüne", "Mahkeme kararına karşı yapılan itirazın kabulüne",
      "Danıştay Onuncu Dairesinin 12.03.2019 tarih ve E:2018/1, K:2019/2 sayılı kararının kaldırılmasına", "Dairemiz kararının kaldırılmasına", "Temyize konu kararın kaldırılmasına", "İstinaf edilen kararın kaldırılmasına",
      "Kararın yargılama giderine ilişkin bölümünün bozulmasına", "İlamın bozulmasına", "Mahkemenin görevsizliğine", "Mahkemenin yetkisizliğine", "Hükümlerin bozulmasına", "Yargılamanın yenilenmesi isteminin kabulüne",
      "Yargılamanın iadesi talebinin kabulüne", "Temyiz istemli dilekçenin kabulüne", "İstinaf inceleme isteğinin kabulüne", "Temyize ilişkin istemin kabulüne", "İstinafa yönelik itirazın kabulüne",
      "Ankara 3. İdare Mahkemesi kararının 2577 sayılı Kanun'un 49. maddesi uyarınca bozulmasına", "Vergi Mahkemesinin 12/03/2019 gün ve E:2018/1 esas, K:2019/2 karar sayılı kararının kaldırılmasına", "Mahkemece verilen kararın kaldırılmasına", "İstinaf başvuru dilekçesinin kabulüne",
      // Nesne ile fiilin arasına giren, tamlayana benzeyen sözler nesne sanılmaz.
      ...["HMK'nın 114. maddesi uyarınca", "HUMKnun 7. maddesi uyarınca", "sözleşmenin 7. maddesi uyarınca", "2577 sayılı Kanun'un 15. maddesinin 1. fıkrasının (b) bendinin açık hükmü karşısında", "2577 sayılı Kanun'un 15. maddesinin (b) bendi uyarınca", "yönetmeliğin ilgili hükümleri uyarınca", "Samsun'daki taşınmaz yönünden", "incelenmeksizin",
        "kesin olarak", "süresinde açılmadığı için", "60 gün içinde açılmadığından", "bütün talepler yönünden", "uygun bulunmayan talep yönünden", "ilişkin olduğu dönem yönünden", "(2) numaralı davalı yönünden"].map((ara) => `Davanın ${ara} reddine`),
    ]) expect(iskelet(sonuc(`${ilk}, ${islem},`)).hukum, ilk).toBe(`${ilk}; ${islem}`);
    for (const yan of ["Duruşma yapılması isteminin reddine", "Duruşma açılması talebinin kabulüne", "Adli yardım talebinin kabulüne"]) expect(iskelet(sonuc(`${yan}, ${islem},`)).hukum, yan).toBe(islem); // yan karar yazılmaz
    expect(iskelet(sonuc(`Davanın kabulüne, davacının başvurusunun reddine, ${islem},`)).hukum).toBe(`Davanın kabulüne; davacının başvurusunun reddine, ${islem}`);
    for (const ilk of ["Dosyanın görevli idare mahkemesine gönderilmesine", "Dosyanın görevli mahkemeye tevdiine", "Dosyanın Danıştay Onuncu Dairesine gönderilmesine", "Davanın süre aşımı yönünden reddine", "Davanın 2577 sayılı Kanun'un 15. maddesi uyarınca reddine", "Temyiz isteminin süre aşımı nedeniyle reddine"]) expect(iskelet(sonuc(`${ilk}, ${islem},`)).hukum, ilk).toMatch(new RegExp(`(?:^|; )${islem}$`));
    // Organ kararının iptalinde de öyle; ana fiil kararın değilse baştaki de değildir.
    const organ = "davacının meslekten çıkarılmasına ilişkin Yüksek Disiplin Kurulu kararının iptaline";
    for (const ilk of ["Davanın kabulüne", "Temyiz isteminin kabulüne", "Hükmün kaldırılmasına"]) expect(iskelet(sonuc(`${ilk}, ${organ},`)).hukum, ilk).toBe(`${ilk}; ${organ}`);
    const anlati = `Mahkemece davanın kabulüne, ${organ} karar verildiğinden, istinaf başvurusunun reddine`;
    expect(iskelet(sonuc(`${anlati},`)).hukum).toBe(anlati);
    // Dava Daireleri Kurulunun kararı idari işlem değildir; "işlemiş faiz" de.
    const iddk = "davanın reddine ilişkin Danıştay İdari Dava Daireleri Kurulu kararının kaldırılmasına";
    for (const karar of [iddk, "sermayenin artırılmasına ilişkin genel kurul kararının iptaline"].map((s) => s.replace(/\S+$/u, (f) => f.toLocaleUpperCase("tr")))) expect(iskelet(sonuc(`İstemin REDDİNE, ${karar},`)).hukum, karar).toBe(`İstemin REDDİNE; ${karar}`);
    const faiz = "asıl alacağın tahsiline ilişkin işlemiş faiz yönünden davanın reddine";
    expect(iskelet(sonuc(`Takibin devamına, ${faiz},`)).hukum).toBe(`Takibin devamına; ${faiz}`);
    expect(iskelet(sonuc("Davalının itirazının KISMEN İPTALİNE, takibin devamına, fazlaya ilişkin işlemiş faiz isteminin reddine,")).hukum).toBe("Davalının itirazının KISMEN İPTALİNE; takibin devamına; fazlaya ilişkin işlemiş faiz isteminin reddine");
    // Nesne iki fiilde ortak olabilir ("davanın kısmen kabulüne, kısmen reddine"); icra mahkemesi şikâyeti kendisi kabul eder.
    for (const ve of [",", " ve"]) expect(iskelet(sonuc(`Davanın kısmen kabulüne${ve} kısmen reddine, ${islem},`)).hukum, ve).toMatch(new RegExp(`^Davanın kısmen kabulüne(?:;| ve) kısmen reddine; ${islem}$`));
    expect(iskelet(sonuc("Şikâyetin KABULÜNE, satış talebinin reddine ilişkin icra müdürlüğü işleminin İPTALİNE,")).hukum).toBe("Şikâyetin KABULÜNE; satış talebinin reddine ilişkin icra müdürlüğü işleminin İPTALİNE");
    // Önceki fiilin ya da cümlenin nesnesi ("davanın") sonrakinin değildir.
    const nesnesiz = "üyeliğe kabulüne, aidatın tahsiline ilişkin işlemin iptaline";
    expect(iskelet(sonuc(`Davanın kabulüne, ${nesnesiz},`)).hukum).toBe(`Davanın kabulüne; ${nesnesiz}`);
    expect(iskelet(`${GOVDE} Uyuşmazlık bu davanın konusudur. Ü${nesnesiz.slice(1)}, ${KAPANIS}`).hukum).toBe(`Ü${nesnesiz.slice(1)}`);
    expect(iskelet(`${GOVDE} Davanın kabulüne ve imar planının onanmasına, parselin kamulaştırılmasına ilişkin işlemin iptaline, ${KAPANIS}`).hukum).toBe("Davanın kabulüne ve imar planının onanmasına, parselin kamulaştırılmasına ilişkin işlemin iptaline");
    // İşlemin dayanağı olan mevzuat adı diziyi işleme bağlamaz.
    expect(iskelet(sonuc("Bedelin davacıya ödenmesine, hizmetlerin yürütülmesine dair Yönetmeliğin 5. maddesi uyarınca kurulan işlemin iptaline,")).hukum).toMatch(/^Bedelin davacıya ödenmesine; /);
    // Ret büyük harfliyse ya da işlem hukuka uygun bulunmuşsa kimin fiili olduğu yazımdan çıkmaz: susulur.
    for (const hukum of ["Davacının başvurusunun REDDİNE, kaydının silinmesine ilişkin işlemin İPTALİNE,", "Davacının başvurusunun reddine, kaydının silinmesine ilişkin işlemde hukuka aykırılık bulunmadığından davanın reddine,"])
      expect(iskelet(sonuc(hukum)).metin, hukum).toContain(BULUNAMADI);
  });

  test("sahibi yazılmamış talep dizisinde baştaki fiil hüküm mü talep mi belli değildir: susulur", () => {
    for (const hukum of [
      "Tapu kaydının iptaline, taşınmazın davacı adına tesciline ilişkin talebin reddine,",
      "Takibin devamına, tazminatın ödenmesine ilişkin istemin reddine,",
      "\n1- Tapu kaydının iptaline,\n2- taşınmazın davacı adına tesciline karar verilmesi talebiyle açılan davanın REDDİNE,",
      "Tapu kaydının iptaline, taşınmazın davacı adına tesciline yönelik talep yerinde görülmediğinden, davanın reddine,",
      "Haczin KALDIRILMASINA, takibin İPTALİNE ilişkin itirazlar yerinde olmadığından, şikâyetin REDDİNE,",
      "Haczin KALDIRILMASINA, takibin İPTALİNE ilişkin şikâyetin REDDİNE,",
      "Tedbirin kaldırılmasına, teminatın iadesine ilişkin itirazın reddine,",
      "Yürütmenin durdurulmasına, işlemin iptaline yönelik başvurunun reddine,",
      "Mahkûmiyet hükmünün kaldırılmasına, sanığın beraatine yönelik istinaf başvurusunun esastan reddine,", // "sanığın" başvurunun sahibi değil, fiilin öznesi
      "Hükmün kaldırılmasına, sanığın beraatine yönelik istinaf dilekçesinin reddine,",
      "Hükmün kaldırılmasına, sanığın beraatine yönelik istinafın reddine,",
      "Hükmün kaldırılmasına, sanığın beraatine yönelik temyizin reddine,",
      "Davanın kabulüne, alacağın tahsiline yönelik istinaf başvurusunun esastan reddine,",
      "Davanın kabulüne, alacağın tahsiline yönelik temyiz isteminin reddine,",
      "Haczin kaldırılmasına, takibin iptaline yönelik savunmanın reddine,",
      "Haczin kaldırılmasına, takibin iptaline yönelik iddianın reddine,",
      "Haczin kaldırılmasına, takibin iptaline yönelik terditli ıslah talebinin reddine,",
      "Alacağın tahsiline, faizin işletilmesine ilişkin takibin iptaline,", // ad ne olursa olsun
      "Alacağın tahsiline, faizin işletilmesine ilişkin icra emrinin iptaline,",
      "Alacağın tahsiline, faizin işletilmesine dair icra emrinin iptaline,",
      "Haczin kaldırılmasına, takibin iptaline ilişkin davalının beyanı karşısında şikâyetin reddine,",
      "Kira bedelinin tespitine, kiralananın tahliyesine ilişkin protokolün feshine,",
      "Ruhsatın iptaline, işyerinin KAPATILMASINA ilişkin protokolün İPTALİNE,", // büyük harf dizide de var: mahkemenin fiilini ayırmaz
      "Ruhsatın iptaline, işyerinin kapatılmasına ilişkin işlemde hukuka uyarlık bulunmadığından işlemin iptaline,", // tamlayan eki almamış söz ya da işlem adı
      "Ruhsatın iptaline, işyerinin kapatılmasına ilişkin dava konusu işlem hukuka aykırı olduğundan iptaline,",
      "Alacağın tahsiline, faizin işletilmesine ilişkin talep hakkında karar verilmesine yer olmadığına,",
      "Alacağın tahsiline, faizin işletilmesine ilişkin davada taraf ehliyeti bulunmadığından davanın reddine,",
      "Davanın kabulüne, alacağın tahsiline yönelik istinaf itirazları yerinde görülmediğinden istinaf başvurusunun esastan reddine,",
      "Ruhsatın iptaline, işyerinin kapatılmasına ilişkin istem yönünden:\nDavanın reddine,", // kalem etiketi
      "RUHSATIN İPTALİNE, İŞYERİNİN KAPATILMASINA İLİŞKİN İSTEM YÖNÜNDEN:\nDAVANIN REDDİNE,",
      "Bilirkişi raporunda bedelin davalıdan tahsiline, faizin işletilmesine yönelik görüş bildirilmiş olmakla, davanın kabulüne,",
    ]) expect(iskelet(sonuc(hukum)).metin, hukum).toContain(BULUNAMADI);
    // "Fazla/sair/diğer talep" kabul edilen baştaki kalemin artanıdır.
    for (const kalan of ["fazla", "sair", "diğer", "öteki", "kalan", "bakiye"]) expect(iskelet(sonuc(`Alacağın davalıdan tahsiline, faizin işletilmesine ilişkin ${kalan} istemin reddine,`)).hukum, kalan).toBe(`Alacağın davalıdan tahsiline; faizin işletilmesine ilişkin ${kalan} istemin reddine`);
    // Dizi belgeye, delile bağlıdır; talep gerekçeden sonra gelir.
    for (const ikinci of ["borcun ödenmesine dair bir belge bulunmadığından talebin reddine", "borcun ödenmesine dair delil bulunmadığından talebin reddine", "borcun ödenmesine dair delil bulunmamakla talebin reddine"])
      expect(iskelet(sonuc(`İtirazın iptaline, ${ikinci},`)).hukum, ikinci).toBe(`İtirazın iptaline; ${ikinci}`);
    // "… Hizmetlerinin Yürütülmesine Dair Yönetmeliğin 207. maddesi": mevzuat adı ilk derece kararlarının çoğunun son kalemindedir.
    for (const ad of ["Yönetmeliğin", "Kanunun", "Yasanın", "Tebliğin", "Tüzüğün", "Genelgenin", "Yönergenin"])
      expect(iskelet(sonuc(`Davanın reddine, bedelin davacıya ödenmesine, yazı işleri hizmetlerinin yürütülmesine dair ${ad} 5. maddesi gereğince işlem yapılmasına,`)).hukum, ad).toMatch(/^Davanın reddine; bedelin davacıya ödenmesine/);
    expect(iskelet(sonuc("Haczin kaldırılmasına, borçlunun takibin iptaline ilişkin şikâyetinin reddine,")).hukum).toBe("Haczin kaldırılmasına; borçlunun takibin iptaline ilişkin şikâyetinin reddine");
    expect(iskelet(sonuc("Hükmün BOZULMASINA, bozma sebebine göre kararın infazına yönelik temyiz itirazlarının incelenmesine yer olmadığına,")).hukum).toMatch(/^Hükmün BOZULMASINA; /);
    // Kanun yolu hükmü talebin içeriği değildir; "talep hakkında … yer olmadığına" da kararın kendi kalemidir.
    expect(iskelet(sonuc("Hükmün BOZULMASINA, sanığın tahliyesine yönelik talep yerinde görülmediğinden reddine,")).hukum).toBe("Hükmün BOZULMASINA; sanığın tahliyesine yönelik talep yerinde görülmediğinden reddine");
    expect(iskelet(sonuc("Dava konusu işlemin İPTALİNE, parasal hakların ödenmesine yönelik talep hakkında karar verilmesine yer olmadığına,")).hukum).toBe("Dava konusu işlemin İPTALİNE; parasal hakların ödenmesine yönelik talep hakkında karar verilmesine yer olmadığına");
    // Aynı dizi gövdenin anlatısındaysa kararın sonucunu belirsizleştirmez.
    expect(iskelet(`${GOVDE} Davacı idarenin tapu kaydının iptaline, taşınmazın adına tesciline ilişkin istemin incelenmesine geçilmiştir. Yerinde görülmeyen itirazların reddi ile hükmün ONANMASINA, ${KAPANIS}`).hukum).toMatch(/hükmün ONANMASINA$/);
    // Kapanış cümlesinde de küçük harfli fiil, ardında büyük harfli asıl hüküm varsa kalem olmaz; yoksa belirsizdir.
    const itiraz = "Haczin kaldırılmasına, takibin iptaline ilişkin itirazların reddine";
    expect(iskelet(`${GOVDE} ${itiraz}, kararın ONANMASINA, ${KAPANIS}`).hukum).toBe(`${itiraz}, kararın ONANMASINA`);
    expect(iskelet(`${GOVDE} ${itiraz}, ${KAPANIS}`).metin).toContain(BULUNAMADI);
    expect(iskelet(`${GOVDE} Haczin KALDIRILMASINA, takibin İPTALİNE ilişkin şikâyetin REDDİNE, ${KAPANIS}`).metin).toContain(BULUNAMADI);
    expect(iskelet(`${GOVDE} ${itiraz}, dosyanın ilgili merciine GÖNDERİLMESİNE, ${KAPANIS}`).metin).toContain(BULUNAMADI);
    expect(iskelet(`${GOVDE} ${itiraz}, davanın KABULÜNE ilişkin istemin reddine, ${KAPANIS}`).metin).toContain(BULUNAMADI); // büyük harfli fiil istemin içeriğidir
  });

  test("iki fiilin arasındaki taraf talebin sahibiyse baştaki fiil hükümdür; ikinci fiilin öznesiyse belli değildir", () => {
    for (const talep of [
      "davacının ödeme nedeniyle takibin iptaline ilişkin itirazının reddine", // ardında ikinci fiilin nesnesi var
      "davacı vekilinin, faiz ödenmesine ilişkin itirazlarının reddine", // virgülle ayrılmış
      "tebliğnamedeki sanığın tahliyesine ilişkin görüşe uygun istemin reddine",
    ]) expect(iskelet(sonuc(`Tedbirin kaldırılmasına, ${talep},`)).hukum, talep).toBe(`Tedbirin kaldırılmasına; ${talep}`);
    for (const talep of ["sanığın beraatine ilişkin itirazın reddine", "sanığın üç yıl hapis cezasıyla cezalandırılmasına ilişkin itirazın reddine", "sanığın iki suç için cezalandırılmasına ilişkin itirazın reddine"])
      expect(iskelet(sonuc(`Tedbirin kaldırılmasına, ${talep},`)).metin, talep).toContain(BULUNAMADI);
  });

  test.each([
    ["talep", "Davacının tapu kaydının iptaline, taşınmazın adına tesciline yönelik talebi haklı görülmediğinden, davanın reddine,"],
    ["talep, büyük harfli", "Davacının tapu kaydının İPTALİNE, taşınmazın adına TESCİLİNE yönelik talebi haklı görülmediğinden, davanın REDDİNE,"],
    ["üç fiilli dava", "Davacının haczin kaldırılmasına, itirazın iptaline, takibin devamına ilişkin davası haklı görülmediğinden, davanın reddine,"],
    ["açılan dava", "Davacının tapu kaydının iptaline, taşınmazın adına tesciline ilişkin açtığı davada, davanın reddine,"],
    ["virgülle ayrılmış sahip", "Davacının, 12 parsel sayılı taşınmazın tapu kaydının iptaline, davacı adına tesciline yönelik istemi haklı görülmediğinden, davanın reddine,"],
    ["müdafiin istemi", "Sanık müdafiinin hükmün BOZULMASINA, sanığın tahliyesine yönelik istemi haklı görülmediğinden, hükmün ONANMASINA,"],
    ["başvurucunun iddiaları", "Başvurucunun yargılamanın yenilenmesine, tazminat ödenmesine yönelik iddiaları açıkça dayanaktan yoksun olduğundan, başvurunun reddine,"],
    ["idarenin işlemi", "İdarenin davacının görevden alınmasına, kadrosunun iptaline ilişkin işleminde hukuka aykırılık bulunmadığından, davanın reddine,"],
    ["idarenin başka tarafa ilişkin işlemi", "İdarenin davacının görevden ALINMASINA, eşyanın iadesine ilişkin işlemi hukuka uygun olduğundan, davanın REDDİNE,"],
    ["ikinci sahibin talebi", "Davacının temyiz isteminin REDDİNE, davalının haczin KALDIRILMASINA, takibin iptaline yönelik talebi haklı görülmediğinden, şikâyetin REDDİNE,"],
    ["davalının savunması", "Davalının, davanın reddine, yargılama giderlerinin davacıya yükletilmesine yönelik savunmasına itibar edilmeyerek davanın kabulüne,"],
    ["ilk kalemi hüküm, ikincisi başka tarafın talebi", "Davacının temyiz isteminin reddine, davalının haczin kaldırılmasına, takibin iptaline yönelik talebi haklı görülmediğinden, şikâyetin reddine,"],
    ["tebliğnamedeki görüş", "Tebliğnamedeki hükmün BOZULMASINA, sanığın TAHLİYESİNE ilişkin görüşe iştirak edilmeyerek temyiz isteminin REDDİNE,"],
  ])("sahibi baştaysa dizi onun sözüdür ya da hükümdür, ayırt edilemez: susulur (%s)", (_ad, hukum) => {
    expect(iskelet(sonuc(hukum)).metin).toContain(BULUNAMADI);
  });

  test("sahip ve talep hangi adla yazılırsa yazılsın", () => {
    const TARAFLAR = ["Davacının", "Davalıların", "Başvurucunun", "Katılanın", "Sanığın", "Sanıkların", "Müdahilin", "Alacaklının", "Borçlunun", "Şikâyetçinin", "Mağdurun", "Müştekinin", "Hükümlünün", "İdarenin", "Tarafların", "Davacı vekilinin", "Sanık müdafiinin", "Savcının", "Cumhuriyet Başsavcılığının", "Tebliğnamedeki"];
    const ADLAR = ["talebi", "talepleri", "istemi", "isteği", "istekleri", "iddiası", "itirazı", "itirazları", "savunması", "şikâyeti", "başvurusu", "dilekçesi", "davası", "işlemi", "görüşü", "düşüncesi"];
    for (const [taraf, ad] of [...TARAFLAR.map((t) => [t, "talebi"]), ...ADLAR.map((a) => ["Davacının", a])] as [string, string][])
      expect(iskelet(sonuc(`${taraf} haczin KALDIRILMASINA, eşyanın İADESİNE yönelik ${ad} haklı görülmediğinden, şikâyetin REDDİNE,`)).metin, `${taraf} … ${ad}`).toContain(BULUNAMADI);
    // Mahkemenin tipik fiili ancak sahibi baştaysa kuşkuludur: "davacının davanın KABULÜNE, … yönelik istemi".
    for (const ad of [...ADLAR, "açtığı davası"]) {
      const talep = `davanın KABULÜNE, eşyanın iadesine yönelik ${ad} haklı görülmediğinden, şikâyetin REDDİNE,`;
      expect(iskelet(sonuc(`Davacının ${talep}`)).metin, ad).toContain(BULUNAMADI);
      expect(iskelet(sonuc(`D${talep.slice(1)}`)).hukum, ad).toMatch(/^Davanın KABULÜNE; /);
    }
    // Sahibi yazılı talep tek kalemdir; sahibi yazılı değilse susulur.
    for (const taraf of TARAFLAR) expect(iskelet(sonuc(`${taraf} haczin kaldırılmasına, eşyanın iadesine yönelik talebinin reddine,`)).hukum, taraf).toBe(`${taraf} haczin kaldırılmasına, eşyanın iadesine yönelik talebinin reddine`);
    for (const taraf of TARAFLAR) expect(iskelet(sonuc(`Haczin kaldırılmasına, ${taraf.toLocaleLowerCase("tr")} eşyanın iadesine yönelik talebinin reddine,`)).hukum, taraf).toMatch(/^Haczin kaldırılmasına; /);
  });

  test("iyeliksiz istem tarafın kendi istemi değildir: 'davacının istemin kabulüne, … yönelik talebi' onun sözü olabilir", () => {
    for (const ad of ["temyizin", "istinafın", "itirazın", "itirazların", "istemin", "isteğin", "talebin", "taleplerin", "başvurunun", "dilekçenin", "davanın", "davaların"])
      expect(iskelet(sonuc(`Davacının ${ad} KABULÜNE, eşyanın İADESİNE yönelik talebi haklı görülmediğinden, şikâyetin REDDİNE,`)).metin, ad).toContain(BULUNAMADI);
  });

  test("'… ilişkin talep hakkında KARAR VERİLMESİNE YER OLMADIĞINA': 'karar' dizinin nitelediği karar değildir, baştaki hüküm düşmez", () => {
    const UZUN = "üzerine atılı nitelikli yağma, nitelikli hırsızlık, konut dokunulmazlığının ihlali ve kişiyi hürriyetinden yoksun kılma suçlarından tutuklulukta geçirdiği sürelerin cezasından mahsubu suretiyle, müdafiinin duruşmada bildirdiği gerekçelerle ";
    for (const yer of ["KARAR VERİLMESİNE YER OLMADIĞINA", "KARAR VERMEYE YER OLMADIĞINA", "KARAR VERİLMESİNE MAHAL OLMADIĞINA", "KARAR VERİLMESİNE GEREK OLMADIĞINA", "HÜKÜM KURULMASINA YER OLMADIĞINA", "HÜKÜM TESİSİNE YER OLMADIĞINA"]) {
      const talep = `sanığın TAHLİYESİNE ilişkin talep hakkında ${yer}`;
      expect(iskelet(sonuc(`Hükmün BOZULMASINA, ${talep},`)).hukum, yer).toBe(`Hükmün BOZULMASINA; ${talep}`);
      expect(iskelet(sonuc(`Hükmün BOZULMASINA, ${talep.replace("sanığın ", () => `sanığın ${UZUN}`)},`)).hukum, yer).toMatch(/^Hükmün BOZULMASINA; …/);
    }
    // "ilişkin karar" ise nitelenen karardır.
    for (const ad of ["kararın", "hükmün", "Ankara 3. Asliye Hukuk Mahkemesi hüküm fıkrasının", "karar bölümünün"]) expect(iskelet(sonuc(`Davanın KABULÜNE, alacağın TAHSİLİNE ilişkin ${ad} KALDIRILMASINA,`)).hukum, ad).toBe(`Davanın KABULÜNE, alacağın TAHSİLİNE ilişkin ${ad} KALDIRILMASINA`);
  });

  test("ayrı kalem yapılmayan bir hüküm, kalem kısalırken imsiz düşmez", () => {
    const UZUN = "dosyadaki bilirkişi raporlarının içeriği, keşif tutanağı, tanık anlatımları ve tarafların karşılıklı beyanları birlikte değerlendirildiğinde haklı görülen gerekçelerle, usul ve yasaya uygun bulunmayan ";
    for (const [ilk, son] of [
      ["Davanın KABULÜNE", "yargılamanın durmasına dair verilen karara karşı yapılan itirazın REDDİNE"],
      ["Hükmün BOZULMASINA", "davanın KABULÜNE dair kararın ORTADAN KALDIRILMASINA"],
      ["hükmün bozulmasına", "alacağın tahsiline ilişkin kararın kaldırılmasına"],
      ["hükmün bozulmasına", "dosyanın mahkemesine GÖNDERİLMESİNE"],
      ["Tapu kayıtlarının dosya arasına alınmasına", "dosyanın mahkemesine GERİ ÇEVRİLMESİNE"],
    ] as const) {
      const uzun = iskelet(`${GOVDE} ${ilk}, ${UZUN}${son}, ${KAPANIS}`).hukum!;
      expect(uzun, son).toMatch(/^…/);
      expect(uzun, son).toMatch(/; …$/);
      expect(uzun.length, son).toBeLessThanOrEqual(300);
    }
    // Kalem sığıyorsa fiil okunur, im gerekmez. Büyük harfli hükmün içindeki küçük harfli dizi aktarımdır: kısalması hüküm kaybı değildir.
    expect(iskelet(sonuc("Hükmün BOZULMASINA, davanın KABULÜNE dair kararın ORTADAN KALDIRILMASINA,")).hukum).toBe("Hükmün BOZULMASINA, davanın KABULÜNE dair kararın ORTADAN KALDIRILMASINA");
    expect(iskelet(sonuc(`Davanın kabulüne, ${UZUN}alacağın tahsiline ilişkin kararın KALDIRILMASINA,`)).hukum).toMatch(/^….*KALDIRILMASINA$/);
    // Temyiz sebebi, nitelenen kararın hükmü ve harç iadesi de hüküm kaybı değildir.
    for (const [ilk, son] of [
      ["Sanığın kastı olmadığına", "sair itirazların reddi ile hükmün ONANMASINA"],
      ["Davanın reddine ilişkin karara yönelik temyizin", "incelenebilmesi için dosyanın mahkemesine GÖNDERİLMESİNE"],
      ["Peşin harcın iadesine", "dosyanın mahkemesine GÖNDERİLMESİNE"],
    ] as const) expect(iskelet(`${GOVDE} ${ilk}, ${UZUN}${son}, ${KAPANIS}`).hukum, ilk).toMatch(/^….*(?:ONANMASINA|GÖNDERİLMESİNE)$/);
    // İki uzun kalem bütçeyi doldururken de imin yeri vardır.
    const KISA = "a b c d e f g h ı i j k l m n ".repeat(6); // kırpma tek harflik adımlarla ilerler: bütçe dolar
    const dolu = iskelet(sonuc(`Davanın KABULÜNE, ${KISA}yargılamanın durmasına dair verilen karara karşı yapılan itirazın REDDİNE;\n2- ${KISA}hükmün BOZULMASINA,`)).hukum!;
    expect(dolu).toMatch(/REDDİNE; ….*BOZULMASINA; …$/);
    expect(dolu.length).toBeLessThanOrEqual(300);
  });

  test("'… isteminin kabulüne değer görülmediğinden REDDİNE': gerekçedeki fiil kalem değildir", () => {
    for (const gerekce of ["Yargılamanın yenilenmesi isteminin kabulüne değer görülmediğinden", "Yargılamanın yenilenmesi isteminin kabulüne değer bulunmadığı anlaşılmakla"]) expect(iskelet(sonuc(`${gerekce} REDDİNE,`)).hukum, gerekce).toBe(`${gerekce} REDDİNE`);
  });

  test("taraf ile fiil arasında kendi istemi ya da önceki bir yan cümle varsa hüküm kararındır", () => {
    for (const ara of [
      "temyizinin reddiyle kararın", "istinafının kabulüyle kararın", "itirazlarının kabulüyle kararın", "isteminin kabulüyle kararın", "isteğinin kabulüyle kararın", "talebinin kabulüyle kararın", "başvurusunun kabulüyle kararın",
      "dilekçesinin kabulüyle kararın", "davasının kabulüyle kararın", "savı yerinde olmakla kararın", "savı haklı görülmekle kararın", "vazgeçmesi üzerine kararın", "vefatı nedeniyle kararın", "vefatı sebebiyle kararın", "mirasına ilişkin kararın",
      "mirasına dair kararın", "mirasına yönelik kararın", "borcu ödendiğinden kararın", "alacağı doğduğundan kararın", "borcu bittiğinden kararın",
    ]) expect(iskelet(sonuc(`Davacının ${ara} KALDIRILMASINA, eşyanın iadesine ilişkin talebinin reddine,`)).hukum, ara).toMatch(/kararın KALDIRILMASINA; (?:eşyanın iadesine ilişkin talebinin reddine|…)$/);
    for (const ara of ["düşüncesine", "görüşüne"]) expect(iskelet(sonuc(`Tebliğnamedeki onama ${ara} aykırı olarak hükmün KALDIRILMASINA, sanığın tahliyesine ilişkin görüşü benimsenerek SALIVERİLMESİNE,`)).hukum, ara).toMatch(/hükmün KALDIRILMASINA; /);
  });

  test("baştaki tarafın kendi istemi, önceki yan cümle ve iyeliksiz talep hükmü belirsizleştirmez", () => {
    for (const [hukum, beklenen] of [
      ["Davacının temyiz isteminin REDDİNE, tedbirin kaldırılmasına ilişkin talebinin reddine,", "Davacının temyiz isteminin REDDİNE; tedbirin kaldırılmasına ilişkin talebinin reddine"],
      ["Davacının davasının KABULÜNE, faizin tahsiline ilişkin talebinin reddine,", "Davacının davasının KABULÜNE; faizin tahsiline ilişkin talebinin reddine"],
      ["Davacı vekilinin itirazları yerinde görülmekle hükmün BOZULMASINA, yargılamanın yenilenmesine ilişkin talebinin reddine,", "Davacı vekilinin itirazları yerinde görülmekle hükmün BOZULMASINA; yargılamanın yenilenmesine ilişkin talebinin reddine"],
      ["Sanığın BERAATİNE, eşyanın iadesine ilişkin talebinin reddine,", "Sanığın BERAATİNE; eşyanın iadesine ilişkin talebinin reddine"],
      ["Sanığın 5237 sayılı Kanunun 62/1 maddesi uyarınca CEZALANDIRILMASINA, eşyanın iadesine ilişkin talebinin reddine,", "Sanığın 5237 sayılı Kanunun 62/1 maddesi uyarınca CEZALANDIRILMASINA; eşyanın iadesine ilişkin talebinin reddine"],
      ["Sanığın 5237 sayılı Kanunun 62/1 maddesi gereğince CEZALANDIRILMASINA, eşyanın iadesine ilişkin talebinin reddine,", "Sanığın 5237 sayılı Kanunun 62/1 maddesi gereğince CEZALANDIRILMASINA; eşyanın iadesine ilişkin talebinin reddine"],
      ["Sanığın cezasının ERTELENMESİNE, eşyanın iadesine ilişkin talebin reddine,", "Sanığın cezasının ERTELENMESİNE; eşyanın iadesine ilişkin talebin reddine"],
      ["Tebliğnamedeki onama düşüncesine aykırı olarak hükmün BOZULMASINA, sanığın tahliyesine ilişkin görüşe uygun olarak sanığın SALIVERİLMESİNE,", "Tebliğnamedeki onama düşüncesine aykırı olarak hükmün BOZULMASINA; sanığın tahliyesine ilişkin görüşe uygun olarak sanığın SALIVERİLMESİNE"],
      ["Sanığın mahkûmiyetine dair hükmün ONANMASINA, tahliyesine ilişkin talebinin reddine,", "Sanığın mahkûmiyetine dair hükmün ONANMASINA; tahliyesine ilişkin talebinin reddine"],
      ["Sanığın üzerine atılı suçtan kurulan hükmün ONANMASINA, tahliyesine ilişkin talebin reddine,", "Sanığın üzerine atılı suçtan kurulan hükmün ONANMASINA; tahliyesine ilişkin talebin reddine"],
    ] as const) expect(iskelet(sonuc(hukum)).hukum, hukum).toBe(beklenen);
  });

  test("özneli numaralı liste, anlatı kapanışına kadar o öznenindir: fiil büyük harfle yazılsa da dairenin hükmü değildir", () => {
    const HUKUM = "Yerinde görülmeyen itirazların reddi ile hükmün ONANMASINA";
    for (const liste of [
      "Bölge adliye mahkemesince;\n1- İlk derece mahkemesi kararının KALDIRILMASINA,\n2- Davanın KABULÜNE karar verilmiştir.",
      "Mahkemece;\n1- Kararın KALDIRILMASINA,\n2- Harcın davalıdan alınmasına,\nkarar verilmiştir.",
      "Mahkemece: a) Kararın KALDIRILMASINA, b) Harcın davalıdan alınmasına hükmedilmiştir.",
      "Davacı vekili; 1- kararın KALDIRILMASINA, 2- giderlerin davalıya yükletilmesine karar verilmesini talep etmiştir.",
      "Sanık müdafii;\n1) hükmün BOZULMASINA,\n2) sanığın TAHLİYESİNE karar verilmesini istemiştir.",
      "Sanık müdafileri:\n(1) hükmün BOZULMASINA,\n(2) sanığın TAHLİYESİNE karar verilmesini istemiştir.",
      "Mahkemece;1- kararın KALDIRILMASINA,\n2- davanın KABULÜNE karar verilmiştir.",
      "Davacı vekilleri;\n\n1. kararın KALDIRILMASINA,\n2. davanın KABULÜNE karar verilmesini istemiştir.",
      "Yargıtay 3. Hukuk Dairesince;\n1– kararın KALDIRILMASINA,\n2– dosyanın iadesine hükmolunmuştur.",
      "Bölge adliye mahkemesinin 1.2.2020 tarihli kararı ile;\n1/ kararın KALDIRILMASINA,\n2/ davanın KABULÜNE şeklinde hüküm kurulmuştur.",
      "Bölge adliye mahkemesinin 1.2.2020 tarihli kararıyla;\na- kararın KALDIRILMASINA,\nb- davanın KABULÜNE karar vermiştir.",
    ]) expect(iskelet(`${GOVDE}\n${liste}\n${HUKUM}, ${KAPANIS}`).hukum, liste).toBe(HUKUM);
    // Öznesi yazılmamış liste ve anlatı kapanışından önce biten cümle dairenindir.
    expect(iskelet(`${GOVDE}\n1- Mahkeme kararının KALDIRILMASINA,\n2- ek karar verilmiş olmakla hükmün ONANMASINA, ${KAPANIS}`).hukum).toBe("Mahkeme kararının KALDIRILMASINA; ek karar verilmiş olmakla hükmün ONANMASINA");
    expect(iskelet(`${GOVDE} Mahkemece;\n1- Deliller toplanmıştır. Ek kararın KALDIRILMASINA,\n2- asıl karar verilmiş olmakla hükmün ONANMASINA, ${KAPANIS}`).hukum).toMatch(/Ek kararın KALDIRILMASINA; .*hükmün ONANMASINA$/);
  });

  test("gövdede küçük harfli hüküm, ardındaki tarih ay adıyla ya da tireyle yazılsa da kapanışa bağlanır", () => {
    for (const tarih of ["12.11.2026", "12 Kasım 2026", "12-11-2026"]) expect(iskelet(`${GOVDE} Toplanan delillere göre alacağın davalıdan tahsiline ${tarih} gününde oybirliğiyle karar verildi.`).hukum, tarih).toMatch(/alacağın davalıdan tahsiline$/);
    for (const tarih of ["12.11.2026", "12 Kasım 2026", "12-11-2026"]) expect(iskelet(`${GOVDE} Yerinde görülmeyen itirazların reddiyle hükmün onanmasına ${tarih} gününde oybirliğiyle karar verildi.`).hukum, tarih).toMatch(/hükmün onanmasına$/);
  });
});

describe("kuralların gerekçesi: kural kalkarsa özet yanlış ya da eksik olur", () => {
  const KAPANIS = "12.11.2026 gününde karar verildi.";
  const GOVDE = `Dosya incelendi, gereği düşünüldü: ${DOLGU}`;
  const sonuc = (...kalem: string[]): string => [GOVDE, `SONUÇ: ${kalem.join("\n")}`, KAPANIS].join("\n");

  test("künye bloğu özetin kaynağı değildir: büyük harfle yazılmış alt mahkeme hükmü yalnız 'İncelenen karar'dır", () => {
    const s = iskelet(["MAHKEMESİ : Bölge Adliye Mahkemesi", "SUÇ : Hırsızlık", "HÜKÜM : İstinaf başvurusunun ESASTAN REDDİNE", "TEMYİZ EDEN : Sanık müdafii", GOVDE, `Açıklanan nedenlerle hükmün BOZULMASINA, ${KAPANIS}`].join("\n"));
    expect(s.hukum).toBe("hükmün BOZULMASINA");
    expect(s.satir("İncelenen karar: ")).toBe("İstinaf başvurusunun ESASTAN REDDİNE");
  });

  test("'GEREKÇE VE KARAR' bölümü anlatıyla başlar: gerekçede geçen 'temyiz sebeplerinin reddine, ancak' sonuç değildir", () => {
    const metin = [
      GOVDE,
      "IV. GEREKÇE VE KARAR",
      `İncelenen dosya kapsamına göre sanık müdafiinin öbür temyiz sebeplerinin reddine, ancak; cezanın fazla tayin edilmesi hukuka aykırı bulunmuştur. ${DOLGU}`,
      "Açıklanan nedenlerle hükmün, Tebliğname'ye aykırı olarak BOZULMASINA,",
      KAPANIS,
    ].join("\n");
    expect(iskelet(metin).hukum).toMatch(/Tebliğname'ye aykırı olarak BOZULMASINA$/);
    expect(iskelet(metin).hukum).not.toContain("reddine");
  });

  test("parantez içindeki sınırlama kalem değildir, üst hükmün parçasıdır", () => {
    const { hukum } = iskelet(
      sonuc("1-Davanın KABULÜ ile 1.000,00 TL'nin davalılardan tahsiline (davalı sigorta şirketinin 500,00 TL ile sınırlı sorumlu olduğuna),", "2-Aracın ayıpsız misliyle DEĞİŞTİRİLMESİNE (araç devir işleminin davacı tarafından yapılmasına),"),
    );
    expect(hukum).toBe("Davanın KABULÜ ile 1.000,00 TL'nin davalılardan tahsiline; Aracın ayıpsız misliyle DEĞİŞTİRİLMESİNE");
  });

  test("oylaması yazılmamış kapanışın ardındaki KARŞI OY bölümü de imlenir", () => {
    const metin = `${GOVDE}\nSONUÇ: Hükmün ONANMASINA, ${KAPANIS}\nBaşkan Üye Üye\nKARŞI OY\nHükmün bozulması gerektiği düşüncesiyle çoğunluğun görüşüne katılmıyorum.`;
    expect(iskelet(metin).metin).toContain("\nKarşı oy var");
    expect(iskelet(metin.split("\nKARŞI OY")[0]!).metin).not.toContain("Karşı oy var");
  });

  test("en çok dört kalem yazılır: beşinci eda düşer ve özet eksik olduğunu söyler", () => {
    const kalem = ["Davanın KABULÜNE", "taşınmazın davacıya TESLİMİNE", "bedelin davalıdan TAHSİLİNE", "aracın davacıya VERİLMESİNE", "kira bedelinin davacıya ÖDENMESİNE"];
    expect(iskelet(sonuc(...kalem.map((x, i) => `${i + 1}-${x},`))).hukum).toBe(`${kalem.slice(0, 4).join("; ")}; …`);
  });

  test("vekâlet ücretinin eda fiili, araya uzun bir parantez girse de yan işlemdir; takibin masrafla birlikte devamı asıl hükümdür", () => {
    const uzun = `(${"karar tarihinde yürürlükte bulunan tarifenin ilgili maddesi uyarınca ve dava değeri gözetilerek ".repeat(2)})`;
    expect(iskelet(sonuc("1-Davanın REDDİNE,", `2-9.200,00 TL vekâlet ücretinin ${uzun} davacıdan alınarak davalıya VERİLMESİNE,`)).hukum).toBe("Davanın REDDİNE");
    expect(iskelet(sonuc("1-İtirazın İPTALİNE,", "2-Takibin 5.000,00 TL asıl alacak ve 100,00 TL noter masrafı üzerinden DEVAMINA,")).hukum).toBe("İtirazın İPTALİNE; Takibin 5.000,00 TL asıl alacak ve 100,00 TL noter masrafı üzerinden DEVAMINA");
  });

  test("kanun yolu bilgisi hüküm değildir: 'istinaf yasa yoluna başvuru hakkı bulunduğuna'", () => {
    expect(iskelet(sonuc("1-Davanın REDDİNE,", "2-Kararın tebliğinden itibaren iki hafta içinde istinaf yasa yoluna başvuru hakkı bulunduğuna,")).hukum).toBe("Davanın REDDİNE");
  });

  test("işe iade ve 'incelenmeksizin iade' dosya işlemi değil asıl hükümdür: uzun özette de düşmez", () => {
    const uzun = `davalı işverence yapılan feshin ${"geçerli bir nedene dayanmadığı, savunma alınmadığı ve usulüne uygun bildirilmediği ".repeat(3)}anlaşıldığından GEÇERSİZLİĞİNE`;
    expect(iskelet(sonuc(`1-${uzun},`, "2-davacının davalı işyerindeki İŞE İADESİNE,")).hukum).toMatch(/GEÇERSİZLİĞİNE; davacının davalı işyerindeki İŞE İADESİNE$/);
    expect(iskelet(sonuc(`1-${uzun.replace("GEÇERSİZLİĞİNE", "hükmün BOZULMASINA")},`, "2-öbür sanık yönünden dosyanın incelenmeksizin İADESİNE,")).hukum).toMatch(/BOZULMASINA; .*incelenmeksizin İADESİNE$/);
  });

  test("tebliğnameye uygunluk sözü hükmü tebliğ işlemi yapmaz: yazılmayan eda imlenir", () => {
    expect(iskelet(sonuc("1-hükmün ONANMASINA,", "2-Tebliğname'ye uygun olarak eşyanın sahibine VERİLMESİNE,")).hukum).toBe("hükmün ONANMASINA; …");
    expect(iskelet(sonuc("1-hükmün ONANMASINA,", "2-kararın tebliği için evrakın VERİLMESİNE,")).hukum).toBe("hükmün ONANMASINA");
  });

  test("dairenin kamu davasının reddine ilişkin kısmi hükmü alt mahkemenin aktarımı sayılmaz", () => {
    expect(iskelet(`${GOVDE}\n1- Aynı eylem için ikinci kez açılan kamu davasının REDDİNE,\n2- Öbür suçtan kurulan hükmün BOZULMASINA, ${KAPANIS}`).hukum).toBe("Aynı eylem için ikinci kez açılan kamu davasının REDDİNE; Öbür suçtan kurulan hükmün BOZULMASINA");
  });

  test("ilk derece kararının gövdesinde aktarılan Yargıtay bozması 'eksik' imi getirmez", () => {
    const bozma = "Mahkememizce verilen önceki karar Yargıtayca incelenmiş; 1- davalının temyiz isteminin reddine, peşin alınan temyiz harcının istek hâlinde iadesine,\n2- davacının temyizi üzerine hükmün bozulmasına karar verilmiş, bozmaya uyulmuştur.";
    expect(iskelet([`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, bozma, "HÜKÜM: Gerekçesi yukarıda açıklandığı üzere;", "1-Davanın KABULÜNE,", "2-Yargılama giderinin davalıdan tahsiline, 12.11.2026 gününde oybirliğiyle karar verildi."].join("\n")).hukum).toBe("Davanın KABULÜNE");
  });

  test("istinaf kararının gövdesinde aktarılan numaralı ilk derece hükmü 'eksik' imi getirmez", () => {
    // Listenin öznesi yazılmamış ve "karar verilmiştir" denmemiş olabilir (gerçek kararlarda 8 örnek).
    for (const [giris, son] of [["İlk derece mahkemesince;", "karar verilmiştir."], ["İstinafa konu hüküm şöyledir:", "Bu karar davalıya tebliğ edilmiştir."]]) {
      const metin = [GOVDE, giris, "1-Davanın KABULÜNE,", "2-Bedelin davalıdan TAHSİLİNE,", son, DOLGU, "HÜKÜM: Gerekçesi yukarıda açıklandığı üzere;", "1-Davalının istinaf başvurusunun ESASTAN REDDİNE,", KAPANIS].join("\n");
      expect(iskelet(metin).hukum, giris).toBe("Davalının istinaf başvurusunun ESASTAN REDDİNE");
    }
  });

  test("hükmün açıklanmasının geri bırakılması asıl hükümdür: eda kalemleri çoksa da düşmez", () => {
    const eda = ["eşyanın sahibine TESLİMİNE", "emanetteki paranın sahibine ÖDENMESİNE", "belgelerin dosyada MUHAFAZASINA", "sanığın denetime tabi TUTULMASINA"];
    const { hukum } = iskelet(sonuc("1-Sanığın on ay hapis cezasıyla CEZALANDIRILMASINA,", ...eda.map((x, i) => `${i + 2}-${x},`), "6-HÜKMÜN AÇIKLANMASININ GERİ BIRAKILMASINA,"));
    expect(hukum).toMatch(/CEZALANDIRILMASINA; .*HÜKMÜN AÇIKLANMASININ GERİ BIRAKILMASINA; …$/);
  });

  test("oylama kaydından sonraki numaralı kalemin 'karar verilmesi nedeniyle'si önceki hükmü anlatıya çevirmez", () => {
    const metin = [
      "ANAYASA MAHKEMESİ KARARI",
      GOVDE,
      "V- SONUÇ",
      "A. 5. maddesinin Anayasa'ya aykırı olmadığına ve itirazın REDDİNE, Üye A.B.'nin karşı oyu ve OYÇOKLUĞUYLA,",
      "B. 6. maddesinin İPTALİNE karar verilmesi nedeniyle uygulanma olanağı kalmayan 7. maddesinin İPTALİNE, OYBİRLİĞİYLE,",
      KAPANIS,
    ].join("\n");
    expect(iskelet(metin, AYM).hukum).toMatch(/^5\. maddesinin Anayasa'ya aykırı olmadığına ve itirazın REDDİNE; .*7\. maddesinin İPTALİNE$/);
  });

  test("küçük harfle bitişik yazılmış hüküm de asıl hükümdür: 'hükmünbozulmasına'", () => {
    expect(iskelet(sonuc("davalının öbür itirazlarınınreddine, hükmünbozulmasına, onama harcının davalıdan alınmasına,")).hukum).toBe("davalının öbür itirazlarınınreddine; hükmünbozulmasına");
    expect(iskelet(`${GOVDE} Açıklanan nedenlerle istemininkabulüne ve kararınonanmasına oybirliğiyle ${KAPANIS}`).hukum).toBe("istemininkabulüne ve kararınonanmasına");
  });

  test("kapanış cümlesinde hüküm yoksa gövdede büyük harfle geçen hüküm sonuç sayılmaz", () => {
    expect(iskelet(`${GOVDE} Mahkemece;\n1-Davalının istinaf başvurusunun ESASTAN REDDİNE,\nşeklinde kurulan hüküm temyiz edilmiştir. Dosyanın incelenmesi tamamlanmıştır. Oybirliğiyle ${KAPANIS}`).hukum).toBe(BULUNAMADI.slice("Hüküm özeti: ".length));
  });

  test("dar yerde döküm: sığan en çok yinelenen fiil sayısıyla yazılır, gerisi '…'", () => {
    const metin = [
      "ANAYASA MAHKEMESİ KARARI",
      GOVDE,
      "V- SONUÇ",
      ...Array.from({ length: 9 }, (_, i) => `${i + 1}. ${i + 10}. maddesine yönelik iptal talebinin REDDİNE,`),
      ...Array.from({ length: 3 }, (_, i) => `${i + 10}. ${i + 30}. maddesinin Anayasa'ya aykırı olduğuna ve İPTALİNE,`),
      "13. yürürlüğün durdurulması talebinin KOŞULLARI OLUŞMADIĞINDAN REDDEDİLMESİNE,",
      KAPANIS,
    ].join("\n");
    const dar = (n: number) => iskelet(metin, Sonuc.parse({ ...AYM, daire: "x".repeat(n) })).hukum;
    expect(dar(520)).toBe("REDDİNE (9 kez); Anayasa'ya aykırı olduğuna ve İPTALİNE (3 kez); …");
    expect(dar(560)).toBe("REDDİNE (9 kez); …");
  });

  test("fiil sayısı sınırı aşılırsa sonuç yazılmaz: kapanıştaki hüküm görülmemiştir", () => {
    const metin = sonuc(...Array.from({ length: 1_200 }, (_, i) => `${i + 1}-${i + 1} sayılı davanın REDDİNE,`), "hükmün BOZULMASINA,");
    expect(iskelet(metin).metin).toContain(BULUNAMADI);
  });
});

describe("numara, giriş ve artıklar", () => {
  const KAPANIS = "12.11.2026 gününde oybirliğiyle karar verildi.";
  const sonuc = (...kalem: string[]): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, `SONUÇ: ${kalem.join("\n")}`].join("\n");

  test.each([
    "4.Hukuk Dairesinin görevsizlik kararının KALDIRILMASINA",
    "12. Ceza Dairesinin görevsizlik kararının KALDIRILMASINA",
    "2. Asliye Ceza Mahkemesinin yetkisizlik kararının KALDIRILMASINA",
    "3. Ağır Ceza Mahkemesinin YARGI YERİ OLARAK BELİRLENMESİNE",
    "7. Sulh Ceza Hâkimliğinin kararının KANUN YARARINA BOZULMASINA",
    "1. İcra Müdürlüğünün işleminin İPTALİNE",
    "5. İdari Dava Dairesinin kararının BOZULMASINA",
    "2. Fikrî ve Sınaî Haklar Hukuk Mahkemesinin YARGI YERİ OLARAK BELİRLENMESİNE",
  ])("daire ve mahkeme numarası kalem numarası sanılıp silinmez: %s", (kalem) => {
    expect(iskelet(sonuc(`${kalem}, ${KAPANIS}`)).hukum).toBe(kalem);
    expect(iskelet(sonuc(`1- ${kalem},`, `2- davanın REDDİNE, ${KAPANIS}`)).hukum).toBe(`${kalem}; davanın REDDİNE`);
  });

  test("numaralı daire adının ortasında cümle ya da kalem başlamaz: '*6. Hukuk Dairesi', '(9). HUKUK DAİRESİNE', satır başındaki '21. Hukuk Dairesi'", () => {
    expect(iskelet(sonuc(`Dosyanın görevli Yargıtay *6. Hukuk Dairesi Yüksek Başkanlığına gönderilmesine oybirliğiyle karar verildi. 12.11.2026`)).hukum).toBe("Dosyanın görevli Yargıtay *6. Hukuk Dairesi Yüksek Başkanlığına gönderilmesine");
    expect(iskelet(sonuc(`Dosyanın YARGITAY (9). HUKUK DAİRESİNE GÖNDERİLMESİNE, ${KAPANIS}`)).hukum).toBe("Dosyanın YARGITAY (9). HUKUK DAİRESİNE GÖNDERİLMESİNE");
    expect(iskelet([`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, "Temyiz incelemesi için dosyanın Yargıtay", `21. Hukuk Dairesi Başkanlığına GÖNDERİLMESİNE, ${KAPANIS}`].join("\n")).hukum).toMatch(/Yargıtay 21\. Hukuk Dairesi Başkanlığına GÖNDERİLMESİNE$/);
  });

  test("hükmün konusu olan madde, fıkra, bent numarası kalır; önündeki kalem numarası düşer", () => {
    const { hukum } = iskelet(sonuc("1- 5. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE,", "2- 6. maddenin 3. fıkrasının REDDİNE,", "3. 2. bendinin KALDIRILMASINA,", KAPANIS), AYM);
    expect(hukum).toBe("5. maddesinin Anayasa’ya aykırı olduğuna ve İPTALİNE; 6. maddenin 3. fıkrasının REDDİNE; 2. bendinin KALDIRILMASINA");
  });

  test("ardı rakamla başlayan kalemin numarası düşer: tutar, tarih, kanun numarası", () => {
    for (const konu of ["2.315,96 TL'nin davalıdan TAHSİLİNE", "3.000 TL'nin davalıdan TAHSİLİNE", "18/10/2024 tarihli ödeme yasağının KALDIRILMASINA", "6100 Sayılı Kanun gereğince davanın REDDİNE"])
      expect(iskelet(sonuc(`2-${konu}, ${KAPANIS}`)).hukum, konu).toBe(konu);
    expect(iskelet(sonuc(`2.315,96 TL'nin davalıdan TAHSİLİNE, ${KAPANIS}`)).hukum).toBe("2.315,96 TL'nin davalıdan TAHSİLİNE");
  });

  test.each([
    "Yukarıda birinci bentte açıklanan nedenlerle",
    "Yukarıda 1. bendde yazılı nedenlerle",
    "Yukarıda (1.) bendde açıklanan nedenle",
    "Yukarıda 1.bentte açıklanan nedenle",
    "Yukarıda (1) sayılı bentte açıklanan nedenlerle",
    "Yukarıda (2) no’lu bentte açıklanan nedenlerle",
    "(2) ve (3) numaralı bentler uyarınca",
    "2. bent uyarınca",
    "ikinci bent gereğince",
    "Gerekçeleri yukarıda açıklandığı üzere;",
    "Nedenleri yukarıda açıklandığı üzere;",
    "İzah olunan nedenlerle;",
    "Açıklanan gerekçe ile",
    "Yukarıda açıklanan nedenler ile;",
    "Yukarıda açıklanan gerekçe ile: 1-",
    "Bu doğrultuda;1-",
    "_",
  ])("basmakalıp giriş düşer: %s", (giris) => {
    expect(iskelet(sonuc(`${giris} hükmün BOZULMASINA, ${KAPANIS}`)).hukum).toBe("hükmün BOZULMASINA");
  });

  test("'2-)2004 sayılı': kalem numarası düşer, kanun numarası kalır", () => {
    expect(iskelet(sonuc(`2-)2004 sayılı Kanun'un 67. maddesi gereğince itirazın İPTALİNE, ${KAPANIS}`)).hukum).toBe("2004 sayılı Kanun'un 67. maddesi gereğince itirazın İPTALİNE");
  });

  test("başta 've' ve başlık artığı kalmaz: 've hükmün …', 'bozulması gerekmiştir.SONUÇ: …'", () => {
    expect(iskelet(sonuc(`“200” rakamının yazılmasına ve hükmün düzeltilmiş bu şekliyle ONANMASINA, ${KAPANIS}`)).hukum).toBe("hükmün düzeltilmiş bu şekliyle ONANMASINA; …");
    expect(iskelet(sonuc(`maddenin aykırı olduğuna ve İPTALİNE, ${KAPANIS}`), AYM).hukum).toBe("maddenin aykırı olduğuna ve İPTALİNE");
    const { hukum } = iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}Hükmün bozulması gerekmiştir.SONUÇ: 1. bentte açıklanan nedenlerle öbür temyiz itirazlarının reddine, 2. bent uyarınca hükmün BOZULMASINA, ${KAPANIS}`);
    expect(hukum).toBe("öbür temyiz itirazlarının reddine; hükmün BOZULMASINA");
  });

  test("alıntının içindeki başlık hüküm bölümü açmaz: maddi hata düzeltmesinde eski kararın 'SONUÇ : …'u", () => {
    for (const ayrac of [" ", "\n"]) {
      const eski = `"O hâlde kararın bozulması gerekmiştir.${ayrac}SONUÇ : Davalının itirazlarının kabulü ile kararın BOZULMASINA, peşin alınan temyiz harcının iadesine, 1.2.2026 tarihinde oybirliğiyle karar verildi."`;
      const { hukum } = iskelet(sonuc(`Dairemizin 1.2.2026 tarihli ilamının sonuç bölümünün karar metninden çıkarılmasına, yerine ${eski} ibarelerinin yazılmasına, maddi hatanın bu şekilde düzeltilmesine, ${KAPANIS}`));
      expect(hukum).toBe("Dairemizin 1.2.2026 tarihli ilamının sonuç bölümünün karar metninden çıkarılmasına; maddi hatanın bu şekilde düzeltilmesine");
    }
  });

  test("eşi yanlış bulunan tırnak kararın kendi başlığını yutmaz: açılışı olmayan kapanış, çok uzaktaki tek tırnak", () => {
    const ilk = `Bakılmakta olan davada kural uygulanmayacağından başvurunun Mahkemenin yetkisizliği nedeniyle REDDİNE,\n2- ${DOLGU}`;
    const norm = (ara: string, kural: string): string => [`Dosya incelendi, gereği düşünüldü: ${DOLGU}`, `1- ${ilk}`, ara, "VI- SONUÇ", `1234 sayılı Kanun'un 5. maddesindeki ${kural} Anayasa'ya aykırı olmadığına ve itirazın REDDİNE, ${KAPANIS}`].join("\n");
    for (const metin of [norm(DOLGU, 'yönünden".gecikme zamları." ibaresinin'), norm(`'III. Hak düşürücü süreler\n${DOLGU.repeat(12)}`, "süre bir yıl geçmekle düşer.' biçimindeki cümlesinin")])
      expect(iskelet(metin, AYM).hukum).toMatch(/^1234 sayılı Kanun'un 5\. maddesindeki .* Anayasa'ya aykırı olmadığına ve itirazın REDDİNE; …$/);
  });

  test("silinmiş ad noktalama sayılmaz, başlığa yapışık daire numarası kalır, kırpılan kalemin numarası düşer", () => {
    expect(iskelet(sonuc(`___ vekilinin temyiz isteminin REDDİNE, ${KAPANIS}`)).hukum).toBe("___ vekilinin temyiz isteminin REDDİNE");
    expect(iskelet(sonuc(`Yukarıda açıklanan nedenlerle; ... vekilinin temyiz isteminin REDDİNE, ${KAPANIS}`)).hukum).toBe("... vekilinin temyiz isteminin REDDİNE");
    expect(iskelet(sonuc(`Davanın KABULÜ ile ... TL'nin davalıdan alınarak davacıya verilmesine, ${KAPANIS}`)).hukum).toBe("Davanın KABULÜ ile ... TL'nin davalıdan alınarak davacıya verilmesine");
    expect(iskelet(sonuc(`Açıklanan nedenlerle.. hükmün BOZULMASINA, ${KAPANIS}`)).hukum).toBe("hükmün BOZULMASINA");
    expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nSONUÇ:4. Hukuk Dairesinin görevsizlik kararının KALDIRILMASINA, ${KAPANIS}`).hukum).toBe("4. Hukuk Dairesinin görevsizlik kararının KALDIRILMASINA");
    const dava = (ad: string): string => `${ad} ${"aynı mahkemenin aynı esasına kayıtlı ".repeat(3)}davada;\n1-Davanın ${"ilgili kanunun ilgili maddesi ".repeat(2)}gereğince AÇILMAMIŞ SAYILMASINA,`;
    expect(iskelet(sonuc(dava("A-Asıl"), dava("B-Birleşen"), KAPANIS)).hukum).toMatch(/^Davanın ilgili .* SAYILMASINA; …Davanın ilgili .* SAYILMASINA$/);
  });

  test("ortaklık adının kısaltması cümle sonu değildir: '… Gıda. San. ve Tic. Ltd. Şti. …'", () => {
    expect(iskelet(sonuc(`davalı Örnek Gıda. San. ve Tic. Ltd. Şti. hakkındaki davanın REDDİNE, ${KAPANIS}`)).hukum).toBe("davalı Örnek Gıda. San. ve Tic. Ltd. Şti. hakkındaki davanın REDDİNE");
  });
});

describe("fiil her zaman görünür, sınırlar değişmez", () => {
  test("300 karakteri aşan tek hüküm soldan kırpılır: fiil kalır", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      `SONUÇ: Yukarıda açıklanan nedenlerle, ${"dosyadaki yazılara, kararın dayandığı delillere ve gerektirici sebeplere göre ".repeat(8)}usul ve yasaya uygun bulunan hükmün ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`,
    ].join("\n");
    const { hukum } = iskelet(metin);
    expect(hukum).toMatch(/^….*hükmün ONANMASINA$/);
    expect(hukum).not.toContain("Yukarıda");
  });

  test("çok kalemli hüküm (AYM norm denetimi): sığmazsa fiiller sayılarıyla yazılır", () => {
    const kalem = (i: number, son: string) => `${i}. ${i + 10}. maddesiyle değiştirilen ${i}. maddesinin (${i}) numaralı fıkrasının Anayasa'ya aykırı ${son}, OYBİRLİĞİYLE,`;
    const metin = [
      "ANAYASA MAHKEMESİ KARARI",
      "Esas Sayısı : 2015/9055",
      "I- OLAY",
      `İptal davası açılmıştır. ${DOLGU}`,
      "IV- HÜKÜM",
      "1.1.2015 tarihli ve 1234 sayılı Kanun'un;",
      ...Array.from({ length: 9 }, (_, i) => kalem(i + 1, "olmadığına ve iptal talebinin REDDİNE")),
      ...Array.from({ length: 3 }, (_, i) => kalem(i + 20, "olduğuna ve İPTALİNE")),
      "26.5.2016 tarihinde karar verildi.",
    ].join("\n");
    expect(iskelet(metin, AYM).hukum).toBe("Anayasa'ya aykırı olmadığına ve iptal talebinin REDDİNE (9 kez); Anayasa'ya aykırı olduğuna ve İPTALİNE (3 kez)");
  });

  test("uzun künye: hüküm kalan yere iner, fiil yine görünür; künye kırpılmaz; içindekiler en çok 8", () => {
    const uzunHukum = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      ...Array.from({ length: 12 }, (_, i) => `${i + 1}. DEĞERLENDİRME BÖLÜMÜ\n${DOLGU}`),
      `SONUÇ: ${"Dosyadaki yazılara ve kararın dayandığı delillere göre ".repeat(6)}hükmün BOZULMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`,
    ].join("\n");
    const dar = Sonuc.parse({ ...YARGITAY, daire: `12. Ceza Dairesi ${"Ek Ad ".repeat(75)}` });
    const s = iskelet(uzunHukum, dar);
    expect(s.metin.startsWith("Künye: Yargıtay 12. Ceza Dairesi Ek Ad")).toBe(true);
    expect(s.metin).toContain("T. 2026-11-12 [yargitay:sentetik-1]");
    expect(s.hukum).toMatch(/^….*hükmün BOZULMASINA$/);
    expect(s.hukum!.length).toBeLessThan(160);
    const tam = iskelet(uzunHukum);
    expect(tam.satir("İçindekiler: ")!.split("; ").length).toBeLessThanOrEqual(ICINDEKILER_AZAMI);
  });

  test("hüküm satırına yer kalmayan iskelette 'İncelenen karar' tek başına kalmaz; özet sığmıyorsa bunu söyleyen satır yazılır", () => {
    const tavan = SKELETON_TAVAN_TOKEN * 3.5;
    const temel = iskelet(CEZA_KARARI, Sonuc.parse({ ...YARGITAY, daire: "x" })).metin.split("\n")[0]!.length - 1;
    const kisa = CEZA_KARARI.replace("HÜKÜM : Mahkûmiyet, erteleme", "HÜKÜM : Beraat");
    const uzunFiil = kisa.replace("oy birliğiyle BOZULMASINA,", "BU NEDENLERLE MAHKEME HÜKMÜNÜN KISMEN DÜZELTİLEREK VE DEĞİŞTİRİLEREK ESASTAN KABULÜ İLE KANUN YARARINA BOZULMASINA,");
    for (const metin of [kisa, uzunFiil])
      for (let uzunluk = tavan - 140; uzunluk <= tavan; uzunluk++) {
        const s = iskelet(metin, Sonuc.parse({ ...YARGITAY, daire: "x".repeat(uzunluk - temel) }));
        expect(s.metin.split("\n")[0]).toHaveLength(uzunluk);
        if (s.hukum === undefined) expect(s.satir("İncelenen karar: "), String(uzunluk)).toBeUndefined();
        if (tavan - uzunluk - 1 >= BULUNAMADI.length) expect(s.hukum, String(uzunluk)).toMatch(/BOZULMASINA|okuyun$/);
      }
  });
});

describe("Anayasa Mahkemesi (koordinatör ek kanıtı)", () => {
  /** E. 2015/55 iskeletindeki yapı: `Karar Tarihi` künye satırı bölünmüş, üye adları ve hüküm parçaları satır başında büyük harfli. */
  const NORM = [
    "ANAYASA MAHKEMESİ KARARI",
    "",
    "Esas Sayısı : 2015/9055",
    "Karar Sayısı : 2016/9045",
    "Karar",
    "Tarihi : 26.5.2016",
    "R.G. Tarih – Sayı : 28.6.2016 - 29756",
    "İTİRAZ YOLUNA BAŞVURAN: ... Asliye Hukuk Mahkemesi",
    "İTİRAZIN KONUSU: 1234 sayılı Kanun'un 5. maddesinin iptali istemidir.",
    "I. OLAY",
    `Bakılmakta olan davada itiraz konusu kuralın Anayasa'ya aykırı olduğu kanısına varan Mahkeme iptali için başvurmuştur. ${DOLGU}`,
    "II- İLK",
    "İNCELEME",
    "Dosyada eksiklik bulunmadığından işin esasının incelenmesine OYBİRLİĞİYLE karar verilmiştir.",
    "III- ESASIN İNCELENMESİ",
    `${DOLGU}İtirazın reddi gerekir. Serdar`,
    "ÖRNEKSOY",
    "bu görüşe katılmamıştır.",
    "IV- HÜKÜM",
    "1.1.2015 tarihli ve 1234 sayılı Kanun'un 5. maddesinin Anayasa'ya aykırı olmadığına ve itirazın",
    "REDDİNE,",
    "Serdar",
    "ÖRNEKSOY",
    "ile Ayşe",
    "DENEMECİ",
    "'nin karşıoyları ve OYÇOKLUĞUYLA, 26.5.2016 tarihinde karar verildi.",
    "",
    "KARŞIOY GEREKÇESİ",
    "Kuralın iptali gerekir.",
  ];

  test("bölünmüş 'Karar Tarihi' künye satırı KARAR başlığı değildir; sonuç IV- HÜKÜM bölümündedir", () => {
    for (const ayrac of ["\n", "\n\n"]) {
      const s = iskelet(NORM.join(ayrac), AYM);
      expect(s.hukum).toBe("1.1.2015 tarihli ve 1234 sayılı Kanun'un 5. maddesinin Anayasa'ya aykırı olmadığına ve itirazın REDDİNE");
      expect(s.metin).not.toMatch(/29756|İTİRAZ YOLUNA/);
      expect(s.metin).toContain("\nKarşı oy var");
    }
  });

  /** Arşiv metni sert satır sonludur: satır sonu cümlenin ortasına da düşer. */
  const normHukmu = (...hukum: string[]): string =>
    ["ANAYASA MAHKEMESİ KARARI", "Esas Sayısı : 2015/9055", "I- OLAY", `İtiraz başvurusunda bulunulmuştur. ${DOLGU}`, "II- HÜKÜM", ...hukum, "26.5.2016 tarihinde OYBİRLİĞİYLE karar verildi."].join("\n");

  test("reddedilen başvurudaki iptal TALEBİ iptal hükmü değildir: 'iptaline⏎karar verilmesi talebiyle yapılan … REDDİNE'", () => {
    for (const ayrac of [" ", "\n"]) {
      const { hukum } = iskelet(normHukmu(`A. 5. maddesinin uygulanma imkânı bulunmadığından başvurunun Mahkemenin yetkisizliği nedeniyle REDDİNE,`, `B. 6. maddesinin iptaline${ayrac}karar verilmesi talebiyle yapılan itiraz başvurusunun`, "yöntemine uygun olmadığından REDDİNE,"), AYM);
      expect(hukum, JSON.stringify(ayrac)).toMatch(/REDDİNE; .*iptaline karar verilmesi talebiyle yapılan itiraz başvurusunun yöntemine uygun olmadığından REDDİNE$/);
      expect(hukum!.split("; "), JSON.stringify(ayrac)).toHaveLength(2);
    }
  });

  test("gerekçe cümleciği satır sonunda bölünse de hüküm değildir: '… iptal edilmiş olduğuna⏎göre'", () => {
    const { hukum } = iskelet(normHukmu("1- Kanun’un 5. maddesinin biçim yönünden İPTALİNE,", "2- Kural biçim yönünden iptal edilmiş olduğuna", "göre ayrıca esas yönünden inceleme yapılmasına yer olmadığına,"), AYM);
    expect(hukum).toMatch(/^Kanun’un 5\. maddesinin biçim yönünden İPTALİNE; Kural biçim yönünden iptal edilmiş olduğuna göre ayrıca .*yer olmadığına$/);
  });

  test("satırlara bölünmüş talep dizisi: küçük harfli 'iptaline' hüküm mü talep mi anlaşılamıyorsa susulur; büyük harfli hüküm kalır", () => {
    const talep = ["2- Kanun’un 6. maddesinin iptaline", "karar verilmesi talebiyle yapılan başvurunun yöntemine uygun olmadığından REDDİNE,"];
    expect(iskelet(normHukmu("1- Kanun’un 5. maddesinin iptaline,", ...talep), AYM).metin).toContain(BULUNAMADI);
    expect(iskelet(normHukmu("1- Kanun’un 5. maddesinin İPTALİNE,", ...talep), AYM).hukum).toMatch(/5\. maddesinin İPTALİNE; Kanun’un 6\. maddesinin iptaline karar verilmesi talebiyle .*REDDİNE$/);
  });

  test("içindekiler: hüküm parçası ve soyadı başlık değildir; bölünmüş numaralı başlık birleşir", () => {
    const { satir } = iskelet(NORM.join("\n"), AYM);
    expect(satir("İçindekiler: ")).toBe("I. OLAY; II- İLK İNCELEME; III- ESASIN İNCELENMESİ; IV- HÜKÜM");
  });

  test.each([
    ["Ankara 2. Sulh Ceza Hâkimliğinin kararına yönelik itirazın KABULÜNE, diğer itirazın REDDİNE,", "Ankara 2. Sulh Ceza Hâkimliğinin kararına yönelik itirazın KABULÜNE; diğer itirazın REDDİNE"],
    ["1-Adli yardımdan yararlanan davacının davasının REDDİNE, 2-Karşı davanın KABULÜNE,", "Adli yardımdan yararlanan davacının davasının REDDİNE; Karşı davanın KABULÜNE"],
    ["Adli yardımdan yararlanan davacının temyiz isteminin REDDİNE, davalının temyiz isteminin KABULÜNE,", "Adli yardımdan yararlanan davacının temyiz isteminin REDDİNE; davalının temyiz isteminin KABULÜNE"],
    ["Adli yardım talebi kabul edilen davacının davasının REDDİNE, karşı davanın KABULÜNE,", "Adli yardım talebi kabul edilen davacının davasının REDDİNE; karşı davanın KABULÜNE"],
    ["Adli yardım taleplerinin KABULÜNE, davanın REDDİNE,", "davanın REDDİNE"],
    ["Adlî yardım isteminin KABULÜ ile davanın REDDİNE,", "davanın REDDİNE"],
    ["Adli yardım talebinde bulunan başvurucuların taleplerinin KABULÜNE, davanın REDDİNE,", "davanın REDDİNE"],
    ["Başvurucunun kimliğinin gizli tutulmasına ilişkin talebin REDDİNE, davanın KABULÜNE,", "davanın KABULÜNE"],
    ["Kimlik bilgilerinin gizlenmesi talebinin KABULÜNE, davanın REDDİNE,", "davanın REDDİNE"],
  ])("adli yardım ve gizlilik talebi yan kalemdir, bu sözün yanında geçen başka hüküm değildir: %s", (hukum, beklenen) => {
    expect(iskelet(`Dosya incelendi, gereği düşünüldü: ${DOLGU}\nSONUÇ: Açıklanan nedenlerle;\n${hukum} 12.11.2026 gününde karar verildi.`).hukum).toBe(beklenen);
  });

  test("bireysel başvuru: ihlal kararı yazılır, adli yardım talebinin kabulü başvurunun kabulü gibi görünmez", () => {
    const metin = [
      "TÜRKİYE CUMHURİYETİ",
      "ANAYASA MAHKEMESİ",
      "BİRİNCİ BÖLÜM",
      "KARAR",
      "A.B. BAŞVURUSU",
      "(Başvuru Numarası: 2015/9055)",
      "Karar Tarihi: 26/5/2016",
      "BİRİNCİ BÖLÜM",
      "KARAR",
      "I. BAŞVURUNUN KONUSU",
      `1. Başvuru, mülkiyet hakkının ihlal edildiği iddiasına ilişkindir. ${DOLGU}`,
      "VI. HÜKÜM",
      "Açıklanan gerekçelerle;",
      "A. Adli yardım talebinin KABULÜNE,",
      "B. 1. Adil yargılanma hakkının ihlal edildiğine ilişkin iddianın açıkça dayanaktan yoksun olması nedeniyle KABUL EDİLEMEZ OLDUĞUNA,",
      "2. Mülkiyet hakkının ihlal edildiğine ilişkin iddianın KABUL EDİLEBİLİR OLDUĞUNA,",
      "C. Anayasa'nın 35. maddesinde güvence altına alınan mülkiyet hakkının İHLAL EDİLDİĞİNE,",
      "D. Yargılama giderlerinin başvurucuya ÖDENMESİNE 26/5/2016 tarihinde OYBİRLİĞİYLE karar verildi.",
    ].join("\n");
    const { hukum } = iskelet(metin, AYM);
    expect(hukum).toContain("mülkiyet hakkının İHLAL EDİLDİĞİNE");
    expect(hukum).toContain("KABUL EDİLEMEZ OLDUĞUNA");
    expect(hukum).not.toMatch(/dli yardım|gider/);
  });
});

describe("bireysel başvuruda iddia", () => {
  test("başvurucunun iddiası ('… hukuki olmadığına, … aştığına ve … yapıldığına ilişkin iddialar') ihlal tespiti gibi yazılmaz", () => {
    const kalem = (harf: string, konu: string) => `${harf}. ${konu} KABUL EDİLEMEZ OLDUĞUNA,`;
    const metin = [
      "ANAYASA MAHKEMESİ",
      "I. BAŞVURUNUN KONUSU",
      `1. Başvuru, kişi hürriyeti ve güvenliği hakkının ihlal edildiği iddiasına ilişkindir. ${DOLGU}`,
      "V. HÜKÜM",
      "Açıklanan gerekçelerle;",
      kalem("A", "1. Yakalama ve gözaltına alınmanın hukuki olmaması nedeniyle hakkın ihlal edildiğine ilişkin iddianın başvuru yollarının tüketilmemesi nedeniyle"),
      kalem("B", "Tutuklamanın hukuki olmadığına, tutukluluğun makul süreyi aştığına ve tutukluluk incelemelerinin hâkim önüne çıkarılmaksızın yapıldığına ilişkin iddiaların süre aşımı nedeniyle"),
      kalem("C", "Diğer ihlal iddialarının açıkça dayanaktan yoksun olması nedeniyle"),
      "26/5/2016 tarihinde OYBİRLİĞİYLE karar verildi.",
    ].join("\n");
    const { hukum } = iskelet(metin, AYM);
    expect(hukum).toContain("KABUL EDİLEMEZ OLDUĞUNA");
    for (const kalemi of hukum!.split("; ")) expect(kalemi).toMatch(/OLDUĞUNA(?: \(\d+ kez\))?$/);
  });
});

describe("emin olunamıyorsa özet yazılmaz ve söylenir", () => {
  test("kapanışı olmayan (kesik) karar: künyedeki hüküm ya da anlatı özet diye sunulmaz", () => {
    const kesik = CEZA_KARARI.slice(0, CEZA_KARARI.indexOf("Açıklanan nedenlerle sanık"));
    const s = iskelet(kesik);
    expect(s.metin.split("\n")[1]).toBe(BULUNAMADI);
    expect(s.satir("İncelenen karar: ")).toBe("Mahkûmiyet, erteleme");
  });

  test("yalnız harç ve gider hükmü okunabiliyorsa sonuç bilinmiyor denir", () => {
    const metin = [
      `Dosya incelendi, gereği düşünüldü: ${DOLGU}`,
      "KARAR SONUCU :",
      "1. Yargılama giderlerinin davacı üzerinde bırakılmasına,",
      "2. Artan posta avansının istemi halinde davacıya iadesine, 12/11/2026 tarihinde oybirliğiyle karar verildi.",
    ].join("\n");
    expect(iskelet(metin).metin).toContain(BULUNAMADI);
  });

  test("boş metinde ne özet ne de 'okuyun' iletisi vardır; karar künyesi yoksa yalnız bulunan sonuç yazılır", () => {
    expect(iskelet("").metin.split("\n")).toHaveLength(1);
    expect(iskelet("sade bir metin\n\nbaşlık yok", null).metin).not.toContain("Hüküm özeti");
    expect(iskelet("sade bir metin\n\nbaşlık yok").metin).toContain(BULUNAMADI);
    expect(iskelet(CEZA_KARARI, null).hukum).toContain("BOZULMASINA");
  });

  test.each([
    ["kesik metinde alt mahkemenin hüküm bölümü", `Dosya incelendi, gereği düşünüldü: ${DOLGU}\nHÜKÜM: Yukarıda açıklanan nedenlerle;\n1-Davanın KABULÜNE,\n2-Bedelin davalıdan TAHSİLİNE,`],
    ["dilekçenin sonuç bölümü", `Dava dilekçesi özetle şöyledir: ${DOLGU}\nSONUÇ:\nDavanın kabulüne karar verilmesini talep etmiştir.`],
    ["tarihsiz, imzasız kısa belge", "SONUÇ\nDavanın kabulüne."],
    ["numaralı karar bölümü, kapanışı kesik", `${DOLGU}\nVI. KARAR\nAçıklanan sebeplerle;\nHükmün ONANMASINA,\nDosyanın mahkemeye gönderilmesine,`],
    ["künye değeri", "MAHKEMESİ : Asliye Ceza\nHÜKÜM : Mahkumiyet"],
  ])("kapanış yoksa özet yoktur: %s", (_ad, metin) => {
    const s = iskelet(metin);
    expect(s.hukum).toBe("metinden çıkarılamadı; full ya da extract okuyun");
    expect(s.metin).toContain(BULUNAMADI);
  });
});

describe("süre: geri izleme yok", () => {
  const KAPANIS = "\nSONUÇ: Yukarıda açıklanan nedenlerle hükmün BOZULMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.\n";
  const doldur = (p: string, n = 400_000) => p.repeat(Math.ceil(n / p.length)).slice(0, n);
  const SURE_AZAMI = 300;
  /** Üç koşunun en kısası sınırın altında olmalı: doğrusal işte onlarca ms sürer, paylaşımlı makinedeki duraklama ölçüye girmez. */
  const sureli = (metin: string, kunye: Sonuc = YARGITAY) => {
    let enKisa = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 3 && enKisa >= SURE_AZAMI; i++) {
      const t = performance.now();
      iskelet(metin, kunye);
      enKisa = Math.min(enKisa, performance.now() - t);
    }
    expect(enKisa).toBeLessThan(SURE_AZAMI);
  };

  // Taslakta iç içe nicelikli giriş kalıbı tek bir gerçek kararda 86 saniye sürmüştü; bu girdiler o kalıbı ve uzun satırları taşır.
  test.each([
    ["numaralı giriş yinelemesi", `SONUÇ: ${doldur("yukarıda (1) ve (2) numaralı bentlerde ", 60_000)}`],
    ["açıklanan yinelemesi", `SONUÇ: ${doldur("açıklanan ")}`],
    ["numara yinelemesi", `SONUÇ: ${doldur("1) ")}`],
    ["tek harf", doldur("a")],
    ["rakam", doldur("1")],
    ["açık parantez", doldur("(")],
    ["tırnak", doldur('"')],
    ["nokta", doldur(". A")],
    ["satır sonu", doldur("\n")],
    ["KARAR satırları", doldur("KARAR\n")],
    ["büyük harfli satırlar", doldur("AÇIKLAMA BÖLÜMÜ\n")],
    ["karar verildi", doldur("karar verildi ")],
    ["karşı oy satırları", doldur("\nkarşı oy ")],
    ["reddine dizisi", doldur("reddine, ")],
    ["niteleme dizisi", doldur("reddine, iptale yönelik ")],
    ["künye satırları", doldur("HÜKÜM : reddine\n")],
    ["birleşik nokta", doldur("i\u0307")],
    ["karışık sınıflı birleşik işaret dizisi", `a${doldur("\u0323\u0307\u0301\u0327", 100_000)}`],
    ["yumuşak tire ve başka yazıların işaretleri", `\u00ada${doldur("\u05b0\u05c1\u064b\u0651", 100_000)}`],
    ["rakamla başlayan kısa satırlar", doldur("1 söz\n", 1_000_000)],
    ["boşluk", doldur(" ")],
  ])("%s", (_ad, metin) => {
    sureli(metin + KAPANIS);
  });

  // Kararı verenle "kararın" arasında sıralanan dosya numaraları ("… mahkemesinin 2020/1, 2020/2, … sayılı kararının"). Kalıp bir belirteci iki yoldan eşleştirdiğinde süre her sayıda ikiye
  // katlanıyordu (24 sayıda 2 saniye). Pencere 160 karakterdir: uzun belirteçten az sayıda sığar, onun için cümle yinelenir.
  test.each([
    ["1,", 45, 1],
    ["2020/1,", 45, 1],
    ["2020/1,", 17, 60],
    ["esas,", 24, 60],
    ["2020/1", 17, 60],
  ])("kararı verenden sonra '%s' dizisi (%i sayı, %i cümle)", (sayi, kez, cumle) => {
    const kaldirma = `mahkeme${` ${sayi}`.repeat(kez)} x kararın kaldırılmasına, ruhsatın iptaline ilişkin işlemin İPTALİNE, `;
    sureli(`Dosya incelendi, gereği düşünüldü:\nSONUÇ: Açıklanan nedenlerle; ${kaldirma.repeat(cumle)}12.11.2026 gününde oybirliğiyle karar verildi.`);
  });

  // Kendi başına tam girdiler: her biri belirli bir yolu çalıştırır (kapanışsız metin, iki kapanış arası, hüküm cümlesinin içinde uzun dizi). İlk altısı karesel döngülerdi:
  // 50.000 karakterde 3–12 saniye. Karar metni dış kaynaktan geldiği için bu bir CPU tüketme yoludur.
  const cumlede = (dizi: string) => `SONUÇ: ${dizi} hükmün BOZULMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`;
  const AYRI = "x ".repeat(120); // fiilden önceki sabit pencereler diziyi görmesin
  const PENCEREDE = 110_000; // SONUÇ başlığı da taranan pencerede kalsın (hüküm bölümü yolu)
  test.each([
    ["satır sonu olmayan 'karşı görüş' dizisi, kapanış yok", doldur("karşı görüş ")],
    ["iki kapanış arasında 'karşı görüş' dizisi", `SONUÇ: hükmün ONANMASINA, 1.1.2020 gününde oybirliğiyle karar verildi. ${doldur("karşı görüş ")}hükmün BOZULMASINA, 2.2.2021 gününde oybirliğiyle karar verildi.`],
    ["karşı oy kaydında 'A ve ' dizisi", cumlede(`${doldur("A ve ")}B.C.'nin karşı oyu ve oy çokluğuyla`)],
    ["karşı oy kaydından önce açık parantezler", cumlede(`${doldur("(")} karşı oyu ve oy çokluğuyla`)],
    ["'karşıoy' dizisi", cumlede(doldur("karşıoy"))],
    ["'dosya' dizisi", cumlede(`${doldur("dosya", PENCEREDE)} ${AYRI}masrafın iadesine,`)],
    ["'vekaletücret' dizisi", cumlede(`${doldur("vekaletücret", PENCEREDE)} ${AYRI}tahsiline,`)],
    ["parantezli fiiller", cumlede(doldur("()davanın REDDİNE, ", PENCEREDE))],
    ["iç içe parantezde fiiller", cumlede(`${doldur("(", 30_000)}${doldur("a REDDİNE, ", 60_000)}${doldur(")", 30_000)}`)],
    ["fiil ve başlık satırları", cumlede(doldur("davanın REDDİNE,\nKARAR:\n", PENCEREDE))],
    ["niteleme eşleri", cumlede(`${doldur("a olmadığına, ", PENCEREDE)}b olduğuna yönelik itirazın reddine,`)],
    ["üye zincirleri", cumlede(doldur(`${"üye a ve ".repeat(24)}x; Üye A.B.'nin hükmün bozulmasına dair karşı oyu; `, PENCEREDE))],
    ["üyelerin görüşleri", cumlede(`${doldur(", Üye A.B.'nin hükmün bozulmasına", PENCEREDE)} yönelen karşı oyları ve oy çokluğuyla,`)],
    ["unvansız karşı oylar", cumlede(doldur("Ayşe Örnek ve Can'ın iptaline ilişkin karşı oyu, ", PENCEREDE))],
    ["tebliğname istemleri", cumlede(doldur("tebliğnamede hükmün bozulmasına, ", PENCEREDE))],
    ["savcı görüşü satırları", cumlede(doldur("savcı görüşü:\n", PENCEREDE))],
    ["özneli listeler", cumlede(doldur("mahkemece; 1- ", PENCEREDE))],
    ["özneli liste ve anlatı kapanışları", cumlede(`mahkemece; 1- ${doldur("karar verilmiş ", PENCEREDE)}`)],
    ["sahipli talep dizileri", cumlede(doldur("davacının kaydının iptaline, tesciline yönelik talebi, ", PENCEREDE))],
    ["talep hakkında karar verilmesine yer olmadığına", cumlede(doldur("hükmün BOZULMASINA, sanığın TAHLİYESİNE ilişkin talep hakkında KARAR VERİLMESİNE YER OLMADIĞINA, ", PENCEREDE))],
    ["bitişik tırnak yığını", cumlede(doldur("'", PENCEREDE))],
    ["aktarılan hükümler ve uzun satır", `Dosya incelendi. ${"davanın KABULÜNE, ".repeat(900)}${doldur("a b ", 90_000)}\nTemyiz itirazlarının kabulü ile hükmün BOZULMASINA, 1.2.2020 gününde oybirliğiyle karar verildi.`],
    ["uzun satır, altında büyük harfli hüküm", `Dosya incelendi, gereği düşünüldü: ${doldur(`${"a".repeat(111)}\nREDDİNE,`, PENCEREDE)}\nhükmün BOZULMASINA, 1.2.2020 gününde oybirliğiyle karar verildi.`],
    ["tırnak yığınları arasında gönderme", `Dosya incelendi, gereği düşünüldü: ${doldur(`${'"'.repeat(102)} GÖNDERİLMESİNE `, PENCEREDE)}\nhükmün BOZULMASINA, 1.2.2020 gününde oybirliğiyle karar verildi.`],
    ["seçenekli hükümden önce iade dizisi", `SONUÇ: ${"malın iadesine, ".repeat(900)}${doldur("söz.a ", 90_000)}aksi hâlde davanın açılmamış sayılmasına karar verilmesine, 12.11.2026 gününde oybirliğiyle karar verildi.`],
    ["'dair' ile biten fiiller ve sıra sayıları", `SONUÇ: ${"reddine dair, ".repeat(900)}${"1. ".repeat(32_000)} bitti. Böyledir. Oybirliğiyle karar verildi 12.11.2026`],
    ["birbirine bağlanan 'bunun …' kalemleri", cumlede(`${"bunun masrafının tebliğ tahsiline, ".repeat(990)}${AYRI.repeat(290)}`)],
    ["numaralı basmakalıp giriş kalemleri", `SONUÇ: ${Array.from({ length: 1_445 }, (_, i) => `${i}- Yukarıda (${i}) numaralı bentte açıklanan nedenlerle hükmün BOZULMASINA,\n`).join("")}12.11.2026 gününde oybirliğiyle karar verildi.`],
  ])("%s", (_ad, metin) => {
    expect(metin.length).toBeGreaterThan(100_000);
    sureli(metin);
  });

  // Yan karar ölçütü yalnız hukuk dairesinin okunan alt mahkeme hükmünde çalışır; ilk ikisi kareseldi (40.000 karakterde yarım saniye).
  const hukukta = (govde: string, nesne: string) =>
    [
      "9. Hukuk Dairesi         2024/6946 E.  ,  2026/8666 K.",
      "",
      "MAHKEMESİ : Asliye Hukuk Mahkemesi",
      "KARAR : Davanın kabulü",
      "",
      `Dosya incelendi, gereği düşünüldü: ${govde}`,
      `SONUÇ: ${nesne} ONANMASINA, 12.11.2026 gününde oybirliğiyle karar verildi.`,
    ].join("\n");
  test.each([
    ["hükümde bitişik 'tashih' dizisi", hukukta("", `${doldur("tashih", PENCEREDE)} kararın`)],
    ["hükümde 'karar ile ek karar' dizisi", hukukta("", `${doldur("karar ile ek karar ", PENCEREDE)} ek kararın`)],
    ["hükümde 'temyiz isteminin' dizisi", hukukta("", `${doldur("temyiz isteminin süre yönünden ", PENCEREDE)}hükmün`)],
    ["anlatıda bitişik 'temyiz istem' dizisi", hukukta(doldur("temyiz istem", 200_000), "hükmün")],
    ["anlatıda 'temyiz isteminin reddine dair' dizisi", hukukta(doldur("temyiz isteminin reddine dair "), "hükmün")],
    ["anlatıda 'temyiz isteminin reddine dair karar' dizisi", hukukta(doldur("temyiz isteminin reddine dair karar davalı vekilince "), "hükmün")],
  ])("yan karar ölçütü: %s", (_ad, metin) => {
    expect(metin.length).toBeGreaterThan(100_000);
    sureli(metin);
  });

  test("içindekiler sınırlı sayıda satıra bakar: 20.000 satırdan sonraki başlık aranmaz", () => {
    const metin = (satir: number) => `Dosya incelendi, gereği düşünüldü:\nGEREKÇE\n${"söz\n".repeat(satir)}DEĞERLENDİRME\nsöz${KAPANIS}`;
    expect(iskelet(metin(10_000)).satir("İçindekiler: ")).toBe("GEREKÇE; DEĞERLENDİRME");
    expect(iskelet(metin(25_000)).satir("İçindekiler: ")).toBe("GEREKÇE");
  });

  test("künye tarihinin ayıramadığı birden çok uzun karar", () => {
    sureli(Array.from({ length: 4 }, () => doldur("Dosya incelendi, gereği düşünüldü. ", 130_000) + KAPANIS).join(""), Sonuc.parse({ ...YARGITAY, karar_tarihi: null }));
  });
});
