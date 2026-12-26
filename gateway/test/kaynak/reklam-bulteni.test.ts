// Reklam Kurulu bülteni (Tur 13, Görev 4): kararlara bölme ve ad maskesi. Bülten, adlar, hesaplar ve şirketler UYDURMADIR; düzen gerçek bültenin düzenidir.

import { describe, expect, test } from "vitest";

import { derinlikUygula } from "../../src/derinlik";
import { bultenBolumleri } from "../../src/kaynak/bulten";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { GERCEK_KISI, HESAP, NUMARA_DOGRULANMADI, TARAF, reklamBulteni, tuzelKisiMi } from "../../src/kaynak/reklam-bulteni";
import type { Belge } from "../../src/tipler";

const VERILMEDI = "metni verilmedi, bültene bakın";
const KAPANIS_CUMLESI = "hakkında, 6502 sayılı Kanun’un 63 üncü ve 77/12 nci maddeleri uyarınca 550.059 TL idari para cezası verilmesine karar verilmiştir.";

type Karar = { no?: string; taraf?: string | null; konu?: string; govde?: string; sektor?: string };

const basi = (sayi: string | null) => `T.C.\nTİCARET BAKANLIĞI\nReklam Kurulu Başkanlığı\nBASIN BÜLTENİ\nToplantı Tarihi : 10.12.2026\n${sayi === null ? "" : `Toplantı Sayısı : ${sayi}\n`}`;

function bulten(kararlar: Karar[], secim: { sayi?: string | null; sirasiz?: boolean } = {}): string {
  const govdeler = kararlar.map((k, i) => {
    const satirlar = [
      ...(k.sektor === undefined ? [] : [k.sektor]),
      ...(secim.sirasiz ? [] : [`${i + 1})`]),
      `Dosya No: ${k.no ?? `2026/${1001 + i}`}`,
      ...(k.taraf === null ? [] : [`Şikayet Edilen: ${k.taraf ?? "Örnek Gıda A.Ş."}`]),
      `Şikayet Edilen Reklam: ${k.konu ?? "İnternet sitesindeki tanıtımlar"}`,
      "Reklam Yayın Tarihi: 01.10.2026",
      "Yayınlandığı Mecra: İnternet",
      `Tespitler: ${k.govde ?? "Yapılan incelemede ürünün tanıtıldığı görülmüştür."}`,
      `Değerlendirme/Karar: Buna göre, reklam veren ${k.taraf ?? "firma"} ${KAPANIS_CUMLESI}`,
    ];
    return satirlar.join("\n");
  });
  return `${basi(secim.sayi === undefined ? "374" : secim.sayi)}${govdeler.join("\n")}`;
}

const oku = (kararlar: Karar[], secim: Parameters<typeof bulten>[1] = {}) => bultenBolumleri(reklamBulteni(bulten(kararlar, secim), { sayi: "374", eksik: false }));
/** Tek kararlık bültenin başlığı ve gövdesi, tek boşlukla. */
const tek = (k: Karar) => {
  const [b] = oku([k]);
  return { baslik: b!.baslik, govde: b!.govde, tumu: `${b!.baslik}\n${b!.govde}`.replace(/\s+/g, " ") };
};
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
  const UC: Karar[] = [
    { sektor: "GIDA", konu: "“Örnek Bal” isimli ürüne ilişkin\ntanıtımlar" },
    { taraf: "Deneme Otelcilik Turizm Ltd. Şti." },
    { sektor: "ÖRTÜLÜ REKLAM", taraf: "Örnekad UYDURMASOY", konu: "Bir gönderi" },
  ];

  test("üç karar → üç bölüm; başlık dosya no, taraf ve konudur", () => {
    expect(oku(UC).map((b) => b.baslik)).toEqual([
      "2026/1001 · Örnek Gıda A.Ş. · “Örnek Bal” isimli ürüne ilişkin tanıtımlar",
      "2026/1002 · Deneme Otelcilik Turizm Ltd. Şti. · İnternet sitesindeki tanıtımlar",
      `2026/1003 · ${TARAF} · Bir gönderi`,
    ]);
  });

  test("gövde kararın kendi metnidir: sıra, sektör başlığı, dosya no ve taraf satırı girmez", () => {
    const bolumler = oku(UC);
    for (const { govde } of bolumler) {
      expect(govde).toMatch(/^Şikayet Edilen Reklam: /);
      expect(govde).toMatch(/karar verilmiştir\.$/);
      expect(govde).toContain("Tespitler: Yapılan incelemede ürünün tanıtıldığı görülmüştür.");
      expect(govde).not.toMatch(/ÖRTÜLÜ REKLAM|^\d+\)|Dosya No|Şikayet Edilen:/m);
    }
  });

  test("büyük harfli son satır cümleyse sektör başlığı sayılmaz", () => {
    const metin = bulten([{}, {}]).replace(KAPANIS_CUMLESI, `${KAPANIS_CUMLESI}\nANILAN REKLAMLAR DURDURULMUŞTUR.`);
    expect(bultenBolumleri(reklamBulteni(metin, { sayi: null, eksik: false }))[0]!.govde).toMatch(/ANILAN REKLAMLAR DURDURULMUŞTUR\.$/);
    const karma = bulten([{}, {}]).replace(KAPANIS_CUMLESI, `${KAPANIS_CUMLESI}\nTRT yayını`);
    expect(bultenBolumleri(reklamBulteni(karma, { sayi: null, eksik: false }))[0]!.govde).toMatch(/\nTRT yayını$/);
  });

  test("bitmemiş cümlenin büyük harfli son satırı sektör başlığı sayılmaz", () => {
    const metin = bulten([{}, {}]).replace(KAPANIS_CUMLESI, "hakkında verilen karar\nÖRNEK BAL");
    expect(bultenBolumleri(reklamBulteni(metin, { sayi: null, eksik: false }))[0]!.govde).toMatch(/hakkında verilen karar\nÖRNEK BAL$/);
  });

  test("sıra numarası yoksa (DOCX) ve satır sonu CRLF ise de bölünür", () => {
    const beklenen = oku(UC);
    expect(oku(UC, { sirasiz: true })).toEqual(beklenen);
    for (const son of ["\r\n", "\r", "\u2028", " \n "]) expect(bultenBolumleri(reklamBulteni(bulten(UC).replace(/\n/g, son), { sayi: "374", eksik: false })), JSON.stringify(son)).toEqual(beklenen);
  });

  test("cümle içindeki dosya numarası bölüm açmaz", () => {
    expect(oku([{ govde: "Daha önce Dosya No: 2025/9 ile incelenen reklamlar" }])).toHaveLength(1);
  });

  test("konu etiketinin üç yazımı da okunur; yoksa başlıkta konu olmaz", () => {
    for (const etiket of ["Şikayet Edilen Ticari Uygulama:", "Şikayet Edilen Reklam/T.U.:", "Şikâyet Edilen Reklam:"]) {
      expect(bultenBolumleri(reklamBulteni(bulten([{ konu: "deneme" }]).replace("Şikayet Edilen Reklam:", etiket), { sayi: null, eksik: false }))[0]!.baslik, etiket).toBe("2026/1001 · Örnek Gıda A.Ş. · deneme");
    }
    expect(bultenBolumleri(reklamBulteni(bulten([{ konu: "deneme" }]).replace("Şikayet Edilen Reklam: deneme\n", ""), { sayi: null, eksik: false }))[0]!.baslik).toBe("2026/1001 · Örnek Gıda A.Ş.");
  });

  test("uzun konu 120 karaktere kısalır", () => {
    const { baslik } = tek({ konu: "k".repeat(200) });
    expect(baslik).toBe(`2026/1001 · Örnek Gıda A.Ş. · ${"k".repeat(119)}…`);
  });

  test("kesim noktasına gelen maske yarım kalmaz", () => {
    for (const ad of ["Dr. Zırtapoz Uydurma", "@uydurmahesap", "bilgi@deneme.com"]) {
      for (let n = 90; n <= 122; n++) {
        const { baslik } = tek({ konu: `${"k".repeat(n)} ${ad} tanıtımı burada sürer` });
        expect(baslik.replace(/\[(?:gerçek kişi|hesap|EPOSTA)\]/g, ""), `${ad} ${n}`).not.toMatch(/\[/);
        expect(baslik).toMatch(/(?:…|sürer)$/);
      }
    }
    const uzun = `Örnek ${"Gıda Tekstil İnşaat ".repeat(12)}A.Ş.`; // başlığın tamamı 300 karakterde kesilir
    for (let n = 1; n <= 40; n++) expect(tek({ taraf: uzun, konu: `${"k".repeat(n)} @uydurmahesap tanıtımı burada sürer ve biter` }).baslik.replaceAll(HESAP, ""), String(n)).not.toMatch(/\[/);
  });

  test("kesim noktasına gelen kimlik no, telefon ve e-posta yarım kalıp açıkta durmaz", () => {
    for (const [deger, iz] of [["10000000146", /1000/], ["0532 123 45 67", /0532/], ["zirtapoz.uydurmasoy@deneme.com", /zirtapoz/]] as const) {
      for (let n = 80; n <= 120; n++) expect(tek({ konu: `${"k".repeat(n)} ${deger} tanıtımı` }).baslik, `${deger} ${n}`).not.toMatch(iz);
    }
  });
});

describe("tuzel_kisi_mi", () => {
  test.each([
    "Örnek Gıda A.Ş.", "Örnek Gıda A.Ş", "ÖRNEK GIDA A. Ş.", "Örnek Gıda Anonim Şirketi", "ÖRNEK GIDA ANONİM ŞİRKETİ", "Örnek Gıda Ltd. Şti.", "Örnek Gıda San. ve Tic. Ltd. Şti", "ORNEK GIDA LTD.STİ.", "ÖRNEK GIDA SAN.VE TİC.A.Ş.",
    "Örnek Gıda Limited Şirketi", "Örnek Koll. Şti.", "Örnek Kom. Şti.", "Örnek Yapı Kooperatifi", "Örnek Vakfı", "Örnek Derneği", "Örnek Odası", "Örnek Birliği", "Örnek Üniversitesi", "Örnek Bakanlığı",
    "Örnek Belediyesi", "ÖRNEK BELEDİYESİ", "Örnek Bankası", "Örnek Holding", "Example Inc.", "Example LLC", "Example Ltd.", "Example GmbH", "Example B.V.", "Example S.A.", "Example S.p.A.", "Example Corp.",
  ])("%s → tüzel kişi", (unvan) => expect(tuzelKisiMi(unvan)).toBe(true));

  test.each([
    "Örnek Kişi", "Örnek Kişi (Örnek Ticaret)", "@ornekhesap", "Şahıs Kozmetik", "",
    "Örnek Kişi (Örnek Gıda A.Ş.)", // ek ayraçta: taraf kişinin kendisi
    "Örnek Gıda A.Ş. Örnek Kişi", // ek sonda değil
    "Örnek Otel", // eki yok: kanıtlanamayan taraf gerçek kişi sayılır
    "A.Ş.", "K.A.Ş.", "S.A.", "Holding", "Ltd. Şti.", // baş harf ya da çıplak ek
    "Örnek K.A.Ş.", "Ö. A.Ş.", "Örnek Derneği Örnek Kişi",
    "Örnek İNÇ", "Örnek AŞ", // soyadı olabilir
    "Zırtapoz Güzellik Odası", // meslek odası değil
  ])("%s → tüzel kişi sayılmaz", (unvan) => expect(tuzelKisiMi(unvan)).toBe(false));
});

