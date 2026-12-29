// Gövdesi resim olan PDF sayfalarının PNG/JPEG olarak çıkarılması (`src/kaynak/govde-resmi.ts`). Belgeler sentetiktir.

import { deflateSync, inflateSync } from "node:zlib";

import { describe, expect, test } from "vitest";

import { govdeResimleri, resimNotu, type ResimParcasi } from "../../src/kaynak/govde-resmi";
import { pdfBelgesiAc } from "../../src/kaynak/pdf";
import { BOY, CCITT_RESMI, EN, govdeYeri, JBIG2_RESMI, JPEG_VERISI, kararSayfasi, pdfKur, resimliKarar, satirlar, sikistirilmisPdf } from "./pdf-kur";

/** PNG'yi (süzgeçsiz satırlar) açar: boy, derinlik, renk türü ve piksel değerleri (0–255, piksel başına ilk bileşen). */
function pngAc(p: ResimParcasi): { en: number; boy: number; derinlik: number; renk: number; piksel: (x: number, y: number) => number; siyahOrani: number } {
  const b = Buffer.from(p.data, "base64");
  expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat: Buffer[] = [];
  let [en, boy, derinlik, renk] = [0, 0, 0, 0];
  for (let i = 8; i < b.length; ) {
    const n = b.readUInt32BE(i);
    const tur = b.toString("latin1", i + 4, i + 8);
    const veri = b.subarray(i + 8, i + 8 + n);
    if (tur === "IHDR") [en, boy, derinlik, renk] = [veri.readUInt32BE(0), veri.readUInt32BE(4), veri[8]!, veri[9]!];
    if (tur === "IDAT") idat.push(veri);
    i += 12 + n;
  }
  const ham = inflateSync(Buffer.concat(idat));
  const kanal = renk === 2 ? 3 : 1;
  const sat = Math.ceil((en * derinlik * kanal) / 8);
  expect(ham.length).toBe((sat + 1) * boy);
  const piksel = (x: number, y: number): number => (derinlik === 1 ? ((ham[y * (sat + 1) + 1 + (x >> 3)]! >> (7 - (x & 7))) & 1) * 255 : ham[y * (sat + 1) + 1 + x * kanal]!);
  let siyah = 0;
  for (let y = 0; y < boy; y++) for (let x = 0; x < en; x++) if (piksel(x, y) < 128) siyah++;
  return { en, boy, derinlik, renk, piksel, siyahOrani: siyah / (en * boy) };
}

const al = (pdf: Uint8Array, secenek: Parameters<typeof govdeResimleri>[2] = {}) => govdeResimleri(pdf, pdfBelgesiAc, secenek);

/** Beyaz zemin, ortada siyah dikdörtgen. */
function dikdortgenMi(p: ResimParcasi): void {
  const r = pngAc(p);
  expect([p.mimeType, r.en, r.boy, r.derinlik, r.renk]).toEqual(["image/png", EN, BOY, 1, 0]);
  expect([r.piksel(0, 0), r.piksel(64, 32), r.siyahOrani]).toEqual([255, 0, 0.25]);
}

