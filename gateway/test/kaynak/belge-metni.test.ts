// Belge → metin testleri (yeni kaynaklar 1. dilim, Görev 3): türün ilk baytlardan tanınması ve bağımlılıksız DOCX okuyucusu.
//
// Bütün girdiler sentetiktir (`../yardimci/docx-yap.ts`; PDF'ler var olan altın dosyalardan). Ağ yoktur, gerçek bülten metni ya da kişi adı yoktur.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, test, vi } from "vitest";

import { BELGE_METIN_AZAMI_KARAKTER, belgeMetni } from "../../src/kaynak/belge-metni";
import { acilanParcalar, BelgeXmlOkuyucu, DOCX_XML_AZAMI_BAYT, docxMetne as docxMetneUyarili } from "../../src/kaynak/docx";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { pdfMetne } from "../../src/kaynak/pdf";
import { belgeXml, birlestir, docxXml, docxYap, paragraf, sisirilmisDeflate, zipYap } from "../yardimci/docx-yap";
import { pdfKur } from "./pdf-kur";

vi.mock("../../src/kaynak/pdf", { spy: true }); // gerçek `pdfMetne` koşar; yalnız uzun metin testi yanıtını değiştirir
afterEach(() => vi.restoreAllMocks());

const PDF_DIZINI = join(dirname(fileURLToPath(import.meta.url)), "altin", "pdf");
const pdf = (ad: string): Uint8Array => new Uint8Array(readFileSync(join(PDF_DIZINI, `${ad}.pdf`)));
const kodla = (s: string): Uint8Array => new TextEncoder().encode(s);
/** Resim uyarısı `docx-resim.test.ts`tedir. */
const docxMetne = (b: Uint8Array): Promise<string> => docxMetneUyarili(b, []);
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** `sebep/ayrıntı`; hata yoksa `"hata yok"`, beklenmeyen türde hataysa hatanın kendisi. */
async function hata(is: Promise<unknown>): Promise<unknown> {
  try {
    await is;
  } catch (h) {
    return h instanceof AdaptorHatasi ? `${h.sebep}/${h.ayrinti}` : h;
  }
  return "hata yok";
}

/** Gövdenin metni. Aynı XML okuyucuya tek karakterlik parçalarla da verilir: her yapı her yerinden bölünmüş olur, sonuç değişmemelidir. */
async function govdeMetni(govde: string): Promise<string> {
  const xml = belgeXml(govde);
  const metin = await docxMetne(docxXml(xml));
  const okuyucu = new BelgeXmlOkuyucu();
  for (const c of xml) okuyucu.besle(c);
  expect(okuyucu.bitir()).toBe(metin);
  return metin;
}

