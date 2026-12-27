// Ankara Büyükşehir Belediyesi meclis kararları (`ankara_meclis`): sayfalı liste, araçtan uyarlayıcıya kadar gerçek kod, sahte `fetch`. Tablonun düzeni 25 Aralık 2026'da kaydedilen sayfanınkidir; kararlar uydurmadır.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { resmiVeriAraciniKaydet } from "../../../src/araclar/resmi-veri";
import { ankaraMeclisAdaptoru, ankaraMeclisUyarlayicisi, kararFarki, kisiAdiGecebilirMi } from "../../../src/kaynak/adaptorler/ankara-meclis";
import { veriListesiAdaptoru } from "../../../src/kaynak/adaptorler/liste-belge";
import { adaptorBul, adaptorSil, kaydet, type Adaptor } from "../../../src/kaynak/kayit";
import { manifestler } from "../../../src/manifestler";
import { docxYap } from "../../yardimci/docx-yap";
import { bayt } from "../yardimci";
import { arac, ayari, istemcisi, kimlikler, listele, notlar, sayac } from "./liste-duzeni";

const KAYNAK = "ankara_meclis";
const LISTE = "https://www.ankara.bel.tr/meclis/kararlar";
const KAYMA = "ayristirma_kaymasi_olasi";
const TUR_NOTU = "Hukuki dayanak değildir; meclis kararı verisidir. Yürürlükteki hâlini belediyeden doğrulayın.";
const OZET_NOTU = "kararın tam metni resmî belgededir";

type Karar = { tarih: string; no: string; ozet: string; href?: string };
const belge = (no: string): string => `https://s.ankara.bel.tr/s3/abb/2026/12/25/00000000-0000-4000-8000-${no.padStart(12, "0")}.docx`;
const satir = ({ tarih, no, ozet, href = belge(no) }: Karar): string =>
  `<tr>\n <td class="fw-bolder">${tarih}</td>\n <td>${no}</td>\n <td>${ozet}</td>\n <td><a href="${href}" target="_blank" class="btn btn-sm w-100"><i class="fal fa-cloud-download"></i> İndir</a></td>\n </tr>`;
const sayfa = (kararlar: readonly Karar[]): string =>
  `<!DOCTYPE html><html><body><ul><li><a href="/meclis/kararlar">Meclis Kararları ve Özetler</a></li><li><a href="https://s.ankara.bel.tr/files/2026/ornek-rapor.pdf">Örnek Rapor</a></li></ul><h1>Meclis Kararları ve Özetler</h1>` +
  `<form method="post" action=""><input name="date" placeholder="Karar Tarihi"><input name="decision_number"><input name="summary"></form>` +
  `<table class="table"><thead><tr><th>Karar Tarihi</th><th>Karar No</th><th>Karar Özeti</th><th></th></tr></thead><tbody>${kararlar.map(satir).join("\n")}</tbody></table>` +
  `${kararlar.length < 20 ? "" : '<ul class="pagination"><li class="page-item"><a class="page-link" href="/meclis/kararlar?page=2">2</a></li><li class="page-item"><a class="page-link" href="/meclis/kararlar?page=1226">Son</a></li></ul>'}<footer><a href="/iletisim">İletişim</a></footer></body></html>`;

const GUNLER = ["11.12.2026", "13.11.2026", "09.10.2026"];
/** Yeniden eskiye üç dolu sayfa: 1724–1705, 1704–1685, 1684–1665. */
const SAYFALAR = GUNLER.map((tarih, s) => Array.from({ length: 20 }, (_, i): Karar => ({ tarih, no: String(1724 - 20 * s - i), ozet: `${i + 1}. örnek parkın bakımına ilişkin Örnek Komisyonu Raporu oylanarak kabul edildi.` })));
SAYFALAR[2]![4]!.ozet = "Örnek Mahallesindeki taşınmazın tahsisine ilişkin Başkanlık yazısı oylanarak kabul edildi."; // 1680
SAYFALAR[2]![19]!.tarih = "11.09.2026";
const ADRES = (n: number): string => (n === 1 ? LISTE : `${LISTE}?page=${n}`);
/** Sitenin sayfaları; ötesindeki sayfanın tablosu boştur. */
const site = (sayfalar: readonly (readonly Karar[])[] = SAYFALAR) => arac(KAYNAK, (adres) => (adres.startsWith(LISTE) ? sayfa(sayfalar[Number(new URL(adres).searchParams.get("page") ?? 1) - 1] ?? []) : undefined));
const KIMLIK = (no: number): string => `ankara_meclis:2026-${no}`;

