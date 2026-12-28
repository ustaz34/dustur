// Özütte kimin sözü: karşı oy etiketsiz kalmaz, çoğunluğun gerekçesi karşı oy diye işaretlenmez (denetim, araçlar 1 ve 2).
//
// Metinler uydurmadır: yalnız kararların YAPISINI taşır (kapanış, imza, başlık biçimleri). Biçimler yerel 20.896 kararın kapanıştan sonraki satırlarından derlendi; içerik ve adlar uydurmadır.

import { describe, expect, test } from "vitest";

import { derinlikUygula, EXTRACT_TAVAN_KARAKTER, type DerinlikSonucu } from "../src/derinlik";
import { ayriGorusler } from "../src/hukum-ozeti";
import { Belge, Sonuc } from "../src/tipler";

const TARIH = "2026-11-12";
const kunye = (ek: Record<string, unknown> = {}): Sonuc =>
  Sonuc.parse({
    tip: "karar",
    kaynak: "bedesten",
    kimlik: "bedesten:1",
    tur: "YARGITAYKARARI",
    mahkeme: "Yargıtay",
    daire: "3. Hukuk Dairesi",
    esas_no: "2026/11",
    karar_no: "2026/22",
    karar_tarihi: TARIH,
    resmi_link: "https://ornek.invalid/karar",
    tr_uri: "tr://yargitay/3-hukuk-dairesi/2026-11/2026-22",
    ...ek,
  });
const belge = (metin: string, k: Sonuc | null = kunye()): Belge => Belge.parse({ kunye: k, mime: "text/html", metin, ham_sha256: "a".repeat(64), ham_b64: null });
const ozut = (metin: string, sorgu: string, k?: Sonuc | null): DerinlikSonucu => derinlikUygula(belge(metin, k), "extract", { sorgu });

// --- parçalar -----------------------------------------------------------------------------------------------------------

const KUNYE = "3. Hukuk Dairesi 2026/11 E. , 2026/22 K.";
const GIRIS = "Taraflar arasındaki tahliye davasının yapılan yargılaması sonunda verilen kararın temyizi üzerine dosya incelendi, gereği düşünüldü:";
const GEREKCE = "Boş kâğıda atılan imzanın sonradan doldurulması taahhüdü kendiliğinden geçersiz kılmaz; İSPATYÜKÜ kiracıdadır.";
const COKLUK = "SONUÇ: Açıklanan nedenlerle hükmün BOZULMASINA, 12.11.2026 tarihinde oyçokluğuyla karar verildi.";
const BIRLIK = "SONUÇ: Açıklanan nedenlerle hükmün BOZULMASINA, 12.11.2026 tarihinde oybirliğiyle karar verildi.";
const IMZA = "Başkan Üye Üye Üye Üye";
const AZINLIK = "Tahliye taahhüdü kiracının iradesini yansıtmadığından kiracı lehine KARİNE kabul edilmelidir.";
const VEDA = "Hükmün onanması gerektiği düşüncesiyle sayın çoğunluğun görüşüne katılmıyorum.";

/** Aranan söz, geçtiği paragrafın etiketi (`null`: etiketsiz). */
type Beklenen = readonly (readonly [string, string | null])[];
type Ornek = readonly [ad: string, satirlar: readonly string[], beklenen: Beklenen];

const ARDI: readonly (readonly [string, string])[] = [
  ["KARŞI OY", "karşı oy"],
  ["KARŞI OY YAZISI", "karşı oy"],
  ["KARŞIOY", "karşı oy"],
  ["Karşı Oy", "karşı oy"],
  ["- KARŞI OY -", "karşı oy"],
  ["K A R Ş I O Y", "karşı oy"],
  ["K A R Ş I  O Y", "karşı oy"],
  ["(X) KARŞI OY :", "karşı oy"],
  ["(X)-KARŞI OY:", "karşı oy"],
  ["(X)_KARŞI OY :", "karşı oy"],
  ["KARSIOY YAZISI", "karşı oy"], // harfi yanlış okunmuş eski metin
  ["X - KARŞI OY:", "karşı oy"],
  ["(XX) KARŞI OY:", "karşı oy"],
  ["KARŞI OY (X):", "karşı oy"],
  ["(X) GEREKÇEDE KARŞI OY :", "karşı oy"],
  ["USUL YÖNÜNDEN KARŞI OY", "karşı oy"],
  ["KISMİ KARŞI DÜŞÜNCE", "karşı oy"],
  ["KARŞI GÖRÜŞ", "karşı oy"],
  ["AZLIK OYU", "karşı oy"],
  ["AYRIŞIK OY", "karşı oy"],
  ["KARŞIOY GEREKÇESİ", "karşı oy"],
  ["Üye A.B.'nin Karşı Oy Gerekçesi", "karşı oy"],
  ["12.11.2026 Tarihli ve 26-32/939-397 Sayılı Karara İlişkin KARŞI OY GEREKÇESİ", "karşı oy"],
  ["KARŞI\nOY YAZISI", "karşı oy"],
  ["MUHALEFET ŞERHİ", "muhalefet şerhi"],
  ["Muhalefet Şerhi", "muhalefet şerhi"],
  ["MUHALEFET", "muhalefet şerhi"],
  ["FARKLI GEREKÇE", "farklı gerekçe"],
  ["Başkanvekili C.D.'nin FARKLI\nGEREKÇESİ", "farklı gerekçe"],
  ["DEĞİŞİK GEREKÇE", "değişik gerekçe"],
  ["EK GEREKÇE", "ek gerekçe"],
  ["AYRIŞIK GEREKÇE", "ayrışık gerekçe"],
  ["KARŞIOY GEREKÇESİ ile DEĞİŞİK GEREKÇE", "karşı oy ya da ek gerekçe"],
];