describe("ad_govdede_ve_buyuk_harfle_de_maskelenir", () => {
  const AD = /[öo]rnek\s*ad|uydurma\s*soy/iu;

  test.each([
    ["tam ad", "reklamların Örnekad UYDURMASOY tarafından yayımlandığı"],
    ["büyük harf", "ÖRNEKAD UYDURMASOY"],
    ["düz yazılmış Türkçe harf", "Ornekad Uydurmasoy, ORNEKAD UYDURMASOY"],
    ["yalnız soyadı", "sayın Uydurmasoy hakkında"],
    ["kesmeli ve kesmesiz ek", "Örnekad’ın, Uydurmasoy'un, UYDURMASOYUN, Uydurmasoya, Uydurmasoydan"],
    ["satır sonunda bölünmüş", "Örnekad\nUYDURMASOY"],
    ["küçük harf", "ben örnekad uydurmasoy, bu ürünü"],
    ["kesmeden sonra", "Örnekad’Uydurmasoy"],
    ["adresin eki", "www.uydurmasoy.com’da, ornekad.uydurmasoy’un"],
    ["bitişik yazılmış", "OrnekadUydurmasoy, #ornekaduydurmasoy, drornekad, Uydurma.soy"],
    ["hesap adı", "@ornekaduydurmasoy ve “ornekad.beauty” isimli Instagram hesabından"],
    ["adresin içi", "https://www.ornekaduydurmasoy.com/iletisim ve www.uydurmasoy-klinik.com.tr"],
    ["görünmeyen karakterle bölünmüş", "Uydur\u200bma\u00adsoy, Uydur\u2063masoy, Uydurma\u061csoy"],
    ["e-posta", "ornekad@deneme.com"],
  ])("%s", (_, govde) => {
    const { tumu } = tek({ taraf: "Örnekad UYDURMASOY", govde: `Önce ${govde} sonra`, konu: `Konu ${govde} biter` });
    expect(tumu).not.toMatch(AD);
    expect(tumu).toMatch(/Önce .*sonra/);
    expect(tumu).toContain(KAPANIS_CUMLESI);
    expect(tumu).not.toContain(VERILMEDI);
  });

  test("iki kısa adın bitişik yazımı adreste ve başka sözcüğün içinde de bulunur", () => {
    expect(tek({ taraf: "Ali CAN", govde: "www.alican.com ve alicanshop ile Can" }).govde).toContain(`Tespitler: ${HESAP} ve ${HESAP} ile ${TARAF}\n`);
    expect(tek({ taraf: "Ali CAN", govde: "www.balcilar.com ve canlı yayın" }).govde).toContain("Tespitler: www.balcilar.com ve canlı yayın");
  });

  test("bitişik yazımın maskesi [taraf]dır, ters sırada da", () => {
    expect(tek({ taraf: "Ali CAN UYDURMASOY", govde: "Ali Can ile alicanshop ve canalishop" }).govde).toContain(`Tespitler: ${TARAF} ile ${TARAF} ve ${TARAF}\n`);
  });

  test("hitapla anılan kişinin adı tarafın adıyla ortaksa maskesi [taraf]dır", () => {
    expect(tek({ taraf: "Örnekad UYDURMASOY", govde: "Zırtapoz Uydurmasoy Hanım ile" }).govde).toContain(`Tespitler: ${TARAF} Hanım ile`);
  });

  test("girdideki özel alan karakteri maske sayılmaz", () => {
    const { govde } = tek({ govde: "Önce \uE000ve\uE001 sonra\uE002" });
    expect(govde).toContain("Tespitler: Önce ve sonra\n");
  });

  test("iş kolu sözcüğü olan soyadı ve işletme adı tarafın bütünüyle birlikte maskelenir", () => {
    const { baslik, govde } = tek({ taraf: "Zırtapoz Berber", govde: "ZIRTAPOZ BERBER, Zırtapoz Berberin ve Dr. Zırtapoz Berber’in hesabı; berber koltuğu", konu: "Zırtapoz Berber tanıtımı" });
    expect(baslik).toBe(`2026/1001 · ${TARAF} · ${TARAF} tanıtımı`);
    expect(govde).toContain(`Tespitler: ${TARAF}, ${TARAF} ve Dr. ${TARAF}’in hesabı; berber koltuğu`);
    const { govde: ikili } = tek({ taraf: "Zırtapoz Berber (Örnekad Güzellik Salonu)", govde: "Zırtapoz Berber ile Örnekad Güzellik Salonu ve başka güzellik salonu" });
    expect(ikili).toContain(`Tespitler: ${TARAF} ile ${TARAF} ve başka güzellik salonu`);
    expect(tek({ taraf: "Dr. Med. Zırtapoz Berber", govde: "Zırtapoz Berber ile Dr. Zırtapoz Berber" }).govde).toContain(`Tespitler: ${TARAF} ile Dr. ${TARAF}\n`);
    expect(tek({ taraf: "Zırtapoz Berber", govde: "Zırtapoz Berberistan" }).govde).toContain(`Tespitler: ${TARAF} Berberistan`);
    expect(tek({ taraf: "Zırtapoz Berber ve Örnekad Moda", govde: "Zırtapoz Berber ve Örnekad Moda ile Örnekad Moda" }).govde).toContain(`Tespitler: ${TARAF} ile ${TARAF}\n`);
    expect(tek({ taraf: "Örnekad UYDURMASOY, Güzellik Salonu", govde: "diğer güzellik salonu" }).govde).toContain("Tespitler: diğer güzellik salonu");
    expect(tek({ taraf: "@uydurmahesap isimli Instagram hesabı", govde: "“uydurmahesap” isimli Instagram hesabı" }).govde).toContain(`Tespitler: “${HESAP}” isimli Instagram hesabı`);
  });

  test("iş kolu sözcüğüyle biten kısa adın bitişik yazımı da maskelenir", () => {
    expect(tek({ taraf: "Can Beauty", govde: "“Can Beauty” isimli Instagram hesabı, canbeauty imzalı" }).govde).toContain(`Tespitler: “${TARAF}” isimli Instagram hesabı, ${HESAP} imzalı`);
  });

  test("yalnız rakamdan oluşan sözcük ad sayılmaz", () => {
    const { baslik, govde } = tek({ taraf: "Moda 63 Butik", konu: "Moda 63 Butik tanıtımı", govde: "63 ürün" });
    expect([baslik, govde]).toEqual([`2026/1001 · ${TARAF} · ${TARAF} tanıtımı`, VERILMEDI]);
    for (const taraf of ["uydurma 6502 isimli Instagram hesabı", "@6502 ve @uydurmahesap"]) {
      const { tumu } = tek({ taraf, govde: "uydurma 6502 ile @6502 ve 6502 sayılı Kanun" });
      expect(tumu, taraf).toContain("6502 sayılı Kanun");
      expect(tumu, taraf).toContain(KAPANIS_CUMLESI);
    }
  });

  test("yumuşayan son harf", () => {
    expect(tek({ taraf: "Örnekad ZIRTLAK", govde: "Zırtlağın ve ZIRTLAĞA ait, zırtlama değil" }).govde).toContain(`Tespitler: ${TARAF} ve ${TARAF} ait, zırtlama değil`);
  });

  test("brief örneği: `Örnek Kişi`", () => {
    const { baslik, tumu } = tek({ taraf: "Örnek Kişi", govde: "Örnek Kişi ve ÖRNEK KİŞİ ile Kişi’nin @ornekhesap hesabı" });
    expect(baslik).toBe(`2026/1001 · ${TARAF} · İnternet sitesindeki tanıtımlar`);
    expect(tumu.replaceAll(TARAF, "")).not.toMatch(/örnek|kişi|ornekhesap/iu);
  });

  test("ayraçtaki işletme adı da maskelenir, iş kolu sözcükleri gövdede kalır", () => {
    const { baslik, govde } = tek({ taraf: "Örnekad UYDURMASOY (Zırtapoz Güzellik Salonu)", govde: "Zırtapoz Güzellik Salonu adresinde, ZIRTAPOZ hesabında ve diğer güzellik salonu tanıtımlarında; www.zirtapoz.com" });
    expect(baslik).toContain(`· ${TARAF} ·`);
    expect(govde).not.toMatch(/zırtapoz|zirtapoz|uydurmasoy/iu);
    expect(govde).toContain("diğer güzellik salonu tanıtımlarında");
  });

  test("tarafın kendisi bir hesap adıysa", () => {
    const { tumu } = tek({ taraf: "@uydurmahesap isimli Instagram hesabı", govde: "“uydurmahesap” sayfasında, uydurmahesap.com adresinde ve UydurmaHesap imzasıyla" });
    expect(tumu).not.toMatch(/uydurmahesap/i);
    expect(tumu).toContain(`2026/1001 · ${TARAF} ·`);
  });

  test("ad kısaltılmadan önce maskelenir: konu ortasından kesilse de yarım ad kalmaz", () => {
    for (let n = 95; n <= 120; n++) expect(tek({ taraf: "Örnekad UYDURMASOY", konu: `${"k".repeat(n)} Uydurmasoy tanıtımı` }).baslik).not.toMatch(/Uy/);
  });
});

test("kısa ad sözcüğü unvana bitişik yazılmışsa", () => {
  expect(tek({ taraf: "Zırta UYDURMASOY", govde: "drzirta ve opdrzırta ile zırtapoz" }).govde).toContain(`Tespitler: ${TARAF} ve ${TARAF} ile zırtapoz`);
});

test("tarafın unvanı aranacak ad değildir", () => {
  expect(tek({ taraf: "Dr. Örnekad UYDURMASOY", govde: "Dr. Zırtapoz Deneme" }).govde).toContain(`Tespitler: Dr. ${GERCEK_KISI}`);
});

describe("sıradan sözcük olan adlar", () => {
  test("büyük harfle başlayan başka sözcük ve ek almış küçük harfli sözcük kalır", () => {
    const { govde } = tek({ taraf: "Zırtapoz DENİZ", govde: "Denizli ilinde denizin kıyısı; Denizin sözü" });
    expect(govde).toContain(`Tespitler: Denizli ilinde denizin kıyısı; ${TARAF} sözü`);
  });

  test("virgülle ayrılan adlar tek maskeye inmez", () => {
    expect(tek({ taraf: "Örnekad UYDURMASOY", govde: "Örnekad, Uydurmasoy" }).govde).toContain(`Tespitler: ${TARAF}, ${TARAF}`);
  });

  test("küçük harfli olağan kullanım kalır, özel ad kullanımı maskelenir", () => {
    const { govde } = tek({ taraf: "Can DENİZ", govde: "Can Deniz’in paylaştığı can yeleği, deniz manzaralı oda ve canlı yayın; Deniz’in ve CAN’ın hesabı; can deniz" });
    expect(govde).toContain(`Tespitler: ${TARAF}’in paylaştığı can yeleği, deniz manzaralı oda ve canlı yayın; ${TARAF}’in ve ${TARAF}’ın hesabı; ${TARAF}`);
  });

  test("tek sözcüklü tarafın adı da olağan kullanımı yemez", () => {
    expect(tek({ taraf: "Can", govde: "canlı yayın, cansız manken; Can’ın" }).govde).toContain(`Tespitler: canlı yayın, cansız manken; ${TARAF}’ın`);
    expect(tek({ taraf: "Deniz", govde: "deniz manzaralı oda; Deniz’in" }).govde).toContain(`Tespitler: deniz manzaralı oda; ${TARAF}’in`);
  });

  test("kısa ad başka sözcüğün içinde aranmaz", () => {
    const govde = "Canlı yayında Suriye, Cansız manken, Ece’nin değil gecenin; suya dayanıklı, www.canta.com ve www.gece.com";
    const { govde: cikan } = tek({ taraf: "Can SU", govde });
    expect(cikan).toContain(`Tespitler: ${govde}`);
  });

  test("bültenin öbür kararlarında küçük harfle geçen sözcük sıradan sayılır", () => {
    const ortak = { govde: "Üründe zerdali bulunduğu" };
    const [ilk, , , yalniz] = [oku([{ taraf: "Zerdali UYDURMASOY", govde: "zerdali aromalı ürün, Zerdali’nin hesabı" }, ortak, ortak])[0], null, null, tek({ taraf: "Zerdali UYDURMASOY", govde: "zerdali aromalı ürün" })];
    expect(ilk!.govde).toContain(`Tespitler: zerdali aromalı ürün, ${TARAF}’nin hesabı`);
    expect(yalniz!.govde).toContain(`Tespitler: ${TARAF} aromalı ürün`); // başka yerde görülmediyse kuşkuda ad sayılır
  });

  test("kendi kararlarında küçük harfle yinelenmesi adı sıradan yapmaz", () => {
    const k = { taraf: "Örnekad UYDURMASOY", govde: "“ben örnekad” diyen uydurmasoy" };
    for (const { govde } of oku([k, k, k, k])) expect(govde).not.toMatch(/örnekad|uydurmasoy/iu);
  });
});

