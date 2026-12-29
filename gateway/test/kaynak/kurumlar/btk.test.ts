// BTK Kurul kararları uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Sayfanın öğe yapısı 29 Aralık 2026'da kaydedilen sayfanınkidir; konu, numara, ad ve adres uydurmadır.

import { describe, expect, test } from "vitest";

import { desteklenmeyenAtiflar, desteklenmeyenNotu } from "../../../src/desteklenmeyen-atif";
import { kurumKimligiCoz, sayiKimligi } from "../../../src/kurumlar";
import { kurumAdiniCoz } from "../../../src/kurum-takma-adlari";
import { manifestler } from "../../../src/manifestler";
import { bayt, html } from "../yardimci";
import { pdfKur } from "../pdf-kur";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const LISTE = "https://www.btk.gov.tr/kurul-kararlari";
const pdfAdresi = (n: number): string => `https://www.btk.gov.tr/s3/web-btk-site/00000000-0000-4000-8000-000000000000/2026/11/00000000-0000-4000-8000-${String(n).padStart(12, "0")}.pdf`;

type Satir = { konu: string; no: string; tarih: string; daire: string; yayim: string; pdf: number };
const S1: Satir = { konu: "Örnek Numara Taşıma Usul ve Esasları", no: "2026/DK-YED/289", tarih: "08.12.2026", daire: "Örnek Dairesi Başkanlığı", yayim: "24.12.2026", pdf: 1 };
const S2: Satir = { konu: "Örnek İşletmecinin Telsiz Ücreti", no: "2026/İK-THD/04", tarih: "04.08.2026", daire: "Örnek Tüketici Dairesi", yayim: "11.09.2026", pdf: 2 };
const S3: Satir = { konu: "Örnek A&#x27;nın Siber Olay Bildirimi", no: "2026/DK-YED/04", tarih: "15.09.2026", daire: "Örnek Dairesi Başkanlığı", yayim: "01.09.2026", pdf: 3 };

const satirHtml = (s: Satir): string =>
  `<div class="mb-3"><div><div><h3 style="margin:0"> ${s.konu} </h3></div><div class="x"><div><span>Karar tarihi ve no</span><span>${s.tarih} - ${s.no} </span></div>` +
  `<div><span>İlgili Daire</span><span>${s.daire}</span></div><div><span>Yayım Tarihi</span><span>${s.yayim}</span></div>` +
  `<div><span>Dosya</span><a href="${pdfAdresi(s.pdf)}" target="_blank" rel="noopener noreferrer">İndir</a></div></div></div></div>`;

/** Sayfanın betik yükü personel adı ve e-postası taşır (uydurma); yalnız dört sayı okunabilir. */
const yuk = (sayfa: number, toplam: number): string =>
  `<script>self.__next_f.push([1,"{\\"kisi\\":{\\"ad\\":\\"Uydurma Personel\\",\\"eposta\\":\\"uydurma.personel@ornek.test\\"},\\"meta\\":{\\"page\\":${sayfa},\\"limit\\":10,\\"total\\":${toplam},\\"totalPages\\":${Math.ceil(toplam / 10)}}}"])</script>`;

const sayfa = (satirlar: readonly Satir[], { no = 1, toplam = satirlar.length }: { no?: number; toplam?: number } = {}): string =>
  `<!DOCTYPE html><html><body><header><a href="/kurul-kararlari">Kurul Kararları</a></header><main><aside><h3>Mevzuat</h3></aside><h1>Kurul Kararları</h1>` +
  `<form><label>İlgili Daire</label><select><option value="">Seçiniz</option><option>Örnek Dairesi Başkanlığı</option></select></form><h2>sonuç listeleniyor.</h2>` +
  `${satirlar.map(satirHtml).join("")}<nav aria-label="Pagination"><button aria-current="page">${no}</button></nav></main>${yuk(no, toplam)}</body></html>`;

const site = (...sayfalar: Parameters<typeof sayfa>) => aracDuzeni("btk", () => html(sayfa(...sayfalar)));
const yasakYolYok = (d: ReturnType<typeof aracDuzeni>): void => {
  for (const { url } of d.istekler()) expect(new URL(url).pathname, url).not.toMatch(/^\/(?:api|_next|admin)(?:\/|$)/);
};

