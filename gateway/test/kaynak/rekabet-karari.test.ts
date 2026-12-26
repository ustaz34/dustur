// Rekabet Kurulu kararının künyesi, listenin toplamı ve kararın metni (`src/kaynak/rekabet-karari.ts`). Örnekler sentetiktir.

import { describe, expect, test } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import type { ListeSatiri } from "../../src/kaynak/adaptorler/liste-belge";
import { REKABET_DAIRE_AZAMI, rekabetKunyesi, rekabetMetni, rekabetToplami } from "../../src/kaynak/rekabet-karari";
import { kurumKimligiCoz, listeAyari } from "../../src/kurumlar";
import { manifestler } from "../../src/manifestler";
import { Kunye } from "../../src/tipler";

const AYAR = listeAyari("rekabet", manifestler)!;
const ADRES = "https://www.rekabet.gov.tr/Karar?kararId=aaaaaaaa-2222-3333-4444-555555555501";
const satir = (ek: Partial<ListeSatiri> = {}): ListeSatiri => ({
  sayi: "26-32/939-397",
  esas: null,
  tarih: "2026-10-03",
  konu: "Birleşme ve Devralma",
  adres: ADRES,
  metin: "Örnek Çimento A.Ş. devralma başvurusu",
  ...ek,
});

describe("rekabetKunyesi", () => {
  test("kunye", () => {
    expect(rekabetKunyesi(satir(), AYAR)).toEqual(
      Kunye.parse({
        tip: "karar",
        kaynak: "rekabet",
        kimlik: "rekabet:26-32-939-397",
        tur: "REKABET_KURULU_KARARI",
        mahkeme: "Rekabet Kurulu",
        daire: "Birleşme ve Devralma: Örnek Çimento A.Ş. devralma başvurusu",
        esas_no: "",
        karar_no: "26-32/939-397",
        karar_tarihi: "2026-10-03",
        resmi_link: ADRES,
        tr_uri: "tr://kurul/rekabet/26-32-939-397",
      }),
    );
  });

  test.each([
    ["numara okunamadı", { sayi: null }],
    ["numara kurumun biçiminde değil", { sayi: "26-32/9999999-1" }],
    ["adres başka harf büyüklüğüyle yazılmış", { sayi: null, adres: "https://www.rekabet.gov.tr/karar?KararID=AAAAAAAA-2222-3333-4444-555555555501" }], // `baglanti` harf büyüklüğüne bakmaz
  ])("numarasız satır: %s", (_ad, ek) => {
    const k = rekabetKunyesi(satir(ek), AYAR);
    expect(k).toMatchObject({ kimlik: "rekabet:kaaaaaaaa-2222-3333-4444-555555555501", karar_no: null, tr_uri: null, karar_tarihi: "2026-10-03" });
    expect(kurumKimligiCoz("rekabet", k.kimlik)).toMatchObject({ kimlik: k.kimlik, adres: ADRES }); // karar bu kimlikle yeniden açılır
  });

  test("satırın numarası, tarihi ve konusu birlikte okunamadıysa karar başlığı ve adresiyle kalır", () => {
    expect(rekabetKunyesi(satir({ sayi: null, tarih: null, konu: null }), AYAR)).toEqual(
      Kunye.parse({
        tip: "karar",
        kaynak: "rekabet",
        kimlik: "rekabet:kaaaaaaaa-2222-3333-4444-555555555501",
        tur: "REKABET_KURULU_KARARI",
        mahkeme: "Rekabet Kurulu",
        daire: "Örnek Çimento A.Ş. devralma başvurusu",
        esas_no: "",
        resmi_link: ADRES,
      }),
    );
  });

  test("konu ya da başlık eksikse öbürü yazılır; ikisi de yoksa null", () => {
    expect(rekabetKunyesi(satir({ konu: null }), AYAR).daire).toBe("Örnek Çimento A.Ş. devralma başvurusu");
    expect(rekabetKunyesi(satir({ metin: "" }), AYAR).daire).toBe("Birleşme ve Devralma");
    expect(rekabetKunyesi(satir({ konu: null, metin: " \n " }), AYAR).daire).toBeNull();
    expect(rekabetKunyesi(satir({ tarih: null }), AYAR).karar_tarihi).toBeNull();
  });

  test("uzun başlık kesilir ve kesildiği görünür", () => {
    const daire = rekabetKunyesi(satir({ metin: "Örnek  başlık\n".repeat(100) }), AYAR).daire!;
    expect(daire).toHaveLength(REKABET_DAIRE_AZAMI);
    expect(REKABET_DAIRE_AZAMI).toBe(400);
    expect(daire).toMatch(/^Birleşme ve Devralma: Örnek başlık Örnek başlık .*…$/);
    const tam = "x".repeat(REKABET_DAIRE_AZAMI);
    expect(rekabetKunyesi(satir({ konu: null, metin: tam }), AYAR).daire).toBe(tam);
  });
});