describe("govdeResimleri", () => {
  test("JBIG2 maskesi: beyaz zemin üstünde siyah, tek bit gri PNG", async () => {
    const s = await al(resimliKarar([JBIG2_RESMI]));
    expect(s).toMatchObject({ sayfalar: [1], sonraki: null, atlanan: [] });
    dikdortgenMi(s.resimler[0]!);
  });

  test("CCITT maskesi ve gri JBIG2 (maske değil) de aynı görüntüyü verir", async () => {
    const gri = { ...JBIG2_RESMI, sozluk: "/ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /JBIG2Decode" };
    const s = await al(resimliKarar([CCITT_RESMI, gri]));
    expect(s.sayfalar).toEqual([1, 2]);
    s.resimler.forEach(dikdortgenMi);
  });

  test("Decode [1 0] taşıyan maskede zemin yine doğru çıkar", async () => {
    // Sıkıştırılmamış maske: 0 boyar; [1 0] ile 1 boyar. Üst yarı 1, alt yarı 0 → üst yarı siyah.
    const veri = "\xff".repeat((EN / 8) * 32) + "\0".repeat((EN / 8) * 32);
    const s = await al(resimliKarar([{ en: EN, boy: BOY, veri, sozluk: "/ImageMask true /BitsPerComponent 1 /Decode [1 0]" }]));
    const r = pngAc(s.resimler[0]!);
    expect([r.piksel(0, 0), r.piksel(0, 63)]).toEqual([0, 255]);
  });

  test("küçük bayrak (CMYK) ve yazısı bol sayfadaki resim eklenmez", async () => {
    const bayrak = { en: 354, boy: 236, sozluk: "/ColorSpace /DeviceCMYK /BitsPerComponent 8", veri: "\0".repeat(354 * 236 * 4) };
    const karar = pdfKur([kararSayfasi([govdeYeri("G")])], { Bayrak: bayrak, G: JBIG2_RESMI });
    const s = await al(karar);
    expect(s.resimler).toHaveLength(1);
    dikdortgenMi(s.resimler[0]!);

    const bol = pdfKur([{ metin: satirlar(30), resimler: [govdeYeri("G", 100)] }], { G: JBIG2_RESMI });
    expect((await al(bol)).resimler).toEqual([]);
  });

  test("yanıt başına en çok üç resim; kalanın başlayacağı sıra söylenir", async () => {
    const pdf = resimliKarar(Array(5).fill(JBIG2_RESMI));
    expect(await al(pdf)).toMatchObject({ sayfalar: [1, 2, 3], sonraki: 4, atlanan: [] });
    expect(await al(pdf, { ilk: 4 })).toMatchObject({ sayfalar: [4, 5], sonraki: null });
    expect(await al(pdf, { ilk: 9 })).toMatchObject({ resimler: [], sonraki: null, toplam: 5 });
  });

  test("base64 toplamı sınırı aşacaksa resim sonraki çağrıya kalır; tek başına sığmayan atlanır", async () => {
    const pdf = resimliKarar(Array(3).fill(JBIG2_RESMI));
    const boy = (await al(pdf)).resimler[0]!.data.length;
    expect(await al(pdf, { azamiB64: boy * 2 })).toMatchObject({ sayfalar: [1, 2], sonraki: 3 });
    expect(await al(pdf, { azamiB64: 10 })).toMatchObject({ resimler: [], sonraki: null, atlanan: [1, 2, 3] });
  });

  const JPEG = { en: 64, boy: 64, veri: JPEG_VERISI, sozluk: "/ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode" };
  const FLATE = { en: 64, boy: 64, veri: deflateSync(Buffer.alloc(64 * 64, 16)).toString("latin1"), sozluk: "/ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode" };

  test("her resim kendi sayfasından çözülür: aynı boydaki JPEG başka sayfanın ya da çizilmeyen nesnenin yerine gitmez", async () => {
    const gri = (p: ResimParcasi): number => pngAc(p).piksel(10, 10);
    const iki = await al(resimliKarar([FLATE, JPEG]));
    expect(iki.resimler.map((r) => r.mimeType)).toEqual(["image/png", "image/png"]);
    expect(iki.resimler.map(gri)).toEqual([16, 128]);
    // Yetim (çizilmeyen) aynı boydaki JPEG sayfanınkinin yerine geçmez.
    const yetim = pdfKur([kararSayfasi([govdeYeri("G")])], { G: FLATE, Yetim: JPEG });
    const s = await al(pdfKur([{ ...kararSayfasi([govdeYeri("G")]), resimler: [govdeYeri("G")] }], { G: FLATE, Yetim: JPEG }));
    expect(yetim.length).toBeGreaterThan(0);
    expect(s.resimler.map(gri)).toEqual([16]);
  });

  test("sekiz bit gri, sıkıştırılmamış resim PNG olur", async () => {
    const veri = "\xff".repeat(64 * 32) + "\x10".repeat(64 * 32);
    const s = await al(resimliKarar([{ en: 64, boy: 64, veri, sozluk: "/ColorSpace /DeviceGray /BitsPerComponent 8" }]));
    const r = pngAc(s.resimler[0]!);
    expect([r.en, r.boy, r.derinlik, r.renk, r.piksel(0, 0), r.piksel(0, 63)]).toEqual([64, 64, 8, 0, 255, 16]);
  });

  test("8 megapikselden büyük resim açılmaz ve söylenir", async () => {
    const s = await al(resimliKarar([{ en: 4000, boy: 3000 }, JBIG2_RESMI]));
    expect(s).toMatchObject({ sayfalar: [2], buyuk: 1 });
  });

  test("çözülemeyen akış istisna fırlatmaz; öbür sayfalar gelir", async () => {
    const s = await al(resimliKarar([{ en: EN, boy: BOY, veri: "bozuk akis" }, JBIG2_RESMI]));
    expect(s.sayfalar).toEqual([2]);
    expect(s.atlanan).toEqual([1]); // çözücü bembeyaz döndürür: boş resim gönderilmez
    expect((await al(resimliKarar([{ en: EN, boy: BOY, veri: "\xff".repeat(200) }, JBIG2_RESMI]))).sayfalar).toEqual([2]);
  });

  /** PDF.js'in hata vermeden işlem listesinden düşürdüğü akış. */
  const SESSIZ_BOZUK = { en: EN, boy: BOY, veri: "\0\0\0\0\x27\0\x01\0\0\0\x05abcde" };
  const G = JBIG2_RESMI;
  const metin = [[50, 800, "Karar Sayisi: 1"]] as const;

  test("sessizce düşen resmin sayfası söylenir; not «eksik kalabilir» der", async () => {
    const s = await al(resimliKarar([SESSIZ_BOZUK, JBIG2_RESMI]));
    expect([s.sayfalar, s.atlanan]).toEqual([[2], [1]]);
    expect(resimNotu(s, 1)).toContain("açılamayan ya da eklenemeyen sayfa: 1");
    expect(resimNotu(s, 1)).toContain("eksik kalan olabilir");
    const tam = await al(resimliKarar([JBIG2_RESMI]));
    expect(resimNotu(tam, 1)).not.toContain("eksik");
  });

  test("büyük resmin yanındaki son şerit ve yarım sütun da gider; logo ve imza gitmez", async () => {
    const pdf = pdfKur(
      [{ metin, resimler: [["A", 44, 560, 500, 150], ["B", 40, 250, 250, 250], ["C", 40, 200, 515, 14], ["Logo", 260, 760, 60, 40], ["Imza", 380, 120, 120, 50]] }],
      { A: G, B: G, C: G, Logo: G, Imza: G },
    );
    const s = await al(pdf);
    expect([s.resimler.length, s.belirsiz]).toEqual([3, []]);
  });

  test("alınmayan dar uzun sütun «eksik kalabilir» dedirtir", async () => {
    const s = await al(pdfKur([{ metin, resimler: [["A", 44, 560, 500, 150], ["D", 44, 100, 130, 400]] }], { A: G, D: G }));
    expect([s.resimler.length, s.belirsiz]).toEqual([1, [1]]);
    expect(resimNotu(s, 1)).toContain("eksik kalan olabilir (sayfa 1)");
  });

  test("işlem sınırında kalan sayfalar söylenir", async () => {
    const s = await al(resimliKarar([G, G]), { islemAzami: 1 });
    expect([s.resimler, s.kesildi]).toEqual([[], 1]);
    expect(resimNotu(s, 1)).toContain("1. sayfa ve sonrası incelenemedi");
  });

  test("süre dolunca not nedeni söyler ve sonraki istenenden küçük olmaz", async () => {
    const s = await al(resimliKarar([G, G]), { ilk: 4, sureMs: -1 });
    expect([s.resimler, s.sonraki, s.kesildi]).toEqual([[], 4, 1]);
    expect(resimNotu(s, 4)).toContain("süre yetmedi");
    expect(resimNotu(s, 4)).toContain("resim=4");
  });

  test("çözülmüş boyu bütçeyi aşan belge hiç açılmaz ve nedeni söylenir", async () => {
    const gri = { en: 2800, boy: 2800, veri: "x", sozluk: "/ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode" };
    const cok = await al(resimliKarar(Array(30).fill(gri)));
    expect([cok.resimler, cok.bellek]).toEqual([[], true]);
    expect(resimNotu(cok, 1)).toContain("MB tutuyor, sınır 32 MB");
    // boyu dolaylı yazılmış resim ölçülemez
    expect((await al(pdfKur([{ metin, resimler: [govdeYeri("X")] }], { X: { en: "9 0 R" as unknown as number, boy: 64 } }))).bellek).toBe(true);
    // içerik akışına gömülü resimler de sayılır
    const gomulu = "q 500 0 0 500 40 100 cm BI /W 2800 /H 2800 /CS /G /BPC 8 ID x EI Q\n".repeat(30);
    expect((await al(pdfKur([{ metin, resimler: [govdeYeri("G")], ham: gomulu }], { G }))).bellek).toBe(true);
    // tek bitlik sayfalar rahat sığar
    expect((await al(resimliKarar(Array(20).fill({ en: 1937, boy: 3118 })))).bellek).toBe(false);
    // Resmî Gazete'nin gri taraması `Decode [0.0 1.0]` yazar (değiştirmez): tek bit sayılır
    const tekBitGri = { en: 1937, boy: 3118, sozluk: "/ColorSpace /DeviceGray /BitsPerComponent 1 /Decode[0.0 1.0] /Filter /JBIG2Decode" };
    expect((await al(resimliKarar(Array(10).fill(tekBitGri)))).bellek).toBe(false);
  });

  test("yan yerleştirilmiş sayfa notta söylenir", async () => {
    const s = await al(pdfKur([{ metin, donus: 90, resimler: [["A", 44, 300, 500, 200]] }], { A: G }));
    expect(s.yan).toEqual([1]);
    expect(resimNotu(s, 1)).toContain("yan ya da ters");
    expect((await al(resimliKarar([G]))).yan).toEqual([]);
  });

  test("çağıranın baytları tüketilmez", async () => {
    const pdf = resimliKarar([JBIG2_RESMI]);
    const boy = pdf.byteLength;
    await al(pdf);
    expect(pdf.byteLength).toBe(boy);
    expect((await al(pdf)).resimler).toHaveLength(1);
  });
});