describe("btk listesi", () => {
  test("btk_listesi: konu, karar no, karar günü, yayım günü, daire ve PDF adresi; toplam yükteki sayıdan", async () => {
    const d = site([S1, S2, S3], { toplam: 1912 });
    const z = await d.ara();
    expect(z.sonuclar).toMatchObject([
      {
        tip: "kurum_belgesi",
        kurum: "Bilgi Teknolojileri ve İletişim Kurulu",
        tur: "BTK_KURUL_KARARI",
        kimlik: "btk:2026-dk-yed-289",
        sayi: "2026/DK-YED/289",
        tarih: "2026-12-08",
        baslik: "Örnek Numara Taşıma Usul ve Esasları (ilgili daire: Örnek Dairesi Başkanlığı; yayım: 24.12.2026)",
        metin_durumu: "acilabilir",
        resmi_link: pdfAdresi(1),
        tr_uri: "tr://kurul/btk/2026-dk-yed-289",
      },
      { kimlik: "btk:2026-ik-thd-04", sayi: "2026/İK-THD/04" },
      { kimlik: "btk:2026-dk-yed-04", baslik: expect.stringContaining("Örnek A'nın Siber Olay Bildirimi") },
    ]);
    expect(z.toplam).toBe(1912);
    expect(d.istekler().map((i) => i.url)).toEqual([LISTE]);
    yasakYolYok(d);
  });

  test("btk_yukteki_personel_adi_ve_epostasi_hicbir_yanita_gecmez", async () => {
    const d = site([S1], { toplam: 1 });
    expect(JSON.stringify(await d.ara())).not.toMatch(/Uydurma Personel|uydurma\.personel|ornek\.test/);
  });

  test("btk_sayfa: page parametresiyle istenir; site başka sayfa verirse sonuç dönmez", async () => {
    const d = site([S1], { no: 2, toplam: 1912 });
    expect((await d.ara({ sayfa: 2 })).sonuclar).toHaveLength(1);
    expect(d.istekler()[0]!.url).toBe(`${LISTE}?page=2`);
    const uymayan = site([S1], { no: 1, toplam: 48 });
    const z = await uymayan.ara({ sorgu: "telsiz", sayfa: 2 });
    expect(uymayan.istekler()[0]!.url).toBe(`${LISTE}?search=telsiz&page=2`);
    expect([z.durum, z.sonuclar.length]).toEqual(["kaynak_erisilemedi", 0]);
  });

  test("btk_arama: konu sitenin search parametresine gider, karar metninde arandığı söylenmez", async () => {
    const d = site([S2], { toplam: 48 });
    const z = await d.ara({ sorgu: "telsiz" });
    expect(d.istekler().map((i) => i.url)).toEqual([`${LISTE}?search=telsiz`]);
    expect(kimlikler(z)).toEqual(["btk:2026-ik-thd-04"]);
    expect(notlar(z)).toContain("karar metninde arandığı doğrulanmadı");
    expect(notlar(z)).not.toMatch(/karar metinlerinde bulun/);
    yasakYolYok(d);
  });

  test("btk_tarih_araligi: yalnız getirilen sayfada süzülür ve bu söylenir", async () => {
    const z = await site([S1, S2, S3], { toplam: 1912 }).ara({ tarih_baslangic: "2026-09-01", tarih_bitis: "2026-09-30" });
    expect(kimlikler(z)).toEqual(["btk:2026-dk-yed-04"]);
    expect(notlar(z)).toContain("tarih süzgeci yalnız getirilen sayfaya uygulandı");
  });

  test.each(["2026/İK-THD/04", "2026/ik-thd/04", "2026/IK-THD/4", "btk:2026-ik-thd-04", "tr://kurul/btk/2026-ik-thd-04", "2026 / İK - THD / 04 sayılı"])("btk_numara_yazimi: %s", (girdi) => {
    expect(kurumKimligiCoz("btk", girdi)).toMatchObject({ kimlik: "btk:2026-ik-thd-04", sayi: "2026/İK-THD/04" });
  });

  test("btk_numara_aramasi: search'e gider; yalnız rakamı aynı başka daire kararı verilmez", async () => {
    const d = site([S3, S2], { toplam: 2 });
    const z = await d.ara({ sorgu: "2026/ik-thd/04" });
    expect(d.istekler()[0]!.url).toBe(`${LISTE}?search=${encodeURIComponent("2026/İK-THD/04")}`);
    expect(kimlikler(z)).toEqual(["btk:2026-ik-thd-04"]);
  });

  test("btk_numara_bulunamadi: sonuçsuz arama «yok» sayılmaz, bakılan yer söylenir", async () => {
    const d = site([], { toplam: 0 });
    const z = await d.ara({ sorgu: "2025/DK-YED/7" });
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(notlar(z)).toContain("sitenin aramasında çıkmadı");
    expect(notlar(z)).toContain("bu, kararın olmadığını göstermez");
    expect(notlar(z)).not.toContain("listede yok");
    const g = await d.getir("2025/DK-YED/07");
    expect(notlar(g)).toContain("sitenin aramasında çıkmadı");
    expect(notlar(g)).not.toContain("listede yok");
  });

  test("btk_konu_aramasi_bos: yapılı sıfır sonuç, karar yok demek değildir", async () => {
    const z = await site([], { toplam: 0 }).ara({ sorgu: "uydurmasöz" });
    expect(z.durum).toBe("sonuc_yok");
    expect(notlar(z)).toContain("bu, böyle bir karar olmadığını göstermez");
  });

  test("btk_yapi_degisirse: satır okunamazsa söylenir, hiç okunamazsa boş liste dönmez", async () => {
    const bozuk = sayfa([S1, S2], { toplam: 2 }).replace(`href="${pdfAdresi(2)}"`, 'href="/api/dosya/2"');
    const z = await aracDuzeni("btk", () => html(bozuk)).ara();
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(kimlikler(z)).toEqual(["btk:2026-dk-yed-289"]);
    const bos = await aracDuzeni("btk", () => html("<!DOCTYPE html><html><body><main><h2>sonuç listeleniyor.</h2></main></body></html>")).ara();
    expect([bos.durum, bos.sonuclar.length]).toEqual(["kaynak_erisilemedi", 0]);
  });

  test("btk_yonlendirme_izlenmez: yasak yola istek gitmez", async () => {
    const d = aracDuzeni("btk", () => new Response(null, { status: 302, headers: { location: "/api/kararlar" } }));
    expect((await d.ara()).durum).toBe("kaynak_erisilemedi");
    expect(d.istekler()).toHaveLength(1);
    yasakYolYok(d);
  });
});