describe("docxMetne: metin", () => {
  test("docx_paragraf_sekme_ve_tablo", async () => {
    const govde =
      '<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>Dosya No:</w:t><w:tab/><w:t>2099/1</w:t></w:r></w:p>' +
      "<w:p><w:r><w:t>üst</w:t><w:br/><w:t>alt</w:t><w:cr/><w:t>en alt</w:t></w:r></w:p>" +
      "<w:p/>" +
      '<w:p><w:r><w:t>A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos; &#351;&#x15F;&#x1F600;</w:t></w:r><w:r><w:t xml:space="preserve"> ek</w:t></w:r></w:p>' +
      "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>hücre 1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>hücre 2</w:t></w:r></w:p></w:tc></w:tr></w:tbl>" +
      "<w:p><w:r><w:t>kalan</w:t></w:r><w:del><w:r><w:delText>silinen</w:delText><w:br/></w:r></w:del>" +
      '<w:r><w:fldChar w:fldCharType="begin"/><w:instrText> HYPERLINK "x" </w:instrText><w:fldChar w:fldCharType="separate"/><w:t>bağ</w:t><w:fldChar w:fldCharType="end"/></w:r></w:p>';
    expect((await govdeMetni(govde)).split("\n")).toEqual([
      "Dosya No: 2099/1",
      "üst",
      "alt",
      "en alt",
      "A & B <C> \"D\" 'E' şş😀 ek",
      "hücre 1",
      "hücre 2",
      "kalanbağ",
    ]);
  });

  test("bölünmez tire yazılır: karar numarası bitişik okunmaz", async () => {
    expect(await govdeMetni("<w:p><w:r><w:t>99</w:t><w:noBreakHyphen/><w:t>01/2</w:t><w:softHyphen/><w:t>3</w:t></w:r></w:p>")).toBe("99-01/23");
  });

  test("taşınan metin bir kez gelir (moveFrom atlanır, moveTo okunur)", async () => {
    const tasinan = "<w:r><w:t>taşınan</w:t></w:r>";
    expect(await govdeMetni(`<w:p><w:moveFrom>${tasinan}</w:moveFrom></w:p><w:p><w:moveTo>${tasinan}</w:moveTo></w:p>`)).toBe("taşınan");
  });

  test("metin kutusu bir kez ve ayrı satırda gelir (mc:Fallback atlanır)", async () => {
    const kutu = `<w:txbxContent>${paragraf("kutu")}</w:txbxContent>`;
    const secenekler = `<mc:AlternateContent><mc:Choice Requires="wps">${kutu}</mc:Choice><mc:Fallback>${kutu}</mc:Fallback></mc:AlternateContent>`;
    expect(await govdeMetni(`<w:p><w:r><w:t>önce</w:t></w:r><w:r>${secenekler}</w:r><w:r><w:t>sonra</w:t></w:r></w:p>`)).toBe("önce\nkutu\nsonra");
  });

  // Aynı metnin iki yazımı: Word ikisini de yazar, başka üretici birini boş bırakabilir.
  const secenekler = (...kollar: readonly [string, string][]): string =>
    `<w:p><w:r><mc:AlternateContent>${kollar.map(([ad, ic]) => `<mc:${ad}><w:txbxContent>${ic}</w:txbxContent></mc:${ad}>`).join("")}</mc:AlternateContent></w:r><w:r><w:t>sonra</w:t></w:r></w:p>`;
  test.each<[string, string, string]>([
    ["Choice metinsiz: Fallback okunur", secenekler(["Choice", "<w:p><w:r><w:drawing/></w:r></w:p>"], ["Fallback", paragraf("yedek")]), "yedek\nsonra"],
    ["Choice yalnız boşluk: Fallback okunur", secenekler(["Choice", paragraf("  ")], ["Fallback", paragraf("yedek")]), "yedek\nsonra"],
    ["iki Choice: ilk metin veren okunur", secenekler(["Choice", paragraf("bir")], ["Choice", paragraf("iki")], ["Fallback", paragraf("yedek")]), "bir\nsonra"],
    ["iç içe: içteki yedek dıştaki kolun metnidir", secenekler(["Choice", secenekler(["Choice", ""], ["Fallback", paragraf("iç yedek")])], ["Fallback", paragraf("dış yedek")]), "iç yedek\nsonra\nsonra"],
    ["iç içe: içteki boş, dıştaki kol metinli", secenekler(["Choice", `${paragraf("dış")}<w:p><w:r><mc:AlternateContent><mc:Choice/><mc:Fallback/></mc:AlternateContent></w:r></w:p>`], ["Fallback", paragraf("dış yedek")]), "dış\nsonra"],
    ["art arda: önceki kutunun metni sonrakinin yedeğini kapatmaz", secenekler(["Choice", paragraf("bir")]) + secenekler(["Choice", ""], ["Fallback", paragraf("yedek")]), "bir\nsonra\nyedek\nsonra"],
  ])("mc:AlternateContent: %s", async (_ad, govde, beklenen) => {
    expect(await govdeMetni(govde)).toBe(beklenen);
  });

  const kosu = (bicim: string, ic = "<w:t>gizli</w:t><w:tab/><w:noBreakHyphen/><w:br/>"): string => `<w:r><w:rPr>${bicim}</w:rPr>${ic}</w:r>`;
  test.each<[string, string, string]>([
    ["gizli koşu", kosu("<w:b/><w:vanish/><w:i/>"), "önsonra"],
    ['w:val="1"', kosu('<w:vanish w:val="1"/>'), "önsonra"],
    ["ayrı kapanan öge", kosu("<w:vanish></w:vanish>"), "önsonra"],
    ["gizli koşudaki metin kutusu", kosu("<w:vanish/>", `<w:txbxContent>${paragraf("kutu")}</w:txbxContent><w:t>gizli</w:t>`), "önsonra"],
    ['w:val="0" gizli değildir', kosu('<w:vanish w:val="0"/>', "<w:t>açık</w:t>"), "önaçıksonra"],
    ["w:val='false' gizli değildir", kosu("<w:vanish w:x=\"a='1'>\" w:val = 'false' />", "<w:t>açık</w:t>"), "önaçıksonra"],
    ["eşittir çevresinde satır sonu ve sekme", kosu('<w:vanish\n\tw:val\r\n=\t"off"\n/>', "<w:t>açık</w:t>"), "önaçıksonra"],
    ["ayrı kapanan ögede öznitelik", kosu('<w:vanish w:val="0"></w:vanish>', "<w:t>açık</w:t>"), "önaçıksonra"],
    ["değeri eğik çizgiyle biten öznitelikten sonra", kosu('<w:vanish w:x="/" w:val="0"/>', "<w:t>açık</w:t>"), "önaçıksonra"],
    ["son öznitelik değeri eğik çizgi, öge ayrı kapanır", kosu('<w:vanish w:val="0" w:x="/"></w:vanish>', "<w:t>açık</w:t>"), "önaçıksonra"],
    ["tam sınırda (16 KiB) geçerli öznitelik", kosu(`<w:vanish w:x="${"a".repeat(16 * 1024 - 18)}" w:val="0"/>`, "<w:t>açık</w:t>"), "önaçıksonra"],
    ["ad alanlarını yeniden bildiren öge", kosu(`<w:vanish ${Array.from({ length: 60 }, (_, i) => `xmlns:a${i}="http://schemas.ornek.invalid/office/word/2010/ad${i}"`).join(" ")} w:val="0"/>`, "<w:t>açık</w:t>"), "önaçıksonra"],
    ["adı val ile biten başka öznitelik", kosu('<w:vanish w:interval="0"/>'), "önsonra"],
    ["değer başka özniteliğin içindeyse sayılmaz", kosu(`<w:vanish w:x=" w:val='0' "/>`), "önsonra"],
    ["paragraf işaretinin gizliliği metni gizlemez", "<w:r><w:t>açık</w:t></w:r><w:pPr><w:rPr><w:vanish/></w:rPr></w:pPr>", "önaçıksonra"],
    ["eski biçim (izlenen değişiklik) gizlemez", kosu("<w:rPrChange><w:rPr><w:vanish/></w:rPr></w:rPrChange>", "<w:t>açık</w:t>"), "önaçıksonra"],
    ["w:rPr dışındaki aynı adlı öge gizlemez", "<w:r><w:vanish/><w:t>açık</w:t></w:r>", "önaçıksonra"],
    ["webHidden gizli değildir", kosu("<w:webHidden/>", "<w:t>açık</w:t>"), "önaçıksonra"],
  ])("w:vanish: %s", async (_ad, ic, beklenen) => {
    expect(await govdeMetni(`<w:p><w:r><w:t>ön</w:t></w:r>${ic}<w:r><w:t>sonra</w:t></w:r></w:p>`)).toBe(beklenen);
  });

  test("denklem metni okunmaz: düz yazıya dökülünce anlamı değişir", async () => {
    const denklem = "<m:oMath><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath>";
    expect(await govdeMetni(`<w:p><w:r><w:t>oran </w:t></w:r>${denklem}<w:r><w:t>olur</w:t></w:r></w:p>`)).toBe("oran olur");
  });

  test("metnin içindeki satır sonu ve denetim karakteri sahte satır açmaz", async () => {
    expect(await govdeMetni("<w:p><w:r><w:t>bir\r\niki&#10;üç\u0001dört</w:t></w:r></w:p>")).toBe("bir  iki üç dört");
  });

  test("ad alanı öneki belgeden okunur: ns0 ve öneksiz", async () => {
    const xml = belgeXml(paragraf("önek"));
    expect(await docxMetne(docxXml(xml.replaceAll("w:", "ns0:")))).toBe("önek");
    expect(await docxMetne(docxXml(xml.replaceAll("w:", "").replace('xmlns:w="', 'xmlns="')))).toBe("önek");
  });

  test("işaretleme kurnazlıkları: yorum, CDATA, işlem yönergesi, öznitelikte '>' metni bozmaz", async () => {
    const govde =
      "<!-- <w:p><w:r><w:t>yorum</w:t></w:r></w:p> -->" +
      '<w:p w:x="a>b" w:y=\'</w:p>"\'><?komut <w:t>yok</w:t>?><w:r><w:t>a<![CDATA[<b> & ]] &amp;]]>c<!-- - -- --></w:t ></w:r></w:p\n>';
    expect(await govdeMetni(govde)).toBe("a<b> & ]] &amp;c");
  });

  test("DOCTYPE yok sayılır; tanımladığı varlık genişletilmez", async () => {
    const doctype = (ic: string): Uint8Array => docxXml(belgeXml(paragraf("|")).replace("<w:document", `<!DOCTYPE x SYSTEM "http://ornek.invalid/x.dtd" [<!ENTITY a "]><w:t>">]><w:document`).replace("|", ic));
    expect(await docxMetne(doctype("metin"))).toBe("metin");
    expect(await hata(docxMetne(doctype("&a;")))).toBe("pdf_donusturulemedi/docx_bozuk");
  });

  test("parça sınırı sonucu değiştirmez: her yapı akış parçalarının sınırına denk gelir", async () => {
    // Açma akışı 4 KiB ile 64 KiB arasında parçalar verir; farklı boyda dolgular her yapıyı sınırın her yanına düşürür.
    const birim = '<w:p w:a="x>y"><w:r><w:t>ş&amp;&#351;<![CDATA[<]>]]>😀</w:t><!-- y --><?k v?><w:noBreakHyphen/></w:r></w:p>';
    for (let dolgu = 0; dolgu < 8; dolgu++) {
      const xml = belgeXml(`<!--${"d".repeat(dolgu)}-->${birim.repeat(1500)}`);
      for (const sakla of [false, true]) {
        const satirlar = (await docxMetne(docxXml(xml, { sakla }))).split("\n");
        expect(satirlar.length).toBe(1500);
        expect(new Set(satirlar)).toEqual(new Set(["ş&ş<]>😀-"]));
      }
    }
  });

  test("resimden ibaret belge boş metin vermez", async () => {
    expect(await hata(govdeMetni("<w:p><w:r><w:drawing/></w:r></w:p>"))).toBe("pdf_donusturulemedi/metin_katmani_yok");
  });
});

