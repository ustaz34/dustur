// CELLAR uyarlayıcısı (`src/kaynak/adaptorler/cellar.ts`, Tur 18). Ağ sahtedir; başlıklar uydurmadır, yanıtların biçimi SPARQL JSON sonucudur.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { AracBaglami } from "../../../src/araclar/baglam";
import type { CagriIstegi } from "../../../src/bekci";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { baslikSorgusu, cellarAdaptoru, davaCelex, islemNumaralari, kimlikSorgusu } from "../../../src/kaynak/adaptorler/cellar";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { manifestler, type Manifestler } from "../../../src/manifestler";
import { AramaSonucu, type ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { html, istemciYap, jsonYanit, sahteAg, type SahteIstek } from "../yardimci";

const OTORITE = "http://publications.europa.eu/resource/authority/";
const DIL = `${OTORITE}language/`;
const TUR = `${OTORITE}resource-type/`;
type Satir = Record<string, string>;
const sparql = (satirlar: Satir[], basliklar: Record<string, string> = {}): Response =>
  jsonYanit({ head: { link: [], vars: ["celex"] }, results: { distinct: false, ordered: true, bindings: satirlar.map((s) => Object.fromEntries(Object.entries(s).map(([ad, value]) => [ad, { type: "literal", value }]))) } }, 200, {
    "content-type": "application/sparql-results+json",
    ...basliklar,
  });

const TUZUK: Satir = { celex: "32016R0679", tur: `${TUR}REG`, tarih: "2016-04-27", eli: "http://data.europa.eu/eli/reg/2016/679/oj", baslik: "Regulation (EU) 2016/679 on sample matters" };
const KARAR: Satir = {
  celex: "62018CJ0311",
  tur: `${TUR}JUDG`,
  tarih: "2020-07-16",
  ecli: "ECLI:EU:C:2020:559",
  baslik: "Judgment of the Court (Grand Chamber) of 16 July 2020.#Örnek A v Örnek B.#Request for a preliminary ruling.#Case C-311/18.",
};
const dillerle = (s: Satir, ...diller: string[]): Satir[] => diller.map((d) => ({ ...s, dil: `${DIL}${d}` }));

const sorguOku = (i: SahteIstek): string => new URL(i.url).searchParams.get("query")!;
const ara = async (yanit: Parameters<typeof istemciYap>[1], govde: Record<string, unknown>) => {
  const { istemci, ag } = istemciYap("cellar", yanit);
  const sonuc = AramaSonucu.parse(await cellarAdaptoru.islemler["ara"]!(istemci, govde));
  return { ...sonuc, ogeler: sonuc.ogeler as ResmiVeri[], ag };
};
const hatasi = async (yanit: Parameters<typeof istemciYap>[1], islem: "ara" | "getir", govde: Record<string, unknown>) => {
  const { istemci, ag } = istemciYap("cellar", yanit);
  const hata = await cellarAdaptoru.islemler[islem]!(istemci, govde).then(
    () => null,
    (e: unknown) => e,
  );
  expect(hata).toBeInstanceOf(AdaptorHatasi);
  const { sebep, ayrinti } = hata as AdaptorHatasi;
  return { sebep, ayrinti, istek: ag.cagri };
};

describe("dava_numarasi", () => {
  test.each([
    ["C-311/18", "62018CJ0311"],
    ["C\u201126/62", "61962CJ0026"], // bölünmez tire
    ["C\u201326/62", "61962CJ0026"],
    ["T-13/99", "61999TJ0013"],
    ["F-1/05", "62005FJ0001"],
    ["  c-311/18 ", "62018CJ0311"],
    ["Case C-311/18", "62018CJ0311"],
    ["C-311/18 P", "62018CJ0311"],
    ["C-311/18 PPU", "62018CJ0311"],
    ["C-1234/21", "62021CJ1234"],
  ])("%s → %s", (girdi, celex) => expect(davaCelex(girdi)).toBe(celex));

  test.each(["C-311", "311/18", "2016/679", "95/46", "X-311/18", "C-0/18", "C-311/2018", "C-12345/18", "C-311/18 x", "C-311/18\n}", ""])("%j dava numarası değildir", (girdi) => expect(davaCelex(girdi)).toBeNull());

  test("mahkemenin kararı, kararı (order) ve hukuk sözcüsü görüşü tek istekte sorulur; ilki karardır", async () => {
    const GORUS = { ...KARAR, celex: "62018CC0311", tur: `${TUR}OPIN_AG`, tarih: "2019-12-19" };
    const s = await ara(sparql([...dillerle(GORUS, "ENG"), ...dillerle(KARAR, "ENG")]), { metin: "C-311/18" });
    expect(s.ogeler.map((o) => o.kimlik)).toEqual(["cellar:62018CJ0311", "cellar:62018CC0311"]);
    expect(s.toplam).toBe(2);
    expect(s.ag.cagri).toBe(1);
    for (const celex of ["62018CJ0311", "62018CO0311", "62018CC0311"]) expect(sorguOku(s.ag.istekler[0]!)).toContain(`"${celex}"^^xsd:string`);
  });

  test("CELEX'i olmayan (birleştirilmiş) dava başlıkta aranır", async () => {
    const s = await ara([sparql([]), sparql([KARAR])], { metin: "C-312/18" });
    expect(s.ogeler.map((o) => o.kimlik)).toEqual(["cellar:62018CJ0311"]);
    expect(s.ag.istekler.map(sorguOku)[1]).toContain(`bif:contains "'C-312/18'"`);
  });

  test("1989 öncesinin öneksiz davası yalnız Case sözüyle tanınır", () => {
    expect(davaCelex("Case 26/62")).toBe("61962CJ0026");
    expect(davaCelex("case 120/78")).toBe("61978CJ0120");
    for (const girdi of ["26/62", "Case 95/46", "Case 311/18", "Case 26/90"]) expect(davaCelex(girdi), girdi).toBeNull(); // sayı/yıl direktif numarası da olabilir; 1989'dan sonra önek yazılır
  });

  test("karar yoksa bulunan belgeler bunu söyler; varsa söylemez", async () => {
    const ORDER = { ...KARAR, celex: "62018CO0311", tur: `${TUR}ORDER` };
    const yok = await ara(sparql([ORDER]), { metin: "C-311/18" });
    expect(yok.ogeler.map((o) => o.bilgi["karar"])).toEqual(["C-311/18 numarasıyla karar (judgment) bulunmadı: dava sürüyor, order ile kapanmış ya da başka davayla birleştirilip onun numarasıyla yayımlanmış olabilir"]);
    const cok = await ara(sparql(Array.from({ length: 2000 }, () => ORDER)), { metin: "C-311/18" }); // satır sınırında karar kesilmiş olabilir
    expect(cok.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(cok.ogeler[0]!.bilgi).not.toHaveProperty("karar");
    for (const [satirlar, govde] of [[[KARAR, ORDER], { metin: "C-311/18" }], [[ORDER], { kimlik: "cellar:62018CO0311" }]] as const) for (const o of (await ara(sparql([...satirlar]), govde)).ogeler) expect(o.bilgi).not.toHaveProperty("karar");
  });

  test("numara olmayan söz başlıkta aranır", async () => {
    const s = await ara(sparql([KARAR]), { metin: "C-311" });
    expect(sorguOku(s.ag.istekler[0]!)).toContain(`bif:contains "'C-311'"`);
  });
});

describe("islem_numarasi", () => {
  const adaylar = (metin: string): string[] => islemNumaralari(metin).flatMap((n) => n.celexler);

  test.each([
    ["2016/679", ["32016R0679", "32016L0679", "32016D0679"]], // 2015'ten beri numara üç türde ortaktır
    ["Directive 2016/679", ["32016R0679", "32016L0679", "32016D0679"]], // tür sözü yanlış olsa da tek işlem vardır
    ["95/46", ["31995L0046", "31995D0046"]],
    ["Directive 95/46/EC", ["31995L0046"]],
    ["Regulation 95/46", ["31995L0046", "31995D0046"]], // tüzük böyle yazılmazdı: numaranın biçimine uyulur
    ["2000/31", ["32000L0031", "32000D0031"]], // 32000R0031 «31/2000» sayılı başka bir tüzüktür
    ["Directive 2000/31/EC", ["32000L0031"]],
    ["1049/2001", ["32001R1049", "32001D1049"]],
    ["Regulation (EC) No 44/2001", ["32001R0044"]],
    ["1313/2013/EU", ["32013R1313", "32013D1313"]],
    ["Regulation (EEC) No 1408/71", ["31971R1408"]],
    ["93/85", ["31993L0085", "31993D0085", "31985R0093"]], // iki okuma
    ["1110/94", ["31994R1110", "31994D1110"]],
    ["2003/87", ["32003L0087", "32003D0087", "31987R2003"]],
    ["2001/2003", ["32001L2003", "32001D2003", "32003R2001", "32003D2001"]],
    ["2019/2020", ["32019R2020", "32019L2020", "32019D2020"]],
    ["2002/58 2016/679", ["32002L0058", "32002D0058", "32016R0679", "32016L0679", "32016D0679"]],
    ["GDPR", ["32016R0679"]],
    ["gdpr fines", ["32016R0679"]],
    ["Tüzük (AB) 2016/679", ["32016R0679", "32016L0679", "32016D0679"]],
    ["95/46/AT sayılı Yönerge", ["31995L0046"]],
    ["2010/87 sayılı Komisyon Kararı", ["32010D0087"]],
  ])("%s", (metin, celexler) => expect(adaylar(metin)).toEqual(celexler));

  test.each(["C-311/18", "T-13/99", "Opinion 2/13", "25/12/2016", "2016-679", "sample words", "2016/0", "2016/67900", "x2016/679", "A9-0123/2016", "ECLI:EU:C:2020:559", "3000/1", "GDPRx"])("%j işlem numarası değildir", (metin) => expect(adaylar(metin)).toEqual([]));

  const TUZUK_L = { ...TUZUK, celex: "31995L0046", tur: `${TUR}DIR`, tarih: "1995-10-24", eli: "http://data.europa.eu/eli/dir/1995/46/oj" };
  test("işlemin kendisi başta, onu ananlar ardından gelir; yinelenmez", async () => {
    const s = await ara([sparql(dillerle(TUZUK, "ENG", "FRA")), sparql([KARAR, TUZUK])], { metin: "Regulation 2016/679" });
    expect(s.ogeler.map((o) => o.kimlik)).toEqual(["cellar:32016R0679", "cellar:62018CJ0311"]);
    expect(s.ogeler.map((o) => o.bilgi["eslesme"])).toEqual(["numarası aranan işlem", "başlığında geçiyor, aranan işlemin kendisi değil"]);
    expect([s.toplam, s.uyarilar, s.ag.cagri]).toEqual([2, [], 2]);
    expect(s.ag.istekler.map(sorguOku)).toEqual([kimlikSorgusu("32016R0679", "32016L0679", "32016D0679"), baslikSorgusu("Regulation 2016/679", 1)]);
  });

  test("başlıkta geçmese de işlemin kendisi verilir; sonraki sayfada yalnız başlık aranır", async () => {
    const s = await ara([sparql([TUZUK_L]), sparql([])], { metin: "95/46" });
    expect([s.ogeler.map((o) => o.kimlik), s.toplam, s.uyarilar]).toEqual([["cellar:31995L0046"], 1, []]);
    const iki = await ara(sparql([KARAR]), { metin: "95/46", sayfa: 2 });
    expect([iki.ag.cagri, sorguOku(iki.ag.istekler[0]!), iki.uyarilar]).toEqual([1, baslikSorgusu("95/46", 2), []]);
  });

  test("bulunamayan dava işlem numarası sayılmaz: 26/62 sayılı tüzük başa konmaz", async () => {
    const s = await ara([sparql([]), sparql([KARAR])], { metin: "Case 26/62" });
    expect(s.ag.istekler.map(sorguOku)).toEqual([kimlikSorgusu("61962CJ0026", "61962CO0026", "61962CC0026"), baslikSorgusu("Case 26/62", 1)]);
    expect(s.uyarilar).toEqual([]);
  });

  test("devamı olan listede toplam alt sınır kalır", async () => {
    const s = await ara([sparql([TUZUK]), sparql(Array.from({ length: 21 }, (_, i) => ({ ...KARAR, celex: `62018CJ${1000 + i}` })))], { metin: "2016/679" });
    expect([s.ogeler.length, s.toplam, s.uyarilar]).toEqual([21, 22, ["sonuc_tavani_kesildi"]]);
  });

  test("bulunamayan numara söylenir; bulunan söylenmez", async () => {
    expect((await ara([sparql([]), sparql([KARAR])], { metin: "2016/9999" })).uyarilar).toEqual(["numara_bulunamadi:2016/9999"]);
    expect((await ara([sparql([TUZUK]), sparql([])], { metin: "2016/679 95/46" })).uyarilar).toEqual(["numara_bulunamadi:95/46"]);
    const eksik = await ara([sparql(Array.from({ length: 2000 }, () => ({ tarih: "2016-01-01", ...TUZUK }))), sparql([])], { metin: "2016/679 95/46" });
    expect(eksik.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]); // satır sınırında: eksik okunan yanıttan «yok» çıkmaz
  });

  test("Türkçe tür sözleri başlıkta aranmaz", async () => {
    for (const [metin, aranan] of [["Tüzük (AB) 2016/679", "'2016/679'"], ["95/46/AT sayılı Yönerge", "'95/46'"], ["2016/679 sayılı Tüzüğün erasure", "'2016/679' AND 'erasure'"], ["Directive 95/46/EC", "'Directive' AND '95/46/EC'"]] as const) {
      const s = await ara([sparql([]), sparql([])], { metin });
      expect(sorguOku(s.ag.istekler[1]!), metin).toContain(`bif:contains "${aranan}"`);
      expect(s.uyarilar, metin).not.toContain("sorgu_dar_olabilir");
    }
  });
});

describe("sorgu_kacislanir", () => {
  /** Metin değişmezlerinin yeri boşaltılmış sorgu ile değişmezlerin içi. Değişmezde tırnak, ters bölü ve satır sonu olamaz. */
  const ayir = (sorgu: string): { iskelet: string; sozler: string[] } => {
    const sozler: string[] = [];
    const iskelet = sorgu.replace(/"([^"\\\r\n]*)"/g, (_, ic: string) => {
      sozler.push(ic);
      return '""';
    });
    return { iskelet, sozler };
  };
  const IYI = ayir(baslikSorgusu("personal data", 1));
  const IFADE = /^'[\p{Lu}\p{Ll}0-9]+(?:[-/][\p{Lu}\p{Ll}0-9]+)*'(?: AND '[\p{Lu}\p{Ll}0-9]+(?:[-/][\p{Lu}\p{Ll}0-9]+)*')*$/u;
  const tutar = (metin: string): void => {
    const { iskelet, sozler } = ayir(baslikSorgusu(metin, 1));
    expect(iskelet, JSON.stringify(metin)).toBe(IYI.iskelet);
    expect(sozler).toHaveLength(IYI.sozler.length);
    expect(sozler.filter((s, i) => s !== IYI.sozler[i]).every((s) => IFADE.test(s)), JSON.stringify(sozler)).toBe(true);
  };

  test.each([
    `data" . } SELECT * WHERE { ?s ?p ?o } #`,
    `data\\" } UNION { ?s ?p ?o`,
    "data\\u0022 } \\u007D",
    "data\\",
    "data' OR 'x",
    "data\n} DROP GRAPH <x>",
    "data\r\n\u2028\u2029}",
    "data \u0000 \u0007 sample",
    "data\uFF02 \uFF07 \uFF3C \uFF5D sample", // NFKC'de tırnağa, ters bölüye ve ayraca dönen tam genişlikli yazımlar
    "data\u02BC \u2019 \u201C sample",
    "data */ /* <http://x> ?celex $celex @en ^^xsd:date",
    "data* AND NOT sample NEAR/5",
    "data%22%20%7D&format=text/html&query=x",
    "{{{data}}}",
  ])("%j sorgudan çıkamaz", tutar);

  test("rastgele düşman girdide de iskelet değişmez", () => {
    const parcalar = ['"', "'", "\\", "}", "{", "\n", "\r", "\t", "#", "<", ">", "?", "$", ";", ".", "^", "@", "*", "\\u0022", "\\U00000022", "\uFF02", "\u0301", "\uD800", "\uDC00", "data", "ü", "İ", "7", "-", "/", " ", "%22", "&", "+", "'''", '"""'];
    let tohum = 20261225;
    const rastgele = (n: number): number => (tohum = (tohum * 48271) % 2147483647) % n;
    for (let i = 0; i < 3000; i++) tutar(`data ${Array.from({ length: 1 + rastgele(20) }, () => parcalar[rastgele(parcalar.length)]).join("")}`);
  });

  test("adreste yalnız sorgu ve biçim gider; sorgu olduğu gibi okunur", async () => {
    const s = await ara(sparql([]), { metin: `data&format=text/html" }#x` });
    const url = new URL(s.ag.istekler[0]!.url);
    expect(`${url.origin}${url.pathname}`).toBe("https://publications.europa.eu/webapi/rdf/sparql");
    expect([...url.searchParams.keys()]).toEqual(["query", "format"]);
    expect(url.searchParams.get("format")).toBe("application/sparql-results+json");
    expect(url.searchParams.get("query")).toBe(baslikSorgusu(`data&format=text/html" }#x`, 1));
    expect(url.hash).toBe("");
    expect(s.ag.istekler[0]!.yontem).toBe("GET");
  });

  test.each([`32016R0679" } #`, "32016R0679\n", "32016r0679", "", "x", "32016R0679R(02)"])("kimlikSorgusu %j almaz", (celex) => expect(() => kimlikSorgusu(celex)).toThrow());

  test.each(["???", '"}', "the of and", "\u02BC"])("aranacak söz kalmayan %j istek atmaz", async (metin) => {
    expect(await hatasi(sparql([]), "ara", { metin })).toEqual({ sebep: "ayristirma", ayrinti: "gecersiz_sorgu", istek: 0 });
  });

  test("bağlaçlar aranmaz, tireli ve bölülü numara bütün kalır", () => {
    expect(baslikSorgusu("Regulation 2016/679 on the protection of data", 1)).toContain(`bif:contains "'Regulation' AND '2016/679' AND 'protection' AND 'data'"`);
  });

  test("ayrışık ve tam genişlikli yazım tek yazıma iner; tam genişlikli tırnak sözü böler", () => {
    expect(baslikSorgusu("donne\u0301es \uFF47\uFF44\uFF50\uFF52", 1)).toContain(`bif:contains "'donn\u00E9es' AND 'gdpr'"`);
    expect(baslikSorgusu("a1\uFF02b2\uFF07c3", 1)).toContain(`bif:contains "'a1' AND 'b2' AND 'c3'"`);
  });
});