// Özetler BUGÜN KAPALIDIR (`ozet_kapali`, kayıtlı uyarlayıcıyla). Öbür bölümler özet verilen sayfalı listenin yolunu sınar: yeni bir kural sınavı geçerse yeniden kullanılacak.
const tak = (a: Adaptor): void => {
  adaptorSil(KAYNAK);
  kaydet(a);
};
const OZETLI = ankaraMeclisUyarlayicisi(null);
beforeAll(() => tak(OZETLI));
afterAll(() => tak(ankaraMeclisAdaptoru));

describe("ozet_kapali", () => {
  beforeAll(() => tak(ankaraMeclisAdaptoru));
  afterAll(() => tak(OZETLI));
  const KARARLAR: Karar[] = [
    { tarih: "16.09.2099", no: "9901", ozet: "Örnek İlçesinde ikamet eden Uydurma KİŞİ'nin hastalığı nedeniyle cihaz yardımı yapılmasına ilişkin önerge kabul edildi." },
    { tarih: "16.09.2099", no: "9902", ozet: "Örnek parkın bakımına ilişkin Örnek Komisyonu Raporu kabul edildi." },
    { tarih: "15.09.2099", no: "9903", ozet: "" },
  ];
  const NOT = "ankara_meclis: konu araması yok, özet verilmiyor (kişi adı geçebilir); sorguya yalnız karar numarası ya da gün (11.12.2026) yazın";

  test("özetin hiçbir sözü uyarlayıcının çıktısında, yani önbellekte de yoktur", async () => {
    const s = await listele(KAYNAK, sayfa(KARARLAR));
    expect(s.ogeler.map((o) => [o.baslik, o.bilgi])).toEqual(["16.09.2099 günlü 9901", "16.09.2099 günlü 9902", "15.09.2099 günlü 9903"].map((b) => [`${b} sayılı karar`, { sayi: b.slice(-4), ozet: "verilmiyor" }]));
    expect(JSON.stringify(s)).not.toMatch(/uydurma|kişi|hasta|cihaz|park|önerge|komisyon/i);
  });

  test("özetin hiçbir sözü yanıtta yoktur: liste, tek karar, tutan ve tutmayan sorgu", async () => {
    const d = site([KARARLAR]);
    for (const girdi of [{}, { kimlik: "2099-9901" }, { kimlik: "2099-9901", sorgu: "hastalık" }, { kimlik: "2099-1" }, { sorgu: "9901" }, { sorgu: "uydurma kişi" }, { sorgu: "cihaz yardımı" }]) {
      const { sorgu, sorgu_yorumu, ...z } = await d.sor(girdi);
      expect(JSON.stringify([z, sorgu_yorumu.notlar]), JSON.stringify([girdi, sorgu])).not.toMatch(/uydurma|hasta|cihaz|park|önerge|komisyon/i);
    }
  });

  test("sözle arama karar bulmaz ve «yok» demez; kararın kendi adındaki söz de buldurmaz", async () => {
    const d = site([KARARLAR]);
    // «Günlü» soyadı da olabilir: bütün kararların adında geçen söz, o adı taşıyan karar gibi görünmesin.
    for (const sorgu of ["park", "Uydurma Kişi", "cihaz yardımı", "Günlü", "sayılı karar", "Uydurma 9901", "Kişi 16.09.2099"]) {
      const z = await d.sor({ sorgu });
      expect(z, sorgu).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], toplam: null });
      expect(notlar(z), sorgu).toContain(NOT);
      expect(notlar(z), sorgu).not.toMatch(/karar yok|bulunamadı|özetinde|özeti yok/);
      expect(notlar(z).includes("numarasında arandı"), sorgu).toBe(/[0-9]/.test(sorgu)); // rakamsız sorgu hiç aranmadı
    }
  });

  test("numara ve gün aranır", async () => {
    const d = site([KARARLAR]);
    for (const sorgu of ["9901", "9901 sayılı karar", "2099/9901"]) expect(kimlikler(await d.sor({ sorgu })), sorgu).toEqual(["ankara_meclis:2099-9901"]);
    const gun = await d.sor({ sorgu: "16.09.2099" });
    expect(kimlikler(gun)).toEqual(["ankara_meclis:2099-9901", "ankara_meclis:2099-9902"]);
    expect(notlar(gun)).toContain("yalnız 1. sayfadaki 3 kararın gününde ve numarasında arandı");
    expect(notlar(gun)).toContain(NOT);
    expect(notlar(await d.sor())).toContain(NOT); // sorgusuz listede de
  });

  test("sayfa önbellekteyken sözle arama siteye gitmez; tutmayan numara bir kez canlıda aranır", async () => {
    const d = site([KARARLAR]);
    await d.sor();
    d.istekler();
    await d.sor({ sorgu: "Uydurma Kişi" });
    expect(d.istekler()).toEqual([]);
    await d.sor({ sorgu: "8888" });
    expect(d.istekler()).toEqual([`GET ${LISTE}`]);
  });

  test("manifest konu araması vaat etmez", () => {
    const { payda_notu, veri, genel_adaptor } = (manifestler.kaynaklar as unknown as Record<string, { payda_notu: string; veri: { tanim: string }; genel_adaptor: { sabit_not: string } }>)[KAYNAK]!;
    expect(payda_notu).toContain("Konu araması yok");
    expect(veri.tanim).toContain("özet verilmez, konuyla aranmaz");
    expect(genel_adaptor.sabit_not).toContain("özeti kişi adı geçebildiği için verilmez");
  });
});