describe("docxMetne: zip", () => {
  test("sikistirilmis_ve_saklanmis_girdi", async () => {
    expect(await docxMetne(docxYap(["bir", "iki"]))).toBe("bir\niki");
    expect(await docxMetne(docxYap(["bir", "iki"], { sakla: true }))).toBe("bir\niki");
  });

  test.each([
    ["veri tanımlayıcılı girdi (yerel başlıkta boy yok)", docxYap(["metin"], { tanimlayici: true })],
    ["veri tanımlayıcılı saklanmış girdi", docxYap(["metin"], { tanimlayici: true, sakla: true })],
    ["yerel başlık yanlış boy bildirir: merkezî dizin geçerlidir", docxYap(["metin"], { yerel: { sikisikBoy: 3, boy: 999_999_999 } })],
    ["zip64 girdi alanı", docxYap(["metin"], { zip64: true })],
    ["zip64 dizin sonu", docxYap(["metin"], { zip64: true }, { zip64: true })],
    ["arşiv notu", docxYap(["metin"], {}, { not: kodla("not PK\u0005\u0006 not") })],
  ])("okunur: %s", async (_ad, b) => {
    expect(await docxMetne(b)).toBe("metin");
  });

  test("çağıranın baytları değişmez ve kaydırılmış görünüm (subarray) okunur", async () => {
    const b = docxYap(["metin"]);
    const genis = birlestir(kodla("önek"), b, kodla("sonek"));
    const gorunum = genis.subarray(kodla("önek").length, kodla("önek").length + b.length);
    expect(await docxMetne(gorunum)).toBe("metin");
    expect(await docxMetne(gorunum)).toBe("metin");
    expect(Array.from(gorunum)).toEqual(Array.from(b));
  });

  const xml = belgeXml(paragraf("metin"));
  const tam = docxYap(["metin"]);
  /** Verilen imzanın son geçtiği yerde ilk baytını siler. */
  const imzaBoz = (b: Uint8Array, imza: number): Uint8Array => {
    const v = new DataView(b.buffer);
    let o = b.length - 4;
    while (v.getUint32(o, true) !== imza) o--;
    b[o] = 0;
    return b;
  };
  test.each<[string, Uint8Array]>([
    ["yarım inmiş dosya", tam.slice(0, tam.length >> 1)],
    ["yalnız ilk dört bayt", tam.slice(0, 4)],
    ["birden çok disk", docxYap(["metin"], {}, { son: { disk: 1, dizinDiski: 1 } })],
    ["girdi başka diskte", docxYap(["metin"], { merkez: { disk: 1 } })],
    ["dizindeki kayıtların bir kısmı başka diskte", docxYap(["metin"], {}, { son: { buDisktekiAdet: 1 } })],
    ["dizin ofseti dosyanın dışında", docxYap(["metin"], {}, { son: { ofset: 0x7fffffff } })],
    ["dizin ofseti dosyanın dışında, dizin boş görünüyor", docxYap(["metin"], {}, { son: { ofset: 0x7fffffff, boy: 0 } })],
    ["dizin ofseti yanlış yerde", docxYap(["metin"], {}, { son: { ofset: 5 } })],
    ["dizin boyu kaydın ortasında biter", docxYap(["metin"], {}, { son: { boy: 60 } })],
    ["dizinde imzası bozuk kayıt", imzaBoz(docxYap(["metin"]), 0x02014b50)],
    ["zip64 işareti var, kaydı yok", docxYap(["metin"], {}, { son: { ofset: 0xffffffff } })],
    ["zip64 yer bulucusunun imzası bozuk", imzaBoz(docxYap(["metin"], { zip64: true }, { zip64: true }), 0x07064b50)],
    ["girdide zip64 işareti var, ek alanı yok", docxYap(["metin"], { merkez: { sikisikBoy: 0xffffffff } })],
    ["yerel başlık ofseti yanlış", docxYap(["metin"], { merkez: { ofset: 7 } })],
    ["yerel başlıktaki ad başka", docxYap(["metin"], { yerel: { ad: "word/baska-ad.xml" } })],
    ["sıkışık boy dizine taşar", docxYap(["metin"], { merkez: { sikisikBoy: 1_000_000 } })],
    ["sıkışık boy eksik", docxYap(["metin"], { merkez: { sikisikBoy: 20 } })],
    ["açılmış boy eksik bildirilmiş", docxYap(["metin"], { merkez: { boy: 10 } })],
    ["açılmış boy fazla bildirilmiş", docxYap(["metin"], { merkez: { boy: 5000 } })],
    ["CRC tutmuyor", docxYap(["metin"], { merkez: { crc: 1 } })],
    ["CRC tutmuyor (saklanmış)", docxYap(["metin"], { sakla: true, merkez: { crc: 1 } })],
    ["parolalı girdi", docxYap(["metin"], { merkez: { bayrak: 1 } })],
    ["bilinmeyen sıkıştırma yöntemi", docxYap(["metin"], { merkez: { yontem: 12 } })],
    ["deflate değil", docxYap(["metin"], { sikisik: kodla("bu bir deflate akışı değildir") })],
    ["document.xml iki kez", zipYap([{ ad: "word/document.xml", veri: xml }, { ad: "word/document.xml", veri: xml }])],
  ])("docx_bozuk: %s", async (_ad, b) => {
    expect(await hata(docxMetne(b))).toBe("pdf_donusturulemedi/docx_bozuk");
  });

  test("rastgele bozulan her dosya ya okunur ya AdaptorHatasi verir; asılı kalmaz", async () => {
    let tohum = 20261224;
    const rastgele = (n: number): number => (tohum = (Math.imul(tohum, 1103515245) + 12345) >>> 0) % n;
    const asil = docxYap(["metin", "ikinci satır"], { tanimlayici: true }, { zip64: true });
    for (let k = 0; k < 300; k++) {
      const b = asil.slice(0, k % 5 === 0 ? rastgele(asil.length) : asil.length);
      for (let n = rastgele(4) + 1; n > 0 && b.length > 0; n--) b[rastgele(b.length)] = rastgele(256);
      expect(["hata yok", "pdf_donusturulemedi/docx_bozuk", "pdf_donusturulemedi/docx_cok_buyuk", "pdf_donusturulemedi/zip_bicimi"]).toContain(await hata(docxMetne(b)));
    }
  });
});

