// Doktrin künyesi ayrıştırıcıları ve dergi izin listesi (Tur 8, Görev 3). Ağ yok: örnek yanıtlar kayıtlıdır, yazar adları ve özet sentetiktir.

import { describe, expect, test } from "vitest";

import { crossrefAyristir } from "../../src/doktrin/crossref";
import { dergiler, type Dergi } from "../../src/doktrin/dergiler";
import { doajAyristir } from "../../src/doktrin/doaj";
import { DoktrinKunyesi } from "../../src/tipler";
import crossrefOrnegi from "./ornek/crossref.json";
import doajOrnegi from "./ornek/doaj.json";

const DERGILER = dergiler();

const CROSSREF: Dergi = { ad: "İstanbul Hukuk Mecmuası", issn: ["2636-7734"], kaynak: "crossref" };
const DOAJ: Dergi = { ad: "İstanbul Hukuk Mecmuası", issn: ["2667-6974"], kaynak: "doaj" };

/** Kendi `ISSN` alanı olmayan kayıt `CROSSREF` dergisininkini taşır. */
const issnli = (m: unknown) => (typeof m === "object" && m !== null ? { ISSN: CROSSREF.issn, ...m } : m);
const crossref = (...items: unknown[]) => ({ status: "ok", message: { "next-cursor": "imlec", "items-per-page": 1000, "total-results": items.length, items: items.map(issnli) } });
/** Kayıtlı yanıt, `select`e `ISSN` eklenmeden önce alındı: alan burada konur. */
const crossrefOrnegiIssnli = { ...crossrefOrnegi, message: { ...crossrefOrnegi.message, items: crossrefOrnegi.message.items.map(issnli) } };
const doaj = (...results: unknown[]) => ({ total: results.length, results });
const makale = (bibjson: Record<string, unknown>, id = "0".repeat(32)) => ({ id, bibjson: { title: "Kira Sözleşmesinin Feshi", ...bibjson } });

