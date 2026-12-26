// TBMM Kütüphanesi'nin açık arşivi (`src/kaynak/adaptorler/tbmm.ts`, Tur 18). Ağ sahtedir; yanıtların öğe yapısı 25 Aralık 2026'da kaydedilen Atom ve OAI yanıtlarınınkidir, başlıklar ve kişi adları uydurmadır.

import { describe, expect, test } from "vitest";

import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { tbmmAdaptoru } from "../../../src/kaynak/adaptorler/tbmm";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { AramaSonucu, type ResmiVeri } from "../../../src/tipler";
import { html, istemciYap } from "../yardimci";
import { aracDuzeni, notlar } from "./duzen";

const KOK = "https://acikerisim.tbmm.gov.tr";
const KISI = "Örnekoğlu, Deneme";

type Girdi = { no?: number; baslik?: string; yayin?: string | null; ek?: string };
const girdi = ({ no = 4001, baslik = "Örnek Komisyonu faaliyet raporu : 1 Ekim 2008 - 30 Eylül 2009", yayin = "2009-01-01", ek = "" }: Girdi = {}): string =>
  `<entry><title>${baslik}</title><link href="${KOK}/handle/11543/${no}" rel="alternate"/><author><name>${KISI}</name></author><id>${KOK}/handle/11543/${no}</id><updated>2026-03-05T11:39:52Z</updated>` +
  (yayin === null ? "" : `<published>${yayin}T00:00:00Z</published>`) +
  `<summary type="text">dc.title: ${baslik}\ndc.description.abstract: ${KISI} tarafından hazırlanan gizli özet.\n</summary><dc:creator>${KISI}</dc:creator>${yayin === null ? "" : `<dc:date>${yayin}T00:00:00Z</dc:date>`}${ek}</entry>`;
type Akis = { toplam?: number | null; ilk?: number; sayfa?: number; boy?: number };
const akis = (girdiler: readonly string[], { toplam = girdiler.length, ilk = 1, sayfa = 1, boy = 20 }: Akis = {}): string =>
  `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/"><title>TBMM Açık Erişim</title><link href="${KOK}" rel="alternate"/><id>${KOK}</id><updated>2026-12-25T18:59:43Z</updated><dc:date>2026-12-25T18:59:43Z</dc:date>` +
  `<opensearch:itemsPerPage>${boy}</opensearch:itemsPerPage>${toplam === null ? "" : `<opensearch:totalResults>${toplam}</opensearch:totalResults>`}<opensearch:startIndex>${ilk}</opensearch:startIndex><opensearch:Query role="request" searchTerms="%C3%B6rnek" startPage="${sayfa}"/>${girdiler.join("")}</feed>`;
const coklu = (n: number, bas = 4000): string[] => Array.from({ length: n }, (_, i) => girdi({ no: bas - i }));
const atom = (govde: string): Response => new Response(govde, { headers: { "content-type": "application/atom+xml;charset=UTF-8" } });

const kayit = (tarihler: readonly string[], { baslik = "Örnek Komisyonu raporu", no = 4001 } = {}): string =>
  `<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="static/style.xsl"?><OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><responseDate>2026-12-25T17:57:14Z</responseDate><request verb="GetRecord">${KOK}/server/oai/request</request><GetRecord><record><header><identifier>oai:acikerisim.tbmm.gov.tr:11543/${no}</identifier><datestamp>2026-03-05T11:39:52Z</datestamp></header><metadata><oai_dc:dc xmlns:dc="http://purl.org/dc/elements/1.1/">\n   <dc:title>${baslik}</dc:title>\n   <dc:title>İkinci ad</dc:title>\n   <dc:creator>${KISI}</dc:creator>\n   <dc:contributor>${KISI}</dc:contributor>\n   <dc:description>${KISI} hazırladı</dc:description>\n` +
  tarihler.map((t) => `   <dc:date>${t}</dc:date>\n`).join("") +
  `   <dc:type>Book</dc:type>\n</oai_dc:dc></metadata></record></GetRecord></OAI-PMH>`;