describe("docxMetne: bozuk XML", () => {
  const p = paragraf("metin");
  const vanish = (oznitelikler: string): string => belgeXml(`<w:p><w:r><w:rPr><w:vanish${oznitelikler}/></w:rPr><w:t>a</w:t></w:r></w:p>`);
  test.each<[string, string | Uint8Array]>([
    // Uymayan ilk parçada durulur: ileri konumlardan yeniden denemek, böyle 30.000 etiketli belgede dakikalar sürerdi.
    ["öznitelik: 16.000 karakterlik, eşittir taşımayan parça", vanish(` ${"a".repeat(16_000)}`)],
    ["öznitelik: değersiz", vanish(" w:val")],
    ["öznitelik: tırnaksız değer", vanish(" w:val=0")],
    ["öznitelik: arada boşluk yok", vanish(' w:x="1"w:val="0"')],
    ["öznitelik: adsız değer", vanish(' w:x="1" ="0"')],
    ["öznitelik: geçerlinin ardında artık", vanish(' w:val="0" artık')],
    ["öznitelik: iki geçerlinin arasında artık", vanish(' w:x="1" artık w:val="0"')],
    ["öznitelik: eğik çizgi iki kez", vanish(' w:val="0"/')],
    ["öznitelik: toplam uzunluk sınırın bir üstünde", vanish(` w:x="${"a".repeat(16 * 1024 - 17)}" w:val="0"`)],
    ["yarım belge", belgeXml(p).slice(0, -10)],
    ["etiketin ortasında biter", belgeXml(p).slice(0, -1)],
    ["kapanış başka ögenin", belgeXml("<w:p><w:r></w:p></w:r>")],
    ["bilinmeyen varlık", belgeXml("<w:p><w:r><w:t>&bilinmeyen;</w:t></w:r></w:p>")],
    ["nesne özelliği adındaki varlık", belgeXml("<w:p><w:r><w:t>&constructor;</w:t></w:r></w:p>")],
    ["HTML varlığı", belgeXml("<w:p><w:r><w:t>&nbsp;</w:t></w:r></w:p>")],
    ["kapanmayan varlık", belgeXml("<w:p><w:r><w:t>A & B</w:t></w:r></w:p>")],
    ["sınır dışı karakter başvurusu", belgeXml("<w:p><w:r><w:t>&#x110000;</w:t></w:r></w:p>")],
    ["yarım vekil başvurusu", belgeXml("<w:p><w:r><w:t>&#xD800;</w:t></w:r></w:p>")],
    ["sıfır karakter başvurusu", belgeXml("<w:p><w:r><w:t>&#0;</w:t></w:r></w:p>")],
    ["kapanmayan yorum", belgeXml(p).replace("<w:body>", "<w:body><!--")],
    ["kapanmayan DOCTYPE", belgeXml(p).replace("<w:document", "<!DOCTYPE x [<w:document")],
    ["kökten sonra DOCTYPE", belgeXml(`<!DOCTYPE x>${p}`)],
    ["bilinmeyen bildirim", belgeXml(`<!ELEMENT x>${p}`)],
    ["iki kök", belgeXml(p) + belgeXml(p).slice(belgeXml(p).indexOf("<w:document"))],
    ["kökün dışında metin", `${belgeXml(p)}artık`],
    ["kök başka belge", belgeXml(p).replaceAll("w:document", "w:styles")],
    ["boş", ""],
    ["UTF-8 değil", birlestir(kodla(belgeXml(p).split("metin")[0]!), new Uint8Array([0x6d, 0xfe, 0x6e]), kodla(belgeXml(p).split("metin")[1]!))],
    ["aşırı iç içe", belgeXml(`${"<a>".repeat(100_000)}${"</a>".repeat(100_000)}`)],
    ["aşırı uzun öge adı", belgeXml(`<${"a".repeat(5000)}/>`)],
  ])("docx_bozuk: %s", async (_ad, xml) => {
    expect(await hata(docxMetne(docxXml(xml)))).toBe("pdf_donusturulemedi/docx_bozuk");
    if (typeof xml !== "string") return;
    const tekTek = (): string => {
      const okuyucu = new BelgeXmlOkuyucu();
      for (const c of xml) okuyucu.besle(c);
      return okuyucu.bitir();
    };
    expect(tekTek).toThrow("pdf_donusturulemedi: docx_bozuk");
  });
});