describe("hesap ve adres", () => {
  test("tarafı şirket olan kararda da hesap ve sosyal ağ profili maskelenir; şirketin sitesi ve pazar yeri adresi kalır", () => {
    const { govde } = tek({
      govde:
        "@uydurma.hesap_1’da, https://www.instagram.com/uydurmahesap/ adresinde, tiktok.com/@uydurma ve youtube.com/watch?v=abc1; x.com/uydurma; " +
        "www.ornekgida.com.tr ve https://www.pazaryeri-ornek.com/urun-p-123 ile www.linex.com/oda sayfasında; www.instagram.com adresli",
    });
    expect(govde).toContain(
      `Tespitler: ${HESAP}’da, ${HESAP} adresinde, ${HESAP} ve ${HESAP}; ${HESAP}; www.ornekgida.com.tr ve https://www.pazaryeri-ornek.com/urun-p-123 ile www.linex.com/oda sayfasında; www.instagram.com adresli`,
    );
  });

  test("işaretsiz yazılan hesap adı da maskelenir", () => {
    const { govde } = tek({
      govde:
        "“uydurma1” isimli Instagram hesabından; \"uydurma.iki\" kullanıcı isimli sayfanın; “uydurma3”, “uydurma4” ve “uydurma5” adlı hesaplarda; “uydurma_6” kullanıcı hesabı; uydurma7\" isimli Instagram hesabında; Uydurma Sekiz isimli hesap; \"uydurma9'' isimli hesap; “uydurma10” ait kullanıcı isimli sayfada; “zirtapoz” kullanıcı isimli mecrada",
    });
    expect(govde).not.toMatch(/uydurma|zirtapoz/iu);
    expect(govde).toContain(`“${HESAP}” isimli Instagram hesabından; "${HESAP}" kullanıcı isimli sayfanın; “${HESAP}”, “${HESAP}” ve “${HESAP}” adlı hesaplarda; “${HESAP}” kullanıcı hesabı; ${HESAP}" isimli Instagram hesabında; ${HESAP} isimli hesap; "${HESAP}" isimli hesap; “${HESAP}” ait kullanıcı isimli sayfada; “${HESAP}” kullanıcı isimli mecrada`);
  });

  test("tırnaklı adın ardındaki `hesabı` tek başına yeter", () => {
    expect(tek({ govde: "“zirtapoz_6” kullanıcı hesabı; “deneme.7” Instagram hesabı" }).govde).toContain(`Tespitler: “${HESAP}” kullanıcı hesabı; “${HESAP}” Instagram hesabı`);
  });

  test("ürün, uygulama ve mecra adı hesap sayılmaz", () => {
    const govde = "“Örnek Bal” isimli ürüne ilişkin, Instagram isimli sosyal paylaşım mecrasında, Instagram isimli sosyal medya hesabında, “Deneme” isimli mobil uygulamada, “Örnek Krem” isimli ürünün Instagram hesabında";
    expect(tek({ govde }).govde).toContain(`Tespitler: ${govde}`);
  });

  test("alan adına benzeyen hesap adı da maskelenir, internet sayfasının adresi kalır", () => {
    const { govde } = tek({ govde: "“uydurma.me” isimli Instagram hesabından, “uydurma.com” kullanıcı isimli sayfada, “uydurma9” adresli sosyal medya hesabında; “www.ornekgida.com” isimli internet sayfasında ve www.ornekgida.com adresli sayfada" });
    expect(govde).toContain(`Tespitler: “${HESAP}” isimli Instagram hesabından, “${HESAP}” kullanıcı isimli sayfada, “${HESAP}” adresli sosyal medya hesabında; “www.ornekgida.com” isimli internet sayfasında ve www.ornekgida.com adresli sayfada`);
  });

  test("gönderi adresinin sabit parçası hesap adı sayılmaz", () => {
    expect(tek({ govde: "www.instagram.com/reel/abc1 adresli video; reel formatında" }).govde).toContain(`${HESAP} adresli video; reel formatında`);
  });

  test("bir kez hesap olarak anılan ad, kararın kalanında da maskelenir", () => {
    for (const anma of ["“uydurmahesap” isimli hesapta", "@uydurmahesap", "www.instagram.com/uydurmahesap"]) expect(tek({ govde: `${anma}; uydurmahesap imzalı, uydurmahesap’ın` }).govde, anma).not.toMatch(/uydurmahesap/);
  });

  test("şirketin kendi alan adıyla birebir aynı hesap yalnız anıldığı yerde maskelenir", () => {
    expect(tek({ govde: "@ornekgida paylaşımı, www.ornekgida.com adresli site; ÖRNEKGIDA ürünleri" }).govde).toContain(`Tespitler: ${HESAP} paylaşımı, www.ornekgida.com adresli site; ÖRNEKGIDA ürünleri`);
  });

  test("unvanla ilgisi olmayan alan adı şirketin sayılmaz: hesapla aynıysa o da maskelenir", () => {
    expect(tek({ govde: "@zirtapozbal paylaşımı, www.zirtapozbal.com adresli site; zirtapozbal imzalı" }).govde).toContain(`Tespitler: ${HESAP} paylaşımı, ${HESAP} adresli site; ${HESAP} imzalı`);
  });

  test("şirketin adıyla yalnız bir parçası ortak olan hesap öğrenilir ve maskelenir", () => {
    const { govde } = tek({ taraf: "Ada Gıda A.Ş.", govde: "@zirtadapoz paylaşımı; zirtadapoz imzalı video, www.adagida-ornek.com adresli site" });
    expect(govde).toContain(`Tespitler: ${HESAP} paylaşımı; ${HESAP} imzalı video, www.adagida-ornek.com adresli site`);
    expect(tek({ taraf: "Zırtapozlar Gıda A.Ş.", govde: "@poz1 ve @tapoz paylaşımı; tapoz imzalı" }).govde).toContain(`${HESAP} ve ${HESAP} paylaşımı; ${HESAP} imzalı`);
  });

  test("gizlenen tarafın adını taşıyan alan adı istisna sayılmaz", () => {
    expect(tek({ taraf: "Zırta UYDURMASOY", govde: "“zirtamoda” isimli hesap, www.zirtamoda.com; zirtamoda imzalı" }).govde).toContain(`“${HESAP}” isimli hesap, ${HESAP}; ${HESAP} imzalı`);
  });

  test("tarafı gerçek kişi olan kararda hesabın adını taşıyan site de maskelenir", () => {
    expect(tek({ taraf: "Örnekad UYDURMASOY", govde: "“zirtapozbal” isimli hesap, www.zirtapozbal.com adresli site" }).govde).toContain(`“${HESAP}” isimli hesap, ${HESAP} adresli site`);
  });

  test("satır sonunda bölünen adresin ve hesabın kalanı açıkta kalmaz", () => {
    for (const bolunmus of ["https://www.instagram.com/\nuydurma.hesap/", "www.instagram.com/\nuydurmahesap", "https://www.tiktok.com/@uydurma_\nhesap", "@uydurma_\nhesap"]) {
      const { govde } = tek({ govde: `Yapılan incelemede ${bolunmus} adresinde` });
      expect(govde.replace(/\s+/g, " "), bolunmus).toContain(`incelemede ${HESAP} adresinde`);
    }
    expect(tek({ govde: "@uydurma_\n01.10.2026 tarihinde" }).govde).toContain(`${HESAP}\n01.10.2026 tarihinde`);
    expect(tek({ govde: "https://www.instagram.com/\nadresli internet sitesinde" }).govde).toContain("https://www.instagram.com/\nadresli internet sitesinde");
  });

  test("maskelenen adresin kesmeli eki kalır", () => {
    expect(tek({ taraf: "Örnekad UYDURMASOY", govde: "www.uydurmasoy.com’da ve “www.instagram.com/uydurma”'dan" }).govde).toContain(`Tespitler: ${HESAP}’da ve “${HESAP}”'dan`);
  });

  test("gerçek kişinin adını taşımayan adres kalır", () => {
    expect(tek({ taraf: "Örnekad UYDURMASOY", govde: "www.pazaryeri-ornek.com adresli sitede" }).govde).toContain("www.pazaryeri-ornek.com adresli sitede");
  });
});

