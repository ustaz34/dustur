// DOCX'te büyük resim: hangi çizim resimdir, boyu nereden okunur, hangi sayfaya göre büyüktür. Ölçütün sayıları PDF'inkidir (`src/kaynak/pdf-resim.ts`). Belgeler sentetiktir.

import { describe, expect, test } from "vitest";

import { GOVDE_RESIM_UYARISI } from "../../src/govde-resim";
import { belgeMetni } from "../../src/kaynak/belge-metni";
import { BelgeXmlOkuyucu, docxMetne, docxOku } from "../../src/kaynak/docx";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { belgeXml, cizim, docxXml, eskiResim, p, paragraf, RESIM } from "../yardimci/docx-yap";

const A4_YARISI = 10.5; // cm

/** `sectPr`: son bölümün ayarları. Olağanı boş `<w:sectPr/>`dır: sayfa boyu yazmaz. */
const belge = (govde: string, sectPr = "<w:sectPr/>"): string => belgeXml(govde).replace("<w:sectPr/>", sectPr);
const sayfa = (en: number | string, boy: number | string, ek = ""): string => `<w:sectPr><w:pgSz w:w="${en}" w:h="${boy}"/>${ek}</w:sectPr>`;
const DIK = sayfa(11_906, 16_838);
const YATIK = sayfa(16_838, 11_906);

/** Resim ve büyük resim sayısı. Aynı XML tek karakterlik parçalarla da okunur: öznitelik her yerinden bölünmüş olur, sonuç değişmemelidir. */
async function say(xml: string): Promise<[resim: number, buyuk: number]> {
  const { resim, buyukResim, metin, gomulu, yerler } = await docxOku(docxXml(xml));
  const okuyucu = new BelgeXmlOkuyucu();
  for (const c of xml) okuyucu.besle(c);
  expect([okuyucu.bitir(), okuyucu.resim, okuyucu.buyukResim, okuyucu.gomulu, okuyucu.yerler]).toEqual([metin, resim, buyukResim, gomulu, yerler]);
  const uyarilar: string[] = [];
  await docxMetne(docxXml(xml), uyarilar).catch(() => undefined);
  expect(uyarilar).toEqual(buyukResim > 0 ? [GOVDE_RESIM_UYARISI] : []);
  return [resim, buyukResim];
}
const YOK = [0, 0];
const KUCUK = [1, 0];
const BUYUK = [1, 1];

describe("boy: resim sayfanın yarısından geniş mi", () => {
  test.each<[string, string, number[]]>([
    ["metin alanını dolduran resim", cizim(16, 9), BUYUK],
    ["dar logo", cizim(3, 3), KUCUK],
    ["tam yarısı", cizim(A4_YARISI, 5), BUYUK],
    ["yarısından biraz dar", cizim(A4_YARISI - 0.01, 5), KUCUK],
    ["geniş ama satırdan ince (ayraç çizgisi)", cizim(16, 0.5), KUCUK],
    ["geniş, bir satırdan yüksek", cizim(16, 0.6), BUYUK],
    ["dar ama sayfanın dörtte birini kaplıyor", cizim(9, 17.5), BUYUK],
    ["dar, sayfanın dörtte birinden az", cizim(9, 17), KUCUK],
  ])("%s", async (_ad, resim, beklenen) => {
    expect(await say(belge(paragraf("metin") + p(resim)))).toEqual(beklenen);
  });

  test("dönen metin aynıdır; uyarı metnin yanındadır", async () => {
    const uyarilar: string[] = [];
    expect(await docxMetne(docxXml(belge(paragraf("önce") + p(cizim(16, 9)) + paragraf("sonra"))), uyarilar)).toBe("önce\nsonra");
    expect(uyarilar).toEqual([GOVDE_RESIM_UYARISI]);
  });

  test("çok resim tek uyarıdır", async () => {
    expect(await say(belge(p(cizim(16, 9), cizim(3, 3), cizim(12, 9))))).toEqual([3, 2]);
  });

  test.each<[string, string, number[]]>([
    ["wp:extent yok", cizim(0, 0, RESIM, ""), BUYUK],
    ["cx yok", cizim(0, 0, RESIM, '<wp:extent cy="360000"/>'), BUYUK],
    ["cx sayı değil", cizim(0, 0, RESIM, '<wp:extent cx="genis" cy="3600000"/>'), BUYUK],
    ["cx eksi", cizim(0, 0, RESIM, '<wp:extent cx="-5" cy="3600000"/>'), BUYUK],
    ["sıfır", cizim(0, 0), BUYUK],
    ["eni okunmuyor ama satırdan ince", cizim(0, 0, RESIM, '<wp:extent cy="36000"/>'), KUCUK],
    ["boyu okunmuyor, eni dar", cizim(0, 0, RESIM, '<wp:extent cx="720000"/>'), KUCUK],
    ["boyu okunmuyor, eni sayfanın üçte biri", cizim(0, 0, RESIM, '<wp:extent cx="2520000"/>'), BUYUK],
    ["boş w:drawing", "<w:r><w:drawing/></w:r>", BUYUK],
    ["birimli ölçü (strict)", cizim(0, 0, RESIM, '<wp:extent cx="3cm" cy="20mm"/>'), KUCUK],
    ["ad alanı bildirimi ölçü sayılmaz", cizim(0, 0, RESIM, '<wp:extent cx="720000" cy="720000" xmlns:cx="http://ornek.invalid/99"/>'), KUCUK],
    ["ölçü yalnız wp:extent'ten: a:ext başka ögedir", cizim(16, 9, `${RESIM.replace("<pic:spPr/>", '<pic:spPr><a:xfrm><a:ext cx="1" cy="1"/></a:xfrm></pic:spPr>')}`), BUYUK],
  ])("okunamayan boy sayfa boyu sayılır: %s", async (_ad, resim, beklenen) => {
    expect(await say(belge(p(resim)))).toEqual(beklenen);
  });
});

