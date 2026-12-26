// UNTC uyarlayıcısı (`src/kaynak/adaptorler/untc.ts`, Tur 18). Ağ sahtedir; devlet satırları uydurmadır, sayfanın biçimi kaydedilen sayfanınkidir (IV-4, 25 Aralık 2026).

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { AracBaglami } from "../../../src/araclar/baglam";
import { resmiVeri } from "../../../src/araclar/resmi-veri";
import type { CagriIstegi } from "../../../src/bekci";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { bmTarihi, untcAdaptoru } from "../../../src/kaynak/adaptorler/untc";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import { manifestler, type Manifestler } from "../../../src/manifestler";
import { AramaSonucu, type ResmiVeri } from "../../../src/tipler";
import { Zarf } from "../../../src/zarf";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { html, istemciYap, sahteAg } from "../yardimci";

beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 12), toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

const ON = "ctl00_ctl00_ContentPlaceHolder1_ContentPlaceHolderInnerPage_";
/** `bag`: satırda çekince, beyan, itiraz ya da bildirim bağı; `bolum`: «Declarations and Reservations» bölümünde adı geçiyor. */
type Satir = { ad: string; imza?: string; onay?: string; bag?: boolean; bolum?: boolean; dipnot?: string };
type SayfaAyari = { baslik?: string; imzaci?: number | null; taraf?: number | null; itiraz?: boolean; sutunlar?: [string, string, string]; dolgu?: number; kuyruk?: string };

const MSHS = "4. \r\n \r\n International Covenant on Civil and Political Rights\r\n";
const TR: Satir = { ad: "Türkiye", imza: "15 Aug\t 2000 ", onay: "23 Sep\t 2003 ", bag: true, bolum: true };
const dolgular = (n: number): Satir[] => Array.from({ length: n }, (_, i) => ({ ad: `Ornekistan ${i + 1}`, onay: " &nbsp;4 Oct\t 1991 a" }));

function sayfa(ek: Satir[], { baslik = MSHS, imzaci, taraf, sutunlar = ["Participant", "Signature", "Accession(a), Succession(d), Ratification"], dolgu = 25, kuyruk = "", itiraz = true }: SayfaAyari = {}): string {
  const satirlar = [...dolgular(dolgu), ...ek];
  const say = (alan: "imza" | "onay"): number => satirlar.filter((s) => /^(?: &nbsp;)?[0-9]/.test(s[alan] ?? "")).length; // sayfa ayraçlı günü saymaz
  const [s, p] = [imzaci === undefined ? say("imza") : imzaci, taraf === undefined ? say("onay") : taraf];
  const ad = (x: Satir): string => (x.bag === true ? `<A href='#EndDec' class='noteIndex' onclick='return ShowDeclarationsNew(getInnerText(this),"","_en","4","335");'>${x.ad}</A>` : x.ad) + (x.dipnot === undefined ? "" : ` <SUP><A onclick='ShowNoteAll()' href='#${x.dipnot}' class='noteIndex'>${x.dipnot}</A> </SUP>`);
  return `<html><head><title>\r\n\tUNTC\r\n</title></head><body><form action="./ViewDetails.aspx?src=TREATY&amp;mtdsg_no=IV-4&amp;chapter=4&amp;clang=_en"><input type="hidden" id="__VIEWSTATE" value="z1WW" />
<div id="${ON}div3" class="rows">STATUS AS AT : 24-12-2026 10:15:35 EDT</div>
<div id="${ON}rptTreaty_ctl00_tcTreaty" style="font-weight: bold" class="treatyCenter">\r\n ${baslik} </div>
<table><tr><td><div id="${ON}rptStatus_ctl00_tcText">${s === null ? "" : `Signatories :\r ${s}. `}${p === null ? "" : `Parties :\r ${p}`}</div></td></tr></table>
<table id="${ON}tblgrid" class="table table-striped" style="background-color:#D7D7D7">\r\n\t<tr class="thead-one">${sutunlar.map((b) => `\r\n\t\t<td valign="bottom">${b}<br></td>`).join("")}\r\n\t</tr>
${satirlar.map((x) => `\t<tr class="trBWhite">\r\n\t\t<td>${ad(x)}<br></td>\r\n\t\t<td>${x.imza === undefined ? "&nbsp;" : `${x.imza}<br>`}</td>\r\n\t\t<td>${x.onay === undefined ? "&nbsp;" : `${x.onay}<br>`}</td>\r\n\t</tr>`).join("\r\n")}
</table>
<a name="EndDec"></a><table id="${ON}dgDec">${satirlar.filter((x) => x.bolum === true).map((x, i) => `<tr><td><div id="${ON}dgDec_ctl0${i + 2}_divParticipant" class="heading-two">${x.ad}</div><div id="${ON}dgDec_ctl0${i + 2}_divText"><p>GIZLI-CEKINCE-METNI</p></div></td></tr>`).join("")}</table>
${itiraz ? `<table id="${ON}dgObj"><tr><td><div id="${ON}dgObj_ctl02_divParticipant" class="heading-two">Itirazistan</div><div>GIZLI-ITIRAZ-METNI</div></td></tr></table>` : ""}${kuyruk}</form></body></html>`;
}

