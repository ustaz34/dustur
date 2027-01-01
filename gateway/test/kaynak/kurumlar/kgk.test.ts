// KGK duyuruları: kayıtlı uyarlayıcı (`adaptorler/kgk.ts`) gerçek manifestle, sahte `fetch`le. Satırın ve duyuru sayfasının öğe yapısı 25 Aralık 2026'da kaydedilen sayfalarınkidir; içerik, adlar ve adresler uydurmadır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucuNedenli } from "../../../src/kanarya-sonucu";
import "../../../src/kaynak/adaptorler/index";
import { saklanabilirMi } from "../../../src/kaynak-onbellek";
import { trTarihOku } from "../../../src/kaynak/adaptorler/liste-belge";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { saatKaynaginiAyarla } from "../../../src/kaynak/saat-tr";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu, Belge, KurumBelgesi } from "../../../src/tipler";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

const LISTE = "https://www.kgk.gov.tr/Assignments/1/0/Duyurular-";
const PDF = "/Portalv2Uploads/files/Duyurular/v2/Diger";

const satir = (href: string, ad: string, tarih = "18 ARA. 2026"): string => {
  const [gun, ay, yil] = tarih.split(" ");
  return `<div class="v2-announcement-item v2-assignment-item clickable"><div class="v2-assignment-date"><p class="v2-date-day">${gun}</p><p class="v2-date-month"> ${ay}</p><p class="v2-date-year">${yil}</p></div><div><a href="${href}" target="_blank">${ad}</a></div></div>`;
};
const sayfa = (...satirlar: string[]): Response =>
  html(`<!DOCTYPE html><html><body><ul><li><a href="/Portalv2Uploads/files/Duyurular/v2/Diger/menu.pdf">Örnek Menü Belgesi</a></li></ul><h1>Duyurular</h1><select name="ctl00$ContentPlaceHolder1$cmbYear" id="ContentPlaceHolder1_cmbYear"><option selected="selected" value="2026">2026</option><option value="2025">2025</option></select>${satirlar.join("\n")}<div data-role="footer" class="v2-footer"><a href="/ornek-iletisim">Örnek İletişim Sayfası</a> T.C. Örnek © 2024</div></body></html>`);
const duyuruSayfasi = (govde: string): Response =>
  html(`<html><body><nav>Menü</nav><h1>Örnek başlık</h1><div id="ContentPlaceHolder1_divHtml">${govde}</div></div><div data-role="footer" class="v2-footer">Alt bilgi</div></body></html>`);

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };
function cagir(islem: "ara" | "getir", y: Response, g: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("kgk", islem, g, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("kgk", y);
  return { sonuc: adaptorBul("kgk")!.islemler[islem]!(istemci, g), ag };
}
const ara = async (y: Response): Promise<Liste> => (await cagir("ara", y).sonuc) as Liste;
const basliklar = (s: Liste): string[] => s.ogeler.map((o) => o.baslik);
/** Yanıtın sağlığını anlatan uyarılar ve listenin dökümü: satır / süzülen / bağlantısı tanınmayan / günler. */
const saglik = (s: Liste): string[] => s.uyarilar.filter((u) => !u.startsWith("liste_dokumu/"));
const dokum = (s: Liste): string | undefined => s.uyarilar.find((u) => u.startsWith("liste_dokumu/"))?.slice("liste_dokumu/".length);
const hata = (s: Promise<unknown>): Promise<unknown> => s.then(() => "hata yok", (e: AdaptorHatasi) => [e.sebep, e.ayrinti]);

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Hermetik test: beklenmeyen ağ çağrısı"));
});
afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

describe("kisaltilmis_ay", () => {
  test("on iki kısaltmanın hepsi, harf büyüklüğüne bakılmadan", () => {
    const aylar = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
    aylar.forEach((ay, i) => {
      const beklenen = `2026-${String(i + 1).padStart(2, "0")}-08`;
      for (const yazim of [ay, ay.toLocaleUpperCase("tr"), ay.toLocaleLowerCase("tr"), ay.toUpperCase()]) expect(trTarihOku(`8 ${yazim}. 2026`), yazim).toBe(beklenen);
    });
    expect(trTarihOku("18 ARA. 2026")).toBe("2026-12-18");
    expect(trTarihOku("18 ARA. 2026 Örnek")).toBe("2026-12-18");
  });

  test("tanınmayan kısaltma, takvimde olmayan gün ve noktasız kısaltma okunmaz", () => {
    for (const t of ["18 XYZ. 2026", "18 AR. 2026", "18 ARAL. 2026", "18 Aralık. 2026", "31 ŞUB. 2026", "18 ARA 2026", "18 ARA. 0226", "18 ARA.2026"]) expect(trTarihOku(t), t).toBeNull();
    expect(trTarihOku("18 Aralık 2026")).toBe("2026-12-18");
  });
});

