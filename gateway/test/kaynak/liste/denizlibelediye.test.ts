// Denizli Büyükşehir Belediyesi kurumsal mevzuatı: kayıtlı uyarlayıcı, üretilen manifest, sahte `fetch`. Sayfanın yapısı (iç içe liste, `http://` ve `www2` bağlantıları, `?v11`) 25 Aralık 2026'da kaydedilen
// sayfanınkidir; içerik uydurmadır.

import { expect, test } from "vitest";

import { adaptorBul } from "../../../src/kaynak/kayit";
import { docxYap } from "../../yardimci/docx-yap";
import { pdfKur, type Sayfa } from "../pdf-kur";
import { bayt, istemciYap } from "../yardimci";
import { arac, ayari, BELEDIYE_NOTU, kimlikler, listele, metniAc, metniKapali, notlar, sayac, sayacOgeyeEsit } from "./duzen";

const KURUM = "denizlibelediye";
const YAYIMLANAN = ayari(KURUM).metin;
metniKapali(KURUM);
const LISTE = "https://www.denizli.bel.tr/kurumsal/belgeler/kurumsal-mevzuat";
const TESKILAT_EKI = " (birim adı; klasörüne göre teşkilat yönetmeliği)";
const YONERGE_EKI = " (birim adı; klasörüne göre yönerge)";

const satir = (ad: string, href: string): string => `<li><a target="_blank" rel="noopener noreferrer nofollow" href="${href}">${ad}</a></li>`;
const grup = (ad: string, ...satirlar: string[]): string => `<li>\n <p><a target="_blank" rel="noopener noreferrer nofollow" class="toggle" href="#">[+] ${ad}</a></p>\n <ul class="submenumevzuat">${satirlar.join("\n")}</ul></li>`;
const sayfa = (...ogeler: string[]): string =>
  `<!DOCTYPE html><html><body><ul id="leftmenu"><li class="db-sidebar__item"><a href="/kurumsal/belgeler/kurumsal-mevzuat">Kurumsal Mevzuat</a></li></ul><h1>Kurumsal Mevzuat</h1><div id="rightcontent"><ul class="liste">${ogeler.join("\n")}</ul></div><footer><a href="/iletisim">İletişim</a></footer></body></html>`;
const TESKILAT = satir("Örnek\n   Belediyesi Teşkilat Yönetmeliği", "https://www2.denizli.bel.tr/userfiles/file/TeskilatYonetmeligi/Örnek Teşkilat Yönetmeliği.pdf?v10");
const SEKRETERLIK = satir("Genel Sekreterlik&nbsp;", "http://www.denizli.bel.tr/userfiles/file/TeskilatYonetmeligi/Genel%20Sekreterlik.pdf?v11");
const FEN = satir("İdari\n   İşler Şube Müdürlüğü", "https://www2.denizli.bel.tr/userfiles/file/yonergeler/2020/Fen İşleri Dairesi Başkanlığı İdari İşler.pdf?v12");
const KULTUR = satir("İdari İşler Şube Müdürlüğü", "https://www2.denizli.bel.tr/userfiles/file/yonergeler/2020/K%C3%BClt%C3%BCr%20Dairesi%20Ba%C5%9Fkanl%C4%B1%C4%9F%C4%B1%20%C4%B0dari%20%C4%B0%C5%9Fler.pdf");
const DORT = [TESKILAT, grup("Birimlerin Yönetmelikleri", SEKRETERLIK), grup("Şube Yönergeleri", FEN, KULTUR)];

test("birim_adi_tek_basina_kalmaz: başlık türü klasörden, daireyi dosya adından yazar; türünü kendi yazan başlığa ek gelmez", async () => {
  const s = await sayacOgeyeEsit(KURUM, sayfa(...DORT), 4);
  expect(s.ogeler.map((o) => o.baslik)).toEqual([
    "Örnek Belediyesi Teşkilat Yönetmeliği",
    `Genel Sekreterlik${TESKILAT_EKI}`,
    `İdari İşler Şube Müdürlüğü, Fen İşleri Dairesi Başkanlığı${YONERGE_EKI}`,
    `İdari İşler Şube Müdürlüğü, Kültür Dairesi Başkanlığı${YONERGE_EKI}`,
  ]);
  expect(s.ogeler[1]).toMatchObject({ tip: "kurum_belgesi", kurum: "Denizli Büyükşehir Belediyesi", tur: "DENIZLI_BELEDIYE_MEVZUATI", sayi: null, tarih: null, metin_durumu: "verilmiyor" });
  const baslik = async (ad: string, yol: string): Promise<string> => (await listele(KURUM, sayfa(satir(ad, `https://www2.denizli.bel.tr/userfiles/file/${yol}`)))).ogeler[0]!.baslik;
  expect(await baslik("Örnek Dairesi Başkanlığı", "yonergeler/Örnek Dairesi Başkanlığı Yönergesi.pdf")).toBe(`Örnek Dairesi Başkanlığı${YONERGE_EKI}`); // daire adda zaten yazıyor
  expect(await baslik("Örnek Komisyonu Yönergesi", "Yonetmelik/ornek.pdf")).toBe("Örnek Komisyonu Yönergesi"); // klasör değil belgenin adı
  for (const klasor of ["Yonetmelik", "yeni-klasor"]) expect(await baslik("Örnek Atık Planı", `${klasor}/%C3%96rnek%ZZ.pdf`)).toBe("Örnek Atık Planı (kurumsal mevzuat belgesi)"); // tür bilinmiyor, yazılmaz
});