describe("tarafı olmayan kişiler her kararda maskelenir", () => {
  test.each([
    ["Zırtapoz Uydurma isimli kişi tarafından", `${GERCEK_KISI} isimli kişi tarafından`],
    ["“Zırtapoz UYDURMA” adlı şahsa ait", `“${GERCEK_KISI}” adlı şahsa ait`],
    ["Zırtapoz Uydurma isimli diş hekiminin", `${GERCEK_KISI} isimli diş hekiminin`],
    ["Dr. Zırtapoz UYDURMA ve ekibi", `Dr. ${GERCEK_KISI} ve ekibi`],
    ["Prof.  Dr. Zırtapoz Can UYDURMA’ da", `Prof. Dr. ${GERCEK_KISI}’ da`],
    ["Op. Dr. Zırtapoz Uydurma. Buna göre", `Op. Dr. ${GERCEK_KISI}. Buna göre`],
    ["Uzm. Dt. Z. Uydurma, Av. Zırtapoz Uydurma", `Uzm. Dt. ${GERCEK_KISI}, Av. ${GERCEK_KISI}`],
    ["Dyt. Zırtapoz Uydurma; Uydurma’nın önerisi", `Dyt. ${GERCEK_KISI}; ${GERCEK_KISI}’nın önerisi`],
    ["Dr. Zırtapoz UYDURMA Yeni ürünü", `Dr. ${GERCEK_KISI} Yeni ürünü`],
    ["Doktor Zırtapoz Uydurma ve Diş Hekimi Zırtapoz UYDURMA", `Doktor ${GERCEK_KISI} ve Diş Hekimi ${GERCEK_KISI}`],
    ["Dr. Ali Uydurma ile; Ali Uydurma’nın önerisi", `Dr. ${GERCEK_KISI} ile; ${GERCEK_KISI}’nın önerisi`],
    ["Bakanlık’ın Zırtapoz Uydurma isimli kişi", `Bakanlık’ın ${GERCEK_KISI} isimli kişi`],
    ["Zırtapoz Uydurma isimli oyuncu, “Deneme X5” isimli oyuncu koltuğu", `${GERCEK_KISI} isimli oyuncu, “${GERCEK_KISI}” isimli oyuncu koltuğu`],
    ["“Deneme” isimli ünlü marka, “Zırtapoz” isimli ünlünün", `“${GERCEK_KISI}” isimli ünlü marka, “${GERCEK_KISI}” isimli ünlünün`],
    ["“Deneme” isimli kuaför salonunda, “Zırtapoz Uydurma” isimli kuaförün", `“${GERCEK_KISI}” isimli kuaför salonunda, “${GERCEK_KISI}” isimli kuaförün`],
    ["bu zırtapoz uydurmasoy isimli kişi; Uydurmasoy ile Zırtapoz’un", `bu ${GERCEK_KISI} isimli kişi; ${GERCEK_KISI} ile ${GERCEK_KISI}’un`],
    ["uydurmasoy isimli hocanın", `${GERCEK_KISI} isimli hocanın`],
    ["Uzm. Klinik Psikolog Zırtapoz Uydurma ile", `Uzm. Klinik Psikolog ${GERCEK_KISI} ile`],
    ["Vet. Hek. Zırtapoz Uydurma ile Dr. Med. Zırtapoz Uydurma", `Vet. Hek. ${GERCEK_KISI} ile Dr. Med. ${GERCEK_KISI}`],
    ["Dr. Zırtapoz Ö. Uydurma ile", `Dr. ${GERCEK_KISI} ile`],
    ["DİŞ HEKİMİ ZIRTAPOZ UYDURMA ile", `DİŞ HEKİMİ ${GERCEK_KISI} ile`],
    ["DIS HEKIMI ZIRTAPOZ UYDURMA ile", `DIS HEKIMI ${GERCEK_KISI} ile`],
    ["DOKTOR ZIRTAPOZ UYDURMA ile", `DOKTOR ${GERCEK_KISI} ile`],
    ["Dr. Med. Dent. Zırtapoz Uydurma ile", `Dr. Med. Dent. ${GERCEK_KISI} ile`],
    ["Dr. Ece Su ile www.ecesu.com ve https://www.suece-ornek.com", `Dr. ${GERCEK_KISI} ile ${HESAP} ve ${HESAP}`],
    ["Dr. Zırtapoz Berber ile; ZIRTAPOZ BERBER’in berber salonu", `Dr. ${GERCEK_KISI} ile; ${GERCEK_KISI}’in berber salonu`],
    ["Dr. Zırtapoz Uydurma Klinik ile Dr. Zırtapoz Berber Salonu ve Dr. Klinik ile", `Dr. ${GERCEK_KISI} Klinik ile Dr. ${GERCEK_KISI} Berber Salonu ve Dr. Klinik ile`],
    ["kaya isimli kişi", `${GERCEK_KISI} isimli kişi`],
    ["firma uydurmasoy isimli kişi", `firma ${GERCEK_KISI} isimli kişi`],
    ["Dr. “Zırtapoz Uydurma” ile", `Dr. “${GERCEK_KISI}” ile`],
    ["Doktor Deniz Kaya ile Doktor Ali Can", `Doktor ${GERCEK_KISI} ile Doktor ${GERCEK_KISI}`],
    ["Dr. Zırtapoz Can Örnekad Deneme Uydurma ile", `Dr. ${GERCEK_KISI} ile`],
    ["Dr. ZIRTAPOZ CAN UYDURMA ile Dr. Zırtapoz ÖRNEKAD UYDURMA ile", `Dr. ${GERCEK_KISI} ile Dr. ${GERCEK_KISI} ile`],
    ["Dr. ZIRTAPOZ Ö. UYDURMA Yeni ürünü", `Dr. ${GERCEK_KISI} Yeni ürünü`],
    ["Dr. ZIRTAPOZ Uydurmasoy Yeni ürünü; Uydurmasoy’un", `Dr. ${GERCEK_KISI} Yeni ürünü; ${GERCEK_KISI}’un`],
    ["Dr. ZIRTAPOZ Ö. Uydurmasoy ile", `Dr. ${GERCEK_KISI} ile`],
    ["Zırtapoz Uydurmasoy adındaki kişi; Uydurmasoy’un", `${GERCEK_KISI} adındaki kişi; ${GERCEK_KISI}’un`],
    ["“Zırtapoz Uydurmasoy” isminde bir kadın", `“${GERCEK_KISI}” isminde bir kadın`],
    ["Zırtapoz Uydurmasoy isimli bir hekimin", `${GERCEK_KISI} isimli bir hekimin`],
    ["“zirtapoz1” adında bir Instagram hesabı", `“${HESAP}” adında bir Instagram hesabı`],
    ["Zırtapoz Uydurmasoy Hanım ile; Uydurmasoy’un", `${GERCEK_KISI} Hanım ile; ${GERCEK_KISI}’un`],
    ["ZIRTAPOZ UYDURMASOY BEY ve Zırtapoz Bey’in", `${GERCEK_KISI} BEY ve ${GERCEK_KISI} Bey’in`],
    ["Zırtapoz Uydurmasoy Hanımefendi ile Örnekad Beyefendi", `${GERCEK_KISI} Hanımefendi ile ${GERCEK_KISI} Beyefendi`],
    ["ZIRTAPOZ HANIM ile", `${GERCEK_KISI} HANIM ile`],
    ["Zırtapoz Deniz Hanım", `${GERCEK_KISI} Hanım`],
    ["DR. ZIRTAPOZ UYDURMASOY DENİZ ile", `DR. ${GERCEK_KISI} ile`],
    ["Zırtapoz Berber Hanım ile; Zırtapoz Berber’in", `${GERCEK_KISI} Hanım ile; ${GERCEK_KISI}’in`],
    ["Zırtapoz Müdür Bey ve müdür odası", `${GERCEK_KISI} Bey ve müdür odası`],
    ["Zırtapoz Hanımefendi Kendisi", `${GERCEK_KISI} Hanımefendi Kendisi`],
    ["Zırtapoz Uydurmasoy Hanım Çantası", `${GERCEK_KISI} Hanım Çantası`],
    ["Zırtapoz Bey\nKendisi", `${GERCEK_KISI} Bey\nKendisi`],
    ["Sayın Zırtapoz Uydurmasoy ile; Uydurmasoy’un", `Sayın ${GERCEK_KISI} ile; ${GERCEK_KISI}’un`],
    ["SAYIN ZIRTAPOZ UYDURMASOY ile", `SAYIN ${GERCEK_KISI} ile`],
    ["Sn. Uydurmasoy’a", `Sn. ${GERCEK_KISI}’a`],
    ["Sayın Vali Zırtapoz Uydurmasoy, Sayın Örnekil Valisi Örnekad Deneme’ye", `Sayın Vali ${GERCEK_KISI}, Sayın Örnekil Valisi ${GERCEK_KISI}’ye`],
    ["Sayın Zırtapoz Uydurmasoy Başkanımıza", `Sayın ${GERCEK_KISI} Başkanımıza`],
    ["Sayın Zırtapoz Başkan ile", `Sayın ${GERCEK_KISI} Başkan ile`],
    ["Sayın Valide Uydurmasoy’a", `Sayın ${GERCEK_KISI}’a`],
    ["Sayın Hakime Uydurmasoy’a", `Sayın ${GERCEK_KISI}’a`],
    ["Sayın Zırtapoz Uydurmasoy Kurula başvurdu", `Sayın ${GERCEK_KISI} Kurula başvurdu`],
    ["Sayın Zırtapoz Hakim Uydurmasoy ile", `Sayın ${GERCEK_KISI} Hakim ${GERCEK_KISI} ile`],
    ["Sayın Zırtapoz ile hasta yakını", `Sayın ${GERCEK_KISI} ile hasta yakını`],
    ["konuşan Sayın Zırtapoz ve Genel Müdür", `konuşan Sayın ${GERCEK_KISI} ve Genel Müdür`],
    ["Sayın Örnekad Zırtapoz Müdürü Uydurmasoy ile", `Sayın ${GERCEK_KISI} Müdürü ${GERCEK_KISI} ile`],
    ["Sayın Temiz’e", `Sayın ${GERCEK_KISI}’e`],
    ["Dr. Zırtapoz Sayın ile; Sayın’ın", `Dr. ${GERCEK_KISI} ile; ${GERCEK_KISI}’ın`],
    ["Zırtapoz Sayın Hanım ile", `${GERCEK_KISI} Hanım ile`],
    ["Örnekad Sayın Vali Örnek Müdürü Zırtapoz Uydurmasoy isimli oyuncu", `Örnekad Sayın Vali ${GERCEK_KISI} isimli oyuncu`],
    ["Sayın Zırtapoz Uzman ile", `Sayın ${GERCEK_KISI} ile`],
    ["sayın Uydurmasoy’a", `sayın ${GERCEK_KISI}’a`],
    ["SN.UYDURMASOY ile", `SN.${GERCEK_KISI} ile`],
    ["Sayın Deniz; deniz manzarası", `Sayın ${GERCEK_KISI}; deniz manzarası`],
    ["Deniz Hanım; deniz manzarası", `${GERCEK_KISI} Hanım; deniz manzarası`],
    ["ZIRTAPOZ BEYEFENDİ ile", `${GERCEK_KISI} BEYEFENDİ ile`],
    ["Zırtapoz Bey İstanbul’da", `${GERCEK_KISI} Bey İstanbul’da`],
    ["Dr. Su Ay ile www.asuayna.com", `Dr. ${GERCEK_KISI} ile www.asuayna.com`],
    ["Sayın Dr. Zırtapoz Uydurmasoy, Sayın Örnekad Bey", `Sayın Dr. ${GERCEK_KISI}, Sayın ${GERCEK_KISI} Bey`],
    ["Sayın Deniz Kaya; deniz manzarası", `Sayın ${GERCEK_KISI}; deniz manzarası`],
    ["Zırtapoz Hanım Instagram hesabında", `${GERCEK_KISI} Hanım Instagram hesabında`],
    ["Instagram Zırtapoz Hanım’ın", `Instagram ${GERCEK_KISI} Hanım’ın`],
  ])("%s", (govde, beklenen) => {
    expect(tek({ govde }).govde).toContain(`Tespitler: ${beklenen}`);
  });

  test("makam, kurum, görev ve hitabın genel kullanımı kişi sayılmaz", () => {
    const govde =
      "Sayın Örnekil Valimize, Sayın Örnekil Valiliği’ne, Sayın Örnekil Büyükşehir Belediye Başkanı, Sayın Başkan, Sayın Vali Yardımcısı, Sayın Örnek Deneme Kurulu. Sayın Rekabet Kurumu.\nSayın Tüketici Hakem Heyeti. Sayın Rekabet Kurumu. Kurul, Sayın Örnekil Valiliği. İl Müdürlüğü, Sayın Örnek Deneme San. Tic. Ltd. Şti. Müdürlüğü, Sayın Örnek Deneme A.Ş. Genel Müdürlüğü, Sayın Örnek Üniv. Rektörlüğü, Sayın Örnek Ltd. Şti. Müdürlüğü, Sayın Örnek Deneme Tic. AŞ. Koll. Kom. Müh. İnş. Paz. İth. İhr. Müdürlüğü, Sayın Örnekil Valisi. Sayın Örnek Deneme Kurulu, Sayın Örnek Deneme Kuruluna, Sayın Firma, Sayın Örnekil İl Müdürlüğü, Sayın Örnekil İl Müdürü, Sayın Örnekil İlçe Müdürü, Sayın Asliye Ticaret Mahkemesi, Sayın Örnekil Mahkemesi, Sayın Cumhurbaşkanı, Sayın Bakan, " +
      "Sayın Reklam Kurulu, Sayın Müşterimiz, Sayın Tüketici, Sayın Yetkili, Sayın İlgili, Sayın Hanımefendi, Sayın Beyefendi, Sayın Örnek Gıda, Sayın Örnek Gıda A.Ş., Sayın Deneme Tekstil Ltd. Şti., Sayın Deneme Tekstil A.Ş.’ye, Sayın Deneme Gıda ve Tekstil A.Ş., belediyen Zırtapoz Lezzet, Müdür Bey ile Doktor Hanım, Başkan Bey, müdür odası";
    expect(tek({ govde }).govde).toContain(`Tespitler: ${govde}\n`);
  });

  test("hitabın önündeki olağan sözcük, önünde ad varsa soyadıdır", () => {
    const ortak = { govde: "kestane aromalı krem" };
    expect(oku([{ govde: "Zırtapoz Kestane Hanım ile kestane" }, ortak, ortak])[0]!.govde).toContain(`Tespitler: ${GERCEK_KISI} Hanım ile kestane`);
  });

  test("adın yerine geçmeyen `Bey`, `Hanım`, `adında` kullanımları kalır", () => {
    const govde = "Zırtapoz Beyaz, Örnek Hanımeli, Deneme Hanım Çantası, Deneme Bey Çiftliği’nde, Örnek Bey’in, Reklam Bey, Bu Hanım ve Bu ürün, Bir Bey, Her Bey, “Örnek Krem” adındaki ürün, Örnek Lezzet adında bir ürün, Güvenle Hanım, Sayın Güvenle, Sayın Güvenle Kullanılan";
    const ortak = { govde: "güvenle kullanılan" };
    expect(oku([{ govde }, ortak, ortak])[0]!.govde).toContain(`Tespitler: ${govde}`);
  });

  // Ardından ne gelirse gelsin rol kişidir: `isimli hasta bezi` ile `isimli hasta bezi açtı` ayrılamaz.
  test.each([
    "isimli kadın hakkında", "adlı kadının", "adlı çocuğun", "isimli çocuk ile", "isimli erkek tarafından", "isimli erkeğe", "isimli genç kadına", "isimli kadın", "isimli kadın, ürünü", "isimli müşterinin", "isimli ünlü hakkında", "isimli ünlü, bir",
    "isimli oyuncu önerdi", "isimli kadın tanıttı", "isimli kadın yaptığı", "isimli kadın ürünü tanıtıyor", "isimli öğrenci aynı ürünü", "isimli öğrenci iki ürünü", "isimli tüketici kendi hesabında", "isimli kadın hesabında", "isimli oyuncu aracılığıyla",
    "isimli kadın sayesinde", "isimli hasta yorumunda", "isimli kadın bu ürünü", "isimli oyuncu Örnekli Bal", "isimli danışan gibi",
    "isimli erkek kişi", "isimli kadın kullanıcı", "isimli kadın oyuncu", "isimli öğrenci velisinin", "isimli hasta yakını", "isimli oyuncu ailesiyle", "isimli kadın eski eşi", "isimli kadın çocuğu ile", "isimli müşteri şikayeti", "isimli kadın parfümü övüyor", "isimli kadın markası adına", "isimli oyuncu koltuğu tanıttı", "isimli ünlü marka yüzü", "isimli oyuncu kendisini", "isimli oyuncu eşiyle", "isimli müdür yardımcısı", "isimli tüketici kredisi", "isimli hasta bezi", "isimli öğrenci bursu", "isimli oyuncu seti", "isimli müşteri programı", "isimli kuaför makası", "isimli yetkili servis",
    "isimli oyuncu saat 20.00’de", "isimli hasta set hâlinde", "isimli müşteri kart ile", "isimli müdür kredi verdi", "isimli yetkili servis verdi", "isimli müşteri hizmetini övdü", "isimli oyuncu koltuk aldı", "isimli kuaför salonda",
    "isimli kadın krem kullandığı", "isimli çocuk kitap okuduğu", "isimli kadın saatini gösterdi", "isimli çocuk giyimden", "isimli aile hekimi", "isimli müşteri temsilcisi", "isimli kadınlar için ürün", "isimli kadının parfümü", "isimli müşteri hizmetten",
  ])("%s → kişi", (ard) => {
    expect(tek({ govde: `“Zırtapoz Uydurmasoy” ${ard}` }).govde).toContain(`Tespitler: “${GERCEK_KISI}” ${ard}\n`);
  });

  test.each(["kadın parfümü", "kadın parfümüyle", "çocuk bezi", "çocuk giyim", "erkek spor ayakkabısı", "hasta bezi", "oyuncu koltuğuna", "müşteri hizmetleri", "kuaför salonu", "yetkili servis", "ünlü marka", "ünlü markanın"])("isimli %s: ürün adı da maskelenir; bilinen bedel", (ard) => {
    expect(tek({ govde: `“Uydurma Zırtapoz” isimli ${ard}; Uydurma Zırtapoz` }).govde).toContain(`Tespitler: “${GERCEK_KISI}” isimli ${ard}; ${GERCEK_KISI}\n`);
  });

  test.each(["hastane", "hastanede", "kadınlık", "oyunculuk kursu", "ürün"])("isimli %s → rol değil", (ard) => {
    const govde = `“Uydurma Zırtapoz” isimli ${ard}; Uydurma Zırtapoz`;
    expect(tek({ govde }).govde).toContain(`Tespitler: ${govde}\n`);
  });

  test("çoğul rol birden çok adın ardındaysa kişidir", () => {
    expect(tek({ govde: "“Zırtapoz” ve “Örnekad” isimli oyuncuların" }).govde).toContain(`Tespitler: “${GERCEK_KISI}” ve “${GERCEK_KISI}” isimli oyuncuların`);
  });

  test.each([
    ["Dr. Deniz Kaya önerdi; Deniz Kaya’nın sözü, DENİZ KAYA", `Dr. ${GERCEK_KISI} önerdi; ${GERCEK_KISI}’nın sözü, ${GERCEK_KISI}`],
    ["Ali Demir isimli kişi anlatıyor; Ali Demir ile ali demir", `${GERCEK_KISI} isimli kişi anlatıyor; ${GERCEK_KISI} ile ${GERCEK_KISI}`],
    ["Dr. Deniz Kaya önerdi; Kaya’ya göre deniz suyu", `Dr. ${GERCEK_KISI} önerdi; ${GERCEK_KISI}’ya göre deniz suyu`],
  ])("sıradan sözcüklerden oluşan ad: %s", (govde, beklenen) => {
    expect(tek({ govde }).govde).toContain(`Tespitler: ${beklenen}`);
  });

  test("sıradan sözcüklerden oluşan ad harf harf açık yazılmışsa gövde verilmez", () => {
    expect(tek({ govde: "Dr. Deniz Kaya önerdi; D E N İ Z  K A Y A" }).govde).toBe(VERILMEDI);
  });

  test("taraf `isimli şahıs` diye ya da unvanıyla anılıyorsa maskesi yine [taraf]; başkası [gerçek kişi]", () => {
    const { govde } = tek({ taraf: "Örnekad UYDURMASOY", govde: "Örnekad UYDURMASOY isimli şahsa ait hesapta Dr. Uydurmasoy ile Dr. Zırtapoz Deneme" });
    expect(govde).toContain(`Tespitler: ${TARAF} isimli şahsa ait hesapta Dr. ${TARAF} ile Dr. ${GERCEK_KISI}`);
  });

  test("satır sonundaki ad alt satırın etiketine taşmaz", () => {
    const { govde } = tek({ govde: "Yapılan incelemede Dr. Zırtapoz Uydurma" });
    expect(govde).toContain(`Dr. ${GERCEK_KISI}\nDeğerlendirme/Karar: Buna göre`);
  });

  test("unvansız ve kişi olmayan kullanımlar kalır", () => {
    const govde = "Örnek Med. Cihaz Ltd. ve Deneme Dent. Ürün, “Örnek” isimli kişisel bakım ürünü, “Örnek” isimli hastalık, “Deneme” isimli hastanede, Av Tüfeği, Dr. Sağlık Merkezi, uzman hekim görüşü, Avukat Zırtapoz, Deneme Klinik Örnek Lezzet";
    expect(tek({ govde }).govde).toContain(`Tespitler: ${govde}`);
  });

  test("açık yazılmış unvanın ardında bültenin olağan sözcükleri ad sayılmaz", () => {
    const ortak = { govde: "doktor kontrolünde güvenle kullanılan krem" };
    const govde = "Doktor Kontrolünde Güvenle, DOKTOR ONAYLI KREM ve DOKTOR KONTROLÜNDE GÜVENLE";
    expect(oku([{ govde }, ortak, ortak])[0]!.govde).toContain(`Tespitler: ${govde}`);
  });

  test("`isimli`nin önündeki olağan sözcük ada katılmaz, tek başına hesap adı da sayılmaz", () => {
    const ortak = { govde: "ürünü tanıtan diğer hesap" };
    const cikan = oku([{ govde: "ürünü tanıtan uydurmasoy isimli kişi, diğer isimli hesap" }, ortak, ortak])[0]!.govde;
    expect(cikan).toContain(`Tespitler: ürünü tanıtan ${GERCEK_KISI} isimli kişi, diğer isimli hesap`);
  });

  test("bütünü büyük harfli ad, bültenin olağan sözcüğünde biter", () => {
    const ortak = { govde: "güvenle kullanılan krem" };
    expect(oku([{ govde: "DR. ZIRTAPOZ UYDURMA KREM KAMPANYASI" }, ortak, ortak])[0]!.govde).toContain(`Tespitler: DR. ${GERCEK_KISI} KREM KAMPANYASI`);
  });

  test("bültende olağan sözcük olarak da geçen soyadı açıkta kalmaz", () => {
    const ortak = { govde: "kestane aromalı krem" };
    for (const [govde, beklenen] of [["DR. ZIRTAPOZ KESTANE ile", `DR. ${GERCEK_KISI} ile`], ["DR. Z. Ö. KESTANE ile", `DR. ${GERCEK_KISI} ile`], ["konuşan ZIRTAPOZ KESTANE ile", `konuşan ${GERCEK_KISI} ile`]] as const) {
      expect(oku([{ govde }, ortak, ortak])[0]!.govde, govde).toContain(`Tespitler: ${beklenen}`);
    }
  });

  test("hesap adı kişi adı biçimindeyse sözcükleri de aranır; şirketin unvanındaki sözcük aranmaz", () => {
    const { govde } = tek({ govde: "“Zırtapoz Uydurmasoy” isimli Instagram hesabında Uydurmasoy’un ve Zırtapoz Uydurmasoy’un tanıtımı" });
    expect(govde).toContain(`Tespitler: “${HESAP}” isimli Instagram hesabında ${GERCEK_KISI}’un ve ${GERCEK_KISI}’un tanıtımı`);
    const sirket = tek({ govde: "“Örnek Lezzet” isimli Instagram hesabında ve “Zırtapoz Moda” isimli Instagram hesabında Zırtapoz’un" });
    expect(sirket.baslik).toBe("2026/1001 · Örnek Gıda A.Ş. · İnternet sitesindeki tanıtımlar");
    expect(sirket.govde).toContain("Zırtapoz’un");
    expect(tek({ govde: "“zerdali dünyam” isimli Instagram hesabında zerdali aromalı" }).govde).toContain(`“${HESAP}” isimli Instagram hesabında zerdali aromalı`);
    const ortak = { govde: "zerdali aromalı krem" };
    expect(oku([{ govde: "“Zerdali Krem” isimli Instagram hesabında Zerdali aromalı" }, ortak, ortak])[0]!.govde).toContain("hesabında Zerdali aromalı");
  });

  test("işletmesi kişi sayılan kararda işletme ve satıcı adı da maskelenir", () => {
    const govde = "“Zırtapoz Güzellik” isimli işletmeye ait; “Deneme” isimli satıcı; Zırtapoz’da";
    expect(tek({ taraf: "Örnekad UYDURMASOY", govde }).govde).toContain(`“${GERCEK_KISI}” isimli işletmeye ait; “${GERCEK_KISI}” isimli satıcı; ${GERCEK_KISI}’da`);
    expect(tek({ govde }).govde).toContain(govde);
  });
});