describe("kgk_listesi", () => {
  test("satır: tarih, başlık ve bağlantı; kimlik adresteki dosya adından", async () => {
    const { sonuc, ag } = cagir("ara", sayfa(satir(`${PDF}/Duyuru%20-%2042(1).pdf `, "Örnek Raporlara İlişkin Duyuru"), satir("/ContentAssignmentDetail/5166/Örnek-Çerçeve-Taslak-Metni", "Örnek Çerçeve Taslak Metni Görüşe Açılmıştır", "3 KAS. 2026")));
    const s = (await sonuc) as Liste;
    expect(ag.istekler.map((i) => [i.yontem, i.url])).toEqual([["GET", LISTE]]);
    expect(s.ogeler[0]).toEqual({
      ...s.ogeler[0],
      tip: "kurum_belgesi",
      kaynak: "kgk",
      kurum: "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurumu",
      tur: "KGK_DUYURUSU",
      sayi: null,
      tarih: "2026-12-18",
      baslik: "Örnek Raporlara İlişkin Duyuru",
      metin_durumu: "acilabilir",
      resmi_link: `https://www.kgk.gov.tr${PDF}/Duyuru%20-%2042(1).pdf`,
    });
    expect(s.ogeler[1]).toMatchObject({ tarih: "2026-11-03", resmi_link: `https://www.kgk.gov.tr/ContentAssignmentDetail/5166/${encodeURIComponent("Örnek-Çerçeve-Taslak-Metni")}` });
    expect(s.ogeler.map((o) => o.kimlik.replace(/-[0-9a-z]{8}$/, ""))).toEqual(["kgk:bduyuru-42-1", "kgk:bornek-cerceve-taslak-metni"]);
    for (const o of s.ogeler) expect(o.tr_uri).toBe(`tr://kurul/kgk/${o.kimlik.slice(4)}`);
    expect([s.toplam, s.uyarilar]).toEqual([2, ["liste_dokumu/2/0/0/2026-11-03/2026-12-18"]]);
  });

  test("kimlik satırın yerine bağlı değildir; aynı adlı iki dosya ayrı kimlik alır", async () => {
    const [a, b] = [satir(`${PDF}/Duyuru.pdf`, "Örnek bir"), satir("/Portalv2Uploads/files/Duyurular/v2/Baska/Duyuru.pdf", "Örnek iki")];
    const [ilk, ters] = [await ara(sayfa(a, b)), await ara(sayfa(b, a))];
    expect(new Set(ilk.ogeler.map((o) => o.kimlik)).size).toBe(2);
    expect(ters.ogeler.map((o) => o.kimlik)).toEqual(ilk.ogeler.map((o) => o.kimlik).reverse());
  });

  // Sınav ve personel duyuruları kişi listesi taşıyabilir; yaptırım duyurusu da ad verebilir.
  test.each([
    "Örnek Elektronik Sınavına Yeni Konular Eklenmiştir",
    "ÖRNEK SINAV SONUÇLARI",
    "Örnek Uzmanlığına Katılacak Adaylara Açıklama",
    "Örnek Sertifikası İçin Başvuru Tarihleri",
    "Nakil Yoluyla Alım İlanı",
    "Örnek ilan metni",
    "Örnek Personel Alımı",
    "Müfettişliğe Atama Duyurusu",
    "Mülakat Yeri ve Saati",
    "Asıl ve Yedek Listesi",
    "Örnek Yaptırım Kararları",
    "YAPTIRIM KARARI",
    "Yetkisi İptal Edilen Denetçiler",
    "Faaliyet İzni Askıya Alınan Kuruluşlar",
  ])("girmez: %s", async (ad) => {
    const s = await ara(sayfa(satir(`${PDF}/a.pdf`, ad), satir(`${PDF}/b.pdf`, "Örnek Bilanço Biçimlerine İlişkin Duyuru")));
    expect([basliklar(s), saglik(s), dokum(s)]).toEqual([["Örnek Bilanço Biçimlerine İlişkin Duyuru"], [], "2/1/0/2026-12-18/2026-12-18"]);
  });

  test("standardın kendisi girmez; standarda ilişkin duyuru girer", async () => {
    const standartlar = ["TFRS 18: Örnek Sunum", "TMS 1 Örnek Tablolar", "BDS 700 – Örnek Görüş", "IFRS 18: Sample Presentation", "TSRS 2"];
    const duyurular = ["TFRS 18: Örnek Sunum Webinar Duyuru Metni", "TSRS 2’de Yapılan Değişiklikler", "TMS Uygulama Kapsamına İlişkin Taslak Metin", "BDS 700 Taslağı Görüşe Açılmıştır"];
    const s = await ara(sayfa(...[...standartlar, ...duyurular].map((ad, i) => satir(`${PDF}/${i}.pdf`, ad))));
    expect([basliklar(s), saglik(s), dokum(s)]).toEqual([duyurular, [], "9/5/0/2026-12-18/2026-12-18"]);
    // Önünde belge olmayan bir satır durunca da.
    const arkada = await ara(sayfa(satir(`${PDF}/a.pdf`, duyurular[0]!), satir("https://www.kgk.gov.tr/ornek-uygulama", "Örnek Uygulama Güncellenmiştir"), satir(`${PDF}/b.pdf`, standartlar[0]!)));
    expect([basliklar(arkada), dokum(arkada)]).toEqual([[duyurular[0], "Örnek Uygulama Güncellenmiştir"], "3/1/1/2026-12-18/2026-12-18"]);
  });

  test("menüdeki dosya girmez; belge olmayan bağlantının başlığı sonraki satırı düşürmez, tarihi ona geçmez", async () => {
    const s = await ara(
      sayfa(
        satir("https://bdsm.kgk.gov.tr/giris.aspx", "Örnek Sınav Başvurusu İçin Tıklayınız", "9 EKİ. 2026"),
        satir("https://www.kgk.gov.tr/ornek-uygulama ", "Örnek Uygulama Güncellenmiştir", "8 EKİ. 2026"),
        satir(`${PDF}/a.pdf`, "27 Haziran 2026 Tarihli Örnek Rapor", "7 EKİ. 2026"),
        satir("https://bdsm.kgk.gov.tr/giris.aspx", "Örnek Sınav", "6 EKİ. 2026"),
      ),
    );
    expect(s.ogeler).toMatchObject([
      { baslik: "Örnek Uygulama Güncellenmiştir", tarih: "2026-10-08", metin_durumu: "okunamadi", resmi_link: "https://www.kgk.gov.tr/ornek-uygulama" },
      { baslik: "27 Haziran 2026 Tarihli Örnek Rapor", tarih: "2026-10-07", metin_durumu: "acilabilir" },
    ]);
    expect([s.ogeler.length, s.toplam, s.uyarilar]).toEqual([2, 2, ["liste_dokumu/4/2/1/2026-10-06/2026-10-09"]]);
  });

  // Bağlantı kalıbı kurumundur: değişirse duyuru sessiz düşmesin.
  test.each([
    ["#", LISTE],
    ["https://ornek.test/baska", LISTE],
    ["http://www.kgk.gov.tr/ornek", LISTE],
    ["https://kisi@www.kgk.gov.tr/ornek", LISTE],
    ["javascript:void(0)", LISTE],
    ["http://[bozuk", LISTE],
    ["/Portalv2Uploads/files/Baska/a.pdf", "https://www.kgk.gov.tr/Portalv2Uploads/files/Baska/a.pdf"],
    ["/ornek-uygulama ", "https://www.kgk.gov.tr/ornek-uygulama"],
  ])("bağlantısı belge olmayan duyuru başlığıyla verilir: %s", async (href, link) => {
    const kur = (h: string): Promise<Liste> => ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir(h, "Örnek Uygulama/Sistem Güncellenmiştir", "3 KAS. 2026"), satir(`${PDF}/c.pdf`, "Örnek üç", "2 KAS. 2026")));
    const s = await kur(href);
    expect(basliklar(s)).toEqual(["Örnek bir", "Örnek Uygulama/Sistem Güncellenmiştir", "Örnek üç"]);
    expect(s.ogeler[1]).toMatchObject({ tarih: "2026-11-03", metin_durumu: "okunamadi", resmi_link: link, sayi: null });
    expect(s.ogeler[1]!.kimlik).toMatch(/^kgk:bornek-uygulama-sistem-guncellenmistir-3-[0-9a-z]{8}$/);
    expect([saglik(s), dokum(s)]).toEqual([[], "3/0/1/2026-11-02/2026-12-18"]);
    // Kimlik adresten değil, tarih ve başlıktandır: bağlantı değişse de aynıdır.
    expect((await kur("#baska")).ogeler[1]!.kimlik).toBe(s.ogeler[1]!.kimlik);
  });

  test("duyuruların çoğunun bağlantısı tanınmıyorsa sayfanın değiştiği de söylenir, kanarya görür", async () => {
    const s = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir("#", "Örnek iki"), satir("#", "Örnek üç")));
    expect([s.ogeler.length, saglik(s)]).toEqual([3, ["ayristirma_kaymasi_olasi"]]);
    expect(kanaryaSonucuNedenli("kgk", 1, { tamam: true, veri: s }, 0, kanaryaBeklenenAlanlar("kgk", {})).neden).not.toBeNull();
  });

  test("başlığı okunamayan ya da bağlantısı olmayan satır sayılır; iki bağlantılı satır tek duyurudur", async () => {
    const tarih = '<p>5</p><p>KAS.</p><p>2026</p>';
    for (const bozuk of [satir("#", ""), `<div>${tarih}<span>Örnek bağlantısız duyuru</span></div>`]) {
      const s = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), bozuk, satir(`${PDF}/b.pdf`, "Örnek iki")));
      expect([basliklar(s), saglik(s), s.okunamayan_satir]).toEqual([["Örnek bir", "Örnek iki"], ["ayristirma_kaymasi_olasi"], 1]);
      const sonda = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), bozuk));
      expect([basliklar(sonda), sonda.okunamayan_satir]).toEqual([["Örnek bir"], 1]);
    }
    const ikili = await ara(sayfa(`<div>${tarih}<a href="${PDF}/a.pdf"><img src="x"></a><a href="${PDF}/a.pdf">Örnek bir</a> <a href="#">Paylaş</a></div>`, satir(`${PDF}/a.pdf`, "Örnek bir")));
    expect([ikili.ogeler.length, saglik(ikili), dokum(ikili)]).toEqual([1, [], "2/0/0/2026-11-05/2026-12-18"]);
  });

  test("tarih bağlantının içine taşınırsa sayım sayfaya uymaz: söylenir, sayı yazılmaz", async () => {
    const s = await ara(sayfa(`<div><a href="${PDF}/a.pdf"><p>5</p><p>KAS.</p><p>2026</p> Örnek bir</a></div>`));
    expect([s.ogeler.length, s.uyarilar, s.okunamayan_satir]).toEqual([1, ["ayristirma_kaymasi_olasi", "satir_sayaci_uyusmuyor"], undefined]);
  });

  test("tarihi başka biçimde yazılan duyuru girmez ama söylenir; sınav duyurusu söylenmez", async () => {
    const s = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir(`${PDF}/b.pdf`, "Örnek Rapor Yayımlanmıştır", "18 ARALIK 2026"), satir(`${PDF}/c.pdf`, "Örnek Sınava İlişkin Duyuru", "18 ARALIK 2026")));
    expect([basliklar(s), saglik(s)]).toEqual([["Örnek bir"], ["ayristirma_kaymasi_olasi"]]);
    expect(saglik(await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir(`${PDF}/c.pdf`, "Örnek Sınava İlişkin Duyuru", "18 ARALIK 2026"))))).toEqual([]);
  });

  test("tarih kalıba uymuyorsa duyurunun adı ne olursa olsun satır sayılır", async () => {
    for (const tarih of ["18  2026", "18 ARA 2026", "18 ARALIK 2026"]) {
      const s = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir(`${PDF}/b.pdf`, "Örnek Bilanço Biçimleri", tarih), satir(`${PDF}/c.pdf`, "Örnek Sınav Takvimi", tarih), satir(`${PDF}/d.pdf`, "Örnek iki", "3 KAS. 2026")));
      expect([basliklar(s), saglik(s), s.okunamayan_satir, dokum(s)], tarih).toEqual([["Örnek bir", "Örnek iki"], ["ayristirma_kaymasi_olasi"], 1, "4/1/0/2026-11-03/2026-12-18"]);
    }
  });

  test("tarihi okunamayan duyuru bir önceki satırın tarihiyle verilmez", async () => {
    // Önceki satırın bağlantısı belge değil: olağan ayrıştırıcı onun tarihini sonraki belgeye yazar.
    const s = await ara(sayfa(satir("#", "Örnek bir"), satir(`${PDF}/b.pdf`, "Örnek iki", "3 KASIM 2026"), satir(`${PDF}/c.pdf`, "Örnek üç", "2 KAS. 2026")));
    expect([basliklar(s), s.ogeler.map((o) => o.tarih), saglik(s), s.okunamayan_satir]).toEqual([["Örnek bir", "Örnek üç"], ["2026-12-18", "2026-11-02"], ["ayristirma_kaymasi_olasi"], 1]);
  });

  test("altlık işareti listeden önce de yazıyorsa liste orada kesilmez", async () => {
    const once = await sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir(`${PDF}/b.pdf`, "Örnek iki", "3 KAS. 2026")).text();
    const s = await ara(html(once.replace("<h1>", '<div data-role="footer">Üst</div><h1>')));
    expect([basliklar(s), saglik(s)]).toEqual([["Örnek bir", "Örnek iki"], []]);
  });

  test("son duyurunun bağlantısı yoksa yerine altlıktaki bağlantı geçmez", async () => {
    const s = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir("#", "Örnek iki", "3 KAS. 2026").replace(/<a [^>]*>|<\/a>/g, "")));
    expect([basliklar(s), saglik(s), s.okunamayan_satir]).toEqual([["Örnek bir"], ["ayristirma_kaymasi_olasi"], 1]);
  });

  test("tarihi okunamayan satır tarihsiz verilir; satırı kalmayan sayfa hatadır", async () => {
    // Ocak ve şubatta duyurusuz sayfa hata değildir (aşağıda «yılbaşı»): saat aralıkta sabit.
    const geri = saatKaynaginiAyarla(() => new Date("2026-12-25T09:00:00Z"));
    try {
      const tarihsiz = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek duyuru", "18 XYZ. 2026")));
      expect([tarihsiz.ogeler[0]!.tarih, dokum(tarihsiz)]).toEqual([null, "1/0/0/-/-"]);
      for (const y of [sayfa(), sayfa(satir(`${PDF}/a.pdf`, "Örnek Sınav İlanı"))]) expect(await hata(cagir("ara", y).sonuc)).toEqual(["ayristirma_kaymasi", "liste_bos"]);
      expect(await hata(cagir("ara", sayfa(), { sayfa: 2 }).sonuc)).toEqual(["http_400", "sayfa_toplamin_otesinde"]);
    } finally {
      geri();
    }
  });

  test("dökümüyle gelen sağlıklı liste önbellekte durur, eksik satırlısı durmaz", async () => {
    const [saglam, eksik] = [await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir("#", "Örnek iki"))), await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir("#", "")))];
    expect([saklanabilirMi("kgk", "ara", saglam), saklanabilirMi("kgk", "ara", eksik)]).toEqual([true, false]);
  });

  test("kaynak açılınca kanarya künye verir", async () => {
    const s = await ara(sayfa(satir(`${PDF}/a.pdf`, "Örnek duyuru")));
    const alanlar = kanaryaBeklenenAlanlar("kgk", {});
    expect(alanlar).toEqual(["tarih", "baslik", "tr_uri"]);
    expect(kanaryaSonucuNedenli("kgk", 1, { tamam: true, veri: s }, 0, alanlar).neden).toBeNull();
  });
});

