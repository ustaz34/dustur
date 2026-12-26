// HTML çıkarıcısı Workers çalışma zamanında (workerd/Miniflare): Node'da geçen altın kayıtların örneği ve tavan şekilleri burada da aynı sonucu vermelidir.
//
// Nedeni: `html.ts` Node'da değil Workers'ta çalışacak. V8 sürümü, düzenli ifade yığını sınırı (uzun etiket geri-izleme), `lookbehind`/yapışkan bayrak desteği ve
// büyük dizgilerde bellek davranışı çalışma zamanına bağlıdır. Tam altın eşitliği ve doğrusallık Node testindedir (`html.test.ts`); burada örneklem + en kötü şekiller sınanır.
// CPU süresi ölçümü Task 0'dır (bu test süre sınırı koymaz, yalnız sonucun doğruluğunu denetler).

import { describe, expect, test } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import { HTML_AZAMI_KARAKTER, htmlBaglantilari, htmlBaglantilariSinirliAyrintili, htmlMetne } from "../../src/kaynak/html";
import altin from "./altin/html.json";
import { SEKILLER, TAVAN_EN_KOTU_SEKILLER } from "./html-sekilleri";

interface Kayit {
  kaynak: string;
  girdi: string;
  metin?: string;
  baglantilar?: Array<[string, string]>;
  baglantilar_sinirli_50?: Array<[string, string]>;
  kesildi_50?: boolean;
  hata?: string;
}

const kayitlar = altin as unknown as Kayit[];

describe("HTML çıkarıcısı (workerd)", () => {
  test("altın kayıtların her 4. örneği Python çıktısıyla aynı (metin, bağlantılar, sınırlı 50)", () => {
    const uyusmayan: string[] = [];
    let denenen = 0;
    for (let i = 0; i < kayitlar.length; i += 4) {
      const k = kayitlar[i] as Kayit;
      if (k.hata !== undefined) continue;
      denenen++;
      const metin = htmlMetne(k.girdi);
      const baglantilar = htmlBaglantilari(k.girdi);
      const s = htmlBaglantilariSinirliAyrintili(k.girdi, null, 50);
      if (metin !== k.metin) uyusmayan.push(`${k.kaynak}: metin`);
      if (JSON.stringify(baglantilar) !== JSON.stringify(k.baglantilar)) uyusmayan.push(`${k.kaynak}: bağlantılar`);
      if (JSON.stringify(s.baglantilar) !== JSON.stringify(k.baglantilar_sinirli_50) || s.kesildi !== k.kesildi_50) uyusmayan.push(`${k.kaynak}: sınırlı`);
    }
    expect(denenen).toBeGreaterThan(500);
    expect(uyusmayan.slice(0, 5)).toEqual([]);
  });

  test("en kötü tek devasa etiketler workerd'de de html_yapi_cok_buyuk ile reddedilir (düzenli ifade yığını taşmaz)", () => {
    for (const ad of TAVAN_EN_KOTU_SEKILLER) {
      const html = (SEKILLER[ad] as (n: number) => string)(HTML_AZAMI_KARAKTER - 100);
      let h: unknown;
      try {
        htmlMetne(html);
      } catch (e) {
        h = e;
      }
      expect(h, ad).toBeInstanceOf(AdaptorHatasi);
      expect(`${(h as AdaptorHatasi).sebep}/${(h as AdaptorHatasi).ayrinti}`, ad).toBe("ayristirma/html_yapi_cok_buyuk");
    }
  });

  test("sınırın hemen altındaki tek etiket (1 MiB) kabul edilir: workerd regex yığını Python'un kabul ettiği en büyük etiketi taşıyabilir", () => {
    const etiketler = [
      "<div" + " ".repeat(1_040_000) + "b>x",
      "<a " + "b/".repeat(520_000) + ">x</a>",
      "<a " + "b ".repeat(520_000) + ">x</a>",
      "<div" + "/".repeat(1_040_000) + ">x",
      "<a b = c ".repeat(1) + "b = c ".repeat(170_000) + ">x</a>",
    ];
    for (const html of etiketler) expect(htmlMetne(html)).toBe("x");
  });

  test("çok derin yapı ve 8 MB çıplak < yığını workerd'de çözülür", () => {
    expect(htmlMetne("<div>".repeat(200_000) + "ic")).toBe("ic");
    expect(htmlMetne("<table><tr><td>".repeat(30_000) + "x" + "</td></tr></table>".repeat(30_000))).toBe("x");
    const cok = "<".repeat(HTML_AZAMI_KARAKTER);
    expect(htmlMetne(cok)).toBe(cok);
  });
});