const oaiHatasi = (kod: string): string => `<?xml version="1.0" encoding="UTF-8"?><OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><responseDate>2026-12-25T17:57:14Z</responseDate><request>${KOK}/server/oai/request</request><error code="${kod}">örnek</error></OAI-PMH>`;
const silinmis = `<?xml version="1.0" encoding="UTF-8"?><OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><GetRecord><record><header status="deleted"><identifier>oai:acikerisim.tbmm.gov.tr:11543/4001</identifier><datestamp>2020-01-13T15:03:51Z</datestamp></header></record></GetRecord></OAI-PMH>`;

/** Sitenin arama yerine döndürdüğü boş uygulama sayfası (25 Aralık 2026). */
const KABUK = `<!DOCTYPE html>\n<html data-critters-container>\n<head>\n  <meta charset="UTF-8">\n  <base href="/">\n  <title>TBMM Kütüphanesi Açık Erişim Sistemi</title>\n</head>\n<body>\n  <ds-app></ds-app>\n<script src="main.js" type="module"></script></body>\n</html>`;

const cagir = async (islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown>) => {
  const { istemci, ag } = istemciYap("tbmm", yanit);
  const s = AramaSonucu.parse(await tbmmAdaptoru.islemler[islem]!(istemci, govde));
  return { ...s, ogeler: s.ogeler as ResmiVeri[], adresler: ag.istekler.map((i) => i.url) };
};
const ara = (govde: string, istek: Record<string, unknown> = {}) => cagir("ara", atom(govde), { metin: "örnek", ...istek });
const hatasi = async (yanit: Response, govde: Record<string, unknown> = { metin: "örnek" }, islem: "ara" | "getir" = "ara") => {
  const { istemci, ag } = istemciYap("tbmm", yanit);
  const hata = await tbmmAdaptoru.islemler[islem]!(istemci, govde).then(
    () => null,
    (e: unknown) => e,
  );
  expect(hata).toBeInstanceOf(AdaptorHatasi);
  const { sebep, ayrinti } = hata as AdaptorHatasi;
  return [sebep, ayrinti, ag.cagri];
};

