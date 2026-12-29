// Bedesten mevzuat türleri ve `tr://` eşlemesi (Task 6): src/mevzuat-turleri.ts.
// Sözlük ölçümden gelir (docs/olcum/2026-12-mevzuat-turleri.json); ölçülen yanıtlarla karşılaştırması `kaynak/adaptorler/bedesten-mevzuat.test.ts`'tedir.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

import {
  BEDESTEN_MEVZUAT_TURLERI,
  BEDESTEN_TUR_ID,
  bedestenTurId,
  bedestenTurKodlari,
  MEVZUAT_TUR_ADLARI,
  HEDEF_TUR_ADLARI,
  HEDEF_TUR_KODLARI,
  hedefTuruMu,
  mulgaAsilTuru,
  turOkunamadi,
  type MevzuatHedefTuru,
} from "../src/mevzuat-turleri";
import { DIGER_MEVZUAT_TURLERI } from "../src/tr-uri";

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OLCUM = JSON.parse(readFileSync(join(KOK, "docs", "olcum", "2026-12-mevzuat-turleri.json"), "utf-8")) as {
  tur_listesi: { mevzuatTurId: number; mevzuatTur: string; mevzuatTurAdi: string }[];
  tr_uri_esleme: Record<string, string[]>;
  yontem: { istek_sayisi: number; istekler_arasi_en_az_sn: number };
};
const BELGE = readFileSync(join(KOK, "contract", "tr-uri.md"), "utf-8");