describe("sayfa eni: bölümün sonundaki w:pgSz", () => {
  const on = p(cizim(12, 5)); // A4'te büyük, yatık A4'te değil
  const bolumSonu = (sectPr: string, ...kosular: string[]): string => `<w:p><w:pPr>${sectPr}</w:pPr>${kosular.join("")}</w:p>`;
  test.each<[string, string, number[]]>([
    ["dik sayfa", belge(on, DIK), BUYUK],
    ["yatık sayfa", belge(on, YATIK), KUCUK],
    ["w:pgSz yok: A4", belge(on, "<w:sectPr><w:cols/></w:sectPr>"), BUYUK],
    ["w:sectPr yok: A4", belge(on, ""), BUYUK],
    ["en okunmuyor: A4", belge(on, sayfa("genis", 11_906)), BUYUK],
    ["birimli ölçü (strict)", belge(on, sayfa("29.7cm", "21cm")), KUCUK],
    ["w:pgSz ayrı kapanıyor", belge(on, YATIK.replace("/></w:sectPr>", "></w:pgSz></w:sectPr>")), KUCUK],
    ["izlenen eski sayfa boyu sayılmaz", belge(on, sayfa(16_838, 11_906, `<w:sectPrChange>${DIK}</w:sectPrChange>`)), KUCUK],
    ["yatık bölüm, ardından dik bölüm", belge(on + bolumSonu(YATIK) + paragraf("son"), DIK), KUCUK],
    ["dik bölüm, ardından yatık bölüm", belge(on + bolumSonu(DIK) + paragraf("son"), YATIK), BUYUK],
    ["dik bölümün ardından yatık bölümdeki resim", belge(paragraf("ilk") + bolumSonu(DIK) + on, YATIK), KUCUK],
    ["ayar paragrafın başında yazılır: o paragrafın resmi önceki bölümündür", belge(bolumSonu(YATIK, cizim(12, 5)) + paragraf("son"), DIK), KUCUK],
    ["o paragrafın metin kutusu bölümü bitirmez", belge(bolumSonu(YATIK, `<w:r><w:txbxContent>${paragraf("kutu")}</w:txbxContent></w:r>`, cizim(12, 5)) + paragraf("son"), DIK), KUCUK],
    // Bölüm sonunun paragraf işareti gizli, silinmiş ya da taşınmış olabilir (`w:pPr` içinde `w:rPr`, `w:sectPr`den önce gelir): bölüm yine orada biter.
    ...["<w:vanish/>", "<w:del/>", "<w:moveFrom/>", "<w:rPrChange><w:rPr><w:vanish/></w:rPr></w:rPrChange>"].flatMap((isaret): [string, string, number[]][] => [
      [`bölüm sonunun işareti ${isaret}: dikten yatığa`, belge(on + bolumSonu(`<w:rPr>${isaret}</w:rPr>${DIK}`) + paragraf("son"), YATIK), BUYUK],
      [`bölüm sonunun işareti ${isaret}: yatıktan dike`, belge(on + bolumSonu(`<w:rPr>${isaret}</w:rPr>${YATIK}`) + paragraf("son"), DIK), KUCUK],
    ]),
    ["bölüm sonu paragrafındaki gizli koşu bölümü örtmez", belge(on + bolumSonu(DIK, "<w:r><w:rPr><w:vanish/></w:rPr><w:t>gizli</w:t></w:r>") + paragraf("son"), YATIK), BUYUK],
    ["yazı kutusunun içindeki bölüm ayarı sayfanın değildir", belge(on + p(`<w:r><w:txbxContent>${bolumSonu(YATIK)}</w:txbxContent></w:r>`), DIK), BUYUK],
    ["bölüm sonu paragrafının kutusundaki bölüm ayarı onunkini ezmez", belge(bolumSonu(DIK, `<w:r><w:txbxContent>${bolumSonu(YATIK)}</w:txbxContent></w:r>`, cizim(12, 5)) + paragraf("son"), YATIK), BUYUK],
    ["içerik denetimindeki (w:sdt) bölüm sonu geçerlidir", belge(`<w:sdt><w:sdtContent>${on}${bolumSonu(YATIK)}</w:sdtContent></w:sdt>${paragraf("son")}`, DIK), KUCUK],
    ["yazı veren koldan sonraki kolun bölüm ayarı okunmaz", belge(`${on}<mc:AlternateContent><mc:Choice>${paragraf("yazı")}</mc:Choice><mc:Fallback>${bolumSonu(YATIK)}</mc:Fallback></mc:AlternateContent>`, DIK), BUYUK],
    ["sonraki bölüm öncekinin boyunu almaz", belge(bolumSonu(YATIK) + on, "<w:sectPr/>"), BUYUK],
    // Bölümü yalnız gövdenin kendisi ve gövdedeki paragraf taşır; başka yerdeki ayar sayfa boyunu değiştirmez.
    ["tablo hücresindeki bölüm ayarı", belge(`${on}<w:tbl><w:tr><w:tc>${bolumSonu(YATIK)}</w:tc></w:tr></w:tbl>`, DIK), BUYUK],
    ["tablodan sonraki bölüm sonu geçerlidir", belge(`${on}<w:tbl><w:tr><w:tc>${paragraf("hücre")}</w:tc></w:tr></w:tbl>${bolumSonu(YATIK)}`, DIK), KUCUK],
    ["paragraf biçiminin izlenen eski hâlindeki bölüm ayarı", belge(`${on}<w:p><w:pPr><w:pPrChange><w:pPr>${YATIK}</w:pPr></w:pPrChange></w:pPr></w:p>`, DIK), BUYUK],
    ["izlenen eski hâlin ardından gelen gerçek bölüm sonu", belge(`${on}<w:p><w:pPr><w:pPrChange><w:pPr/></w:pPrChange>${YATIK}</w:pPr></w:p>`, DIK), KUCUK],
    ["paragrafın, koşunun ya da içerik denetiminin içindeki bölüm ayarı", belge(`${on}<w:p>${YATIK}<w:r>${YATIK}</w:r></w:p><w:sdt><w:sdtContent>${YATIK}</w:sdtContent></w:sdt>`, DIK), BUYUK],
    ["bölüm ayarının dışındaki sayfa boyu", belge(`${on}<w:p><w:pgSz w:w="16838" w:h="11906"/></w:p>`, "<w:sectPr/>"), BUYUK],
    ["akıl dışı sayfa boyu: A4", belge(on, sayfa(1_000_000_000, 1_000_000_000)), BUYUK],
    ["Word'ün en büyük sayfası geçerlidir", belge(on, sayfa(31_680, 31_680)), KUCUK],
    ["ondan büyüğü okunamamış sayılır", belge(on, sayfa(31_681, 31_681)), BUYUK],
  ])("%s", async (_ad, xml, beklenen) => {
    expect(await say(xml)).toEqual(beklenen);
  });
});

