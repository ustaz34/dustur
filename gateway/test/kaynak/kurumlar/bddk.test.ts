// BDDK düzenlemeleri ve Kurul kararları uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Satırın öğe yapısı 29 Aralık 2026'da kaydedilen 55, 58 ve 49 numaralı listelerinkidir; öbür listelerin
// yapısı ölçülmedi (aynı sayılır). Ad, numara, başlık ve adres uydurmadır.

import { describe, expect, test } from "vitest";

import { desteklenmeyenAtiflar, desteklenmeyenNotu } from "../../../src/desteklenmeyen-atif";
import { genelgeNumarasi } from "../../../src/araclar/bddk";
import { bddkBolumleri, BOLUM_AZAMI } from "../../../src/bddk";
import { listeKurumuIstegi } from "../../../src/araclar/kurum-liste";
import { bddkSatirlari } from "../../../src/kaynak/adaptorler/bddk";
import { saklananIstekMi } from "../../../src/kaynak-onbellek";
import { kurumKimligiCoz, listeAyari } from "../../../src/kurumlar";
import { kurumAdiniCoz } from "../../../src/kurum-takma-adlari";
import { manifestler } from "../../../src/manifestler";
import { bayt, html } from "../yardimci";
import { pdfKur } from "../pdf-kur";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const KOK = "https://www.bddk.org.tr/Mevzuat";
const listeAdresi = (no: number): string => `${KOK}/Liste/${no}`;

/** Sitenin satırı: başlık bağlantısı ve aynı belgeye simge bağlantısı. */
const satir = (baslik: string, href: string, tur = "dokuman"): string =>
  `<tr><td><a class="mevzuatBaslik baslikContainer" href="${href}" target="_blank" data-detayTuru="${tur}">${baslik}</a></td>` +
  `<td style="width: 40px;"><a class="btn float-right detayliGor" href="${href}" data-detayTuru="${tur}"><img src="/i.png" /></a></td></tr>`;
const belgeSatiri = (baslik: string, id: number): string => satir(baslik, `/Mevzuat/DokumanGetir/${id}`);

const sayfa = (...satirlar: string[]): string =>
  `<!DOCTYPE html><html><head><title>Mevzuat Listesi</title></head><body><nav><a href="/Mevzuat/Liste/55">Kurul Kararları</a><form method="get" action="/Home/Ara"><input name="metin"></form></nav>` +
  `<!-- <a class="mevzuatBaslik" href="/Mevzuat/DokumanGetir/999">yorumdaki satır</a> --><div class="accordionContainer"><div id="accordion"><div class="accordionBody"><table><tbody>${satirlar.join("")}</tbody></table></div></div></div></body></html>`;

const KARARLAR = [
  belgeSatiri("(17.11.2026 - 11601) Örnek Katılım Bankası A.Ş.&#39;nin temett&#252; hari&#231; ortaklık haklarının devredilmesine ilişkin Kurul Kararı", 1351),
  belgeSatiri("(04.11.2026 – 11593) Örnek Yatırım Bankası A.Ş.&#39;nin faaliyet izninin kaldırılmasına ilişkin Kurul Kararı", 1350),
  belgeSatiri("(09.11.2023- 10721) Örnek Faktoring A.Ş.&#39;ye faaliyet izni verilmesine ilişkin Kurul Kararı", 1200),
  satir("(04/05/2023 - 10594 ) Örnek Bankası kurulmasına izin verilmesine ilişkin Kurul Kararı", "/Mevzuat/Detay/1177", "info"),
];
const RG_DISI = [belgeSatiri("(01.02.2022 - 9999) Örnek Kredi Sınırına İlişkin Kurul Kararı", 700)];
const BANKA = [
  satir("Örnek Bankaların Bilgi Sistemleri Yönetmeliği", "http://www.mevzuat.gov.tr/Anasayfa/MevzuatFihristDetayIframe?MevzuatTur=7&amp;MevzuatNo=34360", "webLink"),
  belgeSatiri("Örnek Kredi Riski Yönetimine İlişkin Rehber", 800),
];
const FINANSAL = [belgeSatiri("Örnek Finansal Kiralama, Faktoring ve Finansman Şirketlerinin Kuruluş Yönetmeliği", 900)];
const TASLAK = [belgeSatiri("Örnek Faktoring İşlemlerine İlişkin Yönetmelik Taslağı", 1366)];
const MULGA = [belgeSatiri("Örnek Faktoring Şirketleri Yönetmeliği", 100)];
const LISTELER: Record<string, string[]> = { "55": KARARLAR, "56": RG_DISI, "50": BANKA, "52": FINANSAL, "58": TASLAK, "63": MULGA };

const pdf = (satirlar: readonly string[]): Response => bayt(pdfKur([{ metin: satirlar.map((s, i): [number, number, string] => [50, 780 - i * 14, s]) }]));

type Ek = { listeler?: Record<string, string[]>; belge?: () => Response };
const duzen = ({ listeler = LISTELER, belge = () => pdf(["KURUL KARARI", "Örnek gerekçe metni.", "Ortak: Uydurma Kişi, tel 0532 111 22 33"]) }: Ek = {}) =>
  aracDuzeni("bddk", ({ url }) => {
    const liste = /\/Mevzuat\/Liste\/([0-9]+)$/.exec(url)?.[1];
    if (liste === undefined) return belge();
    const satirlar = listeler[liste];
    return satirlar === undefined ? new Response("hata", { status: 500 }) : html(sayfa(...satirlar));
  });
const yollar = (d: ReturnType<typeof duzen>): string[] => d.istekler().map((i) => i.url.slice(KOK.length + 1));

describe("bddk manifesti", () => {
  test("köprüden, yalnız kendi ana makinesine, ham kopyasız", () => {
    const m = (manifestler.kaynaklar as unknown as Record<string, Record<string, unknown>>)["bddk"]!;
    expect(m).toMatchObject({ durum: "aktif", egress: "kap", kova: "bddk", ham_saklama: false, hiz: { istek: 1, saniye: 5, eszamanli: 1 }, devre_kesici_sn: 120, izinli_hostlar: ["www.bddk.org.tr"] });
    expect(manifestler.kapali.map((k) => k.kimlik)).not.toContain("bddk");
  });
});

