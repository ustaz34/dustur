// DOCX → metin: Workers çalışma zamanında (workerd, Miniflare). Üretim ortamı budur ve açma akışı Node'dakinden farklı davranır: workerd'in `DecompressionStream`'inde geri basınç yoktur
// (ölçüldü: okuyan yokken 40 KB'lık girdinin bütün yazmaları çözülüyor, 40 MiB çıktı iç tampona doluyor). Asıl davranış testleri `belge-metni.test.ts`tedir (node havuzu).

import { describe, expect, test } from "vitest";

import { belgeMetni } from "../../src/kaynak/belge-metni";
import { acilanParcalar } from "../../src/kaynak/docx";
import { AdaptorHatasi } from "../../src/kaynak/hata";
import { belgeXml, cizim, docxXml, docxYap, p, paragraf, sisirilmisDeflate } from "../yardimci/docx-yap";

async function hata(is: Promise<unknown>): Promise<unknown> {
  try {
    await is;
  } catch (h) {
    return h instanceof AdaptorHatasi ? `${h.sebep}/${h.ayrinti}` : h;
  }
  return "hata yok";
}

describe("belgeMetni ile DOCX (Workers çalışma zamanı)", () => {
  test("sıkıştırılmış ve saklanmış DOCX okunur", async () => {
    // Sıkışmayan ve uzun içerik: girdi de çıktı da çok sayıda parçaya bölünür.
    let tohum = 1;
    const satirlar = Array.from({ length: 20_000 }, (_, i) => `${i} ş ${(tohum = (Math.imul(tohum, 1103515245) + 12345) >>> 0).toString(36)}`);
    for (const sakla of [false, true]) {
      const { metin, mime } = await belgeMetni(docxYap(satirlar, { sakla }), []);
      expect(mime).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      expect(metin).toBe(satirlar.join("\n"));
    }
  });

  test("büyük resim uyarı verir, dar resim vermez; yalnız resim taşıyan belgede uyarı hatadan önce yazılır", async () => {
    const oku = async (govde: string): Promise<[unknown, string[]]> => {
      const uyarilar: string[] = [];
      return [await hata(belgeMetni(docxXml(belgeXml(govde)), uyarilar)), uyarilar];
    };
    expect(await oku(paragraf("metin") + p(cizim(16, 9)))).toEqual(["hata yok", ["govde_resim_olabilir"]]);
    expect(await oku(paragraf("metin") + p(cizim(3, 3)))).toEqual(["hata yok", []]);
    expect(await oku(p(cizim(16, 9)))).toEqual(["pdf_donusturulemedi/metin_katmani_yok", ["govde_resim_olabilir"]]);
  });

  test("bozuk deflate, yanlış CRC ve kesik veri docx_bozuk verir", async () => {
    for (const b of [
      docxYap(["metin"], { sikisik: new TextEncoder().encode("bu bir deflate akışı değildir") }),
      docxYap(["metin"], { merkez: { crc: 1 } }),
      docxYap(["metin"], { merkez: { sikisikBoy: 20 } }),
    ]) {
      expect(await hata(belgeMetni(b, []))).toBe("pdf_donusturulemedi/docx_bozuk");
    }
  });

  test("okuyan yavaş kalsa da girdi önden açılmaz: sıradaki parça ancak çıktı bitince verilir", async () => {
    const veri = sisirilmisDeflate(2048); // 2 GiB'a açılır; ≈ 130 girdi parçası
    let verilen = 0;
    veri.slice = (bas, son) => {
      verilen++;
      return Uint8Array.prototype.slice.call(veri, bas, son);
    };
    let boy = 0;
    let okuma = 0;
    for await (const parca of acilanParcalar(veri)) {
      boy += parca.length;
      if (boy > 32 * 1024 * 1024) break;
      if (++okuma % 64 === 0) await new Promise((coz) => setTimeout(coz, 0));
    }
    expect(boy).toBeGreaterThan(32 * 1024 * 1024);
    expect(verilen).toBeLessThan(6); // parça başına ≈ 16 MiB
  });

  test("16 GiB'a açılan 16 MB'lık dosya, sınırı aşınca durur; girdinin kalanı hiç açılmaz", async () => {
    const b = docxXml("", { sikisik: sisirilmisDeflate(16 * 1024), merkez: { boy: 500 } });
    expect(b.length).toBeGreaterThan(15_000_000);
    const bas = performance.now();
    expect(await hata(belgeMetni(b, []))).toBe("pdf_donusturulemedi/docx_cok_buyuk");
    expect(performance.now() - bas).toBeLessThan(5_000); // hepsi açılsaydı ≈ 16 GiB bellek ve onlarca saniye
  });
});
