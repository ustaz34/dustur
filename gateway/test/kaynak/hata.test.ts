// `AdaptorHatasi` ve `sebepGecerliMi` testleri (Python `zarf.py` davranışı: `adapters-tr/tests/test_zarf_sozlesme.py`).

import { describe, expect, test } from "vitest";

import { AdaptorHatasi, sebepGecerliMi } from "../../src/kaynak/hata";
import { SEBEPLER } from "../../src/tipler";

describe("sebepGecerliMi", () => {
  test("SEBEPLER'deki her değer geçerlidir", () => {
    for (const s of SEBEPLER) expect(sebepGecerliMi(s)).toBe(true);
  });

  test("http_<3 hane> geçerlidir", () => {
    for (const s of ["http_404", "http_500", "http_000", "http_999"]) expect(sebepGecerliMi(s)).toBe(true);
  });

  test("geçersiz biçimler reddedilir", () => {
    for (const s of ["http_40", "http_4040", "http_4a4", "HTTP_404", "http_404\n", " http_404", "http_", "bilinmeyen", "", "Zaman_asimi"]) {
      expect(sebepGecerliMi(s), JSON.stringify(s)).toBe(false);
    }
  });

  test("dizgi olmayan değerler reddedilir", () => {
    for (const s of [null, undefined, 404, {}, [], ["zaman_asimi"], true]) expect(sebepGecerliMi(s)).toBe(false);
  });
});

describe("AdaptorHatasi", () => {
  test("varsayılanlar: ayrinti ve retryAfterSn null", () => {
    const h = new AdaptorHatasi("zaman_asimi");
    expect(h).toBeInstanceOf(Error);
    expect(h).toBeInstanceOf(AdaptorHatasi);
    expect(h.name).toBe("AdaptorHatasi");
    expect(h.sebep).toBe("zaman_asimi");
    expect(h.ayrinti).toBeNull();
    expect(h.retryAfterSn).toBeNull();
    expect(h.message).toBe("zaman_asimi");
  });

  test("alanlar ve ileti: '<sebep>: <ayrinti>'", () => {
    const h = new AdaptorHatasi("hiz_siniri", "kaynak 429 dedi", 30);
    expect(h.sebep).toBe("hiz_siniri");
    expect(h.ayrinti).toBe("kaynak 429 dedi");
    expect(h.retryAfterSn).toBe(30);
    expect(h.message).toBe("hiz_siniri: kaynak 429 dedi");
    expect(String(h)).toBe("AdaptorHatasi: hiz_siniri: kaynak 429 dedi");
  });

  test("açık null/undefined verilirse null kalır; boş ayrıntı iletiye eklenmez", () => {
    const h = new AdaptorHatasi("ayristirma", undefined, undefined);
    expect(h.ayrinti).toBeNull();
    expect(h.retryAfterSn).toBeNull();
    expect(new AdaptorHatasi("ayristirma", "").message).toBe("ayristirma");
  });

  test("http_<kod> sebebi kabul edilir", () => {
    expect(new AdaptorHatasi("http_503", "bakımda").sebep).toBe("http_503");
  });

  test("bilinmeyen sebep fırlatır", () => {
    expect(() => new AdaptorHatasi("bilinmeyen_sebep")).toThrow(/bilinmeyen sebep/);
    expect(() => new AdaptorHatasi("http_40")).toThrow(/bilinmeyen sebep/);
    expect(() => new AdaptorHatasi("")).toThrow(/bilinmeyen sebep/);
  });

  test("retryAfterSn 0 korunur (null'a dönmez)", () => {
    expect(new AdaptorHatasi("hiz_siniri", null, 0).retryAfterSn).toBe(0);
  });

  test("kaynakRetryAfterSn: kaynağın verdiği ham süre ayrı taşınır; verilmezse null, 0 korunur, iletiye girmez", () => {
    expect(new AdaptorHatasi("hiz_siniri").kaynakRetryAfterSn).toBeNull();
    expect(new AdaptorHatasi("hiz_siniri", "HTTP 429", 120).kaynakRetryAfterSn).toBeNull(); // tabana yükseltilmiş süre ham değer SANILMAZ
    const h = new AdaptorHatasi("hiz_siniri", "HTTP 429", 120, 30);
    expect([h.retryAfterSn, h.kaynakRetryAfterSn]).toEqual([120, 30]);
    expect(h.message).toBe("hiz_siniri: HTTP 429");
    expect(new AdaptorHatasi("hiz_siniri", null, 120, 0).kaynakRetryAfterSn).toBe(0);
  });
});
