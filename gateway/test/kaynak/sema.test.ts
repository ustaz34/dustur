// İşçi istek gövdesi doğrulayıcıları (Task 4): `src/kaynak/sema.ts` + `scripts/isci-sema.mjs` + `src/uretilen/isci-dogrulayici.mjs`.
//
// Python `adapters-tr/tests/test_sema.py` taşıması. Python'da `pattern` ECMA anlamına `ecma_kalibi` çevirisiyle getirilirdi; burada desenler zaten JS `RegExp`'i
// olduğundan ÇEVİRİ YOKTUR ve çeviriyi sınayan vakalar (`ecma_kalibi_*`, `ecma_bosluk_siniflari_sinif_ici_ve_dis_formlar`, `semalarda_cevrilmeyen_*`) taşınmadı:
// çevrilecek bir şey kalmadı. Davranış vakaları (satır sonu `$`'ı geçersiz kılar, `\S`/`\s` ECMA boşluk kümesi, tablo kapsamı, `Tarih`) aynı beklentilerle
// ÜRETİLMİŞ doğrulayıcılara karşı koşar. Ek olarak: üretilmiş dosyanın güncelliği, çalışma zamanında derlenen Ajv ile fark testi ve `format: date` takvim denetimi.

import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { afterAll, describe, expect, test } from "vitest";

import type { Env } from "../../src/env";
import "../../src/kaynak/adaptorler/index";
import { istemcileriKapat, kaynakCagirAyrintili, type CagirManifestleri } from "../../src/kaynak/cagir";
import { kanaryaGovdeleri } from "../../src/kaynak/kanarya-govdesi";
import { govdeDogrulayici, govdeGecerliMi, ortakSema, SemaHatasi, semaVarMi } from "../../src/kaynak/sema";
import { manifestler } from "../../src/manifestler";
import * as uretilen from "../../src/uretilen/isci-dogrulayici.mjs";
import { DEPO_KOKU } from "./yardimci";

const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BETIK = join(GATEWAY, "scripts", "isci-sema.mjs");
const URETILEN_MJS = join(GATEWAY, "src", "uretilen", "isci-dogrulayici.mjs");
const URETILEN_DTS = join(GATEWAY, "src", "uretilen", "isci-dogrulayici.d.mts");
const SEMA_DIZINI = join(DEPO_KOKU, "contract", "schemas");

type Json = any;
const sema = (ad: string): Json => JSON.parse(readFileSync(join(SEMA_DIZINI, ad), "utf-8"));
const isci = sema("isci.schema.json");
const oku = (yol: string): string => readFileSync(yol, "utf-8").replace(/\r\n/g, "\n");

// Alt süreç testleri (manifest-uretimi.test.ts ile aynı gerekçe): ağır makine yükünde süreç başlatma yavaşlar.
const ALT_SUREC_TEST_ZAMAN_ASIMI_MS = 300_000;
const ALT_SUREC_ZAMAN_ASIMI_MS = 50_000;
const calistir = (...argumanlar: string[]) =>
  spawnSync(process.execPath, [BETIK, ...argumanlar], { cwd: GATEWAY, encoding: "utf-8", timeout: ALT_SUREC_ZAMAN_ASIMI_MS });

const gecici: string[] = [];
afterAll(() => {
  for (const dizin of gecici) rmSync(dizin, { recursive: true, force: true });
});

// --- üretilmiş dosyanın güncelliği --------------------------------------------------------------------

