// PDF → metin testleri (Python `adapters-tr/hukuk_tr/pdf.py` davranışı: `tests/test_pdf.py`).
//
// PDF'ler ve beklenen çıktılar `adapters-tr/tools/altin_pdf.py` ile Python'dan üretilmiş altın dosyalarıdır
// (`test/kaynak/altin/pdf/*.pdf`, `test/kaynak/altin/pdf.json`); ağ ya da canlı kaynak yoktur.
//
// Karşılaştırma kuralı: metin vakalarında `boslukSadelestir(ts) === boslukSadelestir(py)`. pypdf ile pdf.js'in satır kırma farkı kabul edilir;
// sözcük sırası ve harfler aynı olmalıdır. Hata vakalarında `sebep` ve `ayrinti` aynıdır; tek bilinçli sapma bozuk girdidir: Python'da
// `ayrinti` istisna sınıf adıdır (`PdfReadError`, ...), TS'de sabit `"bozuk"` (JS istisna adları anlamlı değildir). Altın dosyadaki
// `ayrinti` zaten TS beklentisidir; Python'un gerçek değeri `python_ayrinti` alanındadır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "vitest";

import { AdaptorHatasi } from "../../src/kaynak/hata";
import { pdfMetne } from "../../src/kaynak/pdf";
import { sikistirilmisPdf } from "./pdf-kur";

const ALTIN = join(dirname(fileURLToPath(import.meta.url)), "altin");

type Vaka =
  | { ad: string; dosya: string; sonuc: "metin"; metin: string }
  | { ad: string; dosya: string; sonuc: "hata"; sebep: string; ayrinti: string; python_ayrinti: string };

const altin = JSON.parse(readFileSync(join(ALTIN, "pdf.json"), "utf-8")) as { vakalar: Vaka[] };

/** Tüm boşluk dizilerini (satır sonu dahil) tek boşluğa indirir. */
function boslukSadelestir(s: string): string {
  return s.replace(/\s+/g, " ");
}

function bayt(vaka: Vaka): Uint8Array {
  return new Uint8Array(readFileSync(join(ALTIN, vaka.dosya)));
}

async function hataAl(is: Promise<unknown>): Promise<AdaptorHatasi> {
  try {
    await is;
  } catch (hata) {
    expect(hata).toBeInstanceOf(AdaptorHatasi);
    return hata as AdaptorHatasi;
  }
  throw new Error("hata bekleniyordu, ama çağrı başarıyla döndü");
}

describe("altın dosyası", () => {
  test("test_pdf.py'deki her vaka ve iki ek vaka vardır; her vakanın PDF dosyası okunur", () => {
    const adlar = altin.vakalar.map((v) => v.ad);
    expect(new Set(adlar).size).toBe(adlar.length);
    for (const beklenen of [
      "metin_katmanli",
      "sayfalar_satirla_birlestirilir",
      "metinsiz",
      "yalniz_bosluk_metni",
      "bozuk_bos",
      "bozuk_pdf_degil",
      "bozuk_baslik_yalniz",
      "bozuk_html",
      "sifreli_kullanici_parolali",
      "bos_sayfa_atilir",
      "sifreli_bos_parola_acilir",
    ]) {
      expect(adlar, beklenen).toContain(beklenen);
    }
    for (const v of altin.vakalar) expect(() => bayt(v), v.ad).not.toThrow();
  });
});

describe("pdfMetne: Python altın çıktılarıyla aynı davranış", () => {
  for (const vaka of altin.vakalar) {
    if (vaka.sonuc === "metin") {
      test(`${vaka.ad}: metin (boşluk sadeleştirilmiş) Python ile aynı`, async () => {
        const ts = await pdfMetne(bayt(vaka), []);
        expect(boslukSadelestir(ts)).toBe(boslukSadelestir(vaka.metin));
        expect(ts, "çıktı kırpılmış olmalı").toBe(ts.trim());
      });
    } else {
      test(`${vaka.ad}: ${vaka.sebep}/${vaka.ayrinti}`, async () => {
        const hata = await hataAl(pdfMetne(bayt(vaka), []));
        expect(hata.sebep).toBe(vaka.sebep);
        expect(hata.ayrinti).toBe(vaka.ayrinti);
        expect(hata.retryAfterSn).toBeNull();
      });
    }
  }
});

describe("pdfMetne: ek davranışlar", () => {
  test("sayfalar '\\n' ile birleşir; sayfa sırası korunur (test_pdf_sayfalar_satirla_birlestirilir)", async () => {
    const vaka = altin.vakalar.find((v) => v.ad === "sayfalar_satirla_birlestirilir")!;
    const metin = await pdfMetne(bayt(vaka), []);
    expect(metin).toContain("\n");
    expect(metin.indexOf("Birinci sayfa")).toBeLessThan(metin.indexOf("Ikinci sayfa"));
  });

  test("boş sayfa atılır: ortada boş satır kalmaz", async () => {
    const vaka = altin.vakalar.find((v) => v.ad === "bos_sayfa_atilir")!;
    expect(await pdfMetne(bayt(vaka), [])).toBe("Birinci\nUcuncu");
  });

  test("çağıranın baytları tüketilmez (pdf.js sahipliği devralmaz): aynı bayt dizisiyle iki kez çağrılabilir", async () => {
    const vaka = altin.vakalar.find((v) => v.ad === "metin_katmanli")!;
    const girdi = bayt(vaka);
    const once = Uint8Array.from(girdi);
    const ilk = await pdfMetne(girdi, []);
    expect(girdi.byteLength).toBe(once.byteLength);
    expect(Array.from(girdi)).toEqual(Array.from(once));
    expect(await pdfMetne(girdi, [])).toBe(ilk);
  });

  // 400 KB'lık bir PDF 400 MB'a açılabilir; PDF.js akışı belleğe bütün alır.
  describe("açılan akışların sınırı", () => {
    const YAZI = "BT /F1 10 Tf 50 700 Td (olagan yazi) Tj ET\n";
    const bosluk = (mib: number) => " ".repeat(mib * 1024 * 1024);
    test.each([
      ["tek akış", [33]],
      ["birlikte aşan iki akış", [20, 20]],
    ])("%s: pdf_cok_buyuk", async (_, mib) => {
      const pdf = sikistirilmisPdf([YAZI, ...mib.map(bosluk)]);
      expect(pdf.length).toBeLessThan(100_000);
      await expect(pdfMetne(pdf, [])).rejects.toMatchObject({ sebep: "pdf_donusturulemedi", ayrinti: "pdf_cok_buyuk" });
    });

    test("sınırın altındaki belge ve büyük resimli belge okunur", async () => {
      expect(await pdfMetne(sikistirilmisPdf([YAZI + bosluk(21)]), [])).toBe("olagan yazi"); // ölçülen en büyük gerçek belgenin üç katı
      expect(await pdfMetne(sikistirilmisPdf([YAZI], 40 * 1024 * 1024), [])).toBe("olagan yazi"); // resim açılmaz, sayılmaz
    });
  });

  test("hata iletisinde PDF içeriği ya da istisna sınıf adı yoktur", async () => {
    const hata = await hataAl(pdfMetne(new TextEncoder().encode("<html>gizli-icerik-parcasi</html>"), []));
    expect(hata.sebep).toBe("pdf_donusturulemedi");
    expect(hata.message).toBe("pdf_donusturulemedi: bozuk");
    expect(hata.message).not.toContain("gizli-icerik-parcasi");
  });
});
