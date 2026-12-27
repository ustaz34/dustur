// CLOUT uyarlayıcısı (`src/kaynak/adaptorler/clout.ts`, Tur 18). Ağ sahtedir; davalar uydurmadır, sayfanın biçimi kaydedilen listeninkidir.

import { describe, expect, test } from "vitest";

import type { AracBaglami } from "../../../src/araclar/baglam";
import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { CagriIstegi } from "../../../src/bekci";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { KAYMA_UYARILARI } from "../../../src/kanarya-sonucu";
import { cloutAdaptoru, maddeleriOku } from "../../../src/kaynak/adaptorler/clout";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { manifestler, type Manifestler } from "../../../src/manifestler";
import { AramaSonucu, type ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { html, istemciYap, sahteAg } from "../yardimci";

const ADRES = "https://uncitral.un.org/en/clout-abstracts-cisg";
const BELGE = "https://docs.un.org/A/CN.9/SER.C/ABSTRACTS/";
const AD = "Zeynep Uydurma v. Hayali Tekstil GmbH";

type Satir = { no: string; ad?: string; madde?: string; ulke?: string; href?: string };
/** Dolgu numaraları 5001'den başlar; maddeleri 90 ve 91'dir, ülkeleri Norveç. */
const dolgu = (n: number): Satir[] => Array.from({ length: n }, (_, i) => ({ no: String(5001 + i), madde: "90; 91", ulke: "Norway" }));
const BASLIKLAR = ["CLOUT number", "Case title", "Articles", "Jurisdiction"];
const satirHtml = ({ no, ad = AD, madde = "39", ulke = "Germany", href = `${BELGE}7` }: Satir): string =>
  `<tr><td>${href === "" ? no : `<a href="${href}">${no}</a>`}</td><td><em>${ad}</em></td><td>${madde}</td><td>${ulke}</td></tr>`;
const sayfa = (satirlar: Satir[], { basliklar = BASLIKLAR, dolguSayisi = 1000 } = {}): string =>
  `<html><head><title>CLOUT abstracts</title></head><body><p><a href="/en">Home</a></p><table class="table"><tbody><tr>${basliklar.map((b) => `<td><h6><em><strong>${b}</strong></em></h6></td>`).join("")}</tr>${[...satirlar, ...dolgu(dolguSayisi)].map(satirHtml).join("")}</tbody></table><p>For further information</p></body></html>`;

const KARARLAR: Satir[] = [
  { no: "0", ad: `${AD}, 3 May 2017`, madde: "35", ulke: "Spain", href: "https://www.example.com/zeynep-uydurma" },
  { no: "1", madde: "1(1)(a); 35(2)(c); 39(1)", ulke: "Germany", href: `${BELGE}1` },
  { no: "35", madde: "78", ulke: "Austria", href: `${BELGE}2` },
  { no: "120", ad: `${AD} [Regional Court] 12 July 2005`, madde: "39; 74-77", ulke: "Germany", href: `${BELGE}CISG/13` },
  { no: "121", ad: `${AD}, No. 45/2005`, madde: "35; 78", ulke: "Switzerland", href: `//docs.un.org/A/CN.9/SER.C/ABSTRACTS/HYB/3 ` },
  { no: "122", madde: "[4]; 78", ulke: "Republic of Korea", href: "https://undocs.org/A/CN.9/SER.C/ABSTRACTS/HYB/4" },
];

const ara = async (satirlar: Satir[] | Response, govde: Record<string, unknown> = {}, islem: "ara" | "getir" = "ara") => {
  const { istemci, ag } = istemciYap("clout", satirlar instanceof Response ? satirlar : html(sayfa(satirlar)));
  const sonuc = AramaSonucu.parse(await cloutAdaptoru.islemler[islem]!(istemci, govde));
  return { ...sonuc, ogeler: sonuc.ogeler as ResmiVeri[], nolar: sonuc.ogeler.map((o) => (o as ResmiVeri).kimlik.replace("clout:", "")), ag };
};
const bul = async (metin: string, satirlar: Satir[] = KARARLAR) => (await ara(satirlar, { metin })).nolar;
const hatasi = async (satirlar: Satir[] | Response, govde: Record<string, unknown>, islem: "ara" | "getir" = "ara") => {
  const hata = await ara(satirlar, govde, islem).then(
    () => null,
    (e: unknown) => e,
  );
  expect(hata).toBeInstanceOf(AdaptorHatasi);
  const { sebep, ayrinti } = hata as AdaptorHatasi;
  return { sebep, ayrinti };
};

describe("künye", () => {
  test("numara, ülke, maddeler ve özetin resmî bağlantısı; tek istek", async () => {
    const { ogeler, uyarilar, ag } = await ara(KARARLAR, { metin: "CLOUT 1" });
    expect(ogeler).toEqual([
      {
        tip: "resmi_veri",
        kaynak: "clout",
        kimlik: "clout:1",
        kurum: "BM Uluslararası Ticaret Hukuku Komisyonu (UNCITRAL)",
        veri_turu: "uluslararasi_belge",
        tarih: null,
        baslik: "CLOUT 1 (Almanya), CISG maddeleri: 1(1)(a); 35(2)(c); 39(1)",
        metin_durumu: "verilmiyor",
        resmi_link: `${BELGE}1`,
        bilgi: {},
      },
    ]);
    expect(uyarilar).toEqual([]);
    expect(ag.istekler.map((i) => i.url)).toEqual([ADRES]);
  });

  test("dava_adi_verilmez", async () => {
    const cikti = JSON.stringify([await ara(KARARLAR), await ara(KARARLAR, { metin: "Almanya 39" }), await ara(KARARLAR, { kimlik: "clout:120" }, "getir")].map(({ ogeler, uyarilar }) => ({ ogeler, uyarilar })));
    for (const parca of ["Zeynep", "Uydurma", "Hayali", "Tekstil", "GmbH", "Regional", "45/2005", "example.com"]) expect(cikti.toLowerCase(), parca).not.toContain(parca.toLowerCase());
  });

  test("kayan sütundaki ad da verilmez: tanınmayan ülke ve madde hücresi yazılmaz, uyarı düşer", async () => {
    const s = await ara([{ no: "9", madde: AD, ulke: "Germany" }, { no: "10", madde: "35 Zeynep", ulke: AD }], { metin: "CLOUT 9 Almanya" });
    expect(s.ogeler.map((o) => o.baslik)).toEqual(["CLOUT 9 (Almanya), CISG maddeleri: okunamadı"]);
    expect(s.uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    const on = await ara([{ no: "10", madde: "35 Zeynep", ulke: AD }], { kimlik: "clout:10" }, "getir");
    expect(on.ogeler[0]!.baslik).toBe("CLOUT 10 (ülkesi okunamadı), CISG maddeleri: okunamadı");
  });

  test("numarası verilmemiş karar gösterilmez", async () => {
    expect((await ara(KARARLAR, { metin: "İspanya" })).toplam).toBe(0);
    expect((await ara(KARARLAR)).toplam).toBe(1005);
  });

  test("tarih yalnız açık yazılmış gündür; dosya numarasının yılı tarih sayılmaz", async () => {
    const gun = async (ad: string) => (await ara([{ no: "7", ad }], { metin: "CLOUT 7" })).ogeler[0]!.tarih;
    expect(await gun(`${AD} [Regional Court] 12 July 2005`)).toBe("2005-07-12");
    expect(await gun(`${AD} (3 MAY 1999)`)).toBe("1999-05-03");
    for (const ad of ["No. 45/2005", "(2005) 3", "12 July 05", "31 June 2005", "12/07/2005 July 2005", "12 July 2005/7", "12 July 1901", "12 July 2005; 13 July 2005"]) expect(await gun(`${AD} ${ad}`), ad).toBeNull();
  });

  test("bağlantı BM belgesidir; tanınmayan ya da eksik bağlantıda listenin kendisi", async () => {
    const link = async (href: string) => (await ara([{ no: "7", href }], { metin: "CLOUT 7" })).ogeler[0]!.resmi_link;
    expect(await link("https://docs.un.org/en/A/CN.9/SER.C/ABSTRACTS/210/Rev.1")).toBe(`${BELGE}210/Rev.1`);
    expect(await link("//docs.un.org/A/CN.9/SER.C/ABSTRACTS/CISG/13 ")).toBe(`${BELGE}CISG/13`);
    expect(await link("https://undocs.org/A/CN.9/SER.C/ABSTRACTS/HYB/4")).toBe(`${BELGE}HYB/4`);
    for (const href of ["", "https://www.example.com/zeynep-uydurma", "https://docs.un.org/A/CN.9/SER.C/ABSTRACTS/zeynep", "https://docs.un.org.example.com/A/CN.9/SER.C/ABSTRACTS/7"]) expect(await link(href), href).toBe(ADRES);
  });

  test("aynı numara iki satırdaysa tek öge: ikisi de yazılır, bağlantı farklıysa liste", async () => {
    const iki: Satir[] = [{ no: "8", ad: `${AD} 12 July 2005`, madde: "25", ulke: "Spain", href: `${BELGE}1` }, { no: "8", madde: "40", ulke: "Spain", href: `${BELGE}2` }];
    const { ogeler } = await ara(iki, { metin: "CLOUT 8" });
    expect(ogeler).toHaveLength(1);
    expect(ogeler[0]).toMatchObject({ baslik: "CLOUT 8 (İspanya), CISG maddeleri: 25 / 40", tarih: null, resmi_link: ADRES });
    expect(ogeler[0]!.bilgi["tekrar"]).toContain("listede 2 kez yazıyor");
    expect([await bul("m. 25", iki), await bul("m. 40", iki), await bul("m. 25 ve 40", iki)]).toEqual([["8"], ["8"], []]);
    expect((await ara([iki[0]!, { ...iki[1]!, href: `${BELGE}1` }], { metin: "CLOUT 8" })).ogeler[0]!.resmi_link).toBe(`${BELGE}1`);
  });

  test("maddesi ya da ülkesi yazmayan satır", async () => {
    const satirlar: Satir[] = [{ no: "7", madde: "/", ulke: "" }, { no: "8", madde: "", ulke: "Other" }];
    const { ogeler, uyarilar } = await ara(satirlar, { metin: "CLOUT 7" });
    expect(ogeler[0]!.baslik).toBe("CLOUT 7 (ülkesi yazmıyor), CISG maddeleri: yazmıyor");
    expect((await ara(satirlar, { metin: "CLOUT 8" })).ogeler[0]!.baslik).toBe("CLOUT 8 (ülkesi yazmıyor), CISG maddeleri: yazmıyor");
    expect(uyarilar).toEqual([]);
  });
});

describe("maddeleriOku", () => {
  test.each<[string, string[]]>([
    ["1(1)(a); 39 (1)", ["1", "1(1)", "1(1)(a)", "39", "39(1)"]],
    ["74-77", ["74", "75", "76", "77"]],
    ["85 to 88", ["85", "86", "87", "88"]],
    ["19(1)-(3)", ["19", "19(1)", "19(2)", "19(3)"]],
    ["5(1) and (2); 31(a) and (c)", ["5", "5(1)", "5(2)", "31", "31(a)", "31(c)"]],
    ["35(2) (a) and (b)", ["35", "35(2)", "35(2)(a)", "35(2)(b)"]],
    ["49(2)(b)(i) 82", ["49", "49(2)", "49(2)(b)", "49(2)(b)(i)", "82"]],
    ["46 (2); (3)", ["46", "46(2)", "46(3)"]],
    ["49;(1) (a)", ["49", "49(1)", "49(1)(a)"]],
    ["1.1 (a); 35.2", ["1", "1(1)", "1(1)(a)", "35", "35(2)"]],
    ["[7(2); 26]; 40 [45;]", ["7", "7(2)", "26", "40", "45"]],
    ["14 ff.; Art. 53", ["14", "53"]],
    ["1(1)(b)6", ["1", "1(1)", "1(1)(b)", "6"]],
    ["(1)(a); 45", ["45"]],
    ["108", []],
    ["Art.53; 7/2", ["53", "7", "7(2)"]],
    ["", []],
  ])("%j", (hucre, beklenen) => expect([...maddeleriOku(hucre)]).toEqual(beklenen));

  test("dar okuma: alt bölüm yalnız bitişik olduğu maddenin yerine geçer", () => {
    expect([...maddeleriOku("39; 39(1); 35(2)(a), (b); 74-76(1)", true)]).toEqual(["39", "39(1)", "35(2)(a)", "35(2)(b)", "74", "75", "76(1)"]);
  });

  test("uzun uydurma hücre: derinlik sınırlıdır, aşırı uzunu okunmaz", async () => {
    expect([...maddeleriOku("1" + "/1".repeat(8_000))]).toEqual(["1", "1(1)", "1(1)(1)", "1(1)(1)(1)", "1(1)(1)(1)(1)"]);
    const { ogeler, uyarilar } = await ara([{ no: "3", madde: "39; ".repeat(300) }], { metin: "CLOUT 3" });
    expect([ogeler[0]!.baslik, uyarilar]).toEqual(["CLOUT 3 (Almanya), CISG maddeleri: okunamadı", ["ayristirma_kaymasi_olasi"]]);
  });

  test("başka sözleşmenin maddesi CISG maddesi sayılmaz", () => {
    expect([...maddeleriOku("Limitation Convention 8 CISG [9]; 39")]).toEqual(["9", "39"]);
    expect([...maddeleriOku("CISG 35; 38 Limitation Convention [3(1)(b)]; [9]")]).toEqual(["35", "38"]);
    expect([...maddeleriOku("1 (1) (a); 31; Brussels Convention, 5 (1)")]).toEqual(["1", "1(1)", "1(1)(a)", "31"]);
  });
});

describe("arama", () => {
  test.each<[string, string[]]>([
    ["CISG 35", ["121", "1"]],
    ["m. 78", ["122", "121", "35"]],
    ["35", ["121", "1"]], // CLOUT numarası değil, madde
    ["madde 35", ["121", "1"]],
    ["Article 35", ["121", "1"]],
    ["35. madde", ["121", "1"]],
    ["CISG 35(2)", ["1"]],
    ["35/2", ["1"]],
    ["m. 35 f. 2", ["1"]],
    ["35. maddenin 2. fıkrası", ["1"]],
    ["1(1)(a)", ["1"]],
    ["CISG 35 ve 78", ["121"]],
    ["m. 35, 39", ["1"]],
    ["m. 74-77", ["120"]],
    ["76", ["120"]],
    ["39, 74-76", ["120"]],
    ["m.39", ["120", "1"]],
    ["1980 Vienna Convention art.78", ["122", "121", "35"]],
    ["101", []], // madde: CISG'nin sonuncusu
    ["102", []],
    ["CLOUT 35", ["35"]],
    ["CLOUT no. 121", ["121"]],
    ["case 121", ["121"]],
    ["121", ["121"]], // CISG'de 101 madde var
  ])("madde ve numara: %j → %j", async (metin, nolar) => expect(await bul(metin)).toEqual(nolar));

  test.each<[string, string[]]>([
    ["CISG 39 veya 78", ["122", "121", "120", "35", "1"]],
    ["madde 74 ya da madde 78", ["122", "121", "120", "35"]],
    ["m. 4 yahut 76", ["122", "120"]],
    ["Art. 4 or 76", ["122", "120"]],
    ["39(1) veya 4", ["122", "1"]], // yalnız fıkranın kendisi: 39'u fıkrasız yazan 120 gelmez
    ["35 veya 39 İsviçre", ["121"]],
    ["CISG 70-80", ["122", "121", "120", "35"]], // aralık: içinden biri
    ["35 ila 38. maddeler", ["121", "1"]],
    ["39, 70-80", ["120"]], // 39 ile aralıktan biri
  ])("«veya» ve aralık herhangi biridir: %j → %j", async (metin, nolar) => expect(await ara(KARARLAR, { metin })).toMatchObject({ nolar, uyarilar: [] }));

  test("«ve» ile «veya» bir aradaysa hangisinin önce geldiği belirsizdir", async () => {
    expect(await ara(KARARLAR, { metin: "CISG 35 ve 78 veya 4" })).toMatchObject({ nolar: ["122", "121", "35", "1"], uyarilar: ["eslesme_belirsiz"] });
    expect((await ara(KARARLAR, { metin: "CISG 39 veya 4 ve Almanya" })).uyarilar).toEqual([]);
  });

  test("yalın sayı ve «CLOUT 121» karar numarasıdır; yanında başka söz varsa emin olunmaz", async () => {
    for (const metin of ["121", "CLOUT 121", "CLOUT case no. 121", "121 İsviçre", "CLOUT 121 m. 35"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["121"], uyarilar: [] });
    for (const metin of ["dava 121", "case 121", "karar no 121", "121 sayılı karar"]) {
      const s = await ara(KARARLAR, { metin });
      expect([s.nolar, s.uyarilar], metin).toEqual([["121"], ["eslesme_belirsiz"]]);
    }
    expect((await ara(KARARLAR, { metin: "karar 2005" })).nolar).toEqual(["120"]); // yıl
  });

  test("«karar 35» 101'in altında da karar numarasıdır, uyarıyla; madde sözü yazıyorsa maddedir", async () => {
    for (const metin of ["karar 35", "case 35", "Case No. 35", "dava no 35", "karar no: 35", "karar numarası 35", "dava 35 m. 78"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["35"], uyarilar: ["eslesme_belirsiz"] });
    for (const metin of ["madde 35", "CISG 35", "m. 35", "karar 35. madde", "35. madde kararları"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["121", "1"], uyarilar: [] });
    expect(await bul("CLOUT 35")).toEqual(["35"]);
    const sayi = { sebep: "indeks_yok", ayrinti: "sayi_clout_numarasi_olmayabilir" };
    for (const metin of ["karar 36", "dava 35 U 4418", "dava 1 U 121/05", "karar 12.07.2005"]) expect(await hatasi(KARARLAR, { metin }), metin).toEqual(sayi);
  });

  test("sayının ardındaki «notice» «no» değildir", async () => {
    expect(await bul("CISG 39 notice case")).toEqual(await bul("CISG 39 case"));
    expect((await bul("CISG 39 notice case")).length).toBeGreaterThan(1);
  });

  test("«35 numaralı karar» madde 35 değildir", async () => {
    for (const metin of ["35 numaralı karar", "35 sayılı karar", "35 no'lu karar", "35 no.lu dava", "35 numaralı CLOUT kararı", "35 numaralı Avusturya kararı", "35 numaralı case", "35 numaralı UNCITRAL kararı", "35 numaralı mahkeme kararı", "35 no karar", "78. madde, 35 sayılı karar"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["35"], uyarilar: ["eslesme_belirsiz"] });
    expect(await bul("1 ve 35 numaralı kararlar")).toEqual(["35", "1"]);
    // 101'den büyük numara yanındaki küçüğü düşürmez.
    expect(await ara(KARARLAR, { metin: "120 ve 35 sayılı karar" })).toMatchObject({ nolar: ["120", "35"], uyarilar: ["eslesme_belirsiz"] });
    expect(await bul("120, 35 ve 1 sayılı karar")).toEqual(["120", "35", "1"]);
    expect(await bul("madde 39 ve 1 numaralı karar")).toEqual(["1"]);
    // Tur 23, 7: söz başta da olsa sıralanan numaraların hepsi karardır; listede olmayanı sessiz kalmaz.
    for (const metin of ["karar 35 ve 120", "karar 120 ve 35", "karar no: 35, 120", "dava 35 veya 120", "case 35 and 120"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["120", "35"], uyarilar: ["eslesme_belirsiz"] });
    expect(await bul("kararlar 1, 35 ve 120")).toEqual(["120", "35", "1"]);
    for (const metin of ["karar 36 ve 120", "120 ve 36 sayılı karar", "CLOUT 119, CLOUT 120"]) expect((await ara(KARARLAR, { metin })), metin).toMatchObject({ nolar: ["120"], uyarilar: expect.arrayContaining(["sorgu_dar_olabilir"]) });
    expect(await bul("karar 35 ve madde 78")).toEqual(["35"]);
    for (const metin of ["karar 121 ve 35 md", "karar 121 ve 35 m.", "karar 121 ve 35. madde"]) expect(await bul(metin), metin).toEqual(["121", "1"]); // 35 burada maddedir: 35 numaralı karar gelmez
    expect(await hatasi(KARARLAR, { metin: "karar 35 ve 120 U 7" })).toEqual({ sebep: "indeks_yok", ayrinti: "sayi_clout_numarasi_olmayabilir" });
    expect(await hatasi(KARARLAR, { metin: "36 sayılı karar" })).toEqual({ sebep: "indeks_yok", ayrinti: "sayi_clout_numarasi_olmayabilir" });
    for (const metin of ["35 numaralı madde", "35 numaralı maddeyle ilgili kararlar"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["121", "1"], uyarilar: [] });
  });

  test("«veya» ülkeyle maddeyi ayırıyorsa ikisinden biri yeter; bir yanda ikisi de yazıyorsa ülke süzgeçtir", async () => {
    for (const metin of ["Avusturya veya CISG 39", "CISG 39 veya Avusturya", "Avusturya ya da 39. madde", "Avusturya veya CISG § 39"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["120", "35", "1"], uyarilar: [] });
    expect(await bul("Avusturya, Güney Kore veya m. 35")).toEqual(["122", "121", "35", "1"]);
    for (const [metin, nolar] of [["Almanya 39 veya 78", ["120", "1"]], ["Almanya veya İsviçre, m. 35", ["121", "1"]], ["Almanya 39 veya İsviçre 78", ["121", "120", "1"]]] as const) expect(await bul(metin), metin).toEqual(nolar);
  });

  test("«veya» iki konu sözünü bağlıyorsa ülke süzgeçtir", async () => {
    for (const [metin, nolar] of [["Avusturya'da faiz oranı veya kur zararı CISG 78", ["35"]], ["Alman kararlarında muayene veya ihbar, CISG 39", ["120", "1"]], ["Almanya, satıcı veya alıcı, CISG 74", ["120"]]] as const) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar, uyarilar: ["eslesme_belirsiz"] });
  });

  test("«veya» yalnız ülkeyle maddeyi ayırıyorsa birden çok maddenin hepsi aranır", async () => {
    for (const metin of ["Avusturya veya CISG 35, 78", "CISG 35, 78 veya Avusturya"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ nolar: ["121", "35"], uyarilar: [] });
  });

  test("«A veya B», A ile B'nin ayrı ayrı sonuçlarının birleşimidir", async () => {
    const satirlar: Satir[] = [...KARARLAR, { no: "200", madde: "39(2)" }, { no: "201", madde: "35(2)(a); 49(1)(b)" }, { no: "202", madde: "35(1); 80" }];
    for (const [a, b, yazim] of [["39", "39(1)"], ["39(1)", "39"], ["35", "35(2)"], ["35(2)(c)", "35(2)"], ["39(1)", "39(2)"], ["35(1)", "78"], ["39/1", "39/2"], ["74-76", "35(2)"], ["35(1)", "35(2)", "35(1) veya (2)"], ["35(2)(a)", "35(2)(c)", "35(2)(a) veya (c)"], ["39 Almanya", "39(1) Almanya"]] as const) {
      const birlesim = [...new Set([...(await bul(a, satirlar)), ...(await bul(b, satirlar))])].sort((x, y) => Number(y) - Number(x));
      const s = await ara(satirlar, { metin: yazim ?? `${a} veya ${b}` });
      expect([birlesim.length > 0, s.nolar, s.uyarilar], `${a} | ${b}`).toEqual([true, birlesim, []]);
    }
  });

  test("mahkemenin dosya numarası CLOUT numarası sayılmaz, bulunamayınca «yok» denmez", async () => {
    const sayi = { sebep: "indeks_yok", ayrinti: "sayi_clout_numarasi_olmayabilir" };
    for (const metin of ["Hayali 7 U 121", "Hayali 121", "7 U 4418", "VIII ZR 159/94", "45/2005", "2005/45", "4C.179/2001", "12.07.2005", "dava no 4418", "39, 121", "CISG 74/77"]) expect(await hatasi(KARARLAR, { metin }), metin).toEqual(sayi);
    expect(await ara(KARARLAR, { metin: "Almanya 7 U 121" })).toMatchObject({ nolar: ["120", "1"], uyarilar: ["eslesme_belirsiz"] });
    expect(await ara(KARARLAR, { metin: "CISG 78, dosya 159/94" })).toMatchObject({ nolar: ["122", "121", "35"], uyarilar: ["eslesme_belirsiz"] });
    expect(await ara(KARARLAR, { metin: "4418" })).toMatchObject({ toplam: 0, uyarilar: [] });
  });

  test("Sözleşme 101 maddedir: olmayan madde karar numarası sayılmaz", async () => {
    const yok = { sebep: "indeks_yok", ayrinti: "madde_yok_son_madde_101" };
    for (const metin of ["madde 121", "CISG 121", "m. 121", "Art. 121", "121. madde", "121 inci maddesi", "CISG m. 121 Almanya"]) expect(await hatasi(KARARLAR, { metin }), metin).toEqual(yok);
    expect(await bul("madde 101")).toEqual([]);
    expect(await bul("CLOUT 121 madde 78")).toEqual(["121"]);
  });

  test.each<[string, string[]]>([
    ["Almanya", ["120", "1"]],
    ["ALMANYA", ["120", "1"]],
    ["Germany", ["120", "1"]],
    ["Alman mahkemeleri", ["120", "1"]],
    ["Almanya'dan kararlar", ["120", "1"]],
    ["Almanya’nın 39. madde kararları", ["120", "1"]],
    ["İsviçre", ["121"]],
    ["ISVICRE", ["121"]],
    ["switzerland 78", ["121"]],
    ["Güney Kore", ["122"]],
    ["Kore'de 78", ["122"]],
    ["Almanya ve Avusturya", ["120", "35", "1"]],
    ["Avustralya", []],
  ])("ülke: %j → %j", async (metin, nolar) => expect(await bul(metin)).toEqual(nolar));

  test("Belarus'un Türkçe adı Rusya'yı da getirmez", async () => {
    const satirlar: Satir[] = [{ no: "3", ulke: "Belarus" }, { no: "4", ulke: "Russian Federation" }, { no: "5", ulke: "People’s Republic of China" }, { no: "6", ulke: "Czech Republic" }];
    expect([await bul("Beyaz Rusya", satirlar), await bul("Rusya", satirlar), await bul("Çin", satirlar), await bul("Çekya", satirlar)]).toEqual([["3"], ["4"], ["5"], ["6"]]);
  });

  test("çok sözcüklü ülke adının tamamı ülkedir: artan söz konu sanılmaz", async () => {
    const satirlar: Satir[] = [{ no: "3", ulke: "Bosnia and Herzegovina" }, { no: "4", ulke: "United States of America" }];
    for (const [metin, no] of [["Bosna Hersek", "3"], ["United States of America", "4"], ["United States", "4"]] as const) expect(await ara(satirlar, { metin }), metin).toMatchObject({ nolar: [no], uyarilar: [] });
  });

  test("yıl yalnız günü yazan kararlarda aranır ve bu söylenir; boşsa «yok» denmez", async () => {
    const s = await ara(KARARLAR, { metin: "Almanya 2005" });
    expect([s.nolar, s.uyarilar]).toEqual([["120"], ["sorgu_dar_olabilir"]]);
    expect(await hatasi(KARARLAR, { metin: "İsviçre 2005" })).toEqual({ sebep: "indeks_yok", ayrinti: "yil_cogu_kararda_yazmiyor" });
    // Sözleşmenin kendi yılı süzgeç değildir.
    expect(await bul("1980 tarihli Viyana Satım Sözleşmesi m. 35")).toEqual(["121", "1"]);
  });

  test("konu aranmaz: tek başına konu «yok» değildir, maddenin yanındaki konu süzmez ve belirsizlik yazılır", async () => {
    expect(await hatasi(KARARLAR, { metin: "ayıp ihbarı" })).toEqual({ sebep: "indeks_yok", ayrinti: "konu_listede_yazmiyor" });
    const s = await ara(KARARLAR, { metin: "ayıp ihbarı CISG 39 Almanya" });
    expect([s.nolar, s.uyarilar]).toEqual([["120", "1"], ["eslesme_belirsiz"]]);
    expect((await ara(KARARLAR, { metin: "CISG m. 39 hakkında Alman mahkemesi kararları" })).uyarilar).toEqual([]);
  });

  test("Türkiye'den karar yoksa boş döner: liste tam okundu", async () => {
    for (const metin of ["Türkiye", "Turkey", "Türk mahkemeleri", "CISG 35 Türkiye"]) expect(await ara(KARARLAR, { metin }), metin).toMatchObject({ toplam: 0, uyarilar: [] });
    expect(await bul("Türkiye", [{ no: "3", ulke: "Türkiye" }, { no: "4", ulke: "Turkey" }])).toEqual(["4", "3"]);
  });

  test("okunamayan satır varken boş sonuç «yok» sayılmaz", async () => {
    const satirlar = [...KARARLAR, { no: "12a" }];
    expect((await ara(satirlar, { metin: "Almanya" })).uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    expect(await hatasi(satirlar, { metin: "Türkiye" })).toEqual({ sebep: "indeks_yok", ayrinti: "liste_eksik_okundu" });
    expect(await hatasi(satirlar, { kimlik: "clout:12" }, "getir")).toEqual({ sebep: "indeks_yok", ayrinti: "liste_eksik_okundu" });
  });
});

describe("liste", () => {
  test("sayfada 20 karar, numarası büyük olan önde; toplam tamdır", async () => {
    const ilk = await ara(KARARLAR);
    expect([ilk.nolar.length, ilk.nolar[0], ilk.toplam]).toEqual([20, "6000", 1005]);
    const son = await ara(KARARLAR, { sayfa: 51 });
    expect(son.nolar).toEqual(["122", "121", "120", "35", "1"]);
    expect(await hatasi(KARARLAR, { sayfa: 52 })).toEqual({ sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde" });
  });

  test("kısa, yarım ya da sütunu değişmiş liste verilmez", async () => {
    const kayma = (ayrinti: string) => ({ sebep: "ayristirma_kaymasi", ayrinti });
    expect(await hatasi(html(sayfa(KARARLAR, { dolguSayisi: 800 })), {})).toEqual(kayma("kisa_liste"));
    expect(await hatasi(html(sayfa(KARARLAR).split("</tbody>")[0]!), {})).toEqual(kayma("tablo_yok"));
    expect(await hatasi(html(sayfa(KARARLAR, { basliklar: ["CLOUT number", "Case title", "Articles", "Country"] })), {})).toEqual(kayma("tablo_yok"));
    expect(await hatasi(html("<p>Under maintenance</p>"), { metin: "CISG 35" })).toEqual(kayma("tablo_yok"));
  });

  test("belirgin kısalan liste verilir ama söylenir; içinde çıkmayan «yok» sayılmaz, kanarya bozulmaz", async () => {
    const KISA = ["satir_sayaci_uyusmuyor", "sorgu_dar_olabilir"];
    const kisa = html(sayfa(KARARLAR, { dolguSayisi: 990 })); // 996 satır
    for (const [govde, islem] of [[{}, "ara"], [{ metin: "Almanya" }, "ara"], [{ kimlik: "clout:120" }, "getir"]] as const) expect((await ara(kisa.clone(), govde, islem)).uyarilar, JSON.stringify(govde)).toEqual(KISA);
    expect(KAYMA_UYARILARI.filter((u) => KISA.includes(u))).toEqual([]);
    const eksik = { sebep: "indeks_yok", ayrinti: "liste_eksik_okundu" };
    expect([await hatasi(kisa.clone(), { metin: "Türkiye" }), await hatasi(kisa.clone(), { kimlik: "clout:119" }, "getir")]).toEqual([eksik, eksik]);
    expect((await ara(html(sayfa(KARARLAR, { dolguSayisi: 994 })))).uyarilar).toEqual([]); // 1.000 satır
  });

  test("sütunların sırası değişse de alanlar karışmaz", async () => {
    const govde = `<table><tr><td>Jurisdiction</td><td>CLOUT number</td><td>Articles</td><td>Case title</td></tr>${Array.from({ length: 901 }, (_, i) => `<tr><td>Germany</td><td>${i + 1}</td><td>39</td><td>${AD}</td></tr>`).join("")}</table>`;
    expect((await ara(html(govde), { metin: "CLOUT 7" })).ogeler[0]!.baslik).toBe("CLOUT 7 (Almanya), CISG maddeleri: 39");
  });

  test("kimlik: tek karar; olmayan numara ve bozuk kimlik", async () => {
    for (const islem of ["ara", "getir"] as const) {
      expect((await ara(KARARLAR, { kimlik: "clout:120" }, islem)).nolar).toEqual(["120"]);
      expect(await hatasi(KARARLAR, { kimlik: "clout:119" }, islem)).toEqual({ sebep: "http_404", ayrinti: "kayit_yok" });
      for (const kimlik of ["clout:0", "clout:012", "clout:12a", "120", 120]) expect(await hatasi(KARARLAR, { kimlik }, islem), String(kimlik)).toEqual({ sebep: "ayristirma", ayrinti: "gecersiz_kimlik" });
    }
  });

  test("kanarya kaydı: beklenen alanlar kayıttan türeyenle aynı", async () => {
    const { islem, govde, beklenen_en_az } = manifestler.kaynaklar.clout.kanarya;
    const s = await ara(KARARLAR, govde);
    expect([islem, s.ogeler.length >= beklenen_en_az, s.ag.cagri]).toEqual(["ara", true, 1]);
    expect(kanaryaBeklenenAlanlar("clout", govde)).toEqual(turetilenAlanlar(s));
  });
});

describe("resmi_veri ile", () => {
  async function sor(yanit: Parameters<typeof sahteAg>[0], girdi: Record<string, unknown>) {
    const m = structuredClone(manifestler) as Manifestler;
    Object.assign((m.kaynaklar as unknown as Record<string, object>)["clout"]!, { hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
    const ag = sahteAg(yanit);
    const cagir = async (i: CagriIstegi) =>
      (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
    const kv = { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined };
    const baglam = { env: { KUNYE_KV: kv, HAM: {} }, manifestler: m, bekci: () => ({ cagir, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }), arsiv: null } as unknown as AracBaglami;
    const r = await resmiVeri({ kaynak: "clout", ...girdi }, baglam);
    expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
    const zarf = Zarf.parse(r.structuredContent);
    return { zarf, notlar: zarf.sorgu_yorumu.notlar.join("\n"), istek: ag.cagri, hepsi: JSON.stringify(r) };
  }

  test("her yanıt bağlayıcı olmadığını ve kaynağı söyler; dava adı hiçbirinde yoktur", async () => {
    for (const girdi of [{ sorgu: "CISG 39 Almanya" }, { kimlik: "120" }, { sorgu: "Türkiye" }, { sorgu: "ayıp ihbarı" }, { kimlik: "119" }, {}]) {
      const { notlar, istek, hepsi } = await sor(html(sayfa(KARARLAR)), girdi);
      expect(notlar, JSON.stringify(girdi)).toContain("yabancı mahkeme ve hakem kararlarının listesidir, Türkiye'de bağlayıcı değildir");
      expect(notlar).not.toContain("Anayasa m. 90");
      expect(notlar).toContain("Atıf: Kaynak: UNCITRAL CLOUT");
      expect(hepsi).not.toMatch(/Zeynep|Hayali|Tekstil/);
      expect(istek).toBe(1);
    }
  });

  test("Türkiye sorusunun yanıtı listede Türkiye yazan karar olmadığını söyler", async () => {
    const { zarf, notlar } = await sor(html(sayfa(KARARLAR)), { sorgu: "Türkiye" });
    expect(zarf).toMatchObject({ durum: "sonuc_yok", toplam: 0 });
    expect(notlar).toContain("Türkiye yazan karar yok");
  });

  test("kimlikle künye ve resmî bağlantı; metni verilmez", async () => {
    const { zarf, notlar } = await sor(html(sayfa(KARARLAR)), { kimlik: "120", sorgu: "ihbar" });
    expect(zarf).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: "clout:120", resmi_link: `${BELGE}CISG/13`, metin_durumu: "verilmiyor" }] });
    expect(notlar).toContain("metni verilmiyor");
  });

  test("olmayan madde, «veya» ve dosya numarası: yanıt neyin süzüldüğünü söyler", async () => {
    const { zarf, notlar } = await sor(html(sayfa(KARARLAR)), { sorgu: "madde 121" });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
    expect(notlar).toContain("ayrinti.clout: madde_yok_son_madde_101");
    for (const soz of ["Sözleşme 101 maddedir", "«veya»", "herhangi birini", "dosya numarası"]) expect(notlar).toContain(soz);
  });

  test("uydurulmuş uzun arama sözü kalıpları kilitlemez", async () => {
    const parcalar = ["numara", "no ", "1.", "1/", "1 ", "35-", "(1", "35(1)", "veya ", "39 veya ", "39 ila ", "md ", "madde", "39(", "7 U ", "karar ", "f", " ", "35, ", "35 ve ", "madde 35, ", "35 numaralı "];
    const kotu = ["clout ", "karar ", "39"].flatMap((bas) => parcalar.map((parca) => (bas + parca.repeat(250)).slice(0, 250).trimEnd()));
    for (const sorgu of kotu) {
      const bas = performance.now();
      await sor(html(sayfa(KARARLAR)), { sorgu });
      expect(performance.now() - bas, sorgu.slice(0, 20)).toBeLessThan(1000);
    }
  });

  test("konu sorusunda neyin arandığı yazar", async () => {
    const { zarf, notlar } = await sor(html(sayfa(KARARLAR)), { sorgu: "ayıp ihbarı" });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    expect(notlar).toContain("Konu ve dosya numarası aranmaz");
  });
});