describe("crossrefAyristir", () => {
  test("crossref_ornegi_kunyeye_doner", () => {
    const { kayitlar, gelen, toplam, sonraki } = crossrefAyristir(crossrefOrnegiIssnli, [CROSSREF]);
    expect(kayitlar).toHaveLength(4);
    expect(kayitlar[1]).toEqual({
      baslik: "Sınai Mülkiyet Kanunu Madde 85/3 Hükmü Kapsamında Bolar İstisnasının Uygulanması",
      yazarlar: ["Deneme2 Yazar2"],
      dergi: "İstanbul Hukuk Mecmuası",
      yil: 2020,
      cilt: "76",
      sayi: "2",
      doi: "10.26650/mecmua.2018.76.2.0014",
      link: "https://doi.org/10.26650/mecmua.2018.76.2.0014",
      lisans: null,
      kaynak: "crossref",
    });
    for (const k of kayitlar) expect(DoktrinKunyesi.parse(k)).toEqual(k);
    expect({ gelen, toplam, sonraki }).toEqual({ gelen: 4, toplam: 359, sonraki: crossrefOrnegi.message["next-cursor"] });
  });

  test("gelen_atlanan_kayitlari_da_sayar: sayfalamanın bitişi ham kayda bakar", () => {
    expect(crossrefAyristir(crossref({ DOI: "10.1234/A", title: ["Kapak"] }, null, { DOI: "10.1234/b" }), [CROSSREF])).toEqual({ kayitlar: [], gelen: 3, toplam: 3, sonraki: "imlec", kimlikler: ["doi:10.1234/a", "null", "doi:10.1234/b"], issnler: CROSSREF.issn, sahipsiz: 1, doisiz: 1 });
    expect(crossrefAyristir({ status: "ok", message: { "total-results": 0, items: [] } }, [CROSSREF])).toEqual({ kayitlar: [], gelen: 0, toplam: 0, sonraki: null, kimlikler: [], issnler: [], sahipsiz: 0, doisiz: 0 });
  });

  test("her_ham_satirin_kimligi_vardir: DOI, yoksa satırın kendisi", () => {
    const s = crossrefAyristir(crossref({ DOI: "10.1234/A", title: ["Bir"] }, { DOI: "https://doi.org/10.1234/a", title: ["İki"] }, { title: ["Üç"] }, { title: ["Üç"] }, { DOI: "bozuk doi", title: ["Üç"] }), [CROSSREF]);
    expect(s.kimlikler).toHaveLength(5);
    expect(new Set(s.kimlikler).size).toBe(3); // aynı DOI ve aynı DOI'siz satır yinelenmedir; DOI'si bozuk olan ayrı satırdır
    expect(s).toMatchObject({ gelen: 5, doisiz: 3, sahipsiz: 0 });
  });

  test("kayit_dergisine_issn_alaniyla_baglanir", () => {
    const iki: Dergi = { ad: "İki ISSN'li Dergi", issn: ["2148-6646", "2602-3911"], kaynak: "crossref" };
    const makale = (baslik: string, ISSN: unknown) => ({ DOI: `10.1234/${baslik.replace(" ", "-")}`, title: [baslik], ISSN });
    const s = crossrefAyristir(
      crossref(makale("birinci", ["2148-6646"]), makale("ikinci", ["2602-3911"]), makale("ikisi", ["2602-3911", "2148-6646"]), makale("obur", ["2636-7734", "9999-9999"]), makale("listede yok", ["1304-1045"]), makale("alansız", undefined), makale("bozuk alan", "2636-7734"), makale("bozuk öge", [null, 26367734])),
      [CROSSREF, iki],
    );
    expect(s.kayitlar.map((k) => [k.baslik, k.dergi])).toEqual([["birinci", iki.ad], ["ikinci", iki.ad], ["ikisi", iki.ad], ["obur", CROSSREF.ad]]);
    expect(s.gelen).toBe(8);
    expect(s.kimlikler).toHaveLength(8); // atılan kayıtlar da ilerleme sayılır: kaynağın toplamına dâhildirler
    expect(s).toMatchObject({ sahipsiz: 4, doisiz: 0 });
    expect(s.issnler).toEqual(["2148-6646", "2602-3911", "2636-7734", "9999-9999", "1304-1045"]);
  });

  test("kapak_suzgeci_kaydin_kendi_dergisinin_adiyla_calisir", () => {
    const obur: Dergi = { ad: "Adalet Dergisi", issn: ["1011-730X"], kaynak: "crossref" };
    const baslik = "Adalet Dergisi Sayı 70 Kapak";
    const s = crossrefAyristir(crossref({ DOI: "10.1234/a", title: [baslik], ISSN: ["1011-730x"] }, { DOI: "10.1234/b", title: [baslik] }), [CROSSREF, obur]);
    expect(s.kayitlar.map((k) => k.doi)).toEqual(["10.1234/b"]); // «Adalet Dergisi» yalnız kendi kapağında düşülür
    expect(s.issnler).toEqual(["1011-730X", "2636-7734"]); // küçük `x` de tanınır
  });

  test("basliktaki_html_ve_varlik_temizlenir", () => {
    const basliklar = ["  <i>Culpa in Contrahendo</i> &amp; Sorumluluk\n  Hukuku ", "Kişilik &amp;amp; Hak", "Satış&lt;b&gt; Sözleşmesi&lt;/b&gt;", "Türk Borçlar Kanunu’nun 344. Maddesi"];
    const { kayitlar } = crossrefAyristir(crossref(...basliklar.map((b, i) => ({ DOI: `10.1234/${i}`, title: [b] }))), [CROSSREF]);
    expect(kayitlar.map((k) => k.baslik)).toEqual(["Culpa in Contrahendo & Sorumluluk Hukuku", "Kişilik & Hak", "Satış Sözleşmesi", "Türk Borçlar Kanunu’nun 344. Maddesi"]);
  });

  test("iki_dilli_baslik_birlikte_tutulur", () => {
    const { kayitlar } = crossrefAyristir(crossref({ DOI: "10.1234/a", title: ["Cezai Şart", "Penalty Clause", "Cezai Şart"] }), [CROSSREF]);
    expect(kayitlar[0]!.baslik).toBe("Cezai Şart / Penalty Clause");
  });

  test("basliksiz_ve_kapak_kaydi_atlanir", () => {
    const atlanan = [undefined, [], [""], ["<i> </i>"], ["Kapak"], ["KAPAK VE İÇİNDEKİLER"], ["İçindekiler / Contents"], ["Cilt 76 Sayı 2"], ["Front Matter"], ["Editörden"], ["Yayın Kurulu"], ["İstanbul Hukuk Mecmuası Cilt: 76, Sayı: 2 Kapak"], ["EDITORIAL"], ["CİLT II SAYI IV"]];
    const kalan = [["Kapak Hesabı Yönetimi"], ["Dil"], ["Adalet"], ["Hukuk Mecmuası Üzerine"]];
    const { kayitlar } = crossrefAyristir(crossref(...[...atlanan, ...kalan].map((title, i) => ({ DOI: `10.1234/${i}`, title }))), [CROSSREF]);
    expect(kayitlar.map((k) => k.baslik)).toEqual(kalan.map((b) => b[0]));
  });

  test("eksik_alanlar_null_kalir_uydurulmaz", () => {
    const { kayitlar } = crossrefAyristir(crossref({ DOI: "10.1234/a", title: ["Başlık"], volume: " ", published: { "date-parts": [[null]] } }), [CROSSREF]);
    expect(kayitlar[0]).toMatchObject({ yazarlar: [], yil: null, cilt: null, sayi: null, lisans: null });
  });

  test("kurum_yazari_ve_eksik_ad", () => {
    const author = [{ name: "Deneme Enstitüsü" }, { family: "Yazar9" }, { given: "Deneme9", family: "Yazar9", affiliation: [{ name: "Gizli Kurum" }] }, {}];
    expect(crossrefAyristir(crossref({ DOI: "10.1234/a", title: ["Başlık"], author }), [CROSSREF]).kayitlar[0]!.yazarlar).toEqual(["Deneme Enstitüsü", "Yazar9", "Deneme9 Yazar9"]);
  });

  test("lisans_adi_adresten_okunur", () => {
    const lisans = (...URLler: string[]) => crossrefAyristir(crossref({ DOI: "10.1234/a", title: ["Başlık"], license: URLler.map((URL) => ({ URL })) }), [CROSSREF]).kayitlar[0]!.lisans;
    expect(lisans("https://creativecommons.org/licenses/by-nc/4.0/")).toBe("CC BY-NC 4.0");
    expect(lisans("https://yayinci.example/kosullar", "http://creativecommons.org/licenses/by/4.0")).toBe("CC BY 4.0");
    expect(lisans("https://yayinci.example/kosullar")).toBe("https://yayinci.example/kosullar");
  });

  test("doi_linki_kodlanir_ve_bozuk_doi_atlanir", () => {
    const { kayitlar } = crossrefAyristir(crossref({ DOI: "10.1234/a<b>#c?d%e", title: ["Birinci"] }, { DOI: "10.1234/a b", title: ["İkinci"] }, { DOI: null, title: ["Üçüncü"] }), [CROSSREF]);
    expect(kayitlar.map((k) => k.link)).toEqual(["https://doi.org/10.1234/a%3Cb%3E%23c%3Fd%25e"]);
    expect(kayitlar[0]!.doi).toBe("10.1234/a<b>#c?d%e");
  });

  test("ozet_gelse_de_alinmaz", () => {
    const cikti = crossrefAyristir(crossref({ DOI: "10.1234/a", title: ["Başlık"], abstract: "<jats:p>SENTETIK OZET</jats:p>" }), [CROSSREF]);
    expect(cikti.kayitlar).toHaveLength(1);
    expect(JSON.stringify(cikti)).not.toMatch(/OZET|abstract/);
  });

  test("bozuk_yanit_firlatir", () => {
    for (const bozuk of [null, "metin", [], {}, { status: "failed", message: { items: [] } }, { status: "ok", message: {} }, { status: "ok", message: { items: "x", "total-results": 1 } }, { status: "ok", message: { items: [] } }]) {
      expect(() => crossrefAyristir(bozuk, [CROSSREF]), JSON.stringify(bozuk)).toThrow("crossref_yaniti_bozuk");
    }
  });
});