/** Kaydedilen IV-4 tablosundaki 181 devletin adı, sayfadaki yazımla (25 Aralık 2026). */
const DEVLET_ADLARI = [
  "Afghanistan; Albania; Algeria; Andorra; Angola; Antigua and Barbuda; Argentina; Armenia; Australia; Austria; Azerbaijan; Bahamas (The); Bahrain; Bangladesh; Barbados; Belarus; Belgium; Belize; Benin",
  "Bolivia (Plurinational State of); Bosnia and Herzegovina; Botswana; Brazil; Bulgaria; Burkina Faso; Burundi; Cabo Verde; Cambodia; Cameroon; Canada; Central African Republic; Chad; Chile; China; Colombia; Comoros",
  "Congo; Costa Rica; Côte d'Ivoire; Croatia; Cuba; Cyprus; Czech Republic; Democratic People's Republic of Korea; Democratic Republic of the Congo; Denmark; Djibouti; Dominica; Dominican Republic; Ecuador; Egypt",
  "El Salvador; Equatorial Guinea; Eritrea; Estonia; Eswatini; Ethiopia; Fiji; Finland; France; Gabon; Gambia; Georgia; Germany; Ghana; Greece; Grenada; Guatemala; Guinea; Guinea-Bissau; Guyana; Haiti; Honduras",
  "Hungary; Iceland; India; Indonesia; Iran (Islamic Republic of); Iraq; Ireland; Israel; Italy; Jamaica; Japan; Jordan; Kazakhstan; Kenya; Kuwait; Kyrgyzstan; Lao People's Democratic Republic; Latvia; Lebanon",
  "Lesotho; Liberia; Libya; Liechtenstein; Lithuania; Luxembourg; Madagascar; Malawi; Maldives; Mali; Malta; Marshall Islands; Mauritania; Mauritius; Mexico; Monaco; Mongolia; Montenegro; Morocco; Mozambique",
  "Namibia; Naoero; Nepal; Netherlands (Kingdom of the); New Zealand; Nicaragua; Niger; Nigeria; North Macedonia; Norway; Oman; Pakistan; Palau; Panama; Papua New Guinea; Paraguay; Peru; Philippines; Poland",
  "Portugal; Qatar; Republic of Korea; Republic of Moldova; Romania; Russian Federation; Rwanda; Samoa; San Marino; Sao Tome and Principe; Senegal; Serbia; Seychelles; Sierra Leone; Slovakia; Slovenia; Somalia",
  "South Africa; South Sudan; Spain; Sri Lanka; St. Lucia; St. Vincent and the Grenadines; State of Palestine; Sudan; Suriname; Sweden; Switzerland; Syrian Arab Republic; Tajikistan; Thailand; Timor-Leste; Togo",
  "Trinidad and Tobago; Tunisia; Türkiye; Turkmenistan; Uganda; Ukraine; United Kingdom of Great Britain and Northern Ireland; United Republic of Tanzania; United States of America; Uruguay; Uzbekistan; Vanuatu",
  "Venezuela (Bolivarian Republic of); Viet Nam; Yemen; Zambia; Zimbabwe",
].flatMap((s) => s.split("; "));

type Yanit = Parameters<typeof istemciYap>[1];
const cagir = async (yanit: Yanit, islem: "ara" | "getir", govde: Record<string, unknown>) => {
  const { istemci, ag } = istemciYap("untc", yanit);
  const sonuc = AramaSonucu.parse(await untcAdaptoru.islemler[islem]!(istemci, govde));
  return { ...sonuc, ogeler: sonuc.ogeler as ResmiVeri[], ag };
};
const ac = async (ek: Satir[], kimlik = "untc:IV-4", ayar: SayfaAyari = {}) => {
  const s = await cagir(html(sayfa(ek, ayar)), "ara", { kimlik });
  expect(s.ogeler).toHaveLength(1);
  return { ...s, oge: s.ogeler[0]!, bilgi: s.ogeler[0]!.bilgi };
};
const durumu = async (satir: Satir): Promise<string> => (await ac([satir])).bilgi["durum"]!;
const hatasi = async (yanit: Yanit, islem: "ara" | "getir", govde: Record<string, unknown>) => {
  const { istemci, ag } = istemciYap("untc", yanit);
  const hata = await untcAdaptoru.islemler[islem]!(istemci, govde).then(
    () => null,
    (e: unknown) => e,
  );
  expect(hata).toBeInstanceOf(AdaptorHatasi);
  const { sebep, ayrinti } = hata as AdaptorHatasi;
  return { sebep, ayrinti, istek: ag.cagri };
};

