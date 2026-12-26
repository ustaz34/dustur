// Başlıklarıyla aranan HTML tablosu (`src/kaynak/tablo.ts`). Ağ yoktur; tablolar uydurmadır.

import { describe, expect, test } from "vitest";

import { tabloSatirlari } from "../../src/kaynak/tablo";

const BASLIKLAR = ["Devlet", "EIF"];
const hucreler = (ad: "td" | "th", degerler: readonly string[]): string => `<tr>${degerler.map((d) => `<${ad}>${d}</${ad}>`).join("")}</tr>`;
const tablo = (...satirlar: string[]): string => `<table>${satirlar.join("\n")}</table>`;
const BASLIK = hucreler("th", ["Devlet", "İmza", "EIF"]);

describe("tabloSatirlari", () => {
  test("başlık satırı aranarak bulunur: önündeki tablo ve satır sayılmaz", () => {
    const sayfa = `${tablo(hucreler("th", ["Ad", "Değer"]), hucreler("td", ["x", "1"]))}<p>ara</p>${tablo(hucreler("td", ["Taraf tablosu", "", ""]), BASLIK, hucreler("td", ["Örnekistan", "1-I-1990", "1-IV-1991"]), hucreler("td", ["Denemeland", "", ""]))}`;
    expect(tabloSatirlari(sayfa, BASLIKLAR)).toEqual({
      sutunlar: [0, 2],
      satirlar: [
        ["Örnekistan", "1-I-1990", "1-IV-1991"],
        ["Denemeland", "", ""],
      ],
    });
  });

  test("sütunlar istenen sırayla verilir", () => {
    expect(tabloSatirlari(tablo(BASLIK, hucreler("td", ["A", "b", "c"])), ["EIF", "Devlet"])?.sutunlar).toEqual([2, 0]);
  });

  test.each([["EIF 4"], ["EIF<sup>4</sup>"], ["EIF [12]"], ["  eif "], ["<a href='#n'>EIF</a>&nbsp;4"]])("dipnot numaralı başlık tanınır: %s", (yazim) => {
    expect(tabloSatirlari(tablo(hucreler("th", ["Devlet", yazim]), hucreler("td", ["A", "b"])), BASLIKLAR)).toEqual({ sutunlar: [0, 1], satirlar: [["A", "b"]] });
  });

  test("numarası olan başlık numarasıyla aranır", () => {
    expect(tabloSatirlari(tablo(hucreler("th", ["Madde 1", "Madde 2"]), hucreler("td", ["a", "b"])), ["Madde 2"])?.sutunlar).toEqual([1]);
  });

  test("hücrenin etiketi, varlığı ve satır sonu metne girmez", () => {
    const s = tabloSatirlari(tablo(BASLIK, hucreler("td", ["<a href='/x'>Bosna &amp;\n Hersek</a>", "<!-- <td>gizli</td> --><span>1</span>", "2"])), BASLIKLAR);
    expect(s?.satirlar).toEqual([["Bosna & Hersek", "1", "2"]]);
  });

  test("kapanmayan hücre ve satır, büyük harfli etiket", () => {
    expect(tabloSatirlari("<TABLE class=a><THEAD><TR><TH>Devlet<TH>EIF<TBODY><TR><TD>A<TD>b<TR><TD>C<TD>d</TABLE>", BASLIKLAR)?.satirlar).toEqual([
      ["A", "b"],
      ["C", "d"],
    ]);
  });

  test("iç tablo dıştakinin hücresini bölmez", () => {
    const ic = tablo(hucreler("td", ["not", "bir"]));
    expect(tabloSatirlari(tablo(BASLIK, `<tr><td>A</td><td>${ic}</td><td>c</td></tr>`), BASLIKLAR)?.satirlar).toMatchObject([["A", expect.stringContaining("not"), "c"]]);
    // Aranan tablo içteyse o okunur.
    expect(tabloSatirlari(tablo(`<tr><td>${tablo(BASLIK, hucreler("td", ["A", "b", "c"]))}</td></tr>`), BASLIKLAR)?.satirlar).toEqual([["A", "b", "c"]]);
  });

  test("altta yinelenen başlık satırı ve hücresiz satır veri sayılmaz", () => {
    expect(tabloSatirlari(tablo(BASLIK, "<tr></tr>", hucreler("td", ["A", "b", "c"]), BASLIK), BASLIKLAR)?.satirlar).toEqual([["A", "b", "c"]]);
  });

  test.each([
    ["eksik hücreli satır", tablo(BASLIK, hucreler("td", ["A", "b", "c"]), hucreler("td", ["B", "b"]))],
    ["fazla hücreli satır", tablo(BASLIK, hucreler("td", ["A", "b", "c", "d"]))],
    ["birleşik hücre", tablo(BASLIK, '<tr><td colspan="2">A</td><td>c</td><td>d</td></tr>')],
    ["satırlara yayılan hücre", tablo(BASLIK, '<tr><td rowspan=2>A</td><td>b</td><td>c</td></tr>')],
    ["başlıkta birleşik hücre", tablo('<tr><th colspan="2">Devlet</th><th>EIF</th></tr>', hucreler("td", ["A", "b"]))],
    ["aynı başlık iki sütunda", tablo(hucreler("th", ["Devlet", "EIF", "EIF 2"]), hucreler("td", ["A", "b", "c"]))],
    ["yarım kalan tablo", `<table>${BASLIK}${hucreler("td", ["A", "b", "c"])}`],
    ["aranan başlık yok", tablo(hucreler("th", ["Devlet", "İmza"]), hucreler("td", ["A", "b"]))],
    ["tablo yok", "<p>Devlet EIF</p>"],
    ["başlık yalnız yorumda", `<!-- ${tablo(BASLIK, hucreler("td", ["A", "b", "c"]))} -->`],
  ])("%s: null", (_ad, sayfa) => expect(tabloSatirlari(sayfa, BASLIKLAR)).toBeNull());

  test("satırı olmayan tablo boştur, null değildir", () => {
    expect(tabloSatirlari(tablo(BASLIK), BASLIKLAR)).toEqual({ sutunlar: [0, 2], satirlar: [] });
  });

  test("hücre genişliğinin yazımı: tırnak ve boşluk; bozuk yazımda da süre doğrusaldır", () => {
    for (const yazim of ['colspan="2"', "colspan = 2", "rowspan='  3'", 'COLSPAN=" 12 "']) expect(tabloSatirlari(tablo(BASLIK, `<td ${yazim}>A</td><td>b</td><td>c</td>`), BASLIKLAR), yazim).toBeNull();
    for (const yazim of ['colspan="1"', "rowspan = ' 1'"]) expect(tabloSatirlari(tablo(BASLIK, `<td ${yazim}>A</td><td>b</td><td>c</td>`), BASLIKLAR)?.satirlar, yazim).toEqual([["A", "b", "c"]]);
    const bas = performance.now();
    tabloSatirlari(tablo(BASLIK, `<td colspan=${" ".repeat(100_000)}x>A</td><td>b</td><td>c</td>`), BASLIKLAR); // eski ifade: 12 sn
    expect(performance.now() - bas).toBeLessThan(1_000);
  });

  test("süre sayfanın boyuyla doğru orantılıdır", () => {
    const ic = 20_000;
    const icIce = performance.now();
    tabloSatirlari("<table><tr><td>a</td><td>".repeat(ic) + "</td></tr></table>".repeat(ic), BASLIKLAR);
    expect(performance.now() - icIce).toBeLessThan(5_000);
    for (const birim of ["<table>", "<table><tr><td>", "<!--", "<td ", "<tr><td>a</td></tr>", "<table><tr><th>Devlet</th></tr>"]) {
      const bas = performance.now();
      tabloSatirlari(birim.repeat(400_000 / birim.length), BASLIKLAR);
      expect(performance.now() - bas, birim).toBeLessThan(5_000);
    }
  });
});
