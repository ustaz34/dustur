// Dört bölge mahkemesinin yıllık faaliyet raporları (`ankara_bam`, `erzurum_bam`, `ankara_bim`, `adana_bam`): kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Sayfaların düzeni (tırnaksız öznitelik, kapanmayan `<p>`,
// menüdeki ikinci liste, altbilgideki belgeler) 25 Aralık 2026'da kaydedilen sayfalarınkidir; dosya adları uydurmadır.

import { describe, expect, test } from "vitest";

import { adaptorBul } from "../../../src/kaynak/kayit";
import { manifestler } from "../../../src/manifestler";
import { arac, ayari, istemcisi, kimlikler, listele, notlar, sayac } from "./liste-duzeni";

const RAYP = "//rayp.adalet.gov.tr/resimler/99/dosya";
const pdf = (ad: string): string => `${RAYP}/${ad}.pdf`;
const bag = (href: string, metin: string): string => `<a href=${href} target=_blank>${metin}</a>`;

/** Bakanlığın ortak şablonu: menü, paylaşım bağlantıları, liste, altbilgi. */
const sablon = (govde: string, menu = ""): string =>
  `<!DOCTYPE html><html lang=tr><title>Faaliyet Raporları</title><meta name=description content="Faaliyet Raporları"><body><div class=menu><ul><li><a href=/is-bolumu>İş B&#246;l&#252;m&#252;</a><li><a href=/faaliyet-raporlari>Faaliyet Raporları</a>${menu}<li><a href=/iletisim>İLETİŞİM</a></ul></div>` +
  `<div class=paylaslist><a class=face target=_blank href="https://www.facebook.com/sharer/sharer.php?u=http://ornek.adalet.gov.tr/faaliyet-raporlari"><i></i></a></div><div class=icbaslik>Faaliyet Raporları<div style=float:right>02.07.2020</div></div><hr class=bhr1><div class=icmetinalan>${govde}<div class=temizle></div></div>` +
  `<div class=dipcizgi><p>Örnek Mah. No: 2019 ANKARA<p>0312 000 00 00</div><div class=altalan><ul><li><a href=https://rayp.adalet.gov.tr/resimler/99/dosya/01-09-2025-is-bolumu.pdf>&raquo; İŞ B&#214;L&#220;M&#220;</a><li><a href=/site-haritasi_89934>&raquo; Site Haritası</a>` +
  `<li><a href=http://www.adalet.gov.tr/faaliyet-raporlari target=_blank> &raquo; Faaliyet Raporu </a><li><a href=//rayp.adalet.gov.tr/resimler/1/dosya/binatarihce.pdf target=_blank> &raquo; Adalet Bakanlığı Binasının Tarihçesi </a></ul></div><script>var x=1</script>`;

const ankaraBam = (raporlar: [yil: number, href: string][]): string =>
  sablon(`<table border=0><tbody>${raporlar.map(([yil, href], i) => (i % 2 === 0 ? `<tr><td><p>&nbsp;<p>${bag(href, `- Ankara Bölge Adliye Mahkemesi ${yil}&nbsp;Yılı Faaliyet Raporu`)}` : `<tr><td><p>-&nbsp;${bag(href, `Ankara Bölge Adliye Mahkemesi ${yil} Yılı Faaliyet Raporu`)}<p>&nbsp;`)).join("")}</table>`);
const erzurumBam = (raporlar: [yil: number, href: string][]): string =>
  sablon(`<p>Örnek Başkanlığın 11/07/2016 tarihli, 2017/168 sayılı genelgesi uyarınca faaliyet raporlarımız her yıl Mart ayında yayımlanmaktadır.${raporlar.map(([yil, href]) => `<p>Erzurum Bölge Adliye Mahkemesi&nbsp;${yil}&nbsp;yılı faaliyet raporunu indirmek için&nbsp;${bag(href, "tıklayınız.")}`).join("")}<p>&nbsp;</p>`);
