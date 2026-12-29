// `tr://` üreticileri testleri: `src/kaynak/truri.ts` (yeniden dışa aktarım; gerçekleme `src/tr-uri.ts`'tedir).
// Python karşılıkları: `adapters-tr/tests/test_truri.py` (adlar aynıdır), `test_truri_ortak.py` ve `test_kunyeler_ortak.py`'nin dosya yapısı denetimi.
//
// Davranış farkları (modül belgesi `truri.ts`): Python `ValueError` ⇒ TS `null`; `rgUri` `date` yerine `YYYY-AA-GG` dizgesi alır. Python `date(900, 1, 2)` ⇒ `"0900-01-02"`.
//
// Taşınmayan Python testleri (gerekçeli):
// - `test_kunyeler_dosyasi_python_ciktisiyla_eslesir`: Python adaptörlerinin künye kurucularını çalıştırır; TS adaptörleri henüz yok ve dosya Python'dan üretilir.
//   (`kunyedenUri(sonuc) === sonuc.tr_uri` denetimi `gateway/test/tr-uri.test.ts`'tedir.) Burada yalnız dosyanın yapısı ve içindeki adreslerin dilbilgisine uyduğu sınanır.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import * as trUri from "../../src/tr-uri";
import * as truri from "../../src/kaynak/truri";
import { aymUri, kanunUri, kararUri, rgUri, slug } from "../../src/kaynak/truri";
import { DEPO_KOKU } from "./yardimci";

const BELGE = readFileSync(join(DEPO_KOKU, "contract", "tr-uri.md"), "utf-8");
const ORNEKLER = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "tr-uri", "ornekler.json"), "utf-8")) as {
  slug: { girdi: string; slug: string }[];
  kanun: { no: string; madde: string | null; uri: string | null; hata?: boolean }[];
  rg: { tarih: string; mukerrer: number | null; sira: number; bolum?: number | null; ek?: number | null; uri: string | null; hata?: boolean }[];
  karar: { tur: string; birim: string | null; esas_no: string | null; karar_no: string | null; uri: string | null }[];
  aym: { tip: string; no: string | null; uri: string | null }[];
  gecerli_uriler: { uri: string }[];
  gecersiz_uriler: { uri: string; neden: string }[];
  gecerli_asama2: { uri: string; tur: string }[];
  gecersiz_asama2: { uri: string; neden: string }[];
};
const KUNYELER = (
  JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "fixtures", "tr-uri", "kunyeler.json"), "utf-8")) as {
    satirlar: { aciklama: string; adaptor: string; sonuc: { tip: string; tr_uri: string | null } }[];
  }
).satirlar;