describe("hangi çizim resimdir", () => {
  const kutu = (ic: string, dolgu = ""): string => `<wps:wsp><wps:spPr>${dolgu}</wps:spPr><wps:txbx><w:txbxContent>${ic}</w:txbxContent></wps:txbx></wps:wsp>`;
  const icCizim = (c: string): string => /<wp:inline>.*<\/wp:inline>/.exec(c)![0];
  /** Bir `w:drawing` içinde birden çok `wp:inline`. */
  const ikili = (ilk: string, ...digerleri: string[]): string => ilk.replace("</w:drawing>", `${digerleri.map(icCizim).join("")}</w:drawing>`);
  const grup = (...ic: string[]): string => `<wpg:wgp>${ic.join("")}</wpg:wgp>`;
  test.each<[string, string, number[]]>([
    ["yazı kutusu: yazısı okunur, resim değildir", cizim(16, 9, kutu(paragraf("kutu"))), YOK],
    ["çizgi, dikdörtgen", cizim(16, 9, "<wps:wsp><wps:spPr/></wps:wsp>"), YOK],
    ["resimle doldurulmuş şekil", cizim(16, 9, kutu(paragraf("kutu"), '<a:blipFill><a:blip r:embed="rId9"/></a:blipFill>')), BUYUK],
    ["geniş kutunun içinde dar logo: ölçü logonundur", cizim(16, 9, kutu(p(cizim(3, 3)))), KUCUK],
    ["dar kutunun içinde geniş resim", cizim(5, 5, kutu(p(cizim(16, 9)))), BUYUK],
    ["gruptaki kutunun logosu kendi, grubun resmi grubun ölçüsündedir", cizim(16, 9, grup(kutu(p(cizim(3, 3))), RESIM)), [2, 1]],
    ["grup: içindeki resim grubun enindedir", cizim(16, 9, grup(kutu(paragraf("kutu")), RESIM, RESIM)), BUYUK],
    ["bir w:drawing içinde önce büyük, sonra küçücük çizim: ikisi ayrı ölçülür", ikili(cizim(16, 20), cizim(0.1, 0.1)), [2, 1]],
    ["önce küçücük, sonra büyük", ikili(cizim(0.1, 0.1), cizim(16, 20)), [2, 1]],
    ["bir w:drawing içinde şekil ve resim: şekil sayılmaz", ikili(cizim(16, 20, "<wps:wsp/>"), cizim(3, 3)), KUCUK],
    ["önce resim, sonra şekil: şekil sayılmaz", ikili(cizim(3, 3), cizim(16, 20, "<wps:wsp/>")), KUCUK],
    ["önce şekil, sonra tanınmayan çizim: çizim sayılır", ikili(cizim(3, 3, "<wps:wsp/>"), cizim(16, 20, "<x:y/>")), BUYUK],
    ["bir çizimin iki ölçüsünden büyüğü geçerlidir", cizim(16, 20).replace("<wp:docPr", '<wp:extent cx="1" cy="1"/><wp:docPr'), BUYUK],
    ["sayfaya sabitlenmiş (wp:anchor)", cizim(3, 3).replaceAll("wp:inline", "wp:anchor"), KUCUK],
    ["resimsiz grup", cizim(16, 9, grup(kutu(paragraf("bir")), kutu(paragraf("iki")))), YOK],
    ["grafik: yazısı ayrı dosyadadır", cizim(16, 9, '<c:chart r:id="rId9"/>'), BUYUK],
    ["SmartArt", cizim(16, 9, '<dgm:relIds r:dm="rId9"/>'), BUYUK],
    ["grupta grafik", cizim(16, 9, grup('<c:chart r:id="rId9"/>')), BUYUK],
    ["grupta SmartArt", cizim(16, 9, grup('<dgm:relIds r:dm="rId9"/>')), BUYUK],
    ["grupta el yazısı", cizim(16, 9, grup('<w14:contentPart r:id="rId9"/>')), BUYUK],
  ])("%s", async (_ad, resim, beklenen) => {
    expect(await say(belge(p(resim)))).toEqual(beklenen);
  });

  test("öneksiz w ad alanında da görülür", async () => {
    const xml = belge(p(cizim(16, 9)), DIK).replaceAll("<w:", "<").replaceAll("</w:", "</").replace('xmlns:w="', 'xmlns="');
    expect(await say(xml)).toEqual(BUYUK);
  });
});

