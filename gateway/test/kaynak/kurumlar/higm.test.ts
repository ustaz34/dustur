// Hukuk İşleri genelgeleri uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Satırın öğe yapısı 24 Aralık 2026'da kaydedilen sayfanınkidir; içerik ve belgeler uydurmadır.
// Kimlik denetiminin kuralları `cigm.test.ts`tedir.

import { expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu, Belge, KurumBelgesi } from "../../../src/tipler";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("higm", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("higm", yanit);
  return { sonuc: adaptorBul("higm")!.islemler[islem]!(istemci, govde), ag };
}
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
};

const satir = (dosya: string, ad: string): string =>
  `<div class="document"><div class="document-baslik"><i class="far fa-file-archive"></i><a href="/Resimler/SayfaDokuman/${dosya}"> ${ad}</a></div></div>\n`;
const SAYFA = html(
  `<!DOCTYPE html><html><body><a href="/Home/SayfaDetay/ornek01012026">Mevzuat</a><div class="panel-default">${[
    satir("1901201911000101.pdf", "Tebligat &#304;&#351;lemleri &#214;rnek Konusu"),
    satir("19012019110002-1.pdf", "&#214;rnek Defterler"),
    satir("19012019110003&#214;rnek konu Genelgesi.pdf", "&#214;rnek Ba&#351;vuru Usul&#252; 109 Nolu Genelgesi"),
    satir("19012019110004.pdf", "Örnek Kayıtlar 2025/1 Nolu Bakanlık Genelgesi"),
    satir("19012019110005.pdf", "ÖRNEK İŞLEMLERİNE İLİŞKİN 110 NOLU GENELGESİ"),
  ].join("")}</div></body></html>`,
);
const pdf = (...satirlar: string[]): Response => bayt(pdfKur([{ metin: satirlar.map((t, i) => [50, 780 - 14 * i, t] as const) }]));

test("higm_numarasiz: numarası yazmayan satırın kimliği adresinden, yazanınki numarasından", async () => {
  const s = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  expect(s.ogeler).toMatchObject([
    { tip: "kurum_belgesi", tur: "HIGM_GENELGESI", kimlik: "higm:b1901201911000101", sayi: null, tarih: null, baslik: "Tebligat İşlemleri Örnek Konusu", tr_uri: "tr://kurul/higm/b1901201911000101" },
    { kimlik: "higm:b19012019110002", sayi: null, tarih: null },
    { kimlik: "higm:109", sayi: "109", tarih: null, tr_uri: "tr://kurul/higm/109" },
    { kimlik: "higm:2025-1", sayi: "2025/1", tarih: null },
    { kimlik: "higm:110", sayi: "110", baslik: "ÖRNEK İŞLEMLERİNE İLİŞKİN 110 NOLU GENELGESİ" },
  ]);
  expect([s.ogeler.length, s.uyarilar]).toEqual([5, []]);
});

test("kişi listesi olabilecek satır girmez; öbürleri kalır, uyarı düşmez", async () => {
  const yukleme = (i: number): string => `190120191200${String(i).padStart(2, "0")}`;
  const oku = async (menu: string, ...adlar: string[]): Promise<Liste> =>
    (await cagir("ara", html(`<html><body><ul>${menu}</ul><h4>Genelge</h4><p>Hukuk İşleri Genel Müdürlüğü Örnek</p>${adlar.map((ad, i) => satir(`${yukleme(i)}.pdf`, ad)).join("")}</body></html>`)).sonuc) as Liste;
  const DISLANAN = ["Örnek Uzman Listesi", "ÖRNEK UZMAN LİSTESİ", "Örnek Sicil Kayıtları", "ÖRNEK SİCİL KAYITLARI", "Örnek Kararnamesi", "ÖRNEK KARARNAMESİ", "Örnek Atamaları", "ATAMA SONUÇLARI", "Ataması Yapılan Adaylar", "Göreve Atanan Adaylar"];
  // Adı «genelge» diye biten belge, konusu liste ya da sicil olsa da genelgedir.
  const KALAN = ["Örnek Defterler", "Örnek Listelerin Hazırlanması Hakkında Genelge", "ÖRNEK SİCİL İŞLEMLERİ GENELGESİ"];
  const s = await oku("", KALAN[0]!, ...DISLANAN, ...KALAN.slice(1));
  expect(s.ogeler.map((o) => o.baslik)).toEqual(KALAN);
  expect([s.toplam, s.uyarilar]).toEqual([3, []]);
  // Dışlanan belge genelge olabilir: girmez, ama sessizce de düşmez.
  for (const ad of ["2027/1 Nolu Genelge - Adli Sicil İşlemleri", "109 Nolu Genelge Eki Örnek Listesi", "ÖRNEK LİSTELERİN HAZIRLANMASI GENELGESİ (GÜNCEL)"]) {
    const g = await oku("", "Örnek Defterler", ad);
    expect([g.ogeler.map((o) => o.baslik), g.uyarilar], ad).toEqual([["Örnek Defterler"], ["ayristirma_kaymasi_olasi"]]);
  }
  // İlk belgenin önünde sayfanın menüsü durur: oradaki «liste» ilk belgeyi düşürmez.
  expect((await oku("<li><a href='/x'>Sicil Listeleri</a></li><li><a href='/y'>Atama</a></li>", "Örnek Defterler ve Örnek Kayıtların Tutulması")).ogeler).toHaveLength(1);
});