// Belgenin "Biçimsel dilbilgisi" bölümünün kanonik karşılığı (`tr-uri.ts`'ten BAĞIMSIZ): üretilen her adres buna uymalıdır.
const SAYI = "[0-9]+";
const YIL = "[0-9]{4}";
const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";
const NUMARA = `${YIL}-${SAYI}`;
const MADDE = `(?:(?:ek|gecici|muvakkat|mukerrer|ek-gecici)-)?m${SAYI}(?:-[a-z]+)?`;
/** `/b<k>`: 2 ya da büyük, başında sıfır yok. */
const BOLUM = "(?:/b(?:[2-9]|[1-9][0-9]+))?";
const KANONIK = new RegExp(
  `^(?:${[
    `tr://kanun/${SAYI}(?:/${MADDE})?`,
    `tr://rg/${YIL}-[0-9]{2}-[0-9]{2}(?:/M${SAYI})?/${SAYI}${BOLUM}`,
    `tr://(?:yargitay|danistay|yerel|istinaf)/${SLUG}/${NUMARA}/${NUMARA}`,
    `tr://aym/(?:norm|bireysel)/${NUMARA}`,
  ].join("|")})$`,
);
const KANUN = new RegExp(`^kanun/${SAYI}(?:/${MADDE}(?:/f${SAYI}(?:/b-${SLUG})?)?)?$`);
const RG = new RegExp(`^rg/(${YIL})-([0-9]{2})-([0-9]{2})(?:/M(${SAYI}))?/${SAYI}(?:/ek[1-9][0-9]{0,2})?${BOLUM}$`);
const KARAR = new RegExp(`^(?:yargitay|danistay|yerel|istinaf)/${SLUG}/${NUMARA}/${NUMARA}$`);
const AYM = new RegExp(`^aym/(?:norm|bireysel)/${NUMARA}$`);

function gun(y: number, a: number, g: number): boolean {
  const d = new Date(Date.UTC(2000, a - 1, g));
  d.setUTCFullYear(y);
  return y >= 1 && d.getUTCFullYear() === y && d.getUTCMonth() === a - 1 && d.getUTCDate() === g;
}

/** `uri`, belgenin Aşama 1 dilbilgisine uyan kanonik bir adres mi? (Python `asama1_gecerli_mi`.) */
function asama1GecerliMi(uri: unknown): boolean {
  if (typeof uri !== "string" || !uri.startsWith("tr://")) return false;
  const govde = uri.slice("tr://".length);
  if (KANUN.test(govde) || KARAR.test(govde) || AYM.test(govde)) return true;
  const e = RG.exec(govde);
  if (e === null) return false;
  if (e[4] !== undefined && Number(e[4]) < 1) return false;
  return gun(Number(e[1]), Number(e[2]), Number(e[3]));
}

// --- belge tabloları ------------------------------------------------------------------------------------------------

function tablo(baslik: string): string[][] {
  const satirlar = BELGE.split(/\r?\n/).map((s) => s.trim());
  const i = satirlar.indexOf(baslik);
  expect(i, `belgede tablo yok: ${baslik}`).toBeGreaterThanOrEqual(0);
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

function belgeOrnekAdresleri(): string[] {
  const blok = BELGE.slice(BELGE.indexOf("### Örnekler")).split("```")[1] ?? "";
  return blok
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith("tr://"));
}

// --- yeniden dışa aktarım -------------------------------------------------------------------------------------------

test("truri.ts üreticileri tr-uri.ts'tekilerin AYNI işlevleridir (ikinci gerçekleme yok)", () => {
  expect(truri.slug).toBe(trUri.slug);
  expect(truri.kararUri).toBe(trUri.kararUri);
  expect(truri.kanunUri).toBe(trUri.kanunUri);
  expect(truri.rgUri).toBe(trUri.rgUri);
  expect(truri.aymUri).toBe(trUri.aymUri);
  expect(truri.mevzuatUri).toBe(trUri.mevzuatUri);
  expect(truri.mulgaTuruMu).toBe(trUri.mulgaTuruMu);
  expect(Object.keys(truri).sort()).toEqual(["aymUri", "kanunUri", "kararUri", "mevzuatUri", "mulgaTuruMu", "rgUri", "slug"]); // Python `truri.py` genel yüzü (`mevzuatUri("mulga", …)` = `mulga_uri`)
});

// --- slug -----------------------------------------------------------------------------------------------------------