describe("mevzuat-turleri", () => {
  test("ölçüm dosyası: en çok 8 istek, istekler arası ≥ 3,5 sn", () => {
    expect(OLCUM.yontem.istek_sayisi).toBeLessThanOrEqual(8);
    expect(OLCUM.yontem.istekler_arasi_en_az_sn).toBeGreaterThanOrEqual(3.5);
  });

  test("sözlük ölçüm dosyasındaki tür listesiyle aynıdır; kodlar ve sayısal kodlar tekildir", () => {
    const sirala = <T extends { id: number }>(l: readonly T[]): T[] => [...l].sort((a, b) => a.id - b.id);
    expect(sirala(BEDESTEN_MEVZUAT_TURLERI)).toEqual(sirala(OLCUM.tur_listesi.map((t) => ({ kod: t.mevzuatTur, id: t.mevzuatTurId, ad: t.mevzuatTurAdi }))));
    expect(new Set(BEDESTEN_MEVZUAT_TURLERI.map((t) => t.kod)).size).toBe(BEDESTEN_MEVZUAT_TURLERI.length);
    expect(new Set(BEDESTEN_MEVZUAT_TURLERI.map((t) => t.id)).size).toBe(BEDESTEN_MEVZUAT_TURLERI.length);
    expect(BEDESTEN_TUR_ID.get("KKY")).toBe(7);
    expect(BEDESTEN_TUR_ID.get("YOK")).toBeUndefined();
  });

  test("tr:// eşlemesi ölçüm dosyasındaki tr_uri_esleme ile aynıdır ve her kod sözlükte vardır; kapsam dışı türler hiçbir tr:// türüne bağlı değildir", () => {
    const { kapsam_disi, ...esleme } = OLCUM.tr_uri_esleme;
    expect(HEDEF_TUR_KODLARI).toEqual(esleme);
    const bagli = new Set(Object.values(HEDEF_TUR_KODLARI).flat());
    for (const kod of bagli) expect(BEDESTEN_TUR_ID.has(kod), kod).toBe(true);
    for (const kod of kapsam_disi!) {
      expect(BEDESTEN_TUR_ID.has(kod), kod).toBe(true);
      expect(bagli.has(kod), kod).toBe(false);
    }
    expect([...bagli].sort()).toEqual(BEDESTEN_MEVZUAT_TURLERI.map((t) => t.kod).filter((k) => !kapsam_disi!.includes(k)).sort());
  });

  test("her tr:// mevzuat türünün kodu ve adı var; tür kümesi tr-uri.ts ile aynıdır", () => {
    expect(Object.keys(HEDEF_TUR_KODLARI).sort()).toEqual(["kanun", ...DIGER_MEVZUAT_TURLERI].sort());
    expect(Object.keys(HEDEF_TUR_ADLARI).sort()).toEqual(Object.keys(HEDEF_TUR_KODLARI).sort());
  });

  test("contract/tr-uri.md tablosu her tr:// türünün Bedesten kodlarını (ve yalnız onları) taşır", () => {
    for (const tur of DIGER_MEVZUAT_TURLERI) {
      const satir = BELGE.split(/\r?\n/).find((s) => s.startsWith("|") && s.includes(`tr://${tur}/<mevzuat_no>`));
      expect(satir, tur).toBeDefined();
      const kodlar = [...satir!.matchAll(/`([A-Z_]+)`/g)].map((m) => m[1]!);
      expect(kodlar.sort(), tur).toEqual([...HEDEF_TUR_KODLARI[tur]].sort());
    }
  });

  test("hedefTuruMu: künyenin tür kodu hedef türün kodlarından biri mi (kenar boşluğu atılır; kod harf boyutuna duyarsız)", () => {
    expect(hedefTuruMu("KKY", "yonetmelik")).toBe(true);
    expect(hedefTuruMu(" UY ", "yonetmelik")).toBe(true);
    expect(hedefTuruMu("TEBLIGLER", "yonetmelik")).toBe(false);
    expect(hedefTuruMu("TEBLIGLER", "teblig")).toBe(true);
    expect(hedefTuruMu("KHK", "kanun")).toBe(false);
    expect(hedefTuruMu("KANUN", "khk")).toBe(false);
    expect(hedefTuruMu("", "cbk")).toBe(false);
    expect(hedefTuruMu("   ", "yonetmelik")).toBe(false);
    expect(hedefTuruMu("YOK", "yonetmelik")).toBe(false); // sözlükte olmayan ad hiçbir türe ait değildir
  });

  test.each([
    ["kky", "yonetmelik", true],
    ["Kky", "yonetmelik", true],
    ["cb_yonetmelik", "yonetmelik", true],
    ["Uy", "yonetmelik", true],
    ["tebliGLER", "teblig", true],
    ["cb_kararname", "cbk", true],
    ["khk", "khk", true],
    ["kanun", "kanun", true],
    ["kky", "teblig", false],
    ["khk", "kanun", false],
    // F5: mülga türleri yalnız `mulga` hedefine aittir; `turler: ["MULGA"]` süzgeci üçünü de getirir (ölçüldü)
    ["MULGA", "mulga", true],
    ["MULGA_KHK", "mulga", true],
    ["mulga_cbk", "mulga", true],
    ["MULGA", "kanun", false],
    ["MULGA_KHK", "khk", false],
    ["MULGA_CBK", "cbk", false],
    ["KANUN", "mulga", false],
    ["CB_KARAR", "mulga", false],
    ["", "mulga", false],
  ])("hedefTuruMu: kod büyük/küçük harf duyarsız (%j → %s: %s)", (tur, hedef, beklenen) => {
    expect(hedefTuruMu(tur, hedef as MevzuatHedefTuru)).toBe(beklenen);
  });

  test.each([
    // [tür, hedef, beklenen]: sayısal kod (sayı ya da rakam dizisi) `BEDESTEN_TUR_ID` üzerinden kodlara çevrilir
    [7, "yonetmelik", true], // KKY
    ["7", "yonetmelik", true],
    [" 7 ", "yonetmelik", true],
    ["07", "yonetmelik", true],
    [3, "yonetmelik", true], // YONETMELIK
    [21, "yonetmelik", true], // CB_YONETMELIK
    [8, "yonetmelik", true], // UY
    [9, "teblig", true], // TEBLIGLER
    [19, "cbk", true], // CB_KARARNAME
    [4, "khk", true],
    [1, "kanun", true],
    ["1", "kanun", true],
    [5, "mulga", true], // MULGA
    ["5", "mulga", true],
    [1, "mulga", false],
    [9, "yonetmelik", false],
    [4, "kanun", false],
    [20, "cbk", false], // CB_KARAR kapsam dışı: cbk yalnız CB_KARARNAME
    [22, "cbk", false], // CB_GENELGE
    [99, "yonetmelik", false], // sözlükte olmayan kod
    [6, "yonetmelik", false], // sözlükte olmayan kod (6 yok)
    [0, "kanun", false],
    [-7, "yonetmelik", false],
    [7.5, "yonetmelik", false],
    [Number.NaN, "yonetmelik", false],
    ["7.5", "yonetmelik", false],
    ["-7", "yonetmelik", false],
    ["7a", "yonetmelik", false],
    ["1000", "kanun", false],
  ] as const)("hedefTuruMu: sayısal tür kodu %j, hedef %s → %s", (tur, hedef, beklenen) => {
    expect(hedefTuruMu(tur, hedef)).toBe(beklenen);
  });

  // Adlar canlı envanterdendir (2026-12-22; 168 mülga kayıt). 34, kaynağın kodunun adıyla çeliştiği tek kayıttır (124 `MULGA`dan 1'i).
  test.each([
    ["MULGA", "BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "kanun"],
    ["MULGA", "TÜRKİYE CUMHURİYETİ ANAYASASI´NIN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", "kanun"], // 2709
    ["MULGA", "BAŞBAKANLIK TEŞKİLATI HAKKINDA KANUN HÜKMÜNDE KARARNAMENİN DEĞİŞTİRİLEREK KABULÜ HAKKINDA KANUN", "kanun"], // 3056: adında kararname geçen kanun
    ["MULGA", "TÜRKİYE ADALET AKADEMİSİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 34)", "cbk"], // 34: kaynak CBK'yı MULGA koduyla taşıyor
    ["MULGA", "PATENT HAKLARININ KORUNMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "khk"],
    ["MULGA_KHK", "PATENT HAKLARININ KORUNMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", "khk"], // 551
    ["MULGA_CBK", "OLAĞANÜSTÜ HAL KAPSAMINDA BAZI TEDBİRLERİN ALINMASI HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 138)", "cbk"], // 138
    ["mulga", "Sentetik Kanun", "kanun"],
    ["5", "Sentetik Kanun", "kanun"],
    ["MULGA_YONETMELIK", "Sentetik Yönetmelik", "diger"], // ölçülmedi: kaynak yeni bir mülga türü eklerse hiçbir hedefin cevabı sayılmaz
    ["KANUN", "Sentetik Kanun", null],
    ["CB_KARAR", "Sentetik Karar", null],
    ["", "Sentetik Kanun", null],
  ])("mulgaAsilTuru: %s, %s → %s", (tur, ad, beklenen) => {
    expect(mulgaAsilTuru({ tur, ad })).toBe(beklenen);
  });

  test("bedestenTurId: kod (harf boyutuna duyarsız) ve sayısal kod aynı kimliğe çözülür; tanınmayan değer undefined", () => {
    for (const t of BEDESTEN_MEVZUAT_TURLERI) {
      expect(bedestenTurId(t.kod), t.kod).toBe(t.id);
      expect(bedestenTurId(t.kod.toLowerCase()), t.kod).toBe(t.id);
      expect(bedestenTurId(t.id), t.kod).toBe(t.id);
      expect(bedestenTurId(String(t.id)), t.kod).toBe(t.id);
    }
    for (const t of ["", " ", "Kanunlar", "6", "00", 6, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(bedestenTurId(t), String(t)).toBeUndefined();
  });

  test("turOkunamadi: yalnız boş ya da yalnız boşluk metin (adaptörün okuyamadığı tür) ve tamsayı olmayan sayı okunamamıştır; tanınmayan ama dolu ad okunmuştur", () => {
    expect(turOkunamadi("")).toBe(true);
    expect(turOkunamadi("  \t")).toBe(true);
    expect(turOkunamadi(Number.NaN)).toBe(true);
    expect(turOkunamadi(1.5)).toBe(true);
    expect(turOkunamadi("KKY")).toBe(false);
    expect(turOkunamadi("Bilinmeyen")).toBe(false); // okundu, hedef türde değil
    expect(turOkunamadi(7)).toBe(false);
  });

  test.each([
    ["Kanun", ["KANUN"]],
    ["KANUNLAR", ["KANUN"]],
    ["yönetmelik", ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"]],
    ["Yönetmelikler", ["YONETMELIK", "CB_YONETMELIK", "KKY", "UY"]],
    ["TEBLİĞ", ["TEBLIGLER"]],
    ["Tebliğler", ["TEBLIGLER"]],
    ["CB_KARARNAME", ["CB_KARARNAME"]],
    ["Cumhurbaşkanlığı Kararnamesi", ["CB_KARARNAME"]],
    ["kanun hükmünde kararname", ["KHK"]],
    ["TÜZÜK", ["TUZUK"]],
    ["Mülga", ["MULGA"]],
    ["CB_GENELGE", ["CB_GENELGE"]],
  ])("bedestenTurKodlari(%j)", (ad, beklenen) => {
    expect(bedestenTurKodlari(ad)).toEqual(beklenen);
  });

  test("bedestenTurKodlari: tanınmayan ve boş ad null döner (çağıran olduğu gibi iletir)", () => {
    for (const ad of ["", "   ", "Bilinmeyen", "constructor", "__proto__", "hasOwnProperty"]) expect(bedestenTurKodlari(ad), ad).toBeNull();
  });
});

describe("Tur 33: doğal tür adları", () => {
  test.each([
    ["Genelge", ["CB_GENELGE"]],
    ["Cumhurbaşkanlığı Genelgesi", ["CB_GENELGE"]],
    ["Cumhurbaşkanlığı Genelgeleri", ["CB_GENELGE"]],
    ["Cumhurbaşkanlığı Yönetmeliği", ["CB_YONETMELIK"]],
    ["Cumhurbaşkanı Kararı", ["CB_KARAR"]],
    ["Kurum Yönetmeliği", ["KKY"]],
    ["Kurum ve Kuruluş Yönetmelikleri", ["KKY"]],
    ["Üniversite Yönetmeliği", ["UY"]],
    ["Tüzükler", ["TUZUK"]],
  ])("%s", (ad, kodlar) => {
    expect(bedestenTurKodlari(ad)).toEqual(kodlar);
  });

  test("kanıtı olmayan ad eşlenmez", () => {
    expect(bedestenTurKodlari("Sirküler")).toBeNull();
    expect(bedestenTurKodlari("Yönerge")).toBeNull();
  });
});

test("açıklamada yazan her tür adı tanınır", () => {
  for (const ad of MEVZUAT_TUR_ADLARI) expect(bedestenTurKodlari(ad), ad).not.toBeNull();
});