describe("ara", () => {
  test("öge: başlık, yayın yılı, kalıcı adres; metin verilmez", async () => {
    const s = await ara(akis([girdi({ baslik: "Örnek &amp; Deneme  Kurultayı\n raporu" })]));
    expect(s.ogeler).toEqual([
      { tip: "resmi_veri", kaynak: "tbmm", kimlik: "tbmm:11543/4001", kurum: "TBMM Kütüphanesi", veri_turu: "yayin", tarih: null, baslik: "Örnek & Deneme Kurultayı raporu", metin_durumu: "verilmiyor", resmi_link: `${KOK}/handle/11543/4001`, bilgi: { yayin_yili: "2009" } },
    ]);
    expect([s.toplam, s.uyarilar]).toEqual([1, []]);
    expect(s.adresler).toEqual([`${KOK}/server/opensearch/search?query=%C3%B6rnek&rpp=20&format=atom`]);
  });

  test("kisi_adi_alani_okunmaz: yazar ve özet yanıta girmez", async () => {
    const [bulunan, acilan] = [await ara(akis([girdi()])), await cagir("getir", atom(kayit(["2009"])), { kimlik: "tbmm:11543/4001" })];
    for (const s of [bulunan, acilan]) {
      expect(s.ogeler).toHaveLength(1);
      expect(JSON.stringify(s.ogeler)).not.toMatch(/Örnekoğlu|Deneme|gizli özet/);
    }
  });

  // `updated` ve akışın `dc:date`i yayın tarihi değildir; tam gün yazan `published` da arşive yükleme günü olabilir (100 kayıtta tam gün yazan 6'nın 3'ü).
  test.each([
    ["yalnız yıl", "1948-01-01", { yayin_yili: "1948" }],
    ["yazmıyor", null, {}],
    ["tam gün", "2015-08-12", { kayittaki_tarih: "2015-08-12 (yayın günü olmayabilir: bazı kayıtlarda arşive yükleme günüdür)" }],
    ["ayın ilk günü", "2019-03-01", { kayittaki_tarih: "2019-03-01 (yayın günü olmayabilir: bazı kayıtlarda arşive yükleme günüdür)" }],
    ["takvimde olmayan gün", "2015-02-30", {}],
  ])("yayın tarihi: %s", async (_ad, yayin, bilgi) => {
    const s = await ara(akis([girdi({ yayin })]));
    expect([s.ogeler[0]!.tarih, s.ogeler[0]!.bilgi]).toEqual([null, bilgi]);
  });

  const DUSEN = { baslik_notu: "başlığın « / » sonrasındaki bir bölüm verilmedi: kurum adı tanınmadı, kişi adı olabilir; tamamı kayıt sayfasında" };
  test.each([
    ["parti adı kalır", "Program ve tüzük / Örnek ve Deneme Partisi", "Program ve tüzük / Örnek ve Deneme Partisi", {}],
    ["Meclis adı kalır", "Örnek rapor / T.B.M.M. Basımevi", "Örnek rapor / T.B.M.M. Basımevi", {}],
    ["kişi adı düşer", "Örnek hukuku / Deneme Örnekoğlu", "Örnek hukuku", DUSEN],
    ["soyadı kurum sözüne benzeyen kişi düşer", "Örnek hukuku / Deneme Kurum, Örnek Birlik", "Örnek hukuku", DUSEN],
    ["kurum kalır, kişi düşer", "Örnek hukuku / hazırlayan Deneme Örnekoğlu ; Örnek Üniversitesi", "Örnek hukuku / Örnek Üniversitesi", DUSEN],
    ["boş sorumluluk bölümü", "Örnek hayatı-eserleri /", "Örnek hayatı-eserleri", {}],
    ["esas numarası bölüm değildir", "Örnek tutanakları (esas no: 1960/21)", "Örnek tutanakları (esas no: 1960/21)", {}],
    ["rakam kalır", "Örnek takvimi 2007 / 2008", "Örnek takvimi 2007 / 2008", {}],
    ["konu olan kişi başlıkta kalır", "Deneme Örnekoğlu Genel Kurul Konuşmaları", "Deneme Örnekoğlu Genel Kurul Konuşmaları", {}],
    ["virgüllü komisyon adı bölünmez", "Örnek raporu / Örnek, Deneme ve Sınama Komisyonu", "Örnek raporu / Örnek, Deneme ve Sınama Komisyonu", {}],
    ["virgülle kuruma bitişik kişi düşer", "Örnek raporu / Deneme Örnekoğlu, Örnek Partisi", "Örnek raporu", DUSEN],
    ["«ve» ile kuruma bağlı kişi düşer", "Örnek hukuku / Deneme Örnekoğlu ve TBMM Kütüphanesi", "Örnek hukuku", DUSEN],
    ["«&» ile kuruma bağlı kişi düşer", "Örnek hukuku / Deneme Örnekoğlu & Örnek Partisi", "Örnek hukuku", DUSEN],
    ["«and» ile kuruma bağlı kişi düşer", "Sample / Deneme Örnekoğlu and Sample Committee", "Sample", DUSEN],
    ["virgülle kuruma bitişik soyadı düşer", "Örnek hukuku / Örnekoğlu, TBMM Başkanlığı", "Örnek hukuku", DUSEN],
    ["iki kurum kalır", "Örnek hukuku / Örnek Vakfı ve Deneme Partisi", "Örnek hukuku / Örnek Vakfı ve Deneme Partisi", {}],
    ["iyeliksiz «Parti»", "Tüzük / Örnek Parti", "Tüzük / Örnek Parti", {}],
    ["bölüden sonra boşluk yok", "Örnek hukuku /Deneme Örnekoğlu", "Örnek hukuku", DUSEN],
    ["bölüden önce boşluk yok", "Örnek hukuku/ Deneme Örnekoğlu", "Örnek hukuku", DUSEN],
    ["bölü başlığın kendisinde: yıllar", "1961 / 1982 anayasaları", "1961 / 1982 anayasaları", {}],
    ["bölü başlığın kendisinde: yıl ve tek söz", "1961 / 1982 UYGULAMASI", "1961 / 1982 UYGULAMASI", {}],
    ["bölü başlığın kendisinde: rapor", "Avrupa Birliği / Türkiye ilişkileri raporu", "Avrupa Birliği / Türkiye ilişkileri raporu", {}],
    ["başlığın bölüsü kalır, ardındaki kişi düşer", "1961 / 1982 anayasaları / Deneme Örnekoğlu", "1961 / 1982 anayasaları", DUSEN],
    ["raporu yazan kişi düşer", "Örnek araştırma / Deneme Örnekoğlu başkanlığındaki komisyonun raporu", "Örnek araştırma", DUSEN],
    ["tırnak içindeki ad da addır", "Örnek araştırma / “Deneme” “Örnekoğlu” raporu", "Örnek araştırma", DUSEN],
    ["kurumun başkanı kişidir", "Örnek raporu / TBMM Başkanı Deneme Örnekoğlu", "Örnek raporu", DUSEN],
    ["büyük harfle kurum", "ÖRNEK RAPOR / ÖRNEK PARTİSİ (ÖP)", "ÖRNEK RAPOR / ÖRNEK PARTİSİ (ÖP)", {}],
    ["İngilizce kurum", "Sample / SAMPLE COMMITTEE", "Sample / SAMPLE COMMITTEE", {}],
  ])("sorumluluk bölümü: %s", async (_ad, ham, baslik, bilgi) => {
    const [oge] = (await ara(akis([girdi({ baslik: ham, yayin: null })]))).ogeler;
    expect([oge!.baslik, oge!.bilgi]).toEqual([baslik, bilgi]);
  });

  test("uzun başlık kırpılır", async () => {
    const [oge] = (await ara(akis([girdi({ baslik: "ö".repeat(900) })]))).ogeler;
    expect(oge!.baslik).toHaveLength(600);
  });

  test.each([
    ["alan adıyla arama yapılmaz", "dc.contributor.author:Örnek", "dc.contributor.author Örnek"],
    ["arama işleçleri düşer", '+"faaliyet raporu" AND (2008 OR NOT 2009)*~', "faaliyet raporu and 2008 or not 2009"],
    ["bölü, kesme, tire", "10/86 Meclis'in Meclis-i Âyan", "10 86 Meclis'in Meclis-i Âyan"],
    ["ayrışık yazım birleşir", "go\u0308ru\u0308s\u0327", "görüş"],
  ])("sorgu: %s", async (_ad, metin, giden) => {
    const { adresler } = await ara(akis([girdi()]), { metin });
    expect(new URL(adresler[0]!).searchParams.get("query")).toBe(giden);
  });

  test("aranacak söz yoksa istek gitmez", async () => {
    expect(await hatasi(atom(akis([])), { metin: "*:*" })).toEqual(["ayristirma", "gecersiz_sorgu", 0]);
    expect(await hatasi(atom(akis([])), {})).toEqual(["ayristirma", "aramasiz_kaynak", 0]);
  });

  // `start` 0'dan sayar; yanıtın `startIndex`i 0'dan da 1'den de sayıyor olabilir (kayıtlı ilk sayfada 1).
  test.each([20, 21])("ikinci sayfa: tek istek, `start` ile; startIndex %i", async (ilk) => {
    const s = await ara(akis(coklu(20), { toplam: 609, ilk, sayfa: 2 }), { sayfa: 2 });
    expect([s.toplam, s.ogeler.length, s.uyarilar]).toEqual([609, 20, []]);
    expect(s.adresler).toEqual([`${KOK}/server/opensearch/search?query=%C3%B6rnek&rpp=20&format=atom&start=20`]);
  });

  test("son sayfa kısadır, eksik sayılmaz", async () => {
    expect(await ara(akis(coklu(9), { toplam: 609, ilk: 601, sayfa: 31 }), { sayfa: 31 })).toMatchObject({ toplam: 609, uyarilar: [] });
  });

  test("sonuç yoksa boş döner: hata değildir", async () => {
    expect(await ara(akis([], { toplam: 0 }))).toMatchObject({ ogeler: [], toplam: 0, uyarilar: [] });
  });

  test("okunamayan kayıt söylenir, öbürleri kalır", async () => {
    const bozuk = [girdi({ no: 4002 }).replaceAll("/handle/11543/4002", "/items/4002"), girdi({ no: 4003, baslik: " " }), girdi({ no: 4005, baslik: "/ Deneme Örnekoğlu" }), girdi({ no: 4006, baslik: "/Deneme Örnekoğlu" }), girdi({ no: 4004 }).replaceAll(KOK, "https://ornek.test")];
    for (const b of bozuk) {
      const s = await ara(akis([girdi(), b]));
      expect([s.ogeler.map((o) => o.kimlik), s.toplam, s.uyarilar]).toEqual([["tbmm:11543/4001"], 2, ["ayristirma_kaymasi_olasi"]]);
    }
    expect((await ara(akis(coklu(18), { toplam: 609 }))).uyarilar).toEqual(["ayristirma_kaymasi_olasi"]); // sayfada 20 olmalıydı
  });
});