describe("üretilmiş doğrulayıcı", { timeout: ALT_SUREC_TEST_ZAMAN_ASIMI_MS }, () => {
  test("uretilen_dogrulayici_guncel", () => {
    // 1) Betiğin kendi denetimi (CI ile aynı).
    const kontrol = calistir("--kontrol");
    expect(kontrol.stderr).toBe("");
    expect(kontrol.status).toBe(0);

    // 2) Bellekte (geçici dosyaya) yeniden üret ve izlenen dosyalarla karşılaştır: betik dışından da aynı sonuç.
    const dizin = mkdtempSync(join(tmpdir(), "isci-sema-"));
    gecici.push(dizin);
    const cikti = join(dizin, "yeni.mjs");
    const uretim = calistir("--cikti", cikti);
    expect(uretim.status).toBe(0);
    expect(oku(cikti)).toBe(oku(URETILEN_MJS));
    expect(oku(join(dizin, "yeni.d.mts"))).toBe(oku(URETILEN_DTS));
  });

  test("uretim_belirli_ve_eski_dosyayi_kontrolde_yakalar", () => {
    const dizin = mkdtempSync(join(tmpdir(), "isci-sema-"));
    gecici.push(dizin);
    const a = join(dizin, "a.mjs");
    const b = join(dizin, "b.mjs");
    expect(calistir("--cikti", a).status).toBe(0);
    expect(calistir("--cikti", b).status).toBe(0);
    expect(oku(a)).toBe(oku(b)); // iki üretim bayt bayt aynı

    // Eksik dosya ve bozulmuş içerik `--kontrol` ile 1 döner.
    expect(calistir("--kontrol", "--cikti", join(dizin, "yok.mjs")).status).toBe(1);
    writeFileSync(a, oku(a).replace("export const aym__ara", "export const aym__ara_eski"), "utf-8");
    const sonuc = calistir("--kontrol", "--cikti", a);
    expect(sonuc.status).toBe(1);
    expect(sonuc.stderr).toContain("güncel değil");
  });

  test("uretilen_kod_dinamik_kod_ve_cjs_require_icermez", () => {
    // Workers `eval` ve `new Function` yasaklar; ES modülünde `require` da yoktur. Üretilen dosya yalnız düz işlev ve `new RegExp` içermelidir.
    const kod = oku(URETILEN_MJS);
    expect(kod).not.toMatch(/\bnew\s+Function\b/);
    expect(kod).not.toMatch(/(?<![.\w])eval\s*\(/);
    expect(kod).not.toMatch(/\brequire\s*\(/);
    expect(kod).not.toMatch(/^\s*import\s/m);
    expect(kod).toContain("export const aym__ara = ");
  });

  test("betik_desteklenmeyen_bicimi_ve_eksik_semayi_reddeder", () => {
    const dizin = mkdtempSync(join(tmpdir(), "isci-sema-"));
    gecici.push(dizin);
    const kopya = join(dizin, "sema");
    const cikti = join(dizin, "c.mjs");
    // Şema dizini kopyası: biçim ekle.
    cpSync(SEMA_DIZINI, kopya, { recursive: true });
    const zarf = JSON.parse(readFileSync(join(kopya, "zarf.schema.json"), "utf-8"));
    zarf.$defs.Tarih.format = "email";
    writeFileSync(join(kopya, "zarf.schema.json"), JSON.stringify(zarf));
    const sonuc = calistir("--sema", kopya, "--cikti", cikti);
    expect(sonuc.status).toBe(1);
    expect(sonuc.stderr).toContain("desteklenmeyen 'format'");

    expect(calistir("--sema", join(dizin, "yok"), "--cikti", cikti).status).toBe(1);
    expect(calistir("--bilinmeyen").status).toBe(1);
  });
});

// --- dışa aktarımlar şemalarla birebir ------------------------------------------------------------

const islemCiftleri: Array<[string, string]> = Object.entries(isci.islemler as Record<string, Record<string, Json>>).flatMap(([kaynak, islemler]) =>
  Object.keys(islemler).map((islem): [string, string] => [kaynak, islem]),
);

describe("kapsam", () => {
  test("her_islem_icin_bir_dogrulayici_var_ve_fazlasi_yok", () => {
    const beklenen = islemCiftleri.map(([k, i]) => `${k}__${i}`).sort();
    expect(Object.keys(uretilen).sort()).toEqual(beklenen);
    for (const [kaynak, islem] of islemCiftleri) expect(semaVarMi(kaynak, islem)).toBe(true);
    expect(islemCiftleri.length).toBeGreaterThanOrEqual(16);
  });

  test("her_manifest_islemi_ve_kanarya_islemi_gövde_semasina_sahip", () => {
    // Python açılış denetimi `[sema_yok]`: manifestte olup şeması olmayan işlem canlıya çıkamaz.
    for (const [kimlik, m] of Object.entries(manifestler.kaynaklar)) {
      const genel = ortakSema(m);
      for (const islem of m.islemler) expect(semaVarMi(kimlik, islem, genel), `${kimlik}.${islem}`).toBe(true);
      expect(m.islemler, `${kimlik}: 'kanarya' ayrılmış bir işlem adıdır`).not.toContain("kanarya");
      expect(m.islemler, `${kimlik}: kanarya işlemi manifestte tanımlı olmalı`).toContain(m.kanarya.islem);
    }
  });

  test("her_manifestin_kanarya_govdesi_kendi_semasina_uyar", () => {
    // Kanarya gövdesi de şemadan geçer (cagir.ts); Python'da geçmezdi (manifest güvenilirdi). Uyuşmazlık canlı kanaryayı sessizce öldürürdü.
    for (const [kimlik, m] of Object.entries(manifestler.kaynaklar)) {
      for (const govde of kanaryaGovdeleri(m.kanarya.govde)) expect(govdeGecerliMi(kimlik, m.kanarya.islem, govde, ortakSema(m)), `${kimlik}.${m.kanarya.islem}`).toBe(true);
    }
  });

  test("sema_yoksa_SemaHatasi_ve_bilinmeyen_adlar_prototipe_dusmez", () => {
    expect(() => govdeDogrulayici("yok", "aym")).toThrow(SemaHatasi);
    expect(() => govdeGecerliMi("yok_kaynak", "ara", {})).toThrow(SemaHatasi);
    for (const [kaynak, islem] of [["constructor", "ara"], ["__proto__", "x"], ["aym", "__proto__"], ["aym", "constructor"], ["toString", ""], ["", ""]] as const) {
      expect(semaVarMi(kaynak, islem), `${kaynak}.${islem}`).toBe(false);
    }
    expect(govdeDogrulayici("getir", "aym")).toBe(govdeDogrulayici("getir", "aym")); // aynı işlev (önbellek gibi)
    expect(govdeDogrulayici("getir")).toBe(govdeDogrulayici("getir", "bedesten")); // `kaynak` varsayılanı `bedesten`
  });
});

// --- işlem gövdeleri: sondaki satır sonu --------------------------------------------------------------

const UUID = "00000000-0000-4000-8000-0000000000b1";
const TARIH = "2026-12-19";

/** (kaynak, işlem, alan) → [gövde kurucusu, geçerli değer]. Gövde, alan dışında şemayı sağlayan en küçük gövdedir. */
const DOLAR_ALANLARI: Record<string, [(x: string) => Record<string, unknown>, string]> = {
  "bedesten.ara.tarih_bas": [(x) => ({ turler: ["YARGITAYKARARI"], tarih_bas: x }), TARIH],
  "bedesten.ara.tarih_bit": [(x) => ({ turler: ["YARGITAYKARARI"], tarih_bit: x }), TARIH],
  "bedesten.getir.document_id": [(x) => ({ document_id: x }), "sentetik-yargitay-1"],
  "bedesten.mevzuat_ara.mevzuat_no": [(x) => ({ mevzuat_no: x }), "6698"],
  "bedesten.madde_agaci.mevzuat_id": [(x) => ({ mevzuat_id: x }), "104383"],
  "bedesten.madde_getir.madde_id": [(x) => ({ madde_id: x }), "sentetik-madde-1"],
  "bedesten.mevzuat_metni.mevzuat_id": [(x) => ({ mevzuat_id: x }), "104383"],
  "bedesten.gerekce_getir.gerekce_id": [(x) => ({ gerekce_id: x }), "sentetik-gerekce-1"],
  "yargitay.ara.tarih_min": [(x) => ({ metin: "kira", tarih_min: x }), TARIH],
  "yargitay.ara.tarih_max": [(x) => ({ metin: "kira", tarih_max: x }), TARIH],
  "yargitay.getir.uuid": [(x) => ({ uuid: x }), UUID],
  "aym.ara.basvuru_no": [(x) => ({ tip: "BireyselBasvuru", basvuru_no: x }), "2019/12345"],
  "aym.ara.esas_no": [(x) => ({ tip: "NormDenetimi", esas_no: x }), "2020-45"],
  "aym.ara.karar_no": [(x) => ({ tip: "NormDenetimi", karar_no: x }), "2021/7"],
  "aym.getir.uuid": [(x) => ({ tip: "BireyselBasvuru", uuid: x }), UUID],
  "resmi_gazete.fihrist.gun": [(x) => ({ gun: x }), "2026-12-18"], // kendi `(?![\s\S])` deseni
  "kvkk.ara.tarih_bas": [(x) => ({ tarih_bas: x }), TARIH],
  "kvkk.ara.tarih_bit": [(x) => ({ tarih_bit: x }), TARIH],
  "liste_belge.ara.tarih_bas": [(x) => ({ tarih_bas: x }), TARIH],
  "liste_belge.ara.tarih_bit": [(x) => ({ tarih_bit: x }), TARIH],
};

/** Şemada (doğrudan ya da `Tarih` `$ref`'i üzerinden) `$` ile biten desen taşıyan her `kaynak.işlem.alan`. */
function dolarKullananAlanlar(): string[] {
  const bulunan: string[] = [];
  for (const [kaynak, islemler] of Object.entries(isci.islemler as Record<string, Record<string, Json>>)) {
    for (const [islem, tanim] of Object.entries(islemler)) {
      for (const [alan, ozellik] of Object.entries((tanim.properties ?? {}) as Record<string, Json>)) {
        const desen: string = ozellik.pattern ?? "";
        if (desen.endsWith("$") || String(ozellik.$ref ?? "").endsWith("/Tarih")) bulunan.push(`${kaynak}.${islem}.${alan}`);
        // `(?![\s\S])` ile biten desen (girdi sonu) `$` değildir: tabloya girmez ama tabloda olabilir (resmi_gazete.fihrist.gun).
        else if (desen.endsWith("(?![\\s\\S])") && DOLAR_ALANLARI[`${kaynak}.${islem}.${alan}`] !== undefined) bulunan.push(`${kaynak}.${islem}.${alan}`);
      }
    }
  }
  return bulunan;
}

describe("satır sonu", () => {
  test("tablo_sondaki_dolarli_butun_alanlari_kapsar", () => {
    // Şemaya `$` ile biten yeni bir alan eklenirse bu tabloya da eklenmeli (aksi halde satır sonu açığı sessizce geri gelir).
    expect(Object.keys(DOLAR_ALANLARI).sort()).toEqual(dolarKullananAlanlar().sort());
  });

  test.each(Object.keys(DOLAR_ALANLARI).sort())("sondaki_satir_sonu_govdeyi_gecersiz_kilar %s", (anahtar) => {
    const [kaynak, islem, alan] = anahtar.split(".") as [string, string, string];
    const [kur, gecerli] = DOLAR_ALANLARI[anahtar]!;
    expect(govdeGecerliMi(kaynak, islem, kur(gecerli)), `${anahtar}: geçerli değer geçmeli`).toBe(true);
    for (const kotu of [`${gecerli}\n`, `${gecerli}\r\n`, `${gecerli}\n\n`]) {
      expect(govdeGecerliMi(kaynak, islem, kur(kotu)), `${anahtar} ${JSON.stringify(kotu)} (${alan})`).toBe(false);
    }
  });

  test("python_re_dolar_sondaki_satir_sonunu_gecirirdi_js_gecirmez_sorunun_kaniti", () => {
    // Python `re.search(r"^[0-9]{4}/[0-9]+$", "2026/1\n")` eşleşirdi (çeviri gerekirdi); JS `$` (m bayrağı yok) yalnız girdi sonunda eşleşir.
    expect(/^[0-9]{4}\/[0-9]+$/u.test("2026/1\n")).toBe(false);
    expect(govdeGecerliMi("aym", "ara", { tip: "NormDenetimi", esas_no: "2026/1\n" })).toBe(false);
    expect(govdeGecerliMi("aym", "ara", { tip: "NormDenetimi", esas_no: "2026/1" })).toBe(true);
  });

  test.each([
    ["resmi_gazete", "fihrist", { gun: "2026-12-18" }, { gun: "2026-12-18\n" }],
    [
      "resmi_gazete",
      "kalem_getir",
      { url: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm" },
      { url: "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm\n" },
    ],
    ["mevzuat_gov", "metin", { tur: 1, no: "9001", tertip: "5" }, { tur: 1, no: "9001\n", tertip: "5" }],
  ] as const)("zaten_girdi_sonu_kullanan_desenler_etkilenmez %s.%s", (kaynak, islem, gecerli, kotu) => {
    expect(govdeGecerliMi(kaynak, islem, gecerli)).toBe(true);
    expect(govdeGecerliMi(kaynak, islem, kotu)).toBe(false);
  });

  test("bicim_denetimi_de_korunur", () => {
    const d = govdeDogrulayici("getir", "aym");
    expect(d({ tip: "BireyselBasvuru", uuid: "güvensiz id" })).toBe(false); // yalnız satır sonu değil, biçim de denetlenir
    expect(d({ tip: "BireyselBasvuru", uuid: "x".repeat(65) })).toBe(false);
    expect(d({ tip: "BireyselBasvuru", uuid: "x".repeat(64) })).toBe(true);
  });
});

// --- `\s`/`\S`: ECMA-262 boşluk kümesi ---------------------------------------------------------------------

/** ECMA-262 `\s` = WhiteSpace (TAB, VT, FF, SP, NBSP, ZWNBSP, Unicode `Zs`) + LineTerminator (LF, CR, LS, PS); BAĞIMSIZ kural. */
const ECMA_BOSLUK = /^[\t\n\v\f\r\ufeff\u2028\u2029\p{Zs}]$/u;

describe("ecma boşluk", () => {
  test("ecma_bosluk_kumesi_butun_unicode_uzerinde_ecma_ile_ayni", () => {
    // `aym.ara.sorgu` deseni `\S`: tek karakterli sorgu geçerlidir ⇔ karakter ECMA boşluğu DEĞİLdir. Bütün kod noktaları (yalnız sürrogatlar dahil).
    const dogrulayici = govdeDogrulayici("ara", "aym");
    const farklar: number[] = [];
    for (let n = 0; n <= 0x10ffff; n++) {
      const c = String.fromCodePoint(n);
      if (dogrulayici({ tip: "BireyselBasvuru", sorgu: c }) === ECMA_BOSLUK.test(c)) farklar.push(n);
    }
    expect(farklar).toEqual([]);
  });

  test("python_ile_ecma_boslugunun_bilinen_farklari", () => {
    // Python `\s`: U+001C–U+001F ve U+0085 boşluk, U+FEFF değil. ECMA: tersi. Kapı (JS) kararı geçerlidir.
    const d = (sorgu: string) => govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu });
    for (const c of ["\x1c", "\x1d", "\x1e", "\x1f", "\x85"]) expect(d(c), JSON.stringify(c)).toBe(true);
    expect(d("\ufeff")).toBe(false);
  });

  test("govde_dogrulayicisi_u0085_gecerli_ufeff_gecersiz_sorgu_sayar", () => {
    const d = (sorgu: string) => govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu });
    expect(d("\u0085")).toBe(true);
    expect(d("\x1c")).toBe(true);
    expect(d("\ufeff")).toBe(false);
    expect(d(" \u00a0\ufeff\t\n")).toBe(false);
    expect(d("\ufeffa")).toBe(true);
  });

  test("mevzuat_gov_ifade_deseni_ecma_boslugu_ile", () => {
    const d = (ifade: string) => govdeGecerliMi("mevzuat_gov", "ara", { ifade, tur: 1 });
    expect(d("a\u0085b")).toBe(true);
    expect(d("\u0085\u0085")).toBe(true);
    expect(d("\ufeffa")).toBe(false);
    expect(d("a\ufeff")).toBe(false); // uçlar ECMA boşluğu
  });
});