test("denizli_http_baglantisi: `http://www` bağlantısı `https` çıkar; `?v11` bağlantıda durur, kimliğe girmez", async () => {
  const s = await listele(KURUM, sayfa(...DORT));
  expect(s.ogeler.map((o) => o.resmi_link)).toEqual([
    `https://www2.denizli.bel.tr/userfiles/file/TeskilatYonetmeligi/${encodeURIComponent("Örnek Teşkilat Yönetmeliği")}.pdf?v10`,
    "https://www.denizli.bel.tr/userfiles/file/TeskilatYonetmeligi/Genel%20Sekreterlik.pdf?v11",
    `https://www2.denizli.bel.tr/userfiles/file/yonergeler/2020/${encodeURIComponent("Fen İşleri Dairesi Başkanlığı İdari İşler")}.pdf?v12`,
    "https://www2.denizli.bel.tr/userfiles/file/yonergeler/2020/K%C3%BClt%C3%BCr%20Dairesi%20Ba%C5%9Fkanl%C4%B1%C4%9F%C4%B1%20%C4%B0dari%20%C4%B0%C5%9Fler.pdf",
  ]);
  for (const surum of ["", "?v12", "?v=3"]) {
    const yeni = await listele(KURUM, sayfa(...DORT.map((x) => x.replace(/\?v1[0-9]/g, surum))));
    expect(yeni.ogeler.map((o) => o.kimlik), surum).toEqual(s.ogeler.map((o) => o.kimlik));
  }
  expect(new Set(s.ogeler.map((o) => o.kimlik)).size).toBe(4);
  // `http` yalnız listenin kendi ana makinesinde düzeltilir: öbürünün şifresiz bağlantısı okunamayan satırdır.
  expect(await listele(KURUM, sayfa(...DORT.map((x) => x.replaceAll("https://www2", "http://www2"))))).toMatchObject({ toplam: 1, okunamayan_satir: 3 });
});

test("belgeye_istek_yok: arama, getirme ve kimlikle açma yalnız liste sayfasını ister", async () => {
  const d = arac(KURUM, sayfa(...DORT));
  const { ogeler } = await listele(KURUM, sayfa(...DORT));
  for (const o of ogeler) {
    for (const z of [await d.getir(o.kimlik), await d.getir(o.tr_uri!), await d.kararGetir(o.kimlik), await d.ara({ sorgu: o.kimlik })]) {
      expect([z.durum, kimlikler(z), z.belgeler], o.kimlik).toEqual(["sonuc_var", [o.kimlik], []]);
      expect(notlar(z)).toContain(BELEDIYE_NOTU);
    }
  }
  expect(notlar(await d.getir(ogeler[0]!.kimlik))).toContain("metni verilmiyor; resmî bağlantıdan açın");
  expect(new Set(d.istekler())).toEqual(new Set([LISTE]));
});

test("metin kapatılınca belge istenmez", async () => {
  const { ogeler } = await listele(KURUM, sayfa(...DORT));
  const { istemci, ag } = istemciYap(KURUM, () => new Response("yok", { status: 404 }));
  for (const o of ogeler) await expect(adaptorBul(KURUM)!.islemler["getir"]!(istemci, { adres: o.resmi_link })).rejects.toMatchObject({ sebep: "ayristirma", ayrinti: "metin_verilmiyor" });
  expect(ag.cagri).toBe(0);
});