describe("docxMetne: uzun öznitelik", () => {
  // Word kökte onlarca ad alanı bildirir, çizimlerde uzun öznitelik yazar: sınır onlara uygulanmaz, yalnız okunan etiketlere uygulanır.
  test("öznitelikleri okunmayan etiketin uzunluğu sınırsızdır", async () => {
    const uzun = Array.from({ length: 1_000 }, (_, i) => ` xmlns:a${i}="http://schemas.ornek.invalid/office/word/2010/ad${i}"`).join("");
    const xml = belgeXml(`<w:p${uzun}><w:pPr${uzun}/><w:r${uzun}><w:t${uzun}>metin</w:t></w:r></w:p>`).replace("<w:document", `<w:document${uzun}`);
    expect(xml.length).toBeGreaterThan(5 * 16 * 1024);
    expect(await docxMetne(docxXml(xml))).toBe("metin");
  });

  // 2.000 etiket, etiket başına 15 KiB (30 MiB XML). Ölçülen en çok 1,5 sn; etiketin boyuyla karesel iş bu boyda dakikalar sürer.
  const COK = "a".repeat(15_000);
  const vanish = (oznitelikler: string): string => `<w:p><w:r><w:rPr><w:vanish${oznitelikler}/></w:rPr><w:t>a</w:t></w:r></w:p>`;
  const sekil = (oznitelikler: string): string => `<w:p><w:r><w:pict><v:shape ${oznitelikler}><v:imagedata/></v:shape></w:pict></w:r></w:p>`;
  const extent = (cx: string): string => `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="1"/></wp:inline></w:drawing></w:r></w:p>`;
  test.each<[string, string]>([
    ["tek uzun değer", vanish(` w:x="${COK}" w:val="0"`)],
    ["çok öznitelik", vanish(`${' a=""'.repeat(3_000)} w:val="0"`)],
    ["uzun boşluk", vanish(`${" ".repeat(15_000)}w:val${" ".repeat(1_000)}="0"`)],
    ["sınırda kesilen, eşittirsiz", sekil(`x="" ${COK.repeat(2)}`)],
    ["rakamla başlayan bozuk ölçü", extent(`${"1".repeat(15_000)}x`)],
    ["boşluklu bozuk ölçü", extent(`1${" ".repeat(15_000)}x`)],
    ["ayraç dolu style", sekil(`style="${";:".repeat(7_500)}width:1pt"`)],
  ])("süre boyla orantılıdır: %s", (_ad, birim) => {
    const [bas, son] = belgeXml("|").split("|") as [string, string];
    const okuyucu = new BelgeXmlOkuyucu();
    const parca = birim.repeat(4);
    const basladi = performance.now();
    okuyucu.besle(bas);
    for (let i = 0; i < 500; i++) okuyucu.besle(parca);
    okuyucu.besle(son);
    okuyucu.bitir();
    expect(performance.now() - basladi).toBeLessThan(6_000);
  });
});

