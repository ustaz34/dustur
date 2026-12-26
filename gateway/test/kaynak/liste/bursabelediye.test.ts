// Bursa Büyükşehir Belediyesi yönetmelikleri: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Kartın yapısı (birim başlığı, ad, belge kodu ve tarih) 25 Aralık 2026'da kaydedilen sayfanınkidir; içerik uydurmadır.

import { expect, test } from "vitest";

import { gizlilikDamgali } from "../../../src/kaynak/gizlilik";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { docxYap } from "../../yardimci/docx-yap";
import { pdfKur } from "../pdf-kur";
import { bayt, istemciYap } from "../yardimci";
import { arac, ayari, BELEDIYE_NOTU, kimlikler, listele, metniAc, metniKapali, notlar, sayac, sayacOgeyeEsit } from "./duzen";

const KURUM = "bursabelediye";
const YAYIMLANAN = ayari(KURUM).metin;
const DAMGASI_GORULEMEZ = "gizlilik damgası denetlenemedi, metni verilmedi; resmî bağlantıdan açın";
metniKapali(KURUM);
const LISTE = "https://www.bursa.bel.tr/yonetmelikler";
const DOSYA = `${LISTE}/dosya/`;

const kart = (kod: string, ad: string, { tarih = "10.12.2025", href = `/yonetmelikler/dosya/${encodeURIComponent(kod)}` } = {}): string =>
  `<section class="hiz-kart yonetmelik-birim" data-hizmet-grup><header><span><h2><a href="/idari/ornek-birim">Örnek Birimi</a></h2><small>1 belge</small></span></header><ul>
    <li data-hizmet-oge data-hizmet-ek="Örnek Birimi">
      <a target="_blank" rel="noopener" href="${href}"><i class="fas fa-file-pdf" aria-hidden="true"></i> <span> <strong>${ad}</strong> <small>${kod} · ${tarih}</small> </span> <i class="fas fa-download" aria-hidden="true"></i></a>
    </li></ul></section>`;
const sayfa = (...kartlar: string[]): string =>
  `<!DOCTYPE html><html><body><nav><a href="/yonetmelikler">Yönetmelikler</a><a href="/uploads/ornek.pdf">Örnek Plan</a></nav><h1>Yönetmelikler</h1><p>4 belge</p>${kartlar.join("")}<div class="container alt-bilgi-alt"><span>&copy; 2026 Örnek</span></div></body></html>`;
const DORT = [
  kart("A002.Y.001", "1. Örnek Müşavirlik  Görev, Yetki ve Sorumluluk Yönetmeliği", { tarih: "11.03.2010" }),
  kart("İ00.Y.001", "Örnek İmar Yönetmeliği"),
  kart("ÖZ00.Y.001", "ÖRNEK ÖZEL KALEM YÖNETMELİĞİ", { tarih: "04.07.2025" }),
  kart("K050.Y.001", "Örnek Zabıta Yönetmeliği", { tarih: "04.12.2025" }),
];
const pdf = (...satirlar: string[]) => (): Response => bayt(pdfKur([{ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) }]));

test("ad_satirdan_okunur: başlık yönetmeliğin adıdır, kod ve tarih kendi alanındadır", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...DORT), 4);
  expect(s.ogeler[0]).toMatchObject({
    tip: "kurum_belgesi",
    kurum: "Bursa Büyükşehir Belediyesi",
    tur: "BURSA_BELEDIYE_YONETMELIGI",
    kimlik: "bursabelediye:A002.Y.001",
    sayi: "A002.Y.001",
    tarih: "2010-03-11",
    baslik: "1. Örnek Müşavirlik Görev, Yetki ve Sorumluluk Yönetmeliği",
    metin_durumu: "verilmiyor",
    resmi_link: `${DOSYA}A002.Y.001`,
    tr_uri: "tr://kurul/bursabelediye/a002-y-001",
  });
  expect(s.ogeler.map((o) => o.baslik).slice(1)).toEqual(["Örnek İmar Yönetmeliği", "ÖRNEK ÖZEL KALEM YÖNETMELİĞİ", "Örnek Zabıta Yönetmeliği"]);
});