describe("bddk bölüm seçimi", () => {
  const CEKIRDEK = ["banka", "karar", "karar_rg_disi"];
  test.each([
    ["", ["karar", "karar_rg_disi"]],
    ["uydurmasöz", CEKIRDEK],
    ["Golden Global bankasının izni ne oldu", CEKIRDEK],
    ["enflasyon muhasebesi bankalar", CEKIRDEK],
    ["faktoring faaliyet izni", ["finansal", ...CEKIRDEK]],
    ["tasarruf finansman şirketi", ["finansal", ...CEKIRDEK]],
    ["kredi kartı taksit sayısı", ["kart", "karar_rg_disi", "banka", "karar"]],
    ["ihtiyaç kredisi vade sınırı", ["karar_rg_disi", "banka", "karar"]],
    ["bddk personel yönetmeliği", CEKIRDEK],
    ["eski faizsiz bankacılık tebliği", ["mulga", ...CEKIRDEK]],
    ["yürürlükten kalkan hesap planı", ["mulga", ...CEKIRDEK]],
    ["yeni taslaklar", ["taslak"]],
    ["yönetmelik taslakları", ["taslak"]],
    ["mülga yönetmelikler", ["mulga"]],
    ["faktoring yönetmelik taslağı", ["taslak", ...CEKIRDEK]],
    ["4389 sayılı Bankalar Kanunu", ["mulga", ...CEKIRDEK]],
  ])("%s → %j", (sorgu, bolumler) => expect(bddkBolumleri(sorgu).bolumler).toEqual(bolumler));

  test("«kart: konu» bölümü adıyla seçer, yalnız bölüm adı listeler; 49 bölüm değildir", () => {
    expect(bddkBolumleri("kart: asgari ödeme")).toEqual({ bolumler: ["kart"], konu: "asgari ödeme" });
    expect(bddkBolumleri("taslak")).toEqual({ bolumler: ["taslak"], konu: "" });
    for (const s of ["kanun", "bankacılık kanunu"]) expect(bddkBolumleri(s).bolumler).not.toContain("kanun");
  });
});

