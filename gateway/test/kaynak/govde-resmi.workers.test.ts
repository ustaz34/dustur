// Gövde resmi çıkarımı gerçek workerd'de: Workers bayttan wasm derleyemez, JBIG2/CCITT çözücüsü JavaScript yedeğidir. Node'da çalışıp burada çalışmayan çözücü istemiyoruz.

import { deflateSync } from "node:zlib";

import { describe, expect, test } from "vitest";

import { govdeResimleri } from "../../src/kaynak/govde-resmi";
import { pdfBelgesiAc } from "../../src/kaynak/pdf";
import { CCITT_RESMI, JBIG2_RESMI, resimliKarar } from "./pdf-kur";

describe("govdeResimleri (Workers çalışma zamanı)", () => {
  test("çıktı sınırını aşan akış burada da «ölçülemedi» sayılır (hata kodu)", async () => {
    const sikisik = deflateSync(Buffer.alloc(33 * 1024 * 1024));
    const pdf = Buffer.concat([resimliKarar([JBIG2_RESMI]), Buffer.from("99 0 obj\n<< /Filter /FlateDecode >>\nstream\n"), sikisik, Buffer.from("\nendstream\nendobj\n")]);
    expect((await govdeResimleri(pdf, pdfBelgesiAc)).bayt).toBe(Infinity);
  });

  test("JBIG2 ve CCITT çözülür, PNG yazılır", async () => {
    const s = await govdeResimleri(resimliKarar([JBIG2_RESMI, CCITT_RESMI]), pdfBelgesiAc);
    expect(s).toMatchObject({ sayfalar: [1, 2], atlanan: [], toplam: 2 });
    const [jbig, ccitt] = s.resimler.map((r) => Buffer.from(r.data, "base64"));
    expect([jbig!.readUInt32BE(16), jbig!.readUInt32BE(20), jbig![24]]).toEqual([128, 64, 1]);
    expect(jbig).toEqual(ccitt);
    // siyah dikdörtgen: satırlar açılınca ortası 0, köşesi 1
    const idat = jbig!.subarray(41, jbig!.length - 16);
    const ham = new Uint8Array(await new Response(new Blob([idat]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
    expect([ham[1], ham[32 * 17 + 1 + 8]]).toEqual([0xff, 0]);
  });
});