// --- uyarlayıcı --------------------------------------------------------------------------------------------------------------

describe("liste", () => {
  test("numara, tarih ve özet kendi satırındandır; menüdeki belge karar değildir", async () => {
    const metin = sayfa(SAYFALAR[2]!);
    const s = await listele(KAYNAK, metin);
    expect([sayac(KAYNAK, metin), s.ogeler.length, s.uyarilar]).toEqual([20, 20, ["sonuc_tavani_kesildi"]]);
    expect(s.ogeler[4]).toEqual({
      tip: "resmi_veri",
      kaynak: KAYNAK,
      kimlik: KIMLIK(1680),
      kurum: "Ankara Büyükşehir Belediyesi Meclisi",
      veri_turu: "meclis_karari",
      tarih: "2026-10-09",
      baslik: SAYFALAR[2]![4]!.ozet,
      metin_durumu: "verilmiyor",
      resmi_link: belge("1680"),
      bilgi: { sayi: "1680" },
    });
    expect(s.ogeler.map((o) => o.kimlik)).toEqual(SAYFALAR[2]!.map((k) => KIMLIK(Number(k.no))));
    expect(s.ogeler.at(-1)!.tarih).toBe("2026-09-11");
  });

  test("eski kararların belgesi başka yolda ve .doc'tur: kimliği, günü ve özeti yine okunur, metni denenmiş gibi söylenmez", async () => {
    const eski = [1784, 1783, 1776].map((no): Karar => ({ tarih: no === 1776 ? "09.09.2016" : "19.09.2016", no: String(no), ozet: `Örnek ${no}`, href: `https://s.ankara.bel.tr/files/3214/7495/9174/K16_${no}.doc` }));
    eski.push({ tarih: "16.09.2022", no: "1837", ozet: "Örnek 1837", href: "https://s.ankara.bel.tr/files/2022/09/21/0123456789abcdef.docx" });
    const s = await listele(KAYNAK, sayfa(eski));
    expect([s.uyarilar, s.ogeler.map((o) => [o.kimlik, o.baslik, o.resmi_link, o.metin_durumu])]).toEqual([[], eski.map((k) => [`ankara_meclis:${k.tarih.slice(6)}-${k.no}`, k.ozet, k.href, "verilmiyor"])]);
  });

  test("özetin andığı başka karar ve gün satırın kendisinin sayılmaz", async () => {
    const ozet = "Meclisin 14.11.2025 tarih ve 1500 sayılı kararının düzeltilmesine, 02.01.2024 900 numaralı kararın kaldırılmasına ilişkin yazı.";
    const s = await listele(KAYNAK, sayfa([{ tarih: "11.12.2026", no: "1724", ozet }, { tarih: "11.12.2026", no: "1723", ozet: "Örnek" }]));
    expect(s.ogeler.map((o) => [o.kimlik, o.tarih, o.baslik])).toEqual([[KIMLIK(1724), "2026-12-11", ozet], [KIMLIK(1723), "2026-12-11", "Örnek"]]);
  });

  test("karar_no_yilla_kimlik: iki yılın aynı numarası ayrıdır; biçime uymayan numara okunamayan satırdır", async () => {
    const ocak = [{ tarih: "15.01.2026", no: "24", ozet: "Bir" }, { tarih: "11.12.2025", no: "1724", ozet: "İki" }, { tarih: "12.12.2024", no: "1724", ozet: "Üç" }];
    const s = await listele(KAYNAK, sayfa(ocak));
    expect([s.ogeler.map((o) => o.kimlik), s.uyarilar]).toEqual([[KIMLIK(24), "ankara_meclis:2025-1724", "ankara_meclis:2024-1724"], []]);
    for (const no of ["0", "007", "", "17/24", "—"]) {
      const b = await listele(KAYNAK, sayfa([ocak[0]!, { ...ocak[1]!, no }, ocak[2]!]));
      expect([no, b.ogeler.map((o) => o.baslik), b.okunamayan_satir, b.uyarilar]).toEqual([no, ["Bir", "Üç"], 1, [KAYMA]]);
    }
  });

  test("dusen_satir_soylenir: bağlantısı bozulan karar sayılır, özetini komşusuna vermez", async () => {
    const uc = SAYFALAR[2]!.slice(3, 6);
    for (const i of [0, 1, 2]) {
      for (const href of ["", "#", "/s3/x.docx", "https://ornek.invalid/x.docx", "http://s.ankara.bel.tr/s3/x.docx"]) {
        const metin = sayfa(uc.map((k, j) => (i === j ? { ...k, href } : k)));
        const s = await listele(KAYNAK, metin);
        expect([i, href, s.okunamayan_satir, s.uyarilar]).toEqual([i, href, 1, [KAYMA]]);
        expect(s.ogeler.map((o) => [o.kimlik, o.baslik])).toEqual(uc.filter((_, j) => j !== i).map((k) => [KIMLIK(Number(k.no)), k.ozet]));
        expect(notlar(await arac(KAYNAK, () => metin).sor())).toContain(`1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
      }
    }
  });
});

describe("ad_verme_ozeti_gizli", () => {
  const SON = "ilişkin İsimlendirme Komisyonu Raporu oylanarak oybirliğiyle kabul edildi.";
  /** Sitenin sözleri, uydurma adlarla; kuralın her satırı en az bir özette tek başınadır. */
  const GIZLENEN = [
    "bulunan “83. Sokak” isminin “Uydurma Örnek Caddesi” olarak değiştirilmesine",
    "uygun görülecek bir caddeye Uydurma Örnek isminin verilmesine",
    "bir parka Uydurma Örnek adının verilmesine",
    "bir parka Uydurma Örnek ad verilmesine",
    "Uydurma Örnek adlı parkın bakımına",
    "isimsiz yol güzergâhlarının isimlendirilmesine",
    "yeni caddelerin ADLANDIRILMASINA",
    "İSİM VERİLMESİNE",
    "Uydurma Örnek'in isminin yaşatılmasına",
    "parkın is- minin verilmesine",
    "83. Sokağın Uydurma Örnek Caddesi olarak değiştirilmesine",
    "“Uydurma Örnek” kültür merkezi yapılmasına",
    'yeni parka "Uydurma Örnek" levhası konulmasına',
    "yeni parka 'Uydurma Örnek' levhası konulmasına",
    "şehit Uydurma Örnek için çeşme yapılmasına",
    "merhum Uydurma Örnek için çeşme yapılmasına",
    "Uydurma Örnek anısına çeşme yapılmasına",
    "Uydurma Örnek hatırasına çeşme yapılmasına",
    "Uydurma Örnek'in yaşatılmasına",
    "Sayın Uydurma Örnek'in talebine",
    "Dr. Uydurma Örnek'in talebine",
    "Uydurma Örnek mirasçılarına ödeme yapılmasına",
    "Meclis Üyesi Uydurma Örnek'in yurt dışına gitmesine",
    "encümene Uydurma Örnek'in seçilmesine",
    "Uydurma Örnekoğlu'na taşınmaz tahsisine",
    "Uydurma ailesine taşınmaz tahsisine",
    "iki vatandaşa ödeme yapılmasına",
  ];
  /** Kişi adı taşımayan olağan konular açık kalır; `ada`, `adet`, `adres` ad değildir. */
  const GOSTERILEN = [
    "Örnek Mahallesi 27429 ada 1 parselde 1/5000 ölçekli imar plan değişikliğine",
    "Örnek İlçesi muhtelif adalarda 1/1000 ölçekli uygulama imar planına yapılan itiraza",
    "ASKİ Genel Müdürlüğü'nün 2026 mali yılı ek bütçesine",
    "20 adet aracın Örnek Belediyesine 1 (bir) yıl süreyle tahsis edilmesine",
    "otoparkların 2027 yılı ücret tarifelerine",
    "Örnek adresinde bulunan taşınmazın kamulaştırılmasına",
  ];

  test("ad verme ve kişi anan konu gizlenir, olağan konu gizlenmez", () => {
    expect(GIZLENEN.filter((o) => !kisiAdiGecebilirMi(`Örnek Mahallesinde ${o} ilişkin Başkanlık yazısı oylanarak kabul edildi.`))).toEqual([]);
    expect(GOSTERILEN.filter((o) => kisiAdiGecebilirMi(`${o} ilişkin İmar ve Bayındırlık Komisyonu Raporu oylanarak oybirliğiyle kabul edildi.`))).toEqual([]);
    expect(kisiAdiGecebilirMi(`Örnek Mahallesi sınırlarındaki yola ${SON}`)).toBe(true); // konusu yazmasa da komisyonu söyler
  });

  const KISILI = { tarih: "16.09.2022", no: "1837", ozet: "Örnek Mahallesindeki 83. Sokak isminin Uydurma Kişi Caddesi olarak değiştirilmesine ilişkin rapor kabul edildi." };
  const SAYFA = [KISILI, { tarih: "16.09.2022", no: "1836", ozet: "Örnek parkın bakımına ilişkin rapor kabul edildi." }];

  test("özet uyarlayıcının çıktısına, yani önbelleğe girmez; adı günü ve numarasıdır", async () => {
    const s = await listele(KAYNAK, sayfa(SAYFA));
    expect(s.ogeler.map((o) => [o.baslik, o.bilgi])).toEqual([["16.09.2022 günlü 1837 sayılı karar", { sayi: "1837", ozet: "verilmiyor: kişi adı geçebilir" }], [SAYFA[1]!.ozet, { sayi: "1836" }]]);
    expect(JSON.stringify(s)).not.toMatch(/Uydurma|83\. Sokak/);
  });

  test("not sayfada kaç tane olduğunu söyler; konuyla bulunmaz, numarayla bulunur", async () => {
    const d = site([SAYFA]);
    const NOT = "ad verme kararlarının ve kişi adı geçebilecek öbür kararların özeti gösterilmiyor, sayfada 1 tane";
    for (const [girdi, sonuc] of [[{}, 2], [{ sorgu: "park" }, 1], [{ sorgu: "uydurma kişi" }, 0], [{ sorgu: "1837" }, 1]] as const) {
      const z = await d.sor(girdi);
      expect([JSON.stringify(girdi), z.sonuclar.length]).toEqual([JSON.stringify(girdi), sonuc]);
      expect(notlar(z)).toContain(NOT);
      expect(notlar(z)).not.toContain("özeti yok");
      expect(JSON.stringify({ ...z, sorgu: null })).not.toContain("Uydurma");
    }
    expect(notlar(await site().sor())).not.toContain("gösterilmiyor");
    const tek = await d.sor({ kimlik: "2022-1837" });
    expect(tek.sonuclar).toMatchObject([{ baslik: "16.09.2022 günlü 1837 sayılı karar", bilgi: { ozet: "verilmiyor: kişi adı geçebilir" } }]);
  });
});

describe("ozette_ad_varsa", () => {
  const S = { sayi: "2009-812", esas: null, tarih: "2009-05-14", konu: "Örnek özet", adres: belge("812"), metin: "İndir" };

  test("özeti verilmeyen günden eski kararın adı günü ve numarasıdır, özet hiçbir alanda kalmaz", () => {
    expect(kararFarki(S, null)).toEqual({ bilgi: { sayi: "812" } });
    expect(kararFarki(S, "2009-05-13")).toEqual({ bilgi: { sayi: "812" } });
    for (const gun of ["2009-05-14", "2018-12-31", "9999-12-31"]) expect(kararFarki(S, gun), gun).toEqual({ baslik: "14.05.2009 günlü 812 sayılı karar", bilgi: { sayi: "812", ozet: "verilmiyor" } });
    expect(kararFarki({ ...S, tarih: null }, "2009-01-01")).toEqual({ baslik: "812 sayılı karar", bilgi: { sayi: "812", ozet: "verilmiyor" } }); // günü bilinmeyen karar eski sayılır
  });

  test("özeti yazmayan satırın adı «İndir» olmaz", async () => {
    const s = await listele(KAYNAK, sayfa([{ tarih: "14.05.2009", no: "812", ozet: "" }, { tarih: "14.05.2009", no: "811", ozet: "Örnek" }]));
    expect(s.ogeler.map((o) => [o.baslik, o.bilgi])).toEqual([["14.05.2009 günlü 812 sayılı karar", { sayi: "812", ozet: "yazmıyor" }], ["Örnek", { sayi: "811" }]]);
  });

  test("özeti olmayan kararda konuyla aranamadığı söylenir", async () => {
    const d = site([[{ tarih: "14.05.2009", no: "812", ozet: "" }, { tarih: "14.05.2009", no: "811", ozet: "Örnek park" }]]);
    expect(notlar(await d.sor({ sorgu: "tahsis" }))).toContain("1 kararın özeti yok: onlar konuyla aranamaz");
    expect(notlar(await d.sor({ sorgu: "park" }))).toContain("1 kararın özeti yok: onlar konuyla aranamaz");
    expect(notlar(await d.sor())).not.toContain("konuyla aranamaz");
  });
});

// --- araç --------------------------------------------------------------------------------------------------------------------

describe("bir_cagri_bir_sayfa", () => {
  test("istenen sayfa tek GET'tir; sorgu boş dönse de ikinci istek yoktur, form gönderilmez", async () => {
    const d = site();
    for (const girdi of [{ sayfa: 3 }, { sayfa: 2, sorgu: "bulunmayan söz" }, { sorgu: "tahsis" }]) {
      await d.sor(girdi);
      expect(d.istekler(), JSON.stringify(girdi)).toEqual([`GET ${ADRES((girdi as { sayfa?: number }).sayfa ?? 1)}`]);
    }
  });

  test("sayfa: kaynağın sırasıyla 20 karar; sonrası söylenir, toplam alt sınırdır", async () => {
    const d = site();
    const z = await d.sor({ sayfa: 2 });
    expect(z).toMatchObject({ durum: "sonuc_var", uyari: ["sonuc_tavani_kesildi"], toplam: 40 });
    expect(kimlikler(z)).toEqual(SAYFALAR[1]!.map((k) => KIMLIK(Number(k.no))));
    expect(notlar(z)).toContain("ankara_meclis: 2. sayfa, 20 karar (13.11.2026); sıra yeniden eskiye, toplam alt sınırdır; daha eskisi için sayfa: 3");
    d.istekler();
    expect(kimlikler(await d.sor({ sayfa: 1 }))).toEqual(kimlikler(await d.sor()));
    expect(d.istekler()).toEqual([`GET ${LISTE}`]); // aynı sayfa önbellekte bir kez durur
  });

  test("son sayfada sonrası önerilmez; listenin ötesi «karar yok» değildir", async () => {
    const d = site([...SAYFALAR.slice(0, 2), SAYFALAR[2]!.slice(0, 7)]);
    const son = await d.sor({ sayfa: 3 });
    expect(son).toMatchObject({ toplam: 47, uyari: [] });
    expect(notlar(son)).not.toContain("daha eskisi için");
    const oteki = await d.sor({ sayfa: 4 });
    expect(oteki).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400", sonuclar: [] });
    expect(notlar(oteki)).toContain("sayfa_toplamin_otesinde");
    expect(notlar(oteki)).toContain(TUR_NOTU);
  });

  test("önbellek: aynı sayfa 12 saat yeniden istenmez; çıkmayan söz ve kimlik aynı sayfada bir kez canlıdan bakılır", async () => {
    const d = site();
    await d.sor({ sayfa: 3 });
    expect(d.istekler()).toEqual([`GET ${ADRES(3)}`]);
    const z = await d.sor({ sayfa: 3, sorgu: "tahsis" });
    expect(notlar(z)).toContain("ankara_meclis: liste önbellekten, 26.12.2026 09:00 tarihinde alındı");
    expect(d.istekler()).toEqual([]);
    for (const girdi of [{ sayfa: 3, sorgu: "bulunmayan söz" }, { sayfa: 3, kimlik: "2026-9" }]) {
      expect(notlar(await d.sor(girdi))).not.toContain("önbellekten");
      expect(d.istekler(), JSON.stringify(girdi)).toEqual([`GET ${ADRES(3)}`]);
    }
  });
});

describe("hangi_sayfada_arandigi_soylenir", () => {
  test("sonuç doluyken de: yalnız o sayfanın kararları, günleriyle", async () => {
    const z = await site().sor({ sayfa: 3, sorgu: "taşınmaz tahsisi" });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, sonuclar: [{ kimlik: KIMLIK(1680) }], agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toEqual(["istemci_tarafi_suzme"]); // dolu sayfanın tavan uyarısı süzülmüş toplam için değildir
    expect(notlar(z)).toContain("ankara_meclis: yalnız 3. sayfadaki 20 kararın özetinde ve numarasında arandı (11.09.2026–09.10.2026); eski karar için sayfa numarasını büyütün");
    expect(notlar(z)).not.toContain("özeti yok");
  });

  test("boş sonuç indeks_yok: «karar yok» denmez, listenin boyu yazar", async () => {
    const z = await site().sor({ sorgu: "taşınmaz tahsisi" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [], toplam: null });
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain("yalnız 1. sayfadaki 20 kararın özetinde ve numarasında arandı (11.12.2026); eski karar için sayfa numarasını büyütün");
    expect(notlar(z)).toContain("1.226 sayfa");
    expect(notlar(z)).not.toMatch(/karar yok|bulunamadı/);
  });

  test("numarayla da bulunur", async () => {
    for (const sorgu of ["1710", "1710 sayılı karar", "2026/1710"]) expect(kimlikler(await site().sor({ sorgu })), sorgu).toEqual([KIMLIK(1710)]);
  });

  test("okunamayan satır boş sonuçta da söylenir", async () => {
    const z = await site([SAYFALAR[0]!.map((k, i) => (i === 3 ? { ...k, href: "#" } : k))]).sor({ sorgu: "tahsis" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    expect(z.uyari).toEqual(expect.arrayContaining([KAYMA, "okunamayan_satir/1"]));
    expect(notlar(z)).toContain("bu sayfada 20 satır var, 1'i okunamadı");
    const k = await site([SAYFALAR[0]!.map((x, i) => (i === 3 ? { ...x, href: "#" } : x))]).sor({ kimlik: KIMLIK(1721) });
    expect(k).toMatchObject({ sebep: "indeks_yok" });
    expect(notlar(k)).toContain("bu sayfada 20 satır var, 1'i okunamadı");
  });

  test("sonu kesilen özette kesilen yerin aranmadığı söylenir", async () => {
    const uzun = `${"Örnek uzun özet ".repeat(30)}tahsis`; // 400 karakterden sonrası künyeye girmez
    const d = site([SAYFALAR[0]!.map((k, i) => (i === 2 ? { ...k, ozet: uzun } : k))]);
    for (const sorgu of ["tahsis", "park"]) expect(notlar(await d.sor({ sorgu })), sorgu).toContain("1 kararın özeti uzun, sonu kesik: kesilen yerde aranmadı");
    expect(notlar(await site().sor({ sorgu: "tahsis" }))).not.toContain("sonu kesik");
  });

  test("aynı numarayı taşıyan iki karar yalnız ikisi de verilince belirsizdir", async () => {
    const d = site([SAYFALAR[0]!.map((k, i) => (i === 1 ? { ...k, no: "1724", href: belge("1723") } : k))]);
    expect((await d.sor()).uyari).toContain("eslesme_belirsiz");
    expect(await d.sor({ sorgu: "1724" })).toMatchObject({ toplam: 2, uyari: expect.arrayContaining(["eslesme_belirsiz"]) });
    expect((await d.sor({ sorgu: "1710" })).uyari).not.toContain("eslesme_belirsiz");
  });

  test("tek harf aranmaz, söylenir", async () => {
    expect(notlar(await site().sor({ sayfa: 3, sorgu: "tahsis B" }))).toContain("tek harf aranmaz");
  });
});

describe("eski_karar_sayfasiyla_bulunur", () => {
  test("kimlik ile sayfa birlikte verilir, yalnız o sayfaya bakılır", async () => {
    const d = site();
    const z = await d.sor({ kimlik: KIMLIK(1680), sayfa: 3 });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, belgeler: [], sonuclar: [{ kimlik: KIMLIK(1680), baslik: SAYFALAR[2]![4]!.ozet, resmi_link: belge("1680") }] });
    expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
    expect(d.istekler()).toEqual([`GET ${ADRES(3)}`]);
  });

  test("sayfasız yalnız 1. sayfaya bakılır; not bunu ve sayfadaki numaraları yazar, «kaldırılmış» demez", async () => {
    const d = site();
    const z = await d.sor({ kimlik: KIMLIK(1680) });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
    expect(notlar(z)).toContain(`${KIMLIK(1680)} 1. sayfada yok; yalnız bu sayfaya bakıldı: ${KIMLIK(1724)} … ${KIMLIK(1705)} (11.12.2026)`);
    expect(notlar(z)).toContain("kimliğin bulunduğu sayfayı sayfa alanına yazın: daha eskisi daha büyük sayfadadır");
    expect(notlar(z)).not.toContain("kaldırılmış");
    expect(d.istekler()).toEqual([`GET ${LISTE}`]);
    expect((await d.sor({ kimlik: "2026-1724" })).sonuclar).toMatchObject([{ kimlik: KIMLIK(1724) }]);
  });

  test("tek sayfalık kaynakta yasak sürer; geçersiz kimlikte istek atılmaz", async () => {
    const cte = arac("cte_istatistik", () => "");
    expect(await cte.hata({ kimlik: "20261203095724519", sayfa: 2 })).toContain("sayfa: kimlik ile birlikte verilmez");
    const d = site();
    for (const kimlik of ["1724", "2026-0", "2026-01724", "cte_istatistik:20261203095724519"]) expect(await d.hata({ kimlik, sayfa: 2 }), kimlik).toContain("örn. ankara_meclis:");
    expect([...cte.istekler(), ...d.istekler()]).toEqual([]);
  });
});

test("ozet_kararin_kendisi_degil: her yanıtta yazar; hatada, boş sonuçta ve künyede de", async () => {
  const d = site();
  const hatali = arac(KAYNAK, () => undefined);
  for (const z of [await d.sor(), await d.sor({ sorgu: "park" }), await d.sor({ sorgu: "yok" }), await d.sor({ kimlik: "2026-1724" }), await d.sor({ kimlik: "2026-1" }), await hatali.sor(), await hatali.sor({ kimlik: "2026-1" })]) {
    expect(notlar(z)).toContain(OZET_NOTU);
    expect(notlar(z)).toContain(TUR_NOTU);
  }
});

// --- belge -------------------------------------------------------------------------------------------------------------------

describe("belge", () => {
  test("metin kapalıyken belgenin ana makinesine istek gitmez", async () => {
    const d = site();
    await d.sor({ kimlik: "2026-1724", sorgu: "oybirliği" });
    expect(d.istekler()).toEqual([`GET ${LISTE}`]);
    const { istemci, ag } = istemcisi(KAYNAK, () => new Response("yok", { status: 404 }));
    await expect(adaptorBul(KAYNAK)!.islemler["getir"]!(istemci, { kimlik: KIMLIK(1724), adres: belge("1724") })).rejects.toMatchObject({ ayrinti: "metin_verilmiyor" });
    expect(ag.cagri).toBe(0);
  });

  test("metin açılınca (manifestte tek satır) docx okunur, kişisel numara maskelenir", async () => {
    const m = structuredClone(manifestler) as unknown as { kaynaklar: Record<string, { genel_adaptor: { metin: string } }> };
    m.kaynaklar[KAYNAK]!.genel_adaptor.metin = "tam";
    const { istemci, ag } = istemcisi(KAYNAK, () => bayt(docxYap(["Örnek karar metni.", "T.C. Kimlik No: 10000000146"])));
    const b = await veriListesiAdaptoru(KAYNAK, m).islemler["getir"]!(istemci, { kimlik: KIMLIK(1724), adres: belge("1724") });
    expect(b).toMatchObject({ metin: expect.stringContaining("Örnek karar metni."), ham_b64: null });
    expect((b as { metin: string }).metin).not.toContain("10000000146");
    expect(ag.istekler.map((i) => i.url)).toEqual([belge("1724")]);
  });
});

test("kanarya: ilk sayfa, tarihi ve özeti dolu; form ve arama yok", () => {
  expect((manifestler.kaynaklar as unknown as Record<string, unknown>)[KAYNAK]).toMatchObject({ kova: "ankara_meclis", ham_saklama: false, izinli_hostlar: ["www.ankara.bel.tr", "s.ankara.bel.tr"], kanarya: { islem: "ara", govde: {}, beklenen_en_az: 18 } });
  expect(ayari(KAYNAK)).toMatchObject({ arama: null, metin: "yok", sayfa_parametresi: "page", sayfa_satiri: 20 });
  expect(adaptorBul(KAYNAK)!.kanaryaAlanlari!({})).toEqual(["tarih", "baslik"]);
});

test("araç açıklaması sayfalı kaynağı söyler; etkin değilse söylemez", async () => {
  const oku = async (etkin: readonly string[]) => {
    const m = structuredClone(manifestler) as unknown as { kaynaklar: Record<string, { durum: string; veri?: unknown }> };
    for (const [ad, k] of Object.entries(m.kaynaklar)) if (k.veri != null) k.durum = etkin.includes(ad) ? "aktif" : "olculecek"; // yayımlanan manifestte etkin olanlar da kapanır
    const server = new McpServer({ name: "ornek", version: "1" });
    resmiVeriAraciniKaydet(server, { env: {} as never, manifestler: m as unknown as typeof manifestler });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const istemci = new Client({ name: "test", version: "1" });
    await Promise.all([server.connect(a), istemci.connect(b)]);
    const [t] = (await istemci.listTools()).tools;
    await istemci.close();
    return { aciklama: t!.description!, sayfa: (t!.inputSchema.properties as Record<string, { description: string }>)["sayfa"]!.description };
  };
  const hepsi = await oku([KAYNAK, "ankara_bam", "erzurum_bam", "ankara_bim", "adana_bam", "cte_istatistik", "ab_baskanligi", "disisleri_arsiv"]);
  expect([...hepsi.aciklama].length).toBeLessThanOrEqual(2_048);
  expect(hepsi.aciklama).toContain("ankara_meclis yeniden eskiye sayfa sayfa okunur: sorgu yalnız istenen sayfada aranır");
  expect(hepsi.sayfa).toContain("ankara_meclis kaynağında kimlik ile birlikte de verilir");
  const obur = await oku(["cte_istatistik"]);
  for (const metin of [obur.aciklama, obur.sayfa]) expect(metin).not.toContain("ankara_meclis");
  expect(obur.sayfa).toContain("kimlik ile birlikte verilmez");
});