describe("docxMetne: şişirilmiş dosya", () => {
  test("sisirilmis_docx_durur", async () => {
    const sikisik = sisirilmisDeflate(33);
    const boy = 33 * 1024 * 1024;
    const dogru = docxXml("", { sikisik, merkez: { boy } });
    expect(dogru.length).toBeLessThan(100_000);
    expect(await hata(docxMetne(dogru))).toBe("pdf_donusturulemedi/docx_cok_buyuk");
    // Başlık büyük söylüyorsa hiç açılmaz: içerik ne olursa olsun.
    expect(await hata(docxMetne(docxXml("XML değil", { merkez: { boy } })))).toBe("pdf_donusturulemedi/docx_cok_buyuk");
    // Başlık boyu küçük söylerse de açılan bayt sayılır.
    expect(await hata(docxMetne(docxXml("", { sikisik, merkez: { boy: 500 } })))).toBe("pdf_donusturulemedi/docx_cok_buyuk");
  });

  test("erken bırakılan açma akışı iptal edilir", async () => {
    const iptal = vi.spyOn(ReadableStreamDefaultReader.prototype, "cancel");
    const kes = vi.spyOn(WritableStreamDefaultWriter.prototype, "abort");
    for await (const parca of acilanParcalar(sisirilmisDeflate(2))) {
      expect(parca.length).toBeGreaterThan(0);
      expect(iptal).not.toHaveBeenCalled();
      break;
    }
    expect(iptal).toHaveBeenCalledTimes(1);
    expect(kes).toHaveBeenCalledTimes(1);
  });

  test("sınır 32 MiB'tır: tam sınırdaki XML okunur, bir bayt fazlası okunmaz", async () => {
    expect(DOCX_XML_AZAMI_BAYT).toBe(32 * 1024 * 1024);
    const [bas, son] = belgeXml(`${paragraf("metin")}|`).split("|") as [string, string];
    const xml = (boy: number): Uint8Array => birlestir(kodla(bas), new Uint8Array(boy - bas.length - son.length).fill(0x20), kodla(son));
    for (const sakla of [false, true]) {
      expect(await docxMetne(docxXml(xml(DOCX_XML_AZAMI_BAYT), { sakla }))).toBe("metin");
      expect(await hata(docxMetne(docxXml(xml(DOCX_XML_AZAMI_BAYT + 1), { sakla, merkez: { boy: 1000 } })))).toBe("pdf_donusturulemedi/docx_cok_buyuk");
    }
  });
});