describe("btk kararının metni", () => {
  const belge = (no: string): Response => bayt(pdfKur([{ metin: [[50, 780, "KURUL KARARI"], [50, 766, `Karar Sayısı : ${no}`], [50, 752, "Örnek gerekçe 2025/DK-YED/1 sayılı karar. İletişim: ornek@ornek.test"]] }]));
  const duzen = (no: string) => aracDuzeni("btk", ({ url }) => (new URL(url).pathname.startsWith("/s3/") ? belge(no) : html(sayfa([S1], { toplam: 1 }))));

  test("btk_getir: PDF metni açılır, e-posta maskelenir", async () => {
    const d = duzen("2026/DK-YED/289");
    const z = await d.getir("2026/dk-yed/289");
    expect(z.durum).toBe("sonuc_var");
    const metin = JSON.stringify(z.belgeler);
    expect(metin).toContain("Örnek gerekçe");
    expect(metin).not.toContain("ornek@ornek.test");
    expect(d.istekler().map((i) => i.url)).toEqual([`${LISTE}?search=${encodeURIComponent("2026/DK-YED/289")}`, pdfAdresi(1)]);
    yasakYolYok(d);
  });

  test("btk_getir_baska_karar: PDF başka karar sayısı yazıyorsa metin verilmez", async () => {
    const z = await duzen("2026/DK-YED/298").getir("2026/DK-YED/289");
    expect(z.durum).toBe("kaynak_erisilemedi");
    expect(JSON.stringify(z)).not.toContain("Örnek gerekçe");
  });
});

describe("btk açık kaynak", () => {
  test("kapali_listede_degil, tam adı tanınır ve kunye_dogrula notu aracı önerir", () => {
    expect(manifestler.kapali.map((k) => k.kimlik)).not.toContain("btk");
    expect(kurumAdiniCoz("Bilgi Teknolojileri ve İletişim Kurumu", manifestler)).toBe("btk");
    const not = desteklenmeyenNotu(desteklenmeyenAtiflar("BTK'nın 2023/DK-TED/12 sayılı kararı."), true, new Set(manifestler.kapali.map((k) => k.kimlik)));
    expect(not).toContain("1 BTK kararı (kurum_karari_ara, kurum: btk)");
  });
});

