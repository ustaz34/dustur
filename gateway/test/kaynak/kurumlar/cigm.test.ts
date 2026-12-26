// Ceza İşleri genelgeleri uçtan uca: kayıtlı uyarlayıcı, üretilen manifest, sahte istemci. Sayfanın öğe yapısı 24 Aralık 2026'da kaydedilen sayfanınkidir; içerik ve belgeler uydurmadır.
// Genelgenin kimlik denetimi (`src/kaynak/genelge.ts`) buradadır: HİGM ve Bilirkişilik de onu kullanır.

import { describe, expect, test } from "vitest";

import "../../../src/kaynak/adaptorler/index";
import { genelgeMetni } from "../../../src/kaynak/genelge";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { adaptorBul } from "../../../src/kaynak/kayit";
import { govdeGecerliMi } from "../../../src/kaynak/sema";
import type { AramaSonucu, Belge, KurumBelgesi } from "../../../src/tipler";
import { pdfKur } from "../pdf-kur";
import { bayt, html, istemciYap } from "../yardimci";

type Liste = Omit<AramaSonucu, "ogeler"> & { ogeler: KurumBelgesi[] };

function cagir(islem: "ara" | "getir", yanit: Response, govde: Record<string, unknown> = {}) {
  expect(govdeGecerliMi("cigm", islem, govde, true), "gövde şemadan geçmeli").toBe(true);
  const { istemci, ag } = istemciYap("cigm", yanit);
  return { sonuc: adaptorBul("cigm")!.islemler[islem]!(istemci, govde), ag };
}
const hata = async (s: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await s.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(AdaptorHatasi);
  return [(e as AdaptorHatasi).sebep, (e as AdaptorHatasi).ayrinti];
};

/** Şablonun satırı: önce ana sayfaya giden simge, sonra belgenin bağlantısı. */
const satir = (dosya: string, ad: string): string =>
  `<div class="row"><div class="col-sm-12"><a href="/"><i class="fas fa-file-pdf"></i></a>  <a href="/Resimler/SayfaDokuman/${dosya}"> ${ad}</a></div></div>\n`;
const sayfa = (...satirlar: string[]): Response =>
  html(`<!DOCTYPE html><html><body><ul><li><a href="/Home/SayfaDetay/ornek01012026">Mevzuat</a></li></ul><div class="panel-default">${satirlar.join("")}</div><footer>Örnek alt bilgi</footer></body></html>`);

const LISTE = [
  satir("2001202611000120nolu.pdf", "20 Nolu Genelge - &#214;rnek Konulu Y&#252;r&#252;rl&#252;kten Kald&#305;rma (Kald&#305;r&#305;lan Genelge)"),
  satir("20012026110002&#214;rnek konu ve s&#252;re Genelgesi.pdf", "5/2 Nolu Genelge - &#214;rnek S&#252;reler Genelgesi"),
  satir("20012026110003rehber.pdf", "7 Nolu &#214;rnek Rehber"),
  satir("20012026110004%C3%96rnek%20konu.pdf", "2026/2 Nolu Genelge - Örnek Yakalama İşlemleri"),
];

const BAS = ["T.C.", "ADALET BAKANLIĞI", "Sayı : E-00000000-010-06-02-2026-1/1 12.01.2026", "Konu : Örnek konu", "GENELGE"];
const GOVDE = "Bilindiği üzere örnek işlemler otuz gün içinde sonuçlandırılır.";
const metin = (...satirlar: string[]): string => [...BAS, ...satirlar, GOVDE].join("\n");
const pdf = (...satirlar: string[]): Response => bayt(pdfKur([{ metin: metin(...satirlar).split("\n").map((t, i) => [50, 780 - 14 * i, t] as const) }]));

