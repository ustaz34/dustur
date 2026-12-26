// `tools/olcum/reklam-docx-olc.mjs`: gerçek bir bültenin ölçüsünü yalnız sayıyla veren betik. Belgeler uydurmadır; betik ağa çıkmaz.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { pdfKur } from "./kaynak/pdf-kur";
import { belgeXml, cizim, docxXml, docxYap, p, paragraf } from "./yardimci/docx-yap";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BETIK = join(KOK, "tools", "olcum", "reklam-docx-olc.mjs");

const kapak = (no: number): string[] => ["BASIN BÜLTENİ", "Toplantı Tarihi : 8 Ekim 2026", `Toplantı Sayısı : ${no}`];
const KARARLAR = [
  "1)",
  "Dosya No: 2026/1001",
  "Şikayet Edilen: Örnekil Ticaret A.Ş.",
  "Şikayet Edilen Reklam: kozmetik ürün tanıtımı",
  "Tespitler: Firma Uydurma Mah. Örnekçiçek Cad. No: 5 adresindedir. Kardelen Sokak girişinde afiş vardır.",
  "Tanıtım @uydurmahesap adlı hesaptan, Dr. Zırtapoz ÖRNEKSOY tarafından yapılmıştır.",
  "Başka bir afiş Papatya Bulvarı üzerindedir.",
  "Değerlendirme/Karar: İdari para cezası verilmesine karar verilmiştir.",
  "2)",
  "Dosya No: 2026/1002",
  "Şikayet Edilen: Uydurmaad DENEMESOY",
  "Şikayet Edilen Reklam: gıda takviyesi tanıtımı",
  "Değerlendirme/Karar: Uydurmaad DENEMESOY hakkında durdurma cezası verilmesine karar verilmiştir.",
  "3)",
  "Dosya No: 2026/1003",
  "Şikayet Edilen Reklam: mobilya satışı",
  "Değerlendirme/Karar: Durdurma cezası verilmesine karar verilmiştir.",
];
/** Betiğin yazabileceği bütün sözcükler: kapalı liste. */
const KARAR_OLCULERI = ["karar", "dosya_numarali_karar", "tarafi_okunamayan_karar", "metni_verilmeyen_karar", "taraf_maskesi", "gercek_kisi_maskesi", "hesap_maskesi", "acik_adres_satiri"];
const OLCULER = new Set([
  ...["dosya_bayt", "docx", "okuma_ms_ilk", "okuma_ms_en_kisa", "acildi", "metin_karakter", "metin_satir", "resim", "buyuk_resim", "gomulu_belge", "bolme_ms_ilk", "bolme_ms_en_kisa", "numara", "okunan_numara"],
  ...KARAR_OLCULERI,
  ...KARAR_OLCULERI.map((o) => `resimsiz_${o}`),
]);
/** Birden çok sayı yazan satırlar: sayı adedi. */
const YERLER: Readonly<Record<string, number>> = { buyuk_yer: 4, kume_yer: 3 };
const HATALAR = ["ayristirma/kimlik_uyusmazligi", "ayristirma/belge_html", "ayristirma_kaymasi/karar_siniri_yok", "pdf_donusturulemedi/docx_bozuk", "pdf_donusturulemedi/metin_katmani_yok"];
const SURELER = /^(?:okuma|bolme)_ms_(?:ilk|en_kisa) /;