/**
 * Gerileme ızgarası. Buradaki her adı `3698111a` bütünüyle gizliyordu; makam, kurum ve ürün sözcüklerini ekleyen sonraki kurallar 386'sını açmıştı. Yeni bir sözcük listesi eskiden gizli olan adı açamaz:
 * bu sınama düşerse beklentiyi değil kuralı düzelt. `IKI_KISI` o uçta açıktı: yalın hâli zaten i/u ile biten makam (`Vali`) iyelikli sanılıp önündeki ad atlanıyordu.
 */
test("önceki uçta gizli olan ad gizli kalır", () => {
  const ADLAR = ["Zırtapoz Uydurmasoy", "Zırtapoz UYDURMASOY", "Zırtapoz Hakim Uydurmasoy", "Valide Uydurmasoy", "Muhtar Uydurmasoy", "Zırtapoz Elçi", "Zırtapoz Sayın", "Zırtapoz İlgili", "Zırtapoz Genel", "Zırtapoz Bey", "Zırtapoz Kestane"];
  const ONCE = ["konuşan ", "konuşan Örnek Otel Müdürü ", "belirten Sayın ", "Dr. "];
  const SONRA = [" ile", ", ürünü", " Kurula başvurdu", " kurula başvurdu", " belediye binasında", " Cumhuriyet Savcılığına", " Yeni ürünü", " ve firma Kurulu", " kadın Örnek Lezzet"];
  const ROLLER = ["oyuncu saat 20.00’de", "hasta set hâlinde", "müşteri kart ile", "müdür kredi verdi", "yetkili servis verdi", "hasta kremi övdü", "öğrenci bursu aldı", "tüketici kredisi ile", "hoca kitabını imzaladı", "danışan bakımında", "kişi kredi", "hekim kremi övdü"];
  const IKI_KISI = ["Kurucu", "Vali", "Elçi", "Savcı", "Yardımcı", "Temsilci", "Sözcü", "Sorumlu", "Yetkili", "Müdür", "Başkan", "Kurucunun", "Temsilciyi"].flatMap((makam) =>
    [["konuşan ", " ile"], ["Sayın ", " isimli kişi"], ["Sayın ", " ile"]].flatMap(([o, s]) => [[o!, "Zırtapoz Uydurmasoy", ` ${makam} Örnekad Deneme${s}`] as const, [`${o}Örnekad Deneme ${makam} `, "Zırtapoz Uydurmasoy", s!] as const]),
  );
  const yazimlar = [...ADLAR.flatMap((ad) => [...ONCE.flatMap((o) => SONRA.map((s) => [o, ad, s] as const)), ...ROLLER.map((r) => ["“", ad, `” isimli ${r}`] as const)]), ...IKI_KISI];
  const kestane = { govde: "kestane aromalı krem" }; // `kestane` olağan sözcük olsun
  const bolumler = oku([...yazimlar.map(([o, ad, s]) => ({ govde: o + ad + s })), kestane, kestane]);
  const say = (metin: string, sozcuk: string): number => metin.split(new RegExp(`(?<!\\p{L})${sozcuk}(?!\\p{L})`, "u")).length - 1;
  const acik = yazimlar.filter(([o, ad, s], i) => {
    const satir = /^Tespitler: (.*)$/m.exec(bolumler[i]!.govde)![1]!;
    return ad.split(" ").some((w) => say(satir, w) > say(o + s, w));
  });
  expect(acik.map((y) => y.join(""))).toEqual([]);
});

