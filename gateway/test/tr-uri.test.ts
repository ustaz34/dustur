// tr:// adresleri testleri (Task 13): src/tr-uri.ts.
//
// Tek kaynak contract/tr-uri.md belgesidir. İki dilde ortak örnekler contract/fixtures/tr-uri/ornekler.json dosyasındadır;
// Python karşılığı adapters-tr/tests/test_truri_ortak.py aynı dosyayı okur (Python'daki üreticiler: hukuk_tr/truri.py).
// Belgedeki slug ve katlama tabloları ile örnek adresler burada belgeden okunup sınanır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

import { Sonuc } from "../src/tipler";
import {
  ASAMA1_TURLERI,
  ASAMA2_TURLERI,
  aymUri,
  ayristir,
  DIGER_MEVZUAT_TURLERI,
  KANUN_NO_AZAMI_HANE,
  kanunUri,
  kararUri,
  kunyedenUri,
  mevzuatUri,
  mulgaTuruMu,
  rgUri,
  slug,
  uret,
  type TrUri,
} from "../src/tr-uri";
import gecerliBelgeli from "../../contract/fixtures/zarf/gecerli_belgeli.json";
import gecerliKarisik from "../../contract/fixtures/zarf/gecerli_karisik_tipler.json";
import gecerliSonucVar from "../../contract/fixtures/zarf/gecerli_sonuc_var.json";
import isciArama from "../../contract/fixtures/isci/arama.json";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BELGE = readFileSync(join(KOK, "contract", "tr-uri.md"), "utf-8");
const ORNEKLER = JSON.parse(readFileSync(join(KOK, "contract", "fixtures", "tr-uri", "ornekler.json"), "utf-8")) as Ornekler;

type Ornekler = {
  slug: { girdi: string; slug: string }[];
  kanun: { no: string; madde: string | null; uri: string | null; hata?: boolean }[];
  rg: { tarih: string; mukerrer: number | null; sira: number; bolum?: number | null; ek?: number | null; uri: string | null; hata?: boolean }[];
  karar: { tur: string; birim: string | null; esas_no: string | null; karar_no: string | null; uri: string | null }[];
  aym: { tip: string; no: string | null; uri: string | null }[];
  gecerli_uriler: { uri: string; tur: string; parcalar: Record<string, string> }[];
  gecersiz_uriler: { uri: string; neden: string }[];
  gecerli_asama2: { uri: string; tur: string; parcalar: Record<string, string> }[];
  gecersiz_asama2: { uri: string; neden: string }[];
};

// --- belge tabloları (Python testiyle aynı ayrıştırma) --------------------------------------------

/** Belgede `baslikSatiri` ile başlayan markdown tablosunun gövde satırları (hücreler). */
function tablo(baslikSatiri: string): string[][] {
  const satirlar = BELGE.split(/\r?\n/).map((s) => s.trim());
  const i = satirlar.indexOf(baslikSatiri);
  expect(i, `belgede tablo yok: ${baslikSatiri}`).toBeGreaterThanOrEqual(0);
  const sonuc: string[][] = [];
  for (const satir of satirlar.slice(i + 2)) {
    if (!satir.startsWith("|")) break;
    sonuc.push(
      satir
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((h) => h.trim()),
    );
  }
  return sonuc;
}

function tirnaksiz(hucre: string): string {
  expect(hucre.startsWith("`") && hucre.endsWith("`"), hucre).toBe(true);
  return hucre.slice(1, -1);
}

/** Belgenin "Örnekler" kod bloğundaki adresler. */
function belgeOrnekAdresleri(): string[] {
  const baslangic = BELGE.indexOf("### Örnekler");
  const blok = BELGE.slice(baslangic).split("```")[1] ?? "";
  return blok
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith("tr://"));
}

// --- adres gidiş dönüş ----------------------------------------------------------------------------