const adanaBam = (raporlar: [yil: number, href: string][]): string =>
  sablon(`<table align=center border=1><tbody>${raporlar.map(([yil, href], i) => `<tr><td style=text-align:center><p>${i === 0 ? `<strong><a href=${href}><span style=font-size:20px>${yil} Yılı Faaliyet Raporu</span></a></strong>` : `<a href=${href}>${yil} Yılı Faaliyet Raporu</a>`}`).join("")}</table>`);
/** Raporlar menüde ve gövdede ayrı ayrı yazılır: gövde 2020'nin başka bir dosyasını verir, 2025'i hiç yazmaz. */
const ankaraBim = (menu: [yil: number, href: string][], govde: [yil: number, href: string][]): string =>
  sablon(
    govde.map(([yil, href]) => `<p><img alt="" src=//rayp.adalet.gov.tr/Resimler/99/ikon.png style=width:96px><p>${bag(href, `${yil}${yil === 2020 ? " " : "&nbsp;"}Faaliyet Raporu`)}<p>&nbsp;`).join(""),
    `<li class=has-sub><a href=#>RAPORLAR</a><ul>${menu.map(([yil, href]) => `<li>${bag(href, `${yil} Yılı Faaliyet Raporu`)}`).join("")}</ul>`,
  );

const ALT_SAYFA = (yil: number): string => `https://adanabam.adalet.gov.tr/adana-bolge-adliye-mahkemesi-${yil}-yili-faaliyet-raporu`;
const MENU: [number, string][] = [2020, 2021, 2022, 2023, 2024, 2025].map((y) => [y, `https:${pdf(`${y}-faaliyet-raporu-a`)}`]);
const GOVDE: [number, string][] = [2020, 2021, 2022, 2023, 2024].map((y) => [y, pdf(y === 2020 ? "2020-faaliyet-raporu-b" : `${y}-faaliyet-raporu-a`)]);

type Ornek = { kaynak: string; adres: string; mahkeme: string; belgeler: [yil: number, href: string][]; sayfa: (b: [number, string][]) => string; basliklar: string[] };
const ORNEKLER: Ornek[] = [
  {
    kaynak: "ankara_bam",
    adres: "https://ankarabam.adalet.gov.tr/ankara-bolge-adliye-mahkemesi-faaliyet-raporlari",
    mahkeme: "Ankara Bölge Adliye Mahkemesi",
    belgeler: [2025, 2024, 2023].map((y) => [y, pdf(`${y}-yili-faaliyet-raporu27-04-20264-27-pm`)]),
    sayfa: ankaraBam,
    basliklar: ["- Ankara Bölge Adliye Mahkemesi 2025 Yılı Faaliyet Raporu", "Ankara Bölge Adliye Mahkemesi 2024 Yılı Faaliyet Raporu", "- Ankara Bölge Adliye Mahkemesi 2023 Yılı Faaliyet Raporu"],
  },
  {
    kaynak: "erzurum_bam",
    adres: "https://erzurumbam.adalet.gov.tr/faaliyet-raporlari",
    mahkeme: "Erzurum Bölge Adliye Mahkemesi",
    belgeler: [2020, 2019, 2018].map((y) => [y, pdf(`erzurum-bam-${y}-yili-faaliyet-raporu04-03-20219-37-am`)]),
    sayfa: erzurumBam,
    basliklar: [2020, 2019, 2018].map((y) => `Erzurum Bölge Adliye Mahkemesi ${y} yılı faaliyet raporu`),
  },
  {
    kaynak: "ankara_bim",
    adres: "https://ankarabim.adalet.gov.tr/faaliyet-raporlari",
    mahkeme: "Ankara Bölge İdare Mahkemesi",
    belgeler: MENU,
    sayfa: (menu) => ankaraBim(menu, GOVDE),
    basliklar: [...[2020, 2021, 2022, 2023, 2024, 2025].map((y) => `Ankara Bölge İdare Mahkemesi ${y} Yılı Faaliyet Raporu`), "Ankara Bölge İdare Mahkemesi 2020 Faaliyet Raporu"],
  },
  {
    kaynak: "adana_bam",
    adres: "https://adanabam.adalet.gov.tr/faaliyet-raporlari",
    mahkeme: "Adana Bölge Adliye Mahkemesi",
    belgeler: [2025, 2024, 2023].map((y) => [y, ALT_SAYFA(y)]),
    sayfa: adanaBam,
    basliklar: [2025, 2024, 2023].map((y) => `Adana Bölge Adliye Mahkemesi ${y} Yılı Faaliyet Raporu`),
  },
];