describe("metin kuralıyla aynı: okunmayan yerdeki resim sayılmaz", () => {
  const genis = cizim(16, 9);
  const kollar = (...k: readonly [string, string][]): string => `<mc:AlternateContent>${k.map(([ad, ic]) => `<mc:${ad}>${ic}</mc:${ad}>`).join("")}</mc:AlternateContent>`;
  test.each<[string, string, number[]]>([
    ["silinmiş", p(`<w:del>${genis}</w:del>`), YOK],
    ["taşındığı eski yer", p(`<w:moveFrom>${genis}</w:moveFrom>`), YOK],
    ["taşındığı yeni yer", p(`<w:moveTo>${genis}</w:moveTo>`), BUYUK],
    ["eklenmiş", p(`<w:ins>${genis}</w:ins>`), BUYUK],
    ["gizli koşu", p(genis.replace("<w:r>", "<w:r><w:rPr><w:vanish/></w:rPr>")), YOK],
    ["silinenin ardındaki resim sayılır", p(`<w:del>${genis}</w:del>`, genis), BUYUK],
    ["önceki kol yazı verdi: sonraki kolun resmi aynı içeriğin öbür yazımıdır", p(kollar(["Choice", `<w:r><w:t>yazı</w:t></w:r>`], ["Fallback", genis])), YOK],
    ["önceki kol resim verdi: sonrakinin ölçüsüz resmi sayılmaz", p(kollar(["Choice", cizim(3, 3)], ["Fallback", eskiResim("")])), KUCUK],
    ["üç kol: ilk resim veren", p(kollar(["Choice", cizim(3, 3)], ["Choice", ""], ["Fallback", genis])), KUCUK],
    ["önceki kol boş: yedeğin resmi sayılır", p(kollar(["Choice", ""], ["Fallback", genis])), BUYUK],
    ["art arda: öncekinin resmi sonrakinin yedeğini kapatmaz", p(kollar(["Choice", cizim(3, 3)], ["Fallback", ""]), kollar(["Choice", ""], ["Fallback", genis])), [2, 1]],
    ["sayılmayan kolun içindeki iç içe çizim dıştakine yazılmaz", p(cizim(16, 9, `<wps:wsp><w:txbxContent>${p(kollar(["Choice", cizim(3, 3)], ["Fallback", cizim(3, 3)]))}</w:txbxContent></wps:wsp>`)), KUCUK],
  ])("%s", async (_ad, govde, beklenen) => {
    expect(await say(belge(govde))).toEqual(beklenen);
  });

  test("önceki kolda resim varken yedeğin yazısı yine okunur", async () => {
    const { metin, resim } = await docxOku(docxXml(belge(p(kollar(["Choice", cizim(3, 3)], ["Fallback", "<w:r><w:t>yedek yazı</w:t></w:r>"])))));
    expect([metin, resim]).toEqual(["yedek yazı", 1]);
  });
});