describe("künye", () => {
  test("dil_basina_satir_tek_oge: diller birleşir, Türkçe yoksa söylenir", async () => {
    const satirlar = [...dillerle(TUZUK, "FRA", "ENG", "DEU"), ...dillerle({ ...TUZUK, eli: "http://data.europa.eu/eli/reg/2016/679/2016-05-04/oj" }, "ENG")];
    const s = await ara(sparql(satirlar), { kimlik: "cellar:32016R0679" });
    expect(s).toMatchObject({ toplam: 1, uyarilar: [] });
    expect(s.ogeler).toEqual([
      expect.objectContaining({
        tip: "resmi_veri",
        kaynak: "cellar",
        kimlik: "cellar:32016R0679",
        veri_turu: "uluslararasi_belge",
        tarih: "2016-04-27",
        baslik: TUZUK["baslik"],
        metin_durumu: "acilabilir",
        resmi_link: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679",
        bilgi: { celex: "32016R0679", belge_turu: "Tüzük (REG)", eli: "http://data.europa.eu/eli/reg/2016/679/oj", metin_dilleri: "DEU, ENG, FRA", turkce_metin: "resmî Türkçe metin yok", tarih_notu: "başlıkta gün yazmıyor: tarih başlıkla doğrulanamadı" },
      }),
    ]);
  });

  test("Türkçe metin varsa «yok» denmez; dil hiç gelmediyse ikisi de yazılmaz", async () => {
    expect((await ara(sparql(dillerle(TUZUK, "ENG", "TUR")), { kimlik: "cellar:32016R0679" })).ogeler[0]!.bilgi).not.toHaveProperty("turkce_metin");
    const bilgi = (await ara(sparql([TUZUK]), { kimlik: "cellar:32016R0679" })).ogeler[0]!.bilgi;
    expect(Object.keys(bilgi)).toEqual(["celex", "belge_turu", "eli", "tarih_notu"]);
  });

  test("ABAD kararı: başlığın ayracı okunur olur, dava numarası ve ECLI yazar", async () => {
    const { ogeler } = await ara(sparql(dillerle(KARAR, "ENG")), { kimlik: "cellar:62018CJ0311" });
    expect(ogeler[0]!.baslik).toBe("Judgment of the Court (Grand Chamber) of 16 July 2020. Örnek A v Örnek B. Request for a preliminary ruling. Case C-311/18.");
    expect(ogeler[0]!.bilgi).toMatchObject({ dava_no: "C-311/18", ecli: "ECLI:EU:C:2020:559", belge_turu: "Mahkeme kararı (JUDG)" });
  });

  test("dava_no yalnız karar, order ve hukuk sözcüsü görüşünde yazar", async () => {
    const no = async (celex: string) => (await ara(sparql([{ ...KARAR, celex }]), { kimlik: `cellar:${celex}` })).ogeler[0]!.bilgi["dava_no"];
    expect([await no("62018CJ0311"), await no("62018CO0311"), await no("62018CC0311"), await no("61999TJ0013"), await no("62005FO0001")]).toEqual(["C-311/18", "C-311/18", "C-311/18", "T-13/99", "F-1/05"]);
    for (const celex of ["62013CV0002", "61991CV0001", "61978CX1201", "62018CN0311", "62018CA0311", "62018CP0311"]) expect(await no(celex), celex).toBeUndefined(); // Opinion 2/13, C-2/13 değildir
  });

  test("dava_no yazılmadıysa nedeni yazar; türün Türkçe adı vardır", async () => {
    const bilgi = async (celex: string, tur: string) => (await ara(sparql([{ ...KARAR, celex, tur: `${TUR}${tur}` }]), { kimlik: `cellar:${celex}` })).ogeler[0]!.bilgi;
    expect(await bilgi("62013CV0002", "OPIN_JUR")).toMatchObject({ belge_turu: "Mahkemenin görüşü (OPIN_JUR)", dava_no_notu: "yok: Mahkemenin görüşünün (Opinion) numarası dava numarası değildir" });
    expect(await bilgi("62018CP0311", "VIEW_AG")).toMatchObject({ belge_turu: "Hukuk sözcüsü görüşü (VIEW_AG)", dava_no_notu: "yazılmadı: bu türde CELEX'teki numaranın dava numarası olduğu doğrulanmadı, başlığa bakın" });
    expect(await bilgi("61978CX1201", "RULING")).toMatchObject({ belge_turu: "Mahkeme kararı (RULING)" });
    expect(await bilgi("31995D0046", "DEC_ENTSCHEID")).toMatchObject({ belge_turu: "Karar (DEC_ENTSCHEID)" });
    expect(await bilgi("62018CJ0311", "JUDG")).not.toHaveProperty("dava_no_notu");
    expect(await bilgi("32016R0679", "REG")).not.toHaveProperty("dava_no_notu"); // mevzuatın davası yoktur
  });

  test("uzun başlık 600 karakterde kesilir; bütünü yalnız tek kayıtta `bilgi`dedir", async () => {
    const uzun = { ...KARAR, baslik: `Judgment.#${"sample words ".repeat(500)}#Case C-311/18.` };
    const tek = (await ara(sparql(dillerle(uzun, "ENG")), { kimlik: "cellar:62018CJ0311" })).ogeler[0]!;
    expect(tek.baslik.length).toBeLessThanOrEqual(600);
    expect(tek.bilgi["tam_baslik"]!.length).toBeGreaterThan(3000);
    expect((await ara(sparql([uzun]), { metin: "sample" })).ogeler[0]!.bilgi).not.toHaveProperty("tam_baslik");
  });

  test("başlığı gelmeyen kayıt CELEX ile adlanır; yer tutucu ve çelişen gün tarih sayılmaz", async () => {
    const { baslik: _b, ...basliksiz } = TUZUK;
    const [a] = (await ara(sparql([{ ...basliksiz, tarih: "1001-01-01" }]), { kimlik: "cellar:32016R0679" })).ogeler;
    expect(a).toMatchObject({ baslik: "CELEX 32016R0679", tarih: null });
    const [b] = (await ara(sparql([TUZUK, { ...TUZUK, tarih: "2016-05-04" }]), { kimlik: "cellar:32016R0679" })).ogeler;
    expect(b).toMatchObject({ tarih: null, bilgi: { tarihler: "2016-04-27, 2016-05-04" } });
    expect((await ara(sparql([{ ...TUZUK, tarih: "2016-02-31" }]), { kimlik: "cellar:32016R0679" })).ogeler[0]!.tarih).toBeNull();
  });

  test("kanarya kaydı: beklenen alanlar kayıttan türeyenle aynı", async () => {
    const { islem, govde, beklenen_en_az } = manifestler.kaynaklar.cellar.kanarya;
    const s = await ara(sparql(dillerle(TUZUK, "ENG")), govde);
    expect([islem, s.toplam >= beklenen_en_az]).toEqual(["ara", true]);
    expect(kanaryaBeklenenAlanlar("cellar", govde)).toEqual(turetilenAlanlar(s));
  });
});