describe.each(ORNEKLER)("$kaynak", ({ kaynak, adres, mahkeme, belgeler, sayfa, basliklar }) => {
  const SAYFA = sayfa(belgeler);
  const kaynagi = (metin = SAYFA) => arac(kaynak, (a) => (a === adres ? metin : undefined));

  test("liste: rapor adıyla, yalnız künye; menüdeki ve altbilgideki belge rapor değildir", async () => {
    const s = await listele(kaynak, SAYFA);
    expect(s).toMatchObject({ toplam: basliklar.length, uyarilar: [] });
    expect(s).not.toHaveProperty("okunamayan_satir");
    expect(sayac(kaynak, SAYFA)).toBe(basliklar.length); // hiçbir şey saymayan sayaç düşen satırı da göremez
    expect(s.ogeler.map((o) => o.baslik)).toEqual(basliklar);
    expect(new Set(s.ogeler.map((o) => o.kimlik)).size).toBe(basliklar.length);
    for (const o of s.ogeler) expect(o).toMatchObject({ kaynak, kurum: mahkeme, veri_turu: "istatistik", metin_durumu: "verilmiyor", bilgi: {}, kimlik: expect.stringMatching(new RegExp(`^${kaynak}:b[a-z0-9-]{10,64}$`)) });
    expect(s.ogeler[0]!.resmi_link).toBe(new URL(belgeler[0]![1], adres).href);
  });

  test("rapor_yili_tarih_sanilmaz: yıl adda durur, dosya adındaki yükleme günü de tarih olmaz", async () => {
    expect((await listele(kaynak, SAYFA)).ogeler.map((o) => o.tarih)).toEqual(basliklar.map(() => null));
    const z = await kaynagi().sor();
    expect(notlar(z)).toContain(`${basliklar.length} ögenin tarihi kaynağın listesinde yazmıyor`);
    expect(notlar(z)).toContain("Hukuki dayanak değildir; istatistik verisidir.");
  });

  test("belgeye_istek_yok: rapor istenince yalnız liste sayfası okunur, künye ve bağlantı döner", async () => {
    const d = kaynagi();
    const [oge] = (await listele(kaynak, SAYFA)).ogeler;
    const z = await d.sor({ kimlik: oge!.kimlik });
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [oge] });
    expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
    // Neden kapalı olduğu listede de yazar.
    for (const y of [z, await d.sor()]) expect(notlar(y)).toMatch(new RegExp(`${kaynak}: raporun metni verilmez: .*görevli\\p{L}* ad.*Resmî bağlantıdan açın`, "u"));
    await d.sor({ kimlik: oge!.kimlik, sorgu: "gelen dosya sayısı" });
    expect(new Set(d.istekler())).toEqual(new Set([`GET ${adres}`]));
    const { istemci, ag } = istemcisi(kaynak, () => new Response("yok", { status: 404 }));
    await expect(adaptorBul(kaynak)!.islemler["getir"]!(istemci, { kimlik: oge!.kimlik, adres: oge!.resmi_link })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
    expect(ag.cagri).toBe(0);
  });

  test("mahkemenin adı ve yılla sorulan rapor bulunur", async () => {
    const yil = belgeler[1]![0];
    const z = await kaynagi().sor({ sorgu: `${mahkeme} ${yil} faaliyet raporu` });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: [], sonuclar: [{ baslik: expect.stringContaining(`${yil}`) }] });
  });

  test("dusen_satir_soylenir: bağlantısı bozulan rapor, yeri neresi olursa olsun sayılır ve adını komşusuna vermez", async () => {
    let dusen = 0;
    for (const i of belgeler.keys()) {
      for (const bozuk of ["#", "javascript:void(0)", "https://ornek.invalid/dosya/x"]) {
        const metin = sayfa(belgeler.map((b, j) => (i === j ? [b[0], bozuk] : b)));
        const s = await listele(kaynak, metin);
        const dustu = s.ogeler.length < basliklar.length; // Ankara bölge idarede gövdede de yazan rapor listede kalır: eksik yoktur
        dusen += dustu ? 1 : 0;
        expect([i, bozuk, s.okunamayan_satir, s.uyarilar]).toEqual([i, bozuk, dustu ? 1 : undefined, dustu ? ["ayristirma_kaymasi_olasi"] : []]);
        for (const o of s.ogeler) expect(o.baslik).toContain(` ${/20[0-9]{2}(?=-(?:yili|faaliyet))/.exec(o.resmi_link)![0]} `); // dosya adındaki yıl
        if (dustu) expect(notlar(await kaynagi(metin).sor())).toContain(`1'i okunamadı; resmî sayfaya bakın: ${adres}`);
      }
    }
    expect(dusen).toBe(3 * (kaynak === "ankara_bim" ? 2 : belgeler.length)); // yalnız menüde yazan iki rapor: 2020'nin menüdeki dosyası ve 2025
  });

  test("adi_degisen_rapor_uyarir: yılı sona yazılan ya da yılsız rapor sessizce düşmez", async () => {
    for (const ad of ["Faaliyet Raporu 2026", "Yıllık Rapor"]) {
      const yeni = `<p>${kaynak === "erzurum_bam" ? `${ad} için ${bag(belgeler[0]![1].replace(/20[0-9]{2}/, "2026"), "tıklayınız.")}` : bag(belgeler[0]![1].replace(/20[0-9]{2}/, "2026"), ad)}`;
      const s = await listele(kaynak, SAYFA.replace("<div class=icmetinalan>", `<div class=icmetinalan>${yeni}`));
      expect(s.ogeler.map((o) => o.baslik).sort(), ad).toEqual([...basliklar].sort());
      expect(s.uyarilar, ad).toEqual(["ayristirma_kaymasi_olasi"]);
    }
  });

  test("manifest: taslak, metin kapalı, kova Bakanlığın ortak kovası", () => {
    const m = (manifestler.kaynaklar as unknown as Record<string, Record<string, unknown>>)[kaynak]!;
    expect(m).toMatchObject({ kova: "adalet_gm", hiz: { istek: 1, saniye: 5, eszamanli: 1 }, robots: "izinli", ham_saklama: false, kanarya: { islem: "ara", govde: {} } });
    expect(ayari(kaynak)).toMatchObject({ metin: "yok", tip: "resmi_veri" });
    expect(adaptorBul(kaynak)!.kanaryaAlanlari!({})).toEqual(["baslik"]);
  });
});