describe("rekabetToplami", () => {
  test.each<[string, number | null]>([
    ["<div>\n   Toplam : 10585\n <div>1 2 3</div></div>", 10_585],
    ["<div>Toplam : 0</div>", 0],
    ["<div>Toplam: 12</div>", 12],
    ["<div>Toplam : 10.585</div>", 10_585],
    ["<div>Toplam : 10,585</div>", null],
    ["<div>Toplam : 1.05</div>", null],
    ["<div>Toplam : </div>", null],
    ["<div>10585 kayıt</div>", null],
    ["", null],
    // Başlıkta da geçebilir: sayfanın toplamı tablonun altındadır.
    ["<a>Pazar payı Toplam : 40 olan teşebbüs</a><div>Toplam : 10585</div>", 10_585],
  ])("%j → %j", (html, beklenen) => expect(rekabetToplami(html)).toBe(beklenen));
});

describe("rekabetMetni", () => {
  const SAYI = "26-40/1108-475";
  const BASKA = "26-18/536-193"; // belgenin andığı başka karar
  const ATIF = `Kurulun ${BASKA} sayılı kararı uyarınca`;
  const BAS = ["Rekabet Kurumu Başkanlığından,", "REKABET KURULU KARARI", "Dosya Sayısı : 2026-1-001", `Karar Sayısı : ${SAYI}`, "Karar Tarihi : 05.11.2026"];
  const metin = (...satirlar: string[]): string => [...BAS, ...satirlar].join("\n");
  const numarasiz = (...satirlar: string[]): string => ["REKABET KURULU KARARI", ...satirlar].join("\n");
  const hata = (is: () => unknown): [string, string | null] | null => {
    try {
      is();
      return null;
    } catch (e) {
      expect(e).toBeInstanceOf(AdaptorHatasi);
      return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
    }
  };
  const UYUSMAZ = ["ayristirma", "kimlik_uyusmazligi"];
  const DOGRULANAMADI = ["ayristirma_kaymasi", "kimlik_dogrulanamadi"];

  describe("kimlik denetimi", () => {
    test("metin_kimligi: başka kararın metni verilmez", () => {
      const m = metin("A. TOPLANTIYA KATILAN ÜYELER");
      expect(rekabetMetni(m, { sayi: SAYI })).toBe(m);
      expect(hata(() => rekabetMetni(m, { sayi: "26-40/1108-476" }))).toEqual(UYUSMAZ);
      expect(hata(() => rekabetMetni(m, { sayi: "26-4/1108-475" }))).toEqual(UYUSMAZ);
    });

    test.each([
      ["Karar Sayısı: 26-40/1108-475"],
      ["KARAR SAYISI : 26-40/1108-475"],
      ["Karar  Sayısı\t:26-40 / 1108-475"],
      ["Karar Sayısı :\n26-40/1108-475"],
      ["Karar Sayısı 26-40/1108-475"],
      ["Dosya Sayısı : 2026-1-001 Karar Sayısı : 26-40/1108-475 Karar Tarihi : 05.11.2026"],
      ["Karar No : 26-40/1108-475"],
      ["Rekabet Kurumu Başkanlığından, Karar Sayısı : 26-40/1108-475"], // satır başında değil
      ["Karar No: 26-40/1108-475"],
      ["KARAR NO 26-40/1108-475"],
      ["Karar No.: 26-40/1108-475"],
      ["Karar Numarası : 26-40/1108-475"],
      ["Karar Sayısı : 26 - 40 / 1108 - 475"],
      ["Karar Sayısı : 26\u201340/1108\u2013475"], // uzun tire
      ["Karar Sayısı : 26\u201140/1108\u2011475"], // bölünmez tire
      ["Karar Sayısı : 26-\n40/1108-475"],
      ["Karar Sayısı : 26-40/\n1108-475"],
      ["Karar Sayısı : 26-40/1108-\r\n475"],
      ["Karar Sayısı : 26-40-1108-475"],
      ["Karar\nSayısı\n:\n26-40/1108-475"],
      ["Karar\u00a0Sayısı\u00a0:\u00a026-40/1108-475"],
      ["Karar Sayısı : 26-40/1108-475-M"],
    ])("numara satırının yazımı: %j", (yazim) => {
      const m = numarasiz(yazim, ATIF);
      expect(rekabetMetni(m, { sayi: SAYI })).toBe(m);
      expect(rekabetMetni(m, { sayi: "26-40-1108-475" })).toBe(m);
      expect(hata(() => rekabetMetni(m, { sayi: BASKA }))).toEqual(UYUSMAZ); // belgede anılması yetmez
    });

    test("baştaki sıfır farkı kararı değiştirmez; kimlik listenin yazdığı biçimde kalır", () => {
      const m = numarasiz("Karar Sayısı : 26-4/70-31", "Gövde");
      expect(rekabetMetni(m, { sayi: "26-04/70-31" })).toBe(m);
      expect(rekabetMetni(m.replace("26-4/", "26-04/"), { sayi: "26-4/70-31" })).toBe(m.replace("26-4/", "26-04/"));
      expect(hata(() => rekabetMetni(m, { sayi: "26-40/70-31" }))).toEqual(UYUSMAZ);
      expect(rekabetMetni(numarasiz("Karar Sayısı : 26-4/70-31", "Bir", "26-04/70-31", "2/2", "İki"), { sayi: null })).toBe(numarasiz("Karar Sayısı : 26-4/70-31", "Bir", "İki"));
      expect(rekabetKunyesi(satir({ sayi: "26-04/70-31" }), AYAR)).toMatchObject({ kimlik: "rekabet:26-04-70-31", karar_no: "26-04/70-31" });
    });

    test.each([
      ["numara satırı yok", ""],
      ["harfleri aralıklı", `K a r a r Sayısı : ${SAYI}`],
      ["numara satırı uzakta", `${"x ".repeat(1600)}\nKarar Sayısı : ${SAYI}`],
    ])("numara satırı okunamıyorsa sayfa başlarındaki tek numara belgenindir: %s", (_ad, bas) => {
      const m = numarasiz(bas, ATIF, SAYI, "2/2", "Son");
      expect(rekabetMetni(m, { sayi: SAYI })).toBe(numarasiz(bas, ATIF, "Son"));
      expect(hata(() => rekabetMetni(m, { sayi: BASKA }))).toEqual(UYUSMAZ);
    });

    test("sayfa başlarında birden çok numara varsa belgeninki bilinmez", () => {
      expect(rekabetMetni(numarasiz("Bir", SAYI, "2/3", "İki", SAYI, "3/3", "Üç"), { sayi: null })).toBe(numarasiz("Bir", "İki", "Üç")); // aynı numara iki sayfada
      expect(rekabetMetni(numarasiz("Bir", BASKA, "3/11", "İki", SAYI, "2/2"), { sayi: SAYI })).toBe(numarasiz("Bir", BASKA, "3/11", "İki"));
    });

    test.each([
      ["iki sütunlu başlık", `Dosya Sayısı Karar Sayısı Karar Tarihi\n2025-1-045 ${SAYI} 05.11.2026\nKurulun önceki kararı (Karar No: ${BASKA})`],
      ["dosya sayısının alt satırında", `Dosya Sayısı : 2026-1-001\n(Karar Sayısı : ${BASKA})`],
      ["iki noktalı etiket", `Kurulun önceki kararı (Karar Sayısı : ${BASKA})`],
      ["iki noktasız etiket", `Kurulun karar no ${BASKA} kararı`],
      ["harfleri aralıklı", `K a r a r Sayısı : ${SAYI}\n(Karar Sayısı : ${BASKA})`],
      ["numara başlık cümlesinde", `${SAYI} sayılı Kurul kararı\n(Karar No : ${BASKA})`],
      ["düzeltme kararı", `Düzeltilen Karar Sayısı : ${BASKA}\nKarar Sayısı : ${SAYI}`],
    ])("sayfa başlarındaki tek numara, cümle içinde anılan karardan önce gelir: %s", (_ad, bas) => {
      const uc = numarasiz(bas, "Bir", SAYI, "2/3", "İki", SAYI, "3/3", "Üç");
      expect(rekabetMetni(uc, { sayi: SAYI })).toBe(numarasiz(bas, "Bir", "İki", "Üç"));
      const iki = numarasiz(bas, "Bir", SAYI, "2/2", "İki"); // iki sayfalık kararda bir kez geçer
      expect(rekabetMetni(iki, { sayi: SAYI })).toBe(numarasiz(bas, "Bir", "İki"));
      for (const m of [uc, iki]) expect(hata(() => rekabetMetni(m, { sayi: BASKA }))).toEqual(UYUSMAZ);
    });

    test.each([
      ["ayraç içinde, etiket alt satırda", `Dosya Sayısı : 2026-1-009 (önceki Karar Sayısı : ${BASKA})\nKarar Sayısı : ${SAYI}`],
      ["ayraç içinde, etiket aynı satırda", `Dosya Sayısı : 2026-1-009 (önceki Karar Sayısı : ${BASKA}) Karar Sayısı : ${SAYI}`],
      ["cümle içinde", `Dosya No 2026-1-009 kapsamında Karar No: ${BASKA} ile verilen\nKarar Sayısı : ${SAYI}`],
      ["numarasız dosya satırında", `Dosya No (önceki) Karar No: ${BASKA} ile verilen\nKarar Sayısı : ${SAYI}`],
    ])("dosya satırında anılan karar belgenin numarası değildir: %s", (_ad, bas) => {
      const m = numarasiz(bas, "Gövde");
      expect(rekabetMetni(m, { sayi: SAYI })).toBe(m);
      expect(hata(() => rekabetMetni(m, { sayi: BASKA }))).toEqual(UYUSMAZ);
    });

    describe("ekinde başka karar olan belge", () => {
      const EK = "26-31/900-380";
      const EK_GOVDE = ["Ek bir", EK, "2/3", "Ek iki", EK, "3/3", "Ek üç"];
      const EK_KARARI = ["EK", "REKABET KURULU KARARI", `Karar Sayısı : ${EK}`, ...EK_GOVDE];
      const ETIKET = `Karar Sayısı : ${SAYI}`;

      test.each<[string, string[], string[]?]>([
        ["tek sayfalık karar", ["Dosya Sayısı : 2026-1-009", ETIKET, "Gövde", ...EK_KARARI]],
        ["sayfa başı tanınmayan karar", [ETIKET, "Gövde", SAYI, "2", "Gövde iki", ...EK_KARARI]],
        ["tek satırlık başlık", [`Dosya Sayısı : 2026-1-009 ${ETIKET}`, "Gövde", ...EK_KARARI]],
        ["tek satırlık başlıkta dosyanın türü", [`Dosya No : 2026-1-009 (Önaraştırma)   ${ETIKET}`, "Gövde", ...EK_KARARI]],
        ["dosya sayısı etiketinin alt satırında", ["Dosya Sayısı :", `2026-1-009 ${ETIKET}`, "Gövde", ...EK_KARARI]],
        ["Karar No", [`Karar No : ${SAYI}`, "Gövde", ...EK_KARARI]],
        ["satırı içeriden başlayan etiket", [`   ${ETIKET}`, "Gövde", ...EK_KARARI]],
        ["ekte yalnız sayfa başları", [ETIKET, "Gövde", "EK", ...EK_GOVDE]],
        ["sayfa başı bir kez tanınan karar", [ETIKET, "Gövde", SAYI, "2/2", "Gövde iki", ...EK_KARARI], [ETIKET, "Gövde", "Gövde iki", ...EK_KARARI]],
        ["ekin sayfa başı bir kez", [ETIKET, "Gövde", ...EK_KARARI.slice(0, 7)]],
      ])("belgenin kendi numarası geçerlidir: %s", (_ad, satirlar, beklenen = satirlar) => {
        const m = numarasiz(...satirlar);
        expect(rekabetMetni(m, { sayi: SAYI })).toBe(numarasiz(...beklenen));
        expect(hata(() => rekabetMetni(m, { sayi: EK }))).toEqual(UYUSMAZ);
      });

      test("bilinen sınır: kendi etiketi hiç okunamıyorsa ekin numarası belgenin sanılır", () => {
        const m = numarasiz(`K a r a r Sayısı : ${SAYI}`, "Gövde", ...EK_KARARI);
        expect(hata(() => rekabetMetni(m, { sayi: SAYI }))).toEqual(UYUSMAZ);
      });
    });

    test("numara satırı sayfa başlarından önce gelir", () => {
      const m = metin("İlgili karar:", BASKA, "3/11");
      expect(rekabetMetni(m, { sayi: SAYI })).toBe(m);
      expect(hata(() => rekabetMetni(m, { sayi: BASKA }))).toEqual(UYUSMAZ);
    });

    test("numara satırı ilk 3.000 karakterde aranır; ilerideki, anılan başka bir kararındır", () => {
      const once = (n: number): string => numarasiz("Üye satırı.\n".repeat(n), `Karar Sayısı : ${SAYI}`, ATIF);
      expect(hata(() => rekabetMetni(once(200), { sayi: BASKA }))).toEqual(UYUSMAZ); // ≈ 2.400. karakter
      const ileride = numarasiz(`Bu karar ${SAYI} sayılıdır.`, "Üye satırı.\n".repeat(400), `Karar Sayısı : ${BASKA}`); // ≈ 4.800
      expect(rekabetMetni(ileride, { sayi: SAYI })).toBe(ileride);
      for (const bas of [`Karar Sayısı : ${SAYI}`, `Karar No : ${SAYI}`]) {
        const m = numarasiz(bas, `Kurulun önceki kararı (Karar Sayısı : ${BASKA}) incelendi.`);
        expect(rekabetMetni(m, { sayi: SAYI }), bas).toBe(m);
      }
    });

    test("istenen numara belgede hiç geçmiyorsa metin verilmez", () => {
      expect(hata(() => rekabetMetni(numarasiz(ATIF), { sayi: SAYI }))).toEqual(DOGRULANAMADI);
      // Daha uzun bir rakam dizisinin parçası numara değildir.
      expect(hata(() => rekabetMetni(numarasiz("Gövde 126-40/1108-475"), { sayi: SAYI }))).toEqual(DOGRULANAMADI);
      expect(hata(() => rekabetMetni(numarasiz("Gövde 26-40/1108-475123"), { sayi: "26-40/1108-47512" }))).toEqual(DOGRULANAMADI);
      for (const yazim of [SAYI, "26-\n40/1108-475", "26\u201340 / 1108\u2013475", "26-40-1108-475", "26-040/1108-475"]) {
        const m = numarasiz(`Bu karar ${yazim} sayılıdır.`);
        expect(rekabetMetni(m, { sayi: SAYI }), yazim).toBe(m);
      }
    });

    test("numarası bilinmeden istenen kararda denetlenecek bir şey yoktur", () => {
      expect(rekabetMetni(metin("Gövde"), { sayi: null })).toBe(metin("Gövde"));
      expect(rekabetMetni(numarasiz("Gövde"), { sayi: null })).toBe(numarasiz("Gövde"));
    });
  });

  describe("ust_bilgi_atilir", () => {
    test("sayfa başındaki iki satır gider, gövdedeki numaralar kalır", () => {
      const m = metin(
        ATIF,
        SAYI,
        "2/11",
        "oyların",
        "3/4",
        `çoğunluğuyla; bu karar ${SAYI} sayılıdır.`,
        `Satır sonunda anılan ${SAYI}`,
        "1/2",
        "İlgili kararlar:",
        BASKA,
        "3/11",
        SAYI,
        "sayılı karar",
        `${SAYI} sayılı karar`,
        "4/11",
        SAYI,
        "Sayfa 5/11 incelendi",
        "26-",
        "40/1108-475",
        "6/11",
        SAYI,
        "11/11",
      );
      const beklenen = metin(ATIF, "oyların", "3/4", `çoğunluğuyla; bu karar ${SAYI} sayılıdır.`, `Satır sonunda anılan ${SAYI}`, "1/2", "İlgili kararlar:", BASKA, "3/11", SAYI, "sayılı karar", `${SAYI} sayılı karar`, "4/11", SAYI, "Sayfa 5/11 incelendi", "26-", "40/1108-475", "6/11");
      for (const sayi of [SAYI, null]) expect(rekabetMetni(m, { sayi })).toBe(beklenen);
      const satirAyraci = metin("26-\u202840/1108-475", "6/11", "Son"); // U+2028 de satır ayracıdır: numara iki satıra bölünmüş
      expect(rekabetMetni(satirAyraci, { sayi: SAYI })).toBe(satirAyraci);
    });

    test.each([
      ["26-40/1108-475\n2/11"],
      ["  26-40/1108-475\n2/11"],
      ["\u00a026-40/1108-475 \n 2 / 11 "],
      ["26-40 / 1108-475\n2/11"],
      ["26 - 40 / 1108 - 475\n2/11"],
      ["26\u201340/1108\u2013475\n2/11"],
      ["26-40/1108-475\nSayfa 2/11"],
      ["26-40/1108-475\nSAYFA : 2 / 11"],
      ["26-40/1108-475\n100/112"],
    ])("yazımı: %j", (ustBilgi) => {
      expect(rekabetMetni(metin("Birinci sayfa.", ustBilgi, "İkinci sayfa.", ustBilgi, "Üçüncü sayfa."), { sayi: SAYI })).toBe(metin("Birinci sayfa.", "İkinci sayfa.", "Üçüncü sayfa."));
      // \r\n: komşu satırlar birbirine yapışmaz.
      const crlf = (m: string): string => m.replaceAll("\n", "\r\n");
      expect(rekabetMetni(crlf(metin("Birinci sayfa.", ustBilgi, "İkinci sayfa.")), { sayi: SAYI })).toBe(crlf(metin("Birinci sayfa.", "İkinci sayfa.")));
    });

    test("yalnız üst bilgi taşıyan belgenin metni yoktur", () => {
      for (const sayi of [SAYI, null]) expect(hata(() => rekabetMetni(`${SAYI}\n1/2\n${SAYI}\n2/2`, { sayi }))).toEqual(["ayristirma_kaymasi", "karar_metni_bos"]);
    });
  });

  test("kimlik no, telefon ve e-posta maskelenir; üye adı kalır", () => {
    const m = rekabetMetni(metin("Başkan : Örnek ÜYE", "T.C. 10000000146, 0 (212) 000 00 00, ornek@ornek.test"), { sayi: SAYI });
    expect(m).toBe(metin("Başkan : Örnek ÜYE", "T.C. [TCKN], [TELEFON], [EPOSTA]"));
  });

  test("süre metnin boyuyla doğrusal artar", () => {
    const olc = (yap: (n: number) => string, n: number): number => {
      const m = yap(n);
      const bas = performance.now();
      for (const sayi of [SAYI, null]) hata(() => rekabetMetni(m, { sayi }));
      return performance.now() - bas;
    };
    const BIRIMLER = [" ", "\n", "\u2028", "\u2029 ", "26 ", "26-", "26- \n", `${SAYI}\n`, `${SAYI} `, "Karar Sayısı ", "Dosya No ", "Dosya No : 2026-1-009 (", "Dosya No : 1 () ", `${SAYI}\n1/`, `${SAYI}\r\nSayfa `];
    const TEK_DIZI = [`${SAYI}`, `${SAYI}\n`, `${SAYI}\nSayfa`, `${SAYI}\nSayfa :`, `${SAYI}\n2`, `${SAYI}\n2/`, `${SAYI}\n2/11`, "Dosya No", "Dosya No : 1"]; // ardından tek uzun boşluk
    const adi = (b: string): string => JSON.stringify(b).replace(/[\u2028\u2029]/g, (c) => `U+${c.charCodeAt(0).toString(16)}`); // ikisi de boş görünür
    const GIRDILER: [string, (n: number) => string][] = [
      ...BIRIMLER.map((b): [string, (n: number) => string] => [adi(b), (n) => b.repeat(n / b.length)]),
      ...TEK_DIZI.map((b): [string, (n: number) => string] => [`${adi(b)} ve boşluk`, (n) => b + " ".repeat(n)]),
    ];
    for (const [ad, yap] of GIRDILER) {
      expect(olc(yap, 40_000), ad).toBeLessThan(1_000); // karesel kalıp burada düşer, büyük girdide asılı kalmaz
      const [kucuk, buyuk] = [olc(yap, 500_000), olc(yap, 2_000_000)];
      expect(buyuk, ad).toBeLessThan(5_000);
      if (kucuk > 50) expect(buyuk / kucuk, ad).toBeLessThan(10); // 4 kat girdi: karesel ≈ 16
    }
  }, 60_000);
});