test("turkce_harfli_belge_kodu: İ ve Ö ile başlayan kod da numaradır; küçük harfle ve sözle yazılınca aynı belge bulunur", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...DORT), 4);
  expect(s.ogeler.map((o) => [o.kimlik, o.sayi])).toEqual(["A002.Y.001", "İ00.Y.001", "ÖZ00.Y.001", "K050.Y.001"].map((kod) => [`bursabelediye:${kod}`, kod]));
  const d = arac(KURUM, sayfa(...DORT));
  for (const [sorgu, kod] of [
    ["İ00.Y.001", "İ00.Y.001"],
    ["i00.y.001", "İ00.Y.001"],
    ["I\u030700.Y.001", "İ00.Y.001"],
    ["bursabelediye:İ00.Y.001", "İ00.Y.001"],
    ["öz00.y.001", "ÖZ00.Y.001"],
    ["Bursa Büyükşehir Belediyesi'nin a002.y.001 kodlu yönetmeliği", "A002.Y.001"],
    ["A002.Y.001 örnek müşavirlik yönetmeliği", "A002.Y.001"],
  ] as const) {
    for (const z of [await d.ara({ sorgu }), await d.getir(sorgu)]) expect([z.durum, kimlikler(z)], sorgu).toEqual(["sonuc_var", [`bursabelediye:${kod}`]]);
  }
});

test("tr:// adresi her belgede geri çözülür: adres kodun harflerini yazmaz", async () => {
  const d = arac(KURUM, sayfa(...DORT));
  const liste = await listele(KURUM, sayfa(...DORT));
  expect(liste.ogeler.map((o) => o.tr_uri)).toEqual(["a002-y-001", "i00-y-001", "oz00-y-001", "k050-y-001"].map((no) => `tr://kurul/bursabelediye/${no}`));
  for (const o of liste.ogeler) for (const z of [await d.getir(o.tr_uri!), await d.ara({ sorgu: o.tr_uri! })]) expect([z.durum, kimlikler(z)], o.kimlik).toEqual(["sonuc_var", [o.kimlik]]);
  // Olmayan adres: yok, başka belge açılmaz.
  expect(await d.getir("tr://kurul/bursabelediye/a009-y-001")).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [], belgeler: [] });
  // Adresi aynı iki kod (`İ`, `I`): hangisinin istendiği bilinmez, ikisi de söylenir.
  const ikili = await arac(KURUM, sayfa(...DORT, kart("I00.Y.001", "Örnek Isı Yönetmeliği"))).getir("tr://kurul/bursabelediye/i00-y-001");
  expect(ikili.uyari).toContain("eslesme_belirsiz");
  expect(notlar(ikili)).toContain(`${DOSYA}I00.Y.001`);
});

test("I00.Y.001 başka koddur: verilmez, adresi aynı olan İ00.Y.001 aday diye söylenir", async () => {
  const d = arac(KURUM, sayfa(...DORT));
  const z = await d.ara({ sorgu: "I00.Y.001" });
  expect(z.uyari).toContain("eslesme_belirsiz");
  expect(notlar(z)).toContain("I00.Y.001 numaralı yönetmelik listede yok; İ00.Y.001 var (bursabelediye:İ00.Y.001)");
  const g = await d.getir("I00.Y.001");
  expect([g.durum, g.sebep, g.sonuclar, g.belgeler]).toEqual(["kaynak_erisilemedi", "indeks_yok", [], []]);
  expect(notlar(g)).toContain("İ00.Y.001 var");
  // Benzeri olmayan kod listede yoktur.
  expect(await d.getir("Z00.Y.001")).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", sonuclar: [] });
  expect(await d.ara({ sorgu: "Z00.Y.001" })).toMatchObject({ durum: "sonuc_yok", sonuclar: [] });
  // İki kod birden yazılınca hangisinin istendiği bilinmez.
  await expect(d.getir("A002.Y.001 ve K050.Y.001")).rejects.toThrow();
});

test("belediyenin adı ve belgenin türü başlıkta aranmaz", async () => {
  const d = arac(KURUM, sayfa(...DORT));
  for (const sorgu of ["imar yönetmeliği", "Bursa imar yönetmeliği", "Bursa Büyükşehir Belediyesi'nin imar yönetmeliği", "BURSA BÜYÜKŞEHİR BELEDİYESİ İMAR YÖNETMELİĞİ"]) expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual(["bursabelediye:İ00.Y.001"]);
  const hepsi = await d.ara({ sorgu: "Bursa Büyükşehir Belediyesi yönetmelikleri" });
  expect(hepsi.sonuclar).toHaveLength(4);
  expect(notlar(hepsi)).toContain("sorguda yalnız belge türü yazıyor; listenin tamamı verildi");
  expect(kimlikler(await d.ara({ tarih_baslangic: "2025-11-01", tur: "yonetmelik" }))).toEqual(["bursabelediye:İ00.Y.001", "bursabelediye:K050.Y.001"]);
});