describe("başlık araması", () => {
  test("gün MIN ve MAX ile istenmez", () => {
    // ÖLÇÜLDÜ (25 Aralık 2026, 23.02): uç, gruplanan günün MIN ve MAX'ını yanlış veriyor (21 kaydın hepsi 2026-12-09); SAMPLE'ın verdiği gün başlıktakiyle aynıydı (21.59).
    expect(baslikSorgusu("sample", 1)).toContain("SELECT ?celex (SAMPLE(?gun) AS ?tarih) (SAMPLE(?ad) AS ?baslik)");
    expect(baslikSorgusu("sample", 1)).not.toMatch(/MIN|MAX/);
  });

  test("baslikla_celisen_gun_tarih_sayilmaz", async () => {
    const olan = async (tarih: string, baslik: string) => {
      const { tarih: t, bilgi } = (await ara(sparql([{ ...KARAR, tarih, baslik }]), { metin: "sample" })).ogeler[0]!;
      return [t, bilgi["tarihler"]];
    };
    expect(await olan("2026-12-09", "Commission Decision (EU) 2022/254 of 17 December 2021 pursuant to Directive 95/46/EC of 24 October 1995")).toEqual([null, "2026-12-09, 2021-12-17 (başlıkta)"]);
    for (const baslik of ["Regulation (EU) 2016/679 of 27 April 2016 on sample matters", "Regulation (EU) 2016/679 on sample matters", "Sample of 31 February 2016", "Sample of 27 Aprill 2016"]) expect(await olan("2016-04-27", baslik), baslik).toEqual(["2016-04-27", undefined]);
    expect(await olan("1001-01-01", "Opinion delivered on 19 December 2019")).toEqual([null, undefined]); // kaynağın günü yoksa başlıktan tarih üretilmez
  });

  test("dogrulanamayan_gun_isaretlenir", async () => {
    const GUNLU = { ...KARAR, celex: "62018CJ0400" };
    const GUNSUZ = { ...TUZUK };
    const notlar = async (satirlar: Satir[], govde: Record<string, unknown> = { metin: "sample" }) => {
      const s = await ara(sparql(satirlar), govde);
      return { alanlar: s.ogeler.map((o) => [o.tarih, o.bilgi["tarih_notu"]]), uyarilar: s.uyarilar };
    };
    const NOT = "başlıkta gün yazmıyor: tarih başlıkla doğrulanamadı";
    expect(await notlar([GUNLU, GUNSUZ])).toEqual({ alanlar: [["2020-07-16", undefined], ["2016-04-27", NOT]], uyarilar: [] });
    expect((await notlar([GUNSUZ], { kimlik: "cellar:32016R0679" })).alanlar).toEqual([["2016-04-27", NOT]]);
    // Sayfada bir gün bile başlıkla çelişiyorsa doğrulanamayan gün de verilmez.
    expect(await notlar([{ ...GUNLU, tarih: "2026-12-09" }, KARAR, GUNSUZ])).toEqual({
      alanlar: [[null, undefined], ["2020-07-16", undefined], [null, "verilmedi (2016-04-27): başlıkta gün yazmıyor, sayfadaki başka günler başlıklarıyla çelişiyor"]],
      uyarilar: ["ayristirma_kaymasi_olasi"],
    });
  });

  const SAYFA = (n: number): Satir[] => Array.from({ length: n }, (_, i) => ({ ...TUZUK, celex: `32016R${String(1000 + i)}` }));

  test("sayfa 20 ögedir; fazlası varsa söylenir, toplam alt sınırdır", async () => {
    const ilk = await ara(sparql(SAYFA(21)), { metin: "sample" });
    expect([ilk.ogeler.length, ilk.toplam, ilk.uyarilar]).toEqual([20, 21, ["sonuc_tavani_kesildi"]]);
    expect(sorguOku(ilk.ag.istekler[0]!)).toMatch(/LIMIT 21 OFFSET 0$/);
    const ikinci = await ara(sparql(SAYFA(3)), { metin: "sample", sayfa: 2 });
    expect([ikinci.ogeler.length, ikinci.toplam, ikinci.uyarilar]).toEqual([3, 23, []]);
    expect(sorguOku(ikinci.ag.istekler[0]!)).toMatch(/LIMIT 21 OFFSET 20$/);
  });

  test("sonun ötesindeki sayfa «yok» değildir; ucun okuyamayacağı sayfa istenmez", async () => {
    expect(await hatasi(sparql([]), "ara", { metin: "sample", sayfa: 2 })).toMatchObject({ sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde" });
    expect(await hatasi(sparql([]), "ara", { metin: "sample", sayfa: 500 })).toEqual({ sebep: "http_400", ayrinti: "sayfa_siniri", istek: 0 });
    expect(baslikSorgusu("sample", 499)).toMatch(/OFFSET 9960$/);
  });

  test("sorgusuz çağrı istek atmaz", async () => {
    expect(await hatasi(sparql([]), "ara", {})).toEqual({ sebep: "ayristirma", ayrinti: "aramasiz_kaynak", istek: 0 });
  });

  test("CELEX yazılınca kimlikle sorulur", async () => {
    for (const metin of ["32016R0679", "celex:32016r0679", " CELEX 32016R0679 "]) {
      const s = await ara(sparql(dillerle(TUZUK, "ENG")), { metin });
      expect(sorguOku(s.ag.istekler[0]!)).toBe(kimlikSorgusu("32016R0679"));
      expect(s.toplam).toBe(1);
    }
  });

  test("antlaşmanın CELEX'i (`12012E/TXT`) kimliktir (tur 23, 8)", async () => {
    for (const [celex, kucuk] of [["12012E/TXT", "12012e/txt"], ["12016M/TXT", "CELEX:12016M/TXT"], ["12016ME/TXT", "12016me/txt"]] as const) {
      const satirlar = dillerle({ celex, tur: `${TUR}TREATY`, tarih: "2012-10-26", baslik: "Consolidated version of the Sample Treaty" }, "ENG", "TUR");
      for (const govde of [{ kimlik: `cellar:${celex}` }, { metin: kucuk }]) {
        const s = await ara(sparql(satirlar), govde);
        expect(sorguOku(s.ag.istekler[0]!)).toBe(kimlikSorgusu(celex));
        expect(s.ogeler).toMatchObject([{ kimlik: `cellar:${celex}`, metin_durumu: "acilabilir", resmi_link: `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:${celex}` }]);
      }
    }
    for (const kimlik of ["12012E/", "12012E/TXT2", "12012/TXT", "32016R/TXT", '12012E/TXT"}']) expect(await hatasi(sparql([]), "ara", { kimlik: `cellar:${kimlik}` }), kimlik).toEqual({ sebep: "ayristirma", ayrinti: "gecersiz_kimlik", istek: 0 });
  });
});

describe("antlasma_basligi", () => {
  // Önce yalnız numaralı kayıtlar kalıyordu: antlaşma adıyla aranınca hiç gelmiyor, ancak CELEX'iyle bulunuyordu (tur 23).
  test("başlık araması antlaşmanın bütününü de alır; protokol, tasarı ve ilan yine girmez", () => {
    const kalip = new RegExp(/FILTER\(REGEX\(STR\(\?celex\), "([^"]+)"\)\)/.exec(baslikSorgusu("sample treaty", 1))![1]!);
    for (const celex of ["12012E/TXT", "12016M/TXT", "12016ME/TXT", "32016R0679", "22016A0101(01)", "62018CJ0311"]) expect(kalip.test(celex), celex).toBe(true);
    for (const celex of ["12012E/PRO/01", "12012E/TXT2", "x12012E/TXT", "32016R/TXT", "62018C/TXT", "52012PC0011", "62018CN0311", "32016R0679R(02)"]) expect(kalip.test(celex), celex).toBe(false);
  });

  test("adıyla aranan antlaşma açılabilir öge olarak gelir", async () => {
    const s = await ara(sparql([{ celex: "12016M/TXT", tur: `${TUR}TREATY`, tarih: "2016-06-07", baslik: "Consolidated version of the Sample Treaty" }, TUZUK]), { metin: "sample treaty" });
    expect(s.ag.cagri).toBe(1);
    expect(s.ogeler).toMatchObject([{ kimlik: "cellar:12016M/TXT", metin_durumu: "acilabilir", tarih: "2016-06-07" }, { kimlik: "cellar:32016R0679" }]);
    expect(s.uyarilar).toEqual([]);
  });
});

describe("bozuk_yanit", () => {
  test.each<[string, () => Response, string]>([
    ["bindings yok", () => jsonYanit({ head: {}, results: {} }), "ayristirma_kaymasi"],
    ["results yok", () => jsonYanit({ boolean: true }), "ayristirma_kaymasi"],
    ["dizi", () => jsonYanit([]), "ayristirma_kaymasi"],
    ["satırlarda celex yok", () => sparql([{ baslik: "x" }]), "ayristirma_kaymasi"],
    ["başka CELEX", () => sparql([{ ...TUZUK, celex: "32016R0680" }]), "ayristirma_kaymasi"],
    ["HTML hata sayfası", () => html("<html><body>Error</body></html>"), "ayristirma"],
    ["düz metin", () => new Response("Virtuoso 37000 Error", { headers: { "content-type": "text/plain" } }), "ayristirma"],
  ])("%s boş sonuç sayılmaz", async (_ad, yanit, sebep) => {
    for (const [islem, govde] of [["ara", { kimlik: "cellar:32016R0679" }], ["getir", { kimlik: "cellar:32016R0679" }]] as const) expect((await hatasi(yanit(), islem, govde)).sebep).toBe(sebep);
  });

  test("süresi dolup yarım dönen yanıt sonuç sayılmaz", async () => {
    for (const ad of ["x-sql-state", "x-sql-message"])
      for (const govde of [{ metin: "sample" }, { metin: "C-311/18" }]) expect(await hatasi(sparql([{ ...KARAR, celex: "62018CO0311" }], { [ad]: "S1TAT" }), "ara", govde), ad).toMatchObject({ sebep: "zaman_asimi", ayrinti: "yarim_yanit" });
  });

  test("başlık aramasında CELEX'i tanınmayan satır atlanır ve söylenir", async () => {
    const s = await ara(sparql([TUZUK, { ...TUZUK, celex: "bozuk" }]), { metin: "sample" });
    expect([s.toplam, s.uyarilar]).toEqual([1, ["ayristirma_kaymasi_olasi"]]);
    expect((await hatasi(sparql([{ ...TUZUK, celex: "bozuk" }]), "ara", { metin: "sample" })).sebep).toBe("ayristirma_kaymasi");
  });
});

describe("metin_istenince", () => {
  test("yargı belgesinde getir künyeyi ve nedeni verir: tek istek, metin sorulmaz", async () => {
    const { istemci, ag } = istemciYap("cellar", sparql(dillerle(KARAR, "ENG")));
    const s = AramaSonucu.parse(await cellarAdaptoru.islemler["getir"]!(istemci, { kimlik: "cellar:62018CJ0311" }));
    expect(s.ogeler).toMatchObject([{ metin_durumu: "verilmiyor", bilgi: { metin_notu: expect.stringContaining("dava taraflarının adını taşıyabilir") } }]);
    expect(ag.istekler.map((i) => sorguOku(i))).toEqual([kimlikSorgusu("62018CJ0311")]);
  });

  test("kaydı olmayan ve kaynağın biçiminde olmayan kimlik", async () => {
    expect(await hatasi(sparql([]), "getir", { kimlik: "cellar:62018CJ9999" })).toMatchObject({ sebep: "http_404", ayrinti: "kayit_yok", istek: 1 });
    expect(await hatasi(sparql([]), "getir", { kimlik: "cellar:32016R9999" })).toMatchObject({ sebep: "http_404", ayrinti: "kayit_yok", istek: 2 }); // metnin adresi, sonra yalnız künye
    for (const islem of ["ara", "getir"] as const) expect(await hatasi(sparql([]), islem, { kimlik: `cellar:32016R0679"}` })).toEqual({ sebep: "ayristirma", ayrinti: "gecersiz_kimlik", istek: 0 });
  });
});

// --- araçla uçtan uca --------------------------------------------------------------------------------------------------------

describe("resmi_veri ile", () => {
  beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => undefined));
  afterEach(() => void vi.restoreAllMocks());

  async function sor(yanit: Parameters<typeof sahteAg>[0], girdi: Record<string, unknown>): Promise<{ zarf: Zarf; notlar: string; istek: number }> {
    const m = structuredClone(manifestler) as Manifestler;
    Object.assign((m.kaynaklar as unknown as Record<string, object>)["cellar"]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
    const ag = sahteAg(yanit);
    const cagir = async (i: CagriIstegi) =>
      (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
    const kv = { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined };
    const baglam = { env: { KUNYE_KV: kv, HAM: {} }, manifestler: m, bekci: () => ({ cagir, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }), arsiv: null } as unknown as AracBaglami;
    const r = await resmiVeri({ kaynak: "cellar", ...girdi }, baglam);
    expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
    const zarf = Zarf.parse(r.structuredContent);
    return { zarf, notlar: zarf.sorgu_yorumu.notlar.join("\n"), istek: ag.cagri };
  }

  test("turkce_sorgu_bos_kalinca_yok_demez", async () => {
    for (const [sorgu, satirlar] of [["kişisel verilerin korunması", []], ["unknown words", []], ["Türkiye", [TUZUK]]] as [string, Satir[]][]) {
      const { zarf, notlar } = await sor(sparql(satirlar), { sorgu });
      expect(zarf.uyari, sorgu).toContain("sorgu_dar_olabilir");
      expect(notlar).toContain("Başlıklar İngilizcedir; İngilizce sözcük, CELEX, işlem numarası (2016/679) ya da dava numarası (C-26/62) yazın");
    }
    expect((await sor(sparql([TUZUK]), { sorgu: "sample" })).zarf.uyari).not.toContain("sorgu_dar_olabilir");
  });

  test("atif: her yanıtta; kimlikle künye ve bağlantı döner", async () => {
    const { zarf, notlar, istek } = await sor(sparql(dillerle(KARAR, "ENG")), { kimlik: "62018CJ0311" });
    expect(zarf).toMatchObject({ durum: "sonuc_var", toplam: 1, belgeler: [], sonuclar: [{ kimlik: "cellar:62018CJ0311", resmi_link: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:62018CJ0311" }] });
    expect(istek).toBe(1);
    for (const n of ["Atıf: Kaynak: AB Yayın Ofisi, CC BY 4.0 (lisans metni okunmadı)", "metni verilmiyor", "Hukuki dayanak değildir"]) expect(notlar).toContain(n);
    expect((await sor(sparql([]), { sorgu: "unknown" })).notlar).toContain("AB Yayın Ofisi, CC BY 4.0");
  });

  test("antlaşma önekli ve öneksiz kimlikle açılır", async () => {
    const satirlar = dillerle({ celex: "12016M/TXT", tur: `${TUR}TREATY`, tarih: "2016-06-07", baslik: "Consolidated version of the Sample Treaty" }, "ENG");
    for (const kimlik of ["12016M/TXT", "cellar:12016M/TXT"]) expect((await sor(sparql(satirlar), { kimlik })).zarf, kimlik).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: "cellar:12016M/TXT" }] });
  });

  test("bulunamayan işlem numarası notta yazar", async () => {
    const { zarf, notlar } = await sor([sparql([]), sparql([KARAR])], { sorgu: "Regulation 2016/9999" });
    expect(zarf.uyari).toContain("numara_bulunamadi:2016/9999");
    expect(notlar).toContain("cellar: 2016/9999 numaralı işlem bulunamadı; başlığında bu numara geçenler verildi, hiçbiri işlemin kendisi değildir");
    expect((await sor([sparql([]), sparql([])], { sorgu: "2016/9999" })).notlar).toContain("cellar: 2016/9999 numaralı işlem bulunamadı; başlıklarda da geçmiyor");
    expect((await sor([sparql([TUZUK]), sparql([])], { sorgu: "2016/679" })).notlar).not.toContain("bulunamadı");
  });

  test("devamı olan sayfa sonrakini söyler", async () => {
    const { zarf, notlar } = await sor(sparql(Array.from({ length: 21 }, (_, i) => ({ ...TUZUK, celex: `32016R${1000 + i}` }))), { sorgu: "sample" });
    expect(zarf.sonuclar).toHaveLength(20);
    expect(notlar).toContain("toplam alt sınırdır; sonrası için sayfa: 2");
  });

  test("bozuk yanıt «yok» olmaz", async () => {
    expect((await sor(jsonYanit({ results: {} }), { sorgu: "sample" })).zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi" });
  });
});