test("yayımlanan ayar: iki ana makinedeki belgenin de metni verilir; damgalı, sayfası resim ya da Word olan belgenin verilmez", async () => {
  expect(YAYIMLANAN).toBe("tam");
  metniAc(KURUM);
  const { ogeler } = await listele(KURUM, sayfa(...DORT));
  const yazi = (...satirlar: string[]): Sayfa => ({ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) });
  const ac = (belge: Uint8Array) => arac(KURUM, sayfa(...DORT), () => bayt(belge));
  for (const o of [ogeler[1]!, ogeler[2]!]) {
    const d = ac(pdfKur([yazi("ÖRNEK BİRİM YÖNERGESİ", "MADDE 1- Örnek hüküm, ornek@ornek.test")]));
    const z = await d.getir(o.kimlik);
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [{ kunye: { kimlik: o.kimlik, metin_durumu: "acilabilir" } }] });
    expect(z.belgeler[0]!.metin).toContain("MADDE 1- Örnek hüküm, [EPOSTA]");
    expect(notlar(z)).toContain(BELEDIYE_NOTU);
    expect(d.istekler()).toEqual([LISTE, o.resmi_link]); // `http` yazan bağlantıya da `https` ile gidilir
  }
  const RESIM = { G: { en: 2480, boy: 3508 } };
  for (const [belge, neden] of [
    [pdfKur([yazi("Hizmete Özel", "MADDE 1- Örnek hüküm")]), "gizlilik sözü yazıyor, metni verilmedi"],
    [pdfKur([yazi("MADDE 1- Örnek hüküm"), { resimler: [["G", 0, 0, 595, 842]] }], RESIM), "gizlilik damgası denetlenemedi, metni verilmedi"],
    [docxYap(["MADDE 1- Örnek hüküm"]), "gizlilik damgası denetlenemedi, metni verilmedi"],
  ] as const) {
    const z = await ac(belge).getir(ogeler[2]!.kimlik);
    expect(z, neden).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ metin_durumu: "okunamadi", resmi_link: ogeler[2]!.resmi_link }] });
    expect(JSON.stringify(z)).not.toContain("Örnek hüküm");
    expect(notlar(z)).toContain(neden);
  }
});

test("belediyenin adı ve belgenin türü başlıkta aranmaz; aynı adlı birimlerin ikisi de gelir", async () => {
  const uzun = Array.from({ length: 9 }, (_, i) => satir(`Örnek ${i} Müdürlüğü`, `https://www2.denizli.bel.tr/userfiles/file/yonergeler/ornek-${i}.pdf`));
  const d = arac(KURUM, sayfa(...DORT, ...uzun));
  const { ogeler } = await listele(KURUM, sayfa(...DORT));
  for (const sorgu of ["idari işler", "Denizli idari işler yönergesi", "DENİZLİ BÜYÜKŞEHİR BELEDİYESİ İDARİ İŞLER YÖNETMELİĞİ"]) expect(kimlikler(await d.ara({ sorgu })), sorgu).toEqual([ogeler[2]!.kimlik, ogeler[3]!.kimlik]);
  expect((await d.ara({ sorgu: "Denizli Belediyesi yönetmelik ve yönergeleri" })).sonuclar).toHaveLength(13);
  expect(await d.ara({ sorgu: "zabıta" })).toMatchObject({ durum: "sonuc_yok", sonuclar: [] });
});

test("klasor_eslesmesi_konu_degildir: birim adına uyan sorgu ihtiyatla döner; adı uyan yönetmelik önce gelir", async () => {
  const IMAR = satir("İmar Dairesi Başkanlığı", "https://www2.denizli.bel.tr/userfiles/file/TeskilatYonetmeligi/İmar Dairesi Başkanlığı.pdf");
  const OTOPARK = satir("Otopark Yönetmeliği", "https://www2.denizli.bel.tr/userfiles/file/Yonetmelik/Otopark.pdf");
  const OTOPARK_BIRIMI = satir("Otopark Şefliği", "https://www2.denizli.bel.tr/userfiles/file/yonergeler/2020/Ulaşım Dairesi Başkanlığı Otopark.pdf");
  const uzun = Array.from({ length: 6 }, (_, i) => satir(`Örnek ${i} Müdürlüğü`, `https://www2.denizli.bel.tr/userfiles/file/yonergeler/ornek-${i}.pdf`));
  const d = arac(KURUM, sayfa(...DORT, IMAR, OTOPARK_BIRIMI, OTOPARK, ...uzun));
  const NOT = "yalnız birim adıdır, türü klasöründen okundu: birimin görev düzenlemesidir, konunun kuralı sayılmaz";

  const imar = await d.ara({ sorgu: "Denizli imar yönetmeliği" });
  expect(imar).toMatchObject({ durum: "sonuc_var", agent_action_hint: "proceed_with_caveat", sonuclar: [{ baslik: `İmar Dairesi Başkanlığı${TESKILAT_EKI}` }] });
  expect(notlar(imar)).toContain(`eşleşen 1 başlığın 1 tanesi ${NOT}`);
  expect(notlar(imar)).toContain("Merkezî yönetmelik için mevzuat_ara");

  const otopark = await d.ara({ sorgu: "otopark" });
  expect(otopark.sonuclar.map((s) => ("baslik" in s ? s.baslik : null))).toEqual(["Otopark Yönetmeliği", `Otopark Şefliği, Ulaşım Dairesi Başkanlığı${YONERGE_EKI}`]);
  expect(otopark.agent_action_hint).toBe("proceed_with_caveat");
  expect(notlar(otopark)).toContain(`eşleşen 2 başlığın 1 tanesi ${NOT}`);

  // Yalnız kendi adı uyan belge olağan eşleşmedir; sorgusuz listede eşleşme yoktur.
  const teskilat = await d.ara({ sorgu: "örnek belediyesi teşkilat yönetmeliği" });
  expect([kimlikler(teskilat).length, teskilat.agent_action_hint]).toEqual([1, "auto_proceed"]);
  for (const g of [{}, { sorgu: "Denizli yönergeleri" }]) expect(notlar(await d.ara(g))).not.toContain(NOT);
});