test("dusen_satir_soylenir: bağlantısı ya da kodu bozulan kart sayılır, kodu komşusuna geçmez", async () => {
  for (const bozuk of [kart("K050.Y.001", "Örnek Zabıta Yönetmeliği", { href: "#" }), kart("K050.Y.001", "Örnek Zabıta Yönetmeliği", { href: "/ornek-sayfa" }), kart("K050/1", "Örnek Zabıta Yönetmeliği", { href: "/yonetmelikler/dosya/K050.Y.001" })]) {
    for (const yer of [0, 2, 3]) {
      const kartlar = [...DORT.slice(0, 3)];
      kartlar.splice(yer, 0, bozuk);
      expect(sayac(KURUM, sayfa(...kartlar))).toBe(4);
      const s = await listele(KURUM, sayfa(...kartlar));
      expect(s).toMatchObject({ toplam: 3, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
      expect(s.ogeler.map((o) => o.sayi)).toEqual(["A002.Y.001", "İ00.Y.001", "ÖZ00.Y.001"]);
    }
  }
  const d = arac(KURUM, sayfa(...DORT.slice(0, 3), kart("K050.Y.001", "Örnek Zabıta Yönetmeliği", { href: "#" })));
  expect(notlar(await d.ara())).toContain(`listede 4 satır var, 1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
  expect(await d.getir("K050.Y.001")).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
});

test("yururluk_belediyeden: söz her yanıttadır, tarihin ne olduğu da; belge yoluna istek gitmez", async () => {
  const d = arac(KURUM, sayfa(...DORT));
  const bos = arac(KURUM, "<html></html>");
  for (const z of [await d.ara(), await d.ara({ sorgu: "imar" }), await d.ara({ sorgu: "olmayan konu" }), await d.getir("A002.Y.001"), await d.getir("Z00.Y.001"), await bos.ara()]) {
    expect(notlar(z)).toContain(BELEDIYE_NOTU);
    expect(notlar(z)).toContain("kabul ya da yürürlük tarihi olmayabilir");
  }
  expect(new Set(d.istekler())).toEqual(new Set([LISTE]));
  const { istemci, ag } = istemciYap(KURUM, () => new Response("yok", { status: 404 }));
  await expect(adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres: `${DOSYA}A002.Y.001` })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
  expect(ag.cagri).toBe(0);
});

test("metin açılınca: belge verilir, kişisel numara maskelenir", async () => {
  metniAc(KURUM);
  const d = arac(KURUM, sayfa(...DORT), pdf("ÖRNEK İMAR YÖNETMELİĞİ", "MADDE 1- Örnek hüküm, ornek@ornek.test"));
  const z = await d.getir("İ00.Y.001");
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik: "bursabelediye:İ00.Y.001", metin_durumu: "acilabilir" } }] });
  expect(z.belgeler[0]!.metin).toContain("MADDE 1- Örnek hüküm, [EPOSTA]");
  expect(notlar(z)).toContain(BELEDIYE_NOTU);
  expect(d.istekler()).toEqual([LISTE, `${DOSYA}${encodeURIComponent("İ00.Y.001")}`]);
});

test("metin açılınca: «Hizmete Özel» yazan belgenin metni verilmez, künyesi ve nedeni verilir", async () => {
  metniAc(KURUM);
  for (const damga of ["Hizmete Özel - Kişisel Veri içermez", "HİZMETE ÖZEL", "HIZMETE  ÖZEL"]) {
    const z = await arac(KURUM, sayfa(...DORT), pdf("ÖRNEK YÖNETMELİK", damga, "MADDE 1- Örnek hüküm")).getir("A002.Y.001");
    expect(z, damga).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "bursabelediye:A002.Y.001", metin_durumu: "okunamadi" }] });
    expect(JSON.stringify(z)).not.toContain("Örnek hüküm");
    expect(notlar(z)).toContain("belgede «Hizmete Özel» ya da benzeri bir gizlilik sözü yazıyor, metni verilmedi; resmî bağlantıdan bakın");
  }
  const z = await arac(KURUM, sayfa(...DORT), pdf("MADDE 1- Bu hizmete özellikle uyulur.")).getir("A002.Y.001");
  expect(z.belgeler).toHaveLength(1);
});

test("yayımlanan ayar: metin açık, üst bilgisi okunamayan Word belgesi verilmez; sayfası resim olan damgalı belgenin nedeni de damgadır", async () => {
  expect(YAYIMLANAN).toBe("tam");
  metniAc(KURUM);
  const word = await arac(KURUM, sayfa(...DORT), () => bayt(docxYap(["MADDE 1- Örnek hüküm"]))).getir("A002.Y.001");
  expect(word).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ metin_durumu: "okunamadi" }] });
  expect(notlar(word)).toContain(DAMGASI_GORULEMEZ);
  expect(JSON.stringify(word)).not.toContain("Örnek hüküm");
  const resimli = (): Response => bayt(pdfKur([{ metin: [[50, 780, "Hizmete Özel - Kişisel Veri içermez"]] }, { resimler: [["G", 0, 0, 595, 842]] }], { G: { en: 2480, boy: 3508 } }));
  expect(notlar(await arac(KURUM, sayfa(...DORT), resimli).getir("A002.Y.001"))).toContain("gizlilik sözü yazıyor, metni verilmedi");
  // Damga resim sayfasında ya da yazısı bol sayfanın resminde kalmış olabilir: okunan yazı damgasızsa da metin verilmez.
  const G = { G: { en: 2480, boy: 3508 } };
  const dolu = Array.from({ length: 30 }, (_, i) => [50, 780 - 14 * i, `MADDE ${i + 1}- Örnek hüküm, örnek hüküm, örnek hüküm, örnek hüküm`] as const);
  for (const sayfalar of [[{ metin: [[50, 780, "MADDE 1- Örnek hüküm"] as const] }, { resimler: [["G", 0, 0, 595, 842] as const] }], [{ metin: dolu, resimler: [["G", 40, 300, 400, 100] as const] }]]) {
    const eksik = await arac(KURUM, sayfa(...DORT), () => bayt(pdfKur(sayfalar, G))).getir("A002.Y.001");
    expect(eksik).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ metin_durumu: "okunamadi", resmi_link: `${DOSYA}A002.Y.001` }] });
    expect(JSON.stringify(eksik)).not.toContain("Örnek hüküm");
    expect(notlar(eksik)).toContain(DAMGASI_GORULEMEZ);
  }
  // Antetteki logo büyük resim değildir.
  expect((await arac(KURUM, sayfa(...DORT), () => bayt(pdfKur([{ metin: dolu, resimler: [["G", 50, 790, 60, 40]] }], G))).getir("A002.Y.001")).belgeler).toHaveLength(1);
});

// 11'den uzun liste: eşleşme çıkmayınca listenin tamamı verilmez.
const UZUN = [
  ...DORT,
  kart("U060.Y.001", "Örnek Belediyesi Seyahat Kartları Uygulama Yönetmeliği", { tarih: "05.02.2024" }),
  kart("K050.Y.002", "Örnek Baca Temizleme ve Denetim Yönetmeliği", { tarih: "05.02.2024" }),
  ...Array.from({ length: 6 }, (_, i) => kart(`D00${i}.Y.001`, `Örnek ${i} Çalışma Yönetmeliği`)),
];

test("sozcuk_tutmayinca: «yok» sözü başlıkta başka sözle geçebileceğini ve sorgusuz listeyi söyler, merkezî yönetmelik için yol gösterir", async () => {
  const z = await arac(KURUM, sayfa(...UZUN)).ara({ sorgu: "baca temizliği yönetmeliği" });
  expect(z).toMatchObject({ durum: "sonuc_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
  expect(notlar(z)).toContain("hiçbir başlıkta bulunmadı; bu, olmadığını göstermez: başlıkta başka sözle geçebilir. Sorgusuz çağrı listedeki 12 belgenin hepsini verir");
  expect(notlar(z)).toContain("merkezî yönetmelik için mevzuat_ara");
  expect(notlar(z)).toContain("Listede taslak ve yönerge de olabilir");
});

test("ek_farki: «seyahat kartı» «Seyahat Kartları»nı bulur, eşleşmenin kesin olmadığını söyler", async () => {
  const d = arac(KURUM, sayfa(...UZUN));
  const z = await d.ara({ sorgu: "seyahat kartı yönetmeliği" });
  expect([z.durum, kimlikler(z), z.agent_action_hint]).toEqual(["sonuc_var", ["bursabelediye:U060.Y.001"], "proceed_with_caveat"]);
  expect(z.uyari).toContain("eslesme_belirsiz");
  expect(notlar(z)).toContain("sorgu başlıklarda aynen geçmiyor; ekleri atılınca 1 başlığa uydu, başlığın aranan konu olduğuna siz bakın");
  // Aynen geçen sorguda ek farkına bakılmaz.
  expect((await d.ara({ sorgu: "seyahat kartları" })).agent_action_hint).toBe("auto_proceed");
});

test("tarih_suzgecinin_eledigi: başlığı uyan belgeye «hiçbir başlıkta bulunmadı» denmez", async () => {
  const d = arac(KURUM, sayfa(...UZUN));
  const z = await d.ara({ sorgu: "zabıta", tarih_baslangic: "2026-01-01" });
  expect(z).toMatchObject({ durum: "sonuc_yok", sonuclar: [], agent_action_hint: "proceed_with_caveat" });
  expect(z.uyari).not.toContain("sorgu_dar_olabilir"); // dar olan sorgu değil tarihtir
  expect(notlar(z)).toContain("listede başlığı uyan 1 belge var, tarih süzgecine girmedi; tarih süzgeci olmadan sorun");
  expect(notlar(z)).not.toMatch(/hiçbir başlıkta/);
});

test("kod_ile_baglanti: satırın kodu bağlantıdaki koddan başkaysa satır okunamamıştır", async () => {
  const yanlis = kart("K050.Y.001", "Örnek Zabıta Yönetmeliği", { href: "/yonetmelikler/dosya/A002.Y.001" });
  const s = await listele(KURUM, sayfa(...DORT.slice(0, 3), yanlis));
  expect(s).toMatchObject({ toplam: 3, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
  expect(JSON.stringify(s.ogeler)).not.toContain("Zabıta");
  expect(await arac(KURUM, sayfa(...DORT.slice(0, 3), yanlis)).ara({ sorgu: "zabıta" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  // Küçük harfle yazılan kod başka kod değildir.
  for (const [kod, href] of [["K050.Y.001", "k050.y.001"], ["İ01.Y.001", "i01.y.001"]] as const) expect((await listele(KURUM, sayfa(...DORT.slice(0, 3), kart(kod, "Örnek Zabıta Yönetmeliği", { href: `/yonetmelikler/dosya/${href}` })))).toplam, href).toBe(4);
});

test("metin açılınca: damganın başka yazımları da tanınır, hükümde geçen söz damga sayılmaz", async () => {
  metniAc(KURUM);
  for (const damga of ["Hizmete-Özel", "HİZMETE – ÖZEL", "Hizmete Ozel", "HIZMETE OZEL", "H İ Z M E T E  Ö Z E L", "Bu belge hizmete özeldir.", "GİZLİ", "ÇOK GİZLİ", "KİŞİYE ÖZEL"]) {
    const z = await arac(KURUM, sayfa(...DORT), pdf("ÖRNEK YÖNETMELİK", damga, "MADDE 1- Örnek hüküm")).getir("A002.Y.001");
    expect([z.belgeler.length, notlar(z).includes("gizlilik sözü yazıyor, metni verilmedi")], damga).toEqual([0, true]);
  }
  // Harfi ve işareti ayrı yazılmış (NFD) metin.
  for (const damga of ["HİZMETE ÖZEL", "Hizmete Özel", "GİZLİ"]) expect(gizlilikDamgali(`MADDE 1- Örnek\n${damga.normalize("NFD")}\nMADDE 2- Örnek`), damga).toBe(true);
  for (const soz of ["Bu hizmete özellikle uyulur.", "Gizlilik dereceli evrak kilitli dolapta saklanır.", "Gizli evrak ayrı deftere yazılır.", "Kişiye özel servis aracı verilmez.", "Hizmete özgü araç"]) {
    expect((await arac(KURUM, sayfa(...DORT), pdf(`MADDE 1- ${soz}`, soz)).getir("A002.Y.001")).belgeler, soz).toHaveLength(1); // satır başında da
  }
});