// --- `format: date` ------------------------------------------------------------------------------------

describe("tarih", () => {
  const tarih = (gun: string) => govdeGecerliMi("bedesten", "ara", { turler: ["YARGITAYKARARI"], tarih_bas: gun });

  test.each(["2025-01-31", "2024-02-29", "2000-02-29", "2026-12-31", "1000-01-01", "9999-12-31", "2026-04-30"])("takvimde_olan_gun_gecer %s", (gun) => {
    expect(tarih(gun)).toBe(true);
  });

  test.each(["2026-02-30", "2025-02-29", "1900-02-29", "2026-04-31", "2026-06-31", "2026-09-31", "2026-11-31", "2026-13-01", "2026-00-10", "2026-01-00", "0999-01-01", "0000-01-01", "2026-1-5", "20260105", "2026-01-05T00:00:00", ""])(
    "takvimde_olmayan_ya_da_biçimsiz_gun_gecmez %s",
    (gun) => {
      expect(tarih(gun)).toBe(false);
    },
  );

  test("tarih_metin_olmalı", () => {
    for (const deger of [20260105, null, true, [], {}, ["2026-01-05"]]) {
      expect(govdeGecerliMi("bedesten", "ara", { turler: ["YARGITAYKARARI"], tarih_bas: deger }), JSON.stringify(deger)).toBe(false);
    }
  });
});