test("tur_suzgeci_yonergeyi_ayirmaz: `tur: yonetmelik` yönergeyi de getirir ve bunu söyler", async () => {
  const d = arac(KURUM, sayfa(...DORT));
  const z = await d.ara({ tur: "yonetmelik" });
  expect(z.sonuclar).toHaveLength(4);
  expect(z).toMatchObject({ agent_action_hint: "proceed_with_caveat" });
  expect(z.uyari).toContain("filtre_yok_sayildi");
  expect(notlar(z)).toContain("tur süzgeci yönergeyi ayırmadı: denizlibelediye listesinde tür ayrı yazmaz, gelen 4 belgenin 2 tanesi yönerge");
  const teskilat = await arac(KURUM, sayfa(TESKILAT, SEKRETERLIK)).ara({ tur: "yonetmelik" });
  expect(notlar(teskilat)).not.toContain("tur süzgeci");
  expect(notlar(await d.ara())).not.toContain("tur süzgeci");
});

test("http_baglantisi_soylenir: çevrilen bağlantı açılmazsa nereye bakılacağı her yanıtta yazar", async () => {
  const d = arac(KURUM, sayfa(...DORT));
  const { ogeler } = await listele(KURUM, sayfa(...DORT));
  for (const z of [await d.ara(), await d.getir(ogeler[1]!.kimlik)]) {
    expect(notlar(z)).toContain("Sitede http yazan bağlantı https verildi; açılmazsa resmî listeden açın");
    expect(notlar(z)).toContain(LISTE);
    expect(notlar(z)).toContain("Yönerge iç düzenlemedir");
  }
});

test("dusen_satir_soylenir: bağlantısı bozulan satır sayılır, grup başlığı satır sayılmaz", async () => {
  expect(sayac(KURUM, sayfa(...DORT))).toBe(4);
  for (const href of ["#", "/ornek-sayfa", "https://baska.example/x.pdf"]) {
    const bozuk = satir("Bozuk Şube Müdürlüğü", href);
    for (const ogeler of [[bozuk, ...DORT], [TESKILAT, grup("Örnek", SEKRETERLIK, bozuk, FEN), KULTUR], [...DORT, bozuk]]) {
      const s = await listele(KURUM, sayfa(...ogeler));
      expect(s, href).toMatchObject({ toplam: 4, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
      expect(JSON.stringify(s.ogeler)).not.toContain("Bozuk");
    }
  }
  const d = arac(KURUM, sayfa(TESKILAT, satir("Genel Sekreterlik", "#")));
  expect(notlar(await d.ara())).toContain(`listede 2 satır var, 1'i okunamadı; resmî sayfaya bakın: ${LISTE}`);
  expect(await d.ara({ sorgu: "sekreterlik" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
});

test("yinelenen satır: adı yalnız boşlukla ya da bağlantısı yalnız `http` ile ayrılıyorsa uyarı düşmez; başka adla yazılan sayılır", async () => {
  const sirayla = (ikinci: string): string => sayfa(TESKILAT, grup("Örnek", SEKRETERLIK, ikinci, FEN), KULTUR);
  for (const ikinci of [SEKRETERLIK.replace("Sekreterlik&nbsp;", "\n  Sekreterlik "), SEKRETERLIK.replace("http://", "https://")]) {
    const s = await listele(KURUM, sirayla(ikinci));
    expect([s.toplam, s.uyarilar, s.okunamayan_satir]).toEqual([4, [], undefined]);
  }
  expect(await listele(KURUM, sirayla(SEKRETERLIK.replace("Genel Sekreterlik", "Örnek Zabıta")))).toMatchObject({ toplam: 4, okunamayan_satir: 1, uyarilar: ["ayristirma_kaymasi_olasi"] });
});