describe("kgk_belgesi", () => {
  const getir = (y: Response, yol: string) => {
    const { sonuc, ag } = cagir("getir", y, { adres: `https://www.kgk.gov.tr${yol}` });
    return { sonuc: sonuc as Promise<Belge>, ag };
  };

  test("dosya da sayfa da okunur; kişisel numara maskelenir", async () => {
    const dosya = await getir(bayt(pdfKur([{ metin: [[50, 780, "Sayi: 2026-48"], [50, 760, "Ornek duyuru, ornek@ornek.test"]] }])), `${PDF}/Duyuru%20-%2042.pdf`).sonuc;
    expect(dosya.metin).toContain("Ornek duyuru, [EPOSTA]");
    const { sonuc, ag } = getir(duyuruSayfasi("<p>&Ouml;rnek duyuru, ornek@ornek.test</p><div><p>İkinci paragraf</p></div>"), "/ContentAssignmentDetail/5166/ornek");
    const b = await sonuc;
    expect(b.metin.replace(/\s+/g, " ").trim()).toBe("Örnek duyuru, [EPOSTA] İkinci paragraf");
    expect([b.ham_b64, b.kunye, ag.cagri]).toEqual([null, null, 1]);
  });

  test("gövdesi bulunamayan sayfa ve listenin tutmadığı adres", async () => {
    expect(await hata(getir(html("<html><body>Bakım</body></html>"), "/ContentAssignmentDetail/5166/ornek").sonuc)).toEqual(["ayristirma_kaymasi", "belge_govdesi_yok"]);
    for (const yol of ["/Portalv2Uploads/files/Baska/a.pdf", "/ContentAssignmentDetail/ornek", "/Error404"]) {
      const { sonuc, ag } = getir(html("istenmemeli"), yol);
      expect(await hata(sonuc), yol).toEqual(["ayristirma", "gecersiz_adres"]);
      expect(ag.cagri).toBe(0);
    }
  });
});

