// Resmî Gazete adaptörü testleri (Task 10): `src/kaynak/adaptorler/resmi-gazete.ts`.
// Python karşılığı: `adapters-tr/tests/test_resmi_gazete.py` (vaka adları ve beklentiler aynen taşındı; Python test adı her grubun başlığında/adında geçer).
//
// Hiçbir test gerçek bir siteye gitmez (Cumhurbaşkanlığı WAF'ı geliştirici IP'sini bir kez engelledi; ölçüm raporu, 4. tur):
// - HTTP katmanı sahte `fetch` ile taklit edilir (`istemciYap("resmi_gazete", ...)`: gerçek manifest, sahte saat); global `fetch` her testte patlatılır;
// - "bugün" `saatKaynaginiAyarla` ile 2026-12-19 (İstanbul 09:00) sabitlenir (Python `monkeypatch.setattr(saat, "simdi_utc", ...)`);
// - fixture'lar `adapters-tr/tests/fixtures/rg/sentetik_*.htm` windows-1254 BAYT dosyalarıdır, doğrudan okunur (kopyalanmaz); PDF'ler bellekte kurulur.
//
// Taşınmayan / değişen Python vakaları (gerekçeli):
// - `datetime` gün değeri (`test_fihrist_gecersiz_gun_istek_atmadan_reddedilir[datetime(...)]`) ve `b"1"` bayt mükerrer: JSON gövdesinde bu tipler yok; metin olmayan her değer (sayı, liste) ile sınanır.
// - `mukerrer=1.0` (float): JSON'da `1.0 === 1` (Task 5 notu 3), taşınamaz.
// - `test_captcha_isareti_insan_dogrulamasi_ve_devre_acilir` İKİNCİ yarısı (devre açılınca sonraki istek ağa çıkmaz): devre kesici TS'te istemcide değil bekçi DO'sundadır
//   (`istemci.ts` başlığı). Burada `insan_dogrulamasi` + devreyi açacak `retryAfterSn` (≥ 120) sınanır; devre davranışı bekçi testlerindedir.
// - `test_adaptor_kayit_defterine_kaydolur...`, `test_modul_ikinci_kez_yuklenince...`, `test_modul_tek_basina_ice_aktarilir_dongu_yok`: Python modül içe aktarma/kayıt yan etkisi; TS'te
//   adaptör `kaydet` ÇAĞIRMAZ (kaydı `adaptorler/index.ts` yapar). Karşılığı: `kayit` grubundaki `kaydet`/`adaptorBul` sınaması.
// - `test_islem_govde_semalari_gecerli_json_schemadir` (`Draft202012Validator.check_schema`) ve imza (`inspect.signature`) denetimi: şemalar Ajv ile önceden derlenir; imza yerine şema `properties`/`required`
//   kümesi doğrudan sınanır.
// - `test_htm_kalem_asiri_buyuk_html_*` / `test_fihrist_asiri_buyuk_html_*`: Python `HTML_AZAMI_KARAKTER`'i monkeypatch ile küçültürdü; TS `htmlMetne(html, secenek)` test seam'i adaptörden geçirilmez,
//   bu yüzden gerçek sınırı (8 000 000 karakter) aşan sayfa kurulur.
// - `test_pdf_kalem_ham_bayt_istenir_metin_olarak_cozulmez` ve `test_baglanti_cikarimi_tavanla_sinirli_cagrilir` (monkeypatch): `vi.mock` ile sarılan gerçek işlevler casuslanır.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Env } from "../../../src/env";
import {
  DOSYA_KALIBI_METNI,
  FIHRIST_BAGLANTI_TAVANI,
  HOST,
  KAYNAK,
  MUKERRER_EN_COK,
  MUKERRER_UYARI_ONEKI,
  MUKERRER_UYARI_TAVANI,
  TABAN_URL,
  URL_KALIBI,
  URL_KALIBI_METNI,
  dosyaAdi,
  fihrist,
  fihristUrl,
  kalemGetir,
  resmiGazeteAdaptoru,
  urlDenetle,
  kalemHamdanMetin,
} from "../../../src/kaynak/adaptorler/resmi-gazete";
import { istemcileriKapat, kaynakCagirAyrintili, type CagirManifestleri } from "../../../src/kaynak/cagir";
import { AdaptorHatasi } from "../../../src/kaynak/hata";
import { GOVDE_RESIM_UYARISI } from "../../../src/govde-resim";
import { HTML_AZAMI_KARAKTER, htmlBaglantilariSinirliAyrintili } from "../../../src/kaynak/html";
import { GOVDE_AZAMI_BAYT } from "../../../src/kaynak/istemci";
import { adaptorBul, adaptorSil, kaydet } from "../../../src/kaynak/kayit";
import { baytlariCoz } from "../../../src/kaynak/kodlama";
import { AYRINTI_AZAMI_KARAKTER } from "../../../src/kaynak/ortak";
import { saatKaynaginiAyarla } from "../../../src/kaynak/saat-tr";
import { govdeGecerliMi, semaVarMi } from "../../../src/kaynak/sema";
import { kanaryaBeklenenAlanlar } from "../../../src/kanarya-alanlari";
import { kanaryaSonucu } from "../../../src/kanarya-sonucu";
import { kanaryaGovdeleri } from "../../../src/kaynak/kanarya-govdesi";
import { manifestler } from "../../../src/manifestler";
import { AramaSonucu, BILINEN_UYARILAR, BILINEN_UYARI_ONEKLERI, Belge, HAM_B64_AZAMI_BAYT, RGKalemi } from "../../../src/tipler";
import testManifestleri from "../../manifestler/aktif.json";
import { turetilenAlanlar } from "../../yardimci/kunye-alanlari";
import { govdesiResimPdf, pdfKur as pdfKurResimli } from "../pdf-kur";
import { DEPO_KOKU, UA, akisYap, bayt, fixtureOku, istemciYap } from "../yardimci";

// `vi.mock`: gerçek işlev çalışır, çağrıları kaydedilir (Python `monkeypatch` ile sarmalama karşılığı).
vi.mock("../../../src/kaynak/html", async (ice) => {
  const gercek = await ice<typeof import("../../../src/kaynak/html")>();
  return { ...gercek, htmlBaglantilariSinirliAyrintili: vi.fn(gercek.htmlBaglantilariSinirliAyrintili) };
});
vi.mock("../../../src/kaynak/kodlama", async (ice) => {
  const gercek = await ice<typeof import("../../../src/kaynak/kodlama")>();
  return { ...gercek, baytlariCoz: vi.fn(gercek.baytlariCoz) };
});

const TEST_DIZINI = dirname(fileURLToPath(import.meta.url));
const ALTIN = join(TEST_DIZINI, "..", "altin");
const enc = new TextEncoder();

const TABAN = "https://www.resmigazete.gov.tr";
const GUN = "2026-12-18";
const FIHRIST_URL = `${TABAN}/eskiler/2026/12/20261218.htm`;
const KALEM_URL = `${TABAN}/eskiler/2026/12/20261218-1.htm`;
const PDF_URL = `${TABAN}/eskiler/2026/12/20261218.pdf`;

// --- yardımcılar -------------------------------------------------------------------------------------------

const URL_TAM = new RegExp(`^(?:${URL_KALIBI_METNI})$`);

function html1254(icerik: Uint8Array | string, durum = 200): Response {
  // Başlıkta charset olmayan `text/html` yanıtı (Resmî Gazete'nin ölçülen davranışı).
  return bayt(typeof icerik === "string" ? enc.encode(icerik) : icerik, durum, { "content-type": "text/html" });
}

function pdfYanit(icerik: Uint8Array): Response {
  return bayt(icerik, 200, { "content-type": "application/pdf" });
}

/** Verilen `<a>` etiketlerini taşıyan küçük bir fihrist sayfası. */
function sayfa(...baglantilar: string[]): string {
  return `<html><body>${baglantilar.join("")}</body></html>`;
}

function a(href: string, metin = "Başlık"): string {
  return `<a href="${href}">${metin}</a>`;
}

/** Python `str.encode("cp1254")` (yalnız testlerde geçen Türkçe harfler + ASCII). */
function cp1254(metin: string): Uint8Array {
  const tablo: Record<string, number> = { Ç: 0xc7, ç: 0xe7, î: 0xee, Ğ: 0xd0, ğ: 0xf0, İ: 0xdd, ı: 0xfd, Ö: 0xd6, ö: 0xf6, Ş: 0xde, ş: 0xfe, Ü: 0xdc, ü: 0xfc };
  return Uint8Array.from(Array.from(metin), (c) => {
    const kod = c.codePointAt(0)!;
    if (kod < 0x80) return kod;
    const b = tablo[c];
    if (b === undefined) throw new Error(`cp1254 tablosunda yok: ${c}`);
    return b;
  });
}

