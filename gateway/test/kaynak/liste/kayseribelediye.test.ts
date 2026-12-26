// Kayseri Büyükşehir Belediyesi yönetmelikleri: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Satırın yapısı (ad ve «Dosyayı İndir» ayrı kutuda, göreli adres) 25 Aralık 2026'da kaydedilen sayfanınkidir; içerik uydurmadır.

import { getDocumentProxy, getMeta } from "unpdf";
import { expect, test } from "vitest";

import { adaptorBul } from "../../../src/kaynak/kayit";
import { pdfKur, type Sayfa } from "../pdf-kur";
import { bayt, istemciYap } from "../yardimci";
import { arac, ayari, BELEDIYE_NOTU, kimlikler, listele, metniAc, metniKapali, notlar, sayac, sayacOgeyeEsit } from "./duzen";

const KURUM = "kayseribelediye";
metniKapali(KURUM);
const LISTE = "https://kayseri.bel.tr/yonetmelikler";
const DOSYA = "https://kayseri.bel.tr/uploads/yonetmelikler/";

const satir = (ad: string, href: string): string =>
  `<tr><td><div class="table-column column-name"><b>${ad}</b></div><div class="table-column column-action"><a class="link-file file-pdf" href="${href}" target="_blank">Dosyayı İndir</a></div></td></tr>`;
const dosya = (ad: string, no: string): string => satir(ad, `uploads/yonetmelikler/${no}.pdf`);
const sayfa = (...satirlar: string[]): string =>
  `<!DOCTYPE html><html><body><ul class="menu"><li><a href="/yonetmelikler">Yönetmelikler</a></li><li><a href="/uploads/pdf/ornek-irap.pdf" target="_blank">ÖRNEK PLAN</a></li></ul>
  <div class="page-header-text-size"><a class="text-column small-text" href="#">-</a><div class="text-column" aria-hidden="true">A</div><a class="text-column large-text" href="#">+</a></div>
  <div class="container"><table class="table primary-table file-list-table"><tbody>${satirlar.join("")}</tbody></table></div><div class="footer-copy"><span>2026 Örnek</span></div></body></html>`;
const UC = [
  dosya("&Ouml;rnek Belediyesi İmar Y&ouml;netmeliği (Resmi Gazete Tarihi: 5 Mayıs 2022 - Sayı: 31826)", "5-mayis-2022-imar-yonetmeligi"),
  dosya("Fen İşleri Daire Başkanlığı &Ccedil;alışma Y&ouml;netmeliği", "fen-yonetmelik2025"),
  dosya("Büyükşehir Belediyesi Zabıta Yönetmeliği ", "zabita"),
];
const pdf = (...satirlar: string[]) => (): Response => bayt(pdfKur([{ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) }]));

test("ad_satirdan_okunur: bağlantı «Dosyayı İndir» derken başlık yönetmeliğin adıdır, sayfa başı ilk başlığa karışmaz", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...UC), 3);
  expect(s.ogeler.map((o) => o.baslik)).toEqual(["Örnek Belediyesi İmar Yönetmeliği (Resmi Gazete Tarihi: 5 Mayıs 2022 - Sayı: 31826)", "Fen İşleri Daire Başkanlığı Çalışma Yönetmeliği", "Büyükşehir Belediyesi Zabıta Yönetmeliği"]);
  expect(s.ogeler[2]).toMatchObject({ tip: "kurum_belgesi", kurum: "Kayseri Büyükşehir Belediyesi", tur: "KAYSERI_BELEDIYE_YONETMELIGI", sayi: null, tarih: null, metin_durumu: "verilmiyor", resmi_link: `${DOSYA}zabita.pdf` });
});