describe("bm_tarihi", () => {
  test.each([
    ["15 Aug 2000", "2000-08-15", ""],
    ["24 Jan 1983 a", "1983-01-24", "a"],
    ["4 Oct 1991 d", "1991-10-04", "d"],
    ["28 Sep 2009 AA", "2009-09-28", "AA"],
    ["23 Dec 2010 c", "2010-12-23", "c"],
  ])("%j → %s %j", (s, gun, tur) => expect(bmTarihi(s)).toEqual({ gun, tur }));

  test.each(["[4 Oct 1975]", "31 Feb 2000", "4 Okt 1975", "2000", "", "4 Oct 75", "4 Oct 1975 a b"])("%j tarih değildir", (s) => expect(bmTarihi(s)).toBeNull());
});

describe("devletin durumu", () => {
  test("cekinceli_taraflik_soylenir", async () => {
    const { oge, bilgi, uyarilar, ag } = await ac([TR]);
    expect(bilgi["durum"]).toBe("taraf; onay belgesi 2003-09-23 tarihinde verildi; çekince ya da beyan kaydı var (geri alınmış olabilir); metni resmî sayfada");
    expect(bilgi).toMatchObject({ devlet: "Türkiye", imza: "2000-08-15", onay: "2003-09-23 (onay)", sozlesme_no: "IV-4", tablo_gunu: "2026-12-24" });
    expect(bilgi["yururluk"]).toContain("yürürlüğe girdiği gün değildir");
    expect(uyarilar).toEqual([]);
    expect(oge).toMatchObject({
      kimlik: "untc:IV-4",
      kurum: "Birleşmiş Milletler Antlaşmalar Koleksiyonu (UNTC)",
      veri_turu: "uluslararasi_belge",
      tarih: "1966-12-16",
      metin_durumu: "verilmiyor",
      resmi_link: "https://treaties.un.org/Pages/ViewDetails.aspx?src=TREATY&mtdsg_no=IV-4&chapter=4&clang=_en",
    });
    expect(ag.istekler.map((i) => i.url)).toEqual([oge.resmi_link]);
    expect(JSON.stringify(oge)).not.toMatch(/GIZLI|Ornekistan/); // çekincenin metni ve öbür devletlerin satırı verilmez
  });

  test("çekince bölümünde adı yoksa kaydın türü söylenmez; bağ yoksa kayıt görünmez", async () => {
    expect(await durumu({ ...TR, bolum: false })).toBe("taraf; onay belgesi 2003-09-23 tarihinde verildi; çekince, beyan, itiraz ya da bildirim kaydı var, hangisi olduğu resmî sayfada");
    expect((await ac([{ ...TR, bag: false, bolum: false }, { ad: "Uruguay", onay: "1 Apr\t 1970 ", bag: true }])).bilgi["durum"]).toBe("taraf; onay belgesi 2003-09-23 tarihinde verildi; çekince ya da beyan kaydı görünmüyor");
    expect(await durumu({ ...TR, bag: false })).toContain("çekince ya da beyan kaydı var"); // bağ düşse de bölümdeki ad yeter
    // Yalnız itiraz bölümünde adı geçen devletin çekincesi var denmez.
    expect((await ac([{ ad: "Itirazistan", onay: "4 Oct\t 1991 a", bag: true }], "untc:IV-4:Itirazistan")).bilgi["durum"]).toContain("çekince ya da beyan bölümünde adı yok; itiraz kaydı var, metni resmî sayfada");
  });

  test("bütün sayfada çekince işareti yoksa «görünmüyor» denmez", async () => {
    const { bilgi, uyarilar } = await ac([{ ...TR, bag: false, bolum: false }], "untc:IV-4", { itiraz: false });
    expect(bilgi["durum"]).toBe("taraf; onay belgesi 2003-09-23 tarihinde verildi; çekince ve beyan kayıtları okunamadı, resmî sayfaya bakın");
    expect(uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
  });

  test("çekincenin yanında bildirimi de olan devlette ikisi de söylenir", async () => {
    const kuyruk = `<div id="${ON}dgNotifications_ctl02_divParticipant" class="heading-two">Türkiye</div><div id="${ON}dgDecUnderArticle_ctl02_divParticipant">Türkiye</div>`;
    expect((await ac([TR], "untc:IV-4", { kuyruk })).bilgi["durum"]).toContain("çekince ya da beyan kaydı var (geri alınmış olabilir), ayrıca maddeye göre beyan, bildirim; metni resmî sayfada");
  });

  test("imza_taraf_olmak_degildir", async () => {
    const { bilgi } = await ac([{ ad: "Türkiye", imza: "28 Sep\t 2012 " }]);
    expect(bilgi["durum"]).toBe("taraf değil: yalnız imzalandı (2012-09-28); çekince ya da beyan kaydı görünmüyor");
    expect(bilgi).not.toHaveProperty("onay");
    expect(bilgi).not.toHaveProperty("yururluk");
  });

  test("onay sütununun harfi söylenir, tanınmayan ve ayraçlı yazım yorumlanmaz", async () => {
    for (const [onay, tur] of [["16 Sep\t 2002 a", "katılım"], ["16 Sep\t 2002 d", "halefiyet"], ["16 Sep\t 2002 A", "kabul"], ["16 Sep\t 2002 AA", "uygun bulma"], ["16 Sep\t 2002 c", "resmî teyit"]] as const) expect(await durumu({ ad: "Türkiye", onay }), onay).toContain(`taraf; ${tur} belgesi 2002-09-16`);
    for (const onay of ["[16 Sep\t 2002 a]", "16 Sep\t 2002 z", "see note"]) {
      const d = await durumu({ ad: "Türkiye", onay });
      expect(d, onay).toContain("çekilmiş olabilir: durumunu resmî sayfadan doğrulayın");
      expect(d, onay).not.toMatch(/^taraf/);
    }
    expect(await durumu({ ad: "Türkiye" })).toContain("satırı var ama tarih yazmıyor");
  });

  test("dipnot_soylenir: çekilme ya da kapsam dipnotta yazabilir", async () => {
    const DIPNOT = "satırında dipnot var (çekilme, ülke kapsamı gibi bir bilgi olabilir): resmî sayfadan okuyun";
    expect((await ac([{ ...TR, dipnot: "6" }])).bilgi).toMatchObject({ devlet: "Türkiye", dipnot: DIPNOT, onay: "2003-09-23 (onay)" });
    expect((await ac([{ ...TR, onay: "23 Sep\t 2003 <SUP>7</SUP>" }])).bilgi).toMatchObject({ dipnot: DIPNOT, onay: "2003-09-23 (onay)" });
    expect((await ac([{ ...TR, ad: "Türkiye <a class='noteIndex' href='#12'>12</a>" }])).bilgi).toMatchObject({ devlet: "Türkiye", dipnot: DIPNOT });
    // Kaydedilen CEDAW sayfasında bir satır sekiz dipnot taşıyor (522 karakter).
    const cok = Array.from({ length: 30 }, (_, i) => `<A onclick='ShowNoteAll()' href='#${i + 10}' class='noteIndex'>${i + 10}</A>`).join(", ");
    expect((await ac([{ ...TR, ad: `Türkiye <SUP>${cok} </SUP>` }])).bilgi).toMatchObject({ devlet: "Türkiye", dipnot: DIPNOT });
    expect((await ac([TR, { ad: "Uruguay", onay: "1 Apr\t 1970 ", dipnot: "8" }])).bilgi).not.toHaveProperty("dipnot");
  });

  test("ayraçlı onayı sayfa da taraf saymaz: sayı tutar", async () => {
    expect((await ac([{ ad: "Uruguay", onay: "[1 Apr\t 1970 ]" }])).bilgi["durum"]).toContain("bu tabloda yok");
  });

  test("yeni verilen belgede yürürlük başlamamış olabilir", async () => {
    expect(await durumu({ ad: "Türkiye", onay: "1 Dec\t 2026 " })).toContain("taraf; onay belgesi 2026-12-01 tarihinde verildi (yeni: yürürlük daha başlamamış olabilir)");
    expect(await durumu({ ad: "Türkiye", onay: "1 Jul\t 2026 " })).not.toContain("yeni");
  });

  test("satiri_olmayan_devlet", async () => {
    const { bilgi, uyarilar } = await ac([{ ad: "Turkmenistan", onay: "1 May\t 1997 a" }]);
    expect(bilgi["durum"]).toBe("bu tabloda yok: ne taraf ne imzacı görünüyor");
    expect(bilgi["devlet"]).toBe("Türkiye");
    expect(uyarilar).toEqual([]);
  });

  test("ulke_adinin_yazilisi", async () => {
    for (const ad of ["Türkiye", "Turkey", "T&uuml;rkiye", "Republic of Türkiye", "Tu\u0308rkiye"]) expect(await durumu({ ...TR, ad }), ad).toContain("taraf; onay belgesi 2003-09-23");
    expect(await durumu({ ...TR, dipnot: "6" })).toContain("çekince ya da beyan kaydı var");
  });
});

describe("başka devlet", () => {
  const DEVLETLER: Satir[] = [TR, { ad: "Congo", onay: "5 Oct\t 1983 a" }, { ad: "Democratic Republic of the Congo", onay: "1 Nov\t 1976 a" }, { ad: "Iran (Islamic Republic of)", onay: "24 Jun\t 1975 " }, { ad: "Republic of Korea", onay: "10 Apr\t 1990 a" }, { ad: "Democratic People's Republic of Korea", onay: "14 Sep\t 1981 a" }, { ad: "Côte d'Ivoire", onay: "26 Mar\t 1992 a" }];

  test.each([
    ["Congo", "Congo", "1983-10-05"],
    ["Iran", "Iran (Islamic Republic of)", "1975-06-24"],
    ["iran", "Iran (Islamic Republic of)", "1975-06-24"],
    ["Republic of Korea", "Republic of Korea", "1990-04-10"],
    ["Cote d'Ivoire", "Côte d'Ivoire", "1992-03-26"],
    ["Turkey", "Türkiye", "2003-09-23"],
  ])("%j → %j", async (ad, devlet, gun) => {
    const { oge, bilgi } = await ac(DEVLETLER, `untc:IV-4:${ad}`);
    expect(bilgi["devlet"]).toBe(devlet);
    expect(bilgi["durum"]).toContain(gun);
    expect(oge.kimlik).toBe(`untc:IV-4:${ad}`);
  });

  test("baska_devletin_satiri_verilmez: adı içinde geçen satır seçilmez, yalnız adı yazılır", async () => {
    const YOK = "adı İngilizce ve BM'nin yazdığı gibi yazdıysanız ne taraf ne imzacı görünüyor";
    const satirlar: Satir[] = [...DEVLETLER, { ad: "South Sudan", onay: "5 Feb\t 2024 a" }, { ad: "Romania", onay: "9 Dec\t 1974 " }];
    for (const [ad, adaylar] of [["Korea", "Republic of Korea; Democratic People's Republic of Korea"], ["Sudan", "South Sudan"], ["Oman", "Romania"]] as const) {
      const { bilgi, uyarilar } = await ac(satirlar, `untc:IV-4:${ad}`);
      expect(bilgi["durum"], ad).toBe(`«${ad}» adıyla satır yok (içinde geçenler: ${adaylar}); ${YOK}`);
      expect(bilgi["devlet"], ad).toBe(ad);
      expect(bilgi, ad).not.toHaveProperty("onay");
      expect(uyarilar, ad).toEqual(["eslesme_belirsiz"]);
    }
    expect((await ac(satirlar, "untc:IV-4:Almanya")).bilgi["durum"]).toBe(`«Almanya» adıyla satır yok; ${YOK}`);
  });
});

describe("sayfanın bütünlüğü", () => {
  const kayma = { sebep: "ayristirma_kaymasi", istek: 1 };

  test("sayısı tutmayan tabloda bulunmayan devlet «yok» değildir; bulunan satır verilir", async () => {
    for (const ayar of [{ taraf: 175 }, { imzaci: 3 }, { taraf: null }]) {
      for (const islem of ["ara", "getir"] as const) expect(await hatasi(html(sayfa([], ayar)), islem, { kimlik: "untc:IV-4" }), JSON.stringify(ayar)).toEqual({ ...kayma, ayrinti: "sayi_tutmuyor" });
      const { bilgi, uyarilar } = await ac([TR], "untc:IV-4", ayar);
      expect(bilgi["durum"]).toContain("taraf; onay belgesi 2003-09-23");
      expect(uyarilar).toEqual(["ayristirma_kaymasi_olasi"]);
    }
    expect((await ac([], "untc:IV-4", { imzaci: null })).bilgi["durum"]).toContain("bu tabloda yok"); // imzacısı olmayan sözleşmede sayısı da yazmaz
  });

  test("bos_tablodan_taraf_degil_cikmaz", async () => {
    // Boş tablo, yazmayan ya da 0 sayı ve boş onay hücresi: hepsi hatadır, kanarya da böyle görür.
    for (const ayar of [{ dolgu: 0, taraf: null, imzaci: null }, { dolgu: 0, taraf: 0, imzaci: 0 }, { dolgu: 0 }, { taraf: null, imzaci: null }]) expect(await hatasi(html(sayfa([], ayar)), "ara", manifestler.kaynaklar.untc.kanarya.govde), JSON.stringify(ayar)).toEqual({ ...kayma, ayrinti: "sayi_tutmuyor" });
    for (const satir of [{ ad: "Türkiye", imza: "15 Aug\t 2000 " }, { ad: "Türkiye" }, { ad: "Türkiye", onay: "[23 Sep\t 2003 ]" }]) expect(await hatasi(html(sayfa([satir], { taraf: 26 })), "ara", manifestler.kaynaklar.untc.kanarya.govde), JSON.stringify(satir)).toEqual({ ...kayma, ayrinti: "sayi_tutmuyor" });
  });

  test("ortasından kesilen sayfada tablo verilmez", async () => {
    const tam = sayfa([TR]);
    for (const kesik of [tam.slice(0, tam.indexOf("Türkiye")), tam.slice(0, tam.indexOf("Türkiye") + 60), tam.slice(0, tam.indexOf("tblgrid") - 20)]) expect(await hatasi(html(kesik), "ara", { kimlik: "untc:IV-4" })).toEqual({ ...kayma, ayrinti: "tablo_yok" });
    // Tablodan sonra kesildiyse çekincenin türü bilinmez, varlığı satırdaki bağdan söylenir.
    const { ogeler } = await cagir(html(tam.slice(0, tam.indexOf('<a name="EndDec"'))), "ara", { kimlik: "untc:IV-4" });
    expect(ogeler[0]!.bilgi["durum"]).toContain("çekince, beyan, itiraz ya da bildirim kaydı var");
  });

  test("sütunu tanınmayan tablo okunmaz; başlığın öbür yazımları okunur", async () => {
    for (const sutunlar of [["Participant", "Signature", "Remarks"], ["Participant", "Date", "Ratification"], ["State", "Signature", "Ratification"]] as [string, string, string][]) expect(await hatasi(html(sayfa([TR], { sutunlar })), "ara", { kimlik: "untc:IV-4" }), sutunlar.join()).toEqual({ ...kayma, ayrinti: "tablo_yok" });
    for (const sutunlar of [["Participant", "Signature, Succession to signature(d)", "Formal confirmation(c), Accession(a), Ratification"], ["Participant <SUP>1</SUP>", "Signature", "Ratification, Acceptance(A)"]] as [string, string, string][]) expect((await ac([TR], "untc:IV-4", { sutunlar })).bilgi["onay"]).toBe("2003-09-23 (onay)");
  });

  test("sozlesme_adi_denetlenir", async () => {
    const uyusmaz = { sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi", istek: 1 };
    for (const baslik of ["5. International Covenant on Civil and Political Rights", "4. Optional Protocol to the International Covenant on Civil and Political Rights", "4. International Covenant on Economic, Social and Cultural Rights"]) expect(await hatasi(html(sayfa([TR], { baslik })), "ara", { kimlik: "untc:IV-4" }), baslik).toEqual(uyusmaz);
    expect(await hatasi(html(sayfa([TR], { baslik: "" })), "ara", { kimlik: "untc:IV-4" })).toEqual({ ...kayma, ayrinti: "sozlesme_adi_yok" });
    // Aynı günün iki protokolü yalnız adlarından ayrılır.
    const silahli = "11. b Optional Protocol to the Convention on the Rights of the Child on the involvement of children in armed conflict";
    for (const baslik of [silahli, silahli.replace(". b ", ".b. "), `${silahli} <SUP>1</SUP>`]) expect((await ac([TR], "untc:IV-11-b", { baslik })).oge.kimlik).toBe("untc:IV-11-b");
    expect(await hatasi(html(sayfa([TR], { baslik: silahli })), "ara", { kimlik: "untc:IV-11-c" })).toEqual(uyusmaz);
  });

  test("uc_mb_sayfa_hizli", async () => {
    // Kaydedilen sayfanın boyu; kapanmayan etiketler ve yarım bölüm başlıkları aramayı yavaşlatmaz.
    const govde = sayfa([TR], { kuyruk: '<SUP><A href="#EndDec" _dgDec_ctl02_divParticipant" STATUS AS AT : '.repeat(20_000) }).replace("z1WW", "A".repeat(1_800_000));
    expect(govde.length).toBeGreaterThan(3_000_000);
    const bas = performance.now();
    const s = await cagir(html(govde), "ara", { kimlik: "untc:IV-4" });
    expect(s.ogeler[0]!.bilgi["durum"]).toContain("taraf; onay belgesi 2003-09-23");
    expect(performance.now() - bas).toBeLessThan(3_000);
  });

  test.each([
    ["_dgDec_ctl02_divParticipant\" ", "kuyruk"],
    ["_tcTreaty\" ", "baş"],
    ["_rptStatus_ctl00_tcText\" STATUS AS AT ", "baş"],
    ["<sup ", "tablo"],
    ["<a #EndDec ", "tablo"],
    ["<a #EndDec", "tablo etiketi"],
    ["<td ", "tablo"],
    ["<a href='#1", "tablo"],
  ])("kapanmayan %j yinelenince de hızlıdır (%s)", async (parca, yer) => {
    const dolgu = parca.repeat(Math.ceil(3_000_000 / parca.length));
    const tam = sayfa([TR]);
    const govde = yer === "kuyruk" ? tam.replace("</form>", () => `${dolgu}</form>`) : yer === "baş" ? tam.replace("<input", () => `${dolgu}<input`) : tam.replace("\t<tr class=\"trBWhite\">", (s) => `${dolgu}${s}`);
    const bas = performance.now();
    await cagir(html(govde), "ara", { kimlik: "untc:IV-4" }).catch(() => undefined);
    expect(performance.now() - bas).toBeLessThan(4_000);
  });
});

describe("konu_aramasi", () => {
  test.each([
    ["CEDAW", ["IV-8", "IV-8-b"]],
    ["Türkiye CEDAW'a taraf mı", ["IV-8", "IV-8-b"]],
    ["kadınlara karşı ayrımcılık", ["IV-8", "IV-8-b"]],
    ["ırk ayrımcılığı", ["IV-2"]],
    ["medeni ve siyasi haklar", ["IV-4", "IV-5", "IV-12"]],
    ["ICCPR", ["IV-4", "IV-5", "IV-12"]],
    ["ölüm cezası", ["IV-12"]],
    ["ekonomik sosyal kültürel haklar", ["IV-3", "IV-3-a"]],
    ["işkence", ["IV-9", "IV-9-b"]],
    ["çocuk hakları sözleşmesi", ["IV-11", "IV-11-b", "IV-11-c", "IV-11-d"]],
    ["child pornography", ["IV-11-c"]],
    ["engelli hakları", ["IV-15", "IV-15-a"]],
    ["1966 sözleşmesi", ["IV-2", "IV-3", "IV-4", "IV-5"]],
  ])("%j → %j, istek atılmaz", async (metin, cidler) => {
    const s = await cagir(html(sayfa([TR])), "ara", { metin });
    expect(s.ogeler.map((o) => o.kimlik).sort()).toEqual(cidler.map((c) => `untc:${c}`).sort());
    expect([s.toplam, s.ag.cagri]).toEqual([cidler.length, 0]);
  });

  test("sorgusuz: hepsi; durum okunmadığını söyler", async () => {
    const s = await cagir(html(sayfa([TR])), "ara", {});
    expect([s.toplam, s.ogeler.length, s.ag.cagri]).toEqual([16, 16, 0]);
    for (const o of s.ogeler) expect(o).toMatchObject({ metin_durumu: "acilabilir", bilgi: { durum: "tablo okunmadı: kimlik ile açın" } });
  });

  test("bağlı olmayan sözleşme ve bozuk kimlik için istek atılmaz", async () => {
    const yanit = () => html(sayfa([TR]));
    expect(await cagir(yanit(), "ara", { metin: "deniz ticareti" })).toMatchObject({ ogeler: [], toplam: 0 });
    expect(await hatasi(yanit(), "ara", { metin: "CEDAW", sayfa: 2 })).toEqual({ sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde", istek: 0 });
    for (const islem of ["ara", "getir"] as const) {
      for (const kimlik of ["untc:IV-6", "untc:IV-2-a", "untc:IV-6:Germany"]) expect(await hatasi(yanit(), islem, { kimlik }), kimlik).toEqual({ sebep: "http_404", ayrinti: "bagli_olmayan_sozlesme", istek: 0 });
      for (const kimlik of ["untc:4", "untc:IV-4&x=1", "IV-4", "untc:IV-4:", "untc:IV-4:<b>", "hcch:24", 4, null]) expect(await hatasi(yanit(), islem, { kimlik }), String(kimlik)).toEqual({ sebep: "ayristirma", ayrinti: "gecersiz_kimlik", istek: 0 });
    }
  });

  test("gövde şeması: devlet adı yalnız bu kaynakta boşluk ve harf taşır", () => {
    for (const islem of ["ara", "getir"]) {
      const gecer = (kimlik: string, kaynak = "untc") => govdeGecerliMi(kaynak, islem, { kimlik }, "resmi_veri");
      for (const k of ["untc:IV-4", "untc:IV-11-b", "untc:IV-4:United States of America", "untc:IV-4:Côte d'Ivoire", "untc:IV-4:Iran (Islamic Republic of)"]) expect(gecer(k), k).toBe(true);
      for (const k of ["untc:IV-4:<b>x</b>", "untc:IV-4:Tür\u0000kiye", "untc:IV-4:Tür\nkiye", "untc:IV-4:Türkiye\n", "untc:IV-4:\u202eTürkiye", "untc:IV-4:a:b", "untc:IV-4:", `untc:IV-4:${"a".repeat(90)}`, "hcch:24"]) expect(gecer(k), JSON.stringify(k)).toBe(false);
      for (const k of ["hcch:United States", "cellar:Türkiye"]) expect(gecer(k, k.split(":")[0]!), k).toBe(false);
    }
  });

  test("kanarya kaydı: beklenen alanlar kayıttan türeyenle aynı", async () => {
    const { islem, govde, beklenen_en_az } = manifestler.kaynaklar.untc.kanarya;
    const s = await cagir(html(sayfa([TR])), "ara", govde);
    expect([islem, s.toplam >= beklenen_en_az, s.ag.cagri]).toEqual(["ara", true, 1]);
    expect(kanaryaBeklenenAlanlar("untc", govde)).toEqual(turetilenAlanlar(s));
  });
});

describe("resmi_veri ile", () => {
  async function sor(yanit: Parameters<typeof sahteAg>[0], girdi: Record<string, unknown>) {
    const m = structuredClone(manifestler) as Manifestler;
    Object.assign((m.kaynaklar as unknown as Record<string, object>)["untc"]!, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
    const ag = sahteAg(yanit);
    const kaynaktan = async (i: CagriIstegi) =>
      (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: m as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc;
    const kv = { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined };
    const baglam = { env: { KUNYE_KV: kv, HAM: {} }, manifestler: m, bekci: () => ({ cagir: kaynaktan, durum: async () => ({ devre: "kapali", son_kanarya: {} }) }), arsiv: null } as unknown as AracBaglami;
    const r = await resmiVeri({ kaynak: "untc", ...girdi }, baglam);
    expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
    const zarf = Zarf.parse(r.structuredContent);
    return { zarf, yazi: JSON.stringify(zarf), notlar: zarf.sorgu_yorumu.notlar.join("\n"), istek: ag.cagri };
  }

  test("kimlikle açılır; kaynak ve koşulu anılır, çekincenin metni verilmez", async () => {
    for (const kimlik of ["IV-4", "untc:IV-4"]) {
      const { zarf, yazi, notlar, istek } = await sor(html(sayfa([TR])), { kimlik });
      expect([zarf.durum, zarf.toplam, istek]).toEqual(["sonuc_var", 1, 1]);
      expect(yazi).toContain("çekince ya da beyan kaydı var");
      expect(yazi).not.toMatch(/GIZLI|Ornekistan/);
      for (const n of ["Atıf: Kaynak: Birleşmiş Milletler Antlaşmalar Koleksiyonu", "ticari amaçla kullanılamaz, yeniden dağıtılamaz", "Onayını Resmî Gazete'den doğrulayın."]) expect(notlar).toContain(n);
    }
  });

  test("tablodaki_her_devlet_acilir", async () => {
    expect(new Set(DEVLET_ADLARI).size).toBe(181);
    const satirlar: Satir[] = DEVLET_ADLARI.map((ad) => ({ ad, onay: "4 Oct\t 1991 a" }));
    const govde = sayfa(satirlar, { dolgu: 0 });
    for (const ad of DEVLET_ADLARI) {
      const { zarf, istek } = await sor(html(govde), { kimlik: `IV-4:${ad}` });
      const oge = (zarf.sonuclar as ResmiVeri[])[0];
      expect([oge?.bilgi["devlet"], istek], ad).toEqual([ad, 1]);
      expect(oge!.bilgi["durum"], ad).toContain("taraf; katılım belgesi 1991-10-04");
    }
    for (const [yazilan, ad] of [["Türkiye Cumhuriyeti", "Türkiye"], ["Turkey", "Türkiye"], ["Tu\u0308rkiye", "Türkiye"], ["Côte d’Ivoire", "Côte d'Ivoire"], ["viet nam", "Viet Nam"]] as const) expect(((await sor(html(govde), { kimlik: `IV-4:${yazilan}` })).zarf.sonuclar as ResmiVeri[])[0]?.bilgi["devlet"], yazilan).toBe(ad);
  }, 60_000);

  test("bozuk tablo «yok» demez; bağlı olmayan sözleşme bağlıları söyler", async () => {
    const bozuk = await sor(html(sayfa([], { taraf: 175 })), { kimlik: "IV-4" });
    expect(bozuk.zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi" });
    expect(bozuk.yazi).not.toMatch(/bu tabloda yok/);
    const yok = await sor(html(sayfa([TR])), { kimlik: "IV-6" });
    expect([yok.zarf.sebep, yok.istek]).toEqual(["http_404", 0]);
    expect(yok.notlar).toContain("kadınlara karşı ayrımcılık (IV-8");
  });
});