const ORNEKLER: readonly Ornek[] = [
  ...ARDI.map(([baslik, ad]): Ornek => [`başlık «${baslik.replace("\n", "⏎")}»`, [KUNYE, GIRIS, GEREKCE, COKLUK, IMZA, baslik, AZINLIK, VEDA], [["ispatyükü", null], ["karine", ad], ["katılmıyorum", ad]]]),
  ["başlık metinle bitişik", [KUNYE, GIRIS, GEREKCE, COKLUK, `KARŞI OY: ${AZINLIK}`, VEDA], [["ispatyükü", null], ["karine", "karşı oy"], ["katılmıyorum", "karşı oy"]]],
  ["başlık yok, yazı karşı oydur", [KUNYE, GIRIS, GEREKCE, COKLUK, IMZA, AZINLIK, VEDA], [["ispatyükü", null], ["karine", "karşı oy ya da ek gerekçe"], ["katılmıyorum", "karşı oy ya da ek gerekçe"]]],
  ["oybirliği, ama üyenin ek gerekçesi var", [KUNYE, GIRIS, GEREKCE, BIRLIK, "EK GEREKÇE", AZINLIK], [["ispatyükü", null], ["karine", "ek gerekçe"]]],
  ["satır sonu olmayan metin", [`${GIRIS} ${GEREKCE} ${COKLUK} KARŞI OY ${AZINLIK}`], [["ispatyükü", null], ["karine", "karşı oy"]]],
  ["satır sonu olmayan metin, başlık küçük harfli", [`${GIRIS} ${GEREKCE} ${COKLUK} Karşı oy: ${AZINLIK} ${VEDA}`], [["ispatyükü", null], ["karine", "karşı oy"]]],
  [
    "art arda üç görüş, her biri kendi adıyla",
    [KUNYE, GIRIS, GEREKCE, COKLUK, IMZA, "KARŞIOY GEREKÇESİ", "Kuralın BİRİNCİSÖZ yönünden iptali gerekir.", "Üye", "FARKLI GEREKÇE", "Sonuca İKİNCİSÖZ ile katılıyorum.", "Üye", "KARŞIOY", "Kural ÜÇÜNCÜSÖZ bakımından belirsizdir."],
    [["birincisöz", "karşı oy"], ["ikincisöz", "farklı gerekçe"], ["üçüncüsöz", "karşı oy"]],
  ],
  [
    "karşı oy çoğunluğun kapanışını aynı tarihle aktarıyor",
    [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", AZINLIK, "Dairemizce 12.11.2026 tarihinde oyçokluğuyla karar verildi.", "Bu sonuca SONSÖZ nedeniyle varılamaz.", VEDA],
    [["ispatyükü", null], ["karine", "karşı oy"], ["sonsöz", "karşı oy"]],
  ],
  [
    "karşı oyun kendi bölümleri",
    [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", "GEREKÇE", AZINLIK, "SONUÇ", "Açıklanan nedenlerle SONSÖZ olarak hükmün onanmasına karar verilmesi gerekir."],
    [["karine", "karşı oy"], ["sonsöz", "karşı oy"]],
  ],
  [
    "Danıştay: tetkik hâkimi ve savcı düşüncesi çoğunluktan öncedir, karşı oy değildir",
    ["DANIŞTAY SEKİZİNCİ DAİRE", "DANIŞTAY TETKİK HÂKİMİ DÜŞÜNCESİ: Temyiz isteminin TETKİKSÖZÜ nedeniyle reddi gerektiği düşünülmektedir.", "TÜRK MİLLETİ ADINA", "Karar veren Danıştay Sekizinci Dairesince gereği görüşüldü:", GEREKCE, "KARAR SONUCU:", "Açıklanan nedenlerle; 1. Temyiz isteminin reddine, 2. Kararın onanmasına, 12/11/2026 tarihinde oyçokluğuyla karar verildi.", "(X) KARŞI OY :", AZINLIK, "(XX) KARŞI OY :", "Kararın İKİNCİSÖZ yönünden bozulması gerekir."],
    [["tetkiksözü", null], ["ispatyükü", null], ["karine", "karşı oy"], ["ikincisöz", "karşı oy"]],
  ],
  [
    "Rekabet Kurulu: «karar verilmiştir», karşı oy kararın yarısından uzun",
    ["Dosya Sayısı: 2026-1-1", "I. SONUÇ", GEREKCE, "Düzenlenen rapora göre 4054 sayılı Kanun'un 4. maddesinin ihlal edildiğine OYÇOKLUĞU ile karar verilmiştir.", "KARŞI OY GEREKÇESİ", ...Array.from({ length: 12 }, () => "Kurul çoğunluğunun pazar tanımı dosyadaki verilerle uyuşmamaktadır."), AZINLIK],
    [["ispatyükü", null], ["karine", "karşı oy"]],
  ],
  [
    "Ceza Genel Kurulu: azınlık görüşü gerekçenin içinde, birkaç paragraf",
    ["Ceza Genel Kurulu 2026/11 E. , 2026/22 K.", GIRIS, GEREKCE, "Çoğunluk görüşüne katılmayan Ceza Genel Kurulu Üyesi A.B.;", `"${AZINLIK}`, 'Bu nedenle direnme hükmünün ORTASÖZ yönünden onanması gerektiği," düşüncesiyle,', "Çoğunluk görüşüne katılmayan üç Ceza Genel Kurulu Üyesi de; BENZERSÖZ düşüncelerle karşı oy kullanmışlardır.", "Bu itibarla ÇOĞUNLUKSÖZÜ uyarınca itirazın kabulüne karar verilmelidir.", COKLUK],
    [["ispatyükü", null], ["karine", "karşı oy"], ["ortasöz", "karşı oy"], ["benzersöz", "karşı oy"], ["çoğunluksözü", null]],
  ],
  [
    "Hukuk Genel Kurulu: çoğunlukça benimsenmeyen görüş aynı paragrafta gerekçeyle birlikte",
    ["Hukuk Genel Kurulu 2026/11 E. , 2026/22 K.", GIRIS, `${GEREKCE} Hukuk Genel Kurulunda yapılan görüşmeler sırasında, KARİNE bulunduğundan direnme kararının onanması gerektiği görüşü ileri sürülmüş ise de, bu görüş Kurul çoğunluğunca benimsenmemiştir. Hâl böyle olunca DEVAMSÖZÜ gereği karar bozulmalıdır.`, COKLUK],
    [["ispatyükü", null], ["karine", "çoğunluğun benimsemediği görüş"], ["devamsözü", null]],
  ],
  [
    "AYM bireysel başvuru: aktarılan Danıştay karşı oyu yalnız tırnağın içidir",
    ["A.B. BAŞVURUSU", "10. Dairenin karşıoy gerekçesinin ilgili kısmı şöyledir:", `“${AZINLIK}`, "Bu nedenle ORTASÖZ yönünden karara katılmıyorum.”", `11. ${GEREKCE}`, "HÜKÜM", "Açıklanan gerekçelerle başvurunun KABUL EDİLEMEZ OLDUĞUNA 12/11/2026 tarihinde OYBİRLİĞİYLE karar verildi."],
    [["karine", "karşı oy"], ["ortasöz", "karşı oy"], ["ispatyükü", null]],
  ],
  // --- çoğunluğun ya da başkasının sözü: etiket yok ---
  ["gerekçede karşı oydan söz ediliyor", [KUNYE, GIRIS, `Bozma ilamındaki karşı oyda da belirtildiği üzere ${GEREKCE}`, "Direnme kararında özel dairenin karşı oy yazısına ATIFSÖZÜ yapılmıştır.", BIRLIK], [["ispatyükü", null], ["atıfsözü", null]]],
  ["ilk derece ve istinaf özetleri", [KUNYE, "İlk derece mahkemesince ÖZETBİR gerekçesiyle davanın reddine karar verilmiş; karar 03.02.2025 tarihinde oyçokluğuyla karar verildi.", "Bölge adliye mahkemesince, bir üyenin muhalefet şerhine rağmen ÖZETİKİ gerekçesiyle başvurunun esastan reddine karar verilmiştir.", GIRIS, GEREKCE, BIRLIK], [["özetbir", null], ["özetiki", null], ["ispatyükü", null]]],
  ["ortağın karşı oyu ve muhalefet şerhi (şirketler hukuku)", [KUNYE, GIRIS, "Davacı pay sahibi genel kurulda ORTAKSÖZÜ ile karşı oy kullanmış, muhalefet şerhini tutanağa yazdırmıştır.", "Yönetim kurulu üyesi toplantıda karşı oy kullandı; önerisi pay sahiplerinin çoğunluğunca benimsenmemiştir, ÜYESÖZÜ incelenmelidir.", GEREKCE, BIRLIK], [["ortaksözü", null], ["üyesözü", null], ["ispatyükü", null]]],
  ["suçun adında «muhalefet», satırı bölünmüş", [KUNYE, "SUÇ : 6136 SAYILI", "KANUNA MUHALEFET", GIRIS, "6136 sayılı Kanuna", "MUHALEFET", `suçundan kurulan hükümde ${GEREKCE}`, BIRLIK], [["ispatyükü", null]]],
  ["«değişik gerekçeyle» onama", [KUNYE, GIRIS, `${GEREKCE} Hükmün bu değişik gerekçeyle onanması gerekir.`, "SONUÇ: Hükmün değişik gerekçe ile ONANMASINA, 12.11.2026 tarihinde oybirliğiyle karar verildi."], [["ispatyükü", null], ["değişik", null]]],
  ["kapanıştan sonraki tefhim ve elektronik imza notu", [KUNYE, GIRIS, GEREKCE, BIRLIK, "12.11.2026 gününde verilen işbu karar TEFHİMSÖZÜ ile sanık müdafiinin yokluğunda usulen ve açık olarak anlatıldı.", "Bu belge 5070 sayılı Kanun gereğince elektronik imza ile İMZASÖZÜ olarak imzalanmıştır."], [["tefhimsözü", null], ["imzasözü", null]]],
  ["kapanıştan sonra mahkemenin kendi tashih şerhi", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", AZINLIK, "TASHİH ŞERHİ", "Karar başlığındaki tarihin TASHİHSÖZÜ olarak düzeltilmesine oybirliğiyle karar verildi."], [["karine", "karşı oy"], ["tashihsözü", null]]],
  ["imzanın altındaki «(Karşı Oy)» ve üye satırları", [KUNYE, GIRIS, GEREKCE, COKLUK, "Başkan Üye Üye", "A. IMZASÖZÜ B. ÖRNEK C. DENEME", "(Karşı Oy)", "KARŞI OY", AZINLIK], [["ımzasözü", null], ["karine", "karşı oy"]]],
  ["AYM hüküm fıkrası: üyelerin karşıoyları satır başında, aynı tarihli iki kapanış", ["Esas Sayısı : 2026/11", GIRIS, GEREKCE, "Yürürlüğü durdurma isteminin REDDİNE 12.11.2026 gününde karar verildi.", "VI- SONUÇ", "A- 1. maddenin HÜKÜMBİR yönünden iptaline, A.B. ile C.D.'nin", "karşıoyları ve OYÇOKLUĞUYLA,", "B- 2. maddenin HÜKÜMİKİ yönünden iptaline, OYBİRLİĞİYLE,", "12.11.2026 gününde karar verildi.", "KARŞIOY GEREKÇESİ", AZINLIK], [["hükümbir", null], ["hükümiki", null], ["karine", "karşı oy"]]],
];

describe("özütte paragrafın sahibi", () => {
  describe.each([["boş satırlı", "\n\n"], ["tek satır sonlu", "\n"], ["CRLF", "\r\n\r\n"]])("%s", (_ad, ayrac) => {
    test.each(ORNEKLER)("%s", (_ad2, satirlar, beklenen) => {
      const metin = satirlar.join(ayrac);
      for (const [soz, ad] of beklenen) {
        const s = ozut(metin, soz);
        expect(s.uyarilar, soz).not.toContain("extract_eslesme_yok");
        const paragraf = s.metin.split("\n\n").find((p) => p.toLocaleLowerCase("tr").includes(soz))!;
        expect(/^\[([^\]…]+)\]/.exec(paragraf)?.[1] ?? null, `${soz}: ${paragraf}`).toBe(ad);
        expect(s.uyarilar.includes("karsi_oy_paragrafi"), soz).toBe(ad !== null);
        expect(s.notlar.some((n) => ad !== null && n.includes(`[${ad}]`) && n.includes("mahkemenin görüşü")), soz).toBe(ad !== null);
      }
    });
  });

  test("etiket künye tarihi olmadan ve yanlışken de aynıdır; Resmî Gazete ve künyesiz belge de sayılır", () => {
    const metin = [KUNYE, GIRIS, GEREKCE, COKLUK, IMZA, "KARŞI OY", AZINLIK].join("\n\n");
    for (const k of [kunye({ karar_tarihi: null }), kunye({ karar_tarihi: "2020-01-01" }), null]) {
      expect(ozut(metin, "karine", k).metin).toBe(`[karşı oy] ${AZINLIK}`);
      expect(ozut(metin, "ispatyükü", k).metin).toBe(GEREKCE);
    }
  });

  test("ayrışık (NFD) ve görünmez karakterli metinde yer kaymaz; görüşü olmayan karar olduğu gibi verilir", () => {
    const bozuk = (satirlar: string[]) => satirlar.join("\n\n").normalize("NFD").replaceAll("lehine", "le\u00adhi\u200bne");
    const nfd = bozuk([KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", AZINLIK]);
    expect(ozut(nfd, "yansıtmadığından").metin).toBe(`[karşı oy] ${AZINLIK}`);
    expect(ozut(nfd, "kendiliğinden").metin).toBe(GEREKCE);
    expect(ozut(bozuk([KUNYE, GIRIS, GEREKCE, BIRLIK]), "kendiliğinden").metin).toBe(bozuk([GEREKCE]));
    // tek satırda: sınır satırın içindedir
    const tek = `${GEREKCE} ${COKLUK} KARŞI OY ${AZINLIK}`.normalize("NFD");
    expect(ozut(tek, "yansıtmadığından").metin).toBe(`[karşı oy] KARŞI OY ${AZINLIK}`);
  });

  test("çoğunluk ve karşı oy birlikte eşleşirse yalnız karşı oy etiketlidir", () => {
    const s = ozut([KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", AZINLIK].join("\n\n"), "taahhüdü");
    expect(s.metin).toBe(`${GEREKCE}\n\n[…]\n\n[karşı oy] ${AZINLIK}`);
    expect(s.uyarilar).toEqual(["karsi_oy_paragrafi"]);
  });

  test("yeri ayrılamayan karşı oy: etiket yok, kuşku söylenir; başlıktan önceki paragrafta söylenmez", () => {
    const ornekler = [
      // kapanıştan önceki başlık: aktarılan daire kararının karşı oyu, nerede bittiği okunmuyor
      [kunye(), [KUNYE, GEREKCE, "KARŞI OY", AZINLIK, "Mahkemece önceki kararda direnilmiştir.", GIRIS, "Uyuşmazlık KURULSÖZÜ noktasında toplanmaktadır.", COKLUK]],
      // künye tarihi yok ve başlıktan sonra yeni bir hüküm bölümü var
      [kunye({ karar_tarihi: null }), [KUNYE, GEREKCE, "Hükmün onanmasına, 01.02.2024 tarihinde oyçokluğuyla karar verildi.", "KARŞI OY", AZINLIK, GIRIS, "Uyuşmazlık KURULSÖZÜ noktasında toplanmaktadır.", COKLUK]],
    ] as const;
    for (const [k, satirlar] of ornekler) {
      const metin = satirlar.join("\n\n");
      for (const soz of ["karine", "kurulsözü"]) {
        const s = ozut(metin, soz, k);
        expect(s.metin, soz).not.toMatch(/^\[/);
        expect(s.uyarilar, soz).toEqual(["karsi_oy_paragrafi"]);
        expect(s.notlar.join(" "), soz).toMatch(/karşı oy var.*ayrılamadı/);
      }
      expect(ozut(metin, "ispatyükü", k)).toMatchObject({ metin: GEREKCE, uyarilar: [], notlar: [] });
    }
  });

  test("oyçokluğuyla biten kararda sahibi okunamayan yazı: etiketlenmez, kuşku söylenir", () => {
    const s = ozut([KUNYE, GIRIS, GEREKCE, COKLUK, "Peşin alınan harcın istek hâlinde yatırana iadesi SONRASÖZÜ olarak yazılır."].join("\n\n"), "sonrasözü");
    expect(s.metin).not.toMatch(/^\[/);
    expect(s.uyarilar).toEqual(["karsi_oy_paragrafi"]);
  });

  test("mevzuatta ve resmî veride karşı oy aranmaz", () => {
    const mevzuat = Sonuc.parse({ tip: "mevzuat", kaynak: "bedesten_mevzuat", kimlik: "bedesten_mevzuat:1", mevzuat_no: "1", ad: "Örnek Yönetmeliği", tur: "Yönetmelik", tertip: null, rg_tarihi: null, rg_sayisi: null, gerekce_id: null, resmi_link: "https://ornek.invalid/m", tr_uri: null });
    expect(ozut(["Kurul oyçokluğuyla karar verildi.", "KARŞI OY", "Karşı oy yazısı KARİNE eklenir."].join("\n\n"), "karine", mevzuat).metin).toBe("Karşı oy yazısı KARİNE eklenir.");
  });
});

// --- emin olunamayan yer ------------------------------------------------------------------------------------------------

/** "ç": çoğunluğun sözü (etiket ve uyarı yok); "?": etiket yok, uyarı ve kuşku notu var; başka söz: etiketin kendisi. */
type Sahip = readonly (readonly [soz: string, sahip: string])[];
const BENIM = "Taahhüt KARŞISÖZÜ nedeniyle geçersizdir; bu yüzden sayın çoğunluğun görüşüne katılmıyorum.";
const USULEN = "TEFHİMSÖZÜ ile verilen işbu karar sanık müdafiinin yokluğunda usulen ve açık olarak anlatıldı.";
const CGK = "Ceza Genel Kurulu 2026/11 E. , 2026/22 K.";
const HGK = "Hukuk Genel Kurulu 2026/11 E. , 2026/22 K.";
const IDDK = "Danıştay İdari Dava Daireleri Kurulu 2026/11 E. , 2026/22 K.";
const AYM_SONU = ["HÜKÜM", "Başvurunun KABUL EDİLEMEZ OLDUĞUNA 12/11/2026 tarihinde OYBİRLİĞİYLE karar verildi."];
const uzat = (n: number): string => "Kurul bu sonuca dosyadaki bütün delilleri birlikte değerlendirerek varmıştır. ".repeat(Math.ceil(n / 78)).trim();

const SAHIPLER: readonly (readonly [ad: string, satirlar: readonly string[], beklenen: Sahip])[] = [
  // azınlık görüşü tek cümledir: bittiği yerde biter
  ["CGK iki uyuşmazlık: ilk azınlık «görüşündedirler» ile biter", [CGK, GIRIS, "Çoğunluk görüşüne katılmayan iki Ceza Genel Kurulu Üyesi; KARŞISÖZÜ suçun oluşmadığı görüşündedirler.", `2- İkinci uyuşmazlık yönünden: ${GEREKCE}`, "Çoğunluk görüşüne katılmayan üç Ceza Genel Kurulu Üyesi; İKİNCİSÖZ teşebbüs bulunduğu düşüncesiyle karşı oy kullanmışlardır.", COKLUK], [["karşısözü", "karşı oy"], ["ispatyükü", "ç"], ["ikincisöz", "karşı oy"]]],
  ["CGK iki uyuşmazlık, tırnaklı: ilk azınlık «belirtmişlerdir» ile biter", [CGK, GIRIS, 'Çoğunluk görüşüne katılmayan iki Ceza Genel Kurulu Üyesi; "KARŞISÖZÜ suç oluşmamıştır. Beraat gerekir." şeklindeki düşüncelerini belirtmişlerdir.', `2- İkinci uyuşmazlık yönünden: ${GEREKCE}`, 'Çoğunluk görüşüne katılmayan üç Ceza Genel Kurulu Üyesi; "İKİNCİSÖZ teşebbüs vardır." düşüncesiyle karşı oy kullanmışlardır.', COKLUK], [["karşısözü", "karşı oy"], ["ispatyükü", "ç"], ["ikincisöz", "karşı oy"]]],
  ["CGK: azınlığın cümlesi tanınmayan fiille bitiyor, arası kuşkuludur", [CGK, GIRIS, "Çoğunluk görüşüne katılmayan iki Ceza Genel Kurulu Üyesi; KARŞISÖZÜ yönünde fikir beyan etmişlerdir.", GEREKCE, "Çoğunluk görüşüne katılmayan üç Ceza Genel Kurulu Üyesi; İKİNCİSÖZ düşüncesiyle karşı oy kullanmışlardır.", COKLUK], [["karşısözü", "?"], ["ispatyükü", "?"], ["ikincisöz", "karşı oy"]]],
  ["CGK: sanığın genel kurulda kullandığı oy", [CGK, "Çoğunluk görüşüne katılmayan bir Ceza Genel Kurulu Üyesi; KARŞISÖZÜ suçun oluşmadığı görüşündedir.", GEREKCE, "Sanık, genel kurulda olumlu oy kullanmıştır.", COKLUK], [["karşısözü", "karşı oy"], ["ispatyükü", "ç"]]],
  ["azınlığın oyu 40.000 karakterden uzakta aranmaz", [CGK, "Çoğunluk görüşüne katılmayan bir Ceza Genel Kurulu Üyesi; KARŞISÖZÜ yönünde fikir beyan etmiştir.", GEREKCE, uzat(41_000), "Bir üye, UZAKSÖZ düşüncesiyle karşı oy kullanmıştır.", COKLUK], [["karşısözü", "?"], ["ispatyükü", "ç"], ["uzaksöz", "ç"]]],
  ["uzun tırnaklı azınlık görüşü (30.000 karakter) sonuna dek karşı oydur", [CGK, GIRIS, 'Çoğunluk görüşüne katılmayan bir Ceza Genel Kurulu Üyesi; "KARŞISÖZÜ suç oluşmamıştır.', uzat(30_000), 'Bu nedenle SONSÖZ gereği onanması gerektiği," düşüncesiyle karşı oy kullanmıştır.', GEREKCE, COKLUK], [["karşısözü", "karşı oy"], ["sonsöz", "karşı oy"], ["ispatyükü", "ç"]]],
  ["kooperatif: çoğunluk sağlanamadığından ertelenen genel kurula katılmayan üyeler", [HGK, GIRIS, "Çoğunluk sağlanamadığından ertelenen genel kurula katılmayan kooperatif üyelerinin OLAYSÖZÜ itirazları incelenmiştir.", GEREKCE, "Davacı ret oyu vermiş, üyelerin tamamı oy kullanmıştır.", BIRLIK], [["olaysözü", "ç"], ["ispatyükü", "ç"]]],
  ["yönetim kurulunun çoğunluk kararına katılmayan üyesi", [HGK, GIRIS, "Şirket yönetim kurulunda çoğunluğun kararına katılmayan yönetim kurulu üyesi OLAYSÖZÜ ile dava açmıştır.", GEREKCE, "Yönetim Kurulu Üyesi A.B., ÜYESÖZÜ gerekçesiyle karşı oy kullanmıştır.", BIRLIK], [["olaysözü", "ç"], ["ispatyükü", "ç"], ["üyesözü", "ç"]]],
  // «çoğunluk» sözü olmadan ya da başka kurulmuş azınlık cümleleri
  ["CGK: «katılmayan;⏎İki … Üyesi; …⏎Düşünceleriyle karşı oy kullanmışlardır»", [CGK, GIRIS, GEREKCE, "Uyuşmazlık konusuna ilişkin olarak yapılan oylamalarda çoğunluk görüşüne katılmayan;", "İki Ceza Genel Kurulu Üyesi; KARŞISÖZÜ eksik araştırmayla hüküm kurulduğu,", "Bir Ceza Genel Kurulu Üyesi ise; İKİNCİSÖZ suçun sabit olduğu,", "Düşünceleriyle karşı oy kullanmışlardır.", COKLUK], [["karşısözü", "karşı oy"], ["ikincisöz", "karşı oy"], ["ispatyükü", "ç"]]],
  ["CGK: «Bir kısım Kurul Üyesi, … gerekçesiyle karşı oy kullanmışlardır»", [CGK, GIRIS, GEREKCE, "Bir kısım Kurul Üyesi, KARŞISÖZÜ uyuşmazlığın Genel Kurulda çözülmesi gerektiği gerekçesiyle karşı oy kullanmışlardır.", COKLUK], [["karşısözü", "?"], ["ispatyükü", "ç"]]],
  ["CGK: aktarılan dairenin üyesi, tırnaklı", [CGK, GIRIS, 'Daire Üyesi A.B.; "KARŞISÖZÜ kastın öldürmeye yönelik olmadığı açıktır. Hükmün onanması gerekir." düşüncesiyle karşı oy kullanmıştır.', GEREKCE, COKLUK], [["karşısözü", "karşı oy"], ["ispatyükü", "ç"]]],
  ["CGK: «iştirak etmeyen»", [CGK, GIRIS, GEREKCE, "Çoğunluk görüşüne iştirak etmeyen iki Ceza Genel Kurulu Üyesi; KARŞISÖZÜ suçun oluşmadığı düşüncesiyle karşı oy kullanmışlardır.", COKLUK], [["karşısözü", "karşı oy"], ["ispatyükü", "ç"]]],
  ["HGK: «çoğunluk tarafından kabul edilmemiştir»", [HGK, GIRIS, GEREKCE, "Hukuk Genel Kurulunda yapılan görüşmeler sırasında bir kısım üyelerce KARŞISÖZÜ kararın onanması gerektiği savunulmuş ise de, bu görüş çoğunluk tarafından kabul edilmemiştir.", COKLUK], [["karşısözü", "çoğunluğun benimsemediği görüş"], ["ispatyükü", "ç"]]],
  ["ilk derecenin karşı oyunu anlatan paragraf", [KUNYE, GIRIS, "İlk derece mahkemesinde bir üye, ÖZETSÖZÜ davanın kabulü gerektiği görüşüyle karşı oy kullanmıştır.", GEREKCE, BIRLIK], [["özetsözü", "ç"], ["ispatyükü", "ç"]]],
  // kapanıştan sonraki başlıksız metin
  ["ilk derece: künye günlü ara karar kapanış değildir, «yüzüne karşı oy birliği» karşı oy değildir", ["12/11/2026 tarihli celsede tahkikatın bittiği bildirilerek sözlü yargılamaya geçilmesine karar verildi.", `GEREKÇE: ${GEREKCE}`, "HÜKÜM: Davanın HÜKÜMSÖZÜ gereği KABULÜNE, itirazın iptaline,", "Davacı vekilinin yüzüne karşı oy birliği ile verilen TEFHİMSÖZÜ karar açıkça okunup usulen anlatıldı."], [["ispatyükü", "ç"], ["hükümsözü", "ç"], ["tefhimsözü", "ç"]]],
  ["ilk derece: gerekçede «aranan çoğunluk»", ["12/11/2026 tarihli duruşmada tedbir talebinin reddine karar verildi.", "GEREKÇE: Genel kurulda aranan çoğunluk SAĞLANMASÖZÜ nedeniyle oluşmamış, karar iptal edilebilir niteliktedir.", "HÜKÜM: Davanın KABULÜNE, genel kurul kararının iptaline,", "Dair verilen karar açıkça okunup usulen anlatıldı."], [["sağlanmasözü", "ç"]]],
  ["oybirliğinden sonra EK KARAR", [KUNYE, GIRIS, GEREKCE, BIRLIK, "EK KARAR", "Dairemizce verilen kararda TASHİHSÖZÜ çoğunluk hissesinin yanlış yazıldığı anlaşılmakla düzeltilmesine karar verildi."], [["ispatyükü", "ç"], ["tashihsözü", "ç"]]],
  ["oybirliğinden sonra başlıksız düzeltme yazısı", [KUNYE, GIRIS, GEREKCE, BIRLIK, "Kararda TASHİHSÖZÜ çoğunluk hissesinin ve azlık payının yanlış yazıldığı anlaşılmıştır."], [["tashihsözü", "ç"]]],
  ["kapanıştan sonra yeni bölüm, ardında birinci kişi: hepsi kuşkuludur", ["12/11/2026 tarihli celsede sözlü yargılamaya geçilmesine karar verildi.", `GEREKÇE: ${GEREKCE}`, "HÜKÜM: Davanın KABULÜNE,", BENIM], [["ispatyükü", "?"], ["karşısözü", "?"]]],
  ["kapanıştan sonra «çoğunluğun kararına katılmak mümkün olmamıştır»", [KUNYE, GIRIS, GEREKCE, COKLUK, "Taahhüt KARŞISÖZÜ nedeniyle geçersizdir ve çoğunluğun bozma kararına katılmak mümkün olmamıştır."], [["karşısözü", "karşı oy ya da ek gerekçe"]]],
  ["tanınmayan başlık, birinci kişi geçmiş zamanda: «görüşüne katılamadım»", [KUNYE, GIRIS, GEREKCE, COKLUK, "2026/22 SAYILI KARARA KARŞI ŞAHSİ OYUM:", "Kararın KARŞISÖZÜ taahhüdün geçerli olduğu yolundaki görüşüne katılamadım."], [["karşısözü", "karşı oy ya da ek gerekçe"], ["ispatyükü", "ç"]]],
  // karşı oydan sonra mahkeme yeniden konuşur
  ["karşı oydan sonra tefhim satırı", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", BENIM, USULEN], [["karşısözü", "karşı oy"], ["tefhimsözü", "ç"]]],
  ...["TASHİH KARARI", "TAVZİH KARARI", "DÜZELTME KARARI", "EK KARAR", "Ek Karar", "TASHİH VE TAVZİH KARARI", "MADDİ HATA DÜZELTME KARARI", "TAVZİH TALEBİ HAKKINDA KARAR"].map((b) => [`karşı oydan sonra «${b}»`, [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", BENIM, b, "Karar başlığındaki tarihin TASHİHSÖZÜ olarak düzeltilmesine 20.12.2026 tarihinde oybirliğiyle karar verildi."], [["karşısözü", "karşı oy"], ["tashihsözü", "ç"]]] as const),
  ["birleşen dosyanın ikinci kararı, başlığıyla", [KUNYE, GIRIS, GEREKCE, "Asıl davada hükmün ONANMASINA, 12.11.2026 tarihinde oyçokluğuyla karar verildi.", "KARŞI OY", BENIM, "BİRLEŞEN DAVADA", "Birleşen dosyada İKİNCİKARAR davalıdadır.", "SONUÇ: Birleşen davada hükmün BOZULMASINA, 12.11.2026 tarihinde oybirliğiyle karar verildi."], [["ispatyükü", "ç"], ["karşısözü", "karşı oy"], ["ikincikarar", "ç"]]],
  ["ikinci karar başlıksız: karşı oyun nerede bittiği okunamaz", [KUNYE, GIRIS, GEREKCE, "Asıl davada hükmün ONANMASINA, 12.11.2026 tarihinde oyçokluğuyla karar verildi.", "KARŞI OY", BENIM, "Öbür dosyada İKİNCİKARAR davalıdadır.", "SONUÇ: Hükmün BOZULMASINA, 12.11.2026 tarihinde oybirliğiyle karar verildi."], [["ispatyükü", "ç"], ["karşısözü", "?"], ["ikincikarar", "?"]]],
  ["karşı oyun kendi «birleşen dava» bölümü ve usulen anlatılan ilk hüküm", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", "İlk hüküm açıkça okunup usulen anlatıldı; İLKSÖZ incelenmelidir.", "BİRLEŞEN DAVADA", BENIM], [["ilksöz", "karşı oy"], ["karşısözü", "karşı oy"]]],
  ["karşı oyun kendi dava başlıkları, anlatılan ret kararı", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", "Sayın çoğunluğun görüşüne aşağıdaki nedenlerle katılmıyorum.", "ASIL DAVA YÖNÜNDEN", "Taahhüt ASILSÖZÜ geçersizdir.", "BİRLEŞEN DAVA YÖNÜNDEN", "Mahkemece BİRLEŞENSÖZÜ davanın reddine karar verilmiştir. Bu sonuç isabetli olup hükmün onanması gerekir."], [["asılsözü", "karşı oy"], ["birleşensözü", "karşı oy"], ["ispatyükü", "ç"]]],
  ["dava başlığından sonra kimin karar verdiği okunamıyor", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", BENIM, "BİRLEŞEN DAVA YÖNÜNDEN", "Mahkemece BİRLEŞENSÖZÜ davanın reddine karar verilmiştir."], [["karşısözü", "?"], ["birleşensözü", "?"]]],
  ["karşı oydan sonra kalemin notu", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", BENIM, "Not: Kararın üçüncü sayfasındaki TASHİHSÖZÜ tarih maddi hata nedeniyle düzeltilmiştir."], [["karşısözü", "karşı oy"], ["tashihsözü", "?"]]],
  // Kurul görüşmesindeki azınlığı anlatan cümle, her satırı ayrı paragraf olan aktarmada da
  ["aktarılan Hukuk Genel Kurulu kararında «bir kısım üyeler»", ["A.B. BAŞVURUSU", "12. Yargıtayın emsal kararının ilgili kısmı şöyledir:", GEREKCE, "Hukuk Genel Kurulundaki görüşmeler sırasında", "bir kısım üyeler, taahhüdün AZINLIKSÖZÜ gereği geçersiz olduğunu, kiracının", "ORTASÖZ yönünden korunması gerektiğini ileri sürmüşler ise de, bu düşünce kabul edilmemiştir.", "O hâlde taahhüt SONRASÖZÜ geçerlidir.", BIRLIK], [["ispatyükü", "ç"], ["hukuk genel", "?"], ["azınlıksözü", "?"], ["ortasöz", "?"], ["sonrasözü", "ç"]]],
  ["İdari Dava Daireleri Kurulunda «bazı üyeler»", [KUNYE, GIRIS, "Danıştay İdari Dava Daireleri Kurulunda yapılan görüşmelerde bazı üyeler işlemin AZINLIKSÖZÜ yönünden iptali gerektiğini savunmuşlardır.", GEREKCE, BIRLIK], [["azınlıksözü", "?"], ["ispatyükü", "ç"]]],
  ["kooperatifin genel kurulunda «bir kısım üyeler» mahkemenin üyesi değildir", [KUNYE, GIRIS, "Kooperatif genel kurulunda yapılan görüşmeler sırasında bir kısım üyeler, aidatın ORTAKSÖZÜ nedeniyle artırılamayacağını ileri sürmüştür.", GEREKCE, BIRLIK], [["ortaksözü", "ç"], ["ispatyükü", "ç"]]],
  // kanun yolu notu kalemindir; karşı oyun kendi savında geçen kanun yolu karşı oyundur
  ...["Kararın tebliğinden itibaren on beş gün içinde YOLSÖZÜ Danıştay'a temyiz yolu açıktır.", "İşbu karara karşı YOLSÖZÜ iki hafta içinde istinaf yoluna başvurulabilir.", "Karara karşı YOLSÖZÜ karar düzeltme yolu kapalıdır.", "KARARIN TEBLİĞİNDEN İTİBAREN ON BEŞ GÜN İÇİNDE YOLSÖZÜ TEMYİZ YOLU AÇIKTIR. 12.11.2026"].flatMap((yol): (typeof SAHIPLER)[number][] => [
    [`karşı oyun imzasından sonra «${yol}»`, [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", BENIM, "Üye A.B.", yol], [["ispatyükü", "ç"], ["karşısözü", "karşı oy"], ["yolsözü", "?"]]],
    [`karşı oyun son sözünden sonra, heyetin imzasından önce «${yol}»`, [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", BENIM, yol, IMZA], [["karşısözü", "karşı oy"], ["yolsözü", "?"]]],
  ]),
  ["karşı oyun savında kanun yolu", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", "Bu karara karşı SAVSÖZÜ temyiz yolu açıktır.", BENIM, "Üye A.B."], [["savsözü", "karşı oy"], ["karşısözü", "karşı oy"]]],
  ["imza başlığın altında, karşı oyun savında kanun yolu", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", "Üye A.B.", "Bu karara karşı SAVSÖZÜ temyiz yolu açıktır.", "Bu yüzden hükmün ARDSÖZÜ esastan incelenerek onanması gerekirdi."], [["savsözü", "karşı oy"], ["ardsözü", "karşı oy"]]],
  // Anayasa Mahkemesinin aktardığı karşı oy
  ["AYM: «ayrışık oy», içinde düz tırnaklar olan birkaç paragraf", ["10. Karar oyçokluğu ile alınmıştır. Ayrışık oy gerekçesinin ilgili kısmı şöyledir:", '"... İLKSÖZ düzenlenmiştir. Maddenin', '"yönetmelik yayımlanıncaya kadar uygulanır."', 'şeklindeki düzenlemesi "belirlilik" ilkesine ARASÖZ aykırıdır.', 'Bu nedenle SONSÖZ davanın reddine karar veren çoğunluk görüşüne katılamadık."', `11. ${GEREKCE}`, ...AYM_SONU], [["ilksöz", "karşı oy"], ["arasöz", "karşı oy"], ["sonsöz", "karşı oy"], ["ispatyükü", "ç"]]],
  ["HGK: numarasız, düz tırnak «denilmiştir» ile sürüyor", [HGK, GIRIS, "Özel Daire kararının karşı oy yazısı şöyledir:", '"KARŞISÖZÜ işlem hukuka aykırıdır, karara katılmıyorum." denilmiştir.', GEREKCE, "İlgili kural şöyledir:", '"Herkes hak arama hürriyetine sahiptir."', "Başvuru yolu SONRASÖZÜ açıktır.", BIRLIK], [["karşısözü", "karşı oy"], ["ispatyükü", "ç"], ["sonrasözü", "ç"]]],
  ["ortağın tutanağa yazdırdığı şerh", [KUNYE, GIRIS, "Davacı ortağın tutanaktaki muhalefet şerhi şöyledir:", '"ORTAKSÖZÜ gündem maddesi kanuna aykırıdır."', GEREKCE, BIRLIK], [["ortaksözü", "ç"], ["ispatyükü", "ç"]]],
  ["AYM: düz tırnak, kapanışın ardında parantez", ["10. Dairenin karşıoy gerekçesi şöyledir:", '"KARŞISÖZÜ işlem hukuka aykırıdır, karara katılmıyorum." (E.2015/1)', `11. ${GEREKCE}`, "12. İlgili kural şöyledir:", '"Herkes hak arama hürriyetine sahiptir."', "13. Başvuru yollarının SONRAKİSÖZ tüketilmesi gerekir.", ...AYM_SONU], [["karşısözü", "karşı oy"], ["ispatyükü", "ç"], ["sonrakisöz", "ç"]]],
  ["AYM: düz tırnak hiç kapanmıyor, sonraki paragrafta durur", ["10. Dairenin karşıoy gerekçesi şöyledir:", '"KARŞISÖZÜ işlem hukuka aykırıdır.', `11. ${GEREKCE}`, "12. İlgili kural şöyledir:", '"Herkes hak arama hürriyetine sahiptir."', ...AYM_SONU], [["karşısözü", "?"], ["ispatyükü", "ç"]]],
  ["AYM: eğik tırnak hiç kapanmıyor", ["10. Dairenin karşıoy gerekçesi şöyledir:", "“KARŞISÖZÜ işlem hukuka aykırıdır.", `11. ${GEREKCE}`, ...AYM_SONU], [["karşısözü", "?"], ["ispatyükü", "ç"]]],
  ["AYM: tırnaksız aktarma", ["10. Karara katılmayan üyenin karşıoy gerekçesi şöyledir:", "KARŞISÖZÜ işlem hukuka aykırıdır.", `11. ${GEREKCE}`, ...AYM_SONU], [["karşısözü", "?"], ["ispatyükü", "ç"]]],
  ["itiraz eden mahkemedeki karşı oyun tırnaksız özeti sonraki harfli bölüme dek kuşkuludur", [GIRIS, "a) Başvuran mahkemenin gerekçesi özetlenmiştir.", "b) Üye A.B.'nin karşı oy yazısı da özet olarak aşağıdaki gibidir:", "1- KARŞISÖZÜ kural Anayasa'ya aykırı değildir.", "2- İKİNCİSÖZ yer değiştirme yetkisini yasaklayan bir hüküm yoktur.", `c) ${GEREKCE}`, ...AYM_SONU], [["karşısözü", "?"], ["ikincisöz", "?"], ["ispatyükü", "ç"]]],
  // etiket iki kanıt ister; biri eksikse etiket yoktur
  ["ara karar aynı günlü, tanığın tırnak içindeki «katılmıyorum»u", ["12/11/2026 tarihli celsede tahkikatın bitirilmesine karar verildi.", "DELİLLER: Tanık A.B. «davalının TANIKSÖZÜ haklı olduğunu düşünüyorum, rapora katılmıyorum» demiştir.", `DEĞERLENDİRME: ${GEREKCE}`, "HÜKÜM: Davanın KABULÜNE,", "Dair verilen karar açıkça okunup usulen anlatıldı."], [["tanıksözü", "?"], ["ispatyükü", "ç"]]],
  ["aynısı, hüküm «KARAR:» başlığıyla, sözün tırnağı yok", ["12/11/2026 tarihli celsede sözlü yargılamaya geçilmesine karar verildi.", "Davacı asil, TARAFSÖZÜ bilirkişi raporuna katılmıyorum demiştir.", GEREKCE, "KARAR:", "Davanın KABULÜNE dair verilen karar açıkça okundu."], [["tarafsözü", "?"], ["ispatyükü", "ç"]]],
  ["ara karardan sonra «EK GEREKÇE» ara başlığı", ["12/11/2026 tarihli celsede tahkikatın bitirilmesine karar verildi.", "EK GEREKÇE", GEREKCE, "HÜKÜM: Davanın KABULÜNE,", "Dair verilen karar açıkça okunup usulen anlatıldı."], [["ispatyükü", "?"]]],
  ["kapanıştan sonra «kararına katılmayan üyenin adı … yazılmadığından»", [KUNYE, GIRIS, GEREKCE, BIRLIK, "Çoğunluğun kararına katılmayan üyenin adı TASHİHSÖZÜ sehven yazılmadığından düzeltilmiştir."], [["tashihsözü", "ç"]]],
  ["bilirkişi heyetinin azınlıkta kalan üyesi", [KUNYE, GIRIS, "Çoğunluk görüşüne katılmayan bilirkişi heyeti üyesinin OLAYSÖZÜ tespitleri hükme esas alınmalıdır.", GEREKCE, BIRLIK], [["olaysözü", "ç"], ["ispatyükü", "ç"]]],
  ["HGK, dernek davası: genel kurul üyeleri", [HGK, GIRIS, "Çoğunluk kararına katılmayan genel kurul üyelerinin OLAYSÖZÜ dava açabileceği kanunda düzenlenmiştir.", GEREKCE, BIRLIK], [["olaysözü", "ç"], ["ispatyükü", "ç"]]],
  ["hukuk dairesi, kooperatif davası: genel kurul üyesi karşı oy kullanmış", ["11. Hukuk Dairesi 2026/11 E. , 2026/22 K.", "Kooperatif genel kurulu kararının iptali davası temyiz edilmiştir.", "Davacı genel kurul üyesi, OLAYSÖZÜ gerekçesiyle karşı oy kullanmıştır.", GEREKCE, BIRLIK], [["olaysözü", "ç"], ["ispatyükü", "ç"]]],
  ["hukuk dairesi: büyük harfli «Kurul Üyesi» de mahkemenin üyesi değildir", ["11. Hukuk Dairesi 2026/11 E. , 2026/22 K.", GIRIS, "İki Kurul Üyesi, OLAYSÖZÜ gerekçesiyle karşı oy kullanmıştır.", GEREKCE, BIRLIK], [["olaysözü", "ç"], ["ispatyükü", "ç"]]],
  ["İDDK: başka kurulların üyeleri", [IDDK, GIRIS, "Fakülte kurulu üyesi davacı, OLAYSÖZÜ gerekçesiyle karşı oy kullanmıştır.", "Teftiş Kurulu Başkanı, BAŞKANSÖZÜ gerekçesiyle karşı oy kullanmıştır.", "Yüksek Disiplin Kurulunda çoğunluk görüşüne katılmayan Kurul üyesinin DİSİPLİNSÖZÜ görüşü de gözetilmelidir.", GEREKCE, BIRLIK], [["olaysözü", "ç"], ["disiplinsözü", "ç"], ["ispatyükü", "ç"]]],
  ["CGK: üye anılıyor, oy fiili yok", [CGK, GIRIS, "Çoğunluk görüşüne katılmayan bir Ceza Genel Kurulu Üyesinin düşüncesine karşı, suçun DEĞERSÖZÜ oluştuğu sonucuna varılmalıdır.", GEREKCE, COKLUK], [["değersözü", "?"], ["ispatyükü", "ç"]]],
  ["CGK: «aksi yönde oy kullanmışlardır»", [CGK, GIRIS, GEREKCE, "Genel Kurul Üyeleri A.B. ve C.D. ise KARŞISÖZÜ suçun sübut bulmadığı düşüncesiyle aksi yönde oy kullanmışlardır.", COKLUK], [["karşısözü", "?"], ["ispatyükü", "ç"]]],
  ["HGK: tanınmayan azınlık görüşü, ayrıca kapanıştan sonra karşı oy", [HGK, GIRIS, GEREKCE, "Görüşmeler sırasında bir kısım üyelerce GÖVDESÖZÜ direnmenin onanması gerektiği savunulmuş ise de bu görüşe çoğunlukça itibar edilmemiştir.", COKLUK, "KARŞI OY", BENIM], [["gövdesözü", "?"], ["karşısözü", "karşı oy"], ["ispatyükü", "ç"]]],
  // iki kanıttan biri tarafın, çoğunluğun ya da başka bir kurulun olabilir
  ["oybirliğiyle ara karar, vekilin tırnaksız «katılmıyoruz»u, ardından HÜKÜM", ["12/11/2026 tarihli celsede tahkikatın bitirilmesine oybirliğiyle karar verildi.", "Davalı vekili, bilirkişi raporuna VEKİLSÖZÜ katılmıyoruz, davanın reddini talep ederiz şeklinde beyanda bulunmuştur.", GEREKCE, "HÜKÜM: Davanın KABULÜNE, harcın davalıdan tahsiline."], [["vekilsözü", "?"], ["ispatyükü", "?"]]],
  ["aynısı, bölüm başlığı yok, sonda tefhim", ["12/11/2026 tarihli celsede tahkikatın bitirilmesine oybirliğiyle karar verildi.", "Davalı vekili, bilirkişi raporuna VEKİLSÖZÜ katılmıyoruz, davanın reddini talep ederiz şeklinde beyanda bulunmuştur.", GEREKCE, "Davanın kabulüne dair karar açıkça okunup usulen anlatıldı."], [["vekilsözü", "?"], ["ispatyükü", "?"]]],
  ["yalın ara karar, vekilin sözü, sonda heyetin üç imzası", ["12/11/2026 tarihli celsede tahkikatın bitirilmesine karar verildi.", "Davalı vekili, bilirkişi raporuna VEKİLSÖZÜ katılmıyoruz, davanın reddini talep ederiz şeklinde beyanda bulunmuştur.", GEREKCE, "Bu itibarla davanın kabulüne, FIKRASÖZÜ harcın davalıdan tahsiline oybirliği ile hükmedildi.", "Başkan A.B.", "Üye C.D.", "Üye E.F."], [["vekilsözü", "?"], ["ispatyükü", "?"], ["fıkrasözü", "?"]]],
  ["karşı oydan sonra kapanış sözü taşımayan hüküm fıkrası", [KUNYE, GIRIS, GEREKCE, COKLUK, "KARŞI OY", BENIM, "HÜKÜM:", "1- Davanın FIKRASÖZÜ KABULÜNE, 5.000 TL alacağın davalıdan tahsiline,"], [["karşısözü", "karşı oy"], ["fıkrasözü", "?"]]],
  ["Danıştay, olay: idarenin disiplin kurulundaki üyenin oyuna karşılık", [IDDK, GIRIS, "Disiplin Kurulunda Üye A.B.'nin, davacıya OLAYSÖZÜ uyarma cezası verilmesi gerektiği yönündeki oyuna karşılık, oyçokluğu ile karar verilerek davacının cezalandırıldığı anlaşılmaktadır.", GEREKCE, BIRLIK], [["olaysözü", "?"], ["ispatyükü", "ç"]]],
  ["Danıştay, tek paragraf: başkanın yönetimi, mahkemenin tespiti, adsız azlık oyu", [IDDK, "Duruşma Başkan A.B.'nin yönetiminde yapıldı. İşlemin TESPİTSÖZÜ davacının menfaatini etkilediği görülmektedir. Davanın AZLIKSÖZÜ yönünden reddi gerektiği yolundaki azlık oyuna karşılık, oyçokluğu ile karar verilerek işin esasına geçildi.", GEREKCE, BIRLIK], [["tespitsözü", "?"], ["azlıksözü", "?"], ["ispatyükü", "ç"]]],
  ["İDDK, olay: idari üst kurulun iki Kurul Üyesi", [IDDK, GIRIS, "Üst Kurulun yaptırım kararına iki Kurul Üyesi, yaptırımın OLAYSÖZÜ ölçüsüz olduğu gerekçesiyle karşı oy kullanmışlardır.", GEREKCE, BIRLIK], [["olaysözü", "?"], ["ispatyükü", "ç"]]],
  ["HGK: karşı oya çoğunluğun tırnak içindeki yanıtı", [HGK, GIRIS, "Özel Daire kararındaki karşı oyda ileri sürülen hususlara çoğunluğun yanıtı şöyledir: “Taahhüdün YANITSÖZÜ geçerli olduğu açıktır.”", GEREKCE, BIRLIK], [["yanıtsözü", "?"], ["ispatyükü", "ç"]]],
  ["HGK, tek paragraf: görüşme, çoğunluğun kabulü, sonra benimsenmeyen görüş", [HGK, GIRIS, `Hukuk Genel Kurulunda yapılan görüşmeler sırasında öncelikle işin esası tartışılmıştır. ${uzat(150)} Taahhüdün KABULSÖZÜ geçerli olduğu kabul edilmiştir. Bir kısım üyelerce BENİMSENMEYEN taahhüdün baştan geçersiz olduğu ileri sürülmüş ise de bu görüş Kurul çoğunluğunca benimsenmemiştir.`, GEREKCE, COKLUK], [["benimsenmeyen", "?"], ["ispatyükü", "ç"]]],
  ["CGK: çoğunluğun sonucu ile reddedilen istem tek cümlede", [CGK, GIRIS, "Ceza Genel Kurulunda yapılan görüşmede eylemin SONUÇSÖZÜ dolandırıcılık oluşturduğu sonucuna varılmış, müdafiin duruşma istemi çoğunlukla kabul edilmemiştir.", GEREKCE, COKLUK], [["sonuçsözü", "?"], ["ispatyükü", "ç"]]],
  ["CGK: azınlık ve çoğunluk tek cümlede, bağlayan fiil çoğunluğun", [CGK, GIRIS, "Çoğunluk görüşüne katılmayan iki Ceza Genel Kurulu Üyesi suçun KARŞISÖZÜ oluşmadığını savunmuş, Kurul çoğunluğu ise eylemin ÇOĞUNLUKSÖZÜ suç oluşturduğu görüşündedir.", GEREKCE, COKLUK], [["karşısözü", "?"], ["çoğunluksözü", "?"], ["ispatyükü", "ç"]]],
  ["CGK: tırnağın ardındaki fiil başka bir tırnağın", [CGK, GIRIS, 'Çoğunluk görüşüne katılmayan bir Ceza Genel Kurulu Üyesi; "KARŞISÖZÜ suç oluşmamıştır." demiştir.', GEREKCE, 'Cumhuriyet savcısı "itirazın reddi" görüşünü belirtmiştir.', COKLUK], [["karşısözü", "?"], ["ispatyükü", "?"]]],
  // Danıştayın usul oylaması
  ["Danıştay: «Üye …'in, … yolundaki azlık oyuna karşılık … oyçokluğuyla karar verilerek»", [IDDK, "Dosya incelendi, Üye A.B.'nin; davanın EHLİYETSÖZÜ yönünden reddi gerektiği yolundaki azlık oyuna karşılık, davacının ESASSÖZÜ ehliyetli olduğuna oyçokluğuyla karar verilerek işin esasına geçildi:", GEREKCE, BIRLIK], [["ehliyetsözü", "karşı oy"], ["esassözü", "ç"], ["ispatyükü", "ç"]]],
  ["Danıştay: aynısı, görüş tırnak içinde ve iki cümle", [IDDK, "Üye A.B.'nin, \"davacının EHLİYETSÖZÜ yoktur. Davanın reddi gerekir\" yolundaki usule ilişkin ayrışık oyuna karşı; davacının ESASSÖZÜ ehliyetli olduğuna oyçokluğu ile karar verilerek esasa geçildi.", GEREKCE, BIRLIK], [["ehliyetsözü", "karşı oy"], ["esassözü", "ç"], ["ispatyükü", "ç"]]],
  ["şirket: ret oyuna karşılık alınan karar", [KUNYE, GIRIS, "Genel kurulda davacının OLAYSÖZÜ olumsuz oyuna karşılık diğer ortakların oyçokluğuyla karar alınmıştır.", GEREKCE, BIRLIK], [["olaysözü", "ç"], ["ispatyükü", "ç"]]],
  // birinci kişiyle konuşan herkes üye değildir
  ["tanığın aktarılan sözü: «düşünüyorum», «söyleyeyim», «kanaatindeyim»", [KUNYE, GIRIS, 'Tanık A.B. "TANIKSÖZÜ imzanın sonradan atıldığını düşünüyorum, açıkça söyleyeyim, davacının haklı olduğu kanaatindeyim" demiştir.', GEREKCE, BIRLIK], [["tanıksözü", "ç"], ["ispatyükü", "ç"]]],
  // gövdedeki ara başlıklar
  ["gövdede «Karşı görüş: …» öğretinindir", [KUNYE, GIRIS, "Karşı görüş: Öğretide bir kısım yazarlar ÖĞRETİSÖZÜ gereği taahhüdün geçersiz olduğunu savunmaktadır.", GEREKCE, BIRLIK], [["öğretisözü", "ç"], ["ispatyükü", "ç"]]],
  ["gövdede «Farklı görüşler: …»", [KUNYE, GIRIS, "Farklı görüşler: Öğretide bir kısım yazarlar ÖĞRETİSÖZÜ gereği taahhüdün geçersiz olduğunu savunmaktadır.", GEREKCE, BIRLIK], [["öğretisözü", "ç"], ["ispatyükü", "ç"]]],
  ["gövdede «EK GEREKÇE» ara başlığı", [KUNYE, GIRIS, "EK GEREKÇE", GEREKCE, BIRLIK], [["ispatyükü", "ç"]]],
  ["suçun adı kendi satırında, ardından yeni cümle", [KUNYE, "SUÇ : 6136 SAYILI KANUNA", "MUHALEFET", "Yerel mahkemece verilen hüküm temyiz edilmekle dosya incelendi.", GEREKCE, BIRLIK], [["ispatyükü", "ç"]]],
  // başlığı ya da yeri okunamayan karşı oy susulmaz
  ["Rekabet Kurulu: kapanış okunamıyor, tek kanıt uzun başlık", [GEREKCE, "İhlale son verilmesi gerektiği sonucuna varılmıştır.", "REKABET KURULUNUN 26-32/939-397 SAYILI KARARINA İLİŞKİN KARŞI OY GEREKÇESİ", "Taahhüt KARŞISÖZÜ geçersizdir."], [["ispatyükü", "ç"], ["karşısözü", "?"]]],
  ["kapanış tanınmıyor, başlık karışık harfli", ["Dosya Sayısı: 2026-1-1", GEREKCE, "İhlale son verilmesi gerektiği sonucuna varılmıştır.", "Üst Kurul Üyesi A.B.'nin Karşı Oy Yazısı", "Kurulun ÖNSÖZÜ pazar tanımı dosyadaki verilerle uyuşmamaktadır.", BENIM], [["ispatyükü", "ç"], ["önsözü", "?"], ["karşısözü", "?"]]],
];

describe("sözün sahibi: emin olunamayan yerde etiket yok, not var", () => {
  describe.each([["boş satırlı", "\n\n"], ["tek satır sonlu", "\n"], ["CRLF", "\r\n\r\n"]])("%s", (_ad, ayrac) => {
    test.each(SAHIPLER)("%s", (_ad2, satirlar, beklenen) => {
      const metin = satirlar.join(ayrac);
      for (const [soz, sahip] of beklenen) {
        const s = ozut(metin, soz);
        expect(s.uyarilar, soz).not.toContain("extract_eslesme_yok");
        const paragraf = s.metin.split("\n\n").find((p) => p.toLocaleLowerCase("tr").includes(soz))!;
        const etiket = /^\[([^\]…]+)\]/.exec(paragraf)?.[1] ?? null;
        const kusku = s.notlar.some((n) => /ayrılamadı|karşı oy olabilir/.test(n));
        expect({ etiket, uyari: s.uyarilar.includes("karsi_oy_paragrafi"), kusku }, `${soz}: ${paragraf.slice(0, 200)}`).toEqual({ etiket: sahip === "ç" || sahip === "?" ? null : sahip, uyari: sahip !== "ç", kusku: sahip === "?" });
      }
    });
  });

  test("yer hiç bulunamadıysa: birinci kişili paragraf ve iskeletin «Karşı oy var» sözü nota geçer", () => {
    // Karar gövdesinde aktarılan, kalıbı tanınmayan birinci kişili söz.
    const kendi = ozut([KUNYE, GIRIS, "Üye A.B. müzakerede \"taahhüt KARŞISÖZÜ nedeniyle geçersizdir, katılmıyorum\" demiştir.", GEREKCE, BIRLIK].join("\n\n"), "karşısözü");
    expect(kendi).toMatchObject({ uyarilar: ["karsi_oy_paragrafi"], notlar: ["verilen metinde «katılmıyorum» gibi birinci kişili söz var, karşı oy olabilir: sözün kimin olduğuna tam metinden bakın"] });
    // İskelet karşı oydan söz ediyor, gövdede de izi var, ama yeri ayrılamıyor.
    const izli = ozut([CGK, GIRIS, "Bir üye, İZSÖZÜ yönünde karşı oy bildirmiştir.", GEREKCE, COKLUK].join("\n\n"), "ispatyükü");
    expect(izli.uyarilar).toEqual(["karsi_oy_paragrafi"]);
    expect(izli.notlar.join(" ")).toMatch(/karşı oy var ama yeri ayrılamadı/);
    // Karar oyçokluğuyla, karşı oyun metni belgeye konmamış.
    const metinsiz = ozut([KUNYE, GIRIS, GEREKCE, COKLUK, IMZA].join("\n\n"), "ispatyükü");
    expect(metinsiz).toMatchObject({ metin: GEREKCE, uyarilar: ["karsi_oy_paragrafi"], notlar: ["kararda karşı oy var ama metni bu belgede bulunamadı; söz karşı oydan olabilir, tam metinden bakın"] });
    expect(ozut([KUNYE, GIRIS, GEREKCE, BIRLIK, IMZA].join("\n\n"), "ispatyükü")).toMatchObject({ uyarilar: [], notlar: [] });
  });
});

describe("özüte sığmayan ve aralıklı paragraflar", () => {
  const p = (i: number): string => `Paragraf ${i}: kira ${"söz ".repeat(60)}`.trim();

  test("sığmayan eşleşme sayılır; not ve uyarı düşer", () => {
    const s = ozut(Array.from({ length: 16 }, (_, i) => p(i + 1)).join("\n\n"), "kira");
    const verilen = s.metin.split("\n\n").filter((x) => x.startsWith("Paragraf")).length;
    expect(verilen).toBeGreaterThan(3);
    expect(verilen).toBeLessThan(16);
    expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
    expect(s.uyarilar).toEqual(["extract_kesildi"]);
    expect(s.notlar).toEqual([`sorgudaki sözlerden en az biri geçen 16 paragraftan ${verilen} tanesi verildi; tamamı için depth: full`]);
  });

  test("hepsi sığdıysa not yoktur; bitişik olmayanların arasında […] vardır, bitişiklerin arasında yoktur", () => {
    const s = ozut(["kira bir", "kira iki", "başka", "kira üç", "başka", "başka", "kira dört"].join("\n\n"), "kira");
    expect(s).toMatchObject({ metin: "kira bir\n\nkira iki\n\n[…]\n\nkira üç\n\n[…]\n\nkira dört", uyarilar: [], notlar: [] });
  });

  test("atlanan eşleşme de aralıktır", () => {
    const s = ozut([`kira tahliye ${"a".repeat(1000)}`, `kira ${"b".repeat(1500)}`, "kira tahliye kısa"].join("\n\n"), "kira tahliye");
    expect(s.metin).toMatch(/^kira tahliye a+\n\n\[…\]\n\nkira tahliye kısa$/);
    expect(s.uyarilar).toEqual(["extract_kesildi"]);
  });

  test("tavan, işaretler ve etiketlerle birlikte 2.100'dür; uzun karşı oy paragrafı pencereyle ve etiketiyle verilir", () => {
    for (let boy = 80; boy < 130; boy += 7) {
      const satirlar = Array.from({ length: 80 }, (_, i) => (i % 2 === 0 ? `kira ${i} ${"x".repeat(boy)}` : "başka"));
      expect(ozut([GEREKCE, COKLUK, "KARŞI OY", ...satirlar].join("\n\n"), "kira").metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
    }
    for (const boy of [EXTRACT_TAVAN_KARAKTER - 5, EXTRACT_TAVAN_KARAKTER, 6000]) {
      const s = ozut([GEREKCE, COKLUK, "KARŞI OY", `karine ${"a ".repeat(boy)}`.slice(0, boy)].join("\n\n"), "karine");
      expect(s.metin.startsWith("[karşı oy] karine "), String(boy)).toBe(true);
      expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
      expect(s.uyarilar).toContain("extract_paragraf_kirpildi");
    }
  });

  test("kırpılan uzun paragrafta pencerenin dışında kalan eşleşme de sayılır", () => {
    const ara = "söz ".repeat(700);
    const s = ozut(`kira bir ${ara} kira iki ${ara} kira üç`, "kira");
    expect(s.metin).toContain("kira bir");
    expect(s.metin).not.toContain("kira iki");
    expect(s).toMatchObject({ uyarilar: ["extract_paragraf_kirpildi", "extract_kesildi"], notlar: ["uzun paragrafın yalnız bir bölümü verildi; tamamı için depth: full"] });
    // Sorgunun öbür sözü pencerenin dışında: o da eksiktir.
    expect(ozut(`kira bir ${ara} depozito iki`, "kira depozito").uyarilar).toContain("extract_kesildi");
    // Dışarıda eşleşme yoksa eksik de yoktur.
    expect(ozut(`kira bir ${ara}`, "kira")).toMatchObject({ uyarilar: ["extract_paragraf_kirpildi"], notlar: [] });
    // Paragraf hem kırpıldı hem başka paragraf sığmadı: iki not da yazılır.
    expect(ozut([`kira bir ${ara} kira iki`, `kira üç ${ara}`].join("\n\n"), "kira").notlar).toEqual(["sorgudaki sözlerden en az biri geçen 2 paragraftan 1 tanesi verildi; tamamı için depth: full", "uzun paragrafın yalnız bir bölümü verildi; tamamı için depth: full"]);
  });

  test("süre: çok kısa ve çok sayıda paragrafta seçim doğrusaldır", () => {
    const t = performance.now();
    const s = ozut("kira\n\n".repeat(150_000), "kira");
    expect(performance.now() - t).toBeLessThan(1500);
    expect(s.metin).toBe(Array.from({ length: 350 }, () => "kira").join("\n\n"));
    expect(s.notlar).toEqual(["sorgudaki sözlerden en az biri geçen 150000 paragraftan 350 tanesi verildi; tamamı için depth: full"]);
  });

  test("sayfalama etiketli ve aralıklı özütte de metni eksiksiz verir; imleç özütün metnine bağlıdır", () => {
    const b = belge([GEREKCE, "ara", COKLUK, "KARŞI OY", AZINLIK, "ara", `${AZINLIK} İkinci kez.`].join("\n\n"));
    const tam = derinlikUygula(b, "extract", { sorgu: "taahhüdü" }).metin;
    let toplanan = "";
    let imlec: string | undefined;
    for (let i = 0; i < 200; i++) {
      const s = derinlikUygula(b, "extract", { sorgu: "taahhüdü", max_tokens: 9, ...(imlec === undefined ? {} : { devam_imleci: imlec }) });
      expect(s.uyarilar).toEqual(["karsi_oy_paragrafi"]);
      toplanan += s.metin;
      imlec = s.devam_imleci;
      if (imlec === undefined) break;
    }
    expect(toplanan).toBe(tam);
  });
});

describe("tam metnin sayfası karşı oyun ortasından başlıyorsa", () => {
  const UZUN = Array.from({ length: 20 }, (_, i) => `${i + 1}. Taahhüdün boş kâğıda alındığı dosyadaki belgelerden anlaşılmaktadır.`);
  const GOVDE = [KUNYE, GIRIS, ...Array.from({ length: 20 }, (_, i) => `${i + 1}. ${GEREKCE}`), COKLUK, IMZA];
  const KARAR = [...GOVDE, "KARŞI OY", ...UZUN, VEDA];
  /** Bütün sayfalar; `bas`: sayfanın metindeki yeri. */
  const sayfalar = (metin: string, k: Sonuc | null = kunye(), jeton = 150): (DerinlikSonucu & { bas: number })[] => {
    const c: (DerinlikSonucu & { bas: number })[] = [];
    let imlec: string | undefined;
    let bas = 0;
    do {
      const s = derinlikUygula(belge(metin, k), "full", { max_tokens: jeton, ...(imlec === undefined ? {} : { devam_imleci: imlec }) });
      c.push({ ...s, bas });
      bas += s.metin.length;
      imlec = s.devam_imleci;
    } while (imlec !== undefined);
    expect(c.map((s) => s.metin).join("")).toBe(metin);
    return c;
  };
  const ORTASI = "bu sayfa kararın «karşı oy» bölümünün ortasından başlıyor: sayfanın ilk sözleri mahkemenin görüşü değildir";

  // İmleç ham metnin yerini taşır, görüşün yeri arındırılmış metnindir: ayrışık harfli metinde ikisi ayrılır.
  test.each([["birleşik harfli", "NFC"], ["ayrışık harfli", "NFD"]])("%s: başlığı önceki sayfada kalan her sayfa söyler, öbürleri söylemez", (_ad, bicim) => {
    const metin = KARAR.join("\n\n").normalize(bicim);
    const baslik = metin.indexOf("KARŞI OY".normalize(bicim));
    const l = sayfalar(metin);
    expect(l.filter((s) => s.bas > baslik).length).toBeGreaterThan(1);
    expect(l.filter((s) => s.bas > 0 && s.bas <= baslik).length).toBeGreaterThan(1);
    for (const s of l) expect({ uyarilar: s.uyarilar, notlar: s.notlar }, String(s.bas)).toEqual(s.bas > baslik ? { uyarilar: ["karsi_oy_paragrafi"], notlar: [ORTASI] } : { uyarilar: [], notlar: [] });
  });

  test("başlık sayfanın ilk satırıysa ya da belge bir defada verildiyse not yok", () => {
    const metin = KARAR.join("\n\n");
    const ilk = derinlikUygula(belge(metin), "full", { max_tokens: Math.ceil(metin.indexOf("KARŞI OY") / 3.5) });
    const s = derinlikUygula(belge(metin), "full", { devam_imleci: ilk.devam_imleci! });
    expect(s.metin).toMatch(/^KARŞI OY\n/);
    expect(s).toMatchObject({ uyarilar: [], notlar: [] });
    expect(derinlikUygula(belge(metin), "full")).toMatchObject({ metin, uyarilar: [], notlar: [] });
  });

  test("birden çok görüşte sayfanın başladığı görüşün adı söylenir", () => {
    const son = sayfalar([...KARAR, "Üye", "EK GEREKÇE", ...UZUN].join("\n\n")).at(-1)!;
    expect(son.notlar).toEqual(["bu sayfa kararın «ek gerekçe» bölümünün ortasından başlıyor: sayfanın ilk sözleri mahkemenin görüşü değildir"]);
  });

  test("görüşün yeri ayrılamadıysa sayfa kuşkuyu söyler", () => {
    const kusku = "kararda karşı oy var ama yeri ayrılamadı; bu sayfanın başı karşı oydan olabilir: önceki sayfaya bakın";
    // Karşı oydan sonra gelen kalem notunun ortası.
    const not = sayfalar([...KARAR, `Not: Kararın üçüncü sayfasındaki maddi hata düzeltilmiştir. ${"Düzeltme bütün nüshalara işlenmiştir. ".repeat(30)}`].join("\n\n")).at(-1)!;
    expect(not).toMatchObject({ uyarilar: ["karsi_oy_paragrafi"], notlar: [kusku] });
    // Hiç yer bulunamadı ama gövdede karşı oyun izi var.
    const izli = sayfalar([CGK, "Bir üye, İZSÖZÜ yönünde karşı oy bildirmiştir.", ...GOVDE.slice(1)].join("\n\n"));
    expect(izli[0]).toMatchObject({ uyarilar: [], notlar: [] });
    expect(izli.at(-1)).toMatchObject({ uyarilar: ["karsi_oy_paragrafi"], notlar: [kusku] });
  });

  test("karşı oyu olmayan ya da metni belgede bulunmayan kararda ve mevzuatta not yok", () => {
    for (const satirlar of [[...GOVDE.slice(0, -2), BIRLIK, IMZA], GOVDE]) for (const s of sayfalar(satirlar.join("\n\n"))) expect(s).toMatchObject({ uyarilar: [], notlar: [] });
  });

  test("süre: uzun kararın devam sayfası", () => {
    const metin = `${COKLUK}\nKARŞI OY\n${"Kararın tebliğinden itibaren temyiz yolu ".repeat(25_000)}`;
    const ilk = derinlikUygula(belge(metin), "full", { max_tokens: 1000 });
    const t = performance.now();
    const s = derinlikUygula(belge(metin), "full", { max_tokens: 1000, devam_imleci: ilk.devam_imleci! });
    expect(performance.now() - t).toBeLessThan(4000);
    expect(s.notlar).toEqual([ORTASI]);
  });
});

describe("ayriGorusler", () => {
  test.each([
    ["karşı oya kurulun yanıtı", HGK, "Özel Daire kararındaki karşı oyda ileri sürülen hususlara Kurulumuzun yanıtı şöyledir: “Taahhüdün KURULSÖZÜ geçerli olduğu açıktır.”"],
    ["yanıt karşı oyun sözünü anıp reddediyor", HGK, "Karşı oy yazısındaki eleştiriye Özel Dairenin cevabı şöyledir: “Karşı oyda sayın çoğunluğun görüşüne katılmıyorum denilmiş ise de taahhüdün KURULSÖZÜ geçerli olduğu açıktır.”"],
    ["çoğunluk karşı oya katılmıyor", HGK, "Özel Dairenin karşı oy hakkındaki açıklaması şöyledir: “Çoğunluk olarak karşı oydaki düşünceye katılmıyoruz; taahhüdün KURULSÖZÜ geçerli olduğu açıktır.”"],
    ["Daire, ilk derecenin çoğunluğuna katılmıyor", HGK, "İlk derece kararındaki karşı oy doğrultusunda verilen Özel Daire bozma gerekçesi şöyledir: “Mahkeme çoğunluğunun kabul kararına katılmak mümkün olmamıştır; taahhüdün KURULSÖZÜ geçerli olduğu açıktır.”"],
    ["cümlenin sonunda öbür üyeler konuşuyor", CGK, "Çoğunluk görüşüne katılmayan iki Ceza Genel Kurulu Üyesi suçun oluşmadığını savunmuş, diğer üyeler ise eylemin KURULSÖZÜ suç oluşturduğu görüşündedir."],
  ])("çoğunluğun aktarılan sözü etiket değil not alır: %s", (_ad, kurul, cumle) => {
    const metin = [kurul, GIRIS, cumle, GEREKCE, COKLUK].join("\n");
    const yer = metin.indexOf("KURULSÖZÜ");
    const kapsayan = ayriGorusler(metin, TARIH).filter((x) => x.bas <= yer && yer < x.son);
    expect(kapsayan.map((x) => x.ad)).toEqual([null]);
  });

  test("yerler sıralı ve ayrıktır", () => {
    for (const [ad, satirlar] of [...ORNEKLER, ...SAHIPLER]) {
      const l = ayriGorusler(satirlar.join("\n"), TARIH);
      l.forEach((x, i) => {
        expect(x.bas, ad).toBeLessThan(x.son);
        if (i > 0) expect(l[i - 1]!.son, ad).toBeLessThanOrEqual(x.bas);
      });
    }
  });

  test("süre: kötü niyetli metinlerde iş doğrusaldır", () => {
    const MB = 1_000_000;
    const son = "\nHükmün BOZULMASINA, 12.11.2026 tarihinde oyçokluğuyla karar verildi.\n";
    const tekrar = (s: string): string => s.repeat(Math.ceil(MB / s.length));
    const girdiler: Record<string, string> = {
      baslik: son + tekrar("KARŞI OY\n"),
      baslikNfd: (son + tekrar("KARŞI OY\n")).normalize("NFD"),
      katilmayan: tekrar("çoğunluk görüşüne katılmayan genel kurul üyesi ") + son,
      katilmayanCumle: tekrar("Çoğunluk görüşüne katılmayan kurul üyesi; x. ") + son,
      katilmayanTirnak: tekrar('Çoğunluk görüşüne katılmayan Ceza Genel Kurulu Üyesi; "x" y ') + son,
      daireUyesi: tekrar("Daire Üyesi A.B.; söz\n") + son,
      bolum: son + tekrar("KARŞI OY\nSONUÇ: karar verildi.\n"),
      bolumsuz: son + tekrar("SONUÇ: katılmıyorum\nHÜKÜM: usulen\n"),
      serh: tekrar("karşı oy gerekçesi şöyledir: “") + son,
      serhDuz: tekrar('karşı oy gerekçesi şöyledir: "') + son,
      benimsenmeyen: tekrar("Görüşmeler sırasında kurul çoğunluğunca benimsenmemiştir. ") + son,
      yarim: son + tekrar("KARŞI\n"),
      gorusme: tekrar("Hukuk Genel Kurulundaki görüşmeler sırasında bir kısım üyeler ") + son,
      gorusmeBosluk: `Hukuk Genel Kurulundaki görüşmeler${tekrar(" \n")}${son}`,
      gorusmeYarim: tekrar("hukuk  genel  kurulu  ") + son,
      yolNotu: `${son}KARŞI OY\n${BENIM}\n${tekrar("temyiz yolu açıktır.\n")}`,
      yolTekSatir: `${son}KARŞI OY\n${BENIM}\n${tekrar("kararın temyiz yolu ")}`,
      harf: son + tekrar("k a r ş ı "),
      tekSatir: `${tekrar("söz ")}${son.trim()} KARŞI OY ${tekrar("söz ")}`.normalize("NFD"),
    };
    for (const [ad, metin] of Object.entries(girdiler)) {
      const t = performance.now();
      ayriGorusler(metin, TARIH);
      expect(performance.now() - t, ad).toBeLessThan(4000);
    }
  });
});