test("kimlik dosya adındandır: satırın yeri değişince değişmez, geri çözülür", async () => {
  const s = await listele(KURUM, sayfa(...UC));
  expect(s.ogeler[2]!.kimlik).toMatch(/^kayseribelediye:bzabita-[a-z0-9]{8}$/);
  const ters = await listele(KURUM, sayfa(...[...UC].reverse()));
  expect(ters.ogeler.map((o) => [o.kimlik, o.baslik]).reverse()).toEqual(s.ogeler.map((o) => [o.kimlik, o.baslik]));
  const d = arac(KURUM, sayfa(...UC));
  for (const o of s.ogeler) for (const kimlik of [o.kimlik, o.tr_uri!]) for (const z of [await d.getir(kimlik), await d.ara({ sorgu: kimlik })]) expect([z.durum, kimlikler(z)], kimlik).toEqual(["sonuc_var", [o.kimlik]]);
  expect(await d.getir("kayseribelediye:bzabita-00000000")).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
});

test("menudeki_pdf_yonetmelik_degil: menüdeki PDF öge de okunamayan satır da değildir", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...UC), 3);
  expect(JSON.stringify(s)).not.toMatch(/irap|ÖRNEK PLAN/);
});

test("baska_sitedeki_yonetmelik: mevzuat.gov.tr'ye giden satır okunamayan sayılmaz, komşusunun adını bozmaz; not söyler", async () => {
  const dis = satir("Örnek Sığınak Yönetmeliği", "https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=1&amp;MevzuatTur=21");
  for (const yer of [0, 1, 3]) {
    const satirlar = [...UC];
    satirlar.splice(yer, 0, dis);
    const s = await sayacOgeyeEsit(KURUM, sayfa(...satirlar), 3);
    expect(s.ogeler.map((o) => o.baslik)).toEqual((await listele(KURUM, sayfa(...UC))).ogeler.map((o) => o.baslik));
  }
  const uzun = Array.from({ length: 9 }, (_, i) => dosya(`Örnek ${i} Çalışma Yönetmeliği`, `ornek-${i}`));
  const z = await arac(KURUM, sayfa(...UC, ...uzun, dis)).ara({ sorgu: "sığınak" });
  expect(z).toMatchObject({ durum: "sonuc_yok", sonuclar: [] });
  expect(notlar(z)).toMatch(/mevzuat\.gov\.tr'ye giden satırlar \(ör\. Sığınak Yönetmeliği\) için mevzuat_ara/);
});

test("dusen_satir_soylenir: bağlantısı bozulan satır sayılır, adı komşusuna geçmez", async () => {
  for (const href of ["#", "/ornek-sayfa", "https://baska.example/zabita.pdf"]) {
    for (const yer of [0, 1, 2]) {
      const satirlar = [...UC];
      satirlar.splice(yer, 1, satir("Bozuk Satırın Yönetmeliği", href));
      expect(sayac(KURUM, sayfa(...satirlar))).toBe(3);
      const s = await listele(KURUM, sayfa(...satirlar));
      expect(s, `${href} ${yer}`).toMatchObject({ toplam: 2, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
      expect(JSON.stringify(s.ogeler)).not.toContain("Bozuk");
    }
  }
  // Bağlantının sözü değişen satır da sessiz düşmez.
  expect(await listele(KURUM, sayfa(UC[0]!, UC[1]!, UC[2]!.replace("Dosyayı İndir", "Görüntüle")))).toMatchObject({ toplam: 2, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
  const d = arac(KURUM, sayfa(UC[0]!, UC[1]!, satir("Büyükşehir Belediyesi Zabıta Yönetmeliği", "#")));
  expect(notlar(await d.ara())).toContain(`listede 3 satır var, 1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
  expect(await d.ara({ sorgu: "zabıta" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
});

test("belediyenin adı ve belgenin türü başlıkta aranmaz", async () => {
  const d = arac(KURUM, sayfa(...UC));
  const imar = (await listele(KURUM, sayfa(...UC))).ogeler[0]!.kimlik;
  for (const sorgu of ["imar yönetmeliği", "Kayseri imar yönetmeliği", "KAYSERİ BÜYÜKŞEHİR BELEDİYESİ İMAR YÖNETMELİĞİ", "Kayseri Büyükşehir Belediyesinin imar yönetmelikleri"]) expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual([imar]);
  expect((await d.ara({ sorgu: "Kayseri belediyesi yönetmelikleri" })).sonuclar).toHaveLength(3);
});

test("yururluk_belediyeden: söz her yanıttadır, merkezî yönetmelik kopyası uyarısı da; belge yoluna istek gitmez", async () => {
  const d = arac(KURUM, sayfa(...UC));
  const { ogeler } = await listele(KURUM, sayfa(...UC));
  for (const z of [await d.ara(), await d.ara({ sorgu: "imar" }), await d.ara({ sorgu: "olmayan konu" }), await d.getir(ogeler[1]!.kimlik), await arac(KURUM, "<html></html>").ara()]) {
    expect(notlar(z)).toContain(BELEDIYE_NOTU);
    expect(notlar(z)).toMatch(/Merkezî yönetmeliklerin kopyaları eski olabilir: güncel metin .* için mevzuat_ara/);
  }
  expect(new Set(d.istekler())).toEqual(new Set([LISTE]));
  const { istemci, ag } = istemciYap(KURUM, () => new Response("yok", { status: 404 }));
  await expect(adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres: `${DOSYA}zabita.pdf` })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
  expect(ag.cagri).toBe(0);
});

test("merkezi_kopya_isaretlenir: adında kanun ya da merkezî kurum geçen belge kimliğiyle söylenir, belediyenin kendi yönetmeliği söylenmez", async () => {
  const [gecekondu, memur, kendi] = [dosya("Gecekondu Kanunu Uygulama Yönetmeliği", "gecekondu"), dosya("DEVLET MEMURLARINA GİYECEK YARDIMI YÖNETMELİĞİ", "giyecek"), dosya("Kayseri Büyükşehir Belediyesi Kamu Kurumları Servis Yönetmeliği", "servis")];
  expect(notlar(await arac(KURUM, sayfa(dosya("Kanuni Sultan Süleyman Parkı Kullanım Yönetmeliği", "park"))).ara())).not.toContain("merkezî mevzuatın kopyası olabilir");
  const SOZ = "merkezî mevzuatın kopyası olabilir";
  const { ogeler } = await listele(KURUM, sayfa(gecekondu, memur, kendi));
  const [g, m, k] = ogeler.map((o) => o.kimlik) as [string, string, string];
  const d = arac(KURUM, sayfa(gecekondu, memur, kendi));
  expect(notlar(await d.ara())).toContain(`${g}, ${m}: adına göre ${SOZ}; güncel metin için mevzuat_ara`);
  expect(notlar(await d.getir(g))).toContain(`${g}: adına göre ${SOZ}`);
  for (const z of [await d.ara({ sorgu: "servis" }), await d.getir(k), await arac(KURUM, sayfa(...UC)).ara()]) expect(notlar(z)).not.toContain(SOZ);
  // Çok belgede hepsi sayılmaz.
  const cok = Array.from({ length: 5 }, (_, i) => dosya(`Örnek ${i} Kanunu Uygulama Yönetmeliği`, `kanun-${i}`));
  expect(notlar(await arac(KURUM, sayfa(...cok)).ara())).toMatch(/^(?:kayseribelediye:bkanun-\d-\w+, ){3}… \(5\): adına göre/m);
});

test("metin açıkken taranmış belge: yalnız künye ve bağlantı gelir, nedeni söylenir", async () => {
  metniAc(KURUM);
  const { kimlik } = (await listele(KURUM, sayfa(...UC))).ogeler[2]!;
  const taranmis = pdfKur([{ resimler: [["Tarama", 0, 0, 595, 842]] }, { resimler: [["Tarama", 0, 0, 595, 842]] }], { Tarama: { en: 2480, boy: 3508 } });
  const d = arac(KURUM, sayfa(...UC), () => bayt(taranmis));
  const z = await d.getir(kimlik);
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik, metin_durumu: "okunamadi", resmi_link: `${DOSYA}zabita.pdf` }] });
  expect(notlar(z)).toContain("metni okunamadı: yazısı resimde kalmış olabilir; resmî bağlantıdan açın");
  expect(notlar(z)).toContain("Taranmış belgede yalnız künye ve bağlantı gelir");
});

test("PDF özelliklerindeki yazar hiçbir yerden okunmaz: ne metinde, ne künyede, ne notta, ne önbellekte", async () => {
  metniAc(KURUM);
  const { kimlik, baslik } = (await listele(KURUM, sayfa(...UC))).ogeler[2]!;
  const ozellikli = (...sayfalar: Sayfa[]): Uint8Array =>
    new TextEncoder().encode(new TextDecoder().decode(pdfKur(sayfalar, { Tarama: { en: 2480, boy: 3508 } })).replace("/Root 1 0 R", "/Root 1 0 R /Info << /Author (Ornek YAZAR) /Creator (Ornek YAZAR) /Title (Ornek YAZAR) /Subject (Ornek YAZAR) /Keywords (Ornek YAZAR) >>"));
  const metinli = ozellikli({ metin: [[50, 780, "MADDE 1- Örnek hüküm"]] });
  expect((await getMeta(await getDocumentProxy(new Uint8Array(metinli)))).info).toMatchObject({ Author: "Ornek YAZAR", Title: "Ornek YAZAR" }); // özellik gerçekten okunabilir durumda
  for (const belge of [metinli, ozellikli({ resimler: [["Tarama", 0, 0, 595, 842]] })]) {
    const d = arac(KURUM, sayfa(...UC), () => bayt(belge));
    const yanitlar = [await d.getir(kimlik), await d.kararGetir(kimlik), await d.ara({ sorgu: kimlik }), await d.ara()];
    expect(d.istekler()).toContain(`${DOSYA}zabita.pdf`);
    for (const z of yanitlar) expect(JSON.stringify(z)).toContain(baslik);
    expect(JSON.stringify(yanitlar) + d.saklanan()).not.toMatch(/yazar/i);
  }
});

test("metin açılınca: belge verilir; «Hizmete Özel» yazanın metni verilmez, nedeni söylenir", async () => {
  metniAc(KURUM);
  const { ogeler } = await listele(KURUM, sayfa(...UC));
  const d = arac(KURUM, sayfa(...UC), pdf("ÖRNEK ZABITA YÖNETMELİĞİ", "MADDE 1- Örnek hüküm, ornek@ornek.test"));
  const z = await d.getir(ogeler[2]!.kimlik);
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik: ogeler[2]!.kimlik, metin_durumu: "acilabilir" } }] });
  expect(z.belgeler[0]!.metin).toContain("MADDE 1- Örnek hüküm, [EPOSTA]");
  expect(notlar(z)).toContain(BELEDIYE_NOTU);
  expect(d.istekler()).toEqual([LISTE, `${DOSYA}zabita.pdf`]);

  const damgali = await arac(KURUM, sayfa(...UC), pdf("ÖRNEK YÖNETMELİK", "Hizmete Özel", "MADDE 1- Örnek hüküm")).getir(ogeler[2]!.kimlik);
  expect(damgali).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ metin_durumu: "okunamadi" }] });
  expect(JSON.stringify(damgali)).not.toContain("Örnek hüküm");
  expect(notlar(damgali)).toContain("belgede «Hizmete Özel» ya da benzeri bir gizlilik sözü yazıyor");
});

test("baska_belgenin_baglantisi: iki satır aynı belgeye giderse uyarı düşer, belge iki adı da taşır, hiçbirine «yok» denmez", async () => {
  const [imar, fen, zabita] = UC as [string, string, string];
  const fenBaglantisiyla = zabita.replace("zabita.pdf", "fen-yonetmelik2025.pdf"); // Zabıta satırına Fen'in bağlantısı yapıştırılmış
  const zabitaBaglantisiyla = fen.replace("fen-yonetmelik2025.pdf", "zabita.pdf"); // tersi: ilk satırınki yanlış
  const [FEN_ADI, ZABITA_ADI] = ["Fen İşleri Daire Başkanlığı Çalışma Yönetmeliği", "Büyükşehir Belediyesi Zabıta Yönetmeliği"];
  for (const [satirlar, dosyaAdi] of [
    [[imar, fen, fenBaglantisiyla], "fen-yonetmelik2025"],
    [[imar, zabitaBaglantisiyla, zabita], "zabita"],
  ] as const) {
    expect(sayac(KURUM, sayfa(...satirlar))).toBe(3);
    const s = await listele(KURUM, sayfa(...satirlar));
    expect(s, dosyaAdi).toMatchObject({ toplam: 2, okunamayan_satir: 1 });
    expect([...s.uyarilar].sort(), dosyaAdi).toEqual(["ayristirma_kaymasi_olasi", "eslesme_belirsiz"]);
    expect(s.ogeler[1]).toMatchObject({ baslik: `${FEN_ADI} (aynı bağlantıda: ${ZABITA_ADI})`, resmi_link: `${DOSYA}${dosyaAdi}.pdf` });

    const uzun = Array.from({ length: 9 }, (_, i) => dosya(`Örnek ${i} Çalışma Yönetmeliği`, `ornek-${i}`));
    const d = arac(KURUM, sayfa(...satirlar, ...uzun));
    for (const sorgu of ["fen işleri", "zabıta"]) {
      const z = await d.ara({ sorgu });
      expect(z, sorgu).toMatchObject({ durum: "sonuc_var", sonuclar: [{ kimlik: s.ogeler[1]!.kimlik }], agent_action_hint: "proceed_with_caveat" });
      expect(notlar(z)).toContain(`listede 12 satır var, 1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
      expect(z.uyari, sorgu).toContain("eslesme_belirsiz");
    }
    expect((await d.ara({ sorgu: "örnek 3" })).uyari).not.toContain("eslesme_belirsiz"); // gösterilen belgenin adı tektir
    expect(await d.ara({ sorgu: "sığınak" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    metniAc(KURUM);
    const metinli = arac(KURUM, sayfa(...satirlar, ...uzun), pdf("ÖRNEK YÖNETMELİK", "MADDE 1- Örnek hüküm"));
    const { kimlik, tr_uri } = s.ogeler[1]!;
    for (const z of [await d.getir(kimlik), await metinli.getir(kimlik), await metinli.getir(tr_uri!), await metinli.kararGetir(kimlik)]) {
      expect(JSON.stringify(z)).toContain(`aynı bağlantıda: ${ZABITA_ADI}`);
      expect([z.durum, z.uyari.includes("eslesme_belirsiz"), z.agent_action_hint]).toEqual(["sonuc_var", true, "proceed_with_caveat"]);
      expect(notlar(z)).toContain("listede bu bağlantıyı iki ayrı ad taşıyor; hangisinin olduğuna belgeden bakın");
    }
    const tekAdli = await metinli.getir(s.ogeler[0]!.kimlik);
    expect([tekAdli.belgeler.length, tekAdli.uyari]).toEqual([1, []]);
    ayari(KURUM).metin = "yok";
  }
});

test("aynı adla ikinci kez yazılan satır yinelenendir: uyarı düşmez, adın boşluğu ve harf boyu sayılmaz", async () => {
  for (const ikinci of [UC[2]!, dosya("Büyükşehir  Belediyesi&nbsp;ZABITA Yönetmeliği", "zabita")]) {
    const s = await listele(KURUM, sayfa(...UC, ikinci));
    expect([s.toplam, s.uyarilar, s.okunamayan_satir, s.ogeler[2]!.baslik]).toEqual([3, [], undefined, "Büyükşehir Belediyesi Zabıta Yönetmeliği"]);
  }
});