describe("konuşan kişi", () => {
  test("görevin ardındaki kişi kararın tarafıysa kurumun adı kalır", () => {
    expect(tek({ taraf: "Zırtapoz Uydurmasoy", govde: "konuşan Örnek Deneme Müdürü Zırtapoz Uydurmasoy ile" }).govde).toContain(`Tespitler: konuşan Örnek Deneme Müdürü ${TARAF} ile`);
  });

  test.each([
    ["açılış töreninde konuşan Zırtapoz Uydurmasoy \"güzel\" dedi; Uydurmasoy’un", `açılış töreninde konuşan ${GERCEK_KISI} "güzel" dedi; ${GERCEK_KISI}’un`],
    ["ifade eden Zırtapoz UYDURMASOY, bir", `ifade eden ${GERCEK_KISI}, bir`],
    ["belirten Zırtapoz Can Uydurmasoy’a", `belirten ${GERCEK_KISI}’a`],
    ["konuşan Zırtapoz Uydurmasoy ürünü tanıtan firma sahibi Örnek Lezzet", `konuşan ${GERCEK_KISI} ürünü tanıtan firma sahibi Örnek Lezzet`],
    ["konuşan Zırtapoz Uydurmasoy, Genel Müdürü Örnek Lezzet", `konuşan ${GERCEK_KISI}, Genel Müdürü Örnek Lezzet`],
    ["konuşan firma genel müdürü Zırtapoz Uydurmasoy ve", `konuşan firma genel müdürü ${GERCEK_KISI} ve`],
    ["konuşan ZIRTAPOZ Uydurmasoy ile; Uydurmasoy’un", `konuşan ${GERCEK_KISI} ile; ${GERCEK_KISI}’un`],
    ["anlatan genç kadın Zırtapoz Uydurmasoy ile", `anlatan genç kadın ${GERCEK_KISI} ile`],
    ["söyleyen “Zırtapoz Uydurmasoy”", `söyleyen “${GERCEK_KISI}”`],
    ["konuşan Zırtapoz Berber ile; Zırtapoz Berber’in", `konuşan ${GERCEK_KISI} ile; ${GERCEK_KISI}’in`],
    ["konuşan Zırtapoz Berber", `konuşan ${GERCEK_KISI}\nDeğerlendirme/Karar: `],
    ["konuşan Zırtapoz Uydurmasoy, Örnek Gıda A.Ş. adına", `konuşan ${GERCEK_KISI}, Örnek Gıda A.Ş. adına`],
    ["konuşan Zırtapoz Uydurmasoy ve firma sahibi Örnek Lezzet", `konuşan ${GERCEK_KISI} ve firma sahibi ${GERCEK_KISI}`],
    ["konuşan Zırtapoz Uydurmasoy ile Genel Müdür Örnek Lezzet", `konuşan ${GERCEK_KISI} ile Genel Müdür ${GERCEK_KISI}`],
    ["konuşan Zırtapoz Uydurmasoy Genel Müdür olarak", `konuşan ${GERCEK_KISI} Genel Müdür olarak`],
    ["konuşan Vali Yardımcısı Zırtapoz Uydurmasoy ile Vali", `konuşan Vali Yardımcısı ${GERCEK_KISI} ile Vali`],
    ["konuşan Zırtapoz Hakim ile", `konuşan ${GERCEK_KISI} ile`],
    ["konuşan uzman Zırtapoz Hakim Uydurmasoy ile", `konuşan uzman ${GERCEK_KISI} ile`],
    ["konuşan genel müdür Zırtapoz Hakim Uydurmasoy ile", `konuşan genel müdür ${GERCEK_KISI} ile`],
    ["konuşan Uzman Hakim ile", `konuşan ${GERCEK_KISI} ile`],
    ["konuşan Zırtapoz Uydurmasoy Başkanı Kurulu topladı", `konuşan ${GERCEK_KISI} Başkanı Kurulu topladı`],
    ["konuşan SAYIN ZIRTAPOZ Uydurmasoy ile", `konuşan SAYIN ${GERCEK_KISI} ile`],
    ["konuşan “Zırtapoz” ürünü", "konuşan “Zırtapoz” ürünü"],
    ["konuşan Zırtapoz Başkan ile", `konuşan ${GERCEK_KISI} Başkan ile`],
    ["konuşan Genel Müdür Hakim Uydurmasoy ile", `konuşan Genel Müdür ${GERCEK_KISI} ile`],
    ["konuşan Zırtapoz Uydurmasoy Kurula başvurdu", `konuşan ${GERCEK_KISI} başvurdu`],
    ["konuşan Deniz Kaya kurula başvurdu", `konuşan ${GERCEK_KISI} kurula başvurdu`],
    ["konuşan Zırtapoz Uydurmasoy Müdür Yeni ürünü", `konuşan ${GERCEK_KISI} Müdür Yeni ürünü`],
    ["konuşan Zırtapoz Uydurmasoy Genel Müdür Örnekad Deneme ile", `konuşan ${GERCEK_KISI} Genel Müdür ${GERCEK_KISI} ile`],
    ["konuşan Örnek Deneme Vakfı Başkanı Zırtapoz Uydurmasoy ile", `konuşan Örnek Deneme Vakfı Başkanı ${GERCEK_KISI} ile`],
    ["konuşan Zırtapoz Sayın ile", `konuşan ${GERCEK_KISI} ile`],
    ["konuşan Örnek Otel Müdürü Zırtapoz Sayın Kurula", `konuşan Örnek Otel Müdürü ${GERCEK_KISI}`],
    ["konuşan Sayın Zırtapoz Uydurmasoy; Sayın Vali", `konuşan Sayın ${GERCEK_KISI}; Sayın Vali`],
    ["konuşan Zırtapoz Konuşan Uydurmasoy Örnekad ile", `${GERCEK_KISI} ${GERCEK_KISI} ile`],
    // İki kişi: ikinci işaret ilk adın içinde kalsa da, aradaki cümle bitse de ikisi de gizlenir.
    ["konuşan Zırtapoz Örnekad Uydurmasoy\nKonuşan Deneme Mırgıl ile", `${GERCEK_KISI} ${GERCEK_KISI}${GERCEK_KISI} ile`],
    ["konuşan Zırtapoz Uydurmasoy\nKonuşan Deneme Örnekad Mırgıl ile", `${GERCEK_KISI} ${GERCEK_KISI}${GERCEK_KISI} ile`],
    ["konuşan Zırtapoz Örnekad Uydurmasoy\nSayın Deneme Mırgıl ile", `konuşan ${GERCEK_KISI}${GERCEK_KISI} ile`],
    ["konuşan Zırtapoz Uydurmasoy. Firma Müdürü Deneme Mırgıl ile", `konuşan ${GERCEK_KISI}. Firma Müdürü ${GERCEK_KISI} ile`],
    ["Sayın Zırtapoz Uydurmasoy. Örnek Deneme Kurulu", `Sayın ${GERCEK_KISI}. Örnek Deneme Kurulu`],
    ["Sayın Zırtapoz Öz. Örnek Deneme Kurulu", `Sayın ${GERCEK_KISI}. Örnek Deneme Kurulu`],
    ["Sayın Zırtapoz Koç. Örnek Deneme Kurulu", `Sayın ${GERCEK_KISI}. Örnek Deneme Kurulu`],
    ["Sayın Zırtapoz Berber. Örnek Deneme Kurulu", `Sayın ${GERCEK_KISI}. Örnek Deneme Kurulu`],
    ["konuşan Zırtapoz Koç. Firma Müdürü Deneme Mırgıl ile", `konuşan ${GERCEK_KISI}. Firma Müdürü ${GERCEK_KISI} ile`],
    ["konuşan Zırtapoz Öz Başkanı. Genel Müdürü Deneme Mırgıl ile", `konuşan ${GERCEK_KISI} Başkanı. Genel Müdürü ${GERCEK_KISI} ile`],
    ["konuşan Örnek Lezzet San. Müdürü Deneme Mırgıl ile", `konuşan Örnek Lezzet San. Müdürü ${GERCEK_KISI} ile`],
    // Cümle makamla bitiyorsa önündeki kişidir; kurumla bitiyorsa (`Sayın Rekabet Kurumu. Kurul`) kurumun adıdır.
    ["Sayın Zırtapoz Uydurmasoy Müdürü. Kurulu kararı", `Sayın ${GERCEK_KISI} Müdürü. Kurulu kararı`],
    ["Sayın Zırtapoz Başkanı. Kurul kararı", `Sayın ${GERCEK_KISI} Başkanı. Kurul kararı`],
    // İyeliksiz kurum sözcüğü soyadı da olabilir.
    ["Sayın Zırtapoz Kurum. Kurul kararı", `Sayın ${GERCEK_KISI} Kurum. Kurul kararı`],
    ["Sayın Zırtapoz Örnekad Kurultay. Kurulu kararı", `Sayın ${GERCEK_KISI} Kurultay. Kurulu kararı`],
    ["Sayın Zırtapoz Genel. Örnek Deneme Kurulu", `Sayın ${GERCEK_KISI} Genel. Örnek Deneme Kurulu`],
    ["Sayın Zırtapoz Kurum. Toplantıda karar", `Sayın ${GERCEK_KISI} Kurum. `],
    ["konuşan Sayın Zırtapoz Genel. Genel Müdürü Deneme Mırgıl ile", `konuşan Sayın ${GERCEK_KISI} Genel. Genel Müdürü ${GERCEK_KISI} ile`],
    ["konuşan Sayın Zırtapoz Berber Başkanlığında", `konuşan Sayın ${GERCEK_KISI} Berber Başkanlığında`],
    ["konuşan Sayın Zırtapoz Sayın ile", `konuşan ${GERCEK_KISI} ${GERCEK_KISI} ile`],
    ["konuşan Genel Müdür Sayın Başkan Zırtapoz Uydurmasoy", `konuşan Genel Müdür Sayın Başkan ${GERCEK_KISI}`],
    ["dile getiren Deniz Kaya; Kaya’nın", `dile getiren ${GERCEK_KISI}; ${GERCEK_KISI}’nın`],
    ["konuşan Örnek Otel Genel Müdürü Zırtapoz Uydurmasoy ve", `konuşan Örnek Otel Genel Müdürü ${GERCEK_KISI} ve`],
    ["konuşan Örnek Otel’in Yönetim Kurulu Başkan Yardımcısı Zırtapoz Uydurmasoy ve", `konuşan Örnek Otel’in Yönetim Kurulu Başkan Yardımcısı ${GERCEK_KISI} ve`],
    ["anlatan firma sahibi ve ünlü şarkıcı Zırtapoz Uydurmasoy, bir", `anlatan firma sahibi ve ünlü şarkıcı ${GERCEK_KISI}, bir`],
  ])("%s", (govde, beklenen) => {
    expect(tek({ govde }).govde).toContain(`Tespitler: ${beklenen}`);
  });

  test("adı tarafın adıyla ortaksa maskesi [taraf]dır", () => {
    expect(tek({ taraf: "Örnekad UYDURMASOY", govde: "konuşan Zırtapoz Uydurmasoy ile" }).govde).toContain(`Tespitler: konuşan ${TARAF} ile`);
  });

  test("başlıktaki konudan da kalkar", () => {
    const { baslik } = tek({ konu: "“Zırtapoz Uydurmasoy Örnek Oteli'ni hizmete açtı”", govde: "törende konuşan Zırtapoz Uydurmasoy" });
    expect(baslik).toBe(`2026/1001 · Örnek Gıda A.Ş. · “${GERCEK_KISI} Örnek Oteli'ni hizmete açtı”`);
  });

  test("şirket, kurum, tek sözcük ve görev adı kişi sayılmaz", () => {
    const govde =
      "belirten Örnek Gıda ile belirten Örnek Gıda A.Ş. ve belirten Örnek Zırtapoz Gıda A.Ş. ile açıklayan Türk Deneme Derneği; belirten Reklam Kurulu, söyleyen Zırtapoz ve konuşan Genel Müdür, belirten ürünün Örnek Lezzet Serisi";
    expect(tek({ govde }).govde).toContain(`Tespitler: ${govde}`);
  });
});