test("bağlantısı kalıba uymayan genelge söylenir ve sayılır; alınmayan kişi listesi eksik sayılmaz", async () => {
  const oku = async (...satirlar: string[]): Promise<Liste> => (await cagir("ara", html(`<html><body>${satirlar.join("")}</body></html>`)).sonuc) as Liste;
  const BIRI = satir("19012019110001.pdf", "Örnek Defterler");
  const KISILER = satir("19012019110009.pdf", "Örnek Uzman Listesi");
  for (const bozuk of [satir("19012027110002.docx", "2027/1 Nolu Genelge"), satir("19012027110002.docx", "Örnek Yeni Konu"), satir("", "Örnek Yeni Konu").replace("/Resimler/SayfaDokuman/", "/Dokumanlar/a.pdf"), satir("", "Örnek Yeni Konu").replace("/Resimler/SayfaDokuman/", "/Home/Belge/12")]) {
    const s = await oku(BIRI, KISILER, bozuk);
    expect([s.ogeler.map((o) => o.baslik), s.uyarilar, s.okunamayan_satir], bozuk).toEqual([["Örnek Defterler"], ["ayristirma_kaymasi_olasi"], 1]);
  }
  const saglam = await oku(KISILER, BIRI, KISILER, BIRI);
  expect([saglam.ogeler.length, saglam.uyarilar, saglam.okunamayan_satir]).toEqual([1, [], undefined]);
});

test("grup başlığı, boş kutu ve listenin dışındaki belge okunamayan satır sayılmaz", async () => {
  const oku = async (...parcalar: string[]): Promise<Liste> => (await cagir("ara", html(`<html><body>${parcalar.join("")}</body></html>`)).sonuc) as Liste;
  const BIRI = satir("19012019110001.pdf", "Örnek Defterler");
  const BASLIK = '<div class="document-baslik">Örnek Genelgeler</div>\n<div class="document"><div class="document-baslik"></div></div>\n';
  const DISARIDA = '<ul><li><a href="/Resimler/Dokuman/01012026.pdf">Örnek Kılavuz</a></li></ul>';
  for (const parcalar of [[BASLIK, BIRI], [BIRI, BASLIK], [DISARIDA, BIRI], [BIRI, DISARIDA]]) {
    const s = await oku(...parcalar);
    expect([s.ogeler.length, s.uyarilar, s.okunamayan_satir], parcalar.join("")).toEqual([1, [], undefined]);
  }
  const bozuk = await oku(DISARIDA, BASLIK, BIRI, satir("19012027110002.docx", "Örnek Yeni Konu"));
  expect([bozuk.ogeler.length, bozuk.uyarilar, bozuk.okunamayan_satir]).toEqual([1, ["ayristirma_kaymasi_olasi"], 1]);
});

test("numarası bilinen genelge denetlenir, numarasız olan olduğu gibi verilir", async () => {
  const { ogeler } = (await cagir("ara", SAYFA.clone()).sonuc) as Liste;
  const [numarasiz, , numarali] = ogeler.map((o) => o.resmi_link!);
  const belge = (): Response => pdf("GENELGE", "No: 19", "Örnek metin");
  const b = (await cagir("getir", belge(), { adres: numarasiz }).sonuc) as Belge;
  expect(b.metin).toContain("Örnek metin");
  expect(b.uyarilar).toEqual([]); // istenen numara yok: doğrulanamayan bir şey de yok
  expect(((await cagir("getir", pdf("GENELGE", "Örnek metin"), { adres: numarali, sayi: "109" }).sonuc) as Belge).uyarilar).toEqual(["kimlik_dogrulanamadi"]);
  expect(await hata(cagir("getir", belge(), { adres: numarali, sayi: "109" }).sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
});

test("taranmis_genelge_kunyeyle_doner: metin katmanı olmayan belgede hata yazının resimde kaldığını söyler", async () => {
  const taranmis = bayt(pdfKur([{ resimler: [["Tarama", 0, 0, 595, 842]] }], { Tarama: { en: 1654, boy: 2339 } }));
  const { sonuc, ag } = cagir("getir", taranmis, { adres: "https://higm.adalet.gov.tr/Resimler/SayfaDokuman/1901201911000101.pdf" });
  expect(await hata(sonuc)).toEqual(["pdf_donusturulemedi", "metin_resimde_olabilir"]);
  expect(ag.cagri).toBe(1);
});
