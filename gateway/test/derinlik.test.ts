// `depth` kademeli okuma testleri (Task 13): src/derinlik.ts. Saf mantık: Node ortamında koşar.
//
// Belge kurucuları sentetiktir (gerçek karar metni değildir).

import { describe, expect, test } from "vitest";

import {
  ATIF_AZAMI,
  DerinlikHatasi,
  EXTRACT_TAVAN_KARAKTER,
  HUKUM_BULUNAMADI,
  HUKUM_OZETI_KARAKTER,
  ICINDEKILER_AZAMI,
  SKELETON_TAVAN_TOKEN,
  derinlikUygula,
  eslemeKatlanmis,
  eslemeNormali,
  imlecShasi,
  istekBagi,
  tokenTahmini,
  type Derinlik,
} from "../src/derinlik";
import { isaretleriSinirla } from "../src/hukum-ozeti";
import { bultenMetni } from "../src/kaynak/bulten";
import { BILINEN_UYARILAR, Belge, Sonuc } from "../src/tipler";
import gecerliBelgeli from "../../contract/fixtures/zarf/gecerli_belgeli.json";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

const KUNYE = Sonuc.parse({
  tip: "karar",
  kaynak: "yargitay",
  kimlik: "yargitay:5f0c7a3e-2b4d-4c1e-9a6f-0d8e1b2c3a4f",
  tur: "YARGITAY",
  mahkeme: "Yargıtay",
  daire: "9. Hukuk Dairesi",
  esas_no: "2026/6327",
  karar_no: "2026/10989",
  karar_tarihi: "2026-11-12",
  resmi_link: "https://ornek.invalid/karar",
  tr_uri: "tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989",
});

function belge(metin: string, ek: Record<string, unknown> = {}): Belge {
  return Belge.parse({ kunye: KUNYE, mime: "text/plain", metin, ham_sha256: SHA_A, ham_b64: null, ...ek });
}

function paragraflar(n: number, uzunluk = 120, onek = "Paragraf"): string {
  return Array.from({ length: n }, (_, i) => `${onek} ${i + 1}: ${"söz ".repeat(Math.ceil(uzunluk / 4))}`.slice(0, uzunluk)).join("\n\n");
}

/** Sentetik karar: üst bilgi, bölüm başlıkları, hüküm. */
const KARAR_METNI = [
  "T.C.",
  "YARGITAY",
  "9. HUKUK DAİRESİ",
  "ESAS NO : 2026/6327",
  "KARAR NO : 2026/10989",
  "",
  "I. OLAY",
  "Davacı vekili dava dilekçesinde, kira sözleşmesinden doğan alacağın tahsilini istemiştir. " + "Olay anlatımı sürer. ".repeat(20),
  "",
  "II. GEREKÇE",
  "Mahkemece toplanan delillere göre kiralanan taşınmazın tahliyesi gerekmektedir. " + "Gerekçe sürer. ".repeat(20),
  "",
  "SONUÇ",
  "Davanın kabulüne, kiralananın tahliyesine karar verilmiştir. " + "Sonuç ayrıntısı. ".repeat(40),
  "",
  "HÜKÜM : Yukarıda açıklanan nedenlerle davanın KABULÜNE, 12.11.2026 gününde oybirliğiyle karar verildi. " + "hüküm ayrıntısı ".repeat(40),
].join("\n");

/** Hükmü 300 karakteri aşan sentetik karar: iki uzun kalem ve dosyanın gönderilmesi. */
const UZUN_HUKUMLU = [
  "I. OLAY",
  "Davacı vekili kira sözleşmesinden doğan alacağın tahsilini istemiştir. " + "Olay anlatımı sürer. ".repeat(20),
  "II. GEREKÇE",
  "Mahkemece toplanan delillere göre kiralananın tahliyesi gerekmektedir. " + "Gerekçe sürer. ".repeat(20),
  "SONUÇ : Yukarıda açıklanan nedenlerle;",
  "1- Davacı vekilinin sözleşmenin yenilenme koşullarına ve ihtarın usulüne ilişkin olarak ileri sürdüğü, dosya kapsamına göre yerinde görülmeyen bütün temyiz itirazlarının REDDİNE,",
  "2- Davalı vekilinin kiralananın kullanım amacına ilişkin temyiz itirazlarının kabulü ile bölge adliye mahkemesi kararının davalı yararına BOZULMASINA,",
  "dosyanın kararı veren bölge adliye mahkemesine GÖNDERİLMESİNE, 12.11.2026 tarihinde oybirliğiyle karar verildi.",
].join("\n");

function parcalariTopla(b: Belge, d: Derinlik, ek: { sorgu?: string; max_tokens: number; atiflar?: string[] }): { parcalar: string[]; imlecler: string[] } {
  const parcalar: string[] = [];
  const imlecler: string[] = [];
  let imlec: string | undefined;
  for (let i = 0; i < 10_000; i++) {
    const s = derinlikUygula(b, d, { ...ek, devam_imleci: imlec });
    parcalar.push(s.metin);
    if (s.devam_imleci === undefined) return { parcalar, imlecler };
    imlecler.push(s.devam_imleci);
    imlec = s.devam_imleci;
  }
  throw new Error("sayfalama bitmedi");
}

function imlecCoz(imlec: string): unknown {
  const ikili = atob(imlec.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(ikili, (c) => c.charCodeAt(0))));
}