/** `pdf_yardimci.metinli_pdf` karşılığı: her sayfada (ASCII, standart Helvetica) bir satır metin olan küçük, geçerli PDF; `null` sayfa metinsizdir. */
function pdfKur(sayfalar: Array<string | null>): Uint8Array {
  const nesneler: string[] = [];
  const sayfaNo = (i: number): number => 4 + 2 * i;
  nesneler.push("<< /Type /Catalog /Pages 2 0 R >>");
  nesneler.push(`<< /Type /Pages /Count ${sayfalar.length} /Kids [${sayfalar.map((_, i) => `${sayfaNo(i)} 0 R`).join(" ")}] >>`);
  nesneler.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  sayfalar.forEach((metin, i) => {
    nesneler.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${sayfaNo(i) + 1} 0 R >>`);
    const akis = metin === null ? "" : `BT /F1 12 Tf 20 100 Td (${metin.replace(/[\\()]/g, (c) => `\\${c}`)}) Tj ET`;
    nesneler.push(`<< /Length ${akis.length} >>\nstream\n${akis}\nendstream`);
  });
  let cikti = "%PDF-1.4\n";
  const ofsetler: number[] = [];
  nesneler.forEach((govde, i) => {
    ofsetler.push(cikti.length);
    cikti += `${i + 1} 0 obj\n${govde}\nendobj\n`;
  });
  const xref = cikti.length;
  cikti += `xref\n0 ${nesneler.length + 1}\n0000000000 65535 f \n${ofsetler.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  cikti += `trailer\n<< /Size ${nesneler.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return enc.encode(cikti);
}
const metinliPdf = (...sayfalar: string[]): Uint8Array => pdfKur(sayfalar);
const metinsizPdf = (): Uint8Array => pdfKur([null]);

async function hataAl(soz: Promise<unknown>): Promise<AdaptorHatasi> {
  try {
    await soz;
  } catch (e) {
    if (e instanceof AdaptorHatasi) return e;
    throw e;
  }
  throw new Error("AdaptorHatasi bekleniyordu");
}

const sebepAyrinti = async (soz: Promise<unknown>): Promise<[string, string | null]> => {
  const e = await hataAl(soz);
  return [e.sebep, e.ayrinti];
};

/** Yanıt kuyruğuyla kurulan adaptör hattı (Python `Hat`): `ag.istekler` yapılan istekleri tutar. */
function hat(...yanitlar: Response[]) {
  return istemciYap("resmi_gazete", yanitlar);
}

const fihristAl = (h: ReturnType<typeof hat>, govde: Record<string, unknown>) => fihrist(h.istemci, govde);
const kalemAl = (h: ReturnType<typeof hat>, url: unknown) => kalemGetir(h.istemci, { url }) as Promise<Belge>;

const istekOzeti = (h: ReturnType<typeof hat>): Array<[string, string]> => h.ag.istekler.map((i) => [i.yontem, i.url]);
const sha256 = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
const b64Coz = (s: string | null): Uint8Array => new Uint8Array(Buffer.from(s ?? "", "base64"));
const boslukSadelestir = (s: string): string => s.replace(/\s+/g, " ").trim();

let geriYukle: () => void;
beforeEach(() => {
  // Bugün = 2026-12-19 (İstanbul 09:00).
  geriYukle = saatKaynaginiAyarla(() => new Date("2026-12-19T06:00:00Z"));
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    throw new Error("Hermetik test: beklenmeyen ağ çağrısı");
  });
  vi.mocked(htmlBaglantilariSinirliAyrintili).mockClear();
  vi.mocked(baytlariCoz).mockClear();
});
afterEach(() => {
  geriYukle();
  vi.restoreAllMocks();
});

// --- brief testleri: fihrist ------------------------------------------------------------------------------

describe("fihrist (brief testleri)", () => {
  test("test_fihrist_1254_cozulur_ve_kalemler_listelenir", async () => {
    const bytes = fixtureOku("rg", "sentetik_fihrist_20261218.htm");
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes)).toThrow(); // fixture gerçekten windows-1254: UTF-8 ile çözülemez
    const h = hat(html1254(bytes));
    const sonuc = await fihristAl(h, { gun: GUN });

    expect(AramaSonucu.parse(sonuc)).toEqual(sonuc); // `IsciCevabi.sonuc` üst biçimi: AramaSonucu
    expect(sonuc.uyarilar).toEqual([]);
    expect(sonuc.ogeler.every((k) => k.tip === "rg")).toBe(true);
    expect(sonuc.ogeler.length).toBe(12);
    expect(sonuc.toplam).toBe(12);
    const [pdf, ...htm] = sonuc.ogeler as RGKalemi[];
    expect([pdf.bicim, pdf.sira, pdf.mukerrer, pdf.url]).toEqual(["pdf", 0, null, PDF_URL]); // sıralı: PDF (sira 0) önce
    expect(htm.map((k) => [k.bicim, k.sira])).toEqual(Array.from({ length: 11 }, (_, i) => ["htm", i + 1]));
    expect((sonuc.ogeler as RGKalemi[]).every((k) => k.kaynak === "resmi_gazete" && k.tarih === GUN && k.mukerrer === null)).toBe(true);
    expect(sonuc.ogeler.map((k) => (k as RGKalemi).kimlik)).toEqual(Array.from({ length: 12 }, (_, n) => `rg:20261218-${n}`));
    expect(htm.map((k) => k.url)).toEqual(Array.from({ length: 11 }, (_, i) => `${TABAN}/eskiler/2026/12/20261218-${i + 1}.htm`));
    expect((sonuc.ogeler as RGKalemi[]).every((k) => k.resmi_link === k.url)).toBe(true); // resmî link kalemin kendi adresi
    expect(sonuc.ogeler.map((k) => (k as RGKalemi).tr_uri)).toEqual(Array.from({ length: 12 }, (_, n) => `tr://rg/2026-12-18/${n}`));
    expect((sonuc.ogeler as RGKalemi[]).every((k) => k.tr_uri !== null)).toBe(true); // Python `rg_uri` her kalem için URI üretti (ValueError yok)
    // windows-1254 doğru çözüldü: Türkçe harfler sağlam, bozuk karakter yok
    expect(htm[0].baslik).toBe("SENTETİK YASAMA BÖLÜMÜ - Cumhurbaşkanı Kararı (Karar Sayısı: 0001)");
    expect(htm[2].baslik).toBe("Sentetik Kurul Kararı: Şirket Birleşmesi ve Çağrı Merkezi");
    expect(htm[9].baslik).toBe("Sentetik Genelge (Ğ Ü Ş İ Ö Ç ğ ü ş ı ö ç)");
    expect((sonuc.ogeler as RGKalemi[]).every((k) => !k.baslik.includes("\ufffd") && !k.baslik.includes("Ã"))).toBe(true);
    expect(htm[1].baslik).toBe("SENTETİK YÜRÜTME VE İDARE BÖLÜMÜ - Yönetmelik"); // yinelenen bağlantı ilkinin başlığını bozmaz
    expect(pdf.baslik).toBe("Resmî Gazete 2026-12-18 PDF"); // yalnız görsel içeren bağlantı: deterministik yer tutucu
    // tam olarak BİR istek: fihrist adresine GET
    expect(h.ag.istekler.length).toBe(1);
    expect(istekOzeti(h)).toEqual([["GET", FIHRIST_URL]]);
    expect(h.ag.istekler[0].basliklar.get("user-agent")).toBe(UA);
  });

  test("test_fihrist_ayiklari_yalniz_istenen_gunun_eskiler_agacina_aittir", async () => {
    // Fixture'daki yan bağlantılar (başka gün, ana sayfa, dış host, `javascript:`, betik/yorum içi) kalemlere girmez.
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_20261218.htm")));
    const sonuc = await fihristAl(h, { gun: GUN });
    const adresler = new Set((sonuc.ogeler as RGKalemi[]).map((k) => k.url));
    for (const yok of ["20261217", "20261219", "20261118", "example.org", "kotu.example", "default.aspx", "javascript", "-12.htm", "-13.htm", "-97", "-98"]) {
      expect([...adresler].some((adres) => adres.includes(yok)), yok).toBe(false);
    }
    expect(adresler.has(`${TABAN}/eskiler/2026/12/20261218.htm`)).toBe(false); // günün fihristi kalem değildir
  });

  test("test_mukerrer_M1_yakalanir", async () => {
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_mukerrer_20230508.htm")));
    const sonuc = await fihristAl(h, { gun: "2023-05-08" });
    const ogeler = sonuc.ogeler as RGKalemi[];
    expect(ogeler.map((k) => [k.mukerrer, k.sira, k.bicim])).toEqual([
      [null, 0, "pdf"],
      [null, 1, "htm"],
      [null, 2, "htm"],
      [null, 3, "htm"],
      [1, 0, "pdf"],
      [1, 1, "htm"],
      [1, 2, "htm"],
    ]);
    const m1 = ogeler.filter((k) => k.mukerrer === 1);
    expect(m1.map((k) => k.kimlik)).toEqual(["rg:20230508M1-0", "rg:20230508M1-1", "rg:20230508M1-2"]);
    expect(m1.map((k) => k.url)).toEqual([`${TABAN}/eskiler/2023/05/20230508M1.pdf`, `${TABAN}/eskiler/2023/05/20230508M1-1.htm`, `${TABAN}/eskiler/2023/05/20230508M1-2.htm`]);
    expect(m1.map((k) => k.tr_uri)).toEqual(["tr://rg/2023-05-08/M1/0", "tr://rg/2023-05-08/M1/1", "tr://rg/2023-05-08/M1/2"]);
    expect(ogeler.every((k) => k.tr_uri !== null)).toBe(true);
    expect(m1[1].baslik).toBe("Sentetik Mükerrer Karar: Şartlı Çağrı");
    expect(m1[0].baslik).toBe("Mükerrer PDF");
    expect(ogeler.map((k) => k.url.slice(k.url.lastIndexOf("/") + 1))).not.toContain("20230508M1.htm"); // mükerrerin kendi sayfası kalem değil
    expect(new Set(ogeler.map((k) => k.kimlik)).size).toBe(ogeler.length); // kimlikler tekil
    expect(sonuc.uyarilar).toEqual(["mukerrer_sayi_var:1"]); // gün sayfası `M1.htm` fihristine bağlanıyor: istenmez, uyarı yazılır
    expect(h.ag.istekler.length).toBe(1);
  });
});

// --- brief testleri: kalem_getir ---------------------------------------------------------------------------

const BICIMSEL_GECERSIZ_URLLER: unknown[] = [
  // host / şema / port / kullanıcı bilgisi
  "http://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
  "https://resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm", // `www`suz host kalıba uymaz
  "https://www.resmigazete.gov.tr:443/eskiler/2026/12/20261218-1.htm",
  "https://www.resmigazete.gov.tr:8443/eskiler/2026/12/20261218-1.htm",
  "https://kullanici@www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
  "https://www.resmigazete.gov.tr.kotu.example/eskiler/2026/12/20261218-1.htm",
  "https://kotu.example/https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
  "https://www.example.org/eskiler/2026/12/20261218-1.htm",
  "https://www.mevzuat.gov.tr/eskiler/2026/12/20261218-1.htm",
  "//www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
  "www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
  "/eskiler/2026/12/20261218-1.htm",
  "20261218-1.htm",
  "javascript:alert(1)",
  "file:///eskiler/2026/12/20261218-1.htm",
  // /eskiler/ dışı yollar
  `${TABAN}/`,
  `${TABAN}/default.aspx`,
  `${TABAN}/eskiler/`,
  `${TABAN}/eskiler/2026/12/`,
  `${TABAN}/eskiler/2026/12/20261218`,
  `${TABAN}/eskiler/2026/12/index.htm`,
  `${TABAN}/Eskiler/2026/12/20261218-1.htm`,
  `${TABAN}/mevzuat/2026/12/20261218-1.htm`,
  `${TABAN}/eskiler/2026/20261218-1.htm`,
  `${TABAN}/eskiler/2026/12/01/20261218-1.htm`,
  `${TABAN}/eskiler/2026/12/../12/20261218-1.htm`,
  `${TABAN}/eskiler/../eskiler/2026/12/20261218-1.htm`,
  `${TABAN}/eskiler/2026/12/%32%30261218-1.htm`,
  `${TABAN}/eskiler/%2e%2e/2026/12/20261218-1.htm`,
  `${TABAN}/eskiler/2026/12//20261218-1.htm`,
  `${TABAN}/eskiler/2026/12/x/20261218-1.htm`,
  `${TABAN}/eskiler/2026/12/20261218-1.htm/`,
  // sorgu, parça, boşluk, satır sonu
  `${KALEM_URL}?x=1`,
  `${KALEM_URL}#ust`,
  `${KALEM_URL}?`,
  ` ${KALEM_URL}`,
  `${KALEM_URL} `,
  `${KALEM_URL}\n`,
  `${KALEM_URL}\r\n`,
  `${TABAN}/eskiler/2026/12/20261218-1.htm\n.pdf`,
  // dosya adı biçimi
  `${TABAN}/eskiler/2026/12/20261218-1.html`,
  `${TABAN}/eskiler/2026/12/20261218-1.doc`,
  `${TABAN}/eskiler/2026/12/20261218M-1.htm`,
  `${TABAN}/eskiler/2026/12/20261218-.htm`,
  `${TABAN}/eskiler/2026/12/20261218--1.htm`,
  `${TABAN}/eskiler/2026/12/20261218-1-2-3.htm`, // ek adresi tek numaralıdır (Tur 36)
  `${TABAN}/eskiler/2026/12/2026121-1.htm`,
  `${TABAN}/eskiler/2026/12/202612180-1.htm`,
  `${TABAN}/eskiler/2026/12/20261218-1234567.htm`,
  `${TABAN}/eskiler/2026/12/20261218M1234567-1.htm`,
  `${TABAN}/eskiler/2026/12/\u0662\u0660\u0662\u0666\u0661\u0662\u0661\u0668-1.htm`, // Arap-Hint rakamları: yalnız ASCII
  `${TABAN}/eskiler/\uff12\uff10\uff12\uff16/12/20261218-1.htm`, // tam genişlikli rakamlar
  // tür
  null,
  "",
  123,
  enc.encode(KALEM_URL),
  [KALEM_URL],
];
const ANLAMSAL_GECERSIZ_URLLER = [
  // kalıba uyar (şema kabul eder) ama anlamca geçersiz: adaptör kaynağa gitmeden reddeder
  `${TABAN}/eskiler/2026/11/20261218-1.htm`, // dizin ayı dosya ayından farklı
  `${TABAN}/eskiler/2025/12/20261218-1.htm`,
  `${TABAN}/eskiler/2026/12/20261340-1.htm`, // takvimde olmayan gün
  `${TABAN}/eskiler/2026/02/20260230-1.htm`,
  `${TABAN}/eskiler/2026/12/20261220-1.htm`, // gelecek (bugün 2026-12-19)
  `${TABAN}/eskiler/2027/01/20270101-1.htm`,
  `${TABAN}/eskiler/1919/12/19191231-1.htm`, // 1920 öncesi
  `${TABAN}/eskiler/0000/00/00000000-1.htm`,
];
const GECERSIZ_URLLER: unknown[] = [...BICIMSEL_GECERSIZ_URLLER, ...ANLAMSAL_GECERSIZ_URLLER];
const urlBasligi = (u: unknown): string => (typeof u === "string" ? JSON.stringify(u).slice(0, 90) : Object.prototype.toString.call(u));