describe("araç", () => {
  const site = (i: { url: string }): Response =>
    i.url === LISTE
      ? sayfa(satir(`${PDF}/rapor.pdf`, "Örnek Şeffaflık Raporlarına İlişkin Duyuru"), satir("/ContentAssignmentDetail/7/ornek-taslak", "Örnek Taslak Metin", "3 KAS. 2026"), satir(`${PDF}/s.pdf`, "Örnek Sınav İlanı"))
      : i.url.endsWith(".pdf") ? bayt(pdfKur([{ metin: [[50, 780, "Ornek rapor metni"]] }])) : duyuruSayfasi("<p>Örnek taslak metni</p>");

  test("neyin verildiği yazar; başlıkta aranır, tarihle süzülür", async () => {
    const d = aracDuzeni("kgk", site);
    const hepsi = await d.ara();
    expect(hepsi.sonuclar).toHaveLength(2);
    expect(notlar(hepsi)).toContain("kgk: yalnız duyurular; kurul kararı listesi bağlı değil");
    expect((await d.ara({ sorgu: "şeffaflık raporu duyurusu" })).sonuclar).toMatchObject([{ baslik: "Örnek Şeffaflık Raporlarına İlişkin Duyuru" }]);
    expect((await d.ara({ tarih_bitis: "2026-11-30" })).sonuclar).toMatchObject([{ baslik: "Örnek Taslak Metin" }]);
    expect((await d.ara({ sorgu: "duyurular" })).sonuclar).toHaveLength(2); // yalnız türü söyleyen söz
  });

  test("listedeki kimlikle belge açılır; başka kurumun ya da listede olmayan kimlik açılmaz", async () => {
    const d = aracDuzeni("kgk", site);
    const [pdf, taslak] = kimlikler(await d.ara()) as [string, string];
    expect((await d.getir(pdf)).belgeler[0]!.metin).toContain("Ornek rapor metni");
    expect((await d.getir(`tr://kurul/kgk/${taslak.slice(4)}`)).belgeler[0]!.metin).toContain("Örnek taslak metni");
    const yok = await d.getir("kgk:bornek-yok-00000000");
    expect(yok).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", belgeler: [] });
    expect(notlar(yok)).toContain("sayfa yalnız en yeni belgeleri gösterir");
    expect(JSON.stringify(yok)).not.toContain("liste_dokumu");
  });

  // 3 satırdan biri belge değil, biri verilmeyen türden: 18.12, 5.11 ve 3.11.2026.
  const eksikli = (): Response => sayfa(satir(`${PDF}/rapor.pdf`, "Örnek Şeffaflık Raporlarına İlişkin Duyuru"), satir("/kgk-ornek ", "KGK-ÖRNEK Yeni Karara Göre Güncellenmiştir", "5 KAS. 2026"), satir(`${PDF}/s.pdf`, "Örnek Sınav İlanı", "3 KAS. 2026"));

  test("verilmeyenlerin sayısı ve türü yazar; bağlantısı belge olmayan duyuru bulunur, istek atmadan künyesiyle döner", async () => {
    const d = aracDuzeni("kgk", eksikli);
    const hepsi = await d.ara();
    expect(notlar(hepsi)).toContain("kgk: sayfada 3 duyuru var (03.11.2026–18.12.2026); 1'i verilmedi: sınav, personel ya da yaptırım duyurusu ya da standardın kendisi; 1 duyurunun bağlantısı belge değil: başlığı verildi, metni açılmaz");
    expect([hepsi.sonuclar.length, hepsi.uyari, hepsi.agent_action_hint]).toEqual([2, [], "auto_proceed"]);
    const [ornek] = (await d.ara({ sorgu: "KGK-ÖRNEK" })).sonuclar as KurumBelgesi[];
    expect(ornek).toMatchObject({ baslik: "KGK-ÖRNEK Yeni Karara Göre Güncellenmiştir", resmi_link: "https://www.kgk.gov.tr/kgk-ornek" });
    const once = d.istekler().length;
    const z = await d.getir(ornek!.kimlik);
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ metin_durumu: "okunamadi", resmi_link: "https://www.kgk.gov.tr/kgk-ornek" }] });
    expect(d.istekler().slice(once).filter((i) => i.url !== LISTE)).toEqual([]);
  });

  test("bulunamayan söz: kaç duyuruya bakıldığı ve verilmeyenler yazar, kesin yok denmez", async () => {
    const z = await aracDuzeni("kgk", eksikli).ara({ sorgu: "bulunmayan konu" });
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(notlar(z)).toContain("1'i verilmedi");
    expect(notlar(z)).not.toContain("listede 2 belge var");
  });

  test("uzun listede bulunamayan söz: «yok» denmez, bakılan duyuru sayısı yazar; bakılamayan dönem varsa sonuç kesin değildir", async () => {
    const d = aracDuzeni("kgk", () => sayfa(...Array.from({ length: 11 }, (_, i) => satir(`${PDF}/d${i}.pdf`, `Örnek ${i + 1}. Duyuru`)), satir(`${PDF}/s.pdf`, "Örnek Sınav İlanı")));
    const z = await d.ara({ sorgu: "bulunmayan konu" });
    expect([z.durum, z.sonuclar.length, z.agent_action_hint]).toEqual(["sonuc_yok", 0, "proceed_with_caveat"]);
    expect(notlar(z)).toContain("kgk: hiçbir başlıkta bulunmadı; bu, olmadığını göstermez: başlıkta başka sözle geçebilir. Verilen 11 duyuruya bakıldı; sorgusuz çağrı hepsini verir");
    const eski = await d.ara({ sorgu: "bulunmayan konu", tarih_baslangic: "2026-01-01" });
    expect(eski).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
    expect(notlar(eski)).toContain("öncesine bakılamadı");
  });

  test("okunamayan satır sayfanın gerçek satır sayısıyla yazar", async () => {
    const z = await aracDuzeni("kgk", () => sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir(`${PDF}/s.pdf`, "Örnek Sınav İlanı"), satir("#", ""))).ara();
    expect(notlar(z)).toContain("kgk: listede 3 satır var, 1'i okunamadı");
    expect(z.uyari).toEqual(["ayristirma_kaymasi_olasi", "okunamayan_satir/1"]);
  });

  describe("listenin kapsamadığı dönem", () => {
    const SOZ = "kgk: liste yalnız 03.11.2026–18.12.2026 tarihleri arasını gösterir; sorulan dönemin 03.11.2026 öncesine bakılamadı, bu, o günlerde duyuru olmadığını göstermez";
    test.each([
      [{ tarih_baslangic: "2025-01-01", tarih_bitis: "2025-12-31" }],
      [{ tarih_baslangic: "2026-01-01", tarih_bitis: "2026-01-31" }],
      [{ tarih_bitis: "2026-11-02" }],
      [{ sorgu: "şeffaflık", tarih_bitis: "2026-11-02" }],
    ])("hiç bakılamadı: %j", async (g) => {
      const z = await aracDuzeni("kgk", eksikli).ara(g);
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
      expect(z.agent_action_hint).not.toBe("auto_proceed");
      expect(notlar(z)).toContain(SOZ);
      expect(notlar(z)).toContain(LISTE);
    });

    test("sayfada okunamayan satır da varken söylenir", async () => {
      const z = await aracDuzeni("kgk", () => sayfa(satir(`${PDF}/a.pdf`, "Örnek bir"), satir("#", "", "3 KAS. 2026"))).ara({ sorgu: "bulunmayan", tarih_baslangic: "2026-01-01" });
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
      expect(notlar(z)).toContain(SOZ);
    });

    test("yarısına bakıldı: bulunan verilir, eksiği söylenir", async () => {
      for (const g of [{ tarih_baslangic: "2025-06-01", tarih_bitis: "2026-12-31" }, { sorgu: "şeffaflık", tarih_baslangic: "2026-11-02" }, { tarih_bitis: "2026-11-30" }]) {
        const z = await aracDuzeni("kgk", eksikli).ara(g);
        expect([z.durum, z.agent_action_hint], JSON.stringify(g)).toEqual(["sonuc_var", "proceed_with_caveat"]);
        expect(notlar(z)).toContain(SOZ);
      }
    });

    test("listedeki dönem: söz yok; verilmeyen duyuru da olabileceğinden boş sonuç kesin değildir", async () => {
      const d = aracDuzeni("kgk", eksikli);
      const dolu = await d.ara({ tarih_baslangic: "2026-11-03", tarih_bitis: "2026-12-31" });
      expect([dolu.sonuclar.length, dolu.agent_action_hint]).toEqual([2, "auto_proceed"]);
      const bos = await d.ara({ tarih_baslangic: "2026-11-03", tarih_bitis: "2026-11-04" });
      expect([bos.durum, bos.agent_action_hint]).toEqual(["sonuc_yok", "proceed_with_caveat"]);
      for (const z of [dolu, bos]) expect(notlar(z)).not.toContain("liste yalnız");
    });
  });

});