describe("btk: inceleme bulguları", () => {
  const NO = "2026/DK-YED/289";
  test.each([
    `${NO} sayılı karar`,
    `${NO} sayılı Kurul Kararı`,
    `08.12.2026 tarihli ve ${NO} sayılı Kurul Kararı`,
    "08.12.2026 - 2026/dk-yed/289",
    `Karar No: ${NO}`,
    `Kurul kararı ${NO}`,
    `BTK'nın 8 Aralık 2026 tarihli ${NO} numaralı kararı`,
    `Bilgi Teknolojileri ve İletişim Kurulunun ${NO} sayılı Kararı`,
  ])("btk_atif_yazimi: %s", (girdi) => {
    expect(kurumKimligiCoz("btk", girdi)).toMatchObject({ kimlik: "btk:2026-dk-yed-289", sayi: NO });
  });

  test.each([`numara taşıma ${NO}`, `${NO} sayılı Kurul Kararı Tadili`, `${NO} ve 2026/DK-YED/290`, "2026/DK-YED"])("btk_konu_ile_numara_numara_sayilmaz: %s", (girdi) => {
    expect(kurumKimligiCoz("btk", girdi)).toBeNull();
  });

  test("btk_atif_ile_ara_ve_getir: siteye yalnız numara gider, karar bulunur", async () => {
    const d = site([S1], { toplam: 1 });
    expect(kimlikler(await d.ara({ sorgu: `08.12.2026 tarihli ve ${NO} sayılı Kurul Kararı` }))).toEqual(["btk:2026-dk-yed-289"]);
    expect(d.istekler()[0]!.url).toBe(`${LISTE}?search=${encodeURIComponent(NO)}`);
    const g = aracDuzeni("btk", ({ url }) => (new URL(url).pathname.startsWith("/s3/") ? bayt(pdfKur([{ metin: [[50, 780, "Örnek gerekçe"]] }])) : html(sayfa([S1], { toplam: 1 }))));
    expect((await g.getir(`${NO} sayılı Kurul Kararı`)).durum).toBe("sonuc_var");
  });

  test("btk_konu_ile_numara: cümle sitenin aramasına gider, boş dönerse numarayı yalnız yazın denir", async () => {
    const d = site([], { toplam: 0 });
    const z = await d.ara({ sorgu: `numara taşıma ${NO}` });
    expect(d.istekler()[0]!.url).toBe(`${LISTE}?search=${new URLSearchParams({ s: `numara taşıma ${NO}` }).toString().slice(2)}`);
    expect(notlar(z)).toContain("yalnız numarayı yazın");
  });

  test("btk_atif_uzun_girdide_hizli", () => {
    const once = performance.now();
    kurumKimligiCoz("btk", "2026/DK- karar 1.2 ".repeat(20_000));
    expect(performance.now() - once).toBeLessThan(1_000);
  });

  const belge = (satirlar: readonly string[], resimli = false) =>
    aracDuzeni("btk", ({ url }) =>
      new URL(url).pathname.startsWith("/s3/")
        ? bayt(pdfKur([{ metin: satirlar.map((s, i): [number, number, string] => [50, 780 - i * 14, s]), ...(resimli ? { resimler: [["Govde", 40, 60, 515, 700]] as const } : {}) }], resimli ? { Govde: { en: 1937, boy: 2600 } } : {}))
        : html(sayfa([S1], { toplam: 1 })),
    );

  test("btk_hizmete_ozel: damgalı metin verilmez, nedeni söylenir", async () => {
    const z = await belge(["HİZMETE ÖZEL", "Örnek gerekçe"]).getir(NO);
    expect(JSON.stringify(z.belgeler)).not.toContain("Örnek gerekçe");
    expect(notlar(z)).toContain("Hizmete Özel");
  });

  test("btk_resim_sayfali: damga görülemeyebilir, metin verilmez ve söylenir", async () => {
    const z = await belge(["Örnek gerekçe"], true).getir(NO);
    expect(JSON.stringify(z.belgeler)).not.toContain("Örnek gerekçe");
    expect(notlar(z)).toContain("resim sayfa");
    expect(notlar(z)).toContain("gizlilik damgası denetlenemedi");
  });

  test("btk_damgasiz_metin: olduğu gibi verilir", async () => {
    const z = await belge(["KURUL KARARI", "Örnek gerekçe metni."]).getir(NO);
    expect(z.belgeler[0]!.metin).toBe("KURUL KARARI\nÖrnek gerekçe metni.");
  });

  test.each([
    ["etiketi değişen satır", (s: string) => s.replace("<span>Karar tarihi ve no</span><span>04.08.2026", "<span>Karar tarihi</span><span>04.08.2026")],
    ["başlık öğesi değişen satır", (s: string) => s.replace(`<h3 style="margin:0"> ${S2.konu} </h3>`, `<h4> ${S2.konu} </h4>`).replace("<span>Karar tarihi ve no</span><span>04.08.2026", "<span>Tarih</span><span>04.08.2026")],
  ])("btk_okunamayan_satir: %s sessiz düşmez", async (_ad, boz) => {
    const z = await aracDuzeni("btk", () => html(boz(sayfa([S1, S2, S3], { toplam: 3 })))).ara();
    expect(kimlikler(z)).toEqual(["btk:2026-dk-yed-289", "btk:2026-dk-yed-04"]);
    expect(z.uyari).toEqual(expect.arrayContaining(["ayristirma_kaymasi_olasi", "okunamayan_satir/1"]));
    expect(notlar(z)).toContain("bu sayfada 3 satır var, 1'i okunamadı");
  });

  test.each([1912, 0])("btk_son_sayfanin_otesi: toplam %i", async (toplam) => {
    const z = await site([], { no: 500, toplam }).ara({ sayfa: 500 });
    expect(JSON.stringify(z)).toContain("sayfa_toplamin_otesinde");
    expect(JSON.stringify(z)).not.toContain("liste_bos");
  });

  test("btk_turkce_harfli_daire: Ş kimlikte kaybolmaz, SD ile çakışmaz", () => {
    const [s, sd] = ["2020/DK-ŞD/5", "2020/DK-SD/5"].map((no) => kurumKimligiCoz("btk", no)!);
    expect([s!.kimlik, sd!.kimlik]).toEqual(["btk:2020-dk-şd-05", "btk:2020-dk-sd-05"]);
    expect(kurumKimligiCoz("btk", s!.kimlik)).toMatchObject({ sayi: "2020/DK-ŞD/05", kimlik: s!.kimlik });
    expect(sayiKimligi("btk", "2020/DK-ŞD/05")!.tr_uri).toBeNull();
  });
});