describe("bddk listesi", () => {
  test("boş sorgu: Resmî Gazete'de yayımlanan kararlar; gün, numara, başlık ve resmî adres satırdan", async () => {
    const d = duzen();
    const z = await d.ara();
    expect(z.sonuclar).toMatchObject([
      {
        tip: "kurum_belgesi",
        kurum: "Bankacılık Düzenleme ve Denetleme Kurumu",
        tur: "BDDK_KURUL_KARARI",
        kimlik: "bddk:d1351",
        sayi: "11601",
        tarih: "2026-11-17",
        baslik: "Örnek Katılım Bankası A.Ş.'nin temettü hariç ortaklık haklarının devredilmesine ilişkin Kurul Kararı",
        metin_durumu: "acilabilir",
        resmi_link: `${KOK}/DokumanGetir/1351`,
        tr_uri: "tr://kurul/bddk/d1351",
      },
      { kimlik: "bddk:d1350", sayi: "11593", tarih: "2026-11-04" },
      { kimlik: "bddk:d1200", sayi: "10721", tarih: "2023-11-09" },
      { kimlik: expect.stringMatching(/^bddk:b/), sayi: "10594", tarih: "2023-05-04", metin_durumu: "okunamadi", resmi_link: `${KOK}/Detay/1177` },
      { kimlik: "bddk:d700", tarih: "2022-02-01" },
    ]);
    expect(z.toplam).toBe(5);
    expect(yollar(d)).toEqual(["Liste/55", "Liste/56"]);
    expect(notlar(z)).toContain("bakılan listeler: karar (4), karar_rg_disi (1)");
    expect(notlar(z)).toContain("bakılmayan: banka, kart, finansal, bddk, taslak, mulga");
  });

  test("sitenin arama sayfasına ve 49 numaralı kanun listesine istek gitmez; kanun sorusu mevzuat_getir'e yollanır", async () => {
    const d = duzen();
    const z = await d.ara({ sorgu: "5411 sayılı Bankacılık Kanunu" });
    for (const y of yollar(d)) expect(y).not.toMatch(/Ara|Liste\/49/);
    expect(notlar(z)).toContain("mevzuat_getir");
  });

  test("konu sözü çekirdek ve ek listelerin başlıklarında aranır; boş sonuç «yok» değildir", async () => {
    const d = duzen();
    const z = await d.ara({ sorgu: "faktoring faaliyet izni" });
    expect(yollar(d)).toEqual(["Liste/52", "Liste/50", "Liste/55", "Liste/56"]);
    expect(kimlikler(z)[0]).toBe("bddk:d1200");
    const bos = await duzen().ara({ sorgu: "uydurmasöz" });
    expect(bos.durum).not.toBe("sonuc_yok");
    expect(notlar(bos)).toContain("yokluk kanıtı değildir");
    expect(notlar(bos)).toContain("bakılmayan");
  });

  test("BDDK sitesinin dışına bağlanan satır «okunamadı» değil «verilmiyor»dur: künyesi ve bağlantısı verilir, sayfa istenmez", async () => {
    const d = duzen();
    const z = await d.ara({ sorgu: "bankaların bilgi sistemleri yönetmeliği" });
    expect(z.sonuclar[0]).toMatchObject({ tur: "BDDK_YONETMELIK", sayi: null, tarih: null, metin_durumu: "verilmiyor", resmi_link: expect.stringMatching(/^https:\/\/www\.mevzuat\.gov\.tr\//) });
    expect(notlar(z)).toContain(`bağlantısı BDDK sitesinin dışında: ${kimlikler(z)[0] as string}`);
    const g = await d.getir(kimlikler(z)[0] as string);
    expect(g.durum).toBe("sonuc_var");
    expect(g.belgeler).toEqual([]);
    expect(notlar(g)).toContain("bağlantı BDDK sitesinin dışında");
    expect(notlar(g)).not.toContain("okunamadı");
    expect(notlar(g)).toContain("mevzuat_getir");
    expect(d.istekler().every((i) => i.url.startsWith(KOK))).toBe(true);
  });

  test("kart aidatı sorusuna ücretin TCMB tebliğinde olduğu söylenir; nakit avans «nakit çekim» diye aranır", async () => {
    expect(notlar(await duzen().ara({ sorgu: "kredi kartı aidatı" }))).toContain('kurum: "tcmb"');
    const d = duzen({ listeler: { "56": [belgeSatiri("(17.12.2026 - 11618) Örnek Nakit Çekimlerinde Taksit Sınırları Hk. Kurul Kararı", 710)], "51": [], "50": [] } });
    expect(kimlikler(await d.ara({ sorgu: "nakit avans taksit" }))).toEqual(["bddk:d710"]);
  });

  test.each(["11593", "11593 sayılı karar", "BDDK 11593 sayılı karar", "BDDK'nın 04.11.2026 tarihli ve 11593 sayılı Kurul Kararı", "Kurul Karar No: 11593"])("numara satırdan süzülür: %s", async (sorgu) => {
    const d = duzen();
    const z = await d.ara({ sorgu });
    expect(kimlikler(z)).toEqual(["bddk:d1350"]);
    expect(yollar(d)).toEqual(["Liste/55", "Liste/56"]);
  });

  test("numara bulunamazsa «yok» denmez, bakılan listeler yazılır", async () => {
    const z = await duzen().ara({ sorgu: "12345 sayılı Kurul Kararı" });
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlar(z)).toContain("bu, kararın olmadığını göstermez");
    expect(notlar(z)).not.toContain("listede yok");
  });

  test("gün aralığı satırdan süzülür", async () => {
    const z = await duzen().ara({ tarih_baslangic: "2023-01-01", tarih_bitis: "2023-12-31" });
    expect(kimlikler(z)).toEqual(["bddk:d1200", expect.stringMatching(/^bddk:b/)]);
  });

  test("taslak yürürlükte değildir, mülga yürürlükten kalkmıştır: künyede ve notta", async () => {
    const t = await duzen().ara({ sorgu: "taslak" });
    expect(t.sonuclar[0]).toMatchObject({ kimlik: "bddk:t1366", tur: "BDDK_TASLAK", baslik: expect.stringContaining("(taslak; yürürlükte değildir)") });
    expect(notlar(t)).toContain("yürürlükte değildir");
    const m = await duzen().ara({ sorgu: "mülga faktoring" });
    expect(m.sonuclar.find((s) => "kimlik" in s && s.kimlik === "bddk:m100")).toMatchObject({ tur: "BDDK_MULGA", baslik: expect.stringContaining("(mülga; yürürlükten kalkmıştır)") });
    expect(notlar(m)).toContain("yürürlükten kalkmıştır");
  });

  test("tur süzgeci belge belge uygulanır", async () => {
    const z = await duzen().ara({ sorgu: "kredi", tur: "rehber" });
    expect(kimlikler(z)).toEqual(["bddk:d800"]);
    expect(z.uyari).not.toContain("filtre_yok_sayildi");
  });

  test("okunamayan satır söylenir; satırsız sayfa boş liste sayılmaz", async () => {
    const bozuk = duzen({ listeler: { "55": [...KARARLAR, `<tr><td><a class="mevzuatBaslik" data-detayTuru="dokuman">(01.01.2026 - 1) Adressiz</a></td></tr>`] } });
    const z = await bozuk.ara();
    expect(z.sonuclar).toHaveLength(4);
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    const bos = await duzen({ listeler: { "55": [] } }).ara();
    expect([bos.durum, bos.sonuclar.length]).toEqual(["kaynak_erisilemedi", 0]);
  });

  test("bir liste okunamazsa söylenir, öbürleri verilir", async () => {
    const z = await duzen({ listeler: { "55": KARARLAR } }).ara({ sorgu: "faaliyet izni" });
    expect(kimlikler(z).length).toBeGreaterThan(0);
    expect(notlar(z)).toContain("karar_rg_disi listesi okunamadı");
    expect(notlar(z)).toContain(listeAdresi(56));
  });

  test("liste sayfası saklanır (12 saat); başka alanlı istek saklanmaz", () => {
    expect(saklananIstekMi("bddk", "ara", { bolum: "karar" })).toBe(true);
    expect(saklananIstekMi("bddk", "ara", { metin: "kredi" })).toBe(false);
  });
});

describe("bddk belgesi", () => {
  test.each(["bddk:d1351", "tr://kurul/bddk/d1351", `${KOK}/DokumanGetir/1351`])("kimliğiyle doğrudan açılır: %s; telefon maskelenir, ad maskelenmez", async (kimlik) => {
    const d = duzen();
    const z = await d.getir(kimlik);
    expect(z.durum).toBe("sonuc_var");
    const metin = z.belgeler[0]!.metin;
    expect(metin).toContain("Örnek gerekçe");
    expect(metin).toContain("Uydurma Kişi");
    expect(metin).not.toContain("111 22 33");
    expect(yollar(d)).toEqual(["DokumanGetir/1351", "Liste/58", "Liste/63"]);
  });

  test("numarayla istenince karar listelerinde bulunur", async () => {
    const d = duzen();
    const z = await d.getir("BDDK 9999 sayılı karar");
    expect(z.durum).toBe("sonuc_var");
    expect(yollar(d)).toEqual(["Liste/55", "Liste/56", "DokumanGetir/700"]);
    expect(z.belgeler[0]!.kunye).toMatchObject({ kimlik: "bddk:d700", sayi: "9999" });
  });

  test("numarayla bulunamayan karar «yok» sayılmaz", async () => {
    const z = await duzen().getir("12345");
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlar(z)).toContain("bu, kararın olmadığını göstermez");
  });

  test("aynı numarayı iki karar taşıyorsa biri seçilmez, ikisi de söylenir", async () => {
    const d = duzen({ listeler: { "55": [belgeSatiri("(01.01.2026 - 500) Örnek Bir", 1), belgeSatiri("(02.01.2026 - 500) Örnek İki", 2)], "56": RG_DISI } });
    const z = await d.getir("500");
    expect(z.belgeler).toEqual([]);
    expect(notlar(z)).toContain("bddk:d1");
    expect(notlar(z)).toContain("bddk:d2");
  });

  test("taslak ve mülga metni açılırken notta söylenir", async () => {
    expect(notlar(await duzen().getir("bddk:t1366"))).toContain("taslaktır; yürürlükte değildir");
    expect(notlar(await duzen().getir("bddk:m100"))).toContain("yürürlükten kalkmıştır");
  });

  test("gizlilik damgalı metin verilmez", async () => {
    const z = await duzen({ belge: () => pdf(["HİZMETE ÖZEL", "Örnek gerekçe"]) }).getir("bddk:d1351");
    expect(JSON.stringify(z.belgeler)).not.toContain("Örnek gerekçe");
    expect(notlar(z)).toContain("Hizmete Özel");
  });

  test("eski Word biçimi okunmaz, söylenir", async () => {
    const d = duzen({ belge: () => bayt(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])) });
    await d.ara();
    const z = await d.getir("bddk:d1351");
    expect(z.belgeler).toEqual([]);
    expect(notlar(z)).toContain("okunamadı");
  });
});

