// TCMB mevzuatı (`tcmb`) uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Sayfanın yapısı 29 Aralık 2026'da kaydedilen bölüm sayfalarınınkidir; adlar, numaralar ve metin uydurmadır.

import { describe, expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { topluSorguZarfi } from "../../../src/araclar/toplu-sorgu";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu, KurumBelgesi } from "../../../src/tipler";
import { BOLUM_KODLARI, bolumSec } from "../../../src/tcmb";
import { tcmbSatirlari } from "../../../src/kaynak/adaptorler/tcmb";
import { mulgaMi } from "../../../src/araclar/tcmb";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";
import { aracDuzeni, kimlikler, notlar } from "./arac-duzeni";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

const uuid = (n: number): string => `${String(n).padStart(8, "0")}-1111-4222-8333-444444444444`;
const yol = (n: number, dosya: string): string => `/wps/wcm/connect/${uuid(n)}/${dosya}?MOD=AJPERES&amp;CACHEID=ROOTWORKSPACE-${uuid(n)}-abc`;
/** Aynı dosyaya iki bağlantı: ilki yalnız simge, ikincisinin metni belgenin adıdır. */
const satir = (n: number, dosya: string, ad: string): string =>
  `<div><div><a target="_blank" href="${yol(n, dosya)}" title="${ad}"><span aria-label="PDF"> </span></a> <a target="_blank" href="${yol(n, dosya)}" title="${ad}">${ad}</a> </div> </div>`;
const sekme = (tur: string, ...satirlar: string[]): string => `<div id="y1" data-w-tab="${tur}"><div><div>${satirlar.join("")}</div></div></div>`;
const sayfa = (...govde: string[]): string =>
  `<!DOCTYPE html><html><head><title>TCMB - Örnek</title></head><body><header><a href="/wps/wcm/connect/tr/tcmb+tr/search+results?q=x">Ara</a></header>` +
  `<a href="javascript:void(0)">paylaş</a><div id="tcmbMainContent"><div id="tabs">${govde.join("")}</div></div></main><footer><a href="/wps/wcm/connect/TR/TCMB+TR/Bottom+Menu/Diger/Site+Haritasi">Site Haritası</a></footer></body></html>`;

const ODEME = sayfa(
  sekme("Kanun", satir(1, "ornek-kanun.pdf", "9999 Sayılı &#214;rnek Ödeme Hizmetleri Kanunu")),
  sekme(
    "Yonetmelikler",
    satir(2, "ornek.pdf", "Ödeme Hizmetlerinde TR Karekod Örnek Yönetmeliği"),
    satir(3, "eski.pdf", "Elektronik Para Örnek Yönetmeliği (Mülga)"),
    satir(4, "ekler.docx", "Elektronik Para Örnek Yönetmeliği Ekleri"),
  ),
  sekme("Teblig", satir(5, "teblig.pdf", "Ödeme Kuruluşlarının Bilgi Sistemleri Hakkında Örnek Tebliğ")),
  sekme("Talimatlar", satir(6, "talimat.pdf", "Kuruluşlar - 01.02.2026 Tarihli &quot;Örnek&quot; Konulu Talimat")),
  sekme("Karar", satir(7, "karar.pdf", "09.09.2026 - Örnek Ödeme A.Ş.&rsquo;nin Faaliyet İzni Kararı")),
  sekme(
    "Diger Duzenleyici Dokumanlar",
    satir(8, "api.pdf", "Ödeme Hizmetleri Veri Paylaşım Servisleri (ÖHVPS) API İlke ve Kuralları"),
    satir(9, "rehber.pdf", "TR Karekod Teknik İlke ve Kuralları Rehberi"),
    satir(10, "sablon.zip", "Örnek Rapor Şablonu"),
  ),
);
const KAMBIYO = sayfa(
  sekme("Yonetmelikler", satir(11, "yonetmelik.pdf", "Döviz Pozisyonu Örnek Yönetmeliği")),
  sekme("Karar, Teblig ve Genelgeler", satir(12, "genelge.pdf", "1 Ocak 2026 tarihli İhracat Örnek Genelgesi")),
);
const BANKACILIK = sayfa(satir(13, "zk.pdf", "Zorunlu Karşılıklar Örnek Tebliği"));