describe("doajAyristir", () => {
  test("doaj_ornegi_kunyeye_doner", () => {
    const { kayitlar, gelen, toplam } = doajAyristir(doajOrnegi, DOAJ);
    expect({ gelen, toplam }).toEqual({ gelen: 3, toplam: 300 });
    expect(kayitlar).toHaveLength(3);
    expect(kayitlar[2]).toEqual({
      baslik: "Narrow MFN Clauses from Competition Law and Economics Prespective",
      yazarlar: ["Deneme7 Yazar7", "Deneme8 Yazar8"],
      dergi: "İstanbul Hukuk Mecmuası",
      yil: 2022,
      cilt: "80",
      sayi: "1",
      doi: "10.26650/mecmua.2022.80.1.0004",
      link: "https://doi.org/10.26650/mecmua.2022.80.1.0004",
      lisans: null,
      kaynak: "doaj",
    });
    // DOI'siz makalenin linki tam metin adresidir.
    expect(kayitlar[1]).toMatchObject({ doi: null, link: "https://cdn.istanbul.edu.tr/file/JTA6CLJ8T5/32D90B15E84E45E187DB3E2066AA944B" });
    for (const k of kayitlar) expect(DoktrinKunyesi.parse(k)).toEqual(k);
  });

  test("doaj_ozeti_hicbir_alanda_yok", () => {
    expect(JSON.stringify(doajOrnegi)).toContain("SENTETIK OZET METNI");
    const cikti = JSON.stringify(doajAyristir(doajOrnegi, DOAJ));
    expect(cikti).not.toMatch(/SENTETIK OZET|abstract|keywords|discrimination against children/);
  });

  test("http_linki_alinmaz", () => {
    const link = (url: unknown) => [{ type: "fulltext", url }];
    const { kayitlar } = doajAyristir(
      doaj(
        makale({ link: link("http://dergi.example/1") }, "a".repeat(32)),
        makale({ link: [...link("javascript:alert(1)"), ...link("https://dergi.example/2")] }),
        makale({ link: link("https://ad:parola@dergi.example/3") }, "kimlik değil"),
      ),
      DOAJ,
    );
    // Birincisinde DOAJ'ın kendi makale sayfasına düşülür; üçüncüsünde kullanılabilir hiçbir adres yoktur.
    expect(kayitlar.map((k) => k.link)).toEqual([`https://doaj.org/article/${"a".repeat(32)}`, "https://dergi.example/2"]);
  });

  test("doi_oneki_atilir_ve_dergi_lisansi_okunur", () => {
    const { kayitlar } = doajAyristir(doaj(makale({ identifier: [{ type: "doi", id: "https://doi.org/10.1234/ABC" }], journal: { license: [{ type: "CC BY-NC" }] } })), DOAJ);
    expect(kayitlar[0]).toMatchObject({ doi: "10.1234/ABC", link: "https://doi.org/10.1234/ABC", lisans: "CC BY-NC" });
  });

  test("basliksiz_ve_kapak_kaydi_atlanir", () => {
    expect(doajAyristir(doaj(makale({ title: null }), makale({ title: "İçindekiler" }), null), DOAJ)).toEqual({ kayitlar: [], gelen: 3, toplam: 3 });
  });

  test("bozuk_yanit_firlatir", () => {
    for (const bozuk of [null, [], {}, { total: 3 }, { total: "3", results: [] }, { results: [] }, { status: "error", error: "x" }]) {
      expect(() => doajAyristir(bozuk, DOAJ), JSON.stringify(bozuk)).toThrow("doaj_yaniti_bozuk");
    }
  });
});