test("ayni_yilin_iki_raporu: menüdeki ve gövdedeki 2020 raporu ayrı dosyadır, iki ögedir; iki yerde yazan öbür raporlar birer kez verilir", async () => {
  const sayfa = ankaraBim(MENU, GOVDE);
  const s = await listele("ankara_bim", sayfa);
  expect([s.ogeler.length, s.uyarilar]).toEqual([7, []]);
  const yirmi = s.ogeler.filter((o) => o.baslik.includes("2020"));
  expect(yirmi).toHaveLength(2);
  expect(yirmi[0]!.kimlik).not.toBe(yirmi[1]!.kimlik);
  const d = arac("ankara_bim", () => sayfa);
  const z = await d.sor({ sorgu: "2020" });
  expect(z).toMatchObject({ toplam: 2, uyari: [] });
  expect(kimlikler(z)).toEqual(yirmi.map((o) => o.kimlik));
});

test("Ankara bölge idarede yalnız gövdede yazan 2020 dosyası ve menüye bozuk eklenen yeni rapor da sayılır", async () => {
  const KAYMA = { okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] };
  const govde = await listele("ankara_bim", ankaraBim(MENU, GOVDE.map(([y, h]) => [y, y === 2020 ? "#" : h])));
  expect(govde).toMatchObject({ toplam: 6, ...KAYMA });
  for (const [href, beklenen] of [[pdf("2026-faaliyet-raporu-a"), { toplam: 8, uyarilar: [] }], [`${RAYP}/2026-faaliyet-raporu-a.docx`, { toplam: 7, ...KAYMA }]] as const)
    expect(await listele("ankara_bim", ankaraBim([...MENU, [2026, href]], GOVDE)), href).toMatchObject(beklenen);
});