describe("eski resim (VML)", () => {
  const stil = (s: string): string => eskiResim(`id="_x0000_i1025" type="#_x0000_t75" style="${s}"`);
  test.each<[string, string, number[]]>([
    ["pt", stil("width:451.3pt;height:300pt"), BUYUK],
    ["pt, dar", stil("width:85.05pt;height:85.05pt"), KUCUK],
    ["in", stil("width:6.27in;height:4in"), BUYUK],
    ["in, dar", stil("width:1in;height:1in"), KUCUK],
    ["cm, dar", stil("width:10cm;height:4cm"), KUCUK],
    ["mm, dar", stil("width:100mm;height:40mm"), KUCUK],
    ["pc", stil("width:25pc;height:10pc"), BUYUK],
    ["pc, dar", stil("width:24pc;height:10pc"), KUCUK],
    ["px", stil("width:400px;height:200px"), BUYUK],
    ["birimsiz: piksel", stil("width:390;height:200"), KUCUK],
    ["büyük harf ve boşluk", stil(" WIDTH : 85 PT ; HEIGHT : 85PT "), KUCUK],
    ["adında width geçen alan ölçü değildir", stil("width:85pt;height:85pt;mso-width-percent:1000;mso-width-relative:page"), KUCUK],
    ["bilinmeyen birim", stil("width:9em;height:9em"), BUYUK],
    ["ayraç çizgisi: eni sıfır, satırdan ince", stil("width:0;height:1.5pt"), KUCUK],
    ["yüzde", stil("width:20%;height:10%"), BUYUK],
    ["ölçü yok", stil("position:absolute"), BUYUK],
    ["style yok", eskiResim('id="x"'), BUYUK],
    ["resimsiz şekil", eskiResim('style="width:451pt;height:300pt"', ""), YOK],
    ["yazı kutusu", eskiResim('style="width:451pt;height:300pt"', `<v:textbox><w:txbxContent>${paragraf("kutu")}</w:txbxContent></v:textbox>`), YOK],
    ["geniş yazı kutusunda dar logo", eskiResim('style="width:451pt;height:300pt"', `<v:textbox><w:txbxContent>${p(stil("width:85pt;height:85pt"))}</w:txbxContent></v:textbox>`), KUCUK],
  ])("%s", async (_ad, resim, beklenen) => {
    expect(await say(belge(p(resim)))).toEqual(beklenen);
  });

  const pict = (ic: string, ad = "pict"): string => `<w:r><w:${ad}>${ic}</w:${ad}></w:r>`;
  const IMG = '<v:imagedata r:id="rId9"/>';
  test.each<[string, string, number[]]>([
    ["önce şekil türü yazılır", pict(`<v:shapetype id="_x0000_t75" coordsize="21600,21600"><v:path/></v:shapetype><v:shape style="width:85pt;height:85pt">${IMG}</v:shape>`), KUCUK],
    ["grup: içteki birimsiz ölçü değil grubun eni", pict(`<v:group style="width:85pt;height:85pt" coordsize="9000,9000"><v:shape style="width:8000;height:8000">${IMG}</v:shape></v:group>`), KUCUK],
    ["geniş grup", pict(`<v:group style="width:451pt;height:85pt"><v:shape style="width:10;height:10">${IMG}</v:shape></v:group>`), BUYUK],
    ["bir w:pict içinde iki şekil ayrı ölçülür", pict(`<v:shape style="width:85pt;height:85pt">${IMG}</v:shape><v:shape style="width:451pt;height:85pt">${IMG}</v:shape>`), [2, 1]],
    ["gömülü nesnenin önizlemesi (w:object)", pict(`<v:shape style="width:451pt;height:300pt">${IMG}</v:shape><o:OLEObject r:id="rId8"/>`, "object"), BUYUK],
  ])("%s", async (_ad, resim, beklenen) => {
    expect(await say(belge(p(resim)))).toEqual(beklenen);
  });

  // Word, VML yedeğine çizimin kopyasını yazar (`o:gfxdata`, yüzlerce KB olabilir): belge bozuk sayılmaz.
  test("style'dan sonraki çok uzun öznitelik ölçüyü bozmaz; style'ı örten öznitelikte ölçü okunamaz", async () => {
    const uzun = `o:gfxdata="${"UEsDBBQABgAI".repeat(20_000)}"`;
    expect(await say(belge(paragraf("metin") + p(eskiResim(`style="width:85pt;height:85pt" ${uzun}`))))).toEqual(KUCUK);
    expect(await say(belge(paragraf("metin") + p(eskiResim(`${uzun} style="width:85pt;height:85pt"`))))).toEqual(BUYUK);
    // Sınır, etiketin kaç parçada geldiğine bağlı değildir (`say` iki türlü okur).
    expect(await say(belge(paragraf("metin") + p(eskiResim(`o:x="${"a".repeat(16 * 1024)}" style="width:85pt;height:85pt"`))))).toEqual(BUYUK);
    expect(await say(belge(paragraf("metin") + p(eskiResim(`o:x="${"a".repeat(16_000)}" style="width:85pt;height:85pt"`))))).toEqual(KUCUK);
  });
});