// --- gövde yapısı ----------------------------------------------------------------------------------------

describe("gövde yapısı", () => {
  test("nesne_olmayan_ve_sema_disi_govdeler_gecmez", () => {
    for (const govde of [null, undefined, [], [1, 2], "metin", 5, true, 5n]) expect(govdeGecerliMi("aym", "ara", govde), String(govde)).toBe(false);
    for (const govde of [
      {}, // zorunlu `tip` yok
      { tip: "BilinmeyenTip", sorgu: "kira" },
      { tip: "BireyselBasvuru", sorgu: 5 },
      { tip: "BireyselBasvuru", sorgu: "kira", fazladan: 1 },
      { tip: "BireyselBasvuru", boyut: "5" },
      { tip: "BireyselBasvuru", boyut: 1.5 },
      { tip: "BireyselBasvuru", boyut: Number.NaN },
      { tip: "BireyselBasvuru", boyut: Number.POSITIVE_INFINITY },
      { tip: "BireyselBasvuru", sayfa: 0 },
      { tip: ["BireyselBasvuru"] },
    ]) {
      expect(govdeGecerliMi("aym", "ara", govde), JSON.stringify(govde)).toBe(false);
    }
    expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu: "kira", boyut: 1 })).toBe(true);
  });

  test("tamsayi_1_0_gecer_ve_uzunluk_kod_noktasi_sayar", () => {
    // JS'te `1.0 === 1`: Python `jsonschema` da 1.0'ı tamsayı sayar (Draft 2020-12).
    expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", boyut: 1.0 })).toBe(true);
    // `maxLength` kod noktası sayar (UTF-16 birimi değil): 64 adet U+1F600 `uuid` desenine uymaz ama uzunluk sınırı pozitif örnektir.
    // ASCII dışı karakter desenle zaten reddedilir; uzunluk davranışını `mevzuat_gov.ara.ifade` (maxLength yok) yerine desenle sınarız:
    expect(govdeGecerliMi("aym", "getir", { tip: "BireyselBasvuru", uuid: "😀".repeat(64) })).toBe(false);
  });

  test("proto_anahtari_fazladan_alan_olarak_reddedilir", () => {
    const govde = JSON.parse('{"tip":"BireyselBasvuru","__proto__":{"x":1}}');
    expect(govdeGecerliMi("aym", "ara", govde)).toBe(false);
  });

  test("asiri_ic_ice_govde_istisna_firlatmaz", () => {
    let derin: unknown = "x";
    for (let i = 0; i < 200_000; i++) derin = [derin];
    expect(govdeGecerliMi("aym", "ara", { tip: "BireyselBasvuru", sorgu: derin })).toBe(false);
  });
});