describe("ayristir / uret", () => {
  test("test_uri_gidis_donus", () => {
    const adresler = [
      "tr://kanun/6698/m5/f2/b-f",
      "tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989",
      "tr://rg/2023-05-08/M1/1",
      "tr://rg/2026-12-18/0",
    ];
    for (const adres of adresler) {
      const k = ayristir(adres);
      expect(k, adres).not.toBeNull();
      expect(uret(k!), adres).toBe(adres);
    }
    expect(ayristir("tr://kanun/6698/m5/f2/b-f")).toEqual({
      tur: "kanun",
      parcalar: { no: "6698", madde: "5", fikra: "2", bent: "f" },
    });
    expect(ayristir("tr://rg/2023-05-08/M1/1")).toEqual({
      tur: "rg",
      parcalar: { tarih: "2023-05-08", mukerrer: "1", sira: "1" },
    });
    expect(ayristir("tr://rg/2026-12-18/0")).toEqual({ tur: "rg", parcalar: { tarih: "2026-12-18", sira: "0" } });
    expect(ayristir("tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989")).toEqual({
      tur: "yargitay",
      parcalar: { birim: "9-hukuk-dairesi", esas: "2026-6327", karar: "2026-10989" },
    });
  });

  test("test_turkce_daire_slug", () => {
    expect(slug("(Kapatılan)15. Ceza Dairesi")).toBe("15-ceza-dairesi");
  });

  test("test_gecersiz_uri_null", () => {
    for (const { uri, neden } of ORNEKLER.gecersiz_uriler) {
      expect(ayristir(uri), `${JSON.stringify(uri)}: ${neden}`).toBeNull();
    }
    for (const { uri, neden } of ORNEKLER.gecersiz_asama2) {
      expect(ayristir(uri), `${JSON.stringify(uri)}: ${neden}`).toBeNull();
    }
    // dize olmayan girdi
    for (const bozuk of [null, undefined, 5, {}, ["tr://kanun/6698"]]) {
      expect(ayristir(bozuk as unknown as string)).toBeNull();
    }
  });

  test("test_asama2_turu_ayristirilir", () => {
    expect(ayristir("tr://yonetmelik/200812/m3")).toEqual({ tur: "yonetmelik", parcalar: { no: "200812", madde: "3" } });
    expect(ayristir("tr://kurul/kvkk/2024-123")).toEqual({ tur: "kurul", parcalar: { kurul: "kvkk", karar_no: "2024-123" } });
    expect(ayristir("tr://khk/375")?.tur).toBe("khk");
    expect(ayristir("tr://cbk/4/m3")?.tur).toBe("cbk");
    for (const { uri, tur, parcalar } of ORNEKLER.gecerli_asama2) {
      const k = ayristir(uri);
      expect(k, uri).toEqual({ tur, parcalar });
      expect(uret(k!), uri).toBe(uri);
    }
    expect([...ASAMA2_TURLERI].sort()).toEqual(["kurul"]);
    expect([...DIGER_MEVZUAT_TURLERI].sort()).toEqual(["cbk", "khk", "mulga", "teblig", "yonetmelik"]);
    expect([...ASAMA1_TURLERI].sort()).toEqual(["aym", "danistay", "istinaf", "kanun", "rg", "yargitay", "yerel"]);
  });

  // --- Task 6: yönetmelik, tebliğ, CBK, KHK --------------------------------------------------------------------------------------

  test("yonetmelik_uri_ayristirilir_ve_uretilir (gidiş-dönüş; madde isteğe bağlı)", () => {
    const ornekler: [string, Record<string, string>][] = [
      ["tr://yonetmelik/46293", { no: "46293" }],
      ["tr://yonetmelik/46293/m5", { no: "46293", madde: "5" }],
      ["tr://yonetmelik/200915478/m53-a", { no: "200915478", madde: "53-a" }],
      ["tr://yonetmelik/0123/m1", { no: "0123", madde: "1" }], // baştaki sıfır ayrıştırmada korunur (normalleştirme çözücünündür)
    ];
    for (const [uri, parcalar] of ornekler) {
      const k = ayristir(uri);
      expect(k, uri).toEqual({ tur: "yonetmelik", parcalar });
      expect(uret(k!), uri).toBe(uri);
    }
    expect(uret({ tur: "yonetmelik", parcalar: { no: "46293" } })).toBe("tr://yonetmelik/46293");
    expect(uret({ tur: "yonetmelik", parcalar: { no: "46293", madde: "5" } })).toBe("tr://yonetmelik/46293/m5");
  });

  test("teblig_turu_eklendi (ayrıştırılır, üretilir, Aşama 2 değildir)", () => {
    expect(DIGER_MEVZUAT_TURLERI).toContain("teblig");
    expect((ASAMA2_TURLERI as readonly string[]).includes("teblig")).toBe(false);
    expect(ayristir("tr://teblig/46269")).toEqual({ tur: "teblig", parcalar: { no: "46269" } });
    expect(ayristir("tr://teblig/46269/m2")).toEqual({ tur: "teblig", parcalar: { no: "46269", madde: "2" } });
    expect(uret({ tur: "teblig", parcalar: { no: "46269", madde: "2" } })).toBe("tr://teblig/46269/m2");
  });

  test.each([
    ["cbk", "tr://cbk/1", { no: "1" }],
    ["cbk", "tr://cbk/4/m3", { no: "4", madde: "3" }],
    ["khk", "tr://khk/375", { no: "375" }],
    ["khk", "tr://khk/375/m5", { no: "375", madde: "5" }],
    ["mulga", "tr://mulga/818", { no: "818" }],
    ["mulga", "tr://mulga/818/m125", { no: "818", madde: "125" }],
    ["mulga", "tr://mulga/1475/m13-a", { no: "1475", madde: "13-a" }],
  ])("%s adresi tr://<tur>/<mevzuat_no>[/m<madde>] biçiminde ayrıştırılır (%s)", (tur, uri, parcalar) => {
    expect(ayristir(uri)).toEqual({ tur, parcalar });
    expect(uret(ayristir(uri)!)).toBe(uri);
  });

  test("kanun_dışı_mevzuat: fıkra, bent, eski yol biçimi ve bozuk parçalar ayrıştırılmaz; uret RangeError verir", () => {
    for (const uri of ["tr://yonetmelik/1/m5/f2", "tr://teblig/1/m5/f2/b-a", "tr://khk/ornek", "tr://cbk/2020/1", "tr://yonetmelik/1/m", "tr://teblig/1/", "tr://khk/1/m5-A", "tr://tebliğ/1"]) {
      expect(ayristir(uri), uri).toBeNull();
    }
    for (const k of [
      { tur: "yonetmelik", parcalar: { yol: "375" } }, // eski yol parçası
      { tur: "khk", parcalar: { no: "375", fikra: "1" } },
      { tur: "teblig", parcalar: {} },
      { tur: "cbk", parcalar: { no: "x" } },
    ] as TrUri[]) {
      expect(() => uret(k), JSON.stringify(k)).toThrow(RangeError);
    }
  });

  test("kurul_hala_asama2: tr://kurul/... ayrıştırılır ve Aşama 2 türü olarak kalır (çözücü yalnız kvkk'yı bağlar: federasyon.test.ts \"KVKK Kurul kararları\")", () => {
    expect(ayristir("tr://kurul/kvkk/2024-123")).toEqual({ tur: "kurul", parcalar: { kurul: "kvkk", karar_no: "2024-123" } });
    expect((ASAMA2_TURLERI as readonly string[]).includes("kurul")).toBe(true);
    expect((DIGER_MEVZUAT_TURLERI as readonly string[]).includes("kurul")).toBe(false);
  });

  test("mevzuatUri: kanunUri ile aynı numara ve madde kuralları; yalnız kanun dışı türler", () => {
    expect(mevzuatUri("yonetmelik", "46293")).toBe("tr://yonetmelik/46293");
    expect(mevzuatUri("teblig", "46269", "2")).toBe("tr://teblig/46269/m2");
    expect(mevzuatUri("khk", "375", "53/A")).toBe("tr://khk/375/m53-a");
    expect(mevzuatUri("cbk", "1", "Ek Madde 1")).toBe("tr://cbk/1"); // tanımsız madde biçimi: kanun düzeyine iner
    expect([mevzuatUri("cbk", "1", "ek 1"), mevzuatUri("mulga", "506", "geçici 20")]).toEqual(["tr://cbk/1/ek-m1", "tr://mulga/506/gecici-m20"]);
    expect(mevzuatUri("mulga", "818", "125")).toBe("tr://mulga/818/m125");
    expect(mevzuatUri("mulga", "1475", "13/A")).toBe("tr://mulga/1475/m13-a");
    expect(mevzuatUri("khk", "abc")).toBeNull();
    expect(mevzuatUri("khk", "1".repeat(KANUN_NO_AZAMI_HANE + 1))).toBeNull();
    expect(mevzuatUri("kanun", "6698")).toBeNull(); // kanun için kanunUri
    expect(mevzuatUri("kurul", "1")).toBeNull();
    for (const tur of DIGER_MEVZUAT_TURLERI) {
      const adres = mevzuatUri(tur, "7", "5")!;
      expect(uret(ayristir(adres)!)).toBe(adres);
    }
  });

  test.each([
    ["MULGA", true],
    ["MULGA_KHK", true],
    ["MULGA_CBK", true],
    ["MULGA_YONETMELIK", true], // ölçülmedi; önekle tanınır: kaynak yeni bir mülga türü eklerse yürürlükte sanılmaz
    ["mulga_khk", true],
    [" MULGA ", true],
    ["5", true], // Bedesten sayısal kodu
    ["MULGAT", false],
    ["YENI_MULGA", false],
    ["KANUN", false],
    ["CB_KARAR", false],
    ["55", false],
    ["", false],
  ])("mulgaTuruMu(%j) → %s", (tur, beklenen) => {
    expect(mulgaTuruMu(tur)).toBe(beklenen);
  });

  test("ortak örneklerdeki her geçerli adres ayrıştırılır, beklenen parçaları verir ve gidiş dönüş yapar", () => {
    expect(ORNEKLER.gecerli_uriler.length).toBeGreaterThanOrEqual(18);
    for (const { uri, tur, parcalar } of ORNEKLER.gecerli_uriler) {
      const k = ayristir(uri);
      expect(k, uri).toEqual({ tur, parcalar });
      expect(uret(k!), uri).toBe(uri);
    }
  });

  test("belgedeki her örnek adres ortak örneklerde bulunur, ayrıştırılır ve gidiş dönüş yapar", () => {
    const belgeAdresleri = belgeOrnekAdresleri();
    expect(belgeAdresleri.length).toBeGreaterThanOrEqual(12);
    const ortak = new Set(ORNEKLER.gecerli_uriler.map((o) => o.uri));
    for (const adres of belgeAdresleri) {
      expect(ortak.has(adres) || ORNEKLER.kanun.some((o) => o.uri === adres) || ORNEKLER.karar.some((o) => o.uri === adres), adres).toBe(true);
      const k = ayristir(adres);
      expect(k, adres).not.toBeNull();
      expect(uret(k!), adres).toBe(adres);
    }
  });

  test("uret: geçersiz parçalar için RangeError (tahmini adres üretmez)", () => {
    const kotu: TrUri[] = [
      { tur: "kanun", parcalar: {} },
      { tur: "kanun", parcalar: { no: "abc" } },
      { tur: "kanun", parcalar: { no: "6698", fikra: "2" } }, // madde olmadan fıkra
      { tur: "kanun", parcalar: { no: "6698", onek: "gecici" } }, // madde olmadan önek
      { tur: "kanun", parcalar: { no: "6698", onek: "geçici", madde: "3" } }, // önek adreste ASCII'dir
      { tur: "kanun", parcalar: { no: "6698", madde: "5", bent: "f" } }, // fıkra olmadan bent
      { tur: "kanun", parcalar: { no: "6698", fazla: "x" } }, // bilinmeyen parça
      { tur: "rg", parcalar: { tarih: "2023-02-30", sira: "1" } },
      { tur: "rg", parcalar: { tarih: "2023-05-08", mukerrer: "0", sira: "1" } },
      { tur: "yargitay", parcalar: { birim: "9-Hukuk", esas: "2026-1", karar: "2026-2" } },
      { tur: "aym", parcalar: { tip: "diger", no: "2019-1" } },
      { tur: "bilinmeyen" as TrUri["tur"], parcalar: {} },
    ];
    for (const k of kotu) expect(() => uret(k), JSON.stringify(k)).toThrow(RangeError);
  });

  test("takvim: artık yıl kuralı ve dört haneli yıl; 0000 yılı geçersiz", () => {
    expect(ayristir("tr://rg/2024-02-29/1")).not.toBeNull();
    expect(ayristir("tr://rg/2000-02-29/1")).not.toBeNull();
    expect(ayristir("tr://rg/1900-02-29/1")).toBeNull();
    expect(ayristir("tr://rg/2100-02-29/1")).toBeNull();
    expect(ayristir("tr://rg/2023-04-31/1")).toBeNull();
    expect(ayristir("tr://rg/2023-12-31/1")).not.toBeNull();
    expect(ayristir("tr://rg/0001-01-01/1")).not.toBeNull();
    expect(ayristir("tr://rg/0000-01-01/1")).toBeNull(); // Python date en küçük yılı 1'dir
  });
});