describe("metni olmayan belge", () => {
  const sonuc = async (xml: string): Promise<[string, string[]]> => {
    const uyarilar: string[] = [];
    try {
      await belgeMetni(docxXml(xml), uyarilar);
    } catch (h) {
      return [h instanceof AdaptorHatasi ? `${h.sebep}/${h.ayrinti}` : String(h), uyarilar];
    }
    return ["hata yok", uyarilar];
  };

  test("büyük resim varsa uyarı hatadan önce yazılmıştır", async () => {
    expect(await sonuc(belge(p(cizim(17, 24))))).toEqual(["pdf_donusturulemedi/metin_katmani_yok", [GOVDE_RESIM_UYARISI]]);
  });

  test.each<[string, string, string]>([
    ["boş belge", belge("<w:p/>"), "pdf_donusturulemedi/metin_katmani_yok"],
    ["yalnız dar logo", belge(p(cizim(3, 3))), "pdf_donusturulemedi/metin_katmani_yok"],
    ["büyük resimli ama bozuk", belge(p(cizim(17, 24))).slice(0, -10), "pdf_donusturulemedi/docx_bozuk"],
  ])("%s: uyarı yok", async (_ad, xml, beklenen) => {
    expect(await sonuc(xml)).toEqual([beklenen, []]);
  });
});