function imlecYap(nesne: unknown): string {
  const bayt = new TextEncoder().encode(typeof nesne === "string" ? nesne : JSON.stringify(nesne));
  return btoa(String.fromCharCode(...bayt)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Yalnız eşleşmiş vekil çiftleri içerir (tek başına vekil yok). */
function iyiBicimli(metin: string): boolean {
  return !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(metin);
}

/** `full` isteğinin imleç bağı (`b`): belgeden ve sorgudan bağımsızdır. */
const B_FULL = (imlecCoz(derinlikUygula(belge("x".repeat(100)), "full", { max_tokens: 1 }).devam_imleci!) as { b: string }).b;
/** `["full"]` kanonik dizgesinin FNV-1a 64 özeti: bağımsız (Python) hesaplanmış sabit; algoritma ya da dizge değişirse eski imleçler geçersiz olur. */
const B_FULL_BILINEN = "40c0581a64522ec0";
/** Elle kurulan geçerli `full` imleci: üç anahtar. */
const fullImlec = (ofset: number, sha: string = SHA_A) => imlecYap({ ofset, sha, b: B_FULL });

function hataKodu(f: () => unknown): string | undefined {
  try {
    f();
  } catch (e) {
    if (e instanceof DerinlikHatasi) return e.kod;
    throw e;
  }
  return undefined;
}

// --- token tahmini --------------------------------------------------------------------------------

describe("token tahmini", () => {
  test("Math.ceil(karakter / 3.5)", () => {
    expect(tokenTahmini(0)).toBe(0);
    expect(tokenTahmini(1)).toBe(1);
    expect(tokenTahmini(3.5 * 10)).toBe(10);
    expect(tokenTahmini(36)).toBe(11);
    expect(tokenTahmini("a".repeat(700))).toBe(200);
    expect(tokenTahmini("a".repeat(701))).toBe(201);
  });

  test("sonucun token_tahmini değeri döndürülen metne aittir", () => {
    const b = belge("Merhaba dünya. ".repeat(100));
    const s = derinlikUygula(b, "full", { max_tokens: 50 });
    expect(s.token_tahmini).toBe(Math.ceil(s.metin.length / 3.5));
    expect(s.token_tahmini).toBeLessThanOrEqual(50);
  });
});

// --- skeleton -------------------------------------------------------------------------------------

describe("skeleton", () => {
  test("test_skeleton_200_tokeni_asmaz_ve_kunye_korunur", () => {
    const atiflar = Array.from({ length: 12 }, (_, i) => `6098 sayılı Türk Borçlar Kanunu madde ${300 + i} ve ilgili içtihatlar`);
    const s = derinlikUygula(belge(KARAR_METNI), "skeleton", { atiflar });
    expect(s.token_tahmini).toBeLessThanOrEqual(SKELETON_TAVAN_TOKEN);
    expect(Math.ceil(s.metin.length / 3.5)).toBeLessThanOrEqual(200);
    const ilk = s.metin.split("\n")[0]!;
    expect(ilk).toBe(
      "Künye: Yargıtay 9. Hukuk Dairesi, E. 2026/6327, K. 2026/10989, T. 2026-11-12 [tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989]",
    );
    expect(s.devam_imleci).toBeUndefined();
    expect(s.uyarilar).toEqual([]);
  });

  test("bölümler sırayla eklenir: künye, hüküm özeti, içindekiler, atıflar", () => {
    const s = derinlikUygula(belge(KARAR_METNI), "skeleton", { atiflar: ["TBK m. 347", "TBK m. 350"] });
    const satirlar = s.metin.split("\n");
    expect(satirlar[0]).toMatch(/^Künye: /);
    expect(satirlar[1]).toMatch(/^Hüküm özeti: /);
    expect(satirlar[2]).toMatch(/^İçindekiler: /);
    expect(satirlar[3]).toBe("Atıflar: TBK m. 347; TBK m. 350");
    expect(satirlar).toHaveLength(4);
    expect(s.metin).toContain("I. OLAY");
    expect(s.metin).toContain("II. GEREKÇE");
  });

  // Kararın sonucunun nasıl bulunduğu `hukum-ozeti.test.ts`tedir; burada yalnız iskeletin satır düzeni ve bütçesi sınanır.
  test("hüküm özeti: son hüküm başlığı seçilir, basmakalıp giriş kırpılır, boşluklar teke iner", () => {
    const s = derinlikUygula(belge(KARAR_METNI), "skeleton", {});
    expect(s.metin.split("\n")[1]).toBe("Hüküm özeti: davanın KABULÜNE");
    const uzun = derinlikUygula(belge(UZUN_HUKUMLU.replace("REDDİNE,", "\n  REDDİNE,")), "skeleton", {}).metin.split("\n")[1]!;
    expect(uzun).toMatch(/^Hüküm özeti: .*temyiz itirazlarının REDDİNE; .*kararının davalı yararına BOZULMASINA$/);
    expect(uzun.length).toBeLessThanOrEqual("Hüküm özeti: ".length + HUKUM_OZETI_KARAKTER);
    expect(uzun).not.toMatch(/\s{2}|Yukarıda/);
  });

  test("hüküm özeti: HÜKÜM yoksa SONUÇ, o da yoksa KARAR; sonuç bulunamazsa bu söylenir", () => {
    const sonuc = "GİRİŞ\nBir şeyler.\n\nSONUÇ\nDavanın reddine, 12.11.2026 tarihinde karar verildi.\n\nEKLER\nYok.";
    const s1 = derinlikUygula(belge(sonuc), "skeleton", {});
    expect(s1.metin).toContain("Hüküm özeti: Davanın reddine\n");
    const karar = "ÖZET\nBir şeyler.\n\nKARAR :\nHükmün bozulmasına, 12.11.2026 tarihinde karar verildi.";
    const s2 = derinlikUygula(belge(karar), "skeleton", {});
    expect(s2.metin.split("\n")[1]).toBe("Hüküm özeti: Hükmün bozulmasına");
    const yok = derinlikUygula(belge("sade bir metin\n\nbaşlık yok"), "skeleton", {});
    expect(yok.metin.split("\n")[1]).toBe(HUKUM_BULUNAMADI);
    const baska = derinlikUygula(belge("KARAR TARİHİ : 12.11.2026\nmetin"), "skeleton", {});
    expect(baska.metin.split("\n")[1]).toBe(HUKUM_BULUNAMADI); // KARAR TARİHİ başlık değildir
  });

  test("hüküm başlığı numaralı da olabilir; satır içi gövde alınır; kapanışta biter", () => {
    const m = "OLAY\nx\n\n5. SONUÇ VE HÜKÜM : Davanın kabulüne,\nbedelin tahsiline, 12.11.2026 tarihinde karar verildi.\n\nİMZA\nHakim";
    const s = derinlikUygula(belge(m), "skeleton", {});
    expect(s.metin.split("\n")[1]).toBe("Hüküm özeti: Davanın kabulüne; bedelin tahsiline");
    expect(s.metin).not.toContain("Hakim");
  });

  test("içindekiler: büyük harfli başlıklar, en çok 8, tekrarsız ve sırayla; anahtar-değer satırları ve kısa kısaltmalar başlık değildir", () => {
    const basliklar = ["GİRİŞ", "OLAY", "İDDİA", "SAVUNMA", "DELİLLER", "GEREKÇE", "DEĞERLENDİRME", "SONUÇ", "HÜKÜM", "İMZALAR"];
    const metin = ["T.C.", "ESAS NO : 2026/6327", ...basliklar.flatMap((b) => [b, "gövde metni burada küçük harfle"]), "OLAY"].join("\n");
    const s = derinlikUygula(belge(metin), "skeleton", {});
    const toc = s.metin.split("\n").find((l) => l.startsWith("İçindekiler: "))!;
    const ogeler = toc.slice("İçindekiler: ".length).split("; ");
    expect(ogeler.length).toBeLessThanOrEqual(ICINDEKILER_AZAMI);
    expect(ogeler.slice(0, 3)).toEqual(["GİRİŞ", "OLAY", "İDDİA"]);
    expect(toc).not.toContain("T.C.");
    expect(toc).not.toContain("ESAS NO");
    expect(new Set(ogeler).size).toBe(ogeler.length);
  });

  test("atıf listesi: en çok 5, boşlar atılır, uzun girdi kısaltılır", () => {
    const atiflar = ["", "  ", "a1", "a2", "a3", "a4", "a5", "a6", "a7"];
    const s = derinlikUygula(belge("sade"), "skeleton", { atiflar });
    expect(s.metin.split("\n").find((l) => l.startsWith("Atıflar: "))).toBe("Atıflar: a1; a2; a3; a4; a5");
    expect(ATIF_AZAMI).toBe(5);
    const uzun = derinlikUygula(belge("sade"), "skeleton", { atiflar: ["x".repeat(500)] });
    const satir = uzun.metin.split("\n").find((l) => l.startsWith("Atıflar: "))!;
    expect(satir.length).toBeLessThan(200);
  });

  test("tavan aşılırsa sondan başa kırpılır: önce atıflar, sonra içindekiler, sonra hüküm; künye asla", () => {
    const atiflar = Array.from({ length: 5 }, (_, i) => `Atıf ${i + 1} ` + "u".repeat(100));
    const tam = derinlikUygula(belge(UZUN_HUKUMLU), "skeleton", { atiflar });
    expect(tam.metin).toContain("Hüküm özeti: ");
    expect(tam.metin).toContain("İçindekiler: I. OLAY; II. GEREKÇE\n");
    expect(tam.token_tahmini).toBeLessThanOrEqual(200);
    // atıfların bir kısmı atılmış olmalı (5 × ~110 karakter sığmaz)
    const kalanAtif = (tam.metin.split("\n").find((l) => l.startsWith("Atıflar: ")) ?? "").split("; ").filter(Boolean).length;
    expect(kalanAtif).toBeLessThan(5);

    // künye ~460 karakter: atıf ve içindekiler gider, hüküm (~300) kalan bütçeye SOLDAN kısaltılır (fiiller kalır), künye kalır
    const buyukKunye = Sonuc.parse({ ...KUNYE, daire: "9. Hukuk Dairesi " + "Ek Ad ".repeat(55) });
    const s = derinlikUygula(belge(UZUN_HUKUMLU, { kunye: buyukKunye }), "skeleton", { atiflar });
    expect(s.metin.startsWith("Künye: Yargıtay 9. Hukuk Dairesi Ek Ad")).toBe(true);
    expect(s.token_tahmini).toBeLessThanOrEqual(200);
    expect(s.metin).not.toContain("Atıflar");
    expect(s.metin).not.toContain("İçindekiler");
    const hukumSatiri = s.metin.split("\n").find((l) => l.startsWith("Hüküm özeti: "))!;
    expect(hukumSatiri).toMatch(/^Hüküm özeti: ….*REDDİNE; ….*BOZULMASINA$/);
    expect(hukumSatiri.length).toBeLessThan("Hüküm özeti: ".length + HUKUM_OZETI_KARAKTER); // 300'den kısa
    expect(s.metin.length).toBeGreaterThan(650); // bütçenin çoğu kullanılır (kesim sözcük sınırındadır)
    expect(s.metin.length).toBeLessThanOrEqual(700);
    expect(s.uyarilar).toEqual([]);
  });

  test("hüküm özeti kalan bütçeye kısaltılır, fiil görünür kalır; yer yoksa (< 20 karakter) tamamen atılır", () => {
    const kunyeUzunlugu = (kunye: Sonuc) => derinlikUygula(belge("", { kunye }), "skeleton", {}).metin.length;
    const dairesi = (n: number) => Sonuc.parse({ ...KUNYE, daire: "x".repeat(n) });
    const bos = kunyeUzunlugu(dairesi(0));
    const tamKarakter = (hedefKunye: number) => dairesi(hedefKunye - bos - 1); // "Yargıtay" + " " + x…
    const hukumlu = (kunye: Sonuc) => derinlikUygula(belge(UZUN_HUKUMLU, { kunye }), "skeleton", {});
    const ETIKET = "Hüküm özeti: ".length;

    // künye 600 / 640: kalan 700 − künye − 1 (satır sonu) − 13 (etiket) = 86 / 46 karakter → iki hükmün de fiili sığar
    for (const [kunye, kalan] of [[600, 86], [640, 46]] as const) {
      const a = hukumlu(tamKarakter(kunye));
      const satirA = a.metin.split("\n")[1]!;
      expect(satirA, String(kunye)).toMatch(/REDDİNE; .*BOZULMASINA$/);
      expect(satirA.length - ETIKET, String(kunye)).toBeLessThanOrEqual(kalan);
      expect(a.token_tahmini).toBeLessThanOrEqual(200);
    }

    // künye 640–666 arası dar bölge: iki fiil birden sığmıyorsa BOZULMASINA'yı gizleyen "REDDİNE; …" yazılmaz
    for (let n = 641; n <= 666; n++) {
      const satir = hukumlu(tamKarakter(n)).metin.split("\n").find((l) => l.startsWith("Hüküm özeti: "));
      if (satir !== undefined) expect(satir, String(n)).toContain("BOZULMASINA");
    }

    // künye 690: kalan < 20 → hüküm atılır, künye tek başına kalır; uyarı yok (künye tavanı aşmıyor)
    const b = hukumlu(tamKarakter(690));
    expect(b.metin.split("\n")).toHaveLength(1);
    expect(b.uyarilar).toEqual([]);
    expect(b.token_tahmini).toBeLessThanOrEqual(200);

    // künye 700: tam sınır, uyarı yok; 701: aşar, uyarı
    expect(hukumlu(tamKarakter(700)).uyarilar).toEqual([]);
    expect(hukumlu(tamKarakter(701)).uyarilar).toEqual(["skeleton_kunye_tavani_asti"]);

    // tavan yalnız içindekiler/atıf yüzünden aşılıyorsa hüküm olduğu gibi kalır (önce onlar gider)
    const hukumSatiri = (atiflar: string[]) => derinlikUygula(belge(UZUN_HUKUMLU), "skeleton", { atiflar }).metin.split("\n")[1]!;
    expect(hukumSatiri(Array.from({ length: 5 }, () => "u".repeat(110)))).toBe(hukumSatiri([]));
  });

  test("künye tek başına tavanı aşarsa korunur ve uyarı eklenir", () => {
    const dev = Sonuc.parse({ ...KUNYE, daire: "Çok Uzun Daire Adı ".repeat(60) });
    const s = derinlikUygula(belge(KARAR_METNI, { kunye: dev }), "skeleton", { atiflar: ["TBK m. 1"] });
    expect(s.metin.split("\n")).toHaveLength(1);
    expect(s.metin).toContain("Çok Uzun Daire Adı Çok Uzun Daire Adı");
    expect(s.metin).toContain(", T. 2026-11-12 [tr://yargitay/"); // künyenin sonu da yerinde: kırpılmadı
    expect(s.token_tahmini).toBeGreaterThan(SKELETON_TAVAN_TOKEN);
    expect(s.uyarilar).toEqual(["skeleton_kunye_tavani_asti"]);
  });

  test("çok kararlı bültende hüküm özeti yok: tek kararın sonucu bültenin sonucu sanılmasın", () => {
    const bulten = Sonuc.parse({ tip: "kurum_belgesi", kaynak: "reklam", kimlik: "reklam:374", kurum: "Reklam Kurulu", tur: "REKLAM_KURULU_BULTENI", baslik: "374 sayılı örnek bülten", metin_durumu: "acilabilir", resmi_link: "https://ornek.invalid/b" });
    const metin = bultenMetni([
      { baslik: "2026/1 — Örnek Ticaret A.Ş. — örnek konu", govde: "Örnek inceleme anlatımı.\n\nKARAR:\nBaşvurunun REDDİNE, oy birliğiyle karar verildi." },
      { baslik: "2026/2 — Deneme Ltd. Şti. — başka konu", govde: "Örnek inceleme anlatımı.\n\nReklamların durdurulmasına karar verilmiştir." },
    ]);
    // Aynı metin künyesiz belgede karar sayılır: sonucu yazdırmayan şey metin değil, künyenin türüdür.
    expect(derinlikUygula(belge(metin, { kunye: null }), "skeleton", {}).metin).toContain("Hüküm özeti");
    const KUNYE_SATIRI = "Künye: Reklam Kurulu, 374 sayılı örnek bülten [reklam:374]";
    expect(derinlikUygula(belge(metin, { kunye: bulten }), "skeleton", {}).metin).toBe(`${KUNYE_SATIRI}\nİçindekiler: KARAR`);
    const eslesmeyen = derinlikUygula(belge(metin, { kunye: bulten }), "extract", { sorgu: "bulunmayansözcük" });
    expect(eslesmeyen.uyarilar).toContain("extract_eslesme_yok");
    expect(eslesmeyen.metin).not.toMatch(/Hüküm özeti|birden çok karar|İncelenen karar/);
  });

  test("madde numarası yalnız resmî veride maddeyi açar; kurum belgesinin bölümleri değişmez", () => {
    const metin = "Madde 1\nBir.\nMadde 2\nİki.\nÜç.";
    const kunye = (tip: object) => Sonuc.parse({ kaynak: "k", kimlik: "k:1", kurum: "Kurum", baslik: "Örnek", metin_durumu: "acilabilir", resmi_link: "https://ornek.invalid/b", ...tip });
    const al = (k: Sonuc | null) => derinlikUygula(belge(metin, { kunye: k }), "extract", { sorgu: "madde 2" });
    expect(al(kunye({ tip: "resmi_veri", veri_turu: "istatistik", tarih: null, bilgi: {} }))).toMatchObject({ metin: "Madde 2\nİki.\nÜç.", numarayla: { bulunan: ["2"], olmayan: [], yinelenen: [] } });
    for (const k of [null, kunye({ tip: "kurum_belgesi", tur: "ORNEK" })]) expect(al(k)).toEqual({ metin: "Madde 1\n\n[…]\n\nMadde 2", token_tahmini: 6, uyarilar: [], notlar: [] });
  });

  test("resmî veride (antlaşma) hüküm özeti yok; künye satırı kimliği yazar, tarih yalnız varsa", () => {
    const antlasma = { tip: "resmi_veri", kaynak: "disisleri_arsiv", kimlik: "disisleri_arsiv:1771000001", kurum: "Örnek Arşiv", veri_turu: "uluslararasi_belge", tarih: "1925-03-05", baslik: "Örnek\nAntlaşma", metin_durumu: "acilabilir", resmi_link: "https://ornek.invalid/a", bilgi: {} };
    const metin = "Örnek giriş.\n\nKARAR:\nBaşvurunun REDDİNE, oy birliğiyle karar verildi.";
    expect(derinlikUygula(belge(metin, { kunye: null }), "skeleton", {}).metin).toContain("Hüküm özeti");
    for (const [tarih, yazan] of [["1925-03-05", ", T. 1925-03-05"], [null, ""]] as const) {
      const s = derinlikUygula(belge(metin, { kunye: Sonuc.parse({ ...antlasma, tarih }) }), "skeleton", {}).metin;
      expect(s.split("\n")[0]).toBe(`Künye: Örnek Arşiv, Örnek Antlaşma${yazan} [disisleri_arsiv:1771000001]`);
      expect(s).not.toMatch(/Hüküm özeti|birden çok karar|İncelenen karar/);
    }
  });

  test("künye türlerine göre satır; künye yoksa 'Künye: yok'", () => {
    const rg = Sonuc.parse({
      tip: "rg",
      kaynak: "resmi_gazete",
      kimlik: "resmi_gazete:x",
      tarih: "2023-05-08",
      mukerrer: 1,
      sira: 1,
      baslik: "Bir Yönetmelik",
      url: "https://ornek.invalid/rg",
      bicim: "htm",
      resmi_link: "https://ornek.invalid/rg",
      tr_uri: "tr://rg/2023-05-08/M1/1",
    });
    expect(derinlikUygula(belge("x", { kunye: rg }), "skeleton", {}).metin.split("\n")[0]).toBe(
      "Künye: Resmî Gazete 2023-05-08 mükerrer 1, sıra 1 — Bir Yönetmelik [tr://rg/2023-05-08/M1/1]",
    );
    const mevzuat = Sonuc.parse({
      tip: "mevzuat",
      kaynak: "bedesten",
      kimlik: "bedesten_mevzuat:1",
      mevzuat_no: "6698",
      ad: "Kişisel Verilerin Korunması Kanunu",
      tur: "KANUN",
      resmi_link: "https://ornek.invalid/m",
      tr_uri: "tr://kanun/6698",
    });
    expect(derinlikUygula(belge("x", { kunye: mevzuat }), "skeleton", {}).metin.split("\n")[0]).toBe(
      "Künye: Kişisel Verilerin Korunması Kanunu (KANUN 6698) [tr://kanun/6698]",
    );
    expect(derinlikUygula(belge("x", { kunye: null }), "skeleton", {}).metin.split("\n")[0]).toBe("Künye: yok");
    const bulten = {
      tip: "kurum_belgesi",
      kaynak: "reklam",
      kimlik: "reklam:374",
      kurum: "Reklam Kurulu",
      tur: "REKLAM_KURULU_BULTENI",
      sayi: "374",
      tarih: "2026-10-08",
      baslik: "374 sayılı örnek\nbülten",
      metin_durumu: "acilabilir",
      resmi_link: "https://ornek.invalid/b",
      tr_uri: "tr://kurul/reklam/374",
    };
    const bultenSatiri = (ek: object) => derinlikUygula(belge("x", { kunye: Sonuc.parse({ ...bulten, ...ek }) }), "skeleton", {}).metin.split("\n")[0];
    expect(bultenSatiri({})).toBe("Künye: Reklam Kurulu, 374 sayılı örnek bülten, T. 2026-10-08 [tr://kurul/reklam/374]");
    expect(bultenSatiri({ tarih: null, tr_uri: null })).toBe("Künye: Reklam Kurulu, 374 sayılı örnek bülten [reklam:374]"); // tarihi yazmayan eski bülten
    // tr_uri yoksa kimlik yazılır; satır sonu ve fazla boşluk tek satıra iner
    const k = Sonuc.parse({ ...KUNYE, tr_uri: null, daire: "9.\nHukuk   Dairesi" });
    const satir = derinlikUygula(belge("x", { kunye: k }), "skeleton", {}).metin.split("\n")[0]!;
    expect(satir).toContain("Yargıtay 9. Hukuk Dairesi, E.");
    expect(satir).toContain("[yargitay:5f0c7a3e-2b4d-4c1e-9a6f-0d8e1b2c3a4f]");
  });

  test("boş metin: yalnız künye", () => {
    const s = derinlikUygula(belge(""), "skeleton", {});
    expect(s.metin.split("\n")).toHaveLength(1);
  });

  test("kaynak belge değişmez", () => {
    const b = belge(KARAR_METNI);
    const once = JSON.stringify(b);
    derinlikUygula(b, "skeleton", {});
    derinlikUygula(b, "extract", { sorgu: "kira" });
    derinlikUygula(b, "full", { max_tokens: 10 });
    expect(JSON.stringify(b)).toBe(once);
  });
});

// --- süre -----------------------------------------------------------------------------------------

describe("süre: uzun birleşik işaret dizisi (NFC sıralaması kareseldir)", () => {
  const ISARETLER = "\u0323\u0307\u0301\u0327".repeat(25_000);
  const RG = Sonuc.parse({ tip: "rg", kaynak: "resmi_gazete", kimlik: "resmi_gazete:2026-11-12:0:1", tarih: "2026-11-12", mukerrer: null, sira: 1, baslik: "Yönetmelik", url: "https://ornek.invalid/rg", bicim: "htm", resmi_link: "https://ornek.invalid/rg", tr_uri: null });
  test.each<[string, () => unknown]>([
    ["extract", () => derinlikUygula(belge(`kira a${ISARETLER}`), "extract", { sorgu: "kira" })],
    ["karar olmayan belgenin içindekileri", () => derinlikUygula(belge(`A${ISARETLER}\nBAŞLIK\nmetin`, { kunye: RG }), "skeleton", {})],
  ])("%s", (_ad, kos) => {
    let enKisa = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 3 && enKisa >= 300; i++) {
      const t = performance.now();
      kos();
      enKisa = Math.min(enKisa, performance.now() - t);
    }
    expect(enKisa).toBeLessThan(300);
  });

  test("olağan ayrışık (NFD) yazım değişmez, yalnız sekizden uzun işaret dizisi kısalır", () => {
    const nfd = "Kiracının ğüşiöç İhtarı".normalize("NFD");
    expect(eslemeNormali(nfd)).toBe(eslemeNormali(nfd.normalize("NFC")));
    expect(isaretleriSinirla(nfd)).toBe(nfd);
    expect(isaretleriSinirla(`a${"\u0301".repeat(50)}b`)).toBe(`a${"\u0301".repeat(8)}b`);
  });
});

// --- full + max_tokens + devam_imleci --------------------------------------------------------------

describe("full ve sayfalama", () => {
  test("full: metnin tamamı (max_tokens yoksa kesilmez, imleç yok)", () => {
    const m = paragraflar(60, 300);
    const s = derinlikUygula(belge(m), "full", {});
    expect(s.metin).toBe(m);
    expect(s.devam_imleci).toBeUndefined();
    expect(s.uyarilar).toEqual([]);
    expect(s.token_tahmini).toBe(Math.ceil(m.length / 3.5));
  });

  test("test_full_max_tokens_keser_ve_imlec_verir", () => {
    const m = paragraflar(60, 300);
    const s = derinlikUygula(belge(m), "full", { max_tokens: 500 });
    expect(s.token_tahmini).toBeLessThanOrEqual(500);
    expect(s.metin.length).toBeLessThan(m.length);
    expect(m.startsWith(s.metin)).toBe(true);
    expect(s.devam_imleci).toBeTypeOf("string");
    expect(imlecCoz(s.devam_imleci!)).toEqual({ ofset: s.metin.length, sha: SHA_A, b: B_FULL });
    expect(s.devam_imleci).toMatch(/^[A-Za-z0-9_-]+$/); // base64url, dolgusuz
  });

  // Yanıttaki yer JSON'da ölçülür: tırnak, satır sonu ve denetim karakteri orada uzar. Kesim ve imleç kuralı aynıdır, sayfalar metni eksiksiz verir.
  test("json_azami: parça JSON'da bu boyu aşmaz, sayfalar metnin tamamıdır", () => {
    for (const [ad, m] of [["düz", paragraflar(40, 300)], ["tırnak", '"söz" '.repeat(2_000)], ["satır sonu", "\n\"".repeat(3_000)], ["denetim", "\u0001\u0002".repeat(1_000)], ["vekil", "😀".repeat(3_000)], ["karışık", `${"düz söz ".repeat(300)}${'"\n'.repeat(900)}`]] as const) {
      const b = belge(m);
      for (const azami of [500, 1_501]) {
        let [metin, imlec, tur] = ["", undefined as string | undefined, 0];
        do {
          const s = derinlikUygula(b, "full", { max_tokens: 1_000, json_azami: azami, ...(imlec === undefined ? {} : { devam_imleci: imlec }) });
          expect(JSON.stringify(s.metin).length - 2, ad).toBeLessThanOrEqual(azami);
          expect(s.token_tahmini, ad).toBeLessThanOrEqual(1_000);
          if (s.devam_imleci !== undefined) expect(JSON.stringify(s.metin).length, ad).toBeGreaterThan(azami * 0.4); // yer boşa gitmez
          metin += s.metin;
          imlec = s.devam_imleci;
          expect(++tur, ad).toBeLessThan(100);
        } while (imlec !== undefined);
        expect(metin === m, `${ad} ${azami}`).toBe(true);
      }
    }
    const kisa = derinlikUygula(belge("kısa söz"), "full", { json_azami: 500 });
    expect([kisa.metin, kisa.devam_imleci]).toEqual(["kısa söz", undefined]);
    expect(derinlikUygula(belge("ab"), "full", { json_azami: 1 }).metin).toBe("ab");
  });

  test("test_devam_imleci_ile_ikinci_parca", () => {
    const m = paragraflar(60, 300);
    const b = belge(m);
    const ilk = derinlikUygula(b, "full", { max_tokens: 500 });
    const ikinci = derinlikUygula(b, "full", { max_tokens: 500, devam_imleci: ilk.devam_imleci });
    expect(ikinci.metin.length).toBeGreaterThan(0);
    expect(ikinci.token_tahmini).toBeLessThanOrEqual(500);
    expect(m.slice(ilk.metin.length).startsWith(ikinci.metin)).toBe(true);
    expect(ilk.metin + ikinci.metin).toBe(m.slice(0, ilk.metin.length + ikinci.metin.length));
    // max_tokens verilmezse imleçten sona kadar
    const kalan = derinlikUygula(b, "full", { devam_imleci: ilk.devam_imleci });
    expect(kalan.metin).toBe(m.slice(ilk.metin.length));
    expect(kalan.devam_imleci).toBeUndefined();
  });

  test("parçalar birleşince metnin aynısı çıkar; her parça bütçeyi aşmaz; imleç ofseti ilerler", () => {
    for (const m of [paragraflar(40, 250), "kelime ".repeat(900), "x".repeat(5000), "ğüşiöç İI ".repeat(500)]) {
      for (const max_tokens of [1, 2, 7, 50, 333]) {
        const b = belge(m);
        const { parcalar, imlecler } = parcalariTopla(b, "full", { max_tokens });
        expect(parcalar.join("")).toBe(m);
        for (const p of parcalar) expect(Math.ceil(p.length / 3.5)).toBeLessThanOrEqual(max_tokens);
        const ofsetler = imlecler.map((i) => (imlecCoz(i) as { ofset: number }).ofset);
        expect(ofsetler).toEqual([...ofsetler].sort((x, y) => x - y));
        expect(new Set(ofsetler).size).toBe(ofsetler.length);
      }
    }
  });

  test("UTF-16 vekil çifti bölünmez", () => {
    const m = "😀".repeat(800) + "a" + "😀".repeat(100);
    for (const max_tokens of [1, 2, 3, 5, 11, 100]) {
      const { parcalar } = parcalariTopla(belge(m), "full", { max_tokens });
      expect(parcalar.join("")).toBe(m);
      for (const p of parcalar) {
        expect(iyiBicimli(p), `bütçe ${max_tokens}`).toBe(true);
        expect(Math.ceil(p.length / 3.5)).toBeLessThanOrEqual(max_tokens);
        expect(p.length).toBeGreaterThan(0);
      }
    }
  });

  test("kesim noktası: paragraf sınırı, yoksa boşluk, çok geriyse sert kesim", () => {
    // bütçe 20 token = 70 karakter. 55. karakterde paragraf sınırı var (≥ %75 olan 53'ten sonra).
    const p1 = "a".repeat(53);
    const m1 = `${p1}\n\n${"b ".repeat(50)}`; // sonrasında daha geç boşluklar var: paragraf sonu yine de önceliklidir
    expect(derinlikUygula(belge(m1), "full", { max_tokens: 20 }).metin).toBe(`${p1}\n\n`);
    // paragraf sınırı yok, son boşluk 60. karakterde
    const m2 = `${"c".repeat(59)} ${"d".repeat(100)}`;
    expect(derinlikUygula(belge(m2), "full", { max_tokens: 20 }).metin).toBe(`${"c".repeat(59)} `);
    // boşluk çok geride (10. karakter): sert kesim, tam 70 karakter
    const m3 = `${"e".repeat(9)} ${"f".repeat(200)}`;
    const s3 = derinlikUygula(belge(m3), "full", { max_tokens: 20 });
    expect(s3.metin).toBe(m3.slice(0, 70));
    // paragraf sınırı çok geride ama yakında boşluk var: boşluk seçilir
    const m4 = `${"g".repeat(5)}\n\n${"h".repeat(58)} ${"i".repeat(100)}`;
    expect(derinlikUygula(belge(m4), "full", { max_tokens: 20 }).metin).toBe(`${"g".repeat(5)}\n\n${"h".repeat(58)} `);
  });

  test("imleç ofseti metnin sonundaysa boş parça döner ve imleç yoktur", () => {
    const m = "abc def";
    const s = derinlikUygula(belge(m), "full", { devam_imleci: fullImlec(m.length) });
    expect(s.metin).toBe("");
    expect(s.token_tahmini).toBe(0);
    expect(s.devam_imleci).toBeUndefined();
    expect(derinlikUygula(belge(m), "full", { devam_imleci: fullImlec(0) }).metin).toBe(m);
  });

  test("test_devam_imleci_baska_belge_hata", () => {
    const m = paragraflar(60, 300);
    const ilk = derinlikUygula(belge(m), "full", { max_tokens: 500 });
    const baska = belge(m, { ham_sha256: SHA_B });
    expect(hataKodu(() => derinlikUygula(baska, "full", { max_tokens: 500, devam_imleci: ilk.devam_imleci }))).toBe(
      "devam_imleci_baska_belge",
    );
    // sha farklıysa ofset aralığına bakılmaz
    expect(hataKodu(() => derinlikUygula(baska, "full", { devam_imleci: fullImlec(10 ** 9) }))).toBe(
      "devam_imleci_baska_belge",
    );
  });

  test("bozuk imleçler devam_imleci_gecersiz", () => {
    const b = belge("x".repeat(100));
    const kotuler: unknown[] = [
      "",
      "!!!",
      "abc$def",
      "YQ==", // dolgu: yalnız dolgusuz base64url kabul edilir
      "a", // base64 uzunluğu geçersiz
      imlecYap("kesinlikle json değil"),
      imlecYap("[]"),
      imlecYap("null"),
      imlecYap("5"),
      imlecYap({}),
      imlecYap({ ofset: 1 }),
      imlecYap({ sha: SHA_A }),
      imlecYap({ ofset: "1", sha: SHA_A }),
      imlecYap({ ofset: 1.5, sha: SHA_A }),
      imlecYap({ ofset: -1, sha: SHA_A }),
      fullImlec(101), // len = 100
      fullImlec(1e300),
      fullImlec(-1),
      fullImlec(1.5),
      imlecYap({ ofset: 1, sha: SHA_A }), // eski iki anahtarlı biçim: `b` yok
      imlecYap({ ofset: 1, sha: SHA_A, b: B_FULL.toUpperCase() }),
      imlecYap({ ofset: 1, sha: SHA_A, b: B_FULL.slice(1) }), // 15 hane
      imlecYap({ ofset: 1, sha: SHA_A, b: `${B_FULL}0` }), // 17 hane
      imlecYap({ ofset: 1, sha: SHA_A, b: 5 }),
      imlecYap({ ofset: 1, sha: SHA_A, b: null }),
      imlecYap({ ofset: 1, sha: SHA_A, b: B_FULL, fazla: 1 }), // dört anahtar
      imlecYap({ ofset: null, sha: SHA_A }),
      imlecYap({ ofset: 1, sha: 5 }),
      imlecYap({ ofset: 1, sha: null }),
      imlecYap({ ofset: 1, sha: "abc" }), // sha 64 onaltılı hane değil
      imlecYap({ ofset: 1, sha: SHA_A.toUpperCase() }),
      imlecYap({ ofset: 1, sha: SHA_A, fazla: true }),
      imlecYap({ ofset: 1, sha: SHA_A }) + "A".repeat(2000), // aşırı uzun
      5,
      null,
    ];
    for (const kotu of kotuler) {
      // yalnız `undefined` "imleç yok" demektir; null, sayı ve boş dize geçersizdir
      expect(hataKodu(() => derinlikUygula(b, "full", { devam_imleci: kotu as string })), JSON.stringify(kotu)?.slice(0, 60)).toBe(
        "devam_imleci_gecersiz",
      );
    }
    expect(derinlikUygula(b, "full", { devam_imleci: fullImlec(100) }).metin).toBe(""); // sınır geçerli
  });

  test("vekil çiftini ortadan bölen imleç geçersizdir", () => {
    const m = "a😀b";
    expect(hataKodu(() => derinlikUygula(belge(m), "full", { devam_imleci: fullImlec(2) }))).toBe(
      "devam_imleci_gecersiz",
    );
    expect(derinlikUygula(belge(m), "full", { devam_imleci: fullImlec(3) }).metin).toBe("b");
  });

  test("max_tokens pozitif tamsayı olmalıdır", () => {
    const b = belge("abc");
    for (const kotu of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "5", null, true, {}]) {
      expect(hataKodu(() => derinlikUygula(b, "full", { max_tokens: kotu as number })), String(kotu)).toBe("max_tokens_gecersiz");
      expect(hataKodu(() => derinlikUygula(b, "skeleton", { max_tokens: kotu as number })), String(kotu)).toBe("max_tokens_gecersiz");
    }
    expect(hataKodu(() => derinlikUygula(b, "full", { max_tokens: 1 }))).toBeUndefined();
    expect(hataKodu(() => derinlikUygula(b, "full", { max_tokens: undefined }))).toBeUndefined();
    expect(hataKodu(() => derinlikUygula(b, "full", { max_tokens: Number.MAX_SAFE_INTEGER }))).toBeUndefined();
  });

  test("sha yoksa imleç verilemez: kesilir, uyarı eklenir; imleç verilirse başka belge sayılır", () => {
    const m = "kelime ".repeat(400);
    const shasiz = { ...belge(m), ham_sha256: undefined } as unknown as Belge;
    const s = derinlikUygula(shasiz, "full", { max_tokens: 100 });
    expect(s.devam_imleci).toBeUndefined();
    expect(s.metin.length).toBeLessThan(m.length);
    expect(s.token_tahmini).toBeLessThanOrEqual(100);
    expect(s.uyarilar).toEqual(["devam_imleci_verilemedi"]);
    expect(hataKodu(() => derinlikUygula(shasiz, "full", { devam_imleci: fullImlec(1) }))).toBe(
      "devam_imleci_baska_belge",
    );
    // kesilmiyorsa uyarı yok
    expect(derinlikUygula(shasiz, "full", { max_tokens: 10_000 }).uyarilar).toEqual([]);
  });

  test("max_tokens her derinlikte uygulanır (skeleton ve extract imleç de verir)", () => {
    const b = belge(KARAR_METNI);
    const sk = derinlikUygula(b, "skeleton", { max_tokens: 20 });
    expect(sk.token_tahmini).toBeLessThanOrEqual(20);
    expect(sk.devam_imleci).toBeTypeOf("string");
    const { parcalar: skParcalar } = parcalariTopla(b, "skeleton", { max_tokens: 20 });
    expect(skParcalar.join("")).toBe(derinlikUygula(b, "skeleton", {}).metin);

    const ex = derinlikUygula(b, "extract", { sorgu: "kira", max_tokens: 40 });
    expect(ex.token_tahmini).toBeLessThanOrEqual(40);
    expect(ex.devam_imleci).toBeTypeOf("string");
    const { parcalar: exParcalar } = parcalariTopla(b, "extract", { sorgu: "kira", max_tokens: 40 });
    expect(exParcalar.join("")).toBe(derinlikUygula(b, "extract", { sorgu: "kira" }).metin);
  });

  test("ofset seçilen derinliğin çıktı metnini indeksler: aynı belge+derinlik+sorgu için kararlıdır", () => {
    const b = belge(KARAR_METNI);
    const a = derinlikUygula(b, "extract", { sorgu: "kira tahliye", max_tokens: 60 });
    const c = derinlikUygula(b, "extract", { sorgu: "kira tahliye", max_tokens: 60 });
    expect(c).toEqual(a);
    // full imleci skeleton'a uygulanamaz: farklı istek (bağ `b`) ve ayrıca skeleton çıktısı kısadır (ofset aralık dışı kalırdı)
    const buyuk = derinlikUygula(belge(paragraflar(100, 300)), "full", { max_tokens: 2000 });
    expect(hataKodu(() => derinlikUygula(belge(paragraflar(100, 300)), "skeleton", { devam_imleci: buyuk.devam_imleci }))).toBe(
      "devam_imleci_baska_istek",
    );
    // bağ elle uydurulursa aralık denetimi yine korur
    const bagSkeleton = (imlecCoz(derinlikUygula(belge("x".repeat(100)), "skeleton", { max_tokens: 1 }).devam_imleci!) as { b: string }).b;
    expect(hataKodu(() => derinlikUygula(belge("x"), "skeleton", { devam_imleci: imlecYap({ ofset: 99999, sha: SHA_A, b: bagSkeleton }) }))).toBe(
      "devam_imleci_gecersiz",
    );
  });

  test("kayıtsız derinlik hata fırlatır", () => {
    expect(() => derinlikUygula(belge("x"), "bilinmeyen" as Derinlik, {})).toThrow(RangeError);
  });
});