describe("boş sayılmayan yanıtlar", () => {
  const tam = akis([girdi()]);
  test.each([
    ["uygulama kabuğu", KABUK, "atom_degil"],
    ["boş gövde", "", "atom_degil"],
    ["başka XML", oaiHatasi("badVerb"), "atom_degil"],
    ["yarıda kesilmiş", tam.slice(0, -40), "yarim_yanit"],
    ["ilk kayıtta kesilmiş", tam.slice(0, tam.indexOf("<author>")), "yarim_yanit"],
    ["toplam yazmıyor", akis([girdi()], { toplam: null }), "toplam_yok"],
    ["toplam var, kayıt yok", akis([], { toplam: 609 }), "kayit_okunamadi"],
    ["toplam sıfır, kayıt var", akis([girdi()], { toplam: 0 }), "toplam_uyusmuyor"],
    ["hiçbir kayıt okunamıyor", akis([girdi().replaceAll("/handle/", "/items/")]), "kayit_okunamadi"],
    ["sayfa boyu uygulanmamış", akis(coklu(10), { toplam: 609, boy: 10 }), "sayfa_boyu_uygulanmadi"],
  ])("%s: hata, «yok» değil", async (_ad, govde, ayrinti) => {
    expect(await hatasi(atom(govde))).toEqual(["ayristirma_kaymasi", ayrinti, 1]);
  });

  test("uygulama kabuğu text/html ile de hata", async () => expect(await hatasi(html(KABUK))).toEqual(["ayristirma_kaymasi", "atom_degil", 1]));

  test("istenen sayfa uygulanmamışsa ilk sayfa ikinci diye verilmez", async () => {
    expect(await hatasi(atom(akis(coklu(20), { toplam: 609 })), { metin: "örnek", sayfa: 2 })).toEqual(["ayristirma_kaymasi", "sayfa_uygulanmadi", 1]);
  });

  test("toplamın ötesindeki sayfa", async () => {
    expect(await hatasi(atom(akis([], { toplam: 30, ilk: 41, sayfa: 3 })), { metin: "örnek", sayfa: 3 })).toEqual(["http_400", "sayfa_toplamin_otesinde", 1]);
  });
});