// Ekranda görünmeyen ama ajanın okuduğu karakterler (etiket harfleri, yön imleri) hiçbir biçimde metne girmez.
describe("görünmez karakterler", () => {
  test("DOCX", async () => {
    expect(await docxMetne(docxXml(belgeXml("<w:p><w:r><w:t>Karar&#xE0049;&#x202E; metni</w:t></w:r></w:p><w:p><w:r><w:t>&#x2066;son&#x2069;</w:t></w:r></w:p>")))).toBe("Karar metni\nson");
    expect(await hata(docxMetne(docxXml(belgeXml("<w:p><w:r><w:t>&#xE0049;</w:t></w:r></w:p>"))))).toBe("pdf_donusturulemedi/metin_katmani_yok");
  });

  /** `Ç` kodu `karsilik`a (UTF-16BE, onaltılık) çözülen PDF: yazı tipinin `Encoding`i yerine aynı boyda `ToUnicode` konur, dosyanın öbür baytları kaymaz. */
  const eslemeli = (metin: string, karsilik: string): Uint8Array => {
    const esleme = `begincmap\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n1 beginbfchar\n<80> <${karsilik}>\nendbfchar\nendcmap`;
    const ham = Buffer.from(pdfKur([{ metin: [[50, 700, metin]] }], {}, { E: esleme })).toString("latin1");
    return Uint8Array.from(Buffer.from(ham.replace(/ \/Encoding << .*? >>(?= >>)/, (m: string) => " /ToUnicode 4 0 R".padEnd(m.length)), "latin1"));
  };

  // PDF.js tek başına duran görünmez karakteri atar, harfle birlikte eşleneni atmaz. Vakalar Python `test_pdf.py`dekilerle aynıdır.
  test.each([
    ["00E7", "Kararç metni"], // eşleme gerçekten okunuyor
    ["0041DB40DC490042", "KararAB metni"],
    ["DB40DC49202E0041", "KararA metni"],
  ])("PDF: harfle birlikte eşlenen görünmez karakter, %s → %s", async (karsilik, beklenen) => {
    expect(await pdfMetne(eslemeli("KararÇ metni", karsilik), [])).toBe(beklenen);
  });

  test("PDF: yalnız görünmez karakter taşıyan sayfa metin sayılmaz", async () => {
    expect(await hata(pdfMetne(eslemeli("Ç", "DB40DC490020"), []))).toBe("pdf_donusturulemedi/metin_katmani_yok");
  });
});