describe("liste", () => {
  test("cigm_listesi: numara bağlantının metninden, tarih yok; genelge olmayan belge girmez", async () => {
    const s = (await cagir("ara", sayfa(...LISTE)).sonuc) as Liste;
    expect(s.ogeler).toMatchObject([
      { tip: "kurum_belgesi", kaynak: "cigm", kurum: "Ceza İşleri Genel Müdürlüğü", tur: "CIGM_GENELGESI", kimlik: "cigm:20", sayi: "20", tarih: null, metin_durumu: "acilabilir", tr_uri: "tr://kurul/cigm/20" },
      { kimlik: "cigm:5-2", sayi: "5/2", tarih: null, tur: "CIGM_GENELGESI", baslik: "5/2 Nolu Genelge - Örnek Süreler Genelgesi", tr_uri: "tr://kurul/cigm/5-2" },
      { kimlik: "cigm:2026-2", sayi: "2026/2", tarih: null },
    ]);
    expect([s.ogeler.length, s.toplam, s.uyarilar]).toEqual([3, 3, []]);
  });

  test("büyük harfle yazılan satır da okunur", async () => {
    const s = (await cagir("ara", sayfa(satir("20012026110005.pdf", "2026/3 NOLU GENELGE - &#214;RNEK KONULU &#304;&#350;LEMLER&#304;N YÜRÜTÜLMESİ"))).sonuc) as Liste;
    expect(s.ogeler).toMatchObject([{ kimlik: "cigm:2026-3", sayi: "2026/3", baslik: "2026/3 NOLU GENELGE - ÖRNEK KONULU İŞLEMLERİN YÜRÜTÜLMESİ" }]);
    expect(s.uyarilar).toEqual([]);
  });

  test("listeden belgeye: boşluklu ve yüzde kodlu adres olduğu gibi istenir", async () => {
    const { ogeler } = (await cagir("ara", sayfa(...LISTE)).sonuc) as Liste;
    const [, bosluklu, kodlu] = ogeler.map((o) => o.resmi_link!);
    expect(bosluklu).toBe("https://cigm.adalet.gov.tr/Resimler/SayfaDokuman/20012026110002%C3%96rnek%20konu%20ve%20s%C3%BCre%20Genelgesi.pdf");
    expect(kodlu).toBe("https://cigm.adalet.gov.tr/Resimler/SayfaDokuman/20012026110004%C3%96rnek%20konu.pdf");
    const { sonuc, ag } = cagir("getir", pdf("No: 5/2"), { adres: bosluklu, sayi: "5/2" });
    const b = (await sonuc) as Belge;
    expect(b.metin).toContain(GOVDE);
    expect([b.kunye, b.ham_b64, b.uyarilar]).toEqual([null, null, []]);
    expect(ag.istekler.map((i) => i.url)).toEqual([bosluklu]);
  });
});