// --- canlı okunan üç kurum (Tur 13) -----------------------------------------------------------------------

describe("yeni_govde_semalari", () => {
  const TICARET = "https://ticaret.gov.tr/data/";
  const SPK = "https://spk.gov.tr/data/";
  const REKABET = `https://www.rekabet.gov.tr/Karar?kararId=${UUID}`;

  // Python testi aynı satırları taşır (`KURUM_GOVDELERI`).
  test.each<[string, string, unknown, boolean]>([
    ["reklam", "ara", {}, true],
    ["reklam", "ara", { sayfa: 1 }, false],
    ["spk", "ara", {}, true],
    ["spk", "ara", { yil: 2000, sayfa: 1 }, true],
    ["spk", "ara", { yil: 2100, sayfa: 50 }, true],
    ["spk", "ara", { yil: 1999 }, false],
    ["spk", "ara", { yil: 2101 }, false],
    ["spk", "ara", { yil: "2026" }, false],
    ["spk", "ara", { sayfa: 0 }, false],
    ["spk", "ara", { sayfa: 51 }, false],
    ["spk", "ara", { sorgu: "x" }, false],
    ["rekabet", "ara", {}, true],
    ["rekabet", "ara", { metin: "x", sayfa: 2000 }, true],
    ["rekabet", "ara", { baslik: "x".repeat(200) }, true],
    ["rekabet", "ara", { sayi: "26-32/939-397" }, true],
    ["rekabet", "ara", { sayfa: 0 }, false],
    ["rekabet", "ara", { sayfa: 2001 }, false],
    ["rekabet", "ara", { metin: "" }, false],
    ["rekabet", "ara", { metin: "x".repeat(201) }, false],
    ["rekabet", "ara", { baslik: "x".repeat(201) }, false],
    ["rekabet", "ara", { sayi: "x".repeat(201) }, false],
    ["rekabet", "ara", { metin: "x", sayi: "26-32/939-397" }, false],
    ["rekabet", "ara", { metin: "x", baslik: "x" }, false],
    ["rekabet", "ara", { baslik: "x", sayi: "x" }, false],
    ["rekabet", "ara", { metin: "x", baslik: "x", sayi: "x" }, false],
    ["rekabet", "ara", { metin: "x", yil: 2026 }, false],
    ["reklam", "getir", { adres: `${TICARET}sentetik/bulten%20374.pdf` }, true],
    ["reklam", "getir", { adres: `${TICARET}sentetik/bulten.pdf`, sayi: "374" }, true],
    ["reklam", "getir", { adres: `${TICARET}${"a".repeat(600 - TICARET.length)}` }, true],
    ["reklam", "getir", { adres: `${TICARET}${"a".repeat(601 - TICARET.length)}` }, false],
    ["reklam", "getir", { sayi: "374" }, false],
    ["reklam", "getir", { adres: TICARET }, false],
    ["reklam", "getir", { adres: `${TICARET}sentetik/bülten.pdf` }, false],
    ["reklam", "getir", { adres: `${TICARET}sentetik/bulten 374.pdf` }, false],
    ["reklam", "getir", { adres: `${TICARET}sentetik/bulten.pdf\n` }, false],
    ["reklam", "getir", { adres: "http://ticaret.gov.tr/data/a.pdf" }, false],
    ["reklam", "getir", { adres: "https://ticaret.gov.tr/baska/a.pdf" }, false],
    ["reklam", "getir", { adres: "https://ticaret.gov.tr.ornek.invalid/data/a.pdf" }, false],
    ["reklam", "getir", { adres: "https://ticaretxgov.tr/data/a.pdf" }, false],
    ["reklam", "getir", { adres: `${SPK}a.pdf` }, false],
    ["reklam", "getir", { adres: `${TICARET}a.pdf`, sayi: "" }, false],
    ["reklam", "getir", { adres: `${TICARET}a.pdf`, sayi: "x".repeat(41) }, false],
    ["reklam", "getir", { adres: `${TICARET}a.pdf`, kurum: "spk" }, false],
    // Nokta parçası `/data/` dışına çıkarırdı; dosya adının İÇİNDEKİ `..` gerçek bültenlerde vardır ve geçer.
    ["reklam", "getir", { adres: `${TICARET}../yonetim` }, false],
    ["reklam", "getir", { adres: `${TICARET}a/../../yonetim` }, false],
    ["reklam", "getir", { adres: `${TICARET}%2e%2e/yonetim` }, false],
    ["reklam", "getir", { adres: `${TICARET}.%2E/yonetim` }, false],
    ["reklam", "getir", { adres: `${TICARET}a/..` }, false],
    ["reklam", "getir", { adres: `${TICARET}a/..?x=1` }, false],
    ["reklam", "getir", { adres: `${TICARET}a%2f..%2f..%2fyonetim` }, false],
    ["reklam", "getir", { adres: `${TICARET}a%5C..%5Cyonetim` }, false],
    ["reklam", "getir", { adres: `${TICARET}..\\..\\yonetim` }, false],
    ["reklam", "getir", { adres: `${TICARET}a\\b.pdf` }, false],
    ["reklam", "getir", { adres: `${TICARET}./a.pdf` }, false],
    ["reklam", "getir", { adres: `${TICARET}sentetik/ornek..bulten.pdf` }, true],
    ["reklam", "getir", { adres: `${TICARET}sentetik/..ornek.pdf` }, true],
    ["reklam", "getir", { adres: `${TICARET}sentetik/ornek...pdf` }, true],
    ["reklam", "getir", { adres: `${TICARET}.../a.pdf` }, true],
    ["spk", "getir", { adres: `${SPK}../yonetim` }, false],
    ["spk", "getir", { adres: `${SPK}a/../../yonetim` }, false],
    ["spk", "getir", { adres: `${SPK}%2e%2e/yonetim` }, false],
    ["spk", "getir", { adres: `${SPK}.%2E/yonetim` }, false],
    ["spk", "getir", { adres: `${SPK}a/..` }, false],
    ["spk", "getir", { adres: `${SPK}a/..?x=1` }, false],
    ["spk", "getir", { adres: `${SPK}a%2f..%2f..%2fyonetim` }, false],
    ["spk", "getir", { adres: `${SPK}a%5C..%5Cyonetim` }, false],
    ["spk", "getir", { adres: `${SPK}..\\..\\yonetim` }, false],
    ["spk", "getir", { adres: `${SPK}a\\b.pdf` }, false],
    ["spk", "getir", { adres: `${SPK}./a.pdf` }, false],
    ["spk", "getir", { adres: `${SPK}sentetik/ornek..bulten.pdf` }, true],
    ["spk", "getir", { adres: `${SPK}sentetik/..ornek.pdf` }, true],
    ["spk", "getir", { adres: `${SPK}sentetik/ornek...pdf` }, true],
    ["spk", "getir", { adres: `${SPK}.../a.pdf` }, true],
    ["spk", "getir", { adres: `${SPK}sentetik/bulten.pdf`, sayi: "2026/92" }, true],
    ["spk", "getir", { adres: "https://ws.spk.gov.tr/data/a.pdf" }, false],
    ["spk", "getir", { adres: `${TICARET}a.pdf` }, false],
    ["spk", "getir", { adres: `${SPK}${"a".repeat(601 - SPK.length)}` }, false],
    ["rekabet", "getir", { adres: REKABET, sayi: "x".repeat(40) }, true],
    ["rekabet", "getir", { adres: REKABET.toLowerCase() }, false],
    ["rekabet", "getir", { adres: REKABET.replace(UUID, UUID.toUpperCase()) }, true],
    ["rekabet", "getir", { adres: `${REKABET}&x=1` }, false],
    ["rekabet", "getir", { adres: REKABET.slice(0, -1) }, false],
    ["rekabet", "getir", { adres: `${REKABET}\n` }, false],
    ["rekabet", "getir", { adres: "https://www.rekabet.gov.tr/Dosya/a.pdf" }, false],
  ])("%s.%s %j: %s", (kaynak, islem, govde, gecerli) => {
    expect(govdeGecerliMi(kaynak, islem, govde)).toBe(gecerli);
  });
});