describe("küçük resimlerin toplamı: aralarında bir sayfanın «az metni»nden az yazı varsa aynı sayfada sayılırlar", () => {
  const PARCA = cizim(8, 14); // A4'ün %18'i
  const harf = (n: number): string => paragraf("a ".repeat(n));
  const tablo = (...hucreler: string[]): string => `<w:tbl><w:tr>${hucreler.map((h) => `<w:tc><w:tcPr/>${h}</w:tc>`).join("")}</w:tr></w:tbl>`;
  const kosu = (ic: string): string => `<w:r>${ic}</w:r>`;
  const amblem = cizim(3, 3); // A4'ün %1,4'ü
  const IKI = [2, 1];

  test.each<[string, string, number[]]>([
    ["yan yana iki görsel", p(PARCA, PARCA), IKI],
    ["2×2 parçalı tarama", p(cizim(10, 14), cizim(10, 14)) + p(cizim(10, 14), cizim(10, 14)), [4, 2]],
    ["sayfayı dolduran 50 ince şerit", p(cizim(21, 0.59)).repeat(50), [50, 3]],
    ["tablo hücrelerine dağılmış", tablo(p(PARCA), p(PARCA)), IKI],
    ["tablo satırlarına dağılmış", tablo(p(PARCA)) + tablo(p(PARCA)), IKI],
    ["arada boş paragraf, satır sonu, sekme ve boşluk", p(PARCA) + "<w:p/>" + paragraf(" ".repeat(5_000)) + p(kosu("<w:br/><w:tab/>")) + p(PARCA), IKI],
    ["arada alt yazı", p(PARCA) + paragraf("Görsel 1") + p(PARCA) + paragraf("Görsel 2"), IKI],
    ["arada 999 harf", p(PARCA) + harf(999) + p(PARCA), IKI],
    ["arada 1.000 harf", p(PARCA) + harf(1_000) + p(PARCA), [2, 0]],
    ["eski (VML) parçalar", p(eskiResim('style="width:8cm;height:14cm"'), eskiResim('style="width:8cm;height:14cm"')), IKI],
    ["bir w:drawing içinde iki çizim", p(PARCA.replace("</wp:inline>", `</wp:inline>${/<wp:inline>.*<\/wp:inline>/.exec(PARCA)![0]}`)), IKI],
    ["arada bölüm sonu", p(PARCA) + `<w:p><w:pPr>${DIK.replace("<w:pgSz", '<w:type w:val="continuous"/><w:pgSz')}</w:pPr></w:p>` + p(PARCA), IKI],
    ["üçü 0, 400 ve 800. harfte", p(cizim(6, 10.5)) + (harf(400) + p(cizim(6, 10.5))).repeat(2), [3, 1]],
    ["üçü 0, 600 ve 1.200. harfte: hiçbir sayfada üçü birden olamaz", p(cizim(6, 10.5)) + (harf(600) + p(cizim(6, 10.5))).repeat(2), [3, 0]],
    ["bulunan küme kapanır: üçüncüsü yalnızdır", p(PARCA, PARCA, PARCA), [3, 1]],
    ["silinmiş parça toplanmaz", p(PARCA, `<w:del>${PARCA}</w:del>`), KUCUK],
    ["büyük resim kümeye katılmaz", p(cizim(16, 9), PARCA), IKI],
  ])("%s", async (_ad, govde, beklenen) => {
    expect(await say(belge(paragraf("önce") + govde))).toEqual(beklenen);
  });

  // Ters yön: PDF'te de sayfanın dörtte birini bulmayan küçük resimler belgeyi eksik yapmaz.
  test.each<[string, string, number]>([
    ["yan yana altı kurum amblemi (4×4 cm)", p(cizim(4, 4).repeat(6)), 6],
    ["dörtte birin hemen altı", p(amblem.repeat(17)), 17],
    ["her kararın başında bir amblem", (p(amblem) + harf(100)).repeat(200), 200],
    ["her sayfada bir ürün görseli", (p(cizim(8, 14)) + harf(1_500)).repeat(40), 40],
    ["yüzlerce ayraç çizgisi", (p(cizim(16, 0.05)) + harf(20)).repeat(300), 300],
  ])("uyarı vermez: %s", async (_ad, govde, adet) => {
    expect(await say(belge(govde))).toEqual([adet, 0]);
  });
  test("dörtte biri bulan amblemler uyarı verir", async () => expect(await say(belge(p(amblem.repeat(18))))).toEqual([18, 1]));

  test("pay, resmin kendi bölümünün sayfasına göredir", async () => {
    const govde = p(PARCA, PARCA);
    expect(await say(belge(govde, sayfa(23_811, 16_838)))).toEqual([2, 0]); // A3
    expect(await say(belge(govde, DIK))).toEqual(IKI);
  });
});

