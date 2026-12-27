// AB işleminin metni (Tur 22): HTML → bölümlü metin (`src/kaynak/ab-metni.ts`), bölüm seçimi (`src/resmi-veri/ab-bolumleri.ts`), uyarlayıcının `getir`i ve araç. Ağ sahtedir; metinlerin ve kişilerin hepsi uydurmadır,
// yalnız HTML düzeni (sınıf ve kimlik adları) CELLAR'ın 26 Aralık 2026'da okunan yanıtlarından gelir.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../../src/araclar/baglam";
import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { CagriIstegi } from "../../../src/bekci";
import { abMetniOku, atamaMi, kisisiz } from "../../../src/kaynak/ab-metni";
import { cellarAdaptoru, metinSorgusu } from "../../../src/kaynak/adaptorler/cellar";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { saklanabilirMi } from "../../../src/kaynak-onbellek";
import { manifestler, type Manifestler } from "../../../src/manifestler";
import { abBolumleri, abGerekceIsterMi, abIcindekiler, abOzutu, abSorgusu } from "../../../src/resmi-veri/ab-bolumleri";
import { abUyarilari } from "../../../src/resmi-veri/kaynaklar";
import type { Belge, ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { html, istemciYap, jsonYanit, sahteAg, type SahteIstek, type SahteIsleyici } from "../yardimci";

// --- uydurma metinler ------------------------------------------------------------------------------------------------

const sayfa = (govde: string): string => `<?xml version="1.0"?><html><head><title>x</title><style>p{}</style></head><body>${govde}</body></html>`;
const maddeOj = (no: string, ad: string, ...paragraflar: string[]): string =>
  `<div class="eli-subdivision" id="art_${no}"><p class="oj-ti-art">Article ${no}</p><div class="eli-title" id="art_${no}.tit_1"><p class="oj-sti-art">${ad}</p></div>${paragraflar.map((p) => `<p class="oj-normal">${p}</p>`).join("")}</div>`;
const gerekce = (no: number, metin: string): string =>
  `<div class="eli-subdivision" id="rct_${no}"><table><tr><td><p class="oj-normal">(${no})</p></td><td><p class="oj-normal">${metin}</p></td></tr></table></div>`;
const ILK_HTML = sayfa(
  `<div class="eli-main-title"><p class="oj-doc-ti">REGULATION (EU) 2030/1 on sample matters</p></div><div class="eli-subdivision" id="pbl_1"><p class="oj-normal">Having regard to the sample,</p>${gerekce(1, "Samples matter.")}${gerekce(2, "The erasure of samples should be possible.")}</div>` +
    `<div id="enc_1"><div id="cpt_I"><p class="oj-ti-section-1">CHAPTER I</p><div class="eli-title"><p class="oj-ti-section-2">General provisions</p></div>` +
    maddeOj("1", "Subject matter", "1.&#160;&#160;This Regulation lays down rules on samples.") +
    maddeOj("2", "Right to erasure (‘right to be forgotten’)", "The holder shall have the right to erasure of a sample.") +
    `</div>` +
    maddeOj("87", "Processing of the national identification number", "Member States may further determine the conditions for the processing of a national identification number. The date of birth is not an identification number.") +
    `<div class="eli-subdivision" id="fnp_1"><p class="oj-normal">Done at Brussels, 1 January 2030.</p></div></div><hr class="oj-note"/><p class="oj-note">(1) OJ C 1, 1.1.2030, p. 1.</p>` +
    `<div class="eli-container" id="anx_I"><p class="oj-doc-ti">ANNEX I</p><p class="oj-ti-grseq-1">Form: name, date of birth, passport number</p><p class="oj-normal">Fill in the form.</p></div>`,
);
const maddeYeni = (no: string, ad: string, metin: string): string =>
  `<div class="eli-subdivision" id="art_${no}"><p class="title-article-norm">Article ${no}</p><div class="eli-title" id="art_${no}.tit_1"><p class="stitle-article-norm">${ad}</p></div><div class="norm"><span class="no-parag">1.  </span><div class="norm inline-element">${metin}</div></div></div>`;
const YENI_HTML = sayfa(
  `<p class="title-doc-first">REGULATION (EU) 2030/1 on sample matters</p><p class="modref">►M1</p>${maddeYeni("1", "Subject matter", "Consolidated ►M1 wording ◄ of the first article.")}${maddeYeni("2", "Right to erasure", "Consolidated erasure.")}` +
    `<div class="eli-container" id="anx_I"><p class="title-annex-1">ANNEX I</p><p class="norm">Consolidated annex.</p></div>`,
);
const ESKI_HTML = sayfa(
  `<h1>31995L0046</h1><p>Directive 95/1/EC on old samples</p><p>THE EUROPEAN PARLIAMENT AND THE COUNCIL,</p><p>(1) Whereas samples are old;</p><p>HAVE ADOPTED THIS DIRECTIVE:</p><p>CHAPTER I</p><p>GENERAL PROVISIONS</p><p>Article 1</p><p>Object of the Directive</p><p>1. Member States shall protect samples.</p><p>Article 2</p><p>This article has no title; it has text.</p><p>Done at Luxembourg, 1 January 1995.</p>`,
);
/** 269/2014 düzeninde: başlığı yaptırım, eki kişi listesi. Kişi uydurmadır. */
const KISI = "Örnek KİŞİOĞLU";
const YAPTIRIM_BASLIGI = "Council Regulation (EU) No 1/2030 concerning restrictive measures in respect of sample actions";
const YAPTIRIM_HTML = sayfa(
  `<p class="oj-doc-ti">${YAPTIRIM_BASLIGI}</p><div id="pbl_1">${gerekce(1, `Mr ${KISI} supported the actions.`)}</div>` +
    maddeOj("1", "Definitions", "‘Funds’ means financial assets of every kind.") +
    maddeOj("2", "Freezing", "All funds belonging to the natural persons listed in Annex I shall be frozen.") +
    maddeOj("3", "Amendment", `The entry for ${KISI} is deleted.`) +
    `<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p><p class="oj-doc-ti">List of natural and legal persons</p><table><tr><td><p>1.</p></td><td><p>${KISI}</p></td><td><p>Date of birth: 1.1.1960</p></td></tr></table></div>`,
);
const metniOku = (h: string): string => abMetniOku(h)!;

// --- HTML → metin ----------------------------------------------------------------------------------------------------

describe("abMetniOku", () => {
  test("üç düzende de bölümler tanınır", () => {
    const basliklar = (h: string): string[] => abBolumleri(metniOku(h)).map((b) => b.baslik);
    expect(basliklar(ILK_HTML)).toEqual(["Preamble", "CHAPTER I — General provisions", "Article 1 — Subject matter", "Article 2 — Right to erasure (‘right to be forgotten’)", "Article 87 — Processing of the national identification number", "Final part", "Notes", "ANNEX I"]);
    expect(basliklar(YENI_HTML)).toEqual(["Article 1 — Subject matter", "Article 2 — Right to erasure", "ANNEX I"]);
    expect(basliklar(ESKI_HTML)).toEqual(["Preamble", "CHAPTER I — GENERAL PROVISIONS", "Article 1 — Object of the Directive", "Article 2", "Final part"]);
  });

  test("numara hücresi metniyle birleşir, değişiklik imleri atılır, baştaki # başlık sayılmaz", () => {
    expect(metniOku(ILK_HTML)).toContain("(2) The erasure of samples should be possible.");
    expect(metniOku(YENI_HTML)).toContain("1. Consolidated wording of the first article.");
    expect(metniOku(YENI_HTML)).not.toMatch(/[►◄▼]/);
    expect(metniOku(sayfa("<p>## Article 9</p>"))).toBe("\\## Article 9");
  });

  test("yarım gelen gövde metin sayılmaz", () => {
    for (const h of [ILK_HTML.slice(0, -20), ILK_HTML.slice(0, 900), "", "düz metin"]) expect(abMetniOku(h)).toBeNull();
  });

  test("kimliksiz sınıflı düzen (2003–2013): ek ve giriş satırından tanınır, son madde eki yutmaz", () => {
    const h = sayfa(
      '<p class="doc-ti">REGULATION (EC) No 1/2010</p><p class="normal">THE EUROPEAN PARLIAMENT AND THE COUNCIL OF THE EUROPEAN UNION,</p><p class="normal">(1) Samples matter.</p><p class="normal">(2) Samples are old.</p>' +
        '<p class="ti-art">Article 1</p><p class="sti-art">Scope</p><p class="normal">Samples.</p><p class="ti-art">Article 2</p><p class="normal">Last article.</p><p class="normal">Done at Brussels, 1 January 2010.</p><p class="note">(1) OJ C 1.</p>' +
        '<p class="doc-ti">ANNEX I</p><p class="doc-ti">Forms</p><p class="normal">First form.</p><p class="doc-ti">ANNEX II</p><p class="normal">Second form.</p>',
    );
    const metin = metniOku(h);
    expect(abBolumleri(metin).map((b) => b.baslik)).toEqual(["Preamble", "Article 1 — Scope", "Article 2", "Final part", "Notes", "ANNEX I — Forms", "ANNEX II"]);
    expect(abOzutu(metin, "article 2").metin).toBe("## Article 2\nLast article.");
    expect(abOzutu(metin, "recital 2").metin).toBe("Recital (2) Samples are old.");
    expect(abOzutu(metin, "annex I").metin).toContain("First form.");
  });

  test("eski düzende adı aynı satırda olan bölüm tanınır (95/46)", () => {
    const metin = metniOku(sayfa("<p>CHAPTER I GENERAL PROVISIONS </p><p>Article 1</p><p>x.</p><p>CHAPTER II GENERAL RULES ON THE LAWFULNESS OF SAMPLES</p><p>SECTION I</p><p>PRINCIPLES</p><p>Article 2</p><p>Chapter II applies to samples.</p>"));
    expect(abBolumleri(metin).map((b) => b.baslik)).toEqual(["CHAPTER I — GENERAL PROVISIONS", "Article 1", "CHAPTER II — GENERAL RULES ON THE LAWFULNESS OF SAMPLES", "SECTION I — PRINCIPLES", "Article 2"]);
  });

  test("birleştirilmiş metinde silinen bent çizgi olarak değil, sözle yazılır", () => {
    const metin = metniOku(YENI_HTML.replace("Consolidated erasure.", '</div><p class="norm"><a class="arrow">▼M2</a> —————</p><div class="norm">Kept.'));
    expect(metin).toContain("[bu bent bu sürümde silinmiş]");
    expect(metin).not.toContain("———");
  });

  test("hiç başlığı olmayan uzun eski metin de tek geçişte okunur", () => {
    const h = sayfa("<p>plain sample line of text</p>".repeat(60_000));
    const bas = performance.now();
    expect(metniOku(h).length).toBeGreaterThan(1_500_000);
    expect(performance.now() - bas).toBeLessThan(2_500); // karesel tarama burada 18 sn sürüyordu
  });

  test("1,5 MB'lık metin tek geçişte okunur", () => {
    const buyuk = sayfa(Array.from({ length: 3_000 }, (_, i) => maddeOj(String(i + 1), "Sample", `${"sample words <span>and</span> &amp; more ".repeat(9)}`)).join(""));
    expect(buyuk.length).toBeGreaterThan(1_500_000);
    const bas = performance.now();
    expect(abBolumleri(metniOku(buyuk))).toHaveLength(3_000);
    expect(performance.now() - bas).toBeLessThan(2_000); // karesel davranışı yakalar; ölçülen süre bunun onda birinden az
  });
});

// --- kişi listesi ----------------------------------------------------------------------------------------------------

describe("kisisiz", () => {
  test("maddede kimlik numarası ya da doğum tarihi sözü geçmesi hiçbir şeyi kapatmaz; boş form eki de kalır", () => {
    const metin = metniOku(ILK_HTML);
    expect(kisisiz(metin, "Regulation (EU) 2030/1 on sample matters")).toEqual({ metin, cikan: [] });
  });

  test("yaptırım işleminde izin listesi: yalnız başlık ile kişi izi taşımayan maddeler kalır", () => {
    const s = kisisiz(metniOku(YAPTIRIM_HTML), YAPTIRIM_BASLIGI)!;
    expect(s.cikan).toEqual(["Article 3", "giriş gerekçeleri", "ekler"]);
    expect(s.metin).not.toContain("KİŞİOĞLU");
    expect(s.metin).not.toMatch(/1960/);
    for (const kalan of ["## Article 1 — Definitions", "financial assets of every kind", "## Article 2 — Freezing", "## ANNEX I\n[Bu bölüm verilmedi"]) expect(s.metin).toContain(kalan);
  });

  /** `ek`: maddelerden sonra gelen HTML. */
  const yaptirim = (ek: string, bas = ""): { metin: string; cikan: string[] } =>
    kisisiz(metniOku(sayfa(`<p class="oj-doc-ti">${YAPTIRIM_BASLIGI}</p>${bas}${maddeOj("1", "Freezing", "All funds of the persons listed in Annex I shall be frozen.")}${ek}`)), YAPTIRIM_BASLIGI)!;
  const oteki = (ek: string, bas = ""): { metin: string; cikan: string[] } => kisisiz(metniOku(sayfa(`<p class="oj-doc-ti">REGULATION (EU) 2030/1 on sample matters</p>${bas}${maddeOj("1", "Scope", "This Regulation applies to samples.")}${ek}`)), "Regulation (EU) 2030/1 on sample matters")!;
  const bolum = (ad: string): string => `<p class="oj-ti-section-1">${ad}</p>`;
  const p = (m: string): string => `<p class="oj-normal">${m}</p>`;
  const SADE_AD = "Örnekil Denemeoğlu"; // kalıba uymayan yazım: ancak bölümün kendisi verilmezse görünmez
  const KUNYELI = `${SADE_AD}, date of birth: 1.1.1961`;

  test("ekin içindeki PART başlığı eki bölmez", () => {
    const ek = `<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${bolum("PART A")}${p(SADE_AD)}${bolum("PART B")}${p(KUNYELI)}</div>`;
    expect(yaptirim(ek).metin).not.toContain("Denemeoğlu");
    expect(oteki(ek).metin).not.toContain("Denemeoğlu");
    expect(oteki(ek)).toMatchObject({ cikan: ["ANNEX I"], metin: expect.stringContaining("applies to samples") });
    expect(abOzutu(metniOku(sayfa(maddeOj("1", "Scope", "x") + ek)), "annex I").metin).toContain("PART B"); // kişisiz işlemde ek bütün okunur
  });

  test("anx_ bloğu başlığı ANNEX olmasa da ektir; başlığındaki ad cikan'a yazılmaz", () => {
    for (const baslik of ["List of persons and bodies", SADE_AD]) {
      const ek = `<div id="anx_1"><p class="oj-doc-ti">${baslik}</p>${p(KUNYELI)}</div>`;
      for (const s of [yaptirim(ek), oteki(ek)]) expect(JSON.stringify(s)).not.toContain("Denemeoğlu");
      expect([yaptirim(ek).cikan, oteki(ek).cikan]).toEqual([["ekler"], ["ANNEX"]]);
    }
  });

  test("ilk bölümden önceki metin denetimsiz verilmez", () => {
    const giris = `${p("Having regard to the sample,")}${p(`(1) ${SADE_AD} supported the actions.`)}`;
    expect(yaptirim("", giris)).toMatchObject({ cikan: ["giriş gerekçeleri"], metin: expect.not.stringContaining("Denemeoğlu") });
    expect(yaptirim("", p(SADE_AD))).toMatchObject({ metin: expect.not.stringContaining("Denemeoğlu") }); // giriş gibi de başlamıyor
    expect(oteki("", p(KUNYELI)).metin).not.toContain("Denemeoğlu");
    expect(oteki("", giris)).toMatchObject({ cikan: [], metin: expect.stringContaining("(1) Örnekil") }); // künyesi yok: olağan gerekçedir
  });

  test("anx_ kimliği olmayan sınıflı düzende ek satırından tanınır", () => {
    for (const baslik of ["ANNEX I", "ANNEX", "ANNEX I LIST OF PERSONS"]) {
      const ek = `<p class="oj-doc-ti">${baslik}</p>${p(KUNYELI)}`;
      expect(abBolumleri(metniOku(sayfa(maddeOj("1", "Scope", "x") + ek))).at(-1), baslik).toMatchObject({ tur: "ek" });
      for (const s of [yaptirim(ek), oteki(ek)]) expect(s.metin, baslik).toMatch(/^(?![^]*Denemeoğlu)[^]*Article 1/);
    }
  });

  test("yaptırım işleminde maddeden başka hiçbir bölüm verilmez: son bölüm, not, bölüm gövdesi, ekten sonraki madde", () => {
    const s = yaptirim(
      `${bolum("CHAPTER II")}${p(SADE_AD)}<div id="fnp_1">${p(`Done at Brussels. ${SADE_AD}`)}</div><p class="oj-note">(1) ${SADE_AD}</p><div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${maddeOj("9", SADE_AD, SADE_AD)}</div>`,
    );
    expect(s.metin).not.toContain("Denemeoğlu");
    expect(s.cikan).toEqual(["ekler", "öbür bölümler"]);
    expect(s.metin).toContain("shall be frozen");
  });

  test.each([
    ["küçük harfli Annex satırı", "<p>Annex I</p><p>Örnekil Denemeoğlu</p>"],
    ["Annex adıyla aynı satırda", "<p>Annex I – List of persons</p><p>Örnekil Denemeoğlu</p>"],
    ["başlıksız liste", "<p>List of persons referred to in Article 1</p><p>Örnekil Denemeoğlu</p>"],
    ["APPENDIX", "<p>APPENDIX</p><p>Örnekil Denemeoğlu</p>"],
    ["hiç başlık yok", "<p>1.</p><p>Örnekil bin Denemeoğlu</p>"],
    ["hücrede ad", "<table><tr><td><p>1.</p></td><td><p>Örnekil Denemeoğlu</p></td><td><p>supported the actions</p></td></tr></table>"],
    ["ekte madde", "<p>APPENDIX</p><p>x</p><p>Article 5</p><p>Funds of Örnekil Denemeoğlu shall be frozen.</p>"],
    ["kimlik section etiketinde", '<section id="anx_I"><p>Örnekil Denemeoğlu</p></section>'],
    ["kimlik tek tırnaklı", "<div id='anx_I'><p>Örnekil Denemeoğlu</p></div>"],
  ])("tanınmayan ek son maddeye yapışıp verilmez: %s", (_ad, ek) => {
    const ESKI = "<p>Article 1</p><p>All funds of the persons listed in Annex I shall be frozen.</p><p>Article 2</p><p>This Regulation shall enter into force tomorrow.</p>";
    for (const govde of [ESKI, maddeOj("1", "Freezing", "All funds shall be frozen.") + maddeOj("2", "Entry", "This Regulation shall enter into force tomorrow.")]) {
      const s = kisisiz(metniOku(sayfa(govde + ek)), YAPTIRIM_BASLIGI)!;
      expect(s.metin).not.toContain("Denemeoğlu");
      expect(s.metin).toContain("shall be frozen");
      expect(s.cikan.length).toBeGreaterThan(0);
      const olagan = kisisiz(metniOku(sayfa(govde + ek.replaceAll("</p>", ", date of birth 1.1.1961</p>"))), "Regulation (EU) 2030/1 on sample matters")!;
      if (/annex|appendix|list of|anx_/i.test(ek)) expect(olagan.metin).not.toContain("1961");
    }
  });

  test.each([
    ["cümlenin içinde", "", "Annex I is amended by deleting the name Örnekil Denemeoğlu."],
    ["parçacıklı ad", "", "The funds of Örnekil bin Denemeoğlu shall be released."],
    ["virgüllü kayıt", "", "1. Örnekil Denemeoğlu, former minister"],
    ["maddenin adında", "Örnekil Denemeoğlu", "The funds shall be frozen."],
    ["tek sözcük", "", "Denemeoğlu"],
    ["soyadı, ad", "", "The entry Doe, John is deleted."],
    ["noktalı baş harf", "", "The funds of J. Doe shall be released."],
    ["listede olmayan parçacık", "", "The funds of Sidi ould Test shall be released."],
    ["cümle içinde tek soyadı", "", "The funds held by Doe shall be released."],
    ["cümle başında tek soyadı", "", "The funds are released. Doe shall be informed."],
    ["tırnak içinde", "", "The word ‘Doe’ is deleted."],
    ["büyük harfli", "", "The funds held by DOE shall be released."],
    ["büyük harfi içeride", "", "The funds held by al-Doe and d’Doe shall be released."],
    ["ay adıyla aynı ad", "", "The funds held by April shall be released."],
    ["olağan sözcükle aynı ad", "", "The funds held by Any shall be released."],
    ["ayrık aksanlı", "", "The funds held by E\u0301rnek shall be released."],
    ["Kiril", "", "The funds held by пример shall be released."],
    ["Arap harfli", "", "The funds held by مثال shall be released."],
    ["tek soyadı maddenin adında", "Release of Doe", "The funds shall be released."],
  ])("yaptırım işleminde adı düz yazıyla geçen madde de düşer: %s", (_ad, baslik, cumle) => {
    const s = yaptirim(maddeOj("2", baslik || "Amendment", cumle));
    expect(s.cikan).toEqual(["Article 2"]);
    expect(s.metin).not.toMatch(/Denemeoğlu|Doe|DOE|Test|April|Any|rnek|пример|مثال/u);
  });

  test.each([
    ["tarih ve Romen sayısı", "By way of derogation from Article 2(1), and from Annexes II and XIV, the competent authorities may authorise payments due under contracts concluded before 17 March 2030. This Regulation applies from May 2030. Such information may include passport and ID card numbers."],
    ["cümle başları", "(a) Where necessary, it applies. (b) No claims shall be satisfied; any person may ask. ‘Funds’ means assets. Without prejudice to Regulation (EU) No 1/2030, all Member States’ authorities shall act."],
    ["öbekler", "The High Representative of the Union for Foreign Affairs and Security Policy, the Court of Justice and the European Central Bank apply Council Common Position 2030/1/CFSP, the Common Military List and the Combined Nomenclature (OJ L 12, 17.3.2030, p. 1)."],
    ["tanım maddesi", "(a) ‘claim’ means any claim listed in the Memorandum of Association. Failure to comply is a breach. The European Central Bank and Central Securities Depositories report."],
    ["ülke ve kurum", "The Russian Federation, Ukraine, Crimea and Sevastopol are third territories. The Commission’s website and the COUNCIL REGULATION apply within the Union."],
  ])("yaptırım işleminde kapalı listedeki sözler maddeyi düşürmez: %s", (_ad, cumle) => {
    expect(yaptirim(maddeOj("2", "Entry into force", cumle)).cikan).toEqual([]);
  });

  test("eski düzende iki noktayla biten kişi listesi satırı ek sayılır, son maddeye yapışmaz", () => {
    const s = kisisiz(metniOku(sayfa("<p>Article 1</p><p>All funds shall be frozen.</p><p>Article 2</p><p>This Regulation shall apply.</p><p>List of persons referred to in Article 1:</p><p>1. the first person</p>")), YAPTIRIM_BASLIGI)!;
    expect(s.cikan).toEqual(["Article 2"]);
    expect(s.metin).not.toContain("the first person");
  });

  test("yaptırım işleminde ilk maddeden önceki kısa bölüm de adıyla söylenir", () => {
    expect(yaptirim("", p("Örnekil Denemeoğlu")).cikan).toEqual(["belgenin başı"]);
    expect(yaptirim("").cikan).toEqual([]);
  });

  test("verilmeyen gerekçeye «yok» denmez: nedeni ve sayısı yazar", () => {
    const giris = `<div class="eli-subdivision" id="pbl_1">${gerekce(1, "Samples matter.")}${gerekce(2, "The Council listed Örnekil Denemeoğlu.")}</div>`;
    const o = abOzutu(yaptirim("", giris).metin, "recital 2");
    expect(o.notlar.join(" ")).toMatch(/recital 2 verilmedi: .*kişi listesi.*2 giriş gerekçesi.*resmî bağlantı/);
    expect(`${o.metin}${o.notlar.join(" ")}`).not.toMatch(/gerekçesi yok|Denemeoğlu/);
    expect(o.uyarilar).toContain("sorgu_dar_olabilir");
    expect(abOzutu(yaptirim("", giris).metin, "zzz").notlar.join(" ")).not.toContain("gerekçesi yok");
    const olagan = oteki("", `<div class="eli-subdivision" id="pbl_1">${gerekce(1, `${KUNYELI}`)}</div>`);
    expect(abOzutu(olagan.metin, "recital 1").notlar.join(" ")).toMatch(/recital 1 verilmedi/);
  });

  test("verilmeyen madde ya da ek istenince uyarı düşer", () => {
    const { metin } = yaptirim(`${maddeOj("2", "Release", "The funds of Doe shall be released.")}<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${p(SADE_AD)}</div>`);
    for (const sorgu of ["article 2", "annex I", "madde 1 ve 2"]) expect(abOzutu(metin, sorgu).uyarilar, sorgu).toEqual(["sorgu_dar_olabilir"]);
    expect(abOzutu(metin, "article 1").uyarilar).toEqual([]);
  });

  test("doğum yılıyla kural koyan ek kişi listesi değildir", () => {
    const ek = (m: string): string => `<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${p(m)}</div>`;
    for (const m of ["Rules for persons born before 1 January 1950.", "persons born on or after 2 January 1957", "born between 1950 and 1960"]) expect(oteki(ek(m)).cikan).toEqual([]);
    expect(oteki(ek(`${SADE_AD}, born on 1 January 1950`)).cikan).toEqual(["ANNEX I"]);
  });

  test("ekonomik ilişki kısıtlaması da yaptırım işlemidir", () => {
    for (const ad of ["concerning certain specific restrictions on economic and financial relations with Sampleland", "interrupting or reducing, in part, economic relations with Sampleland"]) expect(kisisiz(metniOku(sayfa(`<p class="oj-doc-ti">Regulation ${ad}</p>${maddeOj("1", "Scope", "The funds shall be frozen.")}<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${p(SADE_AD)}</div>`)), `Regulation ${ad}`)!.cikan).toEqual(["ekler"]);
  });

  test("yaptırım işleminde kurum adları kişi sayılmaz", () => {
    const cumle = "Member States shall notify the European Commission and the High Representative. The Council shall inform the United Nations Security Council. Publication in the Official Journal of the European Union follows Council Decision 2030/1/CFSP.";
    expect(yaptirim(maddeOj("2", "Notification", cumle)).cikan).toEqual([]);
  });

  test("ANNEX satırı olup eki tanınmayan yaptırım işlemi hiç verilmez", () => {
    expect(kisisiz(metniOku(sayfa("<p>Article 1</p><p>All funds shall be frozen.</p><p>Article 2</p><p>Sample text.</p><p>ANNEX I. List of persons</p><p>Örnekil Denemeoğlu</p>")), YAPTIRIM_BASLIGI)).toBeNull();
  });

  test.each(["Council Regulation maintaining a freeze of funds in relation to former officials", "Council Regulation on the freezing of funds of former officials", "Common Position on the application of specific measures to combat terrorism"])("yaptırım başlığı: %s", (baslik) => {
    const s = kisisiz(metniOku(sayfa(maddeOj("1", "Freezing", "All funds shall be frozen.") + `<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${p(SADE_AD)}</div>`)), baslik)!;
    expect(s).toMatchObject({ cikan: ["ekler"], metin: expect.not.stringContaining("Denemeoğlu") });
  });

  test("kişi listesi diye adlanan ek her işlemde kapanır; başka liste kapanmaz", () => {
    for (const ad of ["LIST OF ARBITRATORS", "List of the members of the panel", "List of candidates"]) expect(oteki(`<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p><p class="oj-doc-ti">${ad}</p>${p(SADE_AD)}</div>`), ad).toMatchObject({ cikan: ["ANNEX I"], metin: expect.not.stringContaining("Denemeoğlu") });
    expect(oteki(`<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${bolum("PART A")}${p("List of individuals")}${p(SADE_AD)}</div>`).cikan).toEqual(["ANNEX I"]);
    for (const ad of ["List of Member States", "List of substances"]) expect(oteki(`<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p><p class="oj-doc-ti">${ad}</p>${p("The list of members shall be public.")}</div>`).cikan, ad).toEqual([]);
  });

  test("kişi sayan madde yaptırım işleminde verilmez; hiçbir maddesi kalmayan işlem hiç verilmez", () => {
    for (const cumle of [`The following persons are added to Annex I: ${SADE_AD}`, "The entry concerning ÖRNEKİL DENEMEOĞLU is replaced.", "ÖRNEKİL DENEMEOĞLU is deleted from Annex I."]) {
      expect(yaptirim(maddeOj("2", "Amendment", cumle)).cikan, cumle).toEqual(["Article 2"]);
      expect(kisisiz(metniOku(sayfa(maddeOj("1", "Amendment", cumle))), YAPTIRIM_BASLIGI), cumle).toBeNull();
    }
  });

  test("başka işlemde ekten sonraki her bölüm ekin parçasıdır", () => {
    const s = oteki(`<div id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${p(SADE_AD)}${maddeOj("1", "List", KUNYELI)}</div><div id="anx_II"><p class="oj-doc-ti">ANNEX II</p>${p("Sample form.")}</div>`);
    expect(s.metin).not.toContain("Denemeoğlu");
    expect([s.cikan, s.metin.includes("Sample form.")]).toEqual([["ANNEX I"], true]);
  });

  test("başka işlemde yalnız künye listeleyen ek düşer", () => {
    const h = ILK_HTML.replace("Fill in the form.", `${KISI}, born on 1 January 1961, passport No 1234567`);
    expect(kisisiz(metniOku(h), "Regulation on samples")).toMatchObject({ cikan: ["ANNEX I"] });
  });

  test("atama kararı ve maddeleri tanınmayan yaptırım işlemi hiç verilmez; atama usulü verilir", () => {
    const metin = metniOku(ILK_HTML);
    expect(kisisiz(metin, "Council Decision appointing a member of the Committee")).toBeNull();
    expect(kisisiz(metin, "Decision (EU) 2030/2 on the appointment of a judge")).toBeNull();
    expect(kisisiz(metin, "Council Decision (CFSP) 2030/3 extending the mandate of the European Union Special Representative for samples")).toBeNull();
    expect(kisisiz(metin, "Directive laying down harmonised rules on the appointment of legal representatives")).not.toBeNull();
    expect(kisisiz("Metin, maddesi yok.", YAPTIRIM_BASLIGI)).toBeNull();
  });

  test.each([
    ["Council Decision appointing a member and laying down rules on remuneration", true],
    ["Council Decision laying down the budget and appointing the members of the Board", true],
    ["Council Decision on the appointment of a judge, laying down rules on remuneration", true],
    ["Council Decision laying down transitional arrangements and on the appointment of a member", true],
    ["Council Decision laying down detailed rules and extending the mandate of the Head of Mission", true],
    ["European Parliament decision laying down rules and on the request for waiver of the immunity of a member", true],
    ["Council Decision appointing members and laying down their allowances", true],
    ["Council Decision replacing a member of the Committee of the Regions", true],
    ["Council Decision concerning the replacement of a member of the Management Board", true],
    ["Council Decision on the appointment and replacement of members of the Board", true],
    ["Commission Decision establishing the list of members of the Committee", true],
    ["Regulation laying down rules on the appointment and replacement of members of the Board", false],
    ["Commission Regulation on the replacement of Annex I", false],
    ["Council Decision nominating two members of the Board", true],
    ["Council Decision electing the President of the Committee", true],
    ["Commission Decision designating the members of the selection panel", true],
    ["Council Decision on the renewal of the term of office of a judge", true],
    ["Council Decision on the extension of the mandate of the Head of Mission", true],
    ["Regulation designating competent authorities of the Member States", false],
    ["Directive on the extension of the term of protection of sound recordings", false],
    ["Directive laying down harmonised rules on the appointment of legal representatives", false],
    ["Regulation laying down the rules and procedures for appointing members of advisory bodies", false],
    ["Regulation (EU) 2016/679 on the protection of natural persons", false],
  ])("atamaMi: %s → %s", (baslik, atama) => expect(atamaMi(baslik)).toBe(atama));
});

// --- bölüm seçimi ----------------------------------------------------------------------------------------------------

describe("ekin içindeki bölüm", () => {
  const METIN = ["# CHAPTER I — GENERAL", "## Article 1 — Scope", "Sample scope.", "# SECTION 1 — First", "## Article 2 — Terms", "Sample terms.", "## ANNEX I — Clauses", "### SECTION I", "### Clause 1", "First clause.", "### SECTION II – LOCAL LAWS", "### Clause 2", "Second clause.", "### Clause 3", "Third clause.", "## ANNEX VIII — Information", "### Section A — One", "Alpha.", "### Section C — Three", "Gamma.", "## Final part", "Done."].join("\n");

  test("belgede olmayan bölüm ekin içinde varsa o parça verilir, «yok» denmez", () => {
    const o = abOzutu(METIN, "section II");
    expect(o.metin).toBe("### SECTION II – LOCAL LAWS\n### Clause 2\nSecond clause.\n### Clause 3\nThird clause.");
    expect(o.notlar).toEqual(["SECTION II ANNEX I içinde, oradan verildi"]);
    expect(o.uyarilar).toEqual([]);
  });

  test.each(["annex VIII section C", "ek VIII section C", "section C annex VIII"])("%s: ek bütün verilir, bölümün orada olduğu yazar", (sorgu) => {
    const o = abOzutu(METIN, sorgu);
    expect(o.metin).toBe("## ANNEX VIII — Information\n### Section A — One\nAlpha.\n### Section C — Three\nGamma.");
    expect(o.notlar).toEqual(["SECTION C ANNEX VIII içinde"]);
    expect(o.uyarilar).toEqual([]);
  });

  test("harfli bölüm okunur; ekte de yoksa bulunamadı denir", () => {
    expect(abOzutu(METIN, "section A").metin).toBe("### Section A — One\nAlpha.");
    const yok = abOzutu(METIN, "annex VIII section B");
    expect(yok.metin).toContain("## ANNEX VIII");
    expect(yok.notlar).toEqual(["SECTION B istenen ekte bulunamadı"]);
    expect(abOzutu(METIN, "section V").notlar[0]).toBe("SECTION V bulunamadı: belgede SECTION 1, eklerde SECTION I, SECTION II, Section A, Section C var");
    expect(yok.uyarilar).toContain("sorgu_dar_olabilir");
  });

  test("birden çok ekte geçen bölümün ilki verilir, öbürleri adıyla yazar", () => {
    const o = abOzutu(`${METIN}\n## ANNEX IX — Other\n### Section C\nDelta.`, "section C");
    expect(o.metin).toBe("### Section C — Three\nGamma.");
    expect(o.notlar.join(" ")).toContain("ANNEX IX");
    expect(o.uyarilar).toContain("eslesme_belirsiz");
  });

  test("numarası aynı olan bölüm ile kısım birlikte okunur (chapter II section 2)", () => {
    const metin = ["# CHAPTER I — One", "# SECTION 2 — Alpha", "## Article 1", "A.", "# CHAPTER II — Two", "# SECTION 1 — Beta", "## Article 2", "B.", "# SECTION 2 — Gamma", "## Article 3", "C."].join("\n");
    expect(abSorgusu("chapter II section 2").istenen.map((x) => x.yazim)).toEqual(["CHAPTER II", "SECTION 2"]);
    expect(abOzutu(metin, "chapter II section 2").metin).toContain("SECTION 2 — Gamma (Article 3)");
    expect(abOzutu(metin, "chapter II section 2").metin).not.toContain("Article 2");
  });

  test("yazılan üst bölümde olmayan alt bölüm için ötekininki listelenmez", () => {
    const metin = ["# CHAPTER I — One", "## Article 1", "A.", "# CHAPTER II — Two", "# SECTION I — Beta", "## Article 2", "B.", "# CHAPTER III — Three", "# SECTION I — Gamma", "## Article 3", "C."].join("\n");
    const o = abOzutu(metin, "chapter I section I");
    expect(o.metin).toContain("# CHAPTER I — One (Article 1)");
    expect(o.metin).not.toMatch(/SECTION I —|Article [23]/);
    expect(o.notlar).toContain("CHAPTER I içinde SECTION I yok");
    expect(o.uyarilar).toEqual(["sorgu_dar_olabilir"]);
    expect(abOzutu(metin, "chapter III section I").metin).toContain("SECTION I — Gamma (Article 3)");
    expect(abOzutu(metin, "section I").uyarilar).toEqual(["eslesme_belirsiz"]);
  });

  test("Subsection, Section'ın içindedir; içindekilerde bölüm sayılmaz", () => {
    const metin = ["# CHAPTER III — One", "# SECTION 3 — Refusal", "# Subsection 1 — Recognition", "## Article 45", "A.", "# Subsection 2 — Enforcement", "## Article 46", "B.", "# SECTION 4 — Common", "## Article 47", "C."].join("\n");
    expect(abIcindekiler(metin)).toBe("CHAPTER III — One (Article 45–47)");
    expect(abOzutu(metin, "section 3").metin).toContain("SECTION 3 — Refusal (Article 45–46)");
  });

  test("azalan aralıkta ikinci sayı fıkradır", () => {
    expect(abSorgusu("article 6-1").istenen.map((x) => x.yazim)).toEqual(["Article 6"]);
    expect(abSorgusu("article 1-2").istenen.map((x) => x.yazim)).toEqual(["Article 1", "Article 2"]);
  });
});

describe("abOzutu", () => {
  const metin = metniOku(ILK_HTML);

  test.each([
    ["article 17", "madde", "17"],
    ["Madde 17", "madde", "17"],
    ["Art. 17", "madde", "17"],
    ["17. madde", "madde", "17"],
    ["article 6(1)(f)", "madde", "6"],
    ["annex III", "ek", "3"],
    ["ek III", "ek", "3"],
    ["annex 3", "ek", "3"],
    ["recital 47", "gerekce", "47"],
    ["gerekçe 47", "gerekce", "47"],
    ["clause 8", "hukum", "8"],
  ])("%s → %s %s", (sorgu, tur, no) => expect(abSorgusu(sorgu)).toMatchObject({ istenen: [{ tur, no }], kalan: "" }));

  test("numarasız sorguda bölüm çıkmaz; yalnız gerekçe ilk metni ister", () => {
    expect(abSorgusu("right to erasure")).toEqual({ istenen: [], fazla: [], kalan: "right to erasure" });
    expect(["recital 47", "madde 5 ve gerekçe 3", "article 47", "erasure"].map(abGerekceIsterMi)).toEqual([true, true, false, false]);
  });

  test("numarayla istenen madde başlığıyla ve bütün gelir, komşusu gelmez", () => {
    const s = abOzutu(metin, "madde 2");
    expect(s.metin).toMatch(/^## Article 2 — Right to erasure/);
    expect(s.metin).toContain("The holder shall have the right to erasure of a sample.");
    expect(s.metin).not.toMatch(/Article (?:1|87)\b/);
    expect(abOzutu(metin, "ek I").metin).toMatch(/^## ANNEX I\n[^]*Fill in the form\.$/);
    expect(abOzutu(metin, "recital 2").metin).toBe("Recital (2) The erasure of samples should be possible.");
  });

  test("olmayan bölümde hangilerinin olduğu yazar, başka bölüm onun yerine geçmez", () => {
    const s = abOzutu(metin, "article 95");
    expect(s.metin).toMatch(/^İçindekiler: /);
    expect(s.uyarilar).toEqual(expect.arrayContaining(["sorgu_dar_olabilir", "extract_eslesme_yok"]));
    expect(s.notlar.join()).toContain("Article 95 bulunamadı: belgede Article 1–87 var");
    expect(abOzutu(metin, "recital 9").notlar.join()).toContain("bu metinde 1–2 var");
    expect(abOzutu(metniOku(YENI_HTML), "recital 1").notlar.join()).toContain("numaralı giriş gerekçesi yok");
  });

  const madde = (no: string, ad = `Sample ${no}`): string => `## Article ${no} — ${ad}\nText of ${no}.\n`;
  const verilen = (s: { metin: string }): string[] => [...s.metin.matchAll(/^#{2,3} (Article \w+|ANNEX \w+|Clause \w+)/gm)].map((e) => e[1]!);

  test.each(["madde 14/A", "madde 14 a", "article 14 a", "Article 14/a", "14/A maddesi"])("harfi ayrı yazılan madde: %s", (sorgu) => {
    const ikisi = abOzutu([madde("14"), madde("14a"), madde("15")].join("\n"), sorgu);
    expect([verilen(ikisi), ikisi.uyarilar]).toEqual([["Article 14a"], []]);
    expect(ikisi.notlar.join()).toContain("belgede Article 14 de var");
    const yalniz = abOzutu([madde("14"), madde("15")].join("\n"), sorgu);
    expect([verilen(yalniz), yalniz.uyarilar]).toEqual([["Article 14"], ["sorgu_dar_olabilir"]]);
    expect(yalniz.notlar.join()).toMatch(/Article 14a bulunamadı.*Article 14 verildi/);
    expect(yalniz.notlar.join()).not.toContain("bütün olarak verildi");
  });

  describe("birden çok numara", () => {
    const uzun = [...Array.from({ length: 20 }, (_, i) => madde(String(i + 1))), "## ANNEX I\nA.\n", "## ANNEX II\nB.\n", "## ANNEX III\nC.\n"].join("\n");
    test.each([
      ["article 12-14", ["Article 12", "Article 13", "Article 14"]],
      ["madde 12 – 14", ["Article 12", "Article 13", "Article 14"]],
      ["articles 12 to 14", ["Article 12", "Article 13", "Article 14"]],
      ["madde 12 ila 14", ["Article 12", "Article 13", "Article 14"]],
      ["articles 5, 6, and 7", ["Article 5", "Article 6", "Article 7"]],
      ["17. ve 18. maddeler", ["Article 17", "Article 18"]],
      ["12-14. maddeler", ["Article 12", "Article 13", "Article 14"]],
      ["annex I ve III", ["ANNEX I", "ANNEX III"]],
      ["annex I, II", ["ANNEX I", "ANNEX II"]],
      ["annexes I to III", ["ANNEX I", "ANNEX II", "ANNEX III"]],
      ["ek 1-2", ["ANNEX I", "ANNEX II"]],
      ["article 5 and annex II", ["Article 5", "ANNEX II"]],
      ["madde 6/1-f", ["Article 6"]],
      ["article 6(1)(f)", ["Article 6"]],
      ["6ncı madde", ["Article 6"]],
    ])("%s", (sorgu, beklenen) => {
      const s = abOzutu(uzun, sorgu);
      expect([verilen(s), s.uyarilar, s.notlar]).toEqual([beklenen, [], []]);
    });

    test("beşi aşan numaralar notta adıyla yazar", () => {
      const s = abOzutu(uzun, "articles 1, 2, 3, 4, 5, 6, 7");
      expect(verilen(s)).toHaveLength(5);
      expect(s.uyarilar).toEqual(["sorgu_dar_olabilir"]);
      expect(s.notlar.join()).toMatch(/verilmedi.*Article 6, Article 7/);
      expect(abOzutu(uzun, "articles 3-19").notlar.join()).toMatch(/verilmedi.*Article 8–19/);
    });

    test("bulunmayan ve okunamayan numara söylenir, «bütün olarak verildi» denmez", () => {
      const s = abOzutu(uzun, "articles 5 and 25 consent");
      expect([verilen(s), s.uyarilar]).toEqual([["Article 5"], ["sorgu_dar_olabilir"]]);
      expect(s.notlar.join()).toContain("Article 25 bulunamadı");
      expect(s.notlar.join()).not.toContain("bütün olarak verildi");
      const o = abOzutu(uzun, "article 5 paragraph 3");
      expect([o.uyarilar, o.notlar.join()]).toEqual([["sorgu_dar_olabilir"], expect.stringContaining("okunamayan numara: 3")]);
      expect(abOzutu(uzun, "article 5 consent").notlar.join()).toContain("bütün olarak verildi");
      expect(abOzutu(uzun, "article 5 regulation 2016/679").uyarilar).toEqual([]); // işlemin numarasıdır
    });
  });

  describe("bölüm (chapter, title, section)", () => {
    const bolumlu = [
      "# CHAPTER I — General", madde("1"), madde("2"),
      "# CHAPTER II — Rights", "# Section 1 — Access", madde("3", "Access"), "# Section 2 — Erasure", madde("4", "Erasure"), madde("5"),
      "# CHAPTER III — Long", "# Section 1 — Sample", ...Array.from({ length: 6 }, (_, i) => `${madde(String(6 + i))}${"Chapter II long text. ".repeat(150)}\n`),
      "## Final part\nDone.",
    ].join("\n");
    test.each(["chapter II", "Chapter 2", "bölüm II", "2. bölüm", "II. bölüm"])("%s → madde listesi ve sığan metin", (sorgu) => {
      const s = abOzutu(bolumlu, sorgu);
      expect(s.metin).toMatch(/^# CHAPTER II — Rights \(Article 3–5\)\nArticle 3 — Access\nArticle 4 — Erasure\nArticle 5/);
      expect(s.metin).toContain("Text of 4.");
      expect(s.metin).not.toMatch(/Text of (?:2|6)\./);
      expect(s.uyarilar).toEqual([]);
    });

    test("uzun bölümün yalnız madde listesi gelir", () => {
      const s = abOzutu(bolumlu, "chapter III");
      expect(s.metin).toMatch(/^# CHAPTER III — Long \(Article 6–11\)\nArticle 6/);
      expect(s.metin).not.toContain("long text");
      expect(s.notlar.join()).toContain("maddeyi sorguya yazın");
    });

    test("aynı numaralı alt bölümler: hepsi listelenir; üst bölüm yazılırsa yalnız ondaki", () => {
      const s = abOzutu(bolumlu, "section 1");
      expect(s.metin).toMatch(/CHAPTER II › Section 1 — Access \(Article 3\)[^]*CHAPTER III › Section 1 — Sample \(Article 6–11\)/);
      expect(s.uyarilar).toEqual(["eslesme_belirsiz"]);
      const biri = abOzutu(bolumlu, "chapter II section 1");
      expect([verilen(biri), biri.uyarilar]).toEqual([["Article 3"], []]);
    });

    test("olmayan bölüm: hangilerinin olduğu yazar, ilgisiz madde verilmez", () => {
      const s = abOzutu(bolumlu, "chapter IX");
      expect(s.metin).toMatch(/^İçindekiler: /);
      expect(s.notlar.join()).toContain("CHAPTER IX bulunamadı: belgede CHAPTER I–III var");
    });
  });

  test("numarası arada kalan ama belgede olmayan madde «silinmiş olabilir»; Clause'u olan belgede madde sorgusu ona gönderilir", () => {
    expect(abOzutu([madde("1"), madde("3")].join("\n"), "article 2").notlar.join()).toContain("Article 2 bulunamadı: bu sürümde başlığı yok, silinmiş olabilir (belgede Article 1–3 var)");
    expect(abOzutu(`${madde("1")}\n## ANNEX\n### Clause 1\nx\n### Clause 14\ny`, "madde 14").notlar.join()).toContain("belgede Clause 14 var, sorguya clause 14 yazın");
  });

  test("söz bulunamayınca Türkçe varsayılmaz; gerekçesi olmayan metinde orada aranmadığı yazar", () => {
    expect(abOzutu(metniOku(YENI_HTML), "cookies").notlar.join()).toMatch(/söz bulunamadı.*Türkçe yazdıysanız.*giriş gerekçesi yok, orada aranmadı/);
    expect(abOzutu(metin, "cookies").notlar.join()).not.toContain("orada aranmadı");
  });

  test("sözle ilgili madde gelir, geçtiği gerekçe anılır; Türkçe söz bulunmaz ve söylenir", () => {
    const s = abOzutu(metin, "right to erasure");
    expect(s.metin).toMatch(/^## Article 2/);
    expect(s.notlar.join()).toContain("sorguya en uygun bölümler verildi: Article 2");
    expect(abOzutu(metin, "erasure of samples").notlar.join()).toContain("recital 2");
    const bos = abOzutu(metin, "unutulma hakkı");
    expect([bos.uyarilar, bos.notlar.join()]).toEqual([["extract_eslesme_yok"], expect.stringContaining("metin İngilizcedir")]);
  });

  test("içindekiler: gerekçe sayısı, bölümler, ekler", () => {
    expect(abIcindekiler(metin)).toBe("recital 1–2; CHAPTER I — General provisions (Article 1–87); ANNEX I");
    expect(abIcindekiler(metniOku(YENI_HTML))).toBe("Article 1 — Subject matter; Article 2 — Right to erasure; ANNEX I");
  });
});

// --- uyarlayıcı ------------------------------------------------------------------------------------------------------

const TUR = "http://publications.europa.eu/resource/authority/resource-type/";
const OGE = (n: number, dosya = 1): string => `http://publications.europa.eu/resource/cellar/0000000${n}-aaaa-11e6-bbbb-01aa75ed71a1.0006.03/DOC_${dosya}`;
type Satir = Record<string, string>;
const CELEX = "32030R0001";
const KUNYE: Satir = { celex: CELEX, tur: `${TUR}REG`, tarih: "2030-01-01", eli: "http://data.europa.eu/eli/reg/2030/1/oj", baslik: "Regulation (EU) 2030/1 of 1 January 2030 on sample matters" };
const surum = (celex: string, oge: string, ek: Satir = {}): Satir => ({ ...KUNYE, surum: celex, tip: "xhtml", oge, ...ek });
const ILK = surum(CELEX, OGE(1));
const YENI = surum("02030R0001-20260504", OGE(2));
const sparql = (satirlar: Satir[]): Response =>
  jsonYanit({ head: { vars: ["celex"] }, results: { bindings: satirlar.map((s) => Object.fromEntries(Object.entries(s).map(([ad, value]) => [ad, { type: "literal", value }]))) } }, 200, { "content-type": "application/sparql-results+json" });
const yol = (oge: string): string => oge.replace("http:", "https:");

/** SPARQL'e sırayla `sorgular`, belge adreslerine `belgeler` yanıt verir; tanımadığı adres sınamayı düşürür. */
function sahte(sorgular: Satir[][], belgeler: Record<string, () => Response>): SahteIsleyici {
  let sira = 0;
  return (i: SahteIstek) => {
    if (new URL(i.url).pathname === "/webapi/rdf/sparql") return sparql(sorgular[Math.min(sira++, sorgular.length - 1)]!);
    const yanit = belgeler[i.url];
    if (yanit === undefined) throw new Error(`beklenmeyen istek: ${i.url}`);
    return yanit();
  };
}
const METINLER = { [yol(OGE(1))]: () => html(ILK_HTML), [yol(OGE(2))]: () => html(YENI_HTML) };
async function getir(isleyici: SahteIsleyici, govde: Record<string, unknown> = {}) {
  const { istemci, ag } = istemciYap("cellar", isleyici);
  const r = (await cellarAdaptoru.islemler["getir"]!(istemci, { kimlik: `cellar:${CELEX}`, ...govde })) as Belge | { ogeler: ResmiVeri[] };
  const kunye = ("ogeler" in r ? r.ogeler[0] : r.kunye) as ResmiVeri;
  return { metin: "ogeler" in r ? null : r.metin, kunye, not: kunye.bilgi["metin_notu"] ?? "", adresler: ag.istekler.slice(1).map((i) => i.url), ag };
}

describe("getir: metin", () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.UTC(2026, 11, 26, 12), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  test("tarihi gelmiş en yeni birleştirilmiş sürüm okunur: bir sorgu, bir metin isteği", async () => {
    const eski = surum("02030R0001-20250101", OGE(3));
    const r = await getir(sahte([[ILK, eski, YENI]], METINLER));
    expect(r.adresler).toEqual([yol(OGE(2))]);
    expect(new URL(r.ag.istekler[0]!.url).searchParams.get("query")).toBe(metinSorgusu(CELEX));
    expect(r.metin).toContain("Consolidated wording");
    expect(r.kunye).toMatchObject({ kimlik: `cellar:${CELEX}`, metin_durumu: "acilabilir", resmi_link: `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:${CELEX}`, bilgi: { dil: "İngilizce", birlestirilmis_surum: "02030R0001-20260504" } });
    for (const soz of ["04.05.2026 tarihli birleştirilmiş sürümdür", "bilgi amaçlıdır, bağlayıcı olan AB Resmî Gazetesi'nde yayımlanan metindir", "Giriş gerekçelerini taşımaz", "yürürlük: bilinmiyor", "metin İngilizcedir"]) expect(r.not).toContain(soz);
    expect(r.not).not.toMatch(/güncel/i);
  });

  test("antlaşmanın metni öbür AB belgelerinin kuralıyla okunur (tur 23, 8)", async () => {
    const celex = "12012E/TXT";
    const antlasma: Satir = { ...KUNYE, celex, tur: `${TUR}TREATY`, baslik: "Consolidated version of the Sample Treaty", surum: celex, tip: "xhtml", oge: OGE(1) };
    const r = await getir(sahte([[antlasma]], METINLER), { kimlik: `cellar:${celex}` });
    expect(new URL(r.ag.istekler[0]!.url).searchParams.get("query")).toBe(metinSorgusu(celex));
    expect(r.adresler).toEqual([yol(OGE(1))]);
    expect(r.metin).toContain("Article 1");
    expect(r.kunye).toMatchObject({ kimlik: `cellar:${celex}`, metin_durumu: "acilabilir", bilgi: { dil: "İngilizce" } });
    expect(r.not).toContain("sonradan değişmiş olabilir");
  });

  test("ileri tarihli sürüm güncel diye verilmez, anılır", async () => {
    const r = await getir(sahte([[ILK, YENI, surum("02030R0001-20270801", OGE(4))]], METINLER));
    expect(r.adresler).toEqual([yol(OGE(2))]);
    expect(r.not).toContain("ileri tarihli bir birleştirilmiş sürümü de var (01.08.2027)");
    const yalniz = await getir(sahte([[ILK, surum("02030R0001-20270801", OGE(4))]], METINLER));
    expect(yalniz.adresler).toEqual([yol(OGE(1))]);
    expect(yalniz.not).toMatch(/İLK YAYIMLANAN[^.]*sonradan değişmiş olabilir\. ileri tarihli/);
  });

  test("birleştirilmiş sürüm yoksa ya da adresi yanıt vermezse ilk metin, nedeni ve uyarısıyla", async () => {
    const yok = await getir(sahte([[ILK]], METINLER));
    expect([yok.adresler, yok.kunye.bilgi["birlestirilmis_surum"]]).toEqual([[yol(OGE(1))], undefined]);
    expect(yok.not).toContain("birleştirilmiş sürümü bulunamadığı için): sonradan değişmiş olabilir");
    const kayip = await getir(sahte([[ILK, YENI]], { ...METINLER, [yol(OGE(2))]: () => html("yok", 404) }));
    expect(kayip.adresler).toEqual([yol(OGE(2)), yol(OGE(1))]);
    expect(kayip.metin).toContain("## Preamble");
    expect(kayip.not).toContain("birleştirilmiş sürüm okunamadığı için (02030R0001-20260504: adresi yanıt vermedi)");
    const bos = await getir(sahte([[ILK, YENI]], { ...METINLER, [yol(OGE(2))]: () => html(sayfa("<p>02030R0001 — EN — 04.05.2026 — 002.001</p>")) }));
    expect([bos.adresler.length, bos.not]).toEqual([2, expect.stringContaining("02030R0001-20260504: maddeleri tanınmadı")]);
    const hicbiri = await getir(sahte([[ILK]], { [yol(OGE(1))]: () => html("yok", 404) }));
    expect([hicbiri.metin, hicbiri.kunye.metin_durumu, hicbiri.not]).toEqual([null, "verilmiyor", expect.stringContaining("metni verilemedi (32030R0001: adresi yanıt vermedi)")]);
  });

  test("yedeğe düşen yanıt saklanmaz ve yinelemeye çağırmaz; kendisi eksiksiz olan saklanır", async () => {
    const oku = async (belgeler: Record<string, () => Response>, satirlar: Satir[], govde = {}) => (await cellarAdaptoru.islemler["getir"]!(istemciYap("cellar", sahte([satirlar], belgeler)).istemci, { kimlik: `cellar:${CELEX}`, ...govde })) as Belge;
    const yok = { ...METINLER, [yol(OGE(2))]: () => html("yok", 404) };
    const yedek = await oku(yok, [ILK, YENI]);
    expect(yedek.uyarilar).toEqual(["metin_eski_olabilir"]);
    expect(saklanabilirMi("cellar", "getir", yedek, true)).toBe(false);
    expect((yedek.kunye as ResmiVeri).bilgi["metin_notu"]).not.toContain("yineleyin");
    const hicbiri = (await oku({ ...yok, [yol(OGE(1))]: () => html("yok", 404) }, [ILK, YENI])) as unknown as { ogeler: ResmiVeri[]; toplam: number; uyarilar: string[] };
    expect([hicbiri.ogeler.length, saklanabilirMi("cellar", "getir", hicbiri, true)]).toEqual([1, false]);
    for (const belge of [await oku(METINLER, [ILK, YENI]), await oku(METINLER, [ILK]), await oku(METINLER, [ILK, YENI], { ilk_metin: true })]) expect(saklanabilirMi("cellar", "getir", belge, true)).toBe(true);
  });

  test("aynı siteye http yönlendirmesi https'e çevrilip izlenir; http'ye istek gitmez", async () => {
    const r = await getir(sahte([[ILK]], { [yol(OGE(1))]: () => new Response(null, { status: 301, headers: { location: OGE(8) } }), [yol(OGE(8))]: () => html(ILK_HTML) }));
    expect(r.adresler).toEqual([yol(OGE(1)), yol(OGE(8))]);
    expect(r.metin).toContain("## Article 1");
  });

  test("ilk_metin: gerekçe için ilk metin okunur, birleştirilmişin tarihi yazılır", async () => {
    const r = await getir(sahte([[ILK, YENI]], METINLER), { ilk_metin: true });
    expect(r.adresler).toEqual([yol(OGE(1))]);
    expect(r.metin).toContain("(1) Samples matter.");
    expect(r.not).toMatch(/giriş gerekçesi istendiği için\): sonradan değişmiş olabilir; 04\.05\.2026 tarihli birleştirilmiş sürümü var/);
  });

  test("işlemin değiştirdiği başka işlemin sürümü ve yabancı adres okunmaz", async () => {
    const satirlar = [ILK, surum("01995L0046-20180525", OGE(5)), surum("02030R0001-20260601", "http://evil.example.com/resource/cellar/x/DOC_1"), surum("02030R0001-20260602", OGE(6).replace("DOC_1", "../x"))];
    expect((await getir(sahte([satirlar], METINLER))).adresler).toEqual([yol(OGE(1))]);
  });

  test("XHTML ve en küçük numaralı dosya seçilir; çok dosyalı sürümde eksik olabileceği yazar", async () => {
    const r = await getir(sahte([[surum(CELEX, OGE(1, 3)), surum(CELEX, OGE(1, 1)), surum(CELEX, OGE(7), { tip: "html" })]], METINLER));
    expect(r.adresler).toEqual([yol(OGE(1))]);
    expect(r.not).toContain("2 dosyada yayımlanmış, yalnız ilki okundu");
  });

  test("yürürlük yalnız künye yazarsa yazılır", async () => {
    const olan = async (ek: Satir) => (await getir(sahte([[{ ...ILK, ...ek }]], METINLER))).kunye.bilgi["yururluk"];
    expect(await olan({ yururluk: "0", bitis: "2018-05-24" })).toBe("künyeye göre yürürlükte değil (geçerliliği 24.05.2018 tarihinde bitti)");
    expect(await olan({ yururluk: "true", bitis: "9999-12-31" })).toBe("künyeye göre yürürlükte");
    expect(await olan({})).toBeUndefined();
    // Ucun gerçek yazımı (26 Aralık 2026): yürürlükteki işlemde bitiş 9999'dur, hiçbir çıktıda görünmez.
    const gercek = await getir(sahte([[{ ...ILK, yururluk: "1", bitis: "9999-12-31" }, { ...YENI, yururluk: "1", bitis: "9999-12-31" }]], METINLER));
    expect(gercek.kunye.bilgi["yururluk"]).toBe("künyeye göre yürürlükte");
    expect(JSON.stringify([gercek.kunye, gercek.metin])).not.toContain("9999");
  });

  const KAPAK = (): Response => html(sayfa("<p>02030R0001 — EN — 04.05.2026 — 002.001</p><p>This text is meant purely as a documentation tool.</p>"));
  const ESKI = surum("02030R0001-20250101", OGE(3));
  test("en yeni birleştirilmiş sürüm maddesiz kapaksa bir önceki okunur; nedeni, uyarısı yazar, yanıt saklanır", async () => {
    const isleyici = () => sahte([[ILK, ESKI, YENI]], { ...METINLER, [yol(OGE(2))]: KAPAK, [yol(OGE(3))]: () => html(YENI_HTML) });
    const r = await getir(isleyici());
    expect(r.adresler).toEqual([yol(OGE(2)), yol(OGE(3))]);
    expect(r.metin).toContain("Consolidated wording");
    expect(r.kunye.bilgi["birlestirilmis_surum"]).toBe("02030R0001-20250101");
    expect(r.not).toContain("verilen metin 01.01.2025 tarihli birleştirilmiş sürümdür (02030R0001-20250101)");
    expect(r.not).toMatch(/daha yeni birleştirilmiş sürüm verilmedi \(02030R0001-20260504: maddeleri tanınmadı[^)]*\)\)?: verilen metin sonradan değişmiş olabilir/);
    const belge = (await cellarAdaptoru.islemler["getir"]!(istemciYap("cellar", isleyici()).istemci, { kimlik: `cellar:${CELEX}` })) as Belge;
    expect(saklanabilirMi("cellar", "getir", belge, true)).toBe(true);
    expect(abUyarilari(belge.kunye as ResmiVeri, true)).toEqual(["metin_eski_olabilir"]);
  });

  test("en çok iki birleştirilmiş sürüm denenir, sonra ilk metin; geçici olabilecek ret saklanmaz", async () => {
    const satirlar = [ILK, surum("02030R0001-20240101", OGE(4)), ESKI, YENI];
    const oku = async (belgeler: Record<string, () => Response>) => {
      const { istemci, ag } = istemciYap("cellar", sahte([satirlar], belgeler));
      const belge = (await cellarAdaptoru.islemler["getir"]!(istemci, { kimlik: `cellar:${CELEX}` })) as Belge;
      return { adresler: ag.istekler.slice(1).map((i) => i.url), saklanir: saklanabilirMi("cellar", "getir", belge, true), uyarilar: abUyarilari(belge.kunye as ResmiVeri, true) };
    };
    expect(await oku({ ...METINLER, [yol(OGE(2))]: KAPAK, [yol(OGE(3))]: KAPAK })).toEqual({ adresler: [yol(OGE(2)), yol(OGE(3)), yol(OGE(1))], saklanir: true, uyarilar: ["metin_eski_olabilir"] });
    expect(await oku({ ...METINLER, [yol(OGE(2))]: () => html("yok", 404), [yol(OGE(3))]: () => html(YENI_HTML) })).toEqual({ adresler: [yol(OGE(2)), yol(OGE(3))], saklanir: false, uyarilar: ["metin_eski_olabilir"] });
  });

  test("200 ile gelen bakım sayfası kapak ya da ilk metin sanılmaz: geçici hatadır, saklanacak yanıt çıkmaz", async () => {
    const BAKIM = (): Response => html(sayfa(`<h1>Service temporarily unavailable</h1><p>${"The service is under maintenance. ".repeat(20)}</p>`));
    const hata = { sebep: "ayristirma", ayrinti: "taninmayan_govde" };
    await expect(getir(sahte([[ILK, ESKI, YENI]], { ...METINLER, [yol(OGE(2))]: BAKIM, [yol(OGE(3))]: () => html(YENI_HTML) }))).rejects.toMatchObject(hata);
    await expect(getir(sahte([[ILK]], { [yol(OGE(1))]: BAKIM }))).rejects.toMatchObject(hata);
    await expect(getir(sahte([[ILK, YENI]], { ...METINLER, [yol(OGE(1))]: BAKIM }), { ilk_metin: true })).rejects.toMatchObject(hata);
    // Maddesiz tavsiye, Resmî Gazete başlığıyla ilk metindir; maddesi tanınan metinde başlık aranmaz.
    const tavsiye = await getir(sahte([[ILK]], { [yol(OGE(1))]: () => html(sayfa(`<p>Official Journal of the European Union L 1/1</p><p>${"The Commission recommends samples. ".repeat(20)}</p>`)) }));
    expect(tavsiye.metin).toContain("recommends samples");
    expect(ILK_HTML).not.toContain("Official Journal");
  });

  test("yalnız kapak olduğu görülen sürüm «var» diye anılmaz; okunmayan anılır", async () => {
    const kapaklar = { ...METINLER, [yol(OGE(2))]: KAPAK, [yol(OGE(3))]: KAPAK };
    const ikisi = await getir(sahte([[ILK, ESKI, YENI]], kapaklar));
    expect(ikisi.not).toContain("02030R0001-20260504: maddeleri tanınmadı");
    expect(ikisi.not).not.toMatch(/birleştirilmiş sürümü var/);
    expect((await getir(sahte([[ILK, surum("02030R0001-20240101", OGE(4)), ESKI, YENI]], kapaklar))).not).toContain("01.01.2024 tarihli birleştirilmiş sürümü var");
    expect((await getir(sahte([[ILK, YENI]], { ...METINLER, [yol(OGE(2))]: () => html("yok", 404) }))).not).toContain("04.05.2026 tarihli birleştirilmiş sürümü var");
  });

  describe("çok büyük gövde", () => {
    const DOLGU = `<p>${"x".repeat(1_000)}</p>`.repeat(6_000);
    const KISI_MADDESI = maddeOj("2", "Release", "The funds of Örnekil Denemeoğlu shall be released.");
    const buyuk = (govde: string, ek = `<div class="x" id="anx_I"><p class="oj-doc-ti">ANNEX I</p>${DOLGU}</div>`): string => sayfa(`<p class="oj-doc-ti">REGULATION (EU) 2030/1</p>${govde}${ek}`);
    const oku = (govde: string, baslik = KUNYE["baslik"]!) => getir(sahte([[{ ...ILK, baslik }, { ...YENI, baslik }]], { ...METINLER, [yol(OGE(2))]: () => html(govde) }));

    test("ilk ekte kesilir: maddeler verilir, ekin neden verilmediği yazar", async () => {
      const r = await oku(buyuk(maddeOj("1", "Scope", "This Regulation applies.")));
      expect(r.adresler).toEqual([yol(OGE(2))]);
      expect(r.metin).toContain("## Article 1 — Scope");
      expect(r.metin).not.toContain("xxx");
      expect([r.kunye.metin_durumu, r.not]).toEqual(["izinli_bolumler", expect.stringContaining("ekler çok büyük olduğu için verilmedi")]);
      for (const sorgu of ["annex I", "ek 3", "section A", "annex I section A", "annex I section 1", "zzz"]) {
        const o = abOzutu(r.metin!, sorgu);
        expect(o.notlar.join(" "), sorgu).toMatch(/verilmedi/);
        expect(o.notlar.join(" "), sorgu).not.toMatch(/ANNEX I bulunamadı|bu türde bölüm yok$|istenen ekte bulunamadı/);
      }
    });

    test("kesilen metin de kişi süzgecinden geçer", async () => {
      const r = await oku(buyuk(`${maddeOj("1", "Freezing", "All funds shall be frozen.")}${KISI_MADDESI}`), YAPTIRIM_BASLIGI);
      expect(r.metin).toContain("## Article 1 — Freezing");
      expect(r.metin).not.toContain("Denemeoğlu");
      expect(r.not).toContain("Article 2");
    });

    test("ek kabı yoksa ya da ekten öncesi de büyükse okunmaz; yarım gövde kesmeden önce anlaşılır", async () => {
      for (const govde of [buyuk(maddeOj("1", "Scope", "Text."), DOLGU), buyuk(`${maddeOj("1", "Scope", "Text.")}${DOLGU}`)]) expect((await oku(govde)).not).toContain("02030R0001-20260504: çok büyük");
      await expect(oku(buyuk(maddeOj("1", "Scope", "Text.")).replace("</html>", ""))).rejects.toMatchObject({ ayrinti: "yarim_govde" });
    });
  });

  test("geçici hata künyeye dönüşmez (künye 12 saat saklanır); yarım gövde de metin sayılmaz", async () => {
    for (const [yanit, sebep] of [[() => html("x", 503), /^http_5xx$|^http_503$|^kaynak/], [() => html(YENI_HTML.slice(0, -30)), /^ayristirma$/], [() => html("x", 429), /./]] as const) {
      const hata = await getir(sahte([[ILK, YENI]], { ...METINLER, [yol(OGE(2))]: yanit })).then(() => null, (e: unknown) => e);
      expect(hata).toBeInstanceOf(AdaptorHatasi);
      expect((hata as AdaptorHatasi).sebep).toMatch(sebep);
    }
  });

  test("başka siteye yönlendirme izlenmez", async () => {
    const { istemci, ag } = istemciYap("cellar", sahte([[ILK]], { [yol(OGE(1))]: () => new Response(null, { status: 303, headers: { location: "https://evil.example.com/x" } }) }));
    const r = (await cellarAdaptoru.islemler["getir"]!(istemci, { kimlik: `cellar:${CELEX}` })) as { ogeler: ResmiVeri[] };
    expect(r.ogeler[0]!.bilgi["metin_notu"]).toContain("adresi izin verilmeyen bir yere yönlendiriyor");
    expect(ag.istekler.map((i) => new URL(i.url).hostname)).toEqual(["publications.europa.eu", "publications.europa.eu"]);
  });

  test("atama kararının metni hiç istenmez; yaptırım işleminin eki çıkar", async () => {
    const atama = await getir(sahte([[{ ...ILK, baslik: "Council Decision (EU) 2030/1 of 1 January 2030 appointing a member" }]], METINLER));
    expect([atama.adresler, atama.metin, atama.kunye.metin_durumu]).toEqual([[], null, "verilmiyor"]);
    expect(atama.not).toContain("atama kararı kişi adı taşır");
    const yaptirim = await getir(sahte([[{ ...ILK, baslik: YAPTIRIM_BASLIGI }]], { [yol(OGE(1))]: () => html(YAPTIRIM_HTML) }));
    expect(yaptirim.metin).toContain("## Article 2 — Freezing");
    expect(JSON.stringify([yaptirim.metin, yaptirim.kunye])).not.toContain("KİŞİOĞLU");
    expect([yaptirim.kunye.metin_durumu, yaptirim.not]).toEqual(["izinli_bolumler", expect.stringContaining("verilmeyen bölümler: Article 3, giriş gerekçeleri, ekler")]);
  });

  test("metinli künyede de diller yazar; dil satırı metin sanılmaz, HTML'i yoksa ikinci sorgu gitmez", async () => {
    const diller = ["ENG", "FRA"].map((d) => ({ ...KUNYE, dil: `http://publications.europa.eu/resource/authority/language/${d}` }));
    const r = await getir(sahte([[ILK, YENI, ...diller]], METINLER));
    expect(r.adresler).toEqual([yol(OGE(2))]);
    expect(r.kunye.bilgi).toMatchObject({ metin_dilleri: "ENG, FRA", turkce_metin: "resmî Türkçe metin yok" });
    const htmlsiz = await getir(sahte([diller], METINLER));
    expect([htmlsiz.adresler, htmlsiz.metin, htmlsiz.kunye.bilgi["metin_dilleri"]]).toEqual([[], null, "ENG, FRA"]);
    expect(htmlsiz.not).toContain("İngilizce HTML metni bulunamadı");
  });

  test("HTML metni olmayan işlemde künye ve nedeni döner", async () => {
    const r = await getir(sahte([[], [{ ...KUNYE, dil: "x" }]], METINLER));
    expect([r.metin, r.adresler.length, r.kunye.metin_durumu]).toEqual([null, 1, "verilmiyor"]);
    expect(r.not).toContain("İngilizce HTML metni bulunamadı");
  });
});

// --- araç ------------------------------------------------------------------------------------------------------------

describe("resmi_veri ile", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 26, 12), toFake: ["Date"] });
    vi.spyOn(console, "log").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function sor(girdi: Record<string, unknown>, isleyici = sahte([[ILK, YENI]], METINLER)): Promise<{ zarf: Zarf; metin: string; notlar: string; istekler: string[] }> {
    const m = structuredClone(manifestler) as Manifestler;
    Object.assign((m.kaynaklar as unknown as Record<string, object>)["cellar"]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
    const ag = sahteAg(isleyici);
    const cagir = async (i: CagriIstegi) =>
      (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
    const kv = { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined };
    const baglam = { env: { KUNYE_KV: kv, HAM: {} }, manifestler: m, bekci: () => ({ cagir, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }), arsiv: null } as unknown as AracBaglami;
    const r = await resmiVeri({ kaynak: "cellar", kimlik: CELEX, ...girdi }, baglam);
    expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
    const zarf = Zarf.parse(r.structuredContent);
    return { zarf, metin: zarf.belgeler[0]?.metin ?? "", notlar: zarf.sorgu_yorumu.notlar.join("\n"), istekler: ag.istekler.map((i) => i.url) };
  }

  test("madde: istenen madde, hangi metin olduğu ve atıf", async () => {
    const { zarf, metin, notlar, istekler } = await sor({ sorgu: "madde 2" });
    expect(zarf.durum).toBe("sonuc_var");
    expect(metin).toContain("## Article 2 — Right to erasure");
    expect(metin).toContain("Consolidated erasure.");
    expect(metin).not.toContain("Article 1 ");
    for (const soz of ["04.05.2026 tarihli birleştirilmiş sürümdür", "Hukuki dayanak değildir", "Atıf: "]) expect(notlar).toContain(soz);
    expect(istekler).toHaveLength(2);
  });

  test("yürürlükten kalkmış işlem ve ilk metin, makinenin okuduğu uyarıyı da taşır", async () => {
    const uyari = async (satirlar: Satir[], sorgu = "article 1") => (await sor({ sorgu }, sahte([satirlar], METINLER))).zarf;
    const bitmis = { yururluk: "0", bitis: "2018-05-24" };
    const mulga = await uyari([{ ...ILK, ...bitmis }, { ...YENI, ...bitmis }]);
    expect([mulga.uyari, mulga.agent_action_hint]).toEqual([["mulga_mevzuat"], "proceed_with_caveat"]);
    expect((await uyari([ILK])).uyari).toEqual(["metin_eski_olabilir"]);
    expect((await uyari([ILK, YENI], "recital 1")).uyari).toEqual(["metin_eski_olabilir"]);
    expect((await uyari([{ ...ILK, yururluk: "1" }, { ...YENI, yururluk: "1" }])).uyari).toEqual([]);
    expect((await uyari([{ ...ILK, ...bitmis, baslik: "Council Decision appointing a member" }])).uyari).toContain("mulga_mevzuat");
  });

  test("verilmeyen madde istenince makine kendiliğinden devam etmez", async () => {
    const { zarf, metin } = await sor({ sorgu: "article 3" }, sahte([[{ ...YENI, baslik: YAPTIRIM_BASLIGI, yururluk: "1" }]], { [yol(OGE(2))]: () => html(YAPTIRIM_HTML) }));
    expect(metin).toContain("[Bu bölüm verilmedi");
    expect(zarf.uyari).toContain("sorgu_dar_olabilir");
    expect(zarf.agent_action_hint).not.toBe("auto_proceed");
  });

  test("gerekçe ilk metinden gelir", async () => {
    const { zarf, metin, notlar, istekler } = await sor({ sorgu: "recital 2" });
    expect(zarf.belgeler, JSON.stringify([zarf, istekler])).toHaveLength(1);
    expect(metin).toContain("Recital (2) The erasure of samples should be possible.");
    expect(notlar).toContain("giriş gerekçesi istendiği için");
    expect(istekler.slice(1)).toEqual([yol(OGE(1))]);
  });

  test("olmayan madde: hangilerinin olduğu yazar", async () => {
    const { zarf, notlar } = await sor({ sorgu: "article 9" });
    expect(notlar).toContain("Article 9 bulunamadı: belgede Article 1–2 var");
    expect(zarf.uyari).toContain("sorgu_dar_olabilir");
  });

  test("sorgusuz: baştan metin ve içindekiler", async () => {
    const { metin, notlar } = await sor({});
    expect(metin).toContain("REGULATION (EU) 2030/1 on sample matters");
    expect(notlar).toContain("içindekiler (bölümü sorguya yazın: article 5, chapter II, annex I, recital 3): Article 1 — Subject matter; Article 2 — Right to erasure; ANNEX I");
  });

  test("metni verilmeyen kayıtta neden, notta yazar", async () => {
    const { zarf, notlar } = await sor({ sorgu: "article 1" }, sahte([[{ ...ILK, baslik: "Council Decision appointing a member" }]], METINLER));
    expect([zarf.belgeler, zarf.sonuclar.length]).toEqual([[], 1]);
    expect(notlar).toContain("atama kararı kişi adı taşır");
  });
});