// --- ortak şema ve Uyuşmazlık Mahkemesi (Tur 17) ------------------------------------------------------------

describe("ortak_govde_semasi", () => {
  const HSK = "https://www.hsk.gov.tr/Eklentiler/";

  // Python testi aynı satırları taşır (`ORTAK_GOVDELER`).
  test.each<[string, string, unknown, boolean]>([
    ["hsk", "ara", {}, true],
    ["hsk", "ara", { yil: 2000, sayfa: 1 }, true],
    ["hsk", "ara", { yil: 2100, sayfa: 2000 }, true],
    ["hsk", "ara", { yil: 1999 }, false],
    ["hsk", "ara", { yil: 2101 }, false],
    ["hsk", "ara", { sayfa: 0 }, false],
    ["hsk", "ara", { sayfa: 2001 }, false],
    ["hsk", "ara", { metin: "x".repeat(200), tarih_bas: "2026-01-01", tarih_bit: "2026-12-31" }, true],
    ["hsk", "ara", { metin: "" }, false],
    ["hsk", "ara", { metin: "x".repeat(201) }, false],
    ["hsk", "ara", { baslik: "x".repeat(201) }, false],
    ["hsk", "ara", { sayi: "x".repeat(201) }, false],
    ["hsk", "ara", { metin: "x", sayi: "2026/5" }, false],
    ["hsk", "ara", { metin: "x", baslik: "x" }, false],
    ["hsk", "ara", { baslik: "x", sayi: "x" }, false],
    ["hsk", "ara", { tarih_bas: "2026-02-30" }, false],
    ["hsk", "ara", { sorgu: "x" }, false],
    ["hsk", "getir", { adres: `${HSK}${"a".repeat(600 - HSK.length)}` }, true],
    ["hsk", "getir", { adres: `${HSK}${"a".repeat(601 - HSK.length)}` }, false],
    ["hsk", "getir", { adres: `${HSK}a.pdf`, sayi: "x".repeat(40) }, true],
    ["hsk", "getir", { adres: `${HSK}a.pdf`, sayi: "x".repeat(41) }, false],
    ["hsk", "getir", { adres: `${HSK}a.pdf`, sayi: "" }, false],
    ["hsk", "getir", { adres: `${HSK}a b.pdf` }, false],
    ["hsk", "getir", { adres: `${HSK}ş.pdf` }, false],
    ["hsk", "getir", { adres: `${HSK}a.pdf\n` }, false],
    ["hsk", "getir", { adres: "http://www.hsk.gov.tr/a.pdf" }, false],
    ["hsk", "getir", { adres: "https://" }, false],
    ["hsk", "getir", { sayi: "5" }, false],
    ["hsk", "getir", { adres: `${HSK}a.pdf`, kurum: "hsk" }, false],
    // Kendi şeması olan kaynak ortak şemaya düşmez.
    ["reklam", "ara", { sayfa: 1 }, false],
    ["reklam", "ara", { metin: "x" }, false],
    ["spk", "ara", { sayfa: 51 }, false],
    ["reklam", "getir", { adres: `${HSK}a.pdf` }, false],
    ["uyusmazlik", "ara", {}, true],
    ["uyusmazlik", "ara", { metin: "x".repeat(255) }, true],
    ["uyusmazlik", "ara", { metin: "x".repeat(256) }, false],
    ["uyusmazlik", "ara", { esas_no: "2026/12" }, true],
    ["uyusmazlik", "ara", { karar_no: "2026/12" }, true],
    ["uyusmazlik", "ara", { karar_no: "2026/12\n" }, false],
    ["uyusmazlik", "ara", { esas_no: "2026-12" }, false],
    ["uyusmazlik", "ara", { esas_no: "2026/12", karar_no: "2026/12" }, false],
    ["uyusmazlik", "ara", { metin: "x", esas_no: "2026/12" }, false],
    ["uyusmazlik", "ara", { sayfa: 1 }, false],
    ["uyusmazlik", "getir", { esas_no: "2026/12" }, true],
    ["uyusmazlik", "getir", {}, false],
    ["uyusmazlik", "getir", { karar_no: "2026/12" }, false],
  ])("%s.%s %j: %s", (kaynak, islem, govde, gecerli) => {
    expect(govdeGecerliMi(kaynak, islem, govde, true)).toBe(gecerli);
  });

  // Python testi aynı satırları taşır (`VERI_GOVDELERI`).
  test.each<[string, Record<string, unknown>, boolean]>([
    ["ara", {}, true],
    ["ara", { metin: "x".repeat(250), sayfa: 2000 }, true],
    ["ara", { sayfa: 1 }, true],
    ["ara", { kimlik: "ornek_veri:24" }, true],
    ["ara", { kimlik: "ornek_veri:62016CJ0123(01)" }, true],
    ["ara", { metin: "x", kimlik: "ornek_veri:24" }, false],
    ["ara", { sayfa: 1, kimlik: "ornek_veri:24" }, false],
    ["ara", { metin: "" }, false],
    ["ara", { metin: "x".repeat(251) }, false],
    ["ara", { sayfa: 0 }, false],
    ["ara", { sayfa: 2001 }, false],
    ["ara", { kimlik: "24" }, false],
    ["ara", { kimlik: "ornek_veri:" }, false],
    ["ara", { kimlik: "ornek_veri:24\n" }, false],
    ["ara", { kimlik: "ornek_veri:a b" }, false],
    ["ara", { kimlik: `ornek_veri:${"a".repeat(101)}` }, false],
    ["ara", { yil: 2026 }, false],
    ["ara", { baslik: "x" }, false],
    ["getir", { kimlik: "ornek_veri:24" }, true],
    ["getir", { kimlik: "ornek_veri:24", adres: `${HSK}${"a".repeat(600 - HSK.length)}` }, true],
    ["getir", { kimlik: "ornek_veri:24", adres: `${HSK}${"a".repeat(601 - HSK.length)}` }, false],
    ["getir", { kimlik: "ornek_veri:24", adres: "http://www.hsk.gov.tr/a.pdf" }, false],
    ["getir", { kimlik: "ornek_veri:24", adres: `${HSK}ş.pdf` }, false],
    ["getir", { adres: `${HSK}a.pdf` }, false],
    ["getir", { kimlik: "ornek_veri:24", metin: "x" }, false],
    ["getir", {}, false],
  ])("resmi_veri.%s %j: %s", (islem, govde, gecerli) => {
    // Kendi şeması olmayan veri kaynağı ortak şemayı kullanır.
    expect(govdeGecerliMi("ornek_veri", islem, govde, "resmi_veri")).toBe(gecerli);
  });

  test("veri kaynağının ortak şeması liste_belge'ninki değildir", () => {
    expect(govdeDogrulayici("ara", "ornek_veri", "resmi_veri")).toBe(govdeDogrulayici("ara", "resmi_veri"));
    expect(govdeDogrulayici("ara", "ornek_veri", true)).toBe(govdeDogrulayici("ara", "liste_belge"));
    expect(semaVarMi("ornek_veri", "ara")).toBe(false);
    for (const islem of ["fihrist", "__proto__", ""]) expect(semaVarMi("ornek_veri", islem, "resmi_veri"), islem).toBe(false);
  });

  test("ortak şema yalnız genel_adaptor taşıyan kaynağındır", () => {
    expect(semaVarMi("hsk", "ara")).toBe(false);
    expect(semaVarMi("hsk", "ara", true)).toBe(true);
    expect(() => govdeDogrulayici("ara", "hsk")).toThrow(SemaHatasi);
    expect(() => govdeGecerliMi("hsk", "ara", {}, false)).toThrow(SemaHatasi);
    expect(govdeDogrulayici("ara", "hsk", true)).toBe(govdeDogrulayici("ara", "liste_belge"));
    expect(govdeDogrulayici("ara", "reklam", true)).toBe(govdeDogrulayici("ara", "reklam"));
    // Ortak şemada olmayan işlem ve prototip adları yine yoktur.
    for (const islem of ["fihrist", "__proto__", "constructor", ""]) expect(semaVarMi("hsk", islem, true), islem).toBe(false);
  });

  test("kapı, ortak şemayı manifestin genel_adaptor alanına bakarak seçer", async () => {
    const kaynak = { ...manifestler.kaynaklar.hsk, durum: "aktif" };
    const cagir = (genel_adaptor: unknown, govde: Record<string, unknown>, veri: unknown = null) =>
      kaynakCagirAyrintili({ UA_ILETISIM: "ornek@ornek.test" } as unknown as Env, "hsk", "ara", govde, {
        fetchFn: (async () => new Response("<html></html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch,
        manifestler: { kaynaklar: { hsk: { ...kaynak, genel_adaptor, veri } } } as unknown as CagirManifestleri,
        gunluk: () => {},
      }).then((y) => (y.sonuc.tamam ? null : [y.sonuc.sebep, y.sonuc.ayrinti]));
    try {
      expect(await cagir(kaynak.genel_adaptor, {})).toEqual(["ayristirma_kaymasi", "liste_bos"]); // şemadan geçti, sayfa okundu
      expect(await cagir(kaynak.genel_adaptor, { sorgu: "x" })).toEqual(["ayristirma", "gecersiz_govde"]);
      expect(await cagir(null, {})).toEqual(["ayristirma", "sema_yok"]);
      // `veri` bloğu olan kaynağın gövdesini resmi_veri şeması denetler: `yil` onda yoktur.
      expect(await cagir(kaynak.genel_adaptor, { yil: 2026 }, { tur: "istatistik" })).toEqual(["ayristirma", "gecersiz_govde"]);
      expect(await cagir(kaynak.genel_adaptor, {}, { tur: "istatistik" })).toEqual(["ayristirma_kaymasi", "liste_bos"]);
    } finally {
      await istemcileriKapat();
    }
  });
});

// --- üretilmiş doğrulayıcı ↔ çalışma zamanında derlenen Ajv (fark testi) -----------------------------------

describe("fark testi", () => {
  /** Bağımsız `date` kontrolü (üretilen koddaki ile aynı kaynaktan değil): `Date` gidiş-dönüşü. */
  const takvimdeVar = (s: string): boolean => {
    const e = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(s);
    if (e === null) return false;
    const [y, m, d] = [Number(e[1]), Number(e[2]), Number(e[3])];
    const t = new Date(Date.UTC(2000, m - 1, d)); // yıl 0–99 sorunu için sabit artık yıl; artıklık aşağıda ayrıca
    const artik = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    if (m === 2 && d === 29) return artik;
    return y >= 1 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  };

  const ajv = new Ajv2020({ strict: false, strictNumbers: true, allErrors: true, unicodeRegExp: true, formats: { date: { type: "string", validate: takvimdeVar } } });
  for (const ad of ["zarf.schema.json", "kaynak-manifest.schema.json", "isci.schema.json"]) ajv.addSchema(sema(ad));

  const DEGERLER: unknown[] = [
    "", " ", "a", "x".repeat(64), "x".repeat(65), "kira", "2026-02-30", "2024-02-29", "2026-12-31", "2026/1", "2026/1\n", "2026-1", "2019/12345", UUID, "6698", "104383", "\n", "\u0085", "\ufeff",
    "NormDenetimi", "BireyselBasvuru", "YARGITAYKARARI", "https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm", "daireler", "mahkeme-turleri",
    0, 1, 2, -1, 1.5, 100, 101, Number.NaN, Number.POSITIVE_INFINITY, null, true, false, [], ["a"], ["YARGITAYKARARI"], ["", "a"], [1], {}, { a: 1 },
  ];
  const baslangiclar: Record<string, unknown>[] = [{}, { tip: "BireyselBasvuru" }, { turler: ["YARGITAYKARARI"] }, { tur: 1 }, { ifade: "x", tur: 1 }, { metin: "kira" }, { ad: "daireler" }];

  test("ayni_govdeler_icin_ayni_karar", () => {
    let karsilastirilan = 0;
    for (const [kaynak, islem] of islemCiftleri) {
      const runtime = ajv.compile({ $ref: `${isci.$id}#/islemler/${kaynak}/${islem}` });
      const properties = Object.keys(isci.islemler[kaynak][islem].properties ?? {});
      const adaylar: Record<string, unknown>[] = [...baslangiclar];
      for (const baslangic of baslangiclar) {
        for (const alan of [...properties, "fazladan"]) {
          for (const deger of DEGERLER) adaylar.push({ ...baslangic, [alan]: deger });
        }
      }
      // Her işlemin geçerli örnekleri (tablo + kanarya): kararın `true` tarafı da karşılaştırılsın.
      for (const [anahtar, [kur, gecerli]] of Object.entries(DOLAR_ALANLARI)) if (anahtar.startsWith(`${kaynak}.${islem}.`)) adaylar.push(kur(gecerli));
      const kanarya = (manifestler.kaynaklar as Record<string, any>)[kaynak]?.kanarya;
      if (kanarya?.islem === islem) adaylar.push(...kanaryaGovdeleri(kanarya.govde));
      for (const aday of adaylar) {
        expect(govdeGecerliMi(kaynak, islem, aday), `${kaynak}.${islem} ${JSON.stringify(aday)}`).toBe(runtime(aday) === true);
        karsilastirilan++;
      }
    }
    expect(karsilastirilan).toBeGreaterThan(5_000);
  });
});