describe("kalem_getir (brief testleri)", () => {
  test.each(GECERSIZ_URLLER.map((u) => [urlBasligi(u), u] as const))("test_kalem_getir_eskiler_disi_url_reddedilir[%s]", async (_ad, url) => {
    const h = hat(html1254("<p>Resmî Gazete</p><p>metin</p>"));
    expect(await sebepAyrinti(kalemAl(h, url))).toEqual(["ayristirma", "gecersiz_url"]);
    expect(h.ag.istekler).toEqual([]); // doğrulama kaynağa gitmeden
  });

  test("kalem_getir `url` alanı hiç yoksa gecersiz_url (şema zaten reddeder; adaptör da kaynağa gitmez)", async () => {
    const h = hat(html1254("<p>Resmî Gazete</p><p>metin</p>"));
    expect(await sebepAyrinti(kalemGetir(h.istemci, {}))).toEqual(["ayristirma", "gecersiz_url"]);
    expect(h.ag.istekler).toEqual([]);
  });

  const GECERLI_URLLER = [
    KALEM_URL,
    PDF_URL,
    `${TABAN}/eskiler/2026/12/20261219-3.htm`, // bugün
    `${TABAN}/eskiler/2023/05/20230508M1-2.htm`,
    `${TABAN}/eskiler/2023/05/20230508M1.pdf`,
    `${TABAN}/eskiler/2023/05/20230508.htm`, // günün fihristi de `/eskiler/` altındadır
    `${TABAN}/eskiler/2023/05/20230508M1.htm`, // mükerrer sayının fihristi de
    `${TABAN}/eskiler/1920/01/19200101-1.htm`, // alt sınır
    `${TABAN}/eskiler/2024/02/20240229-1.htm`, // artık gün
  ];
  test.each(GECERLI_URLLER)("test_kalem_getir_gecerli_urller_istek_atar[%s]", async (url) => {
    const h = url.endsWith(".pdf") ? hat(pdfYanit(metinliPdf("Sentetik kalem"))) : hat(html1254("<p>Resmî Gazete</p><p>Sentetik kalem</p>"));
    const belge = await kalemAl(h, url);
    expect(Belge.parse(belge)).toEqual(belge); // `IsciCevabi.sonuc` üst biçimi: Belge
    expect(belge.metin).toContain("Sentetik kalem");
    expect(istekOzeti(h)).toEqual([["GET", url]]);
  });

  test("test_pdf_kalem_metinsiz_pdf_donusturulemedi", async () => {
    const h = hat(pdfYanit(metinsizPdf()));
    expect((await hataAl(kalemAl(h, PDF_URL))).sebep).toBe("pdf_donusturulemedi");
    expect(h.ag.istekler.length).toBe(1);
  });

  test("test_pdf_kalem_yalniz_bosluk_metni_de_donusturulemedi", async () => {
    const h = hat(pdfYanit(metinliPdf("   ")));
    expect((await hataAl(kalemAl(h, PDF_URL))).sebep).toBe("pdf_donusturulemedi");
  });

  test("test_pdf_kalem_pdf_olmayan_yanit_donusturulemedi", async () => {
    const h = hat(html1254("<html>hata sayfası</html>"));
    expect((await hataAl(kalemAl(h, PDF_URL))).sebep).toBe("pdf_donusturulemedi");
  });

  test("test_pdf_kalem_metni_ve_ham_bayt", async () => {
    const ham = metinliPdf("Sentetik Resmi Gazete PDF metni");
    const h = hat(pdfYanit(ham));
    const belge = await kalemAl(h, PDF_URL);
    expect(belge.kunye).toBeNull();
    expect(belge.mime).toBe("application/pdf");
    expect(belge.metin).toContain("Sentetik Resmi Gazete PDF metni");
    expect(belge.ham_sha256).toBe(sha256(ham));
    expect(b64Coz(belge.ham_b64)).toEqual(ham);
    expect(belge.uyarilar).toEqual([]);
  });

  test("gövdesi resim olan PDF kalemi (Karar 12142 düzeni): okunan satırlar uyarıyla döner; ham bayt durur, arşivin metni aynıdır", async () => {
    const ham = govdesiResimPdf();
    const belge = await kalemAl(hat(pdfYanit(ham)), PDF_URL);
    expect(belge.uyarilar).toEqual([GOVDE_RESIM_UYARISI]);
    expect(belge.metin).toContain("Karar Sayisi: 99999");
    expect(b64Coz(belge.ham_b64)).toEqual(ham);
    const arsivinki: string[] = [];
    expect(await kalemHamdanMetin(ham, "application/pdf", arsivinki)).toBe(belge.metin);
    expect(arsivinki).toEqual(belge.uyarilar);
  });

  test("test_pdf_kalem_ham_bayt_istenir_metin_olarak_cozulmez", async () => {
    // PDF baytları metin gibi çözülmez (`beklenen: "bayt"`): istemcinin kodlama çözücüsü (`baytlariCoz`) hiç çağrılmaz.
    const h = hat(pdfYanit(metinliPdf("Ikili icerik")));
    expect((await kalemAl(h, PDF_URL)).metin).toContain("Ikili icerik");
    expect(vi.mocked(baytlariCoz)).not.toHaveBeenCalled();
    // karşı sınama: HTM kalemi metin olarak çözülür (casus gerçekten çalışıyor)
    const h2 = hat(html1254("<p>Resmî Gazete</p><p>Metin</p>"));
    await kalemAl(h2, KALEM_URL);
    expect(vi.mocked(baytlariCoz)).toHaveBeenCalled();
  });

  test("test_ham_b64_2_mibi_asarsa_none", async () => {
    const ham = enc.encode(`<p>${"a ".repeat(HAM_B64_AZAMI_BAYT / 2 + 10)}</p>`);
    expect(ham.length).toBeGreaterThan(HAM_B64_AZAMI_BAYT);
    const h = hat(html1254(ham));
    const belge = await kalemAl(h, KALEM_URL);
    expect(belge.ham_b64).toBeNull();
    expect(belge.ham_sha256).toBe(sha256(ham));
  });

  test("test_htm_kalem_1254_cozulur_ve_html_metne_uygulanir", async () => {
    const metin =
      "<html><head><meta http-equiv='Content-Type' content='text/html; charset=windows-1254'><style>p{color:red}</style></head>" +
      "<body><script>gizli()</script><p>Resmî Gazete</p><p>Sentetik Karar</p><p>Çağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ.</p></body></html>";
    const ham = cp1254(metin);
    expect(new TextDecoder("windows-1254").decode(ham)).toBe(metin); // yardımcı doğru kodluyor
    const h = hat(html1254(ham));
    const belge = await kalemAl(h, KALEM_URL);
    expect(belge.mime).toBe("text/html");
    expect(belge.kunye).toBeNull();
    expect(belge.metin).toBe("Resmî Gazete\nSentetik Karar\nÇağrı, ışık, İstanbul, öğrenci, şirket ve Ğ/ğ.");
    expect(belge.metin).not.toContain("gizli");
    expect(belge.metin).not.toContain("color");
    expect(belge.ham_sha256).toBe(sha256(ham)); // ham bayt özgün windows-1254 baytlarıdır
    expect(b64Coz(belge.ham_b64)).toEqual(ham);
    expect(istekOzeti(h)).toEqual([["GET", KALEM_URL]]);
  });

  test("test_htm_kalem_metinsiz_sayfa_bos_metin", async () => {
    const h = hat(html1254("<html><head><script>x()</script></head><body> </body></html>"));
    expect(await sebepAyrinti(kalemAl(h, KALEM_URL))).toEqual(["ayristirma", "bos_metin"]);
  });

  test("test_htm_kalem_asiri_buyuk_html_ayristirma_hatasi (gerçek sınır: HTML_AZAMI_KARAKTER)", async () => {
    const h = hat(html1254("<div>".repeat(Math.ceil((HTML_AZAMI_KARAKTER + 1) / 5)) + "x"));
    expect(await sebepAyrinti(kalemAl(h, KALEM_URL))).toEqual(["ayristirma", "html_cok_buyuk"]);
  });

  test("test_htm_kalem_cok_derin_html_hata_degildir_metin_okunur", async () => {
    const h = hat(html1254("Resmî Gazete" + "<div>".repeat(50_000) + "x"));
    expect((await kalemAl(h, KALEM_URL)).metin).toBe("Resmî Gazete\nx");
  });
});

// --- fihrist: girdi doğrulama (istek atılmadan) -----------------------------------------------------------------

describe("fihrist: girdi doğrulama", () => {
  const GECERSIZ_GUNLER: unknown[] = [
    "2026-12-20", // yarın
    "2027-01-01",
    "9999-12-31",
    "1919-12-31", // 1920 öncesi
    "0001-01-01",
    null,
    "",
    "yarın",
    "2026-13-01",
    "2026-02-30",
    "2026-12-18\n",
    " 2026-12-18",
    "18.12.2026",
    20261218,
    ["2026-12-18"],
    { gun: "2026-12-18" },
    true,
  ];
  test.each(GECERSIZ_GUNLER.map((g) => [JSON.stringify(g), g] as const))("test_fihrist_gecersiz_gun_istek_atmadan_reddedilir[%s]", async (_ad, gun) => {
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_20261218.htm")));
    expect(await sebepAyrinti(fihristAl(h, { gun }))).toEqual(["ayristirma", "gecersiz_tarih"]);
    expect(h.ag.istekler).toEqual([]);
  });

  test("gun alanı hiç yoksa gecersiz_tarih", async () => {
    const h = hat(html1254("<p>Resmî Gazete</p><p>x</p>"));
    expect(await sebepAyrinti(fihristAl(h, {}))).toEqual(["ayristirma", "gecersiz_tarih"]);
    expect(h.ag.istekler).toEqual([]);
  });

  test.each([
    ["2026-12-19", `${TABAN}/eskiler/2026/12/20261219.htm`], // bugün kabul
    ["2026-12-18", FIHRIST_URL],
    ["1920-01-01", `${TABAN}/eskiler/1920/01/19200101.htm`], // alt sınır kabul
    ["2024-02-29", `${TABAN}/eskiler/2024/02/20240229.htm`],
    ["2026-01-05", `${TABAN}/eskiler/2026/01/20260105.htm`], // ay ve gün iki hane
  ])("test_fihrist_gecerli_gun_tek_istek_ve_adres[%s]", async (gun, url) => {
    const dosya = url.slice(url.lastIndexOf("/") + 1, -4);
    const h = hat(html1254(sayfa(a(`${dosya}-1.htm`))));
    const sonuc = await fihristAl(h, { gun });
    expect(sonuc.toplam).toBe(1);
    expect(istekOzeti(h)).toEqual([["GET", url]]);
    expect(fihristUrl(gun)).toBe(url);
  });

  test.each([
    ["2026-12-19T20:59:00Z", "2026-12-19", true], // İstanbul 23:59, hâlâ 19'u
    ["2026-12-19T20:59:00Z", "2026-12-20", false],
    ["2026-12-19T21:00:00Z", "2026-12-20", true], // İstanbul 00:00: gün 20'si (UTC hâlâ 19'u)
    ["2026-12-19T21:00:00Z", "2026-12-21", false],
  ])("test_bugun_istanbul_takvimine_gore_enjekte_saatten[%s %s]", async (simdi, gun, kabul) => {
    const geri = saatKaynaginiAyarla(() => new Date(simdi));
    try {
      const h = hat(html1254(sayfa(a(`${gun.replaceAll("-", "")}-1.htm`))));
      if (kabul) {
        expect((await fihristAl(h, { gun })).toplam).toBe(1);
      } else {
        const e = await hataAl(fihristAl(h, { gun }));
        expect(e.ayrinti).toBe("gecersiz_tarih");
        expect(h.ag.istekler).toEqual([]);
      }
    } finally {
      geri();
    }
  });
});

// --- fihrist: eşleme kuralları ----------------------------------------------------------------------------------