test("büyük resimlerin ve kümelerin ölçüsü, payı ve metindeki yeri", async () => {
  const xml = belge(p(cizim(16, 9)) + paragraf("bir") + paragraf("iki") + p(cizim(8, 14), cizim(3, 3), cizim(8, 14)) + p("<w:r><w:t>üç</w:t></w:r>", cizim(0, 0)));
  const { metin, yerler } = await docxOku(docxXml(xml));
  expect(metin).toBe("bir\niki\nüç");
  expect(yerler.map((y) => [y.adet, y.en / 360_000, y.boy / 360_000, Math.round(y.pay * 1_000), metin.slice(0, y.yer)])).toEqual([
    [1, 16, 9, 231, ""],
    [3, NaN, NaN, 374, "bir\niki\n"],
    [1, NaN, NaN, 1_000, "bir\niki\nüç"],
  ]);
  expect((await docxOku(docxXml(belge(p(cizim(16, 9)).repeat(200))))).yerler).toHaveLength(50); // yalnız ölçüm içindir, bellekte birikmez
});

describe("okunmayan gömülü belge büyük resim gibi uyarı verir", () => {
  test.each<[string, string, number]>([
    ["w:altChunk", '<w:altChunk r:id="rId5"/>', 1],
    ["w:subDoc", p('<w:subDoc r:id="rId5"/>'), 1],
    ["ikisi", `<w:altChunk r:id="rId5"><w:altChunkPr/></w:altChunk>${p('<w:subDoc r:id="rId6"/>')}`, 2],
    ["silinmiş w:subDoc", p('<w:del><w:subDoc r:id="rId5"/></w:del>'), 0],
  ])("%s", async (_ad, govde, adet) => {
    const xml = docxXml(belge(paragraf("metin") + govde));
    expect(await docxOku(xml)).toMatchObject({ gomulu: adet, resim: 0, buyukResim: 0 });
    const uyarilar: string[] = [];
    expect(await docxMetne(xml, uyarilar)).toBe("metin");
    expect(uyarilar).toEqual(adet > 0 ? [GOVDE_RESIM_UYARISI] : []);
  });
});

test("bir bölümde 10.000 resim ölçülür; sonrakiler ölçülmez, büyük sayılır", async () => {
  const dar = cizim(0.1, 0.1);
  expect(await docxOku(docxXml(belge(p(dar.repeat(10_000)))))).toMatchObject({ resim: 10_000, buyukResim: 0 });
  expect(await docxOku(docxXml(belge(p(dar.repeat(10_002)))))).toMatchObject({ resim: 10_002, buyukResim: 2 });
  const bolum = `<w:p><w:pPr>${DIK}</w:pPr>${dar.repeat(6_000)}</w:p>`;
  expect(await docxOku(docxXml(belge(bolum + bolum)))).toMatchObject({ resim: 12_000, buyukResim: 0 }); // sınır bölüm başınadır
});

test("üst ve alt bilgi ayrı dosyadadır: belge onları göstermekle uyarı almaz", async () => {
  expect(await say(belge(paragraf("metin"), `<w:sectPr><w:headerReference w:type="default" r:id="rId6"/><w:footerReference w:type="default" r:id="rId7"/><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>`))).toEqual(YOK);
});