describe("btk: ek dosya ve seyrek atıf yazımları", () => {
  const NO = "2026/DK-YED/289";
  const ekli = (s: Satir, ek: string): string => sayfa([s], { toplam: 1 }).replace(">İndir</a>", `>İndir</a>${ek}`);
  const ekPdf = `<a href="${pdfAdresi(99)}">Ek</a>`;

  test("kararın ekindeki ikinci PDF «okunamadı» sayılmaz", async () => {
    const d = aracDuzeni("btk", () => html(ekli(S1, ekPdf).replace("<body>", `<head><link href="${pdfAdresi(98)}"></head><body>`)));
    const z = await d.ara();
    expect(kimlikler(z)).toEqual(["btk:2026-dk-yed-289"]);
    expect(z.uyari).toEqual([]);
    expect(notlar(z)).not.toContain("okunamadı");
  });

  test("etiketi ve başlık öğesi değişen satır yine sayılır", async () => {
    const bozuk = satirHtml(S2).replace("<h3", "<h4").replace("</h3>", "</h4>").replace("Karar tarihi ve no", "Tarih");
    const d = aracDuzeni("btk", () => html(sayfa([S1], { toplam: 2 }).replace("<nav", `${bozuk}<nav`)));
    expect(notlar(await d.ara())).toContain("1'i okunamadı");
  });

  test.each([`Karar numarası ${NO}`, `${NO} sayılı kararıyla`, `${NO}'un kararı`, `${NO}’nun kararı`, `${NO} sayılı Kurul kararına`])("btk_seyrek_atif: %s", (girdi) => {
    expect(kurumKimligiCoz("btk", girdi)).toMatchObject({ sayi: NO });
  });

  test.each([`${NO}'un tadili`, `numara taşıma ${NO}'un kararı`])("btk_seyrek_atif_konu_numara_sayilmaz: %s", (girdi) => {
    expect(kurumKimligiCoz("btk", girdi)).toBeNull();
  });
});
