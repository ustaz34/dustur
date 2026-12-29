// Saf mantık modüllerinin Workers çalışma zamanında (workerd) da aynı sonucu verdiğinin duman testi (Task 13).
//
// `tr-uri.ts`, `derinlik.ts` ve `turkce.ts` Node'da sınanır (test/tr-uri.test.ts ...). Üretimde koşacakları yer Workers olduğundan
// (Unicode özellik kaçışları, `normalize`, `lastIndexOf`/`findLast`, ICU) ortak örnekler burada da bir kez koşturulur.

import { describe, expect, test } from "vitest";

import { derinlikUygula } from "../src/derinlik";
import { Belge } from "../src/tipler";
import { aymUri, ayristir, kanunUri, kararUri, rgUri, slug, uret } from "../src/tr-uri";
import { trBuyuk, trKucuk } from "../src/turkce";
import ornekler from "../../contract/fixtures/tr-uri/ornekler.json";

describe("workerd'de tr:// ve derinlik", () => {
  test("ortak örneklerin tamamı (slug, üreticiler, ayrıştırıcı)", () => {
    for (const o of ornekler.slug) expect(slug(o.girdi), JSON.stringify(o.girdi)).toBe(o.slug);
    for (const o of ornekler.kanun) expect(kanunUri(o.no, o.madde), JSON.stringify(o)).toBe(o.uri);
    for (const o of ornekler.rg) expect(rgUri(o.tarih, o.mukerrer, o.sira, o.bolum, o.ek), JSON.stringify(o)).toBe(o.uri);
    for (const o of ornekler.karar) expect(kararUri(o.tur, o.birim, o.esas_no, o.karar_no), JSON.stringify(o)).toBe(o.uri);
    for (const o of ornekler.aym) expect(aymUri(o.tip, o.no), JSON.stringify(o)).toBe(o.uri);
    for (const o of [...ornekler.gecerli_uriler, ...ornekler.gecerli_asama2]) {
      const k = ayristir(o.uri);
      expect(k, o.uri).toEqual({ tur: o.tur, parcalar: o.parcalar });
      expect(uret(k!), o.uri).toBe(o.uri);
    }
    for (const o of [...ornekler.gecersiz_uriler, ...ornekler.gecersiz_asama2]) expect(ayristir(o.uri), o.uri).toBeNull();
  });

  test("Türkçe harf yardımcıları ve extract/skeleton/sayfalama", () => {
    expect(trKucuk("ISPARTA İSTANBUL")).toBe("ısparta istanbul");
    expect(trBuyuk("istanbul ışık")).toBe("İSTANBUL IŞIK");
    const metin = ["Isparta mahkemesi kira bedelini belirledi.", "ilgisiz paragraf", "SONUÇ\nDavanın kabulüne, 12.11.2026 tarihinde karar verildi."].join("\n\n");
    const b = Belge.parse({ mime: "text/plain", metin, ham_sha256: "c".repeat(64) });
    expect(derinlikUygula(b, "extract", { sorgu: "ISPARTA" }).metin).toBe("Isparta mahkemesi kira bedelini belirledi.");
    expect(derinlikUygula(b, "skeleton", {}).metin).toContain("Hüküm özeti: Davanın kabulüne");
    const ilk = derinlikUygula(b, "full", { max_tokens: 5 });
    const ikinci = derinlikUygula(b, "full", { max_tokens: 5, devam_imleci: ilk.devam_imleci });
    expect(metin.startsWith(ilk.metin + ikinci.metin)).toBe(true);
  });
});