describe("kimlikle", () => {
  const ac = (govde: string) => cagir("getir", atom(govde), { kimlik: "tbmm:11543/4001" });
  const YUKLEME = "2015-08-12T05:53:33Z";

  test("tek istek: kaydın künyesi, ilk adıyla", async () => {
    const s = await ac(kayit([YUKLEME, YUKLEME, "2009"]));
    expect(s.ogeler).toMatchObject([{ kimlik: "tbmm:11543/4001", baslik: "Örnek Komisyonu raporu", tarih: null, metin_durumu: "verilmiyor", resmi_link: `${KOK}/handle/11543/4001`, bilgi: { yayin_yili: "2009" } }]);
    expect(s.adresler).toEqual([`${KOK}/server/oai/request?verb=GetRecord&metadataPrefix=oai_dc&identifier=oai%3Aacikerisim.tbmm.gov.tr%3A11543%2F4001`]);
  });

  test.each([
    ["yükleme gününden ayrı gün yayın günüdür", [YUKLEME, YUKLEME, "2004-05-28"], "2004-05-28", { yayin_yili: "2004" }],
    ["yükleme günüyle aynı gün yayın günü sayılmaz", [YUKLEME, YUKLEME, "2015-08-12"], null, { kayittaki_tarih: "2015-08-12 (yayın günü sayılmadı: arşive yükleme günüyle aynı)" }],
    ["ay", [YUKLEME, "2019-03"], null, { yayin_yili: "2019", yayin_ayi: "2019-03" }],
    ["yazmıyor", [YUKLEME, YUKLEME], null, {}],
    ["iki ayrı yayın tarihi: seçilmez", [YUKLEME, "2009", "2011"], null, {}],
    ["yükleme günü yazmıyorsa tam gün doğrulanmamıştır", ["2015-08-12"], null, { kayittaki_tarih: "2015-08-12 (yayın günü olmayabilir: bazı kayıtlarda arşive yükleme günüdür)" }],
  ])("yayın tarihi: %s", async (_ad, tarihler, tarih, bilgi) => {
    const [oge] = (await ac(kayit(tarihler))).ogeler;
    expect([oge!.tarih, oge!.bilgi]).toEqual([tarih, bilgi]);
  });

  test("sorumluluk kuralı burada da geçer", async () => {
    expect((await ac(kayit(["2009"], { baslik: "Örnek hukuku / Deneme Örnekoğlu" }))).ogeler[0]!.baslik).toBe("Örnek hukuku");
  });

  test.each([
    ["olmayan kayıt", oaiHatasi("idDoesNotExist"), ["http_404", "kayit_yok", 1]],
    ["silinmiş kayıt", silinmis, ["http_404", "kayit_yok", 1]],
    ["başka OAI hatası", oaiHatasi("badArgument"), ["ayristirma_kaymasi", "oai_hatasi", 1]],
    ["uygulama kabuğu", KABUK, ["ayristirma_kaymasi", "oai_degil", 1]],
    ["yarıda kesilmiş", kayit(["2009"]).slice(0, -60), ["ayristirma_kaymasi", "yarim_yanit", 1]],
    ["başka kaydın yanıtı", kayit(["2009"], { no: 4009 }), ["ayristirma_kaymasi", "kayit_uyusmuyor", 1]],
    ["başlıksız kayıt", kayit(["2009"]).replace(/<dc:title>.*<\/dc:title>/g, ""), ["ayristirma_kaymasi", "kayit_okunamadi", 1]],
  ])("%s", async (_ad, govde, beklenen) => {
    expect(await hatasi(atom(govde), { kimlik: "tbmm:11543/4001" }, "getir")).toEqual(beklenen);
  });

  test.each(["tbmm:11543/0", "tbmm:11544/1", "tbmm:11543/1&verb=ListRecords", "cellar:32016R0679", 7])("geçersiz kimlik: %s, istek gitmez", async (kimlik) => {
    expect(await hatasi(atom(kayit(["2009"])), { kimlik }, "getir")).toEqual(["ayristirma", "gecersiz_kimlik", 0]);
  });
});