describe("Reklam bülteni ölçümü", { timeout: 60_000 }, () => {
  let dizin: string;
  beforeAll(() => {
    dizin = mkdtempSync(join(tmpdir(), "reklam-docx-olc-"));
  });
  afterAll(() => rmSync(dizin, { recursive: true, force: true }));

  function olc(belge: string | Uint8Array, sayi = "336"): { kod: number | null; satirlar: string[]; sayilar: Record<string, number> } {
    const yol = join(dizin, "Uydurmaad belgesi.docx");
    writeFileSync(yol, belge);
    const s = spawnSync(process.execPath, [BETIK, yol, sayi], { encoding: "utf-8", cwd: dizin });
    expect(s.stderr).toBe("");
    expect(readdirSync(dizin)).toEqual(["Uydurmaad belgesi.docx"]);
    const satirlar = s.stdout.trimEnd().split("\n");
    for (const satir of satirlar) {
      const [ad, deger, ...fazla] = satir.split(" ") as [string, string];
      if (ad in YERLER) {
        expect([deger, ...fazla]).toHaveLength(YERLER[ad]!);
        for (const sayi of [deger, ...fazla]) expect(sayi).toMatch(/^\d+(?:\.\d)?$/);
        continue;
      }
      expect(fazla).toEqual([]);
      if (ad === "hata") expect(HATALAR).toContain(deger);
      else expect([OLCULER.has(ad), /^-?\d+$/.test(deger), satir]).toEqual([true, true, satir]);
    }
    return { kod: s.status, satirlar, sayilar: Object.fromEntries(satirlar.filter((x) => !/^(?:hata|buyuk_yer|kume_yer) /.test(x)).map((x) => [x.split(" ")[0]!, Number(x.split(" ")[1])])) };
  }
  const belge = (no: number, ...resimler: string[]): Uint8Array => docxXml(belgeXml([...[...kapak(no), ...KARARLAR].map(paragraf), ...resimler].join("")));
  const LOGO = p(cizim(3, 3));

  test("bütün sayılar", () => {
    const b = belge(336, LOGO);
    const { kod, satirlar, sayilar } = olc(b);
    expect(kod).toBe(0);
    expect(satirlar.filter((s) => !SURELER.test(s))).toEqual([
      `dosya_bayt ${b.length}`,
      "acildi 1",
      `metin_karakter ${[...kapak(336), ...KARARLAR].join("\n").length}`,
      "metin_satir 20",
      "docx 1",
      "resim 1",
      "buyuk_resim 0",
      "gomulu_belge 0",
      "numara 1",
      "karar 3",
      "dosya_numarali_karar 3",
      "tarafi_okunamayan_karar 1",
      "metni_verilmeyen_karar 1",
      "taraf_maskesi 2",
      "gercek_kisi_maskesi 1",
      "hesap_maskesi 1",
      "acik_adres_satiri 2",
    ]);
    expect(Object.keys(sayilar).filter((a) => SURELER.test(`${a} `))).toEqual(["okuma_ms_ilk", "okuma_ms_en_kisa", "bolme_ms_ilk", "bolme_ms_en_kisa"]);
  });

  test("büyük resimde kapının verdiği de resim sayılmasa verilecek olan da ölçülür", () => {
    const { kod, sayilar } = olc(belge(336, LOGO, p(cizim(16, 9))));
    expect(kod).toBe(0);
    expect(sayilar).toMatchObject({ resim: 2, buyuk_resim: 1, karar: 3, metni_verilmeyen_karar: 3, taraf_maskesi: 0, resimsiz_karar: 3, resimsiz_metni_verilmeyen_karar: 1, resimsiz_taraf_maskesi: 2, resimsiz_acik_adres_satiri: 2 });
    expect(olc(belge(336)).satirlar.join("\n")).not.toContain("resimsiz_");
  });

  test("büyük resmin ve kümenin ölçüsü, payı ve kaçıncı karardan sonra geldiği", () => {
    const uc = KARARLAR.indexOf("3)");
    const metin = (...s: string[]): string => s.map(paragraf).join("");
    const govde = [
      p(cizim(16.04, 2.5)), // antet
      metin(...kapak(336)),
      p(cizim(12, 9)), // kapağın altı: hâlâ ilk karardan önce
      metin(...KARARLAR.slice(0, uc)),
      p(cizim(8, 14), cizim(3, 3), cizim(8, 14)),
      metin(...KARARLAR.slice(uc)),
      p(cizim(0, 0)),
      '<w:altChunk r:id="rId9"/>',
    ].join("");
    const { satirlar, sayilar } = olc(docxXml(belgeXml(govde)));
    expect(satirlar.filter((s) => s.includes("_yer "))).toEqual(["buyuk_yer 16 2.5 6.4 0", "buyuk_yer 12 9 17.3 0", "kume_yer 3 37.4 2", "buyuk_yer 0 0 100 3"]);
    expect(sayilar).toMatchObject({ resim: 6, buyuk_resim: 4, gomulu_belge: 1, karar: 3, metni_verilmeyen_karar: 3 });
  });

  test("numara: başka bültende hangi numaranın okunduğu, okunamayanda 0", () => {
    const baska = olc(belge(374));
    expect(baska.kod).toBe(1);
    expect(baska.satirlar).toContain("hata ayristirma/kimlik_uyusmazligi");
    expect(baska.sayilar).toMatchObject({ numara: -1, okunan_numara: 374, karar: 3, metni_verilmeyen_karar: 1 });
    const yok = olc(docxYap(KARARLAR));
    expect(yok.kod).toBe(1);
    expect(yok.sayilar).toMatchObject({ numara: 0, karar: 3 });
    expect(yok.sayilar).not.toHaveProperty("okunan_numara");
  });

  test("dosya numarası okunamayan karar ayrı sayılır", () => {
    const { sayilar } = olc(docxYap([...kapak(336), ...KARARLAR.map((s) => s.replace("Dosya No: 2026/1002", "Dosya No: Uydurmaad"))]));
    expect(sayilar).toMatchObject({ karar: 3, dosya_numarali_karar: 2 });
  });

  test.each<[string, () => string | Uint8Array, string, Record<string, number>]>([
    ["yarım arşiv", () => belge(336).slice(0, 300), "hata pdf_donusturulemedi/docx_bozuk", { docx: 0, acildi: 0 }],
    ["web sayfası", () => "<html><body>Uydurmaad DENEMESOY</body></html>", "hata ayristirma/belge_html", { docx: 0, acildi: 0 }],
    ["yalnız resim", () => docxXml(belgeXml(p(cizim(17, 24)))), "hata pdf_donusturulemedi/metin_katmani_yok", { docx: 1, acildi: 0, resim: 1, buyuk_resim: 1 }],
    ["karar sınırı yok", () => docxYap([...kapak(336), "Uydurmaad DENEMESOY hakkında yazı."]), "hata ayristirma_kaymasi/karar_siniri_yok", { docx: 1, acildi: 1, metin_satir: 4 }],
  ])("%s: yalnız hata kodu", (_ad, yap, hata, beklenen) => {
    const { kod, satirlar, sayilar } = olc(yap());
    expect(kod).toBe(1);
    expect(satirlar).toContain(hata);
    expect(sayilar).toMatchObject(beklenen);
    expect(sayilar).not.toHaveProperty("karar");
  });

  test("PDF bülten de ölçülür; resim sayısı yalnız DOCX'te vardır", () => {
    const satirlar = [...kapak(336), ...KARARLAR];
    const { kod, sayilar } = olc(pdfKur([{ metin: satirlar.map((s, i) => [50, 800 - 11 * i, s] as const) }]));
    expect(kod).toBe(0);
    expect(sayilar).toMatchObject({ docx: 0, acildi: 1, numara: 1, karar: 3 });
    expect(sayilar).not.toHaveProperty("resim");
  });

  test("yanlış kullanım ve olmayan dosya: hiçbir ölçü yazılmaz", () => {
    for (const argumanlar of [[], [join(dizin, "a.docx")], [join(dizin, "a.docx"), "0"], [join(dizin, "a.docx"), "336x"], [join(dizin, "a.docx"), "336", "1"], [join(dizin, "yok.docx"), "336"]]) {
      const s = spawnSync(process.execPath, [BETIK, ...argumanlar], { encoding: "utf-8" });
      expect([s.status, s.stdout]).toEqual([2, ""]);
      expect(s.stderr).toMatch(argumanlar.length === 2 && argumanlar[1] === "336" ? /^dosya okunamadı: ENOENT\n$/ : /^kullanım: /);
    }
  });

  test("açık adres kalıbı kabul betiğininkiyle aynıdır", () => {
    const py = readFileSync(join(KOK, "tools", "kabul", "kurum_kabul.py"), "utf-8").replace(/\r\n/g, "\n");
    const [, buyuk, kucuk] = /^_B, _K = "([^"]+)", "([^"]+)"$/m.exec(py)!;
    const sinir = /^_SINIR, _SON = f"([^"]+)"/m.exec(py)![1]!.replace("{_B}", buyuk!).replace("{_K}", kucuk!);
    const ara = /^_ARA = r"([^"]+)"$/m.exec(py)![1]!;
    const sokak = /^_SOKAK = re\.compile\(\n {4}rf"(.+)"\n\)$/m.exec(py)![1]!;
    const beklenen = sokak.replaceAll("{_SINIR}", sinir).replaceAll("{_ARA}", ara).replaceAll("{_B}", buyuk!).replaceAll("{{", "{").replaceAll("}}", "}").replaceAll("\\w", "\\p{L}\\p{N}_");
    const js = /^const ACIK_ADRES = \/(.+)\/gu;$/m.exec(readFileSync(BETIK, "utf-8").replace(/\r\n/g, "\n"))![1];
    expect(js).toBe(beklenen);
  });
});