describe("genelge_kimligi", () => {
  const ADRES = "https://cigm.adalet.gov.tr/Resimler/SayfaDokuman/20012026110004.pdf";
  const UYUSMAZ = expect.objectContaining({ sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi" });

  const DOGRULANAMADI = ["kimlik_dogrulanamadi"];
  /** Metin olduğu gibi verilir; uyarı yoksa numara doğrulanmıştır. */
  const verilir = (m: string, uyarilar: string[] = []) => ({ metin: m, uyarilar });

  test("başka genelgenin metni verilmez", async () => {
    expect(await hata(cagir("getir", pdf("No: 2026/2"), { adres: ADRES, sayi: "2026/3" }).sonuc)).toEqual(["ayristirma", "kimlik_uyusmazligi"]);
    expect(((await cagir("getir", pdf("No: 2026/2"), { adres: ADRES, sayi: "2026/2" }).sonuc) as Belge).metin).toContain(GOVDE);
  });

  test("numarası okunamayan genelgenin metni uyarıyla verilir", async () => {
    const b = (await cagir("getir", pdf("Örnek açıklama"), { adres: ADRES, sayi: "2026/2" }).sonuc) as Belge;
    expect(b.metin).toContain(GOVDE);
    expect(b.uyarilar).toEqual(DOGRULANAMADI);
  });

  test.each([
    ["2026/2", "No: 2026/2"],
    ["2026/2", "No : 2026/2"],
    ["2026/2", "NO:2026-2"],
    ["2026/2", "No: 2026 / 02"],
    ["2026/2", "No: 2026–2"],
    ["2026/2", "(No: 2026/2)"],
    ["2026/2", "No: 2026/2 12.01.2026"],
    ["2026/2", "Genelge No: 2026/2"],
    ["2026/2", "GENELGE NO 2026/2"],
    ["2026/2", "Genelge Numarası : 2026/2"],
    ["2026/2", "No : 2"], // yılı belgenin tarihinden
    ["5/2", "No: 5/2"],
    ["5/2", "No : 5-2"],
    ["169", "No : 169"],
    ["169", "GENELGE NO: 169"],
    ["2", "No : 2"],
    ["169", "No: 169."],
    ["169", "Genelge No: 169 Konu: Örnek konu"],
    ["169", "NO : 169 TARİH : 12.01.2006"],
    ["169", "No: 169 Tarihi: 12 Ocak 2006"],
    ["169", "169 Nolu Genelge"],
    ["169", "169 NOLU GENELGE"],
    ["169", "169 No'lu Genelge"],
    ["169", "169 No’lu Genelge"],
    ["169", "169 No.lu Genelgesi"],
    ["169", "169 Sayılı Genelge"],
    ["169", "(169 SAYILI GENELGESİ)"],
    ["2026/2", "2026/2 Nolu Genelge"],
  ])("%s istenir, belge «%s» yazar: metin verilir; başka numara istenirse verilmez", (sayi, satir) => {
    expect(genelgeMetni(metin(satir), { sayi })).toEqual(verilir(metin(satir)));
    expect(() => genelgeMetni(metin(satir), { sayi: `${sayi}9` })).toThrow(UYUSMAZ); // yazım okunmuştur, okunamadığı için verilmiş değildir
  });

  test.each([
    ["2026/3", "No: 2026/2"],
    ["2025/2", "No: 2026/2"],
    ["2026/22", "No: 2026/2"],
    ["2026/2", "No: 2026/22"],
    ["2026/2", "NO:2026-12"],
    ["2026/3", "No : 2"],
    ["2025/2", "No : 2"], // belgenin tarihi 2026
    ["2026/2", "GENELGE NO: 169"],
    ["169", "No: 69"],
    ["2", "No: 2026/2"],
    ["20", "No: 20/1"], // 20/1 aynı genelgenin yeni hâlidir, 20 değildir
    ["20/1", "No: 20"],
  ])("%s istenir, belge «%s» yazar: metin verilmez", (sayi, satir) => expect(() => genelgeMetni(metin(satir), { sayi })).toThrow(UYUSMAZ));

  test.each([
    ["numara satırı yok", "Örnek açıklama"],
    ["anılan genelge", "01.01.2006 tarihli ve 9 Nolu Genelge yürürlükten kaldırılmıştır."],
    ["cümle içinde anılan numara", "Örnek konulu Genelge No: 9 ile Kanun No: 5000 uygulanır."],
    ["satır başına düşen anılan numara", "Genelge No: 9 ile değiştirilen hükümler saklıdır."],
    ["satır sonuna düşen anılan numara", "Örnek hükümler için bakınız Kanun No: 500"],
    ["satır başına düşen kapı numarası", "No: 22 06000 Örnek / ANKARA"],
    ["kapı numarası, eğik çizgili", "No: 22/A"],
    ["üç parçalı sayı", "No: 9/06/2"],
    ["satır başına düşen anılan genelge", "9 Nolu Genelge yürürlükten kaldırılmıştır."],
    ["satır sonuna düşen anılan genelge", "Örnek hükümler için bakınız 9 Nolu Genelge"],
    ["genelge olmayan sayılı belge", "9 Sayılı Kanun"],
    ["etiket olmayan söz", "No: 9 konu başlığı altında"],
    ["tek başına sayı", "9"], // sayfa numarası da olabilir
  ])("numarası okunamayan genelge uyarıyla verilir: %s", (_ad, satir) => expect(genelgeMetni(metin(satir), { sayi: "169" })).toEqual(verilir(metin(satir), DOGRULANAMADI)));

  test("GENELGE başlığının altındaki numara, ondan önce yazandan üstündür", () => {
    const antetli = (...satirlar: string[]): string => ["T.C.", "ADALET BAKANLIĞI", ...satirlar, GOVDE].join("\n");
    for (const m of [
      antetli("Örnek Mahallesi", "No: 22", "GENELGE", "No: 169"), // antetteki kapı numarası
      antetli("İlgi : 01.01.2005 tarihli", "Genelge No: 22", "GENELGE", "", "(No: 169)"), // satıra bölünmüş ilgi
      antetli("No: 22", "GENELGE NO: 169"),
    ]) {
      expect(genelgeMetni(m, { sayi: "169" })).toEqual(verilir(m));
      expect(() => genelgeMetni(m, { sayi: "22" })).toThrow(UYUSMAZ);
    }
    // Numara başlığın üstündeyse metnin içinde anılan genelge onun yerine geçmez.
    for (const m of [antetli("No: 169", "GENELGE"), antetli("No: 169", "GENELGE", "a".repeat(300), "22 Nolu Genelge")]) {
      expect(genelgeMetni(m, { sayi: "169" })).toEqual(verilir(m));
      expect(() => genelgeMetni(m, { sayi: "22" })).toThrow(UYUSMAZ);
    }
  });

  test("yalnız ilk 3.000 karaktere bakılır; belgenin ilk numarası geçerlidir", () => {
    const uzak = metin("a".repeat(3000), "No: 9");
    expect(genelgeMetni(uzak, { sayi: "169" })).toEqual(verilir(uzak, DOGRULANAMADI));
    const sinirda = `${"a".repeat(2994)}\nNo : 169\n${GOVDE}`; // satır sınırdan önce başlar, sonra biter
    expect(genelgeMetni(sinirda, { sayi: "169" })).toEqual(verilir(sinirda));
    const ekli = metin("No: 169", "Ek: Örnek form", "No: 9");
    expect(genelgeMetni(ekli, { sayi: "169" })).toEqual(verilir(ekli));
  });

  test("yılı yazmayan numara: yılı belgenin ilk tarihi söyler; tarih yoksa doğrulanmamıştır", () => {
    const belge = (once: string, no = "No : 2"): string => `${once}\nGENELGE\n${no}\n${GOVDE}`;
    const tarihsiz = belge("Ankara");
    expect(genelgeMetni(tarihsiz, { sayi: "2025/2" })).toEqual(verilir(tarihsiz, DOGRULANAMADI));
    const tarihli = belge("Ankara, 12 Ocak 2025");
    expect(genelgeMetni(tarihli, { sayi: "2025/2" })).toEqual(verilir(tarihli));
    expect(() => genelgeMetni(belge("Ankara, 12 Ocak 2026"), { sayi: "2025/2" })).toThrow(UYUSMAZ);
    // İlgi yazısının tarihi belgenin tarihi değildir.
    const ilgili = belge("Ankara, 12.01.2026\nİlgi : 05.03.2025 tarihli yazı");
    expect(genelgeMetni(ilgili, { sayi: "2026/2" })).toEqual(verilir(ilgili));
    expect(() => genelgeMetni(ilgili, { sayi: "2025/2" })).toThrow(UYUSMAZ);
    // Numaranın yanındaki tarih genelgenindir.
    const yaninda = belge("İlgi : 05.03.2025 tarihli yazı", "NO : 2 TARİH : 12.01.2026");
    expect(genelgeMetni(yaninda, { sayi: "2026/2" })).toEqual(verilir(yaninda));
    expect(() => genelgeMetni(yaninda, { sayi: "2025/2" })).toThrow(UYUSMAZ);
  });

  test("numarasız satırın belgesi denetlenmez; kişisel numara maskelenir", () => {
    expect(genelgeMetni("GENELGE\nNo: 109\nT.C. 10000000146, ornek@ornek.test", { sayi: null })).toEqual(verilir("GENELGE\nNo: 109\nT.C. [TCKN], [EPOSTA]"));
  });
});