// Sayfa yalnız içinde bulunulan yılı gösterir: yılın ilk haftalarında duyurusuz olması bozukluk değildir.
describe("yılbaşı", () => {
  const SINAV = satir(`${PDF}/s.pdf`, "Örnek Sınav İlanı", "5 OCA. 2027");
  const SOZ = `kgk: sayfada 2027 yılının verilebilecek duyurusu henüz yok; önceki yılın duyurularına bakılamadı, resmî sayfada yılı seçin: ${LISTE}`;
  let geri: () => void = () => undefined;
  const saat = (an: string): number => {
    geri();
    geri = saatKaynaginiAyarla(() => new Date(an));
    return Date.parse(an);
  };
  afterEach(() => geri());
  const kanarya = (s: unknown) => kanaryaSonucuNedenli("kgk", 1, { tamam: true, veri: s as Liste }, 0, kanaryaBeklenenAlanlar("kgk", {}));

  test.each([
    ["2027-01-02T06:00:00Z", [], "0/0/0/-/-"],
    ["2027-01-15T06:00:00Z", [SINAV], "1/1/0/2027-01-05/2027-01-05"],
    ["2027-02-20T06:00:00Z", [], "0/0/0/-/-"],
  ])("tanınan sayfada uygun duyuru yoksa boş sonuç, kanarya sağlıklı: %s", async (an, satirlar, beklenen) => {
    saat(an);
    const s = await ara(sayfa(...satirlar));
    expect([s.ogeler, s.toplam, saglik(s), dokum(s)]).toEqual([[], 0, [], beklenen]);
    expect(kanarya(s)).toMatchObject({ neden: null, sonuc: { durum: "saglikli", toplam: 0 } });
    expect(saklanabilirMi("kgk", "ara", s)).toBe(false);
  });

  test("tanınmayan, kesik ya da satırı okunamayan sayfa ve öbür aylar hatadır", async () => {
    const [tam, sinavli] = [await sayfa().text(), await sayfa(SINAV).text()];
    const listeHatasi = async (govde: string): Promise<unknown> => ((await hata(cagir("ara", html(govde)).sonuc)) as string[])[0];
    saat("2027-01-04T06:00:00Z");
    for (const [ad, govde] of Object.entries({
      "yıl seçimi yok": tam.replace("ContentPlaceHolder1_cmbYear", "baska"),
      "altlık yok": tam.slice(0, tam.indexOf('<div data-role="footer"')),
      "satırın yapısı değişmiş": tam.replace("</select>", `</select><div class="yeni"><a href="${PDF}/a.pdf">Örnek duyuru</a></div>`),
      "başlığı okunamıyor": sinavli.replace("Örnek Sınav İlanı", ""),
    })) expect(await listeHatasi(govde), ad).toBe("ayristirma_kaymasi");
    for (const an of ["2027-03-01T06:00:00Z", "2026-12-31T20:59:00Z"]) {
      saat(an);
      expect(await listeHatasi(tam), an).toBe("ayristirma_kaymasi");
    }
  });

  test("araç: boş liste «yok» kesinliğiyle verilmez, önceki yıla bakılmadığını söyler", async () => {
    for (const [satirlar, g] of [[[], {}], [[SINAV], {}], [[], { sorgu: "bağımsız denetim" }], [[], { tarih_baslangic: "2027-01-01" }]] as const) {
      const z = await aracDuzeni("kgk", () => sayfa(...satirlar), {}, saat("2027-01-10T06:00:00Z")).ara(g);
      expect([z.durum, z.sonuclar, z.agent_action_hint], JSON.stringify(g)).toEqual(["sonuc_yok", [], "proceed_with_caveat"]);
      expect(z.sorgu_yorumu.notlar).toContain(SOZ);
      expect(notlar(z)).not.toMatch(/(?<![0-9])0 duyuru|liste_dokumu/);
    }
  });

  test("araç: kimliği bilinen eski duyuru boş sayfada «yok» sayılmaz", async () => {
    const z = await aracDuzeni("kgk", () => sayfa(), {}, saat("2027-01-10T06:00:00Z")).getir("kgk:bornek-duyuru-00000000");
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", belgeler: [] });
    expect(notlar(z)).toContain("sayfa yalnız en yeni belgeleri gösterir");
  });

  test("araç: önceki yıla uzanan aralık yanıtlanmış sayılmaz", async () => {
    for (const g of [{ tarih_baslangic: "2026-12-01", tarih_bitis: "2027-01-10" }, { tarih_bitis: "2026-12-31" }, { sorgu: "denetim", tarih_baslangic: "2026-06-01" }]) {
      const z = await aracDuzeni("kgk", () => sayfa(), {}, saat("2027-01-10T06:00:00Z")).ara(g);
      expect(z, JSON.stringify(g)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", sonuclar: [] });
      expect(z.sorgu_yorumu.notlar).toContain(SOZ);
    }
  });

  test("araç: yeni yılın ilk duyuruları gelince de otomatik devam denmez", async () => {
    const site = (): Response => sayfa(satir(`${PDF}/a.pdf`, "Örnek Rapor Duyurusu", "8 OCA. 2027"));
    const z = await aracDuzeni("kgk", site, {}, saat("2027-01-10T06:00:00Z")).ara();
    expect([z.durum, z.sonuclar.length, z.agent_action_hint]).toEqual(["sonuc_var", 1, "proceed_with_caveat"]);
    expect(notlar(z)).toContain("(08.01.2027–08.01.2027)");
    expect((await aracDuzeni("kgk", site, {}, saat("2027-03-10T06:00:00Z")).ara()).agent_action_hint).toBe("auto_proceed");
  });

  test("araç: tanınmayan sayfada yeni yıl açıklaması yapılmaz, hata söylenir", async () => {
    const z = await aracDuzeni("kgk", () => html("<html><body>Örnek bakım sayfası</body></html>"), {}, saat("2027-01-10T06:00:00Z")).ara();
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "ayristirma_kaymasi" });
    expect(notlar(z)).not.toContain("henüz");
  });
});