test("kanarya: başlığı boş gelen kayıt kaymadır", () => expect(kanaryaBeklenenAlanlar("tbmm", { metin: "anayasa" })).toEqual(["baslik"]));

describe("araç, uçtan uca", () => {
  test("gerekce_sorusuna_yonlendirir: sonuç olsa da olmasa da mevzuat_getir yazar", async () => {
    for (const govde of [akis([girdi()]), akis([], { toplam: 0 })]) {
      const z = await aracDuzeni("tbmm", () => atom(govde)).sor({ sorgu: "5237 sayılı Kanun gerekçesi" });
      expect(notlar(z)).toContain("kanun gerekçesi ve güncel Genel Kurul tutanağı burada aranmaz (mevzuat ve gerekçesi için mevzuat_ara, mevzuat_getir)");
      expect(z.sorgu_yorumu.notlar).toContain("Hukuki dayanak değildir; kütüphane yayınıdır.");
      expect(notlar(z)).toContain("Birden çok sözde hepsinin mi birinin mi arandığı ölçülmedi"); // sitenin kuralı bilinmiyor, tahmin yazılmaz
    }
  });

  test("sonuç yoksa `sonuc_yok`; uygulama kabuğunda `kaynak_erisilemedi`", async () => {
    expect(await aracDuzeni("tbmm", () => atom(akis([], { toplam: 0 }))).sor({ sorgu: "örnek" })).toMatchObject({ durum: "sonuc_yok", toplam: 0, uyari: ["sorgu_dar_olabilir"] });
    expect(await aracDuzeni("tbmm", () => html(KABUK)).sor({ sorgu: "örnek" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi" });
  });

  test("sayfa ve toplam: kaçıncı kayıtların verildiği ve sonraki sayfa yazar", async () => {
    const d = aracDuzeni("tbmm", (i) => atom(i.url.includes("start=600") ? akis(coklu(9), { toplam: 609, ilk: 601, sayfa: 31 }) : akis(coklu(20), { toplam: 609 })));
    const z = await d.sor({ sorgu: "örnek" });
    expect([z.toplam, z.sonuclar.length]).toEqual([609, 20]);
    expect(z.sorgu_yorumu.notlar).toContain("tbmm: 609 ögeden 1–20 arası verildi; sonrası için sayfa: 2");
    const son = await d.sor({ sorgu: "örnek", sayfa: 31 });
    expect(notlar(son)).not.toContain("sonrası için");
    expect(d.adresler()).toHaveLength(2);
  });

  test("yılı bilinen yayına «tarihi yazmıyor» denmez", async () => {
    const notu = async (...yayinlar: (string | null)[]): Promise<string> => notlar(await aracDuzeni("tbmm", () => atom(akis(yayinlar.map((yayin, i) => girdi({ no: 4001 + i, yayin }))))).sor({ sorgu: "örnek" }));
    const yilli = await notu("2009-01-01", "1948-01-01", "2015-08-12");
    expect(yilli).toContain("2 ögenin yayın günü bilinmiyor, yılı bilgi.yayin_yili alanında");
    expect(yilli).not.toContain("tarihi kaynağın listesinde yazmıyor");
    expect(await notu("2009-01-01", null)).toContain("1 ögenin tarihi kaynağın listesinde yazmıyor");
    expect(await notu(null)).not.toContain("yayin_yili alanında");
  });

  test("sayfa notu öbür kaynakların yanıtına girmez", async () => {
    const harita = `<?xml version="1.0"?><urlset>${Array.from({ length: 30 }, (_, i) => `<url><loc>https://acikveri.bizizmir.com/dataset/ornek-kume-${i}</loc><lastmod>2026-01-01</lastmod></url>`).join("")}</urlset>`;
    const z = await aracDuzeni("izmir_acik_veri", () => new Response(harita, { headers: { "content-type": "application/xml" } })).sor();
    expect([z.toplam, z.sonuclar.length]).toEqual([30, 20]);
    expect(notlar(z)).not.toContain("arası verildi");
  });

  test("kimlikle açılınca künye ve bağlantı döner, metin istenmez", async () => {
    const d = aracDuzeni("tbmm", () => atom(kayit(["2009"])));
    const z = await d.sor({ kimlik: "11543/4001" });
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "tbmm:11543/4001", metin_durumu: "verilmiyor" }] });
    expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
    expect(d.adresler()).toHaveLength(1);
  });

  test("sorgusuz çağrıda istek gitmez", async () => {
    const d = aracDuzeni("tbmm", () => atom(akis([girdi()])));
    await expect(d.sor({})).rejects.toThrow(/zorunlu/);
    expect(d.adresler()).toEqual([]);
  });
});
