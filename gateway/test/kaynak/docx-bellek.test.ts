// DOCX okuyucusunun belleği: XML akarken okunur, okunan parçalar bellekte KALMAZ. V8'de uzun dizginin dilimi (`slice`, değişiklik yapmayan `trim` ve `replace` de) bütün dizgiyi yaşatır: çıkan metin düz kopya olmazsa
// parçasından tek satırı kalan XML'in hepsi yaşar (ölçüldü: 31 MiB XML'de 66,9 MB; metnin kendisi ≈ 4 MB). Node'da koşar (çöp toplama elle çağrılır); süre ölçmez. Metin sentetiktir.

import v8 from "node:v8";
import vm from "node:vm";

import { expect, test } from "vitest";

import { BelgeXmlOkuyucu } from "../../src/kaynak/docx";
import { belgeXml, cizim, eskiResim } from "../yardimci/docx-yap";

const MB = 1e6;
const XML_BOYU = 31 * 1024 * 1024;
const [BAS, SON] = belgeXml("|").split("|") as [string, string];
const BICIM = '<w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>';
const PARCA_METNI = "Sentetik tanıtımın durdurulması görüşüldü. ";
const KOSU = `<w:r w:rsidRPr="00A12B34">${BICIM}<w:t xml:space="preserve">${PARCA_METNI}</w:t></w:r>`;
const PARAGRAF = `<w:p w:rsidR="00A12B34" w:rsidRDefault="00A12B34" w:rsidP="00C56D78"><w:pPr><w:jc w:val="both"/>${BICIM}</w:pPr>${KOSU}</w:p>`;

const SEYREK = '<w:proofErr w:type="spellStart"/>';

test.each([
  ["Word benzeri, çok paragraf", BAS, PARAGRAF, SON],
  // workerd açma akışını 4 KiB'lık parçalarla okutur: parçada tek satır kalabilir.
  ["parça başına bir paragraf", BAS, PARAGRAF + SEYREK.repeat(100), SON, 1],
  ["tek paragraf", `${BAS}<w:p>`, SEYREK.repeat(6) + KOSU, `</w:p>${SON}`],
  ["ölçüsüz milyonlarca resim", BAS, PARAGRAF.replace("</w:p>", `<w:r>${"<w:drawing/>".repeat(5_000)}</w:r></w:p>`), SON],
  ["paragraf başına iki resim", BAS, PARAGRAF.replace("</w:p>", `${cizim(16, 9)}${eskiResim('style="width:85pt;height:85pt"')}</w:p>`), SON],
] as [string, string, string, string, number?][])("okunan_xml_bellekte_kalmaz: %s", { timeout: 60_000 }, (_ad, bas, birim, son, adet = Math.ceil((64 * 1024) / birim.length)) => {
  v8.setFlagsFromString("--expose-gc");
  const gc = vm.runInNewContext("gc") as () => void;
  const yigin = (): number => {
    gc();
    gc();
    return process.memoryUsage().heapUsed;
  };

  // Her parça baytlardan yeniden çözülür: gerçekte olduğu gibi ayrı bir dizgidir.
  const bayt = new TextEncoder().encode(birim.repeat(adet));
  const parcaSayisi = Math.floor(XML_BOYU / bayt.length);
  const parca = (): string => new TextDecoder().decode(bayt);

  const okuyucu = new BelgeXmlOkuyucu();
  okuyucu.besle(bas);
  const once = yigin();
  for (let i = 0; i < parcaSayisi; i++) okuyucu.besle(parca());
  const buyume = yigin() - once;
  okuyucu.besle(son);
  const metin = okuyucu.bitir();
  expect(metin.length).toBe(adet * parcaSayisi * PARCA_METNI.length - 1); // satır sonu ya da birleşme boşluğu; sondaki kırpılır
  expect(metin.endsWith(PARCA_METNI.trim())).toBe(true);

  // Kontrol: aynı parçalardan alınan dilimler XML'in hepsini tutar. Ölçüm sızıntıyı görüyor.
  const tutulan: string[] = [];
  const kontrol = yigin();
  for (let i = 0; i < parcaSayisi; i++) tutulan.push(parca().slice(100, 140));
  const sizinti = yigin() - kontrol;
  expect(tutulan).toHaveLength(parcaSayisi);

  const mb = (n: number): string => `${(n / MB).toFixed(1)} MB`;
  expect(sizinti, `kontrol ${mb(sizinti)}`).toBeGreaterThan(50 * MB);
  expect(buyume, `okuyucu ${mb(buyume)}, metin ${(metin.length / 1e6).toFixed(1)} milyon karakter`).toBeLessThan(15 * MB);
});