// --- imleç bağı (istek) ---------------------------------------------------------------------------

describe("devam_imleci isteğe bağlıdır", () => {
  const uzun = paragraflar(80, 300, "kira tahliye paragrafı");
  const b = belge(uzun);

  test("imleç yükü tam üç anahtardır: ofset, sha, b (16 küçük harfli onaltılı hane)", () => {
    for (const d of ["full", "skeleton", "extract"] as const) {
      const s = derinlikUygula(b, d, { max_tokens: 20, sorgu: "kira" });
      const yuk = imlecCoz(s.devam_imleci!) as Record<string, unknown>;
      expect(Object.keys(yuk).sort(), d).toEqual(["b", "ofset", "sha"]);
      expect(yuk.sha).toBe(SHA_A);
      expect(yuk.b).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  test("aynı istek: imleç çalışır (full, skeleton, extract)", () => {
    for (const d of ["full", "skeleton", "extract"] as const) {
      const ek = { sorgu: "kira tahliye", atiflar: ["TBK m. 347"], max_tokens: 20 };
      const tum = derinlikUygula(b, d, { ...ek, max_tokens: undefined }).metin;
      const { parcalar } = parcalariTopla(b, d, ek);
      expect(parcalar.length, d).toBeGreaterThan(1);
      expect(parcalar.join(""), d).toBe(tum);
    }
  });

  test("full imleci extract ya da skeleton isteğine uygulanamaz (devam_imleci_baska_istek)", () => {
    const fullIlk = derinlikUygula(b, "full", { max_tokens: 20 });
    for (const d of ["extract", "skeleton"] as const) {
      expect(hataKodu(() => derinlikUygula(b, d, { sorgu: "kira", devam_imleci: fullIlk.devam_imleci })), d).toBe("devam_imleci_baska_istek");
    }
    const exIlk = derinlikUygula(b, "extract", { sorgu: "kira", max_tokens: 20 });
    expect(hataKodu(() => derinlikUygula(b, "full", { devam_imleci: exIlk.devam_imleci }))).toBe("devam_imleci_baska_istek");
    expect(hataKodu(() => derinlikUygula(b, "skeleton", { devam_imleci: exIlk.devam_imleci }))).toBe("devam_imleci_baska_istek");
    const skIlk = derinlikUygula(b, "skeleton", { max_tokens: 20 });
    expect(hataKodu(() => derinlikUygula(b, "extract", { sorgu: "kira", devam_imleci: skIlk.devam_imleci }))).toBe("devam_imleci_baska_istek");
    expect(hataKodu(() => derinlikUygula(b, "full", { devam_imleci: skIlk.devam_imleci }))).toBe("devam_imleci_baska_istek");
  });

  test("extract: sorgu A imleci sorgu B ile kullanılamaz; aynı terimler (sıra, harf büyüklüğü, noktalama) aynı istektir", () => {
    const a = derinlikUygula(b, "extract", { sorgu: "kira tahliye", max_tokens: 20 });
    expect(hataKodu(() => derinlikUygula(b, "extract", { sorgu: "kira faiz", devam_imleci: a.devam_imleci }))).toBe("devam_imleci_baska_istek");
    expect(hataKodu(() => derinlikUygula(b, "extract", { sorgu: "kira", devam_imleci: a.devam_imleci }))).toBe("devam_imleci_baska_istek");
    for (const ayni of ["tahliye kira", "KİRA, Tahliye!", "  kira   tahliye kira ", '"tahliye" (kira)']) {
      const devam = derinlikUygula(b, "extract", { sorgu: ayni, devam_imleci: a.devam_imleci, max_tokens: 20 });
      expect(devam.metin.length, ayni).toBeGreaterThan(0);
    }
  });

  test("skeleton: atıflar değişirse imleç geçersiz; aynı atıflarla çalışır", () => {
    const ek = { atiflar: ["TBK m. 347", "TBK m. 350"], max_tokens: 15 };
    const ilk = derinlikUygula(b, "skeleton", ek);
    expect(derinlikUygula(b, "skeleton", { ...ek, devam_imleci: ilk.devam_imleci }).metin.length).toBeGreaterThan(0);
    expect(hataKodu(() => derinlikUygula(b, "skeleton", { ...ek, atiflar: ["TBK m. 347"], devam_imleci: ilk.devam_imleci }))).toBe(
      "devam_imleci_baska_istek",
    );
    expect(hataKodu(() => derinlikUygula(b, "skeleton", { max_tokens: 15, devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_istek");
  });

  test("iskelet imleci iskeletin METNİNE bağlıdır: eski sürümün (künye + atıf) bağı ve kuralı değişmiş metin reddedilir", () => {
    const kunye = "Künye: Yargıtay 9. Hukuk Dairesi, E. 2026/6327, K. 2026/10989, T. 2026-11-12 [tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989]";
    const eskiSkeleton = imlecYap({ ofset: 60, sha: SHA_A, b: istekBagi(JSON.stringify(["skeleton", kunye, ["TBK m. 347"]])) });
    expect(hataKodu(() => derinlikUygula(b, "skeleton", { atiflar: ["TBK m. 347"], devam_imleci: eskiSkeleton }))).toBe("devam_imleci_baska_istek");
    const eskiDusen = imlecYap({ ofset: 60, sha: SHA_A, b: istekBagi(JSON.stringify(["extract", ["ihracat"], kunye, ["TBK m. 347"]])) });
    expect(hataKodu(() => derinlikUygula(b, "extract", { sorgu: "ihracat", atiflar: ["TBK m. 347"], devam_imleci: eskiDusen }))).toBe("devam_imleci_baska_istek");
    // Aynı sha ve künye, yalnız hüküm satırı farklı (özet kuralı değişmiş sürümün iskeleti gibi): ofset yeni metinde başka yeri gösterirdi.
    const kararli = (fiil: string): Belge => belge(`SONUÇ\nDavanın ${fiil}, 12.11.2026 tarihinde karar verildi.`);
    const ilk = derinlikUygula(kararli("kabulüne"), "skeleton", { max_tokens: 20 });
    expect(hataKodu(() => derinlikUygula(kararli("reddine"), "skeleton", { max_tokens: 20, devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_istek");
    expect(derinlikUygula(kararli("kabulüne"), "skeleton", { max_tokens: 20, devam_imleci: ilk.devam_imleci }).metin.length).toBeGreaterThan(0);
  });

  test("full: çıktı sorgu ve atıflardan etkilenmez, imleç de onlardan bağımsızdır", () => {
    const ilk = derinlikUygula(b, "full", { max_tokens: 20, sorgu: "kira", atiflar: ["a"] });
    const devam = derinlikUygula(b, "full", { max_tokens: 20, sorgu: "faiz", atiflar: ["b"], devam_imleci: ilk.devam_imleci });
    expect(uzun.slice(ilk.metin.length).startsWith(devam.metin)).toBe(true);
  });

  test("extract eşleşme yoksa skeleton'a düşer: bu durumda atıflar da bağa girer; eşleşme varsa girmez", () => {
    const eslesmeVar = derinlikUygula(b, "extract", { sorgu: "kira", atiflar: ["a"], max_tokens: 20 });
    expect(derinlikUygula(b, "extract", { sorgu: "kira", atiflar: ["BAŞKA"], devam_imleci: eslesmeVar.devam_imleci, max_tokens: 20 }).metin.length).toBeGreaterThan(0);
    const dusen = derinlikUygula(b, "extract", { sorgu: "ihracat", atiflar: ["a", "b"], max_tokens: 15 });
    expect(dusen.uyarilar).toEqual(["extract_eslesme_yok"]);
    expect(derinlikUygula(b, "extract", { sorgu: "ihracat", atiflar: ["a", "b"], devam_imleci: dusen.devam_imleci, max_tokens: 15 }).metin.length).toBeGreaterThan(0);
    expect(hataKodu(() => derinlikUygula(b, "extract", { sorgu: "ihracat", atiflar: ["x"], devam_imleci: dusen.devam_imleci }))).toBe("devam_imleci_baska_istek");
  });

  test("tembel atıf sağlayıcısı: yalnız atıf çıktıya girecekse (skeleton, extract→skeleton düşüşü) tam bir kez çağrılır; full ve eşleşen extract'ta hiç", () => {
    const sagla = () => {
      let cagri = 0;
      return { saglayici: (): string[] => (cagri++, ["TBK m. 347"]), say: () => cagri };
    };
    const sayilan = (d: Derinlik, ek: { sorgu?: string } = {}) => {
      const s = sagla();
      const sonuc = derinlikUygula(b, d, { ...ek, atiflar: s.saglayici, max_tokens: 400 });
      return { cagri: s.say(), sonuc };
    };
    expect(sayilan("full").cagri).toBe(0);
    expect(sayilan("extract", { sorgu: "kira" }).cagri).toBe(0); // eşleşme var
    const sk = sayilan("skeleton");
    expect(sk.cagri).toBe(1);
    expect(sk.sonuc.metin).toContain("Atıflar: TBK m. 347");
    const sorgusuz = sayilan("extract");
    expect(sorgusuz.cagri).toBe(1);
    expect(sorgusuz.sonuc.uyarilar).toContain("extract_sorgusuz");
    const eslesmesiz = sayilan("extract", { sorgu: "ihracat" });
    expect(eslesmesiz.cagri).toBe(1);
    expect(eslesmesiz.sonuc.uyarilar).toContain("extract_eslesme_yok");
    expect(eslesmesiz.sonuc.metin).toContain("Atıflar: TBK m. 347");
    // dizi ve işlev aynı çıktıyı (ve aynı imleç bağını) verir
    const dizi = derinlikUygula(b, "skeleton", { atiflar: ["TBK m. 347"], max_tokens: 15 });
    const islev = derinlikUygula(b, "skeleton", { atiflar: () => ["TBK m. 347"], max_tokens: 15 });
    expect(islev).toEqual(dizi);
  });

  test("belge değişirse (sha) baska_belge, istek değişirse baska_istek; sha önceliklidir", () => {
    const ilk = derinlikUygula(b, "extract", { sorgu: "kira", max_tokens: 20 });
    const baska = belge(uzun, { ham_sha256: SHA_B });
    expect(hataKodu(() => derinlikUygula(baska, "extract", { sorgu: "kira", devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_belge");
    expect(hataKodu(() => derinlikUygula(baska, "extract", { sorgu: "faiz", devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_belge");
  });

  describe("künye satırı çıktının başında durur ve sha ile bağlanmaz: sayfalar arasında değişirse baska_istek", () => {
    const KUNYE_BASKA = Sonuc.parse({ ...KUNYE, karar_no: "2026/10990", karar_tarihi: "2026-11-13" });
    const ayniShaBaskaKunye = belge(uzun, { kunye: KUNYE_BASKA });
    const kunyesiz = belge(uzun, { kunye: null });

    test("skeleton", () => {
      const ek = { max_tokens: 15 };
      const ilk = derinlikUygula(b, "skeleton", ek);
      expect(ilk.devam_imleci).toBeDefined();
      expect(derinlikUygula(b, "skeleton", { ...ek, devam_imleci: ilk.devam_imleci }).metin.length).toBeGreaterThan(0); // aynı künye: sürer
      expect(hataKodu(() => derinlikUygula(ayniShaBaskaKunye, "skeleton", { ...ek, devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_istek");
      expect(hataKodu(() => derinlikUygula(kunyesiz, "skeleton", { ...ek, devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_istek");
      // sha da değişmişse sha önceliklidir
      expect(hataKodu(() => derinlikUygula(belge(uzun, { kunye: KUNYE_BASKA, ham_sha256: SHA_B }), "skeleton", { ...ek, devam_imleci: ilk.devam_imleci }))).toBe(
        "devam_imleci_baska_belge",
      );
    });

    test.each([
      ["sorgusuz (extract_sorgusuz)", undefined],
      ["eşleşmesiz (extract_eslesme_yok)", "ihracat"],
    ])("extract'ın skeleton'a düştüğü durum: %s", (_ad, sorgu) => {
      const ek = { sorgu, max_tokens: 15 };
      const ilk = derinlikUygula(b, "extract", ek);
      expect(ilk.uyarilar).toEqual([sorgu === undefined ? "extract_sorgusuz" : "extract_eslesme_yok"]);
      expect(ilk.devam_imleci).toBeDefined();
      expect(derinlikUygula(b, "extract", { ...ek, devam_imleci: ilk.devam_imleci }).metin.length).toBeGreaterThan(0);
      expect(hataKodu(() => derinlikUygula(ayniShaBaskaKunye, "extract", { ...ek, devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_istek");
      expect(hataKodu(() => derinlikUygula(kunyesiz, "extract", { ...ek, devam_imleci: ilk.devam_imleci }))).toBe("devam_imleci_baska_istek");
    });

    test("eşleşmeli extract ve full çıktısı künyeden bağımsızdır: künye değişse de sürer", () => {
      const ex = derinlikUygula(b, "extract", { sorgu: "kira", max_tokens: 20 });
      expect(ex.devam_imleci).toBeDefined();
      expect(derinlikUygula(ayniShaBaskaKunye, "extract", { sorgu: "kira", max_tokens: 20, devam_imleci: ex.devam_imleci }).metin.length).toBeGreaterThan(0);
      const tam = derinlikUygula(b, "full", { max_tokens: 20 });
      expect(derinlikUygula(kunyesiz, "full", { max_tokens: 20, devam_imleci: tam.devam_imleci }).metin.length).toBeGreaterThan(0);
    });
  });
});

describe("istek bağı: bilinen yanıtlar", () => {
  test("FNV-1a 64: yayımlanmış test vektörleri", () => {
    expect(istekBagi("")).toBe("cbf29ce484222325");
    expect(istekBagi("a")).toBe("af63dc4c8601ec8c");
    expect(istekBagi("foobar")).toBe("85944171f73967e8");
    // ASCII dışı: bayt dizisi UTF-8'dir (2 ve 4 bayt); yanıtlar bağımsız (Python) hesaplanmıştır
    expect(istekBagi("İ")).toBe("0ab20007b70b36b9");
    expect(istekBagi("\u{1F600}")).toBe("feff073875020288");
  });

  test('full isteğinin bağı ["full"] dizgesinin FNV-1a 64 değerine sabitlenmiştir', () => {
    expect(istekBagi('["full"]')).toBe(B_FULL_BILINEN);
    expect(B_FULL).toBe(B_FULL_BILINEN);
    // imleçteki b alanı da aynı değerdir
    const ilk = derinlikUygula(belge("x".repeat(100)), "full", { max_tokens: 5 });
    expect(imlecCoz(ilk.devam_imleci!)).toEqual({ ofset: 17, sha: SHA_A, b: B_FULL_BILINEN });
  });

  test("zarf örnek fixture'ındaki devam_imleci geçerli üç anahtarlı bir full imlecidir (örnek çürümesin)", () => {
    const imlec = gecerliBelgeli.belgeler[0]!.devam_imleci;
    expect(imlec).toBeTypeOf("string");
    const nesne = imlecCoz(imlec!) as { ofset: number; sha: string; b: string };
    expect(Object.keys(nesne).sort()).toEqual(["b", "ofset", "sha"]);
    expect(nesne.b).toBe(B_FULL_BILINEN);
    const b = belge("x".repeat(500), { ham_sha256: nesne.sha });
    const s = derinlikUygula(b, "full", { devam_imleci: imlec! });
    expect(s.metin).toBe("x".repeat(500 - nesne.ofset));
  });
});

// --- extract --------------------------------------------------------------------------------------

describe("extract", () => {
  test("terimleri içeren paragraflar, özgün sırayla; toplam ≤ 2100 karakter", () => {
    const metin = [
      "Giriş paragrafı: ilgisiz konular.",
      "Kira sözleşmesinin feshi ve tahliye davası hakkında ayrıntılı açıklama. " + "x ".repeat(100),
      "Faiz hesabına ilişkin ilgisiz paragraf.",
      "Tahliye istemi yerinde görülmüştür. " + "y ".repeat(100),
      "Sonuç paragrafı.",
    ].join("\n\n");
    const s = derinlikUygula(belge(metin), "extract", { sorgu: "tahliye kira" });
    const parcalar = s.metin.split("\n\n");
    expect(parcalar).toHaveLength(3);
    expect(parcalar[0]).toMatch(/^Kira sözleşmesinin feshi/);
    expect(parcalar[1]).toBe("[…]"); // aralarında verilmeyen paragraf var
    expect(parcalar[2]).toMatch(/^Tahliye istemi/);
    expect(s.metin.length).toBeLessThanOrEqual(EXTRACT_TAVAN_KARAKTER);
    expect(s.uyarilar).toEqual([]);
  });

  test("Türkçe büyük/küçük harf: İ/i ve I/ı eşleşir", () => {
    const metin = ["Isparta Asliye Hukuk Mahkemesi karar verdi.", "İSTANBUL'da başka bir mahkeme.", "ilgisiz paragraf"].join("\n\n");
    expect(derinlikUygula(belge(metin), "extract", { sorgu: "ISPARTA" }).metin).toBe("Isparta Asliye Hukuk Mahkemesi karar verdi.");
    expect(derinlikUygula(belge(metin), "extract", { sorgu: "ısparta" }).metin).toBe("Isparta Asliye Hukuk Mahkemesi karar verdi.");
    expect(derinlikUygula(belge(metin), "extract", { sorgu: "istanbul" }).metin).toBe("İSTANBUL'da başka bir mahkeme.");
    expect(derinlikUygula(belge(metin), "extract", { sorgu: "İstanbul" }).metin).toBe("İSTANBUL'da başka bir mahkeme.");
    // noktasız ı ile noktalı i karışmaz
    expect(derinlikUygula(belge("kırmızı ışık"), "extract", { sorgu: "kirmizi" }).uyarilar).toEqual(["extract_eslesme_yok"]);
    // ayrışık (NFD) girdi de eşleşir
    expect(derinlikUygula(belge("S\u0327anlıurfa mahkemesi"), "extract", { sorgu: "şanlıurfa" }).metin).toBe("S\u0327anlıurfa mahkemesi");
  });

  // Her dolgu birimi, eşleşmeden ÖNCE 2000 kez yinelenir: `n` ile `k` hizalı değilse pencere eşleşmeden binlerce karakter uzağa düşerdi.
  test.each([
    ["i + U+0307", "i\u0307 "],
    ["İ + U+0307", "İ\u0307 "],
    ["i + U+0307 + U+0307", "i\u0307\u0307 "],
    ["i + U+0307 + U+0301", "i\u0307\u0301 "],
    ["İ + U+0307 + U+0307 + U+0301", "İ\u0307\u0307\u0301 "],
    ["i + U+0307 + U+0323 (NFC'de yeniden sıralanır)", "i\u0307\u0323 "],
    ["karışık", "i\u0307 İ\u0307\u0307 i\u0307\u0301 I\u0307 "],
  ])("birleşik noktalı dolgu (%s) içeren uzun paragrafta pencere eşleşmeyi kaçırmaz", (_ad, dolgu) => {
    const metin = `${dolgu.repeat(2000)}İZMİR kira bedeli ${"b ".repeat(2000)}`;
    const s = derinlikUygula(belge(metin), "extract", { sorgu: "izmir" });
    expect(s.uyarilar).toEqual(["extract_paragraf_kirpildi"]);
    expect(s.metin.length).toBeLessThanOrEqual(2100);
    expect(s.metin).toContain("İZMİR kira bedeli");
    // eşleşmeden SONRAKİ dolgu da hizayı bozmaz: terim dolguya yakın (pencerenin ucunda) bulunur
    const sonra = derinlikUygula(belge(`${"b ".repeat(2000)}kira bedeli İZMİR ${dolgu.repeat(2000)}`), "extract", { sorgu: "izmir" });
    expect(sonra.metin).toContain("kira bedeli İZMİR");
  });

  test("kısa paragraf: noktalı yazımlar sorguyla eşleşir ve özgün haliyle döner", () => {
    for (const yazim of ["i\u0307zmir", "İ\u0307zmir", "i\u0307\u0307zmir", "İZMİR", "I\u0307ZMİR"]) {
      expect(derinlikUygula(belge(yazim), "extract", { sorgu: "izmir" }).metin, yazim).toBe(yazim);
      expect(derinlikUygula(belge("izmir"), "extract", { sorgu: yazim }).metin, yazim).toBe("izmir");
    }
    // nokta atıldıktan sonra kalan vurgu NFC'de `í` olur: `izmir` ile eşleşmez, `ízmir` ile eşleşir
    expect(derinlikUygula(belge("i\u0307\u0301zmir"), "extract", { sorgu: "izmir" }).uyarilar).toEqual(["extract_eslesme_yok"]);
    expect(derinlikUygula(belge("i\u0307\u0301zmir"), "extract", { sorgu: "ízmir" }).metin).toBe("i\u0307\u0301zmir");
    expect(derinlikUygula(belge("i\u0307zmir mahkemesi"), "extract", { sorgu: "İZMİR" }).metin).toBe("i\u0307zmir mahkemesi");
  });

  test("eslemeKatlanmis(eslemeNormali(s)) yapı gereği s'nin normalinin uzunluğundadır; nokta kalmaz", () => {
    const parcalar = ["i", "İ", "I", "ı", "\u0307", "\u0301", "\u0323", "a", "Σ", "ß", "S\u0327", "\u{1F600}", "\u{10400}", "\uD800", "\uDC00", " "];
    const dizgeler: string[] = ["", "i\u0307\u0307\u0301", "İ\u0307\u0323\u0307", "ÇI\u0307İ\u0307i\u0307\u0307\u0307ZMİR"];
    let tohum = 12345; // sabit tohumlu sözde rastgele: tekrarlanabilir
    const sonraki = () => (tohum = (tohum * 1103515245 + 12345) & 0x7fffffff);
    for (let i = 0; i < 3000; i++) {
      let s = "";
      for (let j = sonraki() % 12; j > 0; j--) s += parcalar[sonraki() % parcalar.length]!;
      dizgeler.push(s);
    }
    for (const s of dizgeler) {
      const n = eslemeNormali(s);
      expect(eslemeKatlanmis(n).length, JSON.stringify(s)).toBe(n.length);
      expect(n, JSON.stringify(s)).not.toMatch(/[iİ]\u0307/);
      expect(eslemeNormali(n), JSON.stringify(s)).toBe(n); // sabit nokta
    }
  });

  test("terim ayıklama: noktalama atılır, tekrar atılır, tek harfli terimler yok sayılır", () => {
    const metin = ["kira bedeli", "tahliye kararı", "başka"].join("\n\n");
    const s = derinlikUygula(belge(metin), "extract", { sorgu: "  \"kira\",   (kira)  bedeli?; " });
    expect(s.metin).toBe("kira bedeli");
    expect(derinlikUygula(belge(metin), "extract", { sorgu: "k a b" }).uyarilar).toEqual(["extract_sorgusuz"]);
  });

  test("daha çok terim eşleşen paragraf önceliklidir; bütçe aşılırsa tam paragraflar seçilir, sıra özgün kalır", () => {
    const dolgu = "k".repeat(900);
    const p = (ad: string) => `${ad} ${dolgu}`;
    const metin = [p("alfa kira"), p("beta kira tahliye faiz"), p("gama kira tahliye"), p("delta kira")].join("\n\n");
    const s = derinlikUygula(belge(metin), "extract", { sorgu: "kira tahliye faiz" });
    expect(s.metin.length).toBeLessThanOrEqual(2100);
    const secilen = s.metin.split("\n\n");
    expect(secilen.map((x) => x.split(" ")[0])).toEqual(["beta", "gama"]); // en çok eşleşen ikisi; özgün sırada
    for (const x of secilen) expect(metin.includes(x)).toBe(true); // paragraflar bütün
  });

  test("bütçeye sığmayan eşleşme atlanır, sığan küçük eşleşme alınır", () => {
    const metin = [`kira ${"a".repeat(1500)}`, `kira tahliye ${"b".repeat(1500)}`, "kira kısa paragraf"].join("\n\n");
    const s = derinlikUygula(belge(metin), "extract", { sorgu: "kira tahliye" });
    expect(s.metin.length).toBeLessThanOrEqual(2100);
    expect(s.metin.split("\n\n").map((x) => x.split(" ")[1])).toContain("tahliye");
    expect(s.metin).toContain("kira kısa paragraf");
  });

  test("tek paragraf bütçeden uzunsa eşleşme çevresinden pencere alınır ve uyarı eklenir", () => {
    const metin = `${"a ".repeat(3000)}KİRA bedeli burada ${"b ".repeat(3000)}`;
    const s = derinlikUygula(belge(metin), "extract", { sorgu: "kira" });
    expect(s.metin.length).toBeLessThanOrEqual(2100);
    expect(s.metin.toLocaleLowerCase("tr-TR")).toContain("kira bedeli burada");
    expect(s.metin.startsWith("…")).toBe(true);
    expect(s.metin.endsWith("…")).toBe(true);
    expect(s.uyarilar).toEqual(["extract_paragraf_kirpildi"]);
    // eşleşme başta: baştaki üç nokta yok
    const bas = derinlikUygula(belge(`kira ${"b ".repeat(3000)}`), "extract", { sorgu: "kira" });
    expect(bas.metin.startsWith("kira ")).toBe(true);
    expect(bas.metin.endsWith("…")).toBe(true);
    expect(bas.metin.length).toBeLessThanOrEqual(2100);
  });

  test("test_extract_sorgusuz_skeletona_duser", () => {
    const b = belge(KARAR_METNI);
    const iskelet = derinlikUygula(b, "skeleton", { atiflar: ["TBK m. 347"] });
    for (const sorgu of [undefined, "", "   ", "?!"]) {
      const s = derinlikUygula(b, "extract", { sorgu, atiflar: ["TBK m. 347"] });
      expect(s.metin).toBe(iskelet.metin);
      expect(s.uyarilar).toEqual(["extract_sorgusuz"]);
    }
  });

  test("sorgu var ama eşleşme yok: skeleton + extract_eslesme_yok", () => {
    const b = belge(KARAR_METNI);
    const s = derinlikUygula(b, "extract", { sorgu: "ihracat" });
    expect(s.metin).toBe(derinlikUygula(b, "skeleton", {}).metin);
    expect(s.uyarilar).toEqual(["extract_eslesme_yok"]);
  });

  test("skeleton uyarıları extract'a da taşınır, tekrar etmez", () => {
    const dev = Sonuc.parse({ ...KUNYE, daire: "Çok Uzun Daire Adı ".repeat(60) });
    const s = derinlikUygula(belge(KARAR_METNI, { kunye: dev }), "extract", { sorgu: "ihracat" });
    expect(s.uyarilar).toEqual(["skeleton_kunye_tavani_asti", "extract_eslesme_yok"]);
  });

  test("paragraf bölme: boş satır yoksa tek satır sonuna göre bölünür; CRLF desteklenir", () => {
    const tekSatir = ["bir kira satırı", "ikinci satır", "üçüncü kira satırı"].join("\n");
    expect(derinlikUygula(belge(tekSatir), "extract", { sorgu: "kira" }).metin).toBe("bir kira satırı\n\n[…]\n\nüçüncü kira satırı");
    const crlf = ["bir kira paragrafı", "ikinci", "üçüncü"].join("\r\n\r\n");
    expect(derinlikUygula(belge(crlf), "extract", { sorgu: "kira" }).metin).toBe("bir kira paragrafı");
  });

  test("uyarı kodları kayıtlıdır", () => {
    for (const kod of [
      "extract_sorgusuz",
      "extract_eslesme_yok",
      "extract_paragraf_kirpildi",
      "skeleton_kunye_tavani_asti",
      "devam_imleci_verilemedi",
    ]) {
      expect(BILINEN_UYARILAR as readonly string[]).toContain(kod);
    }
  });
});

describe("imlecShasi (Görev 12a düzeltme 1, I1)", () => {
  test("geçerli imlecin belge özetini verir; geçersiz/yanlış türde girdide null (hata fırlatmaz)", () => {
    const b = belge("x".repeat(100));
    const imlec = derinlikUygula(b, "full", { max_tokens: 1 }).devam_imleci!;
    expect(imlecShasi(imlec)).toBe(b.ham_sha256);
    expect((imlecCoz(imlec) as { sha: string }).sha).toBe(b.ham_sha256);
    for (const kotu of [undefined, null, "", "###", 5, imlecYap({ ofset: 0 }), imlecYap({ ofset: 0, sha: "xyz", b: "0".repeat(16) })]) expect(imlecShasi(kotu), JSON.stringify(kotu)).toBeNull();
  });
});