describe("belgeMetni: tür ilk baytlardan", () => {
  test("PDF metni ve türü", async () => {
    const { metin, mime } = await belgeMetni(pdf("metin_katmanli"), []);
    expect(mime).toBe("application/pdf");
    expect(metin.length).toBeGreaterThan(0);
  });

  test("PDF imzası ilk 1.024 baytın herhangi bir yerinde olabilir", async () => {
    const b = pdf("metin_katmanli");
    const beklenen = await belgeMetni(b, []);
    for (const on of [new Uint8Array([0xef, 0xbb, 0xbf, 0x0d, 0x0a]), new Uint8Array(1), kodla("çöp"), new Uint8Array(500).fill(0x41), new Uint8Array(1019).fill(0x20)]) {
      expect(await belgeMetni(birlestir(on, b), [])).toEqual(beklenen);
    }
  });

  test("DOCX metni ve türü", async () => {
    expect(await belgeMetni(docxYap(["bir", "iki"]), [])).toEqual({ metin: "bir\niki", mime: DOCX_MIME });
  });

  const OLE = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  test.each<[string, Uint8Array, string]>([
    ["görüntü PDF", pdf("metinsiz"), "pdf_donusturulemedi/metin_katmani_yok"],
    ["şifreli PDF", pdf("sifreli_kullanici_parolali"), "pdf_donusturulemedi/sifreli"],
    ["bozuk PDF", pdf("bozuk_baslik_yalniz"), "pdf_donusturulemedi/bozuk"],
    [".doc", OLE, "pdf_donusturulemedi/doc_bicimi"],
    ["word/document.xml'siz zip", zipYap([{ ad: "bulten.doc", veri: OLE }]), "pdf_donusturulemedi/zip_bicimi"],
    ["yalnız sonu word/document.xml olan ad", zipYap([{ ad: "x/word/document.xml", veri: belgeXml(paragraf("a")) }]), "pdf_donusturulemedi/zip_bicimi"],
    ["boş zip", zipYap([]), "pdf_donusturulemedi/zip_bicimi"],
    ["bozuk DOCX", docxYap(["metin"]).slice(0, 200), "pdf_donusturulemedi/docx_bozuk"],
    ["32 MiB'ı aşan XML", docxXml("", { sikisik: sisirilmisDeflate(33), merkez: { boy: 1 } }), "pdf_donusturulemedi/docx_cok_buyuk"],
    ["HTML hata sayfası", kodla("\ufeff\r\n <!DOCTYPE html><html><body>Hata</body></html>"), "ayristirma/belge_html"],
    ["doctype'sız HTML", kodla("<HTML lang='tr'><head></head></HTML>"), "ayristirma/belge_html"],
    ["yorumla başlayan HTML", kodla("<!-- hata --><html></html>"), "ayristirma/belge_html"],
    ["XHTML", kodla('<?xml version="1.0"?>\n<html xmlns="http://www.w3.org/1999/xhtml"></html>'), "ayristirma/belge_html"],
    ["HTML olmayan XML", kodla('<?xml version="1.0"?><hata/>'), "ayristirma/belge_turu_bilinmiyor"],
    ["html ile başlayan başka öge", kodla("<htmlx/>"), "ayristirma/belge_turu_bilinmiyor"],
    ["düz metin", kodla("PK ile başlayan düz metin"), "ayristirma/belge_turu_bilinmiyor"],
    ["PDF imzası 1.024 bayttan sonra", birlestir(new Uint8Array(1020).fill(0x20), pdf("metin_katmanli")), "ayristirma/belge_turu_bilinmiyor"],
    ["PDF imzası geçen HTML", kodla("<html>%PDF-1.7</html>"), "ayristirma/belge_html"],
    ["PDF imzası geçen zip", zipYap([{ ad: "%PDF-1.7", veri: "x" }]), "pdf_donusturulemedi/zip_bicimi"],
    ["PDF imzası geçen .doc", birlestir(OLE, kodla("%PDF-1.7")), "pdf_donusturulemedi/doc_bicimi"],
    ["RTF", kodla("{\\rtf1 metin}"), "ayristirma/belge_turu_bilinmiyor"],
    ["boş gövde", new Uint8Array(0), "ayristirma/belge_turu_bilinmiyor"],
  ])("%s", async (_ad, b, beklenen) => {
    expect(await hata(belgeMetni(b, []))).toBe(beklenen);
  });

  test("4 milyon karakteri aşan metin verilmez; sınırdaki metin verilir", async () => {
    expect(BELGE_METIN_AZAMI_KARAKTER).toBe(4 * 1024 * 1024);
    // İki satır ve aralarındaki satır sonu: toplam tam sınır.
    const yari = "a".repeat(BELGE_METIN_AZAMI_KARAKTER / 2);
    expect((await belgeMetni(docxYap([yari, yari.slice(1)]), [])).metin.length).toBe(BELGE_METIN_AZAMI_KARAKTER);
    expect(await hata(belgeMetni(docxYap([yari, yari]), []))).toBe("ayristirma/belge_metni_cok_buyuk");
  });

  test("4 milyon karakter sınırı PDF metninde de geçerlidir", async () => {
    vi.mocked(pdfMetne).mockResolvedValueOnce("a".repeat(BELGE_METIN_AZAMI_KARAKTER)).mockResolvedValueOnce("a".repeat(BELGE_METIN_AZAMI_KARAKTER + 1));
    expect((await belgeMetni(pdf("metin_katmanli"), [])).metin.length).toBe(BELGE_METIN_AZAMI_KARAKTER);
    expect(await hata(belgeMetni(pdf("metin_katmanli"), []))).toBe("ayristirma/belge_metni_cok_buyuk");
  });

  test("hata iletisi belge içeriği taşımaz", async () => {
    for (const b of [docxXml(belgeXml("<w:p><w:r><w:t>&gizli_icerik;</w:t></w:r></w:p>")), kodla("<html>gizli_icerik</html>"), kodla("gizli_icerik")]) {
      const h = await belgeMetni(b, []).then(
        () => null,
        (e: unknown) => e as AdaptorHatasi,
      );
      expect(h).toBeInstanceOf(AdaptorHatasi);
      expect(`${h!.message} ${String(h!.cause)}`).not.toContain("gizli_icerik");
    }
  });
});