// --- slug -----------------------------------------------------------------------------------------

describe("slug", () => {
  test("belgedeki slug tablosunun her satırı", () => {
    const satirlar = tablo("| Girdi | Slug |");
    expect(satirlar.length).toBeGreaterThanOrEqual(12);
    for (const [girdi, beklenen] of satirlar) {
      expect(slug(tirnaksiz(girdi!)), girdi).toBe(tirnaksiz(beklenen!));
    }
  });

  test("belgedeki katlama tablosunun her harfi", () => {
    const satirlar = tablo("| Girdi | Çıktı |");
    expect(satirlar.length).toBeGreaterThanOrEqual(9);
    for (const [girdiHucresi, ciktiHucresi] of satirlar) {
      const cikti = tirnaksiz(ciktiHucresi!);
      const harfler = [...girdiHucresi!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
      expect(harfler.length).toBeGreaterThan(0);
      for (const harf of harfler) expect(slug(harf), harf).toBe(cikti);
    }
  });

  test("ortak örnekler belgedeki her slug satırını ve her katlama harfini içerir", () => {
    const ortak = new Map(ORNEKLER.slug.map((o) => [o.girdi, o.slug]));
    for (const [girdi, beklenen] of tablo("| Girdi | Slug |")) {
      expect(ortak.get(tirnaksiz(girdi!)), girdi).toBe(tirnaksiz(beklenen!));
    }
    for (const [girdiHucresi, ciktiHucresi] of tablo("| Girdi | Çıktı |")) {
      for (const m of girdiHucresi!.matchAll(/`([^`]+)`/g)) {
        expect(ortak.get(m[1]!), m[1]).toBe(tirnaksiz(ciktiHucresi!));
      }
    }
  });

  test("ortak slug örneklerinin hepsi", () => {
    expect(ORNEKLER.slug.length).toBeGreaterThanOrEqual(60);
    for (const { girdi, slug: beklenen } of ORNEKLER.slug) {
      expect(slug(girdi), JSON.stringify(girdi)).toBe(beklenen);
    }
  });

  test("yalnız baştaki önek atılır; boş kalırsa boş döner", () => {
    expect(slug("9. Hukuk Dairesi (Kapatılan)")).toBe("9-hukuk-dairesi-kapatilan");
    expect(slug("(Kapatılan)(Kapatılan) 9. Daire")).toBe("kapatilan-9-daire");
    expect(slug("")).toBe("");
    expect(slug("(Kapatılan)")).toBe("");
    expect(slug("é€")).toBe("");
  });

  test("katlama JS'in yerel ayarına bağlı değildir (toLowerCase / toLocaleLowerCase farkı sızmaz)", () => {
    expect(slug("IĞDIR")).toBe("igdir");
    expect(slug("İZMİR")).toBe("izmir");
    expect(slug("ISPARTA")).toBe("isparta");
  });
});

// --- üreticiler (Python truri.py ile aynı davranış) ----------------------------------------------

describe("üreticiler: ortak örnekler", () => {
  test("kararUri", () => {
    expect(ORNEKLER.karar.length).toBeGreaterThanOrEqual(30);
    for (const o of ORNEKLER.karar) {
      expect(kararUri(o.tur, o.birim, o.esas_no, o.karar_no), JSON.stringify(o)).toBe(o.uri);
    }
  });

  test("kanunUri (Python ValueError ⇔ TS null)", () => {
    expect(ORNEKLER.kanun.length).toBeGreaterThanOrEqual(25);
    for (const o of ORNEKLER.kanun) {
      expect(kanunUri(o.no, o.madde), JSON.stringify(o)).toBe(o.uri);
      if (o.hata) expect(o.uri).toBeNull();
    }
  });

  test("rgUri (Python ValueError ⇔ TS null)", () => {
    expect(ORNEKLER.rg.length).toBeGreaterThanOrEqual(8);
    for (const o of ORNEKLER.rg) {
      expect(rgUri(o.tarih, o.mukerrer, o.sira, o.bolum, o.ek), JSON.stringify(o)).toBe(o.uri);
    }
  });

  test("aymUri", () => {
    for (const o of ORNEKLER.aym) {
      expect(aymUri(o.tip, o.no), JSON.stringify(o)).toBe(o.uri);
    }
  });

  test("üretilen her adres kanonik: ayrıştırılır ve gidiş dönüş yapar", () => {
    const uretilen = [
      ...ORNEKLER.kanun.map((o) => o.uri),
      ...ORNEKLER.rg.map((o) => o.uri),
      ...ORNEKLER.karar.map((o) => o.uri),
      ...ORNEKLER.aym.map((o) => o.uri),
    ].filter((u): u is string => u !== null);
    expect(uretilen.length).toBeGreaterThan(40);
    for (const u of uretilen) {
      const k = ayristir(u);
      expect(k, u).not.toBeNull();
      expect(uret(k!), u).toBe(u);
    }
  });

  test("madde harf eki: yalnız slug 1. adımı, sonuç [a-z]+; katlanamayan karakter içeren ek yazılmaz (kanun düzeyi)", () => {
    for (const madde of ["5/aé", "5/Aé", "5/éa", "5/ß", "5/a-b", "5/a_b", "5/a1", "5/a b", "5/é", "5/i\u0307", "5/Ǆ"]) {
      expect(kanunUri("5237", madde), madde).toBe("tr://kanun/5237");
    }
    expect(kanunUri("5237", "5/ç")).toBe("tr://kanun/5237/m5-c");
    expect(kanunUri("5237", "5/A")).toBe("tr://kanun/5237/m5-a");
    expect(kanunUri("5237", "5/ab")).toBe("tr://kanun/5237/m5-ab");
    expect(kanunUri("5237", "5/İ")).toBe("tr://kanun/5237/m5-i");
    expect(kanunUri("5237", "5/S\u0327")).toBe("tr://kanun/5237/m5-s"); // NFD Ş → NFC → s
  });

  test("tarih ve sıra TS'te ek doğrulama alır (Python date tipi bunu zaten sağlar)", () => {
    expect(rgUri("2023-02-30", null, 1)).toBeNull();
    expect(rgUri("2023-5-8", null, 1)).toBeNull();
    expect(rgUri("", null, 1)).toBeNull();
    expect(rgUri("2023-05-08", 1.5, 1)).toBeNull();
    expect(rgUri("2023-05-08", null, 1.5)).toBeNull();
    expect(rgUri("2023-05-08", null, Number.NaN)).toBeNull();
    expect(rgUri("2023-05-08", null, Number.POSITIVE_INFINITY)).toBeNull();
    expect(rgUri("2023-05-08", null, 2 ** 60)).toBeNull(); // güvenli tamsayı değil
    expect(rgUri("2023-05-08", true as unknown as number, 1)).toBeNull();
    expect(rgUri("2023-05-08", null, 5)).toBe("tr://rg/2023-05-08/5");
    for (const bolum of [1.5, Number.NaN, 2 ** 60, "2" as unknown as number]) expect(rgUri("2023-05-08", null, 5, bolum), String(bolum)).toBeNull();
    expect(kanunUri(undefined as unknown as string)).toBeNull();
    expect(kanunUri("6698", 5 as unknown as string)).toBe("tr://kanun/6698"); // Python: dize olmayan madde → kanun düzeyi
    expect(kararUri("yargitay", 5 as unknown as string, "2026/1", "2026/2")).toBeNull();
  });
});

// --- kunyedenUri ----------------------------------------------------------------------------------

function sonuclar(): Sonuc[] {
  const kaynaklar: unknown[][] = [
    gecerliKarisik.sonuclar,
    gecerliSonucVar.sonuclar,
    gecerliBelgeli.sonuclar,
    isciArama.sonuc.ogeler,
  ];
  return kaynaklar.flat().map((s) => Sonuc.parse(s));
}

type KunyeSatiri = { aciklama: string; adaptor: string; sonuc: unknown };
const KUNYELER = (JSON.parse(readFileSync(join(KOK, "contract", "fixtures", "tr-uri", "kunyeler.json"), "utf-8")) as { satirlar: KunyeSatiri[] }).satirlar;

describe("kunyedenUri", () => {
  test("Python adaptörlerinin kurduğu her künye: kunyedenUri(s) === s.tr_uri (tr_uri null olanlar dahil: null → null)", () => {
    expect(KUNYELER.length).toBeGreaterThanOrEqual(60);
    const dolu = KUNYELER.filter((s) => (s.sonuc as { tr_uri: string | null }).tr_uri !== null);
    const bos = KUNYELER.filter((s) => (s.sonuc as { tr_uri: string | null }).tr_uri === null);
    expect(dolu.length).toBeGreaterThanOrEqual(30);
    expect(bos.length).toBeGreaterThanOrEqual(20);
    for (const satir of KUNYELER) {
      const s = Sonuc.parse(satir.sonuc);
      expect(kunyedenUri(s), `${satir.adaptor}: ${satir.aciklama}`).toBe((s as { tr_uri: string | null }).tr_uri);
    }
    expect(new Set(KUNYELER.map((s) => s.adaptor))).toEqual(
      new Set(["bedesten", "yargitay", "aym", "bedesten_mevzuat", "mevzuat_gov", "resmi_gazete"]),
    );
  });

  test("fixture'lardaki tr_uri dolu her künye için Python'un ürettiği adresi yeniden üretir", () => {
    const hepsi = sonuclar();
    const doluOlanlar = hepsi.filter((s) => "tr_uri" in s && s.tr_uri !== null);
    expect(doluOlanlar.length).toBeGreaterThanOrEqual(6);
    for (const s of doluOlanlar) {
      expect(kunyedenUri(s), JSON.stringify(s)).toBe((s as { tr_uri: string }).tr_uri);
    }
  });

  test("karar: türe göre birim (daire ya da mahkeme) ve adres", () => {
    const taban = {
      tip: "karar" as const,
      kaynak: "bedesten",
      kimlik: "bedesten:1",
      daire: null,
      esas_no: "2024/512",
      karar_no: "2025/880",
      karar_tarihi: null,
      resmi_link: "https://ornek.invalid/1",
      tr_uri: null,
      ilk_derece_kaynagi: null,
      alt_mahkeme: null,
      es_kimlikler: [],
    };
    const k = (ek: Record<string, unknown>) => Sonuc.parse({ ...taban, ...ek });
    // adaptörler adı kırpar; baştaki boşluk önek atımını engellemesin
    expect(kunyedenUri(k({ tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire: "  (Kapatılan) 9. Hukuk Dairesi " }))).toBe(
      "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880",
    );
    // yüksek yargı: birim = daire
    expect(kunyedenUri(k({ tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire: "(Kapatılan) 9. Hukuk Dairesi" }))).toBe(
      "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880",
    );
    expect(kunyedenUri(k({ tur: "KYB", mahkeme: "Yargıtay", daire: "Hukuk Genel Kurulu" }))).toBe(
      "tr://yargitay/hukuk-genel-kurulu/2024-512/2025-880",
    );
    // genel kurul esasının ortasındaki daire adrese girmez (`esasNormal`); başka dairede yazım tanınmaz
    for (const daire of ["Hukuk Genel Kurulu", "Ceza Genel Kurulu"])
      for (const esas_no of ["2017/(7)22-2122", "2017/22-2122", "2017/16.HD-2122"])
        expect(kunyedenUri(k({ tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire, esas_no })), esas_no).toMatch(/kurulu\/2017-2122\/2025-880$/);
    expect(kunyedenUri(k({ tur: "YARGITAYKARARI", mahkeme: "Yargıtay", daire: "9. Hukuk Dairesi", esas_no: "2017/(7)22-2122" }))).toBeNull();
    expect(kunyedenUri(k({ tur: "YARGITAY", mahkeme: "Yargıtay", daire: "9. Hukuk Dairesi", kaynak: "yargitay" }))).toBe(
      "tr://yargitay/9-hukuk-dairesi/2024-512/2025-880",
    );
    expect(kunyedenUri(k({ tur: "DANISTAYKARAR", mahkeme: "Danıştay", daire: "10. Daire" }))).toBe(
      "tr://danistay/10-daire/2024-512/2025-880",
    );
    // ilk derece ve istinaf: birim = mahkeme
    expect(kunyedenUri(k({ tur: "YERELHUKUK", mahkeme: "İstanbul 23. Asliye Ticaret Mahkemesi" }))).toBe(
      "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-512/2025-880",
    );
    expect(kunyedenUri(k({ tur: "ISTINAFHUKUK", mahkeme: "Ankara BAM 4. Hukuk Dairesi" }))).toBe(
      "tr://istinaf/ankara-bam-4-hukuk-dairesi/2024-512/2025-880",
    );
    // AYM: esas numarasından
    expect(kunyedenUri(k({ tur: "AYM_NORM", mahkeme: "Anayasa Mahkemesi", esas_no: "2020/45", karar_no: "2021/9" }))).toBe(
      "tr://aym/norm/2020-45",
    );
    expect(kunyedenUri(k({ tur: "AYM_BIREYSEL", mahkeme: "Anayasa Mahkemesi", esas_no: "2019/12345", karar_no: null }))).toBe(
      "tr://aym/bireysel/2019-12345",
    );
  });

  test("Object.prototype adları tür sayılmaz (constructor, __proto__ ...): null", () => {
    const taban = {
      tip: "karar" as const,
      kaynak: "bedesten",
      kimlik: "bedesten:1",
      mahkeme: "Yargıtay",
      daire: "9. Hukuk Dairesi",
      esas_no: "2024/512",
      karar_no: "2025/880",
      resmi_link: "https://ornek.invalid/1",
    };
    for (const tur of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf", "__defineGetter__", "prototype"]) {
      const k = Sonuc.parse({ ...taban, tur });
      expect(kunyedenUri(k), tur).toBeNull();
    }
    // JSON.parse ile gelen gerçek "__proto__" anahtarlı değer de zararsızdır
    const k = Sonuc.parse(JSON.parse('{"tip":"karar","kaynak":"b","kimlik":"b:1","tur":"__proto__","mahkeme":"x","esas_no":"2024/1","karar_no":"2025/2","resmi_link":"https://ornek.invalid/1","daire":"9. Daire"}'));
    expect(kunyedenUri(k)).toBeNull();
    // ayrıştırıcı da ad olarak "constructor" gibi bir türü kabul etmez
    for (const uri of ["tr://constructor/1", "tr://__proto__/1", "tr://toString/1"]) expect(ayristir(uri)).toBeNull();
  });

  test("üretilemiyorsa null (tahmin yok)", () => {
    const taban = {
      tip: "karar" as const,
      kaynak: "bedesten",
      kimlik: "bedesten:1",
      mahkeme: "Yargıtay",
      esas_no: "2024/512",
      resmi_link: "https://ornek.invalid/1",
    };
    const k = (ek: Record<string, unknown>) => Sonuc.parse({ ...taban, ...ek });
    expect(kunyedenUri(k({ tur: "YARGITAYKARARI", daire: null, karar_no: "2025/880" }))).toBeNull(); // daire yok
    expect(kunyedenUri(k({ tur: "YARGITAYKARARI", daire: "9. Hukuk Dairesi", karar_no: null }))).toBeNull(); // karar no yok
    expect(kunyedenUri(k({ tur: "YARGITAYKARARI", daire: "(Kapatılan)", karar_no: "2025/880" }))).toBeNull(); // boş slug
    expect(kunyedenUri(k({ tur: "YARGITAYKARARI", daire: "9. Hukuk Dairesi", karar_no: "2025/880", esas_no: "512" }))).toBeNull();
    expect(kunyedenUri(k({ tur: "YENITUR", daire: "9. Hukuk Dairesi", karar_no: "2025/880" }))).toBeNull(); // bilinmeyen tür
    // Bedesten `birimAdi` yoksa adaptör mahkemeyi türün kendisine eşler: gerçek mahkeme adı yok, adres üretilmez
    expect(kunyedenUri(k({ tur: "YERELHUKUK", mahkeme: "YERELHUKUK", karar_no: "2025/880" }))).toBeNull();
    expect(kunyedenUri(k({ tur: "ISTINAFHUKUK", mahkeme: "ISTINAFHUKUK", karar_no: "2025/880" }))).toBeNull();
    expect(kunyedenUri(k({ tur: "AYM_NORM", esas_no: "norm" }))).toBeNull();
  });

  test("mevzuat: kanun ve mülga mevzuat, geçerli numara; rg: tarih, mükerrer, sıra; diğer tipler null", () => {
    const mevzuat = (ek: Record<string, unknown>) =>
      Sonuc.parse({
        tip: "mevzuat",
        kaynak: "bedesten",
        kimlik: "bedesten_mevzuat:1",
        mevzuat_no: "6698",
        ad: "Kişisel Verilerin Korunması Kanunu",
        tur: "KANUN",
        resmi_link: "https://ornek.invalid/m",
        ...ek,
      });
    expect(kunyedenUri(mevzuat({}))).toBe("tr://kanun/6698");
    expect(kunyedenUri(mevzuat({ tur: "Kanun" }))).toBe("tr://kanun/6698");
    expect(kunyedenUri(mevzuat({ tur: "1" }))).toBe("tr://kanun/6698");
    expect(kunyedenUri(mevzuat({ mevzuat_no: "06698" }))).toBe("tr://kanun/6698"); // baştaki sıfırlar atılır
    expect(kunyedenUri(mevzuat({ mevzuat_no: "0" }))).toBeNull();
    expect(kunyedenUri(mevzuat({ mevzuat_no: "6698/A" }))).toBeNull();
    expect(kunyedenUri(mevzuat({ tur: "Yönetmelik" }))).toBeNull(); // Aşama 1 künyesi yönetmelik adresi üretmez
    expect(kunyedenUri(mevzuat({ tur: "" }))).toBeNull();
    // F5: mülga künye `tr://mulga/<no>` taşır; tertip (818, 765, 743'te 3) adrese girmez, kanun adresi üretilmez
    for (const tur of ["MULGA", "MULGA_KHK", "MULGA_CBK"]) for (const tertip of ["3", "5", null]) expect(kunyedenUri(mevzuat({ mevzuat_no: "818", tur, tertip })), `${tur} ${tertip}`).toBe("tr://mulga/818");
    expect(kunyedenUri(mevzuat({ mevzuat_no: "0818", tur: "MULGA" }))).toBe("tr://mulga/818");
    expect(kunyedenUri(mevzuat({ mevzuat_no: "818/A", tur: "MULGA" }))).toBeNull();
    expect(kunyedenUri(mevzuat({ mevzuat_no: "818", tur: "CB_KARAR" }))).toBeNull();

    const rg = (ek: Record<string, unknown>) =>
      Sonuc.parse({
        tip: "rg",
        kaynak: "resmi_gazete",
        kimlik: "resmi_gazete:x",
        tarih: "2023-05-08",
        mukerrer: 1,
        sira: 1,
        baslik: "Başlık",
        url: "https://ornek.invalid/rg",
        bicim: "htm",
        resmi_link: "https://ornek.invalid/rg",
        ...ek,
      });
    expect(kunyedenUri(rg({}))).toBe("tr://rg/2023-05-08/M1/1");
    expect(kunyedenUri(rg({ mukerrer: null, sira: 0, bicim: "pdf" }))).toBe("tr://rg/2023-05-08/0");

    const madde = Sonuc.parse({ tip: "madde_dugumu", madde_id: "m5", madde_no: "5", baslik: "x" });
    expect(kunyedenUri(madde)).toBeNull();
    const saglik = Sonuc.parse({ tip: "saglik", kaynak: "bedesten", saglik: "saglikli" });
    expect(kunyedenUri(saglik)).toBeNull();
  });
});

// --- doğrusal zaman (birleştirme D5: T15 final notu) -------------------------------------------------------------------------

describe("Python boşluk kırpması doğrusaldır (BOSLUK_KIRP ikinci dereceden değil)", () => {
  // `^[ws]+|[ws]+$` regex'i uzun İÇ boşluk dizisinde ikinci derecedendi: her boşluk başlangıcında diziyi sonuna dek tarayıp `$` tutmayınca geri dönerdi
  // (200 bin boşlukta ~45 sn). Üreticilerin kırptığı her girdi (kanun no, madde, esas/karar, künye birimi) buna açıktı.
  const SINIR_MS = 1000;
  const bosluk = " ".repeat(200_000);
  const ucBosluk = "\u3000\u0085\u00a0".repeat(66_000); // Python boşluk kümesinin geniş üyeleri

  const sure = (ad: string, is: () => unknown): unknown => {
    const bas = performance.now();
    const sonuc = is();
    const ms = performance.now() - bas;
    expect(ms, `${ad}: ${ms.toFixed(0)} ms`).toBeLessThan(SINIR_MS);
    return sonuc;
  };

  test("kanunUri: iç boşluklu kanun numarası ve madde (200k) hızlı reddedilir / kanun düzeyine iner", () => {
    expect(sure("kanunUri no", () => kanunUri(`6698${bosluk}x`))).toBeNull();
    expect(sure("kanunUri no geniş", () => kanunUri(`6698${ucBosluk}x`))).toBeNull();
    expect(sure("kanunUri madde", () => kanunUri("6698", `5${bosluk}x`))).toBe("tr://kanun/6698");
    expect(sure("kanunUri madde geniş", () => kanunUri("6698", `5${ucBosluk}x`))).toBe("tr://kanun/6698");
  });

  test("kararUri / aymUri: iç boşluklu numara (200k) null döner", () => {
    expect(sure("kararUri esas", () => kararUri("yargitay", "9. Hukuk Dairesi", `2024${bosluk}x`, "2025/880"))).toBeNull();
    expect(sure("aymUri", () => aymUri("norm", `2019${bosluk}x`))).toBeNull();
  });

  test("kunyedenUri: iç boşluklu daire adı (200k) hızlıdır; uçlardaki boşluk yine kırpılır, iç boşluk slug'da tek '-' olur", () => {
    const taban = {
      tip: "karar",
      kaynak: "yargitay",
      kimlik: "yargitay:u1",
      tur: "YARGITAYKARARI",
      mahkeme: "Yargıtay",
      daire: "9. Hukuk Dairesi",
      esas_no: "2024/512",
      karar_no: "2025/880",
      karar_tarihi: null,
      resmi_link: "https://ornek.invalid/1",
      tr_uri: null,
      ilk_derece_kaynagi: null,
      alt_mahkeme: null,
      es_kimlikler: [],
    };
    const uri = sure("kunyedenUri birim", () => kunyedenUri(Sonuc.parse({ ...taban, daire: `9.${bosluk}Hukuk Dairesi` })));
    expect(uri).toBe("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880");
    expect(sure("kunyedenUri uçlar", () => kunyedenUri(Sonuc.parse({ ...taban, daire: `${bosluk}9. Hukuk Dairesi${bosluk}` })))).toBe("tr://yargitay/9-hukuk-dairesi/2024-512/2025-880");
  });
});

// --- kanun numarası 9 hane sınırı (düzeltme turu 1, P3) ---------------------------------------------------------

describe("kanun numarası en çok KANUN_NO_AZAMI_HANE (9) hane (Python `kanun_no_normallestir` ile aynı sınır)", () => {
  const mevzuat = (mevzuat_no: string, ek: Record<string, unknown> = {}) =>
    Sonuc.parse({
      tip: "mevzuat",
      kaynak: "bedesten",
      kimlik: "bedesten_mevzuat:1",
      mevzuat_no,
      ad: "Örnek Kanun",
      tur: "KANUN",
      resmi_link: "https://ornek.invalid/m",
      ...ek,
    });

  test("sabit Python ile aynı değerde", () => {
    expect(KANUN_NO_AZAMI_HANE).toBe(9);
  });

  test("kanunUri: normalleşmiş uzunluğu ≤ 9 olan numara adres üretir; fazlası null (tr_uri_uretilemedi)", () => {
    expect(kanunUri("1".repeat(9))).toBe(`tr://kanun/${"1".repeat(9)}`);
    expect(kanunUri("1".repeat(10))).toBeNull();
    expect(kanunUri("9".repeat(30))).toBeNull();
    expect(kanunUri("7".repeat(64), "5")).toBeNull(); // madde de olsa
    expect(kanunUri("0" + "1".repeat(9))).toBe(`tr://kanun/0${"1".repeat(9)}`); // baştaki sıfır sayılmaz (üretici numarayı olduğu gibi yazar: ortak örnek "06698")
    expect(kanunUri("000000" + "6698")).toBe("tr://kanun/0000006698");
    expect(kanunUri("0".repeat(12) + "1".repeat(10))).toBeNull();
    expect(kanunUri(" " + "1".repeat(10) + " ")).toBeNull(); // Python boşluk kırpması sonrası
    expect(kanunUri("6698")).toBe("tr://kanun/6698"); // ortak örnekler bozulmaz
  });

  test("kunyedenUri: mevzuat künyesi — 9 hane adres üretir, 10 ve fazlası null; baştaki sıfırlar sayılmaz", () => {
    expect(kunyedenUri(mevzuat("1".repeat(9)))).toBe(`tr://kanun/${"1".repeat(9)}`);
    expect(kunyedenUri(mevzuat("0" + "1".repeat(9)))).toBe(`tr://kanun/${"1".repeat(9)}`);
    expect(kunyedenUri(mevzuat("000000" + "6698"))).toBe("tr://kanun/6698");
    for (const ham of ["1".repeat(10), "9".repeat(30), "0" + "1".repeat(10), "7".repeat(64)]) expect(kunyedenUri(mevzuat(ham)), ham).toBeNull();
    expect(kunyedenUri(mevzuat("1".repeat(10), { tur: "1" }))).toBeNull();
  });
});