describe("gizlenen taraf öbür kararlarda da aranır", () => {
  const KISI = { taraf: "Zırtapoz Can UYDURMASOY", govde: "örtülü reklam" };

  test.each([
    ["Zırtapoz Can Uydurmasoy’un", `${GERCEK_KISI}’un`],
    ["ZIRTAPOZ UYDURMASOY ile Uydurmasoy", `${GERCEK_KISI} ile ${GERCEK_KISI}`],
    ["Zırtapoz\nUydurmasoyun", GERCEK_KISI],
    ["uydurmasoy zırtapoz ile", `${GERCEK_KISI} ile`],
    ["zirtapozuydurmasoy imzalı", `${GERCEK_KISI} imzalı`],
  ])("%s", (yazim, beklenen) => {
    for (const sira of [0, 1]) {
      const komsu: Karar = { govde: `${yazim} paylaşımı`, konu: "Bir gönderi" };
      const cikan = oku(sira === 0 ? [komsu, KISI] : [KISI, komsu])[sira]!;
      expect(cikan.govde).toContain(`Tespitler: ${beklenen} paylaşımı`);
      expect(cikan.baslik).toBe(`2026/100${sira + 1} · Örnek Gıda A.Ş. · Bir gönderi`);
    }
  });

  test("bitişik yazımının maskesi de [gerçek kişi]dir", () => {
    expect(oku([{ taraf: "Ali CAN" }, { govde: "Ali Can ile alicanshop" }])[1]!.govde).toContain(`Tespitler: ${GERCEK_KISI} ile ${GERCEK_KISI}\n`);
  });

  test("iş kolu sözcüğü olan soyadıyla", () => {
    expect(oku([{ taraf: "Zırtapoz Berber" }, { govde: "Zırtapoz Berber’in berber koltuğu" }])[1]!.govde).toContain(`Tespitler: ${GERCEK_KISI}’in berber koltuğu`);
  });

  test("hesap adı da aranır", () => {
    expect(oku([{ taraf: "@uydurmahesap" }, { govde: "uydurmahesap imzalı" }])[1]!.govde).toContain(`Tespitler: ${HESAP} imzalı`);
  });

  test("adın tek sözcüğü, aralarında söz bulunan adlar ve görünen şirketin adı aranmaz", () => {
    const govde = "Uydurmasoy ürünü, Zırtapoz ile Uydurmasoy; Deneme Lezzet ürünü ve zırtapozlar";
    expect(oku([KISI, { taraf: "Deneme Lezzet Gıda A.Ş." }, { govde }])[2]!.govde).toContain(`Tespitler: ${govde}`);
  });

  test("sıradan sözcüklerden oluşan ad yalnız büyük harfle yazılmışsa sayılır; bitişik yazımı olağan sözcükse sayılmaz", () => {
    const govde = "deniz kaya manzarası, her şey dahil, herşey ve Her şey";
    const ortak = { govde: "herşey hazır" };
    const cikan = oku([{ taraf: "Deniz KAYA" }, { taraf: "Her Şey Butik" }, ortak, ortak, { govde }, { govde: "Deniz Kaya’nın" }]);
    expect(cikan[4]!.govde).toContain(`Tespitler: ${govde}`);
    expect(cikan[5]!.govde).toContain(`Tespitler: ${GERCEK_KISI}’nın`);
  });
});

describe("hukuki içerik kalır", () => {
  test("madde, yaptırım, tarih, tutar ve ürün adı değişmez", () => {
    const govde =
      "01.10.2026 tarihinde “Örnek Krem 50 ml” isimli ürünün 1.299,90 TL’ye satıldığı, Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği’nin 7/1-a, 7/5-e, 9/1 inci maddeleri ile\n- 6502 sayılı Tüketicinin Korunması Hakkında Kanun’un 61 inci maddesi, hükümlerine aykırı olduğuna,";
    for (const taraf of ["Örnek Gıda A.Ş.", "Örnekad UYDURMASOY"]) {
      const { govde: cikan } = tek({ taraf, govde });
      expect(cikan).toContain(govde);
      expect(cikan).toContain(KAPANIS_CUMLESI);
    }
  });
});

test("sinir_yoksa_metin_donmez", () => {
  for (const metin of ["", basi("374"), `${basi("374")}Kurul bu toplantıda karar almamıştır.`]) {
    const e = hata(() => reklamBulteni(metin, { sayi: "374", eksik: false }));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma_kaymasi", "karar_siniri_yok"]);
  }
});

describe("tarafi_okunamayan_bolum_verilmez", () => {
  const OKUNAMADI = { baslik: "2026/1001 · tarafı okunamadı", govde: VERILMEDI };

  test("etiket yoksa ya da boşsa", () => {
    expect(oku([{ taraf: null, govde: "Örnekad UYDURMASOY’a ait" }, {}])[0]).toEqual(OKUNAMADI);
    expect(oku([{ taraf: "" }])[0]).toEqual(OKUNAMADI);
  });

  test("taraf bir cümle kadar uzunsa", () => {
    expect(oku([{ taraf: "çok uzun ".repeat(60) }])[0]).toEqual(OKUNAMADI);
  });

  test("tarafın ardında hiçbir etiket yoksa", () => {
    expect(bultenBolumleri(reklamBulteni("Dosya No: 2026/1001\nŞikayet Edilen: Örnek Gıda A.Ş.\nÖrnekad UYDURMASOY tarafından", { sayi: null, eksik: false }))).toEqual([OKUNAMADI]);
  });

  test("sınırı tanınmayan ikinci karar öncekinin gövdesine sızmaz", () => {
    const metin = bulten([{}, { taraf: "Örnekad UYDURMASOY" }, {}]).replace("Dosya No: 2026/1002", "Dosya Nu. 2026/1002");
    const cikan = reklamBulteni(metin, { sayi: null, eksik: false });
    expect(bultenBolumleri(cikan)[0]).toEqual(OKUNAMADI);
    expect(cikan).not.toMatch(/uydurmasoy/iu);
  });

  test.each([
    ["DOSYA NO: 2026/1002", "Şikayet Olunan"],
    ["Dosya No 2026/1002", "Şikayet Olunan"],
    ["2- Dosya No: 2026/1002", "Şikayet Olunan"],
    ["Dosya\nNo: 2026/1002", "Şikayet Olunan"],
    ["Esas: 2026/1002", "Şikayet Olunan"], // yalnız sıra satırı (`2)`) kalmış
    ["Karar: 2026/1002", "Şikayet Edilen"], // yalnız ikinci taraf etiketi
  ])("birleşen iki kararın hiçbirinin metni verilmez: %s", (sinir, etiket) => {
    const metin = bulten([{}, { taraf: "Örnekad UYDURMASOY" }, {}], { sirasiz: !sinir.startsWith("Esas") }).replace("Dosya No: 2026/1002", sinir).replace("Şikayet Edilen: Örnekad", `${etiket}: Örnekad`);
    const cikan = reklamBulteni(metin, { sayi: null, eksik: false });
    expect(bultenBolumleri(cikan).map((b) => b.baslik.slice(0, 9))).toEqual(["2026/1001", "2026/1003"]);
    expect(bultenBolumleri(cikan)[0]).toEqual(OKUNAMADI);
    expect(cikan).not.toMatch(/uydurmasoy/iu);
  });

  test("dosya numarası okunamayan karar numarasız başlıkla verilir", () => {
    expect(oku([{ no: "—" }])[0]!.baslik).toBe("dosya numarası okunamadı · Örnek Gıda A.Ş. · İnternet sitesindeki tanıtımlar");
  });
});

describe("resim_sayfali_bultenden_yalniz_dosya_no_verilir", () => {
  const KISI = "Örnekad UYDURMASOY";
  const eksikOku = (metin: string) => bultenBolumleri(reklamBulteni(metin, { sayi: "374", eksik: true }));
  /** Resimde kalan yazı metinden çıkarılır; örnekte yoksa test boşa geçmesin. */
  const resimde = (metin: string, kayip: string): string => {
    expect(metin).toContain(kayip);
    return metin.replace(kayip, "");
  };
  const IKILI = { taraf: `Örnek Gıda A.Ş.\n${KISI}` };

  /** Her örnekte ad, resimsiz sanılan metinden çıkar: maske onu bilemez. */
  const SIZINTILAR: [ad: string, metin: string][] = [
    ["taraf listesinin ikinci adı resimde, gövdede anılıyor", resimde(bulten([{ ...IKILI, konu: "bir", govde: `${KISI} tarafından yapılan paylaşım incelenmiştir.` }, {}]), `${KISI}\n`)],
    ["taraf listesinin ikinci adı resimde, konuda anılıyor", resimde(bulten([{ ...IKILI, konu: `${KISI} hesabındaki gönderi` }, {}]), `${KISI}\n`)],
    ["bütünüyle resimde kalan kararın tarafı sonraki kararda anılıyor", bulten([{}, { govde: `Aynı ürün ${KISI} tarafından da tanıtılmıştır.` }]).replace("2)\nDosya No: 2026/1002", "3)\nDosya No: 2026/1003")],
    ["başı resimde kalan karar öncekine ekleniyor", resimde(bulten([{}, { taraf: KISI }, {}]), `2)\nDosya No: 2026/1002\nŞikayet Edilen: ${KISI}\n`)],
  ];

  test.each(SIZINTILAR)("%s", (_ad, metin) => {
    expect(reklamBulteni(metin, { sayi: "374", eksik: false })).toMatch(/uydurmasoy/iu); // örnek gerçekten sızdırıyor
    const bolumler = eksikOku(metin);
    expect(JSON.stringify(bolumler)).not.toMatch(/uydurmasoy|örnekad/iu);
    expect(bolumler).toEqual([...metin.matchAll(/^Dosya No: (\S+)$/gm)].map((e) => ({ baslik: e[1], govde: VERILMEDI })));
  });

  test("ad konu yazan başlığa da çıkabilir: başlıkta konu ve taraf yoktur", () => {
    expect(bultenBolumleri(reklamBulteni(SIZINTILAR[1]![1], { sayi: "374", eksik: false }))[0]!.baslik).toContain(KISI);
    // Taraf satırı da başka bir kararın olabilir: numara resimden önce, «Şikayet Edilen» sonra gelmiştir.
    const kayan = bulten([{ taraf: "Bir Ticaret A.Ş." }, { taraf: "Öbür Ticaret A.Ş." }]).replace(/(Dosya No: 2026\/1001\n)[^]*Dosya No: 2026\/1002\n/, "$1");
    expect(bultenBolumleri(reklamBulteni(kayan, { sayi: "374", eksik: false }))[0]!.baslik).toContain("2026/1001 · Öbür Ticaret A.Ş.");
    expect(eksikOku(kayan)).toEqual([{ baslik: "2026/1001", govde: VERILMEDI }]);
  });

  test("numarası okunamayan karar da, doğrulanamayan bülten numarası da söylenir", () => {
    expect(eksikOku(bulten([{ no: "—" }], { sayi: null })).map((b) => b.baslik)).toEqual([NUMARA_DOGRULANMADI, "dosya numarası okunamadı"]);
  });
});