describe("bddk gevşek ve mülga eşleşme", () => {
  const banka = (...satirlar: string[]) => duzen({ listeler: { "50": satirlar } });

  test("tam eşleşme yoksa en çok 20 belge verilir ve not o sayıyı söyler", async () => {
    const d = banka(...Array.from({ length: 30 }, (_, i) => belgeSatiri(`Örnek Alfa Rehberi ${i + 1}`, 500 + i)));
    const z = await d.ara({ sorgu: "banka: alfa zeytin fil" });
    expect(z.sonuclar).toHaveLength(20);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain("en yakın 20 belge verildi");
    expect(notlar(z)).not.toContain("toplam 30");
  });

  test("sözlerin hepsi yalnız mülga belgede geçiyorsa yürürlükteki yakın belge öndedir", async () => {
    const d = banka(belgeSatiri("Örnek Gama Delta Yönetmeliği (Mülga)", 601), belgeSatiri("Örnek Gama Yönetmeliği", 602));
    const z = await d.ara({ sorgu: "banka: gama delta" });
    expect(kimlikler(z)).toEqual(["bddk:d602", "bddk:d601"]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain("sözlerin hepsi yalnız mülga belgede geçiyor; yürürlükteki yakın belgeler de verildi");
    expect(notlar(z)).toContain("yürürlükten kalkmıştır: bddk:d601");
    expect(notlar(z)).not.toContain("en yakın");
  });

  test("«mülga» yazan sorgu mülga belgeyi arar", async () => {
    const d = banka(belgeSatiri("Örnek Gama Delta Yönetmeliği (Mülga)", 601), belgeSatiri("Örnek Gama Yönetmeliği", 602));
    const z = await d.ara({ sorgu: "banka: mülga gama delta" });
    expect(kimlikler(z)).toEqual(["bddk:d601"]);
    expect(notlar(z)).not.toContain("yalnız mülga belgede");
  });
});

describe("bddk taslak ve mülga, adresle de tanınır", () => {
  const ADRES = (no: number): string => `${KOK}/DokumanGetir/${no}`;
  const getir = async (karar_id: string, ek: Ek = {}) => {
    const d = duzen(ek);
    const z = await d.getir(karar_id);
    expect(z.belgeler).toHaveLength(1);
    return { d, z, not: notlar(z), kunye: z.belgeler[0]?.kunye };
  };

  test.each([ADRES(1366), "bddk:d1366", "bddk:t1366"])("taslak listesindeki belge %s ile: künye listeden, not yazılır", async (kimlik) => {
    const { not, kunye } = await getir(kimlik);
    expect(kunye).toMatchObject({ kimlik: "bddk:t1366", tur: "BDDK_TASLAK" });
    expect(not).toContain("yürürlükte değildir");
  });

  test("mülga listesindeki belge adresiyle: not yazılır", async () => {
    const { not, kunye, d } = await getir(ADRES(100));
    expect(kunye).toMatchObject({ kimlik: "bddk:m100" });
    expect(not).toContain("yürürlükten kalkmıştır");
    expect(yollar(d)).toEqual(["DokumanGetir/100", "Liste/58", "Liste/63"]);
  });

  test.each(["bddk:d1351", "bddk:t1351"])("iki listede de olmayan %s: harfe bakıp «taslaktır» denmez", async (kimlik) => {
    const { not } = await getir(kimlik);
    expect(not).not.toMatch(/taslak|mülga|doğrulanamadı/);
  });

  test("listeye bakılamadıysa söylenir, metin yine verilir", async () => {
    const { not } = await getir(ADRES(1366), { listeler: { "63": MULGA } });
    expect(not).toContain("taslak ya da mülga olup olmadığı doğrulanamadı");
    expect(not).not.toContain("düzenleme taslağıdır");
  });

  test("aramada görülen belge için liste yeniden istenmez", async () => {
    const d = duzen();
    await d.ara({ sorgu: "taslak" });
    const z = await d.getir("bddk:t1366");
    expect(notlar(z)).toContain("yürürlükte değildir");
    expect(yollar(d).filter((y) => y.startsWith("Liste/"))).toEqual(["Liste/58"]);
  });
});

describe("bddk sözler ve yıl", () => {
  const karar = (gun: string, no: number, ad: string): string => belgeSatiri(`(${gun} - ${no}) ${ad}`, no);
  const listede = (...satirlar: string[]) => duzen({ listeler: { "55": satirlar, "56": [karar("01.01.2001", 9, "Örnek Kurul Kararı")] } });

  test("sözlerin hepsini taşıyan az belge varsa bir söz eksik tutanlar arkaya, yeniden eskiye eklenir", async () => {
    const d = listede(karar("01.01.2020", 2, "Örnek Gama Delta Rehberi"), karar("01.01.2007", 1, "Örnek Gama Delta Epsilon Rehberi"), karar("01.01.2024", 3, "Örnek Delta Epsilon Rehberi"), karar("01.01.2025", 4, "Örnek Gama Rehberi"));
    const z = await d.ara({ sorgu: "karar: gama delta epsilon" });
    expect(kimlikler(z)).toEqual(["bddk:d1", "bddk:d3", "bddk:d2"]);
    expect(z.uyari).not.toContain("eslesme_belirsiz"); // ilk belge bütün sözleri taşıyor; yakınları not söyler
    expect(notlar(z)).toContain("1 belge sözlerin hepsini taşıyor; en yakın 2 belge de verildi");
  });

  test("tam eşleşen çoksa yakın belge eklenmez", async () => {
    const d = listede(...[1, 2, 3, 4, 5, 6].map((n) => karar("01.01.2020", n, `Örnek Gama Delta Rehberi ${n}`)), karar("01.01.2021", 7, "Örnek Gama Rehberi"));
    const z = await d.ara({ sorgu: "karar: gama delta" });
    expect(z.sonuclar).toHaveLength(6);
    expect(z.uyari).not.toContain("eslesme_belirsiz");
  });

  test("«şirketinin, hakkında, ilişkin» tek başına belge getirmez", async () => {
    const d = listede(karar("01.01.2020", 1, "Örnek Zeta Kararı"), karar("01.01.2021", 2, "Örnek şirketinin başka işine ilişkin karar hakkında"));
    expect(kimlikler(await d.ara({ sorgu: "karar: zeta şirketinin hakkında" }))).toEqual(["bddk:d1"]);
  });

  test("«son, yeni» konu sözü değildir: liste yeniden eskiye verilir", async () => {
    const d = duzen({ listeler: { "55": [karar("01.01.2023", 1, "Örnek son ödeme Kurul Kararı"), karar("01.01.2025", 2, "Örnek Kurul Kararı")], "56": [karar("01.01.2024", 3, "Örnek Kurul Kararı")], "58": TASLAK } });
    expect(kimlikler(await d.ara({ sorgu: "son kurul kararları" }))).toEqual(["bddk:d2", "bddk:d3", "bddk:d1"]);
    expect(kimlikler(await d.ara({ sorgu: "yeni taslaklar" }))).toEqual(["bddk:t1366"]);
  });

  test.each(["2024 yılında verilen faaliyet izinleri", "2024 faaliyet izni", "2024 kararları", "2024"])("sorgudaki yıl süzgeçtir ve söylenir: %s", async (sorgu) => {
    const d = listede(karar("01.01.2026", 1, "Örnek faaliyet izni Kurul Kararı"), karar("05.05.2024", 2, "Örnek faaliyet izni Kurul Kararı"));
    const z = await d.ara({ sorgu });
    expect(kimlikler(z)).toEqual(["bddk:d2"]);
    expect(notlar(z)).toContain("2024 yıl süzgeci");
  });

  test("yıl gibi görünen numara satırda varsa numaradır", async () => {
    const d = listede(karar("01.01.2007", 2024, "Örnek Kurul Kararı"), karar("05.05.2024", 2, "Örnek Kurul Kararı"));
    expect(kimlikler(await d.ara({ sorgu: "2024" }))).toEqual(["bddk:d2024"]);
  });

  test("iki harfli «iç» atılmaz; 4389 mülga listesinde bulunur ve kanun notu yazılmaz", async () => {
    const d = duzen({ listeler: { "50": [belgeSatiri("Örnek Denetim ve Kontrol Yönetmeliği", 1), belgeSatiri("Örnek İç Kontrol ve İç Denetim Yönetmeliği", 2)], "55": [], "56": [] } });
    expect(kimlikler(await d.ara({ sorgu: "banka: iç kontrol denetim" }))[0]).toBe("bddk:d2");
    const m = duzen({ listeler: { "63": [belgeSatiri("4389 sayılı Bankalar Kanunu", 1230)], "50": BANKA } });
    const z = await m.ara({ sorgu: "4389 sayılı Bankalar Kanunu" });
    expect(kimlikler(z)[0]).toBe("bddk:m1230");
    expect(notlar(z)).not.toContain("burada aranmaz");
  });

  test("«yıl/numara» biçimi karar numarasıdır; genelge numarası değildir", () => {
    expect(kurumKimligiCoz("bddk", "BDDK'nın 2026/11601 sayılı kararı")).toMatchObject({ kimlik: "bddk:11601" });
    expect(kurumKimligiCoz("bddk", "2022/1 sayılı Genelge")).toBeNull();
  });

  test("bozuk sayfada satır okuma doğrusal kalır", () => {
    const once = performance.now();
    bddkSatirlari("<a " + 'class="mevzuatBaslik" '.repeat(30_000), "karar");
    bddkSatirlari('<a class="mevzuatBaslik" href="/x">y '.repeat(12_000), "karar");
    expect(performance.now() - once).toBeLessThan(1_000);
  });
});

describe("bddk liste payı, sıra, yıl ve süre", () => {
  const karar = (gun: string, no: number, ad: string): string => belgeSatiri(`(${gun} - ${no}) ${ad}`, no);

  test("aramanın istek payı okunan liste sayısının en çoğudur", () => {
    const sorgular = ["kredi kartı faktoring bddk personel mülga taslak konu", "mülga faktoring taslağı", "kredi kartı taksit", "uydurma"];
    expect(Math.max(...sorgular.map((s) => bddkBolumleri(s).bolumler.length))).toBe(BOLUM_AZAMI);
    expect(listeKurumuIstegi(listeAyari("bddk", manifestler)!, true, false)).toBe(BOLUM_AZAMI);
  });

  test("«son … kararları»: tam eşleşenler yeniden eskiye, günü yazmayan sonda", async () => {
    const d = duzen({ listeler: { "52": FINANSAL, "50": [], "55": [karar("01.01.2020", 1, "Örnek Faktoring Kurul Kararı")], "56": [karar("01.01.2025", 2, "Örnek Faktoring Kurul Kararı")] } });
    expect(kimlikler(await d.ara({ sorgu: "son faktoring kararları" }))).toEqual(["bddk:d2", "bddk:d1", "bddk:d900"]);
  });

  test("«son taslaklar»: taslakta gün yazmadığı söylenir", async () => {
    const z = await duzen().ara({ sorgu: "son faktoring taslakları" });
    expect(notlar(z)).toContain("sıralama en yeniyi göstermez");
  });

  test.each(["2000 TL", "2000 lira", "2000 Türk Lirası", "%2000"])("tutar yıl değildir: %s", async (tutar) => {
    const d = duzen({ listeler: { "50": [], "55": [], "51": [], "56": [karar("01.01.2025", 2, "Örnek Kredi Kartı Limiti Kurul Kararı")] } });
    const z = await d.ara({ sorgu: `kredi kartı limiti ${tutar}` });
    expect(kimlikler(z)).toEqual(["bddk:d2"]);
    expect(notlar(z)).not.toContain("yıl süzgeci");
  });

  test("süzgeç sonuç bırakmıyorsa yıl uygulanmaz ve söylenir", async () => {
    const d = duzen({ listeler: { "50": [], "55": [karar("01.01.2025", 2, "Örnek faaliyet izni Kurul Kararı")], "56": [] } });
    for (const sorgu of ["2031 faaliyet izni", "2031"]) {
      const z = await d.ara({ sorgu });
      expect(kimlikler(z), sorgu).toEqual(["bddk:d2"]);
      expect(notlar(z), sorgu).toContain("2031 yılında eşleşme yok, yıl süzgeci uygulanmadı");
    }
  });

  test("belge listeleri beklemez: süre kalmadıysa listeye bakılmaz, metin verilir ve söylenir", async () => {
    const bas = Date.UTC(2026, 11, 26, 6, 0, 0);
    let simdi = bas;
    const d = duzen({ belge: () => ((simdi = bas + 45_000), pdf(["KURUL KARARI"])) });
    d.baglam.saat!.simdi = () => simdi;
    const z = await d.getir(`${KOK}/DokumanGetir/1366`);
    expect(z.belgeler).toHaveLength(1);
    expect(notlar(z)).toContain("doğrulanamadı");
    expect(yollar(d)).toEqual(["DokumanGetir/1366"]);
  });
});

describe("bddk uyarlanır okuma", () => {
  const karar = (gun: string, no: number, ad: string): string => belgeSatiri(`(${gun} - ${no}) ${ad}`, no);
  const BOS_KARAR = [karar("01.01.2020", 1, "Örnek Zeta Kurul Kararı")];
  const hepsi = (ek: Record<string, string[]> = {}) => ({
    listeler: { "50": [belgeSatiri("Örnek Zeta Yönetmeliği", 2)], "55": BOS_KARAR, "56": BOS_KARAR, "51": [belgeSatiri("Örnek Zeta Kart Kanunu", 3)], "52": [belgeSatiri("Örnek Zeta Faktoring Yönetmeliği", 4)], "54": [belgeSatiri("Örnek Denetim Usulü Yönetmeliği", 5)], "58": [belgeSatiri("Örnek Zeta Taslağı", 6)], "63": [belgeSatiri("2011/2 sayılı Genelge", 7)], ...ek },
  });
  const listeler = (d: ReturnType<typeof duzen>): string[] => yollar(d).map((y) => y.replace("Liste/", ""));

  test("tam eşleşme varsa küçük listelere gidilmez", async () => {
    const d = duzen(hepsi());
    await d.ara({ sorgu: "zeta yönetmeliği" });
    expect(listeler(d)).toEqual(["50", "55", "56"]);
  });

  test("tam eşleşme yoksa kalan küçük listeler sırayla okunur ve eşleştirme yeniden yapılır", async () => {
    const d = duzen(hepsi());
    const z = await d.ara({ sorgu: "denetim usulü" });
    expect(listeler(d)).toEqual(["50", "55", "56", "63", "52", "51", "54", "58"]);
    expect(kimlikler(z)[0]).toBe("bddk:d5");
    expect(notlar(z)).not.toContain("bakılmayan: finansal");
  });

  test("numarasıyla sorulan mülga genelge öndedir", async () => {
    const z = await duzen(hepsi({ "50": [1, 2, 3, 4, 5, 6].map((n) => belgeSatiri(`2011/${n + 2} sayılı Genelge`, 20 + n)) })).ara({ sorgu: "2011/2 sayılı genelge" });
    expect(kimlikler(z)[0]).toBe("bddk:m7");
    expect(notlar(z)).toContain("yürürlükten kalkmıştır");
  });

  test("toplu işte küçük listeler yalnız önbellekten okunur ve bakılmayan yazılır", async () => {
    const d = duzen(hepsi());
    (d.baglam as { eldeki?: () => undefined }).eldeki = () => undefined;
    const z = await d.ara({ sorgu: "denetim usulü" });
    expect(listeler(d)).toEqual(["50", "55", "56"]);
    expect(notlar(z)).toContain("bakılmayan: kart, finansal, bddk, taslak, mulga");
    expect(notlar(z)).toContain("toplu sorguda kalan listelere gidilmez");
    expect(z.sonuclar.length + notlar(z).length).toBeGreaterThan(0);
  });

  test("süre biterse hata değil, notlu sonuç döner", async () => {
    const bas = Date.UTC(2026, 11, 26, 6, 0, 0);
    let simdi = bas;
    const site = hepsi().listeler;
    const d = aracDuzeni("bddk", ({ url }) => {
      simdi += 14_000;
      return html(sayfa(...site[/Liste\/([0-9]+)$/.exec(url)![1]! as "50"]));
    });
    d.baglam.saat!.simdi = () => simdi;
    const z = await d.ara({ sorgu: "denetim usulü zeta" });
    expect(z.sonuclar.length).toBeGreaterThan(0);
    expect(notlar(z)).toContain("süre yetmedi");
    expect(notlar(z)).toContain("bakılmayan: ");
    expect(d.istekler().length).toBeLessThan(5);
  });

  test("konu varken yıl başka yılın günlü satırını eler, günsüz düzenleme kalır", async () => {
    const d = duzen(hepsi({ "50": [belgeSatiri("Örnek Dijital Banka Yönetmeliği", 8)], "55": [karar("01.01.2024", 9, "Örnek Dijital Banka Kurul Kararı")] }));
    const z = await d.ara({ sorgu: "2021 dijital banka yönetmeliği" });
    expect(kimlikler(z)[0]).toBe("bddk:d8");
    expect(kimlikler(z)).not.toContain("bddk:d9");
    expect(notlar(z)).toContain("tarihi yazmayan belgeler duruyor");
  });

  test("yıl sorulan ve düzenleme türü yazmayan sorguda eşit puanda o yılın kararı günsüz düzenlemeden öndedir", async () => {
    const d = duzen(hepsi({ "50": [belgeSatiri("Örnek Gama Rehberi", 8)], "55": [karar("01.01.2024", 9, "Örnek Gama Kurul Kararı")] }));
    expect(kimlikler(await d.ara({ sorgu: "2024 gama delta" }))).toEqual(["bddk:d9", "bddk:d8"]);
  });

  test("düzenleme türü yazan «yeni» sorgusu güne göre dizilmez", async () => {
    const d = duzen(hepsi({ "55": [karar("01.01.2025", 9, "Örnek Zeta Yönetmeliği Kurul Kararı")] }));
    expect(kimlikler(await d.ara({ sorgu: "yeni zeta yönetmeliği" }))[0]).toBe("bddk:d2");
  });

  test.each(["son taslaklar", "taslak: son zeta", "son zeta taslakları"])("%s: taslakta gün yazmadığı söylenir", async (sorgu) => {
    expect(notlar(await duzen(hepsi()).ara({ sorgu }))).toContain("sıralama en yeniyi göstermez");
  });
});

describe("bddk ayırt edici söz", () => {
  const karar = (gun: string, no: number, ad: string): string => belgeSatiri(`(${gun} - ${no}) ${ad}`, no);
  const liste = (...satirlar: string[]) => duzen({ listeler: { "50": [], "55": satirlar, "56": [], "51": [], "52": [], "54": [], "58": [], "63": [] } });
  const COK = Array.from({ length: 12 }, (_, i) => karar("01.01.2025", 100 + i, `Örnek Banka ödeme kuruluşu izni ${i}`));
  const UYARI = "eslesme_belirsiz";

  test("yalnız bir başlıkta geçen ad, genel sözleri taşıyan yeni kararların önündedir", async () => {
    const z = await liste(...COK, karar("01.01.2015", 1, "Örnek Zumrutpay ödeme hizmeti")).ara({ sorgu: "Zumrutpay banka ödeme kuruluşu" });
    expect(kimlikler(z)[0]).toBe("bddk:d1");
  });

  test("hiçbir başlıkta geçmeyen söz sıralamayı bozmaz ve notta söylenir", async () => {
    const z = await liste(karar("01.01.2020", 1, "Örnek Gama Delta Rehberi")).ara({ sorgu: "gama delta zurafa" });
    expect(kimlikler(z)).toEqual(["bddk:d1"]);
    expect(notlar(z)).toContain("hiçbir başlıkta geçmeyen: «zurafa»");
    expect(z.uyari).not.toContain(UYARI);
  });

  test("ilk belge en ayırt edici sözü ve sözlerin yarısını taşıyorsa uyarı yoktur, yakınların notu kalır", async () => {
    const z = await liste(...COK, karar("01.01.2015", 1, "Örnek Zumrutpay ödeme hizmeti")).ara({ sorgu: "Zumrutpay banka ödeme kuruluşu" });
    expect(z.uyari).not.toContain(UYARI);
    expect(notlar(z)).toContain("en yakın");
  });

  test("ilk belge sözlerin yarısından azını taşıyorsa uyarılır", async () => {
    const z = await liste(karar("01.01.2020", 1, "Örnek Gama Rehberi")).ara({ sorgu: "gama zurafa fil kaplan" });
    expect(z.uyari).toContain(UYARI);
  });

  test("«2007 yılı 2 numaralı genelge» 2007/2 diye aranır", async () => {
    const d = duzen({ listeler: { "50": [belgeSatiri("2019/2 sayılı Genelge", 1)], "55": [], "56": [], "63": [belgeSatiri("2007/2 sayılı Genelge", 7)], "51": [], "52": [], "54": [], "58": [] } });
    for (const sorgu of ["2007 yılı 2 numaralı genelge", "BDDK'nın 2007 yılı 2 numaralı genelgesi", "2007 yılının 2 sayılı genelgesi"]) expect(kimlikler(await d.ara({ sorgu }))[0], sorgu).toBe("bddk:m7");
  });
});

describe("bddk açık kaynak", () => {
  test("tam adı tanınır; kunye_dogrula notu aracı önerir", () => {
    expect(kurumAdiniCoz("BDDK", manifestler)).toBe("bddk");
    expect(kurumAdiniCoz("Bankacılık Düzenleme ve Denetleme Kurulu", manifestler)).toBe("bddk");
    const not = desteklenmeyenNotu(desteklenmeyenAtiflar("BDDK'nın 11601 sayılı kararı."), true, new Set(manifestler.kapali.map((k) => k.kimlik)));
    expect(not).toContain("1 BDDK kararı (kurum_karari_ara, kurum: bddk");
  });

  test("numara olmayan cümle numara sayılmaz", () => {
    for (const s of ["5411 sayılı Bankacılık Kanunu", "faktoring 11601", "11601 ve 11593", "17.11.2026"]) expect(kurumKimligiCoz("bddk", s), s).toBeNull();
    expect(kurumKimligiCoz("bddk", "BDDK 11601 sayılı karar")).toMatchObject({ kimlik: "bddk:11601", sayi: "11601" });
    const once = performance.now();
    kurumKimligiCoz("bddk", "1.2 karar 11601 sayılı ".repeat(20_000));
    bddkBolumleri("kredi kartı faktoring ".repeat(5_000));
    expect(performance.now() - once).toBeLessThan(1_000);
  });
});

describe("bddk: konu sorusunda yalnız Kurul kararları eşleşirse düzenleme de verilir", () => {
  const karar = (n: number): string => belgeSatiri(`(0${n}.02.2010 - 90${n}) Uydurma Denetim ${n === 3 ? "Zümrüt" : n} A.Ş.&#39;nin bankanın bilgi sistemleri denetimi yapmasına izin verilmesi`, 2000 + n);
  const listeler = {
    ...LISTELER,
    "55": [1, 2, 3, 4, 5, 6].map(karar),
    "56": RG_DISI,
    "50": [
      belgeSatiri("Bilgi Alışverişi Örnek Yönetmeliği", 2101),
      belgeSatiri("Bilgi Sistemleri Denetimine İlişkin Örnek Tebliğ", 2103),
      belgeSatiri("Bilgi Sistemleri ve İş Süreçleri Bağımsız Denetimi Hakkında Örnek Yönetmelik", 2102),
    ],
  };
  const ara = (g: Record<string, unknown>) => duzen({ listeler }).ara(g);

  test("yakın yürürlükteki düzenlemeler ilk sıralardadır, zayıf ilgili olan gelmez ve not sayıyı söyler", async () => {
    const z = await ara({ sorgu: "bankanın bilgi sistemleri denetimi" });
    expect(kimlikler(z).slice(0, 2)).toEqual(["bddk:d2102", "bddk:d2103"]); // eşit puanda yönetmelik tebliğden önde
    expect(kimlikler(z)).toHaveLength(8);
    expect(kimlikler(z)).not.toContain("bddk:d2101");
    expect(notlar(z)).toContain("sözlerin hepsini yalnız Kurul kararı taşıyor (6); konuya en yakın yürürlükteki 2 düzenleme de başta verildi");
  });

  test.each([
    ["karar istendiğinde (tur)", { sorgu: "bankanın bilgi sistemleri denetimi", tur: "karar" }],
    ["«izin» yazıldığında", { sorgu: "bankanın bilgi sistemleri denetimi izni" }],
    ["şirket adı yazıldığında", { sorgu: "Zümrüt bankanın bilgi sistemleri denetimi" }],
    ["gün aralığı yazıldığında", { sorgu: "bankanın bilgi sistemleri denetimi", tarih_baslangic: "2009-01-01" }],
    ["yıl yazıldığında", { sorgu: "bankanın bilgi sistemleri denetimi 2010" }],
    ["liste seçildiğinde", { sorgu: "karar: bankanın bilgi sistemleri denetimi" }],
  ])("%s düzenleme eklenmez", async (_ad, g) => {
    expect(kimlikler(await ara(g))).not.toContain("bddk:d2102");
  });

  // Korumalar: aşağıdaki sorgularda düzenleme sözlerin biri eksik hepsini tutuyor, eklenmemesi yalnız korumadandır.
  const coklu = (ek: string, dolgu = 0) => ({ ...listeler, "55": [1, 2, 3, 4, 5, 6, 7].map((n) => belgeSatiri(`(0${n}.02.2010 - 90${n}) ${ek} ${n} A.Ş.&#39;nin bilgi sistemleri denetimi hakkında`, 2200 + n)), "56": [...RG_DISI, ...Array.from({ length: dolgu }, (_, i) => belgeSatiri(`(01.03.2011 - ${3000 + i}) Uydurma Karar ${i}`, 4000 + i))] });
  test.each([
    ["yetki", "bilgi sistemleri denetimi yetki", "Uydurma yetki", 0],
    ["iptal", "bilgi sistemleri denetimi iptali", "Uydurma iptali", 0],
    ["çok kararı olan şirketin adı", "bilgi sistemleri denetimi Zümrüt", "Zümrüt", 160],
  ])("%s yazıldığında aranan karardır", async (_ad, sorgu, ekSoz, dolgu) => {
    expect(kimlikler(await duzen({ listeler: coklu(ekSoz, dolgu) }).ara({ sorgu }))[0]).toMatch(/^bddk:d220/);
  });

  test("tam eşleşen azsa sıra değişmez: karar ilk sırada kalır, düzenleme ardındadır", async () => {
    const z = await duzen({ listeler: { ...listeler, "55": [karar(1)], "50": [...listeler["50"], belgeSatiri("Bankanın Uydurma İşlemleri Hakkında Yönetmelik", 2104)] } }).ara({ sorgu: "bankanın bilgi sistemleri denetimi" });
    expect(kimlikler(z)[0]).toBe("bddk:d2001");
    expect(kimlikler(z)).toContain("bddk:d2102");
    expect(notlar(z)).not.toContain("sözlerin hepsini yalnız Kurul kararı taşıyor");
  });
});

test("Kurul kararı listesindeki günlü ve numaralı satır, adındaki «Rehber» yüzünden rehber sayılmaz", () => {
  const satirlar = [belgeSatiri("(23.11.2006 - 2037) Rehber Uydurma Denetim A.Ş.&#39;nin denetim yapmasına izin verilmesi", 455), belgeSatiri("Örnek Rehberi", 456)];
  expect(bddkSatirlari(sayfa(...satirlar), "karar_rg_disi").ogeler.map((o) => (o as { tur: string }).tur)).toEqual(["BDDK_KURUL_KARARI", "BDDK_REHBER"]);
});

describe("bddk: genelge numarasının öbür yazımları", () => {
  const d = () => duzen({ listeler: { "50": [belgeSatiri("2019/2 sayılı Genelge", 1)], "55": [], "56": [], "63": [belgeSatiri("2007/2 sayılı Genelge", 7)], "51": [], "52": [], "54": [], "58": [] } });
  test.each(["2007 / 2 sayılı genelge", "2007-2 sayılı genelge", "2007/02 sayılı genelge", "2007 tarihli 2 sayılı genelge", "2007 yılı 2 no.lu genelge", "2007 yılı 2 no’lu genelge"])("«%s» 2007/2 diye aranır", async (sorgu) => {
    expect(kimlikler(await d().ara({ sorgu }))[0]).toBe("bddk:m7");
  });
  test.each(["2007-2010", "2007 - 2010 arası genelge", "2007-02-15", "2007-02", "2007/2 milyon", "2007 / 2 TL", "2007-2,5", "2007-2 yılları", "2019-20 dönemi", "01.02.2007 / 2", "2007 / 2. madde", "2007 tarihli 2 madde", "12007-2", "2007-2/3", "2007 - 2 milyar lira"])("«%s» numara sayılmaz", (s) => {
    expect(genelgeNumarasi(s)).toBe(s);
  });
  test("uzun girdide hızlı", () => {
    const once = performance.now();
    genelgeNumarasi("2007 - ".repeat(20_000) + "2007 tarihli ".repeat(10_000));
    expect(performance.now() - once).toBeLessThan(1_000);
  });
});

describe("bddk: tireli yazım yalnız tek başına ya da «genelge», «sayılı» yanında numaradır", () => {
  test.each(["2023-24 kredi kartı", "2020-21 salgın tedbirleri", "2023-36 ay", "2023-25 baz puan", "2024-30 gün", "2023-3. çeyrek", "2019-20 kredi genelgesi"])("«%s» dokunulmaz", (s) => {
    expect(genelgeNumarasi(s)).toBe(s);
  });
  test.each([
    ["2007-2", "2007/2"],
    [" 2007-2 ", " 2007/2 "],
    ["2007-2 sayılı karar", "2007/2 sayılı karar"],
    ["2007-2 no.lu yazı", "2007/2 no.lu yazı"],
    ["2007-2 genelgesi", "2007/2 genelgesi"],
    ["genelge 2007-2 rating", "genelge 2007/2 rating"],
  ])("«%s» → «%s»", (girdi, cikti) => {
    expect(genelgeNumarasi(girdi)).toBe(cikti);
  });
});