const bolumu = (url: string): string => (/Mevzuat\/([^/?]+)\//.exec(url)?.[1] ?? "").replaceAll("+", " ");
const site = (istek: { url: string }): Response => {
  const b = bolumu(istek.url);
  return html(b === "Odeme Sistemleri" ? ODEME : b === "Kambiyo" ? KAMBIYO : BANKACILIK);
};
const okunanBolumler = (d: ReturnType<typeof aracDuzeni>): string[] => d.istekler().map((i) => bolumu(i.url));

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("tcmb", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("tcmb", yanit);
  return { sonuc: adaptorBul("tcmb")!.islemler[islem]!(istemci, govde), ag };
}

describe("tcmb listesi", () => {
  test("satır bir kez okunur; tür sekmeden, sekme karışıksa addan; uuid kimliktir; docx ve zip yalnız bağlantıdır", async () => {
    const s = (await cagir("ara", html(ODEME)).sonuc) as Liste;
    expect(s.ogeler.map((o) => o.tur)).toEqual(["TCMB_KANUN", "TCMB_YONETMELIK", "TCMB_YONETMELIK", "TCMB_YONETMELIK", "TCMB_TEBLIG", "TCMB_TALIMAT", "TCMB_KARAR", "TCMB_REHBER", "TCMB_REHBER", "TCMB_BELGE"]);
    expect(s.ogeler[0]).toMatchObject({
      kimlik: `tcmb:b${uuid(1)}`,
      tr_uri: `tr://kurul/tcmb/b${uuid(1)}`,
      baslik: "9999 Sayılı Örnek Ödeme Hizmetleri Kanunu",
      tarih: null,
      sayi: null,
      metin_durumu: "acilabilir",
    });
    expect(s.ogeler[6]).toMatchObject({ baslik: "09.09.2026 - Örnek Ödeme A.Ş.’nin Faaliyet İzni Kararı", tarih: null });
    expect([s.ogeler[3]!.metin_durumu, s.ogeler[9]!.metin_durumu]).toEqual(["okunamadi", "okunamadi"]);
    expect([s.toplam, s.uyarilar]).toEqual([10, []]);
    expect(s.ogeler[1]!.resmi_link).toBe(`https://www.tcmb.gov.tr/wps/wcm/connect/${uuid(2)}/ornek.pdf?MOD=AJPERES&CACHEID=ROOTWORKSPACE-${uuid(2)}-abc`);
  });

  test("karışık sekmede genelge addan okunur; sekmesiz sayfa da okunur", async () => {
    const k = (await cagir("ara", html(KAMBIYO), { bolum: "kambiyo" }).sonuc) as Liste;
    expect(k.ogeler.map((o) => o.tur)).toEqual(["TCMB_YONETMELIK", "TCMB_GENELGE"]);
    const b = (await cagir("ara", html(BANKACILIK), { bolum: "bankacilik" }).sonuc) as Liste;
    expect(b.ogeler.map((o) => o.tur)).toEqual(["TCMB_TEBLIG"]);
  });

  test("belge olmayan ya da başka yere giden satır sessizce düşmez", async () => {
    const bozuk = ODEME.replace("</div></main>", `<a href="/wps/wcm/connect/TR/TCMB+TR/Alt+Sayfa">Örnek alt sayfa</a><a href="https://ornek.test/x.pdf">Dış belge</a></div></main>`);
    const s = (await cagir("ara", html(bozuk)).sonuc) as Liste;
    expect(s.ogeler).toHaveLength(10);
    expect([s.okunamayan_satir, s.uyarilar]).toEqual([2, ["ayristirma_kaymasi_olasi"]]);
  });

  test("sayfa olarak yayımlanan madde yalnız bağlantısıyla listeye girer; «Genelge» adı ve «İlke ve Kuralları» türü addan söyler", async () => {
    const yolu = "/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Banka+Hakkinda/Mevzuat/Odeme+Sistemleri/Teblig/Ornek+Tutar";
    const s = (await cagir(
      "ara",
      html(sayfa(sekme("Teblig", `<a href="${yolu}"></a><a href="${yolu}">Örnek Tutar</a>`), sekme("Talimatlar", satir(1, "g.pdf", "Kuruluşlar - Örnek Rapor Genelge")), sekme("Diger Duzenleyici Dokumanlar", satir(2, "k.pdf", "Örnek API İlke ve Kuralları")))),
    ).sonuc) as Liste;
    expect(s.ogeler.map((o) => o.tur)).toEqual(["TCMB_TEBLIG", "TCMB_GENELGE", "TCMB_REHBER"]);
    expect(s.ogeler[0]).toMatchObject({ baslik: "Örnek Tutar", metin_durumu: "okunamadi", resmi_link: `https://www.tcmb.gov.tr${yolu}` });
    expect(s.ogeler[0]!.kimlik).toMatch(/^tcmb:bornek-tutar-[0-9a-z]{8}$/);
    expect(s.uyarilar).toEqual([]);
  });

  test("bilinmeyen bölüm için istek atılmaz", async () => {
    const { sonuc, ag } = cagir("ara", html("istenmemeli"), { bolum: "search" });
    await expect(sonuc).rejects.toMatchObject({ ayrinti: "aramasiz_kaynak" });
    expect(ag.cagri).toBe(0);
  });

  test("içerik bölümü olmayan sayfa boş liste değil, hatadır", async () => {
    await expect(cagir("ara", html("<html><body>bakım</body></html>")).sonuc).rejects.toMatchObject({ sebep: "ayristirma_kaymasi" });
  });

  test("robots: search+results'a istek gitmez; yönlendirme izlenmez; yol bölümden kurulur", async () => {
    const { sonuc, ag } = cagir("ara", new Response(null, { status: 302, headers: { location: "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/search+results" } }), { bolum: "odeme" });
    await expect(sonuc).rejects.toMatchObject({ ayrinti: "cok_fazla_yonlendirme" });
    expect(ag.istekler.map((i) => i.url)).toEqual(["https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Banka+Hakkinda/Mevzuat/Odeme+Sistemleri/"]);
    const g = cagir("getir", html("istenmemeli"), { adres: "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/search+results?q=a" });
    await expect(g.sonuc).rejects.toMatchObject({ ayrinti: "gecersiz_adres" });
    expect(g.ag.cagri).toBe(0);
  });
});

describe("tcmb bölüm seçimi", () => {
  test.each([
    ["TR karekod yönetmeliği", ["odeme"], "TR karekod yönetmeliği"],
    ["e-para kuruluşu özkaynak", ["odeme"], "e-para kuruluşu özkaynak"],
    ["açık bankacılık", ["odeme"], "açık bankacılık"],
    ["6493 ikincil düzenleme", ["odeme", "kanun_6493"], "6493 ikincil düzenleme"],
    ["ihracat bedeli döviz", ["kambiyo"], "ihracat bedeli döviz"],
    ["zorunlu karşılık", ["bankacilik"], "zorunlu karşılık"],
    ["kambiyo: ihracat", ["kambiyo"], "ihracat"],
    ["Ödeme Sistemleri", ["odeme"], ""],
    ["tarife cetveli", ["tarife"], ""],
    ["", ["odeme"], ""],
    ["bambaşka konu", ["odeme", "kambiyo", "bankacilik"], "bambaşka konu"],
  ])("%s", (sorgu, bolumler, konu) => {
    expect(bolumSec(sorgu)).toMatchObject({ bolumler, konu });
  });

  test("en çok üç bölüm", () => {
    expect(bolumSec("ödeme döviz faiz banknot repo").bolumler).toHaveLength(3);
  });
});

describe("kurum_karari_ara tcmb", () => {
  test("yalnız ilgili bölüm okunur; bakılan ve bakılmayan bölümler söylenir", async () => {
    const d = aracDuzeni("tcmb", site);
    const z = await d.ara({ sorgu: "TR karekod" });
    expect(okunanBolumler(d)).toEqual(["Odeme Sistemleri"]);
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(2)}`, `tcmb:b${uuid(9)}`]);
    expect(notlar(z)).toMatch(/bakılan bölümler: odeme \(10 belge\)/);
    expect(notlar(z)).toMatch(/bakılmayan: .*kambiyo.*yokluk kanıtı değildir/);
    expect(notlar(z)).toContain("mevzuat_getir");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("açık bankacılık sözü veri paylaşım servislerini bulur", async () => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "açık bankacılık" });
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(8)}`]);
  });

  test("eşleşme yoksa «yok» denmez", async () => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "ödeme: zeplin" });
    expect([z.durum, z.sonuclar.length]).toEqual(["kaynak_erisilemedi", 0]);
    expect(z.sebep).toBe("indeks_yok");
  });

  test("iki bölüm seçilince ikisi de okunur; sözlerin tamamı tek başlıkta yoksa en yakınlar söylenerek verilir", async () => {
    const d = aracDuzeni("tcmb", site);
    const z = await d.ara({ sorgu: "döviz pozisyonu ödeme zeplin" });
    expect(okunanBolumler(d)).toEqual(["Odeme Sistemleri", "Kambiyo"]);
    expect(kimlikler(z)[0]).toBe(`tcmb:b${uuid(11)}`);
    // İlk belge ayırt edici sözü ve sözlerin yarısını taşır: uyarı yoktur, geçmeyen söz notla söylenir.
    expect(z.uyari).not.toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain("hiçbir başlıkta geçmeyen: «zeplin»");
  });

  test("(Mülga) söylenir ve sona düşer", async () => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "elektronik para yönetmeliği" });
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(4)}`, `tcmb:b${uuid(3)}`]);
    expect(notlar(z)).toContain(`«(Mülga)» yazan belge yürürlükten kalkmıştır: tcmb:b${uuid(3)}`);
  });

  test.each([
    ["rehber", [8, 9]],
    ["teblig", [5]],
    ["yonetmelik", [2, 4, 3]],
  ])("tur: %s belge belge süzülür", async (tur, nolar) => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "ödeme sistemleri", tur });
    expect(kimlikler(z)).toEqual(nolar.map((n) => `tcmb:b${uuid(n)}`));
    expect(z.uyari).not.toContain("filtre_yok_sayildi");
    expect(z.sorgu["tur"]).toBe(tur);
  });

  test("taşımadığı türde süzgeç uygulanmaz ve söylenir", async () => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "karekod", tur: "tarife" });
    expect(z.sonuclar).toHaveLength(2);
    expect(z.uyari).toContain("filtre_yok_sayildi");
  });

  test("sorgusuz liste sayfalanır; tarih süzgeci uygulanmaz", async () => {
    const d = aracDuzeni("tcmb", site);
    const z = await d.ara({ sayfa: 2, sayfa_boyutu: 4, tarih_baslangic: "2026-01-01" });
    expect([z.sonuclar.length, z.toplam]).toEqual([4, 10]);
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(okunanBolumler(d)).toEqual(["Odeme Sistemleri"]);
  });

  test("bir bölüm okunamazsa söylenir, öbürünün sonucu verilir", async () => {
    const d = aracDuzeni("tcmb", (i) => (bolumu(i.url) === "Kambiyo" ? new Response("", { status: 500 }) : site(i)));
    const z = await d.ara({ sorgu: "döviz ödeme karekod" });
    expect(z.sonuclar.length).toBeGreaterThan(0);
    expect(notlar(z)).toMatch(/kambiyo bölümü okunamadı/);
  });
});

const METIN = "Ornek Yonetmelik Madde 1 amac ve kapsam";
const pdfliSite = (i: { url: string }): Response => (i.url.includes(".pdf") ? bayt(pdfKur([{ metin: [[50, 700, METIN]] }]), 200, { "content-type": "application/pdf" }) : site(i));

describe("kurum_karari_getir tcmb", () => {
  const pdfli = pdfliSite;

  test("aramadan sonra PDF metni tam gelir", async () => {
    const d = aracDuzeni("tcmb", pdfli);
    await d.ara({ sorgu: "karekod" });
    const z = await d.getir(`tcmb:b${uuid(2)}`);
    expect(JSON.stringify(z.belgeler)).toContain(METIN);
  });

  test("docx için istek atılmaz: künye ve bağlantı", async () => {
    const d = aracDuzeni("tcmb", site);
    await d.ara({ sorgu: "elektronik para" });
    const once = d.istekler().length;
    const z = await d.getir(`tcmb:b${uuid(4)}`);
    expect(d.istekler()).toHaveLength(once);
    expect([z.durum, z.belgeler.length, z.sonuclar.length]).toEqual(["sonuc_var", 0, 1]);
  });

  test("mülga belge açılırken mülga olduğu söylenir", async () => {
    const d = aracDuzeni("tcmb", pdfli);
    await d.ara({ sorgu: "elektronik para" });
    expect(notlar(await d.getir(`tcmb:b${uuid(3)}`))).toContain("yürürlükten kalkmıştır");
  });

  test("künyesi bilinmeyen kimlik: yalnız ödeme bölümüne bakılır, «yok» denmez", async () => {
    const z = await aracDuzeni("tcmb", site).getir(`tcmb:b${uuid(99)}`);
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "indeks_yok"]);
    expect(notlar(z)).toMatch(/yalnız bir bölüme bakıldı/);
  });
});

test("toplu_sorgu arar ve açar: üç bölümlük aramaya yer ayırır", async () => {
  const d = aracDuzeni("tcmb", pdfliSite);
  const isi = { ad: "a", arac: "kurum_karari_ara", girdi: { kurum: "tcmb", sorgu: "döviz ödeme faiz karekod" } };
  const z = await topluSorguZarfi(d.baglam, { aramalar: [isi], belgeler: [{ ad: "b", kimlik: `tcmb:b${uuid(2)}` }] });
  expect(z).toMatchObject({ kalanlar: null, dokum: { istenen: 2, tam: 2, yarim: 0, yapilamayan: 0 } });
});

describe("inceleme: bölüm seçimi", () => {
  test.each(BOLUM_KODLARI.map((k) => [k]))("notta yazan kod «%s» önek olarak tanınır", (k) => {
    expect(bolumSec(`${k}: zeplin`)).toEqual({ bolumler: [k], konu: "zeplin" });
  });

  test.each([
    ["zorunlu karşılık oranı", ["bankacilik"]],
    ["kredi kartı azami faiz", ["bankacilik"]],
    ["reeskont", ["bankacilik"]],
    ["banknot", ["emisyon"]],
    ["EFT", ["piyasalar"]],
    ["nakit yönetim sistemi", ["emisyon"]],
    ["KMDTH", ["isci_dovizleri"]],
    ["konut fiyat endeksi", ["istatistik"]],
    ["döviz satışı yuvam", ["operasyon", "kambiyo", "bankacilik"]],
    ["ihracatı teşvik", ["dis_ticaret", "kambiyo"]],
  ])("gerçek başlıklara göre «%s»", (sorgu, bolumler) => {
    expect([...bolumSec(sorgu).bolumler].sort()).toEqual([...bolumler].sort());
  });

  test("kanunun uzun adı TCMB Kanunu bölümünü okur", async () => {
    const d = aracDuzeni("tcmb", site);
    await d.ara({ sorgu: "Türkiye Cumhuriyet Merkez Bankası Kanunu" });
    expect(okunanBolumler(d)).toEqual(["TCMB Kanunu"]);
  });
});

const EK = sayfa(
  sekme("Teblig", satir(21, "iban.pdf", "Uluslararası Banka Hesap Numarası Hakkında Örnek Tebliğ")),
  sekme("Talimatlar", satir(25, "tal.pdf", "Uluslararası Banka Hesap Numarası (IBAN) Hakkında Tebliğin Uygulanmasına İlişkin Örnek Talimat")),
  sekme(
    "Yonetmelikler",
    satir(22, "iki.pdf", "Örnek Özkaynak Yükümlülüğü Yönetmeliği"),
    satir(23, "bir.pdf", "Örnek Özkaynak Yönetmeliği"),
    satir(24, "yok.pdf", "Örnek Başka Yönetmelik"),
  ),
);

describe("inceleme: başlık eşleşmesi", () => {
  test("bölümü seçtiren genel söz başlıkta yoksa bölüm listelenir", async () => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "kambiyo mevzuatı" });
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(11)}`, `tcmb:b${uuid(12)}`]);
  });

  test("IBAN, başlıkta açık adıyla yazan tebliği bulur", async () => {
    const z = await aracDuzeni("tcmb", () => html(EK)).ara({ sorgu: "ödeme: IBAN tebliği" });
    expect(kimlikler(z)).toContain(`tcmb:b${uuid(21)}`);
  });

  test("sözlerin hepsi tek başlıkta yoksa bir eksik tutanlar da sırayla gelir", async () => {
    const z = await aracDuzeni("tcmb", () => html(EK)).ara({ sorgu: "ödeme: özkaynak yükümlülüğü zeplin" });
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(22)}`, `tcmb:b${uuid(23)}`]);
    expect(notlar(z)).toContain("hiçbir başlıkta geçmeyen: «zeplin»");
  });

  test("tur süzgeci boşaltınca süzgecin kaldırılması söylenir", async () => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "karekod", tur: "teblig" });
    expect(notlar(z)).toMatch(/2 belge var ama tebliğ türünde değil; tur süzgecini kaldırın/);
    expect(z.uyari).not.toContain("sorgu_dar_olabilir");
  });

  test.each([["X (Mülga)"], ["X ( Mülga )"], ["X - Mülga"], ["X – MÜLGA"]])("«%s» mülgadır", (ad) => {
    expect(mulgaMi(ad)).toBe(true);
  });

  test("«Mülga Kanuna İlişkin» ad mülga sayılmaz", () => {
    expect(mulgaMi("Mülga Kanuna İlişkin Örnek")).toBe(false);
  });
});

describe("inceleme: okunamayan bölüm", () => {
  const bozuk = (i: { url: string }): Response => (bolumu(i.url) === "Kambiyo" ? new Response("", { status: 500 }) : site(i));

  test("uyarı koduyla söylenir", async () => {
    const z = await aracDuzeni("tcmb", bozuk).ara({ sorgu: "döviz ödeme karekod" });
    expect(z.uyari).toContain("sonuc_tavani_kesildi");
  });

  test("toplu_sorgu işi eksik sayar", async () => {
    const d = aracDuzeni("tcmb", bozuk);
    const z = await topluSorguZarfi(d.baglam, { aramalar: [{ ad: "a", arac: "kurum_karari_ara", girdi: { kurum: "tcmb", sorgu: "döviz ödeme karekod" } }] });
    expect(z.dokum).toMatchObject({ tam: 0 });
  });
});

describe("inceleme: okuyucu", () => {
  test.each([['<a x href="'], ["<a "]])("bozuk HTML «%s» yinelemesi doğrusal okunur", (parca) => {
    const h = `<div id="tcmbMainContent">${parca.repeat(Math.ceil(300_000 / parca.length))}</main>`;
    const once = performance.now();
    tcmbSatirlari(h);
    expect(performance.now() - once).toBeLessThan(200);
  });

  test("talimat adı tebliği anan talimatta da talimattır; kurallar, yönerge ve ilkeler rehberdir", () => {
    const { ogeler } = tcmbSatirlari(
      sayfa(satir(1, "a.pdf", "Örnek Tebliğe İlişkin Uygulama Talimatı"), satir(2, "b.pdf", "Örnek Sistemi Kuralları"), satir(3, "c.pdf", "Örnek Logo Kullanım Yönergesi"), satir(4, "d.pdf", "Örnek Genel Uygulama İlkeleri")),
    );
    expect(ogeler.map((o) => o.tur)).toEqual(["TCMB_TALIMAT", "TCMB_REHBER", "TCMB_REHBER", "TCMB_REHBER"]);
  });
});

const belgeli = (...satirlar: string[]) => {
  const pdf = pdfKur([{ metin: satirlar.map((s, i) => [50, 700 - i * 20, s] as [number, number, string]) }]);
  return (i: { url: string }): Response => (i.url.includes(".pdf") ? bayt(pdf, 200, { "content-type": "application/pdf" }) : site(i));
};
async function ac(belgeSitesi: (i: { url: string }) => Response) {
  const d = aracDuzeni("tcmb", belgeSitesi);
  await d.ara({ sorgu: "karekod" });
  return d.getir(`tcmb:b${uuid(2)}`);
}

describe("inceleme: gizlilik damgası", () => {
  const GOVDE = ["Ornek Yonetmelik Madde 1 amac", "Irtibat cep 0532 123 45 67", "Ek: Ornek Kurallar", "Hizmete Ozel"];

  test("başında Resmî Gazete günü ve sayısı yazan damgalı belge maskelenerek verilir ve söylenir", async () => {
    const z = await ac(belgeli("21 Ocak 2020 SALI Resmi Gazete Sayi: 31220", ...GOVDE));
    const metin = JSON.stringify(z.belgeler);
    expect(metin).toContain("Ornek Yonetmelik");
    expect(metin).not.toContain("123 45 67");
    expect(notlar(z)).toContain("belgede Hizmete Özel damgası var; metin Resmî Gazete'nin 21 Ocak 2020, 31220 sayısında yayımlanan düzenleme ve ekidir");
  });

  test("öbür damgalı belgede metin verilmez: künye ve bağlantı", async () => {
    const z = await ac(belgeli(...GOVDE));
    expect([z.belgeler.length, z.sonuclar.length]).toEqual([0, 1]);
    expect(JSON.stringify(z)).not.toContain("Ornek Yonetmelik Madde");
  });

  test("damgasız belgede kişisel numara maskelenir", async () => {
    const z = await ac(belgeli("Ornek Talimat Madde 1", "Irtibat cep 0532 123 45 67"));
    const metin = JSON.stringify(z.belgeler);
    expect(metin).toContain("Ornek Talimat");
    expect(metin).not.toContain("123 45 67");
  });
});

test("EFT, başlıkta «EFT3» yazan belgeyi bulur", async () => {
  const z = await aracDuzeni("tcmb", () => html(sayfa(sekme("Talimatlar", satir(31, "e.pdf", "Ödeme Sistemlerine İlişkin (EFT3 ve EMKT2) Örnek Talimatı"))))).ara({ sorgu: "EFT" });
  expect(kimlikler(z)).toEqual([`tcmb:b${uuid(31)}`]);
});

describe("damga istisnası dardır", () => {
  const RG = "21 Ocak 2020 SALI Resmi Gazete Sayi: 31220";
  const METIN_SATIRI = "Ornek Yonetmelik Madde 1 amac";

  test("sayfa numarasıyla başlayan yayımlanmış yönetmelik verilir; çekince de yazılır", async () => {
    const z = await ac(belgeli("1", RG, METIN_SATIRI, "Ek: Ornek Kurallar", "Hizmete Ozel"));
    expect(JSON.stringify(z.belgeler)).toContain(METIN_SATIRI);
    expect(notlar(z)).toContain("belgede Hizmete Özel damgası var");
    expect(notlar(z)).toContain("damgası gözden kaçmış olabilir");
  });

  test.each([
    ["başında dayanak anan iç yazı", ["Ilgi: 21 Ocak 2020 Resmi Gazete Sayi: 31220 ile yayimlanan duzenleme", METIN_SATIRI, "Hizmete Ozel"]],
    ["ikinci satırda Resmî Gazete anan iç yazı", ["Ornek Ic Yazi", RG, METIN_SATIRI, "Hizmete Ozel"]],
    ["GİZLİ damgalı", [RG, METIN_SATIRI, "GIZLI"]],
    ["GİZLİ ve Hizmete Özel damgalı", [RG, METIN_SATIRI, "Hizmete Ozel", "GIZLI"]],
    ["KİŞİYE ÖZEL damgalı", [RG, METIN_SATIRI, "KISIYE OZEL"]],
  ])("%s: metin verilmez", async (_ad, satirlar) => {
    const z = await ac(belgeli(...satirlar));
    expect([z.belgeler.length, z.sonuclar.length]).toEqual([0, 1]);
    expect(JSON.stringify(z)).not.toContain(METIN_SATIRI);
  });
});

describe("yeniden inceleme: sorgu ve bölüm", () => {
  test.each([
    ["bankaların alabileceği ücretler", ["bankacilik", "tarife"]],
    ["yıpranmış para değişimi", ["emisyon"]],
    ["zk oranı", ["bankacilik"]],
    ["EFT ücretleri", ["piyasalar", "bankacilik", "tarife"]],
  ])("«%s»", (sorgu, bolumler) => {
    expect([...bolumSec(sorgu).bolumler].sort()).toEqual([...bolumler].sort());
  });

  test("zk kısaltması zorunlu karşılığı bulur", async () => {
    const z = await aracDuzeni("tcmb", site).ara({ sorgu: "zk oranı" });
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(13)}`]);
  });

  const kararlar = (n: number, ad: string): string[] => Array.from({ length: n }, (_, i) => satir(100 + i, `k${i}.pdf`, `${ad} ${i}`));

  test("ayırt edici sözü hiçbir başlıkta geçmeyen sorgu belge dökmez; ana düzenleme öndedir", async () => {
    const s = sayfa(sekme("Karar", ...kararlar(30, "Örnek Ödeme Kuruluşu İzin Kararı")), sekme("Yonetmelikler", satir(40, "y.pdf", "Ödeme Kuruluşları Örnek Yönetmeliği")));
    const z = await aracDuzeni("tcmb", () => html(s)).ara({ sorgu: "ödeme kuruluşu lisans" });
    expect(z.sonuclar.length).toBeLessThanOrEqual(2);
    expect(kimlikler(z)[0]).toBe(`tcmb:b${uuid(40)}`);
    expect(notlar(z)).toContain("hiçbir başlıkta geçmeyen: «lisans»");
    expect(notlar(z)).toMatch(/bölüm: konu|<bölüm>: konu/);
  });

  test("tam eşleşme yoksa gevşek liste kısa tutulur ve söylenir", async () => {
    const s = sayfa(sekme("Talimatlar", ...kararlar(30, "Örnek Swap Talimatı")), sekme("Karar", ...Array.from({ length: 100 }, (_, i) => satir(200 + i, `o${i}.pdf`, `Örnek Başka Karar ${i}`))));
    const z = await aracDuzeni("tcmb", () => html(s)).ara({ sorgu: "ödeme: swap zeplin", sayfa_boyutu: 50 });
    expect(z.toplam).toBe(20);
    expect(notlar(z)).toMatch(/tam eşleşme yok; başlığında «swap» geçen/);
  });

  test("ana düzenleme, sözü daha çok tutan dönemlik belgelerden önce gelir", async () => {
    const s = sayfa(
      sekme("Teblig", ...Array.from({ length: 5 }, (_, i) => satir(50 + i, `t${i}.pdf`, `Örnek Elektronik Para Kuruluşlarının Asgari Özkaynak Tebliği ${i}`))),
      sekme("Karar", ...kararlar(20, "Örnek İzin Kararı")),
      sekme("Yonetmelikler", satir(60, "y.pdf", "Elektronik Para Kuruluşları Hakkında Örnek Yönetmelik")),
    );
    const z = await aracDuzeni("tcmb", () => html(s)).ara({ sorgu: "e-para kuruluşu özkaynak yükümlülüğü" });
    expect(kimlikler(z)[0]).toBe(`tcmb:b${uuid(60)}`);
    expect(z.sonuclar.length).toBe(6);
  });

  test("seçilen bölümde bulunmazsa sıradaki bölümlere de bakılır; toplam en çok sekiz istek", async () => {
    const d = aracDuzeni("tcmb", (i) => html(bolumu(i.url) === "Kambiyo" ? sayfa(satir(70, "z.pdf", "Örnek Zeplin Karekod Genelgesi")) : BANKACILIK));
    const z = await d.ara({ sorgu: "karekod" });
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(70)}`]);
    expect(okunanBolumler(d).length).toBeLessThanOrEqual(8);
    expect(okunanBolumler(d)).toContain("Kambiyo");
    const bos = aracDuzeni("tcmb", () => html(BANKACILIK));
    await bos.ara({ sorgu: "karekod" });
    expect(okunanBolumler(bos)).toHaveLength(8);
  });
});

describe("yeniden inceleme: şekilli rehber", () => {
  const sekilli = (...satirlar: string[]) => {
    const pdf = pdfKur(
      [{ metin: satirlar.map((m, i) => [50, 700 - i * 20, m] as [number, number, string]) }, { metin: [[50, 700, "Sekil 1"]], resimler: [["r", 40, 100, 515, 560]] }],
      { r: { en: 1200, boy: 1300 } },
    );
    return (i: { url: string }): Response => (i.url.includes(".pdf") ? bayt(pdf, 200, { "content-type": "application/pdf" }) : site(i));
  };

  test("Resmî Gazete başlığı olmayan şekilli belgenin metni verilir; eksiklik ve çekince söylenir", async () => {
    const z = await ac(sekilli("Ornek Teknik Rehber Surum 1", "Irtibat cep 0532 123 45 67"));
    const metin = JSON.stringify(z.belgeler);
    expect(metin).toContain("Ornek Teknik Rehber");
    expect(metin).not.toContain("123 45 67");
    expect(z.uyari).toContain("govde_resim_olabilir");
    expect(notlar(z)).toContain("damgası gözden kaçmış olabilir");
  });

  test("damgası metinde görülen şekilli belge yine verilmez", async () => {
    const z = await ac(sekilli("Ornek Teknik Rehber Surum 1", "Hizmete Ozel"));
    expect([z.belgeler.length, z.sonuclar.length]).toEqual([0, 1]);
  });
});

describe("mülga varken yürürlükteki düzenleme eksik kalmaz", () => {
  const SITE = sayfa(
    sekme("Kanun", satir(80, "k.pdf", "Ödeme Sistemleri ve Ödeme Kuruluşları Örnek Kanunu")),
    sekme(
      "Yonetmelikler",
      satir(81, "eski.pdf", "Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Kuruluşları Örnek Yönetmeliği (Mülga)"),
      satir(82, "takas.pdf", "Ödeme Sistemleri Gözetimi Örnek Yönetmeliği"),
      satir(83, "yeni.pdf", "Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Örnek Yönetmeliği"),
    ),
    sekme("Talimatlar", satir(84, "t.pdf", "Örnek Teminat Talimatı"), satir(85, "s.pdf", "Örnek Swap Talimatı")),
    sekme("Karar", ...Array.from({ length: 30 }, (_, i) => satir(300 + i, `k${i}.pdf`, `Örnek Ödeme Kuruluşu Elektronik Para Hizmeti İzin Kararı ${i}`))),
  );
  const ara = (sorgu: string) => aracDuzeni("tcmb", () => html(SITE)).ara({ sorgu });

  test.each([
    ["ödeme kuruluşu lisans"],
    ["cüzdan hizmeti"],
    ["ödeme kuruluşu kuruluş şartları"],
    ["ödeme kuruluşu teminat"],
    ["ödeme kuruluşu temsilci"],
    ["ödeme hizmetlerinde yetkisiz işlem sorumluluğu"],
  ])("«%s»: güncel yönetmelik listede ve mülganın önünde", async (sorgu) => {
    const sira = kimlikler(await ara(sorgu));
    const guncel = sira.indexOf(`tcmb:b${uuid(83)}`);
    const mulga = sira.indexOf(`tcmb:b${uuid(81)}`);
    expect(guncel).toBeGreaterThanOrEqual(0);
    if (mulga >= 0) expect(guncel).toBeLessThan(mulga);
  });

  test("not yalnız sözü geçenleri sayar; eklenen ana düzenlemeleri ayrıca söyler", async () => {
    const z = await ara("ödeme: swap zeplin ödeme");
    expect(notlar(z)).toMatch(/başlığında «swap» geçen 1 belge verildi; bölümün yürürlükteki ana düzenlemeleri de eklendi: [1-4]/);
  });

  test("yırtık para banknot değiştirme düzenlemesini getirir", async () => {
    const s = sayfa(sekme("Yonetmelikler", satir(90, "y.pdf", "Yıpranmış Banknotların Değiştirilmesi Örnek Yönetmeliği")), sekme("Teblig", satir(91, "t.pdf", "Madeni Ufaklık Paraların Örnek Tebliği")));
    const z = await aracDuzeni("tcmb", () => html(s)).ara({ sorgu: "yırtık para" });
    expect(kimlikler(z)[0]).toBe(`tcmb:b${uuid(90)}`);
  });
});

describe("tam eşleşenlerin hepsi mülgaysa tam eşleşme sayılmaz", () => {
  const SITE = sayfa(
    sekme(
      "Teblig",
      satir(95, "eski.pdf", "Ödeme Kuruluşları Bilgi Sistemleri Denetimi Örnek Tebliği (Mülga)"),
      satir(96, "yeni.pdf", "Veri Paylaşım Servisleri ve Bilgi Sistemleri Hakkında Bambaşka Adlı Tebliğ"),
      satir(97, "baska.pdf", "Örnek Takas Tebliği"),
    ),
  );
  const ara = (sorgu: string, s: string = SITE) => aracDuzeni("tcmb", () => html(s)).ara({ sorgu });
  const SOZ = "sözlerin hepsi yalnız mülga belgede geçiyor; yürürlükteki yakın belgeler de verildi";

  test("yürürlükteki yakın belge önde verilir ve söylenir", async () => {
    const z = await ara("ödeme: bilgi sistemleri denetimi");
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(96)}`, `tcmb:b${uuid(95)}`]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(notlar(z)).toContain(SOZ);
  });

  test("sorguda «mülga» yazılmışsa yalnız tam eşleşen verilir", async () => {
    const z = await ara("ödeme: mülga bilgi sistemleri denetimi");
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(95)}`]);
    expect(notlar(z)).not.toContain(SOZ);
  });

  test("yürürlükte de tam eşleşen varsa davranış değişmez", async () => {
    const z = await ara("ödeme: bilgi sistemleri");
    expect(kimlikler(z)).toEqual([`tcmb:b${uuid(96)}`, `tcmb:b${uuid(95)}`]);
    expect(z.uyari).not.toContain("eslesme_belirsiz");
    expect(notlar(z)).not.toContain(SOZ);
  });
});