describe("maskeden sonra ad hâlâ geçiyorsa gövde verilmez", () => {
  test.each([["harf arası açık", "U Y D U R M A S O Y"], ["tireyle bölünmüş", "Uydur-\nmasoy"], ["köşeli ayraçta", "[UYDUR MASOY]"]])("%s", (_, yazim) => {
    const bolum = oku([{ taraf: "Örnekad UYDURMASOY", govde: `Önce ${yazim} sonra`, konu: "Bir gönderi" }])[0]!;
    expect(bolum).toEqual({ baslik: `2026/1001 · ${TARAF} · Bir gönderi`, govde: VERILMEDI });
  });

  test("ad konuda kaldıysa konu da verilmez", () => {
    expect(oku([{ taraf: "Örnekad UYDURMASOY", konu: "U Y D U R M A S O Y tanıtımı" }])[0]).toEqual({ baslik: `2026/1001 · ${TARAF}`, govde: VERILMEDI });
  });

  test("aranamayacak kadar çok hesap anılan kararın gövdesi verilmez", () => {
    const [bolum] = oku([{ govde: Array.from({ length: 250 }, (_, i) => `@uydurma${i}`).join(" ") }]);
    expect(bolum).toEqual({ baslik: `2026/1001 · ${TARAF}`, govde: VERILMEDI });
  });

  test("harfsiz ya da iki harfli hesap adı aranamaz: gövde verilmez", () => {
    for (const taraf of ["@___", "@ab"]) expect(oku([{ taraf, govde: "www.ornek.com adresli site" }])[0]!.govde, taraf).toBe(VERILMEDI);
  });

  test("adı yalnız iş kolu sözcüklerinden oluşan taraf aranamaz: gövdesi verilmez", () => {
    expect(oku([{ taraf: "Güzellik Salonu" }])[0]).toEqual({ baslik: `2026/1001 · ${TARAF} · İnternet sitesindeki tanıtımlar`, govde: VERILMEDI });
  });
});

describe("taraf yalnız kesin şirketse görünür", () => {
  const basliktaki = (taraf: string): string => tek({ taraf }).baslik.split(" · ")[1]!;

  test.each([
    "Örnek Gıda A.Ş.", "Örnek Zırtapoz Gıda Sanayi ve Ticaret Anonim Şirketi", "ÖRNEK ZIRTAPOZ GIDA SAN. VE TİC. LTD. ŞTİ.", "Örnek Zırtapoz İç ve Dış Ticaret Ltd. Şti.", "Zırtapoz Oyuncak ve Tekstil Limited Şirketi",
    "Örnek E-Ticaret Hizmetleri A.Ş.", "Z-Market Elektronik Hizmetler ve Ticaret A.Ş.", "Örnek Gıda/Tekstil A.Ş.", "Örnek Gıda & Tekstil A.Ş.", "Örnek Yapı Kooperatifi", "Zırtapoz Belediyesi", "Örnek Zırtapoz Üniversitesi", "Zırtapoz Holding A.Ş.",
    "Örnekad Uydurmasoy Gıda Ltd. Şti.", // kişinin adını taşıyan tek unvan
  ])("%s görünür", (taraf) => {
    expect(basliktaki(taraf)).toBe(taraf);
    expect(tek({ taraf }).govde).toContain(`reklam veren ${taraf} ${KAPANIS_CUMLESI}`);
  });

  test("satır sonunda sarılan unvan tek satıra iner", () => {
    expect(basliktaki("Örnek Zırtapoz Gıda İnşaat Turizm Otelcilik Sanayi ve Ticaret Anonim\nŞirketi")).toBe("Örnek Zırtapoz Gıda İnşaat Turizm Otelcilik Sanayi ve Ticaret Anonim Şirketi");
  });

  // Kişinin adı şirketin unvanına karışmış olabilecek her yazım: öğenin tamamı `[taraf]`, sözcükleri gövdede de aranır.
  const SIRKET = "Örnek Gıda A.Ş.";
  test.each([
    ...["Zırtapoz Uydurmasoy", "Zırtapoz UYDURMASOY", "ZIRTAPOZ UYDURMASOY", "Zırtapoz Örnekad Uydurmasoy"].flatMap((ad) => [" ve ", " VE ", " ile ", " - ", "-", " – ", "/", " / ", " & ", "&", " + ", ", ", "; ", "\n", " ", " (yetkilisi) "].map((a) => `${ad}${a}${SIRKET}`)),
    `Ali ve Veli Uydurmasoy ${SIRKET}`,
    `Ali ve Veli Uydurmasoy, ${SIRKET}`,
    `Zırtapoz E Uydurmasoy ve ${SIRKET}`, // noktasız tek harfli ad
    `Zırtapoz Örnekad-Uydurmasoy ${SIRKET}`, // tireli soyadı
    `Zırtapoz Örnekad-Uydurmasoy ve ${SIRKET}`,
    `Zırtapoz-Uydurmasoy Gıda A.Ş.`,
    "ZIRTAPOZ UYDURMASOY ÖRNEK GIDA LTD. ŞTİ.", // hepsi büyük harfli
    "UYDURMASOY SU ÖRNEK GIDA LTD. ŞTİ.", // iki harfli soyadı
    "Uydurmasoy SU Örnek Gıda A.Ş.",
    `${SIRKET} ve Zırtapoz Uydurmasoy`,
    "Örnek Gıda ve Uydurmasoy Tekstil A.Ş.",
    "Örnek Gıda ile Uydurmasoy Tekstil A.Ş.",
    "Uydurmasoy ile Gıda Tekstil A.Ş.",
    "Örnek Gıda Ltd. Şti. Uydurmasoy Tekstil A.Ş.",
    `${SIRKET} Zırtapoz Uydurmasoy Tekstil Ltd. Şti.`,
    "Uydurmasoy yetkilisi Zırtapoz Gıda A.Ş.", // iş kolu sözcüğü olmayan genel sözcük de ayırt edici sayılır
    "Uydurmasoy isimli şahıs Gıda A.Ş.",
    `${SIRKET} (Zırtapoz UYDURMASOY)`,
    `1) Zırtapoz Uydurmasoy 2) ${SIRKET}`,
    "Dr. Zırtapoz UYDURMASOY Sağlık Hizmetleri Ltd. Şti.",
    "Zırtapoz Uydurmasoy\nGıda Ticaret A.Ş.", // satır sonu iki iş sözcüğünün arasında değil
    "Zırtapoz Uydurmasoy A.Ş.", // iş sözcüğü yok
    "Zırtapoz Uydurmasoy Otel", // ek yok
    "@uydurmasoy Gıda A.Ş.",
    "uydurmasoy.com Gıda Ticaret A.Ş.",
  ])("%s → [taraf]", (taraf) => {
    const { baslik, tumu } = tek({ taraf, govde: "Uydurmasoy’un hesabı ile Uydurmasoy’a ait gıda ürünü" });
    expect(baslik).toBe(`2026/1001 · ${TARAF} · İnternet sitesindeki tanıtımlar`);
    expect(tumu).not.toMatch(/uydurmasoy|zırtapoz|örnekad|veli/iu);
    expect(tumu).toContain("ait gıda ürünü");
  });

  test("birden çok şirket tek unvan değildir", () => {
    expect(basliktaki("Örnek Gıda A.Ş.\nDeneme Otel Ltd. Şti.")).toBe(TARAF);
  });

  test("görünen unvan da gövdeyle aynı maskeden geçer: öğrenilen ad başlıkta kalmaz", () => {
    const { baslik, govde } = tek({ taraf: "Uydurmasoy Gıda A.Ş.", govde: "Dr. Zırtapoz Uydurmasoy önerdi" });
    expect(baslik).toBe(`2026/1001 · ${GERCEK_KISI} Gıda A.Ş. · İnternet sitesindeki tanıtımlar`);
    expect(govde).not.toMatch(/uydurmasoy/iu);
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
    expect(bultenBolumleri(reklamBulteni(bulten([{ govde: "373 sayılı Reklam Kurulu toplantısı" }], { sayi: null }), { sayi: "336", eksik: false }))[0]).toEqual(UYARI);
    expect(bultenBolumleri(reklamBulteni(ust(`${"x".repeat(3_000)}\nToplantı Sayısı : 373`), { sayi: "336", eksik: false }))[0]).toEqual(UYARI);
  });

  test("uyarı bölümü bültenin ilk bölümüdür: sayfalanınca ilk parçada durur, parçalar metnin aynısıdır", () => {
    expect(NUMARA_DOGRULANMADI).toBe(UYARI.baslik);
    const metin = reklamBulteni(bulten([{}, {}, {}], { sayi: null }), { sayi: "336", eksik: false });
    expect(metin.startsWith(`## ${UYARI.baslik}\n${UYARI.govde}\n\n## 2026/1001 · `)).toBe(true);
    const belge = { metin, ham_sha256: "a".repeat(64) } as Belge;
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

test("T.C. kimlik no, telefon ve e-posta maskelenir", () => {
  const { govde } = tek({ govde: "10000000146 kimlik numaralı, 0532 123 45 67 numaralı ve bilgi@deneme.com adresli" });
  expect(govde).toContain("Tespitler: [TCKN] kimlik numaralı, [TELEFON] numaralı ve [EPOSTA] adresli");
});

test("düşmanca girdide süre boyla orantılıdır", () => {
  const N = 300_000;
  const kisi = `Dosya No: 2026/1\nŞikayet Edilen: Örnekad UYDURMASOY\nŞikayet Edilen Reklam: x\nTespitler: `;
  const doldur = (s: string) => s.repeat(Math.ceil(N / s.length));
  const girdiler: Record<string, string> = {
    bosluk: doldur(" "), satir: doldur("\n"), harf: doldur("a"), buyuk: doldur("A"), rakam: doldur("1"), kapali: `${doldur(")")}a`, nokta: doldur("a."), isaret: doldur("@a."), adres: doldur("www."),
    unvan: doldur("Dr."), unvanBosluk: doldur("Dr. "), isimli: doldur("isimli "), tirnak: doldur("\""), tirnakli: doldur("\"a\" ve "), ad: doldur("Örnekad "), kesme: doldur("a’"), sinir: doldur("Dosya No: 2026/1\n"),
    hesaplar: Array.from({ length: N / 15 }, (_, i) => `@hesap${(i * 7919) % 99_991}x`).join(" "), alanlar: Array.from({ length: N / 30 }, (_, i) => `ornek${i}.com @ornek${N - i}`).join(" "), kisiler: doldur("Ab Cd isimli kişi "),
    taraf: doldur("Şikayet Edilen: A\n"), tarafSatirlari: `\nDosya No: 2026/2\nŞikayet Edilen: A\n${doldur("Ab\n")}Tespitler: x`, hesap: doldur("“a” isimli hesap "), sosyal: doldur("instagram.com/\n"), alt: doldur("a_"), buyukSatir: doldur("AB\n"), bolum: doldur("Dosya No: 2026/1\nŞikayet Edilen: Ab CD\n"),
    hitap: doldur("Ab Cd "), hitapli: doldur("Ab Cd Hanım "), sayin: doldur("Sayın Ab Vali "), sayinUzun: doldur("Sayın Ab Cd Ef Gh Ij Kl Mn "), buyukKonusan: doldur("Konuşan "), konusanSayin: doldur("konuşan Ab Sayın "), rol: doldur("“a” isimli kadın ab "), konusan: doldur("konuşan Müdürü Ab Cd "), konusanBuyuk: `konuşan ${doldur("Ab ")}`, buyukAd: `Dr. ${doldur("AB ")}`, taraflar: Array.from({ length: N / 90 }, (_, i) => `\nDosya No: 2026/${i}\nŞikayet Edilen: Ada Soya${i.toString(36).replace(/\d/g, "q")}\nŞikayet Edilen Reklam: Ada Soyb\nTespitler: x`).join(""),
    diziler: Array.from({ length: N / 18 }, (_, i) => `Dr. Ab${"cdefghjklmnprst"[i % 15]}${"cdfghj"[i % 6]} ${["Berber", "Moda", "Haber", "Optik", "Yayın", "Turizm", "Otel", "Kurs", "Enerji", "Petrol", "Servis"][i % 11]}\n`).join(""),
    ayniSoz: `\nDosya No: 2026/2\nŞikayet Edilen: ${"ab ".repeat(160)}cd\nTespitler: ${doldur("ab ")}`,
  };
  for (const [ad, girdi] of Object.entries(girdiler)) {
    const bas = performance.now();
    reklamBulteni(kisi + girdi, { sayi: null, eksik: false });
    expect(performance.now() - bas, ad).toBeLessThan(3_000); // ölçülen 0,05–0,4 sn; karesel kalıp bu boyda onlarca saniye sürer
  }
  for (const s of ["Toplantı Sayısı ", "Toplantı Sayısı\n: ", "Sayı :\n", "12 ", "1/", "373. "]) {
    const bas = performance.now();
    reklamBulteni(`${doldur(s)}\n${kisi}`, { sayi: "336", eksik: false });
    expect(performance.now() - bas, s).toBeLessThan(1_000);
  }
}, 120_000);