describe("slug", () => {
  test("test_slug_kapatilan_ve_turkce", () => {
    expect(slug("(Kapatılan)15. Ceza Dairesi")).toBe("15-ceza-dairesi");
    expect(slug("(Kapatılan) 11. Hukuk Dairesi")).toBe("11-hukuk-dairesi");
    expect(slug("İSTANBUL ışığı ÇÖĞÜŞ")).toBe("istanbul-isigi-cogus");
    expect(slug("Hâkimler ve Savcılar Kurulu")).toBe("hakimler-ve-savcilar-kurulu");
    expect(slug("Îdare Mahkemesi 2. Dairesi")).toBe("idare-mahkemesi-2-dairesi");
    expect(slug("Mahkûmiyet Dairesi")).toBe("mahkumiyet-dairesi");
  });

  test("test_slug_yalniz_bastaki_kapatilan_atilir", () => {
    expect(slug("9. Hukuk Dairesi (Kapatılan)")).toBe("9-hukuk-dairesi-kapatilan");
    expect(slug("(Kapatılan)(Kapatılan) 9. Daire")).toBe("kapatilan-9-daire");
  });

  test("test_slug_bos_kalirsa_bos_doner", () => {
    expect(slug("")).toBe("");
    expect(slug("  --  ")).toBe("");
    expect(slug("(Kapatılan)")).toBe("");
    expect(slug("é€")).toBe(""); // tablo dışı ASCII dışı karakterler katlanmaz, ayırıcı sayılır
  });

  test("test_slug_ayiricilar_tek_tire_olur_ve_kenarlar_atilir", () => {
    expect(slug("  Ankara   BAM / 4. Hukuk  Dairesi  ")).toBe("ankara-bam-4-hukuk-dairesi");
    expect(slug("a--b__c")).toBe("a-b-c");
    expect(slug("---x---")).toBe("x");
  });

  test("test_slug_birlesik_nokta_atilir", () => {
    expect(slug("i\u0307zmir")).toBe("izmir"); // `i` + U+0307 (birçok kütüphanenin İ küçültmesi)
    expect(slug("I\u0307ZMIR")).toBe("izmir");
  });

  test("test_slug_nfc_normallestirir", () => {
    expect(slug("S\u0327anlıurfa")).toBe("sanliurfa"); // S + birleşik çengel
    expect(slug("g\u0306ece")).toBe("gece"); // g + birleşik kısa işareti (ğ)
    expect(slug("a\u0302")).toBe("a"); // a + birleşik şapka (â)
    expect(slug("Ha\u0302kimler")).toBe("hakimler");
    expect(slug("u\u0308")).toBe("u"); // u + birleşik iki nokta (ü)
  });

  test("test_slug_belgedeki_katlama_tablosunun_her_harfi", () => {
    const satirlar = tablo("| Girdi | Çıktı |");
    expect(satirlar.length).toBeGreaterThanOrEqual(9);
    for (const [girdiHucresi, ciktiHucresi] of satirlar) {
      const cikti = tirnaksiz(ciktiHucresi!);
      const harfler = [...girdiHucresi!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
      expect(harfler.length).toBeGreaterThan(0);
      for (const harf of harfler) expect(slug(harf), `${harf} -> ${slug(harf)}, beklenen ${cikti}`).toBe(cikti);
    }
  });

  test("test_slug_belgedeki_her_ornek_satiri", () => {
    const satirlar = tablo("| Girdi | Slug |");
    expect(satirlar.length).toBeGreaterThanOrEqual(12);
    for (const [girdiHucresi, slugHucresi] of satirlar) {
      expect(slug(tirnaksiz(girdiHucresi!)), girdiHucresi).toBe(tirnaksiz(slugHucresi!));
    }
  });
});

// --- kararUri ---------------------------------------------------------------------------------------------------------

describe("kararUri", () => {
  test("test_karar_uri_yargitay", () => {
    expect(kararUri("yargitay", "9. Hukuk Dairesi", "2026/6327", "2026/10989")).toBe("tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989");
    // "(Kapatılan)" öneki ve harf biçimi adresi değiştirmez
    expect(kararUri("yargitay", "(Kapatılan) 11. Hukuk Dairesi", "2020/1", "2021/2")).toBe("tr://yargitay/11-hukuk-dairesi/2020-1/2021-2");
    expect(kararUri("yargitay", "Hukuk Genel Kurulu", "2019/3", "2020/4")).toBe("tr://yargitay/hukuk-genel-kurulu/2019-3/2020-4");
    expect(kararUri("danistay", "10. Daire", "2024/1500", "2025/300")).toBe("tr://danistay/10-daire/2024-1500/2025-300");
  });

  test("test_karar_uri_belgedeki_ornekler", () => {
    const uretilen: [string | null, string][] = [
      [kararUri("yargitay", "9. Hukuk Dairesi", "2026/6327", "2026/10989"), "tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989"],
      [kararUri("danistay", "10. Daire", "2024/1500", "2025/300"), "tr://danistay/10-daire/2024-1500/2025-300"],
      [kararUri("yerel", "İstanbul 23. Asliye Ticaret Mahkemesi", "2024/512", "2025/880"), "tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-512/2025-880"],
      [
        kararUri("istinaf", "İstanbul Bölge Adliye Mahkemesi 3. Hukuk Dairesi", "2025/100", "2025/200"),
        "tr://istinaf/istanbul-bolge-adliye-mahkemesi-3-hukuk-dairesi/2025-100/2025-200",
      ],
      [aymUri("bireysel", "2019/12345"), "tr://aym/bireysel/2019-12345"],
      [aymUri("norm", "2020/45"), "tr://aym/norm/2020-45"],
      [kanunUri("6698"), "tr://kanun/6698"],
      [kanunUri("6698", "5"), "tr://kanun/6698/m5"],
      [kanunUri("5237", "53/A"), "tr://kanun/5237/m53-a"],
      [rgUri("2023-05-08", 1, 1), "tr://rg/2023-05-08/M1/1"],
      [rgUri("2026-12-18", null, 0), "tr://rg/2026-12-18/0"],
    ];
    for (const [sonuc, beklenen] of uretilen) {
      expect(sonuc).toBe(beklenen);
      expect(BELGE, `${beklenen} belgedeki örneklerde yok`).toContain(beklenen);
      expect(KANONIK.test(sonuc!), sonuc!).toBe(true);
    }
  });

  test.each([
    ["ictihat", "9. Hukuk Dairesi", "2026/6327", "2026/10989"], // bilinmeyen tür
    ["", "9. Hukuk Dairesi", "2026/6327", "2026/10989"],
    ["YARGITAY", "9. Hukuk Dairesi", "2026/6327", "2026/10989"], // tür anahtar sözcüğü küçük harftir (dilbilgisi)
    ["Danıştay", "10. Daire", "2024/1500", "2025/300"],
    ["yargitay", "", "2026/6327", "2026/10989"], // boş slug
    ["yargitay", "(Kapatılan)", "2026/6327", "2026/10989"],
    ["yargitay", "???", "2026/6327", "2026/10989"],
    ["yargitay", "9. Hukuk Dairesi", "", "2026/10989"],
    ["yargitay", "9. Hukuk Dairesi", "6327", "2026/10989"], // yıl yok
    ["yargitay", "9. Hukuk Dairesi", "26/6327", "2026/10989"], // yıl dört hane değil
    ["yargitay", "9. Hukuk Dairesi", "2026/", "2026/10989"],
    ["yargitay", "9. Hukuk Dairesi", "2026/abc", "2026/10989"],
    ["yargitay", "9. Hukuk Dairesi", "2026/6327", "2026-10989"],
    ["yargitay", "9. Hukuk Dairesi", "2026/6327", ""],
    ["yargitay", "9. Hukuk Dairesi", "2026/6327/1", "2026/10989"],
    ["yargitay", "9. Hukuk Dairesi", "٢٠٢٦/٦٣٢٧", "2026/10989"], // Unicode rakam sayı değildir
  ])("test_karar_uri_uretilemezse_none %j %j %j %j", (tur, birim, esas, karar) => {
    expect(kararUri(tur, birim, esas, karar)).toBeNull();
  });

  test("test_karar_uri_numaralar_oldugu_gibi_korunur", () => {
    expect(kararUri("yerel", "Ankara 1. Asliye Hukuk Mahkemesi", " 2024 / 0012 ", "2025/007")).toBe("tr://yerel/ankara-1-asliye-hukuk-mahkemesi/2024-0012/2025-007");
  });
});

// --- kanunUri -------------------------------------------------------------------------------------------------------

describe("kanunUri", () => {
  test("test_kanun_uri_madde_duzeyleri", () => {
    expect(kanunUri("6698")).toBe("tr://kanun/6698");
    expect(kanunUri("6698", null)).toBe("tr://kanun/6698");
    expect(kanunUri("6698", "")).toBe("tr://kanun/6698");
    expect(kanunUri("6698", "5")).toBe("tr://kanun/6698/m5");
    expect(kanunUri("5237", "53/A")).toBe("tr://kanun/5237/m53-a");
    expect(kanunUri("5237", " 53 / a ")).toBe("tr://kanun/5237/m53-a");
    expect(kanunUri("5237", "53/Ç")).toBe("tr://kanun/5237/m53-c"); // harf slug kuralıyla katlanır
    expect(kanunUri("5237", "53/AA")).toBe("tr://kanun/5237/m53-aa"); // dilbilgisi `1*harf` kabul eder
    expect(kanunUri("5237", "53/A")!.replace("tr://", "")).not.toContain("//"); // adres madde numarasından `/` almaz
  });

  test("test_kanun_uri_onekli_madde", () => {
    expect(["ek 4", "geçici 3", "muvakkat 1", "mükerrer 20/B", "ek geçici 1"].map((madde) => kanunUri("193", madde))).toEqual([
      "tr://kanun/193/ek-m4",
      "tr://kanun/193/gecici-m3",
      "tr://kanun/193/muvakkat-m1",
      "tr://kanun/193/mukerrer-m20-b",
      "tr://kanun/193/ek-gecici-m1",
    ]);
  });

  test.each(["Ek Madde 1", "Geçici Madde 3", "5 mükerrer", "Mükerrer 5", "gecici 3", "geçici ek 3", "geçici 3/2", "5/A/2", "53-a", "A", "5.", "5/1", "5/é", "madde"])(
    "test_kanun_uri_tanimsiz_madde_kanun_duzeyine_iner %j",
    (madde) => {
      // contract/tr-uri.md "Tanımsız noktalar": üretici null değil, kanun düzeyine iner
      expect(kanunUri("5237", madde)).toBe("tr://kanun/5237");
    },
  );

  test.each(["", "abc", "6698/1", " ", "٦٦٩٨"])("test_kanun_uri_gecersiz_no_value_error (TS: null) %j", (no) => {
    expect(kanunUri(no)).toBeNull();
  });

  test("normalleşmiş kanun numarası 9 haneyi aşarsa null (Python kanun_uri bu sınırı çağırana bırakır)", () => {
    expect(kanunUri("1".repeat(9))).toBe(`tr://kanun/${"1".repeat(9)}`);
    expect(kanunUri("1".repeat(10))).toBeNull();
    expect(kanunUri("0" + "1".repeat(9))).toBe(`tr://kanun/0${"1".repeat(9)}`); // numara olduğu gibi yazılır; normalleştirme çağırana aittir
  });
});

// --- rgUri ----------------------------------------------------------------------------------------------------------

describe("rgUri", () => {
  test("test_rg_uri_mukerrer", () => {
    expect(rgUri("2023-05-08", 1, 1)).toBe("tr://rg/2023-05-08/M1/1");
    expect(rgUri("2023-05-08", 2, 17)).toBe("tr://rg/2023-05-08/M2/17");
    expect(rgUri("2026-12-18", null, 0)).toBe("tr://rg/2026-12-18/0"); // PDF kalemi: sıra 0
    expect(rgUri("2026-01-02", null, 3)).toBe("tr://rg/2026-01-02/3"); // ay ve gün iki haneli
    expect(rgUri("0900-01-02", null, 3)).toBe("tr://rg/0900-01-02/3"); // yıl dört haneli
  });

  test.each([
    [0, 1],
    [-1, 1],
    [1, -1],
    [null, -5],
  ])("test_rg_uri_gecersiz_deger_value_error (TS: null) mükerrer=%s sıra=%s", (mukerrer, sira) => {
    expect(rgUri("2023-05-08", mukerrer, sira)).toBeNull();
  });

  test("tarih dizgesi takvimde var olan gün olmalı (Python `date` tipi bunu zaten sağlar)", () => {
    for (const t of ["2023-02-30", "2023-5-8", "", "0000-01-01", "2023-05-08T00:00:00Z"]) expect(rgUri(t, null, 1), t).toBeNull();
  });
});

// --- aymUri ---------------------------------------------------------------------------------------------------------

describe("aymUri", () => {
  test("test_aym_uri", () => {
    expect(aymUri("bireysel", "2019/12345")).toBe("tr://aym/bireysel/2019-12345");
    expect(aymUri("norm", "2020/45")).toBe("tr://aym/norm/2020-45");
  });

  test.each([
    ["diger", "2019/1"],
    ["", "2019/1"],
    ["NORM", "2020/45"],
    ["norm", ""],
    ["norm", "45"],
    ["norm", "20/45"],
    ["norm", "2020/x"],
  ])("test_aym_uri_uretilemezse_none %j %j", (tip, no) => {
    expect(aymUri(tip, no)).toBeNull();
  });
});

// --- test_truri_ortak.py: iki dilde ortak örnekler -------------------------------------------------------------------

describe("ortak örnekler (contract/fixtures/tr-uri/ornekler.json)", () => {
  test("test_ornek_dosyasi_beklenen_bolumleri_icerir", () => {
    expect(Object.keys(ORNEKLER).sort()).toEqual(["aciklama", "slug", "kanun", "rg", "karar", "aym", "gecerli_uriler", "gecersiz_uriler", "gecerli_asama2", "gecersiz_asama2"].sort());
    expect(ORNEKLER.slug.length).toBeGreaterThanOrEqual(60);
    expect(ORNEKLER.kanun.length).toBeGreaterThanOrEqual(25);
    expect(ORNEKLER.rg.length).toBeGreaterThanOrEqual(8);
    expect(ORNEKLER.karar.length).toBeGreaterThanOrEqual(30);
    expect(ORNEKLER.gecerli_uriler.length).toBeGreaterThanOrEqual(18);
    expect(ORNEKLER.gecersiz_uriler.length).toBeGreaterThanOrEqual(60);
  });

  test("test_ortak_ornekler_belgedeki_slug_ve_katlama_tablolarini_kapsar", () => {
    const ortak = new Map(ORNEKLER.slug.map((o) => [o.girdi, o.slug]));
    for (const [girdi, beklenen] of tablo("| Girdi | Slug |")) expect(ortak.get(girdi!.replace(/^`|`$/g, "")), girdi).toBe(beklenen!.replace(/^`|`$/g, ""));
    const katlama = tablo("| Girdi | Çıktı |");
    expect(katlama.length).toBeGreaterThanOrEqual(9);
    for (const [girdiHucresi, ciktiHucresi] of katlama) {
      for (const m of girdiHucresi!.matchAll(/`([^`]+)`/g)) expect(ortak.get(m[1]!), m[1]).toBe(ciktiHucresi!.replace(/^`|`$/g, ""));
    }
  });

  test("test_belgedeki_ornek_adresler_ortak_ornekte_ve_dilbilgisine_uygun", () => {
    const gecerli = new Set(ORNEKLER.gecerli_uriler.map((o) => o.uri));
    const adresler = belgeOrnekAdresleri();
    expect(adresler.length).toBeGreaterThanOrEqual(12);
    for (const adres of adresler) {
      expect(gecerli.has(adres), adres).toBe(true);
      expect(asama1GecerliMi(adres), adres).toBe(true);
    }
  });

  test("test_slug_ortak_ornekler", () => {
    for (const o of ORNEKLER.slug) expect(slug(o.girdi), JSON.stringify(o.girdi)).toBe(o.slug);
  });

  test("test_karar_uri_ortak_ornekler", () => {
    for (const o of ORNEKLER.karar) expect(kararUri(o.tur, o.birim, o.esas_no, o.karar_no), JSON.stringify(o)).toBe(o.uri);
  });

  test("test_kanun_uri_ortak_ornekler (Python ValueError ⇔ TS null)", () => {
    for (const o of ORNEKLER.kanun) {
      if (o.hata) expect(o.uri).toBeNull();
      expect(kanunUri(o.no, o.madde), JSON.stringify(o)).toBe(o.uri);
    }
  });

  test("test_rg_uri_ortak_ornekler (Python ValueError ⇔ TS null)", () => {
    for (const o of ORNEKLER.rg) {
      if (o.hata) expect(o.uri).toBeNull();
      expect(rgUri(o.tarih, o.mukerrer, o.sira, o.bolum, o.ek), JSON.stringify(o)).toBe(o.uri);
    }
  });

  test("test_aym_uri_ortak_ornekler", () => {
    for (const o of ORNEKLER.aym) expect(aymUri(o.tip, o.no), JSON.stringify(o)).toBe(o.uri);
  });

  test("test_uretilen_her_adres_dilbilgisine_uyar", () => {
    const uretilen = [...ORNEKLER.kanun, ...ORNEKLER.rg, ...ORNEKLER.karar, ...ORNEKLER.aym].map((o) => o.uri).filter((u): u is string => u !== null);
    expect(uretilen.length).toBeGreaterThan(40);
    for (const uri of uretilen) expect(asama1GecerliMi(uri), uri).toBe(true);
  });

  test("test_gecerli_uriler_dilbilgisine_uyar", () => {
    for (const o of ORNEKLER.gecerli_uriler) expect(asama1GecerliMi(o.uri), o.uri).toBe(true);
  });

  test("test_gecersiz_uriler_dilbilgisine_uymaz", () => {
    for (const o of ORNEKLER.gecersiz_uriler) expect(asama1GecerliMi(o.uri), `${JSON.stringify(o.uri)}: ${o.neden}`).toBe(false);
  });

  test("test_asama2_adresleri_asama1_dilbilgisine_uymaz", () => {
    for (const o of [...ORNEKLER.gecerli_asama2, ...ORNEKLER.gecersiz_asama2]) {
      expect(o.uri.startsWith("tr://")).toBe(true);
      expect(asama1GecerliMi(o.uri), o.uri).toBe(false);
    }
    expect(new Set(ORNEKLER.gecerli_asama2.map((o) => o.tur))).toEqual(new Set(["khk", "cbk", "yonetmelik", "teblig", "mulga", "kurul"]));
  });
});

// --- test_kunyeler_ortak.py: dosya yapısı ---------------------------------------------------------------------------

describe("künyeler (contract/fixtures/tr-uri/kunyeler.json)", () => {
  test("test_kunyeler_hem_dolu_hem_null_tr_uri_satirlari_icerir", () => {
    expect(KUNYELER.length).toBeGreaterThanOrEqual(60);
    const dolu = KUNYELER.filter((s) => s.sonuc.tr_uri !== null);
    const bos = KUNYELER.filter((s) => s.sonuc.tr_uri === null);
    expect(dolu.length).toBeGreaterThanOrEqual(30);
    expect(bos.length).toBeGreaterThanOrEqual(20);
    expect(new Set(KUNYELER.map((s) => s.adaptor))).toEqual(new Set(["bedesten", "yargitay", "aym", "bedesten_mevzuat", "mevzuat_gov", "resmi_gazete"]));
    expect(new Set(KUNYELER.map((s) => s.sonuc.tip))).toEqual(new Set(["karar", "mevzuat", "rg"]));
  });

  test("dosyadaki her dolu tr_uri belgenin dilbilgisine uyar (bağımsız doğrulayıcı); Aşama 1 dışında künyeden yalnız mülga adresi üretilir", () => {
    const MULGA = /^tr:\/\/mulga\/[0-9]+$/; // belge "Mülga mevzuat (F5)"
    for (const s of KUNYELER) {
      if (s.sonuc.tr_uri !== null) expect(asama1GecerliMi(s.sonuc.tr_uri) || MULGA.test(s.sonuc.tr_uri), `${s.adaptor}: ${s.aciklama}`).toBe(true);
    }
    expect(KUNYELER.filter((s) => s.sonuc.tr_uri !== null && MULGA.test(s.sonuc.tr_uri)).length).toBeGreaterThanOrEqual(6);
  });
});