describe("govdeResimleri: ölçüm ve not (inceleme 2)", () => {
  const metin = [[50, 800, "Karar Sayisi: 1"]] as const;
  const G = JBIG2_RESMI;
  const GRI = { en: 2800, boy: 2800, veri: "x", sozluk: "/ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode" };
  /** `%%EOF`ten sonra eklenen, başvurulmayan akış nesnesi: yalnız dosyayı tarayan ölçüm görür. */
  const akisEkle = (pdf: Uint8Array, sozluk: string, veri: string): Uint8Array => Buffer.concat([pdf, Buffer.from(`99 0 obj\n<< ${sozluk} >>\nstream\n${veri}\nendstream\nendobj\n`, "latin1")]);
  const gomulu = "BI /W 2800 /H 2800 /CS /G /BPC 8 ID x EI\n".repeat(30);
  const a85 = (b: Buffer): string => {
    let s = "";
    for (let i = 0; i < b.length; i += 4) {
      const n = Math.min(4, b.length - i);
      let x = 0;
      for (let k = 0; k < 4; k++) x = x * 256 + (k < n ? b[i + k]! : 0);
      const d = [0, 0, 0, 0, 0];
      for (let k = 4; k >= 0; k--) ((d[k] = 33 + (x % 85)), (x = Math.floor(x / 85)));
      s += String.fromCharCode(...d.slice(0, n + 1));
    }
    return `${s}~>`;
  };

  test("resim olmayan akışın süzgeci yüzünden belge reddedilmez", async () => {
    for (const [sozluk, veri] of [["/Filter /LZWDecode", "xx"], ["/Filter /FlateDecode", "bozuk"], ["/Filter /DCTDecode", "xx"], ["/Filter 9 0 R", "xx"], ["/Filter [/ASCII85Decode /FlateDecode]", "!!!"]] as const) {
      const s = await al(akisEkle(resimliKarar([G]), sozluk, veri));
      expect([s.bellek, s.resimler.length], sozluk).toEqual([false, 1]);
    }
  });

  test("dizili süzgeç açılır: içindeki gömülü resimler sayılır", async () => {
    const sikisik = deflateSync(Buffer.from(gomulu, "latin1"));
    for (const [sozluk, veri] of [["/Filter [/ASCII85Decode /FlateDecode]", a85(sikisik)], ["/Filter [ /ASCIIHexDecode /FlateDecode ]", `${sikisik.toString("hex")}>`]] as const) {
      expect((await al(akisEkle(resimliKarar([G]), sozluk, veri))).bellek, sozluk).toBe(true);
    }
  });

  test("not gerçek nedeni söyler: bütçe aşımı MB ile, ölçülemeyen belge ayrı", async () => {
    const cok = resimNotu(await al(resimliKarar(Array(3).fill(GRI))), 1)!;
    expect(cok).toContain("sayfa resimleri açılınca 90 MB tutuyor, sınır 32 MB");
    expect(cok).toContain("resmi_link");
    const olculemez = resimNotu(await al(pdfKur([{ metin, resimler: [govdeYeri("X")] }], { X: { en: "9 0 R" as unknown as number, boy: 64 } })), 1)!;
    expect(olculemez).toContain("sayfa resimlerinin boyu okunamadı");
    expect(olculemez).toContain("resmi_link");
    expect(olculemez).not.toContain("MB");
  });

  test("not tam bu sözle başlar", async () => {
    expect(resimNotu(await al(resimliKarar([G])), 1)!.split(":")[0]).toBe("gövde resimdir");
  });

  test("sözlüğünde «obj» geçen ad olan resim de sayılır", async () => {
    const adli = { ...GRI, sozluk: `${GRI.sozluk} /Name /Xobj1` };
    expect((await al(resimliKarar(Array(3).fill(adli)))).bellek).toBe(true);
  });

  test("boş cm ve imza boyundaki resim «eksik» dedirtmez", async () => {
    const s = await al(pdfKur([{ metin, resimler: [["A", 44, 560, 500, 150], ["Imza", 300, 120, 190, 30]], ham: "q 500 0 0 200 40 300 cm Q" }], { A: G, Imza: G }));
    expect([s.resimler.length, s.atlanan, s.belirsiz]).toEqual([1, [], []]);
    expect(resimNotu(s, 1)).not.toContain("eksik");
  });

  test("gömülü resim taraması süre sınırına uyar ve uzun girdide kısa sürer", async () => {
    const pdf = sikistirilmisPdf(["BI ".repeat(10 * 1024 * 1024)]);
    const bas = performance.now();
    await al(pdf, { sureMs: 200 });
    expect(performance.now() - bas).toBeLessThan(2_000);
  }, 60_000);
});