describe("izin_listesi", () => {
  /** ISO 3297 denetim hanesi: yazım hatası olan bir ISSN başka derginin künyelerini getirirdi. */
  const denetimHanesiDogru = (issn: string): boolean => {
    const h = issn.replace("-", "");
    const toplam = [...h.slice(0, 7)].reduce((t, r, i) => t + (8 - i) * Number(r), 0);
    return "0123456789X"[(11 - (toplam % 11)) % 11] === h[7];
  };

  test("issn_bicimi_gecerli_ve_kaynak_icinde_tekrarsiz", () => {
    for (const kaynak of ["crossref", "doaj"] as const) {
      const dergiler = DERGILER.filter((d) => d.kaynak === kaynak);
      const issnler = dergiler.flatMap((d) => d.issn);
      for (const i of issnler) expect(/^[0-9]{4}-[0-9]{3}[0-9X]$/.test(i) && denetimHanesiDogru(i), i).toBe(true);
      expect(new Set(issnler).size).toBe(issnler.length);
      expect(new Set(dergiler.map((d) => d.ad)).size).toBe(dergiler.length);
      for (const d of dergiler) expect(d.issn.length, d.ad).toBeGreaterThan(0);
    }
    expect(DERGILER.filter((d) => d.kaynak === "crossref")).toHaveLength(54);
    expect(DERGILER.filter((d) => d.kaynak === "doaj")).toHaveLength(12);
  });

  test("doajda_makalesi_olmayan_dergi_yok: Selçuk 2548-1177 orada 0 makaledir, her ay düşerdi", () => {
    expect(DERGILER.flatMap((d) => d.issn)).not.toContain("2548-1177");
    expect(DERGILER.filter((d) => d.ad === "Selçuk Üniversitesi Hukuk Fakültesi Dergisi")).toEqual([{ ad: "Selçuk Üniversitesi Hukuk Fakültesi Dergisi", issn: ["1306-8075"], kaynak: "crossref" }]);
  });

  test("ilahiyat_ve_ilgisiz_dergi_yok", () => {
    for (const d of DERGILER) expect(d.ad).not.toMatch(/islam|ilahiyat|şeriat|fıkıh/iu);
    for (const d of DERGILER) expect(d.ad).not.toContain("İslam");
    const issnler = new Set(DERGILER.flatMap((d) => d.issn));
    for (const cikarilan of ["1304-1045", "2667-6575", "2587-232X", "2147-8279", "2667-5455", "2757-8399", "2791-9730", "2667-4939"]) expect(issnler.has(cikarilan), cikarilan).toBe(false);
  });
});