// Sayfayı hazırlayan düzenleyici sözlerin arasına `&nbsp;`, iki boşluk ya da satır sonu koyabilir: satır yine okunur, sayaç da saymalıdır.
test.each([
  ["ankara_bam", (href: string, ad: string) => ankaraBam([[2025, pdf("2025-faaliyet-raporu-a")], [2024, pdf("2024-faaliyet-raporu-a")]]).replace("</table>", `<tr><td><p>${bag(href, ad)}</table>`), 2],
  ["adana_bam", (href: string, ad: string) => adanaBam([[2025, ALT_SAYFA(2025)], [2024, ALT_SAYFA(2024)]]).replace("</table>", `<tr><td><p>${bag(href, ad)}</table>`), 2],
  ["ankara_bim", (href: string, ad: string) => ankaraBim(MENU, GOVDE).replace("</ul></div><div class=paylaslist>", `<li>${bag(href, ad)}</ul></div><div class=paylaslist>`), 7],
] as const)("%s: adında bölünmez boşluk olan sağlam satır alarm vermez, bağlantısı bozuksa sessizce düşmez", async (kaynak, sayfa, eskiler) => {
  for (const bosluk of ["&nbsp;", "&amp;nbsp;", "&#160;", "\u00a0", " &nbsp;", "  ", "\n"])
    for (const ad of [`2026 Yılı${bosluk}Faaliyet Raporu`, `2026${bosluk}Yılı${bosluk}Faaliyet${bosluk}Raporu`]) {
      const saglam = await listele(kaynak, sayfa(kaynak === "adana_bam" ? ALT_SAYFA(2026) : pdf("2026-faaliyet-raporu-a"), ad));
      expect([ad, saglam.ogeler.length, saglam.uyarilar, saglam.okunamayan_satir]).toEqual([ad, eskiler + 1, [], undefined]);
      const bozuk = await listele(kaynak, sayfa("#", ad));
      expect([ad, bozuk.ogeler.length, bozuk.uyarilar, bozuk.okunamayan_satir]).toEqual([ad, eskiler, ["ayristirma_kaymasi_olasi"], 1]);
    }
});

test("tiklayiniz_baslik_olmaz: Erzurum'da bağlantının metni rapor adı değildir, yazımı değişse de", async () => {
  const sayfa = erzurumBam([[2020, pdf("a-2020")], [2019, pdf("b-2019")]]).replace("2019&nbsp;yılı faaliyet raporunu", "2019&nbsp;yılına ait Faalİyet Raporu'nu");
  expect((await listele("erzurum_bam", sayfa)).ogeler.map((o) => o.baslik)).toEqual(["Erzurum Bölge Adliye Mahkemesi 2020 yılı faaliyet raporu", "Erzurum Bölge Adliye Mahkemesi 2019 yılına ait Faalİyet Raporu"]);
});

test("gunun_yili_rapor_yili_olmaz: Erzurum'da rapor adından sonra yazan günün yılı adı değiştirmez", async () => {
  const sayfa = erzurumBam([[2020, pdf("a-2020")], [2019, pdf("b-2019")]]).replace("2019&nbsp;yılı faaliyet raporunu", "2019&nbsp;yılı faaliyet raporunu (02.07.2021 günü güncellenen faaliyet raporu)");
  expect((await listele("erzurum_bam", sayfa)).ogeler.map((o) => o.baslik)).toEqual([2020, 2019].map((y) => `Erzurum Bölge Adliye Mahkemesi ${y} yılı faaliyet raporu`));
});