describe("govdeResimleri: uzun sayfada düşen resim", () => {
  const sayfa = (son: string, resim: { en: number; boy: number }): Uint8Array => {
    const s = kararSayfasi([govdeYeri("A", 647)]);
    return pdfKur([{ ...s, resimler: s.resimler!.slice(1), ham: "0 0 1 1 re f\n".repeat(5000) + son }], { A: JBIG2_RESMI, B: resim });
  };

  test("hata veren resimden önce liste parça parça gitse de sayfa «eksik» sayılır", async () => {
    const s = await al(sayfa("q 348.6 0 0 53.5 44.6 300 cm /B Do Q", { en: 3000, boy: 3000 }));
    expect([s.resimler.length, s.atlanan]).toEqual([1, [1]]);
  });

  test("uzun sayfadaki boş cm «eksik» dedirtmez", async () => {
    const s = await al(sayfa("q 348.6 0 0 53.5 44.6 300 cm Q", { en: EN, boy: BOY }));
    expect([s.resimler.length, s.atlanan]).toEqual([1, []]);
  });
});

describe("govdeResimleri: sınırlar (inceleme 3)", () => {
  const BOS_CM = "q 500 0 0 200 40 300 cm Q";
  const bosluklu = (sayfaAdedi: number): Uint8Array => pdfKur(Array(sayfaAdedi).fill({ metin: [[50, 800, "Karar Sayisi: 1"]], resimler: [["A", 44, 560, 500, 150]], ham: BOS_CM }), { A: JBIG2_RESMI });
  /** İkinci (`stopAtErrors`) açılışı sayan ya da değiştiren açıcı. */
  const acici = (kati: (b: Uint8Array, s: Parameters<typeof pdfBelgesiAc>[1]) => ReturnType<typeof pdfBelgesiAc>): typeof pdfBelgesiAc => (b, s) => ((s as { stopAtErrors?: boolean }).stopAtErrors ? kati(b, s) : pdfBelgesiAc(b, s));

  test("ikinci açılış süreyle yarışır: yetişmeyen sayfa «eksik olabilir» sayılır", async () => {
    const s = await govdeResimleri(bosluklu(1), acici(() => new Promise(() => {})), { sureMs: 500 });
    expect([s.resimler.length, s.belirsiz]).toEqual([1, [1]]);
    expect(resimNotu(s, 1)).toContain("eksik kalan olabilir");
  }, 5_000);

  test("sonradan reddedilen ikinci açılış yakalanmamış hata bırakmaz", async () => {
    const s = await govdeResimleri(bosluklu(1), acici(() => new Promise((_, red) => setTimeout(() => red(new Error("gec")), 700))), { sureMs: 300 });
    expect(s.belirsiz).toEqual([1]);
    await new Promise((coz) => setTimeout(coz, 600));
  });

  test("ikinci belge bir kez açılır; en çok 3 sayfa denetlenir, kalanı «eksik olabilir»", async () => {
    let [acilis, sayfa] = [0, 0];
    const s = await govdeResimleri(
      bosluklu(5),
      acici(async (b, secenek) => {
        acilis++;
        const acik = await pdfBelgesiAc(b, secenek);
        const al = acik.belge.getPage.bind(acik.belge);
        acik.belge.getPage = (no) => (sayfa++, al(no));
        return acik;
      }),
      { ilk: 6 },
    );
    expect([acilis, sayfa, s.atlanan, s.belirsiz]).toEqual([1, 3, [], [4, 5]]);
  });

  test("aşırı büyük resimli iki sayfa da aynı ikinci belgede yakalanır", async () => {
    const yer = [["A", 44, 560, 500, 150]] as const;
    const metin = [[50, 800, "Karar Sayisi: 1"]] as const;
    const dev = { metin, resimler: yer, ham: "q 500 0 0 200 40 300 cm /B Do Q" };
    const s = await al(pdfKur([dev, dev, { metin, resimler: yer, ham: BOS_CM }], { A: JBIG2_RESMI, B: { en: 3000, boy: 3000 } }), { ilk: 4 });
    expect([s.atlanan, s.belirsiz]).toEqual([[1, 2], []]);
  });

  const akisEkle = (pdf: Uint8Array, sozluk: string, veri: string): Uint8Array => Buffer.concat([pdf, Buffer.from(`99 0 obj\n<< ${sozluk} >>\nstream\n${veri}\nendstream\nendobj\n`, "latin1")]);
  const sikisik = (mb: number): string => deflateSync(Buffer.alloc(mb * 1024 * 1024)).toString("latin1");

  test("çıktı sınırını aşan akış belgeyi ölçülemez yapar", async () => {
    for (const [ad, pdf] of [
      ["tek Flate", akisEkle(resimliKarar([JBIG2_RESMI]), "/Filter /FlateDecode", sikisik(33))],
      ["toplam Flate", akisEkle(akisEkle(resimliKarar([JBIG2_RESMI]), "/Filter /FlateDecode", sikisik(20)), "/Filter /FlateDecode", sikisik(20))],
      ["ASCII85", akisEkle(resimliKarar([JBIG2_RESMI]), "/Filter /ASCII85Decode", `${"z".repeat(9 * 1024 * 1024)}~>`)],
    ] as const) {
      const s = await al(pdf);
      expect([s.bellek, s.bayt, s.resimler.length], ad).toEqual([true, Infinity, 0]);
    }
  }, 60_000);
});