describe("fihrist: eşleme kuralları", () => {
  const YOK_SAYILANLAR = [
    "20261218.htm", // günün fihristinin kendisi (`-N` yok)
    "20261218-0.htm", // `sira = 0` PDF'e ayrılmıştır
    "20261218-0.pdf", // `-0`: `sira = 0` günün PDF`inindir
    "20261218M1.htm", // mükerrerin `-N`'siz sayfası
    "20261218M1-0.htm",
    "20261218M0-1.htm", // mükerrer 0 yok
    "20261218M0.pdf",
    "20261217-1.htm",
    "20261217.pdf",
    "20261219-1.htm",
    "20251218-1.htm",
    "2026121-1.htm",
    "202612181-1.htm",
    "20261218-1.html",
    "20261218-1.doc",
    "20261218-1.htm.bak",
    "20261218-1234567.htm",
    "20261218M1234567-1.htm",
    "x20261218-1.htm",
    "20261218-%31.htm",
    "%32%30261218-1.htm",
    "20261218-1.htm/",
    "/eskiler/2026/12/x/20261218-1.htm",
    "/eskiler/2026/11/20261218-1.htm",
    "/eskiler/2025/12/20261218-1.htm",
    "../11/20261218-1.htm",
    "../../../default.aspx",
    "/default.aspx",
    "#",
    "#ust",
    "javascript:void(0)",
    "mailto:ornek@ornek.test",
    "tel:+900000000000",
    "data:text/html,x",
    "//kotu.example/eskiler/2026/12/20261218-1.htm",
    "https://kotu.example/eskiler/2026/12/20261218-1.htm",
    "https://www.resmigazete.gov.tr.kotu.example/eskiler/2026/12/20261218-1.htm",
    "https://ornek.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm", // başka alt alan adı
    "http://www.resmigazete.gov.tr:443/eskiler/2026/12/20261218-1.htm", // varsayılan port değil
    "https://www.resmigazete.gov.tr:8443/eskiler/2026/12/20261218-1.htm",
    "https://kullanici@www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "ftp://www.resmigazete.gov.tr/eskiler/2026/12/20261218-1.htm",
    "2026121\n8-1.htm", // gömülü denetim karakteri
    "20261218 -1.htm",
    "https://[bozuk/eskiler/2026/12/20261218-1.htm", // çözülemeyen adres: `ValueError` yutulur
    "\u0662\u0660\u0662\u0666\u0661\u0662\u0661\u0668-1.htm", // Arap-Hint rakamları
    "\uff12\uff10\uff12\uff16\uff11\uff12\uff11\uff18-1.htm", // tam genişlikli rakamlar
    // Python `urljoin`/`urlsplit` ile WHATWG `URL` ayrışan girdiler: Python sonucu (yok say) korunur
    "https:\\\\www.resmigazete.gov.tr\\eskiler\\2026\\12\\20261218-1.htm", // ters bölü
    "%2e%2e/12/20261218-1.htm", // yüzde kodlu nokta parçası
    "https://[::1]/eskiler/2026/12/20261218-1.htm",
    "20261218-5.htm;p", // `;params` Python'da yola eklenir (`path;params`): dosya adı `;` taşır, eşleşmez
    ";p",
    "..;p",
  ];
  /** Günün dizininde, günün sekiz hanesiyle başlayan ama okunamayan bağlantılar: listeye girmez, eksik olabileceği söylenir. Öbürleri ilgisizdir (Python'daki kümeyle aynı). */
  const OKUNAMAYANLAR: ReadonlySet<string> = new Set([
    "20261218-0.htm", "20261218-0.pdf", "20261218M1-0.htm", "20261218M0-1.htm", "20261218M0.pdf", "202612181-1.htm", "20261218-1.html", "20261218-1.doc", "20261218-1.htm.bak",
    "20261218-1234567.htm", "20261218M1234567-1.htm", "20261218-%31.htm", "20261218-1.htm/", "2026121\n8-1.htm", "20261218 -1.htm", // "20261218-5.htm;p" değil: 5. kalem listede
  ]);
  test.each(YOK_SAYILANLAR.map((h) => [JSON.stringify(h).slice(0, 70), h] as const))("test_fihrist_yok_sayilan_baglantilar[%s]", async (_ad, href) => {
    const h = hat(html1254(sayfa(a(href, "Kötü"), a("20261218-5.htm", "Geçerli"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.sira, k.baslik])).toEqual([[5, "Geçerli"]]); // yalnız geçerli bağlantı
    const okunamayan = OKUNAMAYANLAR.has(href);
    expect(sonuc.uyarilar.includes("ayristirma_kaymasi_olasi")).toBe(okunamayan);
    expect(sonuc.okunamayan_satir).toBe(okunamayan ? 1 : undefined);
    expect(sonuc.okunamayan_adlar?.length).toBe(okunamayan ? 1 : undefined);
  });

  test("okunamayan bağlantı kümesindeki her örnek yukarıda sınanır", () => {
    expect([...OKUNAMAYANLAR].filter((h) => !YOK_SAYILANLAR.includes(h))).toEqual([]);
  });

  test("test_okunamayan_baglantilar_tekil_sayilir_ve_mukerrer_fihristinde_de_soylenir", async () => {
    const h = hat(
      html1254(sayfa(a("20261218-1.htm"), a("20261218-2.html"), a("./20261218-2.html#x"), a("20261218-3.docx"), a("20261218M1.html"))),
      html1254(sayfa(a("20261218M1-1.htm"), a("20261218M1-2.html"), a("20261218.htm"), a("20261218-4.htm"), a("20261218M2-1.htm"))),
    );
    const gunluk = await fihristAl(h, { gun: GUN });
    expect([gunluk.toplam, gunluk.uyarilar, gunluk.okunamayan_satir]).toEqual([1, ["ayristirma_kaymasi_olasi"], 3]);
    const mukerrer = await fihristAl(h, { gun: GUN, mukerrer: 1 });
    expect([mukerrer.toplam, mukerrer.uyarilar, mukerrer.okunamayan_satir]).toEqual([1, ["ayristirma_kaymasi_olasi"], 1]); // gün fihristi ve öbür sayıların kalemleri tanınır
  });

  test("test_kalem_yokken_okunamayan_baglanti_varsa_mukerrer_sayilari_da_okunamayan_da_soylenir", async () => {
    const h = hat(html1254(sayfa(a("20261218M2.htm"), a("20261218M1.htm"), a("20261218-1.html"), a("20261218M2-1-1.pdf"))), html1254(sayfa(a("20261218-1.html"), a("20261218 -2.htm"))));
    const s = await fihristAl(h, { gun: GUN }); // ne «yalnız mükerrer» denir ne sayılar kaybolur
    expect([s.toplam, s.ogeler, s.uyarilar]).toEqual([0, [], ["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "ayristirma_kaymasi_olasi"]]);
    expect([s.okunamayan_satir, s.okunamayan_adlar]).toEqual([2, ["20261218-1.html", "20261218M2-1-1.pdf"]]);
    // Mükerrer fihristi de yoksa sayfa okunamamıştır; adlar ayrıntıdadır.
    expect(await sebepAyrinti(fihristAl(h, { gun: GUN }))).toEqual(["ayristirma_kaymasi", "fihrist_kalemi_yok:20261218-1.html,20261218%20-2.htm"]);
  });

  test("test_ust_kalemi_listede_olan_ek_eksik_kalem_sayilmaz", async () => {
    const ekler = ["20261218-1-1.pdf", "20261218-1-2.htm", "20261218-1_1.pdf", "20261218-1.doc", "20261218-1.zip", "20261218-1_dosyalar/image001.jpg", "20261218M1-4-1.pdf"].map((x) => a(x));
    const gorsel = ["20261218_dosyalar/image001.jpg", "20261218M1_files/image002.PNG"].map((x) => a(x));
    const h = hat(
      html1254(sayfa(...ekler, a("20261218-1.htm"), a("20261218M1-4.htm"), ...gorsel)),
      html1254(sayfa(...ekler, a("20261218-9.htm"), a("20261218M1-5.htm"), ...gorsel)),
      html1254(sayfa(a("20261218-1a.htm"), a("20261218-1.htm"), a("20261218-0.htm"), a("20261218.pdf"), a("20261218-12-1.pdf"), a("20261218_dosyalar/20261218-3.htm"))),
    );
    const listede = await fihristAl(h, { gun: GUN });
    expect([listede.toplam, listede.uyarilar]).toEqual([2, []]);
    expect(listede).not.toHaveProperty("okunamayan_satir");
    expect(listede).not.toHaveProperty("okunamayan_adlar");
    const degil = await fihristAl(h, { gun: GUN });
    expect([degil.toplam, degil.uyarilar, degil.okunamayan_satir]).toEqual([2, ["ayristirma_kaymasi_olasi"], 7]);
    expect(degil.okunamayan_adlar).toEqual(["20261218-1-1.pdf", "20261218-1-2.htm", "20261218-1_1.pdf", "20261218-1.doc", "20261218-1.zip"]); // en çok beş ad, sayfadaki sırayla
    expect((await fihristAl(h, { gun: GUN })).okunamayan_adlar).toEqual(["20261218-1a.htm", "20261218-0.htm", "20261218-12-1.pdf", "20261218_dosyalar/20261218-3.htm"]);
  });

  test("test_mukerrer_fihristinde_baska_sayinin_eki_sayilmaz", async () => {
    const h = hat(html1254(sayfa(a("20261218M1-1.htm"), a("20261218M1-1-1.pdf"), a("20261218M1-2-1.pdf"), a("20261218-4-1.pdf"), a("20261218M2-1-1.pdf"))));
    const s = await fihristAl(h, { gun: GUN, mukerrer: 1 });
    expect([s.toplam, s.okunamayan_satir, s.okunamayan_adlar]).toEqual([1, 1, ["20261218M1-2-1.pdf"]]);
  });

  test("test_okunamayan_ad_notta_baglanti_kuramaz", async () => {
    // Ad sayfadan gelir ve ajanın okuduğu nota girer: Markdown/HTML işareti, `//` ve `www.` kalmaz; gerçek adlar değişmez.
    const h = hat(html1254(sayfa(a("20261218-7.htm"), ...["20261218-1](http://kotu.example)<b>.htm","http://www.resmigazete.gov.tr/eskiler/2026/12/20261218-2//kotu.example/x.htm","20261218-(WWW.kotu.example/x.htm","20261218-`a|b`[c]!.htm","20261218_dosyalar/20261218-3.htm"].map((x) => a(x)))), html1254(sayfa(...["20261218-1](http://kotu.example)<b>.htm","http://www.resmigazete.gov.tr/eskiler/2026/12/20261218-2//kotu.example/x.htm"].map((x) => a(x)))), html1254(sayfa(a("20261218-7.htm"), a("20261218-1-1.pdf"), a("20261218\t-3.htm"))));
    expect((await fihristAl(h, { gun: GUN })).okunamayan_adlar).toEqual(["20261218-1__http_/kotu.example__b_.htm","20261218-2_kotu.example/x.htm","20261218-_WWW_kotu.example/x.htm","20261218-_a_b__c__.htm","20261218_dosyalar/20261218-3.htm"]);
    expect((await hataAl(fihristAl(h, { gun: GUN }))).ayrinti).toBe("fihrist_kalemi_yok:20261218-1__http_/kotu.example__b_.htm,20261218-2_kotu.example/x.htm"); // ayrıntı da nota girer
    expect((await fihristAl(h, { gun: GUN })).okunamayan_adlar).toEqual(["20261218-1-1.pdf", "20261218%09-3.htm"]);
  });

  test("test_okunamayan_adlar_kisadir_ve_yalniz_dosya_adi_karakteri_tasir", async () => {
    const h = hat(html1254(sayfa(a("20261218-7.htm"), a("20261218-ğ😀&quot;x.htm"), a(`20261218-${"9".repeat(200)}.htm`), a("20261218\t-3.htm"))));
    const s = await fihristAl(h, { gun: GUN });
    expect(s.okunamayan_adlar).toEqual(["20261218-___x.htm", `20261218-${"9".repeat(71)}`, "20261218%09-3.htm"]);
    for (const ad of s.okunamayan_adlar!) expect(ad).toMatch(/^[A-Za-z0-9._%/-]{1,80}$/);
    const uzun = hat(html1254(sayfa(...[1, 2, 3, 4, 5, 6].map((i) => a(`20261218-${i}${"8".repeat(90)}.htm`)))));
    const e = await hataAl(fihristAl(uzun, { gun: GUN }));
    expect([e.sebep, e.ayrinti!.startsWith("fihrist_kalemi_yok:20261218-1888"), e.ayrinti!.length]).toEqual(["ayristirma_kaymasi", true, AYRINTI_AZAMI_KARAKTER]);
  });

  test("test_m_harfi_ve_uzanti_harf_boyu_ayirmaz_kimlikte_M_adres_sitenin_yazdigi", async () => {
    const h = hat(html1254(sayfa(a("20261218-1.HTM"), a("20261218-2.Pdf"), a("20261218m1-3.htm"), a("20261218m1.PDF"), a("20261218m2.HTM"), a("20261218.HTM"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    const ogeler = sonuc.ogeler as RGKalemi[];
    expect(ogeler.map((k) => [k.kimlik, k.bicim, k.url.slice(k.url.lastIndexOf("/") + 1), k.tr_uri])).toEqual([
      ["rg:20261218-1", "htm", "20261218-1.HTM", "tr://rg/2026-12-18/1"],
      ["rg:20261218-2", "pdf", "20261218-2.Pdf", "tr://rg/2026-12-18/2"],
      ["rg:20261218M1-0", "pdf", "20261218m1.PDF", "tr://rg/2026-12-18/M1/0"],
      ["rg:20261218M1-3", "htm", "20261218m1-3.htm", "tr://rg/2026-12-18/M1/3"],
    ]);
    expect(sonuc.uyarilar).toEqual(["mukerrer_sayi_var:2"]);
    for (const k of ogeler) expect([urlDenetle(k.url), govdeGecerliMi("resmi_gazete", "kalem_getir", { url: k.url })]).toEqual([k.bicim, true]); // `kalem_getir` de kabul eder
  });

  test.each([
    ["20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["./20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["../12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["https://www.resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["HTTPS://WWW.RESMIGAZETE.GOV.TR/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["http://www.resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`], // https'e yazılır
    ["//www.resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    // aynı sitenin öbür yazılışları: `www`suz, varsayılan portlu, dizinin harf boyu farklı
    ["https://resmigazete.gov.tr/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["http://ResmiGazete.gov.tr:80/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["https://www.resmigazete.gov.tr:443/eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["http://www.resmigazete.gov.tr:80/Eskiler/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["/ESKILER/2026/12/20261218-5.htm", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["20261218-5.htm#ust", `${TABAN}/eskiler/2026/12/20261218-5.htm`], // parça atılır
    ["  20261218-5.htm  ", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["20261218-5.htm?x=1", `${TABAN}/eskiler/2026/12/20261218-5.htm`], // sorgu atılır: adres kalem_getir kalıbına uyar
    ["20261218-5.htm?", `${TABAN}/eskiler/2026/12/20261218-5.htm`],
    ["20261218-5.htm\t", `${TABAN}/eskiler/2026/12/20261218-5.htm`], // kenardaki boşluk (tarayıcılar gibi) kırpılır
  ])("test_fihrist_baglanti_bicimleri_cozulur[%j]", async (href, beklenenUrl) => {
    const h = hat(html1254(sayfa(a(href, "Beşinci"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.url, k.resmi_link, k.sira])).toEqual([[beklenenUrl, beklenenUrl, 5]]);
    expect(URL_TAM.test((sonuc.ogeler[0] as RGKalemi).url)).toBe(true); // fihristin ürettiği adres `kalem_getir`in kalıbına uyar
  });

  test("bağlantı çözümü Python `urljoin`/`urlsplit` altınıyla aynı (adapters-tr/tools/altin_rg_url.py; geliştirmede 66 549 vakanın tamamı: 0 fark)", () => {
    const altin = JSON.parse(readFileSync(join(ALTIN, "rg-url.json"), "utf-8")) as { fihrist_adresi: string; gun: string; vakalar: Array<[string, string | null]> };
    expect(altin.fihrist_adresi).toBe(FIHRIST_URL);
    expect(altin.vakalar.length).toBeGreaterThan(900);
    expect(altin.vakalar.filter(([, v]) => v !== null).length).toBeGreaterThan(500); // altın yalnız "reddedilir" vakalarından oluşmaz
    const farklar = altin.vakalar.filter(([href, beklenen]) => dosyaAdi(href, altin.fihrist_adresi, altin.gun) !== beklenen).map(([href]) => href);
    expect(farklar).toEqual([]);
  });

  test("test_fihrist_sonucu_kalem_getirin_kabul_ettigi_adreslerdir", async () => {
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_20261218.htm")), html1254(fixtureOku("rg", "sentetik_fihrist_mukerrer_20230508.htm")));
    const ogeler = [...(await fihristAl(h, { gun: GUN })).ogeler, ...(await fihristAl(h, { gun: "2023-05-08" })).ogeler] as RGKalemi[];
    expect(ogeler.length).toBe(19);
    for (const kalem of ogeler) expect(urlDenetle(kalem.url)).toBe(kalem.bicim);
  });

  test("test_fihrist_siralama_girdi_sirasindan_bagimsiz", async () => {
    const h = hat(
      html1254(
        sayfa(
          a("20261218M2-1.htm"), a("20261218-10.htm"), a("20261218M1.pdf"), a("20261218-2.htm"), a("20261218.pdf"),
          a("20261218M1-3.htm"), a("20261218-1.htm"), a("20261218M2.pdf"),
        ),
      ),
    );
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.mukerrer, k.sira, k.bicim])).toEqual([
      [null, 0, "pdf"], [null, 1, "htm"], [null, 2, "htm"], [null, 10, "htm"],
      [1, 0, "pdf"], [1, 3, "htm"], [2, 0, "pdf"], [2, 1, "htm"],
    ]);
  });

  test("test_fihrist_tekrar_eden_baglanti_tekillesir_ilk_dolu_baslik_kalir", async () => {
    const h = hat(
      html1254(sayfa(a("20261218-1.htm", ""), a("20261218-1.htm", "  Dolu \n  başlık "), a("20261218-1.htm", "Üçüncü"), a("20261218-2.htm", "İlk"), a("./20261218-2.htm", "İkinci"))),
    );
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.sira, k.baslik])).toEqual([[1, "Dolu başlık"], [2, "İlk"]]);
    expect(sonuc.toplam).toBe(2);
  });

  test("test_fihrist_htm_ve_pdf_ayri_kalemlerdir_ayni_sira_cakismaz", async () => {
    const h = hat(html1254(sayfa(a("20261218.pdf", "PDF"), a("20261218-1.htm", "Bir"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.bicim, k.sira, k.kimlik])).toEqual([["pdf", 0, "rg:20261218-0"], ["htm", 1, "rg:20261218-1"]]);
  });

  test("test_fihrist_baslik_temizlenir_ve_500_ile_kesilir", async () => {
    const uzun = "Ü".repeat(600);
    const h = hat(
      html1254(
        sayfa(
          a("20261218-1.htm", "  Çok\t\n  boşluk\u00a0\u00a0var  <b>kalın</b> "),
          a("20261218-2.htm", uzun),
          '<a href="20261218-3.htm"><img src="x.gif"> <span> </span></a>',
          a("20261218-4.htm", "A &amp; B &lt;C&gt;"),
        ),
      ),
    );
    const sonuc = await fihristAl(h, { gun: GUN });
    const basliklar = new Map((sonuc.ogeler as RGKalemi[]).map((k) => [k.sira, k.baslik]));
    expect(basliklar.get(1)).toBe("Çok boşluk var kalın");
    expect(basliklar.get(2)).toBe("Ü".repeat(500));
    expect(basliklar.get(3)).toBe("Resmî Gazete 2026-12-18 sayfa 3"); // boş bağlantı metni: deterministik yer tutucu
    expect(basliklar.get(4)).toBe("A & B <C>");
  });

  test("test_fihrist_yer_tutucu_basliklar_deterministik", async () => {
    const h = hat(html1254(sayfa(a("20261218.pdf", " "), a("20261218M2-7.htm", ""), a("20261218M2.pdf", ""))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => k.baslik)).toEqual([
      "Resmî Gazete 2026-12-18 PDF",
      "Resmî Gazete 2026-12-18 mükerrer 2 PDF",
      "Resmî Gazete 2026-12-18 mükerrer 2 sayfa 7",
    ]);
  });

  test("test_fihrist_utf8_bayt_1254_meta_de_dogru_cozulur", async () => {
    // Çözme bayttan yapılır: sayfa windows-1254 beyan etse de baytlar UTF-8 ise UTF-8 okunur.
    const html = `<html><head><meta charset="windows-1254"></head><body>${a("20261218-1.htm", "Şirket İşlemleri Çağrısı")}</body></html>`;
    const h = hat(html1254(enc.encode(html)));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler[0] as RGKalemi).baslik).toBe("Şirket İşlemleri Çağrısı");
  });

  test("test_fihrist_buyuk_sayfa_ayni_sonucu_verir", async () => {
    const dolgu = `<p>${"Sentetik dolgu metni. ".repeat(12_000)}</p>`;
    expect(dolgu.length).toBeGreaterThan(200_000);
    const h = hat(html1254(sayfa(dolgu, a("20261218-1.htm", "Bir"), dolgu)));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.sira, k.baslik])).toEqual([[1, "Bir"]]);
  });

  const KALEM_YOK: Array<[string, string]> = [
    ["bos", ""],
    ["bos_html", "<html></html>"],
    ["duz_metin", "Yalnız metin, bağlantı yok."],
    ["yalniz_yan_baglanti", sayfa(a("../../../default.aspx", "Ana Sayfa"), a("20261217-1.htm"), a("javascript:void(0)"))], // yalnız yan bağlantılar
    ["yalniz_fihrist", sayfa(a("20261218.htm", "Fihrist"))],
    ["href_yok", sayfa('<a name="x">bağlantı değil</a><a href="">boş</a><a href>değersiz</a>')],
  ];
  test.each(KALEM_YOK)("test_fihrist_kalem_yoksa_ayristirma_kaymasi[%s]", async (_ad, govde) => {
    const h = hat(html1254(govde));
    expect(await sebepAyrinti(fihristAl(h, { gun: GUN }))).toEqual(["ayristirma_kaymasi", "fihrist_kalemi_yok"]);
    expect(h.ag.istekler.length).toBe(1);
  });

  test("test_fihrist_asiri_buyuk_html_ayristirma_hatasi (gerçek sınır: HTML_AZAMI_KARAKTER)", async () => {
    const h = hat(html1254("<div>".repeat(Math.ceil((HTML_AZAMI_KARAKTER + 1) / 5)) + a("20261218-1.htm")));
    expect(await sebepAyrinti(fihristAl(h, { gun: GUN }))).toEqual(["ayristirma", "html_cok_buyuk"]);
  });

  describe.each(["fihrist", "kalem_getir"])("test_kaynak_hatasi_yutulmaz_ve_yeniden_denenmez[%s]", (islem) => {
    test.each([
      [404, "http_404"],
      [429, "hiz_siniri"],
      [500, "http_500"],
      [403, "http_403"],
      [418, "http_418"],
    ])("%i → %s", async (kod, sebep) => {
      const h = hat(new Response("hata", { status: kod }));
      const soz = islem === "fihrist" ? fihristAl(h, { gun: GUN }) : kalemAl(h, KALEM_URL);
      expect((await hataAl(soz)).sebep).toBe(sebep); // `http_404` olduğu gibi geçer
      expect(h.ag.istekler.length).toBe(1); // adaptör yeniden denemez
    });
  });

  test("test_captcha_isareti_insan_dogrulamasi_ve_devre_acilir (devre açan retryAfterSn; devrenin kendisi bekçide)", async () => {
    const h = hat(new Response('<div data-sitekey="x"></div>', { status: 403 }), html1254("<p>Resmî Gazete</p><p>x</p>"));
    const e = await hataAl(fihristAl(h, { gun: GUN }));
    expect(e.sebep).toBe("insan_dogrulamasi");
    expect(e.retryAfterSn).toBeGreaterThanOrEqual(120); // bekçi bu süreyle kovanın devresini açar (Python: devre açılır, sonraki istek ağa çıkmaz)
    expect(h.ag.istekler.length).toBe(1);
  });

  test("test_adaptor_gunluk_yazmaz", async () => {
    const konsol = (["log", "info", "warn", "error", "debug"] as const).map((ad) => vi.spyOn(console, ad).mockImplementation(() => undefined));
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_20261218.htm")), html1254("<p>Resmî Gazete</p><p>Gizli kalem metni</p>"));
    await fihristAl(h, { gun: GUN });
    await kalemAl(h, KALEM_URL);
    for (const c of konsol) expect(c).not.toHaveBeenCalled(); // adaptör günlük yazmaz (istemci satırları enjekte edilen `gunluk` alıcısına gider)
    const yazilan = JSON.stringify(h.gunluk);
    expect(h.gunluk.length).toBe(2); // yalnız istemcinin `olay: "istek"` satırları
    for (const yok of ["Gizli kalem metni", "SENTETİK", "20261218", "resmigazete"]) expect(yazilan).not.toContain(yok); // URL ve içerik günlüğe girmez
  });
});

// --- kanarya ve kayıt -------------------------------------------------------------------------------------------

describe("kanarya ve kayıt", () => {
  const manifest = manifestler.kaynaklar.resmi_gazete;

  test("test_kanarya_fihrist_cagirir_ve_govdeyi_degistirmez", async () => {
    // `kanarya` ayrı işlev değildir: kapı manifestteki kanarya gövdesiyle `kanarya.islem`'i çağırır (cagir.ts).
    expect(manifest.kanarya.islem).toBe("fihrist");
    expect(manifest.kanarya.govde).toEqual({ gun: "dun" }); // kapı günü kendisi yazar (`kanarya-govdesi.ts`, `cagir.test.ts`)
    const govde = { gun: "2026-12-18" };
    const kopya = JSON.parse(JSON.stringify(govde)) as unknown;
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_20261218.htm")));
    const sonuc = await resmiGazeteAdaptoru.islemler[manifest.kanarya.islem](h.istemci, govde);
    expect(AramaSonucu.parse(sonuc).toplam).toBe(12);
    expect(12).toBeGreaterThanOrEqual(manifest.kanarya.beklenen_en_az);
    // Sağlık ölçütü (`kanarya-sonucu.ts`): toplam VE dönen öğe sayısı ≥ beklenen_en_az, kayma uyarısı yok ve adaptörün bildirdiği künye alanları dolu → "saglikli".
    const alanlar = kanaryaBeklenenAlanlar("resmi_gazete", manifest.kanarya.govde);
    expect(kanaryaSonucu("resmi_gazete", manifest.kanarya.beklenen_en_az, { tamam: true, veri: sonuc }, 0, alanlar).durum).toBe("saglikli");
    expect(alanlar).toEqual(turetilenAlanlar(AramaSonucu.parse(sonuc))); // küme adaptörün kayıtlı fihristten DOLDURDUĞU alanlardır
    expect(govde).toEqual(kopya);
    expect(govde).toEqual({ gun: "2026-12-18" }); // gövde değişmez
    expect(istekOzeti(h)).toEqual([["GET", FIHRIST_URL]]);
  });

  test("test_kanarya_gunsuz_govde_gecersiz_tarih", async () => {
    const h = hat(html1254("<p>Resmî Gazete</p><p>x</p>"));
    const e = await hataAl(resmiGazeteAdaptoru.islemler.fihrist(h.istemci, {}));
    expect(e.ayrinti).toBe("gecersiz_tarih");
    expect(h.ag.istekler).toEqual([]);
  });

  test("kapı üzerinden kanarya ve fihrist/kalem_getir (cagir.ts + gerçek şema): sonuç IsciCevabi.sonuc biçiminde", async () => {
    const onceki = adaptorBul(KAYNAK);
    adaptorSil(KAYNAK);
    kaydet(resmiGazeteAdaptoru);
    const konsol = vi.spyOn(console, "log").mockImplementation(() => undefined); // istemcinin varsayılan günlük alıcısı
    try {
      const env = { UA_ILETISIM: "ornek@ornek.test" } as unknown as Env;
      const fihristBayti = fixtureOku("rg", "sentetik_fihrist_20261218.htm");
      // Her çağrı kendi sahte `fetch`'iyle çalışır: kapının kaynak başına istemci önbelleği `fetchFn` başınadır, böylece 3 sn'lik hız aralığı beklenmez.
      const cagri = async (islem: string, govde: unknown, yanit: Response) => {
        const ag = istemciYap("resmi_gazete", [yanit]).ag;
        const sonuc = await kaynakCagirAyrintili(env, KAYNAK, islem, govde, { manifestler: testManifestleri as CagirManifestleri, fetchFn: ag.fetchFn, gunluk: () => undefined });
        return { sonuc: sonuc.sonuc, istek: ag.istekler.length };
      };
      const kanarya = await cagri("kanarya", { gun: "1999-01-01" }, html1254(fihristBayti)); // arayanın gövdesi yok sayılır
      expect(kanarya).toMatchObject({ sonuc: { tamam: true, veri: { toplam: 12 } }, istek: 1 });
      // Yayımlanan manifest dünü sorar (saat: 19 Aralık 2026); çıkmayan günde bir önceki güne geçilir.
      const dun = istemciYap("resmi_gazete", [html1254(fihristBayti)]).ag;
      const sonuc = await kaynakCagirAyrintili(env, KAYNAK, "kanarya", {}, { fetchFn: dun.fetchFn, gunluk: () => undefined });
      expect(dun.istekler.map((i) => i.url)).toEqual([FIHRIST_URL]);
      expect(kanaryaSonucu(KAYNAK, manifest.kanarya, sonuc.sonuc, 0, kanaryaBeklenenAlanlar(KAYNAK, manifest.kanarya.govde))).toMatchObject({ durum: "saglikli", toplam: 12 });
      const f = await cagri("fihrist", { gun: GUN }, html1254(fihristBayti));
      expect(f).toMatchObject({ sonuc: { tamam: true, veri: { toplam: 12 } }, istek: 1 });
      const k = await cagri("kalem_getir", { url: KALEM_URL }, html1254("<p>Resmî Gazete</p><p>Sentetik kalem</p>"));
      expect(k).toMatchObject({ sonuc: { tamam: true, veri: { mime: "text/html", metin: "Resmî Gazete\nSentetik kalem" } }, istek: 1 });
      // takvimde olmayan gün şemanın `format: date` denetiminde elenir; gelecekteki gün şemadan geçer ama adaptör kaynağa gitmeden reddeder: istek atılmaz
      const takvimdeYok = await cagri("fihrist", { gun: "2026-02-30" }, html1254(fihristBayti));
      expect(takvimdeYok).toEqual({ sonuc: { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_govde" }, istek: 0 });
      const gelecek = await cagri("fihrist", { gun: "2026-12-20" }, html1254(fihristBayti));
      expect(gelecek).toEqual({ sonuc: { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_tarih" }, istek: 0 });
      // şemaya uymayan gövde adaptöre ulaşmaz
      const sema = await cagri("kalem_getir", { url: `${KALEM_URL}?x=1` }, html1254("<p>Resmî Gazete</p><p>x</p>"));
      expect(sema).toEqual({ sonuc: { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_govde" }, istek: 0 });
    } finally {
      konsol.mockRestore();
      await istemcileriKapat();
      adaptorSil(KAYNAK);
      if (onceki !== undefined) kaydet(onceki);
    }
  });

  test("kayıt: kimlik, iki işlem ve tarih alanı; kaydet/adaptorBul çalışır, aynı nesneyi yeniden kaydetmek zararsız", () => {
    expect(resmiGazeteAdaptoru.kimlik).toBe("resmi_gazete");
    expect(Object.keys(resmiGazeteAdaptoru.islemler).sort()).toEqual(["fihrist", "kalem_getir"]);
    expect(resmiGazeteAdaptoru.islemler.fihrist).toBe(fihrist);
    expect(resmiGazeteAdaptoru.islemler.kalem_getir).toBe(kalemGetir);
    expect(resmiGazeteAdaptoru.tarihAlanlari).toEqual({ fihrist: ["gun"] });
    const onceki = adaptorBul(KAYNAK);
    adaptorSil(KAYNAK);
    try {
      kaydet(resmiGazeteAdaptoru);
      kaydet(resmiGazeteAdaptoru);
      expect(adaptorBul(KAYNAK)).toBe(resmiGazeteAdaptoru);
    } finally {
      adaptorSil(KAYNAK);
      if (onceki !== undefined) kaydet(onceki);
    }
  });

  test("test_adaptor_manifestle_uyumludur", () => {
    expect(manifest.kimlik).toBe(resmiGazeteAdaptoru.kimlik);
    expect(new Set(Object.keys(resmiGazeteAdaptoru.islemler))).toEqual(new Set(manifest.islemler));
    expect(Object.keys(resmiGazeteAdaptoru.islemler)).toContain(manifest.kanarya.islem);
    expect(manifest.izinli_hostlar).toContain(HOST);
    for (const url of [TABAN_URL, fihristUrl(GUN), KALEM_URL]) expect(manifest.izinli_hostlar).toContain(new URL(url).host);
    expect(manifest.kova).toBe("cumhurbaskanligi"); // mevzuat.gov.tr ile ortak WAF kovası
    expect([manifest.hiz.istek, manifest.hiz.saniye, manifest.hiz.eszamanli]).toEqual([1, 3, 1]);
  });
});

// --- işçi gövde şeması (contract/schemas/isci.schema.json: islemler.resmi_gazete.*) ----------------------------------

describe("işçi gövde şeması", () => {
  const sema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "isci.schema.json"), "utf-8")).islemler.resmi_gazete as Record<
    string,
    { properties: Record<string, Record<string, unknown>>; required?: string[]; additionalProperties: boolean }
  >;
  const dogrula = (islem: string, govde: unknown): boolean => govdeGecerliMi("resmi_gazete", islem, govde);

  test("test_islem_govde_semalari_gecerli_json_schemadir: her işlemin şeması var ve derlenmiş doğrulayıcısı kayıtlı", () => {
    expect(new Set(Object.keys(sema))).toEqual(new Set(Object.keys(resmiGazeteAdaptoru.islemler)));
    for (const islem of Object.keys(resmiGazeteAdaptoru.islemler)) expect(semaVarMi("resmi_gazete", islem)).toBe(true);
  });

  test("test_govde_semasi_adaptor_imzasiyla_ayni_parametreleri_tasir", () => {
    // Python `inspect.signature`: fihrist(gun, mukerrer=None), kalem_getir(url). TS'te gövde alanlarını şema belirler.
    expect(new Set(Object.keys(sema.fihrist.properties))).toEqual(new Set(["gun", "mukerrer"]));
    expect(sema.fihrist.required).toEqual(["gun"]);
    expect(new Set(Object.keys(sema.kalem_getir.properties))).toEqual(new Set(["url"]));
    expect(sema.kalem_getir.required).toEqual(["url"]);
    for (const islem of ["fihrist", "kalem_getir"]) expect(sema[islem].additionalProperties).toBe(false);
  });

  test("test_sema_kalibi_adaptorle_ayni_ve_satir_sonuna_hosgoru_yok", () => {
    expect(sema.kalem_getir.properties.url.pattern).toBe(`^${URL_KALIBI_METNI}(?![\\s\\S])`); // `$` satır sonundan önce de eşleşir; bu kalıp eşleşmez
    expect(URL_KALIBI.source.replaceAll("\\/", "/")).toBe(URL_KALIBI_METNI);
    expect(DOSYA_KALIBI_METNI).toBe("([0-9]{8})(?:[Mm]([0-9]{1,6}))?(?:-([0-9]{1,6}))?\\.([Hh][Tt][Mm]|[Pp][Dd][Ff])");
  });

  test.each([{ gun: "2026-12-18" }, { gun: "1920-01-01" }, { gun: "2099-12-31" }])("test_fihrist_govde_semasi_gecerli_govdeleri_kabul_eder[%j]", (govde) => {
    expect(dogrula("fihrist", govde)).toBe(true); // aralığı adaptör denetler
  });

  test.each([
    {},
    { gun: null },
    { gun: "" },
    { gun: "2026-12-18\n" }, // satır sonu
    { gun: " 2026-12-18" },
    { gun: "2026-13-01" },
    { gun: "2026-02-30" },
    { gun: "18.12.2026" },
    { gun: "20261218" },
    { gun: 20261218 },
    { gun: "2026-12-18T00:00:00" },
    { tarih: "2026-12-18" },
    { gun: "2026-12-18", ek: 1 },
  ])("test_fihrist_govde_semasi_bozuk_govdeleri_reddeder[%j]", (govde) => {
    expect(dogrula("fihrist", govde)).toBe(false);
  });

  test.each([KALEM_URL, PDF_URL, `${TABAN}/eskiler/2023/05/20230508M1-2.htm`, `${TABAN}/eskiler/2023/05/20230508M1.pdf`])(
    "test_kalem_getir_govde_semasi_gecerli_govdeleri_kabul_eder[%s]",
    (url) => {
      expect(dogrula("kalem_getir", { url })).toBe(true);
    },
  );

  test.each(BICIMSEL_GECERSIZ_URLLER.map((u) => [urlBasligi(u), u] as const))("test_kalem_getir_govde_semasi_adres_kalibina_uymayanlari_reddeder[%s]", (_ad, url) => {
    expect(dogrula("kalem_getir", { url })).toBe(false);
  });

  test.each(ANLAMSAL_GECERSIZ_URLLER)("test_kalem_getir_govde_semasi_takvim_ve_aralik_denetimini_adaptore_birakir[%s]", (url) => {
    expect(dogrula("kalem_getir", { url })).toBe(true); // şema yalnız kalıbı denetler; gün aralığı "bugün"e bağlıdır
  });

  test.each([{}, { adres: KALEM_URL }, { url: KALEM_URL, ek: 1 }, { url: KALEM_URL, gun: "2026-12-18" }])("test_kalem_getir_govde_semasi_eksik_ya_da_fazla_alani_reddeder[%j]", (govde) => {
    expect(dogrula("kalem_getir", govde)).toBe(false);
  });

  test("test_manifestteki_kanarya_govdesi_fihrist_govde_semasina_uyar", () => {
    expect(manifestler.kaynaklar.resmi_gazete.kanarya.islem).toBe("fihrist");
    for (const govde of kanaryaGovdeleri(manifestler.kaynaklar.resmi_gazete.kanarya.govde)) expect(dogrula("fihrist", govde)).toBe(true);
    expect(dogrula("fihrist", testManifestleri.kaynaklar.resmi_gazete.kanarya.govde)).toBe(true);
  });
});

// --- uyarı kaydı ------------------------------------------------------------------------------------------------

test("test_fihrist_uyari_uretmez_ve_kullanilan_uyarilar_kayitli", async () => {
  const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_20261218.htm")));
  const sonuc = await fihristAl(h, { gun: GUN });
  expect(sonuc.uyarilar).toEqual([]);
  for (const uyari of sonuc.uyarilar) expect((BILINEN_UYARILAR as readonly string[]).includes(uyari) || BILINEN_UYARI_ONEKLERI.some((o) => uyari.startsWith(o)), uyari).toBe(true);
});

// --- mükerrer sayı fihristi (fix round 1) -------------------------------------------------------------------------

describe("mükerrer sayı fihristi", () => {
  const MUKERRER_GUN = "2023-05-08";
  const M1_URL = `${TABAN}/eskiler/2023/05/20230508M1.htm`;

  test("test_mukerrer_fihristi_adresi_tek_istek_ve_kalemler", async () => {
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_mukerrer1_20230508M1.htm")));
    const sonuc = await fihristAl(h, { gun: MUKERRER_GUN, mukerrer: 1 });
    const ogeler = sonuc.ogeler as RGKalemi[];
    expect(istekOzeti(h)).toEqual([["GET", M1_URL]]); // tam olarak bir istek, mükerrer fihristine
    expect(ogeler.map((k) => [k.mukerrer, k.sira, k.bicim])).toEqual([[1, 0, "pdf"], [1, 1, "htm"], [1, 2, "htm"]]);
    expect(ogeler.map((k) => k.kimlik)).toEqual(["rg:20230508M1-0", "rg:20230508M1-1", "rg:20230508M1-2"]);
    expect(ogeler.map((k) => k.url)).toEqual([`${TABAN}/eskiler/2023/05/20230508M1.pdf`, `${TABAN}/eskiler/2023/05/20230508M1-1.htm`, `${TABAN}/eskiler/2023/05/20230508M1-2.htm`]);
    expect(ogeler.map((k) => k.tr_uri)).toEqual(["tr://rg/2023-05-08/M1/0", "tr://rg/2023-05-08/M1/1", "tr://rg/2023-05-08/M1/2"]);
    expect(ogeler.every((k) => k.tr_uri !== null)).toBe(true);
    expect(ogeler[1].baslik).toBe("Sentetik Mükerrer Karar: Şartlı Çağrı"); // windows-1254 doğru çözüldü
    expect(ogeler.every((k) => k.tarih === MUKERRER_GUN)).toBe(true);
    expect(sonuc.toplam).toBe(3);
    expect(sonuc.uyarilar).toEqual([]);
    expect(h.ag.istekler[0].basliklar.get("user-agent")).toBe(UA);
  });

  test("test_mukerrer_fihristi_yalniz_istenen_sayiyi_tutar", async () => {
    const govde = sayfa(
      a("20230508-1.htm", "Normal"), a("20230508.pdf", "Normal PDF"), a("20230508M1-1.htm", "Bir-1"), a("20230508M1.pdf", "Bir PDF"),
      a("20230508M2-1.htm", "İki-1"), a("20230508M2-2.htm", "İki-2"), a("20230508M2.pdf", "İki PDF"), a("20230508M12-1.htm", "On iki-1"),
      a("20230508M2.htm", "Kendisi"), a("20230508M1.htm", "Öteki fihrist"),
    );
    for (const [n, beklenen] of [[1, ["Bir PDF", "Bir-1"]], [2, ["İki PDF", "İki-1", "İki-2"]], [12, ["On iki-1"]]] as const) {
      const h = hat(html1254(govde));
      const sonuc = await fihristAl(h, { gun: MUKERRER_GUN, mukerrer: n });
      const ogeler = sonuc.ogeler as RGKalemi[];
      expect(ogeler.map((k) => k.baslik), String(n)).toEqual(beklenen); // "M1" ile "M12" ve normal gün kalemleri karışmaz
      expect(new Set(ogeler.map((k) => k.mukerrer))).toEqual(new Set([n]));
      expect(ogeler.every((k) => k.url.includes(`M${n}`))).toBe(true);
      expect(h.ag.istekler[0].url).toBe(`${TABAN}/eskiler/2023/05/20230508M${n}.htm`);
      expect(h.ag.istekler.length).toBe(1);
      expect(sonuc.uyarilar).toEqual([]); // mükerrer çağrısı uyarı üretmez (öteki sayılara bağlansa da)
    }
  });

  test("test_mukerrer_fihristinde_baska_sayilarin_kalemi_yoksa_ayristirma_kaymasi", async () => {
    const h = hat(html1254(sayfa(a("20230508-1.htm"), a("20230508M2-1.htm"), a("20230508M1.htm"), a("20230508M1-0.htm"), a("20230508M0-1.htm"))));
    expect(await sebepAyrinti(fihristAl(h, { gun: MUKERRER_GUN, mukerrer: 1 }))).toEqual(["ayristirma_kaymasi", "fihrist_kalemi_yok:20230508M1-0.htm"]);
    expect(h.ag.istekler.length).toBe(1);
  });

  test("test_mukerrer_fihristi_404_gecer_yeniden_denenmez", async () => {
    const h = hat(new Response("yok", { status: 404 }));
    expect((await hataAl(fihristAl(h, { gun: MUKERRER_GUN, mukerrer: 3 }))).sebep).toBe("http_404");
    expect(h.ag.istekler.length).toBe(1);
  });

  test("test_gun_sayfasi_mukerrer_fihristine_baglaniyorsa_uyari_yazilir_sayfa_istenmez", async () => {
    const govde = sayfa(
      a("20261218-1.htm", "Bir"), a("20261218M2.htm", "İkinci mükerrer"), a("20261218M1.htm", "Birinci mükerrer"),
      a("https://www.resmigazete.gov.tr/eskiler/2026/12/20261218M1.htm#ust", "Yinelenen mutlak"), a("./20261218M2.htm?x=1", "Yinelenen göreli"),
      a("20261218M10.htm", "Onuncu"),
    );
    const h = hat(html1254(govde));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect(sonuc.uyarilar).toEqual(["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "mukerrer_sayi_var:10"]); // her n bir kez, artan sırada
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.mukerrer, k.sira])).toEqual([[null, 1]]); // mükerrer fihristleri kalem değildir
    expect(istekOzeti(h)).toEqual([["GET", FIHRIST_URL]]); // M1/M2 sayfaları İSTENMEZ
    for (const uyari of sonuc.uyarilar) {
      expect(BILINEN_UYARI_ONEKLERI.some((o) => uyari.startsWith(o))).toBe(true);
      expect(uyari.startsWith(MUKERRER_UYARI_ONEKI)).toBe(true);
    }
  });

  test("test_gun_sayfasindaki_mukerrer_kalemleri_yine_listelenir_uyari_yalniz_fihrist_baglantisinda", async () => {
    const h = hat(html1254(sayfa(a("20261218-1.htm"), a("20261218M1-1.htm"), a("20261218M1-2.htm"), a("20261218M1.pdf"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => [k.mukerrer, k.sira, k.bicim])).toEqual([[null, 1, "htm"], [1, 0, "pdf"], [1, 1, "htm"], [1, 2, "htm"]]);
    expect(sonuc.uyarilar).toEqual([]); // `M1.htm` fihrist bağlantısı yok: uyarı yok
  });

  test.each([
    "20261217M1.htm", // başka gün
    "20261219M1.htm",
    "20261218M0.htm", // mükerrer 0 yok
    "20261218M1234567.htm", // 6 haneden uzun
    "20261218M1.html",
    "20261218M.htm",
    "20261218M1-.htm",
    "../11/20261118M1.htm", // başka dizin
    "https://kotu.example/eskiler/2026/12/20261218M1.htm", // dış host
    "//kotu.example/eskiler/2026/12/20261218M1.htm",
    "https://www.resmigazete.gov.tr:8443/eskiler/2026/12/20261218M1.htm",
    "20261218M1%2ehtm",
    "javascript:void(0)",
  ])("test_mukerrer_uyarisi_yalniz_ayni_gunun_mukerrer_fihrist_baglantisindan[%j]", async (href) => {
    const h = hat(html1254(sayfa(a(href, "Kötü"), a("20261218-1.htm", "Bir"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect(sonuc.uyarilar).toEqual(href.startsWith("20261218M") ? ["ayristirma_kaymasi_olasi"] : []); // günün dizininde okunamayan bağlantı: sayı uydurulmaz, eksik söylenir
    expect((sonuc.ogeler as RGKalemi[]).map((k) => k.sira)).toEqual([1]);
  });

  test("test_yalniz_mukerrer_fihristi_baglantisi_olan_gun_sayfasi_yalniz_mukerrer_fihristi_hatasi", async () => {
    // Kalem yok ama mükerrer fihristi bağlantısı var: boş sonuç da `ayristirma_kaymasi` da değil; mükerrer sayıları söyleyen hata.
    const h = hat(html1254(sayfa(a("20261218M2.htm", "İkinci"), a("20261218M1.htm", "Birinci"), a("20261218M2.htm#x", "Yinelenen"))));
    expect(await sebepAyrinti(fihristAl(h, { gun: GUN }))).toEqual(["ayristirma", "yalniz_mukerrer_fihristi:1,2"]); // artan sırada, her sayı bir kez
    expect(istekOzeti(h)).toEqual([["GET", FIHRIST_URL]]); // mükerrer sayfaları istenmez
  });

  test("test_yalniz_mukerrer_fihristi_hatasi_sayilari_20ye_kirpilir_ve_ayrinti_sinirli", async () => {
    const sayilar = Array.from({ length: 30 }, (_, i) => 999_999 - i); // 30 farklı altı haneli sayı, azalan sırada
    const h = hat(html1254(sayfa(...sayilar.map((n) => a(`20261218M${n}.htm`)))));
    const e = await hataAl(fihristAl(h, { gun: GUN }));
    const beklenen = [...sayilar].sort((x, y) => x - y).slice(0, 20).join(","); // en küçük 20, artan sırada
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", `yalniz_mukerrer_fihristi:${beklenen}`]);
    expect(e.ayrinti!.length).toBeLessThanOrEqual(AYRINTI_AZAMI_KARAKTER);
    expect(/^[\x00-\x7f]*$/.test(e.ayrinti!) && !e.ayrinti!.includes("\n")).toBe(true);
    expect(h.ag.istekler.length).toBe(1);
  });

  test.each([1, 5, 20])("test_yalniz_mukerrer_fihristi_hatasi_20_sayiya_kadar_eksiksiz[%i]", async (n) => {
    const h = hat(html1254(sayfa(...Array.from({ length: n }, (_, i) => a(`20261218M${n - i}.htm`)))));
    const e = await hataAl(fihristAl(h, { gun: GUN }));
    expect(e.ayrinti).toBe(`yalniz_mukerrer_fihristi:${Array.from({ length: n }, (_, i) => i + 1).join(",")}`);
  });

  test.each([
    ["bos", "fihrist_kalemi_yok", sayfa()],
    ["yalniz_ilgisiz_baglantilar", "fihrist_kalemi_yok:20261218M0.htm", sayfa(a("20261218.htm", "Fihristin kendisi"), a("20261217M1.htm"), a("https://kotu.example/eskiler/2026/12/20261218M1.htm"), a("20261218M0.htm"))],
  ])("test_kalem_de_mukerrer_fihristi_de_yoksa_ayristirma_kaymasi[%s]", async (_ad, ayrinti, govde) => {
    const h = hat(html1254(govde));
    expect(await sebepAyrinti(fihristAl(h, { gun: GUN }))).toEqual(["ayristirma_kaymasi", ayrinti]);
  });

  test("test_mukerrer_fihristinde_yalniz_baska_fihrist_baglantilari_ayristirma_kaymasi_kalir", async () => {
    // `mukerrer=n` çağrısında öteki mükerrer fihristlerine bağlantı yalnız-fihrist hatası vermez: o kipte `M<n>` listesi istenmiştir.
    const h = hat(html1254(sayfa(a("20261218M1.htm"), a("20261218M2.htm"))));
    expect(await sebepAyrinti(fihristAl(h, { gun: GUN, mukerrer: 1 }))).toEqual(["ayristirma_kaymasi", "fihrist_kalemi_yok"]);
  });
});

// --- iş sınırları: kalem bağlantı tavanı ve mükerrer uyarı tavanı (fix round 2) -----------------------------------------

describe("iş sınırları", () => {
  const kalemSayfasi = (n: number, onek = "20261218-"): string => sayfa(...Array.from({ length: n }, (_, i) => a(`${onek}${i + 1}.htm`, `Kalem ${i + 1}`)));

  test("test_tavan_sabitleri", () => {
    expect([FIHRIST_BAGLANTI_TAVANI, MUKERRER_UYARI_TAVANI]).toEqual([2000, 20]);
  });

  test.each([
    [1999, false],
    [2000, false],
    [2001, true],
    [2600, true],
  ])("test_kalem_baglanti_tavani_2000_asilinca_sonuc_tavani_kesildi[%i]", async (adet, kesildi) => {
    const h = hat(html1254(kalemSayfasi(adet)));
    const sonuc = await fihristAl(h, { gun: GUN });
    const en = Math.min(adet, 2000);
    expect(sonuc.ogeler.length).toBe(en);
    expect(sonuc.toplam).toBe(en);
    expect((sonuc.ogeler as RGKalemi[]).map((k) => k.sira)).toEqual(Array.from({ length: en }, (_, i) => i + 1)); // ilk 2000, belge sırasıyla
    expect(sonuc.uyarilar).toEqual(kesildi ? ["sonuc_tavani_kesildi"] : []);
    expect(h.ag.istekler.length).toBe(1);
  });

  test("test_kalem_baglanti_tavani_mukerrer_fihristinde_de_gecerlidir", async () => {
    const h = hat(html1254(kalemSayfasi(2100, "20261218M1-")));
    const sonuc = await fihristAl(h, { gun: GUN, mukerrer: 1 });
    expect(sonuc.ogeler.length).toBe(2000);
    expect(new Set((sonuc.ogeler as RGKalemi[]).map((k) => k.mukerrer))).toEqual(new Set([1]));
    expect(sonuc.uyarilar).toEqual(["sonuc_tavani_kesildi"]);
  });

  test("test_tavan_eslesen_baglantilari_sayar_eslesmeyenleri_degil", async () => {
    const eslesmeyen = [
      ...Array.from({ length: 5000 }, (_, i) => a(`https://kotu.example/${i}.htm`)),
      ...Array.from({ length: 3000 }, (_, i) => a(`20261217-${i + 1}.htm`)),
      ...Array.from({ length: 3000 }, (_, i) => a(`${i}.html`)),
    ];
    const h = hat(html1254(sayfa(...eslesmeyen, a("20261218-1.htm"), a("20261218-2.htm"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => k.sira)).toEqual([1, 2]);
    expect(sonuc.uyarilar).toEqual([]); // 11 bin ilgisiz bağlantı tavana sayılmaz
  });

  test("test_tavan_yinelenen_eslesen_baglantilar_da_sayilir", async () => {
    // Tavan kalem sayısına değil, işlenen eşleşen bağlantıya bağlanır: aynı bağlantıyı yığan sayfa da kesilir.
    const h = hat(html1254(sayfa(...Array.from({ length: 3000 }, () => a("20261218-1.htm", "Aynı")))));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => k.sira)).toEqual([1]);
    expect(sonuc.uyarilar).toEqual(["sonuc_tavani_kesildi"]);
  });

  test("test_baglanti_cikarimi_tavanla_sinirli_cagrilir", async () => {
    // `fihrist` bütün bağlantıları listeleyip sonra kesmez: çıkarıma süzgeç ve üst sınır verilir (başka argüman, ör. `secenek` test seam'i, verilmez).
    const h = hat(html1254(kalemSayfasi(30)));
    await fihristAl(h, { gun: GUN });
    const cagrilar = vi.mocked(htmlBaglantilariSinirliAyrintili).mock.calls;
    expect(cagrilar.map((c) => [typeof c[1] === "function", c[2], c.length])).toEqual([[true, FIHRIST_BAGLANTI_TAVANI, 3]]);
  });

  test("test_cok_sayida_baglantili_sayfa_dogrusal_ve_sinirli", async () => {
    const govde = kalemSayfasi(40_000) + Array.from({ length: 40_000 }, (_, i) => `<a href="x${i}.htm">y</a>`).join("");
    const h = hat(html1254(govde));
    const bas = performance.now();
    const sonuc = await fihristAl(h, { gun: GUN });
    expect(performance.now() - bas).toBeLessThan(10_000);
    expect(sonuc.ogeler.length).toBe(2000);
    expect(sonuc.uyarilar).toEqual(["sonuc_tavani_kesildi"]);
  });

  test.each([
    [19, false],
    [20, false],
    [21, true],
    [30, true],
  ])("test_mukerrer_uyari_tavani_20_ve_kesinti_bayragi[%i]", async (adet, kesildi) => {
    const sayilar = Array.from({ length: adet }, (_, i) => adet - i); // azalan sırada: tavan "ilk görülen" değil "en küçük 20" seçer
    const h = hat(html1254(sayfa(...sayilar.map((n) => a(`20261218M${n}.htm`)), a("20261218-1.htm"))));
    const sonuc = await fihristAl(h, { gun: GUN });
    const beklenen = Array.from({ length: Math.min(adet, 20) }, (_, i) => `mukerrer_sayi_var:${i + 1}`);
    expect(sonuc.uyarilar).toEqual([...beklenen, ...(kesildi ? ["sonuc_tavani_kesildi"] : [])]); // her n bir kez, artan; kesinti bayrağı sonda
    expect((sonuc.ogeler as RGKalemi[]).map((k) => k.sira)).toEqual([1]);
    expect(h.ag.istekler.length).toBe(1);
    expect(sonuc.uyarilar.filter((u) => u === "sonuc_tavani_kesildi").length).toBeLessThanOrEqual(1);
  });

  test("test_mukerrer_uyarilari_ve_kalem_tavani_birlikte_sirali_ve_tekil", async () => {
    const govde = sayfa(...[3, 1, 2].map((n) => a(`20261218M${n}.htm`)), ...Array.from({ length: 2001 }, (_, i) => a(`20261218-${i + 1}.htm`)));
    const h = hat(html1254(govde));
    const sonuc = await fihristAl(h, { gun: GUN });
    expect(sonuc.uyarilar.slice(0, 3)).toEqual(["mukerrer_sayi_var:1", "mukerrer_sayi_var:2", "mukerrer_sayi_var:3"]);
    expect(sonuc.uyarilar.filter((u) => u === "sonuc_tavani_kesildi").length).toBe(1);
    expect(sonuc.uyarilar.length).toBe(4);
    expect(sonuc.uyarilar.every((u) => (BILINEN_UYARILAR as readonly string[]).includes(u) || BILINEN_UYARI_ONEKLERI.some((o) => u.startsWith(o)))).toBe(true);
  });

  test.each<[string, unknown]>([
    ["0", 0],
    ["-1", -1],
    ["-100", -100],
    ["true", true],
    ["false", false],
    ['"1"', "1"],
    ['""', ""],
    ['"M1"', "M1"],
    ["1.5", 1.5],
    ["1000000", 1_000_000],
    ["[1]", [1]],
    ['{"n":1}', { n: 1 }],
  ])("test_gecersiz_mukerrer_istek_atmadan_reddedilir[%s]", async (_ad, mukerrer) => {
    const h = hat(html1254(sayfa(a("20261218M1-1.htm"))));
    expect(await sebepAyrinti(fihristAl(h, { gun: GUN, mukerrer }))).toEqual(["ayristirma", "gecersiz_mukerrer"]);
    expect(h.ag.istekler).toEqual([]);
  });

  test.each([1, 2, 999_999])("test_gecerli_mukerrer_sinirlari_kabul_edilir[%i]", async (mukerrer) => {
    const h = hat(html1254(sayfa(a(`20261218M${mukerrer}-1.htm`))));
    const sonuc = await fihristAl(h, { gun: GUN, mukerrer });
    expect((sonuc.ogeler as RGKalemi[]).map((k) => k.mukerrer)).toEqual([mukerrer]);
    expect(h.ag.istekler[0].url).toBe(`${TABAN}/eskiler/2026/12/20261218M${mukerrer}.htm`);
    expect(MUKERRER_EN_COK).toBe(999_999);
  });

  test("test_gun_dogrulamasi_mukerrerden_once_ve_istek_atmadan", async () => {
    const h = hat(html1254(sayfa(a("20261220M1-1.htm"))));
    for (const [gun, mukerrer, ayrinti] of [["2026-12-20", 1, "gecersiz_tarih"], ["2026-12-20", 0, "gecersiz_tarih"], [GUN, 0, "gecersiz_mukerrer"]] as const) {
      const e = await hataAl(fihristAl(h, { gun, mukerrer }));
      expect(e.ayrinti).toBe(ayrinti);
    }
    expect(h.ag.istekler).toEqual([]);
  });

  test("test_mukerrer_fihristinin_kalemleri_kalem_getirin_kabul_ettigi_adreslerdir", async () => {
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_mukerrer1_20230508M1.htm")));
    for (const kalem of (await fihristAl(h, { gun: "2023-05-08", mukerrer: 1 })).ogeler as RGKalemi[]) expect(urlDenetle(kalem.url)).toBe(kalem.bicim);
  });

  test("test_kanarya_mukerrer_eklenmesinden_etkilenmez", async () => {
    // Kanarya gövdesi yalnız `gun` taşır: günün normal fihristi istenir, `mukerrer` varsayılanı verilmez.
    const manifest = manifestler.kaynaklar.resmi_gazete;
    expect(Object.keys(manifest.kanarya.govde)).not.toContain("mukerrer");
    const h = hat(html1254(fixtureOku("rg", "sentetik_fihrist_20261218.htm")));
    const sonuc = await fihristAl(h, { ...manifest.kanarya.govde, gun: "2026-12-18" });
    expect(sonuc.toplam).toBe(12);
    expect(sonuc.uyarilar).toEqual([]);
    expect(istekOzeti(h)).toEqual([["GET", FIHRIST_URL]]); // `M<n>` eki yok
  });

  test.each([
    { gun: "2026-12-18", mukerrer: 1 },
    { gun: "2023-05-08", mukerrer: 999999 },
  ])("test_fihrist_govde_semasi_mukerrerli_govdeleri_kabul_eder[%j]", (govde) => {
    expect(govdeGecerliMi("resmi_gazete", "fihrist", govde)).toBe(true);
  });

  test.each<[string, unknown]>([
    ["0", 0],
    ["-1", -1],
    ["true", true],
    ["false", false],
    ['"1"', "1"],
    ["1.5", 1.5],
    ["null", null],
    ["1000000", 1_000_000],
    ["[1]", [1]],
  ])("test_fihrist_govde_semasi_gecersiz_mukerreri_reddeder[%s]", (_ad, mukerrer) => {
    expect(govdeGecerliMi("resmi_gazete", "fihrist", { gun: "2026-12-18", mukerrer })).toBe(false);
  });

  test("test_mukerrer_semasi_adaptorle_ayni_sinirlar", () => {
    const sema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "isci.schema.json"), "utf-8")).islemler.resmi_gazete.fihrist;
    const ozellik = sema.properties.mukerrer as { type: string; minimum: number; maximum: number };
    expect([ozellik.type, ozellik.minimum, ozellik.maximum]).toEqual(["integer", 1, MUKERRER_EN_COK]);
    expect(sema.required).not.toContain("mukerrer");
  });

  test("test_mukerrer_sayi_var_oneki_uc_tarafta_kayitli", () => {
    const sema = JSON.parse(readFileSync(join(DEPO_KOKU, "contract", "schemas", "zarf.schema.json"), "utf-8"));
    const tipler = readFileSync(join(DEPO_KOKU, "gateway", "src", "tipler.ts"), "utf-8");
    const python = readFileSync(join(DEPO_KOKU, "adapters-tr", "hukuk_tr", "zarf.py"), "utf-8");
    expect(MUKERRER_UYARI_ONEKI).toBe("mukerrer_sayi_var:");
    expect(BILINEN_UYARI_ONEKLERI as readonly string[]).toContain(MUKERRER_UYARI_ONEKI); // TS çalışma zamanı değeri
    expect(sema.$defs.Uyarilar["x-bilinen-onekler"]).toContain(MUKERRER_UYARI_ONEKI); // şema
    expect(tipler).toContain(`"${MUKERRER_UYARI_ONEKI}"`); // TS kaynağı
    expect(python).toContain(`"${MUKERRER_UYARI_ONEKI}"`); // Python
  });
});

// --- Task 10 ek: Türkçe metinli PDF altını (yazı tipi gömülü değil) ve gövde tavanı --------------------------------------------

describe("PDF altını (Türkçe karakterler) ve gövde tavanı", () => {
  const altin = JSON.parse(readFileSync(join(ALTIN, "rg-pdf.json"), "utf-8")) as { dosya: string; beklenen: string; python_metin: string };
  const pdfBayti = new Uint8Array(readFileSync(join(ALTIN, altin.dosya)));

  test("altın dosyası: Python `pdf_metne` çıktısı beklenen Türkçe metindir (üretici: adapters-tr/tools/altin_rg_pdf.py)", () => {
    expect(altin.beklenen).toBe("Resmî Gazete İş Güvenliği Yönetmeliği ğüşıöç");
    expect(boslukSadelestir(altin.python_metin)).toBe(altin.beklenen);
    const ham = new TextDecoder("latin1").decode(pdfBayti);
    expect(ham.startsWith("%PDF-")).toBe(true);
    expect(ham).not.toMatch(/\/FontFile/); // tescilli yazı tipi gömülmez: Helvetica (standart 14) + /Encoding /Differences
    expect(ham).toContain("/Idotaccent");
    expect(ham).toContain("/icircumflex");
  });

  test("kalem_getir .pdf kalemi: /Differences glif adlarıyla kodlanmış Türkçe metin (İ, ı, ş, ğ, ü, ö, ç, î) Python altınıyla aynı çıkar", async () => {
    const h = hat(pdfYanit(pdfBayti));
    const belge = await kalemAl(h, PDF_URL);
    expect(boslukSadelestir(belge.metin)).toBe(altin.beklenen);
    expect(boslukSadelestir(belge.metin)).toBe(boslukSadelestir(altin.python_metin));
    expect(belge.mime).toBe("application/pdf");
    expect(belge.kunye).toBeNull();
    expect(belge.ham_sha256).toBe(sha256(pdfBayti));
    expect(b64Coz(belge.ham_b64)).toEqual(pdfBayti);
    expect(istekOzeti(h)).toEqual([["GET", PDF_URL]]);
  });

  test("Python GOVDE_AZAMI_BAYT ve hata dizgeleri TS ile aynı (http.py)", () => {
    const python = readFileSync(join(DEPO_KOKU, "adapters-tr", "hukuk_tr", "http.py"), "utf-8");
    expect(python).toContain("GOVDE_AZAMI_BAYT = 20 * 1024 * 1024");
    expect(python).toContain('AdaptorHatasi("ayristirma", "govde_cok_buyuk")');
    expect(GOVDE_AZAMI_BAYT).toBe(20 * 1024 * 1024);
  });

  test("günün tam PDF'i (~29,8 MB) 20 MiB gövde tavanını aşar: ayristirma/govde_cok_buyuk (Python ile aynı), devre açılmaz, tek istek", async () => {
    const gunlukPdf = new Uint8Array(GOVDE_AZAMI_BAYT + 1).fill(0x78); // tavandan 1 bayt fazla (gerçek ölçüm: 29,8 MB)
    const h = hat(pdfYanit(gunlukPdf));
    const e = await hataAl(kalemAl(h, PDF_URL));
    expect([e.sebep, e.ayrinti, e.retryAfterSn]).toEqual(["ayristirma", "govde_cok_buyuk", null]);
    expect(h.ag.istekler.length).toBe(1);
  });

  test("gövde tavanı akıştan uygulanır: content-length yok, 29,8 MB'lık akış tavanda kesilir (bellek şişmez)", async () => {
    const parca = new Uint8Array(1024 * 1024).fill(0x78);
    const izlenen = akisYap(Array.from({ length: 30 }, () => parca)); // 30 MiB
    const h = hat(new Response(izlenen.akis as unknown as BodyInit, { status: 200, headers: { "content-type": "application/pdf" } }));
    const e = await hataAl(kalemAl(h, PDF_URL));
    expect([e.sebep, e.ayrinti]).toEqual(["ayristirma", "govde_cok_buyuk"]);
    expect(izlenen.uretilenBayt).toBeLessThan(30 * 1024 * 1024);
  });

  test("tavanın tam sınırındaki gövde (20 MiB) kabul edilir; PDF değilse pdf_donusturulemedi (tavan hatası değil)", async () => {
    const h = hat(pdfYanit(new Uint8Array(GOVDE_AZAMI_BAYT).fill(0x78)));
    const e = await hataAl(kalemAl(h, PDF_URL));
    expect(e.sebep).toBe("pdf_donusturulemedi");
  });
});

// --- kalemin ekleri (Tur 36) ---------------------------------------------------------------------------------

describe("kalem_getir: ek dosyaları (`<gün>[M<n>]-<sıra>-<k>`)", () => {
  const EK = (uzanti: string): string => `${TABAN}/eskiler/2026/12/20261218-3-1.${uzanti}`;

  test("adres kabul edilir ama kalıp sıkı kalır", () => {
    for (const url of [EK("pdf"), EK("htm"), `${TABAN}/eskiler/2026/12/20261218M1-3-12.pdf`]) expect(URL_TAM.test(url), url).toBe(true);
    for (const url of [`${TABAN}/eskiler/2026/12/20261218-1-2-3.htm`, `${TABAN}/eskiler/2026/12/20261218-1-1234.htm`, `${TABAN}/eskiler/2026/12/20261218-1_1.pdf`, `${TABAN}/eskiler/2026/12/20261218--1.pdf`]) expect(URL_TAM.test(url), url).toBe(false);
  });

  test("kısa ve «Resmî Gazete» satırı olmayan ek sayfası okunur", async () => {
    const h = hat(html1254("<p>Sentetik ek cetveli</p>"));
    expect((await kalemAl(h, EK("htm"))).metin).toBe("Sentetik ek cetveli");
  });

  test("tümüyle taranmış ek ya da kalem PDF'i hata değil, resim uyarılı belgedir", async () => {
    const taranmis = pdfKurResimli([{ resimler: [["G", 0, 0, 595, 842]] }], { G: { en: 1937, boy: 2700 } });
    const belge = await kalemAl(hat(pdfYanit(taranmis)), EK("pdf"));
    expect([belge.uyarilar, belge.metin]).toEqual([[GOVDE_RESIM_UYARISI], "[Metin katmanı yok: sayfalar resimdir]"]);
    expect(belge.ham_b64).not.toBeNull();
    const kalemin = await kalemAl(hat(pdfYanit(taranmis)), `${TABAN}/eskiler/2026/12/20261218-3.pdf`);
    expect([kalemin.uyarilar, kalemin.metin]).toEqual([[GOVDE_RESIM_UYARISI], "[Metin katmanı yok: sayfalar resimdir]"]);
    // resmi olmayan metinsiz PDF yine hatadır
    expect(await sebepAyrinti(kalemAl(hat(pdfYanit(metinsizPdf())), `${TABAN}/eskiler/2026/12/20261218-3.pdf`))).toEqual(["pdf_donusturulemedi", "metin_katmani_yok"]);
  });
});
